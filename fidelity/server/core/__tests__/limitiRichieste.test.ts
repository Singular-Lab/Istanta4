import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Redis finto condiviso: un contatore per chiave; `fissi` impone il conteggio di un limite (prefisso) per
// provare il superamento senza migliaia di richieste
const redis = vi.hoisted(() => ({ contatori: new Map<string, number>(), fissi: new Map<string, number>() }));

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

    async increment(chiave: string) {
      const fisso = redis.fissi.get(this.prefisso);
      const colpi = fisso ?? (redis.contatori.get(this.prefisso + chiave) ?? 0) + 1;
      if (fisso === undefined) redis.contatori.set(this.prefisso + chiave, colpi);
      return { totalHits: colpi, resetTime: new Date(Date.now() + 60_000) };
    }

    async decrement() {}

    async resetKey() {}
  },
}));

vi.mock('../services/AuditLogService', () => ({
  AuditLogService: { getInstance: () => new Proxy({}, { get: () => vi.fn() }) },
}));

vi.mock('../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Le altre route dei tracciati chiedono la sessione: qui non servono
vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: (_req: unknown, res: express.Response) => {
    res.status(401).json({ message: 'Non autenticato' });
  },
}));

import { TracciatoController } from '../controllers/TracciatoController';
import type { ITracciatoService } from '../interfaces/ITracciatoService';
import { LIMITE_MINUTO_IP } from '../middleware/limiteApiGdo';
import { chiaveApi, LIMITE_API_IP_MINUTO, LIMITE_API_UTENTE_MINUTO, LIMITE_TRACCIATI_DB1_MINUTO } from '../middleware/rateLimiter';
import { applyErrorHandler, applyMiddlewares } from '../middlewares';

/**
 * Limiti per IP montati con i middleware comuni: i tracciati di una promo letti da DB1 senza sessione
 * hanno un limite loro; le API dei dati della GDO (/api/v1/q) non passano dal limite generale di 300 al
 * minuto, ma da uno loro di 6000.
 */

function app() {
  const service = {
    getTracciatiByPromoId: vi.fn().mockResolvedValue([{ id: 'tracciato-1', id_promo: 'promo-1' }]),
    getTracciatoById: vi.fn(),
  };
  const a = express();
  a.set('trust proxy', 1);
  // Come in produzione la sessione c'e' gia' quando arriva il limite: con X-Utente-Prova e' di quell'utente
  a.use((req, _res, next) => {
    const idUtente = req.get('X-Utente-Prova');
    (req as unknown as { session: object }).session = idUtente ? { id_utente: idUtente } : {};
    next();
  });
  applyMiddlewares(a);
  new TracciatoController(service as unknown as ITracciatoService).registerRoutes(a);
  a.get('/api/v1/q/:dato', (_req, res) => { res.json({ success: true }); });
  a.get('/api/promo/ping', (_req, res) => { res.json({ ok: true }); });
  applyErrorHandler(a);
  return { app: a, service };
}

const tracciatiDb1 = (a: express.Express) => request(a).get('/api/tracciati/promo/promo-1').set('Accept', 'application/json');

/** Una chiamata alle API delle pagine interne da un IP, con la sessione di `idUtente` o senza. */
const ping = (a: express.Express, ip: string, idUtente?: string) => {
  const chiamata = request(a).get('/api/promo/ping').set('X-Forwarded-For', ip);
  return idUtente ? chiamata.set('X-Utente-Prova', idUtente) : chiamata;
};

/** Il conteggio del limite generale per una chiave, come se le richieste fossero gia' arrivate. */
const giaFatte = (chiave: string, richieste: number) => redis.contatori.set(`rl:api:${chiave}`, richieste);

beforeEach(() => {
  redis.contatori.clear();
  redis.fissi.clear();
});

describe('tracciati di una promo per DB1', () => {
  it('dentro il limite DB1 li legge senza sessione, come prima', async () => {
    const { app: a, service } = app();

    const res = await tracciatiDb1(a);

    expect(res.status).toBe(200);
    expect(res.headers['retry-after']).toBeUndefined();
    expect(service.getTracciatiByPromoId).toHaveBeenCalledWith('promo-1', false, false);
  });

  it(`oltre ${LIMITE_TRACCIATI_DB1_MINUTO} al minuto per IP: 429 con Retry-After, senza leggere i tracciati`, async () => {
    const { app: a, service } = app();
    redis.fissi.set('rl:db1-ip:', LIMITE_TRACCIATI_DB1_MINUTO);
    expect((await tracciatiDb1(a)).status).toBe(200);

    redis.fissi.set('rl:db1-ip:', LIMITE_TRACCIATI_DB1_MINUTO + 1);
    const res = await tracciatiDb1(a);

    expect(res.status).toBe(429);
    expect(res.body.details).toMatchObject({ limitType: 'api' });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(service.getTracciatiByPromoId).toHaveBeenCalledTimes(1);
  });

  it('il limite generale per IP resta anche su questa route', async () => {
    const { app: a } = app();
    redis.fissi.set('rl:api:', 301);

    expect((await tracciatiDb1(a)).status).toBe(429);
  });
});

