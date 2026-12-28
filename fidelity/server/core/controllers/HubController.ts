import { Request, Response } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import { encryptString } from '../../../lib/encryption';
import { HttpStatusCode, TIPO_UTENTI } from '../../../lib/enums';
import { ExternalApiError, ForbiddenError } from '../../../lib/errors';
import { percorsoVolantini } from '../../../lib/consultazione/periodi';
import type { CodiciCollegamentoVolantini, IAgenziaLib } from '../agenzia_lib/types';
import { BaseController } from '../base/BaseController';
import config from '../config';
import { uploadHubServiceDocuments, uploadHubServiceVideos } from '../config/multerConfig';
import type { IAuthProviderService } from '../interfaces/IAuthProviderService';
import type { IHubNewsService } from '../interfaces/IHubNewsService';
import type { IHubServiceService } from '../interfaces/IHubServiceService';
import type { IMenuService } from '../interfaces/IMenuService';
import type { IOidcService, OidcUserClaims } from '../interfaces/IOidcService';
import type { IUserService } from '../interfaces/IUserService';
import { log } from '../logger';
import { authMiddleware } from '../middleware/authMiddleware';
import { authRateLimiter } from '../middleware/rateLimiter';
import { ambitoGdoDellaRichiesta, leggiContestoAccesso } from '../accessi/contestoAccesso';
import { apriSessioneEsterna, redirectErroreAccessoEsterno } from '../accessi/sessioneEsterna';
import { motivoRifiutoAccesso } from '../services/authProviders/configurazioneProvider';
import { permissionGuard } from '../middleware/permissionGuard';
import { PERMESSI } from '../../../lib/accessi/catalogo';
import type { AuthProvider } from '../models/auth_provider';
import type { IAuthProviderRepository } from '../repositories/AuthProviderRepository';
import { AuditLogService } from '../services/AuditLogService';
import { calculateSessionTimeout } from '../session';
import { buildHubUserContext, type HubUserContext } from '../services/hubRoleUtils';
import { ServerUtils } from '../utils/ServerUtils';
import { urlOlimpo } from '../utils/urlOlimpo';
import { verifyAccessoServizioParams } from '../utils/accessoServizioLink';
import { invalidaPassaporto } from '../http/cachePassaporti';

function createSingleFileUploadMiddleware(
  upload: ReturnType<typeof uploadHubServiceDocuments.single>
) {
  return (req: Request, res: Response, next: (error?: unknown) => void) => {
    upload(req, res, (error) => {
      if (error instanceof multer.MulterError) {
        res.status(HttpStatusCode.BAD_REQUEST).json({
          success: false,
          error: error.code,
          message: error.message,
        });
        return;
      }

      if (error) {
        res.status(HttpStatusCode.BAD_REQUEST).json({
          success: false,
          error: 'UPLOAD_ERROR',
          message: error instanceof Error ? error.message : 'Upload non riuscito',
        });
        return;
      }

      next();
    });
  };
}

function deriveAssetTitle(fileName: string): string {
  const baseName = path.basename(fileName, path.extname(fileName));
  const normalized = baseName.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return normalized || fileName;
}

const LUNGHEZZA_MASSIMA_CODICE = 100;

/** I codici del collegamento: testo non vuoto e non troppo lungo, altrimenti come se mancassero. */
function codiciCollegamento(query: Request['query']): CodiciCollegamentoVolantini {
  const codice = (valore: unknown): string | undefined => {
    const testo = typeof valore === 'string' ? valore.trim() : '';
    return testo !== '' && testo.length <= LUNGHEZZA_MASSIMA_CODICE && !testo.includes('\0') ? testo : undefined;
  };
  return {
    codicePromo: codice(query.codicePromo),
    codiceCanale: codice(query.codiceCanale),
    codiceArea: codice(query.codiceArea),
  };
}

/** C'e' un utente e non e' scaduto per inattivita', con la stessa regola di authMiddleware. */
function sessioneValida(req: Request): boolean {
  if (!req.session.id_utente) return false;
  const ultimaAttivita = req.session.lastActivity ? new Date(req.session.lastActivity) : new Date();
  return Date.now() - ultimaAttivita.getTime() <= calculateSessionTimeout(req.session.tipo_utente, ultimaAttivita);
}

