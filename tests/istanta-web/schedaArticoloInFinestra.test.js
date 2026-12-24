/*
 * IST-658: la Scheda articolo aperta dalla pagina Archivio.
 *
 * Il clic normale sul codice di un risultato apre la Scheda articolo in una finestra sopra la
 * pagina, dentro un riquadro, con ?finestra=1 (senza il menu di Istanta): la ricerca resta. Ctrl,
 * Cmd, Maiuscolo e Alt li decide il browser con il link, che resta quello di sempre; la rotellina
 * non fa "click" ma "auxclick" e apre la nuova scheda da sola.
 * La politica che lascia mostrare la scheda nel riquadro e' provata in PoliticaContenutiTests.cs.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');

const Archivio = require('../../Istanta/wwwroot/js/archivio.js');

function evento(proprieta = {}) {
    const ev = Object.assign({ button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, fermato: false }, proprieta);
    ev.preventDefault = () => { ev.fermato = true; };
    return ev;
}

function link(href, testo) {
    return { attr: (n) => (n === "href" ? href : undefined), text: () => testo };
}

//La pagina finta: gli elementi della finestra e Bootstrap, che registra quale finestra si apre.
function conPagina(fn) {
    const elementi = {};
    const elemento = () => {
        const el = { testo: "", attributi: {} };
        el.text = (t) => { if (t === undefined) { return el.testo; } el.testo = t; return el; };
        el.attr = (n, v) => { if (v === undefined) { return el.attributi[n]; } el.attributi[n] = v; return el; };
        return el;
    };
    const aperte = [];
    const prima = { $: global.$, bootstrap: global.bootstrap, document: global.document };
    global.$ = (selettore) => (elementi[selettore] = elementi[selettore] || elemento());
    global.document = { getElementById: (id) => ({ id }) };
    global.bootstrap = { Modal: { getOrCreateInstance: (el) => ({ show: () => aperte.push(el.id) }) } };
    try {
        return fn({ elementi, aperte, archivio: Object.create(Archivio.prototype) });
    }
    finally {
        global.$ = prima.$;
        global.bootstrap = prima.bootstrap;
        global.document = prima.document;
    }
}

test("il clic normale sul codice apre la Scheda articolo nella finestra, senza lasciare la pagina", () => {
    conPagina(({ elementi, aperte, archivio }) => {
        const ev = evento();

        const aperta = archivio.apriSchedaArticoloInFinestra(ev, link("SchedaArticolo?codice=6934648", " 6934648 "));

        assert.strictEqual(aperta, true);
        assert.strictEqual(ev.fermato, true, "il link non deve portare via dalla pagina Archivio");
        assert.deepStrictEqual(aperte, ["schedaArticoloModal"]);
        assert.strictEqual(elementi["#schedaArticoloRiquadro"].attr("src"), "SchedaArticolo?codice=6934648&finestra=1");
        assert.strictEqual(elementi["#schedaArticoloModalLabel"].text(), "Scheda articolo 6934648");
    });
});

for (const [nome, proprieta] of [
    ["Ctrl", { ctrlKey: true }],
    ["Cmd", { metaKey: true }],
    ["Maiuscolo", { shiftKey: true }],
    ["Alt", { altKey: true }],
    ["la rotellina", { button: 1 }],
    ["il tasto destro", { button: 2 }]
]) {
    test("con " + nome + " decide il browser: nessuna finestra e il link fa il suo lavoro", () => {
        conPagina(({ elementi, aperte, archivio }) => {
            const ev = evento(proprieta);

            const aperta = archivio.apriSchedaArticoloInFinestra(ev, link("SchedaArticolo?codice=6934648", "6934648"));

            assert.strictEqual(aperta, false);
            assert.strictEqual(ev.fermato, false);
            assert.deepStrictEqual(aperte, []);
            assert.strictEqual(elementi["#schedaArticoloRiquadro"], undefined);
        });
    });
}

test("l'indirizzo della finestra aggiunge finestra=1 a quello del link", () => {
    assert.strictEqual(Archivio.indirizzoSchedaInFinestra("SchedaArticolo?codice=121174-1"), "SchedaArticolo?codice=121174-1&finestra=1");
    assert.strictEqual(Archivio.indirizzoSchedaInFinestra("/SchedaArticolo"), "/SchedaArticolo?finestra=1");
    assert.strictEqual(Archivio.indirizzoSchedaInFinestra(null), "?finestra=1");
});

test("alla chiusura la scheda si toglie dal riquadro", () => {
    conPagina(({ elementi, archivio }) => {
        archivio.apriSchedaArticoloInFinestra(evento(), link("SchedaArticolo?codice=1", "1"));

        archivio.chiudiSchedaArticoloInFinestra();

        assert.strictEqual(elementi["#schedaArticoloRiquadro"].attr("src"), "about:blank");
    });
});
