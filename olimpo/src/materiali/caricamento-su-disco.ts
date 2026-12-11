import { createHash, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Readable, Transform, Writable } from 'stream';
import { pipeline } from 'stream/promises';

/**
 * Un file caricato scritto su disco mentre arrivava: il percorso del temporaneo, l'MD5 (hex)
 * dei suoi byte e quanti sono. Un PDF a 600 dpi può superare il GB: così non passa dalla RAM.
 */
export interface FileSuDisco {
    percorso: string;
    md5: string;
    byte: number;
}

/**
 * Estensione dei temporanei, la stessa del vecchio `test.pdf` di uploadMateriale: Ghostscript
 * (conteggio pagine e MD5 dei PDF di una pagina) li tratta esattamente come prima.
 */
const ESTENSIONE_TEMPORANEO = '.pdf';

/** Il file è arrivato incompleto: ha superato il limite di dimensione del multipart. */
export class FileTroncatoError extends Error {
    readonly statusCode = 413;
    readonly code = 'FST_REQ_FILE_TOO_LARGE';

    constructor() {
        super('File troncato: supera il limite di dimensione del caricamento');
        this.name = 'FileTroncatoError';
    }
}

/** Si risolve quando lo stream ha chiuso il file: prima di cancellarlo, perché non resti aperto o ricreato. */
function chiuso(stream: Writable & { closed?: boolean }): Promise<void> {
    if (stream.closed) return Promise.resolve();
    return new Promise(risolvi => {
        // L'errore lo riporta già pipeline: qui serve solo che non resti senza ascoltatori
        stream.on('error', () => undefined);
        stream.once('close', () => risolvi());
    });
}

/**
 * Scrive lo stream in un temporaneo dal nome unico in `cartella` (di norma quella temporanea del
 * sistema), calcolando MD5 e byte mentre scrive. Se lo stream si interrompe con un errore o arriva
 * troncato (`truncated` dei file del multipart), il temporaneo si cancella e l'errore arriva al chiamante.
 */
export async function scriviStreamSuDisco(
    sorgente: Readable & { truncated?: boolean },
    cartella: string = os.tmpdir(),
): Promise<FileSuDisco> {
    const percorso = path.join(cartella, `olimpo-caricamento-${randomUUID()}${ESTENSIONE_TEMPORANEO}`);
    const hash = createHash('md5');
    let byte = 0;
    const conta = new Transform({
        transform(pezzo: Buffer | string, _codifica, fatto) {
            const dati = Buffer.isBuffer(pezzo) ? pezzo : Buffer.from(pezzo);
            hash.update(dati);
            byte += dati.length;
            fatto(null, dati);
        },
    });
    // 'wx': il file non deve esistere, nessun caricamento scrive su quello di un altro
    const destinazione = fs.createWriteStream(percorso, { flags: 'wx' });
    try {
        await pipeline(sorgente, conta, destinazione);
        if (sorgente.truncated) {
            throw new FileTroncatoError();
        }
    } catch (errore) {
        await chiuso(destinazione);
        await rimuoviFile(percorso);
        throw errore;
    }
    return { percorso, md5: hash.digest('hex'), byte };
}

/** Come scriviStreamSuDisco, per un file già in memoria. */
export function scriviBufferSuDisco(dati: Buffer, cartella: string = os.tmpdir()): Promise<FileSuDisco> {
    return scriviStreamSuDisco(Readable.from([dati]), cartella);
}

/**
 * Sposta il file nel percorso definitivo. Fra filesystem diversi (in Docker la cartella
 * temporanea non è il volume dei materiali) rename fallisce con EXDEV: allora copia e cancella.
 */
export async function spostaFile(origine: string, destinazione: string): Promise<void> {
    try {
        await fs.promises.rename(origine, destinazione);
        return;
    } catch (errore) {
        if ((errore as NodeJS.ErrnoException)?.code !== 'EXDEV') throw errore;
    }
    try {
        await fs.promises.copyFile(origine, destinazione);
    } catch (errore) {
        // Una copia a metà non deve restare al posto del file definitivo
        await rimuoviFile(destinazione).catch(() => undefined);
        throw errore;
    }
    await rimuoviFile(origine);
}

/** Cancella il file; se non c'è già più va bene così. */
export async function rimuoviFile(percorso: string): Promise<void> {
    try {
        await fs.promises.unlink(percorso);
    } catch (errore) {
        if ((errore as NodeJS.ErrnoException)?.code !== 'ENOENT') throw errore;
    }
}
