/*
 * TASK-0dd7fb81: le opzioni dell'esportazione verso Correggo, accese per cliente nelle Impostazioni
 * (settings del SourceCustomPlugin, sezione esportazioneCorreggo):
 *   - campo Pagine: "1-4", "3,7,9", "1-4,7"; PDF, pagine e box inviati sono solo quelli; vuoto, tutto;
 *     un intervallo sbagliato o una pagina che non c'e' fermano l'export prima di svuotare;
 *   - Alias della promo: compilato, il pacchetto porta "promo": { "promoAlias": ... }; vuoto, come prima.
 * Solo per il tipo di export Correggo, riconosciuto dal titolo e non dal codice (TASK-7761b5e1).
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
const INDEX_NEW = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");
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

/* ---- quale tipo di export e' Correggo ---- */

test("TASK-7761b5e1: l'export Correggo si riconosce dal titolo, senza spazi ai lati e senza badare alle maiuscole", () => {
    for (const titolo of ["Correggo", "CORREGGO", "correggo", "  Correggo "]) {
        assert.strictEqual(EsportazioneCorreggo.eCorreggo(titolo), true, JSON.stringify(titolo));
    }
});

test("TASK-7761b5e1: un titolo diverso, anche se contiene correggo, o vuoto non e' l'export Correggo", () => {
    for (const titolo of ["Qualita_CorreggoWEB", "Correggo WEB", "VOL", "", "   ", null, undefined]) {
        assert.strictEqual(EsportazioneCorreggo.eCorreggo(titolo), false, JSON.stringify(titolo));
    }
});

test("TASK-7761b5e1: col titolo Correggo i campi si vedono qualunque sia il codice; il codice CORREGGO da solo non basta", () => {
    const tipi = [{ titolo: "Correggo", codice: "Qualita_CorreggoWEB" }, { titolo: "Stampa web", codice: "CORREGGO" }];
    const visibili = tipi.map(t => EsportazioneCorreggo.opzioniVisibili(t.titolo, valoriCon(["intervalloPagine", "promoAlias"])));
    assert.deepStrictEqual(visibili, [{ intervalloPagine: true, promoAlias: true }, { intervalloPagine: false, promoAlias: false }]);
});

