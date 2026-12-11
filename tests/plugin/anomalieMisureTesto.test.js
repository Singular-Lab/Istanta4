/*
 * TASK-0e68bed7: le anomalie delle misure del testo emerse dalla pulizia di TASK-3a27d4d9.
 *
 * - getBoundsLine (reflow della descrizione PoP) misura la riga come i conflitti fra elementi: linea di
 *   base meno ascendente e piu' discendente. Prima toglieva anche il corpo del carattere, in punti, da
 *   misure in millimetri: nel BOX101 di Edro21 una riga a corpo 9 saliva di 9 mm invece di circa 3.
 * - getSubstringBoundsAndWidth restituisce null, non 0, quando non c'e' niente da misurare.
 * - Il reflow: allineamento illeggibile, ripristino che rimette lo spazio dopo la parola, limite al ciclo
 *   esterno. Il reflow lavora sul DOM di InDesign: qui si controlla il sorgente.
 * - Una casella ruotata (lei o un contenitore) non si stringe per rientrare nel box ne' per staccarsi da
 *   un elemento, e getRealBounds non ne riscrive la cornice: su una ruotata la riscrittura ne cambia forma
 *   e margine interno.
 *
 * CssFramework.js fa require('indesign'): si carica con un indesign vuoto; Utility e messaggioUtente sono
 * globali del Plugin e qui se ne danno di finti.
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

const sorgente = leggiFileDelPlugin("CssFramework.js");

const vicino = (a, b, tolleranza = 1e-6) => Math.abs(a - b) < tolleranza;

/// Il corpo di una funzione del sorgente, dalla sua dichiarazione alla successiva dello stesso livello.
function corpoDi(dichiarazione, fine) {
    const inizio = sorgente.indexOf(dichiarazione);
    assert.ok(inizio > 0, "non trovata: " + dichiarazione);
    const termine = sorgente.indexOf(fine, inizio + dichiarazione.length);
    assert.ok(termine > inizio, "fine non trovata: " + fine);
    return sorgente.slice(inizio, termine);
}

//Una casella di testo finta: tiene i bounds e conta le scritture; rotationAngle e absoluteRotationAngle
//come li riporta InDesign (nel BOX101 rect_prezzi 5 e 5, il prezzo ancorato dentro 5 e 0).
class Casella {
    constructor(bounds, rotazione = 0, assoluta = rotazione) {
        this.constructorName = "TextFrame";
        this.label = "casella";
        this.isInvalid = false;
        this.isValid = true;
        this.rotationAngle = rotazione;
        this.absoluteRotationAngle = assoluta;
        this.textFramePreferences = { insetSpacing: [0, 0.5, 0, 0.5] };
        this.properties = { overflows: false };
        this.misure = [...bounds];
        this.scritture = 0;
        this.righe = [];
    }
    get geometricBounds() { return [...this.misure]; }
    set geometricBounds(b) { this.scritture++; this.misure = [...b]; }
    get lines() {
        const righe = this.righe;
        return { length: righe.length, everyItem: () => ({ getElements: () => righe }) };
    }
}

const DESTRO = CssFramework.latiGriglia.find(l => !l.verticale && !l.minimo);

// --- getBoundsLine ---

test("getBoundsLine: la riga del BOX101 a corpo 9 va dalla linea di base meno l'ascendente alla linea di base piu' il discendente", () => {
    const riga = { constructorName: "Line", baseline: 82.988, ascent: 3.334, descent: 1.111, horizontalOffset: 314, endHorizontalOffset: 340, pointSize: 9 };
    const b = CssFramework.getBoundsLine(riga);
    assert.ok(vicino(b[0], 79.654), "alto " + b[0] + " (prima 70,654: il corpo 9 tolto come mm)");
    assert.ok(vicino(b[2], 84.099), "basso " + b[2]);
    assert.strictEqual(b[1], 314);
    assert.strictEqual(b[3], 340);
});

test("getBoundsLine: e' il rettangolo dei conflitti fra elementi", () => {
    const riga = { constructorName: "Line", baseline: 88.632, ascent: 2.408, descent: 0.803, horizontalOffset: 1, endHorizontalOffset: 9 };
    const regole = require("../../plugin/cssFramework/regoleConflitti.js");
    assert.deepStrictEqual(CssFramework.getBoundsLine(riga), regole.rettangoloDiRiga(88.632, 2.408, 0.803, 1, 9));
});

test("getBoundsLine: null su cio' che non e' una riga, senza errori", () => {
    assert.strictEqual(CssFramework.getBoundsLine({ constructorName: "Text", baseline: 1, ascent: 1, descent: 1 }), null);
    assert.strictEqual(CssFramework.getBoundsLine(null), null);
});

// --- getSubstringBoundsAndWidth ---

function rigaDiCaratteri(testi) {
    const caratteri = testi.map((t, i) => ({ contents: t, horizontalOffset: i * 2, endHorizontalOffset: i * 2 + 2 }));
    return { characters: { length: caratteri.length, item: (i) => caratteri[i] } };
}

test("getSubstringBoundsAndWidth: misura un tratto di riga come prima", () => {
    assert.deepStrictEqual(CssFramework.getSubstringBoundsAndWidth(rigaDiCaratteri(["c", "a", "s", "a", " "]), 0, 3), [0, 8, 8]);
});

test("getSubstringBoundsAndWidth: null, non 0, su una riga vuota o sul solo a capo", () => {
    assert.strictEqual(CssFramework.getSubstringBoundsAndWidth(rigaDiCaratteri([]), 0, 0), null);
    assert.strictEqual(CssFramework.getSubstringBoundsAndWidth(rigaDiCaratteri(["\r"]), 0, 0), null);
});

// --- reflow (sorgente) ---

const REFLOW = corpoDi("    reflowTextFrameAvoidConflicts(", "\n    /// Scende dentro i gruppi fino agli elementi foglia.");

test("reflow: canPullFirstWordUp non sposta la parola se riga, parola o allineamento non si leggono", () => {
    const funzione = REFLOW.slice(REFLOW.indexOf("function canPullFirstWordUp("), REFLOW.indexOf("// fallback conservativo"));
    assert.ok(/if \(prevB == null\) return false;/.test(funzione), "riga non misurabile");
    assert.ok(/if \(w == null\) return false;/.test(funzione), "parola non misurabile");
    const controllo = funzione.indexOf("if (just == null) return false;");
    const conversione = funzione.indexOf("just = just.toString();");
    assert.ok(controllo > 0 && controllo < conversione, "il null dell'allineamento va controllato prima di toString");
});

test("reflow: cio' che non e' una riga si salta nei conflitti e non tocca niente", () => {
    const conflitti = REFLOW.slice(REFLOW.indexOf("function getConflictingItems("));
    assert.ok(/if \(lb == null\) continue;/.test(conflitti), "getConflictingItems");
    const tocca = REFLOW.slice(REFLOW.indexOf("function lineTouchesItemHorizontally("));
    assert.ok(/if \(lineBounds == null\) return false;/.test(tocca.slice(0, tocca.indexOf("var overlapX"))), "lineTouchesItemHorizontally");
});

test("reflow: il ripristino di un tentativo fallito rimette lo spazio dopo la parola", () => {
    const tentativo = REFLOW.slice(REFLOW.indexOf("// --- TENTATIVO: sposta solo la prima parola ---") - 600, REFLOW.indexOf("br.contents = \" \";"));
    assert.ok(/var dopoLaParola = /.test(tentativo), "parola e carattere seguente si leggono prima del tentativo");
    const ripristino = REFLOW.slice(REFLOW.indexOf("// --- ROLLBACK ---"), REFLOW.indexOf("if (!changedThisPass) break;"));
    assert.ok(/rimettiDopoLaParola\(/.test(ripristino), ripristino);
    const rimetti = REFLOW.slice(REFLOW.indexOf("function rimettiDopoLaParola("), REFLOW.indexOf("var madeAnyChange = false;"));
    assert.ok(/insertionPoints\.item\(wEnd\)\.contents = dopoLaParola/.test(rimetti), rimetti);
});

test("reflow: il ciclo esterno ha un limite di passate", () => {
    assert.ok(/var MAX_OUTER_PASSES = \d+;/.test(REFLOW));
    const ciclo = REFLOW.slice(REFLOW.indexOf("while (true) {"), REFLOW.indexOf("var mainIter = 0;"));
    assert.ok(/MAX_OUTER_PASSES[\s\S]*return false;/.test(ciclo), ciclo);
});

// --- caselle ruotate ---

test("stringiTestoAlLimite: una casella ruotata che esce non si stringe e la cornice non si riscrive", () => {
    const casella = new Casella([71.071, 347.074, 95.331, 371.446], 5);
    assert.strictEqual(CssFramework.stringiTestoAlLimite(casella, 370, DESTRO), false);
    assert.strictEqual(casella.scritture, 0);
    assert.deepStrictEqual(casella.geometricBounds, [71.071, 347.074, 95.331, 371.446]);
});

test("stringiTestoAlLimite: anche dentro un contenitore ruotato (angolo assoluto 0) e arrivata come elemento generico", () => {
    const vera = new Casella([76.214, 347.566, 93.021, 371.54], 5, 0);
    const generica = { constructorName: "PageItem", geometricBounds: vera.geometricBounds, getElements: () => [vera] };
    assert.strictEqual(CssFramework.stringiTestoAlLimite(generica, 370, DESTRO), false);
    assert.strictEqual(vera.scritture, 0);
});

test("stringiTestoAlLimite: una casella dritta si stringe fino al limite come prima", () => {
    const casella = new Casella([10, 20, 30, 120]);
    assert.strictEqual(CssFramework.stringiTestoAlLimite(casella, 110, DESTRO), true);
    assert.deepStrictEqual(casella.geometricBounds, [10, 20, 30, 110]);
});

function testoEElementoChesiToccano(rotazione) {
    const riquadro = new Casella([10, 10, 30, 60], rotazione);
    riquadro.righe = [{ baseline: 15, ascent: 3, descent: 1, horizontalOffset: 11, endHorizontalOffset: 59 }];
    const box = { geometricBounds: [0, 0, 100, 100] };
    const testo = { item: riquadro, label: "descrizione", key: "descrizione" };
    const elemento = { item: { geometricBounds: [11, 50, 14, 58] }, label: "LBL_quantitativi", key: "LBL_quantitativi" };
    return { box, testo, elemento, riquadro };
}

test("staccaTestoDaElemento: una casella ruotata che tocca l'elemento resta com'e'", () => {
    const { box, testo, elemento, riquadro } = testoEElementoChesiToccano(5);
    assert.strictEqual(CssFramework.staccaTestoDaElemento(box, testo, elemento, 1), false);
    assert.strictEqual(riquadro.scritture, 0);
});

test("staccaTestoDaElemento: una casella dritta che tocca l'elemento si restringe come prima", () => {
    const { box, testo, elemento, riquadro } = testoEElementoChesiToccano(0);
    CssFramework.staccaTestoDaElemento(box, testo, elemento, 1);
    assert.ok(riquadro.scritture > 0, "la casella dritta si restringe");
});

// --- getRealBounds ---

test("getRealBounds: su una casella ruotata il fit non parte e la cornice non si riscrive; la misura e' quella di prima", () => {
    //il fit vero (SistemazioneFoto.safeFitToContent) salta le caselle con rotationAngle diverso da 0
    const casella = new Casella([71.071, 347.074, 95.331, 371.446], 5);
    casella.textFramePreferences.insetSpacing = 0.5;
    casella.righe = [{ horizontalOffset: 350.544, endHorizontalOffset: 369.476 }];
    const misura = CssFramework.getRealBounds(casella);
    assert.strictEqual(casella.scritture, 0);
    //misurata in InDesign sul BOX101: [71.071, 350.044, 95.331, 369.976]
    assert.ok(vicino(misura[1], 350.044) && vicino(misura[3], 369.976) && misura[0] == 71.071 && misura[2] == 95.331, JSON.stringify(misura));
});

function conFit(cambia, fn) {
    const originale = CssFramework.safeFitToContent;
    CssFramework.safeFitToContent = function (casella) {
        if (cambia) {
            const b = casella.geometricBounds;
            casella.geometricBounds = [b[0] + 1, b[1] + 5, b[2] - 1, b[3]];
        }
    };
    try {
        return fn();
    }
    finally {
        CssFramework.safeFitToContent = originale;
    }
}

test("getRealBounds: se il fit non cambia niente la cornice non si riscrive", () => {
    conFit(false, () => {
        const casella = new Casella([10, 20, 30, 120]);
        casella.righe = [{ horizontalOffset: 30, endHorizontalOffset: 100 }];
        CssFramework.getRealBounds(casella);
        assert.strictEqual(casella.scritture, 0);
    });
});

test("getRealBounds: se il fit cambia la cornice, la cornice torna com'era", () => {
    conFit(true, () => {
        const casella = new Casella([10, 20, 30, 120]);
        casella.righe = [{ horizontalOffset: 30, endHorizontalOffset: 100 }];
        const misura = CssFramework.getRealBounds(casella);
        assert.deepStrictEqual(casella.geometricBounds, [10, 20, 30, 120]);
        //alto e basso della casella adattata, lati dalle righe piu' il margine: come prima
        assert.deepStrictEqual(misura, [11, 29.5, 29, 100.5]);
    });
});
