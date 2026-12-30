import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ElementiPagina, GraficaConosciuta } from '../../../../../../lib/sitoWeb/veste/tipi';
import { graficaNelRiquadro } from '../../../../../../lib/sitoWeb/veste/titolo';
import { ErroreHttp } from '../../../../http/clienteHttp';
import { ErroreRispostaOlimpo } from '../../../../http/olimpo';

// Che cosa si chiede a Olimpo per un volantino, e che cosa resta se una parte non arriva. Le scelte sulla
// pagina le fanno le funzioni vere di lib/sitoWeb/veste.
const olimpo = vi.hoisted(() => ({ elementiPagina: vi.fn(), estrattoPagina: vi.fn() }));

vi.mock('../../../../http/olimpoVeste', async importOriginal => ({ ...(await importOriginal<object>()), ...olimpo }));
vi.mock('../../../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { OlimpoOccupato, PaginaTroppoPiena } from '../../../../http/olimpoVeste';
import { LetturaFermata, leggiVolantino, titoloConosciuto, type Conduzione } from '../leggiVolantino';
import { elemento, estratto, fondo, grafica, IMMAGINE, pagina, SEGNO_TESTATA, SEGNO_TITOLO, testata, titolo } from './dati';

const BOX = { x: 0.1, y: 0.4, w: 0.8, h: 0.5 };
const COPERTINA = pagina(fondo(0), titolo(1));

/** Le pagine che Olimpo ha: un errore al posto di una pagina lo lancia. */
const inOlimpo = (...pagine: Array<ElementiPagina | Error>) => olimpo.elementiPagina.mockImplementation(async ({ pagina: numero }: { pagina: number }) => {
  const letta = pagine[numero - 1];
  if (letta instanceof Error) throw letta;
  return letta;
});

const leggi = (quantePagine: number, conduzione: Partial<Conduzione> = {}) => leggiVolantino(
  { idKit: 'kit-1', idPdf: 'pdf-1', proporzioni: Array.from({ length: quantePagine }, (_, i) => 0.7 + i / 100), box: new Map(Array.from({ length: quantePagine - 1 }, (_, i) => [i + 2, [BOX]])) },
  { grafiche: [], avanti: async () => undefined, ultimoTentativo: false, ...conduzione },
);

const nonLeggibile = new ErroreRispostaOlimpo('/veste/elementiPagina', 422);
/** Caduto mentre leggeva: puo' essere il PDF. */
const senzaRisposta = new ErroreHttp('rete', 'http://olimpo.test', false);

beforeEach(() => {
  olimpo.elementiPagina.mockReset();
  olimpo.estrattoPagina.mockReset().mockImplementation(async ({ pagina: numero }: { pagina: number }, elementi: number[]) =>
    estratto(`${String(numero).padStart(8, '0')}${String(elementi[0]).padStart(8, '0')}`));
});

describe('titolo e fondo', () => {
  it('un titolo senza dubbi e\' certo, con il suo estratto a 1200', async () => {
    inOlimpo(COPERTINA);
    const letto = await leggi(1);

    expect(letto.lettura.titolo).toMatchObject({
      elementi: [1], segni: [SEGNO_TITOLO], dubbi: [], grafica: null, immagine: { impronta: '0000000100000001', larghezza: 1200, altezza: 400 },
    });
    expect(letto.lettura.fondo).toMatchObject({ tinta: '#ffee00', scena: null });
    expect(letto.lettura.capitoli).toEqual([]);
    expect(letto.copertina).toEqual(COPERTINA);
    expect(letto.nuoveImmagini.map(({ impronta }) => impronta)).toEqual(['0000000100000001']);
    expect(olimpo.elementiPagina).toHaveBeenCalledExactlyOnceWith({ idPdf: 'pdf-1', pagina: 1, proporzione: 0.7 }, undefined);
    expect(olimpo.estrattoPagina).toHaveBeenCalledExactlyOnceWith({ idPdf: 'pdf-1', pagina: 1, proporzione: 0.7 }, [1], 1200, undefined);
    // Il contenuto sta nelle immagini, non nella lettura
    expect(letto.lettura.titolo?.immagine).not.toHaveProperty('contenuto');
  });

  it('un titolo con le cifre ha un dubbio, ma la sua immagine c\'e\'', async () => {
    inOlimpo(pagina(fondo(0), titolo(1, { tipo: 'testo', lettere: 8, cifre: true })));
    const { lettura } = await leggi(1);
    expect(lettura.titolo?.dubbi).toEqual(['cifre']);
    expect(lettura.titolo?.immagine.impronta).toBe('0000000100000001');
  });

  it('un titolo gia\' confermato si riconosce: niente dubbi, ma l\'immagine e\' quella di questo PDF', async () => {
    inOlimpo(pagina(fondo(0), titolo(1, { tipo: 'testo', lettere: 8, cifre: true })));
    const { lettura, nuoveImmagini } = await leggi(1, { grafiche: [grafica()] });
    expect(lettura.titolo).toMatchObject({ dubbi: [], grafica: 'grafica-1', immagine: { impronta: '0000000100000001' }, elementi: [1] });
    expect(nuoveImmagini).toHaveLength(1);
  });

  it.each<[string, GraficaConosciuta]>([
    ['non e\' confermato', grafica({ confermata: false })],
    ['e\' una testata', grafica({ ruolo: 'testata' })],
  ])('un titolo conosciuto che %s si legge da capo', async (_caso, conosciuta) => {
    inOlimpo(COPERTINA);
    expect((await leggi(1, { grafiche: [conosciuta] })).lettura.titolo?.grafica).toBeNull();
  });

  describe('titolo scelto con un riquadro', () => {
    /** Una scritta di lettere e cifre vicine; troppo in basso perche' il lettore la prenda da se' per un titolo. */
    const parola = (testo: string, x: number) => [...testo].map((lettera, i) => elemento(10 + i, {
      segno: `40.${lettera.charCodeAt(0).toString(16).repeat(6)}`, tratti: 40, riquadro: { x: x + i * 0.06, y: 0.85, w: 0.05, h: 0.08 },
    }));
    const scelta = (testo: string) => grafica({ segni: graficaNelRiquadro(pagina(...parola(testo, 0.3)), { x: 0, y: 0, w: 1, h: 1 })?.segni });

    it('dove e\' uguale in tutto prende l\'immagine salvata, senza un estratto', async () => {
      inOlimpo(pagina(fondo(0), ...parola('BUONO15', 0.4)));
      const { lettura } = await leggi(1, { grafiche: [scelta('BUONO15')] });
      expect(lettura.titolo).toMatchObject({ dubbi: [], grafica: 'grafica-1', immagine: IMMAGINE, elementi: [10, 11, 12, 13, 14, 15, 16] });
      expect(lettura.titolo?.riquadro).toMatchObject({ x: 0.4, y: 0.85, h: 0.08 });
      expect(olimpo.estrattoPagina).not.toHaveBeenCalled();
    });

    it.each(['BUONO10', 'BUONO155', 'BUONO51', 'BUONO1'])('non prende il posto di %s', async (altro) => {
      inOlimpo(pagina(fondo(0), ...parola(altro, 0.4)));
      expect((await leggi(1, { grafiche: [scelta('BUONO15')] })).lettura.titolo).toBeNull();
    });

    it('senza un\'immagine salvata non si usa', () => {
      expect(titoloConosciuto(pagina(...parola('BUONO15', 0.4)), null, [{ ...scelta('BUONO15'), immagine: null }])).toBeNull();
    });
  });

  it('un titolo con una cifra diversa da quello confermato resta da confermare', () => {
    const letto = { riquadro: BOX, elementi: [1], segni: ['40.aa', '40.bb', '40.cc', '40.dd', '40.ee', 'riga..0>1>2>3>4'], dubbi: ['cifre' as const], immagine: IMMAGINE, grafica: null };
    const conosciuto = (dati: Partial<GraficaConosciuta>) => titoloConosciuto(COPERTINA, letto, [grafica({ segni: ['40.aa', '40.bb', '40.cc', '40.dd', '40.ff', 'riga..0>1>2>3>4'], ...dati })]);
    expect(conosciuto({ testo: 'Sconti del 40%' })).toBeNull();
    expect(conosciuto({ testo: null })).toBeNull();
    // Senza cifre nel testo bastano quattro sagome su cinque, e di chi e' riconosciuto resta il suo disegno
    expect(conosciuto({ testo: 'Festa' })).toEqual({ ...letto, dubbi: [], grafica: 'grafica-1' });
  });

  it('una copertina senza un titolo si legge lo stesso', async () => {
    inOlimpo(pagina(fondo(0)));
    const { lettura } = await leggi(1);
    expect(lettura.titolo).toBeNull();
    expect(lettura.fondo.tinta).toBe('#ffee00');
  });

  it('una foto grande dietro il titolo diventa la scena', async () => {
    inOlimpo(pagina(elemento(0, { tipo: 'foto', colore: '#dde8f0', riquadro: { x: 0, y: 0, w: 1, h: 1 } }), titolo(1)));
    const { lettura, nuoveImmagini } = await leggi(1);
    expect(lettura.fondo.scena).toEqual({ impronta: '0000000100000000', larghezza: 1200, altezza: 400 });
    expect(nuoveImmagini).toHaveLength(2);
  });
});

describe('capitoli', () => {
  it('la stessa testata in due pagine e\' un capitolo solo, con una grafica nuova da confermare', async () => {
    inOlimpo(COPERTINA, pagina(fondo(0, '#0000ff'), testata(1)), pagina(fondo(0, '#0000ff')), pagina(fondo(0, '#0000ff'), testata(1)));
    const { lettura, nuoveGrafiche } = await leggi(4);

    expect(nuoveGrafiche).toEqual([{ id: expect.any(String), ruolo: 'testata', segni: [SEGNO_TESTATA], testo: null, improntaImmagine: '0000000200000001', confermataDa: null }]);
    expect(lettura.capitoli).toHaveLength(1);
    expect(lettura.capitoli[0]).toMatchObject({ pagine: [2, 3, 4], testata: { grafica: nuoveGrafiche[0].id, pagina: 2, immagine: { impronta: '0000000200000001' } } });
    expect(olimpo.estrattoPagina).toHaveBeenLastCalledWith({ idPdf: 'pdf-1', pagina: 2, proporzione: 0.71 }, [1], 600, undefined);
  });

  it('una testata gia\' vista tiene la sua grafica, anche se nessuno l\'ha confermata', async () => {
    inOlimpo(COPERTINA, pagina(fondo(0), testata(1)), pagina(fondo(0)));
    const vista = grafica({ id: 'testata-1', ruolo: 'testata', segni: [SEGNO_TESTATA], testo: null, confermata: false });
    const { lettura, nuoveGrafiche } = await leggi(3, { grafiche: [vista] });
    expect(lettura.capitoli[0].testata).toMatchObject({ grafica: 'testata-1', immagine: { impronta: '0000000200000001' } });
    expect(nuoveGrafiche).toEqual([]);
  });

  it('due capitoli non prendono la stessa grafica: "Sconti" al 40% e al 50% restano due', async () => {
    const sconti = (cifra: string) => ['a', 'b', 'c', 'd', cifra].map((lettera, i) =>
      elemento(i + 1, { segno: `40.${lettera.repeat(12)}`, tratti: 40, riquadro: { x: 0.05 + i * 0.05, y: 0.04, w: 0.04, h: 0.05 } }));
    inOlimpo(COPERTINA, pagina(fondo(0), ...sconti('4')), pagina(fondo(0), ...sconti('5')));
    const vista = grafica({ id: 'testata-1', ruolo: 'testata', segni: ['a', 'b', 'c', 'd', '4'].map(lettera => `40.${lettera.repeat(12)}`), testo: 'Sconti' });
    const { lettura, nuoveGrafiche } = await leggi(3, { grafiche: [vista] });
    expect(lettura.capitoli.map(({ pagine, testata: letta }) => [pagine, letta?.grafica])).toEqual([[[2], 'testata-1'], [[3], nuoveGrafiche[0].id]]);
  });

  it('l\'insegna della copertina non diventa una testata', async () => {
    const insegna = (n: number) => elemento(n, { segno: `80.${'e'.repeat(12)}`, tratti: 80, riquadro: { x: 0.7, y: 0.02, w: 0.2, h: 0.05 } });
    inOlimpo(pagina(fondo(0), insegna(1), titolo(2)), pagina(fondo(0), insegna(1)));
    expect((await leggi(2)).lettura.capitoli).toEqual([expect.objectContaining({ pagine: [2], testata: null })]);
  });

  it.each([['che non si legge', nonLeggibile], ['con troppi elementi', new PaginaTroppoPiena(20_000)]])('una pagina interna %s continua il capitolo di prima', async (_caso, errore) => {
    inOlimpo(COPERTINA, pagina(fondo(0), testata(1)), errore);
    const { lettura } = await leggi(3);
    expect(lettura.titolo?.dubbi).toEqual([]);
    expect(lettura.capitoli).toHaveLength(1);
    expect(lettura.capitoli[0].pagine).toEqual([2, 3]);
  });

  it('una testata che non si estrae lascia il capitolo senza immagine', async () => {
    inOlimpo(COPERTINA, pagina(fondo(0), testata(1)), pagina(fondo(0)));
    olimpo.estrattoPagina.mockImplementation(async ({ pagina: numero }: { pagina: number }) => {
      if (numero === 2) throw nonLeggibile;
      return estratto('00000000000000ff');
    });
    const { lettura, nuoveGrafiche } = await leggi(3);
    expect(olimpo.estrattoPagina).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 2 }), [1], 600, undefined);
    expect(lettura.capitoli).toEqual([expect.objectContaining({ pagine: [2, 3], testata: null })]);
    expect(nuoveGrafiche).toEqual([]);
  });
});