test("TASK-7761b5e1: Plugin e scheda Esporta scelgono l'export Correggo dal titolo, la joboption resta quella del codice", () => {
    const membro = FICO.substring(FICO.indexOf("eExportCorreggo: function"), FICO.indexOf("mostraOpzioniCorreggo: function"));
    assert.ok(membro.includes("EsportazioneCorreggo.eCorreggo(tipoExport.titolo)"), "ficoProcess.eExportCorreggo legge il titolo");
    assert.ok(INDEX_NEW.includes("if (ficoProcess.eExportCorreggo(itemTipoExport)) {"), "indexNew sceglie dal titolo");
    assert.ok(!INDEX_NEW.includes('itemTipoExport.codice == "CORREGGO"'), "niente piu' scelta dal codice");
    for (const f of ["opzioniVisibili", "simboloDiCensura", "livelloDeiBollini"]) {
        assert.ok(FICO.includes("EsportazioneCorreggo." + f + "(tipoExportObj.titolo,"), f);
        assert.ok(!FICO.includes("EsportazioneCorreggo." + f + "(tipoExportObj.codice,"), f + " col codice");
    }
    assert.ok(FICO.includes("app.pdfExportPresets.itemByName(tipoExportObj.codice)"), "la joboption si cerca ancora per codice");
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
    //Senza la sezione nei settings valoreImpostazione da' null.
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
    //I20-1316: con in piu' le pagine nascoste, i cui box non si esportano.
    assert.ok(ESPORTAZIONE.includes("ficoProcess.boxSenzaPrimariaPerCorreggo(app.activeDocument, listaKit.records, pagineScelte, pagineNascoste)"));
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
    assert.ok(scelta.includes("this.mostraOpzioniCorreggo(res.valido && objTipoExport != null ? objTipoExport.titolo : null);"));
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

/* ---- I20-1316: le pagine nascoste ---- */

/// valoreImpostazione con pagineNascoste accesa o no e la sigla data nella voce simboloCensura.
function valoriCensura(accesa, sigla) {
    return (idSezione, idVoce) => {
        if (idSezione !== "esportazioneCorreggo") {
            return null;
        }
        if (idVoce === "pagineNascoste") {
            return accesa;
        }
        return idVoce === "simboloCensura" ? sigla : null;
    };
}

const nascondi = (testo, nomi = DODICI) => EsportazioneCorreggo.pagineDaNascondere(testo, nomi, intervallo);

test("I20-1316: il campo Pagine nascoste c'e' solo per CORREGGO, con la voce accesa e la sigla del simbolo", () => {
    assert.strictEqual(EsportazioneCorreggo.simboloDiCensura("CORREGGO", valoriCensura(true, "CENSURA")), "CENSURA");
    assert.strictEqual(EsportazioneCorreggo.simboloDiCensura("CORREGGO", valoriCensura(true, "  CENSURA ")), "CENSURA");
    //Voce spenta o assente, sigla vuota o assente, altro export, cliente senza settings: niente campo.
    assert.strictEqual(EsportazioneCorreggo.simboloDiCensura("CORREGGO", valoriCensura(false, "CENSURA")), null);
    assert.strictEqual(EsportazioneCorreggo.simboloDiCensura("CORREGGO", valoriCensura(null, "CENSURA")), null);
    assert.strictEqual(EsportazioneCorreggo.simboloDiCensura("CORREGGO", valoriCensura(true, "")), null);
    assert.strictEqual(EsportazioneCorreggo.simboloDiCensura("CORREGGO", valoriCensura(true, "   ")), null);
    assert.strictEqual(EsportazioneCorreggo.simboloDiCensura("CORREGGO", valoriCensura(true, null)), null);
    assert.strictEqual(EsportazioneCorreggo.simboloDiCensura("CORREGGO", valoriCensura(true, true)), null);
    assert.strictEqual(EsportazioneCorreggo.simboloDiCensura("VOL", valoriCensura(true, "CENSURA")), null);
    assert.strictEqual(EsportazioneCorreggo.simboloDiCensura("CORREGGO", () => null), null);
    //Le opzioni di prima non cambiano.
    assert.deepStrictEqual(EsportazioneCorreggo.opzioniVisibili("CORREGGO", valoriCensura(true, "CENSURA")), { intervalloPagine: false, promoAlias: false });
});

test("I20-1316: le pagine nascoste si leggono come il campo Pagine; vuoto, nessuna", () => {
    assert.deepStrictEqual(nascondi("3,5"), { pagine: ["3", "5"], errore: null });
    assert.deepStrictEqual(nascondi("9,1-3"), { pagine: ["1", "2", "3", "9"], errore: null });
    for (const vuoto of ["", "  ", null, undefined]) {
        assert.deepStrictEqual(nascondi(vuoto), { pagine: [], errore: null }, JSON.stringify(vuoto));
    }
    assert.deepStrictEqual(nascondi("15"), { pagine: [], errore: "il documento non ha la pagina 15" });
    assert.match(nascondi("4-1").errore, /'4-1'/);
    assert.deepStrictEqual(nascondi("3,a").pagine, []);
});

test("I20-1316: si coprono le pagine nascoste che si esportano; i box di una pagina nascosta no", () => {
    assert.strictEqual(EsportazioneCorreggo.nascondePagina(["3", "5"], "5"), true);
    assert.strictEqual(EsportazioneCorreggo.nascondePagina(["3", "5"], 4), false);
    assert.strictEqual(EsportazioneCorreggo.nascondePagina([], "3"), false);
    assert.strictEqual(EsportazioneCorreggo.nascondePagina(null, "3"), false);
    assert.deepStrictEqual(EsportazioneCorreggo.pagineDaCoprire(["3", "5"], null), ["3", "5"]);
    assert.deepStrictEqual(EsportazioneCorreggo.pagineDaCoprire(["3", "5"], ["1", "2", "3", "4"]), ["3"]);
    assert.deepStrictEqual(EsportazioneCorreggo.pagineDaCoprire([], null), []);
});

test("I20-1316: il simbolo si ingrandisce in proporzione fino al primo lato della pagina e si centra", () => {
    //Pagina 600 x 800 a partire da x 0, y 0; simbolo 162 x 97 (il riquadro dell'allegato).
    const largo = EsportazioneCorreggo.simboloCentrato([0, 0, 800, 600], { larghezza: 162, altezza: 97 });
    assert.ok(Math.abs(largo.fattore - 600 / 162) < 1e-9);
    assert.ok(Math.abs(largo.x - 0) < 1e-9);
    assert.ok(Math.abs(largo.y - (800 - 97 * 600 / 162) / 2) < 1e-9);
    //Un simbolo alto tocca prima i lati in alto e in basso; la pagina di destra di uno spread ha x che non parte da 0.
    const alto = EsportazioneCorreggo.simboloCentrato([0, 600, 800, 1200], { larghezza: 100, altezza: 400 });
    assert.strictEqual(alto.fattore, 2);
    assert.strictEqual(alto.x, 600 + (600 - 200) / 2);
    assert.strictEqual(alto.y, 0);
    //Gia' della misura giusta: fattore 1, nessuno spostamento.
    assert.deepStrictEqual(EsportazioneCorreggo.simboloCentrato([0, 0, 800, 600], { larghezza: 600, altezza: 300 }), { fattore: 1, x: 0, y: 250 });
});

test("I20-1316: il logo del simbolo dalla risposta di Istanta, o perche' non c'e'", () => {
    assert.deepStrictEqual(EsportazioneCorreggo.logoDelSimbolo({ esito: true, error: "", item: { sigla: "CENSURA", nome: "censura.idms", guidId: "g-1" } }, "CENSURA"),
        { nome: "censura.idms", guidId: "g-1", errore: null });
    assert.match(EsportazioneCorreggo.logoDelSimbolo({ esito: false, error: "System.Exception: not_found\n   at ..." }, "CENSURA").errore,
        /il simbolo di censura «CENSURA» non e' nell'archivio Loghi\/Bolli/);
    assert.strictEqual(EsportazioneCorreggo.logoDelSimbolo({ esito: false, error: "System.Exception: altro\n   at riga" }, "X").errore,
        "Istanta non ha restituito il simbolo di censura «X»: System.Exception: altro");
    assert.match(EsportazioneCorreggo.logoDelSimbolo(null, "X").errore, /Istanta non ha risposto/);
    assert.match(EsportazioneCorreggo.logoDelSimbolo({ esito: true, item: { sigla: "X", nome: "" , guidId: "g" } }, "X").errore, /non ha un file/);
});

test("I20-1316: la schermata Impostazioni gestisce le voci nuove e scrive la sigla del simbolo", () => {
    const settings = {
        sezioni: [{
            id: "esportazioneCorreggo", titolo: "Esportazione Correggo", voci: [
                { id: "pagineNascoste", tipo: "opzioneExportCorreggo", etichetta: "Pagine nascoste", valore: true, modificabile: true },
                { id: "simboloCensura", tipo: "opzioneExportCorreggo", etichetta: "Simbolo di censura", valore: "CENSURA", modificabile: true }
            ]
        }]
    };
    const valoreDi = (s, v) => settings.sezioni[0].voci.find(x => x.id === v).valore;

    const voci = SchermataImpostazioni.sezioniDaMostrare(settings, valoreDi, {})[0].voci;

    assert.deepStrictEqual(voci.map(v => [v.id, v.gestita, v.modificabile, v.testo, v.valore]), [
        ["pagineNascoste", true, true, false, true],
        ["simboloCensura", true, true, true, "CENSURA"]
    ]);
    const SCHERMATA = leggiFileDelPlugin("impostazioni/schermata.js").replace(/\r/g, "");
    assert.match(SCHERMATA, /if \(voce\.testo\) \{\s*return this\._voceTesto\(idSezione, voce\);/);
    assert.match(SCHERMATA, /campo\.on\("change", \(\) => \{[\s\S]*?this\.cambiaVoce\(idSezione, voce\.id, nuovo\);/);
});

test("I20-1316: le pagine nascoste e il simbolo si controllano prima di svuotare il volantino gia' esportato", () => {
    const lettura = ESPORTAZIONE.indexOf('EsportazioneCorreggo.pagineDaNascondere($("#pagineNascostePerCorreggo").val()');
    const bloccoCampo = ESPORTAZIONE.indexOf('messaggioUtente("Code FIP-21 Esportazione verso Correggo non avviata');
    const simbolo = ESPORTAZIONE.indexOf("await ficoProcess.simboloDiCensuraNeiLoghi(siglaCensura)");
    const bloccoSimbolo = ESPORTAZIONE.indexOf('messaggioUtente("Code FIP-22 Esportazione verso Correggo non avviata');
    const primarie = ESPORTAZIONE.indexOf("ficoProcess.boxSenzaPrimariaPerCorreggo(");
    const svuota = ESPORTAZIONE.indexOf('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/');

    assert.ok(lettura > 0 && bloccoCampo > lettura, "manca la lettura del campo Pagine nascoste");
    assert.ok(bloccoCampo < primarie && primarie < simbolo, "il simbolo si scarica dopo i controlli");
    assert.ok(simbolo < bloccoSimbolo && bloccoSimbolo < svuota, "il simbolo va scaricato prima dello svuotamento");
    assert.ok(ESPORTAZIONE.includes("if (pagineDaCoprire.length > 0) {"), "senza pagine da coprire il simbolo non serve");
});

test("I20-1316: la pagina nascosta va nei dati delle pagine ma senza box, e nel PDF coperta solo per il tempo dell'export", () => {
    assert.match(ESPORTAZIONE, /pagsData\.push\(\{numero:parseInt\(pItem\.name\), bounds:page_data_bounds\}\);\s*(\/\/[^\n]*\n\s*)*if \(EsportazioneCorreggo\.nascondePagina\(pagineNascoste, pItem\.name\)\) \{\s*continue;/);
    assert.match(ESPORTAZIONE, /try \{\s*\/\/[^\n]*\n\s*ficoProcess\.copriPagineNascoste\(app\.activeDocument, pagineDaCoprire, percorsoSimbolo\);\s*app\.activeDocument\.exportFile\(ExportFormat\.PDF_TYPE/);
    assert.match(ESPORTAZIONE, /finally \{\s*app\.pdfExportPreferences\.pageRange = "";\s*ficoProcess\.togliCoperturaPagineNascoste\(app\.activeDocument\);/);
});

test("I20-1316: nella scheda Esporta il campo Pagine nascoste e' il primo, nascosto finche' non serve", () => {
    const contenitore = HTML.substring(HTML.indexOf('id="opzioniExportCorreggo"'), HTML.indexOf('id="rigaAliasCorreggo"'));
    const nascoste = contenitore.indexOf('<div id="rigaPagineNascosteCorreggo" style="display: none;');
    assert.ok(nascoste > 0, "manca la riga delle pagine nascoste");
    assert.ok(nascoste < contenitore.indexOf('id="rigaPagineCorreggo"'), "le pagine nascoste vanno prima delle pagine da esportare");
    const casella = HTML.match(/<input type="text" id="pagineNascostePerCorreggo"[^>]*?style="([^"]*)"/);
    assert.ok(casella, "manca il campo");
    assert.match(casella[1], /width: 100%;/);
    assert.match(casella[1], /height: 32px;/);
    const mostra = FICO.substring(FICO.indexOf("mostraOpzioniCorreggo: function"), FICO.indexOf("creaBannerAvviso: function"));
    assert.match(mostra, /\$\("#rigaPagineNascosteCorreggo"\)\.css\("display", pagineNascoste \? "flex" : "none"\);/);
    assert.match(mostra, /visibili\.intervalloPagine \|\| visibili\.promoAlias \|\| pagineNascoste/);
    assert.match(mostra, /if \(!pagineNascoste\) \{\s*\$\("#pagineNascostePerCorreggo"\)\.val\(""\);/);
});

/* ---- I20-1316: la copertura in InDesign, con un documento finto ---- */

/// Il testo di un membro di ficoProcess, da "    nome: function" alla sua graffa di chiusura.
function membroFico(nome) {
    const inizio = FICO.indexOf("\n    " + nome + ": function");
    assert.notStrictEqual(inizio, -1, nome + " non trovato: il test va aggiornato");
    return FICO.substring(inizio + 1, FICO.indexOf("\n    },\n", inizio) + "\n    }".length);
}

/// Un documento InDesign finto che registra cosa gli si fa: livelli, riquadri, piazzamenti, trasformazioni.
function documentoFinto(nomiPagine, conCarta = true) {
    const registro = { livelli: [], riquadri: [], piazzati: [], tolti: [] };
    const livelli = {
        add(prop) {
            const l = { name: prop.name, isValid: true, mosso: null, move(dove) { this.mosso = dove; }, remove() { this.isValid = false; registro.tolti.push(this.name); } };
            registro.livelli.push(l);
            return l;
        },
        itemByName(nome) {
            return registro.livelli.filter(l => l.isValid && l.name === nome)[0] || { isValid: false };
        }
    };
    const pagine = nomiPagine.map((nome, i) => ({
        name: nome,
        bounds: [0, i * 600, 800, i * 600 + 600],
        rectangles: {
            add(livello) {
                const r = { livello, pagina: nome, piazzato: null, fit: [], place(p) { this.piazzato = p; }, fitAdd: null };
                r.fit = function (f) { (r.adattamenti = r.adattamenti || []).push(f); };
                registro.riquadri.push(r);
                return r;
            }
        },
        place(percorso, punto, livello) {
            //Il simbolo dell'allegato: 162 x 97 nel punto dato.
            const s = { percorso, livello, pagina: nome, visibleBounds: [punto[1], punto[0], punto[1] + 97, punto[0] + 162], davanti: false };
            s.transform = function (spazio, ancora, matrice) {
                const f = matrice.horizontalScaleFactor;
                const vb = this.visibleBounds;
                const cx = (vb[1] + vb[3]) / 2, cy = (vb[0] + vb[2]) / 2, w = (vb[3] - vb[1]) * f, h = (vb[2] - vb[0]) * f;
                this.visibleBounds = [cy - h / 2, cx - w / 2, cy + h / 2, cx + w / 2];
                this.scala = { spazio, ancora, f };
            };
            s.move = function (a, di) { const vb = this.visibleBounds; this.visibleBounds = [vb[0] + di[1], vb[1] + di[0], vb[2] + di[1], vb[3] + di[0]]; };
            s.bringToFront = function () { this.davanti = true; };
            registro.piazzati.push(s);
            return [s];
        }
    }));
    const doc = {
        layers: livelli,
        pages: { itemByName: (n) => pagine.find(p => p.name === n), item: (i) => pagine[i] },
        swatches: { itemByName: (n) => (conCarta && n === "Paper" ? { isValid: true, nome: "Paper" } : { isValid: false }) },
        colors: { itemByName: () => ({ isValid: false }), add: (p) => ({ isValid: true, nome: p.name }) }
    };
    return { doc, registro };
}

function coperturaFinta() {
    const corpo = ["coloreCarta", "copriPagineNascoste", "piazzaIdmsSullaPagina", "ricordaLivelliSpento", "togliCoperturaPagineNascoste"].map(membroFico).join(",\n");
    const indesign = {
        LocationOptions: { AT_BEGINNING: "AT_BEGINNING" },
        FitOptions: { PROPORTIONALLY: "PROPORTIONALLY", CENTER_CONTENT: "CENTER_CONTENT" },
        CoordinateSpaces: { PASTEBOARD_COORDINATES: "PASTEBOARD" },
        AnchorPoint: { CENTER_ANCHOR: "CENTER" },
        app: { transformationMatrices: { add: (p) => p }, clipboardPreferences: { pasteRemembersLayers: true } }
    };
    return new Function("LocationOptions", "FitOptions", "CoordinateSpaces", "AnchorPoint", "app", "EsportazioneCorreggo", "require",
        "return {\n" + corpo + "\n};")(indesign.LocationOptions, indesign.FitOptions, indesign.CoordinateSpaces, indesign.AnchorPoint, indesign.app,
        EsportazioneCorreggo, () => ({ ColorModel: {}, ColorSpace: {} }));
}

test("I20-1316: un'immagine copre la pagina dentro un riquadro bianco grande quanto la pagina, in un livello in cima", () => {
    const { doc, registro } = documentoFinto(["1", "2", "3"]);
    const fico = coperturaFinta();

    const livello = fico.copriPagineNascoste(doc, ["2"], "/Loghi/censura.png");

    assert.strictEqual(livello.name, "CENSURA_CORREGGO");
    assert.strictEqual(livello.mosso, "AT_BEGINNING");
    assert.deepStrictEqual([livello.visible, livello.printable, livello.locked], [true, true, false]);
    assert.strictEqual(registro.riquadri.length, 1);
    const fondo = registro.riquadri[0];
    assert.deepStrictEqual([fondo.pagina, fondo.livello, fondo.geometricBounds], ["2", livello, [0, 600, 800, 1200]]);
    assert.deepStrictEqual([fondo.fillColor.nome, fondo.strokeWeight], ["Paper", 0]);
    assert.strictEqual(fondo.piazzato, "/Loghi/censura.png");
    assert.deepStrictEqual(fondo.adattamenti, ["PROPORTIONALLY", "CENTER_CONTENT"]);
    assert.strictEqual(registro.piazzati.length, 0);

    fico.togliCoperturaPagineNascoste(doc);
    assert.deepStrictEqual(registro.tolti, ["CENSURA_CORREGGO"]);
});

test("I20-1316: un .idms si piazza sopra il fondo bianco, ingrandito per intero in proporzione e centrato", () => {
    const { doc, registro } = documentoFinto(["1", "2"]);
    const fico = coperturaFinta();

    const livello = fico.copriPagineNascoste(doc, ["1", "2"], "/Loghi/censura.IDMS");

    assert.strictEqual(registro.riquadri.length, 2);
    assert.ok(registro.riquadri.every(r => r.piazzato == null && r.fillColor.nome === "Paper"));
    assert.strictEqual(registro.piazzati.length, 2);
    const secondo = registro.piazzati[1];
    assert.deepStrictEqual([secondo.pagina, secondo.percorso, secondo.davanti], ["2", "/Loghi/censura.IDMS", true]);
    //Sul livello della censura, qualunque livello ricordi l'idms.
    assert.ok(registro.piazzati.every(s => s.itemLayer === livello && s.livello === livello));
    assert.ok(Math.abs(secondo.scala.f - 600 / 162) < 1e-9);
    assert.deepStrictEqual([secondo.scala.spazio, secondo.scala.ancora], ["PASTEBOARD", "CENTER"]);
    //Largo quanto la pagina 2 (x da 600 a 1200) e centrato in altezza.
    const vb = secondo.visibleBounds;
    const altezza = 97 * 600 / 162;
    for (const [atteso, vero] of [[600, vb[1]], [1200, vb[3]], [(800 - altezza) / 2, vb[0]], [(800 + altezza) / 2, vb[2]]]) {
        assert.ok(Math.abs(atteso - vero) < 1e-6, atteso + " invece di " + vero);
    }
});

test("I20-1316: senza pagine da coprire nessun livello; uno rimasto da prima si toglie e si ricrea pulito", () => {
    const { doc, registro } = documentoFinto(["1", "2"]);
    const fico = coperturaFinta();

    assert.strictEqual(fico.copriPagineNascoste(doc, [], "/Loghi/x.png"), null);
    assert.strictEqual(registro.livelli.length, 0);

    fico.copriPagineNascoste(doc, ["1"], "/Loghi/x.png");
    fico.copriPagineNascoste(doc, ["2"], "/Loghi/x.png");
    assert.deepStrictEqual(registro.tolti, ["CENSURA_CORREGGO"]);
    assert.strictEqual(registro.livelli.filter(l => l.isValid).length, 1);
});

test("I20-1316: una pagina che non si copre ferma il PDF con il suo numero", () => {
    const { doc } = documentoFinto(["1"]);
    const fico = coperturaFinta();
    doc.pages.itemByName("1").place = () => { throw new Error("file non trovato"); };

    assert.throws(() => fico.copriPagineNascoste(doc, ["1"], "/Loghi/censura.idms"),
        /Code FIP-23 la pagina nascosta 1 non e' stata coperta dal simbolo di censura \(passo: piazzamento dell'idms \/Loghi\/censura\.idms\): diretto: file non trovato · dalla prima pagina: file non trovato/);
});

test("I20-1316: senza il campione Paper il fondo usa un bianco CMYK aggiunto al documento", () => {
    const { doc, registro } = documentoFinto(["1"], false);
    coperturaFinta().copriPagineNascoste(doc, ["1"], "/Loghi/x.png");
    assert.strictEqual(registro.riquadri[0].fillColor.nome, "Bianco censura Correggo");
});

test("I20-1316: l'idms si piazza con «Incolla ricorda livelli» spento, poi la preferenza torna com'era", () => {
    const corpo = ["ricordaLivelliSpento"].map(membroFico).join(",\n");
    const app = { clipboardPreferences: { pasteRemembersLayers: true } };
    const fico = new Function("app", "return {\n" + corpo + "\n};")(app);

    const spento = fico.ricordaLivelliSpento();
    assert.strictEqual(app.clipboardPreferences.pasteRemembersLayers, false);
    spento.ripristina();
    assert.strictEqual(app.clipboardPreferences.pasteRemembersLayers, true);

    const FICO_COPERTURA = membroFico("copriPagineNascoste");
    assert.match(FICO_COPERTURA, /const ricordaLivelli = this\.ricordaLivelliSpento\(\);\s*let simbolo;\s*try \{\s*simbolo = this\.piazzaIdmsSullaPagina\(documento, pagina, bounds, livello, percorsoSimbolo\);\s*\}\s*finally \{\s*ricordaLivelli\.ripristina\(\);/);
});

test("I20-1316: se InDesign rifiuta l'idms sulla pagina, lo si piazza come gli altri loghi: prima pagina, poi una copia", () => {
    const { doc, registro } = documentoFinto(["1", "2"]);
    const fico = coperturaFinta();
    const inPagina = { name: "InPagina", isValid: true };
    const itemByName = doc.layers.itemByName;
    doc.layers.itemByName = (n) => (n === "InPagina" ? inPagina : itemByName(n));
    const pagina2 = doc.pages.itemByName("2");
    pagina2.place = () => { throw new Error("L'utente ha interrotto questa operazione."); };
    const prima = doc.pages.itemByName("1");
    doc.pages.item = (i) => (i === 0 ? prima : null);
    const placeDellaPrima = prima.place;
    const tolti = [];
    prima.place = (percorso, punto, livello) => {
        const piazzati = placeDellaPrima(percorso, punto, livello);
        piazzati[0].remove = () => tolti.push("originale");
        piazzati[0].duplicate = (pagina) => {
            const copia = Object.assign({}, piazzati[0], { pagina: pagina.name, transform: piazzati[0].transform, move: piazzati[0].move, bringToFront: piazzati[0].bringToFront });
            registro.copie = (registro.copie || []).concat([copia]);
            return copia;
        };
        return piazzati;
    };

    const livello = fico.copriPagineNascoste(doc, ["2"], "/Loghi/censura.idms");

    assert.deepStrictEqual([registro.piazzati[0].pagina, registro.piazzati[0].livello, registro.piazzati[0].visibleBounds.slice(0, 2)], ["1", inPagina, [0, 0]]);
    assert.deepStrictEqual(tolti, ["originale"]);
    const copia = registro.copie[0];
    assert.deepStrictEqual([copia.pagina, copia.itemLayer === livello, copia.davanti], ["2", true, true]);
});

/* ---- IST-462: i bollini di Edro21, legati al box che coprono di piu' ---- */

/// valoreImpostazione con la voce livelloBollini al valore dato.
function conLivello(nome) {
    return (idSezione, idVoce) => (idSezione === "esportazioneCorreggo" && idVoce === "livelloBollini" ? nome : null);
}

/// Un box di pagina 1 da [y1, x1, y2, x2].
const box = (id, bounds, pagina = "1") => ({ id: id, pagina: pagina, nome: "G" + id, bounds: bounds });
/// Un bollino gia' composto (testo e ingombro).
const bollino = (testo, bounds, pagina = "1") => ({ id: "b-" + testo, pagina: pagina, testo: testo, bounds: bounds });

const DUE_BOX = [box(1, [0, 0, 100, 100]), box(2, [0, 100, 100, 200])];

test("IST-462: livelloBollini e' una voce di testo che il Plugin gestisce", () => {
    assert.ok(EsportazioneCorreggo.VOCI.includes("livelloBollini"));
    assert.ok(EsportazioneCorreggo.VOCI_TESTO.includes("livelloBollini"));
    assert.strictEqual(EsportazioneCorreggo.CHIAVE_ALIAS, "Correggo.Alias");
});

//TASK-fa294d39: la propagazione dei kit maschera non e' una voce delle Impostazioni: la decide la casella
//"Esporta solo pilota" della scheda Esporta. Le voci gestite sono quelle di prima, come le liste gemelle della
//pagina agenzia di Istanta (agenziaPluginVisual.js).
//IST-611: in piu' soloPdf, acceso/spento.
test("TASK-fa294d39: le voci gestite sono sei, senza propagazioneKitProxy ne' esportaSoloPilota", () => {
    assert.deepStrictEqual(EsportazioneCorreggo.VOCI,
        ["intervalloPagine", "promoAlias", "pagineNascoste", "simboloCensura", "livelloBollini", "soloPdf"]);
    assert.deepStrictEqual(EsportazioneCorreggo.VOCI_TESTO, ["simboloCensura", "livelloBollini"]);
    assert.strictEqual(EsportazioneCorreggo.PROPAGAZIONE_KIT_PROXY, undefined);
    assert.strictEqual(EsportazioneCorreggo.ESPORTA_SOLO_PILOTA, undefined);
});

test("TASK-fa294d39: propagazioneKitProxy ed esportaSoloPilota, se scritte nelle Impostazioni, non sono gestite", () => {
    const settings = { sezioni: [{ id: "esportazioneCorreggo", voci: [
        { id: "propagazioneKitProxy", tipo: "opzioneExportCorreggo", etichetta: "Propagazione kit proxy", modificabile: true },
        { id: "esportaSoloPilota", tipo: "opzioneExportCorreggo", etichetta: "Esporta solo pilota", modificabile: true }] }] };
    const sezioni = SchermataImpostazioni.sezioniDaMostrare(settings, () => true, {});
    assert.deepStrictEqual(sezioni[0].voci.map(v => [v.id, v.gestita, v.modificabile]),
        [["propagazioneKitProxy", false, false], ["esportaSoloPilota", false, false]]);
});

test("IST-462: il livello dei bollini c'e' solo per CORREGGO e con la voce compilata", () => {
    assert.strictEqual(EsportazioneCorreggo.livelloDeiBollini("CORREGGO", conLivello(" bollino_correggo ")), "bollino_correggo");
    assert.strictEqual(EsportazioneCorreggo.livelloDeiBollini("CORREGGO", conLivello("")), null);
    assert.strictEqual(EsportazioneCorreggo.livelloDeiBollini("CORREGGO", conLivello("   ")), null);
    assert.strictEqual(EsportazioneCorreggo.livelloDeiBollini("CORREGGO", () => null), null, "voce assente");
    assert.strictEqual(EsportazioneCorreggo.livelloDeiBollini("CORREGGO", conLivello(true)), null, "non e' un testo");
    assert.strictEqual(EsportazioneCorreggo.livelloDeiBollini("VOL", conLivello("bollino_correggo")), null);
    assert.strictEqual(EsportazioneCorreggo.livelloDeiBollini("CORREGGO", null), null);
});

test("IST-462: un bollino sopra un solo box si lega a quel box", () => {
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("12", [10, 10, 30, 30])], DUE_BOX);
    assert.deepStrictEqual(esito, { perBox: { 1: "12" }, errori: [], sbordano: [] });
});

test("IST-462: un bollino fra due box va al box che copre di piu'", () => {
    //copre 20 punti di larghezza del box 1 e 40 del box 2
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("7", [10, 80, 30, 140])], DUE_BOX);
    //IST-607: e siccome esce in parte dal box 2, si segnala
    assert.deepStrictEqual(esito, { perBox: { 2: "7" }, errori: [], sbordano: [{ idBox: 2, pagina: "1", testo: "7", box: "G2" }] });
});

test("IST-462: un bollino perfettamente a meta' fra due box ferma l'export", () => {
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("7", [10, 80, 30, 120])], DUE_BOX);
    assert.deepStrictEqual(esito.perBox, {});
    assert.strictEqual(esito.errori.length, 1);
    assert.match(esito.errori[0], /^Pag\. 1: il bollino «7» copre allo stesso modo i box G1 e G2/);
});

test("IST-462: il pareggio si guarda al centesimo: una differenza piu' piccola e' un pareggio, una piu' grande no", () => {
    //200 contro 200,004 punti quadrati: pareggio
    const quasi = EsportazioneCorreggo.assegnaBollini([bollino("7", [0, 90, 20, 110.0002])], DUE_BOX);
    assert.strictEqual(quasi.errori.length, 1);
    assert.match(quasi.errori[0], /copre allo stesso modo/);
    //una sovrapposizione minima conta comunque come coprire
    const minima = EsportazioneCorreggo.assegnaBollini([bollino("8", [0, 99.999, 20, 100])], DUE_BOX);
    assert.deepStrictEqual(minima, { perBox: { 1: "8" }, errori: [], sbordano: [] });
    //200 contro 200,2 punti quadrati: vince il box 2
    const appena = EsportazioneCorreggo.assegnaBollini([bollino("7", [0, 90, 20, 110.01])], DUE_BOX);
    assert.deepStrictEqual(appena, { perBox: { 2: "7" }, errori: [], sbordano: [{ idBox: 2, pagina: "1", testo: "7", box: "G2" }] });
});

test("IST-462: un bollino che non copre nessun box ferma l'export", () => {
    const fuori = EsportazioneCorreggo.assegnaBollini([bollino("9", [200, 200, 220, 220])], DUE_BOX);
    assert.deepStrictEqual(fuori.perBox, {});
    assert.deepStrictEqual(fuori.errori, ["Pag. 1: il bollino «9» non copre nessun box"]);
    //solo il bordo in comune non e' coprire
    const bordo = EsportazioneCorreggo.assegnaBollini([bollino("9", [100, 10, 120, 30])], DUE_BOX);
    assert.deepStrictEqual(bordo.errori, ["Pag. 1: il bollino «9» non copre nessun box"]);
});

test("IST-462: un bollino guarda solo i box della sua pagina", () => {
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("12", [10, 10, 30, 30], "2")], DUE_BOX);
    assert.deepStrictEqual(esito.errori, ["Pag. 2: il bollino «12» non copre nessun box"]);
    const sullaSua = EsportazioneCorreggo.assegnaBollini([bollino("12", [10, 10, 30, 30], "2")], DUE_BOX.concat([box(3, [0, 0, 100, 100], "2")]));
    assert.deepStrictEqual(sullaSua, { perBox: { 3: "12" }, errori: [], sbordano: [] });
});

test("IST-462: un box con piu' di un bollino ferma l'export", () => {
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("12", [10, 10, 30, 30]), bollino("13", [50, 10, 70, 30])], DUE_BOX);
    assert.deepStrictEqual(esito.perBox, {});
    assert.deepStrictEqual(esito.errori, ["Pag. 1: il box G1 ha piu' bollini (12, 13)"]);
});

