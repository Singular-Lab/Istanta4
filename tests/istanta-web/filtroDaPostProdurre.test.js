/*
 * TASK-f7eb1dd8: il filtro per stato del report della scansione e del registro delle sincronizzazioni.
 * "Ancora da post produrre" mostra solo le foto che la scansione ha segnalato da post produrre (dpp):
 * prima il registro prendeva tutti gli stati 6, 7 e 11, e un jpg invariato con il suo psd in archivio
 * ("Esistente non selezionato", stato 11) restava nel filtro e finiva nello zip.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');

const SyncFoto = require('../../Istanta/wwwroot/js/syncfoto.js');

const passa = (stato, dpp, filtro) => SyncFoto.passaFiltroStato(stato, dpp, filtro);

test('il caso di produzione: 4 da post produrre e 2 esistenti non selezionate, ne restano 4', () => {
    const foto = [
        { stato: '6', dpp: 'true' }, { stato: '7', dpp: 'true' },
        { stato: '6', dpp: 'true' }, { stato: '7', dpp: 'true' },
        { stato: '11', dpp: 'false' }, { stato: '11', dpp: 'false' }
    ];

    assert.strictEqual(foto.filter((f) => passa(f.stato, f.dpp, '5')).length, 4);
});

test('da post produrre guarda solo il dpp, qualunque sia lo stato', () => {
    // grezzo nuovo o cambiato senza post produzione
    assert.ok(passa('6', 'true', '5'));
    assert.ok(passa('7', 'true', 5));
    // grezzo senza post produzione in archivio, anche se gia' esistente: resta da post produrre
    assert.ok(passa('11', 'true', '5'));
    assert.ok(passa('8', 'True', '5'));
    // post prodotta, o jpg invariato con il suo psd
    assert.ok(!passa('6', 'false', '5'));
    assert.ok(!passa('11', 'false', '5'));
    assert.ok(!passa('5', undefined, '5'));
});

test('i filtri 1-4 prendono solo gli stati della loro lista, non il numero del filtro', () => {
    assert.ok(passa('6', 'false', '1'));
    assert.ok(!passa('1', 'false', '1'), 'una foto sincronizzata (stato 1) non e\' una foto nuova');
    assert.ok(passa('7', 'false', '2'));
    assert.ok(passa('11', 'false', '2'));
    assert.ok(passa('8', 'false', '3'));
    assert.ok(passa('9', 'false', '4'));
    assert.ok(passa('10', 'false', '4'));
    assert.ok(!passa('6', 'true', '3'));
});

test('tutti mostra ogni foto', () => {
    assert.ok(passa('1', undefined, '0'));
    assert.ok(passa('11', 'false', 0));
    assert.ok(passa('9', 'false', null));
});

/* ---- il registro e il report usano la stessa regola ---- */

function riga(nome, stato, dpp) {
    const visto = { display: null };
    return {
        visto,
        attr: (k) => (k === 'stato' ? stato : k === 'dpp' ? dpp : undefined),
        find: () => ({ text: () => nome }),
        css(prop, valore) { if (valore !== undefined) { visto.display = valore; } return visto.display; },
        closest() { return this; }
    };
}

function conJQuery(prova) {
    const prima = global.$;
    global.$ = (x) => x;
    try { prova(); } finally { global.$ = prima; }
}

test('nel registro il filtro da post produrre nasconde le esistenti non selezionate', () => {
    const righe = [riga('a.jpg', '6', 'true'), riga('b.jpg', '7', 'true'), riga('c.jpg', '11', 'false'), riga('d.jpg', '11', 'false')];
    let contatore = null;
    const corpo = {
        find(sel) {
            if (sel === '.fileNameFilterText') { return { val: () => '' }; }
            if (sel === '.statoFilterCmb') { return { val: () => '5' }; }
            if (sel === '.containerRecords') { return { find: () => ({ each(fn) { righe.forEach((r) => fn.call(r)); } }) }; }
            return { text: (t) => { contatore = t; } };
        }
    };

    conJQuery(() => SyncFoto.prototype.ricercaRecordFileLocale.call({}, { closest: () => corpo }));

    assert.deepStrictEqual(righe.map((r) => r.visto.display), ['flex', 'flex', 'none', 'none']);
    assert.strictEqual(contatore, 'Trovati: 2');
});
