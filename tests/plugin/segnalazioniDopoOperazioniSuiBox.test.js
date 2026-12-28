/*
 * Segnalazioni, lotto L2: la schermata "Segnalazioni di impaginazione" e il Report Integrita' si aggiornano
 * da soli quando il Plugin rifa' o toglie dei box fuori dall'impaginazione del box singolo.
 *
 * Prima, dopo un'azione sul box, un Raggruppa/Sgruppa, un Elimina, uno svuotamento, un fix referenza o un
 * ricalco della griglia, la schermata e l'icona del menabo' mostravano ancora le segnalazioni di prima
 * (dei box rifatti, e di quelli che in pagina non c'erano piu'), e il report teneva le righe dei box tolti.
 *
 * Ora:
 * - la schermata rilegge le pagine toccate una volta sola per operazione: le operazioni su piu' box
 *   raccolgono le pagine (conLettureRinviate) e le leggono alla fine;
 * - il report, aperto o chiuso, sposta le righe dei box tolti senza chiedere niente al server
 *   (boxTolteDalPlugin): tolto solo dalla pagina (Elimina, svuotamenti) la riga esce e la referenza torna
 *   fra i Nuovi; eliminata dal tracciato, uscita dal volantino, raggruppata o sgruppata, la riga da
 *   sistemare va fra i Risolti. Una riga Giusta non va fra i Risolti (IST-640), e una riga che resta nel
 *   report tiene la referenza fuori dai Nuovi (IST-650);
 * - le correzioni di Correggo ricontrollano le righe dei box rifatti come Reimpagina (IST-640); fix
 *   referenza e ricalco usano il canale leggero di IST-664 (vociDelBoxCambiate).
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const SchermataSegnalazioni = require("../../plugin/segnalazioni/schermata");
const reportIntegritaAvvio = require("../../plugin/reportIntegrita/avvio");
const schedaRef = require("../../plugin/schedaRef.js");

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

async function conGlobali(valori, lavoro) {
    const prima = {};
    Object.keys(valori).forEach(nome => {
        prima[nome] = Object.prototype.hasOwnProperty.call(global, nome) ? { valore: global[nome] } : null;
        global[nome] = valori[nome];
    });
    try {
        return await lavoro();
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

/// Il corpo di un membro (quattro spazi di rientro) o di una funzione di primo livello, dal sorgente.
function corpo(file, firma) {
    const testo = leggiFileDelPlugin(file).replace(/\r/g, "");
    const inizio = testo.indexOf(firma);
    assert.ok(inizio >= 0, firma + " non trovato in " + file + ": il test va aggiornato");
    const chiusura = firma.startsWith("    ") ? "\n    },\n" : "\n}\n";
    return testo.substring(inizio, testo.indexOf(chiusura, inizio));
}

/* ---- la schermata: una lettura per operazione ---- */

/// La schermata con le letture finte: letture raccoglie le pagine di ogni _leggi (null: il documento),
/// spariti quante volte si e' chiesto dei box spariti e quante volte ha guardato davvero.
async function conSchermataFinta(lavoro, opzioni = {}) {
    const originali = {};
    ["_leggi", "_rileggiColonna", "ricontrollaBoxSpariti"].forEach(k => { originali[k] = SchermataSegnalazioni[k]; });
    const fatti = { letture: [], colonna: 0, spariti: 0, guardati: 0 };
    SchermataSegnalazioni._leggi = (pagine) => {
        fatti.letture.push(Array.isArray(pagine) ? pagine.slice() : null);
        if (opzioni.letturaFallisce) {
            throw new Error("lettura non riuscita");
        }
        return [];
    };
    SchermataSegnalazioni._rileggiColonna = () => { fatti.colonna++; };
    //Il vero ricontrollaBoxSpariti, con la sola parte che chiede a InDesign sostituita da un contatore.
    const veroSpariti = originali.ricontrollaBoxSpariti;
    SchermataSegnalazioni.ricontrollaBoxSpariti = function () {
        fatti.spariti++;
        const prima = Object.prototype.hasOwnProperty.call(global, "$") ? { valore: global.$ } : null;
        global.$ = () => { fatti.guardati++; return { length: 0 }; };
        try {
            return veroSpariti.call(this);
        }
        finally {
            if (prima) {
                global.$ = prima.valore;
            }
            else {
                delete global.$;
            }
        }
    };
    SchermataSegnalazioni._rinvio = null;
    try {
        await lavoro(fatti);
    }
    finally {
        Object.assign(SchermataSegnalazioni, originali);
        SchermataSegnalazioni._rinvio = null;
    }
    return fatti;
}

test("dopo un'operazione la schermata rilegge le pagine toccate una volta, senza doppioni ne' vuoti, e guarda i box spariti", async () => {
    const fatti = await conSchermataFinta(() => {
        SchermataSegnalazioni.aggiornaDopoOperazione(["3", " 3 ", 4, "", null, "12"]);
    });
    assert.deepStrictEqual(fatti.letture, [["3", "4", "12"]]);
    assert.strictEqual(fatti.colonna, 1);
    assert.strictEqual(fatti.spariti, 1);
});

