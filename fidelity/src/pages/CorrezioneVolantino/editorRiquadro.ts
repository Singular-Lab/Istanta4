import { LATO_MINIMO, riquadroNellaPagina } from "../../../lib/correzioneVolantino/geometria";
import type { RiquadroPagina } from "../../../lib/correzioneVolantino/tipi";

/**
 * Conti dell'editor della posizione di un box (spec correzione-volantino): spostamento e
 * ridimensionamento col puntatore, frecce della tastiera, disegno di un box nuovo e campi in
 * percentuale. Tutto in frazioni della pagina (da 0 a 1, origine in alto a sinistra) come
 * RiquadroPagina. Il riquadro resta sempre dentro la pagina, come vuole il server
 * (problemaDelRiquadro): spostando, ridimensionando e disegnando si ferma ai bordi. Un box che
 * arriva fuori pagina dai dati del volantino rientra alla prima mossa. Funzioni pure.
 */

/** Le maniglie del riquadro scelto, coi punti cardinali: n in alto, o a sinistra. */
export type Maniglia = "n" | "s" | "e" | "o" | "ne" | "no" | "se" | "so";
export type Trascinamento = "sposta" | Maniglia;

/** In senso orario dall'angolo in alto a sinistra. */
export const MANIGLIE: readonly Maniglia[] = ["no", "n", "ne", "e", "se", "s", "so", "o"];

export interface Punto {
  x: number;
  y: number;
}