test("IST-462: un bollino senza testo ferma l'export", () => {
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("", [10, 10, 30, 30])], DUE_BOX);
    assert.deepStrictEqual(esito, { perBox: {}, errori: ["Pag. 1: c'e' un bollino senza testo"], sbordano: [] });
});

test("IST-462: senza bollini nessun alias e nessun errore; gli errori sono tutti insieme", () => {
    assert.deepStrictEqual(EsportazioneCorreggo.assegnaBollini([], DUE_BOX), { perBox: {}, errori: [], sbordano: [] });
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("", [10, 10, 30, 30]), bollino("9", [300, 300, 320, 320]), bollino("5", [10, 150, 30, 170])], DUE_BOX);
    assert.deepStrictEqual(esito.perBox, { 2: "5" });
    assert.strictEqual(esito.errori.length, 2);
});

//IST-607: le regole in piu' del controllo prima dell'export.
test("IST-607: lo stesso testo su box con DNA diverso ferma l'export, anche fra pagine diverse", () => {
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("E5", [10, 10, 30, 30]), bollino("E5", [10, 110, 30, 130], "7")],
        [box(1, [0, 0, 100, 100]), box(2, [0, 100, 100, 200], "7")]);
    assert.deepStrictEqual(esito.errori, ["Il bollino «E5» e' su prodotti diversi: pag. 1 box G1, pag. 7 box G2, ogni prodotto vuole il suo"]);
});

