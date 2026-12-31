/*
 * TASK-4a7463f3: i tipi di export di un kit avviato si cambiano in Istanta Web Platform, e il Plugin li rilegge da
 * Istanta. TASK-a9aae73c: solo con il pulsante accanto alla tendina della scheda Esporta, mai aprendo il documento.
 *
 * - La tendina offre solo i tipi della lavorazione aperta, anche se si disegna prima che sia letta.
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
const HTML = leggiFileDelPlugin("index.html").replace(/\r/g, "");
const ESITO = TipiExportLavorazione.ESITO;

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

test("messaggio: uno per ogni esito, con il codice quando i tipi non sono stati aggiornati", () => {
    const stili = Object.values(ESITO).map(esito => [esito, TipiExportLavorazione.messaggio(esito).stile]);
    assert.deepStrictEqual(stili, [["aggiornati", "success"], ["invariati", "info"], ["non_letti", "warning"],
        ["documento_cambiato", "warning"], ["senza_lavorazione", "warning"]]);
    for (const esito of Object.values(ESITO)) {
        const { testo, stile, secondi } = TipiExportLavorazione.messaggio(esito);
        assert.strictEqual(testo.startsWith("Code FIP-32 "), stile === "warning", testo);
        assert.ok(secondi > 0, "il messaggio si chiude da solo");
    }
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

/// La scheda Esporta di un documento aperto: `risposta` e' cio' che Istanta restituisce per la lavorazione, o un errore
/// da lanciare; `installazione` i tipi che ha adesso l'installazione. `voce` e' quella di lavorazioni.json, `salvate`
/// quelle riscritte.
function documentoAperto({ meta = META, scelto = "0", risposta, installazione = TIPI_INSTALLAZIONE }) {
    const pagina = { voci: [], scelto: scelto, pulsante: "block", banner: "avviso", chiamate: [], avvisi: [], salvate: [], opzioniCorreggo: [], soloPilota: [], messaggi: [] };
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
        css: (nome, valore) => { if (selettore === "#esportaButton" && nome === "display") { pagina.pulsante = valore; } },
        text: () => ({ attr: () => {} })
    });
    const risincronizza = { disabled: false };
    const documento = { getElementById: (id) => id === "risincronizzaTipiExport" ? risincronizza : null };
    const app = { activeDocument: { name: "Volantino.indd" } };
    const messaggioUtente = (testo, stile) => { pagina.messaggi.push([stile, testo]); };
    const ctx = { idKitLavorazione: 10, docInLavorazione: { name: "Volantino.indd" }, voce: voceDi(meta) };
    const Utility = {
        voceLavorazione: (base, macchina, nome) => nome === "Volantino.indd" ? ctx.voce : null,
        salvaVoceLavorazione: (base, macchina, voce) => { pagina.salvate.push(voce); }
    };
    const console = { log: () => {}, warn: (testo) => pagina.avvisi.push(testo) };
    const metodo = (intestazione) => {
        const testo = corpoMetodo(intestazione).replace(/\b(idKitLavorazione|docInLavorazione)\b/g, "ctx.$1");
        const parametri = testo.substring(testo.indexOf("(") + 1, testo.indexOf(")"));
        return new Function("$", "TipiExportLavorazione", "Utility", "ctx", "pathLavorazione", "idMacchina", "libroDelDocumentoInLavorazione", "console", "document", "app", "messaggioUtente", "ficoProcess",
            "return " + (/: ?async function/.test(testo) ? "async " : "") + "function(" + parametri + ")" + testo.substring(testo.indexOf("{")) + ";")(
            $, TipiExportLavorazione, Utility, ctx, "/cartella", () => "mac-1", () => null, console, documento, app, messaggioUtente, oggetto);
    };
    const oggetto = {};
    Object.assign(oggetto, {
        metaLavorazioneCorrente: { meta: meta, idLavorazione: 10 },
        risincronizzazioneTipiExportInCorso: false,
        sourceTipiExport: { content: TIPI_INSTALLAZIONE },
        tipiExportMostrati: null,
        requestFicoData: async (url) => {
            pagina.chiamate.push(url);
            if (url === "FicoProcess/getTipiDiExport") { return { esito: true, content: installazione }; }
            const esito = typeof risposta === "function" ? risposta(ctx) : risposta;
            if (esito instanceof Error) { throw esito; }
            return esito;
        },
        mostraOpzioniCorreggo: (titolo) => pagina.opzioniCorreggo.push(titolo),
        mostraSoloPilotaKitProxy: (titolo) => pagina.soloPilota.push(titolo),
        tipoDiExportValido: metodo("tipoDiExportValido: function (guidID)"),
        disattivaPulsanteExport: metodo("disattivaPulsanteExport: function ()"),
        disegnaTipiExport: metodo("disegnaTipiExport: function (guidScelto)"),
        aggiornaTipiDiExportLavorazione: metodo("aggiornaTipiDiExportLavorazione: async function ()"),
        risincronizzaTipiDiExport: metodo("risincronizzaTipiDiExport: async function ()"),
        checklavorazioneSelezionata: metodo("checklavorazioneSelezionata:async function()"),
        aggiornaSoloPilotaKitProxy: () => {},
        allineaTendinaTipiExport: metodo("allineaTendinaTipiExport: function ()")
    });
    oggetto.disegnaTipiExport(scelto);
    return { oggetto, pagina, ctx, risincronizza };
}

/// Il Plugin prima che una lavorazione sia letta. scaricaFicoData fa quello che conta di quella vera: riempie i dati
/// di contesto e disegna la tendina.
function pannelloSenzaLavorazione({ risposta = new Error("Errore di rete") } = {}) {
    const scheda = documentoAperto({ risposta: risposta });
    const { oggetto } = scheda;
    oggetto.metaLavorazioneCorrente = {};
    Object.assign(oggetto, { sourceTipiExport: null, tipiExportMostrati: null, sourceFormati: null, sourceCanali: null, sourceAree: null });
    oggetto.scaricaFicoData = async () => {
        Object.assign(oggetto, { sourceFormati: [{ guidID: "f-vol" }], sourceCanali: [{ guidID: "c-ss" }], sourceAree: [{ guidID: "a-to" }] });
        oggetto.sourceTipiExport = { content: TIPI_INSTALLAZIONE };
        oggetto.disegnaTipiExport("0");
    };
    scheda.pagina.voci = [];
    return scheda;
}

const META_KIT = Object.assign({}, META, { guidFormato: "f-vol", guidCanale: "c-ss", guidArea: "a-to", tipiDiExportInKit: [tipo("t-vol")] });

const conTipi = (...guid) => ({ esito: true, error: "", tipiDiExportInKit: guid.map(tipo) });
const guidDelMeta = (meta) => meta.tipiDiExportInKit.map(t => t.tipoDiExportGuidID);

test("un tipo aggiunto compare nella tendina, nel Meta in memoria e in lavorazioni.json", async () => {
    const { oggetto, pagina } = documentoAperto({ risposta: conTipi("t-vol", "t-web", "t-pop") });
    assert.deepStrictEqual(pagina.voci, ["0", "t-vol", "t-web"]);

    assert.strictEqual(await oggetto.aggiornaTipiDiExportLavorazione(), ESITO.AGGIORNATI);

    assert.deepStrictEqual(pagina.chiamate, ["FicoProcess/getTipiDiExportLavorazione/10", "FicoProcess/getTipiDiExport"]);
    assert.deepStrictEqual(pagina.voci, ["0", "t-vol", "t-web", "t-pop"]);
    assert.deepStrictEqual(guidDelMeta(oggetto.metaLavorazioneCorrente.meta), ["t-vol", "t-web", "t-pop"]);
    assert.strictEqual(pagina.salvate.length, 1);
    assert.deepStrictEqual(guidDelMeta(JSON.parse(pagina.salvate[0].details.meta)), ["t-vol", "t-web", "t-pop"]);
    assert.strictEqual(oggetto.metaLavorazioneCorrente.meta.titolo, "SS TO VOL");
});

test("un tipo aggiunto non cambia la scelta gia' fatta dall'operatore", async () => {
    const { oggetto, pagina } = documentoAperto({ scelto: "t-web", risposta: conTipi("t-web", "t-pop") });

    await oggetto.aggiornaTipiDiExportLavorazione();

    assert.deepStrictEqual(pagina.voci, ["0", "t-web", "t-pop"]);
    assert.strictEqual(pagina.scelto, "t-web");
    assert.strictEqual(pagina.pulsante, "block");
    assert.deepStrictEqual(pagina.opzioniCorreggo, []);
});

test("il tipo scelto non c'e' piu': la scelta si azzera, con il pulsante e le sue opzioni", async () => {
    const { oggetto, pagina } = documentoAperto({ scelto: "t-web", risposta: conTipi("t-vol") });

    await oggetto.aggiornaTipiDiExportLavorazione();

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

    assert.strictEqual(await oggetto.aggiornaTipiDiExportLavorazione(), ESITO.INVARIATI);

    assert.deepStrictEqual(pagina.salvate, []);
    assert.strictEqual(pagina.scelto, "t-vol");
});

test("kit maschera: i tipi cambiano anche dentro maschera", async () => {
    const { oggetto } = documentoAperto({ meta: META_MASCHERA, risposta: conTipi("t-pop") });

    await oggetto.aggiornaTipiDiExportLavorazione();

    assert.deepStrictEqual(guidDelMeta(oggetto.metaLavorazioneCorrente.meta.maschera), ["t-pop"]);
    assert.strictEqual(oggetto.metaLavorazioneCorrente.meta.maschera.guidIdKitMaschera, "km-1");
});

test("Istanta non risponde, non conosce la chiamata o non ha la lavorazione: resta tutto com'era", async () => {
    for (const risposta of [new Error("Errore di rete"), null, { esito: false, error: "lavorazione_non_trovata", tipiDiExportInKit: [] }]) {
        const { oggetto, pagina } = documentoAperto({ scelto: "t-vol", risposta: risposta });

        assert.strictEqual(await oggetto.aggiornaTipiDiExportLavorazione(), ESITO.NON_LETTI);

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
        assert.strictEqual(await oggetto.aggiornaTipiDiExportLavorazione(), ESITO.DOCUMENTO_CAMBIATO);
        assert.deepStrictEqual(pagina.salvate, []);
        assert.strictEqual(oggetto.metaLavorazioneCorrente.meta, META);
        assert.deepStrictEqual(pagina.voci, ["0", "t-vol", "t-web"]);
    }
});

test("lavorazione non ancora in memoria, o nessuna lavorazione: non cambia niente", async () => {
    const nonLetta = documentoAperto({ risposta: conTipi("t-pop") });
    nonLetta.oggetto.metaLavorazioneCorrente = { meta: { guidId: "rt-vecchio", tipiDiExportInKit: [tipo("t-web")] }, idLavorazione: 9 };
    assert.strictEqual(await nonLetta.oggetto.aggiornaTipiDiExportLavorazione(), ESITO.NON_LETTI);
    assert.deepStrictEqual(nonLetta.pagina.salvate, []);
    assert.deepStrictEqual(guidDelMeta(nonLetta.oggetto.metaLavorazioneCorrente.meta), ["t-web"]);

    const senza = documentoAperto({ risposta: conTipi("t-pop") });
    senza.ctx.idKitLavorazione = 0;
    assert.strictEqual(await senza.oggetto.aggiornaTipiDiExportLavorazione(), ESITO.SENZA_LAVORAZIONE);
    assert.deepStrictEqual(senza.pagina.chiamate, [], "senza lavorazione non si chiede niente a Istanta");
});

test("un tipo creato nell'installazione a Plugin aperto compare anche lui", async () => {
    const nuovo = { guidID: "t-nuovo", titolo: "Correggo", codice: "COR" };
    const { oggetto, pagina } = documentoAperto({ risposta: conTipi("t-vol", "t-nuovo"), installazione: TIPI_INSTALLAZIONE.concat(nuovo) });

    assert.strictEqual(await oggetto.aggiornaTipiDiExportLavorazione(), ESITO.AGGIORNATI);

    assert.deepStrictEqual(pagina.voci, ["0", "t-vol", "t-nuovo"]);
});

/* ---- TASK-a9aae73c: il pulsante accanto alla tendina ---- */

