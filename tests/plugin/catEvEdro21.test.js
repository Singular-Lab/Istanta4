/**
 * TASK-ca393f2c: il catalogo Evento (CAT EV) di Edro21 nel Plugin. Esce con la grafica di Spazio Conad per
 * ogni canale: getCanaleGrafica restituisce SC a chi sceglie mastro, libreria, griglie, regole CSS e colori,
 * mentre il canale vero resta quello della lavorazione. La libreria si sceglie con le etichette.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */
const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const EDRO21 = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceCustomPlugin.json"), "utf8"));

const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    return richiesta === "indesign" || richiesta === "./ficoProcess" ? {} : caricaOriginale.apply(this, arguments);
};
let middleware;
try {
    middleware = require("../../plugin/pluginMiddleware.js");
}
finally {
    Module._load = caricaOriginale;
}

/// Come la configurazione arriva al Plugin: Istanta la serializza con le chiavi in camelCase.
function daIstanta(valore) {
    if (Array.isArray(valore)) return valore.map(daIstanta);
    if (valore === null || typeof valore !== "object") return valore;
    return Object.fromEntries(Object.entries(valore).map(([k, v]) => [k[0].toLowerCase() + k.slice(1), daIstanta(v)]));
}

const ref = (etichette, contesto = []) => ({ recordInTracciato: { allEtichette: etichette, "Context.Promo": contesto } });

/// Una lavorazione finta: canale e area veri, etichette dei record, librerie aperte in InDesign.
function lavorazione({ canale = "SS", area = "TO", tipo = 1, records = [], titolo = "", aperte = [], config = EDRO21, pagina = [210, 297] }) {
    middleware.callCustom = false;
    middleware.customPluginDB = daIstanta(config);
    middleware._etichetteLavorazione = null;
    global.idKitLavorazione = 1;
    global.contenutoKitInLavorazione = { records };
    global.ficoProcess = {
        metaLavorazioneCorrente: { meta: { titolo } },
        getCanaleLavorazioneCorrente: () => canale === null ? 0 : { sigla: canale, nome: "canale vero" },
        getAreaLavorazioneCorrente: () => ({ sigla: area }),
        getTipoLavorazioneCorrente: () => tipo
    };
    global.Utility = { cercaChiaveContesto: () => null };
    global.app = {
        activeDocument: { documentPreferences: { pageWidth: pagina[0], pageHeight: pagina[1] } },
        libraries: { everyItem: () => ({ getElements: () => aperte.map(name => ({ name, isValid: true })) }) }
    };
    return middleware;
}

const CAT = [{ nome_field: "tema", user_value: "MZ" }];
const EV = [ref(["SF (GA)", "CAT EV"], CAT)];
const LOC = [ref(["CAT LOC"], CAT)];
const VOLANTINO = [ref(["SF (GA)"])];
const APERTE = ["Griglie_IS2_EDRO_CAT_EV$3", "Griglie_IS2_EDRO_CAT_LOC$1", "Griglie_IS2_EDRO_A_$1", "Griglie_IS2_EDRO_P_$1",
    "Griglie_IS2_EDRO_PL_$1", "Griglie_IS2_EDRO_SOS_$1", "Griglie_IS2_EDRO_P_SS36pag_$1", "Griglie_IS2_EDRO_PINTL_$1"];

test("il catalogo Evento prende la grafica di SC in ogni canale, e il canale vero non cambia", () => {
    ["SS", "CN", "CY", "SC"].forEach(canale => {
        const m = lavorazione({ canale, records: EV });
        assert.strictEqual(m.getCanaleGrafica().sigla, "SC", canale);
        assert.strictEqual(m.getCanaleGrafica().nome, "canale vero");
        assert.strictEqual(ficoProcess.getCanaleLavorazioneCorrente().sigla, canale);
    });
});

test("volantino, catalogo locale e PoP tengono la grafica del loro canale", () => {
    assert.strictEqual(lavorazione({ records: VOLANTINO }).getCanaleGrafica().sigla, "SS");
    assert.strictEqual(lavorazione({ records: LOC }).getCanaleGrafica().sigla, "SS");
    assert.strictEqual(lavorazione({ records: EV, tipo: 2 }).getCanaleGrafica().sigla, "SS");
    assert.strictEqual(lavorazione({ records: [] }).getCanaleGrafica().sigla, "SS");
    assert.strictEqual(lavorazione({ records: EV, canale: null }).getCanaleGrafica(), 0);
    assert.strictEqual(lavorazione({ records: EV, config: {} }).getCanaleGrafica().sigla, "SS");
});

