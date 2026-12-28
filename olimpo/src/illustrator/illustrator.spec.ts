import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as sharp from 'sharp';
import {
  areaPostScript,
  ConfigurazioneIllustrator,
  convertiIllustrator,
  ErroreProcesso,
  EseguiProcesso,
  eseguiProcesso,
  leggiOutputPdfinfo,
  riconosciContenutoIllustrator,
  sezionePostScript,
  sintesiColorspace,
} from '@lib/illustrator';
import { itConGhostscript, itConPikepdf, PIKEPDF } from '../../test/strumenti-nativi';

/*
 * Un .ai PDF-compatible (Illustrator 27.2, %PDF-1.6) faceva fallire l'upload:
 * ConversionService chiedeva il colorspace a ImageMagick, la cui policy blocca
 * la lettura dei PDF. Questi test usano i convertitori reali (pdfinfo,
 * pdftocairo, pdftotext, Ghostscript, pikepdf) sulle fixture sintetiche di
 * test/fixtures/ai, rigenerabili con genera-fixture.sh. Senza pikepdf in locale i test sullo spazio
 * colore si saltano (test/strumenti-nativi.ts); in CI e nell'immagine Docker pikepdf c'e' sempre.
 */
const FIXTURE = path.resolve(__dirname, '../../test/fixtures/ai');

const CONFIG: ConfigurazioneIllustrator = {
  dpi: 300,
  latoMassimoPx: 4096,
  timeoutMs: 30000,
  memoriaMassimaMb: 1024,
  dimensioneMassimaByte: 50 * 1024 * 1024,
  pagineMassimeAnalisi: 20,
  oggettiMassimiAnalisi: 200000,
};

const nessunLog = () => undefined;

/** EPS 72 x 72 pt: ciano pieno a sinistra, rosso di stampa a destra, il resto non disegnato. */
function epsDiProva({ bbox = '0 0 72 72', inFondo = '', disegno = '' } = {}): Buffer {
  return Buffer.from([
    '%!PS-Adobe-3.0 EPSF-3.0',
    `%%BoundingBox: ${bbox}`,
    '%%DocumentProcessColors: Cyan Magenta Yellow Black',
    '%%EndComments',
    '1 0 0 0 setcmykcolor 10 10 26 52 rectfill',
    '0 1 1 0 setcmykcolor 36 10 26 52 rectfill',
    disegno,
    'showpage',
    '%%Trailer',
    inFondo,
    '%%EOF',
    '',
  ].join('\n'), 'latin1');
}

/** Lo stesso EPS nel contenitore binario DOS, con l'anteprima TIFF (finta) prima del PostScript. */
function epsDos(ps: Buffer): Buffer {
  const tiff = Buffer.concat([Buffer.from([0x49, 0x49, 0x2a, 0x00]), Buffer.alloc(6000)]);
  const testa = Buffer.alloc(30);
  testa.set([0xc5, 0xd0, 0xd3, 0xc6]);
  testa.writeUInt32LE(30 + tiff.length, 4);
  testa.writeUInt32LE(ps.length, 8);
  testa.writeUInt32LE(30, 20);
  testa.writeUInt32LE(tiff.length, 24);
  testa.writeUInt16LE(0xffff, 28);
  return Buffer.concat([testa, tiff, ps]);
}

