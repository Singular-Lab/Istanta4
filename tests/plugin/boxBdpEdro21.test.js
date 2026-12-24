/*
 * IST-656: il BOX6 e il BOX12 di Edro21 nel format vecchio (area Lazio), con lo sfondo Buono del Paese o Scelte
 * di Benessere e il prezzo all'etto.
 *
 * - Lo sfondo. Il CssFramework da' all'immagine dentro la cornice dello sfondo ([itemLink]) una misura fissa di
 *   136,292 mm, e la cornice resta grande come il box a ritagliarla. L'altezza veniva scritta sulla cornice, con
 *   le misure dell'immagine: lo sfondo non copriva piu' il box.
 * - La descrizione in basso. La variante descrizioneInBasso del fix foto la portava fuori dalla base; l'evita
 *   traccia la rimetteva dentro senza annotarlo, e la variante vinceva. Ora si scarta anche cosi'.
 * - Il prezzo all'etto. Nel kit SS/CN/CY la colonna dei prezzi non seguiva il simbolo all'etto e il prezzo
 *   finiva sopra il riquadro all'etto; ora, se c'e' sy_etto, lo segue come nel kit SC.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");

const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    return richiesta === "indesign" ? {} : caricaOriginale.apply(this, arguments);
};
let CssFramework;
try {
    CssFramework = require("../../plugin/CssFramework.js");
}
finally {
    Module._load = caricaOriginale;
}
global.messaggioUtente = global.messaggioUtente || (() => { });
global.Utility = global.Utility || { parseLabel: l => String(l == null ? "" : l).split("$")[0] };

const css = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json"), "utf8"));
const kits = css.dbRidimensionamentiAllineamenti.modificheCssPerKit;
const regolaSfondo = (canale, nomeBox) => {
    const kit = kits.find(k => (k.kit.canaliValidi || []).includes(canale) && (k.kit.kitTipoLavorazioniValide || []).includes(1));
    const voce = kit.operazioniPerBox.find(o => o.nomiBox.includes(nomeBox));
    return voce.postRidimensionamenti.find(p => p.nomeGruppo === "sfondo");
};

//Una cornice con l'immagine dentro, come la da' InDesign: misure [alto, sinistra, basso, destra].
function cornice(label, misureCornice, misureImmagine) {
    let mc = [...misureCornice];
    let mi = misureImmagine != null ? [...misureImmagine] : null;
    const immagine = {
        get geometricBounds() { return [...mi]; },
        set geometricBounds(b) { mi = [...b]; }
    };
    return {
        label,
        graphics: mi != null ? { length: 1, item: () => immagine } : { length: 0, item: () => null },
        get geometricBounds() { return [...mc]; },
        set geometricBounds(b) { mc = [...b]; },
        immagine
    };
}

const vicino = (a, b, m) => assert.ok(Math.abs(a - b) < 0.001, (m || "") + " " + a + " != " + b);
const stesseMisure = (a, b, m) => a.forEach((v, i) => vicino(v, b[i], m + "[" + i + "]"));

//Applica la regola vera come applicaPostRidimensionamento: [itemLink] dall'etichetta della regola.
function applicaRegola(regola, label, item, box) {
    const etichetta = regola.gruppoEtichette.find(g => CssFramework.makeRegexFromGroupName(g).test(label));
    assert.ok(etichetta, "nessuna etichetta della regola prende " + label);
    const elemento = { label, item, bounds: item.geometricBounds, eliminato: false };
    const mappa = { [label]: elemento };
    CssFramework.applicaPostRidimensionamenti(elemento, mappa, { combinazioneAssegnata: "TP_MM_bdp" }, regola.ridimensionamenti, box, /\[itemLink\]$/i.test(etichetta));
    return elemento;
}

for (const [canale, nomeBox, sfondo] of [["CN", "BOX6", "sfondo_bdp"], ["CN", "BOX12", "sfondo_bdp"], ["SC", "BOX6", "sfondo_sdb"], ["SC", "BOX12", "sfondo_bdp"]]) {
    test(`${nomeBox} di Edro21 (${canale}): ${sfondo} prende 136,292 mm sull'immagine e la cornice resta quella del box`, () => {
        const box = { label: nomeBox, geometricBounds: [0, 0, 92, 85] };
        const label = "sfondo$" + sfondo + "$tipo_5";
        //La cornice copre il box; l'immagine e' spostata e piu' piccola di 136,292 mm.
        const item = cornice(label, [3, 3, 89, 82], [1.5, 8, 101.5, 108]);
        const elemento = applicaRegola(regolaSfondo(canale, nomeBox), label, item, box);

        stesseMisure(item.geometricBounds, [3, 3, 89, 82], "cornice");
        stesseMisure(item.immagine.geometricBounds, [1.5, 8, 1.5 + 136.292, 8 + 136.292], "immagine");
        stesseMisure(elemento.bounds, [3, 3, 89, 82], "misure in mappa");
    });
}

test("setHeight su una cornice senza [itemLink] cambia ancora la cornice", () => {
    const box = { label: "BOX6", geometricBounds: [0, 0, 92, 85] };
    const item = cornice("rect_etto", [60, 50, 80, 85], null);
    const elemento = { label: "rect_etto", item, bounds: item.geometricBounds, eliminato: false };
    CssFramework.applicaPostRidimensionamenti(elemento, { rect_etto: elemento }, {}, [{ setWidth: null, setHeight: "12,5", listSetCondizioni: [] }], box, false);

    stesseMisure(item.geometricBounds, [60, 50, 72.5, 85], "cornice");
    stesseMisure(elemento.bounds, [60, 50, 72.5, 85], "misure in mappa");
});

/* ---- la descrizione in basso ---- */

