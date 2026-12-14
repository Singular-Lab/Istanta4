import { describe, expect, it } from 'vitest';
import { pasqua, ricorrenzeDellAnno, ricorrenzeDelPeriodo } from '../ricorrenze';

// Spec calendario-volantini, "Ricorrenze commerciali sulla linea del tempo".

describe('ricorrenze commerciali', () => {
  it('calcola la Pasqua di ogni anno', () => {
    expect(pasqua(2025)).toBe('2025-04-20');
    expect(pasqua(2026)).toBe('2026-04-05');
    expect(pasqua(2027)).toBe('2027-03-28');
    expect(pasqua(2028)).toBe('2028-04-16');
  });

  it('mette le feste mobili nei giorni giusti dell\'anno', () => {
    const giorno = (nome: string) => ricorrenzeDellAnno(2027).find(r => r.nome === nome)?.giorno;
    expect(giorno('Pasquetta')).toBe('2027-03-29');
    expect(giorno('Carnevale')).toBe('2027-02-09');
    expect(giorno('Festa della mamma')).toBe('2027-05-09');
    expect(giorno('Black Friday')).toBe('2027-11-26');
    expect(ricorrenzeDellAnno(2026).find(r => r.nome === 'Black Friday')?.giorno).toBe('2026-11-27');
    expect(ricorrenzeDellAnno(2027)).toHaveLength(20);
  });

  it('elenca in ordine solo le ricorrenze del periodo, anche a cavallo d\'anno', () => {
    expect(ricorrenzeDelPeriodo({ dal: '2027-03-01', al: '2027-04-30' }).map(r => r.nome)).toEqual([
      'Festa della donna',
      'Festa del papà',
      'Pasqua',
      'Pasquetta',
      'Festa della Liberazione',
    ]);
    expect(ricorrenzeDelPeriodo({ dal: '2027-12-24', al: '2028-01-07' }).map(r => r.giorno)).toEqual([
      '2027-12-25',
      '2027-12-26',
      '2027-12-31',
      '2028-01-01',
      '2028-01-06',
    ]);
  });
});