test("senza pagine non si legge niente, ma il popup guarda comunque se mostra box che non ci sono piu'", async () => {
    const fatti = await conSchermataFinta(() => {
        SchermataSegnalazioni.aggiornaDopoOperazione([]);
        SchermataSegnalazioni.aggiornaDopoOperazione(null);
    });
    assert.deepStrictEqual(fatti.letture, []);
    assert.strictEqual(fatti.spariti, 2);
});

test("una lettura che non riesce non ferma chi ha fatto l'operazione", async () => {
    const errore = console.error;
    const scritti = [];
    console.error = (testo) => scritti.push(String(testo));
    try {
        await conSchermataFinta(() => {
            assert.doesNotThrow(() => SchermataSegnalazioni.aggiornaDopoOperazione(["3"]));
        }, { letturaFallisce: true });
    }
    finally {
        console.error = errore;
    }
    assert.ok(scritti.some(t => t.startsWith("Code SGN-23")));
});

test("durante un'operazione su piu' box le pagine si raccolgono, e alla fine si leggono tutte insieme una volta", async () => {
    let dentro = null;
    const fatti = await conSchermataFinta(async (f) => {
        const esito = await SchermataSegnalazioni.conLettureRinviate(async () => {
            SchermataSegnalazioni.controllaPagine(["3"]);
            SchermataSegnalazioni.aggiornaDopoOperazione(["4", "3"]);
            SchermataSegnalazioni.controllaPagine(["5"]);
            dentro = { letture: f.letture.length, guardati: f.guardati };
            return "fatto";
        });
        assert.strictEqual(esito, "fatto");
    });
    assert.deepStrictEqual(dentro, { letture: 0, guardati: 0 });
    assert.deepStrictEqual(fatti.letture, [["3", "4", "5"]]);
    //I box spariti chiesti durante l'operazione si guardano una volta, alla fine.
    assert.strictEqual(fatti.guardati, 1);
    assert.strictEqual(SchermataSegnalazioni._rinvio, null);
});

test("annidate, si legge solo quando si chiude la piu' esterna; con il documento si legge il documento", async () => {
    const fatti = await conSchermataFinta(async (f) => {
        await SchermataSegnalazioni.conLettureRinviate(async () => {
            await SchermataSegnalazioni.conLettureRinviate(async () => {
                SchermataSegnalazioni.controllaPagine(["7"]);
                SchermataSegnalazioni.controllaDocumento();
            });
            assert.deepStrictEqual(f.letture, [], "chiusa l'interna non si legge ancora");
            assert.strictEqual(SchermataSegnalazioni._rinvio.livello, 1);
        });
    });
    assert.deepStrictEqual(fatti.letture, [null]);
});

test("se l'operazione lancia, le letture raccolte si fanno lo stesso e l'errore arriva a chi l'ha chiamata", async () => {
    const fatti = await conSchermataFinta(async () => {
        await assert.rejects(SchermataSegnalazioni.conLettureRinviate(async () => {
            SchermataSegnalazioni.controllaPagine(["9"]);
            throw new Error("box non rifatto");
        }), /box non rifatto/);
        //Il rinvio e' chiuso: la lettura dopo si fa subito.
        SchermataSegnalazioni.controllaPagine(["10"]);
    });
    assert.deepStrictEqual(fatti.letture, [["9"], ["10"]]);
});

test("un rinvio rimasto appeso scade: le letture raccolte si fanno e da li' si legge subito", async () => {
    const avviso = console.warn;
    const avvisi = [];
    console.warn = (testo) => avvisi.push(String(testo));
    try {
        const fatti = await conSchermataFinta(async (f) => {
            let finisci = null;
            const appesa = SchermataSegnalazioni.conLettureRinviate(() => new Promise(r => { finisci = r; }));
            SchermataSegnalazioni.controllaPagine(["2"]);
            assert.deepStrictEqual(f.letture, []);
            //Passato il tempo massimo, il primo che guarda chiude il rinvio.
            SchermataSegnalazioni._rinvio.scade = Date.now() - 1;
            SchermataSegnalazioni.controllaPagine(["6"]);
            assert.deepStrictEqual(f.letture, [["2"], ["6"]]);
            assert.strictEqual(SchermataSegnalazioni._rinvio, null);
            //L'operazione che finisce dopo non rilegge una seconda volta, e non lascia un rinvio aperto.
            finisci();
            await appesa;
        });
        assert.deepStrictEqual(fatti.letture, [["2"], ["6"]]);
        assert.strictEqual(SchermataSegnalazioni._rinvio, null);
    }
    finally {
        console.warn = avviso;
    }
    assert.ok(avvisi.some(t => t.startsWith("Code SGN-24")));
});

