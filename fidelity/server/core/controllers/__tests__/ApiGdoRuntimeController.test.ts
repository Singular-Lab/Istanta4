import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../../src/shared/cache/redis.client', () => ({ getRedisClient: () => null }));

import { DATI_API_CONADCNO } from '../../agenzia_lib/conadcno/dati-api';
import { catalogoDi } from '../../utils/catalogoDatiApi';
import { ErroreApi } from '../../utils/erroriApi';
import { leggiRichiesta, validaRichiesta } from '../../utils/richiestaDatiApi';
import { ApiGdoRuntimeController, ApiGdoSchemaController } from '../ApiGdoController';

// Le chiamate ai dati con la chiave (GET/POST /api/v1/q/<dato>): riconoscimento, IP e dati ammessi, errori
// stabili, identificativo e versione, ETag, chiave di prova, statistiche.

const chiave = (parziale: Record<string, unknown> = {}) => ({
  idChiave: `k-${Math.random()}`, idGdo: 'gdo-1', prefisso: 'fid_abcd1234', datiAmmessi: [] as string[], ipAmmessi: [] as string[], limiteMinuto: null, prova: false, ...parziale,
});
const esito = { pagina: 1, righe_per_pagina: 100, totale: 1, totale_pagine: 1, dati: [{ id: 'k1' }], prossimo_cursore: null, aggiornato_il: '2026-11-30T10:00:00.000Z' };

const servizio = {
  autenticaChiave: vi.fn(),
  eseguiDato: vi.fn(),
  datiDelCatalogo: vi.fn(() => catalogoDi(DATI_API_CONADCNO)),
  paginaDimostrativa: vi.fn((_codice: string, _risposta: unknown) => '<!DOCTYPE html><html><body><h1>Storia</h1></body></html>'),
};
const registraStatistica = vi.fn(async () => undefined);

const app = () => {
  const a = express();
  a.use(express.json());
  new ApiGdoRuntimeController(servizio as never, { registraStatistica } as never).registerRoutes(a);
  new ApiGdoSchemaController(servizio as never).registerRoutes(a);
  return a;
};