describe('convertiIllustrator', () => {
  let tmpOriginale: string | undefined;
  let tmpTest: string;
  let cartellaWeb: string;

  beforeEach(async () => {
    // Cartella temporanea dedicata: serve a verificare che non restino file di lavoro.
    tmpOriginale = process.env.TMPDIR;
    tmpTest = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'olimpo-ai-test-'));
    cartellaWeb = path.join(tmpTest, 'web');
    await fs.promises.mkdir(cartellaWeb);
    process.env.TMPDIR = path.join(tmpTest, 'lavoro');
    await fs.promises.mkdir(process.env.TMPDIR);
  });

  afterEach(async () => {
    if (tmpOriginale === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = tmpOriginale;
    await fs.promises.rm(tmpTest, { recursive: true, force: true });
  });

  /** Copia la fixture come "archivio" e converte, come fa l'upload. */
  async function converti(nomeFixture: string, esegui?: EseguiProcesso, configurazione: ConfigurazioneIllustrator = CONFIG) {
    return convertiContenuto(nomeFixture, await fs.promises.readFile(path.join(FIXTURE, nomeFixture)), configurazione, esegui);
  }

  async function convertiContenuto(nome: string, contenuto: Buffer, configurazione: ConfigurazioneIllustrator = CONFIG, esegui?: EseguiProcesso) {
    const originale = path.join(tmpTest, nome);
    await fs.promises.writeFile(originale, contenuto);
    const prima = await fs.promises.readFile(originale);
    const file = {
      originale,
      outputPng: path.join(cartellaWeb, 'anteprima.png'),
      outputWebp: path.join(cartellaWeb, 'anteprima.webp'),
      nomeAnteprima: 'anteprima.png',
    };
    const esito = await convertiIllustrator(file, { configurazione, log: nessunLog, ...(esegui ? { esegui } : {}) });
    const dopo = await fs.promises.readFile(originale);
    return { esito, file, originaleInvariato: prima.equals(dopo) };
  }

  async function residuiDiLavoro(): Promise<string[]> {
    return fs.promises.readdir(process.env.TMPDIR as string);
  }

  it('riconosce un .ai PDF-compatible e genera l\'anteprima della prima pagina', async () => {
    const { esito, file, originaleInvariato } = await converti('vettoriale-cmyk.ai');

    expect(esito.stato).toBe('completed');
    expect(esito.formato).toBe('pdf');
    expect(esito.nomeFile).toBe('anteprima.png');
    expect(esito.pagine).toBe(1);
    // 200 x 100 pt a 300 dpi = 833 x 417 px circa
    const meta = await sharp(file.outputPng).metadata();
    expect(meta.format).toBe('png');
    expect(Math.abs(meta.width - 833)).toBeLessThanOrEqual(2);
    expect(Math.abs(meta.height - 417)).toBeLessThanOrEqual(2);
    expect(meta.hasAlpha).toBe(true);
    expect((await sharp(file.outputWebp).metadata()).format).toBe('webp');
    expect(originaleInvariato).toBe(true);
    expect(await residuiDiLavoro()).toEqual([]);
  });

  itConPikepdf('legge lo spazio colore del documento vettoriale dai content stream compressi', async () => {
    const { esito } = await converti('vettoriale-cmyk.ai');

    expect(esito.colorspaceOriginale).toBe('cmyk');
    expect(esito.colorspaceDettaglio?.fonte).toBe('pdf');
    expect(esito.colorspaceDettaglio?.processo).toContain('cmyk');
    expect(esito.colorspaceDettaglio?.spazi).toContain('Separation');
    expect(esito.colorspaceDettaglio?.tinte).toContain('PANTONE 485 C');
  });

  itConPikepdf('distingue lo spazio colore dell\'anteprima (sRGB) da quello del documento (CMYK)', async () => {
    const { esito } = await converti('vettoriale-cmyk.ai');

    expect(esito.colorspaceAnteprima).toBe('srgb');
    expect(esito.colorspaceOriginale).toBe('cmyk');
  });

  itConPikepdf('riconosce lo spazio colore di un\'immagine raster incorporata', async () => {
    const { esito } = await converti('raster-rgb.ai');

    expect(esito.stato).toBe('completed');
    expect(esito.colorspaceDettaglio?.processo).toEqual(['rgb']);
    expect(esito.colorspaceOriginale).toBe('rgb');
  });

  it('su un PDF di piu\' pagine genera l\'anteprima della prima e segnala il numero di pagine', async () => {
    const { esito, file } = await converti('multipagina.ai');

    expect(esito.stato).toBe('completed');
    expect(esito.pagine).toBe(3);
    // la prima pagina e' rossa
    const { data } = await sharp(file.outputPng).flatten({ background: '#ffffff' }).raw().toBuffer({ resolveWithObject: true });
    const meta = await sharp(file.outputPng).metadata();
    const centro = (Math.floor(meta.height / 2) * meta.width + Math.floor(meta.width / 2)) * 3;
    expect([data[centro], data[centro + 1], data[centro + 2]]).toEqual([255, 0, 0]);
  });

  it('converte un .ai legacy PostScript con Ghostscript e legge i colori dai commenti DSC', async () => {
    const { esito, file, originaleInvariato } = await converti('legacy-postscript.ai');

    expect(esito.stato).toBe('completed');
    expect(esito.formato).toBe('postscript');
    expect(fs.existsSync(file.outputPng)).toBe(true);
    expect(esito.colorspaceOriginale).toBe('cmyk');
    expect(esito.colorspaceDettaglio?.fonte).toBe('dsc');
    expect(esito.colorspaceDettaglio?.tinte).toEqual(['PANTONE 485 C']);
    expect(originaleInvariato).toBe(true);
    expect(await residuiDiLavoro()).toEqual([]);
  });

  it('segnala come non supportato un .ai senza rappresentazione interpretabile, senza dichiararlo corrotto', async () => {
    const { esito, file } = await converti('proprietario.ai');

    expect(esito.stato).toBe('unsupported_format');
    expect(esito.motivo).toBe('formato_illustrator_non_riconosciuto');
    expect(esito.nomeFile).toBeNull();
    expect(esito.colorspaceOriginale).toBeNull();
    expect(fs.existsSync(file.outputPng)).toBe(false);
  });

  it('segnala come non supportato un .ai salvato senza contenuto PDF', async () => {
    const { esito } = await converti('senza-contenuto-pdf.ai');

    expect(esito.stato).toBe('unsupported_format');
    expect(esito.motivo).toBe('ai_senza_contenuto_pdf');
    expect(esito.nomeFile).toBeNull();
  });

  it('rifiuta come non valido un .ai PDF troncato', async () => {
    const { esito } = await converti('troncato.ai');

    expect(esito.stato).toBe('invalid_file');
    expect(esito.motivo).toBe('pdf_incompleto');
    expect(esito.nomeFile).toBeNull();
  });

  it('rifiuta come non valido un file .ai che contiene uno zip', async () => {
    const { esito } = await converti('incoerente.ai');

    expect(esito.stato).toBe('invalid_file');
    expect(esito.motivo).toBe('contenuto_incoerente_zip');
  });

  it('segnala come non supportato un PDF protetto da password', async () => {
    const { esito } = await converti('cifrato.ai');

    expect(esito.stato).toBe('unsupported_format');
    expect(esito.motivo).toBe('pdf_protetto_da_password');
    expect(esito.nomeFile).toBeNull();
  });

  it('con un convertitore in timeout lascia l\'anteprima non disponibile e pulisce i temporanei', async () => {
    const esegui: EseguiProcesso = async (comando, args, opzioni) => {
      if (comando === 'pdftocairo') {
        throw new ErroreProcesso('pdftocairo interrotto per timeout', true, null, '');
      }
      return eseguiProcesso(comando, args, opzioni);
    };

    const { esito, file, originaleInvariato } = await converti('vettoriale-cmyk.ai', esegui);

    expect(esito.stato).toBe('conversion_failed');
    expect(esito.motivo).toBe('pdftocairo_timeout');
    expect(esito.nomeFile).toBeNull();
    // il documento resta descritto anche senza anteprima
    expect(esito.pagine).toBe(1);
    // lo spazio colore lo legge pikepdf: senza, in locale, resta da verificare solo la pulizia
    if (PIKEPDF) expect(esito.colorspaceOriginale).toBe('cmyk');
    expect(fs.existsSync(file.outputPng)).toBe(false);
    expect(originaleInvariato).toBe(true);
    expect(await residuiDiLavoro()).toEqual([]);
  });

  it('pulisce i temporanei anche quando un convertitore lancia un errore inatteso', async () => {
    const esegui: EseguiProcesso = async () => {
      throw new Error('errore inatteso');
    };

    const { esito, originaleInvariato } = await converti('vettoriale-cmyk.ai', esegui);

    // un convertitore che non parte non rende il file non valido
    expect(esito.stato).toBe('conversion_failed');
    expect(esito.motivo).toBe('pdfinfo_non_eseguibile');
    expect(originaleInvariato).toBe(true);
    expect(await residuiDiLavoro()).toEqual([]);
  });

  it('limita il lato dell\'anteprima', async () => {
    const { esito, file } = await converti('vettoriale-cmyk.ai', undefined, { ...CONFIG, latoMassimoPx: 400 });

    expect(esito.stato).toBe('completed');
    const meta = await sharp(file.outputPng).metadata();
    expect(Math.max(meta.width, meta.height)).toBeLessThanOrEqual(400);
  });

  it('non converte i file oltre la dimensione massima ma li considera validi', async () => {
    const { esito } = await converti('vettoriale-cmyk.ai', undefined, { ...CONFIG, dimensioneMassimaByte: 100 });

    expect(esito.stato).toBe('preview_unavailable');
    expect(esito.motivo).toBe('file_troppo_grande');
  });

  /** Colore RGBA dell'anteprima in un punto espresso in frazioni di larghezza e altezza. */
  async function pixel(png: string, x: number, y: number): Promise<number[]> {
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const i = (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * info.channels;
    return [...data.subarray(i, i + 4)];
  }

  itConGhostscript.each([
    ['testuale', epsDiProva()],
    ['binario DOS con anteprima TIFF', epsDos(epsDiProva())],
    ['con BoundingBox (atend)', epsDiProva({ bbox: '(atend)', inFondo: '%%BoundingBox: 0 0 72 72' })],
  ])('EPS %s: colori CMYK di stampa e sfondo trasparente, sul BoundingBox', async (_tipo, contenuto) => {
    const { esito, file, originaleInvariato } = await convertiContenuto('logo.eps', contenuto);

    expect(esito).toMatchObject({ stato: 'completed', formato: 'postscript', colorspaceOriginale: 'cmyk', colorspaceAnteprima: 'srgb' });
    const meta = await sharp(file.outputPng).metadata();
    expect([meta.width, meta.height]).toEqual([300, 300]);
    // Ciano di stampa circa 0,174,239: ImageMagick senza profili dava 0,255,255.
    const [r, g, b, a] = await pixel(file.outputPng, 0.3, 0.5);
    expect(r).toBeLessThan(60);
    expect(g).toBeGreaterThan(140);
    expect(g).toBeLessThan(200);
    expect(b).toBeGreaterThan(210);
    expect(a).toBe(255);
    expect((await pixel(file.outputPng, 0.02, 0.02))[3]).toBe(0);
    expect((await pixel(file.outputWebp, 0.02, 0.02))[3]).toBe(0);
    expect(originaleInvariato).toBe(true);
    expect(await residuiDiLavoro()).toEqual([]);
  });

  itConGhostscript.each([
    ['binario DOS', epsDos(epsDiProva())],
    ['con BoundingBox (atend)', epsDiProva({ bbox: '(atend)', inFondo: '%%BoundingBox: 0 0 72 72' })],
  ])('EPS %s: rispetta il lato massimo', async (_tipo, contenuto) => {
    const { esito, file } = await convertiContenuto('logo.eps', contenuto, { ...CONFIG, latoMassimoPx: 100 });

    expect(esito.stato).toBe('completed');
    const meta = await sharp(file.outputPng).metadata();
    expect(Math.max(meta.width, meta.height)).toBeLessThanOrEqual(100);
  });

  itConGhostscript.each([
    ['nell\'intestazione', epsDiProva({ bbox: '10 10 62 62' })],
    ['in fondo al file', epsDiProva({ bbox: '(atend)', inFondo: '%%BoundingBox: 10 10 62 62' })],
  ])('EPS con l\'area che non parte da zero, %s: ritaglia sul disegno', async (_tipo, contenuto) => {
    const { file } = await convertiContenuto('logo.eps', contenuto);

    const meta = await sharp(file.outputPng).metadata();
    expect(Math.abs(meta.width - 217)).toBeLessThanOrEqual(1);
    expect(Math.abs(meta.height - 217)).toBeLessThanOrEqual(1);
    // il disegno riempie tutta l'area: niente bordo trasparente agli angoli
    expect((await pixel(file.outputPng, 0.02, 0.02))[3]).toBe(255);
    expect((await pixel(file.outputPng, 0.97, 0.97))[3]).toBe(255);
  });

  itConGhostscript('EPS con un errore nel disegno: valido ma senza anteprima', async () => {
    const { esito, file } = await convertiContenuto('logo.eps', epsDiProva({ disegno: 'operatore_inesistente' }));

    expect(esito).toMatchObject({ stato: 'conversion_failed', motivo: 'ghostscript_errore', nomeFile: null });
    expect(fs.existsSync(file.outputPng)).toBe(false);
    expect(await residuiDiLavoro()).toEqual([]);
  });
});

