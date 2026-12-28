/*
 * Lotto L4 delle segnalazioni: le voci che restavano indietro fuori dall'impaginazione.
 *
 * - Il Fix foto dalla scheda, dal pulsante sul campo foto e dal ricollega foto massivo metteva le sue
 *   segnalazioni (CSF-12, CSF-19, CSF-27) in una lista che nessuno chiudeva nel bollino: si perdevano,
 *   e nel bollino restavano quelle vecchie anche dopo un fix riuscito.
 * - Il ricollega foto massivo e l'"Aggiorna" delle foto cambiate rimettevano le foto senza ricontrollare
 *   la FNF-01 (foto non trovata) e la PSD-01 di Edro21; il cambio foto della scheda ricalcolava la PSD-01
 *   ma non toglieva la FNF-01 della foto ormai in pagina.
 * - La TTG-01 (stili di carattere mancanti) restava anche dopo che la scheda aveva riscritto il campo con
 *   gli stili ormai presenti.
 *
 * Fuori dall'impaginazione le segnalazioni si tolgono soltanto: nessun caso aggiunge voci al bollino.
 *
 * Segnalazioni si prova su box finti; conVociDelFixFoto e avvisaVisteDelleVociTolte si prendono dal
 * sorgente di indexNew; schedaRef e la schermata si caricano sotto Node; gli agganci nei flussi con
 * InDesign si controllano sul sorgente.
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
const TestoTag = require("../../plugin/testoTag.js");
const schedaRef = require("../../plugin/schedaRef.js");
const SchermataSegnalazioni = require("../../plugin/segnalazioni/schermata.js");

const RADICE = path.join(__dirname, "..", "..");
const customEdro21 = JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json"), "utf8"));
const sorgente = nome => leggiFileDelPlugin(nome).replace(/\r/g, "");
const sorgenteIndex = sorgente("indexNew.js");

/// Un metodo di un oggetto del sorgente, dalla sua firma (a 4 spazi) alla chiusura.
function metodo(testo, firma) {
    const inizio = testo.indexOf("    " + firma);
    assert.ok(inizio >= 0, firma + " non trovato: il test va aggiornato");
    return testo.substring(inizio, testo.indexOf("\n    },\n", inizio));
}

/// Una funzione di primo livello del sorgente, dalla firma alla graffa di chiusura in colonna 0.
function funzione(testo, firma) {
    const inizio = testo.indexOf(firma);
    assert.ok(inizio >= 0, firma + " non trovata: il test va aggiornato");
    return testo.substring(inizio, testo.indexOf("\n}\n", inizio) + 2);
}

/// Un middleware finto con i due metodi veri delle segnalazioni personalizzate e la configurazione data.
function middleware(configurazione) {
    const pm = sorgente("pluginMiddleware.js");
    const me = new Function("return {" + metodo(pm, "getSegnalazioniPersonalizzate() {") + "\n    },\n" +
        metodo(pm, "segnalazioniPersonalizzate(campo, valore) {") + "\n    }};")();
    me.callCustom = false;
    me.customPluginDB = configurazione;
    //Il segnaposto della foto non trovata e il nofoto, come pluginMiddleware.eSegnapostoFoto.
    me.eSegnapostoFoto = nome => /^(fotonofound|nofoto)\./i.test(String(nome));
    return me;
}

function conMiddleware(configurazione, prova) {
    const salvato = global.pluginMiddleware;
    global.pluginMiddleware = middleware(configurazione);
    try {
        return prova();
    }
    finally {
        if (salvato === undefined) { delete global.pluginMiddleware; } else { global.pluginMiddleware = salvato; }
    }
}

const voce = (g, c, t) => ({ g: g, c: c, t: t });
const FNF = nome => voce("warning", "FNF-01", "Code FNF-01 Foto " + nome + " non trovata: al suo posto c'è fotonofound.psd");
const PSD = nome => voce("warning", "PSD-01", "Code PSD-01 La foto " + nome + " non e' un psd");
const CSF_12 = voce("warning", "CSF-12", "Code CSF-12: Non esiste una configurazione di fix foto automatico per 4 foto.");
const CSF_19 = voce("warning", "CSF-19", "Code CSF-19: Nel box BOX1 con codice gruppo 123 manca la base: lo spazio per le foto non si può calcolare e le foto non vengono sistemate.");
const CSF_013 = voce("warning", "CSF-013", "Code CSF-013 la descrizione tocca la foto");
const TTG = (stili, campo) => voce("warning", "TTG-01", "Code TTG-01 Stili di carattere non trovati nel documento: " + stili + (campo ? " (campo " + campo + ")" : ""));

const eFoto = etichetta => typeof etichetta === "string" && (etichetta.startsWith("immagine") || etichetta.startsWith("foto_secondaria"));

/// Un box finto con il bollino delle voci date e i riquadri foto dati ({ label, file }). Utility.addBollinoCustom
/// finta disegna il bollino nuovo in un box rigruppato, come quella vera, con le stesse foto.
function boxFinto(voci, foto = []) {
    const fatti = { tolti: 0, disegnati: [] };
    const riquadri = foto.map(f => ({ label: f.label, graphics: f.file == null ? [] : [{ itemLink: { name: f.file } }] }));
    const box = { isValid: true, ovals: [], allPageItems: riquadri.slice(), parentPage: { name: "3" } };
    if (voci.length > 0) {
        box.allPageItems.push({ label: etichettaSegnalazioni.scrivi(voci), remove() { fatti.tolti++; box.allPageItems = box.allPageItems.filter(e => e !== this); } });
    }
    global.Utility = {
        addBollinoCustom(b, testo, colore, x, posizione, y, z, etichetta) {
            fatti.disegnati.push(etichettaSegnalazioni.leggi(etichetta));
            return { isValid: true, ovals: [], allPageItems: riquadri.concat([{ label: etichetta, remove() { } }]), parentPage: { name: "3" }, rigruppato: true };
        }
    };
    return { box, fatti };
}

/* ---- Le voci delle foto con le foto in pagina ---- */

