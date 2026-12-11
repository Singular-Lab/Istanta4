import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError } from '../../../../lib/errors';

// La prova con la sessione nella pagina Dati API (spec fidelity/api-per-gdo, "Prova delle query della GDO" e
// "Interfaccia dimostrativa solo nella prova"): la stessa richiesta della chiave; con interfaccia: true accanto
// alla richiesta la risposta porta anche la pagina dimostrativa, che esiste solo qui.

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../../accessi/contestoAccesso', () => ({ gdoOperativaPerRichiesta: vi.fn(async () => 'gdo-1') }));
vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { ApiGdoController } from '../ApiGdoController';

const esito = { pagina: 1, righe_per_pagina: 100, totale: 1, totale_pagine: 1, dati: [{ nome: 'Olio' }], prossimo_cursore: null, aggiornato_il: '2026-12-09T11:30:00.000Z' };
const PAGINA = '<!DOCTYPE html><html lang="it"><body><h1>Olio</h1></body></html>';

const servizio = {
  eseguiDato: vi.fn(),
  paginaDimostrativa: vi.fn((_codice: string, _risposta: unknown) => PAGINA),
};

const app = () => {
  const a = express();
  a.use(express.json());
  new ApiGdoController(servizio as never, {} as never).registerRoutes(a);
  return a;
};

const PROVA = '/api/api-gdo/dati/storia_referenza/prova';

describe('prova di un dato con la sessione', () => {
  beforeEach(() => {
    servizio.eseguiDato.mockReset();
    servizio.paginaDimostrativa.mockClear();
    servizio.eseguiDato.mockResolvedValue(esito);
  });

  it('esegue la stessa richiesta della chiave, sulla GDO della sessione', async () => {
    const r = await request(app()).post(PROVA).send({ parametri: { ean: '8003170050884' } });

    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, data: esito });
    expect(servizio.eseguiDato.mock.calls[0].slice(0, 3)).toEqual(['gdo-1', 'storia_referenza', { parametri: { ean: '8003170050884' } }]);
  });

  it('senza interfaccia la risposta non ha niente della pagina dimostrativa', async () => {
    const r = await request(app()).post(PROVA).send({ parametri: { ean: '8003170050884' }, interfaccia: false });

    expect(r.body).not.toHaveProperty('interfaccia');
    expect(servizio.paginaDimostrativa).not.toHaveBeenCalled();
  });

  it('con interfaccia la risposta porta anche la pagina, scritta dal dato con le stesse righe', async () => {
    const r = await request(app()).post(PROVA).send({ parametri: { ean: '8003170050884' }, interfaccia: true });

    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, data: esito, interfaccia: PAGINA });
    expect(servizio.paginaDimostrativa).toHaveBeenCalledWith('storia_referenza', expect.objectContaining({
      dato: 'storia_referenza', dati: esito.dati, parametri: { ean: '8003170050884' },
    }));
  });

  it('interfaccia sta accanto alla richiesta: il dato riceve la richiesta di chi chiama con la chiave, senza', async () => {
    await request(app()).post(PROVA).send({ parametri: { ean: '8003170050884' }, campi: ['nome'], interfaccia: true });

    expect(servizio.eseguiDato.mock.calls[0][2]).toEqual({ parametri: { ean: '8003170050884' }, campi: ['nome'] });
  });

  it('un valore di interfaccia che non è vero o falso è un errore su interfaccia, prima di leggere il dato', async () => {
    const r = await request(app()).post(PROVA).send({ parametri: { ean: '8003170050884' }, interfaccia: 'forse' });

    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('interfaccia');
    expect(r.body).not.toHaveProperty('interfaccia');
    expect(servizio.eseguiDato).not.toHaveBeenCalled();
    expect(servizio.paginaDimostrativa).not.toHaveBeenCalled();
  });

  it('un dato senza interfaccia, provato con interfaccia, è un errore su interfaccia e non un errore interno', async () => {
    servizio.paginaDimostrativa.mockImplementationOnce(() => {
      throw new BadRequestError({ message: 'Il dato volantini non ha un\'interfaccia dimostrativa', details: { codice: 'PARAMETRO_NON_VALIDO', parametro: 'interfaccia' } });
    });
    const r = await request(app()).post('/api/api-gdo/dati/volantini/prova').send({ interfaccia: true });

    expect(r.status).toBe(400);
    expect(r.body).not.toHaveProperty('interfaccia');
  });

  it('una richiesta sbagliata è un errore, senza pagina', async () => {
    servizio.eseguiDato.mockRejectedValueOnce(new BadRequestError({ message: 'ean non valido', details: { codice: 'PARAMETRO_NON_VALIDO', parametro: 'ean' } }));
    const r = await request(app()).post(PROVA).send({ parametri: { ean: 'abc' }, interfaccia: true });

    expect(r.status).toBe(400);
    expect(r.body).not.toHaveProperty('interfaccia');
    expect(servizio.paginaDimostrativa).not.toHaveBeenCalled();
  });
});
