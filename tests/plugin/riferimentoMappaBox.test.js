/*
 * IST-654: l'angolo da cui si misurano i bounds relativi della mappa del box.
 *
 * creaMappaturaBoxOriginale misura ogni elemento dall'angolo in alto a sinistra del box, e
 * AllineamentoInternoGruppo lo rimette al suo posto sommando quelle misure all'angolo. L'angolo del
 * box pero' e' l'ingombro di tutti i suoi elementi: nel BOX41 B&F di Edro21 le parentesi sporgono
 * di 4,7 mm a sinistra della base, nel BOX6 BDP l'LBL_Reparto di 3,5 mm. Il rientro in griglia le
 * riporta dentro, l'angolo si sposta senza che la base si sia mossa, e FIX_sfondo rimetteva la
 * cornice dello sfondo spostata a destra di quanto sporgevano. Ora l'angolo segue la base.
 *
 * CssFramework.js fa require('indesign'): si carica con un indesign vuoto; Utility e' un globale
 * del Plugin e qui se ne da' uno finto, come in spazioFraLivelli.test.js.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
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
    global.Utility = { parseLabel: (l) => String(l).split("$")[0] };
    try {
        return fn();
    }
    finally {
        global.Utility = prima;
    }
}

const arrotonda = b => b.map(v => Math.round(v * 100) / 100);

function elemento(label, bounds) {
    return { label: label, geometricBounds: bounds.slice(), isValid: true, visible: true };
}

function sposta(item, dx, dy) {
    const b = item.geometricBounds;
    item.geometricBounds = [b[0] + dy, b[1] + dx, b[2] + dy, b[3] + dx];
}

//Il box come un gruppo di InDesign: i suoi bounds sono l'ingombro degli elementi di primo livello.
//Lo sfondo sta dentro la base e non conta.
function boxDi(primoLivello, tutti) {
    return {
        label: "BOX41",
        isValid: true,
        allPageItems: tutti,
        get geometricBounds() {
            const b = primoLivello.map(it => it.geometricBounds);
            return [
                Math.min(...b.map(x => x[0])), Math.min(...b.map(x => x[1])),
                Math.max(...b.map(x => x[2])), Math.max(...b.map(x => x[3]))
            ];
        }
    };
}

//I numeri della traccia della 4162226: base e sfondo da 117 a 170, l'elemento che sporge a sinistra.
function boxConElementoCheSporge(label, sporgenza) {
    const base = elemento("base", [97.13, 117, 155.18, 170]);
    const sfondo = elemento("sfondo", [97.13, 117, 155.18, 170]);
    const fuori = elemento(label, [108.08, 117 - sporgenza, 138.84, 170 - sporgenza]);
    const box = boxDi([base, fuori], [fuori, base, sfondo]);
    return { box, base, sfondo, fuori };
}

//FIX_sfondo: un livello con il solo sfondo, ancorato in alto a sinistra, nella posizione della mappa.
function rimettiSfondo(box, mappa) {
    const ordinamento = [{ livello: 1, elementi: ["sfondo*"], internalAnchor: 1, allineaATextBounds: false, spacing: 0, listSetCondizioni: null }];
    CssFramework.AllineamentoInternoGruppo(box, "FIX_sfondo", [mappa.sfondo], ordinamento, 0, 0, mappa, {});
}

for (const caso of [
    { label: "parentesi_BeF", sporgenza: 4.7, box: "BOX41 B&F" },
    { label: "LBL_Reparto", sporgenza: 3.5, box: "BOX6 BDP (IST-656)" }
]) {
    test(caso.box + ": " + caso.label + " che sporge rientra in griglia, lo sfondo resta sulla base", () => {
        conUtility(() => {
            const { box, base, sfondo, fuori } = boxConElementoCheSporge(caso.label, caso.sporgenza);
            const mappa = CssFramework.creaMappaturaBoxOriginale(box, []);

            //il rientro in griglia dopo i post ridimensionamenti: l'angolo del box si sposta a destra
            sposta(fuori, caso.sporgenza, 0);
            assert.deepStrictEqual(arrotonda(box.geometricBounds), [97.13, 117, 155.18, 170]);

            rimettiSfondo(box, mappa);

            assert.deepStrictEqual(arrotonda(sfondo.geometricBounds), arrotonda(base.geometricBounds));
        });
    });
}

test("niente sporge: lo sfondo torna dove era, come prima", () => {
    conUtility(() => {
        const base = elemento("base", [97.13, 117, 155.18, 170]);
        const sfondo = elemento("sfondo", [97.13, 117, 155.18, 170]);
        const box = boxDi([base], [base, sfondo]);
        const mappa = CssFramework.creaMappaturaBoxOriginale(box, []);

        assert.deepStrictEqual(CssFramework.angoloDiRiferimento(box, mappa), [97.13, 117]);
        rimettiSfondo(box, mappa);
        assert.deepStrictEqual(arrotonda(sfondo.geometricBounds), [97.13, 117, 155.18, 170]);
    });
});

test("si sposta tutto il box: l'angolo segue la base, e lo sfondo con lei", () => {
    conUtility(() => {
        const { box, base, sfondo, fuori } = boxConElementoCheSporge("parentesi_BeF", 4.7);
        const mappa = CssFramework.creaMappaturaBoxOriginale(box, []);

        [base, sfondo, fuori].forEach(it => sposta(it, 20, 10));

        assert.deepStrictEqual(arrotonda(CssFramework.angoloDiRiferimento(box, mappa)), [107.13, 132.3]);
        rimettiSfondo(box, mappa);
        assert.deepStrictEqual(arrotonda(sfondo.geometricBounds), [107.13, 137, 165.18, 190]);
    });
});

test("senza base l'angolo e' quello attuale del box, come prima", () => {
    conUtility(() => {
        const fondo = elemento("fondo", [0, 10, 50, 60]);
        const fuori = elemento("parentesi_BeF", [5, 5, 40, 55]);
        const box = boxDi([fondo, fuori], [fondo, fuori]);
        const mappa = CssFramework.creaMappaturaBoxOriginale(box, []);

        sposta(fuori, 5, 0);

        assert.strictEqual(mappa.riferimentoBox, undefined);
        assert.deepStrictEqual(CssFramework.angoloDiRiferimento(box, mappa), [0, 10]);
        assert.deepStrictEqual(CssFramework.angoloDiRiferimento(box, null), [0, 10]);
    });
});

test("il riferimento non e' un elemento della mappa: for...in e Object.keys non lo vedono", () => {
    conUtility(() => {
        const { box } = boxConElementoCheSporge("parentesi_BeF", 4.7);
        const mappa = CssFramework.creaMappaturaBoxOriginale(box, []);

        assert.ok(mappa.riferimentoBox != null);
        assert.deepStrictEqual(Object.keys(mappa).sort(), ["base", "parentesi_BeF", "sfondo"]);
        const scorse = [];
        for (const chiave in mappa) {
            scorse.push(chiave);
        }
        assert.deepStrictEqual(scorse.sort(), ["base", "parentesi_BeF", "sfondo"]);
    });
});

test("un elemento comparso dopo il rientro si misura dallo stesso angolo degli altri", () => {
    conUtility(() => {
        const { box, fuori } = boxConElementoCheSporge("parentesi_BeF", 4.7);
        const mappa = CssFramework.creaMappaturaBoxOriginale(box, []);
        sposta(fuori, 4.7, 0);

        const ombra = elemento("sy_ombra", [135.13, 119.12, 145.13, 154.12]);
        box.allPageItems.push(ombra);
        CssFramework.aggiungiNuoviElementiAllaMappa(box, mappa, []);

        //dall'angolo della mappatura (112.3), non da quello attuale del box (117)
        assert.deepStrictEqual(arrotonda(mappa.sy_ombra.bounds), [38, 6.82, 48, 41.82]);
    });
});