test("la foto di una FNF-01 si legge dal testo della voce", () => {
    assert.strictEqual(Segnalazioni.fotoDellaVoceNonTrovata(FNF("680443_1_AD.psd")), "680443_1_AD.psd");
    assert.strictEqual(Segnalazioni.fotoDellaVoceNonTrovata(voce("warning", "FNF-01", "Code FNF-01 Foto a b.psd non trovata e manca anche il segnaposto x")), "a b.psd");
    assert.strictEqual(Segnalazioni.fotoDellaVoceNonTrovata(PSD("1.jpg")), null);
    assert.strictEqual(Segnalazioni.fotoDellaVoceNonTrovata(null), null);
});

const eSegnaposto = nome => nome === "fotonofound.psd";

test("la FNF-01 resta finche' la foto non e' in pagina e il box ha ancora un segnaposto, senza guardare le maiuscole", () => {
    const voci = [FNF("1.psd"), FNF("2.psd"), CSF_013];
    assert.deepStrictEqual(Segnalazioni.vociFotoAncoraVere(voci, [], ["1.PSD", "fotonofound.psd"], null, eSegnaposto), [FNF("2.psd")]);
    //Un riquadro foto senza immagine e' una foto che manca anche lui.
    assert.deepStrictEqual(Segnalazioni.vociFotoAncoraVere(voci, [], ["1.psd", ""], null, eSegnaposto), [FNF("2.psd")]);
    //Nessun segnaposto in pagina: la foto di prima e' stata sostituita, nessuna foto manca.
    assert.deepStrictEqual(Segnalazioni.vociFotoAncoraVere(voci, [], ["1.psd", "3.psd"], null, eSegnaposto), []);
    //Senza sapere cos'e' un segnaposto la voce resta.
    assert.deepStrictEqual(Segnalazioni.vociFotoAncoraVere(voci, [], ["1.psd", "3.psd"], null), [FNF("2.psd")]);
});

test("la PSD-01 resta se la produce una foto in pagina o una foto ancora non trovata", () => {
    const valuta = nome => /\.psd$/i.test(nome) ? [] : [PSD(nome)];
    const voci = [PSD("1.jpg"), PSD("2.jpg"), PSD("3.jpg"), FNF("3.jpg")];
    //1.jpg e' ancora in pagina, 2.jpg e' stato sostituito dal psd, 3.jpg non si trova ancora.
    const vere = Segnalazioni.vociFotoAncoraVere(voci, ["PSD-01"], ["1.jpg", "2.psd", "fotonofound.psd"], valuta, eSegnaposto);
    assert.deepStrictEqual(vere, [FNF("3.jpg"), PSD("1.jpg"), PSD("3.jpg")]);
});

