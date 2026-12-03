import { describe, expect, it } from 'vitest';
import { nomeVolantino } from '../insightVolantino/nome';

// Spec insight-volantino "Nome leggibile del volantino" e interfaccia-operatore "Testi senza caratteri tipografici"
describe('nome leggibile del volantino', () => {
  it('insegna e area separate da uno spazio, senza caratteri tipografici', () => {
    const nome = nomeVolantino({ insegna: 'Conad', area: 'Emilia', promo: 'P2620' });
    expect(nome).toBe('Conad Emilia');
    expect(nome).not.toMatch(/[·•–—]/u);
  });

  it('solo una delle due quando manca l\'altra, senza separatori in più', () => {
    expect(nomeVolantino({ insegna: 'Superstore', area: '  ', promo: 'P2620' })).toBe('Superstore');
    expect(nomeVolantino({ insegna: null, area: 'Liguria' })).toBe('Liguria');
  });

  it('senza insegna né area il nome della promozione, altrimenti null', () => {
    expect(nomeVolantino({ insegna: null, area: undefined, promo: ' Volantino di Natale ' })).toBe('Volantino di Natale');
    expect(nomeVolantino({})).toBeNull();
  });
});
