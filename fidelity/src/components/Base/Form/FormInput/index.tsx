import { useContext, forwardRef } from "react";
import { formInlineContext } from "../FormInline";
import { InputGroupContext } from "../InputGroup";
import { twMerge } from "@/utils/twMerge";
import { BORDO_CAMPO, FOCUS_CAMPO } from "../../focus";

interface FormInputProps extends React.ComponentPropsWithoutRef<"input"> {
  formInputSize?: "sm" | "lg";
  rounded?: boolean;
}

type FormInputRef = React.ComponentPropsWithRef<"input">["ref"];

const FormInput = forwardRef((props: FormInputProps, ref: FormInputRef) => {
  const formInline = useContext(formInlineContext);
  const inputGroup = useContext(InputGroupContext);
  const { formInputSize, rounded, type, ...computedProps } = props;

  // Personalizzazione per l'input file e color
  const isFileInput = type === "file";
  const isColorInput = type === "color";
  return (
    <input
      {...computedProps}
      ref={ref}
      type={type}
      className={twMerge([
        "w-full rounded-control bg-white text-sm text-slate-800 shadow-sm transition-[border-color,box-shadow] duration-150 placeholder:text-slate-400",
        BORDO_CAMPO,
        FOCUS_CAMPO,
        "aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger/15",
        "dark:bg-darkmode-800 dark:text-slate-200 dark:placeholder:text-slate-500",
        isFileInput
          ? [
              "border px-0 file:mr-4 file:cursor-pointer file:border-0 file:bg-slate-100 file:px-4 file:py-2 file:text-slate-700 file:hover:bg-slate-200",
              formInputSize == "sm" && "file:py-1.5 file:px-2 text-xs",
            ]
          : isColorInput
          ? [
              // Il plugin forms non dà il bordo a type=color: stessa altezza e bordo dei campi di testo
              "h-[38px] w-12 flex-none border p-1 cursor-pointer",
              "disabled:bg-slate-100 disabled:cursor-not-allowed dark:disabled:bg-darkmode-800/50 dark:disabled:border-transparent",
              "[&[readonly]]:bg-slate-100 [&[readonly]]:cursor-not-allowed [&[readonly]]:dark:bg-darkmode-800/50 [&[readonly]]:dark:border-transparent",
              formInputSize == "sm" && "text-xs py-1.5 px-2",
              formInputSize == "lg" && "text-lg py-1.5 px-4",
              rounded && "rounded-full",
              formInline && "flex-1",
            ]
          : [
              "disabled:bg-slate-100 disabled:cursor-not-allowed dark:disabled:bg-darkmode-800/50 dark:disabled:border-transparent",
              "[&[readonly]]:bg-slate-100 [&[readonly]]:cursor-not-allowed [&[readonly]]:dark:bg-darkmode-800/50 [&[readonly]]:dark:border-transparent",
              formInputSize == "sm" && "text-xs py-1.5 px-2",
              formInputSize == "lg" && "text-lg py-1.5 px-4",
              rounded && "rounded-full",
              formInline && "flex-1",
              inputGroup &&
                "rounded-none [&:not(:first-child)]:border-l-transparent first:rounded-l-control last:rounded-r-control z-10",
            ],
        props.className,
      ])}
    />
  );
});

export default FormInput;
