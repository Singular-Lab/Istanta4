/*
 * TASK-f39e7d5e: gli elementi spostati dal CssFramework portano dietro il loro contenuto.
 *
 * Nel BOX130 di Edro21 (MiPremio, format nuovo) con un solo punteggio la regola Righe_Punti porta
 * la fascia Range_Punti_1 al posto di Range_Punti_2, eliminata, e l'ancora statica la aggancia al
 * fondo. Range_Punti_1 e' un gruppo che contiene i testi e Range_Punti_1_cornice, un riquadro con
 * dentro, incollati, i rettangoli rosso e blu. Lo spostamento riscriveva i geometricBounds del
 * gruppo: nel Plugin testi e cornice scendevano, il contenuto incollato restava 13,31 mm piu' su
 * (misurato con una traccia su file). move porta dietro tutto, come gia' fa il rientro in griglia.
 * Ora spostaElemento usa move per gli elementi con figli e i geometricBounds per gli altri.
 *
 * Gli oggetti finti "con figli" imitano il Plugin: riscrivendo i loro geometricBounds il figlio
 * resta dov'era, con move si sposta insieme.
 *
 * CssFramework.js fa require('indesign'): si carica con un indesign vuoto; Utility e messaggioUtente
 * sono globali del Plugin e qui se ne danno di finti.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");

const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    if (richiesta === "indesign") {
        return {};
    }
    return caricaOriginale.apply(this, arguments);
};
let CssFramework;
try {
    CssFramework = require("../../plugin/CssFramework.js");
}
finally {
    Module._load = caricaOriginale;
}

function conGlobali(fn) {
    const prima = { utility: global.Utility, messaggio: global.messaggioUtente };
    global.Utility = { parseLabel: (l) => String(l == null ? "" : l).split("$")[0] };
    global.messaggioUtente = () => { };
    try {
        return fn();
    }
    finally {
        global.Utility = prima.utility;
        global.messaggioUtente = prima.messaggio;
    }
}

//Un elemento senza figli: si sposta riscrivendo le misure, move non deve servire.
function foglia(label, bounds) {
    let misure = [...bounds];
    const elemento = {
        label: label,
        isValid: true,
        allPageItems: [],
        scritture: 0,
        get geometricBounds() { return [...misure]; },
        set geometricBounds(b) { elemento.scritture++; misure = [...b]; },
        move() { throw new Error("move non atteso su un elemento senza figli"); }
    };
    return elemento;
}

//Un gruppo con un figlio (il contenuto incollato nella cornice): come nel Plugin, riscrivendo le
//misure del gruppo il figlio resta dov'era; move sposta entrambi.
function conFiglio(label, bounds) {
    const figlio = foglia(label + "_contenuto", bounds);
    let misure = [...bounds];
    const elemento = {
        label: label,
        isValid: true,
        allPageItems: [figlio],
        figlio: figlio,
        mosse: [],
        get geometricBounds() { return [...misure]; },
        set geometricBounds(b) { throw new Error("geometricBounds riscritti su un elemento con figli"); },
        move(_, [dx, dy]) {
            elemento.mosse.push([dx, dy]);
            misure = [misure[0] + dy, misure[1] + dx, misure[2] + dy, misure[3] + dx];
            const f = figlio.geometricBounds;
            figlio.geometricBounds = [f[0] + dy, f[1] + dx, f[2] + dy, f[3] + dx];
        }
    };
    return elemento;
}

const arrotonda = (b) => b.map(v => Math.round(v * 1000) / 1000);

test("spostaElemento: un elemento con figli si sposta con move e il contenuto lo segue", () => {
    const gruppo = conFiglio("Range_Punti_1", [40, 10, 50, 90]);

    CssFramework.spostaElemento(gruppo, -2, 13.3);

    assert.deepStrictEqual(gruppo.mosse, [[-2, 13.3]]);
    assert.deepStrictEqual(arrotonda(gruppo.geometricBounds), [53.3, 8, 63.3, 88]);
    assert.deepStrictEqual(arrotonda(gruppo.figlio.geometricBounds), [53.3, 8, 63.3, 88]);
});

test("spostaElemento: un elemento senza figli si sposta riscrivendo le misure, come prima", () => {
    const testo = foglia("descrizione", [40, 10, 50, 90]);

    CssFramework.spostaElemento(testo, -2, 13.3);

    assert.strictEqual(testo.scritture, 1);
    assert.deepStrictEqual(arrotonda(testo.geometricBounds), [53.3, 8, 63.3, 88]);
});

test("spostaElemento: un elemento senza allPageItems si sposta riscrivendo le misure", () => {
    let misure = [0, 0, 10, 10];
    const elemento = {
        get geometricBounds() { return [...misure]; },
        set geometricBounds(b) { misure = [...b]; }
    };

    CssFramework.spostaElemento(elemento, 5, 0);

    assert.deepStrictEqual(misure, [0, 5, 10, 15]);
});

test("spostaElemento: se move non riesce l'elemento con figli si sposta riscrivendo le misure", () => {
    let misure = [40, 10, 50, 90];
    const ancorato = {
        label: "logo_ancorato",
        allPageItems: [foglia("immagine", [40, 10, 50, 90])],
        get geometricBounds() { return [...misure]; },
        set geometricBounds(b) { misure = [...b]; },
        move() { throw new Error("oggetto ancorato: move non consentito"); }
    };
    const errori = [];
    const erroreOriginale = console.error;
    console.error = (testo) => errori.push(String(testo));
    try {
        conGlobali(() => CssFramework.spostaElemento(ancorato, 0, 13.3));
    }
    finally {
        console.error = erroreOriginale;
    }

    assert.deepStrictEqual(arrotonda(misure), [53.3, 10, 63.3, 90]);
    assert.strictEqual(errori.length, 1);
    assert.ok(errori[0].includes("logo_ancorato"), errori[0]);
});

test("spostaElemento: uno spostamento nullo non tocca l'elemento", () => {
    const gruppo = conFiglio("Range_Punti_1", [40, 10, 50, 90]);
    const testo = foglia("descrizione", [40, 10, 50, 90]);

    CssFramework.spostaElemento(gruppo, 0, 0);
    CssFramework.spostaElemento(testo, 0, 0);

    assert.deepStrictEqual(gruppo.mosse, []);
    assert.strictEqual(testo.scritture, 0);
});

//La regola Righe_Punti del BOX130 (letturaLivelli 2, livello 1 Range_Punti_2, livello 2
//Range_Punti_1, spazio 0) con Range_Punti_2 eliminata: Range_Punti_1 scende al suo posto.
function impilaRighePunti(rangePunti1) {
    const rangePunti2 = foglia("Range_Punti_2", [53.3, 10, 63.3, 90]);
    const elementi = [
        { label: "Range_Punti_1", bounds: rangePunti1.geometricBounds, eliminato: false, item: rangePunti1 },
        { label: "Range_Punti_2", bounds: rangePunti2.geometricBounds, eliminato: true, item: rangePunti2 }
    ];
    const livello = (n, etichetta) => ({ livello: n, elementi: [etichetta], internalAnchor: 1, allineaATextBounds: false, spacing: 0, listSetCondizioni: null });
    conGlobali(() => CssFramework.AllineamentoInternoGruppo({ geometricBounds: [0, 0, 100, 100] }, "Righe_Punti", elementi,
        [livello(1, "Range_Punti_2"), livello(2, "Range_Punti_1")], 2, 0, {}, {}));
}

test("BOX130 con un solo punteggio: la fascia scende al posto della seconda con la cornice e il suo contenuto", () => {
    const fascia = conFiglio("Range_Punti_1", [40, 10, 50, 90]);

    impilaRighePunti(fascia);

    assert.strictEqual(fascia.mosse.length, 1);
    assert.deepStrictEqual(arrotonda(fascia.geometricBounds), [53.3, 10, 63.3, 90]);
    assert.deepStrictEqual(arrotonda(fascia.figlio.geometricBounds), arrotonda(fascia.geometricBounds));
});

test("impilamento: un elemento senza figli finisce dove finisce quello con figli, come prima", () => {
    const conContenuto = conFiglio("Range_Punti_1", [40, 10, 50, 90]);
    const senzaContenuto = foglia("Range_Punti_1", [40, 10, 50, 90]);

    impilaRighePunti(conContenuto);
    impilaRighePunti(senzaContenuto);

    assert.ok(senzaContenuto.scritture > 0);
    assert.deepStrictEqual(arrotonda(senzaContenuto.geometricBounds), arrotonda(conContenuto.geometricBounds));
});

test("ancora statica: un gruppo con figli si aggancia al fondo con move e il contenuto lo segue", () => {
    const fascia = conFiglio("Range_Punti_1", [40, 10, 50, 90]);
    const testo = foglia("testo_sotto", [52, 10, 60, 90]);
    const livelli = [fascia, testo].map(o => ({ livelloEliminato: false, elementi: [{ label: o.label, item: o, eliminato: false }] }));
    const ancora = { xAnchor: null, yAnchor: { distance: 0, applyToSingleLevels: false, allineaAlLato: 1, allineaLato: 1 }, listSetCondizioni: null };

    conGlobali(() => CssFramework.followStaticAnchor({ geometricBounds: [0, 0, 70, 100] }, livelli, [ancora], {}, {}, { x: false, y: false }));

    //il blocco scende di 10 mm, finche' testo_sotto tocca il fondo del box
    assert.deepStrictEqual(fascia.mosse, [[0, 10]]);
    assert.deepStrictEqual(arrotonda(fascia.geometricBounds), [50, 10, 60, 90]);
    assert.deepStrictEqual(arrotonda(fascia.figlio.geometricBounds), [50, 10, 60, 90]);
    assert.deepStrictEqual(arrotonda(testo.geometricBounds), [62, 10, 70, 90]);
});

test("l'impilamento dei livelli e l'ancora statica non riscrivono piu' i geometricBounds per spostare", () => {
    for (const nome of ["AllineamentoInternoGruppo", "followStaticAnchor"]) {
        const corpo = CssFramework[nome].toString();
        assert.strictEqual((corpo.match(/\.geometricBounds\s*=(?!=)/g) || []).length, 0, nome + " riscrive ancora i geometricBounds");
        assert.ok(corpo.includes("spostaElemento("), nome);
    }
});
