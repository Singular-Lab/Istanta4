import { describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '../../../../lib/errors';
import { CATALOGO_DATI_API, MAX_RIGHE_LETTE, campiUrlDi, datoDelCatalogo, descrivi, giorno, urlCompleto, type SorgentiDati } from '../catalogoDatiApi';

// Catalogo dei dati delle API (spec fidelity/api-per-gdo): ogni dato legge dai servizi di visualizzazione e
// traduce la loro forma interna nella forma comune (snake_case, volantino/promozione, annidata, null).

const sorgenti = (parziale: Partial<SorgentiDati> = {}): SorgentiDati => ({
  consultazione: {
    getVolantini: vi.fn(async () => ({ kit: [], totale: 0 })),
    getPromozioniVolantini: vi.fn(async () => ({ promozioni: [], totale: 0 })),
    getVolantino: vi.fn(async (id: string) => ({ id, titolo: 'V', file: [] })),
    scaricaFile: vi.fn(async () => ({ nome: 'f.pdf', mime: 'application/pdf', contenuto: Buffer.from('') })),
  },
  puntiVendita: { elenca: vi.fn(async () => []), volantiniNellIntervallo: vi.fn(async () => []) },
  insight: { getFlyerInsights: vi.fn(async () => ({})), edizionePrecedente: vi.fn(async () => null), datiInstallazione: vi.fn(async () => new Map()) },
  codiceIniziativa: vi.fn(() => null),
  ...parziale,
});

/** Un intervallo che comprende ogni validità dei test: i dati con validità si leggono solo per date. */
const SEMPRE = { valida_dal: '2000-01-01', valida_al: '2099-12-31' } as const;

const leggi = (codice: string, s: SorgentiDati, parametri: Record<string, unknown> = {}, chiesti?: string[]) =>
  datoDelCatalogo(codice)!.leggi(s, parametri, 'gdo-1', chiesti ? { chiesto: c => chiesti.includes(c) } : undefined) as Promise<Record<string, unknown>[]>;

/** Nessun nome in camelCase né i nomi interni kit e promo, a qualsiasi profondità. */
const nomiDi = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.flatMap(nomiDi);
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => [k, ...nomiDi(x)]);
  return [];
};
const nomiComuni = (righe: unknown) => {
  for (const nome of nomiDi(righe)) {
    expect(nome, nome).toMatch(/^[a-z0-9_]+$/);
    expect(nome, nome).not.toMatch(/(^|_)(kit|promo)(_|$)/);
  }
};

describe('catalogo', () => {
  it('i codici sono unici e ogni dato dichiara parametri e campi; la descrizione non porta la lettura', () => {
    const codici = CATALOGO_DATI_API.map(d => d.codice);
    expect(new Set(codici).size).toBe(codici.length);
    expect(codici).toEqual(['volantini', 'promozioni', 'prodotti_volantino', 'sintesi_volantino', 'file_volantino', 'punti_vendita', 'volantini_punto_vendita', 'confronto_edizione']);
    for (const d of CATALOGO_DATI_API) {
      expect(d.campi.length).toBeGreaterThan(0);
      expect(descrivi(d)).not.toHaveProperty('leggi');
    }
  });

  it('campi e parametri sono in snake_case e nel linguaggio della GDO', () => {
    for (const d of CATALOGO_DATI_API) {
      for (const nome of [...d.parametri.map(p => p.nome), ...d.campi.flatMap(c => c.campo.split('.'))]) {
        expect(nome, `${d.codice}: ${nome}`).toMatch(/^[a-z0-9_]+$/);
        expect(nome, `${d.codice}: ${nome}`).not.toMatch(/(^|_)(kit|promo)(_|$)/);
      }
    }
  });

  it('ogni spiegazione del calcolo è una frase, mai un testo vuoto, anche nei campi annidati', () => {
    type Campo = (typeof CATALOGO_DATI_API)[number]['campi'][number];
    const tutti = (campi: readonly Campo[]): Campo[] => campi.flatMap(c => [c, ...(Array.isArray(c.voci) ? tutti(c.voci as readonly Campo[]) : [])]);
    const spiegati = CATALOGO_DATI_API.flatMap(d => tutti(d.campi)).filter(c => c.calcolo !== undefined);
    expect(spiegati.length).toBeGreaterThan(10);
    for (const c of spiegati) expect(c.calcolo!.trim(), c.campo).toMatch(/^[A-Z].*\.$/s);
  });

  it('i collegamenti puntano a dati e parametri che esistono', () => {
    for (const d of CATALOGO_DATI_API) {
      for (const c of d.collegamenti ?? []) {
        const collegato = datoDelCatalogo(c.dato);
        expect(collegato, `${d.codice} → ${c.dato}`).toBeDefined();
        expect(collegato!.parametri.map(p => p.nome)).toContain(c.parametro);
        expect(d.campi.map(x => x.campo)).toContain(c.daCampo);
      }
    }
  });
});

