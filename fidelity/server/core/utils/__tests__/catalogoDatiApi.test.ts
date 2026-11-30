import { describe, expect, it, vi } from 'vitest';
import { CATALOGO_DATI_API, MAX_RIGHE_LETTE, campiUrlDi, datoDelCatalogo, descrivi, urlCompleto, type SorgentiDati } from '../catalogoDatiApi';

// Catalogo dei dati delle API: ogni dato legge dai servizi di visualizzazione, con i suoi parametri.

const sorgenti = (parziale: Partial<SorgentiDati> = {}): SorgentiDati => ({
  consultazione: { getVolantini: vi.fn(async () => ({ kit: [], totale: 0 })), getPromozioniVolantini: vi.fn(async () => ({ promozioni: [], totale: 0 })) },
  puntiVendita: { elenca: vi.fn(async () => []), volantiniAttivi: vi.fn(async () => []) },
  insight: { getFlyerInsights: vi.fn(async () => ({})), edizionePrecedente: vi.fn(async () => null) },
  esterne: { getRefs: vi.fn(async () => ({ risposta: [] })), getFiles: vi.fn(async () => ({ files: [] })) },
  ...parziale,
});

const leggi = (codice: string, s: SorgentiDati, parametri: Record<string, unknown> = {}) => datoDelCatalogo(codice)!.leggi(s, parametri, 'gdo-1');

describe('catalogo', () => {
  it('i codici sono unici e ogni dato dichiara parametri e campi; la descrizione non porta la lettura', () => {
    const codici = CATALOGO_DATI_API.map(d => d.codice);
    expect(new Set(codici).size).toBe(codici.length);
    expect(codici).toEqual(['volantini', 'promozioni', 'prodotti', 'file', 'punti_vendita', 'volantini_punto_vendita', 'insight_volantino', 'confronto_edizione']);
    for (const d of CATALOGO_DATI_API) {
      expect(d.campi.length).toBeGreaterThan(0);
      expect(descrivi(d)).not.toHaveProperty('leggi');
    }
  });
});

