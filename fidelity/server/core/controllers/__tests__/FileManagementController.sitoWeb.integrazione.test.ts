import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, expect, it, vi } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaKitRuntime, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { TIPO_ATTIVITA } from '../../../../lib/enums';
import type { EdizioneDelKit } from '../../interfaces/IEdizioneWebService';
import type { IFileManagementService } from '../../interfaces/IFileManagementService';

// La notifica dei dati nuovi su PostgreSQL: una riga in attivita con il nome del kit, che non si ripete a
// ogni esportazione finche' nessuno l'ha letta e torna dopo un aggiornamento del sito

const finti = vi.hoisted(() => ({ idGdo: '', edizioniDeiKit: vi.fn(), emitToClients: vi.fn() }));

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
vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../../ws-server', () => ({ emitToClients: finti.emitToClients }));
vi.mock('../../di/container', () => ({ getService: () => ({ edizioniDeiKit: finti.edizioniDeiKit }) }));
vi.mock('../../services/configPerGdo', async (importOriginal) => ({
  ...(await importOriginal<object>()), idGdoCliente: async () => finti.idGdo,
}));

import { log } from '../../logger';
import { sequelize } from '../../db/SequelizeConnector';
import { Attivita, KitMaschera, KitMascheraFigli, SitoWebGdo } from '../../models';
import { AttivitaUtente } from '../../models/attivita_utente';
import { FileManagementController } from '../FileManagementController';

const ORA = 3_600_000;

describeConDatabase('notifica dei dati nuovi dopo una riesportazione', () => {
  usaDatabase();

  let kit: KitDiProva;

  const edizione = (creataIl: Date): EdizioneDelKit => ({
    idGdo: kit.idGdo, impronta: 'adesso', nonAmmesso: null, edizione: { versione: 1, impronta: 'prima', creataIl: creataIl.toISOString() },
  });

  /** Una riesportazione, fino all'avviso alle pagine aperte e a quello che ne segue. */
  async function riesporta(guidKitRuntime = kit.idRuntime) {
    finti.emitToClients.mockClear();
    const app = express();
    app.use(express.json());
    new FileManagementController({ invioMaterialeAdFP: async () => undefined } as unknown as IFileManagementService).registerRoutes(app);
    await request(app).post('/api/invioMaterialeAdFP').send({ guidKitRuntime, tipoExport: 'tipo-1', nomeFile: 'prova.pdf', meta: '{}' }).expect(200);
    await vi.waitFor(() => expect(finti.emitToClients).toHaveBeenCalled());
    await new Promise(resolve => { setTimeout(resolve, 150); });
    expect(log.error).not.toHaveBeenCalled();
  }

  const notifiche = () => Attivita.findAll({ where: { tipo_attivita: TIPO_ATTIVITA.RICHIESTA_WEBPLIANT }, order: [['createdat', 'ASC']], raw: true });

  beforeEach(async () => {
    vi.clearAllMocks();
    await svuotaTabelle('sito_web_gdo', 'attivita_utente', 'attivita', 'utenti', 'kit_maschera_figli', 'kit_maschera', 'runtime_kit', 'promo', 'aree', 'canali', 'gdo');
    kit = await creaKitRuntime({ nomePromo: 'Promo Prova' });
    finti.idGdo = kit.idGdo;
    finti.edizioniDeiKit.mockResolvedValue(new Map([[kit.idRuntime, edizione(new Date(Date.now() - ORA))]]));
    await SitoWebGdo.create({ id_gdo: kit.idGdo, data_avvio: '2099-01-01' });
  });

  it('tre esportazioni di seguito: una sola notifica, con promozione e nome del kit', async () => {
    await riesporta();
    await riesporta();
    await riesporta();

    const righe = await notifiche();
    expect(righe.map(riga => riga.meta_attivita)).toEqual([{ idKit: kit.idRuntime, nome: 'Promo Prova, Volantino, Superstore Toscana' }]);
    expect(righe[0]).toMatchObject({ idutente_attivita: null, categoria_attivita: 'PUBBLICAZIONE' });
  });

  it('letta da qualcuno, la prossima esportazione avvisa di nuovo', async () => {
    await riesporta();
    const [prima] = await notifiche();
    const idUtente = randomUUID();
    await sequelize.query(
      `INSERT INTO utenti (id_utenti, nome_utenti, cognome_utenti, email_utenti, tipo_utenti, createdat, updatedat)
       VALUES (:idUtente, 'Mario', 'Rossi', 'mario@esempio.it', 'GDO', NOW(), NOW())`, { replacements: { idUtente } });
    await AttivitaUtente.create({ id_utente_attivita_utente: idUtente, id_attivita_attivita_utente: prima.id_attivita, letto_attivita_utente: true });

    await riesporta();

    expect(await notifiche()).toHaveLength(2);
  });

  it('dopo un aggiornamento del sito i dati nuovi sono altri: si avvisa di nuovo', async () => {
    await riesporta();
    finti.edizioniDeiKit.mockResolvedValue(new Map([[kit.idRuntime, edizione(new Date(Date.now() + 1))]]));
    await new Promise(resolve => { setTimeout(resolve, 5); });

    await riesporta();

    expect(await notifiche()).toHaveLength(2);
  });

  it('la notifica di un kit non copre quella di un altro', async () => {
    const altro = await creaKitRuntime({ promo: kit, stessaCombinazioneDi: kit });
    await riesporta();
    finti.edizioniDeiKit.mockResolvedValue(new Map([[altro.idRuntime, edizione(new Date(Date.now() - ORA))]]));

    await riesporta(altro.idRuntime);

    expect((await notifiche()).map(riga => riga.meta_attivita.idKit)).toEqual([kit.idRuntime, altro.idRuntime]);
  });

  it('kit maschera: si leggono i figli dalla tabella e la notifica e\' una sola, a nome del kit maschera', async () => {
    const figlio = await creaKitRuntime({ promo: kit, stessaCombinazioneDi: kit });
    const idMaschera = randomUUID();
    await KitMaschera.create({
      id: idMaschera, id_promo: kit.idPromo, id_design: kit.idDesign, id_canale: kit.idCanale, id_area: kit.idArea,
      id_raccoglitore: kit.idRaccoglitore, id_formato: kit.idFormato, canali_scelti: [kit.idCanale], aree_scelte: [kit.idArea], id_pilota: kit.idRuntime,
    });
    await KitMascheraFigli.bulkCreate([kit, figlio].map(({ idRuntime }) => ({ id_kit_maschera: idMaschera, id_runtime: idRuntime })));
    const vecchia = edizione(new Date(Date.now() - ORA));
    finti.edizioniDeiKit.mockResolvedValue(new Map([[kit.idRuntime, vecchia], [figlio.idRuntime, vecchia]]));

    await riesporta(idMaschera);

    expect([...finti.edizioniDeiKit.mock.calls[0][0]].sort()).toEqual([kit.idRuntime, figlio.idRuntime].sort());
    expect((await notifiche()).map(riga => riga.meta_attivita)).toEqual([{ idKit: idMaschera, nome: 'Promo Prova, Volantino, Superstore Toscana' }]);
  });
});
