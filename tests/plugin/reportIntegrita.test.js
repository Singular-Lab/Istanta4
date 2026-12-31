/*
 * I20-1014: il Report Integrita' vive in plugin/reportIntegrita/, e confronti.js e' rimasto il
 * motore di confronto. Qui si prova che la divisione tiene.
 *
 * Il report era sparso su otto file. Ora il flusso sta in reportIntegrita.js, l'interfaccia in
 * pannelli.js - mescolata nello stesso oggetto, un solo this - e le quattro regole pure accanto.
 * confronti.js tiene i cinque membri che usano anche il cambio strutturale, la reimpaginazione,
 * la scheda e la griglia.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const { fileDelPlugin, leggiFileDelPlugin } = require("./fileDelPlugin");

const MOTORE = ["confrontoBox", "confrontoBoxCompiledFieldPreAnalisi", "mappaturaImpaginato",
    //TASK-a6f5fa47: il testo del box nuovo, con la formattazione, nel box vecchio dopo un'azione sul box.
    "copiaTestoDelCampo", "misureDelNuovoSeInOverflow",
    //IST-645: il livello degli elementi presi dal box nuovo, e il riordino nel box vecchio.
    "pianoOrdineDuplicati", "riordinaDuplicati",
    "semplificazioneMappaImpaginato", "decodeSpecialCharacters",
    //TASK-19c18841: le pagine di un intervallo, lette allo stesso modo dalla mappa e dallo svuotamento.
    "pagineDellIntervallo",
    //I20-1068: la decisione sul logo con l'immagine cambiata, membro puro del motore.
    "fotoExtraConImmagineCambiata",
    //I20-1070: il tipo di elemento di una foto extra del dato, per le decisioni della scheda.
    "tipoElementoExtra",
    //I20-1071: i valori leggibili di una differenza di contenuto, per la scheda e per il report.
    "testoLeggibile", "valoriDifferenza",
    //I20-1081: il tipo di box diverso da quello del dato, la differenza grave.
    "codiceBoxAtteso", "differenzaCodiceBox", "eDifferenzaGrave",
    //I20-1088: i meta dei testi da verificare, per la scheda e per il report.
    "ignoraVersioneMeta", "differenzeDeiMeta", "valoriDelMeta",
    //I20-1090: dove sta la differenza della descrizione, per la scelta del box.
    "dovePortaLaDescrizione",
    //Le foto del dato da confrontare, una volta ciascuna, per la pre analisi della scheda.
    "fotoDelDatoDaConfrontare",
    //Le differenze di una foto collegata nel box: collegamento rotto, file assente, non corrispondente.
    "segnalazioniFotoCollegata",
    //IST-642: la dicitura della foto con lo stesso nome e un file nuovo sul server, per la scheda.
    "NUOVA_VERSIONE_SUL_SERVER",
    //IST-643: la stessa differenza riconosciuta, per mostrarla in blu nella scheda e nel report.
    "eNuovaVersioneSulServer",
    //I20-1124: la mappa delle versioni precedenti dei box, per il Report Integrita'.
    "mappaturaVersioniPrecedenti",
    //I20-1140: il testo dei loghi idms dichiarati dal plugin di agenzia, confrontato col dato.
    "differenzaTestoLogo", "testoDelLogoNelBox", "testoLogoConfrontabile", "testoLogoInRiga",
    //I20-1143: i blocchi della descrizione per il giallo della scheda, e le fondamentali alterate
    //dall'esportazione con il testo che il server compone per ciascuna.
    "blocchiDelContenuto", "blocchiDescrizioneDiversi", "testiDelleFondamentali", "fondamentaliAlterateDaEsportazione",
    //TASK-4b0592eb: i valori a righe per le colonne Box e Server, e i testi del server per
    //l'anteprima delle caselle della descrizione.
    "righeLeggibili", "righeAConfronto", "testoDelBlocco", "testiDelServerPerCaselle",
    //TASK-b3d784d0: il testo senza stile di carattere ([Nessuno]) ricomposto senza tag, come il dato.
    "STILI_SENZA_STILE", "stileNessuno", "ricomponiTratti"
];
const DA_INDEXNEW = ["avviaReportIntegrita", "applicaConfronto", "preAnalisiBoxMappato",
    "nomiPagineDelDocumento", "boxDellElementoMappa"];
const FILE_DEL_REPORT = ["reportIntegrita/reportIntegrita.js", "reportIntegrita/pannelli.js"];

//Il sorgente senza commenti, di riga e a blocco: i nomi citati in un commento non sono codice.
function senzaCommenti(testo) {
    return testo.replace(/\r/g, "").replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n").filter(riga => !/^\s*\/\//.test(riga)).join("\n");
}

function caricaConStub() {
    const originale = Module._load;
    Module._load = function (richiesta) {
        if (richiesta === "indesign") {
            return { app: {} };
        }
        return originale.apply(this, arguments);
    };
    try {
        return {
            confronti: require("../../plugin/confronti.js"),
            ReportIntegrita: require("../../plugin/reportIntegrita/reportIntegrita.js"),
            pannelli: require("../../plugin/reportIntegrita/pannelli.js")
        };
    }
    finally {
        Module._load = originale;
    }
}

//I membri di primo livello di un file fatto come oggetto: quattro spazi di rientro.
function membriDelFile(testo) {
    const membri = new Set();
    for (const riga of testo.replace(/\r/g, "").split("\n")) {
        const m = riga.match(/^ {4}(?:async\s+)?([a-zA-Z_$][\w$]*)\s*[:(]/);
        if (m) {
            membri.add(m[1]);
        }
    }
    return membri;
}

//Il sorgente senza commenti e senza stringhe: un nome dentro un messaggio non e' codice.
function soloCodice(testo) {
    return senzaCommenti(testo.replace(/<!--[\s\S]*?-->/g, ""))
        .replace(/`(?:\\.|[^`\\])*`/g, "``")
        .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
        .replace(/'(?:\\.|[^'\\\n])*'/g, "''");
}

//I20-1015: le funzioni diventate membri si chiamano col nome dell'oggetto anche quando si
//passano come valore. Nel ponte, "infoFoto: getInfoFotoDalServer" era rimasto cosi': in UXP la
//globale non c'e' piu', e al primo cambio foto con la foto mancante partiva un ReferenceError.
function nomiNudi(nomi) {
    const trovati = [];
    for (const relativo of fileDelPlugin().concat(["index.html"])) {
        soloCodice(leggiFileDelPlugin(relativo)).split("\n").forEach(riga => {
            for (const nome of nomi) {
                if (new RegExp("^\\s*(async\\s+)?" + nome + "\\s*[:(]").test(riga)) {
                    continue;
                }
                if (new RegExp("(?<![\\w.$])" + nome + "\\b").test(riga)) {
                    trovati.push(relativo + ": " + riga.trim());
                }
            }
        });
    }
    return trovati;
}

/* ---- le due meta' ---- */

