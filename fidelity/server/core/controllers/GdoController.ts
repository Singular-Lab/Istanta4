import { Request, Response } from 'express';
import { HttpStatusCode } from '../../../lib/enums';
import { BaseController } from '../base/BaseController';
import { ambitoGdoDellaRichiesta, leggiContestoAccesso } from '../accessi/contestoAccesso';
import { clienteDaMostrare, soloDelCliente } from '../accessi/soloCliente';
import { uploadSvgIcon } from '../config/multerConfig';
import { IGdoService } from '../interfaces/IGdoService';
import { IServiceFacade } from '../interfaces/IServiceFacade';
import { authMiddleware } from '../middleware/authMiddleware';
import { routeDeprecata } from '../middleware/routeDeprecata';
import { permissionGuard } from '../middleware/permissionGuard';
import { GDO } from '../models';
import { motivoSvgNonValido } from '../utils/validaSvg';

export class GdoController extends BaseController {
  constructor(
    private gdoService: IGdoService,
    private serviceFacade: IServiceFacade
  ) {
    super('/api');
  }

  protected setupRoutes(): void {
    this.initializeRoutes();
  }

  public initializeRoutes(): void {
    // GDO Management
    this.router.get('/getGDOById/:id', authMiddleware, routeDeprecata, this.getGDOById.bind(this));
    this.router.get('/getGDOByUtenteId', authMiddleware, routeDeprecata, this.getGDOByUtenteId.bind(this));
    this.router.get('/get_all_ruoli_gdo', authMiddleware, this.getAllRuoliGDO.bind(this));
    this.router.get('/get_all_gdo', authMiddleware, this.getAllGDO.bind(this));
    this.router.get('/get_all_aree_canali_combinazioni', authMiddleware, permissionGuard('gdo.gestisci_aree_canali'), this.getAllAreeCanaliECombinazioni.bind(this));
    //scoperta da permissionGuard perchè chiamata solo interna
    this.router.get("/get_all_combinazioni_canale_area", authMiddleware, this.getAllCombinazioniCanaleArea.bind(this));
    this.router.get("/gdo/icona", this.getIcona.bind(this))
    // Nome della GDO dell'utente: la prima voce del breadcrumb (spec interfaccia-operatore)
    this.router.get('/gdo/corrente', authMiddleware, this.getGdoCorrente.bind(this));
    this.router.post(
      '/gdo/icona',
      authMiddleware,
      permissionGuard('gdo.upload_icona'),
      uploadSvgIcon.single('icona'),
      async (req: Request, res: Response) => {
        try {
          const idGDO = req.session?.id_gdo;

          if (!idGDO) {
            this.sendResponse(res, HttpStatusCode.UNAUTHORIZED, { message: 'Sessione non valida' });
            return;
          }

          if (!req.file) {
            this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'File SVG mancante' });
            return;
          }

          const { buffer, mimetype } = req.file;

          if (mimetype !== 'image/svg+xml') {
            this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'Formato SVG non valido' });
            return;
          }

          const motivo = motivoSvgNonValido(buffer.toString('utf-8'));
          if (motivo) {
            this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: `SVG non valido: ${motivo}` });
            return;
          }

          const gdo = await GDO.findByPk(idGDO);
          if (!gdo) {
            this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'GDO non trovata' });
            return;
          }

          // salva i BYTE (Buffer)
          await gdo.update({
            icona_gdo: buffer, // <── BYTE ARRAY
          });

          this.sendResponse(res, HttpStatusCode.OK, { message: 'Icona caricata correttamente' });

        } catch (error: any) {
          this.handleError(res, error);
        }
      }
    );

    //TODO attenzione da questo metodo scaturira poi la gestione multi-gdo da SUPERADMIN
  }


  /**
   * La GDO dell'utente, quella dell'anagrafica o della sessione (come i permessi): id e nome
   * come salvati. null per chi non ha una GDO, così il client mostra la sigla dell'applicazione.
   */
  private async getGdoCorrente(req: Request, res: Response): Promise<void> {
    try {
      const contesto = await leggiContestoAccesso(req, res);
      const gdo = contesto?.idGdo
        ? await GDO.findByPk(contesto.idGdo, { attributes: ['id_gdo', 'nome_gdo'] })
        : null;
      const nome = gdo?.nome_gdo?.trim();
      this.sendResponse(res, HttpStatusCode.OK, gdo && nome ? { id: gdo.id_gdo, nome } : null);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async getIcona(req: Request, res: Response): Promise<void> {
    try {
      const idGDO = req.session?.id_gdo;
      if (!idGDO) {
        this.sendResponse(res, HttpStatusCode.UNAUTHORIZED, { message: 'Sessione non valida' });
        return;
      }

      const gdo = await GDO.findByPk(idGDO);

      if (!gdo || !gdo.icona_gdo) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'Icona non disponibile' });
        return;
      }

      // Restituiamo il buffer SVG con gli header corretti per evitare CORB/CORS
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      // L'SVG caricato puo' contenere script: aperto direttamente nel browser non deve
      // eseguire nulla. Dentro <img> gli script non girano comunque.
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(HttpStatusCode.OK).send(gdo.icona_gdo);

    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getAllCombinazioniCanaleArea(req: Request, res: Response): Promise<void> {
    try {
      const ambito = await ambitoGdoDellaRichiesta(req, res, req.query.idGdo);
      const { combinazioni } = await this.serviceFacade.getAllAreeCanaliECombinazioni(ambito);
      this.sendResponse(res, HttpStatusCode.OK, combinazioni);
    } catch (error) {
      this.handleError(res, error);
    }
  }
  private async getAllGDO(req: Request, res: Response): Promise<void> {
    try {
      const result = await soloDelCliente(res, await this.gdoService.getAllGDO(), gdo => gdo.id);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getAllRuoliGDO(req: Request, res: Response): Promise<void> {
    try {

      const result = await this.gdoService.getAllRuoliGDO();
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }


  private async getGDOById(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const gdo = await this.gdoService.getGDOById(req.params.id);
      if (!gdo) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: "GDO non trovata" });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, gdo);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getGDOByUtenteId(req: Request, res: Response): Promise<void> {
    try {
      const gdo = await this.gdoService.getGDOByUtenteId(req.session.id_utente as string);
      if (!gdo) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: "GDO non trovata" });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, gdo);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getAllAreeCanaliECombinazioni(req: Request, res: Response): Promise<void> {
    try {
      // La GDO del cliente; senza, quella di chi chiede (o quella indicata da chi opera per piu' GDO)
      const cliente = await clienteDaMostrare(res);
      const ambito = cliente ? { idGdo: cliente } : await ambitoGdoDellaRichiesta(req, res, req.query.idGdo);
      const result = await this.serviceFacade.getAllAreeCanaliECombinazioni(ambito);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }



}
