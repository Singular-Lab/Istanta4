/*
 * I20-1121: il Report Integrita' affiancato.
 *
 * Con il pannello largo almeno 924 px il report non e' piu' una finestra che copre il Plugin: e' una
 * colonna a destra (vistaAffiancata.js) e a sinistra si lavora, con gli eventi accesi. "Trova" porta
 * sul box senza vista controllata: la scheda si apre a sinistra come per qualunque box e il report
 * resta aperto. La riga si ricontrolla quando l'operatore lascia il box (due vigilanze), preme Trova
 * su un'altra riga, preme "Ricontrolla box" o il pannello si stringe sotto la soglia. Una colonna
 * alla volta, e il report ha la precedenza sulle segnalazioni.
 *
 * Il report si carica sotto Node con InDesign finto (come in reportIntegrita.test.js) e le globali
 * di indexNew finte; quello che costruisce l'interfaccia si controlla sul sorgente.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("module");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const avvio = require("../../plugin/reportIntegrita/avvio.js");
const VistaAffiancata = require("../../plugin/vistaAffiancata");

//L'app di InDesign finta: il report la prende al caricamento, la selezione la cambiano i test.
const appFinta = { selection: [], activeWindow: {} };

function caricaReport() {
    const originale = Module._load;
    Module._load = function (richiesta) {
        if (richiesta === "indesign") {
            return { app: appFinta };
        }
        return originale.apply(this, arguments);
    };
    try {
        return require("../../plugin/reportIntegrita/reportIntegrita.js");
    }
    finally {
        Module._load = originale;
    }
}

const ReportIntegrita = caricaReport();

function sorgente(file) {
    return leggiFileDelPlugin(file).replace(/\r/g, "");
}

function corpoMembro(testo, intestazione) {
    const inizio = testo.indexOf(intestazione);
    assert.notStrictEqual(inizio, -1, intestazione + " non trovata");
    return testo.substring(inizio, testo.indexOf("\n    },\n", inizio));
}

/// Sostituisce per la durata di fn i membri indicati (sul report o sulle globali) e li rimette.
async function conSostituti(oggetto, sostituti, fn) {
    const prima = {};
    Object.keys(sostituti).forEach(k => { prima[k] = { c: Object.prototype.hasOwnProperty.call(oggetto, k), v: oggetto[k] }; oggetto[k] = sostituti[k]; });
    try {
        return await fn();
    }
    finally {
        Object.keys(prima).forEach(k => { if (prima[k].c) { oggetto[k] = prima[k].v; } else { delete oggetto[k]; } });
    }
}

/// Lo stato del report da aperto, nella forma data; il resto torna com'era a fine test.
function statoReport(forma) {
    return {
        _reportIntegritaAperto: true,
        _documentoDelReport: "doc.indd",
        _formaReport: forma,
        _boxSeguito: null,
        _schedaDalReport: null,
        _azioneReportInCorso: false,
        _adattaDopoAzione: false,
        _tracciaScheda: () => {}
    };
}

/// Le globali di indexNew che il report usa, finte.
function globaliFinte(registro) {
    return {
        indesignEvents: { setBusy: (b) => registro.push("busy:" + b), vistaControllataAperta: () => false },
        schedaRef: { isBusy: false, serveRiaggancioDalReport: (box) => box == null || box.isValid !== true },
        Modali: { chiudiModal: () => registro.push("chiudiModal") },
        SchermataSegnalazioni: { allineaSegnalino: () => {}, chiudiColonna: () => registro.push("chiudiColonnaSegnalazioni"), centraSullaSelezione: () => true },
        document: { getElementById: () => null },
        showLoading: () => {},
        hideLoading: () => {},
        messaggioUtente: () => {}
    };
}

/* ---- le regole pure ---- */

test("la riga del box seguito si ricontrolla dopo due vigilanze di fila fuori dal box", () => {
    const prima = avvio.contoAbbandono(0, false, false);
    assert.deepStrictEqual(prima, { conto: 1, ricontrolla: false });
    assert.deepStrictEqual(avvio.contoAbbandono(prima.conto, false, false), { conto: 2, ricontrolla: true });
    //Tornare sul box rimette il conto a zero.
    assert.deepStrictEqual(avvio.contoAbbandono(1, true, false), { conto: 0, ricontrolla: false });
    assert.deepStrictEqual(avvio.contoAbbandono(undefined, false, false), { conto: 1, ricontrolla: false });
    //Mentre si lavora non si conta: Reimpagina rifa' il box e per un momento non e' selezionato.
    assert.deepStrictEqual(avvio.contoAbbandono(1, false, true), { conto: 0, ricontrolla: false });
});

