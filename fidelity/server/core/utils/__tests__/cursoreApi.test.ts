import { describe, expect, it } from 'vitest';
import { creaCursore, improntaRichiesta, jsonStabile, leggiCursore } from '../cursoreApi';
import { etagDi, corrisponde } from '../etagApi';

// Cursore (posizione + impronta della richiesta, firmato) ed ETag delle risposte.

const SEGRETO = 'segreto-di-prova';

describe('jsonStabile e improntaRichiesta', () => {
  it('le chiavi in ordine diverso danno la stessa impronta; un valore diverso, un\'altra', () => {
    expect(jsonStabile({ b: 1, a: { d: 1, c: 2 } })).toBe(jsonStabile({ a: { c: 2, d: 1 }, b: 1 }));
    expect(improntaRichiesta({ a: 1, b: [1, 2] })).toBe(improntaRichiesta({ b: [1, 2], a: 1 }));
    expect(improntaRichiesta({ a: 1 })).not.toBe(improntaRichiesta({ a: 2 }));
  });
});

describe('cursore', () => {
  const h = improntaRichiesta({ dato: 'volantini' });

  it('restituisce la posizione per la stessa richiesta', () => {
    expect(leggiCursore(creaCursore(50, h, SEGRETO), h, SEGRETO)).toBe(50);
    expect(leggiCursore(creaCursore(0, h, SEGRETO), h, SEGRETO)).toBe(0);
  });

  it('non vale per un\'altra richiesta, con un altro segreto o alterato', () => {
    const c = creaCursore(50, h, SEGRETO);
    expect(() => leggiCursore(c, improntaRichiesta({ dato: 'altro' }), SEGRETO)).toThrow(/non è valido/);
    expect(() => leggiCursore(c, h, 'altro-segreto')).toThrow(/non è valido/);
    const [corpo, firma] = c.split('.');
    const alterato = Buffer.from(JSON.stringify({ p: 9999, h }), 'utf8').toString('base64url');
    expect(() => leggiCursore(`${alterato}.${firma}`, h, SEGRETO)).toThrow(/non è valido/);
    expect(() => leggiCursore(`${corpo}.`, h, SEGRETO)).toThrow();
    expect(() => leggiCursore('spazzatura', h, SEGRETO)).toThrow();
  });

  it('l\'errore ha il suo codice stabile', () => {
    expect(() => leggiCursore('x.y', h, SEGRETO)).toThrowError(expect.objectContaining({ codice: 'CURSORE_NON_VALIDO', httpStatus: 400, parametro: 'cursore' }));
  });
});

describe('ETag', () => {
  const base = { success: true, dato: 'volantini', totale: 2, dati: [{ id: 'a' }, { id: 'b' }], aggiornato_il: '2026-11-30T10:00:00Z', timestamp: '2026-11-30T10:00:01Z' };

  it('non cambia con aggiornato_il e timestamp, cambia se cambia il contenuto', () => {
    expect(etagDi(base)).toBe(etagDi({ ...base, aggiornato_il: 'altro', timestamp: 'altro' }));
    expect(etagDi(base)).not.toBe(etagDi({ ...base, dati: [{ id: 'a' }] }));
    expect(etagDi(base)).toMatch(/^W\/"[0-9a-f]{32}"$/);
  });

  it('corrisponde a If-None-Match, anche con più valori, debole o *', () => {
    const e = etagDi(base);
    expect(corrisponde(e, e)).toBe(true);
    expect(corrisponde(`"altro", ${e}`, e)).toBe(true);
    expect(corrisponde(e.replace('W/', ''), e)).toBe(true);
    expect(corrisponde('*', e)).toBe(true);
    expect(corrisponde('"altro"', e)).toBe(false);
    expect(corrisponde(undefined, e)).toBe(false);
  });
});
