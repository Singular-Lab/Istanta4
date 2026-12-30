import Button from "@/components/Base/Button";
import Chip from "@/components/Base/Chip";
import { CampoData } from "@/components/Base/Data";
import { RigaEspandibile, useEspandibile } from "@/components/Base/Espandibile";
import { FormErrore, FormField, FormSwitch } from "@/components/Base/Form";
import { useId } from "react";
import { VISIBILE_A_TUTTI, type NegozioWeb, type RegolaOfferte, type Visibilita } from "../../../../lib/sitoWeb/regia/tipi";
import { problemaVisibilita } from "../../../../lib/sitoWeb/regia/validatori";
import { CampiRegola } from "./CampiRegola";
import { commuta, isPerTutti, testoVisibilita, type Voce } from "./frasi";
import { SceltaNegozi } from "./SceltaNegozi";
import { SceltaRicorrenza } from "./SceltaRicorrenza";

/** Quello che si può scegliere: dipende dalla promozione, o da tutte per un blocco che vale sempre. */
export interface Pubblico {
  /** Vuoto: la promozione è già di un'insegna sola. */
  insegne: readonly Voce[];
  aree: readonly Voce[];
  negozi: readonly NegozioWeb[];
  reparti: readonly string[];
}

const QUALUNQUE_OFFERTA: RegolaOfferte = { reparto: null, meccanica: null, scontoMinimo: null, prezzoMassimo: null };

function SceltaVoci({ titolo, voci, scelte, onCambia }: { titolo: string; voci: readonly Voce[]; scelte: readonly string[]; onCambia: (scelte: string[]) => void }) {
  const sparite = scelte.filter(id => !voci.some(voce => voce.id === id));
  // Con una voce sola non c'è niente da scegliere, a meno che sia già stato fatto
  if (voci.length < 2 && scelte.length === 0) return null;
  return (
    <fieldset>
      <legend className="mb-2">{titolo}</legend>
      <div className="flex flex-wrap gap-1.5">
        {voci.map(({ id, nome }) => (
          <Chip key={id} etichetta={nome} selezionato={scelte.includes(id)} onClick={() => onCambia(commuta(scelte, id))} />
        ))}
        {sparite.map(id => (
          <Chip key={id} etichetta="Non c'è più" onRimuovi={() => onCambia(commuta(scelte, id))} />
        ))}
      </div>
    </fieldset>
  );
}

/** Chi vede una sezione e quando. Chiuso, dice la scelta con una frase; aperto, la cambia. */
export function ChiLoVede({ visibilita, pubblico, onCambia }: { visibilita: Visibilita; pubblico: Pubblico; onCambia: (visibilita: Visibilita) => void }) {
  const { aperto, setAperto, idContenuto } = useEspandibile();
  const idOfferte = useId();
  const { insegne, aree, negozi, reparti } = pubblico;
  const cambia = (campi: Partial<Visibilita>) => onCambia({ ...visibilita, ...campi });
  const problema = problemaVisibilita(visibilita);

  return (
    <div className="rounded-control border border-slate-200 bg-white">
      <RigaEspandibile aperto={aperto} onCambia={setAperto} controlla={idContenuto} freccia="fine" className="rounded-control px-3 py-2.5">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-slate-800">Chi lo vede</span>
          <span className="block text-sm text-slate-600">{testoVisibilita(visibilita, { insegne, aree, negozi })}</span>
        </span>
      </RigaEspandibile>
      {problema && !aperto && <FormErrore className="px-3 pb-2.5">Da completare: {problema}</FormErrore>}
      {aperto && (
        <div id={idContenuto} className="flex flex-col gap-5 border-t border-slate-200 p-3">
          <SceltaVoci titolo="Solo in queste insegne" voci={insegne} scelte={visibilita.insegne} onCambia={scelte => cambia({ insegne: scelte })} />
          <SceltaVoci titolo="Solo in queste aree" voci={aree} scelte={visibilita.aree} onCambia={scelte => cambia({ aree: scelte })} />
          <SceltaNegozi negozi={negozi} scelti={visibilita.puntiVendita} onCambia={puntiVendita => cambia({ puntiVendita })} />
          <div className="grid grid-cols-2 gap-3">
            <FormField etichetta="Dal">
              <CampoData value={visibilita.dal} onChange={giorno => cambia({ dal: giorno || null })} />
            </FormField>
            <FormField etichetta="Fino al">
              <CampoData value={visibilita.al} onChange={giorno => cambia({ al: giorno || null })} />
            </FormField>
          </div>
          <SceltaRicorrenza valore={visibilita.ricorrenza} onCambia={ricorrenza => cambia({ ricorrenza })} />
          <div className="flex flex-col gap-3">
            <FormSwitch>
              <FormSwitch.Input
                id={idOfferte}
                type="checkbox"
                checked={visibilita.seOfferte !== null}
                onChange={({ target }) => cambia({ seOfferte: target.checked ? QUALUNQUE_OFFERTA : null })}
              />
              <FormSwitch.Label htmlFor={idOfferte}>Solo se quel giorno c'è almeno un'offerta</FormSwitch.Label>
            </FormSwitch>
            {visibilita.seOfferte && <CampiRegola regola={visibilita.seOfferte} reparti={reparti} onCambia={seOfferte => cambia({ seOfferte })} />}
          </div>
          <FormErrore role="alert">{problema && `Da completare: ${problema}`}</FormErrore>
          {!isPerTutti(visibilita) && (
            <Button type="button" variant="outline-secondary" size="sm" className="self-start" onClick={() => onCambia(VISIBILE_A_TUTTI)}>
              Fallo vedere a tutti
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
