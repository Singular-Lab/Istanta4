/*
 * TASK-85ee9339: le etichette di impaginazione.
 *
 * Il modulo puro (cssFramework/etichetteImpaginazione.js), le etichette della ref nelle condizioni
 * (sovrastrutture.etichetteRefVere), il motore che li usa (sessione, condizioni, stato salvato delle
 * simulazioni, segnalazioni condizionali) con CssFramework caricato senza InDesign, gli agganci nel
 * sorgente e il primo uso nei dati di Edro21.
 *
 * Esecuzione: node --test tests/plugin/etichetteImpaginazione.test.js
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const etichette = require("../../plugin/cssFramework/etichetteImpaginazione");
const sovrastrutture = require("../../plugin/cssFramework/sovrastrutture");

/* ---- il modulo puro ---- */

test("i nomi si accendono una volta, senza spazi ai bordi, e senza lavagna non succede niente", () => {
    const lavagna = etichette.nuova();

    assert.deepStrictEqual(etichette.accendi(lavagna, [" Descr_Spostata_BSX ", "", null, "Descr_Spostata_BSX"]), ["Descr_Spostata_BSX"]);
    assert.deepStrictEqual(etichette.accendi(lavagna, ["Descr_Spostata_BSX", "Altra"]), ["Altra"]);
    assert.deepStrictEqual(etichette.elenco(lavagna), ["Descr_Spostata_BSX", "Altra"]);
    assert.deepStrictEqual(etichette.accendi(null, ["X"]), []);
    assert.deepStrictEqual(etichette.elenco(null), []);
});

test("l'asterisco vale qualunque testo e le maiuscole contano, come per le etichette degli elementi", () => {
    const lavagna = etichette.nuova();
    etichette.accendi(lavagna, ["Descr_Spostata_BSX"]);

    assert.strictEqual(etichette.accesa(lavagna, "Descr_Spostata_*"), true);
    assert.strictEqual(etichette.accesa(lavagna, "Descr_Spostata_BSX"), true);
    assert.strictEqual(etichette.accesa(lavagna, "descr_spostata_bsx"), false);
    assert.strictEqual(etichette.accesa(lavagna, "Descr_Spostata"), false);
    assert.strictEqual(etichette.accesa(lavagna, "Descr.Spostata_BSX"), false);
});

test("copia e ripristina: lo stato salvato e' indipendente e torna sulla stessa lavagna", () => {
    const lavagna = etichette.nuova();
    etichette.accendi(lavagna, ["A"]);
    const salvata = etichette.copia(lavagna);
    etichette.accendi(lavagna, ["B"]);
    assert.deepStrictEqual(etichette.elenco(salvata), ["A"]);

    etichette.ripristina(lavagna, salvata);
    assert.deepStrictEqual(etichette.elenco(lavagna), ["A"]);
    etichette.ripristina(lavagna, null);
    assert.deepStrictEqual(etichette.elenco(lavagna), ["A"]);
    assert.strictEqual(etichette.copia(null), null);
});

test("la parte sulle etichette di impaginazione: tutte quelle da trovare accese, nessuna di quelle da non trovare", () => {
    const lavagna = etichette.nuova();
    etichette.accendi(lavagna, ["Descr_Spostata_BSX"]);

    assert.strictEqual(etichette.parteEtichetteVera({ etichetteImpaginazioneDaTrovare: ["Descr_Spostata_BSX"] }, lavagna), true);
    assert.strictEqual(etichette.parteEtichetteVera({ etichetteImpaginazioneDaTrovare: ["Descr_Spostata_BSX", "Altra"] }, lavagna), false);
    assert.strictEqual(etichette.parteEtichetteVera({ etichetteImpaginazioneDaNonTrovare: ["Descr_Spostata_*"] }, lavagna), false);
    assert.strictEqual(etichette.parteEtichetteVera({ etichetteImpaginazioneDaNonTrovare: ["Altra"] }, lavagna), true);
    //Fuori sessione nessuna etichetta e' accesa.
    assert.strictEqual(etichette.parteEtichetteVera({ etichetteImpaginazioneDaTrovare: ["Descr_Spostata_BSX"] }, null), false);
    assert.strictEqual(etichette.parteEtichetteVera({ etichetteImpaginazioneDaNonTrovare: ["Descr_Spostata_BSX"] }, null), true);
    //Senza nomi la parte e' vera.
    assert.strictEqual(etichette.parteEtichetteVera({ etichetteImpaginazioneDaTrovare: [] }, null), true);
});

