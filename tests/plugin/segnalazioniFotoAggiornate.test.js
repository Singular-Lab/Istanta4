/*
 * IST-631: la PSD-01 di Edro21 (foto che non e' un psd) si calcolava solo impaginando il box, e il Fix
 * referenza la teneva nel bollino perche' non ripiazza le foto. Impaginato il psd da Foto P/S, la
 * segnalazione restava. Ora i tre cambi foto di Foto P/S - Carica foto da file (updateImmagine), foto
 * dell'archivio (updateImmagineEsistente) e Applica delle spunte P/S - ricalcolano nel bollino le
 * segnalazioni personalizzate sul nome delle foto, con i nomi del dato come l'impaginazione: quella della
 * foto di prima sparisce, quella della foto nuova compare, le altre restano; se non cambia niente il
 * bollino non si riscrive, e con le segnalazioni disattivate non si tocca.
 * Lo stesso vale per i pulsanti delle righe di errore di Foto P/S (impagina, ricollega, aggiorna), e il
 * pulsante di download della riga, scaricata la foto, la impagina da solo invece di chiedere di ricollegarla.
 *
 * Segnalazioni si prova su box finti; schedaRef (con schedaFoto dentro) si carica sotto Node con la
 * configurazione vera di Edro21 e i due metodi veri di pluginMiddleware presi dal sorgente.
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

const RADICE = path.join(__dirname, "..", "..");
const customEdro21 = JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json"), "utf8"));

/// Un metodo di pluginMiddleware com'e' nel sorgente, dalla sua firma alla chiusura.
function metodo(sorgente, firma) {
    const inizio = sorgente.indexOf("    " + firma + " {");
    assert.ok(inizio >= 0, firma + " non trovato in pluginMiddleware.js: il test va aggiornato");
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

const PSD_JPG = { g: "warning", c: "PSD-01", t: "Code PSD-01 La foto 123.jpg non e' un psd" };
const CSF_013 = { g: "warning", c: "CSF-013", t: "Code CSF-013 la descrizione tocca la foto" };
const CSF_009 = { g: "error", c: "CSF-009", t: "Code CSF-009 fuori dalla griglia" };

/// Un box finto con un bollino che porta le voci date (nessun bollino se sono vuote). Utility.addBollinoCustom
/// finta disegna il bollino nuovo e restituisce un box rigruppato, come quella vera.
function boxConBollino(voci) {
    const fatti = { tolti: 0, disegnati: [] };
    const box = { isValid: true, allPageItems: [], ovals: [] };
    if (voci.length > 0) {
        box.allPageItems.push({ label: etichettaSegnalazioni.scrivi(voci), remove() { fatti.tolti++; box.allPageItems = box.allPageItems.filter(e => e !== this); } });
    }
    global.Utility = {
        addBollinoCustom(b, testo, colore, x, posizione, y, z, etichetta) {
            const rigruppato = { isValid: true, allPageItems: [{ label: etichetta, remove() { } }], ovals: [], rigruppato: true };
            fatti.disegnati.push({ colore, voci: etichettaSegnalazioni.leggi(etichetta) });
            return rigruppato;
        }
    };
    return { box, fatti };
}

/* ---- Segnalazioni: le voci dopo il cambio foto ---- */

test("la PSD-01 della foto di prima sparisce, le altre segnalazioni restano", () => {
    const esito = Segnalazioni.vociConFotoAggiornate([PSD_JPG, CSF_013], ["PSD-01"], []);
    assert.strictEqual(esito.cambiate, true);
    assert.deepStrictEqual(esito.voci, [CSF_013]);
});

test("la foto nuova che non e' un psd porta la sua PSD-01", () => {
    const nuova = { g: "warning", c: "PSD-01", t: "Code PSD-01 La foto 456.jpg non e' un psd" };
    const esito = Segnalazioni.vociConFotoAggiornate([PSD_JPG, CSF_013], ["PSD-01"], [nuova]);
    assert.strictEqual(esito.cambiate, true);
    assert.deepStrictEqual(esito.voci, [CSF_013, nuova]);
});

test("se il ricalcolo da' le stesse voci, anche in un altro ordine, non cambia niente", () => {
    const esito = Segnalazioni.vociConFotoAggiornate([PSD_JPG, CSF_013], ["PSD-01"], [Object.assign({}, PSD_JPG)]);
    assert.strictEqual(esito.cambiate, false);
    assert.strictEqual(Segnalazioni.vociConFotoAggiornate([CSF_013], ["PSD-01"], []).cambiate, false);
    assert.strictEqual(Segnalazioni.vociConFotoAggiornate([], ["PSD-01"], []).cambiate, false);
});

