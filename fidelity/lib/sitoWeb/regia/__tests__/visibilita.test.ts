import { describe, expect, it } from 'vitest';
import { ritoccataFinta } from '../../__tests__/offerteFinte';
import type { ContestoVisita, Visibilita } from '../tipi';
import { isRiservato, isVisibile } from '../visibilita';
import { ALTRO, AREA, CANALE, CONTESTO, NEGOZIO, OGGI, REGOLA_LIBERA, visibile } from './finti';

const siVede = (campi: Partial<Visibilita>, contesto: Partial<ContestoVisita> = {}): boolean => isVisibile(visibile(campi), { ...CONTESTO, ...contesto }, []);
/** I giorni in cui si vede. */
const giorniBuoni = (campi: Partial<Visibilita>, giorni: string[]): string[] => giorni.filter(oggi => siVede(campi, { oggi }));

describe('chi vede un contenuto', () => {
  it('senza condizioni lo vedono tutti', () => {
    expect(siVede({})).toBe(true);
  });

  it('dal/al: estremi compresi, sul giorno di oggi e non su quello del volantino', () => {
    const giorni = ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15'];
    expect(giorniBuoni({ dal: '2027-01-13', al: '2027-01-14' }, giorni)).toEqual(['2027-01-13', '2027-01-14']);
    expect(giorniBuoni({ dal: '2027-01-14' }, giorni)).toEqual(['2027-01-14', '2027-01-15']);
    expect(giorniBuoni({ al: '2027-01-12' }, giorni)).toEqual(['2027-01-12']);
    expect(siVede({ al: OGGI }, { giorno: '2027-01-20' })).toBe(true);
  });

  it('insegne e aree', () => {
    expect(siVede({ insegne: [CANALE], aree: [ALTRO, AREA] })).toBe(true);
    expect(siVede({ insegne: [ALTRO] })).toBe(false);
    expect(siVede({ insegne: [CANALE], aree: [ALTRO] })).toBe(false);
  });

  it('chi non ha scelto un punto vendita non vede ciò che è riservato ad alcuni', () => {
    const riservato = { puntiVendita: [NEGOZIO] };
    expect(siVede(riservato, { idPuntoVendita: NEGOZIO })).toBe(true);
    expect(siVede(riservato, { idPuntoVendita: ALTRO })).toBe(false);
    expect(siVede(riservato)).toBe(false);
    expect([isRiservato(visibile(riservato)), isRiservato(visibile({ aree: [AREA] }))]).toEqual([true, false]);
  });

  it('solo se quel giorno c\'è un\'offerta così', () => {
    const seOfferte = visibile({ seOfferte: { ...REGOLA_LIBERA, reparto: 'Pescheria' } });
    const pesce = ritoccataFinta('a', { reparto: 'Pescheria', dal: '2027-01-14' });
    expect(isVisibile(seOfferte, CONTESTO, [ritoccataFinta('b', { reparto: 'Pane' })])).toBe(false);
    expect(isVisibile(seOfferte, CONTESTO, [pesce])).toBe(false);
    expect(isVisibile(seOfferte, { ...CONTESTO, giorno: '2027-01-14' }, [pesce])).toBe(true);
  });
});

describe('ricorrenze', () => {
  it('settimana: 1 è lunedì, 7 domenica', () => {
    const settimana = ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17'];
    expect(giorniBuoni({ ricorrenza: { tipo: 'settimana', giorni: [1, 3, 7] } }, settimana)).toEqual(['2027-01-11', '2027-01-13', '2027-01-17']);
  });

  it('mese: il 31 in un mese di 30 giorni non c\'è', () => {
    const ricorrenza = { tipo: 'mese', giorni: [5, 31] } as const;
    expect(giorniBuoni({ ricorrenza: { ...ricorrenza, giorni: [5, 31] } }, ['2027-01-05', '2027-01-15', '2027-01-31', '2027-04-30', '2027-05-01']))
      .toEqual(['2027-01-05', '2027-01-31']);
  });

  it('anno: dentro l\'anno, a cavallo del 31 dicembre e un giorno solo', () => {
    const anno = (dal: string, al: string) => ({ ricorrenza: { tipo: 'anno', dal, al } as const });
    expect(giorniBuoni(anno('06-01', '08-31'), ['2027-05-31', '2027-06-01', '2028-08-31', '2027-09-01'])).toEqual(['2027-06-01', '2028-08-31']);
    expect(giorniBuoni(anno('12-08', '01-06'), ['2026-12-07', '2026-12-08', '2026-12-31', '2027-01-01', '2027-01-06', '2027-01-07']))
      .toEqual(['2026-12-08', '2026-12-31', '2027-01-01', '2027-01-06']);
    expect(giorniBuoni(anno('02-29', '02-29'), ['2027-02-28', '2027-03-01', '2028-02-29'])).toEqual(['2028-02-29']);
  });

  it('vale insieme alle date', () => {
    expect(siVede({ dal: '2027-01-14', ricorrenza: { tipo: 'settimana', giorni: [3] } })).toBe(false);
  });
});
