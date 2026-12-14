import { aggiungiGiorni, giorniFra, giornoBreve, periodoBreve } from './lineaDelTempo';

/*
 * Lo spostamento delle date nella Pianificazione promo (spec avanzamento-produzione, "Spostamento
 * delle date nella Pianificazione"): cosa cambia trascinando la barra, i suoi bordi o la consegna, i
 * limiti, gli avvisi prima di salvare e i dati da mandare all'aggiornamento della promo.
 */

/** Le date di una promozione che la Pianificazione può cambiare, in giorni AAAA-MM-GG. */
export interface DatePromo {
  dal: string;
  al: string;
  /** Consegna dei materiali (data di scadenza della lavorazione). */
  consegna: string | null;
  /** Primo giorno di visibilità anticipata: segue l'inizio della validità, con gli stessi giorni d'anticipo. */
  visibileDal: string | null;
}

/** Cosa si trascina: la barra della validità, il suo inizio, la sua fine o la consegna. */
export type Trascinamento = 'sposta' | 'inizio' | 'fine' | 'consegna';

/** Il campo cambiato dal dettaglio a lato con il calendario. */
export type CampoData = 'dal' | 'al' | 'consegna';

const piu = (giorno: string | null, giorni: number): string | null => (giorno === null ? null : aggiungiGiorni(giorno, giorni));

/**
 * Di quanti giorni può spostarsi l'inizio della validità all'indietro: la consegna non viene mai dopo
 * l'inizio della validità, come nella modifica della promo. Una promozione che già non rispetta la
 * regola non ha limite, per non farla saltare.
 */
const minimoPerLaConsegna = (date: DatePromo): number =>
  date.consegna !== null && date.consegna <= date.dal ? giorniFra(date.dal, date.consegna) : Number.NEGATIVE_INFINITY;

/** Le date dopo un trascinamento di `giorni` giorni (negativi verso sinistra), entro i limiti. */
export function applicaTrascinamento(date: DatePromo, tipo: Trascinamento, giorni: number): DatePromo {
  const intero = Math.round(giorni);
  if (tipo === 'sposta') {
    const passo = Math.max(intero, minimoPerLaConsegna(date));
    return { ...date, dal: aggiungiGiorni(date.dal, passo), al: aggiungiGiorni(date.al, passo), visibileDal: piu(date.visibileDal, passo) };
  }
  if (tipo === 'inizio') {
    const passo = Math.min(Math.max(intero, minimoPerLaConsegna(date)), giorniFra(date.dal, date.al));
    return { ...date, dal: aggiungiGiorni(date.dal, passo), visibileDal: piu(date.visibileDal, passo) };
  }
  if (tipo === 'fine') return { ...date, al: aggiungiGiorni(date.al, Math.max(intero, -giorniFra(date.dal, date.al))) };
  if (date.consegna === null) return date;
  const massimo = date.consegna <= date.dal ? giorniFra(date.consegna, date.dal) : 0;
  return { ...date, consegna: aggiungiGiorni(date.consegna, Math.min(intero, Math.max(massimo, 0))) };
}

/** Le date dopo aver scelto un giorno nel dettaglio a lato: lo stesso effetto del trascinamento corrispondente. */
export function impostaData(date: DatePromo, campo: CampoData, giorno: string): DatePromo {
  if (campo === 'dal') {
    // Il nuovo inizio può superare la fine: la fine lo segue
    const fine = giorno > date.al ? giorno : date.al;
    return applicaTrascinamento({ ...date, al: fine }, 'inizio', giorniFra(date.dal, giorno));
  }
  if (campo === 'al') return applicaTrascinamento(date, 'fine', giorniFra(date.al, giorno));
  return date.consegna === null ? date : applicaTrascinamento(date, 'consegna', giorniFra(date.consegna, giorno));
}

export const stesseDate = (a: DatePromo, b: DatePromo): boolean => a.dal === b.dal && a.al === b.al && a.consegna === b.consegna;

/** Un giorno come lo manda la modifica della promo: la mezzanotte UTC, che a Roma è lo stesso giorno. */
const istante = (giorno: string): string => `${giorno}T00:00:00.000Z`;

/** Il corpo di PUT /api/promo/:id con le sole date cambiate: il resto il server lo prende dalla promo salvata. */
export function datiAggiornamento(
  prima: DatePromo,
  dopo: DatePromo
): { validita_dal?: string; validita_al?: string; data_scadenza?: string } {
  return {
    ...(dopo.dal !== prima.dal && { validita_dal: istante(dopo.dal) }),
    ...(dopo.al !== prima.al && { validita_al: istante(dopo.al) }),
    ...(dopo.consegna !== prima.consegna && dopo.consegna !== null && { data_scadenza: istante(dopo.consegna) }),
  };
}

export type AvvisoModifica = 'volantini-pubblicati' | 'validita-iniziata' | 'consegna-dopo-visibilita';

export const TESTO_AVVISO: Readonly<Record<AvvisoModifica, string>> = {
  'volantini-pubblicati': 'Ha volantini già pubblicati: le nuove date arrivano anche ai volantini in Correggo.',
  'validita-iniziata': 'La validità è già iniziata.',
  'consegna-dopo-visibilita': 'La consegna cade dopo l\'inizio della visibilità anticipata.',
};

/** Gli avvisi da mostrare prima di salvare: non impediscono il salvataggio. */
export function avvisiModifica(prima: DatePromo, dopo: DatePromo, contesto: { oggi: string; volantiniPubblicati: boolean }): AvvisoModifica[] {
  const avvisi: AvvisoModifica[] = [];
  const validitaCambiata = prima.dal !== dopo.dal || prima.al !== dopo.al;
  if (validitaCambiata && contesto.volantiniPubblicati) avvisi.push('volantini-pubblicati');
  if (validitaCambiata && prima.dal <= contesto.oggi) avvisi.push('validita-iniziata');
  if (dopo.consegna !== null && dopo.visibileDal !== null && dopo.consegna > dopo.visibileDal && dopo.consegna <= dopo.dal) {
    avvisi.push('consegna-dopo-visibilita');
  }
  return avvisi;
}

/** Le date cambiate a parole, per l'elenco delle modifiche: "Valida 1 mar - 14 mar 2027, prima ...". */
export function descriviModifica(prima: DatePromo, dopo: DatePromo): string[] {
  const righe: string[] = [];
  if (prima.dal !== dopo.dal || prima.al !== dopo.al) righe.push(`Valida ${periodoBreve(dopo.dal, dopo.al)} (prima ${periodoBreve(prima.dal, prima.al)})`);
  if (prima.consegna !== dopo.consegna && dopo.consegna !== null) {
    righe.push(`Consegna il ${giornoBreve(dopo.consegna)} (prima ${prima.consegna ? giornoBreve(prima.consegna) : 'nessuna'})`);
  }
  return righe;
}
