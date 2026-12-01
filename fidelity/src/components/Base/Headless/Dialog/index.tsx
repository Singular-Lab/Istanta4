import { Description, DialogPanel, DialogTitle, Dialog as HeadlessDialog, Transition, TransitionChild } from "@headlessui/react";
import { Fragment, createContext, useContext, useRef, useState } from "react";
import { twMerge } from "@/utils/twMerge";
import IconButton from "../../IconButton";
import { IntestazionePaginaContext } from "../../PageHeader/contesto";

type Size = "sm" | "md" | "lg" | "xl" | "2xl";

const DialogContext = createContext<{
  open: boolean;
  zoom: boolean;
  size: Size;
  centered?: boolean;
}>({
  open: false,
  zoom: false,
  size: "md",
  centered: false,
});

function Dialog({
  children,
  className,
  as = "div",
  open = false,
  onClose,
  staticBackdrop,
  size = "md",
  centered = false,
  ...props
}: ExtractProps<typeof HeadlessDialog> & {
  size?: Size;
  staticBackdrop?: boolean;
  centered?: boolean;
}) {
  const focusElement = useRef<HTMLElement | null>(null);
  const [zoom, setZoom] = useState(false);

  return (
    <DialogContext.Provider
      value={{
        open,
        zoom,
        size,
        centered,
      }}
    >
      <Transition appear as={Fragment} show={open}>
        <HeadlessDialog
          as={as}
          onClose={(value) => {
            if (!staticBackdrop) {
              return onClose(value);
            } else {
              setZoom(true);
              setTimeout(() => {
                setZoom(false);
              }, 300);
            }
          }}
          initialFocus={focusElement}
          className={twMerge(["relative z-[60]", className])}
          {...props}
        >
          {children}
        </HeadlessDialog>
      </Transition>
    </DialogContext.Provider>
  );
}

// Refactoring: Dialog.Panel ora è una vera funzione componente React
function DialogPanelComponent({
  children,
  className,
  as = "div",
  ...props
}: ExtractProps<typeof HeadlessDialog.Panel> & {
  size?: Size;
  zoom?: boolean;
  centered?: boolean;
}) {
  const dialog = useContext(DialogContext);
  return (
    <>
      {/* Velo neutro: oscura la pagina senza colori, sfocature o animazioni continue */}
      <TransitionChild
        as="div"
        enter="ease-out duration-200"
        enterFrom="opacity-0"
        enterTo="opacity-100"
        leave="ease-in duration-150"
        leaveFrom="opacity-100"
        leaveTo="opacity-0"
        className="fixed inset-0 bg-slate-900/40 transition-opacity dark:bg-black/60"
        aria-hidden="true"
      />

      {/* La finestra compare con una dissolvenza e sale di pochi pixel */}
      <TransitionChild
        as="div"
        enter="ease-out duration-200"
        enterFrom="opacity-0 translate-y-2 motion-reduce:translate-y-0"
        enterTo="opacity-100 translate-y-0"
        leave="ease-in duration-150"
        leaveFrom="opacity-100"
        leaveTo="opacity-0"
        className={twMerge([
          "fixed inset-0 py-16 overflow-y-auto transition-[opacity,transform]",
          dialog.centered && "flex items-center justify-center",
        ])}
      >
        <DialogPanel
          as={as}
          className={twMerge([
            "w-[90%] mx-auto bg-white relative rounded-card shadow-overlay dark:bg-darkmode-600",
            "transition-transform duration-150",
            dialog.size == "md" && "sm:w-[460px]",
            dialog.size == "sm" && "sm:w-[300px]",
            dialog.size == "lg" && "sm:w-[600px]",
            dialog.size == "xl" && "sm:w-[600px] lg:w-[900px]",
            dialog.size == "2xl" && "sm:w-[700px] lg:w-[1100px] xl:w-[1300px]",
            // Click fuori da una finestra che non si chiude: un piccolo cenno invece di niente
            dialog.zoom && "scale-[1.02]",
            className,
          ])}
          {...props}
        >
          {/* I pulsanti della finestra non sono sulla fascia blu, anche se la finestra nasce da un'azione dell'intestazione */}
          {(stato) => (
            <IntestazionePaginaContext.Provider value={false}>
              {typeof children === "function" ? children(stato) : children}
            </IntestazionePaginaContext.Provider>
          )}
        </DialogPanel>
      </TransitionChild>
    </>
  );
}

// Assegna la funzione componente a Dialog.Panel
Dialog.Panel = DialogPanelComponent;

// Il titolo ha già la tipografia title-section: le pagine passano solo testo ed eventuale icona.
// Con onChiudi accanto al titolo compare il pulsante per chiudere la finestra.
Dialog.Title = ({
  children,
  className,
  as = "div",
  onChiudi,
  ...props
}: ExtractProps<typeof DialogTitle> & { onChiudi?: () => void }) => {
  const classi = "title-section flex items-center gap-2 px-5 py-3 border-b border-slate-200/60 dark:border-darkmode-400 dark:text-slate-200";
  if (!onChiudi) {
    return (
      <DialogTitle as={as} className={twMerge([classi, className])} {...props}>
        {children}
      </DialogTitle>
    );
  }
  return (
    <div className={twMerge([classi, "gap-3 pr-3", className])}>
      <DialogTitle as={as} className="flex min-w-0 flex-1 items-center gap-2" {...props}>
        {children}
      </DialogTitle>
      <IconButton icona="X" etichetta="Chiudi" onClick={onChiudi} suggerimento={false} />
    </div>
  );
};

Dialog.Description = ({
  children,
  className,
  as = "div",
  ...props
}: ExtractProps<typeof Description>) => {
  return (
    <Description
      as={as}
      className={twMerge([
        "p-5",
        className,
      ])}
      {...props}
    >
      {children}
    </Description>
  );
};

Dialog.Footer = <C extends React.ElementType = "div">({
  children,
  className,
  as,
  ...props
}: {
  as?: C;
} & React.PropsWithChildren &
  React.ComponentPropsWithoutRef<C>) => {
  const Component = as || "div";

  return (
    <Component
      className={twMerge([
        // Su mobile i pulsanti vanno in colonna con la conferma in alto; da sm in riga, a destra
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        "px-5 py-3 border-t border-slate-200/60 dark:border-darkmode-400",
        className,
      ])}
      {...props}
    >
      {children}
    </Component>
  );
};

export default Dialog;
