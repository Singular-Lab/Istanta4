import { beforeEach, describe, expect, it, vi } from 'vitest';

// Cio' che arriva da Olimpo si salva e finisce nel sito: qui si vede che passa solo la forma prevista.
const finti = vi.hoisted(() => ({ chiamaHttp: vi.fn() }));

vi.mock('../clienteHttp', async importOriginal => ({ ...(await importOriginal<object>()), chiamaHttp: finti.chiamaHttp }));
vi.mock('../../config', () => ({ default: { OLYMPUS_IP_ADDRESS: 'http://olimpo.test/olimpo' } }));

import { ErroreHttp } from '../clienteHttp';
import { ErroreRispostaOlimpo } from '../olimpo';
import { attesaDiOlimpo, elementiPagina, estrattoPagina, intervalli, isPaginaNonLeggibile, OlimpoOccupato, PaginaTroppoPiena } from '../olimpoVeste';

const PAGINA = { idPdf: 'pdf 1', pagina: 3, proporzione: 0.707 };

const elemento = (altro: Record<string, unknown> = {}) => ({
  n: 0, tipo: 'forma', riquadro: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, colore: '#ff0000', sfumatura: null, opacita: 1,
  segno: '120.0123456789ab', tratti: 120, ritagliato: false, lettere: 0, cifre: false, ...altro,
});
const pagina = (...elementi: unknown[]) => ({ proporzione: 0.707, larghezza: 595.3, altezza: 841.9, elementi });

