/*
 * I mattoni per leggere l'SVG scritto da pdftocairo: etichette, matrici, tracciati. Niente parser XML:
 * cairo scrive una forma sola e semplice, e qui serve sapere anche dove sta ogni etichetta nel testo,
 * per poterlo filtrare. L'SVG viene da un PDF caricato: ogni lettura avanza sempre, senza tornare indietro,
 * e davanti a qualcosa che cairo non scrive si ferma.
 */

/** La pagina c'è ma non se ne ricava niente: il messaggio dice perché, il dettaglio serve al log. */
export class PaginaNonLeggibile extends Error {
  constructor(
    messaggio: string,
    readonly dettaglio = '',
  ) {
    super(messaggio);
  }
}

export interface Etichetta {
  nome: string;
  chiude: boolean;
  /** Si chiude da sé: `<path .../>`. */
  sola: boolean;
  /** Dove comincia nel testo: riconosce un oggetto disegnato. */
  inizio: number;
  fine: number;
  /** Gli attributi, con le proprietà di `style` accanto: cairo 1.16 scrive i colori lì, cairo 1.18 no. */
  attributi: Map<string, string>;
}

const NOME = /\/?([\w:-]+)/y;
const ATTRIBUTO = /\s+([\w:-]+)="/y;
const FINE = /\s*(\/?)>/y;

const trova = (regola: RegExp, svg: string, da: number): RegExpExecArray | null => {
  regola.lastIndex = da;
  return regola.exec(svg);
};

function aggiungiStile(stile: string, attributi: Map<string, string>): void {
  for (const proprieta of stile.split(';')) {
    const due = proprieta.indexOf(':');
    const nome = proprieta.slice(0, due).trim();
    if (due > 0 && !attributi.has(nome)) attributi.set(nome, proprieta.slice(due + 1).trim());
  }
}

function leggiEtichetta(svg: string, inizio: number): Etichetta {
  const nome = trova(NOME, svg, inizio + 1);
  if (!nome) throw new PaginaNonLeggibile('SVG non riconosciuto');
  const attributi = new Map<string, string>();
  let i = NOME.lastIndex;
  for (let attributo = trova(ATTRIBUTO, svg, i); attributo; attributo = trova(ATTRIBUTO, svg, i)) {
    const da = ATTRIBUTO.lastIndex;
    // Non con l'espressione regolare: il valore può essere un'immagine di molti MB
    const a = svg.indexOf('"', da);
    if (a < 0) throw new PaginaNonLeggibile('SVG incompleto');
    attributi.set(attributo[1], svg.slice(da, a));
    i = a + 1;
  }
  const chiusura = trova(FINE, svg, i);
  if (!chiusura) throw new PaginaNonLeggibile('SVG non riconosciuto');
  const stile = attributi.get('style');
  if (stile) aggiungiStile(stile, attributi);
  return { nome: nome[1], chiude: svg[inizio + 1] === '/', sola: chiusura[1] === '/', inizio, fine: FINE.lastIndex, attributi };
}

/** Le etichette nell'ordine del testo, fra `da` e `a`. Il testo fra un'etichetta e l'altra non interessa. */
export function* etichette(svg: string, da = 0, a = svg.length): Generator<Etichetta> {
  for (let i = svg.indexOf('<', da); i >= 0 && i < a; i = svg.indexOf('<', i)) {
    if (svg.startsWith('<?', i)) {
      i += 2;
      continue;
    }
    const etichetta = leggiEtichetta(svg, i);
    yield etichetta;
    i = etichetta.fine;
  }
}

/** Il nome in un rimando `url(#nome)`. */
export const nomeNelRimando = (valore: string | undefined): string | null => valore?.match(/^url\(#([^)]+)\)/)?.[1] ?? null;

/** Il rimando di `<use>` e `<image>`: cairo scrive xlink:href, SVG 2 ammette href. */
export const collegamento = (attributi: Map<string, string>): string => attributi.get('xlink:href') ?? attributi.get('href') ?? '';

export function numero(attributi: Map<string, string>, nome: string, predefinito = 0): number {
  const valore = Number(attributi.get(nome) ?? predefinito);
  return Number.isFinite(valore) ? valore : predefinito;
}

// ─── Matrici e riquadri ─────────────────────────────────────────────

/** Come in SVG: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrice = readonly [number, number, number, number, number, number];
export const IDENTITA: Matrice = [1, 0, 0, 1, 0, 0];

export function matrice(trasformazione: string | undefined): Matrice {
  const [, nome, argomenti] = trasformazione?.match(/^\s*(\w+)\(([^)]*)\)/) ?? [];
  const n = (argomenti ?? '').split(/[ ,]+/).map(Number);
  if (nome === 'matrix' && n.length === 6) return n as unknown as Matrice;
  if (nome === 'translate') return [1, 0, 0, 1, n[0], n[1] ?? 0];
  return IDENTITA;
}

export const componi = (a: Matrice, b: Matrice): Matrice => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

export const applica = (m: Matrice, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Sinistra, alto, destra, basso: in punti dell'SVG. */
export type Lati = readonly [number, number, number, number];
export const NESSUNA_AREA: Lati = [Infinity, Infinity, -Infinity, -Infinity];

export const taglia = (a: Lati, b: Lati): Lati => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
export const unisci = (a: Lati, b: Lati): Lati => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** Un lato così corto non si vede: è un oggetto fuori dalla sua maschera o dalla pagina. */
const LATO_MINIMO = 0.4;
export const siVede = ([x0, y0, x1, y1]: Lati, minimo = LATO_MINIMO): boolean => x1 - x0 >= minimo && y1 - y0 >= minimo;

// ─── Tracciati ──────────────────────────────────────────────────────

/** Un attributo `d`: cairo usa solo M, L, C e Z con coordinate assolute. */
export interface Tracciato {
  /** La sequenza dei comandi, per esempio "MLLLZ". */
  comandi: string;
  /** Linee e curve. */
  tratti: number;
  /** x e y alternati, punti di controllo compresi. */
  punti: number[];
}

export function leggiTracciato(d: string): Tracciato {
  const pezzi = /[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/g;
  let comandi = '';
  let tratti = 0;
  const punti: number[] = [];
  for (let pezzo = pezzi.exec(d); pezzo; pezzo = pezzi.exec(d)) {
    const testo = pezzo[0];
    if (testo === 'L' || testo === 'C') tratti++;
    if (testo >= 'A') comandi += testo;
    else punti.push(Number(testo));
  }
  return { comandi, tratti, punti };
}

export const unisciTracciati = (tracciati: readonly Tracciato[]): Tracciato => ({
  comandi: tracciati.map((t) => t.comandi).join(''),
  tratti: tracciati.reduce((somma, t) => somma + t.tratti, 0),
  punti: tracciati.flatMap((t) => t.punti),
});

export function latiDeiPunti(punti: readonly number[], m: Matrice): Lati {
  let [x0, y0, x1, y1] = NESSUNA_AREA;
  for (let i = 0; i + 1 < punti.length; i += 2) {
    const [x, y] = applica(m, punti[i], punti[i + 1]);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

export const latiDelRettangolo = (x: number, y: number, w: number, h: number, m: Matrice): Lati =>
  latiDeiPunti([x, y, x + w, y, x + w, y + h, x, y + h], m);
