import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BusinessError, NotFoundError } from '../../../../lib/errors';
import { ServerCall } from '../../../../lib/server_call';
import { apiEdizioni, baseImmaginiAnteprima, percorsoImmaginePagina, percorsoImmagineVeste, percorsoRitaglio } from '../../../../lib/sitoWeb/percorsi';
import type { ContenutoEdizione, EsitoAggiornamento, EsitoKit } from '../../../../lib/sitoWeb/tipi';
import type { EdizioneLetta, IEdizioneWebService, KitLetto } from '../../interfaces/IEdizioneWebService';
import type { RispondiImmagine } from '../../interfaces/ISitoWebService';

// Le API delle edizioni web dei kit: permessi, GDO del sito, corpi e id controllati, esiti HTTP con il motivo
// che arriva al client, Registro Audit, avviso alle pagine aperte e immagini solo con l'impronta giusta.

const permessi = vi.hoisted(() => ({ concessi: new Set<string>() }));
const cliente = vi.hoisted(() => ({ idGdo: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as string | null }));
const finti = vi.hoisted(() => ({ paginaDelKit: vi.fn(), rispondiImmagine: vi.fn(), rispondiImmagineVeste: vi.fn() }));

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: (codici: string | string[]) => (_req: Request, res: Response, next: NextFunction) => {
    if ([codici].flat().some(codice => permessi.concessi.has(codice))) return next();
    res.status(403).json({ codici: [codici].flat() });
  },
}));
vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../../ws-server', () => ({ emitToClients: vi.fn() }));
vi.mock('../../services/configPerGdo', async (importOriginal) => ({
  ...(await importOriginal<object>()), idGdoCliente: async () => cliente.idGdo,
}));
// Conta solo senza cliente: chi chiede non ha una GDO
vi.mock('../../accessi/contestoAccesso', async (importOriginal) => ({
  ...(await importOriginal<object>()), gdoOperativaPerRichiesta: async () => null,
}));
vi.mock('../../sitoPubblico/datiSito', () => ({ paginaDelKit: finti.paginaDelKit }));
vi.mock('../../sitoPubblico/immagini', () => ({ rispondiImmagine: finti.rispondiImmagine, rispondiImmagineVeste: finti.rispondiImmagineVeste }));

import { cambioDatiRealtime, type Emetti, EVENTO_DATI_CAMBIATI } from '../../middleware/cambioDatiRealtime';
import { AuditLogService } from '../../services/AuditLogService';
import { EdizioneWebController } from '../EdizioneWebController';

const GDO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ALTRA_GDO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const UTENTE = '11111111-1111-4111-8111-111111111111';
const KIT = '00000000-0000-4000-8000-000000000001';
const FIGLIO = '00000000-0000-4000-8000-000000000002';
const IMPRONTA_SITO = '0123456789abcdef';
const IMPRONTA_VIVA = 'fedcba9876543210';

const contenuto = (improntaPdf: string): ContenutoEdizione => ({ formato: 1, insegna: 'Insegna Prova', area: 'Area Prova', improntaPdf, proporzioni: [0.7], offerte: [] });
const privato = { idPdf: 'pdf-inventato', chiavi: {}, semaforo: { colore: 'verde' as const } };
const EDIZIONE: EdizioneLetta = { idKit: KIT, versione: 2, contenuto: contenuto(IMPRONTA_SITO), privato };
const VIVO: KitLetto = { idKit: KIT, contenuto: contenuto(IMPRONTA_VIVA), privato, idPromo: 'p1', idCanale: 'c1', idArea: 'a1', idFormato: 'f1', dal: '2027-03-01', al: '2027-03-14' };

const esito = (cosa: EsitoAggiornamento, messaggio: string | null = null, idKit = KIT): EsitoKit => ({ idKit, nome: 'Volantino, Insegna Prova', esito: cosa, messaggio });

