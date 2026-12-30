/*
 * TASK-4a7463f3: i tipi di export di un kit avviato si cambiano in Istanta Web Platform, e il Plugin li rilegge da
 * Istanta aprendo il documento.
 *
 * - La voce di lavorazioni.json e il Meta in memoria prendono i tipi di Istanta; il resto non cambia.
 * - La tendina della scheda Esporta si ridisegna solo se i tipi validi sono altri, tenendo la scelta dell'operatore.
 * - Se Istanta non risponde, se risponde senza tipi o se intanto cambia il documento, resta tutto com'era.
 *
 * tipiExportLavorazione.js e' puro e si carica com'e'. ficoProcess.js e indexNew.js fanno require('indesign'): i pezzi
 * si prendono dal sorgente, come negli altri test del Plugin.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");
const TipiExportLavorazione = require("../../plugin/tipiExportLavorazione");

const FICO = leggiFileDelPlugin("ficoProcess.js").replace(/\r/g, "");
const INDEX_NEW = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");

const tipo = (guid) => ({ tipoDiExportGuidID: guid, filtro: [] });
const META = { guidId: "rt-1", titolo: "SS TO VOL", tipiDiExportInKit: [tipo("t-vol"), tipo("t-web")] };
const META_MASCHERA = Object.assign({}, META, { maschera: { guidIdKitMaschera: "km-1", tipiDiExportInKit: [tipo("t-vol"), tipo("t-web")] } });
const voceDi = (meta, id = 10) => ({ id: id, nomeFile: "Volantino.indd", details: { stato: 1, meta: JSON.stringify(meta) } });

/* ---- tipiExportLavorazione.js ---- */

test("daRisposta: i tipi di una risposta valida, altrimenti null", () => {
    assert.deepStrictEqual(TipiExportLavorazione.daRisposta({ esito: true, error: "", tipiDiExportInKit: [tipo("t-vol")] }), [tipo("t-vol")]);
    assert.strictEqual(TipiExportLavorazione.daRisposta(null), null);
    assert.strictEqual(TipiExportLavorazione.daRisposta({ esito: false, error: "lavorazione_non_trovata", tipiDiExportInKit: [] }), null);
    assert.strictEqual(TipiExportLavorazione.daRisposta({ esito: true, tipiDiExportInKit: [] }), null, "un kit ha sempre almeno un tipo");
    assert.strictEqual(TipiExportLavorazione.daRisposta({ esito: true, tipiDiExportInKit: [null, {}] }), null);
    assert.strictEqual(TipiExportLavorazione.daRisposta({ esito: true }), null);
});

test("conTipi: cambia solo i tipi, anche dentro maschera, e non tocca il Meta ricevuto", () => {
    const prima = JSON.stringify(META_MASCHERA);
    const dopo = TipiExportLavorazione.conTipi(META_MASCHERA, [tipo("t-pop")]);
    assert.deepStrictEqual(dopo, {
        guidId: "rt-1", titolo: "SS TO VOL", tipiDiExportInKit: [tipo("t-pop")],
        maschera: { guidIdKitMaschera: "km-1", tipiDiExportInKit: [tipo("t-pop")] }
    });
    assert.strictEqual(JSON.stringify(META_MASCHERA), prima);
    assert.strictEqual("maschera" in TipiExportLavorazione.conTipi(META, [tipo("t-pop")]), false);
});

test("voceConTipi: la voce con il Meta nuovo, che resta una stringa JSON", () => {
    const voce = voceDi(META);
    const nuova = TipiExportLavorazione.voceConTipi(voce, 10, [tipo("t-vol")]);
    assert.strictEqual(nuova.nomeFile, "Volantino.indd");
    assert.strictEqual(nuova.details.stato, 1);
    assert.deepStrictEqual(JSON.parse(nuova.details.meta), Object.assign({}, META, { tipiDiExportInKit: [tipo("t-vol")] }));
    assert.deepStrictEqual(voce, voceDi(META), "la voce ricevuta non cambia");
});