test("una lista nuova si rilegge: le etichette non restano quelle di prima", () => {
    const m = lavorazione({ records: VOLANTINO });
    assert.strictEqual(m.getCanaleGrafica().sigla, "SS");
    global.contenutoKitInLavorazione = { records: EV };
    assert.strictEqual(m.getCanaleGrafica().sigla, "SC");
});

test("senza la lista in memoria le etichette si leggono dal file, una volta sola", () => {
    const m = lavorazione({ records: [] });
    let letture = 0;
    global.contenutoKitInLavorazione = null;
    global.Utility.percorsoListaKit = id => "listaKit" + id;
    global.readFile = () => { letture++; return { records: EV }; };
    assert.strictEqual(m.getCanaleGrafica().sigla, "SC");
    assert.strictEqual(m.getCanaleGrafica().sigla, "SC");
    assert.strictEqual(letture, 1);
});

test("la mastro del catalogo Evento e' meccaniche_A", () => {
    ["SS", "CN", "CY", "SC"].forEach(canale => {
        assert.strictEqual(lavorazione({ canale, records: EV }).getDeclinazioneMeccanica(EV[0].recordInTracciato), "_A", canale);
    });
    assert.strictEqual(lavorazione({ records: VOLANTINO }).getDeclinazioneMeccanica(VOLANTINO[0].recordInTracciato), "_P");
});

test("TASK-36599cf9: nel canale Benessity mastro meccaniche_BY e griglie BY; il catalogo Evento resta su meccaniche_A", () => {
    assert.strictEqual(lavorazione({ canale: "BY", records: VOLANTINO }).getDeclinazioneMeccanica(VOLANTINO[0].recordInTracciato), "_BY");
    assert.strictEqual(lavorazione({ canale: "BY", records: EV }).getDeclinazioneMeccanica(EV[0].recordInTracciato), "_A");
    const aperte = [...APERTE, "Griglie_IS2_EDRO_BY_$1"];
    assert.strictEqual(lavorazione({ canale: "BY", records: VOLANTINO, aperte }).getLibreria().name, "Griglie_IS2_EDRO_BY_$1");
    assert.strictEqual(lavorazione({ canale: "BY", records: EV, aperte }).getLibreria().name, "Griglie_IS2_EDRO_CAT_EV$3");
    assert.strictEqual(lavorazione({ canale: "SS", records: VOLANTINO, aperte }).getLibreria().name, "Griglie_IS2_EDRO_P_$1");
});

test("ogni catalogo ha la sua libreria, in tutti i canali e le aree, anche con SOS nel titolo", () => {
    ["SS", "CN", "CY", "SC"].forEach(canale => ["TO", "LA", "SA"].forEach(area => ["", "SOS"].forEach(titolo => {
        [[210, 297], [290, 310]].forEach(pagina => {
            const base = { canale, area, titolo, pagina, aperte: APERTE };
            assert.strictEqual(lavorazione({ ...base, records: EV }).getLibreria().name, "Griglie_IS2_EDRO_CAT_EV$3");
            assert.strictEqual(lavorazione({ ...base, records: LOC }).getLibreria().name, "Griglie_IS2_EDRO_CAT_LOC$1");
        });
    })));
});

test("le altre lavorazioni tengono la libreria di oggi", () => {
    const libreria = opzioni => lavorazione({ records: VOLANTINO, aperte: APERTE, ...opzioni }).getLibreria().name;
    assert.strictEqual(libreria({ canale: "SC" }), "Griglie_IS2_EDRO_A_$1");
    assert.strictEqual(libreria({ canale: "SS" }), "Griglie_IS2_EDRO_P_$1");
    assert.strictEqual(libreria({ canale: "SS", pagina: [290, 310] }), "Griglie_IS2_EDRO_P_SS36pag_$1");
    assert.strictEqual(libreria({ canale: "CN", area: "LA" }), "Griglie_IS2_EDRO_PL_$1");
    assert.strictEqual(libreria({ canale: "CN", area: "LA", titolo: "RIL" }), "Griglie_IS2_EDRO_PINTL_$1");
    assert.strictEqual(libreria({ canale: "SC", titolo: "SOS" }), "Griglie_IS2_EDRO_SOS_$1");
    assert.strictEqual(lavorazione({ records: EV, tipo: 2, aperte: APERTE }).getLibreria(), null);
});