//SistemazioneFoto.motivoScarto con lo scartaSe vero della variante descrizioneInBasso di Edro21.
function scartoDescrizioneInBasso() {
    const caricaPrima = Module._load;
    Module._load = function (richiesta) {
        return richiesta === "indesign" ? {} : caricaPrima.apply(this, arguments);
    };
    let SistemazioneFoto;
    try {
        SistemazioneFoto = require("../../plugin/sistemazioneFoto/sistemazioneFoto.js");
    }
    finally {
        Module._load = caricaPrima;
    }
    const cssSequenzaOperazioni = require("../../plugin/cssFramework/sequenzaOperazioni.js");
    const variante = cssSequenzaOperazioni.normalizzaSequenza(css.dbRidimensionamentiAllineamenti.fixFoto.sequenza)
        .find(p => p.tipo === "simulazioni").varianti.find(v => v.nome === "descrizioneInBasso");
    //Un box con la sola descrizione, che sta nel box: conta solo il rientro.
    const box = { allPageItems: [{ id: 7, label: "descrizione", isValid: true, visible: true, constructorName: "TextFrame", overflows: false, geometricBounds: [60, 40, 80, 70] }] };
    return function (rientriDallaTraccia, annotazioniPrima) {
        const realBounds = CssFramework.getRealBounds;
        const pendenti = CssFramework.spostamentiGrigliaPendenti;
        const rientri = CssFramework.rientriDallaTraccia;
        CssFramework.getRealBounds = item => item.geometricBounds;
        CssFramework.spostamentiGrigliaPendenti = null;
        CssFramework.rientriDallaTraccia = rientriDallaTraccia;
        try {
            return SistemazioneFoto.motivoScarto(box, variante.scartaSe, annotazioniPrima);
        }
        finally {
            CssFramework.getRealBounds = realBounds;
            CssFramework.spostamentiGrigliaPendenti = pendenti;
            CssFramework.rientriDallaTraccia = rientri;
        }
    };
}

//Come nel box della issue: la descrizione da 333,59 a 363,59 con la base che parte da 345.
const RIENTRO = { itemKey: "7", label: "descrizione", direzione: "verso destra", bounds: [180, 333.59, 197, 363.59] };

test("descrizioneInBasso di Edro21 si scarta se l'evita traccia riporta la descrizione dentro la base", () => {
    const scarto = scartoDescrizioneInBasso();
    assert.strictEqual(scarto([RIENTRO], { spostamenti: null, rientriDallaTraccia: [] }),
        "riportato nella base dalla traccia: descrizione verso destra");
});

test("descrizioneInBasso di Edro21 non si scarta senza rientri dalla traccia, o con quelli di prima della variante", () => {
    const scarto = scartoDescrizioneInBasso();
    assert.strictEqual(scarto([], { spostamenti: null, rientriDallaTraccia: [] }), null);
    assert.strictEqual(scarto([RIENTRO], { spostamenti: null, rientriDallaTraccia: [Object.assign({}, RIENTRO)] }), null);
    //Un altro elemento riportato dentro non conta: rientroInGriglia nomina la sola descrizione.
    assert.strictEqual(scarto([Object.assign({}, RIENTRO, { itemKey: "9", label: "rect_etto" })], { spostamenti: null, rientriDallaTraccia: [] }), null);
});

/* ---- il prezzo all'etto ---- */

const allineamentiBox6 = canale => {
    const kit = kits.find(k => (k.kit.canaliValidi || []).includes(canale) && (k.kit.kitTipoLavorazioniValide || []).includes(1));
    return kit.operazioniPerBox.find(o => o.nomiBox.includes("BOX6")).allineamenti;
};
const condizione = a => (a.listSetCondizioni || []).map(l => l.setCondizioni.map(c => ({ trova: c.elementiDaTrovare, nonTrova: c.elementiDaNonTrovare })));

for (const canale of ["SS", "CN", "CY"]) {
    test(`BOX6 di Edro21 (${canale}): con sy_etto la colonna dei prezzi segue il simbolo all'etto, come nel kit SC`, () => {
        const campi = allineamentiBox6(canale).filter(a => a.nomeGruppo === "Campi_DX");
        assert.strictEqual(campi.length, 2);

        const senza = campi.find(a => a.followAnchor == null);
        const con = campi.find(a => a.followAnchor != null);
        assert.deepStrictEqual(condizione(senza), [[{ trova: [], nonTrova: ["sy_etto"] }]]);
        assert.deepStrictEqual(condizione(con), [[{ trova: ["sy_etto"], nonTrova: [] }]]);

        //L'ancora che segue sy_etto e' quella del kit SC.
        const sc = allineamentiBox6("SC").find(a => a.nomeGruppo === "Campi_DX" && a.followAnchor != null);
        assert.deepStrictEqual(con.followAnchor, sc.followAnchor);
        assert.deepStrictEqual(con.followAnchor[0].nomiGruppiSeguiti, ["sy_etto"]);

        //Il resto della regola e' quello di prima: stesse etichette, livelli, ancora in verticale ed evita traccia.
        const togli = a => Object.assign({}, a, { followAnchor: null, listSetCondizioni: null });
        assert.deepStrictEqual(togli(con), togli(senza));
        assert.ok(senza.gruppoEtichette.includes("prezzo_offerta_gruppo"));
        assert.deepStrictEqual(senza.staticAnchor[0].xAnchor, null);
    });
}
