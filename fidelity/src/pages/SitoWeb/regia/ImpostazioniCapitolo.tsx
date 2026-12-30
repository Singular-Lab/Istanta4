import { FormField, FormSelect, FormTextarea } from "@/components/Base/Form";
import {
  ETICHETTA_FORMA_CAPITOLO,
  FORME_CAPITOLO,
  FORME_CON_TESTO,
  type CapitoloDelVolantino,
  type FormaCapitolo,
  type SceltaCapitolo,
} from "../../../../lib/sitoWeb/regia/tipi";
import { LUNGHEZZE_REGIA } from "../../../../lib/sitoWeb/regia/validatori";
import { ChiLoVede, type Pubblico } from "./ChiLoVede";
import { SPIEGA_FORMA_CAPITOLO } from "./etichette";

/** L'aspetto di una sezione del volantino e chi la vede. Le offerte restano quelle stampate. */
export function ImpostazioniCapitolo({
  capitolo,
  scelta,
  pubblico,
  onCambia,
}: {
  capitolo: CapitoloDelVolantino;
  scelta: SceltaCapitolo;
  pubblico: Pubblico;
  onCambia: (modifica: Partial<SceltaCapitolo>) => void;
}) {
  const forma = scelta.forma ?? capitolo.forma;
  const conTesto = FORME_CON_TESTO.includes(forma);

  return (
    <>
      <FormField etichetta="Aspetto" aiuto={SPIEGA_FORMA_CAPITOLO[forma]}>
        <FormSelect value={scelta.forma ?? ""} onChange={({ target }) => onCambia({ forma: (target.value || null) as FormaCapitolo | null })}>
          <option value="">Consigliato: {ETICHETTA_FORMA_CAPITOLO[capitolo.forma]}</option>
          {FORME_CAPITOLO.map(voce => (
            <option key={voce} value={voce}>
              {ETICHETTA_FORMA_CAPITOLO[voce]}
            </option>
          ))}
        </FormSelect>
      </FormField>
      {conTesto && (
        <FormField etichetta="Testo" aiuto={scelta.testo?.trim() ? undefined : "Finché non lo scrivi, la sezione tiene l'aspetto consigliato."}>
          <FormTextarea rows={4} maxLength={LUNGHEZZE_REGIA.testoCapitolo} value={scelta.testo ?? ""} onChange={({ target }) => onCambia({ testo: target.value || null })} />
        </FormField>
      )}
      <ChiLoVede visibilita={scelta.visibilita} pubblico={pubblico} onCambia={visibilita => onCambia({ visibilita })} />
    </>
  );
}
