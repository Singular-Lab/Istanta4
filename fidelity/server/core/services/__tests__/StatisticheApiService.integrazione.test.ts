import { beforeEach, expect, it, vi } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { creaGdo } from '../../../__tests__/integrazione/dati';
import { StatisticheApi } from '../../models/statistiche_api';
import { FUSO_STATISTICHE_API, GIORNI_SERIE_API } from '../../utils/serieGiornaliereApi';
import { StatisticheApiService } from '../StatisticheApiService';

// Statistiche API su PostgreSQL vero: raggruppamento per giorno italiano, esiti separati per codice
// di risposta, confronto con i 7 giorni precedenti, solo le chiamate ai dati della GDO (/api/v1/q/<dato>)
// con il nome della GDO della chiave.

const ORA = 60 * 60 * 1000;
const GIORNO = 24 * ORA;

const giornoItaliano = (data: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: FUSO_STATISTICHE_API }).format(data);

const richiesta = (quando: Date, codice_risposta: number, endpoint = '/api/v1/q/storia_referenza', ruolo_utente?: string) => ({
  endpoint,
  ruolo_utente,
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

  it('non conta ne mostra le chiamate alle API esterne del plugin', async () => {
    const adesso = Date.now();
    const recente = new Date(adesso - ORA);
    await StatisticheApi.bulkCreate([
      richiesta(recente, 200),
      richiesta(new Date(adesso - 2 * ORA), 500, '/api/v1/q/sintesi_volantino'),
      richiesta(new Date(adesso - 3 * ORA), 200, '/api/external/files', 'DEVELOPER_PLUGIN'),
      richiesta(new Date(adesso - 4 * ORA), 500, '/api/external/refs', 'Sconosciuto'),
      richiesta(new Date(adesso - 10 * GIORNO), 200, '/api/external/files'),
    ]);

    const statistiche = await servizio.getStatisticheAggregate();

    expect(statistiche).toMatchObject({ totale_richieste: 2, richieste_riuscite: 1, richieste_fallite: 1, richieste_settimana_precedente: 0 });
    expect(statistiche.statistiche_temporali.ultimo_mese.richieste_totali).toBe(2);
    expect(statistiche.richieste_per_giorno.reduce((somma, giorno) => somma + giorno.richieste_totali, 0)).toBe(2);
    expect(statistiche.endpoint_piu_utilizzati.map(voce => voce.dato).sort()).toEqual(['sintesi_volantino', 'storia_referenza']);
    expect(statistiche.attivita_recente.map(voce => voce.endpoint)).toEqual(['/api/v1/q/storia_referenza', '/api/v1/q/sintesi_volantino']);
    expect(statistiche.statistiche_per_endpoint.every(voce => voce.endpoint.startsWith('/api/v1/q/'))).toBe(true);
    expect(statistiche.statistiche_per_ruolo.map(voce => voce.ruolo)).not.toContain('DEVELOPER_PLUGIN');

    const dettagli = await servizio.getStatisticheConFiltri({});
    expect(dettagli.paginazione.totale_elementi).toBe(2);
    expect(dettagli.dati.map(voce => voce.dato).sort()).toEqual(['sintesi_volantino', 'storia_referenza']);
    const cercaEsterne = await servizio.getStatisticheConFiltri({ endpoint: 'external' });
    expect(cercaEsterne.dati).toEqual([]);
  });

  it('indica il nome della GDO della chiave, o nessuna GDO se la chiave non e\' stata riconosciuta', async () => {
    const idGdo = await creaGdo('Conad Centro Nord');
    const adesso = Date.now();
    await StatisticheApi.bulkCreate([
      richiesta(new Date(adesso - ORA), 200, '/api/v1/q/storia_referenza', `gdo:${idGdo}`),
      richiesta(new Date(adesso - 2 * ORA), 401, '/api/v1/q/storia_referenza', 'gdo:sconosciuta'),
    ]);

    const statistiche = await servizio.getStatisticheAggregate();

    expect(statistiche.attivita_recente.map(voce => ({ dato: voce.dato, gdo: voce.gdo }))).toEqual([
      { dato: 'storia_referenza', gdo: 'Conad Centro Nord' },
      { dato: 'storia_referenza', gdo: null },
    ]);
    expect(statistiche.statistiche_per_ruolo.find(voce => voce.ruolo === `gdo:${idGdo}`)?.gdo).toBe('Conad Centro Nord');
    const dettagli = await servizio.getStatisticheConFiltri({ ruolo_utente: `gdo:${idGdo}` });
    expect(dettagli.dati.map(voce => voce.gdo)).toEqual(['Conad Centro Nord']);
  });
});