test("chi legge prima che si possa accendere qualcosa e' avvisato una volta per nome e per sessione", () => {
    const lavagna = etichette.nuova();
    const condizione = { etichetteImpaginazioneDaTrovare: ["A"], etichetteImpaginazioneDaNonTrovare: ["B"] };

    assert.deepStrictEqual(etichette.daAvvisare(lavagna, condizione), ["A", "B"]);
    assert.deepStrictEqual(etichette.daAvvisare(lavagna, condizione), []);
    lavagna.letturaValida = true;
    assert.deepStrictEqual(etichette.daAvvisare(lavagna, { etichetteImpaginazioneDaTrovare: ["C"] }), []);
    assert.deepStrictEqual(etichette.daAvvisare(null, condizione), []);
});

test("le segnalazioni condizionali delle voci: una per testo, senza testo vuoto, gravita' del bollino o warning", () => {
    const regole = etichette.segnalazioniDelBox([
        { nomiBox: ["BOX101"], segnalazioniCondizionali: [{ testo: "Code X-01: uno", gravita: " ERROR ", listSetCondizioni: [{ setCondizioni: [] }] }] },
        null,
        { nomiBox: [], segnalazioniCondizionali: [{ testo: "Code X-01: uno", gravita: "notifica" }, { testo: "  " }, { testo: "Code X-02: due", gravita: "grave" }] },
        { nomiBox: [] }
    ]);

    assert.deepStrictEqual(regole, [
        { testo: "Code X-01: uno", gravita: "error", listSetCondizioni: [{ setCondizioni: [] }] },
        { testo: "Code X-02: due", gravita: "warning", listSetCondizioni: [] }
    ]);
    assert.deepStrictEqual(etichette.segnalazioniDelBox(null), []);
});

/* ---- le etichette della ref nelle condizioni ---- */

test("le etichette della ref: nome esatto, senza maiuscole ne' spazi; senza ref, se chieste, la parte e' falsa", () => {
    const ref = { allEtichette: ["FRESCHISSIMI ", "BIOLOGICO"] };

    assert.strictEqual(sovrastrutture.etichetteRefVere(ref, ["freschissimi"], []), true);
    assert.strictEqual(sovrastrutture.etichetteRefVere(ref, ["BIO"], null), false);
    assert.strictEqual(sovrastrutture.etichetteRefVere(ref, [], ["BIO"]), true);
    assert.strictEqual(sovrastrutture.etichetteRefVere(ref, null, ["biologico"]), false);
    assert.strictEqual(sovrastrutture.etichetteRefVere(null, ["freschissimi"], []), false);
    assert.strictEqual(sovrastrutture.etichetteRefVere(null, [], ["freschissimi"]), false);
    assert.strictEqual(sovrastrutture.etichetteRefVere(null, [], [" "]), true, "non chiede niente");
    assert.strictEqual(sovrastrutture.etichetteRefVere({ allEtichette: null }, [], ["X"]), true);
});

/* ---- il motore ---- */

function caricaCssFramework() {
    const originale = Module._load;
    Module._load = function (richiesta) {
        return richiesta === "indesign" ? {} : originale.apply(this, arguments);
    };
    try {
        return require("../../plugin/CssFramework.js");
    }
    finally {
        Module._load = originale;
    }
}

const CssFramework = caricaCssFramework();

/// Una sessione di composizione per la durata della prova, chiusa anche se la prova fallisce.
function inSessione(prova) {
    const gettone = CssFramework.apriSessioneEtichette();
    try {
        return prova(gettone);
    }
    finally {
        CssFramework.chiudiSessioneEtichette(gettone);
    }
}

function accese() {
    return etichette.elenco(CssFramework.lavagnaEtichette);
}

function avvisi(prova) {
    const raccolti = [];
    const warn = console.warn;
    console.warn = messaggio => raccolti.push(String(messaggio));
    try {
        prova();
    }
    finally {
        console.warn = warn;
    }
    return raccolti;
}

const MAPPA = { base: { eliminato: false } };

