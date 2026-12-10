import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as sharp from 'sharp';

/**
 * Come Olimpo disegna e conserva l'immagine di una pagina di un PDF.
 *
 * Ci sono due rese:
 * - la base, a 150 dpi, per anteprime e miniature;
 * - quella di lettura, a 300 dpi, per leggere le scritte dei prodotti.
 * Ognuna ha il suo file in cache, così un consumatore che chiede la base non cambia peso
 * né aspetto quando arriva l'altra.
 */
export interface ResaPagina {
    /** Densità dell'immagine finale, in dpi. */
    readonly dpi: number;
    /** Ghostscript disegna a dpi × sovracampionamento, poi sharp riduce l'immagine alla densità finale. */
    readonly sovracampionamento: number;
    /** Opzioni WebP di sharp. */
    readonly webp: sharp.WebpOptions;
    /** Parte del nome del file in cache dopo `{id}_page{N}`. */
    readonly suffisso: string;
}

/**
 * La resa di sempre. Non va cambiata. Con questo disegno della prima pagina si calcolano
 * l'MD5 dei PDF di una sola pagina, per riconoscere i doppioni, e il dHash con cui
 * groupPDFsByEquality confronta i PDF. Un disegno diverso non riconoscerebbe più i
 * materiali già archiviati.
 */
export const RESA_BASE: ResaPagina = Object.freeze({
    dpi: 150,
    sovracampionamento: 1,
    webp: Object.freeze({ quality: 80 }),
    suffisso: '',
});

/**
 * La resa per leggere le scritte delle confezioni. Le foto dei volantini sono a circa
 * 300 ppi: sotto i 300 dpi le scritte piccole si perdono.
 *
 * La pagina si disegna a 600 dpi e si riduce a 300. Così testo e grafica hanno i bordi
 * sfumati e le foto sono ridotte con un buon filtro. L'antialias di Ghostscript
 * (-dGraphicsAlphaBits) su certi PDF rallenta il disegno di 15 volte (26 s per pagina),
 * mentre questa strada resta sui 4-8 s. smartSubsample tiene più nitidi i bordi delle
 * scritte colorate (prezzi rossi, testo bianco su fondo colorato).
 */
export const RESA_LETTURA: ResaPagina = Object.freeze({
    dpi: 300,
    sovracampionamento: 2,
    webp: Object.freeze({ quality: 75, smartSubsample: true }),
    suffisso: '_300dpi',
});

/** La resa chiesta col parametro `dpi`: senza valore la base, null se il valore non è ammesso. */
export function resaRichiesta(dpi: string | undefined | null): ResaPagina | null {
    const valore = (dpi ?? '').trim();
    if (valore === '' || valore === String(RESA_BASE.dpi)) return RESA_BASE;
    if (valore === String(RESA_LETTURA.dpi)) return RESA_LETTURA;
    return null;
}

/**
 * Un riquadro di una pagina, in frazioni della pagina da 0 a 1: x e y dall'angolo in alto a
 * sinistra, w e h larghezza e altezza.
 */
export interface RiquadroPagina {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

/** Lato più lungo di un ritaglio quando la richiesta non lo indica: piccolo, da mettere in un elenco. */
export const LATO_RITAGLIO_PREDEFINITO = 240;
export const LATO_RITAGLIO_MINIMO = 16;
export const LATO_RITAGLIO_MASSIMO = 1200;
const QUALITA_JPEG_RITAGLIO = 75;
/** Margine per gli arrotondamenti di chi calcola il riquadro: 0,1 + 0,9 può fare 1,0000000000000002. */
const MARGINE_RIQUADRO = 1e-6;
const NUMERO_DECIMALE = /^(\d+(\.\d*)?|\.\d+)$/;

/**
 * Il riquadro chiesto col parametro `ritaglio`, scritto "x,y,w,h". Null se il valore non è
 * valido: servono quattro numeri non negativi, larghezza e altezza maggiori di zero, e il
 * riquadro deve stare dentro la pagina.
 */
export function riquadroRichiesto(valore: string | undefined | null): RiquadroPagina | null {
    const parti = (valore ?? '').split(',').map((parte) => parte.trim());
    if (parti.length !== 4 || parti.some((parte) => !NUMERO_DECIMALE.test(parte))) return null;
    const [x, y, w, h] = parti.map(Number);
    if (w <= 0 || h <= 0) return null;
    if (x + w > 1 + MARGINE_RIQUADRO || y + h > 1 + MARGINE_RIQUADRO) return null;
    return { x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) };
}

