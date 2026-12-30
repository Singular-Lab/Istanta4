import { FormField, FormInput, FormSwitch } from "@/components/Base/Form";
import { useId } from "react";
import type { CapitoloDelVolantino, SceltaCapitolo } from "../../../../lib/sitoWeb/regia/tipi";
import { LUNGHEZZE_REGIA } from "../../../../lib/sitoWeb/regia/validatori";

interface NomeCapitoloProps {
  capitolo: CapitoloDelVolantino;
  scelta: SceltaCapitolo;
  onCambia: (modifica: Partial<SceltaCapitolo>) => void;
}

/** Il nome della sezione e, se il volantino ne ha una, la scritta disegnata al suo posto. */
export function NomeCapitolo({ capitolo, scelta, onCambia }: NomeCapitoloProps) {
  const idScritta = useId();
  return (
    <>
      <FormField
        etichetta="Nome"
        aiuto={capitolo.nomeDaConfermare ? "È un nome provvisorio: scrivi quello del volantino." : `Nel volantino: ${capitolo.nome}.`}
      >
        <FormInput
          type="text"
          maxLength={LUNGHEZZE_REGIA.titolo}
          placeholder={capitolo.nome}
          value={scelta.nome ?? ""}
          onChange={({ target }) => onCambia({ nome: target.value || null })}
        />
      </FormField>
      {capitolo.testata && (
        <FormSwitch>
          <FormSwitch.Input id={idScritta} type="checkbox" checked={!scelta.senzaTestata} onChange={({ target }) => onCambia({ senzaTestata: !target.checked })} />
          <FormSwitch.Label htmlFor={idScritta}>Usa la scritta disegnata del volantino</FormSwitch.Label>
        </FormSwitch>
      )}
    </>
  );
}
