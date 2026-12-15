/**
 * TASK-4af966a1: il catalogo locale (CAT LOC) di Edro21 nel Plugin. La base resta nel box, perche' il fix foto
 * ci misura lo spazio delle foto, ma l'agenzia la nasconde (noRenderAgenzia del record). Un gruppo misura i
 * soli elementi visibili: chi rifa' un box lo misura con la base, altrimenti uscirebbe piu' piccolo.
 */
const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");
const { leggiFileDelPlugin } = require("./fileDelPlugin");
const NoRenderElementi = require("../../plugin/noRenderElementi.js");

const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    return richiesta === "indesign" ? { FitOptions: {} } : caricaOriginale.apply(this, arguments);
};
let SistemazioneFoto;
try {
    SistemazioneFoto = require("../../plugin/sistemazioneFoto/sistemazioneFoto.js");
}
finally {
    Module._load = caricaOriginale;
}

const REGOLE = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json"), "utf8"));

function corpoDi(file, firma) {
    const testo = leggiFileDelPlugin(file).replace(/\r/g, "");
    const inizio = testo.indexOf(firma);
    assert.ok(inizio >= 0, firma);
    const rientro = testo.slice(testo.lastIndexOf("\n", inizio) + 1, inizio);
    return testo.slice(inizio, testo.indexOf("\n" + rientro + "}", inizio) + rientro.length + 2);
}

/* ---- gli elementi nascosti dall'agenzia ---- */

test("noRenderAgenzia diventa un elenco di campi in noRender", () => {
    const elementi = NoRenderElementi.elementiDellAgenzia(["base", " ", null, " margine "]);
    assert.deepStrictEqual(elementi, [
        { tipo: NoRenderElementi.TIPO.campo, chiave: "base", nome: "base" },
        { tipo: NoRenderElementi.TIPO.campo, chiave: "margine", nome: "margine" }
    ]);
    assert.ok(NoRenderElementi.inNoRender(elementi, NoRenderElementi.TIPO.campo, "base"));
    assert.ok(!NoRenderElementi.inNoRender(elementi, NoRenderElementi.TIPO.campo, "descrizione"));
});

test("un record senza noRenderAgenzia non nasconde niente", () => {
    [undefined, null, "base", {}, []].forEach(v => assert.deepStrictEqual(NoRenderElementi.elementiDellAgenzia(v), []));
});

/* ---- le misure del box ---- */

function misura(basi, leggi) {
    const crea = new Function("mostraBasiInNoRender", "rimettiBasiInNoRender",
        corpoDi("indexNew.js", "function misureDelBoxConLaBase(") + "\nreturn misureDelBoxConLaBase;");
    const visibile = { base: false };
    const fn = crea(() => { visibile.base = true; return basi; }, (rimesse) => { assert.strictEqual(rimesse, basi); visibile.base = false; });
    return { visibile, esegui: () => fn({ get geometricBounds() { return leggi(visibile.base); } }) };
}

test("le misure del box comprendono la base nascosta, che poi torna nascosta", () => {
    const m = misura([{}], conBase => conBase ? [0, 0, 100, 80] : [5, 5, 90, 70]);
    assert.deepStrictEqual(m.esegui(), [0, 0, 100, 80]);
    assert.strictEqual(m.visibile.base, false);
});

test("la base torna nascosta anche se la lettura fallisce", () => {
    const m = misura([{}], () => { throw new Error("box non valido"); });
    assert.throws(() => m.esegui(), /box non valido/);
    assert.strictEqual(m.visibile.base, false);
});

test("chi rifa' un box lo misura con la base", () => {
    const scheda = leggiFileDelPlugin("schedaRef.js");
    assert.ok(!/(bounds = |pagCoinvolta, |: )(box|boxPrecedente)\.geometricBounds/.test(scheda), "schedaRef rifa' un box con le misure senza la base");
    const singolo = corpoDi("indexNew.js", "async function impaginazioneSingoloIndd(");
    assert.ok(!singolo.includes(".geometricBounds"), "impaginazioneSingoloIndd legge le misure senza la base");
});

