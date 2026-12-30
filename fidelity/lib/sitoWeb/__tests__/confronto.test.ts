import { describe, expect, it } from 'vitest';
import { confrontaContenuti } from '../confronto';
import type { ContenutoEdizione } from '../tipi';
import { contenutoFinto, offertaFinta } from './offerteFinte';

/** Come torna da una colonna jsonb: stessi valori, campi in un altro ordine. */
const daJsonb = (valore: unknown): unknown => {
  if (Array.isArray(valore)) return valore.map(daJsonb);
  if (valore === null || typeof valore !== 'object') return valore;
  return Object.fromEntries(Object.entries(valore).reverse().map(([campo, interno]) => [campo, daJsonb(interno)]));
};

describe('confronto fra due contenuti', () => {
  it('dati uguali: niente da mostrare, anche se il primo viene dal database', () => {
    const contenuto = contenutoFinto([offertaFinta('a'), offertaFinta('b')]);
    expect(confrontaContenuti(daJsonb(contenuto) as ContenutoEdizione, contenuto)).toEqual({
      paginePrima: 2, pagineDopo: 2, pdfCambiato: false, aggiunte: [], tolte: [], cambiate: [],
    });
  });

  it('alla prima edizione tutte le offerte sono aggiunte', () => {
    const contenuto = contenutoFinto([offertaFinta('a'), offertaFinta('b')]);
    expect(confrontaContenuti(null, contenuto)).toEqual({
      paginePrima: null, pagineDopo: 2, pdfCambiato: false, aggiunte: contenuto.offerte, tolte: [], cambiate: [],
    });
  });

  it('separa aggiunte, tolte e cambiate, e dice quali campi cambiano', () => {
    const prima = contenutoFinto([offertaFinta('resta'), offertaFinta('cambia', { condizioni: ['Max 3 pezzi'] }), offertaFinta('va-via')]);
    const dopo = contenutoFinto(
      [offertaFinta('nuova'), offertaFinta('cambia', { prezzo: 1.5, condizioni: ['Max 4 pezzi'] }), offertaFinta('resta')],
      { improntaPdf: 'fedcba9876543210', proporzioni: [0.7] },
    );
    const { aggiunte, tolte, cambiate, ...resto } = confrontaContenuti(prima, dopo);
    expect(resto).toEqual({ paginePrima: 2, pagineDopo: 1, pdfCambiato: true });
    expect(aggiunte.map(({ id }) => id)).toEqual(['nuova']);
    expect(tolte.map(({ id }) => id)).toEqual(['va-via']);
    expect(cambiate).toEqual([{ prima: prima.offerte[1], dopo: dopo.offerte[1], campi: ['condizioni', 'prezzo'] }]);
  });

  it('un box spostato o stampato in piu\' pagine e\' un cambiamento', () => {
    const riquadro = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
    const prima = contenutoFinto([offertaFinta('a', { posizioni: [{ pagina: 1, riquadro }] })]);
    const spostata = contenutoFinto([offertaFinta('a', { posizioni: [{ pagina: 1, riquadro: { ...riquadro, x: 0.5 } }] })]);
    const ripetuta = contenutoFinto([offertaFinta('a', { posizioni: [{ pagina: 1, riquadro }, { pagina: 2, riquadro: null }] })]);
    expect(confrontaContenuti(prima, spostata).cambiate[0].campi).toEqual(['posizioni']);
    expect(confrontaContenuti(prima, ripetuta).cambiate[0].campi).toEqual(['posizioni']);
  });
});
