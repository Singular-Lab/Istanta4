import { describe, expect, it } from 'vitest';
import { CONFRONTO_OFFERTE, rispettaRegola, testoPrezzo, validitaOfferta } from '../offerte';
import type { MeccanicaRegola, OrdineOfferte, RegolaOfferte } from '../regia/tipi';
import type { OffertaPubblica } from '../tipi';
import { offertaFinta } from './offerteFinte';

const LIBERA: RegolaOfferte = { reparto: null, meccanica: null, scontoMinimo: null, prezzoMassimo: null };

const OFFERTE = [
  offertaFinta('a', { reparto: 'Frutta', prezzo: 3, sconto: 20, conCarta: true }),
  offertaFinta('b', { reparto: 'Frutta', prezzo: 1, sconto: 50, sottocosto: true }),
  offertaFinta('c', { reparto: 'Pane', prezzo: null, prezzoIncerto: true, etichettaMeccanica: '2x1' }),
  offertaFinta('d', { reparto: 'Pane', prezzo: 2, punti: '10 bollini' }),
];

const id = (offerte: readonly OffertaPubblica[]): string[] => offerte.map(offerta => offerta.id);

describe('validità di un\'offerta', () => {
  it('gli estremi sono compresi, e senza date proprie vale sempre', () => {
    const date = { dal: '2027-01-12', al: '2027-01-18' };
    expect(['2027-01-11', '2027-01-12', '2027-01-18', '2027-01-19'].map(giorno => validitaOfferta(date, giorno)))
      .toEqual(['futura', 'valida', 'valida', 'terminata']);
    expect(validitaOfferta({ dal: null, al: null }, '2027-01-15')).toBe('valida');
    expect(validitaOfferta({ dal: null, al: '2027-01-14' }, '2027-01-15')).toBe('terminata');
    expect(validitaOfferta({ dal: '2027-01-16', al: null }, '2027-01-15')).toBe('futura');
  });
});

describe('regola delle offerte', () => {
  const scelte = (regola: Partial<RegolaOfferte>): string[] => id(OFFERTE.filter(offerta => rispettaRegola(offerta, { ...LIBERA, ...regola })));

  it('le condizioni valgono insieme', () => {
    expect(scelte({})).toEqual(['a', 'b', 'c', 'd']);
    expect(scelte({ reparto: 'Frutta' })).toEqual(['a', 'b']);
    expect(scelte({ reparto: 'Frutta', prezzoMassimo: 1 })).toEqual(['b']);
    expect(scelte({ reparto: 'Pesce' })).toEqual([]);
  });

  it('chi non scrive il valore non rispetta la regola', () => {
    expect(scelte({ scontoMinimo: 20 })).toEqual(['a', 'b']);
    expect(scelte({ prezzoMassimo: 2 })).toEqual(['b', 'd']);
  });

  it.each<[MeccanicaRegola, string]>([['carta', 'a'], ['sottocosto', 'b'], ['multipla', 'c'], ['punti', 'd']])('meccanica %s', (meccanica, trovata) => {
    expect(scelte({ meccanica })).toEqual([trovata]);
  });
});

describe('ordine delle offerte', () => {
  it.each<[OrdineOfferte, string[]]>([
    ['volantino', ['a', 'b', 'c', 'd']], ['sconto', ['b', 'a', 'c', 'd']], ['prezzo', ['b', 'd', 'a', 'c']],
  ])('%s: chi non ha il valore va in fondo', (ordine, attese) => {
    expect(id([...OFFERTE].sort(CONFRONTO_OFFERTE[ordine]))).toEqual(attese);
  });
});

describe('testo di un prezzo', () => {
  it('l\'unità sta sempre accanto all\'importo', () => {
    expect(testoPrezzo(0.9, 'pezzo')).toBe('0,90 € al pezzo');
    expect(testoPrezzo(12.5, 'kg')).toBe('12,50 € al kg');
    expect(testoPrezzo(1, 'etto')).toBe("1,00 € all'etto");
    expect(testoPrezzo(1299, 'pezzo')).toBe('1.299,00 € al pezzo');
  });
});
