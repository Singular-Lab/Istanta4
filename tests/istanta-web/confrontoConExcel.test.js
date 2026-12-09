/*
 * TASK-e3add491: nella pagina Confronti un Excel caricato solo per il confronto.
 *
 * L'operatore sceglie il file, l'addestramento e l'etichetta: CONFRONTA manda il file a
 * Confronti/ConfrontaConExcel, che lo legge come un'importazione di quella etichetta senza salvare
 * niente. Senza file il confronto resta quello di prima (ConfrontaListe2). Qui si provano le scelte,
 * la richiesta che parte e il motivo mostrato quando il confronto non riesce.
 *
 * confronti.js non esporta niente: la classe si carica dal sorgente, con una pagina e un Call finti.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

function sorgente(percorso) {
    return fs.readFileSync(path.join(__dirname, '..', '..', percorso), 'utf8').replace(/^﻿/, '');
}

const Confronti = new Function(sorgente('Istanta/wwwroot/js/confronti.js') + '\nreturn Confronti;')();

function fileFinto(nome) {
    const blob = new Blob(['contenuto'], { type: 'application/octet-stream' });
    blob.name = nome;
    return blob;
}

/// Una pagina quel tanto che serve a confrontaAction: i valori delle tendine, il file scelto, cosa si
/// mostra e le chiamate al server.
function conPagina(valori, file, prova) {
    const pagina = { valori: Object.assign({}, valori), testi: {}, stili: {}, chiamate: [] };
    const elemento = (id) => ({
        val(v) { if (v === undefined) { return pagina.valori[id]; } pagina.valori[id] = v; return this; },
        text(t) { if (t === undefined) { return pagina.testi[id] || ''; } pagina.testi[id] = t; return this; },
        css(nome, v) { pagina.stili[id + '.' + nome] = v; return this; },
        closest() { return elemento(id + '<'); },
        empty() { return this; },
        html() { return this; },
        prop() { return this; },
        attr() { return this; }
    });
    const salvati = { $: global.$, Call: global.Call, document: global.document, showLoading: global.showLoading, hideLoading: global.hideLoading };
    global.$ = (selettore) => elemento(String(selettore).replace('#', ''));
    global.document = {
        getElementById: (id) => {
            if (id === 'FileExcelConfronto') { return { files: file != null ? [file] : [] }; }
            if (id === 'rowErrors') { return { scrollIntoView: () => { pagina.scorsa = true; } }; }
            return null;
        }
    };
    global.showLoading = () => { };
    global.hideLoading = () => { };
    global.Call = {
        do: (controller, indirizzo, metodo, dati, mittente, callback) => pagina.chiamate.push({ controller, indirizzo, metodo, dati, callback }),
        doWithUpload: (controller, indirizzo, metodo, dati, mittente, callback) => pagina.chiamate.push({ controller, indirizzo, metodo, dati, callback })
    };
    const erroreConsole = console.error;
    const logConsole = console.log;
    console.error = () => { };
    console.log = () => { };
    try {
        const confronti = Object.create(Confronti.prototype);
        prova(confronti, pagina);
    }
    finally {
        console.error = erroreConsole;
        console.log = logConsole;
        Object.entries(salvati).forEach(([nome, valore]) => {
            if (valore === undefined) { delete global[nome]; } else { global[nome] = valore; }
        });
    }
}

const PAGINA = {
    TendinaPromoMaster: '12', TendinaFiltroCombMaster: '0', TendinaVersionePromoMaster: '1',
    TendinaPromoSlave: '12', TendinaFiltroCombSlave: '0', TendinaVersionePromoSlave: '1',
    TendinaImportazionePromoSlave: '0', TendinaAddestramentoExcel: '7', TendinaEtichettaExcel: 'main'
};

/* ---- le scelte dell'Excel ---- */

test('senza file non c\'e\' nessun Excel da confrontare', () => {
    assert.deepStrictEqual(Confronti.sceltaExcelDiConfronto(null, '7', 'main'), { file: null });
});

