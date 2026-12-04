/*
 * TASK-0dd7fb81: le opzioni dell'esportazione verso Correggo, accese per cliente nelle Impostazioni
 * (settings del SourceCustomPlugin, sezione esportazioneCorreggo):
 *   - campo Pagine: "1-4", "3,7,9", "1-4,7"; PDF, pagine e box inviati sono solo quelli; vuoto, tutto;
 *     un intervallo sbagliato o una pagina che non c'e' fermano l'export prima di svuotare;
 *   - Alias della promo: compilato, il pacchetto porta "promo": { "promoAlias": ... }; vuoto, come prima.
 * Solo per il tipo di export CORREGGO.
 *
 * Il modulo esportazioneCorreggo.js e la schermata si caricano come sono; l'intervallo lo legge il
 * confronti.pagineDellIntervallo vero. L'esportazione, che vive in InDesign, si prova sul sorgente.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");
const EsportazioneCorreggo = require("../../plugin/esportazioneCorreggo");
const SchermataImpostazioni = require("../../plugin/impostazioni/schermata");
const confronti = require("../../plugin/confronti.js");

const FICO = leggiFileDelPlugin("ficoProcess.js").replace(/\r/g, "");
const HTML = leggiFileDelPlugin("index.html").replace(/\r/g, "");

const DODICI = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];
const intervallo = (testo) => confronti.pagineDellIntervallo(testo);
const leggi = (testo, nomi = DODICI) => EsportazioneCorreggo.pagineDaEsportare(testo, nomi, intervallo);

/// pluginMiddleware.valoreImpostazione con le voci date accese nella sezione esportazioneCorreggo.
function valoriCon(accese) {
    return (idSezione, idVoce) => (idSezione === "esportazioneCorreggo" && accese.includes(idVoce) ? true : null);
}

/* ---- il campo Pagine ---- */

test("un intervallo esporta le sue pagine", () => {
    assert.deepStrictEqual(leggi("1-4"), { pagine: ["1", "2", "3", "4"], errore: null });
});

test("pagine singole separate da virgola, anche con spazi", () => {
    assert.deepStrictEqual(leggi(" 3, 7 ,9 "), { pagine: ["3", "7", "9"], errore: null });
});

test("intervalli e pagine singole insieme, nell'ordine del documento e senza ripetizioni", () => {
    assert.deepStrictEqual(leggi("9,1-3,2"), { pagine: ["1", "2", "3", "9"], errore: null });
});

test("campo vuoto: tutte le pagine, come prima", () => {
    for (const vuoto of ["", "   ", null, undefined]) {
        assert.deepStrictEqual(leggi(vuoto), { pagine: null, errore: null }, JSON.stringify(vuoto));
    }
});

test("un testo che non e' un intervallo ferma l'export e dice quale pezzo non va", () => {
    for (const [testo, pezzo] of [["4-1", "4-1"], ["3,a", "a"], ["1--4", "1--4"], ["2,,5", ""]]) {
        const letto = leggi(testo);
        assert.strictEqual(letto.pagine, null, testo);
        assert.match(letto.errore, new RegExp("'" + pezzo + "'"), testo);
    }
});

test("una pagina che il documento non ha ferma l'export e viene nominata", () => {
    assert.deepStrictEqual(leggi("10-14"), { pagine: null, errore: "il documento non ha le pagine 13, 14" });
    assert.deepStrictEqual(leggi("0"), { pagine: null, errore: "il documento non ha la pagina 0" });
});

test("le pagine si confrontano per nome, come le chiama il documento", () => {
    assert.deepStrictEqual(leggi("2-3", ["2", "3", "4", "5"]), { pagine: ["2", "3"], errore: null });
    assert.deepStrictEqual(leggi("1", ["2", "3"]).errore, "il documento non ha la pagina 1");
});

