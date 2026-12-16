/*
 * TASK-665b78e3: nel BOX101 di Edro21 i centesimi del prezzo sono in Poppins, senza cifre
 * tabellari: con "11" o "77" la virgola scivola verso destra sopra sy_etto e i banner. La regola
 * spaziatureTesto del CssFramework mette prima di ogni cifra dei centesimi la crenatura che le fa
 * occupare lo spazio del 9, cosi' la virgola sta dove la vuole il mockup in "99".
 *
 * Si prova il modulo puro (plugin/cssFramework/spaziatureTesto.js), poi
 * CssFramework.applicaSpaziatureTesto su un testo finto allineato a destra che si comporta come
 * quello provato in InDesign, e infine, sul sorgente e sui dati, dove gira e per quali box.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const cssSpaziatureTesto = require("../../plugin/cssFramework/spaziatureTesto");

const REGOLA = { campi: ["prezzo_offerta"], caratteri: ",(\\d+)", comeCarattere: "9" };

/* ---- il modulo puro ---- */

test("una regola senza campi, con un'espressione non valida o senza un solo carattere di riferimento non serve", () => {
    assert.strictEqual(cssSpaziatureTesto.normalizzaRegola(null), null);
    assert.strictEqual(cssSpaziatureTesto.normalizzaRegola({ campi: [], caratteri: ",(\\d+)", comeCarattere: "9" }), null);
    assert.strictEqual(cssSpaziatureTesto.normalizzaRegola({ campi: ["prezzo_offerta"], caratteri: ",(\\d+", comeCarattere: "9" }), null);
    assert.strictEqual(cssSpaziatureTesto.normalizzaRegola({ campi: ["prezzo_offerta"], caratteri: "", comeCarattere: "9" }), null);
    assert.strictEqual(cssSpaziatureTesto.normalizzaRegola({ campi: ["prezzo_offerta"], caratteri: ",(\\d+)", comeCarattere: "99" }), null);
    assert.strictEqual(cssSpaziatureTesto.normalizzaRegola({ campi: ["prezzo_offerta"], caratteri: ",(\\d+)" }), null);
    assert.deepStrictEqual(cssSpaziatureTesto.normalizzaRegola({ campi: [" prezzo_offerta ", ""], caratteri: ",(\\d+)", comeCarattere: "9" }), REGOLA);
});

test("le regole del box si sommano dalle sue voci, una volta sola", () => {
    const altra = { campi: ["prezzo_offerta_EURprima"], caratteri: ",(\\d+)", comeCarattere: "0" };
    const regole = cssSpaziatureTesto.regoleDelBox([
        { nomiBox: ["BOX101"], spaziatureTesto: [REGOLA] },
        { nomiBox: [], spaziatureTesto: [altra, { campi: [] }] },
        //Il kit di default puo' essere lo stesso della lavorazione: la regola non si raddoppia.
        { nomiBox: [], spaziatureTesto: [altra] },
        null,
        { nomiBox: ["BOX1"] }
    ]);

    assert.deepStrictEqual(regole, [REGOLA, altra]);
    assert.deepStrictEqual(cssSpaziatureTesto.regoleDelBox(null), []);
});

test("si regolano solo le cifre dopo la virgola: con il gruppo gli euro restano fuori", () => {
    assert.deepStrictEqual(cssSpaziatureTesto.indiciDaRegolare("3,47", REGOLA), [2, 3]);
    assert.deepStrictEqual(cssSpaziatureTesto.indiciDaRegolare("11,50", REGOLA), [3, 4]);
    assert.deepStrictEqual(cssSpaziatureTesto.indiciDaRegolare("1,7", REGOLA), [2]);
    assert.deepStrictEqual(cssSpaziatureTesto.indiciDaRegolare("15", REGOLA), []);
    assert.deepStrictEqual(cssSpaziatureTesto.indiciDaRegolare("", REGOLA), []);
    //Senza gruppo si regola tutta la corrispondenza.
    assert.deepStrictEqual(cssSpaziatureTesto.indiciDaRegolare("1,17", { caratteri: "1", comeCarattere: "9" }), [0, 2]);
    //Un'espressione che corrisponde anche al vuoto non blocca la ricerca.
    assert.deepStrictEqual(cssSpaziatureTesto.indiciDaRegolare("3,47", { caratteri: "x*", comeCarattere: "9" }), []);
});

