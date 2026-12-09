import cookieParser from 'cookie-parser';
import express, { Express, NextFunction, Request, Response } from 'express';
import { Session } from 'express-session';
import { randomUUID } from 'node:crypto';
import { TIPO_UTENTI } from '../../lib/enums';
import { NotFoundError } from '../../lib/errors/domain/NotFoundError';
import { serializeError } from '../../lib/errors/errorUtils';
import config from './config';
import { applyCors } from './cors';
import { log } from './logger';
import { errorHandler } from './middleware/errorHandler';
import { jsonGlobale } from './middleware/jsonGrande';
import { limiteIpApiGdo } from './middleware/limiteApiGdo';
import { apiRateLimiter, limiteTracciatiDb1, PERCORSO_TRACCIATI_DB1 } from './middleware/rateLimiter';
import { cambioDatiRealtime } from './middleware/cambioDatiRealtime';
import { csrfProtection, PREFISSO_ACS_SAML } from './middleware/csrfProtection';
import { idempotenza } from './middleware/idempotenza';
import { applySecurityMiddlewares } from './middleware/securityMiddleware';
import { compressioneRisposte } from './middleware/staticiPrecompressi';
import { uxpOriginSessionProtection } from './middleware/uxpOriginSession';
import { PREFISSO_API } from './utils/limitiApi';

// Estendi la sessione per TypeScript
declare module 'express-session' {
  interface SessionData {
    id_utente?: string;
    id_gdo?: string;
    private_key?: string;
    email?: string;
    tipo_utente?: TIPO_UTENTI;
    requestCookieJar?: string;
    isExternalAuth?: boolean;
    lastIP?: string;
    lastUserAgent?: string;
    lastActivity?: Date;
    uxpClientTokenHash?: string;
  }
}

/** Le chiamate ai dati della GDO viste dal mount /api/. Express confronta i percorsi senza maiuscole. */
const PREFISSO_API_GDO = PREFISSO_API.slice('/api'.length).toLowerCase();

const eChiamataApiGdo = (percorso: string): boolean => {
  const minuscolo = percorso.toLowerCase();
  return minuscolo === PREFISSO_API_GDO || minuscolo.startsWith(`${PREFISSO_API_GDO}/`);
};

/**
 * Limite per IP delle API: quello generale, tranne per le chiamate ai dati della GDO, che hanno i limiti per
 * chiave e per GDO (limiteApiGdo.ts) e uno loro per IP, piu' alto. Con il generale un'integrazione da un solo
 * indirizzo si fermava sotto il limite della sua chiave.
 */
const limitePerIpApi = (req: Request, res: Response, next: NextFunction) =>
  eChiamataApiGdo(req.path) ? limiteIpApiGdo(req, res, next) : apiRateLimiter(req, res, next);

