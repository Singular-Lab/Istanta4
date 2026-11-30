import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../../src/shared/cache/redis.client', () => ({ getRedisClient: () => null }));

import { rispostaErrore } from '../../utils/erroriApi';
import { creaLimitiApiGdo } from '../limiteApiGdo';

// Limiti di richieste delle API dei dati: per chiave (anche con un limite suo) e per GDO, con l'errore stabile.

const app = (chiave: { idChiave: string; idGdo: string; limiteMinuto: number | null }) => {
  const a = express();
  a.use((_req, res, next) => {
    res.locals.chiaveApi = chiave;
    res.locals.richiestaId = 'req-prova-1';
    next();
  });
  a.use(...creaLimitiApiGdo((_req, res, errore) => {
    const { stato, corpo, ritentaTraSecondi } = rispostaErrore(errore, 'req-prova-1');
    if (ritentaTraSecondi !== undefined && !res.getHeader('Retry-After')) res.setHeader('Retry-After', String(ritentaTraSecondi));
    res.status(stato).json(corpo);
  }));
  a.get('/x', (_req, res) => res.json({ ok: true }));
  return a;
};

describe('limiti delle API dei dati', () => {
  it('oltre il limite della chiave: 429 con l\'errore stabile, Retry-After e le intestazioni RateLimit', async () => {
    const a = app({ idChiave: 'k-limite', idGdo: 'g-limite', limiteMinuto: 2 });

    const prima = await request(a).get('/x');
    expect(prima.status).toBe(200);
    expect(prima.headers['ratelimit-limit']).toBe('2');
    expect((await request(a).get('/x')).status).toBe(200);

    const terza = await request(a).get('/x');
    expect(terza.status).toBe(429);
    expect(terza.body).toEqual({ success: false, errore: expect.objectContaining({ codice: 'LIMITE_RAGGIUNTO', richiesta_id: 'req-prova-1' }) });
    expect(Number(terza.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('un\'altra chiave ha il suo conteggio', async () => {
    const una = app({ idChiave: 'k-uno', idGdo: 'g-a', limiteMinuto: 1 });
    const altra = app({ idChiave: 'k-due', idGdo: 'g-b', limiteMinuto: 1 });

    expect((await request(una).get('/x')).status).toBe(200);
    expect((await request(una).get('/x')).status).toBe(429);
    expect((await request(altra).get('/x')).status).toBe(200);
  });

  it('senza un limite suo la chiave ha quello di partenza', async () => {
    const a = app({ idChiave: 'k-default', idGdo: 'g-default', limiteMinuto: null });
    expect((await request(a).get('/x')).headers['ratelimit-limit']).toBe('120');
  });
});
