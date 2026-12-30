import type { VestePagina } from "../../../../lib/sitoWeb/tipi";
import type { Sfumatura } from "../../../../lib/sitoWeb/veste/tipi";
import { immaginePronta, pngDi, telaDi } from "../immagini";

/* L'immagine da mandare con i messaggi: il titolo del volantino sul suo colore, con l'insegna e le date. */

const LARGHEZZA = 1200;
const ALTEZZA = 630;
/** La fascia con l'insegna e le date, sotto il titolo. */
const FASCIA = 140;
const MARGINE = 56;

export interface Riquadro {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Misure = { width: number; height: number };

/** Quanto ci sta, intera e al centro; `riempi`: copre tutto lo spazio e quello che avanza resta fuori. */
export function adatta({ width, height }: Misure, spazio: Riquadro, riempi = false): Riquadro {
  const scala = (riempi ? Math.max : Math.min)(spazio.w / width, spazio.h / height);
  const [w, h] = [width * scala, height * scala];
  return { x: spazio.x + (spazio.w - w) / 2, y: spazio.y + (spazio.h - h) / 2, w, h };
}

/** Gli estremi di una sfumatura con l'angolo dei CSS: 0 gradi va verso l'alto, 90 verso destra. */
export function estremi(angolo: number, { width, height }: Misure): { da: [number, number]; a: [number, number] } {
  const radianti = (angolo * Math.PI) / 180;
  const meta = (Math.abs(width * Math.sin(radianti)) + Math.abs(height * Math.cos(radianti))) / 2;
  const [dx, dy] = [Math.sin(radianti) * meta, -Math.cos(radianti) * meta];
  return { da: [width / 2 - dx, height / 2 - dy], a: [width / 2 + dx, height / 2 + dy] };
}

function stendi(contesto: CanvasRenderingContext2D, { angolo, fermate }: Sfumatura) {
  const { da, a } = estremi(angolo, { width: LARGHEZZA, height: ALTEZZA });
  const colori = contesto.createLinearGradient(...da, ...a);
  fermate.forEach(({ a: punto, colore }) => colori.addColorStop(punto, colore));
  contesto.fillStyle = colori;
  contesto.fillRect(0, 0, LARGHEZZA, ALTEZZA);
}

interface DaComporre {
  veste: VestePagina;
  /** Scritto grande quando non c'è né il titolo disegnato né la copertina. */
  nome: string;
  insegna: string;
  /** "dal 29 dicembre al 6 gennaio". */
  periodo: string;
  carattere: string;
}

export async function componiImmagine({ veste: { titolo, copertina, fondo }, nome, insegna, periodo, carattere }: DaComporre): Promise<Blob> {
  const disegno = titolo ?? copertina;
  const [scena, immagine] = await Promise.all([
    fondo.scena && immaginePronta(fondo.scena.src),
    disegno && immaginePronta(disegno.src),
    document.fonts?.load(`700 48px "${carattere}"`),
  ]);
  const { tela, contesto } = telaDi(LARGHEZZA, ALTEZZA);
  const tutto = { x: 0, y: 0, w: LARGHEZZA, h: ALTEZZA };

  contesto.fillStyle = fondo.tinta;
  contesto.fillRect(0, 0, LARGHEZZA, ALTEZZA);
  if (fondo.sfumatura) stendi(contesto, fondo.sfumatura);
  if (scena) {
    const { x, y, w, h } = adatta(scena, tutto, true);
    contesto.drawImage(scena, x, y, w, h);
  }

  // Sopra una scena le scritte non sempre si leggono: la fascia ha la tinta piena, per cui il testo è scelto
  contesto.fillStyle = fondo.tinta;
  contesto.fillRect(0, ALTEZZA - FASCIA, LARGHEZZA, FASCIA);

  contesto.textAlign = "center";
  contesto.fillStyle = fondo.testo;
  const spazio = { x: MARGINE, y: MARGINE, w: LARGHEZZA - 2 * MARGINE, h: ALTEZZA - FASCIA - 2 * MARGINE };
  if (immagine) {
    const { x, y, w, h } = adatta(immagine, spazio);
    contesto.drawImage(immagine, x, y, w, h);
  } else {
    contesto.font = `700 96px "${carattere}", sans-serif`;
    contesto.fillText(nome, LARGHEZZA / 2, spazio.y + spazio.h / 2 + 32, spazio.w);
  }
  contesto.font = `700 48px "${carattere}", sans-serif`;
  contesto.fillText(insegna, LARGHEZZA / 2, ALTEZZA - FASCIA + 60, spazio.w);
  contesto.font = `500 34px "${carattere}", sans-serif`;
  contesto.fillText(periodo, LARGHEZZA / 2, ALTEZZA - FASCIA + 108, spazio.w);
  return pngDi(tela);
}