test("voceConTipi: null se non c'e' niente da riscrivere", () => {
    assert.strictEqual(TipiExportLavorazione.voceConTipi(voceDi(META), 10, META.tipiDiExportInKit), null, "stessi tipi");
    assert.strictEqual(TipiExportLavorazione.voceConTipi(voceDi(META, 11), 10, [tipo("t-vol")]), null, "un'altra lavorazione");
    assert.strictEqual(TipiExportLavorazione.voceConTipi(null, 10, [tipo("t-vol")]), null);
    assert.strictEqual(TipiExportLavorazione.voceConTipi({ id: 10, details: { meta: "{" } }, 10, [tipo("t-vol")]), null);
});

test("stessiGuid: stesse voci nello stesso ordine", () => {
    assert.strictEqual(TipiExportLavorazione.stessiGuid(["a", "b"], ["a", "b"]), true);
    assert.strictEqual(TipiExportLavorazione.stessiGuid(["a", "b"], ["a"]), false);
    assert.strictEqual(TipiExportLavorazione.stessiGuid(["a", "b"], ["b", "a"]), false);
    assert.strictEqual(TipiExportLavorazione.stessiGuid(null, []), false, "tendina mai disegnata");
});

/* ---- ficoProcess.js, sul sorgente ---- */

function corpoMetodo(intestazione) {
    const inizio = FICO.indexOf("    " + intestazione);
    assert.notStrictEqual(inizio, -1, intestazione + " non trovato");
    return FICO.substring(inizio, FICO.indexOf("\n    },\n", inizio) + "\n    }".length);
}

const TIPI_INSTALLAZIONE = [
    { guidID: "t-vol", titolo: "Volantino", codice: "VOL" },
    { guidID: "t-web", titolo: "Web", codice: "WEB" },
    { guidID: "t-pop", titolo: "Locandine", codice: "POP" }
];

/// La scheda Esporta di un documento aperto: `risposta` e' cio' che Istanta restituisce, o un errore da lanciare.
/// `voce` e' quella di lavorazioni.json, `salvate` quelle riscritte.
function documentoAperto({ meta = META, scelto = "0", risposta }) {
    const pagina = { voci: [], scelto: scelto, pulsante: "block", banner: "avviso", chiamate: [], avvisi: [], salvate: [], opzioniCorreggo: [], soloPilota: [] };
    const menu = {
        empty: () => { pagina.voci = []; },
        append: (html) => {
            const guid = html.match(/value="([^"]*)"/)[1];
            pagina.voci.push(guid);
            if (/<sp-menu-item selected /.test(html)) { pagina.scelto = guid; }
        }
    };
    const $ = (selettore) => ({
        find: () => menu,
        val: () => pagina.scelto,
        empty: () => { if (selettore === "#exportProfileMissingBanner") { pagina.banner = ""; } },
        css: (nome, valore) => { if (selettore === "#esportaButton" && nome === "display") { pagina.pulsante = valore; } }
    });
    const ctx = { idKitLavorazione: 10, docInLavorazione: { name: "Volantino.indd" } };
    const Utility = {
        voceLavorazione: (base, macchina, nome) => nome === "Volantino.indd" ? voceDi(meta) : null,
        salvaVoceLavorazione: (base, macchina, voce) => { pagina.salvate.push(voce); }
    };
    const console = { log: () => {}, warn: (testo) => pagina.avvisi.push(testo) };
    const metodo = (intestazione) => {
        const testo = corpoMetodo(intestazione).replace(/\b(idKitLavorazione|docInLavorazione)\b/g, "ctx.$1");
        const parametri = testo.substring(testo.indexOf("(") + 1, testo.indexOf(")"));
        return new Function("$", "TipiExportLavorazione", "Utility", "ctx", "pathLavorazione", "idMacchina", "libroDelDocumentoInLavorazione", "console",
            "return " + (/: async function/.test(testo) ? "async " : "") + "function(" + parametri + ")" + testo.substring(testo.indexOf("{")) + ";")(
            $, TipiExportLavorazione, Utility, ctx, "/cartella", () => "mac-1", () => null, console);
    };
    const oggetto = {
        metaLavorazioneCorrente: { meta: meta, idLavorazione: 10 },
        sourceTipiExport: { content: TIPI_INSTALLAZIONE },
        tipiExportMostrati: null,
        requestFicoData: async (url) => {
            pagina.chiamate.push(url);
            const esito = typeof risposta === "function" ? risposta(ctx) : risposta;
            if (esito instanceof Error) { throw esito; }
            return esito;
        },
        mostraOpzioniCorreggo: (titolo) => pagina.opzioniCorreggo.push(titolo),
        mostraSoloPilotaKitProxy: (titolo) => pagina.soloPilota.push(titolo),
        tipoDiExportValido: metodo("tipoDiExportValido: function (guidID)"),
        disattivaPulsanteExport: metodo("disattivaPulsanteExport: function ()"),
        disegnaTipiExport: metodo("disegnaTipiExport: function (guidScelto)"),
        aggiornaTipiDiExportLavorazione: metodo("aggiornaTipiDiExportLavorazione: async function (letturaLavorazione)"),
        allineaTendinaTipiExport: metodo("allineaTendinaTipiExport: function ()")
    };
    oggetto.disegnaTipiExport(scelto);
    return { oggetto, pagina, ctx };
}

