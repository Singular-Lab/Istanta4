import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { log } from '../../logger';
import { Promo } from '../../models/promo';
import { ServerUtils } from '../../utils/ServerUtils';
import { MESSAGGIO_AVVIO_PROXY, type ProxyNoti } from '../../../../lib/areeCanali/proxy';
import { MESSAGGIO_PILOTA_CAMBIATO, MESSAGGIO_SELEZIONE_SU_DESIGN_NORMALE, type FiglioRiservato } from '../../../../lib/areeCanali/maschera';
import type { TipoDiExportDisponibile } from '../../../../lib/tipiDiExportKit';
import type { KitMascheraConFigli } from '../../services/kitMaschera';

/** Un kit come arriva nella risposta JSON. */
type Kit = Record<string, unknown>;
import { KitRuntimeController } from '../KitRuntimeController';

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: any, _res: any, next: any) => next(),
  // Istanta chiama con il bearer di Olympus: i test lo dicono con l'header x-test-auth
  integrationAuthMiddleware: (req: any, res: any, next: any) => { res.locals.authVia = req.headers['x-test-auth'] ?? 'internal'; next(); },
}));

vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: () => (_req: any, _res: any, next: any) => next(),
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Proxy di canali e aree (lib/areeCanali/proxy.ts): la lettura dal database e' finta
const proxyDb = vi.hoisted(() => ({
  caricaProxy: vi.fn(async (): Promise<ProxyNoti> => ({ canali: new Map(), aree: new Map() })),
}));
vi.mock('../../services/areeCanaliProxy', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/areeCanaliProxy')>()),
  ...proxyDb,
}));

// TASK-2a519749: accesso ai dati dei kit maschera (services/kitMaschera.ts) finto; le regole
// (lib/areeCanali/maschera.ts) e tipiDiExportPerColonna sono quelle vere
const mascheraDb = vi.hoisted(() => ({
  promoHaKitMaschera: vi.fn(async (_idPromo: string): Promise<boolean> => false),
  figliRiservati: vi.fn(async (_idPromo: string): Promise<FiglioRiservato[]> => []),
  combinazioniAttive: vi.fn(async (_c: readonly string[], _a: readonly string[]): Promise<Set<string>> => new Set()),
  kitMascheraDi: vi.fn(async (_idPromo: string, _idDesign: string): Promise<KitMascheraConFigli | null> => null),
  kitMascheraPerId: vi.fn(async (_id: string): Promise<KitMascheraConFigli | null> => null),
  kitMascheraDelFiglio: vi.fn(async (_id: string): Promise<KitMascheraConFigli | null> => null),
  creaKitMascheraConFigli: vi.fn(async (_params: unknown): Promise<KitMascheraConFigli> => { throw new Error('non previsto'); }),
  runtimeNormalizzato: vi.fn(async (id: string): Promise<Kit | null> => ({ guidId: id })),
  runtimeViviSulleCombinazioni: vi.fn(async (..._args: unknown[]): Promise<Array<{ guidIdRuntime: string; guidCanale: string; guidArea: string; titolo: string }>> => []),
  vociAnagrafica: vi.fn(async (..._args: unknown[]) => ({ canali: new Map<string, { codice: string; nome: string }>(), aree: new Map<string, { codice: string; nome: string }>() })),
  salvaPilota: vi.fn(async (_id: string, _runtime: string): Promise<void> => undefined),
  salvaTipiDiExport: vi.fn(async (_id: string, _tipi: unknown[]): Promise<void> => undefined),
}));
vi.mock('../../services/kitMaschera', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/kitMaschera')>()),
  ...mascheraDb,
}));

// TASK-4a7463f3: la vista del kit maschera porta anche i tipi di export (regole in KitRuntimeController.tipiDiExport.test.ts)
const TIPO_STAMPA = '0b6a3a4e-5c1d-4f8e-9a2b-7c3d4e5f6a7b';
const tipiDb = vi.hoisted(() => ({
  runtimeConTipi: vi.fn(async (_id: string) => null),
  tipiDiExportDisponibili: vi.fn(async (): Promise<TipoDiExportDisponibile[]> => []),
  tipiConMateriale: vi.fn(async (_idRuntime: readonly string[]): Promise<string[]> => []),
  salvaTipiDiExportRuntime: vi.fn(async (..._args: unknown[]): Promise<void> => undefined),
}));
vi.mock('../../services/tipiDiExportRuntime', () => tipiDb);

const istanta = vi.hoisted(() => ({
  scriviSuIstanta: vi.fn(async (..._args: unknown[]) => ({ sincronizzato: true })),
}));
vi.mock('../../utils/istanta', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/istanta')>()),
  ...istanta,
}));

