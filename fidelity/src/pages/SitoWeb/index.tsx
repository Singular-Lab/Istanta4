import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { Tab } from "@/components/Base/Headless";
import PageError from "@/components/Base/PageError";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import { testoPermessoMancante } from "@/components/PermissionGate";
import withSessionCheck from "@/components/SessionChecker";
import { usePermission } from "@/context/PermissionContext";
import { MEDIA_SOTTO_COMPUTER, useMedia } from "@/hooks/useMedia";
import useParametriUrl from "@/hooks/useParametriUrl";
import { useImpostazioniSito } from "@/query/sitoWeb";
import { lazy, Suspense, useState } from "react";
import { PERMESSI } from "../../../lib/accessi/catalogo";
import { SCHEDE_SITO_WEB, type SchedaSitoWeb } from "../../../lib/sitoWeb/percorsi";
import type { ImpostazioniSito } from "../../../lib/sitoWeb/tipi";
import { Ambiente, Colonna } from "./ambiente/Ambiente";
import { BarraAmbiente } from "./ambiente/BarraAmbiente";
import { SchedeAmbiente } from "./ambiente/SchedeAmbiente";
import { AvvisoSenzaCliente, requisitiAvvio, SchedaImpostazioni, VoceFatta } from "./SchedaImpostazioni";
import { SchedaIndirizzi } from "./SchedaIndirizzi";
import { SchedaVolantini } from "./SchedaVolantini";
import { useUscitaConModifiche } from "./useUscitaConModifiche";

// Mostrano la pagina del sito: i suoi componenti si caricano solo aprendole
const SchedaRegia = lazy(() => import("./SchedaRegia").then((modulo) => ({ default: modulo.SchedaRegia })));
const SchedaInsegna = lazy(() => import("./SchedaInsegna").then((modulo) => ({ default: modulo.SchedaInsegna })));

/** Le schede di chi cura il sito; le altre le legge anche chi cambia le impostazioni generali. */
const SCHEDE_DI_CURA: readonly SchedaSitoWeb[] = ["regia", "volantini"];

/** La gestione del sito web delle offerte, un ambiente di lavoro a sé. ?scheda= apre una scheda, anche da un'altra pagina. */
function SitoWeb() {
  const curaSito = usePermission(PERMESSI.WEBPLIANT.CURA_SITO);
  const { data, isPending, error, refetch } = useImpostazioniSito();

  return (
    <Ambiente>
      {/* Una rilettura che non riesce non toglie da sotto le mani quello che si sta scrivendo */}
      {data ? (
        <Schede impostazioni={data} schede={SCHEDE_SITO_WEB.filter((scheda) => curaSito || !SCHEDE_DI_CURA.includes(scheda))} />
      ) : (
        <>
          <BarraAmbiente />
          <main className="min-h-0 flex-1 overflow-y-auto">
            <Colonna>
              {isPending ? (
                <div role="status">
                  <span className="sr-only">Caricamento del sito web...</span>
                  <Skeleton className="h-96 rounded-card" />
                </div>
              ) : (
                <PageError titolo="Sito web non caricato" motivo={error?.message ?? ""} onRiprova={() => refetch()} />
              )}
            </Colonna>
          </main>
        </>
      )}
    </Ambiente>
  );
}

