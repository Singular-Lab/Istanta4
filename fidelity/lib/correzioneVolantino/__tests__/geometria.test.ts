import { describe, expect, it } from 'vitest';
import {
  aspectRatioDopo,
  colonneDelRiquadro,
  convenzioneDellaPagina,
  convenzioneDellaRiga,
  paginaDellaRiga,
  percentualeNelKit,
  problemaDelRiquadro,
  proporzioneDellaRiga,
  riquadroDellaRiga,
  riquadroNellaPagina,
} from '../geometria';

// Le due convenzioni delle fonti: storico (Plugin) e Istanta (doppia pagina, frazione)
const storico = { pag: 3, x: 100, y: 200, w: 300, h: 150, w_page: 1000, h_page: 1400, perc_ingombro: 3.2143 };
const istantaDestra = { pag: 4, x: 1100, y: 200, w: 300, h: 150, w_page: 1000, h_page: 1400, perc_ingombro: 0.032143 };

const vicino = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-3);

describe('riquadro di una riga', () => {
  it('lo storico ha x relativa alla pagina', () => {
    expect(riquadroDellaRiga(storico)).toEqual({ x: 0.1, y: 0.142857, w: 0.3, h: 0.107143 });
  });

  it('Istanta scrive le pagine destre da w_page in su: il riquadro torna nella pagina', () => {
    expect(riquadroDellaRiga(istantaDestra)?.x).toBe(0.1);
  });

  it('non taglia un box che sborda (dati della fonte): si vede fuori pagina', () => {
    expect(riquadroDellaRiga({ ...storico, x: -50 })?.x).toBe(-0.05);
  });

  it('senza pagina o misure della pagina non c\'è riquadro', () => {
    expect(riquadroDellaRiga({ ...storico, pag: null })).toBeNull();
    expect(riquadroDellaRiga({ ...storico, w_page: 0 })).toBeNull();
    expect(riquadroDellaRiga({ ...storico, h: '' })).toBeNull();
  });

  it('i valori testuali del database valgono come numeri', () => {
    expect(riquadroDellaRiga({ pag: '2', x: '100', y: '0', w: '500', h: '700', w_page: '1000', h_page: '1400' })).toEqual({ x: 0.1, y: 0, w: 0.5, h: 0.5 });
    expect(paginaDellaRiga({ pag: '2' })).toBe(2);
    expect(paginaDellaRiga({ pag: 0 })).toBeNull();
    expect(proporzioneDellaRiga(storico)).toBeCloseTo(1000 / 1400, 5);
  });
});

describe('colonne di un riquadro: l\'inverso della lettura', () => {
  it('lo storico resta storico: x sulla pagina e ingombro in percentuale', () => {
    const convenzione = convenzioneDellaRiga(storico, true)!;
    expect(convenzione).toMatchObject({ doppiaPagina: false, percentuale: true });
    const colonne = colonneDelRiquadro(3, { x: 0.2, y: 0.1, w: 0.25, h: 0.2 }, convenzione);
    expect(colonne).toMatchObject({ pag: 3, x: 200, y: 140, w: 250, h: 280, w_page: 1000, h_page: 1400, perc_ingombro: 5 });
    const riletto = riquadroDellaRiga(colonne)!;
    vicino(riletto.x, 0.2);
    vicino(riletto.h, 0.2);
  });

  it('una riga di Istanta sulla pagina destra resta sulla doppia pagina, con l\'ingombro in frazione', () => {
    const convenzione = convenzioneDellaRiga(istantaDestra, false)!;
    expect(convenzione).toMatchObject({ doppiaPagina: true, percentuale: false });
    const colonne = colonneDelRiquadro(4, { x: 0.5, y: 0.5, w: 0.2, h: 0.1 }, convenzione);
    expect(colonne.x).toBe(1500);
    expect(colonne.perc_ingombro).toBeCloseTo(0.02, 6);
    expect(riquadroDellaRiga(colonne)?.x).toBe(0.5);
  });

  it('sulla doppia pagina un riquadro che sborda a sinistra resta dal bordo, per non cambiare pagina', () => {
    const convenzione = convenzioneDellaRiga(istantaDestra, false)!;
    expect(colonneDelRiquadro(4, { x: -0.1, y: 0, w: 0.3, h: 0.1 }, convenzione).x).toBe(1000);
  });

  it('una riga senza ingombro prende la convenzione del kit', () => {
    expect(convenzioneDellaRiga({ ...storico, perc_ingombro: null }, true)?.percentuale).toBe(true);
    expect(convenzioneDellaRiga({ ...storico, perc_ingombro: null }, false)?.percentuale).toBe(false);
    expect(percentualeNelKit([storico, istantaDestra])).toBe(true);
    expect(percentualeNelKit([istantaDestra])).toBe(false);
  });
});

