import { NextFunction, Request, Response } from 'express';
import { RateLimitError } from '../../../lib/errors/application/RateLimitError';
import { sendAppError } from '../../../lib/errors/errorUtils';
import { EphemeralTokenErrorCode } from '../dto/EphemeralTokenDTO';
import { chiaveIp, createBootstrapRateLimiter, secondiAllaRipresa } from './rateLimiter';

/**
 * Limiti del plugin con token effimero, al minuto:
 * 1. challenge per IP: 10;
 * 2. challenge per origine: 50, o il limite della whitelist dell'origine;
 * 3. richieste per token (jti): 100.
 *
 * I conteggi stanno nello store condiviso (Redis, quando e' pronto): con piu' worker HTTP i limiti valgono
 * per tutto il servizio e non per processo. Senza Redis restano per processo.
 */

const UN_MINUTO_MS = 60 * 1000;
const LIMITE_IP = 10;
const LIMITE_ORIGINE = 50;
const LIMITE_TOKEN = 100;

type AmbitoLimite = 'ip' | 'origin' | 'token';

/** Quanto lascia nella richiesta originWhitelistMiddleware, che sulle challenge viene prima. */
type RichiestaConOrigine = Request & { originWhitelist?: { origin?: string; rateLimitPerMinute?: number } };

const origineDi = (req: Request): string =>
    (req as RichiestaConOrigine).originWhitelist?.origin || req.get('Origin') || 'unknown';

/** Il 429 di sempre: RateLimitError con il codice del token effimero e l'ambito superato, piu' Retry-After. */
const rifiuta = (scope: AmbitoLimite, message: string) => (req: Request, res: Response): void => {
    const retryAfter = secondiAllaRipresa(req, UN_MINUTO_MS);
    res.setHeader('Retry-After', String(retryAfter));
    sendAppError(res, new RateLimitError({
        message,
        limitType: 'api',
        retryAfter,
        details: { errorCode: EphemeralTokenErrorCode.RATE_LIMIT_EXCEEDED, scope }
    }));
};

const comuni = {
    windowMs: UN_MINUTO_MS,
    standardHeaders: false,
    legacyHeaders: false,
} as const;

const limitePerIp = createBootstrapRateLimiter('rl:eph-ip:', {
    ...comuni,
    limit: LIMITE_IP,
    keyGenerator: chiaveIp,
    handler: rifiuta('ip', 'Rate limit exceeded for IP'),
});

const limitePerOrigine = createBootstrapRateLimiter('rl:eph-origin:', {
    ...comuni,
    limit: (req: Request) => (req as RichiestaConOrigine).originWhitelist?.rateLimitPerMinute || LIMITE_ORIGINE,
    keyGenerator: (req: Request) => `origin:${origineDi(req)}`,
    handler: rifiuta('origin', 'Rate limit exceeded for Origin'),
});

const limitePerToken = createBootstrapRateLimiter('rl:eph-token:', {
    ...comuni,
    limit: LIMITE_TOKEN,
    // Solo le richieste con un token effimero valido: con la chiave API il limite per token non si applica
    skip: (req: Request) => !req.ephemeralToken?.jti,
    keyGenerator: (req: Request) => `jti:${req.ephemeralToken?.jti ?? ''}`,
    handler: rifiuta('token', 'Rate limit exceeded for token'),
});

/**
 * Middleware rate limiting per challenge endpoints: prima il limite per IP, poi quello per origine
 */
export const ephemeralRateLimitMiddleware = (
    req: Request,
    res: Response,
    next: NextFunction
): void => {
    void limitePerIp(req, res, (errore?: unknown) => {
        if (errore) {
            next(errore);
            return;
        }
        void limitePerOrigine(req, res, next);
    });
};

/**
 * Middleware rate limiting per validazione token: va dopo ephemeralTokenAuthMiddleware, che mette il jti
 * nella richiesta
 */
export const tokenRateLimitMiddleware = (
    req: Request,
    res: Response,
    next: NextFunction
): void => {
    void limitePerToken(req, res, next);
};
