import type { StatoSito } from '../../../../lib/sitoWeb/tipi';

/** Lo stato di un volantino per chi lavora, uguale nel Dettaglio kit e nella pagina Sito web. */
export function statoSulSito({ ritirato, edizione, visibile, impronta }: {
  ritirato: boolean;
  edizione: { impronta: string } | null | undefined;
  /** Il sito lo mostra: un kit tornato in revisione ha un'edizione, ma non si vede finche' non e' ripubblicato. */
  visibile: boolean;
  /** Dei dati di adesso. */
  impronta: string;
}): StatoSito {
  if (ritirato) return 'ritirato';
  if (!edizione || !visibile) return 'non-sul-sito';
  return edizione.impronta === impronta ? 'online' : 'dati-nuovi';
}
