import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Blocco, type Regia, REGIA_VUOTA, VISIBILE_A_TUTTI } from '../../../../lib/sitoWeb/regia/tipi';
import type { Ritocco } from '../../../../lib/sitoWeb/tipi';
import type { VolantinoLetto } from '../../interfaces/IEdizioneWebService';

const finti = vi.hoisted(() => ({
  chiamaHttp: vi.fn(),
  cache: new Map<string, unknown>(),
  scritture: [] as Array<[string, number]>,
}));
vi.mock('../../repositories/SitoPubblicoRepository', async () => (await import('./letture')).sitoPubblico);
vi.mock('../../repositories/RegiaWebRepository', async () => (await import('./letture')).regiaWeb);
vi.mock('../../repositories/VesteWebRepository', async () => (await import('./letture')).vesteWeb);
vi.mock('../../repositories/NegoziWebRepository', async () => (await import('./letture')).negoziWeb);
vi.mock('../../http/clienteHttp', async importOriginal => ({ ...await importOriginal<typeof import('../../http/clienteHttp')>(), chiamaHttp: finti.chiamaHttp }));
vi.mock('../../services/cacheConsultazione', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/cacheConsultazione')>(),
  CACHE_CONSULTAZIONE_REDIS: {
    leggi: async (chiave: string) => finti.cache.get(chiave) ?? null,
    scrivi: async (chiave: string, valore: unknown, secondi: number) => { finti.cache.set(chiave, valore); finti.scritture.push([chiave, secondi]); },
  },
}));
vi.mock('../../services/configPerGdo', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/configPerGdo')>(), idGdoCliente: vi.fn(async () => 'gdo-cliente'),
}));
vi.mock('../../logger', () => ({ log: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { container, TYPES } from '../../di';
import { ErroreHttp } from '../../http/clienteHttp';
import { log } from '../../logger';
import { GDO } from '../../models/gdo';
import { SitoWebGdo } from '../../models/sito_web_gdo';
import { creaSitoPubblico } from '..';
import { CLUB, edizione, GUID_PDF, KIT, lettura, NEGOZIO, negozio, offerta, SCENA, scelta, testata, TESTATA_CLUB, TITOLO, volantino } from './dati';
import { azzeraLetture, negoziWeb, regiaWeb, sitoPubblico as repository, vesteWeb } from './letture';

const WEBP = Buffer.from('pagina-di-prova');
const JPEG = Buffer.from('ritaglio-di-prova');
const GUID_LOGO = '66666666-6666-4666-8666-666666666666';
const ID_LOGO = '77777777-7777-4777-8777-777777777777';
const [A, B, SENZA_RIQUADRO] = ['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb', 'cccccccccccccccc'];

let riga: Record<string, unknown> | null;
let letto: VolantinoLetto;
let ritocchi: Map<string, Ritocco[]>;
/** Un'impronta nuova in ogni test: i ritagli restano nella memoria del processo. */
let numero = 0;
let impronta: string;

/** Nuova in ogni test: ha una memoria sua di che cosa si vede. */
let app: express.Express;
const chiedi = (resto: string, metodo: 'get' | 'head' = 'get') => request(app)[metodo](`/offerte/immagini/${KIT}/${impronta}/${resto}`);

const daOlimpo = (dpi: number | null, { stato = 200, tipo = 'image/webp' } = {}) =>
  finti.chiamaHttp.mockImplementation(async () => new Response(new Uint8Array(WEBP), { status: stato, headers: { 'content-type': tipo, ...(dpi && { 'X-Olimpo-Dpi': String(dpi) }) } }));
const urlChiesto = (chiamata = 0) => new URL(finti.chiamaHttp.mock.calls[chiamata][0] as string);

const ritaglioDaOlimpo = (dpi: number) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(new Uint8Array(JPEG), {
  headers: { 'content-type': 'image/jpeg', 'x-olimpo-ritaglio': '1', 'cache-control': dpi === 300 ? 'public, max-age=31536000' : 'no-store' },
}));

/** Il tempo dopo il quale una modifica vale anche per le immagini. */
const passaUnSecondo = () => void vi.advanceTimersByTime(1000);

/** Tutto quello che esce dal server: corpo, intestazioni e log. */
const uscito = (res: request.Response): string => JSON.stringify([res.text, String(res.body), res.headers, vi.mocked(log.warn).mock.calls, vi.mocked(log.error).mock.calls]);

beforeAll(() => {
  container.bind(TYPES.AgenziaLib).toConstantValue({});
});
afterAll(async () => {
  await container.unbind(TYPES.AgenziaLib);
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
  vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00Z'), toFake: ['Date', 'performance'] });
  app = express().use(creaSitoPubblico({ cartellaClient: '', render: () => ({ html: '' }) })).use((_req, res) => void res.status(200).send('SPA'));
  finti.cache.clear();
  finti.scritture.length = 0;
  numero += 1;
  impronta = numero.toString(16).padStart(16, '0');
  azzeraLetture();
  riga = { data_avvio: '2027-01-01' };
  ritocchi = new Map();
  letto = edizione(KIT, [
    offerta(A, { posizioni: [{ pagina: 1, riquadro: null }, { pagina: 2, riquadro: { x: 0.1, y: 0.2 + numero / 1000, w: 0.3, h: 0.25 } }] }), offerta(B),
    offerta(SENZA_RIQUADRO, { posizioni: [{ pagina: 1, riquadro: null }], haRitaglio: false }),
  ], { improntaPdf: impronta });
  repository.volantiniDelSito.mockResolvedValue([volantino(KIT)]);
  repository.contenutoEdizione.mockImplementation(async () => letto);
  repository.ritocchiDeiVolantini.mockImplementation(async () => ritocchi);
  vi.spyOn(GDO, 'findByPk').mockImplementation((async () => null) as unknown as typeof GDO.findByPk);
  vi.spyOn(SitoWebGdo, 'findByPk').mockImplementation((async () => riga) as unknown as typeof SitoWebGdo.findByPk);
});

describe('una pagina del volantino', () => {
  it('arriva da Olimpo con il PDF dell\'edizione, e il browser la richiede ogni volta', async () => {
    daOlimpo(150);
    const res = await chiedi('2/normale');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(WEBP);
    expect(res.headers).toMatchObject({ 'content-type': 'image/webp', 'cache-control': 'private, no-cache', 'x-olimpo-dpi': '150', etag: expect.stringMatching(/^"[0-9a-f]{32}"$/) });
    expect(urlChiesto().pathname).toMatch(/\/materiali\/getThumbnailMaterialePdfs$/);
    expect(Object.fromEntries(urlChiesto().searchParams)).toEqual({ id: GUID_PDF, page: '2', dpi: '150' });
    expect(uscito(res)).not.toContain(GUID_PDF);
  });

  it('la miniatura e\' di una misura sola, nella proporzione della pagina', async () => {
    daOlimpo(150);
    await chiedi('1/miniatura');
    expect(Object.fromEntries(urlChiesto().searchParams)).toEqual({ id: GUID_PDF, page: '1', dpi: '150', width: '480', height: '640' });
  });

  it('chi ha gia\' la versione definitiva riceve 304 senza chiamare Olimpo', async () => {
    daOlimpo(300);
    const { headers: { etag } } = await chiedi('1/alta');
    finti.chiamaHttp.mockClear();

    const res = await chiedi('1/alta').set('If-None-Match', etag);

    expect(res.status).toBe(304);
    expect(finti.chiamaHttp).not.toHaveBeenCalled();
    expect((await chiedi('2/alta').set('If-None-Match', etag)).status).toBe(200);
  });

  it('la pagina a 150 dpi al posto di quella a 300 non si conserva', async () => {
    daOlimpo(150);
    const res = await chiedi('1/alta');

    expect(urlChiesto().searchParams.get('dpi')).toBe('300');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers).not.toHaveProperty('etag');
    expect(res.headers['x-olimpo-dpi']).toBe('150');
  });

  it('con HEAD dice la risoluzione senza scaricare la pagina', async () => {
    finti.chiamaHttp.mockImplementation(async () => new Response(null, { headers: { 'content-type': 'image/webp', 'X-Olimpo-Dpi': '300' } }));
    const res = await chiedi('1/alta', 'head');

    expect(finti.chiamaHttp).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ method: 'HEAD' }));
    expect(res.status).toBe(200);
    expect(res.headers['x-olimpo-dpi']).toBe('300');
  });

  it('chiesta da piu\' browser insieme si chiede a Olimpo una volta sola', async () => {
    let rispondi: (risposta: Response) => void = () => undefined;
    finti.chiamaHttp.mockImplementation(() => new Promise<Response>(fatto => { rispondi = fatto; }));
    const insieme = Promise.all([chiedi('1/normale'), chiedi('1/normale'), chiedi('1/normale')]);
    await vi.waitFor(() => expect(repository.contenutoEdizione).toHaveBeenCalledTimes(3));
    await new Promise(fatto => setImmediate(fatto));
    rispondi(new Response(new Uint8Array(WEBP), { headers: { 'content-type': 'image/webp', 'X-Olimpo-Dpi': '150' } }));

    expect((await insieme).map(({ status, body }) => [status, body])).toEqual([[200, WEBP], [200, WEBP], [200, WEBP]]);
    expect(finti.chiamaHttp).toHaveBeenCalledTimes(1);
  });

  it('una pagina oltre l\'ultima, un\'altra impronta e "nessuna foto" sono 404', async () => {
    daOlimpo(150);
    for (const percorso of [`${impronta}/3/normale`, 'ffffffffffffffff/1/normale']) expect((await request(app).get(`/offerte/immagini/${KIT}/${percorso}`)).status).toBe(404);
    expect(finti.chiamaHttp).not.toHaveBeenCalled();

    // Un PDF che non c'e' piu': Olimpo risponde 200 con l'immagine "nessuna foto"
    daOlimpo(null, { tipo: 'image/jpeg' });
    const res = await chiedi('1/normale');
    expect(res.status).toBe(404);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers.etag ?? '').not.toMatch(/^"[0-9a-f]{32}"$/);
  });

  it('se Olimpo non risponde, o sbaglia, e\' un 502 senza dettagli', async () => {
    finti.chiamaHttp.mockRejectedValueOnce(new ErroreHttp('rete', 'http://olimpo-interno:4000/materiali', true));
    const senzaRisposta = await chiedi('1/normale');
    daOlimpo(null, { stato: 500, tipo: 'application/json' });
    const conErrore = await chiedi('1/normale');

    for (const res of [senzaRisposta, conErrore]) {
      expect(res.status).toBe(502);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.text).toBe('Immagine non disponibile');
      expect(uscito(res)).not.toContain(GUID_PDF);
    }
    expect(log.warn).toHaveBeenCalledTimes(2);
  });
});

