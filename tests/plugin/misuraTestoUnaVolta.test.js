/*
 * TASK-3a27d4d9: pulizia del codice che misura il testo, senza cambi di comportamento. Questi test
 * fissano l'equivalenza con il codice di prima:
 * - estremiDelleRighe e unioneBounds, i calcoli comuni di getRealBounds e allineaATextBounds;
 * - bordoDelleRighe: bordoDelTesto e boundsDelTesto leggono solo il lato chiesto, e boundsDelTesto
 *   legge casella vera, righe e margine una volta sola;
 * - i rettangoli misurati di una ricerca di conflitti (coppieInConflitto, conflittoAncoraPresente):
 *   ogni elemento si misura una volta sola;
 * - safeFitToContent legge una volta le righe di una casella di piu' righe.
 *
 * CssFramework.js e sistemazioneFoto.js fanno require('indesign'): si caricano con uno stub che da'
 * solo FitOptions; Utility e messaggioUtente sono globali del Plugin e qui se ne danno di finti.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");

const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    if (richiesta === "indesign") {
        return { FitOptions: { FRAME_TO_CONTENT: "frameToContent", CONTENT_TO_FRAME: "contentToFrame" } };
    }
    return caricaOriginale.apply(this, arguments);
};
let CssFramework;
let SistemazioneFoto;
try {
    CssFramework = require("../../plugin/CssFramework.js");
    SistemazioneFoto = require("../../plugin/sistemazioneFoto/sistemazioneFoto.js");
}
finally {
    Module._load = caricaOriginale;
}

global.messaggioUtente = () => { };
global.Utility = { parseLabel: (l) => String(l == null ? "" : l).split("$")[0] };

const vicino = (a, b) => Math.abs(a - b) < 1e-9;

//Le righe di una casella finta, con quante volte sono state lette.
function righe(elenco, conteggio = { letture: 0 }) {
    return {
        conteggio,
        everyItem: () => ({ getElements: () => { conteggio.letture++; return elenco; } })
    };
}

function riga(inizio, fine, baseline = 10, ascent = 2, descent = 1) {
    return { horizontalOffset: inizio, endHorizontalOffset: fine, baseline, ascent, descent };
}

/* ---- estremiDelleRighe, unioneBounds ---- */

test("estremiDelleRighe: la riga che comincia prima e quella che finisce dopo, null senza righe", () => {
    assert.strictEqual(CssFramework.estremiDelleRighe([]), null);
    assert.strictEqual(CssFramework.estremiDelleRighe(null), null);
    assert.deepStrictEqual(CssFramework.estremiDelleRighe([riga(12, 30), riga(10, 25)]), { sinistro: 10, destro: 30 });
});

test("estremiDelleRighe non intercetta gli errori delle righe", () => {
    const rotta = { horizontalOffset: 1, get endHorizontalOffset() { throw new Error("riga illeggibile"); } };
    assert.throws(() => CssFramework.estremiDelleRighe([rotta]), /riga illeggibile/);
});

test("unioneBounds: undefined con la lista vuota, sempre un array nuovo, anche [-1,-1,-1,-1] entra", () => {
    assert.strictEqual(CssFramework.unioneBounds([]), undefined);
    const solo = [1, 2, 3, 4];
    const unione = CssFramework.unioneBounds([solo]);
    assert.deepStrictEqual(unione, solo);
    assert.notStrictEqual(unione, solo);
    assert.deepStrictEqual(CssFramework.unioneBounds([[5, 6, 7, 8], [-1, -1, -1, -1]]), [-1, -1, 7, 8]);
});

test("getRealBounds: gruppo senza figli misurabili undefined, elemento con figli l'unione", () => {
    const vuoto = { isInvalid: false, constructorName: "Group", pageItems: { length: 0, item: () => null } };
    assert.strictEqual(CssFramework.getRealBounds(vuoto), undefined);
    const figlio = (b) => ({ isInvalid: false, constructorName: "Rectangle", geometricBounds: b });
    const figli = [figlio([0, 0, 5, 5]), figlio([2, 3, 9, 7])];
    const generico = { isInvalid: false, constructorName: "PageItem", pageItems: { length: 2, item: (j) => figli[j] } };
    assert.deepStrictEqual(CssFramework.getRealBounds(generico), [0, 0, 9, 7]);
});

test("getRealBounds: righe senza larghezza valgono la cornice", () => {
    const originale = CssFramework.safeFitToContent;
    CssFramework.safeFitToContent = () => { };
    try {
        const casella = {
            isInvalid: false, constructorName: "TextFrame", geometricBounds: [1, 2, 3, 4],
            lines: righe([riga(7, 7)]), textFramePreferences: { insetSpacing: [0, 1, 0, 1] }
        };
        assert.deepStrictEqual(CssFramework.getRealBounds(casella), [1, 2, 3, 4]);
    }
    finally {
        CssFramework.safeFitToContent = originale;
    }
});

/* ---- bordoDelTesto, boundsDelTesto ---- */