/** Istanta e Correggo li gestisce Fidelity: l'inizializzazione li ricreerebbe al deploy successivo. */
const SERVIZIO_GESTITO_NON_ELIMINABILE =
  'Servizio gestito da Fidelity: non si può eliminare, disattivalo';
/** Dei servizi gestiti si tolgono i destinatari, ma ne resta almeno uno. */
const ULTIMA_VARIANTE_GESTITA_NON_ELIMINABILE =
  'Ultima variante di un servizio gestito da Fidelity: non si può eliminare, disattivala';
/** Il context non si prepara (di solito Olimpo non rilascia il passaporto): il servizio non si apre. */
const CONTESTO_FICO_NON_PREPARATO =
  "Accesso automatico al servizio non riuscito: Fidelity non ha potuto preparare l'accesso. Riprova o avvisa l'amministratore.";

export class HubController extends BaseController {
  constructor(
    private authProviderService: IAuthProviderService,
    private hubServiceService: IHubServiceService,
    private hubNewsService: IHubNewsService,
    private menuService?: IMenuService,
    private userService?: IUserService,
    private oidcService?: IOidcService,
    private authProviderRepository?: IAuthProviderRepository,
    private agenziaLib?: IAgenziaLib
  ) {
    super('/api');
  }

  protected setupRoutes(): void {
    const uploadHubServiceDocumentMiddleware = createSingleFileUploadMiddleware(uploadHubServiceDocuments.single('file'));
    const uploadHubServiceVideoMiddleware = createSingleFileUploadMiddleware(uploadHubServiceVideos.single('file'));

    // Pubblico — lista provider attivi per il login
    this.router.get('/auth-providers', this.getAuthProviders.bind(this));

    // OIDC — flusso di autenticazione (pubblici)
    this.router.get('/auth/oidc/authorize/:codice', this.oidcAuthorize.bind(this));
    this.router.get('/auth/oidc/callback', this.oidcCallback.bind(this));
    // Collegamento esterno di CONAD CNO verso i volantini: 404 per gli altri clienti
    this.router.get('/auth/conadcno/volantini', this.collegamentoConadCno.bind(this));
    // Accesso di servizio: solo con link firmato (OIDC_FAKE_CALLBACK_SECRET),
    // generato con `yarn auth:link-servizio <email> [oid]`.
    this.router.get('/auth/oidc/fake-callback', authRateLimiter, this.oidcFakeCallback.bind(this));

    // Autenticato — info utente sessione per la dashboard hub
    this.router.get('/hub-user-info', authMiddleware, this.getHubUserInfo.bind(this));

    // Autenticato — URL con contesto criptato per servizi external_fico
    this.router.get('/hub-services/fico-context', authMiddleware, this.getFicoContext.bind(this));

    // Autenticato — servizi per il ruolo dell'utente
    this.router.get('/hub-services', authMiddleware, this.getHubServices.bind(this));

    // Amministrazione dell'hub: permesso di sistema (solo Superadmin)
    const amministrazione = [authMiddleware, permissionGuard(PERMESSI.SISTEMA.GESTISCI_HUB)];

    // Admin — tutti i servizi raggruppati per codice
    this.router.get('/hub-services/admin', ...amministrazione, this.getHubServicesAdmin.bind(this));
    // Il permesso va verificato prima di multer: un upload rifiutato non deve arrivare su disco.
    this.router.post('/hub-services/assets/document', ...amministrazione, uploadHubServiceDocumentMiddleware, this.uploadHubServiceDocument.bind(this));
    this.router.post('/hub-services/assets/video', ...amministrazione, uploadHubServiceVideoMiddleware, this.uploadHubServiceVideo.bind(this));

    // La gestione dei metodi di accesso e' in MetodiAccessoController.

    // Autenticato — news per il ruolo dell'utente
    this.router.get('/hub-news', authMiddleware, this.getHubNews.bind(this));
    this.router.get('/hub-news/admin', ...amministrazione, this.getHubNewsAdmin.bind(this));

    // Admin CRUD — Hub Services
    this.router.post('/hub-services', ...amministrazione, this.createHubService.bind(this));
    this.router.post('/hub-services/bulk', ...amministrazione, this.bulkCreateHubService.bind(this));
    this.router.patch('/hub-services/bulk', ...amministrazione, this.bulkUpdateHubServices.bind(this));
    this.router.put('/hub-services/:id', ...amministrazione, this.updateHubService.bind(this));
    this.router.delete('/hub-services/by-code/:codice', ...amministrazione, this.deleteHubServiceByCode.bind(this));
    this.router.delete('/hub-services/:id', ...amministrazione, this.deleteHubService.bind(this));

    // Admin CRUD — Hub News
    this.router.post('/hub-news', ...amministrazione, this.createHubNews.bind(this));
    this.router.put('/hub-news/:id', ...amministrazione, this.updateHubNews.bind(this));
    this.router.delete('/hub-news/:id', ...amministrazione, this.deleteHubNews.bind(this));
  }

