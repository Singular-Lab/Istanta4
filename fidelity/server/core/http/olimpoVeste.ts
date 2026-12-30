import { createHash } from 'node:crypto';
import type { GeometriaPagina } from '../../../lib/insightVolantino/tipi';
import { CIFRE_IMPRONTA } from '../../../lib/sitoWeb/percorsi';
import { campi, interoFra, isColore, uno } from '../../../lib/sitoWeb/validatori';
import type { ElementiPagina, ElementoPagina, ImmagineVeste, LarghezzaEstratto, Sfumatura } from '../../../lib/sitoWeb/veste/tipi';
import config from '../config';
import { chiamaHttp, erroreDiConnessionePrimaDellInvio } from './clienteHttp';
import { ErroreRispostaOlimpo } from './olimpo';

/**
 * Le due letture di Olimpo per la veste del sito: gli elementi disegnati in una pagina del PDF e
 * l'estratto di alcuni di loro. Cio' che arriva si salva e finisce nel sito: qui si controllano forma e
 * misure, e si tengono solo i campi conosciuti.
 */

/** Olimpo legge una pagina alla volta e ha un limite suo: oltre questo tempo non risponde piu'. */
const TEMPO_MASSIMO_MS = 120_000;
/** Una pagina normale sta fra 100 e 300 KB. */
const BYTE_MASSIMI_ELEMENTI = 16 * 1024 * 1024;
/** I volantini veri arrivano a circa 2.000 per pagina. Il processo che li legge risponde anche ad altri: il lavoro resta piccolo. */
const ELEMENTI_MASSIMI = 5000;
/** Un titolo sta sotto i 100 KB; una foto di fondo pesa di piu'. */
const BYTE_MASSIMI_ESTRATTO = 2 * 1024 * 1024;
const LATO_MASSIMO_ESTRATTO = 6000;
/** Se Olimpo non dice quando riprovare. */
const ATTESA_PREDEFINITA_S = 30;
const ATTESA_MASSIMA_S = 600;

/** La coda di Olimpo e' piena: non e' un errore del PDF, si ripassa dopo `attesaMs`. */
export class OlimpoOccupato extends Error {
  constructor(readonly attesaMs: number) {
    super(`Olimpo e' occupato: riprovare fra ${Math.round(attesaMs / 1000)} s`);
    this.name = 'OlimpoOccupato';
  }
}

/** Una pagina con troppi elementi: per chi legge e' come una che Olimpo non riesce ad aprire. */
export class PaginaTroppoPiena extends Error {
  constructor(quanti: number) {
    super(`La pagina ha ${quanti} elementi, piu' di ${ELEMENTI_MASSIMI}`);
    this.name = 'PaginaTroppoPiena';
  }
}

/** La pagina non si legge, e riprovare non cambia niente. */
export const isPaginaNonLeggibile = (errore: unknown): boolean =>
  errore instanceof PaginaTroppoPiena || (errore instanceof ErroreRispostaOlimpo && errore.status === 422);

/** Spento o in riavvio. */
const ATTESA_SPENTO_MS = 5 * 60_000;
/** Va aggiornato da qualcuno: non succede in pochi minuti. */
export const ATTESA_DA_AGGIORNARE_MS = 60 * 60_000;

/** Un Olimpo che non conosce ancora le due rotte risponde come a chi non ha il passaporto. */
export const isOlimpoDaAggiornare = (errore: unknown): boolean => errore instanceof ErroreRispostaOlimpo && [401, 403].includes(errore.status);

/**
 * Fra quanto ripassare se non e' Olimpo che non riesce a leggere il PDF, ma e' lui a non poter lavorare:
 * occupato, spento o da aggiornare. Null per ogni altro errore, che puo' dipendere dal PDF.
 */
export function attesaDiOlimpo(errore: unknown): number | null {
  if (errore instanceof OlimpoOccupato) return errore.attesaMs;
  // 502: davanti a Olimpo c'e' un proxy. Non puo' essere il PDF, che si legge in un processo a parte
  const isSpento = erroreDiConnessionePrimaDellInvio(errore) || (errore instanceof ErroreRispostaOlimpo && errore.status === 502);
  if (isSpento) return ATTESA_SPENTO_MS;
  return isOlimpoDaAggiornare(errore) ? ATTESA_DA_AGGIORNARE_MS : null;
}

