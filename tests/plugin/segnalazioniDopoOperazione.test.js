/*
 * IST-661 e IST-664: le segnalazioni di impaginazione dopo un'operazione dalla scheda ref.
 *
 * IST-664: sistemato a mano un conflitto (CSF-013), riaprendo la scheda il ricontrollo lo toglieva dal
 * bollino e il pallino della scheda spariva, ma la schermata "Segnalazioni di impaginazione" e il Report
 * Integrita' continuavano a mostrarlo. Ora, se i ricontrolli dell'apertura cambiano le voci del bollino,
 * la schermata rilegge la pagina del box e il report aperto rilegge la riga (canale leggero, senza
 * server e senza file); "Usa quella del server" e il Salva che non rifa' il box lo dicono al report anche
 * aperti dalla schermata delle segnalazioni.
 *
 * IST-661: compilato l'esempio nel revisore, il dato non porta piu' esempio_senza_testo ma la ESM-01
 * restava nel bollino, perche' le segnalazioni personalizzate si valutavano solo impaginando. Ora
 * all'apertura della scheda quelle sui campi del record che sul dato non scattano piu' si tolgono.
 * Soltanto si tolgono: le segnalazioni nascono all'impaginazione, e una voce risolta a mano non torna.
 *
 * schedaRef si carica sotto Node con la configurazione vera di Edro21 e i due metodi veri di
 * pluginMiddleware presi dal sorgente; il metodo del report si prende dal sorgente.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const Segnalazioni = require("../../plugin/segnalazioni/segnalazioni.js");
const etichettaSegnalazioni = require("../../plugin/segnalazioni/etichetta.js");
const schedaRef = require("../../plugin/schedaRef.js");

//Nel Plugin Segnalazioni e' una globale, e schedaRef la cerca cosi'.
if (typeof global.Segnalazioni === "undefined") {
    global.Segnalazioni = Segnalazioni;
}

const RADICE = path.join(__dirname, "..", "..");
const customEdro21 = JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json"), "utf8"));

/// Un metodo com'e' nel sorgente, dalla sua firma alla chiusura.
function metodo(sorgente, firma) {
    const inizio = sorgente.indexOf("    " + firma + " {");
    assert.ok(inizio >= 0, firma + " non trovato: il test va aggiornato");
    const fine = sorgente.indexOf("\n    },\n", inizio);
    return sorgente.substring(inizio, fine) + "\n    }";
}

/// Un middleware finto con i due metodi veri delle segnalazioni personalizzate e la configurazione data.
function middleware(configurazione) {
    const sorgente = leggiFileDelPlugin("pluginMiddleware.js").replace(/\r/g, "");
    const me = new Function("return {" + metodo(sorgente, "getSegnalazioniPersonalizzate()") + ",\n" +
        metodo(sorgente, "segnalazioniPersonalizzate(campo, valore)") + "};")();
    me.callCustom = false;
    me.customPluginDB = configurazione;
    return me;
}

const valuta = mw => (campo, valore) => mw.segnalazioniPersonalizzate(campo, valore);

const ESM_01 = { g: "warning", c: "ESM-01", t: "Code ESM-01 Esempio richiesto (nota: raggruppa esempio), ma nel revisore il testo dell'esempio è vuoto" };
const NCT_01 = { g: "warning", c: "NCT-01", t: "Code NCT-01 Ci sono note category: da rivedere" };
const NIM_01 = { g: "warning", c: "NIM-01", t: "Code NIM-01 Ci sono note per impaginato: logo grande" };
const PSD_01 = { g: "warning", c: "PSD-01", t: "Code PSD-01 La foto 123.jpg non e' un psd" };
const CSF_013 = { g: "warning", c: "CSF-013", t: "Code CSF-013 la descrizione tocca la foto" };

/* ---- Segnalazioni: confronto delle voci e codici spenti ---- */

test("le stesse voci in un altro ordine, o con un doppione, sono le stesse; una in meno no", () => {
    assert.strictEqual(Segnalazioni.stesseVoci([ESM_01, CSF_013], [CSF_013, Object.assign({}, ESM_01)]), true);
    assert.strictEqual(Segnalazioni.stesseVoci([ESM_01, ESM_01], [ESM_01]), true);
    assert.strictEqual(Segnalazioni.stesseVoci([], null), true);
    assert.strictEqual(Segnalazioni.stesseVoci([ESM_01, CSF_013], [CSF_013]), false);
    assert.strictEqual(Segnalazioni.stesseVoci([ESM_01], [Object.assign({}, ESM_01, { t: "Code ESM-01 altro testo" })]), false);
});