test("pagine incluse e pageRange del PDF", () => {
    assert.strictEqual(EsportazioneCorreggo.includePagina(null, "7"), true);
    assert.strictEqual(EsportazioneCorreggo.includePagina(["3", "7"], "7"), true);
    assert.strictEqual(EsportazioneCorreggo.includePagina(["3", "7"], "8"), false);
    assert.strictEqual(EsportazioneCorreggo.pageRange(null), "");
    assert.strictEqual(EsportazioneCorreggo.pageRange(["1", "2", "3", "4", "9"]), "1,2,3,4,9");
});

/* ---- l'alias della promo ---- */

test("l'alias va nella promo del pacchetto, senza spazi ai lati", () => {
    assert.deepStrictEqual(EsportazioneCorreggo.promoDelPacchetto("  Natale Speciale "), { promoAlias: "Natale Speciale" });
});

test("senza alias il pacchetto non ha la promo, come prima", () => {
    for (const vuoto of ["", "   ", null, undefined]) {
        assert.strictEqual(EsportazioneCorreggo.promoDelPacchetto(vuoto), null, JSON.stringify(vuoto));
    }
});

/* ---- quando si vedono i campi ---- */

test("con l'export CORREGGO si vedono solo i campi con la voce accesa", () => {
    assert.deepStrictEqual(EsportazioneCorreggo.opzioniVisibili("CORREGGO", valoriCon(["intervalloPagine", "promoAlias"])),
        { intervalloPagine: true, promoAlias: true });
    assert.deepStrictEqual(EsportazioneCorreggo.opzioniVisibili("CORREGGO", valoriCon(["promoAlias"])),
        { intervalloPagine: false, promoAlias: true });
});

test("con un altro tipo di export, o senza le voci, i campi non si vedono", () => {
    for (const codice of ["VOL", "WEB", "POP", null]) {
        assert.deepStrictEqual(EsportazioneCorreggo.opzioniVisibili(codice, valoriCon(["intervalloPagine", "promoAlias"])),
            { intervalloPagine: false, promoAlias: false }, String(codice));
    }
    //Edro21: niente settings, valoreImpostazione da' null.
    assert.deepStrictEqual(EsportazioneCorreggo.opzioniVisibili("CORREGGO", () => null), { intervalloPagine: false, promoAlias: false });
});

/* ---- la schermata Impostazioni ---- */

test("la schermata Impostazioni gestisce le due opzioni e mostra disattivata quella che non conosce", () => {
    const settings = {
        sezioni: [{
            id: "esportazioneCorreggo", titolo: "Esportazione Correggo", voci: [
                { id: "intervalloPagine", tipo: "opzioneExportCorreggo", etichetta: "Intervallo di pagine", valore: true, modificabile: true },
                { id: "promoAlias", tipo: "opzioneExportCorreggo", etichetta: "Alias della promo", valore: false, modificabile: true },
                { id: "inventata", tipo: "opzioneExportCorreggo", etichetta: "Inventata", valore: true, modificabile: true }
            ]
        }]
    };
    const valoreDi = (s, v) => settings.sezioni[0].voci.find(x => x.id === v).valore;

    const voci = SchermataImpostazioni.sezioniDaMostrare(settings, valoreDi, {})[0].voci;

    assert.deepStrictEqual(voci.map(v => [v.id, v.gestita, v.modificabile, v.valore]), [
        ["intervalloPagine", true, true, true],
        ["promoAlias", true, true, false],
        ["inventata", false, false, true]
    ]);
});

/* ---- l'esportazione, sul sorgente ---- */

const ESPORTAZIONE = (() => {
    const inizio = FICO.indexOf("processCorreggoExport: async function");
    return FICO.substring(inizio, FICO.indexOf('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/', inizio) + 200);
})();

test("il campo Pagine si legge e si controlla prima di svuotare il volantino gia' esportato", () => {
    const lettura = ESPORTAZIONE.indexOf("EsportazioneCorreggo.pagineDaEsportare($(\"#paginePerCorreggo\").val()");
    const blocco = ESPORTAZIONE.indexOf('messaggioUtente("Code FIP-20 Esportazione verso Correggo non avviata');
    const svuota = ESPORTAZIONE.indexOf('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/');

    assert.ok(lettura > 0, "manca la lettura del campo Pagine");
    assert.ok(lettura < blocco && blocco < svuota, "il controllo va prima dello svuotamento");
    assert.ok(ESPORTAZIONE.includes("(testo) => confronti.pagineDellIntervallo(testo)"), "l'intervallo si legge come nello svuotamento");
});