test("il ciclo degli eventi, durante un rinvio, non guarda i box della schermata", async () => {
    const fatti = await conSchermataFinta(async (f) => {
        await SchermataSegnalazioni.conLettureRinviate(async () => {
            assert.strictEqual(SchermataSegnalazioni.ricontrollaBoxSpariti(), false);
            assert.strictEqual(SchermataSegnalazioni.ricontrollaBoxSpariti(), false);
            assert.strictEqual(f.guardati, 0);
        });
    });
    assert.strictEqual(fatti.guardati, 1);
});

/* ---- il report: le righe dei box tolti ---- */

function rigaDelReport(codiceGruppo, idRec, differenze = [], pagina = "2") {
    return {
        codiceGruppo,
        numeroPagina: pagina,
        elementoMappa: { codiceGruppo, idRec, refId: "vecchio_" + codiceGruppo, pagina },
        preAnalisi: { differenze: differenze.slice() }
    };
}
const FOTO = { label: "foto", difference: "foto extra in piu' nel box originale: Logo.psd" };

/// Il report vero con i file finti. aperto: il report affiancato; altrimenti chiuso, con il suo file.
function reportPerTolti({ aperto = true, salvato = true } = {}) {
    const report = Object.create(ReportIntegrita);
    const fatti = { letture: 0, file: [], salvataggi: 0, ridisegni: 0, csv: 0 };
    const contenuto = { recordCambiati: [], recordUsciti: [], recordConErrori: [], recordGiusti: [], recordNuoviRisolti: [], recordRisolti: [] };
    const wrapper = { report: contenuto, createdAt: "2026-12-28T08:00:00.000Z", createdAtLabel: "28/12/2026 09:00", uiPrefs: { tab: 1 } };
    const statoDiPrima = { vecchio: true };
    report._reportIntegritaAperto = aperto;
    report._formaReport = aperto ? "colonna" : null;
    report._schedaDalReport = null;
    report._azioneReportInCorso = false;
    report._confrontoReportState = aperto ? { activeList: "report", report: contenuto, whitelist: null } : statoDiPrima;
    report.leggiReportIntegritaLocale = () => { fatti.letture++; return salvato ? wrapper : null; };
    report.salvaReportIntegritaLocale = (dati, opzioni) => { fatti.file.push({ dati, opzioni }); return wrapper; };
    report._saveCurrentReportAndWhitelist = () => { fatti.salvataggi++; };
    report._refreshConfrontoReportUi = () => { fatti.ridisegni++; };
    report._riscriviCsvDelReport = async () => { fatti.csv++; };
    report._leggiSchedaRefAggiornata = async () => assert.fail("i box tolti non chiedono niente al server");
    report._tracciaScheda = () => {};
    return { report, fatti, contenuto, wrapper, statoDiPrima };
}

const dna = (codiceGruppo, idRec, pagina = "2", idLavRec = 0) => ({ codiceGruppo, idRec: String(idRec), idLavRec, pagina });

test("Elimina dalla pagina col report aperto: la riga esce da ogni elenco, il report si salva e si ridisegna una volta", async () => {
    const { report, fatti, contenuto } = reportPerTolti();
    const cambiata = rigaDelReport("5612157", 11, [FOTO]);
    const giusta = rigaDelReport("3865507", 12);
    const altra = rigaDelReport("2421798", 13, [FOTO]);
    contenuto.recordCambiati.push(cambiata, altra);
    contenuto.recordGiusti.push(giusta);

    const cambiate = await report.boxTolteDalPlugin([dna("5612157", 11), dna("3865507", 12)], null);

    assert.strictEqual(cambiate, 2);
    assert.deepStrictEqual(contenuto.recordCambiati, [altra]);
    assert.deepStrictEqual(contenuto.recordGiusti, []);
    assert.deepStrictEqual(contenuto.recordRisolti, []);
    assert.deepStrictEqual([fatti.salvataggi, fatti.ridisegni, fatti.csv, fatti.letture], [1, 1, 1, 0]);
    assert.strictEqual(report._azioneReportInCorso, false);
});

