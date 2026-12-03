import { describe, expect, it, vi } from 'vitest';
import type { CacheConsultazione } from '../../services/cacheConsultazione';
import {
  DURATA_CACHE_MINIATURA_SECONDI, LATO_MASSIMO_MINIATURA, PESO_MASSIMO_MINIATURA, chiaveCacheMiniatura, indirizzoMiniatura,
  miniaturaDellaFoto, miniaturaRicordata, type LettoreMiniatura,
} from '../miniaturaFoto';

// La foto della referenza, piccola, in base64: la riduce Olimpo, Fidelity la mette in base64
// (spec api-per-gdo "Storia di una referenza per EAN").

const GUID = '6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const WEBP = Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ');
const lettore = (risposta: Awaited<ReturnType<LettoreMiniatura>>) => vi.fn<LettoreMiniatura>(async () => risposta);

describe('indirizzoMiniatura', () => {
  it('chiede a Olimpo la foto web performante ridotta dentro il lato massimo', () => {
    const indirizzo = new URL(indirizzoMiniatura('http://olimpo.interno:3000/olimpo/', GUID));

    expect(indirizzo.origin + indirizzo.pathname).toBe('http://olimpo.interno:3000/olimpo/foto/getThumbNailOnDemand');
    expect(Object.fromEntries(indirizzo.searchParams)).toEqual({
      guidId: GUID, width: String(LATO_MASSIMO_MINIATURA), height: String(LATO_MASSIMO_MINIATURA), performante: 'true',
    });
  });
});

describe('miniaturaDellaFoto', () => {
  it('la foto ridotta esce come data:<tipo>;base64, con il tipo che dà Olimpo', async () => {
    const leggi = lettore({ tipo: 'image/webp', contenuto: WEBP });

    expect(await miniaturaDellaFoto(GUID, 'http://olimpo', leggi)).toBe(`data:image/webp;base64,${WEBP.toString('base64')}`);
    expect(leggi).toHaveBeenCalledWith(indirizzoMiniatura('http://olimpo', GUID));
  });

  it('il tipo che Olimpo scrive dall\'estensione ("image/jpg") diventa quello standard', async () => {
    expect(await miniaturaDellaFoto(GUID, 'http://olimpo', lettore({ tipo: 'image/jpg', contenuto: WEBP }))).toMatch(/^data:image\/jpeg;base64,/);
    expect(await miniaturaDellaFoto(GUID, 'http://olimpo', lettore({ tipo: 'image/PNG; charset=binary', contenuto: WEBP }))).toMatch(/^data:image\/png;base64,/);
  });

  it('una risposta che non è un\'immagine, vuota o troppo pesante non vale', async () => {
    expect(await miniaturaDellaFoto(GUID, 'http://olimpo', lettore({ tipo: 'text/html', contenuto: WEBP }))).toBeNull();
    expect(await miniaturaDellaFoto(GUID, 'http://olimpo', lettore({ tipo: null, contenuto: WEBP }))).toBeNull();
    expect(await miniaturaDellaFoto(GUID, 'http://olimpo', lettore({ tipo: 'image/svg+xml', contenuto: WEBP }))).toBeNull();
    expect(await miniaturaDellaFoto(GUID, 'http://olimpo', lettore({ tipo: 'image/webp', contenuto: Buffer.alloc(0) }))).toBeNull();
    expect(await miniaturaDellaFoto(GUID, 'http://olimpo', lettore({ tipo: 'image/webp', contenuto: Buffer.alloc(PESO_MASSIMO_MINIATURA + 1) }))).toBeNull();
  });

  it('un guid che non è di Olimpo (un\'immagine esterna, un testo) non si chiede', async () => {
    const leggi = lettore({ tipo: 'image/webp', contenuto: WEBP });
    expect(await miniaturaDellaFoto('https://altro.test/foto.jpg', 'http://olimpo', leggi)).toBeNull();
    expect(await miniaturaDellaFoto('prova-foto-1', 'http://olimpo', leggi)).toBeNull();
    expect(leggi).not.toHaveBeenCalled();
  });

  it('senza risposta, o con un errore di rete, la miniatura è null e la chiamata non fallisce', async () => {
    expect(await miniaturaDellaFoto(GUID, 'http://olimpo', lettore(null))).toBeNull();
    expect(await miniaturaDellaFoto(GUID, 'http://olimpo', vi.fn<LettoreMiniatura>(async () => { throw new Error('ECONNREFUSED'); }))).toBeNull();
  });

  it('senza lettore indicato chiede a Olimpo con fetch: una risposta che non è 200 non è una miniatura', async () => {
    const fetchFinto = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(new Uint8Array(WEBP), { status: 200, headers: { 'content-type': 'image/webp' } }))
      .mockResolvedValueOnce(new Response('Foto with id non trovata', { status: 500, headers: { 'content-type': 'text/plain' } }));
    try {
      expect(await miniaturaDellaFoto(GUID, 'http://olimpo')).toBe(`data:image/webp;base64,${WEBP.toString('base64')}`);
      expect(await miniaturaDellaFoto(GUID, 'http://olimpo')).toBeNull();
      expect(fetchFinto).toHaveBeenCalledWith(indirizzoMiniatura('http://olimpo', GUID), expect.objectContaining({ signal: expect.any(AbortSignal) }));
    } finally {
      fetchFinto.mockRestore();
    }
  });
});

