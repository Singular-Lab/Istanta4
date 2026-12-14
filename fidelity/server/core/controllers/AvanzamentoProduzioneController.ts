import type { Request, Response } from 'express';
import { problemaPeriodoCalendario } from '../../../lib/consultazione/calendarioPromo';
import { HttpStatusCode } from '../../../lib/enums';
import { BadRequestError } from '../../../lib/errors';
import { gdoOperativaPerRichiesta, operaPerPiuGdo } from '../accessi/contestoAccesso';
import { BaseController } from '../base/BaseController';
import type { IAvanzamentoProduzioneService } from '../interfaces/IAvanzamentoProduzioneService';
import { authMiddleware } from '../middleware/authMiddleware';
import { permissionGuard } from '../middleware/permissionGuard';

/**
 * Pagine Avanzamento produzione (contratto in lib/produzione/avanzamento.ts) e Pianificazione promo
 * (lib/pianificazione/pianificazione.ts): le promo della GDO della sessione con i loro kit, per chi
 * può vedere i kit in lavorazione.
 */
export class AvanzamentoProduzioneController extends BaseController {
  constructor(private readonly avanzamento: IAvanzamentoProduzioneService) {
    super('/api/produzione');
  }

  protected setupRoutes(): void {
    this.router.get('/avanzamento', authMiddleware, permissionGuard('kit_runtime.visualizza'), this.getAvanzamento.bind(this));
    this.router.get('/pianificazione', authMiddleware, permissionGuard('kit_runtime.visualizza'), this.getPianificazione.bind(this));
  }

  /**
   * Sempre la GDO della sessione, qualunque cosa arrivi nella richiesta. Senza GDO chi lavora per
   * più GDO (Superadmin, Agenzia) vede tutte le promo, gli altri nessuna.
   */
  private async getAvanzamento(req: Request, res: Response): Promise<void> {
    try {
      const idGdo = await gdoOperativaPerRichiesta(req, res);
      if (!idGdo && !operaPerPiuGdo(req.session?.tipo_utente)) {
        this.sendResponse(res, HttpStatusCode.OK, { promozioni: [] });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, await this.avanzamento.getAvanzamento(idGdo, req));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  /** Come l'avanzamento: sempre la GDO della sessione; senza GDO solo chi lavora per più GDO vede tutto. */
  private async getPianificazione(req: Request, res: Response): Promise<void> {
    try {
      const periodo = { dal: testo(req.query.dal), al: testo(req.query.al) };
      const idGdo = await gdoOperativaPerRichiesta(req, res);
      if (!idGdo && !operaPerPiuGdo(req.session?.tipo_utente)) {
        const problema = problemaPeriodoCalendario(periodo.dal, periodo.al);
        if (problema) throw new BadRequestError({ message: problema });
        this.sendResponse(res, HttpStatusCode.OK, { dal: periodo.dal, al: periodo.al, promozioni: [] });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, await this.avanzamento.getPianificazione(periodo, idGdo, req));
    } catch (error) {
      this.handleError(res, error);
    }
  }
}

const testo = (valore: unknown): string | undefined => (typeof valore === 'string' ? valore : undefined);