const conTipi = (...guid) => ({ esito: true, error: "", tipiDiExportInKit: guid.map(tipo) });
const guidDelMeta = (meta) => meta.tipiDiExportInKit.map(t => t.tipoDiExportGuidID);

test("un tipo aggiunto compare nella tendina, nel Meta in memoria e in lavorazioni.json", async () => {
    const { oggetto, pagina } = documentoAperto({ risposta: conTipi("t-vol", "t-web", "t-pop") });
    assert.deepStrictEqual(pagina.voci, ["0", "t-vol", "t-web"]);

    assert.strictEqual(await oggetto.aggiornaTipiDiExportLavorazione(Promise.resolve(true)), true);

    assert.deepStrictEqual(pagina.chiamate, ["FicoProcess/getTipiDiExportLavorazione/10"]);
    assert.deepStrictEqual(pagina.voci, ["0", "t-vol", "t-web", "t-pop"]);
    assert.deepStrictEqual(guidDelMeta(oggetto.metaLavorazioneCorrente.meta), ["t-vol", "t-web", "t-pop"]);
    assert.strictEqual(pagina.salvate.length, 1);
    assert.deepStrictEqual(guidDelMeta(JSON.parse(pagina.salvate[0].details.meta)), ["t-vol", "t-web", "t-pop"]);
    assert.strictEqual(oggetto.metaLavorazioneCorrente.meta.titolo, "SS TO VOL");
});

test("un tipo aggiunto non cambia la scelta gia' fatta dall'operatore", async () => {
    const { oggetto, pagina } = documentoAperto({ scelto: "t-web", risposta: conTipi("t-web", "t-pop") });

    await oggetto.aggiornaTipiDiExportLavorazione(Promise.resolve(true));

    assert.deepStrictEqual(pagina.voci, ["0", "t-web", "t-pop"]);
    assert.strictEqual(pagina.scelto, "t-web");
    assert.strictEqual(pagina.pulsante, "block");
    assert.deepStrictEqual(pagina.opzioniCorreggo, []);
});

test("il tipo scelto non c'e' piu': la scelta si azzera, con il pulsante e le sue opzioni", async () => {
    const { oggetto, pagina } = documentoAperto({ scelto: "t-web", risposta: conTipi("t-vol") });

    await oggetto.aggiornaTipiDiExportLavorazione(Promise.resolve(true));

    assert.deepStrictEqual(pagina.voci, ["0", "t-vol"]);
    assert.strictEqual(pagina.scelto, "0");
    assert.strictEqual(pagina.pulsante, "none");
    assert.strictEqual(pagina.banner, "");
    assert.deepStrictEqual(pagina.opzioniCorreggo, [null]);
    assert.deepStrictEqual(pagina.soloPilota, [null]);
});

test("stessi tipi: ne' lavorazioni.json ne' la tendina si riscrivono", async () => {
    const { oggetto, pagina } = documentoAperto({ scelto: "t-vol", risposta: conTipi("t-vol", "t-web") });
    oggetto.disegnaTipiExport = () => assert.fail("la tendina non va ridisegnata");

    assert.strictEqual(await oggetto.aggiornaTipiDiExportLavorazione(Promise.resolve(true)), true);

    assert.deepStrictEqual(pagina.salvate, []);
    assert.strictEqual(pagina.scelto, "t-vol");
});

test("kit maschera: i tipi cambiano anche dentro maschera", async () => {
    const { oggetto } = documentoAperto({ meta: META_MASCHERA, risposta: conTipi("t-pop") });

    await oggetto.aggiornaTipiDiExportLavorazione(Promise.resolve(true));

    assert.deepStrictEqual(guidDelMeta(oggetto.metaLavorazioneCorrente.meta.maschera), ["t-pop"]);
    assert.strictEqual(oggetto.metaLavorazioneCorrente.meta.maschera.guidIdKitMaschera, "km-1");
});

