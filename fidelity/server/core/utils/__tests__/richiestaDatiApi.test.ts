import { describe, expect, it } from 'vitest';
import { datoDelCatalogo, type DatoApi } from '../catalogoDatiApi';
import { leggiRichiesta, validaRichiesta } from '../richiestaDatiApi';

// La richiesta a un dato: chi chiama decide tutto, niente è salvato (spec fidelity/api-per-gdo).

const volantini = datoDelCatalogo('volantini')!;
const prodotti = datoDelCatalogo('prodotti_volantino')!;
const puntiVendita = datoDelCatalogo('punti_vendita')!;
const sintesi = datoDelCatalogo('sintesi_volantino')!;
/** I dati con validità si leggono solo per date: dove il test non le indica, valgono queste. */
const DATE = { valida_dal: '2026-01-01', valida_al: '2026-12-31' };
const conDate = (indirizzo: unknown, dato: DatoApi) => (dato.validita ? { ...DATE, ...(indirizzo as object) } : indirizzo);
const richiesta = (corpo: unknown, indirizzo: unknown = {}, dato = volantini) => validaRichiesta(leggiRichiesta(corpo, conDate(indirizzo, dato)), dato);

describe('leggiRichiesta', () => {
  it('unisce corpo e indirizzo: le chiavi del dato nell\'indirizzo diventano parametri, campi è un elenco con le virgole', () => {
    const r = leggiRichiesta({ parametri: { cerca: 'a' }, campi: ['x'] }, { valida_dal: 'oggi', campi: 'id, codice', pagina: '2' });
    expect(r.parametri).toEqual({ cerca: 'a', valida_dal: 'oggi' });
    expect(r.campi).toEqual(['id', 'codice']);
    expect(r.pagina).toBe('2');
  });

  it('un corpo che non è un oggetto vale vuoto', () => {
    expect(leggiRichiesta(undefined, {}).parametri).toEqual({});
    expect(leggiRichiesta([1, 2], null).parametri).toEqual({});
  });
});

