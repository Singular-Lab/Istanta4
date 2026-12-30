import { describe, expect, it, vi } from 'vitest';
import type { CacheConsultazione } from '../../services/cacheConsultazione';
import {
  DURATA_CACHE_RITAGLIO_GRANDE_SECONDI, DURATA_CACHE_RITAGLIO_SECONDI, LATO_RITAGLIO_GRANDE, LATO_RITAGLIO_PICCOLO, PESO_MASSIMO_RITAGLIO,
  PESO_MASSIMO_RITAGLIO_GRANDE, chiaveCacheRitaglio, indirizzoRitaglio, ritaglioDallaCache, ritaglioDelBox, ritaglioRicordato, urlRitaglio, type LettoreRitaglio, type RichiestaRitaglio,
} from '../ritaglioBox';

// Il box ritagliato dalla pagina del volantino: lo ritaglia Olimpo, Fidelity passa l'indirizzo dal suo proxy
// o mette il ritaglio piccolo in base64 (spec api-per-gdo "Storia di una referenza per EAN", "Dato sempre aggiornato").

const PDF = '6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const RICHIESTA: RichiestaRitaglio = { idPdf: PDF, pagina: 3, riquadro: { x: 0.1, y: 0.2, w: 0.30000000000000004, h: 0.25 }, proporzione: 210 / 297 };
const SENZA_PROPORZIONE: RichiestaRitaglio = { ...RICHIESTA, proporzione: null };
const risposta = (parziale: Partial<NonNullable<Awaited<ReturnType<LettoreRitaglio>>>> = {}) =>
  ({ tipo: 'image/jpeg', ritaglio: true, conservabile: true, contenuto: JPEG, ...parziale });
const lettore = (r: Awaited<ReturnType<LettoreRitaglio>>) => vi.fn<LettoreRitaglio>(async () => r);

describe('indirizzi del ritaglio', () => {
  it('l\'indirizzo grande passa dal proxy di Fidelity, con il riquadro, il lato di 1200 pixel e la proporzione', () => {
    const url = new URL(urlRitaglio(RICHIESTA), 'https://fidelity.test');

    expect(url.pathname).toBe('/olimpo/materiali/getThumbnailMaterialePdfs');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      id: PDF, page: '3', ritaglio: '0.1,0.2,0.3,0.25', lato: String(LATO_RITAGLIO_GRANDE), proporzione: '0.707071',
    });
    expect(LATO_RITAGLIO_GRANDE).toBe(1200);
  });

  it('senza proporzione il parametro non c\'è: vale l\'immagine intera', () => {
    expect(new URL(urlRitaglio(SENZA_PROPORZIONE), 'https://fidelity.test').searchParams.has('proporzione')).toBe(false);
  });

  it('l\'indirizzo interno chiede a Olimpo il ritaglio piccolo', () => {
    const url = new URL(indirizzoRitaglio('http://olimpo.interno:3000/olimpo/', RICHIESTA));

    expect(url.origin + url.pathname).toBe('http://olimpo.interno:3000/olimpo/materiali/getThumbnailMaterialePdfs');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ id: PDF, page: '3', ritaglio: '0.1,0.2,0.3,0.25', lato: String(LATO_RITAGLIO_PICCOLO), proporzione: '0.707071' });
    expect(LATO_RITAGLIO_PICCOLO).toBe(240);
  });
});