test("eliminata dal tracciato: la riga da sistemare va fra i Risolti con il suo come, la Giusta resta fra i Giusti", async () => {
    const { report, contenuto } = reportPerTolti();
    const cambiata = rigaDelReport("5612157", 11, [FOTO]);
    const conErrori = rigaDelReport("4000001", 21);
    const uscita = rigaDelReport("4000002", 22);
    const giusta = rigaDelReport("3865507", 12);
    contenuto.recordCambiati.push(cambiata);
    contenuto.recordConErrori.push(conErrori);
    contenuto.recordUsciti.push(uscita);
    contenuto.recordGiusti.push(giusta);

    const cambiate = await report.boxTolteDalPlugin(
        [dna("5612157", 11), dna("4000001", 21), dna("4000002", 22), dna("3865507", 12)], "eliminataDalTracciato");

    assert.strictEqual(cambiate, 3);
    assert.deepStrictEqual(contenuto.recordRisolti.map(r => r.codiceGruppo), ["5612157", "4000001", "4000002"]);
    assert.ok(contenuto.recordRisolti.every(r => r.risolto.come === "Eliminata dal tracciato"));
    //Le segnalazioni che la riga aveva restano leggibili fra i Risolti.
    assert.deepStrictEqual(contenuto.recordRisolti[0].risolto.segnalazioni, [{ label: "foto", difference: FOTO.difference }]);
    assert.deepStrictEqual(contenuto.recordGiusti, [giusta]);
    assert.deepStrictEqual([contenuto.recordCambiati, contenuto.recordConErrori, contenuto.recordUsciti], [[], [], []]);
});

test("uscita dal volantino, raggruppata, sgruppata: i come delle righe fra i Risolti", async () => {
    for (const [come, testo] of [["uscitaVolantino", "Uscita dal volantino"], ["raggruppata", "Raggruppata"], ["sgruppata", "Sgruppata"]]) {
        const { report, contenuto } = reportPerTolti();
        contenuto.recordCambiati.push(rigaDelReport("5612157", 11, [FOTO]));
        assert.strictEqual(await report.boxTolteDalPlugin([dna("5612157", 11)], come), 1, come);
        assert.strictEqual(contenuto.recordRisolti[0].risolto.come, testo, come);
        assert.strictEqual(reportIntegritaAvvio.COME_RISOLTA[come], testo);
    }
    assert.strictEqual(reportIntegritaAvvio.COME_RISOLTA.correggo, "Correzioni di Correggo");
    assert.strictEqual(reportIntegritaAvvio.COME_RISOLTA.eliminataDalTracciato, "Eliminata dal tracciato");
});

test("IST-650: solo la riga tolta rimette la referenza fra i Nuovi; quella fra i Risolti, o di un altro box dello stesso gruppo, la tiene fuori", async () => {
    const lista = [
        { recordInTracciato: { StatoSelezione: 1, "Scatto.CodiceGruppo": "5612157" } },
        { recordInTracciato: { StatoSelezione: 1, "Scatto.CodiceGruppo": "3865507" } },
        { recordInTracciato: { StatoSelezione: 1, "Scatto.CodiceGruppo": "7000007" } },
        //Una secondaria non e' mai una Nuova.
        { recordInTracciato: { StatoSelezione: 2, "Scatto.CodiceGruppo": "9000009" } }
    ];
    const nuovi = (report, contenuto) => report._estraiNuoviDaLista(contenuto, lista).map(r => r.codiceGruppo);

    const tolta = reportPerTolti();
    tolta.contenuto.recordGiusti.push(rigaDelReport("5612157", 11), rigaDelReport("3865507", 12), rigaDelReport("7000007", 13));
    assert.deepStrictEqual(nuovi(tolta.report, tolta.contenuto), []);
    await tolta.report.boxTolteDalPlugin([dna("5612157", 11)], null);
    assert.deepStrictEqual(nuovi(tolta.report, tolta.contenuto), ["5612157"]);

    //Eliminata dal tracciato: fra i Risolti, e non torna fra i Nuovi.
    const eliminata = reportPerTolti();
    eliminata.contenuto.recordCambiati.push(rigaDelReport("5612157", 11, [FOTO]));
    eliminata.contenuto.recordGiusti.push(rigaDelReport("3865507", 12), rigaDelReport("7000007", 13));
    await eliminata.report.boxTolteDalPlugin([dna("5612157", 11)], "eliminataDalTracciato");
    assert.deepStrictEqual(nuovi(eliminata.report, eliminata.contenuto), []);

    //Un duplicato: tolto il box di pagina 4, quello di pagina 2 resta nel report e tiene fuori la referenza.
    const doppio = reportPerTolti();
    //Ogni box del duplicato ha il suo id in InDesign.
    const pagina2 = rigaDelReport("5612157", 11, [], "2");
    const pagina4 = rigaDelReport("5612157", 11, [], "4");
    pagina4.elementoMappa.refId = "altro_5612157";
    doppio.contenuto.recordGiusti.push(pagina2, pagina4, rigaDelReport("3865507", 12), rigaDelReport("7000007", 13));
    await doppio.report.boxTolteDalPlugin([dna("5612157", 11, "4")], null);
    assert.deepStrictEqual(doppio.contenuto.recordGiusti.slice(0, 1), [pagina2]);
    assert.deepStrictEqual(nuovi(doppio.report, doppio.contenuto), []);
});

