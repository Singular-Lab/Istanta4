/*
 * TASK-8f2542b7: il suffisso [visibile] nelle condizioni sugli elementi del CssFramework.
 *
 * elementiDaTrovare / elementiDaNonTrovare contano un elemento nascosto come presente: e' la regola di
 * sempre e resta tale, perche' i campi vuoti restano nascosti per un tratto della composizione prima di
 * essere rimossi e le condizioni collaudate la danno per scontata. Con [visibile], anche insieme a
 * [exist], contano solo gli elementi visibili.
 *
 * Esecuzione: node --test tests/plugin/condizioniElementiVisibili.test.js
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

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

/// La mappa del box come la costruisce creaMappaturaBoxOriginale: etichetta -> { item, eliminato }.
function mappa(voci) {
    const esito = {};
    Object.keys(voci).forEach(etichetta => {
        const v = voci[etichetta];
        esito[etichetta] = { label: etichetta, eliminato: v.eliminato === true, item: { isValid: true, visible: v.visibile !== false } };
    });
    return esito;
}

const vera = (m, condizione) => CssFramework.checkCondition(m, {}, condizione, null);

test("un logo nascosto conta come presente senza il suffisso, e non conta con [visibile]", () => {
    const m = mappa({ "foto_extra$Logo_BDP$tipo_3": { visibile: false }, base: {} });

    assert.strictEqual(vera(m, { elementiDaTrovare: ["*Logo_BDP*"] }), true);
    assert.strictEqual(vera(m, { elementiDaTrovare: ["*Logo_BDP*[visibile]"] }), false);
    assert.strictEqual(vera(m, { elementiDaTrovare: ["*Logo_BDP*[VISIBILE]"] }), false, "il suffisso non distingue le maiuscole");
    assert.strictEqual(vera(m, { elementiDaTrovare: ["base[visibile]"] }), true);
});

test("elementi da non trovare: un campo vuoto ancora nascosto blocca la condizione solo senza il suffisso", () => {
    const m = mappa({ sottocosto: { visibile: false } });

    assert.strictEqual(vera(m, { elementiDaNonTrovare: ["sottocosto"] }), false);
    assert.strictEqual(vera(m, { elementiDaNonTrovare: ["sottocosto[visibile]"] }), true);
    //un elemento eliminato non c'e' in nessun caso
    assert.strictEqual(vera(mappa({ sottocosto: { eliminato: true } }), { elementiDaNonTrovare: ["sottocosto[visibile]"] }), true);
});

test("[visibile] si combina con [exist] in qualunque ordine", () => {
    const senzaCampo = mappa({ base: {} });
    const nascosto = mappa({ sottocosto: { visibile: false } });

    ["sottocosto[exist][visibile]", "sottocosto[visibile][exist]"].forEach(etichetta => {
        //[exist]: se il modello non ha mai avuto il campo la condizione e' falsa, come con il solo [exist]
        assert.strictEqual(vera(senzaCampo, { elementiDaNonTrovare: [etichetta] }), false, etichetta);
        assert.strictEqual(vera(nascosto, { elementiDaNonTrovare: [etichetta] }), true, etichetta);
    });
    assert.strictEqual(vera(senzaCampo, { elementiDaNonTrovare: ["sottocosto[exist]"] }), false);
});

test("i suffissi non fanno parte del nome confrontato con le etichette", () => {
    assert.deepStrictEqual(CssFramework.parseGroupSpec("sottocosto[exist][visibile]"),
        { raw: "sottocosto[exist][visibile]", name: "sottocosto", mustExist: true, soloVisibili: true });
    assert.deepStrictEqual(CssFramework.parseGroupSpec("sottocosto"),
        { raw: "sottocosto", name: "sottocosto", mustExist: false, soloVisibili: false });
    ["*Logo_BDP*[visibile]", "*Logo_BDP*[itemLink]", "*Logo_BDP*[exist]", "*Logo_BDP*[itemLink][visibile]"].forEach(etichetta =>
        assert.strictEqual(CssFramework.makeRegexFromGroupName(etichetta).test("foto_extra$Logo_BDP$tipo_3"), true, etichetta));
});

test("i CssFramework dei clienti non usano gia' [visibile]: nessuna condizione cambia significato", () => {
    const radice = path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source");
    fs.readdirSync(radice).forEach(cliente => {
        const file = path.join(radice, cliente, "SourceFrameworkCss.json");
        if (fs.existsSync(file)) {
            assert.doesNotMatch(fs.readFileSync(file, "utf8"), /\[visibile\]/i, cliente);
        }
    });
});
