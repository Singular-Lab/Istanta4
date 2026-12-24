/*
 * IST-638: il report si chiama "Report Integrita'" anche nella sua schermata.
 *
 * Il popup e la colonna del report avevano il titolo "Report Confronto", e cosi' il suggerimento
 * di "Scarica CSV", la X del popup e i messaggi a fine report e dopo lo scaricamento del CSV.
 * Ora dicono tutti "Report Integrita'", come il pulsante che lo apre e le specifiche.
 *
 * Restano le parole "confronto" della funzione di confronto (pulsante Confronti, liste di
 * confronto, file _confronto.csv): non sono il nome del report.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const report = leggiFileDelPlugin("reportIntegrita/reportIntegrita.js");
const index = leggiFileDelPlugin("index.html");

test("il titolo della colonna e del popup e' Report Integrita'", () => {
    assert.match(report, /titolo: "Report Integrità",/);
    assert.match(report, /Modali\.apriModal\("dialogConfrontoReport", "Report Integrità",/);
});

test("la X del popup, Scarica CSV e i messaggi dicono report integrita'", () => {
    assert.match(index, /title="Chiudi report integrità"/);
    assert.match(report, /"Scarica il report integrità in formato CSV"/);
    assert.match(report, /"Report integrità salvato in CSV: "/);
    assert.match(report, /"Report integrità scaricato in CSV: "/);
    assert.match(report, /"Report integrità creato con successo: "/);
});

test("nessun testo del report lo chiama piu' report confronto", () => {
    assert.doesNotMatch(report, /report confronto/i);
    assert.doesNotMatch(index, /report confronto/i);
});