test("Edro21: senza esempio_senza_testo ne' noteImpaginato nel dato, ESM-01 e NIM-01 sono spente, NCT-01 no", () => {
    const mw = middleware(customEdro21);
    const spenti = Segnalazioni.codiciPersonalizzatiSpenti(mw.getSegnalazioniPersonalizzate(), { note_category: "da rivedere" }, valuta(mw));
    assert.deepStrictEqual(spenti.sort(), ["ESM-01", "NIM-01"]);
});

test("Edro21: con tutti i campi compilati nessuna e' spenta, e la PSD-01 delle foto non si guarda mai", () => {
    const mw = middleware(customEdro21);
    const record = { note_category: "da rivedere", esempio_senza_testo: "raggruppa esempio", noteImpaginato: "logo grande", "Foto.Nome": "123.psd" };
    assert.deepStrictEqual(Segnalazioni.codiciPersonalizzatiSpenti(mw.getSegnalazioniPersonalizzate(), record, valuta(mw)), []);
    assert.ok(Segnalazioni.codiciPersonalizzatiSpenti(mw.getSegnalazioniPersonalizzate(), {}, valuta(mw)).indexOf("PSD-01") < 0);
});

test("senza dato, senza regole o con regole senza codice non si spegne niente", () => {
    const mw = middleware(customEdro21);
    assert.deepStrictEqual(Segnalazioni.codiciPersonalizzatiSpenti(mw.getSegnalazioniPersonalizzate(), null, valuta(mw)), []);
    assert.deepStrictEqual(Segnalazioni.codiciPersonalizzatiSpenti([], {}, valuta(mw)), []);
    const senzaCodice = middleware({ segnalazioniPersonalizzate: [{ campo: "note_category", gravita: "warning", testo: "Note: {valore}", quando: "compilato" }] });
    assert.deepStrictEqual(Segnalazioni.codiciPersonalizzatiSpenti(senzaCodice.getSegnalazioniPersonalizzate(), {}, valuta(senzaCodice)), []);
});

/* ---- schedaRef: il ricontrollo del record all'apertura ---- */

/// Un box finto con un bollino che porta le voci date. Utility.addBollinoCustom finta disegna il
/// bollino nuovo e restituisce un box rigruppato, come quella vera.
function boxConBollino(voci) {
    const fatti = { tolti: 0, disegnati: [] };
    const box = { isValid: true, allPageItems: [], ovals: [], parentPage: { name: "4" } };
    if (voci.length > 0) {
        box.allPageItems.push({ label: etichettaSegnalazioni.scrivi(voci), remove() { fatti.tolti++; box.allPageItems = box.allPageItems.filter(e => e !== this); } });
    }
    global.Utility = {
        addBollinoCustom(b, testo, colore, x, posizione, y, z, etichetta) {
            fatti.disegnati.push({ colore, voci: etichettaSegnalazioni.leggi(etichetta) });
            return { isValid: true, allPageItems: [{ label: etichetta, remove() { } }], ovals: [], parentPage: { name: "4" }, rigruppato: true };
        }
    };
    return { box, fatti };
}