describe('eseguiProcesso', () => {
  // Comandi di sistema e non node: sotto prlimit --as=1GB un node recente (V8 riserva molta memoria
  // virtuale) muore prima di partire, e il test dipenderebbe dalla versione di Node installata.
  it('termina un processo che supera il timeout', async () => {
    const inizio = Date.now();
    const errore = await eseguiProcesso('sleep', ['10'], { timeoutMs: 300, memoriaMassimaMb: 1024 })
      .catch((e) => e);

    expect(errore).toBeInstanceOf(ErroreProcesso);
    expect(errore.timeout).toBe(true);
    expect(Date.now() - inizio).toBeLessThan(5000);
  });

  it('passa gli argomenti senza shell', async () => {
    const cartella = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'olimpo-ai-shell-'));
    try {
      const segnale = path.join(cartella, 'iniettato');
      const { stdout } = await eseguiProcesso(
        'printf',
        ['%s', `x"; touch ${segnale}; echo "`],
        { timeoutMs: 5000, memoriaMassimaMb: 1024 },
      );

      expect(stdout).toBe(`x"; touch ${segnale}; echo "`);
      expect(fs.existsSync(segnale)).toBe(false);
    } finally {
      await fs.promises.rm(cartella, { recursive: true, force: true });
    }
  });
});

