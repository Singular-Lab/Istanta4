import { describe, expect, it } from 'vitest';
import { GIORNI_MASSIMI_CALENDARIO, giorniDelPeriodo } from '../../consultazione/calendarioPromo';
import { numeroGiorno } from '../lineaDelTempo';
import {
  alleggerisci,
  annoAlCentro,
  anniDelVisibile,
  centrataSu,
  estremiDi,
  inquadraturaPerVedere,
  primaRigaInVista,
  decadimentoInerzia,
  FASCIA_BORDO,
  giornoAllaX,
  giorniTrascinati,
  interpolaInquadratura,
  periodoDelNavigatore,
  spostaBordo,
  stessoGiornoAltroAnno,
  velocitaBordo,
  velocitaDaCampioni,
  zoomConDueDita,
  inquadraturaDaParametri,
  inquadraturaIniziale,
  inquadraturaSu,
  limitaZoom,
  livelloDelZoom,
  parametriDaInquadratura,
  periodoVisibile,
  pixelDellaRotella,
  scorri,
  xDelGiorno,
  ZOOM_INIZIALE,
  ZOOM_MASSIMO,
  zoomAttorno,
  zoomDallaRotella,
} from '../vistaContinua';

// Spec calendario-volantini, "Periodo, riepilogo e filtri del calendario dei volantini": linea del
// tempo continua, zoom attorno al puntatore, livelli pronti, al massimo un anno, tutto nell'indirizzo.

const LARGHEZZA = 1000;

describe('apertura e Oggi', () => {
  it('si apre alla scala Mesi con oggi a un quinto della larghezza', () => {
    const inquadratura = inquadraturaSu('2027-03-15', LARGHEZZA);
    expect(inquadratura.pixelGiorno).toBe(ZOOM_INIZIALE);
    expect(livelloDelZoom(inquadratura.pixelGiorno)).toBe('mesi');
    expect(xDelGiorno(inquadratura, '2027-03-15')).toBeCloseTo(200);
    expect(periodoVisibile(inquadratura, LARGHEZZA).dal < '2027-03-15').toBe(true);
  });

  it('senza niente nell\'indirizzo usa oggi; con inizio e zoom li rispetta', () => {
    expect(inquadraturaIniziale({ inizio: null, pixelGiorno: null }, '2027-03-15', LARGHEZZA)).toEqual(inquadraturaSu('2027-03-15', LARGHEZZA));
    expect(inquadraturaIniziale({ inizio: '2027-06-01', pixelGiorno: 26 }, '2027-03-15', LARGHEZZA)).toEqual({ inizio: numeroGiorno('2027-06-01'), pixelGiorno: 26 });
  });
});

describe('scorrere e ingrandire', () => {
  it('scorre di pixel, anche di frazioni di giorno', () => {
    const inquadratura = { inizio: numeroGiorno('2027-03-01'), pixelGiorno: 10 };
    expect(scorri(inquadratura, 25).inizio).toBe(numeroGiorno('2027-03-01') + 2.5);
    expect(giornoAllaX(scorri(inquadratura, 25), 0)).toBe('2027-03-03');
    expect(giornoAllaX(scorri(inquadratura, -5), 0)).toBe('2027-02-28');
  });

  it('lo zoom tiene fermo il giorno sotto il puntatore', () => {
    const inquadratura = { inizio: numeroGiorno('2027-03-01'), pixelGiorno: 9 };
    const x = xDelGiorno(inquadratura, '2027-03-20') + 4;
    const ingrandita = zoomAttorno(inquadratura, zoomDallaRotella(9, -200), x, LARGHEZZA);
    expect(ingrandita.pixelGiorno).toBeGreaterThan(9);
    expect(giornoAllaX(ingrandita, x)).toBe('2027-03-20');
    expect(ingrandita.inizio + x / ingrandita.pixelGiorno).toBeCloseTo(inquadratura.inizio + x / inquadratura.pixelGiorno);
  });

  it('non mostra mai piu\' di un anno e non ingrandisce oltre il massimo', () => {
    // Su uno schermo largo il minimo dipende dalla larghezza, anche con l'inizio a meta' giornata
    const minima = zoomAttorno({ inizio: numeroGiorno('2027-01-01') + 0.5, pixelGiorno: 6 }, 0.1, 0, 1500);
    const visibile = periodoVisibile(minima, 1500);
    expect(minima.pixelGiorno).toBeGreaterThan(4);
    expect(numeroGiorno(visibile.al) - numeroGiorno(visibile.dal) + 1).toBeLessThanOrEqual(366);
    expect(limitaZoom(500, LARGHEZZA)).toBe(ZOOM_MASSIMO);
    // Su uno schermo stretto il minimo resta quello assoluto
    expect(limitaZoom(0.1, 300)).toBe(3);
  });

  it('riconosce i livelli pronti solo quando lo zoom e\' quello', () => {
    expect(livelloDelZoom(26)).toBe('settimane');
    expect(livelloDelZoom(4)).toBe('trimestri');
    expect(livelloDelZoom(12.5)).toBeNull();
  });

  it('misura la rotella in pixel qualunque sia l\'unita\'', () => {
    expect(pixelDellaRotella(3, 0, LARGHEZZA)).toBe(3);
    expect(pixelDellaRotella(3, 1, LARGHEZZA)).toBe(48);
    expect(pixelDellaRotella(1, 2, LARGHEZZA)).toBe(LARGHEZZA);
  });
});

