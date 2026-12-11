import { forwardRef, useEffect, useState } from "react";
import { twMerge } from "@/utils/twMerge";
import CampoData from "./CampoData";
import CampoOra from "./CampoOra";
import { partiGiornoOra } from "./date";
import type { ProprietaInput } from "./CampoConPannello";

export interface CampoDataOraProps extends Omit<ProprietaInput, "id"> {
  /** Giorno e ora, AAAA-MM-GGTHH:MM (come input type="datetime-local"); "" (o null) se vuoto. */
  value: string | null | undefined;
  onChange: (valore: string) => void;
  /** id del campo della data: la label del modulo punta lì. */
  id?: string;
  /** Nome del campo dell'ora, se il modulo non dà un aria-label (la label punta al giorno). */
  etichettaOra?: string;
  /** L'ora quando si sceglie solo il giorno. */
  oraPredefinita?: string;
  /** Primo e ultimo giorno ammessi (AAAA-MM-GG). */
  min?: string;
  max?: string;
  passo?: number;
  formInputSize?: "sm" | "lg";
  /** Classi del contenitore: larghezza e margini. */
  className?: string;
}

/**
 * Campo di un giorno con l'ora, fatto per Fidelity: una data e un'ora affiancate, ognuna con il suo
 * pannello. Prende il posto di input type="datetime-local". Il valore c'è solo con il giorno.
 */
const CampoDataOra = forwardRef<HTMLInputElement, CampoDataOraProps>(function CampoDataOra(
  { value, onChange, id, etichettaOra = "Ora", oraPredefinita = "00:00", min, max, passo, formInputSize, className, disabled, readOnly, required, ...props },
  ref
) {
  const da = partiGiornoOra(value);
  // L'ora resta anche quando il giorno è vuoto: si può scrivere prima l'una o l'altra
  const [ora, setOra] = useState(da.ora);
  useEffect(() => {
    if (da.ora) setOra(da.ora);
  }, [da.ora]);
  const etichetta = props["aria-label"];

  const manda = (giorno: string, nuovaOra: string) => onChange(giorno ? `${giorno}T${nuovaOra || oraPredefinita}` : "");

  return (
    <div className={twMerge("flex w-full gap-2", className)}>
      <CampoData
        {...props}
        ref={ref}
        id={id}
        aria-label={etichetta ? `${etichetta}: giorno` : undefined}
        value={da.giorno}
        onChange={(giorno) => manda(giorno, ora)}
        min={min}
        max={max}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
        formInputSize={formInputSize}
        className="min-w-0 flex-[3]"
      />
      <CampoOra
        aria-label={etichetta ? `${etichetta}: ora` : etichettaOra}
        value={ora}
        onChange={(nuova) => {
          setOra(nuova);
          if (da.giorno) manda(da.giorno, nuova);
        }}
        passo={passo}
        disabled={disabled}
        readOnly={readOnly}
        formInputSize={formInputSize}
        className="min-w-0 flex-[2]"
      />
    </div>
  );
});

export default CampoDataOra;
