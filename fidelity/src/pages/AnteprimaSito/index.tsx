import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Skeleton from "@/components/Base/Skeleton";
import withSessionCheck from "@/components/SessionChecker";
import { useAnteprimaKit } from "@/query/kitWeb";
import { PaginaSito } from "@/sito/PaginaSito";
import { useMemo } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
// I caratteri del sito: fuori dall'app li carica il suo foglio di stile
import "@/pages/WebpliantLayout/fontJost.css";

/** Un kit come si vedrebbe sul sito delle offerte, a schermo intero, anche se non è pubblicato. */
function AnteprimaSito() {
  const { idKit } = useParams();
  const { data, isError, error, refetch } = useAnteprimaKit(idKit);
  // Si ridisegna solo con dati nuovi: dentro ci sono centinaia di schede
  const sito = useMemo(() => data && <PaginaSito dati={data} />, [data]);

  const navigate = useNavigate();
  const { key } = useLocation();
  // La prima voce del router ha la chiave "default": in una scheda nuova non c'è una pagina a cui tornare
  const tornaIndietro = () => (key === "default" ? navigate("/") : navigate(-1));

  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex-1">
        {sito ??
          (isError ? (
            <div className="p-5">
              <PageError titolo="Impossibile caricare l'anteprima" motivo={error.message} onRiprova={() => void refetch()} />
            </div>
          ) : (
            <div role="status" aria-label="Caricamento dell'anteprima" className="flex flex-col gap-6 p-5">
              <Skeleton className="h-64" />
              <Skeleton className="h-96" />
            </div>
          ))}
      </div>
      <div className="sticky bottom-0 z-30 flex items-center justify-between gap-4 border-t border-slate-200 bg-white px-4 py-1.5 text-sm">
        <p>Anteprima con i dati di adesso: i clienti vedono quelli che hai messo sul sito.</p>
        <Button type="button" variant="outline-secondary" size="sm" className="flex-none" onClick={tornaIndietro}>
          <Lucide icon="ArrowLeft" aria-hidden="true" className="mr-1.5 h-4 w-4" />
          Torna indietro
        </Button>
      </div>
    </div>
  );
}

export default withSessionCheck(AnteprimaSito);
