import { useMutation, useQuery } from "@tanstack/react-query";
import { INTERVALLO_QUERY_PESANTI_MS } from "@/realtime/aggiornamentoDati";
import { conImmaginiDelServer } from "@/utils/indirizziServer";
import { ServerCall } from "../../lib/server_call";
import { apiSito, CAMPO_IMMAGINE } from "../../lib/sitoWeb/percorsi";
import type { NegozioWeb } from "../../lib/sitoWeb/regia/tipi";
import type {
  ImmagineCaricata,
  ImpostazioniDaSalvare,
  ImpostazioniSito,
  IndirizziSito,
  ModificaRitocchi,
  ModificaVolantino,
  PercorsoDaSalvare,
  RitocchiVolantino,
  StileDaSalvare,
  VolantinoInElenco,
} from "../../lib/sitoWeb/tipi";
import { chiaveSito, useScritturaSito } from "./kitWeb";

/*
 * La gestione del sito delle offerte (rotte in lib/sitoWeb/percorsi.ts). Letture, scritture ed errori
 * seguono le regole scritte in kitWeb.ts.
 *
 * Impostazioni e insegna hanno una `versione` sola, che cambia a ogni salvataggio di una delle due e dei
 * contenuti di tutte le promozioni nella regia. Quella in cache si aggiorna da sola con le modifiche degli
 * altri: chi ha una bozza locale la manda solo dopo averle viste (`cambiatiDaAltri` di useBozza), o le
 * sovrascriverebbe.
 */

const IMPOSTAZIONI = chiaveSito("impostazioni");
const INDIRIZZI = chiaveSito("indirizzi");
const ritocchi = (idKit: string | null) => chiaveSito("ritocchi", idKit);

/* ---------- Impostazioni e insegna ---------- */

export const useImpostazioniSito = () =>
  useQuery({ queryKey: IMPOSTAZIONI, queryFn: () => ServerCall.get<ImpostazioniSito>(apiSito.impostazioni) });

export const useSalvaImpostazioniSito = () =>
  useScritturaSito((dati: ImpostazioniDaSalvare) => ServerCall.put<ImpostazioniSito>(apiSito.impostazioni, dati), IMPOSTAZIONI);

export const useSalvaStileSito = () =>
  useScritturaSito((dati: StileDaSalvare) => ServerCall.put<ImpostazioniSito>(apiSito.stile, dati), IMPOSTAZIONI);

/** Carica il logo, la firma o un'immagine della regia: conta solo quando si salva chi la usa. */
export const useCaricaImmagineSito = () =>
  useMutation({
    mutationFn: (file: File) => {
      const dati = new FormData();
      dati.append(CAMPO_IMMAGINE, file);
      return ServerCall.post<ImmagineCaricata>(apiSito.immagini, dati, true);
    },
  });

/* ---------- Indirizzi ---------- */

/** Gli indirizzi principali e il volantino che mostrano oggi. */
export const useIndirizziSito = () =>
  useQuery({ queryKey: INDIRIZZI, queryFn: () => ServerCall.get<IndirizziSito>(apiSito.indirizzi), staleTime: 0 });

export const useSalvaPercorso = () =>
  useScritturaSito(
    ({ idIndirizzo, percorso }: PercorsoDaSalvare & { idIndirizzo: string }) =>
      ServerCall.put<IndirizziSito>(apiSito.indirizzo(idIndirizzo), { percorso } satisfies PercorsoDaSalvare),
    INDIRIZZI
  );

/** Tutti i punti vendita, per il loro QR e per "Chi lo vede". `attiva` false: finché nessuno li cerca non si leggono. */
export const useNegoziSito = (attiva = true) =>
  useQuery({
    queryKey: chiaveSito("negozi"),
    queryFn: () => ServerCall.get<NegozioWeb[]>(apiSito.negozi),
    enabled: attiva,
    meta: { realtimeMinMs: INTERVALLO_QUERY_PESANTI_MS },
  });

/* ---------- Volantini e ritocchi ---------- */

export const useVolantiniSito = () =>
  useQuery({ queryKey: chiaveSito("volantini"), queryFn: () => ServerCall.get<VolantinoInElenco[]>(apiSito.volantini), staleTime: 0 });

/** Togliere, rimettere, dare un nome o mettere in evidenza un volantino. */
export const useModificaVolantino = () =>
  useScritturaSito(({ idKit, ...modifica }: ModificaVolantino & { idKit: string }) =>
    ServerCall.patch<VolantinoInElenco>(apiSito.volantino(idKit), modifica)
  );

/** `idKit` null finché non si aprono i ritocchi di un volantino. */
export const useRitocchi = (idKit: string | null) =>
  useQuery({
    queryKey: ritocchi(idKit),
    queryFn: () => ServerCall.get<RitocchiVolantino>(apiSito.ritocchi(idKit!)).then(conImmaginiDelServer),
    enabled: !!idKit,
    staleTime: 0,
  });

export const useSalvaRitocchi = (idKit: string) =>
  useScritturaSito(
    (modifica: ModificaRitocchi) => ServerCall.put<RitocchiVolantino>(apiSito.ritocchi(idKit), modifica).then(conImmaginiDelServer),
    ritocchi(idKit)
  );
