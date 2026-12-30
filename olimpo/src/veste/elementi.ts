import { paginaRifilataNellImmagine } from '../materiali/pagine-pdf';
import { Disegno, PaginaDisegnata } from './disegni';
import { sagomaDi } from './sagoma';
import { Lati, siVede, taglia } from './svg';
import { ElementiPagina, ElementoPagina, GeometriaPagina } from './tipi';

/** Dove sta la pagina rifilata nell'SVG, che comprende l'abbondanza. Senza proporzione è tutta la pagina. */
export function latiDellaRifilata({ larghezza, altezza }: PaginaDisegnata, proporzione: number | null): Lati {
  if (proporzione === null) return [0, 0, larghezza, altezza];
  const { x, y, w, h } = paginaRifilataNellImmagine(larghezza, altezza, proporzione);
  return [x * larghezza, y * altezza, (x + w) * larghezza, (y + h) * altezza];
}

/** La parte di un disegno dentro la pagina rifilata; null se sta tutto nell'abbondanza. */
export function latiVisibili(disegno: Disegno, rifilata: Lati): Lati | null {
  const lati = taglia(disegno.lati, rifilata);
  // I lati sono già al decimo: un oggetto appena visibile può misurare un decimo in meno del minimo
  return siVede(lati, 0.25) ? lati : null;
}

const quattroDecimali = (valore: number): number => Math.round(valore * 1e4) / 1e4;

const riquadroDi = ([x0, y0, x1, y1]: Lati, [sinistra, alto, destra, basso]: Lati): GeometriaPagina => {
  const [larghezza, altezza] = [destra - sinistra, basso - alto];
  return {
    x: quattroDecimali((x0 - sinistra) / larghezza),
    y: quattroDecimali((y0 - alto) / altezza),
    w: quattroDecimali((x1 - x0) / larghezza),
    h: quattroDecimali((y1 - y0) / altezza),
  };
};

// ─── Il contratto ───────────────────────────────────────────────────

const siToccano = (a: Lati, b: Lati): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** `cifre`: dove stanno, nella pagina con l'abbondanza, le parole che contengono una cifra. */
export function elementiDellaPagina(pagina: PaginaDisegnata, rifilata: Lati, cifre: readonly Lati[]): ElementiPagina {
  const [larghezza, altezza] = [rifilata[2] - rifilata[0], rifilata[3] - rifilata[1]];
  const elementi = pagina.disegni.flatMap((disegno, n): ElementoPagina[] => {
    const lati = latiVisibili(disegno, rifilata);
    if (!lati) return [];
    const { tipo, colore, sfumatura, opacita, sagoma, segmenti } = disegno;
    return [
      {
        n,
        tipo,
        riquadro: riquadroDi(lati, rifilata),
        colore,
        sfumatura,
        opacita,
        ...sagomaDi(disegno),
        ritagliato: sagoma !== null,
        lettere: tipo === 'testo' ? segmenti.length : 0,
        cifre: tipo === 'testo' && cifre.some((parola) => siToccano(parola, disegno.lati)),
      },
    ];
  });
  return { proporzione: larghezza / altezza, larghezza, altezza, elementi };
}

/** Le parole con almeno una cifra nell'uscita di `pdftotext -bbox`. */
export function paroleConCifre(html: string): Lati[] {
  const parole = html.matchAll(/xMin="(-?[\d.]+)" yMin="(-?[\d.]+)" xMax="(-?[\d.]+)" yMax="(-?[\d.]+)">([^<]*)</g);
  return Array.from(parole)
    .filter(([, , , , , testo]) => /\d/.test(testo))
    .map(([, ...misure]) => misure.slice(0, 4).map(Number) as unknown as Lati);
}
