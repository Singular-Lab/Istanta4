import { describe, expect, it } from 'vitest';
import { righeDiPiuAnni } from '../righeDegliAnni';

// Spec calendario-volantini e avanzamento-produzione: le righe sono le promozioni degli anni in vista,
// chieste un anno per volta; quelle a cavallo di Capodanno arrivano con entrambi gli anni.

describe('righe di più anni', () => {
  it("unisce le righe di più anni una volta sola, nell'ordine del confronto e a parità in quello di arrivo", () => {
    type Voce = { id: string; dal: string };
    const voce = (id: string, dal: string): Voce => ({ id, dal });
    const perInizio = (a: Voce, b: Voce) => (a.dal < b.dal ? -1 : a.dal > b.dal ? 1 : 0);
    const del2026 = [voce('autunno', '2026-10-01'), voce('natale-b', '2026-12-01'), voce('natale-a', '2026-12-01'), voce('capodanno', '2026-12-28')];
    const del2027 = [voce('capodanno', '2026-12-28'), voce('gennaio', '2027-01-04')];
    expect(righeDiPiuAnni([del2026, del2027], perInizio).map(riga => riga.id)).toEqual(['autunno', 'natale-b', 'natale-a', 'capodanno', 'gennaio']);
    expect(righeDiPiuAnni([del2027, del2026], perInizio).map(riga => riga.id)).toEqual(['autunno', 'natale-b', 'natale-a', 'capodanno', 'gennaio']);
  });
});
