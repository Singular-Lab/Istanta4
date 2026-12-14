import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import { useTooltip } from "@/components/Grafici";
import { twMerge } from "@/utils/twMerge";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { PeriodoCalendario } from "../../../lib/consultazione/calendarioPromo";
import {
  aggiungiGiorni,
  giornoBreve,
  giornoDellaSettimana,
  mesiDelPeriodo,
  numeroGiorno,
  periodoBreve,
  settimaneDelPeriodo,
} from "../../../lib/pianificazione/lineaDelTempo";
import type { Trascinamento } from "../../../lib/pianificazione/modificheDate";
import { ricorrenzeDelPeriodo, type Ricorrenza } from "../../../lib/pianificazione/ricorrenze";
import {
  estremiDi,
  inquadraturaPerVedere,
  inquadraturaSu,
  periodoVisibile,
  primaRigaInVista,
  scorri,
  tocca,
  xDelGiorno,
  ZOOM_CON_GIORNI,
  zoomAttorno,
  type Inquadratura,
} from "../../../lib/pianificazione/vistaContinua";
import type { CambioInquadratura } from "./BarraLineaDelTempo";
import { movimentoRidotto } from "./movimento";
import { NavigatoreAnno } from "./NavigatoreAnno";
import { useGesti } from "./useGesti";

/** Le fasi che una riga può disegnare: la validità piena o grigia, la visibilità anticipata, la lavorazione. */
export type TipoFase = "validita" | "validita-neutra" | "visibilita" | "lavorazione";

export interface FaseRiga {
  tipo: TipoFase;
  dal: string;
  al: string;
  /** Nome della fase nel tooltip, per esempio "Valida" o "Visibile in anticipo". */
  etichetta: string;
}

/** Un giorno segnato sulla riga, per esempio la consegna dei materiali. */
export interface PuntoRiga {
  giorno: string;
  etichetta: string;
  /** Il punto chiede attenzione (consegna in ritardo): rosso invece che scuro. */
  allarme?: boolean;
}

export interface RigaLineaDelTempo {
  id: string;
  titolo: string;
  /** Sotto il titolo: date, GDO, stato, numeri dei kit. */
  sottotitolo?: ReactNode;
  /** Le fasi della riga a parole, per le tecnologie assistive, quando il sottotitolo non le dice già. */
  descrizione?: string;
  fasi: FaseRiga[];
  punti?: PuntoRiga[];
  /** La riga ha date cambiate e non ancora salvate. */
  modificata?: boolean;
  /** Le date salvate, quando quelle disegnate sono diverse: restano come ombra tratteggiata. */
  prima?: { dal: string; al: string; consegna: string | null } | null;
}

export type SegnoLegenda = "validita" | "validita-neutra" | "visibilita" | "lavorazione" | "consegna" | "consegna-allarme";

export interface VoceLegendaLineaDelTempo {
  segno: SegnoLegenda;
  etichetta: string;
}

/** Il trascinamento delle date: senza, le barre si leggono soltanto e trascinarle scorre la linea del tempo. */
export interface TrascinamentoDate {
  /** Durante il trascinamento, a ogni giorno di spostamento. */
  onAnteprima: (id: string, tipo: Trascinamento, giorni: number) => void;
  /** Al rilascio. */
  onFine: (id: string, tipo: Trascinamento, giorni: number) => void;
  /** Esc durante il trascinamento. */
  onAnnulla: () => void;
}

export interface NoteSullaLinea {
  /** Quante note ha ogni giorno (AAAA-MM-GG). */
  perGiorno: ReadonlyMap<string, number>;
  giornoScelto: string | null;
  onGiorno: (giorno: string) => void;
}

