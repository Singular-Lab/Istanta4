import type { Request, Response } from 'express';
import { PERMESSI } from '../../../lib/accessi/catalogo';
import { HttpStatusCode, TIPO_UTENTI } from '../../../lib/enums';
import { UnauthorizedError } from '../../../lib/errors';
import { type NotaLineaDelTempo, PERCORSO_API_NOTE } from '../../../lib/note/note';
import { ambitoGdoDellaRichiesta } from '../accessi/contestoAccesso';
import { BaseController } from '../base/BaseController';
import type { INoteLineaDelTempoService, UtenteNote } from '../interfaces/INoteLineaDelTempoService';
import { authMiddleware } from '../middleware/authMiddleware';
import { permissionGuard } from '../middleware/permissionGuard';
import { segnalaGdoDelCambio } from '../realtime/gdoDelCambio';
import { AuditLogService } from '../services/AuditLogService';

/**
 * API delle note sulla linea del tempo (spec note-linea-del-tempo, contratto in lib/note/note.ts):
 *   GET    /api/note-linea-del-tempo?dal=AAAA-MM-GG&al=AAAA-MM-GG   { note } sui giorni del periodo
 *   GET    /api/note-linea-del-tempo?promo=<id>                     { note } della promozione
 *   POST   /api/note-linea-del-tempo        { giorno } o { idPromo }, e { testo }   201 con la nota
 *   PATCH  /api/note-linea-del-tempo/:id    { testo }, solo l'autore                200 con la nota
 *   DELETE /api/note-linea-del-tempo/:id    l'autore o il Superadmin                204
 *
 * Le note si leggono e si scrivono nelle pagine Calendario promo ("volantini.visualizza") e
 * Pianificazione promo ("kit_runtime.visualizza"): basta uno dei due permessi. Servono un utente
 * nella sessione e la sua GDO (sempre quella della sessione, mai indicata nella richiesta); le regole
 * stanno nel servizio. Ogni scrittura finisce nel Registro Audit e avvisa le pagine aperte della GDO
 * della nota (dati:cambiato, risorsa "note-linea-del-tempo"), anche quando a scriverla e' il
 * Superadmin senza GDO.
 */

const RISORSA_AUDIT = 'nota_linea_del_tempo';

export class NoteLineaDelTempoController extends BaseController {
  constructor(private readonly note: INoteLineaDelTempoService) {
    super(`/api${PERCORSO_API_NOTE}`);
  }

  protected setupRoutes(): void {
    const accesso = [authMiddleware, permissionGuard([PERMESSI.VOLANTINI.VISUALIZZA, PERMESSI.KIT_RUNTIME.VISUALIZZA])];
    this.router.get('/', ...accesso, this.leggi.bind(this));
    this.router.post('/', ...accesso, this.crea.bind(this));
    this.router.patch('/:id', ...accesso, this.modifica.bind(this));
    this.router.delete('/:id', ...accesso, this.elimina.bind(this));
  }

  /** L'utente della sessione e le GDO di cui vede le note: le chiamate senza un utente non scrivono note. */
  private async utente(req: Request, res: Response): Promise<UtenteNote> {
    const idUtente = req.session?.id_utente;
    if (typeof idUtente !== 'string' || idUtente === '') throw new UnauthorizedError({ message: 'Non autenticato' });
    return {
      idUtente,
      superadmin: req.session?.tipo_utente === TIPO_UTENTI.SUPERADMIN,
      ambito: await ambitoGdoDellaRichiesta(req, res),
    };
  }

  /** Dopo una scrittura riuscita: l'avviso va alla GDO della nota, e la voce nel Registro Audit. */
  private registra(req: Request, res: Response, azione: 'create' | 'update' | 'delete', nota: NotaLineaDelTempo, altro: Record<string, unknown> = {}): void {
    segnalaGdoDelCambio(res, nota.idGdo);
    AuditLogService.getInstance().entityChanged(req, RISORSA_AUDIT, azione, { type: 'NotaLineaDelTempo', id: nota.id }, {
      idGdo: nota.idGdo,
      idPromo: nota.idPromo,
      giorno: nota.giorno,
      ...altro,
    });
  }

  private async leggi(req: Request, res: Response): Promise<void> {
    try {
      const { dal, al, promo } = req.query;
      this.sendResponse(res, HttpStatusCode.OK, await this.note.leggi({ dal, al, promo }, await this.utente(req, res)));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async crea(req: Request, res: Response): Promise<void> {
    try {
      const nota = await this.note.crea(req.body, await this.utente(req, res));
      this.registra(req, res, 'create', nota);
      this.sendResponse(res, HttpStatusCode.CREATED, nota);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async modifica(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const nota = await this.note.modifica(req.params.id, req.body, await this.utente(req, res));
      this.registra(req, res, 'update', nota);
      this.sendResponse(res, HttpStatusCode.OK, nota);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async elimina(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const nota = await this.note.elimina(req.params.id, await this.utente(req, res));
      // Chi elimina la nota di un altro (il Superadmin) ne lascia traccia: autore e testo
      this.registra(req, res, 'delete', nota, { autore: nota.autore, testo: nota.testo });
      res.status(HttpStatusCode.NO_CONTENT).end();
    } catch (error) {
      this.handleError(res, error);
    }
  }
}
