import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError } from '../../../../lib/errors';

// La prova con la sessione nella pagina Dati API (spec fidelity/api-per-gdo, "Prova delle query della GDO" e
// "Interfaccia dimostrativa a richiesta"): la stessa richiesta della chiave; con interfaccia=true la risposta
// porta anche la pagina dimostrativa, che la pagina mostra al posto del JSON.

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
      dato: 'storia_referenza', dati: esito.dati, parametri: { ean: '8003170050884' }, prova: false,
    }));
  });

  it('una richiesta sbagliata è un errore, senza pagina', async () => {
    servizio.eseguiDato.mockRejectedValueOnce(new BadRequestError({ message: 'interfaccia vale true oppure false', details: { codice: 'PARAMETRO_NON_VALIDO', parametro: 'interfaccia' } }));
    const r = await request(app()).post(PROVA).send({ parametri: { ean: '8003170050884' }, interfaccia: 'forse' });

    expect(r.status).toBe(400);
    expect(r.body).not.toHaveProperty('interfaccia');
    expect(servizio.paginaDimostrativa).not.toHaveBeenCalled();
  });
});
