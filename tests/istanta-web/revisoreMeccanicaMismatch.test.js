/*
 * I20-1292: nel revisore di Edro21 la meccanica diversa fra le aree si segnala come gli altri campi osservati.
 *
 * Il revisore manda al server i campi da confrontare fra le aree (getCampiToCheckMismatch dello script di
 * agenzia); il server, RevisoreController.getListaRevisione2, mette in metaKeyInMismatch quelli che per la
 * stessa referenza dello stesso gruppo hanno valori diversi, con le aree di ogni valore. Edro21 osservava il
 * primario del gruppo, la nota esempio, il localismo e lo stato di selezione: ora anche meccanica_origine, la
 * colonna MECCANICA della lista, quella che il campo Meccanica della scheda mostra. Il campo prende l'avviso e
 * la meccanica di ogni area, e le frecce delle aree la cambiano.
 *
 * Gli script di agenzia non si caricano sotto Node (estendono IAgenzia della pagina): i metodi si prendono dal
 * sorgente. addMismatchKeyVisual (components.js) e applicaModificheDiAreaPerChiaviMismatch (revisore.js) sono
 * quelli veri, su una pagina finta quel tanto che basta.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const Revisore = require("../../Istanta/wwwroot/js/revisore.js");

function sorgente(...percorso) {
    return fs.readFileSync(path.join(__dirname, "..", "..", ...percorso), "utf8").replace(/\r/g, "");
}

function archivio(cliente) {
    return sorgente("Istanta", "ScriptAgenzia", cliente, "agenzia.js");
}

/// Il testo di un metodo della classe dello script di agenzia, da "    nome(" alla sua graffa di chiusura.
function metodo(testo, nome) {
    const inizio = testo.indexOf("\n    " + nome + "(");
    assert.ok(inizio >= 0, "manca " + nome);
    return testo.substring(inizio + 1, testo.indexOf("\n    }\n", inizio) + "\n    }".length);
}

const components = sorgente("Istanta", "wwwroot", "js", "components.js");
const inizioVisual = components.indexOf("function addMismatchKeyVisual(");
const addMismatchKeyVisual = new Function(
    components.substring(inizioVisual, components.indexOf("\n}\n", inizioVisual) + 2) + "\nreturn addMismatchKeyVisual;")();

/// Un elemento della pagina: attributi, valore, testo e stile, con la sua etichetta accanto.
function elemento(id) {
    const el = { id: id, attributi: { id: id }, valore: "", testo: "", stile: {}, etichetta: null, figli: [] };
    return el;
}

/// Il $ della pagina finta: avvolge un elemento, o cerca per id i campi della vista per gruppi.
function crea$(pagina) {
    function avvolgi(el) {
        const api = {
            0: el,
            length: el ? 1 : 0,
            attr(nome, valore) { if (valore === undefined) { return el.attributi[nome]; } el.attributi[nome] = Array.isArray(valore) ? valore.join(",") : String(valore); return api; },
            val(v) { if (v === undefined) { return el.valore; } el.valore = v; return api; },
            text(t) { if (t === undefined) { return el.testo; } el.testo = t; return api; },
            css(k, v) { el.stile[k] = v; return api; },
            is(sel) { return sel.includes("textarea") && el.tag === "textarea"; },
            prepend(html) { el.testo = html + el.testo; return api; },
            parent() {
                return { find: (sel) => avvolgi(el.etichetta && sel === "label[for='" + el.id + "']" ? el.etichetta : null) };
            },
            find(sel) {
                if (sel === "[mismatch]") {
                    const conMismatch = el.figli.filter(f => f.attributi.mismatch != null);
                    return { each(fn) { conMismatch.forEach((f, i) => fn.call(f, i, f)); } };
                }
                return avvolgi(el.figli.find(f => "#" + f.id === sel) || null);
            }
        };
        if (!el) {
            api.prepend = () => api;
        }
        return api;
    }
    const $ = function (x) {
        if (x === "#filtraPerGruppiOSingoli") {
            return { val: () => pagina.vista };
        }
        return avvolgi(x);
    };
    $.avvolgi = avvolgi;
    return $;
}

/// Lo script di agenzia di un cliente con i metodi che servono, sulla pagina finta.
function agenzia(cliente, pagina) {
    const testo = archivio(cliente);
    const $ = crea$(pagina);
    const corpo = ["segnaMeccanicaInMismatch", "regoleDiVisualizzazioneCampiInMismatch", "getCampiToCheckMismatch"]
        .map(n => metodo(testo, n)).join(",\n");
    return { oggetto: new Function("addMismatchKeyVisual", "$", "return {\n" + corpo + "\n};")(addMismatchKeyVisual, $), $: $ };
}

/// La scheda della vista per gruppi: il campo Meccanica con la sua etichetta.
function scheda() {
    const campo = elemento("Meccanica");
    campo.tag = "textarea";
    campo.etichetta = elemento("labelMeccanica");
    campo.etichetta.testo = "Meccanica";
    const box = elemento("box");
    box.figli.push(campo);
    return { campo, box };
}

//Lo scatto 3013793 del file del 23/11: PUNTI in SuperStore Lazio, PUNTI + TP nelle altre aree SuperStore.
function recordConMeccanicaDiversa() {
    return {
        meccanica_origine: "PUNTI",
        metaKeyInMismatch: [{
            key: "meccanica_origine",
            values: [
                { value: "PUNTI", origins: ["SSLA"] },
                { value: "PUNTI + TP", origins: ["SSEM", "SSLI", "SSPI", "SSSA", "SSTO"] }
            ]
        }]
    };
}

/* ---- quali campi si osservano ---- */

