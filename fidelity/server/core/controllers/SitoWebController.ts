import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { PERMESSI } from '../../../lib/accessi/catalogo';
import { HttpStatusCode } from '../../../lib/enums';
import { BadRequestError, NotFoundError, UnauthorizedError } from '../../../lib/errors';
import { CAMPO_IMMAGINE, isUuid, PERCORSO_API_SITO } from '../../../lib/sitoWeb/percorsi';
import { gdoDelSitoObbligatoria } from '../accessi/gdoAnagrafica';
import { BaseController } from '../base/BaseController';
import { createMimeFilter, createUpload, FILE_SIZE_LIMITS } from '../config/multerConfig';
import type { ISitoWebService } from '../interfaces/ISitoWebService';
import { authMiddleware } from '../middleware/authMiddleware';
import { permissionGuard } from '../middleware/permissionGuard';
import { segnalaGdoDelCambio } from '../realtime/gdoDelCambio';
import { AuditLogService } from '../services/AuditLogService';
import { ServerUtils } from '../utils/ServerUtils';

/**
 * La pagina Sito web: impostazioni, stile, indirizzi, volantini, ritocchi e punti vendita; la regia sta in
 * RegiaController. Rotte, permessi, corpi e risposte in lib/sitoWeb/percorsi.ts; i corpi li controlla il
 * servizio. La GDO e' quella di gdoDelSito. Ogni scrittura finisce nel Registro Audit e avvisa le pagine
 * aperte della GDO del sito.
 */

const RISORSA_AUDIT = 'sito_web';

const riceviFile = createUpload({
  fileSize: FILE_SIZE_LIMITS.MEDIUM,
  files: 1,
  fileFilter: createMimeFilter(['image/jpeg', 'image/png', 'image/webp'], "Carica un'immagine JPEG, PNG o WebP."),
}).single(CAMPO_IMMAGINE);

/** Un file rifiutato e' una richiesta sbagliata, non un guasto. */
function riceviImmagine(req: Request, res: Response, next: NextFunction): void {
  riceviFile(req, res, (errore: unknown) => {
    if (!errore) return next();
    const troppoGrande = errore instanceof multer.MulterError && errore.code === 'LIMIT_FILE_SIZE';
    const message = troppoGrande ? "L'immagine può pesare al massimo 10 MB." : errore instanceof Error ? errore.message : 'Immagine non valida.';
    next(new BadRequestError({ message }));
  });
}

type Lavoro = (idGdo: string, req: Request) => Promise<unknown>;
type Scrittura = (idGdo: string, idUtente: string, req: Request) => Promise<unknown>;

/** L'id nell'indirizzo: qualunque altro testo non esiste, e in SQL farebbe fallire il cast. */
function idDi(req: Request, nome: 'idKit' | 'idIndirizzo'): string {
  const id = req.params[nome];
  if (!isUuid(id)) throw new NotFoundError({ message: nome === 'idKit' ? 'Volantino non trovato.' : 'Indirizzo non trovato.', entityType: 'sito_web' });
  return id;
}

export class SitoWebController extends BaseController {
  constructor(private readonly sito: ISitoWebService) {
    super(`/api${PERCORSO_API_SITO}`);
  }

  protected setupRoutes(): void {
    const { IMPOSTAZIONI, WEBPLIANT } = PERMESSI;
    const cura = [authMiddleware, permissionGuard(WEBPLIANT.CURA_SITO)];
    const imposta = [authMiddleware, permissionGuard(IMPOSTAZIONI.MODIFICA_GENERALI)];
    const curaOImposta = [authMiddleware, permissionGuard([WEBPLIANT.CURA_SITO, IMPOSTAZIONI.MODIFICA_GENERALI])];
    const vedeIndirizzi = [authMiddleware, permissionGuard([
      WEBPLIANT.VISUALIZZA, WEBPLIANT.CONFIGURA, WEBPLIANT.CURA_SITO, IMPOSTAZIONI.MODIFICA_GENERALI,
    ])];
    const { sito } = this;

    this.router.get('/impostazioni', ...curaOImposta, this.leggi(idGdo => sito.impostazioni(idGdo)));
    this.router.put('/impostazioni', ...imposta, this.salva('impostazioni', (idGdo, idUtente, req) => sito.salvaImpostazioni(idGdo, req.body, idUtente)));
    this.router.put('/stile', ...imposta, this.salva('stile', (idGdo, idUtente, req) => sito.salvaStile(idGdo, req.body, idUtente)));
    // Il file si legge solo dopo autenticazione e permesso
    this.router.post('/immagini', ...curaOImposta, riceviImmagine, this.salva('immagine', (_idGdo, _idUtente, req) => {
      const { file } = req;
      if (!file) throw new BadRequestError({ message: "Scegli un'immagine da caricare." });
      // I caricamenti su Olimpo portano il passaporto dell'utente
      return sito.caricaImmagine({ contenuto: file.buffer, autorizzazione: ServerUtils.autorizzazioneOlimpoAlBisogno(req) });
    }));

    this.router.get('/indirizzi', ...vedeIndirizzi, this.leggi(idGdo => sito.indirizzi(idGdo)));
    this.router.put('/indirizzi/:idIndirizzo', ...imposta, this.salva('indirizzo', (idGdo, _idUtente, req) =>
      sito.salvaPercorso(idGdo, idDi(req, 'idIndirizzo'), req.body)));

    this.router.get('/volantini', ...cura, this.leggi(idGdo => sito.volantini(idGdo)));
    this.router.patch('/volantini/:idKit', ...cura, this.salva('volantino', (idGdo, idUtente, req) =>
      sito.modificaVolantino(idGdo, idDi(req, 'idKit'), req.body, idUtente)));
    this.router.get('/volantini/:idKit/ritocchi', ...cura, this.leggi((idGdo, req) => sito.ritocchi(idGdo, idDi(req, 'idKit'))));
    this.router.put('/volantini/:idKit/ritocchi', ...cura, this.salva('ritocchi', (idGdo, idUtente, req) =>
      sito.salvaRitocchi(idGdo, idDi(req, 'idKit'), req.body, idUtente)));

    this.router.get('/negozi', ...curaOImposta, this.leggi(idGdo => sito.negozi(idGdo)));
  }

  private leggi(lavoro: Lavoro) {
    return async (req: Request, res: Response): Promise<void> => {
      try {
        this.sendResponse(res, HttpStatusCode.OK, await lavoro(await gdoDelSitoObbligatoria(req, res, req.query.gdo), req));
      } catch (error) {
        this.handleError(res, error);
      }
    };
  }

  private salva(sezione: string, lavoro: Scrittura) {
    return async (req: Request, res: Response): Promise<void> => {
      try {
        const idUtente = req.session?.id_utente;
        if (typeof idUtente !== 'string' || idUtente === '') throw new UnauthorizedError({ message: 'Non autenticato' });
        const idGdo = await gdoDelSitoObbligatoria(req, res, req.query.gdo);
        const risultato = await lavoro(idGdo, idUtente, req);
        segnalaGdoDelCambio(res, idGdo);
        const id = req.params.idKit ?? req.params.idIndirizzo ?? idGdo;
        AuditLogService.getInstance().entityChanged(req, RISORSA_AUDIT, 'update', { type: 'SitoWeb', id: String(id) }, { idGdo, sezione });
        this.sendResponse(res, HttpStatusCode.OK, risultato);
      } catch (error) {
        this.handleError(res, error);
      }
    };
  }
}