test("sul box vuol dire selezionare il box o qualcosa che ci sta dentro", () => {
    const gruppo = { id: 42, parent: { id: 1, parent: null } };
    const cornice = { id: 7, parent: gruppo };
    const testo = { parentTextFrames: [cornice] };

    assert.strictEqual(avvio.selezioneSulBox([gruppo], 42), true);
    assert.strictEqual(avvio.selezioneSulBox([cornice], 42), true);
    //Il cursore nel testo di una cornice del box: si risale dalla cornice.
    assert.strictEqual(avvio.selezioneSulBox([testo], 42), true);
    //Anche in una selezione di piu' oggetti.
    assert.strictEqual(avvio.selezioneSulBox([{ id: 99, parent: null }, cornice], 42), true);

    //Altrove, niente selezionato, o il box non c'e' piu'.
    assert.strictEqual(avvio.selezioneSulBox([{ id: 8, parent: { id: 9, parent: null } }], 42), false);
    assert.strictEqual(avvio.selezioneSulBox([], 42), false);
    assert.strictEqual(avvio.selezioneSulBox(null, 42), false);
    assert.strictEqual(avvio.selezioneSulBox([gruppo], null), false);

    //Un oggetto che non risponde non rompe la vigilanza: semplicemente non e' il box.
    const rotto = {};
    Object.defineProperty(rotto, "id", { get: () => { throw new Error("oggetto non valido"); } });
    Object.defineProperty(rotto, "parent", { get: () => { throw new Error("oggetto non valido"); } });
    assert.strictEqual(avvio.selezioneSulBox([rotto], 42), false);
    //La risalita ha un limite: un genitore circolare non la fa girare per sempre.
    const circolare = { id: 5 };
    circolare.parent = circolare;
    assert.strictEqual(avvio.selezioneSulBox([circolare], 42), false);
});

/* ---- gli eventi accanto al report ---- */

test("affiancato, un'azione del report ferma gli eventi finche' lavora, anche se fallisce", async () => {
    const registro = [];
    await conSostituti(global, globaliFinte(registro), () => conSostituti(ReportIntegrita, statoReport("colonna"), async () => {
        const esito = await ReportIntegrita._conEventiFermi(async () => {
            assert.deepStrictEqual(registro, ["busy:true"]);
            return 5;
        });
        assert.strictEqual(esito, 5);
        assert.deepStrictEqual(registro, ["busy:true", "busy:false"]);

        registro.length = 0;
        await assert.rejects(ReportIntegrita._conEventiFermi(async () => { throw new Error("rotta"); }));
        assert.deepStrictEqual(registro, ["busy:true", "busy:false"]);
    }));
});

test("nel popup le azioni non toccano gli eventi: li ferma gia' il report aperto", async () => {
    const registro = [];
    await conSostituti(global, globaliFinte(registro), () => conSostituti(ReportIntegrita, statoReport("popup"), async () => {
        await ReportIntegrita._conEventiFermi(async () => {});
        assert.deepStrictEqual(registro, []);
    }));
});

/* ---- Trova e il box seguito ---- */

test("affiancato, Trova segue il box invece di aprire la vista controllata", async () => {
    const registro = [];
    const seguiti = [];
    await conSostituti(global, globaliFinte(registro), () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _seguiBoxDalReport: async (id, payload) => seguiti.push([id, payload]),
        _findElemento: () => { throw new Error("la vista controllata non deve partire"); }
    }, async () => {
        const payload = { record: { codiceGruppo: "1" } };
        await ReportIntegrita._apriSchedaDalReport("p1", payload);
        assert.deepStrictEqual(seguiti, [["p1", payload]]);
        //Il report resta aperto.
        assert.deepStrictEqual(registro, []);
        assert.strictEqual(ReportIntegrita._schedaDalReport, null);
    }));
});

test("Trova porta sul box e lo segue; il box seguito prima si ricontrolla per primo", async () => {
    const registro = [];
    const ricontrolli = [];
    const intervalli = [];
    const box = { id: 42, isValid: true };
    const record = { codiceGruppo: "100" };
    await conSostituti(global, {
        ...globaliFinte(registro),
        Utility: { getDnaOfBox: () => ({ codice: "100", codice_gruppo: "100", idRec: 7 }) },
        setInterval: (fn, ms) => { intervalli.push(ms); return "timer"; },
        clearInterval: () => {}
    }, () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _boxSeguito: { record: { codiceGruppo: "50" }, box: { id: 9, isValid: true }, timer: null, vigilanzeFuori: 0 },
        _ricontrollaBoxSeguito: async (motivo) => { ricontrolli.push(motivo); ReportIntegrita._boxSeguito = null; },
        _categoriaDelRecord: () => "recordCambiati",
        _findElemento: () => { registro.push("trova"); return box; },
        _descriviBox: () => null,
        _descriviRecord: () => null,
        _mostraRicontrollaBox: (v) => registro.push("ricontrollaBox:" + v)
    }, async () => {
        await ReportIntegrita._seguiBoxDalReport("p2", { record });

        assert.deepStrictEqual(ricontrolli, ["altro trova"]);
        assert.deepStrictEqual(registro, ["trova", "ricontrollaBox:true"]);
        const stato = ReportIntegrita._boxSeguito;
        assert.strictEqual(stato.box, box);
        assert.strictEqual(stato.record, record);
        assert.strictEqual(stato.codiceGruppo, "100");
        assert.strictEqual(stato.idRec, 7);
        assert.strictEqual(stato.vigilanzeFuori, 0);
        assert.deepStrictEqual(intervalli, [ReportIntegrita.INTERVALLO_VIGILANZA_SCHEDA]);
    }));
});