test("Edro21 osserva anche la meccanica, oltre ai campi di prima", () => {
    const { oggetto } = agenzia("edro21", { vista: "gruppi" });

    assert.deepStrictEqual(oggetto.getCampiToCheckMismatch(),
        ["PrimarioGruppo", "nota_esempio", "localismo", "StatoSelezione", "meccanica_origine"]);
});

test("Coop non osserva la meccanica: i suoi campi restano quelli di prima", () => {
    const { oggetto } = agenzia("coopfi", { vista: "gruppi" });

    assert.deepStrictEqual(oggetto.getCampiToCheckMismatch(), ["PrimarioGruppo", "nota_esempio", "localismo", "StatoSelezione"]);
});

test("la scritta Meccanica e' l'etichetta del campo, cosi' l'avviso le si mette accanto", () => {
    assert.match(archivio("edro21"), /<label for="Meccanica">Meccanica<\/label>\n          <textarea class="form-control" readonly style="height:33\.5px;" id="Meccanica"/);
});

test("il campo Meccanica si segna sul gruppo con la pilota e sulla referenza con se stessa", () => {
    const archivioRevisione = metodo(archivio("edro21"), "aggiungiCampiRevisioneArchivio");

    assert.match(archivioRevisione, /\$elem\.find\('#Meccanica'\)\.val\(pilota\.recordInTracciato\.meccanica_origine\);\n            this\.segnaMeccanicaInMismatch\(\$elem\.find\('#Meccanica'\), pilota\.recordInTracciato\);/);
    assert.match(archivioRevisione, /\$elem\.find\('#Meccanica'\)\.val\(dataItem\.recordInTracciato\.meccanica_origine\);\n            this\.segnaMeccanicaInMismatch\(\$elem\.find\('#Meccanica'\), dataItem\.recordInTracciato\);/);
});

/* ---- l'avviso sul campo e le aree ---- */

test("con la meccanica diversa fra le aree il campo prende l'avviso e la meccanica di ogni area", () => {
    const pagina = { vista: "gruppi" };
    const { oggetto, $ } = agenzia("edro21", pagina);
    const { campo } = scheda();
    campo.valore = "PUNTI";

    oggetto.segnaMeccanicaInMismatch($.avvolgi(campo), recordConMeccanicaDiversa());

    assert.strictEqual(campo.attributi.mismatch, "val");
    assert.strictEqual(campo.attributi["SSLA-val"], "PUNTI");
    assert.strictEqual(campo.attributi["SSEM_SSLI_SSPI_SSSA_SSTO-val"], "PUNTI + TP");
    assert.match(campo.etichetta.testo, /<svg[^>]*aria-label="avviso"/);
    assert.match(campo.etichetta.testo, /Meccanica$/);
});

test("scorrendo le aree il campo mostra la meccanica dell'area scelta", () => {
    const pagina = { vista: "gruppi" };
    const { oggetto, $ } = agenzia("edro21", pagina);
    const { campo, box } = scheda();
    campo.valore = "PUNTI";
    oggetto.segnaMeccanicaInMismatch($.avvolgi(campo), recordConMeccanicaDiversa());

    global.$ = $;
    try {
        const revisore = Object.create(Revisore.prototype);
        revisore.applicaModificheDiAreaPerChiaviMismatch(["SSEM", "SSLI", "SSPI", "SSSA", "SSTO"], $.avvolgi(box), null);
        assert.strictEqual(campo.valore, "PUNTI + TP");

        revisore.applicaModificheDiAreaPerChiaviMismatch(["SSLA"], $.avvolgi(box), null);
        assert.strictEqual(campo.valore, "PUNTI");
    }
    finally {
        delete global.$;
    }
});

test("con la stessa meccanica in tutte le aree il campo resta com'e'", () => {
    const { oggetto, $ } = agenzia("edro21", { vista: "gruppi" });
    const { campo } = scheda();
    //Un'altra differenza, sul localismo: la meccanica non c'entra.
    const record = {
        meccanica_origine: "PUNTI",
        metaKeyInMismatch: [{ key: "localismo", values: [{ value: "S", origins: ["SSLA"] }, { value: "", origins: ["SSEM"] }] }]
    };

    oggetto.segnaMeccanicaInMismatch($.avvolgi(campo), record);
    oggetto.segnaMeccanicaInMismatch($.avvolgi(campo), { meccanica_origine: "PUNTI" });

    assert.strictEqual(campo.attributi.mismatch, undefined);
    assert.strictEqual(campo.etichetta.testo, "Meccanica");
});

test("nella vista per singoli niente avviso, come per l'etichetta delle aree", () => {
    const { oggetto, $ } = agenzia("edro21", { vista: "singoli" });
    const { campo } = scheda();

    oggetto.segnaMeccanicaInMismatch($.avvolgi(campo), recordConMeccanicaDiversa());

    assert.strictEqual(campo.attributi.mismatch, undefined);
    assert.strictEqual(campo.etichetta.testo, "Meccanica");
});