/**
 * Il lato più lungo chiesto per un ritaglio col parametro `lato`, in pixel. Senza valore
 * LATO_RITAGLIO_PREDEFINITO; null se non è un intero fra LATO_RITAGLIO_MINIMO e LATO_RITAGLIO_MASSIMO.
 */
export function latoRitaglioRichiesto(valore: string | undefined | null): number | null {
    const testo = (valore ?? '').trim();
    if (testo === '') return LATO_RITAGLIO_PREDEFINITO;
    if (!/^\d+$/.test(testo)) return null;
    const lato = Number(testo);
    return lato >= LATO_RITAGLIO_MINIMO && lato <= LATO_RITAGLIO_MASSIMO ? lato : null;
}

/**
 * Proporzione (larghezza diviso altezza) della pagina rifilata ammessa: esclusi i due estremi,
 * come nel lettore del volantino di Fidelity.
 */
const PROPORZIONE_MINIMA = 0.2;
const PROPORZIONE_MASSIMA = 5;
/** Oltre questo scarto fra immagine e pagina rifilata la proporzione non torna: vale l'immagine intera. */
const SCARTO_NON_COMPATIBILE = 0.15;
/** Sotto questo scarto immagine e pagina rifilata hanno la stessa proporzione: nessuna abbondanza. */
const SCARTO_TRASCURABILE = 0.002;

/** La proporzione chiesta col parametro `proporzione`: assente, valida o non valida. */
export type ProporzioneRichiesta = { valida: true; proporzione: number | null } | { valida: false };

/**
 * La proporzione della pagina rifilata chiesta per un ritaglio. Senza valore non c'è (null):
 * il riquadro vale sull'immagine intera, come prima. Non valida se non è un numero decimale
 * maggiore di 0,2 e minore di 5.
 */
export function proporzioneRichiesta(valore: string | undefined | null): ProporzioneRichiesta {
    const testo = (valore ?? '').trim();
    if (testo === '') return { valida: true, proporzione: null };
    if (!NUMERO_DECIMALE.test(testo)) return { valida: false };
    const proporzione = Number(testo);
    return proporzione > PROPORZIONE_MINIMA && proporzione < PROPORZIONE_MASSIMA ? { valida: true, proporzione } : { valida: false };
}

const IMMAGINE_INTERA: RiquadroPagina = Object.freeze({ x: 0, y: 0, w: 1, h: 1 });

/**
 * Dove sta la pagina rifilata, di questa proporzione, dentro l'immagine della pagina del PDF,
 * che spesso comprende l'abbondanza: in frazioni della larghezza e dell'altezza dell'immagine.
 *
 * È lo stesso modello del lettore del volantino di Fidelity (paginaNellImmagine): l'abbondanza
 * si assume uguale sui quattro lati, come la esporta InDesign, e allora
 * (L - 2a) / (A - 2a) = proporzione dà a. Se quel modello non torna (abbondanza solo su due
 * lati, pagina quasi quadrata), i margini stanno solo sui lati in eccesso. Con proporzioni
 * uguali, o troppo diverse per essere la stessa pagina, vale l'immagine intera.
 */
export function paginaRifilataNellImmagine(larghezza: number, altezza: number, proporzione: number): RiquadroPagina {
    if (!(larghezza > 0 && altezza > 0)) return IMMAGINE_INTERA;
    const proporzioneImmagine = larghezza / altezza;
    const scarto = Math.abs(proporzioneImmagine / proporzione - 1);
    if (scarto < SCARTO_TRASCURABILE || scarto > SCARTO_NON_COMPATIBILE) return IMMAGINE_INTERA;

    // Abbondanza uguale sui quattro lati; con una pagina quasi quadrata il modello non distingue
    if (Math.abs(1 - proporzione) > 0.05) {
        const abbondanza = (larghezza - proporzione * altezza) / (2 * (1 - proporzione));
        if (abbondanza > 0 && 2 * abbondanza < larghezza && 2 * abbondanza < altezza) {
            return {
                x: abbondanza / larghezza,
                y: abbondanza / altezza,
                w: 1 - (2 * abbondanza) / larghezza,
                h: 1 - (2 * abbondanza) / altezza,
            };
        }
    }

    if (proporzioneImmagine > proporzione) {
        const w = proporzione / proporzioneImmagine;
        return { x: (1 - w) / 2, y: 0, w, h: 1 };
    }
    const h = proporzioneImmagine / proporzione;
    return { x: 0, y: (1 - h) / 2, w: 1, h };
}

