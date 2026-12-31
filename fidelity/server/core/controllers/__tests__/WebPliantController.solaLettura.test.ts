import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** La sessione finta del test: utente e permessi. */
type RichiestaDiProva = Request & { session?: { id_utente?: string; permessi?: string[] } };

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (req: RichiestaDiProva, res: Response, next: NextFunction) => (req.session?.id_utente ? next() : res.status(401).end()),
}));
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: (codice: string) => (req: RichiestaDiProva, res: Response, next: NextFunction) =>
    (req.session?.permessi ?? []).includes(codice) ? next() : res.status(403).end(),
}));
// Installazione senza cliente, qualunque sia il CLIENT_ID dell'ambiente
vi.mock('../../services/configPerGdo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/configPerGdo')>()),
  idGdoCliente: async () => null,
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
import { WorkspaceWebpliant } from '../../models/workspace_webpliant';
import { WebPliantController } from '../WebPliantController';

/*
 * Il vecchio editor e' dismesso: i workspace si consultano, ma non si creano, clonano, salvano o eliminano
 * piu', nemmeno con il permesso, da un editor rimasto aperto o con una chiamata di servizio.
 */

const WORKSPACE = 'cccccccc-0000-4000-8000-000000000003';
const RIFIUTO = 'I workspace WebPliant sono in sola lettura: le offerte online si gestiscono dal sito web.';

const servizio = { getAllWorkspaceWebPliant: vi.fn(), prendiWorkspaceDaID: vi.fn() };

const app = (session?: Record<string, unknown>, locals: Record<string, unknown> = {}) => {
  const server = express();
  server.use((req, res, next) => {
    Object.assign(req, { session });
    Object.assign(res.locals, locals);
    next();
  });
  server.use(express.json());
  new WebPliantController(servizio as unknown as IWebPliantService, {} as IGdoService).registerRoutes(server);
  return request(server);
};
const con = (...permessi: string[]) => ({ id_utente: 'u1', permessi });

const SCRITTURE = [
  ['creazione', 'webpliant.crea_workspace', (a: ReturnType<typeof app>) =>
    a.put('/api/aggiungiWorkspaceWebPliant').send({ nomeWorkspace: 'Offerte' })],
  ['clonazione', 'webpliant.crea_workspace', (a: ReturnType<typeof app>) =>
    a.put('/api/aggiungiWorkspaceWebPliant').send({ nomeWorkspace: 'Copia', idWorkspaceOrigine: WORKSPACE })],
  ['salvataggio', 'webpliant.configura', (a: ReturnType<typeof app>) =>
    a.post('/api/salva_workspace_webpliant').send({
      idWorkspace: WORKSPACE, nomeWorkspace: 'Offerte',
      webpliant: [{ struttura: [{ id: 's1', type: 'image', content: { src: 'data:image/png;base64,iVBORw0KGgo=' } }] }],
    })],
  ['eliminazione', 'webpliant.elimina_workspace', (a: ReturnType<typeof app>) =>
    a.delete(`/api/eliminaWorkspaceWebPliant?id=${WORKSPACE}`)],
] as const;

/** Ogni modo di scrivere un workspace nel database. */
const scritture = () => (['create', 'bulkCreate', 'update', 'destroy', 'upsert'] as const)
  .map(metodo => vi.spyOn(WorkspaceWebpliant, metodo as 'create').mockResolvedValue(undefined as never));

beforeEach(() => {
  Object.values(servizio).forEach(metodo => metodo.mockReset());
  vi.mocked(inviaFormDataAOlimpo).mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('scritture dei workspace WebPliant', () => {
  it.each(SCRITTURE)('%s: rifiutata con un messaggio anche con il permesso, senza toccare niente', async (_nome, permesso, chiama) => {
    const nelDatabase = scritture();

    const res = await chiama(app(con(permesso)));

    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain(RIFIUTO);
    for (const scrittura of nelDatabase) expect(scrittura).not.toHaveBeenCalled();
    expect(inviaFormDataAOlimpo).not.toHaveBeenCalled();
  });

  it.each(SCRITTURE)('%s: rifiutata anche a una chiamata di servizio', async (_nome, permesso, chiama) => {
    expect((await chiama(app(con(permesso), { authVia: 'bearer' }))).status).toBe(422);
  });

  it.each(SCRITTURE)('%s: 401 senza sessione, 403 senza il permesso', async (_nome, _permesso, chiama) => {
    expect((await chiama(app())).status).toBe(401);
    expect((await chiama(app(con('webpliant.visualizza')))).status).toBe(403);
  });
});

describe('letture dei workspace WebPliant', () => {
  beforeEach(() => {
    servizio.getAllWorkspaceWebPliant.mockResolvedValue([{ idWorkspace: WORKSPACE, idGDO: 'g1' }]);
    servizio.prendiWorkspaceDaID.mockResolvedValue({ idWorkspace: WORKSPACE });
  });

  it('con il permesso elenco e anteprima restano', async () => {
    const lettore = con('webpliant.visualizza');

    expect((await app(lettore).get('/api/allWorkspace')).body).toEqual([{ idWorkspace: WORKSPACE, idGDO: 'g1' }]);
    expect((await app(lettore).get(`/api/prendiWorkspaceDaID/${WORKSPACE}?isEditor=false`)).body).toEqual({ idWorkspace: WORKSPACE });
  });

  it.each(['/api/allWorkspace', `/api/prendiWorkspaceDaID/${WORKSPACE}`])('%s: 401 senza sessione, 403 senza il permesso, nessun dato', async (percorso) => {
    const [anonima, senzaPermesso] = [await app().get(percorso), await app(con('promo.visualizza')).get(percorso)];

    expect([anonima.status, senzaPermesso.status]).toEqual([401, 403]);
    expect([anonima.body, senzaPermesso.body]).toEqual([{}, {}]);
    expect(servizio.getAllWorkspaceWebPliant).not.toHaveBeenCalled();
    expect(servizio.prendiWorkspaceDaID).not.toHaveBeenCalled();
  });

  it.each([
    ['get', `/api/getReferenzeWebPliant?id=${WORKSPACE}`],
    ['put', '/api/datoMassivoPerWebPliant'],
  ] as const)('le API delle vecchie pagine pubbliche non ci sono piu\': %s %s', async (metodo, percorso) => {
    const tutto = con('webpliant.visualizza', 'webpliant.configura');

    expect((await app(tutto)[metodo](percorso)).status).toBe(404);
  });
});
