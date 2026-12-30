import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const finti = vi.hoisted(() => ({ cliente: null as string | null, avvio: null as string | null }));

vi.mock('../../services/configPerGdo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/configPerGdo')>()),
  idGdoCliente: async () => finti.cliente,
}));
vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../http/olimpo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../http/olimpo')>()),
  inviaFormDataAOlimpo: vi.fn(),
}));

import { inviaFormDataAOlimpo } from '../../http/olimpo';
import type { IGdoService } from '../../interfaces/IGdoService';
import type { IWebPliantService } from '../../interfaces/IWebPliantService';
import { GDO } from '../../models/gdo';
import { SitoWebGdo } from '../../models/sito_web_gdo';
import { WorkspaceWebpliant } from '../../models/workspace_webpliant';
import { ServerUtils } from '../../utils/ServerUtils';
import { WebPliantController } from '../WebPliantController';

/*
 * Con il sito web delle offerte in linea il vecchio editor si ferma: i workspace si leggono, ma non si
 * creano, clonano, salvano o eliminano piu'. Prima della data di avvio, e senza cliente, tutto come prima.
 */

const CLIENTE = 'aaaaaaaa-0000-4000-8000-000000000001';
const ALTRA = 'bbbbbbbb-0000-4000-8000-000000000002';
const WORKSPACE = 'cccccccc-0000-4000-8000-000000000003';
const RIFIUTO = 'Il nuovo sito delle offerte è in linea: i workspace WebPliant sono in sola lettura.';

const servizio = {
  aggiungiWorkspaceWebPliant: vi.fn(),
  creaWebPliantWorkspace: vi.fn(),
  eliminaWorkspaceWebPliant: vi.fn(),
  getAllWorkspaceWebPliant: vi.fn(),
  prendiWorkspaceDaID: vi.fn(),
  getReferenzeWebPliant: vi.fn(),
};

const app = (locals: Record<string, unknown> = {}) => {
  const server = express();
  server.use((req, res, next) => {
    Object.assign(req, { session: { id_utente: 'u1', tipo_utente: 'SUPERADMIN' } });
    Object.assign(res.locals, locals);
    next();
  });
  server.use(express.json());
  new WebPliantController(servizio as unknown as IWebPliantService, {} as IGdoService).registerRoutes(server);
  return request(server);
};

const SCRITTURE = [
  ['creazione', 'aggiungiWorkspaceWebPliant', (locals?: Record<string, unknown>) =>
    app(locals).put('/api/aggiungiWorkspaceWebPliant').send({ nomeWorkspace: 'Offerte' })],
  ['clonazione', 'aggiungiWorkspaceWebPliant', (locals?: Record<string, unknown>) =>
    app(locals).put('/api/aggiungiWorkspaceWebPliant').send({ nomeWorkspace: 'Copia', idWorkspaceOrigine: WORKSPACE })],
  ['salvataggio', 'creaWebPliantWorkspace', (locals?: Record<string, unknown>) =>
    app(locals).post('/api/salva_workspace_webpliant').send({
      idWorkspace: WORKSPACE, nomeWorkspace: 'Offerte',
      webpliant: [{ struttura: [{ id: 's1', type: 'image', content: { src: 'data:image/png;base64,iVBORw0KGgo=' } }] }],
    })],
  ['eliminazione', 'eliminaWorkspaceWebPliant', (locals?: Record<string, unknown>) =>
    app(locals).delete(`/api/eliminaWorkspaceWebPliant?id=${WORKSPACE}`)],
] as const;

/** La GDO dei workspace salvati nel database. */
const workspaceDella = (idGdo: string) => vi.spyOn(WorkspaceWebpliant, 'findAll').mockResolvedValue([{ id_gdo: idGdo }] as never);