test("un Plugin o un server che non conosce le etichette non tocca i volantini", () => {
    //Le regole senza il campo etichette: cio' che vede chi non e' aggiornato.
    const config = { ...EDRO21, regoleLibrerie: EDRO21.regoleLibrerie.map(({ etichette, ...regola }) => regola) };
    assert.strictEqual(lavorazione({ records: VOLANTINO, canale: "SC", aperte: APERTE, config }).getLibreria().name, "Griglie_IS2_EDRO_A_$1");
    assert.strictEqual(lavorazione({ records: VOLANTINO, canale: "SS", aperte: APERTE, config }).getLibreria().name, "Griglie_IS2_EDRO_P_$1");
});

/* ---- la lista scaricata prima dell'etichetta ---- */

test("una lista che non concorda con il server sull'etichetta della grafica si riconosce", () => {
    const piatto = etichette => ({ allEtichette: etichette });
    assert.strictEqual(lavorazione({ records: VOLANTINO }).etichettaNonAllineata(EV), "CAT EV");
    assert.strictEqual(lavorazione({ records: VOLANTINO }).etichettaNonAllineata([piatto(["cat ev"])]), "CAT EV");
    assert.strictEqual(lavorazione({ records: EV }).etichettaNonAllineata(VOLANTINO), "CAT EV");
});

test("liste allineate, PoP, altri clienti e record senza etichette passano", () => {
    assert.strictEqual(lavorazione({ records: EV }).etichettaNonAllineata(EV), null);
    assert.strictEqual(lavorazione({ records: VOLANTINO }).etichettaNonAllineata(VOLANTINO), null);
    assert.strictEqual(lavorazione({ records: LOC }).etichettaNonAllineata(LOC), null);
    assert.strictEqual(lavorazione({ records: VOLANTINO, tipo: 2 }).etichettaNonAllineata(EV), null);
    assert.strictEqual(lavorazione({ records: VOLANTINO, config: {} }).etichettaNonAllineata(EV), null);
    assert.strictEqual(lavorazione({ records: EV }).etichettaNonAllineata([{ recordInTracciato: {} }]), null);
    assert.strictEqual(lavorazione({ records: EV }).etichettaNonAllineata([]), null);
});

test("le etichette delle librerie contano solo dove si usano le griglie", () => {
    assert.strictEqual(lavorazione({ records: VOLANTINO }).etichettaNonAllineata(LOC), null);
    assert.strictEqual(lavorazione({ records: VOLANTINO }).etichettaNonAllineata(LOC, true), "CAT LOC");
    assert.strictEqual(lavorazione({ records: LOC }).etichettaNonAllineata(LOC, true), null);
    assert.strictEqual(lavorazione({ records: VOLANTINO }).etichettaNonAllineata(VOLANTINO, true), null);
});

/* ---- chi si ferma, eseguito con InDesign finto ---- */

const senzaCr = nome => leggiFileDelPlugin(nome).replace(/\r/g, "");
const SCHEDA = senzaCr("schedaRef.js");
const INDICE = senzaCr("indexNew.js");

/// Un membro di schedaRef (fino alla prima "    }," a inizio riga) o una funzione di indexNew.
function membro(intestazione) {
    const inizio = SCHEDA.indexOf("\n    " + intestazione);
    assert.notStrictEqual(inizio, -1, intestazione + " non trovata: il test va aggiornato");
    return SCHEDA.substring(inizio, SCHEDA.indexOf("\n    },\n", inizio)) + "\n    }";
}
function funzione(intestazione) {
    const inizio = INDICE.indexOf("\n" + intestazione);
    assert.notStrictEqual(inizio, -1, intestazione + " non trovata: il test va aggiornato");
    return INDICE.substring(inizio, INDICE.indexOf("\n}\n", inizio)) + "\n}";
}

