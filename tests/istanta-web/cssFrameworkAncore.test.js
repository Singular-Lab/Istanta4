/*
 * TASK-c228b38b: nella pagina del CssFramework le ancore statiche hanno l'elenco "Solo gli elementi"
 * e una distanza che resta testo; le condizioni di ogni ancora e di ogni livello si possono
 * modificare; con un campo di condizioni non valido non si salva.
 *
 * La distanza delle ancore statiche passava dal campo numerico, che con parseFloat faceva di
 * "2.996%" il numero 2.996: millimetri invece di percentuale. Le condizioni di ancore e livelli non
 * erano nella pagina, e un JSON non valido restava fuori dal modello senza fermare il salvataggio.
 *
 * La classe della pagina si carica com'e' (il costruttore, che tocca il DOM, non serve).
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const sorgente = fs.readFileSync(path.join(__dirname, '..', '..', 'Istanta', 'wwwroot', 'js', 'cssFramework.js'), 'utf8');
const CssFramework = new Function(sorgente + '; return CssFramework;')();

const CONDIZIONI = [{ setCondizioni: [{ elementiDaTrovare: ['descrizione'] }] }];

function allineamento() {
    return {
        nomeGruppo: 'Campi_DX', gruppoEtichette: ['rect_prezzi', 'descrizione'], letturaLivelli: 2, ordine: 999999,
        ordinamentoLivelli: [{ livello: 1, elementi: ['rect_prezzi'], internalAnchor: 1, spacing: 0, listSetCondizioni: CONDIZIONI }],
        followAnchor: [{ nomiGruppiSeguiti: ['base*'], xAnchor: { distance: 1.5, allineaAlLato: 0, allineaLato: 1 }, yAnchor: null, priority: 0, listSetCondizioni: CONDIZIONI, useTextBounds: false }],
        staticAnchor: [
            { xAnchor: null, yAnchor: { distance: '2.801%', applyToSingleLevels: false, allineaAlLato: 1, allineaLato: 1 }, listSetCondizioni: null },
            { elementi: ['LBL_Titolari', 'descrizione'], xAnchor: { distance: '0', applyToSingleLevels: true, allineaAlLato: 1, allineaLato: 1 }, yAnchor: null, listSetCondizioni: CONDIZIONI }
        ],
        finalFit: []
    };
}

function html() {
    const pagina = Object.create(CssFramework.prototype);
    return pagina.sezioneAllineamenti([allineamento()], 'a');
}

function campo(h, percorso) {
    const inizio = h.indexOf('data-percorso="' + percorso + '"');
    assert.ok(inizio > 0, 'manca il campo ' + percorso);
    const apertura = h.lastIndexOf('<', inizio);
    return h.substring(apertura, h.indexOf('>', inizio) + 1);
}

test("un'ancora statica mostra e modifica l'elenco degli elementi", () => {
    const h = html();
    assert.ok(h.includes('Solo gli elementi'));
    assert.match(campo(h, 'a.0.staticAnchor.1.elementi'), /data-tipo="lista"/);
    assert.match(campo(h, 'a.0.staticAnchor.1.elementi'), /value="LBL_Titolari, descrizione"/);
    assert.match(campo(h, 'a.0.staticAnchor.0.elementi'), /value=""/);
});

test("la distanza di un'ancora statica e' testo e tiene la percentuale; quella di follow resta in mm", () => {
    const h = html();
    const statica = campo(h, 'a.0.staticAnchor.0.yAnchor.distance');
    assert.match(statica, /data-tipo="distanza"/);
    assert.match(statica, /value="2\.801%"/);
    assert.ok(h.includes('Distanza (mm o %)'));

    const follow = campo(h, 'a.0.followAnchor.0.xAnchor.distance');
    assert.match(follow, /data-tipo="numero"/);
    assert.match(follow, /value="1\.5"/);
});

//Il gestore dei campi della pagina, con un jQuery finto: il contenitore registra i gestori, un campo e'
//un oggetto con attr/val/is.
function scriviCampo(tipo, valore) {
    const gestori = {};
    const scritti = [];
    const contenitore = { off() { }, on(eventi, selettore, gestore) { if (!gestori[selettore]) gestori[selettore] = gestore; } };
    const prima = global.$;
    global.$ = (x) => x === '#contenitore' ? contenitore : x;
    global.$.trim = (s) => String(s).trim();
    try {
        const pagina = Object.create(CssFramework.prototype);
        pagina.container = '#contenitore';
        pagina.scrivi = (percorso, v) => scritti.push([percorso, v]);
        pagina.aggancia();
        const campo = { attr: (k) => ({ 'data-percorso': 'a.0.staticAnchor.0.xAnchor.distance', 'data-tipo': tipo })[k], val: () => valore, is: () => false };
        gestori['.cssfw-campo'].call(campo);
        return scritti;
    }
    finally {
        global.$ = prima;
    }
}

test("la distanza di un'ancora statica si salva come scritta, e vuota vale \"0\"", () => {
    assert.deepStrictEqual(scriviCampo('distanza', '2.996%'), [['a.0.staticAnchor.0.xAnchor.distance', '2.996%']]);
    assert.deepStrictEqual(scriviCampo('distanza', ' 2 '), [['a.0.staticAnchor.0.xAnchor.distance', '2']]);
    assert.deepStrictEqual(scriviCampo('distanza', ''), [['a.0.staticAnchor.0.xAnchor.distance', '0']]);
    //il campo numerico, che le statiche usavano, toglieva la percentuale
    assert.deepStrictEqual(scriviCampo('numero', '2.996%'), [['a.0.staticAnchor.0.xAnchor.distance', 2.996]]);
});

test("le condizioni di ogni ancora e di ogni livello si possono modificare", () => {
    const h = html();
    for (const percorso of ['a.0.staticAnchor.1.listSetCondizioni', 'a.0.staticAnchor.0.listSetCondizioni',
        'a.0.followAnchor.0.listSetCondizioni', 'a.0.ordinamentoLivelli.0.listSetCondizioni']) {
        assert.match(campo(h, percorso), /data-tipo="json"/, percorso);
    }
});

test("un'ancora statica nuova nasce senza elenco, cioe' per tutti gli elementi", () => {
    assert.deepStrictEqual(CssFramework.modello('statica'), { xAnchor: null, yAnchor: null, listSetCondizioni: null });
});

test("con un campo di condizioni non valido la configurazione non si salva", () => {
    const stato = [];
    let conferme = 0;
    const prima = { $: global.$, window: global.window };
    global.window = { confirm: () => { conferme++; return true; } };
    global.$ = (selettore) => ({
        find: () => ({ length: 1 }),
        html: (testo) => { if (selettore === '#cssfwStato') stato.push(testo); },
        prop: () => { }
    });
    try {
        const pagina = Object.create(CssFramework.prototype);
        pagina.container = '#contenitore';
        pagina.salva();
        assert.strictEqual(conferme, 0, 'non chiede nemmeno conferma');
        assert.match(stato[0], /campi non validi/);
    }
    finally {
        global.$ = prima.$;
        global.window = prima.window;
    }
});
