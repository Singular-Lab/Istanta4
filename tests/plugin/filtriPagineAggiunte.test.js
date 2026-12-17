/*
 * TASK-11da31cc: il Menabo' dei filtri e le pagine aggiunte al documento.
 *
 * Prova dell'operatore del 10/12: con il Menabo' aperto ha aggiunto dal pannello Pagine di InDesign una
 * pagina in 15; il pulsante della 15 apriva i filtri della 16, perche' la griglia teneva le pagine di
 * prima. Decisioni dell'operatore: con una pagina aggiunta i filtri seguono la loro pagina (quelli della
 * 16 passano alla 17); con pagine eliminate o spostate restano sul loro numero. La griglia si ridisegna
 * da sola quando le pagine cambiano.
 *
 * filtri.js ed events.js si caricano sotto Node con indesign (e i moduli di events.js) vuoti.
 *
 * Esecuzione: node --test tests/plugin/filtriPagineAggiunte.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    if (richiesta === "indesign") {
        return {};
    }
    return caricaOriginale.apply(this, arguments);
};
let filtri;
try {
    filtri = require("../../plugin/filtri.js");
}
finally {
    Module._load = caricaOriginale;
}

const MODULI_VUOTI = new Set(["indesign", "./XMLHttpRequestClient", "./utility", "./schedaRef", "./logger", "./versionePrecedente"]);
Module._load = function (richiesta) {
    if (MODULI_VUOTI.has(richiesta)) {
        return {};
    }
    return caricaOriginale.apply(this, arguments);
};
let InddEvents;
try {
    InddEvents = require("../../plugin/events.js");
}
finally {
    Module._load = caricaOriginale;
}

function sorgente(file) {
    return leggiFileDelPlugin(file).replace(/\r/g, "");
}

/// Le pagine di un documento: id e nome; ids nell'ordine, i nomi 1..n.
function pagine(ids) {
    return ids.map((id, i) => ({ id: id, name: String(i + 1) }));
}

function voce(pagina, criteri) {
    return { pagina: String(pagina), filtri: criteri ? [{ limite: 0, criteri: criteri }] : [], active: true, blocco: false, limite: 0, ordine: criteri ? 1 : 999 };
}

/// Documento di 40 pagine, id 101..140.
const QUARANTA = Array.from({ length: 40 }, (_, i) => 101 + i);

function fileFiltri(voci, idsRegistrati, documento = "volantino.indd") {
    const obj = { source: voci };
    if (idsRegistrati) {
        obj.pagineDocumenti = { [documento]: idsRegistrati.slice() };
    }
    return obj;
}

function filtroDi(obj, pagina) {
    const trovata = obj.source.find(v => v.pagina === String(pagina));
    return trovata && trovata.filtri.length > 0 ? trovata.filtri[0].criteri[0].valore : null;
}

test("numeroDopoInserimento: le voci dalla pagina inserita in poi scalano", () => {
    assert.strictEqual(filtri.numeroDopoInserimento(14, [15]), 14);
    assert.strictEqual(filtri.numeroDopoInserimento(15, [15]), 16);
    assert.strictEqual(filtri.numeroDopoInserimento(16, [15]), 17);
    //Due pagine vicine inserite in 15 e 16.
    assert.strictEqual(filtri.numeroDopoInserimento(15, [15, 16]), 17);
    //Due pagine lontane: la vecchia 19 passa dopo la 15 nuova (20) e la 20 nuova (21).
    assert.strictEqual(filtri.numeroDopoInserimento(18, [20, 15]), 19);
    assert.strictEqual(filtri.numeroDopoInserimento(19, [15, 20]), 21);
});

test("pagina aggiunta in 15: i filtri della 16 passano alla 17, la 15 nuova non ne ha", () => {
    const obj = fileFiltri([voce(14, [{ chiave: "c", valore: "quattordici" }]), voce(15, [{ chiave: "c", valore: "quindici" }]), voce(16, [{ chiave: "c", valore: "sedici" }])], QUARANTA);
    const dopo = QUARANTA.slice(0, 14).concat([999]).concat(QUARANTA.slice(14));

    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo));

    assert.strictEqual(esito.cambiato, true);
    assert.deepStrictEqual(esito.inserite, [15]);
    assert.strictEqual(filtroDi(obj, 14), "quattordici");
    assert.strictEqual(filtroDi(obj, 15), null);
    assert.strictEqual(filtroDi(obj, 16), "quindici");
    assert.strictEqual(filtroDi(obj, 17), "sedici");
    assert.strictEqual(esito.messaggio, "Pagina aggiunta in 15: i filtri dalla pagina 15 in poi sono scalati di una pagina.");
    //Il registro ha le pagine di adesso: un secondo allineamento non sposta niente.
    assert.deepStrictEqual(obj.pagineDocumenti["volantino.indd"], dopo);
    const ancora = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo));
    assert.strictEqual(ancora.cambiato, false);
    assert.strictEqual(filtroDi(obj, 17), "sedici");
});

test("pagina aggiunta in fondo: niente scala", () => {
    const obj = fileFiltri([voce(40, [{ chiave: "c", valore: "quaranta" }])], QUARANTA);
    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(QUARANTA.concat([999])));
    assert.strictEqual(esito.spostate, 0);
    assert.strictEqual(esito.messaggio, null);
    assert.strictEqual(filtroDi(obj, 40), "quaranta");
});

test("una voce oltre la fine del documento scala anche lei", () => {
    //39 pagine con la voce 40 rimasta da un'eliminazione.
    const trentanove = QUARANTA.slice(0, 39);
    const obj = fileFiltri([voce(39, [{ chiave: "c", valore: "trentanove" }]), voce(40, [{ chiave: "c", valore: "quaranta" }])], trentanove);
    const dopo = trentanove.slice(0, 14).concat([999]).concat(trentanove.slice(14));

    filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo));

    assert.strictEqual(filtroDi(obj, 40), "trentanove");
    assert.strictEqual(filtroDi(obj, 41), "quaranta");
});

/*
 * TASK-d8441296: anche le pagine eliminate e spostate si portano dietro i filtri (decisione dell'operatore
 * del 17/12, al posto di quella del 10/12). Pagina eliminata senza filtri: si toglie e basta; con filtri:
 * si chiede; con filtri pilota (la pagina dopo e' libera): si chiede e, confermando, passano alla dopo.
 */