describe('forma comune', () => {
  it('le date escono come AAAA-MM-GG, il giorno a Roma', () => {
    expect(giorno('2026-10-01')).toBe('2026-10-01');
    expect(giorno('2026-09-30T22:00:00.000Z')).toBe('2026-10-01');
    expect(giorno(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(giorno('')).toBeNull();
    expect(giorno('boh')).toBeNull();
  });
});

describe('indirizzi completi', () => {
  it('i campi url del catalogo sono copertine, anteprime e foto; un percorso relativo esce con l\'origine', () => {
    expect([...campiUrlDi(datoDelCatalogo('volantini')!)]).toEqual(['copertina.anteprima']);
    expect([...campiUrlDi(datoDelCatalogo('promozioni')!)]).toEqual(['copertine.anteprima']);
    expect([...campiUrlDi(datoDelCatalogo('prodotti_volantino')!)]).toEqual(['foto']);
    expect([...campiUrlDi(datoDelCatalogo('file_volantino')!)]).toEqual(['anteprima', 'download']);
    expect([...campiUrlDi(datoDelCatalogo('sintesi_volantino')!)]).toEqual(['private_labels.linee.logo', 'private_labels.bolli.logo']);
    expect(urlCompleto('/olimpo/foto/a?id=1', 'https://fidelity.test/')).toBe('https://fidelity.test/olimpo/foto/a?id=1');
  });

  it('un indirizzo già completo, un valore vuoto o che non è un percorso restano come sono', () => {
    expect(urlCompleto('https://altro.it/a.jpg', 'https://fidelity.test')).toBe('https://altro.it/a.jpg');
    expect(urlCompleto('//cdn.it/a.jpg', 'https://fidelity.test')).toBe('//cdn.it/a.jpg');
    expect(urlCompleto(null, 'https://fidelity.test')).toBeNull();
    expect(urlCompleto('abc', 'https://fidelity.test')).toBe('abc');
  });
});

describe('volantini e promozioni', () => {
  const kit = {
    id: 'k1', titolo: 'VOLANTINO_SS_TO', numeroFile: 2,
    promo: { id: 'p1', nome: 'A2623_SC', validitaDal: '2026-10-26', validitaAl: '2026-11-12' },
    area: { id: 'a1', nome: 'Toscana' }, canale: { id: 'c1', nome: 'City' },
    copertina: { id: 'f1', nome: 'SS_TO', tipoExport: 'VOL', mime: null, pagine: 24, anteprima: '/olimpo/x' },
  };
  const promo = (id: string, validitaDal = '2026-10-01') => ({ promo: { id, validitaDal, validitaAl: '2026-12-31' } });

  it('un volantino esce nella forma comune, con il periodo in cui è stato letto e il codice dell\'iniziativa dalla libreria', async () => {
    const getVolantini = vi.fn(async (f: Record<string, unknown>) => (f.periodo === 'storico' ? { kit: [kit], totale: 1 } : { kit: [], totale: 0 }));
    const s = sorgenti({ consultazione: { ...sorgenti().consultazione, getVolantini }, codiceIniziativa: vi.fn(() => 'A2623') });
    const [riga] = await leggi('volantini', s, { ...SEMPRE, cerca: '', id_area: 'a1' });

    expect(riga).toEqual({
      id: 'k1', codice: 'VOLANTINO_SS_TO', periodo: 'storico', pagine: 24, numero_file: 2,
      promozione: { id: 'p1', nome: 'A2623_SC', codice_iniziativa: 'A2623', valida_dal: '2026-10-26', valida_al: '2026-11-12' },
      area: { id: 'a1', nome: 'Toscana' }, canale: { id: 'c1', nome: 'City' },
      copertina: { id_file: 'f1', nome: 'SS_TO', anteprima: '/olimpo/x' },
    });
    // Ogni periodo, con le date per il filtro della sorgente: il periodo non è un parametro dell'API
    expect(getVolantini.mock.calls.map(([f]) => f.periodo)).toEqual(['attivi', 'prossimi', 'storico']);
    expect(getVolantini).toHaveBeenCalledWith(
      { periodo: 'storico', idArea: 'a1', validaDal: '2000-01-01', validaAl: '2099-12-31', pagina: 1, dimensione: 200 },
      { idGdo: 'gdo-1' }
    );
    nomiComuni(riga);
  });

  it('senza date la lettura è un errore PARAMETRO_MANCANTE su valida_dal; basta un estremo', async () => {
    for (const codice of ['volantini', 'promozioni', 'volantini_punto_vendita']) {
      await expect(leggi(codice, sorgenti(), { id_punto_vendita: 'p1' })).rejects.toMatchObject({ details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } });
    }
    const getVolantini = vi.fn(async (_filtri: Record<string, unknown>) => ({ kit: [kit], totale: 1 }));
    expect(await leggi('volantini', sorgenti({ consultazione: { ...sorgenti().consultazione, getVolantini } }), { valida_al: '2026-11-01' })).toHaveLength(1);
    expect(getVolantini).toHaveBeenCalledWith(expect.objectContaining({ validaAl: '2026-11-01' }), { idGdo: 'gdo-1' });
    expect(getVolantini.mock.calls[0][0]).not.toHaveProperty('validaDal');
  });

  it('periodo e anno non sono parametri dei dati con validità', () => {
    for (const codice of ['volantini', 'promozioni', 'volantini_punto_vendita']) {
      expect(datoDelCatalogo(codice)!.parametri.map(p => p.nome)).not.toEqual(expect.arrayContaining(['periodo']));
      expect(datoDelCatalogo(codice)!.parametri.map(p => p.nome)).not.toEqual(expect.arrayContaining(['anno']));
    }
  });

  it('senza copertina né codice iniziativa i campi valgono null, mai testi vuoti', async () => {
    const getVolantini = vi.fn(async () => ({ kit: [{ ...kit, titolo: '', copertina: null }], totale: 1 }));
    const [riga] = await leggi('volantini', sorgenti({ consultazione: { ...sorgenti().consultazione, getVolantini } }), SEMPRE);
    expect(riga).toMatchObject({ codice: null, periodo: 'attivi', pagine: null, copertina: null, promozione: { codice_iniziativa: null } });
  });

  it('un volantino che la sorgente dà in più periodi esce una volta sola, e solo se la validità sta nell\'intervallo', async () => {
    const getVolantini = vi.fn(async () => ({ kit: [kit], totale: 1 }));
    const s = sorgenti({ consultazione: { ...sorgenti().consultazione, getVolantini } });
    expect(await leggi('volantini', s, SEMPRE)).toHaveLength(1);
    expect(await leggi('volantini', s, { valida_dal: '2026-11-13' })).toEqual([]);
  });

  it('le righe di tutti i periodi sono in ordine di inizio di validità, dalla più recente', async () => {
    const perPeriodo: Record<string, unknown[]> = {
      attivi: [{ ...kit, id: 'att', promo: { ...kit.promo, validitaDal: '2026-10-26' } }],
      prossimi: [{ ...kit, id: 'pro', promo: { ...kit.promo, validitaDal: '2026-12-01' } }],
      storico: [{ ...kit, id: 'sto', promo: { ...kit.promo, validitaDal: '2026-06-01' } }],
    };
    const getVolantini = vi.fn(async (f: Record<string, unknown>) => ({ kit: perPeriodo[f.periodo as string], totale: 1 }));
    const righe = await leggi('volantini', sorgenti({ consultazione: { ...sorgenti().consultazione, getVolantini } }), SEMPRE);
    expect(righe.map(r => [r.id, r.periodo])).toEqual([['pro', 'prossimi'], ['att', 'attivi'], ['sto', 'storico']]);
  });

  it('una promozione esce al primo livello con i suoi numeri', async () => {
    const getPromozioniVolantini = vi.fn(async () => ({
      promozioni: [{ promo: { id: 'p1', nome: 'Promo', codiceIniziativa: 'A1', validitaDal: '2026-10-01', validitaAl: '2026-10-15' }, numeroKit: 3, numeroPuntiVendita: 40, copertina: null }],
      totale: 1,
    }));
    const [riga] = await leggi('promozioni', sorgenti({ consultazione: { ...sorgenti().consultazione, getPromozioniVolantini } }), SEMPRE);
    expect(riga).toEqual({ id: 'p1', nome: 'Promo', codice_iniziativa: 'A1', valida_dal: '2026-10-01', valida_al: '2026-10-15', periodo: 'attivi', numero_volantini: 3, numero_punti_vendita: 40, copertine: [] });
    expect(getPromozioniVolantini).toHaveBeenCalledWith(expect.objectContaining({ periodo: 'attivi', validaDal: '2000-01-01', validaAl: '2099-12-31' }), { idGdo: 'gdo-1' });
  });

  it('una promozione con più volantini ha una copertina per volantino, con i campi del file null senza PDF', async () => {
    const liguria = { ...kit, id: 'k2', titolo: 'VOLANTINO_SS_LI', area: { id: 'a2', nome: 'Liguria' }, copertina: null };
    const getPromozioniVolantini = vi.fn(async () => ({
      promozioni: [{ promo: kit.promo, numeroKit: 2, numeroPuntiVendita: 34, copertina: kit.copertina, kit: [kit, liguria] }],
      totale: 1,
    }));
    const [riga] = await leggi('promozioni', sorgenti({ consultazione: { ...sorgenti().consultazione, getPromozioniVolantini } }), SEMPRE);

    expect(riga.numero_volantini).toBe(2);
    expect(riga.copertine).toEqual([
      { id_volantino: 'k1', codice_volantino: 'VOLANTINO_SS_TO', area: { id: 'a1', nome: 'Toscana' }, canale: { id: 'c1', nome: 'City' }, id_file: 'f1', nome: 'SS_TO', anteprima: '/olimpo/x' },
      { id_volantino: 'k2', codice_volantino: 'VOLANTINO_SS_LI', area: { id: 'a2', nome: 'Liguria' }, canale: { id: 'c1', nome: 'City' }, id_file: null, nome: null, anteprima: null },
    ]);
    expect(riga).not.toHaveProperty('copertina');
    nomiComuni(riga);
  });

  it('la promozione in vetrina non ha un posto riservato: le promozioni sono in ordine di inizio di validità', async () => {
    const getPromozioniVolantini = vi.fn(async (f: Record<string, unknown>) => ({
      promozioni: f.periodo === 'attivi' ? [promo('dopo', '2026-11-01'), promo('prima', '2026-10-01')] : [],
      totale: f.periodo === 'attivi' ? 2 : 0,
      vetrina: { motivo: 'piu_punti_vendita', promozione: { ...promo('vetrina', '2026-09-01'), numeroKit: 1, kit: [kit] } },
    }));
    const righe = await leggi('promozioni', sorgenti({ consultazione: { ...sorgenti().consultazione, getPromozioniVolantini } }), SEMPRE);
    expect(righe.map(r => r.id)).toEqual(['dopo', 'prima']);
  });

  it('legge tutte le pagine di ogni periodo finché ce ne sono', async () => {
    const getPromozioniVolantini = vi.fn(async (f: Record<string, unknown>) => ({
      promozioni: f.pagina === 1 ? Array.from({ length: 48 }, (_, i) => promo(`${f.periodo}-${i}`)) : [promo(`${f.periodo}-48`)],
      totale: 49,
    }));
    const righe = await leggi('promozioni', sorgenti({ consultazione: { ...sorgenti().consultazione, getPromozioniVolantini } }), SEMPRE);

    expect(righe).toHaveLength(3 * 49);
    expect(getPromozioniVolantini).toHaveBeenCalledTimes(3 * 2);
  });

  it('si ferma al tetto di righe', async () => {
    let n = 0;
    const getVolantini = vi.fn(async () => ({ kit: Array.from({ length: 200 }, () => ({ ...kit, id: `k${(n += 1)}` })), totale: 1_000_000 }));
    const righe = await leggi('volantini', sorgenti({ consultazione: { ...sorgenti().consultazione, getVolantini } }), SEMPRE);

    expect(righe).toHaveLength(MAX_RIGHE_LETTE);
  });
});

describe('prodotti di un volantino', () => {
  const olio = {
    id: 'r2', codiceBox: '407613', pagina: 1, geometria: { x: 0.01666, y: 0.42813, w: 0.43571, h: 0.50849 }, spazio: 22.152671871428726,
    nome: 'Olio extra vergine', marca: '', formato: '1l', prezzo: 2.59, barrato: 5.69, sconto: 54.48, prezzoAlKg: null, punti: '',
    sottocosto: false, meccanica: 'sconto', reparto: { codice: '25', descrizione: 'Grocery' }, linea: null,
    foto: ['/olimpo/foto/a'], idReferenze: ['r2'], dettaglioProdotti: [{ nome: 'Olio extra vergine', marca: null, formato: '1l', codice: '123', ean: ['800'] }],
  };
  const pasta = { ...olio, id: 'r1', pagina: 2, nome: 'Pasta', idReferenze: ['r1'] };
  const conInsight = (getFlyerInsights = vi.fn(async () => ({ box: [pasta, olio] }))) => {
    const datiInstallazione = vi.fn(async () => new Map<string, unknown>([['r2', { codice_scatto: '29' }], ['r1', { codice_scatto: '30' }]]));
    const getVolantino = vi.fn(async (id: string) => ({ id }));
    return { s: sorgenti({ consultazione: { ...sorgenti().consultazione, getVolantino }, insight: { getFlyerInsights, edizionePrecedente: vi.fn(), datiInstallazione } }), datiInstallazione, getVolantino, getFlyerInsights };
  };

  it('un box esce come prodotto leggibile: prezzi numerici, sconto e spazio arrotondati, posizione in frazioni', async () => {
    const { s, getVolantino, getFlyerInsights, datiInstallazione } = conInsight();
    const righe = await leggi('prodotti_volantino', s, { id_volantino: 'k1' }, ['nome']);

    expect(righe.map(r => r.id)).toEqual(['r2', 'r1']);
    expect(righe[0]).toEqual({
      id: 'r2', codice_box: '407613', pagina: 1, nome: 'Olio extra vergine', marca: null, formato: '1l',
      prezzo: 2.59, prezzo_barrato: 5.69, sconto_percentuale: 54.48, prezzo_al_kg: null, punti: null, sottocosto: false,
      meccanica: 'sconto', reparto: { codice: '25', nome: 'Grocery' }, linea: null, spazio_percentuale: 22.15,
      posizione: { x: 0.0167, y: 0.4281, larghezza: 0.4357, altezza: 0.5085 },
      foto: ['/olimpo/foto/a'], referenze: [{ nome: 'Olio extra vergine', marca: null, formato: '1l', gusto: null, codice: '123', ean: ['800'] }],
    });
    expect(getVolantino).toHaveBeenCalledWith('k1', { idGdo: 'gdo-1' });
    expect(getFlyerInsights).toHaveBeenCalledWith('k1', { idGdo: 'gdo-1' });
    // I campi dell'installazione non servono: non si leggono
    expect(datiInstallazione).not.toHaveBeenCalled();
    nomiComuni(righe);
  });

  it('i campi dell\'installazione si leggono solo se chiesti, uno per referenza del box', async () => {
    const { s, datiInstallazione } = conInsight();
    const righe = await leggi('prodotti_volantino', s, { id_volantino: 'k1' }, ['nome', 'dati_installazione']);
    expect(righe[0].dati_installazione).toEqual([{ codice_scatto: '29' }]);
    expect(datiInstallazione).toHaveBeenCalledWith('k1');
  });

  it('un volantino non pubblicato o di un\'altra GDO non si legge: risorsa non trovata', async () => {
    const getVolantino = vi.fn(async () => { throw new NotFoundError({ message: 'Volantino non disponibile', entityType: 'KitRuntime', entityId: 'k-altra-gdo' }); });
    const getFlyerInsights = vi.fn();
    const s = sorgenti({ consultazione: { ...sorgenti().consultazione, getVolantino }, insight: { ...sorgenti().insight, getFlyerInsights } });
    for (const codice of ['prodotti_volantino', 'sintesi_volantino', 'file_volantino', 'confronto_edizione']) {
      await expect(leggi(codice, s, { id_volantino: 'k-altra-gdo' }), codice).rejects.toMatchObject({ httpStatus: 404 });
    }
    expect(getFlyerInsights).not.toHaveBeenCalled();
  });
});

describe('sintesi e file di un volantino', () => {
  it('senza box, linee e menabò la sintesi ha i numeri, i gruppi e le pagine vuote; i campi che mancano valgono null', async () => {
    const getFlyerInsights = vi.fn(async () => ({
      guidIdKitRuntime: 'k1', totalePagine: 24, totaleReferenze: 148,
      sintesi: { referenze: 148, box: 148, scontoMedio: 29.333, boxConSconto: 47, quotaFidelity: 12.2, sottocosto: 0, marche: 78, copertura: { prezzo: 85.1, marca: 83.8, reparto: 29.1, geometria: 100 } },
      spazio: { perReparto: [{ chiave: '', etichetta: 'Reparto non indicato', referenze: 105, quotaReferenze: 70.9, quotaSpazio: 68.1 }], perMeccanica: [], perMarca: [] },
      prezziSconti: { perReparto: [{ chiave: '', scontoMedio: 28.6 }] },
    }));
    const righe = await leggi('sintesi_volantino', sorgenti({ insight: { ...sorgenti().insight, getFlyerInsights } }), { id_volantino: 'k1' });

    expect(righe).toEqual([{
      id_volantino: 'k1', codice: 'V', nome: null,
      promozione: { id: null, nome: null, codice_iniziativa: null, valida_dal: null, valida_al: null }, area: null, canale: null,
      pagine: 24, prodotti: 148, prodotti_per_pagina: 6.2, referenze: 148,
      // Senza i box, dalla quota: 12,2% di 148
      prodotti_fidelity: 18, quota_fidelity: 12.2, sconto_medio: 29.33, prodotti_con_sconto: 47,
      sottocosto: 0, marche: 78, copertura: { prezzo: 85.1, marca: 83.8, reparto: 29.1, posizione: 100 },
      private_labels: null,
      reparti: [{ codice: null, nome: 'Reparto non indicato', referenze: 105, quota_referenze: 70.9, quota_spazio: 68.1, sconto_medio: 28.6 }],
      meccaniche: [], elenco_marche: [],
      elenco_pagine: Array.from({ length: 24 }, (_, i) => ({ pagina: i + 1, prodotti: 0, referenze: 0, spazio_occupato: 0, sezione: null, reparti: [] })),
      menabo: null,
      elenco_sottocosto: [],
    }]);
    nomiComuni(righe);
  });

  describe('con i dati della pagina del volantino', () => {
    const grocery = { codice: '25', descrizione: 'Grocery' };
    // In ordine di pagina sparso: elenchi e reparti si ordinano da soli
    const box = [
      { id: 'r3', pagina: 3, spazio: 12.5, reparto: { codice: '30', descrizione: 'Casa' }, meccanica: 'sconto', sottocosto: true, idReferenze: ['r3'], nome: 'Detersivo', marca: 'Marca C', formato: '750 ml', prezzo: 1.49 },
      { id: 'r4', pagina: 3, spazio: 10, reparto: grocery, meccanica: 'fidelity', sottocosto: false, idReferenze: ['r4'], nome: 'Riso', marca: 'Marca D', formato: '1 kg', prezzo: 1.99 },
      { id: 'r1', pagina: 1, spazio: 30, reparto: grocery, meccanica: 'fidelity', sottocosto: false, idReferenze: ['r1', 'r1b'], nome: 'Pasta', marca: 'Marca A', formato: '500 g', prezzo: 0.89 },
      { id: 'r2', pagina: 1, spazio: 80, reparto: null, meccanica: 'sconto', sottocosto: true, idReferenze: ['r2'], nome: 'Olio', marca: '', formato: '1 l', prezzo: 2.59 },
    ];
    const insight = {
      guidIdKitRuntime: 'k1', totalePagine: 3, totaleReferenze: 5, box,
      sintesi: { referenze: 5, box: 4, pagine: 4, scontoMedio: 20, boxConSconto: 2, quotaFidelity: 50, sottocosto: 2, marche: 3, copertura: { prezzo: 100, marca: 75, reparto: 75, geometria: 100 } },
      lineeDistributore: {
        quotaSpazio: 27.273, quotaBox: 25, box: 1,
        linee: [{ sigla: 'sapori', nome: 'Sapori & Dintorni', colore: '#123456', logo: '/olimpo/foto/l1', box: 1, referenze: 2, quotaSpazio: 27.273, scontoMedio: null }],
        bolli: [{ sigla: 'dop', nome: 'DOP', logo: null, box: 1 }],
      },
      menabo: { pagine: [{ pagina: 4, sezione: 'M_FRE', nome: 'Freschi' }, { pagina: 3, sezione: 'M_CASA', nome: 'Casa' }, { pagina: 1, sezione: 'M_FRE', nome: 'Freschi' }] },
    };
    const getVolantino = vi.fn(async (id: string) => ({
      id, titolo: 'VOLANTINO_SS_TO', file: [],
      promo: { id: 'p1', nome: 'A2623_SC', validitaDal: '2026-10-26', validitaAl: '2026-11-12' },
      area: { id: 'a1', nome: 'Toscana' }, canale: { id: 'c1', nome: 'Superstore' },
    }));
    const sintesiCon = async (dati: Record<string, unknown>) => {
      const s = sorgenti({ consultazione: { ...sorgenti().consultazione, getVolantino }, insight: { ...sorgenti().insight, getFlyerInsights: vi.fn(async () => dati) } });
      const [riga] = await leggi('sintesi_volantino', s, { id_volantino: 'k1' });
      return riga;
    };

    it('volantino e promozione come nell\'intestazione della pagina, numeri per pagina e Prezzo Fidelity contati sui box', async () => {
      const riga = await sintesiCon(insight);
      expect(riga).toMatchObject({
        id_volantino: 'k1', codice: 'VOLANTINO_SS_TO', nome: 'Superstore · Toscana',
        promozione: { id: 'p1', nome: 'A2623_SC', valida_dal: '2026-10-26', valida_al: '2026-11-12' },
        area: { id: 'a1', nome: 'Toscana' }, canale: { id: 'c1', nome: 'Superstore' },
        // Le pagine della sintesi vincono su quelle del kit
        pagine: 4, prodotti: 4, prodotti_per_pagina: 1, referenze: 5, prodotti_fidelity: 2, quota_fidelity: 50, sottocosto: 2,
      });
      nomiComuni(riga);
    });

    it('le Private Labels hanno quote, linee con il logo e bolli; senza linee dichiarate valgono null', async () => {
      expect((await sintesiCon(insight)).private_labels).toEqual({
        quota_spazio: 27.27, quota_prodotti: 25, prodotti: 1,
        linee: [{ codice: 'sapori', nome: 'Sapori & Dintorni', logo: '/olimpo/foto/l1', prodotti: 1, referenze: 2, quota_spazio: 27.27, sconto_medio: null }],
        bolli: [{ codice: 'dop', nome: 'DOP', logo: null, prodotti: 1 }],
      });
      expect((await sintesiCon({ ...insight, lineeDistributore: null })).private_labels).toBeNull();
    });

    it('ogni pagina ha prodotti, referenze, spazio occupato al più 100, la sezione del menabò e i reparti, quelli senza reparto in fondo', async () => {
      expect((await sintesiCon(insight)).elenco_pagine).toEqual([
        {
          pagina: 1, prodotti: 2, referenze: 3, spazio_occupato: 100, sezione: { nome: 'Freschi', valore: 'M_FRE' },
          reparti: [{ codice: '25', nome: 'Grocery', prodotti: 1, referenze: 2 }, { codice: null, nome: 'Reparto non indicato', prodotti: 1, referenze: 1 }],
        },
        { pagina: 2, prodotti: 0, referenze: 0, spazio_occupato: 0, sezione: null, reparti: [] },
        {
          // Grocery prima di Casa: ha più referenze nel volantino
          pagina: 3, prodotti: 2, referenze: 2, spazio_occupato: 22.5, sezione: { nome: 'Casa', valore: 'M_CASA' },
          reparti: [{ codice: '25', nome: 'Grocery', prodotti: 1, referenze: 1 }, { codice: '30', nome: 'Casa', prodotti: 1, referenze: 1 }],
        },
        { pagina: 4, prodotti: 0, referenze: 0, spazio_occupato: 0, sezione: { nome: 'Freschi', valore: 'M_FRE' }, reparti: [] },
      ]);
    });

    it('il menabò elenca le sezioni con le loro pagine, nell\'ordine della prima pagina; senza menabò vale null', async () => {
      expect((await sintesiCon(insight)).menabo).toEqual([{ nome: 'Freschi', pagine: [1, 4] }, { nome: 'Casa', pagine: [3] }]);
      expect((await sintesiCon({ ...insight, menabo: { pagine: [] } })).menabo).toBeNull();
      expect((await sintesiCon({ ...insight, menabo: undefined })).menabo).toBeNull();
    });

    it('i prodotti in sottocosto escono per pagina, con lo stesso id dei prodotti del volantino', async () => {
      expect((await sintesiCon(insight)).elenco_sottocosto).toEqual([
        { id: 'r2', nome: 'Olio', marca: null, formato: '1 l', pagina: 1, prezzo: 2.59 },
        { id: 'r3', nome: 'Detersivo', marca: 'Marca C', formato: '750 ml', pagina: 3, prezzo: 1.49 },
      ]);
    });
  });

  it('i file sono quelli pubblicati del volantino, con i loro metadati e l\'indirizzo di download', async () => {
    const getVolantino = vi.fn(async () => ({ id: 'k1', file: [{ id: 'f 1', nome: 'SS_TO.pdf', tipoExport: 'VOL', mime: 'application/pdf', pagine: 24, anteprima: '/olimpo/x' }] }));
    const righe = await leggi('file_volantino', sorgenti({ consultazione: { ...sorgenti().consultazione, getVolantino } }), { id_volantino: 'k1' });
    expect(righe).toEqual([{ id: 'f 1', nome: 'SS_TO.pdf', tipo_export: 'VOL', mime: 'application/pdf', pagine: 24, anteprima: '/olimpo/x', download: '/api/v1/q/file_volantino/f%201/download' }]);
    expect(getVolantino).toHaveBeenCalledWith('k1', { idGdo: 'gdo-1' });
  });
});

describe('punti vendita', () => {
  const elenco = [
    { id: 'p1', nome: 'Conad Roma', ragioneSociale: 'Uno Srl', citta: 'Roma', regione: 'Lazio', provincia: 'RM', indirizzo: 'Via A', telefono: '', canale: { id: 'c1', nome: 'City', codice: 'CY' }, area: { id: 'a1', nome: 'Lazio', codice: 'LA' }, meta: { codice_pdv: '001' }, coordinate: { lat: 41.9, lon: 12.5 } },
    { id: 'p2', nome: 'Conad Milano', citta: 'Milano', regione: 'Lombardia', provincia: 'MI', indirizzo: 'Via B', canale: { id: 'c2' }, area: { id: 'a1' }, coordinate: null },
    { id: 'p3', nome: 'Spazio', citta: 'Torino', regione: 'Piemonte', provincia: 'TO', indirizzo: 'Via C', canale: null, area: null },
  ];
  const conElenco = () => sorgenti({
    puntiVendita: {
      elenca: vi.fn(async () => elenco),
      volantiniNellIntervallo: vi.fn(async () => [
        { id_kit: 'k', titolo_kit: 'V', promo: { id: 'p', nome: 'Promo', stato: 'ARCHIVIATA', validita_dal: new Date('2026-10-01T00:00:00+02:00'), validita_al: '2026-10-15' }, files: [] },
        { id_kit: 'fuori', titolo_kit: 'F', promo: { id: 'q', nome: 'Altra', stato: 'VALIDA', validita_dal: '2026-12-01', validita_al: '2026-12-15' }, files: [] },
      ]),
    },
  });

  it('un punto vendita esce nella forma comune; i campi dell\'installazione solo se chiesti', async () => {
    const [senza] = await leggi('punti_vendita', conElenco(), {}, ['nome']);
    expect(senza).toEqual({
      id: 'p1', nome: 'Conad Roma', ragione_sociale: 'Uno Srl', indirizzo: 'Via A', cap: null, citta: 'Roma', provincia: 'RM', regione: 'Lazio', telefono: null,
      canale: { id: 'c1', nome: 'City', codice: 'CY' }, area: { id: 'a1', nome: 'Lazio', codice: 'LA' }, coordinate: { lat: 41.9, lon: 12.5 },
    });
    const [con] = await leggi('punti_vendita', conElenco(), {}, ['dati_installazione']);
    expect(con.dati_installazione).toEqual({ codice_pdv: '001' });
  });

  it('filtra per regione, provincia, città, canale, area e ricerca, senza badare alle maiuscole', async () => {
    const ids = async (p: Record<string, unknown>) => (await leggi('punti_vendita', conElenco(), p)).map(x => x.id);
    expect(await ids({ regione: 'lazio' })).toEqual(['p1']);
    expect(await ids({ provincia: 'mi' })).toEqual(['p2']);
    expect(await ids({ id_area: 'a1' })).toEqual(['p1', 'p2']);
    expect(await ids({ id_canale: 'c2' })).toEqual(['p2']);
    expect(await ids({ cerca: 'spazio' })).toEqual(['p3']);
    expect(await ids({})).toHaveLength(3);
  });

  it('i volantini di un punto vendita si leggono per identificativo, GDO e date, di ogni periodo, nella forma comune', async () => {
    const s = conElenco();
    expect(await leggi('volantini_punto_vendita', s, { id_punto_vendita: 'p1', valida_dal: '2026-10-01', valida_al: '2026-10-31' })).toEqual([
      { id: 'k', codice: 'V', periodo: 'storico', promozione: { id: 'p', nome: 'Promo', codice_iniziativa: null, valida_dal: '2026-10-01', valida_al: '2026-10-15' } },
    ]);
    expect(s.puntiVendita.volantiniNellIntervallo).toHaveBeenCalledWith('gdo-1', 'p1', { dal: '2026-10-01', al: '2026-10-31' });
  });
});

describe('confronto con l\'edizione precedente', () => {
  it('una riga nella forma comune, o nessuna se manca l\'edizione precedente', async () => {
    const edizionePrecedente = vi.fn(async () => ({
      edizione: { idKit: 'k0', titolo: 'V0', idPromo: 'p0', nomePromo: 'P0', area: 'Emilia', canale: 'City', validitaDal: '2026-09-24', validitaAl: '2026-10-07', storico: true },
      sintesi: { referenze: { attuale: 148, precedente: 109, differenza: 39 }, scontoMedio: { attuale: 29.3, precedente: 26.8, differenza: 2.5 } },
      spazioPerReparto: [{ chiave: '25', etichetta: 'Grocery', attuale: 10.4, precedente: 10.1 }],
      prodottiEntrati: [{ chiave: 'c-1', nome: 'Olio', marca: null, prezzo: null, sconto: 54.48 }],
      prodottiUsciti: [],
    }));
    const [riga] = await leggi('confronto_edizione', sorgenti({ insight: { ...sorgenti().insight, edizionePrecedente } }), { id_volantino: 'k1' });

    expect(riga.edizione_precedente).toEqual({
      id_volantino: 'k0', codice: 'V0', storico: true,
      promozione: { id: 'p0', nome: 'P0', codice_iniziativa: null, valida_dal: '2026-09-24', valida_al: '2026-10-07' },
      area: { id: null, nome: 'Emilia' }, canale: { id: null, nome: 'City' },
    });
    expect(riga.sintesi).toMatchObject({ referenze: { attuale: 148, precedente: 109, differenza: 39 }, pagine: { attuale: null, precedente: null, differenza: null } });
    expect(riga.prodotti_entrati).toEqual([{ chiave: 'c-1', nome: 'Olio', marca: null, prezzo: null, sconto_percentuale: 54.48 }]);
    nomiComuni(riga);
    expect(await leggi('confronto_edizione', sorgenti(), { id_volantino: 'k1' })).toEqual([]);
  });
});
