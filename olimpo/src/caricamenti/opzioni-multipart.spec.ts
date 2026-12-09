import fastifyMultipart from '@fastify/multipart';
import * as crypto from 'crypto';
import { fastify, FastifyInstance } from 'fastify';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FileCaricato, opzioniMultipart, rimuoviCaricamentiRimasti } from './opzioni-multipart';

/**
 * Il plugin multipart con le opzioni di Olimpo su un Fastify vero: le rotte con `salvaSuDisco`
 * ricevono i file già scritti su disco, le altre in memoria come sempre.
 */
describe('opzioni multipart: file su disco solo per le rotte che lo chiedono', () => {
    let cartella: string;
    let app: FastifyInstance;
    /** Si risolve a ogni risposta, dopo l'hook che toglie i temporanei rimasti. */
    let rispostaChiusa: Promise<void>;
    let chiudiRisposta: () => void;

    const md5 = (dati: Buffer) => crypto.createHash('md5').update(dati).digest('hex');

    const nuovaAttesaRisposta = () => {
        rispostaChiusa = new Promise(risolvi => (chiudiRisposta = risolvi));
    };

    /** Il body multipart di un form con un campo JSON e un file. */
    const corpoMultipart = (contenuto: Buffer, nomeFile = 'volantino.pdf') => {
        const confine = `----olimpo${crypto.randomUUID()}`;
        const corpo = Buffer.concat([
            Buffer.from(
                `--${confine}\r\nContent-Disposition: form-data; name="json_meta_materiale"\r\n\r\n{"JsonMeta":{"kit":"P2620"}}\r\n`,
            ),
            Buffer.from(
                `--${confine}\r\nContent-Disposition: form-data; name="file"; filename="${nomeFile}"\r\nContent-Type: application/pdf\r\n\r\n`,
            ),
            contenuto,
            Buffer.from(`\r\n--${confine}--\r\n`),
        ]);
        return { corpo, tipo: `multipart/form-data; boundary=${confine}` };
    };

    const invia = async (url: string, contenuto: Buffer) => {
        const { corpo, tipo } = corpoMultipart(contenuto);
        nuovaAttesaRisposta();
        const risposta = await app.inject({ method: 'POST', url, headers: { 'content-type': tipo }, payload: corpo });
        await rispostaChiusa;
        return risposta;
    };

    beforeEach(async () => {
        cartella = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'olimpo-multipart-'));
        app = fastify();
        await app.register(fastifyMultipart as any, opzioniMultipart(cartella));
        app.addHook('onResponse', rimuoviCaricamentiRimasti);
        // Registrato dopo: gira quando l'hook dei temporanei ha finito
        app.addHook('onResponse', async () => chiudiRisposta());

        app.post('/su-disco', { config: { salvaSuDisco: true } }, async (req) => {
            const file = (req.body as { file: FileCaricato }).file;
            const suDisco = file.suDisco;
            return {
                suDisco,
                buffer: (file as unknown as { _buf: Buffer | null })._buf ?? null,
                md5SulDisco: suDisco ? md5(fs.readFileSync(suDisco.percorso)) : null,
                campo: (req.body as { json_meta_materiale: { value: unknown } }).json_meta_materiale.value,
            };
        });
        app.post('/in-memoria', async (req) => {
            const file = (req.body as { file: FileCaricato }).file;
            const dati = await file.toBuffer();
            return { suDisco: file.suDisco ?? null, md5: md5(dati), byte: dati.length };
        });
        app.post('/su-disco-con-errore', { config: { salvaSuDisco: true } }, async () => {
            throw new Error('la rotta fallisce prima di spostare il file');
        });
        await app.ready();
    });

    afterEach(async () => {
        await app.close();
        await fs.promises.rm(cartella, { recursive: true, force: true });
    });

    it('la rotta con salvaSuDisco riceve il file già scritto, con MD5 e byte giusti e senza buffer', async () => {
        const contenuto = crypto.randomBytes(2 * 1024 * 1024 + 3);

        const risposta = await invia('/su-disco', contenuto);

        expect(risposta.statusCode).toBe(200);
        const corpo = risposta.json();
        expect(corpo.suDisco).toMatchObject({ md5: md5(contenuto), byte: contenuto.length });
        expect(path.dirname(corpo.suDisco.percorso)).toBe(cartella);
        expect(corpo.md5SulDisco).toBe(md5(contenuto));
        expect(corpo.buffer).toBeNull();
        // I campi del form arrivano come prima
        expect(corpo.campo).toBe('{"JsonMeta":{"kit":"P2620"}}');
    });

    it('a risposta inviata il temporaneo che la rotta non ha spostato si toglie', async () => {
        const risposta = await invia('/su-disco', crypto.randomBytes(1024));

        expect(fs.existsSync(risposta.json().suDisco.percorso)).toBe(false);
        expect(fs.readdirSync(cartella)).toEqual([]);
    });

    it('anche se la rotta fallisce il temporaneo non resta su disco', async () => {
        const risposta = await invia('/su-disco-con-errore', crypto.randomBytes(1024));

        expect(risposta.statusCode).toBe(500);
        expect(fs.readdirSync(cartella)).toEqual([]);
    });

    it('le altre rotte ricevono il file in memoria come sempre, senza scrivere niente su disco', async () => {
        const contenuto = crypto.randomBytes(512 * 1024);

        const risposta = await invia('/in-memoria', contenuto);

        expect(risposta.statusCode).toBe(200);
        expect(risposta.json()).toEqual({ suDisco: null, md5: md5(contenuto), byte: contenuto.length });
        expect(fs.readdirSync(cartella)).toEqual([]);
    });

    it('due caricamenti contemporanei sulla rotta su disco hanno ognuno il suo file', async () => {
        const primo = crypto.randomBytes(300 * 1024);
        const secondo = crypto.randomBytes(300 * 1024);
        const inviaSenzaAttesa = (contenuto: Buffer) => {
            const { corpo, tipo } = corpoMultipart(contenuto);
            return app.inject({ method: 'POST', url: '/su-disco', headers: { 'content-type': tipo }, payload: corpo });
        };
        nuovaAttesaRisposta();

        const [a, b] = await Promise.all([inviaSenzaAttesa(primo), inviaSenzaAttesa(secondo)]);

        expect(a.json().suDisco.percorso).not.toBe(b.json().suDisco.percorso);
        expect([a.json().md5SulDisco, b.json().md5SulDisco]).toEqual([md5(primo), md5(secondo)]);
    });
});
