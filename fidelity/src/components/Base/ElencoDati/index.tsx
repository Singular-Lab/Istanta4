import type { ReactNode } from "react";
import { VALORE_ASSENTE } from "@/utils/format";
import { twMerge } from "@/utils/twMerge";

export interface VoceElencoDati {
  etichetta: ReactNode;
  valore: ReactNode;
  /** Chiave React quando l'etichetta non è un testo univoco. */
  chiave?: string;
}

type Disposizione = "colonne" | "righe" | "griglia";

interface ElencoDatiProps {
  voci: VoceElencoDati[];
  /**
   * colonne: etichetta a sinistra e valore accanto (schede e dettagli);
   * righe: una riga per voce con il valore a destra, separate da una linea (riepiloghi);
   * griglia: etichetta sopra il valore, più voci per riga (intestazioni di dettaglio).
   */
  disposizione?: Disposizione;
  /** Testo xs e spazi ridotti, per i pannelli laterali. */
  compatta?: boolean;
  /** Valori in medium invece che regolari, quando sono il dato da leggere a colpo d'occhio. */
  valoriInEvidenza?: boolean;
  /** Nome del gruppo per le tecnologie assistive, quando non c'è un titolo visibile collegato. */
  "aria-label"?: string;
  className?: string;
}

const vuoto = (valore: ReactNode) => valore === null || valore === undefined || valore === "";

/** Elenco etichetta–valore (dl/dt/dd), con "N/D" per i valori mancanti. */
function ElencoDati({
  voci,
  disposizione = "colonne",
  compatta = false,
  valoriInEvidenza = false,
  "aria-label": etichetta,
  className,
}: ElencoDatiProps) {
  const testo = compatta ? "text-xs" : "text-sm";

  return (
    <dl
      aria-label={etichetta}
      className={twMerge(
        testo,
        disposizione === "colonne" && "grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4",
        disposizione === "colonne" && (compatta ? "gap-y-1" : "gap-y-2"),
        disposizione === "righe" && "divide-y divide-slate-100 dark:divide-darkmode-400",
        disposizione === "griglia" && "grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4",
        className
      )}
    >
      {voci.map((voce, indice) => {
        const chiave = voce.chiave ?? (typeof voce.etichetta === "string" ? voce.etichetta : String(indice));
        const valore = vuoto(voce.valore) ? <span className="text-slate-400">{VALORE_ASSENTE}</span> : voce.valore;
        return (
          <div
            key={chiave}
            className={twMerge(
              disposizione === "colonne" && "contents",
              disposizione === "righe" && twMerge("flex items-baseline justify-between gap-4", compatta ? "py-1.5" : "py-2"),
              disposizione === "griglia" && "min-w-0"
            )}
          >
            <dt className={twMerge("text-slate-500", disposizione === "griglia" && "text-xs")}>{voce.etichetta}</dt>
            <dd
              className={twMerge(
                "min-w-0 text-slate-800 [overflow-wrap:anywhere] dark:text-slate-200",
                disposizione === "righe" && "text-right tabular-nums",
                valoriInEvidenza && "font-medium",
                disposizione === "griglia" && "mt-0.5 font-medium"
              )}
            >
              {valore}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export default ElencoDati;
