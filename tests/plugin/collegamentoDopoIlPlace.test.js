/*
 * TASK-6fb580d3: dopo il place il collegamento e' quello del file appena collocato.
 *
 * Una foto caricata come meta con lo stesso nome di un file che il documento aveva gia' collegato
 * (un tentativo precedente, poi riscritto nei Links) restava con la data di allora: InDesign la dava
 * per modificata (LINK_OUT_OF_DATE, data del collegamento 14:36:40, file scritto alle 14:55:19) e
 * Foto P/S la segnalava da ricollegare. placeFoto aggiorna il collegamento subito dopo il place.
 *
 * FotoPlacer si carica sotto Node togliendo di mezzo require('indesign'); il riquadro si finge.
 *
 * Esecuzione: node --test tests/plugin/collegamentoDopoIlPlace.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");

const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    if (richiesta === "indesign") {
        return { FitOptions: { PROPORTIONALLY: "proporzionale" }, LocationOptions: {}, app: {}, ExportFormat: {} };
    }
    return caricaOriginale.apply(this, arguments);
};
let FotoPlacer;
try {
    FotoPlacer = require("../../plugin/reperimentoFoto/fotoPlacer.js");
}
finally {
    Module._load = caricaOriginale;
}

//Un riquadro con un'immagine collegata, che registra cosa gli succede.
function riquadro(statoDopoIlPlace, opzioni = {}) {
    const passi = [];
    const link = {
        status: null,
        update() {
            passi.push("update");
            if (opzioni.updateFallisce) {
                throw new Error("update non riuscito");
            }
            link.status = "NORMAL";
        }
    };
    const r = {
        passi,
        link,
        geometricBounds: [0, 0, 10, 10],
        graphics: { length: 0, item: () => ({ itemLink: link }) },
        place(percorso) {
            passi.push("place " + percorso);
            link.status = statoDopoIlPlace;
            r.graphics.length = 1;
        },
        fit() { passi.push("fit"); }
    };
    return r;
}

function conGlobali(globali, prova) {
    const salvate = {};
    Object.keys(globali).forEach(k => { salvate[k] = Object.prototype.hasOwnProperty.call(global, k) ? global[k] : undefined; global[k] = globali[k]; });
    try {
        return prova();
    }
    finally {
        Object.keys(salvate).forEach(k => { if (salvate[k] === undefined) { delete global[k]; } else { global[k] = salvate[k]; } });
    }
}

function colloca(r, nome) {
    return conGlobali({
        percorsoLinks: "/Links/",
        percorsoLoghi: "/Loghi/",
        pluginMiddleware: { nomeNoFoto: () => "nofoto.png", nomeFotoNonTrovata: () => "fotoNoFound.png" }
    }, () => {
        //Il margine del fix foto non c'entra: senza box attorno non ce n'e'.
        const margini = FotoPlacer.marginiDellaFoto;
        FotoPlacer.marginiDellaFoto = () => null;
        try {
            return FotoPlacer.placeFoto(nome, r);
        }
        finally {
            FotoPlacer.marginiDellaFoto = margini;
        }
    });
}

test("una foto collocata su un collegamento rimasto vecchio si aggiorna prima del fit", () => {
    const r = riquadro("LINK_OUT_OF_DATE");
    assert.strictEqual(colloca(r, "IMG_9717.png"), "");
    assert.deepStrictEqual(r.passi, ["place /Links/IMG_9717.png", "update", "fit"]);
    assert.strictEqual(r.link.status, "NORMAL");
});

test("un collegamento gia' a posto non si tocca", () => {
    const r = riquadro("NORMAL");
    colloca(r, "6101647_1_T5.psd");
    assert.deepStrictEqual(r.passi, ["place /Links/6101647_1_T5.psd", "fit"]);
});

test("se l'aggiornamento non riesce la foto resta collocata, e Foto P/S la segnala come prima", () => {
    const r = riquadro("LINK_OUT_OF_DATE", { updateFallisce: true });
    assert.strictEqual(colloca(r, "IMG_9717.png"), "");
    assert.deepStrictEqual(r.passi, ["place /Links/IMG_9717.png", "update", "fit"]);
    assert.strictEqual(r.link.status, "LINK_OUT_OF_DATE");
});

test("un riquadro senza immagine o assente non da' errori", () => {
    assert.strictEqual(FotoPlacer.aggiornaCollegamentoDopoIlPlace(null), false);
    assert.strictEqual(FotoPlacer.aggiornaCollegamentoDopoIlPlace({ graphics: { length: 0 } }), false);
});