describe('ritaglioDelBox', () => {
  it('il ritaglio di Olimpo esce come data:image/jpeg;base64, con il permesso di conservarlo', async () => {
    const leggi = lettore(risposta());

    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', leggi)).toEqual({ immagine: `data:image/jpeg;base64,${JPEG.toString('base64')}`, conservabile: true });
    expect(leggi).toHaveBeenCalledWith(indirizzoRitaglio('http://olimpo', RICHIESTA));
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore(risposta({ conservabile: false })))).toMatchObject({ conservabile: false });
  });

  it('una risposta senza X-Olimpo-Ritaglio, che non è un JPEG, vuota o troppo pesante non vale', async () => {
    // Un Olimpo vecchio dà la pagina intera; quando il materiale non c'è, l'immagine "nessuna foto"
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore(risposta({ ritaglio: false })))).toBeNull();
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore(risposta({ tipo: 'image/webp' })))).toBeNull();
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore(risposta({ tipo: null })))).toBeNull();
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore(risposta({ contenuto: Buffer.alloc(0) })))).toBeNull();
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore(risposta({ contenuto: Buffer.alloc(PESO_MASSIMO_RITAGLIO + 1) })))).toBeNull();
  });

  it('un PDF che non è di Olimpo, una pagina o un riquadro non validi non si chiedono', async () => {
    const leggi = lettore(risposta());
    const non = [
      { ...RICHIESTA, idPdf: 'prova-pdf-1' },
      { ...RICHIESTA, pagina: 0 },
      { ...RICHIESTA, pagina: 1.5 },
      { ...RICHIESTA, riquadro: { x: 0.1, y: 0.2, w: 0, h: 0.25 } },
      { ...RICHIESTA, riquadro: { x: 0.8, y: 0.2, w: 0.4, h: 0.25 } },
      { ...RICHIESTA, riquadro: { x: -0.1, y: 0.2, w: 0.3, h: 0.25 } },
      { ...RICHIESTA, proporzione: 9 },
    ];
    for (const r of non) expect(await ritaglioDelBox(r, 'http://olimpo', leggi)).toBeNull();
    expect(leggi).not.toHaveBeenCalled();
  });

  it('senza risposta, o con un errore di rete, il ritaglio è null e la chiamata non fallisce', async () => {
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore(null))).toBeNull();
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', vi.fn<LettoreRitaglio>(async () => { throw new Error('ECONNREFUSED'); }))).toBeNull();
  });

  it('senza lettore indicato chiede a Olimpo con fetch e legge X-Olimpo-Ritaglio e Cache-Control; una risposta che non è 200 non vale', async () => {
    const fetchFinto = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(new Uint8Array(JPEG), { status: 200, headers: { 'content-type': 'image/jpeg', 'x-olimpo-ritaglio': '1', 'cache-control': 'public, max-age=31536000' } }))
      .mockResolvedValueOnce(new Response(new Uint8Array(JPEG), { status: 200, headers: { 'content-type': 'image/jpeg', 'x-olimpo-ritaglio': '1', 'cache-control': 'no-store' } }))
      .mockResolvedValueOnce(new Response('{"esito":false}', { status: 404, headers: { 'content-type': 'application/json' } }));
    try {
      expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo')).toEqual({ immagine: `data:image/jpeg;base64,${JPEG.toString('base64')}`, conservabile: true });
      expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo')).toMatchObject({ conservabile: false });
      expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo')).toBeNull();
      expect(fetchFinto).toHaveBeenCalledWith(indirizzoRitaglio('http://olimpo', RICHIESTA), expect.objectContaining({ signal: expect.any(AbortSignal) }));
    } finally {
      fetchFinto.mockRestore();
    }
  });
});