/// Le pagine di QUARANTA senza quelle in posizione (da 1) indicate.
function senzaPagine(...numeri) {
    return QUARANTA.filter((_, i) => numeri.indexOf(i + 1) < 0);
}

test("pagina eliminata senza filtri: niente domanda, i filtri dopo scalano indietro", () => {
    const obj = fileFiltri([voce(15), voce(16, [{ chiave: "c", valore: "sedici" }]), voce(25, [{ chiave: "c", valore: "venticinque" }])], QUARANTA);
    const dopo = senzaPagine(15);

    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo));

    assert.strictEqual(esito.daConfermare, false);
    assert.strictEqual(esito.cambiato, true);
    assert.strictEqual(filtroDi(obj, 15), "sedici");
    assert.strictEqual(filtroDi(obj, 24), "venticinque");
    assert.strictEqual(obj.source.filter(v => v.pagina === "15").length, 1);
    assert.strictEqual(esito.messaggio, "Pagina 15 eliminata: i filtri delle pagine seguenti sono scalati indietro.");
    assert.deepStrictEqual(obj.pagineDocumenti["volantino.indd"], dopo);
});

test("pagina aggiunta e poi eliminata: i filtri tornano sulla loro pagina", () => {
    const obj = fileFiltri([voce(16, [{ chiave: "c", valore: "sedici" }])], QUARANTA);
    const conAggiunta = QUARANTA.slice(0, 14).concat([999]).concat(QUARANTA.slice(14));
    filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(conAggiunta));
    assert.strictEqual(filtroDi(obj, 17), "sedici");

    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(QUARANTA));

    assert.strictEqual(esito.daConfermare, false);
    assert.strictEqual(filtroDi(obj, 16), "sedici");
    assert.strictEqual(filtroDi(obj, 17), null);
});

