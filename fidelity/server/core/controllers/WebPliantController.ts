import { Request, Response } from 'express';
import 'express-session';
import { HttpStatusCode } from '../../../lib/enums';
import { BusinessError } from '../../../lib/errors';
import { puoConfigurareWebpliant } from '../accessi/consultazioneWebpliant';
import { soloDelCliente } from '../accessi/soloCliente';
import { BaseController } from '../base/BaseController';
import { IGdoService } from '../interfaces/IGdoService';
import { IWebPliantService } from '../interfaces/IWebPliantService';
import { authMiddleware } from '../middleware/authMiddleware';
import { routeDeprecata } from '../middleware/routeDeprecata';
import { permissionGuard } from '../middleware/permissionGuard';

export class WebPliantController extends BaseController {

  constructor(
    private webPliantService: IWebPliantService,
    private gdoService: IGdoService
  ) {
    super('/api');
  }

  public initializeRoutes(): void {
    this.setupRoutes();
  }

  protected setupRoutes(): void {
    // I workspace si consultano e basta: ogni scrittura e' rifiutata, prima di leggere o caricare qualcosa
    this.router.put('/aggiungiWorkspaceWebPliant', authMiddleware, permissionGuard('webpliant.crea_workspace'), this.rifiutaScrittura.bind(this));
    this.router.delete('/eliminaWorkspaceWebPliant', authMiddleware, permissionGuard('webpliant.elimina_workspace'), this.rifiutaScrittura.bind(this));
    this.router.post('/salva_workspace_webpliant', authMiddleware, permissionGuard('webpliant.configura'), this.rifiutaScrittura.bind(this));
    this.router.get('/tuttiIWorkspaceDaGDO', authMiddleware, permissionGuard('webpliant.visualizza'), routeDeprecata, this.tuttiIWorkspaceDaGDO.bind(this));
    this.router.get('/allWorkspace', authMiddleware, permissionGuard('webpliant.visualizza'), this.getAllWorkspace.bind(this));
    this.router.get('/prendiWorkspaceDaID/:idWorkspace', authMiddleware, permissionGuard('webpliant.visualizza'), this.prendiWorkspaceDaID.bind(this));
    this.router.put('/getDataValiditaPerCarosello', authMiddleware, permissionGuard('webpliant.visualizza'), routeDeprecata, this.getDataValiditaPerCarosello.bind(this));
    this.router.get('/getIdsWorkspace', authMiddleware, permissionGuard('webpliant.visualizza'), routeDeprecata, this.getIdsWorkspace.bind(this));
    this.router.get('/get_field_options_filtri', authMiddleware, permissionGuard('webpliant.visualizza'), routeDeprecata, this.get_field_options_filtri.bind(this));
    this.router.put('/getCampiDaRaggruppamento', authMiddleware, permissionGuard('webpliant.visualizza'), routeDeprecata, this.getCampiDaRaggruppamento.bind(this));
  }

  /**
   * Il vecchio editor e' dismesso: i workspace non si creano, non si copiano, non si salvano e non si
   * eliminano. Il rifiuto sta qui e non solo nelle pagine, per un editor rimasto aperto in una scheda.
   */
  private rifiutaScrittura(_req: Request, res: Response): void {
    this.handleError(res, new BusinessError({
      message: 'I workspace WebPliant sono in sola lettura: le offerte online si gestiscono dal sito web.',
      rule: 'workspace_in_sola_lettura',
    }));
  }

  private async tuttiIWorkspaceDaGDO(req: Request, res: Response): Promise<void> {
    try {
      if (!req.session?.id_utente) {
        this.sendResponse(res, HttpStatusCode.UNAUTHORIZED, { message: 'User not authenticated' });
        return;
      }
      const result = await this.webPliantService.tuttiIWorkspaceDaGDO(req.session.id_utente as string);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getAllWorkspace(_req: Request, res: Response): Promise<void> {
    try {
      const result = await soloDelCliente(res, await this.webPliantService.getAllWorkspaceWebPliant(), workspace => workspace.idGDO);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  /**
   * La modalita' editor (niente filtro sulle date) e' riservata a chi configura
   * WebPliant: a tutti gli altri va la vista di oggi.
   */
  private puoUsareEditor(req: Request, res: Response): Promise<boolean> {
    if (req.query.isEditor !== 'true') {
      return Promise.resolve(false);
    }
    return puoConfigurareWebpliant(req, res);
  }

  private async prendiWorkspaceDaID(req: Request<{ idWorkspace: string }>, res: Response): Promise<void> {
    try {
      const idWorkspace = req.params.idWorkspace;
      const isEditor = await this.puoUsareEditor(req, res);
      const result = await this.webPliantService.prendiWorkspaceDaID(idWorkspace, isEditor);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getDataValiditaPerCarosello(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.webPliantService.getDataValiditaPerCarosello(req.body.designContent, req.body.referenze);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getIdsWorkspace(req: Request, res: Response): Promise<void> {
    try {
      if (!req.session?.id_utente) {
        this.sendResponse(res, HttpStatusCode.UNAUTHORIZED, { message: 'User not authenticated' });
        return;
      }
      const gdo = await this.gdoService.getGDOByUtenteId(req.session.id_utente as string);
      if (gdo == null) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { error: "GDO non trovata" });
        return;
      }
      const result = await this.webPliantService.getAllWorkspaceWebPliantDaIdGdo(gdo.id as string);
      const ids = result.map((r: any) => { return { id: r.idWorkspace, nome: r.nomeWorkspace } });
      this.sendResponse(res, HttpStatusCode.OK, ids);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async get_field_options_filtri(_req: Request, res: Response): Promise<void> {
    try {
      const result = await this.webPliantService.get_field_options_filtri();
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getCampiDaRaggruppamento(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.webPliantService.getCampiDaRaggruppamento(req.body);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

}
