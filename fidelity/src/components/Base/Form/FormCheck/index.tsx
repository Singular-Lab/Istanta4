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

interface InputProps extends React.ComponentPropsWithoutRef<"input"> {
  type: "radio" | "checkbox";
  ref?: React.Ref<HTMLInputElement>;
  onInput?: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

FormCheck.Input = (props: InputProps) => {
  return (
    <input
      {...props}
      className={twMerge([
        "h-4 w-4 flex-none cursor-pointer border-slate-400 bg-white text-primary shadow-sm",
        "transition-colors duration-150",
        props.type == "checkbox" && "rounded",
        // Il focus da tastiera si vede; il click del mouse non lascia l'alone
        "focus:ring-0 focus:ring-offset-0 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2",
        // Selezionato: colore pieno, non sbiadito
        "checked:border-primary checked:bg-primary",
        "[&:hover:not(:disabled):not(:checked)]:border-slate-500",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "dark:border-darkmode-300 dark:bg-darkmode-800 dark:checked:border-primary dark:checked:bg-primary",
        props.className,
      ])}
    />
  );
};

export default FormCheck;
