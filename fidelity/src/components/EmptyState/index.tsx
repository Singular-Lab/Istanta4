// EmptyState.tsx
import React from "react";
import Lucide from "@/components/Base/Lucide";
import Button from "@/components/Base/Button";
import { icons } from "lucide-react";
import clsx from "clsx";
import { twMerge } from "@/utils/twMerge";
import styleEmptyState from "./emptystate.module.scss";

interface EmptyStateProps {
  icon: keyof typeof icons;
  title: string;
  description: string;
  /**
   * Una o più azioni al posto del pulsante (per esempio i pulsanti degli esempi pronti), nello stesso
   * spazio sotto la descrizione. Se c'è anche buttonText, vale azione e il pulsante non si mostra.
   */
  azione?: React.ReactNode;
  /** Il pulsante semplice sotto la descrizione; con `azione` non si mostra. */
  buttonText?: string;
  onButtonClick?: () => void;
  buttonIcon?: keyof typeof icons;
  className?: string;
  /** Classi dell'icona (colore, misura); predefinita grigia come la sua tessera. */
  iconColor?: string;
  /** Variante per sezioni e tabelle: meno spazio, icona più piccola e titolo h3 sotto l'h2 della sezione. */
  compatta?: boolean;
}

const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  azione,
  buttonText,
  onButtonClick,
  buttonIcon = "RefreshCw",
  className = "",
  iconColor,
  compatta = false,
}) => {
  const Titolo = compatta ? "h3" : "h2";

  return (
    <div
      className={clsx(
        styleEmptyState["empty-state"],
        compatta && styleEmptyState["empty-state--compatta"],
        className
      )}
    >
      <div className={styleEmptyState["empty-state__icon"]}>
        <Lucide
          icon={icon}
          aria-hidden="true"
          className={clsx(compatta ? "h-5 w-5" : "h-6 w-6", iconColor)}
        />
      </div>
      <Titolo className={clsx("title-section", styleEmptyState["empty-state__title"])}>{title}</Titolo>
      {description && (
        <p className={styleEmptyState["empty-state__description"]}>
          {description}
        </p>
      )}
      {azione ? (
        <div className={styleEmptyState["empty-state__azione"]}>{azione}</div>
      ) : buttonText && (
        <Button
          variant="outline-primary"
          size={compatta ? "sm" : undefined}
          onClick={()=>{
            onButtonClick?.();
          }}
          className={styleEmptyState["empty-state__button"]}
        >
          <Lucide
            icon={buttonIcon}
            aria-hidden="true"
            className={styleEmptyState["empty-state__button-icon"]}
          />
          {buttonText}
        </Button>
      )}
    </div>
  );
};

interface TestoVuotoProps {
  children: React.ReactNode;
  /** Elemento da usare: p (predefinito), span dentro una riga, li dentro un elenco, div in una cella. */
  as?: "p" | "span" | "li" | "div";
  /** xs per le righe di tabelle, schede e grafici piccoli; sm per sezioni e pannelli. */
  misura?: "xs" | "sm";
  className?: string;
}

/**
 * Variante "riga" dello stato vuoto: una frase come "Nessun file caricato" al posto di un elenco,
 * di una cella o di un grafico vuoto, dove EmptyState con icona e titolo sarebbe troppo.
 */
export function TestoVuoto({ children, as: Elemento = "p", misura = "sm", className }: TestoVuotoProps) {
  return (
    <Elemento className={twMerge("text-slate-500", misura === "xs" ? "text-xs" : "text-sm", className)}>
      {children}
    </Elemento>
  );
}

export default EmptyState;
