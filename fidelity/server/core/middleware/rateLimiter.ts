import { NextFunction, Request, Response } from 'express';
import rateLimit, { ipKeyGenerator, type AugmentedRequest } from 'express-rate-limit';
import { HttpStatusCode } from '../../../lib/enums';
import { RateLimitError } from '../../../lib/errors/application/RateLimitError';
import { sendAppError } from '../../../lib/errors/errorUtils';
import { getRedisClient } from '../../src/shared/cache/redis.client';
import { log } from '../logger';
import { AuditLogService } from '../services/AuditLogService';
import { RedisRateLimitStore } from './RedisRateLimitStore';

type RateLimitOptions = Omit<NonNullable<Parameters<typeof rateLimit>[0]>, 'store'>;
type StoreMode = 'redis' | 'memory';

export function createBootstrapRateLimiter(prefix: string, options: RateLimitOptions) {
  const memoryLimiter = rateLimit({
    ...options,
    passOnStoreError: true
  });

  let redisLimiter: ReturnType<typeof rateLimit> | null = null;
  let lastMode: StoreMode | null = null;

  const getRedisLimiter = (): ReturnType<typeof rateLimit> | null => {
    // getRedisClient restituisce il client solo quando la connessione e' 'ready'.
    const redis = getRedisClient();

    if (!redis) {
      return null;
    }

    if (!redisLimiter) {
      redisLimiter = rateLimit({
        ...options,
        passOnStoreError: true,
        store: new RedisRateLimitStore(redis, prefix)
      });
    }

    return redisLimiter;
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const currentRedisLimiter = getRedisLimiter();
    const mode: StoreMode = currentRedisLimiter ? 'redis' : 'memory';

    if (mode !== lastMode) {
      if (mode === 'redis') {
        log.info('Rate limiting distribuito su Redis attivo', { prefix });
      } else if (lastMode === 'redis') {
        log.warn('Redis non pronto per rate limiting, fallback su store in-memory', { prefix });
      }
      lastMode = mode;
    }

    if (mode === 'redis') {
      return currentRedisLimiter(req, res, next);
    }

    return memoryLimiter(req, res, next);
  };
}

/**
 * Helper per generare chiavi IP sicure che gestiscono correttamente IPv6
 * Usa l'helper ufficiale di express-rate-limit per massima sicurezza
 */
function generateIPKey(req: Request): string {
  return ipKeyGenerator(req.ip || '');
}

/** Finestra dei limiti al minuto. */
const UN_MINUTO_MS = 60 * 1000;

/**
 * Chiave per IP dei limiti delle singole risorse. Diversa da quella del limite generale, che conta le stesse
 * richieste nello stesso store Redis: express-rate-limit segnalerebbe un doppio conteggio.
 */
export const chiaveIp = (req: Request): string => `ip:${generateIPKey(req)}`;

/** Secondi alla fine della finestra del limite superato, per Retry-After: almeno uno. */
export function secondiAllaRipresa(req: Request, finestraMs: number = UN_MINUTO_MS): number {
  const fine = (req as AugmentedRequest).rateLimit?.resetTime;
  const mancanti = fine instanceof Date ? fine.getTime() - Date.now() : finestraMs;
  return Math.max(1, Math.ceil(mancanti / 1000));
}

/**
 * Vero solo per la prima richiesta rifiutata della finestra: log e audit una volta per chiave e finestra,
 * cosi' chi insiste oltre il limite non moltiplica le righe.
 */
export function primaRichiestaOltreIlLimite(req: Request): boolean {
  const info = (req as AugmentedRequest).rateLimit;
  return !info || info.used === info.limit + 1;
}

/**
 * Limite al minuto per IP di una risorsa pubblica pesante. Oltre il limite risponde 429 con Retry-After e
 * lo stesso corpo del limite generale; dentro il limite la risposta resta quella di sempre, senza
 * intestazioni RateLimit. `salta`: le richieste che non contano nel limite. `rispondi`: scrive il corpo al
 * posto del JSON (le pagine del sito delle offerte), con lo stato 429 e Retry-After gia' impostati.
 */
export function creaLimitePerIp(
  prefisso: string,
  limite: number,
  risorsa: string,
  salta?: (req: Request) => boolean,
  rispondi?: (req: Request, res: Response) => void
) {
  return createBootstrapRateLimiter(prefisso, {
    windowMs: UN_MINUTO_MS,
    limit: limite,
    standardHeaders: false,
    legacyHeaders: false,
    keyGenerator: chiaveIp,
    ...(salta ? { skip: salta } : {}),
    handler: (req: Request, res: Response) => {
      const retryAfter = secondiAllaRipresa(req);
      if (primaRichiestaOltreIlLimite(req)) {
        AuditLogService.getInstance().rateLimitExceeded(req, 'api');
        log.warn(`Limite di richieste per IP superato: ${risorsa}`, { ip: req.ip, path: req.path, method: req.method, limite });
      }
      res.setHeader('Retry-After', String(retryAfter));
      if (rispondi) {
        res.status(HttpStatusCode.TOO_MANY_REQUESTS);
        rispondi(req, res);
        return;
      }
      sendAppError(res, new RateLimitError({
        message: 'Troppe richieste. Riprova più tardi.',
        limitType: 'api',
        retryAfter
      }));
    }
  });
}

