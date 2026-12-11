import { FastifyReply } from 'fastify';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as sharp from 'sharp';
import { OlimpoController } from './app.controller';

/*
 * getInfoMassivo, che Istanta chiama nella sincronizzazione delle foto: per ogni foto restituisce
 * impronta, dimensione del file e misure. Prima leggeva due volte l'intero file d'archivio (anche
 * TIFF e PSD grandi); ora la dimensione viene dal file system e le misure dall'intestazione, con
 * gli stessi valori di prima.
 */
describe('OlimpoController.getInfoMassivo', () => {
    let cartella: string;
    let controller: OlimpoController;
    let percorsi: Record<string, string>;

    const chiedi = async (voci: Array<{ Id: string; FileName: string }>) => {
        const esito: { stato?: number; corpo?: any } = {};
        const reply = {
            status: jest.fn((stato: number) => {
                esito.stato = stato;
                return reply;
            }),
            send: jest.fn((corpo: unknown) => {
                esito.corpo = corpo;
                return reply;
            }),
        };
        await controller.getInfoMassivo(voci, reply as unknown as FastifyReply);
        return esito;
    };

    beforeEach(async () => {
        cartella = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'olimpo-info-massivo-'));
        percorsi = {
            foto: path.join(cartella, 'foto.tif'),
            psd: path.join(cartella, 'livelli.psd'),
        };
        await sharp({ create: { width: 120, height: 80, channels: 3, background: '#808080' } }).tiff().toFile(percorsi.foto);
        await fs.promises.writeFile(percorsi.psd, Buffer.alloc(4096, 1));
        const olimpoService = {
            getInfoFotoEPathFromId: jest.fn(async (id: string) => {
                if (!percorsi[id]) throw new Error(`Foto ${id} non trovata`);
                return { path_completo: percorsi[id], hash: `md5-${id}` };
            }),
        };
        controller = new OlimpoController(olimpoService as any);
    });

    afterEach(async () => {
        jest.restoreAllMocks();
        await fs.promises.rm(cartella, { recursive: true, force: true });
        expect(fs.existsSync(cartella)).toBe(false);
    });

    it('restituisce impronta, dimensione del file e misure di ogni foto', async () => {
        const { stato, corpo } = await chiedi([{ Id: 'foto', FileName: 'foto.tif' }]);

        expect(stato).toBe(200);
        expect(corpo).toEqual([
            { FileHash: 'md5-foto', Id: 'foto', Size: fs.readFileSync(percorsi.foto).byteLength, FileName: 'foto.tif', Width: 120, Height: 80 },
        ]);
    });

    it('per i formati senza misure (psd, ai, eps, idms) restituisce la dimensione e misure 0', async () => {
        const { corpo } = await chiedi([{ Id: 'psd', FileName: 'livelli.psd' }]);

        expect(corpo).toEqual([{ FileHash: 'md5-psd', Id: 'psd', Size: 4096, FileName: 'livelli.psd', Width: 0, Height: 0 }]);
    });

    it('salta le foto che non trova e restituisce le altre', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);

        const { stato, corpo } = await chiedi([
            { Id: 'manca', FileName: 'manca.tif' },
            { Id: 'foto', FileName: 'foto.tif' },
        ]);

        expect(stato).toBe(200);
        expect(corpo.map((voce: { Id: string }) => voce.Id)).toEqual(['foto']);
    });

    it('non legge più il file intero in memoria', async () => {
        const leggiTutto = jest.spyOn(fs, 'readFileSync');

        await chiedi([{ Id: 'foto', FileName: 'foto.tif' }, { Id: 'psd', FileName: 'livelli.psd' }]);

        expect(leggiTutto).not.toHaveBeenCalled();
    });
});
