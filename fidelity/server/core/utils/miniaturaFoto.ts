/**
 * La foto di una referenza, piccola, in base64 (spec fidelity/api-per-gdo, "Storia di una referenza per EAN").
 * La riduce Olimpo: getThumbNailOnDemand con width e height restituisce la foto web "performante" (WebP)
 * ridotta dentro quel quadrato, senza ingrandirla. Fidelity la mette in base64, senza librerie d'immagine.
 *
 * La miniatura non c'è (null) quando il guid non è di Olimpo, quando Olimpo non risponde o risponde con un
 * errore, e quando la risposta non è un'immagine o è troppo pesante per essere la miniatura chiesta.
 *
 * La miniatura resta in cache (Redis) per un giorno, legata al guid: la foto Olimpo con quel guid non cambia,
 * una foto nuova ha un guid nuovo (spec fidelity/api-per-gdo, "Dato sempre aggiornato").
 */

import type { CacheConsultazione } from '../services/cacheConsultazione';

/** Lato più lungo della miniatura, in pixel: piccola, da mettere in un elenco. */
export const LATO_MASSIMO_MINIATURA = 240;

/** Oltre questo peso la risposta non è la miniatura piccola che si è chiesta. */
export const PESO_MASSIMO_MINIATURA = 256 * 1024;

const TEMPO_MASSIMO_MS = 10_000;

/** Olimpo scrive il tipo dall'estensione del file ("image/jpg"): questi sono i tipi che si accettano. */
const TIPI_IMMAGINE: Readonly<Record<string, string>> = {
  'image/webp': 'image/webp',
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/png': 'image/png',
  'image/gif': 'image/gif',
};

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** La risposta di Olimpo, quanto basta per riconoscere una miniatura. */
export interface RispostaMiniatura {
  tipo: string | null;
  contenuto: Buffer;
}

export type LettoreMiniatura = (indirizzo: string) => Promise<RispostaMiniatura | null>;

/** L'indirizzo interno di Olimpo per la foto ridotta. */
export const indirizzoMiniatura = (baseOlimpo: string, guid: string): string => {
  const parametri = new URLSearchParams({
    guidId: guid,
    width: String(LATO_MASSIMO_MINIATURA),
    height: String(LATO_MASSIMO_MINIATURA),
    performante: 'true',
  });
  return `${baseOlimpo.replace(/\/+$/, '')}/foto/getThumbNailOnDemand?${parametri}`;
};

/** Legge la foto ridotta da Olimpo con un tempo massimo; una risposta che non è 200 non è una miniatura. */
export const leggiMiniaturaDaOlimpo: LettoreMiniatura = async (indirizzo) => {
  const risposta = await fetch(indirizzo, { signal: AbortSignal.timeout(TEMPO_MASSIMO_MS) });
  if (!risposta.ok) return null;
  return { tipo: risposta.headers.get('content-type'), contenuto: Buffer.from(await risposta.arrayBuffer()) };
};

/**
 * La foto Olimpo con questo guid, ridotta, come data:<tipo>;base64; null se Olimpo non la dà.
 * Non lancia mai: una miniatura mancante non fa fallire la chiamata.
 */
export const miniaturaDellaFoto = async (
  guid: string,
  baseOlimpo: string,
  leggi: LettoreMiniatura = leggiMiniaturaDaOlimpo
): Promise<string | null> => {
  if (!GUID.test(guid)) return null;
  try {
    const risposta = await leggi(indirizzoMiniatura(baseOlimpo, guid));
    const tipo = TIPI_IMMAGINE[(risposta?.tipo ?? '').split(';')[0].trim().toLowerCase()];
    if (!risposta || !tipo) return null;
    if (risposta.contenuto.length === 0 || risposta.contenuto.length > PESO_MASSIMO_MINIATURA) return null;
    return `data:${tipo};base64,${risposta.contenuto.toString('base64')}`;
  } catch {
    return null;
  }
};

/** Quanto resta in cache una miniatura: un giorno al più. */
export const DURATA_CACHE_MINIATURA_SECONDI = 24 * 60 * 60;

/** La chiave in cache della miniatura di una foto; il lato è nella chiave, così una misura diversa non si confonde. */
export const chiaveCacheMiniatura = (guid: string): string =>
  `api-gdo:miniatura:${LATO_MASSIMO_MINIATURA}:${guid.toLowerCase()}`;

const MINIATURA_IN_CACHE = /^data:image\/[a-z]+;base64,/;

/** Il valore in cache, o null quando non c'è o la cache non risponde. */
const dallaCache = async (cache: CacheConsultazione, chiave: string): Promise<unknown> => {
  try {
    return await cache.leggi<unknown>(chiave);
  } catch {
    return null;
  }
};

/**
 * La miniatura della foto dalla cache o, se non c'è, da Olimpo, messa in cache senza aspettare.
 * Si mette in cache solo una miniatura vera: quella che Olimpo non dà si richiede alla chiamata dopo.
 * Una cache che non risponde vale come vuota; un valore in cache che non è una miniatura si ignora.
 */
export const miniaturaRicordata = async (
  guid: string,
  baseOlimpo: string,
  cache: CacheConsultazione,
  leggi: LettoreMiniatura = leggiMiniaturaDaOlimpo
): Promise<string | null> => {
  if (!GUID.test(guid)) return null;
  const chiave = chiaveCacheMiniatura(guid);
  const inCache = await dallaCache(cache, chiave);
  if (typeof inCache === 'string' && MINIATURA_IN_CACHE.test(inCache)) return inCache;

  const miniatura = await miniaturaDellaFoto(guid, baseOlimpo, leggi);
  if (miniatura !== null) {
    void Promise.resolve()
      .then(() => cache.scrivi(chiave, miniatura, DURATA_CACHE_MINIATURA_SECONDI))
      .catch(() => undefined);
  }
  return miniatura;
};