test("pagine, box e PDF sono quelli delle pagine scelte; il controllo delle primarie anche", () => {
    assert.match(ESPORTAZIONE, /let pItem = pages\.item\(p\);\s*\/\/[^\n]*\n\s*if \(!EsportazioneCorreggo\.includePagina\(pagineScelte, pItem\.name\)\) \{\s*continue;/);
    assert.ok(ESPORTAZIONE.includes("app.pdfExportPreferences.pageRange = EsportazioneCorreggo.pageRange(pagineScelte);"));
    assert.ok(ESPORTAZIONE.includes("ficoProcess.boxSenzaPrimariaPerCorreggo(app.activeDocument, listaKit.records, pagineScelte)"));
});

test("l'alias entra nel pacchetto solo se c'e', e solo con la voce accesa", () => {
    assert.ok(ESPORTAZIONE.includes('const promoDelPacchetto = opzioniCorreggo.promoAlias ? EsportazioneCorreggo.promoDelPacchetto($("#aliasPromoCorreggo").val()) : null;'));
    assert.match(ESPORTAZIONE, /let pack = \{lista:resultEsportazioneDato, pagine:pagsData\};\s*\/\/[^\n]*\n\s*if \(promoDelPacchetto != null\) \{\s*pack\.promo = promoDelPacchetto;/);
});

test("la scheda Esporta ha i due campi, nascosti finche' non servono, e la scelta del tipo li aggiorna", () => {
    for (const id of ["opzioniExportCorreggo", "rigaPagineCorreggo", "rigaAliasCorreggo"]) {
        assert.match(HTML, new RegExp('id="' + id + '" style="display: none;'), id);
    }
    assert.ok(HTML.includes('id="paginePerCorreggo"') && HTML.includes('id="aliasPromoCorreggo"'));
    const scelta = FICO.substring(FICO.indexOf("selezionatoTipoDiExport: function"), FICO.indexOf("creaBannerAvviso: function"));
    assert.ok(scelta.includes("this.mostraOpzioniCorreggo(res.valido && objTipoExport != null ? objTipoExport.codice : null);"));
});

test("TASK-1cbe82be: i campi stanno a sinistra come tendina e pulsante, larghi la riga e alti da leggersi", () => {
    //.row allinea a flex-end: in colonna vuol dire a destra. Il contenitore stende le righe, con un margine a destra.
    const contenitore = HTML.match(/<div class="row" id="opzioniExportCorreggo" style="([^"]*)"/);
    assert.ok(contenitore, "contenitore delle opzioni non trovato");
    assert.match(contenitore[1], /flex-direction: column;/);
    assert.match(contenitore[1], /align-items: stretch;/);
    assert.match(contenitore[1], /margin-right: 12px;/);
    assert.doesNotMatch(contenitore[1], /margin-left/);

    //Le righe senza i margini laterali di .row>*: l'ultima sarebbe rientrata di 8 px.
    assert.match(HTML, /<div id="rigaPagineCorreggo" style="display: none; flex-direction: column; margin: 0 0 8px 0;">/);
    assert.match(HTML, /<div id="rigaAliasCorreggo" style="display: none; flex-direction: column; margin: 0;">/);

    //Le caselle larghe tutta la riga e alte 32 px, come gli altri campi di testo del Plugin.
    for (const id of ["paginePerCorreggo", "aliasPromoCorreggo"]) {
        const casella = HTML.match(new RegExp('<input type="text" id="' + id + '"[^>]*?style="([^"]*)"'));
        assert.ok(casella, id);
        assert.match(casella[1], /width: 100%;/, id);
        assert.match(casella[1], /height: 32px;/, id);
        assert.match(casella[1], /font-size: 14px;/, id);
        assert.match(casella[1], /box-sizing: border-box;/, id);
    }
});