describe('quando Olimpo non risponde', () => {
  it('senza la copertina il volantino non si legge, nemmeno all\'ultimo tentativo', async () => {
    inOlimpo(nonLeggibile);
    await expect(leggi(1, { ultimoTentativo: true })).rejects.toBe(nonLeggibile);
  });

  it('un intoppo passeggero su una pagina interna ferma tutto: si rifara\' intera', async () => {
    inOlimpo(COPERTINA, senzaRisposta);
    await expect(leggi(2)).rejects.toBe(senzaRisposta);
  });

  it('all\'ultimo tentativo si va avanti senza quella pagina', async () => {
    inOlimpo(COPERTINA, senzaRisposta);
    expect((await leggi(2, { ultimoTentativo: true })).lettura.titolo).not.toBeNull();
  });

  it('un titolo che non si riesce a estrarre resta senza titolo', async () => {
    inOlimpo(COPERTINA);
    olimpo.estrattoPagina.mockRejectedValue(nonLeggibile);
    expect((await leggi(1)).lettura.titolo).toBeNull();
  });

  it.each<[string, Error]>([
    ['occupato', new OlimpoOccupato(1000)],
    ['spento', new ErroreHttp('rete', 'http://olimpo.test', true)],
    ['da aggiornare', new ErroreRispostaOlimpo('/veste/elementiPagina', 401)],
  ])('%s rimanda sempre, anche all\'ultimo tentativo: per una pagina interna e per un estratto', async (_caso, errore) => {
    inOlimpo(COPERTINA, errore);
    await expect(leggi(2, { ultimoTentativo: true })).rejects.toBe(errore);

    inOlimpo(COPERTINA);
    olimpo.estrattoPagina.mockRejectedValue(errore);
    await expect(leggi(1, { ultimoTentativo: true })).rejects.toBe(errore);
  });

  it('la chiusura del processo ferma la lettura, anche all\'ultimo tentativo', async () => {
    const chiusura = new AbortController();
    inOlimpo(COPERTINA, pagina());
    olimpo.elementiPagina.mockImplementationOnce(async () => COPERTINA).mockImplementationOnce(async () => {
      chiusura.abort();
      throw senzaRisposta;
    });
    await expect(leggi(2, { ultimoTentativo: true, ferma: chiusura.signal })).rejects.toBe(senzaRisposta);
  });

  it('se il volantino non e\' piu\' suo smette di chiedere', async () => {
    inOlimpo(COPERTINA, pagina(), pagina());
    let passi = 0;
    const avanti = async () => { if (++passi > 2) throw new LetturaFermata('Tolta'); };
    await expect(leggi(3, { avanti })).rejects.toBeInstanceOf(LetturaFermata);
    expect(olimpo.elementiPagina).toHaveBeenCalledTimes(2);
  });
});
