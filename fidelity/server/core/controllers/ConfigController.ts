import CleanCSS from 'clean-css';
import { Request, Response } from 'express';
import 'express-session';
import path from 'path';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';
import { HttpStatusCode, TIPO_UTENTI } from '../../../lib/enums';
import { BadRequestError, ExternalApiError, ForbiddenError } from '../../../lib/errors';
import { AvvisoManutenzione, Dashboard, Funzionalita, RegoleMenabo } from '../../../lib/types';
import { emitToClients } from '../../ws-server';
import { gdoOperativaPerRichiesta } from '../accessi/contestoAccesso';
import { BaseController } from '../base/BaseController';
import config from '../config';
import {
  FILE_SIZE_LIMITS,
  createMimeFilter,
  createUpload
} from '../config/multerConfig';
import { inviaFormDataAOlimpo } from '../http/olimpo';
import { IConfigService } from '../interfaces/IConfigService';
import { log } from '../logger';
import { authMiddleware } from '../middleware/authMiddleware';
import { routeDeprecata } from '../middleware/routeDeprecata';
import { jsonGrande } from '../middleware/jsonGrande';
import { permissionGuard } from '../middleware/permissionGuard';
import { PERMESSI } from '../../../lib/accessi/catalogo';
import { AuditLogService } from '../services/AuditLogService';
import { idGdoCliente } from '../services/configPerGdo';
import { ServerUtils } from '../utils/ServerUtils';
import { isUrlOlimpo, urlOlimpo } from '../utils/urlOlimpo';

