import { describe, expect, it } from 'vitest';
import { datoDelCatalogo } from '../catalogoDatiApi';
import { leggiRichiesta, validaRichiesta } from '../richiestaDatiApi';

// La richiesta a un dato: chi chiama decide tutto, niente è salvato (spec fidelity/api-per-gdo).

const volantini = datoDelCatalogo('volantini')!;
const prodotti = datoDelCatalogo('prodotti')!;
const richiesta = (corpo: unknown, indirizzo: unknown = {}, dato = volantini) => validaRichiesta(leggiRichiesta(corpo, indirizzo), dato);

describe('leggiRichiesta', () => {
  it('unisce corpo e indirizzo: le chiavi del dato nell\'indirizzo diventano parametri, campi è un elenco con le virgole', () => {
    const r = leggiRichiesta({ parametri: { cerca: 'a' }, campi: ['x'] }, { periodo: 'storico', campi: 'id, titolo', pagina: '2' });
    expect(r.parametri).toEqual({ cerca: 'a', periodo: 'storico' });
    expect(r.campi).toEqual(['id', 'titolo']);
    expect(r.pagina).toBe('2');
  });

  it('un corpo che non è un oggetto vale vuoto', () => {
    expect(leggiRichiesta(undefined, {}).parametri).toEqual({});
    expect(leggiRichiesta([1, 2], null).parametri).toEqual({});
  });
});

describe('validaRichiesta', () => {
  it('senza campi escono tutti quelli del catalogo, con il nome di default', () => {
    const r = richiesta({});
    expect(r.campi).toHaveLength(volantini.campi.length);
    expect(r.campi.find(c => c.campo === 'promo.nome')?.come).toBe('promo_nome');
    expect(r.righe_per_pagina).toBe(100);
    expect(r.parametri).toEqual({});
  });

  it('campi indicati, anche rinominati, e calcolati; l\'ordine usa un nome restituito', () => {
    const r = richiesta({
      campi: ['titolo', { campo: 'promo.nome', come: 'promozione' }],
      calcolati: [{ come: 'titolo_maiuscolo', funzione: 'maiuscolo', argomenti: [{ campo: 'titolo' }] }],
      ordina_per: 'promozione', ordine: 'desc', righe_per_pagina: 20,
    });
    expect(r.campi).toEqual([{ campo: 'titolo', come: 'titolo' }, { campo: 'promo.nome', come: 'promozione' }]);
    expect(r.calcolati).toHaveLength(1);
    expect(r).toMatchObject({ ordina_per: 'promozione', ordine: 'desc', righe_per_pagina: 20 });
  });

  it('bastano i calcolati, ma un elenco di campi vuoto senza calcolati si rifiuta', () => {
    const calcolati = [{ come: 'x', funzione: 'concat', argomenti: [{ valore: 'a' }, { valore: 'b' }] }];
    expect(richiesta({ campi: [], calcolati }).campi).toEqual([]);
    expect(() => richiesta({ campi: [] })).toThrow(/almeno un campo/);
  });

  it('un dato con campi fissi rifiuta un campo che non offre; uno con campi liberi lo accetta', () => {
    expect(() => richiesta({ campi: ['segreto'] })).toThrow(/Campi disponibili/);
    const r = richiesta({ parametri: { template: ['t1'] }, campi: ['dataFields.prezzo'] }, {}, prodotti);
    expect(r.campi).toEqual([{ campo: 'dataFields.prezzo', come: 'dataFields_prezzo' }]);
  });

  it('i parametri del dato si controllano: sconosciuto, obbligatorio, tipo', () => {
    expect(() => richiesta({ parametri: { boh: 1 } })).toThrow(/Parametro sconosciuto: boh/);
    expect(() => richiesta({}, {}, prodotti)).toThrow(/Manca il parametro template/);
    expect(() => richiesta({ parametri: { periodo: 'sempre' } })).toThrow(/uno fra/);
  });

  it('con i dati collegati le righe per pagina sono al massimo 50 (50 se non indicate)', () => {
    const incorpora = [{ dato: 'insight_volantino', parametri: { idKit: '{id}' } }];
    expect(richiesta({ incorpora }).righe_per_pagina).toBe(50);
    expect(richiesta({ incorpora, righe_per_pagina: 50 }).incorpora).toHaveLength(1);
    expect(() => richiesta({ incorpora, righe_per_pagina: 51 })).toThrow(/da 1 a 50/);
    expect(richiesta({ righe_per_pagina: 500 }).righe_per_pagina).toBe(500);
  });

  it('il nome di un dato collegato non può essere uno dei campi restituiti', () => {
    expect(() => richiesta({ campi: ['id'], calcolati: [{ come: 'insight', funzione: 'concat', argomenti: [{ valore: 'a' }, { valore: 'b' }] }], incorpora: [{ dato: 'insight_volantino', come: 'insight', parametri: { idKit: '{id}' } }] })).toThrow(/compare due volte/);
  });

  it('incorpora si legge dal corpo, non dall\'indirizzo', () => {
    expect(leggiRichiesta({ incorpora: [{ dato: 'insight_volantino' }] }, { incorpora: 'x' }).incorpora).toEqual([{ dato: 'insight_volantino' }]);
    expect(leggiRichiesta({}, { incorpora: 'x' }).parametri).toEqual({});
  });

  it('ordine su un nome non restituito, righe fuori misura e nomi doppi si rifiutano', () => {
    expect(() => richiesta({ ordina_per: 'altro' })).toThrow(/ordinamento/);
    expect(() => richiesta({ righe_per_pagina: 501 })).toThrow(/righe per pagina/i);
    expect(() => richiesta({ righe_per_pagina: 0 })).toThrow(/righe per pagina/i);
    expect(() => richiesta({ campi: [{ campo: 'id', come: 'x' }, { campo: 'titolo', come: 'x' }] })).toThrow(/due volte/);
  });
});
