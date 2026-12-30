import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaGdo, creaKitRuntime, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import { IndirizzoWeb } from '../../models';
import { CHIAVE_PRESENZE_VOLANTINI, CHIAVE_RETTIFICHE_VOLANTINI } from '../../utils/metadatiPuntoVendita';
import { negoziDelSito, negozioNelVolantino } from '../NegoziWebRepository';

// I punti vendita del sito delle offerte su PostgreSQL: chi ha una pagina, e in quali volantini c'e'.
describeConDatabase('punti vendita del sito delle offerte', () => {
  usaDatabase();

  let idGdo: string;
  let kit: KitDiProva;

  beforeEach(async () => {
    await svuotaTabelle('punti_vendita_volantino', 'punti_vendita', 'combinazione_canale_area', 'indirizzi_web', 'runtime_kit', 'promo', 'aree', 'canali', 'gdo');
    idGdo = await creaGdo('GDO di prova');
    kit = await creaKitRuntime({ idGdo });
  });

  const conIndirizzo = async ({ idCanale, idArea }: KitDiProva, percorso: string, principale = true) =>
    IndirizzoWeb.create({ id_gdo: idGdo, id_canale: idCanale, id_area: idArea, percorso, principale });

  const creaCombinazione = async ({ idCanale, idArea }: Pick<KitDiProva, 'idCanale' | 'idArea'>): Promise<string> => {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO combinazione_canale_area (id_combinazione_canale_area, id_gdo_combinazione_canale_area, id_canale_combinazione_canale_area,
         id_area_combinazione_canale_area, stato_combinazione_canale_area)
       VALUES (:id, :idGdo, :idCanale, :idArea, 'ATTIVO')`,
      { replacements: { id, idGdo, idCanale, idArea } }
    );
    return id;
  };

  const creaNegozio = async (combinazione: string, altro: { id?: string; nome?: string; via?: string; citta?: string; gdo?: string; meta?: object } = {}): Promise<string> => {
    const { id = randomUUID(), nome = 'Via Roma', via = 'Via Roma 1', citta = 'Prova', gdo = idGdo, meta = {} } = altro;
    await sequelize.query(
      `INSERT INTO punti_vendita (id_puntivendita, nome_puntivendita, indirizzo_puntivendita, citta_puntivendita, cap_puntivendita, id_gdo_puntivendita,
         id_combinazione_canale_area_puntivendita, meta_puntivendita, createdat, updatedat)
       VALUES (:id, :nome, :via, :citta, '00000', :gdo, :combinazione, CAST(:meta AS jsonb), now(), now())`,
      { replacements: { id, nome, via, citta, gdo, combinazione, meta: JSON.stringify(meta) } }
    );
    return id;
  };

  const nomi = async (...argomenti: Parameters<typeof negoziDelSito>) => (await negoziDelSito(...argomenti)).map(({ nome }) => nome);

  it('hanno l\'insegna e l\'area della loro combinazione, in ordine di localita\' e nome', async () => {
    const altro = await creaKitRuntime({ idGdo });
    await conIndirizzo(kit, 'superstore/toscana');
    await conIndirizzo(kit, 'superstore/vecchio', false);
    await conIndirizzo(altro, 'superstore/altrove');
    const [combinazione, altrove] = [await creaCombinazione(kit), await creaCombinazione(altro)];
    const id = await creaNegozio(combinazione, { nome: ' Corso Verdi ', via: 'Corso Verdi 2', citta: 'Collina' });
    await creaNegozio(combinazione, { nome: 'viale Milano', citta: 'collina', via: '' });
    await creaNegozio(altrove, { nome: 'Al mare', citta: 'Arenile' });

    expect(await nomi(idGdo)).toEqual(['Al mare', 'Corso Verdi', 'viale Milano']);
    const [verdi, milano, ...altri] = await negoziDelSito(idGdo, { idCanale: kit.idCanale, idArea: kit.idArea });
    expect(verdi).toEqual({ id, nome: 'Corso Verdi', indirizzo: 'Corso Verdi 2, Collina', idCanale: kit.idCanale, idArea: kit.idArea, insegna: 'Superstore', area: 'Toscana' });
    expect(milano.indirizzo).toBe('collina');
    expect(altri).toEqual([]);
    expect(await nomi(idGdo, { cifre: id.slice(0, 8) })).toEqual(['Corso Verdi']);
    expect(await nomi(idGdo, { cifre: 'zzzzzzzz' })).toEqual([]);
  });

  it('due con le stesse cifre si trovano tutti e due: chi chiede vede che non bastano', async () => {
    await conIndirizzo(kit, 'superstore/toscana');
    const combinazione = await creaCombinazione(kit);
    for (const [fine, nome] of [['1', 'Primo'], ['2', 'Secondo']]) await creaNegozio(combinazione, { id: `a1b2c3d4-0000-4000-8000-00000000000${fine}`, nome });
    expect(await nomi(idGdo, { cifre: 'a1b2c3d4' })).toEqual(['Primo', 'Secondo']);
  });

  it('non ci sono senza un indirizzo del sito, di un\'altra GDO o di un\'insegna che ne raccoglie altre', async () => {
    const [proxy, senzaIndirizzo] = [await creaKitRuntime({ idGdo }), await creaKitRuntime({ idGdo })];
    await conIndirizzo(kit, 'superstore/toscana');
    await conIndirizzo(proxy, 'superstore/tutte');
    await conIndirizzo(senzaIndirizzo, 'superstore/solo-vecchio', false);
    await sequelize.query('UPDATE canali SET membri_canali = CAST(ARRAY[:a, :b] AS uuid[]) WHERE id_canali = :id', { replacements: { a: randomUUID(), b: randomUUID(), id: proxy.idCanale } });
    await creaNegozio(await creaCombinazione(proxy), { nome: 'Di un proxy' });
    await creaNegozio(await creaCombinazione(senzaIndirizzo), { nome: 'Senza indirizzo' });
    const combinazione = await creaCombinazione(kit);
    await creaNegozio(combinazione, { nome: 'Di un\'altra GDO', gdo: await creaGdo('Altra GDO') });
    await creaNegozio(combinazione, { nome: 'Buono' });

    expect(await nomi(idGdo)).toEqual(['Buono']);
    expect(await nomi(await creaGdo('Terza GDO'))).toEqual([]);
  });

  it('un volantino con un elenco vale per chi c\'e\', senza elenco per tutti, e le rettifiche vincono', async () => {
    const [conElenco, daAbbinare] = [await creaKitRuntime({ stessaCombinazioneDi: kit }), await creaKitRuntime({ stessaCombinazioneDi: kit })];
    const combinazione = await creaCombinazione(kit);
    const mappa = (chiave: string, { idRuntime }: KitDiProva) => ({ meta: { [chiave]: { [idRuntime]: { il: '2027-01-10' } } } });
    const [presente, assente, aggiunto, tolto, toltoDaTutti] = [
      await creaNegozio(combinazione), await creaNegozio(combinazione), await creaNegozio(combinazione, mappa(CHIAVE_PRESENZE_VOLANTINI, conElenco)),
      await creaNegozio(combinazione, mappa(CHIAVE_RETTIFICHE_VOLANTINI, conElenco)), await creaNegozio(combinazione, mappa(CHIAVE_RETTIFICHE_VOLANTINI, kit)),
    ];
    for (const [{ idRuntime, idPromo }, idPuntoVendita] of [[conElenco, presente], [conElenco, tolto], [conElenco, null], [daAbbinare, null]] as Array<[KitDiProva, string | null]>) {
      await sequelize.query(
        `INSERT INTO punti_vendita_volantino (id, id_gdo, id_kit_runtime, id_promo, posizione, riga, id_punto_vendita) VALUES (:id, :idGdo, :idRuntime, :idPromo, 1, 'Prova', :idPuntoVendita)`,
        { replacements: { id: randomUUID(), idGdo, idRuntime, idPromo, idPuntoVendita } }
      );
    }

    const nelVolantino = (idKit: string) => Promise.all([presente, assente, aggiunto, tolto, toltoDaTutti].map(id => negozioNelVolantino(id, idKit)));
    expect(await nelVolantino(conElenco.idRuntime.toUpperCase())).toEqual([true, false, true, false, false]);
    expect(await nelVolantino(kit.idRuntime)).toEqual([true, true, true, true, false]);
    expect(await nelVolantino(daAbbinare.idRuntime)).toEqual([true, true, true, true, true]);
  });
});