describe('API dei dati della GDO e limite generale per IP', () => {
  it('oltre il limite generale le altre API si fermano, /api/v1/q no', async () => {
    const { app: a } = app();
    redis.fissi.set('rl:api:', 301);

    expect((await request(a).get('/api/promo/ping')).status).toBe(429);
    expect((await request(a).get('/api/v1/q/storia_referenza')).status).toBe(200);
    // Express confronta i percorsi senza maiuscole: anche cosi' e' una chiamata ai dati
    expect((await request(a).get('/API/V1/Q/storia_referenza')).status).toBe(200);
  });

  it(`/api/v1/q ha il suo limite per IP (${LIMITE_MINUTO_IP}): oltre, l'errore stabile con Retry-After`, async () => {
    const { app: a } = app();
    redis.fissi.set('rl:apigdo-ip:', LIMITE_MINUTO_IP);
    expect((await request(a).get('/api/v1/q/storia_referenza')).status).toBe(200);

    redis.fissi.set('rl:apigdo-ip:', LIMITE_MINUTO_IP + 1);
    const res = await request(a).get('/api/v1/q/storia_referenza');

    expect(res.status).toBe(429);
    expect(res.body).toEqual({ success: false, errore: expect.objectContaining({ codice: 'LIMITE_RAGGIUNTO', richiesta_id: res.headers['x-request-id'] }) });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(res.headers['x-fidelity-api-version']).toBeDefined();
  });

  it('le chiamate ai dati non consumano il limite generale', async () => {
    const { app: a } = app();

    await request(a).get('/api/v1/q/storia_referenza');

    expect([...redis.contatori.keys()].some(chiave => chiave.startsWith('rl:api:'))).toBe(false);
    expect([...redis.contatori.keys()].some(chiave => chiave.startsWith('rl:apigdo-ip:'))).toBe(true);
  });
});

/**
 * Limite generale delle API: per utente con la sessione, per IP senza. Piu' persone dietro lo stesso
 * indirizzo (un ufficio, una sede dietro NAT) non si consumano la quota a vicenda.
 */
describe('limite generale delle API per utente', () => {
  const UFFICIO = '203.0.113.7';

  it('la chiave e\' l\'utente della sessione, senza sessione l\'IP', () => {
    const conSessione = { ip: UFFICIO, session: { id_utente: 'utente-1' } } as unknown as express.Request;
    const senza = { ip: UFFICIO, session: {} } as unknown as express.Request;

    expect(chiaveApi(conSessione)).toBe('api-utente:utente-1');
    expect(chiaveApi(senza)).toBe(UFFICIO);
  });

  it(`due utenti dallo stesso IP: chi supera ${LIMITE_API_UTENTE_MINUTO} al minuto si ferma, l'altro no`, async () => {
    const { app: a } = app();
    giaFatte('api-utente:utente-1', LIMITE_API_UTENTE_MINUTO);

    const fermo = await ping(a, UFFICIO, 'utente-1');
    expect(fermo.status).toBe(429);
    expect(fermo.body.details).toMatchObject({ limitType: 'api' });
    expect((await ping(a, UFFICIO, 'utente-2')).status).toBe(200);
  });

  it('il limite segue l\'utente anche da un altro indirizzo', async () => {
    const { app: a } = app();
    giaFatte('api-utente:utente-1', LIMITE_API_UTENTE_MINUTO);

    expect((await ping(a, '198.51.100.9', 'utente-1')).status).toBe(429);
  });

  it(`con la sessione la quota e' quella dell'utente: oltre ${LIMITE_API_IP_MINUTO} si continua`, async () => {
    const { app: a } = app();
    giaFatte('api-utente:utente-1', LIMITE_API_IP_MINUTO);

    expect((await ping(a, UFFICIO, 'utente-1')).status).toBe(200);
  });

  it(`senza sessione resta ${LIMITE_API_IP_MINUTO} al minuto per IP, e gli utenti dallo stesso IP non sono toccati`, async () => {
    const { app: a } = app();
    giaFatte(UFFICIO, LIMITE_API_IP_MINUTO);

    expect((await ping(a, UFFICIO)).status).toBe(429);
    expect((await ping(a, UFFICIO, 'utente-1')).status).toBe(200);
  });
});
