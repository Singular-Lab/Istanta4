import { describe, expect, it } from 'vitest';
import { accentoSulBianco, BIANCO, contrasto, CONTRASTO_TESTO, fondoLeggibile, QUASI_NERO, testoSu, verso } from '../contrasto';

const TINTE = ['#ffffff', '#fff200', '#fac2e3', '#f57a14', '#ed1c24', '#777777', '#4dbd41', '#0779b6', '#572789', '#000000'];

describe('contrasto dei colori letti', () => {
  it('misura il contrasto da 1 a 21, in qualunque ordine', () => {
    expect(contrasto('#000000', BIANCO)).toBeCloseTo(21, 5);
    expect(contrasto('#ed1c24', '#ed1c24')).toBe(1);
    expect(contrasto('#fff200', '#0779b6')).toBe(contrasto('#0779b6', '#fff200'));
  });

  it('sul chiaro si scrive scuro, sullo scuro bianco', () => {
    expect(testoSu('#fff200')).toBe(QUASI_NERO);
    expect(testoSu('#0f3d6b')).toBe(BIANCO);
  });

  it.each(TINTE)('%s: sul fondo si legge il suo testo, il bianco e il quasi nero', (tinta) => {
    expect(contrasto(fondoLeggibile(tinta), testoSu(tinta))).toBeGreaterThanOrEqual(CONTRASTO_TESTO);
    expect(contrasto(fondoLeggibile(tinta, BIANCO), BIANCO)).toBeGreaterThanOrEqual(CONTRASTO_TESTO);
    expect(contrasto(fondoLeggibile(tinta, QUASI_NERO), QUASI_NERO)).toBeGreaterThanOrEqual(CONTRASTO_TESTO);
  });

  it.each(TINTE)('%s: l\'accento si legge sul bianco', (tinta) => {
    expect(contrasto(accentoSulBianco(tinta), BIANCO)).toBeGreaterThanOrEqual(CONTRASTO_TESTO);
  });

  it('un colore che si legge già non cambia', () => {
    expect(fondoLeggibile('#572789')).toBe('#572789');
    expect(accentoSulBianco('#0f3d6b')).toBe('#0f3d6b');
  });

  it('sposta un colore verso un altro, con le cifre sempre complete', () => {
    expect(verso('#000000', '#0a0a0a', 0.5)).toBe('#050505');
    expect(verso('#123456', BIANCO, 0)).toBe('#123456');
    expect(verso('#123456', BIANCO, 1)).toBe(BIANCO);
  });
});
