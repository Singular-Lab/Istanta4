import { twMerge } from "@/utils/twMerge";
import { createContext, useContext } from "react";
import Lucide from "../Lucide";
import { ANELLO_FOCUS } from "../focus";

interface TableProps
  extends React.PropsWithChildren,
    React.ComponentPropsWithoutRef<"table"> {
  dark?: boolean;
  bordered?: boolean;
  hover?: boolean;
  striped?: boolean;
  sm?: boolean;
  /** Tabelle dense (analisi, matrici): testo xs e celle strette. */
  densita?: "normale" | "compatta";
  /** Intestazione che resta in alto mentre si scorre il contenitore della tabella. */
  intestazioneFissa?: boolean;
}

const tableContext = createContext<{
  dark: TableProps["dark"];
  bordered: TableProps["bordered"];
  hover: TableProps["hover"];
  striped: TableProps["striped"];
  sm: TableProps["sm"];
  compatta: boolean;
  intestazioneFissa: boolean;
}>({
  dark: false,
  bordered: false,
  hover: false,
  striped: false,
  sm: false,
  compatta: false,
  intestazioneFissa: false,
});

// Le righe si evidenziano al passaggio del mouse salvo hover={false}
function Table({
  className,
  dark,
  bordered,
  hover = true,
  striped,
  sm,
  densita = "normale",
  intestazioneFissa = false,
  ...props
}: TableProps) {
  return (
    <tableContext.Provider
      value={{
        dark,
        bordered,
        hover,
        striped,
        sm,
        compatta: densita === "compatta",
        intestazioneFissa,
      }}
    >
      <table
        className={twMerge([
          "w-full text-left",
          densita === "compatta" && "text-xs",
          dark && "bg-dark text-white dark:bg-black/30",
          className,
        ])}
        {...props}
      >
        {props.children}
      </table>
    </tableContext.Provider>
  );
}

interface TheadProps
  extends React.PropsWithChildren,
    React.ComponentPropsWithoutRef<"thead"> {
  variant?: "default" | "light" | "dark";
}

const theadContext = createContext<{
  variant: TheadProps["variant"];
}>({
  variant: "default",
});

const TableThead: React.FC<TheadProps> = ({ className, variant, ...props }) => {
  return (
    <theadContext.Provider
      value={{
        variant,
      }}
    >
      <thead
        className={twMerge([
          variant === "light" && "bg-slate-200/60 dark:bg-slate-200",
          variant === "dark" && "bg-dark text-white dark:bg-black/30",
          className,
        ])}
        {...props}
      >
        {props.children}
      </thead>
    </theadContext.Provider>
  );
};
Table.Thead = TableThead;

type TbodyProps = React.PropsWithChildren<
  React.ComponentPropsWithoutRef<"tbody">
>;

const TableTbody: React.FC<TbodyProps> = ({ className, ...props }) => {
  return <tbody className={className}>{props.children}</tbody>;
};
Table.Tbody = TableTbody;

type TrProps = React.PropsWithChildren & React.ComponentPropsWithoutRef<"tr">;

const TableTr: React.FC<TrProps> = ({ className, ...props }) => {
  const table = useContext(tableContext);
  return (
    <tr
      className={twMerge([
        table.hover &&
          "[&:hover_td]:bg-slate-50 [&:hover_td]:dark:bg-darkmode-300 [&:hover_td]:dark:bg-opacity-50",
        table.striped &&
          "[&:nth-of-type(odd)_td]:bg-slate-100 [&:nth-of-type(odd)_td]:dark:bg-darkmode-300 [&:nth-of-type(odd)_td]:dark:bg-opacity-50",
        className,
      ])}
      {...props}
    >
      {props.children}
    </tr>
  );
};
Table.Tr = TableTr;

type ThProps = React.PropsWithChildren & React.ComponentPropsWithoutRef<"th">;

