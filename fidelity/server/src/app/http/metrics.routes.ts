import { Router, type NextFunction, type Request, type Response } from 'express';
import { BlockList, isIP } from 'node:net';
import { metricsHandler } from '../../shared/observability/metrics.js';

const router = Router();

/** Loopback e reti private, IPv4 e IPv6: BlockList riconosce anche gli IPv4 nella forma ::ffff:a.b.c.d. */
const RETI_INTERNE = new BlockList();
RETI_INTERNE.addSubnet('127.0.0.0', 8, 'ipv4');
RETI_INTERNE.addSubnet('10.0.0.0', 8, 'ipv4');
RETI_INTERNE.addSubnet('172.16.0.0', 12, 'ipv4');
RETI_INTERNE.addSubnet('192.168.0.0', 16, 'ipv4');
RETI_INTERNE.addAddress('::1', 'ipv6');
RETI_INTERNE.addSubnet('fc00::', 7, 'ipv6');

/** Vero se l'indirizzo e' di loopback o di una rete privata. */
export function eIndirizzoInterno(indirizzo: string | undefined): boolean {
  const versione = indirizzo ? isIP(indirizzo) : 0;
  if (!indirizzo || versione === 0) return false;
  return RETI_INTERNE.check(indirizzo, versione === 6 ? 'ipv6' : 'ipv4');
}

/**
 * Prometheus legge /metrics dal container, sulla rete Docker, senza passare da nginx. Una richiesta arrivata
 * da un proxy (X-Forwarded-For o X-Real-IP) o da un indirizzo pubblico viene da fuori: risposta 404, come
 * per una risorsa che non c'e'. Conta l'indirizzo della connessione, non req.ip, che segue il proxy.
 */
export function richiestaDirettaDallaReteInterna(req: Request): boolean {
  if (req.get('X-Forwarded-For') !== undefined || req.get('X-Real-IP') !== undefined) return false;
  return eIndirizzoInterno(req.socket.remoteAddress);
}

const soloDallaReteInterna = (req: Request, res: Response, next: NextFunction): void => {
  if (!richiestaDirettaDallaReteInterna(req)) {
    res.status(404).end();
    return;
  }
  next();
};

router.get('/metrics', soloDallaReteInterna, metricsHandler);

export default router;