test('un file .xlsx con addestramento ed etichetta e\' pronto, anche .XLS in maiuscolo', () => {
    const file = fileFinto('A2625_SC.xlsx');
    assert.deepStrictEqual(Confronti.sceltaExcelDiConfronto(file, '7', ' main '), { file, idAddestramento: 7, idLabel: 'main' });
    assert.strictEqual(Confronti.sceltaExcelDiConfronto(fileFinto('VECCHIA.XLS'), '7', 'soci').idLabel, 'soci');
});

test('un formato diverso, o senza addestramento o etichetta, si rifiuta con il motivo', () => {
    assert.match(Confronti.sceltaExcelDiConfronto(fileFinto('lista.csv'), '7', 'main').errore, /\.xls o \.xlsx/);
    assert.match(Confronti.sceltaExcelDiConfronto(fileFinto('lista.xlsx'), '0', 'main').errore, /addestramento/);
    assert.match(Confronti.sceltaExcelDiConfronto(fileFinto('lista.xlsx'), undefined, 'main').errore, /addestramento/);
    assert.match(Confronti.sceltaExcelDiConfronto(fileFinto('lista.xlsx'), '7', '').errore, /etichetta/);
});

/* ---- la richiesta che parte ---- */

test('con il file CONFRONTA manda file, addestramento ed etichetta a ConfrontaConExcel, senza importazione', () => {
    conPagina(PAGINA, fileFinto('A2625_SC.xlsx'), (confronti, pagina) => {
        confronti.confrontaAction();

        assert.strictEqual(pagina.chiamate.length, 1);
        const chiamata = pagina.chiamate[0];
        assert.deepStrictEqual([chiamata.controller, chiamata.indirizzo, chiamata.metodo], ['Confronti', 'ConfrontaConExcel', 'POST']);
        assert.strictEqual(chiamata.dati.get('idAddestramento'), '7');
        assert.strictEqual(chiamata.dati.get('idLabel'), 'main');
        assert.strictEqual(chiamata.dati.get('idImportazioneSlave'), '0');
        assert.strictEqual(chiamata.dati.get('IdPromoMaster'), '12');
        assert.ok(chiamata.dati.get('file') != null, 'il file parte con la richiesta');
    });
});

test('senza file il confronto resta quello di prima', () => {
    conPagina(PAGINA, null, (confronti, pagina) => {
        confronti.confrontaAction();

        assert.strictEqual(pagina.chiamate.length, 1);
        assert.deepStrictEqual([pagina.chiamate[0].indirizzo, pagina.chiamate[0].metodo], ['ConfrontaListe2', 'PUT']);
        assert.strictEqual(pagina.chiamate[0].dati.idImportazioneSlave, 0);
    });
});

test('con il file ma senza etichetta non parte niente e si dice perche\'', () => {
    conPagina(Object.assign({}, PAGINA, { TendinaEtichettaExcel: '' }), fileFinto('A2625_SC.xlsx'), (confronti, pagina) => {
        confronti.confrontaAction();

        assert.strictEqual(pagina.chiamate.length, 0);
        assert.match(pagina.testi.pError, /etichetta/);
        assert.strictEqual(pagina.stili['rowErrors.display'], 'block');
    });
});

/* ---- il confronto non riuscito ---- */

test('un errore di Istanta si mostra con la sua prima riga, senza tabella', () => {
    conPagina(PAGINA, fileFinto('A2625_SC.xlsx'), (confronti, pagina) => {
        confronti.confrontaAction();
        pagina.chiamate[0].callback({ error: 'System.Exception: LIB ERROR#colonna mancante#\n   at Istanta.Controllers...' });

        assert.strictEqual(pagina.testi.pError, 'System.Exception: LIB ERROR#colonna mancante#');
        assert.strictEqual(pagina.stili['resultContainer.display'], 'none');
        //Il banner: titolo del confronto non riuscito, e la pagina scorre fin li'.
        assert.strictEqual(pagina.stili['titoloErrore.display'], 'block');
        assert.strictEqual(pagina.stili['rowErrors.display'], 'block');
        assert.strictEqual(pagina.scorsa, true);
    });
});

