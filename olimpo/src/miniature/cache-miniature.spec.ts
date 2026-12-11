import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
    cartellaMiniature,
    percorsoMiniaturaFoto,
    percorsoPaginaRidotta,
    riduciConCache,
    VARIABILE_CARTELLA_MINIATURE,
} from './cache-miniature';

/*
 * Le miniature conservate su disco (spec olimpo/archiviazione-recupero-materiali): si riducono una
 * volta e si servono da lì, finché il file da cui vengono non cambia. Prima getThumbNailOnDemand e
 * getThumbnailMaterialePdfs riducevano l'immagine a ogni richiesta.
 */
describe('cache delle miniature', () => {
    let cartella: string;

    beforeEach(async () => {
        cartella = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'olimpo-cache-miniature-'));
    });

    afterEach(async () => {
        await fs.promises.rm(cartella, { recursive: true, force: true });
        expect(fs.existsSync(cartella)).toBe(false);
    });

    describe('cartellaMiniature', () => {
        it('usa la cartella della variabile, altrimenti uploads/cache-miniature nella cartella dell\'applicazione', () => {
            expect(cartellaMiniature({ [VARIABILE_CARTELLA_MINIATURE]: '/dati/miniature' }, '/app')).toBe('/dati/miniature');
            expect(cartellaMiniature({}, '/app')).toBe(path.join('/app', 'uploads', 'cache-miniature'));
            expect(cartellaMiniature({ [VARIABILE_CARTELLA_MINIATURE]: '  ' }, '/app')).toBe(path.join('/app', 'uploads', 'cache-miniature'));
        });
    });

    describe('percorsoMiniaturaFoto', () => {
        const stato = { mtimeMs: 1_700_000_000_123.4, size: 2048 };

        it('stesso file e stessa misura danno lo stesso nome, in una sottocartella di due caratteri, con l\'estensione della foto', () => {
            const primo = percorsoMiniaturaFoto('/cache', '/web/foto.WEBP', stato, 300, 0);
            const secondo = percorsoMiniaturaFoto('/cache', '/web/foto.WEBP', { ...stato }, 300, 0);

            expect(primo).toBe(secondo);
            expect(primo).toMatch(/^\/cache\/[0-9a-f]{2}\/[0-9a-f]{40}_300x0\.webp$/);
            expect(path.basename(path.dirname(primo))).toBe(path.basename(primo).slice(0, 2));
        });

        it('una foto con data, dimensione o percorso diversi, o un\'altra misura, ha un altro nome', () => {
            const base = percorsoMiniaturaFoto('/cache', '/web/foto.webp', stato, 300, 0);

            expect(percorsoMiniaturaFoto('/cache', '/web/foto.webp', { ...stato, mtimeMs: stato.mtimeMs - 60_000 }, 300, 0)).not.toBe(base);
            expect(percorsoMiniaturaFoto('/cache', '/web/foto.webp', { ...stato, size: 2049 }, 300, 0)).not.toBe(base);
            expect(percorsoMiniaturaFoto('/cache', '/web/altra.webp', stato, 300, 0)).not.toBe(base);
            expect(percorsoMiniaturaFoto('/cache', '/web/foto.webp', stato, 300, 200)).not.toBe(base);
        });

        it('i lati non validi contano come non indicati, come nella riduzione', () => {
            const senza = percorsoMiniaturaFoto('/cache', '/web/foto.webp', stato, 0, 0);

            expect(senza).toMatch(/_0x0\.webp$/);
            expect(percorsoMiniaturaFoto('/cache', '/web/foto.webp', stato, NaN, NaN)).toBe(senza);
            expect(percorsoMiniaturaFoto('/cache', '/web/foto.webp', stato, -5, NaN)).toBe(senza);
        });
    });

    it('percorsoPaginaRidotta mette la misura nel nome della pagina intera', () => {
        expect(percorsoPaginaRidotta('/m/thumbnails/m1_page2.webp', 320, 360)).toBe('/m/thumbnails/m1_page2_320x360.webp');
        expect(percorsoPaginaRidotta('/m/thumbnails/m1_page2_300dpi.webp', 320, 360)).toBe('/m/thumbnails/m1_page2_300dpi_320x360.webp');
    });

    describe('riduciConCache', () => {
        const sorgente = () => path.join(cartella, 'foto.webp');
        const cache = () => path.join(cartella, 'cache', 'ab', 'miniatura.webp');

        beforeEach(async () => {
            await fs.promises.writeFile(sorgente(), 'foto');
        });

        it('la prima volta riduce e conserva, la seconda serve il file conservato senza ridurre', async () => {
            const riduci = jest.fn(async () => Buffer.from('ridotta'));

            const prima = await riduciConCache(sorgente(), cache(), riduci);
            const seconda = await riduciConCache(sorgente(), cache(), riduci);

            expect(prima).toEqual({ dati: Buffer.from('ridotta'), daCache: false });
            expect(seconda).toEqual({ dati: Buffer.from('ridotta'), daCache: true });
            expect(riduci).toHaveBeenCalledTimes(1);
            expect(fs.readFileSync(cache(), 'utf8')).toBe('ridotta');
            // Nessun file temporaneo rimasto accanto alla miniatura
            expect(fs.readdirSync(path.dirname(cache()))).toEqual(['miniatura.webp']);
        });

        it('se la sorgente è più recente della miniatura la riduce di nuovo', async () => {
            await riduciConCache(sorgente(), cache(), async () => Buffer.from('vecchia'));
            const futuro = new Date(Date.now() + 60_000);
            await fs.promises.writeFile(sorgente(), 'foto nuova');
            await fs.promises.utimes(sorgente(), futuro, futuro);

            const dopo = await riduciConCache(sorgente(), cache(), async () => Buffer.from('nuova'));

            expect(dopo).toEqual({ dati: Buffer.from('nuova'), daCache: false });
            expect(fs.readFileSync(cache(), 'utf8')).toBe('nuova');
        });

        it('senza file di cache riduce e non conserva niente', async () => {
            const riduci = jest.fn(async () => Buffer.from('ridotta'));

            await riduciConCache(sorgente(), null, riduci);
            await riduciConCache(sorgente(), null, riduci);

            expect(riduci).toHaveBeenCalledTimes(2);
            expect(fs.readdirSync(cartella)).toEqual(['foto.webp']);
        });

        it('se la cartella non si può scrivere restituisce la miniatura senza errore', async () => {
            // Un file al posto della cartella: mkdir fallisce come su un disco non scrivibile
            await fs.promises.writeFile(path.join(cartella, 'cache'), 'non una cartella');
            const errore = jest.spyOn(console, 'error').mockImplementation(() => undefined);

            const esito = await riduciConCache(sorgente(), cache(), async () => Buffer.from('ridotta'));

            expect(esito).toEqual({ dati: Buffer.from('ridotta'), daCache: false });
            expect(fs.existsSync(cache())).toBe(false);
            errore.mockRestore();
        });
    });
});
