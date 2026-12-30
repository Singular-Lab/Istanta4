/*
 * IST-680: il Report Integrita' sfogliato per pagina.
 *
 * Cambiati, Eliminati e Risolti mostrano una pagina alla volta, con una barra in cima (frecce,
 * tendina, "3 di 8") e una in fondo all'elenco. Le pagine sono quelle con righe, piu' quelle
 * svuotate nella sessione, che mostrano l'avviso. Cambiando pagina InDesign va sulla stessa pagina.
 *
 * Il report si ridisegna per intero a ogni intervento: qui si prova soprattutto che pagina e pagine
 * viste sopravvivano al ridisegno, con un InDesign e un DOM finti. I conti puri stanno in
 * reportConteggi.test.js.
 *
 * Esecuzione: node --test tests/plugin/reportSfoglioPagine.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

//InDesign finto: un documento con le pagine per nome e la finestra con la pagina attiva.
const app = {
    activeDocument: null,
    activeWindow: null
};

function documentoConPagine(...nomi) {
    const pagine = nomi.map(nome => ({ name: nome, isValid: true }));
    app.activeDocument = {
        pages: {
            itemByName(nome) {
                return pagine.find(p => p.name === nome) || { name: nome, isValid: false };
            }
        }
    };
    app.activeWindow = { activePage: pagine[0] };
    return pagine;
}

//Un DOM finto quanto basta: elementi con stile, dataset, figli e ascoltatori.
function elemento(tag) {
    return {
        tagName: tag, style: {}, dataset: {}, children: [], attributi: {}, ascoltatori: {}, textContent: "",
        appendChild(figlio) { this.children.push(figlio); return figlio; },
        setAttribute(nome, valore) { this.attributi[nome] = valore; },
        addEventListener(evento, f) { this.ascoltatori[evento] = f; }
    };
}
global.document = { createElement: elemento };
global.Tooltip = { impostaTooltip() {} };

function carica() {
    const originale = Module._load;
    Module._load = function (richiesta) {
        if (richiesta === "indesign") {
            return { app };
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

const ReportIntegrita = carica();

function report(stato = {}) {
    const r = Object.create(ReportIntegrita);
    r._confrontoReportState = Object.assign({ activeList: "report", sfoglio: {} }, stato);
    r.ridisegni = 0;
    r._refreshConfrontoReportUi = function () { this.ridisegni++; };
    r._selezioneCambiati = [];
    return r;
}

const gruppi = (...coppie) => coppie.map(([page, quante]) => ({ page, items: Array.from({ length: quante }, (_, i) => ({ codiceGruppo: page + "-" + i })) }));

function tutti(radice, condizione, trovati = []) {
    (radice.children || []).forEach(figlio => {
        if (condizione(figlio)) trovati.push(figlio);
        tutti(figlio, condizione, trovati);
    });
    return trovati;
}

/* ---- lo stato dello sfoglio ---- */

test("si parte dalla prima pagina con righe", () => {
    const r = report();
    const sfoglio = r._sfoglioDelPannello("cambiato", gruppi(["7", 1], ["3", 2]));
    assert.strictEqual(sfoglio.attuale, "3");
    assert.deepStrictEqual(sfoglio.pagine.map(v => v.pagina), ["3", "7"]);
    assert.strictEqual(sfoglio.successiva, "7");
    assert.strictEqual(sfoglio.precedente, null);
});

test("la pagina svuotata resta, al ridisegno, con zero righe", () => {
    const r = report();
    r._vaiAPaginaDelReport("cambiato", "7", 1);
    r._sfoglioDelPannello("cambiato", gruppi(["3", 2], ["7", 1]));

    //Risolta l'ultima riga della pagina 7, il report si ridisegna senza quel gruppo.
    const dopo = r._sfoglioDelPannello("cambiato", gruppi(["3", 2]));
    assert.strictEqual(dopo.attuale, "7");
    assert.deepStrictEqual(dopo.pagine, [{ pagina: "3", righe: 2 }, { pagina: "7", righe: 0 }]);
    assert.strictEqual(r._gruppiDellaPagina(gruppi(["3", 2]), dopo).length, 0);
});

