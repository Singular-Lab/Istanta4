import { describe, expect, it } from 'vitest';
import { catalogoDi } from '../catalogoDatiApi';
import { LETTURE_IN_PARALLELO, MAX_INCORPORAZIONI, inParallelo, riempiModello, validaIncorpora } from '../incorporaDatiApi';
import { creaFonte, datiDiProva } from './catalogoDiProva';

// Chiamate composite: un dato con altri dati collegati, riga per riga (spec fidelity/api-per-gdo).

const catalogo = catalogoDi(datiDiProva(creaFonte()));
const valida = (grezzo: unknown, nomi: string[] = []) => validaIncorpora(grezzo, nomi, catalogo);
const dettagli = { dato: 'dettagli', come: 'righe', parametri: { id_elemento: '{id}' }, campi: ['id', 'posizione.x'] };

describe('validaIncorpora', () => {
  it('accetta un dato collegato con i suoi campi annidati e dà il nome di default', () => {
    const [c] = valida([dettagli], ['id']);
    expect(c).toMatchObject({ come: 'righe', uno: false, ordina_per: null });
    expect(c.dato.codice).toBe('dettagli');
    expect(c.campi).toEqual([{ sorgente: 'id', destinazione: ['id'] }, { sorgente: 'posizione.x', destinazione: ['posizione', 'x'] }]);
    expect(valida([{ dato: 'scheda', parametri: { id_elemento: '{id}' }, uno: true }])[0]).toMatchObject({ come: 'scheda', uno: true });
    expect(valida(undefined)).toEqual([]);
  });

  it('rifiuta dato fuori catalogo, parametro che il dato non ha e annidamento, indicando quale', () => {
    expect(() => valida([{ dato: 'boh' }])).toThrow(/incorpora\[0\]: dato fuori catalogo/);
    expect(() => validaIncorpora([dettagli], [], [])).toThrow(/incorpora\[0\]: dato fuori catalogo/);
    expect(() => valida([{ ...dettagli, parametri: { idElemento: '{id}' } }])).toThrow(/incorpora\[0\]: Parametro sconosciuto: idElemento/);
    expect(() => valida([{ ...dettagli, incorpora: [] }])).toThrow(/a sua volta/);
  });

  it('un dato collegato con validità vuole le date nel modello, fisse o prese dalla riga', () => {
    const eventi = { dato: 'eventi', parametri: { luogo: '{id}' } };
    expect(() => valida([eventi])).toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } }));
    expect(() => valida([{ ...eventi, parametri: { ...eventi.parametri, periodo: 'attivi' } }])).toThrow(/incorpora\[0\]: Parametro sconosciuto: periodo/);
    expect(valida([{ ...eventi, parametri: { ...eventi.parametri, valida_al: 'oggi' } }])).toHaveLength(1);
    expect(valida([{ dato: 'elementi', parametri: { cerca: '{codice}', valida_dal: '{periodo.dal}', valida_al: '{periodo.al}' } }])).toHaveLength(1);
  });

  it('rifiuta nomi doppi o già usati dal dato principale e troppi dati collegati', () => {
    expect(() => valida([dettagli], ['righe'])).toThrow(/compare due volte/);
    expect(() => valida([dettagli, dettagli])).toThrow(/compare due volte/);
    expect(() => valida(Array.from({ length: MAX_INCORPORAZIONI + 1 }, (_, i) => ({ ...dettagli, come: `x${i}` })))).toThrow(/Al massimo/);
    expect(() => valida('no')).toThrow(/deve essere un elenco/);
  });

  it('controlla campi e ordine del dato collegato, con il suo indirizzo nell\'errore', () => {
    expect(() => valida([{ dato: 'scheda', campi: ['x;y'] }])).toThrow(/incorpora\[0\]: Campo non valido/);
    expect(() => valida([{ ...dettagli, ordina_per: 'altro' }])).toThrow(/incorpora\[0\]: L'ordinamento/);
    expect(() => valida([{ dato: 'eventi', parametri: { valida_dal: 'oggi' }, campi: ['segreto'] }])).toThrow(/incorpora\[0\]: .*Campi disponibili/);
    expect(() => valida([{ ...dettagli, campi: ['posizione', 'posizione.x'] }])).toThrow(/incorpora\[0\]: Il nome posizione.x compare due volte/);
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
