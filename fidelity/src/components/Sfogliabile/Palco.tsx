import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  MARGINI_PALCO,
  proporzioneApertura,
  puntoNelLibro,
  scorrimentoPerPunto,
  testoApertura,
  ZOOM_ADATTA,
  zoomDallaRotella,
  zoomVicino,
  type Apertura,
  type MarginiPalco,
  type PuntoNelLibro,
} from "./geometria";

/** Da questa larghezza dello schermo le pagine si affiancano come nel volantino aperto. */
const MEDIA_DOPPIA_PAGINA = "(min-width: 768px)";
/** Durata del giro di un foglio, a pagine affiancate e a pagina singola, in ms. */
const DURATA_GIRO = 900;
const DURATA_GIRO_SINGOLA = 650;
/** Il foglio parte piano, accelera a metà e si posa piano, come la carta. */
const ANDATURA_GIRO = "cubic-bezier(0.45, 0.05, 0.25, 1)";
/** Trascinando oltre questi pixel si prende la pagina; sotto è un clic. */
const SOGLIA_TRASCINAMENTO = 6;
/** Lasciata oltre questa parte del giro, la pagina finisce di girare; prima, torna giù. */
const META_GIRO = 0.4;
/** Un colpo veloce gira la pagina anche se è stata alzata poco: px/ms. */
const VELOCITA_COLPO = 0.5;
/** Spessore massimo del volantino ai bordi, in px: cresce con le pagine da quella parte. */
const SPESSORE_MASSIMO = 6;

/* ---------- Doppia pagina e animazioni ---------- */

const ascoltaDoppia = (avvisa: () => void): (() => void) => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(MEDIA_DOPPIA_PAGINA);
  media.addEventListener?.("change", avvisa);
  return () => media.removeEventListener?.("change", avvisa);
};
const leggiDoppia = (): boolean => (typeof window === "undefined" || typeof window.matchMedia !== "function" ? true : window.matchMedia(MEDIA_DOPPIA_PAGINA).matches);

/** Pagine affiancate sugli schermi larghi, una alla volta su quelli stretti. */
export const useDoppiaPagina = (): boolean => useSyncExternalStore(ascoltaDoppia, leggiDoppia, () => true);

