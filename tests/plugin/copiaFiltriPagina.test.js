/*
 * I20-1216: copia e incolla di tutti i filtri di una pagina del Menabo', e i prodotti sotto ogni filtro.
 *
 * Si copiava un criterio alla volta: per i jolly Coop, una pagina con tanti filtri di un codice
 * ciascuno, rifarli in un'altra promo voleva dire riscriverli tutti. Ora Copia filtri mette i filtri
 * della finestra nel localStorage del Plugin (che resta cambiando documento) e Incolla filtri li
 * aggiunge in coda a quelli della pagina aperta, anche di un'altra promo, senza salvare: si salva con
 * Conferma.
 *
 * Con tanti filtri simili non si capiva a quale prodotto corrispondesse ciascuno: sotto ogni filtro
 * c'erano i prodotti che trova, i primi tre in vista e gli altri dietro "+ altri N". Con la I20-1312
 * l'elenco sta nei riquadri delle icone (i) dei conteggi, diviso fra non impaginati e impaginati, con
 * le stesse righe.
 *
 * Le parti senza interfaccia si eseguono, con filtri.js caricato da un modulo indesign finto come in
 * ricercaTestoFiltri; quelle che costruiscono l'interfaccia con jQuery si controllano nel sorgente.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");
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

const sorgente = leggiFileDelPlugin("filtri.js").replace(/\r/g, "");
const indexHtml = leggiFileDelPlugin("index.html").replace(/\r/g, "");

function corpo(firma, fine) {
    const inizio = sorgente.indexOf(firma);
    assert.ok(inizio >= 0, "manca " + firma);
    return sorgente.substring(inizio, sorgente.indexOf(fine, inizio + firma.length));
}

/* ---- dati di prova ---- */

/// Un record della lista del kit: un singolo (codice referenza = codice gruppo) o un gruppo.
function record(codice, descrizione1, descrizione2, index, gruppo = null) {
    const r = {
        "Scatto.CodiceGruppo": codice,
        "Referenza.Codice": gruppo ? "R" + codice : codice,
        "Descrizioni.Descrizione1": descrizione1,
        "Descrizioni.Descrizione2": descrizione2
    };
    if (gruppo) {
        r.descrizione_gruppo = gruppo;
    }
    return { recordInTracciato: r, index: index };
}

/// I filtri di una pagina di jolly, uno per codice, come li legge la finestra.
function filtriJolly(quanti) {
    const elenco = [];
    for (let i = 0; i < quanti; i++) {
        elenco.push({ limite: 1, ordine: i + 1, criteri: [{ chiave: "Scatto.CodiceGruppo", operatore: "=", valore: String(9000 + i) }] });
    }
    return elenco;
}

/* ---- copia e incolla ---- */

test("i filtri copiati si incollano con gli stessi limiti, criteri e ordine", () => {
    const letti = [
        { limite: 3, ordine: 1, criteri: [{ chiave: "tema", operatore: "=", valore: "JOLLY" }, { chiave: "sigla_reparto", operatore: "!=", valore: "OF" }] },
        { limite: 0, ordine: 2, criteri: [{ chiave: "Scatto.CodiceGruppo", operatore: "=", valore: "9001||9002" }] }
    ];
    const testo = JSON.stringify(filtri.confezionaCopiaFiltri(letti, "2"));
    const incollati = filtri.filtriDaIncollare(testo);
    assert.deepStrictEqual(incollati, letti);
});

test("quindici jolly copiati tornano tutti, nell'ordine della finestra", () => {
    const letti = filtriJolly(15);
    const incollati = filtri.filtriDaIncollare(JSON.stringify(filtri.confezionaCopiaFiltri(letti, 2)));
    assert.strictEqual(incollati.length, 15);
    assert.deepStrictEqual(incollati.map(f => f.criteri[0].valore), letti.map(f => f.criteri[0].valore));
});

test("la copia ricorda la pagina di partenza, come testo", () => {
    assert.strictEqual(filtri.confezionaCopiaFiltri(filtriJolly(1), 4).pagina, "4");
    assert.strictEqual(filtri.confezionaCopiaFiltri(filtriJolly(1)).pagina, null);
});

test("la copia non porta con se' altro che limite, ordine e criteri", () => {
    const letti = [{ limite: 2, ordine: 1, extra: "x", criteri: [{ chiave: "tema", operatore: "=", valore: "SPRINT", interfaccia: "<div>" }] }];
    const copia = filtri.confezionaCopiaFiltri(letti, "1");
    assert.deepStrictEqual(copia.filtri, [{ limite: 2, ordine: 1, criteri: [{ chiave: "tema", operatore: "=", valore: "SPRINT" }] }]);
});

test("senza una copia, o con una copia rovinata, non c'e' niente da incollare", () => {
    assert.deepStrictEqual(filtri.filtriDaIncollare(null), []);
    assert.deepStrictEqual(filtri.filtriDaIncollare(""), []);
    assert.deepStrictEqual(filtri.filtriDaIncollare("{non e' json"), []);
    assert.deepStrictEqual(filtri.filtriDaIncollare("null"), []);
    assert.deepStrictEqual(filtri.filtriDaIncollare(JSON.stringify({ pagina: "1" })), []);
});