/// Prova ricontrollaSegnalazioniDelRecord con il bollino, le schede e le viste controllate date.
function conScheda(opzioni, prova) {
    const { box, fatti } = boxConBollino(opzioni.voci);
    const salvati = { pluginMiddleware: global.pluginMiddleware, SchermataSegnalazioni: global.SchermataSegnalazioni, ReportIntegrita: global.ReportIntegrita };
    const originali = { schedeRefDati: schedaRef.schedeRefDati, refSelected: schedaRef.refSelected, segnalazioniDisattivate: schedaRef.segnalazioniDisattivate };
    const seguiti = [];
    global.pluginMiddleware = middleware(opzioni.configurazione || customEdro21);
    global.SchermataSegnalazioni = {
        _schedaAperta: opzioni.dallaSchermata ? { box } : null,
        eSelezionato: () => opzioni.selezionato !== false,
        seguiBoxRigruppato: (prima, dopo, eraSelezionato) => { seguiti.push({ prima, dopo, eraSelezionato }); return eraSelezionato; }
    };
    global.ReportIntegrita = { _schedaDalReport: opzioni.dalReport ? { box } : null };
    schedaRef.schedeRefDati = opzioni.schede;
    schedaRef.refSelected = { item: box };
    schedaRef.segnalazioniDisattivate = () => opzioni.disattivate === true;
    try {
        const nuovo = schedaRef.ricontrollaSegnalazioniDelRecord(box);
        prova({ nuovo, box, fatti, seguiti, schermata: global.SchermataSegnalazioni, report: global.ReportIntegrita, ref: schedaRef.refSelected });
    }
    finally {
        Object.keys(originali).forEach(k => { schedaRef[k] = originali[k]; });
        Object.keys(salvati).forEach(k => { if (salvati[k] === undefined) { delete global[k]; } else { global[k] = salvati[k]; } });
    }
}

const primario = (record, sottogruppo) => Object.assign({ recordInTracciato: Object.assign({ StatoSelezione: 1 }, record) }, sottogruppo ? { sottogruppo } : {});
const secondario = record => ({ recordInTracciato: Object.assign({ StatoSelezione: 2 }, record) });

test("IST-661: compilato l'esempio nel revisore, la ESM-01 sparisce dal bollino e le altre restano", () => {
    conScheda({ voci: [ESM_01, CSF_013, PSD_01], schede: [primario({ "Foto.Nome": "123.jpg" })] }, ({ nuovo, fatti, seguiti, ref, box }) => {
        assert.strictEqual(fatti.disegnati.length, 1);
        assert.deepStrictEqual(fatti.disegnati[0].voci.map(v => v.c), ["CSF-013", "PSD-01"]);
        //Il box rigruppato: la scheda lo segue, e la selezione solo se era selezionato.
        assert.strictEqual(nuovo.rigruppato, true);
        assert.strictEqual(ref.item, nuovo);
        assert.deepStrictEqual(seguiti, [{ prima: box, dopo: nuovo, eraSelezionato: true }]);
    });
});

test("IST-661: la ESM-01 era l'unica voce, il bollino sparisce e il box resta lo stesso", () => {
    conScheda({ voci: [ESM_01], schede: [primario({})] }, ({ nuovo, box, fatti, seguiti }) => {
        assert.strictEqual(nuovo, box);
        assert.strictEqual(fatti.tolti, 1);
        assert.deepStrictEqual(Segnalazioni.leggiDalBox(box), []);
        assert.deepStrictEqual(seguiti, []);
    });
});

test("IST-661: con l'esempio ancora vuoto la ESM-01 resta, e il bollino non si tocca", () => {
    conScheda({ voci: [ESM_01], schede: [primario({ esempio_senza_testo: "raggruppa esempio" })] }, ({ nuovo, box, fatti }) => {
        assert.strictEqual(nuovo, box);
        assert.strictEqual(fatti.tolti, 0);
        assert.deepStrictEqual(fatti.disegnati, []);
    });
});

test("si toglie soltanto: la NCT-01 risolta a mano non torna, anche se la note category c'e' ancora", () => {
    conScheda({ voci: [CSF_013], schede: [primario({ note_category: "da rivedere", esempio_senza_testo: "raggruppa esempio" })] }, ({ nuovo, box, fatti }) => {
        assert.strictEqual(nuovo, box);
        assert.strictEqual(fatti.tolti, 0);
        assert.deepStrictEqual(fatti.disegnati, []);
    });
});

test("il dato e' quello del primario come all'impaginazione: il sottogruppo, se c'e', non il secondario", () => {
    //Il secondario porta ancora la nota, il primario no: la ESM-01 si toglie.
    conScheda({ voci: [ESM_01, NCT_01], schede: [secondario({ esempio_senza_testo: "x" }), primario({ note_category: "y" })] }, ({ fatti }) => {
        assert.deepStrictEqual(fatti.disegnati.map(d => d.voci.map(v => v.c)), [["NCT-01"]]);
    });
    //Il sottogruppo comanda sul record del primario.
    conScheda({ voci: [ESM_01, NIM_01], schede: [primario({ esempio_senza_testo: "x", noteImpaginato: "z" }, { noteImpaginato: "z" })] }, ({ fatti }) => {
        assert.deepStrictEqual(fatti.disegnati.map(d => d.voci.map(v => v.c)), [["NIM-01"]]);
    });
});

