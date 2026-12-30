import { LarghezzaEstratto } from './tipi';

/*
 * L'accordo fra il processo di Olimpo che riceve la richiesta (processo.ts) e il processo figlio che apre
 * il PDF (figlio.ts): il lavoro in JSON come unico argomento, il risultato sullo standard output, il motivo
 * di un rifiuto nell'ultima riga dello standard error.
 */

export interface PaginaRichiesta {
  /** Il percorso del PDF. */
  pdf: string;
  /** Da 1. */
  pagina: number;
  /** Larghezza/altezza della pagina rifilata; null: la pagina è tutta l'immagine del PDF. */
  proporzione: number | null;
}

export type Lavoro = PaginaRichiesta & {
  /** Una cartella vuota per i file di lavoro: la toglie chi l'ha creata. */
  cartella: string;
  /** Null: l'elenco degli elementi in JSON. Altrimenti l'immagine WebP degli elementi scelti. */
  estratto: { elementi: number[]; larghezza: LarghezzaEstratto } | null;
};

export const USCITA_NON_LEGGIBILE = 3;
export const USCITA_PAGINA_INESISTENTE = 4;

/** Le pagine più pesanti dei volantini veri fanno 24 MB di SVG. */
export const SVG_MASSIMO = 40 * 1024 * 1024;
export const TROPPO_PESANTE = 'La pagina è troppo pesante';
