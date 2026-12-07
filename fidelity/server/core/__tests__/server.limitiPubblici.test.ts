import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Redis finto: `fissi` impone il conteggio di un limite (prefisso) per provarne il superamento
const redis = vi.hoisted(() => ({ fissi: new Map<string, number>() }));

vi.mock('../../src/shared/cache/redis.client', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../src/shared/cache/redis.client')>(),
  getRedisClient: () => ({}),
}));

vi.mock('../middleware/RedisRateLimitStore', () => ({
  RedisRateLimitStore: class {
    private readonly prefisso: string;

    constructor(_client: unknown, prefisso: string) {
      this.prefisso = prefisso;
    }

    async increment() {
      return { totalHits: redis.fissi.get(this.prefisso) ?? 1, resetTime: new Date(Date.now() + 60_000) };
    }

    async decrement() {}

    async resetKey() {}
  },
}));

vi.mock('../services/AuditLogService', () => ({
  AuditLogService: { getInstance: () => new Proxy({}, { get: () => vi.fn() }) },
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

import { LIMITE_PROXY_OLIMPO_MINUTO, LIMITE_SSR_WEBPLIANT_MINUTO } from '../middleware/rateLimiter';
import { createHttpApp } from '../server';

/**
 * Le risorse pubbliche pesanti montate dall'app, fuori da /api: il proxy delle letture Olimpo e il volantino
 * pubblico generato sul server hanno un limite di richieste per IP, con 429 e Retry-After oltre il limite.
 */

beforeEach(() => {
  redis.fissi.clear();
});

describe('proxy delle letture Olimpo', () => {
  it(`dentro il limite (${LIMITE_PROXY_OLIMPO_MINUTO} al minuto per IP) la richiesta arriva al proxy`, async () => {
    redis.fissi.set('rl:olimpo-ip:', LIMITE_PROXY_OLIMPO_MINUTO);
    const app = await createHttpApp();

    // Una scrittura: il proxy la rifiuta da se', senza chiamare Olimpo
    const res = await request(app).post('/olimpo/materiali/upload');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: 'Risorsa Olimpo non disponibile' });
  });

  it('oltre il limite: 429 con Retry-After, senza arrivare al proxy', async () => {
    redis.fissi.set('rl:olimpo-ip:', LIMITE_PROXY_OLIMPO_MINUTO + 1);
    const app = await createHttpApp();

    const res = await request(app).get('/olimpo/foto/getThumbNailOnDemand?guid=x');

    expect(res.status).toBe(429);
    expect(res.body.details).toMatchObject({ limitType: 'api' });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe('volantino pubblico generato sul server', () => {
  const volantino = (app: Awaited<ReturnType<typeof createHttpApp>>, query = 'idPagina=p1') =>
    request(app).get(`/webpliant/volantino?${query}`).set('Accept', 'text/html');

  it(`oltre ${LIMITE_SSR_WEBPLIANT_MINUTO} pagine al minuto per IP: 429 con Retry-After`, async () => {
    redis.fissi.set('rl:ssr-webpliant-ip:', LIMITE_SSR_WEBPLIANT_MINUTO + 1);
    const app = await createHttpApp();

    const res = await volantino(app);

    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('dentro il limite la pagina passa al rendering', async () => {
    redis.fissi.set('rl:ssr-webpliant-ip:', LIMITE_SSR_WEBPLIANT_MINUTO);
    const app = await createHttpApp();

    expect((await volantino(app)).status).not.toBe(429);
  });

  it('le richieste che il server non genera (anteprima dell\'editor) non contano nel limite', async () => {
    redis.fissi.set('rl:ssr-webpliant-ip:', LIMITE_SSR_WEBPLIANT_MINUTO + 1);
    const app = await createHttpApp();

    expect((await volantino(app, 'idPagina=p1&isEditor=true')).status).not.toBe(429);
  });
});
