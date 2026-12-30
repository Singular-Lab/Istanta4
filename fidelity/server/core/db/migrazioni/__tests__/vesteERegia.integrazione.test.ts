import { randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { beforeEach, expect, it } from 'vitest';
import { REGIA_VUOTA } from '../../../../../lib/sitoWeb/regia/tipi';
import type { LetturaVeste } from '../../../../../lib/sitoWeb/veste/tipi';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../../__tests__/integrazione/database';
import { creaGdo, creaKitRuntime, type KitDiProva } from '../../../../__tests__/integrazione/dati';
import { GraficaWeb, ImmagineDellaVeste, IndirizzoWeb, RegiaWeb, VesteWeb } from '../../../models';
import { sequelize } from '../../SequelizeConnector';
import { leggiMigrazioni } from '../fileMigrazioni';
import { verificaSchema } from '../verificaSchema';

// La veste letta dai PDF e la regia su PostgreSQL (migrazione 0034): vincoli, indirizzi che usavano gia' il
// nome riservato "negozio" e cosa resta quando si eliminano kit, promozione, GDO o utente.
const TABELLE = ['grafiche_web', 'immagini_veste', 'regie_web', 'vesti_web'];
const LETTURA: LetturaVeste = { titolo: null, fondo: { tinta: '#112233', sfumatura: null, scena: null }, capitoli: [] };

describeConDatabase('veste e regia: tabelle', () => {
  usaDatabase();

  beforeEach(async () => {
    await svuotaTabelle(...TABELLE, 'indirizzi_web', 'runtime_kit', 'promo', 'aree', 'canali', 'gdo');
  });

  const veste = (kit: KitDiProva, altro: Record<string, unknown> = {}) =>
    ({ id_runtime_kit: kit.idRuntime, impronta_pdf: '0123456789abcdef', id_gdo: kit.idGdo, ...altro });

  const migrazione = () => leggiMigrazioni().find(m => m.nome === '0034_veste_e_regia_web')!.sql;

  it('la migrazione crea tabelle, chiavi esterne e vincoli, si puo\' rieseguire e corrisponde ai modelli', async () => {
    const letti = async () => (await sequelize.query<{ nome: string; tipo: string; eliminazione: string }>(
      `SELECT conname AS nome, contype AS tipo, confdeltype AS eliminazione FROM pg_constraint
        WHERE conrelid IN (SELECT to_regclass('public.' || t) FROM unnest(ARRAY[:tabelle]) AS t) AND contype IN ('c', 'f')
        ORDER BY conname`,
      { type: QueryTypes.SELECT, replacements: { tabelle: TABELLE } }
    )).map(v => [v.nome, v.tipo, v.tipo === 'f' ? v.eliminazione : null]);
    const attesi = [
      ['grafiche_web_confermata_da_fkey', 'f', 'n'],
      ['grafiche_web_id_gdo_fkey', 'f', 'c'],
      ['grafiche_web_ruolo', 'c', null],
      ['grafiche_web_testo', 'c', null],
      ['immagini_veste_id_gdo_fkey', 'f', 'c'],
      ['immagini_veste_impronta', 'c', null],
      // Nessuna chiave verso promozione, canale e formato: eliminarli resta possibile come prima
      ['regie_web_aggiornato_da_fkey', 'f', 'n'],
      ['regie_web_id_gdo_fkey', 'f', 'c'],
      ['vesti_web_id_gdo_fkey', 'f', 'c'],
      ['vesti_web_id_runtime_kit_fkey', 'f', 'c'],
      ['vesti_web_lettura', 'c', null],
      ['vesti_web_stato', 'c', null],
    ];
    expect(await letti()).toEqual(attesi);
    await sequelize.query(migrazione());
    expect(await letti()).toEqual(attesi);

    const differenze = await verificaSchema();
    expect(differenze.filter(d => [...TABELLE, 'indirizzi_web'].includes(d.oggetto.split('.')[0]))).toEqual([]);
  });

  it('un indirizzo che cominciava con "negozio" ne prende uno libero, e dopo non se ne creano altri', async () => {
    const kit = await creaKitRuntime();
    const indirizzo = (percorso: string, principale: boolean) =>
      ({ id_gdo: kit.idGdo, id_canale: kit.idCanale, id_area: kit.idArea, percorso, principale });
    await sequelize.query('ALTER TABLE indirizzi_web DROP CONSTRAINT indirizzi_web_percorso');
    await IndirizzoWeb.bulkCreate([
      indirizzo('negozio/toscana', true), indirizzo('insegna-negozio/toscana', false), indirizzo('negozio/lazio', false), indirizzo('superstore/toscana', false),
    ]);

    await sequelize.query(migrazione());
    const percorsi = (await IndirizzoWeb.findAll({ order: ['percorso'], raw: true })).map(({ percorso, principale }) => [percorso, principale]);
    expect(percorsi).toEqual([
      ['insegna-negozio/lazio', false], ['insegna-negozio/toscana', false], ['insegna-negozio/toscana-2', true], ['superstore/toscana', false],
    ]);
    await expect(IndirizzoWeb.create(indirizzo('negozio/umbria', false))).rejects.toThrow(/indirizzi_web_percorso/);
  });

  it('una veste nasce da leggere; letta, ha una lettura; se ne va con il suo kit', async () => {
    const kit = await creaKitRuntime();
    await VesteWeb.create(veste(kit));
    expect(await VesteWeb.findOne({ raw: true })).toMatchObject({ stato: 'da-leggere', immagini: [], tentativi: 0, versione_lettore: 0, lettura: null });

    await expect(VesteWeb.create(veste(kit))).rejects.toThrow();
    await expect(VesteWeb.create(veste(kit, { impronta_pdf: 'altro', stato: 'boh' }))).rejects.toThrow(/vesti_web_stato/);
    await expect(VesteWeb.create(veste(kit, { impronta_pdf: 'altro', stato: 'certa' }))).rejects.toThrow(/vesti_web_lettura/);
    await VesteWeb.create(veste(kit, { impronta_pdf: 'altro', stato: 'da-confermare', lettura: LETTURA }));

    await sequelize.query('DELETE FROM runtime_kit WHERE id = :id', { replacements: { id: kit.idRuntime } });
    expect(await VesteWeb.count()).toBe(0);
  });

  it('la stessa immagine sta una volta sola per GDO', async () => {
    const [idGdo, altra] = [await creaGdo('Conad'), await creaGdo('Coop')];
    const immagine = { impronta: 'fedcba9876543210', contenuto: Buffer.from([1, 2, 3]), larghezza: 1200, altezza: 400 };
    await ImmagineDellaVeste.create({ id_gdo: idGdo, ...immagine });
    await ImmagineDellaVeste.create({ id_gdo: altra, ...immagine });
    await expect(ImmagineDellaVeste.create({ id_gdo: idGdo, ...immagine })).rejects.toThrow();
    await expect(ImmagineDellaVeste.create({ id_gdo: idGdo, ...immagine, impronta: '../segreto' })).rejects.toThrow(/immagini_veste_impronta/);
    const letta = await ImmagineDellaVeste.findOne({ where: { id_gdo: idGdo }, raw: true });
    expect(letta?.contenuto).toEqual(Buffer.from([1, 2, 3]));
  });

  it('un titolo si conferma solo con il suo testo', async () => {
    const idGdo = await creaGdo('Conad');
    const grafica = { id_gdo: idGdo, segni: ['a', 'b'] };
    await GraficaWeb.create({ ...grafica, ruolo: 'titolo' });
    await GraficaWeb.create({ ...grafica, ruolo: 'servizio', confermata_il: new Date() });
    await GraficaWeb.create({ ...grafica, ruolo: 'titolo', testo: 'Sottocosto', confermata_il: new Date() });
    for (const testo of [null, ''])
      await expect(GraficaWeb.create({ ...grafica, ruolo: 'titolo', testo, confermata_il: new Date() })).rejects.toThrow(/grafiche_web_testo/);
    await expect(sequelize.query(
      `INSERT INTO grafiche_web (id_gdo, ruolo, segni) VALUES (:idGdo, 'prezzo', '[]')`, { replacements: { idGdo } }
    )).rejects.toThrow(/grafiche_web_ruolo/);
  });

  it('una regia per promozione, insegna e formato: resta senza la promozione, se ne va con la GDO', async () => {
    const kit = await creaKitRuntime();
    const chiave = { id_gdo: kit.idGdo, id_promo: kit.idPromo, id_canale: kit.idCanale };
    const [primo, secondo] = [randomUUID(), randomUUID()];
    await RegiaWeb.create({ ...chiave, id_formato: primo, bozza: REGIA_VUOTA });
    await RegiaWeb.create({ ...chiave, id_formato: secondo });
    await expect(RegiaWeb.create({ ...chiave, id_formato: primo })).rejects.toThrow();

    await sequelize.query('DELETE FROM runtime_kit WHERE id = :id', { replacements: { id: kit.idRuntime } });
    await sequelize.query('DELETE FROM promo WHERE id_promo = :id', { replacements: { id: kit.idPromo } });
    expect(await RegiaWeb.count()).toBe(2);
    await sequelize.query('DELETE FROM gdo WHERE id_gdo = :id', { replacements: { id: kit.idGdo } });
    expect(await RegiaWeb.count()).toBe(0);
  });
});