test("Trova su una riga che il ricontrollo ha tolto dal report non porta da nessuna parte", async () => {
    const registro = [];
    let categoria = "recordCambiati";
    await conSostituti(global, globaliFinte(registro), () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _boxSeguito: { record: {}, box: null, timer: null },
        _ricontrollaBoxSeguito: async () => { ReportIntegrita._boxSeguito = null; categoria = null; },
        _categoriaDelRecord: () => categoria,
        _findElemento: () => { registro.push("trova"); return null; }
    }, async () => {
        await ReportIntegrita._seguiBoxDalReport("p3", { record: {} });
        assert.deepStrictEqual(registro, []);
    }));
});

test("la vigilanza ricontrolla la riga quando l'operatore lascia il box, non prima", async () => {
    const registro = [];
    const ricontrolli = [];
    const box = { id: 42, isValid: true };
    await conSostituti(global, globaliFinte(registro), () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _boxSeguito: { record: {}, box, timer: null, vigilanzeFuori: 0 },
        _ricontrollaBoxSeguito: (motivo) => ricontrolli.push(motivo),
        _descriviBox: () => null
    }, async () => {
        //Dentro il box (il testo di una sua cornice): niente.
        appFinta.selection = [{ parentTextFrames: [{ id: 7, parent: box }] }];
        ReportIntegrita._vigilaBoxSeguito();
        ReportIntegrita._vigilaBoxSeguito();
        assert.deepStrictEqual(ricontrolli, []);

        //Fuori: la prima vigilanza conta, la seconda ricontrolla.
        appFinta.selection = [];
        ReportIntegrita._vigilaBoxSeguito();
        assert.deepStrictEqual(ricontrolli, []);
        ReportIntegrita._vigilaBoxSeguito();
        assert.deepStrictEqual(ricontrolli, ["box lasciato"]);
    }));
    appFinta.selection = [];
});

test("mentre il report o la scheda lavorano la vigilanza non conta", async () => {
    const registro = [];
    const ricontrolli = [];
    const globali = globaliFinte(registro);
    await conSostituti(global, globali, () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _boxSeguito: { record: {}, box: { id: 42, isValid: true }, timer: null, vigilanzeFuori: 1 },
        _ricontrollaBoxSeguito: (motivo) => ricontrolli.push(motivo)
    }, async () => {
        appFinta.selection = [];
        ReportIntegrita._azioneReportInCorso = true;
        ReportIntegrita._vigilaBoxSeguito();
        ReportIntegrita._vigilaBoxSeguito();
        ReportIntegrita._azioneReportInCorso = false;
        globali.schedaRef.isBusy = true;
        ReportIntegrita._vigilaBoxSeguito();
        assert.deepStrictEqual(ricontrolli, []);
        assert.strictEqual(ReportIntegrita._boxSeguito.vigilanzeFuori, 0);
    }));
});

test("il box rifatto da Reimpagina si ritrova per codice gruppo; se non c'e' piu' l'operatore non ci puo' essere", async () => {
    const registro = [];
    const nuovo = { id: 77, isValid: true };
    let trovato = nuovo;
    await conSostituti(global, globaliFinte(registro), () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _resolveBoxByCodiceGruppo: () => trovato
    }, async () => {
        const stato = { record: {}, box: { id: 42, isValid: false } };
        assert.strictEqual(ReportIntegrita._idDelBoxSeguito(stato), 77);
        assert.strictEqual(stato.box, nuovo);

        trovato = null;
        assert.strictEqual(ReportIntegrita._idDelBoxSeguito({ record: {}, box: { isValid: false } }), null);
    }));
});

test("il ricontrollo del box seguito applica il piano al report aperto, senza riaprirlo", async () => {
    const registro = [];
    const piano = { record: {} };
    let restituito = piano;
    await conSostituti(global, {
        ...globaliFinte(registro),
        clearInterval: (t) => registro.push("clear:" + t)
    }, () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _boxSeguito: { record: {}, box: { id: 42 }, timer: "t1", vigilanzeFuori: 2 },
        _ricontrollaReferenzaDopoScheda: async (stato) => { registro.push("ricontrolla"); return restituito; },
        _applicaPianoRicontrollo: async (p) => registro.push(p === piano ? "applica" : "applica?"),
        _riapriReportDopoScheda: () => registro.push("riapri"),
        _mostraRicontrollaBox: (v) => registro.push("ricontrollaBox:" + v),
        _descriviBox: () => null,
        _descriviRecord: () => null
    }, async () => {
        await ReportIntegrita._ricontrollaBoxSeguito("pulsante");
        assert.deepStrictEqual(registro, ["clear:t1", "ricontrollaBox:false", "ricontrolla", "applica"]);
        assert.strictEqual(ReportIntegrita._boxSeguito, null);
        assert.strictEqual(ReportIntegrita._azioneReportInCorso, false);

        //Senza piano (whitelist, scheda non riletta) il report resta com'era.
        registro.length = 0;
        restituito = null;
        ReportIntegrita._boxSeguito = { record: {}, box: { id: 42 }, timer: null };
        await ReportIntegrita._ricontrollaBoxSeguito("pulsante");
        assert.deepStrictEqual(registro, ["ricontrollaBox:false", "ricontrolla"]);

        //Senza box seguito non c'e' niente da ricontrollare.
        registro.length = 0;
        await ReportIntegrita._ricontrollaBoxSeguito("pulsante");
        assert.deepStrictEqual(registro, ["ricontrollaBox:false"]);
    }));
});

