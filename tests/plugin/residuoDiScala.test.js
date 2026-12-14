/*
 * IST-589: il residuo di scala del Fix referenza.
 *
 * Il fix riporta il box ingrandito dall'operatore alle proporzioni di prima, e InDesign lascia nelle
 * misure un resto. Misurato sul BOX107 di Edro21 ingrandito in verticale: il campo_offerta_KgL_sconto
 * tornava alto 3,8982596641 mm invece di 3,8982597835 (11,05 pt) e, col testo al limite, andava in
 * overflow. TestoTag.togliResiduoDiScala fa crescere la casella del niente che serve.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");

//testoTag.js usa Utility come globale solo in altre funzioni.
const TestoTag = require("../../plugin/testoTag.js");

const vicino = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " invece di " + b);

test("boundsSenzaResiduo porta altezza e larghezza al millesimo superiore, con l'angolo in alto a sinistra fermo", () => {
    const b = TestoTag.boundsSenzaResiduo([105.11, 104, 105.11 + 3.8982596641307055, 104 + 35.000003181410534]);
    vicino(b[0], 105.11);
    vicino(b[1], 104);
    vicino(b[2] - b[0], 3.899);
    vicino(b[3] - b[1], 35.001);
});

test("boundsSenzaResiduo lascia com'e' una misura gia' al passo e non rimpicciolisce mai", () => {
    const esatta = TestoTag.boundsSenzaResiduo([0, 0, 3.899, 35]);
    vicino(esatta[2], 3.899);
    vicino(esatta[3], 35);
    for (const misura of [0.0004, 1.2345678, 10, 69.99999999]) {
        const b = TestoTag.boundsSenzaResiduo([0, 0, misura, misura]);
        assert.ok(b[2] >= misura && b[3] >= misura, "rimpicciolita: " + misura);
        assert.ok(b[2] - misura <= 0.001 + 1e-12, "cresciuta troppo: " + misura);
    }
});

//Una casella finta: va in overflow finche' e' piu' bassa di altezzaNecessaria.
function casella(altezza, altezzaNecessaria, proprieta = {}) {
    const scritte = [];
    let bounds = [10, 10, 10 + altezza, 45];
    return Object.assign({
        constructorName: "TextFrame",
        label: "campo_offerta_KgL_sconto",
        rotationAngle: 0,
        absoluteRotationAngle: 0,
        parent: { constructorName: "Spread" },
        scritte: scritte,
        get geometricBounds() { return bounds; },
        set geometricBounds(nuovi) { scritte.push(nuovi); bounds = nuovi; },
        get overflows() { return bounds[2] - bounds[0] < altezzaNecessaria; }
    }, proprieta);
}

test("una casella in overflow per un residuo cresce e l'overflow sparisce", () => {
    const kgl = casella(3.8982596641307055, 3.898259783453341);

    assert.strictEqual(TestoTag.togliResiduoDiScala(kgl), true);
    assert.strictEqual(kgl.overflows, false);
    assert.strictEqual(kgl.scritte.length, 1);
    vicino(kgl.geometricBounds[0], 10);
});

test("una casella il cui testo non ci sta davvero torna esattamente com'era", () => {
    const piena = casella(3.89, 5);

    assert.strictEqual(TestoTag.togliResiduoDiScala(piena), false);
    assert.deepStrictEqual(piena.geometricBounds, [10, 10, 13.89, 45]);
    assert.strictEqual(piena.overflows, true);
});

test("non si toccano le caselle senza overflow, quelle ruotate e gli elementi che non sono caselle di testo", () => {
    const giusta = casella(4, 3.9);
    const ruotata = casella(3.8982596641307055, 3.898259783453341, { rotationAngle: 5 });
    const nelGruppoRuotato = casella(3.8982596641307055, 3.898259783453341, { parent: { constructorName: "Group", rotationAngle: 5, parent: { constructorName: "Spread" } } });
    const immagine = casella(3.8982596641307055, 3.898259783453341, { constructorName: "Rectangle" });

    for (const el of [giusta, ruotata, nelGruppoRuotato, immagine, null]) {
        assert.strictEqual(TestoTag.togliResiduoDiScala(el), false);
        if (el != null) {
            assert.strictEqual(el.scritte.length, 0);
        }
    }
});

test("se la casella non si lascia misurare non lancia", () => {
    const rotta = { constructorName: "TextFrame", label: "x", get overflows() { throw new Error("Object is invalid"); } };
    const errori = [];
    const originale = console.error;
    console.error = (m) => errori.push(m);
    try {
        assert.strictEqual(TestoTag.togliResiduoDiScala(rotta), false);
    }
    finally {
        console.error = originale;
    }
    assert.ok(errori[0].startsWith("Code TTG-02"));
});
