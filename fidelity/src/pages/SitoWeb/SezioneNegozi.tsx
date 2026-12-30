import CampoRicerca from "@/components/Base/CampoRicerca";
import PageError from "@/components/Base/PageError";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import { TestoVuoto } from "@/components/EmptyState";
import { useNegoziSito } from "@/query/sitoWeb";
import { useDeferredValue, useMemo, useState } from "react";
import { cercaNegozi } from "./negozi";
import { RigaIndirizzo, type ConQr } from "./RigaIndirizzo";

/** Quanti se ne vedono insieme: una GDO ne ha centinaia, e chi ne cerca uno scrive il nome. */
const IN_VISTA = 20;

/** I punti vendita con il loro indirizzo sul sito, da cercare per nome, via, insegna o area. */
export function SezioneNegozi({ onQr }: { onQr: (conQr: ConQr) => void }) {
  const { data: negozi, error, refetch } = useNegoziSito();
  const [cercato, setCercato] = useState("");
  const testo = useDeferredValue(cercato);
  const trovati = useMemo(() => cercaNegozi(negozi ?? [], testo), [negozi, testo]);

  const elenco = () => {
    if (!negozi) {
      if (error) return <PageError compatta titolo="Punti vendita non caricati" motivo={error.message} onRiprova={() => void refetch()} />;
      return <Skeleton className="h-32" />;
    }
    if (negozi.length === 0) return <TestoVuoto>Non ci sono punti vendita nelle insegne e nelle aree del sito.</TestoVuoto>;
    return (
      <div className="flex flex-col gap-4">
        <CampoRicerca etichetta="Cerca un punto vendita" placeholder="Nome, via, insegna o area" className="sm:w-80" value={cercato} onChange={setCercato} />
        {trovati.length === 0 ? (
          <TestoVuoto>Nessun punto vendita con queste parole.</TestoVuoto>
        ) : (
          <ul aria-label="Punti vendita" className="divide-y divide-slate-100">
            {trovati.slice(0, IN_VISTA).map(({ id, nome, indirizzo, insegna, area, url }) => (
              <RigaIndirizzo key={id} nome={nome} dettaglio={[indirizzo, insegna.nome, area.nome].filter(Boolean).join(", ")} url={url} onQr={onQr} />
            ))}
          </ul>
        )}
        {trovati.length > IN_VISTA && (
          <p className="text-sm text-slate-500">Altri {trovati.length - IN_VISTA}: scrivi il nome o la via per trovare quello che cerchi.</p>
        )}
      </div>
    );
  };

  return (
    <Sezione
      icona="Store"
      titolo="Punti vendita"
      descrizione="L'indirizzo di un punto vendita apre il sito già con le sue offerte: metti il suo QR in negozio."
    >
      {elenco()}
    </Sezione>
  );
}
