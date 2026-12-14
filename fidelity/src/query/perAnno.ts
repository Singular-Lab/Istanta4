import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";

/*
 * Le pagine con la linea del tempo (Calendario promo, Pianificazione promo) chiedono i dati un anno
 * per volta, uno o due anni insieme: ogni anno ha la sua query, così tornare su un anno già visto non
 * ricarica, e il server resta entro il limite di un anno per richiesta. Qui i risultati delle query
 * di più anni diventano uno solo, come quello di useQuery.
 */

/** I risultati delle query di più anni, come se fossero una sola. */
export interface RisultatoPerAnno<T> {
  /** I dati degli anni già arrivati, uniti; undefined finché non ne è arrivato nessuno. */
  data: T | undefined;
  error: Error | null;
  /** Nessun anno ancora arrivato. */
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  /** Un anno sta ancora arrivando, o ne mostra un altro al suo posto: le righe stanno per cambiare. */
  isPlaceholderData: boolean;
  refetch: () => Promise<unknown>;
}

/** Unisce i risultati delle query di più anni con `unisci`, che riceve i dati di quelli arrivati. */
export function unisciPerAnno<D, T>(risultati: ReadonlyArray<UseQueryResult<D, Error>>, unisci: (dati: D[]) => T): RisultatoPerAnno<T> {
  const arrivati = risultati.flatMap(risultato => (risultato.data === undefined ? [] : [risultato.data]));
  const isError = risultati.some(risultato => risultato.isError);
  return {
    data: arrivati.length > 0 ? unisci(arrivati) : undefined,
    error: risultati.find(risultato => risultato.error)?.error ?? null,
    isPending: arrivati.length === 0 && !isError,
    isError,
    isFetching: risultati.some(risultato => risultato.isFetching),
    isPlaceholderData: risultati.some(risultato => risultato.isPlaceholderData || risultato.data === undefined),
    refetch: () => Promise.all(risultati.map(risultato => risultato.refetch())),
  };
}

/**
 * Tiene i dati dell'ultimo giro finché non arriva almeno un anno di quelli nuovi. Con useQueries un
 * anno mai chiesto ha una query nuova, senza dati di prima da mostrare: dopo un salto (Oggi, il
 * navigatore) la pagina resterebbe senza righe; così mostra quelle di prima, attenuate, come useQuery
 * con keepPreviousData.
 */
export function useUltimiDati<T>(risultato: RisultatoPerAnno<T>): RisultatoPerAnno<T> {
  const [ultimi, setUltimi] = useState(risultato.data);
  if (risultato.data !== undefined && risultato.data !== ultimi) setUltimi(risultato.data);
  const data = risultato.data ?? ultimi;
  return { ...risultato, data, isPending: data === undefined && !risultato.isError };
}
