import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { twMerge } from "@/utils/twMerge";
import Lucide from "../Lucide";
import type { NomeIcona } from "../IconButton";
import { ANELLO_FOCUS } from "../focus";

interface NavLateraleProps {
  /** Nome della navigazione, per esempio "Sezioni delle impostazioni". */
  etichetta: string;
  children: ReactNode;
  /** Classi del contenitore: per esempio la fila orizzontale sugli schermi piccoli. */
  className?: string;
}

/** Elenco di voci accanto al contenuto di una pagina (sezioni delle impostazioni, ruoli, promozioni). */
export function NavLaterale({ etichetta, children, className }: NavLateraleProps) {
  return (
    <nav aria-label={etichetta} className={twMerge("flex flex-col gap-1", className)}>
      {children}
    </nav>
  );
}

/** Titolo di un gruppo di voci dentro NavLaterale. */
export function GruppoNavLaterale({
  titolo,
  children,
  className,
  classeTitolo,
}: {
  titolo: string;
  children: ReactNode;
  className?: string;
  /** Classi del titolo visibile, per esempio "hidden xl:block" quando le voci diventano una fila. */
  classeTitolo?: string;
}) {
  return (
    <div role="group" aria-label={titolo} className={twMerge("flex flex-col gap-1", className)}>
      <p aria-hidden="true" className={twMerge("px-3 pb-0.5 pt-2 text-xs font-medium text-slate-500 first:pt-0", classeTitolo)}>
        {titolo}
      </p>
      {children}
    </div>
  );
}

type Destinazione =
  | { to: string; href?: never; onClick?: (evento: React.MouseEvent<HTMLAnchorElement>) => void }
  | { href: string; to?: never; onClick?: (evento: React.MouseEvent<HTMLAnchorElement>) => void }
  | { onClick: () => void; to?: never; href?: never };

type VoceNavLateraleProps = Destinazione & {
  children: ReactNode;
  /** La voce della sezione o della pagina che si sta guardando. */
  corrente?: boolean;
  /** Valore di aria-current della voce corrente: "page" (predefinito) per le pagine e le sezioni, "true" per un elemento scelto. */
  tipoCorrente?: "page" | "location" | "true";
  icona?: NomeIcona;
  /** Contenuto in fondo alla voce: un conteggio, uno stato. */
  fine?: ReactNode;
  /** Voce figlia della precedente: rientra di un'icona. */
  rientro?: boolean;
  title?: string;
  className?: string;
};

const CLASSI =
  "flex min-w-0 items-center gap-2 rounded-control px-3 py-2 text-left text-sm transition-colors duration-150";

/** Una voce di NavLaterale: link a una pagina (to, href) o comando che cambia la vista (onClick). */
export function VoceNavLaterale(props: VoceNavLateraleProps) {
  const { children, corrente = false, tipoCorrente = "page", icona, fine, rientro = false, title, className } = props;
  const classi = twMerge(
    CLASSI,
    ANELLO_FOCUS,
    corrente ? "bg-primary/10 font-medium text-primary" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
    rientro && "pl-9",
    className
  );
  const contenuto = (
    <>
      {icona && <Lucide icon={icona} aria-hidden="true" className="h-4 w-4 flex-none" />}
      <span className="min-w-0 flex-1">{children}</span>
      {/* Spazio fra etichetta e fine: il nome letto è "Marketing 3", non "Marketing3"; nel flex non si vede */}
      {fine && " "}
      {fine && <span className="flex flex-none items-center">{fine}</span>}
    </>
  );
  const attuale = corrente ? tipoCorrente : undefined;

  if (props.to !== undefined) {
    return (
      <Link to={props.to} onClick={props.onClick} aria-current={attuale} title={title} className={classi}>
        {contenuto}
      </Link>
    );
  }
  if (props.href !== undefined) {
    return (
      <a href={props.href} onClick={props.onClick} aria-current={attuale} title={title} className={classi}>
        {contenuto}
      </a>
    );
  }
  return (
    <button type="button" onClick={props.onClick} aria-current={attuale} title={title} className={classi}>
      {contenuto}
    </button>
  );
}
