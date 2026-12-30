import * as sharp from 'sharp';
import { Etichetta, etichette, Lati, PaginaNonLeggibile, unisci } from './svg';

/*
 * L'immagine di pochi oggetti di una pagina. L'SVG di pdftocairo si filtra, non si ricompone: restano gli
 * oggetti scelti, i gruppi che li contengono e le definizioni che usano, con maschere, trasparenze e
 * sfumature com'erano.
 */

const QUALITA_WEBP = 86;
/** Un estratto più alto di tanto rispetto alla larghezza chiesta si riduce in proporzione. */
const ALTEZZA_MASSIMA = 2;

/** Un blocco delle definizioni: un ritaglio, un'immagine, o il gruppo senza id con tutte le lettere. */
interface Blocco {
  inizio: number;
  fine: number;
}

/**
 * Le definizioni a cui rimanda un'etichetta. Un rimando può puntare solo a un'altra definizione o a
 * un'immagine scritta nell'SVG: il PDF è caricato da un utente e la resa non deve leggere altro.
 */
function rimandi({ attributi }: Etichetta): string[] {
  const nomi: string[] = [];
  attributi.forEach((valore, nome) => {
    if (nome === 'href' || nome.endsWith(':href')) {
      if (valore.startsWith('#')) nomi.push(valore.slice(1));
      else if (!/^data:image\/(png|jpeg);base64,/.test(valore)) throw new PaginaNonLeggibile("L'SVG rimanda a una risorsa esterna");
    } else if (nome !== 'd' && valore.includes('url(')) {
      for (const [, destinazione] of valore.matchAll(/url\(([^)]*)/g)) {
        if (!destinazione.startsWith('#')) throw new PaginaNonLeggibile("L'SVG rimanda a una risorsa esterna");
        nomi.push(destinazione.slice(1));
      }
    }
  });
  return nomi;
}

/** Il disegno con i soli oggetti scelti e i gruppi che ne contengono, più i nomi delle definizioni che usa. */
function filtraDisegno(svg: string, scelti: ReadonlySet<number>): { corpo: string; blocchi: Map<string, Blocco>; usati: string[] } {
  const corpo: string[] = [];
  const usati: string[] = [];
  const gruppi: Array<{ etichetta: Etichetta; scritto: boolean }> = [];
  const blocchi = new Map<string, Blocco>();
  let blocco: Blocco | null = null;
  let profondita = 0;
  let nelleDefinizioni = false;

  const scrivi = (etichetta: Etichetta): void => {
    corpo.push(svg.slice(etichetta.inizio, etichetta.fine));
    usati.push(...rimandi(etichetta));
  };

  for (const etichetta of etichette(svg)) {
    const { nome, chiude, sola, inizio, fine, attributi } = etichetta;
    if (nome === 'defs') {
      nelleDefinizioni = !chiude && !sola;
    } else if (nelleDefinizioni) {
      // Ogni nome, anche in fondo a un gruppo, porta al blocco intero che lo contiene
      if (profondita === 0) blocco = { inizio, fine };
      if (attributi.has('id')) blocchi.set(attributi.get('id'), blocco);
      if (chiude) profondita--;
      else if (!sola) profondita++;
      if (profondita === 0) blocco.fine = fine;
    } else if (nome === 'g') {
      if (chiude) {
        if (gruppi.pop()?.scritto) corpo.push('</g>');
      } else if (!sola) gruppi.push({ etichetta, scritto: false });
    } else if (scelti.has(inizio)) {
      // Un gruppo si scrive solo quando serve: quelli rimasti vuoti non compaiono
      for (const gruppo of gruppi) {
        if (!gruppo.scritto) scrivi(gruppo.etichetta);
        gruppo.scritto = true;
      }
      scrivi(etichetta);
    }
  }
  return { corpo: corpo.join(''), blocchi, usati };
}

/** Solo le definizioni usate, comprese quelle usate da altre definizioni. */
function definizioniUsate(svg: string, blocchi: ReadonlyMap<string, Blocco>, usati: readonly string[]): string {
  const tenuti = new Set<Blocco>();
  const daSeguire = [...usati];
  while (daSeguire.length > 0) {
    const blocco = blocchi.get(daSeguire.pop());
    if (!blocco || tenuti.has(blocco)) continue;
    tenuti.add(blocco);
    for (const etichetta of etichette(svg, blocco.inizio, blocco.fine)) daSeguire.push(...rimandi(etichetta));
  }
  return Array.from(tenuti)
    .sort((a, b) => a.inizio - b.inizio)
    .map(({ inizio, fine }) => svg.slice(inizio, fine))
    .join('');
}

/** Le misure in pixel: larghezza chiesta, meno se l'estratto è troppo alto. */
export function misureEstratto([x0, y0, x1, y1]: Lati, larghezzaChiesta: number): { larghezza: number; altezza: number } {
  const [larghezza, altezza] = [x1 - x0, y1 - y0];
  const scala = Math.min(larghezzaChiesta / larghezza, (larghezzaChiesta * ALTEZZA_MASSIMA) / altezza);
  return { larghezza: Math.max(1, Math.round(larghezza * scala)), altezza: Math.max(1, Math.round(altezza * scala)) };
}

/** L'SVG dei soli oggetti che cominciano in `scelti`, ritagliato su `lati`. */
export function filtraSvg(svg: string, scelti: ReadonlySet<number>, lati: Lati, misure: { larghezza: number; altezza: number }): string {
  const { corpo, blocchi, usati } = filtraDisegno(svg, scelti);
  const [x0, y0, x1, y1] = lati;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
    ` viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" width="${misure.larghezza}" height="${misure.altezza}">` +
    `<defs>${definizioniUsate(svg, blocchi, usati)}</defs>${corpo}</svg>`
  );
}

export const unioneDi = (lati: readonly Lati[]): Lati => lati.reduce(unisci);

/** Il WebP con trasparenza. `unlimited` serve alle immagini oltre i 10 MB scritte nell'SVG. */
export function disegnaEstratto(svg: string, { larghezza, altezza }: { larghezza: number; altezza: number }): Promise<Buffer> {
  return sharp(Buffer.from(svg, 'latin1'), { unlimited: true, limitInputPixels: larghezza * altezza + larghezza + altezza })
    .webp({ quality: QUALITA_WEBP })
    .toBuffer();
}