test("confronti.js e' rimasto il motore: nove membri, nessuno del report", () => {
    const { confronti } = caricaConStub();
    assert.deepStrictEqual(Object.keys(confronti).sort(), [...MOTORE].sort());
});

test("il report e' un oggetto solo: i pannelli ci sono mescolati dentro", () => {
    const { ReportIntegrita, pannelli } = caricaConStub();

    for (const nome of Object.keys(pannelli)) {
        assert.strictEqual(ReportIntegrita[nome], pannelli[nome], nome);
    }
    for (const nome of [...DA_INDEXNEW, "chiudiSeNonValePiu", "percorsoFileReport", "etichettaSegnalazione"]) {
        assert.strictEqual(typeof ReportIntegrita[nome], "function", nome);
    }
    for (const nome of MOTORE) {
        assert.strictEqual(ReportIntegrita[nome], undefined, nome + " e' del motore, non del report");
    }
});

test("flusso e pannelli non definiscono lo stesso membro due volte", () => {
    const flusso = membriDelFile(leggiFileDelPlugin(FILE_DEL_REPORT[0]));
    const pannelli = membriDelFile(leggiFileDelPlugin(FILE_DEL_REPORT[1]));

    assert.deepStrictEqual([...flusso].filter(n => pannelli.has(n)), []);
});

