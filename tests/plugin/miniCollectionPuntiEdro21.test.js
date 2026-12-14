/*
 * TASK-12cf863c: la mini collection a soli punti nel BOX114 di Edro21 (PUNTI_minicoll, PUNTI_KgL_minicoll,
 * PUNTI_MULTI_minicoll, PUNTI_MULTI_KgL_minicoll): LBL_Titolari lo toglie Istanta; la descrizione va
 * nell'angolo in alto a sinistra, a distanza 0, con i paragrafi a sinistra e il testo in alto. Per
 * l'allineamento del testo serve una regola nuova del CssFramework, allineamentiTesto, accanto a
 * stiliOggetto e rimozioni: nei box del format nuovo le azioni del custom.js sono spente.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const { leggiFileDelPlugin } = require("./fileDelPlugin");
const fs = require("node:fs");
const path = require("node:path");

const Justification = { LEFT_ALIGN: "LEFT_ALIGN", CENTER_ALIGN: "CENTER_ALIGN", RIGHT_ALIGN: "RIGHT_ALIGN" };
const VerticalJustification = { TOP_ALIGN: "TOP_ALIGN", CENTER_ALIGN: "CENTER_ALIGN", BOTTOM_ALIGN: "BOTTOM_ALIGN" };
const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    if (richiesta === "indesign") {
        return { Justification, VerticalJustification };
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
const stiliERimozioni = require("../../plugin/cssFramework/stiliERimozioni.js");
const sovrastrutture = require("../../plugin/cssFramework/sovrastrutture.js");

const MECCANICHE = ["PUNTI_minicoll", "PUNTI_KgL_minicoll", "PUNTI_MULTI_minicoll", "PUNTI_MULTI_KgL_minicoll"];

// --- la regola allineamentiTesto ---

test("allineamentiTesto: si legge con i due allineamenti, senza maiuscole ne' spazi", () => {
    const [regola] = stiliERimozioni.regoleDelBox([{ allineamentiTesto: [{ nomeGruppo: "d", elementi: [" descrizione "], orizzontale: " Sinistra", verticale: "ALTO " }] }], "allineamentiTesto");
    assert.deepStrictEqual(regola, { nomeGruppo: "d", elementi: ["descrizione"], orizzontale: "sinistra", verticale: "alto", listSetCondizioni: null });
});

test("allineamentiTesto: un valore non riconosciuto vale come assente, e senza allineamenti o elementi la regola si scarta", () => {
    const leggi = r => stiliERimozioni.normalizzaAllineamentoTesto(r);
    assert.deepStrictEqual(leggi({ elementi: ["descrizione"], orizzontale: "giustificato", verticale: "basso" }),
        { nomeGruppo: "", elementi: ["descrizione"], orizzontale: null, verticale: "basso", listSetCondizioni: null });
    assert.strictEqual(leggi({ elementi: ["descrizione"], orizzontale: "giustificato" }), null);
    assert.strictEqual(leggi({ elementi: [], orizzontale: "sinistra" }), null);
    assert.strictEqual(leggi(null), null);
});

test("allineamentiTesto: una voce piu' specifica sostituisce la regola omonima", () => {
    const generale = { allineamentiTesto: [{ nomeGruppo: "d", elementi: ["descrizione"], orizzontale: "destra" }] };
    const delBox = { allineamentiTesto: [{ nomeGruppo: "d", elementi: ["descrizione"], orizzontale: "sinistra" }] };
    const regole = stiliERimozioni.regoleDelBox([generale, delBox], "allineamentiTesto");
    assert.strictEqual(regole.length, 1);
    assert.strictEqual(regole[0].orizzontale, "sinistra");
});

function casella(justification = "RIGHT_ALIGN", verticale = "BOTTOM_ALIGN") {
    const paragrafi = { justification };
    return {
        label: "descrizione",
        constructor: { name: "TextFrame" },
        constructorName: "TextFrame",
        paragrafi,
        paragraphs: { everyItem: () => paragrafi },
        textFramePreferences: { verticalJustification: verticale }
    };
}

test("allineaTestoDellaCasella: paragrafi a sinistra e testo in alto", () => {
    const c = casella();
    CssFramework.allineaTestoDellaCasella(c, { nomeGruppo: "d", orizzontale: "sinistra", verticale: "alto" });
    assert.strictEqual(c.paragrafi.justification, "LEFT_ALIGN");
    assert.strictEqual(c.textFramePreferences.verticalJustification, "TOP_ALIGN");
});

test("allineaTestoDellaCasella: quello che la regola non dice resta com'e'", () => {
    const c = casella();
    CssFramework.allineaTestoDellaCasella(c, { nomeGruppo: "d", orizzontale: "centro", verticale: null });
    assert.strictEqual(c.paragrafi.justification, "CENTER_ALIGN");
    assert.strictEqual(c.textFramePreferences.verticalJustification, "BOTTOM_ALIGN");
});

test("allineaTestoDellaCasella: un elemento che non e' una casella di testo non si tocca", () => {
    const rettangolo = { label: "base", constructor: { name: "Rectangle" }, constructorName: "Rectangle", properties: {} };
    CssFramework.allineaTestoDellaCasella(rettangolo, { nomeGruppo: "d", orizzontale: "sinistra", verticale: "alto" });
    assert.strictEqual(rettangolo.paragraphs, undefined);
});

test("applicaStiliERimozioni esegue anche gli allineamenti del testo", () => {
    const sorgente = leggiFileDelPlugin("CssFramework.js");
    const inizio = sorgente.indexOf("    applicaStiliERimozioni(box, itemRef, DB, DBDef, prefissiDerivati) {");
    const corpo = sorgente.slice(inizio, sorgente.indexOf("\n    },", inizio));
    assert.ok(corpo.indexOf('cssStiliERimozioni.regoleDelBox(voci, "allineamentiTesto")') > 0);
    assert.ok(corpo.indexOf("me.allineaTestoDellaCasella(item, regola)") > 0);
});

// --- la configurazione del BOX114 ---

const css = JSON.parse(fs.readFileSync(path.join(__dirname, "../../Istanta/wwwroot/external_source/Edro21/SourceFrameworkCss.json"), "utf8"));
const vociBox114 = css.dbRidimensionamentiAllineamenti.modificheCssPerKit
    .map(kit => (kit.operazioniPerBox || []).find(v => (v.nomiBox || []).includes("BOX114")))
    .filter(v => v != null);

//La condizione delle due regole: vera per le quattro meccaniche a soli punti, falsa per le altre del box.
function condizioneVera(listSetCondizioni, combinazione) {
    const ref = { combinazioneAssegnata: combinazione };
    return listSetCondizioni.some(set => set.setCondizioni.every(c => sovrastrutture.refConditionVera(ref, c.refCondition)));
}

test("BOX114: in tutti e due i kit, descrizione in alto a sinistra a distanza 0, dopo Campi_DX, solo nelle meccaniche a soli punti", () => {
    assert.strictEqual(vociBox114.length, 2);
    for (const voce of vociBox114) {
        const nomi = voce.allineamenti.map(a => a.nomeGruppo);
        const regola = voce.allineamenti.find(a => a.nomeGruppo === "descrizionePunti");
        assert.ok(regola, "descrizionePunti");
        assert.ok(nomi.indexOf("descrizionePunti") > nomi.indexOf("Campi_DX"), "dopo Campi_DX");
        assert.deepStrictEqual(regola.gruppoEtichette, ["descrizione"]);
        const ancora = regola.staticAnchor[0];
        for (const asse of [ancora.xAnchor, ancora.yAnchor]) {
            assert.strictEqual(Number(String(asse.distance).replace("%", "")), 0);
            assert.ok(!asse.allineaAlLato && !asse.allineaLato, "lato sinistro e superiore (0)");
        }
        assert.strictEqual(regola.evitaTracciaAllineamento.evitaTracciaBase, false, "nel BOX114 la traccia non si evita");

        for (const m of MECCANICHE.concat(MECCANICHE.map(x => x + "_SC"))) {
            assert.ok(condizioneVera(regola.listSetCondizioni, m), m);
        }
        for (const m of ["PUNTI_TP_minicoll", "PUNTI_TP_KgL_minicoll", "PUNTI_PERCENTO_minicoll", "PUNTI_MULTI_TP_minicoll", "PUNTI_MULTI_PERCENTO_KgL_minicoll", "VEDERE_NOTE_minicoll"]) {
            assert.ok(!condizioneVera(regola.listSetCondizioni, m), m);
        }
    }
});

test("BOX114: in tutti e due i kit, la descrizione delle meccaniche a soli punti si allinea a sinistra e in alto", () => {
    for (const voce of vociBox114) {
        const [regola] = stiliERimozioni.regoleDelBox([voce], "allineamentiTesto");
        assert.deepStrictEqual([regola.elementi, regola.orizzontale, regola.verticale], [["descrizione"], "sinistra", "alto"]);
        assert.ok(condizioneVera(regola.listSetCondizioni, "PUNTI_MULTI_KgL_minicoll"));
        assert.ok(!condizioneVera(regola.listSetCondizioni, "PUNTI_TP_minicoll"));
    }
});

test("BOX114: niente piu' regola descrizioneInBasso, il Fix Foto del box resta in modo semplice", () => {
    for (const voce of vociBox114) {
        assert.ok(!voce.allineamenti.some(a => a.nomeGruppo === "descrizioneInBasso"));
    }
    const perBox = css.dbRidimensionamentiAllineamenti.fixFoto.perBox.find(p => p.nomiBox.includes("BOX114"));
    assert.strictEqual(perBox.modo, "semplice");
});