test("la riga di ogni carattere viene dalle lunghezze delle righe, non dalla linea di base", () => {
    assert.deepStrictEqual(cssSpaziatureTesto.righeDeiCaratteri([4]), [0, 0, 0, 0]);
    assert.deepStrictEqual(cssSpaziatureTesto.righeDeiCaratteri([2, 3]), [0, 0, 1, 1, 1]);
    assert.deepStrictEqual(cssSpaziatureTesto.righeDeiCaratteri(null), []);

    const righe = cssSpaziatureTesto.righeDeiCaratteri([2, 3]);
    //Dal punto 1 al punto 2 c'e' il carattere 1, riga 0; dal punto 1 al 3 i caratteri 1 e 2, a cavallo.
    assert.strictEqual(cssSpaziatureTesto.stessaRiga(righe, 1, 2), true);
    assert.strictEqual(cssSpaziatureTesto.stessaRiga(righe, 1, 3), false);
    assert.strictEqual(cssSpaziatureTesto.stessaRiga(righe, 2, 5), true);
    //Fuori dal testo, o un intervallo vuoto, non e' una larghezza.
    assert.strictEqual(cssSpaziatureTesto.stessaRiga(righe, 4, 6), false);
    assert.strictEqual(cssSpaziatureTesto.stessaRiga(righe, 2, 2), false);
    assert.strictEqual(cssSpaziatureTesto.stessaRiga([], 0, 1), false);
});

test("quanto sposta un'unita' di crenatura viene dalle due misure", () => {
    //200 unita' fra le due cifre a 24 pt spostavano di 1,687 mm.
    assert.ok(Math.abs(cssSpaziatureTesto.spostamentoPerUnita(8.645, 8.645 + 0.8435) - 0.008435) < 1e-9);
    assert.strictEqual(cssSpaziatureTesto.spostamentoPerUnita(8.645, 8.645), null);
    assert.strictEqual(cssSpaziatureTesto.spostamentoPerUnita(8.645, 8.0), null);
    assert.strictEqual(cssSpaziatureTesto.spostamentoPerUnita("x", 1), null);
    assert.strictEqual(cssSpaziatureTesto.spostamentoPerUnita(null, 1), null);
});

test("la crenatura e' la differenza di larghezza in unita', assoluta", () => {
    const perUnita = 0.0084667; //un millesimo di em a 24 pt, in mm
    //L'1 (2,802) contro il 9 (4,826): 2,024 mm in piu', 239 unita'.
    assert.strictEqual(cssSpaziatureTesto.crenaturaPerLaLarghezza(2.802, 4.826, perUnita), 239);
    //Il 4 (5,351) e' piu' largo del 9: la crenatura stringe.
    assert.strictEqual(cssSpaziatureTesto.crenaturaPerLaLarghezza(5.351, 4.826, perUnita), -62);
    assert.strictEqual(cssSpaziatureTesto.crenaturaPerLaLarghezza(4.826, 4.8262, perUnita), 0);
    assert.strictEqual(cssSpaziatureTesto.crenaturaPerLaLarghezza(2.802, 4.826, 0), null);
    assert.strictEqual(cssSpaziatureTesto.crenaturaPerLaLarghezza(null, 4.826, perUnita), null);
});

/* ---- sul documento, con un testo finto ---- */

function caricaCssFramework() {
    const originale = Module._load;
    Module._load = function (richiesta) {
        return richiesta === "indesign" ? {} : originale.apply(this, arguments);
    };
    try {
        return require("../../plugin/CssFramework.js");
    }
    finally {
        Module._load = originale;
    }
}

const CssFramework = caricaCssFramework();
global.Utility = { parseLabel: label => String(label == null ? "" : label).split("$")[0], eUnClone: () => false };

