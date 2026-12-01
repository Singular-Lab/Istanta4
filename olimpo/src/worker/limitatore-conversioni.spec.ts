import { CONVERSIONI_PREDEFINITE, LimitatoreConversioni, numeroConversioni } from './limitatore-conversioni';

const attendi = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('numeroConversioni', () => {
  it('e\' 2 se la variabile manca o non e\' valida', () => {
    expect(numeroConversioni({})).toBe(CONVERSIONI_PREDEFINITE);
    expect(numeroConversioni({ OLIMPO_CONVERSIONI: 'molte' })).toBe(2);
    expect(numeroConversioni({ OLIMPO_CONVERSIONI: '0' })).toBe(2);
    expect(numeroConversioni({ OLIMPO_CONVERSIONI: '-1' })).toBe(2);
  });
  it('segue OLIMPO_CONVERSIONI se valida', () => {
    expect(numeroConversioni({ OLIMPO_CONVERSIONI: '5' })).toBe(5);
  });
});

describe('LimitatoreConversioni', () => {
  it('non supera il massimo e completa tutti i lavori', async () => {
    const limitatore = new LimitatoreConversioni(2);
    let insieme = 0;
    let picco = 0;
    const lavoro = async (n: number) => {
      insieme++;
      picco = Math.max(picco, insieme);
      await attendi(5);
      insieme--;
      return n;
    };
    const esiti = await Promise.all(Array.from({ length: 20 }, (_, n) => limitatore.esegui(() => lavoro(n))));
    expect(picco).toBe(2);
    expect(esiti).toEqual(Array.from({ length: 20 }, (_, n) => n));
  });

  it('rispetta l\'ordine di arrivo', async () => {
    const limitatore = new LimitatoreConversioni(1);
    const ordine: number[] = [];
    await Promise.all([0, 1, 2, 3].map((n) => limitatore.esegui(async () => { await attendi(2); ordine.push(n); })));
    expect(ordine).toEqual([0, 1, 2, 3]);
  });

  it('rilascia il posto quando un lavoro fallisce', async () => {
    const limitatore = new LimitatoreConversioni(1);
    const fallito = limitatore.esegui(async () => { throw new Error('conversione rotta'); });
    const seguente = limitatore.esegui(async () => 'ok');
    await expect(fallito).rejects.toThrow('conversione rotta');
    await expect(seguente).resolves.toBe('ok');
    await expect(limitatore.esegui(async () => 'ancora')).resolves.toBe('ancora');
  });
});
