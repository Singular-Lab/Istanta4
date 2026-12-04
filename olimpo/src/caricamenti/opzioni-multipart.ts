import { FastifyMultipartAttachFieldsToBodyOptions, MultipartFile } from '@fastify/multipart';
import { FastifyRequest, LogLevel } from 'fastify';
import * as os from 'os';
import { FileSuDisco, rimuoviFile, scriviStreamSuDisco } from '../materiali/caricamento-su-disco';

declare module 'fastify' {
    interface FastifyContextConfig {
        /**
         * I file della rotta si scrivono su disco mentre arrivano invece di restare in memoria:
         * nel body hanno `suDisco` e non il buffer. In Nest: `@RouteConfig({ salvaSuDisco: true })`.
         */
        salvaSuDisco?: boolean;
    }
}

/** Un file del body multipart; con `suDisco` è già scritto in un temporaneo e non ha il buffer. */
export type FileCaricato = MultipartFile & { suDisco?: FileSuDisco };

/** I temporanei scritti per ogni richiesta, da togliere a risposta inviata se la rotta non li ha spostati. */
const temporaneiDellaRichiesta = new WeakMap<FastifyRequest, string[]>();

/**
 * Le opzioni di @fastify/multipart di Olimpo. Con attachFieldsToBody il plugin legge tutto il body
 * prima della rotta: di norma mette ogni file in memoria (`toBuffer`), le rotte con
 * `salvaSuDisco` lo ricevono invece già scritto in `cartellaTemporanea`.
 */
export function opzioniMultipart(
    cartellaTemporanea: string = os.tmpdir(),
): FastifyMultipartAttachFieldsToBodyOptions & { logLevel: LogLevel } {
    return {
        attachFieldsToBody: true,
        limits: {
            fieldNameSize: 100, // Lunghezza massima del nome del campo
            fieldSize: 1000000, // Dimensione massima del campo
            fields: 10, // Numero massimo di campi
            fileSize: 1 * 1024 * 1024 * 1024 * 1024, // 1 TB in byte
            files: 10, // Numero massimo di file
            headerPairs: 2000, // Numero massimo di coppie di intestazioni
        },
        logLevel: 'warn',
        async onFile(this: FastifyRequest, part: MultipartFile): Promise<void> {
            if (!this.routeOptions?.config?.salvaSuDisco) {
                // Come fa il plugin senza onFile
                await part.toBuffer();
                return;
            }
            const suDisco = await scriviStreamSuDisco(part.file, cartellaTemporanea);
            const temporanei = temporaneiDellaRichiesta.get(this) ?? [];
            temporanei.push(suDisco.percorso);
            temporaneiDellaRichiesta.set(this, temporanei);
            (part as FileCaricato).suDisco = suDisco;
        },
    };
}

/**
 * Hook onResponse: toglie i temporanei della richiesta rimasti su disco, quelli che la rotta non
 * ha spostato o cancellato perché non è arrivata a farlo (body incompleto, errore prima della rotta).
 */
export async function rimuoviCaricamentiRimasti(request: FastifyRequest): Promise<void> {
    const temporanei = temporaneiDellaRichiesta.get(request);
    if (!temporanei) return;
    temporaneiDellaRichiesta.delete(request);
    await Promise.all(
        temporanei.map(percorso =>
            rimuoviFile(percorso).catch(errore => request.log.warn({ err: errore, percorso }, 'Temporaneo del caricamento non rimosso')),
        ),
    );
}
