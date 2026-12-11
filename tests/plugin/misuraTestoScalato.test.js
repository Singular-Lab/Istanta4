/*
 * TASK-da0df38c: la misura del testo di una casella (getRealBounds, bordoDelTesto, allineaATextBounds)
 * somma alle righe il margine interno come appare sulla pagina: insetSpacing per la scala orizzontale
 * della casella (insetOrizzontaliSullaPagina). Nel BOX114 di Edro21 le caselle sono al 64%: con 2,3 mm
 * di margine nel modello la misura sporgeva di 0,83 mm oltre la cornice, e l'evita traccia riportava i
 * campi di destra indietro di 1,05 mm invece dello spessore della traccia.
 *
 * CssFramework.js fa require('indesign'): si carica con un indesign vuoto; Utility e messaggioUtente sono
 * globali del Plugin e qui se ne danno di finti.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");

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

global.messaggioUtente = () => { };
global.Utility = {
    parseLabel: (l) => String(l == null ? "" : l).split("$")[0],
    getFieldByLabel: (label, box) => box[label]
};

const vicino = (a, b, tolleranza = 1e-6) => Math.abs(a - b) < tolleranza;
const tuttiVicini = (a, b) => a.length == b.length && a.every((v, i) => vicino(v, b[i]));

//Una casella di testo finta allineata a destra: ogni riga e' [lunghezza] e finisce al bordo destro
//della cornice meno il margine interno sulla pagina, come misurato in InDesign sul BOX114 (cornice
//117,35, righe fino a 115,92, caselle al 64%); le righe si spostano con la cornice.
class TextFrame {
    constructor(label, bounds, lunghezze, insetSpacing, scala) {
        this.label = label;
        this.isInvalid = false;
        this.isValid = true;
        this.constructorName = "TextFrame";
        this.misure = [...bounds];
        this.lunghezze = lunghezze;
        this.textFramePreferences = { insetSpacing: insetSpacing };
        if (scala !== undefined) {
            this.absoluteHorizontalScale = scala;
        }
    }
    get geometricBounds() { return [...this.misure]; }
    set geometricBounds(b) { this.misure = [...b]; }
    move(_, [dx, dy]) { this.misure = [this.misure[0] + dy, this.misure[1] + dx, this.misure[2] + dy, this.misure[3] + dx]; }
    get lines() {
        const destro = Array.isArray(this.textFramePreferences.insetSpacing) ? this.textFramePreferences.insetSpacing[3] : this.textFramePreferences.insetSpacing;
        const fine = this.misure[3] - destro * Math.abs(this.absoluteHorizontalScale || 100) / 100;
        const righe = this.lunghezze.map(l => ({ horizontalOffset: fine - l, endHorizontalOffset: fine }));
        return { everyItem: () => ({ getElements: () => righe }) };
    }
}

//Il fit vero adatta la casella e la sposta: qui basta un fit che cambia i bounds, per vedere che la
//casella torna com'era.
function conFitFinto(fn) {
    const originale = CssFramework.safeFitToContent;
    CssFramework.safeFitToContent = function (casella) {
        const b = casella.geometricBounds;
        casella.geometricBounds = [b[0] + 1, b[1] + 5, b[2] - 1, b[3]];
    };
    try {
        return fn();
    }
    finally {
        CssFramework.safeFitToContent = originale;
    }
}

//La descrizione del BOX114 misurata in InDesign: cornice a 117,35, margini [1, 2.3, 2.3, 2.3], righe
//lunghe fino a 11,8 mm.
const DESCRIZIONE = [33.4, 92.35, 51.4, 117.35];
const MARGINI = [1, 2.3, 2.3, 2.3];

test("in una casella non scalata la misura e' quella di prima: righe piu' margine interno", () => {
    conFitFinto(() => {
        const casella = new TextFrame("descrizione", DESCRIZIONE, [11.8, 3.08], MARGINI, 100);
        const misura = CssFramework.getRealBounds(casella);
        //la formula di prima: minX - insetSpacing[1], maxX + insetSpacing[3]
        const fine = 117.35 - 2.3;
        assert.ok(tuttiVicini(misura, [34.4, fine - 11.8 - 2.3, 50.4, fine + 2.3]), JSON.stringify(misura));
        assert.deepStrictEqual(casella.geometricBounds, DESCRIZIONE);
    });
});

test("in una casella al 64% il margine e' quello sulla pagina e la misura non supera la cornice", () => {
    conFitFinto(() => {
        const casella = new TextFrame("descrizione", DESCRIZIONE, [11.8, 3.08], MARGINI, 64);
        const misura = CssFramework.getRealBounds(casella);
        assert.ok(vicino(misura[3], 117.35), "destra " + misura[3]);
        assert.ok(vicino(misura[1], 117.35 - 1.472 - 11.8 - 1.472), "sinistra " + misura[1]);
        assert.deepStrictEqual(casella.geometricBounds, DESCRIZIONE);
    });
});

test("il margine scritto come numero solo vale per i due lati, scalato", () => {
    const casella = new TextFrame("descrizione", DESCRIZIONE, [11.8], 2.3, 64);
    const inset = CssFramework.insetOrizzontaliSullaPagina(casella);
    assert.ok(vicino(inset.sinistro, 1.472) && vicino(inset.destro, 1.472), JSON.stringify(inset));
});

test("una scala che non si legge vale 100, una negativa vale come positiva", () => {
    const senza = CssFramework.insetOrizzontaliSullaPagina(new TextFrame("d", DESCRIZIONE, [1], MARGINI));
    assert.ok(vicino(senza.sinistro, 2.3) && vicino(senza.destro, 2.3), JSON.stringify(senza));
    const specchiata = CssFramework.insetOrizzontaliSullaPagina(new TextFrame("d", DESCRIZIONE, [1], MARGINI, -64));
    assert.ok(vicino(specchiata.destro, 1.472), JSON.stringify(specchiata));
    const senzaPreferenze = CssFramework.insetOrizzontaliSullaPagina({});
    assert.deepStrictEqual(senzaPreferenze, { sinistro: 0, destro: 0 });
});

test("dentro un gruppo la casella scalata si misura allo stesso modo", () => {
    conFitFinto(() => {
        const casella = new TextFrame("descrizione", DESCRIZIONE, [11.8], MARGINI, 64);
        const gruppo = { isInvalid: false, constructorName: "Group", pageItems: { length: 1, item: () => casella } };
        const misura = CssFramework.getRealBounds(gruppo);
        assert.ok(vicino(misura[3], 117.35), "destra " + misura[3]);
    });
});

test("una casella senza righe vale la sua cornice, e la cornice torna com'era", () => {
    conFitFinto(() => {
        const casella = new TextFrame("descrizione", DESCRIZIONE, [], MARGINI, 64);
        assert.deepStrictEqual(CssFramework.getRealBounds(casella), DESCRIZIONE);
        assert.deepStrictEqual(casella.geometricBounds, DESCRIZIONE);
    });
});

test("se la lettura delle righe si interrompe la cornice torna com'era", () => {
    conFitFinto(() => {
        const casella = new TextFrame("descrizione", DESCRIZIONE, [11.8], MARGINI, 64);
        Object.defineProperty(casella, "lines", { get() { throw new Error("righe illeggibili"); } });
        assert.throws(() => CssFramework.getRealBounds(casella), /righe illeggibili/);
        assert.deepStrictEqual(casella.geometricBounds, DESCRIZIONE);
    });
});

test("bordoDelTesto usa lo stesso margine sulla pagina, piu' il mezzo millimetro di respiro", () => {
    const casella = new TextFrame("descrizione", DESCRIZIONE, [11.8], MARGINI, 64);
    const destro = CssFramework.bordoDelTesto(casella, { verticale: false, minimo: false });
    assert.ok(vicino(destro, 117.35 + 0.5), "destra " + destro);
});

test("allineaATextBounds misura il testo con lo stesso margine sulla pagina", () => {
    const sorgente = fs.readFileSync(path.join(__dirname, "..", "..", "plugin", "CssFramework.js"), "utf8").replace(/\r/g, "");
    const inizio = sorgente.indexOf("if(gruppo.allineaATextBounds){");
    assert.ok(inizio > 0);
    const blocco = sorgente.substring(inizio, sorgente.indexOf("//ordiniamo gli elementi del gruppo", inizio));
    assert.match(blocco, /this\.insetOrizzontaliSullaPagina\(elemento\.item\)/);
    assert.doesNotMatch(blocco, /insetSpacing\[/);
});

test("nel BOX114 l'evita traccia sposta i campi di destra solo dello spessore della traccia", () => {
    conFitFinto(() => {
        //la descrizione dopo l'ancora: bordo destro sul lato destro del box, 118,4
        const casella = new TextFrame("descrizione", [33.4, 93.4, 51.4, 118.4], [11.8, 3.08], MARGINI, 64);
        const base = {
            isValid: true, label: "base", strokeWeight: 0.5, strokeAlignment: "INSIDE_ALIGNMENT",
            geometricBounds: [24, 65, 75, 118.4]
        };
        const box = { base: base };
        CssFramework.fixCollisioneTracciaBase(box, [{ elementi: [{ item: casella }] }], { evitaTracciaBase: true, useTextBounds: true, distance: 0 });
        const traccia = 0.5 * 0.352777778; //0,5 pt in mm, traccia interna
        assert.ok(vicino(casella.geometricBounds[3], 118.4 - traccia, 1e-4), "destra " + casella.geometricBounds[3]);
    });
});
