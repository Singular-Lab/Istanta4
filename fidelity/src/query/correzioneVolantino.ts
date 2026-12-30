import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PERCORSO_CARICAMENTI_PDF,
  percorsoAnteprimaLettura,
  percorsoBox,
  percorsoCaricamento,
  percorsoCampiReferenza,
  percorsoCompletaCaricamento,
  percorsoEliminazioneBox,
  percorsoGeometriaBox,
  percorsoRigaPuntoVendita,
  percorsoRipristinoPdf,
  percorsoSostituzionePdf,
  percorsoVolantinoDaCorreggere,
  type EsitoEliminazione,
  type LetturaBox,
  type ModificaCampi,
  type NuovaRigaPuntoVendita,
  type NuovoBox,
  type NuovoCaricamentoPdf,
  type PdfDaCorreggere,
  type ReferenzaDaCorreggere,
  type RichiestaAnteprimaLettura,
  type RichiestaCampi,
  type RichiestaGeometria,
  type RichiestaRigaPuntoVendita,
  type RichiestaSostituzionePdf,
  type RigaPuntoVenditaDaCorreggere,
  type StatoCaricamentoPdf,
  type VolantinoDaCorreggere,
} from "../../lib/correzioneVolantino/tipi";
import { ServerCall } from "../../lib/server_call";
import { rileggiSito } from "./kitWeb";

/*
 * Query della correzione del volantino (spec correzione-volantino, contratto in
 * lib/correzioneVolantino/tipi.ts). Ogni scrittura riuscita fa rileggere il volantino e i suoi
 * insight; anche una scrittura rifiutata con 409 (dati cambiati nel frattempo: una nuova
 * sincronizzazione o un'altra correzione), perché la pagina mostri i dati veri prima di riprovare.
 */

export const CHIAVE_CORREZIONE_VOLANTINO = "correzioneVolantino";
export const chiaveVolantinoDaCorreggere = (idKit: string) => [CHIAVE_CORREZIONE_VOLANTINO, idKit] as const;

/** Il volantino con box, righe dei punti vendita e PDF. Senza meta: ogni avviso di cambio dati lo rilegge. */
export const useVolantinoDaCorreggere = (idKit: string) =>
  useQuery({
    queryKey: chiaveVolantinoDaCorreggere(idKit),
    queryFn: () => ServerCall.get<VolantinoDaCorreggere>(percorsoVolantinoDaCorreggere(idKit)),
    enabled: !!idKit,
  });

/** La scrittura è stata rifiutata perché i dati sono cambiati nel frattempo. */
export const eConflitto = (errore: unknown): boolean => (errore as { httpStatus?: unknown } | null)?.httpStatus === 409;

function useScrittura<V, R>(idKit: string, scrivi: (variabili: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation<R, Error, V>({
    mutationFn: scrivi,
    onSettled: async (_risposta, errore) => {
      if (errore && !eConflitto(errore)) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: chiaveVolantinoDaCorreggere(idKit) }),
        // Gli insight del volantino leggono gli stessi dati
        queryClient.invalidateQueries({ queryKey: ["flyerInsights", idKit] }),
        // Il sito delle offerte resta con i dati di prima: l'avviso compare qui
        rileggiSito(queryClient),
      ]);
    },
  });
}

export const useSalvaCampi = (idKit: string) =>
  useScrittura(idKit, ({ idRiga, ...richiesta }: RichiestaCampi & { idRiga: string }) =>
    ServerCall.patch<ReferenzaDaCorreggere>(percorsoCampiReferenza(idKit, idRiga), richiesta)
  );

export const useSalvaGeometria = (idKit: string) =>
  useScrittura(idKit, ({ idRiga, ...richiesta }: RichiestaGeometria & { idRiga: string }) =>
    ServerCall.put<ReferenzaDaCorreggere[]>(percorsoGeometriaBox(idKit, idRiga), richiesta)
  );

export const useNuovoBox = (idKit: string) =>
  useScrittura(idKit, (nuovo: NuovoBox) => ServerCall.post<ReferenzaDaCorreggere>(percorsoBox(idKit), nuovo));