/* ---- chiusura e larghezza del pannello ---- */

test("affiancato, la X toglie la colonna, non la finestra, e non tocca gli eventi; il box seguito non si ricontrolla", async () => {
    const registro = [];
    const aperte = new Set(["#colonnaReportIntegrita"]);
    await conSostituti(global, {
        ...globaliFinte(registro),
        $: (sel) => ({ length: aperte.has(sel) ? 1 : 0, remove: () => aperte.delete(sel) }),
        clearInterval: () => registro.push("clear")
    }, () => conSostituti(VistaAffiancata, {
        _colonne: ["colonnaReportIntegrita"],
        _confina: (c) => registro.push("confina:" + c)
    }, () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _boxSeguito: { record: {}, box: {}, timer: "t" },
        _ricontrollaBoxSeguito: () => registro.push("ricontrollo")
    }, async () => {
        assert.strictEqual(ReportIntegrita.chiudiReportIntegrita(), true);
        assert.strictEqual(aperte.size, 0);
        assert.deepStrictEqual(registro, ["clear", "confina:false"]);
        assert.strictEqual(ReportIntegrita._boxSeguito, null);
        assert.strictEqual(ReportIntegrita._formaReport, null);
        assert.strictEqual(ReportIntegrita.reportIntegritaAperto(), false);
    })));
});

test("nel popup la chiusura resta quella di prima: finestra chiusa ed eventi liberati", async () => {
    const registro = [];
    await conSostituti(global, {
        ...globaliFinte(registro),
        $: () => ({ length: 0, remove: () => {} })
    }, () => conSostituti(ReportIntegrita, statoReport("popup"), async () => {
        assert.strictEqual(ReportIntegrita.chiudiReportIntegrita(), true);
        assert.deepStrictEqual(registro, ["chiudiModal", "busy:false"]);
    }));
});

test("stringendo il pannello sotto la soglia la riga seguita si ricontrolla, poi il report torna popup", async () => {
    const registro = [];
    let larghezza = 600;
    await conSostituti(global, globaliFinte(registro), () => conSostituti(VistaAffiancata, {
        larghezzaPannello: () => larghezza
    }, () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _boxSeguito: { record: {}, box: {}, timer: null },
        _ricontrollaBoxSeguito: async (motivo) => { registro.push("ricontrollo:" + motivo); ReportIntegrita._boxSeguito = null; },
        _saveCurrentReportAndWhitelist: () => registro.push("salva"),
        _refreshConfrontoReportUi: () => registro.push("ridisegna")
    }, async () => {
        await ReportIntegrita.adattaVista();
        assert.deepStrictEqual(registro, ["ricontrollo:pannello stretto", "salva", "ridisegna"]);

        //Con la forma gia' giusta non si ridisegna niente.
        registro.length = 0;
        larghezza = 1200;
        await ReportIntegrita.adattaVista();
        assert.deepStrictEqual(registro, []);
    })));
});

test("allargando il pannello il popup diventa colonna; mentre un'azione lavora si aspetta che finisca", async () => {
    const registro = [];
    await conSostituti(global, globaliFinte(registro), () => conSostituti(VistaAffiancata, {
        larghezzaPannello: () => 1200
    }, () => conSostituti(ReportIntegrita, {
        ...statoReport("popup"),
        _saveCurrentReportAndWhitelist: () => registro.push("salva"),
        _refreshConfrontoReportUi: () => registro.push("ridisegna")
    }, async () => {
        ReportIntegrita._azioneReportInCorso = true;
        await ReportIntegrita.adattaVista();
        assert.deepStrictEqual(registro, []);
        assert.strictEqual(ReportIntegrita._adattaDopoAzione, true);

        ReportIntegrita._azioneReportInCorso = false;
        await ReportIntegrita.adattaVista();
        assert.deepStrictEqual(registro, ["salva", "ridisegna"]);
    })));
});

test("con la scheda in vista controllata, o a report chiuso, la larghezza non cambia niente", async () => {
    const registro = [];
    await conSostituti(global, globaliFinte(registro), () => conSostituti(VistaAffiancata, {
        larghezzaPannello: () => 1200
    }, () => conSostituti(ReportIntegrita, {
        ...statoReport("popup"),
        _schedaDalReport: { box: {} },
        _refreshConfrontoReportUi: () => registro.push("ridisegna")
    }, async () => {
        await ReportIntegrita.adattaVista();
        ReportIntegrita._schedaDalReport = null;
        ReportIntegrita._reportIntegritaAperto = false;
        await ReportIntegrita.adattaVista();
        assert.deepStrictEqual(registro, []);
    })));
});