describe('miniaturaRicordata', () => {
  const MINIATURA = `data:image/webp;base64,${WEBP.toString('base64')}`;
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

  it('una miniatura già in cache non si chiede di nuovo a Olimpo', async () => {
    const { cache, scritture } = cacheFinta({ [chiaveCacheMiniatura(GUID)]: 'data:image/webp;base64,QUJD' });
    const leggi = lettore({ tipo: 'image/webp', contenuto: WEBP });

    expect(await miniaturaRicordata(GUID, 'http://olimpo', cache, leggi)).toBe('data:image/webp;base64,QUJD');
    await dopoLeScritture();
    expect(leggi).not.toHaveBeenCalled();
    expect(scritture).toEqual([]);
  });

  it('senza la miniatura in cache la chiede a Olimpo e la mette in cache per un giorno, legata al guid e al lato', async () => {
    const { cache, scritture } = cacheFinta();
    const leggi = lettore({ tipo: 'image/webp', contenuto: WEBP });

    expect(await miniaturaRicordata(GUID.toUpperCase(), 'http://olimpo', cache, leggi)).toBe(MINIATURA);
    await dopoLeScritture();
    expect(DURATA_CACHE_MINIATURA_SECONDI).toBe(86_400);
    expect(scritture).toEqual([[`api-gdo:miniatura:${LATO_MASSIMO_MINIATURA}:${GUID}`, MINIATURA, 86_400]]);

    // La chiamata dopo la prende dalla cache
    expect(await miniaturaRicordata(GUID, 'http://olimpo', cache, leggi)).toBe(MINIATURA);
    expect(leggi).toHaveBeenCalledTimes(1);
  });

  it('una foto che Olimpo non dà non va in cache: si richiede alla chiamata dopo', async () => {
    const { cache, scritture } = cacheFinta();
    const leggi = lettore(null);

    expect(await miniaturaRicordata(GUID, 'http://olimpo', cache, leggi)).toBeNull();
    expect(await miniaturaRicordata(GUID, 'http://olimpo', cache, leggi)).toBeNull();
    await dopoLeScritture();
    expect(scritture).toEqual([]);
    expect(leggi).toHaveBeenCalledTimes(2);
  });

  it('in cache un valore che non è una miniatura si ignora e si riscrive con quella di Olimpo', async () => {
    const { cache, scritture } = cacheFinta({ [chiaveCacheMiniatura(GUID)]: { rotto: true } });

    expect(await miniaturaRicordata(GUID, 'http://olimpo', cache, lettore({ tipo: 'image/webp', contenuto: WEBP }))).toBe(MINIATURA);
    await dopoLeScritture();
    expect(scritture.map(([chiave, valore]) => [chiave, valore])).toEqual([[chiaveCacheMiniatura(GUID), MINIATURA]]);
  });

  it('una cache che non risponde vale come vuota: la miniatura arriva da Olimpo e la chiamata non fallisce', async () => {
    const guasta: CacheConsultazione = {
      leggi: async () => { throw new Error('ECONNREFUSED'); },
      scrivi: () => { throw new Error('ECONNREFUSED'); },
    };
    const leggi = lettore({ tipo: 'image/webp', contenuto: WEBP });

    expect(await miniaturaRicordata(GUID, 'http://olimpo', guasta, leggi)).toBe(MINIATURA);
    await dopoLeScritture();
    expect(leggi).toHaveBeenCalledTimes(1);
  });

  it('un guid che non è di Olimpo non tocca né la cache né Olimpo', async () => {
    const cache = { leggi: vi.fn(async () => null), scrivi: vi.fn(async () => undefined) } satisfies CacheConsultazione;
    const leggi = lettore({ tipo: 'image/webp', contenuto: WEBP });

    expect(await miniaturaRicordata('prova-foto-1', 'http://olimpo', cache, leggi)).toBeNull();
    expect(cache.leggi).not.toHaveBeenCalled();
    expect(cache.scrivi).not.toHaveBeenCalled();
    expect(leggi).not.toHaveBeenCalled();
  });
});