/// La scheda con i metodi veri: registro tiene cio' che tocca box, server e interfaccia.
function schedaFinta(registro, rispostaServer = null) {
    const metodi = ["async rifaiBox(", "listaAllineataOAvviso(", "salvaCambioStrutturaleDo(", "Sgruppa(codiciGruppi", "raggruppa(codiciConIdEncoded",
        "raggruppaBox(", "async applicaAzioniSelezioneMultipla(",
        //Segnalazioni L2: gli aiuti per la schermata e il report dopo i box rifatti o tolti, qui senza l'una e l'altro.
        "pagineDeiBox(", "dnaDeiBoxPerIlReport(", "aggiornaSchermataDopoOperazione(", "async avvisaReportDeiBoxTolti("].map(membro).join(",\n");
    class Xhr {
        send(url) {
            registro.push("server " + url.split("/")[1]);
            this.risposta = rispostaServer != null ? this.onload(rispostaServer, true) : null;
        }
    }
    const box = { id: 7, isValid: true, parentPage: { name: "3" }, remove: () => registro.push("box tolto") };
    const scheda = new Function("pluginMiddleware", "VersionePrecedente", "misureDelBoxConLaBase", "docInLavorazione", "messaggioUtente",
        "impaginazioneSingoloIndd", "impaginaBox", "showLoading", "hideLoading", "indesignEvents", "XMLHttpRequestClient", "Utility", "DnaBox",
        "CssFramework", "app", "idKitLavorazione", "pathLavorazione", "$",
        "return {" + metodi + "};")(middleware, { mettiDaParte: () => registro.push("messo da parte") }, () => [0, 0, 1, 1], {},
        testo => registro.push(testo.slice(0, 12)), async () => { registro.push("impagina"); return { boxAggiunto: {} }; },
        async (m, p, b, itemRef) => { middleware.verificaListaAllineata([itemRef]); registro.push("impagina"); },
        () => registro.push("attesa"), () => registro.push("fine attesa"), { setBusy: v => registro.push("busy " + v), resetLastSelection: () => { } },
        Xhr, { getDnaOfBox: () => null }, { idLavRecDi: () => 0 }, { richiediDiScaricareFramework: () => { } },
        { activeDocument: { pageItems: { itemByID: () => box } } }, 1, "", () => ({ find: () => ({ each: () => { } }) }));
    Object.assign(scheda, { refSelected: { item: box, codiceGruppo: "1,2" }, multiSelection: [{ item: box, pagRef: box.parentPage }],
        inVistaControllata: () => false, idLavRecDelBoxAperto: () => 0, getCodiciConIdFromMultiSelection: () => [{ codice: "1", idRec: 1 }],
        //IST-640: l'avviso al Report Integrita' dei box rifatti, qui senza report.
        avvisaReportDeiBoxRifatti: async (boxes) => { registro.push("report " + boxes.length); return 0; } });
    return { scheda, box };
}

test("Reimpagina con la lista vecchia si ferma prima di mettere da parte il box", async () => {
    const registro = [];
    const { scheda, box } = schedaFinta(registro);
    lavorazione({ records: VOLANTINO });
    await assert.rejects(scheda.rifaiBox(EV, box), /IDX-216.*CAT EV/);
    assert.deepStrictEqual(registro, []);

    lavorazione({ records: EV });
    await scheda.rifaiBox(EV, box);
    assert.deepStrictEqual(registro, ["messo da parte", "impagina"]);
});

test("azioni sul box, Sgruppa e Raggruppa non chiamano il server con la lista vecchia", async () => {
    const prova = async (esegui, atteso) => {
        for (const lista of [VOLANTINO, EV]) {
            const registro = [];
            const { scheda } = schedaFinta(registro);
            lavorazione({ records: lista });
            scheda.schedeRefDati = EV;
            scheda.multiSchedeRef = [EV, EV];
            esegui(scheda);
            if (lista === EV) {
                assert.ok(registro.includes("server " + atteso), atteso + ": " + registro);
            }
            else {
                assert.ok(registro.includes("Code IDX-216"), atteso + ": " + registro);
                assert.ok(!registro.some(r => r.startsWith("server")), atteso + ": " + registro);
                assert.ok(!registro.includes("attesa"), atteso + ": l'attesa non resta aperta");
            }
        }
    };
    await prova(s => s.salvaCambioStrutturaleDo(""), "setCambioStrutturale");
    await prova(s => s.Sgruppa(["1", "2"]), "Sgruppa");
    await prova(s => s.raggruppa(), "Raggruppa");
});