test("senza codici sulle foto niente cambia, e le voci ricalcolate senza quei codici non entrano", () => {
    assert.strictEqual(Segnalazioni.vociConFotoAggiornate([PSD_JPG], [], []).cambiate, false);
    assert.strictEqual(Segnalazioni.vociConFotoAggiornate([CSF_013], ["PSD-01"], [CSF_009]).cambiate, false);
});

test("nel box: bollino ridisegnato con le voci che restano, del colore che resta", () => {
    const { box, fatti } = boxConBollino([CSF_009, PSD_JPG]);
    const esito = Segnalazioni.aggiornaVociFoto(box, ["PSD-01"], []);
    const nuovo = esito.box;
    assert.strictEqual(esito.cambiate, true);
    assert.strictEqual(nuovo.rigruppato, true);
    assert.deepStrictEqual(fatti.disegnati, [{ colore: "red", voci: [CSF_009] }]);
});

test("nel box: l'ultima segnalazione sparisce e il bollino con lei, senza rigruppare", () => {
    const { box, fatti } = boxConBollino([PSD_JPG]);
    const esito = Segnalazioni.aggiornaVociFoto(box, ["PSD-01"], []);
    //Il box e' lo stesso, ma le voci sono cambiate: chi le mostra le deve rileggere.
    assert.deepStrictEqual(esito, { box: box, cambiate: true });
    assert.strictEqual(fatti.tolti, 1);
    assert.deepStrictEqual(fatti.disegnati, []);
    assert.deepStrictEqual(Segnalazioni.leggiDalBox(box), []);
});

test("nel box: se non cambia niente il bollino non si tocca", () => {
    const { box, fatti } = boxConBollino([CSF_013]);
    assert.deepStrictEqual(Segnalazioni.aggiornaVociFoto(box, ["PSD-01"], []), { box: box, cambiate: false });
    assert.strictEqual(fatti.tolti, 0);
    assert.deepStrictEqual(fatti.disegnati, []);
});

/* ---- schedaFoto: il ricalcolo con il dato della scheda ---- */

/// Prova aggiornaSegnalazioniFotoDelBox con la configurazione data, le schede date e il bollino dato.
function conScheda(opzioni, prova) {
    const { box, fatti } = boxConBollino(opzioni.voci);
    const salvato = global.pluginMiddleware;
    global.pluginMiddleware = middleware(opzioni.configurazione || customEdro21);
    const originali = { schedeRefDati: schedaRef.schedeRefDati, segnalazioniDisattivate: schedaRef.segnalazioniDisattivate, seguiBoxRicostruito: schedaRef.seguiBoxRicostruito, rileggiSegnalazioniDellaScheda: schedaRef.rileggiSegnalazioniDellaScheda };
    const seguiti = [];
    const riletti = [];
    schedaRef.schedeRefDati = opzioni.schede;
    schedaRef.segnalazioniDisattivate = () => opzioni.disattivate === true;
    schedaRef.seguiBoxRicostruito = b => { seguiti.push(b); return true; };
    schedaRef.rileggiSegnalazioniDellaScheda = b => { riletti.push(b); };
    try {
        const nuovo = schedaRef.aggiornaSegnalazioniFotoDelBox(box);
        prova(nuovo, box, fatti, seguiti, riletti);
    }
    finally {
        Object.keys(originali).forEach(k => { schedaRef[k] = originali[k]; });
        if (salvato === undefined) { delete global.pluginMiddleware; } else { global.pluginMiddleware = salvato; }
    }
}

const scheda = (codice, stato, foto) => ({ recordInTracciato: { "Referenza.Codice": codice, StatoSelezione: stato, "Foto.Nome": foto } });

test("Edro21: impaginato il psd della primaria, la sua PSD-01 sparisce e il CSF-013 resta", () => {
    conScheda({ voci: [PSD_JPG, CSF_013], schede: [scheda("123", 1, "123.psd")] }, (nuovo, box, fatti, seguiti) => {
        assert.deepStrictEqual(fatti.disegnati, [{ colore: "orange", voci: [CSF_013] }]);
        //Il box rigruppato: la scheda e la selezione lo seguono.
        assert.strictEqual(nuovo.rigruppato, true);
        assert.deepStrictEqual(seguiti, [nuovo]);
    });
});

