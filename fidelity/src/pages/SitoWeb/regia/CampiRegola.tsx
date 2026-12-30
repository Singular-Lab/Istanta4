import { FormField, FormInput, FormSelect } from "@/components/Base/Form";
import type { ChangeEvent } from "react";
import { MECCANICHE_REGOLA, type MeccanicaRegola, type RegolaOfferte } from "../../../../lib/sitoWeb/regia/tipi";
import { ETICHETTA_MECCANICA } from "./etichette";

const numero = ({ target }: ChangeEvent<HTMLInputElement>): number | null => (Number.isNaN(target.valueAsNumber) ? null : target.valueAsNumber);

/** Quali offerte: le condizioni valgono insieme, un campo vuoto non conta. */
export function CampiRegola({ regola, reparti, onCambia }: { regola: RegolaOfferte; reparti: readonly string[]; onCambia: (regola: RegolaOfferte) => void }) {
  const cambia = (campi: Partial<RegolaOfferte>) => onCambia({ ...regola, ...campi });
  // Il reparto scelto resta fra le voci anche se questo volantino non ce l'ha
  const voci = regola.reparto && !reparti.includes(regola.reparto) ? [regola.reparto, ...reparti] : reparti;

  return (
    <div className="grid grid-cols-2 gap-3">
      <FormField etichetta="Reparto">
        <FormSelect value={regola.reparto ?? ""} onChange={({ target }) => cambia({ reparto: target.value || null })}>
          <option value="">Tutti</option>
          {voci.map(voce => (
            <option key={voce} value={voce}>
              {voce}
            </option>
          ))}
        </FormSelect>
      </FormField>
      <FormField etichetta="Tipo di offerta">
        <FormSelect value={regola.meccanica ?? ""} onChange={({ target }) => cambia({ meccanica: (target.value || null) as MeccanicaRegola | null })}>
          <option value="">Tutti</option>
          {MECCANICHE_REGOLA.map(meccanica => (
            <option key={meccanica} value={meccanica}>
              {ETICHETTA_MECCANICA[meccanica]}
            </option>
          ))}
        </FormSelect>
      </FormField>
      <FormField etichetta="Sconto minimo (%)">
        <FormInput type="number" min={1} max={100} value={regola.scontoMinimo ?? ""} onChange={evento => cambia({ scontoMinimo: numero(evento) })} />
      </FormField>
      <FormField etichetta="Prezzo massimo (€)">
        <FormInput type="number" min={0} step="0.01" value={regola.prezzoMassimo ?? ""} onChange={evento => cambia({ prezzoMassimo: numero(evento) })} />
      </FormField>
    </div>
  );
}
