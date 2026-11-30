import type { NextFunction, Request, Response } from 'express';
import { ErroreApi } from '../utils/erroriApi';
import { FINESTRA_LIMITE_MS, LIMITE_MINUTO_CHIAVE, LIMITE_MINUTO_GDO } from '../utils/limitiApi';
import { createBootstrapRateLimiter } from './rateLimiter';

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