test("IST-607: lo stesso testo su due box con lo stesso DNA e' concesso", () => {
    const stessoDna = [{ id: 1, pagina: "3", nome: "2864601", dna: "2864601", bounds: [0, 0, 100, 100] },
        { id: 2, pagina: "9", nome: "2864601", dna: "2864601", bounds: [0, 0, 100, 100] }];
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("F1", [10, 10, 30, 30], "3"), bollino("F1", [10, 10, 30, 30], "9")], stessoDna);
    assert.deepStrictEqual(esito, { perBox: { 1: "F1", 2: "F1" }, errori: [], sbordano: [] });
});

test("IST-607: testi diversi su box con lo stesso DNA sono concessi", () => {
    const stessoDna = [{ id: 1, pagina: "1", nome: "2864601", dna: "2864601", bounds: [0, 0, 100, 100] },
        { id: 2, pagina: "1", nome: "2864601", dna: "2864601", bounds: [0, 100, 100, 200] }];
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("G1", [10, 10, 30, 30]), bollino("G2", [10, 110, 30, 130])], stessoDna);
    assert.deepStrictEqual(esito, { perBox: { 1: "G1", 2: "G2" }, errori: [], sbordano: [] });
});

test("IST-607: senza dna vale il nome del box; il testo uguale si confronta ripulito", () => {
    const esito = EsportazioneCorreggo.assegnaBollini(
        EsportazioneCorreggo.bolliniDaElementi([
            { id: "a", pagina: "1", tipo: "testo", testo: "A 1", bounds: [10, 10, 30, 30] },
            { id: "b", pagina: "1", tipo: "testo", testo: " A\n1 ", bounds: [10, 110, 30, 130] }]),
        DUE_BOX);
    assert.strictEqual(esito.errori.length, 1);
    assert.match(esito.errori[0], /^Il bollino «A 1» e' su prodotti diversi: pag\. 1 box G1, pag\. 1 box G2/);
});

test("IST-607: un bollino che esce in parte dal suo box si segnala ma non ferma l'export", () => {
    //esce in alto dal box 1 e non tocca altri box
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("H4", [-10, 10, 20, 30])], DUE_BOX);
    assert.deepStrictEqual(esito, { perBox: { 1: "H4" }, errori: [], sbordano: [{ idBox: 1, pagina: "1", testo: "H4", box: "G1" }] });
    assert.strictEqual(EsportazioneCorreggo.avvisoBolliniCheSbordano(esito.sbordano), "Pag. 1: il bollino «H4» esce in parte dal box G1");
    //un bollino che tocca il bordo da dentro e' tutto dentro; uno oltre il centesimo no
    assert.deepStrictEqual(EsportazioneCorreggo.assegnaBollini([bollino("H5", [0, 0, 20, 20])], DUE_BOX).sbordano, []);
    assert.deepStrictEqual(EsportazioneCorreggo.assegnaBollini([bollino("H5", [0, 0.004, 20, 100.004])], DUE_BOX).sbordano, []);
    assert.strictEqual(EsportazioneCorreggo.assegnaBollini([bollino("H5", [0, 0, 20, 100.02])], DUE_BOX).sbordano.length, 1);
});

test("IST-607: un box con errore non si segnala anche come bollino che sborda", () => {
    const esito = EsportazioneCorreggo.assegnaBollini([bollino("12", [-10, 10, 30, 30]), bollino("13", [50, 10, 70, 30])], DUE_BOX);
    assert.deepStrictEqual(esito.sbordano, []);
    assert.strictEqual(esito.errori.length, 1);
});

test("IST-607: la riga del Report Integrita' del box il cui bollino sborda, senza Fix", () => {
    const sbordano = [{ idBox: 7, pagina: "4", testo: "H4", box: "2864601" }];
    assert.deepStrictEqual(EsportazioneCorreggo.differenzaBollinoCheSborda(sbordano, "7"), {
        label: "Bollino Correggo",
        difference: "il bollino «H4» esce in parte dal box: spostalo tutto dentro prima di esportare verso Correggo",
        origine: "bollino"
    });
    assert.strictEqual(EsportazioneCorreggo.differenzaBollinoCheSborda(sbordano, 8), null);
    assert.strictEqual(EsportazioneCorreggo.differenzaBollinoCheSborda(null, 7), null);
});

