import { forwardRef, useCallback, useEffect, useRef } from "react";
import { twMerge } from "@/utils/twMerge";

export type FormCheckProps = React.PropsWithChildren &
  React.ComponentPropsWithoutRef<"div">;

function FormCheck(props: FormCheckProps) {
  return (
    <div {...props} className={twMerge(["flex items-center", props.className])}>
      {props.children}
    </div>
  );
}

export type LabelProps = React.PropsWithChildren &
  React.ComponentPropsWithoutRef<"label">;

FormCheck.Label = (props: LabelProps & {formLabelSize? : "sm" | "lg"}) => {
  const sizeClass = props.formLabelSize === "sm" ? "text-sm" : props.formLabelSize === "lg" ? "text-lg" : "";
  return (
    <label
      {...props}
      className={twMerge(["cursor-pointer ml-2", props.className, sizeClass])}
    >
      {props.children}
    </label>
  );
};

export interface FormCheckInputProps extends React.ComponentPropsWithoutRef<"input"> {
  type: "radio" | "checkbox";
  onInput?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /**
   * Stato misto (indeterminato) di una casella: solo una parte di quello che comanda è scelta.
   * Imposta `indeterminate` sull'input e aria-checked="mixed"; la casella mostra la lineetta.
   */
  misto?: boolean;
}

FormCheck.Input = forwardRef<HTMLInputElement, FormCheckInputProps>(function FormCheckInput(
  { misto = false, ...props },
  ref
) {
  const casella = useRef<HTMLInputElement | null>(null);

  // indeterminate esiste solo come proprietà del DOM, non come attributo. A ogni render: un clic
  // toglie lo stato misto nel browser anche se chi usa il componente lo lascia acceso.
  useEffect(() => {
    if (casella.current) casella.current.indeterminate = misto;
  });

  const collega = useCallback(
    (nodo: HTMLInputElement | null) => {
      casella.current = nodo;
      if (typeof ref === "function") ref(nodo);
      else if (ref) ref.current = nodo;
    },
    [ref]
  );

  return (
    <input
      {...props}
      ref={collega}
      aria-checked={misto ? "mixed" : props["aria-checked"]}
      className={twMerge([
        "h-4 w-4 flex-none cursor-pointer border-slate-400 bg-white text-primary shadow-sm",
        // Schermo a tocco: più grande per il dito; l'etichetta accanto completa l'area da toccare
        "touch:h-5 touch:w-5",
        "transition-colors duration-150",
        props.type == "checkbox" && "rounded",
        // Il focus da tastiera si vede; il click del mouse non lascia l'alone
        "focus:ring-0 focus:ring-offset-0 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2",
        // Selezionato: colore pieno, non sbiadito
        "checked:border-primary checked:bg-primary",
        "[&:hover:not(:disabled):not(:checked):not(:indeterminate)]:border-slate-500",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "dark:checked:border-primary dark:checked:bg-primary",
        props.className,
      ])}
    />
  );
});

export default FormCheck;