test("la sessione si apre vuota, una composizione annidata non la riapre, e si chiude solo col suo gettone", () => {
    assert.strictEqual(CssFramework.lavagnaEtichette, null);
    inSessione(gettone => {
        assert.notStrictEqual(gettone, null);
        CssFramework.accendiEtichetteImpaginazione(["A"], "prova");
        const annidato = CssFramework.apriSessioneEtichette();
        assert.strictEqual(annidato, null);
        assert.deepStrictEqual(accese(), ["A"]);
        CssFramework.chiudiSessioneEtichette(annidato);
        assert.strictEqual(CssFramework.lavagnaEtichette, gettone);
    });
    assert.strictEqual(CssFramework.lavagnaEtichette, null);
    //fuori sessione accendere non fa niente
    assert.deepStrictEqual(CssFramework.accendiEtichetteImpaginazione(["A"], "prova"), []);
});

test("una sessione chiusa per un errore non lascia etichette al box successivo", () => {
    assert.throws(() => inSessione(() => {
        CssFramework.accendiEtichetteImpaginazione(["Descr_Spostata_BSX"], "prova");
        throw new Error("composizione interrotta");
    }));
    inSessione(() => assert.deepStrictEqual(accese(), []));
});

test("checkCondition legge le etichette accese nella sessione insieme alle altre parti della condizione", () => {
    const condizione = { elementiDaTrovare: ["base"], etichetteImpaginazioneDaTrovare: ["Descr_Spostata_BSX"] };
    inSessione(() => {
        CssFramework.segnaLetturaEtichetteValida();
        assert.strictEqual(CssFramework.checkCondition(MAPPA, {}, condizione, null), false);
        CssFramework.accendiEtichetteImpaginazione(["Descr_Spostata_BSX"], "prova");
        assert.strictEqual(CssFramework.checkCondition(MAPPA, {}, condizione, null), true);
        assert.strictEqual(CssFramework.checkCondition({}, {}, condizione, null), false, "l'elemento manca");
        assert.strictEqual(CssFramework.checkCondition(MAPPA, {}, { etichetteImpaginazioneDaNonTrovare: ["Descr_*"] }, null), false);
    });
    assert.strictEqual(CssFramework.checkCondition(MAPPA, {}, condizione, null), false, "fuori sessione e' tutto spento");
});

test("checkCondition legge le etichette della ref; senza ref la parte e' falsa", () => {
    const ref = { allEtichette: ["FRESCHISSIMI"] };
    assert.strictEqual(CssFramework.checkCondition(MAPPA, ref, { etichetteReferenzaDaTrovare: ["freschissimi"] }, null), true);
    assert.strictEqual(CssFramework.checkCondition(MAPPA, ref, { etichetteReferenzaDaNonTrovare: ["freschissimi"] }, null), false);
    assert.strictEqual(CssFramework.checkCondition(MAPPA, null, { etichetteReferenzaDaNonTrovare: ["freschissimi"] }, null), false);
});

test("una condizione senza le chiavi nuove non tocca la lavagna: un suo guasto non spegne le condizioni di sempre", () => {
    const vero = CssFramework.etichetteImpaginazioneVere;
    CssFramework.etichetteImpaginazioneVere = () => { throw new Error("lavagna guasta"); };
    try {
        assert.strictEqual(CssFramework.checkCondition(MAPPA, {}, { elementiDaTrovare: ["base"] }, null), true);
        assert.strictEqual(CssFramework.checkAllConditions(MAPPA, {}, [{ setCondizioni: [{ elementiDaTrovare: ["base"] }] }], null), true);
    }
    finally {
        CssFramework.etichetteImpaginazioneVere = vero;
    }
});

test("una regola che legge le etichette prima del fix foto lo dice in console (CSF-36), una volta; dopo no", () => {
    const condizione = { etichetteImpaginazioneDaTrovare: ["Descr_Spostata_BSX"] };
    inSessione(() => {
        const prima = avvisi(() => {
            CssFramework.checkCondition(MAPPA, {}, condizione, null);
            CssFramework.checkCondition(MAPPA, {}, condizione, null);
        });
        assert.strictEqual(prima.filter(a => a.includes("CSF-36") && a.includes("Descr_Spostata_BSX")).length, 1, prima.join("\n"));

        CssFramework.segnaLetturaEtichetteValida();
        assert.deepStrictEqual(avvisi(() => CssFramework.checkCondition(MAPPA, {}, { etichetteImpaginazioneDaTrovare: ["Altra"] }, null)), []);
    });
    //fuori sessione (la passata preliminare sul modello) nessun avviso
    assert.deepStrictEqual(avvisi(() => CssFramework.checkCondition(MAPPA, {}, condizione, null)), []);
});