export interface LineaDelTempoProps {
  righe: RigaLineaDelTempo[];
  inquadratura: Inquadratura;
  /**
   * Con `animata` la linea del tempo ci arriva con un movimento breve (frecce, navigatore); con
   * `segui` è un salto, e l'elenco si porta poi sulla prima riga in vista.
   */
  onInquadratura: (cambio: CambioInquadratura, animata?: boolean, segui?: boolean) => void;
  /** La larghezza della traccia dei giorni, a ogni cambio. */
  onLarghezza: (larghezza: number) => void;
  /** Il giorno della linea "oggi" (ISO). */
  oggi: string;
  ricorrenze: boolean;
  /** Nome della linea del tempo per le tecnologie assistive. */
  titolo: string;
  /** Intestazione della colonna dei nomi. */
  nomeColonna: string;
  legenda: VoceLegendaLineaDelTempo[];
  /** La riga il cui dettaglio è aperto a lato. */
  scelta: string | null;
  onApri: (id: string) => void;
  /** L'id del dettaglio a lato, per aria-controls dei nomi. */
  idPannello: string;
  /** La fascia delle note sotto l'asse; null per non mostrarla. */
  note: NoteSullaLinea | null;
  trascinamento: TrascinamentoDate | null;
  /** Cosa dire al posto delle righe quando non ce ne sono: la linea del tempo resta, per scorrere altrove. */
  vuoto?: ReactNode;
  /** Gli anni delle righe (il periodo caricato): quando cambia il primo, l'elenco si porta sulla prima riga in vista. */
  periodo: PeriodoCalendario;
  /** Il numero dei salti (Oggi, Vai al giorno, navigatore): a ogni nuovo salto l'elenco si porta sulla prima riga in vista. */
  segui: number;
  /** Le righe di un anno nuovo stanno arrivando: l'elenco aspetta a portarsi sulla prima riga in vista. */
  aggiornando: boolean;
  className?: string;
}

export const LARGHEZZA_COLONNA = 288;

const CLASSI_FASE: Readonly<Record<TipoFase, string>> = {
  validita: "top-1/2 h-6 -translate-y-1/2 rounded-md bg-primary text-white",
  "validita-neutra": "top-1/2 h-6 -translate-y-1/2 rounded-md bg-slate-200 text-slate-700",
  visibilita: "top-1/2 h-6 -translate-y-1/2 rounded-l-md bg-primary/20",
  lavorazione: "top-1/2 h-0 -translate-y-1/2 border-t-2 border-dashed border-slate-400",
};

/** Il segno della legenda, uguale a come la fase è disegnata. */
function Segno({ segno }: { segno: SegnoLegenda }) {
  if (segno === "consegna" || segno === "consegna-allarme") {
    return <span aria-hidden="true" className={twMerge("inline-block h-2.5 w-2.5 rotate-45", segno === "consegna" ? "bg-slate-700" : "bg-danger")} />;
  }
  if (segno === "lavorazione") return <span aria-hidden="true" className="inline-block w-5 border-t-2 border-dashed border-slate-400" />;
  const classi = { validita: "bg-primary", "validita-neutra": "bg-slate-200", visibilita: "bg-primary/20" }[segno];
  return <span aria-hidden="true" className={twMerge("inline-block h-3 w-5 rounded-sm", classi)} />;
}

/** L'elenco si porta sulla prima riga in vista quando la linea del tempo è ferma da così poco. */
const ATTESA_PRIMA_DI_SEGUIRE_MS = 120;

/** Porta l'elenco a `top`, con un movimento breve se il sistema non chiede meno movimento. */
function scorriElenco(elenco: HTMLElement, top: number) {
  if (typeof elenco.scrollTo === "function") elenco.scrollTo({ top, behavior: movimentoRidotto() ? "auto" : "smooth" });
  else elenco.scrollTop = top;
}

const segnoGiorni = (giorni: number) => `${giorni > 0 ? "+" : ""}${giorni} ${Math.abs(giorni) === 1 ? "giorno" : "giorni"}`;

/**
 * Linea del tempo continua a righe (una per promozione): mesi, settimane ISO, giorni (ingrandendo) e
 * ricorrenze in testa, la fascia delle note, la colonna dei nomi a sinistra, le fasi sull'asse e la
 * linea di oggi. Sulla traccia la rotella scorre nel tempo e con Ctrl (o il pinch) ingrandisce
 * tenendo fermo il giorno sotto il puntatore; trascinare lo sfondo scorre. Con `trascinamento` la
 * barra della validità, i suoi bordi e il rombo della consegna si trascinano. Da tastiera, sulla
 * linea del tempo: frecce sinistra e destra scorrono, + e - ingrandiscono, Home torna a oggi; sui
 * nomi le frecce su e giù passano da una riga all'altra e Invio apre il dettaglio a lato.
 *
 * Le righe sono quelle degli anni in vista (`periodo`) e restano ferme mentre si scorre nel tempo: una
 * riga con le fasi fuori vista si attenua e la sua data porta la barra in vista. Entrando in un anno
 * dopo, le sue righe si aggiungono in fondo; lasciandone uno, le sue escono. L'elenco non scorre da
 * solo, tranne all'apertura, dopo un salto e quando cambia il primo anno, quando si porta sulla prima
 * riga in vista; se nell'elenco visibile non resta nessuna riga in vista, "Promozioni in vista" ce lo porta.
 */
