import Button from "@/components/Base/Button";
import { Dialog } from "@/components/Base/Headless";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import { TestoVuoto } from "@/components/EmptyState";
import { useIndirizziSito } from "@/query/sitoWeb";
import { useState } from "react";
import { indirizzoAssoluto, percorsoIndirizzo } from "../../../lib/sitoWeb/percorsi";
import type { ImpostazioniSito, IndirizzoWeb } from "../../../lib/sitoWeb/tipi";
import { CambiaIndirizzo } from "./CambiaIndirizzo";
import { nomeIndirizzo } from "./nomeIndirizzo";
import QrIndirizzo from "./QrIndirizzo";
import { RigaIndirizzo, type ConQr } from "./RigaIndirizzo";
import { SezioneNegozi } from "./SezioneNegozi";

/** Gli indirizzi stabili del sito, di ogni insegna e area e di ogni punto vendita, con i QR da stampare. */
export function SchedaIndirizzi({ impostazioni, puoModificare }: { impostazioni: ImpostazioniSito; puoModificare: boolean }) {
  const indirizzi = useIndirizziSito();
  const [conQr, setConQr] = useState<ConQr | null>(null);
  const [daCambiare, setDaCambiare] = useState<IndirizzoWeb | null>(null);
  const spento = impostazioni.fase === "spento";

  const elenco = () => {
    if (spento) return <TestoVuoto>Gli indirizzi nascono quando salvi la data di avvio, uno per ogni insegna e area.</TestoVuoto>;
    if (indirizzi.isPending) return <Skeleton className="h-32" />;
    if (indirizzi.isError) return <PageError compatta titolo="Indirizzi non caricati" motivo={indirizzi.error.message} onRiprova={() => indirizzi.refetch()} />;
    if (indirizzi.data.indirizzi.length === 0) return <TestoVuoto>Non ci sono insegne e aree attive: si aggiungono in Aree e Canali.</TestoVuoto>;
    return (
      <ul className="divide-y divide-slate-100">
        {indirizzi.data.indirizzi.map(indirizzo => {
          const nome = nomeIndirizzo(indirizzo);
          const percorso = percorsoIndirizzo(indirizzo.percorso);
          return (
            <RigaIndirizzo
              key={indirizzo.id}
              nome={nome}
              dettaglio={indirizzoAssoluto(impostazioni.urlPubblico, percorso) ?? percorso}
              url={indirizzo.url}
              onQr={setConQr}
            >
              {puoModificare && (
                <Button type="button" variant="outline-secondary" size="sm" aria-label={`Cambia l'indirizzo di ${nome}`} onClick={() => setDaCambiare(indirizzo)}>
                  <Lucide icon="Pencil" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                  Cambia
                </Button>
              )}
            </RigaIndirizzo>
          );
        })}
      </ul>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <Sezione icona="Globe" titolo="Insegne e aree" descrizione="Ogni insegna e area ha un indirizzo che resta lo stesso: mostra sempre il volantino in corso.">
        {elenco()}
      </Sezione>
      {!spento && <SezioneNegozi onQr={setConQr} />}
      {conQr && (
        <Dialog open onClose={() => setConQr(null)} centered>
          <Dialog.Panel>
            <Dialog.Title onChiudi={() => setConQr(null)}>QR di {conQr.nome}</Dialog.Title>
            <div className="p-5">
              <QrIndirizzo url={conQr.url} nome={conQr.nome} />
            </div>
          </Dialog.Panel>
        </Dialog>
      )}
      {daCambiare && <CambiaIndirizzo indirizzo={daCambiare} onChiudi={() => setDaCambiare(null)} />}
    </div>
  );
}