test("pulsante: spento mentre Istanta risponde, un secondo clic non parte, poi dice com'e' andata", async () => {
    const { oggetto, pagina, risincronizza } = documentoAperto({ risposta: conTipi("t-vol", "t-pop") });

    const primo = oggetto.risincronizzaTipiDiExport();
    assert.strictEqual(risincronizza.disabled, true);
    await oggetto.risincronizzaTipiDiExport();
    await primo;

    assert.strictEqual(pagina.chiamate.length, 2, "le due richieste del primo clic");
    assert.strictEqual(risincronizza.disabled, false);
    assert.deepStrictEqual(pagina.voci, ["0", "t-vol", "t-pop"]);
    assert.deepStrictEqual(pagina.messaggi, [["success", "Tipi di esportazione aggiornati"]]);
});

test("pulsante: con Istanta ferma lo dice, si riaccende e la tendina resta com'era", async () => {
    const { oggetto, pagina, risincronizza } = documentoAperto({ scelto: "t-vol", risposta: new Error("Errore di rete") });

    await oggetto.risincronizzaTipiDiExport();

    assert.strictEqual(risincronizza.disabled, false);
    assert.strictEqual(oggetto.risincronizzazioneTipiExportInCorso, false);
    assert.deepStrictEqual(pagina.voci, ["0", "t-vol", "t-web"]);
    assert.strictEqual(pagina.scelto, "t-vol");
    assert.strictEqual(pagina.messaggi.length, 1);
    assert.strictEqual(pagina.messaggi[0][0], "warning");
});

