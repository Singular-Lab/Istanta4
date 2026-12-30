import Chip from "@/components/Base/Chip";
import { FormField, FormSelect } from "@/components/Base/Form";
import type { Ricorrenza } from "../../../../lib/sitoWeb/regia/tipi";
import { commuta, GIORNI } from "./frasi";

type Tipo = Ricorrenza["tipo"] | "";

const PARTENZA: Readonly<Record<Ricorrenza["tipo"], Ricorrenza>> = {
  settimana: { tipo: "settimana", giorni: [] },
  mese: { tipo: "mese", giorni: [] },
  anno: { tipo: "anno", dal: "12-01", al: "12-31" },
};

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const dueCifre = (numero: number) => String(numero).padStart(2, "0");
const fino = (quanti: number) => Array.from({ length: quanti }, (_, i) => i + 1);

/** Un giorno di ogni anno: MM-GG. */
function GiornoDellAnno({ etichetta, valore, onCambia }: { etichetta: string; valore: string; onCambia: (valore: string) => void }) {
  const [mese, giorno] = valore.split("-");
  return (
    <fieldset>
      <legend className="mb-2">{etichetta}</legend>
      <div className="flex gap-2">
        <FormSelect aria-label={`${etichetta}: giorno`} className="w-20" value={giorno} onChange={({ target }) => onCambia(`${mese}-${target.value}`)}>
          {fino(31).map(numero => (
            <option key={numero} value={dueCifre(numero)}>
              {numero}
            </option>
          ))}
        </FormSelect>
        <FormSelect aria-label={`${etichetta}: mese`} value={mese} onChange={({ target }) => onCambia(`${target.value}-${giorno}`)}>
          {MESI.map((nome, i) => (
            <option key={nome} value={dueCifre(i + 1)}>
              {nome}
            </option>
          ))}
        </FormSelect>
      </div>
    </fieldset>
  );
}

/** Ogni quanto si ripete: sempre, certi giorni della settimana o del mese, o un periodo di ogni anno. */
export function SceltaRicorrenza({ valore, onCambia }: { valore: Ricorrenza | null; onCambia: (ricorrenza: Ricorrenza | null) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <FormField etichetta="Si ripete">
        <FormSelect
          value={valore?.tipo ?? ""}
          onChange={({ target }) => {
            const tipo = target.value as Tipo;
            onCambia(tipo ? PARTENZA[tipo] : null);
          }}
        >
          <option value="">Tutti i giorni</option>
          <option value="settimana">In certi giorni della settimana</option>
          <option value="mese">In certi giorni del mese</option>
          <option value="anno">Nello stesso periodo di ogni anno</option>
        </FormSelect>
      </FormField>
      {valore?.tipo === "settimana" && (
        <div role="group" aria-label="Giorni della settimana" className="flex flex-wrap gap-1.5">
          {GIORNI.map((nome, i) => (
            <Chip key={nome} etichetta={nome} selezionato={valore.giorni.includes(i + 1)} onClick={() => onCambia({ ...valore, giorni: commuta(valore.giorni, i + 1) })} />
          ))}
        </div>
      )}
      {valore?.tipo === "mese" && (
        <div role="group" aria-label="Giorni del mese" className="flex flex-wrap gap-1.5">
          {fino(31).map(giorno => (
            <Chip key={giorno} etichetta={giorno} selezionato={valore.giorni.includes(giorno)} onClick={() => onCambia({ ...valore, giorni: commuta(valore.giorni, giorno) })} />
          ))}
        </div>
      )}
      {valore?.tipo === "anno" && (
        <div className="grid grid-cols-1 gap-3">
          <GiornoDellAnno etichetta="Ogni anno dal" valore={valore.dal} onCambia={dal => onCambia({ ...valore, dal })} />
          <GiornoDellAnno etichetta="Ogni anno fino al" valore={valore.al} onCambia={al => onCambia({ ...valore, al })} />
        </div>
      )}
    </div>
  );
}
