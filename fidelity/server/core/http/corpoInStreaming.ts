import { randomUUID } from 'node:crypto';
import { openAsBlob } from 'node:fs';

/**
 * Un corpo di richiesta che si legge dal disco mentre parte, senza mai stare tutto in memoria: serve a
 * mandare a Olimpo PDF da centinaia di MB (la correzione del volantino, sostituzione del PDF).
 * `crea` restituisce ogni volta un flusso nuovo, cosi' chi lo manda puo' riprovare da capo.
 */
export interface CorpoInStreaming {
  readonly tipo: 'corpo-in-streaming';
  /** Content-Type, con il boundary per un multipart. */
  tipoContenuto: string;
  /** Byte del corpo intero. */
  lunghezza: number;
  crea(): ReadableStream<Uint8Array>;
}

export const eCorpoInStreaming = (valore: unknown): valore is CorpoInStreaming =>
  !!valore && typeof valore === 'object' && (valore as { tipo?: unknown }).tipo === 'corpo-in-streaming';

export interface FileDelMultipart {
  /** Nome del campo del file (Olimpo: "file"). */
  campo: string;
  percorso: string;
  nomeFile: string;
  tipoContenuto: string;
}

const CRLF = '\r\n';

/** Il nome del file per l'intestazione: senza virgolette ne' a capo, in ASCII; quello vero in filename*. */
function intestazioneNome(nome: string): string {
  const ascii = nome.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`;
}

const testoSicuro = (valore: string): string => valore.replace(/[\r\n"]/g, '_');

/**
 * Un multipart/form-data con dei campi di testo e un file letto dal disco (fs.openAsBlob, a pezzi).
 * `suByte` riceve i byte del file gia' passati a chi manda la richiesta, per l'avanzamento.
 */
export async function multipartDaFile(
  campi: Readonly<Record<string, string>>,
  file: FileDelMultipart,
  suByte?: (inviati: number) => void,
): Promise<CorpoInStreaming> {
  const blob = await openAsBlob(file.percorso);
  const confine = `----fidelity-${randomUUID()}`;
  const codifica = new TextEncoder();
  const parti = Object.entries(campi).map(([nome, valore]) =>
    `--${confine}${CRLF}Content-Disposition: form-data; name="${testoSicuro(nome)}"${CRLF}${CRLF}${valore}${CRLF}`);
  const testa = codifica.encode(
    `${parti.join('')}--${confine}${CRLF}Content-Disposition: form-data; name="${testoSicuro(file.campo)}"; ${intestazioneNome(file.nomeFile)}${CRLF}`
    + `Content-Type: ${testoSicuro(file.tipoContenuto)}${CRLF}${CRLF}`
  );
  const coda = codifica.encode(`${CRLF}--${confine}--${CRLF}`);

  return {
    tipo: 'corpo-in-streaming',
    tipoContenuto: `multipart/form-data; boundary=${confine}`,
    lunghezza: testa.byteLength + blob.size + coda.byteLength,
    crea() {
      // Un flusso a richiesta (pull): testa, il file a pezzi dal disco, coda
      let fase: 'testa' | 'file' | 'coda' | 'fine' = 'testa';
      let lettore: { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel(motivo?: unknown): Promise<void> } | null = null;
      let inviati = 0;
      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (fase === 'testa') {
            fase = 'file';
            lettore = blob.stream().getReader();
            controller.enqueue(testa);
            return;
          }
          if (fase === 'file' && lettore) {
            const { done, value } = await lettore.read();
            if (!done && value) {
              inviati += value.byteLength;
              suByte?.(inviati);
              controller.enqueue(value);
              return;
            }
            fase = 'coda';
          }
          if (fase === 'coda') {
            fase = 'fine';
            controller.enqueue(coda);
            controller.close();
          }
        },
        async cancel(motivo) {
          await lettore?.cancel(motivo);
        },
      });
    },
  };
}