test("lo stato del motore salvato dalle simulazioni rimette le etichette com'erano; uno stato senza lavagna non la tocca", () => {
    inSessione(() => {
        CssFramework.accendiEtichetteImpaginazione(["A"], "prova");
        const salvato = CssFramework.salvaStatoMotore();
        CssFramework.accendiEtichetteImpaginazione(["B"], "variante perdente");
        CssFramework.ripristinaStatoMotore(salvato);
        assert.deepStrictEqual(accese(), ["A"]);

        CssFramework.accendiEtichetteImpaginazione(["C"], "prova");
        CssFramework.ripristinaStatoMotore(Object.assign({}, salvato, { lavagnaEtichette: null }));
        assert.deepStrictEqual(accese(), ["A", "C"]);
    });
});

/* ---- le segnalazioni condizionali nel motore ---- */

const FMT = "Code FMT-01: descrizione spostata";
const CON_ETICHETTA = [{ setCondizioni: [{ etichetteImpaginazioneDaTrovare: ["Descr_Spostata_BSX"] }] }];

/// Il box, le voci del contesto e le condizioni valutate con checkAllConditions sulla mappa vuota;
/// addSegnalazione raccoglie quello che arriva al bollino.
function conSegnalazioni(voci, prova) {
    const box = { label: "BOX101", isValid: true };
    const bollino = [];
    const vere = { contestoCss: CssFramework.contestoCss, condizioniVere: CssFramework.condizioniVere, addSegnalazione: global.addSegnalazione };
    CssFramework.contestoCss = { etichettaBox: voci.etichettaBox || "BOX101", DBallineamenti: voci.kit, DBDefault: voci.kitDefault || [] };
    CssFramework.condizioniVere = (b, list, ref) => CssFramework.checkAllConditions({}, ref, list, b);
    global.addSegnalazione = (msg, gravita) => bollino.push({ msg, gravita });
    try {
        prova(box);
    }
    finally {
        CssFramework.contestoCss = vere.contestoCss;
        CssFramework.condizioniVere = vere.condizioniVere;
        global.addSegnalazione = vere.addSegnalazione;
    }
    return bollino;
}

test("una segnalazione condizionale va nel bollino quando la condizione e' vera, una volta anche se dichiarata in piu' voci", () => {
    const regola = { testo: FMT, gravita: "warning", listSetCondizioni: CON_ETICHETTA };
    const voci = { kit: [{ nomiBox: ["BOX101"], segnalazioniCondizionali: [regola] }, { nomiBox: [], segnalazioniCondizionali: [regola] }] };
    const bollino = conSegnalazioni(voci, box => inSessione(() => {
        CssFramework.applicaSegnalazioniCondizionali(box, {});
        CssFramework.accendiEtichetteImpaginazione(["Descr_Spostata_BSX"], "variante descrizioneInBasso");
        CssFramework.applicaSegnalazioniCondizionali(box, {});
    }));

    assert.deepStrictEqual(bollino, [{ msg: FMT, gravita: "warning" }]);
});

test("senza segnalazioni condizionali, o col contesto di un altro box, il bollino non cambia", () => {
    assert.deepStrictEqual(conSegnalazioni({ kit: [{ nomiBox: ["BOX101"] }] }, box => CssFramework.applicaSegnalazioniCondizionali(box, {})), []);
    const voci = { etichettaBox: "BOX1", kit: [{ nomiBox: [], segnalazioniCondizionali: [{ testo: "Code X-01: sempre" }] }] };
    assert.deepStrictEqual(conSegnalazioni(voci, box => CssFramework.applicaSegnalazioniCondizionali(box, {})), []);
});

test("una sovrastruttura con segnalazioni condizionali lo dice in console e non le applica", () => {
    let voce;
    const detti = avvisi(() => {
        voce = sovrastrutture.fondiOperazioni({ nomiBox: ["BOX101"] }, { segnalazioniCondizionali: [{ testo: FMT }] });
    });
    assert.ok(detti.some(a => a.includes("CSF-36")), detti.join("\n"));
    assert.strictEqual(voce.segnalazioniCondizionali, undefined);
});

/* ---- gli agganci nel sorgente: l'ordine, non la forma ---- */

const RADICE = path.join(__dirname, "..", "..");
function sorgente(relativo) {
    return fs.readFileSync(path.join(RADICE, "plugin", relativo), "utf8").replace(/\r/g, "");
}

