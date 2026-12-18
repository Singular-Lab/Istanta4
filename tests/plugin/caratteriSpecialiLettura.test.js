/*
 * TASK-8494bdb7: i caratteri speciali di InDesign letti dal box.
 *
 * componiStringTagFromInndTextFrame legge il campo carattere per carattere. Un carattere speciale
 * (l'apostrofo, le virgolette, il pallino, il grado) letto da solo arriva con il suo nome, e il nome
 * finiva nella descrizione esportata: in Correggo4 si e' visto «DIMMIDISISINGLE_STRAIGHT_QUOTE».
 * Ora il nome torna carattere con la tabella di Utility; l'a capo forzato resta FORCED_LINE_BREAK,
 * che e' come Correggo4 lo riconosce (I20-1151) e come torna nel box (I20-1233).
 *
 * Esecuzione: node --test tests/plugin/caratteriSpecialiLettura.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");

//utility.js chiede InDesign: sotto Node gli si da' un finto, la tabella dei caratteri e' JavaScript.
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

globalThis.Utility = caricaUtility();
const TestoTag = require("../../plugin/testoTag.js");

//Un valore come quelli dell'enumerazione SpecialCharacters: non e' una stringa, e scritto in un
//testo diventa il suo nome.
function speciale(nome) {
    return { valueOf: () => nome, toString: () => nome };
}

//Un finto campo di InDesign: un elemento per carattere, { contents, stile }.
function campo(caratteri) {
    return {
        characters: {
            length: caratteri.length,
            item: (i) => ({
                contents: caratteri[i].contents,
                appliedCharacterStyle: { name: caratteri[i].stile }
            })
        }
    };
}

function lettere(testo, stile) {
    return Array.from(testo).map(c => ({ contents: c, stile: stile }));
}

test("TASK-8494bdb7: l'apostrofo speciale arriva a Correggo come apostrofo, non come SINGLE_STRAIGHT_QUOTE", () => {
    const tf = campo(lettere("DIMMIDISI", "DESCRIZIONE_TITOLO")
        .concat([{ contents: speciale("SINGLE_STRAIGHT_QUOTE"), stile: "DESCRIZIONE_TITOLO" }])
        .concat(lettere(" 70 G", "DESCRIZIONE_GRAMMATURA")));

    const testo = TestoTag.componiStringTagFromInndTextFrame(tf);

    assert.strictEqual(testo,
        "<DESCRIZIONE_TITOLO>DIMMIDISI'</DESCRIZIONE_TITOLO><DESCRIZIONE_GRAMMATURA> 70 G</DESCRIZIONE_GRAMMATURA>");
    assert.doesNotMatch(testo, /SINGLE_STRAIGHT_QUOTE/);
});

test("TASK-8494bdb7: anche gli altri caratteri speciali della tabella arrivano come caratteri", () => {
    const attesi = {
        SINGLE_LEFT_QUOTE: "'",
        SINGLE_RIGHT_QUOTE: "'",
        SINGLE_STRAIGHT_QUOTE: "'",
        DOUBLE_LEFT_QUOTE: "\"",
        DOUBLE_RIGHT_QUOTE: "\"",
        DOUBLE_STRAIGHT_QUOTE: "\"",
        BULLET_CHARACTER: "•",
        DEGREE_SYMBOL: "°"
    };

    Object.keys(attesi).forEach(nome => {
        const tf = campo([{ contents: "A", stile: "S" }, { contents: speciale(nome), stile: "S" }, { contents: "B", stile: "S" }]);
        assert.strictEqual(TestoTag.componiStringTagFromInndTextFrame(tf), "<S>A" + attesi[nome] + "B</S>", nome);
    });
});

test("TASK-8494bdb7: il nome arrivato gia' come testo si converte allo stesso modo", () => {
    assert.strictEqual(TestoTag.testoDelCarattere("SINGLE_STRAIGHT_QUOTE"), "'");
    assert.strictEqual(TestoTag.testoDelCarattere("DEGREE_SYMBOL"), "°");
});

test("TASK-8494bdb7: l'a capo forzato resta FORCED_LINE_BREAK, come lo aspetta Correggo4", () => {
    const tf = campo(lettere("MELE", "DESCRIZIONE_BRAND")
        .concat([{ contents: speciale("FORCED_LINE_BREAK"), stile: "DESCRIZIONE_BRAND" }])
        .concat(lettere("COOP", "DESCRIZIONE_BRAND")));

    assert.strictEqual(TestoTag.componiStringTagFromInndTextFrame(tf),
        "<DESCRIZIONE_BRAND>MELEFORCED_LINE_BREAKCOOP</DESCRIZIONE_BRAND>");
});

test("TASK-8494bdb7: il testo normale resta com'era, apostrofi tipografici e a capo compresi", () => {
    const tf = campo(lettere("L’OLIO", "A").concat(lettere("\r", "A")).concat(lettere("1 L", "B")));

    assert.strictEqual(TestoTag.componiStringTagFromInndTextFrame(tf), "<A>L’OLIO\r</A><B>1 L</B>");
    assert.strictEqual(TestoTag.testoDelCarattere("'"), "'");
    assert.strictEqual(TestoTag.testoDelCarattere(""), "");
});
