import type { RiquadroPagina } from './tipi';

/**
 * Le colonne della geometria di una referenza (pag, x, y, w, h, w_page, h_page, perc_ingombro,
 * aspect_ratio) e il riquadro del box nella sua pagina, nei due sensi. Funzioni pure.
 *
 * Le fonti scrivono la geometria in due modi (server/core/utils/referenzaStampata.ts):
 * - lo storico (Plugin) con x relativa alla pagina e perc_ingombro in percentuale (0-100);
 * - Istanta con x relativa alla doppia pagina (le pagine destre partono da w_page) e perc_ingombro
 *   come frazione (0-1).
 * Chi legge decide riga per riga: una x da w_page in su è della doppia pagina. Una correzione scrive
 * la riga nello stesso modo in cui era scritta, così la lettura non cambia significato: le colonne
 * nuove si ricavano dal riquadro con la convenzione della riga.
 */

export interface ColonneGeometria {
  pag?: number | string | null;
  x?: number | string | null;
  y?: number | string | null;
  w?: number | string | null;
  h?: number | string | null;
  w_page?: number | string | null;
  h_page?: number | string | null;
  perc_ingombro?: number | string | null;
  aspect_ratio?: number | string | null;
}

/** Come la riga scrive la geometria. */
export interface ConvenzioneGeometria {
  /** x relativa alla doppia pagina: la pagina parte da w_page (pagine destre di Istanta). */
  doppiaPagina: boolean;
  /** perc_ingombro in percentuale (0-100) invece che come frazione (0-1). */
  percentuale: boolean;
  /** Larghezza e altezza della pagina nelle unità della riga. */
  larghezza: number;
  altezza: number;
}

/** Le colonne da scrivere per un riquadro. */
export interface ColonneDelRiquadro {
  pag: number;
  x: number;
  y: number;
  w: number;
  h: number;
  w_page: number;
  h_page: number;
  perc_ingombro: number;
}

/** Senza nessuna misura della pagina (box disegnato in un kit senza geometria): una pagina di 1000 di larghezza. */
export const LARGHEZZA_PAGINA_PREDEFINITA = 1000;

/**
 * Un riquadro deve stare nella pagina (spec correzione-volantino, "Riquadro del box spostato e
 * ridimensionato"): si tollera solo l'arrotondamento di chi lo disegna.
 */
const TOLLERANZA_BORDO = 0.001;
/** Lato minimo del riquadro, in frazione della pagina. */
export const LATO_MINIMO = 0.002;

export function numero(valore: unknown): number | null {
  if (valore === null || valore === undefined || valore === '') return null;
  const convertito = typeof valore === 'number' ? valore : Number(valore);
  return Number.isFinite(convertito) ? convertito : null;
}

const arrotonda = (valore: number, cifre = 4): number => {
  const fattore = 10 ** cifre;
  return Math.round(valore * fattore) / fattore;
};

/** Il numero della pagina (da 1), se c'è. */
export function paginaDellaRiga(riga: Pick<ColonneGeometria, 'pag'>): number | null {
  const pagina = numero(riga.pag);
  return pagina !== null && Number.isInteger(pagina) && pagina >= 1 ? pagina : null;
}

/**
 * Il riquadro della riga nella sua pagina, da 0 a 1, senza tagliarlo ai bordi (a differenza della
 * lettura degli insight): un box fuori pagina si vede fuori pagina e si può riportare dentro.
 * Null senza geometria completa.
 */
export function riquadroDellaRiga(riga: ColonneGeometria): RiquadroPagina | null {
  const [x, y, w, h, larghezza, altezza] = [riga.x, riga.y, riga.w, riga.h, riga.w_page, riga.h_page].map(numero);
  if (paginaDellaRiga(riga) === null || x === null || y === null || w === null || h === null || larghezza === null || altezza === null) return null;
  if (larghezza <= 0 || altezza <= 0) return null;
  const xPagina = x >= larghezza ? x - larghezza : x;
  return {
    x: arrotonda(xPagina / larghezza, 6),
    y: arrotonda(y / altezza, 6),
    w: arrotonda(w / larghezza, 6),
    h: arrotonda(h / altezza, 6),
  };
}

/** Larghezza/altezza della pagina secondo la riga. */
export function proporzioneDellaRiga(riga: Pick<ColonneGeometria, 'w_page' | 'h_page'>): number | null {
  const [larghezza, altezza] = [riga.w_page, riga.h_page].map(numero);
  return larghezza !== null && altezza !== null && larghezza > 0 && altezza > 0 ? arrotonda(larghezza / altezza, 6) : null;
}

/** Il riquadro è utilizzabile: numeri veri, lati non nulli, tutto nella pagina. Null se va bene, altrimenti il motivo. */
export function problemaDelRiquadro(riquadro: unknown): string | null {
  if (!riquadro || typeof riquadro !== 'object') return 'Riquadro mancante';
  const { x, y, w, h } = riquadro as Record<string, unknown>;
  if (![x, y, w, h].every(valore => typeof valore === 'number' && Number.isFinite(valore))) return 'Il riquadro deve avere x, y, w e h numerici';
  const [rx, ry, rw, rh] = [x, y, w, h] as number[];
  if (rw < LATO_MINIMO || rh < LATO_MINIMO) return 'Il riquadro è troppo piccolo';
  if (rx < -TOLLERANZA_BORDO || ry < -TOLLERANZA_BORDO || rx + rw > 1 + TOLLERANZA_BORDO || ry + rh > 1 + TOLLERANZA_BORDO) {
    return 'Il riquadro esce dalla pagina';
  }
  return null;
}