/* ---- TASK-a9aae73c: solo i tipi della lavorazione ---- */

test("primo documento aperto: la tendina offre solo i tipi della lavorazione, senza chiedere niente a Istanta", async () => {
    const { oggetto, pagina, ctx } = pannelloSenzaLavorazione();
    ctx.voce = voceDi(META_KIT);

    assert.strictEqual(await oggetto.checklavorazioneSelezionata(), true);

    assert.deepStrictEqual(pagina.voci, ["0", "t-vol"]);
    assert.deepStrictEqual(pagina.chiamate, []);
});

test("kit appena iniziato: nessun tipo prima, poi solo quelli del kit", async () => {
    const { oggetto, pagina, ctx } = pannelloSenzaLavorazione();
    ctx.voce = null;
    await oggetto.scaricaFicoData();
    assert.strictEqual(await oggetto.checklavorazioneSelezionata(), false);
    assert.deepStrictEqual(pagina.voci, ["0"], "senza una lavorazione letta non si offre nessun tipo");

    ctx.voce = voceDi(META_KIT);
    await oggetto.checklavorazioneSelezionata();

    assert.deepStrictEqual(pagina.voci, ["0", "t-vol"]);
});

test("passando a un documento con altri tipi la tendina prende i suoi, e la scelta di prima si azzera", async () => {
    const { oggetto, pagina, ctx } = pannelloSenzaLavorazione();
    ctx.voce = voceDi(META_KIT);
    await oggetto.checklavorazioneSelezionata();
    pagina.scelto = "t-vol";

    ctx.voce = voceDi(Object.assign({}, META_KIT, { tipiDiExportInKit: [tipo("t-web"), tipo("t-pop")] }), 11);
    await oggetto.checklavorazioneSelezionata();

    assert.deepStrictEqual(pagina.voci, ["0", "t-web", "t-pop"]);
    assert.strictEqual(pagina.scelto, "0");
    assert.strictEqual(pagina.pulsante, "none");
});

