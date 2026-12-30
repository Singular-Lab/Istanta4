import { describe, expect, it } from 'vitest';
import { BLOCCHI_PREDEFINITI, CAPITOLO_SENZA_SCELTE, REGIA_VUOTA, VISIBILE_A_TUTTI, type Blocco } from '../tipi';
import {
  BLOCCHI_MASSIMI,
  CAPITOLI_MASSIMI,
  OFFERTE_RICORDATE_MASSIME,
  problemaAnteprimaRegia,
  problemaBlocco,
  problemaContenutoRegia,
  problemaGrafica,
  problemaRegiaDaSalvare,
  problemaVersioni,
  problemaVersioniDaPubblicare,
  problemaVisibilita,
  QUANTITA_MASSIMA_OFFERTE,
} from '../validatori';
import { ALTRO, AREA, bloccoImmagine, bloccoOfferte, bloccoTesto, CANALE, NEGOZIO, REGOLA_LIBERA } from './finti';

const buono: Blocco = { id: 'b-buono', tipo: 'buono', titolo: '', valore: '10 €', testo: 'Sulla prossima spesa', condizione: '', visibilita: VISIBILE_A_TUTTI };
const semplice = { titolo: '', visibilita: VISIBILE_A_TUTTI };
const contenuto = (regia: Record<string, unknown> = {}, fissi: unknown = BLOCCHI_PREDEFINITI) => ({ regia: { ...REGIA_VUOTA, ...regia }, fissi });
/** Il problema quando nella regia cambia solo questo. */
const problema = (regia: Record<string, unknown>, fissi?: unknown) => problemaContenutoRegia(contenuto(regia, fissi));

describe('chi lo vede', () => {
  const visibilita = (campi: Record<string, unknown>) => problemaVisibilita({ ...VISIBILE_A_TUTTI, ...campi });

  it.each([
    {}, { dal: '2027-01-05', al: '2027-01-05' }, { insegne: [CANALE], aree: [AREA], puntiVendita: [NEGOZIO] },
    { ricorrenza: { tipo: 'settimana', giorni: [1, 7] } }, { ricorrenza: { tipo: 'mese', giorni: [31] } },
    { ricorrenza: { tipo: 'anno', dal: '12-08', al: '01-06' } }, { ricorrenza: { tipo: 'anno', dal: '02-29', al: '02-29' } },
    { seOfferte: { reparto: 'Pesce', meccanica: 'carta', scontoMinimo: 30, prezzoMassimo: 4.99 } },
  ])('accetta %o', (campi) => {
    expect(visibilita(campi)).toBeNull();
  });

  it.each<[Record<string, unknown>, RegExp]>([
    [{ dal: '2027-02-30' }, /una data non è valida/], [{ al: undefined }, /una data non è valida/], [{ dal: '2027-01-06', al: '2027-01-05' }, /viene dopo/],
    [{ insegne: ['lazio'] }, /non è valido/], [{ aree: undefined }, /non è valido/], [{ puntiVendita: Array(501).fill(NEGOZIO) }, /non è valido/],
    [{ ricorrenza: { tipo: 'settimana', giorni: [] } }, /giorno della settimana/], [{ ricorrenza: { tipo: 'settimana', giorni: [0] } }, /giorno della settimana/],
    [{ ricorrenza: { tipo: 'settimana', giorni: [8] } }, /giorno della settimana/], [{ ricorrenza: { tipo: 'settimana', giorni: [2, 2] } }, /giorno della settimana/],
    [{ ricorrenza: { tipo: 'mese', giorni: [32] } }, /giorno del mese/], [{ ricorrenza: { tipo: 'mese' } }, /giorno del mese/],
    [{ ricorrenza: { tipo: 'anno', dal: '02-30', al: '03-01' } }, /ogni anno/], [{ ricorrenza: { tipo: 'anno', dal: '12-08' } }, /ogni anno/],
    [{ ricorrenza: { tipo: 'secolo' } }, /ricorrenza non è valida/], [{ ricorrenza: undefined }, /ricorrenza non è valida/],
    [{ seOfferte: undefined }, /quali offerte/], [{ seOfferte: { ...REGOLA_LIBERA, scontoMinimo: 101 } }, /sconto minimo/],
  ])('rifiuta %o', (campi, motivo) => {
    expect(visibilita(campi)).toMatch(motivo);
  });

  it('rifiuta ciò che non è un oggetto', () => {
    expect([null, undefined, [], 'tutti'].map(problemaVisibilita)).toEqual(Array(4).fill('indica chi vede il contenuto.'));
  });
});

