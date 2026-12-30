import { randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { beforeEach, expect, it } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../../__tests__/integrazione/database';
import { creaGdo, creaKitRuntime, type KitDiProva } from '../../../../__tests__/integrazione/dati';
import { EdizioneWeb, IndirizzoWeb, RitoccoWeb, SitoWebGdo, VolantinoWeb } from '../../../models';
import { sequelize } from '../../SequelizeConnector';
import { leggiMigrazioni } from '../fileMigrazioni';
import { verificaSchema } from '../verificaSchema';

// Le tabelle del sito web delle offerte su PostgreSQL (migrazione 0033): vincoli, indici unici e cosa
// resta quando si eliminano il kit, la GDO o l'utente.
const TABELLE = ['edizioni_web', 'indirizzi_web', 'ritocchi_web', 'sito_web_gdo', 'volantini_web'];

describeConDatabase('sito web delle offerte: tabelle', () => {
  usaDatabase();

  beforeEach(async () => {
    await svuotaTabelle(...TABELLE, 'runtime_kit', 'promo', 'aree', 'canali', 'gdo');
  });

  const edizione = (kit: KitDiProva, versione: number, altro: Record<string, unknown> = {}) => ({
    id_runtime_kit: kit.idRuntime, versione, id_gdo: kit.idGdo, id_promo: kit.idPromo, id_canale: kit.idCanale, id_area: kit.idArea,
    origine: 'pubblicazione' as const,
    contenuto: { formato: 1, insegna: 'Superstore', area: 'Lazio', improntaPdf: '0123456789abcdef', proporzioni: [], offerte: [] },
    privato: { idPdf: 'pdf-1', chiavi: {}, semaforo: { colore: 'verde' as const } }, impronta: 'impronta-1', ...altro,
  });

  const indirizzo = (kit: KitDiProva, percorso: string, principale: boolean) =>
    ({ id_gdo: kit.idGdo, id_canale: kit.idCanale, id_area: kit.idArea, percorso, principale });

  async function creaUtente(): Promise<string> {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO utenti (id_utenti, nome_utenti, cognome_utenti, email_utenti, tipo_utenti, createdat, updatedat)
       VALUES (:id, 'Mario', 'Rossi', :email, 'GDO', NOW(), NOW())`,
      { replacements: { id, email: `${id}@esempio.it` } }
    );
    return id;
  }

  it('la migrazione crea tabelle, chiavi esterne e vincoli, si puo\' rieseguire e corrisponde ai modelli', async () => {
    const vincoli = () => sequelize.query<{ nome: string; tipo: string; eliminazione: string }>(
      `SELECT conname AS nome, contype AS tipo, confdeltype AS eliminazione FROM pg_constraint
        WHERE conrelid IN (SELECT to_regclass('public.' || t) FROM unnest(ARRAY[:tabelle]) AS t) AND contype IN ('c', 'f')
        ORDER BY conname`,
      { type: QueryTypes.SELECT, replacements: { tabelle: TABELLE } }
    );
    const attesi = [
      ['edizioni_web_creata_da_fkey', 'f', 'n'],
      // Nessuna chiave verso il kit: l'edizione gli sopravvive
      ['edizioni_web_id_gdo_fkey', 'f', 'c'],
      ['edizioni_web_origine', 'c', null],
      ['edizioni_web_versione', 'c', null],
      ['indirizzi_web_id_area_fkey', 'f', 'c'],
      ['indirizzi_web_id_canale_fkey', 'f', 'c'],
      ['indirizzi_web_id_gdo_fkey', 'f', 'c'],
      ['indirizzi_web_percorso', 'c', null],
      ['ritocchi_web_creato_da_fkey', 'f', 'n'],
      ['ritocchi_web_id_runtime_kit_fkey', 'f', 'c'],
      ['ritocchi_web_nota', 'c', null],
      ['ritocchi_web_tipo', 'c', null],
      ['sito_web_gdo_aggiornato_da_fkey', 'f', 'n'],
      ['sito_web_gdo_id_gdo_fkey', 'f', 'c'],
      ['sito_web_gdo_url_pubblico', 'c', null],
      ['volantini_web_id_runtime_kit_fkey', 'f', 'c'],
      ['volantini_web_ritirato_da_fkey', 'f', 'n'],
    ];
    const letti = async () => (await vincoli()).map(v => [v.nome, v.tipo, v.tipo === 'f' ? v.eliminazione : null]);
    expect(await letti()).toEqual(attesi);

    const migrazione = leggiMigrazioni().find(m => m.nome === '0033_sito_web');
    expect(migrazione).toBeDefined();
    await sequelize.query(migrazione!.sql);
    expect(await letti()).toEqual(attesi);

    const differenze = await verificaSchema();
    expect(differenze.filter(d => TABELLE.includes(d.oggetto.split('.')[0]))).toEqual([]);
  });

  it('su un\'installazione vecchia, senza chiave primaria su canali e aree, si applica lo stesso', async () => {
    const { sql } = leggiMigrazioni().find(m => m.nome === '0033_sito_web')!;
    const annulla = new Error('annulla');
    // Tutto in una transazione annullata: il database di prova resta com'era
    await expect(sequelize.transaction(async (transaction) => {
      await sequelize.query(`DROP TABLE ${TABELLE.join(', ')}`, { transaction });
      await sequelize.query('ALTER TABLE canali DROP CONSTRAINT canali_pkey CASCADE; ALTER TABLE aree DROP CONSTRAINT aree_pkey CASCADE', { transaction });
      await sequelize.query(sql, { transaction });
      const create = await sequelize.query<{ nome: string }>(
        `SELECT conname AS nome FROM pg_constraint WHERE conrelid = 'indirizzi_web'::regclass AND contype = 'f'`,
        { type: QueryTypes.SELECT, transaction }
      );
      expect(create.map(v => v.nome)).toEqual(['indirizzi_web_id_gdo_fkey']);
      throw annulla;
    })).rejects.toBe(annulla);
  });

  it('un solo indirizzo principale per insegna e area; i vecchi restano, e il percorso e\' unico nella GDO', async () => {
    const kit = await creaKitRuntime();
    await IndirizzoWeb.create(indirizzo(kit, 'superstore/toscana', false));
    await IndirizzoWeb.create(indirizzo(kit, 'superstore/toscana-e-la-spezia', true));
    await IndirizzoWeb.create(indirizzo(kit, 'superstore/toscana-vecchio', false));

    await expect(IndirizzoWeb.create(indirizzo(kit, 'superstore/toscana-nuovo', true))).rejects.toThrow();
    await expect(IndirizzoWeb.create(indirizzo(kit, 'superstore/toscana', false))).rejects.toThrow();

    // Lo stesso percorso in un'altra GDO va bene
    const altro = await creaKitRuntime();
    await expect(IndirizzoWeb.create(indirizzo(altro, 'superstore/toscana', true))).resolves.toBeDefined();
  });

  it.each(['immagini/toscana', 'privacy/toscana', 'superstore', '/superstore/toscana', 'Superstore/Toscana', 'superstore/toscana/nord'])(
    'rifiuta il percorso %s', async (percorso) => {
      const kit = await creaKitRuntime();
      await expect(IndirizzoWeb.create(indirizzo(kit, percorso, true))).rejects.toThrow(/indirizzi_web_percorso/);
    });

  it('l\'indirizzo pubblico e\' https e senza percorso', async () => {
    const idGdo = await creaGdo('Conad');
    for (const url_pubblico of ['http://offerte.esempio.it', 'https://offerte.esempio.it/', 'https://offerte.esempio.it/offerte'])
      await expect(SitoWebGdo.create({ id_gdo: idGdo, url_pubblico })).rejects.toThrow(/sito_web_gdo_url_pubblico/);

    await SitoWebGdo.create({ id_gdo: idGdo, url_pubblico: 'https://offerte.esempio.it:8443', data_avvio: '2027-01-19' });
    expect(await SitoWebGdo.findByPk(idGdo, { raw: true })).toMatchObject({ data_avvio: '2027-01-19', versione: 1, stile: null });
  });

  it('un kit ha una sola edizione per versione, di un\'origine nota', async () => {
    const kit = await creaKitRuntime();
    await EdizioneWeb.create(edizione(kit, 1));
    await EdizioneWeb.create(edizione(kit, 2, { origine: 'aggiornamento' }));

    await expect(EdizioneWeb.create(edizione(kit, 2))).rejects.toThrow();
    await expect(EdizioneWeb.create(edizione(kit, 0))).rejects.toThrow(/edizioni_web_versione/);
    await expect(EdizioneWeb.create(edizione(kit, 3, { origine: 'altro' }))).rejects.toThrow(/edizioni_web_origine/);
  });

  it('un solo ritocco per kit, prodotto e tipo; la nota ha un testo', async () => {
    const kit = await creaKitRuntime();
    const ritocco = { id_runtime_kit: kit.idRuntime, chiave_prodotto: 'c-123' };
    await RitoccoWeb.create({ ...ritocco, tipo: 'nascondi' });
    await RitoccoWeb.create({ ...ritocco, tipo: 'nota', valore: 'Fino a esaurimento scorte' });

    await expect(RitoccoWeb.create({ ...ritocco, tipo: 'nascondi' })).rejects.toThrow();
    for (const valore of [null, ''])
      await expect(RitoccoWeb.create({ ...ritocco, chiave_prodotto: 'c-456', tipo: 'nota', valore })).rejects.toThrow(/ritocchi_web_nota/);
    await expect(sequelize.query(
      `INSERT INTO ritocchi_web (id_runtime_kit, chiave_prodotto, tipo, valore) VALUES (:kit, 'c-123', 'prezzo', '1,99')`,
      { replacements: { kit: kit.idRuntime } }
    )).rejects.toThrow(/ritocchi_web_tipo/);
  });

  it('il kit si elimina come prima: restano le edizioni, se ne vanno scelte e ritocchi', async () => {
    const kit = await creaKitRuntime();
    const idUtente = await creaUtente();
    await EdizioneWeb.create(edizione(kit, 1, { creata_da: idUtente }));
    await VolantinoWeb.create({ id_runtime_kit: kit.idRuntime, ritirato_il: new Date(), ritirato_da: idUtente, motivo_ritiro: 'Prezzo sbagliato' });
    await RitoccoWeb.create({ id_runtime_kit: kit.idRuntime, chiave_prodotto: 'c-123', tipo: 'evidenza', valore: '1' });

    await sequelize.query('DELETE FROM runtime_kit WHERE id = :id', { replacements: { id: kit.idRuntime } });
    expect([await EdizioneWeb.count(), await VolantinoWeb.count(), await RitoccoWeb.count()]).toEqual([1, 0, 0]);

    await sequelize.query('DELETE FROM utenti WHERE id_utenti = :id', { replacements: { id: idUtente } });
    expect(await EdizioneWeb.findOne({ raw: true })).toMatchObject({ id_runtime_kit: kit.idRuntime, creata_da: null });

    await sequelize.query('DELETE FROM gdo WHERE id_gdo = :id', { replacements: { id: kit.idGdo } });
    expect(await EdizioneWeb.count()).toBe(0);
  });
});
