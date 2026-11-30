import { describe, expect, it } from 'vitest';
import { risolviParametri, type ParametroDato } from '../parametriApi';

// Parametri dei dati delle API: li manda chi chiama a ogni richiesta (spec fidelity/api-per-gdo).

const schema: ParametroDato[] = [
  { nome: 'periodo', tipo: 'testo', titolo: 'Periodo', descrizione: '', valori: ['attivi', 'storico'], predefinito: 'attivi' },
  { nome: 'idKit', tipo: 'testo', titolo: 'Volantino', descrizione: '', obbligatorio: true },
  { nome: 'anno', tipo: 'intero', titolo: 'Anno', descrizione: '' },
  { nome: 'template', tipo: 'elenco', titolo: 'Template', descrizione: '' },
  { nome: 'filtri', tipo: 'filtri', titolo: 'Filtri', descrizione: '' },
  { nome: 'attivo', tipo: 'booleano', titolo: 'Attivo', descrizione: '' },
];

describe('risolviParametri', () => {
  it('usa il valore predefinito e quello della chiamata, portato al suo tipo', () => {
    expect(risolviParametri(schema, { idKit: 'k1', anno: '2026', template: 'a, b', attivo: 'true' })).toEqual({
      periodo: 'attivi', idKit: 'k1', anno: 2026, template: ['a', 'b'], attivo: true,
    });
  });

  it('un obbligatorio senza valore dà errore che dice quale', () => {
    expect(() => risolviParametri(schema, {})).toThrow(/Manca il parametro idKit/);
    expect(() => risolviParametri(schema, { idKit: '' })).toThrow(/Manca il parametro idKit/);
  });

  it('rifiuta parametri sconosciuti, valori fuori elenco e tipi sbagliati', () => {
    expect(() => risolviParametri(schema, { idKit: 'k', boh: 1 })).toThrow(/Parametro sconosciuto: boh/);
    expect(() => risolviParametri(schema, { idKit: 'k', periodo: 'sempre' })).toThrow(/uno fra: attivi, storico/);
    expect(() => risolviParametri(schema, { idKit: 'k', anno: 'x' })).toThrow(/numero intero/);
    expect(() => risolviParametri(schema, { idKit: 'k', attivo: 'forse' })).toThrow(/true o false/);
  });

  it('i filtri arrivano come JSON o come elenco e si controllano', () => {
    const filtri = [[{ field: 'a', operator: 'equals', value: '1' }]];
    expect(risolviParametri(schema, { idKit: 'k', filtri: JSON.stringify(filtri) }).filtri).toEqual(filtri);
    expect(() => risolviParametri(schema, { idKit: 'k', filtri: '{non json' })).toThrow(/JSON/);
    expect(() => risolviParametri(schema, { idKit: 'k', filtri: [[{ field: 'a', operator: 'boh', value: '1' }]] })).toThrow(/operatore/);
  });
});
