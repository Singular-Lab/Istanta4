import { describe, expect, it } from 'vitest';
import { riquadroInPagina } from '../riquadro';

const pagina = { larghezzaPagina: 1000, altezzaPagina: 2000 };

describe('riquadro del box nella pagina', () => {
  it('una x della pagina resta com\'e\'', () => {
    expect(riquadroInPagina({ ...pagina, x: 100, y: 200, w: 300, h: 400 })).toEqual({ x: 0.1, y: 0.1, w: 0.3, h: 0.2 });
  });

  it('una x della doppia pagina si riporta alla pagina destra', () => {
    expect(riquadroInPagina({ ...pagina, x: 1100, y: 200, w: 300, h: 400 })).toEqual({ x: 0.1, y: 0.1, w: 0.3, h: 0.2 });
  });

  it('a cavallo della piega vince la lettura con piu\' superficie nella pagina', () => {
    // Pagina destra, box a filo che parte 10 prima della piega: sulla sinistra resterebbe una striscia di 10
    expect(riquadroInPagina({ ...pagina, x: 990, y: 0, w: 400, h: 200 })).toEqual({ x: 0, y: 0, w: 0.39, h: 0.1 });
    // Pagina sinistra, box che sborda di 10 oltre la piega: resta a sinistra
    expect(riquadroInPagina({ ...pagina, x: 610, y: 0, w: 400, h: 200 })).toEqual({ x: 0.61, y: 0, w: 0.39, h: 0.1 });
  });

  it('un box che sborda si taglia al bordo, su ogni lato', () => {
    expect(riquadroInPagina({ ...pagina, x: -50, y: -100, w: 1100, h: 2300 })).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('nullo o fuori dalla pagina non ha un riquadro', () => {
    expect(riquadroInPagina({ ...pagina, x: 100, y: 200, w: 0, h: 400 })).toBeNull();
    expect(riquadroInPagina({ ...pagina, x: 100, y: 2100, w: 300, h: 400 })).toBeNull();
    expect(riquadroInPagina({ ...pagina, x: 2500, y: 200, w: 300, h: 400 })).toBeNull();
    expect(riquadroInPagina({ x: 0, y: 0, w: 10, h: 10, larghezzaPagina: 0, altezzaPagina: 100 })).toBeNull();
    expect(riquadroInPagina({ ...pagina, x: Number.NaN, y: 0, w: 10, h: 10 })).toBeNull();
  });
});
