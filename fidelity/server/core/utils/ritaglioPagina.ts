import type { RichiestaRitaglio } from './catalogoDatiApi';

/**
 * Il box ritagliato dalla pagina del volantino (spec fidelity/api-per-gdo, "Storia di una referenza per EAN").
 * Il ritaglio lo fa Olimpo, che ha la pagina del PDF già pronta: getThumbnailMaterialePdfs con
 * ritaglio=x,y,w,h (frazioni della pagina) e lato restituisce solo quel riquadro, in JPEG, con
 * l'intestazione X-Olimpo-Ritaglio. Fidelity lo mette in base64, senza librerie d'immagine.
 *
 * Il ritaglio non c'è (null) quando Olimpo non risponde o risponde con un errore, e quando la risposta non
 * è un ritaglio: un Olimpo che non conosce il parametro dà la pagina intera, o la sua immagine "nessuna foto".
 */

/** Lato più lungo del ritaglio, in pixel: piccolo, da mettere in un elenco. */
export const LATO_MASSIMO_RITAGLIO = 240;

/** Oltre questo peso la risposta non è il ritaglio piccolo che si è chiesto. */
export const PESO_MASSIMO_RITAGLIO = 256 * 1024;

const TEMPO_MASSIMO_MS = 10_000;

/** La risposta di Olimpo, quanto basta per riconoscere un ritaglio. */
export interface RispostaRitaglio {
  tipo: string | null;
  ritaglio: boolean;
  contenuto: Buffer;
}

export type LettoreRitaglio = (indirizzo: string) => Promise<RispostaRitaglio | null>;

/** Una frazione della pagina scritta per l'indirizzo: al più sei decimali, senza zeri inutili. */
const frazione = (valore: number): string => String(Math.round(valore * 1e6) / 1e6);

/** L'indirizzo interno di Olimpo per il ritaglio del box dalla pagina. */
export const indirizzoRitaglio = (baseOlimpo: string, { idOlimpo, pagina, geometria }: RichiestaRitaglio): string => {
  const parametri = new URLSearchParams({
    id: idOlimpo,
    page: String(pagina),
    ritaglio: [geometria.x, geometria.y, geometria.w, geometria.h].map(frazione).join(','),
    lato: String(LATO_MASSIMO_RITAGLIO),
  });
  return `${baseOlimpo.replace(/\/+$/, '')}/materiali/getThumbnailMaterialePdfs?${parametri}`;
};

/** Legge il ritaglio da Olimpo con un tempo massimo; una risposta che non è 200 non è un ritaglio. */
export const leggiRitaglioDaOlimpo: LettoreRitaglio = async (indirizzo) => {
  const risposta = await fetch(indirizzo, { signal: AbortSignal.timeout(TEMPO_MASSIMO_MS) });
  if (!risposta.ok) return null;
  return {
    tipo: risposta.headers.get('content-type'),
    ritaglio: risposta.headers.get('x-olimpo-ritaglio') === '1',
    contenuto: Buffer.from(await risposta.arrayBuffer()),
  };
};

/**
 * Il box ritagliato dalla pagina in Olimpo, come data:image/jpeg;base64; null se Olimpo non lo dà.
 * Non lancia mai: un ritaglio mancante non fa fallire la chiamata.
 */
export const ritaglioDelBox = async (
  richiesta: RichiestaRitaglio,
  baseOlimpo: string,
  leggi: LettoreRitaglio = leggiRitaglioDaOlimpo
): Promise<string | null> => {
  try {
    const risposta = await leggi(indirizzoRitaglio(baseOlimpo, richiesta));
    if (!risposta?.ritaglio || !(risposta.tipo ?? '').toLowerCase().startsWith('image/jpeg')) return null;
    if (risposta.contenuto.length === 0 || risposta.contenuto.length > PESO_MASSIMO_RITAGLIO) return null;
    return `data:image/jpeg;base64,${risposta.contenuto.toString('base64')}`;
  } catch {
    return null;
  }
};
