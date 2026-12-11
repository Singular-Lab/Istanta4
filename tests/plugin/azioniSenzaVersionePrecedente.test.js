/*
 * I20-1287: le azioni sul box senza versione precedente.
 *
 * Dopo un'azione sul box il box di prima andava da parte sul livello cloneVecchioImpaginato (il "box
 * duplicato"). Il plugin di agenzia ora puo' dichiarare azioniSenzaVersionePrecedente: con true, dopo
 * un'azione applicata dalla scheda ref o dalla selezione multipla il box di prima si cancella. Il box
 * che resta in pagina e' lo stesso di prima (il duplicato con le modifiche manuali col confronto, il
 * rifatto senza). Reimpagina box, il Fix del Report Integrita' e il Report Correggo continuano a
 * metterlo da parte. Edro21, Coopfi e Famila lo dichiarano.
 *
 * versionePrecedente.js si prova davvero; pluginMiddleware.azioniSenzaVersionePrecedente si prende
 * dal sorgente; le chiamate di schedaRef.js e indexNew.js si controllano sul sorgente.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { leggiFileDelPlugin } = require("./fileDelPlugin");
const VersionePrecedente = require("../../plugin/versionePrecedente.js");

const RADICE = path.join(__dirname, "..", "..");
const sorgente = (file) => leggiFileDelPlugin(file).replace(/\r/g, "");
const customDi = (cliente) => JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta/wwwroot/external_source/" + cliente + "/SourceCustomPlugin.json"), "utf8").replace(/^﻿/, ""));

function corpoMembro(testo, intestazione) {
    const inizio = testo.indexOf(intestazione);
    assert.notStrictEqual(inizio, -1, intestazione + " non trovata: il test va aggiornato");
    return testo.substring(inizio, testo.indexOf("\n    },\n", inizio));
}

/// Un documento con il livello InPagina, e un box su quel livello che sa se e' stato cancellato.
function documentoEBox() {
    const livelli = {};
    const doc = {
        layers: {
            itemByName: (nome) => livelli[nome] || { name: nome, isValid: false },
            add: ({ name }) => {
                livelli[name] = { name, isValid: true, printable: true, move() { } };
                return livelli[name];
            }
        }
    };
    doc.layers.add({ name: "InPagina" });
    const box = {
        isValid: true,
        posizione: [50, 20],
        itemLayer: livelli.InPagina,
        transparencySettings: { blendingSettings: { opacity: 100 } },
        move(_, delta) { this.posizione = [this.posizione[0] + delta[0], this.posizione[1] + delta[1]]; },
        remove() { this.isValid = false; }
    };
    return { doc, box };
}

/// Un middleware finto con il metodo vero e la configurazione data dal server.
function middleware(configurazione, callCustom = false) {
    const testo = sorgente("pluginMiddleware.js");
    const inizio = testo.indexOf("    azioniSenzaVersionePrecedente() {");
    assert.ok(inizio >= 0, "azioniSenzaVersionePrecedente non trovato in pluginMiddleware.js: il test va aggiornato");
    const metodo = testo.substring(inizio, testo.indexOf("\n    },\n", inizio)) + "\n    }";
    const me = new Function("return {" + metodo + "};")();
    me.callCustom = callCustom;
    me.customPluginDB = configurazione;
    return me;
}

/* ---- il box di prima ---- */

test("con elimina il box di prima si cancella e non va sul livello cloneVecchioImpaginato", () => {
    const { doc, box } = documentoEBox();

    assert.strictEqual(VersionePrecedente.mettiDaParteOElimina(box, doc, true), "eliminata");

    assert.strictEqual(box.isValid, false);
    assert.strictEqual(box.itemLayer.name, "InPagina");
    assert.strictEqual(doc.layers.itemByName("cloneVecchioImpaginato").isValid, false);
});

test("senza elimina il box di prima va da parte come sempre: scostato, al 60%, sul livello clone", () => {
    const { doc, box } = documentoEBox();

    assert.strictEqual(VersionePrecedente.mettiDaParteOElimina(box, doc, false), "daParte");

    assert.strictEqual(box.isValid, true);
    assert.deepStrictEqual(box.posizione, [60, 10]);
    assert.strictEqual(box.itemLayer.name, "cloneVecchioImpaginato");
    assert.strictEqual(box.transparencySettings.blendingSettings.opacity, 60);
});

