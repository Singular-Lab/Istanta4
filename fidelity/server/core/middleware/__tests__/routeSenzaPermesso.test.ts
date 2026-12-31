import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Servizi finti: qui conta solo come ogni controller monta le proprie route
vi.mock('../../di', () => {
  const servizio = () => new Proxy({}, { get: () => vi.fn() });
  return {
    initializeContainer: vi.fn(async () => undefined),
    container: { get: vi.fn(() => servizio()) },
    TYPES: new Proxy({}, { get: (_target, chiave) => String(chiave) }),
  };
});

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Limiti di richieste: con `oltre` lo store condiviso (Redis finto) dice che ogni limite e' superato
const limiti = vi.hoisted(() => ({ oltre: false }));
vi.mock('../../../src/shared/cache/redis.client', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/shared/cache/redis.client')>(),
  getRedisClient: () => (limiti.oltre ? {} : null),
}));
vi.mock('../RedisRateLimitStore', () => ({
  RedisRateLimitStore: class {
    async increment() {
      return { totalHits: 1_000_000, resetTime: new Date(Date.now() + 60_000) };
    }
    async decrement() {}
    async resetKey() {}
  },
}));
vi.mock('../../services/AuditLogService', () => ({
  AuditLogService: { getInstance: () => new Proxy({}, { get: () => vi.fn() }) },
}));

// I guardiani dei permessi sono funzioni anonime: si riconoscono da qui
const guardiani = vi.hoisted(() => new Set<unknown>());
vi.mock('../permissionGuard', async (importOriginal) => {
  const originale = await importOriginal<typeof import('../permissionGuard')>();
  return {
    ...originale,
    permissionGuard: (codice: Parameters<typeof originale.permissionGuard>[0]) => {
      const guardiano = originale.permissionGuard(codice);
      guardiani.add(guardiano);
      return guardiano;
    },
  };
});

import { applyErrorHandler, applyMiddlewares } from '../../middlewares';
import { createControllers } from '../../routes';
import { routeDeprecata } from '../routeDeprecata';
import { chiaveRouteSenzaPermesso, ROUTE_SENZA_PERMESSO } from '../routeSenzaPermesso';

interface Strato { route?: { path: string; methods: Record<string, boolean | undefined>; stack: Array<{ handle?: unknown }> } }

async function routeSenzaGuardiano(): Promise<string[]> {
  const chiavi: string[] = [];
  for (const controller of await createControllers() as unknown as Array<{ router: { stack: Strato[] }; basePath: string; initializeRoutes(): void }>) {
    if (controller.router.stack.length === 0) controller.initializeRoutes();
    for (const strato of controller.router.stack) {
      if (!strato.route) continue;
      const passi = strato.route.stack.map(passo => passo.handle);
      // Le route senza chiamanti hanno il loro elenco e si tolgono
      if (passi.includes(routeDeprecata) || passi.some(passo => guardiani.has(passo))) continue;
      for (const [metodo, attivo] of Object.entries(strato.route.methods)) {
        if (attivo) chiavi.push(chiaveRouteSenzaPermesso(metodo, `${controller.basePath}${strato.route.path}`));
      }
    }
  }
  return chiavi;
}

describe('ogni funzione governata da un permesso: censimento delle route', () => {
  it('le route senza permesso sono esattamente quelle dell\'elenco, ciascuna con il suo motivo', async () => {
    const senzaPermesso = (await routeSenzaGuardiano()).sort();

    expect(senzaPermesso).toEqual(ROUTE_SENZA_PERMESSO.map(({ metodo, percorso }) => chiaveRouteSenzaPermesso(metodo, percorso)).sort());
  });

  it('l\'elenco non ha doppioni', () => {
    const chiavi = ROUTE_SENZA_PERMESSO.map(({ metodo, percorso }) => chiaveRouteSenzaPermesso(metodo, percorso));
    expect(new Set(chiavi).size).toBe(chiavi.length);
  });

  it('la ricerca veloce e\' aperta a ogni utente collegato: i risultati li filtra il permesso della pagina che li apre', async () => {
    const senzaPermesso = new Set(await routeSenzaGuardiano());

    expect(senzaPermesso.has('GET /api/ricerca-veloce')).toBe(true);
    expect(ROUTE_SENZA_PERMESSO.find(route => route.metodo === 'GET' && route.percorso === '/api/ricerca-veloce')).toMatchObject({
      motivo: 'utente',
      nota: expect.stringContaining('permesso della pagina'),
    });
  });

  it('le funzioni che prima erano aperte a ogni utente collegato ora chiedono un permesso', async () => {
    const senzaPermesso = new Set(await routeSenzaGuardiano());

    for (const chiave of [
      'GET /api/dashboard/volantini-in-corso',
      'GET /api/dashboard/storico-volantini',
      'GET /api/scoreboard',
      'GET /api/scoreboard/category-timeline',
      'POST /api/tracciati/momenti',
      'POST /api/tracciati/schemi/:idSchema/applica',
      'GET /api/tracciati/:idTracciato/download',
      'GET /api/promo/menabo',
      'GET /api/display-contexts',
    ]) {
      expect(senzaPermesso.has(chiave)).toBe(false);
    }
  });
});

describe('dati del vecchio WebPliant', () => {
  it('nessuna route li da\' senza un permesso, nemmeno a chi ha solo la sessione', async () => {
    const delWebpliant = /webpliant|workspace|wishlist|get_config|getColorGDO|getStiliToText|get_filtered_referenze|ricercaReferenze/i;

    expect((await routeSenzaGuardiano()).filter(chiave => delWebpliant.test(chiave))).toEqual([]);
  });
});

describe('route pubbliche pesanti: ognuna ha un limite di richieste', () => {
  afterEach(() => {
    limiti.oltre = false;
  });

  const pesanti = ROUTE_SENZA_PERMESSO.filter(route => route.pesante);

  it('le route pesanti sono quelle attese, e tutte nel censimento', async () => {
    const senzaPermesso = new Set(await routeSenzaGuardiano());

    expect(pesanti.map(({ metodo, percorso }) => chiaveRouteSenzaPermesso(metodo, percorso))).toEqual(expect.arrayContaining([
      'GET /api/tracciati/promo/:idPromo',
      'GET /api/display/files',
      'POST /api/v1/q/:dato',
    ]));
    for (const { metodo, percorso } of pesanti) {
      expect(senzaPermesso.has(chiaveRouteSenzaPermesso(metodo, percorso))).toBe(true);
    }
  });

  it('oltre il limite ogni route pesante risponde 429 prima del gestore (vale anche il limite generale di /api)', async () => {
    const app = express();
    app.use((req, _res, next) => {
      (req as unknown as { session: object }).session = {};
      next();
    });
    applyMiddlewares(app);
    for (const controller of await createControllers() as unknown as Array<{ registerRoutes(a: express.Express): void }>) {
      controller.registerRoutes(app);
    }
    applyErrorHandler(app);
    limiti.oltre = true;

    for (const { metodo, percorso } of pesanti) {
      const concreto = percorso.replace(/:[A-Za-z]+/g, 'x');
      const res = await request(app)[metodo.toLowerCase() as 'get' | 'post'](concreto).set('Accept', 'application/json');
      expect(res.status, `${metodo} ${percorso}`).toBe(429);
      expect(Number(res.headers['retry-after']), `${metodo} ${percorso}`).toBeGreaterThan(0);
    }
  });
});