/* ---- sul sorgente: l'interfaccia ---- */

const report = sorgente("reportIntegrita/reportIntegrita.js");
const pannelli = sorgente("reportIntegrita/pannelli.js");

test("il report sceglie la forma dalla larghezza del pannello, e nella colonna usa id suoi", () => {
    const compila = corpoMembro(report, "    compilaReportConfronto(report, options = {}) {");
    assert.match(compila, /const affiancato = VistaAffiancata\.forma\(VistaAffiancata\.larghezzaPannello\(\)\) === "colonna";/);
    assert.match(compila, /if \(affiancato\) \{\s*this\._apriColonnaReport\(\);\s*\}/);
    //Il popup di sempre, che ferma gli eventi.
    assert.match(compila, /indesignEvents\.setBusy\(true\);\s*\}\s*Modali\.apriModal\("dialogConfrontoReport"/);
    //Le copie della testata del popup restano nel documento: nella colonna gli id sono altri.
    assert.match(compila, /document\.getElementById\(affiancato \? this\.ID_AZIONI_COLONNA : "pulsantiTestataConfronto"\)/);
    assert.match(compila, /affiancato \? "scaricaReportConfrontoCsvColonna" : "scaricaReportConfrontoCsv"/);
    assert.match(compila, /affiancato \? "cartellaReportConfrontoCsvColonna" : "cartellaReportConfrontoCsv"/);
    assert.match(compila, /document\.getElementById\(affiancato \? this\.ID_CORPO_COLONNA : "bodyConfrontoReport"\)/);
    //Il suggerimento della cartella si aggiorna su tutti e due i pulsanti.
    const titolo = corpoMembro(pannelli, "    _aggiornaTitoloCartellaCsv() {");
    assert.match(titolo, /\["cartellaReportConfrontoCsv", "cartellaReportConfrontoCsvColonna"\]/);
});

