/*
 * IST-598: il BOX15 di Edro21 (2xTP nel format precedente). Dal basso: prezzo con l'asterisco, pezzi,
 * titolari della carta e descrizione, con le distanze dei modelli: mastro A per Spazio Conad e catalogo
 * Evento, mastro P per gli altri canali. Senza titolari la descrizione scende sopra i pezzi.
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

const css = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json"), "utf8").replace(/^﻿/, ""));
const kitVolantino = css.dbRidimensionamentiAllineamenti.modificheCssPerKit.slice(0, 2);

//Misure dei modelli: altezza del box, altezza degli elementi e distanza del loro fondo dal fondo del box.
const modelli = {
    A: { kit: 0, box: 65, altezze: { prezzo_offerta_gruppo: 15.35, PezzConf_NM: 9.72, LBL_Titolari: 4.86, descrizione: 25 }, fondi: { prezzo_offerta_gruppo: 0, PezzConf_NM: 13.5, LBL_Titolari: 23.19, descrizione: 28.05 } },
    P: { kit: 1, box: 70, altezze: { prezzo_offerta_gruppo: 16.38, PezzConf_NM: 6.27, LBL_Titolari: 4.86, descrizione: 23 }, fondi: { prezzo_offerta_gruppo: 0, PezzConf_NM: 14.8, LBL_Titolari: 21.07, descrizione: 25.93 } }
};

const voce = (kit) => kit.operazioniPerBox.find(v => v.nomiBox.includes("BOX15"));
const gruppo = (kit, nome) => voce(kit).allineamenti.find(a => a.nomeGruppo === nome);

function impila(modello, senzaTitolari) {
    const campiDx = gruppo(kitVolantino[modello.kit], "Campi_DX");
    const elementi = Object.keys(modello.altezze).map(label => {
        //Il prezzo sta gia' al fondo del box, gli altri fuori posto: li mette l'impilamento.
        const fondo = label === "prezzo_offerta_gruppo" ? modello.box : 30;
        const b = [fondo - modello.altezze[label], 34, fondo, 66];
        return { label: label, bounds: b.slice(), eliminato: senzaTitolari && label === "LBL_Titolari", item: { geometricBounds: b.slice() } };
    });
    const prima = global.Utility;
    global.Utility = { parseLabel: (l) => String(l) };
    try {
        CssFramework.AllineamentoInternoGruppo({ geometricBounds: [0, 0, modello.box, 66] }, "Campi_DX", elementi, campiDx.ordinamentoLivelli, campiDx.letturaLivelli, campiDx.spacingLivelli, {}, {});
    }
    finally {
        global.Utility = prima;
    }
    return Object.fromEntries(elementi.map(e => [e.label, modello.box - e.item.geometricBounds[2]]));
}

Object.entries(modelli).forEach(([mastro, modello]) => {
    test("mastro " + mastro + ": con i titolari gli elementi stanno dove li mette il modello", () => {
        const fondi = impila(modello, false);
        Object.keys(modello.fondi).forEach(label =>
            assert.ok(Math.abs(fondi[label] - modello.fondi[label]) < 0.05, label + ": " + fondi[label] + " invece di " + modello.fondi[label]));
    });

    test("mastro " + mastro + ": senza titolari la descrizione scende sopra i pezzi", () => {
        const fondi = impila(modello, true);
        assert.ok(Math.abs(fondi.descrizione - (modello.fondi.PezzConf_NM + modello.altezze.PezzConf_NM)) < 0.05, String(fondi.descrizione));
    });
});

test("i pezzi seguono la scala del prezzo e la descrizione in basso non li copre", () => {
    kitVolantino.forEach(kit => {
        const scala = (regole, label) => regole.find(r => r.gruppoEtichette.includes(label)).ridimensionamento;
        const predefinita = kit.operazioniPerBox.find(v => v.nomiBox.length === 0);
        assert.deepStrictEqual(scala(voce(kit).ridimensionamenti, "PezzConf_NM"), scala(predefinita.ridimensionamenti, "prezzo_offerta_gruppo"));

        //Come quello predefinito, con in piu' i pezzi fra gli elementi da affiancare.
        const inBasso = JSON.parse(JSON.stringify(gruppo(kit, "descrizioneInBasso")));
        const seguiti = inBasso.followAnchor[0].nomiGruppiSeguiti;
        assert.ok(seguiti.includes("PezzConf_NM"));
        inBasso.followAnchor[0].nomiGruppiSeguiti = seguiti.filter(n => n !== "PezzConf_NM");
        assert.deepStrictEqual(inBasso, predefinita.allineamenti.find(a => a.nomeGruppo === "descrizioneInBasso"));
    });
});