// Applica tutti i middleware comuni all'app Express
export function applyMiddlewares(app: Express) {
  log.info('Applicazione dei middleware...');
  const csrfValidationMiddleware = csrfProtection();

  // IMPORTANTE: Trust proxy PRIMA di tutto
  if (config.NODE_ENV === 'production' || config.NODE_ENV === 'test') {
    app.set('trust proxy', 1); // "1" significa fidati del primo proxy avanti a te
  }

  // CORS deve essere applicato PRIMA dei middleware di sicurezza
  // per permettere alle preflight OPTIONS di rispondere correttamente
  applyCors(app);

  // Una origine UXP opaca non e' un'identita': dopo il CORS ogni richiesta reale
  // deve presentare la prova dell'installazione associata alla sessione.
  app.use(uxpOriginSessionProtection);

  // Middleware di sicurezza (deve essere tra i primi)
  applySecurityMiddlewares(app);

  // Rate limiting generale per le API, per IP (le chiamate ai dati della GDO hanno il loro)
  app.use('/api/', limitePerIpApi);
  // DB1 legge i tracciati di una promo senza sessione: oltre al limite generale, uno suo per IP
  app.get(PERCORSO_TRACCIATI_DB1, limiteTracciatiDb1);

  // Compressione al volo: salta le risposte gia' compresse (i .br/.gz della build)
  app.use(compressioneRisposte);

  // Middleware per parsing delle richieste.
  // La sessione e' montata in server.ts prima di questi middleware.
  app.use(cookieParser());

  // Timeout dinamico delle sessioni
  // app.use(dynamicSessionTimeout);

  // Generatore token CSRF per tutte le richieste

  // Il body viene letto prima dell'autenticazione: limiti bassi. Le route con media
  // in base64 hanno il proprio parser, montato dopo i controlli (vedi jsonGrande).
  app.use(jsonGlobale);
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
    if (!mutatingMethods.has(req.method.toUpperCase())) {
      return next();
    }

    // /api/external non e' esente: le sue route a sessione (chiavi API, statistiche, template)
    // seguono la regola comune; plugin e integrazioni passano dai controlli sugli header sotto.
    if (req.path.startsWith(PREFISSO_ACS_SAML)) {
      return next();
    }

    if (config.NODE_ENV !== 'production' && req.path === '/api/dev/hash-password') {
      return next();
    }

    const hasSessionAuth = !!req.session?.id_utente;
    if (!hasSessionAuth) {
      return next();
    }

    const hasAuthorizationHeader = !!req.get('Authorization');
    const hasApiKeyHeader = !!req.get('x-api-key') || !!req.get('api-key');
    const hasEphemeralTokenHeader = !!req.get('X-Ephemeral-Token');

    if (hasAuthorizationHeader || hasApiKeyHeader || hasEphemeralTokenHeader) {
      return next();
    }

    return csrfValidationMiddleware(req, res, next);
  });

  app.use(requestIdMiddleware);

  // Una scrittura ripetuta (doppio click, nuovo tentativo) si esegue una volta sola; una scrittura
  // riuscita avvisa le pagine aperte della stessa GDO, che rileggono i dati
  app.use('/api/', idempotenza());
  app.use('/api/', cambioDatiRealtime());
  app.use(poweredByMiddleware);

  log.info('Middleware applicati con successo');
}

// Funzione per applicare il middleware di gestione errori
// Deve essere chiamata DOPO aver registrato tutte le route
export function applyErrorHandler(app: Express) {
  log.info('Configurazione del middleware di gestione errori');

  // Applica il middleware di gestione errori con il logger personalizzato
  app.use(errorHandler({
    includeStackTrace: config.NODE_ENV !== 'production',
    logger: (error: unknown, req: Request) => {
      const errorData = {
        method: req.method,
        url: req.originalUrl,
        ip: req.ip,
        userId: req.session?.id_utente || 'guest',
        error: error instanceof Error
          ? { message: error.message, stack: error.stack }
          : String(error)
      };

      log.error(`${req.method} ${req.originalUrl} - ${error instanceof Error ? error.message : String(error)}`, errorData);
    }
  }));

  // Middleware per gestire errori 404 (route non trovate)
  app.use((req: Request, res: Response) => {
    const notFoundError = new NotFoundError({
      message: `Risorsa non trovata: ${req.method} ${req.originalUrl}`,
      entityType: 'route',
      entityId: `${req.method} ${req.originalUrl}`,
    });

    log.warn(`Route non trovata: ${req.method} ${req.originalUrl}`, {
      ip: req.ip,
      userId: req.session?.id_utente || 'guest'
    });

    res.status(notFoundError.httpStatus).json(serializeError(notFoundError));
  });
}

const requestIdMiddleware = (req: Request, res: Response, next: NextFunction) => {
  // @ts-ignore
  // Usa l'ID dalla header se presente (per microservizi)
  req.id = req.headers['x-request-id'] || randomUUID();
  // Restituisci l'ID al client nella risposta
  // @ts-ignore
  res.setHeader('x-request-id', req.id as string);
  next();
};

const poweredByMiddleware = (req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Powered-By', 'Istanta 2 GDO Suite');
  next();
};
