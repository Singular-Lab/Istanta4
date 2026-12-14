import { useCallback, useEffect, useRef, useState, type PointerEvent as EventoPuntatore, type RefObject } from "react";
import type { Trascinamento } from "../../../lib/pianificazione/modificheDate";
import {
  decadimentoInerzia,
  giornoAllaX,
  giorniTrascinati,
  pixelDellaRotella,
  scorri,
  velocitaBordo,
  velocitaDaCampioni,
  VELOCITA_MINIMA_INERZIA,
  zoomAttorno,
  zoomConDueDita,
  zoomDallaRotella,
  type CampioneMovimento,
  type Inquadratura,
} from "../../../lib/pianificazione/vistaContinua";
import type { CambioInquadratura } from "./BarraLineaDelTempo";
import { movimentoRidotto } from "./movimento";

/** Oltre quanti pixel un tocco diventa un movimento. */
const SOGLIA_MOVIMENTO = 4;
/** Al tocco (dito) una data si prende solo tenendo premuto: così scorrere col dito non sposta le date. */
const PRESSIONE_LUNGA_MS = 450;

/** Un gesto in corso sulla traccia: scorrere, trascinare una data, zoomare con due dita, o un tocco ancora da capire. */
export interface Gesto {
  tipo: "scorri" | "due-dita" | Trascinamento;
  /** La direzione dello scorrimento, decisa al primo movimento: nel tempo (x) o fra le righe (y). */
  asse: "x" | "y" | null;
  /** La riga toccata (per aprirla con un tocco o per trascinarne la data). */
  idRiga: string | null;
  /** Il giorno toccato nella fascia delle note. */
  giorno: string | null;
  clientX: number;
  clientY: number;
  /** La x nella traccia dove il gesto è cominciato. */
  xTraccia: number;
  scrollTop: number;
  inquadratura: Inquadratura;
  mosso: boolean;
  giorni: number;
  idPuntatore: number;
  /** Al tocco su una barra: la data che si prenderà alla pressione lunga. */
  inAttesa: Trascinamento | null;
  /** La pressione lunga ha preso la data (al tocco). */
  presa: boolean;
}

export interface TrascinamentoGesti {
  onAnteprima: (id: string, tipo: Trascinamento, giorni: number) => void;
  onFine: (id: string, tipo: Trascinamento, giorni: number) => void;
  onAnnulla: () => void;
}

interface OpzioniGesti {
  contenitore: RefObject<HTMLDivElement | null>;
  /** La traccia dei giorni nell'intestazione: la sua sinistra è la x 0. */
  traccia: RefObject<HTMLDivElement | null>;
  inquadratura: Inquadratura;
  onInquadratura: (cambio: CambioInquadratura, animata?: boolean) => void;
  larghezza: number;
  trascinamento: TrascinamentoGesti | null;
  onApri: (id: string) => void;
  onGiorno: ((giorno: string) => void) | null;
}

const distanza = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * I gesti della linea del tempo. Rotella: su e giù scorre le righe come ogni pagina; Shift e rotella o
 * lo scorrimento orizzontale del trackpad scorrono nel tempo; Ctrl (o il pinch del trackpad)
 * ingrandisce attorno al puntatore. Trascinando lo sfondo si scorre nel tempo o fra le righe, secondo
 * la direzione del primo movimento, e un lancio prosegue rallentando. Con due dita si ingrandisce.
 * Con `trascinamento` barra, bordi e consegna si trascinano (al tocco dopo una pressione lunga), e
 * vicino ai bordi la linea del tempo scorre da sola; Esc annulla.
 */
