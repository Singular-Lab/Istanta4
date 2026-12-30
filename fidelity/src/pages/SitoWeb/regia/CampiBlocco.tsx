import { FormField, FormInput, FormSelect, FormTextarea } from "@/components/Base/Form";
import { percorsoFoto } from "../../../../lib/sitoWeb/percorsi";
import { ORDINI_OFFERTE, type Blocco, type BloccoImmagine, type BloccoOfferte, type OrdineOfferte } from "../../../../lib/sitoWeb/regia/tipi";
import { LUNGHEZZE_REGIA, QUANTITA_MASSIMA_OFFERTE } from "../../../../lib/sitoWeb/regia/validatori";
import { CaricaImmagine } from "../pagina/CaricaImmagine";
import { CampiRegola } from "./CampiRegola";
import { ETICHETTA_ORDINE, SPIEGA_BLOCCO } from "./etichette";

/** I campi propri di ogni tipo di blocco. */
export function CampiBlocco({ blocco, reparti, onCambia }: { blocco: Blocco; reparti: readonly string[]; onCambia: (blocco: Blocco) => void }) {
  switch (blocco.tipo) {
    case "offerte":
      return <CampiOfferte blocco={blocco} reparti={reparti} onCambia={onCambia} />;
    case "testo":
      return (
        <FormField etichetta="Testo" obbligatorio>
          <FormTextarea rows={5} maxLength={LUNGHEZZE_REGIA.testo} value={blocco.testo} onChange={({ target }) => onCambia({ ...blocco, testo: target.value })} />
        </FormField>
      );
    case "immagine":
      return <CampiImmagine blocco={blocco} onCambia={onCambia} />;
    case "buono":
      return (
        <>
          <FormField etichetta="Valore" obbligatorio aiuto={'Grande, come "10 €" o "20%".'}>
            <FormInput type="text" maxLength={LUNGHEZZE_REGIA.valore} value={blocco.valore} onChange={({ target }) => onCambia({ ...blocco, valore: target.value })} />
          </FormField>
          <FormField etichetta="Testo">
            <FormTextarea rows={3} maxLength={LUNGHEZZE_REGIA.testoCapitolo} value={blocco.testo} onChange={({ target }) => onCambia({ ...blocco, testo: target.value })} />
          </FormField>
          <FormField etichetta="Condizione" aiuto="Per esempio: con una spesa di almeno 60 €.">
            <FormInput type="text" maxLength={LUNGHEZZE_REGIA.condizione} value={blocco.condizione} onChange={({ target }) => onCambia({ ...blocco, condizione: target.value })} />
          </FormField>
        </>
      );
    default:
      return <p className="text-sm text-slate-600">{SPIEGA_BLOCCO[blocco.tipo]}</p>;
  }
}

function CampiOfferte({ blocco, reparti, onCambia }: { blocco: BloccoOfferte; reparti: readonly string[]; onCambia: (blocco: Blocco) => void }) {
  return (
    <>
      <CampiRegola regola={blocco.regola} reparti={reparti} onCambia={regola => onCambia({ ...blocco, regola })} />
      <div className="grid grid-cols-2 gap-3">
        <FormField etichetta="Ordine">
          <FormSelect value={blocco.ordine} onChange={({ target }) => onCambia({ ...blocco, ordine: target.value as OrdineOfferte })}>
            {ORDINI_OFFERTE.map(voce => (
              <option key={voce} value={voce}>
                {ETICHETTA_ORDINE[voce]}
              </option>
            ))}
          </FormSelect>
        </FormField>
        <FormField etichetta="Quante, al massimo">
          {/* Un campo svuotato per riscriverlo vale NaN: non è valido, e non diventa uno zero da cancellare */}
          <FormInput
            type="number"
            min={1}
            max={QUANTITA_MASSIMA_OFFERTE}
            value={Number.isNaN(blocco.quantita) ? "" : blocco.quantita}
            onChange={({ target }) => onCambia({ ...blocco, quantita: target.valueAsNumber })}
          />
        </FormField>
      </div>
    </>
  );
}

function CampiImmagine({ blocco, onCambia }: { blocco: BloccoImmagine; onCambia: (blocco: Blocco) => void }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <img src={percorsoFoto(blocco.immagine.guid, 320)} alt="" className="h-20 w-28 rounded-control border border-slate-200 bg-slate-50 object-contain" />
        <CaricaImmagine etichetta="Cambia immagine" icona="ImageUp" onCaricata={(immagine, proporzione) => onCambia({ ...blocco, immagine, proporzione })} />
      </div>
      <FormField etichetta="Descrizione" obbligatorio aiuto="La sente chi non può vedere l'immagine.">
        <FormInput type="text" maxLength={LUNGHEZZE_REGIA.descrizione} value={blocco.descrizione} onChange={({ target }) => onCambia({ ...blocco, descrizione: target.value })} />
      </FormField>
      <FormField etichetta="Collegamento" aiuto="La pagina da aprire toccando l'immagine. Può restare vuoto.">
        <FormInput
          type="url"
          inputMode="url"
          placeholder="https://"
          maxLength={LUNGHEZZE_REGIA.collegamento}
          value={blocco.collegamento ?? ""}
          onChange={({ target }) => onCambia({ ...blocco, collegamento: target.value.trim() || null })}
        />
      </FormField>
    </>
  );
}