//Larghezze misurate in InDesign (mm): cifre dei centesimi in 27_CPREZ_PrezzoOfferta_Cent a 24 pt,
//la virgola a 22 pt, gli euro a 48 pt.
const LARGHEZZE_CENT = { "0": 5.139, "1": 2.802, "2": 4.453, "3": 4.741, "4": 5.351, "5": 5.122, "6": 5.012, "7": 4.149, "8": 5.105, "9": 4.826 };
const MM_PER_PUNTO = 0.352778;

//Un testo allineato a destra al bordo 100 (le posizioni sono calcolate come su una riga sola; le
//righe dichiarate servono solo a dire dove va a capo). Come in InDesign: la crenatura del punto i
//sta fra il carattere i-1 e il carattere i, vale un millesimo di em del carattere i-1 e sposta
//tutto quello che la precede; dopo l'ultimo carattere non c'e' e non si puo' leggere.
function prezzoFinto(testo, righe = [Array.from(testo).length]) {
    const caratteri = Array.from(testo);
    const virgola = caratteri.indexOf(",");
    const corpo = i => (virgola < 0 || i < virgola ? 48 : i === virgola ? 22 : 24);
    const larghezza = i => {
        const c = caratteri[i];
        if (c === ",") return 1.6;
        return i > virgola && virgola >= 0 ? LARGHEZZE_CENT[c] : LARGHEZZE_CENT[c] * 2;
    };
    const crenature = new Array(caratteri.length + 1).fill(0);
    const posizioni = () => {
        const x = new Array(caratteri.length + 1);
        x[caratteri.length] = 100;
        for (let i = caratteri.length - 1; i >= 0; i--) {
            const crenaturaDopo = i + 1 < caratteri.length ? crenature[i + 1] * corpo(i) * MM_PER_PUNTO / 1000 : 0;
            x[i] = x[i + 1] - larghezza(i) - crenaturaDopo;
        }
        return x;
    };
    let ricomposizioni = 0;
    const tf = {
        id: 7, label: "prezzo_offerta$DNA$BOX101", constructorName: "TextFrame", isValid: true, visible: true, parent: null,
        geometricBounds: [0, 0, 20, 100],
        get contents() { return caratteri.join(""); },
        parentStory: { recompose: () => { ricomposizioni++; } },
        //Una riga sola, a meno che il test non ne dichiari altre.
        lines: {
            get length() { return righe.length; },
            item: r => ({ characters: { length: righe[r] } })
        },
        insertionPoints: {
            item: n => ({
                get horizontalOffset() { return posizioni()[n]; },
                //Come in InDesign sul BOX101: virgola e centesimi hanno linee di base diverse
                //sulla stessa riga (spostamento della linea di base, corsivo).
                get baseline() { return n <= virgola ? 108.041 : 103.17 - (n - virgola) * 0.244; },
                //Dopo l'ultimo carattere InDesign non ha crenatura.
                get kerningValue() {
                    if (n >= caratteri.length) throw new Error("Questa proprietà non è applicabile allo stato attuale.");
                    return crenature[n];
                },
                set kerningValue(v) {
                    if (n >= caratteri.length) throw new Error("Questa proprietà non è applicabile allo stato attuale.");
                    crenature[n] = Number(v);
                }
            })
        },
        characters: {
            item: n => ({
                get contents() { return caratteri[n]; },
                set contents(v) { caratteri[n] = v; }
            })
        }
    };
    return {
        tf,
        crenature,
        //Distanza fra l'inizio della virgola e il bordo destro: e' quello che deve restare fisso.
        dallaVirgola: () => 100 - posizioni()[virgola],
        ricomposizioni: () => ricomposizioni
    };
}

function boxCon(...elementi) {
    return { label: "BOX101", isValid: true, id: 1, allPageItems: elementi };
}

const DB = [{ nomiBox: ["BOX101"], spaziatureTesto: [REGOLA] }];

