/*
 * I20-1314: le bruciature della descrizione di Coop in sola lettura.
 *
 * Le bruciature (MAX_PEZZI e varianti, "MAX 4 PEZZI PER CARTA SOCIO") non sono descrizioni
 * fondamentali: le compone AgenziaLib dal record e si cambiano dalle Azioni sul box ("Cambia numero
 * bruciature", "Rimuovi bruciature"). Il plugin di agenzia di Coop le dichiara fra gli stili non
 * modificabili (schemasNotEditable) e la scheda ref ne mostra la casella in sola lettura. Solo Coop:
 * le altre agenzie non cambiano.
 *
 * isSchemaEditable si prende dal sorgente di pluginMiddleware e si esegue con un middleware finto
 * che porta il SourceCustomPlugin vero dell'agenzia.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { leggiFileDelPlugin } = require("./fileDelPlugin");

const EXTERNAL_SOURCE = path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source");

function sourceCustomPlugin(agenzia) {
    const testo = fs.readFileSync(path.join(EXTERNAL_SOURCE, agenzia, "SourceCustomPlugin.json"), "utf8").replace(/^﻿/, "");
    return JSON.parse(testo);
}

//Il corpo di isSchemaEditable, eseguito con un middleware finto al posto di this.
function isSchemaEditable(agenzia) {
    const sorgente = leggiFileDelPlugin("pluginMiddleware.js").replace(/\r/g, "");
    const inizio = sorgente.indexOf("    isSchemaEditable(nomeStile) {");
    assert.notStrictEqual(inizio, -1, "isSchemaEditable non trovata in pluginMiddleware.js");
    const fine = sorgente.indexOf("\n    },\n", inizio);
    const corpo = sorgente.substring(sorgente.indexOf("{", inizio) + 1, fine);
    const middleware = { callCustom: false, customPluginDB: sourceCustomPlugin(agenzia) };
    return nomeStile => new Function("nomeStile", corpo).call(middleware, nomeStile);
}

test("Coop: la casella MAX_PEZZI e' in sola lettura", () => {
    const editabile = isSchemaEditable("Coopfi");
    assert.strictEqual(editabile("MAX_PEZZI"), false);
    //Il nome completo del tratto porta il gruppo.
    assert.strictEqual(editabile("A.MAX_PEZZI"), false);
});

test("Coop: anche le varianti della bruciatura sono in sola lettura", () => {
    const editabile = isSchemaEditable("Coopfi");
    for (const stile of ["MAX_PEZZI_LINEA", "MAX_PEZZI_SOCI_DOPPIA", "MAX_PEZZI_ESCLUSIVA_SOCI", "MAX_PEZZI_SPENDIPUNTI", "A.MAX_PEZZI_LINEA"]) {
        assert.strictEqual(editabile(stile), false, stile);
    }
});

test("Coop: le descrizioni restano modificabili", () => {
    const editabile = isSchemaEditable("Coopfi");
    for (const stile of ["DESCRIZIONE_TITOLO", "DESCRIZIONE_BRAND", "DESCRIZIONE_GRAMMATURA", "DESCRIZIONE_TIPO", "A.DESCRIZIONE_TITOLO_LINEA", "DESCRIZIONE_PREZZO_SP"]) {
        assert.strictEqual(editabile(stile), true, stile);
    }
});

test("IST-678: Coop mette in sola lettura la riga del reparto", () => {
    assert.strictEqual(isSchemaEditable("Coopfi")("DESCRIZIONE_REPARTO"), false);
    assert.strictEqual(isSchemaEditable("Coopfi")("MAX_PEZZI"), false);
});

test("solo Coop: Edro21 e Famila non mettono in sola lettura le bruciature", () => {
    //IST-678: con le bruciature c'e' la riga del reparto, che si cambia anche lei dalle Azioni sul box.
    assert.deepStrictEqual(sourceCustomPlugin("Coopfi").schemasNotEditable, ["MAX_PEZZI", "DESCRIZIONE_REPARTO"]);
    assert.strictEqual(isSchemaEditable("Edro21")("MAX_PEZZI"), true);
    assert.strictEqual(isSchemaEditable("Famila")("MAX_PEZZI"), true);
    assert.deepStrictEqual(sourceCustomPlugin("Famila").schemasNotEditable, []);
});

test("la scheda ref chiede a isSchemaEditable per ogni casella e la fa nascere readonly", () => {
    const sorgente = leggiFileDelPlugin("schedaRef.js").replace(/\r/g, "");
    assert.ok((sorgente.match(/isEditable = pluginMiddleware\.isSchemaEditable\(/g) || []).length >= 3);
    assert.ok((sorgente.match(/\(isEditable\s*&& refEditabile \? '' : 'readonly'\)/g) || []).length >= 3);
});