function creaApp({ idUtente = UTENTE as string | null } = {}) {
  const edizioni = {
    creaEdizione: vi.fn<IEdizioneWebService['creaEdizione']>(async () => esito('aggiornato')),
    aggiornaKit: vi.fn<IEdizioneWebService['aggiornaKit']>(async () => [esito('aggiornato')]),
    stato: vi.fn<IEdizioneWebService['stato']>(async () => ({ stato: 'non-configurato' })),
    confronto: vi.fn<IEdizioneWebService['confronto']>(async idKit => ({
      idKit, nome: 'Volantino, Insegna Prova', impronta: 'i1', nonAmmesso: null, semaforo: { colore: 'verde' }, confronto: null, orfani: [], gruppo: [],
    })),
    dopoPubblicazione: vi.fn<IEdizioneWebService['dopoPubblicazione']>(async () => undefined),
    leggiKit: vi.fn<IEdizioneWebService['leggiKit']>(async () => VIVO),
    ultimaEdizione: vi.fn<IEdizioneWebService['ultimaEdizione']>(async () => EDIZIONE),
    edizioniDeiKit: vi.fn<IEdizioneWebService['edizioniDeiKit']>(async () => new Map()),
  };
  const audit = { entityChanged: vi.fn() };
  vi.spyOn(AuditLogService, 'getInstance').mockReturnValue(audit as unknown as AuditLogService);
  const emetti = vi.fn<Emetti>();

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    // La GDO della sessione e' un'altra: quella del sito e' sempre quella del cliente
    req.session = (idUtente ? { id_utente: idUtente, tipo_utente: 'Superadmin', id_gdo: ALTRA_GDO } : {}) as unknown as Request['session'];
    next();
  });
  // Come in middlewares.ts: l'avviso dei cambi di dati vale per tutte le API
  app.use('/api/', cambioDatiRealtime(emetti));
  new EdizioneWebController(edizioni).registerRoutes(app);
  return { app, edizioni, audit, emetti };
}

const api = (percorso: string) => `/api${percorso}`;
const immagine = (impronta: string) => percorsoImmaginePagina(baseImmaginiAnteprima(KIT, impronta), 1, 'normale');

beforeEach(() => {
  vi.clearAllMocks();
  permessi.concessi = new Set(['kit_runtime.visualizza', 'kit_runtime.pubblica', 'webpliant.cura_sito']);
  finti.paginaDelKit.mockResolvedValue({ tipo: 'volantino', anteprima: true });
  finti.rispondiImmagine.mockImplementation((async (_req, res) => { res.type('jpeg').send('immagine'); }) satisfies RispondiImmagine);
  finti.rispondiImmagineVeste.mockImplementation(async (_req: Request, res: Response) => { res.type('webp').send('veste'); });
});