test("pagina eliminata con filtri: si chiede, e con Conferma i suoi filtri si eliminano", () => {
    const voci = () => [voce(20, [{ chiave: "c", valore: "venti" }]), voce(21, [{ chiave: "c", valore: "ventuno" }]), voce(25, [{ chiave: "c", valore: "venticinque" }]), voce(40, [{ chiave: "c", valore: "quaranta" }])];
    const obj = fileFiltri(voci(), QUARANTA);
    const dopo = senzaPagine(20);

    //Senza decisione non cambia niente, nemmeno il registro.
    const domanda = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo));
    assert.strictEqual(domanda.daConfermare, true);
    assert.strictEqual(domanda.cambiato, false);
    assert.deepStrictEqual(domanda.eliminateConFiltri, [{ numero: 20, pilota: false }]);
    assert.strictEqual(filtroDi(obj, 20), "venti");
    assert.deepStrictEqual(obj.pagineDocumenti["volantino.indd"], QUARANTA);

    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo), true);

    assert.strictEqual(esito.cambiato, true);
    assert.strictEqual(esito.eliminati, 1);
    assert.strictEqual(filtroDi(obj, 20), "ventuno");
    assert.strictEqual(filtroDi(obj, 24), "venticinque");
    //La voce oltre la fine scala anche lei.
    assert.strictEqual(filtroDi(obj, 39), "quaranta");
    assert.strictEqual(filtroDi(obj, 40), null);
    assert.ok(!obj.source.some(v => v.filtri.length > 0 && v.filtri[0].criteri[0].valore === "venti"));
    assert.strictEqual(esito.messaggio, "Pagina 20 eliminata: i filtri delle pagine seguenti sono scalati indietro. Eliminati i filtri della pagina 20.");
    assert.deepStrictEqual(obj.pagineDocumenti["volantino.indd"], dopo);
});

test("pagina eliminata con filtri e Annulla: i filtri restano sui loro numeri e non si chiede di nuovo", () => {
    const obj = fileFiltri([voce(20, [{ chiave: "c", valore: "venti" }]), voce(25, [{ chiave: "c", valore: "venticinque" }])], QUARANTA);
    const dopo = senzaPagine(20);

    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo), false);

    assert.strictEqual(esito.cambiato, true);
    assert.strictEqual(esito.spostate, 0);
    assert.strictEqual(filtroDi(obj, 20), "venti");
    assert.strictEqual(filtroDi(obj, 25), "venticinque");
    assert.deepStrictEqual(obj.pagineDocumenti["volantino.indd"], dopo);
    const ancora = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo));
    assert.strictEqual(ancora.daConfermare, false);
    assert.strictEqual(ancora.cambiato, false);
});

test("pagina eliminata con filtri pilota: con Conferma passano alla pagina dopo", () => {
    const obj = fileFiltri([voce(10, [{ chiave: "c", valore: "dieci" }]), voce(11), voce(12), voce(13, [{ chiave: "c", valore: "tredici" }])], QUARANTA);
    const dopo = senzaPagine(10);

    const domanda = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo));
    assert.deepStrictEqual(domanda.eliminateConFiltri, [{ numero: 10, pilota: true }]);

    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo), true);

    //La pagina che era la 11 ora e' la 10 e ha i filtri della 10 eliminata; la sua voce vuota non resta.
    assert.strictEqual(filtroDi(obj, 10), "dieci");
    assert.strictEqual(obj.source.filter(v => v.pagina === "10").length, 1);
    assert.strictEqual(filtroDi(obj, 11), null);
    assert.strictEqual(filtroDi(obj, 12), "tredici");
    assert.strictEqual(esito.eliminati, 0);
    assert.strictEqual(esito.messaggio, "Pagina 10 eliminata: i filtri delle pagine seguenti sono scalati indietro. I filtri della pagina 10 sono passati alla pagina dopo.");
});

test("non e' pilota se la pagina dopo ha filtri suoi o un blocco, o se non c'e'", () => {
    const conBlocco = voce(11);
    conBlocco.blocco = true;
    const bloccata = fileFiltri([voce(10, [{ chiave: "c", valore: "dieci" }]), conBlocco], QUARANTA);
    assert.deepStrictEqual(filtri.allineaFiltriAllePagine(bloccata, "volantino.indd", pagine(senzaPagine(10))).eliminateConFiltri, [{ numero: 10, pilota: false }]);

    const conFiltri = fileFiltri([voce(10, [{ chiave: "c", valore: "dieci" }]), voce(11, [{ chiave: "c", valore: "undici" }])], QUARANTA);
    assert.deepStrictEqual(filtri.allineaFiltriAllePagine(conFiltri, "volantino.indd", pagine(senzaPagine(10))).eliminateConFiltri, [{ numero: 10, pilota: false }]);

    const ultima = fileFiltri([voce(40, [{ chiave: "c", valore: "quaranta" }])], QUARANTA);
    assert.deepStrictEqual(filtri.allineaFiltriAllePagine(ultima, "volantino.indd", pagine(senzaPagine(40))).eliminateConFiltri, [{ numero: 40, pilota: false }]);
});