const webp = Buffer.concat([Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8L', 'latin1'), Buffer.alloc(20, 7)]);
const immagine = (contenuto: Buffer, misure: Record<string, string> = { 'X-Larghezza': '1200', 'X-Altezza': '640' }) =>
  new Response(new Uint8Array(contenuto), { headers: { 'content-type': 'image/webp', ...misure } });

const rispondi = (risposta: Response) => finti.chiamaHttp.mockResolvedValue(risposta);

beforeEach(() => finti.chiamaHttp.mockReset());

describe('elementi di una pagina', () => {
  it('chiede la pagina giusta e tiene solo i campi conosciuti', async () => {
    const sfumatura = { angolo: 90, fermate: [{ a: 0, colore: '#000000' }, { a: 1, colore: '#ffffff' }] };
    const [primo, secondo] = [elemento({ testo: 'mai' }), elemento({ n: 4, tipo: 'foto', colore: null, sfumatura, segno: null, tratti: 0 })];
    rispondi(Response.json({ ...pagina(primo, secondo), altro: 1 }));

    // I numeri saltano quando un oggetto sta fuori dalla pagina
    expect(await elementiPagina(PAGINA)).toEqual(pagina(elemento(), secondo));
    const [indirizzo, opzioni] = finti.chiamaHttp.mock.calls[0];
    expect(indirizzo).toBe('http://olimpo.test/olimpo/veste/elementiPagina?id=pdf+1&page=3&proporzione=0.707');
    expect(opzioni).toMatchObject({ idempotente: true });
  });

  it('una pagina vuota va bene', async () => {
    rispondi(Response.json(pagina()));
    expect((await elementiPagina(PAGINA)).elementi).toEqual([]);
  });

  it.each<[string, unknown]>([
    ['non e\' una pagina', []],
    ['misure impossibili', { ...pagina(), larghezza: 0 }],
    ['proporzione che non e\' un numero', { ...pagina(), proporzione: '0.7' }],
    ['colore con del CSS', pagina(elemento({ colore: 'red;background:url(x)' }))],
    ['segno di un\'altra forma', pagina(elemento({ segno: 'abc' }))],
    ['riquadro fuori dalla pagina', pagina(elemento({ riquadro: { x: 0, y: 0, w: 4, h: 1 } }))],
    ['sfumatura con un colore sbagliato', pagina(elemento({ sfumatura: { angolo: 0, fermate: [{ a: 0, colore: 'blu' }] } }))],
    ['tipo sconosciuto', pagina(elemento({ tipo: 'video' }))],
    ['elementi non in ordine', pagina(elemento({ n: 5 }), elemento({ n: 5 }))],
  ])('rifiuta una risposta con %s', async (_caso, corpo) => {
    rispondi(Response.json(corpo));
    await expect(elementiPagina(PAGINA)).rejects.toThrow('forma prevista');
  });

  it('oltre 5.000 elementi la pagina non si legge, come se Olimpo non la aprisse', async () => {
    const piena = (quanti: number) => pagina(...Array.from({ length: quanti }, (_, n) => elemento({ n })));
    rispondi(Response.json(piena(5000)));
    expect((await elementiPagina(PAGINA)).elementi).toHaveLength(5000);
    rispondi(Response.json(piena(5001)));
    await expect(elementiPagina(PAGINA)).rejects.toSatisfy(errore => errore instanceof PaginaTroppoPiena && isPaginaNonLeggibile(errore));
  });

  it('non leggibile e\' solo il 422, non un errore che puo\' passare', () => {
    const conStato = (status: number) => isPaginaNonLeggibile(new ErroreRispostaOlimpo('/veste/elementiPagina', status));
    expect([422, 404, 500].map(conStato)).toEqual([true, false, false]);
  });

  it('si ferma quando la risposta e\' troppo grande', async () => {
    const pezzo = new Uint8Array(1024 * 1024);
    const annullato = vi.fn();
    let mandati = 0;
    rispondi(new Response(new ReadableStream({
      pull: flusso => { mandati += 1; flusso.enqueue(pezzo); },
      cancel: annullato,
    })));
    await expect(elementiPagina(PAGINA)).rejects.toThrow('oltre');
    expect(annullato).toHaveBeenCalledOnce();
    expect(mandati).toBeLessThan(20);
  });

  it('occupato: dice quando ripassare, con un limite', async () => {
    rispondi(new Response(null, { status: 503, headers: { 'Retry-After': '12' } }));
    await expect(elementiPagina(PAGINA)).rejects.toMatchObject({ name: 'OlimpoOccupato', attesaMs: 12_000 });
    rispondi(new Response(null, { status: 503 }));
    await expect(elementiPagina(PAGINA)).rejects.toMatchObject({ attesaMs: 30_000 });
    rispondi(new Response(null, { status: 503, headers: { 'Retry-After': '999999' } }));
    await expect(elementiPagina(PAGINA)).rejects.toSatisfy(errore => errore instanceof OlimpoOccupato && errore.attesaMs === 600_000);
  });

  it.each([400, 404, 422, 500])('con %i l\'errore porta lo stato', async status => {
    rispondi(new Response('motivo', { status }));
    await expect(elementiPagina(PAGINA)).rejects.toSatisfy(errore => errore instanceof ErroreRispostaOlimpo && errore.status === status);
  });
});

describe('quando e\' Olimpo a non poter lavorare', () => {
  const minuti = (quanti: number) => quanti * 60_000;
  const rete = (motivo: 'rete' | 'timeout', primaDellInvio: boolean) => new ErroreHttp(motivo, 'http://olimpo.test', primaDellInvio);

  it.each<[string, Error, number | null]>([
    ['occupato', new OlimpoOccupato(12_000), 12_000],
    ['connessione rifiutata', rete('rete', true), minuti(5)],
    ['spento dietro un proxy (502)', new ErroreRispostaOlimpo('/veste/elementiPagina', 502), minuti(5)],
    ['proxy senza risposta in tempo (504)', new ErroreRispostaOlimpo('/veste/elementiPagina', 504), null],
    ['senza le rotte (401)', new ErroreRispostaOlimpo('/veste/elementiPagina', 401), minuti(60)],
    ['senza le rotte (403)', new ErroreRispostaOlimpo('/veste/elementiPagina', 403), minuti(60)],
    ['connessione caduta a meta\'', rete('rete', false), null],
    ['tempo scaduto', rete('timeout', false), null],
    ['pagina illeggibile', new ErroreRispostaOlimpo('/veste/elementiPagina', 422), null],
    ['errore di Olimpo', new ErroreRispostaOlimpo('/veste/elementiPagina', 500), null],
  ])('%s', (_caso, errore, attesa) => {
    expect(attesaDiOlimpo(errore)).toBe(attesa);
  });
});

describe('estratto', () => {
  it('gli elementi vicini vanno in un intervallo solo', () => {
    expect(intervalli([14, 12, 13, 44, 12])).toBe('12-14,44');
    expect(intervalli([3])).toBe('3');
  });

  it('da\' l\'immagine con le sue misure e l\'impronta del contenuto', async () => {
    rispondi(immagine(webp));
    const letto = await estrattoPagina(PAGINA, [12, 13, 44], 1200);
    expect(letto).toEqual({ impronta: expect.stringMatching(/^[0-9a-f]{16}$/), larghezza: 1200, altezza: 640, contenuto: webp });
    const parametri = new URL(finti.chiamaHttp.mock.calls[0][0]).searchParams;
    expect(Object.fromEntries(parametri)).toEqual({ id: 'pdf 1', page: '3', proporzione: '0.707', elementi: '12-13,44', larghezza: '1200' });

    rispondi(immagine(webp));
    expect((await estrattoPagina(PAGINA, [12], 600)).impronta).toBe(letto.impronta);
  });

  it.each<[string, Response]>([
    ['un\'immagine che non e\' WebP', immagine(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))],
    ['misure mancanti', immagine(webp, {})],
    ['misure enormi', immagine(webp, { 'X-Larghezza': '1200', 'X-Altezza': '90000' })],
    ['un corpo vuoto', immagine(Buffer.alloc(0))],
  ])('rifiuta %s', async (_caso, risposta) => {
    rispondi(risposta);
    await expect(estrattoPagina(PAGINA, [1], 600)).rejects.toThrow('WebP');
  });

  it('rifiuta un\'immagine troppo pesante', async () => {
    rispondi(immagine(Buffer.concat([webp, Buffer.alloc(3 * 1024 * 1024)])));
    await expect(estrattoPagina(PAGINA, [1], 1200)).rejects.toThrow('oltre');
  });
});
