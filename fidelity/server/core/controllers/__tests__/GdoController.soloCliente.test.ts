import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const finti = vi.hoisted(() => ({ clientId: 'negozi-rossi', gdoNelDatabase: [] as Array<{ id_gdo: string; nome_gdo: string }> }));

vi.mock('../../config', async (importOriginal) => {
  const originale = await importOriginal<typeof import('../../config')>();
  return { ...originale, default: { ...originale.default, get CLIENT_ID() { return finti.clientId; } } };
});
vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { TIPO_UTENTI } from '../../../../lib/enums';
import type { IAreaService } from '../../interfaces/IAreaService';
import type { ICanaleService } from '../../interfaces/ICanaleService';
import type { IGdoService } from '../../interfaces/IGdoService';
import type { IServiceFacade } from '../../interfaces/IServiceFacade';
import { Config } from '../../models/config';
import { GDO } from '../../models/gdo';
import { dimenticaGdoCliente } from '../../services/configPerGdo';
import { AreaController } from '../AreaController';
import { CanaleController } from '../CanaleController';
import { GdoController } from '../GdoController';

// Gli elenchi di GDO, aree e canali di un'installazione con un cliente contengono solo i suoi, per tutti i ruoli

const CLIENTE = { id: 'aaaaaaaa-0000-4000-8000-000000000001', nome: 'Negozi Rossi' };
const ALTRA = { id: 'bbbbbbbb-0000-4000-8000-000000000002', nome: 'Negozi Verdi' };

const voci = [{ id: 'a1', id_gdo: ALTRA.id }, { id: 'a2', id_gdo: CLIENTE.id }];

const leggi = async (percorso: string, locals: Record<string, unknown> = {}) => {
  const app = express();
  app.use((req, res, next) => {
    Object.assign(req, { session: { id_utente: 'u1', tipo_utente: TIPO_UTENTI.SUPERADMIN } });
    Object.assign(res.locals, locals);
    next();
  });
  const servizio = { getAllGDO: async () => [ALTRA, CLIENTE] };
  const anagrafica = { getAllAreeCanaliECombinazioni: async (ambito: unknown) => ({ ambito }) };
  new GdoController(servizio as unknown as IGdoService, anagrafica as unknown as IServiceFacade).registerRoutes(app);
  new AreaController({ getAllAreas: async () => voci } as unknown as IAreaService, {} as IGdoService).registerRoutes(app);
  new CanaleController({ getAllCanali: async () => voci } as unknown as ICanaleService).registerRoutes(app);
  const res = await request(app).get(percorso);
  expect(res.status).toBe(200);
  return res.body;
};
const elenco = (locals?: Record<string, unknown>) => leggi('/api/get_all_gdo', locals);

beforeEach(() => {
  dimenticaGdoCliente();
  finti.clientId = 'negozi-rossi';
  finti.gdoNelDatabase = [{ id_gdo: CLIENTE.id, nome_gdo: CLIENTE.nome }];
  vi.spyOn(GDO, 'findAll').mockImplementation(async () => finti.gdoNelDatabase as never);
  vi.spyOn(Config, 'findOne').mockResolvedValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  dimenticaGdoCliente();
});

describe('GET /api/get_all_gdo', () => {
  it("con un cliente anche il Superadmin vede solo la GDO del cliente", async () => {
    expect(await elenco()).toEqual([CLIENTE]);
  });

  it.each(['', 'default'])('con CLIENT_ID "%s" le vede tutte', async (clientId) => {
    finti.clientId = clientId;
    expect(await elenco()).toEqual([ALTRA, CLIENTE]);
  });

  it('con un cliente dichiarato ma senza la sua GDO nel database le vede tutte', async () => {
    finti.gdoNelDatabase = [];
    expect(await elenco()).toEqual([ALTRA, CLIENTE]);
  });

  it.each(['bearer', 'internal'])('una chiamata di servizio (%s) riceve ancora tutte le GDO', async (authVia) => {
    expect(await elenco({ authVia })).toEqual([ALTRA, CLIENTE]);
  });
});

describe.each(['/api/all_aree', '/api/all_canali'])('GET %s', (percorso) => {
  it('con un cliente solo le sue voci; senza, e per una chiamata di servizio, tutte', async () => {
    expect(await leggi(percorso)).toEqual([voci[1]]);
    expect(await leggi(percorso, { authVia: 'bearer' })).toEqual(voci);
    finti.clientId = '';
    expect(await leggi(percorso)).toEqual(voci);
  });
});

describe('GET /api/get_all_aree_canali_combinazioni', () => {
  const percorso = `/api/get_all_aree_canali_combinazioni?idGdo=${ALTRA.id}`;

  it('con un cliente vale la sua GDO, qualunque sia quella chiesta; senza, quella chiesta', async () => {
    expect(await leggi(percorso)).toEqual({ ambito: { idGdo: CLIENTE.id } });
    finti.clientId = '';
    expect(await leggi(percorso)).toEqual({ ambito: { idGdo: ALTRA.id } });
  });
});
