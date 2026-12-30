import type { Request, Response } from 'express';
import { PERMESSI } from '../../../lib/accessi/catalogo';
import { HttpStatusCode } from '../../../lib/enums';
import { ApplicationError, BadRequestError, BusinessError, NotFoundError, UnauthorizedError } from '../../../lib/errors';
import { isUuid, leggiImmagineVolantino, PERCORSO_API_EDIZIONI } from '../../../lib/sitoWeb/percorsi';
import type { DatiPagina, EsitoKit } from '../../../lib/sitoWeb/tipi';
import { problemaAggiornamento, problemaAggiornamentoKit } from '../../../lib/sitoWeb/validatori';
import { gdoDelSito, gdoDelSitoObbligatoria } from '../accessi/gdoAnagrafica';
import { BaseController } from '../base/BaseController';
import type { IEdizioneWebService, VolantinoLetto } from '../interfaces/IEdizioneWebService';
import { authMiddleware } from '../middleware/authMiddleware';
import { permissionGuard } from '../middleware/permissionGuard';
import { segnalaGdoDelCambio } from '../realtime/gdoDelCambio';
import { AuditLogService } from '../services/AuditLogService';
import { paginaDelKit } from '../sitoPubblico/datiSito';
import { rispondiImmagine, rispondiImmagineVeste } from '../sitoPubblico/immagini';

/**
 * Le edizioni web dei kit: stato, confronto, aggiornamento del sito e anteprime. Rotte, permessi, corpi e
 * risposte in lib/sitoWeb/percorsi.ts; la GDO e' quella di gdoDelSito, e un kit di un'altra GDO e' un 404.
 */

const RISORSA_AUDIT = 'edizione_web';

/**
 * Un kit non aggiornato e' un errore, con il motivo nel messaggio: il client riceve lo stato e il testo di
 * una risposta diversa da 2xx solo se ha la forma di un errore.
 */
function erroreDi({ idKit, esito, messaggio }: EsitoKit): Error {
  const message = messaggio ?? 'Il sito non è stato aggiornato.';
  const details = { idKit, esito };
  switch (esito) {
    case 'dati-cambiati':
      return new ApplicationError({ name: 'EdizioneWebConflitto', code: 'EDIZIONE_DATI_CAMBIATI', message, httpStatus: HttpStatusCode.CONFLICT, details });
    case 'errore':
      return new ApplicationError({ name: 'EdizioneWebNonCreata', code: 'EDIZIONE_NON_CREATA', message, httpStatus: HttpStatusCode.INTERNAL_SERVER_ERROR, details });
    default:
      return new BusinessError({ message, rule: esito, details });
  }
}

type Lavoro = (idGdo: string, req: Request, res: Response) => Promise<unknown>;

/** L'id nell'indirizzo: qualunque altro testo non e' un kit, e in SQL farebbe fallire il cast. */
function idKitDi(req: Request): string {
  const { idKit } = req.params;
  if (!isUuid(idKit)) throw new NotFoundError({ message: 'Volantino non trovato.', entityType: 'sito_web' });
  return idKit;
}

function idUtenteDi(req: Request): string {
  const idUtente = req.session?.id_utente;
  if (typeof idUtente !== 'string' || idUtente === '') throw new UnauthorizedError({ message: 'Non autenticato' });
  return idUtente;
}

export class EdizioneWebController extends BaseController {
  constructor(private readonly edizioni: IEdizioneWebService) {
    super(`/api${PERCORSO_API_EDIZIONI}`);
  }

  protected setupRoutes(): void {
    const { KIT_RUNTIME, WEBPLIANT } = PERMESSI;
    const legge = [authMiddleware, permissionGuard([KIT_RUNTIME.VISUALIZZA, WEBPLIANT.CURA_SITO])];
    const vedeIlKit = [authMiddleware, permissionGuard(KIT_RUNTIME.VISUALIZZA)];
    const pubblica = [authMiddleware, permissionGuard(KIT_RUNTIME.PUBBLICA)];

    this.router.get('/kit/:idKit', ...legge, this.stato.bind(this));
    this.router.get('/kit/:idKit/confronto', ...legge, this.rispondi((idGdo, req) => this.edizioni.confronto(idKitDi(req), idGdo)));
    this.router.get('/kit/:idKit/anteprima', ...vedeIlKit, this.rispondi((idGdo, req) => this.anteprimaKit(idKitDi(req), idGdo)));
    this.router.get('/kit/:idKit/immagini/:improntaPdf/veste/:impronta', ...legge, this.immagine.bind(this));
    this.router.get('/kit/:idKit/immagini/:improntaPdf/:pagina/:resa', ...legge, this.immagine.bind(this));
    this.router.get('/kit/:idKit/immagini/:improntaPdf/ritaglio/:offerta/:misura', ...legge, this.immagine.bind(this));
    this.router.post('/kit/:idKit/aggiorna', ...pubblica, this.aggiorna.bind(this));
    this.router.post('/aggiorna', ...pubblica, this.rispondi((idGdo, req, res) => this.aggiornaKit(idGdo, req, res)));
  }

