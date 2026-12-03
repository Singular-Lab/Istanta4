import { describe, expect, it } from 'vitest';
import { LETTURE_IN_PARALLELO, MAX_INCORPORAZIONI, inParallelo, riempiModello, validaIncorpora } from '../incorporaDatiApi';

// Chiamate composite: un dato con altri dati collegati, riga per riga (spec fidelity/api-per-gdo).

const prodotti = { dato: 'prodotti_volantino', come: 'prodotti', parametri: { id_volantino: '{id}' }, campi: ['id', 'posizione.x'] };

describe('validaIncorpora', () => {
  it('accetta un dato collegato con i suoi campi annidati e dà il nome di default', () => {
    const [c] = validaIncorpora([prodotti], ['id']);
    expect(c).toMatchObject({ come: 'prodotti', uno: false, ordina_per: null });
    expect(c.campi).toEqual([{ sorgente: 'id', destinazione: ['id'] }, { sorgente: 'posizione.x', destinazione: ['posizione', 'x'] }]);
    expect(validaIncorpora([{ dato: 'confronto_edizione', parametri: { id_volantino: '{id}' }, uno: true }], [])[0]).toMatchObject({ come: 'confronto_edizione', uno: true });
    expect(validaIncorpora(undefined, [])).toEqual([]);
  });

  it('rifiuta dato fuori catalogo, parametro che il dato non ha e annidamento, indicando quale', () => {
    expect(() => validaIncorpora([{ dato: 'boh' }], [])).toThrow(/incorpora\[0\]: dato fuori catalogo/);
    expect(() => validaIncorpora([{ dato: 'insight_volantino' }], [])).toThrow(/incorpora\[0\]: dato fuori catalogo/);
    expect(() => validaIncorpora([{ ...prodotti, parametri: { idKit: '{id}' } }], [])).toThrow(/incorpora\[0\]: Parametro sconosciuto: idKit/);
    expect(() => validaIncorpora([{ ...prodotti, incorpora: [] }], [])).toThrow(/a sua volta/);
  });

  it('un dato collegato con validità vuole le date nel modello, fisse o prese dalla riga', () => {
    const pv = { dato: 'volantini_punto_vendita', parametri: { id_punto_vendita: '{id}' } };
    expect(() => validaIncorpora([pv], [])).toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } }));
    expect(() => validaIncorpora([{ ...pv, parametri: { ...pv.parametri, periodo: 'attivi' } }], [])).toThrow(/incorpora\[0\]: Parametro sconosciuto: periodo/);
    expect(validaIncorpora([{ ...pv, parametri: { ...pv.parametri, valida_al: 'oggi' } }], [])).toHaveLength(1);
    expect(validaIncorpora([{ dato: 'volantini', parametri: { id_promozione: '{id}', valida_dal: '{valida_dal}', valida_al: '{valida_al}' } }], [])).toHaveLength(1);
  });

  it('rifiuta nomi doppi o già usati dal dato principale e troppi dati collegati', () => {
    expect(() => validaIncorpora([prodotti], ['prodotti'])).toThrow(/compare due volte/);
    expect(() => validaIncorpora([prodotti, prodotti], [])).toThrow(/compare due volte/);
    expect(() => validaIncorpora(Array.from({ length: MAX_INCORPORAZIONI + 1 }, (_, i) => ({ ...prodotti, come: `x${i}` })), [])).toThrow(/Al massimo/);
    expect(() => validaIncorpora('no', [])).toThrow(/deve essere un elenco/);
  });

  it('controlla campi e ordine del dato collegato, con il suo indirizzo nell\'errore', () => {
    expect(() => validaIncorpora([{ dato: 'confronto_edizione', campi: ['x;y'] }], [])).toThrow(/incorpora\[0\]: Campo non valido/);
    expect(() => validaIncorpora([{ ...prodotti, ordina_per: 'altro' }], [])).toThrow(/incorpora\[0\]: L'ordinamento/);
    expect(() => validaIncorpora([{ dato: 'volantini_punto_vendita', parametri: { valida_dal: 'oggi' }, campi: ['segreto'] }], [])).toThrow(/incorpora\[0\]: .*Campi disponibili/);
    expect(() => validaIncorpora([{ ...prodotti, campi: ['posizione', 'posizione.x'] }], [])).toThrow(/incorpora\[0\]: Il nome posizione.x compare due volte/);
  });
});

describe('riempiModello', () => {
  const riga = { id: 'k1', promozione: { id: 'p9', nome: 'Autunno' }, vuoto: '', n: 7 };

  it('"{campo}" prende il valore com\'è, anche annidato e col suo tipo', () => {
    expect(riempiModello({ id_volantino: '{id}', id_promozione: '{promozione.id}', numero: '{n}' }, riga)).toEqual({ id_volantino: 'k1', id_promozione: 'p9', numero: 7 });
  });

  it('un testo con altro attorno ne prende il testo; un valore fisso resta com\'è', () => {
    expect(riempiModello({ cerca: 'promozione {promozione.nome} ({id})', valida_dal: 'oggi', numero: 2026 }, riga)).toEqual({ cerca: 'promozione Autunno (k1)', valida_dal: 'oggi', numero: 2026 });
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
