import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatiPagina } from '../../../lib/sitoWeb/tipi';
import type { OpzioniSitoPubblico } from '../sitoPubblico';

// La build del client e il rendering del sito, al posto di dist/
const build = vi.hoisted(() => ({
  client: '',
  render: vi.fn(async (dati: { tipo: string }) => ({ html: `<main>pagina ${dati.tipo}</main>` })),
}));
// Le letture del sito: un indirizzo con il suo volantino
vi.mock('../repositories/SitoPubblicoRepository', async () => (await import('../sitoPubblico/__tests__/letture')).sitoPubblico);
vi.mock('../repositories/RegiaWebRepository', async () => (await import('../sitoPubblico/__tests__/letture')).regiaWeb);
vi.mock('../repositories/VesteWebRepository', async () => (await import('../sitoPubblico/__tests__/letture')).vesteWeb);
vi.mock('../repositories/NegoziWebRepository', async () => (await import('../sitoPubblico/__tests__/letture')).negoziWeb);

vi.mock('../sitoPubblico', async (importOriginal) => {
  const originale = await importOriginal<typeof import('../sitoPubblico')>();
  return {
    ...originale,
    creaSitoPubblico: (_opzioni: OpzioniSitoPubblico) => originale.creaSitoPubblico({ cartellaClient: build.client, render: build.render }),
  };
});
vi.mock('../middleware/staticiPrecompressi', async (importOriginal) => {
  const originale = await importOriginal<typeof import('../middleware/staticiPrecompressi')>();
  return {
    ...originale,
    serviClientStatico: (app: Parameters<typeof originale.serviClientStatico>[0]) => originale.serviClientStatico(app, build.client),
  };
});
vi.mock('../services/configPerGdo', async (importOriginal) => ({
  ...await importOriginal<typeof import('../services/configPerGdo')>(),
  idGdoCliente: vi.fn(async () => 'gdo-cliente'),
}));
vi.mock('../monitoring', () => ({
  getConnectionMonitor: vi.fn(),
  getQueryProfiler: vi.fn(),
  initializeConnectionMonitor: vi.fn(() => ({ startMonitoring: vi.fn() })),
  initializeQueryProfiler: vi.fn(() => ({ startProfiling: vi.fn() })),
}));
vi.mock('../routes', () => ({ applyRoutes: vi.fn() }));
vi.mock('../middlewares', () => ({
  applyMiddlewares: vi.fn(),
  applyErrorHandler: vi.fn(),
}));
vi.mock('../session', () => ({
  sessionMiddleware: (req: { session?: object }, _res: unknown, next: () => void) => {
    req.session = {};
    next();
  },
  calculateSessionTimeout: () => 60 * 60 * 1000,
}));
vi.mock('../logger', () => ({
  httpLogger: (_req: unknown, _res: unknown, next: () => void) => next(),
  log: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  tryCatch: vi.fn(async (fn: () => Promise<void> | void) => fn()),
}));

import { container, TYPES } from '../di';
import { GDO } from '../models/gdo';
import { SitoWebGdo } from '../models/sito_web_gdo';
import { createHttpApp } from '../server';
import { indirizzo, KIT, volantino } from '../sitoPubblico/__tests__/dati';
import { azzeraLetture, sitoPubblico as letture } from '../sitoPubblico/__tests__/letture';

/**
 * Il sito delle offerte montato dall'app: prima della SPA del gestionale quando e' configurato, e senza
 * lasciare traccia quando non lo e'.
 */

const SPA = '<!doctype html><title>Istanta Web Platform</title><div id="root"></div>';
const PERCORSI_DEL_SITO = ['/offerte', '/offerte/', '/offerte/superstore/lazio', '/offerte/niente/di/simile', '/robots.txt', '/sitemap.xml'];

const rigaDelSito = vi.fn<() => object | null>();

const chiedi = async (percorso: string, metodo: 'get' | 'head' | 'post' = 'get') =>
  request(await createHttpApp())[metodo](percorso).set('Accept', 'text/html');

beforeAll(() => {
  build.client = mkdtempSync(path.join(tmpdir(), 'sito-pubblico-'));
  mkdirSync(path.join(build.client, '.vite'));
  writeFileSync(path.join(build.client, 'index.html'), SPA);
  writeFileSync(path.join(build.client, '.vite/manifest.json'), JSON.stringify({
    'src/sito/ingresso.tsx': { file: 'assets/ingresso-a1.js', css: ['assets/sito-b2.css'], imports: ['_react-c3.js'] },
    '_react-c3.js': { file: 'assets/react-c3.js', css: ['assets/react-d4.css'] },
  }));
});

