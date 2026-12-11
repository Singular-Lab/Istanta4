/*
 * TASK-27dc77d2: il reflow della descrizione PoP ignora gli elementi in noRender.
 *
 * All'impaginazione il noRender del record si applica dopo il fix foto (I20-1178), e il reflow, che
 * viene prima, li evitava: la descrizione andava a capo per elementi che poi spariscono. Ora, solo
 * attorno al reflow (conNoRenderNascosto), gli elementi in noRender con i contenitori dichiarati si
 * nascondono e poi tornano visibili, prima del fix foto, che li vede come prima; e il reflow salta gli
 * elementi nascosti, loro o un contenitore.
 *
 * indexNew.js non si carica sotto Node: le funzioni se ne estraggono dal sorgente, con
 * NoRenderElementi vero e pluginMiddleware e FotoPlacer finti.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");
const NoRenderElementi = require("../../plugin/noRenderElementi.js");

const TIPO = NoRenderElementi.TIPO;
const indexNew = leggiFileDelPlugin("indexNew.js");

//Il corpo di una funzione, isolato contando le graffe a partire dalla sua intestazione.
function corpoFunzione(testo, intestazione) {
    const inizio = testo.indexOf(intestazione);
    assert.notStrictEqual(inizio, -1, `${intestazione} non trovata: il test va aggiornato`);
    let livello = 0;
    let aperta = false;
    for (let i = inizio; i < testo.length; i++) {
        if (testo[i] === "{") { livello++; aperta = true; }
        else if (testo[i] === "}") { livello--; }
        if (aperta && livello === 0) {
            return testo.substring(inizio, i + 1);
        }
    }
    assert.fail(`corpo di ${intestazione} non delimitato`);
}

const pluginMiddleware = {
    getCampo: () => null,
    getContenitoriNoRender: () => ({ txt_sconto: "box_sconto" })
};
//Come quello vero (fotoPlacer.js): scrive visible e non lancia mai.
const FotoPlacer = {
    applicaNoRender(item, noRender) {
        try {
            item.visible = !noRender;
        }
        catch (e) { }
    }
};

const funzioni = new Function("NoRenderElementi", "pluginMiddleware", "FotoPlacer",
    corpoFunzione(indexNew, "function elementiDelBoxInNoRender(") + "\n" +
    corpoFunzione(indexNew, "function conNoRenderNascosto(") + "\n" +
    "return { elementiDelBoxInNoRender, conNoRenderNascosto };"
)(NoRenderElementi, pluginMiddleware, FotoPlacer);

function elemento(label, visible = true) {
    return { label: label, visible: visible };
}

function box(elementi) {
    return { allPageItems: elementi };
}

const SCONTO = [{ tipo: TIPO.campo, chiave: "txt_sconto", nome: "txt_sconto" }];

test("durante l'azione il campo in noRender e il suo contenitore sono nascosti, dopo tornano visibili", () => {
    const contenitore = elemento("box_sconto");
    const sconto = elemento("txt_sconto");
    const descrizione = elemento("descrizione");
    let durante = null;
    const risultato = funzioni.conNoRenderNascosto(box([contenitore, sconto, descrizione]), SCONTO, () => {
        durante = [contenitore.visible, sconto.visible, descrizione.visible];
        return "fatto";
    });
    assert.deepStrictEqual(durante, [false, false, true]);
    assert.strictEqual(risultato, "fatto");
    assert.deepStrictEqual([contenitore.visible, sconto.visible, descrizione.visible], [true, true, true]);
});

test("un elemento in noRender gia' nascosto resta nascosto anche dopo", () => {
    const contenitore = elemento("box_sconto");
    const sconto = elemento("txt_sconto", false);
    funzioni.conNoRenderNascosto(box([contenitore, sconto]), SCONTO, () => {
        assert.strictEqual(contenitore.visible, false);
    });
    assert.strictEqual(sconto.visible, false);
    assert.strictEqual(contenitore.visible, true);
});

test("se l'azione lancia gli elementi tornano visibili lo stesso", () => {
    const sconto = elemento("txt_sconto");
    assert.throws(() => funzioni.conNoRenderNascosto(box([sconto]), SCONTO, () => { throw new Error("rotto"); }), /rotto/);
    assert.strictEqual(sconto.visible, true);
});

test("senza elementi in noRender l'azione gira e non si tocca niente", () => {
    const descrizione = elemento("descrizione");
    for (const elenco of [[], null]) {
        assert.strictEqual(funzioni.conNoRenderNascosto(box([descrizione]), elenco, () => 7), 7);
    }
    assert.strictEqual(funzioni.conNoRenderNascosto(null, SCONTO, () => 8), 8);
    assert.strictEqual(descrizione.visible, true);
});

test("un elemento di cui non si legge la visibilita' resta com'e' e non ferma gli altri", () => {
    const illeggibile = { label: "box_sconto" };
    Object.defineProperty(illeggibile, "visible", { get() { throw new Error("Object is invalid"); }, set() { throw new Error("toccato"); } });
    const sconto = elemento("txt_sconto");
    funzioni.conNoRenderNascosto(box([illeggibile, sconto]), SCONTO, () => {
        assert.strictEqual(sconto.visible, false);
    });
    assert.strictEqual(sconto.visible, true);
});

test("gli elementi del box si leggono una volta sola", () => {
    let letture = 0;
    const elementi = [elemento("box_sconto"), elemento("txt_sconto"), elemento("descrizione")];
    const contato = { get allPageItems() { letture++; return elementi; } };
    assert.strictEqual(funzioni.elementiDelBoxInNoRender(contato, SCONTO).length, 2);
    assert.strictEqual(letture, 1);
});

/* ---- dove gira, nel sorgente ---- */

const componi = corpoFunzione(indexNew, "async function componiBoxCss(");

test("in componiBoxCss: solo nel PoP, reflow sulla descrizione visibile con il noRender nascosto, poi il fix foto", () => {
    const pop = corpoFunzione(componi, "if (tipoLavorazione == 2) {");
    assert.ok(/conNoRenderNascosto\(boxImpaginato, itemRef != null \? itemRef\.noRenderElementi : null, \(\) => \{/.test(pop), pop);
    const controllo = pop.indexOf("CssFramework.elementoVisibilePerSegnalazioniConflitti(descrizione)");
    const reflow = pop.indexOf("CssFramework.reflowTextFrameAvoidConflicts(");
    assert.ok(controllo > 0 && controllo < reflow, "reflow solo su una descrizione visibile");

    const fixFoto = componi.indexOf("SistemazioneFoto.sistemaFotoAllImpaginazione(");
    const noRenderFinale = componi.indexOf("applicaNoRenderAgliElementiDelBox(boxImpaginato, itemRef.noRenderElementi);");
    assert.ok(componi.indexOf(pop) < fixFoto && fixFoto < noRenderFinale, "il fix foto dopo il reflow, il noRender finale dopo il fix foto");
});

test("la cache del reflow salta gli elementi nascosti con CssFramework., non this.", () => {
    const css = leggiFileDelPlugin("CssFramework.js");
    const cache = corpoFunzione(css, "function buildItemBoundsCache(");
    assert.ok(cache.indexOf("if (!CssFramework.elementoVisibilePerSegnalazioniConflitti(it)) continue;") > 0, cache);
    assert.ok(!/\bthis\.[A-Za-z_]/.test(cache), "dentro le funzioni locali del reflow this non e' il CssFramework");
});
