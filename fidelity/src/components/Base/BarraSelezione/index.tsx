import type { ReactNode } from "react";
import { formatNumero } from "@/utils/format";
import { twMerge } from "@/utils/twMerge";
import IconButton from "../IconButton";

interface BarraSelezioneProps {
  /** Quante voci sono selezionate: con 0 la barra non compare. */
  selezionati: number;
  /** Nome di una voce e di più voci, per il conteggio: ["file selezionato", "file selezionati"]. */
  nomi?: readonly [singolare: string, plurale: string];
  /** Testo al posto del conteggio, per esempio "Selezionati tutti i 240 file che corrispondono ai filtri". */
  riepilogo?: ReactNode;
  /** Altre informazioni accanto al conteggio (quanti da generare, quanti da eliminare…). */
  dettaglio?: ReactNode;
  /** I comandi sulle voci selezionate: Button size="sm". */
  children?: ReactNode;
  /** Se presente compare il comando per togliere la selezione. */
  onAnnulla?: () => void;
  className?: string;
}

/**
 * Barra delle azioni sulle voci selezionate di una tabella o di un elenco: conteggio a sinistra,
 * comandi a destra. Si mette sopra la tabella, sotto i filtri; il conteggio è annunciato quando cambia.
 */
function BarraSelezione({
  selezionati,
  nomi = ["selezionato", "selezionati"],
  riepilogo,
  dettaglio,
  children,
  onAnnulla,
  className,
}: BarraSelezioneProps) {
  if (selezionati <= 0) return null;
  return (
    <div
      className={twMerge(
        "flex flex-col gap-3 border-b border-dashed border-slate-200 bg-primary/5 px-5 py-3 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span role="status" className="text-slate-700">
          {riepilogo ?? (
            <>
              <strong className="font-semibold tabular-nums">{formatNumero(selezionati)}</strong>{" "}
              {selezionati === 1 ? nomi[0] : nomi[1]}
            </>
          )}
        </span>
        {dettaglio && (
          <>
            <span aria-hidden="true" className="hidden h-4 w-px bg-slate-300 sm:block" />
            <span className="text-slate-600">{dettaglio}</span>
          </>
        )}
      </div>
      {(children || onAnnulla) && (
        <div className="flex flex-wrap items-center gap-2">
          {children}
          {onAnnulla && <IconButton icona="X" etichetta="Annulla la selezione" misura="sm" onClick={onAnnulla} />}
        </div>
      )}
    </div>
  );
}

export default BarraSelezione;