afterAll(() => {
  rmSync(build.client, { recursive: true, force: true });
});

beforeEach(() => {
  build.render.mockClear();
  rigaDelSito.mockReset().mockReturnValue(null);
  azzeraLetture();
  letture.indirizziDelSito.mockResolvedValue([indirizzo()]);
  letture.volantiniDelSito.mockResolvedValue([volantino(KIT, { dal: '2026-01-19', al: '2999-01-19', visibileDal: '2026-01-19' })]);
  // Il modello vero: con righe diverse l'interruttore vero spegne, programma o accende il sito
  vi.spyOn(SitoWebGdo, 'findByPk').mockImplementation((async () => rigaDelSito()) as unknown as typeof SitoWebGdo.findByPk);
  vi.spyOn(GDO, 'findByPk').mockImplementation((async () => ({ nome_gdo: 'Conad <Nord>' })) as unknown as typeof GDO.findByPk);
});

describe('sito non configurato', () => {
  it.each(PERCORSI_DEL_SITO)('%s prosegue fino alla SPA, come ogni altro percorso', async percorso => {
    const [res, altra] = [await chiedi(percorso), await chiedi('/pagina-del-gestionale')];

    expect(res.status).toBe(200);
    expect(res.text).toBe(SPA);
    const intestazioni = (risposta: typeof res) => ({ ...risposta.headers, date: null });
    expect(intestazioni(res)).toEqual(intestazioni(altra));
    expect(build.render).not.toHaveBeenCalled();
  });

  it.each(PERCORSI_DEL_SITO)('%s prosegue anche se l\'interruttore non si legge', async percorso => {
    rigaDelSito.mockImplementation(() => { throw new Error('database fermo'); });
    const res = await chiedi(percorso);
    expect([res.status, res.text]).toEqual([200, SPA]);
  });

  it('l\'interruttore si legge solo per i percorsi del sito', async () => {
    await chiedi('/pagina-del-gestionale');
    await chiedi('/offertex');
    expect(SitoWebGdo.findByPk).not.toHaveBeenCalled();

    await chiedi('/offerte');
    expect(SitoWebGdo.findByPk).toHaveBeenCalledTimes(1);
  });
});

