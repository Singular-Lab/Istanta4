import type { PdfPrecedente } from '../../../lib/correzioneVolantino/tipi';

/**
 * Il PDF di prima di una sostituzione fatta dalla correzione del volantino, ricordato nel log del file
 * del kit (files_runtime_log.logs, voce con dettagli_aggiuntivi.correzioneVolantino): niente tabelle in
 * più. Funzioni pure sulle voci del log.
 *
 * Si può rimettere il PDF di prima solo se l'ultima voce della correzione è una sostituzione e il
 * volantino ha ancora il PDF che quella sostituzione ha messo: dopo un ripristino, o dopo che una nuova
 * sincronizzazione ha cambiato il PDF, non c'è più niente da rimettere.
 */

export const CHIAVE_CORREZIONE_PDF = 'correzioneVolantino';

export interface VoceCorrezionePdf {
  tipo: 'sostituzione' | 'ripristino';
  idOlimpoPrima: string;
  paginePrima: number;
  idOlimpoDopo: string;
  pagineDopo: number;
  nomeFile: string | null;
}

type Dati = Record<string, unknown>;

const oggetto = (valore: unknown): Dati | null => (valore && typeof valore === 'object' && !Array.isArray(valore) ? valore as Dati : null);

const pagine = (valore: unknown): number => (typeof valore === 'number' && Number.isInteger(valore) && valore > 0 ? valore : 0);

/** La voce della correzione nei dettagli di una voce del log, se c'è ed è ben fatta. */
export function voceCorrezionePdf(dettagli: unknown): VoceCorrezionePdf | null {
  const voce = oggetto(oggetto(dettagli)?.[CHIAVE_CORREZIONE_PDF]);
  if (!voce) return null;
  if (voce.tipo !== 'sostituzione' && voce.tipo !== 'ripristino') return null;
  if (typeof voce.idOlimpoPrima !== 'string' || voce.idOlimpoPrima === '' || typeof voce.idOlimpoDopo !== 'string' || voce.idOlimpoDopo === '') return null;
  return {
    tipo: voce.tipo,
    idOlimpoPrima: voce.idOlimpoPrima,
    paginePrima: pagine(voce.paginePrima),
    idOlimpoDopo: voce.idOlimpoDopo,
    pagineDopo: pagine(voce.pagineDopo),
    nomeFile: typeof voce.nomeFile === 'string' ? voce.nomeFile : null,
  };
}

/** I dettagli da mettere nella voce del log. */
export const dettagliCorrezionePdf = (voce: VoceCorrezionePdf): Dati => ({ [CHIAVE_CORREZIONE_PDF]: voce });

const istante = (valore: unknown): string => {
  const data = valore instanceof Date ? valore : new Date(typeof valore === 'string' || typeof valore === 'number' ? valore : NaN);
  return Number.isNaN(data.getTime()) ? '' : data.toISOString();
};

/** Il PDF da rimettere, dalle voci del log del file e dal PDF attuale del volantino; null se non c'è. */
export function pdfPrecedenteDalLog(logs: unknown, idOlimpoAttuale: string | null): PdfPrecedente | null {
  if (!Array.isArray(logs) || !idOlimpoAttuale) return null;
  for (let indice = logs.length - 1; indice >= 0; indice -= 1) {
    const riga = oggetto(logs[indice]);
    const voce = voceCorrezionePdf(riga?.dettagli_aggiuntivi);
    if (!voce) continue;
    if (voce.tipo !== 'sostituzione' || voce.idOlimpoDopo !== idOlimpoAttuale) return null;
    return { idOlimpo: voce.idOlimpoPrima, pagine: voce.paginePrima, sostituitoIl: istante(riga?.data_notifica) };
  }
  return null;
}
