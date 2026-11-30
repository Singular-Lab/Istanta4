import crypto from 'node:crypto';
import { jsonStabile } from './cursoreApi';

/**
 * ETag delle risposte dei dati: calcolato sul contenuto senza i campi che cambiano a ogni chiamata
 * (aggiornato_il, timestamp). Se coincide con If-None-Match, la risposta è 304 senza corpo.
 */
const CAMPI_VOLATILI = ['aggiornato_il', 'timestamp'];

export const etagDi = (corpo: Record<string, unknown>): string => {
  const stabile = Object.fromEntries(Object.entries(corpo).filter(([k]) => !CAMPI_VOLATILI.includes(k)));
  return `W/"${crypto.createHash('sha256').update(jsonStabile(stabile), 'utf8').digest('hex').slice(0, 32)}"`;
};

const senzaDebole = (v: string): string => v.trim().replace(/^W\//, '');

/** Vero se l'intestazione If-None-Match contiene questo ETag (o *). */
export const corrisponde = (ifNoneMatch: string | undefined, etag: string): boolean => {
  if (!ifNoneMatch) return false;
  const voci = ifNoneMatch.split(',').map(senzaDebole);
  return voci.includes('*') || voci.includes(senzaDebole(etag));
};
