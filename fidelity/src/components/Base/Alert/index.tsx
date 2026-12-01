import { Transition } from "@headlessui/react";
import { Fragment, forwardRef, useState } from "react";
import { twMerge } from "@/utils/twMerge";
import Lucide from "../Lucide";

type Variant =
  | "primary"
  | "secondary"
  | "success"
  | "warning"
  | "pending"
  | "danger"
  | "dark"
  | "info"
  | "outline-primary"
  | "outline-secondary"
  | "outline-success"
  | "outline-warning"
  | "outline-pending"
  | "outline-danger"
  | "outline-dark"
  | "outline-info"
  | "soft-primary"
  | "soft-secondary"
  | "soft-success"
  | "soft-warning"
  | "soft-pending"
  | "soft-danger"
  | "soft-info"
  | "soft-dark";

type AlertProps<C extends React.ElementType> = PolymorphicComponentPropWithRef<
  C,
  {
    children?:
    | React.ReactNode
    | ((props: { dismiss: () => void }) => React.ReactElement);
    dismissible?: boolean;
    variant?: Variant;
    onShow?: () => void;
    onShown?: () => void;
    onHide?: () => void;
    onHidden?: () => void;
    /** Nome dell'icona Lucide a sinistra del testo. */
    icona?: string;
    /** Riga in evidenza sopra il testo. */
    titolo?: React.ReactNode;
    /** Mostra il pulsante "Chiudi": chi usa l'avviso decide se nasconderlo. */
    onChiudi?: () => void;
  }
>;

type AlertComponent = <C extends React.ElementType = "div">(
  props: AlertProps<C>
) => React.ReactElement | null;

type DismissButtonProps<C extends React.ElementType> =
  PolymorphicComponentProp<
    C,
    {
      as?: C extends string ? "button" | "a" : C;
    }
  >;