test("togliVociNonPiuVere toglie soltanto: una voce ancora vera che il bollino non ha non entra", () => {
    const { box, fatti } = boxFinto([FNF("1.psd"), CSF_013]);
    const esito = Segnalazioni.togliVociNonPiuVere(box, ["FNF-01"], [FNF("2.psd")]);
    assert.strictEqual(esito.cambiate, true);
    assert.deepStrictEqual(fatti.disegnati, [[CSF_013]]);
});

test("i nomi delle foto in pagina sono quelli dei riquadri foto, \"\" per il riquadro senza immagine", () => {
    const { box } = boxFinto([], [
        { label: "immagine$1", file: "1.psd" }, { label: "foto_secondaria$2", file: "2.jpg" },
        { label: "foto_secondaria$3", file: null }, { label: "foto_extra$logo$tipo_1", file: "logo.png" }
    ]);
    assert.deepStrictEqual(Segnalazioni.nomiFotoInPagina(box, eFoto), ["1.psd", "2.jpg", ""]);
    assert.deepStrictEqual(Segnalazioni.nomiFotoInPagina(null, eFoto), []);
});

test("Edro21, ricollega: il psd ora in pagina toglie FNF-01 e PSD-01 del jpg, le altre voci restano", () => {
    conMiddleware(customEdro21, () => {
        const { box, fatti } = boxFinto([FNF("123.jpg"), PSD("123.jpg"), CSF_013], [{ label: "immagine$1", file: "123.psd" }]);
        const esito = Segnalazioni.togliVociFotoNonPiuVere(box, eFoto);
        assert.strictEqual(esito.cambiate, true);
        assert.strictEqual(esito.box.rigruppato, true);
        assert.deepStrictEqual(fatti.disegnati, [[CSF_013]]);
    });
});

test("Edro21, ricollega: un jpg nuovo in pagina non aggiunge la PSD-01", () => {
    conMiddleware(customEdro21, () => {
        const { box, fatti } = boxFinto([CSF_013], [{ label: "immagine$1", file: "456.jpg" }]);
        const esito = Segnalazioni.togliVociFotoNonPiuVere(box, eFoto);
        assert.deepStrictEqual(esito, { box: box, cambiate: false });
        assert.deepStrictEqual(fatti.disegnati, []);
    });
});

test("Edro21: la foto ancora non trovata tiene FNF-01 e PSD-01, e il bollino non si riscrive", () => {
    conMiddleware(customEdro21, () => {
        const { box, fatti } = boxFinto([FNF("123.jpg"), PSD("123.jpg")], [{ label: "immagine$1", file: "fotonofound.psd" }]);
        assert.deepStrictEqual(Segnalazioni.togliVociFotoNonPiuVere(box, eFoto), { box: box, cambiate: false });
        assert.strictEqual(fatti.tolti, 0);
    });
});

test("soloFotoNonTrovate: la PSD-01 non si tocca, la FNF-01 della foto in pagina si'", () => {
    conMiddleware(customEdro21, () => {
        const { box, fatti } = boxFinto([FNF("123.jpg"), PSD("999.jpg")], [{ label: "immagine$1", file: "123.jpg" }]);
        const esito = Segnalazioni.togliVociFotoNonPiuVere(box, eFoto, true);
        assert.strictEqual(esito.cambiate, true);
        assert.deepStrictEqual(fatti.disegnati, [[PSD("999.jpg")]]);
    });
});

/* ---- Il Fix foto fuori dall'impaginazione ---- */

/// conVociDelFixFoto e avvisaVisteDelleVociTolte dal sorgente di indexNew, con la lista globale delle
/// segnalazioni del box e le viste finte.
function indexFinto(opzioni = {}) {
    const viste = { pagine: [], report: [] };
    const schermata = {
        disattivate: () => opzioni.disattivate === true,
        controllaPagine: p => { viste.pagine.push(p); }
    };
    const report = { vociDelBoxCambiate: b => { viste.report.push(b); } };
    const corpo = "let segnalazioniBoxImpaginato = opzioni.lista || [];\n" +
        sorgenteIndex.substring(sorgenteIndex.indexOf("const CODICI_DEL_FIX_FOTO"), sorgenteIndex.indexOf("\n", sorgenteIndex.indexOf("const CODICI_DEL_FIX_FOTO"))) + "\n" +
        funzione(sorgenteIndex, "function conVociDelFixFoto(") + "\n" +
        funzione(sorgenteIndex, "function avvisaVisteDelleVociTolte(") + "\n" +
        "return { conVociDelFixFoto, avvisaVisteDelleVociTolte, aggiungi: s => segnalazioniBoxImpaginato.push(s), lista: () => segnalazioniBoxImpaginato };";
    const api = new Function("opzioni", "Segnalazioni", "etichettaSegnalazioni", "SchermataSegnalazioni", "ReportIntegrita", corpo)(
        opzioni, Segnalazioni, etichettaSegnalazioni, schermata, report);
    api.viste = viste;
    return api;
}