describe("righe degli anni in vista", () => {
  const L = 960;

  it("carica gli anni toccati dal visibile, uno o due, ciascuno intero", () => {
    expect(anniDelVisibile({ dal: '2027-02-21', al: '2027-06-08' })).toEqual([{ dal: '2027-01-01', al: '2027-12-31' }]);
    // L'11 dicembre 2026 all'apertura: oggi a un quinto della larghezza, il centro è già nel 2027
    expect(anniDelVisibile({ dal: '2026-11-15', al: '2027-05-23' })).toEqual([
      { dal: '2026-01-01', al: '2026-12-31' },
      { dal: '2027-01-01', al: '2027-12-31' },
    ]);
    expect(annoAlCentro({ dal: '2026-11-15', al: '2027-05-23' })).toBe(2027);
  });

  it("ogni anno resta entro il limite del server, anche bisestile", () => {
    const [anno] = anniDelVisibile({ dal: '2028-01-10', al: '2028-12-20' });
    expect(anno).toEqual({ dal: '2028-01-01', al: '2028-12-31' });
    expect(giorniDelPeriodo(anno)).toBe(GIORNI_MASSIMI_CALENDARIO);
  });

  it("scorrendo in avanti l'anno nuovo si aggiunge e quello lasciato esce, una volta ciascuno", () => {
    let inquadratura = inquadraturaSu('2027-03-15', L);
    const sequenza: string[] = [];
    // Dal 21 febbraio 2027 all'estate del 2028, a passi di un quarto della larghezza (quasi 27 giorni)
    for (let passo = 0; passo < 16; passo++) {
      const anni = anniDelVisibile(periodoVisibile(inquadratura, L))
        .map(anno => anno.dal.slice(0, 4))
        .join('+');
      if (sequenza.at(-1) !== anni) sequenza.push(anni);
      inquadratura = scorri(inquadratura, L / 4);
    }
    expect(sequenza).toEqual(['2027', '2027+2028', '2028']);
  });

  it('prende il primo e l\'ultimo giorno di fasi e punti', () => {
    expect(
      estremiDi([
        { dal: '2027-03-01', al: '2027-03-14' },
        { dal: '2027-02-20', al: '2027-02-20' },
        { dal: '2027-02-01', al: '2027-02-20' },
      ])
    ).toEqual({ dal: '2027-02-01', al: '2027-03-14' });
    expect(estremiDi([])).toBeNull();
  });

  it('trova la prima riga con un giorno nel visibile, estremi compresi', () => {
    const estremi = [{ dal: '2027-01-04', al: '2027-01-17' }, null, { dal: '2027-03-01', al: '2027-03-14' }, { dal: '2027-02-20', al: '2027-04-30' }];
    expect(primaRigaInVista(estremi, { dal: '2027-03-10', al: '2027-06-01' })).toBe(2);
    expect(primaRigaInVista(estremi, { dal: '2027-01-17', al: '2027-02-01' })).toBe(0);
    expect(primaRigaInVista(estremi, { dal: '2027-07-01', al: '2027-08-01' })).toBe(-1);
  });

  it('porta in vista una barra: al centro se ci sta, altrimenti con in vista il lato chiesto', () => {
    const corta = inquadraturaPerVedere({ dal: '2027-03-01', al: '2027-03-14' }, 'fine', L, 9);
    expect(corta.pixelGiorno).toBe(9);
    expect(corta.inizio + L / 2 / 9).toBeCloseTo(numeroGiorno('2027-03-08'));
    const lunga = { dal: '2027-01-01', al: '2027-06-30' };
    expect(xDelGiorno(inquadraturaPerVedere(lunga, 'fine', L, 9), '2027-07-01')).toBeCloseTo(L * 0.8);
    expect(xDelGiorno(inquadraturaPerVedere(lunga, 'inizio', L, 9), '2027-01-01')).toBeCloseTo(L * 0.2);
  });
});