/** Un rettangolo sullo schermo, come lo dà getBoundingClientRect. */
export interface Rettangolo {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Lato minimo di un riquadro ridimensionato o disegnato: abbastanza da poterlo ancora prendere. */
export const LATO_MINIMO_EDITOR = 0.005;
/** Passi delle frecce: un millesimo della pagina, un centesimo con Maiusc. */
export const PASSO_FRECCIA = 0.001;
export const PASSO_FRECCIA_GRANDE = 0.01;

const TOLLERANZA = 1e-6;
/** Quanto un riquadro può sbordare senza essere fuori pagina: lo stesso arrotondamento che tollera il server. */
const TOLLERANZA_BORDO = 0.001;

const limita = (valore: number, minimo: number, massimo: number): number => Math.min(massimo, Math.max(minimo, valore));
const arrotonda = (valore: number): number => Math.round(valore * 1e6) / 1e6;

/** Il riquadro a sei decimali, come lo scrive il server. */
export const arrotondaRiquadro = (riquadro: RiquadroPagina): RiquadroPagina => ({
  x: arrotonda(riquadro.x),
  y: arrotonda(riquadro.y),
  w: arrotonda(riquadro.w),
  h: arrotonda(riquadro.h),
});

/** Il punto della pagina sotto il puntatore, in frazioni della pagina (anche fuori, durante un trascinamento). */
export const puntoNellaPagina = (pagina: Rettangolo, x: number, y: number): Punto => ({
  x: pagina.width > 0 ? (x - pagina.left) / pagina.width : 0,
  y: pagina.height > 0 ? (y - pagina.top) / pagina.height : 0,
});

/** L'ultimo passo di ogni conto: sei decimali e niente che sbordi per l'arrotondamento. */
const nellaPagina = (riquadro: RiquadroPagina): RiquadroPagina => arrotondaRiquadro(riquadroNellaPagina(arrotondaRiquadro(riquadro)));

/**
 * Il riquadro spostato, sempre dentro la pagina: si ferma ai bordi con le sue misure. Un riquadro
 * più grande della pagina si riduce alla pagina.
 */
export function sposta(riquadro: RiquadroPagina, dx: number, dy: number): RiquadroPagina {
  const w = Math.min(riquadro.w, 1);
  const h = Math.min(riquadro.h, 1);
  const x = limita(riquadro.x + dx, 0, 1 - w);
  const y = limita(riquadro.y + dy, 0, 1 - h);
  return nellaPagina({ x, y, w, h });
}

/**
 * Il riquadro ridimensionato da una maniglia: si muovono solo i lati della maniglia, l'opposto
 * resta fermo. Un lato non scende sotto il minimo (né sotto quello che il box aveva già, se era più
 * piccolo) e non esce dalla pagina; un box fuori pagina rientra prima di ridimensionarlo.
 */
export function ridimensiona(riquadro: RiquadroPagina, maniglia: Maniglia, dx: number, dy: number): RiquadroPagina {
  const dentro = sposta(riquadro, 0, 0);
  const minimoW = Math.max(LATO_MINIMO, Math.min(LATO_MINIMO_EDITOR, dentro.w));
  const minimoH = Math.max(LATO_MINIMO, Math.min(LATO_MINIMO_EDITOR, dentro.h));
  let sinistra = dentro.x;
  let destra = dentro.x + dentro.w;
  let alto = dentro.y;
  let basso = dentro.y + dentro.h;
  if (maniglia.includes("o")) sinistra = limita(sinistra + dx, 0, Math.max(0, destra - minimoW));
  if (maniglia.includes("e")) destra = limita(destra + dx, Math.min(1, sinistra + minimoW), 1);
  if (maniglia.includes("n")) alto = limita(alto + dy, 0, Math.max(0, basso - minimoH));
  if (maniglia.includes("s")) basso = limita(basso + dy, Math.min(1, alto + minimoH), 1);
  return nellaPagina({ x: sinistra, y: alto, w: destra - sinistra, h: basso - alto });
}

/** Il riquadro dopo un trascinamento dal punto d'inizio: `delta` è lo spostamento del puntatore in frazioni della pagina. */
export const trascina = (iniziale: RiquadroPagina, tipo: Trascinamento, delta: Punto): RiquadroPagina =>
  tipo === "sposta" ? sposta(iniziale, delta.x, delta.y) : ridimensiona(iniziale, tipo, delta.x, delta.y);

const FRECCE: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Il riquadro spostato da una freccia (con Maiusc il passo grande); null per gli altri tasti. */
export function spostaConTasto(riquadro: RiquadroPagina, tasto: string, grande: boolean): RiquadroPagina | null {
  const verso = FRECCE[tasto];
  if (!verso) return null;
  const passo = grande ? PASSO_FRECCIA_GRANDE : PASSO_FRECCIA;
  return sposta(riquadro, verso[0] * passo, verso[1] * passo);
}

/**
 * Il riquadro disegnato trascinando da `inizio` a `fine`, in qualunque verso, tagliato ai bordi
 * della pagina. Null se è troppo piccolo (un clic senza trascinare, o tutto fuori dalla pagina).
 */
export function riquadroDisegnato(inizio: Punto, fine: Punto): RiquadroPagina | null {
  const sinistra = limita(Math.min(inizio.x, fine.x), 0, 1);
  const destra = limita(Math.max(inizio.x, fine.x), 0, 1);
  const alto = limita(Math.min(inizio.y, fine.y), 0, 1);
  const basso = limita(Math.max(inizio.y, fine.y), 0, 1);
  if (destra - sinistra < LATO_MINIMO_EDITOR || basso - alto < LATO_MINIMO_EDITOR) return null;
  return nellaPagina({ x: sinistra, y: alto, w: destra - sinistra, h: basso - alto });
}

/**
 * Il riquadro sborda dalla pagina oltre l'arrotondamento che il server tollera: succede solo a un
 * box che arriva così dai dati del volantino o a valori scritti a mano, e non si salva.
 */
export const fuoriPagina = (riquadro: RiquadroPagina): boolean =>
  riquadro.x < -TOLLERANZA_BORDO ||
  riquadro.y < -TOLLERANZA_BORDO ||
  riquadro.x + riquadro.w > 1 + TOLLERANZA_BORDO ||
  riquadro.y + riquadro.h > 1 + TOLLERANZA_BORDO;

export const stessoRiquadro = (a: RiquadroPagina | null, b: RiquadroPagina | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    Math.abs(a.x - b.x) < TOLLERANZA &&
    Math.abs(a.y - b.y) < TOLLERANZA &&
    Math.abs(a.w - b.w) < TOLLERANZA &&
    Math.abs(a.h - b.h) < TOLLERANZA);

/** Un box senza posizione si piazza al centro della pagina, da spostare. */
export const RIQUADRO_PREDEFINITO: RiquadroPagina = { x: 0.4, y: 0.4, w: 0.2, h: 0.2 };

export type LatoRiquadro = keyof RiquadroPagina;

/** Il valore in percentuale della pagina, come si scrive nei campi: "12,5". */
export const inPercentuale = (valore: number): string => String(Number((valore * 100).toFixed(2))).replace(".", ",");

/** Il valore scritto nel campo (percentuale, virgola o punto) in frazione della pagina; null se non è un numero. */
export function daPercentuale(testo: string): number | null {
  const pulito = testo.trim().replace(",", ".");
  if (pulito === "") return null;
  const numero = Number(pulito);
  return Number.isFinite(numero) ? arrotonda(numero / 100) : null;
}

/** Posizione e misure del riquadro in percentuale della pagina, per lo stile di un elemento posizionato. */
export const stileRiquadro = (riquadro: RiquadroPagina): { left: string; top: string; width: string; height: string } => ({
  left: `${riquadro.x * 100}%`,
  top: `${riquadro.y * 100}%`,
  width: `${riquadro.w * 100}%`,
  height: `${riquadro.h * 100}%`,
});

/** Il cursore di una maniglia. */
export const CURSORE_MANIGLIA: Readonly<Record<Maniglia, string>> = {
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  o: "ew-resize",
  ne: "nesw-resize",
  so: "nesw-resize",
  no: "nwse-resize",
  se: "nwse-resize",
};

/** Dove sta la maniglia sul riquadro, in percentuale del riquadro. */
export const posizioneManiglia = (maniglia: Maniglia): { left: string; top: string } => ({
  left: maniglia.includes("o") ? "0%" : maniglia.includes("e") ? "100%" : "50%",
  top: maniglia.includes("n") ? "0%" : maniglia.includes("s") ? "100%" : "50%",
});

/** Nome della maniglia per le tecnologie assistive. */
export const NOME_MANIGLIA: Readonly<Record<Maniglia, string>> = {
  n: "lato in alto",
  s: "lato in basso",
  e: "lato destro",
  o: "lato sinistro",
  ne: "angolo in alto a destra",
  no: "angolo in alto a sinistra",
  se: "angolo in basso a destra",
  so: "angolo in basso a sinistra",
};