test("pannelli.js chiama il flusso con this, e non importa il report", () => {
    const testo = senzaCommenti(leggiFileDelPlugin(FILE_DEL_REPORT[1]));

    assert.doesNotMatch(testo, /\bReportIntegrita\./);
    assert.doesNotMatch(testo, /require\(['"]\.\/reportIntegrita['"]\)/);
});

//La regola di CssFramework, qui sui due file insieme: un membro chiamato senza this non esiste
//come funzione globale e lancia ReferenceError. Vale di piu' per le cinque funzioni arrivate da
//indexNew.js, dove si chiamavano proprio cosi'.
test("nel report nessun membro viene chiamato senza this", () => {
    const testi = FILE_DEL_REPORT.map(f => leggiFileDelPlugin(f).replace(/\r/g, ""));
    const membri = new Set();
    testi.forEach(t => membriDelFile(t).forEach(m => membri.add(m)));
    const trovate = [];

    testi.forEach((testo, indice) => {
        const locali = new Set([...testo.matchAll(/function\s+([a-zA-Z_$][\w$]*)\s*\(/g)].map(m => m[1]));
        testo.split("\n").forEach((riga, numero) => {
            const spoglia = riga.trim();
            if (spoglia.startsWith("//") || spoglia.startsWith("*") || /^ {4}(?:async\s+)?[a-zA-Z_$][\w$]*\s*[:(]/.test(riga)) {
                return;
            }
            for (const m of riga.matchAll(/(?<![\w.$])([a-zA-Z_$][\w$]*)\s*\(/g)) {
                if (membri.has(m[1]) && !locali.has(m[1])) {
                    trovate.push(FILE_DEL_REPORT[indice] + ":" + (numero + 1) + "  " + spoglia);
                }
            }
        });
    });
    assert.deepStrictEqual(trovate, []);
});

/* ---- chi chiama ---- */

test("il core non chiama piu' il report passando da confronti", () => {
    const { ReportIntegrita } = caricaConStub();
    const delReport = new Set(Object.keys(ReportIntegrita));
    const trovate = [];

    for (const relativo of fileDelPlugin().concat(["index.html"])) {
        const righe = senzaCommenti(leggiFileDelPlugin(relativo)).split("\n");
        for (const riga of righe) {
            for (const m of riga.matchAll(/(?<![\w.])confronti\.([A-Za-z_$][\w$]*)/g)) {
                if (delReport.has(m[1])) {
                    trovate.push(relativo + ": " + riga.trim());
                }
            }
        }
    }
    assert.deepStrictEqual(trovate, []);
});

test("indexNew non definisce piu' le funzioni del report", () => {
    const indexNew = leggiFileDelPlugin("indexNew.js");

    for (const nome of DA_INDEXNEW) {
        assert.doesNotMatch(indexNew, new RegExp("^(async )?function " + nome + "\\(", "m"), nome);
    }
});

test("events guarda a intervalli, ma a decidere la chiusura e' il report", () => {
    const events = senzaCommenti(leggiFileDelPlugin("events.js"));

    assert.match(events, /ReportIntegrita\.chiudiSeNonValePiu\(documentoAttuale\)/);
    assert.doesNotMatch(events, /deveChiudereReport/);
});

//Il sintomo che dava la misura del problema: indexNew ricostruiva a mano il percorso del file
//del report, come ripiego se il metodo privato di confronti non rispondeva.
test("il nome del file del report e' scritto in un posto solo", () => {
    let occorrenze = 0;
    for (const relativo of fileDelPlugin()) {
        //I20-1065: il nome sta in utility.js (nomeFileReportIntegrita), senza la barra: la cartella
        //la mette percorsoDati.
        occorrenze += (senzaCommenti(leggiFileDelPlugin(relativo)).match(/["']\/?reportIntegrita_["']/g) || []).length;
    }
    assert.strictEqual(occorrenze, 1);
    assert.doesNotMatch(leggiFileDelPlugin("reportIntegrita/reportIntegrita.js"), /_getReportIntegritaFilePath/);
});

test("le quattro regole pure si caricano sotto Node senza aiuti", () => {
    for (const nome of ["avvio", "sezioneConfronti", "csv", "conteggi"]) {
        const modulo = require("../../plugin/reportIntegrita/" + nome + ".js");
        assert.ok(Object.keys(modulo).length > 0, nome);
        assert.doesNotMatch(senzaCommenti(leggiFileDelPlugin("reportIntegrita/" + nome + ".js")), /require\(['"]indesign['"]\)/, nome);
    }
});

test("le funzioni arrivate da indexNew non compaiono mai nude, nemmeno passate come valore", () => {
    assert.deepStrictEqual(nomiNudi(DA_INDEXNEW), []);
});

/* ---- IST-648: la domanda del Report Integrita' prima dell'esportazione verso Correggo ---- */

//Il report vero, con lettura del file, finestra e avvio finti: si registra cosa succede.
function reportPerCorreggo(reportLocale, risposta) {
    const { ReportIntegrita } = caricaConStub();
    const fatti = { domanda: null, pulsanti: null, avviato: null };
    const report = Object.create(ReportIntegrita);
    report.leggiReportIntegritaLocale = () => reportLocale;
    report._confirmTreAzioniReport = async (messaggio, azioni) => {
        fatti.domanda = messaggio;
        fatti.pulsanti = azioni.map(a => a.value + ":" + a.label);
        return risposta;
    };
    report.avviaReportIntegrita = async (idKit) => { fatti.avviato = idKit; };
    return { report, fatti };
}

test("prima di Correggo la domanda offre Vai al Report Integrità, Esporta comunque e Annulla", async () => {
    const { report, fatti } = reportPerCorreggo(null, "annulla");
    await report.chiediReportPrimaDiCorreggo(77);
    assert.deepStrictEqual(fatti.pulsanti, ["vai:Vai al Report Integrità", "esporta:Esporta comunque", "annulla:Annulla"]);
    assert.match(fatti.domanda, /^Prima di esportare per Correggo, hai fatto il Report Integrità\?/);
});

test("Esporta comunque lascia proseguire l'export senza avviare il report", async () => {
    const { report, fatti } = reportPerCorreggo(null, "esporta");
    assert.strictEqual(await report.chiediReportPrimaDiCorreggo(77), true);
    assert.strictEqual(fatti.avviato, null);
});

test("Vai al Report Integrità avvia il report della lavorazione e non esporta", async () => {
    const { report, fatti } = reportPerCorreggo(null, "vai");
    assert.strictEqual(await report.chiediReportPrimaDiCorreggo(77), false);
    assert.strictEqual(fatti.avviato, 77);
});

test("Annulla non esporta e non avvia il report", async () => {
    const { report, fatti } = reportPerCorreggo(null, "annulla");
    assert.strictEqual(await report.chiediReportPrimaDiCorreggo(77), false);
    assert.strictEqual(fatti.avviato, null);
});

test("la domanda dice quando e' stato fatto l'ultimo report, o che non c'e'", async () => {
    const createdAt = new Date(2026, 11, 23, 15, 40, 12).toISOString();
    const conReport = reportPerCorreggo({ createdAt }, "annulla");
    await conReport.report.chiediReportPrimaDiCorreggo(77);
    assert.match(conReport.fatti.domanda, /Ultimo report di questa lavorazione: <span style="[^"]*">23\/12\/2026, 15:40:12<\/span>/);

    const senza = reportPerCorreggo(null, "annulla");
    await senza.report.chiediReportPrimaDiCorreggo(77);
    assert.match(senza.fatti.domanda, /Per questa lavorazione non c'è un Report Integrità salvato\./);
    assert.doesNotMatch(senza.fatti.domanda, /Ultimo report/);
});

test("la data del report va in rosso solo oltre le due ore", () => {
    const { ReportIntegrita } = caricaConStub();
    const data = new Date(2026, 11, 23, 15, 40, 12);
    const recente = ReportIntegrita.testoReportPrimaDiCorreggo({ fatto: true, data, vecchio: false });
    const vecchio = ReportIntegrita.testoReportPrimaDiCorreggo({ fatto: true, data, vecchio: true });
    assert.match(recente, /<span style="color:#111;">23\/12\/2026, 15:40:12<\/span>/);
    assert.match(vecchio, /<span style="color:#b00020;font-weight:700;">23\/12\/2026, 15:40:12<\/span>/);
});

/* ---- IST-646: le azioni sui box selezionati dei Cambiati ---- */

const CON_SEGNALAZIONE = (codice) => ({ codiceGruppo: codice, idRec: 1, preAnalisi: { differenze: [{ label: "x", difference: "foto extraAuto mancante nel box: x" }] } });
const SOLO_OSSERVATI = (codice) => ({ codiceGruppo: codice, idRec: 1, preAnalisi: { differenze: [{ label: "pagina", origine: "confronto" }] } });

//Il report vero, con conferma, righe e azioni finte: si registra cosa succede. "presenti" sono i
//record che hanno ancora una riga nel report.
function reportConSelezione(selezionati, risposta, presenti = selezionati) {
    const { ReportIntegrita } = caricaConStub();
    const fatti = { conferme: [], azioni: [], ridisegni: 0, avvisi: [] };
    const report = Object.create(ReportIntegrita);
    report._selezioneCambiati = selezionati.slice();
    report._azioneReportInCorso = false;
    report._conEventiFermi = async (lavoro) => lavoro();
    report._payloadIdDelRecord = (record) => presenti.includes(record) ? "riga_" + record.codiceGruppo : null;
    report._getConfrontoPayload = (id) => ({ id, record: presenti.find(r => "riga_" + r.codiceGruppo === id) });
    report._eseguiAzioneConfronto = async (azione, payloadId, payload) => {
        //L'azione lavora senza la conferma della riga.
        fatti.azioni.push(azione + ":" + payload.record.codiceGruppo + ":" + (await report._confirmReportAction(azione === "fix" ? "fixSingle" : "resolve", "riga?")));
    };
    report._refreshConfrontoReportUi = () => { fatti.ridisegni++; };
    const globali = {
        Modali: { confirm: async (testo) => { fatti.conferme.push(testo); return risposta; } },
        messaggioUtente: (testo) => fatti.avvisi.push(testo)
    };
    return { report, fatti, globali };
}

async function conGlobaliDelReport(globali, prova) {
    const salvate = {};
    Object.keys(globali).forEach(k => { salvate[k] = global[k]; global[k] = globali[k]; });
    try {
        return await prova();
    }
    finally {
        Object.keys(salvate).forEach(k => { if (salvate[k] === undefined) { delete global[k]; } else { global[k] = salvate[k]; } });
    }
}

test("Risolvi sui selezionati chiede una conferma sola e risolve ogni riga senza la sua conferma", async () => {
    const righe = [CON_SEGNALAZIONE("5612157"), CON_SEGNALAZIONE("3865507"), SOLO_OSSERVATI("2421798")];
    const { report, fatti, globali } = reportConSelezione(righe, true);
    await conGlobaliDelReport(globali, () => report._azioneSuSelezionati("resolve"));
    assert.deepStrictEqual(fatti.conferme, ["Risolvere le segnalazioni dei 3 box selezionati?"]);
    assert.deepStrictEqual(fatti.azioni, ["resolve:5612157:true", "resolve:3865507:true", "resolve:2421798:true"]);
    assert.deepStrictEqual(report._selezioneCambiati, []);
    assert.strictEqual(report._azioneReportInCorso, false);
    assert.notStrictEqual(report._azioneSuSelezionatiInCorso, true);
    assert.strictEqual(fatti.ridisegni, 1);
});

test("Reimpagina sui selezionati salta le righe senza Fix e lo dice nella conferma", async () => {
    const righe = [CON_SEGNALAZIONE("5612157"), SOLO_OSSERVATI("2421798"), CON_SEGNALAZIONE("3865507")];
    const { report, fatti, globali } = reportConSelezione(righe, true);
    await conGlobaliDelReport(globali, () => report._azioneSuSelezionati("fix"));
    assert.strictEqual(fatti.conferme.length, 1);
    assert.match(fatti.conferme[0], /^Reimpaginare i 2 box selezionati\?/);
    assert.match(fatti.conferme[0], /1 box resta com'era: non ha segnalazioni da sistemare con il Fix\./);
    assert.deepStrictEqual(fatti.azioni, ["fix:5612157:true", "fix:3865507:true"]);
});

test("una riga selezionata che non c'e' piu' nel report si salta", async () => {
    const righe = [CON_SEGNALAZIONE("5612157"), CON_SEGNALAZIONE("3865507")];
    const { report, fatti, globali } = reportConSelezione(righe, true, [righe[1]]);
    await conGlobaliDelReport(globali, () => report._azioneSuSelezionati("whitelist"));
    assert.deepStrictEqual(fatti.conferme, ["Mandare in whitelist i 2 box selezionati?"]);
    assert.deepStrictEqual(fatti.azioni, ["whitelist:3865507:true"]);
});

test("annullando la conferma non cambia niente e la selezione resta", async () => {
    const righe = [CON_SEGNALAZIONE("5612157"), CON_SEGNALAZIONE("3865507")];
    const { report, fatti, globali } = reportConSelezione(righe, false);
    await conGlobaliDelReport(globali, () => report._azioneSuSelezionati("whitelist"));
    assert.deepStrictEqual(fatti.azioni, []);
    assert.strictEqual(report._selezioneCambiati.length, 2);
    assert.strictEqual(fatti.ridisegni, 0);
});

test("senza righe che accettano l'azione non si chiede niente e si avvisa", async () => {
    const { report, fatti, globali } = reportConSelezione([SOLO_OSSERVATI("2421798")], true);
    await conGlobaliDelReport(globali, () => report._azioneSuSelezionati("fix"));
    assert.deepStrictEqual(fatti.conferme, []);
    assert.deepStrictEqual(fatti.azioni, []);
    assert.match(fatti.avvisi[0], /^Code IDX-219 Nessuno dei box selezionati ammette questa azione/);
});

test("con un'azione del report in corso i pulsanti della selezione non partono", async () => {
    const { report, fatti, globali } = reportConSelezione([CON_SEGNALAZIONE("5612157")], true);
    report._azioneReportInCorso = true;
    await conGlobaliDelReport(globali, () => report._azioneSuSelezionati("resolve"));
    assert.deepStrictEqual(fatti.conferme, []);
    assert.deepStrictEqual(fatti.azioni, []);
});

test("la casella aggiunge e toglie il record e i pulsanti compaiono solo con una selezione", () => {
    const { ReportIntegrita } = caricaConStub();
    const report = Object.create(ReportIntegrita);
    report._selezioneCambiati = [];
    report._barraSelezioneCambiati = { style: { display: "none" } };
    const riga = CON_SEGNALAZIONE("5612157");

    report._cambiaSelezioneCambiati(riga, true);
    assert.strictEqual(report._eSelezionatoNeiCambiati(riga), true);
    assert.strictEqual(report._barraSelezioneCambiati.style.display, "flex");
    //Due volte la stessa riga resta una sola.
    report._cambiaSelezioneCambiati(riga, true);
    assert.strictEqual(report._selezioneCambiati.length, 1);

    report._cambiaSelezioneCambiati(riga, false);
    assert.strictEqual(report._eSelezionatoNeiCambiati(riga), false);
    assert.strictEqual(report._barraSelezioneCambiati.style.display, "none");
});

//Un elemento finto che tiene solo gli stili scritti, e una casella.
function elementoFinto() {
    return { style: {}, checked: false, textContent: "" };
}

function reportConRighe(quante) {
    const { ReportIntegrita } = caricaConStub();
    const report = Object.create(ReportIntegrita);
    report._selezioneCambiati = [];
    report._barraSelezioneCambiati = elementoFinto();
    report._conteggioSelezioneCambiati = elementoFinto();
    report._casellaTutteCambiati = elementoFinto();
    report._righeSelezionabiliCambiati = Array.from({ length: quante }, (_, i) => ({
        record: CON_SEGNALAZIONE("56121" + i), casella: elementoFinto(), row: elementoFinto(), duplicato: false
    }));
    report._righeSelezionabiliCambiati.forEach(voce => report._stileRigaCambiati(voce.row, { duplicato: false, selezionato: false }));
    return report;
}

test("spuntata, la riga diventa azzurra col bordo blu e torna com'era togliendo la spunta", () => {
    const report = reportConRighe(2);
    const voce = report._righeSelezionabiliCambiati[0];
    const prima = { ...voce.row.style };
    assert.strictEqual(prima.backgroundColor, "#ffffff");
    assert.strictEqual(prima.borderLeft, "4px solid " + report.COLORI_STATO.cambiato);

    report._cambiaSelezioneCambiati(voce.record, true);
    assert.strictEqual(voce.row.style.backgroundColor, "#e8f0fe");
    assert.strictEqual(voce.row.style.border, "2px solid #1565c0");
    assert.strictEqual(voce.row.style.borderLeft, "6px solid #1565c0");
    //L'altra riga non cambia.
    assert.strictEqual(report._righeSelezionabiliCambiati[1].row.style.backgroundColor, "#ffffff");

    report._cambiaSelezioneCambiati(voce.record, false);
    assert.deepStrictEqual(voce.row.style, prima);
});

test("un duplicato selezionato torna arancione togliendo la spunta", () => {
    const report = reportConRighe(1);
    const voce = report._righeSelezionabiliCambiati[0];
    voce.duplicato = true;
    report._stileRigaCambiati(voce.row, { duplicato: true, selezionato: false });
    const prima = { ...voce.row.style };
    assert.strictEqual(prima.border, "2px solid #d66a00");

    report._cambiaSelezioneCambiati(voce.record, true);
    assert.strictEqual(voce.row.style.boxShadow, "none");
    report._cambiaSelezioneCambiati(voce.record, false);
    assert.deepStrictEqual(voce.row.style, prima);
});

test("la fascia conta i selezionati e si nasconde senza selezione", () => {
    const report = reportConRighe(3);
    const [a, b] = report._righeSelezionabiliCambiati;
    report._cambiaSelezioneCambiati(a.record, true);
    assert.strictEqual(report._barraSelezioneCambiati.style.display, "flex");
    assert.strictEqual(report._conteggioSelezioneCambiati.textContent, "1 selezionato");
    report._cambiaSelezioneCambiati(b.record, true);
    assert.strictEqual(report._conteggioSelezioneCambiati.textContent, "2 selezionati");
    assert.strictEqual(report._casellaTutteCambiati.checked, false);
    report._cambiaSelezioneCambiati(a.record, false);
    report._cambiaSelezioneCambiati(b.record, false);
    assert.strictEqual(report._barraSelezioneCambiati.style.display, "none");
});

test("Seleziona tutte spunta e colora tutte le righe con la casella, Deseleziona le libera", () => {
    const report = reportConRighe(3);
    report._selezionaTutteCambiati(true);
    assert.strictEqual(report._selezioneCambiati.length, 3);
    assert.strictEqual(report._conteggioSelezioneCambiati.textContent, "3 selezionati");
    assert.strictEqual(report._casellaTutteCambiati.checked, true);
    report._righeSelezionabiliCambiati.forEach(voce => {
        assert.strictEqual(voce.casella.checked, true);
        assert.strictEqual(voce.row.style.backgroundColor, "#e8f0fe");
    });

    report._selezionaTutteCambiati(false);
    assert.deepStrictEqual(report._selezioneCambiati, []);
    assert.strictEqual(report._barraSelezioneCambiati.style.display, "none");
    assert.strictEqual(report._casellaTutteCambiati.checked, false);
    report._righeSelezionabiliCambiati.forEach(voce => {
        assert.strictEqual(voce.casella.checked, false);
        assert.strictEqual(voce.row.style.backgroundColor, "#ffffff");
    });
});

test("senza righe con la casella Seleziona tutte non resta spuntata", () => {
    const report = reportConRighe(0);
    report._selezionaTutteCambiati(true);
    assert.deepStrictEqual(report._selezioneCambiati, []);
    assert.strictEqual(report._casellaTutteCambiati.checked, false);
    assert.strictEqual(report._barraSelezioneCambiati.style.display, "none");
});

test("la linguetta attiva e' bianca col testo blu e la riga blu sotto, le altre grigie senza fondo", () => {
    const { ReportIntegrita } = caricaConStub();
    const report = Object.create(ReportIntegrita);
    const linguetta = elementoFinto();
    report._stileLinguetta(linguetta, true);
    assert.strictEqual(linguetta.style.backgroundColor, "#ffffff");
    assert.strictEqual(linguetta.style.color, "#0d47a1");
    assert.strictEqual(linguetta.style.fontWeight, "700");
    assert.strictEqual(linguetta.style.borderBottom, "3px solid #1565c0");

    report._stileLinguetta(linguetta, false);
    assert.strictEqual(linguetta.style.backgroundColor, "transparent");
    assert.strictEqual(linguetta.style.color, "#555555");
    assert.strictEqual(linguetta.style.fontWeight, "400");
    assert.strictEqual(linguetta.style.borderBottom, "3px solid transparent");
    //Niente piu' linguette sbiadite.
    assert.strictEqual(linguetta.style.opacity, "1");
});

test("Scarica CSV e la cartella dei csv sono chiari col bordo blu, la cartella stretta", () => {
    const { ReportIntegrita } = caricaConStub();
    const report = Object.create(ReportIntegrita);
    const csv = elementoFinto();
    const cartella = elementoFinto();
    report._stilePulsanteTestata(csv);
    report._stilePulsanteTestata(cartella, true);
    assert.strictEqual(csv.style.backgroundColor, "#ffffff");
    assert.strictEqual(csv.style.border, "1px solid #1565c0");
    assert.strictEqual(csv.style.height, "25px");
    assert.strictEqual(csv.style.width, undefined);
    assert.strictEqual(cartella.style.width, "26px");
    assert.strictEqual(cartella.style.padding, "0");
});

test("fuori da un'azione sui selezionati le conferme delle righe restano", async () => {
    const { ReportIntegrita } = caricaConStub();
    const report = Object.create(ReportIntegrita);
    report._confrontoReportState = { uiPrefs: {} };
    report._confirmConNonChiedere = async () => ({ result: false, dontAsk: false });
    assert.strictEqual(await report._confirmReportAction("resolve", "Risolvi questa segnalazione?"), false);
    report._azioneSuSelezionatiInCorso = true;
    assert.strictEqual(await report._confirmReportAction("resolve", "Risolvi questa segnalazione?"), true);
    assert.strictEqual(await report._confirmReportAction("fixSingle", "Fix?"), true);
});

/* ---- IST-650: le righe sistemate nei Cambiati non tornano fra i Nuovi ---- */

//La lista del kit con le referenze selezionate, come la legge _estraiNuoviDaLista.
function listaConCodici(...codici) {
    return { records: codici.map((codice, i) => ({ recordInTracciato: { StatoSelezione: 1, "Scatto.CodiceGruppo": codice, idRec: 100 + i } })) };
}

function reportConCambiati(righe) {
    const { ReportIntegrita } = caricaConStub();
    const report = Object.create(ReportIntegrita);
    report._indiceConfronti = null;
    report._confrontoReportState = {
        activeList: "report",
        report: { recordCambiati: righe.slice(), recordUsciti: [], recordConErrori: [], recordGiusti: [], recordNuoviRisolti: [], recordRisolti: [] },
        whitelist: null
    };
    report._confirmReportAction = async () => true;
    report._lasciaBoxSeguitoDellaRiga = () => {};
    report._dissolviRiga = async () => {};
    report._removeConfrontoPayload = () => {};
    report._saveCurrentReportAndWhitelist = () => {};
    report._refreshConfrontoReportUi = () => {};
    return report;
}

function codiciNuovi(report, lista) {
    return report._estraiNuoviDaLista(report._confrontoReportState.report, lista).map(r => r.codiceGruppo);
}

test("Risolvi segnalazione toglie la riga dai Cambiati e la referenza non diventa una Nuova", async () => {
    const riga = CON_SEGNALAZIONE("5612157");
    const report = reportConCambiati([riga]);
    const lista = listaConCodici("5612157", "3865507");
    assert.deepStrictEqual(codiciNuovi(report, lista), ["3865507"]);

    await report._resolveSegnalazione("riga_5612157", { tipo: "cambiato", record: riga });

    assert.deepStrictEqual(report._confrontoReportState.report.recordCambiati, []);
    //IST-640: fra i Risolti, con come e le segnalazioni che aveva; non piu' fra i Giusti.
    assert.deepStrictEqual(report._confrontoReportState.report.recordGiusti, []);
    assert.deepStrictEqual(report._confrontoReportState.report.recordRisolti, [riga]);
    assert.strictEqual(riga.risolto.come, "Risolvi segnalazione");
    assert.deepStrictEqual(riga.risolto.segnalazioni, [{ label: "x", difference: "foto extraAuto mancante nel box: x" }]);
    assert.ok(!Number.isNaN(Date.parse(riga.risolto.quando)));
    //Il numero dei Nuovi non cambia: c'e' solo quella che c'era gia'.
    assert.deepStrictEqual(codiciNuovi(report, lista), ["3865507"]);
});

test("una referenza risolta due volte sta fra i Risolti una volta sola, e senza report non si fa niente", () => {
    const riga = CON_SEGNALAZIONE("5612157");
    const report = reportConCambiati([]);
    assert.strictEqual(report._mettiFraIRisolti(riga, "Risolvi segnalazione"), true);
    assert.strictEqual(report._mettiFraIRisolti({ ...riga }, "Risolvi segnalazione"), false);
    assert.strictEqual(report._confrontoReportState.report.recordRisolti.length, 1);

    report._confrontoReportState = null;
    assert.strictEqual(report._mettiFraIRisolti(riga, "Risolvi segnalazione"), false);
});

test("la riga visibile della whitelist va fra i Risolti col suo record completo", () => {
    const completo = CON_SEGNALAZIONE("5612157");
    const report = reportConCambiati([]);
    report._mettiFraIRisolti({ ...completo, _fullReportRecord: completo }, "Scheda");
    assert.strictEqual(report._confrontoReportState.report.recordRisolti[0], completo);
});

test("IST-640: una riga sta in un elenco solo: fra i Risolti esce dai Giusti e dai Cambiati", () => {
    const riga = CON_SEGNALAZIONE("5612157");
    const report = reportConCambiati([riga]);
    report._confrontoReportState.report.recordGiusti.push({ ...riga });
    report._mettiFraIRisolti(riga, "Scheda", []);
    const stato = report._confrontoReportState.report;
    assert.deepStrictEqual(stato.recordCambiati, []);
    assert.deepStrictEqual(stato.recordGiusti, []);
    assert.deepStrictEqual(stato.recordRisolti, [riga]);
    //Le segnalazioni di prima passate da chi chiama vincono su quelle che il record porta ancora.
    assert.deepStrictEqual(riga.risolto.segnalazioni, []);
});

test("una referenza mai entrata nel report resta fra i Nuovi", () => {
    const report = reportConCambiati([CON_SEGNALAZIONE("5612157")]);
    assert.deepStrictEqual(codiciNuovi(report, listaConCodici("5612157", "2421798")), ["2421798"]);
});

test("il box sparito al ricontrollo fa ancora tornare la referenza fra i Nuovi", () => {
    const riga = CON_SEGNALAZIONE("5612157");
    const report = reportConCambiati([riga]);
    report._tracciaScheda = () => {};
    report._rimuoviRecordDalReport(riga);
    assert.deepStrictEqual(codiciNuovi(report, listaConCodici("5612157")), ["5612157"]);
});

/* ---- IST-640: i box sistemati fuori dal report ---- */

const SEGNALAZIONE_FOTO = (nome) => ({ label: "foto", difference: "foto extra in piu' nel box originale: " + nome });

//Un box rifatto in pagina, con il suo dna: ha un id nuovo, il report lo riconosce dal dna.
function boxRifatto(id, codiceGruppo, idRec, pagina = "2") {
    return { id, isValid: true, parentPage: { name: pagina }, dna: { codice_gruppo: codiceGruppo, idRec: String(idRec) } };
}

function rigaDelReport(codiceGruppo, idRec, differenze, pagina = "2") {
    return {
        codiceGruppo,
        numeroPagina: pagina,
        elementoMappa: { codiceGruppo, idRec, refId: "vecchio_" + codiceGruppo, pagina },
        preAnalisi: { differenze: differenze.slice() }
    };
}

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

//Il report vero, con il ricontrollo vero: finti solo il server (la scheda riletta), l'analisi del
//box nuovo (le differenze che restano, per id del box) e i file. aperto: il report affiancato;
//altrimenti il report e' chiuso e c'e' solo il suo file, se salvato e' vero.
function reportPerInterventi({ aperto = true, salvato = true } = {}) {
    const { ReportIntegrita } = caricaConStub();
    const report = Object.create(ReportIntegrita);
    const fatti = { letture: 0, file: [], whitelist: 0, salvataggi: 0, ridisegni: 0, csv: 0, riletture: [], cloni: 0 };
    const contenuto = { recordCambiati: [], recordUsciti: [], recordConErrori: [], recordGiusti: [], recordNuoviRisolti: [], recordRisolti: [] };
    const wrapper = { report: contenuto, createdAt: "2026-12-24T08:00:00.000Z", createdAtLabel: "24/12/2026 09:00", uiPrefs: { tab: 1 } };
    const statoDiPrima = { vecchio: true };

    report._reportIntegritaAperto = aperto;
    report._formaReport = aperto ? "colonna" : null;
    report._schedaDalReport = null;
    report._azioneReportInCorso = false;
    report._confrontoReportStore = null;
    report._confrontoReportState = aperto ? { activeList: "report", report: contenuto, whitelist: null } : statoDiPrima;
    report.leggiReportIntegritaLocale = () => { fatti.letture++; return salvato ? wrapper : null; };
    report.salvaReportIntegritaLocale = (dati, opzioni) => { fatti.file.push({ dati, opzioni }); return wrapper; };
    report.salvaWhitelistIntegritaLocale = () => { fatti.whitelist++; };
    report._saveCurrentReportAndWhitelist = () => { fatti.salvataggi++; };
    report._refreshConfrontoReportUi = () => { fatti.ridisegni++; };
    report._riscriviCsvDelReport = async () => { fatti.csv++; };
    report._aggiungiVersionePrecedenteTenuta = () => { fatti.cloni++; return false; };
    report._leggiSchedaRefAggiornata = async (codiceGruppo, idRec) => {
        fatti.riletture.push(codiceGruppo + ":" + idRec);
        return [{ recordInTracciato: { StatoSelezione: 1 } }];
    };
    report._aggiornaSegnalazioniDelRecord = () => {};
    report._aggiornaListaKitConRecordFreschi = () => {};
    report._diagnosticaRicontrollo = () => {};
    report._tracciaScheda = () => {};
    return { ReportIntegrita, report, fatti, contenuto, wrapper, statoDiPrima };
}

async function interventoSuiBox(ambiente, boxes, come, differenzeDopo = {}) {
    const { ReportIntegrita, report } = ambiente;
    const preAnalisiVera = ReportIntegrita.preAnalisiBoxMappato;
    ReportIntegrita.preAnalisiBoxMappato = async (records, elementoMappa, box) => ({ differenze: (differenzeDopo[box.id] || []).slice(), errors: [] });
    try {
        return await conGlobali({
            Utility: { getDnaOfBox: (box) => box.dna },
            showLoading: () => {},
            hideLoading: () => {},
            messaggioUtente: () => {},
            schedaRef: { serveRiaggancioDalReport: () => false },
            datiPrimarioPerConfronto: () => ({ compiledFields: [{ campo: "descrizione" }] })
        }, () => report.boxSistematiFuoriDalReport(boxes, come));
    }
    finally {
        ReportIntegrita.preAnalisiBoxMappato = preAnalisiVera;
    }
}

test("IST-640: Reimpagina dalla pagina col report aperto: la riga pulita va fra i Risolti, l'altra resta aggiornata, un ridisegno solo", async () => {
    const ambiente = reportPerInterventi();
    const pulita = rigaDelReport("5612157", 11, [SEGNALAZIONE_FOTO("Margherita_BDP_2027.psd"), SEGNALAZIONE_FOTO("Logo_BDP.psd")]);
    const sporca = rigaDelReport("3865507", 12, [SEGNALAZIONE_FOTO("Margherita_BDP_2027.psd"), SEGNALAZIONE_FOTO("Logo_BDP.psd")]);
    ambiente.contenuto.recordCambiati.push(pulita, sporca);

    const aggiornate = await interventoSuiBox(ambiente,
        [boxRifatto(901, "5612157", 11), boxRifatto(902, "3865507", 12)],
        "reimpaginaPagina",
        { 902: [SEGNALAZIONE_FOTO("Logo_BDP.psd")] });

    assert.strictEqual(aggiornate, 2);
    assert.deepStrictEqual(ambiente.fatti.riletture, ["5612157:11", "3865507:12"]);
    assert.deepStrictEqual(ambiente.contenuto.recordRisolti, [pulita]);
    assert.strictEqual(pulita.risolto.come, "Reimpagina dalla pagina");
    assert.strictEqual(pulita.risolto.segnalazioni.length, 2);
    assert.deepStrictEqual(ambiente.contenuto.recordCambiati, [sporca]);
    assert.deepStrictEqual(sporca.preAnalisi.differenze, [SEGNALAZIONE_FOTO("Logo_BDP.psd")]);
    assert.strictEqual(sporca.risolto, undefined);
    //Il report aperto si salva e si ridisegna una volta sola, alla fine, e il csv si riscrive.
    assert.strictEqual(ambiente.fatti.salvataggi, 1);
    assert.strictEqual(ambiente.fatti.ridisegni, 1);
    assert.strictEqual(ambiente.fatti.csv, 1);
    assert.strictEqual(ambiente.fatti.letture, 0);
    //La versione precedente si cerca per ogni box rifatto.
    assert.strictEqual(ambiente.fatti.cloni, 2);
    assert.strictEqual(ambiente.report._azioneReportInCorso, false);
});

test("IST-640: col report chiuso si riscrive il suo file, la whitelist no, e lo stato in memoria torna com'era", async () => {
    const ambiente = reportPerInterventi({ aperto: false });
    const riga = rigaDelReport("6504550", 21, [SEGNALAZIONE_FOTO("Logo_BDP.psd")], "4");
    ambiente.contenuto.recordCambiati.push(riga);

    const aggiornate = await interventoSuiBox(ambiente, [boxRifatto(903, "6504550", 21, "4")], "azioneSulBox");

    assert.strictEqual(aggiornate, 1);
    assert.deepStrictEqual(ambiente.contenuto.recordRisolti, [riga]);
    assert.strictEqual(riga.risolto.come, "Azione sul box");
    assert.strictEqual(ambiente.fatti.file.length, 1);
    assert.strictEqual(ambiente.fatti.file[0].dati, ambiente.contenuto);
    assert.deepStrictEqual(ambiente.fatti.file[0].opzioni, { createdAt: "2026-12-24T08:00:00.000Z", uiPrefs: { tab: 1 } });
    assert.strictEqual(ambiente.fatti.whitelist, 0);
    assert.strictEqual(ambiente.fatti.salvataggi, 0);
    assert.strictEqual(ambiente.fatti.ridisegni, 0);
    assert.strictEqual(ambiente.report._confrontoReportState, ambiente.statoDiPrima);
});

test("IST-683: i Nuovi impaginati dal report si controllano: senza niente da dire restano tali, con errori vanno nei Cambiati", async () => {
    const ambiente = reportPerInterventi();
    const avvio = require("../../plugin/reportIntegrita/avvio");
    const pulita = avvio.recordNuovoImpaginato({ "Scatto.CodiceGruppo": "3397537", idRec: 31 }, "21", avvio.COME_NUOVO_IMPAGINATO.singolo, "2026-12-31T09:00:00.000Z");
    const sporca = avvio.recordNuovoImpaginato({ "Scatto.CodiceGruppo": "1053978", idRec: 32 }, "22", avvio.COME_NUOVO_IMPAGINATO.singolo, "2026-12-31T09:00:00.000Z");
    ambiente.contenuto.recordNuoviRisolti.push(pulita, sporca);
    const fotoMancante = { label: "foto", difference: "foto mancante nel box: 1053978_1_AD.psd" };

    const aggiornate = await interventoSuiBox(ambiente,
        [boxRifatto(905, "3397537", 31, "21"), boxRifatto(906, "1053978", 32, "22")],
        avvio.COME_NUOVO_IMPAGINATO.singolo,
        { 906: [fotoMancante] });

    assert.strictEqual(aggiornate, 2);
    assert.deepStrictEqual(ambiente.fatti.riletture, ["3397537:31", "1053978:32"]);
    //Senza niente da dire: resta fra i Nuovi impaginati, non va fra i Risolti.
    assert.deepStrictEqual(ambiente.contenuto.recordNuoviRisolti, [pulita]);
    assert.deepStrictEqual(ambiente.contenuto.recordRisolti, []);
    //Con la foto mancante: nei Cambiati, alla pagina del box, con la sua segnalazione e il box nuovo.
    assert.deepStrictEqual(ambiente.contenuto.recordCambiati, [sporca]);
    assert.deepStrictEqual(sporca.preAnalisi.differenze, [fotoMancante]);
    assert.strictEqual(sporca.numeroPagina, "22");
    assert.strictEqual(sporca.elementoMappa.refId, 906);
    //In nessuno dei due casi la referenza torna fra i Nuovi.
    const lista = [
        { recordInTracciato: { StatoSelezione: 1, "Scatto.CodiceGruppo": "3397537", idRec: 31 } },
        { recordInTracciato: { StatoSelezione: 1, "Scatto.CodiceGruppo": "1053978", idRec: 32 } }
    ];
    assert.deepStrictEqual(ambiente.report._estraiNuoviDaLista(ambiente.contenuto, lista), []);
    assert.strictEqual(ambiente.fatti.salvataggi, 1);
    assert.strictEqual(ambiente.fatti.ridisegni, 1);
});

test("IST-640: senza report salvato, o con la scheda aperta dal report, non si ricontrolla e non si scrive niente", async () => {
    const senzaReport = reportPerInterventi({ aperto: false, salvato: false });
    assert.strictEqual(await interventoSuiBox(senzaReport, [boxRifatto(904, "5612157", 11)], "reimpaginaPagina"), 0);
    assert.strictEqual(senzaReport.fatti.letture, 1);
    assert.deepStrictEqual(senzaReport.fatti.riletture, []);
    assert.deepStrictEqual(senzaReport.fatti.file, []);
    assert.strictEqual(senzaReport.report._confrontoReportState, senzaReport.statoDiPrima);

    const dalReport = reportPerInterventi();
    dalReport.contenuto.recordCambiati.push(rigaDelReport("5612157", 11, [SEGNALAZIONE_FOTO("x")]));
    dalReport.report._schedaDalReport = { box: {} };
    assert.strictEqual(await interventoSuiBox(dalReport, [boxRifatto(905, "5612157", 11)], "reimpaginaPagina"), 0);
    assert.deepStrictEqual(dalReport.fatti.riletture, []);
    assert.strictEqual(dalReport.fatti.salvataggi, 0);
    assert.strictEqual(dalReport.contenuto.recordCambiati.length, 1);
});

test("IST-640: una riga gia' a posto alla nascita del report resta fra i Giusti; una risolta che torna con differenze torna nei Cambiati", async () => {
    const ambiente = reportPerInterventi();
    const giusta = rigaDelReport("2421798", 31, []);
    const risolta = rigaDelReport("7700112", 32, []);
    risolta.risolto = { come: "Scheda", quando: "2026-12-24T09:00:00.000Z", segnalazioni: [] };
    ambiente.contenuto.recordGiusti.push(giusta);
    ambiente.contenuto.recordRisolti.push(risolta);

    await interventoSuiBox(ambiente,
        [boxRifatto(906, "2421798", 31), boxRifatto(907, "7700112", 32)],
        "reimpaginaPagina",
        { 907: [SEGNALAZIONE_FOTO("Logo_BDP.psd")] });

    assert.deepStrictEqual(ambiente.contenuto.recordGiusti, [giusta]);
    assert.strictEqual(giusta.risolto, undefined);
    assert.deepStrictEqual(ambiente.contenuto.recordRisolti, []);
    assert.deepStrictEqual(ambiente.contenuto.recordCambiati, [risolta]);
    assert.strictEqual(risolta.risolto, undefined);
});

test("IST-640: un box senza riga nel report non si ricontrolla, ma la sua versione precedente entra fra i box da eliminare", async () => {
    const ambiente = reportPerInterventi();
    ambiente.report._aggiungiVersionePrecedenteTenuta = (codiceGruppo, idRec) => {
        ambiente.fatti.cloni++;
        return codiceGruppo === "9990001" && String(idRec) === "41";
    };

    assert.strictEqual(await interventoSuiBox(ambiente, [boxRifatto(908, "9990001", 41)], "reimpaginaPagina"), 0);
    assert.deepStrictEqual(ambiente.fatti.riletture, []);
    assert.strictEqual(ambiente.fatti.cloni, 1);
    assert.strictEqual(ambiente.fatti.salvataggi, 1);
    assert.strictEqual(ambiente.fatti.ridisegni, 1);
});

test("IST-640: le referenze fra i Risolti non sono Nuove", () => {
    const report = reportConCambiati([]);
    report._confrontoReportState.report.recordRisolti.push(CON_SEGNALAZIONE("5612157"));
    assert.deepStrictEqual(codiciNuovi(report, listaConCodici("5612157", "3865507")), ["3865507"]);
});
