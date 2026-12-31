/*
 * IST-683: una referenza dei Nuovi impaginata dal Report Integrita' non torna fra i Nuovi.
 *
 * Prima "Imp." e "Impagina in coda" la toglievano solo dall'elenco a schermo: il report non se la
 * ricordava, e al primo ridisegno, o riaprendolo, tornava fra i Nuovi con il box in pagina. Ne usciva
 * solo quando un Reimpagina metteva la sua versione precedente fra gli Eliminati come Clone, e
 * all'operatore sembrava "finita negli Eliminati". Ora il report la segna fra i Nuovi impaginati
 * (recordNuoviRisolti), che i Nuovi contano come presenti; Elimina dal Plugin la rimette fra i Nuovi.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const avvio = require("../../plugin/reportIntegrita/avvio");

function caricaReport() {
    const originale = Module._load;
    Module._load = function (richiesta) {
        if (richiesta === "indesign") {
            return { app: {} };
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

/// Il corpo di un membro dell'oggetto (quattro spazi di rientro), dal sorgente.
function corpoDelMembro(sorgente, firma) {
    const inizio = sorgente.indexOf("\n    " + firma);
    assert.ok(inizio >= 0, "manca " + firma);
    const fine = sorgente.indexOf("\n    },", inizio);
    return sorgente.substring(inizio, fine);
}

const FETTA = "3397537,3896242";
const lista = [
    { recordInTracciato: { StatoSelezione: 1, "Scatto.CodiceGruppo": FETTA, idRec: 31 } },
    { recordInTracciato: { StatoSelezione: 1, "Scatto.CodiceGruppo": "5612157", idRec: 32 } }
];

/// Il report vero, aperto, con salvataggi e ridisegni contati; il box si trova nella pagina chiesta.
function reportAperto({ boxInPagina = true } = {}) {
    const report = Object.create(ReportIntegrita);
    const fatti = { salvataggi: 0, ridisegni: 0, cercati: [] };
    const contenuto = { recordCambiati: [], recordUsciti: [], recordConErrori: [], recordGiusti: [], recordNuoviRisolti: [], recordRisolti: [] };
    report._reportIntegritaAperto = true;
    report._formaReport = "colonna";
    report._schedaDalReport = null;
    report._azioneReportInCorso = false;
    report._confrontoReportState = { activeList: "report", report: contenuto, whitelist: null };
    report._findBoxByCodiceGruppoInPage = (codiceGruppo, idRec, pagina) => {
        fatti.cercati.push({ codiceGruppo, idRec, pagina });
        return boxInPagina ? { id: 9001, isValid: true, parentPage: { name: pagina } } : null;
    };
    report._saveCurrentReportAndWhitelist = () => { fatti.salvataggi++; };
    report._refreshConfrontoReportUi = () => { fatti.ridisegni++; };
    report._riscriviCsvDelReport = async () => {};
    report._tracciaScheda = () => {};
    return { report, fatti, contenuto };
}

const nuovi = (report, contenuto) => report._estraiNuoviDaLista(contenuto, lista).map(r => r.codiceGruppo);

test("IST-683: la riga del Nuovo impaginato ha la forma delle altre righe del report", () => {
    const raw = { "Scatto.CodiceGruppo": ` ${FETTA} `, IdRec: "31", descrizione: "Fetta per tagliata" };
    const record = avvio.recordNuovoImpaginato(raw, 22, avvio.COME_NUOVO_IMPAGINATO.singolo, "2026-12-31T09:00:00.000Z");
    assert.deepStrictEqual(record, {
        codiceGruppo: FETTA,
        numeroPagina: "22",
        elementoMappa: { codiceGruppo: FETTA, idRec: 31, idLavRec: 0, refId: "", pagina: "22", paginaAttuale: "22" },
        schedaRef: { records: [{ recordInTracciato: raw }] },
        nuovoImpaginato: { come: "Impaginata", quando: "2026-12-31T09:00:00.000Z" }
    });
    assert.strictEqual(avvio.COME_NUOVO_IMPAGINATO.inCoda, "Impagina in coda");
    //Senza come e' "Impaginata"; senza idRec leggibile l'idRec e' null.
    const senzaId = avvio.recordNuovoImpaginato({ "Scatto.CodiceGruppo": "5612157", idRec: "x" }, "3", "", null);
    assert.strictEqual(senzaId.nuovoImpaginato.come, "Impaginata");
    assert.strictEqual(senzaId.nuovoImpaginato.quando, null);
    assert.strictEqual(senzaId.elementoMappa.idRec, null);
    //Senza codice gruppo non c'e' riga.
    assert.strictEqual(avvio.recordNuovoImpaginato({ "Scatto.CodiceGruppo": " " }, "3", "", null), null);
    assert.strictEqual(avvio.recordNuovoImpaginato(null, "3", "", null), null);
});

test("IST-683: un Nuovo impaginato ricontrollato resta tale se non ha niente da dire, altrimenti va dove gli spetta", () => {
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordNuoviRisolti", "recordGiusti"), "recordNuoviRisolti");
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordNuoviRisolti", "recordCambiati"), "recordCambiati");
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordNuoviRisolti", "recordConErrori"), "recordConErrori");
    //Le regole di IST-640 restano.
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordCambiati", "recordGiusti"), "recordRisolti");
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordGiusti", "recordGiusti"), "recordGiusti");
});

test("IST-683: impaginata dal report, la referenza esce dai Nuovi e non ci torna al ridisegno; una seconda volta non si raddoppia", () => {
    const { report, fatti, contenuto } = reportAperto();
    assert.deepStrictEqual(nuovi(report, contenuto), [FETTA, "5612157"]);

    //Torna il box trovato, che chi chiama poi controlla.
    assert.strictEqual(report._mettiFraINuoviImpaginati(lista[0].recordInTracciato, "22", avvio.COME_NUOVO_IMPAGINATO.singolo).id, 9001);
    assert.deepStrictEqual(fatti.cercati, [{ codiceGruppo: FETTA, idRec: 31, pagina: "22" }]);
    assert.strictEqual(contenuto.recordNuoviRisolti.length, 1);
    const riga = contenuto.recordNuoviRisolti[0];
    //Il box trovato da' alla riga il suo id e la sua pagina, come alle altre righe.
    assert.strictEqual(riga.elementoMappa.refId, 9001);
    assert.strictEqual(riga.numeroPagina, "22");
    assert.strictEqual(riga.nuovoImpaginato.come, "Impaginata");
    assert.deepStrictEqual(nuovi(report, contenuto), ["5612157"]);
    //Il salvataggio lo fa chi chiama.
    assert.strictEqual(fatti.salvataggi, 0);

    assert.notStrictEqual(report._mettiFraINuoviImpaginati(lista[0].recordInTracciato, "22", avvio.COME_NUOVO_IMPAGINATO.inCoda), null);
    assert.strictEqual(contenuto.recordNuoviRisolti.length, 1);
    assert.strictEqual(contenuto.recordNuoviRisolti[0].nuovoImpaginato.come, "Impagina in coda");
});

test("IST-683: senza il box in pagina, o senza report, non si segna niente e la referenza resta fra i Nuovi", () => {
    const { report, contenuto } = reportAperto({ boxInPagina: false });
    assert.strictEqual(report._mettiFraINuoviImpaginati(lista[0].recordInTracciato, "22", "Impaginata"), null);
    assert.deepStrictEqual(contenuto.recordNuoviRisolti, []);
    assert.deepStrictEqual(nuovi(report, contenuto), [FETTA, "5612157"]);

    const senzaReport = reportAperto();
    senzaReport.report._confrontoReportState = null;
    assert.strictEqual(senzaReport.report._mettiFraINuoviImpaginati(lista[0].recordInTracciato, "22", "Impaginata"), null);
    assert.deepStrictEqual(senzaReport.fatti.cercati, []);
    //Senza codice gruppo nemmeno si cerca il box.
    const { report: r2, fatti: f2 } = reportAperto();
    assert.strictEqual(r2._mettiFraINuoviImpaginati({ "Scatto.CodiceGruppo": "" }, "22", "Impaginata"), null);
    assert.deepStrictEqual(f2.cercati, []);
});

test("IST-683: il caso della Fetta per tagliata: Reimpagina ed eliminazione del Clone non la rimettono fra i Nuovi", () => {
    const { report, contenuto } = reportAperto();
    report._mettiFraINuoviImpaginati(lista[0].recordInTracciato, "22", avvio.COME_NUOVO_IMPAGINATO.singolo);

    //Il Reimpagina ritrova la riga dal dna del box rifatto.
    const abbinati = report._righeDeiBoxRifatti([{ box: null, dna: { codiceGruppo: FETTA, idRec: "31", idLavRec: 0, pagina: "22" } }]);
    assert.strictEqual(abbinati.length, 1);
    assert.strictEqual(abbinati[0].record, contenuto.recordNuoviRisolti[0]);

    //La versione precedente entra fra gli Eliminati come Clone.
    const clone = { codiceGruppo: FETTA, numeroPagina: "22", versionePrecedente: true, elementoMappa: { codiceGruppo: FETTA, idRec: 31, refId: 7001, pagina: "22" } };
    contenuto.recordUsciti.push(clone);
    assert.deepStrictEqual(nuovi(report, contenuto), ["5612157"]);

    //Elimina sul Clone toglie solo la sua riga: la referenza resta fuori dai Nuovi.
    assert.strictEqual(report._removeRecordFromArray(contenuto.recordUsciti, clone), true);
    assert.deepStrictEqual(contenuto.recordUsciti, []);
    assert.strictEqual(contenuto.recordNuoviRisolti.length, 1);
    assert.deepStrictEqual(nuovi(report, contenuto), ["5612157"]);
});

test("IST-683: eliminato dal Plugin il box di un Nuovo impaginato, la referenza torna fra i Nuovi; eliminata dal tracciato no", async () => {
    const tolto = reportAperto();
    tolto.report._mettiFraINuoviImpaginati(lista[0].recordInTracciato, "22", "Impaginata");
    tolto.report._leggiSchedaRefAggiornata = async () => assert.fail("i box tolti non chiedono niente al server");
    assert.strictEqual(await tolto.report.boxTolteDalPlugin([{ codiceGruppo: FETTA, idRec: "31", idLavRec: 0, pagina: "22" }], null), 1);
    assert.deepStrictEqual(tolto.contenuto.recordNuoviRisolti, []);
    assert.deepStrictEqual(nuovi(tolto.report, tolto.contenuto), [FETTA, "5612157"]);

    const dalTracciato = reportAperto();
    dalTracciato.report._mettiFraINuoviImpaginati(lista[0].recordInTracciato, "22", "Impaginata");
    await dalTracciato.report.boxTolteDalPlugin([{ codiceGruppo: FETTA, idRec: "31", idLavRec: 0, pagina: "22" }], "eliminataDalTracciato");
    assert.strictEqual(dalTracciato.contenuto.recordNuoviRisolti.length, 1);
    assert.deepStrictEqual(nuovi(dalTracciato.report, dalTracciato.contenuto), ["5612157"]);
});

test("IST-683: Imp. e Impagina in coda segnano la referenza nel report, lo salvano e per ultimo controllano il box", () => {
    const sorgente = leggiFileDelPlugin("reportIntegrita/reportIntegrita.js");

    const singolo = corpoDelMembro(sorgente, "async _impaginaNuovoSingolo(");
    const segna = singolo.indexOf("this._mettiFraINuoviImpaginati(rowData.raw, pagina, reportIntegritaAvvio.COME_NUOVO_IMPAGINATO.singolo)");
    assert.ok(segna > singolo.indexOf("await impaginazioneSingoloIndd("), "si segna dopo l'impaginazione");
    const salva = singolo.indexOf("this._saveCurrentReportAndWhitelist();", segna);
    const togli = singolo.indexOf("this._removeNuovoRowData(rowData);");
    const controlla = singolo.indexOf("await this._controllaNuoviImpaginati([boxNuovo], reportIntegritaAvvio.COME_NUOVO_IMPAGINATO.singolo);");
    assert.ok(segna < salva && salva < togli && togli < controlla, "segna, salva, toglie la riga, poi controlla");

    const inCoda = corpoDelMembro(sorgente, "async _impaginaTuttiNuoviInCoda(");
    assert.ok(inCoda.includes("this._mettiFraINuoviImpaginati(rowData.raw, paginaNome, reportIntegritaAvvio.COME_NUOVO_IMPAGINATO.inCoda)"));
    //Un salvataggio solo, alla fine e solo se c'e' qualcosa da salvare; poi un controllo solo, per tutti i box.
    const fine = inCoda.lastIndexOf("finally {");
    const salvaInCoda = inCoda.indexOf("if (boxNuoviImpaginati.length > 0) {", fine);
    assert.ok(salvaInCoda > fine);
    assert.strictEqual(inCoda.split("this._saveCurrentReportAndWhitelist();").length - 1, 1);
    assert.ok(inCoda.indexOf("await this._controllaNuoviImpaginati(boxNuoviImpaginati, reportIntegritaAvvio.COME_NUOVO_IMPAGINATO.inCoda);", salvaInCoda) > salvaInCoda);
});

/// I globali del Plugin che il controllo usa: il dna dei box finti, caricamento e messaggi contati.
async function conGlobali(lavoro) {
    const messaggi = [];
    const valori = {
        Utility: { getDnaOfBox: (box) => box.dna },
        showLoading: () => {},
        hideLoading: () => {},
        messaggioUtente: (testo) => { messaggi.push(testo); }
    };
    const prima = {};
    Object.keys(valori).forEach(nome => {
        prima[nome] = Object.prototype.hasOwnProperty.call(global, nome) ? { valore: global[nome] } : null;
        global[nome] = valori[nome];
    });
    try {
        return { esito: await lavoro(), messaggi };
    }
    finally {
        Object.keys(valori).forEach(nome => {
            if (prima[nome]) {
                global[nome] = prima[nome].valore;
            }
            else {
                delete global[nome];
            }
        });
    }
}

/// Un Nuovo impaginato nel report, con il suo box in pagina (dna e id).
function nuovoImpaginatoConBox(contenuto, codiceGruppo, idRec, idBox, pagina) {
    const record = avvio.recordNuovoImpaginato({ "Scatto.CodiceGruppo": codiceGruppo, idRec }, pagina, "Impaginata", "2026-12-31T09:00:00.000Z");
    record.elementoMappa.refId = idBox;
    contenuto.recordNuoviRisolti.push(record);
    return { record, box: { id: idBox, isValid: true, parentPage: { name: pagina }, dna: { codice_gruppo: codiceGruppo, idRec: String(idRec) } } };
}

test("IST-683: la scheda riletta: pronta con i record, da ricollegare con errorCode 8, errore altrimenti", () => {
    assert.strictEqual(avvio.statoSchedaRiletta(null, { records: [{}] }), "pronta");
    assert.strictEqual(avvio.statoSchedaRiletta(null, { error: "ref non impaginata", errorCode: 8 }), "daRicollegare");
    assert.strictEqual(avvio.statoSchedaRiletta(null, { error: "", errorCode: "8" }), "daRicollegare");
    assert.strictEqual(avvio.statoSchedaRiletta(null, { error: "altro", errorCode: 3 }), "errore");
    assert.strictEqual(avvio.statoSchedaRiletta(null, { records: [] }), "errore");
    assert.strictEqual(avvio.statoSchedaRiletta("rete giu'", null), "errore");
    assert.strictEqual(avvio.statoSchedaRiletta(null, null), "errore");
});

test("IST-683: si aspetta il server finche' risponde da ricollegare; un altro errore o troppi tentativi non aspettano oltre", async () => {
    const { report } = reportAperto();
    report.ATTESA_REGISTRAZIONE_NUOVO = 0;
    const risposte = (elenco) => {
        const chieste = [];
        report._statoSchedaSulServer = async (codiceGruppo, idRec, idLavRec) => { chieste.push([codiceGruppo, idRec, idLavRec]); return elenco[Math.min(chieste.length - 1, elenco.length - 1)]; };
        return chieste;
    };
    let chieste = risposte(["daRicollegare", "daRicollegare", "pronta"]);
    assert.strictEqual(await report._attendiNuovoRegistrato("1053978", "32", 0), true);
    assert.deepStrictEqual(chieste, [["1053978", "32", 0], ["1053978", "32", 0], ["1053978", "32", 0]]);
    chieste = risposte(["errore"]);
    assert.strictEqual(await report._attendiNuovoRegistrato("1053978", "32", 0), false);
    assert.strictEqual(chieste.length, 1);
    chieste = risposte(["daRicollegare"]);
    assert.strictEqual(await report._attendiNuovoRegistrato("1053978", "32", 0), false);
    assert.strictEqual(chieste.length, report.TENTATIVI_REGISTRAZIONE_NUOVO);
    assert.strictEqual(ReportIntegrita.TENTATIVI_REGISTRAZIONE_NUOVO * ReportIntegrita.ATTESA_REGISTRAZIONE_NUOVO, 10000);
});

test("IST-683: si controllano solo i box registrati, una volta; quello non controllato va nei Cambiati con la sua segnalazione", async () => {
    const { report, fatti, contenuto } = reportAperto();
    const pulita = nuovoImpaginatoConBox(contenuto, "3397537", 31, 905, "21");
    const lenta = nuovoImpaginatoConBox(contenuto, "1053978", 32, 906, "22");
    report._attendiNuovoRegistrato = async (codiceGruppo) => codiceGruppo === "3397537";
    const controllati = [];
    report.boxSistematiFuoriDalReport = async (boxes, come) => {
        controllati.push({ ids: boxes.map(b => b.id), come });
        //Il ricontrollo riuscito scrive la preAnalisi; senza differenze la riga resta dov'e'.
        pulita.record.preAnalisi = { differenze: [] };
        return boxes.length;
    };

    const { esito, messaggi } = await conGlobali(() => report._controllaNuoviImpaginati([pulita.box, lenta.box], "Impagina in coda"));

    assert.strictEqual(esito, 1);
    assert.deepStrictEqual(controllati, [{ ids: [905], come: "Impagina in coda" }]);
    assert.deepStrictEqual(contenuto.recordNuoviRisolti, [pulita.record]);
    assert.deepStrictEqual(contenuto.recordCambiati, [lenta.record]);
    assert.deepStrictEqual(lenta.record.preAnalisi.differenze, [avvio.DIFFERENZA_NUOVO_NON_CONTROLLATO]);
    assert.strictEqual(lenta.record.numeroPagina, "22");
    assert.strictEqual(fatti.salvataggi, 1);
    assert.strictEqual(fatti.ridisegni, 1);
    assert.strictEqual(messaggi.length, 1);
    assert.ok(messaggi[0].startsWith("Code CNF-99 1 box"));
    //Nessuno dei due torna fra i Nuovi.
    assert.deepStrictEqual(report._estraiNuoviDaLista(contenuto, [
        { recordInTracciato: { StatoSelezione: 1, "Scatto.CodiceGruppo": "3397537", idRec: 31 } },
        { recordInTracciato: { StatoSelezione: 1, "Scatto.CodiceGruppo": "1053978", idRec: 32 } }
    ]).length, 0);
});

test("IST-683: se il controllo lancia, i Nuovi impaginati vanno nei Cambiati; senza box non si chiede niente", async () => {
    const { report, contenuto } = reportAperto();
    const uno = nuovoImpaginatoConBox(contenuto, "3397537", 31, 905, "21");
    report._attendiNuovoRegistrato = async () => true;
    report.boxSistematiFuoriDalReport = async () => { throw new Error("server giu'"); };
    const erroriPrima = console.error;
    console.error = () => {};
    try {
        const { esito } = await conGlobali(() => report._controllaNuoviImpaginati([uno.box], "Impaginata"));
        assert.strictEqual(esito, 1);
    }
    finally {
        console.error = erroriPrima;
    }
    assert.deepStrictEqual(contenuto.recordCambiati, [uno.record]);
    assert.deepStrictEqual(contenuto.recordNuoviRisolti, []);

    report._attendiNuovoRegistrato = async () => assert.fail("senza box non si aspetta niente");
    assert.strictEqual(await report._controllaNuoviImpaginati([], "Impaginata"), 0);
    assert.strictEqual(await report._controllaNuoviImpaginati(null, "Impaginata"), 0);
});
