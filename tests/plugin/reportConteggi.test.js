/*
 * I20-981 (Lotto 3): i conteggi sulle linguette del report.
 *
 * Il rischio vero non e' sbagliare a contare, e' contare la lista sbagliata: in vista
 * whitelist i pannelli mostrano altre liste, e il numero deve seguire quello che si vede.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');

const conteggi = require('../../plugin/reportIntegrita/conteggi');

test('si contano gli elementi delle liste mostrate', () => {
    const c = conteggi.conteggiVisibili([1, 2, 3], [4], [5, 6]);

    assert.deepStrictEqual(c, { cambiati: 3, eliminati: 1, nuovi: 2, risolti: 0 });
});

test('IST-640: anche le righe dei Risolti si contano', () => {
    const c = conteggi.conteggiVisibili([1], [], [], [7, 8, 9]);

    assert.strictEqual(c.risolti, 3);
    assert.strictEqual(conteggi.etichettaLinguetta('Risolti', c.risolti), 'Risolti (3)');
});

test('liste mancanti valgono zero, non rompono la testata', () => {
    assert.deepStrictEqual(conteggi.conteggiVisibili(null, undefined, []), { cambiati: 0, eliminati: 0, nuovi: 0, risolti: 0 });
    assert.strictEqual(conteggi.conteggio(null), 0);
    assert.strictEqual(conteggi.conteggio('non una lista'), 0);
});

test('l\'etichetta porta il numero fra parentesi', () => {
    assert.strictEqual(conteggi.etichettaLinguetta('Cambiati', 12), 'Cambiati (12)');
    //Lo zero si scrive: sapere che non c'e' niente vale quanto sapere quanto c'e'.
    assert.strictEqual(conteggi.etichettaLinguetta('Eliminati', 0), 'Eliminati (0)');
});

test('senza numero resta il nome soltanto', () => {
    assert.strictEqual(conteggi.etichettaLinguetta('Nuovi', null), 'Nuovi');
    assert.strictEqual(conteggi.etichettaLinguetta('Nuovi', undefined), 'Nuovi');
    assert.strictEqual(conteggi.etichettaLinguetta('Nuovi', 'molti'), 'Nuovi');
    assert.strictEqual(conteggi.etichettaLinguetta(null, 3), ' (3)');
});

//IST-666: i Risolti subito dopo i Nuovi, i Confronti per ultimi.
test('le linguette sono Cambiati, Eliminati, Nuovi, Risolti e per ultimi i Confronti', () => {
    assert.deepStrictEqual(conteggi.ordineLinguette(false), ['Cambiati', 'Eliminati', 'Nuovi', 'Risolti', 'Confronti']);
});

test('la linguetta Correggo, quando c\'e\', sta prima dei Confronti', () => {
    assert.deepStrictEqual(conteggi.ordineLinguette(true), ['Cambiati', 'Eliminati', 'Nuovi', 'Risolti', 'Correggo', 'Confronti']);
});

test('Cambiati ed Eliminati restano ai primi due posti, che il report ricorda per posizione', () => {
    [false, true].forEach(conCorreggo => {
        const ordine = conteggi.ordineLinguette(conCorreggo);
        assert.strictEqual(ordine[0], 'Cambiati');
        assert.strictEqual(ordine[1], 'Eliminati');
    });
});

test('ogni chiamata da\' un elenco nuovo', () => {
    const primo = conteggi.ordineLinguette(false);
    primo.push('altro');
    assert.deepStrictEqual(conteggi.ordineLinguette(false), ['Cambiati', 'Eliminati', 'Nuovi', 'Risolti', 'Confronti']);
});

/* ---- IST-680: le pagine che i pannelli sfogliano ---- */

const gruppi = (...coppie) => coppie.map(([page, quante]) => ({ page, items: Array.from({ length: quante }, (_, i) => i) }));

