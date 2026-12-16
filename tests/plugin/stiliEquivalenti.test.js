/*
 * TASK-35df25ed: gli stili equivalenti del plugin di agenzia nella scheda ref.
 *
 * Il BOX101 di Edro21 (format nuovo) compone la descrizione con 27_DES_descr_nome, 27_DES_descr_marca,
 * 27_DES_descr_tipo e 27_DES_descr_gr, mentre gli schemi delle descrizioni nominano gli stili dei box
 * vecchi (START$A.DES_descr_nome...). Nessuno stile del box era riconosciuto: si applicava il primo
 * schema con le regole valide, nascevano caselle vuote con gli stili vecchi (che il box riscritto dopo
 * il salvataggio avrebbe ricevuto) e la grammatura nascosta dall'esportazione non si riconosceva.
 * Con stiliEquivalenti un elemento dello schema accetta anche i suoi equivalenti, e le caselle che lo
 * schema aggiunge prendono lo stile del format del box.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const schedaRef = require("../../plugin/schedaRef.js");

const pluginEdro = JSON.parse(fs.readFileSync(
    path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceCustomPlugin.json"), "utf8"));
const SCHEMI_EDRO = pluginEdro.schemiDescrizioni;
const EQUIVALENTI_EDRO = schedaRef.normalizzaStiliEquivalenti(pluginEdro.stiliEquivalenti);

//Un membro di pluginMiddleware.js come e' scritto nel sorgente, come in schemaDescrizioniScheda.test.js.
function membroDelMiddleware(nome) {
    const testo = leggiFileDelPlugin("pluginMiddleware.js");
    const inizio = testo.indexOf("\n    " + nome + "(");
    assert.notStrictEqual(inizio, -1, nome + " non trovata in pluginMiddleware.js: il test va aggiornato");
    let livello = 0;
    for (let i = inizio; i < testo.length; i++) {
        if (testo[i] === "{") { livello++; }
        else if (testo[i] === "}") { livello--; if (livello === 0) { return testo.substring(inizio, i + 1); } }
    }
    assert.fail(nome + " non delimitata");
}

//getNameStileUniversale e getStiliEquivalenti veri, su una configurazione data.
function middlewareCon(configurazione) {
    const oggetto = new Function("return ({" + ["getNameStileUniversale", "getStiliEquivalenti"].map(membroDelMiddleware).join(",") + "});")();
    oggetto.callCustom = false;
    oggetto.customPluginDB = configurazione;
    return oggetto;
}

//La scheda legge gli equivalenti da pluginMiddleware: qui uno finto che da' quelli di Edro21.
function conIlMiddlewareDiEdro(fn) {
    const prima = global.pluginMiddleware;
    global.pluginMiddleware = { getStiliEquivalenti: () => pluginEdro.stiliEquivalenti };
    try {
        return fn();
    }
    finally {
        if (prima === undefined) {
            delete global.pluginMiddleware;
        }
        else {
            global.pluginMiddleware = prima;
        }
    }
}

const RECORD_SENZA_ESEMPIO = { nota_esempio: "" };
const tuttiValidi = () => true;

/* ---- la configurazione di Edro21 ---- */

test("Edro21 dichiara il 27_ di ogni stile degli schemi delle descrizioni", () => {
    const stiliDegliSchemi = [...new Set(SCHEMI_EDRO.flatMap(s => s.schema).map(e => schedaRef.elementoDelloSchema(e).nome))];
    assert.ok(stiliDegliSchemi.length > 0);
    stiliDegliSchemi.forEach(function (stile) {
        assert.deepStrictEqual(schedaRef.equivalentiDelloStile(stile, EQUIVALENTI_EDRO),
            //TASK-36599cf9: la seconda colonna e' il canale Benessity, che per il reparto usa lo stesso stile.
            ["27_" + stile.replace("DICITURA_Rep", "DIC_Rep")].concat([stile.startsWith("DES_") ? stile + "_BY" : "27_DIC_Rep"]), stile);
    });
});

/* ---- gli elementi dello schema ---- */

test("un elemento dello schema accetta i suoi equivalenti con la stessa regola", () => {
    assert.strictEqual(schedaRef.stileNelloSchema("27_DES_descr_nome", "START$A.DES_descr_nome", EQUIVALENTI_EDRO), true);
    assert.strictEqual(schedaRef.stileNelloSchema("27_DIC_Rep_33", "START$DICITURA_Rep", EQUIVALENTI_EDRO), true);
    assert.strictEqual(schedaRef.stileNelloSchema("27_DES_descr_marca", "START$A.DES_descr_nome", EQUIVALENTI_EDRO), false);
    //Lo stile degli schemi vale come prima.
    assert.strictEqual(schedaRef.stileNelloSchema("A.DES_descr_nome", "START$A.DES_descr_nome", EQUIVALENTI_EDRO), true);
    assert.strictEqual(schedaRef.stileNelloSchema("DES_descr_nome_SC", "START$A.DES_descr_nome", EQUIVALENTI_EDRO), true);
    //"Non contiene" vale solo se non contiene nessuno dei due.
    assert.strictEqual(schedaRef.stileNelloSchema("27_DES_descr_nome", "!IN$DES_descr_nome", EQUIVALENTI_EDRO), false);
    assert.strictEqual(schedaRef.stileNelloSchema("CPREZ_CampoOfferta_Descr2_boxetto", "!IN$DES_descr_nome", EQUIVALENTI_EDRO), true);
    //Senza equivalenti, com'era.
    assert.strictEqual(schedaRef.stileNelloSchema("27_DES_descr_nome", "START$A.DES_descr_nome", []), false);
    assert.strictEqual(schedaRef.stileNelloSchema("27_DES_descr_nome", "START$A.DES_descr_nome"), false);
});

