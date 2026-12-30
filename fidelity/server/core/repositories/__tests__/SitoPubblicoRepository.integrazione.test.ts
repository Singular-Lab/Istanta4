import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it, vi } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaGdo, creaKitRuntime, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import { EdizioneWeb, IndirizzoWeb, RitoccoWeb, VolantinoWeb } from '../../models';
import { VesteWeb } from '../../models/vesti_web';
import { lettura } from '../../sitoPubblico/__tests__/dati';
import * as vesteWeb from '../VesteWebRepository';
import {
  contenutoEdizione, haAvutoEdizioni, indirizziDelSito, ritocchiDeiVolantini, trovaIndirizzo, vesteDelVolantino, volantiniDelSito,
} from '../SitoPubblicoRepository';

// Le letture del sito delle offerte su PostgreSQL: quali volantini si possono vedere, e gli indirizzi.
const OGGI = '2027-01-10';

describeConDatabase('letture del sito delle offerte', () => {
  usaDatabase();

  let idGdo: string;

  beforeEach(async () => {
    await svuotaTabelle('edizioni_web', 'indirizzi_web', 'ritocchi_web', 'volantini_web', 'runtime_kit', 'promo', 'aree', 'canali', 'gdo');
    idGdo = await creaGdo('GDO di prova');
  });

  /** Dalle 23:00 UTC del 4 gennaio alle 23:00 UTC del 17: a Roma dal 5 al 18, che finisce a mezzanotte. */
  const kitDelPeriodo = (opzioni: Parameters<typeof creaKitRuntime>[0] = {}) => creaKitRuntime({
    idGdo, validitaDal: new Date('2027-01-04T23:00:00Z'), validitaAl: new Date('2027-01-17T23:00:00Z'), ...opzioni,
  });

  const creaEdizione = async (kit: KitDiProva, versione = 1): Promise<string> => (await EdizioneWeb.create({
    id_runtime_kit: kit.idRuntime, versione, id_gdo: kit.idGdo, id_promo: kit.idPromo, id_canale: kit.idCanale, id_area: kit.idArea, origine: 'pubblicazione',
    contenuto: { formato: 1, insegna: 'Superstore', area: `Versione ${versione}`, improntaPdf: '0123456789abcdef', proporzioni: [], offerte: [] },
    privato: { idPdf: 'pdf-1', chiavi: {}, semaforo: { colore: 'verde' } }, impronta: `impronta-${versione}`,
  })).id;

  const idVisti = async (oggi = OGGI) => (await volantiniDelSito(idGdo, oggi)).map(({ idKit }) => idKit);

  it('un volantino ha le date di Roma, l\'anticipo e la sua ultima edizione', async () => {
    const kit = await kitDelPeriodo({ offsetVisibilita: 3 });
    await creaEdizione(kit, 1);
    const ultima = await creaEdizione(kit, 2);
    await VolantinoWeb.create({ id_runtime_kit: kit.idRuntime, nome_sito: 'Speciale cucina', in_evidenza: true });

    const atteso = {
      idKit: kit.idRuntime, idCanale: kit.idCanale, idArea: kit.idArea, idPromo: kit.idPromo, idFormato: kit.idFormato, idEdizione: ultima,
      dal: '2027-01-05', al: '2027-01-18', visibileDal: '2027-01-02', nomeSito: 'Speciale cucina', inEvidenza: true, versioneVeste: null,
    };
    expect(await volantiniDelSito(idGdo, OGGI)).toEqual([atteso]);
    expect(await volantiniDelSito(idGdo, OGGI, { idKit: kit.idRuntime })).toEqual([atteso]);
    expect(await volantiniDelSito(idGdo, OGGI, { idCanale: kit.idCanale, idArea: kit.idArea })).toEqual([atteso]);
    expect(await volantiniDelSito(idGdo, OGGI, { idKit: randomUUID() })).toEqual([]);
    expect(await volantiniDelSito(idGdo, OGGI, { idCanale: kit.idCanale, idArea: randomUUID() })).toEqual([]);
  });

  it('l\'ultimo giorno si vede ancora, il giorno dopo no', async () => {
    const kit = await kitDelPeriodo();
    await creaEdizione(kit);
    expect(await idVisti('2027-01-18')).toEqual([kit.idRuntime]);
    expect(await idVisti('2027-01-19')).toEqual([]);
  });

  it('non c\'e\' senza edizione, ritirato, non pubblicato, disattivo, di una promozione eliminata o di un\'altra GDO', async () => {
    const buono = await kitDelPeriodo();
    const [ritirato, disattivo] = [await kitDelPeriodo(), await kitDelPeriodo()];
    const altri = [
      await kitDelPeriodo({ statoLavorazione: 'IN_REVISIONE' }), await kitDelPeriodo({ statoPromo: 'ELIMINATA' }), await kitDelPeriodo({ idGdo: await creaGdo('Altra GDO') }),
    ];
    await kitDelPeriodo();
    for (const kit of [buono, ritirato, disattivo, ...altri]) await creaEdizione(kit);
    expect((await idVisti()).sort()).toEqual([buono.idRuntime, ritirato.idRuntime, disattivo.idRuntime].sort());

    await VolantinoWeb.create({ id_runtime_kit: ritirato.idRuntime, ritirato_il: new Date() });
    await sequelize.query(`UPDATE runtime_kit SET stato = 'DISATTIVO' WHERE id = :id`, { replacements: { id: disattivo.idRuntime } });
    expect(await idVisti()).toEqual([buono.idRuntime]);
  });

  it('non c\'e\' per un\'insegna o un\'area che ne raggruppa altre', async () => {
    const kit = await kitDelPeriodo();
    await creaEdizione(kit);
    await sequelize.query('UPDATE canali SET membri_canali = CAST(ARRAY[:a, :b] AS uuid[]) WHERE id_canali = :id', { replacements: { a: randomUUID(), b: randomUUID(), id: kit.idCanale } });
    expect(await idVisti()).toEqual([]);
  });

  it('un indirizzo si trova dal percorso di adesso, da uno vecchio, dall\'id e dalla combinazione', async () => {
    const kit = await kitDelPeriodo();
    const comune = { id_gdo: idGdo, id_canale: kit.idCanale, id_area: kit.idArea };
    await IndirizzoWeb.create({ ...comune, percorso: 'superstore/vecchio', principale: false });
    const { id } = await IndirizzoWeb.create({ ...comune, percorso: 'superstore/toscana', principale: true });

    const atteso = { id, idCanale: kit.idCanale, idArea: kit.idArea, insegna: 'Superstore', area: 'Toscana', percorso: 'superstore/toscana' };
    for (const cerca of [{ percorso: 'superstore/toscana' }, { percorso: 'superstore/vecchio' }, { id }, { idCanale: kit.idCanale, idArea: kit.idArea }]) {
      expect(await trovaIndirizzo(idGdo, cerca)).toEqual(atteso);
    }
    expect(await indirizziDelSito(idGdo)).toEqual([atteso]);
    expect(await trovaIndirizzo(idGdo, { percorso: 'superstore/niente' })).toBeNull();
    expect(await trovaIndirizzo(await creaGdo('Altra GDO'), { percorso: 'superstore/toscana' })).toBeNull();
  });

  it('l\'insegna e l\'area hanno avuto un volantino anche quando il kit non c\'e\' piu\'', async () => {
    const kit = await kitDelPeriodo();
    const cifre = kit.idRuntime.slice(0, 8);
    expect(await haAvutoEdizioni(idGdo, kit.idCanale, kit.idArea)).toBe(false);
    await creaEdizione(kit);
    await sequelize.query('DELETE FROM runtime_kit WHERE id = :id', { replacements: { id: kit.idRuntime } });

    expect(await haAvutoEdizioni(idGdo, kit.idCanale, kit.idArea)).toBe(true);
    expect(await haAvutoEdizioni(idGdo, kit.idCanale, kit.idArea, cifre)).toBe(true);
    expect(await haAvutoEdizioni(idGdo, kit.idCanale, kit.idArea, cifre === '00000000' ? '11111111' : '00000000')).toBe(false);
    expect(await haAvutoEdizioni(idGdo, kit.idCanale, randomUUID())).toBe(false);
  });

  it('i ritocchi si leggono per kit', async () => {
    const [kit, altro] = [await kitDelPeriodo(), await kitDelPeriodo()];
    await RitoccoWeb.create({ id_runtime_kit: kit.idRuntime, chiave_prodotto: 'pasta', tipo: 'nota', valore: 'Solo il sabato' });
    await RitoccoWeb.create({ id_runtime_kit: kit.idRuntime, chiave_prodotto: 'olio', tipo: 'nascondi', valore: null });

    expect(await ritocchiDeiVolantini([kit.idRuntime, altro.idRuntime])).toEqual(new Map([
      [kit.idRuntime, [{ chiave: 'olio', tipo: 'nascondi', valore: null }, { chiave: 'pasta', tipo: 'nota', valore: 'Solo il sabato' }]],
    ]));
    expect(await ritocchiDeiVolantini([])).toEqual(new Map());
  });

  it('la lettura del PDF resta in memoria finche\' la sua riga non cambia; senza versione si rilegge', async () => {
    const kit = await kitDelPeriodo();
    await creaEdizione(kit);
    const [chi, impronta] = [{ id_runtime_kit: kit.idRuntime, impronta_pdf: '0123456789abcdef' }, '0123456789abcdef'];
    const versione = async () => (await volantiniDelSito(idGdo, OGGI))[0].versioneVeste;
    const letture = vi.spyOn(vesteWeb, 'vestiDeiKit');
    expect(await vesteDelVolantino(kit.idRuntime, impronta, await versione())).toBeNull();
    expect(letture).not.toHaveBeenCalled();

    // Presa ma non ancora letta: non c'e' niente da usare
    await VesteWeb.create({ ...chi, id_gdo: idGdo, stato: 'in-lettura' });
    const prima = await versione();
    expect(prima).toMatch(/^0123456789abcdef:\d+$/);
    expect(await vesteDelVolantino(kit.idRuntime, impronta, prima)).toBeNull();

    await VesteWeb.update({ stato: 'certa', lettura: lettura(), letta_il: new Date() }, { where: chi });
    const dopo = await versione();
    expect(dopo).not.toBe(prima);
    letture.mockClear();
    const [letta, insieme] = await Promise.all([vesteDelVolantino(kit.idRuntime, impronta, dopo), vesteDelVolantino(kit.idRuntime, impronta, dopo)]);
    expect(letta).toEqual({ certa: true, lettura: lettura() });
    expect(insieme).toBe(letta);
    expect(letture).toHaveBeenCalledTimes(1);

    expect(await vesteDelVolantino(kit.idRuntime, impronta)).toEqual(letta);
    expect(letture).toHaveBeenCalledTimes(2);
  });

  it('la lettura di un PDF riesportato ma non ancora sul sito non si vede', async () => {
    const kit = await kitDelPeriodo();
    await creaEdizione(kit);
    await VesteWeb.create({ id_runtime_kit: kit.idRuntime, impronta_pdf: 'fedcba9876543210', id_gdo: idGdo, stato: 'certa', lettura: lettura(), letta_il: new Date() });
    const [{ versioneVeste }] = await volantiniDelSito(idGdo, OGGI);
    expect(await vesteDelVolantino(kit.idRuntime, '0123456789abcdef', versioneVeste)).toBeNull();
    expect(await vesteDelVolantino(kit.idRuntime, '0123456789abcdef')).toBeNull();
  });

  it('il contenuto di un\'edizione si legge dal database una volta sola, una lettura fallita si riprova', async () => {
    const kit = await kitDelPeriodo();
    const idEdizione = await creaEdizione(kit);
    const lettura = vi.spyOn(EdizioneWeb, 'findByPk');
    lettura.mockRejectedValueOnce(new Error('database fermo'));
    await expect(contenutoEdizione(idEdizione)).rejects.toThrow('database fermo');
    lettura.mockClear();

    const [prima, insieme] = await Promise.all([contenutoEdizione(idEdizione), contenutoEdizione(idEdizione)]);
    expect(prima).toMatchObject({ idKit: kit.idRuntime, contenuto: { area: 'Versione 1' }, privato: { idPdf: 'pdf-1' } });
    expect(insieme).toBe(prima);
    expect(await contenutoEdizione(idEdizione)).toBe(prima);
    expect(lettura).toHaveBeenCalledTimes(1);

    // Oltre il tetto se ne va quella usata meno di recente
    const altre = [];
    for (let versione = 2; versione <= 61; versione += 1) altre.push(await creaEdizione(kit, versione));
    for (const id of altre) await contenutoEdizione(id);
    lettura.mockClear();
    await contenutoEdizione(altre[59]);
    expect(lettura).not.toHaveBeenCalled();
    await contenutoEdizione(idEdizione);
    expect(lettura).toHaveBeenCalledTimes(1);
  });
});