beforeEach(() => {
  proxyDb.caricaProxy.mockResolvedValue({ canali: new Map(), aree: new Map() });
  mascheraDb.promoHaKitMaschera.mockResolvedValue(false);
  mascheraDb.figliRiservati.mockResolvedValue([]);
  mascheraDb.combinazioniAttive.mockResolvedValue(new Set());
  mascheraDb.kitMascheraDi.mockResolvedValue(null);
  mascheraDb.kitMascheraPerId.mockResolvedValue(null);
  mascheraDb.kitMascheraDelFiglio.mockResolvedValue(null);
  mascheraDb.runtimeNormalizzato.mockImplementation(async (id: string) => ({ guidId: id }));
  mascheraDb.runtimeViviSulleCombinazioni.mockResolvedValue([]);
  mascheraDb.vociAnagrafica.mockResolvedValue({ canali: new Map(), aree: new Map() });
  tipiDb.tipiDiExportDisponibili.mockResolvedValue([{ id: TIPO_STAMPA, nome: 'Stampa', codice: 'STAMPA' }]);
  tipiDb.tipiConMateriale.mockResolvedValue([]);
  istanta.scriviSuIstanta.mockResolvedValue({ sincronizzato: true });
});

// getKitByPromo deve lasciare nei log ogni passaggio, con la stessa richiesta su tutte le righe

const design = {
  guidId: 'd1', titolo: 'SS TO VOL', tipo: 'AUTOMATICO', stato: 'ATTIVO',
  nomeCanale: 'Superstore', nomeArea: 'Toscana', guidCanale: 'c1', guidArea: 'a1', guidFormato: 'f1',
  guidIdRaccoglitore: 'r1', tipiDiExportInKit: [{}, {}], filtroContesto: [],
};

function createApp(kitRuntimeService: Record<string, any>, designKitService: Record<string, any> = {}) {
  vi.spyOn(Promo, 'update').mockResolvedValue([1] as any);
  vi.spyOn(ServerUtils, 'CREA_ATTIVITA').mockResolvedValue(undefined as any);
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => { req.session = {}; next(); });
  new KitRuntimeController(kitRuntimeService as any, designKitService as any).registerRoutes(app);
  return app;
}

const righe = (livello: 'info' | 'warn' | 'error') => vi.mocked(log[livello]).mock.calls;
const riga = (messaggio: string) => righe('info').find(([m]) => m === messaggio)?.[1];

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('PUT /api/getKitByPromo, ramo design', () => {
  it('nuovo runtime: richiesta, design, runtime creato, promo e risposta, tutti con la stessa richiesta', async () => {
    const app = createApp(
      {
        getAllKitRuntimeByIdPromo: vi.fn(async () => []),
        createKitRunTime: vi.fn(async (dati: any) => ({ ...dati })),
      },
      { getCombinazioneDesignById: vi.fn(async () => ({ ...design })) },
    );

    const res = await request(app).put('/api/getKitByPromo').send({ id: 'd1', idPromo: 'p1', lettura: false });

    expect(res.status).toBe(200);
    expect(riga('Richiesta ricevuta')).toMatchObject({ context: 'getKitByPromo', ramo: 'design', autenticazione: 'internal', id: 'd1', idPromo: 'p1', lettura: false });
    expect(riga('Design trovato')).toMatchObject({ idDesign: 'd1', titolo: 'SS TO VOL', canale: 'Superstore', area: 'Toscana', tipiExport: 2 });
    expect(riga('Runtime gia presenti nella promo')).toMatchObject({ idPromo: 'p1', runtime: 0 });
    expect(riga('Runtime creato')).toMatchObject({ idDesign: 'd1', idPromo: 'p1' });
    expect(riga('Primo runtime della promo: promo passata a IN_LAVORAZIONE')).toMatchObject({ idPromo: 'p1' });
    expect(riga('Risposta inviata')).toMatchObject({ esito: 'runtime', runtime: 1 });
    expect((riga('Risposta inviata') as { durataMs?: number }).durataMs).toEqual(expect.any(Number));

    const richieste = new Set(righe('info').map(([, ctx]) => (ctx as any).richiesta));
    expect(richieste.size).toBe(1);
  });

  it('runtime gia esistente per design e promo: lo dice', async () => {
    const app = createApp(
      {
        getAllKitRuntimeByIdPromo: vi.fn(async () => [{}]),
        createKitRunTime: vi.fn(async () => ({ guidId: 'rt-esistente', stato_lavorazione: 'IN_REVISIONE' })),
      },
      { getCombinazioneDesignById: vi.fn(async () => ({ ...design })) },
    );

    await request(app).put('/api/getKitByPromo').send({ id: 'd1', idPromo: 'p1', lettura: false });

    expect(riga('Runtime gia esistente per design e promo: restituito quello'))
      .toMatchObject({ idRuntime: 'rt-esistente', statoLavorazione: 'IN_REVISIONE' });
    expect(riga('Runtime creato')).toBeUndefined();
  });

  it('attivita non registrata per un errore del DB: il runtime resta e l\'errore va nel log', async () => {
    const app = createApp(
      {
        getAllKitRuntimeByIdPromo: vi.fn(async () => []),
        createKitRunTime: vi.fn(async (dati: Record<string, unknown>) => ({ ...dati })),
      },
      { getCombinazioneDesignById: vi.fn(async () => ({ ...design })) },
    );
    // Prima il rifiuto non era gestito e unhandledRejection spegneva il worker
    const errore = new Error('insert attivita fallita');
    vi.mocked(ServerUtils.CREA_ATTIVITA).mockRejectedValue(errore);

    const res = await request(app).put('/api/getKitByPromo').send({ id: 'd1', idPromo: 'p1', lettura: false });

    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(log.warn).toHaveBeenCalledWith(
      'Attivita di creazione runtime non registrata',
      expect.objectContaining({ error: errore }),
    ));
  });

  it('design non trovato: avviso e 404', async () => {
    const app = createApp({}, { getCombinazioneDesignById: vi.fn(async () => null) });

    const res = await request(app).put('/api/getKitByPromo').send({ id: 'nessuno', idPromo: 'p1', lettura: false });

    expect(res.status).toBe(404);
    expect(righe('warn')[0]).toEqual(['Design non trovato: risposta 404', expect.objectContaining({ id: 'nessuno' })]);
  });

  it('errore: riga con i parametri della richiesta e la durata', async () => {
    const errore = new Error('connessione persa');
    const app = createApp(
      { getAllKitRuntimeByIdPromo: vi.fn(async () => { throw errore; }) },
      { getCombinazioneDesignById: vi.fn(async () => ({ ...design })) },
    );

    const res = await request(app).put('/api/getKitByPromo').send({ id: 'd1', idPromo: 'p1', lettura: false });

    expect(res.status).toBe(500);
    const [messaggio, err, ctx] = righe('error').find(([m]) => m === 'Richiesta fallita')!;
    expect(messaggio).toBe('Richiesta fallita');
    expect(err).toBe(errore);
    expect(ctx).toMatchObject({ context: 'getKitByPromo', id: 'd1', idPromo: 'p1', lettura: false, durataMs: expect.any(Number) });
  });
});

