import { twMerge } from "@/utils/twMerge";
import { IntestazionePaginaContext } from "../../PageHeader/contesto";
import { Menu as HeadlessMenu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import React from "react";
import Lucide from "../../Lucide";

/** Dove si apre l'elenco rispetto al pulsante. */
export type PosizioneMenu =
  | "top-start"
  | "top"
  | "top-end"
  | "right-start"
  | "right"
  | "right-end"
  | "bottom-end"
  | "bottom"
  | "bottom-start"
  | "left-start"
  | "left"
  | "left-end";

/** Le posizioni del menu nella forma di `anchor` di Headless UI: "bottom-end" diventa "bottom end". */
export const ANCORAGGIO_MENU = {
  "top-start": "top start",
  top: "top",
  "top-end": "top end",
  "right-start": "right start",
  right: "right",
  "right-end": "right end",
  "bottom-end": "bottom end",
  bottom: "bottom",
  "bottom-start": "bottom start",
  "left-start": "left start",
  left: "left",
  "left-end": "left end",
} as const satisfies Record<PosizioneMenu, string>;

/** All'apertura l'elenco arriva di qualche pixel dal lato del pulsante (solo se il sistema non chiede meno movimento). */
const INGRESSO_DAL_LATO = {
  top: "motion-safe:data-[enter]:data-[closed]:translate-y-1",
  bottom: "motion-safe:data-[enter]:data-[closed]:-translate-y-1",
  left: "motion-safe:data-[enter]:data-[closed]:translate-x-1",
  right: "motion-safe:data-[enter]:data-[closed]:-translate-x-1",
} as const;

const latoDi = (posizione: PosizioneMenu) => posizione.split("-")[0] as keyof typeof INGRESSO_DAL_LATO;

function Menu({
  children,
  className,
  disabled,
  ...props
}: ExtractProps<typeof HeadlessMenu> & { disabled?: boolean }) {
  return (
    <HeadlessMenu
      as="div"
      className={twMerge([
        "relative",
        disabled ? "opacity-50 pointer-events-none" : "",
        className,
      ])}
      {...props}
    >
      {children}
    </HeadlessMenu>
  );
}

Menu.Button = <C extends React.ElementType = "div">({
  as,
  children,
  className,
  disabled,
  ...props
}: ExtractProps<typeof MenuButton> & {
  as?: C;
  disabled?: boolean;
} & React.ComponentPropsWithRef<C>) => {
  return (
    <MenuButton
      as={as}
      className={twMerge([
        "cursor-pointer",
        disabled ? "opacity-50 cursor-not-allowed pointer-events-none" : "",
        className,
      ])}
      disabled={disabled}
      {...props}
    >
      {children}
    </MenuButton>
  );
};

Menu.Items = ({
  children,
  className,
  placement = "bottom-end",
  disabled,
  ...props
}: ExtractProps<typeof MenuItems> & {
  placement?: PosizioneMenu;
  disabled?: boolean;
}) => {
  // Con anchor Headless UI porta l'elenco in un portale nel body (o dentro il Dialog che contiene il menu)
  // e lo posiziona sul pulsante: un contenitore con overflow hidden o auto non lo taglia più.
  // z-[10000]: sopra la barra in alto e il menu laterale (z-50), i Dialog (z-[60]) e le schermate a tutto
  // schermo come il Menabò (z-[9999]); sotto le notifiche (z-[100000]).
  return (
    <MenuItems
      as="div"
      anchor={{ to: ANCORAGGIO_MENU[placement], gap: 4, padding: 8 }}
      transition
      className={twMerge([
        "z-[10000] p-1.5 shadow-overlay bg-white border border-slate-200 rounded-card focus:outline-none",
        "transition-[opacity,transform] duration-150 ease-out data-[closed]:opacity-0 data-[leave]:duration-100 data-[leave]:ease-in",
        INGRESSO_DAL_LATO[latoDi(placement)],
        disabled ? "opacity-50 pointer-events-none" : "",
        className,
      ])}
      {...props}
    >
      {/* Le voci non stanno sulla fascia blu anche se il menu si apre da un'azione dell'intestazione */}
      {(stato) => (
        <IntestazionePaginaContext.Provider value={false}>
          {typeof children === "function" ? children(stato) : children}
        </IntestazionePaginaContext.Provider>
      )}
    </MenuItems>
  );
};

Menu.Item = ({
  children,
  className,
  disabled,
  warning,
  ...props
}: ExtractProps<typeof MenuItem> & { disabled?: boolean; warning?: boolean }) => {
  return (
    <MenuItem
      as="a"
      className={twMerge([
        "flex items-center rounded px-2 py-1.5 text-slate-700 transition-colors duration-150",
        disabled
          ? "cursor-not-allowed opacity-50 pointer-events-none"
          : "cursor-pointer hover:bg-slate-100 data-[focus]:bg-slate-100",
        warning ? "text-amber-800 hover:bg-amber-50 data-[focus]:bg-amber-50" : "",
        className,
      ])}
      onClick={(e: React.MouseEvent<HTMLAnchorElement>) => {
        if (!disabled) {
          props.onClick?.(e);
        }
      }}
      {...props}
    >
      {(renderProps) => (
        <>
          {warning && <Lucide icon="TriangleAlert" aria-hidden="true" className="mr-2 h-4 w-4" />}
          {typeof children === 'function' ? children(renderProps) : children}
        </>
      )}
    </MenuItem>
  );
};

Menu.Divider = ({
  disabled,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & { disabled?: boolean }) => {
  return (
    <div
      className={twMerge([
        "h-px my-1.5 -mx-1.5 bg-slate-200",
        disabled ? "opacity-50 pointer-events-none" : "",
        props.className,
      ])}
    ></div>
  );
};

Menu.Header = (
  props: React.PropsWithChildren &
    React.ComponentPropsWithoutRef<"div"> & { disabled?: boolean }
) => {
  return (
    <div
      className={twMerge([
        "p-2 font-medium",
        props.disabled ? "opacity-50 pointer-events-none" : "",
        props.className,
      ])}
    >
      {props.children}
    </div>
  );
};

Menu.Footer = (
  props: React.PropsWithChildren &
    React.ComponentPropsWithoutRef<"div"> & { disabled?: boolean }
) => {
  return (
    <div
      className={twMerge([
        "flex p-1",
        props.disabled ? "opacity-50 pointer-events-none" : "",
        props.className,
      ])}
    >
      {props.children}
    </div>
  );
};

export default Menu;
