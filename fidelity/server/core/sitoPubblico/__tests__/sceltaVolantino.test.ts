import { describe, expect, it } from 'vitest';
import type { CandidatoVolantino } from '../../interfaces/ISitoWebService';
import { scegliVolantino } from '../sceltaVolantino';

const OGGI = '2027-01-10';
const candidato = (idKit: string, altro: Partial<CandidatoVolantino> = {}): CandidatoVolantino =>
  ({ idKit, dal: '2027-01-05', al: '2027-01-18', visibileDal: '2027-01-05', offerte: 10, inEvidenza: false, ...altro });

describe('scegliVolantino', () => {
  it('fra quelli in corso vince quello in evidenza, poi chi ha piu\' offerte, poi il piu\' recente, poi l\'id', () => {
    const evidenza = candidato('d', { inEvidenza: true, offerte: 1 });
    const offerte = candidato('c', { offerte: 11 });
    const recente = candidato('b', { dal: '2027-01-07' });
    const [primo, secondo] = [candidato('a'), candidato('e')];

    const scelta = scegliVolantino([secondo, primo, recente, offerte, evidenza], OGGI);

    expect(scelta).toEqual({ principale: 'd', altri: ['c', 'b', 'a', 'e'], prossimoDal: null });
  });

  it('l\'evidenza vale solo per un volantino in corso: uno in anticipo o finito non passa davanti', () => {
    const inCorso = candidato('a', { offerte: 1 });
    const inAnticipo = candidato('b', { dal: '2027-01-19', al: '2027-01-30', visibileDal: '2027-01-09', inEvidenza: true });
    const finito = candidato('c', { dal: '2026-12-20', al: '2027-01-09', visibileDal: '2026-12-20', inEvidenza: true });

    expect(scegliVolantino([finito, inAnticipo, inCorso], OGGI)).toEqual({ principale: 'a', altri: ['b'], prossimoDal: null });
  });

  it('il primo e l\'ultimo giorno sono compresi', () => {
    const giorno = [candidato('a')];
    expect(scegliVolantino(giorno, '2027-01-04')).toMatchObject({ principale: null, prossimoDal: '2027-01-05' });
    expect(scegliVolantino(giorno, '2027-01-05').principale).toBe('a');
    expect(scegliVolantino(giorno, '2027-01-18').principale).toBe('a');
    expect(scegliVolantino(giorno, '2027-01-19')).toEqual({ principale: null, altri: [], prossimoDal: null });
  });

  it('senza volantini in corso si apre il primo che si vede in anticipo', () => {
    const lontano = candidato('a', { dal: '2027-01-25', al: '2027-02-05', visibileDal: '2027-01-08', offerte: 90 });
    const vicino = candidato('b', { dal: '2027-01-19', al: '2027-01-30', visibileDal: '2027-01-10' });

    expect(scegliVolantino([lontano, vicino], OGGI)).toEqual({ principale: 'b', altri: ['a'], prossimoDal: null });
  });

  it('se nessuno si vede dice il primo giorno del prossimo', () => {
    const futuri = [
      candidato('a', { dal: '2027-02-01', al: '2027-02-10', visibileDal: '2027-01-28' }),
      candidato('b', { dal: '2027-01-19', al: '2027-01-30', visibileDal: '2027-01-15' }),
    ];
    expect(scegliVolantino(futuri, OGGI)).toEqual({ principale: null, altri: [], prossimoDal: '2027-01-19' });
    expect(scegliVolantino([], OGGI)).toEqual({ principale: null, altri: [], prossimoDal: null });
  });
});
