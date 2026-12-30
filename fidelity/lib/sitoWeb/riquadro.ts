import type { RiquadroInPagina } from './tipi';

const limita = (valore: number): number => Math.min(1, Math.max(0, valore));

const arrotonda = (valore: number): number => Math.round(valore * 10_000) / 10_000;

/**
 * Il box nella sua pagina, da 0 a 1 e tagliato al bordo. Istanta scrive le pagine destre sulla doppia pagina,
 * cioè con x che parte da w_page, e lo storico sulla pagina: un box a filo del bordo può avere una x di
 * poco sotto w_page. Fra le due letture vince quindi quella che lascia più box dentro la pagina.
 */
export const riquadroInPagina: RiquadroInPagina = ({ x, y, w, h, larghezzaPagina, altezzaPagina }) => {
  if (![x, y, w, h, larghezzaPagina, altezzaPagina].every(Number.isFinite)) return null;
  if (w <= 0 || h <= 0 || larghezzaPagina <= 0 || altezzaPagina <= 0) return null;

  const [sinistra, destra] = [x, x - larghezzaPagina].map(inizio => ({
    da: limita(inizio / larghezzaPagina),
    a: limita((inizio + w) / larghezzaPagina),
  }));
  const { da, a } = destra.a - destra.da > sinistra.a - sinistra.da ? destra : sinistra;
  const alto = limita(y / altezzaPagina);
  const basso = limita((y + h) / altezzaPagina);

  const riquadro = { x: arrotonda(da), y: arrotonda(alto), w: arrotonda(a - da), h: arrotonda(basso - alto) };
  return riquadro.w > 0 && riquadro.h > 0 ? riquadro : null;
};