test("l'azione sul box fermata spegne attesa e busy; in vista controllata cambia solo il dato e passa", () => {
    const registro = [];
    const { scheda } = schedaFinta(registro);
    lavorazione({ records: VOLANTINO });
    scheda.schedeRefDati = EV;
    scheda.salvaCambioStrutturaleDo("");
    assert.deepStrictEqual(registro, ["Code IDX-216", "fine attesa", "busy false"]);

    registro.length = 0;
    scheda.inVistaControllata = () => true;
    scheda.salvaCambioStrutturaleDo("");
    assert.deepStrictEqual(registro, ["server setCambioStrutturale"]);
});

test("nella selezione multipla il box con la lista vecchia non riesce e il server non si chiama", async () => {
    const registro = [];
    const { scheda, box } = schedaFinta(registro);
    lavorazione({ records: VOLANTINO });
    let esiti = null;
    Object.assign(scheda, { azioniSelezioneMultiplaAggiunte: () => [{ voce: { azioniPerBox: [{}] } }], opzioneSelezioneMultipla: () => "tutto",
        confrontoDaSaltare: () => false, boxSelezioneMultipla: [{ records: EV, dettaglio: { item: box } }], voceDellaSelezioneMultipla: () => ({ codice: "1" }),
        parametriAzioniDelBox: () => "", cambioStrutturaleSulBox: async () => { registro.push("server"); return {}; },
        riepilogoSelezioneMultipla: (titolo, e) => { esiti = e; return { testo: "", tipo: "" }; }, selezionaBoxDellaSelezioneMultipla: () => { } });
    const errori = console.error;
    console.error = () => { };
    try { await scheda.applicaAzioniSelezioneMultipla(); } finally { console.error = errori; }
    assert.strictEqual(esiti[0].ok, false);
    assert.match(esiti[0].motivo, /IDX-216/);
    assert.ok(!registro.includes("server"));
    assert.ok(registro.includes("busy false") && registro.includes("fine attesa"));
});

test("Raggruppa senza schede, dal Report Correggo: il box nuovo non esce e quelli di prima restano", async () => {
    const registro = [];
    const { scheda, box } = schedaFinta(registro, { esito: true, gruppo: { codiceBox: "BOX1", allEtichette: ["CAT EV"] } });
    lavorazione({ records: VOLANTINO });
    const esito = await scheda.raggruppaBox([{ codice: "1", idRec: 1 }], box.parentPage, [0, 0, 1, 1], [box]);
    assert.strictEqual(esito.esito, false);
    assert.match(String(esito.errore), /IDX-216/);
    assert.ok(!registro.includes("box tolto"));
});

test("impaginaBox e il singolo box si fermano prima di posare", async () => {
    const posati = [];
    const impagina = new Function("pluginMiddleware", "InddEvents", "app", "docInLavorazione", "contestoDelBox", "impaginaBoxNelContesto",
        "let contestoBoxInImpaginazione = null;" + funzione("async function impaginaBox(") + "\nreturn impaginaBox;")(middleware,
        { riportaDavanti: () => false }, {}, {}, () => null, async () => { posati.push("box"); return {}; });
    const messaggi = [];
    const singolo = new Function("pluginMiddleware", "datiPrimarioPerConfronto", "messaggioUtente", "ficoProcess",
        funzione("async function impaginazioneSingoloIndd(") + "\nreturn impaginazioneSingoloIndd;")(middleware,
        records => ({ primario: records[0], tracciatoPrimario: records[0].recordInTracciato }), t => messaggi.push(t),
        { getTipoLavorazioneCorrente: () => { posati.push("oltre il controllo"); throw new Error("fermo della prova"); } });

    lavorazione({ records: VOLANTINO });
    await assert.rejects(impagina("BOX1", {}, null, { allEtichette: ["CAT EV"] }), /IDX-216/);
    assert.strictEqual(await singolo(EV, "3"), undefined);
    assert.deepStrictEqual(posati, []);
    assert.match(messaggi[0], /IDX-216/);

    lavorazione({ records: EV });
    await impagina("BOX1", {}, null, { allEtichette: ["CAT EV"] });
    const errori = console.error;
    console.error = () => { };
    try { await singolo(EV, "3"); } finally { console.error = errori; }
    assert.deepStrictEqual(posati, ["box", "oltre il controllo"]);
});