test("la configurazione si ripulisce: voci senza stile o senza equivalenti non contano", () => {
    assert.deepStrictEqual(schedaRef.normalizzaStiliEquivalenti(null), []);
    assert.deepStrictEqual(schedaRef.normalizzaStiliEquivalenti([
        null, { stile: "", equivalenti: ["X"] }, { stile: "A", equivalenti: [] }, { stile: "B", equivalenti: [" "] },
        { stile: " C ", equivalenti: [" 27_C "] }
    ]), [{ stile: "C", equivalenti: ["27_C"] }]);
    assert.deepStrictEqual(schedaRef.equivalentiDelloStile("DES_descr_es", EQUIVALENTI_EDRO), ["27_DES_descr_es", "DES_descr_es_BY"]);
    assert.deepStrictEqual(schedaRef.equivalentiDelloStile("CPREZ_X", EQUIVALENTI_EDRO), []);
});

/* ---- la scelta dello schema ---- */

test("BOX101: gli stili 27_ scelgono lo schema come gli stili vecchi", () => {
    conIlMiddlewareDiEdro(function () {
        //Senza esempio vale lo schema con la grammatura, come per il box vecchio.
        assert.deepStrictEqual(schedaRef.schemaDellaDescrizione(["27_DES_descr_nome", "27_DES_descr_marca"], SCHEMI_EDRO, RECORD_SENZA_ESEMPIO, tuttiValidi).slice(-1),
            schedaRef.schemaDellaDescrizione(["A.DES_descr_nome", "A.DES_descr_marca"], SCHEMI_EDRO, RECORD_SENZA_ESEMPIO, tuttiValidi).slice(-1));
        //Con il reparto davanti, lo schema che comincia con DICITURA_Rep.
        const conReparto = schedaRef.schemaDellaDescrizione(["27_DIC_Rep_33", "27_DES_descr_nome", "27_DES_descr_marca"], SCHEMI_EDRO, RECORD_SENZA_ESEMPIO, tuttiValidi);
        assert.strictEqual(conReparto[0], "START$DICITURA_Rep");
        //Fuori posto fallisce ancora.
        assert.strictEqual(schedaRef.schemaDellaDescrizione(["27_DES_descr_marca", "27_DES_descr_nome"], SCHEMI_EDRO, RECORD_SENZA_ESEMPIO, tuttiValidi), null);
    });
});

test("BOX101: la grammatura nascosta dall'esportazione si trova per il suo elemento dello schema", () => {
    const nascosti = [{ stileServer: "27_DES_descr_gr_$Hidden", stile: "27_DES_descr_gr", contenuto: "500 g", mostrato: false }];
    conIlMiddlewareDiEdro(function () {
        assert.strictEqual(schedaRef.trattoNascostoDelloSchema(nascosti, "START$A.DES_descr_gr"), nascosti[0]);
        assert.strictEqual(schedaRef.trattoNascostoDelloSchema(nascosti, "START$A.DES_descr_tipo"), null);
    });
    //Senza configurazione, come prima: non si trova.
    assert.strictEqual(schedaRef.trattoNascostoDelloSchema(nascosti, "START$A.DES_descr_gr"), null);
});

/* ---- le caselle che lo schema aggiunge ---- */

test("il format del box: la colonna degli equivalenti se il box ne usa uno, altrimenti -1", () => {
    assert.strictEqual(schedaRef.formatoDelBox(["27_DES_descr_nome", "27_DES_descr_marca"], EQUIVALENTI_EDRO), 0);
    assert.strictEqual(schedaRef.formatoDelBox(["CPREZ_CampoOfferta_Descr2_boxetto", "27_DIC_Rep_33"], EQUIVALENTI_EDRO), 0);
    assert.strictEqual(schedaRef.formatoDelBox(["A.DES_descr_nome", "DES_descr_marca_SC"], EQUIVALENTI_EDRO), -1);
    //TASK-36599cf9: il BOX1_BY e' la seconda colonna, anche se comincia con lo stile di reparto, che e' di tutte e due.
    assert.strictEqual(schedaRef.formatoDelBox(["DES_descr_nome_BY", "DES_descr_marca_BY"], EQUIVALENTI_EDRO), 1);
    assert.strictEqual(schedaRef.formatoDelBox(["27_DIC_Rep_33", "DES_descr_nome_BY"], EQUIVALENTI_EDRO), 1);
    assert.strictEqual(schedaRef.formatoDelBox(["27_DIC_Rep_33", "27_DES_descr_nome"], EQUIVALENTI_EDRO), 0);
    assert.strictEqual(schedaRef.formatoDelBox(["27_DES_descr_nome"], []), -1);
    assert.strictEqual(schedaRef.formatoDelBox([], EQUIVALENTI_EDRO), -1);
});

