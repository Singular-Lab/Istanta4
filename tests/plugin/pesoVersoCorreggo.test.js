/*
 * Il peso del prodotto nella scheda della referenza di Correggo4 (Coop).
 *
 * La scheda della referenza dell'editor di Correggo4 mostra Prezzo promo, Prezzo continuo, Sconto e Peso:
 * ogni dato dal box quando il box lo ha, se no dal record della referenza che il Plugin allega al box
 * all'esportazione (itemRefStringfied). Il peso nel box non c'e' come campo a se', e nel record il Plugin
 * mette solo i campi delle azioni, codice referenza e gruppo e i campi di metaAggiuntiviPerEsportazioneCorreggo
 * del cliente: per Coop c'erano solo i codici di settore, reparto, categoria e sottocategoria, e la riga
 * Peso restava sempre un trattino. Coop ora esporta anche Descrizioni.Peso e Descrizioni.Um.
 *
 * Il produttore si prova sul SourceCustomPlugin di Coop e sul sorgente dell'esportazione (ficoProcess.js);
 * il consumatore con la funzione vera della scheda di Correggo4 (sintesiReferenza, in Dettaglio.cshtml).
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
        tratto(pagina, "function sintesiReferenza(b) {", "\n    }")
    ].join("\n");
    return new Function(codice + "\nreturn sintesiReferenza;")();
}

/// Il record che l'esportazione allega al box, per i soli campi aggiuntivi del cliente: come fa ficoProcess.js.
function campiAggiuntiviEsportati(cliente, record) {
    const allegato = {};
    customDi(cliente).metaAggiuntiviPerEsportazioneCorreggo.forEach(f => { allegato[f] = record[f]; });
    return allegato;
}

/// Il box come lo riceve la scheda di Correggo4: campi del box e record allegato, in coppie Etichetta/Valore.
function boxPerCorreggo(campiDelBox, allegato) {
    const coppie = (o) => Object.keys(o).map(k => ({ Etichetta: k, Valore: o[k] }));
    return { campi: coppie(campiDelBox), tracciato: coppie(allegato) };
}

//Un prodotto Coop come arriva nella lista: i prezzi stampati nel box, il peso solo nel record.
const RECORD_COOP = {
    "codice_settore": "01", "codice_reparto": "01-02", "codice_categoria": "C1", "codice_sottocategoria": "S1",
    "Descrizioni.Peso": "250", "Descrizioni.Um": "g", "prezzo_promo": "2.88"
};
const BOX_COOP = { prezzo_promo: "€ 2,88", prezzo_continuo: "€ 3,70", txt_sconto: "-20%" };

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

/* ---- il consumatore: la scheda della referenza di Correggo4 ---- */

test("con il record esportato da Coop la scheda di Correggo mostra il peso con la sua unita'", () => {
    const sintesi = schedaReferenzaDiCorreggo();
    const box = boxPerCorreggo(BOX_COOP, campiAggiuntiviEsportati("Coopfi", RECORD_COOP));

    assert.strictEqual(sintesi(box),
        "Prezzo promo: € 2,88<br>Prezzo continuo: € 3,70<br>Sconto: -20%<br>Peso: 250 g");
});

test("un prodotto senza peso resta col trattino", () => {
    const sintesi = schedaReferenzaDiCorreggo();
    const senzaPeso = Object.assign({}, RECORD_COOP, { "Descrizioni.Peso": "", "Descrizioni.Um": "" });
    const box = boxPerCorreggo(BOX_COOP, campiAggiuntiviEsportati("Coopfi", senzaPeso));

    assert.match(sintesi(box), /<br>Peso: &ndash;$/);
});