const SINISTRO = { verticale: false, minimo: true, indice: 1 };
const DESTRO = { verticale: false, minimo: false, indice: 3 };

test("bordoDelTesto legge solo il lato chiesto: un errore sull'altro lato non lo tocca", () => {
    const rotta = { horizontalOffset: 20, get endHorizontalOffset() { throw new Error("illeggibile"); } };
    const casella = { lines: righe([rotta]), textFramePreferences: { insetSpacing: [0, 1, 0, 1] } };
    assert.strictEqual(CssFramework.bordoDelTesto(casella, SINISTRO), 20 - 1 - 0.5);
    assert.strictEqual(CssFramework.bordoDelTesto(casella, DESTRO), null);
});

test("bordoDelTesto prende righe e margine dalla casella vera dell'elemento generico", () => {
    const vera = { lines: righe([riga(20, 40)]), textFramePreferences: { insetSpacing: [0, 2, 0, 2] }, absoluteHorizontalScale: 50 };
    const generico = { getElements: () => [vera] };
    assert.strictEqual(CssFramework.bordoDelTesto(generico, DESTRO), 40 + 1 + 0.5);
});

test("boundsDelTesto legge le righe una volta e da' i quattro lati di prima", () => {
    const conteggio = { letture: 0 };
    const vera = {
        lines: righe([riga(20, 40, 10, 2, 1), riga(22, 38, 14, 2, 1)], conteggio),
        textFramePreferences: { insetSpacing: [0, 1, 0, 1] }
    };
    const generico = { geometricBounds: [0, 0, 50, 60], getElements: () => [vera] };
    const bounds = CssFramework.boundsDelTesto(generico);
    //in alto la cima della prima riga, in basso il fondo dell'ultima, ai lati righe +- margine +- 0,5;
    //mai oltre la cornice
    assert.deepStrictEqual(bounds, [8, 18.5, 15, 41.5]);
    assert.strictEqual(conteggio.letture, 1);
});

test("boundsDelTesto: righe illeggibili, la cornice; un lato illeggibile resta alla cornice da solo", () => {
    const senzaRighe = { geometricBounds: [0, 0, 50, 60], get lines() { throw new Error("nessuna riga"); } };
    assert.deepStrictEqual(CssFramework.boundsDelTesto(senzaRighe), [0, 0, 50, 60]);
    const baselineRotta = { horizontalOffset: 20, endHorizontalOffset: 40, get baseline() { throw new Error("x"); }, ascent: 2, descent: 1 };
    const casella = { geometricBounds: [0, 0, 50, 60], lines: righe([baselineRotta]), textFramePreferences: { insetSpacing: 0 } };
    assert.deepStrictEqual(CssFramework.boundsDelTesto(casella), [0, 19.5, 50, 40.5]);
});

/* ---- rettangoli misurati di una ricerca di conflitti ---- */

//Elementi che non sono testi: il confronto e' fra rettangoli, misurati da getRealBounds (qui contato).
function conMisureContate(bounds, fn) {
    const originale = CssFramework.getRealBounds;
    const chiamate = [];
    CssFramework.getRealBounds = function (item) {
        chiamate.push(item.id);
        if (item.lancia) {
            throw new Error("misura non riuscita");
        }
        return bounds[item.id].slice();
    };
    try {
        return fn(chiamate);
    }
    finally {
        CssFramework.getRealBounds = originale;
    }
}

const elemento = (id) => ({ id, constructorName: "Group", label: "el" + id });

test("coppieInConflitto misura ogni elemento una volta e trova le stesse coppie", () => {
    const bounds = { 1: [0, 0, 10, 10], 2: [5, 5, 15, 15], 3: [30, 30, 40, 40] };
    const elementi = [1, 2, 3].map(id => ({ item: elemento(id), key: "k" + id }));
    const originale = CssFramework.getElementiSegnalazioniConflitti;
    CssFramework.getElementiSegnalazioniConflitti = () => elementi;
    try {
        conMisureContate(bounds, (chiamate) => {
            const coppie = CssFramework.coppieInConflitto({}, { latoA: ["el*"], latoB: [], useTextBounds: true });
            assert.deepStrictEqual(coppie.map(c => [c.a.key, c.b.key]), [["k1", "k2"]]);
            assert.deepStrictEqual(chiamate.sort(), [1, 2, 3]);
        });
    }
    finally {
        CssFramework.getElementiSegnalazioniConflitti = originale;
    }
});

test("conflittoAncoraPresente misura ogni elemento una volta", () => {
    const bounds = { 1: [0, 0, 10, 10], 2: [20, 20, 30, 30], 3: [5, 5, 15, 15] };
    const perEtichetta = { a: [{ item: elemento(1), key: "k1" }, { item: elemento(2), key: "k2" }], b: [{ item: elemento(3), key: "k3" }] };
    const originale = CssFramework.getElementiSegnalazioniConflitti;
    CssFramework.getElementiSegnalazioniConflitti = (box, etichette) => perEtichetta[etichette[0]];
    try {
        conMisureContate(bounds, (chiamate) => {
            assert.strictEqual(CssFramework.conflittoAncoraPresente({}, "a", "b", true), true);
            assert.deepStrictEqual(chiamate, [1, 3]);
        });
    }
    finally {
        CssFramework.getElementiSegnalazioniConflitti = originale;
    }
});

