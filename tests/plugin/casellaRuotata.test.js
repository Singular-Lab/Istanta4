/*
 * TASK-141f1746: caselle ruotate dentro gruppi ruotati, e base dentro un gruppo suo.
 *
 * Nel BOX101 di Edro21 rect_prezzi e' ruotato di 5 gradi, con il gruppo del prezzo ancorato dentro.
 * TestoTag, compilando un campo, lo allarga al box, lo adatta al contenuto e gli rimette le misure,
 * ma non su una casella ruotata: la riconosceva da absoluteRotationAngle, che dentro un gruppo
 * ruotato vale 0. Il prezzo veniva allargato al box, InDesign gli azzerava l'inset, e dopo il
 * ripristino scendeva di 17 mm sotto il suo "€". Ora conta la rotazione della casella e di ogni
 * suo contenitore, fino allo spread, passando per la casella che ospita un ancorato.
 *
 * A fine impaginazione la base va dietro la foto. Con la base dentro un gruppo suo (gruppo_base)
 * sendToBack la mandava in fondo al gruppo, e il gruppo restava davanti alla foto: ora va dietro
 * l'elemento del box che la contiene (Utility.figlioDiretto).
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const TestoTag = require("../../plugin/testoTag.js");

//utility.js chiede InDesign: sotto Node gli si da' un finto.
function caricaUtility() {
    const originale = Module._load;
    Module._load = function (richiesta) {
        if (richiesta === "indesign" || richiesta === "uxp") {
            return { app: {}, SpecialCharacters: {}, FitOptions: {} };
        }
        return originale.apply(this, arguments);
    };
    try {
        return require("../../plugin/utility.js").Utility;
    }
    finally {
        Module._load = originale;
    }
}

/* ---- oggetti finti di InDesign ---- */

let prossimoId = 1;
function elemento(tipo, angolo, padre, altro = {}) {
    return Object.assign({ id: prossimoId++, constructorName: tipo, rotationAngle: angolo, parent: padre }, altro);
}
const spread = { id: 0, constructorName: "Spread" };

/* ---- la casella ruotata ---- */

test("una casella dritta in un box dritto non e' ruotata", () => {
    const box = elemento("Group", 0, spread);
    const casella = elemento("TextFrame", 0, box, { absoluteRotationAngle: 0 });
    assert.deepStrictEqual(TestoTag.angoliFinoAlloSpread(casella), [0, 0]);
    assert.strictEqual(TestoTag.casellaRuotata(casella), false);
});

test("una casella ruotata dentro un gruppo ruotato e' ruotata anche se l'angolo assoluto vale 0", () => {
    const box = elemento("Group", 0, spread);
    const gruppo = elemento("Group", 5, box);
    const prezzo = elemento("TextFrame", 5, gruppo, { absoluteRotationAngle: 0 });
    assert.strictEqual(TestoTag.casellaRuotata(prezzo), true);
});

test("conta anche la rotazione di un contenitore: la casella dritta in un gruppo ruotato e' ruotata", () => {
    const box = elemento("Group", 0, spread);
    const gruppo = elemento("Group", 5, box);
    const casella = elemento("TextFrame", 0, gruppo, { absoluteRotationAngle: 0 });
    assert.strictEqual(TestoTag.casellaRuotata(casella), true);
});

test("un ancorato prosegue dalla casella che lo ospita: il prezzo nel gruppo ancorato in rect_prezzi", () => {
    const box = elemento("Group", 0, spread);
    const rectPrezzi = elemento("TextFrame", 5, box);
    const carattere = { constructorName: "Character", parentTextFrames: [rectPrezzi] };
    const gruppoPrezzo = elemento("Group", 0, carattere);
    const prezzo = elemento("TextFrame", 0, gruppoPrezzo, { absoluteRotationAngle: 0 });
    assert.deepStrictEqual(TestoTag.angoliFinoAlloSpread(prezzo), [0, 0, 5, 0]);
    assert.strictEqual(TestoTag.casellaRuotata(prezzo), true);
});