test("un report aperto da capo non ricorda le pagine svuotate", () => {
    const r = report();
    r._sfoglioDelPannello("cambiato", gruppi(["3", 2], ["7", 1]));
    r._confrontoReportState = { activeList: "report", sfoglio: {} };
    assert.deepStrictEqual(r._sfoglioDelPannello("cambiato", gruppi(["3", 2])).pagine.map(v => v.pagina), ["3"]);
});

test("nei Risolti una pagina compare con la sua prima riga", () => {
    const r = report();
    assert.deepStrictEqual(r._sfoglioDelPannello("risolto", gruppi(["3", 1])).pagine.map(v => v.pagina), ["3"]);
    assert.deepStrictEqual(r._sfoglioDelPannello("risolto", gruppi(["3", 1], ["12", 1])).pagine.map(v => v.pagina), ["3", "12"]);
});

test("ogni pannello e ogni lista hanno il loro sfoglio", () => {
    const r = report();
    r._vaiAPaginaDelReport("cambiato", "7", 1);
    assert.strictEqual(r._statoSfoglio("uscito").pagina, null);
    r._confrontoReportState.activeList = "whitelist";
    assert.strictEqual(r._statoSfoglio("cambiato").pagina, null);
    r._confrontoReportState.activeList = "report";
    assert.strictEqual(r._statoSfoglio("cambiato").pagina, "7");
});

test("la direzione dello scivolamento vale per un solo ridisegno", () => {
    const r = report();
    r._vaiAPaginaDelReport("cambiato", "7", -1);
    assert.strictEqual(r._sfoglioDelPannello("cambiato", gruppi(["3", 1], ["7", 1])).direzione, -1);
    assert.strictEqual(r._sfoglioDelPannello("cambiato", gruppi(["3", 1], ["7", 1])).direzione, 0);
});

/* ---- cambiare pagina ---- */

test("cambiare pagina ridisegna, svuota la selezione dei Cambiati e porta InDesign sulla pagina", () => {
    const pagine = documentoConPagine("1", "2", "7");
    const r = report();
    r._selezioneCambiati = [{ codiceGruppo: "3-0" }];

    r._vaiAPaginaDelReport("cambiato", "7", 1);
    assert.strictEqual(r.ridisegni, 1);
    assert.deepStrictEqual(r._selezioneCambiati, []);
    assert.strictEqual(app.activeWindow.activePage, pagine[2]);
});

test("la stessa pagina non ridisegna e non muove InDesign", () => {
    documentoConPagine("1", "7");
    const r = report();
    r._vaiAPaginaDelReport("cambiato", "7", 1);
    const attiva = app.activeWindow.activePage;
    r._vaiAPaginaDelReport("cambiato", "7", 1);
    assert.strictEqual(r.ridisegni, 1);
    assert.strictEqual(app.activeWindow.activePage, attiva);
});

test("nei Risolti cambiare pagina non tocca la selezione dei Cambiati", () => {
    documentoConPagine("1", "4");
    const r = report();
    const selezione = [{ codiceGruppo: "3-0" }];
    r._selezioneCambiati = selezione;
    r._vaiAPaginaDelReport("risolto", "4", 1);
    assert.strictEqual(r._selezioneCambiati, selezione);
});

test("InDesign resta dov'e' se ci e' gia' o se la pagina non esiste", () => {
    const pagine = documentoConPagine("1", "7");
    const r = report();
    app.activeWindow.activePage = pagine[1];
    r._mostraPaginaInDesign("7");
    assert.strictEqual(app.activeWindow.activePage, pagine[1]);
    r._mostraPaginaInDesign("99");
    assert.strictEqual(app.activeWindow.activePage, pagine[1]);
    app.activeDocument = null;
    assert.doesNotThrow(() => r._mostraPaginaInDesign("1"));
});

test("chi cerca la riga di un record passa alla sua pagina", () => {
    const r = report();
    r._vaiAPaginaDelReport("cambiato", "3", 1);
    assert.strictEqual(r._sfogliaAllaPaginaDelRecord({ numeroPagina: "12" }, "cambiato"), true);
    assert.strictEqual(r._statoSfoglio("cambiato").pagina, "12");
    assert.strictEqual(r._sfogliaAllaPaginaDelRecord({ elementoMappa: { pagina: "12" } }, "cambiato"), false);
    assert.strictEqual(r._sfogliaAllaPaginaDelRecord({}, "cambiato"), false);
});

