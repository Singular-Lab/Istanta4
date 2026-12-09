import * as sharp from 'sharp';

/**
 * La cache delle operazioni di libvips, per processo. Di serie arriva a 50 MB e tiene aperti 20
 * file; le miniature ridotte ora si conservano su disco, quindi basta poca memoria.
 *
 * `files: 0` serve anche alla correttezza: con i file in cache, sharp(percorso) su un file
 * riscritto con lo stesso nome (una foto web rigenerata) restituisce ancora l'immagine di prima,
 * misure comprese. Le miniature e getInfoMassivo leggono le foto dal percorso.
 */
export const CACHE_SHARP = Object.freeze({ memory: 20, files: 0, items: 100 });

/** Come sharp lavora in ogni processo di Olimpo: si chiama all'avvio, prima di accettare richieste. */
export function configuraSharp(): void {
    // sharp/libvips usa tutti i core per ogni operazione: con piu' conversioni e piu' processi saturerebbe il container.
    sharp.concurrency(1);
    sharp.cache({ ...CACHE_SHARP });
}