export function useGesti({ contenitore, traccia, inquadratura, onInquadratura, larghezza, trascinamento, onApri, onGiorno }: OpzioniGesti) {
  const [gesto, setGesto] = useState<Gesto | null>(null);
  const gestoRef = useRef<Gesto | null>(null);
  gestoRef.current = gesto;

  // L'ultimo stato, per ascoltatori e fotogrammi che vivono oltre il render
  const stato = useRef({ inquadratura, onInquadratura, larghezza, trascinamento });
  stato.current = { inquadratura, onInquadratura, larghezza, trascinamento };

  const dita = useRef(new Map<number, { x: number; y: number }>());
  const dueDita = useRef<{ medio: number; distanza: number; inquadratura: Inquadratura } | null>(null);
  const campioni = useRef<CampioneMovimento[]>([]);
  const inerzia = useRef<number | null>(null);
  const bordo = useRef<{ fotogramma: number | null; clientX: number; ultimo: number }>({ fotogramma: null, clientX: 0, ultimo: 0 });
  const attesa = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** La x nella traccia di un punto dello schermo; negativa sulla colonna dei nomi. */
  const xNellaTraccia = useCallback(
    (clientX: number) => {
      const rettangolo = traccia.current?.getBoundingClientRect();
      return rettangolo ? clientX - rettangolo.left : -1;
    },
    [traccia]
  );

  const fermaInerzia = useCallback(() => {
    if (inerzia.current !== null) cancelAnimationFrame(inerzia.current);
    inerzia.current = null;
  }, []);

  const fermaBordo = useCallback(() => {
    if (bordo.current.fotogramma !== null) cancelAnimationFrame(bordo.current.fotogramma);
    bordo.current.fotogramma = null;
  }, []);

  const fermaAttesa = useCallback(() => {
    if (attesa.current !== null) clearTimeout(attesa.current);
    attesa.current = null;
  }, []);

  useEffect(
    () => () => {
      fermaInerzia();
      fermaBordo();
      fermaAttesa();
    },
    [fermaInerzia, fermaBordo, fermaAttesa]
  );

  /** Il lancio: lo scorrimento prosegue alla velocità del rilascio e rallenta fino a fermarsi. */
  const lancia = useCallback(
    (asse: "x" | "y", velocitaIniziale: number) => {
      fermaInerzia();
      if (Math.abs(velocitaIniziale) < VELOCITA_MINIMA_INERZIA || movimentoRidotto()) return;
      let velocita = velocitaIniziale;
      let prima = performance.now();
      const passo = (ora: number) => {
        const { spostamento, velocita: resta } = decadimentoInerzia(velocita, ora - prima);
        prima = ora;
        velocita = resta;
        if (asse === "x") stato.current.onInquadratura(scorri(stato.current.inquadratura, -spostamento));
        else if (contenitore.current) contenitore.current.scrollTop -= spostamento;
        inerzia.current = Math.abs(velocita) >= VELOCITA_MINIMA_INERZIA ? requestAnimationFrame(passo) : null;
      };
      inerzia.current = requestAnimationFrame(passo);
    },
    [contenitore, fermaInerzia]
  );

  /** Aggiorna i giorni della data trascinata dal punto del puntatore e dall'inquadratura. */
  const aggiornaGiorni = useCallback(
    (attuale: Gesto, clientX: number, vista: Inquadratura) => {
      const giorni = giorniTrascinati(attuale.inquadratura, attuale.xTraccia, vista, xNellaTraccia(clientX));
      if (giorni === attuale.giorni && attuale.mosso) return;
      const nuovo = { ...attuale, mosso: true, giorni };
      gestoRef.current = nuovo;
      setGesto(nuovo);
      if (attuale.idRiga && attuale.tipo !== "scorri" && attuale.tipo !== "due-dita") stato.current.trascinamento?.onAnteprima(attuale.idRiga, attuale.tipo, giorni);
    },
    [xNellaTraccia]
  );

  /** Vicino ai bordi, mentre si trascina una data, la linea del tempo scorre da sola. */
  const seguiBordo = useCallback(
    (clientX: number) => {
      bordo.current.clientX = clientX;
      // Serve a portare la data oltre il bordo: resta anche quando il sistema chiede meno movimento
      if (bordo.current.fotogramma !== null || typeof requestAnimationFrame !== "function") return;
      if (velocitaBordo(xNellaTraccia(clientX), stato.current.larghezza) === 0) return;
      bordo.current.ultimo = performance.now();
      const passo = (ora: number) => {
        const attuale = gestoRef.current;
        const velocita = velocitaBordo(xNellaTraccia(bordo.current.clientX), stato.current.larghezza);
        if (!attuale || attuale.tipo === "scorri" || attuale.tipo === "due-dita" || velocita === 0) {
          bordo.current.fotogramma = null;
          return;
        }
        const vista = scorri(stato.current.inquadratura, velocita * (ora - bordo.current.ultimo));
        bordo.current.ultimo = ora;
        stato.current.onInquadratura(vista);
        aggiornaGiorni(attuale, bordo.current.clientX, vista);
        bordo.current.fotogramma = requestAnimationFrame(passo);
      };
      bordo.current.fotogramma = requestAnimationFrame(passo);
    },
    [xNellaTraccia, aggiornaGiorni]
  );

  // La rotella va presa con un ascoltatore non passivo, per fermare lo scorrimento della pagina
  useEffect(() => {
    const elemento = contenitore.current;
    if (!elemento) return;
    const ruota = (evento: WheelEvent) => {
      const { inquadratura: attuale, onInquadratura: cambia, larghezza: largo } = stato.current;
      if (largo <= 0) return;
      const xGrezza = xNellaTraccia(evento.clientX);
      if (evento.ctrlKey || evento.metaKey) {
        evento.preventDefault();
        fermaInerzia();
        const x = Math.min(Math.max(xGrezza, 0), largo);
        cambia(zoomAttorno(attuale, zoomDallaRotella(attuale.pixelGiorno, pixelDellaRotella(evento.deltaY, evento.deltaMode, largo)), x, largo));
        return;
      }
      // Shift e rotella (alcuni browser la girano già in orizzontale) o lo scorrimento orizzontale scorrono nel tempo
      const nelTempo = evento.shiftKey ? evento.deltaX || evento.deltaY : Math.abs(evento.deltaX) > Math.abs(evento.deltaY) ? evento.deltaX : 0;
      // Su e giù la rotella scorre le righe, come in ogni pagina
      if (nelTempo === 0) return;
      evento.preventDefault();
      fermaInerzia();
      cambia(scorri(attuale, pixelDellaRotella(nelTempo, evento.deltaMode, largo)));
    };
    elemento.addEventListener("wheel", ruota, { passive: false });
    return () => elemento.removeEventListener("wheel", ruota);
  }, [contenitore, xNellaTraccia, fermaInerzia]);

  /** Un gesto appena cominciato: ancora un tocco, da capire al primo movimento. */
  const creaGesto = (evento: EventoPuntatore<HTMLDivElement>, xTraccia: number, idRiga: string | null, giorno: string | null, inAttesa: Trascinamento | null): Gesto => ({
    tipo: "scorri",
    asse: null,
    idRiga,
    giorno,
    clientX: evento.clientX,
    clientY: evento.clientY,
    xTraccia,
    scrollTop: contenitore.current?.scrollTop ?? 0,
    inquadratura,
    mosso: false,
    giorni: 0,
    idPuntatore: evento.pointerId,
    inAttesa,
    presa: false,
  });

  const giu = (evento: EventoPuntatore<HTMLDivElement>) => {
    fermaInerzia();
    if (larghezza <= 0) return;
    const tocco = evento.pointerType === "touch";
    if (!tocco && evento.button !== 0) return;
    // I comandi sulla linea del tempo (porta in vista, l'anno vicino) sono pulsanti: niente gesto
    if ((evento.target as HTMLElement).closest("[data-comando]")) return;
    const xTraccia = xNellaTraccia(evento.clientX);
    if (xTraccia < 0) return;
    dita.current.set(evento.pointerId, { x: evento.clientX, y: evento.clientY });

    // Il secondo dito trasforma il gesto nello zoom con due dita
    if (dita.current.size === 2) {
      const attuale = gestoRef.current;
      fermaAttesa();
      fermaBordo();
      if (attuale && attuale.tipo !== "scorri" && attuale.tipo !== "due-dita") stato.current.trascinamento?.onAnnulla();
      const [primo, secondo] = [...dita.current.values()];
      dueDita.current = { medio: xNellaTraccia((primo.x + secondo.x) / 2), distanza: distanza(primo, secondo), inquadratura };
      const nuovo: Gesto = { ...(attuale ?? creaGesto(evento, xTraccia, null, null, null)), tipo: "due-dita", mosso: true, idPuntatore: -1 };
      gestoRef.current = nuovo;
      setGesto(nuovo);
      evento.currentTarget.setPointerCapture?.(evento.pointerId);
      return;
    }
    if (dita.current.size > 2) return;

    // Un movimento animato in corso si ferma dove è arrivato
    onInquadratura(stato.current.inquadratura);
    const bersaglio = evento.target as HTMLElement;
    const maniglia = trascinamento ? (bersaglio.closest<HTMLElement>("[data-maniglia]")?.dataset.maniglia as Trascinamento | undefined) : undefined;
    const riga = bersaglio.closest<HTMLElement>("[data-traccia-riga]")?.dataset.tracciaRiga ?? null;
    const giorno = onGiorno && bersaglio.closest("[data-fascia-note]") ? giornoAllaX(inquadratura, xTraccia) : null;
    const nuovo = creaGesto(evento, xTraccia, riga, giorno, maniglia && tocco ? maniglia : null);
    if (maniglia && !tocco) nuovo.tipo = maniglia;
    evento.currentTarget.setPointerCapture?.(evento.pointerId);
    campioni.current = [{ t: evento.timeStamp, x: evento.clientX, y: evento.clientY }];
    gestoRef.current = nuovo;
    setGesto(nuovo);

    if (nuovo.inAttesa) {
      // Al tocco la data si prende tenendo premuto, senza muovere il dito
      fermaAttesa();
      attesa.current = setTimeout(() => {
        attesa.current = null;
        const attuale = gestoRef.current;
        if (!attuale || attuale.idPuntatore !== nuovo.idPuntatore || attuale.mosso || !attuale.inAttesa) return;
        const preso: Gesto = { ...attuale, tipo: attuale.inAttesa, inAttesa: null, presa: true };
        gestoRef.current = preso;
        setGesto(preso);
        navigator.vibrate?.(10);
      }, PRESSIONE_LUNGA_MS);
    }
  };

  const muovi = (evento: EventoPuntatore<HTMLDivElement>) => {
    if (dita.current.has(evento.pointerId)) dita.current.set(evento.pointerId, { x: evento.clientX, y: evento.clientY });
    const attuale = gestoRef.current;
    if (!attuale) return;

    if (attuale.tipo === "due-dita") {
      const iniziale = dueDita.current;
      if (!iniziale || dita.current.size < 2) return;
      const [primo, secondo] = [...dita.current.values()];
      onInquadratura(
        zoomConDueDita(iniziale.inquadratura, larghezza, iniziale.medio, iniziale.distanza, xNellaTraccia((primo.x + secondo.x) / 2), distanza(primo, secondo))
      );
      return;
    }
    if (attuale.idPuntatore !== evento.pointerId) return;

    const dx = evento.clientX - attuale.clientX;
    const dy = evento.clientY - attuale.clientY;
    if (!attuale.mosso && Math.max(Math.abs(dx), Math.abs(dy)) <= SOGLIA_MOVIMENTO) return;

    if (attuale.tipo === "scorri") {
      fermaAttesa();
      campioni.current.push({ t: evento.timeStamp, x: evento.clientX, y: evento.clientY });
      if (campioni.current.length > 20) campioni.current.shift();
      const asse = attuale.asse ?? (Math.abs(dx) >= Math.abs(dy) ? "x" : "y");
      if (!attuale.mosso) {
        const nuovo = { ...attuale, mosso: true, asse, inAttesa: null };
        gestoRef.current = nuovo;
        setGesto(nuovo);
      }
      if (asse === "x") onInquadratura(scorri(attuale.inquadratura, -dx));
      else if (contenitore.current) contenitore.current.scrollTop = attuale.scrollTop - dy;
      return;
    }

    // Trascinamento di una data: conta il giorno sotto il puntatore, e ai bordi si scorre da sé
    aggiornaGiorni(attuale, evento.clientX, stato.current.inquadratura);
    seguiBordo(evento.clientX);
  };

  const finisci = (evento: EventoPuntatore<HTMLDivElement>) => {
    dita.current.delete(evento.pointerId);
    const attuale = gestoRef.current;
    if (!attuale) return;
    if (attuale.tipo === "due-dita") {
      // Lo zoom con due dita finisce quando si alzano tutte le dita
      if (dita.current.size === 0) {
        dueDita.current = null;
        gestoRef.current = null;
        setGesto(null);
      }
      return;
    }
    if (attuale.idPuntatore !== evento.pointerId) return;
    fermaAttesa();
    fermaBordo();
    gestoRef.current = null;
    setGesto(null);

    if (attuale.tipo === "scorri") {
      if (attuale.mosso) {
        campioni.current.push({ t: evento.timeStamp, x: evento.clientX, y: evento.clientY });
        const velocita = velocitaDaCampioni(campioni.current);
        lancia(attuale.asse ?? "x", attuale.asse === "y" ? velocita.y : velocita.x);
      } else if (attuale.giorno && onGiorno) onGiorno(attuale.giorno);
      else if (attuale.idRiga) onApri(attuale.idRiga);
      return;
    }
    if (!attuale.idRiga) return;
    if (attuale.mosso) trascinamento?.onFine(attuale.idRiga, attuale.tipo, attuale.giorni);
    else {
      trascinamento?.onAnnulla();
      // Un clic sulla barra (non una pressione lunga) apre il dettaglio
      if (!attuale.presa) onApri(attuale.idRiga);
    }
  };

  const interrompi = useCallback(() => {
    const attuale = gestoRef.current;
    dita.current.clear();
    dueDita.current = null;
    fermaAttesa();
    fermaBordo();
    if (!attuale) return;
    gestoRef.current = null;
    setGesto(null);
    if (attuale.tipo === "scorri") {
      if (attuale.asse === "x") stato.current.onInquadratura(attuale.inquadratura);
      else if (attuale.asse === "y" && contenitore.current) contenitore.current.scrollTop = attuale.scrollTop;
    } else if (attuale.tipo !== "due-dita") stato.current.trascinamento?.onAnnulla();
  }, [contenitore, fermaAttesa, fermaBordo]);

  // Esc durante un trascinamento lo annulla
  const trascinaData = Boolean(gesto && gesto.tipo !== "scorri" && gesto.tipo !== "due-dita");
  useEffect(() => {
    if (!trascinaData) return;
    const esc = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return;
      evento.preventDefault();
      interrompi();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [trascinaData, interrompi]);

  return {
    gesto,
    fermaInerzia,
    gestori: { onPointerDown: giu, onPointerMove: muovi, onPointerUp: finisci, onPointerCancel: interrompi },
  };
}
