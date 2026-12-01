import { Children, cloneElement, forwardRef, isValidElement, useContext } from "react";
import { twMerge } from "@/utils/twMerge";
import Spinner from "../Spinner";
import { ANELLO_FOCUS } from "../focus";
import { IntestazionePaginaContext } from "../PageHeader/contesto";

/**
 * Varianti dei pulsanti. Nell'interfaccia bastano queste: primary per l'azione principale della
 * vista, outline-secondary per tutte le altre, danger per le azioni distruttive, link per i
 * comandi dentro il testo. Le varianti colorate outline-* restano per i pochi casi di stato.
 */
export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline-primary"
  | "outline-secondary"
  | "outline-success"
  | "outline-warning"
  | "outline-danger"
  | "danger"
  | "link";

type Size = "xs" | "sm" | "lg";

type ButtonGroupProps = {
  children: React.ReactNode;
  className?: string;
};

export type ButtonProps<C extends React.ElementType> = PolymorphicComponentPropWithRef<
  C,
  {
    as?: C extends string ? "button" | "a" : C;
    variant?: ButtonVariant;
    elevated?: boolean;
    size?: Size;
    rounded?: boolean;
    loading?: boolean;
    icon?: React.ReactNode;
  }
>;

type ButtonComponent = (<C extends React.ElementType = "button">(
  props: ButtonProps<C>
) => React.ReactElement | null | React.ReactNode) & {
  Group: React.FC<ButtonGroupProps>;
};

const BASE = [
  "inline-flex items-center justify-center rounded-control border px-3 py-2 font-medium cursor-pointer select-none",
  "transition-[color,background-color,border-color,transform] duration-150 ease-out",
  "[&:active:not(:disabled)]:scale-[0.98]",
  "disabled:cursor-not-allowed disabled:opacity-60",
  "[&:not(button)]:text-center",
  ANELLO_FOCUS,
];

const MISURE: Record<Size, string> = {
  xs: "px-2 py-1 text-xs",
  sm: "px-2.5 py-1.5 text-xs",
  lg: "px-4 py-2.5 text-base",
};

const VARIANTI: Record<ButtonVariant, string> = {
  primary:
    "border-primary bg-primary text-white shadow-sm [&:hover:not(:disabled)]:bg-primary/90 dark:border-primary",
  secondary:
    "border-slate-200 bg-slate-100 text-slate-700 [&:hover:not(:disabled)]:bg-slate-200 dark:border-darkmode-400 dark:bg-darkmode-400 dark:text-slate-200",
  "outline-secondary":
    "border-slate-300 bg-white text-slate-700 [&:hover:not(:disabled)]:border-slate-400 [&:hover:not(:disabled)]:bg-slate-50 dark:border-darkmode-400 dark:bg-transparent dark:text-slate-300 [&:hover:not(:disabled)]:dark:bg-darkmode-400/40",
  "outline-primary":
    "border-primary/40 bg-white text-primary [&:hover:not(:disabled)]:bg-primary/5 dark:bg-transparent dark:text-slate-200",
  "outline-success":
    "border-teal-300 bg-white text-teal-700 [&:hover:not(:disabled)]:bg-teal-50 dark:bg-transparent dark:text-teal-300",
  "outline-warning":
    "border-amber-300 bg-white text-amber-700 [&:hover:not(:disabled)]:bg-amber-50 dark:bg-transparent dark:text-amber-300",
  "outline-danger":
    "border-danger/40 bg-white text-danger [&:hover:not(:disabled)]:bg-danger/5 dark:bg-transparent dark:text-red-300",
  danger: "border-danger bg-danger text-white shadow-sm [&:hover:not(:disabled)]:bg-danger/90",
  link: "border-transparent bg-transparent text-primary [&:hover:not(:disabled)]:bg-slate-100 dark:text-slate-200 [&:hover:not(:disabled)]:dark:bg-darkmode-400/40",
};

// Sulla fascia blu dell'intestazione (gruppo .mode--light) i pulsanti secondari diventano chiari:
// con i colori pensati per il bianco il testo grigio su blu non si leggeva
const SU_FASCIA =
  "group-[.mode--light]:border-white/40 group-[.mode--light]:bg-white/10 group-[.mode--light]:text-white [&:hover:not(:disabled)]:group-[.mode--light]:bg-white/20 group-[.mode--light]:focus-visible:ring-white/80 group-[.mode--light]:focus-visible:ring-offset-theme-1";

const VARIANTI_CHIARE_SU_FASCIA: ReadonlySet<ButtonVariant> = new Set([
  "secondary",
  "outline-secondary",
  "outline-primary",
  "link",
]);

const Button: ButtonComponent = forwardRef(
  <C extends React.ElementType>(
    {
      as,
      size,
      variant,
      elevated,
      rounded,
      children,
      loading,
      icon,
      ...props
    }: ButtonProps<C>,
    ref?: PolymorphicRef<C>
  ) => {
    const Component = as || "button";
    const suIntestazione = useContext(IntestazionePaginaContext);
    // Durante il caricamento il comando non si ripete: disattivato per i button, aria-disabled per i link
    const statoCaricamento = loading
      ? Component === "button"
        ? { disabled: true, "aria-busy": true }
        : { "aria-disabled": true, "aria-busy": true }
      : {};

    return (
      <Component
        {...props}
        ref={ref}
        className={twMerge([
          BASE,
          size && MISURE[size as Size],
          variant && VARIANTI[variant as ButtonVariant],
          suIntestazione && variant && VARIANTI_CHIARE_SU_FASCIA.has(variant as ButtonVariant) && SU_FASCIA,
          rounded && "rounded-full",
          elevated && "shadow-md",
          props.className,
          loading && "pointer-events-none opacity-70",
        ])}
        {...statoCaricamento}
      >
        {loading && <Spinner decorativo size="sm" className="mr-2 text-current" />}
        {children}
        {icon && <span className="ml-2">{icon}</span>}
      </Component>
    );
  }
) as any;

const Group: React.FC<ButtonGroupProps> = ({ children, className }) => {
  return (
    <div className={twMerge(["flex", className])}>
      {Children.map(children, (child, index) => {
        if (isValidElement(child)) {
          const childrenCount = Children.count(children);
          return cloneElement(child as React.ReactElement<any>, {
            className: twMerge([
              (child.props as any).className,
              childrenCount > 1 && "rounded-none",
              childrenCount > 1 && index === 0 && "rounded-l-control",
              childrenCount > 1 && index === childrenCount - 1 && "rounded-r-control",
              childrenCount > 1 && index > 0 && "-ml-px",
            ]),
          });
        }
        return child;
      })}
    </div>
  );
};

Button.Group = Group;

export default Button;