test('una scelta mancante si mostra nel banner senza il titolo del confronto non riuscito', () => {
    conPagina(Object.assign({}, PAGINA, { TendinaEtichettaExcel: '' }), fileFinto('A2625_SC.xlsx'), (confronti, pagina) => {
        confronti.confrontaAction();

        assert.strictEqual(pagina.stili['titoloErrore.display'], 'none');
        assert.strictEqual(pagina.stili['rowErrors.display'], 'block');
    });
});

test('la chiusura del banner lo nasconde, e un nuovo CONFRONTA riparte pulito', () => {
    conPagina(PAGINA, fileFinto('A2625_SC.xlsx'), (confronti, pagina) => {
        confronti.mostraErroreConfronto('Could not find a part of the path');
        confronti.nascondiErroreConfronto();
        assert.strictEqual(pagina.stili['rowErrors.display'], 'none');
        assert.strictEqual(pagina.testi.pError, '');

        confronti.mostraErroreConfronto('Could not find a part of the path');
        confronti.confrontaAction();
        assert.strictEqual(pagina.stili['rowErrors.display'], 'none');
        assert.strictEqual(pagina.stili['titoloErrore.display'], 'none');
    });
});

test('una risposta senza motivo, come un errore HTTP del caricamento, dice che il confronto non e\' riuscito', () => {
    assert.strictEqual(Confronti.testoErroreConfronto({ info: {}, error: 'uknown' }), 'Confronto non riuscito');
    assert.strictEqual(Confronti.testoErroreConfronto(null), 'Confronto non riuscito');
    assert.strictEqual(Confronti.testoErroreConfronto({ error: 'Addestramento non trovato' }), 'Addestramento non trovato');
});

/* ---- la pagina ---- */

test('la pagina ha il file, solo Excel, e le due tendine, nascoste finche\' non si sceglie il file', () => {
    const pagina = sorgente('Istanta/Views/Confronti/Index.cshtml');
    assert.match(pagina, /<input type="file" id="FileExcelConfronto" class="form-control" accept="\.xls,\.xlsx" \/>/);
    assert.match(pagina, /<div class="row" id="rowScelteExcel" style="display:none;">/);
    assert.match(pagina, /id="TendinaAddestramentoExcel"/);
    assert.match(pagina, /id="TendinaEtichettaExcel"/);
    assert.match(pagina, /\$\("#FileExcelConfronto"\)\.on\("change", function\(\)\{\s*confInstance\.onChangeFileExcelConfronto\(this\);\s*\}\);/);
});

test('gli avvisi stanno in un banner rosso con titolo, icona e chiusura', () => {
    const pagina = sorgente('Istanta/Views/Confronti/Index.cshtml');
    const banner = pagina.slice(pagina.indexOf('id="rowErrors"'), pagina.indexOf('id="resultContainer"'));
    assert.match(banner, /class="alert alert-danger[^"]*" role="alert"/);
    assert.match(banner, /<strong id="titoloErrore"[^>]*style="display:none;">Confronto non riuscito<\/strong>/);
    assert.doesNotMatch(banner, /id="titoloErrore" class="[^"]*d-block/, 'd-block (!important) terrebbe il titolo sempre visibile');
    assert.match(banner, /fa-exclamation-triangle/);
    assert.match(banner, /<p id="pError"/);
    assert.match(banner, /id="btnChiudiErrore" class="btn-close/);
    assert.match(pagina, /\$\("#btnChiudiErrore"\)\.on\("click", function\(\)\{\s*confInstance\.nascondiErroreConfronto\(\);\s*\}\);/);
});
