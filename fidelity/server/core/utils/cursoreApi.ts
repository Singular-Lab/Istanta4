import crypto from 'node:crypto';
import { ErroreApi } from './erroriApi';

/**
 * Cursore delle API dei dati (spec fidelity/api-per-gdo): un token opaco con la posizione della pagina dopo
 * e l'impronta della richiesta. Se la richiesta cambia (parametri, campi, ordine...) il cursore non vale più.
 * È un cursore di posizione, non a chiave: se i dati cambiano fra una pagina e l'altra le righe possono spostarsi.
 */

/** JSON con le chiavi in ordine: la stessa richiesta dà sempre lo stesso testo. */
export const jsonStabile = (valore: unknown): string => {
  const ordina = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(ordina);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, ordina((v as Record<string, unknown>)[k])]));
    return v;
  };
  return JSON.stringify(ordina(valore));
};

export const improntaRichiesta = (valore: unknown): string => crypto.createHash('sha256').update(jsonStabile(valore), 'utf8').digest('hex').slice(0, 24);

const firma = (corpo: string, segreto: string): string => crypto.createHmac('sha256', segreto).update(corpo).digest('base64url').slice(0, 22);

export const creaCursore = (posizione: number, impronta: string, segreto: string): string => {
  const corpo = Buffer.from(JSON.stringify({ p: posizione, h: impronta }), 'utf8').toString('base64url');
  return `${corpo}.${firma(corpo, segreto)}`;
};

const nonValido = (): never => {
  throw new ErroreApi(400, 'CURSORE_NON_VALIDO', 'Il cursore non è valido per questa richiesta: ripartire dalla prima pagina', 'cursore');
};

/** La posizione del cursore, o errore se è alterato o appartiene a un'altra richiesta. */
export const leggiCursore = (cursore: string, impronta: string, segreto: string): number => {
  const [corpo, f] = cursore.split('.');
  if (!corpo || !f) return nonValido();
  const attesa = firma(corpo, segreto);
  const a = Buffer.from(f);
  const b = Buffer.from(attesa);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return nonValido();
  try {
    const { p, h } = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8')) as { p?: unknown; h?: unknown };
    if (h !== impronta || typeof p !== 'number' || !Number.isInteger(p) || p < 0) return nonValido();
    return p;
  } catch {
    return nonValido();
  }
};
