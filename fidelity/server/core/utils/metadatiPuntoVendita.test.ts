import { describe, expect, it } from 'vitest';
import { CHIAVE_PRESENZE_VOLANTINI, CHIAVE_RETTIFICHE_VOLANTINI, kitRettificati, metadatiAnagrafici } from './metadatiPuntoVendita';

describe('metadati del punto vendita', () => {
  it('toglie le rettifiche del Superadmin, assenze e presenze, e lascia i codici del cliente', () => {
    const meta = {
      anacan: '004512',
      [CHIAVE_RETTIFICHE_VOLANTINI]: { 'kit-assente': true },
      [CHIAVE_PRESENZE_VOLANTINI]: { 'kit-presente': true },
    };
    expect(metadatiAnagrafici(meta)).toEqual({ anacan: '004512' });
    expect(meta).toHaveProperty(CHIAVE_PRESENZE_VOLANTINI);
  });

  it('senza rettifiche restituisce i meta come sono', () => {
    const meta = { anacan: '004512' };
    expect(metadatiAnagrafici(meta)).toBe(meta);
    expect(metadatiAnagrafici(null)).toBeUndefined();
  });

  it('i kit rettificati sono solo quelli segnati assenti', () => {
    const meta = {
      [CHIAVE_RETTIFICHE_VOLANTINI]: { 'kit-assente': true },
      [CHIAVE_PRESENZE_VOLANTINI]: { 'kit-presente': true },
    };
    expect([...kitRettificati(meta)]).toEqual(['kit-assente']);
  });
});
