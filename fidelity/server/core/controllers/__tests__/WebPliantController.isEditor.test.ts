import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (req: any, res: any, next: any) => (req.session?.id_utente ? next() : res.status(401).end()),
}));

// Permessi presi dalla sessione finta del test
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: (codice: string) => async (req: any, _res: any, next: any) =>
    (req.session?.permessi ?? []).includes(codice) ? next() : next(Object.assign(new Error('Permesso negato'), { httpStatus: 403 })),
}));

// Installazione senza cliente, qualunque sia il CLIENT_ID dell'ambiente
vi.mock('../../services/configPerGdo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/configPerGdo')>()),
  idGdoCliente: async () => null,
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { jsonGlobale } from '../../middleware/jsonGrande';
import { WebPliantController } from '../WebPliantController';

function createApp(session?: Record<string, unknown>) {
  const webPliantService = { prendiWorkspaceDaID: vi.fn().mockResolvedValue({ idWorkspace: 'w1' }) };
  const app = express();
  app.use((req, _res, next) => {
    (req as any).session = session;
    next();
  });
  app.use(jsonGlobale);
  new WebPliantController(webPliantService as any, {} as any).registerRoutes(app);
  app.use((err: any, _req: any, res: any, _next: any) => { res.status(err.httpStatus ?? err.status ?? 500).end(); });
  return { app, webPliantService };
}

describe('modalita editor di un workspace WebPliant', () => {
  it('una richiesta anonima e\' rifiutata, senza leggere il workspace', async () => {
    const { app, webPliantService } = createApp();

    await request(app).get('/api/prendiWorkspaceDaID/w1').expect(401);
    await request(app).get('/api/prendiWorkspaceDaID/w1?isEditor=true').expect(401);

    expect(webPliantService.prendiWorkspaceDaID).not.toHaveBeenCalled();
  });

  it('un utente senza il permesso di configurare WebPliant ottiene la vista di oggi', async () => {
    const { app, webPliantService } = createApp({ id_utente: 'u1', permessi: ['webpliant.visualizza'] });

    await request(app).get('/api/prendiWorkspaceDaID/w1?isEditor=true').expect(200);

    expect(webPliantService.prendiWorkspaceDaID).toHaveBeenCalledWith('w1', false);
  });

  it('chi configura WebPliant legge il workspace com\'e\' salvato', async () => {
    const { app, webPliantService } = createApp({ id_utente: 'u1', permessi: ['webpliant.visualizza', 'webpliant.configura'] });

    await request(app).get('/api/prendiWorkspaceDaID/w1?isEditor=true').expect(200);

    expect(webPliantService.prendiWorkspaceDaID).toHaveBeenCalledWith('w1', true);
  });
});

describe('limite del body JSON', () => {
  // Il salvataggio dei workspace non riceve piu' immagini e video: vale il limite di tutte le route
  it.each([
    ['put', '/api/getDataValiditaPerCarosello'],
    ['post', '/api/salva_workspace_webpliant'],
  ] as const)('%s %s: un JSON oltre 10MB viene rifiutato', async (metodo, percorso) => {
    const { app } = createApp({ id_utente: 'u1', permessi: ['webpliant.visualizza', 'webpliant.configura'] });

    const res = await request(app)[metodo](percorso)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ media: 'x'.repeat(11 * 1024 * 1024) }));

    expect(res.status).toBe(413);
  });
});