test("la casella di un elemento assente prende lo stile del format del box", () => {
    assert.strictEqual(schedaRef.nomeDellaCasellaDelloSchema("START$A.DES_descr_tipo", "DES_descr_tipo", 0, EQUIVALENTI_EDRO), "27_DES_descr_tipo");
    assert.strictEqual(schedaRef.nomeDellaCasellaDelloSchema("START$A.DES_descr_tipo", "A.DES_descr_tipo", 0, EQUIVALENTI_EDRO), "27_DES_descr_tipo");
    //Box del format vecchio, o nessun equivalente: il nome di prima.
    assert.strictEqual(schedaRef.nomeDellaCasellaDelloSchema("START$A.DES_descr_tipo", "A.DES_descr_tipo", -1, EQUIVALENTI_EDRO), "A.DES_descr_tipo");
    assert.strictEqual(schedaRef.nomeDellaCasellaDelloSchema("START$DESCRIZIONE_TITOLO", "DESCRIZIONE_TITOLO", 0, EQUIVALENTI_EDRO), "DESCRIZIONE_TITOLO");
    assert.strictEqual(schedaRef.nomeDellaCasellaDelloSchema("START$A.DES_descr_tipo", "DES_descr_tipo", 1, EQUIVALENTI_EDRO), "DES_descr_tipo_BY");
    assert.strictEqual(schedaRef.nomeDellaCasellaDelloSchema("START$A.DES_descr_tipo", "DES_descr_tipo", 2, EQUIVALENTI_EDRO), "DES_descr_tipo");
});

test("la schermata da' alle caselle dello schema, in testa e in coda, il nome nel format del box", () => {
    const sorgente = leggiFileDelPlugin("schedaRef.js").replace(/\r/g, "");
    assert.ok(sorgente.includes("var formatoDelBox = me.formatoDelBox(trattiDelCampo.map(t => t.nome), equivalentiDegliStili);"));
    const usi = sorgente.split("me.nomeDellaCasellaDelloSchema(schemaTrovato[$k], nome_schema, formatoDelBox, equivalentiDegliStili)").length - 1;
    assert.strictEqual(usi, 2, "una volta per le caselle prima di un tratto, una per quelle in coda");
});

/* ---- la descrizione fondamentale ---- */

test("lo stile universale: i 27_ di Edro21 per la loro regola, un equivalente per quello che sostituisce", () => {
    const edro = middlewareCon(pluginEdro);
    assert.strictEqual(edro.getNameStileUniversale("27_DES_descr_nome").fondamentale, "descrizione1");
    assert.strictEqual(edro.getNameStileUniversale("27_DES_descr_gr").fondamentale, "descrizione4");
    assert.strictEqual(edro.getNameStileUniversale("A.DES_descr_marca_SC").fondamentale, "descrizione2");
    assert.strictEqual(edro.getNameStileUniversale("27_DES_descr_es"), null);
    assert.strictEqual(edro.getNameStileUniversale("27_DES_Descrizione"), null);

    //Un format i cui nomi non contengono la regola: vale l'equivalenza.
    const altro = middlewareCon({
        listaStiliUniversali: [{ nome: "DESCRIZIONE_TITOLO", rule: "IN$TITOLO", fondamentale: "descrizione1" }],
        stiliEquivalenti: [{ stile: "DESCRIZIONE_TITOLO", equivalenti: ["NUOVO_NOME"] }]
    });
    assert.strictEqual(altro.getNameStileUniversale("NUOVO_NOME").fondamentale, "descrizione1");
    assert.strictEqual(altro.getNameStileUniversale("G.NUOVO_NOME_SC").fondamentale, "descrizione1");
    assert.strictEqual(altro.getNameStileUniversale("ALTRO"), null);

    //Senza equivalenti, come prima.
    const senza = middlewareCon({ listaStiliUniversali: [{ nome: "DESCRIZIONE_TITOLO", rule: "IN$TITOLO", fondamentale: "descrizione1" }] });
    assert.strictEqual(senza.getNameStileUniversale("NUOVO_NOME"), null);
    assert.deepStrictEqual(senza.getStiliEquivalenti(), []);
    assert.strictEqual(senza.getNameStileUniversale(null), null);
});