test("senza dato della scheda o con le segnalazioni disattivate non si toglie niente", () => {
    conScheda({ voci: [ESM_01], schede: [] }, ({ nuovo, box, fatti }) => {
        assert.strictEqual(nuovo, box);
        assert.strictEqual(fatti.tolti, 0);
    });
    conScheda({ voci: [ESM_01], schede: [primario({})], disattivate: true }, ({ nuovo, box, fatti }) => {
        assert.strictEqual(nuovo, box);
        assert.strictEqual(fatti.tolti, 0);
    });
});

test("IST-664: rigruppato il box, le viste controllate tengono il box nuovo e il vigilante non riaggancia", () => {
    conScheda({ voci: [ESM_01, CSF_013], schede: [primario({})], dallaSchermata: true, dalReport: true, selezionato: false }, ({ nuovo, schermata, report, seguiti, box }) => {
        assert.strictEqual(nuovo.rigruppato, true);
        assert.strictEqual(schermata._schedaAperta.box, nuovo);
        assert.strictEqual(report._schedaDalReport.box, nuovo);
        //Il box non era selezionato (scheda aperta dal report): la selezione non si sposta.
        assert.deepStrictEqual(seguiti, [{ prima: box, dopo: nuovo, eraSelezionato: false }]);
    });
});

/* ---- schedaRef: l'avviso alle altre viste ---- */

function conViste(vociPrima, vociDopo, prova) {
    const salvati = { SchermataSegnalazioni: global.SchermataSegnalazioni, ReportIntegrita: global.ReportIntegrita };
    const originale = schedaRef.vociBollinoDelBox;
    const fatti = { pagine: [], report: [] };
    global.SchermataSegnalazioni = { controllaPagine: pagine => fatti.pagine.push(pagine) };
    global.ReportIntegrita = { vociDelBoxCambiate: box => { fatti.report.push(box); return 1; } };
    schedaRef.vociBollinoDelBox = vociDopo;
    try {
        const box = { isValid: true, parentPage: { name: "7" } };
        prova(schedaRef.avvisaVisteDelleVociCambiate(box, vociPrima), fatti, box);
    }
    finally {
        schedaRef.vociBollinoDelBox = originale;
        Object.keys(salvati).forEach(k => { if (salvati[k] === undefined) { delete global[k]; } else { global[k] = salvati[k]; } });
    }
}

test("IST-664: tolta una voce, la schermata rilegge la pagina del box e il report la sua riga", () => {
    conViste([CSF_013, ESM_01], [ESM_01], (avvisate, fatti, box) => {
        assert.strictEqual(avvisate, true);
        assert.deepStrictEqual(fatti.pagine, [["7"]]);
        assert.deepStrictEqual(fatti.report, [box]);
    });
});

test("IST-664: con le stesse voci di prima nessuna vista si muove (il costo di ogni ritorno su Edit)", () => {
    conViste([CSF_013, ESM_01], [ESM_01, CSF_013], (avvisate, fatti) => {
        assert.strictEqual(avvisate, false);
        assert.deepStrictEqual(fatti, { pagine: [], report: [] });
    });
});

test("la scheda ricontrolla e avvisa nell'ordine giusto, sul box restituito dai ricontrolli", () => {
    const scheda = leggiFileDelPlugin("schedaRef.js").replace(/\r/g, "");
    const apertura = scheda.substring(scheda.indexOf("    async attivaSchermateReferenza("));
    const prima = apertura.indexOf("const vociPrimaDeiRicontrolli = me.vociDelBollinoDi(box);");
    const conflitti = apertura.indexOf("box = me.ricontrollaConflittiDelBollino(box);");
    const record = apertura.indexOf("box = me.ricontrollaSegnalazioniDelRecord(box);");
    const lettura = apertura.indexOf("me.leggiVociBollino(box);");
    const pulsante = apertura.indexOf("me.aggiornaPulsanteSegnalazioni();", lettura);
    const avviso = apertura.indexOf("me.avvisaVisteDelleVociCambiate(box, vociPrimaDeiRicontrolli);");
    assert.ok(prima > 0 && conflitti > prima && record > conflitti && lettura > record && pulsante > lettura && avviso > pulsante,
        "voci di prima, CSF-013, record, lettura del bollino, segnalino, avviso alle viste");
});