describe('il box stampato di un\'offerta', () => {
  it('e\' il ritaglio della prima posizione con un riquadro, nelle due misure', async () => {
    const fetchFinto = ritaglioDaOlimpo(300);

    for (const [misura, lato] of [['piccolo', '240'], ['grande', '1200']]) {
      fetchFinto.mockClear();
      const res = await chiedi(`ritaglio/${A}/${misura}`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(JPEG);
      expect(res.headers).toMatchObject({ 'content-type': 'image/jpeg', 'cache-control': 'private, no-cache', etag: expect.stringMatching(/^"[0-9a-f]{32}"$/) });
      const { searchParams } = new URL(fetchFinto.mock.calls[0][0] as string);
      expect(Object.fromEntries(searchParams)).toMatchObject({ id: GUID_PDF, page: '2', lato, proporzione: '0.75' });
      expect(uscito(res)).not.toContain(GUID_PDF);
    }
    // Il grande resta su Redis meno del piccolo
    expect(finti.scritture.map(([, secondi]) => secondi)).toEqual([86_400, 3_600]);
  });

  it('si fa una volta sola, anche per piu\' browser insieme, e con l\'ETag non si legge nemmeno', async () => {
    const fetchFinto = ritaglioDaOlimpo(300);
    const [primo] = await Promise.all([chiedi(`ritaglio/${A}/piccolo`), chiedi(`ritaglio/${A}/piccolo`)]);
    // Senza Redis resta nella memoria del processo
    finti.cache.clear();
    expect((await chiedi(`ritaglio/${A}/piccolo`)).status).toBe(200);
    expect((await chiedi(`ritaglio/${A}/piccolo`).set('If-None-Match', primo.headers.etag)).status).toBe(304);
    expect(fetchFinto).toHaveBeenCalledTimes(1);
  });

  it('dalla pagina a 150 dpi non si conserva nel browser, e in memoria resta pochi minuti', async () => {
    const fetchFinto = ritaglioDaOlimpo(150);
    const res = await chiedi(`ritaglio/${A}/grande`);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers).not.toHaveProperty('etag');
    expect(finti.scritture).toEqual([]);

    await chiedi(`ritaglio/${A}/grande`);
    expect(fetchFinto).toHaveBeenCalledTimes(1);

    ritaglioDaOlimpo(300);
    vi.setSystemTime(new Date('2027-01-10T12:03:01Z'));
    expect((await chiedi(`ritaglio/${A}/grande`)).headers['cache-control']).toBe('private, no-cache');
  });

  it('nascosta, inventata o senza riquadro e\' 404', async () => {
    const fetchFinto = ritaglioDaOlimpo(300);
    expect((await chiedi(`ritaglio/${B}/piccolo`)).status).toBe(200);
    fetchFinto.mockClear();

    ritocchi.set(KIT, [{ chiave: `chiave-${B}`, tipo: 'nascondi', valore: null }]);
    passaUnSecondo();
    for (const id of [B, 'dddddddddddddddd', SENZA_RIQUADRO]) expect((await chiedi(`ritaglio/${id}/piccolo`)).status).toBe(404);
    expect(fetchFinto).not.toHaveBeenCalled();
  });
});