describe('indirizzo', () => {
  it('scrive il primo giorno visibile e lo zoom, ma non quello iniziale', () => {
    const inquadratura = { inizio: numeroGiorno('2027-03-01') + 0.6, pixelGiorno: 12.34 };
    expect(parametriDaInquadratura(inquadratura)).toEqual({ inizio: '2027-03-01', zoom: '12.3', dal: null, al: null, vista: null });
    expect(parametriDaInquadratura({ ...inquadratura, pixelGiorno: ZOOM_INIZIALE }).zoom).toBeNull();
  });

  it('legge inizio e zoom, e gli indirizzi di prima con dal e vista', () => {
    expect(inquadraturaDaParametri(new URLSearchParams('inizio=2027-03-01&zoom=12.3'))).toEqual({ inizio: '2027-03-01', pixelGiorno: 12.3 });
    expect(inquadraturaDaParametri(new URLSearchParams('dal=2027-02-01&al=2027-04-30&vista=settimane'))).toEqual({ inizio: '2027-02-01', pixelGiorno: 26 });
    expect(inquadraturaDaParametri(new URLSearchParams('inizio=ieri&zoom=tanto'))).toEqual({ inizio: null, pixelGiorno: null });
    expect(inquadraturaDaParametri(new URLSearchParams('zoom=900')).pixelGiorno).toBe(ZOOM_MASSIMO);
  });
});