const segnalazione = v => ({ msg: v.t, typeMessage: v.g, priority: 2 });

test("il Fix foto che ora riesce toglie la CSF-12 dal bollino; la lista di prima torna com'era", () => {
    const prima = [segnalazione(CSF_013)];
    const index = indexFinto({ lista: prima });
    const { box, fatti } = boxFinto([CSF_12, CSF_013]);
    const esito = index.conVociDelFixFoto(box, () => box);
    assert.strictEqual(esito.cambiate, true);
    assert.deepStrictEqual(fatti.disegnati, [[CSF_013]]);
    assert.strictEqual(index.lista(), prima);
    assert.deepStrictEqual(prima, [segnalazione(CSF_013)]);
});

test("la CSF-12 che il fix produce ancora resta, e una CSF-19 nuova non entra", () => {
    const index = indexFinto();
    const { box, fatti } = boxFinto([CSF_12]);
    const esito = index.conVociDelFixFoto(box, () => {
        index.aggiungi(segnalazione(CSF_12));
        index.aggiungi(segnalazione(CSF_19));
    });
    assert.deepStrictEqual(esito, { box: box, cambiate: false });
    assert.deepStrictEqual(fatti.disegnati, []);
    //Le segnalazioni del fix non restano nella lista del box successivo.
    assert.deepStrictEqual(index.lista(), []);
});

test("se il fix lancia la lista torna com'era e l'errore passa a chi chiama", () => {
    const prima = [segnalazione(CSF_013)];
    const index = indexFinto({ lista: prima });
    const { box } = boxFinto([CSF_12]);
    assert.throws(() => index.conVociDelFixFoto(box, () => { index.aggiungi(segnalazione(CSF_19)); throw new Error("fix"); }), /fix/);
    assert.strictEqual(index.lista(), prima);
});

test("con le segnalazioni disattivate il fix non tocca il bollino", () => {
    const index = indexFinto({ disattivate: true });
    const { box, fatti } = boxFinto([CSF_12]);
    assert.deepStrictEqual(index.conVociDelFixFoto(box, () => box), { box: box, cambiate: false });
    assert.strictEqual(fatti.tolti, 0);
});

test("le viste si avvisano una volta per pagina, e il report per ogni box", () => {
    const index = indexFinto();
    const a = { isValid: true, parentPage: { name: "3" } };
    const b = { isValid: true, parentPage: { name: "3" } };
    const c = { isValid: true, parentPage: { name: "5" } };
    index.avvisaVisteDelleVociTolte([a, b, c, null, { isValid: false }]);
    assert.deepStrictEqual(index.viste.pagine, [["3", "5"]]);
    assert.deepStrictEqual(index.viste.report, [a, b, c]);
    index.avvisaVisteDelleVociTolte([]);
    assert.strictEqual(index.viste.pagine.length, 1);
});

/* ---- TTG-01 dopo la riscrittura dei campi dalla scheda ---- */

test("di una TTG-01 si leggono il campo e gli stili mancanti", () => {
    assert.deepStrictEqual(Segnalazioni.stiliMancantiDellaVoce(TTG("DES_A, DES_B", "descrizione")), { campo: "descrizione", stili: ["DES_A", "DES_B"] });
    assert.deepStrictEqual(Segnalazioni.stiliMancantiDellaVoce(TTG("DES_A", "")), { campo: "", stili: ["DES_A"] });
    assert.strictEqual(Segnalazioni.stiliMancantiDellaVoce(CSF_013), null);
});