// Mapping for modalita tipi di export
const modalitaTipiDiExportReverseMapping: { [key: string]: string } = {
  'SINGOLO': 'S',
  'MULTIPLO': 'M'
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Il CSS viene minificato e salvato nella configurazione: resta in memoria, mai su disco
const uploadCss = createUpload({
  fileSize: FILE_SIZE_LIMITS.MEDIUM,
  fileFilter: createMimeFilter(['text/css'], 'Formato file non valido. Solo CSS accettato.')
});

export class ConfigController extends BaseController {
  constructor(private configService: IConfigService) {
    super('/api');
  }

  protected setupRoutes(): void {
    this.router.get('/getStiliToText', this.getStiliToText.bind(this));
    this.router.get('/get_config', this.get_config.bind(this));
    this.router.post('/saveConfig', authMiddleware, permissionGuard('impostazioni.modifica_generali'), routeDeprecata, this.saveConfig.bind(this));
    this.router.post('/caricaStiliInConfig', authMiddleware, permissionGuard('impostazioni.modifica_generali'), uploadCss.single('file'), this.caricaStiliInConfig.bind(this));
    this.router.get('/getConfigWebPliantFromVolantino', this.getConfigWebPliantFromVolantino.bind(this));
    this.router.get('/getColorGDO', this.getColorGDO.bind(this));
    this.router.post('/saveWebpliantConfig', authMiddleware, permissionGuard('impostazioni.modifica_generali'), jsonGrande, this.saveWebpliantConfig.bind(this));
    this.router.post('/saveDashBoardConfig', authMiddleware, permissionGuard(PERMESSI.SISTEMA.CONFIGURAZIONE), routeDeprecata, this.saveDashBoardConfig.bind(this));
    this.router.get('/getDashBoardConfig', authMiddleware, routeDeprecata, this.getDashBoardConfig.bind(this));
    this.router.get('/getPluginRegistry', authMiddleware, permissionGuard('api.gestisci_plugin'), routeDeprecata, this.getPluginRegistry.bind(this));
    this.router.get('/getFlyerInsightsConfig', authMiddleware, permissionGuard('materiali.visualizza'), this.getFlyerInsightsConfig.bind(this));
    this.router.get('/avviso-manutenzione', authMiddleware, this.getAvvisoManutenzione.bind(this));
    this.router.post('/avviso-manutenzione', authMiddleware, permissionGuard(PERMESSI.SISTEMA.MANUTENZIONE), this.saveAvvisoManutenzione.bind(this));
    this.router.delete('/avviso-manutenzione', authMiddleware, permissionGuard(PERMESSI.SISTEMA.MANUTENZIONE), this.deleteAvvisoManutenzione.bind(this));
    // Le regole servono al menabò della promozione e alle impostazioni di produzione
    this.router.get('/regole-menabo', authMiddleware, permissionGuard(['promo.visualizza', 'impostazioni.visualizza']), this.getRegoleMenabo.bind(this));
    this.router.post('/regole-menabo', authMiddleware, permissionGuard('impostazioni.modifica_generali'), this.saveRegoleMenabo.bind(this));
    this.router.delete('/regole-menabo', authMiddleware, permissionGuard('impostazioni.modifica_generali'), this.deleteRegoleMenabo.bind(this));
    // Funzioni opzionali della GDO operativa: Superadmin e Agenzia possono indicarne un'altra con ?gdo=
    this.router.get('/funzionalita', authMiddleware, this.getFunzionalita.bind(this));
    this.router.put('/funzionalita', authMiddleware, permissionGuard('impostazioni.modifica_generali'), this.saveFunzionalita.bind(this));
  }

  private async get_config(req: Request, res: Response): Promise<void> {
    try {
      const config = await this.configService.get_config();
      // Senza sessione la chiedono solo le pagine pubbliche di WebPliant: dashboard, regole
      // del menabo', funzionalita' e avvisi restano a chi ha fatto l'accesso
      const risposta = req.session?.id_utente ? config : { webpliant: config.webpliant, color: config.color };
      this.sendResponse(res, HttpStatusCode.OK, risposta);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async saveConfig(req: Request, res: Response): Promise<void> {
    try {
      const config = req.body;
      const result = await this.configService.saveConfig(config);
      AuditLogService.getInstance().configurationChanged(req, 'config', 'save');
      this.sendResponse(res, HttpStatusCode.OK, { message: "Configurazione salvata con successo", result });
    } catch (error: any) {
      this.handleError(res, error);
    }
  }
  private async saveDashBoardConfig(req: Request, res: Response): Promise<void> {
    try {
      // Leggi il ruolo target dal body (quale dashboard si sta salvando)
      const { dashboard, role } = req.body as { dashboard: Dashboard; role: TIPO_UTENTI };

      if (!role) {
        throw new BadRequestError({
          message: 'Il ruolo target è obbligatorio per salvare la dashboard'
        });
      }

      const result = await this.configService.saveDashBoardConfig(dashboard, role);
      this.sendResponse(res, HttpStatusCode.OK, { message: `Configurazione dashboard per ${role} salvata con successo`, result });
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async caricaStiliInConfig(req: Request, res: Response): Promise<void> {
    try {
      const file = req.file;
      const id = req.body.id;
      if (!file) {
        throw new BadRequestError({
          message: "File non trovato"
        });
      }
      if (file.mimetype !== "text/css") {
        throw new BadRequestError({
          message: "Formato file non valido"
        });
      }
      const minified = ServerUtils.minifyCSS(file.buffer.toString('utf8'));
      await this.configService.caricaStiliInConfig(id, minified);
      res.status(HttpStatusCode.OK).json({ message: "File elaborato e cancellato con successo" });
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getConfigWebPliantFromVolantino(req: Request, res: Response): Promise<void> {
    try {
      const config = await this.configService.getConfigWebPliantFromVolantino();
      this.sendResponse(res, HttpStatusCode.OK, config);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getStiliToText(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.configService.getStiliToText();
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }
  private async getColorGDO(req: Request, res: Response): Promise<void> {
    try {
      const color = await this.configService.getColoreDaStile();
      res.status(HttpStatusCode.OK).json(color);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async saveWebpliantConfig(req: Request, res: Response): Promise<void> {
    try {
      let configWebpliant = req.body;
      if (typeof configWebpliant === "string") {
        configWebpliant = JSON.parse(configWebpliant);
      }

      if (configWebpliant.webpliant?.data_fields_refs) {
        log.debug('data_fields_refs ricevuti', { data_fields_refs: configWebpliant.webpliant.data_fields_refs });
      }
      if (configWebpliant.webpliant.css_text) {
        const minified = new CleanCSS().minify(configWebpliant.webpliant.css_text).styles;
        configWebpliant.webpliant.css_text = minified;
      }
      const regexBase64 = /^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{2}==)?$/;

      // Un esito negativo di Olympus interrompe il salvataggio: la config non deve puntare a immagini mai caricate
      const verificaEsitoOlympus = (risposta: { esito: boolean, error: string }) => {
        if (!risposta.esito) {
          // Il testo grezzo di Olympus resta nella cause (log), non nel messaggio al client
          throw new ExternalApiError({
            message: "Olympus non ha caricato l'immagine della configurazione Webpliant",
            service: 'OLYMPUS',
            endpoint: '/foto/updateFotoPathWeb',
            cause: new Error(risposta.error || 'esito false')
          });
        }
      };

      // Spec gestione-file-caricati: i caricamenti su Olimpo portano il passaporto dell'utente
      const autorizzazioneOlimpo = ServerUtils.autorizzazioneOlimpoAlBisogno(req);

      for (const logo of configWebpliant.webpliant.logo_header) {
        // La regex accetta anche la stringa vuota: senza contenuto non si carica nulla
        if (logo.base64 && regexBase64.test(logo.base64) && !logo.url) {
          const formData = new FormData();
          const bufferIconaHeader = Buffer.from(logo.base64, 'base64');
          const blobIcona = new Blob([bufferIconaHeader], { type: 'image/png' });
          formData.append('file', blobIcona, `${uuidv4()}.png`);
          formData.append('id', "");
          const result = await inviaFormDataAOlimpo<{ esito: boolean, guidId: string, error: string }>(
            '/foto/updateFotoPathWeb',
            formData,
            await autorizzazioneOlimpo()
          );
          verificaEsitoOlympus(result.data);
          logo.url = urlOlimpo('/foto/getThumbNailOnDemand', { guidId: result.data.guidId });
        }
      }

      if (configWebpliant.webpliant.icona_pagina && regexBase64.test(configWebpliant.webpliant.icona_pagina)) {
        const formData = new FormData();
        const bufferIconaFavicon = Buffer.from(configWebpliant.webpliant.icona_pagina, 'base64');
        const blobIcona = new Blob([bufferIconaFavicon], { type: 'image/x-icon' });
        formData.append('file', blobIcona, `${uuidv4()}.ico`);
        formData.append('id', "");
        const result = await inviaFormDataAOlimpo<{ esito: boolean, guidId: string, error: string }>(
          '/foto/updateFotoPathWeb',
          formData,
          await autorizzazioneOlimpo()
        );
        verificaEsitoOlympus(result.data);
        configWebpliant.webpliant.icona_pagina = result.data.guidId;
      } else if (isUrlOlimpo(configWebpliant.webpliant.icona_pagina)) {
        // Il frontend rimanda l'URL ricevuto da get_config (assoluto o /olimpo/...): si salva il GUID
        const url = new URL(configWebpliant.webpliant.icona_pagina, 'http://fidelity.invalid');
        configWebpliant.webpliant.icona_pagina = url.searchParams.get("guidId") || "";
      }

      const result = await this.configService.saveConfigWebPliantFromVolantino(configWebpliant, configWebpliant._id);
      res.status(HttpStatusCode.OK).json({ message: "Configurazione salvata con successo", result });
    } catch (error: any) {
      this.handleError(res, error);
    }
  }
  private async getDashBoardConfig(req: Request, res: Response): Promise<void> {
    try {
      // Leggi il ruolo dalla query string, default al ruolo dell'utente loggato
      const role = (req.query.role as TIPO_UTENTI) || req.session.tipo_utente;

      if (!role) {
        throw new BadRequestError({
          message: 'Ruolo non specificato'
        });
      }

      const config = await this.configService.getDashBoardConfig(role);
      this.sendResponse(res, HttpStatusCode.OK, config);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  /** La configurazione degli insight della GDO operativa (superadmin e agenzia: ?gdo=, altrimenti quella dell'installazione). */
  private async getFlyerInsightsConfig(req: Request, res: Response): Promise<void> {
    try {
      const idGdo = (await gdoOperativaPerRichiesta(req, res, req.query.gdo)) ?? (await idGdoCliente());
      const config = await this.configService.getFlyerInsightsConfig(idGdo);
      this.sendResponse(res, HttpStatusCode.OK, config);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getPluginRegistry(req: Request, res: Response): Promise<void> {
    try {
      const pluginRegistry = await this.configService.getPluginRegistry();
      this.sendResponse(res, HttpStatusCode.OK, pluginRegistry);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getAvvisoManutenzione(_req: Request, res: Response): Promise<void> {
    try {
      const avviso = await this.configService.getAvvisoManutenzione();
      this.sendResponse(res, HttpStatusCode.OK, avviso);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async saveAvvisoManutenzione(req: Request, res: Response): Promise<void> {
    try {
      const avviso = req.body as AvvisoManutenzione;
      await this.configService.saveAvvisoManutenzione(avviso);
      emitToClients('avviso_manutenzione', avviso);
      AuditLogService.getInstance().configurationChanged(req, 'maintenance_alert', 'set');
      this.sendResponse(res, HttpStatusCode.OK, { message: "Avviso di manutenzione attivato" });
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async deleteAvvisoManutenzione(req: Request, res: Response): Promise<void> {
    try {
      await this.configService.saveAvvisoManutenzione(null);
      emitToClients('avviso_manutenzione', null);
      AuditLogService.getInstance().configurationChanged(req, 'maintenance_alert', 'clear');
      this.sendResponse(res, HttpStatusCode.OK, { message: "Avviso di manutenzione rimosso" });
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getRegoleMenabo(_req: Request, res: Response): Promise<void> {
    try {
      const regole = await this.configService.getRegoleMenabo();
      this.sendResponse(res, HttpStatusCode.OK, regole);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async saveRegoleMenabo(req: Request, res: Response): Promise<void> {
    try {
      const regole = req.body as RegoleMenabo;
      await this.configService.saveRegoleMenabo(regole);
      AuditLogService.getInstance().configurationChanged(req, 'regole_menabo', 'set');
      this.sendResponse(res, HttpStatusCode.OK, { message: "Regole menabò salvate" });
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getFunzionalita(req: Request, res: Response): Promise<void> {
    try {
      const idGdo = await gdoOperativaPerRichiesta(req, res, req.query.gdo);
      const funzionalita = await this.configService.getFunzionalita(idGdo);
      this.sendResponse(res, HttpStatusCode.OK, funzionalita);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async saveFunzionalita(req: Request, res: Response): Promise<void> {
    try {
      const { momenti, menabo, gdo } = (req.body ?? {}) as Partial<Funzionalita> & { gdo?: string };
      if (typeof momenti !== 'boolean' || typeof menabo !== 'boolean') {
        throw new BadRequestError({ message: 'momenti e menabo devono essere true o false' });
      }
      const idGdo = await gdoOperativaPerRichiesta(req, res, gdo);
      if (!idGdo) {
        throw new BadRequestError({ message: 'Nessuna GDO su cui salvare le funzionalità' });
      }
      const funzionalita = await this.configService.saveFunzionalita(idGdo, { momenti, menabo });
      AuditLogService.getInstance().configurationChanged(req, 'funzionalita', 'set', { idGdo, ...funzionalita });
      this.sendResponse(res, HttpStatusCode.OK, funzionalita);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async deleteRegoleMenabo(req: Request, res: Response): Promise<void> {
    try {
      await this.configService.saveRegoleMenabo(null);
      AuditLogService.getInstance().configurationChanged(req, 'regole_menabo', 'clear');
      this.sendResponse(res, HttpStatusCode.OK, { message: "Regole menabò rimosse" });
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

}
