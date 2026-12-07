import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { STATO_PROMO } from '../../../../lib/enums';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaGdo, creaKitRuntime, type KitDiProva } from '../../../__tests__/integrazione/dati';
import type { IAgenziaLib } from '../../agenzia_lib/types';
import { sequelize } from '../../db/SequelizeConnector';
import type { IConfigService } from '../../interfaces/IConfigService';
import type { IIstantaService } from '../../interfaces/IIstantaService';
import type { IWebPliantService } from '../../interfaces/IWebPliantService';
import { PromoRepository } from '../../repositories/PromoRepository';
import { PromoService } from '../PromoService';
import { getAllPromoDiPrima, getAllPromoStoricoDiPrima } from './promoElenchiDiPrima';

// GET /api/promo, /api/promo/storico e /api/promo/filtered su PostgreSQL vero: la risposta e' quella
// di prima, byte per byte, ma con un numero di query che non cresce con le promo (prima: 1 query
// per le promo, poi per ognuna i kit interi e, senza kit, i tracciati).

/** "Adesso" fisso: is_active, is_expired e i giorni dipendono dall'ora della richiesta. */
const ADESSO = new Date('2026-10-15T10:00:00Z');
const giorno = (data: string, ora = '00:00') => new Date(`${data}T${ora}:00Z`);

interface PromoDiProva {
  id: string;
  idGdo: string;
}

/** Promo scritta con un INSERT esplicito, compresi menabo_layout e meta che le risposte non usano. */
async function creaPromo(idGdo: string, dati: {
  nome: string;
  stato: STATO_PROMO;
  registrata: Date;
  dal?: Date;
  al?: Date;
  scadenza?: Date | null;
  context?: unknown;
}): Promise<PromoDiProva> {
  const id = randomUUID();
  await sequelize.query(
    `INSERT INTO "promo" ("id_promo", "nome_promo", "data_registrazione", "validita_dal", "validita_al", "data_scadenza",
       "offset_visibilita", "stato", "context", "menabo_layout", "meta", "gdo", "createdat", "updatedat")
     VALUES (:id, :nome, :registrata, :dal, :al, :scadenza, 1, :stato, :context, :menabo, :meta, :gdo, :registrata, :registrata)`,
    {
      replacements: {
        id, nome: dati.nome, registrata: dati.registrata, dal: dati.dal ?? giorno('2026-10-05'), al: dati.al ?? giorno('2026-10-20'),
        scadenza: dati.scadenza === undefined ? giorno('2026-10-04') : dati.scadenza, stato: dati.stato,
        context: JSON.stringify(dati.context ?? []), gdo: idGdo,
        menabo: JSON.stringify({ divisioni: [{ nome: 'Pagina 1' }] }), meta: JSON.stringify({ nota: 'solo in Fidelity' }),
      },
    }
  );
  return { id, idGdo };
}

/** Kit runtime della promo: il primo crea area, canale, formato e design, gli altri li riusano. */
async function aggiungiKit(promo: PromoDiProva, quanti: number): Promise<void> {
  const destinazione = { idGdo: promo.idGdo, idPromo: promo.id };
  const primo: KitDiProva = await creaKitRuntime({ promo: destinazione });
  for (let i = 1; i < quanti; i++) {
    await creaKitRuntime({ promo: destinazione, stessaCombinazioneDi: primo });
  }
}

async function creaTracciato(idPromo: string): Promise<void> {
  await sequelize.query(
    `INSERT INTO "tracciati" ("id_tracciati", "id_promo_tracciati", "context_tracciati", "filename_tracciati", "blobfile_tracciati", "createdat", "updatedat")
     VALUES (:id, :idPromo, :context, :nome, :blob, :adesso, :adesso)`,
    { replacements: { id: randomUUID(), idPromo, context: '{}', nome: 'tracciato.csv', blob: Buffer.from('codice;prezzo'), adesso: ADESSO } }
  );
}

