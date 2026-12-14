import { QueryTypes } from 'sequelize';
import type { PeriodoCalendario } from '../../../lib/consultazione/calendarioPromo';
import { STATO_PROMO } from '../../../lib/enums';
import { sequelize } from '../db';
import { nomeAutore } from '../services/autoriTracciati';

/**
 * Le note sulla linea del tempo nel database (spec note-linea-del-tempo, tabella note_linea_del_tempo,
 * migrazione 0031): solo lettura e scrittura, senza le regole della sessione, che stanno nel servizio.
 * Ogni nota esce con il nome della sua GDO e dell'autore; le letture dalla più vecchia.
 */

/** Una nota come sta nel database, prima delle regole della sessione. */
export interface NotaSalvata {
  id: string;
  idGdo: string;
  nomeGdo: string | null;
  idPromo: string | null;
  /** AAAA-MM-GG. */
  giorno: string | null;
  testo: string;
  /** L'autore; null se l'utente non c'è più. */
  idAutore: string | null;
  /** Nome e cognome (o email) dell'autore; null se l'utente non c'è più. */
  nomeAutore: string | null;
  creataIl: Date;
  modificataIl: Date | null;
}

/** La promozione su cui si legge o si scrive una nota. */
export interface PromoDelleNote {
  id: string;
  /** La GDO della promozione; null se la promozione indica una GDO che non esiste. */
  idGdo: string | null;
  eliminata: boolean;
}

export interface NotaDaSalvare {
  idGdo: string;
  idPromo: string | null;
  giorno: string | null;
  /** Gia' senza spazi ai lati. */
  testo: string;
  idUtente: string;
}

export interface INoteLineaDelTempoRepository {
  /** Le note sui giorni del periodo, estremi compresi, della GDO indicata (null: di tutte le GDO). */
  noteDeiGiorni(periodo: PeriodoCalendario, idGdo: string | null): Promise<NotaSalvata[]>;
  /** Le note della promozione, della GDO indicata (null: qualunque). */
  noteDellaPromo(idPromo: string, idGdo: string | null): Promise<NotaSalvata[]>;
  nota(idNota: string): Promise<NotaSalvata | null>;
  promo(idPromo: string): Promise<PromoDelleNote | null>;
  crea(nota: NotaDaSalvare): Promise<NotaSalvata>;
  /** Il testo nuovo, con l'ora della modifica; null se la nota non c'è più. */
  aggiornaTesto(idNota: string, testo: string): Promise<NotaSalvata | null>;
  /** False se la nota non c'era più. */
  elimina(idNota: string): Promise<boolean>;
}

interface RigaNota {
  id: string;
  id_gdo: string;
  nome_gdo: string | null;
  id_promo: string | null;
  giorno: string | null;
  testo: string;
  id_utente: string | null;
  autore_trovato: boolean;
  nome_utenti: string | null;
  cognome_utenti: string | null;
  email_utenti: string | null;
  creata_il: Date | string;
  modificata_il: Date | string | null;
}

/** Le colonne di una nota da `n` (la tabella, o la riga appena scritta), con GDO e autore. */
const SELEZIONE_NOTA = `
  SELECT n.id_nota::text AS id, n.id_gdo::text AS id_gdo, g.nome_gdo,
         n.id_promo, to_char(n.giorno, 'YYYY-MM-DD') AS giorno, n.testo,
         n.id_utente::text AS id_utente, (u.id_utenti IS NOT NULL) AS autore_trovato,
         u.nome_utenti, u.cognome_utenti, u.email_utenti,
         n.creata_il, n.modificata_il`;

const UNIONI_NOTA = `
  LEFT JOIN gdo g ON g.id_gdo = n.id_gdo
  LEFT JOIN utenti u ON u.id_utenti = n.id_utente`;

const ORDINE = 'ORDER BY n.creata_il, n.id_nota';

const comeData = (valore: Date | string): Date => (valore instanceof Date ? valore : new Date(valore));

export function notaDa(riga: RigaNota): NotaSalvata {
  return {
    id: riga.id,
    idGdo: riga.id_gdo,
    nomeGdo: riga.nome_gdo,
    idPromo: riga.id_promo,
    giorno: riga.giorno,
    testo: riga.testo,
    // Un autore che non c'e' piu' e' come un autore eliminato (ON DELETE SET NULL)
    idAutore: riga.autore_trovato ? riga.id_utente : null,
    nomeAutore: riga.autore_trovato
      ? nomeAutore({ id_utenti: riga.id_utente ?? '', nome_utenti: riga.nome_utenti, cognome_utenti: riga.cognome_utenti, email_utenti: riga.email_utenti })
      : null,
    creataIl: comeData(riga.creata_il),
    modificataIl: riga.modificata_il === null ? null : comeData(riga.modificata_il),
  };
}