describe('sito configurato', () => {
  const datiResi = () => build.render.mock.calls[0][0] as DatiPagina;

  beforeEach(() => {
    container.bind(TYPES.AgenziaLib).toConstantValue({});
  });

  afterEach(async () => {
    await container.unbind(TYPES.AgenziaLib);
  });

  it('prima della data di avvio risponde "in arrivo", fuori dai motori di ricerca', async () => {
    rigaDelSito.mockReturnValue({ data_avvio: '2999-01-19' });

    for (const percorso of ['/offerte', '/offerte/superstore/lazio']) {
      build.render.mockClear();
      const res = await chiedi(percorso);

      expect(res.status).toBe(200);
      expect(res.text).toContain('<main>pagina in-arrivo</main>');
      expect(res.text).toContain('<meta name="robots" content="noindex">');
      expect(datiResi()).toMatchObject({ tipo: 'in-arrivo', dal: '2999-01-19', cornice: { nomeGdo: 'Conad <Nord>', logo: null } });
    }
  });

  it('in linea risponde la pagina HTML con lo script, i css e i dati protetti', async () => {
    rigaDelSito.mockReturnValue({ data_avvio: '2026-01-19' });

    const res = await chiedi('/offerte');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('<div id="sito-offerte"><main>pagina scelta</main></div>');
    expect(res.text).toContain('<script type="module" src="/assets/ingresso-a1.js"></script>');
    expect(res.text).toContain('<link rel="stylesheet" href="/assets/sito-b2.css"><link rel="stylesheet" href="/assets/react-d4.css">');
    expect(res.text).not.toContain('noindex');
    // Il nome della GDO non apre un tag ne' nel titolo ne' nei dati
    expect(res.text).not.toContain('<Nord>');
    const dati = /<script type="application\/json" id="sito-offerte-dati">(.*?)<\/script>/.exec(res.text)?.[1];
    expect(JSON.parse(dati ?? '')).toEqual(datiResi());
  });

  it('dello stile salvato non esce il guid del logo', async () => {
    const stile = { marchio: '#111111', logo: { id: 'id-logo', guid: 'guid-di-olimpo' } };
    rigaDelSito.mockReturnValue({ data_avvio: '2026-01-19', stile });

    const res = await chiedi('/offerte');

    expect(datiResi().cornice).toMatchObject({ stile: { marchio: '#111111' }, logo: '/offerte/immagini/composizione/id-logo' });
    expect(res.text).not.toContain('guid-di-olimpo');
  });

  it('robots.txt e sitemap.xml sono del sito, non della SPA', async () => {
    rigaDelSito.mockReturnValue({ data_avvio: '2026-01-19', url_pubblico: 'https://offerte.esempio.it' });

    const [robots, sitemap] = [await chiedi('/robots.txt'), await chiedi('/sitemap.xml')];

    expect(robots.headers['content-type']).toContain('text/plain');
    expect(robots.text).toContain('Sitemap: https://offerte.esempio.it/sitemap.xml');
    expect(sitemap.headers['content-type']).toContain('application/xml');
    expect(sitemap.text).toContain('<loc>https://offerte.esempio.it/offerte/superstore/nord</loc>');
  });

  it('/offerte/ e /Offerte rimandano a /offerte', async () => {
    rigaDelSito.mockReturnValue({ data_avvio: '2026-01-19' });
    for (const percorso of ['/offerte/', '/Offerte']) {
      const res = await chiedi(percorso);
      expect([res.status, res.headers.location]).toEqual([301, '/offerte']);
    }
  });

  it.each(['/offerte/superstore/lazio', '/offerte/niente/di/simile', '/offerte/negozio/00000000-nessuno', '/offerte/%3Cscript%3E', '/offerte/assets/ingresso.js'])(
    '%s non esiste: 404 in HTML del sito, mai la SPA', async percorso => {
      rigaDelSito.mockReturnValue({ data_avvio: '2026-01-19' });

      const res = await chiedi(percorso);

      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('<main>pagina non-trovata</main>');
      expect(res.text).toContain('<meta name="robots" content="noindex">');
    });

  it('HEAD risponde come GET, senza corpo', async () => {
    rigaDelSito.mockReturnValue({ data_avvio: '2026-01-19' });

    const res = await chiedi('/offerte', 'head');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toBeFalsy();
  });

  it('un POST non e\' del sito', async () => {
    rigaDelSito.mockReturnValue({ data_avvio: '2026-01-19' });

    const [res, altro] = [await chiedi('/offerte', 'post'), await chiedi('/pagina-del-gestionale', 'post')];

    expect(res.status).toBe(altro.status);
    expect(res.status).toBe(404);
    expect(build.render).not.toHaveBeenCalled();
    expect(SitoWebGdo.findByPk).not.toHaveBeenCalled();
  });

  it('se la pagina non si genera risponde 500 in HTML senza dettagli, mai la SPA', async () => {
    rigaDelSito.mockReturnValue({ data_avvio: '2026-01-19' });
    build.render.mockRejectedValueOnce(new Error('dettaglio interno'));

    const res = await chiedi('/offerte');

    expect(res.status).toBe(500);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text).toContain('Le offerte non sono disponibili');
    expect(res.text).not.toContain('dettaglio interno');
    expect(res.text).not.toContain('id="root"');
  });

  it('se il database si ferma dopo, risponde 500 in HTML: con il sito configurato la SPA sarebbe la pagina sbagliata', async () => {
    const app = await createHttpApp();
    const chiediAncora = () => request(app).get('/offerte').set('Accept', 'text/html');
    rigaDelSito.mockReturnValue({ data_avvio: '2026-01-19' });
    expect((await chiediAncora()).status).toBe(200);

    rigaDelSito.mockImplementation(() => { throw new Error('database fermo'); });
    const res = await chiediAncora();
    expect(res.status).toBe(500);
    expect(res.text).toContain('Le offerte non sono disponibili');
    expect(res.text).not.toContain('database fermo');
  });
});

it('l\'app si crea senza il contenitore: i servizi si chiedono alla prima richiesta che li usa', async () => {
  expect(container.isBound(TYPES.AgenziaLib)).toBe(false);
  await expect(createHttpApp()).resolves.toBeTypeOf('function');
});