/** Un riquadro della pagina rifilata portato in frazioni dell'immagine, dove la pagina rifilata è `pagina`. */
export function riquadroNellImmagine(riquadro: RiquadroPagina, pagina: RiquadroPagina): RiquadroPagina {
    return {
        x: pagina.x + riquadro.x * pagina.w,
        y: pagina.y + riquadro.y * pagina.h,
        w: riquadro.w * pagina.w,
        h: riquadro.h * pagina.h,
    };
}

/** Il riquadro in pixel dentro un'immagine di queste misure: almeno un pixel per lato, mai fuori. */
export function riquadroInPixel(
    riquadro: RiquadroPagina,
    larghezza: number,
    altezza: number,
): { left: number; top: number; width: number; height: number } {
    const sinistra = Math.min(Math.round(riquadro.x * larghezza), larghezza - 1);
    const alto = Math.min(Math.round(riquadro.y * altezza), altezza - 1);
    const destra = Math.min(Math.max(Math.round((riquadro.x + riquadro.w) * larghezza), sinistra + 1), larghezza);
    const basso = Math.min(Math.max(Math.round((riquadro.y + riquadro.h) * altezza), alto + 1), altezza);
    return { left: sinistra, top: alto, width: destra - sinistra, height: basso - alto };
}

/**
 * Il riquadro tagliato dall'immagine di una pagina, in JPEG. È ridotto perché il lato più
 * lungo non superi `lato`, e non è mai ingrandito. Il JPEG non ha la trasparenza: un fondo
 * trasparente diventa bianco come la carta.
 *
 * Con la proporzione della pagina rifilata il riquadro è in frazioni della pagina rifilata, e
 * l'abbondanza dell'immagine resta fuori (paginaRifilataNellImmagine); senza, in frazioni
 * dell'immagine intera.
 */
export async function ritagliaPagina(immagine: Buffer, riquadro: RiquadroPagina, lato: number, proporzione: number | null = null): Promise<Buffer> {
    const { width, height } = await sharp(immagine, { limitInputPixels: false }).metadata();
    const nellImmagine = proporzione === null
        ? riquadro
        : riquadroNellImmagine(riquadro, paginaRifilataNellImmagine(width, height, proporzione));
    return sharp(immagine, { limitInputPixels: false })
        .extract(riquadroInPixel(nellImmagine, width, height))
        .resize({ width: lato, height: lato, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: QUALITA_JPEG_RITAGLIO, mozjpeg: true })
        .toBuffer();
}

/** Argomenti di Ghostscript per disegnare una pagina in PNG su stdout. */
export function argomentiGhostscriptPagina(pdfPath: string, page: number, resa: ResaPagina, safeFlag: string): string[] {
    return [
        '-q',
        safeFlag,
        '-dBATCH',
        '-dNOPAUSE',
        '-sDEVICE=png16m',
        `-dFirstPage=${page}`,
        `-dLastPage=${page}`,
        `-r${resa.dpi * resa.sovracampionamento}`,
        '-sOutputFile=-',
        pdfPath,
    ];
}

/** File in cache dell'immagine di una pagina. */
export function percorsoCachePagina(thumbnailsDir: string, materialeId: string, page: number, resa: ResaPagina): string {
    return path.join(thumbnailsDir, `${materialeId}_page${page}${resa.suffisso}.webp`);
}

/** Codifica in WebP il PNG di una pagina disegnato da Ghostscript, riducendolo alla densità finale. */
export async function codificaPagina(png: Buffer, resa: ResaPagina): Promise<Buffer> {
    let immagine = sharp(png, { limitInputPixels: false });
    if (resa.sovracampionamento > 1) {
        const { width, height } = await immagine.metadata();
        immagine = immagine.resize(
            Math.max(1, Math.round(width / resa.sovracampionamento)),
            Math.max(1, Math.round(height / resa.sovracampionamento)),
            { kernel: 'lanczos3', fit: 'fill' },
        );
    }
    return immagine.webp({ ...resa.webp }).toBuffer();
}

/**
 * Scrive il file con un nome temporaneo e poi lo rinomina. Così chi legge la cache (anche
 * l'altro worker) non trova mai un file scritto a metà.
 */
export async function scriviFileAtomico(percorso: string, dati: Buffer): Promise<void> {
    const temporaneo = `${percorso}.${process.pid}.${randomUUID()}.tmp`;
    try {
        await fs.promises.writeFile(temporaneo, dati);
        await fs.promises.rename(temporaneo, percorso);
    } catch (errore) {
        await fs.promises.rm(temporaneo, { force: true });
        throw errore;
    }
}

/** Dopo quanto un lock di pagina si considera lasciato da un processo morto. */
export const SCADENZA_LOCK_MS = 10 * 60 * 1000;

