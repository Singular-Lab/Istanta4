import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../../src/shared/cache/redis.client', () => ({ getRedisClient: () => null }));

import { NotFoundError } from '../../../../lib/errors';
import { ErroreApi } from '../../utils/erroriApi';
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
  scaricaFile: vi.fn(),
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
    servizio.scaricaFile.mockReset();
    registraStatistica.mockClear();
    servizio.autenticaChiave.mockImplementation(async () => chiave());
    servizio.eseguiDato.mockResolvedValue(esito);
  });

  it('una chiamata riuscita ha i dati, l\'identificativo, la versione, l\'ETag e niente cache condivise', async () => {
    const r = await request(app()).get('/api/v1/q/volantini?valida_dal=oggi').set('x-api-key', 'fid_x');

    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, dato: 'volantini', dati: [{ id: 'k1' }], prossimo_cursore: null });
    expect(r.headers['x-request-id']).toMatch(/[0-9a-f-]{36}/);
    expect(r.headers['x-fidelity-api-version']).toBe('1');
    expect(r.headers.etag).toMatch(/^W\/"/);
    expect(r.headers['cache-control']).toBe('private, no-cache');
    const [idGdo, dato, , indirizzo, origine, contesto] = servizio.eseguiDato.mock.calls[0];
    expect([idGdo, dato, indirizzo]).toEqual(['gdo-1', 'volantini', { valida_dal: 'oggi' }]);
    expect(origine).toContain('://');
    expect(contesto).toMatchObject({ prova: false });
  });

  it('se il contenuto non è cambiato risponde 304 senza corpo', async () => {
    const a = app();
    const prima = await request(a).get('/api/v1/q/volantini').set('x-api-key', 'fid_x');
    const seconda = await request(a).get('/api/v1/q/volantini').set('x-api-key', 'fid_x').set('If-None-Match', prima.headers.etag);

    expect(seconda.status).toBe(304);
    expect(seconda.text).toBe('');
    servizio.eseguiDato.mockResolvedValue({ ...esito, dati: [{ id: 'cambiato' }] });
    expect((await request(a).get('/api/v1/q/volantini').set('x-api-key', 'fid_x').set('If-None-Match', prima.headers.etag)).status).toBe(200);
  });

  it('manda anche il corpo JSON nella POST', async () => {
    await request(app()).post('/api/v1/q/volantini').set('x-api-key', 'fid_x').send({ campi: ['id'] });
    expect(servizio.eseguiDato.mock.calls[0].slice(0, 3)).toEqual(['gdo-1', 'volantini', { campi: ['id'] }]);
  });

  it('senza chiave: 401 CHIAVE_MANCANTE nel formato stabile, con identificativo e versione', async () => {
    const r = await request(app()).get('/api/v1/q/volantini');

    expect(r.status).toBe(401);
    expect(r.body).toEqual({ success: false, errore: { codice: 'CHIAVE_MANCANTE', messaggio: expect.any(String), richiesta_id: r.headers['x-request-id'] } });
    expect(r.headers['x-fidelity-api-version']).toBe('1');
    expect(servizio.eseguiDato).not.toHaveBeenCalled();
  });

  it('chiave non valida o scaduta: il codice che dice quale', async () => {
    servizio.autenticaChiave.mockRejectedValueOnce(new ErroreApi(401, 'CHIAVE_SCADUTA', 'API Key scaduta'));
    const r = await request(app()).get('/api/v1/q/volantini').set('x-api-key', 'fid_x');
    expect(r.status).toBe(401);
    expect(r.body.errore.codice).toBe('CHIAVE_SCADUTA');
  });

  it('un identificativo mandato valido si riusa; uno strano si sostituisce', async () => {
    const buono = await request(app()).get('/api/v1/q/volantini').set('x-api-key', 'fid_x').set('X-Request-Id', 'mia-richiesta-123');
    expect(buono.headers['x-request-id']).toBe('mia-richiesta-123');
    const strano = await request(app()).get('/api/v1/q/volantini').set('x-api-key', 'fid_x').set('X-Request-Id', 'a b<script>');
    expect(strano.headers['x-request-id']).not.toBe('a b<script>');
  });

  it('IP non ammesso: 403 IP_NON_AMMESSO; con l\'IP giusto passa', async () => {
    servizio.autenticaChiave.mockImplementation(async () => chiave({ ipAmmessi: ['203.0.113.10'] }));
    const no = await request(app()).get('/api/v1/q/volantini').set('x-api-key', 'fid_x');
    expect(no.status).toBe(403);
    expect(no.body.errore.codice).toBe('IP_NON_AMMESSO');

    servizio.autenticaChiave.mockImplementation(async () => chiave({ ipAmmessi: ['127.0.0.1'] }));
    expect((await request(app()).get('/api/v1/q/volantini').set('x-api-key', 'fid_x')).status).toBe(200);
  });

  it('dato non ammesso per la chiave: 403 DATO_NON_PERMESSO con il parametro', async () => {
    servizio.autenticaChiave.mockImplementation(async () => chiave({ datiAmmessi: ['promozioni'] }));
    const r = await request(app()).get('/api/v1/q/volantini').set('x-api-key', 'fid_x');

    expect(r.status).toBe(403);
    expect(r.body.errore).toMatchObject({ codice: 'DATO_NON_PERMESSO', parametro: 'dato' });
    expect((await request(app()).get('/api/v1/q/promozioni').set('x-api-key', 'fid_x')).status).toBe(200);
  });

  it('una chiave di prova arriva al servizio come prova e la risposta lo dice', async () => {
    servizio.autenticaChiave.mockImplementation(async () => chiave({ prova: true }));
    const r = await request(app()).get('/api/v1/q/volantini').set('x-api-key', 'fid_prova');

    expect(r.headers['x-fidelity-ambiente']).toBe('prova');
    expect(servizio.eseguiDato.mock.calls[0][5]).toMatchObject({ prova: true });
  });

  it('un errore di richiesta ha il suo codice e il suo parametro; un errore interno non rivela niente', async () => {
    servizio.eseguiDato.mockRejectedValueOnce(new ErroreApi(400, 'PARAMETRO_MANCANTE', 'Manca il parametro id_volantino', 'id_volantino'));
    const r = await request(app()).get('/api/v1/q/prodotti_volantino').set('x-api-key', 'fid_x');
    expect(r.status).toBe(400);
    expect(r.body.errore).toMatchObject({ codice: 'PARAMETRO_MANCANTE', parametro: 'id_volantino' });

    servizio.eseguiDato.mockRejectedValueOnce(new Error('connessione a db.interno:5432 rifiutata'));
    const interno = await request(app()).get('/api/v1/q/volantini').set('x-api-key', 'fid_x');
    expect(interno.status).toBe(500);
    expect(JSON.stringify(interno.body)).not.toContain('db.interno');
    expect(interno.body.errore.codice).toBe('ERRORE_INTERNO');
  });

  it('ogni chiamata, anche respinta, registra la statistica con la chiave, il codice d\'errore e l\'identificativo', async () => {
    await request(app()).get('/api/v1/q/volantini?valida_dal=oggi').set('x-api-key', 'fid_x');
    servizio.autenticaChiave.mockRejectedValueOnce(new ErroreApi(401, 'CHIAVE_NON_VALIDA', 'no'));
    await request(app()).get('/api/v1/q/volantini').set('x-api-key', 'fid_sbagliata');
    await new Promise(r => setTimeout(r, 20));

    expect(registraStatistica).toHaveBeenCalledTimes(2);
    const [riuscita, respinta] = registraStatistica.mock.calls.map((c: unknown[]) => c[0] as Record<string, unknown>);
    expect(riuscita).toMatchObject({ endpoint: '/api/v1/q/volantini', codice_risposta: 200, ruolo_utente: 'gdo:gdo-1', api_key_utilizzata: 'fid_abcd1234...' });
    expect(JSON.parse(riuscita.parametri_richiesta as string)).toMatchObject({ valida_dal: 'oggi', richiesta_id: expect.any(String) });
    expect(respinta).toMatchObject({ codice_risposta: 401, ruolo_utente: 'gdo:sconosciuta', errore: expect.stringContaining('CHIAVE_NON_VALIDA') });
    expect(JSON.stringify(riuscita)).not.toContain('fid_x');
  });

  describe('download di un file del volantino', () => {
    const indirizzo = '/api/v1/q/file_volantino/f1/download';

    it('il file arriva come allegato con il suo nome e il suo tipo, letto per la GDO della chiave', async () => {
      servizio.scaricaFile.mockResolvedValue({ nome: 'CY_EM "01".pdf', mime: 'application/pdf', contenuto: Buffer.from('%PDF-1.4 prova') });
      const r = await request(app()).get(indirizzo).set('x-api-key', 'fid_x').buffer(true).parse((res, fine) => {
        const parti: Buffer[] = [];
        res.on('data', (c: Buffer) => parti.push(c));
        res.on('end', () => fine(null, Buffer.concat(parti)));
      });
      await new Promise(attesa => setTimeout(attesa, 20));

      expect(r.status).toBe(200);
      expect(r.headers['content-type']).toBe('application/pdf');
      expect(r.headers['content-disposition']).toBe('attachment; filename="CY_EM _01_.pdf"');
      expect(r.headers['cache-control']).toBe('private, no-cache');
      expect(r.headers['x-request-id']).toBeDefined();
      expect((r.body as Buffer).toString()).toBe('%PDF-1.4 prova');
      expect(servizio.scaricaFile).toHaveBeenCalledWith('gdo-1', 'f1', { prova: false });
      expect((registraStatistica.mock.calls[0] as unknown[])[0]).toMatchObject({ endpoint: '/api/v1/q/file_volantino', codice_risposta: 200 });
    });

    it('senza chiave 401, con una chiave non abilitata a file_volantino 403, senza leggere il file', async () => {
      expect((await request(app()).get(indirizzo)).body.errore.codice).toBe('CHIAVE_MANCANTE');
      servizio.autenticaChiave.mockImplementation(async () => chiave({ datiAmmessi: ['volantini'] }));
      const r = await request(app()).get(indirizzo).set('x-api-key', 'fid_x');

      expect(r.status).toBe(403);
      expect(r.body.errore.codice).toBe('DATO_NON_PERMESSO');
      expect(servizio.scaricaFile).not.toHaveBeenCalled();
    });

    it('un file non pubblicato o di un\'altra GDO è un 404 nel formato stabile', async () => {
      servizio.scaricaFile.mockRejectedValue(new NotFoundError({ message: 'File non disponibile', entityType: 'FileRuntime', entityId: 'f1' }));
      const r = await request(app()).get(indirizzo).set('x-api-key', 'fid_x');

      expect(r.status).toBe(404);
      expect(r.body).toMatchObject({ success: false, errore: { codice: 'DATO_NON_TROVATO', richiesta_id: expect.any(String) } });
    });

    it('con una chiave di prova scarica il file d\'esempio e la risposta lo dice', async () => {
      servizio.autenticaChiave.mockImplementation(async () => chiave({ prova: true }));
      servizio.scaricaFile.mockResolvedValue({ nome: 'volantino-1.pdf', mime: 'application/pdf', contenuto: Buffer.from('%PDF') });
      const r = await request(app()).get(indirizzo).set('x-api-key', 'fid_prova');

      expect(r.headers['x-fidelity-ambiente']).toBe('prova');
      expect(servizio.scaricaFile).toHaveBeenCalledWith('gdo-1', 'f1', { prova: true });
    });
  });

  it('lo schema OpenAPI si ottiene con una chiave valida e non senza', async () => {
    const senza = await request(app()).get('/api/v1/openapi.json');
    expect(senza.status).toBe(401);
    expect(senza.body.errore.codice).toBe('CHIAVE_MANCANTE');

    const con = await request(app()).get('/api/v1/openapi.json').set('x-api-key', 'fid_x');
    expect(con.status).toBe(200);
    expect(con.body.openapi).toBe('3.0.3');
    expect(Object.keys(con.body.paths)).toContain('/api/v1/q/volantini');
  });
});
