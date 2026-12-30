import axios from 'axios';
import { Request, Response } from 'express';
import 'express-session';
import fs from 'fs';
import multer from 'multer';
import { QueryTypes } from 'sequelize';
import { v4 as uuidv4 } from "uuid";
import { Colorize } from '../../../lib/Colorize';
import { CATEGORIA_ATTIVITA, HttpStatusCode, TIPO_ATTIVITA } from '../../../lib/enums';
import { BadRequestError } from '../../../lib/errors/application/BadRequestError';
import { nomeGiaComposto } from '../../../lib/produzione/nomeKit';
import { isUuid, PERCORSO_API_EDIZIONI } from '../../../lib/sitoWeb/percorsi';
import { emitToClients } from '../../ws-server';
import { BaseController } from '../base/BaseController';
import config from '../config';
import {
  BYTE_PER_LOTTO_ARCHIVIO,
  LISTE_PER_LOTTO_ARCHIVIO,
  uploadMaterialiPubblicazioni,
  uploadOlimpoImages,
  uploadTracciati,
  uploadTracciatiArchivio,
  uploadZipMemory
} from '../config/multerConfig';
import type { IEdizioneWebService } from '../interfaces/IEdizioneWebService';
import { IFileManagementService } from '../interfaces/IFileManagementService';
import { log } from '../logger';
import { authMiddleware, integrationAuthMiddleware } from '../middleware/authMiddleware';
import { EVENTO_DATI_CAMBIATI, type AvvisoDati } from '../middleware/cambioDatiRealtime';
import { routeDeprecata } from '../middleware/routeDeprecata';
import { permissionGuard } from '../middleware/permissionGuard';
import { RuntimeKit, Tracciati } from '../models';

const uploadForzatoImmaginiOlimpo = uploadOlimpoImages;
const processZipInMemory = uploadZipMemory;

import { getService } from '../../core/di/container';
import { TYPES } from '../../core/di/types';
import { IPromoService } from '../interfaces/IPromoService'; // <-- Add this import if not present
import { kitLeggibiliDelleAttivita } from '../utils/kitAttivita';
import { ServerUtils } from '../utils/ServerUtils';
import { roomGdo } from '../utils/socketRooms';
import { verificaRisposta } from '../utils/rispostaServizi';
import { AuditLogService } from '../services/AuditLogService';
import { accodaPerIstanta, salvaListeArchivio } from '../services/AllineamentoIstanta';
import { idGdoCliente } from '../services/configPerGdo';
import { kitMascheraPerId, type KitMascheraConFigli } from '../services/kitMaschera';
import { sitoConfigurato } from '../services/sitoWeb/interruttore';
import { soloImportStorico } from '../middleware/soloImportStorico';
import { sequelize } from '../db/SequelizeConnector';

/** Istanta accetta solo file Excel come tracciati. */
const ESTENSIONE_TRACCIATO = /\.xlsx?$/i;

/** C'e' gia' una notifica dei dati nuovi del kit che nessuno ha letto, nata dopo l'ultimo aggiornamento del sito? */
async function notificaDaLeggere(idKit: string, dal: Date): Promise<boolean> {
  const righe = await sequelize.query(
    `SELECT 1 FROM attivita a
      WHERE a.tipo_attivita = :tipo AND a.meta_attivita->>'idKit' = :idKit AND a.createdat >= :dal
        AND NOT EXISTS (SELECT 1 FROM attivita_utente u
                         WHERE u.id_attivita_attivita_utente = a.id_attivita AND u.letto_attivita_utente)
      LIMIT 1`,
    { replacements: { tipo: TIPO_ATTIVITA.RICHIESTA_WEBPLIANT, idKit, dal }, type: QueryTypes.SELECT }
  );
  return righe.length > 0;
}

