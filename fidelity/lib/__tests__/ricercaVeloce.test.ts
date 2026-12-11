import { describe, expect, it } from 'vitest';
import {
  LUNGHEZZA_MASSIMA_RICERCA_VELOCE,
  normalizzaTestoRicerca,
  pertinenzaRicerca,
  preparaTestoDaCercare,
  testoRicercaVeloce,
} from '../ricercaVeloce';

// Regole comuni a server e browser della ricerca veloce della barra in alto
describe('ricerca veloce: confronto del testo', () => {
  it('senza distinguere maiuscole e accenti', () => {
    expect(normalizzaTestoRicerca('Forlì')).toBe('forli');
    expect(normalizzaTestoRicerca('  PERÙ   e  Città ')).toBe('peru e citta');
    expect(pertinenzaRicerca(preparaTestoDaCercare('FORLI'), ['Forlì'])).toBe(0);
  });

  it('prima chi inizia con il testo, poi chi lo contiene, poi chi ha tutte le parole; altrimenti nessuna corrispondenza', () => {
    const cercato = preparaTestoDaCercare('superstore emilia');

    expect(pertinenzaRicerca(cercato, ['Superstore Emilia'])).toBe(0);
    expect(pertinenzaRicerca(cercato, ['P2620 Natale, Volantino, Superstore Emilia'])).toBe(1);
    expect(pertinenzaRicerca(cercato, ['Emilia', 'Superstore'])).toBe(2);
    expect(pertinenzaRicerca(cercato, ['Superstore Toscana'])).toBeNull();
    expect(pertinenzaRicerca(cercato, [null, undefined, ' '])).toBeNull();
  });

  it('il testo della richiesta: solo stringhe, senza spazi ai lati, troncato alla lunghezza massima', () => {
    expect(testoRicercaVeloce('  natale  ')).toBe('natale');
    expect(testoRicercaVeloce(['natale'])).toBe('');
    expect(testoRicercaVeloce(undefined)).toBe('');
    expect(testoRicercaVeloce('a'.repeat(250))).toHaveLength(LUNGHEZZA_MASSIMA_RICERCA_VELOCE);
  });
});
