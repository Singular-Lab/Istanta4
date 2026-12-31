import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, expect, it, vi } from 'vitest';

const finti = vi.hoisted(() => ({ cliente: null as string | null }));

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

import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaKitRuntime, creaReferenza, creaTipoExport, creaWorkspace, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import type { IGdoService } from '../../interfaces/IGdoService';
import type { ITipoExportService } from '../../interfaces/ITipoExportService';
import { PromoRepository } from '../../repositories/PromoRepository';
import { AreaService } from '../../services/AreaService';
import { CanaleService } from '../../services/CanaleService';
import { WebPliantService } from '../../services/WebPliantService';
import { WebPliantController } from '../WebPliantController';

/*
 * Due GDO, ognuna con un kit web e il suo workspace. Con un cliente nell'installazione l'elenco dei
 * workspace mostra solo i suoi. Il servizio dei kit con i loro workspace non filtra: serve alle promozioni in corso.
 */
interface VoceMassiva { idKit: string; workspaceApplicabili: Array<{ idWorkspace: string }> }

describeConDatabase('WebPliantController: solo le voci del cliente', () => {
  usaDatabase();

  let tipoWeb: string;
  let nostro: KitDiProva;
  let altrui: KitDiProva;
  let workspaceNostro: string;
  let workspaceAltrui: string;

  const servizio = new WebPliantService(
    new PromoRepository(),
    new AreaService(),
    new CanaleService(),
    {} as IGdoService,
    { getTipoExportByCodice: async () => ({ id: tipoWeb }) } as unknown as ITipoExportService
  );

  const kitWeb = async () => {
    const kit = await creaKitRuntime();
    await sequelize.query('UPDATE runtime_kit SET tipi_di_export_in_kit = :tipi WHERE id = :id', {
      replacements: { id: kit.idRuntime, tipi: JSON.stringify([{ tipo_di_export_guid_id: tipoWeb, filtro: [] }]) },
    });
    await creaReferenza(kit, { codice: 'R1' });
    return kit;
  };

  beforeEach(async () => {
    await svuotaTabelle('gdo', 'aree', 'canali', 'formati', 'promo', 'runtime_kit', 'referenze', 'workspace_webpliant', 'tipi_export');
    finti.cliente = null;
    tipoWeb = await creaTipoExport('WEB');
    [nostro, altrui] = [await kitWeb(), await kitWeb()];
    workspaceNostro = await creaWorkspace(nostro);
    workspaceAltrui = await creaWorkspace(altrui);
  });

  const app = (locals: Record<string, unknown> = {}) => {
    const server = express();
    server.use((_req, res, next) => {
      Object.assign(res.locals, locals);
      next();
    });
    new WebPliantController(servizio, {} as IGdoService).registerRoutes(server);
    return request(server);
  };
  const workspace = async (locals?: Record<string, unknown>) => {
    const res = await app(locals).get('/api/allWorkspace').expect(200);
    return (res.body as Array<{ idWorkspace: string }>).map(voce => voce.idWorkspace).sort();
  };
  const kitDi = (voci: VoceMassiva[]) => voci.map(voce => voce.idKit).sort();
  const tuttiIKit = () => [nostro.idRuntime, altrui.idRuntime].sort();
  const tuttiIWorkspace = () => [workspaceNostro, workspaceAltrui].sort();

  it('con un cliente si vedono solo i suoi workspace', async () => {
    finti.cliente = nostro.idGdo;
    expect(await workspace()).toEqual([workspaceNostro]);
  });

  it('senza cliente si vede tutto', async () => {
    expect(await workspace()).toEqual(tuttiIWorkspace());
  });

  it('una chiamata di servizio riceve tutto anche con un cliente', async () => {
    finti.cliente = nostro.idGdo;
    expect(await workspace({ authVia: 'internal' })).toEqual(tuttiIWorkspace());
  });

  it('il servizio, letto anche dalle promozioni in corso, non filtra', async () => {
    finti.cliente = nostro.idGdo;
    expect(kitDi(await servizio.getDatoMassivoPerWebPliant())).toEqual(tuttiIKit());
  });
});