test("Edro21: la PSD-01 era l'unica segnalazione, il bollino sparisce", () => {
    conScheda({ voci: [PSD_JPG], schede: [scheda("123", 1, "123.PSD")] }, (nuovo, box, fatti, seguiti, riletti) => {
        assert.strictEqual(nuovo, box);
        assert.strictEqual(fatti.tolti, 1);
        assert.deepStrictEqual(seguiti, []);
        //Il caso della traccia di IST-631: il box non si rigruppa, ma l'elenco della scheda si rilegge.
        assert.deepStrictEqual(riletti, [box]);
    });
});

test("Edro21: un jpg al posto del psd porta la PSD-01; contano primaria e secondarie, non le non selezionate", () => {
    conScheda({
        voci: [],
        schede: [scheda("123", 1, "123.psd"), scheda("124", 2, "124_1_T5.JPG"), scheda("125", 3, "125.jpg"), scheda("126", 2, "")]
    }, (nuovo, box, fatti) => {
        assert.strictEqual(fatti.disegnati.length, 1);
        assert.deepStrictEqual(fatti.disegnati[0].voci.map(v => v.t), ["Code PSD-01 La foto 124_1_T5.JPG non e' un psd"]);
    });
});

test("Edro21: la foto di prima e' ancora un jpg, la PSD-01 resta e il bollino non si riscrive", () => {
    conScheda({ voci: [PSD_JPG], schede: [scheda("123", 1, "123.jpg")] }, (nuovo, box, fatti) => {
        assert.strictEqual(nuovo, box);
        assert.strictEqual(fatti.tolti, 0);
        assert.deepStrictEqual(fatti.disegnati, []);
    });
});

test("con le segnalazioni disattivate il bollino non si tocca", () => {
    conScheda({ voci: [PSD_JPG], schede: [scheda("123", 1, "123.psd")], disattivate: true }, (nuovo, box, fatti) => {
        assert.strictEqual(nuovo, box);
        assert.strictEqual(fatti.tolti, 0);
    });
});

test("un cliente senza regole sul nome della foto non tocca il bollino", () => {
    conScheda({ voci: [PSD_JPG], schede: [scheda("123", 1, "123.jpg")], configurazione: {} }, (nuovo, box, fatti) => {
        assert.strictEqual(nuovo, box);
        assert.strictEqual(fatti.tolti, 0);
        assert.deepStrictEqual(fatti.disegnati, []);
    });
});

test("bollino riscritto: la scheda rilegge le sue segnalazioni dal box nuovo", () => {
    conScheda({ voci: [PSD_JPG, CSF_013], schede: [scheda("123", 1, "123.psd")] }, (nuovo, box, fatti, seguiti, riletti) => {
        assert.notStrictEqual(nuovo, box);
        assert.deepStrictEqual(riletti, [nuovo]);
    });
});

test("bollino invariato: la scheda non rilegge niente", () => {
    conScheda({ voci: [PSD_JPG], schede: [scheda("123", 1, "123.jpg")] }, (nuovo, box, fatti, seguiti, riletti) => {
        assert.strictEqual(nuovo, box);
        assert.deepStrictEqual(riletti, []);
    });
});

test("la rilettura della scheda: voci dal box, segnalino, icona della pagina", () => {
    const chiamate = [];
    const finta = Object.assign(Object.create(schedaRef), {
        leggiVociBollino(b) { chiamate.push(["voci", b.id]); },
        aggiornaPulsanteSegnalazioni() { chiamate.push(["segnalino"]); }
    });
    const SchermataVera = require("../../plugin/segnalazioni/schermata.js");
    const controllaPagine = SchermataVera.controllaPagine;
    SchermataVera.controllaPagine = pagine => chiamate.push(["pagine", pagine]);
    try {
        finta.rileggiSegnalazioniDellaScheda({ id: 7, isValid: true, parentPage: { name: "3" } });
    }
    finally {
        SchermataVera.controllaPagine = controllaPagine;
    }
    assert.deepStrictEqual(chiamate, [["voci", 7], ["segnalino"], ["pagine", ["3"]]]);
});

/* ---- i tre cambi foto di Foto P/S ---- */