  // ─── Auth Providers ─────────────────────────────────────────

  private async getAuthProviders(req: Request, res: Response): Promise<void> {
    try {
      const providers = await this.authProviderService.getActiveProviders();
      this.sendResponse(res, HttpStatusCode.OK, providers);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  // ─── OIDC Flow ─────────────────────────────────────────

  /**
   * Step 1: Genera l'authorize URL con PKCE e salva state/nonce/code_verifier in sessione.
   * Il frontend chiama GET /api/auth/oidc/authorize/:codice e riceve l'URL a cui fare redirect.
   */
  private async oidcAuthorize(req: Request<{ codice: string }>, res: Response): Promise<void> {
    try {
      const { codice } = req.params;

      if (!this.oidcService || !this.authProviderRepository) {
        this.sendResponse(res, HttpStatusCode.SERVICE_UNAVAILABLE, { message: 'OIDC non configurato' });
        return;
      }

      // Carica il provider completo (con config_server) dal repository
      const provider = await this.authProviderRepository.findByCode(codice);
      if (!provider || !provider.attivo || provider.tipo !== 'oidc') {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'Provider OIDC non trovato o non attivo' });
        return;
      }

      const authorizeUrl = await this.avviaAccessoOidc(req, this.oidcService, provider);
      this.sendResponse(res, HttpStatusCode.OK, { authorize_url: authorizeUrl });
    } catch (error) {
      log.error('[HubController] oidcAuthorize error:', error);
      this.handleError(res, error);
    }
  }

  /**
   * Salva in sessione i dati del flusso OIDC e restituisce l'indirizzo di autorizzazione completo.
   * Senza `collegamento` toglie quello di un accesso precedente non concluso: il ritorno e' l'hub.
   */
  private async avviaAccessoOidc(
    req: Request,
    oidcService: IOidcService,
    provider: AuthProvider,
    collegamento?: CodiciCollegamentoVolantini
  ): Promise<string> {
    const { params, code_verifier, nonce, state } = await oidcService.generateAuthorizeParams(provider);

    req.session.oidc_state = state;
    req.session.oidc_nonce = nonce;
    req.session.oidc_code_verifier = code_verifier;
    req.session.oidc_provider_code = provider.codice;
    req.session.oidc_collegamento_volantini = collegamento;

    await new Promise<void>((resolve, reject) => {
      req.session.save((err) => err ? reject(err) : resolve());
    });

    const authorizeUrl = new URL(params.authorize_url);
    authorizeUrl.searchParams.set('client_id', params.client_id);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('redirect_uri', params.redirect_uri);
    authorizeUrl.searchParams.set('scope', params.scope);
    authorizeUrl.searchParams.set('state', params.state);
    authorizeUrl.searchParams.set('nonce', params.nonce);
    authorizeUrl.searchParams.set('code_challenge', params.code_challenge);
    authorizeUrl.searchParams.set('code_challenge_method', params.code_challenge_method);
    authorizeUrl.searchParams.set('response_mode', 'query');
    return authorizeUrl.toString();
  }

  // ─── Collegamento esterno CONAD CNO ────────────────────────