/** Il riquadro portato dentro la pagina, se sborda solo per l'arrotondamento. */
export function riquadroNellaPagina(riquadro: RiquadroPagina): RiquadroPagina {
  const x = Math.min(Math.max(0, riquadro.x), 1);
  const y = Math.min(Math.max(0, riquadro.y), 1);
  return { x, y, w: Math.min(riquadro.w, 1 - x), h: Math.min(riquadro.h, 1 - y) };
}

/** Il kit scrive perc_ingombro in percentuale: almeno una riga ha un valore oltre 1. */
export const percentualeNelKit = (righe: ReadonlyArray<Pick<ColonneGeometria, 'perc_ingombro'>>): boolean =>
  righe.some(riga => (numero(riga.perc_ingombro) ?? 0) > 1);

/** La riga scrive x sulla doppia pagina (x da w_page in su). */
const sullaDoppiaPagina = (riga: ColonneGeometria): boolean => {
  const [x, larghezza] = [numero(riga.x), numero(riga.w_page)];
  return x !== null && larghezza !== null && larghezza > 0 && x >= larghezza;
};

/**
 * La convenzione di una riga che ha la geometria, per riscriverla dopo una correzione. Null senza
 * misure della pagina (si usa convenzioneDellaPagina).
 */
export function convenzioneDellaRiga(riga: ColonneGeometria, percentualeKit: boolean): ConvenzioneGeometria | null {
  const [larghezza, altezza] = [numero(riga.w_page), numero(riga.h_page)];
  if (larghezza === null || altezza === null || larghezza <= 0 || altezza <= 0) return null;
  const perc = numero(riga.perc_ingombro);
  return {
    doppiaPagina: sullaDoppiaPagina(riga),
    percentuale: perc !== null && perc > 1 ? true : perc !== null && perc > 0 ? false : percentualeKit,
    larghezza,
    altezza,
  };
}

/**
 * La convenzione per una riga nuova (box disegnato) nella pagina: quella delle altre righe della
 * stessa pagina; senza, la doppia pagina se nel kit le pagine della stessa parità sono scritte così.
 * Le misure della pagina dalle righe della pagina, poi da quelle del kit, poi dalla proporzione data.
 */
export function convenzioneDellaPagina(
  righe: readonly ColonneGeometria[],
  pagina: number,
  proporzioneRiserva: number | null,
): ConvenzioneGeometria {
  const percentuale = percentualeNelKit(righe);
  const conMisure = righe.filter(riga => convenzioneDellaRiga(riga, percentuale) !== null);
  const dellaPagina = conMisure.filter(riga => paginaDellaRiga(riga) === pagina);
  const riferimento = dellaPagina[0] ?? conMisure[0];
  const doppiaPagina = dellaPagina.length > 0
    ? dellaPagina.some(sullaDoppiaPagina)
    : conMisure.some(riga => sullaDoppiaPagina(riga) && (paginaDellaRiga(riga) ?? 0) % 2 === pagina % 2);
  if (riferimento) {
    const base = convenzioneDellaRiga(riferimento, percentuale) as ConvenzioneGeometria;
    return { ...base, doppiaPagina, percentuale };
  }
  const proporzione = proporzioneRiserva && proporzioneRiserva > 0 ? proporzioneRiserva : 210 / 297;
  return {
    doppiaPagina,
    percentuale,
    larghezza: LARGHEZZA_PAGINA_PREDEFINITA,
    altezza: arrotonda(LARGHEZZA_PAGINA_PREDEFINITA / proporzione, 3),
  };
}

/** Le colonne di un riquadro nella convenzione data: l'inverso della lettura della riga. */
export function colonneDelRiquadro(pagina: number, riquadro: RiquadroPagina, convenzione: ConvenzioneGeometria): ColonneDelRiquadro {
  const { larghezza, altezza } = convenzione;
  // Sulla doppia pagina una x sotto w_page si leggerebbe come pagina sinistra: il box resta dal bordo in poi
  const xPagina = convenzione.doppiaPagina ? Math.max(0, riquadro.x) : riquadro.x;
  const x = xPagina * larghezza + (convenzione.doppiaPagina ? larghezza : 0);
  const area = Math.max(0, riquadro.w) * Math.max(0, riquadro.h);
  return {
    pag: pagina,
    x: arrotonda(x, 3),
    y: arrotonda(riquadro.y * altezza, 3),
    w: arrotonda(riquadro.w * larghezza, 3),
    h: arrotonda(riquadro.h * altezza, 3),
    w_page: larghezza,
    h_page: altezza,
    perc_ingombro: convenzione.percentuale ? arrotonda(area * 100, 4) : arrotonda(area, 6),
  };
}

/**
 * aspect_ratio si riscrive solo se era la proporzione del box (larghezza/altezza nelle unità della
 * riga): altrimenti è un dato d'altro (la foto) e resta com'era.
 */
export function aspectRatioDopo(riga: ColonneGeometria, nuove: Pick<ColonneDelRiquadro, 'w' | 'h'>): number | undefined {
  const [prima, w, h] = [numero(riga.aspect_ratio), numero(riga.w), numero(riga.h)];
  if (prima === null || w === null || h === null || h <= 0 || nuove.h <= 0) return undefined;
  if (Math.abs(prima - w / h) > 0.01 * Math.max(1, Math.abs(prima))) return undefined;
  return arrotonda(nuove.w / nuove.h, 6);
}
