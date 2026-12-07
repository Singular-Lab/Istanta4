import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { scriviFileAtomico } from '../materiali/pagine-pdf';

/**
 * Le immagini ridotte che Olimpo conserva su disco, per non ridurre di nuovo la stessa foto
 * o la stessa pagina a ogni richiesta.
 *
 * Una miniatura è valida finché il file da cui è ricavata non cambia: se la sorgente è più
 * recente della miniatura, la miniatura si rifà. Le miniature delle foto hanno anche, nel
 * nome, data e dimensione della foto: una foto sostituita da un file con una data più
 * vecchia non riusa la miniatura di quella di prima.
 *
 * Se la cartella non si può scrivere la miniatura si restituisce comunque, senza conservarla.
 */

/** Variabile con la cartella delle miniature delle foto. */
export const VARIABILE_CARTELLA_MINIATURE = 'OLIMPO_CACHE_MINIATURE';

/**
 * La cartella delle miniature delle foto. Senza variabile `uploads/cache-miniature` nella
 * cartella dell'applicazione: nel container è il volume dei caricamenti, che sopravvive agli
 * aggiornamenti. Non va dentro la cartella WEB, che le conversioni scorrono file per file.
 */
export function cartellaMiniature(env: NodeJS.ProcessEnv = process.env, cwd: string = process.cwd()): string {
    const configurata = (env[VARIABILE_CARTELLA_MINIATURE] ?? '').trim();
    return configurata || path.join(cwd, 'uploads', 'cache-miniature');
}

/** Il lato chiesto, come lo usa la riduzione: un valore non positivo o non numerico non conta. */
const lato = (valore: number): number => (Number.isFinite(valore) && valore > 0 ? Math.trunc(valore) : 0);

/**
 * Il file della miniatura di una foto alla misura chiesta (0 = lato non indicato). Il nome
 * dipende dal percorso, dalla data e dalla dimensione della foto; le miniature stanno in
 * sottocartelle di due caratteri, per non averne centinaia di migliaia in una sola.
 */
export function percorsoMiniaturaFoto(
    cartella: string,
    foto: string,
    statoFoto: Pick<fs.Stats, 'mtimeMs' | 'size'>,
    larghezza: number,
    altezza: number,
): string {
    const impronta = createHash('sha1')
        .update(`${path.resolve(foto)}\n${Math.trunc(statoFoto.mtimeMs)}\n${statoFoto.size}`)
        .digest('hex');
    const nome = `${impronta}_${lato(larghezza)}x${lato(altezza)}${path.extname(foto).toLowerCase()}`;
    return path.join(cartella, impronta.slice(0, 2), nome);
}

/** Il file della pagina di un PDF ridotta a una misura, accanto al file della pagina intera. */
export function percorsoPaginaRidotta(paginaIntera: string, larghezza: number, altezza: number): string {
    const estensione = path.extname(paginaIntera);
    return `${paginaIntera.slice(0, -estensione.length)}_${lato(larghezza)}x${lato(altezza)}${estensione}`;
}

let avvisoScritturaDato = false;

/**
 * La miniatura conservata in `cache`, se c'è ed è più recente della sorgente; altrimenti la
 * produce con `riduci`, la conserva e la restituisce. Con `cache` null non conserva niente.
 */
export async function riduciConCache(
    sorgente: string,
    cache: string | null,
    riduci: () => Promise<Buffer>,
): Promise<{ dati: Buffer; daCache: boolean }> {
    if (cache) {
        const [statoSorgente, statoCache] = await Promise.all([
            fs.promises.stat(sorgente).catch(() => null),
            fs.promises.stat(cache).catch(() => null),
        ]);
        if (statoSorgente && statoCache && statoCache.mtimeMs >= statoSorgente.mtimeMs) {
            const dati = await fs.promises.readFile(cache).catch(() => null);
            if (dati && dati.length > 0) return { dati, daCache: true };
        }
    }

    const dati = await riduci();
    if (cache) {
        try {
            await fs.promises.mkdir(path.dirname(cache), { recursive: true });
            await scriviFileAtomico(cache, dati);
        } catch (errore) {
            if (!avvisoScritturaDato) {
                avvisoScritturaDato = true;
                console.error(`[miniature] Non riesco a conservare le miniature in ${path.dirname(cache)}: ${(errore as Error).message}. Le servo senza conservarle.`);
            }
        }
    }
    return { dati, daCache: false };
}
