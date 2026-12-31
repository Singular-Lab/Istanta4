import dayjs from 'dayjs';
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

/** La sessione finta del test: utente e permessi. */
type RichiestaDiProva = Request & { session?: { id_utente?: string; permessi?: string[] } };

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (req: RichiestaDiProva, res: Response, next: NextFunction) => (req.session?.id_utente ? next() : res.status(401).end()),
}));

// Permessi presi dalla sessione finta del test
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: (codice: string) => async (req: RichiestaDiProva, _res: Response, next: NextFunction) =>
    (req.session?.permessi ?? []).includes(codice) ? next() : next(Object.assign(new Error('Permesso negato'), { httpStatus: 403 })),
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../di', () => ({ TYPES: {}, container: { get: vi.fn() } }));

import type { IReferenzeService } from '../../interfaces/IReferenzeService';
import { ReferenzeController } from '../ReferenzeController';

// /api/get_filtered_referenze serve alle anteprime dei workspace: vuole la sessione e il permesso, e la data e
// la modalita' editor indicate dal browser non mostrano in anticipo le promo future (spec referenze-webpliant)

const oggi = dayjs().format('YYYY-MM-DD');
const futura = dayjs().add(30, 'day').format('YYYY-MM-DD');

function createApp(session?: Record<string, unknown>) {
  const referenzeService = { getFilteredReferenze: vi.fn().mockResolvedValue([]) };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { session });
    next();
  });
  new ReferenzeController(referenzeService as unknown as IReferenzeService).registerRoutes(app);
  app.use((err: { httpStatus?: number }, _req: Request, res: Response, _next: NextFunction) => { res.status(err.httpStatus ?? 500).end(); });
  return { app, referenzeService };
}

const LETTORE = { id_utente: 'u1', permessi: ['webpliant.visualizza'] };
const richiesta = { idWorkspace: 'w1', dataSelezionata: futura, item: { content: {} }, isEditor: true };

describe('POST /api/get_filtered_referenze', () => {
  it('401 senza sessione e 403 senza il permesso, senza consultare le referenze', async () => {
    for (const [sessione, stato] of [[undefined, 401], [{ id_utente: 'u1', permessi: ['promo.visualizza'] }, 403]] as const) {
      const { app, referenzeService } = createApp(sessione);

      const res = await request(app).post('/api/get_filtered_referenze').send(richiesta);

      expect([res.status, res.body]).toEqual([stato, {}]);
      expect(referenzeService.getFilteredReferenze).not.toHaveBeenCalled();
    }
  });

  it('un utente senza il permesso di configurare WebPliant non sceglie la data ne\' la modalita\' editor', async () => {
    const { app, referenzeService } = createApp(LETTORE);

    await request(app).post('/api/get_filtered_referenze').send(richiesta).expect(200);

    const [, data, , , , , isEditor] = referenzeService.getFilteredReferenze.mock.calls[0];
    expect(data).toBe(oggi);
    expect(isEditor).toBe(false);
  });

  it('chi configura WebPliant consulta alla data scelta e in modalita editor', async () => {
    const { app, referenzeService } = createApp({ id_utente: 'u1', permessi: ['webpliant.visualizza', 'webpliant.configura'] });

    await request(app).post('/api/get_filtered_referenze').send(richiesta).expect(200);

    const [, data, , , , , isEditor] = referenzeService.getFilteredReferenze.mock.calls[0];
    expect(data).toBe(futura);
    expect(isEditor).toBe(true);
  });

  it('senza l\'elemento della pagina risponde 400 e non consulta le referenze', async () => {
    const { app, referenzeService } = createApp(LETTORE);

    const res = await request(app).post('/api/get_filtered_referenze').send({ idWorkspace: 'w1', dataSelezionata: oggi });

    expect(res.status).toBe(400);
    expect(referenzeService.getFilteredReferenze).not.toHaveBeenCalled();
  });

  it('senza data usa quella di oggi', async () => {
    const { app, referenzeService } = createApp(LETTORE);

    await request(app).post('/api/get_filtered_referenze').send({ idWorkspace: 'w1', item: { content: {} } }).expect(200);

    expect(referenzeService.getFilteredReferenze.mock.calls[0][1]).toBe(oggi);
  });
});

describe('POST /api/ricercaReferenzePromo', () => {
  it('la ricerca della vecchia pagina pubblica non c\'e\' piu\'', async () => {
    const corpo = { query: 'pasta', idWorkspace: 'w1', idArea: 'a1', idCanale: 'c1' };

    expect((await request(createApp().app).post('/api/ricercaReferenzePromo').send(corpo)).status).toBe(404);
    expect((await request(createApp(LETTORE).app).post('/api/ricercaReferenzePromo').send(corpo)).status).toBe(404);
  });
});