/** Il giro animato si fa dove il browser sa animare e l'utente non chiede di ridurre le animazioni. */
const animazioniAttive = (): boolean =>
  typeof window !== "undefined" &&
  typeof Element !== "undefined" &&
  typeof Element.prototype.animate === "function" &&
  !(typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

export type Lato = "sinistra" | "destra" | "singola";

/**
 * Una pagina sul palco: ferma, oppure una faccia del foglio che gira. Il fronte è la pagina che si
 * alza, il retro quella che si posa dall'altra parte della piega: ruotano insieme, come un foglio
 * solo, e ciascuna si nasconde quando volta le spalle a chi guarda.
 */
interface Foglio {
  numero: number;
  lato: Lato;
  ruolo: "fermo" | "fronte" | "retro";
}

interface Giro {
  da: Apertura;
  a: Apertura;
  verso: 1 | -1;
  /** La pagina segue il puntatore: il giro avanza solo trascinando. */
  manuale?: boolean;
}

const singola = (aperta: Apertura): boolean => aperta.sinistra === null && aperta.destra === null;

const foglio = (numero: number | null, lato: Lato, ruolo: Foglio["ruolo"]): Foglio[] => (numero === null ? [] : [{ numero, lato, ruolo }]);

/** Le pagine dell'apertura, ferme. */
const fogliDi = (aperta: Apertura): Foglio[] =>
  singola(aperta) ? foglio(aperta.pagine[0], "singola", "fermo") : [...foglio(aperta.sinistra, "sinistra", "fermo"), ...foglio(aperta.destra, "destra", "fermo")];

/**
 * Le pagine durante il giro, come nel volantino: in avanti si alza la pagina destra e sul suo retro
 * c'è la sinistra dell'apertura nuova, mentre sotto compare la destra nuova; indietro il contrario.
 * A pagina singola la pagina si alza verso sinistra e scopre la successiva, o la precedente torna.
 */
function fogliDelGiro({ da, a, verso }: Giro): Foglio[] {
  if (singola(a)) {
    return verso === 1
      ? [...foglio(a.pagine[0], "singola", "fermo"), ...foglio(da.pagine[0], "singola", "fronte")]
      : [...foglio(da.pagine[0], "singola", "fermo"), ...foglio(a.pagine[0], "singola", "retro")];
  }
  return verso === 1
    ? [...foglio(da.sinistra, "sinistra", "fermo"), ...foglio(a.destra, "destra", "fermo"), ...foglio(a.sinistra, "sinistra", "retro"), ...foglio(da.destra, "destra", "fronte")]
    : [...foglio(a.sinistra, "sinistra", "fermo"), ...foglio(da.destra, "destra", "fermo"), ...foglio(a.destra, "destra", "retro"), ...foglio(da.sinistra, "sinistra", "fronte")];
}

/**
 * Di quanto ruota una pagina per arrivare dall'altra parte della piega: verso chi guarda. La pagina
 * sinistra ruota sul suo bordo destro (la piega), la destra e la singola sul bordo sinistro.
 */
const ribaltamento = (lato: Lato): number => (lato === "sinistra" ? 180 : -180);

/**
 * La rotazione di una faccia a una parte del giro (0-1): il fronte va da piatto a rovescio, il retro
 * da rovescio a piatto, tutti e due passando davanti a chi guarda, come le due facce di un foglio
 * solo. A metà il foglio sta in piedi sulla piega e la carta si incurva un poco: il bordo libero
 * cede verso il basso.
 */
function fotogrammiFaccia(voce: Foglio): Keyframe[] {
  const giro = ribaltamento(voce.lato);
  const cede = voce.lato === "sinistra" ? -1 : 1;
  const ruota = (angolo: number, piega = 0) => ({ transform: `rotateY(${angolo}deg) skewY(${piega}deg)` });
  return voce.ruolo === "fronte"
    ? [ruota(0), { ...ruota(giro * 0.25, 1.6 * cede), offset: 0.25 }, { ...ruota(giro * 0.5, 2.6 * cede), offset: 0.5 }, ruota(giro)]
    : [ruota(giro), { ...ruota(giro * 0.5, 2.6 * cede), offset: 0.5 }, { ...ruota(giro * 0.25, 1.6 * cede), offset: 0.75 }, ruota(0)];
}

/**
 * Luce sulle facce: il fronte si scurisce alzandosi (volta le spalle alla luce) con un riflesso
 * che lo attraversa; il retro arriva in ombra e si schiarisce posandosi.
 */
const fotogrammiOmbraFaccia = (ruolo: Foglio["ruolo"]): Keyframe[] =>
  ruolo === "fronte"
    ? [{ opacity: 0 }, { opacity: 0.12, offset: 0.2 }, { opacity: 0.55, offset: 0.5 }, { opacity: 0.55 }]
    : [{ opacity: 0.5 }, { opacity: 0.5, offset: 0.5 }, { opacity: 0.1, offset: 0.85 }, { opacity: 0 }];

const fotogrammiRiflesso = (ruolo: Foglio["ruolo"]): Keyframe[] =>
  ruolo === "fronte"
    ? [{ opacity: 0, backgroundPosition: "120% 0" }, { opacity: 0.55, backgroundPosition: "40% 0", offset: 0.3 }, { opacity: 0, backgroundPosition: "-20% 0", offset: 0.5 }, { opacity: 0 }]
    : [{ opacity: 0 }, { opacity: 0, backgroundPosition: "120% 0", offset: 0.5 }, { opacity: 0.4, backgroundPosition: "50% 0", offset: 0.72 }, { opacity: 0, backgroundPosition: "-20% 0" }];

/**
 * Ombre portate dal foglio sulle pagine sotto: su quella che si scopre l'ombra è forte appena il
 * foglio si alza e svanisce quando passa la piega; su quella che viene coperta cresce mentre il
 * foglio si posa.
 */
const fotogrammiOmbraScoperta: Keyframe[] = [{ opacity: 0 }, { opacity: 0.9, offset: 0.12 }, { opacity: 0.45, offset: 0.42 }, { opacity: 0, offset: 0.55 }, { opacity: 0 }];
const fotogrammiOmbraCoperta: Keyframe[] = [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 0.75, offset: 0.88 }, { opacity: 0.2 }];

/* ---------- Il palco delle pagine ---------- */

export interface PalcoProps {
  aperta: Apertura;
  doppia: boolean;
  totale: number;
  /** Proporzione (larghezza/altezza) di una pagina. */
  proporzione: (pagina: number) => number;
  /** Le aperture prima e dopo quella davanti all'utente; null ai bordi del volantino. */
  precedente: Apertura | null;
  successiva: Apertura | null;
  onGira: (passo: 1 | -1) => void;
  onVai: (pagina: number) => void;
  /** L'ingrandimento rispetto alle pagine adattate al palco (1). */
  zoom: number;
  /** Lo zoom massimo: la risoluzione reale dell'immagine, almeno il 200%. */
  massimo: number;
  onZoom: (valore: number) => void;
  /** Il palco ha cambiato misure: larghezza e altezza in px CSS. */
  onMisura: (larghezza: number, altezza: number) => void;
  /** Classi dell'altezza del palco, minima compresa (min-h-0 o un valore). */
  altezza: string;
  /**
   * Le icone delle frecce ai lati. Le passa chi usa il palco: <Lucide> porterebbe con se' tutte le icone
   * dell'app anche nel sito pubblico.
   */
  icone: { indietro: ReactNode; avanti: ReactNode };
  /** Margini intorno alle pagine adattate; gli stessi vanno passati ad altezzaAdattata. */
  margini?: MarginiPalco;
  pagina: (numero: number, lato: Lato) => ReactNode;
  /** Le immagini delle pagine vicine, da scaricare prima che servano. */
  daPreparare: readonly string[];
  /** Il palco prende il fuoco all'apertura (lettura a schermo pieno): le frecce girano subito. */
  autoFocus?: boolean;
}

