import type { Request, Response } from 'express';
import { eventoCaricamentoPdf } from '../../../lib/correzioneVolantino/tipi';
import { HttpStatusCode } from '../../../lib/enums';
import { BadRequestError } from '../../../lib/errors';
import { ambitoGdoDellaRichiesta } from '../accessi/contestoAccesso';
import { BaseController } from '../base/BaseController';
import { authMiddleware } from '../middleware/authMiddleware';
import { permissionGuard } from '../middleware/permissionGuard';
import { segnalaGdoDelCambio } from '../realtime/gdoDelCambio';
import { AuditLogService } from '../services/AuditLogService';
import type { CorrezioneVolantinoService, KitDaCorreggere, RegistraTraccia } from '../services/CorrezioneVolantinoService';
import { roomUtente } from '../utils/socketRooms';
import { emitToClients } from '../../ws-server';

/** Il permesso di sistema della correzione dei volantini: solo il Superadmin. */
export const PERMESSO_CORREZIONE_VOLANTINI = 'sistema.correggi_volantini';

const RISORSA_AUDIT = 'correzione-volantini';

type ConKit = { idKit: string };

/**
 * La correzione di un volantino (contratto in lib/correzioneVolantino/tipi.ts, spec
 * correzione-volantino): tutte le route chiedono "sistema.correggi_volantini". Le correzioni
 * scrivono direttamente il dato del kit e lasciano la traccia nell'audit log; le scritture avvisano
 * in tempo reale le pagine della GDO del kit.
 *
 * Le route del caricamento a parti del PDF stanno sotto /caricamenti e sono registrate prima di
 * '/:idKit', così "caricamenti" non si legge mai come un kit. L'invio del PDF a Olimpo gira in
 * background: avanzamento e fine arrivano via socket all'utente che l'ha avviato.
 */
export class CorrezioneVolantinoController extends BaseController {
  constructor(
    private readonly correzione: CorrezioneVolantinoService,
    private readonly emetti: (evento: string, dati: unknown, room: string) => void = emitToClients,
  ) {
    super('/api/correzione-volantini');
  }

  protected setupRoutes(): void {
    const correggi = [authMiddleware, permissionGuard(PERMESSO_CORREZIONE_VOLANTINI)];

    this.router.get('/caricamenti', ...correggi, this.getUltimoCaricamento.bind(this));
    this.router.post('/caricamenti', ...correggi, this.postCaricamento.bind(this));
    this.router.get('/caricamenti/:id', ...correggi, this.getCaricamento.bind(this));
    this.router.post('/caricamenti/:id/parti/:parte', ...correggi, this.postParte.bind(this));
    this.router.post('/caricamenti/:id/completa', ...correggi, this.postCompleta.bind(this));
    this.router.delete('/caricamenti/:id', ...correggi, this.deleteCaricamento.bind(this));

    this.router.get('/:idKit', ...correggi, this.getVolantino.bind(this));
    this.router.post('/:idKit/referenze/:idRiga/anteprima-lettura', ...correggi, this.postAnteprimaLettura.bind(this));
    this.router.patch('/:idKit/referenze/:idRiga/campi', ...correggi, this.patchCampi.bind(this));
    this.router.put('/:idKit/box/:idRiga/geometria', ...correggi, this.putGeometria.bind(this));
    this.router.delete('/:idKit/box/:idRiga', ...correggi, this.deleteBox.bind(this));
    this.router.post('/:idKit/box', ...correggi, this.postBox.bind(this));
    this.router.patch('/:idKit/righe-pv/:idRiga', ...correggi, this.patchRigaPv.bind(this));
    this.router.delete('/:idKit/righe-pv/:idRiga', ...correggi, this.deleteRigaPv.bind(this));
    this.router.post('/:idKit/righe-pv', ...correggi, this.postRigaPv.bind(this));
    this.router.post('/:idKit/pdf/sostituisci', ...correggi, this.postSostituisciPdf.bind(this));
    this.router.post('/:idKit/pdf/ripristina', ...correggi, this.postRipristinaPdf.bind(this));
  }

  private idUtente(req: Request): string {
    const id = req.session?.id_utente;
    if (!id) throw new BadRequestError({ message: 'Utente non riconosciuto' });
    return String(id);
  }

  /** Il kit nella GDO della richiesta (404 altrimenti). */
  private async kitDellaRichiesta(req: Request, res: Response, idKit: unknown): Promise<KitDaCorreggere> {
    if (typeof idKit !== 'string' || idKit === '') throw new BadRequestError({ message: 'idKit mancante' });
    const ambito = await ambitoGdoDellaRichiesta(req, res, req.query.gdo);
    return this.correzione.kit(idKit, ambito);
  }

  /** Il kit di una scrittura: le pagine della sua GDO rileggono, e chi corregge lascia la traccia. */
  private async kitDaCorreggere(req: Request<ConKit>, res: Response): Promise<{ kit: KitDaCorreggere; registra: RegistraTraccia }> {
    const kit = await this.kitDellaRichiesta(req, res, req.params.idKit);
    segnalaGdoDelCambio(res, kit.gdo);
    const registra: RegistraTraccia = traccia => AuditLogService.getInstance().entityChanged(req, RISORSA_AUDIT, traccia.azione, traccia.oggetto, {
      idKit: kit.id,
      titoloKit: kit.titolo,
      ...traccia.dettagli,
    });
    return { kit, registra };
  }