test("la colonna del report: una alla volta, eventi accesi, X con la domanda di sempre", () => {
    const apri = corpoMembro(report, "    _apriColonnaReport() {");
    //Le segnalazioni affiancate lasciano il posto al report.
    assert.match(apri, /SchermataSegnalazioni\.chiudiColonna\(true\)/);
    //Dal popup: finestra chiusa ed eventi liberati.
    assert.match(apri, /if \(this\._formaReport === "popup"\) \{[\s\S]*?Modali\.chiudiModal\(\);[\s\S]*?indesignEvents\.setBusy\(false\);/);
    assert.match(apri, /VistaAffiancata\.creaColonna\(\{[\s\S]*?id: this\.ID_COLONNA,[\s\S]*?scorre: false,/);
    assert.match(apri, /this\._ricontrollaBoxSeguito\("pulsante"\)/);
    //La X chiede come quella del popup (index.html).
    const domanda = "Sicuro di voler interrompere il processo di controllo integrità?";
    assert.ok(apri.includes("Modali.confirm('" + domanda + "')"));
    assert.ok(sorgente("index.html").includes("Modali.confirm('" + domanda + "')"));
});

test("le azioni del report e i pulsanti che lavorano sul documento fermano gli eventi", () => {
    const azione = corpoMembro(report, "    async _onConfrontoAction(ev, action) {");
    assert.match(azione, /await this\._conEventiFermi\(\(\) => this\._eseguiAzioneConfronto\(action, payloadId, payload\)\)/);
    assert.match(pannelli, /this\._conEventiFermi\(\(\) => this\._eliminaTuttiUsciti\(records\)\)/);
    assert.match(pannelli, /await this\._conEventiFermi\(\(\) => this\._impaginaTuttiNuoviInCoda\(\)\)/);
    assert.match(pannelli, /await this\._conEventiFermi\(\(\) => this\._impaginaNuovoSingolo\(rowData, input\)\)/);
    //I20-1123: i controlli del report non si spengono piu' a mano: i campi di testo stanno a riposo.
    assert.doesNotMatch(pannelli, /hideble/);
});

test("un report nuovo prende il posto di quello affiancato, e affiancato non tiene il busy", () => {
    const avvia = corpoMembro(report, "    async avviaReportIntegrita(idKit = null) {");
    assert.match(avvia, /if \(ReportIntegrita\.reportAffiancato\(\)\) \{\s*ReportIntegrita\.chiudiReportIntegrita\(\);\s*\}\s*try \{/);
    assert.match(avvia, /if \(!ReportIntegrita\.reportIntegritaAperto\(\) \|\| ReportIntegrita\.reportAffiancato\(\)\) \{\s*indesignEvents\.setBusy\(false\);/);
});

test("il ricontrollo rilegge la scheda anche se il pannello l'ha gia' invalidata", () => {
    //Lasciato il box, EVENT_NO_REF_SELECTED invalida la scheda: senza questo la rilettura falliva.
    const rilettura = corpoMembro(report, "    _leggiSchedaRefAggiornata(codiceGruppo, idRec, idLavRec = 0) {");
    assert.match(rilettura, /\}, idRec, true, idLavRec\);/);
    const scheda = sorgente("schedaRef.js");
    assert.match(scheda, /getSchedaRef\(codiceGruppo, callback, idRec = 0, ignoraInvalidazione = false, idLavRec = 0\) \{/);
    assert.match(scheda, /if \(me\.isInvalidated && !ignoraInvalidazione\) \{\s*console\.warn\("La scheda ref non è più valida"\);/);
});

test("all'allargarsi del pannello si adatta prima il report, poi le segnalazioni", () => {
    const indexNew = sorgente("indexNew.js");
    assert.match(indexNew, /lastPannelloDimension = VistaAffiancata\.larghezzaPannello\(\);\s*\/\/I20-1121[^\n]*\n\s*ReportIntegrita\.adattaVista\(\);\s*SchermataSegnalazioni\.adattaVista\(\);/);
});

/* ---- I20-1234: il report si ritrova tornando sul suo documento ---- */

/// Il report aperto sul documento A del kit 3232, con le globali di indexNew finte; registra cosa si
/// chiude e cosa si riapre.
async function conReportSulDocumento(prova, kitAlRitorno = 3232, letturaRecente = null) {
    const registro = [];
    const reportSalvato = { report: { recordCambiati: [] }, uiPrefs: {}, filePath: "report_3232.json" };
    const globali = {
        indesignEvents: { lastActiveDocument: "/Volantini/A.indd" },
        idKitLavorazione: 3232,
        SchermataSegnalazioni: {
            letturaRecente: () => letturaRecente,
            letturaControllata: () => { registro.push("letturaSegnalazioni"); return ["lette"]; }
        }
    };
    const sostituti = Object.assign(statoReport("colonna"), {
        _documentoDelReport: "/Volantini/A.indd",
        _confrontoReportState: { activeList: "eliminati", activeTab: 2 },
        _lasciatoAlDocumento: null,
        chiudiReportIntegrita: function (motivo = null) {
            registro.push({ chiudi: motivo });
            this._reportIntegritaAperto = false;
            this._documentoDelReport = "";
            return true;
        },
        leggiReportIntegritaLocale: (kit) => { registro.push({ leggi: kit }); return reportSalvato; },
        assegnaSegnalazioniAlReport: (report, lette) => registro.push({ segnalazioni: lette }),
        compilaReportConfronto: (report, opzioni) => registro.push({ riapri: report === reportSalvato.report, opzioni: opzioni })
    });
    return conSostituti(globalThis, globali, () => conSostituti(ReportIntegrita, sostituti, () => prova({
        registro,
        reportSalvato,
        vaiSu: (documento) => { globalThis.indesignEvents.lastActiveDocument = documento; },
        cambiaKit: () => { globalThis.idKitLavorazione = kitAlRitorno; }
    })));
}

test("I20-1234: il report chiuso dal cambio di documento si riapre tornandoci, senza domande e senza confronto", () => conReportSulDocumento(async (d) => {
    d.vaiSu("/Volantini/B.indd");
    assert.strictEqual(ReportIntegrita.chiudiSeNonValePiu("/Volantini/B.indd"), true);
    assert.deepStrictEqual(d.registro, [{ chiudi: "lo ritrovi tornando sul suo documento" }]);
    //Sull'altro documento il report non torna.
    assert.strictEqual(ReportIntegrita.riprendiDelDocumento(), false);

    d.vaiSu("/Volantini/A.indd");
    assert.strictEqual(ReportIntegrita.riprendiDelDocumento(), true);
    assert.deepStrictEqual(d.registro.slice(1), [
        { leggi: 3232 },
        "letturaSegnalazioni",
        { segnalazioni: ["lette"] },
        { riapri: true, opzioni: { wrapper: d.reportSalvato, skipSave: true, activeList: "eliminati", activeTab: 2 } }
    ]);
    //Una volta sola.
    ReportIntegrita._reportIntegritaAperto = false;
    assert.strictEqual(ReportIntegrita.riprendiDelDocumento(), false);
}));

test("I20-1234: il report chiuso dall'operatore non torna", () => conReportSulDocumento(async (d) => {
    ReportIntegrita.chiudiReportIntegrita();
    d.vaiSu("/Volantini/B.indd");
    assert.strictEqual(ReportIntegrita.chiudiSeNonValePiu("/Volantini/B.indd"), false);
    d.vaiSu("/Volantini/A.indd");

    assert.strictEqual(ReportIntegrita.riprendiDelDocumento(), false);
    assert.deepStrictEqual(d.registro, [{ chiudi: null }]);
}));

test("I20-1234: tornando sul documento con un altro kit il report non si riapre", () => conReportSulDocumento(async (d) => {
    d.vaiSu("/Volantini/B.indd");
    ReportIntegrita.chiudiSeNonValePiu("/Volantini/B.indd");
    d.vaiSu("/Volantini/A.indd");
    d.cambiaKit();

    assert.strictEqual(ReportIntegrita.riprendiDelDocumento(), false);
    assert.strictEqual(d.registro.filter(r => r.riapri != null).length, 0);
}, 4040));

test("I20-1234: il report ripreso usa la lettura dei bollini dell'avvio invece di rileggere il documento", () => conReportSulDocumento(async (d) => {
    d.vaiSu("/Volantini/B.indd");
    ReportIntegrita.chiudiSeNonValePiu("/Volantini/B.indd");
    d.vaiSu("/Volantini/A.indd");

    assert.strictEqual(ReportIntegrita.riprendiDelDocumento(), true);

    assert.strictEqual(d.registro.indexOf("letturaSegnalazioni"), -1);
    assert.deepStrictEqual(d.registro.find(r => r.segnalazioni != null), { segnalazioni: ["dall'avvio"] });
}, 3232, ["dall'avvio"]));

/* ---- IST-647: Trova dopo una risoluzione, riga che segue il segnalino della scheda ---- */

test("IST-647: Risolvi, Whitelist, Elimina e Fix sulla riga del box seguito smettono di seguirlo", async () => {
    const registro = [];
    const rigaSeguita = { codiceGruppo: "50" };
    const altraRiga = { codiceGruppo: "60" };
    await conSostituti(global, {
        ...globaliFinte(registro),
        clearInterval: (t) => registro.push("clear:" + t)
    }, () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _boxSeguito: { record: rigaSeguita, box: { id: 9 }, timer: "t1" },
        _sameReportRecord: (a, b) => a === b,
        _descriviRecord: () => null,
        _mostraRicontrollaBox: (v) => registro.push("ricontrollaBox:" + v)
    }, async () => {
        //Un'altra riga non tocca il box seguito.
        assert.strictEqual(ReportIntegrita._lasciaBoxSeguitoDellaRiga(altraRiga, "risolvi"), false);
        assert.notStrictEqual(ReportIntegrita._boxSeguito, null);

        //La sua, anche nella copia filtrata della whitelist, si'.
        assert.strictEqual(ReportIntegrita._lasciaBoxSeguitoDellaRiga({ _fullReportRecord: rigaSeguita }, "whitelist"), true);
        assert.strictEqual(ReportIntegrita._boxSeguito, null);
        assert.deepStrictEqual(registro, ["clear:t1", "ricontrollaBox:false"]);
    }));

    //Le quattro azioni lo chiedono prima di togliere o rifare la riga.
    ["async _resolveSegnalazione(", "async _mandaInWhitelist(", "async _deleteElemento(", "async _fixElemento("].forEach(intestazione => {
        assert.ok(corpoMembro(report, intestazione).includes("this._lasciaBoxSeguitoDellaRiga("), intestazione);
    });
});

test("IST-647: il box trovato per id ma con il dna di un'altra riga si scarta e si cerca per codice gruppo", async () => {
    const registro = [];
    const boxAltraRiga = { id: 11, isValid: true, dna: { codice_gruppo: "2000001", idRec: 3 } };
    const boxDellaRiga = { id: 22, isValid: true, dna: { codice_gruppo: "1078545", idRec: 12 } };
    let perId = boxAltraRiga;
    await conSostituti(global, {
        ...globaliFinte(registro),
        Utility: { getDnaOfBox: (box) => box.dna }
    }, () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _resolveBoxByInddId: () => perId,
        _resolveBoxByCodiceGruppo: () => boxDellaRiga
    }, async () => {
        const record = { codiceGruppo: "1078545", elementoMappa: { idRec: 12 } };

        const ricerca = {};
        assert.strictEqual(ReportIntegrita._resolveBoxFromRecord(record, ricerca), boxDellaRiga);
        assert.deepStrictEqual(ricerca, { scartato: 11, via: "codiceGruppo" });

        //Il box per id della riga resta quello.
        perId = { id: 33, isValid: true, dna: { codice_gruppo: "1078545", idRec: 12 } };
        const ricerca2 = {};
        assert.strictEqual(ReportIntegrita._resolveBoxFromRecord(record, ricerca2), perId);
        assert.deepStrictEqual(ricerca2, { via: "id" });
    }));
});

test("IST-647: il ricontrollo per un altro Trova non riporta il report sulla riga di prima", async () => {
    const registro = [];
    const opzioniViste = [];
    await conSostituti(global, globaliFinte(registro), () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _ricontrollaReferenzaDopoScheda: async () => ({ record: {} }),
        _applicaPianoRicontrollo: async (piano, opzioni) => opzioniViste.push(opzioni),
        _mostraRicontrollaBox: () => {},
        _descriviBox: () => null,
        _descriviRecord: () => null
    }, async () => {
        ReportIntegrita._boxSeguito = { record: {}, box: { id: 42 }, timer: null };
        await ReportIntegrita._ricontrollaBoxSeguito("altro trova");
        ReportIntegrita._boxSeguito = { record: {}, box: { id: 42 }, timer: null };
        await ReportIntegrita._ricontrollaBoxSeguito("box lasciato");
        assert.deepStrictEqual(opzioniViste, [{ evidenzia: false }, { evidenzia: true }]);
    }));
    assert.ok(corpoMembro(report, "async _applicaPianoRicontrollo(").includes("opzioni.evidenzia !== false"));
});

