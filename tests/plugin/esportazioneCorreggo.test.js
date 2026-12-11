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