const schedaFoto = leggiFileDelPlugin("reperimentoFoto/schedaFoto.js").replace(/\r/g, "");

/// Il corpo di un metodo di schedaFoto, dalla firma alla firma del metodo dopo.
function corpo(firma, firmaDopo) {
    const inizio = schedaFoto.indexOf("\n    " + firma);
    const fine = schedaFoto.indexOf("\n    " + firmaDopo, inizio);
    assert.ok(inizio >= 0 && fine > inizio, firma + " non trovato in schedaFoto.js: il test va aggiornato");
    return schedaFoto.substring(inizio, fine);
}

test("Carica foto, foto dell'archivio e Applica ricalcolano le segnalazioni prima di ridisegnare Foto P/S", () => {
    const ricalcolo = /box = me\.aggiornaSegnalazioniFotoDelBox\(box\);\s*(\/\/[^\n]*\n\s*)*/;
    const carica = corpo("async updateImmagine(", "async updateImmagineEsistente(");
    assert.match(carica, /box = me\.aggiornaSegnalazioniFotoDelBox\(box\);\s*await me\.EditFotoPrimarieSecondarie\(box\);/);
    const archivio = corpo("async updateImmagineEsistente(", "riquadroDellaReferenzaConFoto(");
    assert.match(archivio, /box = me\.aggiornaSegnalazioniFotoDelBox\(box\);\s*await me\.EditFotoPrimarieSecondarie\(box\);/);
    //Applica: dopo il riscaricamento della scheda e l'allineamento (un box rifatto ha gia' le sue), prima del Fix Foto.
    const applica = corpo("async EditFotoPrimarieSecondarie(box)", "decisioneExtraDellaFoto(");
    assert.match(applica, /var esitoAllineamento = await me\.allineaBoxDopoSalvataggioPS[\s\S]*?box = me\.aggiornaSegnalazioniFotoDelBox\(box\);[\s\S]*?await me\.proponiFixFoto\(box,/);
    assert.ok(ricalcolo.test(applica));
});

/* ---- i pulsanti delle righe di errore di Foto P/S ---- */

/// Le globali e i metodi della scheda che i pulsanti delle righe usano, finti, con il registro delle chiamate.
async function conRighe({ neiLinks = true, scaricamentoRiuscito = true, impaginazioneInErrore = false } = {}, prova) {
    const chiamate = [];
    const primaria = { id: 1 };
    const salvate = { FotoPlacer: global.FotoPlacer, ReperimentoFoto: global.ReperimentoFoto, messaggioUtente: global.messaggioUtente };
    const riquadro = nome => ({ id: nome === "primaria" ? 1 : 2, sendToBack(dietro) { chiamate.push(["dietro", dietro.id]); } });
    global.FotoPlacer = {
        updateFoto(nome, box, rettangolo, codice) {
            chiamate.push(["impagina", nome, rettangolo, codice]);
            return { box: "box rifatto", fotoRectangle: riquadro(rettangolo) };
        }
    };
    global.ReperimentoFoto = {
        avviaSyncPacchettoFoto(modo, callback, codici) {
            chiamate.push(["scarica", modo, codici]);
            //Come il modo 2 vero: la callback solo a scaricamento riuscito.
            return scaricamentoRiuscito ? callback() : undefined;
        },
        fotoPresenteNeiLinks(nome) {
            chiamate.push(["nei links", nome]);
            return neiLinks;
        },
        async impaginaFotoAppenaDisponibile(nome, box, rettangolo, codice) {
            chiamate.push(["impagina con nuovo tentativo", nome, rettangolo, codice]);
            if (impaginazioneInErrore) { throw new Error("InDesign non risponde"); }
            return { box: "box rifatto", fotoRectangle: riquadro(rettangolo) };
        }
    };
    global.messaggioUtente = (testo, tipo) => chiamate.push(["messaggio", tipo]);
    const originali = { aggiornaSegnalazioniFotoDelBox: schedaRef.aggiornaSegnalazioniFotoDelBox, EditFotoPrimarieSecondarie: schedaRef.EditFotoPrimarieSecondarie };
    schedaRef.aggiornaSegnalazioniFotoDelBox = box => { chiamate.push(["segnalazioni", box]); return "box col bollino nuovo"; };
    schedaRef.EditFotoPrimarieSecondarie = box => { chiamate.push(["ridisegna", box]); };
    try {
        await prova(chiamate, { rectangle: primaria });
    }
    finally {
        Object.keys(originali).forEach(k => { schedaRef[k] = originali[k]; });
        Object.keys(salvate).forEach(k => { if (salvate[k] === undefined) { delete global[k]; } else { global[k] = salvate[k]; } });
    }
}

test("impagina e ricollega dalla riga: foto nel riquadro, dietro la primaria, poi le segnalazioni", async () => {
    await conRighe({}, async (chiamate, fotoPrimaria) => {
        const box = schedaRef.impaginaFotoDallaRiga("123.psd", "box", "secondaria", "123", fotoPrimaria);
        assert.strictEqual(box, "box col bollino nuovo");
        assert.deepStrictEqual(chiamate, [
            ["impagina", "123.psd", "secondaria", "123"],
            ["dietro", 1],
            ["segnalazioni", "box rifatto"]
        ]);
    });
});

test("ricollegando la primaria stessa non la si manda dietro a se stessa", async () => {
    await conRighe({}, async (chiamate, fotoPrimaria) => {
        schedaRef.impaginaFotoDallaRiga("123.psd", "box", "primaria", "123", fotoPrimaria);
        assert.ok(!chiamate.some(c => c[0] === "dietro"));
        assert.ok(chiamate.some(c => c[0] === "segnalazioni"));
    });
});

test("download dalla riga riuscito: la foto si impagina da sola, le segnalazioni si ricalcolano e Foto P/S si ridisegna", async () => {
    await conRighe({}, async (chiamate, fotoPrimaria) => {
        await schedaRef.scaricaEImpaginaDallaRiga("123.psd", "box", "secondaria", "123", fotoPrimaria);
        assert.deepStrictEqual(chiamate, [
            ["scarica", 2, ["123"]],
            ["nei links", "123.psd"],
            ["impagina con nuovo tentativo", "123.psd", "secondaria", "123"],
            ["dietro", 1],
            ["segnalazioni", "box rifatto"],
            ["ridisegna", "box col bollino nuovo"]
        ]);
    });
});

test("download dalla riga senza il file nei Links: il box non cambia e Foto P/S ripropone lo scaricamento", async () => {
    await conRighe({ neiLinks: false }, async (chiamate, fotoPrimaria) => {
        await schedaRef.scaricaEImpaginaDallaRiga("123.psd", "box", null, "123", fotoPrimaria);
        assert.deepStrictEqual(chiamate, [
            ["scarica", 2, ["123"]],
            ["nei links", "123.psd"],
            ["ridisegna", "box"]
        ]);
    });
});

test("download non riuscito: niente impaginazione, niente ricalcolo", async () => {
    await conRighe({ scaricamentoRiuscito: false }, async (chiamate, fotoPrimaria) => {
        await schedaRef.scaricaEImpaginaDallaRiga("123.psd", "box", null, "123", fotoPrimaria);
        assert.deepStrictEqual(chiamate, [["scarica", 2, ["123"]]]);
    });
});

test("foto scaricata ma impaginazione in errore: avviso e Foto P/S si ridisegna lo stesso", async () => {
    await conRighe({ impaginazioneInErrore: true }, async (chiamate, fotoPrimaria) => {
        await schedaRef.scaricaEImpaginaDallaRiga("123.psd", "box", null, "123", fotoPrimaria);
        assert.ok(chiamate.some(c => c[0] === "messaggio" && c[1] === "warning"));
        assert.deepStrictEqual(chiamate[chiamate.length - 1], ["ridisegna", "box"]);
        assert.ok(!chiamate.some(c => c[0] === "segnalazioni"));
    });
});

test("le righe di errore di Foto P/S usano i due pulsanti: nessun download che ridisegna soltanto", () => {
    const schermata = corpo("async EditFotoPrimarieSecondarie(box)", "decisioneExtraDellaFoto(");
    assert.doesNotMatch(schermata, /avviaSyncPacchettoFoto\(2,/);
    assert.doesNotMatch(schermata, /FotoPlacer\.updateFoto\(fotoNomeDato/);
    assert.strictEqual((schermata.match(/me\.scaricaEImpaginaDallaRiga\(fotoNomeDato, box, /g) || []).length, 3);
    assert.strictEqual((schermata.match(/box = me\.impaginaFotoDallaRiga\(fotoNomeDato, box, /g) || []).length, 3);
});
