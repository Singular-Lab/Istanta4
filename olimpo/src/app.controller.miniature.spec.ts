import { FastifyReply } from 'fastify';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as sharp from 'sharp';
import { Readable } from 'stream';
import { OlimpoController } from './app.controller';
import { OlimpoService } from './app.service';
import { configuraSharp } from './configurazione-sharp';
import { VARIABILE_CARTELLA_MINIATURE } from './miniature/cache-miniature';

/*
 * getThumbNailOnDemand e getFotoOnDemand (spec olimpo/archiviazione-recupero-materiali, miniature
 * delle foto). Le misure restituite sono quelle di sempre, perché le usano Fidelity, Istanta,
 * Correggo4 e il plugin; in più la miniatura ridotta si conserva su disco e si serve da lì, e la
 * foto si legge dal percorso invece che tutta in memoria.
 */
describe('OlimpoController: miniature e foto su richiesta', () => {
    const GUID = '3f2a1c4e-8b7d-4e21-9a6f-0c5b2d7e9f10';
    let cartella: string;
    let foto: string;
    let controller: OlimpoController;
    let olimpoService: { getPathFotoWebFromID: jest.Mock; getPathFotoWebFromFilename: jest.Mock };
    const cacheMiniature = () => path.join(cartella, 'cache-miniature');
    const variabilePrima = process.env[VARIABILE_CARTELLA_MINIATURE];

    /** Scrive la foto web di prova, in WebP, alle misure indicate. */
    const scriviFoto = (larghezza: number, altezza: number, colore = '#c03030') =>
        sharp({ create: { width: larghezza, height: altezza, channels: 3, background: colore } }).webp().toFile(foto);

    /** Tutti i file della cartella delle miniature, con il loro percorso. */
    const miniatureConservate = (): string[] =>
        fs.existsSync(cacheMiniature())
            ? fs.readdirSync(cacheMiniature(), { recursive: true }).map(String).map((nome) => path.join(cacheMiniature(), nome)).filter((p) => fs.statSync(p).isFile())
            : [];

    const risposta = () => {
        const esito: { intestazioni: Record<string, unknown>; corpo?: unknown; stato?: number } = { intestazioni: {} };
        const reply = {
            header: jest.fn((nome: string, valore: unknown) => {
                esito.intestazioni[nome] = valore;
                return reply;
            }),
            status: jest.fn((stato: number) => {
                esito.stato = stato;
                return reply;
            }),
            send: jest.fn((corpo: unknown) => {
                esito.corpo = corpo;
                return reply;
            }),
        };
        return { reply: reply as unknown as FastifyReply, esito };
    };

    const miniatura = async (width?: string, height?: string) => {
        const { reply, esito } = risposta();
        await controller.getThumbNailOnDemand(reply, GUID, undefined, width, height, false);
        const meta = Buffer.isBuffer(esito.corpo) ? await sharp(esito.corpo).metadata() : undefined;
        return { ...esito, meta };
    };

    // sharp come in produzione (main.ts): senza file nella cache di libvips, altrimenti una foto
    // riscritta con lo stesso nome si leggerebbe ancora com'era
    beforeAll(() => configuraSharp());

    beforeEach(async () => {
        cartella = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'olimpo-miniature-'));
        foto = path.join(cartella, 'foto.webp');
        await scriviFoto(1200, 800);
        process.env[VARIABILE_CARTELLA_MINIATURE] = cacheMiniature();
        olimpoService = {
            getPathFotoWebFromID: jest.fn().mockResolvedValue(foto),
            getPathFotoWebFromFilename: jest.fn().mockResolvedValue(foto),
        };
        controller = new OlimpoController(olimpoService as any);
    });

    afterEach(async () => {
        if (variabilePrima === undefined) delete process.env[VARIABILE_CARTELLA_MINIATURE];
        else process.env[VARIABILE_CARTELLA_MINIATURE] = variabilePrima;
        jest.restoreAllMocks();
        await fs.promises.rm(cartella, { recursive: true, force: true });
        expect(fs.existsSync(cartella)).toBe(false);
    });

    it.each([
        ['solo larghezza', '300', undefined, [300, 200]],
        ['solo altezza', undefined, '400', [600, 400]],
        ['larghezza e altezza: il riquadro, in proporzione', '300', '300', [300, 200]],
        ['larghezza e altezza: troppo alta, si riduce sull\'altezza', '900', '300', [450, 300]],
        ['larghezza più grande della foto: mai ingrandita', '2000', undefined, [1200, 800]],
        ['nessuna misura: le misure originali', undefined, undefined, [1200, 800]],
    ])('%s', async (_caso, width, height, misure) => {
        const { meta, intestazioni, stato } = await miniatura(width, height);

        expect(stato).toBeUndefined();
        expect([meta.width, meta.height]).toEqual(misure);
        expect(meta.format).toBe('webp');
        expect(intestazioni).toEqual({ 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Type': 'image/webp' });
    });

    it.each([['0', '0'], ['', '']])('rifiuta larghezza %p e altezza %p con 400, senza conservare niente', async (width, height) => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);

        const { stato, corpo } = await miniatura(width, height);

        expect(stato).toBe(400);
        expect(corpo).toBe('Width e height non possono essere entrambi nulli o 0');
        expect(miniatureConservate()).toEqual([]);
    });

    it('la seconda richiesta della stessa misura viene servita dalla miniatura conservata', async () => {
        const prima = await miniatura('300');
        const conservate = miniatureConservate();
        expect(conservate).toHaveLength(1);
        expect(fs.readFileSync(conservate[0]).equals(prima.corpo as Buffer)).toBe(true);

        // Se la seconda risposta riducesse di nuovo la foto, non sarebbe questo contenuto
        const segnaposto = await sharp({ create: { width: 7, height: 7, channels: 3, background: '#000' } }).webp().toBuffer();
        fs.writeFileSync(conservate[0], segnaposto);
        const seconda = await miniatura('300');

        expect((seconda.corpo as Buffer).equals(segnaposto)).toBe(true);
        expect(seconda.intestazioni['Content-Type']).toBe('image/webp');
    });

    it('misure diverse della stessa foto sono miniature diverse', async () => {
        await miniatura('300');
        await miniatura('40');
        await miniatura('300');

        expect(miniatureConservate()).toHaveLength(2);
    });

    it('quando la foto web viene rigenerata restituisce la miniatura della nuova foto', async () => {
        const prima = await miniatura('300');
        expect([prima.meta.width, prima.meta.height]).toEqual([300, 200]);

        await scriviFoto(600, 300, '#3030c0');
        const dopo = await miniatura('300');

        expect([dopo.meta.width, dopo.meta.height]).toEqual([300, 150]);
    });

    it('anche con una foto rigenerata più vecchia della miniatura non riusa quella di prima', async () => {
        await miniatura('300');
        await scriviFoto(600, 300, '#3030c0');
        const passato = new Date(Date.now() - 24 * 60 * 60 * 1000);
        await fs.promises.utimes(foto, passato, passato);

        const dopo = await miniatura('300');

        expect([dopo.meta.width, dopo.meta.height]).toEqual([300, 150]);
    });

    it('se la cartella delle miniature non si può scrivere serve comunque la miniatura', async () => {
        fs.writeFileSync(cacheMiniature(), 'un file al posto della cartella');
        jest.spyOn(console, 'error').mockImplementation(() => undefined);

        const { meta, stato } = await miniatura('300');

        expect(stato).toBeUndefined();
        expect([meta.width, meta.height]).toEqual([300, 200]);
    });

    it('una foto che non c\'è risponde 404', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        olimpoService.getPathFotoWebFromID.mockResolvedValue(path.join(cartella, 'manca.webp'));

        const { stato, corpo } = await miniatura('300');

        expect(stato).toBe(404);
        expect(corpo).toBe('File non trovato');
    });

    /*
     * guidIdDiretto: la foto indicata per nome di file invece che per GUID (spec
     * archiviazione-recupero-materiali, "Miniatura per nome di file limitata alla cartella web").
     * Qui con il servizio vero, sulla cartella web di prova, e una foto fuori dalla cartella.
     */
    describe('miniatura per nome di file', () => {
        let cartellaWeb: string;
        let fotoFuori: string;

        const perNome = async (nome: string, width = '300') => {
            const { reply, esito } = risposta();
            await controller.getThumbNailOnDemand(reply, undefined, nome, width, undefined, false);
            const meta = Buffer.isBuffer(esito.corpo) ? await sharp(esito.corpo).metadata() : undefined;
            return { ...esito, meta };
        };

        beforeEach(async () => {
            cartellaWeb = path.join(cartella, 'web');
            await fs.promises.mkdir(cartellaWeb);
            await fs.promises.rename(foto, path.join(cartellaWeb, 'foto.webp'));
            fotoFuori = path.join(cartella, 'fuori.webp');
            await sharp({ create: { width: 640, height: 480, channels: 3, background: '#30c030' } }).webp().toFile(fotoFuori);
            const cartelle = ['WEB', 'ARCHIVIO', 'VIDEO', 'MATERIALI'].map((tipo) => ({
                id: `id-${tipo}`, tipo, active: true, path: tipo === 'WEB' ? cartellaWeb : path.join(cartella, tipo.toLowerCase()),
            }));
            const servizioVero = new OlimpoService({} as any, {} as any, { findAll: jest.fn(async () => cartelle), findOne: jest.fn(), sync: jest.fn() } as any);
            await servizioVero.onModuleInit();
            controller = new OlimpoController(servizioVero);
        });

        it('restituisce la miniatura di una foto della cartella web', async () => {
            const { stato, meta } = await perNome('foto.webp');

            expect(stato).toBeUndefined();
            expect([meta.width, meta.height]).toEqual([300, 200]);
        });

        it.each([
            ['risale alla cartella superiore', '../fuori.webp'],
            ['risale con la barra rovesciata', '..\\fuori.webp'],
            ['è un percorso assoluto', () => fotoFuori],
            ['indica una sottocartella', 'web/foto.webp'],
        ])('risponde 400 senza leggere alcun file a un nome che %s', async (_caso, nome) => {
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
            const letture = jest.spyOn(fs.promises, 'stat');

            const { stato, corpo, meta } = await perNome(typeof nome === 'function' ? nome() : nome);

            expect(stato).toBe(400);
            expect(corpo).toBe('Nome del file non valido');
            expect(meta).toBeUndefined();
            expect(letture).not.toHaveBeenCalled();
            expect(miniatureConservate()).toEqual([]);
        });
    });

    describe('getFotoOnDemand', () => {
        const leggi = async (flusso: Readable): Promise<Buffer> => {
            const parti: Buffer[] = [];
            for await (const parte of flusso) parti.push(Buffer.from(parte));
            return Buffer.concat(parti);
        };

        it('invia la foto intera a stream, con formato e lunghezza nelle intestazioni', async () => {
            const { reply, esito } = risposta();

            await controller.getFotoOnDemand(reply, GUID);

            expect(esito.corpo).toBeInstanceOf(Readable);
            expect((await leggi(esito.corpo as Readable)).equals(fs.readFileSync(foto))).toBe(true);
            expect(esito.intestazioni).toEqual({ 'Content-Type': 'image/webp', 'Content-Length': fs.statSync(foto).size });
        });

        it('una foto che non c\'è risponde 404', async () => {
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
            olimpoService.getPathFotoWebFromID.mockResolvedValue(path.join(cartella, 'manca.webp'));
            const { reply, esito } = risposta();

            await controller.getFotoOnDemand(reply, GUID);

            expect(esito.stato).toBe(404);
        });
    });
});
