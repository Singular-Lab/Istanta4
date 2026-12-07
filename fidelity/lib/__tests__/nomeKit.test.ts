import { describe, expect, it } from 'vitest';
import { etichettaTipoKit, nomeKit, nomeKitConPromo, nomeKitOTitolo } from '../produzione/nomeKit';

const TITOLO = 'VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY';

// Spec interfaccia-operatore "Nome leggibile del kit di lavorazione" e "Testi senza caratteri tipografici"
describe('nome leggibile del kit di lavorazione', () => {
  it('formato, poi insegna e area separate da uno spazio, con le parti separate da una virgola', () => {
    const nome = nomeKit({ formato: 'Volantino', insegna: 'Superstore', area: 'Emilia' });
    expect(nome).toBe('Volantino, Superstore Emilia');
    expect(nome).not.toMatch(/[·•–—«»“”]/u);
  });

  it('una parte che manca si omette senza separatori in più', () => {
    expect(nomeKit({ formato: ' ', insegna: 'Superstore', area: 'Emilia' })).toBe('Superstore Emilia');
    expect(nomeKit({ formato: 'Locandina A3', insegna: null, area: 'Emilia' })).toBe('Locandina A3, Emilia');
    expect(nomeKit({ formato: 'Volantino' })).toBe('Volantino');
  });

  it('senza formato, insegna e area non c\'e\' un nome', () => {
    expect(nomeKit({})).toBeNull();
    expect(nomeKit({ formato: ' ', insegna: '', area: null })).toBeNull();
  });

  it('fuori dalla promozione il nome e\' preceduto dalla promozione', () => {
    expect(nomeKitConPromo({ promo: 'P2620 Natale', formato: 'Volantino', insegna: 'Superstore', area: 'Emilia', titolo: TITOLO }))
      .toBe('P2620 Natale, Volantino, Superstore Emilia');
  });

  it('fuori dalla promozione, senza nomi, la promozione e il titolo tecnico; senza promozione il solo nome', () => {
    expect(nomeKitConPromo({ promo: 'P2620 Natale', titolo: TITOLO })).toBe(`P2620 Natale, ${TITOLO}`);
    expect(nomeKitConPromo({ formato: 'Volantino', insegna: 'Superstore', area: 'Emilia', titolo: TITOLO })).toBe('Volantino, Superstore Emilia');
    expect(nomeKitConPromo({})).toBeNull();
  });

  it('da mostrare: il nome leggibile, altrimenti il titolo tecnico, altrimenti il predefinito', () => {
    expect(nomeKitOTitolo({ formato: 'Volantino', insegna: 'Superstore', area: 'Emilia', titolo: TITOLO })).toBe('Volantino, Superstore Emilia');
    expect(nomeKitOTitolo({ titolo: TITOLO })).toBe(TITOLO);
    expect(nomeKitOTitolo({}, 'Kit manuale')).toBe('Kit manuale');
  });
});

describe('tipo del kit in parole', () => {
  it('i tre tipi in parole, un valore sconosciuto com\'e\', niente tipo null', () => {
    expect(etichettaTipoKit('AUTOMATICO')).toBe('Automatico');
    expect(etichettaTipoKit('SEMI_AUTOMATICO')).toBe('Semi-automatico');
    expect(etichettaTipoKit('MANUALE')).toBe('Manuale');
    expect(etichettaTipoKit('ALTRO')).toBe('ALTRO');
    expect(etichettaTipoKit(undefined)).toBeNull();
    expect(etichettaTipoKit(' ')).toBeNull();
  });
});
