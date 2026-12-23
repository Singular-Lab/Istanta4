import { describe, expect, it } from 'vitest';
import { eExportCorreggo } from '../enums';

// TASK-7761b5e1: il tipo di export Correggo si riconosce dal nome, senza spazi ai lati e senza badare alle
// maiuscole, e non dal codice: il codice e' il nome della joboption di InDesign e si puo' cambiare.
describe('eExportCorreggo', () => {
  it.each(['Correggo', 'CORREGGO', 'correggo', '  Correggo '])('il nome %j e\' Correggo', (nome) => {
    expect(eExportCorreggo(nome)).toBe(true);
  });

  it.each(['Qualita_CorreggoWEB', 'Correggo WEB', 'VOL', '', '   '])('il nome %j non e\' Correggo: uguale, non "contiene"', (nome) => {
    expect(eExportCorreggo(nome)).toBe(false);
  });

  it('senza nome non e\' Correggo', () => {
    expect(eExportCorreggo(null)).toBe(false);
    expect(eExportCorreggo(undefined)).toBe(false);
  });
});
