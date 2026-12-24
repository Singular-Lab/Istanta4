/*
 * IST-614: il campo Caratteristiche di Edro21. Sta subito sotto "Un esempio" nel revisore e nella Scheda
 * articolo (chiave "caratteristiche" nell'Extra della descrizione, che revisore e Archivio salvano come gli
 * altri campi extra). Nel revisore si modifica sul gruppo e sulla referenza singola, che vale come gruppo di
 * una sola referenza; sulla referenza di un gruppo e' in sola lettura. Nella Scheda articolo si modifica.
 *
 * Lo script dell'agenzia si carica in un contesto vm dopo IAgenzia.js, come nella pagina, con un jQuery
 * finto quel tanto che basta: registra le righe aggiunte, in ordine, e gli attributi messi.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const radice = path.join(__dirname, "..", "..", "Istanta");
const leggi = (relativo) => fs.readFileSync(path.join(radice, relativo), "utf8").replace(/^\uFEFF/, "");

/// Un elemento finto: html di partenza, attributi, figli aggiunti con append e righe messe prima con before.
function elemento(html) {
    const e = { html: html || "", attributi: {}, figli: [], prima: [], sotto: {} };
    const api = {
        _e: e,
        append(x) { e.figli.push(x._e); return api; },
        before(x) { e.prima.push(x._e); return api; },
        attr(nome, valore) { if (valore === undefined) { return e.attributi[nome]; } e.attributi[nome] = valore; return api; },
        on() { return api; },
        each() { return api; },
        val() { return api; },
        first() { return api; },
        // "textarea" e' la casella della riga stessa; gli altri selettori danno un elemento figlio stabile.
        find(selettore) { return selettore === "textarea" ? api : (e.sotto[selettore] = e.sotto[selettore] || elemento()); },
        closest(selettore) { return api.find(selettore); },
    };
    return api;
}

function $(x) {
    if (x && x._e) {
        return x;
    }
    return elemento(String(x));
}

function agenzia() {
    const contesto = vm.createContext({ console: { log() {}, warn() {}, error() {} }, $ });
    const { Agenzia } = vm.runInContext(leggi("wwwroot/js/IAgenzia.js") + "\n" + leggi(path.join("ScriptAgenzia", "edro21", "agenzia.js")) +
        "\n;({ IAgenzia: IAgenzia, Agenzia: Agenzia });", contesto);
    return Object.create(Agenzia.prototype);
}

const chiave = (e) => (/chiave="([^"]+)"/.exec(e.html) || [])[1];
const referenza = (codice, gruppo) => ({ recordInTracciato: { "Referenza.Codice": codice, "Scatto.CodiceGruppo": gruppo } });

/// Le righe del revisore aggiunte prima della firma: per una referenza nel contenitore, per un gruppo
/// nell'accordion Extra.
function righeDelRevisore(isGruppo, obj) {
    const scheda = elemento();
    agenzia().aggiungiCampiExtra(scheda, null, isGruppo, obj);
    const [aggiunto] = scheda._e.sotto["#rowRevFirma"]._e.prima;
    return isGruppo ? aggiunto.sotto["#containerRowsExtras"]._e.figli : aggiunto.figli;
}

test("revisore: Caratteristiche sta subito sotto Un esempio", () => {
    assert.deepStrictEqual(righeDelRevisore(false, referenza("900001", "900001")).map(chiave),
        ["nota_esempio", "caratteristiche", "Note_per_impaginato"]);
    assert.deepStrictEqual(righeDelRevisore(true, referenza("900001", "900001,900002")).map(chiave),
        ["nota_esempio", "caratteristiche", "Note_per_impaginato"]);
});

test("revisore: la referenza di un gruppo ha le caratteristiche in sola lettura", () => {
    const riga = righeDelRevisore(false, referenza("900002", "900001,900002")).find(r => chiave(r) === "caratteristiche");
    assert.strictEqual(riga.attributi.readonly, "readonly");
});

test("revisore: gruppo e referenza singola modificano le caratteristiche", () => {
    const delGruppo = righeDelRevisore(true, referenza("900001", "900001,900002")).find(r => chiave(r) === "caratteristiche");
    const dellaSingola = righeDelRevisore(false, referenza("900001", "900001")).find(r => chiave(r) === "caratteristiche");
    assert.strictEqual(delGruppo.attributi.readonly, undefined);
    assert.strictEqual(dellaSingola.attributi.readonly, undefined);
});

test("revisore: senza l'elemento della lista il campo resta modificabile", () => {
    const riga = righeDelRevisore(false, undefined).find(r => chiave(r) === "caratteristiche");
    assert.strictEqual(riga.attributi.readonly, undefined);
});

test("Scheda articolo: Caratteristiche sotto Un esempio e modificabile", () => {
    const scheda = elemento();
    agenzia().aggiungiCampiExtraSchedaArticolo(scheda, { ArticoliDescrizionis: [{ Area: null, Canale: null, Extra: null }] });
    const [contenitore] = scheda._e.sotto["#tab-Naz"]._e.sotto["#rowExtra"]._e.figli;
    const chiavi = contenitore.figli.map(chiave);
    assert.deepStrictEqual(chiavi.slice(0, 3), ["nota_esempio", "caratteristiche", "Note_per_impaginato"]);
    assert.strictEqual(contenitore.figli[1].attributi.readonly, undefined);
});
