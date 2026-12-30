import { useQuery, useQueryClient } from "@tanstack/react-query";
import { conImmaginiDelServer } from "@/utils/indirizziServer";
import { ServerCall } from "../../lib/server_call";
import { apiRegia } from "../../lib/sitoWeb/percorsi";
import type {
  AnteprimaRegia,
  ElementiCopertina,
  GraficaDaCreare,
  PromoInRegia,
  RegiaAperta,
  RegiaDaSalvare,
  RichiestaAnteprimaRegia,
  VersioniDaPubblicare,
} from "../../lib/sitoWeb/regia/tipi";
import type { GraficaConosciuta } from "../../lib/sitoWeb/veste/tipi";
import { chiaveSito, useScritturaSito } from "./kitWeb";

/*
 * La regia di una promozione sul sito delle offerte (rotte in lib/sitoWeb/percorsi.ts). Letture, scritture
 * ed errori seguono le regole scritte in kitWeb.ts.
 *
 * `idKit` è un kit qualsiasi fra le aree della promozione: la regia è la stessa, cambia l'area mostrata.
 */

const regia = (idKit: string | null) => chiaveSito("regia", idKit);

/** Gli avvisi che la riguardano: la lettura del volantino finita, le scelte degli altri, un'edizione nuova. */
const SOLO_IL_SITO = { risorse: ["regia-web", "sito-web", "edizioni-web"] };

/** La linea del tempo. */
export const usePromoInRegia = () =>
  useQuery({
    queryKey: chiaveSito("promo-in-regia"),
    queryFn: () => ServerCall.get<PromoInRegia[]>(apiRegia.elenco).then(conImmaginiDelServer),
    staleTime: 0,
  });

export const useRegia = (idKit: string | null) =>
  useQuery({
    queryKey: regia(idKit),
    queryFn: () => ServerCall.get<RegiaAperta>(apiRegia.regia(idKit!)).then(conImmaginiDelServer),
    enabled: !!idKit,
    staleTime: 0,
    meta: SOLO_IL_SITO,
  });

/** Le regie di questi kit già aperte e ancora in memoria: non ne chiede altre. */
export const useRegieAperte = (idKit: readonly string[]): RegiaAperta[] => {
  const client = useQueryClient();
  return idKit.flatMap(kit => client.getQueryData<RegiaAperta>(regia(kit)) ?? []);
};

/** La pagina com'è con le scelte non ancora salvate: sul server non resta niente. */
export const useProvaRegia = (idKit: string, richiesta: RichiestaAnteprimaRegia) =>
  useQuery({
    queryKey: chiaveSito("prova", idKit, JSON.stringify(richiesta)),
    queryFn: () => ServerCall.post<AnteprimaRegia>(apiRegia.prova(idKit), richiesta).then(conImmaginiDelServer),
    // Ogni modifica è una chiave nuova: le vecchie non servono più
    gcTime: 60_000,
    staleTime: 0,
    meta: SOLO_IL_SITO,
  });

/** I pezzi della copertina da toccare: `attiva` solo mentre si indica il titolo. */
export const useElementiCopertina = (idKit: string, attiva: boolean) =>
  useQuery({
    queryKey: chiaveSito("elementi", idKit),
    queryFn: () => ServerCall.get<ElementiCopertina>(apiRegia.elementi(idKit)),
    enabled: attiva,
    staleTime: 0,
    meta: { realtime: false },
  });

export const useSalvaBozzaRegia = (idKit: string) =>
  useScritturaSito((bozza: RegiaDaSalvare) => ServerCall.put<RegiaAperta>(apiRegia.bozza(idKit), bozza).then(conImmaginiDelServer), regia(idKit));

/** La bozza salvata va sul sito. */
export const usePubblicaRegia = (idKit: string) =>
  useScritturaSito(
    (richiesta: VersioniDaPubblicare) => ServerCall.post<RegiaAperta>(apiRegia.pubblica(idKit), richiesta).then(conImmaginiDelServer),
    regia(idKit)
  );

/** "Torna alla pubblicata": la bozza si scarta. */
export const useRipristinaRegia = (idKit: string) =>
  useScritturaSito(
    (richiesta: VersioniDaPubblicare) => ServerCall.post<RegiaAperta>(apiRegia.ripristina(idKit), richiesta).then(conImmaginiDelServer),
    regia(idKit)
  );

/** Il titolo indicato sulla copertina, o un riquadro che non è un titolo. */
export const useCreaGrafica = (idKit: string) =>
  useScritturaSito((grafica: GraficaDaCreare) => ServerCall.post<GraficaConosciuta>(apiRegia.grafica(idKit), grafica));

/** Rimette il volantino fra quelli da leggere. */
export const useRileggiVolantino = (idKit: string) =>
  useScritturaSito(() => ServerCall.post<RegiaAperta>(apiRegia.rileggi(idKit), {}).then(conImmaginiDelServer), regia(idKit));