  /**
   * GET /api/auth/conadcno/volantini?codicePromo=&codiceCanale=&codiceArea= (tutti facoltativi).
   * Con una sessione valida porta alla pagina dei volantini; altrimenti apre Microsoft Entra ID e
   * alla pagina porta oidcCallback. Per gli altri clienti la risorsa non esiste.
   */
  private async collegamentoConadCno(req: Request, res: Response): Promise<void> {
    try {
      if (!this.agenziaLib?.paginaCollegamentoVolantini) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'Risorsa non trovata' });
        return;
      }

      const codici = codiciCollegamento(req.query);
      if (sessioneValida(req)) {
        res.redirect(await this.paginaDelCollegamento(req, res, codici));
        return;
      }

      // Il primo metodo OIDC attivo, nell'ordine della pagina di login
      const provider = (await this.authProviderRepository?.findAllActive())?.find(({ tipo }) => tipo === 'oidc');
      if (!this.oidcService || !provider) {
        res.redirect('/login?reason=oidc_error&message=OIDC+non+configurato');
        return;
      }
      res.redirect(await this.avviaAccessoOidc(req, this.oidcService, provider, codici));
    } catch (error) {
      log.error('[HubController] collegamentoConadCno error:', error);
      res.redirect(this.oidcErrorRedirect(error));
    }
  }

  /** La pagina dei codici; se la lettura non riesce l'accesso resta valido e si apre Volantini Attivi. */
  private async paginaDelCollegamento(req: Request, res: Response, codici: CodiciCollegamentoVolantini): Promise<string> {
    try {
      const pagina = await this.agenziaLib?.paginaCollegamentoVolantini?.(codici, await ambitoGdoDellaRichiesta(req, res));
      if (pagina) return pagina;
    } catch (error) {
      log.error('[HubController] Collegamento CONAD CNO: pagina non ricavata dai codici', error);
    }
    return percorsoVolantini('attivi');
  }

  /**
   * Step 2: Callback OIDC — riceve il code da Entra ID / provider OIDC,
   * scambia per token, valida id_token, cerca/crea utente, crea sessione.
   */
  private async oidcCallback(req: Request, res: Response): Promise<void> {
    try {
      const { code, state, error: oidcError, error_description } = req.query;

      // Gestisci errori dal provider
      if (oidcError) {
        log.warn(`[HubController] OIDC error from provider: ${oidcError} - ${error_description}`);
        res.redirect(`/login?reason=oidc_error&message=${encodeURIComponent(String(error_description || oidcError))}`);
        return;
      }

      if (!code || typeof code !== 'string') {
        res.redirect('/login?reason=oidc_error&message=Codice+di+autorizzazione+mancante');
        return;
      }

      if (!this.oidcService || !this.authProviderRepository || !this.userService) {
        res.redirect('/login?reason=oidc_error&message=OIDC+non+configurato');
        return;
      }

      // Verifica state (CSRF protection)
      const expectedState = req.session.oidc_state;
      if (!expectedState || state !== expectedState) {
        log.warn('[HubController] OIDC state mismatch', { expected: expectedState, received: state });
        res.redirect('/login?reason=oidc_error&message=Richiesta+non+valida+(state+mismatch)');
        return;
      }

      const providerCode = req.session.oidc_provider_code;
      const codeVerifier = req.session.oidc_code_verifier;
      const expectedNonce = req.session.oidc_nonce;

      if (!providerCode || !codeVerifier || !expectedNonce) {
        res.redirect('/login?reason=oidc_error&message=Sessione+OIDC+scaduta');
        return;
      }

      // Carica il provider con config_server
      const provider = await this.authProviderRepository.findByCode(providerCode);
      if (!provider || !provider.attivo) {
        res.redirect('/login?reason=oidc_error&message=Provider+non+trovato');
        return;
      }

      // Scambia code per token
      const tokens = await this.oidcService.exchangeCodeForTokens(provider, code, codeVerifier);

      // Valida l'id_token
      const claims = await this.oidcService.validateIdToken(provider, tokens.id_token, expectedNonce);

      const email = claims.email || claims.preferred_username;
      if (!email) {
        // Solo i nomi dei claim ricevuti: i valori sono dati personali
        log.error('[HubController] OIDC: nessuna email nei claims', undefined, { claimRicevuti: Object.keys(claims) });
        res.redirect('/login?reason=oidc_error&message=Email+non+disponibile+dal+provider');
        return;
      }

      // Parsing utente via AgenziaLib (logica custom per cliente)
      if (!this.agenziaLib) {
        res.redirect('/login?reason=oidc_error&message=AgenziaLib+non+configurata');
        return;
      }

      const dominiAmmessi = provider.config_server?.domini_ammessi;
      const parsed = await this.agenziaLib.parseUtenteOIDC(email, claims, {
        source: 'oidc',
        allowedEmailDomains: Array.isArray(dominiAmmessi) ? dominiAmmessi : null,
        allowedUserTypes: provider.ruoli_ammessi,
      });
      // Domini e tipi utente ammessi dal metodo di accesso
      const rifiuto = motivoRifiutoAccesso(provider, email, parsed.tipo_utente);
      if (rifiuto) throw new ForbiddenError({ message: rifiuto });
      // Un account disattivato o bloccato non apre la sessione: ForbiddenError -> reason=oidc_access_denied
      await this.userService.verificaAccountAttivo(parsed.id);

      // L'apertura della sessione la rigenera: i codici del collegamento si leggono prima
      const collegamento = req.session.oidc_collegamento_volantini;
      await apriSessioneEsterna(req, parsed, collegamento ? 'login_collegamento_conadcno' : undefined);

      log.info('[HubController] OIDC login riuscito', { userId: parsed.id, tipoUtente: parsed.tipo_utente });

      // Alla pagina del collegamento esterno, altrimenti alla dashboard
      res.redirect(collegamento ? await this.paginaDelCollegamento(req, res, collegamento) : '/hub');
    } catch (error) {
      log.error('[HubController] oidcCallback error:', error);
      res.redirect(this.oidcErrorRedirect(error));
    }
  }
  private async oidcFakeCallback(req: Request, res: Response): Promise<void> {
    try {
      const secret = config.OIDC_FAKE_CALLBACK_SECRET;
      if (!secret) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'Risorsa non trovata' });
        return;
      }

      // Le risposte 4xx contano per authRateLimiter, i redirect riusciti no.
      const esito = verifyAccessoServizioParams(req.query, secret);
      if (esito !== 'valid') {
        log.warn('[HubController] Accesso di servizio rifiutato', { esito, ip: req.ip });
        this.sendResponse(res, HttpStatusCode.FORBIDDEN, {
          message: esito === 'expired' ? 'Link di accesso scaduto' : 'Link di accesso non valido'
        });
        return;
      }

      const email = req.query.email as string;
      const oid = (req.query.oid as string | undefined) ?? '';

      const falseClaims: OidcUserClaims = {
        sub: "",
        oid,
        email
      }
      const parsed = await this.agenziaLib.parseUtenteOIDC(email, falseClaims);
      // Un account disattivato o bloccato non apre la sessione: ForbiddenError -> reason=oidc_access_denied
      if (!this.userService) throw new ForbiddenError({ message: "Verifica dello stato dell'account non disponibile" });
      await this.userService.verificaAccountAttivo(parsed.id);

      // Rigenera la sessione per prevenire session fixation
      await new Promise<void>((resolve, reject) => {
        req.session.regenerate((err) => err ? reject(err) : resolve());
      });

      // Imposta i dati della nuova sessione dal risultato di AgenziaLib.
      // Nuovo accesso: il passaporto in cache potrebbe avere profilo e policy vecchi
      invalidaPassaporto(parsed.id);
      req.session.id_utente = parsed.id;
      req.session.private_key = parsed.private_key;
      req.session.id_gdo = parsed.id_gdo;
      req.session.email = parsed.email;
      req.session.tipo_utente = parsed.tipo_utente;
      req.session.codice_posizione = parsed.codice_posizione;
      req.session.isExternalAuth = true;
      // Security tracking
      req.session.lastActivity = new Date();
      req.session.lastIP = req.ip;
      req.session.lastUserAgent = req.get('user-agent');

      // Pulisci i dati OIDC dalla sessione
      req.session.oidc_state = undefined;
      req.session.oidc_nonce = undefined;
      req.session.oidc_code_verifier = undefined;
      req.session.oidc_provider_code = undefined;

      await new Promise<void>((resolve, reject) => {
        req.session.save((err) => err ? reject(err) : resolve());
      });

      // Audit log
      const auditService = AuditLogService.getInstance();
      auditService.loginSuccess(req, parsed.id, parsed.tipo_utente, 'login_accesso_servizio');

      log.warn('[HubController] Accesso di servizio OIDC', { userId: parsed.id, tipoUtente: parsed.tipo_utente });

      // Redirect alla dashboard
      res.redirect('/hub');
    } catch (error) {
      log.error('[HubController] oidcCallback error:', error);
      res.redirect(this.oidcErrorRedirect(error));
    }
  }

  // ─── OIDC Error Mapping ────────────────────────────────────

  private oidcErrorRedirect(error: unknown): string {
    return redirectErroreAccessoEsterno(error, 'oidc');
  }

  // ─── Hub User Info ─────────────────────────────────────────

  private async getHubUserInfo(req: Request, res: Response): Promise<void> {
    try {
      const context = await this.resolveHubUserContext(req);
      const user = await this.userService.getUserById(req.session?.id_utente)
      this.sendResponse(res, HttpStatusCode.OK, {
        id: req.session?.id_utente,
        email: user.email,
        tipo_utente: user.tipo,
        ruolo_gdo_key: user.tipo === TIPO_UTENTI.GDO ? context.ruoloGdoKey : undefined,
        photo: user.meta?.photo ? user.meta?.photo : undefined
      });
    } catch (error) {
      this.handleError(res, error);
    }
  }

  // ─── Hub Services ─────────────────────────────────────────

  private async getHubServices(req: Request, res: Response): Promise<void> {
    try {
      const context = await this.resolveHubUserContext(req);
      const services = await this.hubServiceService.getServicesForRole(context);
      const startPageUrl = await this.resolveStartPage(req);

      const resolvedServices = services.map((service) => {
        if (service.tipo_url === 'internal') {
          return { ...service, url: startPageUrl ?? '/hub' };
        }
        return service;
      });

      this.sendResponse(res, HttpStatusCode.OK, resolvedServices);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async getHubServicesAdmin(req: Request, res: Response): Promise<void> {
    try {
      const grouped = await this.hubServiceService.getAllServicesGrouped();
      this.sendResponse(res, HttpStatusCode.OK, grouped);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async uploadHubServiceDocument(req: Request, res: Response): Promise<void> {
    try {

      if (!req.file) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'Nessun file caricato' });
        return;
      }

      const fileHash = crypto.createHash('md5').update(req.file.buffer).digest('hex');
      const fileBlob = new Blob([new Uint8Array(req.file.buffer)], {
        type: req.file.mimetype || 'application/octet-stream',
      });
      const formData = new FormData();
      formData.append('file', fileBlob, req.file.originalname);
      formData.append('json_meta_materiale', JSON.stringify({
        Id: '',
        FileHash: fileHash,
        FileName: req.file.originalname,
        JsonMeta: {
          source: 'hub_service',
          scope: 'documentation',
        },
      }));

      const result = await ServerUtils.sendToFicoApiAxiosUpload<{
        esito: boolean;
        error?: string;
        content: {
          id: string;
          file_name: string;
          pagine?: number;
        };
      }>(
        req,
        `${config.OLYMPUS_IP_ADDRESS}/materiali/uploadMateriale`,
        formData
      );

      if (
        result.status < 200 ||
        result.status >= 300 ||
        !result.data?.esito ||
        !result.data.content?.id
      ) {
        throw new ExternalApiError({
          message: result.data?.error || result.statusText || 'Errore durante il caricamento della documentazione su Olimpo',
          service: 'OLYMPUS',
          endpoint: '/materiali/uploadMateriale',
        });
      }

      const olympusId = result.data.content.id;
      this.sendResponse(res, HttpStatusCode.OK, {
        id: crypto.randomUUID(),
        title: deriveAssetTitle(req.file.originalname),
        original_name: result.data.content.file_name || req.file.originalname,
        mime_type: req.file.mimetype || 'application/octet-stream',
        size: req.file.size,
        extension: path.extname(req.file.originalname).toLowerCase() || undefined,
        id_olimpo_cloud: olympusId,
        download_url: urlOlimpo('/materiali/getMaterialePDF', { id: olympusId }),
        preview_url: req.file.mimetype === 'application/pdf'
          ? urlOlimpo('/materiali/getThumbnailMaterialePdfs', { id: olympusId })
          : undefined,
        pages: result.data.content.pagine,
      });
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async uploadHubServiceVideo(req: Request, res: Response): Promise<void> {
    try {

      if (!req.file) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'Nessun file caricato' });
        return;
      }

      const fileBlob = new Blob([new Uint8Array(req.file.buffer)], {
        type: req.file.mimetype || 'video/mp4',
      });
      const formData = new FormData();
      formData.append('data', JSON.stringify({
        id: crypto.randomUUID(),
        scope: 'hub_service',
        type: 'video',
      }));
      formData.append('file', fileBlob, req.file.originalname);

      const result = await ServerUtils.sendToFicoApiAxiosUpload<{
        esito: boolean;
        error?: string;
        content?: {
          file: string;
        };
      }>(
        req,
        `${config.OLYMPUS_IP_ADDRESS}/materiali/uploadVideoBase`,
        formData
      );

      const guidId = result.data?.content?.file;
      if (
        result.status < 200 ||
        result.status >= 300 ||
        !result.data?.esito ||
        !guidId
      ) {
        throw new ExternalApiError({
          message: result.data?.error || result.statusText || 'Errore durante il caricamento del video su Olimpo',
          service: 'OLYMPUS',
          endpoint: '/materiali/uploadVideoBase',
        });
      }

      this.sendResponse(res, HttpStatusCode.OK, {
        id: crypto.randomUUID(),
        title: deriveAssetTitle(req.file.originalname),
        kind: 'guide',
        original_name: req.file.originalname,
        mime_type: req.file.mimetype || 'video/mp4',
        size: req.file.size,
        guid_id: guidId,
        url: urlOlimpo('/materiali/getVideoOnDemand', { guidId }),
      });
    } catch (error) {
      this.handleError(res, error);
    }
  }

  /**
   * Pagina di atterraggio: la pagina iniziale del menu dell'utente, se puo' aprirla, altrimenti la
   * prima voce del menu (MenuService.getPaginaIniziale, la stessa dell'indirizzo principale).
   */
  private async resolveStartPage(req: Request): Promise<string | null> {
    try {
      if (!this.menuService) return null;
      const contesto = await leggiContestoAccesso(req);
      if (!contesto) return null;
      return await this.menuService.getPaginaIniziale(contesto);
    } catch {
      return null;
    }
  }

  private async createHubService(req: Request, res: Response): Promise<void> {
    try {
      const service = await this.hubServiceService.createService(req.body);
      this.sendResponse(res, HttpStatusCode.CREATED, service);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async bulkCreateHubService(req: Request, res: Response): Promise<void> {
    try {
      const services = await this.hubServiceService.bulkCreateService(req.body);
      this.sendResponse(res, HttpStatusCode.CREATED, services);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async bulkUpdateHubServices(req: Request, res: Response): Promise<void> {
    try {
      const { ids, patch } = req.body;
      if (!Array.isArray(ids) || ids.length === 0) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'ids deve essere un array non vuoto' });
        return;
      }
      if (!patch || typeof patch !== 'object' || Object.keys(patch).length === 0) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'patch deve contenere almeno un campo da aggiornare' });
        return;
      }
      const services = await this.hubServiceService.bulkUpdateServices(ids, patch);
      this.sendResponse(res, HttpStatusCode.OK, services);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async updateHubService(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const service = await this.hubServiceService.updateService(req.params.id, req.body);
      if (!service) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'Servizio non trovato' });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, service);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async deleteHubService(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      if (await this.hubServiceService.isUltimaVarianteGestita(req.params.id)) {
        this.sendResponse(res, HttpStatusCode.CONFLICT, { message: ULTIMA_VARIANTE_GESTITA_NON_ELIMINABILE });
        return;
      }
      const deleted = await this.hubServiceService.deleteService(req.params.id);
      if (!deleted) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'Servizio non trovato' });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, { message: 'Servizio eliminato' });
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async deleteHubServiceByCode(req: Request<{ codice: string }>, res: Response): Promise<void> {
    try {
      if (await this.hubServiceService.isCodiceGestito(req.params.codice)) {
        this.sendResponse(res, HttpStatusCode.CONFLICT, { message: SERVIZIO_GESTITO_NON_ELIMINABILE });
        return;
      }
      const count = await this.hubServiceService.deleteServiceByCode(req.params.codice);
      if (count === 0) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'Nessun servizio trovato con questo codice' });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, { message: `${count} record eliminati`, count });
    } catch (error) {
      this.handleError(res, error);
    }
  }

  // ─── Hub News ─────────────────────────────────────────

  private async getHubNews(req: Request, res: Response): Promise<void> {
    try {
      const context = await this.resolveHubUserContext(req);
      const news = await this.hubNewsService.getNewsForRole(context);
      this.sendResponse(res, HttpStatusCode.OK, news);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async getHubNewsAdmin(req: Request, res: Response): Promise<void> {
    try {
      const news = await this.hubNewsService.getAllNews();
      this.sendResponse(res, HttpStatusCode.OK, news);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async createHubNews(req: Request, res: Response): Promise<void> {
    try {
      const news = await this.hubNewsService.createNews(req.body);
      this.sendResponse(res, HttpStatusCode.CREATED, news);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async updateHubNews(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const news = await this.hubNewsService.updateNews(req.params.id, req.body);
      if (!news) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'News non trovata' });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, news);
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async deleteHubNews(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const deleted = await this.hubNewsService.deleteNews(req.params.id);
      if (!deleted) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'News non trovata' });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, { message: 'News eliminata' });
    } catch (error) {
      this.handleError(res, error);
    }
  }

  // ─── FICO Context ─────────────────────────────────────────

  /**
   * Restituisce il parametro `context` criptato da appendere all'URL dei servizi external_fico.
   * Contiene: { publicKey, codicePosizione } cifrati con FICO_SECRET (3DES ECB).
   */
  private async getFicoContext(req: Request, res: Response): Promise<void> {
    let publicKey: string;
    try {
      publicKey = await ServerUtils.getPassportFromOlympo(req);
    } catch (error) {
      // Senza passaporto non c'e' context: il servizio non va aperto. Il motivo resta nel log, non al browser.
      log.warn('[HubController] Context FICO non preparato: passaporto Olimpo non ottenuto', {
        // getPassportFromOlympo lancia sia Error sia oggetti { message, code }.
        motivo: (error as { message?: string } | null)?.message || String(error),
        olimpo: config.OLYMPUS_IP_ADDRESS,
      });
      this.sendResponse(res, HttpStatusCode.BAD_GATEWAY, { message: CONTESTO_FICO_NON_PREPARATO });
      return;
    }
    try {
      const codicePosizione = req.session.codice_posizione ?? '';
      const route = typeof req.query.route === 'string' ? req.query.route : undefined;
      const payload = JSON.stringify({ publicKey, codicePosizione, ...(route ? { route } : {}) });
      const context = encryptString(payload, config.FICO_SECRET as string);
      this.sendResponse(res, HttpStatusCode.OK, {
        context,
        base_url: config.FICO_BASE_URL ?? null,
      });
    } catch (error) {
      this.handleError(res, error);
    }
  }

  private async resolveHubUserContext(req: Request): Promise<HubUserContext> {
    const userType = req.session?.tipo_utente || '';
    const userId = req.session?.id_utente;

    if (this.userService) {
      const ruoloGdoKey = await this.userService.resolveGdoRuoloKey(userId);
      return buildHubUserContext(userType, ruoloGdoKey);
    }

    return buildHubUserContext(userType);
  }
}
