import type { Request, Response } from 'express';
import { PERMESSI } from '../../../lib/accessi/catalogo';
import { HttpStatusCode } from '../../../lib/enums';
import { NotFoundError, UnauthorizedError } from '../../../lib/errors';
import { isUuid, PERCORSO_API_REGIA } from '../../../lib/sitoWeb/percorsi';
import { gdoDelSitoObbligatoria } from '../accessi/gdoAnagrafica';
import { BaseController } from '../base/BaseController';
import type { IRegiaService } from '../interfaces/IRegiaService';
import { authMiddleware } from '../middleware/authMiddleware';
import { permissionGuard } from '../middleware/permissionGuard';
import { segnalaGdoDelCambio } from '../realtime/gdoDelCambio';
import { AuditLogService } from '../services/AuditLogService';

/**
 * La regia dei volantini del sito delle offerte: rotte, corpi e risposte in lib/sitoWeb/percorsi.ts, tutte
 * con webpliant.cura_sito; i corpi li controlla il servizio. La GDO e' quella di gdoDelSito, e un kit di
 * un'altra GDO e' un 404. Ogni scrittura finisce nel Registro Audit e avvisa le pagine aperte della GDO.
 */

const RISORSA_AUDIT = 'regia_web';

/** L'id nell'indirizzo: qualunque altro testo non e' un kit, e in SQL farebbe fallire il cast. */
function idKitDi(req: Request): string {
  const { idKit } = req.params;
  if (!isUuid(idKit)) throw new NotFoundError({ message: 'Volantino non trovato.', entityType: 'sito_web' });
  return idKit;
}

export class RegiaController extends BaseController {
  constructor(private readonly regia: IRegiaService) {
    super(`/api${PERCORSO_API_REGIA}`);
  }

  protected setupRoutes(): void {
    const cura = [authMiddleware, permissionGuard(PERMESSI.WEBPLIANT.CURA_SITO)];
    const { regia } = this;

    this.router.get('/', ...cura, this.leggi(idGdo => regia.elenco(idGdo)));
    this.router.get('/kit/:idKit', ...cura, this.leggi((idGdo, req) => regia.apri(idGdo, idKitDi(req))));
    this.router.get('/kit/:idKit/elementi', ...cura, this.leggi((idGdo, req) => regia.elementi(idGdo, idKitDi(req))));
    // Un POST che non salva niente: parte a ogni modifica, senza Registro Audit
    this.router.post('/kit/:idKit/prova', ...cura, this.leggi((idGdo, req) => regia.prova(idGdo, idKitDi(req), req.body)));

    this.router.put('/kit/:idKit/bozza', ...cura, this.salva('bozza', (idGdo, idKit, req, idUtente) => regia.salvaBozza(idGdo, idKit, req.body, idUtente)));
    this.router.post('/kit/:idKit/pubblica', ...cura, this.salva('pubblicata', (idGdo, idKit, req, idUtente) => regia.pubblica(idGdo, idKit, req.body, idUtente)));
    this.router.post('/kit/:idKit/ripristina', ...cura, this.salva('ripristinata', (idGdo, idKit, req, idUtente) => regia.ripristina(idGdo, idKit, req.body, idUtente)));
    this.router.post('/kit/:idKit/grafica', ...cura, this.salva('grafica', (idGdo, idKit, req, idUtente) => regia.creaGrafica(idGdo, idKit, req.body, idUtente)));
    this.router.post('/kit/:idKit/rileggi', ...cura, this.salva('riletta', (idGdo, idKit) => regia.rileggi(idGdo, idKit)));
  }

  private leggi(lavoro: (idGdo: string, req: Request) => Promise<unknown>) {
    return async (req: Request, res: Response): Promise<void> => {
      try {
        this.sendResponse(res, HttpStatusCode.OK, await lavoro(await gdoDelSitoObbligatoria(req, res, req.query.gdo), req));
      } catch (error) {
        this.handleError(res, error);
      }
    };
  }

  private salva(sezione: string, lavoro: (idGdo: string, idKit: string, req: Request, idUtente: string) => Promise<unknown>) {
    return async (req: Request, res: Response): Promise<void> => {
      try {
        const idUtente = req.session?.id_utente;
        if (typeof idUtente !== 'string' || idUtente === '') throw new UnauthorizedError({ message: 'Non autenticato' });
        const idGdo = await gdoDelSitoObbligatoria(req, res, req.query.gdo);
        const idKit = idKitDi(req);
        const risultato = await lavoro(idGdo, idKit, req, idUtente);
        segnalaGdoDelCambio(res, idGdo);
        AuditLogService.getInstance().entityChanged(req, RISORSA_AUDIT, 'update', { type: 'RegiaWeb', id: idKit }, { idGdo, sezione });
        this.sendResponse(res, HttpStatusCode.OK, risultato);
      } catch (error) {
        this.handleError(res, error);
      }
    };
  }
}
