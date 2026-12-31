import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (req: any, res: any, next: any) => (req.session?.id_utente ? next() : res.status(401).end()),
}));
// Permessi presi dalla sessione finta del test: ne basta uno di quelli chiesti
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: (codici: string | string[]) => (req: any, res: any, next: any) =>
    [codici].flat().some(codice => (req.session?.permessi ?? []).includes(codice)) ? next() : res.status(403).end(),
}));
vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../../ws-server', () => ({
  emitToClients: () => undefined,
}));

import { ConfigController } from '../ConfigController';

const configCompleta = {
  webpliant: { css_text: '', stili: [], data_fields_refs: [{ nome: 'prezzo' }] },
  color: '#03045e',
  dashboard: { widgets: ['vendite'] },
  dashboardsByRole: { GDO: {} },
  maintenanceAlert: { attivo: true },
  regoleMenabo: { regole: [] },
  funzionalita: { momenti: true, menabo: false },
};

function createApp(session?: Record<string, unknown>) {
  const configService = {
    get_config: vi.fn().mockResolvedValue(configCompleta),
    getStiliToText: vi.fn().mockResolvedValue('.box {}'),
    getConfigWebPliantFromVolantino: vi.fn().mockResolvedValue(configCompleta.webpliant),
  };
  const app = express();
  app.use((req, _res, next) => {
    (req as any).session = session;
    next();
  });
  new ConfigController(configService as any).registerRoutes(app);
  return { app, configService };
}

describe('GET /api/get_config', () => {
  it('senza sessione risponde 401 e non legge la configurazione', async () => {
    const { app, configService } = createApp();

    const res = await request(app).get('/api/get_config').expect(401);

    expect(res.body).toEqual({});
    expect(configService.get_config).not.toHaveBeenCalled();
  });

  it('senza un permesso delle pagine che la usano risponde 403', async () => {
    const { app, configService } = createApp({ id_utente: 'u1', permessi: ['promo.visualizza'] });

    await request(app).get('/api/get_config').expect(403);

    expect(configService.get_config).not.toHaveBeenCalled();
  });

  // Le anteprime dei workspace e il lettore di codici a barre
  it.each(['webpliant.visualizza', 'strumenti.visualizza'])('con %s restituisce la configurazione', async (permesso) => {
    const { app } = createApp({ id_utente: 'u1', permessi: [permesso] });

    const res = await request(app).get('/api/get_config').expect(200);

    expect(res.body).toEqual(configCompleta);
  });
});

describe('API pubbliche della configurazione del vecchio WebPliant', () => {
  it.each(['/api/getStiliToText', '/api/getConfigWebPliantFromVolantino?id=w1', '/api/getColorGDO?idGDO=g1'])('%s non c\'e\' piu\'', async (percorso) => {
    expect((await request(createApp().app).get(percorso)).status).toBe(404);
    expect((await request(createApp({ id_utente: 'u1', permessi: ['webpliant.visualizza'] }).app).get(percorso)).status).toBe(404);
  });
});