test("col report chiuso si aggiorna il suo file, lo stato di prima torna; senza report, o senza righe, niente", async () => {
    const chiuso = reportPerTolti({ aperto: false });
    chiuso.contenuto.recordCambiati.push(rigaDelReport("5612157", 11, [FOTO]));
    assert.strictEqual(await chiuso.report.boxTolteDalPlugin([dna("5612157", 11)], "sgruppata"), 1);
    assert.strictEqual(chiuso.fatti.file.length, 1);
    assert.deepStrictEqual(chiuso.fatti.file[0].opzioni, { createdAt: "2026-12-28T08:00:00.000Z", uiPrefs: { tab: 1 } });
    assert.deepStrictEqual([chiuso.fatti.salvataggi, chiuso.fatti.ridisegni, chiuso.fatti.csv], [0, 0, 0]);
    assert.strictEqual(chiuso.report._confrontoReportState, chiuso.statoDiPrima);

    const senzaFile = reportPerTolti({ aperto: false, salvato: false });
    assert.strictEqual(await senzaFile.report.boxTolteDalPlugin([dna("5612157", 11)], null), 0);
    assert.strictEqual(senzaFile.fatti.file.length, 0);

    //Nessuna riga del box (ne' giusta ne' altro): non si salva niente.
    const senzaRiga = reportPerTolti();
    senzaRiga.contenuto.recordGiusti.push(rigaDelReport("3865507", 12));
    assert.strictEqual(await senzaRiga.report.boxTolteDalPlugin([dna("5612157", 11)], null), 0);
    assert.deepStrictEqual([senzaRiga.fatti.salvataggi, senzaRiga.fatti.ridisegni], [0, 0]);
    //Una riga Giusta con un come: resta dov'e', e non si salva niente.
    assert.strictEqual(await senzaRiga.report.boxTolteDalPlugin([dna("3865507", 12)], "uscitaVolantino"), 0);
    assert.strictEqual(senzaRiga.fatti.salvataggi, 0);
});

test("tace con la scheda aperta dal report e durante un'azione del report; voci vuote o senza codice non contano", async () => {
    const { report, fatti, contenuto } = reportPerTolti();
    contenuto.recordCambiati.push(rigaDelReport("5612157", 11, [FOTO]));
    report._azioneReportInCorso = true;
    assert.strictEqual(await report.boxTolteDalPlugin([dna("5612157", 11)], null), 0);
    report._azioneReportInCorso = false;
    report.schedaDalReportAperta = () => true;
    assert.strictEqual(await report.boxTolteDalPlugin([dna("5612157", 11)], null), 0);
    delete report.schedaDalReportAperta;
    assert.strictEqual(await report.boxTolteDalPlugin([null, { codiceGruppo: " " }], null), 0);
    assert.strictEqual(await report.boxTolteDalPlugin(null, null), 0);
    assert.strictEqual(contenuto.recordCambiati.length, 1);
    assert.strictEqual(fatti.salvataggi, 0);
});

test("i dna dei box per il report: non le versioni precedenti, non i box senza codice gruppo o non validi", async () => {
    const box = (id, codice, livello = "Livello 1", valido = true) => ({ id, isValid: valido, itemLayer: { name: livello },
        parentPage: { name: "5" }, dna: codice == null ? null : { codice_gruppo: codice, idRec: "31" } });
    const voci = await conGlobali({ Utility: { getDnaOfBox: (b) => b.dna } }, () => ReportIntegrita.dnaDeiBox([
        box(1, "5612157"), box(1, "5612157"), box(2, "3865507", "cloneVecchioImpaginato"), box(3, null), box(4, "7000007", "Livello 1", false), null
    ]));
    assert.deepStrictEqual(voci, [{ codiceGruppo: "5612157", idRec: "31", idLavRec: 0, pagina: "5" }]);
    //Anche i box rifatti dati al report (IST-640) lasciano fuori la versione precedente tenuta.
    const rifatti = await conGlobali({ Utility: { getDnaOfBox: (b) => b.dna } },
        () => ReportIntegrita._boxRifattiConDna([box(2, "3865507", "cloneVecchioImpaginato"), box(5, "3865507")]));
    assert.deepStrictEqual(rifatti.map(v => v.box.id), [5]);
});

/* ---- la scheda ref: gli aiuti e le operazioni ---- */