describe('sezionePostScript', () => {
  it('trova il PostScript dentro un EPS binario DOS', () => {
    const ps = epsDiProva();
    const dos = epsDos(ps);
    const { inizio, lunghezza } = sezionePostScript(dos.subarray(0, 4096), dos.length);
    expect(dos.subarray(inizio, inizio + lunghezza).equals(ps)).toBe(true);
  });

  it('usa tutto il file se e\' testuale o se l\'intestazione DOS indica byte oltre la fine', () => {
    const ps = epsDiProva();
    expect(sezionePostScript(ps, ps.length)).toEqual({ inizio: 0, lunghezza: ps.length });
    expect(sezionePostScript(epsDos(ps).subarray(0, 4096), 5000)).toEqual({ inizio: 0, lunghezza: 5000 });
  });
});

describe('areaPostScript', () => {
  it('legge l\'area dall\'intestazione', () => {
    expect(areaPostScript('%!PS\n%%BoundingBox: -10 0 90 50\n', '%%BoundingBox: 0 0 500 500\n'))
      .toEqual({ x: -10, y: 0, larghezza: 100, altezza: 50, inFondo: false });
  });

  it('con (atend) usa l\'ultimo valore in fondo', () => {
    expect(areaPostScript('%%BoundingBox: (atend)\n', '%%BoundingBox: 0 0 10 10\n%%BoundingBox: 5 0 30 20\n'))
      .toEqual({ x: 5, y: 0, larghezza: 25, altezza: 20, inFondo: true });
  });

  it('senza valori o con un\'area vuota restituisce null', () => {
    expect(areaPostScript('%!PS\n', '%%EOF\n')).toBeNull();
    expect(areaPostScript('%%BoundingBox: 0 0 0 0\n', '')).toBeNull();
  });
});

