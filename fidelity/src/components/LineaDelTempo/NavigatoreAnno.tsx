import IconButton from "@/components/Base/IconButton";
import { twMerge } from "@/utils/twMerge";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as EventoPuntatore } from "react";
import type { PeriodoCalendario } from "../../../lib/consultazione/calendarioPromo";
import { aggiungiGiorni, mesiDelPeriodo, numeroGiorno, periodoBreve } from "../../../lib/pianificazione/lineaDelTempo";
import {
  centrataSu,
  inquadraturaSu,
  periodoDelNavigatore,
  periodoVisibile,
  scorri,
  spostaBordo,
  stessoGiornoAltroAnno,
  type Inquadratura,
} from "../../../lib/pianificazione/vistaContinua";
import type { CambioInquadratura } from "./BarraLineaDelTempo";

const INIZIALI_MESI = ["G", "F", "M", "A", "M", "G", "L", "A", "S", "O", "N", "D"];

type Presa = "sposta" | "inizio" | "fine";

interface NavigatoreAnnoProps {
  inquadratura: Inquadratura;
  /** La larghezza della traccia dei giorni della linea del tempo. */
  larghezza: number;
  oggi: string;
  /** Con `segui` è un salto: l'elenco si porta poi sulla prima riga in vista. */
  onInquadratura: (cambio: CambioInquadratura, animata?: boolean, segui?: boolean) => void;
  /** La larghezza della colonna dei nomi, per allineare la striscia alla traccia dei giorni. */
  colonna: number;
}

/**
 * Il navigatore dell'anno sopra la linea del tempo: l'anno intero a mesi, oggi, e il riquadro della
 * parte visibile. Il riquadro si trascina per spostarsi e dai bordi per lo zoom; un clic altrove porta
 * lì; le frecce accanto all'anno passano all'anno prima o dopo. Da tastiera il riquadro è un cursore:
 * frecce di una settimana, Pagina su e giù di un mese, Home a oggi. Il clic, l'anno e Home sono salti:
 * l'elenco si porta poi sulla prima riga in vista.
 */
