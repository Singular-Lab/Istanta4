import { ABSOLUTE_PATH_TYPE } from '@enums/enums';
import { HttpException } from '@nestjs/common';
import * as childProcess from 'child_process';
import * as crypto from 'crypto';
import { FastifyReply } from 'fastify';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { itConGhostscript } from '../../test/strumenti-nativi';
import { FileCaricato } from '../caricamenti/opzioni-multipart';
import * as caricamento from './caricamento-su-disco';
import { cleanAndHashPdf, codaLetturaFinita, MaterialiController } from './materiali.controller';

// Il modello vero vuole Sequelize inizializzato: al controller basta un oggetto con toJSON
jest.mock('../models/materiali.model', () => ({
    Materiali: class Materiali {
        toJSON() {
            return { ...this };
        }
    },
}));

// Gli SVG li disegna Inkscape: qui non servono
jest.mock('./pdf-to-svg.postscript', () => ({
    convertPdfToSvgUsingPostScript: jest.fn().mockResolvedValue(undefined),
}));

/**
 * uploadMateriale con il file già scritto su disco dal multipart (caricamenti/opzioni-multipart.ts):
 * nessun `test.pdf` condiviso, l'MD5 di sempre, il file al suo posto prima del record. Ghostscript
 * vero su PDF di prova creati al momento (pagine da 200×100 punti).
 */
