/*
 * L'esportazione verso Correggo allega a ogni box i dati della primaria del suo gruppo.
 *
 * Per ogni box il Plugin manda a Correggo i dati di una referenza (itemRefStringfied): da li' Correggo
 * prende i prezzi della colonna della finestra del prodotto, il peso e i reparti. La ricerca era
 * "StatoSelezione 1 e stesso codice, oppure stesso codice gruppo": bastava il codice gruppo e arrivava la
 * prima referenza del gruppo nella lista, anche non selezionata. Box Cesar in produzione: primaria 2864601
 * a 0,75, a Correggo e' arrivato 6365606 a 0,79. Ora arriva la primaria; un box con referenze del gruppo
 * nella lista ma senza primaria ferma l'esportazione prima di svuotare il volantino gia' esportato.
 *
 * I due membri di ficoProcess si prendono dal sorgente e girano su una lista e un documento finti; la
 * posizione del controllo nell'esportazione si verifica sul sorgente.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const FICO = leggiFileDelPlugin("ficoProcess.js").replace(/\r/g, "");

/// Il testo di un membro di ficoProcess, da "    nome: function" alla sua graffa di chiusura.
function membro(nome) {
    const inizio = FICO.indexOf("\n    " + nome + ": function");
    assert.notStrictEqual(inizio, -1, nome + " non trovato: il test va aggiornato");
    return FICO.substring(inizio + 1, FICO.indexOf("\n    },\n", inizio) + "\n    }".length);
}

/// ficoProcess con i due membri veri; il DNA dei box lo legge la Utility finta dal box stesso.
function ficoProcess() {
    const corpo = ["recordDelBoxPerCorreggo", "boxSenzaPrimariaPerCorreggo"].map(membro).join(",\n");
    const Utility = { getDnaOfBox: (box) => box.dna };
    return new Function("Utility", "EsportazioneCorreggo", "return {\n" + corpo + "\n};")(Utility, require("../../plugin/esportazioneCorreggo"));
}

const record = (codice, gruppo, statoSelezione, prezzo) => ({
    recordInTracciato: { "Referenza.Codice": codice, "Scatto.CodiceGruppo": gruppo, "StatoSelezione": statoSelezione, "prezzo_promo": prezzo }
});

/// Un documento InDesign finto: pagine con il loro nome e i box (gruppi) con il loro DNA.
function documento(pagine) {
    const collezione = (elementi) => ({ length: elementi.length, item: (i) => elementi[i] });
    return {
        pages: collezione(pagine.map(p => ({ name: p.nome, groups: collezione(p.box.map(dna => ({ dna: dna }))) })))
    };
}

//Il gruppo del box Cesar, con la referenza paté prima della primaria nella lista.
const CESAR = "2864601,3383920,6365606";
const LISTA = [
    record("6365606", CESAR, 2, "0.79"),
    record("2864601", CESAR, 1, "0.75"),
    record("3383920", CESAR, 2, "0.75"),
    record("3163613", "3163613", 1, "2.88"),
    //Un singolo senza stato di selezione: capita, e non deve fermare niente.
    record("4400001", "4400001", undefined, "3.10"),
    record("7000001", "7000001,7000002", 3, "1.00"),
    record("7000002", "7000001,7000002", 0, "1.10")
];

/* ---- quale referenza si allega ---- */

test("in un box di gruppo si allega la primaria, anche se un'altra referenza del gruppo viene prima nella lista", () => {
    const scelto = ficoProcess().recordDelBoxPerCorreggo(LISTA, { codice: "6365606", codice_gruppo: CESAR });

    assert.strictEqual(scelto.recordInTracciato["Referenza.Codice"], "2864601");
    assert.strictEqual(scelto.recordInTracciato["prezzo_promo"], "0.75");
});

test("un box singolo allega la sua referenza", () => {
    const scelto = ficoProcess().recordDelBoxPerCorreggo(LISTA, { codice: "3163613", codice_gruppo: "3163613" });

    assert.strictEqual(scelto.recordInTracciato["Referenza.Codice"], "3163613");
});

test("un box singolo senza stato di selezione allega comunque la sua referenza", () => {
    const scelto = ficoProcess().recordDelBoxPerCorreggo(LISTA, { codice: "4400001", codice_gruppo: "4400001" });

    assert.strictEqual(scelto.recordInTracciato["Referenza.Codice"], "4400001");
    assert.strictEqual(scelto.recordInTracciato["prezzo_promo"], "3.10");
});

test("un gruppo senza primaria non allega niente", () => {
    assert.strictEqual(ficoProcess().recordDelBoxPerCorreggo(LISTA, { codice: "7000001", codice_gruppo: "7000001,7000002" }), null);
});

