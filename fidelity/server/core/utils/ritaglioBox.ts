/**
 * Il box ritagliato dalla pagina del volantino (spec fidelity/api-per-gdo, "Storia di una referenza per EAN").
 * Il ritaglio lo fa Olimpo, che ha l'immagine della pagina del PDF già pronta: getThumbnailMaterialePdfs con
 * ritaglio=x,y,w,h (frazioni della pagina rifilata), lato e proporzione (larghezza diviso altezza della pagina
 * rifilata, per lasciare fuori l'abbondanza) restituisce solo quel riquadro, in JPEG, con l'intestazione
 * X-Olimpo-Ritaglio. Fidelity non tocca l'immagine: per l'indirizzo passa dal suo proxy, per il base64 la mette
 * in base64, senza librerie d'immagine.
 *
 * Il ritaglio piccolo resta in cache (Redis) per un giorno, legato a PDF, pagina, riquadro e proporzione: con
 * questi uguali il ritaglio non cambia (spec fidelity/api-per-gdo, "Dato sempre aggiornato"). Non si conserva il
 * ritaglio che Olimpo dice di non conservare (no-store): viene dalla pagina a 150 dpi, e quando quella a 300 dpi
 * sarà pronta il ritaglio verrà più nitido.
 *
 * Il sito delle offerte usa anche il ritaglio grande, con la sua chiave, il suo limite di peso e una durata in
 * cache più breve (sitoPubblico/immagini.ts). Senza un lato indicato vale sempre quello piccolo.
 */

import type { CacheConsultazione } from '../services/cacheConsultazione';
import { urlOlimpo } from './urlOlimpo';

/** Il box da ritagliare dalla pagina del PDF del volantino in Olimpo. */
export interface RichiestaRitaglio {
  /** Il guid Olimpo del PDF del volantino. */
  idPdf: string;
  /** La pagina del PDF, contata da 1. */
  pagina: number;
  /** Il riquadro del box sulla pagina rifilata, in frazioni da 0 a 1, già dentro la pagina. */
  riquadro: { x: number; y: number; w: number; h: number };
  /** Larghezza diviso altezza della pagina rifilata; null se non si conosce: allora vale l'immagine intera. */
  proporzione: number | null;
}

/** Lato più lungo del ritaglio piccolo in base64, in pixel: da mettere in un elenco. */
export const LATO_RITAGLIO_PICCOLO = 240;

/** Lato più lungo del ritaglio dell'indirizzo, in pixel: il più grande che Olimpo dà. */
export const LATO_RITAGLIO_GRANDE = 1200;

export type LatoRitaglio = typeof LATO_RITAGLIO_PICCOLO | typeof LATO_RITAGLIO_GRANDE;

/** Oltre questo peso la risposta non è il ritaglio piccolo che si è chiesto. */
export const PESO_MASSIMO_RITAGLIO = 256 * 1024;

/** Lo stesso limite per il ritaglio grande. */
export const PESO_MASSIMO_RITAGLIO_GRANDE = 1536 * 1024;

const TEMPO_MASSIMO_MS = 10_000;

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Una frazione scritta per l'indirizzo: al più sei decimali, senza zeri inutili. */
const frazione = (valore: number): string => String(Math.round(valore * 1e6) / 1e6);

const testoRiquadro = ({ riquadro }: RichiestaRitaglio): string =>
  [riquadro.x, riquadro.y, riquadro.w, riquadro.h].map(frazione).join(',');

/** I parametri di Olimpo per il ritaglio, con il lato chiesto; senza proporzione il parametro non c'è. */
const parametriRitaglio = (richiesta: RichiestaRitaglio, lato: number): Record<string, string> => ({
  id: richiesta.idPdf,
  page: String(richiesta.pagina),
  ritaglio: testoRiquadro(richiesta),
  lato: String(lato),
  ...(richiesta.proporzione !== null ? { proporzione: frazione(richiesta.proporzione) } : {}),
});

/**
 * L'indirizzo del ritaglio grande, relativo al proxy di Fidelity: il catalogo lo completa con l'origine del
 * server. Il proxy inoltra la richiesta a Olimpo così com'è.
 */
export const urlRitaglio = (richiesta: RichiestaRitaglio): string =>
  urlOlimpo('/materiali/getThumbnailMaterialePdfs', parametriRitaglio(richiesta, LATO_RITAGLIO_GRANDE));

/** L'indirizzo interno di Olimpo per il ritaglio. */
export const indirizzoRitaglio = (baseOlimpo: string, richiesta: RichiestaRitaglio, lato: LatoRitaglio = LATO_RITAGLIO_PICCOLO): string =>
  `${baseOlimpo.replace(/\/+$/, '')}/materiali/getThumbnailMaterialePdfs?${new URLSearchParams(parametriRitaglio(richiesta, lato))}`;

/** La risposta di Olimpo, quanto basta per riconoscere un ritaglio e sapere se si può conservare. */
export interface RispostaRitaglio {
  tipo: string | null;
  ritaglio: boolean;
  conservabile: boolean;
  contenuto: Buffer;
}

export type LettoreRitaglio = (indirizzo: string) => Promise<RispostaRitaglio | null>;

/** Legge il ritaglio da Olimpo con un tempo massimo; una risposta che non è 200 non è un ritaglio. */
export const leggiRitaglioDaOlimpo: LettoreRitaglio = async (indirizzo) => {
  const risposta = await fetch(indirizzo, { signal: AbortSignal.timeout(TEMPO_MASSIMO_MS) });
  if (!risposta.ok) return null;
  return {
    tipo: risposta.headers.get('content-type'),
    ritaglio: risposta.headers.get('x-olimpo-ritaglio') === '1',
    conservabile: !/no-store/i.test(risposta.headers.get('cache-control') ?? ''),
    contenuto: Buffer.from(await risposta.arrayBuffer()),
  };
};