test("basta l'angolo assoluto, e 360 gradi valgono dritto", () => {
    const casella = elemento("TextFrame", 0, spread, { absoluteRotationAngle: 90 });
    assert.strictEqual(TestoTag.casellaRuotata(casella), true);
    assert.strictEqual(TestoTag.ruotata([360, -360, 0]), false);
    assert.strictEqual(TestoTag.ruotata([]), false);
    assert.strictEqual(TestoTag.ruotata(null), false);
});

test("TestoTag decide con casellaRuotata, non piu' con absoluteRotationAngle", () => {
    const testo = leggiFileDelPlugin("testoTag.js").replace(/\r/g, "");
    const inizio = testo.indexOf("applicaTagStringToInndTextFrame: function");
    const corpo = testo.substring(inizio, testo.indexOf("boundsOrizzontaliDopoOverflow(boundsOriginali", inizio));

    assert.doesNotMatch(corpo, /tf\.absoluteRotationAngle/);
    const decisione = corpo.indexOf("let ruotata = this.casellaRuotata(tf);");
    assert.ok(decisione > 0, "la rotazione si legge una volta");
    //Prima dell'allargamento al box, e l'uscita anticipata prima del fit.
    assert.ok(decisione < corpo.indexOf("if (!ruotata) {"));
    assert.ok(corpo.indexOf("if (ruotata) {") < corpo.indexOf("tf.fit(FitOptions.FRAME_TO_CONTENT);"));
});

/* ---- la base dentro un gruppo suo ---- */

test("figlioDiretto: la base sta direttamente nel box, va dietro lei", () => {
    const Utility = caricaUtility();
    const box = elemento("Group", 0, spread);
    const base = elemento("Rectangle", 0, box);
    assert.strictEqual(Utility.figlioDiretto(base, box), base);
});

test("figlioDiretto: la base dentro gruppo_base porta al gruppo", () => {
    const Utility = caricaUtility();
    const box = elemento("Group", 0, spread);
    const gruppoBase = elemento("Group", 0, box);
    const base = elemento("Rectangle", 0, gruppoBase);
    assert.strictEqual(Utility.figlioDiretto(base, box), gruppoBase);
});

test("figlioDiretto: un ancorato porta alla casella che lo ospita, se e' lei a stare nel box", () => {
    const Utility = caricaUtility();
    const box = elemento("Group", 0, spread);
    const rectPrezzi = elemento("TextFrame", 0, box);
    const carattere = { constructorName: "Character", parentTextFrames: [rectPrezzi] };
    const ancorato = elemento("Group", 0, carattere);
    assert.strictEqual(Utility.figlioDiretto(ancorato, box), rectPrezzi);
});

test("figlioDiretto: fuori dal contenitore, o senza dati, null", () => {
    const Utility = caricaUtility();
    const box = elemento("Group", 0, spread);
    const altroBox = elemento("Group", 0, spread);
    const base = elemento("Rectangle", 0, altroBox);
    assert.strictEqual(Utility.figlioDiretto(base, box), null);
    assert.strictEqual(Utility.figlioDiretto(null, box), null);
    assert.strictEqual(Utility.figlioDiretto(base, null), null);
});

test("bindRefData manda dietro il contenitore della base, e la base nel suo gruppo come prima", () => {
    const testo = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");
    const inizio = testo.indexOf('item2.label.startsWith("base")');
    assert.ok(inizio > 0);
    const blocco = testo.substring(inizio, testo.indexOf("//base = item2;", inizio));
    assert.match(blocco, /Utility\.figlioDiretto\(item2, field\.parent\) \|\| item2/);
    assert.match(blocco, /listElementToSendBack\.unshift\(item2\);/);
    //Il contenitore entra dopo la base, quindi va dietro per ultimo: in fondo al box.
    assert.ok(blocco.indexOf("unshift(item2)") < blocco.indexOf("unshift(daMandareDietro)"));
});