/**
 * Proxy delle letture Olimpo (/olimpo), senza sessione: un volantino aperto chiede molte miniature,
 * pagine e video, quindi il limite e' alto. Si monta prima del proxy.
 */
export const LIMITE_PROXY_OLIMPO_MINUTO = 3000;
export const limiteProxyOlimpo = creaLimitePerIp('rl:olimpo-ip:', LIMITE_PROXY_OLIMPO_MINUTO, 'proxy delle letture Olimpo');

/** Volantino pubblico generato sul server (/webpliant/volantino): ogni pagina legge promo, referenze e configurazione. */
export const PERCORSO_SSR_WEBPLIANT = '/webpliant/volantino';
export const LIMITE_SSR_WEBPLIANT_MINUTO = 120;
/** `eRendering`: le richieste che il server genera davvero, le sole che contano nel limite. */
export const creaLimiteSsrWebpliant = (eRendering: (req: Request) => boolean) =>
  creaLimitePerIp('rl:ssr-webpliant-ip:', LIMITE_SSR_WEBPLIANT_MINUTO, 'volantino pubblico generato sul server', req => !eRendering(req));

/** Sito delle offerte (/offerte), senza sessione: pagine generate sul server, robots.txt e sitemap.xml. */
export const LIMITE_PAGINE_SITO_MINUTO = 600;
/** `paginaTroppeRichieste`: la risposta 429 in HTML, la scrive il sito (server/core/sitoPubblico). */
export const creaLimitePagineSito = (paginaTroppeRichieste: (req: Request, res: Response) => void) =>
  creaLimitePerIp('rl:sito-pagine-ip:', LIMITE_PAGINE_SITO_MINUTO, 'pagine del sito delle offerte', undefined, paginaTroppeRichieste);

/** Immagini del sito delle offerte (/offerte/immagini): una pagina aperta ne chiede molte, come il proxy di Olimpo. */
export const LIMITE_IMMAGINI_SITO_MINUTO = 3000;
export const limiteImmaginiSito = creaLimitePerIp('rl:sito-immagini-ip:', LIMITE_IMMAGINI_SITO_MINUTO, 'immagini del sito delle offerte');

/**
 * Tracciati di una promo per DB1, senza sessione (la route sta in TracciatoController): ogni chiamata legge
 * i file della promo dal database. DB1 ne chiede uno per promo da allineare. Oltre al limite generale.
 */
export const PERCORSO_TRACCIATI_DB1 = '/api/tracciati/promo/:idPromo';
export const LIMITE_TRACCIATI_DB1_MINUTO = 60;
export const limiteTracciatiDb1 = creaLimitePerIp('rl:db1-ip:', LIMITE_TRACCIATI_DB1_MINUTO, 'tracciati della promo per DB1');

function authLimitExceeded(req: Request, res: Response) {
  const auditService = AuditLogService.getInstance();
  auditService.rateLimitExceeded(req, 'auth');
  auditService.loginFailed(req, req.body?.email || 'unknown', 'Rate limit exceeded');

  log.warn(`Rate limit exceeded for IP: ${req.ip}`, {
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    path: req.path
  });

  sendAppError(res, new RateLimitError({
    message: 'Troppi tentativi di login. Riprova tra 15 minuti.',
    limitType: 'auth',
    retryAfter: 15 * 60
  }));
}

/**
 * Rate limiter per le operazioni di autenticazione
 * Limita severamente i tentativi di login per prevenire attacchi brute force
 */
export const authRateLimiter = createBootstrapRateLimiter('rl:auth:', {
  windowMs: 15 * 60 * 1000, // 15 minuti
  max: 5, // massimo 5 tentativi per IP in 15 minuti
  standardHeaders: true, // Ritorna rate limit info negli headers `RateLimit-*`
  legacyHeaders: false, // Disabilita gli headers `X-RateLimit-*`
  skipSuccessfulRequests: true, // Non conta le richieste di login riuscite
  skipFailedRequests: false, // Conta le richieste fallite
  // Solo l'IP: con lo User-Agent nella chiave bastava cambiarlo per azzerare il conteggio.
  keyGenerator: generateIPKey,
  handler: authLimitExceeded
});

/**
 * Secondo limite sul login, per email: cambiando IP non si moltiplicano
 * i tentativi sullo stesso account.
 */
export const authEmailRateLimiter = createBootstrapRateLimiter('rl:auth-email:', {
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: (req: Request) => typeof req.body?.email !== 'string',
  keyGenerator: (req: Request) => `email:${String(req.body.email).trim().toLowerCase()}`,
  handler: authLimitExceeded
});