export class NoteLineaDelTempoRepository implements INoteLineaDelTempoRepository {
  private async leggi(sql: string, replacements: Record<string, unknown>): Promise<NotaSalvata[]> {
    const righe = await sequelize.query<RigaNota>(sql, { replacements, type: QueryTypes.SELECT });
    return righe.map(notaDa);
  }

  async noteDeiGiorni(periodo: PeriodoCalendario, idGdo: string | null): Promise<NotaSalvata[]> {
    return this.leggi(
      `${SELEZIONE_NOTA}
         FROM note_linea_del_tempo n ${UNIONI_NOTA}
        WHERE n.giorno BETWEEN CAST(:dal AS date) AND CAST(:al AS date)
          ${idGdo === null ? '' : 'AND n.id_gdo = CAST(:idGdo AS uuid)'}
        ${ORDINE}`,
      { dal: periodo.dal, al: periodo.al, idGdo }
    );
  }

  async noteDellaPromo(idPromo: string, idGdo: string | null): Promise<NotaSalvata[]> {
    return this.leggi(
      `${SELEZIONE_NOTA}
         FROM note_linea_del_tempo n ${UNIONI_NOTA}
        WHERE n.id_promo = :idPromo
          ${idGdo === null ? '' : 'AND n.id_gdo = CAST(:idGdo AS uuid)'}
        ${ORDINE}`,
      { idPromo, idGdo }
    );
  }

  async nota(idNota: string): Promise<NotaSalvata | null> {
    const [nota] = await this.leggi(
      `${SELEZIONE_NOTA}
         FROM note_linea_del_tempo n ${UNIONI_NOTA}
        WHERE n.id_nota = CAST(:idNota AS uuid)`,
      { idNota }
    );
    return nota ?? null;
  }

  async promo(idPromo: string): Promise<PromoDelleNote | null> {
    // promo.gdo e' testo, gdo.id_gdo uuid: il confronto e' sul testo, senza badare alle maiuscole
    const [riga] = await sequelize.query<{ id: string; id_gdo: string | null; eliminata: boolean }>(
      `SELECT p.id_promo AS id, g.id_gdo::text AS id_gdo, (p.stato::text = :eliminata) AS eliminata
         FROM promo p
         LEFT JOIN gdo g ON g.id_gdo::text = lower(p.gdo)
        WHERE p.id_promo = :idPromo`,
      { replacements: { idPromo, eliminata: STATO_PROMO.ELIMINATA }, type: QueryTypes.SELECT }
    );
    return riga ? { id: riga.id, idGdo: riga.id_gdo, eliminata: Boolean(riga.eliminata) } : null;
  }

  async crea(nota: NotaDaSalvare): Promise<NotaSalvata> {
    const [salvata] = await this.leggi(
      `WITH n AS (
         INSERT INTO note_linea_del_tempo (id_gdo, id_promo, giorno, testo, id_utente)
         VALUES (CAST(:idGdo AS uuid), :idPromo, CAST(:giorno AS date), :testo, CAST(:idUtente AS uuid))
         RETURNING *
       )
       ${SELEZIONE_NOTA}
         FROM n ${UNIONI_NOTA}`,
      { idGdo: nota.idGdo, idPromo: nota.idPromo, giorno: nota.giorno, testo: nota.testo, idUtente: nota.idUtente }
    );
    return salvata;
  }

  async aggiornaTesto(idNota: string, testo: string): Promise<NotaSalvata | null> {
    const [aggiornata] = await this.leggi(
      `WITH n AS (
         UPDATE note_linea_del_tempo
            SET testo = :testo, modificata_il = NOW()
          WHERE id_nota = CAST(:idNota AS uuid)
         RETURNING *
       )
       ${SELEZIONE_NOTA}
         FROM n ${UNIONI_NOTA}`,
      { idNota, testo }
    );
    return aggiornata ?? null;
  }

  async elimina(idNota: string): Promise<boolean> {
    const righe = await sequelize.query<{ id_nota: string }>(
      `WITH n AS (
         DELETE FROM note_linea_del_tempo WHERE id_nota = CAST(:idNota AS uuid) RETURNING id_nota
       )
       SELECT id_nota::text AS id_nota FROM n`,
      { replacements: { idNota }, type: QueryTypes.SELECT }
    );
    return righe.length > 0;
  }
}
