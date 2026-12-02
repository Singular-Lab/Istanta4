import { beforeEach, expect, it, vi } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { StatisticheApi } from '../../models/statistiche_api';
import { FUSO_STATISTICHE_API, GIORNI_SERIE_API } from '../../utils/serieGiornaliereApi';
import { StatisticheApiService } from '../StatisticheApiService';

// Serie giornaliera delle statistiche API su PostgreSQL vero: raggruppamento per giorno italiano,
// esiti separati per codice di risposta e confronto con i 7 giorni precedenti.

const ORA = 60 * 60 * 1000;
const GIORNO = 24 * ORA;

const giornoItaliano = (data: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: FUSO_STATISTICHE_API }).format(data);

const richiesta = (quando: Date, codice_risposta: number) => ({
  endpoint: '/api/q/volantini',
  metodo: 'GET',
  codice_risposta,
  tempo_risposta_ms: 12,
  ip_richiedente: '10.0.0.1',
  timestamp_richiesta: quando,
  timestamp_risposta: new Date(quando.getTime() + 12),
});

describeConDatabase('StatisticheApiService.getStatisticheAggregate', () => {
  usaDatabase();
  const servizio = new StatisticheApiService();

  beforeEach(async () => {
    await svuotaTabelle('statistiche_api');
  });

  it('conta le richieste per giorno italiano, separa riuscite ed errori e scarta quelle fuori dai 30 giorni', async () => {
    const adesso = Date.now();
    const recente = new Date(adesso - 5 * 60 * 1000);
    const ieri = new Date(adesso - 26 * ORA);
    const vecchia = new Date(adesso - 40 * GIORNO);
    await StatisticheApi.bulkCreate([
      richiesta(recente, 200),
      richiesta(ieri, 200),
      richiesta(ieri, 500),
      richiesta(ieri, 302),
      richiesta(vecchia, 200),
    ]);

    const { richieste_per_giorno: serie } = await servizio.getStatisticheAggregate();

    expect(serie).toHaveLength(GIORNI_SERIE_API);
    expect(serie.at(-1)?.giorno).toBe(giornoItaliano(new Date()));
    const perGiorno = new Map(serie.map((giorno) => [giorno.giorno, giorno]));
    expect(perGiorno.get(giornoItaliano(recente))).toMatchObject({ richieste_totali: 1, richieste_riuscite: 1, richieste_fallite: 0 });
    expect(perGiorno.get(giornoItaliano(ieri))).toMatchObject({ richieste_totali: 3, richieste_riuscite: 1, richieste_fallite: 1 });
    expect(serie.reduce((somma, giorno) => somma + giorno.richieste_totali, 0)).toBe(4);
  });

  it('indica quante richieste sono arrivate nei 7 giorni precedenti la settimana corrente', async () => {
    const adesso = Date.now();
    await StatisticheApi.bulkCreate([
      richiesta(new Date(adesso - ORA), 200),
      richiesta(new Date(adesso - 10 * GIORNO), 200),
      richiesta(new Date(adesso - 11 * GIORNO), 404),
    ]);

    const statistiche = await servizio.getStatisticheAggregate();

    expect(statistiche.richieste_settimana_precedente).toBe(2);
  });
});