  /** Una rotta che risponde 200 con il risultato del lavoro sulla GDO del sito. */
  private rispondi(lavoro: Lavoro) {
    return async (req: Request, res: Response): Promise<void> => {
      try {
        const idGdo = await gdoDelSitoObbligatoria(req, res, req.query.gdo);
        this.sendResponse(res, HttpStatusCode.OK, await lavoro(idGdo, req, res));
      } catch (error) {
        this.handleError(res, error);
      }
    };
  }

  /** La pagina del kit la chiede per ogni volantino: senza una GDO non c'e' un sito, e non e' un errore da mostrare. */
  private async stato(req: Request, res: Response): Promise<void> {
    try {
      const idKit = idKitDi(req);
      const idGdo = await gdoDelSito(req, res, req.query.gdo);
      this.sendResponse(res, HttpStatusCode.OK, idGdo ? await this.edizioni.stato(idKit, idGdo) : { stato: 'non-configurato' });
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async anteprimaKit(idKit: string, idGdo: string): Promise<DatiPagina> {
    return paginaDelKit(idGdo, await this.edizioni.leggiKit(idKit, idGdo));
  }

  private async immagine(req: Request, res: Response): Promise<void> {
    try {
      // In sviluppo la pagina arriva da Vite, su un'altra porta: con un indirizzo IP Chrome non accetta nemmeno same-site
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      // /kit/<id>/immagini/<impronta>/...: dopo "immagini" la forma e' la stessa del sito
      const immagine = leggiImmagineVolantino(req.path.split('/').slice(4));
      if (!immagine) throw new NotFoundError({ message: 'Immagine non trovata.', entityType: 'sito_web' });
      const idKit = idKitDi(req);
      const idGdo = await gdoDelSitoObbligatoria(req, res, req.query.gdo);
      // La regia prova titoli e testate di ogni volantino: basta che l'immagine sia della GDO
      if (immagine.tipo === 'veste') return await rispondiImmagineVeste(req, res, idGdo, immagine.impronta);
      await rispondiImmagine(req, res, await this.volantinoConImpronta(idKit, idGdo, immagine.improntaPdf), immagine);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  /** L'ultima edizione o, se il PDF e' un altro, i dati vivi: un'impronta diversa da entrambe e' un 404. */
  private async volantinoConImpronta(idKit: string, idGdo: string, improntaPdf: string): Promise<VolantinoLetto> {
    const edizione = await this.edizioni.ultimaEdizione(idKit, idGdo);
    if (edizione?.contenuto.improntaPdf === improntaPdf) return edizione;
    const vivo = await this.edizioni.leggiKit(idKit, idGdo);
    if (vivo.contenuto.improntaPdf === improntaPdf) return vivo;
    throw new NotFoundError({ message: 'Immagine non trovata.', entityType: 'sito_web' });
  }

  private async aggiorna(req: Request, res: Response): Promise<void> {
    try {
      const idKit = idKitDi(req);
      const problema = problemaAggiornamento(req.body);
      if (problema) throw new BadRequestError({ message: problema });
      const idGdo = await gdoDelSitoObbligatoria(req, res, req.query.gdo);
      const esito = await this.edizioni.creaEdizione({
        idKit, origine: 'aggiornamento', idUtente: idUtenteDi(req), improntaVista: req.body.impronta,
      });
      // Il sito e' solo della GDO del cliente: un kit di un'altra, o un sito spento, qui non esiste
      if (!esito) throw new NotFoundError({ message: 'Volantino non trovato sul sito web.', entityType: 'sito_web', entityId: idKit });
      if (esito.esito !== 'aggiornato') throw erroreDi(esito);
      this.registra(req, res, idGdo, [idKit]);
      this.sendResponse(res, HttpStatusCode.OK, esito);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async aggiornaKit(idGdo: string, req: Request, res: Response): Promise<unknown> {
    const problema = problemaAggiornamentoKit(req.body);
    if (problema) throw new BadRequestError({ message: problema });
    const esiti = await this.edizioni.aggiornaKit(req.body.kit, idGdo, idUtenteDi(req));
    this.registra(req, res, idGdo, esiti.filter(({ esito }) => esito === 'aggiornato').map(({ idKit }) => idKit));
    return esiti;
  }

  /** L'avviso alle pagine aperte va alla GDO del sito, anche quando agisce il Superadmin; una voce nel Registro Audit per kit. */
  private registra(req: Request, res: Response, idGdo: string, idKit: readonly string[]): void {
    segnalaGdoDelCambio(res, idGdo);
    for (const id of idKit) {
      AuditLogService.getInstance().entityChanged(req, RISORSA_AUDIT, 'create', { type: 'EdizioneWeb', id }, { idGdo });
    }
  }
}
