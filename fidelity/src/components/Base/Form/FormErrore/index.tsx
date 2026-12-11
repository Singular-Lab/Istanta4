import type { ReactNode } from "react";
import { twMerge } from "@/utils/twMerge";

interface FormErroreProps {
  /** Id da citare nell'aria-describedby del campo, così il lettore di schermo legge l'errore col campo. */
  id?: string;
  children?: ReactNode;
  /** "alert" per l'errore che compare dopo un invio e va letto subito. */
  role?: "alert";
  className?: string;
}

/**
 * Messaggio d'errore sotto un campo, con l'aspetto di quello di FormField. Serve per i campi composti
 * (TomSelect, elenchi, gruppi di caselle) che non passano da FormField. Senza testo non mostra nulla.
 */
function FormErrore({ id, children, role, className }: FormErroreProps) {
  if (children === undefined || children === null || children === false || children === "") return null;
  return (
    <p id={id} role={role} className={twMerge("mt-1.5 text-xs text-danger", className)}>
      {children}
    </p>
  );
}

export default FormErrore;
