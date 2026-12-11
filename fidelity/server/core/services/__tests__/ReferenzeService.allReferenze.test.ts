import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IWebPliantService } from '../../interfaces/IWebPliantService';
import { Referenze } from '../../models/referenze';
import type { IPromoRepository } from '../../repositories/PromoRepository';
import { primaReferenzaPerCodice, ReferenzeService } from '../ReferenzeService';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));

// GET delle referenze (getAllReferenze): una sola referenza per codice_referenza, la prima letta.
// La deduplica era un filter con findIndex, quadratica sulle righe della tabella: ora e' un solo
// passaggio, con lo stesso risultato.

type Riga = { id: string; data_fields?: unknown };

const codiceDi = (r: Riga) => (r.data_fields as { codice_referenza?: unknown } | null | undefined)?.codice_referenza;

/** Copia congelata della deduplica di prima: il riferimento con cui confrontare quella di oggi. */
function dedupDiPrima(righe: Riga[]): Riga[] {
  return righe.filter((ref, index, self) => index === self.findIndex((t) => codiceDi(t) === codiceDi(ref)));
}

const riga = (id: string, dataFields?: unknown): Riga => (dataFields === undefined ? { id } : { id, data_fields: dataFields });

function crea(righe: Riga[]) {
  vi.spyOn(Referenze, 'findAll').mockResolvedValue(righe as unknown as Awaited<ReturnType<typeof Referenze.findAll>>);
  return new ReferenzeService({} as unknown as IPromoRepository, {} as unknown as IWebPliantService);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ReferenzeService.getAllReferenze: una referenza per codice', () => {
  it('tiene la prima riga di ogni codice, nell ordine letto dal database', async () => {
    const righe = [
      riga('a1', { codice_referenza: 'A' }),
      riga('b1', { codice_referenza: 'B' }),
      riga('a2', { codice_referenza: 'A' }),
      riga('c1', { codice_referenza: 'C' }),
      riga('b2', { codice_referenza: 'B' }),
    ];

    const risultato = await crea(righe).getAllReferenze();

    expect(risultato.map((r) => r.id)).toEqual(['a1', 'b1', 'c1']);
    // Ogni referenza resta la riga del database, con i campi che aggiunge la normalizzazione
    expect(risultato[0]).toMatchObject({ id: 'a1', data_fields: { codice_referenza: 'A' }, dataFields: { codice_referenza: 'A' } });
  });

  it('"1" e 1 sono codici diversi, come con ===', async () => {
    const righe = [
      riga('testo', { codice_referenza: '1' }),
      riga('numero', { codice_referenza: 1 }),
      riga('testo-bis', { codice_referenza: '1' }),
      riga('numero-bis', { codice_referenza: 1 }),
    ];

    const risultato = await crea(righe).getAllReferenze();

    expect(risultato.map((r) => r.id)).toEqual(['testo', 'numero']);
  });

  it('senza data_fields o senza codice resta solo la prima riga, come prima', async () => {
    const righe = [
      riga('con-codice', { codice_referenza: 'X' }),
      riga('senza-data-fields'),
      riga('data-fields-null', null),
      riga('senza-codice', { descrizione_uno: 'Pasta' }),
      riga('codice-null', { codice_referenza: null }),
      riga('codice-null-bis', { codice_referenza: null }),
    ];

    const risultato = await crea(righe).getAllReferenze();

    // undefined (assente, data_fields null o senza codice) e null sono due codici distinti
    expect(risultato.map((r) => r.id)).toEqual(['con-codice', 'senza-data-fields', 'codice-null']);
    expect(risultato.map((r) => r.id)).toEqual(dedupDiPrima(righe).map((r) => r.id));
  });

  it('nessuna riga: elenco vuoto', async () => {
    expect(await crea([]).getAllReferenze()).toEqual([]);
  });
});

describe('primaReferenzaPerCodice', () => {
  it('da lo stesso risultato della deduplica di prima, anche sui casi limite', () => {
    const oggetto = { codice: 'oggetto' };
    const righe = [
      riga('zero', { codice_referenza: 0 }),
      riga('meno-zero', { codice_referenza: -0 }),
      riga('stringa-vuota', { codice_referenza: '' }),
      riga('falso', { codice_referenza: false }),
      // NaN non e' uguale a se stesso: prima la sua riga non entrava mai
      riga('nan', { codice_referenza: Number.NaN }),
      riga('nan-bis', { codice_referenza: Number.NaN }),
      // Lo stesso oggetto e' uguale a se stesso, due oggetti uguali no
      riga('oggetto', { codice_referenza: oggetto }),
      riga('stesso-oggetto', { codice_referenza: oggetto }),
      riga('altro-oggetto', { codice_referenza: { codice: 'oggetto' } }),
      riga('data-fields-testo', 'non un oggetto'),
      riga('senza-data-fields'),
    ];

    expect(primaReferenzaPerCodice(righe)).toEqual(dedupDiPrima(righe));
    expect(primaReferenzaPerCodice(righe).map((r) => r.id)).toEqual([
      'zero', 'stringa-vuota', 'falso', 'oggetto', 'altro-oggetto', 'data-fields-testo',
    ]);
  });

  it('su molte righe con codici ripetuti coincide con la deduplica di prima', () => {
    // Generatore deterministico: lo stesso elenco a ogni esecuzione
    let seme = 7;
    const prossimo = () => {
      seme = (seme * 1103515245 + 12345) % 2147483648;
      return seme;
    };
    const codici: unknown[] = ['A', 'B', 'C', '1', 1, 2, '2', null, undefined, ''];
    const righe = Array.from({ length: 2000 }, (_, i) => {
      const scelta = prossimo() % (codici.length + 1);
      return scelta === codici.length ? riga(`r${i}`) : riga(`r${i}`, { codice_referenza: codici[scelta] });
    });

    expect(primaReferenzaPerCodice(righe)).toEqual(dedupDiPrima(righe));
  });

  it('restituisce le stesse righe, non copie', () => {
    const righe = [riga('a', { codice_referenza: 'A' })];

    expect(primaReferenzaPerCodice(righe)[0]).toBe(righe[0]);
  });
});