test('IST-680: si sfogliano solo le pagine con righe, nell\'ordine del documento', () => {
    const pagine = conteggi.pagineDelPannello(gruppi(['12', 2], ['3', 1], ['7', 0], ['10', 4]), []);
    assert.deepStrictEqual(pagine, [{ pagina: '3', righe: 1 }, { pagina: '10', righe: 4 }, { pagina: '12', righe: 2 }]);
});

test('IST-680: una pagina vista e poi svuotata resta, con zero righe', () => {
    const pagine = conteggi.pagineDelPannello(gruppi(['12', 2]), ['7', '12']);
    assert.deepStrictEqual(pagine, [{ pagina: '7', righe: 0 }, { pagina: '12', righe: 2 }]);
});

test('IST-680: la pagina che il record non dice va in fondo', () => {
    const pagine = conteggi.pagineDelPannello(gruppi(['?', 1], ['2', 1], ['A1', 1]), []);
    assert.deepStrictEqual(pagine.map(v => v.pagina), ['2', '?', 'A1']);
    assert.ok(conteggi.confrontaPagine('2', '10') < 0, 'per valore, non per testo');
});

test('IST-680: si mostra la pagina chiesta, altrimenti la prima con righe', () => {
    const pagine = conteggi.pagineDelPannello(gruppi(['5', 1], ['9', 2]), ['3']);
    assert.strictEqual(conteggi.paginaDaMostrare(pagine, '9'), '9');
    assert.strictEqual(conteggi.paginaDaMostrare(pagine, '3'), '3', 'anche se svuotata');
    assert.strictEqual(conteggi.paginaDaMostrare(pagine, '4'), '5');
    assert.strictEqual(conteggi.paginaDaMostrare(pagine, null), '5');
    assert.strictEqual(conteggi.paginaDaMostrare([{ pagina: '3', righe: 0 }], null), '3');
    assert.strictEqual(conteggi.paginaDaMostrare([], '3'), null);
});

test('IST-680: precedente e successiva, spente agli estremi', () => {
    const pagine = conteggi.pagineDelPannello(gruppi(['3', 1], ['7', 1], ['12', 1]), []);
    assert.deepStrictEqual(conteggi.posizioneFraLePagine(pagine, '3'), { posizione: 1, totale: 3, precedente: null, successiva: '7' });
    assert.deepStrictEqual(conteggi.posizioneFraLePagine(pagine, '7'), { posizione: 2, totale: 3, precedente: '3', successiva: '12' });
    assert.deepStrictEqual(conteggi.posizioneFraLePagine(pagine, '12'), { posizione: 3, totale: 3, precedente: '7', successiva: null });
    assert.deepStrictEqual(conteggi.posizioneFraLePagine(pagine, '99'), { posizione: 0, totale: 3, precedente: null, successiva: null });
});

test('IST-680: la voce della tendina dice quanti box restano', () => {
    assert.strictEqual(conteggi.testoVocePagina({ pagina: '12', righe: 3 }), 'Pagina 12 \u00b7 3 box');
    assert.strictEqual(conteggi.testoVocePagina({ pagina: '4', righe: 1 }), 'Pagina 4 \u00b7 1 box');
    assert.strictEqual(conteggi.testoVocePagina({ pagina: '7', righe: 0 }), 'Pagina 7 \u00b7 nessun box rimasto');
});

test('IST-680: il sottotitolo della pagina parla del pannello', () => {
    assert.strictEqual(conteggi.testoSottotitoloPagina('cambiato', 10), '10 box da sistemare');
    assert.strictEqual(conteggi.testoSottotitoloPagina('uscito', 1), '1 box eliminato');
    assert.strictEqual(conteggi.testoSottotitoloPagina('uscito', 3), '3 box eliminati');
    assert.strictEqual(conteggi.testoSottotitoloPagina('risolto', 2), '2 box risolti');
    assert.strictEqual(conteggi.testoSottotitoloPagina('cambiato', 0), 'nessun box rimasto');
});