describe('riconosciContenutoIllustrator', () => {
  const coda = Buffer.from('\nstartxref\n123\n%%EOF\n');

  it('riconosce l\'intestazione PDF anche dopo byte iniziali', () => {
    expect(riconosciContenutoIllustrator(Buffer.from('\x00\x00%PDF-1.6\n'), coda).contenuto).toBe('pdf');
  });

  it('non usa l\'estensione: un PNG e\' raster', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(riconosciContenutoIllustrator(png, png).contenuto).toBe('raster');
  });

  it('riconosce il PostScript e il creatore Illustrator', () => {
    const ps = Buffer.from('%!PS-Adobe-3.0\n%%Creator: Adobe Illustrator(R) 8.0\n');
    expect(riconosciContenutoIllustrator(ps, ps)).toEqual({ contenuto: 'postscript', motivo: null, creatoreIllustrator: true });
  });

  it('non assume che ogni PostScript sia Illustrator', () => {
    const ps = Buffer.from('%!PS-Adobe-3.0\n%%Creator: dvips\n');
    expect(riconosciContenutoIllustrator(ps, ps).creatoreIllustrator).toBe(false);
  });

  it('considera non valido un file vuoto', () => {
    expect(riconosciContenutoIllustrator(Buffer.alloc(0), Buffer.alloc(0)).contenuto).toBe('invalid');
  });
});

describe('leggiOutputPdfinfo', () => {
  it('legge pagine, cifratura e dimensione della pagina', () => {
    const out = 'Creator:         Adobe Illustrator 27.2\nEncrypted:       yes (print:yes copy:no)\nPage size:       595.276 x 841.89 pts (A4)\nPages:           2\n';
    expect(leggiOutputPdfinfo(out)).toEqual({ pagine: 2, cifrato: true, larghezzaPt: 595.276, altezzaPt: 841.89 });
  });
});

describe('sintesiColorspace', () => {
  const dettaglio = (processo: string[], tinte: string[] = []) =>
    ({ spazi: [], processo, tinte, outputIntent: [], fonte: 'pdf' as const, parziale: false });

  it('restituisce null quando lo spazio colore non e\' determinabile', () => {
    expect(sintesiColorspace(null)).toBeNull();
    expect(sintesiColorspace(dettaglio([]))).toBeNull();
  });

  it('distingue CMYK, RGB, misto e sola tinta piatta', () => {
    expect(sintesiColorspace(dettaglio(['cmyk', 'gray']))).toBe('cmyk');
    expect(sintesiColorspace(dettaglio(['rgb']))).toBe('rgb');
    expect(sintesiColorspace(dettaglio(['cmyk', 'rgb']))).toBe('mixed');
    expect(sintesiColorspace(dettaglio([], ['PANTONE 485 C']))).toBe('spot');
  });
});
