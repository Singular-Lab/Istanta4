import { pezziDi, type Pezzo } from '../area';
import type { ElementiPagina, ElementoPagina, GraficaConosciuta, PaginaDaLeggere } from '../tipi';

/** Una pagina inventata di 500 x 700 punti; i riquadri dei finti sono in punti: x, y, larghezza, altezza. */
export const LARGA = 500;
export const ALTA = 700;

export type Lati = readonly [number, number, number, number];
type Disegno = Omit<ElementoPagina, 'n'>;

export const riquadro = ([x, y, w, h]: Lati) => ({ x: x / LARGA, y: y / ALTA, w: w / LARGA, h: h / ALTA });

export const disegno = (lati: Lati, dati: Partial<Disegno> = {}): Disegno => ({
  tipo: 'forma', riquadro: riquadro(lati), colore: '#ffffff', sfumatura: null, opacita: 1, segno: null, tratti: 3,
  ritagliato: false, lettere: 0, cifre: false, ...dati,
});

export const foto = (lati: Lati, colore: string | null = null): Disegno => disegno(lati, { tipo: 'foto', tratti: 0, colore });

/** Un testo su una riga: l'altezza del riquadro è quella delle lettere. */
export const testo = (lati: Lati, dati: Partial<Disegno> = {}): Disegno =>
  disegno(lati, { tipo: 'testo', colore: '#222222', tratti: 90, segno: `90.${lati.join('-')}`, lettere: 6, ...dati });

/** Una scritta disegnata lettera per lettera, ognuna larga `w`: la stessa lettera ha sempre lo stesso segno. */
export const scritta = (parola: string, [x, y, w, h]: Lati, colore = '#ffffff'): Disegno[] =>
  parola.split('').map((lettera, i) => disegno([x + i * (w + 4), y, w, h], { colore, tratti: 20, segno: `20.${lettera}` }));

/** I numeri degli elementi: di solito consecutivi, in Olimpo possono avere dei salti. */
export const pagina = (disegni: readonly Disegno[], numero = (posto: number): number => posto): ElementiPagina => ({
  proporzione: LARGA / ALTA, larghezza: LARGA, altezza: ALTA, elementi: disegni.map((dati, i) => ({ n: numero(i), ...dati })),
});

export const pezzi = (disegni: readonly Disegno[]): Pezzo[] => pezziDi(pagina(disegni));

export const interna = (numero: number, disegni: readonly Disegno[], box: readonly Lati[] = [[20, 300, 200, 200]]): PaginaDaLeggere =>
  ({ pagina: numero, elementi: pagina(disegni), box: box.map(riquadro) });

export const grafica = (id: string, segni: string[], dati: Partial<GraficaConosciuta> = {}): GraficaConosciuta =>
  ({ id, ruolo: 'titolo', segni, testo: null, immagine: null, confermata: true, ...dati });