test("solo true cancella: un valore che non e' true mette da parte", () => {
    [undefined, null, "true", 1].forEach(valore => {
        const { doc, box } = documentoEBox();
        assert.strictEqual(VersionePrecedente.mettiDaParteOElimina(box, doc, valore), "daParte", String(valore));
        assert.strictEqual(box.isValid, true);
    });
});

/* ---- l'opzione del plugin di agenzia ---- */

test("l'opzione vale solo se il plugin di agenzia dichiara true", () => {
    assert.strictEqual(middleware({ azioniSenzaVersionePrecedente: true }).azioniSenzaVersionePrecedente(), true);
    assert.strictEqual(middleware({ azioniSenzaVersionePrecedente: false }).azioniSenzaVersionePrecedente(), false);
    assert.strictEqual(middleware({ azioniSenzaVersionePrecedente: "true" }).azioniSenzaVersionePrecedente(), false);
    assert.strictEqual(middleware({}).azioniSenzaVersionePrecedente(), false);
    assert.strictEqual(middleware(null).azioniSenzaVersionePrecedente(), false);
});

test("con il custom.js dell'agenzia si legge customAgenzia, e senza customAgenzia vale false", () => {
    const me = middleware({ azioniSenzaVersionePrecedente: true }, true);
    assert.strictEqual(me.azioniSenzaVersionePrecedente(), false);
    global.customAgenzia = { azioniSenzaVersionePrecedente: true };
    try {
        assert.strictEqual(me.azioniSenzaVersionePrecedente(), true);
    }
    finally {
        delete global.customAgenzia;
    }
});

test("Edro21, Coopfi e Famila dichiarano le azioni sul box senza versione precedente", () => {
    ["Edro21", "Coopfi", "Famila"].forEach(cliente => {
        assert.strictEqual(customDi(cliente).azioniSenzaVersionePrecedente, true, cliente);
        assert.strictEqual(middleware(customDi(cliente)).azioniSenzaVersionePrecedente(), true, cliente);
    });
});

/* ---- chi la usa ---- */

test("scheda ref e selezione multipla passano l'opzione al confronto del box", () => {
    const scheda = sorgente("schedaRef.js");
    const salva = corpoMembro(scheda, "    salvaCambioStrutturaleDo(params, saltaConfronto = false) {");
    assert.match(salva, /confronti\.confrontoBox\(me\.refSelected\.item, res\.boxAggiunto, saltaConfronto === true, pluginMiddleware\.azioniSenzaVersionePrecedente\(\)\);/);
    const cambio = corpoMembro(scheda, "    cambioStrutturaleSulBox(params, dettaglio, rifai = null, saltaConfronto = false) {");
    assert.match(cambio, /confronti\.confrontoBox\(boxPrecedente, finale, saltaConfronto === true, pluginMiddleware\.azioniSenzaVersionePrecedente\(\)\);/);
});

test("Reimpagina box, Report Correggo e Fix del Report Integrita' mettono da parte il box di prima come sempre", () => {
    const scheda = sorgente("schedaRef.js");
    //rifaiBox e' Reimpagina box ed e' anche il "rifai" del Report Correggo.
    const rifai = corpoMembro(scheda, "    async rifaiBox(schedaRef, boxPrecedente, boundsDestinazione = null) {");
    assert.match(rifai, /VersionePrecedente\.mettiDaParte\(boxPrecedente, docInLavorazione\);/);
    assert.doesNotMatch(rifai, /azioniSenzaVersionePrecedente/);
    //Il Fix del Report Integrita' passa da impaginazioneSingoloIndd, che confronta senza l'opzione.
    assert.match(sorgente("indexNew.js"), /const esitoConfronto = await confronti\.confrontoBox\(originalBox, box\.boxAggiunto\);/);
    //Nessun altro confronto del box riceve l'opzione.
    const chiamate = (scheda + sorgente("indexNew.js") + sorgente("reportIntegrita/reportIntegrita.js")).match(/confronti\.confrontoBox\([^)]*\)*\)/g) || [];
    assert.strictEqual(chiamate.filter(c => c.includes("azioniSenzaVersionePrecedente")).length, 2);
});