describe('chiamate ai dati con la chiave', () => {
  beforeEach(() => {
    servizio.autenticaChiave.mockReset();
    servizio.eseguiDato.mockReset();
    servizio.paginaDimostrativa.mockClear();
    registraStatistica.mockClear();
    servizio.autenticaChiave.mockImplementation(async () => chiave());
    servizio.eseguiDato.mockResolvedValue(esito);
  });

  it('una chiamata riuscita ha i dati, l\'identificativo, la versione, l\'ETag e niente cache condivise', async () => {
    const r = await request(app()).get('/api/v1/q/storia_referenza?ean=8001234567890').set('x-api-key', 'fid_x');

    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, dato: 'storia_referenza', dati: [{ id: 'k1' }], prossimo_cursore: null });
    expect(r.headers['x-request-id']).toMatch(/[0-9a-f-]{36}/);
    expect(r.headers['x-fidelity-api-version']).toBe('1');
    expect(r.headers.etag).toMatch(/^W\/"/);
    expect(r.headers['cache-control']).toBe('private, no-cache');
    const [idGdo, dato, , indirizzo, origine, contesto] = servizio.eseguiDato.mock.calls[0];
    expect([idGdo, dato, indirizzo]).toEqual(['gdo-1', 'storia_referenza', { ean: '8001234567890' }]);
    expect(origine).toContain('://');
    expect(contesto).toMatchObject({ prova: false });
  });

  it('se il contenuto non è cambiato risponde 304 senza corpo', async () => {
    const a = app();
    const prima = await request(a).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x');
    const seconda = await request(a).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x').set('If-None-Match', prima.headers.etag);

    expect(seconda.status).toBe(304);
    expect(seconda.text).toBe('');
    servizio.eseguiDato.mockResolvedValue({ ...esito, dati: [{ id: 'cambiato' }] });
    expect((await request(a).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x').set('If-None-Match', prima.headers.etag)).status).toBe(200);
  });

  it('manda anche il corpo JSON nella POST', async () => {
    await request(app()).post('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x').send({ campi: ['id'] });
    expect(servizio.eseguiDato.mock.calls[0].slice(0, 3)).toEqual(['gdo-1', 'storia_referenza', { campi: ['id'] }]);
  });

  it('senza chiave: 401 CHIAVE_MANCANTE nel formato stabile, con identificativo e versione', async () => {
    const r = await request(app()).get('/api/v1/q/storia_referenza');

    expect(r.status).toBe(401);
    expect(r.body).toEqual({ success: false, errore: { codice: 'CHIAVE_MANCANTE', messaggio: expect.any(String), richiesta_id: r.headers['x-request-id'] } });
    expect(r.headers['x-fidelity-api-version']).toBe('1');
    expect(servizio.eseguiDato).not.toHaveBeenCalled();
  });

  it('chiave non valida o scaduta: il codice che dice quale', async () => {
    servizio.autenticaChiave.mockRejectedValueOnce(new ErroreApi(401, 'CHIAVE_SCADUTA', 'API Key scaduta'));
    const r = await request(app()).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x');
    expect(r.status).toBe(401);
    expect(r.body.errore.codice).toBe('CHIAVE_SCADUTA');
  });

  it('un identificativo mandato valido si riusa; uno strano si sostituisce', async () => {
    const buono = await request(app()).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x').set('X-Request-Id', 'mia-richiesta-123');
    expect(buono.headers['x-request-id']).toBe('mia-richiesta-123');
    const strano = await request(app()).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x').set('X-Request-Id', 'a b<script>');
    expect(strano.headers['x-request-id']).not.toBe('a b<script>');
  });

  it('IP non ammesso: 403 IP_NON_AMMESSO; con l\'IP giusto passa', async () => {
    servizio.autenticaChiave.mockImplementation(async () => chiave({ ipAmmessi: ['203.0.113.10'] }));
    const no = await request(app()).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x');
    expect(no.status).toBe(403);
    expect(no.body.errore.codice).toBe('IP_NON_AMMESSO');

    servizio.autenticaChiave.mockImplementation(async () => chiave({ ipAmmessi: ['127.0.0.1'] }));
    expect((await request(app()).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x')).status).toBe(200);
  });

  it('dato non ammesso per la chiave: 403 DATO_NON_PERMESSO con il parametro', async () => {
    servizio.autenticaChiave.mockImplementation(async () => chiave({ datiAmmessi: ['altro_dato'] }));
    const r = await request(app()).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x');

    expect(r.status).toBe(403);
    expect(r.body.errore).toMatchObject({ codice: 'DATO_NON_PERMESSO', parametro: 'dato' });
    expect((await request(app()).get('/api/v1/q/altro_dato').set('x-api-key', 'fid_x')).status).toBe(200);
  });

  it('una chiave di prova arriva al servizio come prova e la risposta lo dice', async () => {
    servizio.autenticaChiave.mockImplementation(async () => chiave({ prova: true }));
    const r = await request(app()).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_prova');

    expect(r.headers['x-fidelity-ambiente']).toBe('prova');
    expect(servizio.eseguiDato.mock.calls[0][5]).toMatchObject({ prova: true });
  });

  it('un errore di richiesta ha il suo codice e il suo parametro; un errore interno non rivela niente', async () => {
    servizio.eseguiDato.mockRejectedValueOnce(new ErroreApi(400, 'PARAMETRO_MANCANTE', 'Manca il parametro ean', 'ean'));
    const r = await request(app()).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x');
    expect(r.status).toBe(400);
    expect(r.body.errore).toMatchObject({ codice: 'PARAMETRO_MANCANTE', parametro: 'ean' });

    servizio.eseguiDato.mockRejectedValueOnce(new Error('connessione a db.interno:5432 rifiutata'));
    const interno = await request(app()).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x');
    expect(interno.status).toBe(500);
    expect(JSON.stringify(interno.body)).not.toContain('db.interno');
    expect(interno.body.errore.codice).toBe('ERRORE_INTERNO');
  });

  it('ogni chiamata, anche respinta, registra la statistica con la chiave, il codice d\'errore e l\'identificativo', async () => {
    await request(app()).get('/api/v1/q/storia_referenza?ean=8001234567890').set('x-api-key', 'fid_x');
    servizio.autenticaChiave.mockRejectedValueOnce(new ErroreApi(401, 'CHIAVE_NON_VALIDA', 'no'));
    await request(app()).get('/api/v1/q/storia_referenza').set('x-api-key', 'fid_sbagliata');
    await new Promise(r => setTimeout(r, 20));

    expect(registraStatistica).toHaveBeenCalledTimes(2);
    const [riuscita, respinta] = registraStatistica.mock.calls.map((c: unknown[]) => c[0] as Record<string, unknown>);
    expect(riuscita).toMatchObject({ endpoint: '/api/v1/q/storia_referenza', codice_risposta: 200, ruolo_utente: 'gdo:gdo-1', api_key_utilizzata: 'fid_abcd1234...' });
    expect(JSON.parse(riuscita.parametri_richiesta as string)).toMatchObject({ ean: '8001234567890', richiesta_id: expect.any(String) });
    expect(respinta).toMatchObject({ codice_risposta: 401, ruolo_utente: 'gdo:sconosciuta', errore: expect.stringContaining('CHIAVE_NON_VALIDA') });
    expect(JSON.stringify(riuscita)).not.toContain('fid_x');
  });

  it('i file dei volantini non si scaricano più: l\'indirizzo del download non esiste', async () => {
    const r = await request(app()).get('/api/v1/q/file_volantino/f1/download').set('x-api-key', 'fid_x');

    expect(r.status).toBe(404);
    expect(servizio.eseguiDato).not.toHaveBeenCalled();
  });

  it('lo schema OpenAPI si ottiene con una chiave valida e non senza', async () => {
    const senza = await request(app()).get('/api/v1/openapi.json');
    expect(senza.status).toBe(401);
    expect(senza.body.errore.codice).toBe('CHIAVE_MANCANTE');

    const con = await request(app()).get('/api/v1/openapi.json').set('x-api-key', 'fid_x');
    expect(con.status).toBe(200);
    expect(con.body.openapi).toBe('3.0.3');
    // I dati del catalogo dell'installazione: per Conad CNO la storia di una referenza
    expect(Object.keys(con.body.paths)).toEqual(['/api/v1/q/storia_referenza']);
    expect(servizio.datiDelCatalogo).toHaveBeenCalled();
  });
});

describe('interfaccia dimostrativa: mai nelle chiamate con la chiave', () => {
  // Spec api-per-gdo, "Interfaccia dimostrativa solo nella prova": la pagina si vede solo nella prova di Fidelity.
  // Il dato controlla la richiesta come il servizio vero: interfaccia nell'indirizzo è un parametro che non ha.
  const storia = catalogoDi(DATI_API_CONADCNO)[0];

  beforeEach(() => {
    servizio.autenticaChiave.mockReset();
    servizio.eseguiDato.mockReset();
    servizio.paginaDimostrativa.mockClear();
    servizio.autenticaChiave.mockImplementation(async () => chiave());
    servizio.eseguiDato.mockImplementation(async (_idGdo: string, _dato: string, corpo: unknown, indirizzo: unknown) => {
      validaRichiesta(leggiRichiesta(corpo, indirizzo), storia, [storia]);
      return esito;
    });
  });

  it('con interfaccia=true nell\'indirizzo risponde 400 in JSON su un parametro sconosciuto, senza pagina', async () => {
    for (const valore of ['true', '1', 'false']) {
      const r = await request(app()).get(`/api/v1/q/storia_referenza?ean=8001234567890&interfaccia=${valore}`).set('x-api-key', 'fid_x');

      expect(r.status).toBe(400);
      expect(r.headers['content-type']).toMatch(/^application\/json/);
      expect(r.body).toMatchObject({ success: false, errore: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'interfaccia' } });
    }
    expect(servizio.paginaDimostrativa).not.toHaveBeenCalled();
  });

  it('anche con una chiave di prova', async () => {
    servizio.autenticaChiave.mockImplementation(async () => chiave({ prova: true }));
    const r = await request(app()).get('/api/v1/q/storia_referenza?ean=8000000000017&interfaccia=true').set('x-api-key', 'fid_prova');

    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ errore: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'interfaccia' } });
    expect(servizio.paginaDimostrativa).not.toHaveBeenCalled();
  });

  it('nel corpo di una POST interfaccia non conta: la risposta è il JSON di sempre', async () => {
    const r = await request(app()).post('/api/v1/q/storia_referenza').set('x-api-key', 'fid_x').send({ parametri: { ean: '8001234567890' }, interfaccia: true });

    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/^application\/json/);
    expect(JSON.stringify(r.body)).not.toContain('interfaccia');
    expect(servizio.paginaDimostrativa).not.toHaveBeenCalled();
  });

  it('senza interfaccia la risposta è il JSON di sempre, senza niente dell\'interfaccia', async () => {
    const r = await request(app()).get('/api/v1/q/storia_referenza?ean=8001234567890').set('x-api-key', 'fid_x');

    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/^application\/json/);
    expect(r.headers['content-security-policy']).toBeUndefined();
    expect(Object.keys(r.body).sort()).toEqual(['aggiornato_il', 'dati', 'dato', 'pagina', 'prossimo_cursore', 'righe_per_pagina', 'success', 'timestamp', 'totale', 'totale_pagine']);
    expect(JSON.stringify(r.body)).not.toContain('interfaccia');
    expect(servizio.paginaDimostrativa).not.toHaveBeenCalled();
  });
});
