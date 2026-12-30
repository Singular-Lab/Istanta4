import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Il lavoro periodico: un passo alla volta, la pulizia una volta al giorno, la fermata che aspetta.
const finti = vi.hoisted(() => ({ hasBinding: vi.fn(), leggiProssimo: vi.fn(), pulisci: vi.fn(), error: vi.fn() }));

vi.mock('../../../../di/container', () => ({
  hasBinding: finti.hasBinding, container: { get: () => ({ leggiProssimo: finti.leggiProssimo, pulisci: finti.pulisci }) },
}));
vi.mock('../../../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: finti.error, debug: vi.fn() } }));

import { ATTESA_FRA_PASSI_MS, avviaLetturaVesti, fermaLetturaVesti } from '../lavoroVeste';

const passano = (passi: number) => vi.advanceTimersByTimeAsync(passi * ATTESA_FRA_PASSI_MS);

// Ogni prova in un giorno suo: l'ultima pulizia resta segnata nel modulo
let giorno = 10;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(`2027-01-${giorno++}T10:00:00Z`) });
  finti.hasBinding.mockReset().mockReturnValue(true);
  finti.leggiProssimo.mockReset().mockResolvedValue(true);
  finti.pulisci.mockReset().mockResolvedValue(undefined);
  finti.error.mockReset();
});

afterEach(async () => {
  await fermaLetturaVesti();
  vi.useRealTimers();
});

it('il primo passo parte dopo l\'attesa, poi uno per volta; la pulizia una volta al giorno', async () => {
  avviaLetturaVesti();
  avviaLetturaVesti();
  await vi.advanceTimersByTimeAsync(ATTESA_FRA_PASSI_MS - 1);
  expect(finti.leggiProssimo).not.toHaveBeenCalled();
  await passano(3);
  expect(finti.leggiProssimo).toHaveBeenCalledTimes(3);
  expect(finti.pulisci).toHaveBeenCalledOnce();

  vi.setSystemTime(new Date(`2027-01-${giorno++}T10:00:00Z`));
  await passano(2);
  expect(finti.pulisci).toHaveBeenCalledTimes(2);
});

it('una lettura lunga non si sovrappone alla successiva', async () => {
  let finita = (): void => undefined;
  finti.leggiProssimo.mockImplementationOnce(() => new Promise<boolean>(resolve => { finita = () => resolve(true); }));
  avviaLetturaVesti();
  await passano(10);
  expect(finti.leggiProssimo).toHaveBeenCalledOnce();
  finita();
  await passano(1);
  expect(finti.leggiProssimo).toHaveBeenCalledTimes(2);
});

it('un errore si scrive nel log e il lavoro continua', async () => {
  finti.leggiProssimo.mockRejectedValueOnce(new Error('database fermo'));
  avviaLetturaVesti();
  await passano(2);
  expect(finti.error).toHaveBeenCalledOnce();
  expect(finti.leggiProssimo).toHaveBeenCalledTimes(2);
});

it('una pulizia non riuscita si riprova il giorno dopo, non a ogni passo', async () => {
  finti.pulisci.mockRejectedValue(new Error('no'));
  avviaLetturaVesti();
  await passano(5);
  expect(finti.pulisci).toHaveBeenCalledOnce();
});

it('finche\' i servizi non sono pronti aspetta', async () => {
  finti.hasBinding.mockReturnValue(false);
  avviaLetturaVesti();
  await passano(1);
  expect(finti.leggiProssimo).not.toHaveBeenCalled();
  finti.hasBinding.mockReturnValue(true);
  await passano(1);
  expect(finti.leggiProssimo).toHaveBeenCalledOnce();
});

it('la fermata interrompe la lettura, aspetta che lasci il volantino e non ne comincia altre', async () => {
  const eventi: string[] = [];
  finti.leggiProssimo.mockImplementation((ferma: AbortSignal) => new Promise<boolean>(resolve => {
    ferma.addEventListener('abort', () => setTimeout(() => { eventi.push('lasciato'); resolve(true); }, 50));
  }));
  avviaLetturaVesti();
  await passano(1);
  const fermata = fermaLetturaVesti().then(() => eventi.push('fermo'));
  await vi.advanceTimersByTimeAsync(50);
  await fermata;
  expect(eventi).toEqual(['lasciato', 'fermo']);
  expect(finti.pulisci).not.toHaveBeenCalled();
  await passano(3);
  expect(finti.leggiProssimo).toHaveBeenCalledOnce();
});

it('fermarlo quando non e\' partito non fa niente', async () => {
  await expect(fermaLetturaVesti()).resolves.toBeUndefined();
});