describe('un blocco', () => {
  it.each<Blocco>([
    bloccoTesto('b-1'), bloccoImmagine('b-1'), bloccoImmagine('b-1', { collegamento: 'https://esempio.it/pagina?x=1' }), buono,
    bloccoOfferte('b-1', { quantita: QUANTITA_MASSIMA_OFFERTE, ordine: 'sconto' }),
    { ...semplice, id: 'b-1', tipo: 'punti-vendita' }, { ...semplice, id: 'b-1', tipo: 'sfogliabile' },
  ])('accetta $tipo', (blocco) => {
    expect(problemaBlocco(blocco)).toBeNull();
  });

  it.each<[unknown, RegExp]>([
    [null, /non è valido: eliminalo/], [{ ...bloccoTesto('1') }, /non è valido: eliminalo/], [{ ...bloccoTesto('b-A') }, /non è valido: eliminalo/],
    [{ ...bloccoTesto(`b-${'a'.repeat(65)}`) }, /non è valido: eliminalo/], [{ ...bloccoTesto('b-1'), tipo: 'toString' }, /non è valido: eliminalo/],
    [{ ...bloccoTesto('b-1'), titolo: 'a'.repeat(81) }, /titolo: al massimo 80/], [{ ...bloccoTesto('b-1'), titolo: null }, /titolo: scrivi un testo/],
    [{ ...bloccoTesto('b-1'), testo: ' ' }, /scrivi il testo/], [{ ...bloccoTesto('b-1'), testo: 'a'.repeat(2001) }, /al massimo 2000/],
    [{ ...bloccoTesto('b-1'), visibilita: undefined }, /chi vede il contenuto/],
    [{ ...bloccoOfferte('b-1'), ordine: 'caso' }, /ordine delle offerte/], [{ ...bloccoOfferte('b-1'), quantita: 0 }, /da 1 a 60/],
    [{ ...bloccoOfferte('b-1'), quantita: 61 }, /da 1 a 60/], [{ ...bloccoOfferte('b-1'), regola: null }, /quali offerte/],
    [bloccoOfferte('b-1', { regola: { ...REGOLA_LIBERA, reparto: '' } }), /reparto non è valido/],
    [bloccoOfferte('b-1', { regola: { ...REGOLA_LIBERA, reparto: 'a'.repeat(201) } }), /reparto non è valido/],
    [{ ...bloccoOfferte('b-1'), regola: { ...REGOLA_LIBERA, meccanica: 'sconto' } }, /meccanica non è valida/],
    [bloccoOfferte('b-1', { regola: { ...REGOLA_LIBERA, scontoMinimo: 0 } }), /sconto minimo/],
    [bloccoOfferte('b-1', { regola: { ...REGOLA_LIBERA, prezzoMassimo: 0 } }), /prezzo massimo/],
    [bloccoImmagine('b-1', { descrizione: ' ' }), /descrivi l'immagine/], [bloccoImmagine('b-1', { descrizione: 'a'.repeat(201) }), /al massimo 200/],
    [bloccoImmagine('b-1', { immagine: { id: ALTRO, guid: 'x' } }), /carica di nuovo/],
    [bloccoImmagine('b-1', { proporzione: 0 }), /carica di nuovo/], [bloccoImmagine('b-1', { proporzione: Number.NaN }), /carica di nuovo/],
    ...['http://esempio.it', ['javascript', 'alert(1)'].join(':'), 'esempio.it', `https://esempio.it/${'a'.repeat(500)}`, 7]
      .map((collegamento): [unknown, RegExp] => [{ ...bloccoImmagine('b-1'), collegamento }, /comincia con https/]),
    [{ ...buono, valore: '' }, /valore del buono/], [{ ...buono, valore: 'dieci euro di sconto' }, /al massimo 12/],
    [{ ...buono, testo: 'a'.repeat(401) }, /al massimo 400/], [{ ...buono, condizione: 'a'.repeat(161) }, /al massimo 160/],
  ])('rifiuta %o', (blocco, motivo) => {
    expect(problemaBlocco(blocco)).toMatch(motivo);
  });
});

describe('la regia', () => {
  it('accetta quella vuota e una completa', () => {
    expect(problema({})).toBeNull();
    expect(problema({
      titolo: { tipo: 'grafica', grafica: ALTRO }, fondo: '#A1B2C3', forma: 'coppia',
      capitoli: { [`g-${ALTRO}`]: CAPITOLO_SENZA_SCELTE, 'r-pane-e-dolci-1-pagine': { ...CAPITOLO_SENZA_SCELTE, nome: 'Dolci', forma: 'racconto', testo: 'Dal forno', offerte: ['0123456789abcdef', '0123456789abcdef-2'] } },
      blocchi: [bloccoTesto('b-1'), bloccoOfferte('b-2')], ordine: ['b-2', `g-${ALTRO}`, 'b-sfogliabile'],
      aree: { [AREA]: { titolo: { tipo: 'copertina' }, fondo: null, forma: null } },
    })).toBeNull();
  });

  it('le offerte rimesse in un capitolo possono mancare', () => {
    const { mostrate: _manca, ...senza } = CAPITOLO_SENZA_SCELTE;
    [senza, { ...senza, mostrate: ['0123456789abcdef'] }].forEach(scelta => expect(problema({ capitoli: { 'g-1': scelta } })).toBeNull());
  });

  it.each<[Record<string, unknown>, RegExp]>([
    [{ formato: 2 }, /regia non è valida/], [{ capitoli: null }, /regia non è valida/], [{ aree: [] }, /regia non è valida/],
    [{ blocchi: {} }, /regia non è valida/], [{ ordine: 'g-1' }, /regia non è valida/],
    [{ titolo: undefined }, /titolo scelto/], [{ titolo: { tipo: 'grafica', grafica: 'x' } }, /titolo scelto/], [{ titolo: { tipo: 'testo' } }, /titolo scelto/],
    [{ fondo: 'rosso' }, /colore del fondo/], [{ forma: 'tonda' }, /forma della pagina/],
    [{ ordine: [1] }, /ordine della pagina/], [{ ordine: ['a'.repeat(81)] }, /ordine della pagina/], [{ ordine: Array(CAPITOLI_MASSIMI + 2 * BLOCCHI_MASSIMI + 1).fill('g-1') }, /ordine della pagina/],
    [{ aree: { lazio: { titolo: null, fondo: null, forma: null } } }, /scelta per area/], [{ aree: { [AREA]: null } }, /scelta per area/],
    [{ aree: { [AREA]: { titolo: null, fondo: '#12', forma: null } } }, /colore del fondo/],
    [{ capitoli: { 'x-1': CAPITOLO_SENZA_SCELTE } }, /scelta su un capitolo/], [{ capitoli: { 'g-1': null } }, /scelta su un capitolo/],
    [{ capitoli: { 'g-1': { ...CAPITOLO_SENZA_SCELTE, nascosto: 'si' } } }, /scelta su un capitolo/],
    [{ capitoli: { 'g-1': { ...CAPITOLO_SENZA_SCELTE, senzaTestata: undefined } } }, /scelta su un capitolo/],
    ...[{ offerte: undefined }, ...[null, 'x', ['c-12345'], Array(OFFERTE_RICORDATE_MASSIME + 1).fill('0123456789abcdef')].flatMap(elenco => [{ offerte: elenco }, { mostrate: elenco }])]
      .map((campi): [Record<string, unknown>, RegExp] => [{ capitoli: { 'g-1': { ...CAPITOLO_SENZA_SCELTE, ...campi } } }, /scelta su un capitolo/]),
    [{ capitoli: { 'g-1': { ...CAPITOLO_SENZA_SCELTE, forma: 'griglia' } } }, /forma di un capitolo/],
    [{ capitoli: { 'g-1': { ...CAPITOLO_SENZA_SCELTE, nome: 'a'.repeat(81) } } }, /^Capitolo "a+": nome: al massimo 80/],
    [{ capitoli: { 'g-1': { ...CAPITOLO_SENZA_SCELTE, testo: 'a'.repeat(401) } } }, /^Capitolo: testo: al massimo 400/],
    [{ capitoli: { 'g-1': { ...CAPITOLO_SENZA_SCELTE, nome: 'Dolci', visibilita: { ...VISIBILE_A_TUTTI, dal: 'ieri' } } } }, /^Capitolo "Dolci": una data/],
    [{ capitoli: Object.fromEntries(Array.from({ length: CAPITOLI_MASSIMI + 1 }, (_, n) => [`r-pane-${n}`, CAPITOLO_SENZA_SCELTE])) }, /troppe scelte/],
    [{ blocchi: [bloccoTesto('b-1'), { ...bloccoTesto('b-2'), testo: '' }] }, /^Blocco "Avviso": scrivi il testo/],
    [{ blocchi: [{ ...bloccoTesto('b-1'), titolo: '', testo: '' }] }, /^Blocco 1: scrivi il testo/],
    [{ blocchi: [bloccoTesto('b-1'), bloccoOfferte('b-1')] }, /^Blocco "Scelte": c'è due volte/],
    [{ blocchi: Array.from({ length: BLOCCHI_MASSIMI + 1 }, (_, n) => bloccoTesto(`b-${n}`)) }, /Al massimo 30 blocchi/],
  ])('rifiuta %o', (regia, motivo) => {
    expect(problema(regia)).toMatch(motivo);
  });

  it('controlla i blocchi di tutte le promozioni', () => {
    const fisso = (blocco: unknown, posizione = 'fine') => ({ formato: 2, blocchi: [{ blocco, posizione }] });
    expect(problema({}, fisso(bloccoTesto('b-1')))).toBeNull();
    expect(problema({}, null)).toMatch(/tutte le promozioni non sono validi/);
    expect(problema({}, [])).toMatch(/tutte le promozioni non sono validi/);
    expect(problema({}, { formato: 1, blocchi: [] })).toMatch(/tutte le promozioni non sono validi/);
    expect(problema({}, fisso(bloccoTesto('b-1'), 'sopra'))).toMatch(/dove sta il blocco/);
    expect(problema({}, fisso({ ...bloccoTesto('b-1'), testo: '' }))).toMatch(/scrivi il testo/);
    // Lo stesso id nella promozione e fra i fissi: nell'ordine non si distinguerebbero
    expect(problema({ blocchi: [bloccoTesto('b-1')] }, fisso(bloccoTesto('b-1')))).toMatch(/due volte/);
  });

  it('un corpo che non è una regia non fa lanciare', () => {
    expect([null, undefined, 'x', [], {}].map(problemaContenutoRegia).every(testo => /regia non è valida/.test(testo ?? ''))).toBe(true);
  });
});

describe('versioni e anteprima', () => {
  it('chi salva dice che cosa ha letto', () => {
    expect(problemaVersioni({ versioni: { regia: 0, sito: 3 } })).toBeNull();
    for (const versioni of [undefined, { regia: 1 }, { regia: -1, sito: 0 }, { regia: 1.5, sito: 0 }, { regia: '1', sito: 0 }]) {
      expect(problemaVersioni({ versioni })).toMatch(/Manca la versione/);
    }
    expect(problemaRegiaDaSalvare({ ...contenuto(), versioni: { regia: 0, sito: 0 } })).toBeNull();
    expect(problemaRegiaDaSalvare(contenuto())).toMatch(/Manca la versione/);
    expect(problemaRegiaDaSalvare({ ...contenuto({ fondo: 'x' }), versioni: { regia: 0, sito: 0 } })).toMatch(/colore del fondo/);
  });

  it('chi pubblica o torna alla pubblicata dice se vale anche per i blocchi di tutte le promozioni', () => {
    const versioni = { regia: 1, sito: 0 };
    expect([true, false].map(fissi => problemaVersioniDaPubblicare({ versioni, fissi }))).toEqual([null, null]);
    for (const fissi of [undefined, null, 'no', 0]) {
      expect(problemaVersioniDaPubblicare({ versioni, fissi })).toMatch(/scelta sui blocchi/);
    }
    expect(problemaVersioniDaPubblicare({ fissi: true })).toMatch(/Manca la versione/);
  });

  it('l\'anteprima vuole un giorno e, se c\'è, un punto vendita valido', () => {
    const prova = (campi: Record<string, unknown>) => problemaAnteprimaRegia({ ...contenuto(), giorno: '2027-01-05', idPuntoVendita: null, ...campi });
    expect([prova({}), prova({ idPuntoVendita: NEGOZIO })]).toEqual([null, null]);
    expect(prova({ giorno: '2027-02-30' })).toMatch(/giorno non è valido/);
    expect(prova({ idPuntoVendita: 'via-roma' })).toMatch(/punto vendita non è valido/);
    expect(prova({ regia: null })).toMatch(/regia non è valida/);
  });
});

describe('una grafica indicata a mano', () => {
  const riquadro = (campi: Record<string, unknown> = {}) => ({ tipo: 'riquadro', riquadro: { x: 0.1, y: 0.1, w: 0.4, h: 0.2, ...campi } });

  it.each([
    { ruolo: 'titolo', testo: 'Taglio Netto', scelta: riquadro() }, { ruolo: 'servizio', testo: '', scelta: riquadro({ x: 0, y: 0, w: 1, h: 1 }) },
    { ruolo: 'titolo', testo: 'Bis', scelta: { tipo: 'elementi', elementi: [0, 12] } },
  ])('accetta %o', (corpo) => {
    expect(problemaGrafica(corpo)).toBeNull();
  });

  it.each<[unknown, RegExp]>([
    [null, /grafica non è valida/], [{ ruolo: 'testata', testo: 'x', scelta: riquadro() }, /grafica non è valida/],
    [{ ruolo: 'titolo', testo: ' ', scelta: riquadro() }, /che cosa dice il titolo/], [{ ruolo: 'titolo', testo: 'a'.repeat(81), scelta: riquadro() }, /al massimo 80/],
    [{ ruolo: 'servizio', scelta: riquadro() }, /scrivi un testo/],
    [{ ruolo: 'titolo', testo: 'x', scelta: null }, /Disegna un riquadro/], [{ ruolo: 'titolo', testo: 'x', scelta: riquadro({ x: -0.1 }) }, /Disegna un riquadro/],
    [{ ruolo: 'titolo', testo: 'x', scelta: riquadro({ w: 0 }) }, /Disegna un riquadro/], [{ ruolo: 'titolo', testo: 'x', scelta: riquadro({ x: 0.7 }) }, /Disegna un riquadro/],
    [{ ruolo: 'titolo', testo: 'x', scelta: { tipo: 'elementi', elementi: [] } }, /almeno un pezzo/],
    [{ ruolo: 'titolo', testo: 'x', scelta: { tipo: 'elementi', elementi: [1.5] } }, /almeno un pezzo/],
    [{ ruolo: 'titolo', testo: 'x', scelta: { tipo: 'elementi', elementi: Array(5001).fill(1) } }, /almeno un pezzo/],
  ])('rifiuta %o', (corpo, motivo) => {
    expect(problemaGrafica(corpo)).toMatch(motivo);
  });
});