test("la scheda: pagine dei box senza doppioni, dna e avvisi che non lanciano e tacciono senza report", async () => {
    const pagina = (nome) => ({ isValid: true, parentPage: { name: nome } });
    assert.deepStrictEqual(schedaRef.pagineDeiBox([pagina("3"), pagina("3"), pagina(4), { isValid: false, parentPage: { name: "9" } },
        { isValid: true, parentPage: null }, { get isValid() { throw new Error("rimosso"); } }, null]), ["3", "4"]);
    assert.deepStrictEqual(schedaRef.pagineDeiBox(null), []);

    await conGlobali({ ReportIntegrita: undefined, SchermataSegnalazioni: undefined }, async () => {
        assert.deepStrictEqual(schedaRef.dnaDeiBoxPerIlReport([pagina("3")]), []);
        assert.strictEqual(await schedaRef.avvisaReportDeiBoxTolti([dna("1", 1)], null), 0);
        assert.doesNotThrow(() => schedaRef.aggiornaSchermataDopoOperazione(["3"]));
        assert.strictEqual(await schedaRef.conLettureSegnalazioniRinviate(async () => "senza schermata"), "senza schermata");
    });

    const chiamate = [];
    const finto = {
        schedaDalReportAperta: () => false,
        dnaDeiBox: (boxes) => { chiamate.push("dna " + boxes.length); return [dna("1", 1)]; },
        boxTolteDalPlugin: async (voci, come) => { chiamate.push("tolti " + voci.length + " " + come); return voci.length; }
    };
    await conGlobali({ ReportIntegrita: finto }, async () => {
        assert.deepStrictEqual(schedaRef.dnaDeiBoxPerIlReport([pagina("3"), null]), [dna("1", 1)]);
        assert.strictEqual(await schedaRef.avvisaReportDeiBoxTolti([dna("1", 1), null], "sgruppata"), 1);
        assert.strictEqual(await schedaRef.avvisaReportDeiBoxTolti([], "sgruppata"), 0);
        finto.schedaDalReportAperta = () => true;
        assert.strictEqual(await schedaRef.avvisaReportDeiBoxTolti([dna("1", 1)], null), 0);
    });
    assert.deepStrictEqual(chiamate, ["dna 1", "tolti 1 sgruppata"]);
});

test("azioni sul box dalla selezione multipla: una lettura per tutte le pagine, e i box usciti dal volantino al report", async () => {
    const registro = [];
    const box = (id, pagina) => ({ id, isValid: true, parentPage: { name: pagina } });
    const b1 = box(1, "3"), b2 = box(2, "5"), rifatto = box(11, "3");
    const scheda = Object.assign(Object.create(schedaRef), {
        azioniSelezioneMultiplaAggiunte: () => [{ voce: { azioniPerBox: [{}, {}] } }],
        opzioneSelezioneMultipla: () => "tutto",
        confrontoDaSaltare: () => false,
        boxSelezioneMultipla: [{ records: [], dettaglio: { item: b1 } }, { records: [], dettaglio: { item: b2 } }],
        voceDellaSelezioneMultipla: (d) => ({ codice: String(d.item.id) }),
        parametriAzioniDelBox: () => "",
        cambioStrutturaleSulBox: async (params, dettaglio) => dettaglio.item === b1 ? { box: rifatto } : { box: null, tolti: [dna("2", 2, "5")] },
        riepilogoSelezioneMultipla: () => ({ testo: "", tipo: "" }),
        selezionaBoxDellaSelezioneMultipla: (finali) => registro.push("seleziona " + finali.map(b => b.id).join(",")),
        avvisaReportDeiBoxRifatti: async (boxes, come) => { registro.push("rifatti " + boxes.map(b => b.id).join(",") + " " + come); return 0; },
        aggiornaSchermataDopoOperazione: (pagine) => registro.push("schermata " + pagine.join(",")),
        avvisaReportDeiBoxTolti: async (voci, come) => { registro.push("tolti " + voci.map(v => v.codiceGruppo).join(",") + " " + come); return 0; }
    });
    await conGlobali({
        indesignEvents: { setBusy: () => {} }, showLoading: () => {}, hideLoading: () => {}, messaggioUtente: () => {},
        pluginMiddleware: { verificaListaAllineata: () => {} }, $: () => ({ find: () => ({ each: () => {} }) })
    }, () => scheda.applicaAzioniSelezioneMultipla());

    assert.deepStrictEqual(registro, ["rifatti 11 azioneSulBox", "seleziona 11", "schermata 3,5,3", "tolti 2 uscitaVolantino"]);
});