describe('indirizzi completi', () => {
  it('i campi url del catalogo sono le copertine; un percorso relativo esce con l\'origine', () => {
    expect([...campiUrlDi(datoDelCatalogo('volantini')!)]).toEqual(['copertina.anteprima']);
    expect([...campiUrlDi(datoDelCatalogo('promozioni')!)]).toEqual(['copertina.anteprima']);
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
  it('passano alla consultazione i filtri dati e la GDO, senza i vuoti', async () => {
    const getVolantini = vi.fn(async () => ({ kit: [{ id: 'k1' }], totale: 1 }));
    const righe = await leggi('volantini', sorgenti({ consultazione: { getVolantini, getPromozioniVolantini: vi.fn() } }), { periodo: 'storico', cerca: '', idArea: 'a1' });

    expect(righe).toEqual([{ id: 'k1' }]);
    expect(getVolantini).toHaveBeenCalledWith({ periodo: 'storico', idArea: 'a1', pagina: 1, dimensione: 200 }, { idGdo: 'gdo-1' });
  });

  it('legge tutte le pagine finché ce ne sono', async () => {
    const getPromozioniVolantini = vi.fn(async (f: Record<string, unknown>) => ({
      promozioni: f.pagina === 1 ? Array.from({ length: 48 }, (_, i) => ({ i })) : [{ i: 48 }],
      totale: 49,
    }));
    const righe = await leggi('promozioni', sorgenti({ consultazione: { getVolantini: vi.fn(), getPromozioniVolantini } }), { periodo: 'attivi' });

    expect(righe).toHaveLength(49);
    expect(getPromozioniVolantini).toHaveBeenCalledTimes(2);
  });

  it('si ferma al tetto di righe', async () => {
    const getVolantini = vi.fn(async () => ({ kit: Array.from({ length: 200 }, () => ({})), totale: 1_000_000 }));
    const righe = await leggi('volantini', sorgenti({ consultazione: { getVolantini, getPromozioniVolantini: vi.fn() } }), { periodo: 'attivi' });

    expect(righe).toHaveLength(MAX_RIGHE_LETTE);
  });
});

describe('prodotti e file', () => {
  it('prodotti: una riga per referenza, con la promozione e il kit', async () => {
    const getRefs = vi.fn(async () => ({
      risposta: [{ id_promo: 'p1', nome_promo: 'Promo', validita_dal: '2026-11-01', validita_al: '2026-11-15', kit: [{ id_kit: 'k1', id_template: 't1', referenze: [{ descrizione: 'Pasta' }, { descrizione: 'Olio' }] }] }],
    }));
    const righe = await leggi('prodotti', sorgenti({ esterne: { getRefs, getFiles: vi.fn() } }), { template: ['t1'], filtri: [[{ field: 'a', operator: 'equals', value: '1' }]] }) as Record<string, unknown>[];

    expect(righe).toHaveLength(2);
    expect(righe[0]).toMatchObject({ descrizione: 'Pasta', _promo: { nome_promo: 'Promo' }, _kit: { id_kit: 'k1' } });
    expect(getRefs).toHaveBeenCalledWith({ filters: [[{ field: 'a', operator: 'equals', value: '1' }]], template_id: ['t1'] });
  });

  it('file: passa i tipi di export; senza filtri non ne manda', async () => {
    const getFiles = vi.fn(async () => ({ files: [{ id: 'f1' }] }));
    expect(await leggi('file', sorgenti({ esterne: { getRefs: vi.fn(), getFiles } }), { tipo_export: ['VOL'], filtri: [] })).toEqual([{ id: 'f1' }]);
    expect(getFiles).toHaveBeenCalledWith({ filters: undefined, tipo_export: ['VOL'] });
  });
});

describe('punti vendita', () => {
  const elenco = [
    { id: 'p1', nome: 'Conad Roma', citta: 'Roma', regione: 'Lazio', provincia: 'RM', indirizzo: 'Via A', canale: { id: 'c1' }, area: { id: 'a1' } },
    { id: 'p2', nome: 'Conad Milano', citta: 'Milano', regione: 'Lombardia', provincia: 'MI', indirizzo: 'Via B', canale: { id: 'c2' }, area: { id: 'a1' } },
    { id: 'p3', nome: 'Spazio', citta: 'Torino', regione: 'Piemonte', provincia: 'TO', indirizzo: 'Via C', canale: null, area: null },
  ];
  const conElenco = sorgenti({ puntiVendita: { elenca: vi.fn(async () => elenco), volantiniAttivi: vi.fn(async () => [{ id_kit: 'k' }]) } });

  it('filtra per regione, provincia, città, canale, area e ricerca, senza badare alle maiuscole', async () => {
    expect((await leggi('punti_vendita', conElenco, { regione: 'lazio' }) as { id: string }[]).map(p => p.id)).toEqual(['p1']);
    expect((await leggi('punti_vendita', conElenco, { provincia: 'mi' }) as { id: string }[]).map(p => p.id)).toEqual(['p2']);
    expect((await leggi('punti_vendita', conElenco, { idArea: 'a1' }) as { id: string }[]).map(p => p.id)).toEqual(['p1', 'p2']);
    expect((await leggi('punti_vendita', conElenco, { idCanale: 'c2' }) as { id: string }[]).map(p => p.id)).toEqual(['p2']);
    expect((await leggi('punti_vendita', conElenco, { cerca: 'spazio' }) as { id: string }[]).map(p => p.id)).toEqual(['p3']);
    expect(await leggi('punti_vendita', conElenco, {})).toHaveLength(3);
  });

  it('i volantini di un punto vendita si leggono per il suo identificativo e la GDO', async () => {
    expect(await leggi('volantini_punto_vendita', conElenco, { idPuntoVendita: 'p1' })).toEqual([{ id_kit: 'k' }]);
    expect(conElenco.puntiVendita.volantiniAttivi).toHaveBeenCalledWith('gdo-1', 'p1');
  });
});

describe('insight e confronto', () => {
  it('insight: una riga per referenza con i dati del volantino', async () => {
    const getFlyerInsights = vi.fn(async () => ({
      guidIdKitRuntime: 'k1', totaleReferenze: 2, totalePagine: 4,
      contesto: { titolo: 'Volantino', nomePromo: 'Promo', validitaDal: '2026-11-01', validitaAl: '2026-11-15' },
      referenze: [{ id: 'r1', posizione: { pag: 1 } }, { id: 'r2', posizione: null }],
    }));
    const righe = await leggi('insight_volantino', sorgenti({ insight: { getFlyerInsights, edizionePrecedente: vi.fn() } }), { idKit: 'k1' }) as Record<string, unknown>[];

    expect(righe).toHaveLength(2);
    expect(righe[0]).toMatchObject({ id: 'r1', _volantino: { idKit: 'k1', titolo: 'Volantino', totalePagine: 4, nomePromo: 'Promo' } });
    expect(getFlyerInsights).toHaveBeenCalledWith('k1', { idGdo: 'gdo-1' });
  });

  it('confronto: una riga, o nessuna se manca l\'edizione precedente', async () => {
    const confronto = { edizione: { idKit: 'k0' }, sintesi: {} };
    expect(await leggi('confronto_edizione', sorgenti({ insight: { getFlyerInsights: vi.fn(), edizionePrecedente: vi.fn(async () => confronto) } }), { idKit: 'k1' })).toEqual([confronto]);
    expect(await leggi('confronto_edizione', sorgenti(), { idKit: 'k1' })).toEqual([]);
  });
});
