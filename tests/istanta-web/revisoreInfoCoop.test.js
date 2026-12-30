/*
 * IST-677: le info della scheda del revisore di Coop mostrano i campi del tracciato Coop.
 *
 * L'archivio Coop e' nato come copia di quello di Edro21 (I20-1107), e il riquadro delle info della scheda
 * mostrava i campi di Edro21: Meccanica, Localismo, Distintivita', Territorialita', Tipo_tema, Sez. Volantino,
 * Ruolo e Note Category. Coop vuole tema, Descrizione_depliant, settore, reparto, Descrizione2, EAN, format_1 e
 * format_2, sopra le note per impaginato. Sulla referenza singola il valore della referenza; sul gruppo il
 * valore comune alle referenze, o "Dati misti" con tra parentesi quello della pilota; l'EAN del gruppo elenca
 * gli EAN delle referenze.
 *
 * Gli script di agenzia non si caricano sotto Node (estendono IAgenzia della pagina): il metodo si prende dal
 * sorgente e gira su una pagina finta quel tanto che basta.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

function archivio(cliente) {
    return fs.readFileSync(path.join(__dirname, "..", "..", "Istanta", "ScriptAgenzia", cliente, "agenzia.js"), "utf8").replace(/\r/g, "");
}

/// Il testo di un metodo della classe dello script di agenzia, da "    nome(" alla sua graffa di chiusura.
function metodo(testo, nome) {
    const inizio = testo.indexOf("\n    " + nome + "(");
    assert.ok(inizio >= 0, "manca " + nome);
    return testo.substring(inizio + 1, testo.indexOf("\n    }\n", inizio) + "\n    }".length);
}

const CAMPI_COOP = {
    InfoTema: "Tema",
    InfoDescrizioneDepliant: "Descrizione depliant",
    InfoSettore: "Settore",
    InfoReparto: "Reparto",
    InfoDescrizione2: "Descrizione2",
    InfoEan: "EAN",
    InfoFormat1: "Format 1",
    InfoFormat2: "Format 2"
};
const CAMPI_EDRO21 = ["Meccanica", "Localismo", "Distintivita", "Territorialita", "Tipo_tema", "SezVolantino", "Ruolo", "NoteCat"];

/// La scheda finta: il markup del riquadro, i valori scritti nei campi per id e i riquadri nascosti.
function pagina() {
    const stato = { markup: null, valori: {}, nascosti: [] };
    const $ = function (html) {
        stato.markup = html;
        return {
            find(sel) {
                return { val(v) { stato.valori[sel.replace(/^#/, "")] = v; } };
            }
        };
    };
    const htmlItem = {
        find(sel) {
            return {
                append() { },
                show() { },
                hide() { stato.nascosti.push(sel); },
                css() { }
            };
        }
    };
    return { stato, $, htmlItem };
}

/// Il metodo dello script di Coop sulla pagina finta, con la lista del revisore data.
function eseguiCoop(lista, dataItem) {
    const p = pagina();
    const revInstance = { List: lista, modalitaSottogruppi: false };
    const oggetto = new Function("$", "revInstance", "keyScattoCodiceGruppo", "keyScattoCodiceSottogruppo",
        "return {\n" + metodo(archivio("coopfi"), "aggiungiCampiRevisioneArchivio") + "\n};")(
        p.$, revInstance, "Scatto.CodiceGruppo", "Scatto.CodiceSottogruppo");
    oggetto.aggiungiCampiRevisioneArchivio(p.htmlItem, dataItem);
    return p.stato;
}

function record(codice, campi) {
    return Object.assign({
        "Scatto.CodiceGruppo": "7941367,7941368,8145476",
        "tema": "FRES/FRESCHIS+CONV.TAV",
        "Descrizione_depliant": "PROMO 26 - DEPLIANT B1 UFI",
        "settore": "FRESCHI",
        "reparto": "ORTOFRUTTA",
        "Descrizioni.Descrizione2": "VALFRUTTA",
        "Referenza.Ean": "800000000" + codice.slice(-4),
        "format_1": "",
        "format_2": "MG",
        "noteImpaginato": "nota " + codice
    }, campi || {});
}

function referenza(codice, campi) {
    return { isGruppo: false, recordInTracciato: record(codice, campi) };
}

/* ---- il riquadro ---- */

test("il riquadro Coop ha i campi del tracciato Coop, in sola lettura, e le note per impaginato con Salva", () => {
    const stato = eseguiCoop([], referenza("7941367"));

    const ids = [...stato.markup.matchAll(/<textarea class="form-control" readonly[^>]*id="([^"]+)"/g)].map(m => m[1]);
    assert.deepStrictEqual(ids, Object.keys(CAMPI_COOP));
    for (const [id, etichetta] of Object.entries(CAMPI_COOP)) {
        assert.ok(stato.markup.includes('<div class="col-3">' + etichetta + "\n"), "manca l'etichetta " + etichetta);
        assert.ok(stato.markup.includes('id="' + id + '"'));
    }
    assert.match(stato.markup, /id="NoteImpaginato"\n\s+campoTracciato="noteImpaginato"/);
    assert.match(stato.markup, /id="salvaNoteImpaginato"[\s\S]*salvaCampoTracciato="noteImpaginato"/);
});

test("il riquadro Coop non ha piu' i campi ereditati da Edro21", () => {
    const stato = eseguiCoop([], referenza("7941367"));

    for (const id of CAMPI_EDRO21) {
        assert.ok(!stato.markup.includes('id="' + id + '"'), "c'e' ancora " + id);
    }
    assert.doesNotMatch(stato.markup, /Meccanica|Localismo|Distintivit|Territorialit|Tipo_tema|Sez\. Volantino|Ruolo|Note Category/);
});