test("IST-607: l'export avvisa dei bollini che sbordano dopo il controllo che blocca, e prosegue", () => {
    const blocco = ESPORTAZIONE.indexOf('messaggioUtente("Code FIP-24 Esportazione verso Correggo bloccata');
    const avviso = ESPORTAZIONE.indexOf('messaggioUtente("Code FIP-31 Esportazione verso Correggo');
    const svuota = ESPORTAZIONE.indexOf('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/');
    assert.ok(blocco > 0 && blocco < avviso && avviso < svuota, "l'avviso va dopo il blocco e prima dello svuotamento");
    assert.match(FICO, /if \(bollini\.sbordano\.length > 0\) \{\s*messaggioUtente\("Code FIP-31[^;]*EsportazioneCorreggo\.avvisoBolliniCheSbordano\(bollini\.sbordano\), "warning", false, 10\);\s*\}\s*\}/);
    //il box porta il suo DNA, che serve a riconoscere lo stesso prodotto
    assert.match(FICO, /box\.push\(\{ id: gruppo\.id, pagina: pagina\.name, nome: dna\.codice_gruppo \|\| dna\.codice, dna: dna\.codice_gruppo \|\| dna\.codice, bounds: gruppo\.geometricBounds \}\);/);
});

test("IST-607: il Report Integrita' aggiunge la riga del bollino che sborda nella preanalisi del box, con le regole dell'export", () => {
    const report = leggiFileDelPlugin("reportIntegrita/reportIntegrita.js").replace(/\r/g, "");
    const pannelli = leggiFileDelPlugin("reportIntegrita/pannelli.js").replace(/\r/g, "");
    //nella preanalisi, quindi anche nel ricontrollo di una riga
    const preAnalisi = report.substring(report.indexOf("async preAnalisiBoxMappato("), report.indexOf("differenzaDelBollino(box, bolliniPerPagina = null) {"));
    assert.match(preAnalisi, /var differenzaBollino = ReportIntegrita\.differenzaDelBollino\(box, bolliniPerPagina\);/);
    //la voce livelloBollini decide, i bollini si leggono come all'export, una volta per pagina nel giro del report
    assert.match(report, /EsportazioneCorreggo\.livelloDeiBollini\(EsportazioneCorreggo\.TITOLO_EXPORT,/);
    assert.match(report, /ficoProcess\.bolliniPerCorreggo\(documento, livello, \[nomePagina\]\)/);
    assert.match(report, /ReportIntegrita\.preAnalisiBoxMappato\(schedaRef\.records, elMappa, null, bolliniPerPagina\)/);
    //nella riga, un riquadro suo e niente Fix
    assert.match(pannelli, /d\?\.origine !== "meta" && d\?\.origine !== "bollino"\);/);
    assert.match(pannelli, /diffList\.appendChild\(this\._crRiquadroBollino\(differenzeBollino\)\);/);
});

test("IST-462: cerchio e testo raggruppati sono un bollino, con il testo ripulito", () => {
    const bollini = EsportazioneCorreggo.bolliniDaElementi([
        { id: 1, pagina: "1", tipo: "gruppo", testo: " 12\r", bounds: [10, 10, 30, 30] }
    ]);
    assert.deepStrictEqual(bollini, [{ id: 1, pagina: "1", testo: "12", bounds: [10, 10, 30, 30] }]);
});

test("IST-462: cerchio e testo separati: il testo prende l'ingombro del cerchio che lo contiene", () => {
    const bollini = EsportazioneCorreggo.bolliniDaElementi([
        { id: 1, pagina: "1", tipo: "forma", testo: null, bounds: [0, 0, 40, 40] },
        { id: 2, pagina: "1", tipo: "testo", testo: "12", bounds: [15, 12, 25, 28] },
        //un fondo piu' grande che contiene anche lui il testo: non e' il suo cerchio
        { id: 3, pagina: "1", tipo: "forma", testo: null, bounds: [-100, -100, 300, 300] }
    ]);
    assert.deepStrictEqual(bollini.find(b => b.id === 2), { id: 2, pagina: "1", testo: "12", bounds: [0, 0, 40, 40] });
    //il fondo resta senza testo, e l'export lo segnala
    assert.deepStrictEqual(bollini.find(b => b.id === 3).testo, "");
});

test("IST-462: un cerchio senza testo e' un bollino senza testo; un testo su un'altra pagina non e' suo", () => {
    const bollini = EsportazioneCorreggo.bolliniDaElementi([
        { id: 1, pagina: "1", tipo: "forma", testo: null, bounds: [0, 0, 40, 40] },
        { id: 2, pagina: "2", tipo: "testo", testo: "12", bounds: [15, 12, 25, 28] }
    ]);
    assert.deepStrictEqual(bollini.map(b => [b.id, b.pagina, b.testo]), [[2, "2", "12"], [1, "1", ""]]);
});

/// Un oggetto come lo da' InDesign in UXP: dalle collezioni (pageItems.item, allPageItems) arriva generico, con
/// tipo "PageItem", livello e ingombro ma senza testo; quello vero si ha solo con getElements().
function generico(vero) {
    return {
        id: vero.id,
        constructorName: "PageItem",
        itemLayer: vero.itemLayer,
        geometricBounds: vero.geometricBounds,
        getElements: () => [vero]
    };
}

/// Un documento finto per bolliniPerCorreggo: pagine con oggetti (livello, tipo, testo, bounds) e box con DNA.
function documentoConBollini(pagine) {
    const lista = (arr) => ({ length: arr.length, item: (i) => arr[i] });
    return {
        pages: lista(pagine.map(p => ({
            name: p.nome,
            pageItems: lista(p.oggetti.map(o => generico({
                id: o.id,
                constructorName: o.tipo,
                itemLayer: { name: o.livello },
                contents: o.contents,
                allPageItems: (o.interni || []).map(generico),
                geometricBounds: o.bounds
            }))),
            groups: lista(p.box.map(b => ({ id: b.id, dna: { codice: "C" + b.id, codice_gruppo: "G" + b.id }, geometricBounds: b.bounds })))
        })))
    };
}

/// CssFramework.casellaVera com'e' nel Plugin, letta dal sorgente (CssFramework.js non si carica in Node).
function cssFrameworkCasellaVera() {
    const SORGENTE = leggiFileDelPlugin("CssFramework.js").replace(/\r/g, "");
    const inizio = SORGENTE.indexOf("\n    casellaVera(item) {");
    assert.notStrictEqual(inizio, -1, "casellaVera non trovata in CssFramework.js: il test va aggiornato");
    const metodo = SORGENTE.substring(inizio + 1, SORGENTE.indexOf("\n    },\n", inizio) + "\n    }".length);
    return new Function("return {\n" + metodo + "\n};")();
}

function bolliniFinti() {
    const corpo = ["bolliniPerCorreggo", "elementoDelBollino"].map(membroFico).join(",\n");
    const Utility = { getDnaOfBox: (g) => g.dna };
    return new Function("EsportazioneCorreggo", "Utility", "CssFramework", "return {\n" + corpo + "\n};")(EsportazioneCorreggo, Utility, cssFrameworkCasellaVera());
}

test("IST-462: dal documento si leggono solo gli oggetti del livello dei bollini, delle pagine che si esportano", () => {
    const doc = documentoConBollini([
        {
            nome: "1",
            oggetti: [
                //il bollino di Coop: un gruppo con la cornice del testo e una cornice vuota (il cerchio)
                { id: 10, livello: "bollino_correggo", tipo: "Group", bounds: [10, 10, 30, 30], interni: [
                    { id: 101, constructorName: "TextFrame", contents: "SS°L2.07" }, { id: 102, constructorName: "TextFrame", contents: "" }] },
                { id: 11, livello: "bollino_correggo", tipo: "Oval", bounds: [10, 110, 30, 130] },
                { id: 12, livello: "bollino_correggo", tipo: "TextFrame", contents: "13", bounds: [15, 112, 25, 128] },
                //lo stesso testo su un altro livello non e' un bollino
                { id: 13, livello: "InPagina", tipo: "TextFrame", contents: "99", bounds: [15, 12, 25, 28] }
            ],
            box: [{ id: 1, bounds: [0, 0, 100, 100] }, { id: 2, bounds: [0, 100, 100, 200] }]
        },
        {
            nome: "2",
            oggetti: [{ id: 20, livello: "bollino_correggo", tipo: "TextFrame", contents: "14", bounds: [500, 500, 520, 520] }],
            box: [{ id: 3, bounds: [0, 0, 100, 100] }]
        }
    ]);
    const fico = bolliniFinti();

    assert.deepStrictEqual(fico.bolliniPerCorreggo(doc, "bollino_correggo", ["1"], []), { perBox: { 1: "SS°L2.07", 2: "13" }, errori: [], sbordano: [] });
    //la pagina 2 nascosta non conta; esportata, il suo bollino fuori dai box ferma l'export
    assert.deepStrictEqual(fico.bolliniPerCorreggo(doc, "bollino_correggo", null, ["2"]).errori, []);
    assert.deepStrictEqual(fico.bolliniPerCorreggo(doc, "bollino_correggo", null, []).errori, ["Pag. 2: il bollino «14» non copre nessun box"]);
    //un documento senza quel livello non ha bollini
    assert.deepStrictEqual(fico.bolliniPerCorreggo(doc, "un_altro_livello", null, []), { perBox: {}, errori: [], sbordano: [] });
});

test("IST-462: un bollino davvero senza testo si segnala con il tipo che il Plugin ha letto in InDesign", () => {
    const doc = documentoConBollini([{
        nome: "12",
        oggetti: [
            { id: 30, livello: "bollino_correggo", tipo: "Group", bounds: [10, 10, 30, 30], interni: [{ id: 301, constructorName: "TextFrame", contents: "" }] },
            { id: 31, livello: "bollino_correggo", tipo: "Oval", bounds: [10, 150, 30, 170] }
        ],
        box: [{ id: 1, bounds: [0, 0, 100, 100] }, { id: 2, bounds: [0, 100, 100, 200] }]
    }]);

    assert.deepStrictEqual(bolliniFinti().bolliniPerCorreggo(doc, "bollino_correggo", null, []).errori, [
        "Pag. 12: c'e' un bollino senza testo (Group)",
        "Pag. 12: c'e' un bollino senza testo (Oval)"
    ]);
});

test("IST-462: gli oggetti del livello e del gruppo si risolvono col tipo vero prima di leggerli", () => {
    const lettura = membroFico("bolliniPerCorreggo");
    assert.match(lettura, /const oggetto = CssFramework\.casellaVera\(oggetti\.item\(k\)\);/);
    const elemento = membroFico("elementoDelBollino");
    assert.match(elemento, /const interno = CssFramework\.casellaVera\(interni\[i\]\);/);
});

test("IST-462: i bollini si controllano prima di svuotare il volantino gia' esportato", () => {
    const livello = ESPORTAZIONE.indexOf("const livelloBollini = EsportazioneCorreggo.livelloDeiBollini(tipoExportObj.titolo,");
    const controllo = ESPORTAZIONE.indexOf("ficoProcess.bolliniPerCorreggo(app.activeDocument, livelloBollini, pagineScelte, pagineNascoste)");
    const blocco = ESPORTAZIONE.indexOf('messaggioUtente("Code FIP-24 Esportazione verso Correggo bloccata');
    const svuota = ESPORTAZIONE.indexOf('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/');

    assert.ok(livello > 0, "manca la lettura della voce livelloBollini");
    assert.ok(livello < controllo && controllo < blocco && blocco < svuota, "il controllo va prima dello svuotamento");
    //IST-611: con soloPdf nessun box parte, e i bollini non si legano.
    assert.match(ESPORTAZIONE, /if \(livelloBollini != null && !soloPdf\) \{/);
    assert.match(ESPORTAZIONE, /if \(bollini\.errori\.length > 0\) \{\s*hideLoading\(\);\s*messaggioUtente\("Code FIP-24[^;]*\);\s*return;\s*\}\s*aliasDeiBox = bollini\.perBox;/);
});

test("TASK-f458dc76: ogni box porta Correggo.Alias, col testo del bollino o vuoto", () => {
    const ciclo = FICO.substring(FICO.indexOf('objToStringy["Correggo.Box"] = DnaBox.identitaPerCorreggo(dna);'), FICO.indexOf("data.itemRefStringfied = JSON.stringify(objToStringy);"));
    assert.match(ciclo, /\n\s*objToStringy\[EsportazioneCorreggo\.CHIAVE_ALIAS\] = EsportazioneCorreggo\.aliasDelBox\(aliasDeiBox, group\.id\);/);
    assert.doesNotMatch(ciclo, /if \(aliasDeiBox\[group\.id\] != null\)/, "la chiave non dipende piu' dal bollino");
});

test("TASK-f458dc76: aliasDelBox da' il testo del bollino del box", () => {
    const perBox = EsportazioneCorreggo.assegnaBollini([bollino("12", [10, 10, 30, 30])], DUE_BOX).perBox;
    const conBollino = Object.keys(perBox)[0];
    assert.strictEqual(EsportazioneCorreggo.aliasDelBox(perBox, conBollino), "12");
    assert.strictEqual(EsportazioneCorreggo.aliasDelBox({ 7: "A 3" }, 7), "A 3");
});

test("TASK-f458dc76: senza bollino, o senza bollini letti, l'alias e' una stringa vuota", () => {
    const perBox = EsportazioneCorreggo.assegnaBollini([bollino("12", [10, 10, 30, 30])], DUE_BOX).perBox;
    const senzaBollino = DUE_BOX.map(b => b.id).find(id => !(id in perBox));
    assert.strictEqual(EsportazioneCorreggo.aliasDelBox(perBox, senzaBollino), "");
    assert.strictEqual(EsportazioneCorreggo.aliasDelBox({}, 7), "");      // voce livelloBollini assente
    assert.strictEqual(EsportazioneCorreggo.aliasDelBox(null, 7), "");
    assert.strictEqual(EsportazioneCorreggo.aliasDelBox(undefined, 7), "");
});

/* ---- TASK-b3447241: l'interruttore delle prove senza invio ---- */

test("TASK-b3447241: l'interruttore delle prove senza invio e' spento nel sorgente", () => {
    // Acceso, ogni export CORREGGO resterebbe sul disco senza arrivare a Fidelity ne' a Correggo.
    assert.match(FICO, /\n {4}provaSenzaInvioCorreggo:false,\n/);
    assert.match(ESPORTAZIONE, /const provaSenzaInvio = FicoProcess\.provaSenzaInvioCorreggo === true;/);
});

test("TASK-b3447241: in prova il volantino gia' esportato non si svuota su Fidelity", () => {
    assert.match(ESPORTAZIONE, /if \(provaSenzaInvio\) \{\s*await xhrSvuota\.onload\(\{ esito: true \}, true\);\s*return;\s*\}\s*xhrSvuota\.send\("FicoProcess\/svuotaMaterialeKitFP\//);
});

test("TASK-b3447241: in prova PDF e JSON restano nella cartella export e il pacchetto non parte", () => {
    const pdf = ESPORTAZIONE.indexOf('fd.append("file", fileBuffer);');
    const prova = ESPORTAZIONE.indexOf("if (provaSenzaInvio) {", pdf);
    const invio = ESPORTAZIONE.indexOf('xhr.sendFiles("FicoProcess/esportaMateriale", fd, "POST");');

    assert.ok(pdf > 0 && pdf < prova && prova < invio, "la prova si ferma dopo il PDF e prima dell'invio");
    const blocco = ESPORTAZIONE.substring(prova, invio);
    assert.match(blocco, /const percorsoJson = exportPath \+ String\(fileName\)\.replace\(\/\\\.pdf\$\/i, ""\) \+ "_correggo\.json";/);
    assert.match(blocco, /fs\.writeFileSync\(percorsoJson, JSON\.stringify\(pack, null, 2\)\);/);
    assert.match(blocco, /hideLoading\(\);\s*messaggioUtente\("PROVA SENZA INVIO[^;]*\);\s*return;\s*\}/);
});

/* ---- TASK-d0adc1d8: la risposta del servizio Correggo a fine export ---- */

const esitoDellInvio = (objResult) => EsportazioneCorreggo.esitoDellInvio(objResult);

test("TASK-d0adc1d8: invio riuscito con Correggo4, messaggio di sempre e la risposta intera per la console", () => {
    const esito = esitoDellInvio({ esito: true, error: null, rispostaServizio: { result: "ok", errorDetails: "", error_detail: "" } });

    assert.deepStrictEqual(esito, {
        risposta: "result: ok · errorDetails: · error_detail:",
        testo: "Code FIP-14 Pubblicazione correggo avvenuta!",
        stile: "success",
        // Correggo4 non manda versione e link: niente popup e niente rinomina
        versione: null,
        link: null,
    });
});

test("TASK-d0adc1d8: un servizio con altri campi arriva intero, non come quello di Correggo4", () => {
    const servizio = { stato: "accettato", volantino: { id: 7, pagine: 12 }, avvisi: ["pagina 4 senza box"] };

    const esito = esitoDellInvio({ esito: false, error: "FP error: {...}", rispostaServizio: servizio });

    const leggibile = "stato: accettato · volantino: {\"id\":7,\"pagine\":12} · avvisi: [\"pagina 4 senza box\"]";
    assert.strictEqual(esito.risposta, leggibile);
    // Nessun campo del motivo: il messaggio porta la risposta intera
    assert.strictEqual(esito.testo, "Code FIP-14 Errore: " + leggibile);
    assert.strictEqual(esito.stile, "error");
});

test("TASK-d0adc1d8: Correggo4 rifiuta, il messaggio dice il motivo di errorDetails", () => {
    const esito = esitoDellInvio({
        esito: false,
        error: "FP error: {\"message\":\"Correggo: volantino bloccato\"}",
        rispostaServizio: { result: "error", errorDetails: "volantino bloccato", error_detail: "volantino bloccato" },
    });

    assert.strictEqual(esito.testo, "Code FIP-14 Errore: volantino bloccato");
    assert.strictEqual(esito.stile, "error");
    assert.strictEqual(esito.risposta, "result: error · errorDetails: volantino bloccato · error_detail: volantino bloccato");
});

test("TASK-d0adc1d8: il motivo si cerca anche negli altri campi, nell'ordine, saltando quelli vuoti", () => {
    assert.strictEqual(esitoDellInvio({ esito: false, rispostaServizio: { errorDetails: "", error_detail: "vecchio nome" } }).testo,
        "Code FIP-14 Errore: vecchio nome");
    assert.strictEqual(esitoDellInvio({ esito: false, rispostaServizio: { error: "pacchetto non valido" } }).testo,
        "Code FIP-14 Errore: pacchetto non valido");
    assert.strictEqual(esitoDellInvio({ esito: false, rispostaServizio: { errore: "promo chiusa" } }).testo,
        "Code FIP-14 Errore: promo chiusa");
    assert.strictEqual(esitoDellInvio({ esito: false, rispostaServizio: { message: "in manutenzione", error: " " } }).testo,
        "Code FIP-14 Errore: in manutenzione");
});

test("TASK-d0adc1d8: una risposta di solo testo e' il motivo e va in console com'e'", () => {
    const esito = esitoDellInvio({ esito: false, error: "FP error: ...", rispostaServizio: "Servizio in manutenzione fino alle 18" });

    assert.strictEqual(esito.risposta, "Servizio in manutenzione fino alle 18");
    assert.strictEqual(esito.testo, "Code FIP-14 Errore: Servizio in manutenzione fino alle 18");
});

test("TASK-d0adc1d8: senza risposta del servizio (Istanta o Fidelity di prima) i messaggi sono quelli di prima", () => {
    assert.deepStrictEqual(esitoDellInvio({ esito: true, error: null }),
        { risposta: null, testo: "Code FIP-14 Pubblicazione correggo avvenuta!", stile: "success", versione: null, link: null });
    assert.deepStrictEqual(esitoDellInvio({ esito: false, error: "FP error: boom" }),
        { risposta: null, testo: "Code FIP-14 Errore: FP error: boom", stile: "error", versione: null, link: null });
});

test("TASK-d0adc1d8: a fine export il Plugin scrive la risposta in console e poi il messaggio dell'esito", () => {
    const inizio = FICO.indexOf("EsportazioneCorreggo.esitoDellInvio(objResult)");
    assert.ok(inizio > 0, "la risposta di esportaMateriale verso Correggo passa da esitoDellInvio");
    const blocco = FICO.slice(inizio, inizio + 900);
    const console_ = blocco.indexOf("\"Code FIP-14 Risposta del servizio Correggo: \" + esitoCorreggo.risposta, \"info\"");
    const finale = blocco.indexOf("messaggioUtente(esitoCorreggo.testo, esitoCorreggo.stile)");
    assert.ok(console_ > 0 && finale > console_, "prima la risposta in console, poi il messaggio finale");
    // Il messaggio di riuscita non e' piu' scritto a mano nel ramo Correggo
    assert.ok(!FICO.includes("messaggioUtente(\"Code FIP-14 Pubblicazione correggo avvenuta!\", \"success\")"));
});

/* ---- TASK-d0adc1d8: versione e link di un Correggo esterno ---- */

const MANIFEST = JSON.parse(leggiFileDelPlugin("manifest.json"));
const LINK = "https://correggo.esempio.test/volantino/42";

test("TASK-d0adc1d8: un Correggo esterno con result true, versione e link: tutti e due a invio riuscito", () => {
    const esito = esitoDellInvio({ esito: true, error: null, rispostaServizio: { result: true, versione: 3, link: LINK } });

    assert.strictEqual(esito.versione, 3);
    assert.strictEqual(esito.link, LINK);
    assert.strictEqual(esito.testo, "Code FIP-14 Pubblicazione correggo avvenuta!");
    assert.strictEqual(esito.risposta, "result: true · versione: 3 · link: " + LINK);
});

test("TASK-d0adc1d8: solo il link, o solo la versione", () => {
    assert.deepStrictEqual(
        (({ versione, link }) => ({ versione, link }))(esitoDellInvio({ esito: true, rispostaServizio: { result: true, link: "  " + LINK + " " } })),
        { versione: null, link: LINK });
    assert.deepStrictEqual(
        (({ versione, link }) => ({ versione, link }))(esitoDellInvio({ esito: true, rispostaServizio: { result: true, versione: 1 } })),
        { versione: 1, link: null });
});

test("TASK-d0adc1d8: una versione che non e' un intero o un link vuoto non contano", () => {
    const esito = (servizio) => esitoDellInvio({ esito: true, rispostaServizio: servizio });
    assert.strictEqual(esito({ result: true, versione: "3" }).versione, null);
    assert.strictEqual(esito({ result: true, versione: 2.5 }).versione, null);
    assert.strictEqual(esito({ result: true, link: "" }).link, null);
    assert.strictEqual(esito({ result: true, link: 42 }).link, null);
    assert.strictEqual(esito("ok").versione, null);
});

test("TASK-d0adc1d8: a invio fallito niente versione e niente link, anche se la risposta li ha", () => {
    const esito = esitoDellInvio({ esito: false, error: "FP error", rispostaServizio: { result: false, versione: 3, link: LINK } });

    assert.strictEqual(esito.versione, null);
    assert.strictEqual(esito.link, null);
    assert.strictEqual(esito.stile, "error");
});

test("TASK-d0adc1d8: il PDF prende _vN prima dell'estensione; un _vN gia' presente si sostituisce", () => {
    const nome = (n, v) => EsportazioneCorreggo.nomeConVersione(n, v);
    assert.strictEqual(nome("A4_FLUSSO2_SC_LI_2025-06-27_VOL_OF_1_2515A.pdf", 3), "A4_FLUSSO2_SC_LI_2025-06-27_VOL_OF_1_2515A_v3.pdf");
    assert.strictEqual(nome("volantino.PDF", 1), "volantino_v1.PDF");
    assert.strictEqual(nome("volantino_v2.pdf", 3), "volantino_v3.pdf");
    assert.strictEqual(nome("volantino_v3.pdf", 3), "volantino_v3.pdf");
    assert.strictEqual(nome("volantino.v2.pdf", 4), "volantino.v2_v4.pdf");
    assert.strictEqual(nome("volantino", 5), "volantino_v5");
});

test("TASK-d0adc1d8: rinomina e popup solo a invio riuscito, dopo il messaggio finale", () => {
    const inizio = FICO.indexOf("EsportazioneCorreggo.esitoDellInvio(objResult)");
    const blocco = FICO.slice(inizio, inizio + 2000);
    const finale = blocco.indexOf("messaggioUtente(esitoCorreggo.testo, esitoCorreggo.stile)");
    const rinomina = blocco.indexOf("ficoProcess.rinominaPdfConVersione(exportPath, fileName, esitoCorreggo.versione)");
    const popup = blocco.indexOf("ficoProcess.popupEsportazioneRiuscita(esitoCorreggo.link, esitoCorreggo.versione, nomePdf)");
    assert.ok(finale > 0 && rinomina > finale && popup > rinomina);
    // la versione e il link ci sono solo a invio riuscito: le condizioni sono quelle
    assert.ok(blocco.includes("if (esitoCorreggo.versione != null)"));
    assert.ok(blocco.includes("if (esitoCorreggo.link != null)"));
});

test("TASK-d0adc1d8: il popup mostra versione, PDF e link, con Copia tutto e Chiudi, senza aprire il link", () => {
    const inizio = FICO.indexOf("popupEsportazioneRiuscita: function (link, versione, nomePdf)");
    assert.ok(inizio > 0);
    const corpo = FICO.slice(inizio, FICO.indexOf("/// Il record della lista che l'esportazione verso Correggo allega", inizio));
    assert.ok(corpo.includes(".text(\"Esportazione riuscita\")"));
    assert.ok(corpo.includes("\"Versione: \" + versione"));
    assert.ok(corpo.includes("\"PDF: \" + nomePdf"));
    //TASK-70aa4679: in fondo Chiudi e Copia tutto, che copia il messaggio intero; Copia link non c'e' piu'.
    assert.ok(corpo.includes(">Copia tutto</button>") && corpo.includes(">Chiudi</button>"));
    assert.ok(!corpo.includes("Copia link"));
    assert.ok(corpo.includes('copiaNegliAppunti(copiaTutto, "Copia tutto", datiLink.daCopiare);'));
    assert.ok(corpo.includes("pulsanti.append(chiudi).append(copiaTutto);"));
    assert.ok(corpo.includes("navigator.clipboard.writeText(testo)"));
    //TASK-70aa4679: ogni indirizzo di "Link utili:" ha il suo Copia, che copia solo lui.
    assert.ok(corpo.includes("datiLink.indirizzi.forEach(function (voce) {"));
    assert.ok(corpo.includes(">Copia</button>"));
    assert.ok(corpo.includes('copiaNegliAppunti(copiaLink, "Copia", voce.indirizzo);'));
    assert.ok(corpo.includes("rigaLink.append(casellaLink).append(copiaLink);"));
    // un riquadro che si adatta al contenuto, davanti alle altre finestre: non la finestra fissa di Modali.popup
    assert.ok(corpo.includes("Modali.LIVELLO_CONFERMA") && !corpo.includes("Modali.popup("));
    //IST-611: il link non si tronca piu': righe del testo, poi l'indirizzo per intero in righe, intero anche nel suggerimento.
    assert.ok(corpo.includes("const datiLink = EsportazioneCorreggo.linkDelPopup(link);"));
    assert.ok(corpo.includes("datiLink.righeMessaggio.forEach(") && corpo.includes("voce.righe.forEach("));
    //"Link utili:" solo con almeno un indirizzo, sotto il messaggio.
    const messaggio = corpo.indexOf("riquadro.append(messaggio);");
    const condizione = corpo.indexOf("if (datiLink.indirizzi.length > 0) {");
    const titolo = corpo.indexOf('.text("Link utili:")');
    assert.ok(messaggio > 0 && condizione > messaggio && titolo > condizione);
    assert.ok(!corpo.includes("Link del volantino in Correggo"));
    assert.ok(corpo.includes('.attr("title", voce.indirizzo)'));
    assert.ok(!corpo.includes("String(link)"), "il testo grezzo col <br> non si mostra ne' si copia");
    // InDesign rifiuta lo schema http: niente openExternal, e il manifest non chiede launchProcess
    assert.ok(!FICO.includes("shell.openExternal"));
    assert.strictEqual(MANIFEST.requiredPermissions.launchProcess, undefined);
});

test("TASK-d0adc1d8: la rinomina sposta il PDF con lo storage; ripiego scrivi e cancella, senza le funzioni che UXP non ha", () => {
    const inizio = FICO.indexOf("rinominaPdfConVersione: async function");
    assert.ok(inizio > 0);
    const corpo = FICO.slice(inizio, FICO.indexOf("popupEsportazioneRiuscita: function"));
    const sposta = corpo.indexOf("await file.moveTo(cartellaExport, { newName: nuovoNome, overwrite: true })");
    const scrivi = corpo.indexOf("fs.writeFileSync(cartella + nuovoNome, fs.readFileSync(cartella + nomeFile))");
    const cancella = corpo.indexOf("await file.delete()");
    assert.ok(sposta > 0 && scrivi > sposta && cancella > scrivi, "prima lo spostamento, poi il ripiego; l'originale si cancella dopo la scrittura");
    // Il fs di UXP non ha renameSync, copyFileSync ne' unlinkSync (prove del 18/12/2026)
    assert.ok(!corpo.includes("renameSync") && !corpo.includes("copyFileSync") && !corpo.includes("unlinkSync"));
    assert.ok(corpo.includes("\"warning\""));
    // la fine dell'export aspetta il nome nuovo e lo passa al popup
    assert.ok(FICO.includes("nomePdf = await ficoProcess.rinominaPdfConVersione(exportPath, fileName, esitoCorreggo.versione) || fileName;"));
    assert.ok(FICO.includes("ficoProcess.popupEsportazioneRiuscita(esitoCorreggo.link, esitoCorreggo.versione, nomePdf)"));
});

test("TASK-d0adc1d8: la risposta in console si legge come campi nome: valore, tutti", () => {
    const leggibile = (r) => EsportazioneCorreggo.rispostaLeggibile(r);
    // la risposta della prova del 18/12/2026
    assert.strictEqual(leggibile({ result: true, error_detail: "", errorDetails: "", id_vol: 255, versione: 3,
        classificazione: "PROMO BLA BLA", alias_usato: "", link: "http://localhost:61991/" }),
        "result: true · error_detail: · errorDetails: · id_vol: 255 · versione: 3 · classificazione: PROMO BLA BLA · alias_usato: · link: http://localhost:61991/");
    assert.strictEqual(leggibile({ result: "ok", errorDetails: "", error_detail: "" }), "result: ok · errorDetails: · error_detail:");
    assert.strictEqual(leggibile({ volantino: { id: 7 }, avvisi: ["a", "b"], nota: null }), "volantino: {\"id\":7} · avvisi: [\"a\",\"b\"] · nota:");
    assert.strictEqual(leggibile("Servizio in manutenzione"), "Servizio in manutenzione");
    assert.strictEqual(leggibile([1, 2]), "[1,2]");
    assert.strictEqual(leggibile(null), null);
    assert.strictEqual(leggibile(undefined), null);
});

/* ---- IST-611: pubblicazione del solo PDF ---- */

test("IST-611: soloPdf vale solo per l'export Correggo e con la voce accesa", () => {
    assert.strictEqual(EsportazioneCorreggo.SOLO_PDF, "soloPdf");
    assert.strictEqual(EsportazioneCorreggo.soloPdf("Correggo", valoriCon(["soloPdf"])), true);
    assert.strictEqual(EsportazioneCorreggo.soloPdf(" CORREGGO ", valoriCon(["soloPdf"])), true, "titolo senza spazi e in minuscolo");
    assert.strictEqual(EsportazioneCorreggo.soloPdf("Correggo", valoriCon([])), false, "voce assente");
    assert.strictEqual(EsportazioneCorreggo.soloPdf("Correggo", () => false), false, "voce spenta");
    assert.strictEqual(EsportazioneCorreggo.soloPdf("Correggo", () => "true"), false, "solo un vero booleano");
    assert.strictEqual(EsportazioneCorreggo.soloPdf("Export Volantino", valoriCon(["soloPdf"])), false, "altro tipo di export");
    assert.strictEqual(EsportazioneCorreggo.soloPdf("Correggo", null), false, "senza lettore delle Impostazioni");
});

test("IST-611: nelle Impostazioni soloPdf e' gestita, si spunta e si cambia se modificabile", () => {
    const settings = { sezioni: [{ id: "esportazioneCorreggo", voci: [
        { id: "soloPdf", tipo: "opzioneExportCorreggo", etichetta: "Pubblica solo il PDF", valore: false, modificabile: true }] }] };
    const voce = SchermataImpostazioni.sezioniDaMostrare(settings, () => false, {})[0].voci[0];
    assert.deepStrictEqual([voce.id, voce.gestita, voce.modificabile, voce.testo], ["soloPdf", true, true, false]);
    assert.ok(!EsportazioneCorreggo.VOCI_TESTO.includes("soloPdf"));
});

test("IST-611: con soloPdf la voce si legge col titolo e nessuna pagina si legge: pagine e lista vuote", () => {
    assert.ok(ESPORTAZIONE.includes("const soloPdf = EsportazioneCorreggo.soloPdf(tipoExportObj.titolo,"), "voce letta dal titolo");
    //Il giro delle pagine, l'unico che riempie pagsData e resultEsportazioneDato, non parte con soloPdf.
    assert.ok(ESPORTAZIONE.includes("for (let p = 0; p < pages.length && !soloPdf; p++) {"), "giro delle pagine fermo con soloPdf");
    assert.strictEqual((ESPORTAZIONE.match(/pagsData\.push\(/g) || []).length, 1, "pagsData si riempie solo nel giro");
    assert.strictEqual((ESPORTAZIONE.match(/resultEsportazioneDato\.push\(/g) || []).length, 1, "la lista si riempie solo nel giro");
    const giro = ESPORTAZIONE.indexOf("for (let p = 0; p < pages.length && !soloPdf; p++) {");
    assert.ok(giro < ESPORTAZIONE.indexOf("pagsData.push(") && giro < ESPORTAZIONE.indexOf("resultEsportazioneDato.push("));
    //Il pacchetto e' lo stesso, con lista e pagine vuote, e la console lo dice.
    assert.match(ESPORTAZIONE, /if \(soloPdf\) \{\s*messaggioUtente\("Code FIP-30 Pubblicazione del solo PDF: nessun dato dei box inviato a Correggo", "info"\);\s*\}\s*let pack = \{lista:resultEsportazioneDato, pagine:pagsData\};/);
});

test("IST-611: con soloPdf non si fermano l'export i box senza primaria (FIP-19) ne' i bollini (FIP-24)", () => {
    assert.ok(ESPORTAZIONE.includes("const listaKit = soloPdf ? null : readFile(Utility.percorsoListaKit(idKitLavorazione));"), "niente controllo delle primarie");
    assert.ok(ESPORTAZIONE.includes("if (livelloBollini != null && !soloPdf) {"), "niente bollini");
    //La voce si legge prima dei controlli, che stanno prima dello svuotamento.
    const lettura = ESPORTAZIONE.indexOf("const soloPdf = EsportazioneCorreggo.soloPdf(");
    const primarie = ESPORTAZIONE.indexOf("const listaKit = soloPdf ? null");
    const svuota = ESPORTAZIONE.indexOf('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/');
    assert.ok(lettura > 0 && lettura < primarie && primarie < svuota);
});

test("IST-611: senza soloPdf il giro delle pagine e' quello di prima; il PDF ha sempre pagine scelte e nascoste coperte", () => {
    //Dentro il giro le pagine scelte e le nascoste si trattano come prima, senza altri salti per soloPdf.
    const giro = ESPORTAZIONE.indexOf("for (let p = 0; p < pages.length && !soloPdf; p++) {");
    const nascosta = ESPORTAZIONE.indexOf("if (EsportazioneCorreggo.nascondePagina(pagineNascoste, pItem.name)) {");
    assert.ok(giro > 0 && nascosta > giro);
    assert.ok(!/if \(soloPdf\) \{\s*continue;/.test(ESPORTAZIONE), "nessun salto dentro il giro");
    assert.ok(ESPORTAZIONE.includes("app.pdfExportPreferences.pageRange = EsportazioneCorreggo.pageRange(pagineScelte);"));
    assert.ok(ESPORTAZIONE.includes("ficoProcess.copriPagineNascoste(app.activeDocument, pagineDaCoprire, percorsoSimbolo);"));
});

/* ---- IST-611: la casella "Pubblica solo il PDF" nella scheda Esporta, la stessa voce delle Impostazioni ---- */

const SCHERMATA = leggiFileDelPlugin("impostazioni/schermata.js").replace(/\r/g, "");

test("IST-611: la casella compare solo con l'export Correggo e la voce soloPdf dichiarata, anche spenta", () => {
    const voce = (valore) => (idSezione, idVoce) => (idSezione === "esportazioneCorreggo" && idVoce === "soloPdf" ? valore : null);
    assert.strictEqual(EsportazioneCorreggo.casellaSoloPdf("Correggo", voce(false)), true, "spenta: si vede");
    assert.strictEqual(EsportazioneCorreggo.casellaSoloPdf("Correggo", voce(true)), true, "accesa: si vede");
    assert.strictEqual(EsportazioneCorreggo.casellaSoloPdf("Correggo", voce(null)), false, "voce assente");
    assert.strictEqual(EsportazioneCorreggo.casellaSoloPdf("Correggo", voce("si")), false, "non acceso/spento");
    assert.strictEqual(EsportazioneCorreggo.casellaSoloPdf("Export Volantino", voce(true)), false, "altro tipo di export");
    assert.strictEqual(EsportazioneCorreggo.casellaSoloPdf("Correggo", null), false);
});

test("IST-611: la casella sta fra le opzioni Correggo della scheda Esporta, dopo l'alias, legata alla voce", () => {
    const opzioni = HTML.indexOf('id="opzioniExportCorreggo"');
    const alias = HTML.indexOf('id="rigaAliasCorreggo"');
    const riga = HTML.indexOf('id="rigaSoloPdfCorreggo"');
    const bottone = HTML.indexOf('id="esportaButton"');
    assert.ok(opzioni > 0 && alias > opzioni && riga > alias && bottone > riga, "dentro le opzioni Correggo, dopo l'alias");
    assert.match(HTML, /id="rigaSoloPdfCorreggo" style="display: none;/);
    const casella = HTML.substring(HTML.indexOf('<input type="checkbox" id="soloPdfCorreggo"'), HTML.indexOf("</label>", riga));
    assert.ok(casella.includes('data-impostazione="esportazioneCorreggo.soloPdf"'));
    assert.ok(casella.includes('onchange="ficoProcess.cambiaSoloPdfCorreggo()"'));
    assert.ok(!/\schecked[\s>]/.test(casella), "il valore viene dalla voce, non dall'HTML");
    assert.ok(casella.endsWith(">Pubblica solo il PDF"), "l'etichetta della casella");
});

/// Il testo di un membro di ficoProcess, anche async, da "    nome: " alla sua graffa di chiusura.
function membroQualsiasi(nome) {
    const inizio = FICO.indexOf("\n    " + nome + ": ");
    assert.notStrictEqual(inizio, -1, nome + " non trovato: il test va aggiornato");
    return FICO.substring(inizio + 1, FICO.indexOf("\n    },\n", inizio) + "\n    }".length);
}

/// mostraOpzioniCorreggo e i metodi della casella presi dal sorgente, con jQuery, document e Impostazioni finti.
/// voce e' la voce soloPdf dichiarata (o null); salva(valore) risponde come Istanta.
function schedaSoloPdf(voce, salva = async () => ({ esito: true, errore: "" })) {
    const casella = { checked: false, disabled: false };
    const display = {};
    const messaggi = [];
    const voci = voce == null ? [] : [voce];
    const $ = (selettore) => ({
        css: (nome, valore) => { if (nome === "display") { display[selettore] = valore; } },
        val: () => ""
    });
    const documento = { getElementById: (id) => id === "soloPdfCorreggo" ? casella : null };
    const middleware = {
        voceImpostazione: (s, v) => (s === "esportazioneCorreggo" ? voci.find(x => x.id === v) || null : null),
        valoreImpostazione(s, v) { const x = this.voceImpostazione(s, v); return x != null && x.valore !== undefined ? x.valore : null; },
        async salvaImpostazione(s, v, valore) {
            const esito = await salva(valore);
            if (esito.esito) { this.voceImpostazione(s, v).valore = valore; }
            return esito;
        }
    };
    const corpo = ["mostraOpzioniCorreggo", "aggiornaCasellaSoloPdfCorreggo", "cambiaSoloPdfCorreggo"].map(membroQualsiasi).join(",\n");
    const oggetto = new Function("$", "document", "pluginMiddleware", "EsportazioneCorreggo", "messaggioUtente", "return {\n" + corpo + "\n};")(
        $, documento, middleware, EsportazioneCorreggo, (testo, stile) => messaggi.push([testo, stile]));
    const operatore = async (acceso) => { casella.checked = acceso; await oggetto.cambiaSoloPdfCorreggo(); };
    return { oggetto, casella, display, messaggi, voci, operatore };
}

const VOCE_SOLO_PDF = (valore = false, modificabile = true) =>
    ({ id: "soloPdf", tipo: "opzioneExportCorreggo", etichetta: "Pubblica solo il PDF", valore: valore, modificabile: modificabile });

test("IST-611: con Correggo e la voce spenta la casella compare spenta, e con lei le opzioni Correggo", () => {
    const { oggetto, casella, display } = schedaSoloPdf(VOCE_SOLO_PDF(false));
    oggetto.mostraOpzioniCorreggo("Correggo");
    assert.strictEqual(display["#rigaSoloPdfCorreggo"], "flex");
    assert.strictEqual(display["#opzioniExportCorreggo"], "flex", "anche senza Pagine, Alias e Pagine nascoste");
    assert.strictEqual(casella.checked, false);
    assert.strictEqual(casella.disabled, false);
});

test("IST-611: la casella riporta la voce accesa, ed e' bloccata se la voce non e' modificabile", () => {
    const { oggetto, casella } = schedaSoloPdf(VOCE_SOLO_PDF(true, false));
    oggetto.mostraOpzioniCorreggo("Correggo");
    assert.strictEqual(casella.checked, true);
    assert.strictEqual(casella.disabled, true);
});

test("IST-611: senza la voce, o con un altro tipo di export, la casella non compare", () => {
    const senza = schedaSoloPdf(null);
    senza.oggetto.mostraOpzioniCorreggo("Correggo");
    assert.strictEqual(senza.display["#rigaSoloPdfCorreggo"], "none");
    assert.strictEqual(senza.display["#opzioniExportCorreggo"], "none");
    const altro = schedaSoloPdf(VOCE_SOLO_PDF(true));
    altro.oggetto.mostraOpzioniCorreggo("Export Volantino");
    assert.strictEqual(altro.display["#rigaSoloPdfCorreggo"], "none");
});

test("IST-611: l'operatore accende la casella e la voce si salva su Istanta", async () => {
    const salvati = [];
    const { oggetto, casella, voci, messaggi, operatore } = schedaSoloPdf(VOCE_SOLO_PDF(false), async (valore) => { salvati.push(valore); return { esito: true, errore: "" }; });
    oggetto.mostraOpzioniCorreggo("Correggo");
    await operatore(true);
    assert.deepStrictEqual(salvati, [true]);
    assert.strictEqual(voci[0].valore, true, "la voce delle Impostazioni e' accesa");
    assert.strictEqual(casella.checked, true);
    assert.strictEqual(casella.disabled, false);
    assert.deepStrictEqual(messaggi, []);
    //L'export legge la stessa voce.
    assert.strictEqual(EsportazioneCorreggo.soloPdf("Correggo", (s, v) => voci.find(x => x.id === v).valore), true);
});

test("IST-611: se Istanta non salva, la casella torna com'era e l'operatore e' avvisato", async () => {
    const { oggetto, casella, voci, messaggi, operatore } = schedaSoloPdf(VOCE_SOLO_PDF(false), async () => ({ esito: false, errore: "Istanta non raggiungibile" }));
    oggetto.mostraOpzioniCorreggo("Correggo");
    await operatore(true);
    assert.strictEqual(casella.checked, false);
    assert.strictEqual(voci[0].valore, false);
    assert.strictEqual(messaggi.length, 1);
    assert.match(messaggi[0][0], /^Code IMP-01 Impostazione Pubblica solo il PDF non salvata su Istanta: Istanta non raggiungibile/);
    assert.strictEqual(messaggi[0][1], "error");
});

test("IST-611: un salvataggio dalla schermata Impostazioni aggiorna anche la casella della scheda Esporta", () => {
    const cambia = SCHERMATA.substring(SCHERMATA.indexOf("async cambiaVoce(idSezione, idVoce, valore)"), SCHERMATA.indexOf("_sezionePercorsi(percorsi)"));
    assert.ok(cambia.includes(`$('input[data-impostazione="' + idSezione + "." + idVoce + '"]').prop("checked", vale === true);`));
    //Solo per le voci acceso/spento, dopo il salvataggio: nel finally, nel ramo della casella.
    assert.ok(cambia.indexOf('casella.prop("checked", vale === true);') < cambia.indexOf("input[data-impostazione="));
});

/* ---- IST-611: il link di un Correggo esterno nel popup ---- */

//Un esempio inventato con la forma di quello del Correggo esterno: due righe di testo e un indirizzo con un
//percorso Windows, spazi e backslash.
const INDIRIZZO_PROVA = "http://192.168.0.10:8080/volantini/D:\\Archivio\\Correggo Web 2.0\\volantini\\PROVA_LUNGA_20-01-27_CN_LA_1.pdf";
const LINK_PROVA = "E' disponibile la pubblicazione su CORREGGO di PROVA_LUNGA ver. 1<br>Link per consultazione in sola lettura  :<br>" + INDIRIZZO_PROVA;

test("IST-611: il messaggio si mostra per intero, a capo ai <br> e link compreso; Copia tutto copia tutto il messaggio", () => {
    const dati = EsportazioneCorreggo.linkDelPopup(LINK_PROVA);
    assert.deepStrictEqual(dati.righeMessaggio.slice(0, 2), ["E' disponibile la pubblicazione su CORREGGO di PROVA_LUNGA ver. 1", "Link per consultazione in sola lettura :"]);
    //Dopo le due righe di testo, il link spezzato come in "Link utili:": rimesso insieme e' il link esatto.
    assert.deepStrictEqual(dati.righeMessaggio.slice(2), dati.righeIndirizzo);
    assert.strictEqual(dati.righeMessaggio.slice(2).join(""), INDIRIZZO_PROVA);
    assert.strictEqual(dati.indirizzo, INDIRIZZO_PROVA);
    //TASK-70aa4679: il Copia del link copia l'indirizzo, Copia tutto le tre righe con l'indirizzo intero.
    assert.deepStrictEqual(dati.indirizzi, [{ indirizzo: INDIRIZZO_PROVA, righe: dati.righeIndirizzo }]);
    assert.strictEqual(dati.daCopiare, "E' disponibile la pubblicazione su CORREGGO di PROVA_LUNGA ver. 1\nLink per consultazione in sola lettura :\n" + INDIRIZZO_PROVA);
    assert.ok(dati.righeMessaggio.every(r => !/<br/i.test(r)));
});

test("IST-611: l'indirizzo spezzato ha righe non oltre il limite, tagliate dopo / o \\, e rimesse insieme e' identico", () => {
    const righe = EsportazioneCorreggo.linkDelPopup(LINK_PROVA).righeIndirizzo;
    assert.ok(righe.length > 1);
    assert.ok(righe.every(r => r.length <= EsportazioneCorreggo.LARGHEZZA_RIGA_LINK), JSON.stringify(righe));
    assert.strictEqual(righe.join(""), INDIRIZZO_PROVA);
    assert.ok(righe.slice(0, -1).every(r => /[\/\\]$/.test(r)), "le righe finiscono su un separatore: " + JSON.stringify(righe));
    //Senza separatori si taglia a larghezza fissa.
    assert.deepStrictEqual(EsportazioneCorreggo.spezzaIndirizzo("abcdefghij", 4), ["abcd", "efgh", "ij"]);
    assert.deepStrictEqual(EsportazioneCorreggo.spezzaIndirizzo("http://x", 40), ["http://x"]);
});

test("IST-611: <br> scritti in altri modi e righe vuote non contano", () => {
    const dati = EsportazioneCorreggo.linkDelPopup("Riga uno<BR/>  <br />Riga due<Br>https://esempio.test/a/b.pdf");
    assert.deepStrictEqual(dati.righeMessaggio, ["Riga uno", "Riga due", "https://esempio.test/a/b.pdf"]);
    assert.strictEqual(dati.indirizzo, "https://esempio.test/a/b.pdf");
});

test("IST-611: un testo con l'indirizzo dopo i due punti sulla stessa riga separa le due parti", () => {
    const dati = EsportazioneCorreggo.linkDelPopup("Link: http://esempio.test/v.pdf");
    assert.deepStrictEqual(dati.righeMessaggio, ["Link:", "http://esempio.test/v.pdf"]);
    assert.strictEqual(dati.indirizzi[0].indirizzo, "http://esempio.test/v.pdf");
    assert.strictEqual(dati.daCopiare, "Link: http://esempio.test/v.pdf");
});

test("IST-611: un link fatto del solo indirizzo resta com'e', e il messaggio e' l'indirizzo", () => {
    const dati = EsportazioneCorreggo.linkDelPopup("http://esempio.test/volantini/42");
    assert.deepStrictEqual(dati.righeMessaggio, ["http://esempio.test/volantini/42"]);
    assert.strictEqual(dati.daCopiare, "http://esempio.test/volantini/42");
    assert.deepStrictEqual(dati.righeIndirizzo, ["http://esempio.test/volantini/42"]);
});

test("TASK-70aa4679: due link nel messaggio, ognuno intero e col suo Copia; Copia tutto copia le quattro righe", () => {
    const dati = EsportazioneCorreggo.linkDelPopup("Download pdf:<br>https://esempio.test/a.pdf<br>Consultazione:<br>https://esempio.test/v?id=7&v=1");
    assert.deepStrictEqual(dati.indirizzi.map(i => i.indirizzo), ["https://esempio.test/a.pdf", "https://esempio.test/v?id=7&v=1"]);
    assert.strictEqual(dati.indirizzo, "https://esempio.test/a.pdf");
    assert.deepStrictEqual(dati.righeMessaggio, ["Download pdf:", "https://esempio.test/a.pdf", "Consultazione:", "https://esempio.test/v?id=7&v=1"]);
    assert.strictEqual(dati.daCopiare, "Download pdf:\nhttps://esempio.test/a.pdf\nConsultazione:\nhttps://esempio.test/v?id=7&v=1");
});

test("TASK-70aa4679: due indirizzi sulla stessa riga si separano; gli spazi di un percorso restano nell'indirizzo", () => {
    const dati = EsportazioneCorreggo.linkDelPopup("Link: http://esempio.test/a.pdf https://esempio.test/D:\\Cartella Web\\b.pdf");
    assert.deepStrictEqual(dati.indirizzi.map(i => i.indirizzo), ["http://esempio.test/a.pdf", "https://esempio.test/D:\\Cartella Web\\b.pdf"]);
    assert.ok(dati.indirizzi.every(i => i.righe.join("") === i.indirizzo));
    assert.strictEqual(dati.daCopiare, "Link: http://esempio.test/a.pdf https://esempio.test/D:\\Cartella Web\\b.pdf");
});

test("IST-611: senza indirizzo si mostra e si copia il messaggio intero, senza <br> e senza Link utili", () => {
    const dati = EsportazioneCorreggo.linkDelPopup("Pubblicazione pronta<br>chiedi il link all'agenzia");
    assert.strictEqual(dati.indirizzo, null);
    assert.deepStrictEqual(dati.indirizzi, []);
    assert.deepStrictEqual(dati.righeIndirizzo, []);
    assert.deepStrictEqual(dati.righeMessaggio, ["Pubblicazione pronta", "chiedi il link all'agenzia"]);
    assert.strictEqual(dati.daCopiare, "Pubblicazione pronta\nchiedi il link all'agenzia");
});