/// togliStiliMancantiRisolti di schedaRef con gli stili del documento dati.
function stiliRisolti(voci, campi, stiliNelDocumento, prova, disattivate = false) {
    const { box, fatti } = boxFinto(voci);
    const riletti = [];
    const seguiti = [];
    const originali = { parseStile: TestoTag.parseStile, cartelleDelBoxDi: TestoTag.cartelleDelBoxDi };
    TestoTag.parseStile = stile => stiliNelDocumento.indexOf(stile) >= 0 ? { name: stile } : null;
    TestoTag.cartelleDelBoxDi = () => [];
    const metodi = { segnalazioniDisattivate: () => disattivate, rileggiSegnalazioniDellaScheda: b => { riletti.push(b); }, seguiBoxRicostruito: b => { seguiti.push(b); } };
    const salvati = {};
    Object.keys(metodi).forEach(k => { salvati[k] = schedaRef[k]; schedaRef[k] = metodi[k]; });
    try {
        const dopo = schedaRef.togliStiliMancantiRisolti(box, campi.map(c => ({ label: c + "$x", isValid: true })));
        prova(dopo, box, fatti, riletti, seguiti);
    }
    finally {
        Object.assign(TestoTag, originali);
        Object.keys(salvati).forEach(k => { schedaRef[k] = salvati[k]; });
    }
}

test("riscritta la descrizione con gli stili ora presenti, la sua TTG-01 esce; quella di un altro campo resta", () => {
    stiliRisolti([TTG("DES_A", "descrizione"), TTG("PRZ_A", "prezzo"), CSF_013], ["descrizione"], ["DES_A"], (dopo, box, fatti, riletti, seguiti) => {
        assert.deepStrictEqual(fatti.disegnati, [[CSF_013, TTG("PRZ_A", "prezzo")]]);
        assert.strictEqual(dopo.rigruppato, true);
        assert.deepStrictEqual(seguiti, [dopo]);
        assert.deepStrictEqual(riletti, [dopo]);
    });
});

test("se uno stile manca ancora la TTG-01 resta, e una voce senza campo non si tocca", () => {
    stiliRisolti([TTG("DES_A, DES_B", "descrizione"), TTG("DES_A", "")], ["descrizione"], ["DES_A"], (dopo, box, fatti, riletti) => {
        assert.strictEqual(dopo, box);
        assert.deepStrictEqual(fatti.disegnati, []);
        assert.deepStrictEqual(riletti, []);
    });
});

test("nessuna TTG-01 nuova entra, e con le segnalazioni disattivate il bollino non si tocca", () => {
    stiliRisolti([CSF_013], ["descrizione"], [], (dopo, box, fatti) => {
        assert.strictEqual(dopo, box);
        assert.deepStrictEqual(fatti.disegnati, []);
    });
    stiliRisolti([TTG("DES_A", "descrizione")], ["descrizione"], ["DES_A"], (dopo, box, fatti) => {
        assert.strictEqual(dopo, box);
        assert.strictEqual(fatti.tolti, 0);
    }, true);
});

/* ---- Cambio foto della scheda e Aggiorna delle foto cambiate ---- */

test("cambio foto della scheda: la FNF-01 della foto ora in pagina esce anche per un cliente senza regole", () => {
    conMiddleware({}, () => {
        const { box, fatti } = boxFinto([FNF("123.jpg"), CSF_013], [{ label: "immagine$1", file: "123.jpg" }]);
        const riletti = [];
        const metodi = { schedeRefDati: [], segnalazioniDisattivate: () => false, seguiBoxRicostruito: () => true, rileggiSegnalazioniDellaScheda: b => { riletti.push(b); }, differenzeDaRifare: false };
        const salvati = {};
        Object.keys(metodi).forEach(k => { salvati[k] = Object.prototype.hasOwnProperty.call(schedaRef, k) ? { v: schedaRef[k] } : null; schedaRef[k] = metodi[k]; });
        const salvatoMiddlewareCampo = global.pluginMiddleware.getCampo;
        global.pluginMiddleware.getCampo = () => null;
        try {
            const dopo = schedaRef.aggiornaSegnalazioniFotoDelBox(box);
            assert.deepStrictEqual(fatti.disegnati, [[CSF_013]]);
            assert.deepStrictEqual(riletti, [dopo]);
        }
        finally {
            global.pluginMiddleware.getCampo = salvatoMiddlewareCampo;
            Object.keys(salvati).forEach(k => { if (salvati[k] == null) { delete schedaRef[k]; } else { schedaRef[k] = salvati[k].v; } });
        }
    });
});