describe('MaterialiController.uploadMateriale: file caricato su disco', () => {
    let cartella: string;
    let controller: MaterialiController;
    let materialiService: { checkFileMaterialeExistFromMD5: jest.Mock; creaMaterialeRecord: jest.Mock };
    let inBackground: jest.SpyInstance;
    const materiali = () => path.join(cartella, 'materiali');
    const temporanei = () => path.join(cartella, 'temporanei');
    const sorgenti = () => path.join(cartella, 'sorgenti');

    const md5 = (dati: Buffer) => crypto.createHash('md5').update(dati).digest('hex');

    /** Un PDF di `pagine` pagine con una scritta ciascuna, disegnato da Ghostscript. */
    const creaPdf = (nome: string, pagine: number) => {
        const postscript = Array.from(
            { length: pagine },
            (_, i) => `<< /PageSize [200 100] >> setpagedevice /Helvetica findfont 18 scalefont setfont 20 40 moveto (${nome} ${i + 1}) show showpage`,
        ).join(' ');
        const percorso = path.join(sorgenti(), `${nome}.pdf`);
        const esito = childProcess.spawnSync('gs', ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pdfwrite', `-sOutputFile=${percorso}`, '-c', postscript]);
        if (esito.status !== 0) throw new Error(`Ghostscript non ha creato il PDF di prova: ${esito.stderr}`);
        return percorso;
    };

    const nuovaRisposta = () =>
        ({
            send: jest.fn().mockReturnThis(),
            status: jest.fn().mockReturnThis(),
        }) as unknown as FastifyReply & { send: jest.Mock };

    const richiesta = (file: Partial<FileCaricato>) =>
        ({ body: { file, json_meta_materiale: { value: { JsonMeta: { kit: 'P2620' } } } } }) as any;

    /** Carica il PDF come lo consegna il multipart: già scritto in un temporaneo, con il suo MD5. */
    const carica = async (pdf: string, nome = path.basename(pdf)) => {
        const suDisco = await caricamento.scriviStreamSuDisco(fs.createReadStream(pdf), temporanei());
        const file = { filename: nome, suDisco, toBuffer: jest.fn() };
        const reply = nuovaRisposta();
        await controller.uploadMateriale(richiesta(file), reply);
        return { suDisco, file, reply, corpo: reply.send.mock.calls[0]?.[0] };
    };

    /** I file nella cartella dei materiali, senza le sottocartelle delle pagine. */
    const fileMateriali = () => fs.readdirSync(materiali()).filter((nome) => !['thumbnails', 'svg'].includes(nome));

    beforeEach(async () => {
        cartella = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'olimpo-upload-'));
        for (const sottocartella of [materiali(), temporanei(), sorgenti()]) fs.mkdirSync(sottocartella);
        materialiService = {
            checkFileMaterialeExistFromMD5: jest.fn().mockResolvedValue(null),
            creaMaterialeRecord: jest.fn().mockResolvedValue({ created: true, error: '' }),
        };
        const olimpoService = {
            getAbsolutePathFromType: jest.fn().mockImplementation((tipo: ABSOLUTE_PATH_TYPE) =>
                Promise.resolve(tipo === ABSOLUTE_PATH_TYPE.MATERIALI ? { id: 'path-materiali', path: materiali() } : { id: 'altro', path: os.tmpdir() }),
            ),
        };
        controller = new MaterialiController(olimpoService as any, materialiService as any, { server: { emit: jest.fn() } } as any);
        // Miniature e pagine a 300 dpi in background: di norma non partono, si controlla solo con cosa
        inBackground = jest.spyOn(controller as any, 'preparaPagineInBackground').mockResolvedValue(undefined);
    });

    afterEach(async () => {
        await Promise.all(inBackground.mock.results.map((risultato) => risultato.value));
        await codaLetturaFinita();
        jest.restoreAllMocks();
        await fs.promises.rm(cartella, { recursive: true, force: true });
    });

    itConGhostscript('un materiale nuovo: il file finisce al suo posto con gli stessi byte, il record dopo il file, nessun temporaneo', async () => {
        const pdf = creaPdf('volantino', 2);
        const byte = fs.readFileSync(pdf);
        let fileGiaAlSuoPosto: boolean | undefined;
        materialiService.creaMaterialeRecord.mockImplementation(async (materiale: { file_name: string }) => {
            fileGiaAlSuoPosto = fs.existsSync(path.join(materiali(), materiale.file_name));
            return { created: true, error: '' };
        });

        const { suDisco, file, corpo } = await carica(pdf);

        expect(corpo).toEqual({
            esito: true,
            error: '',
            content: expect.objectContaining({
                id_path_materiali: 'path-materiali',
                original_name: 'volantino.pdf',
                md5: md5(byte),
                pagine: 2,
                json_meta: { kit: 'P2620' },
            }),
        });
        expect(path.extname(corpo.content.file_name)).toBe('.pdf');
        const definitivo = path.join(materiali(), corpo.content.file_name);
        expect(fs.readFileSync(definitivo).equals(byte)).toBe(true);
        expect(fileGiaAlSuoPosto).toBe(true);
        expect(fileMateriali()).toEqual([corpo.content.file_name]);
        expect(fs.existsSync(suDisco.percorso)).toBe(false);
        expect(fs.readdirSync(temporanei())).toEqual([]);
        expect(file.toBuffer).not.toHaveBeenCalled();
        expect(inBackground).toHaveBeenCalledWith(definitivo, corpo.content.id, materiali(), 2);
    });

    itConGhostscript('un file già archiviato: risponde con quello esistente, senza nuovo file né record, e il temporaneo si toglie', async () => {
        const pdf = creaPdf('doppione', 2);
        const esistente = { id: 'esistente', file_name: 'gia-archiviato.pdf', md5: md5(fs.readFileSync(pdf)) };
        materialiService.checkFileMaterialeExistFromMD5.mockResolvedValue({ toJSON: () => esistente });

        const { suDisco, corpo } = await carica(pdf);

        expect(materialiService.checkFileMaterialeExistFromMD5).toHaveBeenCalledWith(esistente.md5);
        expect(corpo).toEqual({ esito: true, error: '', content: esistente });
        expect(materialiService.creaMaterialeRecord).not.toHaveBeenCalled();
        expect(fileMateriali()).toEqual([]);
        expect(fs.existsSync(suDisco.percorso)).toBe(false);
        expect(inBackground).not.toHaveBeenCalled();
    });

    itConGhostscript(
        'due caricamenti contemporanei di PDF diversi: ogni record ha il suo MD5 e le sue pagine',
        async () => {
            const primo = creaPdf('primo', 2);
            const secondo = creaPdf('secondo', 3);

            const [a, b] = await Promise.all([carica(primo), carica(secondo)]);

            const record = Object.fromEntries(
                materialiService.creaMaterialeRecord.mock.calls.map(([materiale]) => [materiale.original_name, materiale]),
            );
            expect(record['primo.pdf']).toMatchObject({ md5: md5(fs.readFileSync(primo)), pagine: 2 });
            expect(record['secondo.pdf']).toMatchObject({ md5: md5(fs.readFileSync(secondo)), pagine: 3 });
            expect(fs.readFileSync(path.join(materiali(), a.corpo.content.file_name)).equals(fs.readFileSync(primo))).toBe(true);
            expect(fs.readFileSync(path.join(materiali(), b.corpo.content.file_name)).equals(fs.readFileSync(secondo))).toBe(true);
            expect(fs.readdirSync(temporanei())).toEqual([]);
        },
        30_000,
    );

    itConGhostscript.each([
        ['il servizio risponde created: false', (mock: jest.Mock) => mock.mockResolvedValue({ created: false, error: 'database non raggiungibile' })],
        ['il servizio lancia un errore', (mock: jest.Mock) => mock.mockRejectedValue(new Error('database non raggiungibile'))],
    ])('se il record non si crea (%s) non resta il file definitivo né il temporaneo', async (_caso, preparaErrore) => {
        const pdf = creaPdf('senza-record', 2);
        preparaErrore(materialiService.creaMaterialeRecord);
        const suDisco = await caricamento.scriviStreamSuDisco(fs.createReadStream(pdf), temporanei());
        const reply = nuovaRisposta();

        const esito = controller.uploadMateriale(richiesta({ filename: 'senza-record.pdf', suDisco }), reply);

        await expect(esito).rejects.toBeInstanceOf(HttpException);
        await expect(esito).rejects.toThrow('Error processing file');
        expect(materialiService.creaMaterialeRecord).toHaveBeenCalledTimes(1);
        expect(fileMateriali()).toEqual([]);
        expect(fs.existsSync(suDisco.percorso)).toBe(false);
        expect(reply.send).not.toHaveBeenCalled();
        expect(inBackground).not.toHaveBeenCalled();
    });

    itConGhostscript(
        'un PDF di una pagina ha l\'MD5 di cleanAndHashPdf, quello dei file già archiviati, e le pagine si preparano dal file definitivo',
        async () => {
            const pdf = creaPdf('pagina-singola', 1);
            const atteso = await cleanAndHashPdf(pdf);
            inBackground.mockRestore();
            inBackground = jest.spyOn(controller as any, 'preparaPagineInBackground');

            const { corpo } = await carica(pdf);
            await inBackground.mock.results[0].value;
            await codaLetturaFinita();

            expect(atteso).toMatch(/^[0-9a-f]{32}$/);
            expect(corpo.content).toMatchObject({ md5: atteso, pagine: 1 });
            expect(atteso).not.toBe(md5(fs.readFileSync(pdf)));
            const thumbnails = path.join(materiali(), 'thumbnails');
            expect(fs.existsSync(path.join(thumbnails, `${corpo.content.id}_page1.webp`))).toBe(true);
            expect(fs.existsSync(path.join(thumbnails, `${corpo.content.id}_page1_300dpi.webp`))).toBe(true);
        },
        30_000,
    );

    itConGhostscript('senza il file su disco (rotta senza salvaSuDisco) lo scrive dal buffer in un temporaneo unico e archivia allo stesso modo', async () => {
        const pdf = creaPdf('dal-buffer', 2);
        const byte = fs.readFileSync(pdf);
        const scrittura = jest.spyOn(caricamento, 'scriviBufferSuDisco');
        const file = { filename: 'dal-buffer.pdf', toBuffer: jest.fn().mockResolvedValue(byte) };
        const reply = nuovaRisposta();

        await controller.uploadMateriale(richiesta(file), reply);

        const corpo = reply.send.mock.calls[0][0];
        expect(file.toBuffer).toHaveBeenCalledTimes(1);
        expect(corpo.content).toMatchObject({ md5: md5(byte), pagine: 2, original_name: 'dal-buffer.pdf' });
        expect(fs.readFileSync(path.join(materiali(), corpo.content.file_name)).equals(byte)).toBe(true);
        const temporaneo = (await scrittura.mock.results[0].value) as caricamento.FileSuDisco;
        expect(fs.existsSync(temporaneo.percorso)).toBe(false);
    });

    it('senza file né metadati risponde come sempre, senza toccare il disco', async () => {
        const reply = nuovaRisposta();

        await controller.uploadMateriale({ body: { json_meta_materiale: { value: { JsonMeta: {} } } } } as any, reply);

        expect(reply.send).toHaveBeenCalledWith({ error: 'File or json_meta_materiale not found', esito: false, content: null });
        expect(fileMateriali()).toEqual([]);
    });
});