test("IST-647: col report affiancato la riga del box seguito si ricontrolla quando il segnalino della scheda cambia", async () => {
    const registro = [];
    const ricontrolli = [];
    const globali = globaliFinte(registro);
    const boxSeguito = { id: 42, isValid: true, dna: { codice_gruppo: "100", idRec: 7 } };
    //Risolvere una segnalazione rifa' il gruppo: stesso dna, altro id.
    const boxRifatto = { id: 43, isValid: true, dna: { codice_gruppo: "100", idRec: 7 } };
    const boxAltraReferenza = { id: 50, isValid: true, dna: { codice_gruppo: "200", idRec: 8 } };
    await conSostituti(global, {
        ...globali,
        Utility: { getDnaOfBox: (box) => box.dna }
    }, () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _boxSeguito: { record: {}, box: boxSeguito, codiceGruppo: "100", idRec: 7, idLavRec: 0, timer: null },
        _ricontrollaRigaSeguita: async (motivo) => ricontrolli.push(motivo),
        _descriviBox: () => null
    }, async () => {
        const due = { testo: "2", colore: "#d7373f" };
        const uno = { testo: "1", colore: "#d7373f" };

        //La scheda che si apre sul box: si ricorda il segnalino, niente ricontrollo.
        assert.strictEqual(ReportIntegrita.segnalinoDellaScheda(boxSeguito, due), false);
        //Ridisegnato uguale: niente.
        assert.strictEqual(ReportIntegrita.segnalinoDellaScheda(boxSeguito, due), false);
        //Un'altra referenza: niente, e il segnalino ricordato resta quello del box seguito.
        assert.strictEqual(ReportIntegrita.segnalinoDellaScheda(boxAltraReferenza, null), false);
        assert.deepStrictEqual(ricontrolli, []);

        //Una segnalazione risolta, sul box rifatto: la riga si ricontrolla.
        assert.strictEqual(ReportIntegrita.segnalinoDellaScheda(boxRifatto, uno), true);
        assert.deepStrictEqual(ricontrolli, ["segnalino cambiato"]);

        //Mentre la scheda lavora il segnalino si ricorda ma non conta.
        globali.schedaRef.isBusy = true;
        assert.strictEqual(ReportIntegrita.segnalinoDellaScheda(boxRifatto, null), false);
        globali.schedaRef.isBusy = false;
        assert.strictEqual(ReportIntegrita.segnalinoDellaScheda(boxRifatto, null), false);
        assert.deepStrictEqual(ricontrolli, ["segnalino cambiato"]);

        //Nel popup la riga si aggiorna alla chiusura della scheda: qui niente.
        ReportIntegrita._formaReport = "popup";
        assert.strictEqual(ReportIntegrita.segnalinoDellaScheda(boxRifatto, due), false);
        assert.deepStrictEqual(ricontrolli, ["segnalino cambiato"]);
    }));
});