/**
 * Prende il lock di una pagina, un file `.lock` accanto al file in cache creato in modo
 * esclusivo. Serve a non far disegnare la stessa pagina a due processi. Restituisce la
 * funzione che lo rilascia, oppure null se un altro lo tiene. Un lock più vecchio di
 * `scadenzaMs` viene da un processo morto: si toglie e si riprende.
 */
export async function prendiLock(percorso: string, scadenzaMs = SCADENZA_LOCK_MS): Promise<(() => Promise<void>) | null> {
    const lock = `${percorso}.lock`;
    for (let tentativo = 0; tentativo < 2; tentativo++) {
        try {
            const file = await fs.promises.open(lock, 'wx');
            try {
                await file.writeFile(`${process.pid} ${new Date().toISOString()}\n`);
            } finally {
                await file.close();
            }
            return () => fs.promises.rm(lock, { force: true });
        } catch (errore) {
            if ((errore as NodeJS.ErrnoException).code !== 'EEXIST') throw errore;
            const stato = await fs.promises.stat(lock).catch(() => null);
            if (stato && Date.now() - stato.mtimeMs < scadenzaMs) return null;
            await fs.promises.rm(lock, { force: true });
        }
    }
    return null;
}

const lavoriInCorso = new Map<string, Promise<unknown>>();

/** Esegue il lavoro una volta sola per chiave: chi arriva mentre è in corso ne aspetta l'esito. */
export function unaVoltaPerChiave<T>(chiave: string, lavoro: () => Promise<T>): Promise<T> {
    const inCorso = lavoriInCorso.get(chiave);
    if (inCorso) return inCorso as Promise<T>;
    const promessa = lavoro().finally(() => lavoriInCorso.delete(chiave));
    lavoriInCorso.set(chiave, promessa);
    return promessa;
}

interface VoceCoda {
    chiave: string;
    lavoro: () => Promise<unknown>;
    finito: Promise<void>;
    concludi: () => void;
}

/**
 * Coda di lavori in background, eseguiti uno alla volta. Una chiave già in coda (o in
 * corso) non si aggiunge di nuovo: si riceve la promessa del lavoro già previsto. Un lavoro
 * che fallisce non ferma la coda.
 */
export class CodaLavori {
    private readonly coda: VoceCoda[] = [];
    private readonly previste = new Map<string, VoceCoda>();
    private attivo = false;
    private inAttesaDiFine: Array<() => void> = [];

    constructor(private readonly registraErrore: (chiave: string, errore: unknown) => void = () => undefined) {}

    /**
     * Mette in coda il lavoro e restituisce una promessa che si risolve quando è finito,
     * anche se è fallito. Con `inTesta` passa davanti a quelli in attesa: serve a chi sta
     * aspettando una pagina mentre gira la rigenerazione dell'archivio.
     */
    aggiungi(chiave: string, lavoro: () => Promise<unknown>, opzioni: { inTesta?: boolean } = {}): Promise<void> {
        const prevista = this.previste.get(chiave);
        if (prevista) {
            if (opzioni.inTesta) {
                const posizione = this.coda.indexOf(prevista);
                if (posizione > 0) {
                    this.coda.splice(posizione, 1);
                    this.coda.unshift(prevista);
                }
            }
            return prevista.finito;
        }
        let concludi!: () => void;
        const finito = new Promise<void>(risolvi => (concludi = risolvi));
        const voce: VoceCoda = { chiave, lavoro, finito, concludi };
        this.previste.set(chiave, voce);
        if (opzioni.inTesta) this.coda.unshift(voce);
        else this.coda.push(voce);
        void this.avvia();
        return finito;
    }

    /** Se la chiave è in coda o in corso. */
    prevista(chiave: string): boolean {
        return this.previste.has(chiave);
    }

    /** Si risolve quando la coda è vuota e nessun lavoro è in corso. */
    finita(): Promise<void> {
        if (!this.attivo && this.coda.length === 0) return Promise.resolve();
        return new Promise(risolvi => this.inAttesaDiFine.push(risolvi));
    }

    private async avvia(): Promise<void> {
        if (this.attivo) return;
        this.attivo = true;
        try {
            while (this.coda.length > 0) {
                const voce = this.coda.shift();
                try {
                    await voce.lavoro();
                } catch (errore) {
                    this.registraErrore(voce.chiave, errore);
                } finally {
                    this.previste.delete(voce.chiave);
                    voce.concludi();
                }
            }
        } finally {
            this.attivo = false;
            const attese = this.inAttesaDiFine;
            this.inAttesaDiFine = [];
            attese.forEach(risolvi => risolvi());
        }
    }
}
