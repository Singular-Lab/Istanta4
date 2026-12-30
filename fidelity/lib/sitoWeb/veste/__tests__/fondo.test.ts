import { describe, expect, it } from 'vitest';
import { QUASI_NERO } from '../contrasto';
import { leggiFondo } from '../fondo';
import { graficaDiElementi } from '../titolo';
import type { Sfumatura } from '../tipi';
import { disegno, foto, pagina, scritta, type Lati } from './finti';

const INTERA: Lati = [0, 0, 500, 700];

/** Il fondo di una copertina con un titolo di cinque lettere disegnato dopo questi strati. */
const fondo = (strati: ReturnType<typeof scritta>, colore = '#ffffff') => {
  const copertina = pagina([...strati, ...scritta('FESTA', [130, 200, 40, 60], colore)]);
  return leggiFondo(copertina, { box: [], titolo: graficaDiElementi(copertina, [0, 1, 2, 3, 4].map(i => strati.length + i)) });
};

describe('fondo della copertina', () => {
  it('è il colore disegnato per ultimo dietro il titolo', () => {
    expect(fondo([disegno(INTERA, { colore: '#ffee00' }), disegno([0, 100, 500, 500], { colore: '#0055aa' }), disegno([0, 500, 500, 200], { colore: '#ff8800' })]))
      .toEqual({ tinta: '#0055aa', sfumatura: null, scena: null });
  });

  it('di una sfumatura tiene poche fermate, con la prima e l\'ultima; la tinta è la più intensa', () => {
    const grigio = (i: number): string => `#${(255 - i).toString(16).repeat(3)}`;
    const sfumatura: Sfumatura = { angolo: 180, fermate: Array.from({ length: 200 }, (_, i) => ({ a: i / 199, colore: grigio(i) })) };
    const letto = fondo([disegno(INTERA, { colore: null, sfumatura })]);
    expect(letto.tinta).toBe(grigio(199));
    expect(letto.sfumatura?.angolo).toBe(180);
    expect(letto.sfumatura?.fermate).toHaveLength(6);
    expect(letto.sfumatura?.fermate[0]).toEqual(sfumatura.fermate[0]);
    expect(letto.sfumatura?.fermate[5]).toEqual(sfumatura.fermate[199]);
  });

  it('una sfumatura corta resta com\'è', () => {
    const sfumatura: Sfumatura = { angolo: 90, fermate: [{ a: 0, colore: '#ffffff' }, { a: 1, colore: '#aa0033' }] };
    expect(fondo([disegno(INTERA, { colore: null, sfumatura })])).toEqual({ tinta: '#aa0033', sfumatura, scena: null });
  });

  it('una foto grande è la scena, con il suo colore', () => {
    expect(fondo([disegno(INTERA), foto([5, 5, 490, 600], '#aa2233')])).toEqual({ tinta: '#aa2233', sfumatura: null, scena: 1 });
  });

  it('l\'ombra dei prodotti a tutta pagina e un bollino dietro il titolo non sono il fondo', () => {
    const strati = [disegno(INTERA, { colore: '#0055aa' }), foto(INTERA), disegno([120, 190, 240, 80], { colore: '#ffee00' })];
    expect(fondo(strati)).toEqual({ tinta: '#0055aa', sfumatura: null, scena: null });
  });

  it('una cornice, l\'ombra di una maschera e un velo trasparente non sono il fondo', () => {
    const strati = [
      disegno(INTERA, { colore: '#0055aa' }), disegno(INTERA, { colore: '#aa0033', tratti: 8 }), disegno(INTERA, { colore: '#000000', tratti: 0 }),
      disegno(INTERA, { colore: '#ffee00', opacita: 0.3 }),
    ];
    expect(fondo(strati).tinta).toBe('#0055aa');
  });

  it('uno strato del colore del titolo non è quello che gli sta dietro', () => {
    expect(fondo([disegno(INTERA, { colore: '#0055aa' }), disegno(INTERA)]).tinta).toBe('#0055aa');
    expect(fondo([disegno(INTERA, { colore: '#0055aa' }), disegno(INTERA)], '#cc0022').tinta).toBe('#ffffff');
  });

  it('se non si sa, è un neutro su cui il titolo si vede', () => {
    expect(fondo([], '#ffffff').tinta).toBe(QUASI_NERO);
    expect(fondo([], '#cc0022').tinta).toBe('#ffffff');
  });

  it('senza titolo guarda in mezzo alla copertina, e una pagina vuota è bianca', () => {
    const copertina = pagina([disegno(INTERA, { colore: '#ffee00' }), disegno([0, 100, 500, 500], { colore: '#0055aa' })]);
    expect(leggiFondo(copertina, { box: [], titolo: null }).tinta).toBe('#0055aa');
    expect(leggiFondo(pagina([]), { box: [], titolo: null })).toEqual({ tinta: '#ffffff', sfumatura: null, scena: null });
  });
});
