import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const finti = vi.hoisted(() => ({
  cliente: null as string | null,
  findByPk: vi.fn(),
}));
vi.mock('../../configPerGdo', () => ({ idGdoCliente: async () => finti.cliente }));
vi.mock('../../../models/sito_web_gdo', () => ({ SitoWebGdo: { findByPk: (...argomenti: unknown[]) => finti.findByPk(...argomenti) } }));

import { aperturaDelSito, sitoConfigurato, sitoInLinea } from '../interruttore';

const CLIENTE = 'gdo-cliente';
const conDataDiAvvio = (data_avvio: string | null) => { finti.findByPk.mockResolvedValue({ data_avvio }); };

describe('interruttore del sito web', () => {
  beforeEach(() => {
    finti.cliente = CLIENTE;
    finti.findByPk.mockReset().mockResolvedValue(null);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-19T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('senza riga o senza data di avvio il sito non e\' configurato', async () => {
    expect([await sitoConfigurato(CLIENTE), await sitoInLinea(CLIENTE)]).toEqual([false, false]);

    conDataDiAvvio(null);
    expect([await sitoConfigurato(CLIENTE), await sitoInLinea(CLIENTE)]).toEqual([false, false]);
  });

  it('senza cliente, per un\'altra GDO o per un kit senza GDO e\' spento anche se la riga ha la data', async () => {
    conDataDiAvvio('2027-01-01');

    expect([await sitoConfigurato('altra-gdo'), await sitoInLinea('altra-gdo')]).toEqual([false, false]);
    finti.cliente = null;
    expect([await sitoConfigurato(CLIENTE), await sitoInLinea(CLIENTE)]).toEqual([false, false]);
    expect([await sitoConfigurato(null), await sitoInLinea(null)]).toEqual([false, false]);
    expect(finti.findByPk).not.toHaveBeenCalled();
  });

  it('con una data futura e\' configurato ma non in linea', async () => {
    conDataDiAvvio('2027-01-20');

    expect([await sitoConfigurato(CLIENTE), await sitoInLinea(CLIENTE)]).toEqual([true, false]);
    expect(await aperturaDelSito(CLIENTE)).toBe('2027-01-20');
  });

  it('dal giorno di apertura non c\'e\' piu\' una data da aspettare', async () => {
    expect(await aperturaDelSito(CLIENTE)).toBeNull();
    conDataDiAvvio('2027-01-19');
    expect(await aperturaDelSito(CLIENTE)).toBeNull();
  });

  it.each([
    ['ora solare', '2027-01-19', '2027-01-18T22:59:59Z', '2027-01-18T23:00:00Z'],
    ['ora legale', '2027-07-15', '2027-07-14T21:59:59Z', '2027-07-14T22:00:00Z'],
  ])('entra in linea alla mezzanotte di Roma (%s)', async (_ora, avvio, prima, mezzanotte) => {
    conDataDiAvvio(avvio);

    vi.setSystemTime(new Date(prima));
    expect(await sitoInLinea(CLIENTE)).toBe(false);
    vi.setSystemTime(new Date(mezzanotte));
    expect(await sitoInLinea(CLIENTE)).toBe(true);
  });
});
