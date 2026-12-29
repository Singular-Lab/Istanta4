import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { HttpStatusCode } from '../../../lib/enums';
import { gdoAnagraficaPerRichiesta, gdoPerSalvataggio } from '../accessi/gdoAnagrafica';
import { BaseController } from '../base/BaseController';
import config from '../config';
import { ICombinazioneAreeCanaliService } from '../interfaces/ICombinazioneAreeCanaliService';
import { authMiddleware } from '../middleware/authMiddleware';
import { permissionGuard } from '../middleware/permissionGuard';
import { rinnovaVersioneAnagrafica } from '../services/cacheConsultazione';
import { ServerUtils } from '../utils/ServerUtils';
import { scriviSuIstanta } from '../utils/istanta';
export class CombinazioneAreeCanaliController extends BaseController {
  protected setupRoutes(): void {
    this.initializeRoutes();
  }
  private combinazioneService: ICombinazioneAreeCanaliService;

  constructor(combinazioneService: ICombinazioneAreeCanaliService) {
    super('/api');
    this.combinazioneService = combinazioneService;
    this.initializeRoutes();
  }

  public initializeRoutes(): void {
    this.router.get('/all_combinazion_for_gdo', authMiddleware, permissionGuard('gdo.gestisci_aree_canali'), this.getAllCombinazioniForGDO.bind(this));
    this.router.put('/ACPV/setCombinazione', authMiddleware, permissionGuard('gdo.gestisci_aree_canali'), this.setCombinazione.bind(this));
    this.router.delete('/ACPV/deleteCombinazione/:guidID', authMiddleware, permissionGuard('gdo.gestisci_aree_canali'), this.deleteCombinazione.bind(this));
  }

  private async getAllCombinazioniForGDO(req: Request, res: Response): Promise<void> {
    try {
      const idGDO = await gdoAnagraficaPerRichiesta(req, res);
      if (!idGDO) {
        res.status(HttpStatusCode.BAD_REQUEST).json({ message: "GDO non specificata" });
        return;
      }

      const combinazioni = await this.combinazioneService.getAllCombinazioniForGDOReworked(idGDO);
      res.status(HttpStatusCode.OK).json(combinazioni);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async setCombinazione(req: Request, res: Response): Promise<void> {
    try {
      const corpo = req.body as { guidID: string, guidIDCanale: string, guidIDArea: string, enabled: unknown, idGDO: string };
      // La pagina mandava "true"/"false" come testo e "false" valeva attiva: un testo si legge, il resto come prima
      const enabled = typeof corpo.enabled === 'string'
        ? ['true', '1'].includes(corpo.enabled.trim().toLowerCase())
        : Boolean(corpo.enabled);
      const data = { ...corpo, enabled };
      const nuova = !data.guidID;

      if (!data.guidID) {
        data.guidID = uuidv4();
      }

      const gdoEsistente = nuova ? null : await this.combinazioneService.getGdoDellaCombinazione(data.guidID);
      data.idGDO = await gdoPerSalvataggio(req, res, { richiesta: data.idGDO, esistente: gdoEsistente });
      const dataPerIstanta: {
        guidID: string;
        guidIDCanale: string;
        guidIDArea: string;
        enabled: boolean;
        idGDO: string;
      } = {
        guidID: data.guidID,
        guidIDCanale: data.guidIDCanale,
        guidIDArea: data.guidIDArea,
        enabled: data.enabled,
        idGDO: data.idGDO
      }
      if (req.headers['authorization']) {
        const resultCombinazione = await this.combinazioneService.createCombinazione(data);
        await rinnovaVersioneAnagrafica();

        // Determina se è una creazione o un aggiornamento
        const isUpdate = data.guidID && data.guidID !== '';
        const statusCode = isUpdate ? HttpStatusCode.OK : HttpStatusCode.CREATED;
        const message = isUpdate ? 'Combinazione aggiornata con successo' : 'Combinazione creata con successo';

        res.status(statusCode).json({
          esito: true,
          error: "",
          message,
          isUpdate,
          data: resultCombinazione
        });
        return;
      }

      // Anche una combinazione con un canale o un'area proxy va a Istanta, come le altre
      await scriviSuIstanta(req, '/ACPV/setCombinazione', 'PUT', dataPerIstanta);

      const resultCombinazione = await this.combinazioneService.createCombinazione(data);
      await rinnovaVersioneAnagrafica();

      const isUpdate = !nuova;
      const statusCode = isUpdate ? HttpStatusCode.OK : HttpStatusCode.CREATED;
      const message = isUpdate ? 'Combinazione aggiornata con successo' : 'Combinazione creata con successo';

      res.status(statusCode).json({
        ...resultCombinazione,
        esito: true,
        error: "",
        message,
        isUpdate,
        data: resultCombinazione
      });

    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async deleteCombinazione(req: Request<{ guidID: string }>, res: Response): Promise<void> {
    try {
      const { guidID } = req.params;

      await scriviSuIstanta(req, `/ACPV/eliminaCombinazione/${guidID}`, 'DELETE', undefined);

      const success = await this.combinazioneService.deleteCombinazione(guidID);
      if (success) {
        await rinnovaVersioneAnagrafica();
        res.status(HttpStatusCode.OK).json({ esito: true, error: "" });
      } else {
        res.status(HttpStatusCode.INTERNAL_SERVER_ERROR).json({
          message: "Errore durante l'eliminazione della combinazione"
        });
      }
    } catch (error) {
      this.handleError(res, error);
    }
  }
}
