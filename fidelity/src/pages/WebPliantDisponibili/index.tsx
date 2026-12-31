import { useState } from 'react';
import { Link } from "react-router-dom";

// Base Components
import Button from "@/components/Base/Button";
import ElencoDati from "@/components/Base/ElencoDati";
import { Dialog } from "@/components/Base/Headless";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Pagina from "@/components/Base/Pagina";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import EmptyState from "@/components/EmptyState";
import PermissionGate from "@/components/PermissionGate";

// Utilities and Types
import withSessionCheck from "@/components/SessionChecker";
import { useIndirizziSito } from "@/query/sitoWeb";
import { indirizzoSulServer } from "@/utils/indirizziServer";
import { PERMESSI } from '../../../lib/accessi/catalogo';
import { nomeDelVolantino, paginaSitoWeb, percorsoIndirizzo, testoPeriodo } from "../../../lib/sitoWeb/percorsi";
import type { IndirizzoWeb } from "../../../lib/sitoWeb/tipi";
import QrIndirizzo from "../SitoWeb/QrIndirizzo";

const nomeIndirizzo = ({ insegna, area }: IndirizzoWeb) => `${insegna.nome}, ${area.nome}`;

/** Il volantino che l'indirizzo mostra oggi, con il periodo se il suo nome non lo dice già. */
function testoVolantino({ volantino }: IndirizzoWeb): string {
  if (!volantino) return "Nessuna offerta valida oggi";
  const { nome, dal, al } = volantino;
  return nome === nomeDelVolantino(null, dal, al) ? nome : `${nome}, ${testoPeriodo(dal, al)}`;
}

/** Gli indirizzi del nuovo sito: uno per insegna e area, sempre lo stesso quando cambia il volantino. */
function IndirizziDelSito({ indirizzi }: { indirizzi: IndirizzoWeb[] }) {
  // Aperto e contenuto sono separati: mentre la finestra si chiude il QR non sparisce
  const [aperto, setAperto] = useState(false);
  const [scelto, setScelto] = useState<IndirizzoWeb | null>(null);

  if (!indirizzi.length) {
    return (
      <EmptyState
        compatta
        icon="Globe"
        title="Nessun indirizzo"
        description="Gli indirizzi del sito nascono dalle combinazioni di canale e area attive."
      />
    );
  }

  return (
    <>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {indirizzi.map((indirizzo) => (
          <li key={indirizzo.id} className="flex flex-col gap-4 rounded-card border border-slate-200 bg-white p-4">
            <h2 className="title-card">{nomeIndirizzo(indirizzo)}</h2>
            <ElencoDati
              voci={[
                { etichetta: "Oggi", valore: testoVolantino(indirizzo) },
                {
                  etichetta: "Indirizzo",
                  valore: (
                    <a
                      href={indirizzo.url ?? indirizzoSulServer(percorsoIndirizzo(indirizzo.percorso))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline [overflow-wrap:anywhere]"
                    >
                      {indirizzo.url ?? percorsoIndirizzo(indirizzo.percorso)}
                    </a>
                  ),
                },
              ]}
            />
            <Button
              type="button"
              variant="outline-secondary"
              size="sm"
              className="mt-auto self-start"
              aria-label={`Mostra il QR di ${nomeIndirizzo(indirizzo)}`}
              onClick={() => {
                setScelto(indirizzo);
                setAperto(true);
              }}
            >
              <Lucide icon="QrCode" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              Mostra il QR
            </Button>
          </li>
        ))}
      </ul>

      <Dialog centered open={aperto} onClose={() => setAperto(false)}>
        <Dialog.Panel>
          <Dialog.Title onChiudi={() => setAperto(false)}>QR di {scelto && nomeIndirizzo(scelto)}</Dialog.Title>
          <div className="p-5">{scelto && <QrIndirizzo url={scelto.url} nome={nomeIndirizzo(scelto)} />}</div>
        </Dialog.Panel>
      </Dialog>
    </>
  );
}

/** Finché il sito non è in linea i suoi indirizzi non mostrano offerte: qui non si elencano. */
function SitoNonInLinea() {
  return (
    <EmptyState
      compatta
      icon="Globe"
      title="Il sito delle offerte non è in linea"
      description="Gli indirizzi e i QR da stampare compaiono qui quando il sito web è in linea."
      azione={
        <PermissionGate permission={PERMESSI.WEBPLIANT.CURA_SITO}>
          <Button as={Link} to={paginaSitoWeb("impostazioni")} variant="outline-primary" size="sm">
            Apri le impostazioni del sito web
          </Button>
        </PermissionGate>
      }
    />
  );
}

function Main() {
  const sito = useIndirizziSito();

  const contenuto = () => {
    if (sito.isPending) return <Skeleton className="h-32" />;
    if (sito.isError) {
      return <PageError compatta titolo="Indirizzi non caricati" motivo={sito.error.message} onRiprova={() => sito.refetch()} />;
    }
    return sito.data.fase === "in-linea" ? <IndirizziDelSito indirizzi={sito.data.indirizzi} /> : <SitoNonInLinea />;
  };

  return (
    <Pagina
      titolo="Webpliant disponibili"
      descrizione="Gli indirizzi del sito delle offerte, uno per insegna e area: restano gli stessi quando cambia il volantino."
    >
      <Sezione aria-label="Indirizzi del sito">{contenuto()}</Sezione>
    </Pagina>
  );
}

export default withSessionCheck(Main);
