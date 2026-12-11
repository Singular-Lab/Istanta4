import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { twMerge } from "@/utils/twMerge";
import { ANELLO_FOCUS } from "../focus";

type CardAzioneProps = {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  /** Nome accessibile quando il contenuto della card da solo non basta a dire dove porta. */
  "aria-label"?: string;
  /** Azione in corso avviata dalla card (per esempio l'accesso a un servizio). */
  "aria-busy"?: boolean;
  /** Tessera che fa da filtro o da interruttore (solo con onClick): attiva quando è premuta. */
  "aria-pressed"?: boolean;
  /** Elemento corrente di un elenco di tessere (la pagina o la sezione che si sta guardando). */
  "aria-current"?: boolean | "page" | "step" | "location" | "true";
  /** La tessera apre un pannello o una finestra (solo con onClick). */
  "aria-haspopup"?: "dialog" | "menu" | "listbox" | true;
  title?: string;
  style?: React.CSSProperties;
} & (
  | { to: string; onClick?: never; href?: never }
  | { href: string; target?: string; rel?: string; to?: never; onClick?: never }
  | { onClick: () => void; to?: never; href?: never }
);

const CLASSI =
  "block w-full rounded-card border border-slate-200 bg-white p-4 text-left shadow-card transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50";

/**
 * Card cliccabile per intero: porta a una pagina (to, href) o avvia un'azione (onClick).
 * Dentro non vanno altri pulsanti o link: un elemento interattivo non ne contiene un altro.
 */
function CardAzione(props: CardAzioneProps) {
  const { children, className, disabled } = props;
  const classi = twMerge(CLASSI, ANELLO_FOCUS, disabled && "pointer-events-none opacity-50", className);
  const etichetta = props["aria-label"];
  const corrente = props["aria-current"];
  const comuni = {
    "aria-label": etichetta,
    "aria-busy": props["aria-busy"] || undefined,
    "aria-current": corrente === true ? ("true" as const) : corrente || undefined,
    title: props.title,
    style: props.style,
  };

  if (props.to !== undefined) {
    return (
      <Link to={props.to} {...comuni} aria-disabled={disabled || undefined} className={classi}>
        {children}
      </Link>
    );
  }
  if (props.href !== undefined) {
    return (
      <a href={props.href} target={props.target} rel={props.rel} {...comuni} aria-disabled={disabled || undefined} className={classi}>
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={disabled}
      {...comuni}
      aria-pressed={props["aria-pressed"]}
      aria-haspopup={props["aria-haspopup"]}
      className={classi}
    >
      {children}
    </button>
  );
}

export default CardAzione;