test("Raggruppa: dna e pagine dei box da togliere letti prima, poi una lettura e le righe fra i Risolti come Raggruppata", async () => {
    const XHR = require("../../plugin/XMLHttpRequestClient");
    const registro = [];
    const gruppi = [{ id: 11, pagina: "12" }, { id: 12, pagina: "13" }];
    const riferimento = (i) => ({ id: gruppi[i].id, isValid: true, parentPage: { name: gruppi[i].pagina } });
    const scheda = Object.assign(Object.create(schedaRef), {
        dnaDeiBoxPerIlReport: (boxes) => { registro.push("dna " + boxes.map(b => b.id).join(",")); return boxes.map(b => dna(String(b.id), b.id)); },
        aggiornaSchermataDopoOperazione: (pagine) => registro.push("schermata " + pagine.join(",")),
        avvisaReportDeiBoxTolti: async (voci, come) => { registro.push("tolti " + voci.map(v => v.codiceGruppo).join(",") + " " + come); return 0; }
    });
    const inviaOriginale = XHR.prototype.send;
    XHR.prototype.send = function () {
        registro.push("server");
        setImmediate(() => this.onload({ esito: true, gruppo: { codiceBox: "BOX_STD", combinazioneAssegnata: "" } }, true));
    };
    try {
        const esito = await conGlobali({
            XMLHttpRequest: class { },
            app: { activeDocument: { pageItems: { itemByID: (id) => ({ isValid: true, remove: () => registro.push("tolto " + id) }) } } },
            CssFramework: { richiediDiScaricareFramework() { } },
            showLoading() { },
            pathLavorazione: "/percorso/di/prova",
            idKitLavorazione: 3232,
            //Come nel Report Correggo: impaginaBox puo' non restituire il box aggiunto.
            impaginaBox: async () => { registro.push("impagina"); return { trovato: true }; }
        }, () => scheda.raggruppaBox([{ codice: "11", idRec: 11 }, { codice: "12", idRec: 12 }], { name: "12" }, [0, 0, 10, 10],
            [riferimento(0), riferimento(1)]));
        assert.strictEqual(esito.esito, true);
    }
    finally {
        XHR.prototype.send = inviaOriginale;
    }
    assert.deepStrictEqual(registro, ["dna 11,12", "server", "impagina", "tolto 11", "tolto 12", "schermata 12,13,12", "tolti 11,12 raggruppata"]);
});

