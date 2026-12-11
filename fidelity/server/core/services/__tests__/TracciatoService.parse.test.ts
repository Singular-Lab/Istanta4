import * as XLSX from 'xlsx';
import { describe, expect, it, vi } from 'vitest';
import { BadRequestError, DatabaseError, NotFoundError } from '../../../../lib/errors';
import type { TracciatiAttributes } from '../../../../lib/types';
import type { ITracciatiRepository } from '../../repositories/TracciatiRepository';
import { TracciatoService } from '../TracciatoService';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Lo stato verso Istanta si legge dal database: qui ogni tracciato risulta già inviato
vi.mock('../AllineamentoIstanta', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../AllineamentoIstanta')>()),
  statoIstantaTracciati: vi.fn(async () => new Map()),
}));

/**
 * Anteprima del tracciato (GET /api/tracciati/:id/parse): l'Excel si crea in memoria con
 * SheetJS, come lo carica il marketing; nessun file binario nel repository.
 */

type ValoreFoglio = string | number | Date | null | XLSX.CellObject;
type FoglioProva = { nome: string; righe: ValoreFoglio[][]; area?: string };

function creaExcel(fogli: FoglioProva[]): Uint8Array {
  const workbook = XLSX.utils.book_new();
  for (const foglio of fogli) {
    const worksheet = XLSX.utils.aoa_to_sheet(foglio.righe);
    // Area usata dichiarata dal file, come la scrive Excel (es. B3:C4 se i dati partono da B3)
    if (foglio.area) worksheet['!ref'] = foglio.area;
    XLSX.utils.book_append_sheet(workbook, worksheet, foglio.nome);
  }
  const contenuto: unknown = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  // Il modello salva il file come Uint8Array (bytea)
  return new Uint8Array(contenuto as Buffer);
}

function creaService(righe: Record<string, Partial<TracciatiAttributes>>) {
  const repository = {
    findById: vi.fn(async (id: string) => righe[id] ?? null),
    findByPromoId: vi.fn(async () => []),
  };
  const service = new TracciatoService(repository as unknown as ITracciatiRepository);
  return { service, repository };
}

// Senza blob: la riga del tracciato non ha il file
const tracciatoConFile = (blob?: Uint8Array): Partial<TracciatiAttributes> => ({
  id_tracciati: 't1',
  id_promo_tracciati: 'promo-1',
  filename_tracciati: 'ufi.xlsx',
  ...(blob && { blobfile_tracciati: blob }),
});

async function leggi(fogli: FoglioProva[]) {
  const { service } = creaService({ t1: tracciatoConFile(creaExcel(fogli)) });
  return service.parseTracciatoById('t1');
}

describe('TracciatoService.parseTracciatoById: contenuto delle celle', () => {
  it('restituisce tutti i fogli con il loro nome, nell\'ordine del file', async () => {
    const { sheets } = await leggi([
      { nome: 'Referenze', righe: [['Codice', 'Descrizione'], ['A1', 'Pasta']] },
      { nome: 'Prezzi 2026', righe: [['Codice', 'Prezzo']] },
    ]);

    expect(sheets.map((s) => s.name)).toEqual(['Referenze', 'Prezzi 2026']);
    expect(sheets[0].rows).toEqual([['Codice', 'Descrizione'], ['A1', 'Pasta']]);
    expect(sheets[1].rows).toEqual([['Codice', 'Prezzo']]);
  });

  it('una cella vuota vale sempre null, sia assente sia con testo vuoto', async () => {
    const { sheets } = await leggi([
      { nome: 'Foglio', righe: [['Codice', 'Note', 'Prezzo'], ['A1', '', null], [null, 'x', '']] },
    ]);

    expect(sheets[0].rows).toEqual([
      ['Codice', 'Note', 'Prezzo'],
      ['A1', null, null],
      [null, 'x', null],
    ]);
  });

  it('mantiene le righe vuote in mezzo con il numero di riga del file', async () => {
    const { sheets } = await leggi([
      { nome: 'Foglio', righe: [['Codice'], [], [], ['A1']] },
    ]);

    expect(sheets[0].rows).toEqual([['Codice'], [null], [null], ['A1']]);
  });

  it('un foglio con i dati da B3 mantiene righe e colonne di Excel', async () => {
    const { sheets } = await leggi([
      { nome: 'Foglio', righe: [[], [], [null, 'Codice', 'Prezzo'], [null, 'A1', 2]], area: 'B3:C4' },
    ]);

    const righe = sheets[0].rows;
    expect(righe).toHaveLength(4);
    expect(righe[0]).toEqual([null, null, null]);
    expect(righe[2]).toEqual([null, 'Codice', 'Prezzo']);
    expect(righe[3]).toEqual([null, 'A1', '2']);
  });

  it('i numeri arrivano come testo con il loro valore', async () => {
    const { sheets } = await leggi([
      { nome: 'Foglio', righe: [[1.5, 12345, -3, 0.25]] },
    ]);

    expect(sheets[0].rows).toEqual([['1.5', '12345', '-3', '0.25']]);
  });

  it('un EAN salvato come numero mostra tutte le cifre e si trova nella sua riga', async () => {
    // Solo la riga 120 contiene l'EAN 8001234567890, salvato come numero
    const righe: ValoreFoglio[][] = Array.from({ length: 119 }, (_, i) => [`R${i + 1}`, null]);
    righe.push(['R120', 8001234567890]);

    const { sheets } = await leggi([{ nome: 'Foglio', righe }]);

    const trovate = sheets[0].rows.flatMap((riga, indice) => (riga.includes('8001234567890') ? [indice + 1] : []));
    expect(trovate).toEqual([120]);
    expect(sheets[0].rows[119]).toEqual(['R120', '8001234567890']);
  });

  it('i decimali e i numeri fino a 11 cifre restano formattati come prima', async () => {
    const { sheets } = await leggi([
      { nome: 'Foglio', righe: [[1.5, 1234567.891, 12345678901, 0.1 + 0.2]] },
    ]);

    expect(sheets[0].rows).toEqual([['1.5', '1234567.891', '12345678901', '0.3']]);
  });

  it('i codici con zeri iniziali scritti come testo restano testo', async () => {
    const { sheets } = await leggi([
      { nome: 'Foglio', righe: [['00123', '0008001234567890', '0']] },
    ]);

    expect(sheets[0].rows).toEqual([['00123', '0008001234567890', '0']]);
  });

  it('le date compaiono come gg/mm/aaaa', async () => {
    const { sheets } = await leggi([
      {
        nome: 'Foglio',
        righe: [[
          new Date(2026, 9, 28),
          // Data corta di Excel: numero seriale con il formato 14 (m/d/yy)
          { t: 'n', v: 46027, z: 'm/d/yy' },
          new Date(2026, 0, 5, 14, 30),
        ]],
      },
    ]);

    expect(sheets[0].rows).toEqual([['28/10/2026', '05/01/2026', '05/01/2026']]);
  });
});

