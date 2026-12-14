import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { PERCORSO_API_CALENDARIO_PROMO, type CalendarioPromoConsultazione, type PeriodoCalendario } from "../../lib/consultazione/calendarioPromo";
import { PERCORSO_API_PIANIFICAZIONE_PROMO, type PianificazionePromo, type PromoPianificazione } from "../../lib/pianificazione/pianificazione";
import { righeDiPiuAnni } from "../../lib/pianificazione/righeDegliAnni";
import { ServerCall } from "../../lib/server_call";
import { CHIAVE_CONSULTAZIONE } from "./consultazione";
import { unisciPerAnno, useUltimiDati } from "./perAnno";
import { STALE_PRODUZIONE } from "./query";

/*
 * Le promozioni delle pagine con la linea del tempo, Calendario promo e Pianificazione promo. Stanno
 * qui e non in query.tsx o consultazione.ts, che arrivano in ogni pagina: così le altre pagine non si
 * portano dietro le date della linea del tempo.
 */

/** Le promozioni di più anni in ordine di inizio; a parità resta l'ordine del server, per nome. */
const unisciCalendario = (risultati: Array<UseQueryResult<CalendarioPromoConsultazione, Error>>) =>
  unisciPerAnno(risultati, dati => ({
    dal: dati[0].dal,
    al: dati[dati.length - 1].al,
    promozioni: righeDiPiuAnni(
      dati.map(anno => anno.promozioni),
      (a, b) => (a.dal < b.dal ? -1 : a.dal > b.dal ? 1 : 0)
    ),
  }));

/**
 * Calendario promo: le promozioni della GDO valide negli anni in vista, una riga ciascuna (spec
 * calendario-volantini), chieste un anno per volta. Cambiando anni restano le righe precedenti finché
 * arrivano le nuove; un avviso di dati cambiati le rilegge come ogni query attiva.
 */
export const useCalendarioPromo = (anni: ReadonlyArray<PeriodoCalendario>) =>
  useUltimiDati(
    useQueries({
      queries: anni.map(periodo => ({
        queryKey: [CHIAVE_CONSULTAZIONE, "calendario", periodo.dal, periodo.al],
        queryFn: () =>
          ServerCall.get<CalendarioPromoConsultazione>(`${PERCORSO_API_CALENDARIO_PROMO}?${new URLSearchParams({ dal: periodo.dal, al: periodo.al })}`),
      })),
      combine: unisciCalendario,
    })
  );

/** L'ordine del server: dalla consegna più vicina (senza consegna in fondo), poi per inizio della validità. */
const perConsegna = (a: PromoPianificazione, b: PromoPianificazione): number => {
  if (a.consegna !== b.consegna) {
    if (a.consegna === null) return 1;
    if (b.consegna === null) return -1;
    return a.consegna < b.consegna ? -1 : 1;
  }
  return a.dal < b.dal ? -1 : a.dal > b.dal ? 1 : 0;
};

const unisciPianificazione = (risultati: Array<UseQueryResult<PianificazionePromo, Error>>) =>
  unisciPerAnno(risultati, dati => ({
    dal: dati[0].dal,
    al: dati[dati.length - 1].al,
    promozioni: righeDiPiuAnni(
      dati.map(anno => anno.promozioni),
      perConsegna
    ),
  }));

/**
 * Promozioni della GDO negli anni in vista con le fasi e i kit (pagina Pianificazione promo), chieste
 * un anno per volta. Cambiando anni restano le righe precedenti finché arrivano le nuove. La chiave
 * comincia con "produzione": il salvataggio delle date rilegge tutte le query della produzione.
 */
export const usePianificazionePromo = (anni: ReadonlyArray<PeriodoCalendario>) =>
  useUltimiDati(
    useQueries({
      queries: anni.map(periodo => ({
        queryKey: ["produzione", "pianificazione", periodo.dal, periodo.al],
        queryFn: () =>
          ServerCall.get<PianificazionePromo>(`${PERCORSO_API_PIANIFICAZIONE_PROMO}?${new URLSearchParams({ dal: periodo.dal, al: periodo.al })}`),
        staleTime: STALE_PRODUZIONE,
      })),
      combine: unisciPianificazione,
    })
  );
