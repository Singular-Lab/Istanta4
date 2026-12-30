import Button from "@/components/Base/Button";
import CampoRicerca from "@/components/Base/CampoRicerca";
import Chip from "@/components/Base/Chip";
import { TestoVuoto } from "@/components/EmptyState";
import { useDeferredValue, useMemo, useState } from "react";
import type { NegozioWeb } from "../../../../lib/sitoWeb/regia/tipi";
import { cercaNegozi } from "../negozi";

/** Di più non si guardano: si scrive qualche lettera in più. */
const RISULTATI = 6;

/** I punti vendita scelti e la ricerca per aggiungerne altri. */
export function SceltaNegozi({ negozi, scelti, onCambia }: { negozi: readonly NegozioWeb[]; scelti: readonly string[]; onCambia: (scelti: string[]) => void }) {
  const [cercato, setCercato] = useState("");
  const testo = useDeferredValue(cercato);
  const trovati = useMemo(
    () => (testo.trim() ? cercaNegozi(negozi, testo).filter(({ id }) => !scelti.includes(id)) : []),
    [negozi, testo, scelti]
  );

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2">Punti vendita</legend>
      {scelti.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {scelti.map(id => (
            <Chip
              key={id}
              etichetta={negozi.find(negozio => negozio.id === id)?.nome ?? "Non c'è più"}
              onRimuovi={() => onCambia(scelti.filter(altro => altro !== id))}
            />
          ))}
        </div>
      )}
      <CampoRicerca etichetta="Cerca un punto vendita" placeholder="Nome, via o città" className="sm:w-full" value={cercato} onChange={setCercato} />
      {testo.trim() !== "" && trovati.length === 0 && <TestoVuoto misura="xs">Nessun punto vendita da aggiungere con questo nome.</TestoVuoto>}
      {trovati.length > 0 && (
        <ul aria-label="Punti vendita trovati" className="divide-y divide-slate-100 rounded-control border border-slate-200 bg-white">
          {trovati.slice(0, RISULTATI).map(({ id, nome, indirizzo, area }) => (
            <li key={id} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-800">{nome}</span>
                <span className="block truncate text-xs text-slate-500">{[indirizzo, area.nome].filter(Boolean).join(", ")}</span>
              </span>
              <Button type="button" variant="outline-secondary" size="sm" aria-label={`Aggiungi ${nome}`} onClick={() => onCambia([...scelti, id])}>
                Aggiungi
              </Button>
            </li>
          ))}
        </ul>
      )}
      {trovati.length > RISULTATI && <p className="text-xs text-slate-500">Altri {trovati.length - RISULTATI}: scrivi qualche lettera in più.</p>}
    </fieldset>
  );
}
