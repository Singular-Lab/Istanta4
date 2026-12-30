import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mai = () => new Promise<never>(() => undefined);

describe('la coda delle pubblicazioni', () => {
  let coda: typeof import('../codaPubblicazioni');

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.resetModules();
    coda = await import('../codaPubblicazioni');
  });
  afterEach(() => { vi.useRealTimers(); });

  it('un lavoro alla volta, nell\'ordine in cui arrivano, anche dopo un errore', async () => {
    const passi: string[] = [];
    const lavoro = (nome: string, errore = false) => coda.unaAllaVolta(async () => {
      passi.push(`inizia ${nome}`);
      await Promise.resolve();
      passi.push(`finisce ${nome}`);
      if (errore) throw new Error(nome);
      return nome;
    });
    expect(await Promise.allSettled([lavoro('uno', true), lavoro('due')])).toMatchObject([{ status: 'rejected' }, { status: 'fulfilled', value: 'due' }]);
    expect(passi).toEqual(['inizia uno', 'finisce uno', 'inizia due', 'finisce due']);
  });

  it('un lavoro che non risponde fallisce dopo il tempo massimo, e chi aspetta prende il suo turno', async () => {
    const fermo = coda.unaAllaVolta(mai);
    const esito = expect(fermo).rejects.toThrow('Nessuna risposta in 60 secondi');
    const dopo = vi.fn(async () => 'fatto');
    const secondo = coda.unaAllaVolta(dopo);
    await vi.advanceTimersByTimeAsync(coda.TURNO_MASSIMO_MS - 1);
    expect(dopo).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await esito;
    expect(await secondo).toBe('fatto');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('lo spegnimento aspetta le pubblicazioni in corso, senza le attese fra un tentativo e l\'altro', async () => {
    const passi: string[] = [];
    void coda.seguiPubblicazione((async () => {
      await coda.attendi(15_000);
      passi.push('riprovata');
      await coda.attendi(15_000);
      passi.push('avvisata');
    })());
    await Promise.resolve();
    expect(passi).toEqual([]);
    await coda.concludiPubblicazioni();
    expect(passi).toEqual(['riprovata', 'avvisata']);
  });

  it('una pubblicazione fallita non ferma lo spegnimento, e senza pubblicazioni si finisce subito', async () => {
    await expect(coda.concludiPubblicazioni()).resolves.toBeUndefined();
    coda.seguiPubblicazione(Promise.reject(new Error('database spento'))).catch(() => undefined);
    await expect(coda.concludiPubblicazioni()).resolves.toBeUndefined();
  });
});
