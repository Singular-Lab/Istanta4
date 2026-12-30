import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { useConferma } from "@/components/Base/ConfirmDialog";
import { FormSelect } from "@/components/Base/Form";
import { limita } from "../../../../lib/sitoWeb/regia/regia";
import type { CapitoloDelVolantino, OrfanoRegia, SceltaCapitolo } from "../../../../lib/sitoWeb/regia/tipi";
import { elenca, isPerTutti, testoVisibilita, type Nomi } from "./frasi";
import type { Altrove } from "./sezioni";

const nomeOrfano = ({ scelta: { nome } }: OrfanoRegia): string => nome ?? "Sezione senza nome";

/** Che cosa si perderebbe togliendola. */
function cheCosEra({ nascosto, visibilita, nome, forma, testo }: SceltaCapitolo, nomi: Nomi): string {
  if (nascosto) return "Era nascosta.";
  if (!isPerTutti(visibilita)) return `Era riservata. ${testoVisibilita(visibilita, nomi)}`;
  return testo || forma ? "Aveva un aspetto scelto da te." : `Aveva un nome scelto da te${nome ? "" : " o una posizione"}.`;
}

const nelVolantinoDi = (aree: readonly string[]) => `${aree.length === 1 ? "nel volantino" : "nei volantini"} di ${elenca(aree)}`;

interface SezioniOrfaneProps {
  orfani: readonly OrfanoRegia[];
  /** Dove una sezione c'è ancora: togliendo la sua scelta, lì cambierebbe il sito. */
  altroveDi: (idCapitolo: string) => Altrove;
  capitoli: readonly CapitoloDelVolantino[];
  nomi: Nomi;
  onRiassegna: (da: string, a: string) => void;
  onTogli: (idCapitolo: string) => void;
}

/** Le scelte fatte su sezioni che nel volantino di quest'area non ci sono: si passano a un'altra o si tolgono. */
export function SezioniOrfane({ orfani, altroveDi, capitoli, nomi, onRiassegna, onTogli }: SezioniOrfaneProps) {
  const { conferma, dialogoConferma } = useConferma();
  const voci = orfani.map(orfano => ({ orfano, nome: nomeOrfano(orfano), altrove: altroveDi(orfano.idCapitolo) }));
  const daSistemare = voci.filter(({ altrove }) => altrove.presente.length === 0);
  // Le altre stanno al loro posto in un'altra area: se ne parla solo se tolgono qualcosa anche qui
  const diAltreAree = voci.filter(({ orfano, altrove }) => orfano.blocca && altrove.presente.length > 0);
  const blocca = daSistemare.some(({ orfano }) => orfano.blocca);

  type Voce = (typeof voci)[number];

  const nonSoSe = ({ nome, altrove: { incerto } }: Voce, effetto: string) =>
    incerto.length > 0 && <p className="mt-2">{`Non so se "${nome}" c'è ancora ${nelVolantinoDi(incerto)}: se c'è, lì ${effetto}.`}</p>;

  const togli = async (voce: Voce) => {
    const { orfano, nome, altrove } = voce;
    const riservata = limita(orfano.scelta);
    const confermata =
      (!riservata && altrove.incerto.length === 0) ||
      (await conferma({
        title: riservata ? "Mostrare di nuovo le sue offerte?" : "Togliere questa scelta?",
        subtitle: null,
        description: (
          <>
            <p>
              {riservata
                ? `"${nome}" era nascosta o riservata. Togliendo la scelta, le sue offerte tornano sul sito per tutti${orfano.blocca ? "" : ", se ci sono ancora"}.`
                : `"${nome}" torna com'era in partenza.`}
            </p>
            {nonSoSe(voce, riservata ? "torna sul sito" : "torna com'era")}
          </>
        ),
        confirmLabel: riservata ? "Togli e mostra le offerte" : "Togli",
      }));
    if (confermata) onTogli(orfano.idCapitolo);
  };

  const passa = async (voce: Voce, capitolo: CapitoloDelVolantino) => {
    const { orfano, nome, altrove } = voce;
    const confermata =
      altrove.incerto.length === 0 ||
      (await conferma({
        title: `Adesso è "${capitolo.nome}"?`,
        subtitle: null,
        description: (
          <>
            <p>{`Quello che avevi scelto per "${nome}" passa a "${capitolo.nome}".`}</p>
            {nonSoSe(voce, limita(orfano.scelta) ? "torna sul sito" : "torna com'era")}
          </>
        ),
        confirmLabel: "Passa la scelta",
      }));
    if (confermata) onRiassegna(orfano.idCapitolo, capitolo.id);
  };

  if (daSistemare.length + diAltreAree.length === 0) return null;
  return (
    <div className="flex flex-col gap-3 p-4">
      {daSistemare.length > 0 && (
        <Alert variant={blocca ? "soft-warning" : "soft-info"} icona={blocca ? "TriangleAlert" : "Info"} titolo="Sezioni che non ritrovo" className="px-4 py-3 text-sm">
          <p className="text-slate-700">
            Le avevi cambiate, ma nel volantino di quest'area non ci sono: può essere stato riletto o sostituito.
            {blocca && " Erano nascoste o riservate: finché non decidi, le loro offerte qui non le vede nessuno."}
          </p>
          <ul className="mt-3 flex flex-col gap-3">
            {daSistemare.map(voce => {
              const { orfano, nome } = voce;
              return (
                <li key={orfano.idCapitolo} className="flex flex-col gap-2 border-t border-slate-200 pt-3">
                  <p className="text-slate-700">
                    <span className="font-medium text-slate-800">{nome}.</span> {cheCosEra(orfano.scelta, nomi)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <FormSelect
                      aria-label={`${nome}: quale sezione è adesso`}
                      formSelectSize="sm"
                      className="w-44"
                      value=""
                      onChange={({ target }) => {
                        const capitolo = capitoli.find(({ id }) => id === target.value);
                        if (capitolo) void passa(voce, capitolo);
                      }}
                    >
                      <option value="">Adesso è...</option>
                      {capitoli.map(({ id, nome: altro }) => (
                        <option key={id} value={id}>
                          {altro}
                        </option>
                      ))}
                    </FormSelect>
                    <Button type="button" variant="outline-secondary" size="sm" aria-label={`Togli: ${nome}`} onClick={() => void togli(voce)}>
                      Non c'è più, togli
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Alert>
      )}
      {diAltreAree.length > 0 && (
        <Alert variant="soft-info" icona="Info" titolo="Sezioni di altre aree" className="px-4 py-3 text-sm">
          <p className="text-slate-700">Lì sono nascoste o riservate, e anche qui le loro offerte restano fuori. Per cambiarle, passa a quell'area.</p>
          <ul className="mt-2 flex flex-col gap-1">
            {diAltreAree.map(({ orfano, nome, altrove }) => (
              <li key={orfano.idCapitolo} className="text-slate-700">
                <span className="font-medium text-slate-800">{nome}.</span> C'è solo {nelVolantinoDi(altrove.presente)}.
              </li>
            ))}
          </ul>
        </Alert>
      )}
      {dialogoConferma}
    </div>
  );
}
