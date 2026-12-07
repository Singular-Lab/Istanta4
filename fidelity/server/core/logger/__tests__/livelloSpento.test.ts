import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import logger, { log } from '../index';

/** Valore di un campo riservato: casuale, il test guarda solo che non arrivi nella riga di log. */
const VALORE_RISERVATO = randomUUID();

// Un log a un livello spento (log.debug in produzione, a livello info) non deve costare nulla:
// prima gli argomenti si pulivano comunque, visitando ogni oggetto, e pino poi scartava la riga.
// Ai livelli accesi la riga resta quella di prima.

/** Oggetto che conta quante volte qualcuno ne legge il campo. */
function oggettoContato() {
  const conteggio = { letture: 0 };
  const oggetto = {
    get pesante() {
      conteggio.letture++;
      return 'valore';
    },
  };
  return { oggetto, conteggio };
}

let livelloDiPrima: string;

beforeEach(() => {
  livelloDiPrima = logger.level;
});

afterEach(() => {
  // Prima i metodi originali, poi il livello: pino riassegna i metodi del logger a ogni cambio
  vi.restoreAllMocks();
  logger.level = livelloDiPrima;
});

describe('logger con il livello spento', () => {
  it('log.debug a livello info non legge gli argomenti e non chiama pino', () => {
    logger.level = 'info';
    const scrivi = vi.spyOn(logger, 'debug');
    const { oggetto, conteggio } = oggettoContato();

    log.debug('Dettaglio', { oggetto });

    expect(conteggio.letture).toBe(0);
    expect(scrivi).not.toHaveBeenCalled();
  });

  it('console.debug a livello info non legge gli argomenti', () => {
    logger.level = 'info';
    const { oggetto, conteggio } = oggettoContato();

    console.debug('Dettaglio', oggetto);

    expect(conteggio.letture).toBe(0);
  });

  it('log.error con gli errori spenti non legge ne l errore ne il contesto', () => {
    logger.level = 'fatal';
    const { oggetto, conteggio } = oggettoContato();
    const errore = new Error('guasto');
    Object.defineProperty(errore, 'code', {
      get() {
        conteggio.letture++;
        return 'E_GUASTO';
      },
    });

    log.error('Operazione non riuscita', errore, { oggetto });

    expect(conteggio.letture).toBe(0);
  });
});

describe('logger con il livello acceso', () => {
  it('log.debug a livello debug passa a pino il contesto pulito, come prima', () => {
    logger.level = 'debug';
    const scrivi = vi.spyOn(logger, 'debug').mockImplementation(() => undefined);
    const { oggetto, conteggio } = oggettoContato();

    log.debug('Dettaglio\nsu due righe', { context: 'Prova', oggetto, password: VALORE_RISERVATO });

    expect(conteggio.letture).toBe(1);
    expect(scrivi).toHaveBeenCalledWith(
      { context: 'Prova', oggetto: { pesante: 'valore' }, password: '[REDACTED]' },
      'Dettaglio | su due righe'
    );
  });

  it('console.info a livello info passa a pino i dettagli puliti, come prima', () => {
    logger.level = 'info';
    const scrivi = vi.spyOn(logger, 'info').mockImplementation(() => undefined);
    const { oggetto, conteggio } = oggettoContato();

    console.info('Dettaglio', oggetto);

    expect(conteggio.letture).toBe(1);
    expect(scrivi).toHaveBeenCalledWith({ context: 'Console', details: { pesante: 'valore' } }, 'Dettaglio');
  });

  it('log.error passa a pino contesto ed errore puliti, come prima', () => {
    logger.level = 'info';
    const scrivi = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    log.error('Operazione non riuscita', new Error('guasto'), { idPromo: 'p1' });

    expect(scrivi).toHaveBeenCalledWith(
      expect.objectContaining({ context: 'Application', idPromo: 'p1', errorName: 'Error', errorMessage: 'guasto' }),
      'Operazione non riuscita'
    );
  });
});