test("piu' pagine eliminate insieme: una domanda sola, e le pagine dopo scalano di tutte", () => {
    //La 21 ha filtri suoi: i filtri della 20 non sono pilota.
    const obj = fileFiltri([voce(20, [{ chiave: "c", valore: "venti" }]), voce(21, [{ chiave: "c", valore: "ventuno" }]), voce(22, [{ chiave: "c", valore: "ventidue" }]), voce(23, [{ chiave: "c", valore: "ventitre" }]), voce(30, [{ chiave: "c", valore: "trenta" }])], QUARANTA);
    const dopo = senzaPagine(20, 22);

    const domanda = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo));
    assert.deepStrictEqual(domanda.eliminateConFiltri, [{ numero: 20, pilota: false }, { numero: 22, pilota: false }]);

    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo), true);
    assert.strictEqual(esito.eliminati, 2);
    assert.strictEqual(filtroDi(obj, 20), "ventuno");
    assert.strictEqual(filtroDi(obj, 21), "ventitre");
    assert.strictEqual(filtroDi(obj, 28), "trenta");
    assert.strictEqual(esito.messaggio, "Pagine eliminate (20, 22): i filtri delle pagine seguenti sono scalati indietro. Eliminati i filtri delle pagine 20, 22.");
});

test("pagina bloccata eliminata: niente domanda, il blocco sparisce", () => {
    const bloccata = voce(15);
    bloccata.blocco = true;
    const obj = fileFiltri([bloccata, voce(16, [{ chiave: "c", valore: "sedici" }])], QUARANTA);

    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(senzaPagine(15)));

    assert.strictEqual(esito.daConfermare, false);
    assert.strictEqual(filtroDi(obj, 15), "sedici");
    assert.ok(!obj.source.some(v => v.blocco));
});

test("pagina spostata: ogni pagina si porta dietro i suoi filtri", () => {
    const obj = fileFiltri([voce(5, [{ chiave: "c", valore: "cinque" }]), voce(6, [{ chiave: "c", valore: "sei" }]), voce(9, [{ chiave: "c", valore: "nove" }]), voce(41, [{ chiave: "c", valore: "oltre" }])], QUARANTA);
    //La pagina 5 spostata in posizione 8: la 6, 7 e 8 di prima diventano 5, 6 e 7.
    const dopo = QUARANTA.slice();
    dopo.splice(4, 1);
    dopo.splice(7, 0, QUARANTA[4]);

    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo));

    assert.strictEqual(filtroDi(obj, 8), "cinque");
    assert.strictEqual(filtroDi(obj, 5), "sei");
    assert.strictEqual(filtroDi(obj, 9), "nove");
    //Oltre la fine resta dov'e'.
    assert.strictEqual(filtroDi(obj, 41), "oltre");
    assert.strictEqual(esito.spostate, 2);
    assert.strictEqual(esito.messaggio, "Pagine spostate: i filtri hanno seguito le loro pagine.");
});