/* ---- le barre e l'avviso ---- */

test("la barra in cima ha le frecce rotonde, il titolo, quanti box restano e la tendina", () => {
    const r = report();
    const sfoglio = r._sfoglioDelPannello("cambiato", gruppi(["3", 2], ["7", 1], ["12", 4]));
    const barra = r._crBarraPagine(sfoglio, false);

    assert.strictEqual(barra.dataset.barraPagine, "cima");
    const frecce = tutti(barra, el => el.dataset.frecciaPagina != null);
    assert.deepStrictEqual(frecce.map(f => [f.dataset.frecciaPagina, f.textContent, f.dataset.spenta || ""]),
        [["precedente", "\u2039", "true"], ["successiva", "\u203a", ""]]);
    assert.deepStrictEqual(frecce.map(f => f.style.borderRadius), ["14px", "14px"]);
    assert.strictEqual(frecce[0].ascoltatori.click, undefined, "la freccia spenta non fa niente");

    assert.strictEqual(tutti(barra, el => el.dataset.titoloPagina === "true")[0].textContent, "Pagina 3");
    assert.strictEqual(tutti(barra, el => el.dataset.posizionePagina === "true")[0].textContent, "2 box da sistemare \u00b7 1 di 3");

    //La tendina non ripete la pagina corrente: nessuna voce scelta e il segnaposto.
    const picker = tutti(barra, el => el.tagName === "sp-picker")[0];
    assert.strictEqual(picker.attributi.placeholder, "Vai a pagina");
    const voci = tutti(barra, el => el.tagName === "sp-menu-item");
    assert.deepStrictEqual(voci.map(v => v.textContent), ["Pagina 3 \u00b7 2 box", "Pagina 7 \u00b7 1 box", "Pagina 12 \u00b7 4 box"]);
    assert.ok(voci.every(v => v.attributi.selected == null));
});

test("la pagina svuotata nel titolo della barra dice che non resta niente", () => {
    const r = report();
    r._vaiAPaginaDelReport("cambiato", "7", 1);
    r._sfoglioDelPannello("cambiato", gruppi(["3", 2], ["7", 1]));
    const barra = r._crBarraPagine(r._sfoglioDelPannello("cambiato", gruppi(["3", 2])), false);
    assert.strictEqual(tutti(barra, el => el.dataset.posizionePagina === "true")[0].textContent, "nessun box rimasto \u00b7 2 di 2");
});

test("la tendina porta alla pagina scelta", () => {
    documentoConPagine("3", "12");
    const r = report();
    const sfoglio = r._sfoglioDelPannello("cambiato", gruppi(["3", 2], ["12", 4]));
    const picker = tutti(r._crBarraPagine(sfoglio, false), el => el.tagName === "sp-picker")[0];
    picker.ascoltatori.change({ target: { value: "12" } });
    assert.strictEqual(r._statoSfoglio("cambiato").pagina, "12");
    assert.strictEqual(r._statoSfoglio("cambiato").direzione, 1);
    assert.strictEqual(r.ridisegni, 1);
});

test("la barra in fondo porta avanti e indietro col nome della pagina", () => {
    const r = report();
    r._vaiAPaginaDelReport("cambiato", "7", 1);
    const sfoglio = r._sfoglioDelPannello("cambiato", gruppi(["3", 2], ["7", 1], ["12", 4]));
    const barra = r._crBarraPagine(sfoglio, true);
    assert.strictEqual(barra.dataset.barraPagine, "fondo");
    const frecce = tutti(barra, el => el.dataset.frecciaPagina != null);
    assert.deepStrictEqual(frecce.map(f => f.textContent), ["\u2039  Pagina 3", "Pagina 12  \u203a"]);
    frecce[1].ascoltatori.click();
    assert.strictEqual(r._statoSfoglio("cambiato").pagina, "12");
});

