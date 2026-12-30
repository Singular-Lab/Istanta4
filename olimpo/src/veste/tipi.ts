/*
 * Gli elementi disegnati in una pagina di un PDF, come li legge Istanta Web Platform per vestire il sito
 * di una promozione. Sono gli stessi tipi di fidelity/lib/sitoWeb/veste/tipi.ts: i due progetti non
 * condividono codice, quindi una modifica va fatta in tutti e due i file.
 */

/** Sotto questi tratti (linee e curve) un disegno non ha un segno. */
export const TRATTI_DI_UNA_SAGOMA = 7;

/** Le larghezze di un estratto, in pixel: poche e fisse. */
export const LARGHEZZE_ESTRATTO = [600, 1200] as const;
export type LarghezzaEstratto = (typeof LARGHEZZE_ESTRATTO)[number];

/** In frazioni della pagina rifilata: origine in alto a sinistra. */
export interface GeometriaPagina {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Una sfumatura lineare; `angolo` in gradi come in CSS (180: dall'alto in basso), `a` da 0 a 1. */
export interface Sfumatura {
  angolo: number;
  fermate: Array<{ a: number; colore: string }>;
}

/** Un oggetto disegnato nella pagina, nell'ordine di disegno: chi viene dopo sta sopra. */
export interface ElementoPagina {
  /**
   * Il numero da chiedere a estrattoPagina: vale solo per lo stesso PDF e la stessa pagina. I numeri
   * crescono, ma ne può mancare qualcuno: gli oggetti tutti nell'abbondanza non si elencano.
   */
  n: number;
  tipo: 'forma' | 'testo' | 'foto';
  /** La parte che si vede, tagliata dalle maschere e dal bordo. */
  riquadro: GeometriaPagina;
  /**
   * #rrggbb; null per una forma con la sola sfumatura o il solo contorno. Una foto ce l'ha solo se copre
   * almeno metà della pagina, dove fa da fondo: è il suo colore medio.
   */
  colore: string | null;
  sfumatura: Sfumatura | null;
  /** Da 0 a 1. */
  opacita: number;
  /**
   * La sagoma, uguale per lo stesso disegno in un altro punto o a un'altra grandezza: "<tratti>.<12 cifre
   * esadecimali>". Null se ha meno di TRATTI_DI_UNA_SAGOMA tratti. Con una maschera è la sagoma della
   * maschera; per un testo, quella di tutte le sue lettere.
   */
  segno: string | null;
  /** Quanto è complessa la sagoma: tratti e curve; 0 per una foto. */
  tratti: number;
  /** Il riquadro è tagliato da una maschera con una sagoma sua. */
  ritagliato: boolean;
  /** Quante lettere ha un testo; 0 per forme e foto. */
  lettere: number;
  /** Il testo contiene cifre: può essere un prezzo. Il testo non esce mai da Olimpo. */
  cifre: boolean;
}

/** Risposta di GET /olimpo/veste/elementiPagina. */
export interface ElementiPagina {
  /** Larghezza/altezza della pagina rifilata. */
  proporzione: number;
  /** In punti tipografici: servono a distinguere un testo piccolo da uno grande. */
  larghezza: number;
  altezza: number;
  elementi: ElementoPagina[];
}
