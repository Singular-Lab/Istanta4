import Alert from "@/components/Base/Alert";
import Pagina from "@/components/Base/Pagina";
import Spinner from "@/components/Base/Spinner";
import withSessionCheck from "@/components/SessionChecker";
import { useParams } from "react-router-dom";
import CostruttoreChiamata from "./CostruttoreChiamata";
import { useCatalogo } from "./hooks";

function CostruttorePage() {
  const { dato: codice = "" } = useParams();
  const { data: catalogo, isLoading } = useCatalogo();
  const dato = catalogo?.dati.find((d) => d.codice === codice);
  const indietro = { to: "/gestione-api/query", etichetta: "Dati API" };

  if (isLoading) {
    return (
      <Pagina titolo="Dato" indietro={indietro}>
        <div className="flex justify-center py-16">
          <Spinner size="lg" mostraEtichetta etichetta="Caricamento del dato..." />
        </div>
      </Pagina>
    );
  }
  if (!dato) {
    return (
      <Pagina titolo="Dato non trovato" indietro={indietro}>
        <Alert variant="soft-warning" icona="TriangleAlert" titolo="Questo dato non è nel catalogo">
          Torna all&apos;elenco e scegline uno.
        </Alert>
      </Pagina>
    );
  }
  return (
    <Pagina titolo={dato.titolo} descrizione={dato.descrizione} indietro={indietro}>
      <CostruttoreChiamata key={dato.codice} dato={dato} dati={catalogo?.dati ?? []} funzioni={catalogo?.funzioni ?? []} />
    </Pagina>
  );
}

export default withSessionCheck(CostruttorePage);