describe('movimenti della linea del tempo', () => {
  const L = 960;

  it("un movimento animato parte e arriva esatto, rallenta alla fine e ingrandisce in proporzione", () => {
    const da = { inizio: 100, pixelGiorno: 4 };
    const a = { inizio: 200, pixelGiorno: 16 };
    expect(interpolaInquadratura(da, a, 0, L)).toEqual(da);
    expect(interpolaInquadratura(da, a, 1, L)).toEqual(a);
    // A metà lo zoom è la media geometrica: 8 pixel al giorno
    expect(interpolaInquadratura(da, a, 0.5, L).pixelGiorno).toBeCloseTo(8);
    expect(alleggerisci(0)).toBe(0);
    expect(alleggerisci(1)).toBe(1);
    expect(alleggerisci(0.5)).toBeGreaterThan(0.5);
  });

  it('mette un giorno al centro della traccia', () => {
    const centrata = centrataSu('2027-03-15', L, 10);
    expect(giornoAllaX(centrata, L / 2)).toBe('2027-03-15');
  });

  it("il lancio prende la velocità degli ultimi istanti e rallenta fino a fermarsi", () => {
    expect(velocitaDaCampioni([])).toEqual({ x: 0, y: 0 });
    expect(velocitaDaCampioni([{ t: 0, x: 0, y: 0 }, { t: 500, x: 900, y: 0 }, { t: 550, x: 950, y: 10 }, { t: 600, x: 1000, y: 20 }])).toEqual({ x: 1, y: 0.2 });
    const { spostamento, velocita } = decadimentoInerzia(1, 16);
    expect(spostamento).toBeGreaterThan(15);
    expect(spostamento).toBeLessThan(16);
    expect(velocita).toBeLessThan(1);
    // Un lancio intero non va oltre velocità per costante di tempo
    expect(decadimentoInerzia(1, 100000).spostamento).toBeCloseTo(325);
  });

  it('ai bordi, trascinando una data, si scorre da sé, più veloce più si è vicini al bordo', () => {
    expect(velocitaBordo(L / 2, L)).toBe(0);
    expect(velocitaBordo(FASCIA_BORDO + 1, L)).toBe(0);
    expect(velocitaBordo(FASCIA_BORDO / 2, L)).toBeLessThan(0);
    expect(velocitaBordo(-20, L)).toBeLessThan(velocitaBordo(FASCIA_BORDO / 2, L));
    expect(velocitaBordo(L - 1, L)).toBeGreaterThan(0);
    expect(velocitaBordo(10, 60)).toBe(0);
  });

  it('i giorni trascinati contano anche lo scorrimento da sé', () => {
    const iniziale = { inizio: 1000, pixelGiorno: 10 };
    expect(giorniTrascinati(iniziale, 500, iniziale, 530)).toBe(3);
    // Il puntatore fermo al bordo mentre la linea del tempo scorre di 5 giorni
    expect(giorniTrascinati(iniziale, 500, { inizio: 1005, pixelGiorno: 10 }, 500)).toBe(5);
    expect(giorniTrascinati(iniziale, 500, iniziale, 496)).toBe(0);
  });

  it('con due dita la distanza fa lo zoom e il giorno sotto il punto medio resta sotto le dita', () => {
    const iniziale = { inizio: 1000, pixelGiorno: 10 };
    const doppio = zoomConDueDita(iniziale, L, 400, 100, 400, 200);
    expect(doppio.pixelGiorno).toBe(20);
    expect(doppio.inizio + 400 / doppio.pixelGiorno).toBeCloseTo(1040);
    const spostato = zoomConDueDita(iniziale, L, 400, 100, 500, 100);
    expect(spostato.pixelGiorno).toBe(10);
    expect(spostato.inizio).toBeCloseTo(990);
    expect(zoomConDueDita(iniziale, L, 400, 100, 400, 10000).pixelGiorno).toBe(ZOOM_MASSIMO);
  });
});

describe("navigatore dell'anno", () => {
  const L = 960;

  it("mostra l'anno del centro del visibile, allargato a cavallo di Capodanno", () => {
    expect(periodoDelNavigatore({ dal: '2027-02-21', al: '2027-06-08' })).toEqual({ dal: '2027-01-01', al: '2027-12-31' });
    expect(periodoDelNavigatore({ dal: '2026-12-10', al: '2027-02-20' })).toEqual({ dal: '2026-12-10', al: '2027-12-31' });
    expect(periodoDelNavigatore({ dal: '2026-11-01', al: '2027-01-10' })).toEqual({ dal: '2026-01-01', al: '2027-01-10' });
  });

  it('spostando un bordo del riquadro l\'altro resta fermo, nei limiti dello zoom', () => {
    const inquadratura = { inizio: 1000, pixelGiorno: 10 };
    const fine = 1000 + L / 10;
    const allargata = spostaBordo(inquadratura, L, 'inizio', -96);
    expect(allargata.inizio + L / allargata.pixelGiorno).toBeCloseTo(fine);
    expect(allargata.pixelGiorno).toBeCloseTo(5);
    const stretta = spostaBordo(inquadratura, L, 'fine', -48);
    expect(stretta.inizio).toBe(1000);
    expect(stretta.pixelGiorno).toBeCloseTo(20);
    expect(spostaBordo(inquadratura, L, 'fine', -95).pixelGiorno).toBe(ZOOM_MASSIMO);
    expect(spostaBordo(inquadratura, L, 'inizio', -5000).pixelGiorno).toBe(limitaZoom(0, L));
  });

  it("passa allo stesso giorno di un altro anno, anche dal 29 febbraio", () => {
    expect(stessoGiornoAltroAnno('2027-03-15', 1)).toBe('2028-03-15');
    expect(stessoGiornoAltroAnno('2028-02-29', -1)).toBe('2027-02-28');
    expect(stessoGiornoAltroAnno('2027-12-31', -1)).toBe('2026-12-31');
  });
});
