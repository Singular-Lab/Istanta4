import type { ElementiPagina, ElementoPagina, GraficaConosciuta, ImmagineVeste } from '../../../../../../lib/sitoWeb/veste/tipi';
import type { EstrattoVeste } from '../../../../http/olimpoVeste';

/** Pagine disegnate a mano per le prove: poche forme grandi, che il lettore distingue senza incertezze. */

export const elemento = (n: number, altro: Partial<ElementoPagina> = {}): ElementoPagina => ({
  n, tipo: 'forma', riquadro: { x: 0.3, y: 0.3, w: 0.4, h: 0.12 }, colore: '#c00000', sfumatura: null, opacita: 1,
  segno: null, tratti: 0, ritagliato: false, lettere: 0, cifre: false, ...altro,
});

export const pagina = (...elementi: ElementoPagina[]): ElementiPagina => ({ proporzione: 0.7, larghezza: 595, altezza: 850, elementi });

export const SEGNO_TITOLO = '200.aaaaaaaaaaaa';
export const SEGNO_TESTATA = '150.bbbbbbbbbbbb';

export const fondo = (n: number, colore = '#ffee00'): ElementoPagina => elemento(n, { riquadro: { x: 0, y: 0, w: 1, h: 1 }, colore, tratti: 4 });
/** Un disegno solo, grande e senza cifre: titolo certo. */
export const titolo = (n: number, altro: Partial<ElementoPagina> = {}): ElementoPagina =>
  elemento(n, { segno: SEGNO_TITOLO, tratti: 200, ...altro });
export const testata = (n: number, altro: Partial<ElementoPagina> = {}): ElementoPagina =>
  elemento(n, { segno: SEGNO_TESTATA, tratti: 150, riquadro: { x: 0.1, y: 0.03, w: 0.4, h: 0.05 }, ...altro });

export const IMMAGINE: ImmagineVeste = { impronta: '00000000000000aa', larghezza: 900, altezza: 300 };

export const estratto = (impronta: string): EstrattoVeste => ({ impronta, larghezza: 1200, altezza: 400, contenuto: Buffer.from(impronta) });

export const grafica = (altro: Partial<GraficaConosciuta> = {}): GraficaConosciuta => ({
  id: 'grafica-1', ruolo: 'titolo', segni: [SEGNO_TITOLO], testo: 'Festa del gusto', immagine: IMMAGINE, confermata: true, ...altro,
});
