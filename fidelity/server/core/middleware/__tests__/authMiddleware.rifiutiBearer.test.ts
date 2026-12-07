import express from 'express';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Olympus finto dietro il client HTTP comune, che usa il fetch globale
const olympus = { get: vi.fn() };
vi.stubGlobal('fetch', olympus.get);

const rispostaOlympus = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

const redis = vi.hoisted(() => ({
  client: null as null | { exists: (chiave: string) => Promise<number>; set: (...argomenti: unknown[]) => Promise<string> },
}));

vi.mock('../../../src/shared/cache/redis.client', () => ({ getRedisClient: () => redis.client }));

vi.mock('../../config', () => ({
  default: {
    OLYMPUS_IP_ADDRESS: 'http://olympus.test',
    FICO_SECRET: 'test-fico-secret',
    INTERNAL_REQUEST_SECRET: 'segreto-interno',
    INTERNAL_REQUEST_WINDOW_MS: 60_000,
  },
}));

vi.mock('../../session', () => ({ calculateSessionTimeout: () => 60 * 60 * 1000 }));

vi.mock('../../services/AuditLogService', () => ({
  AuditLogService: { getInstance: () => ({ sessionExpired: vi.fn(), accessDenied: vi.fn() }) },
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { integrationAuthMiddleware } from '../authMiddleware';

/**
 * Il bearer delle route di integrazione si controlla su Olympus. Un bearer rifiutato si ricorda per 30 s
 * (per impronta sha256, su Redis quando c'e'): chi insiste con un token non valido non fa chiamare Olympus a
 * ogni richiesta. Un bearer valido si controlla sempre, cosi' una revoca vale subito.
 */

function app() {
  const a = express();
  a.use((req, _res, next) => {
    (req as unknown as { session: object }).session = { cookie: {} };
    next();
  });
  a.put('/api/getKitByPromo', integrationAuthMiddleware, (_req, res) => { res.sendStatus(200); });
  return a;
}

const conBearer = (token: string) => request(app())
  .put('/api/getKitByPromo')
  .set('Authorization', `Bearer ${token}`)
  .set('Accept', 'application/json');

const impronta = (token: string) => createHash('sha256').update(token).digest('hex');

beforeEach(() => {
  olympus.get.mockReset();
  redis.client = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('bearer rifiutati da Olympus', () => {
  it('un bearer che Olympus non riconosce non lo fa richiamare: la seconda risposta e\' la stessa', async () => {
    olympus.get.mockImplementation(async () => rispostaOlympus({ autorizzato: false }));

    const prima = await conBearer('rifiutato-uno');
    const seconda = await conBearer('rifiutato-uno');

    expect(prima.status).toBe(401);
    expect(seconda.status).toBe(401);
    expect(seconda.body).toEqual(prima.body);
    expect(olympus.get).toHaveBeenCalledTimes(1);
  });

  it('anche un 401 o un 403 di Olympus vale come rifiuto', async () => {
    olympus.get.mockImplementation(async () => rispostaOlympus({ message: 'no' }, 401));
    await conBearer('rifiutato-401');
    await conBearer('rifiutato-401');

    olympus.get.mockImplementation(async () => rispostaOlympus({ message: 'no' }, 403));
    await conBearer('rifiutato-403');
    await conBearer('rifiutato-403');

    expect(olympus.get).toHaveBeenCalledTimes(2);
  });

  it('un bearer valido si controlla a ogni richiesta', async () => {
    olympus.get.mockImplementation(async () => rispostaOlympus({ autorizzato: true }));

    expect((await conBearer('valido-uno')).status).toBe(200);
    expect((await conBearer('valido-uno')).status).toBe(200);
    expect(olympus.get).toHaveBeenCalledTimes(2);
  });

  it('un errore di Olympus o della rete non si ricorda: la richiesta dopo lo richiama', async () => {
    olympus.get.mockImplementation(async () => rispostaOlympus({ errore: 'interno' }, 500));
    expect((await conBearer('olympus-in-errore')).status).toBe(401);
    expect((await conBearer('olympus-in-errore')).status).toBe(401);

    olympus.get.mockRejectedValue(new Error('connessione interrotta'));
    expect((await conBearer('rete-in-errore')).status).toBe(401);
    expect((await conBearer('rete-in-errore')).status).toBe(401);

    expect(olympus.get).toHaveBeenCalledTimes(4);
  });

  it('dopo 30 secondi il bearer rifiutato si richiede a Olympus', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z'));
    olympus.get.mockImplementation(async () => rispostaOlympus({ autorizzato: false }));

    await conBearer('rifiutato-scade');
    vi.setSystemTime(new Date('2026-12-07T10:00:29Z'));
    await conBearer('rifiutato-scade');
    expect(olympus.get).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-12-07T10:00:31Z'));
    await conBearer('rifiutato-scade');
    expect(olympus.get).toHaveBeenCalledTimes(2);
  });

  it('con Redis il rifiuto vale per tutti i processi, per impronta e non per token', async () => {
    const set = vi.fn(async () => 'OK');
    redis.client = { exists: vi.fn(async (chiave: string) => (chiave === `auth:bearer-rifiutato:${impronta('rifiutato-altrove')}` ? 1 : 0)), set };
    olympus.get.mockImplementation(async () => rispostaOlympus({ autorizzato: false }));

    await conBearer('rifiutato-qui');
    expect(set).toHaveBeenCalledWith(`auth:bearer-rifiutato:${impronta('rifiutato-qui')}`, '1', 'PX', 30_000);
    expect(JSON.stringify(set.mock.calls)).not.toContain('rifiutato-qui');

    // Rifiutato da un altro processo: qui non si chiama Olympus
    olympus.get.mockClear();
    expect((await conBearer('rifiutato-altrove')).status).toBe(401);
    expect(olympus.get).not.toHaveBeenCalled();
  });
});