/// annullaImpaginazioneNonPosata vera, con la rimozione finta che registra cio' che toglie.
const annulla = (tolte, riesce = true) => new Function("rimuoviRefImpaginata", "getIdRecFromItemRef",
    funzione("async function annullaImpaginazioneNonPosata(") + "\nreturn annullaImpaginazioneNonPosata;")(
    async lista => { tolte.push(...lista); return riesce; }, r => r.idRec);

test("l'impaginazione dei filtri si ferma, controlla anche le librerie e annulla cio' che Istanta ha registrato", async () => {
    const inizio = INDICE.indexOf("//TASK-ca393f2c: con la lista scaricata prima dell'etichetta");
    const blocco = INDICE.substring(inizio, INDICE.indexOf("//I20-1069: record della lista", inizio));
    assert.ok(inizio > 0 && inizio < INDICE.indexOf("Compilazione del risultato di conteggio"));
    const AsyncFunction = (async () => { }).constructor;
    const esegui = new AsyncFunction("pluginMiddleware", "objResult", "messaggioUtente", "cbkEnd", "impagina", "annullaImpaginazioneNonPosata",
        "let logContent = '';" + blocco + "\nreturn 'prosegue';");
    const piatto = (record, codice, idRec) => ({ ...record[0].recordInTracciato, "Scatto.CodiceGruppo": codice, idRec });
    const risultato = record => ({ result: [{ listaRef: [piatto(record, "1", 11)] }, { listaRef: [piatto(record, "2,3", 12)] }, {}] });
    const prova = async (record, impagina, riesce) => {
        const esito = { messaggi: [], tolte: [], fine: [] };
        esito.uscita = await esegui(middleware, risultato(record), t => esito.messaggi.push(t), e => esito.fine.push(e), impagina, annulla(esito.tolte, riesce));
        return esito;
    };
    lavorazione({ records: VOLANTINO });
    let e = await prova(EV, true);
    assert.strictEqual(e.uscita, undefined);
    assert.deepStrictEqual(e.tolte, [{ codice: "1", idRec: 11 }, { codice: "2,3", idRec: 12 }]);
    assert.match(e.messaggi.at(-1), /IDX-216.*CAT EV/);
    assert.deepStrictEqual(e.fine, ["error"]);
    //Il conteggio non registra niente su Istanta.
    e = await prova(EV, false);
    assert.strictEqual(e.uscita, undefined);
    assert.deepStrictEqual(e.tolte, []);
    //Annullamento non riuscito: lo si dice.
    assert.match((await prova(EV, true, false)).messaggi.at(-1), /IDX-216.*ancora impaginate/);
    assert.strictEqual((await prova(LOC, true)).uscita, undefined);
    e = await prova(VOLANTINO, true);
    assert.deepStrictEqual([e.uscita, e.tolte, e.messaggi], ["prosegue", [], []]);
});

test("la referenza singola fermata si toglie da Istanta, tranne se era gia' impaginata, e il motivo resta a video", async () => {
    const prova = async (lista, giaImpaginata) => {
        const esito = { messaggi: [], tolte: [], posati: 0, stato: [] };
        lavorazione({ records: lista });
        const records = [{ recordInTracciato: { ...EV[0].recordInTracciato, StatoSelezione: 1, "Scatto.CodiceGruppo": "5", idRec: 50 } }];
        class Xhr { send() { this.pronta = this.onload({ esito: true, records }, true); } }
        const singolo = new Function("pluginMiddleware", "showLoading", "hideLoading", "indesignEvents", "Utility", "XMLHttpRequestClient", "messaggioUtente",
            "assicuraLivelloInPagina", "docInLavorazione", "impaginazioneSingoloIndd", "annullaImpaginazioneNonPosata", "idKitLavorazione", "pagSelected", "DnaBox",
            funzione("async function impaginaSingolo(") + "\nreturn impaginaSingolo;")(middleware, () => { }, () => esito.stato.push("fine attesa"),
            { setBusy: v => esito.stato.push("busy " + v) }, { sleep: async () => { } }, Xhr, t => esito.messaggi.push(t), () => ({}), {},
            async () => { esito.posati++; return {}; }, annulla(esito.tolte), 1, 3, { idLavRecDi: () => 0, idValido: () => 0 });
        await singolo("5", 3, giaImpaginata, 50);
        return esito;
    };
    let e = await prova(VOLANTINO, false);
    assert.deepStrictEqual([e.posati, e.tolte], [0, [{ codice: "5", idRec: 50 }]]);
    assert.match(e.messaggi.at(-1), /IDX-216/);
    assert.deepStrictEqual(e.stato.slice(-2), ["fine attesa", "busy false"]);
    e = await prova(VOLANTINO, true);
    assert.deepStrictEqual([e.posati, e.tolte], [0, []]);
    assert.match(e.messaggi.at(-1), /IDX-216/);
    e = await prova(EV, false);
    assert.deepStrictEqual([e.posati, e.tolte], [1, []]);
});

