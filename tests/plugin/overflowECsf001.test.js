/*
 * TASK-15997dbb: le anomalie rimaste dalle misure del testo.
 *
 * - La CSF-001 (casella in overflow) si segnala una volta per casella, sullo stato finale: il fix foto e
 *   il reflow della descrizione PoP la sospendono (conCsf001Sospesa) perche' misurano le stesse caselle
 *   molte volte. Prima ogni misura la ripeteva.
 * - applyOverflowFix non allarga una casella ruotata: riscriverne la cornice la deformava (misurato sul
 *   prezzo del BOX101 di Edro21: margine interno azzerato). La segnala con la CSF-001.
 * - getRealBounds su un elemento cancellato restituisce undefined (prima guardava isInvalid, che in UXP
 *   non esiste).
 * - ripristinaFit riscrive solo le misure cambiate.
 * - Il ridimensionamento corregge l'overflow sull'elemento stesso, senza getItemContained.
 *
 * sistemazioneFoto.js e CssFramework.js fanno require('indesign'): si caricano con uno stub. indexNew.js
 * non si carica: applyOverflowFix se ne estrae il corpo.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    if (richiesta === "indesign") {
        return { FitOptions: { FRAME_TO_CONTENT: "frameToContent" } };
    }
    return caricaOriginale.apply(this, arguments);
};
let CssFramework;
let SistemazioneFoto;
let TestoTag;
try {
    CssFramework = require("../../plugin/CssFramework.js");
    SistemazioneFoto = require("../../plugin/sistemazioneFoto/sistemazioneFoto.js");
    TestoTag = require("../../plugin/testoTag.js");
}
finally {
    Module._load = caricaOriginale;
}

let messaggi = [];
global.Utility = {
    parseLabel: (label) => String(label == null ? "" : label).split("$")[0],
    getBoxFromElementOfBox: (elemento) => elemento,
    getDnaOfBox: () => ({ codice_gruppo: "4058817" })
};
global.messaggioUtente = (testo, stile) => messaggi.push({ testo, stile });

const spread = { constructorName: "Spread", parent: null };
let prossimoId = 1;

//Una casella di testo finta dentro un box: conta le scritture della cornice.
function casella(label, { overflows = true, rotazione = 0, assoluta = rotazione, parent = null } = {}) {
    const box = parent || { constructorName: "Group", label: "box", parent: spread, rotationAngle: 0 };
    const c = {
        id: prossimoId++,
        label: label,
        constructorName: "TextFrame",
        isValid: true,
        overflows: overflows,
        rotationAngle: rotazione,
        absoluteRotationAngle: assoluta,
        parent: box,
        lines: { length: 1 },
        scritture: 0,
        misure: [10, 20, 30, 120]
    };
    Object.defineProperty(c, "geometricBounds", {
        get() { return [...this.misure]; },
        set(b) { this.scritture++; this.misure = [...b]; }
    });
    return c;
}

function csf001() {
    return messaggi.filter(m => m.testo.indexOf("CSF-001") >= 0);
}

test.beforeEach(() => {
    messaggi = [];
    SistemazioneFoto.csf001Sospensioni = 0;
    SistemazioneFoto.csf001DaSegnalare = [];
});

// --- CSF-001 una volta, sullo stato finale ---

test("senza sospensione la CSF-001 si segnala subito, come prima", () => {
    SistemazioneFoto.safeFitToContent(casella("descrizione"));
    assert.strictEqual(csf001().length, 1);
    assert.match(csf001()[0].testo, /descrizione è in overflow, impossibile fare il fit/);
    assert.strictEqual(csf001()[0].stile, "error");
});

test("durante una sospensione la stessa casella misurata piu' volte si segnala una volta, alla fine", () => {
    const descrizione = casella("descrizione");
    SistemazioneFoto.conCsf001Sospesa(() => {
        for (let i = 0; i < 5; i++) {
            SistemazioneFoto.safeFitToContent(descrizione);
        }
        assert.strictEqual(csf001().length, 0, "niente durante il passo");
    });
    assert.strictEqual(csf001().length, 1);
});

test("conCsf001Sospesa restituisce il risultato dell'operazione", () => {
    assert.strictEqual(SistemazioneFoto.conCsf001Sospesa(() => 42), 42);
});

test("un overflow risolto durante il passo non si segnala", () => {
    const descrizione = casella("descrizione");
    SistemazioneFoto.conCsf001Sospesa(() => {
        SistemazioneFoto.safeFitToContent(descrizione);
        descrizione.overflows = false;
    });
    assert.strictEqual(csf001().length, 0);
});

test("una casella cancellata nel frattempo non si segnala", () => {
    const descrizione = casella("descrizione");
    SistemazioneFoto.conCsf001Sospesa(() => {
        SistemazioneFoto.safeFitToContent(descrizione);
        descrizione.isValid = false;
    });
    assert.strictEqual(csf001().length, 0);
});

test("le sospensioni annidate segnalano solo alla chiusura dell'ultima", () => {
    const descrizione = casella("descrizione");
    const prezzo = casella("prezzo_offerta");
    SistemazioneFoto.conCsf001Sospesa(() => {
        SistemazioneFoto.conCsf001Sospesa(() => SistemazioneFoto.safeFitToContent(descrizione));
        assert.strictEqual(csf001().length, 0, "la sospensione esterna e' ancora aperta");
        SistemazioneFoto.safeFitToContent(prezzo);
    });
    assert.deepStrictEqual(csf001().map(m => /il TextFrame (\S+)/.exec(m.testo)[1]).sort(), ["descrizione", "prezzo_offerta"]);
});

test("se l'operazione lancia la sospensione si chiude e la casella ancora in overflow si segnala", () => {
    const descrizione = casella("descrizione");
    assert.throws(() => SistemazioneFoto.conCsf001Sospesa(() => {
        SistemazioneFoto.safeFitToContent(descrizione);
        throw new Error("rotto a meta'");
    }), /rotto a meta'/);
    assert.strictEqual(SistemazioneFoto.csf001Sospensioni, 0);
    assert.strictEqual(csf001().length, 1);
    SistemazioneFoto.safeFitToContent(casella("altra"));
    assert.strictEqual(csf001().length, 2, "dopo, la CSF-001 si segnala di nuovo subito");
});

function fixFotoCheSiRompe(ingresso, argomenti) {
    const descrizione = casella("descrizione");
    const originale = SistemazioneFoto.conReferenza;
    SistemazioneFoto.conReferenza = function () {
        SistemazioneFoto.safeFitToContent(descrizione);
        SistemazioneFoto.safeFitToContent(descrizione);
        throw new Error("rotto a meta'");
    };
    try {
        assert.throws(() => SistemazioneFoto[ingresso](...argomenti), /rotto a meta'/);
    }
    finally {
        SistemazioneFoto.conReferenza = originale;
    }
    assert.strictEqual(SistemazioneFoto.csf001Sospensioni, 0);
    assert.strictEqual(csf001().length, 1, "una sola CSF-001, alla chiusura");
}

test("il fix foto dal box sospende la CSF-001 e la chiude anche se si interrompe", () => {
    fixFotoCheSiRompe("sistemaFotoDelBox", [{}, null]);
});

test("il fix foto all'impaginazione sospende la CSF-001 e la chiude anche se si interrompe", () => {
    fixFotoCheSiRompe("sistemaFotoAllImpaginazione", [{}, null, 1]);
});

test("sorgente: l'impaginazione apre una sola sospensione attorno al reflow della descrizione e al fix foto", () => {
    const indexNew = leggiFileDelPlugin("indexNew.js");
    const inizio = indexNew.indexOf("SistemazioneFoto.conCsf001Sospesa(() => {");
    assert.ok(inizio > 0, "sospensione in componiBoxCss");
    const blocco = indexNew.slice(inizio, indexNew.indexOf("\n    });", inizio));
    assert.ok(blocco.indexOf("CssFramework.reflowTextFrameAvoidConflicts(") > 0, "reflow dentro");
    assert.ok(blocco.indexOf("SistemazioneFoto.sistemaFotoAllImpaginazione(") > 0, "fix foto dentro");
});

// --- applyOverflowFix ---

function corpoFunzione(testo, intestazione) {
    const inizio = testo.indexOf(intestazione);
    assert.notStrictEqual(inizio, -1, `${intestazione} non trovata: il test va aggiornato`);
    let livello = 0;
    let aperta = false;
    for (let i = inizio; i < testo.length; i++) {
        if (testo[i] === "{") { livello++; aperta = true; }
        else if (testo[i] === "}") { livello--; }
        if (aperta && livello === 0) {
            return testo.substring(inizio, i + 1);
        }
    }
    assert.fail(`corpo di ${intestazione} non delimitato`);
}

const pluginMiddlewareFinto = {
    //come campiSoggettiAOverflow di Edro21 per prezzo_offerta: 3 mm a sinistra
    getOverflowsInstruction: () => [0, -3, 0, 0]
};
const applyOverflowFix = new Function("pluginMiddleware", "TestoTag", "SistemazioneFoto",
    "return " + corpoFunzione(leggiFileDelPlugin("indexNew.js"), "function applyOverflowFix("))(pluginMiddlewareFinto, TestoTag, SistemazioneFoto);

test("applyOverflowFix: il prezzo ruotato del BOX101 non si allarga e si segnala con la CSF-001", () => {
    const rectPrezzi = { constructorName: "TextFrame", rotationAngle: 5, parent: { constructorName: "Group", rotationAngle: 0, parent: spread } };
    const carattere = { constructorName: "Character", parentTextFrames: [rectPrezzi] };
    const gruppoPrezzo = { constructorName: "Group", rotationAngle: 5, parent: carattere };
    const prezzo = casella("prezzo_offerta", { rotazione: 5, assoluta: 0, parent: gruppoPrezzo });
    applyOverflowFix([0, 0, 200, 200], prezzo);
    assert.strictEqual(prezzo.scritture, 0, "la cornice della casella ruotata non si riscrive");
    assert.strictEqual(csf001().length, 1);
    assert.match(csf001()[0].testo, /prezzo_offerta è in overflow, la casella è ruotata e non si allarga/);
});

test("applyOverflowFix: una casella dritta si allarga come prima", () => {
    const prezzo = casella("prezzo_offerta");
    let passi = 0;
    Object.defineProperty(prezzo, "overflows", { get() { return passi++ < 2; } });
    applyOverflowFix([0, 0, 200, 200], prezzo);
    assert.ok(prezzo.scritture > 0);
    assert.ok(prezzo.misure[1] < 20, "il lato sinistro si e' allargato: " + prezzo.misure[1]);
    assert.strictEqual(csf001().length, 0);
});

// --- getRealBounds su un elemento cancellato ---

test("getRealBounds: un elemento cancellato vale undefined, senza leggerne altro", () => {
    const cancellato = { isValid: false };
    Object.defineProperty(cancellato, "constructorName", { get() { throw new Error("Object is invalid"); } });
    assert.strictEqual(CssFramework.getRealBounds(cancellato), undefined);
    assert.strictEqual(CssFramework.getRealBounds(null), undefined);
});

test("getRealBounds: in un gruppo un figlio cancellato non entra nella misura", () => {
    const cancellato = { isValid: false };
    const rettangolo = { constructorName: "Rectangle", geometricBounds: [5, 6, 7, 8] };
    const figli = [cancellato, rettangolo];
    const gruppo = { constructorName: "Group", pageItems: { length: 2, item: (j) => figli[j] } };
    assert.deepStrictEqual(CssFramework.getRealBounds(gruppo), [5, 6, 7, 8]);
});

// --- ripristinaFit ---

test("ripristinaFit riscrive solo le caselle che si sono mosse", () => {
    const ferma = casella("ferma");
    const mossa = casella("mossa");
    mossa.misure = [11, 25, 29, 120];
    mossa.scritture = 0;
    SistemazioneFoto.ripristinaFit([
        { object: ferma, originalBounds: [10, 20, 30, 120.00001] },
        { object: mossa, originalBounds: [10, 20, 30, 120] }
    ]);
    assert.strictEqual(ferma.scritture, 0);
    assert.strictEqual(mossa.scritture, 1);
    assert.deepStrictEqual(mossa.geometricBounds, [10, 20, 30, 120]);
});

// --- ridimensionamento: overflow sull'elemento stesso ---

test("sorgente: il ridimensionamento corregge l'overflow sull'elemento stesso", () => {
    const css = leggiFileDelPlugin("CssFramework.js");
    assert.ok(css.indexOf("applyOverflowFix(boxInGrigliaBounds, item)") > 0);
});
