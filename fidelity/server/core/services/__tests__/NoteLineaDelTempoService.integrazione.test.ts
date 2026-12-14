import { randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { beforeEach, expect, it } from 'vitest';
import { ForbiddenError, NotFoundError } from '../../../../lib/errors';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaGdo } from '../../../__tests__/integrazione/dati';
import { leggiMigrazioni } from '../../db/migrazioni/fileMigrazioni';
import { sequelize } from '../../db/SequelizeConnector';
import type { UtenteNote } from '../../interfaces/INoteLineaDelTempoService';
import { NoteLineaDelTempoRepository } from '../../repositories/NoteLineaDelTempoRepository';
import { NoteLineaDelTempoService } from '../NoteLineaDelTempoService';

// Le note sulla linea del tempo su PostgreSQL (migrazione 0031, spec note-linea-del-tempo): la tabella
// con i suoi vincoli, lettura e scrittura con le regole della GDO, autore e GDO letti dal database, le
// note che se ne vanno con la promozione e con la GDO e restano senza autore quando l'utente non c'è più.
describeConDatabase('note sulla linea del tempo', () => {
  usaDatabase();
  const servizio = new NoteLineaDelTempoService(new NoteLineaDelTempoRepository());

  beforeEach(async () => {
    await svuotaTabelle('note_linea_del_tempo', 'promo', 'gdo');
  });

  async function creaUtente(nome: string, cognome: string): Promise<string> {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO utenti (id_utenti, nome_utenti, cognome_utenti, email_utenti, tipo_utenti, createdat, updatedat)
       VALUES (:id, :nome, :cognome, :email, 'GDO', NOW(), NOW())`,
      { replacements: { id, nome, cognome, email: `${id}@esempio.it` } }
    );
    return id;
  }

  async function creaPromo(gdo: string, stato = 'VALIDA'): Promise<string> {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO promo (id_promo, nome_promo, data_registrazione, validita_dal, validita_al, offset_visibilita, stato, gdo, createdat, updatedat)
       VALUES (:id, 'P2610 Primavera', NOW(), '2027-03-01T00:00:00+01:00', '2027-03-14T23:59:59+01:00', 0, :stato, :gdo, NOW(), NOW())`,
      { replacements: { id, stato, gdo } }
    );
    return id;
  }

  const contaNote = async (): Promise<number> => {
    const [riga] = await sequelize.query<{ n: number }>('SELECT count(*)::int AS n FROM note_linea_del_tempo', { type: QueryTypes.SELECT });
    return riga.n;
  };

  const inserisci = (valori: { idGdo: string; giorno?: string | null; idPromo?: string | null; testo?: string }) =>
    sequelize.query(
      `INSERT INTO note_linea_del_tempo (id_gdo, giorno, id_promo, testo)
       VALUES (CAST(:idGdo AS uuid), CAST(:giorno AS date), :idPromo, :testo)`,
      { replacements: { idGdo: valori.idGdo, giorno: valori.giorno ?? null, idPromo: valori.idPromo ?? null, testo: valori.testo ?? 'Nota' } }
    );

  it('la migrazione crea la tabella con le chiavi esterne e i vincoli, ed e\' rieseguibile', async () => {
    const vincoli = await sequelize.query<{ conname: string; contype: string; confdeltype: string }>(
      `SELECT conname, contype, confdeltype FROM pg_constraint
        WHERE conrelid = 'public.note_linea_del_tempo'::regclass ORDER BY conname`,
      { type: QueryTypes.SELECT }
    );
    expect(vincoli.map(v => [v.conname, v.contype, v.contype === 'f' ? v.confdeltype : null])).toEqual([
      ['note_linea_del_tempo_giorno_o_promo', 'c', null],
      ['note_linea_del_tempo_id_gdo_fkey', 'f', 'c'],
      ['note_linea_del_tempo_id_promo_fkey', 'f', 'c'],
      ['note_linea_del_tempo_id_utente_fkey', 'f', 'n'],
      ['note_linea_del_tempo_pkey', 'p', null],
      ['note_linea_del_tempo_testo_lunghezza', 'c', null],
    ]);

    const migrazione = leggiMigrazioni().find(m => m.nome === '0031_note_linea_del_tempo');
    expect(migrazione).toBeDefined();
    await expect(sequelize.query(migrazione!.sql)).resolves.toBeDefined();
  });

  it('il database rifiuta una nota su un giorno e una promozione insieme, o su nessuno dei due', async () => {
    const idGdo = await creaGdo('Conad');
    const idPromo = await creaPromo(idGdo);

    await expect(inserisci({ idGdo, giorno: '2027-03-15', idPromo })).rejects.toThrow(/note_linea_del_tempo_giorno_o_promo/);
    await expect(inserisci({ idGdo })).rejects.toThrow(/note_linea_del_tempo_giorno_o_promo/);
    await expect(inserisci({ idGdo, giorno: '2027-03-15' })).resolves.toBeDefined();
    await expect(inserisci({ idGdo, idPromo })).resolves.toBeDefined();
  });

  it('il database rifiuta un testo vuoto o di piu\' di 2000 caratteri', async () => {
    const idGdo = await creaGdo('Conad');

    await expect(inserisci({ idGdo, giorno: '2027-03-15', testo: '' })).rejects.toThrow(/note_linea_del_tempo_testo_lunghezza/);
    await expect(inserisci({ idGdo, giorno: '2027-03-15', testo: 'a'.repeat(2001) })).rejects.toThrow(/note_linea_del_tempo_testo_lunghezza/);
    await expect(inserisci({ idGdo, giorno: '2027-03-15', testo: 'a'.repeat(2000) })).resolves.toBeDefined();
  });

  it('scrive, legge, modifica ed elimina le note della GDO della sessione', async () => {
    const idGdo = await creaGdo('Conad');
    const idPromo = await creaPromo(idGdo);
    const mario = await creaUtente('Mario', 'Rossi');
    const lucia = await creaUtente('Lucia', 'Bianchi');
    const marioDiA: UtenteNote = { idUtente: mario, superadmin: false, ambito: { idGdo } };
    const luciaDiA: UtenteNote = { idUtente: lucia, superadmin: false, ambito: { idGdo } };

    const sulGiorno = await servizio.crea({ giorno: '2027-03-15', testo: '  Inventario  ' }, marioDiA);
    const sullaPromo = await servizio.crea({ idPromo, testo: 'Bozza in ritardo' }, luciaDiA);
    await servizio.crea({ giorno: '2027-04-01', testo: 'Fuori periodo' }, marioDiA);

    expect(sulGiorno).toMatchObject({
      idGdo, nomeGdo: null, idPromo: null, giorno: '2027-03-15', testo: 'Inventario', autore: 'Mario Rossi',
      modificataIl: null, modificabile: true, eliminabile: true,
    });
    expect(Number.isNaN(Date.parse(sulGiorno.creataIl))).toBe(false);
    expect(sullaPromo).toMatchObject({ idPromo, giorno: null, autore: 'Lucia Bianchi' });

    const delPeriodo = await servizio.leggi({ dal: '2027-03-01', al: '2027-03-31' }, luciaDiA);
    expect(delPeriodo.note.map(n => [n.testo, n.modificabile, n.eliminabile])).toEqual([['Inventario', false, false]]);
    expect((await servizio.leggi({ promo: idPromo }, marioDiA)).note.map(n => n.id)).toEqual([sullaPromo.id]);

    await expect(servizio.modifica(sulGiorno.id, { testo: 'x' }, luciaDiA)).rejects.toBeInstanceOf(ForbiddenError);
    const modificata = await servizio.modifica(sulGiorno.id, { testo: 'Inventario spostato al 16' }, marioDiA);
    expect(modificata.testo).toBe('Inventario spostato al 16');
    expect(modificata.modificataIl).not.toBeNull();

    await expect(servizio.elimina(sulGiorno.id, luciaDiA)).rejects.toBeInstanceOf(ForbiddenError);
    await servizio.elimina(sulGiorno.id, marioDiA);
    expect((await servizio.leggi({ dal: '2027-03-01', al: '2027-03-31' }, marioDiA)).note).toEqual([]);
  });

  it('le note e le promozioni di un\'altra GDO non esistono; il Superadmin senza GDO le vede tutte con il nome', async () => {
    const conad = await creaGdo('Conad');
    const coop = await creaGdo('Coop');
    const promoCoop = await creaPromo(coop);
    const mario = await creaUtente('Mario', 'Rossi');
    const admin = await creaUtente('Anna', 'Admin');
    const marioDiConad: UtenteNote = { idUtente: mario, superadmin: false, ambito: { idGdo: conad } };
    const superadmin: UtenteNote = { idUtente: admin, superadmin: true, ambito: 'tutte' };

    const diConad = await servizio.crea({ giorno: '2027-03-15', testo: 'Conad' }, marioDiConad);
    const diCoop = await servizio.crea({ idPromo: promoCoop, testo: 'Coop' }, superadmin);
    expect(diCoop).toMatchObject({ idGdo: coop, nomeGdo: 'Coop' });

    await expect(servizio.leggi({ promo: promoCoop }, marioDiConad)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.crea({ idPromo: promoCoop, testo: 'x' }, marioDiConad)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.elimina(diCoop.id, marioDiConad)).rejects.toBeInstanceOf(NotFoundError);

    const tutte = await servizio.leggi({ dal: '2027-03-01', al: '2027-03-31' }, superadmin);
    expect(tutte.note.map(n => [n.id, n.nomeGdo])).toEqual([[diConad.id, 'Conad']]);
    expect((await servizio.leggi({ promo: promoCoop }, superadmin)).note.map(n => n.nomeGdo)).toEqual(['Coop']);

    // Il Superadmin elimina la nota di un altro utente
    await servizio.elimina(diConad.id, superadmin);
    expect(await contaNote()).toBe(1);
  });

  it('su una promozione eliminata non si scrive; la GDO della promozione si riconosce anche in maiuscolo', async () => {
    const idGdo = await creaGdo('Conad');
    const mario = await creaUtente('Mario', 'Rossi');
    const marioDiA: UtenteNote = { idUtente: mario, superadmin: false, ambito: { idGdo } };

    const eliminata = await creaPromo(idGdo, 'ELIMINATA');
    await expect(servizio.crea({ idPromo: eliminata, testo: 'x' }, marioDiA)).rejects.toBeInstanceOf(NotFoundError);

    const maiuscola = await creaPromo(idGdo.toUpperCase());
    expect(await servizio.crea({ idPromo: maiuscola, testo: 'x' }, marioDiA)).toMatchObject({ idGdo, idPromo: maiuscola });
  });

  // Con la GDO se ne vanno anche le note: lo dice la chiave esterna ON DELETE CASCADE, verificata sopra
  it('eliminata la promozione se ne vanno anche le sue note; eliminato l\'autore la nota resta senza autore', async () => {
    const idGdo = await creaGdo('Conad');
    const altraGdo = await creaGdo('Coop');
    const idPromo = await creaPromo(idGdo);
    const mario = await creaUtente('Mario', 'Rossi');
    const lucia = await creaUtente('Lucia', 'Bianchi');
    const marioDiA: UtenteNote = { idUtente: mario, superadmin: false, ambito: { idGdo } };

    await servizio.crea({ idPromo, testo: 'Sulla promozione' }, marioDiA);
    const sulGiorno = await servizio.crea({ giorno: '2027-03-15', testo: 'Sul giorno' }, marioDiA);
    await servizio.crea({ giorno: '2027-03-15', testo: 'Altra GDO' }, { idUtente: lucia, superadmin: false, ambito: { idGdo: altraGdo } });
    expect(await contaNote()).toBe(3);

    await sequelize.query('DELETE FROM promo WHERE id_promo = :idPromo', { replacements: { idPromo } });
    expect(await contaNote()).toBe(2);

    await sequelize.query('DELETE FROM utenti WHERE id_utenti = :mario', { replacements: { mario } });
    const [rimasta] = (await servizio.leggi({ dal: '2027-03-01', al: '2027-03-31' }, { idUtente: lucia, superadmin: false, ambito: { idGdo } })).note;
    expect(rimasta).toMatchObject({ id: sulGiorno.id, autore: 'Utente eliminato', modificabile: false, eliminabile: false });
    expect(await contaNote()).toBe(2);
  });
});
