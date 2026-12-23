import { forwardRef } from "react";
import FormCheck, { FormCheckProps, LabelProps } from "../FormCheck";
import { twMerge } from "@/utils/twMerge";

function FormSwitch(props: FormCheckProps) {
  return <FormCheck {...props}>{props.children}</FormCheck>;
}

FormSwitch.Label = (props: LabelProps) => {
  return <FormCheck.Label {...props}>{props.children}</FormCheck.Label>;
};

interface InputProps extends React.ComponentPropsWithoutRef<"input"> {
  type: "checkbox";
  /** Stato misto: solo una parte di quello che l'interruttore comanda è attiva. Cursore al centro. */
  misto?: boolean;
}

FormSwitch.Input = forwardRef<HTMLInputElement, InputProps>(function FormSwitchInput(props, ref) {
  return (
    <FormCheck.Input
      {...props}
      ref={ref}
      className={twMerge([
        // Binario e cursore: il cursore scorre con transform, il colore cambia con transition-colors
        "relative h-5 w-9 rounded-full border-slate-300 bg-slate-200 bg-none p-0 shadow-none",
        "before:absolute before:inset-y-0 before:left-0.5 before:my-auto before:h-4 before:w-4 before:rounded-full before:bg-white before:shadow-sm",
        "before:transition-transform before:duration-150 before:ease-out",
        "checked:border-primary checked:bg-primary checked:bg-none before:checked:translate-x-4",
        // Schermo a tocco: 24 px di altezza per il dito, cursore e corsa in proporzione
        "touch:h-6 touch:w-11 before:touch:h-5 before:touch:w-5 before:checked:touch:translate-x-5 before:indeterminate:touch:translate-x-2.5",
        // Misto: cursore a metà corsa e binario primario al 50%. Il plugin forms colora il fondo con
        // currentColor e ci disegna la lineetta della casella: qui il colore è a metà e la lineetta non c'è
        "indeterminate:text-primary/50 indeterminate:bg-none before:indeterminate:translate-x-2",
        "[&:hover:not(:disabled):not(:checked):not(:indeterminate)]:bg-slate-300",
        props.className,
      ])}
    />
  );
});

export default FormSwitch;
