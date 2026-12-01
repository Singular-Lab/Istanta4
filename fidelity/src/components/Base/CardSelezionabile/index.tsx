import {
  Description,
  Field,
  Label,
  Radio,
  RadioGroup,
} from "@headlessui/react";
import type { ReactNode } from "react";
import { twMerge } from "@/utils/twMerge";
import Lucide from "../Lucide";

export interface OpzioneCard<T> {
  valore: T;
  titolo: ReactNode;
  descrizione?: ReactNode;
  /** Icona Lucide prima del titolo. */
  icona?: string;
  /** Contenuto in più sotto la descrizione (anteprima, dettagli). */
  extra?: ReactNode;
  disabilitata?: boolean;
}

interface GruppoCardSelezionabiliProps<T> {
  opzioni: OpzioneCard<T>[];
  valore: T | null | undefined;
  onChange: (valore: T) => void;
  /** Nome del gruppo letto dagli screen reader, se non c'è un titolo visibile collegato. */
  etichetta: string;
  /** Colonne da sm in su; su schermi piccoli le card vanno in colonna. */
  colonne?: 1 | 2 | 3;
  /** Confronto fra valori non primitivi (per esempio oggetti con id). */
  stessoValore?: (a: T, b: T) => boolean;
  className?: string;
}

const COLONNE = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3" } as const;

/**
 * Scelta singola fra poche opzioni presentate come card: un gruppo radio vero, con le frecce
 * della tastiera, lo stato scelto evidenziato e il pallino del radio.
 */
function GruppoCardSelezionabili<T>({
  opzioni,
  valore,
  onChange,
  etichetta,
  colonne = 1,
  stessoValore,
  className,
}: GruppoCardSelezionabiliProps<T>) {
  return (
    <RadioGroup
      value={valore ?? null}
      onChange={(scelto: T | null) => {
        if (scelto !== null) onChange(scelto);
      }}
      by={stessoValore as ((a: T | null, b: T | null) => boolean) | undefined}
      aria-label={etichetta}
      className={twMerge("grid gap-3", COLONNE[colonne], className)}
    >
      {opzioni.map((opzione, indice) => (
        // Field dà a ogni radio il suo titolo e la sua descrizione: senza, Label e Description
        // finirebbero sul gruppo e i radio resterebbero senza nome
        <Field key={indice} disabled={opzione.disabilitata} className="flex">
          <Radio
            value={opzione.valore}
            disabled={opzione.disabilitata}
            className={twMerge(
              "group relative flex w-full cursor-pointer items-start gap-3 rounded-card border border-slate-200 bg-white p-4 text-left",
              "transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50",
              "data-[checked]:border-primary data-[checked]:bg-primary/[0.03] data-[checked]:ring-1 data-[checked]:ring-primary",
              "focus:outline-none data-[focus]:ring-2 data-[focus]:ring-primary/60 data-[focus]:ring-offset-2",
              "data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
              "dark:border-darkmode-400 dark:bg-darkmode-600",
            )}
          >
            {opzione.icona && (
              <Lucide
                icon={opzione.icona}
                aria-hidden="true"
                className="mt-0.5 h-5 w-5 flex-none text-slate-500 group-data-[checked]:text-primary"
              />
            )}
            <span className="min-w-0 flex-1">
              <Label className="block cursor-pointer text-sm font-medium text-slate-800 dark:text-slate-100">
                {opzione.titolo}
              </Label>
              {opzione.descrizione && (
                <Description className="mt-0.5 block text-sm text-slate-500">
                  {opzione.descrizione}
                </Description>
              )}
              {opzione.extra && (
                <span className="mt-2 block">{opzione.extra}</span>
              )}
            </span>
            {/* Pallino del radio: vuoto, pieno quando la card è scelta */}
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full border border-slate-400 bg-white group-data-[checked]:border-primary group-data-[checked]:bg-primary"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-white opacity-0 group-data-[checked]:opacity-100" />
            </span>
          </Radio>
        </Field>
      ))}
    </RadioGroup>
  );
}

export default GruppoCardSelezionabili;