test("rileggendo la stessa lavorazione la scelta dell'operatore resta", async () => {
    const { oggetto, pagina, ctx } = pannelloSenzaLavorazione();
    ctx.voce = voceDi(META_KIT);
    await oggetto.checklavorazioneSelezionata();
    pagina.scelto = "t-vol";
    pagina.pulsante = "block";

    await oggetto.checklavorazioneSelezionata();

    assert.strictEqual(pagina.scelto, "t-vol");
    assert.strictEqual(pagina.pulsante, "block");
});

/* ---- dove si usano ---- */

test("i tipi si rileggono solo dal pulsante: niente all'apertura del documento", () => {
    assert.doesNotMatch(INDEX_NEW, /aggiornaTipiDiExportLavorazione|risincronizzaTipiDiExport|getTipiDiExportLavorazione/);
    const chiamate = FICO.split("\n").filter(riga => /\.aggiornaTipiDiExportLavorazione\(/.test(riga) && !riga.trim().startsWith("//"));
    assert.strictEqual(chiamate.length, 1);
    assert.ok(corpoMetodo("risincronizzaTipiDiExport: async function ()").includes(chiamate[0].trim()));
    assert.doesNotMatch(FICO, /\.risincronizzaTipiDiExport\(/, "nemmeno il pulsante si preme da codice");
});

test("il pulsante sta sulla riga della tendina, subito dopo, con il suo suggerimento", () => {
    const riga = HTML.substring(HTML.indexOf('<sp-picker id="cmbTipiDiExport"'), HTML.indexOf('id="rigaSoloPilotaKitProxy"'));
    const pulsante = riga.match(/<sp-action-button id="risincronizzaTipiExport"[^>]*>/);
    assert.ok(pulsante, "pulsante non trovato accanto alla tendina");
    assert.ok(!riga.substring(0, pulsante.index).includes("</div>"), "e' nella stessa riga");
    assert.match(pulsante[0], /onclick="ficoProcess\.risincronizzaTipiDiExport\(\);"/);
    assert.match(pulsante[0], /title="Risincronizza i tipi di esportazione"/);
    assert.match(riga, /images\/refresh\.png/);
});

test("la lavorazione in memoria porta il suo id, e la tendina si disegna in un punto solo", () => {
    assert.match(corpoMetodo("checklavorazioneSelezionata:async function()"), /idLavorazione:refFileLavorazione\[0\]\.id/);
    const disegni = FICO.split("\n").filter(riga => riga.includes('$("#cmbTipiDiExport").find("sp-menu")') && !riga.trim().startsWith("//"));
    assert.strictEqual(disegni.length, 1);
});
