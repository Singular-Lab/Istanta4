import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IGdoService } from '../../interfaces/IGdoService';
import type { IImpostazioniService } from '../../interfaces/IImpostazioniService';
import type { IPromoService } from '../../interfaces/IPromoService';
import { AuditLogService } from '../../services/AuditLogService';
import { ServerUtils } from '../../utils/ServerUtils';
import { MESSAGGIO_SENZA_GDO, PromoController } from '../PromoController';

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (req: Request, _res: Response, next: NextFunction) => {
    req.session = { id_utente: 'u-operatore' } as Request['session'];
    next();
  },
}));
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
// La GDO operativa dell'utente, quella che va in promo.gdo (non l'id dell'utente)
const gdoOperativa = vi.hoisted(() => ({ valore: 'gdo-conadcno' as string | null }));
vi.mock('../../accessi/contestoAccesso', () => ({
  gdoOperativaPerRichiesta: async () => gdoOperativa.valore,
}));

// POST /api/promo (TASK-2478891d): la promo nuova e' della GDO di chi la crea. Prima in promo.gdo
// finiva l'id dell'utente, e la promo non compariva agli utenti della sua GDO.

const nuova = { titolo: 'P2626_VOL_14-12-26', dataDiInizio: '14/12/2026', dataDiFine: '28/12/2026', dataDiScadenza: '13/12/2026', offsetVisibilita: 5, context: [] };

function creaApp() {
  const promoService = {
    inizioNuovaLavorazione: vi.fn(async (dati: { titolo: string }, _idGdo: string, _req: unknown) => ({ id: 'id-promo', nome: dati.titolo })),
  };
  const app = express();
  app.use(express.json());
  new PromoController(promoService as unknown as IPromoService, {} as IImpostazioniService, {} as IGdoService).registerRoutes(app);
  return { app, promoService };
}

let attivita: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  gdoOperativa.valore = 'gdo-conadcno';
  attivita = vi.spyOn(ServerUtils, 'CREA_ATTIVITA').mockResolvedValue(undefined as never);
  vi.spyOn(AuditLogService, 'getInstance').mockReturnValue({ configurationChanged: vi.fn() } as unknown as AuditLogService);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /api/promo', () => {
  it('crea la promo per la GDO dell\'operatore, non con il suo id utente', async () => {
    const { app, promoService } = creaApp();

    const res = await request(app).post('/api/promo').send(nuova);

    expect(res.status).toBe(201);
    expect(promoService.inizioNuovaLavorazione).toHaveBeenCalledTimes(1);
    const [dati, idGdo] = promoService.inizioNuovaLavorazione.mock.calls[0];
    expect(dati).toMatchObject({ titolo: 'P2626_VOL_14-12-26' });
    expect(idGdo).toBe('gdo-conadcno');
    expect(idGdo).not.toBe('u-operatore');
    // L'attivita' resta a nome dell'operatore
    expect(attivita).toHaveBeenCalledWith('u-operatore', expect.anything(), expect.anything(), expect.objectContaining({ id_promo: 'id-promo' }));
  });

  it('senza una GDO collegata all\'utente rifiuta la creazione senza chiamare il servizio', async () => {
    gdoOperativa.valore = null;
    const { app, promoService } = creaApp();

    const res = await request(app).post('/api/promo').send(nuova);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(MESSAGGIO_SENZA_GDO);
    expect(promoService.inizioNuovaLavorazione).not.toHaveBeenCalled();
    expect(attivita).not.toHaveBeenCalled();
  });
});
