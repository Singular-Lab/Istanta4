import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import PageError from "@/components/Base/PageError";
import Skeleton from "@/components/Base/Skeleton";
import Spinner from "@/components/Base/Spinner";
import { PaginaSito } from "@/sito/PaginaSito";
import { useDeferredValue, useMemo } from "react";
import { RiquadroAnteprima, type Larghezza } from "../pagina/RiquadroAnteprima";
import type { Prova } from "./useProva";

interface AnteprimaProps {
  prova: Prova;
  larghezza: Larghezza;
  /** La sezione da portare in vista. */
  sezione: { id: string } | null;
}

/** La pagina com'è con le scelte di adesso, resa con i componenti del sito: prende tutto il posto che c'è. */
export function Anteprima({ prova: { prova, errore, inArrivo, riprova }, larghezza, sezione }: AnteprimaProps) {
  // Un volantino ha centinaia di offerte: mentre si lavora nel pannello la pagina disegnata può arrivare dopo
  const pagina = useDeferredValue(prova?.pagina);
  const sito = useMemo(() => pagina && <PaginaSito dati={pagina} />, [pagina]);

  return (
    <section aria-label="Anteprima del sito" className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {errore && sito && (
        <Alert variant="soft-warning" icona="TriangleAlert" titolo="Anteprima non aggiornata" className="m-3 px-4 py-3 text-sm">
          <p className="text-slate-700">Quella qui sotto è l'ultima riuscita. {errore.message}</p>
          <Button type="button" variant="outline-secondary" size="sm" className="mt-2" onClick={riprova}>
            Riprova
          </Button>
        </Alert>
      )}
      {sito ? (
        <RiquadroAnteprima larghezza={larghezza} sezione={sezione} className="h-auto min-h-0 flex-1 rounded-none border-0">
          {sito}
        </RiquadroAnteprima>
      ) : errore ? (
        <PageError compatta titolo="Impossibile mostrare l'anteprima" motivo={errore.message} onRiprova={riprova} className="m-4" />
      ) : (
        <div role="status" aria-label="Caricamento dell'anteprima" className="flex-1 p-4">
          <Skeleton className="h-full" />
        </div>
      )}
      {inArrivo && sito && (
        // Sopra la pagina, che non si sposta mentre arriva quella nuova
        <div className="absolute bottom-4 left-4 rounded-full bg-white p-2 shadow-overlay">
          <Spinner size="sm" decorativo />
        </div>
      )}
    </section>
  );
}
