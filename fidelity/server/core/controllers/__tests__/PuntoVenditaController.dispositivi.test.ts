import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { IPuntoVenditaService } from '../../interfaces/IPuntoVenditaService';
import { PuntoVenditaController } from '../PuntoVenditaController';

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

/**
 * Un dispositivo eliminato, disattivato o con il token rigenerato perde subito le connessioni in tempo reale
 * gia' aperte: il controller chiede di chiuderle (nel primary, via ws-server) dopo la modifica riuscita.
 */

function createApp(servizio: Partial<Record<keyof IPuntoVenditaService, unknown>>) {
  const disconnetti = vi.fn();
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as { session: object }).session = { id_utente: 'u1' };
    next();
  });
  new PuntoVenditaController(
    servizio as unknown as IPuntoVenditaService, {} as never, {} as never, undefined, undefined, undefined, disconnetti
  ).registerRoutes(app);
  return { app, disconnetti };
}

describe('dispositivi revocati: connessioni chiuse', () => {
  it('eliminato: chiude le connessioni del dispositivo', async () => {
    const { app, disconnetti } = createApp({ deleteDispositivo: vi.fn(async () => true) });

    expect((await request(app).delete('/api/dispositivi/d1')).status).toBe(200);
    expect(disconnetti).toHaveBeenCalledWith('d1');
  });

  it('eliminazione di un dispositivo che non c\'e\': niente da chiudere', async () => {
    const { app, disconnetti } = createApp({ deleteDispositivo: vi.fn(async () => false) });

    expect((await request(app).delete('/api/dispositivi/d1')).status).toBe(404);
    expect(disconnetti).not.toHaveBeenCalled();
  });

  it('token rigenerato: chi era collegato con il vecchio viene scollegato', async () => {
    const { app, disconnetti } = createApp({ regenerateDeviceToken: vi.fn(async () => 'token-nuovo') });

    const res = await request(app).post('/api/dispositivi/d1/regenerate-token');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ token_display: 'token-nuovo' });
    expect(disconnetti).toHaveBeenCalledWith('d1');
  });

  it('disattivato: chiude le connessioni', async () => {
    const updateDispositivo = vi.fn(async () => ({ id: 'd1', is_active: false }));
    const { app, disconnetti } = createApp({ updateDispositivo });

    expect((await request(app).put('/api/dispositivi/d1').send({ is_active: false })).status).toBe(200);
    expect(updateDispositivo).toHaveBeenCalledWith('d1', { is_active: false });
    expect(disconnetti).toHaveBeenCalledWith('d1');
  });

  it('attivato o solo rinominato: le connessioni restano', async () => {
    const { app, disconnetti } = createApp({ updateDispositivo: vi.fn(async () => ({ id: 'd1', is_active: true })) });

    expect((await request(app).put('/api/dispositivi/d1').send({ is_active: true })).status).toBe(200);
    expect((await request(app).put('/api/dispositivi/d1').send({ nome: 'Totem ingresso' })).status).toBe(200);
    expect(disconnetti).not.toHaveBeenCalled();
  });
});

describe('heartbeat HTTP dei dispositivi', () => {
  it('un dispositivo disattivato o sconosciuto viene rifiutato', async () => {
    const deviceHeartbeat = vi.fn(async () => false);
    const { app } = createApp({ deviceHeartbeat });

    const res = await request(app).post('/api/dispositivi/heartbeat').send({ token: 'token-disattivato' });

    expect(res.status).toBe(401);
    expect(deviceHeartbeat).toHaveBeenCalledWith('token-disattivato', undefined);
  });

  it('un dispositivo attivo riceve OK', async () => {
    const { app } = createApp({ deviceHeartbeat: vi.fn(async () => true) });

    expect((await request(app).post('/api/dispositivi/heartbeat').send({ token: 'token-attivo' })).status).toBe(200);
  });
});