const Alert = forwardRef(
  <C extends React.ElementType = "div">(
    {
      as,
      dismissible,
      variant,
      children,
      icona,
      titolo,
      onChiudi,
      ...props
    }: Omit<AlertProps<C>, "ref">,
    ref?: PolymorphicRef<C>
  ) => {
    const [show, setShow] = useState<boolean>(true);
    const Component = as || ("div" as any);

    // Main Colors
    const primary = [
      "bg-primary border-primary text-white", // Default
      "dark:border-primary", // Dark
    ];
    const secondary = [
      "bg-secondary/70 border-secondary/70 text-slate-500", // Default
      "dark:border-darkmode-400 dark:bg-darkmode-400 dark:text-slate-300", // Dark mode
    ];
    const success = [
      "bg-success border-success text-slate-900", // Default
      "dark:border-success", // Dark mode
    ];
    const warning = [
      "bg-warning border-warning text-slate-900", // Default
      "dark:border-warning", // Dark mode
    ];
    const pending = [
      "bg-pending border-pending text-white", // Default
      "dark:border-pending", // Dark mode
    ];
    const danger = [
      "bg-danger border-danger text-white", // Default
      "dark:border-danger", // Dark mode
    ];
    const dark = [
      "bg-dark border-dark text-white", // Default
      "dark:bg-darkmode-800 dark:border-transparent dark:text-slate-300", // Dark mode
    ];

    const info = [
      "bg-info border-info text-white", // Default
      "dark:border-info", // Dark mode
    ];

    // Outline
    const outlinePrimary = [
      "border-primary text-primary", // Default
      "dark:border-primary", // Dark mode
    ];
    const outlineSecondary = [
      "border-secondary text-slate-500", // Default
      "dark:border-darkmode-100/40 dark:text-slate-300", // Dark mode
    ];
    const outlineSuccess = [
      "border-success text-success dark:border-success", // Default
      "dark:border-success", // Dark mode
    ];
    const outlineWarning = [
      "border-warning text-warning", // Default
      "dark:border-warning", // Dark mode
    ];
    const outlinePending = [
      "border-pending text-pending", // Default
      "dark:border-pending", // Dark mode
    ];
    const outlineDanger = [
      "border-danger text-danger", // Default
      "dark:border-danger", // Dark mode
    ];
    const outlineDark = [
      "border-dark text-dark", // Default
      "dark:border-darkmode-800 dark:text-slate-300", // Dark mode
    ];
    const outlineInfo = [
      "border-info text-info", // Default
      "dark:border-info", // Dark mode
    ]

    // Soft Color
    const softPrimary = [
      "bg-primary border-primary bg-opacity-20 border-opacity-5 text-primary", // Default
      "dark:border-opacity-100 dark:bg-opacity-20 dark:border-primary", // Dark mode
    ];
    const softSecondary = [
      "bg-slate-300 border-secondary bg-opacity-10 text-slate-500", // Default
      "dark:bg-darkmode-100/20 dark:border-darkmode-100/30 dark:text-slate-300", // Dark mode
    ];
    const softSuccess = [
      "bg-success border-success bg-opacity-20 border-opacity-5 text-success", // Default
      "dark:border-success dark:border-opacity-20", // Dark mode
    ];
    const softWarning = [
      "bg-warning border-warning bg-opacity-20 border-opacity-5 text-warning", // Default
      "dark:border-warning dark:border-opacity-20", // Dark mode
    ];
    const softPending = [
      "bg-pending border-pending bg-opacity-20 border-opacity-5 text-pending", // Default
      "dark:border-pending dark:border-opacity-20", // Dark mode
    ];
    const softDanger = [
      "bg-danger border-danger bg-opacity-20 border-opacity-5 text-danger", // Default
      "dark:border-danger dark:border-opacity-20", // Dark mode
    ];
    const softDark = [
      "bg-dark border-dark bg-opacity-20 border-opacity-5 text-dark", // Default
      "dark:bg-darkmode-800/30 dark:border-darkmode-800/60 dark:text-slate-300", // Dark mode
    ];
    const softInfo = [
      "bg-info border-info bg-opacity-20 border-opacity-5 text-info", // Default
      "dark:border-info dark:border-opacity-20", // Dark mode
    ];

    const contenuto =
      typeof children === "function"
        ? children({
          dismiss: () => {
            setShow(false);
          },
        })
        : children;
    // Con icona, titolo o "Chiudi" il contenuto si dispone in riga
    const strutturato = Boolean(icona || titolo || onChiudi);

    return (
      <Transition
        as={Fragment}
        show={show}
        enter="transition-[opacity,transform] ease-out duration-150"
        enterFrom="invisible opacity-0 translate-y-1 motion-reduce:translate-y-0"
        enterTo="visible opacity-100 translate-y-0"
        leave="transition-opacity ease-in duration-100"
        leaveFrom="visible opacity-100"
        leaveTo="invisible opacity-0"
      >
        <Component
          {...props}
          ref={ref}
          role="alert"
          className={twMerge([
            "relative border rounded-control px-5 py-3.5",
            variant == "primary" && primary,
            variant == "secondary" && secondary,
            variant == "success" && success,
            variant == "warning" && warning,
            variant == "pending" && pending,
            variant == "danger" && danger,
            variant == "dark" && dark,
            variant == "info" && info,
            variant == "outline-primary" && outlinePrimary,
            variant == "outline-secondary" && outlineSecondary,
            variant == "outline-success" && outlineSuccess,
            variant == "outline-warning" && outlineWarning,
            variant == "outline-pending" && outlinePending,
            variant == "outline-danger" && outlineDanger,
            variant == "outline-dark" && outlineDark,
            variant == "outline-info" && outlineInfo,
            variant == "soft-primary" && softPrimary,
            variant == "soft-secondary" && softSecondary,
            variant == "soft-success" && softSuccess,
            variant == "soft-warning" && softWarning,
            variant == "soft-pending" && softPending,
            variant == "soft-danger" && softDanger,
            variant == "soft-dark" && softDark,
            variant == "soft-info" && softInfo,
            strutturato && "flex items-start gap-3",
            dismissible && "pl-5 pr-16",
            props.className,
          ])}
        >
          {strutturato ? (
            <>
              {icona && <Lucide icon={icona} aria-hidden="true" className="mt-0.5 h-5 w-5 flex-none" />}
              <div className="min-w-0 flex-1">
                {titolo && <p className="font-medium">{titolo}</p>}
                {contenuto !== undefined && contenuto !== null && (
                  <div className={titolo ? "mt-0.5" : undefined}>{contenuto}</div>
                )}
              </div>
              {onChiudi && (
                <button
                  type="button"
                  aria-label="Chiudi"
                  title="Chiudi"
                  onClick={onChiudi}
                  className="-my-1 -mr-2 flex-none rounded-control p-1 opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
                >
                  <Lucide icon="X" aria-hidden="true" className="h-4 w-4" />
                </button>
              )}
            </>
          ) : (
            contenuto
          )}
        </Component>
      </Transition>
    );
  }
);

const DismissButton = <C extends React.ElementType = "button">({
  as,
  children,
  ...props
}: DismissButtonProps<C>) => {
  const Component = as || "button";

  return (
    <Component
      {...props}
      type="button"
      aria-label="Chiudi"
      className={twMerge([
        "text-slate-800 py-2 px-3 absolute right-0 my-auto mr-2",
        props.className,
      ])}
    >
      {children}
    </Component>
  );
};

// Type the Alert properly for compound component pattern
type AlertWithDismissButton = AlertComponent & {
  DismissButton: typeof DismissButton;
};

const AlertWithSubComponents = Alert as unknown as AlertWithDismissButton;
AlertWithSubComponents.DismissButton = DismissButton;

export default AlertWithSubComponents;
