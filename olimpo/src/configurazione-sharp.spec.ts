import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as sharp from 'sharp';
import { CACHE_SHARP, configuraSharp } from './configurazione-sharp';

/*
 * La configurazione di sharp che main.ts applica a ogni processo. Con i file nella cache di
 * libvips, sharp(percorso) su una foto riscritta con lo stesso nome restituisce l'immagine di
 * prima: le miniature di una foto web rigenerata sarebbero quelle della foto vecchia.
 */
describe('configuraSharp', () => {
    let cartella: string;

    beforeAll(() => configuraSharp());

    beforeEach(async () => {
        cartella = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'olimpo-sharp-'));
    });

    afterEach(async () => {
        await fs.promises.rm(cartella, { recursive: true, force: true });
        expect(fs.existsSync(cartella)).toBe(false);
    });

    it('non tiene file nella cache di libvips', () => {
        expect(CACHE_SHARP.files).toBe(0);
    });

    it('una foto riscritta con lo stesso nome si legge di nuovo, misure comprese', async () => {
        const foto = path.join(cartella, 'foto.webp');
        const scrivi = (larghezza: number, altezza: number) =>
            sharp({ create: { width: larghezza, height: altezza, channels: 3, background: '#808080' } }).webp().toFile(foto);

        await scrivi(1200, 800);
        const prima = await sharp(foto).resize(300).toBuffer({ resolveWithObject: true });
        await scrivi(600, 300);
        const dopo = await sharp(foto).resize(300).toBuffer({ resolveWithObject: true });
        const metadati = await sharp(foto).metadata();

        expect(prima.info.height).toBe(200);
        expect(dopo.info.height).toBe(150);
        expect([metadati.width, metadati.height]).toEqual([600, 300]);
    });
});
