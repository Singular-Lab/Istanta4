import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import * as sharp from 'sharp';
import { OlimpoService } from '../src/app.service';
import { MaterialiService } from '../src/materiali/materiali.service';
import { POSTI } from '../src/veste/turno';
import { ElementiPagina } from '../src/veste/tipi';
import { VesteController } from '../src/veste/veste.controller';
import { VesteService } from '../src/veste/veste.service';
import { scriviPdf } from './pdf-di-prova';

/*
 * Le due letture della veste per intero: rotta, coda, processo figlio, poppler e sharp veri su un PDF
 * scritto qui. Solo il database è finto: materiali e cartella dell'archivio.
 */
jest.setTimeout(60_000);

const VOLANTINO = '3f2b8c1e-0a4d-4e57-9b61-2d7c5a9e8f10';
const SENZA_PAGINE = '7a1d4c90-52be-4f0b-8f3e-6c1b9d2e0a47';
const SPARITO = 'b8e60f35-9c12-4d7a-a5c4-0f7e3b6d1c22';
const FOTO = 'c4d92a1b-3e08-4b6f-9d75-e1a2f3b4c5d6';
const SCONOSCIUTO = '00000000-0000-4000-8000-000000000000';

describe('veste (e2e)', () => {
  let app: NestFastifyApplication;
  let archivio: string;
  let temporanei: string;

  beforeAll(async () => {
    archivio = fs.mkdtempSync(path.join(os.tmpdir(), 'veste-archivio-'));
    temporanei = fs.mkdtempSync(path.join(os.tmpdir(), 'veste-temporanei-'));
    jest.spyOn(os, 'tmpdir').mockReturnValue(temporanei);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    // 300 x 200 punti con 10 di abbondanza per lato
    const contenuto = '1 0 0 1 10 10 cm 1 0 0 rg 40 50 100 30 re f 0 0 1 rg BT /F1 20 Tf 60 150 Td (Prezzo 12) Tj ET';
    scriviPdf(path.join(archivio, 'volantino.pdf'), [{ media: '0 0 320 220', contenuto }]);

    const materiali: Record<string, { file_name: string; pagine: number | null }> = {
      [VOLANTINO]: { file_name: 'volantino.pdf', pagine: 1 },
      [SENZA_PAGINE]: { file_name: 'volantino.pdf', pagine: null },
      [SPARITO]: { file_name: 'sparito.pdf', pagine: 1 },
      [FOTO]: { file_name: 'foto.jpg', pagine: 1 },
    };
    const modulo = await Test.createTestingModule({
      controllers: [VesteController],
      providers: [
        VesteService,
        { provide: MaterialiService, useValue: { getMaterialeFromId: async (id: string) => materiali[id] ?? null } },
        { provide: OlimpoService, useValue: { getAbsolutePathFromType: async () => ({ path: archivio }) } },
      ],
    }).compile();
    app = modulo.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('olimpo');
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
    for (const cartella of [archivio, temporanei]) fs.rmSync(cartella, { recursive: true, force: true });
  });

  // Nessuna lettura lascia file, nemmeno quelle fallite
  afterEach(() => expect(fs.readdirSync(temporanei)).toEqual([]));

  const chiedi = (rotta: string, query: Record<string, string>) => app.inject({ method: 'GET', url: `/olimpo/veste/${rotta}`, query });

  it('elenca gli elementi e ne estrae uno con lo stesso numero', async () => {
    const pagina = { id: VOLANTINO, page: '1', proporzione: '1.5' };
    const risposta = await chiedi('elementiPagina', pagina);
    expect(risposta.statusCode).toBe(200);
    const { proporzione, elementi } = risposta.json<ElementiPagina>();
    expect(proporzione).toBeCloseTo(1.5, 5);
    expect(elementi).toMatchObject([
      { tipo: 'forma', colore: '#ff0000', riquadro: { x: 0.1333, y: 0.6, w: 0.3333, h: 0.15 } },
      { tipo: 'testo', colore: '#0000ff', cifre: true },
    ]);

    const estratto = await chiedi('estrattoPagina', { ...pagina, elementi: String(elementi[0].n), larghezza: '1200' });
    expect(estratto.statusCode).toBe(200);
    expect(estratto.headers).toMatchObject({ 'content-type': 'image/webp', 'x-larghezza': '1200', 'x-altezza': '360' });
    expect(await sharp(estratto.rawPayload).metadata()).toMatchObject({ format: 'webp', width: 1200, height: 360 });
  });

  it.each([
    ['un materiale che non c\'è', { id: SCONOSCIUTO, page: '1' }, 404],
    ['un file che non c\'è', { id: SPARITO, page: '1' }, 404],
    ['una pagina che non c\'è', { id: VOLANTINO, page: '2' }, 404],
    ['una pagina che non c\'è, se il numero di pagine non è noto', { id: SENZA_PAGINE, page: '2' }, 404],
    ['un materiale che non è un PDF', { id: FOTO, page: '1' }, 422],
    ['un id che non è un GUID', { id: '1', page: '1' }, 400],
  ])('%s', async (_, query, stato) => {
    const risposta = await chiedi('elementiPagina', query);
    expect(risposta.statusCode).toBe(stato);
    expect(risposta.json()).toMatchObject({ esito: false, content: null });
  });

  it('un elemento che non c\'è è un 422', async () => {
    const risposta = await chiedi('estrattoPagina', { id: VOLANTINO, page: '1', elementi: '99', larghezza: '600' });
    expect(risposta.statusCode).toBe(422);
  });

  it('oltre i posti risponde subito 503 con Retry-After; due richieste uguali fanno una lettura sola', async () => {
    const diverse = Array.from({ length: POSTI + 1 }, (_, i) => chiedi('elementiPagina', { id: VOLANTINO, page: '1', proporzione: `1.50${i}` }));
    const uguale = chiedi('elementiPagina', { id: VOLANTINO, page: '1', proporzione: '1.500' });
    const stati = (await Promise.all(diverse)).map((risposta) => risposta.statusCode).sort();
    expect(stati).toEqual([...Array(POSTI).fill(200), 503]);
    expect((await uguale).statusCode).toBe(200);
    const piena = (await Promise.all(diverse)).find((risposta) => risposta.statusCode === 503);
    expect(Number(piena.headers['retry-after'])).toBeGreaterThan(0);
  });
});
