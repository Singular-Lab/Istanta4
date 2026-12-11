import { describe, expect, it } from 'vitest';
import { BadRequestError, NotFoundError } from '../../../../lib/errors';
import { CODICI_ERRORE_API, ErroreApi, rispostaErrore } from '../erroriApi';

// Errori stabili delle API dei dati: codice, messaggio, parametro e identificativo della richiesta.

describe('rispostaErrore', () => {
  it('un ErroreApi esce con il suo stato, codice, parametro e richiesta_id', () => {
    const r = rispostaErrore(new ErroreApi(422, 'BUDGET_SUPERATO', 'Troppe letture', 'righe_per_pagina'), 'req-1');
    expect(r.stato).toBe(422);
    expect(r.corpo).toEqual({ success: false, errore: { codice: 'BUDGET_SUPERATO', messaggio: 'Troppe letture', parametro: 'righe_per_pagina', richiesta_id: 'req-1' } });
  });

  it('un 429 porta il tempo dopo cui riprovare', () => {
    expect(rispostaErrore(new ErroreApi(429, 'LIMITE_RAGGIUNTO', 'x', undefined, 30), 'r').ritentaTraSecondi).toBe(30);
  });

  it('un errore dell\'applicazione prende codice e parametro dai suoi dettagli', () => {
    const e = new BadRequestError({ message: 'Manca il parametro idKit', details: { codice: 'PARAMETRO_MANCANTE', parametro: 'idKit' } });
    expect(rispostaErrore(e, 'r').corpo.errore).toMatchObject({ codice: 'PARAMETRO_MANCANTE', parametro: 'idKit', messaggio: 'Manca il parametro idKit' });
  });

  it('senza codice nei dettagli, il codice segue lo stato', () => {
    expect(rispostaErrore(new BadRequestError({ message: 'x' }), 'r').corpo.errore.codice).toBe('RICHIESTA_NON_VALIDA');
    expect(rispostaErrore(new NotFoundError({ message: 'x', entityType: 'Dato' }), 'r')).toMatchObject({ stato: 404, corpo: { errore: { codice: 'DATO_NON_TROVATO' } } });
  });

  it('un codice che non è nell\'elenco non esce: si usa quello dello stato', () => {
    const e = new BadRequestError({ message: 'x', details: { codice: 'INVENTATO' } });
    expect(rispostaErrore(e, 'r').corpo.errore.codice).toBe('RICHIESTA_NON_VALIDA');
  });

  it('un errore interno non rivela niente e dà ERRORE_INTERNO con l\'identificativo', () => {
    const r = rispostaErrore(new Error('password del database: segreta'), 'req-9');
    expect(r.stato).toBe(500);
    expect(r.corpo.errore.codice).toBe('ERRORE_INTERNO');
    expect(JSON.stringify(r.corpo)).not.toContain('segreta');
    expect(r.corpo.errore.richiesta_id).toBe('req-9');
  });

  it('i codici sono unici', () => {
    expect(new Set(CODICI_ERRORE_API).size).toBe(CODICI_ERRORE_API.length);
  });
});
