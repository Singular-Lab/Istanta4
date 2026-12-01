import { useId, useRef } from "react";
import { twMerge } from "@/utils/twMerge";
import Button, { type ButtonVariant } from "../Button";
import IconButton from "../IconButton";
import Lucide from "../Lucide";

interface SceltaFileProps {
  /** Testo del pulsante, per esempio "Carica logo". */
  etichetta: string;
  /** Nome accessibile quando il testo visibile da solo non basta, per esempio "Sostituisci il logo 2". */
  etichettaAccessibile?: string;
  /** Chiamata con i file scelti; scegliere di nuovo lo stesso file la richiama. */
  onScelta: (file: File[]) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  /** Caricamento in corso: il pulsante si disattiva e mostra lo spinner. */
  loading?: boolean;
  /** Icona Lucide del pulsante. */
  icona?: string;
  variant?: ButtonVariant;
  size?: "xs" | "sm" | "lg";
  /** Nomi dei file già scelti, mostrati accanto al pulsante. */
  selezionati?: string[];
  /** Con selezionati: comando per togliere un file. */
  onRimuovi?: (indice: number) => void;
  /** Testo d'aiuto sotto il pulsante (formati, dimensione massima). */
  aiuto?: string;
  className?: string;
}

/**
 * Pulsante per scegliere uno o più file dal computer: il campo file del browser resta nascosto,
 * il pulsante è un comando normale raggiungibile da tastiera.
 */
function SceltaFile({
  etichetta,
  etichettaAccessibile,
  onScelta,
  accept,
  multiple = false,
  disabled = false,
  loading = false,
  icona = "Upload",
  variant = "outline-secondary",
  size,
  selezionati,
  onRimuovi,
  aiuto,
  className,
}: SceltaFileProps) {
  const campo = useRef<HTMLInputElement>(null);
  const idAiuto = useId();

  return (
    <div className={twMerge("flex flex-col gap-1.5", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={variant}
          size={size}
          loading={loading}
          disabled={disabled}
          aria-label={etichettaAccessibile}
          aria-describedby={aiuto ? idAiuto : undefined}
          onClick={() => campo.current?.click()}
        >
          {!loading && <Lucide icon={icona} aria-hidden="true" className="mr-2 h-4 w-4" />}
          {etichetta}
        </Button>
        <input
          ref={campo}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled || loading}
          tabIndex={-1}
          aria-hidden="true"
          className="hidden"
          data-testid="scelta-file-campo"
          onChange={(evento) => {
            const file = Array.from(evento.target.files ?? []);
            // Azzerato subito: scegliere di nuovo lo stesso file deve richiamare onScelta
            evento.target.value = "";
            if (file.length > 0) onScelta(file);
          }}
        />
        {selezionati && selezionati.length > 0 && (
          <ul className="flex min-w-0 flex-wrap items-center gap-2" aria-label="File scelti">
            {selezionati.map((nome, indice) => (
              <li
                key={`${nome}-${indice}`}
                className="inline-flex min-w-0 items-center gap-1 rounded-control bg-slate-100 py-0.5 pl-2 pr-0.5 text-xs text-slate-700"
              >
                <Lucide icon="File" aria-hidden="true" className="h-3.5 w-3.5 flex-none text-slate-500" />
                <span className="truncate">{nome}</span>
                {onRimuovi && (
                  <IconButton icona="X" etichetta={`Togli ${nome}`} misura="sm" suggerimento={false} className="h-6 w-6" onClick={() => onRimuovi(indice)} />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {aiuto && (
        <p id={idAiuto} className="text-xs text-slate-500">
          {aiuto}
        </p>
      )}
    </div>
  );
}

export default SceltaFile;
