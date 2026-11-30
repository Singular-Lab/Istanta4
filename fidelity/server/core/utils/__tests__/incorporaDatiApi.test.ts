import { describe, expect, it } from 'vitest';
import { LETTURE_IN_PARALLELO, MAX_INCORPORAZIONI, inParallelo, riempiModello, validaIncorpora } from '../incorporaDatiApi';

// Chiamate composite: un dato con altri dati collegati, riga per riga (spec fidelity/api-per-gdo).

const insight = { dato: 'insight_volantino', come: 'insight', parametri: { idKit: '{id}' }, campi: ['id', 'posizione.pag'] };

describe('validaIncorpora', () => {
  it('accetta un dato collegato con i suoi campi e dà il nome di default', () => {
    const [c] = validaIncorpora([insight, ], ['id']).slice(0, 1);
    expect(c).toMatchObject({ come: 'insight', uno: false, ordina_per: null });
    expect(c.campi).toEqual([{ campo: 'id', come: 'id' }, { campo: 'posizione.pag', come: 'posizione_pag' }]);
    expect(validaIncorpora([{ dato: 'confronto_edizione', parametri: { idKit: '{id}' }, uno: true }], [])[0]).toMatchObject({ come: 'confronto_edizione', uno: true });
    expect(validaIncorpora(undefined, [])).toEqual([]);
  });

  it('rifiuta dato fuori catalogo, parametro che il dato non ha e annidamento, indicando quale', () => {
    expect(() => validaIncorpora([{ dato: 'boh' }], [])).toThrow(/incorpora\[0\]: dato fuori catalogo/);
    expect(() => validaIncorpora([{ ...insight, parametri: { idPromo: '{id}' } }], [])).toThrow(/incorpora\[0\]: Parametro sconosciuto: idPromo/);
    expect(() => validaIncorpora([{ ...insight, incorpora: [] }], [])).toThrow(/a sua volta/);
  });

  it('rifiuta nomi doppi o già usati dal dato principale e troppi dati collegati', () => {
    expect(() => validaIncorpora([insight], ['insight'])).toThrow(/compare due volte/);
    expect(() => validaIncorpora([insight, insight], [])).toThrow(/compare due volte/);
    expect(() => validaIncorpora(Array.from({ length: MAX_INCORPORAZIONI + 1 }, (_, i) => ({ ...insight, come: `x${i}` })), [])).toThrow(/Al massimo/);
    expect(() => validaIncorpora('no', [])).toThrow(/deve essere un elenco/);
  });

  it('controlla campi e ordine del dato collegato, con il suo indirizzo nell\'errore', () => {
    expect(() => validaIncorpora([{ dato: 'confronto_edizione', campi: ['x;y'] }], [])).toThrow(/incorpora\[0\]: Campo non valido/);
    expect(() => validaIncorpora([{ ...insight, ordina_per: 'altro' }], [])).toThrow(/incorpora\[0\]: L'ordinamento/);
    expect(() => validaIncorpora([{ dato: 'volantini_punto_vendita', campi: ['segreto'] }], [])).toThrow(/Campi disponibili/);
  });
});

describe('riempiModello', () => {
  const riga = { id: 'k1', promo: { id: 'p9', nome: 'Autunno' }, vuoto: '', n: 7 };

  it('"{campo}" prende il valore com\'è, anche annidato e col suo tipo', () => {
    expect(riempiModello({ idKit: '{id}', idPromo: '{promo.id}', numero: '{n}' }, riga)).toEqual({ idKit: 'k1', idPromo: 'p9', numero: 7 });
  });

  it('un testo con altro attorno ne prende il testo; un valore fisso resta com\'è', () => {
    expect(riempiModello({ cerca: 'promo {promo.nome} ({id})', periodo: 'storico', anno: 2026 }, riga)).toEqual({ cerca: 'promo Autunno (k1)', periodo: 'storico', anno: 2026 });
  });

  it('un valore che resta vuoto si toglie: campo mancante, nullo o vuoto', () => {
    expect(riempiModello({ a: '{non.c.e}', b: '{vuoto}', c: '{id}' }, { ...riga, nullo: null })).toEqual({ c: 'k1' });
    expect(riempiModello({ a: '{nullo}' }, { nullo: null })).toEqual({});
  });

  it('non legge dal prototipo', () => {
    expect(riempiModello({ a: '{constructor}', b: '{__proto__.x}' }, {})).toEqual({});
  });
});

describe('inParallelo', () => {
  it('mantiene l\'ordine dei risultati e non supera il numero di letture insieme', async () => {
    let attive = 0;
    let massimo = 0;
    const compiti = Array.from({ length: 12 }, (_, i) => async () => {
      attive += 1;
      massimo = Math.max(massimo, attive);
      await new Promise(r => setTimeout(r, 2));
      attive -= 1;
      return i;
    });
    expect(await inParallelo(compiti)).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(massimo).toBeLessThanOrEqual(LETTURE_IN_PARALLELO);
    expect(massimo).toBeGreaterThan(1);
  });

  it('senza compiti non fa niente e un errore si propaga', async () => {
    expect(await inParallelo([])).toEqual([]);
    await expect(inParallelo([async () => { throw new Error('boom'); }])).rejects.toThrow('boom');
  });
});