test("con la regola la virgola sta dove la mette \"99\", qualunque siano i centesimi", () => {
    const riferimento = prezzoFinto("1,99");
    CssFramework.applicaSpaziatureTesto(boxCon(riferimento.tf), DB, null);
    const atteso = riferimento.dallaVirgola();

    for (const prezzo of ["1,11", "1,77", "1,17", "3,47", "12,40", "1,00", "9,50"]) {
        const p = prezzoFinto(prezzo);
        const prima = p.dallaVirgola();
        CssFramework.applicaSpaziatureTesto(boxCon(p.tf), DB, null);
        //Una unita' di crenatura a 24 pt e' meno di un centesimo di millimetro.
        assert.ok(Math.abs(p.dallaVirgola() - atteso) < 0.01, prezzo + ": " + p.dallaVirgola() + " invece di " + atteso + " (prima " + prima + ")");
        assert.strictEqual(p.tf.contents, prezzo, "il testo non cambia");
    }
});

test("il \"99\" del mockup non cambia e le cifre degli euro non si toccano", () => {
    const p = prezzoFinto("11,99");
    const prima = p.dallaVirgola();
    CssFramework.applicaSpaziatureTesto(boxCon(p.tf), DB, null);

    assert.ok(Math.abs(p.dallaVirgola() - prima) < 1e-9);
    //Crenature: fra gli euro (punto 1) e prima della virgola (punto 2) restano zero.
    assert.strictEqual(p.crenature[1], 0);
    assert.strictEqual(p.crenature[2], 0);
});

test("applicata due volte la regola da' lo stesso risultato", () => {
    const p = prezzoFinto("1,71");
    CssFramework.applicaSpaziatureTesto(boxCon(p.tf), DB, null);
    const crenature = p.crenature.slice();
    const posizione = p.dallaVirgola();

    CssFramework.applicaSpaziatureTesto(boxCon(p.tf), DB, null);

    assert.deepStrictEqual(p.crenature, crenature);
    assert.ok(Math.abs(p.dallaVirgola() - posizione) < 1e-9);
    assert.ok(crenature[2] > 0 && crenature[3] > 0, "davanti a 7 e 1 si apre spazio");
});

test("anche l'ultima cifra si regola, senza toccare la crenatura dopo la fine del testo", () => {
    const p = prezzoFinto("1,17");
    CssFramework.applicaSpaziatureTesto(boxCon(p.tf), DB, null);

    //Prima dell'1 (punto 2) e prima del 7 (punto 3) si apre spazio.
    assert.ok(p.crenature[2] > 0, "prima dell'1: " + p.crenature[2]);
    assert.ok(p.crenature[3] > 0, "prima del 7: " + p.crenature[3]);
});

test("un carattere che va a capo rispetto al precedente non si regola e il registro lo dice", () => {
    //"1," su una riga e "17" sulla seguente: l'1 non ha un carattere prima sulla sua riga.
    const p = prezzoFinto("1,17", [2, 2]);
    const avvisi = [];
    const originale = console.warn;
    console.warn = m => avvisi.push(String(m));
    try {
        CssFramework.applicaSpaziatureTesto(boxCon(p.tf), DB, null);
    }
    finally {
        console.warn = originale;
    }

    assert.strictEqual(p.crenature[2], 0);
    assert.ok(p.crenature[3] > 0, "il 7 sta sulla riga dell'1 e si regola");
    assert.ok(avvisi.some(a => a.startsWith("Code CSF-34: carattere 2 ")), avvisi.join("\n"));
});

test("la regola vale anche dalla voce di default del kit", () => {
    const p = prezzoFinto("1,11");
    const prima = p.dallaVirgola();
    CssFramework.applicaSpaziatureTesto(boxCon(p.tf), [{ nomiBox: [], spaziatureTesto: [REGOLA] }], null);

    assert.ok(p.dallaVirgola() > prima + 3);
});

