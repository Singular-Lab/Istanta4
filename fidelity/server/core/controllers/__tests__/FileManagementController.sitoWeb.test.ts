import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TIPO_ATTIVITA } from '../../../../lib/enums';
import { BadRequestError } from '../../../../lib/errors';
import type { EdizioneDelKit, IEdizioneWebService } from '../../interfaces/IEdizioneWebService';
import type { IFileManagementService } from '../../interfaces/IFileManagementService';

// Dopo una riesportazione il sito web delle offerte ha dati vecchi: una notifica lo dice, ma Istanta riceve
// la risposta di sempre, senza aspettare, e con il sito non configurato non si legge niente in piu'

const finti = vi.hoisted(() => ({
  idGdo: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as string | null,
  sitoConfigurato: vi.fn(async () => true),
  kitMascheraPerId: vi.fn(async (): Promise<unknown> => null),
  getService: vi.fn(),
  emitToClients: vi.fn(),
  creaAttivita: vi.fn(async () => undefined),
  query: vi.fn(async (): Promise<unknown[]> => []),
  logError: vi.fn(),
}));

vi.mock('../../config/multerConfig', () => {
  const passa = () => (_req: Request, _res: Response, next: NextFunction) => next();
  const upload = { single: passa, array: passa };
  return { uploadMaterialiPubblicazioni: upload, uploadOlimpoImages: upload, uploadTracciati: upload, uploadTracciatiArchivio: upload, uploadZipMemory: upload };
});
vi.mock('../../middleware/authMiddleware', () => {
  const passa = (_req: Request, _res: Response, next: NextFunction) => next();
  return { authMiddleware: passa, integrationAuthMiddleware: passa };
});
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: finti.logError, debug: vi.fn() } }));
vi.mock('../../../ws-server', () => ({ emitToClients: finti.emitToClients }));
vi.mock('../../di/container', () => ({ getService: finti.getService }));
vi.mock('../../db/SequelizeConnector', async (importOriginal) => {
  const originale = await importOriginal<typeof import('../../db/SequelizeConnector')>();
  originale.sequelize.query = finti.query as unknown as typeof originale.sequelize.query;
  return originale;
});
vi.mock('../../services/configPerGdo', async (importOriginal) => ({
  ...(await importOriginal<object>()), idGdoCliente: async () => finti.idGdo,
}));
vi.mock('../../services/sitoWeb/interruttore', () => ({ sitoConfigurato: finti.sitoConfigurato }));
vi.mock('../../services/kitMaschera', async (importOriginal) => ({
  ...(await importOriginal<object>()), kitMascheraPerId: finti.kitMascheraPerId,
}));
vi.mock('../../utils/kitAttivita', async (importOriginal) => ({
  ...(await importOriginal<object>()), kitLeggibiliDelleAttivita: async () => [{ nome: 'Volantino, Insegna Prova', promo: 'Promo Prova' }],
}));

import { RuntimeKit } from '../../models/runtime_kit';
import { ServerUtils } from '../../utils/ServerUtils';
import { FileManagementController } from '../FileManagementController';

const GDO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ALTRA_GDO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const KIT = '11111111-1111-4111-8111-111111111111';
const FIGLIO = '22222222-2222-4222-8222-222222222222';
const MASCHERA = '33333333-3333-4333-8333-333333333333';

const superato: EdizioneDelKit = {
  idGdo: GDO, impronta: 'adesso', nonAmmesso: null, edizione: { versione: 1, impronta: 'prima', creataIl: '2027-03-01T09:00:00.000Z' },
};

const edizioniDeiKit = vi.fn<IEdizioneWebService['edizioniDeiKit']>();

function creaApp(esito: () => Promise<unknown> = async () => undefined) {
  const servizio = { invioMaterialeAdFP: vi.fn(esito) } as unknown as IFileManagementService;
  const app = express();
  app.use(express.json());
  new FileManagementController(servizio).registerRoutes(app);
  return app;
}

const riesporta = (app: express.Express, guidKitRuntime: unknown = KIT) =>
  request(app).post('/api/invioMaterialeAdFP').send({ guidKitRuntime, tipoExport: 'tipo-1', nomeFile: 'prova.pdf', meta: '{}' });

/** Quello che parte dopo la risposta, quando il test si aspetta che non succeda niente. */
const lasciaFinire = () => new Promise(resolve => { setTimeout(resolve, 20); });

beforeEach(() => {
  vi.clearAllMocks();
  finti.idGdo = GDO;
  finti.sitoConfigurato.mockResolvedValue(true);
  finti.kitMascheraPerId.mockResolvedValue(null);
  finti.query.mockResolvedValue([]);
  finti.getService.mockReturnValue({ edizioniDeiKit });
  edizioniDeiKit.mockResolvedValue(new Map([[KIT, superato]]));
  vi.spyOn(ServerUtils, 'CREA_ATTIVITA').mockImplementation(finti.creaAttivita as unknown as typeof ServerUtils.CREA_ATTIVITA);
  vi.spyOn(RuntimeKit, 'findByPk').mockResolvedValue({ titolo: 'VOLANTINO_PROVA' } as never);
});