describe('ritaglioRicordato', () => {
  const RITAGLIO = `data:image/jpeg;base64,${JPEG.toString('base64')}`;
  /** Una cache in memoria al posto di Redis, che tiene le scritture. */
  const cacheFinta = (iniziale: Record<string, unknown> = {}) => {
    const valori = new Map<string, unknown>(Object.entries(iniziale));
    const scritture: [string, unknown, number][] = [];
    const cache: CacheConsultazione = {
      async leggi<T>(chiave: string) { return (valori.get(chiave) ?? null) as T | null; },
      async scrivi(chiave, valore, secondi) { valori.set(chiave, valore); scritture.push([chiave, valore, secondi]); },
    };
    return { cache, scritture };
  };
  /** La scrittura in cache parte senza far aspettare la risposta: si aspetta che finisca. */
  const dopoLeScritture = () => new Promise(fatto => setTimeout(fatto, 0));

  it('la chiave lega il ritaglio a lato, PDF, pagina, riquadro e proporzione', () => {
    expect(chiaveCacheRitaglio({ ...RICHIESTA, idPdf: PDF.toUpperCase() })).toBe(`api-gdo:ritaglio:240:${PDF}:3:0.1,0.2,0.3,0.25:0.707071`);
    expect(chiaveCacheRitaglio(SENZA_PROPORZIONE)).toBe(`api-gdo:ritaglio:240:${PDF}:3:0.1,0.2,0.3,0.25:intera`);
    // Un box spostato o un PDF nuovo hanno un'altra chiave
    expect(chiaveCacheRitaglio({ ...RICHIESTA, riquadro: { ...RICHIESTA.riquadro, x: 0.15 } })).not.toBe(chiaveCacheRitaglio(RICHIESTA));
    expect(chiaveCacheRitaglio({ ...RICHIESTA, idPdf: '7f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b' })).not.toBe(chiaveCacheRitaglio(RICHIESTA));
  });

  it('un ritaglio già in cache non si chiede di nuovo a Olimpo', async () => {
    const { cache, scritture } = cacheFinta({ [chiaveCacheRitaglio(RICHIESTA)]: 'data:image/jpeg;base64,QUJD' });
    const leggi = lettore(risposta());

    expect(await ritaglioRicordato(RICHIESTA, 'http://olimpo', cache, leggi)).toBe('data:image/jpeg;base64,QUJD');
    await dopoLeScritture();
    expect(leggi).not.toHaveBeenCalled();
    expect(scritture).toEqual([]);
  });

  it('senza il ritaglio in cache lo chiede a Olimpo e lo mette in cache per un giorno', async () => {
    const { cache, scritture } = cacheFinta();
    const leggi = lettore(risposta());

    expect(await ritaglioRicordato(RICHIESTA, 'http://olimpo', cache, leggi)).toBe(RITAGLIO);
    await dopoLeScritture();
    expect(DURATA_CACHE_RITAGLIO_SECONDI).toBe(86_400);
    expect(scritture).toEqual([[chiaveCacheRitaglio(RICHIESTA), RITAGLIO, 86_400]]);

    expect(await ritaglioRicordato(RICHIESTA, 'http://olimpo', cache, leggi)).toBe(RITAGLIO);
    expect(leggi).toHaveBeenCalledTimes(1);
  });

  it('un ritaglio che Olimpo dice di non conservare (dalla pagina a 150 dpi) non va in cache: si richiede alla chiamata dopo', async () => {
    const { cache, scritture } = cacheFinta();
    const leggi = lettore(risposta({ conservabile: false }));

    expect(await ritaglioRicordato(RICHIESTA, 'http://olimpo', cache, leggi)).toBe(RITAGLIO);
    expect(await ritaglioRicordato(RICHIESTA, 'http://olimpo', cache, leggi)).toBe(RITAGLIO);
    await dopoLeScritture();
    expect(scritture).toEqual([]);
    expect(leggi).toHaveBeenCalledTimes(2);
  });

  it('un ritaglio che Olimpo non dà non va in cache; in cache un valore che non è un ritaglio si ignora', async () => {
    const vuota = cacheFinta();
    expect(await ritaglioRicordato(RICHIESTA, 'http://olimpo', vuota.cache, lettore(null))).toBeNull();
    await dopoLeScritture();
    expect(vuota.scritture).toEqual([]);

    const rotta = cacheFinta({ [chiaveCacheRitaglio(RICHIESTA)]: 'data:image/webp;base64,QUJD' });
    expect(await ritaglioRicordato(RICHIESTA, 'http://olimpo', rotta.cache, lettore(risposta()))).toBe(RITAGLIO);
  });

  it('una cache che non risponde vale come vuota: il ritaglio arriva da Olimpo e la chiamata non fallisce', async () => {
    const guasta: CacheConsultazione = {
      leggi: async () => { throw new Error('ECONNREFUSED'); },
      scrivi: () => { throw new Error('ECONNREFUSED'); },
    };
    const leggi = lettore(risposta());

    expect(await ritaglioRicordato(RICHIESTA, 'http://olimpo', guasta, leggi)).toBe(RITAGLIO);
    await dopoLeScritture();
    expect(leggi).toHaveBeenCalledTimes(1);
  });

  it('una richiesta non valida non legge la cache né Olimpo', async () => {
    const leggiCache = vi.fn(async () => null);
    const leggi = lettore(risposta());
    expect(await ritaglioRicordato({ ...RICHIESTA, pagina: 0 }, 'http://olimpo', { leggi: leggiCache, scrivi: vi.fn() } as unknown as CacheConsultazione, leggi)).toBeNull();
    expect(leggiCache).not.toHaveBeenCalled();
    expect(leggi).not.toHaveBeenCalled();
  });
});