describe('PUT /api/getKitByPromo, ramo combinazioni', () => {
  it('passa la traccia al service e scrive quante combinazioni restituisce', async () => {
    const getAllKitByAreaCanalePV = vi.fn(async () => [{ guidId: 'd1' }, { guidId: 'd2' }]);
    const app = createApp({ getAllKitByAreaCanalePV });

    await request(app).put('/api/getKitByPromo').send({
      idCanale: 'c1', lettura: true, promoContext: [{ nome_field: 'ap_name', user_value: 'LA SPEZIA' }],
    });

    expect(riga('Richiesta ricevuta')).toMatchObject({ ramo: 'combinazioni', promoContext: ['ap_name=LA SPEZIA'] });
    const traccia = (getAllKitByAreaCanalePV.mock.calls[0] as any[])[1];
    expect(traccia).toEqual({ context: 'getKitByPromo', richiesta: (riga('Richiesta ricevuta') as any).richiesta });
    expect(riga('Sola lettura: restituite le combinazioni')).toMatchObject({ combinazioni: 2 });
  });

  it('creazione: la traccia arriva anche a bulkCreateRuntime', async () => {
    const bulkCreateRuntime = vi.fn(async () => [{ guidId: 'rt1' }]);
    const app = createApp({ getAllKitByAreaCanalePV: vi.fn(async () => [{ guidId: 'd1' }]), bulkCreateRuntime });

    await request(app).put('/api/getKitByPromo').send({ idCanale: 'c1', idPromo: 'p1', lettura: false });

    expect((bulkCreateRuntime.mock.calls[0] as any[])[1]).toMatchObject({ context: 'getKitByPromo' });
    expect(riga('Attivita di creazione non registrata: chiamata senza utente')).toBeDefined();
    expect(riga('Risposta inviata')).toMatchObject({ esito: 'runtime', runtime: 1 });
  });
});

