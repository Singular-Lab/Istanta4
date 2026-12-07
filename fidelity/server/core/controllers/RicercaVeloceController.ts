import type { Request, Response } from 'express';
import { HttpStatusCode } from '../../../lib/enums';
import { ambitoGdoDellaRichiesta, leggiContestoAccesso } from '../accessi/contestoAccesso';
import { BaseController } from '../base/BaseController';
import type { IRicercaVeloceService } from '../interfaces/IRicercaVeloceService';
import { authMiddleware } from '../middleware/authMiddleware';

/**
 * Ricerca veloce della barra in alto: GET /api/ricerca-veloce?q=<testo>. Aperta a ogni utente
 * collegato (routeSenzaPermesso.ts): ogni gruppo di risultati lo filtra il servizio con il permesso
 * della pagina che lo apre. La GDO e' quella della sessione; Superadmin e Agenzia senza GDO
 * cercano in tutte, o in quella indicata con ?gdo=.
 */
export class RicercaVeloceController extends BaseController {
  constructor(private readonly ricercaVeloce: IRicercaVeloceService) {
    super('/api');
  }

  protected setupRoutes(): void {
    this.router.get('/ricerca-veloce', authMiddleware, this.getRicercaVeloce.bind(this));
  }

  private async getRicercaVeloce(req: Request, res: Response): Promise<void> {
    try {
      const contesto = await leggiContestoAccesso(req, res);
      const ambito = await ambitoGdoDellaRichiesta(req, res, req.query.gdo);
      this.sendResponse(res, HttpStatusCode.OK, await this.ricercaVeloce.cerca(req.query.q, { contesto, ambito }));
    } catch (error) {
      this.handleError(res, error);
    }
  }
}
