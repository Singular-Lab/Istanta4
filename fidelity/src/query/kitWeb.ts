import { useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { INTERVALLO_QUERY_PESANTI_MS } from "@/realtime/aggiornamentoDati";
import { conImmaginiDelServer } from "@/utils/indirizziServer";
import { ServerCall } from "../../lib/server_call";
import { apiEdizioni } from "../../lib/sitoWeb/percorsi";
import type {
  ConfrontoKit,
  DatiPagina,
  EsitoKit,
  KitDaAggiornare,
  RichiestaAggiornamento,
  RichiestaAggiornamentoKit,
  StatoSitoKit,
} from "../../lib/sitoWeb/tipi";

/*
 * Un kit volantino sul sito delle offerte (rotte in lib/sitoWeb/percorsi.ts): stato, confronto,
 * anteprima e aggiornamento. La gestione del sito sta in sitoWeb.ts e la regia in regiaWeb.ts, con la
 * stessa radice delle chiavi.
 *
 * - Quello che dipende dai kit si rilegge a ogni apertura (staleTime 0): pubblicare, correggere o
 *   riesportare lo cambia da altre pagine, e l'avviso in tempo reale della propria scheda si ignora.
 * - Le risposte con le immagini delle anteprime passano da conImmaginiDelServer.
 * - Il motivo di un rifiuto (409, 422) è in `error.message`: `userMessage` è un testo generico.
 */

const CHIAVE_SITO = "sitoWeb";
export const chiaveSito = (...parti: Array<string | null | undefined>): QueryKey => [CHIAVE_SITO, ...parti];

/**
 * Rilegge tutto quello che riguarda il sito: sono dati legati fra loro (un volantino tolto cambia stato
 * del kit, elenco, indirizzi e anteprime). Serve anche dopo le scritture di altre pagine sullo stesso
 * kit, come la pubblicazione.
 */
export const rileggiSito = (queryClient: QueryClient): Promise<void> => queryClient.invalidateQueries({ queryKey: chiaveSito() });

/** Il server ha rifiutato perché i dati non sono più quelli mostrati. */
const superata = (errore: Error): boolean => [409, 422].includes((errore as { httpStatus?: number }).httpStatus ?? 0);

/**
 * Una scrittura sul sito: finisce quando le pagine aperte hanno riletto i dati, anche dopo un rifiuto
 * per dati superati. `chiave` è la lettura che ha la stessa forma della risposta: la riceve subito, così
 * la versione nuova c'è anche se la rilettura non riesce.
 */
export function useScritturaSito<V, R>(scrivi: (variabili: V) => Promise<R>, chiave?: QueryKey) {
  const queryClient = useQueryClient();
  return useMutation<R, Error, V>({
    mutationFn: scrivi,
    onSettled: async (risposta, errore) => {
      if (errore && !superata(errore)) return;
      if (!errore && chiave) queryClient.setQueryData(chiave, risposta);
      await rileggiSito(queryClient);
    },
  });
}

/** Senza id non si legge niente. */
type IdDaLeggere = string | null | undefined;

export const useStatoSitoKit = (idKit: IdDaLeggere) =>
  useQuery({
    queryKey: chiaveSito("stato", idKit),
    queryFn: () => ServerCall.get<StatoSitoKit>(apiEdizioni.stato(idKit!)),
    enabled: !!idKit,
    staleTime: 0,
  });

/** Confronto e anteprima rileggono tutte le offerte di un kit: con gli avvisi degli altri, non troppo spesso. */
const PESANTE = { staleTime: 0, meta: { realtimeMinMs: INTERVALLO_QUERY_PESANTI_MS } };

/** Il confronto fra il sito e i dati di oggi: `idKit` null finché non lo si apre. */
export const useConfrontoKit = (idKit: IdDaLeggere) =>
  useQuery({
    queryKey: chiaveSito("confronto", idKit),
    queryFn: () => ServerCall.get<ConfrontoKit>(apiEdizioni.confronto(idKit!)),
    enabled: !!idKit,
    ...PESANTE,
  });

/** La pagina del sito con i dati di oggi del kit, anche non pubblicato. */
export const useAnteprimaKit = (idKit: IdDaLeggere) =>
  useQuery({
    queryKey: chiaveSito("anteprima", "kit", idKit),
    queryFn: () => ServerCall.get<DatiPagina>(apiEdizioni.anteprima(idKit!)).then(conImmaginiDelServer),
    enabled: !!idKit,
    ...PESANTE,
  });

/** "Metti online" e "Aggiorna il sito", con l'impronta del confronto mostrato. */
export const useAggiornaSito = () =>
  useScritturaSito(({ idKit, impronta }: KitDaAggiornare) =>
    ServerCall.post<EsitoKit>(apiEdizioni.aggiorna(idKit), { impronta } satisfies RichiestaAggiornamento)
  );

/** Più kit insieme: la richiesta riesce sempre, com'è andata lo dice l'esito di ognuno. */
export const useAggiornaSitoPiuKit = () =>
  useScritturaSito((kit: KitDaAggiornare[]) =>
    ServerCall.post<EsitoKit[]>(apiEdizioni.aggiornaKit, { kit } satisfies RichiestaAggiornamentoKit)
  );