test("la pagina svuotata dice che non ci sono segnalazioni rimaste e offre la pagina dopo", () => {
    const r = report();
    r._vaiAPaginaDelReport("cambiato", "7", 1);
    r._sfoglioDelPannello("cambiato", gruppi(["3", 2], ["7", 1], ["12", 1]));
    const sfoglio = r._sfoglioDelPannello("cambiato", gruppi(["3", 2], ["12", 1]));
    const avviso = r._crAvvisoPaginaVuota(sfoglio);
    assert.strictEqual(avviso.children[0].textContent, "Non ci sono segnalazioni rimaste in questa pagina");
    assert.strictEqual(avviso.children[1].textContent, "Pagina 7");
    assert.strictEqual(avviso.children[2].textContent, "Vai a pagina 12  \u203a");
});

test("all'ultima pagina svuotata l'avviso offre quella prima", () => {
    const r = report();
    r._vaiAPaginaDelReport("uscito", "12", 1);
    r._sfoglioDelPannello("uscito", gruppi(["3", 2], ["12", 1]));
    const avviso = r._crAvvisoPaginaVuota(r._sfoglioDelPannello("uscito", gruppi(["3", 2])));
    assert.strictEqual(avviso.children[0].textContent, "Non ci sono box eliminati rimasti in questa pagina");
    assert.strictEqual(avviso.children[2].textContent, "\u2039  Vai a pagina 3");
});

/* ---- dove sta nel sorgente ---- */

function codiceSenzaCommenti(nome) {
    return leggiFileDelPlugin(nome).replace(/\r/g, "").split("\n").filter(riga => !/^\s*\/\//.test(riga)).join("\n");
}

test("Cambiati, Eliminati e Risolti mostrano una pagina alla volta con le due barre", () => {
    const pannelli = codiceSenzaCommenti("reportIntegrita/pannelli.js");
    ["_buildPanelCambiati", "_buildPanelEliminati", "_buildPanelRisolti"].forEach((nome, i, nomi) => {
        const inizio = pannelli.indexOf("    " + nome + "(");
        const fine = pannelli.indexOf("\n    }", inizio);
        const corpo = pannelli.slice(inizio, fine);
        assert.match(corpo, /this\._sfoglioDelPannello\("(cambiato|uscito|risolto)", grouped\)/, nome);
        assert.match(corpo, /this\._crBarraPagine\(sfoglio, true\)/, nome);
        assert.match(corpo, /this\._aggiungiBarraPagineInCima\(panel, sfoglio\)/, nome);
        assert.match(corpo, /this\._crAvvisoPaginaVuota\(sfoglio\)/, nome);
        assert.doesNotMatch(corpo, /_crPageHeader\(/, nome + ": la barra prende il posto dell'intestazione");
    });
});

test("il ridisegno si porta dietro lo sfoglio, l'apertura da capo no", () => {
    const flusso = codiceSenzaCommenti("reportIntegrita/reportIntegrita.js");
    assert.match(flusso, /sfoglio: options\.sfoglio \|\| \{\}/);
    const ricostruisci = flusso.slice(flusso.indexOf("    _ricostruisciReport(state) {"), flusso.indexOf("    _getReportCategoryFromTipo("));
    assert.match(ricostruisci, /sfoglio: state\.sfoglio/);
    const dopoScheda = flusso.slice(flusso.indexOf("    _riapriReportDopoScheda() {"), flusso.indexOf("    _riapriReportDopoScheda() {") + 800);
    assert.match(dopoScheda, /sfoglio: state\.sfoglio/);
});

test("le parti nuove non leggono lo stile con jQuery", () => {
    const pannelli = leggiFileDelPlugin("reportIntegrita/pannelli.js").replace(/\r/g, "");
    const blocco = pannelli.slice(pannelli.indexOf("/* ---------- IST-680"), pannelli.indexOf("//I20-981: il codice gruppo si copia con un clic."));
    assert.ok(blocco.length > 1000);
    assert.doesNotMatch(blocco, /\$\(|\.hide\(|\.show\(|\.css\(|\.data\(/);
});

test("nella finestra stretta l'elenco prende anche lo spazio del piede nascosto", () => {
    const flusso = codiceSenzaCommenti("reportIntegrita/reportIntegrita.js");
    assert.match(flusso, /footer\.style\.display = "none";\s*\}\s*if \(!affiancato && body\.parentElement != null\) \{\s*body\.parentElement\.style\.height = "100%";/);
});
