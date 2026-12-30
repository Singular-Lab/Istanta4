import * as sharp from 'sharp';
import { Disegno, Immagine } from './disegni';
import { coloraLeFotoDiFondo } from './fondo';
import { Lati } from './svg';

const PAGINA: Lati = [0, 0, 200, 100];

const immagine = async (r: number, g: number, b: number): Promise<Immagine> => {
  const png = await sharp({ create: { width: 40, height: 20, channels: 3, background: { r, g, b } } }).png().toBuffer();
  return { w: 40, h: 20, dati: `data:image/png;base64,${png.toString('base64')}` };
};
const foto = (dellaFoto: Immagine | null, lati: Lati): Disegno => ({
  posizioni: [0],
  tipo: 'foto',
  immagine: dellaFoto,
  lati,
  colore: null,
  sfumatura: null,
  opacita: 1,
  segmenti: [],
  sagoma: null,
});

describe('veste: il colore delle foto di fondo', () => {
  it('lo dà alle foto che coprono almeno metà della pagina', async () => {
    const [rossa, verde] = [await immagine(200, 30, 40), await immagine(10, 160, 60)];
    const disegni = [foto(rossa, PAGINA), foto(verde, [0, 0, 100, 100]), foto(rossa, [0, 0, 99, 100])];
    await coloraLeFotoDiFondo(disegni, PAGINA);
    expect(disegni.map((d) => d.colore)).toEqual(['#c81e28', '#0aa03c', null]);
  });

  it('resta null per un gruppo e per un\'immagine che non si apre', async () => {
    const disegni = [foto(null, PAGINA), foto({ w: 1, h: 1, dati: 'data:image/png;base64,AAAA' }, PAGINA)];
    await coloraLeFotoDiFondo(disegni, PAGINA);
    expect(disegni.map((d) => d.colore)).toEqual([null, null]);
  });
});
