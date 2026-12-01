import { forwardRef } from "react";
import { twMerge } from "@/utils/twMerge";
import Lucide from "../Lucide";
import Spinner from "../Spinner";
import Suggerimento, { type PosizioneSuggerimento } from "../Suggerimento";
import { ANELLO_FOCUS } from "../focus";

type Variante = "ghost" | "outline" | "primary" | "danger" | "su-scuro" | "su-immagine";
export type NomeIcona = React.ComponentProps<typeof Lucide>["icon"];
type Misura = "sm" | "md" | "lg";

export interface IconButtonProps extends Omit<React.ComponentPropsWithoutRef<"button">, "children" | "aria-label"> {
  icona: NomeIcona;
  /** Nome dell'azione: è il nome accessibile del pulsante e il suggerimento al passaggio del puntatore. */
  etichetta: string;
  variante?: Variante;
  /** sm 28 px, md 32 px, lg 36 px. */
  misura?: Misura;
  loading?: boolean;
  /** Pulsante premuto (per esempio una vista attiva): imposta aria-pressed e lo stato evidenziato. */
  premuto?: boolean;
  /** Dove compare il suggerimento; false per non mostrarlo (per esempio dentro un menu già etichettato). */
  suggerimento?: PosizioneSuggerimento | false;
}

const MISURE: Record<Misura, { box: string; icona: string }> = {
  sm: { box: "h-7 w-7", icona: "h-4 w-4" },
  md: { box: "h-8 w-8", icona: "h-4 w-4" },
  lg: { box: "h-9 w-9", icona: "h-5 w-5" },
};

const VARIANTI: Record<Variante, string> = {
  ghost:
    "border-transparent bg-transparent text-slate-500 [&:hover:not(:disabled)]:bg-slate-100 [&:hover:not(:disabled)]:text-slate-800 dark:text-slate-400 [&:hover:not(:disabled)]:dark:bg-darkmode-400/50 [&:hover:not(:disabled)]:dark:text-slate-200",
  outline:
    "border-slate-300 bg-white text-slate-600 [&:hover:not(:disabled)]:border-slate-400 [&:hover:not(:disabled)]:bg-slate-50 [&:hover:not(:disabled)]:text-slate-900 dark:border-darkmode-400 dark:bg-transparent dark:text-slate-300",
  // Azione principale di un gruppo di comandi (per esempio "Aggiungi" accanto a una scelta)
  primary:
    "border-primary bg-primary text-white shadow-sm [&:hover:not(:disabled)]:bg-primary/90 dark:border-primary",
  danger:
    "border-transparent bg-transparent text-slate-500 [&:hover:not(:disabled)]:bg-danger/10 [&:hover:not(:disabled)]:text-danger dark:text-slate-400",
  // Sulla fascia blu, su banner colorati e su fondi scuri: icona chiara, alone bianco al passaggio
  "su-scuro":
    "border-transparent bg-transparent text-white/90 [&:hover:not(:disabled)]:bg-white/10 [&:hover:not(:disabled)]:text-white dark:text-white/90 focus-visible:ring-white/80 focus-visible:ring-offset-0",
  // Sopra foto, video e anteprime: bolla scura semitrasparente che si legge su qualunque immagine
  "su-immagine":
    "rounded-full border-transparent bg-black/60 text-white [&:hover:not(:disabled)]:bg-black/80 dark:text-white focus-visible:ring-white/80 focus-visible:ring-offset-0",
};

/**
 * Pulsante con la sola icona. L'etichetta è obbligatoria: diventa il nome letto dagli screen
 * reader e il suggerimento al passaggio del puntatore e al focus.
 */
const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    icona,
    etichetta,
    variante = "ghost",
    misura = "md",
    loading = false,
    premuto,
    suggerimento = "top",
    type = "button",
    className,
    disabled,
    ...props
  },
  ref
) {
  const pulsante = (
    <button
      {...props}
      ref={ref}
      type={type}
      aria-label={etichetta}
      aria-pressed={premuto}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={twMerge(
        "inline-flex flex-none items-center justify-center rounded-control border",
        "transition-[color,background-color,border-color,transform] duration-150 ease-out [&:active:not(:disabled)]:scale-95",
        "disabled:cursor-not-allowed disabled:opacity-50",
        ANELLO_FOCUS,
        MISURE[misura].box,
        VARIANTI[variante],
        premuto && "bg-slate-100 text-slate-900 dark:bg-darkmode-400 dark:text-slate-100",
        className
      )}
    >
      {loading ? (
        <Spinner decorativo size="sm" className="text-current" />
      ) : (
        <Lucide icon={icona} aria-hidden="true" className={MISURE[misura].icona} />
      )}
    </button>
  );

  if (suggerimento === false) return pulsante;
  return (
    <Suggerimento testo={etichetta} posizione={suggerimento}>
      {pulsante}
    </Suggerimento>
  );
});

export default IconButton;
