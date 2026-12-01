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
}

FormSwitch.Input = (props: InputProps) => {
  return (
    <FormCheck.Input
      {...props}
      className={twMerge([
        // Binario e cursore: il cursore scorre con transform, il colore cambia con transition-colors
        "relative h-5 w-9 rounded-full border-slate-300 bg-slate-200 bg-none p-0 shadow-none",
        "before:absolute before:inset-y-0 before:left-0.5 before:my-auto before:h-4 before:w-4 before:rounded-full before:bg-white before:shadow-sm",
        "before:transition-transform before:duration-150 before:ease-out",
        "checked:border-primary checked:bg-primary checked:bg-none before:checked:translate-x-4",
        "[&:hover:not(:disabled):not(:checked)]:bg-slate-300",
        "dark:bg-darkmode-400 before:dark:bg-slate-200",
        props.className,
      ])}
    />
  );
};

export default FormSwitch;