describe('un\'immagine della veste', () => {
  const TITOLO_WEBP = Buffer.from('titolo-di-prova');

  beforeEach(() => {
    repository.vesteDelVolantino.mockResolvedValue({ certa: true, lettura: lettura() });
    vesteWeb.contenutoImmagineVeste.mockResolvedValue(TITOLO_WEBP);
  });

  it('viene dal database, una volta sola, e con l\'ETag non si rilegge', async () => {
    const res = await chiedi(`veste/${TITOLO}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(TITOLO_WEBP);
    expect(res.headers).toMatchObject({ 'content-type': 'image/webp', 'cache-control': 'private, no-cache', etag: expect.stringMatching(/^"[0-9a-f]{32}"$/) });
    expect(vesteWeb.contenutoImmagineVeste).toHaveBeenCalledWith('gdo-cliente', TITOLO);

    expect((await chiedi(`veste/${TITOLO}`)).status).toBe(200);
    expect((await chiedi(`veste/${TITOLO}`).set('If-None-Match', res.headers.etag)).status).toBe(304);
    expect(vesteWeb.contenutoImmagineVeste).toHaveBeenCalledTimes(1);
    expect(finti.chiamaHttp).not.toHaveBeenCalled();
  });

  it('di un altro volantino, di un altro PDF o non piu\' conservata e\' 404', async () => {
    expect((await chiedi('veste/ffff000000000001')).status).toBe(404);
    expect((await request(app).get(`/offerte/immagini/${KIT}/ffffffffffffffff/veste/${TITOLO}`)).status).toBe(404);
    expect(vesteWeb.contenutoImmagineVeste).not.toHaveBeenCalled();

    vesteWeb.contenutoImmagineVeste.mockResolvedValue(null);
    const senza = await chiedi(`veste/${SCENA}`);
    expect([senza.status, senza.headers['cache-control']]).toEqual([404, 'no-store']);
    expect(vesteWeb.contenutoImmagineVeste).toHaveBeenCalledWith('gdo-cliente', SCENA);
  });
});

describe('le immagini riservate a un punto vendita', () => {
  const FOTO = { id: '88888888-7777-4777-8777-777777777777', guid: '88888888-6666-4666-8666-666666666666' };
  const daNegozio = (resto: string, cifre = NEGOZIO.slice(0, 8)) => request(app).get(`/offerte/immagini/negozio/${cifre}/${resto}`);

  it('rispondono dal suo indirizzo, altrove sono 404 anche con un ETag buono', async () => {
    const soloSuo = { puntiVendita: [NEGOZIO] };
    const foto: Blocco = { id: 'b-foto', tipo: 'immagine', titolo: '', immagine: FOTO, descrizione: '', collegamento: null, visibilita: { ...VISIBILE_A_TUTTI, ...soloSuo } };
    const regia: Regia = { ...REGIA_VUOTA, capitoli: { [`g-${CLUB}`]: scelta({ visibilita: soloSuo }) }, blocchi: [foto] };
    regiaWeb.regiePubblicate.mockResolvedValue([regia]);
    repository.vesteDelVolantino.mockResolvedValue({ certa: true, lettura: { ...lettura(), capitoli: [{ ...lettura().capitoli[1], pagine: [2] }] } });
    vesteWeb.graficheDellaGdo.mockResolvedValue([testata(CLUB, 'Club')]);
    vesteWeb.contenutoImmagineVeste.mockResolvedValue(WEBP);
    negoziWeb.negoziDelSito.mockImplementation(async (_idGdo: string, { cifre }: { cifre: string }) => (cifre === NEGOZIO.slice(0, 8) ? [negozio()] : []));
    ritaglioDaOlimpo(300);
    daOlimpo(null, { tipo: 'image/png' });

    for (const resto of [`${KIT}/${impronta}/ritaglio/${A}/piccolo`, `${KIT}/${impronta}/veste/${TESTATA_CLUB}`, `composizione/${FOTO.id}/${KIT}`]) {
      const sua = await daNegozio(resto);
      expect([resto, sua.status]).toEqual([resto, 200]);
      for (const altrove of [request(app).get(`/offerte/immagini/${resto}`), daNegozio(resto, '00000000')]) {
        const res = await altrove.set('If-None-Match', sua.headers.etag);
        expect([resto, res.status, res.headers['cache-control']]).toEqual([resto, 404, 'no-store']);
      }
    }
  });
});

describe('quando si vedono', () => {
  it('ritirato o non ancora visibile: 404 anche con un ETag buono', async () => {
    daOlimpo(150);
    const { headers: { etag } } = await chiedi('1/normale');
    finti.chiamaHttp.mockClear();

    for (const volantini of [[], [volantino(KIT, { visibileDal: '2027-01-11' })]]) {
      repository.volantiniDelSito.mockResolvedValue(volantini);
      passaUnSecondo();
      for (const percorso of ['1/normale', `ritaglio/${A}/piccolo`]) {
        const res = await chiedi(percorso).set('If-None-Match', etag);
        expect(res.status).toBe(404);
        expect(res.headers['cache-control']).toBe('no-store');
      }
    }
    expect(finti.chiamaHttp).not.toHaveBeenCalled();
  });

  it('prima della data di avvio 404; con il sito non configurato la richiesta prosegue', async () => {
    riga = { data_avvio: '2027-01-11' };
    expect((await chiedi('1/normale')).status).toBe(404);
    expect(repository.volantiniDelSito).not.toHaveBeenCalled();
    riga = null;
    passaUnSecondo();
    expect((await chiedi('1/normale')).text).toBe('SPA');
  });
});

describe('che cosa si vede si legge una volta al secondo', () => {
  /** Ogni lettura che passa dal database. */
  const letture = () => [
    vi.mocked(SitoWebGdo.findByPk), repository.volantiniDelSito, repository.ritocchiDeiVolantini, regiaWeb.regiePubblicate, negoziWeb.negoziDelSito,
  ].map(({ mock }) => mock.calls.length);

  it('per tutte le immagini di una pagina insieme, e anche per i 304', async () => {
    ritaglioDaOlimpo(300);
    daOlimpo(150);
    const insieme = await Promise.all(Array.from({ length: 30 }, (_, i) => chiedi([`ritaglio/${A}/piccolo`, `ritaglio/${B}/piccolo`, '1/normale'][i % 3])));
    expect(insieme.map(({ status }) => status)).toEqual(Array(30).fill(200));
    expect((await chiedi(`ritaglio/${A}/piccolo`).set('If-None-Match', insieme[0].headers.etag)).status).toBe(304);
    // Dell'interruttore due: se il sito c'e' e se e' in linea
    expect(letture()).toEqual([2, 1, 1, 1, 0]);

    passaUnSecondo();
    expect((await chiedi(`ritaglio/${A}/piccolo`)).status).toBe(200);
    expect(letture()).toEqual([4, 2, 2, 2, 0]);
  });

  it('una regia o un\'edizione nuova valgono dopo un secondo, il giorno dopo subito', async () => {
    ritaglioDaOlimpo(300);
    const stato = async (offerta = A) => (await chiedi(`ritaglio/${offerta}/piccolo`)).status;
    repository.volantiniDelSito.mockImplementation(async (_idGdo: string, oggi: string) => (oggi === '2027-01-10' ? [volantino(KIT, { versioneVeste: 'v1' })] : []));
    expect(await stato()).toBe(200);

    regiaWeb.regiePubblicate.mockResolvedValue([{ formato: 1 }]);
    passaUnSecondo();
    expect(await stato()).toBe(404);
    regiaWeb.regiePubblicate.mockResolvedValue([REGIA_VUOTA]);
    letto = { ...letto, contenuto: { ...letto.contenuto, offerte: letto.contenuto.offerte.filter(({ id }) => id !== A) } };
    passaUnSecondo();
    expect([await stato(), await stato(B)]).toEqual([404, 200]);

    vi.setSystemTime(new Date('2027-01-10T23:00:00Z'));
    expect(await stato(B)).toBe(404);
  });

  it('una lettura fallita non resta', async () => {
    ritaglioDaOlimpo(300);
    for (const lettura of [repository.volantiniDelSito, repository.ritocchiDeiVolantini]) {
      lettura.mockRejectedValueOnce(new Error('database fermo'));
      expect((await chiedi(`ritaglio/${A}/piccolo`)).status).toBe(500);
      expect((await chiedi(`ritaglio/${A}/piccolo`)).status).toBe(200);
      passaUnSecondo();
    }
  });
});

describe('il logo e le immagini caricate', () => {
  const caricata = (id: string) => request(app).get(`/offerte/immagini/composizione/${id}`);

  it('si chiedono con l\'id, mai con il guid di Olimpo', async () => {
    riga = { data_avvio: '2027-01-01', stile: { logo: { id: ID_LOGO, guid: GUID_LOGO } } };
    daOlimpo(null, { tipo: 'image/png' });

    const res = await caricata(ID_LOGO);
    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({ 'content-type': 'image/png', 'cache-control': 'private, no-cache' });
    expect(urlChiesto().searchParams.get('guidId')).toBe(GUID_LOGO);
    expect(uscito(res)).not.toContain(GUID_LOGO);

    expect((await caricata(GUID_LOGO)).status).toBe(404);
    expect(finti.chiamaHttp).toHaveBeenCalledTimes(1);
  });

  it('quella di un blocco risponde solo con il volantino della sua pagina', async () => {
    const visibilita = { ...VISIBILE_A_TUTTI, al: '2027-01-10' };
    const foto: Blocco = { id: 'b-foto', tipo: 'immagine', titolo: '', immagine: { id: ID_LOGO, guid: GUID_LOGO }, descrizione: 'Il negozio', collegamento: null, visibilita };
    riga = { data_avvio: '2027-01-01', composizione: { formato: 2, blocchi: [{ posizione: 'fine', blocco: foto }] } };
    daOlimpo(null, { tipo: 'image/png' });

    expect((await caricata(ID_LOGO)).status).toBe(404);
    const res = await caricata(`${ID_LOGO}/${KIT}`);
    expect(res.status).toBe(200);
    expect(uscito(res)).not.toContain(GUID_LOGO);

    vi.setSystemTime(new Date('2027-01-11T12:00:00Z'));
    expect((await caricata(`${ID_LOGO}/${KIT}`)).status).toBe(404);
    vi.setSystemTime(new Date('2027-01-10T12:00:00Z'));
    expect((await caricata(`${ID_LOGO}/${KIT}`)).status).toBe(200);
    repository.volantiniDelSito.mockResolvedValue([]);
    passaUnSecondo();
    expect((await caricata(`${ID_LOGO}/${KIT}`)).status).toBe(404);
  });

  it('prima dell\'apertura esce il logo, che sta nella pagina "in arrivo", e non le immagini dei blocchi', async () => {
    riga = { data_avvio: '2027-01-11', stile: { logo: { id: ID_LOGO, guid: GUID_LOGO } } };
    daOlimpo(null, { tipo: 'image/png' });
    expect((await caricata(ID_LOGO)).status).toBe(200);
    expect((await caricata(`${ID_LOGO}/${KIT}`)).status).toBe(404);
    expect(repository.volantiniDelSito).not.toHaveBeenCalled();
  });

  it('un SVG, che aperto da solo eseguirebbe i suoi script, non esce', async () => {
    riga = { data_avvio: '2027-01-01', stile: { logo: { id: ID_LOGO, guid: GUID_LOGO } } };
    daOlimpo(null, { tipo: 'image/svg+xml' });
    expect((await caricata(ID_LOGO)).status).toBe(404);
  });
});