/** Le query SQL eseguite da `esegui`, nell'ordine in cui finiscono. */
async function conQuery<T>(esegui: () => Promise<T>): Promise<{ risultato: T; query: string[] }> {
  const query: string[] = [];
  const nome = `conta-query-${randomUUID()}`;
  sequelize.addHook('afterQuery', nome, (_opzioni, eseguita) => {
    query.push(String((eseguita as unknown as { sql?: string }).sql));
  });
  try {
    return { risultato: await esegui(), query };
  } finally {
    sequelize.removeHook('afterQuery', nome);
  }
}

/** Una query per le promo, senza le colonne che le risposte non usano, e due conteggi raggruppati. */
function verificaTreQuery(query: string[]): void {
  expect(query).toHaveLength(3);
  const [promo, ...conteggi] = query;
  expect(promo).toMatch(/FROM "promo"/);
  expect(promo).not.toMatch(/menabo_layout|"meta"/);
  // Kit e tracciati contati per promo, in parallelo: l'ordine di arrivo non conta
  expect(conteggi.map(q => (/FROM "(\w+)"/.exec(q) ?? [])[1]).sort()).toEqual(['runtime_kit', 'tracciati']);
  expect(conteggi.every(q => /count\(/i.test(q) && /GROUP BY/.test(q))).toBe(true);
}

describeConDatabase('PromoService: elenchi delle promo su PostgreSQL', () => {
  usaDatabase();
  const repository = new PromoRepository();
  const service = new PromoService(
    {} as IWebPliantService,
    {} as IIstantaService,
    repository,
    {} as IAgenziaLib,
    {} as IConfigService
  );
  let numero = 0;

  beforeEach(async () => {
    numero = 0;
    await svuotaTabelle('gdo', 'promo', 'formati');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ADESSO);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * Promo di ogni stato, con e senza kit o tracciati, scadenza nulla e context che non e' un elenco.
   * Nome e data di registrazione sono diversi per ogni promo: l'ordine delle risposte non dipende
   * dai pareggi.
   */
  async function creaPromoDiOgniTipo(idGdo: string, quante: number): Promise<void> {
    const stati = [STATO_PROMO.IN_LAVORAZIONE, STATO_PROMO.VALIDA, STATO_PROMO.ARCHIVIATA, STATO_PROMO.VALIDA_CON_ERRORI, STATO_PROMO.ELIMINATA];
    for (let i = 0; i < quante; i++) {
      numero++;
      const promo = await creaPromo(idGdo, {
        nome: `Promo ${String(numero).padStart(3, '0')}`,
        stato: stati[i % stati.length],
        registrata: new Date(giorno('2026-09-01').getTime() + numero * 3_600_000),
        scadenza: i % 4 === 3 ? null : undefined,
        context: i % 3 === 2 ? { non: 'un elenco' } : [{ nome_field: 'canale', titolo_field: 'Canale', valore: `C${i}` }],
      });
      if (i % 3 === 0) await aggiungiKit(promo, 1 + (i % 2));
      if (i % 2 === 1) await creaTracciato(promo.id);
    }
  }

  it('getAllPromo esegue sempre 3 query e risponde come prima, byte per byte', async () => {
    const idGdo = await creaGdo();
    await creaPromoDiOgniTipo(idGdo, 2);
    const conPoche = await conQuery(() => service.getAllPromo());

    await creaPromoDiOgniTipo(idGdo, 12);
    const conTante = await conQuery(() => service.getAllPromo());
    const diPrima = await conQuery(() => getAllPromoDiPrima(repository));

    expect(conPoche.risultato).toHaveLength(2);
    expect(conTante.risultato).toHaveLength(14);
    verificaTreQuery(conPoche.query);
    verificaTreQuery(conTante.query);
    // Prima: le promo, i kit di ognuna, i tracciati di quelle senza kit
    expect(diPrima.query.length).toBeGreaterThan(14);
    expect(diPrima.query.some(q => /menabo_layout/.test(q))).toBe(true);
    expect(JSON.stringify(conTante.risultato)).toBe(JSON.stringify(diPrima.risultato));
    // Dati veri, non solo uguali: kit contati, eliminabile solo senza kit e senza tracciati
    expect(conTante.risultato.some(p => (p.numero_kit_collegati ?? 0) === 2)).toBe(true);
    expect(conTante.risultato.filter(p => p.is_deletable).length).toBeGreaterThan(0);
    expect(conTante.risultato.filter(p => !p.is_deletable).length).toBeGreaterThan(0);
  });

  it('getAllPromo senza promo risponde [] con una sola query', async () => {
    const { risultato, query } = await conQuery(() => service.getAllPromo());

    expect(risultato).toEqual([]);
    expect(query).toHaveLength(1);
  });

  it('getAllPromoStorico esegue sempre 3 query, con le chiavi nel suo ordine e il context com e nel database', async () => {
    const idGdo = await creaGdo();
    await creaPromoDiOgniTipo(idGdo, 3);
    const conPoche = await conQuery(() => service.getAllPromoStorico());

    await creaPromoDiOgniTipo(idGdo, 15);
    const conTante = await conQuery(() => service.getAllPromoStorico());
    const diPrima = await conQuery(() => getAllPromoStoricoDiPrima(repository));

    expect(conPoche.risultato.length).toBeGreaterThan(0);
    expect(conTante.risultato.length).toBeGreaterThan(conPoche.risultato.length);
    verificaTreQuery(conPoche.query);
    verificaTreQuery(conTante.query);
    expect(conTante.query[0]).toMatch(/ORDER BY/);
    expect(diPrima.query.length).toBeGreaterThan(conTante.risultato.length);
    expect(JSON.stringify(conTante.risultato)).toBe(JSON.stringify(diPrima.risultato));
    // Solo valide, valide con errori e archiviate; un context che non e' un elenco resta com'e'
    expect(new Set(conTante.risultato.map(p => p.stato))).toEqual(new Set([STATO_PROMO.VALIDA, STATO_PROMO.ARCHIVIATA, STATO_PROMO.VALIDA_CON_ERRORI]));
    expect(conTante.risultato.some(p => !Array.isArray(p.context))).toBe(true);
    expect(Object.keys(conTante.risultato[0]).slice(0, 4)).toEqual(['id', 'nome', 'data_scadenza', 'data_registrazione']);
  });

  it('getAllPromoStorico senza promo dello storico risponde [] con una sola query', async () => {
    const idGdo = await creaGdo();
    await creaPromo(idGdo, { nome: 'In lavorazione', stato: STATO_PROMO.IN_LAVORAZIONE, registrata: giorno('2026-10-10') });

    const { risultato, query } = await conQuery(() => service.getAllPromoStorico());

    expect(risultato).toEqual([]);
    expect(query).toHaveLength(1);
  });

  it('getAllPromoFiltered conta kit e tracciati della pagina con due query, come le promo di prima', async () => {
    const idGdo = await creaGdo();
    await creaPromoDiOgniTipo(idGdo, 9);

    const { risultato, query } = await conQuery(() => service.getAllPromoFiltered({ pageSize: 50, sortBy: 'nome', sortDirection: 'asc' }));
    const diPrima = (await getAllPromoDiPrima(repository)).sort((a, b) => (a.nome < b.nome ? -1 : 1));

    expect(risultato.totalItems).toBe(9);
    // Promo della pagina e totale, poi i due conteggi raggruppati
    expect(query).toHaveLength(4);
    expect(query.filter(q => /FROM "promo"/.test(q)).every(q => !/menabo_layout|"meta"/.test(q))).toBe(true);
    expect(query.filter(q => /GROUP BY/.test(q))).toHaveLength(2);
    expect(JSON.stringify(risultato.promos)).toBe(JSON.stringify(diPrima));
  });
});