const TableTh: React.FC<ThProps> = ({ className, ...props }) => {
  const table = useContext(tableContext);
  const thead = useContext(theadContext);
  return (
    <th
      className={twMerge([
        // Testo normale: la gerarchia la danno misura e colore, non il maiuscolo spaziato
        "whitespace-nowrap border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs font-medium text-slate-500",
        "dark:border-darkmode-300 dark:bg-transparent dark:text-slate-400",
        // Le varianti colorate del Thead danno sfondo e testo a tutta la riga
        thead.variant === "light" && "border-b-0 bg-transparent text-slate-700",
        thead.variant === "dark" && "border-b-0 bg-transparent text-white",
        table.dark && "border-slate-600 bg-transparent text-slate-300 dark:border-darkmode-300",
        table.bordered && "border-l border-r border-t",
        table.sm && "px-4 py-2",
        table.compatta && "px-3 py-2",
        table.intestazioneFissa && "sticky top-0 z-10",
        className,
      ])}
      {...props}
    >
      {props.children}
    </th>
  );
};
Table.Th = TableTh;

export type DirezioneOrdinamento = "asc" | "desc";

/** Valore di aria-sort da mettere sul th della colonna ordinata. */
export const ARIA_SORT: Record<DirezioneOrdinamento, "ascending" | "descending"> = {
  asc: "ascending",
  desc: "descending",
};

interface PulsanteOrdinamentoProps {
  /** Direzione dell'ordinamento se la colonna è quella ordinata, altrimenti assente. */
  direzione?: DirezioneOrdinamento;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}

/**
 * Pulsante dentro il th di una colonna ordinabile: eredita la tipografia dell'intestazione e mostra
 * le frecce. aria-sort resta sul th (Table.ThOrdinabile lo mette da solo).
 */
export function PulsanteOrdinamento({ direzione, onClick, children, className }: PulsanteOrdinamentoProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={twMerge(
        "group inline-flex select-none items-center gap-1.5 rounded-control hover:text-slate-800",
        ANELLO_FOCUS,
        direzione && "text-slate-700",
        className
      )}
    >
      {children}
      <span aria-hidden="true" className="flex flex-col">
        <Lucide
          icon="ChevronUp"
          className={twMerge(
            "-mb-1 h-3 w-3 transition-colors",
            direzione === "asc" ? "text-slate-800" : "text-slate-400 group-hover:text-slate-600"
          )}
        />
        <Lucide
          icon="ChevronDown"
          className={twMerge(
            "-mt-1 h-3 w-3 transition-colors",
            direzione === "desc" ? "text-slate-800" : "text-slate-400 group-hover:text-slate-600"
          )}
        />
      </span>
    </button>
  );
}

type ThOrdinabileProps = Omit<ThProps, "onClick" | "aria-sort"> & {
  /** Direzione se questa è la colonna ordinata, altrimenti assente. */
  direzione?: DirezioneOrdinamento;
  /** Chiamata al click: la pagina decide colonna e verso. */
  onOrdina: () => void;
};

/**
 * Intestazione di colonna ordinabile: th con il pulsante e le frecce. aria-sort sta solo sulla colonna
 * ordinata (WAI-ARIA APG: una sola intestazione alla volta), le altre non lo hanno.
 */
const TableThOrdinabile: React.FC<ThOrdinabileProps> = ({ direzione, onOrdina, children, ...props }) => (
  <TableTh scope="col" aria-sort={direzione ? ARIA_SORT[direzione] : undefined} {...props}>
    <PulsanteOrdinamento direzione={direzione} onClick={onOrdina}>
      {children}
    </PulsanteOrdinamento>
  </TableTh>
);
Table.ThOrdinabile = TableThOrdinabile;

type TdProps = React.PropsWithChildren & React.ComponentPropsWithoutRef<"td">;

const TableTd: React.FC<TdProps> = ({ className, ...props }) => {
  const table = useContext(tableContext);
  return (
    <td
      className={twMerge([
        "px-5 py-3 border-b border-slate-100 dark:border-darkmode-300",
        table.bordered && "border-l border-r border-t border-slate-200",
        table.dark && "border-slate-600 dark:border-darkmode-300",
        table.sm && "px-4 py-2",
        table.compatta && "px-3 py-1.5",
        className,
      ])}
      {...props}
    >
      {props.children}
    </td>
  );
};
Table.Td = TableTd;

export default Table;