test("Istanta non risponde, non conosce la chiamata o non ha la lavorazione: resta tutto com'era", async () => {
    for (const risposta of [new Error("Errore di rete"), null, { esito: false, error: "lavorazione_non_trovata", tipiDiExportInKit: [] }]) {
        const { oggetto, pagina } = documentoAperto({ scelto: "t-vol", risposta: risposta });

        assert.strictEqual(await oggetto.aggiornaTipiDiExportLavorazione(Promise.resolve(true)), false);

        assert.deepStrictEqual(pagina.voci, ["0", "t-vol", "t-web"]);
        assert.strictEqual(pagina.scelto, "t-vol");
        assert.strictEqual(oggetto.metaLavorazioneCorrente.meta, META);
        assert.deepStrictEqual(pagina.salvate, []);
        assert.strictEqual(pagina.avvisi.length, 1, "lo dice in console");
    }
});

test("il documento cambia mentre Istanta risponde: i tipi non finiscono sull'altra lavorazione", async () => {
    const altroDocumento = documentoAperto({ risposta: (ctx) => { ctx.docInLavorazione = { name: "Altro.indd" }; return conTipi("t-pop"); } });
    const altraLavorazione = documentoAperto({ risposta: (ctx) => { ctx.idKitLavorazione = 11; return conTipi("t-pop"); } });

    for (const { oggetto, pagina } of [altroDocumento, altraLavorazione]) {
        assert.strictEqual(await oggetto.aggiornaTipiDiExportLavorazione(Promise.resolve(true)), false);
        assert.deepStrictEqual(pagina.salvate, []);
        assert.strictEqual(oggetto.metaLavorazioneCorrente.meta, META);
        assert.deepStrictEqual(pagina.voci, ["0", "t-vol", "t-web"]);
    }
});

test("aspetta la lettura della lavorazione: prima il Meta in memoria e' ancora quello del documento di prima", async () => {
    const { oggetto, pagina } = documentoAperto({ risposta: conTipi("t-vol", "t-pop") });
    oggetto.metaLavorazioneCorrente = { meta: { guidId: "rt-vecchio", tipiDiExportInKit: [tipo("t-web")] }, idLavorazione: 9 };
    let finita;
    const lettura = new Promise(resolve => { finita = resolve; });

    const esito = oggetto.aggiornaTipiDiExportLavorazione(lettura);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepStrictEqual(pagina.salvate, []);
    oggetto.metaLavorazioneCorrente = { meta: META, idLavorazione: 10 };
    finita(true);

    assert.strictEqual(await esito, true);
    assert.deepStrictEqual(guidDelMeta(oggetto.metaLavorazioneCorrente.meta), ["t-vol", "t-pop"]);
});

/* ---- dove si usano ---- */

test("aprendo il documento i tipi si rileggono, senza aspettarli e solo con Istanta collegata", () => {
    const inizio = INDEX_NEW.indexOf("async function initDocumentInLavorazione()");
    const corpo = INDEX_NEW.substring(inizio, INDEX_NEW.indexOf("\n}\n", inizio));
    const chiamata = corpo.indexOf("ficoProcess.aggiornaTipiDiExportLavorazione(res);");
    assert.notStrictEqual(chiamata, -1);
    assert.doesNotMatch(corpo, /await ficoProcess\.aggiornaTipiDiExportLavorazione/);
    assert.ok(corpo.lastIndexOf("if (IstantaState.Logged == istantaState) {", chiamata) >= 0);
    assert.match(corpo.substring(0, chiamata), /res = [^;\n]*checklavorazioneSelezionata\(\)/, "res e' la lettura della lavorazione");
});

test("la lavorazione in memoria porta il suo id, e la tendina si disegna in un punto solo", () => {
    assert.match(corpoMetodo("checklavorazioneSelezionata:async function()"), /idLavorazione:refFileLavorazione\[0\]\.id/);
    const disegni = FICO.split("\n").filter(riga => riga.includes('$("#cmbTipiDiExport").find("sp-menu")') && !riga.trim().startsWith("//"));
    assert.strictEqual(disegni.length, 1);
});
