import { describe, expect, it } from 'vitest';
import { impaginaRighe, leggiPercorso, ordinaRighe, proiettaRiga, validaCampi, validaFiltri, validaSlug } from '../apiQuery';

// Regole delle query per cliente (spec fidelity/api-per-cliente): validazione, campi, impaginazione.

describe('validaCampi', () => {
  it('dà un nome in uscita ai campi senza nome', () => {
    expect(validaCampi([{ campo: 'dataFields.prezzo', come: 'prezzo' }, { campo: 'descrizione' }])).toEqual([
      { campo: 'dataFields.prezzo', come: 'prezzo' }, { campo: 'descrizione', come: 'descrizione' },
    ]);
  });

  it('rifiuta campi che puntano al prototipo o con caratteri strani', () => {
    expect(() => validaCampi([{ campo: '__proto__.x' }])).toThrow(/Campo non valido/);
    expect(() => validaCampi([{ campo: 'a;drop' }])).toThrow(/Campo non valido/);
  });

  it('rifiuta due campi con lo stesso nome in uscita', () => {
    expect(() => validaCampi([{ campo: 'a', come: 'x' }, { campo: 'b', come: 'x' }])).toThrow(/due volte/);
  });
});

describe('validaFiltri', () => {
  it('rifiuta un filtro con operatore sconosciuto', () => {
    expect(() => validaFiltri([[{ field: 'a', operator: 'boh', value: '1' }]])).toThrow(/operatore/);
  });
  it('porta i valori a testo', () => {
    expect(validaFiltri([[{ field: 'a', operator: 'equals', value: 5 }]])).toEqual([[{ field: 'a', operator: 'equals', value: '5' }]]);
  });
});

describe('validaSlug', () => {
  it('accetta minuscole, cifre e trattini; normalizza le maiuscole', () => {
    expect(validaSlug(' Conad-Sito ', 'Cliente')).toBe('conad-sito');
  });
  it('rifiuta spazi, trattini ai bordi e lunghezze fuori misura', () => {
    for (const cattivo of ['ab', '-abc', 'abc-', 'a b c', 'a'.repeat(61), 5]) {
      expect(() => validaSlug(cattivo, 'Cliente')).toThrow();
    }
  });
});

describe('proiezione dei campi', () => {
  const riga = { descrizione: 'Pasta', dataFields: { prezzo: 1.99, segreto: 'x' }, interno: 'non esce' };

  it('esce solo quello che è elencato, con il nome scelto', () => {
    const campi = [{ campo: 'dataFields.prezzo', come: 'prezzo' }, { campo: 'descrizione', come: 'descrizione' }];
    expect(proiettaRiga(riga, campi)).toEqual({ prezzo: 1.99, descrizione: 'Pasta' });
  });

  it('un campo mancante vale null', () => {
    expect(proiettaRiga(riga, [{ campo: 'dataFields.sconto', come: 'sconto' }])).toEqual({ sconto: null });
  });

  it('non legge dal prototipo', () => {
    expect(leggiPercorso({}, 'constructor')).toBeUndefined();
    expect(leggiPercorso({ a: 1 }, 'toString')).toBeUndefined();
  });
});

describe('ordinamento e impaginazione', () => {
  const righe = [{ p: '10' }, { p: '9' }, { p: null }, { p: '100' }];

  it('ordina i numeri come numeri, i vuoti in fondo', () => {
    expect(ordinaRighe(righe, 'p', 'asc').map(r => r.p)).toEqual(['9', '10', '100', null]);
    expect(ordinaRighe(righe, 'p', 'desc').map(r => r.p)).toEqual(['100', '10', '9', null]);
  });

  it('il cliente può chiedere meno righe del tetto, mai di più', () => {
    const tante = Array.from({ length: 250 }, (_, i) => i);
    expect(impaginaRighe(tante, 100, undefined, undefined).dati).toHaveLength(100);
    expect(impaginaRighe(tante, 100, 1, 10).dati).toHaveLength(10);
    expect(impaginaRighe(tante, 100, 1, 9999).righe_per_pagina).toBe(100);
    const terza = impaginaRighe(tante, 100, 3, undefined);
    expect(terza.dati).toHaveLength(50);
    expect(terza.totale_pagine).toBe(3);
  });

  it('pagina non valida: richiesta non valida', () => {
    expect(() => impaginaRighe([1], 10, 0, undefined)).toThrow(/pagina/);
    expect(() => impaginaRighe([1], 10, 'x', undefined)).toThrow(/pagina/);
  });
});
