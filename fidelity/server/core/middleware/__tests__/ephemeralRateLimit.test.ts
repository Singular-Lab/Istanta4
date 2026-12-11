import express, { type RequestHandler } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EphemeralTokenErrorCode } from '../../dto/EphemeralTokenDTO';

// Un Redis finto con un solo contatore per chiave, condiviso da tutti i "processi" del test come il Redis vero
const redis = vi.hoisted(() => ({ client: null as unknown, contatori: new Map<string, number>() }));

vi.mock('../../../src/shared/cache/redis.client', () => ({ getRedisClient: () => redis.client }));

vi.mock('../RedisRateLimitStore', () => ({
  RedisRateLimitStore: class {
    private readonly prefisso: string;

    constructor(_client: unknown, prefisso: string) {
      this.prefisso = prefisso;
    }

    async increment(chiave: string) {
      const colpi = (redis.contatori.get(this.prefisso + chiave) ?? 0) + 1;
      redis.contatori.set(this.prefisso + chiave, colpi);
      return { totalHits: colpi, resetTime: new Date(Date.now() + 60_000) };
    }

    async decrement() {}

    async resetKey() {}
  },
}));

vi.mock('../../services/AuditLogService', () => ({
  AuditLogService: { getInstance: () => ({ rateLimitExceeded: vi.fn(), loginFailed: vi.fn() }) },
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

/**
 * Limiti del plugin con token effimero (challenge per IP e per origine, richieste per token): con piu' worker
 * HTTP valgono per tutto il servizio, perche' contano su Redis; senza Redis restano per processo.
 */

/** Un processo di Fidelity: il modulo dei limiti caricato da capo, con i suoi store in memoria. */
async function processo() {
  vi.resetModules();
  return import('../ephemeralRateLimitMiddleware');
}

function app(limite: RequestHandler, prima?: RequestHandler) {
  const a = express();
  if (prima) a.use(prima);
  a.post('/api/auth/ephemeral/start', limite, (_req, res) => { res.json({ ok: true }); });
  return a;
}

const start = (a: express.Express) => request(a).post('/api/auth/ephemeral/start');

const conOrigine = (origin: string, rateLimitPerMinute?: number): RequestHandler => (req, _res, next) => {
  (req as unknown as { originWhitelist: object }).originWhitelist = { origin, rateLimitPerMinute };
  next();
};

const conToken = (jti: string): RequestHandler => (req, _res, next) => {
  req.ephemeralToken = { jti, origin: 'https://gdo.test', scope: 'refs:read', scopes: ['refs:read'] };
  next();
};

beforeEach(() => {
  redis.client = null;
  redis.contatori.clear();
});

describe('limiti delle challenge del plugin', () => {
  it('con Redis il limite per IP vale per tutti i processi: l\'undicesima challenge riceve 429 per IP', async () => {
    redis.client = {};
    const uno = app((await processo()).ephemeralRateLimitMiddleware);
    const due = app((await processo()).ephemeralRateLimitMiddleware);

    for (let i = 0; i < 6; i++) expect((await start(uno)).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await start(due)).status).toBe(200);
    const undicesima = await start(due);

    expect(undicesima.status).toBe(429);
    expect(undicesima.body.details).toMatchObject({ errorCode: EphemeralTokenErrorCode.RATE_LIMIT_EXCEEDED, scope: 'ip' });
    const ripresa = Number(undicesima.headers['retry-after']);
    expect(ripresa).toBeGreaterThan(0);
    expect(ripresa).toBeLessThanOrEqual(60);
  });

  it('il limite per origine e\' quello della whitelist dell\'origine', async () => {
    redis.client = {};
    const a = app((await processo()).ephemeralRateLimitMiddleware, conOrigine('https://gdo.test', 3));

    for (let i = 0; i < 3; i++) expect((await start(a)).status).toBe(200);
    const quarta = await start(a);

    expect(quarta.status).toBe(429);
    expect(quarta.body.details).toMatchObject({ errorCode: EphemeralTokenErrorCode.RATE_LIMIT_EXCEEDED, scope: 'origin' });
    expect(quarta.headers['retry-after']).toBeDefined();
  });

  it('senza un limite nella whitelist l\'origine ne ha 50, conteggiati su Redis', async () => {
    redis.client = {};
    const a = app((await processo()).ephemeralRateLimitMiddleware, conOrigine('https://altra.test'));
    redis.contatori.set('rl:eph-origin:origin:https://altra.test', 49);

    expect((await start(a)).status).toBe(200);
    const oltre = await start(a);

    expect(oltre.status).toBe(429);
    expect(oltre.body.details.scope).toBe('origin');
  });

  it('senza Redis i conteggi restano nel processo, come prima', async () => {
    const uno = app((await processo()).ephemeralRateLimitMiddleware);
    const due = app((await processo()).ephemeralRateLimitMiddleware);

    for (let i = 0; i < 10; i++) expect((await start(uno)).status).toBe(200);
    expect((await start(uno)).status).toBe(429);
    expect((await start(due)).status).toBe(200);
    expect(redis.contatori.size).toBe(0);
  });
});

describe('limite per token effimero', () => {
  it('oltre 100 richieste con lo stesso jti risponde 429 per token; un altro token ha il suo conteggio', async () => {
    redis.client = {};
    const { tokenRateLimitMiddleware } = await processo();
    redis.contatori.set('rl:eph-token:jti:j-pieno', 100);

    const oltre = await start(app(tokenRateLimitMiddleware, conToken('j-pieno')));
    expect(oltre.status).toBe(429);
    expect(oltre.body.details).toMatchObject({ errorCode: EphemeralTokenErrorCode.RATE_LIMIT_EXCEEDED, scope: 'token' });
    expect(oltre.headers['retry-after']).toBeDefined();

    expect((await start(app(tokenRateLimitMiddleware, conToken('j-libero')))).status).toBe(200);
  });

  it('senza token effimero (chiave API) non conta niente', async () => {
    redis.client = {};
    const { tokenRateLimitMiddleware } = await processo();

    expect((await start(app(tokenRateLimitMiddleware))).status).toBe(200);
    expect(redis.contatori.size).toBe(0);
  });
});