beforeEach(() => {
  finti.cliente = CLIENTE;
  finti.avvio = '2020-01-01';
  Object.values(servizio).forEach(metodo => metodo.mockReset().mockResolvedValue(true));
  vi.mocked(inviaFormDataAOlimpo).mockReset().mockResolvedValue({ status: 200, data: { esito: true, record: { guidId: 'foto-1' } } } as never);
  vi.spyOn(SitoWebGdo, 'findByPk').mockImplementation(async () => ({ data_avvio: finti.avvio }) as never);
  vi.spyOn(GDO, 'findAll').mockResolvedValue([{ id_gdo: ALTRA }] as never);
  vi.spyOn(ServerUtils, 'CREA_ATTIVITA').mockResolvedValue(undefined as never);
  vi.spyOn(ServerUtils, 'getPassportFromOlympo').mockResolvedValue('chiave-pubblica');
  workspaceDella(CLIENTE);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('scritture dei workspace con il sito in linea', () => {
  it.each(SCRITTURE)('%s: rifiutata con un messaggio, senza toccare niente', async (_nome, metodo, chiama) => {
    const res = await chiama();

    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain(RIFIUTO);
    expect(servizio[metodo]).not.toHaveBeenCalled();
    expect(inviaFormDataAOlimpo).not.toHaveBeenCalled();
  });

  it.each(SCRITTURE)('%s: una chiamata di servizio passa come prima', async (_nome, metodo, chiama) => {
    expect((await chiama({ authVia: 'bearer' })).status).toBe(200);
    expect(servizio[metodo]).toHaveBeenCalledOnce();
  });

  it('le letture restano, anche quelle della pagina pubblica', async () => {
    servizio.getAllWorkspaceWebPliant.mockResolvedValue([{ idWorkspace: WORKSPACE, idGDO: CLIENTE }]);
    servizio.prendiWorkspaceDaID.mockResolvedValue({ idWorkspace: WORKSPACE });
    servizio.getReferenzeWebPliant.mockResolvedValue([{ id: 'kit-1' }]);

    expect((await app().get('/api/allWorkspace')).body).toEqual([{ idWorkspace: WORKSPACE, idGDO: CLIENTE }]);
    expect((await app().get(`/api/prendiWorkspaceDaID/${WORKSPACE}`)).body).toEqual({ idWorkspace: WORKSPACE });
    expect((await app().get(`/api/getReferenzeWebPliant?id=${WORKSPACE}`)).body).toEqual([{ id: 'kit-1' }]);
  });
});

describe('scritture dei workspace senza il sito in linea', () => {
  it.each(SCRITTURE)('%s: permessa con il sito spento e con una data di avvio futura', async (_nome, metodo, chiama) => {
    finti.avvio = null;
    expect((await chiama()).status).toBe(200);
    finti.avvio = '2999-01-01';
    expect((await chiama()).status).toBe(200);
    expect(servizio[metodo]).toHaveBeenCalledTimes(2);
  });

  it.each(SCRITTURE)('%s: senza cliente non si legge niente in piu\'', async (_nome, metodo, chiama) => {
    finti.cliente = null;
    expect((await chiama()).status).toBe(200);
    expect(servizio[metodo]).toHaveBeenCalledOnce();
    expect(WorkspaceWebpliant.findAll).not.toHaveBeenCalled();
    expect(SitoWebGdo.findByPk).not.toHaveBeenCalled();
  });
});

describe('GDO dei workspace che si scrivono', () => {
  beforeEach(() => {
    finti.avvio = null;
  });

  it('con un cliente il workspace nasce e si salva nella sua GDO', async () => {
    await SCRITTURE[0][2]();
    await SCRITTURE[2][2]();

    expect(servizio.aggiungiWorkspaceWebPliant.mock.calls[0][0]).toMatchObject({ idGDO: CLIENTE });
    expect(servizio.creaWebPliantWorkspace.mock.calls[0][0]).toMatchObject({ idGDO: CLIENTE });
  });

  it('senza cliente resta il ripiego sulla prima GDO', async () => {
    finti.cliente = null;
    await SCRITTURE[0][2]();
    expect(servizio.aggiungiWorkspaceWebPliant.mock.calls[0][0]).toMatchObject({ idGDO: ALTRA });
  });

  it.each(SCRITTURE.slice(1))('%s di un workspace di un\'altra GDO: 404', async (_nome, metodo, chiama) => {
    workspaceDella(ALTRA);
    const res = await chiama();
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).toContain('Workspace non trovato');
    expect(servizio[metodo]).not.toHaveBeenCalled();
    expect(inviaFormDataAOlimpo).not.toHaveBeenCalled();
  });

  it('la creazione per un\'altra GDO: 404', async () => {
    const res = await app().put('/api/aggiungiWorkspaceWebPliant').send({ nomeWorkspace: 'Offerte', idGDO: ALTRA });
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).toContain('GDO non trovata.');
    expect(servizio.aggiungiWorkspaceWebPliant).not.toHaveBeenCalled();
  });
});