test("restano fuori i criteri senza chiave o senza operatore, e i filtri che restano vuoti", () => {
    const testo = JSON.stringify({
        filtri: [
            { limite: 1, ordine: 1, criteri: [{ chiave: "", operatore: "=", valore: "A" }, { chiave: "tema", operatore: null, valore: "B" }] },
            { limite: 2, ordine: 2, criteri: [{ chiave: "tema", operatore: "=", valore: "C" }, { chiave: "", operatore: "=", valore: "D" }] },
            null,
            { limite: 1, ordine: 3 }
        ]
    });
    assert.deepStrictEqual(filtri.filtriDaIncollare(testo), [{ limite: 2, ordine: 2, criteri: [{ chiave: "tema", operatore: "=", valore: "C" }] }]);
});

test("un limite che non e' un numero diventa 0, e un valore mancante diventa vuoto", () => {
    const testo = JSON.stringify({ filtri: [{ limite: null, criteri: [{ chiave: "tema", operatore: "=" }] }] });
    assert.deepStrictEqual(filtri.filtriDaIncollare(testo), [{ limite: 0, ordine: 1, criteri: [{ chiave: "tema", operatore: "=", valore: "" }] }]);
});

test("Copia filtri legge la finestra come la Conferma e salva nel localStorage del Plugin", () => {
    const copia = corpo("    copiaFiltri() {", "\n    async incollaFiltri() {");
    assert.match(copia, /const letti = this\.leggiFiltriFinestra\(\);/);
    assert.match(copia, /localStorage\.setItem\(filtri\.CHIAVE_COPIA_FILTRI, JSON\.stringify\(filtri\.confezionaCopiaFiltri\(letti,/);
    //Una finestra senza filtri non cancella quelli copiati prima.
    assert.ok(copia.indexOf("if (letti.length === 0) {") < copia.indexOf("localStorage.setItem("));
    assert.strictEqual(filtri.CHIAVE_COPIA_FILTRI, "filtriCopia");
});

test("Incolla filtri aggiunge in coda dalla strada dei filtri salvati, e non salva", () => {
    const incolla = corpo("    async incollaFiltri() {", "\n    righeProdottiFiltro(");
    //I20-1312: il testo copiato lo legge testoFiltriCopiati, come per Incolla filtro.
    assert.match(incolla, /filtri\.filtriDaIncollare\(filtri\.testoFiltriCopiati\(\)\)/);
    assert.match(incolla, /await this\.addNewFiltro\(filtro, corpoFiltri\);/);
    assert.match(incolla, /if \(!this\.corpoFiltriAncoraAperto\(corpoFiltri\)\) \{\s*return;\s*\}/);
    assert.match(incolla, /Modali\.popup\('Errore', 'Nessun filtro copiato da incollare\.'\);/);
    assert.doesNotMatch(incolla, /salvaFiltri|writeFileSync|\.empty\(\)/);
});

test("la Conferma legge i filtri da leggiFiltriFinestra, solo dalla finestra aperta", () => {
    const salva = corpo("    salvaFiltri(){", "\n    leggiFiltriFinestra() {");
    assert.match(salva, /const filtri_arr = this\.leggiFiltriFinestra\(\);/);
    const leggi = corpo("    leggiFiltriFinestra() {", "\n    getNomeFileFiltriJson(){");
    assert.match(leggi, /this\.corpoFiltriAperto\(\)\.children\('\.filtro'\)\.each\(function \(\) \{/);
    assert.match(leggi, /return filtri_arr;/);
});

test("Copia filtri e Incolla filtri stanno nelle Opzioni avanzate della finestra dei filtri", () => {
    const avanzate = indexHtml.substring(indexHtml.indexOf('<div id="advancedOptionsFiltro"'), indexHtml.indexOf('<img src="images/sbloccaPaginaGrande.png" id="lockIcon"'));
    assert.match(avanzate, /onclick="filtriJs\.copiaFiltri\(\)">Copia filtri<\/button>/);
    assert.match(avanzate, /onclick="filtriJs\.incollaFiltri\(\)">Incolla filtri<\/button>/);
});

test("la barra in basso resta di tre pulsanti, cosi' Conferma non esce dal pannello", () => {
    const inizio = indexHtml.indexOf('<div id="buttonsFiltri"');
    const barra = indexHtml.substring(inizio, indexHtml.indexOf("</div>", inizio));
    assert.deepStrictEqual(barra.match(/<button id="[^"]+"/g), ['<button id="addFiltro"', '<button id="blocca/sbloccaPagina"', '<button id="confermaFiltri"']);
});

//Al 25% la terza riga restava tagliata sotto le prime due (prova dell'operatore): serve un terzo della finestra.
test("con le Opzioni avanzate aperte le tre righe hanno il 33% e l'elenco dei filtri il 57%", () => {
    assert.match(indexHtml, /<div id="advancedOptionsFiltro" style="height: 33%;/);
    const pulsante = indexHtml.substring(indexHtml.indexOf('<button name="advancedOptionFiltro"'), indexHtml.indexOf(">Opzioni avanzate</button>"));
    assert.match(pulsante, /\$\('#lockIcon'\)\.css\('height', '67%'\);\s*\$\('#bodyFiltri'\)\.css\('height', '57%'\);/);
    //Chiuse, le altezze tornano quelle di prima.
    assert.match(pulsante, /\$\('#lockIcon'\)\.css\('height', '100%'\);\s*\$\('#bodyFiltri'\)\.css\('height', '90%'\);/);
});

/* ---- prodotti trovati dal filtro ---- */

test("un jolly mostra il suo prodotto, con codice e descrizione", () => {
    const righe = filtri.righeProdottiFiltro([record("9001", "Biscotti frollini", "500 g", 4)], []);
    assert.deepStrictEqual(righe, [{ codice: "9001", descrizione: "Biscotti frollini 500 g", impaginato: false, pagina: null }]);
    assert.strictEqual(filtri.testoProdottoFiltro(righe[0]), "9001: Biscotti frollini 500 g");
});

test("impaginati e non stanno insieme nell'ordine della lista, e gli impaginati dicono la pagina", () => {
    const impaginato = record("9002", "Pasta", null, 1);
    impaginato.paginaImpaginazione = "5";
    const righe = filtri.righeProdottiFiltro([record("9003", "Olio", "", 7), record("9001", "Caffe'", undefined, 0)], [impaginato]);
    assert.deepStrictEqual(righe.map(r => r.codice), ["9001", "9002", "9003"]);
    assert.strictEqual(filtri.testoProdottoFiltro(righe[1]), "9002: Pasta (pag. 5)");
    assert.strictEqual(filtri.testoProdottoFiltro(righe[2]), "9003: Olio");
});

test("un gruppo mostra la descrizione del gruppo, come i popup dei conteggi", () => {
    const gruppo = record("9001,9002", "Referenza singola", null, 0, { "Descrizioni.Descrizione1": "Yogurt assortiti", "Descrizioni.Descrizione2": "4 x 125 g" });
    assert.strictEqual(filtri.righeProdottiFiltro([gruppo], [])[0].descrizione, "Yogurt assortiti 4 x 125 g");
});

test("un impaginato senza pagina nota dice solo che e' impaginato", () => {
    const righe = filtri.righeProdottiFiltro([], [record("9001", "Riso", null, 0)]);
    assert.strictEqual(filtri.testoProdottoFiltro(righe[0]), "9001: Riso (impaginato)");
});

test("senza prodotti l'elenco e' vuoto", () => {
    assert.deepStrictEqual(filtri.righeProdottiFiltro([], []), []);
    assert.deepStrictEqual(filtri.righeProdottiFiltro(undefined, undefined), []);
});

/*
 * I20-1312: l'elenco sotto il filtro mescolava impaginati e non e allungava la finestra. Ora i prodotti
 * stanno nei riquadri delle icone (i) accanto ai conteggi: in quello di Elementi non impaginati i non
 * impaginati, in quello di Elementi impaginati gli impaginati, tutti, con le righe dell'elenco.
 *
 * Il riquadro si costruisce con un $ finto che ricorda classi, stile, attributi, testo e figli.
 */

/// Un elemento costruito dal $ finto.
function elementoFinto(html) {
    const el = {
        html: html, classi: [], stile: {}, attributi: {}, testo: null, figli: [], click: null,
        addClass(c) { this.classi.push(c); return this; },
        css(a, b) { if (typeof a === "string") { this.stile[a] = b; } else { Object.assign(this.stile, a); } return this; },
        attr(a, b) { this.attributi[a] = b; return this; },
        text(t) { this.testo = t; return this; },
        append(...figli) { this.figli.push(...figli); return this; },
        on(evento, fn) { if (evento === "click") { this.click = fn; } return this; }
    };
    el.html = (h) => { el.contenutoHtml = h; return el; };
    el.sorgente = html;
    return el;
}

/// Esegue fn con il $ e i Modali finti, e rimette quelli di prima.
function conElementiFinti(fn) {
    const salvati = { $: global.$, Modali: global.Modali };
    const aperti = [];
    global.$ = (html) => elementoFinto(html);
    global.Modali = { popup: (titolo, contenuto, misura) => aperti.push({ titolo, contenuto, misura }) };
    try {
        fn(aperti);
    }
    finally {
        Object.assign(global, salvati);
    }
}

/// Le righe di una ricerca: 9001 e 9003 non impaginati, 9002 impaginato a pagina 5, in ordine di lista.
function righeDiProva() {
    const impaginato = record("9002", "Pasta", null, 1);
    impaginato.paginaImpaginazione = "5";
    return filtri.righeProdottiFiltro([record("9003", "Olio", "", 7), record("9001", "Caffe'", undefined, 0)], [impaginato]);
}

test("I20-1312: i prodotti si dividono fra non impaginati e impaginati, nell'ordine della lista", () => {
    const righe = righeDiProva();
    assert.deepStrictEqual(filtri.righeDelGruppo(righe, false).map(r => r.codice), ["9001", "9003"]);
    assert.deepStrictEqual(filtri.righeDelGruppo(righe, true).map(r => r.codice), ["9002"]);
    assert.deepStrictEqual(filtri.righeDelGruppo(undefined, true), []);
});

test("I20-1312: il riquadro ha tutti i prodotti del gruppo, ognuno con la copia del codice e la riga dell'elenco", () => {
    conElementiFinti(() => {
        const righe = filtri.righeDelGruppo(righeDiProva(), false);
        const contenuto = filtri.contenutoProdottiFiltro(righe);
        assert.strictEqual(contenuto.figli.length, 2);
        contenuto.figli.forEach((riga, i) => {
            assert.deepStrictEqual(riga.classi, ["filtro-prodotto-riga"]);
            const [copia, testo] = riga.figli;
            assert.match(copia.sorgente, /images\/copyToClipBoard\.png/);
            assert.strictEqual(copia.attributi.title, "Copia il codice");
            assert.ok(typeof copia.click === "function");
            //La riga e' quella dell'elenco: una riga sola, i puntini, il testo intero nel suggerimento.
            assert.strictEqual(testo.testo, filtri.testoProdottoFiltro(righe[i]));
            assert.strictEqual(testo.attributi.title, testo.testo);
            assert.strictEqual(testo.stile.textOverflow, "ellipsis");
            assert.strictEqual(testo.stile.minWidth, "0");
        });
        assert.deepStrictEqual(contenuto.figli.map(r => r.figli[1].testo), ["9001: Caffe'", "9003: Olio"]);
    });
});

test("I20-1312: nel riquadro degli impaginati ogni riga dice la pagina", () => {
    conElementiFinti(() => {
        const contenuto = filtri.contenutoProdottiFiltro(filtri.righeDelGruppo(righeDiProva(), true));
        assert.deepStrictEqual(contenuto.figli.map(r => r.figli[1].testo), ["9002: Pasta (pag. 5)"]);
    });
});

test("I20-1312: un riquadro senza prodotti dice 'Nessun prodotto'", () => {
    conElementiFinti(() => {
        const contenuto = filtri.contenutoProdottiFiltro([]);
        assert.deepStrictEqual(contenuto.figli.map(f => f.testo), ["Nessun prodotto"]);
    });
});

test("I20-1312: l'icona (i) apre il riquadro col suo titolo e i prodotti del suo gruppo", () => {
    conElementiFinti((aperti) => {
        const icona = filtri.iconaProdottiFiltro("Elementi impaginati", filtri.righeDelGruppo(righeDiProva(), true));
        assert.strictEqual(icona.contenutoHtml, "&#9432;");
        icona.click();
        assert.strictEqual(aperti.length, 1);
        assert.strictEqual(aperti[0].titolo, "Elementi impaginati");
        assert.strictEqual(aperti[0].misura, "lg");
        assert.deepStrictEqual(aperti[0].contenuto.figli.map(r => r.figli[1].testo), ["9002: Pasta (pag. 5)"]);
    });
    //La copia scrive il codice del prodotto.
    const contenuto = corpo("    contenutoProdottiFiltro(righe) {", "\n    iconaProdottiFiltro(");
    assert.match(contenuto, /navigator\.clipboard\.writeText\(riga\.codice\)/);
});

test("I20-1312: la ricerca mette i prodotti nelle due icone (i), e sotto il filtro non c'e' piu' l'elenco", () => {
    const ricerca = corpo("    async ricercaFiltro(filtro){", "\n    async scorriFiltri(");
    assert.match(ricerca, /const righeProdotti = filtri\.righeProdottiFiltro\(risultati, risultatiImpaginati\);/);
    assert.match(ricerca, /\.filtro-info-label-trovati'\)\.prepend\(\s*filtri\.iconaProdottiFiltro\('Elementi non impaginati', filtri\.righeDelGruppo\(righeProdotti, false\)\)/);
    assert.match(ricerca, /\.filtro-info-label-impaginati'\)\.prepend\(\s*filtri\.iconaProdottiFiltro\('Elementi impaginati', filtri\.righeDelGruppo\(righeProdotti, true\)\)/);
    assert.doesNotMatch(ricerca, /mostraProdottiFiltro|Modali\.popup\('Risultati'|Modali\.popup\('Già impaginati:'/);
    const addNewFiltro = corpo("    async addNewFiltro(filtro = null, alternativeBody = null, hideButtonsForTracciato = false, hideNarrow = false) {", "\n    addCriterio(");
    assert.doesNotMatch(addNewFiltro, /addClass\('filtro-prodotti'\)/);
    assert.strictEqual(filtri.mostraProdottiFiltro, undefined);
    assert.strictEqual(filtri.etichettaAltriProdotti, undefined);
    assert.strictEqual(filtri.PRODOTTI_VISIBILI_FILTRO, undefined);
});

/*
 * I20-1227: aggiungendo un filtro senza compilarlo, sotto compariva la lista di tutti i prodotti (un
 * filtro senza criteri trova tutto). Ora i prodotti si vedono solo sotto un filtro compilato, con la
 * regola della Conferma: almeno un criterio con la chiave scelta. E le righe lunghe (i codici dei
 * gruppi) uscivano dal riquadro: ora ogni prodotto sta su una riga, con i puntini e il testo intero nel
 * suggerimento. Con la I20-1312 l'elenco sotto il filtro non c'e' piu': la regola del filtro compilato
 * decide i comandi della testata, e la riga si usa nei riquadri delle icone (i).
 */

test("I20-1227: un filtro e' compilato quando almeno un criterio ha la chiave scelta", () => {
    assert.strictEqual(filtri.filtroCompilato([]), false);
    assert.strictEqual(filtri.filtroCompilato(undefined), false);
    //Il filtro appena aggiunto: un criterio vuoto, senza chiave.
    assert.strictEqual(filtri.filtroCompilato([{ chiave: "", operatore: "=" }]), false);
    assert.strictEqual(filtri.filtroCompilato([{ chiave: undefined, operatore: undefined }]), false);
    assert.strictEqual(filtri.filtroCompilato([{ chiave: "Referenza.Codice", operatore: null }]), false);
    assert.strictEqual(filtri.filtroCompilato([{ chiave: "", operatore: "=" }, { chiave: "Referenza.Codice", operatore: "=" }]), true);
    assert.strictEqual(filtri.criterioCompilato("sigla_reparto", "IN"), true);
});

test("I20-1227: la Conferma salva i criteri con la stessa regola", () => {
    const leggi = corpo("    leggiFiltriFinestra() {", "\n    getNomeFileFiltriJson(){");
    assert.match(leggi, /if \(filtri\.criterioCompilato\(chiave, operatore\)\) \{/);
    assert.doesNotMatch(leggi, /if \(chiave && operatore!=null\)/);
});

test("I20-1227: ogni prodotto sta su una riga, con i puntini e il testo intero nel suggerimento", () => {
    assert.deepStrictEqual(filtri.STILE_RIGA_PRODOTTO_FILTRO, { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' });
    const riga = corpo("    rigaProdottoFiltro(riga) {", "\n    /// I20-1216: i prodotti che un filtro trova");
    assert.match(riga, /\.css\(filtri\.STILE_RIGA_PRODOTTO_FILTRO\)\.attr\('title', testo\)\.text\(testo\)/);
    //I20-1312: i riquadri delle icone (i) usano la stessa riga.
    const contenuto = corpo("    contenutoProdottiFiltro(righe) {", "\n    iconaProdottiFiltro(");
    assert.strictEqual((contenuto.match(/filtri\.rigaProdottoFiltro\(riga\)/g) || []).length, 1);
    assert.doesNotMatch(contenuto, /\.text\(filtri\.testoProdottoFiltro\(riga\)\)/);
});

/*
 * I20-1312: nella testata di ogni filtro l'icona di copia duplicava il filtro, e intanto confermava
 * tutta la pagina. Ora, come per i criteri, un filtro compilato ha Copia filtro (il solo filtro, da
 * incollare in un'altra pagina) e Duplica filtro, a parte, con l'icona duplicate.png: la copia va
 * subito sotto e si salva con Conferma. Un filtro non compilato, come quello nuovo di Aggiungi Filtro,
 * ha Incolla filtro: al suo posto vanno i filtri copiati.
 *
 * Le funzioni si eseguono con una finestra finta: un filtro e' un oggetto con il limite e i criteri, e
 * il $ finto sa solo quello che le funzioni del filtro gli chiedono.
 */

/// Un criterio della finestra, con i valori dei campi nascosti come li legge la Conferma.
function criterioFinto(chiave, operatore, valore) {
    return { criterio: { ".filtro-chiave-hidden": chiave, ".filtro-operatore": operatore, ".filtro-valore-hidden": valore } };
}

/// Il riquadro di un filtro: il limite nel campo numerico, i criteri, il corpo della finestra e i
/// comandi della testata, che ricordano icona, suggerimento e visibilita'.
function filtroFinto(limite, criteri, corpoFiltri = null) {
    const comando = () => ({
        attr(nome, valore) { this[nome] = valore; return this; },
        css(nome, valore) { this[nome] = valore; return this; }
    });
    return {
        limite: limite,
        criteri: criteri,
        corpoFiltri: corpoFiltri,
        tolto: false,
        copia: comando(),
        duplica: comando(),
        find(selettore) {
            if (selettore === 'input[type="number"]') {
                return { val: () => this.limite };
            }
            if (selettore === ".criterio") {
                return { each: (fn) => this.criteri.forEach(c => fn.call(c)) };
            }
            if (selettore === ".copia-filtro") {
                return this.copia;
            }
            if (selettore === ".duplica-filtro") {
                return this.duplica;
            }
            throw new Error("selettore inatteso: " + selettore);
        },
        parent() {
            return this.corpoFiltri != null && !this.tolto ? [this.corpoFiltri] : [];
        },
        remove() {
            this.tolto = true;
        }
    };
}

/// Esegue fn con $, localStorage, Modali e messaggioUtente finti, e rimette quelli di prima.
async function conFinestraFinta(fn, copiaDiPrima = null) {
    const salvati = { $: global.$, localStorage: global.localStorage, Modali: global.Modali, messaggioUtente: global.messaggioUtente };
    const memoria = new Map();
    if (copiaDiPrima != null) {
        memoria.set(filtri.CHIAVE_COPIA_FILTRI, copiaDiPrima);
    }
    const avvisi = [];
    const messaggi = [];
    global.$ = (x) => {
        if (x === "#dialogFiltri") {
            return { data: () => "2" };
        }
        if (x && x.criterio) {
            return { find: (selettore) => ({ val: () => x.criterio[selettore] }) };
        }
        throw new Error("$ inatteso: " + x);
    };
    global.localStorage = { getItem: (k) => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => memoria.set(k, String(v)) };
    global.Modali = { popup: (titolo, testo) => avvisi.push(testo) };
    global.messaggioUtente = (testo) => messaggi.push(testo);
    try {
        await fn({ memoria, avvisi, messaggi });
    }
    finally {
        Object.assign(global, salvati);
    }
}

test("I20-1312: un filtro si legge come lo salva la Conferma, e senza criteri non c'e'", async () => {
    await conFinestraFinta(() => {
        const filtro = filtroFinto("3", [criterioFinto("tema", "=", "JOLLY"), criterioFinto("", "=", "X"), criterioFinto("sigla_reparto", "!=", "OF")]);
        assert.deepStrictEqual(filtri.leggiFiltro(filtro, 4), {
            limite: 3,
            ordine: 4,
            criteri: [{ chiave: "tema", operatore: "=", valore: "JOLLY" }, { chiave: "sigla_reparto", operatore: "!=", valore: "OF" }]
        });
        assert.strictEqual(filtri.leggiFiltro(filtroFinto("1", [criterioFinto("", "=", "")])), null);
    });
});

test("I20-1312: Copia filtro mette fra i copiati solo quel filtro, e Incolla filtri lo ritrova", async () => {
    const copiaDiPrima = JSON.stringify(filtri.confezionaCopiaFiltri(filtriJolly(15), "7"));
    await conFinestraFinta(({ memoria, avvisi, messaggi }) => {
        filtri.copiaFiltro(filtroFinto("1", [criterioFinto("Scatto.CodiceGruppo", "=", "4058997")]));
        assert.deepStrictEqual(avvisi, []);
        assert.deepStrictEqual(messaggi, ["Copiato 1 filtro"]);
        assert.deepStrictEqual(filtri.filtriDaIncollare(memoria.get(filtri.CHIAVE_COPIA_FILTRI)), [
            { limite: 1, ordine: 1, criteri: [{ chiave: "Scatto.CodiceGruppo", operatore: "=", valore: "4058997" }] }
        ]);
        assert.strictEqual(JSON.parse(memoria.get(filtri.CHIAVE_COPIA_FILTRI)).pagina, "2");
    }, copiaDiPrima);
});

test("I20-1312: Copia filtro su un filtro senza criteri avvisa e lascia la copia di prima", async () => {
    const copiaDiPrima = JSON.stringify(filtri.confezionaCopiaFiltri(filtriJolly(3), "7"));
    await conFinestraFinta(({ memoria, avvisi, messaggi }) => {
        filtri.copiaFiltro(filtroFinto("0", [criterioFinto("", "=", "")]));
        assert.deepStrictEqual(avvisi, ["Nessun criterio da copiare: il filtro non ha una chiave scelta."]);
        assert.deepStrictEqual(messaggi, []);
        assert.strictEqual(memoria.get(filtri.CHIAVE_COPIA_FILTRI), copiaDiPrima);
    }, copiaDiPrima);
});

/// Esegue duplicaFiltro con la finestra finta e addNewFiltro sostituito: restituisce i filtri passati
/// ad addNewFiltro e dove e' finito il riquadro nuovo.
async function duplicaConFinestraFinta(filtro, corpoFiltri, aperto = () => true) {
    const originali = { addNewFiltro: filtri.addNewFiltro, corpoFiltriAperto: filtri.corpoFiltriAperto, salvaFiltri: filtri.salvaFiltri };
    const aggiunti = [];
    const spostati = [];
    let salvato = false;
    filtri.corpoFiltriAperto = () => (aperto() ? [corpoFiltri] : []);
    filtri.addNewFiltro = async (letto, corpo) => {
        aggiunti.push({ letto: letto, corpo: corpo });
        return { insertAfter: (dove) => spostati.push(dove) };
    };
    filtri.salvaFiltri = () => { salvato = true; };
    let avvisi;
    try {
        await conFinestraFinta(async (finta) => {
            await filtri.duplicaFiltro(filtro);
            avvisi = finta.avvisi;
        });
    }
    finally {
        Object.assign(filtri, originali);
    }
    return { aggiunti, spostati, salvato, avvisi };
}

test("I20-1312: Duplica filtro rifa' il filtro subito sotto l'originale, e non salva", async () => {
    const corpoFiltri = { nome: "corpo della finestra" };
    const filtro = filtroFinto("2", [criterioFinto("tema", "=", "JOLLY")], corpoFiltri);
    const esito = await duplicaConFinestraFinta(filtro, corpoFiltri);
    assert.deepStrictEqual(esito.avvisi, []);
    assert.strictEqual(esito.aggiunti.length, 1);
    assert.deepStrictEqual(esito.aggiunti[0].letto, { limite: 2, ordine: 1, criteri: [{ chiave: "tema", operatore: "=", valore: "JOLLY" }] });
    assert.deepStrictEqual(esito.aggiunti[0].corpo, [corpoFiltri]);
    assert.deepStrictEqual(esito.spostati, [filtro]);
    assert.strictEqual(esito.salvato, false);
});

test("I20-1312: Duplica filtro su un filtro senza criteri avvisa e non aggiunge niente", async () => {
    const corpoFiltri = {};
    const esito = await duplicaConFinestraFinta(filtroFinto("0", [criterioFinto("", "=", "")], corpoFiltri), corpoFiltri);
    assert.deepStrictEqual(esito.avvisi, ["Nessun criterio da duplicare: il filtro non ha una chiave scelta."]);
    assert.deepStrictEqual(esito.aggiunti, []);
});

test("I20-1312: chiusa la finestra mentre il duplicato si carica, non si sposta niente", async () => {
    const corpoFiltri = {};
    let chiamate = 0;
    //Aperta al primo controllo, chiusa dopo la ricerca del filtro nuovo.
    const esito = await duplicaConFinestraFinta(filtroFinto("1", [criterioFinto("tema", "=", "A")], corpoFiltri), corpoFiltri, () => ++chiamate <= 2);
    assert.strictEqual(esito.aggiunti.length, 1);
    assert.deepStrictEqual(esito.spostati, []);
});

test("I20-1312: nella testata, Copia o Incolla filtro su una icona, e Duplica filtro su un'altra", () => {
    const addNewFiltro = corpo("    async addNewFiltro(filtro = null, alternativeBody = null, hideButtonsForTracciato = false, hideNarrow = false) {", "\n    addCriterio(");
    const testata = addNewFiltro.substring(0, addNewFiltro.indexOf("images/unlocked.png"));
    //Un filtro nuovo nasce con Incolla, uno salvato con Copia, come i criteri.
    assert.match(testata, /\.attr\('src', filtro == null \? 'images\/paste\.png' : 'images\/copy\.png'\)\s*\.attr\('title', filtro == null \? 'Incolla filtro' : 'Copia filtro'\)\s*\.addClass\('copia-filtro'\)/);
    //Al click decide dal filtro com'e' adesso, con la regola della Conferma.
    assert.match(testata, /if \(filtri\.filtroCompilato\(filtri\.criteriDelFiltro\(newFiltroDiv\)\)\) \{\s*me\.copiaFiltro\(newFiltroDiv\);\s*\}\s*else \{\s*await me\.incollaFiltroAlPosto\(newFiltroDiv\);\s*\}/);
    assert.match(testata, /\.attr\('src', 'images\/duplicate\.png'\)\s*\.attr\('title', 'Duplica filtro'\)\s*\.addClass\('duplica-filtro'\)[\s\S]*?display: filtro == null \? 'none' : 'block'[\s\S]*?await me\.duplicaFiltro\(newFiltroDiv\);/);
    //Ne' la copia ne' la duplicazione confermano piu' la pagina o riaprono la finestra, e il tondo x2 non c'e' piu'.
    assert.doesNotMatch(testata, /salvaFiltri|apriFiltriPagina|\.clone\(\)|×2/);
    //Duplica filtro sposta il riquadro che addNewFiltro restituisce.
    assert.match(addNewFiltro, /return newFiltroDiv;\s*\},\s*\/\/\/ Aggiunge una condizione a un filtro\./);
    //L'icona e' nel Plugin, accanto a quella di copia.
    assert.ok(fs.existsSync(path.join(__dirname, "../../plugin/images/duplicate.png")));
});

test("I20-1312: compilato il filtro compaiono Copia e Duplica, svuotato torna Incolla", async () => {
    await conFinestraFinta(() => {
        const filtro = filtroFinto("0", [criterioFinto("", "=", "")]);
        filtri.aggiornaComandiFiltro(filtro);
        assert.deepStrictEqual([filtro.copia.src, filtro.copia.title, filtro.duplica.display], ["images/paste.png", "Incolla filtro", "none"]);
        filtro.criteri = [criterioFinto("sigla_reparto", "=", "OF")];
        filtri.aggiornaComandiFiltro(filtro);
        assert.deepStrictEqual([filtro.copia.src, filtro.copia.title, filtro.duplica.display], ["images/copy.png", "Copia filtro", "block"]);
        filtro.criteri = [];
        filtri.aggiornaComandiFiltro(filtro);
        assert.deepStrictEqual([filtro.copia.src, filtro.copia.title, filtro.duplica.display], ["images/paste.png", "Incolla filtro", "none"]);
    });
    //Si aggiornano a ogni ricerca del filtro, che parte a ogni cambio dei criteri.
    const ricerca = corpo("    async ricercaFiltro(filtro){", "\n    async scorriFiltri(");
    assert.match(ricerca, /^\s*async ricercaFiltro\(filtro\)\{\s*try\{\s*\/\/[^\n]*\n\s*filtri\.aggiornaComandiFiltro\(filtro\);/);
});

/// Esegue incollaFiltroAlPosto con la finestra finta e addNewFiltro sostituito: restituisce i filtri
/// aggiunti, dove sono finiti e gli avvisi.
async function incollaConFinestraFinta(filtroVuoto, corpoFiltri, copia, aperto = () => true) {
    const originali = { addNewFiltro: filtri.addNewFiltro, corpoFiltriAperto: filtri.corpoFiltriAperto, salvaFiltri: filtri.salvaFiltri };
    const aggiunti = [];
    let salvato = false;
    filtri.corpoFiltriAperto = () => (aperto() ? [corpoFiltri] : []);
    filtri.addNewFiltro = async (letto, corpo) => {
        const nuovo = { letto: letto, corpo: corpo, prima: null };
        aggiunti.push(nuovo);
        return { insertBefore: (dove) => { nuovo.prima = dove; } };
    };
    filtri.salvaFiltri = () => { salvato = true; };
    let avvisi;
    try {
        await conFinestraFinta(async (finta) => {
            await filtri.incollaFiltroAlPosto(filtroVuoto);
            avvisi = finta.avvisi;
        }, copia);
    }
    finally {
        Object.assign(filtri, originali);
    }
    return { aggiunti, salvato, avvisi };
}

test("I20-1312: Incolla filtro mette al posto del filtro vuoto i filtri copiati, nel loro ordine, e non salva", async () => {
    const corpoFiltri = {};
    const vuoto = filtroFinto("0", [criterioFinto("", "=", "")], corpoFiltri);
    const esito = await incollaConFinestraFinta(vuoto, corpoFiltri, JSON.stringify(filtri.confezionaCopiaFiltri(filtriJolly(3), "2")));
    assert.deepStrictEqual(esito.avvisi, []);
    assert.deepStrictEqual(esito.aggiunti.map(a => a.letto.criteri[0].valore), ["9000", "9001", "9002"]);
    assert.ok(esito.aggiunti.every(a => a.prima === vuoto && a.corpo[0] === corpoFiltri));
    assert.strictEqual(vuoto.tolto, true);
    assert.strictEqual(esito.salvato, false);
});

test("I20-1312: Incolla filtro senza filtri copiati avvisa e il filtro vuoto resta", async () => {
    const corpoFiltri = {};
    const vuoto = filtroFinto("0", [criterioFinto("", "=", "")], corpoFiltri);
    const esito = await incollaConFinestraFinta(vuoto, corpoFiltri, null);
    assert.deepStrictEqual(esito.avvisi, ["Nessun filtro copiato da incollare."]);
    assert.deepStrictEqual(esito.aggiunti, []);
    assert.strictEqual(vuoto.tolto, false);
});

test("I20-1312: chiusa la finestra mentre si incolla, si ferma e non toglie niente", async () => {
    const corpoFiltri = {};
    const vuoto = filtroFinto("0", [criterioFinto("", "=", "")], corpoFiltri);
    let chiamate = 0;
    //Aperta per il primo filtro, chiusa dopo la sua ricerca.
    const esito = await incollaConFinestraFinta(vuoto, corpoFiltri, JSON.stringify(filtri.confezionaCopiaFiltri(filtriJolly(3), "2")), () => ++chiamate <= 2);
    assert.strictEqual(esito.aggiunti.length, 1);
    assert.strictEqual(esito.aggiunti[0].prima, null);
    assert.strictEqual(vuoto.tolto, false);
});

test("I20-1312: Copia filtri e Copia filtro scrivono la copia allo stesso modo", () => {
    const copiaPagina = corpo("    copiaFiltri() {", "\n    /// I20-1216: mette i filtri letti");
    assert.match(copiaPagina, /filtri\.scriviCopiaFiltri\(letti\);/);
    const copiaFiltro = corpo("    copiaFiltro(filtroDiv) {", "\n    /// I20-1312: Duplica filtro.");
    assert.match(copiaFiltro, /filtri\.scriviCopiaFiltri\(\[letto\]\);/);
    //La Conferma legge ogni filtro con leggiFiltro, come la copia e la duplicazione.
    const leggi = corpo("    leggiFiltriFinestra() {", "\n    /// I20-1312: un filtro della finestra");
    assert.match(leggi, /const filtro = filtri\.leggiFiltro\(\$\(this\), ordine\);/);
});
