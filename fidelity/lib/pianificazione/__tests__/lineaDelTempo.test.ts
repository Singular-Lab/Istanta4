import { describe, expect, it } from 'vitest';
import {
  giornoDellaSettimana,
  giornoDiRoma,
  mesiDelPeriodo,
  periodoBreve,
  primoDelMese,
  settimanaIso,
  settimaneDelPeriodo,
  ultimoDelMese,
} from '../lineaDelTempo';

// Spec calendario-volantini, "Periodo, riepilogo e filtri": le settimane ISO e i mesi sull'asse.

describe('giorni', () => {
  it('conta i giorni della settimana dal lunedi\' e i mesi anche a cavallo d\'anno', () => {
    expect(giornoDellaSettimana('2027-03-17')).toBe(3);
    expect(giornoDellaSettimana('2027-03-21')).toBe(7);
    expect(primoDelMese(2027, -1)).toBe('2026-12-01');
    expect(ultimoDelMese(2027, 1)).toBe('2027-02-28');
    expect(ultimoDelMese(2027, 12)).toBe('2028-01-31');
  });

  it('legge il giorno di Roma di un istante, anche vicino alla mezzanotte', () => {
    expect(giornoDiRoma('2027-03-08T00:00:00.000Z')).toBe('2027-03-08');
    expect(giornoDiRoma('2027-03-07T23:30:00.000Z')).toBe('2027-03-08');
    expect(giornoDiRoma('2027-07-14T22:00:00.000Z')).toBe('2027-07-15');
    expect(giornoDiRoma(new Date('2027-07-14T21:59:00.000Z'))).toBe('2027-07-14');
  });
});

describe('asse del tempo', () => {
  it('numera le settimane come ISO 8601, anche la 53 e il cambio d\'anno', () => {
    expect(settimanaIso('2027-03-15')).toEqual({ anno: 2027, numero: 11 });
    expect(settimanaIso('2027-03-21')).toEqual({ anno: 2027, numero: 11 });
    expect(settimanaIso('2026-12-31')).toEqual({ anno: 2026, numero: 53 });
    expect(settimanaIso('2027-01-01')).toEqual({ anno: 2026, numero: 53 });
    expect(settimanaIso('2027-01-04')).toEqual({ anno: 2027, numero: 1 });
    expect(settimanaIso('2027-12-31')).toEqual({ anno: 2027, numero: 52 });
  });

  it('elenca settimane e mesi del periodo, tagliati sui suoi estremi', () => {
    expect(settimaneDelPeriodo({ dal: '2027-03-03', al: '2027-03-14' }).map(s => [s.breve, s.dal, s.al, s.etichetta])).toEqual([
      ['S9', '2027-03-03', '2027-03-07', 'S9 3-7 mar'],
      ['S10', '2027-03-08', '2027-03-14', 'S10 8-14 mar'],
    ]);
    expect(settimaneDelPeriodo({ dal: '2027-03-29', al: '2027-04-04' })[0].etichetta).toBe('S13 29 mar - 4 apr');
    expect(mesiDelPeriodo({ dal: '2027-02-15', al: '2027-04-10' }).map(m => [m.etichetta, m.dal, m.al])).toEqual([
      ['febbraio 2027', '2027-02-15', '2027-02-28'],
      ['marzo 2027', '2027-03-01', '2027-03-31'],
      ['aprile 2027', '2027-04-01', '2027-04-10'],
    ]);
    expect(mesiDelPeriodo({ dal: '2027-12-01', al: '2028-01-31' }).map(m => m.etichetta)).toEqual(['dicembre 2027', 'gennaio 2028']);
  });

  it('scrive i periodi senza ripetere l\'anno quando e\' lo stesso', () => {
    expect(periodoBreve('2027-03-01', '2027-03-14')).toBe('1 mar - 14 mar 2027');
    expect(periodoBreve('2026-12-28', '2027-01-03')).toBe('28 dic 2026 - 3 gen 2027');
    expect(periodoBreve('2027-03-01', '2027-03-01')).toBe('1 mar 2027');
  });
});