function Schede({ impostazioni, schede }: { impostazioni: ImpostazioniSito; schede: SchedaSitoWeb[] }) {
  const puoModificare = usePermission(PERMESSI.IMPOSTAZIONI.MODIFICA_GENERALI);
  const schermoStretto = useMedia(MEDIA_SOTTO_COMPUTER);
  const [parametri, aggiornaParametri] = useParametriUrl();
  const [modifiche, setModifiche] = useState(false);
  const indice = Math.max(0, schede.findIndex((scheda) => scheda === parametri.get("scheda")));
  const vaiA = (scheda: SchedaSitoWeb) => aggiornaParametri({ scheda, ritocchi: null });
  const { conCliente, fase } = impostazioni;
  const attivazione = () => <PrimaAttivazione impostazioni={impostazioni} puoModificare={puoModificare} vaiA={vaiA} />;

  const contenuto: Record<SchedaSitoWeb, () => React.ReactNode> = {
    // La pagina si prepara anche prima di avere una data di avvio; sul sito invece non c'è ancora niente da gestire
    regia: () => (conCliente ? <SchedaRegia fase={fase} /> : attivazione()),
    volantini: () => (fase === "spento" ? attivazione() : <SchedaVolantini impostazioni={impostazioni} onModifiche={setModifiche} />),
    insegna: () => <SchedaInsegna impostazioni={impostazioni} puoModificare={puoModificare} onModifiche={setModifiche} />,
    indirizzi: () => <SchedaIndirizzi impostazioni={impostazioni} puoModificare={puoModificare} />,
    impostazioni: () => <SchedaImpostazioni impostazioni={impostazioni} puoModificare={puoModificare} onModifiche={setModifiche} />,
  };
  // La Regia riempie lo spazio; gli avvisi al suo posto (nessun cliente, serve un computer) si leggono come le altre schede
  const isPiena = (scheda: SchedaSitoWeb) => scheda === "regia" && conCliente && !schermoStretto;

  return (
    <>
      <Tab.Group selectedIndex={indice} onChange={(scelta) => vaiA(schede[scelta])} className="flex min-h-0 flex-1 flex-col">
        <BarraAmbiente impostazioni={impostazioni}>
          <SchedeAmbiente schede={schede} />
        </BarraAmbiente>
        <main className="min-h-0 flex-1">
          <Tab.Panels className="h-full">
            {schede.map((scheda) => (
              <Tab.Panel key={scheda} className="h-full overflow-y-auto">
                {isPiena(scheda) ? (
                  <Suspense fallback={<Skeleton className="h-full" />}>{contenuto[scheda]()}</Suspense>
                ) : (
                  <Colonna>
                    {!puoModificare && !SCHEDE_DI_CURA.includes(scheda) && (
                      <Alert variant="soft-info" icona="Info">
                        Qui puoi solo leggere. {testoPermessoMancante(PERMESSI.IMPOSTAZIONI.MODIFICA_GENERALI)} per cambiare qualcosa.
                      </Alert>
                    )}
                    <Suspense fallback={<Skeleton className="h-96 rounded-card" />}>{contenuto[scheda]()}</Suspense>
                  </Colonna>
                )}
              </Tab.Panel>
            ))}
          </Tab.Panels>
        </main>
      </Tab.Group>
      {/* Solo quando serve: il router ammette un blocco alla volta, e la scheda Regia ha il suo */}
      {modifiche && <UscitaConModifiche />}
    </>
  );
}

/** Cambiando scheda, pagina o volantino. Un componente a parte per montare il blocco solo quando serve. */
const UscitaConModifiche = () => useUscitaConModifiche(true, (da, a) => da.search !== a.search);

/** A sito spento: cosa fare per accenderlo, al posto di elenchi vuoti. */
function PrimaAttivazione({
  impostazioni,
  puoModificare,
  vaiA,
}: {
  impostazioni: ImpostazioniSito;
  puoModificare: boolean;
  vaiA: (scheda: SchedaSitoWeb) => void;
}) {
  if (!impostazioni.conCliente) return <AvvisoSenzaCliente />;

  return (
    <Sezione icona="Globe" titolo="Attiva il sito delle offerte" descrizione="Ogni insegna e area avrà un indirizzo con le offerte del volantino in corso, da mettere in un QR.">
      <div className="flex flex-col gap-5">
        <div>
          <h3 className="title-card mb-2">1. Completa le impostazioni</h3>
          <ul className="space-y-1.5">
            {requisitiAvvio(impostazioni).map(({ nome, fatto }) => (
              <VoceFatta key={nome} fatto={fatto}>
                {nome}
              </VoceFatta>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="title-card mb-1">2. Metti logo, firma e colori dell'insegna</h3>
          <p className="text-sm text-slate-600">Il resto viene dal volantino: titolo, fondo e sezioni cambiano a ogni promozione. Puoi già prepararlo nella Regia.</p>
        </div>
        <div>
          <h3 className="title-card mb-1">3. Scegli la data di avvio</h3>
          <p className="text-sm text-slate-600">Prima di quel giorno metti sul sito i volantini già pubblicati, dalla scheda Volantini. Quelli che pubblichi dopo ci vanno da soli.</p>
        </div>
        {puoModificare ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="primary" onClick={() => vaiA("impostazioni")}>
              Vai alle impostazioni
            </Button>
            <Button type="button" variant="outline-secondary" onClick={() => vaiA("insegna")}>
              Vai all'insegna
            </Button>
          </div>
        ) : (
          <p className="text-sm text-slate-600">{testoPermessoMancante(PERMESSI.IMPOSTAZIONI.MODIFICA_GENERALI)} per attivarlo.</p>
        )}
      </div>
    </Sezione>
  );
}

export default withSessionCheck(SitoWeb);