  // ─── Volantino e correzioni ─────────────────────────────────────────

  private async getVolantino(req: Request<ConKit>, res: Response): Promise<void> {
    try {
      const kit = await this.kitDellaRichiesta(req, res, req.params.idKit);
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.volantino(kit));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async postAnteprimaLettura(req: Request<ConKit & { idRiga: string }>, res: Response): Promise<void> {
    try {
      const kit = await this.kitDellaRichiesta(req, res, req.params.idKit);
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.anteprimaLettura(kit, req.params.idRiga, req.body));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async patchCampi(req: Request<ConKit & { idRiga: string }>, res: Response): Promise<void> {
    try {
      const { kit, registra } = await this.kitDaCorreggere(req, res);
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.modificaCampi(kit, req.params.idRiga, req.body, registra));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async putGeometria(req: Request<ConKit & { idRiga: string }>, res: Response): Promise<void> {
    try {
      const { kit, registra } = await this.kitDaCorreggere(req, res);
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.modificaGeometria(kit, req.params.idRiga, req.body, registra));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async deleteBox(req: Request<ConKit & { idRiga: string }>, res: Response): Promise<void> {
    try {
      const { kit, registra } = await this.kitDaCorreggere(req, res);
      const soloRiga = req.query.soloRiga === '1' || req.query.soloRiga === 'true';
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.eliminaBox(kit, req.params.idRiga, req.query.versione, soloRiga, registra));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async postBox(req: Request<ConKit>, res: Response): Promise<void> {
    try {
      const { kit, registra } = await this.kitDaCorreggere(req, res);
      this.sendResponse(res, HttpStatusCode.CREATED, await this.correzione.aggiungiBox(kit, req.body, registra));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async patchRigaPv(req: Request<ConKit & { idRiga: string }>, res: Response): Promise<void> {
    try {
      const { kit, registra } = await this.kitDaCorreggere(req, res);
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.modificaRigaPv(kit, req.params.idRiga, req.body, registra));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async deleteRigaPv(req: Request<ConKit & { idRiga: string }>, res: Response): Promise<void> {
    try {
      const { kit, registra } = await this.kitDaCorreggere(req, res);
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.eliminaRigaPv(kit, req.params.idRiga, registra));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async postRigaPv(req: Request<ConKit>, res: Response): Promise<void> {
    try {
      const { kit, registra } = await this.kitDaCorreggere(req, res);
      this.sendResponse(res, HttpStatusCode.CREATED, await this.correzione.aggiungiRigaPv(kit, req.body, registra));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async postSostituisciPdf(req: Request<ConKit>, res: Response): Promise<void> {
    try {
      const { kit, registra } = await this.kitDaCorreggere(req, res);
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.sostituisciPdf(kit, req.body, this.idUtente(req), registra));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async postRipristinaPdf(req: Request<ConKit>, res: Response): Promise<void> {
    try {
      const { kit, registra } = await this.kitDaCorreggere(req, res);
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.ripristinaPdf(kit, this.idUtente(req), registra));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  // ─── Caricamento del PDF a parti ────────────────────────────────────

  private async getUltimoCaricamento(req: Request, res: Response): Promise<void> {
    try {
      const kit = await this.kitDellaRichiesta(req, res, req.query.idKit);
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.ultimoCaricamento(kit, this.idUtente(req)));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async postCaricamento(req: Request, res: Response): Promise<void> {
    try {
      const kit = await this.kitDellaRichiesta(req, res, req.body?.idKit);
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.avviaCaricamento(kit, req.body, this.idUtente(req)));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async getCaricamento(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.statoCaricamento(req.params.id, this.idUtente(req)));
    } catch (error) {
      this.handleError(res, error);
    }
  }

  /** Una parte del PDF: il corpo (application/octet-stream) va su disco mentre arriva. */
  private async postParte(req: Request<{ id: string; parte: string }>, res: Response): Promise<void> {
    try {
      if (!/^\d{1,6}$/.test(req.params.parte)) throw new BadRequestError({ message: 'Numero della parte non valido' });
      const intestazione = req.get('content-length');
      const lunghezza = intestazione !== undefined && /^\d+$/.test(intestazione) ? Number(intestazione) : null;
      const stato = await this.correzione.riceviParte(req.params.id, Number(req.params.parte), req, lunghezza, this.idUtente(req));
      this.sendResponse(res, HttpStatusCode.OK, stato);
    } catch (error) {
      // Il resto del corpo non letto si scarta, così la connessione si chiude pulita
      if (!req.readableEnded) req.resume();
      this.handleError(res, error);
    }
  }

  private async postCompleta(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const idUtente = this.idUtente(req);
      const id = req.params.id;
      const stato = await this.correzione.completaCaricamento(req, id, idUtente, (evento, attuale) =>
        this.emetti(eventoCaricamentoPdf(id, evento), attuale, roomUtente(idUtente)));
      this.sendResponse(res, HttpStatusCode.ACCEPTED, stato);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async deleteCaricamento(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      this.sendResponse(res, HttpStatusCode.OK, await this.correzione.annullaCaricamento(req.params.id, this.idUtente(req)));
    } catch (error) {
      this.handleError(res, error);
    }
  }
}