/** Il ritaglio letto da Olimpo, e se si può conservare. */
export interface RitaglioLetto {
  immagine: string;
  conservabile: boolean;
}

/** Il PDF è un guid di Olimpo, la pagina un intero da 1, il riquadro dentro la pagina e non vuoto. */
const richiestaValida = ({ idPdf, pagina, riquadro: r, proporzione }: RichiestaRitaglio): boolean =>
  GUID.test(idPdf)
  && Number.isInteger(pagina) && pagina >= 1
  && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0
  && r.x + r.w <= 1 + 1e-6 && r.y + r.h <= 1 + 1e-6
  && (proporzione === null || (Number.isFinite(proporzione) && proporzione > 0.2 && proporzione < 5));

/**
 * Il box ritagliato dalla pagina in Olimpo, come data:image/jpeg;base64; null se Olimpo non lo dà.
 * Non lancia mai: un ritaglio mancante non fa fallire la chiamata. Una risposta senza X-Olimpo-Ritaglio
 * (un Olimpo vecchio dà la pagina intera, o l'immagine "nessuna foto") non è un ritaglio.
 */
export const ritaglioDelBox = async (
  richiesta: RichiestaRitaglio,
  baseOlimpo: string,
  leggi: LettoreRitaglio = leggiRitaglioDaOlimpo,
  lato: LatoRitaglio = LATO_RITAGLIO_PICCOLO
): Promise<RitaglioLetto | null> => {
  if (!richiestaValida(richiesta)) return null;
  const pesoMassimo = lato === LATO_RITAGLIO_GRANDE ? PESO_MASSIMO_RITAGLIO_GRANDE : PESO_MASSIMO_RITAGLIO;
  try {
    const risposta = await leggi(indirizzoRitaglio(baseOlimpo, richiesta, lato));
    if (!risposta?.ritaglio || !(risposta.tipo ?? '').toLowerCase().startsWith('image/jpeg')) return null;
    if (risposta.contenuto.length === 0 || risposta.contenuto.length > pesoMassimo) return null;
    return { immagine: `data:image/jpeg;base64,${risposta.contenuto.toString('base64')}`, conservabile: risposta.conservabile };
  } catch {
    return null;
  }
};

/** Quanto resta in cache un ritaglio piccolo: un giorno al più. */
export const DURATA_CACHE_RITAGLIO_SECONDI = 24 * 60 * 60;

/** Un ritaglio grande pesa decine di volte di più: in cache resta un'ora, per non riempire Redis. */
export const DURATA_CACHE_RITAGLIO_GRANDE_SECONDI = 60 * 60;

/** La chiave in cache del ritaglio: lato, PDF, pagina, riquadro e proporzione, così un box diverso non si confonde. */
export const chiaveCacheRitaglio = (richiesta: RichiestaRitaglio, lato: LatoRitaglio = LATO_RITAGLIO_PICCOLO): string =>
  `api-gdo:ritaglio:${lato}:${richiesta.idPdf.toLowerCase()}:${richiesta.pagina}:${testoRiquadro(richiesta)}:${richiesta.proporzione === null ? 'intera' : frazione(richiesta.proporzione)}`;

const RITAGLIO_IN_CACHE = /^data:image\/jpeg;base64,/;

/** Il valore in cache, o null quando non c'è o la cache non risponde. */
const dallaCache = async (cache: CacheConsultazione, chiave: string): Promise<unknown> => {
  try {
    return await cache.leggi<unknown>(chiave);
  } catch {
    return null;
  }
};

/**
 * Il ritaglio dalla cache o, se non c'è, da Olimpo, messo in cache senza aspettare quando Olimpo lo
 * permette. Si mette in cache solo un ritaglio vero: quello che Olimpo non dà si richiede alla chiamata dopo.
 * Una cache che non risponde vale come vuota; un valore in cache che non è un ritaglio si ignora.
 */
export const ritaglioDallaCache = async (
  richiesta: RichiestaRitaglio,
  baseOlimpo: string,
  cache: CacheConsultazione,
  lato: LatoRitaglio,
  leggi: LettoreRitaglio = leggiRitaglioDaOlimpo
): Promise<RitaglioLetto | null> => {
  if (!richiestaValida(richiesta)) return null;
  const chiave = chiaveCacheRitaglio(richiesta, lato);
  const inCache = await dallaCache(cache, chiave);
  if (typeof inCache === 'string' && RITAGLIO_IN_CACHE.test(inCache)) return { immagine: inCache, conservabile: true };

  const letto = await ritaglioDelBox(richiesta, baseOlimpo, leggi, lato);
  if (letto?.conservabile) {
    const durata = lato === LATO_RITAGLIO_GRANDE ? DURATA_CACHE_RITAGLIO_GRANDE_SECONDI : DURATA_CACHE_RITAGLIO_SECONDI;
    void Promise.resolve()
      .then(() => cache.scrivi(chiave, letto.immagine, durata))
      .catch(() => undefined);
  }
  return letto;
};

/** L'immagine del ritaglio piccolo, dalla cache o da Olimpo; null se Olimpo non lo dà. */
export const ritaglioRicordato = async (
  richiesta: RichiestaRitaglio,
  baseOlimpo: string,
  cache: CacheConsultazione,
  leggi: LettoreRitaglio = leggiRitaglioDaOlimpo
): Promise<string | null> => (await ritaglioDallaCache(richiesta, baseOlimpo, cache, LATO_RITAGLIO_PICCOLO, leggi))?.immagine ?? null;
