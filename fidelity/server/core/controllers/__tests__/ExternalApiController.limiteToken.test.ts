import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Redis finto condiviso: un contatore per chiave, come lo vedono tutti i worker
const redis = vi.hoisted(() => ({ contatori: new Map<string, number>() }));

vi.mock('../../../src/shared/cache/redis.client', () => ({ getRedisClient: () => ({}) }));

vi.mock('../../middleware/RedisRateLimitStore', () => ({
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

vi.mock('../../services/EphemeralTokenService', () => ({ default: { validateToken: vi.fn() } }));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../di', () => ({ TYPES: {}, container: { get: vi.fn() } }));

import { EphemeralTokenErrorCode } from '../../dto/EphemeralTokenDTO';
import type { IExternalApiService } from '../../interfaces/IExternalApiService';
import { tokenRateLimitMiddleware } from '../../middleware/ephemeralRateLimitMiddleware';
import { ephemeralTokenAuthMiddleware } from '../../middleware/ephemeralTokenAuthMiddleware';
import ephemeralTokenService from '../../services/EphemeralTokenService';
import type { FilterTemplateService } from '../../services/FilterTemplateService';
import type { StatisticheApiService } from '../../services/StatisticheApiService';
import { ExternalApiController } from '../ExternalApiController';

/**
 * Le route del plugin con token effimero hanno il limite di 100 richieste al minuto per token, contato dopo
 * l'autenticazione (quando il jti e' noto) e condiviso fra i worker.
 */

interface StratoDelRouter {
  route?: { path: string; methods: Record<string, boolean | undefined>; stack: Array<{ handle: unknown }> };
}

const creaController = () => new ExternalApiController(
  {} as unknown as IExternalApiService,
  {} as unknown as StatisticheApiService,
  {} as unknown as FilterTemplateService,
);

function app() {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => {
    (req as unknown as { session: object }).session = {};
    next();
  });
  creaController().registerRoutes(a);
  return a;
}

const tokenValido = (jti: string) => {
  vi.mocked(ephemeralTokenService.validateToken).mockResolvedValue({ valid: true, jti, origin: 'https://volantino.test', scope: 'refs:read' });
};

const stato = (a: express.Express) => request(a)
  .get('/api/external/status')
  .set({ 'X-Ephemeral-Token': 'token-effimero', 'X-Browser-Hash': 'impronta-browser', Origin: 'https://volantino.test' });

beforeEach(() => {
  redis.contatori.clear();
  vi.mocked(ephemeralTokenService.validateToken).mockReset();
});

describe('ExternalApiController: limite per token effimero', () => {
  it('ogni route con il token effimero ha il limite per token subito dopo l\'autenticazione', () => {
    const controller = creaController();
    controller.initializeRoutes();
    const { router } = controller as unknown as { router: { stack: StratoDelRouter[] } };

    const conToken = router.stack.filter(strato => strato.route?.stack.some(passo => passo.handle === ephemeralTokenAuthMiddleware));
    expect(conToken).toHaveLength(8);
    for (const strato of conToken) {
      const passi = strato.route!.stack.map(passo => passo.handle);
      expect(passi.indexOf(tokenRateLimitMiddleware), strato.route!.path).toBe(passi.indexOf(ephemeralTokenAuthMiddleware) + 1);
    }
  });

  it('dentro il limite la risposta e\' quella di sempre', async () => {
    tokenValido('j-dentro');

    const res = await stato(app());

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, status: 'active' });
    expect(redis.contatori.get('rl:eph-token:jti:j-dentro')).toBe(1);
  });

  it('oltre 100 richieste con lo stesso token: 429 per token, senza arrivare al gestore', async () => {
    tokenValido('j-pieno');
    redis.contatori.set('rl:eph-token:jti:j-pieno', 100);

    const res = await stato(app());

    expect(res.status).toBe(429);
    expect(res.body.details).toMatchObject({ errorCode: EphemeralTokenErrorCode.RATE_LIMIT_EXCEEDED, scope: 'token' });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });
});