describe('convenzione per un box disegnato', () => {
  it('quella delle righe della stessa pagina', () => {
    expect(convenzioneDellaPagina([storico, istantaDestra], 4, null)).toMatchObject({ doppiaPagina: true, larghezza: 1000, altezza: 1400 });
    expect(convenzioneDellaPagina([storico, istantaDestra], 3, null).doppiaPagina).toBe(false);
  });

  it('senza righe nella pagina, la doppia pagina se le pagine della stessa parità sono scritte così', () => {
    expect(convenzioneDellaPagina([istantaDestra], 6, null).doppiaPagina).toBe(true);
    expect(convenzioneDellaPagina([istantaDestra], 5, null).doppiaPagina).toBe(false);
  });

  it('senza nessuna misura: 1000 di larghezza e la proporzione data, o A4', () => {
    expect(convenzioneDellaPagina([], 1, 0.5)).toMatchObject({ larghezza: 1000, altezza: 2000, doppiaPagina: false });
    expect(convenzioneDellaPagina([], 1, null).altezza).toBeCloseTo(1414.286, 2);
  });
});

describe('riquadro accettato', () => {
  it('un riquadro nella pagina va bene, anche fino al bordo', () => {
    expect(problemaDelRiquadro({ x: 0.1, y: 0.1, w: 0.2, h: 0.2 })).toBeNull();
    expect(problemaDelRiquadro({ x: 0, y: 0, w: 1, h: 1 })).toBeNull();
    expect(problemaDelRiquadro({ x: 0.8, y: 0, w: 0.2005, h: 0.1 })).toBeNull();
  });

  it.each([
    [null, 'Riquadro mancante'],
    [{ x: '0.1', y: 0, w: 0.1, h: 0.1 }, 'numerici'],
    [{ x: 0, y: 0, w: 0.001, h: 0.1 }, 'troppo piccolo'],
    [{ x: 0.1, y: 0, w: 0.2, h: 0 }, 'troppo piccolo'],
    // Lo scenario della spec: posizione orizzontale al 90% e larghezza al 20%
    [{ x: 0.9, y: 0, w: 0.2, h: 0.1 }, 'esce dalla pagina'],
    [{ x: -0.05, y: 0.5, w: 0.2, h: 0.1 }, 'esce dalla pagina'],
    [{ x: 0.1, y: 0.95, w: 0.2, h: 0.1 }, 'esce dalla pagina'],
  ])('%j si rifiuta', (riquadro, motivo) => {
    expect(problemaDelRiquadro(riquadro)).toContain(motivo);
  });

  it('l\'arrotondamento al bordo si riporta dentro', () => {
    expect(riquadroNellaPagina({ x: -0.0004, y: 0.5, w: 0.2, h: 0.5004 })).toEqual({ x: 0, y: 0.5, w: 0.2, h: 0.5 });
  });
});

describe('aspect_ratio', () => {
  it('si riscrive solo se era la proporzione del box', () => {
    expect(aspectRatioDopo({ ...storico, aspect_ratio: 2 }, { w: 300, h: 300 })).toBe(1);
    expect(aspectRatioDopo({ ...storico, aspect_ratio: 0.75 }, { w: 300, h: 300 })).toBeUndefined();
    expect(aspectRatioDopo({ ...storico, aspect_ratio: null }, { w: 300, h: 300 })).toBeUndefined();
  });
});
