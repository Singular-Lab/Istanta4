import * as sharp from 'sharp';
import { Disegno, Immagine } from './disegni';
import { latiVisibili } from './elementi';
import { Lati } from './svg';

/** Una foto che copre almeno questa parte della pagina fa da fondo. */
const QUOTA_DI_UN_FONDO = 0.5;

const superficie = ([x0, y0, x1, y1]: Lati): number => (x1 - x0) * (y1 - y0);

/** Il colore medio di un'immagine, su bianco dove è trasparente; null se non si apre. */
async function coloreMedio({ dati }: Immagine): Promise<string | null> {
  try {
    const { data } = await sharp(Buffer.from(dati.slice(dati.indexOf(',') + 1), 'base64'))
      .flatten({ background: '#ffffff' })
      .toColourspace('srgb')
      .resize(1, 1, { fit: 'fill' })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const [rosso, verde = rosso, blu = rosso] = data;
    return `#${[rosso, verde, blu].map((canale) => canale.toString(16).padStart(2, '0')).join('')}`;
  } catch {
    return null;
  }
}

/** Dà un colore alle foto grandi: dietro un titolo dicono se la pagina è chiara o scura. */
export async function coloraLeFotoDiFondo(disegni: readonly Disegno[], rifilata: Lati): Promise<void> {
  // La stessa immagine può essere disegnata molte volte
  const medi = new Map<Immagine, string | null>();
  for (const disegno of disegni) {
    const lati = disegno.immagine && latiVisibili(disegno, rifilata);
    if (!lati || superficie(lati) < superficie(rifilata) * QUOTA_DI_UN_FONDO) continue;
    if (!medi.has(disegno.immagine)) medi.set(disegno.immagine, await coloreMedio(disegno.immagine));
    disegno.colore = medi.get(disegno.immagine);
  }
}
