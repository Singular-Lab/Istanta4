import Button from "@/components/Base/Button";
import { FormInput } from "@/components/Base/Form";
import Lucide from "@/components/Base/Lucide";
import { useId, useState } from "react";
import { problemaDelRiquadro } from "../../../lib/correzioneVolantino/geometria";
import type { RiquadroPagina } from "../../../lib/correzioneVolantino/tipi";
import { daPercentuale, inPercentuale, type LatoRiquadro } from "./editorRiquadro";

const CAMPI: ReadonlyArray<{ lato: LatoRiquadro; etichetta: string }> = [
  { lato: "x", etichetta: "Da sinistra" },
  { lato: "y", etichetta: "Dall'alto" },
  { lato: "w", etichetta: "Larghezza" },
  { lato: "h", etichetta: "Altezza" },
];

/**
 * Un valore del riquadro in percentuale della pagina: mentre lo si scrive resta il testo scritto,
 * con Invio o uscendo dal campo diventa la posizione del box.
 */
function CampoPercentuale({
  etichetta,
  valore,
  solaLettura,
  onCambia,
}: {
  etichetta: string;
  valore: number;
  solaLettura: boolean;
  onCambia: (valore: number) => void;
}) {
  const id = useId();
  const [testo, setTesto] = useState<string | null>(null);
  const conferma = () => {
    if (testo === null) return;
    const numero = daPercentuale(testo);
    setTesto(null);
    if (numero !== null && numero !== valore) onCambia(numero);
  };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-slate-500">
        {etichetta}
      </label>
      <div className="flex items-center gap-1">
        <FormInput
          id={id}
          formInputSize="sm"
          inputMode="decimal"
          className="tabular-nums"
          value={testo ?? inPercentuale(valore)}
          readOnly={solaLettura}
          aria-invalid={testo !== null && daPercentuale(testo) === null}
          onFocus={() => {
            if (!solaLettura) setTesto(inPercentuale(valore));
          }}
          onChange={evento => setTesto(evento.target.value)}
          onBlur={conferma}
          onKeyDown={evento => {
            if (evento.key === "Enter") {
              evento.preventDefault();
              conferma();
            }
          }}
        />
        <span aria-hidden="true" className="text-xs text-slate-500">
          %
        </span>
      </div>
    </div>
  );
}

interface PosizioneBoxProps {
  riquadro: RiquadroPagina;
  /** La posizione mostrata non è quella salvata. */
  modificata: boolean;
  salvataggio: boolean;
  /** Volantino non pubblicato: la posizione si vede soltanto. */
  solaLettura?: boolean;
  onCambia: (riquadro: RiquadroPagina) => void;
  onSalva: () => void;
  onAnnulla: () => void;
}

/**
 * La posizione del box scelto: in percentuale della pagina, da sinistra e dall'alto, con larghezza e
 * altezza. Si cambia anche col puntatore e con le frecce sulla pagina, che la tengono dentro la
 * pagina; i valori scritti a mano che la portano fuori (per esempio 90% da sinistra e 20% di
 * larghezza) non si salvano. Si salva solo con "Salva posizione".
 */
export function PosizioneBox({ riquadro, modificata, salvataggio, solaLettura = false, onCambia, onSalva, onAnnulla }: PosizioneBoxProps) {
  const problema = problemaDelRiquadro(riquadro);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
        {CAMPI.map(({ lato, etichetta }) => (
          <CampoPercentuale
            key={lato}
            etichetta={etichetta}
            valore={riquadro[lato]}
            solaLettura={solaLettura}
            onCambia={valore => onCambia({ ...riquadro, [lato]: valore })}
          />
        ))}
      </div>
      {!solaLettura && (
        <p className="text-xs text-slate-500">Trascina il box o le sue maniglie sulla pagina; con il box scelto le frecce lo spostano, con Maiusc di più.</p>
      )}
      {problema && (
        <p role="alert" className="text-xs text-danger">
          {problema}
          {!modificata && !solaLettura && ". Il box arriva così dai dati del volantino: riportalo dentro la pagina per salvarlo."}
        </p>
      )}
      {!solaLettura && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="outline-secondary" disabled={!modificata || salvataggio} onClick={onAnnulla}>
            Annulla
          </Button>
          <Button size="sm" variant="primary" disabled={!modificata || Boolean(problema) || salvataggio} loading={salvataggio} onClick={onSalva}>
            <Lucide icon="Save" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
            Salva posizione
          </Button>
        </div>
      )}
    </div>
  );
}
