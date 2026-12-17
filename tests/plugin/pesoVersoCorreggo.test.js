/*
 * Il peso del prodotto nella scheda della referenza di Correggo4 (Coop).
 *
 * La scheda della referenza dell'editor di Correggo4 mostra Prezzo promo, Prezzo continuo, Sconto e Peso.
 * Fino alla PR #718 li prendeva dal box e dal record che il Plugin allega al box all'esportazione
 * (itemRefStringfied, coi campi di metaAggiuntiviPerEsportazioneCorreggo del cliente): per questo Coop
 * esporta anche Descrizioni.Peso e Descrizioni.Um. Dalla PR #718 (TASK-a19347b7) la scheda li prende dal
 * record di QUELLA referenza in Istanta (getSchedaRef, provato lato server da SchedaReferenzaTests.cs),
 * coi campi prezzoPromo, prezzoContinuo, sconto, peso e um.
 *
 * L'esportazione di Coop si prova sul SourceCustomPlugin e sul sorgente dell'esportazione (ficoProcess.js);
 * la scheda con la funzione vera di Correggo4 (sintesiReferenza, in Dettaglio.cshtml), sul record della
 * referenza come lo riceve dal server.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const RADICE = path.join(__dirname, "..", "..");
const customDi = (cliente) => JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta/wwwroot/external_source/" + cliente + "/SourceCustomPlugin.json"), "utf8").replace(/^﻿/, ""));

/// Il testo da "inizio" fino alla prima "fine" che lo segue, compresa.
function tratto(testo, inizio, fine) {
    const da = testo.indexOf(inizio);
    assert.notStrictEqual(da, -1, inizio + " non trovato: il test va aggiornato");
    const a = testo.indexOf(fine, da);
    assert.notStrictEqual(a, -1, "fine di " + inizio + " non trovata: il test va aggiornato");
    return testo.substring(da, a + fine.length);
}

/// La scheda della referenza di Correggo4: esc, i quattro dati e sintesiReferenza, come sono nella pagina.
function schedaReferenzaDiCorreggo() {
    const pagina = fs.readFileSync(path.join(RADICE, "correggo4/app/Correggo4/Views/Volantini/Dettaglio.cshtml"), "utf8").replace(/\r/g, "");
    const codice = [
        tratto(pagina, "function esc(s) {", "\n    }"),
        tratto(pagina, "var DATI_SCHEDA_REFERENZA = [", "\n    ];"),
        tratto(pagina, "function sintesiReferenza(f) {", "\n    }")
    ].join("\n");
    return new Function(codice + "\nreturn sintesiReferenza;")();
}

//Una referenza Coop come la scheda di Correggo4 la riceve da Istanta: prezzi come numeri, sconto gia' scritto.
const REFERENZA_COOP = {
    codice: "0000001", descrizione: "PRODOTTO DI PROVA",
    prezzoPromo: "2.88", prezzoContinuo: "3.70", sconto: "-20%", peso: "250", um: "g"
};

/* ---- il produttore: il Plugin di Coop ---- */

test("Coop esporta verso Correggo anche peso e unita', oltre ai codici di prima", () => {
    assert.deepStrictEqual(customDi("Coopfi").metaAggiuntiviPerEsportazioneCorreggo,
        ["codice_settore", "codice_reparto", "codice_categoria", "codice_sottocategoria", "Descrizioni.Peso", "Descrizioni.Um"]);
});

test("Famila resta com'era: niente peso verso Correggo", () => {
    assert.deepStrictEqual(customDi("Famila").metaAggiuntiviPerEsportazioneCorreggo, ["codice_settore", "codice_reparto", "codice_categoria"]);
});

test("l'esportazione mette nel record allegato al box ogni campo aggiuntivo del cliente", () => {
    const fico = leggiFileDelPlugin("ficoProcess.js").replace(/\r/g, "");
    const copia = fico.indexOf('pluginMiddleware.getCampo("metaAggiuntiviPerEsportazioneCorreggo").forEach(f=>{\n' +
        "                                                objToStringy[f]=objItem[f];");
    const stringa = fico.indexOf("data.itemRefStringfied = JSON.stringify(objToStringy);");
    assert.ok(copia > 0, "la copia dei campi aggiuntivi non e' piu' quella attesa: il test va aggiornato");
    assert.ok(copia < stringa, "i campi aggiuntivi vanno copiati prima di serializzare itemRefStringfied");
});

/* ---- la scheda della referenza di Correggo4 ---- */

test("con il record della referenza la scheda di Correggo mostra prezzi, sconto e peso con la sua unita'", () => {
    const sintesi = schedaReferenzaDiCorreggo();

    assert.strictEqual(sintesi(REFERENZA_COOP),
        "Prezzo promo: € 2,88<br>Prezzo continuo: € 3,70<br>Sconto: -20%<br>Peso: 250 g");
});

test("un prodotto senza peso resta col trattino, gli altri dati restano", () => {
    const sintesi = schedaReferenzaDiCorreggo();
    const senzaPeso = Object.assign({}, REFERENZA_COOP, { peso: "", um: "" });

    assert.strictEqual(sintesi(senzaPeso),
        "Prezzo promo: € 2,88<br>Prezzo continuo: € 3,70<br>Sconto: -20%<br>Peso: &ndash;");
});
