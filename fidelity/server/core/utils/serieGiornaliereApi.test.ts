import { describe, expect, it } from 'vitest';
import { oggiStatisticheApi, serieGiornalieraApi } from './serieGiornaliereApi';

describe('serieGiornalieraApi', () => {
  it('copre tutti i giorni fino a oggi, dal più vecchio, con zero nei giorni senza richieste', () => {
    const serie = serieGiornalieraApi(
      [
        { giorno: '2026-11-30', totale: '12', riuscite: '11', fallite: '1' },
        { giorno: '2026-12-02', totale: 3, riuscite: 3, fallite: 0 },
      ],
      '2026-12-02',
      4
    );

    expect(serie).toEqual([
      { giorno: '2026-11-29', richieste_totali: 0, richieste_riuscite: 0, richieste_fallite: 0 },
      { giorno: '2026-11-30', richieste_totali: 12, richieste_riuscite: 11, richieste_fallite: 1 },
      { giorno: '2026-12-01', richieste_totali: 0, richieste_riuscite: 0, richieste_fallite: 0 },
      { giorno: '2026-12-02', richieste_totali: 3, richieste_riuscite: 3, richieste_fallite: 0 },
    ]);
  });

  it('scarta i giorni fuori dalla finestra e attraversa il cambio dell\'ora legale', () => {
    const serie = serieGiornalieraApi(
      [
        { giorno: '2026-10-20', totale: 9, riuscite: 9, fallite: 0 },
        { giorno: '2026-10-25', totale: 2, riuscite: 1, fallite: 1 },
      ],
      '2026-10-26',
      3
    );

    expect(serie.map((g) => g.giorno)).toEqual(['2026-10-24', '2026-10-25', '2026-10-26']);
    expect(serie.reduce((somma, g) => somma + g.richieste_totali, 0)).toBe(2);
  });

  it('senza richieste restituisce comunque trenta giorni a zero', () => {
    const serie = serieGiornalieraApi([], '2026-12-02');

    expect(serie).toHaveLength(30);
    expect(serie[0].giorno).toBe('2026-11-03');
    expect(serie.every((g) => g.richieste_totali === 0)).toBe(true);
  });
});

describe('oggiStatisticheApi', () => {
  it('usa il giorno italiano anche quando in UTC è ancora ieri', () => {
    expect(oggiStatisticheApi(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-02');
  });
});