// Il sito delle offerte chiede anche il ritaglio grande: il piccolo, senza dire il lato, resta com'era
describe('ritaglio grande', () => {
  const RITAGLIO = `data:image/jpeg;base64,${JPEG.toString('base64')}`;
  const cacheFinta = () => {
    const valori = new Map<string, unknown>();
    const scritture: [string, number][] = [];
    const cache: CacheConsultazione = {
      async leggi<T>(chiave: string) { return (valori.get(chiave) ?? null) as T | null; },
      async scrivi(chiave, valore, secondi) { valori.set(chiave, valore); scritture.push([chiave, secondi]); },
    };
    return { cache, scritture };
  };

  it('chiede a Olimpo il lato grande; senza lato resta 240', async () => {
    const leggi = lettore(risposta());
    await ritaglioDelBox(RICHIESTA, 'http://olimpo', leggi, LATO_RITAGLIO_GRANDE);
    await ritaglioDelBox(RICHIESTA, 'http://olimpo', leggi);

    expect(leggi.mock.calls.map(([indirizzo]) => new URL(indirizzo).searchParams.get('lato'))).toEqual(['1200', '240']);
  });

  it('ha un limite di peso suo', async () => {
    const pesante = (byte: number) => lettore(risposta({ contenuto: Buffer.alloc(byte, 1) }));
    const grande = (byte: number) => ritaglioDelBox(RICHIESTA, 'http://olimpo', pesante(byte), LATO_RITAGLIO_GRANDE);

    expect(await grande(PESO_MASSIMO_RITAGLIO + 1)).not.toBeNull();
    expect(await grande(PESO_MASSIMO_RITAGLIO_GRANDE + 1)).toBeNull();
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', pesante(PESO_MASSIMO_RITAGLIO + 1))).toBeNull();
  });

  it('in cache ha un\'altra chiave e dura meno, e dice se si puo\' conservare', async () => {
    const { cache, scritture } = cacheFinta();
    const leggi = lettore(risposta());

    expect(await ritaglioDallaCache(RICHIESTA, 'http://olimpo', cache, LATO_RITAGLIO_PICCOLO, leggi)).toEqual({ immagine: RITAGLIO, conservabile: true });
    expect(await ritaglioDallaCache(RICHIESTA, 'http://olimpo', cache, LATO_RITAGLIO_GRANDE, leggi)).toEqual({ immagine: RITAGLIO, conservabile: true });
    await new Promise(fatto => setTimeout(fatto, 0));
    expect(chiaveCacheRitaglio(RICHIESTA, LATO_RITAGLIO_GRANDE)).toBe(`api-gdo:ritaglio:1200:${PDF}:3:0.1,0.2,0.3,0.25:0.707071`);
    expect(scritture).toEqual([
      [chiaveCacheRitaglio(RICHIESTA), DURATA_CACHE_RITAGLIO_SECONDI], [chiaveCacheRitaglio(RICHIESTA, LATO_RITAGLIO_GRANDE), DURATA_CACHE_RITAGLIO_GRANDE_SECONDI],
    ]);

    // Dalla cache, senza chiedere a Olimpo
    expect(await ritaglioDallaCache(RICHIESTA, 'http://olimpo', cache, LATO_RITAGLIO_GRANDE, leggi)).toEqual({ immagine: RITAGLIO, conservabile: true });
    expect(leggi).toHaveBeenCalledTimes(2);
    expect(await ritaglioDallaCache(SENZA_PROPORZIONE, 'http://olimpo', cache, LATO_RITAGLIO_GRANDE, lettore(risposta({ conservabile: false })))).toMatchObject({ conservabile: false });
  });
});
