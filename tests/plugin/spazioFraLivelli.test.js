/*
 * TASK-33f53eb5: lo spazio fra un livello di un allineamento e quello presente subito prima.
 *
 * AllineamentoInternoGruppo impila i livelli con uno spazio unico (spacingLivelli). Nel BOX101 di
 * Edro21 LBL_Titolari deve invece sovrapporsi di 2,2 mm allo sfondo di rect_prezzi, e solo lui:
 * gli altri livelli restano attaccati. Un livello dichiara spazioDalPrecedente (mm, anche negativo)
 * e vale al posto di quello unico; se il livello non c'e', il successivo usa lo spazio di sempre.
 *
 * CssFramework.js fa require('indesign'): si carica con un indesign vuoto; Utility e' un globale
 * del Plugin e qui se ne da' uno finto, come in allineamentoBloccoUnico.test.js.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    if (richiesta === "indesign") {
        return {};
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

function conUtility(fn) {
    const prima = global.Utility;
    global.Utility = { parseLabel: (l) => String(l) };
    try {
        return fn();
    }
    finally {
        global.Utility = prima;
    }
}

//Il box sta nell'origine: bounds relativi e assoluti coincidono. Dal basso: rect_prezzi, LBL_Titolari,
//campo_offerta_KgL_sconto e descrizione, gia' impilati come nel modello.
function campi(senzaTitolari) {
    const el = (label, b, eliminato = false) => ({ label: label, bounds: b.slice(), eliminato: eliminato, item: { geometricBounds: b.slice() } });
    return [
        el("rect_prezzi", [70, 40, 90, 95]),
        el("LBL_Titolari", [64, 50, 70, 95], senzaTitolari === true),
        el("campo_offerta_KgL_sconto", [60, 45, 64, 95]),
        el("descrizione", [40, 45, 60, 95])
    ];
}

function livelli(spazioTitolari) {
    const livello = (n, elemento) => ({ livello: n, elementi: [elemento], internalAnchor: 1, allineaATextBounds: false, spacing: 0, listSetCondizioni: null });
    const titolari = livello(2, "LBL_Titolari");
    if (spazioTitolari !== undefined) {
        titolari.spazioDalPrecedente = spazioTitolari;
    }
    return [livello(1, "rect_prezzi"), titolari, livello(3, "campo_offerta_KgL_sconto"), livello(4, "descrizione")];
}

//Impila come Campi_DX del BOX101 (letturaLivelli 2: ogni livello sopra il precedente) e da' i bounds.
function impila(elementi, ordinamento, spazioUnico) {
    return conUtility(() => {
        CssFramework.AllineamentoInternoGruppo({ geometricBounds: [0, 0, 100, 100] }, "Campi_DX", elementi, ordinamento, 2, spazioUnico, {}, {});
        const bounds = {};
        elementi.forEach(e => { bounds[e.label] = e.item.geometricBounds.map(v => Math.round(v * 1000) / 1000); });
        return bounds;
    });
}

test("lo spazio di un livello: il suo se e' un numero, altrimenti quello unico, altrimenti nessuno", () => {
    assert.strictEqual(CssFramework.spazioFraLivelli(-2.2, 0), -2.2);
    assert.strictEqual(CssFramework.spazioFraLivelli("-2.2", 0), -2.2);
    assert.strictEqual(CssFramework.spazioFraLivelli(0, 5), 0);
    assert.strictEqual(CssFramework.spazioFraLivelli(null, 0), 0);
    assert.strictEqual(CssFramework.spazioFraLivelli(undefined, 1.5), 1.5);
    assert.strictEqual(CssFramework.spazioFraLivelli("", 3), 3);
    assert.strictEqual(CssFramework.spazioFraLivelli("abc", null), null);
    assert.strictEqual(CssFramework.spazioFraLivelli(null, null), null);
});

test("BOX101: LBL_Titolari si sovrappone di 2,2 mm a rect_prezzi, gli altri livelli restano attaccati", () => {
    const b = impila(campi(false), livelli(-2.2), 0);

    assert.deepStrictEqual(b.rect_prezzi, [70, 40, 90, 95]);
    assert.strictEqual(b.LBL_Titolari[2], 72.2, "il fondo dei titolari scende 2,2 mm dentro rect_prezzi");
    assert.strictEqual(b.campo_offerta_KgL_sconto[2], b.LBL_Titolari[0]);
    assert.strictEqual(b.descrizione[2], b.campo_offerta_KgL_sconto[0]);
    //In orizzontale l'impilamento non sposta niente.
    assert.strictEqual(b.LBL_Titolari[1], 50);
    assert.strictEqual(b.campo_offerta_KgL_sconto[1], 45);
});

test("BOX101 senza LBL_Titolari: la riga sotto il prezzo sta su rect_prezzi senza sovrapporsi", () => {
    const b = impila(campi(true), livelli(-2.2), 0);

    assert.strictEqual(b.campo_offerta_KgL_sconto[2], b.rect_prezzi[0]);
    assert.strictEqual(b.descrizione[2], b.campo_offerta_KgL_sconto[0]);
});

test("senza spazioDalPrecedente l'impilamento e' quello di prima", () => {
    const prima = impila(campi(false), livelli(undefined), 0);

    assert.strictEqual(prima.LBL_Titolari[2], prima.rect_prezzi[0]);
    assert.strictEqual(prima.campo_offerta_KgL_sconto[2], prima.LBL_Titolari[0]);
    assert.strictEqual(prima.descrizione[2], prima.campo_offerta_KgL_sconto[0]);
});

//TASK-fd0583fd: anche i livelli dei box speciali del format nuovo, misurati sui modelli.
test("Edro21: solo i livelli di Campi_DX dei box del format nuovo e del BOX15 hanno uno spazio loro, nei due kit del volantino", () => {
    const css = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json"), "utf8").replace(/^﻿/, ""));
    const trovati = [];
    css.dbRidimensionamentiAllineamenti.modificheCssPerKit.forEach(kit => (kit.operazioniPerBox || []).forEach(voce =>
        (voce.allineamenti || []).forEach(a => (a.ordinamentoLivelli || []).forEach(l => {
            if (l.spazioDalPrecedente != null) {
                trovati.push({ box: voce.nomiBox, gruppo: a.nomeGruppo, elementi: l.elementi, spazio: l.spazioDalPrecedente });
            }
        }))));

    const perKit = [
        { box: ["BOX101"], gruppo: "Campi_DX", elementi: ["LBL_Titolari"], spazio: -2.2 },
        { box: ["BOX104"], gruppo: "Campi_DX", elementi: ["rect_prezzi"], spazio: 1.3 },
        { box: ["BOX104"], gruppo: "Campi_DX", elementi: ["sottocosto"], spazio: -2.55 },
        { box: ["BOX107"], gruppo: "Campi_DX", elementi: ["BIS"], spazio: -2.8 },
        { box: ["BOX115"], gruppo: "Campi_DX", elementi: ["LBL_Titolari"], spazio: -2.24 },
        { box: ["BOX114"], gruppo: "Campi_DX", elementi: ["LBL_Titolari"], spazio: -2.61 },
        { box: ["BOX130"], gruppo: "Campi_DX", elementi: ["campo_offerta_KgL_sconto"], spazio: 1.28 }
    ];
    //IST-598: il BOX15 del format precedente, con la misura della mastro A e quella della P.
    const box15 = (spazio) => [{ box: ["BOX15"], gruppo: "Campi_DX", elementi: ["PezzConf_NM"], spazio: spazio }];
    assert.deepStrictEqual(trovati, perKit.concat(box15(-1.85), perKit, box15(-1.58)));
});