// TASK-2a519749: il canale SSCNCY (Superstore, Conad, City) e' una maschera. Un design su SSCNCY non si
// divide piu' in pezzi: Istanta lo riceve con l'oggetto `maschera` e lo avvia dal plugin con la scelta
// dei membri; FP crea un runtime figlio per combinazione e tiene il kit maschera, il puntatore.
describe('PUT /api/getKitByPromo da Istanta, con canali maschera', () => {
  const PROXY = { canali: new Map([['sscncy', ['ss', 'cn', 'cy']]]), aree: new Map() };
  const ATTIVE = new Set(['ss|la', 'cn|la', 'cy|la']);
  const ril = { guidId: 'd-ril', titolo: 'RIL SSCNCY LA', guidCanale: 'sscncy', guidArea: 'la', guidFormato: 'f1', guidIdRaccoglitore: 'r1', tipiDiExportInKit: [], filtroContesto: [] };
  const vol = { guidId: 'd-ss', titolo: 'VOL SS LA', guidCanale: 'ss', guidArea: 'la', guidFormato: 'f1', guidIdRaccoglitore: 'r1', tipiDiExportInKit: [], filtroContesto: [] };
  const designPerId = { getCombinazioneDesignById: vi.fn(async (id: string) => (id === 'd-ril' ? { ...ril } : id === 'd-ss' ? { ...vol } : undefined)) };
  const SELEZIONE = { canali: ['ss', 'cn'], aree: ['la'], pilotaCanale: 'cn', pilotaArea: 'la' };
  const TIPO = '0b6a3a4e-5c1d-4f8e-9a2b-7c3d4e5f6a7b';
  const KIT: KitMascheraConFigli = {
    id: 'km-1', idPromo: 'p1', idDesign: 'd-ril', idCanale: 'sscncy', idArea: 'la', idRaccoglitore: 'r1', idFormato: 'f1',
    titolo: 'RIL SSCNCY LA', canaliScelti: ['ss', 'cn'], areeScelte: ['la'], idPilota: 'rt-cn',
    tipiDiExportInKit: [{ tipo_di_export_guid_id: TIPO, filtro: [], use_webhook: false, webhook_events: undefined }],
    figli: [
      { guidIdRuntime: 'rt-ss', guidCanale: 'ss', guidArea: 'la', stato: 'IN_LAVORAZIONE' },
      { guidIdRuntime: 'rt-cn', guidCanale: 'cn', guidArea: 'la', stato: 'IN_LAVORAZIONE' },
    ],
  } as KitMascheraConFigli;
  const avvio = (corpo: Record<string, unknown>, bearer = true) => {
    const createKitRunTime = vi.fn(async (dati: Kit) => ({ ...dati }));
    const getAllKitRuntimeByIdPromo = vi.fn(async () => []);
    const app = createApp({ getAllKitRuntimeByIdPromo, createKitRunTime }, designPerId);
    const r = request(app).put('/api/getKitByPromo');
    return { risposta: (bearer ? r.set('x-test-auth', 'bearer') : r).send({ idPromo: 'p1', lettura: false, ...corpo }), createKitRunTime };
  };

  beforeEach(() => {
    proxyDb.caricaProxy.mockResolvedValue(PROXY);
    mascheraDb.combinazioniAttive.mockResolvedValue(new Set(ATTIVE));
  });

  it('lettura per id di un design maschera non avviato: il design con `maschera` (assi e combinazioni), senza scelta', async () => {
    mascheraDb.combinazioniAttive.mockResolvedValue(new Set(['ss|la', 'cn|la']));
    const app = createApp({}, designPerId);

    const res = await request(app).put('/api/getKitByPromo').set('x-test-auth', 'bearer').send({ id: 'd-ril', idPromo: 'p1', lettura: true });

    expect(res.status).toBe(200);
    expect(res.body.content).toHaveLength(1);
    const kit = res.body.content[0];
    expect(kit).toMatchObject({ guidId: 'd-ril', titolo: 'RIL SSCNCY LA' });
    expect(kit.maschera).toEqual({
      guidIdKitMaschera: null, guidCanaleMaschera: 'sscncy', guidAreaMaschera: 'la', titolo: 'RIL SSCNCY LA',
      canali: ['ss', 'cn', 'cy'], aree: ['la'],
      combinazioni: [
        { guidCanale: 'ss', guidArea: 'la', disponibile: true },
        { guidCanale: 'cn', guidArea: 'la', disponibile: true },
        { guidCanale: 'cy', guidArea: 'la', disponibile: false },
      ],
    });
    expect(mascheraDb.kitMascheraDi).toHaveBeenCalledWith('p1', 'd-ril');
  });

  it('lettura per id di un design maschera avviato: il runtime pilota, con scelta, pilota, figli e tipi di export del kit', async () => {
    mascheraDb.kitMascheraDi.mockResolvedValue(KIT);
    const app = createApp({}, designPerId);

    const res = await request(app).put('/api/getKitByPromo').set('x-test-auth', 'bearer').send({ id: 'd-ril', idPromo: 'p1', lettura: true });

    const kit = res.body.content[0];
    expect(kit.guidId).toBe('rt-cn');
    expect(mascheraDb.runtimeNormalizzato).toHaveBeenCalledWith('rt-cn');
    expect(kit.maschera).toMatchObject({
      guidIdKitMaschera: 'km-1',
      scelta: { canali: ['ss', 'cn'], aree: ['la'] },
      pilota: { guidIdRuntime: 'rt-cn', guidCanale: 'cn', guidArea: 'la' },
      figli: [
        { guidIdRuntime: 'rt-ss', guidCanale: 'ss', guidArea: 'la' },
        { guidIdRuntime: 'rt-cn', guidCanale: 'cn', guidArea: 'la' },
      ],
    });
    expect(kit.tipiDiExportInKit[0]).toMatchObject({ tipoDiExportGuidID: TIPO, tipo_di_export_guid_id: TIPO });
    expect(kit.maschera.tipiDiExportInKit).toEqual(kit.tipiDiExportInKit);
  });

  it('Istanta chiede SSCNCY LA: riceve solo i design maschera, con `maschera`, niente kit dei membri', async () => {
    const getAllKitByAreaCanalePV = vi.fn(async (_dati: unknown) => [{ ...ril }, { ...vol }]);
    const app = createApp({ getAllKitByAreaCanalePV });

    const res = await request(app).put('/api/getKitByPromo').set('x-test-auth', 'bearer').send({ idCanale: 'sscncy', idArea: 'la', idPromo: 'p1', lettura: true });

    expect(res.status).toBe(200);
    expect((res.body.content as Kit[]).map(k => k.guidId)).toEqual(['d-ril']);
    expect(res.body.content[0].maschera).toMatchObject({ guidIdKitMaschera: null, canali: ['ss', 'cn', 'cy'] });
  });

  it('Istanta chiede Superstore: i kit di Superstore come sono, senza `maschera`', async () => {
    const getAllKitByAreaCanalePV = vi.fn(async (_dati: unknown) => [{ ...vol }]);
    const app = createApp({ getAllKitByAreaCanalePV });

    const res = await request(app).put('/api/getKitByPromo').set('x-test-auth', 'bearer').send({ idCanale: 'ss', idArea: 'la', lettura: true });

    expect(res.body.content).toEqual([vol]);
  });

  it('avvio con la scelta: kit maschera e figli in una transazione, risposta col pilota e `maschera`', async () => {
    mascheraDb.creaKitMascheraConFigli.mockResolvedValue(KIT);
    const { risposta, createKitRunTime } = avvio({ id: 'd-ril', selezioneMaschera: SELEZIONE });

    const res = await risposta;

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ esito: true, error: '' });
    expect(res.body.content[0]).toMatchObject({ guidId: 'rt-cn', maschera: { guidIdKitMaschera: 'km-1', pilota: { guidIdRuntime: 'rt-cn' } } });
    expect(mascheraDb.creaKitMascheraConFigli).toHaveBeenCalledWith(expect.objectContaining({
      idPromo: 'p1',
      scelta: { canali: ['ss', 'cn'], aree: ['la'] },
      pilota: { guidCanale: 'cn', guidArea: 'la' },
      combinazioni: [{ guidCanale: 'ss', guidArea: 'la' }, { guidCanale: 'cn', guidArea: 'la' }],
    }));
    // Il kit maschera non passa da createKitRunTime: i figli nascono nella transazione
    expect(createKitRunTime).not.toHaveBeenCalled();
    // Primo kit della promo: la promo passa in lavorazione
    expect(Promo.update).toHaveBeenCalled();
  });

  it('avvio con una combinazione scelta non attiva: 400 con le combinazioni mancanti, nulla creato', async () => {
    mascheraDb.combinazioniAttive.mockResolvedValue(new Set(['ss|la']));
    const { risposta } = avvio({ id: 'd-ril', selezioneMaschera: SELEZIONE });

    const res = await risposta;

    expect(res.status).toBe(400);
    expect(res.body.esito).toBe(false);
    expect(res.body.combinazioniMancanti).toEqual([{ guidCanale: 'cn', guidArea: 'la' }]);
    expect(mascheraDb.creaKitMascheraConFigli).not.toHaveBeenCalled();
  });

  it('avvio con un pilota fuori dalla scelta: 400 senza combinazioniMancanti', async () => {
    const { risposta } = avvio({ id: 'd-ril', selezioneMaschera: { ...SELEZIONE, pilotaCanale: 'cy' } });

    const res = await risposta;

    expect(res.status).toBe(400);
    expect(res.body.combinazioniMancanti).toBeUndefined();
    expect(mascheraDb.creaKitMascheraConFigli).not.toHaveBeenCalled();
  });

  it('una scelta malformata: 400', async () => {
    const { risposta } = avvio({ id: 'd-ril', selezioneMaschera: { canali: 'ss' } });

    expect((await risposta).status).toBe(400);
    expect(mascheraDb.creaKitMascheraConFigli).not.toHaveBeenCalled();
  });

  it('la scelta dei membri su un design normale: 400, nessun runtime', async () => {
    const { risposta, createKitRunTime } = avvio({ id: 'd-ss', selezioneMaschera: SELEZIONE });

    const res = await risposta;

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ esito: false, error: MESSAGGIO_SELEZIONE_SU_DESIGN_NORMALE });
    expect(createKitRunTime).not.toHaveBeenCalled();
  });

  it('kit gia esistenti sulle combinazioni scelte, stesso raccoglitore e formato: 409 con i conflitti', async () => {
    mascheraDb.runtimeViviSulleCombinazioni.mockResolvedValue([{ guidIdRuntime: 'rt-x', guidCanale: 'ss', guidArea: 'la', titolo: 'VOL SS LA' }]);
    const { risposta } = avvio({ id: 'd-ril', selezioneMaschera: SELEZIONE });

    const res = await risposta;

    expect(res.status).toBe(409);
    expect(res.body.conflitti).toEqual([{ guidCanale: 'ss', guidArea: 'la', titolo: 'VOL SS LA' }]);
    expect(mascheraDb.runtimeViviSulleCombinazioni).toHaveBeenCalledWith('p1', 'r1', 'f1', [{ guidCanale: 'ss', guidArea: 'la' }, { guidCanale: 'cn', guidArea: 'la' }]);
    expect(mascheraDb.creaKitMascheraConFigli).not.toHaveBeenCalled();
  });

  it('kit maschera gia avviato con la stessa scelta (in altro ordine): restituito quello, nulla creato', async () => {
    mascheraDb.kitMascheraDi.mockResolvedValue(KIT);
    const { risposta } = avvio({ id: 'd-ril', selezioneMaschera: { ...SELEZIONE, canali: ['cn', 'ss'] } });

    const res = await risposta;

    expect(res.status).toBe(200);
    expect(res.body.content[0].maschera.guidIdKitMaschera).toBe('km-1');
    expect(mascheraDb.creaKitMascheraConFigli).not.toHaveBeenCalled();
  });

  it('kit maschera gia avviato con un\'altra scelta: 409 con la scelta esistente', async () => {
    mascheraDb.kitMascheraDi.mockResolvedValue(KIT);
    const { risposta } = avvio({ id: 'd-ril', selezioneMaschera: { ...SELEZIONE, pilotaCanale: 'ss' } });

    const res = await risposta;

    expect(res.status).toBe(409);
    expect(res.body.sceltaEsistente).toEqual({ canali: ['ss', 'cn'], aree: ['la'], pilotaCanale: 'cn', pilotaArea: 'la' });
    expect(mascheraDb.creaKitMascheraConFigli).not.toHaveBeenCalled();
  });

  it('un design maschera non si avvia senza la scelta, ne\' da Istanta ne\' da FP: 400', async () => {
    const daIstanta = avvio({ id: 'd-ril' });
    const daFp = avvio({ id: 'd-ril' }, false);

    const [ri, rf] = [await daIstanta.risposta, await daFp.risposta];

    expect(ri.status).toBe(400);
    expect(ri.body.error).toBe(MESSAGGIO_AVVIO_PROXY);
    expect(rf.status).toBe(400);
    expect(daIstanta.createKitRunTime).not.toHaveBeenCalled();
    expect(daFp.createKitRunTime).not.toHaveBeenCalled();
  });

  it('l\'avvio massivo di un canale maschera non avvia i design maschera: 400, nulla creato', async () => {
    const bulkCreateRuntime = vi.fn(async () => []);
    const app = createApp({ getAllKitByAreaCanalePV: vi.fn(async () => [{ ...ril }]), bulkCreateRuntime });

    const res = await request(app).put('/api/getKitByPromo').set('x-test-auth', 'bearer').send({ idCanale: 'sscncy', idPromo: 'p1', lettura: false });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(MESSAGGIO_AVVIO_PROXY);
    expect(bulkCreateRuntime).not.toHaveBeenCalled();
  });

  describe('riserva delle combinazioni dei figli (contratto §5)', () => {
    const FIGLIO: FiglioRiservato = { guidIdRuntime: 'rt-ss', titolo: 'RIL SSCNCY LA', guidIdRaccoglitore: 'r1', guidFormato: 'f1', guidCanale: 'ss', guidArea: 'la' };

    it('un kit normale sulla combinazione di un figlio, avviato per id: 409, nessun runtime', async () => {
      mascheraDb.promoHaKitMaschera.mockResolvedValue(true);
      mascheraDb.figliRiservati.mockResolvedValue([FIGLIO]);
      const { risposta, createKitRunTime } = avvio({ id: 'd-ss' });

      const res = await risposta;

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('"VOL SS LA" e "RIL SSCNCY LA"');
      expect(mascheraDb.figliRiservati).toHaveBeenCalledWith('p1');
      expect(createKitRunTime).not.toHaveBeenCalled();
    });

    it('un kit normale sulla combinazione di un figlio, avvio massivo: 409, nulla creato', async () => {
      mascheraDb.promoHaKitMaschera.mockResolvedValue(true);
      mascheraDb.figliRiservati.mockResolvedValue([FIGLIO]);
      const bulkCreateRuntime = vi.fn(async () => []);
      const app = createApp({ getAllKitByAreaCanalePV: vi.fn(async () => [{ ...vol }]), bulkCreateRuntime });

      const res = await request(app).put('/api/getKitByPromo').send({ idCanale: 'ss', idPromo: 'p1', lettura: false });

      expect(res.status).toBe(409);
      expect(bulkCreateRuntime).not.toHaveBeenCalled();
    });

    it('un altro formato sulla stessa combinazione si avvia', async () => {
      mascheraDb.promoHaKitMaschera.mockResolvedValue(true);
      mascheraDb.figliRiservati.mockResolvedValue([{ ...FIGLIO, guidFormato: 'f2' }]);
      const { risposta, createKitRunTime } = avvio({ id: 'd-ss' });

      expect((await risposta).status).toBe(200);
      expect(createKitRunTime).toHaveBeenCalledTimes(1);
    });

    it('una promo senza kit maschera non legge i figli: il percorso e\' quello di sempre', async () => {
      const { risposta, createKitRunTime } = avvio({ id: 'd-ss' });

      expect((await risposta).status).toBe(200);
      expect(mascheraDb.promoHaKitMaschera).toHaveBeenCalledWith('p1');
      expect(mascheraDb.figliRiservati).not.toHaveBeenCalled();
      expect(createKitRunTime).toHaveBeenCalledTimes(1);
      // createKitRunTime ha un solo argomento: niente piu' opzioni dei pezzi
      expect(createKitRunTime.mock.calls[0]).toHaveLength(1);
    });
  });

  it('le chiamate di FP e del plugin vedono i kit come sono, senza leggere i proxy', async () => {
    const getAllKitByAreaCanalePV = vi.fn(async (_dati: unknown) => [{ ...ril }]);
    const app = createApp({ getAllKitByAreaCanalePV });

    const res = await request(app).put('/api/getKitByPromo').send({ idCanale: 'sscncy', lettura: true });
    const perId = await request(createApp({}, designPerId)).put('/api/getKitByPromo').send({ id: 'd-ril', lettura: true });

    expect(getAllKitByAreaCanalePV.mock.calls[0][0]).toMatchObject({ idCanale: 'sscncy' });
    expect(res.body.content).toEqual([ril]);
    expect(perId.body.content).toEqual([ril]);
    expect(proxyDb.caricaProxy).not.toHaveBeenCalled();
    expect(mascheraDb.combinazioniAttive).not.toHaveBeenCalled();
  });
});