interface PaginaPdf {
  /** L'id del PDF in Olimpo. */
  idPdf: string;
  /** Da 1. */
  pagina: number;
  /** Larghezza/altezza della pagina rifilata, come per le miniature. */
  proporzione: number;
}

/** Un estratto con il suo contenuto, da salvare in immagini_veste. */
export interface EstrattoVeste extends ImmagineVeste {
  contenuto: Buffer;
}

async function chiedi(rotta: string, { idPdf, pagina, proporzione }: PaginaPdf, altri: Record<string, string>, signal?: AbortSignal): Promise<Response> {
  const percorso = `/veste/${rotta}`;
  const parametri = new URLSearchParams({ id: idPdf, page: String(pagina), proporzione: String(proporzione), ...altri });
  const risposta = await chiamaHttp(`${config.OLYMPUS_IP_ADDRESS}${percorso}?${parametri}`, {
    categoria: 'lettura', timeoutMs: TEMPO_MASSIMO_MS, idempotente: true, signal,
  });
  if (risposta.ok) return risposta;
  await risposta.body?.cancel().catch(() => undefined);
  if (risposta.status === 503) {
    const secondi = Number(risposta.headers.get('retry-after')) || ATTESA_PREDEFINITA_S;
    throw new OlimpoOccupato(Math.min(Math.max(secondi, 1), ATTESA_MASSIMA_S) * 1000);
  }
  throw new ErroreRispostaOlimpo(percorso, risposta.status);
}

/** Il corpo, fermandosi appena supera il limite. */
async function corpoEntro(risposta: Response, massimo: number): Promise<Buffer> {
  const lettore = risposta.body?.getReader();
  if (!lettore) return Buffer.alloc(0);
  const pezzi: Uint8Array[] = [];
  let byte = 0;
  try {
    for (let letto = await lettore.read(); !letto.done; letto = await lettore.read()) {
      byte += letto.value.byteLength;
      if (byte > massimo) throw new Error(`Risposta di Olimpo oltre ${massimo} byte`);
      pezzi.push(letto.value);
    }
  } finally {
    await lettore.cancel().catch(() => undefined);
  }
  return Buffer.concat(pezzi);
}

// ─── Elementi ───────────────────────────────────────────────────────

const numeroFra = (valore: unknown, minimo: number, massimo: number): valore is number =>
  typeof valore === 'number' && valore >= minimo && valore <= massimo;

const SEGNO = /^\d{1,9}\.[0-9a-f]{12}$/;

/** I riquadri sono gia' tagliati al bordo della pagina: resta solo l'arrotondamento. */
const SBORDO = 0.01;

function leggiRiquadro(valore: unknown): GeometriaPagina | null {
  const { x, y, w, h } = campi(valore) ?? {};
  const misura = (n: unknown): n is number => numeroFra(n, -SBORDO, 1 + SBORDO);
  return misura(x) && misura(y) && misura(w) && misura(h) ? { x, y, w, h } : null;
}

function leggiSfumatura(valore: unknown): Sfumatura | null {
  const { angolo, fermate } = campi(valore) ?? {};
  if (!numeroFra(angolo, -360, 360) || !Array.isArray(fermate) || fermate.length === 0) return null;
  const lette = fermate.map(fermata => {
    const { a, colore } = campi(fermata) ?? {};
    return numeroFra(a, 0, 1) && isColore(colore) ? { a, colore } : null;
  }).filter(fermata => fermata !== null);
  return lette.length === fermate.length ? { angolo, fermate: lette } : null;
}

const INTERO_MASSIMO = 1_000_000_000;

