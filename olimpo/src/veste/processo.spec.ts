import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as sharp from 'sharp';
import { PaginaDiProva, scriviPdf } from '../../test/pdf-di-prova';
import { Lavoro } from './lavoro';
import { eseguiNelFiglio, LIMITI, Limiti } from './processo';
import { ElementiPagina } from './tipi';

/*
 * Il processo figlio vero, con pdftocairo, pdftotext e sharp, su PDF scritti qui. Poppler è diverso fra
 * l'immagine Docker (cairo 1.16) e la CI (cairo 1.18): le prove valgono per tutti e due.
 */
// Nei test ogni figlio compila prima il suo TypeScript: in CI può volerci qualche secondo
jest.setTimeout(60_000);

describe('veste: la lettura di una pagina nel processo figlio', () => {
  let cartella: string;
  beforeEach(() => {
    cartella = fs.mkdtempSync(path.join(os.tmpdir(), 'veste-prova-'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(cartella, { recursive: true, force: true });
  });

  /** Rettangolo rosso di 100 x 30 con l'angolo in basso a sinistra in (40, 50), e una scritta blu. */
  const CONTENUTO = '1 0 0 rg 40 50 100 30 re f 0 0 1 rg BT /F1 20 Tf 60 150 Td (Prezzo 12) Tj ET';
  const pdf = (...pagine: PaginaDiProva[]) => scriviPdf(path.join(cartella, 'prova.pdf'), pagine);
  const leggi = async (lavoro: Partial<Lavoro> & { pdf: string }, limiti?: Partial<Limiti>): Promise<Buffer> => {
    const lavoroIntero: Lavoro = { pagina: 1, proporzione: null, cartella, estratto: null, ...lavoro };
    return eseguiNelFiglio(lavoroIntero, { ...LIMITI, ...limiti });
  };
  const elementi = async (lavoro: Partial<Lavoro> & { pdf: string }): Promise<ElementiPagina> => JSON.parse((await leggi(lavoro)).toString());

  it('elenca gli elementi, dice dove c\'è una cifra e non rivela il testo', async () => {
    const json = (await leggi({ pdf: pdf({ media: '0 0 300 200', contenuto: CONTENUTO }) })).toString();
    const letta: ElementiPagina = JSON.parse(json);
    expect(letta).toMatchObject({ proporzione: 1.5, larghezza: 300, altezza: 200 });
    expect(letta.elementi).toMatchObject([
      { n: 0, tipo: 'forma', colore: '#ff0000', segno: null, riquadro: { x: 0.1333, y: 0.6, w: 0.3333, h: 0.15 } },
      { n: 1, tipo: 'testo', colore: '#0000ff', lettere: 8, cifre: true },
    ]);
    expect(json).not.toMatch(/Prezzo/);
  });

  it('usa la pagina intera (MediaBox) come le miniature, anche con CropBox, origine spostata e rotazione', async () => {
    const atteso = { x: 0.1333, y: 0.6, w: 0.3333, h: 0.15 };
    const ritagliata = await elementi({ pdf: pdf({ media: '0 0 300 200', crop: '20 20 280 180', contenuto: CONTENUTO }) });
    expect(ritagliata.elementi[0].riquadro).toEqual(atteso);
    const spostata = await elementi({ pdf: pdf({ media: '21 21 321 221', contenuto: `1 0 0 1 21 21 cm ${CONTENUTO}` }) });
    expect(spostata.elementi[0].riquadro).toEqual(atteso);
    expect(spostata.elementi[1].cifre).toBe(true);
    const ruotata = await elementi({ pdf: pdf({ media: '0 0 300 200', rotate: 90, contenuto: CONTENUTO }) });
    expect(ruotata).toMatchObject({ larghezza: 200, altezza: 300 });
    expect(ruotata.elementi[0].riquadro).toEqual({ x: 0.25, y: 0.1333, w: 0.15, h: 0.3333 });
    expect(ruotata.elementi[1].cifre).toBe(true);
  });

  it('con la proporzione della pagina toglie l\'abbondanza', async () => {
    // Pagina di 300 x 200 con 10 punti di abbondanza per lato, e un segno di taglio nell'abbondanza
    const file = pdf({ media: '0 0 320 220', contenuto: `0 0 0 rg 0 100 8 1 re f 1 0 0 1 10 10 cm ${CONTENUTO}` });
    const letta = await elementi({ pdf: file, proporzione: 1.5 });
    expect(letta.larghezza).toBeCloseTo(300, 3);
    expect(letta.altezza).toBeCloseTo(200, 3);
    expect(letta.elementi.map((e) => e.n)).toEqual([1, 2]);
    expect(letta.elementi[0].riquadro).toEqual({ x: 0.1333, y: 0.6, w: 0.3333, h: 0.15 });
    // Lo stesso numero dà lo stesso elemento anche nell'estratto
    const webp = await leggi({ pdf: file, proporzione: 1.5, estratto: { elementi: [1], larghezza: 600 } });
    const { data, info } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
    expect(info).toMatchObject({ width: 600, height: 180, channels: 3 });
    expect(Array.from(data.subarray(0, 3))[0]).toBeGreaterThan(240);
    await expect(leggi({ pdf: file, proporzione: 1.5, estratto: { elementi: [0], larghezza: 600 } })).rejects.toMatchObject({ status: 422 });
  });

  it('estrae in WebP con trasparenza solo ciò che è chiesto', async () => {
    const file = pdf({ media: '0 0 300 200', contenuto: CONTENUTO });
    const webp = await leggi({ pdf: file, estratto: { elementi: [1], larghezza: 600 } });
    const { data, info } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(await sharp(webp).metadata()).toMatchObject({ format: 'webp', width: 600, hasAlpha: true });
    const trasparenti = Array.from({ length: data.length / 4 }, (_, i) => data[4 * i + 3]).filter((alfa) => alfa === 0).length;
    expect(trasparenti).toBeGreaterThan((info.width * info.height) / 4);
    // Solo la scritta blu: del rettangolo rosso non c'è traccia
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && data[i] > 128) throw new Error('un pixel rosso');
  });

  it('risponde 404 per una pagina che non c\'è, 422 per un file rotto e per un elemento che non c\'è', async () => {
    const file = pdf({ media: '0 0 300 200', contenuto: CONTENUTO }, { media: '0 0 300 200', contenuto: '' });
    await expect(leggi({ pdf: file, pagina: 3 })).rejects.toMatchObject({ status: 404 });
    await expect(leggi({ pdf: file, estratto: { elementi: [0, 9], larghezza: 600 } })).rejects.toMatchObject({ status: 422, message: "La pagina non ha l'elemento 9" });
    const rotto = path.join(cartella, 'rotto.pdf');
    fs.writeFileSync(rotto, '%PDF-1.4 rotto');
    await expect(leggi({ pdf: rotto })).rejects.toMatchObject({ status: 422 });
    // Una pagina bianca si legge: non ha elementi
    expect((await elementi({ pdf: file, pagina: 2 })).elementi).toEqual([]);
  });

  it('una fusione non fa cadere la lettura: o si leggono gli oggetti, o la pagina non è leggibile', async () => {
    const file = pdf({ media: '0 0 300 200', contenuto: `${CONTENUTO} /Moltiplica gs 1 1 0 rg 50 60 100 30 re f` });
    const esito = await elementi({ pdf: file }).catch((errore) => errore);
    // cairo 1.16 separa gli oggetti, cairo 1.18 mette la pagina nelle definizioni
    if (esito instanceof Error) expect(esito).toMatchObject({ status: 422 });
    else expect(esito.elementi).toHaveLength(3);
  });

  it.each<[string, Partial<Limiti>]>([
    ['tempo', { tempoMs: 50 }],
    ['memoria', { memoriaMb: 64 }],
    ['uscita', { uscitaByte: 10 }],
  ])('oltre il limite di %s la pagina non è leggibile e non resta nessun processo', async (_, limiti) => {
    const file = pdf({ media: '0 0 300 200', contenuto: CONTENUTO });
    await expect(leggi({ pdf: file }, limiti)).rejects.toMatchObject({ status: 422 });
    expect(spawnSync('pgrep', ['-f', cartella], { encoding: 'utf8' }).stdout).toBe('');
  });
});