/* ---- i box che fermano l'esportazione ---- */

test("solo i box di gruppo senza primaria fermano l'esportazione, con pagina e gruppo; i singoli no", () => {
    const doc = documento([
        { nome: "5", box: [{ codice: "3163613", codice_gruppo: "3163613" }, null, { codice: "4400001", codice_gruppo: "4400001" }] },
        { nome: "12", box: [{ codice: "2864601", codice_gruppo: CESAR }, { codice: "7000001", codice_gruppo: "7000001,7000002" }] }
    ]);

    assert.deepStrictEqual(ficoProcess().boxSenzaPrimariaPerCorreggo(doc, LISTA), [{ pagina: "12", gruppo: "7000001,7000002" }]);
});

test("un box il cui gruppo non e' piu' nella lista non ferma l'esportazione: viene saltato come prima", () => {
    const doc = documento([{ nome: "3", box: [{ codice: "9999999", codice_gruppo: "9999999,9999998" }] }]);

    assert.deepStrictEqual(ficoProcess().boxSenzaPrimariaPerCorreggo(doc, LISTA), []);
});

test("con tutte le primarie al loro posto non si ferma niente", () => {
    const doc = documento([{ nome: "12", box: [{ codice: "2864601", codice_gruppo: CESAR }, { codice: "3163613", codice_gruppo: "3163613" }] }]);

    assert.deepStrictEqual(ficoProcess().boxSenzaPrimariaPerCorreggo(doc, LISTA), []);
});

//TASK-0dd7fb81: con il campo Pagine, contano solo i box delle pagine che si esportano.
test("con le pagine scelte, un box senza primaria fuori da quelle pagine non ferma l'esportazione", () => {
    const doc = documento([
        { nome: "5", box: [{ codice: "3163613", codice_gruppo: "3163613" }] },
        { nome: "12", box: [{ codice: "7000001", codice_gruppo: "7000001,7000002" }] }
    ]);

    assert.deepStrictEqual(ficoProcess().boxSenzaPrimariaPerCorreggo(doc, LISTA, ["5"]), []);
    assert.deepStrictEqual(ficoProcess().boxSenzaPrimariaPerCorreggo(doc, LISTA, ["5", "12"]), [{ pagina: "12", gruppo: "7000001,7000002" }]);
});

//I20-1316: i box di una pagina nascosta non si esportano: senza primaria non fermano niente.
test("un box senza primaria su una pagina nascosta non ferma l'esportazione", () => {
    const doc = documento([
        { nome: "5", box: [{ codice: "3163613", codice_gruppo: "3163613" }] },
        { nome: "12", box: [{ codice: "7000001", codice_gruppo: "7000001,7000002" }] }
    ]);

    assert.deepStrictEqual(ficoProcess().boxSenzaPrimariaPerCorreggo(doc, LISTA, null, ["12"]), []);
    assert.deepStrictEqual(ficoProcess().boxSenzaPrimariaPerCorreggo(doc, LISTA, null, ["5"]), [{ pagina: "12", gruppo: "7000001,7000002" }]);
    assert.deepStrictEqual(ficoProcess().boxSenzaPrimariaPerCorreggo(doc, LISTA, null, []), [{ pagina: "12", gruppo: "7000001,7000002" }]);
});

/* ---- l'esportazione ---- */

test("l'esportazione verso Correggo si ferma prima di svuotare il volantino gia' esportato e usa la stessa regola", () => {
    const inizio = FICO.indexOf("processCorreggoExport: async function");
    const esportazione = FICO.substring(inizio, FICO.indexOf('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/', inizio) + 200);
    //TASK-0dd7fb81: con in piu' le pagine scelte nel campo Pagine (null: tutte).
    //I20-1316: e le pagine nascoste, i cui box non si esportano.
    const controllo = esportazione.indexOf("ficoProcess.boxSenzaPrimariaPerCorreggo(app.activeDocument, listaKit.records, pagineScelte, pagineNascoste)");
    const blocco = esportazione.indexOf('messaggioUtente("Code FIP-19 Esportazione verso Correggo bloccata');
    const svuota = esportazione.indexOf('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/');

    assert.ok(controllo > 0, "manca il controllo dei box senza primaria");
    assert.ok(controllo < blocco && blocco < svuota, "il blocco va prima dello svuotamento");
    assert.ok(esportazione.includes("let objItem = ficoProcess.recordDelBoxPerCorreggo(file.records, dna);"),
        "il record del box va preso con recordDelBoxPerCorreggo");
    assert.ok(!esportazione.includes('|| el.recordInTracciato["Scatto.CodiceGruppo"] == dna.codice_gruppo);'),
        "la ricerca di prima, col solo codice gruppo, non c'e' piu'");
});
