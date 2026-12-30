import { FormErrore, FormField, FormInput, FormSelect } from "@/components/Base/Form";
import Segmenti from "@/components/Base/Segmenti";
import { POSIZIONI_BLOCCO, type PosizioneBlocco } from "../../../../lib/sitoWeb/regia/tipi";
import { LUNGHEZZE_REGIA } from "../../../../lib/sitoWeb/regia/validatori";
import { CampiBlocco } from "./CampiBlocco";
import { ChiLoVede, type Pubblico } from "./ChiLoVede";
import type { BloccoTrovato } from "./contenuto";
import { ETICHETTA_POSIZIONE } from "./etichette";

type Dove = "questa" | "tutte";

/** Un blocco della GDO: i suoi campi, in quali promozioni sta e chi lo vede. */
export function ImpostazioniBlocco({
  trovato,
  problema,
  pubblico,
  pubblicoDiTutte,
  onCambia,
}: {
  trovato: BloccoTrovato;
  problema: string | null;
  pubblico: Pubblico;
  /** Per un blocco che sta in ogni promozione: tutte le insegne e le aree. */
  pubblicoDiTutte: Pubblico;
  onCambia: (trovato: BloccoTrovato) => void;
}) {
  const { blocco, posizione } = trovato;
  const perTutte = posizione !== null;

  return (
    <>
      <FormField etichetta="Titolo" aiuto="Si legge sopra la sezione. Può restare vuoto.">
        <FormInput
          type="text"
          maxLength={LUNGHEZZE_REGIA.titolo}
          value={blocco.titolo}
          onChange={({ target }) => onCambia({ posizione, blocco: { ...blocco, titolo: target.value } })}
        />
      </FormField>
      <CampiBlocco blocco={blocco} reparti={pubblico.reparti} onCambia={cambiato => onCambia({ posizione, blocco: cambiato })} />
      <FormErrore>{problema && `Da completare: ${problema}`}</FormErrore>
      <div className="flex flex-col gap-2">
        <p>In quali promozioni</p>
        <Segmenti<Dove>
          etichetta="In quali promozioni"
          className="w-fit"
          valore={perTutte ? "tutte" : "questa"}
          onChange={dove =>
            onCambia(
              dove === "tutte"
                ? { blocco, posizione: "fine" }
                : // Una promozione è già di un'insegna sola: un limite per insegna qui non si vedrebbe
                  { blocco: { ...blocco, visibilita: { ...blocco.visibilita, insegne: [] } }, posizione: null }
            )
          }
          opzioni={[
            { valore: "questa", etichetta: "Solo questa" },
            { valore: "tutte", etichetta: "Tutte" },
          ]}
        />
        {perTutte && <p className="text-sm text-slate-600">Sta in ogni promozione, di tutte le insegne: quello che cambi qui cambia ovunque quando pubblichi.</p>}
      </div>
      {perTutte && (
        <FormField etichetta="Dove, nelle altre promozioni" aiuto="In questa resta dove l'hai messo.">
          <FormSelect value={posizione} onChange={({ target }) => onCambia({ blocco, posizione: target.value as PosizioneBlocco })}>
            {POSIZIONI_BLOCCO.map(voce => (
              <option key={voce} value={voce}>
                {ETICHETTA_POSIZIONE[voce]}
              </option>
            ))}
          </FormSelect>
        </FormField>
      )}
      <ChiLoVede
        visibilita={blocco.visibilita}
        pubblico={perTutte ? pubblicoDiTutte : pubblico}
        onCambia={visibilita => onCambia({ posizione, blocco: { ...blocco, visibilita } })}
      />
    </>
  );
}
