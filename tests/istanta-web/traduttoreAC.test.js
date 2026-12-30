/*
 * TASK-65cf0dd0: la pagina Aree/Canali mostra, sotto la tabella delle combinazioni, il traduttore
 * aree/canali (SourceTraduttoreAC.json) in Visual e Source; se il file manca, un avviso e il pulsante
 * che lo crea. Il salvataggio passa da ACPV/salvaTraduttoreAC con l'editor di sempre, che senza
 * opzioni resta com'era nelle altre pagine.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function leggi(percorso) {
    return fs.readFileSync(path.join(__dirname, '..', '..', percorso), 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '');
}

const Sezione = require('../../Istanta/wwwroot/js/traduttoreAC.js');

const righeEdro = [
    { AreaInput: 'Toscana', CanaleInput: 'Iper', AreaOutput: 'TO', CanaleOutput: 'SC', GruppoSiti: '9999' },
    { AreaInput: 'Lazio', CanaleInput: 'Conad', AreaOutput: 'LA', CanaleOutput: 'CN', GruppoSiti: '1334' }
];

/* ---- vista Visual ---- */

test('il Visual ha una colonna per ogni campo, nell\'ordine in cui compare', () => {
    assert.deepStrictEqual(Sezione.colonne([{ a: 1, b: 2 }, { c: 3, a: 4 }]), ['a', 'b', 'c']);
});

test('il Visual mostra le righe del traduttore di Edro21 con il loro numero', () => {
    const html = Sezione.htmlVisual(righeEdro);
    ['AreaInput', 'CanaleInput', 'AreaOutput', 'CanaleOutput', 'GruppoSiti'].forEach(c => assert.ok(html.includes('<th>' + c + '</th>'), c));
    assert.ok(html.includes('<td>Toscana</td>'));
    assert.ok(html.includes('<td>CN</td>'));
    assert.ok(html.includes('2 righe'));
});

test('il Visual scrive i valori senza interpretarli come HTML', () => {
    const html = Sezione.htmlVisual([{ AreaInput: '<b>x</b>' }]);
    assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
    assert.ok(!html.includes('<b>x</b>'));
});

test('un traduttore vuoto dice che non ha righe e rimanda al Source', () => {
    const html = Sezione.htmlVisual([]);
    assert.ok(html.includes('non ha ancora righe'));
    assert.ok(html.includes('Source'));
});

test('un traduttore che non e\' un elenco lo dice', () => {
    assert.ok(Sezione.htmlVisual({ source: [] }).includes('non è un elenco'));
});

/* ---- file mancante ---- */

test('senza file c\'e\' l\'avviso con il pulsante per crearlo', () => {
    const html = Sezione.htmlMancante();
    assert.ok(html.includes('non è presente'));
    assert.ok(html.includes('SourceTraduttoreAC.json'));
    assert.ok(html.includes('data-traduttore="crea"'));
});

test('il pulsante crea il file con ACPV/creaTraduttoreAC e poi rimonta la sezione', () => {
    const chiamate = [];
    global.Call = { doWithLargePayload(controller, indirizzo, metodo, parametri, mittente, cb) { chiamate.push({ controller, indirizzo, metodo }); cb({ esito: true }, mittente); } };
    try {
        const s = new Sezione('x');
        let rimontata = false;
        s.monta = () => { rimontata = true; };
        s.crea();
        assert.deepStrictEqual(chiamate, [{ controller: 'ACPV', indirizzo: 'creaTraduttoreAC', metodo: 'PUT' }]);
        assert.ok(rimontata);
    } finally {
        delete global.Call;
    }
});

/* ---- salvataggio ---- */

test('l\'esito del salvataggio si mostra, anche quando il server rifiuta', () => {
    assert.ok(Sezione.htmlEsito({ esito: true }).includes('salvato'));
    const rifiuto = Sezione.htmlEsito({ esito: false, error: 'Il traduttore deve essere un elenco JSON' });
    assert.ok(rifiuto.includes('Non salvato'));
    assert.ok(rifiuto.includes('elenco JSON'));
    assert.ok(Sezione.htmlEsito({ info: {}, error: 'unknown' }).includes('non ha risposto'));
});

function editorFinto(opzioni, risposta) {
    const chiamate = [];
    const contesto = {
        console: { log() {}, error() {}, warn() {} },
        require: { config() {} },
        showLoading() {}, hideLoading() {},
        monaco: { editor: { getModelMarkers: () => [] } },
        Call: { doWithLargePayload(controller, indirizzo, metodo, parametri, mittente, cb) { chiamate.push({ controller, indirizzo, parametri }); cb(risposta, mittente); } }
    };
    vm.createContext(contesto);
    vm.runInContext(leggi('Istanta/wwwroot/js/sourceEditor.js') + '\nthis.ExternalSourceEditor = ExternalSourceEditor;', contesto);
    const editor = new contesto.ExternalSourceEditor(opzioni);
    editor.sourceUri = 'SourceTraduttoreAC';
    editor.editorInstance = { getModel: () => ({ uri: 'x' }), getValue: () => '[\n {"AreaInput":"Toscana"}\n]' };
    return { editor, chiamate };
}

test('l\'editor del traduttore salva con ACPV/salvaTraduttoreAC il JSON minificato', () => {
    const { editor, chiamate } = editorFinto({ editorId: 'editorTraduttoreAC', azioneSalva: 'salvaTraduttoreAC' }, { esito: true });
    let esito = null;
    editor.save('ACPV', r => { esito = r; });
    assert.strictEqual(chiamate.length, 1);
    assert.strictEqual(chiamate[0].controller, 'ACPV');
    assert.strictEqual(chiamate[0].indirizzo, 'salvaTraduttoreAC');
    assert.strictEqual(chiamate[0].parametri.jsoncode, '[{"AreaInput":"Toscana"}]');
    assert.deepStrictEqual(esito, { esito: true });
});

test('senza opzioni l\'editor resta quello di prima: #editor e salvaSourceJsonCode', () => {
    const { editor, chiamate } = editorFinto(undefined, { esito: true });
    assert.strictEqual(editor.opzioni.editorId, 'editor');
    assert.strictEqual(editor.opzioni.contenitoreAvvisi, 'contentSource');
    editor.save('ACPV');
    assert.strictEqual(chiamate[0].indirizzo, 'salvaSourceJsonCode');
});

/* ---- la pagina ---- */

test('la vista ACPV ha il posto per il traduttore subito sotto la tabella delle combinazioni', () => {
    const js = leggi('Istanta/wwwroot/js/visualSource.js');
    assert.ok(/h \+= this\.matrice\(aree, canali, comb\);\n\s*h \+= '<div id="visualACPVDopoCombinazioni"><\/div>';/.test(js));
});

test('la pagina Aree/Canali carica la sezione e la monta a vista disegnata', () => {
    const pagina = leggi('Istanta/Views/Aree/Index.cshtml');
    assert.ok(pagina.includes('src="~/js/traduttoreAC.js?v=1"'));
    assert.ok(pagina.includes('src="~/js/visualSource.js?v=2"'));
    assert.ok(pagina.includes('src="~/js/sourceEditor.js?v=2"'));
    assert.ok(/mostra\("ACPV", function \(\) \{[\s\S]*new SezioneTraduttoreAC\(dove\)\.monta\(\);/.test(pagina));
    assert.ok(pagina.includes('id="traduttoreACInFondo"'));
});