describe('validaRichiesta', () => {
  it('senza campi escono tutti quelli del catalogo, nella loro posizione annidata', () => {
    const r = richiesta({});
    expect(r.campi).toHaveLength(volantini.campi.length);
    expect(r.campi.find(c => c.sorgente === 'promozione.nome')?.destinazione).toEqual(['promozione', 'nome']);
    expect(r.righe_per_pagina).toBe(100);
    expect(r.parametri).toEqual(DATE);
  });

  it('senza campi i campi a richiesta restano fuori', () => {
    expect(richiesta({ parametri: { id_volantino: 'k' } }, {}, prodotti).campi.map(c => c.sorgente)).not.toContain('dati_installazione');
    expect(richiesta({}, {}, puntiVendita).campi.map(c => c.sorgente)).not.toContain('dati_installazione');
    expect(richiesta({ campi: ['nome', 'dati_installazione'] }, {}, puntiVendita).campi.map(c => c.sorgente)).toContain('dati_installazione');
  });

  it('un campo indicato esce annidato; con come esce piatto con quel nome; i calcolati si sommano', () => {
    const r = richiesta({
      campi: ['codice', 'promozione.nome', { campo: 'area.nome', come: 'area' }],
      calcolati: [{ come: 'codice_maiuscolo', funzione: 'maiuscolo', argomenti: [{ campo: 'codice' }] }],
      ordina_per: 'promozione.nome', ordine: 'desc', righe_per_pagina: 20,
    });
    expect(r.campi).toEqual([
      { sorgente: 'codice', destinazione: ['codice'] },
      { sorgente: 'promozione.nome', destinazione: ['promozione', 'nome'] },
      { sorgente: 'area.nome', destinazione: ['area'] },
    ]);
    expect(r.calcolati).toHaveLength(1);
    expect(r).toMatchObject({ ordina_per: 'promozione.nome', ordine: 'desc', righe_per_pagina: 20 });
  });

  it('un oggetto chiesto intero esce con tutti i suoi campi del catalogo, anche rinominato', () => {
    expect(richiesta({ campi: ['promozione'] }).campi.map(c => c.destinazione.join('.'))).toEqual(
      ['promozione.id', 'promozione.nome', 'promozione.codice_iniziativa', 'promozione.valida_dal', 'promozione.valida_al']);
    expect(richiesta({ campi: [{ campo: 'area', come: 'zona' }] }).campi).toEqual([
      { sorgente: 'area.id', destinazione: ['zona', 'id'] }, { sorgente: 'area.nome', destinazione: ['zona', 'nome'] },
    ]);
  });

  it('un campo già dentro un oggetto chiesto, o un nome ripetuto, si rifiuta', () => {
    expect(() => richiesta({ campi: ['promozione', 'promozione.nome'] })).toThrow(/Il nome promozione.nome compare due volte/);
    expect(() => richiesta({ campi: [{ campo: 'id', come: 'x' }, { campo: 'codice', come: 'x' }] })).toThrow(/compare due volte/);
    expect(() => richiesta({ campi: ['area.nome', { campo: 'codice', come: 'area' }] })).toThrow(/Il campo area.nome compare due volte fra i campi restituiti: è già dentro area/);
  });

  it('bastano i calcolati, ma un elenco di campi vuoto senza calcolati si rifiuta', () => {
    const calcolati = [{ come: 'x', funzione: 'concat', argomenti: [{ valore: 'a' }, { valore: 'b' }] }];
    expect(richiesta({ campi: [], calcolati }).campi).toEqual([]);
    expect(() => richiesta({ campi: [] })).toThrow(/almeno un campo/);
  });

  it('un campo che il dato non offre si rifiuta; sotto i campi dell\'installazione se ne può chiedere uno non elencato', () => {
    expect(() => richiesta({ campi: ['segreto'] })).toThrow(/Campi disponibili/);
    expect(() => richiesta({ campi: ['promozione.segreto'] })).toThrow(/Campi disponibili/);
    expect(richiesta({ campi: ['dati_installazione.codice_pdv'] }, {}, puntiVendita).campi).toEqual([{ sorgente: 'dati_installazione.codice_pdv', destinazione: ['dati_installazione', 'codice_pdv'] }]);
    // I campi dell'installazione dei prodotti sono un elenco, non un oggetto libero
    expect(() => richiesta({ parametri: { id_volantino: 'k' }, campi: ['dati_installazione.x'] }, {}, prodotti)).toThrow(/Campi disponibili/);
  });

  it('un oggetto con i campi descritti (private_labels) esce intero, anche null; se ne può chiedere un campo, non uno che non c\'è', () => {
    const parametri = { id_volantino: 'k' };
    expect(richiesta({ parametri }, {}, sintesi).campi).toContainEqual({ sorgente: 'private_labels', destinazione: ['private_labels'] });
    expect(richiesta({ parametri, campi: ['private_labels'] }, {}, sintesi).campi).toEqual([{ sorgente: 'private_labels', destinazione: ['private_labels'] }]);
    expect(richiesta({ parametri, campi: ['private_labels.quota_spazio', { campo: 'private_labels.linee', come: 'linee' }] }, {}, sintesi).campi).toEqual([
      { sorgente: 'private_labels.quota_spazio', destinazione: ['private_labels', 'quota_spazio'] },
      { sorgente: 'private_labels.linee', destinazione: ['linee'] },
    ]);
    expect(() => richiesta({ parametri, campi: ['private_labels.segreto'] }, {}, sintesi)).toThrow(/Campi disponibili/);
  });

  it('i parametri del dato si controllano: sconosciuto, obbligatorio, tipo', () => {
    expect(() => richiesta({ parametri: { boh: 1 } })).toThrow(/Parametro sconosciuto: boh/);
    expect(() => richiesta({ parametri: { idKit: 'k' } }, {}, prodotti)).toThrow(/Parametro sconosciuto: idKit/);
    expect(() => richiesta({}, {}, prodotti)).toThrow(/Manca il parametro id_volantino/);
    expect(() => richiesta({ parametri: { valida_come: 'sempre' } })).toThrow(/uno fra/);
  });

  it('un dato con validità vuole almeno una data e non accetta il periodo', () => {
    expect(() => validaRichiesta(leggiRichiesta({}, {}), volantini)).toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } }));
    expect(validaRichiesta(leggiRichiesta({}, { valida_al: '2026-12-31' }), volantini).parametri).toEqual({ valida_al: '2026-12-31' });
    expect(() => richiesta({}, { periodo: 'attivi' })).toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'periodo' } }));
  });

  it('con i dati collegati le righe per pagina sono al massimo 50 (50 se non indicate)', () => {
    const incorpora = [{ dato: 'prodotti_volantino', parametri: { id_volantino: '{id}' } }];
    expect(richiesta({ incorpora }).righe_per_pagina).toBe(50);
    expect(richiesta({ incorpora, righe_per_pagina: 50 }).incorpora).toHaveLength(1);
    expect(() => richiesta({ incorpora, righe_per_pagina: 51 })).toThrow(/da 1 a 50/);
    expect(richiesta({ righe_per_pagina: 500 }).righe_per_pagina).toBe(500);
  });

  it('il nome di un dato collegato non può essere uno dei nomi di primo livello restituiti', () => {
    const sintesi = { dato: 'sintesi_volantino', parametri: { id_volantino: '{id}' } };
    expect(() => richiesta({ campi: ['id'], calcolati: [{ come: 'sintesi', funzione: 'concat', argomenti: [{ valore: 'a' }, { valore: 'b' }] }], incorpora: [{ ...sintesi, come: 'sintesi' }] })).toThrow(/compare due volte/);
    expect(() => richiesta({ incorpora: [{ ...sintesi, come: 'promozione' }] })).toThrow(/compare due volte/);
  });

  it('incorpora si legge dal corpo, non dall\'indirizzo', () => {
    expect(leggiRichiesta({ incorpora: [{ dato: 'prodotti_volantino' }] }, { incorpora: 'x' }).incorpora).toEqual([{ dato: 'prodotti_volantino' }]);
    expect(leggiRichiesta({}, { incorpora: 'x' }).parametri).toEqual({});
  });

  it('ordine su un nome non restituito e righe fuori misura si rifiutano', () => {
    expect(() => richiesta({ ordina_per: 'altro' })).toThrow(/ordinamento/);
    expect(() => richiesta({ campi: ['codice'], ordina_per: 'promozione.nome' })).toThrow(/ordinamento/);
    expect(() => richiesta({ righe_per_pagina: 501 })).toThrow(/righe per pagina/i);
    expect(() => richiesta({ righe_per_pagina: 0 })).toThrow(/righe per pagina/i);
  });
});