/* ---- schedaRef: le azioni che cambiano il dato avvisano il report ---- */

test("IST-664: \"Usa quella del server\" (descrizione e campo) e il Salva senza Reimpagina avvisano il report come Scheda", () => {
    const scheda = leggiFileDelPlugin("schedaRef.js").replace(/\r/g, "");
    const dopoLaScheda = /await this\.selectSchedaRef\(1\);\s*\/\/[^\n]*\n\s*await this\.avvisaReportDeiBoxRifatti\(\[this\.refSelected != null \? this\.refSelected\.item : box\], "scheda"\);/;
    assert.match(metodo(scheda, "async applicaDescrizioneDaServer()"), dopoLaScheda);
    assert.match(metodo(scheda, "async applicaCampoDaServer(diff)"), dopoLaScheda);
    //Il box rifatto dal Salva lo avvisa gia' la reimpaginazione (reimpaginaPagina): una volta sola.
    //L4: prima del report, la TTG-01 della descrizione riscritta (togliStiliMancantiRisolti).
    assert.match(scheda, /if \(!rifatto\) \{\s*(?:\/\/[^\n]*\n\s*)*me\.togliStiliMancantiRisolti\([^;]+\);\s*await me\.avvisaReportDeiBoxRifatti\(\[[^\]]+\], "scheda"\);\s*\}\s*me\.initSchedaRef\(me\.refSelected\);/);
});

/* ---- Report Integrita': il canale leggero ---- */

/// vociDelBoxCambiate com'e' nel sorgente, su un report finto.
function reportFinto(stato) {
    const sorgente = leggiFileDelPlugin("reportIntegrita/reportIntegrita.js").replace(/\r/g, "");
    const report = new Function("return {" + metodo(sorgente, "vociDelBoxCambiate(box)") + "};")();
    const fatti = { aggiornati: [], ridisegni: 0 };
    Object.assign(report, {
        reportIntegritaAperto: () => stato.aperto !== false,
        schedaDalReportAperta: () => stato.dalReport === true,
        azioneReportInCorso: () => stato.azione === true,
        _confrontoReportState: stato.nessunReport ? null : { report: {}, activeList: stato.lista || "cambiati" },
        _boxRifattiConDna: boxes => boxes.map(box => ({ box, dna: { codiceGruppo: "G1" } })),
        _righeDeiBoxRifatti: daGuardare => stato.senzaRiga ? [] : daGuardare.map(v => ({ record: { id: "riga" }, box: v.box, dna: v.dna })),
        _aggiornaSegnalazioniDelRecord: (record, box) => fatti.aggiornati.push([record.id, box]),
        _refreshConfrontoReportUi: () => { fatti.ridisegni++; },
        _saveCurrentReportAndWhitelist: () => { throw new Error("il canale leggero non scrive il file"); }
    });
    return { report, fatti };
}

test("IST-664: con il report aperto la riga del box rilegge le segnalazioni e il report si ridisegna, senza file", () => {
    const { report, fatti } = reportFinto({});
    const box = { id: 9 };
    assert.strictEqual(report.vociDelBoxCambiate(box), 1);
    assert.deepStrictEqual(fatti, { aggiornati: [["riga", box]], ridisegni: 1 });
});

test("IST-664: il canale leggero tace a report chiuso, con la scheda aperta dal report, in un'azione del report, nella whitelist e senza riga", () => {
    [{ aperto: false }, { dalReport: true }, { azione: true }, { lista: "whitelist" }, { nessunReport: true }, { senzaRiga: true }].forEach(stato => {
        const { report, fatti } = reportFinto(stato);
        assert.strictEqual(report.vociDelBoxCambiate({ id: 1 }), 0, JSON.stringify(stato));
        assert.deepStrictEqual(fatti, { aggiornati: [], ridisegni: 0 }, JSON.stringify(stato));
    });
});