test("i rettangoli conservati: copie non condivise, elementi senza id o con id illeggibile, misure fallite", () => {
    const bounds = { 1: [0, 0, 10, 10] };
    conMisureContate(bounds, (chiamate) => {
        const rettangoli = {};
        const primo = CssFramework.rettangoloPerConflitti(elemento(1), true, rettangoli);
        primo[0] = 99;
        assert.deepStrictEqual(CssFramework.rettangoloPerConflitti(elemento(1), true, rettangoli), [0, 0, 10, 10]);
        assert.strictEqual(chiamate.length, 1);

        //senza rettangoli misurati, come le condizioni di contatto dell'impaginazione: si misura a ogni chiamata
        CssFramework.rettangoloPerConflitti(elemento(1), true);
        CssFramework.rettangoloPerConflitti(elemento(1), true);
        assert.strictEqual(chiamate.length, 3);
    });

    const senzaId = { constructorName: "Group", geometricBounds: [1, 1, 2, 2] };
    const rettangoli = {};
    assert.deepStrictEqual(CssFramework.rettangoloPerConflitti(senzaId, false, rettangoli), [1, 1, 2, 2]);
    assert.deepStrictEqual(Object.keys(rettangoli), []);

    const idRotto = { constructorName: "Group", geometricBounds: [1, 1, 2, 2], get id() { throw new Error("id"); } };
    assert.deepStrictEqual(CssFramework.rettangoloPerConflitti(idRotto, false, rettangoli), [1, 1, 2, 2]);

    conMisureContate({}, (chiamate) => {
        const fallita = Object.assign(elemento(7), { lancia: true });
        const conservate = {};
        assert.throws(() => CssFramework.rettangoloPerConflitti(fallita, true, conservate), /misura non riuscita/);
        assert.throws(() => CssFramework.rettangoloPerConflitti(fallita, true, conservate), /misura non riuscita/);
        assert.strictEqual(chiamate.length, 2);
    });
});

test("la stessa casella misurata sul testo e sulla cornice non condivide la misura", () => {
    const rettangoli = {};
    conMisureContate({ 1: [0, 0, 5, 5] }, () => {
        const item = Object.assign(elemento(1), { geometricBounds: [0, 0, 10, 10] });
        assert.deepStrictEqual(CssFramework.rettangoloPerConflitti(item, true, rettangoli), [0, 0, 5, 5]);
        assert.deepStrictEqual(CssFramework.rettangoloPerConflitti(item, false, rettangoli), [0, 0, 10, 10]);
    });
});

/* ---- safeFitToContent con piu' righe ---- */

function casellaDaAdattare(elenco, conteggio) {
    let misure = [0, 0, 50, 60];
    return {
        rotationAngle: 0,
        overflows: false,
        absoluteHorizontalScale: 50,
        textFramePreferences: { insetSpacing: [0, 2, 0, 3] },
        paragraphs: { length: 1, item: () => ({ leftIndent: 0.5, rightIndent: 1 }) },
        get geometricBounds() { return [...misure]; },
        set geometricBounds(b) { misure = [...b]; },
        fit() { misure = [0, 5, 40, 55]; },
        move(_, [dx, dy]) { misure = [misure[0] + dy, misure[1] + dx, misure[2] + dy, misure[3] + dx]; },
        lines: {
            length: elenco.length,
            item: (i) => elenco[i],
            everyItem: () => ({ getElements: () => { conteggio.letture++; if (conteggio.lancia) { throw new Error("righe"); } return elenco; } })
        }
    };
}

test("safeFitToContent su piu' righe: righe lette una volta, stessa cornice di prima", () => {
    const conteggio = { letture: 0 };
    const casella = casellaDaAdattare([riga(10, 30), riga(12, 25)], conteggio);
    SistemazioneFoto.safeFitToContent(casella);
    //scala 50% piu' il 3%: margini e rientri per 0,515
    const s = 0.5 + 0.5 * 0.03;
    const b = casella.geometricBounds;
    assert.ok(vicino(b[1], 10 - 2 * s - 0.5 * s), "sinistra " + b[1]);
    assert.ok(vicino(b[3], 30 + 3 * s + 1 * s), "destra " + b[3]);
    assert.strictEqual(conteggio.letture, 1);
});

test("safeFitToContent: se le righe non si leggono la casella torna com'era e l'errore prosegue", () => {
    const conteggio = { letture: 0, lancia: true };
    const casella = casellaDaAdattare([riga(10, 30), riga(12, 25)], conteggio);
    assert.throws(() => SistemazioneFoto.safeFitToContent(casella), /righe/);
    assert.deepStrictEqual(casella.geometricBounds, [0, 0, 50, 60]);
});
