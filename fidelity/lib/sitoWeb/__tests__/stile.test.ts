import { describe, expect, it } from 'vitest';
import { stileCompleto } from '../stile';
import { STILE_PREDEFINITO, type StileConLogo } from '../tipi';

const LOGO = { id: '7f4c2b1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f', guid: '1a2b3c4d-1d2a-4c3b-9e8f-0a1b2c3d4e5f' };
const PARTENZA = { ...STILE_PREDEFINITO, fascia: 'arco', accento: '#f26018' } as const;

describe('stile completo', () => {
  it.each([null, undefined, {}])('senza uno stile salvato (%o) valgono i valori della GDO, senza immagini', (salvato) => {
    expect(stileCompleto(salvato, PARTENZA)).toEqual({ ...PARTENZA, logo: null, firma: null });
  });

  it('uno stile salvato prima di fascia, accento, motto e firma si completa', () => {
    const { fascia: _fascia, accento: _accento, motto: _motto, ...vecchio } = STILE_PREDEFINITO;
    const completo = stileCompleto({ ...vecchio, marchio: '#102030', logo: LOGO }, PARTENZA);
    // L'accento segue il marchio scelto dalla GDO, non quello di partenza
    expect(completo).toEqual({ ...vecchio, marchio: '#102030', fascia: 'arco', accento: '#102030', motto: '', logo: LOGO, firma: null });
  });

  it('uno stile completo resta com\'è', () => {
    const salvato: StileConLogo = { ...STILE_PREDEFINITO, accento: '#abcdef', fascia: 'nessuna', motto: 'Vicini a te', logo: null, firma: LOGO };
    expect(stileCompleto(salvato, PARTENZA)).toEqual(salvato);
  });
});
