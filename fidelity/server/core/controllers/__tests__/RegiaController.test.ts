import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIPO_UTENTI } from '../../../../lib/enums';
import { ApplicationError, NotFoundError } from '../../../../lib/errors';
import { apiRegia } from '../../../../lib/sitoWeb/percorsi';
import type { IRegiaService } from '../../interfaces/IRegiaService';

// Le API della regia (rotte in lib/sitoWeb/percorsi.ts): un permesso solo, la GDO del cliente, i 404, il
// Registro Audit e l'avviso alle altre pagine aperte, che la prova non manda.

const finti = vi.hoisted(() => ({ concessi: new Set<string>(), cliente: null as string | null }));

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: (codice: string) => (_req: Request, res: Response, next: NextFunction) =>
    (finti.concessi.has(codice) ? next() : res.status(403).json({ codice })),
}));
vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../../ws-server', () => ({ emitToClients: vi.fn() }));
vi.mock('../../services/configPerGdo', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  idGdoCliente: async () => finti.cliente,
}));

import { cambioDatiRealtime, type Emetti, EVENTO_DATI_CAMBIATI } from '../../middleware/cambioDatiRealtime';
import { AuditLogService } from '../../services/AuditLogService';
import { RegiaController } from '../RegiaController';

const GDO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ALTRA_GDO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MARIO = '11111111-1111-4111-8111-111111111111';
const KIT = 'eeeeeeee-0000-4000-8000-000000000001';
const CURA = 'webpliant.cura_sito';
const CORPO = { versioni: { regia: 1, sito: 1 } };
const RISPOSTA = { ok: true };

type Metodo = 'get' | 'put' | 'post';
const LETTURE: ReadonlyArray<[Metodo, string, keyof IRegiaService, unknown[]]> = [
  ['get', apiRegia.elenco, 'elenco', [GDO]],
  ['get', apiRegia.regia(KIT), 'apri', [GDO, KIT]],
  ['get', apiRegia.elementi(KIT), 'elementi', [GDO, KIT]],
  ['post', apiRegia.prova(KIT), 'prova', [GDO, KIT, CORPO]],
];
const SCRITTURE: ReadonlyArray<[Metodo, string, keyof IRegiaService, unknown[]]> = [
  ['put', apiRegia.bozza(KIT), 'salvaBozza', [GDO, KIT, CORPO, MARIO]],
  ['post', apiRegia.pubblica(KIT), 'pubblica', [GDO, KIT, CORPO, MARIO]],
  ['post', apiRegia.ripristina(KIT), 'ripristina', [GDO, KIT, CORPO, MARIO]],
  ['post', apiRegia.grafica(KIT), 'creaGrafica', [GDO, KIT, CORPO, MARIO]],
  ['post', apiRegia.rileggi(KIT), 'rileggi', [GDO, KIT]],
];
const ROTTE = [...LETTURE, ...SCRITTURE];

const servizioFinto = (altro: Partial<IRegiaService> = {}) =>
  ({ ...Object.fromEntries(ROTTE.map(([, , nome]) => [nome, vi.fn(async () => RISPOSTA)])), ...altro }) as unknown as IRegiaService;

function creaApp(regia = servizioFinto()) {
  const audit = { entityChanged: vi.fn() };
  vi.spyOn(AuditLogService, 'getInstance').mockReturnValue(audit as unknown as AuditLogService);
  const emetti = vi.fn<Emetti>();

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    // Il Superadmin non ha una GDO in sessione: vale quella del cliente
    req.session = { id_utente: MARIO, tipo_utente: TIPO_UTENTI.SUPERADMIN } as unknown as Request['session'];
    next();
  });
  // Come in middlewares.ts: l'avviso dei cambi di dati vale per tutte le API
  app.use('/api/', cambioDatiRealtime(emetti));
  new RegiaController(regia).registerRoutes(app);
  return { app, regia, audit, emetti };
}