export function LineaDelTempo({
  righe,
  inquadratura,
  onInquadratura,
  onLarghezza,
  oggi,
  ricorrenze: conRicorrenze,
  titolo,
  nomeColonna,
  legenda,
  scelta,
  onApri,
  idPannello,
  note,
  trascinamento,
  vuoto,
  periodo,
  segui,
  aggiornando,
  className,
}: LineaDelTempoProps) {
  const { conTooltip, tooltip } = useTooltip();
  const contenitore = useRef<HTMLDivElement | null>(null);
  const tracciaIntestazione = useRef<HTMLDivElement | null>(null);
  const intestazione = useRef<HTMLDivElement | null>(null);
  const fuochi = useRef(new Map<string, HTMLElement>());
  const elementiRighe = useRef(new Map<string, HTMLLIElement>());
  const [larghezza, setLarghezza] = useState(0);

  useLayoutEffect(() => {
    const elemento = tracciaIntestazione.current;
    if (!elemento) return;
    const misura = () => {
      const nuova = Math.round(elemento.getBoundingClientRect().width);
      if (nuova > 0) setLarghezza(nuova);
    };
    misura();
    if (typeof ResizeObserver === "undefined") return;
    const osservatore = new ResizeObserver(misura);
    osservatore.observe(elemento);
    return () => osservatore.disconnect();
  }, []);

  useEffect(() => {
    if (larghezza > 0) onLarghezza(larghezza);
  }, [larghezza, onLarghezza]);

  const { gesto, gestori, fermaInerzia } = useGesti({
    contenitore,
    traccia: tracciaIntestazione,
    inquadratura,
    onInquadratura,
    larghezza,
    trascinamento,
    onApri,
    onGiorno: note?.onGiorno ?? null,
  });

  /* ---------- Asse ---------- */

  const { pixelGiorno } = inquadratura;
  const visibile = periodoVisibile(inquadratura, Math.max(larghezza, 1));
  // Un giorno di margine ai lati: le etichette che escono a metà restano leggibili
  const asseDal = aggiungiGiorni(visibile.dal, -1);
  const asseAl = aggiungiGiorni(visibile.al, 1);
  const asse = { dal: asseDal, al: asseAl };
  const x = (giorno: string) => xDelGiorno(inquadratura, giorno);
  const mesi = mesiDelPeriodo(asse);
  const settimane = settimaneDelPeriodo(asse);
  const conGiorni = pixelGiorno >= ZOOM_CON_GIORNI;
  const giorniVisibili = useMemo(() => {
    if (pixelGiorno < 8) return [];
    const elenco: string[] = [];
    for (let giorno = asseDal; giorno <= asseAl; giorno = aggiungiGiorni(giorno, 1)) elenco.push(giorno);
    return elenco;
  }, [asseDal, asseAl, pixelGiorno]);
  const xOggi = x(oggi) + pixelGiorno / 2;
  const conOggi = xOggi >= 0 && xOggi <= larghezza;

  // Le ricorrenze vicine vanno su due file, così i nomi non si coprono
  const ricorrenze = useMemo(() => {
    if (!conRicorrenze) return [];
    return ricorrenzeDelPeriodo({ dal: asseDal, al: asseAl }).reduce<Array<Ricorrenza & { x: number; corsia: number }>>((elenco, ricorrenza) => {
      const xRicorrenza = (numeroGiorno(ricorrenza.giorno) - inquadratura.inizio + 0.5) * pixelGiorno;
      const precedente = elenco.at(-1);
      const corsia = precedente && xRicorrenza - precedente.x < 90 && precedente.corsia === 0 ? 1 : 0;
      return [...elenco, { ...ricorrenza, x: xRicorrenza, corsia }];
    }, []);
  }, [conRicorrenze, asseDal, asseAl, inquadratura.inizio, pixelGiorno]);

  /* ---------- Righe in vista ---------- */

  // Il primo e l'ultimo giorno di ogni riga, fasi e punti insieme
  const estremiRighe = useMemo(
    () => righe.map(riga => estremiDi([...riga.fasi, ...(riga.punti ?? []).map(punto => ({ dal: punto.giorno, al: punto.giorno }))])),
    [righe]
  );
  const { dal: visibileDal, al: visibileAl } = visibile;

  /** Porta l'elenco sulla prima riga con un giorno nel visibile, se ce n'è una. */
  const portaElencoInVista = useCallback(
    (vista: PeriodoCalendario) => {
      const indice = primaRigaInVista(estremiRighe, vista);
      const elemento = indice >= 0 ? elementiRighe.current.get(righe[indice].id) : undefined;
      // L'intestazione è fissa in alto: scorrere quanto la riga dista dalla cima del corpo la mette sotto l'intestazione
      if (elemento && contenitore.current) scorriElenco(contenitore.current, elemento.offsetTop);
    },
    [estremiRighe, righe]
  );

  // All'apertura, a ogni salto e quando cambia il primo anno delle righe (righe uscite dalla cima o
  // arrivate sopra) l'elenco si porta sulla prima riga in vista
  const [daSeguire, setDaSeguire] = useState(true);
  const seguiti = useRef({ segui, anno: periodo.dal });
  useEffect(() => {
    if (seguiti.current.segui === segui && seguiti.current.anno === periodo.dal) return;
    seguiti.current = { segui, anno: periodo.dal };
    setDaSeguire(true);
  }, [segui, periodo.dal]);
  const inGesto = gesto !== null;
  useEffect(() => {
    if (!daSeguire || aggiornando || inGesto || larghezza <= 0) return;
    // A linea del tempo ferma: durante un movimento il visibile cambia a ogni fotogramma
    const attesa = setTimeout(() => {
      setDaSeguire(false);
      portaElencoInVista(periodoVisibile(inquadratura, larghezza));
    }, ATTESA_PRIMA_DI_SEGUIRE_MS);
    return () => clearTimeout(attesa);
  }, [daSeguire, aggiornando, inGesto, larghezza, inquadratura, portaElencoInVista]);

  // Da che parte dell'elenco stanno le righe in vista, quando nessuna è nell'elenco visibile
  const [versoInVista, setVersoInVista] = useState<"su" | "giu" | null>(null);
  const misuraElenco = useCallback(() => {
    const elenco = contenitore.current;
    if (!elenco || elenco.clientHeight <= 0) {
      setVersoInVista(null);
      return;
    }
    const vista = { dal: visibileDal, al: visibileAl };
    const sopra = elenco.scrollTop;
    const sotto = sopra + elenco.clientHeight - (intestazione.current?.offsetHeight ?? 0);
    let prima: HTMLLIElement | null = null;
    for (const [indice, riga] of righe.entries()) {
      const estremi = estremiRighe[indice];
      const elemento = elementiRighe.current.get(riga.id);
      if (!estremi || !elemento || !tocca(estremi, vista)) continue;
      if (elemento.offsetTop < sotto && elemento.offsetTop + elemento.offsetHeight > sopra) {
        setVersoInVista(null);
        return;
      }
      prima ??= elemento;
    }
    setVersoInVista(prima === null ? null : prima.offsetTop < sopra ? "su" : "giu");
  }, [righe, estremiRighe, visibileDal, visibileAl]);
  useEffect(misuraElenco, [misuraElenco]);

  /* ---------- Tastiera ---------- */

  const tastoTraccia = (evento: KeyboardEvent<HTMLDivElement>) => {
    if (larghezza <= 0 || evento.target !== evento.currentTarget) return;
    const centro = larghezza / 2;
    // Ogni tasto parte da dove sta andando il movimento precedente: tenere premuto scorre a passi pieni
    const passo = (attuale: Inquadratura) => Math.max(attuale.pixelGiorno * 7, larghezza / 8);
    let cambio: ((attuale: Inquadratura) => Inquadratura) | null = null;
    if (evento.key === "ArrowLeft") cambio = attuale => scorri(attuale, -passo(attuale));
    else if (evento.key === "ArrowRight") cambio = attuale => scorri(attuale, passo(attuale));
    else if (evento.key === "+" || evento.key === "=") cambio = attuale => zoomAttorno(attuale, attuale.pixelGiorno * 1.25, centro, larghezza);
    else if (evento.key === "-" || evento.key === "_") cambio = attuale => zoomAttorno(attuale, attuale.pixelGiorno / 1.25, centro, larghezza);
    else if (evento.key === "Home") cambio = attuale => inquadraturaSu(oggi, larghezza, attuale.pixelGiorno);
    if (!cambio) return;
    evento.preventDefault();
    fermaInerzia();
    // Home è un salto, come Oggi: l'elenco si porta poi sulla prima riga in vista
    onInquadratura(cambio, true, evento.key === "Home");
  };

  const tastoNome = (evento: KeyboardEvent<HTMLElement>, indice: number) => {
    const verso = evento.key === "ArrowDown" ? 1 : evento.key === "ArrowUp" ? -1 : 0;
    if (verso === 0) return;
    const destinazione = righe[indice + verso];
    if (!destinazione) return;
    evento.preventDefault();
    fuochi.current.get(destinazione.id)?.focus();
  };

  /* ---------- Disegno ---------- */

  const stile = (dal: string, al: string) => {
    const sinistra = x(dal);
    return { left: sinistra, width: x(aggiungiGiorni(al, 1)) - sinistra };
  };
  const fuori = (dal: string, al: string) => x(aggiungiGiorni(al, 1)) < 0 || x(dal) > larghezza;

  const trascinata = gesto && gesto.tipo !== "scorri" && gesto.tipo !== "due-dita" && (gesto.mosso || gesto.presa) ? gesto : null;
  const cursore = gesto?.mosso ? (gesto.tipo === "scorri" || gesto.tipo === "due-dita" ? "cursor-grabbing" : "cursor-ew-resize") : "cursor-grab";
  // Durante un gesto i tooltip tacciono: seguirebbero il puntatore sopra barre che si muovono
  const conTooltipFermo = (dati: Parameters<typeof conTooltip>[0]): Partial<ReturnType<typeof conTooltip>> => (gesto?.mosso ? {} : conTooltip(dati));

  const sfondo = (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {mesi.map((mese, indice) => (
        <div
          key={mese.dal}
          className={twMerge("absolute inset-y-0 border-l border-slate-200", indice % 2 === 1 && "bg-slate-50 dark:bg-slate-100/40")}
          style={stile(mese.dal, mese.al)}
        />
      ))}
      {pixelGiorno >= 8 &&
        giorniVisibili
          .filter(giorno => giornoDellaSettimana(giorno) >= 6)
          .map(giorno => <div key={giorno} className="absolute inset-y-0 bg-slate-100/70 dark:bg-slate-100/30" style={stile(giorno, giorno)} />)}
      {settimane.slice(1).map(settimana => (
        <div key={settimana.dal} className="absolute inset-y-0 border-l border-dotted border-slate-200" style={{ left: x(settimana.dal) }} />
      ))}
      {ricorrenze.map(ricorrenza => (
        <div key={ricorrenza.giorno} className="absolute inset-y-0 border-l border-dashed border-amber-400/70" style={{ left: ricorrenza.x }} />
      ))}
      {note?.giornoScelto && <div className="absolute inset-y-0 bg-sky-500/10" style={stile(note.giornoScelto, note.giornoScelto)} />}
    </div>
  );

  return (
    <figure className={twMerge("m-0 min-w-0", className)}>
      <NavigatoreAnno inquadratura={inquadratura} larghezza={larghezza} oggi={oggi} onInquadratura={onInquadratura} colonna={LARGHEZZA_COLONNA} />
      <div className="relative">
        <div
          ref={contenitore}
          className="relative max-h-[70vh] overflow-y-auto overscroll-contain rounded-control border border-slate-200"
          onScroll={misuraElenco}
          {...gestori}
        >
          {/* Intestazione fissa in alto: mesi, settimane, giorni, ricorrenze, note */}
          <div ref={intestazione} className="sticky top-0 z-30 flex border-b border-slate-200 bg-white">
            <div className="flex flex-none flex-col justify-end border-r border-slate-200 px-4 pb-2 text-xs font-semibold text-slate-600" style={{ width: LARGHEZZA_COLONNA }}>
              <span>{nomeColonna}</span>
              {note && <span className="mt-auto pt-1 text-2xs font-normal text-slate-500">Note: scegli un giorno</span>}
            </div>
            <div
              ref={tracciaIntestazione}
              role="group"
              aria-label={`${titolo}: frecce per scorrere, + e - per ingrandire, Home per oggi`}
              aria-roledescription="linea del tempo"
              tabIndex={0}
              onKeyDown={tastoTraccia}
              className={twMerge("relative min-w-0 flex-1 touch-none select-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50", cursore)}
            >
              <div className="relative h-7">
                {mesi.map(mese => {
                  const { left, width } = stile(mese.dal, mese.al);
                  // L'etichetta resta al bordo sinistro finché il mese è in vista
                  const sinistra = Math.max(left, 0);
                  const larga = left + width - sinistra;
                  return (
                    <div
                      key={mese.dal}
                      data-mese={mese.etichetta}
                      className="absolute inset-y-0 truncate border-l border-slate-200 px-2 pt-1.5 text-xs font-semibold capitalize text-slate-700"
                      style={{ left: sinistra, width: Math.max(larga, 0) }}
                      title={mese.etichetta}
                    >
                      {larga > 90 ? mese.etichetta : larga > 28 ? mese.breve : ""}
                    </div>
                  );
                })}
                {conOggi && (
                  <span data-oggi={oggi} className="absolute top-1 z-10 -translate-x-1/2 rounded-full bg-danger px-1.5 text-3xs font-bold leading-4 text-white" style={{ left: xOggi }}>
                    oggi
                  </span>
                )}
              </div>
              <div className="relative h-6 border-t border-slate-100">
                {settimane.map(settimana => {
                  const { left, width } = stile(settimana.dal, settimana.al);
                  return (
                    <div
                      key={settimana.dal}
                      data-settimana={settimana.numero}
                      className="absolute inset-y-0 truncate border-l border-slate-100 px-1 pt-1 text-3xs tabular-nums text-slate-500"
                      style={{ left, width }}
                      title={settimana.etichetta}
                    >
                      {width > 110 ? settimana.etichetta : width > 22 ? settimana.breve : ""}
                    </div>
                  );
                })}
              </div>
              {conGiorni && (
                <div className="relative h-5 border-t border-slate-100">
                  {giorniVisibili.map(giorno => (
                    <div
                      key={giorno}
                      data-giorno={giorno}
                      className={twMerge(
                        "absolute inset-y-0 text-center text-3xs leading-5 tabular-nums text-slate-500",
                        giornoDellaSettimana(giorno) >= 6 && "text-slate-400",
                        giorno === oggi && "font-bold text-danger"
                      )}
                      style={stile(giorno, giorno)}
                    >
                      {Number(giorno.slice(8))}
                    </div>
                  ))}
                </div>
              )}
              {conRicorrenze && (
                <div className="relative h-10 border-t border-slate-100" aria-label="Ricorrenze" role="list">
                  {ricorrenze.map(ricorrenza => (
                    <span
                      key={ricorrenza.giorno}
                      role="listitem"
                      data-ricorrenza={ricorrenza.giorno}
                      className={twMerge(
                        "absolute max-w-28 -translate-x-1/2 truncate rounded bg-amber-50 px-1 text-3xs font-medium leading-4 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-200",
                        ricorrenza.corsia === 0 ? "top-1" : "top-5"
                      )}
                      style={{ left: ricorrenza.x }}
                      {...conTooltip({ titolo: ricorrenza.nome, sottotitolo: giornoBreve(ricorrenza.giorno) })}
                    >
                      {ricorrenza.nome}
                      <span className="sr-only">, {giornoBreve(ricorrenza.giorno)}</span>
                    </span>
                  ))}
                </div>
              )}
              {note && (
                <div data-fascia-note="" className="relative h-7 cursor-copy border-t border-slate-100 bg-slate-50/60 dark:bg-slate-100/30" title="Scegli un giorno per leggere o scrivere le sue note">
                  {note.giornoScelto && <div aria-hidden="true" className="absolute inset-y-0 bg-sky-500/15" style={stile(note.giornoScelto, note.giornoScelto)} />}
                  {[...note.perGiorno].map(([giorno, numero]) =>
                    fuori(giorno, giorno) ? null : (
                      <span
                        key={giorno}
                        data-nota-giorno={giorno}
                        className="absolute top-1 flex h-5 min-w-5 -translate-x-1/2 items-center justify-center rounded-full rounded-bl-sm bg-sky-700 px-1 text-3xs font-bold text-white"
                        style={{ left: x(giorno) + pixelGiorno / 2 }}
                        {...conTooltip({ titolo: `${numero === 1 ? "1 nota" : `${numero} note`}`, sottotitolo: giornoBreve(giorno) })}
                      >
                        {numero}
                      </span>
                    )
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Corpo: una riga per voce, lo sfondo dell'asse dietro alle tracce */}
          <div className="relative">
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0" style={{ left: LARGHEZZA_COLONNA }}>
              {sfondo}
            </div>
            <ul aria-label={titolo} className="relative m-0 list-none p-0">
              {righe.map((riga, indice) => {
                const aperta = scelta === riga.id;
                const validita = riga.fasi.find(fase => fase.tipo === "validita" || fase.tipo === "validita-neutra");
                const tuttaPrima = validita && x(aggiungiGiorni(validita.al, 1)) < 0;
                const tuttaDopo = validita && x(validita.dal) > larghezza;
                const inTrascinamento = trascinata?.idRiga === riga.id ? trascinata : null;
                // Una riga con le fasi tutte fuori vista resta al suo posto, attenuata
                const estremi = estremiRighe[indice];
                const inVista = estremi !== null && tocca(estremi, visibile);
                return (
                  <li
                    key={riga.id}
                    ref={elemento => {
                      if (elemento) elementiRighe.current.set(riga.id, elemento);
                      else elementiRighe.current.delete(riga.id);
                    }}
                    data-riga={riga.id}
                    data-fuori-vista={inVista ? undefined : ""}
                    className={twMerge("flex border-b border-slate-200", aperta && "bg-primary/5")}
                  >
                    <div className="z-10 flex min-h-14 flex-none items-start border-r border-slate-200 bg-white py-2 pl-3 pr-3" style={{ width: LARGHEZZA_COLONNA }}>
                      {/* eslint-disable-next-line no-restricted-syntax -- nome della riga della linea del tempo: apre il dettaglio a lato con aria-expanded e aria-controls, e le frecce su e giù passano da una riga all'altra */}
                      <button
                        ref={elemento => {
                          if (elemento) fuochi.current.set(riga.id, elemento);
                          else fuochi.current.delete(riga.id);
                        }}
                        type="button"
                        aria-expanded={aperta}
                        aria-controls={aperta ? idPannello : undefined}
                        onClick={() => onApri(riga.id)}
                        onKeyDown={evento => tastoNome(evento, indice)}
                        className={twMerge(
                          "block w-full min-w-0 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                          aperta && "text-primary",
                          !inVista && !aperta && "opacity-60"
                        )}
                      >
                        <span className={twMerge("block truncate text-sm font-semibold", aperta ? "text-primary" : "text-slate-800")} title={riga.titolo}>
                          {riga.titolo}
                          {riga.modificata && <span className="ml-1.5 align-middle text-2xs font-semibold text-amber-700 dark:text-amber-300">da salvare</span>}
                        </span>
                        {riga.sottotitolo && <span className="mt-0.5 block text-xs font-normal text-slate-500">{riga.sottotitolo}</span>}
                        {riga.descrizione && <span className="sr-only">{riga.descrizione}</span>}
                      </button>
                    </div>
                    <div
                      data-traccia-riga={riga.id}
                      aria-hidden="true"
                      className={twMerge("relative min-w-0 flex-1 touch-none select-none overflow-hidden", cursore)}
                    >
                      {/* Le date salvate, sotto quelle cambiate: si vede da dove si è partiti */}
                      {riga.prima && !fuori(riga.prima.dal, riga.prima.al) && (
                        <div
                          data-prima={`${riga.prima.dal}/${riga.prima.al}`}
                          className="pointer-events-none absolute top-1/2 h-6 -translate-y-1/2 rounded-md border-2 border-dashed border-slate-400 dark:border-slate-500"
                          style={stile(riga.prima.dal, riga.prima.al)}
                        />
                      )}
                      {riga.prima?.consegna && riga.prima.consegna !== riga.punti?.[0]?.giorno && !fuori(riga.prima.consegna, riga.prima.consegna) && (
                        <div
                          data-prima-consegna={riga.prima.consegna}
                          className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-dashed border-slate-500"
                          style={{ left: x(riga.prima.consegna) + pixelGiorno / 2 }}
                        />
                      )}
                      {riga.fasi.map(fase => {
                        if (fuori(fase.dal, fase.al)) return null;
                        const piena = fase.tipo === "validita" || fase.tipo === "validita-neutra";
                        const { left, width } = stile(fase.dal, fase.al);
                        const testo = piena && width > 70 ? periodoBreve(fase.dal, fase.al) : null;
                        const trascinabile = piena && trascinamento !== null;
                        // I bordi si prendono anche un poco fuori dalla barra; su una barra stretta resta il centro per spostarla
                        const maniglia = Math.max(6, Math.min(14, width / 3));
                        return (
                          <div
                            key={`${fase.tipo}-${fase.dal}`}
                            data-fase={fase.tipo}
                            data-maniglia={trascinabile ? "sposta" : undefined}
                            className={twMerge(
                              "absolute flex items-center",
                              CLASSI_FASE[fase.tipo],
                              trascinabile && "cursor-move",
                              riga.modificata && piena && "ring-2 ring-warning ring-offset-1",
                              inTrascinamento && piena && "shadow-lg"
                            )}
                            style={{ left, width }}
                            {...conTooltipFermo({ titolo: riga.titolo, sottotitolo: `${fase.etichetta}: ${periodoBreve(fase.dal, fase.al)}` })}
                          >
                            {testo && <span className="pointer-events-none min-w-0 truncate px-2 text-2xs font-semibold tabular-nums">{testo}</span>}
                            {trascinabile && (
                              <>
                                <span
                                  data-maniglia="inizio"
                                  className="absolute -inset-y-1 z-10 cursor-ew-resize rounded-l-md hover:bg-white/30"
                                  style={{ left: -maniglia / 2, width: maniglia }}
                                />
                                <span
                                  data-maniglia="fine"
                                  className="absolute -inset-y-1 z-10 cursor-ew-resize rounded-r-md hover:bg-white/30"
                                  style={{ right: -maniglia / 2, width: maniglia }}
                                />
                              </>
                            )}
                          </div>
                        );
                      })}
                      {(riga.punti ?? []).map(punto => {
                        if (fuori(punto.giorno, punto.giorno)) return null;
                        return (
                          // Il rombo si prende in un quadrato più largo di lui, più facile da centrare col mouse e col dito
                          <div
                            key={`${punto.etichetta}-${punto.giorno}`}
                            data-punto={punto.giorno}
                            data-allarme={punto.allarme || undefined}
                            data-maniglia={trascinamento ? "consegna" : undefined}
                            className={twMerge("absolute top-1/2 z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center", trascinamento && "cursor-ew-resize")}
                            style={{ left: x(punto.giorno) + pixelGiorno / 2 }}
                            {...conTooltipFermo({ titolo: riga.titolo, sottotitolo: `${punto.etichetta}: ${giornoBreve(punto.giorno)}` })}
                          >
                            <span className={twMerge("pointer-events-none h-3 w-3 rotate-45 ring-2 ring-white", punto.allarme ? "bg-danger" : "bg-slate-700")} />
                          </div>
                        );
                      })}
                      {validita && (tuttaPrima || tuttaDopo) && (
                        // La traccia è nascosta alle tecnologie assistive: il comando è per il mouse e il dito, fuori dal giro del Tab
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          tabIndex={-1}
                          data-comando="porta-in-vista"
                          title="Porta in vista la barra"
                          className={twMerge(
                            "absolute top-1/2 z-10 -translate-y-1/2 px-1.5 py-0.5 text-2xs font-normal text-slate-500 [&:hover:not(:disabled)]:text-primary",
                            tuttaPrima ? "left-1" : "right-1"
                          )}
                          onClick={() =>
                            onInquadratura(attuale => inquadraturaPerVedere(validita, tuttaPrima ? "fine" : "inizio", larghezza, attuale.pixelGiorno), true)
                          }
                        >
                          {tuttaPrima && <Lucide icon="ArrowLeft" aria-hidden="true" className="mr-1 h-3 w-3" />}
                          {tuttaPrima ? `Valida fino al ${giornoBreve(validita.al)}` : `Valida dal ${giornoBreve(validita.dal)}`}
                          {tuttaDopo && <Lucide icon="ArrowRight" aria-hidden="true" className="ml-1 h-3 w-3" />}
                        </Button>
                      )}
                      {inTrascinamento && validita && (
                        <span
                          className="pointer-events-none absolute top-0.5 z-20 -translate-x-1/2 whitespace-nowrap rounded bg-slate-800 px-1.5 text-2xs font-semibold leading-4 text-white"
                          style={{
                            left: inTrascinamento.tipo === "consegna" && riga.punti?.[0] ? x(riga.punti[0].giorno) : x(validita.dal) + stile(validita.dal, validita.al).width / 2,
                          }}
                        >
                          {inTrascinamento.tipo === "consegna" && riga.punti?.[0]
                            ? `Consegna ${giornoBreve(riga.punti[0].giorno)}`
                            : `Valida ${periodoBreve(validita.dal, validita.al)}`}{" "}
                          ({segnoGiorni(inTrascinamento.giorni)})
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {righe.length === 0 && vuoto && <div className="relative z-10 py-2" style={{ marginLeft: LARGHEZZA_COLONNA }}>{vuoto}</div>}
            {conOggi && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-20 border-l-2 border-danger" style={{ left: LARGHEZZA_COLONNA + xOggi }} />
            )}
          </div>
        </div>
        {versoInVista && !daSeguire && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            data-in-vista={versoInVista}
            className="absolute bottom-3 left-1/2 z-40 -translate-x-1/2 rounded-full shadow-md"
            onClick={() => portaElencoInVista(visibile)}
          >
            <Lucide icon={versoInVista === "su" ? "ArrowUp" : "ArrowDown"} aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
            Promozioni in vista
          </Button>
        )}
      </div>
      {legenda.length > 0 && (
        <ul aria-label="Legenda" className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-600">
          {legenda.map(voce => (
            <li key={voce.segno} className="inline-flex items-center gap-1.5">
              <Segno segno={voce.segno} />
              {voce.etichetta}
            </li>
          ))}
          {conRicorrenze && (
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block h-3 border-l border-dashed border-amber-500" />
              Ricorrenza
            </li>
          )}
          {note && (
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full rounded-bl-sm bg-sky-700" />
              Giorno con note
            </li>
          )}
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-3 border-l-2 border-danger" />
            Oggi
          </li>
        </ul>
      )}
      {tooltip}
    </figure>
  );
}

export default LineaDelTempo;
