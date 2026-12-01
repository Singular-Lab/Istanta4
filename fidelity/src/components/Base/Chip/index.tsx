import type { ReactNode } from "react";
import type { TonoStato } from "@/constants/stati";
import { formatNumero } from "@/utils/format";
import { twMerge } from "@/utils/twMerge";
import Lucide from "../Lucide";
import { ANELLO_FOCUS } from "../focus";

// Il pallino di stato è lo stesso di StatusBadge: un tono ha un solo colore in tutta l'app
const PALLINI: Record<TonoStato, string> = {
  neutral: "bg-slate-400",
  info: "bg-sky-500",
  brand: "bg-theme-1",
  success: "bg-teal-500",
  warning: "bg-amber-500",
  danger: "bg-red-500",
};

interface ChipBaseProps {
  etichetta: ReactNode;
  /** Numero accanto all'etichetta, per esempio quanti elementi ha il filtro. */
  conteggio?: number;
  /** Pallino colorato prima dell'etichetta, per i filtri che sono categorie o stati. */
  tono?: TonoStato;
  disabled?: boolean;
  /** Testo in più al passaggio del puntatore (per esempio il dettaglio di un conteggio). */
  title?: string;
  className?: string;
}

type ChipProps = ChipBaseProps &
  (
    | {
        /** Chip di filtro: un pulsante che si accende e si spegne (aria-pressed). */
        onClick: () => void;
        selezionato?: boolean;
        onRimuovi?: never;
        etichettaRimuovi?: never;
      }
    | {
        /** Chip di un filtro attivo: mostra la X per toglierlo. */
        onRimuovi: () => void;
        /** Nome del filtro nel comando per toglierlo ("Rimuovi filtro …"); predefinito l'etichetta se è testo. */
        etichettaRimuovi?: string;
        onClick?: never;
        selezionato?: never;
      }
  );

const BASE = "inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border text-xs font-medium";

/**
 * Chip: un filtro da accendere (onClick + selezionato) oppure un filtro attivo da togliere
 * (onRimuovi). Per un'etichetta di sola lettura usa Badge o StatusBadge.
 */
function Chip(props: ChipProps) {
  const { etichetta, conteggio, tono, disabled, title, className } = props;

  const contenuto = (
    <>
      {tono && <span aria-hidden="true" className={twMerge("h-1.5 w-1.5 flex-none rounded-full", PALLINI[tono])} />}
      <span className="truncate">{etichetta}</span>
      {conteggio !== undefined && (
        <span className={twMerge("tabular-nums", props.selezionato ? "text-primary/70" : "text-slate-400")}>
          {formatNumero(conteggio)}
        </span>
      )}
    </>
  );

  if (props.onRimuovi) {
    const nome = props.etichettaRimuovi ?? (typeof etichetta === "string" ? etichetta : "filtro");
    return (
      <span title={title} className={twMerge(BASE, "border-primary/20 bg-primary/5 pl-3 pr-1 text-primary", className)}>
        {contenuto}
        <button
          type="button"
          onClick={props.onRimuovi}
          disabled={disabled}
          aria-label={`Rimuovi filtro ${nome}`}
          className={twMerge(
            "flex h-5 w-5 flex-none items-center justify-center rounded-full text-primary/70 transition-colors hover:bg-primary/10 hover:text-primary",
            ANELLO_FOCUS
          )}
        >
          <Lucide icon="X" aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={disabled}
      aria-pressed={props.selezionato ?? false}
      title={title}
      className={twMerge(
        BASE,
        "px-3 transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
        ANELLO_FOCUS,
        props.selezionato
          ? "border-primary/30 bg-primary/5 text-primary"
          : "border-slate-300 bg-white text-slate-600 [&:hover:not(:disabled)]:border-slate-400 [&:hover:not(:disabled)]:text-slate-800 dark:border-darkmode-400 dark:bg-transparent dark:text-slate-300",
        className
      )}
    >
      {contenuto}
    </button>
  );
}

export default Chip;
