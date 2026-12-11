import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { log } from '../logger';
import { AuditLogService } from '../services/AuditLogService';
import { ErroreApi, rispostaErrore } from '../utils/erroriApi';
import { FINESTRA_LIMITE_MS, LIMITE_MINUTO_CHIAVE, LIMITE_MINUTO_GDO, LIMITE_MINUTO_MASSIMO_CHIAVE, VERSIONE_API } from '../utils/limitiApi';
import { chiaveIp, createBootstrapRateLimiter, primaRichiestaOltreIlLimite, secondiAllaRipresa } from './rateLimiter';

/**
 * Limiti di richieste delle API dei dati (spec fidelity/api-per-gdo): al minuto per chiave (il valore della
 * chiave, o quello di partenza) e al minuto per tutte le chiavi di una GDO. Con Redis il conteggio vale per
 * tutti i worker, senza Redis per processo. Va dopo il riconoscimento della chiave (res.locals.chiaveApi).
 */

export interface ChiaveNelleLocals {
  idChiave: string;
  idGdo: string;
  limiteMinuto: number | null;
}

const chiaveDi = (res: Response): ChiaveNelleLocals | undefined => res.locals?.chiaveApi as ChiaveNelleLocals | undefined;

/** Come si risponde quando il limite è raggiunto: l'errore stabile, con Retry-After già impostato dal limitatore. */
export const rispostaLimite = (res: Response): ErroreApi => {
  const retry = Number(res.getHeader('Retry-After'));
  return new ErroreApi(429, 'LIMITE_RAGGIUNTO', 'Hai raggiunto il limite di richieste al minuto: riprova tra poco', undefined, Number.isFinite(retry) ? retry : undefined);
};

export const creaLimitiApiGdo = (invia: (req: Request, res: Response, errore: ErroreApi) => void) => {
  const comuni = {
    windowMs: FINESTRA_LIMITE_MS,
    standardHeaders: 'draft-6' as const,
    legacyHeaders: false,
    handler: (req: Request, res: Response) => invia(req, res, rispostaLimite(res)),
  };
  const perChiave = createBootstrapRateLimiter('rl:apigdo-chiave:', {
    ...comuni,
    limit: (_req: Request, res: Response) => chiaveDi(res)?.limiteMinuto ?? LIMITE_MINUTO_CHIAVE,
    keyGenerator: (_req: Request, res: Response) => `chiave:${chiaveDi(res)?.idChiave ?? 'sconosciuta'}`,
  } as never);
  const perGdo = createBootstrapRateLimiter('rl:apigdo-gdo:', {
    ...comuni,
    // Una sola serie di intestazioni: quelle della chiave, che è il limite che chi chiama può cambiare
    standardHeaders: false,
    limit: LIMITE_MINUTO_GDO,
    keyGenerator: (_req: Request, res: Response) => `gdo:${chiaveDi(res)?.idGdo ?? 'sconosciuta'}`,
  } as never);
  return [
    (req: Request, res: Response, next: NextFunction) => perChiave(req, res, next),
    (req: Request, res: Response, next: NextFunction) => perGdo(req, res, next),
  ];
};

/**
 * Richieste al minuto per IP alle API dei dati, contate prima del riconoscimento della chiave: quante ne
 * ammette la chiave con il limite piu' alto. Sostituisce, per queste API, il limite generale di /api per IP,
 * che fermava un'integrazione da un solo indirizzo sotto i limiti della sua chiave (middlewares.ts).
 */
export const LIMITE_MINUTO_IP = LIMITE_MINUTO_MASSIMO_CHIAVE;

/** Limite per IP delle API dei dati: oltre, l'errore stabile LIMITE_RAGGIUNTO con Retry-After. */
export const limiteIpApiGdo = createBootstrapRateLimiter('rl:apigdo-ip:', {
  windowMs: FINESTRA_LIMITE_MS,
  limit: LIMITE_MINUTO_IP,
  // Una sola serie di intestazioni RateLimit: quella della chiave
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: chiaveIp,
  handler: (req: Request, res: Response) => {
    if (primaRichiestaOltreIlLimite(req)) {
      AuditLogService.getInstance().rateLimitExceeded(req, 'api');
      log.warn('Limite per IP delle API dei dati superato', { ip: req.ip, path: req.path });
    }
    const richiestaId = randomUUID();
    res.setHeader('X-Request-Id', richiestaId);
    res.setHeader('X-Fidelity-Api-Version', VERSIONE_API);
    res.setHeader('Retry-After', String(secondiAllaRipresa(req, FINESTRA_LIMITE_MS)));
    const { stato, corpo } = rispostaErrore(rispostaLimite(res), richiestaId);
    res.status(stato).json(corpo);
  },
});
