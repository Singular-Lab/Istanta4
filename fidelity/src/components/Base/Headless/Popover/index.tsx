import { Popover as HeadlessPopover, PopoverButton, PopoverPanel, Transition } from "@headlessui/react";
import clsx from "clsx";
import { Fragment } from "react";
import { twMerge } from "@/utils/twMerge";
import { IntestazionePaginaContext } from "../../PageHeader/contesto";

function Popover({
  children,
  className,
  ...props
}: ExtractProps<typeof HeadlessPopover>) {
  return (
    <HeadlessPopover
      as="div"
      className={twMerge(["relative", className])}
      {...props}
    >
      {children}
    </HeadlessPopover>
  );
}

Popover.Button = <C extends React.ElementType = "div">({
  as,
  children,
  className,
  ...props
}: ExtractProps<typeof PopoverButton> & {
  as?: C;
} & React.ComponentPropsWithRef<C>) => {
  return (
    <PopoverButton
      as={as}
      className={twMerge(["cursor-pointer", className])}
      {...props}
    >
      {children}
    </PopoverButton>
  );
};

Popover.Panel = ({
  children,
  className,
  placement = "bottom-end",
  ...props
}: ExtractProps<typeof PopoverPanel> & {
  placement?:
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
}) => {
  return (
    <Transition
      as={Fragment}
      enter="transition-[opacity,transform] ease-out duration-150"
      enterFrom="opacity-0 -translate-y-1 motion-reduce:translate-y-0"
      enterTo="opacity-100 translate-y-0"
      leave="transition-opacity ease-in duration-100"
      leaveFrom="opacity-100"
      leaveTo="opacity-0"
    >
      <div
        className={clsx([
          "absolute z-30 my-1",
          placement == "top-start" && "left-0 bottom-[100%]",
          placement == "top" && "left-[50%] translate-x-[-50%] bottom-[100%]",
          placement == "top-end" && "right-0 bottom-[100%]",
          placement == "right-start" && "left-[100%] translate-y-[-50%]",
          placement == "right" && "left-[100%] top-[50%] translate-y-[-50%]",
          placement == "right-end" && "left-[100%] bottom-0",
          placement == "bottom-end" && "top-[100%] right-0",
          placement == "bottom" && "top-[100%] left-[50%] translate-x-[-50%]",
          placement == "bottom-start" && "top-[100%] left-0",
          placement == "left-start" && "right-[100%] translate-y-[-50%]",
          placement == "left" && "right-[100%] top-[50%] translate-y-[-50%]",
          placement == "left-end" && "right-[100%] bottom-0",
        ])}
      >
        <PopoverPanel
          as="div"
          className={twMerge([
            "p-2 shadow-overlay bg-white border border-slate-200 rounded-card dark:bg-darkmode-600 dark:border-darkmode-400",
            className,
          ])}
          {...props}
        >
          {(stato) => (
            <IntestazionePaginaContext.Provider value={false}>
              {typeof children === "function" ? children(stato) : children}
            </IntestazionePaginaContext.Provider>
          )}
        </PopoverPanel>
      </div>
    </Transition>
  );
};

export default Popover;
