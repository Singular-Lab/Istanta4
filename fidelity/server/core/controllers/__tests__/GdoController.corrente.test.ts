import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const modelli = vi.hoisted(() => ({
  gdoFindByPk: vi.fn(),
  utentiGdoFindOne: vi.fn(),
}));

vi.mock('../../models', () => ({
  GDO: { findByPk: modelli.gdoFindByPk },
  UtentiGDO: { findOne: modelli.utentiGdoFindOne },
}));

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { GdoController } from '../GdoController';

const GDO_UTENTE = 'aaaaaaaa-0000-4000-8000-000000000001';
const GDO_SESSIONE = 'bbbbbbbb-0000-4000-8000-000000000002';

function createApp(session: Record<string, unknown>) {
  const app = express();
  app.use((req: Request, _res: Response, next: NextFunction) => { (req as unknown as { session: unknown }).session = session; next(); });
  new GdoController({} as ConstructorParameters<typeof GdoController>[0], {} as ConstructorParameters<typeof GdoController>[1]).registerRoutes(app);
  return app;
}

const leggi = (session: Record<string, unknown>) => request(createApp(session)).get('/api/gdo/corrente');

beforeEach(() => {
  modelli.gdoFindByPk.mockReset();
  modelli.utentiGdoFindOne.mockReset().mockResolvedValue(null);
});

describe('GET /api/gdo/corrente', () => {
  it("risponde id e nome della GDO dell'utente, come salvato", async () => {
    modelli.utentiGdoFindOne.mockResolvedValue({ id_gdo_utentegdo: GDO_UTENTE, id_ruolo_utente_gdo: null });
    modelli.gdoFindByPk.mockResolvedValue({ id_gdo: GDO_UTENTE, nome_gdo: 'CONAD CENTRALE' });

    const res = await leggi({ id_utente: 'u1', tipo_utente: 'ADMIN', id_gdo: GDO_SESSIONE });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: GDO_UTENTE, nome: 'CONAD CENTRALE' });
    // La GDO dell'anagrafica vale prima di quella della sessione, come per i permessi
    expect(modelli.gdoFindByPk).toHaveBeenCalledWith(GDO_UTENTE, expect.anything());
  });

  it("senza associazione in anagrafica usa la GDO della sessione", async () => {
    modelli.gdoFindByPk.mockResolvedValue({ id_gdo: GDO_SESSIONE, nome_gdo: 'COOP FI' });

    const res = await leggi({ id_utente: 'u1', tipo_utente: 'SUPERADMIN', id_gdo: GDO_SESSIONE });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: GDO_SESSIONE, nome: 'COOP FI' });
  });

  it("risponde null a un utente senza GDO, senza cercarla", async () => {
    const res = await leggi({ id_utente: 'u1', tipo_utente: 'SUPERADMIN' });

    expect(res.status).toBe(200);
    expect(res.text).toBe('null');
    expect(modelli.gdoFindByPk).not.toHaveBeenCalled();
  });

  it('risponde null se la GDO non esiste più o non ha un nome', async () => {
    modelli.gdoFindByPk.mockResolvedValueOnce(null).mockResolvedValueOnce({ id_gdo: GDO_SESSIONE, nome_gdo: '  ' });
    const sessione = { id_utente: 'u1', tipo_utente: 'ADMIN', id_gdo: GDO_SESSIONE };

    expect((await leggi(sessione)).text).toBe('null');
    expect((await leggi(sessione)).text).toBe('null');
  });
});