test("Aggiorna di una foto cambiata: la FNF-01 esce e il report aperto lo sa; disattivate, niente", () => {
    conMiddleware({}, () => {
        global.pluginMiddleware.getCampo = () => null;
        const salvati = { ReportIntegrita: global.ReportIntegrita, disattivate: SchermataSegnalazioni.disattivate };
        const avvisati = [];
        global.ReportIntegrita = { vociDelBoxCambiate: b => { avvisati.push(b); } };
        try {
            SchermataSegnalazioni.disattivate = () => false;
            const { box, fatti } = boxFinto([FNF("2699490.png"), CSF_013], [{ label: "immagine$1", file: "2699490.png" }]);
            assert.strictEqual(SchermataSegnalazioni.togliVociFotoDopoAggiorna(box), true);
            assert.deepStrictEqual(fatti.disegnati, [[CSF_013]]);
            assert.strictEqual(avvisati.length, 1);

            SchermataSegnalazioni.disattivate = () => true;
            const altro = boxFinto([FNF("2699490.png")], [{ label: "immagine$1", file: "2699490.png" }]);
            assert.strictEqual(SchermataSegnalazioni.togliVociFotoDopoAggiorna(altro.box), false);
            assert.strictEqual(altro.fatti.tolti, 0);
        }
        finally {
            SchermataSegnalazioni.disattivate = salvati.disattivate;
            if (salvati.ReportIntegrita === undefined) { delete global.ReportIntegrita; } else { global.ReportIntegrita = salvati.ReportIntegrita; }
        }
    });
});

/* ---- Gli agganci nei flussi ---- */

test("il Fix foto della scheda, del pulsante e del ricollega passa da conVociDelFixFoto", () => {
    const foto = sorgente("reperimentoFoto/schedaFoto.js");
    assert.match(metodo(foto, "async proponiFixFoto("), /conVociDelFixFoto\(box, function \(\) \{\n\s+return SistemazioneFoto\.sistemaFotoDelBox\(box, referenza\);/);
    assert.match(sorgenteIndex, /var esitoFix = conVociDelFixFoto\(currentElement, function \(\) \{\n\s+return SistemazioneFoto\.sistemaFotoDelBox\(currentElement, referenza\);/);
    const ricollega = metodo(sorgente("reperimentoFoto/reperimentoFoto.js"), "async ricollegaFotoMassivo(");
    assert.match(ricollega, /const esitoFix = conVociDelFixFoto\(boxImpaginato, sistema\);/);
    assert.match(ricollega, /togliVociFotoNonPiuVere\(boxImpaginato,/);
    assert.match(ricollega, /avvisaVisteDelleVociTolte\(boxConVociTolte/);
    //Dopo il Fix foto dell'Applica P/S si prosegue con il box che la scheda segue.
    assert.match(foto, /await me\.proponiFixFoto\(box, "Modifiche salvate\. Applicare il Fix Foto automatico\?"\);\n(?:[^\n]*\n){2}\s+if \(me\.refSelected != null && me\.refSelected\.item != null && me\.refSelected\.item\.isValid\) \{\n\s+box = me\.refSelected\.item;/);
});

test("l'Aggiorna delle foto cambiate e le tre riscritture dei testi della scheda sono agganciati", () => {
    assert.match(metodo(sorgente("segnalazioni/schermata.js"), "aggiornaFotoCambiata("), /SchermataSegnalazioni\.togliVociFotoDopoAggiorna\(/);
    const scheda = sorgente("schedaRef.js");
    assert.match(metodo(scheda, "async applicaDescrizioneDaServer("), /applicaTagStringToInndTextFrame\(campo, contenuto, box\.geometricBounds\);\n[^\n]*\n\s+this\.togliStiliMancantiRisolti\(box, \[campo\]\);/);
    assert.match(metodo(scheda, "async applicaCampoDaServer("), /applicaTagStringToInndTextFrame\(campo, campoCompilato\.content, box\.geometricBounds\);\n[^\n]*\n\s+this\.togliStiliMancantiRisolti\(box, \[campo\]\);/);
    const salva = metodo(scheda, "salvaModifiche(schedaRef, codice, box, meccanica, page)");
    assert.match(salva, /applicaTagStringToInndTextFrame\(field, descr, box\.geometricBounds\);\n\s+campiRiscrittiConTag\.push\(field\);/);
    assert.strictEqual((salva.match(/me\.togliStiliMancantiRisolti\(/g) || []).length, 2);
});
