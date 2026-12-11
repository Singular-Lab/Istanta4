import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraOsservatoriCambioDati, FINESTRA_OSSERVATORI_MS, notificaCambioDati, registraOsservatoreCambioDati, type CambioDati } from '../osservatoriCambioDati';

// Chi vuole sapere dei cambi di dati (i webhook): il primo avviso parte subito, quelli nella finestra si fondono.

const cambio = (id: string | null = '1', risorsa = 'promo', idGdo: string | null = 'g1'): CambioDati => ({ idGdo, risorsa, azione: 'creato', id });

describe('osservatori dei cambi di dati', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    azzeraOsservatoriCambioDati();
    vi.useRealTimers();
  });

  it('il primo avviso parte subito, gli altri nella finestra diventano uno solo alla fine, senza id se differiscono', () => {
    const visti: CambioDati[] = [];
    registraOsservatoreCambioDati(c => visti.push(c));

    notificaCambioDati(cambio('1'));
    notificaCambioDati(cambio('2'));
    notificaCambioDati(cambio('3'));
    expect(visti).toHaveLength(1);

    vi.advanceTimersByTime(FINESTRA_OSSERVATORI_MS + 10);
    expect(visti).toHaveLength(2);
    expect(visti[1].id).toBeNull();
  });

  it('GDO e tipi di dato diversi non si fondono fra loro', () => {
    const visti: CambioDati[] = [];
    registraOsservatoreCambioDati(c => visti.push(c));

    notificaCambioDati(cambio('1', 'promo', 'g1'));
    notificaCambioDati(cambio('1', 'promo', 'g2'));
    notificaCambioDati(cambio('1', 'kit', 'g1'));
    expect(visti).toHaveLength(3);
  });

  it('un osservatore che fallisce non ferma gli altri e si può togliere', () => {
    const visti: CambioDati[] = [];
    registraOsservatoreCambioDati(() => { throw new Error('boom'); });
    const togli = registraOsservatoreCambioDati(c => visti.push(c));

    notificaCambioDati(cambio('1', 'a'));
    expect(visti).toHaveLength(1);
    togli();
    notificaCambioDati(cambio('1', 'b'));
    expect(visti).toHaveLength(1);
  });

  it('senza osservatori non fa niente', () => {
    expect(() => notificaCambioDati(cambio())).not.toThrow();
  });
});
