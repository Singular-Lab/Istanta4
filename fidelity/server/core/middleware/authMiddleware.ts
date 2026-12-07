import { NextFunction, Request, Response } from 'express';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { TIPO_UTENTI } from '../../../lib/enums';
import { BadRequestError, UnauthorizedError } from '../../../lib/errors';
import config from '../config';
import { chiamaHttp } from '../http/clienteHttp';
import { log } from '../logger';
import { AuditLogService } from '../services/AuditLogService';
import { getRedisClient } from '../../src/shared/cache/redis.client';
import { calculateSessionTimeout } from '../session';

/**
 * Middleware di autenticazione migliorato
 * Verifica sia i token JWT (tramite header Authorization) che le sessioni utente
 * Supporta anche le risposte personalizzate in base al formato richiesto (JSON/HTML)
 */
const INTERNAL_REQUEST_TS_HEADER = 'x-internal-request-ts';
const INTERNAL_REQUEST_SIGNATURE_HEADER = 'x-internal-request-signature';

function safeCompareSignatures(received: string, expected: string): boolean {
  const receivedBuffer = Buffer.from(received, 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');

  if (receivedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(receivedBuffer, expectedBuffer);
}

function buildInternalRequestSignature(secret: string, method: string, originalUrl: string, timestamp: string): string {
  const payload = `${method}\n${originalUrl}\n${timestamp}`;
  return createHmac('sha256', secret).update(payload).digest('hex');
}

function isValidSignedInternalRequest(req: Request): boolean {
  const secret = config.INTERNAL_REQUEST_SECRET;

  if (!secret) {
    return false;
  }

  const timestampHeader = req.get(INTERNAL_REQUEST_TS_HEADER);
  const signatureHeader = req.get(INTERNAL_REQUEST_SIGNATURE_HEADER);

  if (!timestampHeader || !signatureHeader) {
    return false;
  }

  const timestampMs = Number(timestampHeader);
  if (!Number.isFinite(timestampMs)) {
    log.warn('Internal signed request rejected: invalid timestamp format', {
      path: req.originalUrl,
      method: req.method
    });
    return false;
  }

  const allowedWindowMs = config.INTERNAL_REQUEST_WINDOW_MS || 60_000;
  if (Math.abs(Date.now() - timestampMs) > allowedWindowMs) {
    log.warn('Internal signed request rejected: timestamp out of window', {
      path: req.originalUrl,
      method: req.method,
      windowMs: allowedWindowMs
    });
    return false;
  }

  const expectedSignature = buildInternalRequestSignature(
    secret,
    req.method.toUpperCase(),
    req.originalUrl,
    String(timestampMs)
  );

  const isValid = safeCompareSignatures(signatureHeader, expectedSignature);
  if (!isValid) {
    log.warn('Internal signed request rejected: signature mismatch', {
      path: req.originalUrl,
      method: req.method
    });
  }

  return isValid;
}

/**
 * Bearer rifiutati da Olympus, ricordati per poco: chi ripete richieste con un token non valido non fa
 * chiamare Olympus a ogni richiesta. Solo i rifiuti espliciti (autorizzato:false, 401, 403), mai gli errori
 * di rete o di Olympus; i bearer accettati non si ricordano, cosi' una revoca vale dalla richiesta dopo.
 * Su Redis, quando e' pronto, valgono per tutti i processi; in memoria per il processo, con un tetto.
 */
const DURATA_RIFIUTO_BEARER_MS = 30_000;
const MASSIMO_RIFIUTI_IN_MEMORIA = 10_000;
const PREFISSO_RIFIUTO_BEARER = 'auth:bearer-rifiutato:';

/** Impronta del token -> fine del ricordo. */
const rifiutiInMemoria = new Map<string, number>();

const improntaBearer = (token: string): string => createHash('sha256').update(token).digest('hex');

async function bearerGiaRifiutato(impronta: string): Promise<boolean> {
  const fine = rifiutiInMemoria.get(impronta);
  if (fine !== undefined) {
    if (fine > Date.now()) return true;
    rifiutiInMemoria.delete(impronta);
  }
  const redis = getRedisClient();
  if (!redis) return false;
  try {
    return (await redis.exists(`${PREFISSO_RIFIUTO_BEARER}${impronta}`)) === 1;
  } catch {
    // Redis non risponde: si chiede a Olympus, come senza il ricordo
    return false;
  }
}

async function ricordaRifiutoBearer(impronta: string): Promise<void> {
  if (rifiutiInMemoria.size >= MASSIMO_RIFIUTI_IN_MEMORIA) {
    // La Map tiene l'ordine di inserimento: esce il ricordo piu' vecchio
    const piuVecchio = rifiutiInMemoria.keys().next().value;
    if (piuVecchio !== undefined) rifiutiInMemoria.delete(piuVecchio);
  }
  rifiutiInMemoria.set(impronta, Date.now() + DURATA_RIFIUTO_BEARER_MS);
  const redis = getRedisClient();
  if (!redis) return;
  try {
    await redis.set(`${PREFISSO_RIFIUTO_BEARER}${impronta}`, '1', 'PX', DURATA_RIFIUTO_BEARER_MS);
  } catch {
    // Resta il ricordo del processo
  }
}

/**
 * Come authMiddleware, ma accetta anche il bearer di Olympus al posto della sessione.
 * Va usato solo sulle route che Istanta chiama da server (getKitByPromo,
 * clearAllFilesKitRuntime, richiediConfigMapDatafields, invioMaterialeAdFP).
 */
export const integrationAuthMiddleware = (req: Request, res: Response, next: NextFunction) => {
  res.locals.accettaBearer = true;
  return authMiddleware(req, res, next);
};

export const authMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (isValidSignedInternalRequest(req)) {
      log.debug('Autenticazione interna firmata riuscita', {
        method: req.method,
        path: req.originalUrl
      });
      res.locals.authVia = 'internal';
      return next();
    }

    // Bearer di Olympus: vale solo sulle route di integrazione, altrove serve la sessione.
    if (req.headers['authorization'] && res.locals.accettaBearer) {
      const authHeader = req.headers['authorization'];
      if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        try {
          const token = authHeader.split(' ')[1];
          const impronta = improntaBearer(token ?? '');
          // Rifiutato da poco: stessa risposta, senza richiamare Olympus
          if (await bearerGiaRifiutato(impronta)) {
            throw new UnauthorizedError({ message: 'Token non valido o scaduto' });
          }
          // Categoria passaporto (10 s): senza timeout un Olympus bloccato tiene appese tutte le richieste con bearer.
          const risposta = await chiamaHttp(`${config.OLYMPUS_IP_ADDRESS}/auth/checkIdentity`, {
            headers: {
              'fico-secret': config.FICO_SECRET as string,
              'Authorization': `Bearer ${token}`
            },
            categoria: 'passaporto',
            idempotente: true
          });
          // Olympus risponde 200 anche ai token che non riconosce, con autorizzato:false;
          // un altro stato o un corpo non JSON valgono come rifiuto.
          let data: { autorizzato?: boolean } | null = null;
          if (risposta.ok) data = await risposta.json().catch(() => null) as { autorizzato?: boolean } | null;
          else await risposta.body?.cancel().catch(() => undefined);
          if (data?.autorizzato !== true) {
            // Si ricorda solo il rifiuto esplicito di Olympus, non un suo errore o un corpo illeggibile
            const rifiutoEsplicito = (risposta.ok && data?.autorizzato === false) || risposta.status === 401 || risposta.status === 403;
            if (rifiutoEsplicito) await ricordaRifiutoBearer(impronta);
            throw new UnauthorizedError({ message: 'Token non valido o scaduto' });
          }
          res.locals.authVia = 'bearer';
          return next();
        } catch (error) {
          throw new UnauthorizedError({
            message: 'Errore durante la verifica del token',
            cause: error instanceof Error ? error : new Error('Unknown error')
          });
        }
      } else {
        log.warn('Header Authorization presente ma formato non valido', { path: req.originalUrl });
        throw new BadRequestError({
          message: 'Formato del token non valido',
          details: { authorization: 'Deve essere nel formato "Bearer TOKEN"' }
        });
      }
    }

    if (req.headers['authorization'] && !req.session.id_utente) {
      // Nessun sistema noto chiama altre route con il bearer: se succede, va visto nei log.
      log.warn('Bearer ignorato su una route non di integrazione', {
        path: req.originalUrl,
        method: req.method,
        ip: req.ip
      });
    }

    // Verifica dell'autenticazione tramite sessione
    if (!req.session.id_utente) {
      log.warn('Autenticazione fallita: Nessuna sessione utente valida trovata', {
        sessionId: req.sessionID,
        ip: req.ip,
        path: req.path
      });
      throw new UnauthorizedError({
        message: 'Non autenticato',
        i18nKey: 'error.auth.session_expired'
      });
    }

    // Verifica scadenza sessione con timeout dinamico per ruolo
    const userType = req.session.tipo_utente;
    const lastActivity = req.session.lastActivity ? new Date(req.session.lastActivity) : new Date();
    const now = new Date();
    const timeout = calculateSessionTimeout(userType, lastActivity);
    const timeSinceActivity = now.getTime() - lastActivity.getTime();

    if (timeSinceActivity > timeout) {
      const isGdoIstanta = userType === TIPO_UTENTI.GDO && config.AD_TENANT_ID != null;
      const userId = req.session.id_utente;

      AuditLogService.getInstance().sessionExpired(req, userId);

      req.session.destroy((err) => {
        if (err) log.error('Error destroying expired session:', { error: err, userId });
      });
      res.clearCookie('sid_fidelity_promo');

      // Richieste AJAX/API: risposta JSON differenziata per tipo di scadenza
      if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(401).json({
          success: false,
          error: isGdoIstanta ? 'ISTANTA_LOGIN_REQUIRED' : 'SESSION_EXPIRED',
          message: isGdoIstanta
            ? 'Sessione scaduta. Effettua il login tramite Istanta.'
            : 'Sessione scaduta per inattività',
          expired: true,
          istantaRequired: isGdoIstanta
        });
      }

      // Richieste browser: redirect al login differenziato per GDO Istanta
      return res.redirect(isGdoIstanta ? '/login?reason=istanta_required' : '/login?reason=session_expired');
    }

    // Aggiorna lastActivity e maxAge del cookie
    req.session.lastActivity = now;
    req.session.cookie.maxAge = timeout;

    if (timeSinceActivity > 5 * 60 * 1000) {
      log.info('Session activity update', {
        userId: req.session.id_utente,
        inactiveMinutes: Math.round(timeSinceActivity / 60000),
        timeoutMinutes: Math.round(timeout / 60000),
        userType
      });
    }

    return next();
  } catch (error) {
    // Gestione centralizzata degli errori
    log.error('Auth middleware error:', error);

    // Determina il formato di risposta in base all'header Accept
    const wantsJSON = req.xhr || req.headers.accept?.includes('application/json');

    if (error instanceof UnauthorizedError) {
      if (wantsJSON) {
        res.status(401).json({
          success: false,
          message: error.message,
          error: 'authentication_required',
          details: error.details
        });
      } else {
        // Per richieste non-JSON si potrebbe reindirizzare alla pagina di login
        // res.redirect('/login?redirect=' + encodeURIComponent(req.originalUrl));
        res.status(401).json({ message: error.message });
      }
    } else if (error instanceof BadRequestError) {
      res.status(400).json({
        success: false,
        message: error.message,
        error: 'bad_request',
        details: error.details
      });
    } else {
      // Errore generico
      res.status(500).json({
        success: false,
        message: 'Errore interno durante l\'autenticazione',
        error: 'internal_server_error'
      });
    }
  }
};
