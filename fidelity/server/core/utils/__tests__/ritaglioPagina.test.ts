import { describe, expect, it, vi } from 'vitest';
import { LATO_MASSIMO_RITAGLIO, PESO_MASSIMO_RITAGLIO, indirizzoRitaglio, ritaglioDelBox, type LettoreRitaglio } from '../ritaglioPagina';

// Il box ritagliato dalla pagina del volantino: lo taglia Olimpo, Fidelity lo mette in base64
// (spec api-per-gdo "Storia di una referenza per EAN", spec Olimpo "Ritaglio di un riquadro di una pagina PDF").

const RICHIESTA = { idOlimpo: 'pdf 1', pagina: 3, geometria: { x: 0.1, y: 0.2, w: 1 / 3, h: 0.25 } };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const lettore = (risposta: Awaited<ReturnType<LettoreRitaglio>>) => vi.fn<LettoreRitaglio>(async () => risposta);

describe('indirizzoRitaglio', () => {
  it('chiede a Olimpo la pagina con il riquadro in frazioni e il lato massimo', () => {
    const indirizzo = new URL(indirizzoRitaglio('http://olimpo.interno:3000/', RICHIESTA));

    expect(indirizzo.origin + indirizzo.pathname).toBe('http://olimpo.interno:3000/materiali/getThumbnailMaterialePdfs');
    expect(Object.fromEntries(indirizzo.searchParams)).toEqual({ id: 'pdf 1', page: '3', ritaglio: '0.1,0.2,0.333333,0.25', lato: String(LATO_MASSIMO_RITAGLIO) });
  });
});

describe('ritaglioDelBox', () => {
  it('il ritaglio di Olimpo esce come data:image/jpeg;base64', async () => {
    const leggi = lettore({ tipo: 'image/jpeg', ritaglio: true, contenuto: JPEG });

    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', leggi)).toBe(`data:image/jpeg;base64,${JPEG.toString('base64')}`);
    expect(leggi).toHaveBeenCalledWith(indirizzoRitaglio('http://olimpo', RICHIESTA));
  });

  it('una risposta che non è un ritaglio non vale: Olimpo senza il parametro dà la pagina intera o "nessuna foto"', async () => {
    // Olimpo che non conosce ritaglio: la pagina intera in WebP
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore({ tipo: 'image/webp', ritaglio: false, contenuto: JPEG }))).toBeNull();
    // ...o l'immagine "nessuna foto", un JPEG senza l'intestazione del ritaglio
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore({ tipo: 'image/jpeg', ritaglio: false, contenuto: JPEG }))).toBeNull();
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore({ tipo: null, ritaglio: true, contenuto: JPEG }))).toBeNull();
  });

  it('un ritaglio vuoto o troppo pesante non vale', async () => {
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore({ tipo: 'image/jpeg', ritaglio: true, contenuto: Buffer.alloc(0) }))).toBeNull();
    const pesante = Buffer.alloc(PESO_MASSIMO_RITAGLIO + 1);
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore({ tipo: 'image/jpeg', ritaglio: true, contenuto: pesante }))).toBeNull();
  });

  it('senza risposta, o con un errore di rete, il ritaglio è null e la chiamata non fallisce', async () => {
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', lettore(null))).toBeNull();
    expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo', vi.fn<LettoreRitaglio>(async () => { throw new Error('ECONNREFUSED'); }))).toBeNull();
  });

  it('senza lettore indicato chiede a Olimpo con fetch: una risposta che non è 200 non è un ritaglio', async () => {
    const fetchFinto = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(new Uint8Array(JPEG), { status: 200, headers: { 'content-type': 'image/jpeg', 'x-olimpo-ritaglio': '1' } }))
      .mockResolvedValueOnce(new Response('{"error":"Material not found"}', { status: 404, headers: { 'content-type': 'application/json' } }));
    try {
      expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo')).toBe(`data:image/jpeg;base64,${JPEG.toString('base64')}`);
      expect(await ritaglioDelBox(RICHIESTA, 'http://olimpo')).toBeNull();
      expect(fetchFinto).toHaveBeenCalledWith(indirizzoRitaglio('http://olimpo', RICHIESTA), expect.objectContaining({ signal: expect.any(AbortSignal) }));
    } finally {
      fetchFinto.mockRestore();
    }
  });
});