/* ---- referenza singola ---- */

test("sulla referenza singola ogni campo ha il valore della referenza", () => {
    const singola = referenza("7941367", { "format_1": "A+" });
    const stato = eseguiCoop([singola], singola);

    assert.deepStrictEqual(stato.valori, {
        InfoTema: "FRES/FRESCHIS+CONV.TAV",
        InfoDescrizioneDepliant: "PROMO 26 - DEPLIANT B1 UFI",
        InfoSettore: "FRESCHI",
        InfoReparto: "ORTOFRUTTA",
        InfoDescrizione2: "VALFRUTTA",
        InfoEan: "8000000001367",
        InfoFormat1: "A+",
        InfoFormat2: "MG",
        NoteImpaginato: "nota 7941367"
    });
    //Il riquadro della referenza singola parte chiuso, come prima.
    assert.deepStrictEqual(stato.nascosti, ["#dettaglioArchivioCustomContainer"]);
});

test("un campo che manca nel record resta vuoto", () => {
    const singola = { isGruppo: false, recordInTracciato: { "tema": "JOLLY" } };
    const stato = eseguiCoop([singola], singola);

    assert.strictEqual(stato.valori.InfoTema, "JOLLY");
    assert.strictEqual(stato.valori.InfoReparto, "");
    assert.strictEqual(stato.valori.InfoEan, "");
});

/* ---- gruppo ---- */

function gruppo() {
    return { isGruppo: true, recordInTracciato: { "Scatto.CodiceGruppo": "7941367,7941368,8145476" } };
}

test("sul gruppo un valore uguale per tutte le referenze si mostra cosi' com'e'", () => {
    const lista = [referenza("7941367"), referenza("7941368"), referenza("8145476")];
    const stato = eseguiCoop(lista, gruppo());

    assert.strictEqual(stato.valori.InfoTema, "FRES/FRESCHIS+CONV.TAV");
    assert.strictEqual(stato.valori.InfoReparto, "ORTOFRUTTA");
    assert.strictEqual(stato.valori.InfoFormat1, "");
    assert.deepStrictEqual(stato.nascosti, []);
});

test("sul gruppo un valore diverso fra le referenze e' Dati misti con tra parentesi quello della pilota", () => {
    const lista = [
        referenza("7941367", { "reparto": "LATTICINI" }),
        referenza("7941368", { "reparto": "ORTOFRUTTA", "StatoSelezione": 1, "noteImpaginato": "della pilota" }),
        referenza("8145476", { "reparto": "LATTICINI" })
    ];
    const stato = eseguiCoop(lista, gruppo());

    assert.strictEqual(stato.valori.InfoReparto, "Dati misti (ORTOFRUTTA)");
    assert.strictEqual(stato.valori.InfoTema, "FRES/FRESCHIS+CONV.TAV");
    assert.strictEqual(stato.valori.NoteImpaginato, "della pilota");
});

test("senza un primario la pilota e' la referenza_pilota, e senza neanche quella la prima del gruppo", () => {
    const conPilota = [
        referenza("7941367", { "settore": "FRESCHI" }),
        referenza("7941368", { "settore": "SECCHI", "referenza_pilota": "S" })
    ];
    assert.strictEqual(eseguiCoop(conPilota, gruppo()).valori.InfoSettore, "Dati misti (SECCHI)");

    const senzaPilota = [referenza("7941367", { "settore": "FRESCHI" }), referenza("7941368", { "settore": "SECCHI" })];
    assert.strictEqual(eseguiCoop(senzaPilota, gruppo()).valori.InfoSettore, "Dati misti (FRESCHI)");
});

test("Dati misti senza parentesi quando la pilota non ha il valore", () => {
    const lista = [
        referenza("7941367", { "format_1": "", "StatoSelezione": 1 }),
        referenza("7941368", { "format_1": "A+" })
    ];
    assert.strictEqual(eseguiCoop(lista, gruppo()).valori.InfoFormat1, "Dati misti");
});

test("l'EAN del gruppo elenca gli EAN delle referenze, senza ripetizioni", () => {
    const lista = [
        referenza("7941367"),
        referenza("7941368"),
        referenza("7941368"),
        referenza("8145476", { "Referenza.Ean": "" })
    ];
    assert.strictEqual(eseguiCoop(lista, gruppo()).valori.InfoEan, "8000000001367,8000000001368");
});

test("il gruppo prende solo le referenze del suo codice gruppo", () => {
    const lista = [
        referenza("7941367"),
        referenza("9999999", { "Scatto.CodiceGruppo": "9999999", "reparto": "DROGHERIA" }),
        gruppo()
    ];
    const stato = eseguiCoop(lista, gruppo());
    assert.strictEqual(stato.valori.InfoReparto, "ORTOFRUTTA");
    assert.strictEqual(stato.valori.InfoEan, "8000000001367");
});

/* ---- Edro21 non cambia ---- */

test("Edro21 tiene i suoi campi", () => {
    const edro21 = metodo(archivio("edro21"), "aggiungiCampiRevisioneArchivio");
    for (const id of ["Meccanica", "Localismo", "Distintivita", "Territorialita", "Tipo_tema", "SezVolantino", "Ruolo", "NoteCat"]) {
        assert.ok(edro21.includes('id="' + id + '"'), "Edro21 ha perso " + id);
    }
    assert.ok(!edro21.includes("InfoReparto"));
});
