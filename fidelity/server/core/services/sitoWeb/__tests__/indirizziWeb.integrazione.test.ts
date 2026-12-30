import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it, vi } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../../__tests__/integrazione/database';
import { creaGdo } from '../../../../__tests__/integrazione/dati';
import { sequelize } from '../../../db/SequelizeConnector';
import { IndirizzoWeb } from '../../../models';
import { assicuraIndirizzi, cambiaPercorso } from '../indirizziWeb';

describeConDatabase('indirizzi del sito delle offerte', () => {
  usaDatabase();

  let idGdo: string;

  beforeEach(async () => {
    await svuotaTabelle('indirizzi_web', 'combinazione_canale_area', 'aree', 'canali', 'gdo');
    idGdo = await creaGdo('GDO di prova');
  });

  async function creaVoce(tabella: 'aree' | 'canali', nome: string, { gdo = idGdo, membri = [] }: { gdo?: string; membri?: string[] } = {}) {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO ${tabella} (id_${tabella}, codice_${tabella}, nome_${tabella}, id_gdo_${tabella}, membri_${tabella}, createdat, updatedat)
       VALUES (:id, :codice, :nome, :gdo, CAST(string_to_array(:membri, ',') AS uuid[]), NOW(), NOW())`,
      { replacements: { id, codice: id.slice(0, 6), nome, gdo, membri: membri.join(',') } }
    );
    return id;
  }

  const combina = (idCanale: string, idArea: string, { gdo = idGdo, stato = 'ATTIVO' }: { gdo?: string; stato?: string } = {}) =>
    sequelize.query(
      `INSERT INTO combinazione_canale_area (id_combinazione_canale_area, id_gdo_combinazione_canale_area, id_canale_combinazione_canale_area,
         id_area_combinazione_canale_area, stato_combinazione_canale_area, createdat, updatedat)
       VALUES (:id, :gdo, :idCanale, :idArea, :stato, NOW(), NOW())`,
      { replacements: { id: randomUUID(), gdo, idCanale, idArea, stato } }
    );

  const indirizzi = async () =>
    (await IndirizzoWeb.findAll({ where: { id_gdo: idGdo }, order: ['percorso'], raw: true }))
      .map(({ percorso, principale }) => `${percorso}${principale ? '' : ' (vecchio)'}`);

  const idDi = async (percorso: string) => (await IndirizzoWeb.findOne({ where: { percorso }, raw: true, rejectOnEmpty: true })).id;

  it('uno per ogni combinazione attiva della GDO, e ripetuto non ne aggiunge', async () => {
    const [superstore, city, nord, sud] = [
      await creaVoce('canali', 'Superstore'), await creaVoce('canali', 'City'), await creaVoce('aree', 'Nord'), await creaVoce('aree', 'Sud'),
    ];
    await combina(superstore, nord);
    await combina(superstore, sud, { stato: 'DISATTIVO' });
    await combina(city, nord);
    const altraGdo = await creaGdo('Altra GDO');
    await combina(await creaVoce('canali', 'Express', { gdo: altraGdo }), await creaVoce('aree', 'Est', { gdo: altraGdo }), { gdo: altraGdo });

    await assicuraIndirizzi(idGdo);
    expect(await indirizzi()).toEqual(['city/nord', 'superstore/nord']);

    await assicuraIndirizzi(idGdo);
    expect(await indirizzi()).toEqual(['city/nord', 'superstore/nord']);

    // Una combinazione che si attiva dopo prende il suo, gli altri restano come sono
    await combina(city, sud);
    await assicuraIndirizzi(idGdo);
    expect(await indirizzi()).toEqual(['city/nord', 'city/sud', 'superstore/nord']);
  });

  it('due pubblicazioni insieme non creano doppioni', async () => {
    await combina(await creaVoce('canali', 'Superstore'), await creaVoce('aree', 'Nord'));
    // Ogni scrittura si fa aspettare: senza un'attesa fra le due, entrambe troverebbero l'indirizzo mancante
    const crea = IndirizzoWeb.create.bind(IndirizzoWeb);
    const lenta = vi.spyOn(IndirizzoWeb, 'create').mockImplementation(async (...argomenti) => {
      await new Promise(fatto => setTimeout(fatto, 200));
      return crea(...argomenti);
    });
    try {
      await Promise.all([assicuraIndirizzi(idGdo), assicuraIndirizzi(idGdo)]);
    } finally {
      lenta.mockRestore();
    }
    expect(await indirizzi()).toEqual(['superstore/nord']);
  });

  it('nomi che danno lo stesso percorso prendono un suffisso', async () => {
    const nord = await creaVoce('aree', 'Nord');
    for (const nome of ['Superstore', 'SUPERSTORE!', 'Superstòre']) await combina(await creaVoce('canali', nome), nord);
    await assicuraIndirizzi(idGdo);
    expect(await indirizzi()).toEqual(['superstore/nord', 'superstore/nord-2', 'superstore/nord-3']);
  });

  it('un\'insegna o un\'area che ne raggruppa altre non ha un indirizzo', async () => {
    const [superstore, city, nord, sud] = [
      await creaVoce('canali', 'Superstore'), await creaVoce('canali', 'City'), await creaVoce('aree', 'Nord'), await creaVoce('aree', 'Sud'),
    ];
    await combina(superstore, nord);
    await combina(await creaVoce('canali', 'Superstore e City', { membri: [superstore, city] }), nord);
    await combina(superstore, await creaVoce('aree', 'Nord e Sud', { membri: [nord, sud] }));
    await assicuraIndirizzi(idGdo);
    expect(await indirizzi()).toEqual(['superstore/nord']);
  });

  it('il percorso nuovo diventa il principale, il vecchio resta alla stessa combinazione e puo\' tornare', async () => {
    const nord = await creaVoce('aree', 'Nord');
    await combina(await creaVoce('canali', 'Superstore'), nord);
    await assicuraIndirizzi(idGdo);
    const id = await idDi('superstore/nord');

    await cambiaPercorso(idGdo, id, 'superstore/nord-italia');
    expect(await indirizzi()).toEqual(['superstore/nord (vecchio)', 'superstore/nord-italia']);

    // Con l'id di prima, come da una pagina aperta prima del cambio: si lavora sulla stessa combinazione
    await cambiaPercorso(idGdo, id, 'super/nord');
    expect(await indirizzi()).toEqual(['super/nord', 'superstore/nord (vecchio)', 'superstore/nord-italia (vecchio)']);

    await cambiaPercorso(idGdo, await idDi('super/nord'), 'superstore/nord');
    expect(await indirizzi()).toEqual(['super/nord (vecchio)', 'superstore/nord', 'superstore/nord-italia (vecchio)']);

    // Lo stesso percorso di adesso non cambia niente, e chi ha gia' un indirizzo non ne riceve un altro
    await cambiaPercorso(idGdo, await idDi('superstore/nord'), 'superstore/nord');
    await assicuraIndirizzi(idGdo);
    expect(await indirizzi()).toEqual(['super/nord (vecchio)', 'superstore/nord', 'superstore/nord-italia (vecchio)']);
  });

  it('un percorso di un\'altra combinazione, anche vecchio, e\' rifiutato e non cambia niente', async () => {
    const nord = await creaVoce('aree', 'Nord');
    await combina(await creaVoce('canali', 'Superstore'), nord);
    await combina(await creaVoce('canali', 'City'), nord);
    await assicuraIndirizzi(idGdo);
    await cambiaPercorso(idGdo, await idDi('city/nord'), 'citta/nord');
    const prima = await indirizzi();

    const superstore = await idDi('superstore/nord');
    for (const occupato of ['citta/nord', 'city/nord']) {
      await expect(cambiaPercorso(idGdo, superstore, occupato)).rejects.toMatchObject({ name: 'BusinessError', message: expect.stringContaining(`/offerte/${occupato}`) });
    }
    expect(await indirizzi()).toEqual(prima);

    // Una combinazione nuova con quel nome prende il suffisso: il vecchio QR resta di chi lo ha stampato
    await combina(await creaVoce('canali', 'City'), nord);
    await assicuraIndirizzi(idGdo);
    expect(await indirizzi()).toContain('city/nord-2');
  });

  it('un indirizzo di un\'altra GDO non si trova', async () => {
    await combina(await creaVoce('canali', 'Superstore'), await creaVoce('aree', 'Nord'));
    await assicuraIndirizzi(idGdo);
    const altraGdo = await creaGdo('Altra GDO');
    for (const id of [await idDi('superstore/nord'), 'non-un-id']) {
      await expect(cambiaPercorso(altraGdo, id, 'super/nord')).rejects.toMatchObject({ name: 'NotFoundError' });
    }
    expect(await indirizzi()).toEqual(['superstore/nord']);
  });
});
