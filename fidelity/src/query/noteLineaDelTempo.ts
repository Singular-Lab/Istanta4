import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import type { PeriodoCalendario } from "../../lib/consultazione/calendarioPromo";
import { PERCORSO_API_NOTE, type ModificaNota, type NotaLineaDelTempo, type NuovaNota, type RispostaNote } from "../../lib/note/note";
import { righeDiPiuAnni } from "../../lib/pianificazione/righeDegliAnni";
import { ServerCall } from "../../lib/server_call";
import { unisciPerAnno, useUltimiDati } from "./perAnno";

/*
 * Le note sulla linea del tempo (spec note-linea-del-tempo): quelle dei giorni degli anni in vista,
 * quelle di una promozione, e la loro scrittura. Le pagine aperte degli altri utenti si aggiornano
 * con l'avviso dati:cambiato, che rilegge le query attive.
 */

const CHIAVE_NOTE = "note-linea-del-tempo";

/** Le note sui giorni del periodo; `attive` false quando la fascia delle note è nascosta. */
export const useNoteDeiGiorni = (periodo: PeriodoCalendario, attive: boolean) => useQuery(notaDeiGiorni(periodo, attive));

const notaDeiGiorni = (periodo: PeriodoCalendario, attive: boolean) => ({
  queryKey: [CHIAVE_NOTE, "giorni", periodo.dal, periodo.al],
  queryFn: () => ServerCall.get<RispostaNote>(`${PERCORSO_API_NOTE}?${new URLSearchParams({ dal: periodo.dal, al: periodo.al })}`),
  enabled: attive,
  placeholderData: keepPreviousData,
});

/** Le note dei giorni di più anni insieme, ognuna una volta. */
const unisciNote = (risultati: Array<UseQueryResult<RispostaNote, Error>>) =>
  unisciPerAnno(risultati, dati => ({ note: righeDiPiuAnni(dati.map(anno => anno.note), () => 0) }));

/** Le note sui giorni degli anni in vista della linea del tempo, chieste un anno per volta. */
export const useNoteDegliAnni = (anni: ReadonlyArray<PeriodoCalendario>, attive: boolean) =>
  useUltimiDati(useQueries({ queries: anni.map(periodo => notaDeiGiorni(periodo, attive)), combine: unisciNote }));

/** Le note di una promozione, quando il suo dettaglio è aperto. */
export const useNoteDellaPromo = (idPromo: string | null) =>
  useQuery({
    queryKey: [CHIAVE_NOTE, "promo", idPromo],
    queryFn: () => ServerCall.get<RispostaNote>(`${PERCORSO_API_NOTE}?${new URLSearchParams({ promo: idPromo! })}`),
    enabled: Boolean(idPromo),
  });

/** Scrivere, correggere ed eliminare una nota; dopo ognuna si rileggono le note. */
export function useScritturaNote() {
  const queryClient = useQueryClient();
  const rileggi = () => queryClient.invalidateQueries({ queryKey: [CHIAVE_NOTE] });
  const crea = useMutation({
    mutationFn: (nota: NuovaNota) => ServerCall.post<NotaLineaDelTempo>(PERCORSO_API_NOTE, nota),
    onSuccess: rileggi,
  });
  const modifica = useMutation({
    mutationFn: ({ id, ...corpo }: ModificaNota & { id: string }) => ServerCall.patch<NotaLineaDelTempo>(`${PERCORSO_API_NOTE}/${id}`, corpo),
    onSuccess: rileggi,
  });
  const elimina = useMutation({
    mutationFn: (id: string) => ServerCall.delete<unknown>(`${PERCORSO_API_NOTE}/${id}`),
    onSuccess: rileggi,
  });
  return { crea, modifica, elimina };
}