/**
 * Elimina il box della riga con tutte le sue righe, o con soloRiga la sola referenza della riga: è
 * un'eliminazione vera, da questa pagina non si annulla. La versione è quella della riga passata.
 */
export const useEliminaBox = (idKit: string) =>
  useScrittura(idKit, ({ idRiga, versione, soloRiga = false }: { idRiga: string; versione: string; soloRiga?: boolean }) =>
    ServerCall.delete<EsitoEliminazione>(percorsoEliminazioneBox(idKit, idRiga, versione, soloRiga))
  );

export const useSalvaRigaPuntoVendita = (idKit: string) =>
  useScrittura(idKit, ({ idRiga, ...richiesta }: RichiestaRigaPuntoVendita & { idRiga: string }) =>
    ServerCall.patch<RigaPuntoVenditaDaCorreggere>(percorsoRigaPuntoVendita(idKit, idRiga), richiesta)
  );

export const useEliminaRigaPuntoVendita = (idKit: string) =>
  useScrittura(idKit, (idRiga: string) => ServerCall.delete<EsitoEliminazione>(percorsoRigaPuntoVendita(idKit, idRiga)));

export const useNuovaRigaPuntoVendita = (idKit: string) =>
  useScrittura(idKit, (nuova: NuovaRigaPuntoVendita) => ServerCall.post<RigaPuntoVenditaDaCorreggere>(percorsoRigaPuntoVendita(idKit), nuova));

/** Rimette il PDF che c'era prima dell'ultima sostituzione fatta da questa pagina (pdfPrecedente). */
export const useRipristinaPdf = (idKit: string) =>
  useScrittura<void, PdfDaCorreggere>(idKit, () => ServerCall.post<PdfDaCorreggere>(percorsoRipristinoPdf(idKit), {}));

export const useSostituisciPdf = (idKit: string) =>
  useScrittura(idKit, (idCaricamento: string) =>
    ServerCall.post<PdfDaCorreggere>(percorsoSostituzionePdf(idKit), { idCaricamento } satisfies RichiestaSostituzionePdf)
  );

/**
 * Come Fidelity leggerebbe la riga con le modifiche date (vuote: com'è salvata), con le fonti di ogni
 * valore. Non si rilegge con gli avvisi in tempo reale: dipende solo dalla riga e dalle modifiche.
 */
export const useAnteprimaLettura = (idKit: string, idRiga: string | null, versione: string | null, modifiche: ModificaCampi | null) =>
  useQuery({
    queryKey: ["correzioneVolantinoAnteprima", idKit, idRiga, versione, modifiche],
    queryFn: () =>
      ServerCall.post<LetturaBox>(percorsoAnteprimaLettura(idKit, idRiga as string), { modifiche: modifiche ?? {} } satisfies RichiestaAnteprimaLettura),
    enabled: !!idKit && !!idRiga && modifiche !== null,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    retry: false,
    meta: { realtime: false },
  });

/* ---------- Caricamento del PDF a parti ---------- */

/** L'ultimo caricamento dell'utente per il kit, o null. */
export const leggiUltimoCaricamento = (idKit: string): Promise<StatoCaricamentoPdf | null> =>
  ServerCall.get<StatoCaricamentoPdf | null>(`${PERCORSO_CARICAMENTI_PDF}?${new URLSearchParams({ idKit })}`);

/** Un caricamento nuovo, o quello dello stesso file da riprendere. */
export const avviaCaricamento = (nuovo: NuovoCaricamentoPdf): Promise<StatoCaricamentoPdf> =>
  ServerCall.post<StatoCaricamentoPdf>(PERCORSO_CARICAMENTI_PDF, nuovo);

export const leggiCaricamento = (id: string): Promise<StatoCaricamentoPdf> => ServerCall.get<StatoCaricamentoPdf>(percorsoCaricamento(id));

/** Tutte le parti sono arrivate: il server ricompone il file e lo manda a Olimpo (fase invio). */
export const completaCaricamento = (id: string): Promise<StatoCaricamentoPdf> =>
  ServerCall.post<StatoCaricamentoPdf>(percorsoCompletaCaricamento(id), {});

export const annullaCaricamento = (id: string): Promise<StatoCaricamentoPdf> => ServerCall.delete<StatoCaricamentoPdf>(percorsoCaricamento(id));
