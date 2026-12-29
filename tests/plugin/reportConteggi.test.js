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
