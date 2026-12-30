import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoriaDiLetture } from './memoriaDiLetture';

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date', 'performance'] }));
afterEach(() => void vi.useRealTimers());

/** Una lettura che risponde quando lo decide il test. */
function lettura() {
  const risposte: Array<{ da: (valore: string) => void; fallisce: (errore: Error) => void }> = [];
  const leggi = vi.fn(() => new Promise<string>((da, fallisce) => void risposte.push({ da, fallisce })));
  return { leggi, risposte };
}

describe('memoriaDiLetture', () => {
  it('le richieste uguali insieme fanno una lettura sola, anche per chi arriva dopo; un\'altra chiave la sua', async () => {
    const memoria = memoriaDiLetture<string>(10);
    const { leggi, risposte } = lettura();
    const insieme = [memoria('a', leggi), memoria('a', leggi), memoria('b', leggi)];
    risposte.forEach(({ da }, i) => da(`lettura ${i}`));

    expect(await Promise.all(insieme)).toEqual(['lettura 0', 'lettura 0', 'lettura 1']);
    vi.advanceTimersByTime(3_600_000);
    expect(await memoria('a', leggi)).toBe('lettura 0');
    expect(leggi).toHaveBeenCalledTimes(2);
  });

  it('con una durata vale da quando la lettura e\' partita, anche se e\' ancora in corso', async () => {
    const memoria = memoriaDiLetture<string>(10, 1000);
    const { leggi, risposte } = lettura();
    const lenta = memoria('a', leggi);
    vi.advanceTimersByTime(999);
    expect(memoria('a', leggi)).toBe(lenta);
    vi.advanceTimersByTime(1);
    const nuova = memoria('a', leggi);

    risposte[1].da('nuova');
    risposte[0].da('vecchia');
    expect(await lenta).toBe('vecchia');
    expect(await nuova).toBe('nuova');
    expect(await memoria('a', leggi)).toBe('nuova');
    expect(leggi).toHaveBeenCalledTimes(2);
  });

  it('una lettura fallita non resta, e non porta via quella che l\'ha sostituita', async () => {
    const memoria = memoriaDiLetture<string>(10, 1000);
    const { leggi, risposte } = lettura();
    const fallita = memoria('a', leggi);
    vi.advanceTimersByTime(1000);
    const nuova = memoria('a', leggi);
    risposte[0].fallisce(new Error('database fermo'));
    await expect(fallita).rejects.toThrow('database fermo');
    expect(memoria('a', leggi)).toBe(nuova);

    risposte[1].fallisce(new Error('ancora fermo'));
    await expect(nuova).rejects.toThrow('ancora fermo');
    const buona = memoria('a', leggi);
    risposte[2].da('tornato');
    expect(await buona).toBe('tornato');
  });

  it('oltre il massimo esce quella usata meno di recente', async () => {
    const memoria = memoriaDiLetture<string>(2);
    const leggi = vi.fn(async () => 'letta');
    for (const chiave of ['a', 'b', 'a', 'c']) await memoria(chiave, leggi);
    leggi.mockClear();
    await memoria('a', leggi);
    expect(leggi).not.toHaveBeenCalled();
    await memoria('b', leggi);
    expect(leggi).toHaveBeenCalledTimes(1);
  });
});
