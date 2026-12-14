import { STATO_PROMO } from '../enums';
import { STATI_KIT_MATERIALI, type StatoKitMateriali } from '../materiali/tipi';
import type { PeriodoCalendario } from '../consultazione/calendarioPromo';
import type { KitAvanzamento } from '../produzione/avanzamento';
import { aggiungiGiorni } from './lineaDelTempo';

/*
 * Contratto di GET /api/produzione/pianificazione e regole della pagina Pianificazione promo (spec
 * avanzamento-produzione, "Pianificazione delle promo"): le promozioni della GDO nel tempo, con le
 * fasi (lavorazione, consegna dei materiali, visibilità anticipata, validità) e i loro kit.
 */

/** Pagina della Produzione. */
export const PERCORSO_PIANIFICAZIONE_PROMO = '/pianificazione-promo';

/** API della pagina, relativa all'indirizzo delle API. */
export const PERCORSO_API_PIANIFICAZIONE_PROMO = '/produzione/pianificazione';

export interface PromoPianificazione {
  id: string;
  nome: string;
  stato: STATO_PROMO;
  idGdo: string;
  /** Il nome della GDO, solo quando la pagina mostra promozioni di più GDO (Superadmin senza GDO). */
  nomeGdo: string | null;
  /** Giorno di registrazione della promozione: l'inizio della lavorazione. */
  registrazione: string | null;
  /** Consegna dei materiali (scadenza della lavorazione), se la promozione ne ha una. */
  consegna: string | null;
  /** Giorni da oggi alla consegna: negativi se passata. */
  giorniAllaConsegna: number | null;
  /** Primo giorno di visibilità anticipata, se la promozione si vede prima della validità. */
  visibileDal: string | null;
  dal: string;
  al: string;
  /** Kit volantino e POP, avviati e (per le promo in corso) non avviati. */
  kit: KitAvanzamento[];
  /** False se Istanta non ha risposto: i kit non avviati della promo non sono nell'elenco. */
  nonAvviatiDisponibili: boolean;
}

export interface PianificazionePromo extends PeriodoCalendario {
  /** Dalla consegna più vicina (senza consegna in fondo), poi per inizio della validità e per nome. */
  promozioni: PromoPianificazione[];
}

export interface FasiPromo {
  /** Dalla registrazione alla consegna, quando ci sono entrambe e sono in ordine. */
  lavorazione: PeriodoCalendario | null;
  /** La consegna dei materiali; `ritardo` sono i giorni di ritardo di una promozione In ritardo. */
  consegna: { giorno: string; ritardo: number | null } | null;
  /** I giorni di visibilità anticipata, fino al giorno prima della validità. */
  visibilita: PeriodoCalendario | null;
  validita: PeriodoCalendario;
}

/** Le fasi di una promozione da disegnare sulla linea del tempo. */
export function fasiPromo(promo: PromoPianificazione): FasiPromo {
  const { registrazione, consegna, visibileDal } = promo;
  const ritardo =
    promo.stato === STATO_PROMO.IN_RITARDO && promo.giorniAllaConsegna !== null && promo.giorniAllaConsegna < 0 ? -promo.giorniAllaConsegna : null;
  return {
    lavorazione: registrazione && consegna && registrazione < consegna ? { dal: registrazione, al: consegna } : null,
    consegna: consegna ? { giorno: consegna, ritardo } : null,
    visibilita: visibileDal && visibileDal < promo.dal ? { dal: visibileDal, al: aggiungiGiorni(promo.dal, -1) } : null,
    validita: { dal: promo.dal, al: promo.al },
  };
}

/** I kit della promozione contati per stato, nell'ordine di lavorazione; solo gli stati presenti. */
export function kitPerStato(kit: readonly Pick<KitAvanzamento, 'stato'>[]): Array<{ stato: StatoKitMateriali; numero: number }> {
  return STATI_KIT_MATERIALI.map(stato => ({ stato, numero: kit.filter(k => k.stato === stato).length })).filter(voce => voce.numero > 0);
}