describe('kit maschera dalla pagina del kit (TASK-2a519749)', () => {
  const KIT: KitMascheraConFigli = {
    id: 'km-1', idPromo: 'p1', idDesign: 'd-ril', idCanale: 'sscncy', idArea: 'la', idRaccoglitore: 'r1', idFormato: 'f1',
    titolo: 'RIL SSCNCY LA', canaliScelti: ['ss', 'cn', 'cy'], areeScelte: ['la'], idPilota: 'rt-cn', tipiDiExportInKit: [],
    figli: [
      { guidIdRuntime: 'rt-ss', guidCanale: 'ss', guidArea: 'la', stato: 'IN_LAVORAZIONE' },
      { guidIdRuntime: 'rt-cn', guidCanale: 'cn', guidArea: 'la', stato: 'IN_LAVORAZIONE' },
      { guidIdRuntime: 'rt-cy', guidCanale: 'cy', guidArea: 'la', stato: 'ELIMINATO' },
    ],
  } as KitMascheraConFigli;

  beforeEach(() => {
    proxyDb.caricaProxy.mockResolvedValue({ canali: new Map([['sscncy', ['ss', 'cn', 'cy']]]), aree: new Map() });
    mascheraDb.kitMascheraPerId.mockImplementation(async (id: string) => (id === 'km-1' ? KIT : null));
    vi.spyOn(Promo, 'findOne').mockResolvedValue({ stato: 'IN_LAVORAZIONE' } as never);
  });

  it('GET diRuntime: il kit maschera del figlio con i figli vivi, nomi, codici e il pilota', async () => {
    mascheraDb.kitMascheraDelFiglio.mockResolvedValue(KIT);
    mascheraDb.vociAnagrafica.mockResolvedValue({
      canali: new Map([['ss', { codice: 'SS', nome: 'Superstore' }], ['cn', { codice: 'CN', nome: 'Conad' }]]),
      aree: new Map([['la', { codice: 'LA', nome: 'Lazio' }]]),
    });

    const res = await request(createApp({})).get('/api/kitMaschera/diRuntime/rt-ss');

    expect(res.status).toBe(200);
    expect(res.body.content).toMatchObject({ id: 'km-1', idPilota: 'rt-cn' });
    expect(res.body.content.tipiDiExport).toEqual({
      disponibili: [{ id: TIPO_STAMPA, nome: 'Stampa', codice: 'STAMPA' }], scelti: [], conMateriale: [], blocco: null,
    });
    expect(res.body.content.figli).toEqual([
      { guidIdRuntime: 'rt-ss', guidCanale: 'ss', guidArea: 'la', stato: 'IN_LAVORAZIONE', nomeCanale: 'Superstore', codiceCanale: 'SS', nomeArea: 'Lazio', codiceArea: 'LA', pilota: false },
      { guidIdRuntime: 'rt-cn', guidCanale: 'cn', guidArea: 'la', stato: 'IN_LAVORAZIONE', nomeCanale: 'Conad', codiceCanale: 'CN', nomeArea: 'Lazio', codiceArea: 'LA', pilota: true },
    ]);
  });

  it('GET diRuntime di un runtime normale: content null', async () => {
    const res = await request(createApp({})).get('/api/kitMaschera/diRuntime/rt-normale');

    expect(res.status).toBe(200);
    expect(res.body.content).toBeNull();
  });

  it('cambio pilota confermato da Istanta: aggiornaPilota col nuovo pilota, poi salvato in FP', async () => {
    const res = await request(createApp({})).put('/api/kitMaschera/km-1/pilota').send({ guidIdRuntime: 'rt-ss' });

    expect(res.status).toBe(200);
    expect(istanta.scriviSuIstanta).toHaveBeenCalledWith(
      expect.anything(), '/FicoProcess/aggiornaPilota', 'POST',
      expect.objectContaining({
        guidIdKitMaschera: 'km-1',
        guidPromo: 'p1',
        kit: expect.objectContaining({ guidId: 'rt-ss', maschera: expect.objectContaining({ pilota: { guidIdRuntime: 'rt-ss', guidCanale: 'ss', guidArea: 'la' } }) }),
      }),
    );
    expect(mascheraDb.salvaPilota).toHaveBeenCalledWith('km-1', 'rt-ss');
    expect(res.body.content.idPilota).toBe('rt-ss');
  });

  it('cambio pilota non confermato da Istanta: 502 e il pilota resta quello di prima', async () => {
    istanta.scriviSuIstanta.mockResolvedValue({ sincronizzato: false });

    const res = await request(createApp({})).put('/api/kitMaschera/km-1/pilota').send({ guidIdRuntime: 'rt-ss' });

    expect(res.status).toBe(502);
    expect(res.body.esito).toBe(false);
    expect(mascheraDb.salvaPilota).not.toHaveBeenCalled();
  });

  it('lo stesso pilota: 200 senza chiamare Istanta', async () => {
    const res = await request(createApp({})).put('/api/kitMaschera/km-1/pilota').send({ guidIdRuntime: 'rt-cn' });

    expect(res.status).toBe(200);
    expect(istanta.scriviSuIstanta).not.toHaveBeenCalled();
    expect(mascheraDb.salvaPilota).not.toHaveBeenCalled();
  });

  it('un pilota eliminato o estraneo: 400; un kit maschera inesistente: 404', async () => {
    const eliminato = await request(createApp({})).put('/api/kitMaschera/km-1/pilota').send({ guidIdRuntime: 'rt-cy' });
    const estraneo = await request(createApp({})).put('/api/kitMaschera/km-1/pilota').send({ guidIdRuntime: 'rt-altro' });
    const senza = await request(createApp({})).put('/api/kitMaschera/km-1/pilota').send({});
    const inesistente = await request(createApp({})).put('/api/kitMaschera/km-9/pilota').send({ guidIdRuntime: 'rt-ss' });

    expect([eliminato.status, estraneo.status, senza.status, inesistente.status]).toEqual([400, 400, 400, 404]);
    expect(istanta.scriviSuIstanta).not.toHaveBeenCalled();
    expect(mascheraDb.salvaPilota).not.toHaveBeenCalled();
  });

  it('tipi di export: salvati nella forma delle colonne; senza tipi validi 400', async () => {
    const ok = await request(createApp({})).put('/api/kitMaschera/km-1/tipiDiExport').send({ tipiDiExportInKit: [{ tipoDiExportGuidID: TIPO_STAMPA, useWebhook: true }] });
    const vuoto = await request(createApp({})).put('/api/kitMaschera/km-1/tipiDiExport').send({ tipiDiExportInKit: [] });
    const nonGuid = await request(createApp({})).put('/api/kitMaschera/km-1/tipiDiExport').send({ tipiDiExportInKit: [{ tipoDiExportGuidID: 'stampa' }] });

    expect(ok.status).toBe(200);
    expect(mascheraDb.salvaTipiDiExport).toHaveBeenCalledWith('km-1', [{ tipo_di_export_guid_id: TIPO_STAMPA, filtro: [], use_webhook: true, webhook_events: undefined }]);
    expect(istanta.scriviSuIstanta).toHaveBeenCalledWith(
      expect.anything(), '/FicoProcess/aggiornaTipiDiExport', 'POST', expect.objectContaining({ guidIdLavorazione: 'km-1' }),
    );
    expect(vuoto.status).toBe(400);
    expect(nonGuid.status).toBe(400);
    expect(mascheraDb.salvaTipiDiExport).toHaveBeenCalledTimes(1);
  });

  describe('DELETE clearAllFilesKitRuntime', () => {
    const svuota = () => {
      const clearAllFilesKitRuntime = vi.fn(async () => undefined);
      return { app: createApp({ clearAllFilesKitRuntime }), clearAllFilesKitRuntime };
    };

    it('kit maschera, propagazione assente (tutti): svuota ogni figlio vivo, pilota per primo', async () => {
      const { app, clearAllFilesKitRuntime } = svuota();

      const res = await request(app).delete('/api/clearAllFilesKitRuntime/km-1/exp-1');

      expect(res.status).toBe(200);
      expect(clearAllFilesKitRuntime.mock.calls).toEqual([['rt-cn', 'exp-1'], ['rt-ss', 'exp-1']]);
    });

    it('kit maschera, propagazione pilota: svuota solo il pilota', async () => {
      const { app, clearAllFilesKitRuntime } = svuota();

      await request(app).delete('/api/clearAllFilesKitRuntime/km-1/exp-1?propagazione=pilota&guidPilotaAtteso=rt-cn');

      expect(clearAllFilesKitRuntime.mock.calls).toEqual([['rt-cn', 'exp-1']]);
    });

    it('kit maschera con un pilota atteso diverso: 409, nulla svuotato', async () => {
      const { app, clearAllFilesKitRuntime } = svuota();

      const res = await request(app).delete('/api/clearAllFilesKitRuntime/km-1/exp-1?guidPilotaAtteso=rt-ss');

      expect(res.status).toBe(409);
      expect(res.body.error).toBe(MESSAGGIO_PILOTA_CAMBIATO);
      expect(clearAllFilesKitRuntime).not.toHaveBeenCalled();
    });

    it('runtime normale: come sempre, propagazione ignorata', async () => {
      const { app, clearAllFilesKitRuntime } = svuota();

      const res = await request(app).delete('/api/clearAllFilesKitRuntime/rt-normale/exp-1?propagazione=pilota');

      expect(res.status).toBe(200);
      expect(clearAllFilesKitRuntime.mock.calls).toEqual([['rt-normale', 'exp-1']]);
    });
  });
});