afterEach(() => {
  cliente.idGdo = GDO;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('permessi, sessione e GDO', () => {
  const rotte: Array<[string, 'get' | 'post', string, string[]]> = [
    ['stato', 'get', api(apiEdizioni.stato(KIT)), ['kit_runtime.visualizza', 'webpliant.cura_sito']],
    ['confronto', 'get', api(apiEdizioni.confronto(KIT)), ['kit_runtime.visualizza', 'webpliant.cura_sito']],
    ['anteprima del kit', 'get', api(apiEdizioni.anteprima(KIT)), ['kit_runtime.visualizza']],
    ['pagina del PDF', 'get', immagine(IMPRONTA_SITO), ['kit_runtime.visualizza', 'webpliant.cura_sito']],
    ['box stampato', 'get', percorsoRitaglio(baseImmaginiAnteprima(KIT, IMPRONTA_SITO), IMPRONTA_VIVA, 'grande'), ['kit_runtime.visualizza', 'webpliant.cura_sito']],
    ['immagine della veste', 'get', percorsoImmagineVeste(baseImmaginiAnteprima(KIT, IMPRONTA_SITO), IMPRONTA_VIVA), ['kit_runtime.visualizza', 'webpliant.cura_sito']],
    ['aggiornamento', 'post', api(apiEdizioni.aggiorna(KIT)), ['kit_runtime.pubblica']],
    ['aggiornamento di piu\' kit', 'post', api(apiEdizioni.aggiornaKit), ['kit_runtime.pubblica']],
  ];
  const corpo = { impronta: 'i1', kit: [{ idKit: KIT, impronta: 'i1' }] };

  it.each(rotte)('%s: basta uno dei suoi permessi, gli altri non bastano', async (_nome, metodo, percorso, codici) => {
    const { app } = creaApp();
    for (const codice of codici) {
      permessi.concessi = new Set([codice]);
      expect((await request(app)[metodo](percorso).send(corpo)).status).toBe(200);
    }

    permessi.concessi = new Set(['kit_runtime.visualizza', 'kit_runtime.pubblica', 'webpliant.cura_sito', 'webpliant.modifica'].filter(codice => !codici.includes(codice)));
    const rifiutata = await request(app)[metodo](percorso).send(corpo);
    expect([rifiutata.status, rifiutata.body.codici]).toEqual([403, codici]);
  });

  it.each(rotte)('%s: chiedere un\'altra GDO e\' un 404, e il servizio non viene chiamato', async (_nome, metodo, percorso) => {
    const { app, edizioni } = creaApp();

    const risposta = await request(app)[metodo](percorso).query({ gdo: ALTRA_GDO }).send(corpo);

    expect(risposta.status).toBe(404);
    for (const metodoDelServizio of Object.values(edizioni)) expect(metodoDelServizio).not.toHaveBeenCalled();
  });

  it('senza un utente nella sessione non si aggiorna: 401', async () => {
    const { app, edizioni } = creaApp({ idUtente: null });

    expect((await request(app).post(api(apiEdizioni.aggiorna(KIT))).send({ impronta: 'i1' })).status).toBe(401);
    expect((await request(app).post(api(apiEdizioni.aggiornaKit)).send(corpo)).status).toBe(401);
    expect(edizioni.creaEdizione).not.toHaveBeenCalled();
    expect(edizioni.aggiornaKit).not.toHaveBeenCalled();
  });

  it('un id che non e\' un UUID e\' un 404, non un errore del database', async () => {
    const { app, edizioni } = creaApp();

    const stati = [
      await request(app).get('/api/edizioni-web/kit/k1'),
      await request(app).get('/api/edizioni-web/kit/k1/confronto'),
      await request(app).get('/api/edizioni-web/kit/k1/anteprima'),
      await request(app).post('/api/edizioni-web/kit/k1/aggiorna').send({ impronta: 'i1' }),
      await request(app).get(`/api/edizioni-web/kit/k1/immagini/${IMPRONTA_SITO}/1/normale`),
      await request(app).get(`/api/edizioni-web/kit/k1/immagini/${IMPRONTA_SITO}/veste/${IMPRONTA_VIVA}`),
    ].map(({ status }) => status);

    expect(stati).toEqual([404, 404, 404, 404, 404, 404]);
    expect(edizioni.stato).not.toHaveBeenCalled();
  });
});

describe('letture', () => {
  it('stato e confronto passano al servizio il kit e la GDO del sito', async () => {
    const { app, edizioni } = creaApp();

    expect((await request(app).get(api(apiEdizioni.stato(KIT)))).body).toEqual({ stato: 'non-configurato' });
    expect((await request(app).get(api(apiEdizioni.confronto(KIT)))).body).toMatchObject({ idKit: KIT, impronta: 'i1' });
    expect(edizioni.stato).toHaveBeenCalledWith(KIT, GDO);
    expect(edizioni.confronto).toHaveBeenCalledWith(KIT, GDO);
  });

  it('senza cliente e con un utente senza GDO lo stato e\' non configurato: la pagina del kit resta com\'era', async () => {
    cliente.idGdo = null;
    const { app, edizioni } = creaApp();

    const stato = await request(app).get(api(apiEdizioni.stato(KIT)));

    expect([stato.status, stato.body]).toEqual([200, { stato: 'non-configurato' }]);
    expect((await request(app).get('/api/edizioni-web/kit/k1')).status).toBe(404);
    expect((await request(app).get(api(apiEdizioni.confronto(KIT)))).status).toBe(400);
    expect(edizioni.stato).not.toHaveBeenCalled();
  });

  it('un kit di un\'altra GDO e\' un 404', async () => {
    const { app, edizioni } = creaApp();
    edizioni.stato.mockRejectedValue(new NotFoundError({ message: 'Volantino non trovato.', entityType: 'runtime_kit' }));

    const risposta = await request(app).get(api(apiEdizioni.stato(KIT)));

    expect([risposta.status, risposta.body.message]).toEqual([404, 'Volantino non trovato.']);
  });

  it('l\'anteprima parte dai dati vivi: va bene anche un kit mai pubblicato', async () => {
    const { app, edizioni } = creaApp();
    edizioni.ultimaEdizione.mockResolvedValue(null);

    const risposta = await request(app).get(api(apiEdizioni.anteprima(KIT)));

    expect([risposta.status, risposta.body]).toEqual([200, { tipo: 'volantino', anteprima: true }]);
    expect(finti.paginaDelKit).toHaveBeenCalledWith(GDO, VIVO);
  });

  it('l\'anteprima di un kit che non si puo\' leggere e\' un 422 con il motivo', async () => {
    const { app, edizioni } = creaApp();
    edizioni.leggiKit.mockRejectedValue(new BusinessError({ message: 'Manca il PDF del volantino.', rule: 'semaforo' }));

    const risposta = await request(app).get(api(apiEdizioni.anteprima(KIT)));

    expect([risposta.status, risposta.body.message]).toEqual([422, 'Manca il PDF del volantino.']);
  });
});

describe('immagini delle anteprime', () => {
  it('con l\'impronta del PDF sul sito si usa l\'edizione, senza rileggere il kit', async () => {
    const { app, edizioni } = creaApp();

    const risposta = await request(app).get(immagine(IMPRONTA_SITO));

    expect(risposta.status).toBe(200);
    // In sviluppo la chiede una pagina su un'altra porta
    expect(risposta.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(finti.rispondiImmagine).toHaveBeenCalledWith(expect.anything(), expect.anything(), EDIZIONE,
      { tipo: 'pagina', improntaPdf: IMPRONTA_SITO, pagina: 1, resa: 'normale' });
    expect(edizioni.leggiKit).not.toHaveBeenCalled();
  });

  it('quelle della veste sono della GDO del sito, di qualunque volantino: il kit non si legge', async () => {
    const { app, edizioni } = creaApp();

    const risposta = await request(app).get(percorsoImmagineVeste(baseImmaginiAnteprima(KIT, IMPRONTA_SITO), IMPRONTA_VIVA));

    expect(risposta.status).toBe(200);
    expect(finti.rispondiImmagineVeste).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything(), GDO, IMPRONTA_VIVA);
    expect(edizioni.ultimaEdizione).not.toHaveBeenCalled();
    expect(edizioni.leggiKit).not.toHaveBeenCalled();
  });

  it.each<[string, EdizioneLetta | null]>([['mai andato sul sito', null], ['con un PDF nuovo', EDIZIONE]])(
    'kit %s: con l\'impronta del PDF di adesso si usano i dati vivi', async (_nome, edizione) => {
      const { app, edizioni } = creaApp();
      edizioni.ultimaEdizione.mockResolvedValue(edizione);

      const ritaglio = percorsoRitaglio(baseImmaginiAnteprima(KIT, IMPRONTA_VIVA), IMPRONTA_SITO, 'piccolo');
      expect((await request(app).get(ritaglio)).status).toBe(200);

      expect(finti.rispondiImmagine).toHaveBeenCalledWith(expect.anything(), expect.anything(), VIVO,
        { tipo: 'ritaglio', improntaPdf: IMPRONTA_VIVA, offerta: IMPRONTA_SITO, misura: 'piccolo' });
    });

  it.each([
    ['un\'impronta di nessuno dei due PDF', immagine('0000000000000000')],
    ['un\'immagine della veste che non lo e\'', percorsoImmagineVeste(baseImmaginiAnteprima(KIT, IMPRONTA_SITO), 'titolo')],
    ['un\'impronta che non lo e\'', immagine('pdf-inventato')],
    ['una resa che non esiste', `${baseImmaginiAnteprima(KIT, IMPRONTA_SITO)}/1/enorme`],
    ['la pagina 0', `${baseImmaginiAnteprima(KIT, IMPRONTA_SITO)}/0/normale`],
  ])('%s: 404 senza chiedere l\'immagine', async (_nome, percorso) => {
    const { app } = creaApp();

    expect((await request(app).get(percorso)).status).toBe(404);
    expect(finti.rispondiImmagine).not.toHaveBeenCalled();
  });
});

describe('aggiornamento di un kit', () => {
  const aggiorna = (app: express.Express, corpo: object = { impronta: 'i1' }) => request(app).post(api(apiEdizioni.aggiorna(KIT))).send(corpo);

  it('riuscito: 200 con l\'esito, una voce nel Registro Audit e l\'avviso alla GDO del sito', async () => {
    const { app, edizioni, audit, emetti } = creaApp();

    const risposta = await aggiorna(app);

    expect([risposta.status, risposta.body]).toEqual([200, esito('aggiornato')]);
    expect(edizioni.creaEdizione).toHaveBeenCalledExactlyOnceWith({ idKit: KIT, origine: 'aggiornamento', idUtente: UTENTE, improntaVista: 'i1' });
    expect(audit.entityChanged).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'edizione_web', 'create', { type: 'EdizioneWeb', id: KIT }, { idGdo: GDO });
    expect(emetti).toHaveBeenCalledExactlyOnceWith(EVENTO_DATI_CAMBIATI, expect.objectContaining({ risorsa: 'edizioni-web', id: KIT }), `gdo:${GDO}`);
  });

  it('senza l\'impronta del confronto: 400, non si aggiorna alla cieca', async () => {
    const { app, edizioni } = creaApp();

    expect((await aggiorna(app, {})).status).toBe(400);
    expect((await aggiorna(app, { impronta: ' ' })).status).toBe(400);
    expect(edizioni.creaEdizione).not.toHaveBeenCalled();
  });

  it('kit di un\'altra GDO o sito non configurato: 404', async () => {
    const { app, edizioni } = creaApp();
    edizioni.creaEdizione.mockResolvedValue(null);

    expect((await aggiorna(app)).status).toBe(404);
  });

  it.each<[EsitoAggiornamento, number, string]>([
    ['dati-cambiati', 409, 'I dati sono cambiati, ricarica il confronto.'],
    ['impedito', 422, 'Manca il PDF del volantino.'],
    ['non-ammesso', 422, 'La promozione è finita.'],
    ['nascosti-orfani', 422, 'Un prodotto nascosto non si trova più.'],
    ['errore', 500, 'Il sito non è stato aggiornato, riprova.'],
  ])('%s: %i, senza audit ne\' avviso, e il client legge stato e motivo', async (cosa, stato, messaggio) => {
    const { app, edizioni, audit, emetti } = creaApp();
    edizioni.creaEdizione.mockResolvedValue(esito(cosa, messaggio));

    const risposta = await aggiorna(app);

    expect(risposta.status).toBe(stato);
    expect(audit.entityChanged).not.toHaveBeenCalled();
    expect(emetti).not.toHaveBeenCalled();

    // Lo stesso corpo, letto dal vero ServerCall del client
    vi.spyOn(ServerCall, 'ensureCSRFToken').mockResolvedValue(null);
    vi.spyOn(ServerCall, 'getCSRFToken').mockReturnValue(null);
    vi.stubGlobal('fetch', async () => new globalThis.Response(risposta.text, { status: risposta.status }));
    await expect(ServerCall.post(apiEdizioni.aggiorna(KIT), { impronta: 'i1' })).rejects.toMatchObject({ httpStatus: stato, message: messaggio });
  });
});

describe('aggiornamento di piu\' kit', () => {
  const aggiorna = (app: express.Express, corpo: object) => request(app).post(api(apiEdizioni.aggiornaKit)).send(corpo);
  const KIT_SCELTI = [{ idKit: KIT, impronta: 'i1' }, { idKit: FIGLIO, impronta: 'i2' }];

  it('i figli di un kit maschera: 200 con l\'esito di ognuno, audit solo per quelli aggiornati', async () => {
    const { app, edizioni, audit, emetti } = creaApp();
    const esiti = [esito('aggiornato'), esito('dati-cambiati', 'I dati sono cambiati.', FIGLIO)];
    edizioni.aggiornaKit.mockResolvedValue(esiti);

    const risposta = await aggiorna(app, { kit: KIT_SCELTI });

    expect([risposta.status, risposta.body]).toEqual([200, esiti]);
    expect(edizioni.aggiornaKit).toHaveBeenCalledExactlyOnceWith(KIT_SCELTI, GDO, UTENTE);
    expect(audit.entityChanged.mock.calls.map(([, , , entita]) => entita)).toEqual([{ type: 'EdizioneWeb', id: KIT }]);
    expect(emetti).toHaveBeenCalledExactlyOnceWith(EVENTO_DATI_CAMBIATI, expect.objectContaining({ risorsa: 'edizioni-web' }), `gdo:${GDO}`);
  });

  it.each([
    ['nessun kit', { kit: [] }],
    ['un id che non lo e\'', { kit: [{ idKit: 'k1', impronta: 'i1' }] }],
    ['un kit senza impronta', { kit: [{ idKit: KIT }] }],
    ['un corpo senza elenco', {}],
  ])('%s: 400', async (_nome, corpo) => {
    const { app, edizioni } = creaApp();

    expect((await aggiorna(app, corpo)).status).toBe(400);
    expect(edizioni.aggiornaKit).not.toHaveBeenCalled();
  });
});