test("il messaggio sta nel riquadro, che taglia a 200 caratteri", async () => {
    lavorazione({ records: VOLANTINO });
    let motivo = "";
    try { middleware.verificaListaAllineata(EV); } catch (e) { motivo = e.message; }
    assert.match(motivo, /^Code IDX-216 /);
    assert.ok((await annulla([], false)([{ "Scatto.CodiceGruppo": "1", idRec: 1 }], motivo)).length <= 200);
});

test("senza la libreria del catalogo aperta l'errore la nomina", () => {
    const senza = APERTE.filter(n => !n.includes("_CAT_"));
    assert.throws(() => lavorazione({ records: EV, aperte: senza }).getLibreria(), /PMW-005.*Griglie_IS2_EDRO_CAT_EV\)/);
});

/* ---- chi usa il canale della grafica ---- */

test("regole CSS, griglie e custom chiedono il canale della grafica, non quello della lavorazione", () => {
    const css = leggiFileDelPlugin("CssFramework.js");
    const chiamate = css.match(/= ficoProcess\.getCanaleLavorazioneCorrente\(\)/g);
    assert.strictEqual(chiamate, null);
    assert.ok((css.match(/= canaleDellaGrafica\(\)/g) || []).length >= 6);
    assert.ok(!/var canale = ficoProcess\.getCanaleLavorazioneCorrente\(\)/.test(leggiFileDelPlugin("indexNew.js")));
    assert.match(leggiFileDelPlugin("Agenzie/Edro21/custom.js"), /var canaleGrafica = pluginMiddleware\.getCanaleGrafica\(\);/);
});

/* ---- la base nel custom di Edro21 ---- */

/// Gli stili dati alla base da getRefCompiledInBox_Css, con il custom vero e un box di soli due elementi.
function stiliDellaBase(record, canale = "SS") {
    lavorazione({ canale, records: [{ recordInTracciato: record }] });
    const sorgente = leggiFileDelPlugin("Agenzie/Edro21/custom.js").replace(/\r/g, "");
    const stili = [];
    const modulo = { exports: {} };
    const richiedi = nome => nome === "indesign"
        ? { Justification: {}, CornerOptions: {}, StrokeAlignment: {} }
        : require(path.join(__dirname, "..", "..", "plugin", "Agenzie", "Edro21", nome));
    const custom = new Function("require", "module", "pluginMiddleware", "Utility", "docInLavorazione", "ficoProcess",
        sorgente + "\nreturn customAgenzia;")(richiedi, modulo, middleware,
        { applyObjectStyle: (doc, item, nome) => stili.push(nome) }, {}, global.ficoProcess);
    custom.canale = canale;
    custom.parseMeccanica_provvisorioCompiled = () => ({ azioni: [] });
    custom.getRefCompiledInBox_Css(record, { allPageItems: [{ label: "base" }] }, [0, 0, 10, 10]);
    return stili;
}

const refBdp = extra => ({ codiceBox: "BOX12", combinazioneAssegnata: "TP_MM_bdp", combinazioneGrafica: "TP_MM_bdp", "Foto.ExtraAuto": [],
    "Descrizioni.Descrizione1": "Parmigiano Reggiano", allEtichette: [], ...extra });

test("la base nascosta del catalogo Evento non prende gli stili dei marchi", () => {
    assert.deepStrictEqual(stiliDellaBase(refBdp({ allEtichette: ["CAT EV"], noRenderAgenzia: ["base"] })), []);
    //Nel volantino li prende, con la grafica del suo canale.
    assert.ok(stiliDellaBase(refBdp()).includes("base_P_BDP"));
    assert.ok(stiliDellaBase(refBdp(), "SC").includes("base_A_BDP"));
});