test("nel sorgente: le operazioni della scheda leggono pagina e dna prima di togliere i box, e avvisano dopo", () => {
    const cambio = corpo("schedaRef.js", "    cambioStrutturaleSulBox(params, dettaglio, rifai = null, saltaConfronto = false) {");
    assert.match(cambio, /const tolti = this\.dnaDeiBoxPerIlReport\(\[boxPrecedente\]\);[\s\S]*?boxPrecedente\.remove\(\);[\s\S]*?resolve\(\{ box: null, tolti: tolti \}\);/);

    const reimpagina = corpo("schedaRef.js", "    async reimpaginaSelezioneMultipla() {");
    assert.match(reimpagina, /await me\.conLettureSegnalazioniRinviate\(async \(\) => \{[\s\S]*?me\.rifaiBox\([\s\S]*?me\.selezionaBoxDellaSelezioneMultipla\(finali\);\s*me\.aggiornaSchermataDopoOperazione\(pagineToccate\.concat\(me\.pagineDeiBox\(finali\)\)\);\s*\}\);/);

    const azione = corpo("schedaRef.js", "    salvaCambioStrutturaleDo(params, saltaConfronto = false) {");
    assert.match(azione, /const pagineTolte = me\.pagineDeiBox\(\[box\]\);\s*const tolti = me\.dnaDeiBoxPerIlReport\(\[box\]\);[\s\S]*?box\.remove\(\);[\s\S]*?me\.aggiornaSchermataDopoOperazione\(pagineTolte\);\s*await me\.avvisaReportDeiBoxTolti\(tolti, "uscitaVolantino"\);/);
    assert.match(azione, /await me\.avvisaReportDeiBoxRifatti\(\[boxRimasto\], "azioneSulBox"\);\s*\/\/[^\n]*\n\s*me\.aggiornaSchermataDopoOperazione\(\[String\(pagCoinvolta\.name\)\]\.concat\(me\.pagineDeiBox\(\[boxRimasto\]\)\)\);/);

    const sgruppa = corpo("schedaRef.js", "    Sgruppa(codiciGruppi = []) {");
    assert.match(sgruppa, /const sgruppati = me\.dnaDeiBoxPerIlReport\(\[me\.refSelected\.item\]\);[\s\S]*?me\.refSelected\.item\.remove\(\);[\s\S]*?me\.aggiornaSchermataDopoOperazione\(pagineSgruppate\);\s*await me\.avvisaReportDeiBoxTolti\(sgruppati, "sgruppata"\);/);
});

test("nel sorgente: Elimina, svuota pagina e svuota menabo' danno al report i dna letti prima di togliere i box", () => {
    const elimina = corpo("indexNew.js", "async function rimuoviRefImpaginata(");
    assert.match(elimina, /dnaRimossi = schedaRef\.dnaDeiBoxPerIlReport\(itemsDaRimuovere\);[\s\S]*?itemsDaRimuovere\[i\]\.remove\(\);/);
    assert.match(elimina, /var rimossa = res === true;\s*if \(rimossa && [^)]*\) \{[\s\S]*?ricontrollaSegnalazioniDopoSvuotamento\(pagineRimosse\);\s*await schedaRef\.avvisaReportDeiBoxTolti\(dnaRimossi, eliminaDaTracciato \? "eliminataDalTracciato" : null\);/);

    const svuota = corpo("indexNew.js", "async function svuotaPaginaByPageName(");
    assert.match(svuota, /dnaSvuotati = schedaRef\.dnaDeiBoxPerIlReport\(itemsDaRimuovere\);\s*\/\/[^\n]*\n\s*for \(var i = itemsDaRimuovere\.length - 1;[\s\S]*?await schedaRef\.avvisaReportDeiBoxTolti\(dnaSvuotati, null\);\s*\}\s*return svuotata;/);

    const indexNew = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");
    assert.match(indexNew, /var dnaDelMenabo = schedaRef\.dnaDeiBoxPerIlReport\(elementiDaRimuovere\);[\s\S]{0,400}elementiDaRimuovere\[i\]\.remove\(\);[\s\S]{0,300}await schedaRef\.avvisaReportDeiBoxTolti\(dnaDelMenabo, null\);/);
});

test("nel sorgente: fix referenza e ricalco rileggono senza aprire la schermata, e il report usa il canale leggero", () => {
    const fix = corpo("indexNew.js", "async function fixRefImpaginata(");
    assert.match(fix, /boxImpaginato = finalizzaSegnalazioni\(reportObj, codiceGruppo, boxImpaginato\);\s*boxFixati\.push\(boxImpaginato\);/);
    assert.match(fix, /stampaSegnalazioni\(reportObj\);[\s\S]*?schedaRef\.aggiornaSchermataDopoOperazione\(schedaRef\.pagineDeiBox\(boxFixati\)\);[\s\S]*?ReportIntegrita\.vociDelBoxCambiate\(boxFixato\)/);
    assert.doesNotMatch(fix, /apriSeCiSono|boxSistematiFuoriDalReport/);

    const ricalca = corpo("griglia.js", "    async ricalca(griglia) {");
    assert.match(ricalca, /stampaSegnalazioni\(esito\.report\);\s*this\.avvisaVisteDelRicalco\(pagName, esito\.boxes\);/);
    const elementi = corpo("griglia.js", "    async ricalcaElementi(elementi, referenze) {");
    assert.match(elementi, /box = finalizzaSegnalazioni\(esito\.report, codiceGruppo, box\);\s*esito\.boxes\.push\(box\);/);
    const viste = corpo("griglia.js", "    avvisaVisteDelRicalco(pagName, boxes) {");
    assert.match(viste, /schedaRef\.aggiornaSchermataDopoOperazione\(\[pagName\]\);/);
    assert.match(viste, /ReportIntegrita\.vociDelBoxCambiate\(box\)/);
});

test("nel sorgente: le azioni del report rileggono una volta, e Correggo ricontrolla le righe dei box rifatti", () => {
    const report = "reportIntegrita/reportIntegrita.js";
    const fix = corpo(report, "    async _fixElemento(payloadId, payload) {");
    assert.match(fix, /Utility\.selezionaBox\(boxNuovo\);\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*this\._aggiornaSchermataDopoIlReport\(\[numeroPagina\]\.concat\(this\._paginaDelBox\(boxNuovo\)\)\);/);

    const selezionati = corpo(report, "    async _azioneSuSelezionati(azione) {");
    assert.match(selezionati, /await this\._conLettureSegnalazioniRinviate\(\(\) => this\._conEventiFermi\(async \(\) => \{/);

    const coda = corpo(report, "    async _impaginaTuttiNuoviInCoda() {");
    assert.match(coda, /pagineRiempite\.push\(paginaNome\);/);
    assert.match(coda, /finally \{\s*hideLoading\(\);\s*\/\/[^\n]*\n\s*this\._aggiornaSchermataDopoIlReport\(pagineRiempite\);/);

    const conferma = corpo(report, "    async confermaCorrezioniCorreggo() {");
    assert.match(conferma, /this\._boxDiCorreggo = \{ rifatti: \[\], tolti: \[\] \};[\s\S]*?await this\._conLettureSegnalazioniRinviate\(async \(\) => \{[\s\S]*?this\._applicaCorrezioniAlBox\([\s\S]*?this\._applicaScambiDellaPagina\(/);
    assert.match(conferma, /await this\.boxSistematiFuoriDalReport\(diCorreggo\.rifatti, "correggo"\);\s*await this\.boxTolteDalPlugin\(diCorreggo\.tolti, "uscitaVolantino"\);[\s\S]*?await this\.importaCorrezioniCorreggo\(\);/);
});

test("Correggo: i box rifatti e i dna dei tolti si tengono solo durante la conferma", () => {
    const report = Object.create(ReportIntegrita);
    report._boxDiCorreggo = null;
    report._segnaBoxDiCorreggo({ id: 1 });
    assert.strictEqual(report._boxDiCorreggo, null);

    report._boxDiCorreggo = { rifatti: [], tolti: [] };
    report._segnaBoxDiCorreggo({ id: 1 });
    report._segnaBoxDiCorreggo(null, [dna("2", 2)]);
    report._segnaBoxDiCorreggo(null, null);
    assert.deepStrictEqual(report._boxDiCorreggo, { rifatti: [{ id: 1 }], tolti: [dna("2", 2)] });
});
