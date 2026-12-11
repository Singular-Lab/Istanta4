import dayjs from 'dayjs';

/** Giorni della serie mostrata nelle statistiche API, oggi compreso. */
export const GIORNI_SERIE_API = 30;

/** Fuso con cui un giorno delle statistiche comincia e finisce. */
export const FUSO_STATISTICHE_API = 'Europe/Rome';

/** Conteggi di un giorno, come li restituisce la query raggruppata per giorno. */
export interface RigaGiornoApi {
  giorno: string;
  totale: number | string;
  riuscite: number | string;
  fallite: number | string;
}

export interface GiornoApi {
  /** Giorno nel fuso delle statistiche, YYYY-MM-DD. */
  giorno: string;
  richieste_totali: number;
  richieste_riuscite: number;
  richieste_fallite: number;
}

/** Il giorno di oggi nel fuso delle statistiche, YYYY-MM-DD. */
export function oggiStatisticheApi(adesso: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: FUSO_STATISTICHE_API }).format(adesso);
}

/**
 * Serie continua degli ultimi `giorni` giorni fino a `oggi` compreso, dal più vecchio.
 * I giorni senza richieste valgono zero; le righe fuori dalla finestra si scartano.
 */
export function serieGiornalieraApi(righe: RigaGiornoApi[], oggi: string, giorni = GIORNI_SERIE_API): GiornoApi[] {
  const perGiorno = new Map(righe.map((riga) => [riga.giorno, riga]));
  const fine = dayjs(oggi);

  return Array.from({ length: giorni }, (_, indice) => {
    const giorno = fine.subtract(giorni - 1 - indice, 'day').format('YYYY-MM-DD');
    const riga = perGiorno.get(giorno);
    return {
      giorno,
      richieste_totali: Number(riga?.totale ?? 0),
      richieste_riuscite: Number(riga?.riuscite ?? 0),
      richieste_fallite: Number(riga?.fallite ?? 0),
    };
  });
}