describe('POST /api/invioMaterialeAdFP: la risposta a Istanta', () => {
  it.each([
    ['sito non configurato', () => finti.sitoConfigurato.mockResolvedValue(false)],
    ['dati nuovi sul sito', () => undefined],
    ['interruttore guasto', () => finti.sitoConfigurato.mockRejectedValue(new Error('database giu'))],
    ['edizioni guaste', () => edizioniDeiKit.mockRejectedValue(new Error('sito guasto'))],
    ['edizioni che non rispondono', () => edizioniDeiKit.mockReturnValue(new Promise(() => undefined))],
  ])('%s: stesso stato e stesso corpo di sempre', async (_nome, prepara) => {
    prepara();

    const semplice = await riesporta(creaApp());
    const conRisposta = await riesporta(creaApp(async () => ({ rispostaServizio: { ok: 1 } })));

    expect([semplice.status, semplice.body]).toEqual([200, { success: true }]);
    expect([conRisposta.status, conRisposta.body]).toEqual([200, { success: true, rispostaServizio: { ok: 1 } }]);
  });

  it('un errore del sito resta nel log', async () => {
    edizioniDeiKit.mockRejectedValue(new Error('sito guasto'));

    await riesporta(creaApp());

    await vi.waitFor(() => expect(finti.logError).toHaveBeenCalledWith(expect.stringContaining('Sito web'), expect.objectContaining({ message: 'sito guasto' })));
    expect(finti.creaAttivita).not.toHaveBeenCalled();
  });

  it('un materiale rifiutato non avvisa di niente', async () => {
    const risposta = await riesporta(creaApp(async () => { throw new BadRequestError({ message: 'File del materiale mancante' }); }));
    await lasciaFinire();

    expect(risposta.status).toBe(400);
    expect(finti.sitoConfigurato).not.toHaveBeenCalled();
  });
});

describe('POST /api/invioMaterialeAdFP: la notifica dei dati nuovi', () => {
  it('una notifica con il nome del kit, e l\'avviso alle pagine aperte della GDO', async () => {
    await riesporta(creaApp());

    await vi.waitFor(() => expect(finti.creaAttivita).toHaveBeenCalledOnce());
    expect(finti.creaAttivita).toHaveBeenCalledWith(null, TIPO_ATTIVITA.RICHIESTA_WEBPLIANT, 'PUBBLICAZIONE', {
      idKit: KIT, nome: 'Promo Prova, Volantino, Insegna Prova',
    });
    expect(finti.emitToClients).toHaveBeenCalledExactlyOnceWith(
      'dati:cambiato', { risorsa: 'edizioni-web', azione: 'modificato', id: KIT, origine: null }, `gdo:${GDO}`);
  });

  it('kit maschera: si guardano i figli e la notifica e\' una sola', async () => {
    finti.kitMascheraPerId.mockResolvedValue({ titolo: 'MASCHERA_PROVA', figli: [{ guidIdRuntime: KIT }, { guidIdRuntime: FIGLIO }] });
    edizioniDeiKit.mockResolvedValue(new Map([[KIT, superato], [FIGLIO, superato]]));

    await riesporta(creaApp(), MASCHERA);

    await vi.waitFor(() => expect(finti.creaAttivita).toHaveBeenCalled());
    await lasciaFinire();
    expect(edizioniDeiKit).toHaveBeenCalledExactlyOnceWith([KIT, FIGLIO]);
    expect(finti.creaAttivita).toHaveBeenCalledExactlyOnceWith(null, TIPO_ATTIVITA.RICHIESTA_WEBPLIANT, 'PUBBLICAZIONE', expect.objectContaining({ idKit: MASCHERA }));
  });

  it('gia\' avvisato e non ancora letto: niente seconda notifica, ma le pagine aperte rileggono', async () => {
    finti.query.mockResolvedValue([{}]);

    await riesporta(creaApp());

    await vi.waitFor(() => expect(finti.emitToClients).toHaveBeenCalledOnce());
    await lasciaFinire();
    expect(finti.creaAttivita).not.toHaveBeenCalled();
  });

  it.each<[string, EdizioneDelKit | null]>([
    ['mai andato sul sito', { ...superato, edizione: null }],
    ['con gli stessi dati del sito', { ...superato, impronta: 'prima' }],
    ['di un\'altra GDO', { ...superato, idGdo: ALTRA_GDO }],
    ['che il sito non conosce', null],
  ])('kit %s: nessun avviso', async (_nome, edizione) => {
    edizioniDeiKit.mockResolvedValue(new Map(edizione ? [[KIT, edizione]] : []));

    await riesporta(creaApp());
    await vi.waitFor(() => expect(edizioniDeiKit).toHaveBeenCalledOnce());
    await lasciaFinire();

    expect(finti.emitToClients).not.toHaveBeenCalled();
    expect(finti.creaAttivita).not.toHaveBeenCalled();
  });

  it('sito non configurato: si guarda solo l\'interruttore', async () => {
    finti.sitoConfigurato.mockResolvedValue(false);

    await riesporta(creaApp());
    await vi.waitFor(() => expect(finti.sitoConfigurato).toHaveBeenCalledOnce());
    await lasciaFinire();

    for (const lettura of [finti.kitMascheraPerId, finti.getService, finti.query, RuntimeKit.findByPk]) expect(lettura).not.toHaveBeenCalled();
  });

  it('senza una GDO del cliente non si guarda nemmeno l\'interruttore', async () => {
    finti.idGdo = null;

    await riesporta(creaApp());
    await lasciaFinire();

    expect(finti.sitoConfigurato).not.toHaveBeenCalled();
  });
});