test("senza la regola, o in un altro campo, il testo resta com'era", () => {
    const p = prezzoFinto("1,11");
    const prima = p.dallaVirgola();
    CssFramework.applicaSpaziatureTesto(boxCon(p.tf), [{ nomiBox: ["BOX101"] }], null);
    CssFramework.applicaSpaziatureTesto(boxCon(p.tf), [{ nomiBox: ["BOX101"], spaziatureTesto: [{ campi: ["prezzo_offerta_EURprima"], caratteri: ",(\\d+)", comeCarattere: "9" }] }], null);
    CssFramework.applicaSpaziatureTesto(boxCon(p.tf), [{ nomiBox: ["BOX1"], spaziatureTesto: [REGOLA] }], null);

    assert.strictEqual(p.dallaVirgola(), prima);
    assert.deepStrictEqual(p.crenature, [0, 0, 0, 0, 0]);
});

test("un errore sul documento non ferma l'impaginazione e lascia il testo com'era", () => {
    const p = prezzoFinto("1,11");
    const errori = [];
    const originale = console.error;
    console.error = m => errori.push(String(m));
    try {
        Object.defineProperty(p.tf.insertionPoints, "item", { value: () => { throw new Error("documento chiuso"); } });
        const box = boxCon(p.tf);
        assert.strictEqual(CssFramework.applicaSpaziatureTesto(box, DB, null), box);
    }
    finally {
        console.error = originale;
    }
    assert.strictEqual(p.tf.contents, "1,11");
    assert.ok(errori.some(e => e.startsWith("Code CSF-34:")), errori.join("\n"));
});

/* ---- dove gira e per quali box ---- */

test("nel ridimensionamento CSS la regola gira dopo le sovrastrutture e prima del ridimensionamento, nei due rami", () => {
    const sorgente = fs.readFileSync(path.join(__dirname, "..", "..", "plugin", "CssFramework.js"), "utf8").replace(/\r/g, "");
    const inizio = sorgente.indexOf("    async applicaRidimensionamentoCss(");
    const fine = sorgente.indexOf("\n    },\n", inizio);
    const funzione = sorgente.substring(inizio, fine);

    let da = 0;
    for (let ramo = 0; ramo < 2; ramo++) {
        const sovrastrutture = funzione.indexOf("me.applicaSovrastrutture(DBDef, fileModificheDef, box, itemRef);", da);
        const spaziature = funzione.indexOf("me.applicaSpaziatureTesto(box, DB, DBDef);", da);
        const ridimensionamento = funzione.indexOf("me.applicaRidimensionamento(box, boxInGrigliaBounds", da);
        assert.ok(sovrastrutture > 0 && spaziature > sovrastrutture && ridimensionamento > spaziature, "ramo " + (ramo + 1));
        da = ridimensionamento + 1;
    }
});

//TASK-fd0583fd: anche nei box speciali del format nuovo, che hanno lo stesso rect_prezzi del BOX101.
const BOX_DEL_FORMAT_NUOVO = ["BOX101", "BOX104", "BOX107", "BOX115", "BOX114", "BOX130"];

test("nel volantino di Edro21 la regola sta nelle voci dei box del format nuovo e in nessun altro box", () => {
    const file = path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json");
    const kit = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")).dbRidimensionamentiAllineamenti.modificheCssPerKit;

    const volantino = kit.filter(k => (k.kit.kitTipoLavorazioniValide || []).includes(1) && !(k.kit.canaliValidi || []).includes("BY"));
    assert.strictEqual(volantino.length, 2);
    for (const k of volantino) {
        for (const box of BOX_DEL_FORMAT_NUOVO) {
            const voce = k.operazioniPerBox.find(v => (v.nomiBox || []).includes(box));
            assert.deepStrictEqual(cssSpaziatureTesto.regoleDelBox([voce]), [REGOLA], box);
        }
    }
    for (const k of kit) {
        for (const v of k.operazioniPerBox) {
            if (!(v.nomiBox || []).some(b => BOX_DEL_FORMAT_NUOVO.includes(b))) {
                assert.deepStrictEqual(v.spaziatureTesto ?? [], [], "voce " + JSON.stringify(v.nomiBox));
            }
        }
    }
});
