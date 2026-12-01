import React, { useContext, forwardRef } from 'react';
import { formInlineContext } from '../FormInline';
import { twMerge } from "@/utils/twMerge";
import { BORDO_CAMPO, FOCUS_CAMPO } from "../../focus";

interface FormSelectProps extends React.ComponentPropsWithoutRef<'select'> {
  formSelectSize?: 'sm' | 'lg';
  label?: string;
}

const FormSelect = forwardRef<HTMLSelectElement, FormSelectProps>(({ children, formSelectSize, ...props }, ref) => {
  const formInline = useContext(formInlineContext);

  return (
    <select
    
      {...props}
      ref={ref}
      className={
        `bg-[length:20px_auto] ${ 
        twMerge([
          'disabled:bg-slate-100 disabled:cursor-not-allowed disabled:dark:bg-darkmode-800/50',
          '[&[readonly]]:bg-slate-100 [&[readonly]]:cursor-not-allowed [&[readonly]]:dark:bg-darkmode-800/50',
          'bg-chevron-black w-full cursor-pointer rounded-control bg-white py-2 px-3 pr-8 text-sm text-slate-800 shadow-sm transition-[border-color,box-shadow] duration-150 dark:bg-darkmode-800 dark:text-slate-200',
          BORDO_CAMPO,
          FOCUS_CAMPO,
          'aria-[invalid=true]:border-danger',
          formSelectSize === 'sm' && 'text-xs py-1.5 pl-2 pr-8',
          formSelectSize === 'lg' && 'text-lg py-1.5 pl-4 pr-8',
          formInline && 'flex-1',
          props.className,
        ])}`
      }
    >
      {children}
    </select>
  );
});

FormSelect.displayName = 'FormSelect';

export default FormSelect;