describe('TracciatoService.parseTracciatoById: errori', () => {
  it('un tracciato inesistente è NotFoundError, non un errore del database', async () => {
    const { service } = creaService({});

    const errore = await service.parseTracciatoById('inesistente').catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(NotFoundError);
    expect(errore).not.toBeInstanceOf(DatabaseError);
  });

  it('un tracciato senza file è BadRequestError', async () => {
    const { service } = creaService({ t1: tracciatoConFile() });

    await expect(service.parseTracciatoById('t1')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('un errore imprevisto del repository resta un DatabaseError', async () => {
    const { service, repository } = creaService({});
    repository.findById.mockRejectedValueOnce(new Error('connessione persa'));

    await expect(service.parseTracciatoById('t1')).rejects.toBeInstanceOf(DatabaseError);
  });
});

describe('TracciatoService.getTracciatiByPromoId: file letti con includeJson', () => {
  const fogli: FoglioProva[] = [
    { nome: 'PROMO', righe: [['Codice', 'Descrizione'], ['A1', 'Pasta']] },
    { nome: 'NOTE', righe: [['Nota']] },
  ];

  function creaServicePerPromo(tracciati: Partial<TracciatiAttributes>[]) {
    const repository = {
      findById: vi.fn(async (id: string) => tracciati.find((t) => t.id_tracciati === id) ?? null),
      findByPromoId: vi.fn(async () => tracciati),
    };
    return new TracciatoService(repository as unknown as ITracciatiRepository);
  }

  // Il file JSON arriva come byte nel blobfile, al posto dell'xlsx
  const leggiFileJson = (file: Uint8Array) => JSON.parse(Buffer.from(file).toString('utf8'));

  it('il blobfile di ogni tracciato è il file JSON con il contenuto dell\'anteprima', async () => {
    const service = creaServicePerPromo([tracciatoConFile(creaExcel(fogli))]);

    const [tracciato] = await service.getTracciatiByPromoId('promo-1', false, true);

    expect(tracciato.blobfile).toBeInstanceOf(Uint8Array);
    const contenuto = leggiFileJson(tracciato.blobfile as Uint8Array);
    expect(contenuto).toEqual(await service.parseTracciatoById('t1'));
    expect(contenuto.sheets.map((s: { name: string }) => s.name)).toEqual(['PROMO', 'NOTE']);
    expect(tracciato.filesize).toBe(tracciato.blobfile?.length);
    expect(tracciato.filename).toBe('ufi.json');
  });

  it('con includeBlob e includeJson il blobfile è il file JSON, non l\'xlsx', async () => {
    const xlsx = creaExcel(fogli);
    const service = creaServicePerPromo([tracciatoConFile(xlsx)]);

    const [tracciato] = await service.getTracciatiByPromoId('promo-1', true, true);

    expect(tracciato.blobfile).not.toBe(xlsx);
    expect(leggiFileJson(tracciato.blobfile as Uint8Array).sheets).toHaveLength(2);
  });

  it('senza includeJson il blobfile resta l\'xlsx', async () => {
    const xlsx = creaExcel(fogli);
    const service = creaServicePerPromo([tracciatoConFile(xlsx)]);

    const [tracciato] = await service.getTracciatiByPromoId('promo-1', true);

    expect(tracciato.blobfile).toBe(xlsx);
    expect(tracciato.filesize).toBe(xlsx.length);
    expect(tracciato.filename).toBe('ufi.xlsx');
  });

  it('un tracciato senza file o illeggibile ha blobfile null e non ferma gli altri', async () => {
    // Intestazione ZIP senza il resto: SheetJS non riesce ad aprirlo
    const zipRotto = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const service = creaServicePerPromo([
      { ...tracciatoConFile(), id_tracciati: 'senza-file' },
      { ...tracciatoConFile(zipRotto), id_tracciati: 'rotto' },
      tracciatoConFile(creaExcel(fogli)),
    ]);

    const tracciati = await service.getTracciatiByPromoId('promo-1', false, true);

    // Senza file JSON resta il nome dell'xlsx, per sapere quale non si è letto
    expect(tracciati.map((t) => [t.id, t.blobfile === null, t.filename])).toEqual([
      ['senza-file', true, 'ufi.xlsx'],
      ['rotto', true, 'ufi.xlsx'],
      ['t1', false, 'ufi.json'],
    ]);
  });
});

describe('TracciatoService.getAllTracciatiPerPromo', () => {
  it('senza promo è BadRequestError, non un errore del database', async () => {
    const { service, repository } = creaService({});

    await expect(service.getAllTracciatiPerPromo('')).rejects.toBeInstanceOf(BadRequestError);
    expect(repository.findByPromoId).not.toHaveBeenCalled();
  });
});

describe('TracciatoService: il file si legge solo se va nella risposta', () => {
  // Riga letta senza il file: al suo posto la dimensione calcolata dal database (octet_length)
  const senzaFile = { id_tracciati: 't1', id_promo_tracciati: 'promo-1', filename_tracciati: 'ufi.xlsx', filesize_tracciati: 1234 };

  function creaServiceSenzaFile() {
    const repository = {
      findAll: vi.fn(async () => [senzaFile]),
      findByPromoId: vi.fn(async () => [senzaFile]),
    };
    return { service: new TracciatoService(repository as unknown as ITracciatiRepository), repository };
  }

  it('getTracciatiByPromoId senza includeBlob ne includeJson legge senza file e riporta la sua dimensione', async () => {
    const { service, repository } = creaServiceSenzaFile();

    const [tracciato] = await service.getTracciatiByPromoId('promo-1');

    expect(repository.findByPromoId).toHaveBeenCalledWith('promo-1', { conFile: false });
    expect(tracciato.filesize).toBe(1234);
    expect('blobfile' in tracciato).toBe(false);
    expect(tracciato.filename).toBe('ufi.xlsx');
  });

  it.each([
    [true, false],
    [false, true],
    [true, true],
  ])('getTracciatiByPromoId con includeBlob %s e includeJson %s legge il file', async (includeBlob, includeJson) => {
    const { service, repository } = creaServiceSenzaFile();

    await service.getTracciatiByPromoId('promo-1', includeBlob, includeJson);

    expect(repository.findByPromoId).toHaveBeenCalledWith('promo-1', { conFile: true });
  });

  it('getAllTracciati legge il file solo con includeBlob', async () => {
    const { service, repository } = creaServiceSenzaFile();

    const [senza] = await service.getAllTracciati();
    await service.getAllTracciati(true);

    expect(repository.findAll.mock.calls).toEqual([[{ conFile: false }], [{ conFile: true }]]);
    expect(senza.filesize).toBe(1234);
    expect('blobfile' in senza).toBe(false);
  });

  it('getAllTracciatiPerPromo legge sempre senza file', async () => {
    const { service, repository } = creaServiceSenzaFile();

    const [tracciato] = await service.getAllTracciatiPerPromo('promo-1');

    expect(repository.findByPromoId).toHaveBeenCalledWith('promo-1', { conFile: false });
    expect(tracciato.filesize).toBe(1234);
  });

  it('getTracciatiByFilters con la promo legge dal database solo i suoi tracciati, col file', async () => {
    const xlsx = new Uint8Array([1, 2, 3]);
    const repository = {
      findAll: vi.fn(async () => []),
      findByPromoId: vi.fn(async () => [tracciatoConFile(xlsx)]),
    };
    const service = new TracciatoService(repository as unknown as ITracciatiRepository);

    const [tracciato] = await service.getTracciatiByFilters({ promoId: 'promo-1' });

    expect(repository.findByPromoId).toHaveBeenCalledWith('promo-1');
    expect(repository.findAll).not.toHaveBeenCalled();
    expect(tracciato.blobfile).toBe(xlsx);
    expect(tracciato.filesize).toBe(3);
  });

  it('con il file letto la dimensione e quella del file, anche vuoto', async () => {
    const repository = { findByPromoId: vi.fn(async () => [tracciatoConFile(new Uint8Array(0))]) };
    const service = new TracciatoService(repository as unknown as ITracciatiRepository);

    const [tracciato] = await service.getTracciatiByPromoId('promo-1', true);

    expect(tracciato.filesize).toBe(0);
  });
});
