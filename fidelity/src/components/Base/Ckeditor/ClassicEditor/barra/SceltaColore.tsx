import { useState } from "react";
import { twMerge } from "@/utils/twMerge";
import Button from "../../../Button";
import { FormInput } from "../../../Form";
import type { NomeIcona } from "../../../IconButton";
import { ANELLO_FOCUS } from "../../../focus";
import PannelloBarra from "./PannelloBarra";
import { COLORI_PRONTI, ESADECIMALE } from "./colori";

interface SceltaColoreProps {
  icona: NomeIcona;
  etichetta: string;
  /** Testo del comando che toglie il colore. */
  nessuno: string;
  colore: string;
  disabled?: boolean;
  onScelta: (colore: string | null) => void;
}

function Contenuto({ etichetta, nessuno, colore, onScelta, chiudi }: SceltaColoreProps & { chiudi: () => void }) {
  const [personale, setPersonale] = useState(colore);
  const valido = ESADECIMALE.test(personale);
  const scegli = (nuovo: string | null) => {
    chiudi();
    onScelta(nuovo);
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-8 gap-1.5">
        {COLORI_PRONTI.map(({ nome, valore }) => (
          <button
            key={valore}
            type="button"
            aria-label={nome}
            title={nome}
            aria-pressed={colore.toLowerCase() === valore}
            onClick={() => scegli(valore)}
            className={twMerge(
              "h-6 w-6 rounded border border-slate-300 aria-pressed:ring-2 aria-pressed:ring-primary",
              ANELLO_FOCUS
            )}
            style={{ backgroundColor: valore }}
          />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <FormInput
          type="color"
          aria-label={`${etichetta}, altro colore`}
          value={valido ? personale : "#000000"}
          onChange={(evento) => setPersonale(evento.target.value)}
        />
        <FormInput
          type="text"
          formInputSize="sm"
          aria-label={`${etichetta}, codice`}
          placeholder="#000000"
          value={personale}
          aria-invalid={personale !== "" && !valido}
          onChange={(evento) => setPersonale(evento.target.value.trim())}
        />
        <Button size="sm" variant="primary" disabled={!valido} onClick={() => scegli(personale)}>
          Applica
        </Button>
      </div>
      <Button size="sm" variant="outline-secondary" className="w-full" onClick={() => scegli(null)}>
        {nessuno}
      </Button>
    </div>
  );
}

/** Riquadro per il colore del testo o dell'evidenziatore. */
export default function SceltaColore(props: SceltaColoreProps) {
  return (
    <PannelloBarra icona={props.icona} etichetta={props.etichetta} disabled={props.disabled} segno={props.colore || "transparent"}>
      {(chiudi) => <Contenuto {...props} chiudi={chiudi} />}
    </PannelloBarra>
  );
}