/** Promozione e nome leggibile del kit, come nelle altre notifiche; senza nomi il titolo tecnico. */
async function nomeDelKit(idKit: string, maschera: KitMascheraConFigli | null): Promise<string | null> {
  const runtime = maschera ? null : await RuntimeKit.findByPk(idKit, { raw: true });
  const [kit] = await kitLeggibiliDelleAttivita([{
    tipo: TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_AUTOMATICO,
    meta: {
      idPromo: maschera?.idPromo ?? runtime?.id_promo,
      guidIdFormato: maschera?.idFormato ?? runtime?.id_formato,
      guidIdCanale: maschera?.idCanale ?? runtime?.id_canale,
      guidIdArea: maschera?.idArea ?? runtime?.id_area,
    },
  }]);
  return nomeGiaComposto(kit, maschera?.titolo ?? runtime?.titolo);
}

export class FileManagementController extends BaseController {
  private promoService: IPromoService;

  constructor(
    private fileManagementService: IFileManagementService,
  ) {
    super('/api');

  }

  public initializeRoutes(): void {
    this.setupRoutes();
  }

  protected setupRoutes(): void {
    // Upload routes. Autenticazione e permesso vengono verificati PRIMA di multer:
    // una richiesta rifiutata non deve scrivere nulla su disco ne' occupare memoria.
    this.router.post(
      '/invioMaterialeAdFP',
      integrationAuthMiddleware,
      permissionGuard('file.upload_materiale'),
      (req, res, next) => {
        uploadMaterialiPubblicazioni.single('file')(req, res, (err) => {
          if (err instanceof multer.MulterError) {
            return res.status(400).json({ success: false, error: err.code, message: err.message });
          } else if (err) {
            return res.status(500).json({ success: false, error: 'UPLOAD_ERROR', message: err.message });
          }
          next();
        });
      },
      this.invioMaterialeAdFP.bind(this)
    );

    this.router.post('/uploadTracciato/:idPromo', authMiddleware, permissionGuard('file.upload_tracciato'), uploadTracciati.single('file'), this.uploadTracciato.bind(this));
    // Archivio storico (solo dove c'e' l'import da storico): liste in blocco, Istanta si allinea dopo
    this.router.post('/tracciati/archivio', authMiddleware, permissionGuard('file.upload_tracciato'), soloImportStorico, (req: Request, res: Response, next) => {
      uploadTracciatiArchivio.array('files', LISTE_PER_LOTTO_ARCHIVIO)(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          const troppo = err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_FILE_SIZE';
          this.sendResponse(res, troppo ? HttpStatusCode.PAYLOAD_TOO_LARGE : HttpStatusCode.BAD_REQUEST, {
            message: troppo ? `Lotto troppo grande: al massimo ${LISTE_PER_LOTTO_ARCHIVIO} liste e 100 MB` : err.message,
          });
          return;
        }
        if (err) return next(err);
        next();
      });
    }, this.caricaTracciatiArchivio.bind(this));
    this.router.post('/uploadMateriale', authMiddleware, permissionGuard('file.upload_materiale'), uploadMaterialiPubblicazioni.single('file'), this.uploadMateriale.bind(this));
    this.router.post('/uploadKitManuali/:idPromo/:idKit', authMiddleware, permissionGuard('file.upload_kit_manuali'), uploadMaterialiPubblicazioni.array('file'), this.uploadKitManuali.bind(this));
    this.router.post('/replaceFileKitRuntime/:idFile', authMiddleware, permissionGuard('file.sostituisci'), uploadForzatoImmaginiOlimpo.single('file'), this.replaceFileKitRuntime.bind(this));
    this.router.post('/uploadForzatoImmaginiOlimpo', authMiddleware, permissionGuard('file.upload_olympus'), uploadForzatoImmaginiOlimpo.single('file'), this.uploadForzatoImmaginiOlimpo.bind(this));
    this.router.post('/updateImmagineReferenza', authMiddleware, permissionGuard('file.aggiorna_immagine_referenza'), uploadForzatoImmaginiOlimpo.single('file'), this.updateImmagineReferenza.bind(this));
    this.router.post('/updateImmagineGruppoReferenza', authMiddleware, permissionGuard('file.aggiorna_immagine_referenza'), uploadForzatoImmaginiOlimpo.single('file'), this.updateImmagineGruppoReferenza.bind(this));
    this.router.post('/process-rejected-zip', authMiddleware, permissionGuard('file.upload_materiale'), processZipInMemory.single('file'), this.processRejectedZip.bind(this));

    // File listing and retrieval
    // Usato dal kit in produzione e dal download in Tutti i volantini (consultazione)
    this.router.get('/getAllFiles', authMiddleware, permissionGuard(['file.download', 'materiali.scarica']), routeDeprecata, this.getAllFiles.bind(this));
    this.router.put('/get_all_files_documentale', authMiddleware, permissionGuard('file.download'), routeDeprecata, this.getAllFilesDocumentale.bind(this));
    this.router.put('/get_all_contenuti_digitali', authMiddleware, permissionGuard('file.download'), routeDeprecata, this.getAllContenutiDigitali.bind(this));
    this.router.get('/getProprietaMetaFilesRuntime', authMiddleware, permissionGuard('file.download'), routeDeprecata, this.getProprietaMetaFilesRuntime.bind(this));
    this.router.put('/getAllCombinazioniRuntimePDFWebPliant', authMiddleware, permissionGuard('file.download'), this.getAllCombinazioniRuntimePDFWebPliant.bind(this));
    this.router.get('/getContenutoDigitali', authMiddleware, permissionGuard('file.download'), routeDeprecata, this.getContenutoDigitali.bind(this));

    // Download routes
    this.router.get('/downloadPDFVolantino/:id', authMiddleware, permissionGuard('file.download'), this.downloadPDFVolantino.bind(this));
    this.router.post('/downloadKitZip', authMiddleware, permissionGuard('file.download'), this.downloadKitZip.bind(this));
    this.router.post('/downloadPromoZip', authMiddleware, permissionGuard('file.download'), routeDeprecata, this.downloadPromoZip.bind(this));

    this.router.post("/mergeFiles", authMiddleware, permissionGuard('file.merge'), routeDeprecata, this.mergeFiles.bind(this))
  }

  // --- Upload handlers ---

  private async invioMaterialeAdFP(req: Request, res: Response): Promise<void> {
    try {
      const { guidKitRuntime, tipoExport, nomeFile, meta, propagazione, guidPilotaAtteso } = req.body;
      // TASK-2a519749: propagazione e guidPilotaAtteso arrivano da Istanta solo per un kit maschera
      const opzioniMaschera = {
        ...(propagazione !== undefined ? { propagazione } : {}),
        ...(guidPilotaAtteso !== undefined ? { guidPilotaAtteso } : {}),
      };
      const esito = await this.fileManagementService.invioMaterialeAdFP(guidKitRuntime, tipoExport, nomeFile, meta, req.file!, req, opzioniMaschera);
      // TASK-d0adc1d8: per l'export Correggo torna anche la risposta del servizio, cosi' com'e' arrivata
      const rispostaServizio = esito?.rispostaServizio;
      res.status(200).json(rispostaServizio === undefined ? { success: true } : { success: true, rispostaServizio });
      // Istanta ha gia' la sua risposta: il sito web non la rallenta e non la cambia
      void this.avvisaSitoWeb(guidKitRuntime);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  /**
   * Dopo una riesportazione il sito web resta con i dati di prima finche' qualcuno non lo aggiorna: le
   * pagine aperte rileggono lo stato e una notifica lo ricorda. Una sola anche per un kit maschera.
   */
  private async avvisaSitoWeb(idKit: unknown): Promise<void> {
    try {
      const idGdo = await idGdoCliente();
      if (!idGdo || !isUuid(idKit) || !(await sitoConfigurato(idGdo))) return;

      const maschera = await kitMascheraPerId(idKit);
      const kit = await getService<IEdizioneWebService>(TYPES.EdizioneWebService)
        .edizioniDeiKit(maschera ? maschera.figli.map(figlio => figlio.guidIdRuntime) : [idKit]);
      const superate = [...kit.values()].flatMap(({ idGdo: gdoDelKit, impronta, edizione }) =>
        (gdoDelKit === idGdo && edizione && edizione.impronta !== impronta ? [new Date(edizione.creataIl).getTime()] : []));
      if (superate.length === 0) return;

      // segnalaGdoDelCambio vale solo prima della risposta: qui l'avviso alla GDO parte da solo
      const avviso: AvvisoDati = { risorsa: PERCORSO_API_EDIZIONI.slice(1), azione: 'modificato', id: idKit, origine: null };
      emitToClients(EVENTO_DATI_CAMBIATI, avviso, roomGdo(idGdo));

      if (await notificaDaLeggere(idKit, new Date(Math.max(...superate)))) return;
      await ServerUtils.CREA_ATTIVITA(null, TIPO_ATTIVITA.RICHIESTA_WEBPLIANT, CATEGORIA_ATTIVITA.PUBBLICAZIONE, {
        idKit, nome: await nomeDelKit(idKit, maschera),
      });
    } catch (error) {
      log.error('Sito web: avviso dei dati nuovi non inviato', error);
    }
  }

  /**
   * POST /api/tracciati/archivio: fino a 50 liste dell'archivio storico e 100 MB, coi file in
   * `files` e in `liste` (JSON) nome, promo e contesto di ognuno, nello stesso ordine. Si salvano
   * subito in FP e vanno in coda per Istanta; l'esito e' per lista.
   */
  private async caricaTracciatiArchivio(req: Request, res: Response): Promise<void> {
    try {
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (!files.length) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: "files: nessuna lista nel lotto" });
        return;
      }
      if (files.reduce((totale, f) => totale + f.size, 0) > BYTE_PER_LOTTO_ARCHIVIO) {
        this.sendResponse(res, HttpStatusCode.PAYLOAD_TOO_LARGE, { message: `Lotto troppo grande: al massimo ${LISTE_PER_LOTTO_ARCHIVIO} liste e 100 MB` });
        return;
      }
      let voci: unknown;
      try {
        voci = JSON.parse(String(req.body?.liste ?? ''));
      } catch {
        voci = null;
      }
      if (!Array.isArray(voci) || voci.length !== files.length) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: "liste: serve una voce (nomeFile, idPromo, context) per ogni file, nello stesso ordine" });
        return;
      }
      // Il nome viene dalla voce, in UTF-8: multer legge il nome del file come latin1
      const esiti = await salvaListeArchivio(files.map((file, i) => ({
        nomeFile: (voci as Array<Record<string, unknown>>)[i]?.nomeFile as string,
        idPromo: (voci as Array<Record<string, unknown>>)[i]?.idPromo as string,
        context: (voci as Array<Record<string, unknown>>)[i]?.context,
        contenuto: file.buffer,
      })), String(req.session.id_utente));
      for (const esito of esiti) {
        if (esito.esito !== 'caricata') continue;
        AuditLogService.getInstance().entityChanged(req, 'tracciato', 'upload', { type: 'Tracciato', id: esito.id }, {
          tracciatoId: esito.id, fileName: esito.nomeFile, promoId: esito.idPromo, archivio: true,
        });
      }
      this.sendResponse(res, HttpStatusCode.OK, { liste: esiti });
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async uploadTracciato(req: Request<{ idPromo: string }>, res: Response): Promise<void> {
    try {
      log.info(Colorize.bgYellow("==== INIZIO uploadTracciato ====")); log.info(Colorize.bgYellow("==== INIZIO uploadTracciato ===="));
      log.info(Colorize.yellow(`Request params: ${JSON.stringify(req.params)}`));
      log.info(Colorize.yellow(`Request body keys: ${Object.keys(req.body)}`));
      log.info(Colorize.yellow(`Request file: ${req.file ? JSON.stringify({
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        size: req.file.size,
        buffer: req.file.buffer ? `Buffer (${req.file.buffer.length} bytes)` : undefined
      }) : "Nessun file"}`));
      log.info(Colorize.yellow(`Session: ${req.session ? JSON.stringify({
        id_utente: req.session.id_utente,
        tipo_utente: req.session.tipo_utente
      }) : "No session"}`));

      this.promoService = getService(TYPES.PromoService) as IPromoService;
      const promo = await this.promoService.getPromoById(req.params.idPromo);
      if (!this.promoService) {
        // Lazy load promoService from IoC container
        // Avoid circular dependency in constructor
      }
      log.info(Colorize.cyan(`Promo trovata: ${promo ? JSON.stringify({ guid_id: promo.id, nome: promo.nome }) : "Nessuna promo"}`));
      const guidID = uuidv4();
      log.info(Colorize.magenta(`GUID generato per il tracciato: ${guidID}`));

      if (!promo) {
        log.warn(Colorize.red("Promo non trovata"));
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: "Promo non trovata" });
        return;
      }
      if (!req.file) {
        log.warn(Colorize.red("Nessun file caricato"));
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: "Nessun file caricato" });
        return;
      }

      const file = req.file;
      // Un file che non e' Excel Istanta non lo accettera' mai: non si salva e non va in coda
      if (!ESTENSIONE_TRACCIATO.test(file.originalname)) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: "Formato non valido: il tracciato deve essere un file .xls o .xlsx" });
        return;
      }

      // Il nome file del marketing si conserva cosi com'e' (I20-957): l'unicita vale solo nella promo,
      // cosi lo stesso nome puo ripetersi fra promo diverse (es. promo 2025 e 2026)
      log.info(Colorize.blue(`Controllo esistenza file con nome: ${file.originalname} nella promo ${promo.id}`));
      // Basta sapere se esiste: il file del tracciato gia' salvato resta nel database
      const getIfFileExists = await Tracciati.findOne({
        attributes: ['id_tracciati'],
        where: { filename_tracciati: file.originalname, id_promo_tracciati: promo.id }
      });
      if (getIfFileExists) {
        log.warn(Colorize.red("File con stesso nome già presente nella promo"));
        this.sendResponse(res, HttpStatusCode.CONFLICT, { message: "File con stesso nome gia presente nella promo" });
        return;
      }

      // Il file è già in memoria (multer memoryStorage)
      const fileBuffer = file.buffer;
      log.info(Colorize.green(`File buffer ricevuto da multer, size totale: ${fileBuffer.length}`));

      // Parsing del context dal body della request
      log.info(Colorize.blue("Parsing context dal body della request"));
      let contextDaRicevere;
      try {
        contextDaRicevere = JSON.parse(req.body.context);
        log.info(Colorize.green(`Context ricevuto: ${JSON.stringify(contextDaRicevere)}`));
      } catch (err) {
        log.error(Colorize.red(`Errore nel parsing del context: ${err}`));
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: "Context non valido" });
        return;
      }

      // Validazione lunghezza label personalizzata (max 40 caratteri)
      if (Array.isArray(contextDaRicevere)) {
        const labelField = contextDaRicevere.find((c: any) => c.nome_field === "idLabel");
        if (labelField && typeof labelField.user_value === "string" && labelField.user_value.length > 40) {
          log.warn(Colorize.red(`Label personalizzata troppo lunga: ${labelField.user_value.length} caratteri`));
          this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: "La label personalizzata non può superare i 40 caratteri" });
          return;
        }
      }

      // Log dettagli file
      log.info(Colorize.green(`File caricato: ${file.originalname} - ${file.size} bytes`));

      // Preparazione FormData per chiamata esterna
      log.info(Colorize.blue("Preparazione FormData per chiamata esterna"));
      const dataForIstanta = new FormData();
      const blobParts = new Uint8Array(fileBuffer);
      const blob = new Blob([blobParts], { type: file.mimetype });
      dataForIstanta.append("fileContent", blob, file.originalname);
      dataForIstanta.append("guid_id", guidID);
      dataForIstanta.append("idPromo", promo.id);
      dataForIstanta.append("fileName", file.originalname);
      dataForIstanta.append("context", JSON.stringify(contextDaRicevere));

      // Nei log solo dimensione ed esito: il contenuto del tracciato e il contesto restano fuori
      log.info('Invio del tracciato a Istanta', { idPromo: promo.id, byte: fileBuffer.length });
      const result = await ServerUtils.sendToFicoApiAxiosUploadTracciato<any>(
        req,
        dataForIstanta,
      );
      log.info('Risposta di Istanta al tracciato', { idPromo: promo.id, status: result.status, motivo: result.motivo });

      // Istanta risponde 200 anche quando rifiuta il tracciato: vale solo esito true. Se non lo
      // accetta, o non risponde, il tracciato si salva lo stesso e va in coda: l'allineamento lo
      // rimanda da solo, e dalla promo lo si rimanda o se ne corregge il contesto.
      let rifiutoIstanta: string | null = null;
      try {
        verificaRisposta(result, 'ISTANTA', '/FicoProcess/uploadTracciato', (d) => d?.esito === true);
      } catch (error) {
        rifiutoIstanta = error instanceof Error ? error.message : String(error);
        log.warn('Tracciato non accettato da Istanta: salvato in FP e messo in coda', { idPromo: promo.id, motivo: rifiutoIstanta });
      }

      // Salvataggio tracciato nel database, con la coda per Istanta nella stessa transazione
      log.info(Colorize.bgGreen("Salvataggio tracciato nel database"));
      const resultTracciatoSalvato = await sequelize.transaction(async (transaction) => {
        const salvato = await Tracciati.create({
          id_tracciati: guidID,
          id_promo_tracciati: promo.id,
          filename_tracciati: file.originalname,
          blobfile_tracciati: fileBuffer,
          context_tracciati: contextDaRicevere,
          // Chi l'ha caricato: lo mostra la scheda del tracciato (spec "Autore e date del tracciato")
          caricato_da: req.session.id_utente ? String(req.session.id_utente) : null,
          createdat: new Date(),
          updatedat: new Date()
        }, { transaction });
        if (rifiutoIstanta) {
          await accodaPerIstanta([{ idTracciato: guidID, idUtente: String(req.session.id_utente), motivo: rifiutoIstanta }], transaction);
        }
        return salvato;
      });
      log.info(Colorize.green(`Tracciato salvato: ${JSON.stringify({
        id_tracciati: resultTracciatoSalvato.id_tracciati,
        id_promo_tracciati: resultTracciatoSalvato.id_promo_tracciati,
        filename_tracciati: resultTracciatoSalvato.filename_tracciati
      })}`));

      // Non serve rimuovere file temporanei, multer memoryStorage

      // Nel Registro Audit resta chi ha caricato il tracciato: l'attivita' qui sotto scade dopo 30 giorni.
      AuditLogService.getInstance().entityChanged(req, 'tracciato', 'upload', { type: 'Tracciato', id: resultTracciatoSalvato.id_tracciati }, {
        tracciatoId: resultTracciatoSalvato.id_tracciati,
        fileName: resultTracciatoSalvato.filename_tracciati,
        promoId: promo.id,
        nomePromo: promo.nome
      });

      if (rifiutoIstanta) {
        // L'attivita' di import la registra l'allineamento quando Istanta lo accetta
        this.sendResponse(res, HttpStatusCode.ACCEPTED, {
          ...resultTracciatoSalvato.toJSON(),
          istanta: { stato: 'errore', errore: rifiutoIstanta, tentativi: 1 },
        });
        return;
      }

      if (req.session.id_utente) {
        log.info(Colorize.blue(`Chiamata CRE_ATTIVITA per utente: ${req.session.id_utente}`));
        await ServerUtils.CREA_ATTIVITA(
          req.session.id_utente,
          TIPO_ATTIVITA.IMPORT_TRACCIATO,
          CATEGORIA_ATTIVITA.PRODUZIONE,
          {
            id: resultTracciatoSalvato.id_tracciati,
            nome: resultTracciatoSalvato.filename_tracciati,
            idPromo: resultTracciatoSalvato.id_promo_tracciati,
            fileName: resultTracciatoSalvato.filename_tracciati,
            context: resultTracciatoSalvato.context_tracciati
          });
      } else {
        log.warn(Colorize.yellow("Sessione utente non presente, CRE_ATTIVITA non chiamata"));
      }

      log.info(Colorize.bgGreen("==== FINE uploadTracciato: invio risposta CREATED ====")); log.info(Colorize.bgGreen("==== FINE uploadTracciato: invio risposta CREATED ===="));
      this.sendResponse(res, HttpStatusCode.CREATED, resultTracciatoSalvato);
    } catch (error: any) {
      log.error(Colorize.bgRed(`Errore in uploadTracciato: ${error}`)); log.error(Colorize.bgRed(`Errore in uploadTracciato: ${error}`));
      // Non serve rimuovere file temporanei, multer memoryStorage
      this.handleError(res, error);
    }
  }

  private async uploadMateriale(req: Request, res: Response): Promise<void> {
    try {
      if (!req.file) {
        throw new BadRequestError({ message: "Nessun file caricato", i18nKey: 'errors.noFileUploaded' });
      }
      const result = await this.fileManagementService.uploadMateriale(req.file, req.body, req);
      this.sendResponse(res, HttpStatusCode.CREATED, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async uploadKitManuali(req: Request<{ idPromo: string; idKit: string }>, res: Response): Promise<void> {
    try {
      const { idPromo, idKit } = req.params;
      const files = req.files as Express.Multer.File[];
      let metadata;
      try {
        metadata = JSON.parse(req.body.metadata);
      } catch {
        // Il service non viene chiamato: i temporanei caricati da multer vanno rimossi qui
        await Promise.all((files ?? []).map(f => fs.promises.rm(f.path, { force: true })));
        throw new BadRequestError({ message: 'Metadati dei file non validi' });
      }
      const result = await this.fileManagementService.uploadKitManuali(idPromo, idKit, files, metadata, req);
      this.sendResponse(res, HttpStatusCode.CREATED, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async replaceFileKitRuntime(req: Request<{ idFile: string }>, res: Response): Promise<void> {
    try {
      const { idFile } = req.params;
      if (!req.file) {
        throw new BadRequestError({ message: 'Nessun file fornito per la sostituzione.' });
      }
      const result = await this.fileManagementService.replaceFileKitRuntime(idFile, req.file, req);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async uploadForzatoImmaginiOlimpo(req: Request, res: Response): Promise<void> {
    try {
      if (!req.file) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'No file uploaded' });
        return;
      }
      const result = await this.fileManagementService.uploadForzatoImmaginiOlimpo(req.file, req.body.guidId, req);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async updateImmagineReferenza(req: Request, res: Response): Promise<void> {
    try {
      if (!req.file) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'No file uploaded' });
        return;
      }
      const result = await this.fileManagementService.updateImmagineReferenza(req.file, req.body, req);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async updateImmagineGruppoReferenza(req: Request, res: Response): Promise<void> {
    try {
      if (!req.file) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'No file uploaded' });
        return;
      }
      const result = await this.fileManagementService.updateImmagineGruppoReferenza(req.file, req.body, req);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async processRejectedZip(req: Request, res: Response): Promise<void> {
    try {
      if (!req.file) {
        throw new BadRequestError({ message: 'Nessun file ZIP caricato.' });
      }
      const rejectedFiles = JSON.parse(req.body.rejectedFiles);
      const zipBuffer = req.file.buffer;
      const results = await this.fileManagementService.processRejectedZip(zipBuffer, rejectedFiles);
      this.sendResponse(res, HttpStatusCode.OK, results);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  // --- File listing handlers ---

  private async getAllFiles(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.fileManagementService.getAllFiles(req.query.id as string);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getAllFilesDocumentale(req: Request, res: Response): Promise<void> {
    try {
      const page = parseInt(req.body.page as string) || 1;
      const pageSize = parseInt(req.body.pageSize as string) || 10;
      const filters = req.body.filters as {
        idArea?: string;
        idCanale?: string;
        idTipoExport?: string;
        idFormato?: string;
        idPuntoVendita?: string;
        idLavorazione?: string;
        idCombinazione?: string;
        nome?: string;
      };
      const metadataFilter = req.body.metadataFilter as { field: string; value: string } | undefined;
      const result = await this.fileManagementService.getAllFilesDocumentale(page, pageSize, filters, metadataFilter);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getAllContenutiDigitali(req: Request, res: Response): Promise<void> {
    try {
      const metadataFilter = req.body.metadataFilter as { field: string; value: string } | undefined;
      const result = await this.fileManagementService.getAllContenutiDigitali(req.body.page, req.body.pageSize, req.body.filters, metadataFilter);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getProprietaMetaFilesRuntime(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.fileManagementService.getProprietaMetaFilesRuntime(req.query.id as string);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getAllCombinazioniRuntimePDFWebPliant(req: Request, res: Response): Promise<void> {
    try {
      const { idArea, idCanale, idsKitDesign, idsTipiDiExport } = req.body;
      const result = await this.fileManagementService.getAllCombinazioniRuntimePDFWebPliant(idArea, idCanale, idsKitDesign, idsTipiDiExport);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getContenutoDigitali(_req: Request, res: Response): Promise<void> {
    try {
      const result = await this.fileManagementService.getContenutoDigitali();
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  // --- Download handlers ---

  private async downloadPDFVolantino(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { fileName } = req.query;

      if (!id) {
        return this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { error: 'ID del PDF richiesto' });
      }

      const pdfUrl = `${config.OLYMPUS_IP_ADDRESS}/materiali/getMaterialePDF?id=${id}`;
      const response = await axios.get(pdfUrl, {
        responseType: 'stream',
        timeout: 30000,
        validateStatus: (status) => status < 500,
      });

      if (response.status !== 200) {
        return this.sendResponse(res, HttpStatusCode.NOT_FOUND, { error: 'PDF non trovato sul server remoto' });
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName || 'volantino.pdf'}"`);

      response.data.on('error', (streamError: Error) => {
        console.error('Errore durante lo streaming del PDF:', streamError);
        if (!res.headersSent) {
          this.sendResponse(res, HttpStatusCode.INTERNAL_SERVER_ERROR, { error: 'Errore durante il trasferimento del file' });
        }
      });

      response.data.pipe(res);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async downloadKitZip(req: Request, res: Response): Promise<void> {
    try {
      const { lavorazioneId, files } = req.body;
      if (!lavorazioneId || !files || !Array.isArray(files) || files.length === 0) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { error: 'Missing lavorazioneId or files' });
        return;
      }
      const zipBuffer = await this.fileManagementService.downloadFilesAsZip(files);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="kit_${lavorazioneId}.zip"`);
      res.send(zipBuffer);
    } catch (error) {
      console.error('Errore nella creazione dello ZIP:', error);
      if (!res.headersSent) {
        this.handleError(res, error as Error);
      }
    }
  }

  private async downloadPromoZip(req: Request, res: Response): Promise<void> {
    try {
      const { promoId, promoName, files } = req.body;
      if (!promoId || !files || !Array.isArray(files) || files.length === 0) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { error: 'Missing promoId or files' });
        return;
      }
      const zipBuffer = await this.fileManagementService.downloadPromoFilesAsZip(files, promoName || promoId);
      const safePromoName = (promoName || promoId).replace(/[<>:"/\\|?*]/g, '_');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${safePromoName}.zip"`);
      res.send(zipBuffer);
    } catch (error) {
      console.error('Errore nella creazione dello ZIP della promo:', error);
      if (!res.headersSent) {
        this.handleError(res, error as Error);
      }
    }
  }


  private async mergeFiles(req: Request, res: Response): Promise<void> {
    try {
      const { files } = req.body as {
        files: Array<{
          id?: string;
          nome: string;
          id_olimpo_cloud: string;
          url_download?: string;
        }>;
      };

      if (!Array.isArray(files) || files.length < 2) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, {
          success: false,
          message: "Seleziona almeno 2 file per l'unione."
        });
        return;
      }

      this.sendResponse(res, HttpStatusCode.NOT_IMPLEMENTED, {
        success: false,
        message: 'mergePDF non ancora implementato. Endpoint pronto per futura integrazione API.'
      });
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }
}
