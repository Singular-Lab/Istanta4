import { describe, expect, it } from 'vitest';
import { DATI_API_CONADCNO } from '../../agenzia_lib/conadcno/dati-api';
import { catalogoDi, datoDi, type DatoApi } from '../catalogoDatiApi';
import { interfacciaChiesta, leggiRichiesta, validaRichiesta } from '../richiestaDatiApi';
import { creaFonte, datiDiProva } from './catalogoDiProva';

// La richiesta a un dato: chi chiama decide tutto, niente è salvato (spec fidelity/api-per-gdo).

const catalogo = catalogoDi(datiDiProva(creaFonte()));
const elementi = datoDi(catalogo, 'elementi')!;
const dettagli = datoDi(catalogo, 'dettagli')!;
const costosi = datoDi(catalogo, 'costosi')!;
/** I dati con validità si leggono solo per date: dove il test non le indica, valgono queste. */
const DATE = { valida_dal: '2026-01-01', valida_al: '2026-12-31' };
const conDate = (indirizzo: unknown, dato: DatoApi) => (dato.validita ? { ...DATE, ...(indirizzo as object) } : indirizzo);
const richiesta = (corpo: unknown, indirizzo: unknown = {}, dato = elementi) => validaRichiesta(leggiRichiesta(corpo, conDate(indirizzo, dato)), dato, catalogo);
const PARAMETRI_DETTAGLI = { id_elemento: 'e1' };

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

  it('incorpora si legge dal corpo, non dall\'indirizzo', () => {
    expect(leggiRichiesta({ incorpora: [{ dato: 'dettagli' }] }, { incorpora: 'x' }).incorpora).toEqual([{ dato: 'dettagli' }]);
    expect(leggiRichiesta({}, { incorpora: 'x' }).parametri).toEqual({});
  });
});

