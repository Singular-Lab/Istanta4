import { DIMENSIONE_MASSIMA_PDF, dimensioneLeggibile, nomeFileValido } from "../../../lib/correzioneVolantino/caricamento";

/** I primi byte di ogni file PDF. */
export const FIRMA_PDF = "%PDF-";

export const NON_E_UN_PDF = "Il file non è un PDF";

/** Il file scelto, se si può caricare a giudicare da nome e dimensione; altrimenti perché no. */
export function problemaDelFile(file: Pick<File, "name" | "size">): string | null {
  if (!nomeFileValido(file.name)) return "Scegli un file PDF";
  if (file.size <= 0) return "Il file è vuoto";
  if (file.size > DIMENSIONE_MASSIMA_PDF) return `Il file supera ${dimensioneLeggibile(DIMENSIONE_MASSIMA_PDF)}`;
  return null;
}

/** Il file comincia con la firma dei PDF. Si leggono solo i primi byte, anche di un file di gigabyte. */
export async function iniziaComeUnPdf(file: Pick<Blob, "slice">): Promise<boolean> {
  const inizio = new Uint8Array(await file.slice(0, FIRMA_PDF.length).arrayBuffer());
  return inizio.length === FIRMA_PDF.length && Array.from(FIRMA_PDF).every((carattere, posto) => inizio[posto] === carattere.charCodeAt(0));
}

/**
 * Il controllo del file prima di mandarne qualunque parte: nome e dimensione, poi i primi byte. Un
 * JPEG rinominato .pdf si ferma qui, senza occupare il server. Null se il file va bene.
 */
export async function controllaFilePdf(file: File): Promise<string | null> {
  const problema = problemaDelFile(file);
  if (problema) return problema;
  try {
    return (await iniziaComeUnPdf(file)) ? null : NON_E_UN_PDF;
  } catch {
    return "Il file non si legge";
  }
}
