import { useProvaRegia } from "@/query/regiaWeb";
import { useEffect, useMemo, useState } from "react";
import type { AnteprimaRegia, ContenutoRegia } from "../../../../lib/sitoWeb/regia/tipi";
import { daProvare } from "./contenuto";

/** Quanto si aspetta dopo l'ultima modifica: chi scrive un testo non chiede una pagina a ogni lettera. */
const ATTESA_MS = 350;

function useDopoUnaPausa<T>(valore: T): T {
  const [fermo, setFermo] = useState(valore);
  useEffect(() => {
    const attesa = setTimeout(() => setFermo(valore), ATTESA_MS);
    return () => clearTimeout(attesa);
  }, [valore]);
  return fermo;
}

/**
 * La pagina con le modifiche di adesso, composta dal server senza salvare niente. Ogni richiesta ha la sua
 * chiave: una risposta arrivata tardi non prende il posto di quella giusta. Se la prova non riesce resta
 * l'ultima pagina buona dello stesso volantino, con il motivo.
 */
export function useProva(idKit: string, contenuto: ContenutoRegia, giorno: string, idPuntoVendita: string | null) {
  const adesso = useMemo(() => ({ ...daProvare(contenuto), giorno, idPuntoVendita }), [contenuto, giorno, idPuntoVendita]);
  const richiesta = useDopoUnaPausa(adesso);
  const { data, error, isFetching, refetch } = useProvaRegia(idKit, richiesta);

  const [ultima, setUltima] = useState<{ idKit: string; prova: AnteprimaRegia } | null>(null);
  if (data && (ultima?.prova !== data || ultima.idKit !== idKit)) setUltima({ idKit, prova: data });

  return {
    prova: data ?? (ultima?.idKit === idKit ? ultima.prova : null),
    errore: error,
    inArrivo: isFetching || richiesta !== adesso,
    riprova: () => void refetch(),
  } as const;
}

export type Prova = ReturnType<typeof useProva>;