describe('validaRichiesta', () => {
  it('senza campi escono tutti quelli del catalogo tranne quelli a richiesta, nella loro posizione annidata, e quelli dell\'installazione', () => {
    const r = richiesta({});
    expect(r.campi).toHaveLength(elementi.campi.length);
    expect(r.liberi).toBe(true);
    expect(richiesta({ campi: ['codice'] }).liberi).toBe(false);
    expect(richiesta({ parametri: PARAMETRI_DETTAGLI }, {}, dettagli).liberi).toBe(false);
    expect(r.campi.find(c => c.sorgente === 'gruppo.nome')?.destinazione).toEqual(['gruppo', 'nome']);
    expect(r.righe_per_pagina).toBe(100);
    expect(r.parametri).toEqual(DATE);
  });

  it('un campo a richiesta esce solo se indicato', () => {
    expect(richiesta({ parametri: PARAMETRI_DETTAGLI }, {}, dettagli).campi.map(c => c.sorgente)).not.toContain('nota');
    expect(richiesta({ parametri: PARAMETRI_DETTAGLI, campi: ['id', 'nota'] }, {}, dettagli).campi.map(c => c.sorgente)).toContain('nota');
  });

  it('un campo indicato esce annidato; con come esce piatto con quel nome; i calcolati si sommano', () => {
    const r = richiesta({
      campi: ['codice', 'periodo.dal', { campo: 'gruppo.nome', come: 'gruppo' }],
      calcolati: [{ come: 'codice_maiuscolo', funzione: 'maiuscolo', argomenti: [{ campo: 'codice' }] }],
      ordina_per: 'periodo.dal', ordine: 'desc', righe_per_pagina: 20,
    });
    expect(r.campi).toEqual([
      { sorgente: 'codice', destinazione: ['codice'] },
      { sorgente: 'periodo.dal', destinazione: ['periodo', 'dal'] },
      { sorgente: 'gruppo.nome', destinazione: ['gruppo'] },
    ]);
    expect(r.calcolati).toHaveLength(1);
    expect(r).toMatchObject({ ordina_per: 'periodo.dal', ordine: 'desc', righe_per_pagina: 20 });
  });

  it('un oggetto chiesto intero esce con tutti i suoi campi del catalogo, anche rinominato', () => {
    expect(richiesta({ campi: ['periodo'] }).campi.map(c => c.destinazione.join('.'))).toEqual(['periodo.dal', 'periodo.al']);
    expect(richiesta({ campi: [{ campo: 'gruppo', come: 'squadra' }] }).campi).toEqual([
      { sorgente: 'gruppo.id', destinazione: ['squadra', 'id'] }, { sorgente: 'gruppo.nome', destinazione: ['squadra', 'nome'] },
    ]);
  });

  it('un campo già dentro un oggetto chiesto, o un nome ripetuto, si rifiuta', () => {
    expect(() => richiesta({ campi: ['periodo', 'periodo.dal'] })).toThrow(/Il nome periodo.dal compare due volte/);
    expect(() => richiesta({ campi: [{ campo: 'id', come: 'x' }, { campo: 'codice', come: 'x' }] })).toThrow(/compare due volte/);
    expect(() => richiesta({ campi: ['gruppo.nome', { campo: 'codice', come: 'gruppo' }] })).toThrow(/Il campo gruppo.nome compare due volte fra i campi restituiti: è già dentro gruppo/);
  });

  it('bastano i calcolati, ma un elenco di campi vuoto senza calcolati si rifiuta', () => {
    const calcolati = [{ come: 'x', funzione: 'concat', argomenti: [{ valore: 'a' }, { valore: 'b' }] }];
    expect(richiesta({ campi: [], calcolati }).campi).toEqual([]);
    expect(() => richiesta({ campi: [] })).toThrow(/almeno un campo/);
  });

  it('un campo che il dato non offre si rifiuta; un dato con i campi dell\'installazione accetta un nome non elencato al primo livello', () => {
    expect(() => richiesta({ parametri: PARAMETRI_DETTAGLI, campi: ['segreto'] }, {}, dettagli)).toThrow(/Campi disponibili/);
    expect(() => richiesta({ campi: ['gruppo.segreto'] })).toThrow(/Campi disponibili/);
    expect(richiesta({ campi: ['codice_pdv', { campo: 'sezione', come: 'reparto_stampa' }] }).campi).toEqual([
      { sorgente: 'codice_pdv', destinazione: ['codice_pdv'], libero: true },
      { sorgente: 'sezione', destinazione: ['reparto_stampa'], libero: true },
    ]);
    expect(() => richiesta({ parametri: PARAMETRI_DETTAGLI, campi: ['posizione.z'] }, {}, dettagli)).toThrow(/Campi disponibili/);
  });

  it('senza campi si può ordinare per un campo dell\'installazione, non per uno che non esce', () => {
    expect(richiesta({ ordina_per: 'codice_pdv' }).ordina_per).toBe('codice_pdv');
    expect(() => richiesta({ campi: ['codice'], ordina_per: 'codice_pdv' })).toThrow(/ordinamento/);
    expect(() => richiesta({ parametri: PARAMETRI_DETTAGLI, ordina_per: 'segreto' }, {}, dettagli)).toThrow(/ordinamento/);
  });

  it('un oggetto con i campi descritti esce intero; se ne può chiedere un campo, non uno che non c\'è', () => {
    expect(richiesta({}).campi).toContainEqual({ sorgente: 'riepilogo', destinazione: ['riepilogo'] });
    expect(richiesta({ campi: ['riepilogo'] }).campi).toEqual([{ sorgente: 'riepilogo', destinazione: ['riepilogo'] }]);
    expect(richiesta({ campi: ['riepilogo.quota', { campo: 'riepilogo.voci', come: 'voci' }] }).campi).toEqual([
      { sorgente: 'riepilogo.quota', destinazione: ['riepilogo', 'quota'] },
      { sorgente: 'riepilogo.voci', destinazione: ['voci'] },
    ]);
    expect(() => richiesta({ campi: ['riepilogo.segreto'] })).toThrow(/Campi disponibili/);
  });

  it('i parametri del dato si controllano: sconosciuto, obbligatorio, tipo', () => {
    expect(() => richiesta({ parametri: { boh: 1 } })).toThrow(/Parametro sconosciuto: boh/);
    expect(() => richiesta({ parametri: { idElemento: 'e1' } }, {}, dettagli)).toThrow(/Parametro sconosciuto: idElemento/);
    expect(() => richiesta({}, {}, dettagli)).toThrow(/Manca il parametro id_elemento/);
    expect(() => richiesta({ parametri: { valida_come: 'sempre' } })).toThrow(/uno fra/);
  });

  it('un dato con validità vuole almeno una data e non accetta il periodo', () => {
    expect(() => validaRichiesta(leggiRichiesta({}, {}), elementi, catalogo)).toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } }));
    expect(validaRichiesta(leggiRichiesta({}, { valida_al: '2026-12-31' }), elementi, catalogo).parametri).toEqual({ valida_al: '2026-12-31' });
    expect(() => richiesta({}, { periodo: 'attivi' })).toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'periodo' } }));
  });

  it('con i dati collegati le righe per pagina sono al massimo 50 (50 se non indicate)', () => {
    const incorpora = [{ dato: 'dettagli', parametri: { id_elemento: '{id}' } }];
    expect(richiesta({ incorpora }).righe_per_pagina).toBe(50);
    expect(richiesta({ incorpora, righe_per_pagina: 50 }).incorpora).toHaveLength(1);
    expect(() => richiesta({ incorpora, righe_per_pagina: 51 })).toThrow(/da 1 a 50/);
    expect(richiesta({ righe_per_pagina: 500 }).righe_per_pagina).toBe(500);
  });

  it('i dati collegati sono quelli del catalogo dell\'installazione', () => {
    const incorpora = [{ dato: 'dettagli', parametri: { id_elemento: '{id}' } }];
    expect(() => validaRichiesta(leggiRichiesta({ incorpora }, DATE), elementi, [elementi])).toThrow(/incorpora\[0\]: dato fuori catalogo/);
  });

  it('il nome di un dato collegato non può essere uno dei nomi di primo livello restituiti', () => {
    const scheda = { dato: 'scheda', parametri: { id_elemento: '{id}' } };
    expect(() => richiesta({ campi: ['id'], calcolati: [{ come: 'scheda', funzione: 'concat', argomenti: [{ valore: 'a' }, { valore: 'b' }] }], incorpora: [{ ...scheda, come: 'scheda' }] })).toThrow(/compare due volte/);
    expect(() => richiesta({ incorpora: [{ ...scheda, come: 'gruppo' }] })).toThrow(/compare due volte/);
  });

  it('ordine su un nome non restituito e righe fuori misura si rifiutano', () => {
    // Su un dato senza campi dell'installazione: con, un nome non elencato è uno di loro (test sopra)
    expect(() => richiesta({ parametri: PARAMETRI_DETTAGLI, ordina_per: 'altro' }, {}, dettagli)).toThrow(/ordinamento/);
    expect(() => richiesta({ campi: ['codice'], ordina_per: 'periodo.dal' })).toThrow(/ordinamento/);
    expect(() => richiesta({ righe_per_pagina: 501 })).toThrow(/righe per pagina/i);
    expect(() => richiesta({ righe_per_pagina: 0 })).toThrow(/righe per pagina/i);
  });

  it('un campo calcolato dopo la pagina (una miniatura) si chiede ma non serve a ordinare', () => {
    expect(richiesta({ campi: ['id', 'immagine'] }, {}, costosi).campi.map(c => c.sorgente)).toEqual(['id', 'immagine']);
    expect(() => richiesta({ campi: ['id', 'immagine'], ordina_per: 'immagine' }, {}, costosi))
      .toThrow(expect.objectContaining({ details: expect.objectContaining({ codice: 'CAMPO_NON_VALIDO', parametro: 'ordina_per' }) }));
    expect(() => richiesta({ campi: ['id', { campo: 'immagine', come: 'foto' }], ordina_per: 'foto' }, {}, costosi)).toThrow(/ordina/);
    expect(richiesta({ ordina_per: 'id' }, {}, costosi).ordina_per).toBe('id');

    const storia = catalogoDi(DATI_API_CONADCNO)[0];
    expect(() => validaRichiesta(leggiRichiesta({ ordina_per: 'immagine_base64' }, { ean: '8001234567890' }), storia, [storia])).toThrow(/ordina/);
    expect(validaRichiesta(leggiRichiesta({ ordina_per: 'promozione.valida_dal' }, { ean: '8001234567890' }), storia, [storia]).ordina_per).toBe('promozione.valida_dal');
  });
});

