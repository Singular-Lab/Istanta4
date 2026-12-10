import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as sharp from 'sharp';
import {
  argomentiGhostscriptPagina,
  CodaLavori,
  codificaPagina,
  latoRitaglioRichiesto,
  LATO_RITAGLIO_PREDEFINITO,
  paginaRifilataNellImmagine,
  percorsoCachePagina,
  prendiLock,
  proporzioneRichiesta,
  RESA_BASE,
  RESA_LETTURA,
  resaRichiesta,
  riquadroInPixel,
  riquadroNellImmagine,
  riquadroRichiesto,
  ritagliaPagina,
  scriviFileAtomico,
  unaVoltaPerChiave,
} from './pagine-pdf';

describe('resaRichiesta', () => {
  it.each([undefined, null, '', '150', ' 150 '])('senza dpi o con 150 (%p) dà la resa base', (dpi) => {
    expect(resaRichiesta(dpi)).toBe(RESA_BASE);
  });

  it.each(['300', ' 300'])('con 300 (%p) dà la resa di lettura', (dpi) => {
    expect(resaRichiesta(dpi)).toBe(RESA_LETTURA);
  });

  it.each(['600', '72', '299', 'alta', '300dpi'])('rifiuta un valore non ammesso (%p)', (dpi) => {
    expect(resaRichiesta(dpi)).toBeNull();
  });
});

describe('argomentiGhostscriptPagina', () => {
  it('per la resa base sono quelli di sempre, da cui dipende l\'MD5 dei PDF di una pagina', () => {
    expect(argomentiGhostscriptPagina('/m/f.pdf', 3, RESA_BASE, '-dNOSAFER')).toEqual([
      '-q',
      '-dNOSAFER',
      '-dBATCH',
      '-dNOPAUSE',
      '-sDEVICE=png16m',
      '-dFirstPage=3',
      '-dLastPage=3',
      '-r150',
      '-sOutputFile=-',
      '/m/f.pdf',
    ]);
  });

  it('per la lettura disegnano a 600 dpi, senza l\'antialias di Ghostscript che rallenta certi PDF', () => {
    const args = argomentiGhostscriptPagina('/m/f.pdf', 2, RESA_LETTURA, '-dSAFER');
    expect(args).toContain('-r600');
    expect(args.some((a) => /AlphaBits|InterpolateControl/.test(a))).toBe(false);
    expect(args.slice(-2)).toEqual(['-sOutputFile=-', '/m/f.pdf']);
  });
});

describe('percorsoCachePagina', () => {
  it('tiene separati i file delle due rese', () => {
    expect(percorsoCachePagina('/t', 'm1', 4, RESA_BASE)).toBe(path.join('/t', 'm1_page4.webp'));
    expect(percorsoCachePagina('/t', 'm1', 4, RESA_LETTURA)).toBe(path.join('/t', 'm1_page4_300dpi.webp'));
  });
});

describe('codificaPagina', () => {
  const png = () =>
    sharp({ create: { width: 120, height: 80, channels: 3, background: { r: 220, g: 30, b: 30 } } })
      .png()
      .toBuffer();

  it('la resa base resta della misura del disegno', async () => {
    const meta = await sharp(await codificaPagina(await png(), RESA_BASE)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 120, 80]);
  });

  it('la resa di lettura riduce a metà il disegno a 600 dpi, cioè a 300 dpi', async () => {
    const meta = await sharp(await codificaPagina(await png(), RESA_LETTURA)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 60, 40]);
  });
});

describe('file su disco', () => {
  let cartella: string;

  beforeEach(async () => {
    cartella = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'olimpo-pagine-'));
  });

  afterEach(async () => {
    await fs.promises.rm(cartella, { recursive: true, force: true });
  });

  describe('scriviFileAtomico', () => {
    it('scrive il file senza lasciare temporanei', async () => {
      const percorso = path.join(cartella, 'm1_page1_300dpi.webp');
      await scriviFileAtomico(percorso, Buffer.from('contenuto'));
      expect(await fs.promises.readFile(percorso, 'utf8')).toBe('contenuto');
      expect(await fs.promises.readdir(cartella)).toEqual(['m1_page1_300dpi.webp']);
    });

    it('se la scrittura fallisce rilancia l\'errore e non lascia temporanei', async () => {
      const percorso = path.join(cartella, 'manca', 'm1_page1.webp');
      await expect(scriviFileAtomico(percorso, Buffer.from('x'))).rejects.toThrow();
      expect(await fs.promises.readdir(cartella)).toEqual([]);
    });
  });

  describe('prendiLock', () => {
    it('un secondo processo non prende il lock finché il primo non lo rilascia', async () => {
      const percorso = path.join(cartella, 'm1_page1_300dpi.webp');

      const rilascia = await prendiLock(percorso);
      expect(rilascia).not.toBeNull();
      expect(await prendiLock(percorso)).toBeNull();

      await rilascia();
      const ancora = await prendiLock(percorso);
      expect(ancora).not.toBeNull();
      await ancora();
      expect(await fs.promises.readdir(cartella)).toEqual([]);
    });

    it('un lock scaduto, lasciato da un processo morto, si riprende', async () => {
      const percorso = path.join(cartella, 'm1_page2_300dpi.webp');
      await fs.promises.writeFile(`${percorso}.lock`, '999999 vecchio');
      const unOraFa = new Date(Date.now() - 60 * 60 * 1000);
      await fs.promises.utimes(`${percorso}.lock`, unOraFa, unOraFa);

      const rilascia = await prendiLock(percorso, 10 * 60 * 1000);

      expect(rilascia).not.toBeNull();
      await rilascia();
    });
  });
});