test("IST-647: il ricontrollo dal segnalino aggiorna la riga e il box resta seguito", async () => {
    const registro = [];
    const piano = { record: {} };
    await conSostituti(global, globaliFinte(registro), () => conSostituti(ReportIntegrita, {
        ...statoReport("colonna"),
        _idDelBoxSeguito: () => registro.push("ritrova") && 43,
        _ricontrollaReferenzaDopoScheda: async () => { registro.push("ricontrolla"); return piano; },
        _applicaPianoRicontrollo: async (p) => registro.push(p === piano ? "applica" : "applica?"),
        _descriviBox: () => null,
        _descriviRecord: () => null
    }, async () => {
        const stato = { record: {}, box: { id: 42 }, timer: "t1" };
        ReportIntegrita._boxSeguito = stato;

        assert.strictEqual(await ReportIntegrita._ricontrollaRigaSeguita("segnalino cambiato"), true);
        assert.deepStrictEqual(registro, ["ritrova", "ricontrolla", "applica"]);
        assert.strictEqual(ReportIntegrita._boxSeguito, stato);
        assert.strictEqual(stato.ricontrolloInCorso, false);
        assert.strictEqual(ReportIntegrita._azioneReportInCorso, false);

        //Mentre un'azione del report lavora non parte.
        registro.length = 0;
        ReportIntegrita._azioneReportInCorso = true;
        assert.strictEqual(await ReportIntegrita._ricontrollaRigaSeguita("segnalino cambiato"), false);
        assert.deepStrictEqual(registro, []);
        ReportIntegrita._azioneReportInCorso = false;
    }));
});

test("IST-647: la scheda avvisa il report del segnalino prima di ridisegnarlo, anche quando sparisce", () => {
    const scheda = sorgente("schedaRef.js");
    const corpo = corpoMembro(scheda, "    aggiornaPulsanteSegnalazioni() {");
    const avviso = corpo.indexOf("this.avvisaReportDelSegnalino(dati);");
    assert.ok(avviso > 0);
    assert.ok(avviso < corpo.indexOf("if (dati == null)"));
    assert.ok(corpoMembro(scheda, "    avvisaReportDelSegnalino(dati) {").includes("ReportIntegrita.segnalinoDellaScheda(box, dati)"));
});