export function NavigatoreAnno({ inquadratura, larghezza, oggi, onInquadratura, colonna }: NavigatoreAnnoProps) {
  const striscia = useRef<HTMLDivElement | null>(null);
  const [largaStriscia, setLargaStriscia] = useState(0);
  const [presa, setPresa] = useState<{ tipo: Presa; clientX: number; inquadratura: Inquadratura; periodo: PeriodoCalendario; idPuntatore: number } | null>(null);

  useLayoutEffect(() => {
    const elemento = striscia.current;
    if (!elemento) return;
    const misura = () => {
      const nuova = Math.round(elemento.getBoundingClientRect().width);
      if (nuova > 0) setLargaStriscia(nuova);
    };
    misura();
    if (typeof ResizeObserver === "undefined") return;
    const osservatore = new ResizeObserver(misura);
    osservatore.observe(elemento);
    return () => osservatore.disconnect();
  }, []);

  const visibile = periodoVisibile(inquadratura, Math.max(larghezza, 1));
  // Durante una presa il periodo resta fermo, così il riquadro non scappa sotto il puntatore
  const periodo = presa?.periodo ?? periodoDelNavigatore(visibile);
  const primo = numeroGiorno(periodo.dal);
  const giorniPeriodo = numeroGiorno(periodo.al) - primo + 1;
  const scala = largaStriscia > 0 ? largaStriscia / giorniPeriodo : 0;
  const xNumero = (numero: number) => (numero - primo) * scala;
  const fineVisibile = inquadratura.inizio + larghezza / inquadratura.pixelGiorno;
  const sinistra = xNumero(inquadratura.inizio);
  const destra = xNumero(fineVisibile);
  const anni = [...new Set([periodo.dal.slice(0, 4), periodo.al.slice(0, 4)])];
  const xOggi = xNumero(numeroGiorno(oggi) + 0.5);

  const giu = (evento: EventoPuntatore<HTMLDivElement>) => {
    if (evento.button !== 0 || scala <= 0 || larghezza <= 0) return;
    const tipo = (evento.target as HTMLElement).closest<HTMLElement>("[data-presa]")?.dataset.presa as Presa | undefined;
    if (!tipo) {
      // Un clic fuori dal riquadro porta lì il centro della linea del tempo
      const x = evento.clientX - (striscia.current?.getBoundingClientRect().left ?? 0);
      const giorno = aggiungiGiorni(periodo.dal, Math.floor(x / scala));
      onInquadratura(attuale => centrataSu(giorno, larghezza, attuale.pixelGiorno), true, true);
      return;
    }
    evento.preventDefault();
    evento.currentTarget.setPointerCapture?.(evento.pointerId);
    onInquadratura(inquadratura);
    setPresa({ tipo, clientX: evento.clientX, inquadratura, periodo, idPuntatore: evento.pointerId });
  };

  const muovi = (evento: EventoPuntatore<HTMLDivElement>) => {
    if (!presa || presa.idPuntatore !== evento.pointerId || scala <= 0) return;
    const giorni = (evento.clientX - presa.clientX) / scala;
    if (presa.tipo === "sposta") onInquadratura(scorri(presa.inquadratura, giorni * presa.inquadratura.pixelGiorno));
    else onInquadratura(spostaBordo(presa.inquadratura, larghezza, presa.tipo, giorni));
  };

  const lascia = (evento: EventoPuntatore<HTMLDivElement>) => {
    if (presa?.idPuntatore === evento.pointerId) setPresa(null);
  };

  const tasto = (evento: KeyboardEvent<HTMLDivElement>) => {
    const passi: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, PageUp: -30, PageDown: 30 };
    if (evento.key in passi) {
      evento.preventDefault();
      onInquadratura(attuale => scorri(attuale, passi[evento.key] * attuale.pixelGiorno), true);
    } else if (evento.key === "Home") {
      evento.preventDefault();
      onInquadratura(attuale => inquadraturaSu(oggi, larghezza, attuale.pixelGiorno), true, true);
    }
  };

  const cambiaAnno = (anni: number) =>
    onInquadratura(attuale => {
      const giorno = periodoVisibile(attuale, larghezza).dal;
      return scorri(attuale, (numeroGiorno(stessoGiornoAltroAnno(giorno, anni)) - numeroGiorno(giorno)) * attuale.pixelGiorno);
    }, true, true);

  const annoCentrale = periodoDelNavigatore(visibile).dal.slice(0, 4);

  return (
    <div className="mb-2 flex items-center" data-navigatore="">
      <div className="flex flex-none items-center gap-1 pr-3" style={{ width: colonna }}>
        <IconButton icona="ChevronLeft" etichetta="Anno precedente" misura="sm" variante="ghost" onClick={() => cambiaAnno(-1)} />
        <span className="min-w-0 flex-1 text-center text-xs font-semibold tabular-nums text-slate-700">{anni.join(" - ")}</span>
        <IconButton icona="ChevronRight" etichetta="Anno successivo" misura="sm" variante="ghost" onClick={() => cambiaAnno(1)} />
      </div>
      <div
        ref={striscia}
        className="relative h-8 min-w-0 flex-1 cursor-pointer touch-none select-none overflow-hidden rounded-control border border-slate-200 bg-slate-50 dark:bg-slate-100/40"
        onPointerDown={giu}
        onPointerMove={muovi}
        onPointerUp={lascia}
        onPointerCancel={lascia}
      >
        {scala > 0 &&
          mesiDelPeriodo(periodo).map(mese => {
            const left = xNumero(numeroGiorno(mese.dal));
            const width = xNumero(numeroGiorno(mese.al) + 1) - left;
            const indice = Number(mese.dal.slice(5, 7)) - 1;
            return (
              <div
                key={mese.dal}
                aria-hidden="true"
                className={twMerge("absolute inset-y-0 border-l border-slate-200 pt-1 text-center text-3xs text-slate-500", indice === 0 && "border-slate-400")}
                style={{ left, width }}
                title={mese.etichetta}
              >
                {width > 14 ? INIZIALI_MESI[indice] : ""}
              </div>
            );
          })}
        {scala > 0 && xOggi >= 0 && xOggi <= largaStriscia && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 border-l-2 border-danger" style={{ left: xOggi }} />
        )}
        {scala > 0 && (
          <div
            role="slider"
            tabIndex={0}
            aria-label={`Parte visibile della linea del tempo, nel ${annoCentrale}`}
            aria-valuemin={primo}
            aria-valuemax={numeroGiorno(periodo.al)}
            aria-valuenow={Math.floor(inquadratura.inizio)}
            aria-valuetext={periodoBreve(visibile.dal, visibile.al)}
            data-presa="sposta"
            onKeyDown={tasto}
            className={twMerge(
              "absolute inset-y-0.5 rounded border-2 border-primary bg-primary/15 outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
              presa ? "cursor-grabbing" : "cursor-grab"
            )}
            style={{ left: sinistra, width: Math.max(destra - sinistra, 4) }}
          >
            <span data-presa="inizio" aria-hidden="true" className="absolute inset-y-0 -left-1.5 w-3 cursor-ew-resize" />
            <span data-presa="fine" aria-hidden="true" className="absolute inset-y-0 -right-1.5 w-3 cursor-ew-resize" />
          </div>
        )}
      </div>
    </div>
  );
}

export default NavigatoreAnno;
