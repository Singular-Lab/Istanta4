import { useContext, forwardRef, useState } from "react";
import { formInlineContext } from "../FormInline";
import { InputGroupContext } from "../InputGroup";
import { twMerge } from "@/utils/twMerge";
import { BORDO_CAMPO, FOCUS_CAMPO } from "../../focus";

interface FormTextareaProps extends React.ComponentPropsWithoutRef<"textarea"> {
  formTextareaSize?: "sm" | "lg";
  rounded?: boolean;
  borderless?: boolean;
}

type FormTextareaRef = React.ComponentPropsWithRef<"textarea">["ref"];

const FormTextarea = forwardRef(
  (props: FormTextareaProps, ref: FormTextareaRef) => {
    const formInline = useContext(formInlineContext);
    const inputGroup = useContext(InputGroupContext);
    const { formTextareaSize, rounded, borderless, maxLength, onChange, ...computedProps } = props;
    
    const [charCount, setCharCount] = useState(props.defaultValue?.toString().length || props.value?.toString().length || 0);

    // Con un valore controllato il contatore segue il valore, anche quando la pagina lo azzera
    const conteggio = props.value !== undefined && props.value !== null ? String(props.value).length : charCount;

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setCharCount(e.target.value.length);
      if (onChange) {
        onChange(e);
      }
    };

    return (
      <div className="relative">
        <textarea
          {...computedProps}
          ref={ref}
          maxLength={maxLength}
          onChange={handleChange}
          className={twMerge([
            "disabled:bg-slate-100 disabled:cursor-not-allowed dark:disabled:bg-darkmode-800/50 dark:disabled:border-transparent",
            "[&[readonly]]:bg-slate-100 [&[readonly]]:cursor-not-allowed [&[readonly]]:dark:bg-darkmode-800/50 [&[readonly]]:dark:border-transparent",
            "w-full rounded-control bg-white text-sm text-slate-800 shadow-sm transition-[border-color,box-shadow] duration-150 placeholder:text-slate-400 dark:bg-darkmode-800 dark:text-slate-200 dark:placeholder:text-slate-500",
            BORDO_CAMPO,
            FOCUS_CAMPO,
            "aria-[invalid=true]:border-danger",
            props.formTextareaSize == "sm" && "text-xs py-1.5 px-2",
            props.formTextareaSize == "lg" && "text-lg py-1.5 px-4",
            props.rounded && "rounded-full",
            borderless && "border-none outline-none",
            formInline && "flex-1",
            inputGroup &&
              "rounded-none [&:not(:first-child)]:border-l-transparent first:rounded-l-control last:rounded-r-control z-10",
            maxLength && "pb-6", // Aggiungo padding in basso quando c'è il contatore
            props.className,
          ])}
        />
        {maxLength && (
          <div aria-hidden="true" className="absolute bottom-2 right-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {conteggio}/{maxLength}
          </div>
        )}
      </div>
    );
  }
);

export default FormTextarea;