test("la base si nasconde dopo il fix foto, in tutte le strade dell'impaginazione", () => {
    const componi = corpoDi("indexNew.js", "async function componiBoxCss(");
    const nasconde = componi.indexOf("applicaNoRenderDelRecord(boxImpaginato, itemRef)");
    const fixFoto = componi.indexOf("SistemazioneFoto.sistemaFotoAllImpaginazione(");
    const dopoFix = componi.indexOf("CssFramework.applicaOperazioniDopoFixFoto(");
    assert.ok(fixFoto > 0 && dopoFix > fixFoto && nasconde > dopoFix);
    ["async function impaginaBoxNelContesto(", "async function impaginazioneSingoloIndd("].forEach(f =>
        assert.ok(corpoDi("indexNew.js", f).includes("applicaNoRenderDelRecord("), f));
    assert.ok(corpoDi("indexNew.js", "function datiPrimarioPerConfronto(").includes("tracciatoPrimario.noRenderAgenzia = primario.recordInTracciato.noRenderAgenzia"));
});

test("il noRender del record nasconde gli elementi dell'operatore e quelli dell'agenzia", () => {
    const passati = [];
    const crea = new Function("applicaNoRenderAgliElementiDelBox", "NoRenderElementi",
        corpoDi("indexNew.js", "function applicaNoRenderDelRecord(") + "\nreturn applicaNoRenderDelRecord;");
    crea((box, elementi) => passati.push(...elementi.map(e => e.chiave)), NoRenderElementi)({}, {
        noRenderElementi: [{ tipo: "campo", chiave: "descrizione" }], noRenderAgenzia: ["base"]
    });
    assert.deepStrictEqual(passati, ["descrizione", "base"]);
});

/* ---- la schermata noRender ---- */

test("la schermata noRender non elenca la base nascosta dall'agenzia", () => {
    const crea = new Function("pluginMiddleware", "FotoExtraGruppo", "NoRenderElementi", "Utility", "messaggioUtente", "console",
        "return { guidFotoDiRef: () => '', " + corpoDi("schedaRef.js", "leggiElementiDelBox(box, primario) {") + " };");
    const scheda = crea({ getCampo: c => c }, { fotoExtraDelBox: () => [] }, NoRenderElementi, { parseLabel: l => l }, () => { }, console);
    const box = { allPageItems: ["base", "descrizione"].map(label => ({ label, visible: label !== "base", isValid: true })) };
    const etichette = record => JSON.stringify(scheda.leggiElementiDelBox(box, { recordInTracciato: record }));

    assert.ok(!etichette({ noRenderAgenzia: ["base"] }).includes('"base"'));
    assert.ok(etichette({ noRenderAgenzia: ["base"] }).includes('"descrizione"'));
    assert.ok(etichette({}).includes('"base"'));
});

/* ---- la configurazione di Edro21 ---- */

const FIX_FOTO = REGOLE.dbRidimensionamentiAllineamenti.fixFoto;

function modoFixFoto(codiceBox, referenza, tipoLavorazione = 1) {
    const voce = FIX_FOTO.perBox.find(v => v.nomiBox.includes(codiceBox));
    return SistemazioneFoto.risolviConfigurazione([{ fixFoto: voce.fixFoto || voce }, { fixFoto: FIX_FOTO }], referenza, tipoLavorazione).modo;
}

test("nei box nuovi del catalogo locale il fix foto e' semplice: la descrizione non scende", () => {
    ["BOX101", "BOX104", "BOX107", "BOX115"].forEach(codiceBox => {
        assert.strictEqual(modoFixFoto(codiceBox, { allEtichette: ["CAT LOC"] }), "semplice", codiceBox);
        assert.strictEqual(modoFixFoto(codiceBox, { allEtichette: ["BENESSERE"] }), "automatico", codiceBox);
        assert.strictEqual(modoFixFoto(codiceBox, null), "automatico", codiceBox);
    });
    //I box vecchi tengono il loro fix.
    assert.strictEqual(modoFixFoto("BOX40", { allEtichette: ["CAT LOC"] }), modoFixFoto("BOX40", null));
});