describe('interfaccia dimostrativa', () => {
  const storia = catalogoDi(DATI_API_CONADCNO)[0];
  const EAN = { ean: '8001234567890' };
  const errore = (parametro: string) => expect.objectContaining({ details: { codice: 'PARAMETRO_NON_VALIDO', parametro } });

  it('interfaccia è una chiave della richiesta, nell\'indirizzo o nel corpo: non è un parametro del dato', () => {
    expect(leggiRichiesta({}, { ...EAN, interfaccia: 'true' })).toMatchObject({ parametri: EAN, interfaccia: 'true' });
    expect(leggiRichiesta({ interfaccia: true }, EAN)).toMatchObject({ parametri: EAN, interfaccia: true });
    expect(validaRichiesta(leggiRichiesta({}, { ...EAN, interfaccia: 'true' }), storia, [storia]).parametri).not.toHaveProperty('interfaccia');
  });

  it('si chiede con true o 1; senza, con false o con 0 la risposta resta il JSON', () => {
    for (const si of [true, 'true', '1']) expect(validaRichiesta(leggiRichiesta({ interfaccia: si }, EAN), storia, [storia]).interfaccia).toBe(true);
    for (const no of [undefined, false, 'false', '0', '']) expect(validaRichiesta(leggiRichiesta({ interfaccia: no }, EAN), storia, [storia]).interfaccia).toBe(false);
    expect(interfacciaChiesta(undefined)).toBe(false);
  });

  it('un altro valore è un errore su interfaccia', () => {
    expect(() => validaRichiesta(leggiRichiesta({}, { ...EAN, interfaccia: 'forse' }), storia, [storia])).toThrow(errore('interfaccia'));
    expect(() => interfacciaChiesta(2)).toThrow(errore('interfaccia'));
  });

  it('un dato senza interfaccia la rifiuta su interfaccia; senza chiederla risponde come sempre', () => {
    expect(() => richiesta({ interfaccia: true })).toThrow(errore('interfaccia'));
    expect(richiesta({ interfaccia: false }).interfaccia).toBe(false);
    expect(richiesta({}).interfaccia).toBe(false);
  });
});