describe('unaVoltaPerChiave', () => {
  it('chi arriva mentre il lavoro è in corso ne aspetta l\'esito invece di ripeterlo', async () => {
    let chiamate = 0;
    let finisci!: (valore: string) => void;
    const lavoro = () => {
      chiamate++;
      return new Promise<string>((resolve) => (finisci = resolve));
    };

    const prima = unaVoltaPerChiave('pagina-1', lavoro);
    const seconda = unaVoltaPerChiave('pagina-1', lavoro);
    finisci('webp');

    await expect(Promise.all([prima, seconda])).resolves.toEqual(['webp', 'webp']);
    expect(chiamate).toBe(1);
  });

  it('a lavoro finito, anche se fallito, la chiave si libera', async () => {
    await expect(unaVoltaPerChiave('pagina-2', () => Promise.reject(new Error('gs')))).rejects.toThrow('gs');
    await expect(unaVoltaPerChiave('pagina-2', () => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});

describe('CodaLavori', () => {
  const attesa = () => new Promise((r) => setTimeout(r, 5));

  it('esegue un lavoro alla volta, nell\'ordine in cui arrivano', async () => {
    const coda = new CodaLavori();
    const ordine: string[] = [];
    let attivi = 0;
    let picco = 0;
    const lavoro = (nome: string) => async () => {
      attivi++;
      picco = Math.max(picco, attivi);
      await attesa();
      ordine.push(nome);
      attivi--;
    };

    await Promise.all(['a', 'b', 'c'].map((n) => coda.aggiungi(n, lavoro(n))));

    expect(ordine).toEqual(['a', 'b', 'c']);
    expect(picco).toBe(1);
  });

  it('non mette in coda due volte lo stesso PDF', async () => {
    const coda = new CodaLavori();
    let chiamate = 0;
    const lavoro = async () => {
      chiamate++;
      await attesa();
    };

    const prima = coda.aggiungi('m1', lavoro);
    const seconda = coda.aggiungi('m1', lavoro);

    expect(seconda).toBe(prima);
    expect(coda.prevista('m1')).toBe(true);
    await prima;
    expect(chiamate).toBe(1);
    expect(coda.prevista('m1')).toBe(false);
  });

  it('un lavoro con inTesta passa davanti a quelli in attesa, anche se era già in coda', async () => {
    const coda = new CodaLavori();
    const ordine: string[] = [];
    const lavoro = (nome: string) => async () => {
      await attesa();
      ordine.push(nome);
    };

    coda.aggiungi('archivio-1', lavoro('archivio-1'));
    coda.aggiungi('archivio-2', lavoro('archivio-2'));
    coda.aggiungi('archivio-3', lavoro('archivio-3'));
    coda.aggiungi('archivio-3', lavoro('archivio-3'), { inTesta: true });
    coda.aggiungi('chiesto', lavoro('chiesto'), { inTesta: true });
    await coda.finita();

    // archivio-1 era già partito; poi l'ultimo arrivato in testa, poi archivio-3 spostato
    expect(ordine).toEqual(['archivio-1', 'chiesto', 'archivio-3', 'archivio-2']);
  });

  it('un lavoro fallito non ferma la coda e la sua promessa si risolve', async () => {
    const errori: string[] = [];
    const coda = new CodaLavori((chiave) => errori.push(chiave));
    let dopo = false;

    await expect(coda.aggiungi('rotto', () => Promise.reject(new Error('gs')))).resolves.toBeUndefined();
    await coda.aggiungi('sano', async () => {
      dopo = true;
    });

    expect(errori).toEqual(['rotto']);
    expect(dopo).toBe(true);
  });

  it('finita si risolve subito con la coda vuota e alla fine dei lavori altrimenti', async () => {
    const coda = new CodaLavori();
    await expect(coda.finita()).resolves.toBeUndefined();

    let fatto = false;
    coda.aggiungi('m1', async () => {
      await attesa();
      fatto = true;
    });
    await coda.finita();
    expect(fatto).toBe(true);
  });
});

describe('riquadroRichiesto', () => {
  it('legge x,y,w,h in frazioni della pagina, anche con spazi e senza lo zero davanti', () => {
    expect(riquadroRichiesto('0.25,0.5,0.5,0.25')).toEqual({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 });
    expect(riquadroRichiesto(' 0 , .1 , 1 , .9 ')).toEqual({ x: 0, y: 0.1, w: 1, h: 0.9 });
  });

  it('tollera gli arrotondamenti di chi calcola il riquadro, restando dentro la pagina', () => {
    expect(riquadroRichiesto(`0.1,0.2,${0.9 + 1e-9},0.8`)).toEqual({ x: 0.1, y: 0.2, w: 0.9, h: 0.8 });
  });

  it.each([undefined, null, '', '0,0,1', '0,0,1,1,1', 'a,0,1,1', '-0.1,0,0.5,0.5', '0,0,0,1', '0,0,1,0', '0.5,0,0.6,1', '0,0.9,1,0.2', '0x1,0,1,1', '1e-1,0,0.5,0.5'])(
    'rifiuta un riquadro non valido (%p)',
    (valore) => {
      expect(riquadroRichiesto(valore)).toBeNull();
    },
  );
});

describe('latoRitaglioRichiesto', () => {
  it('senza valore il lato predefinito, altrimenti l\'intero chiesto fra 16 e 1200', () => {
    expect(latoRitaglioRichiesto(undefined)).toBe(LATO_RITAGLIO_PREDEFINITO);
    expect(latoRitaglioRichiesto(' ')).toBe(240);
    expect(latoRitaglioRichiesto('16')).toBe(16);
    expect(latoRitaglioRichiesto('1200')).toBe(1200);
  });

  it.each(['15', '1201', '24.5', '-30', 'grande'])('rifiuta un lato non ammesso (%p)', (valore) => {
    expect(latoRitaglioRichiesto(valore)).toBeNull();
  });
});

describe('proporzioneRichiesta', () => {
  it('senza valore la proporzione non c\'è: il riquadro vale sull\'immagine intera', () => {
    expect(proporzioneRichiesta(undefined)).toEqual({ valida: true, proporzione: null });
    expect(proporzioneRichiesta(' ')).toEqual({ valida: true, proporzione: null });
  });

  it('accetta un numero decimale maggiore di 0,2 e minore di 5', () => {
    expect(proporzioneRichiesta('0.707')).toEqual({ valida: true, proporzione: 0.707 });
    expect(proporzioneRichiesta(' 2.25 ')).toEqual({ valida: true, proporzione: 2.25 });
  });

  it.each([['abc'], ['0'], ['0.2'], ['5'], ['-1'], ['1,5'], ['1e1']])('rifiuta %p', (valore) => {
    expect(proporzioneRichiesta(valore)).toEqual({ valida: false });
  });
});

describe('paginaRifilataNellImmagine', () => {
  const vicino = (r: { x: number; y: number; w: number; h: number }, atteso: { x: number; y: number; w: number; h: number }) => {
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(r[k]).toBeCloseTo(atteso[k], 6);
  };

  it('toglie l\'abbondanza uguale sui quattro lati', () => {
    // A4 rifilato 210×297 con 5 mm di abbondanza: immagine 220×307
    vicino(paginaRifilataNellImmagine(220, 307, 210 / 297), { x: 5 / 220, y: 5 / 307, w: 210 / 220, h: 297 / 307 });
  });

  it('con proporzioni uguali, o troppo diverse, vale l\'immagine intera', () => {
    expect(paginaRifilataNellImmagine(210, 297, 210 / 297)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(paginaRifilataNellImmagine(300, 300, 210 / 297)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(paginaRifilataNellImmagine(0, 300, 1)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('con una pagina quasi quadrata i margini stanno solo sui lati in eccesso', () => {
    vicino(paginaRifilataNellImmagine(110, 100, 1), { x: 5 / 110, y: 0, w: 100 / 110, h: 1 });
    vicino(paginaRifilataNellImmagine(100, 110, 1), { x: 0, y: 5 / 110, w: 1, h: 100 / 110 });
  });
});

describe('riquadroNellImmagine', () => {
  it('porta il riquadro della pagina rifilata in frazioni dell\'immagine', () => {
    expect(riquadroNellImmagine({ x: 0.5, y: 0.5, w: 0.5, h: 0.25 }, { x: 0.1, y: 0.2, w: 0.8, h: 0.6 })).toEqual({ x: 0.5, y: 0.5, w: 0.4, h: 0.15 });
  });
});

describe('riquadroInPixel', () => {
  it('converte le frazioni in pixel dell\'immagine', () => {
    expect(riquadroInPixel({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 }, 400, 200)).toEqual({ left: 100, top: 100, width: 200, height: 50 });
  });

  it('tiene almeno un pixel per lato e non esce mai dall\'immagine', () => {
    expect(riquadroInPixel({ x: 0.999, y: 0, w: 0.001, h: 0.0001 }, 100, 100)).toEqual({ left: 99, top: 0, width: 1, height: 1 });
    expect(riquadroInPixel({ x: 1, y: 1, w: 0, h: 0 }, 100, 50)).toEqual({ left: 99, top: 49, width: 1, height: 1 });
  });
});

describe('ritagliaPagina', () => {
  /** Una "pagina" 400×200: metà sinistra nera, metà destra bianca. */
  const pagina = () =>
    sharp({ create: { width: 400, height: 200, channels: 3, background: '#ffffff' } })
      .composite([{ input: { create: { width: 200, height: 200, channels: 3, background: '#000000' } }, left: 0, top: 0 }])
      .webp()
      .toBuffer();
  const scuroMedio = async (jpeg: Buffer) => (await sharp(jpeg).greyscale().stats()).channels[0].mean;

  it('taglia il riquadro indicato e lo restituisce in JPEG', async () => {
    const immagine = await pagina();

    const nero = await ritagliaPagina(immagine, { x: 0, y: 0, w: 0.25, h: 0.5 }, 240);
    const bianco = await ritagliaPagina(immagine, { x: 0.75, y: 0.5, w: 0.25, h: 0.5 }, 240);

    expect(await sharp(nero).metadata()).toMatchObject({ format: 'jpeg', width: 100, height: 100 });
    expect(await scuroMedio(nero)).toBeLessThan(10);
    expect(await scuroMedio(bianco)).toBeGreaterThan(245);
  });

  it('riduce il lato più lungo al lato chiesto, senza mai ingrandire', async () => {
    const immagine = await pagina();

    expect(await sharp(await ritagliaPagina(immagine, { x: 0, y: 0, w: 1, h: 1 }, 100)).metadata()).toMatchObject({ width: 100, height: 50 });
    expect(await sharp(await ritagliaPagina(immagine, { x: 0, y: 0, w: 0.1, h: 0.1 }, 1200)).metadata()).toMatchObject({ width: 40, height: 20 });
  });

  it('con la proporzione della pagina rifilata lascia fuori l\'abbondanza', async () => {
    // Pagina rifilata 200×300 bianca, con un quadrato rosso nell'angolo in alto a sinistra,
    // dentro 20 pixel di abbondanza nera su ogni lato: immagine 240×340
    const conAbbondanza = await sharp({ create: { width: 240, height: 340, channels: 3, background: '#000000' } })
      .composite([
        { input: { create: { width: 200, height: 300, channels: 3, background: '#ffffff' } }, left: 20, top: 20 },
        { input: { create: { width: 50, height: 50, channels: 3, background: '#ff0000' } }, left: 20, top: 20 },
      ])
      .png()
      .toBuffer();
    const angolo = { x: 0, y: 0, w: 0.25, h: 1 / 6 };
    const pixel = async (jpeg: Buffer) => {
      const { data } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true });
      return [data[0], data[1], data[2]];
    };

    const rifilato = await ritagliaPagina(conAbbondanza, angolo, 1200, 200 / 300);
    const intero = await ritagliaPagina(conAbbondanza, angolo, 1200);

    expect(await sharp(rifilato).metadata()).toMatchObject({ width: 50, height: 50 });
    const [r, g, b] = await pixel(rifilato);
    expect(r).toBeGreaterThan(200);
    expect(g).toBeLessThan(60);
    expect(b).toBeLessThan(60);
    expect(Math.max(...await pixel(intero))).toBeLessThan(40);
  });

  it('un fondo trasparente diventa bianco', async () => {
    const trasparente = await sharp({ create: { width: 50, height: 50, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();

    expect(await scuroMedio(await ritagliaPagina(trasparente, { x: 0, y: 0, w: 1, h: 1 }, 240))).toBeGreaterThan(245);
  });
});