/** Lo spessore delle pagine da una parte del volantino aperto, in px: si vede ai bordi. */
const spessore = (pagine: number): number => (pagine <= 0 ? 0 : Math.min(SPESSORE_MASSIMO, 1 + Math.ceil(pagine / 4)));

/** Dove si è preso il palco: per seguire il foglio col puntatore e decidere al rilascio. */
interface Presa {
  x: number;
  y: number;
  sinistra: number;
  alto: number;
  mosso: boolean;
  tocco: boolean;
  /** Il foglio preso: si gira avanti (1) o indietro (-1); null se non si sta girando. */
  verso: 1 | -1 | null;
  /** La parte del giro sotto il puntatore quando si è preso il foglio: da lì si parte da zero. */
  partenza: number;
  /** Quanto è girato il foglio, 0-1. */
  progresso: number;
  ultimaX: number;
  ultimoTempo: number;
  /** Velocità orizzontale dell'ultimo tratto, px/ms. */
  velocita: number;
}

/** Sotto questi pixel in orizzontale, senza animazioni, il trascinamento non gira la pagina. */
const SOGLIA_GIRO = 60;

const tra = (valore: number, minimo: number, massimo: number): number => Math.min(massimo, Math.max(minimo, valore));

/**
 * Il palco: le pagine aperte come nel volantino stampato, adattate allo spazio, con la piega in
 * mezzo, le pagine che si incurvano verso la piega e lo spessore delle pagine ai bordi. Il foglio
 * gira come carta vera: ruota sulla piega con il fronte e il retro, cambia luce, getta l'ombra
 * sulle pagine sotto e il bordo libero cede un poco. Si gira con i comandi, con le frecce (anche ai
 * lati del palco), con un clic sull'angolo esterno, oppure prendendo la pagina e trascinandola:
 * il foglio segue il puntatore e, lasciato, finisce di girare o torna giù. Ingrandite, le pagine si
 * trascinano per muoversi. Ctrl + rotella (e il pizzico sul touchpad) ingrandisce e riduce tenendo
 * fermo il punto sotto il cursore; la rotella da sola scorre come sempre. Senza animazioni
 * (sistema che le chiede ridotte) la pagina cambia subito. Da tastiera: frecce sinistra e destra
 * (o Pagina su e giù) girano, Home e Fine portano alla copertina e all'ultima, + e - ingrandiscono
 * e riducono, 0 adatta.
 */