/** Richieste al minuto alle API per utente con sessione: ognuno ha la sua quota, da qualunque indirizzo lavori. */
export const LIMITE_API_UTENTE_MINUTO = 3000;
/** Richieste al minuto alle API per IP senza sessione (accesso, chiamate anonime). */
export const LIMITE_API_IP_MINUTO = 300;

const idUtenteSessione = (req: Request): string | undefined =>
  (req.session as { id_utente?: string } | undefined)?.id_utente;

/**
 * Chiave del limite generale delle API: l'utente della sessione, cosi' chi lavora dietro lo stesso
 * indirizzo (un ufficio, una sede dietro NAT) non consuma la quota degli altri. Senza sessione resta
 * l'IP, come prima. Prefisso proprio: le stesse richieste passano anche da limiti con chiave `utente:`
 * (creazione utenti), e express-rate-limit segnalerebbe un doppio conteggio.
 */
export function chiaveApi(req: Request): string {
  const idUtente = idUtenteSessione(req);
  return idUtente ? `api-utente:${idUtente}` : generateIPKey(req);
}

/**
 * Rate limiter generale per le API (non i dati della GDO, che hanno i loro limiti): per utente con la
 * sessione, per IP senza. La sessione e' montata prima dei middleware comuni (server.ts).
 */
export const apiRateLimiter = createBootstrapRateLimiter('rl:api:', {
  windowMs: 1 * 60 * 1000, // 1 minuto
  limit: (req: Request) => (idUtenteSessione(req) ? LIMITE_API_UTENTE_MINUTO : LIMITE_API_IP_MINUTO),
  message: {
    error: 'Troppe richieste',
    message: 'Hai superato il limite di richieste per minuto. Riprova più tardi.',
    retryAfter: 60 * 1000
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: chiaveApi,
  handler: (req: Request, res: Response) => {
    AuditLogService.getInstance().rateLimitExceeded(req, 'api');

    log.warn('Limite generale delle API superato', {
      ip: req.ip,
      idUtente: idUtenteSessione(req),
      path: req.path,
      method: req.method
    });

    sendAppError(res, new RateLimitError({
      message: 'Troppe richieste. Riprova più tardi.',
      limitType: 'api',
      retryAfter: 60
    }));
  }
});

/** Utenti che un amministratore puo' creare a mano in un'ora (pagina Gestione Utenti). */
export const MAX_UTENTI_CREATI_ORA = 60;

/**
 * Chiave del limite delle creazioni: l'amministratore della sessione, non l'IP, cosi' piu' persone
 * dietro lo stesso indirizzo non si consumano il limite a vicenda. Senza sessione resta l'IP.
 */
export function chiaveCreazioneUtenti(req: Request): string {
  const idUtente = (req.session as { id_utente?: string } | undefined)?.id_utente;
  return idUtente ? `utente:${idUtente}` : `ip:${generateIPKey(req)}`;
}

/**
 * Rate limiter della creazione manuale degli utenti (POST /register-user), da montare dopo
 * authMiddleware. Era di 3 registrazioni per IP all'ora, pensato per una registrazione pubblica:
 * fermava l'amministratore al quarto utente. Prefisso nuovo per non ereditare i vecchi contatori.
 */
export const registrationRateLimiter = createBootstrapRateLimiter('rl:reg-utente:', {
  windowMs: 60 * 60 * 1000, // 1 ora
  max: MAX_UTENTI_CREATI_ORA,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: chiaveCreazioneUtenti,
  handler: (req: Request, res: Response) => {
    AuditLogService.getInstance().rateLimitExceeded(req, 'registration');

    log.warn('Limite di creazione utenti superato', { chiave: chiaveCreazioneUtenti(req) });

    sendAppError(res, new RateLimitError({
      message: `Hai creato ${MAX_UTENTI_CREATI_ORA} utenti nell'ultima ora: attendi prima di crearne altri.`,
      limitType: 'registration',
      retryAfter: 3600
    }));
  }
});

/**
 * Rate limiter per operazioni di reset password
 */
export const passwordResetRateLimiter = createBootstrapRateLimiter('rl:pwd-reset:', {
  windowMs: 60 * 60 * 1000, // 1 ora
  max: 5, // massimo 5 reset password per IP all'ora
  message: {
    error: 'Limite reset password superato',
    message: 'Hai superato il limite di reset password per ora.',
    retryAfter: 60 * 60 * 1000
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: generateIPKey,
  handler: (req: Request, res: Response) => {
    AuditLogService.getInstance().rateLimitExceeded(req, 'password_reset');

    log.warn(`Password reset rate limit exceeded for IP: ${req.ip}`, { ip: req.ip });

    sendAppError(res, new RateLimitError({
      message: 'Hai superato il limite di reset password per ora.',
      limitType: 'password_reset',
      retryAfter: 3600
    }));
  }
});
