/*
 * IST-451: Aggiungi referenza con un codice gia' registrato nella lavorazione.
 *
 * Istanta trova il codice con getSchedaRef sul kit della lavorazione solo se il gruppo e' gia'
 * registrato nella lavorazione. Prima usciva solo l'avviso IDX-112 "Il record si trova gia' nel
 * tracciato attualmente selezionato", anche quando la lista del kit scaricata non lo conteneva.
 * Ora decide la lista: se il codice c'e' si chiede se vederlo nel Consulta tracciato, filtrato sul
 * suo codice gruppo (nella vista Fuori vol se e' fuori volantino); se non c'e' si chiede se
 * riscaricare la lista e poi si ricontrolla, avvisando (IDX-214) se manca anche nella lista nuova.
 *
 * utility.js fa require('indesign'): le funzioni si prendono dal sorgente, come in
 * nomeListaKit.test.js. Il resto (domande, scaricamento, apertura del tracciato) si controlla sul
 * sorgente: le finestre e il tracciato si vedono solo in InDesign.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const utility = leggiFileDelPlugin("utility.js").replace(/\r/g, "");
const indexNew = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");
const filtri = leggiFileDelPlugin("filtri.js").replace(/\r/g, "");

function corpoMembro(sorgente, intestazione) {
    const inizio = sorgente.indexOf("    " + intestazione);
    assert.notStrictEqual(inizio, -1, intestazione + " non trovata");
    const fine = sorgente.indexOf("\n    },\n", inizio);
    return sorgente.substring(inizio, fine + "\n    }".length);
}

function corpoFunzione(sorgente, intestazione) {
    const inizio = sorgente.indexOf(intestazione);
    assert.notStrictEqual(inizio, -1, intestazione + " non trovata");
    const fine = sorgente.indexOf("\n}\n", inizio);
    return sorgente.substring(inizio, fine + 2);
}

const Utility = new Function("return ({\n"
    + corpoMembro(utility, "codiceGruppoNormalizzato(") + ",\n"
    + corpoMembro(utility, "posizioneNellaListaKit(")
    + "\n});")();

function articolo(codiceGruppo, codice) {
    return { recordInTracciato: { "Scatto.CodiceGruppo": codiceGruppo, "Referenza.Codice": codice || codiceGruppo } };
}

const LISTA = {
    records: [articolo("1001"), articolo("2002,2001", "2001"), articolo("2002,2001", "2002")],
    fuoriVolantino: [articolo("3003")]
};

test("IST-451: un codice fra le referenze del tracciato sta nella lista", () => {
    assert.deepStrictEqual(Utility.posizioneNellaListaKit(LISTA, "1001"), { dove: "lista", codiceGruppo: "1001" });
});

test("IST-451: un codice fra i fuori volantino sta nella lista, nella sua sezione", () => {
    assert.deepStrictEqual(Utility.posizioneNellaListaKit(LISTA, "3003"), { dove: "fuoriVolantino", codiceGruppo: "3003" });
});

test("IST-451: un gruppo si riconosce in qualunque ordine, e si filtra come e' scritto nella lista", () => {
    assert.deepStrictEqual(Utility.posizioneNellaListaKit(LISTA, "2001,2002"), { dove: "lista", codiceGruppo: "2002,2001" });
    assert.deepStrictEqual(Utility.posizioneNellaListaKit(LISTA, " 2002 , 2001 "), { dove: "lista", codiceGruppo: "2002,2001" });
});

test("IST-451: un codice che non c'e', o una lista che non c'e', non sta nella lista", () => {
    assert.strictEqual(Utility.posizioneNellaListaKit(LISTA, "9999"), null);
    assert.strictEqual(Utility.posizioneNellaListaKit(null, "1001"), null);
    assert.strictEqual(Utility.posizioneNellaListaKit({}, "1001"), null);
    assert.strictEqual(Utility.posizioneNellaListaKit(LISTA, ""), null);
});

test("IST-451: si guarda il codice gruppo, non una referenza dentro un gruppo", () => {
    //Istanta trova il gruppo registrato nella lavorazione dal codice gruppo intero.
    assert.strictEqual(Utility.posizioneNellaListaKit(LISTA, "2001"), null);
});

test("IST-451: lista scaricata prima della sezione dei fuori volantino", () => {
    assert.deepStrictEqual(Utility.posizioneNellaListaKit({ records: [articolo("1001")] }, "1001"), { dove: "lista", codiceGruppo: "1001" });
    assert.strictEqual(Utility.posizioneNellaListaKit({ records: [articolo("1001")] }, "3003"), null);
});

test("IST-451: al posto di IDX-112 la ricerca passa dalla lista del kit", () => {
    const cerca = corpoFunzione(indexNew, "function cercaRecordInTracciato(");
    assert.ok(!indexNew.includes("Code IDX-112"), "l'avviso IDX-112 non deve piu' esserci");
    assert.ok(cerca.includes("referenzaGiaRegistrata(Codice)"));
});

test("IST-451: codice nella lista: si chiede se visualizzarlo; fuori: si chiede se scaricarla", () => {
    const gia = corpoFunzione(indexNew, "async function referenzaGiaRegistrata(");
    assert.ok(gia.includes("Utility.posizioneNellaListaKit(contenutoKitInLavorazione, codice)"));
    assert.ok(gia.includes("proponiReferenzaNelTracciato(codice, posizione, \"\")"));
    assert.ok(gia.includes("non è presente nella lista attuale"));
    assert.ok(gia.includes("Vuoi scaricarla?"));
    //Annulla chiude senza scaricare: lo scaricamento sta dopo il ritorno sul no.
    assert.ok(gia.indexOf("Vuoi scaricarla?") < gia.indexOf("scaricaContenutoKit(idKitLavorazione"));
    assert.ok(/Vuoi scaricarla\?"\)\) \{\n\s*return;/.test(gia));
});

test("IST-451: dopo lo scaricamento si ricontrolla la lista nuova", () => {
    const gia = corpoFunzione(indexNew, "async function referenzaGiaRegistrata(");
    const dopo = gia.substring(gia.indexOf("scaricaContenutoKit(idKitLavorazione"));
    assert.ok(dopo.includes("Utility.posizioneNellaListaKit(lista, codice)"));
    assert.ok(dopo.includes("Code IDX-214 Lista aggiornata, ma l'elemento"));
    assert.ok(dopo.includes("proponiReferenzaNelTracciato(codice, nuova, \"Lista aggiornata. \")"));
});

test("IST-451: con OK si apre il Consulta tracciato filtrato sul codice gruppo", () => {
    const proponi = corpoFunzione(indexNew, "async function proponiReferenzaNelTracciato(");
    assert.ok(proponi.includes("Vuoi visualizzarlo?"));
    assert.ok(/if \(!await Modali\.confirm\(domanda\)\) \{\n\s*return;/.test(proponi));
    assert.ok(proponi.includes("chiave: \"Scatto.CodiceGruppo\", operatore: \"=\", valore: posizione.codiceGruppo"));
    assert.ok(proponi.includes("visualizzazione: fuori ? FuoriVolantino.VISUALIZZAZIONE : null"));
    assert.ok(proponi.includes("jsIndexControls.openTab(null, \"Tab1\")"));
    assert.ok(proponi.includes("await mostraTracciato(filtro)"));
});

test("IST-451: fuori volantino senza la vista Fuori vol: lo si dice e basta", () => {
    const proponi = corpoFunzione(indexNew, "async function proponiReferenzaNelTracciato(");
    assert.ok(proponi.includes("pluginMiddleware.getFuoriVolantinoInTracciato().abilitato"));
    assert.ok(proponi.includes("Code IDX-215"));
    assert.ok(proponi.indexOf("Code IDX-215") < proponi.indexOf("Modali.confirm"));
});

test("IST-451: il tracciato nasce con il filtro chiesto, o vuoto come prima", () => {
    const mostra = corpoFunzione(indexNew, "async function mostraTracciato(");
    assert.ok(mostra.startsWith("async function mostraTracciato(filtroIniziale = null)"));
    assert.ok(mostra.includes("filtriJs.addNewFiltro(filtroIniziale, $(\"#areaFiltriEffettiva\"), true, true)"));
});

test("IST-451: la vista chiesta si imposta prima dei criteri e della ricerca", () => {
    const nuovo = filtri.substring(filtri.indexOf("    async addNewFiltro("), filtri.indexOf("    addCriterio(body"));
    const vista = nuovo.indexOf("Menu.setPickerValue(newFiltroDiv.find('.filtro-visualizzazione'), filtro.visualizzazione, false)");
    assert.notStrictEqual(vista, -1);
    assert.ok(vista < nuovo.indexOf("me.addCriterio(newFiltroDiv, criterio, hideButtonsForTracciato)"));
    assert.ok(vista < nuovo.indexOf("await me.ricercaFiltro(newFiltroDiv)"));
});