export function Palco({
  aperta,
  doppia,
  totale,
  proporzione,
  precedente,
  successiva,
  onGira,
  onVai,
  zoom,
  massimo,
  onZoom,
  onMisura,
  altezza,
  icone,
  margini,
  pagina,
  daPreparare,
  autoFocus = false,
}: PalcoProps) {
  const { orizzontale, verticale } = margini ?? MARGINI_PALCO;
  const palco = useRef<HTMLDivElement>(null);
  const libro = useRef<HTMLDivElement>(null);
  const fogliRef = useRef(new Map<number, HTMLDivElement>());
  const ombraScoperta = useRef<HTMLSpanElement>(null);
  const ombraCoperta = useRef<HTMLSpanElement>(null);
  const animazioni = useRef<Animation[]>([]);

  // Il giro parte quando cambia l'apertura (non quando cambia il modo, pagine affiancate o singole)
  const [mostrata, setMostrata] = useState({ chiave: aperta.chiave, aperta, doppia });
  const [giro, setGiro] = useState<Giro | null>(null);
  if (mostrata.chiave !== aperta.chiave || mostrata.doppia !== doppia) {
    setMostrata({ chiave: aperta.chiave, aperta, doppia });
    setGiro(
      mostrata.doppia === doppia && animazioniAttive()
        ? { da: giro ? giro.a : mostrata.aperta, a: aperta, verso: aperta.chiave > mostrata.chiave ? 1 : -1 }
        : null
    );
  }

  // Il giro: le due facce del foglio, le loro luci e le ombre portate, tutte sullo stesso tempo.
  // Preso col puntatore il giro resta fermo e lo muove il trascinamento; un giro nuovo prima della
  // fine annulla il precedente
  useEffect(() => {
    if (!giro) return;
    const tempi: KeyframeAnimationOptions = {
      duration: singola(giro.a) ? DURATA_GIRO_SINGOLA : DURATA_GIRO,
      easing: giro.manuale ? "linear" : ANDATURA_GIRO,
      fill: "both",
    };
    const elenco: Animation[] = [];
    const anima = (nodo: Element | null | undefined, fotogrammi: Keyframe[]) => {
      if (nodo && typeof nodo.animate === "function") elenco.push(nodo.animate(fotogrammi, tempi));
    };
    for (const voce of fogliDelGiro(giro)) {
      if (voce.ruolo === "fermo") continue;
      const nodo = fogliRef.current.get(voce.numero);
      anima(nodo, fotogrammiFaccia(voce));
      anima(nodo?.querySelector("[data-ombra]"), fotogrammiOmbraFaccia(voce.ruolo));
      anima(nodo?.querySelector("[data-riflesso]"), fotogrammiRiflesso(voce.ruolo));
    }
    anima(ombraScoperta.current, fotogrammiOmbraScoperta);
    anima(ombraCoperta.current, fotogrammiOmbraCoperta);
    animazioni.current = elenco;
    let attivo = true;
    if (giro.manuale) {
      for (const animazione of elenco) animazione.pause();
    } else {
      Promise.all(elenco.map(animazione => animazione.finished)).then(
        () => {
          if (attivo) setGiro(null);
        },
        () => {}
      );
    }
    return () => {
      attivo = false;
      animazioni.current = [];
      for (const animazione of elenco) animazione.cancel();
    };
  }, [giro]);

  // Lo zoom tiene fermo un punto delle pagine: quello sotto il cursore con Ctrl + rotella,
  // altrimenti quello al centro del palco. Il punto al centro si ricorda scorrendo, perché i comandi
  // dello zoom stanno fuori dal palco e cambiano lo zoom senza dire dove
  const centro = useRef<PuntoNelLibro>({ rx: 0.5, ry: 0.5 });
  const ancora = useRef<(PuntoNelLibro & { x: number; y: number }) | null>(null);
  const ricordaCentro = useCallback(() => {
    const nodo = palco.current;
    const pagine = libro.current;
    if (!nodo || !pagine) return;
    const rettangolo = nodo.getBoundingClientRect();
    centro.current = puntoNelLibro(pagine.getBoundingClientRect(), rettangolo.left + nodo.clientWidth / 2, rettangolo.top + nodo.clientHeight / 2);
  }, []);
  const zoomMostrato = useRef(zoom);
  useLayoutEffect(() => {
    if (zoomMostrato.current === zoom) return;
    zoomMostrato.current = zoom;
    const nodo = palco.current;
    const pagine = libro.current;
    const fermo = ancora.current;
    ancora.current = null;
    if (!nodo || !pagine) return;
    const rettangolo = nodo.getBoundingClientRect();
    const x = fermo ? fermo.x : nodo.clientWidth / 2;
    const y = fermo ? fermo.y : nodo.clientHeight / 2;
    const { dx, dy } = scorrimentoPerPunto(pagine.getBoundingClientRect(), fermo ?? centro.current, rettangolo.left + x, rettangolo.top + y);
    nodo.scrollLeft += dx;
    nodo.scrollTop += dy;
    ricordaCentro();
  }, [zoom, ricordaCentro]);

  // Ctrl + rotella, e il pizzico sul touchpad (che il browser manda come rotella con Ctrl):
  // ascolto nativo non passivo, perché il browser non ingrandisca tutta la pagina
  const perRotella = useRef({ zoom, massimo, onZoom });
  useLayoutEffect(() => {
    perRotella.current = { zoom, massimo, onZoom };
  });
  useEffect(() => {
    const nodo = palco.current;
    if (!nodo) return;
    const rotella = (evento: WheelEvent) => {
      if (!evento.ctrlKey && !evento.metaKey) return;
      evento.preventDefault();
      const attuale = perRotella.current;
      const nuovo = zoomDallaRotella(attuale.zoom, evento.deltaY, evento.deltaMode, attuale.massimo);
      if (nuovo === attuale.zoom) return;
      const pagine = libro.current;
      const rettangolo = nodo.getBoundingClientRect();
      if (pagine) {
        ancora.current = {
          ...puntoNelLibro(pagine.getBoundingClientRect(), evento.clientX, evento.clientY),
          x: evento.clientX - rettangolo.left,
          y: evento.clientY - rettangolo.top,
        };
      }
      // Più giri prima del disegno successivo si sommano
      attuale.zoom = nuovo;
      attuale.onZoom(nuovo);
    };
    nodo.addEventListener("wheel", rotella, { passive: false });
    return () => nodo.removeEventListener("wheel", rotella);
  }, []);

  // Le misure del palco servono a sapere fin dove si può ingrandire
  useLayoutEffect(() => {
    const nodo = palco.current;
    if (!nodo) return;
    const misura = () => onMisura(nodo.clientWidth, nodo.clientHeight);
    misura();
    if (typeof ResizeObserver === "undefined") return;
    const osservatore = new ResizeObserver(misura);
    osservatore.observe(nodo);
    return () => osservatore.disconnect();
  }, [onMisura]);

  const destinazione = giro ? giro.a : aperta;
  const fogli = giro ? fogliDelGiro(giro) : fogliDi(aperta);
  const { totale: proporzioneLibro, sinistra } = proporzioneApertura(destinazione, proporzione);
  const piega = proporzioneLibro > 0 ? (sinistra / proporzioneLibro) * 100 : 50;
  const fattore = zoom;
  const ingrandite = zoom > ZOOM_ADATTA + 0.001;

  /**
   * Quanto è girato il foglio (0-1) con il bordo libero sotto il puntatore: il bordo di un foglio
   * girato di un angolo sta, visto di fronte, a larghezza per coseno dalla piega.
   */
  const progressoDi = (x: number, verso: 1 | -1): number => {
    const rettangolo = libro.current?.getBoundingClientRect();
    if (!rettangolo || rettangolo.width <= 0) return 0;
    if (singola(destinazione)) {
      const angolo = Math.acos(tra((x - rettangolo.left) / rettangolo.width, -1, 1)) / Math.PI;
      return verso === 1 ? angolo : 1 - angolo;
    }
    const xPiega = rettangolo.left + (rettangolo.width * piega) / 100;
    const larghezza = verso === 1 ? rettangolo.right - xPiega : xPiega - rettangolo.left;
    if (larghezza <= 0) return 0;
    return Math.acos(tra((verso === 1 ? x - xPiega : xPiega - x) / larghezza, -1, 1)) / Math.PI;
  };

  /** Il foglio lasciato: finisce di girare (e l'apertura nuova diventa quella mostrata) o torna giù. */
  const rilascia = (completa: boolean, preso: Giro) => {
    const elenco = animazioni.current;
    const fine = () => {
      if (completa) {
        // L'apertura nuova è già quella mostrata: cambiando, non riparte un altro giro
        setMostrata({ chiave: preso.a.chiave, aperta: preso.a, doppia });
        setGiro(null);
        onGira(preso.verso);
      } else {
        setGiro(null);
      }
    };
    if (elenco.length === 0) {
      fine();
      return;
    }
    for (const animazione of elenco) {
      animazione.playbackRate = completa ? 1.5 : -1.5;
      animazione.play();
    }
    Promise.all(elenco.map(animazione => animazione.finished)).then(fine, () => {});
  };

  // Trascinare: in orizzontale si prende il foglio e lo si gira; con le pagine ingrandite si sposta
  // la vista (col mouse: al tocco lo scorrimento è del browser). Dopo un trascinamento il clic non
  // apre un box
  const presa = useRef<Presa | null>(null);
  const ignoraClic = useRef(false);
  const giu = (evento: PointerEvent<HTMLDivElement>) => {
    ignoraClic.current = false;
    if (evento.button !== 0 || !palco.current || (giro && !giro.manuale)) return;
    presa.current = {
      x: evento.clientX,
      y: evento.clientY,
      sinistra: palco.current.scrollLeft,
      alto: palco.current.scrollTop,
      mosso: false,
      tocco: evento.pointerType === "touch",
      verso: null,
      partenza: 0,
      progresso: 0,
      ultimaX: evento.clientX,
      ultimoTempo: Date.now(),
      velocita: 0,
    };
  };
  const muovi = (evento: PointerEvent<HTMLDivElement>) => {
    const inizio = presa.current;
    const nodo = palco.current;
    if (!inizio || !nodo) return;
    const dx = evento.clientX - inizio.x;
    const dy = evento.clientY - inizio.y;
    const ora = Date.now();
    if (ora > inizio.ultimoTempo) {
      inizio.velocita = (evento.clientX - inizio.ultimaX) / (ora - inizio.ultimoTempo);
      inizio.ultimaX = evento.clientX;
      inizio.ultimoTempo = ora;
    }
    if (!inizio.mosso && Math.hypot(dx, dy) > SOGLIA_TRASCINAMENTO) {
      inizio.mosso = true;
      const verso: 1 | -1 = dx < 0 ? 1 : -1;
      const vicina = verso === 1 ? successiva : precedente;
      if (!ingrandite && Math.abs(dx) > Math.abs(dy) && vicina) {
        inizio.verso = verso;
        inizio.partenza = progressoDi(inizio.x, verso);
        // Il foglio resta in mano anche se il puntatore esce dal palco
        try {
          nodo.setPointerCapture?.(evento.pointerId);
        } catch {
          // Puntatore già rilasciato: si continua senza
        }
        if (animazioniAttive()) setGiro({ da: aperta, a: vicina, verso, manuale: true });
      }
    }
    if (!inizio.mosso) return;
    if (ingrandite && !inizio.tocco) {
      nodo.scrollLeft = inizio.sinistra - dx;
      nodo.scrollTop = inizio.alto - dy;
      return;
    }
    if (inizio.verso === null) return;
    inizio.progresso = tra((progressoDi(evento.clientX, inizio.verso) - inizio.partenza) / Math.max(0.05, 1 - inizio.partenza), 0, 1);
    const durata = singola(destinazione) ? DURATA_GIRO_SINGOLA : DURATA_GIRO;
    for (const animazione of animazioni.current) animazione.currentTime = inizio.progresso * durata;
  };
  const su = (evento: PointerEvent<HTMLDivElement>) => {
    const inizio = presa.current;
    presa.current = null;
    if (!inizio?.mosso) return;
    ignoraClic.current = true;
    if (inizio.verso === null) return;
    const dx = evento.clientX - inizio.x;
    const dy = evento.clientY - inizio.y;
    if (giro?.manuale) {
      const colpo = -inizio.velocita * inizio.verso > VELOCITA_COLPO;
      rilascia(inizio.progresso > META_GIRO || colpo, giro);
      return;
    }
    // Senza animazioni conta solo quanto si è trascinato
    if (Math.abs(dx) > SOGLIA_GIRO && Math.abs(dx) > Math.abs(dy) * 1.2) onGira(inizio.verso);
  };
  const lascia = () => {
    const inizio = presa.current;
    presa.current = null;
    if (inizio && inizio.verso !== null && giro?.manuale) rilascia(false, giro);
  };
  const clic = (evento: MouseEvent<HTMLDivElement>) => {
    if (!ignoraClic.current) return;
    ignoraClic.current = false;
    evento.preventDefault();
    evento.stopPropagation();
  };

  const tasto = (evento: KeyboardEvent<HTMLDivElement>) => {
    if (evento.altKey || evento.ctrlKey || evento.metaKey) return;
    // I tasti sui box (Invio, spazio) restano ai box
    const azioni: Record<string, () => void> = {
      ArrowLeft: () => onGira(-1),
      PageUp: () => onGira(-1),
      ArrowRight: () => onGira(1),
      PageDown: () => onGira(1),
      Home: () => onVai(1),
      End: () => onVai(totale),
      "+": () => onZoom(zoomVicino(zoom, 1, massimo)),
      "=": () => onZoom(zoomVicino(zoom, 1, massimo)),
      "-": () => onZoom(zoomVicino(zoom, -1, massimo)),
      "0": () => onZoom(ZOOM_ADATTA),
    };
    const azione = azioni[evento.key];
    if (!azione) return;
    evento.preventDefault();
    azione();
  };

  const indietro = precedente !== null;
  const avanti = successiva !== null;
  const posto = (lato: Lato): { left: string; width: string } =>
    lato === "singola" ? { left: "0%", width: "100%" } : lato === "sinistra" ? { left: "0%", width: `${piega}%` } : { left: `${piega}%`, width: `${100 - piega}%` };
  const affiancate = !singola(destinazione);
  const conPiega = affiancate && destinazione.sinistra !== null && destinazione.destra !== null;
  // L'angolo per girare indietro sta sulla pagina sinistra, se c'è (la copertina non ha una pagina a sinistra)
  const angoloIndietro = indietro && !giro && (!affiancate || destinazione.sinistra !== null);
  const angoloAvanti = avanti && !giro && (!affiancate || destinazione.destra !== null);
  // Lo spessore delle pagine prima e dopo quelle aperte, ai bordi del volantino
  const spessorePrima = affiancate && destinazione.sinistra !== null ? spessore(destinazione.pagine[0] - 1) : 0;
  const spessoreDopo = affiancate && destinazione.destra !== null ? spessore(totale - destinazione.pagine[destinazione.pagine.length - 1]) : 0;
  // Le ombre portate: sulla pagina che il foglio scopre e su quella che copre
  const latoScoperto: Lato = !giro || singola(giro.a) ? "singola" : giro.verso === 1 ? "destra" : "sinistra";
  const latoCoperto: Lato = !giro || singola(giro.a) ? "singola" : giro.verso === 1 ? "sinistra" : "destra";
  const sfumaturaDallaPiega = (lato: Lato, forza: number, fino: number) =>
    `linear-gradient(${lato === "sinistra" ? "to left" : "to right"}, rgba(15,23,42,${forza}), rgba(15,23,42,${forza / 3}) ${fino / 3}%, rgba(15,23,42,0) ${fino}%)`;

  return (
    <div className={`relative min-w-0 ${altezza}`}>
      <div
        ref={palco}
        role="region"
        aria-label="Pagine del volantino"
        aria-roledescription="volantino da sfogliare"
        aria-keyshortcuts="ArrowLeft ArrowRight Home End + - 0"
        tabIndex={0}
        data-autofocus={autoFocus ? "" : undefined}
        onKeyDown={tasto}
        onScroll={ricordaCentro}
        onPointerDown={giu}
        onPointerMove={muovi}
        onPointerUp={su}
        onPointerCancel={lascia}
        onLostPointerCapture={lascia}
        onPointerLeave={() => {
          // Senza cattura (browser che non la offrono) uscire dal palco lascia il foglio
          if (presa.current && presa.current.verso === null) presa.current = null;
        }}
        onClickCapture={clic}
        data-testid="lettore-pagine"
        className={`h-full w-full overflow-auto overscroll-contain rounded-control border border-slate-200 bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${ingrandite ? "cursor-grab active:cursor-grabbing" : "cursor-default"}`}
        style={{ containerType: "size", touchAction: ingrandite ? "auto" : "pan-y pinch-zoom" }}
      >
        <div
          className={`flex min-h-full min-w-full ${margini ? "" : "px-4 py-3 sm:px-12"}`}
          style={margini && { padding: `${margini.verticale / 2}rem ${margini.orizzontale / 2}rem` }}
        >
          <div
            ref={libro}
            data-testid="libro"
            data-zoom={fattore}
            data-pagine={destinazione.pagine.join("-")}
            data-giro={giro ? (giro.manuale ? "manuale" : "animato") : undefined}
            className={`relative m-auto flex-none select-none ${giro ? "[&_*]:pointer-events-none" : ""}`}
            style={{
              aspectRatio: String(proporzioneLibro),
              // Gli stessi margini di altezzaAdattata, che calcola lo zoom massimo
              width: `calc(min(100cqw - ${orizzontale}rem, (100cqh - ${verticale}rem) * ${Number(proporzioneLibro.toFixed(4))}) * ${fattore})`,
              perspective: "2200px",
            }}
          >
            {/* Lo spessore delle pagine già sfogliate e di quelle ancora da sfogliare */}
            {spessorePrima > 0 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-[0.6%] right-full rounded-l-sm shadow-sm"
                style={{ width: spessorePrima, background: "repeating-linear-gradient(to left, rgba(148,163,184,0.7) 0 1px, rgba(248,250,252,0.95) 1px 2px)" }}
              />
            )}
            {spessoreDopo > 0 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-[0.6%] left-full rounded-r-sm shadow-sm"
                style={{ width: spessoreDopo, background: "repeating-linear-gradient(to right, rgba(148,163,184,0.7) 0 1px, rgba(248,250,252,0.95) 1px 2px)" }}
              />
            )}
            {fogli.map(voce => {
              const faccia = voce.ruolo !== "fermo";
              return (
                <div
                  key={voce.numero}
                  data-foglio={voce.ruolo}
                  ref={elemento => {
                    if (elemento) fogliRef.current.set(voce.numero, elemento);
                    else fogliRef.current.delete(voce.numero);
                  }}
                  // Un blocco, non un flex: la pagina prende tutta la larghezza del suo posto e
                  // l'altezza dalla sua proporzione, cioè esattamente lo spazio della sua immagine
                  className="absolute inset-y-0 block"
                  style={{
                    ...posto(voce.lato),
                    zIndex: voce.ruolo === "fermo" ? 1 : voce.ruolo === "retro" ? 3 : 4,
                    transformOrigin: voce.lato === "sinistra" ? "right center" : "left center",
                    // Prima che il giro parta il retro sta rovesciato dall'altra parte: non si vede
                    transform: voce.ruolo === "retro" ? `rotateY(${ribaltamento(voce.lato)}deg)` : undefined,
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    willChange: faccia ? "transform" : undefined,
                  }}
                >
                  {pagina(voce.numero, voce.lato)}
                  {/* La carta si incurva verso la piega: un'ombra leggera lungo il dorso */}
                  {voce.lato !== "singola" && (
                    <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: sfumaturaDallaPiega(voce.lato, 0.2, 14) }} />
                  )}
                  {faccia && (
                    <>
                      <span
                        data-ombra=""
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-0"
                        style={{ background: sfumaturaDallaPiega(voce.lato === "singola" ? "destra" : voce.lato, 0.9, 100) }}
                      />
                      <span
                        data-riflesso=""
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-0"
                        style={{
                          backgroundImage: "linear-gradient(100deg, rgba(255,255,255,0) 35%, rgba(255,255,255,0.75) 50%, rgba(255,255,255,0) 65%)",
                          backgroundSize: "250% 100%",
                          backgroundRepeat: "no-repeat",
                        }}
                      />
                    </>
                  )}
                </div>
              );
            })}
            {/* Le ombre che il foglio getta sulle pagine sotto */}
            {giro && (
              <>
                <span
                  ref={ombraScoperta}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 opacity-0"
                  style={{ ...posto(latoScoperto), zIndex: 2, background: sfumaturaDallaPiega(latoScoperto === "singola" ? "destra" : latoScoperto, 0.55, 70) }}
                />
                <span
                  ref={ombraCoperta}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 opacity-0"
                  style={{ ...posto(latoCoperto), zIndex: 2, background: sfumaturaDallaPiega(latoCoperto === "singola" ? "destra" : latoCoperto, 0.5, 80) }}
                />
              </>
            )}
            {/* La piega in mezzo alle pagine affiancate */}
            {conPiega && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-8 -translate-x-1/2 bg-[linear-gradient(to_right,rgba(15,23,42,0)_0%,rgba(15,23,42,0.12)_44%,rgba(15,23,42,0.28)_50%,rgba(15,23,42,0.12)_56%,rgba(15,23,42,0)_100%)]"
                style={{ left: `${piega}%`, zIndex: 2 }}
              />
            )}
            {/* Gli angoli esterni: un clic gira la pagina, come prenderla per l'angolo. Piccoli, per coprire
                poco i box, e piegati solo con il puntatore sopra (gruppo "angolo": il layout ha altri group) */}
            {angoloIndietro && (
              // eslint-disable-next-line no-restricted-syntax -- angolo della pagina solo per il mouse (aria-hidden, fuori dal Tab): da tastiera si gira con i comandi della barra
              <button
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                data-testid="angolo-indietro"
                title="Gira indietro"
                onClick={() => onGira(-1)}
                className="group/angolo absolute bottom-0 left-0 z-[5] h-[7%] w-[5%] cursor-pointer"
              >
                <span className="absolute inset-0 rounded-bl-control bg-[linear-gradient(225deg,transparent_50%,rgba(15,23,42,0.18)_50%,rgba(255,255,255,0.97)_62%,rgba(226,232,240,0.95)_100%)] opacity-0 shadow-[2px_-2px_6px_-2px_rgba(15,23,42,0.35)] transition-opacity group-hover/angolo:opacity-100" />
              </button>
            )}
            {angoloAvanti && (
              // eslint-disable-next-line no-restricted-syntax -- angolo della pagina solo per il mouse (aria-hidden, fuori dal Tab): da tastiera si gira con i comandi della barra
              <button
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                data-testid="angolo-avanti"
                title="Gira avanti"
                onClick={() => onGira(1)}
                className="group/angolo absolute bottom-0 right-0 z-[5] h-[7%] w-[5%] cursor-pointer"
              >
                <span className="absolute inset-0 rounded-br-control bg-[linear-gradient(135deg,transparent_50%,rgba(15,23,42,0.18)_50%,rgba(255,255,255,0.97)_62%,rgba(226,232,240,0.95)_100%)] opacity-0 shadow-[-2px_-2px_6px_-2px_rgba(15,23,42,0.35)] transition-opacity group-hover/angolo:opacity-100" />
              </button>
            )}
          </div>
        </div>
      </div>
      {/* Le frecce ai lati del palco, per il mouse: da tastiera ci sono i comandi e le frecce */}
      {indietro && (
        // eslint-disable-next-line no-restricted-syntax -- freccia ai lati del palco solo per il mouse (aria-hidden, fuori dal Tab): da tastiera ci sono i comandi della barra
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="freccia-indietro"
          onClick={() => onGira(-1)}
          className="absolute left-2 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/90 text-slate-600 shadow-sm transition hover:bg-white hover:text-slate-900 sm:flex"
        >
          {icone.indietro}
        </button>
      )}
      {avanti && (
        // eslint-disable-next-line no-restricted-syntax -- freccia ai lati del palco solo per il mouse (aria-hidden, fuori dal Tab): da tastiera ci sono i comandi della barra
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="freccia-avanti"
          onClick={() => onGira(1)}
          className="absolute right-2 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/90 text-slate-600 shadow-sm transition hover:bg-white hover:text-slate-900 sm:flex"
        >
          {icone.avanti}
        </button>
      )}
      {/* Le immagini delle pagine vicine si scaricano prima, perché girando pagina siano pronte */}
      <div hidden data-testid="pagine-pronte">
        {daPreparare.map(url => (
          <img key={url} src={url} alt="" decoding="async" />
        ))}
      </div>
      <p aria-live="polite" className="sr-only">
        {testoApertura(aperta.pagine)} di {totale}
      </p>
    </div>
  );
}