test("la composizione del box e' una sessione chiusa nel finally, e le segnalazioni condizionali arrivano dopo gli elementi da posizionare", () => {
    const index = sorgente("indexNew.js");
    const involucro = index.substring(index.indexOf("async function callAllOperationFixBox("), index.indexOf("async function componiBoxCss("));
    const apre = involucro.indexOf("CssFramework.apriSessioneEtichette()");
    const compone = involucro.indexOf("await componiBoxCss(");
    const chiude = involucro.indexOf("CssFramework.chiudiSessioneEtichette(sessioneEtichette)");
    assert.ok(apre > 0 && compone > apre && chiude > compone && involucro.lastIndexOf("finally", chiude) > compone);

    const corpo = index.substring(index.indexOf("async function componiBoxCss("));
    const posizionare = corpo.indexOf("CssFramework.applicaElementiDaPosizionare(boxImpaginato)");
    const condizionali = corpo.indexOf("CssFramework.applicaSegnalazioniCondizionali(boxImpaginato, itemRef)");
    assert.ok(posizionare > 0 && condizionali > posizionare);
    assert.ok(condizionali < corpo.indexOf("CssFramework.controllaSegnalazioniConflittiPendenti(boxImpaginato)"));
});

test("il ricollegamento delle foto apre una sessione per ogni box", () => {
    const reperimento = sorgente(path.join("reperimentoFoto", "reperimentoFoto.js"));
    const apre = reperimento.indexOf("CssFramework.apriSessioneEtichette()");
    const sistema = reperimento.indexOf("SistemazioneFoto.sistemaFotoAllImpaginazione(boxImpaginato, referenzaFixFoto");
    const chiude = reperimento.indexOf("CssFramework.chiudiSessioneEtichette(sessioneEtichette)");
    assert.ok(apre > 0 && sistema > apre && chiude > sistema);
    assert.ok(reperimento.lastIndexOf("for (let codiceGruppo in mappaGruppi)", apre) > 0, "dentro il ciclo sui box");
});

test("nelle simulazioni le condizioni si valutano dopo il ritorno alla base, e la vincente accende dopo il ripristino", () => {
    const foto = sorgente(path.join("sistemazioneFoto", "sistemazioneFoto.js"));
    const simulazioni = foto.substring(foto.indexOf("eseguiSimulazioni(box, varianti) {"));
    const torna = simulazioni.indexOf("tornaAllaBase();");
    assert.ok(torna > 0 && torna < simulazioni.indexOf("css.condizioniVere(box, variante.listSetCondizioni"));
    const ripristino = simulazioni.indexOf("this.spazioPronto = {");
    const accensione = simulazioni.indexOf("css.accendiEtichetteImpaginazione(elenco[vincente].attivaEtichette");
    assert.ok(ripristino > 0 && accensione > ripristino);
});

/* ---- Edro21 ---- */

test("Edro21: la variante descrizioneInBasso dei box nuovi accende Descr_Spostata_BSX e ogni kit del volantino la segnala con FMT-01", () => {
    const file = JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json"), "utf8"));
    const db = file.dbRidimensionamentiAllineamenti;

    const perBox = db.fixFoto.perBox.find(p => p.nomiBox.includes("BOX101"));
    const inBasso = perBox.sequenza[0].varianti.find(v => v.nome === "descrizioneInBasso");
    assert.deepStrictEqual(inBasso.attivaEtichette, ["Descr_Spostata_BSX"]);
    const cssSequenzaOperazioni = require("../../plugin/cssFramework/sequenzaOperazioni");
    assert.deepStrictEqual(cssSequenzaOperazioni.normalizzaSequenza(perBox.sequenza)[0].varianti.find(v => v.nome === "descrizioneInBasso").attivaEtichette,
        ["Descr_Spostata_BSX"]);

    const volantino = db.modificheCssPerKit.filter(k => JSON.stringify(k.kit.kitTipoLavorazioniValide) === "[1]");
    assert.ok(volantino.length > 0);
    volantino.forEach(k => {
        const regole = etichette.segnalazioniDelBox([k.operazioniPerBox.find(o => o.nomiBox.length === 0)]);
        const fmt = regole.find(r => r.testo.startsWith("Code FMT-01: "));
        assert.ok(fmt, JSON.stringify(k.kit));
        assert.strictEqual(fmt.gravita, "warning");
        assert.deepStrictEqual(fmt.listSetCondizioni[0].setCondizioni[0].etichetteImpaginazioneDaTrovare, ["Descr_Spostata_BSX"]);
    });
});