const chiama = (app: express.Express, metodo: Metodo, percorso: string, query = '') => {
  const richiesta = request(app)[metodo](`/api${percorso}${query}`);
  return metodo === 'get' ? richiesta : richiesta.send(CORPO);
};

beforeEach(() => {
  finti.concessi = new Set([CURA]);
  finti.cliente = GDO;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('rotte', () => {
  it.each(ROTTE)('%s %s chiama %s con la GDO del cliente e chiede webpliant.cura_sito', async (metodo, percorso, nome, argomenti) => {
    const { app, regia } = creaApp();

    finti.concessi = new Set(['impostazioni.modifica_generali', 'kit_runtime.pubblica']);
    const negata = await chiama(app, metodo, percorso);
    expect([negata.status, negata.body]).toEqual([403, { codice: CURA }]);
    expect(regia[nome]).not.toHaveBeenCalled();

    finti.concessi = new Set([CURA]);
    const risposta = await chiama(app, metodo, percorso);
    expect([risposta.status, risposta.body]).toEqual([200, RISPOSTA]);
    expect(regia[nome]).toHaveBeenCalledExactlyOnceWith(...argomenti);
  });

  it.each(ROTTE)('%s %s: un\'altra GDO e\' un 404', async (metodo, percorso, nome) => {
    const { app, regia, emetti } = creaApp();

    expect((await chiama(app, metodo, percorso, `?gdo=${ALTRA_GDO}`)).status).toBe(404);
    expect(regia[nome]).not.toHaveBeenCalled();
    expect(emetti).not.toHaveBeenCalled();
  });

  it.each(ROTTE.filter(([, percorso]) => percorso !== apiRegia.elenco))('%s %s: un id che non e\' un UUID e\' un 404', async (metodo, percorso, nome) => {
    const { app, regia } = creaApp();

    expect((await chiama(app, metodo, percorso.replace(KIT, encodeURIComponent('1 OR 1=1')))).status).toBe(404);
    expect(regia[nome]).not.toHaveBeenCalled();
  });
});

describe('avvisi e Registro Audit', () => {
  it.each(SCRITTURE)('%s %s: una scrittura riuscita va nel Registro Audit e avvisa la GDO del sito', async (metodo, percorso) => {
    const { app, audit, emetti } = creaApp();

    await chiama(app, metodo, percorso);

    expect(audit.entityChanged.mock.calls.map(argomenti => argomenti.slice(1))).toEqual([
      ['regia_web', 'update', { type: 'RegiaWeb', id: KIT }, { idGdo: GDO, sezione: expect.any(String) }],
    ]);
    expect(emetti).toHaveBeenCalledExactlyOnceWith(EVENTO_DATI_CAMBIATI, expect.objectContaining({ risorsa: 'regia-web' }), expect.stringContaining(GDO));
  });

  it.each(LETTURE)('%s %s: una lettura non lascia tracce', async (metodo, percorso) => {
    const { app, audit, emetti } = creaApp();

    await chiama(app, metodo, percorso);

    expect(audit.entityChanged).not.toHaveBeenCalled();
    expect(emetti).not.toHaveBeenCalled();
  });

  it('una scrittura rifiutata dal servizio torna con il suo stato e non avvisa nessuno', async () => {
    const pubblica = vi.fn(async () => { throw new ApplicationError({ name: 'Conflitto', code: 'X', message: 'Ricarica la pagina.', httpStatus: 409 }); });
    const rileggi = vi.fn(async () => { throw new NotFoundError({ message: 'Kit non trovato.', entityType: 'runtime_kit' }); });
    const { app, audit, emetti } = creaApp(servizioFinto({ pubblica, rileggi }));

    expect((await chiama(app, 'post', apiRegia.pubblica(KIT))).status).toBe(409);
    expect((await chiama(app, 'post', apiRegia.rileggi(KIT))).status).toBe(404);
    expect(audit.entityChanged).not.toHaveBeenCalled();
    expect(emetti).not.toHaveBeenCalled();
  });
});