function leggiElemento(valore: unknown): ElementoPagina | null {
  const { n, tipo, riquadro, colore, sfumatura, opacita, segno, tratti, ritagliato, lettere, cifre } = campi(valore) ?? {};
  const dove = leggiRiquadro(riquadro);
  const sfuma = leggiSfumatura(sfumatura);
  const valido = interoFra(n, 0, INTERO_MASSIMO) && uno(['forma', 'testo', 'foto'], tipo) && dove !== null
    && (colore === null || isColore(colore)) && (sfumatura === null || sfuma !== null) && numeroFra(opacita, 0, 1)
    && (segno === null || (typeof segno === 'string' && SEGNO.test(segno)))
    && interoFra(tratti, 0, INTERO_MASSIMO) && interoFra(lettere, 0, INTERO_MASSIMO)
    && typeof ritagliato === 'boolean' && typeof cifre === 'boolean';
  return valido
    ? { n, tipo, riquadro: dove, colore, sfumatura: sfuma, opacita, segno, tratti, ritagliato, lettere, cifre } as ElementoPagina
    : null;
}

function leggiElementi(valore: unknown): ElementiPagina | null {
  const { proporzione, larghezza, altezza, elementi } = campi(valore) ?? {};
  // In punti: un manifesto grande sta sotto i 20.000
  if (!numeroFra(proporzione, 0.05, 20) || !numeroFra(larghezza, 1, 20_000) || !numeroFra(altezza, 1, 20_000) || !Array.isArray(elementi)) return null;
  if (elementi.length > ELEMENTI_MASSIMI) throw new PaginaTroppoPiena(elementi.length);
  const letti = elementi.map(leggiElemento).filter(elemento => elemento !== null);
  // L'ordine e' quello di disegno; un numero puo' mancare, se il suo oggetto sta fuori dalla pagina
  const inOrdine = letti.every(({ n }, i) => i === 0 || n > letti[i - 1].n);
  return inOrdine && letti.length === elementi.length ? { proporzione, larghezza, altezza, elementi: letti } : null;
}

/** Gli elementi disegnati in una pagina. Se la pagina non si legge l'errore e' isPaginaNonLeggibile. */
export async function elementiPagina(pagina: PaginaPdf, signal?: AbortSignal): Promise<ElementiPagina> {
  const risposta = await chiedi('elementiPagina', pagina, {}, signal);
  const letti = leggiElementi(JSON.parse((await corpoEntro(risposta, BYTE_MASSIMI_ELEMENTI)).toString('utf8')));
  if (!letti) throw new Error('Gli elementi della pagina mandati da Olimpo non hanno la forma prevista');
  return letti;
}

// ─── Estratto ───────────────────────────────────────────────────────

/** "12-40,44": i numeri vicini in un intervallo solo. */
export function intervalli(elementi: readonly number[]): string {
  const gruppi: Array<[number, number]> = [];
  for (const n of [...new Set(elementi)].sort((a, b) => a - b)) {
    const ultimo = gruppi.at(-1);
    if (ultimo && n === ultimo[1] + 1) ultimo[1] = n;
    else gruppi.push([n, n]);
  }
  return gruppi.map(([da, a]) => (da === a ? String(da) : `${da}-${a}`)).join(',');
}

const isWebp = (contenuto: Buffer): boolean =>
  contenuto.length > 12 && contenuto.toString('latin1', 0, 4) === 'RIFF' && contenuto.toString('latin1', 8, 12) === 'WEBP';

/** I soli elementi chiesti, WebP con trasparenza. */
export async function estrattoPagina(
  pagina: PaginaPdf, elementi: readonly number[], larghezzaChiesta: LarghezzaEstratto, signal?: AbortSignal
): Promise<EstrattoVeste> {
  const risposta = await chiedi('estrattoPagina', pagina, { elementi: intervalli(elementi), larghezza: String(larghezzaChiesta) }, signal);
  const contenuto = await corpoEntro(risposta, BYTE_MASSIMI_ESTRATTO);
  const [larghezza, altezza] = ['x-larghezza', 'x-altezza'].map(nome => Number(risposta.headers.get(nome)));
  if (!isWebp(contenuto) || !interoFra(larghezza, 1, LATO_MASSIMO_ESTRATTO) || !interoFra(altezza, 1, LATO_MASSIMO_ESTRATTO)) {
    throw new Error('L\'estratto mandato da Olimpo non e\' un\'immagine WebP con le sue misure');
  }
  return { impronta: createHash('sha256').update(contenuto).digest('hex').slice(0, CIFRE_IMPRONTA), larghezza, altezza, contenuto };
}
