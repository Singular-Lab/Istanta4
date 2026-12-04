import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Readable } from 'stream';
import {
    FileTroncatoError,
    rimuoviFile,
    scriviBufferSuDisco,
    scriviStreamSuDisco,
    spostaFile,
} from './caricamento-su-disco';

/** I file caricati scritti su disco mentre arrivano, senza tenerli in memoria. */
describe('caricamento su disco', () => {
    let cartella: string;

    const md5 = (dati: Buffer) => crypto.createHash('md5').update(dati).digest('hex');

    /** Uno stream che consegna i dati a pezzi, cedendo il turno fra un pezzo e l'altro. */
    const aPezzi = (dati: Buffer, pezzo = 64 * 1024) =>
        Readable.from(
            (async function* () {
                for (let i = 0; i < dati.length; i += pezzo) {
                    await new Promise(prosegui => setImmediate(prosegui));
                    yield dati.subarray(i, i + pezzo);
                }
            })(),
        );

    beforeEach(async () => {
        cartella = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'olimpo-caricamento-'));
    });

    afterEach(async () => {
        jest.restoreAllMocks();
        await fs.promises.rm(cartella, { recursive: true, force: true });
    });

    describe('scriviStreamSuDisco', () => {
        it('scrive il file e calcola mentre scrive lo stesso MD5 e gli stessi byte del contenuto', async () => {
            const dati = crypto.randomBytes(3 * 1024 * 1024 + 17);

            const scritto = await scriviStreamSuDisco(aPezzi(dati), cartella);

            expect(scritto.md5).toBe(md5(dati));
            expect(scritto.byte).toBe(dati.length);
            expect(path.dirname(scritto.percorso)).toBe(cartella);
            expect(path.extname(scritto.percorso)).toBe('.pdf');
            expect(fs.readFileSync(scritto.percorso).equals(dati)).toBe(true);
        });

        it('un file vuoto ha zero byte e l\'MD5 del contenuto vuoto', async () => {
            const scritto = await scriviStreamSuDisco(Readable.from([]), cartella);

            expect(scritto.byte).toBe(0);
            expect(scritto.md5).toBe(md5(Buffer.alloc(0)));
            expect(fs.statSync(scritto.percorso).size).toBe(0);
        });

        it('senza cartella scrive nella cartella temporanea del sistema', async () => {
            const scritto = await scriviStreamSuDisco(Readable.from([Buffer.from('ciao')]));
            try {
                expect(path.dirname(scritto.percorso)).toBe(os.tmpdir());
                expect(fs.readFileSync(scritto.percorso, 'utf8')).toBe('ciao');
            } finally {
                await rimuoviFile(scritto.percorso);
            }
        });

        it('due caricamenti contemporanei finiscono in due file diversi, ognuno col suo contenuto', async () => {
            const primo = crypto.randomBytes(1024 * 1024);
            const secondo = crypto.randomBytes(1024 * 1024 + 5);

            const [a, b] = await Promise.all([
                scriviStreamSuDisco(aPezzi(primo, 16 * 1024), cartella),
                scriviStreamSuDisco(aPezzi(secondo, 16 * 1024), cartella),
            ]);

            expect(a.percorso).not.toBe(b.percorso);
            expect(fs.readFileSync(a.percorso).equals(primo)).toBe(true);
            expect(fs.readFileSync(b.percorso).equals(secondo)).toBe(true);
            expect([a.md5, b.md5]).toEqual([md5(primo), md5(secondo)]);
            expect(fs.readdirSync(cartella)).toHaveLength(2);
        });

        it('se lo stream si interrompe con un errore il temporaneo si cancella e l\'errore arriva al chiamante', async () => {
            const sorgente = new Readable({ read() { /* i dati li spinge il test */ } });
            sorgente.push(Buffer.alloc(256 * 1024, 1));
            setImmediate(() => sorgente.destroy(new Error('connessione interrotta')));

            await expect(scriviStreamSuDisco(sorgente, cartella)).rejects.toThrow('connessione interrotta');

            expect(fs.readdirSync(cartella)).toEqual([]);
        });

        it('un file troncato (oltre il limite del multipart) non resta su disco', async () => {
            const sorgente = Object.assign(Readable.from([Buffer.alloc(1024, 2)]), { truncated: true });

            await expect(scriviStreamSuDisco(sorgente, cartella)).rejects.toBeInstanceOf(FileTroncatoError);

            expect(fs.readdirSync(cartella)).toEqual([]);
        });

        it('se la cartella non esiste fallisce senza lasciare niente', async () => {
            const mancante = path.join(cartella, 'non-esiste');

            await expect(scriviStreamSuDisco(Readable.from([Buffer.from('x')]), mancante)).rejects.toMatchObject({ code: 'ENOENT' });

            expect(fs.readdirSync(cartella)).toEqual([]);
        });
    });

    it('scriviBufferSuDisco scrive il buffer con il suo MD5', async () => {
        const dati = crypto.randomBytes(200 * 1024);

        const scritto = await scriviBufferSuDisco(dati, cartella);

        expect(scritto).toMatchObject({ md5: md5(dati), byte: dati.length });
        expect(fs.readFileSync(scritto.percorso).equals(dati)).toBe(true);
    });

    describe('spostaFile', () => {
        const creaFile = (nome: string, dati: Buffer) => {
            const percorso = path.join(cartella, nome);
            fs.writeFileSync(percorso, dati);
            return percorso;
        };

        it('sposta il file nel percorso definitivo', async () => {
            const dati = crypto.randomBytes(4096);
            const origine = creaFile('temporaneo.pdf', dati);
            const destinazione = path.join(cartella, 'definitivo.pdf');

            await spostaFile(origine, destinazione);

            expect(fs.existsSync(origine)).toBe(false);
            expect(fs.readFileSync(destinazione).equals(dati)).toBe(true);
        });

        it('fra filesystem diversi (EXDEV) copia il file e cancella l\'origine', async () => {
            const dati = crypto.randomBytes(4096);
            const origine = creaFile('temporaneo.pdf', dati);
            const destinazione = path.join(cartella, 'definitivo.pdf');
            const rename = jest
                .spyOn(fs.promises, 'rename')
                .mockRejectedValueOnce(Object.assign(new Error('EXDEV: cross-device link not permitted'), { code: 'EXDEV' }));

            await spostaFile(origine, destinazione);

            expect(rename).toHaveBeenCalledWith(origine, destinazione);
            expect(fs.existsSync(origine)).toBe(false);
            expect(fs.readFileSync(destinazione).equals(dati)).toBe(true);
        });

        it('gli altri errori di rename arrivano al chiamante senza copiare niente', async () => {
            const origine = path.join(cartella, 'non-esiste.pdf');
            const destinazione = path.join(cartella, 'definitivo.pdf');
            const copia = jest.spyOn(fs.promises, 'copyFile');

            await expect(spostaFile(origine, destinazione)).rejects.toMatchObject({ code: 'ENOENT' });

            expect(copia).not.toHaveBeenCalled();
            expect(fs.existsSync(destinazione)).toBe(false);
        });

        it('se la copia dopo EXDEV fallisce non lascia un file definitivo a metà e tiene l\'origine', async () => {
            const origine = creaFile('temporaneo.pdf', crypto.randomBytes(4096));
            const destinazione = path.join(cartella, 'definitivo.pdf');
            jest.spyOn(fs.promises, 'rename').mockRejectedValueOnce(Object.assign(new Error('EXDEV'), { code: 'EXDEV' }));
            jest.spyOn(fs.promises, 'copyFile').mockImplementationOnce(async () => {
                fs.writeFileSync(destinazione, 'a metà');
                throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
            });

            await expect(spostaFile(origine, destinazione)).rejects.toMatchObject({ code: 'ENOSPC' });

            expect(fs.existsSync(destinazione)).toBe(false);
            expect(fs.existsSync(origine)).toBe(true);
        });
    });

    describe('rimuoviFile', () => {
        it('cancella il file', async () => {
            const percorso = path.join(cartella, 'da-togliere.pdf');
            fs.writeFileSync(percorso, 'x');

            await rimuoviFile(percorso);

            expect(fs.existsSync(percorso)).toBe(false);
        });

        it('un file che non c\'è più non è un errore', async () => {
            await expect(rimuoviFile(path.join(cartella, 'non-esiste.pdf'))).resolves.toBeUndefined();
        });
    });
});