test("pagine aggiunte ed eliminate insieme: i filtri restano sui numeri, con un avviso", () => {
    const obj = fileFiltri([voce(20, [{ chiave: "c", valore: "venti" }])], QUARANTA);
    const dopo = senzaPagine(10).concat([999]);

    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", pagine(dopo));

    assert.strictEqual(esito.spostate, 0);
    assert.strictEqual(filtroDi(obj, 20), "venti");
    assert.match(esito.messaggio, /in piu' modi insieme/);
    assert.deepStrictEqual(obj.pagineDocumenti["volantino.indd"], dopo);
});

test("la domanda dice quali pagine e cosa succede ai loro filtri", () => {
    assert.strictEqual(filtri.domandaEliminazione([{ numero: 20, pilota: false }]),
        "Hai eliminato la pagina 20, che aveva dei filtri. Con Conferma i filtri della pagina 20 si eliminano. I filtri delle pagine seguenti scalano indietro. Con Annulla tutti i filtri restano sui loro numeri di pagina.");
    assert.strictEqual(filtri.domandaEliminazione([{ numero: 10, pilota: true }, { numero: 20, pilota: false }]),
        "Hai eliminato le pagine 10, 20, che avevano dei filtri. Con Conferma i filtri della pagina 20 si eliminano. I filtri della pagina 10 valevano anche per le pagine seguenti: con Conferma passano alla pagina dopo. I filtri delle pagine seguenti scalano indietro. Con Annulla tutti i filtri restano sui loro numeri di pagina.");
});

/// Un documento in lavorazione finto, con le pagine di ids.
function documentoFinto(ids) {
    return { isValid: true, name: "volantino.indd", pages: { everyItem: () => ({ getElements: () => pagine(ids) }) } };
}

test("allineaAllePagineDelDocumento chiede una volta sola, poi applica la risposta e scrive il file", async () => {
    const file = fileFiltri([voce(20, [{ chiave: "c", valore: "venti" }]), voce(21, [{ chiave: "c", valore: "ventuno" }]), voce(25, [{ chiave: "c", valore: "venticinque" }])], QUARANTA);
    const salvati = [];
    const domande = [];
    let rispondi = null;
    const originali = { nome: filtri.getNomeFileFiltriJson };
    global.docInLavorazione = documentoFinto(senzaPagine(20));
    global.readFile = () => JSON.parse(JSON.stringify(file));
    global.Utility = { scriviFileDiLavoro: (nome, testo) => salvati.push(JSON.parse(testo)) };
    global.messaggioUtente = () => {};
    global.Modali = { confirm: (testo) => { domande.push(testo); return new Promise(r => { rispondi = r; }); } };
    filtri.getNomeFileFiltriJson = () => "Filtri.json";
    try {
        const prima = filtri.allineaAllePagineDelDocumento();
        //Mentre la domanda e' aperta un altro allineamento non chiede di nuovo.
        assert.strictEqual(await filtri.allineaAllePagineDelDocumento(), null);
        assert.strictEqual(domande.length, 1);
        rispondi(true);
        const esito = await prima;

        assert.strictEqual(esito.eliminati, 1);
        assert.strictEqual(salvati.length, 1);
        assert.strictEqual(filtroDi(salvati[0], 24), "venticinque");
        assert.strictEqual(filtroDi(salvati[0], 20), "ventuno");
        assert.strictEqual(filtri.decisioneEliminazioneInCorso, false);

        //Annulla: i filtri restano sui numeri, e il registro e' aggiornato.
        salvati.length = 0;
        const esitoAnnulla = filtri.allineaAllePagineDelDocumento();
        rispondi(false);
        await esitoAnnulla;
        assert.strictEqual(filtroDi(salvati[0], 20), "venti");
        assert.deepStrictEqual(salvati[0].pagineDocumenti["volantino.indd"], senzaPagine(20));

        //Documento cambiato mentre la domanda era aperta: non si scrive niente.
        salvati.length = 0;
        const esitoCambio = filtri.allineaAllePagineDelDocumento();
        global.docInLavorazione = documentoFinto(QUARANTA);
        rispondi(true);
        assert.strictEqual(await esitoCambio, null);
        assert.strictEqual(salvati.length, 0);
    }
    finally {
        filtri.getNomeFileFiltriJson = originali.nome;
        filtri.decisioneEliminazioneInCorso = false;
        delete global.docInLavorazione;
        delete global.readFile;
        delete global.Utility;
        delete global.messaggioUtente;
        delete global.Modali;
    }
});

test("events.js: una pagina spostata cambia l'ordine, nello stesso documento e con lo stesso numero", () => {
    const prima = { identita: "/promo/a.indd", ordine: [1, 2, 3, 4] };
    assert.strictEqual(InddEvents.ordinePagineCambiato(prima, "/promo/a.indd", [1, 3, 2, 4]), true);
    assert.strictEqual(InddEvents.ordinePagineCambiato(prima, "/promo/a.indd", [1, 2, 3, 4]), false);
    //Un altro documento, o un numero diverso (lo dice gia' il conteggio): no.
    assert.strictEqual(InddEvents.ordinePagineCambiato(prima, "/promo/b.indd", [4, 3, 2, 1]), false);
    assert.strictEqual(InddEvents.ordinePagineCambiato(prima, "/promo/a.indd", [1, 2, 3]), false);
    assert.strictEqual(InddEvents.ordinePagineCambiato(null, "/promo/a.indd", [1, 2]), false);
    assert.strictEqual(InddEvents.ordinePagineCambiato(prima, "/promo/a.indd", null), false);
    assert.deepStrictEqual(InddEvents.ordinePagine({ pages: { everyItem: () => ({ getElements: () => [{ id: 7 }, { id: 9 }] }) } }), [7, 9]);
    assert.strictEqual(InddEvents.ordinePagine({ get pages() { throw new Error("chiuso"); } }), null);
    assert.strictEqual(InddEvents.ordinePagine(null), null);
});

test("file senza registro, o di un altro documento: si registrano le pagine e niente si sposta", () => {
    const senza = fileFiltri([voce(15, [{ chiave: "c", valore: "quindici" }])], null);
    const esito = filtri.allineaFiltriAllePagine(senza, "volantino.indd", pagine(QUARANTA));
    assert.strictEqual(esito.cambiato, true);
    assert.strictEqual(esito.spostate, 0);
    assert.deepStrictEqual(senza.pagineDocumenti["volantino.indd"], QUARANTA);

    //Il registro di un altro documento non vale per questo: le sue pagine restano registrate a parte.
    const altro = fileFiltri([voce(15, [{ chiave: "c", valore: "quindici" }])], [1, 2, 3], "altro.indd");
    filtri.allineaFiltriAllePagine(altro, "volantino.indd", pagine(QUARANTA.concat([999])));
    assert.strictEqual(filtroDi(altro, 15), "quindici");
    assert.deepStrictEqual(altro.pagineDocumenti["altro.indd"], [1, 2, 3]);
});

test("nomi di pagina non numerici: niente scala", () => {
    const obj = fileFiltri([voce(2, [{ chiave: "c", valore: "due" }])], [1, 2]);
    const esito = filtri.allineaFiltriAllePagine(obj, "volantino.indd", [{ id: 1, name: "A1" }, { id: 9, name: "A2" }, { id: 2, name: "A3" }]);
    assert.strictEqual(esito.spostate, 0);
    assert.strictEqual(filtroDi(obj, 2), "due");
});

test("events.js: le pagine cambiano quando cambia il loro numero, non al primo giro", () => {
    assert.strictEqual(InddEvents.pagineCambiate(null, 40), false);
    assert.strictEqual(InddEvents.pagineCambiate(40, 40), false);
    assert.strictEqual(InddEvents.pagineCambiate(40, 41), true);
    assert.strictEqual(InddEvents.pagineCambiate(40, 39), true);
    assert.strictEqual(InddEvents.pagineCambiate(40, null), false);
    assert.strictEqual(InddEvents.numeroPagine({ pages: { length: 33 } }), 33);
    assert.strictEqual(InddEvents.numeroPagine(null), null);
    assert.strictEqual(InddEvents.numeroPagine({ get pages() { throw new Error("chiuso"); } }), null);
});

/*
 * TASK-d8441296: in produzione su Edro21, aprendo una lavorazione il Plugin restava su "Lettura filtri in
 * corso...". Il giro contava le pagine del documento nuovo contro il numero del documento di prima e
 * lanciava EVENT_PAGES_CHANGED. Il numero ora vale solo per il documento con la sua identita'.
 */
test("events.js: un altro documento con un altro numero di pagine non e' un cambio di pagine", () => {
    const vecchio = { identita: "/promo/vecchia.indd", numero: 12 };
    //Il caso della produzione: la lavorazione aperta ha 16 pagine, quella di prima 12.
    assert.strictEqual(InddEvents.pagineCambiateNelDocumento(vecchio, "/promo/nuova.indd", 16), false);
    //Stesso documento: una pagina aggiunta o tolta e' un cambio.
    assert.strictEqual(InddEvents.pagineCambiateNelDocumento(vecchio, "/promo/vecchia.indd", 13), true);
    assert.strictEqual(InddEvents.pagineCambiateNelDocumento(vecchio, "/promo/vecchia.indd", 11), true);
    assert.strictEqual(InddEvents.pagineCambiateNelDocumento(vecchio, "/promo/vecchia.indd", 12), false);
    //Primo giro, numero che non si legge, identita' mancante: nessun cambio.
    assert.strictEqual(InddEvents.pagineCambiateNelDocumento(null, "/promo/vecchia.indd", 13), false);
    assert.strictEqual(InddEvents.pagineCambiateNelDocumento(vecchio, "/promo/vecchia.indd", null), false);
    assert.strictEqual(InddEvents.pagineCambiateNelDocumento(vecchio, null, 13), false);
    //Un documento mai salvato si riconosce dal nome: vale lo stesso.
    const senzaTitolo = { identita: "non salvato:Senza titolo-1", numero: 1 };
    assert.strictEqual(InddEvents.pagineCambiateNelDocumento(senzaTitolo, "non salvato:Senza titolo-2", 4), false);
    assert.strictEqual(InddEvents.pagineCambiateNelDocumento(senzaTitolo, "non salvato:Senza titolo-1", 2), true);
});

test("il giro emette l'evento, indexNew ridisegna il Menabo' e allinea prima di impaginare", () => {
    const eventi = sorgente("events.js");
    assert.match(eventi, /EVENT_PAGES_CHANGED = "pagesChanged";/);
    //TASK-d8441296: identita' e pagine dallo stesso documento, letto una volta sola nel giro; il numero si
    //confronta e si ricorda insieme all'identita'.
    assert.match(eventi, /const documentoAttivo = app\.activeDocument;\s*var identita = await InddEvents\.identitaDocumento\(documentoAttivo\);/);
    assert.match(eventi, /let numeroPagine = InddEvents\.numeroPagine\(documentoAttivo\);\s*if \(InddEvents\.pagineCambiateNelDocumento\(me\.ultimoConteggioPagine, identita, numeroPagine\)\) \{\s*me\.fireEvent\(me\.EVENT_PAGES_CHANGED, \[numeroPagine\]\);\s*\}\s*if \(numeroPagine != null\) \{\s*me\.ultimoConteggioPagine = \{ identita: identita, numero: numeroPagine \};/);
    assert.doesNotMatch(eventi, /numeroPagine\(app\.activeDocument\)/);
    assert.doesNotMatch(eventi, /ultimoNumeroPagine/);
    //Al cambio di documento il confronto riparte.
    assert.match(eventi, /me\.lastActiveLibro=null;\s*me\.ultimoConteggioPagine=null;/);

    const index = sorgente("indexNew.js");
    assert.match(index, /indesignEvents\.addEventListener\(indesignEvents\.EVENT_PAGES_CHANGED, async function\(args\)\{\s*try \{\s*await filtriJs\.dopoCambioPagine\(\);/);
    assert.match(index, /await filtriJs\.allineaAllePagineDelDocumento\(\);\s*var filtriJson = readFile\(filtriJs\.getNomeFileFiltriJson\(\)\);/);

    const sorgenteFiltri = sorgente("filtri.js");
    assert.match(sorgenteFiltri, /await filtri\.allineaAllePagineDelDocumento\(\);\s*var ObjFiltri = readFile\(filtri\.getNomeFileFiltriJson\(\)\);/);
    //TASK-d8441296: i filtri di una pagina si aprono dopo l'allineamento; se i numeri sono cambiati si ridisegna.
    assert.match(sorgenteFiltri, /async apriFiltriPagina\(pagina, scrollTop = 0\) \{\s*let me = this;[\s\S]{0,400}?const allineamento = await filtri\.allineaAllePagineDelDocumento\(\);\s*if \(filtri\.pagineRinumerate\(allineamento\)\) \{[\s\S]{0,250}?await filtri\.visualizzaHomePageFiltri\(\);\s*return;/);
    //TASK-d8441296: anche lo spostamento lancia l'evento, letto ogni secondo dallo stesso documento.
    assert.match(eventi, /let ordinePagine = InddEvents\.ordinePagine\(documentoAttivo\);\s*if \(InddEvents\.ordinePagineCambiato\(me\.ultimoOrdinePagine, identita, ordinePagine\)\) \{\s*me\.fireEvent\(me\.EVENT_PAGES_CHANGED, \[numeroPagine\]\);/);
    assert.match(eventi, /me\.ultimoConteggioPagine=null;\s*me\.ultimoOrdinePagine=null;/);
    //Il pulsante apre il numero che porta scritto, non il nome che la pagina ha al momento del clic.
    assert.match(sorgenteFiltri, /const nomePagina = pagine\[i\]\.name;/);
    assert.match(sorgenteFiltri, /me1\.apriFiltriPagina\(nomePagina, scrollTop\);/);
    assert.doesNotMatch(sorgenteFiltri, /me1\.apriFiltriPagina\(pagine\[i\]\.name/);
});

test("dopoCambioPagine chiude la finestra di pagina solo se i filtri sono scalati, poi ridisegna", async () => {
    const chiamate = [];
    const originali = { allinea: filtri.allineaAllePagineDelDocumento, corpo: filtri.corpoFiltriAperto, visualizza: filtri.visualizzaHomePageFiltri, aperto: filtri.menaboAperto };
    global.Modali = { chiudiModal: () => chiamate.push("chiudi") };
    global.messaggioUtente = (testo) => chiamate.push("messaggio");
    filtri.corpoFiltriAperto = () => ({ length: 1 });
    filtri.visualizzaHomePageFiltri = async () => chiamate.push("ridisegna");
    filtri.menaboAperto = () => true;
    try {
        filtri.allineaAllePagineDelDocumento = () => ({ spostate: 3 });
        await filtri.dopoCambioPagine();
        assert.deepStrictEqual(chiamate, ["chiudi", "messaggio", "ridisegna"]);

        chiamate.length = 0;
        filtri.allineaAllePagineDelDocumento = () => ({ spostate: 0 });
        await filtri.dopoCambioPagine();
        assert.deepStrictEqual(chiamate, ["ridisegna"]);

        //TASK-d8441296: Menabo' chiuso: il file si allinea, la griglia no (si disegna all'apertura).
        chiamate.length = 0;
        let allineato = false;
        filtri.menaboAperto = () => false;
        filtri.allineaAllePagineDelDocumento = () => { allineato = true; return { spostate: 0 }; };
        await filtri.dopoCambioPagine();
        assert.strictEqual(allineato, true);
        assert.deepStrictEqual(chiamate, []);
    }
    finally {
        filtri.allineaAllePagineDelDocumento = originali.allinea;
        filtri.corpoFiltriAperto = originali.corpo;
        filtri.visualizzaHomePageFiltri = originali.visualizza;
        filtri.menaboAperto = originali.aperto;
        delete global.Modali;
        delete global.messaggioUtente;
    }
});

/// Un elemento con lo stile di openTab: display e contenitore.
function schedaConContenitore(display, displayContenitore) {
    return { style: { display: display }, parentNode: { style: { display: displayContenitore } } };
}

test("TASK-d8441296: menaboAperto guarda la scheda filtriTab e il suo contenitore", () => {
    const originale = global.document;
    try {
        let scheda = null;
        global.document = { getElementById: (id) => id === "filtriTab" ? scheda : null };
        scheda = schedaConContenitore("block", "block");
        assert.strictEqual(filtri.menaboAperto(), true);
        //Come la lascia openTab aprendo un'altra scheda.
        scheda = schedaConContenitore("none", "block");
        assert.strictEqual(filtri.menaboAperto(), false);
        scheda = schedaConContenitore("block", "none");
        assert.strictEqual(filtri.menaboAperto(), false);
        scheda = null;
        assert.strictEqual(filtri.menaboAperto(), false);
    }
    finally {
        if (originale === undefined) {
            delete global.document;
        }
        else {
            global.document = originale;
        }
    }
});

test("TASK-d8441296: la lettura dei filtri toglie sempre la scritta e riporta l'errore", async () => {
    const chiamate = [];
    const originale = filtri._disegnaHomePageFiltri;
    const erroreConsole = console.error;
    global.ficoProcess = { getTipoLavorazioneCorrente: () => 1 };
    global.hideLoading = () => chiamate.push("nascondi");
    global.messaggioUtente = (testo, tipo) => chiamate.push(tipo + ": " + testo);
    console.error = () => {};
    try {
        //Errore nel disegno: la scritta si toglie e l'errore va nel riquadro (e quindi nel log).
        filtri._disegnaHomePageFiltri = async () => { throw new TypeError("paginaFiltri is undefined"); };
        await filtri.visualizzaHomePageFiltri();
        assert.deepStrictEqual(chiamate, ["error: Code FLT-31 Menabo' dei filtri non letto: TypeError: paginaFiltri is undefined", "nascondi"]);

        //Disegno riuscito: nessun messaggio, la scritta si toglie come prima.
        chiamate.length = 0;
        filtri._disegnaHomePageFiltri = async () => chiamate.push("disegna");
        await filtri.visualizzaHomePageFiltri();
        assert.deepStrictEqual(chiamate, ["disegna", "nascondi"]);

        //Lavorazione che non e' un volantino: niente lettura e niente scritta, come prima.
        chiamate.length = 0;
        global.ficoProcess = { getTipoLavorazioneCorrente: () => 2 };
        await filtri.visualizzaHomePageFiltri();
        assert.deepStrictEqual(chiamate, []);
    }
    finally {
        filtri._disegnaHomePageFiltri = originale;
        console.error = erroreConsole;
        delete global.ficoProcess;
        delete global.hideLoading;
        delete global.messaggioUtente;
    }
});
