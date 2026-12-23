/*
 * I20-1304: la foto P/S cambiata dall'operatore nel box si porta su Istanta, invece di reimpaginare.
 *
 * Quando l'agenzia mette nel box un'altra foto (stesso nome con un file diverso, o un nome nuovo) il
 * Plugin la segnalava come "foto non corrispondente" o "foto in piu'" e offriva solo di tornare alla
 * foto del server: reimpaginare o riscaricare. Ma il box e' giusto: e' il dato di Istanta che va
 * aggiornato. «Aggiorna Istanta con la foto del box» carica il file collegato al riquadro per la
 * referenza del riquadro, solo per questa lavorazione o per tutte come risponde l'operatore, senza
 * toccare il box, e riscarica la scheda.
 *
 * TASK-dc0c0350: solo per questa lavorazione si puo' sempre. Con il nome di una foto dell'archivio
 * Istanta rinomina la foto in nome_soloLavorazione_N: il Plugin scrive il file col nome nuovo nei Links
 * e ricollega il riquadro a quello, senza reimpaginare.
 *
 * schedaRef.js (con schedaFoto.js mescolato dentro) si carica sotto Node: InDesign, uxp, le finestre e
 * il server sono finti.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const confronti = require("../../plugin/confronti.js");
const schedaRef = require("../../plugin/schedaRef.js");
const XMLHttpRequestClient = require("../../plugin/XMLHttpRequestClient.js");

//Il file e' quello del server ma il riquadro non e' aggiornato in InDesign.
const NON_CORRISPONDENTE = confronti.segnalazioniFotoCollegata({ nomeFoto: "6771109_1_AD.psd", hash: "ABC" }, { missing: false, mismatch: true, hash: "ABC" }, false, "")[0];
//IST-642: stesso nome e un file diverso da quello di Istanta.
const NUOVA_VERSIONE = confronti.segnalazioniFotoCollegata({ nomeFoto: "6771109_1_AD.psd", hash: "ABC" }, { missing: false, mismatch: false, hash: "DEF" }, false, "")[0];
const IN_PIU = { label: "680443_2_AD.psd", difference: "foto in più nel box: 680443_2_AD.psd" };
const MANCANTE = { label: "680443_1_AD.psd", difference: "foto mancante nel box: 680443_1_AD.psd", tipo: "mancante", tipoElemento: "foto", chiave: "680443_1_AD.psd" };

/* ---- quali differenze la offrono ---- */

test("la foto non corrispondente e la foto in piu' nel box si portano su Istanta", () => {
    assert.strictEqual(NON_CORRISPONDENTE.difference, "foto non corrispondente nel box: 6771109_1_AD.psd");
    assert.strictEqual(schedaRef.portaFotoDelBoxSuIstanta(NON_CORRISPONDENTE), true);
    assert.strictEqual(schedaRef.portaFotoDelBoxSuIstanta(IN_PIU), true);
});

test("la nuova versione della foto sul server offre ancora di portare la foto del box su Istanta", () => {
    assert.strictEqual(NUOVA_VERSIONE.difference, "è stata caricata una nuova versione di questa foto sul server: 6771109_1_AD.psd");
    assert.strictEqual(schedaRef.portaFotoDelBoxSuIstanta(NUOVA_VERSIONE), true);
});

test("foto mancante, da ricollegare, assente dalla cartella, foto extra, testi e segnaposto non la offrono", () => {
    const foto = { nomeFoto: "6771109_1_AD.psd", hash: "ABC" };
    const daRicollegare = confronti.segnalazioniFotoCollegata(foto, { missing: true }, true, "/Links/6771109_1_AD.psd")[0];
    const assente = confronti.segnalazioniFotoCollegata(foto, { missing: true }, false, "")[0];
    [
        MANCANTE,
        daRicollegare,
        assente,
        { label: "SDB", difference: "foto extra con immagine diversa da quella del server: nel box A.png, sul server B.png", tipo: "immagineExtraCambiata", sigla: "SDB" },
        { label: "Logo_SDB.png", difference: "foto extra in più nel box originale: Logo_SDB.png", tipo: "extraInPiu", sigla: "SDB" },
        { label: "descrizione", difference: "contenuto" },
        { label: "", difference: "foto in più nel box: " },
        null
    ].forEach(diff => assert.strictEqual(schedaRef.portaFotoDelBoxSuIstanta(diff), false, JSON.stringify(diff)));

    const salvato = global.pluginMiddleware;
    global.pluginMiddleware = { eSegnapostoFoto: nome => nome === "fotoNoFound.png" };
    try {
        assert.strictEqual(schedaRef.portaFotoDelBoxSuIstanta({ label: "fotoNoFound.png", difference: "foto in più nel box: fotoNoFound.png" }), false);
        assert.strictEqual(schedaRef.portaFotoDelBoxSuIstanta(IN_PIU), true);
    }
    finally {
        if (salvato === undefined) { delete global.pluginMiddleware; } else { global.pluginMiddleware = salvato; }
    }
});

test("nella finestra delle differenze il pulsante viene dopo Vai a Foto P/S e lancia l'azione con il nome della foto", () => {
    const scheda = leggiFileDelPlugin("schedaRef.js").replace(/\r/g, "");
    const funzione = scheda.substring(scheda.indexOf("    aggiungiAzioniDifferenza(riga, diff, dopoAzione) {"),
                                      scheda.indexOf("    /* ---------- I20-1088: i meta dei testi del box da verificare ---------- */"));
    assert.match(funzione, /fotoBoxSuIstanta: \[this\.TESTI_FOTO_DEL_BOX\.pulsante, this\.TESTI_FOTO_DEL_BOX\.suggerimento\]/);
    assert.match(funzione, /else if \(azione === "fotoBoxSuIstanta"\) \{\s*await me\.aggiornaIstantaConFotoDelBox\(String\(diff\.label\), dopoAzione\);\s*\}/);
    assert.strictEqual(schedaRef.TESTI_FOTO_DEL_BOX.pulsante, "Aggiorna Istanta con la foto del box");
});

test("in Foto P/S il pulsante sta sulla riga della mancata corrispondenza e su quella della foto da impaginare", () => {
    const sorgente = leggiFileDelPlugin("reperimentoFoto/schedaFoto.js").replace(/\r/g, "");
    assert.match(sorgente, /nomeFotoDelBoxDaPortare = me\.fotoDelBoxAlPostoDelDato\(listFotoImpaginate, codice, fotoNomeDato\);/);
    assert.match(sorgente, /Riscaricare e sostituire da archivio\.<\/span>'\);\s*nomeFotoDelBoxDaPortare = fotoFound\.imgName;/);
    assert.match(sorgente, /if \(nomeFotoDelBoxDaPortare != null\) \{\s*textSyncErrorCol\.append\(\$\('<div><\/div>'\)\.append\(me\.pulsanteFotoDelBoxSuIstanta\(nomeFotoDelBoxDaPortare\)\)\);\s*\}/);
});

test("nella finestra delle differenze l'azione si offre solo per il riquadro di una referenza selezionata", () => {
    const salvati = { riquadro: schedaRef.riquadroDellaFotoCollegata, dati: schedaRef.schedeRefDati, segnaposto: global.pluginMiddleware };
    const riquadri = { "680443_2_AD.psd": { label: "immagine$680443" }, "680444_2_AD.psd": { label: "foto_secondaria$680444" }, "8001480507081.jpg": { label: "foto_secondaria$680445" } };
    global.pluginMiddleware = { eSegnapostoFoto: () => false };
    schedaRef.riquadroDellaFotoCollegata = nome => riquadri[nome] || null;
    schedaRef.schedeRefDati = [
        { recordInTracciato: { "Referenza.Codice": "680443", StatoSelezione: 1 } },
        { recordInTracciato: { "Referenza.Codice": "680444", StatoSelezione: 2 } },
        { recordInTracciato: { "Referenza.Codice": "680445", StatoSelezione: 3 } }
    ];
    try {
        assert.strictEqual(schedaRef.offreFotoDelBoxSuIstanta({ label: "680443_2_AD.psd", difference: "foto in più nel box: 680443_2_AD.psd" }), true, "primaria");
        assert.strictEqual(schedaRef.offreFotoDelBoxSuIstanta({ label: "680444_2_AD.psd", difference: "foto in più nel box: 680444_2_AD.psd" }), true, "secondaria");
        //Il caso della prova su Coop: la foto sta nel riquadro di una referenza non selezionata.
        assert.strictEqual(schedaRef.offreFotoDelBoxSuIstanta({ label: "8001480507081.jpg", difference: "foto in più nel box: 8001480507081.jpg" }), false, "non selezionata");
        assert.strictEqual(schedaRef.offreFotoDelBoxSuIstanta({ label: "assente.psd", difference: "foto in più nel box: assente.psd" }), false, "riquadro non trovato");
        assert.strictEqual(schedaRef.offreFotoDelBoxSuIstanta(MANCANTE), false, "differenza che non la offre");
        //Vai a Foto P/S resta, per correggere la selezione.
        assert.strictEqual(schedaRef.portaAFotoPS({ label: "8001480507081.jpg", difference: "foto in più nel box: 8001480507081.jpg" }), true);
    }
    finally {
        schedaRef.riquadroDellaFotoCollegata = salvati.riquadro;
        schedaRef.schedeRefDati = salvati.dati;
        if (salvati.segnaposto === undefined) { delete global.pluginMiddleware; } else { global.pluginMiddleware = salvati.segnaposto; }
    }
});

/* ---- le regole ---- */

test("selezionate sono la primaria e le secondarie; la referenza del riquadro viene dalla scheda", () => {
    assert.strictEqual(schedaRef.referenzaSelezionata({ recordInTracciato: { StatoSelezione: 1 } }), true);
    assert.strictEqual(schedaRef.referenzaSelezionata({ recordInTracciato: { StatoSelezione: "2" } }), true);
    assert.strictEqual(schedaRef.referenzaSelezionata({ recordInTracciato: { StatoSelezione: 3 } }), false);
    assert.strictEqual(schedaRef.referenzaSelezionata({ recordInTracciato: {} }), false);
    assert.strictEqual(schedaRef.referenzaSelezionata(null), false);
    const schede = [{ recordInTracciato: { "Referenza.Codice": 680443 } }, { recordInTracciato: { "Referenza.Codice": "680445" } }];
    assert.strictEqual(schedaRef.referenzaDelRiquadroFoto("foto_secondaria$680445", schede), schede[1]);
    assert.strictEqual(schedaRef.referenzaDelRiquadroFoto("immagine$680443", schede), schede[0]);
    assert.strictEqual(schedaRef.referenzaDelRiquadroFoto("immagine$999", schede), null);
});

test("la referenza del riquadro viene dalla label, o dalla scheda di una sola referenza", () => {
    assert.strictEqual(schedaRef.codiceDelRiquadroFoto("immagine$680443$1", ["680443", "680444"]), "680443");
    assert.strictEqual(schedaRef.codiceDelRiquadroFoto("foto_secondaria$680444", [680443, 680444]), "680444");
    assert.strictEqual(schedaRef.codiceDelRiquadroFoto("immagine", ["680443"]), "680443");
    assert.strictEqual(schedaRef.codiceDelRiquadroFoto("immagine$999", ["680443", "680444"]), null);
    assert.strictEqual(schedaRef.codiceDelRiquadroFoto(null, []), null);
});

test("il nome in archivio si cerca senza distinguere le maiuscole, come fa Istanta", () => {
    const archivio = [{ Nome: "6771109_1_AD.PSD" }, { NomeReale: "altra.jpg" }, null];
    assert.strictEqual(schedaRef.nomeGiaInArchivio("6771109_1_ad.psd", archivio), true);
    assert.strictEqual(schedaRef.nomeGiaInArchivio("altra.jpg", archivio), true);
    assert.strictEqual(schedaRef.nomeGiaInArchivio("680443_2_AD.psd", archivio), false);
    assert.strictEqual(schedaRef.nomeGiaInArchivio("", archivio), false);
});

test("solo per questa lavorazione si puo' sempre; da un derivato o dalla foto della lista non per tutte", () => {
    assert.deepStrictEqual(schedaRef.sceltePerFotoDelBox({ soloLavorazione: false, avviso: null }),
        { soloLavorazione: true, perTutte: true, motivi: [] });
    assert.deepStrictEqual(schedaRef.sceltePerFotoDelBox(null), { soloLavorazione: true, perTutte: true, motivi: [] });

    const derivato = schedaRef.sceltePerFotoDelBox({ soloLavorazione: true, avviso: "Box derivato: la foto si cambia solo per questa lavorazione." });
    assert.deepStrictEqual([derivato.soloLavorazione, derivato.perTutte], [true, false]);
    assert.match(derivato.motivi[0], /Box derivato/);

    const lista = schedaRef.sceltePerFotoDelBox({ soloLavorazione: true, avviso: "Foto della lista" });
    assert.deepStrictEqual([lista.soloLavorazione, lista.perTutte, lista.motivi], [true, false, ["Foto della lista"]]);
});

test("la foto dell'archivio uguale al box: stesso nome senza maiuscole, stessa impronta, attiva o no", () => {
    const archivio = [
        { Id: 1, Nome: "4015400698883.jpg", Hash: "aaa111", Attiva: false },
        { Id: 2, Nome: "4015400698883.JPG", Hash: "AAA111", Attiva: true },
        { Id: 3, Nome: "altra.jpg", Hash: "AAA111" }
    ];
    //I20-1307: contano solo nome e impronta: la prima che li ha, attiva o no.
    assert.strictEqual(schedaRef.fotoDellArchivioUgualeAlBox("4015400698883.jpg", "aaa111", archivio).Id, 1);
    assert.strictEqual(schedaRef.fotoDellArchivioUgualeAlBox("4015400698883.jpg", "BBB222", archivio), null, "file sostituito");
    assert.strictEqual(schedaRef.fotoDellArchivioUgualeAlBox("4015400698883.jpg", "AAA111", [archivio[0]]).Id, 1, "una disattivata identica e' la foto dell'archivio");
    assert.strictEqual(schedaRef.fotoDellArchivioUgualeAlBox("4015400698883.jpg", "", archivio), null);
    assert.strictEqual(schedaRef.fotoDellArchivioUgualeAlBox("4015400698883.jpg", "AAA111", [{ Id: 4, Nome: "4015400698883.jpg" }]), null, "foto senza impronta");
});

test("il titolo chiede solo le risposte offerte", () => {
    assert.strictEqual(schedaRef.domandaFotoDelBox(schedaRef.sceltePerFotoDelBox(null)), "Aggiorno la foto di Istanta con quella del box solo per questa lavorazione o per tutte?");
    assert.strictEqual(schedaRef.domandaFotoDelBox({ soloLavorazione: false, perTutte: true, motivi: [] }), "Aggiorno la foto di Istanta con quella del box per tutte?");
    assert.strictEqual(schedaRef.domandaFotoDelBox(schedaRef.sceltePerFotoDelBox({ soloLavorazione: true, avviso: "Box derivato" })),
        "Aggiorno la foto di Istanta con quella del box solo per questa lavorazione?");
});

test("la richiesta per la foto dell'archivio: come Cambia foto con una foto dell'elenco, ambito Globale", () => {
    const campi = schedaRef.campiFotoEsistenteDelBox({ codice: "7146939", id: 2, soloLavorazione: true, propaga: false, tracciatoCanale: "VOL", tracciatoArea: "NAZ", idLavorazione: 55, idRec: 9, idLavRec: 0, nomeFotoTracciato: "" });
    assert.deepStrictEqual(campi, {
        Codice: "7146939", scopeArea: "", scopeCanale: "", tracciatoArea: "NAZ", tracciatoCanale: "VOL", Id: 2,
        validaSoloPerLavorazione: "true", nomeFotoTracciato: "", idLavorazione: 55, propaga: "false", idRec: 9, idLavRec: 0
    });
    assert.strictEqual(schedaRef.campiFotoEsistenteDelBox({ soloLavorazione: false, propaga: true }).validaSoloPerLavorazione, "false");
    assert.strictEqual(schedaRef.campiFotoEsistenteDelBox({ soloLavorazione: false, propaga: true }).propaga, "true");
});

test("la richiesta: per tutte sostituisce l'omonima o crea la foto, solo per la lavorazione e' il metodo 3", () => {
    const base = { nomeFile: "680443_2_AD.psd", codice: "680443", nomeFileOld: "680443_1_AD.psd", tracciatoCanale: "VOL", tracciatoArea: "NAZ", idLavorazione: 55, idRec: 9, idLavRec: 0, nomeFotoTracciato: "" };
    const nuova = schedaRef.campiFotoDelBoxSuIstanta(Object.assign({ soloLavorazione: false, nomeInArchivio: false }, base));
    assert.strictEqual(nuova.uploadMethod, 0);
    assert.strictEqual(nuova.tipo, 1);
    assert.strictEqual(nuova.area, null);
    assert.strictEqual(nuova.canale, null);
    assert.strictEqual(nuova.nomeFileOld, "680443_1_AD.psd");
    assert.strictEqual(nuova.codice, "680443");
    assert.strictEqual(schedaRef.campiFotoDelBoxSuIstanta(Object.assign({ soloLavorazione: false, nomeInArchivio: true }, base)).uploadMethod, 1);
    assert.strictEqual(schedaRef.campiFotoDelBoxSuIstanta(Object.assign({ soloLavorazione: true, nomeInArchivio: false }, base)).uploadMethod, 3);
});

test("I20-1307: solo per la lavorazione Istanta rinomina sempre; con Salva in archivio la foto va in archivio senza uso; l'omonima si sovrascrive o si mantiene", () => {
    const base = { nomeFile: "680443_2_AD.psd", codice: "680443", nomeFileOld: "680443_1_AD.psd", tracciatoCanale: "VOL", tracciatoArea: "NAZ", idLavorazione: 55, idRec: 9, idLavRec: 0, nomeFotoTracciato: "" };
    const campi = p => schedaRef.campiFotoDelBoxSuIstanta(Object.assign({}, base, p));

    const soloMeta = campi({ soloLavorazione: true, nomeInArchivio: true });
    assert.deepStrictEqual([soloMeta.uploadMethod, soloMeta.rinominaSoloLavorazioneSempre, soloMeta.salvaInArchivioSenzaUso], [3, "true", "false"]);

    const perTutte = campi({ soloLavorazione: false, nomeInArchivio: false, salvaInArchivio: true });
    assert.deepStrictEqual([perTutte.uploadMethod, perTutte.rinominaSoloLavorazioneSempre, perTutte.salvaInArchivioSenzaUso], [0, "false", "false"], "la casella vale solo per la lavorazione");

    const archiviata = campi({ soloLavorazione: true, salvaInArchivio: true, nomeInArchivio: false });
    assert.deepStrictEqual([archiviata.uploadMethod, archiviata.rinominaSoloLavorazioneSempre, archiviata.salvaInArchivioSenzaUso], [0, "false", "true"]);

    assert.strictEqual(campi({ soloLavorazione: true, salvaInArchivio: true, nomeInArchivio: true, omonima: "sovrascrivi" }).uploadMethod, 1);
    assert.strictEqual(campi({ soloLavorazione: true, salvaInArchivio: true, nomeInArchivio: true, omonima: "mantieni" }).uploadMethod, 2);
    assert.strictEqual(campi({ soloLavorazione: false, nomeInArchivio: true, omonima: "mantieni" }).uploadMethod, 2);
    assert.strictEqual(campi({ soloLavorazione: false, nomeInArchivio: true, omonima: "sovrascrivi" }).uploadMethod, 1);
});

test("in Foto P/S la foto del box per la referenza e' quella del riquadro col suo codice e un altro file", () => {
    const lista = [
        { rectangle: { label: "immagine$680443" }, imgName: "680443_2_AD.psd", missing: false },
        { rectangle: { label: "foto_secondaria$680444" }, imgName: "680444_1_AD.psd", missing: false },
        { rectangle: { label: "foto_secondaria$680445" }, imgName: "rotta.psd", missing: true }
    ];
    assert.strictEqual(schedaRef.fotoDelBoxAlPostoDelDato(lista, "680443", "680443_1_AD.psd"), "680443_2_AD.psd");
    assert.strictEqual(schedaRef.fotoDelBoxAlPostoDelDato(lista, "680444", "680444_1_AD.psd"), null);
    assert.strictEqual(schedaRef.fotoDelBoxAlPostoDelDato(lista, "680445", "680445_1_AD.psd"), null);
    assert.strictEqual(schedaRef.fotoDelBoxAlPostoDelDato(lista, "999", "x.psd"), null);
});

/* ---- l'azione, con InDesign e il server finti ---- */

/// I20-1307: spuntata dice se l'operatore spunta la casella «Salva in archivio». Come in UXP il
/// riferimento all'input non ne riflette lo stato (prop("checked") e' undefined, vedi boxDerivati.js):
/// la spunta arriva solo dall'evento change, che qui parte appena il gestore e' agganciato.
function jqFinto(spuntata) {
    const el = () => {
        const o = { testi: [], figli: [] };
        o.append = f => { o.figli.push(f); return o; };
        o.text = t => { o.testi.push(t); return o; };
        o.css = () => o;
        o.attr = () => o;
        o.prop = () => undefined;
        o.on = (evento, gestore) => {
            if (evento === "change" && spuntata === true) {
                const casella = { checked: true };
                gestore.call(casella, { target: casella });
            }
            return o;
        };
        return o;
    };
    return () => el();
}

/// Il testo di un elemento finto, con quello dei suoi figli.
function testoDi(el) {
    return [el.testi.join("")].concat(el.figli.map(testoDi)).filter(t => t !== "").join(" ");
}

/// Prova l'azione: opzioni.archivio le foto della referenza, opzioni.risposta quello che risponde
/// l'operatore ({ result, hiddenVal }), opzioni.link lo stato e la cartella del collegamento.
/// I20-1307: opzioni.risposte, se c'e', da' le risposte una per domanda; opzioni.salvaInArchivio la
/// casella spuntata; opzioni.sceltaFallita fa fallire la scelta per la lavorazione.
async function conAzione(opzioni, prova) {
    const fatti = { richieste: [], domande: [], testiDomanda: [], popup: [], copie: [], aggiornati: 0, ricollegati: [], ricaricata: null, dopo: 0, messaggi: [] };
    const link = {
        filePath: opzioni.percorso || "/Lavorazioni/P2622/Links/" + opzioni.nomeFile,
        status: { toString: () => opzioni.statoLink || "NORMAL" },
        update: () => { fatti.aggiornati++; },
        //TASK-dc0c0350: il riquadro si ricollega solo al file rinominato da Istanta.
        relink: url => {
            if (opzioni.relinkRotto) { throw new Error("relink non riuscito"); }
            fatti.ricollegati.push(url);
        }
    };
    const riquadro = { label: opzioni.label || "immagine$680443", graphics: { item: () => ({ itemLink: link }) } };
    const salvate = {};
    const globali = {
        $: jqFinto(opzioni.salvaInArchivio),
        XMLHttpRequest: class { },
        Modali: {
            confirmCustom: async (domanda, t1, v1, t2, v2) => {
                fatti.domande.push([t1, v1, t2, v2]);
                fatti.testiDomanda.push(domanda.figli.map(testoDi).join(" | "));
                return Array.isArray(opzioni.risposte) ? opzioni.risposte.shift() : opzioni.risposta;
            },
            popup: async (titolo, testo) => { fatti.popup.push(testo); }
        },
        pluginMiddleware: { getFotoDaTracciato: () => opzioni.configLista || null, eSegnapostoFoto: () => false },
        ficoProcess: { getCanaleLavorazioneCorrente: () => ({ sigla: "VOL" }), getAreaLavorazioneCorrente: () => ({ sigla: "NAZ" }) },
        idKitLavorazione: 55,
        percorsoLinks: "/Lavorazioni/P2622/Links/",
        showLoading: () => { },
        hideLoading: () => { },
        indesignEvents: { setBusy: () => { } },
        messaggioUtente: (testo, tipo) => { fatti.messaggi.push([tipo, testo]); },
        ReperimentoFoto: { scriviFileInCartella: async (contenuto, cartella, nome) => { fatti.copie.push(cartella + nome); } },
        //L'impronta del file del box: opzioni.md5, o una che nessuna foto dell'archivio ha.
        scaricamentoFoto: { md5ArrayBuffer: () => opzioni.md5 || "IMPRONTADELBOX" }
    };
    Object.keys(globali).forEach(k => { salvate[k] = Object.prototype.hasOwnProperty.call(global, k) ? global[k] : undefined; global[k] = globali[k]; });
    const metodi = ["riquadroDellaFotoCollegata", "fotoInArchivioDellaReferenza", "idLavRecDelBoxAperto", "idRecDelBoxAperto", "ricaricaDatiScheda"];
    const originali = {};
    metodi.forEach(m => { originali[m] = schedaRef[m]; });
    const datiOriginali = schedaRef.schedeRefDati;
    schedaRef.riquadroDellaFotoCollegata = nome => (nome === opzioni.nomeFile ? riquadro : null);
    schedaRef.fotoInArchivioDellaReferenza = async () => opzioni.archivio;
    schedaRef.idLavRecDelBoxAperto = () => opzioni.idLavRec || 0;
    schedaRef.idRecDelBoxAperto = () => 9;
    schedaRef.ricaricaDatiScheda = async (codiceGruppo, idRec, idLavRec) => { fatti.ricaricata = [codiceGruppo, idRec, idLavRec]; return true; };
    schedaRef.schedeRefDati = [
        { idRec: 9, recordInTracciato: { "Referenza.Codice": "680443", "StatoSelezione": 1, "Foto.Nome": opzioni.nomeDato || "680443_1_AD.psd", "Scatto.CodiceGruppo": "680443,680444", "Foto.Origine": opzioni.origine || "archivio", "Foto.NomeDaTracciato": opzioni.nomeLista || "" } },
        { idRec: 10, recordInTracciato: { "Referenza.Codice": "680444", "StatoSelezione": 2, "Foto.Nome": "680444_1_AD.psd", "Scatto.CodiceGruppo": "680443,680444" } },
        //Una referenza del gruppo che il box non mostra.
        { idRec: 11, recordInTracciato: { "Referenza.Codice": "680445", "StatoSelezione": 3, "Foto.Nome": "680445_1_AD.psd", "Scatto.CodiceGruppo": "680443,680444" } }
    ];
    const sendFilesVero = XMLHttpRequestClient.prototype.sendFiles;
    XMLHttpRequestClient.prototype.sendFiles = function (url, formData) {
        fatti.richieste.push({ url, campi: Object.fromEntries(formData.entries()) });
        //opzioni.nomeReale: il nome che Istanta da' alla foto, se la rinomina.
        this.onload({ esito: true, nomeReale: opzioni.nomeReale || opzioni.nomeFile, guidId: "G1", id: 77, hash: "NUOVO" }, true);
    };
    const sendVero = XMLHttpRequestClient.prototype.send;
    XMLHttpRequestClient.prototype.send = function (url, formData, metodo) {
        fatti.richieste.push({ url, metodo, campi: Object.fromEntries(formData.entries()) });
        this.onload(opzioni.sceltaFallita ? { esito: false, error: "scelta non riuscita" } : { esito: true, nomeReale: opzioni.nomeReale || opzioni.nomeFile, guidId: "G2", id: 88 }, true);
    };
    const caricaVero = Module._load;
    Module._load = function (richiesta) {
        if (richiesta === "uxp") {
            return {
                storage: {
                    formats: { binary: "binary" },
                    localFileSystem: { getEntryWithUrl: async url => ({ read: async () => new Uint8Array([1, 2, 3]).buffer, url }) }
                }
            };
        }
        return caricaVero.apply(this, arguments);
    };
    try {
        const esito = await schedaRef.aggiornaIstantaConFotoDelBox(opzioni.nomeFile, async () => { fatti.dopo++; });
        await prova(esito, fatti);
    }
    finally {
        Module._load = caricaVero;
        XMLHttpRequestClient.prototype.sendFiles = sendFilesVero;
        XMLHttpRequestClient.prototype.send = sendVero;
        metodi.forEach(m => { schedaRef[m] = originali[m]; });
        schedaRef.schedeRefDati = datiOriginali;
        Object.keys(salvate).forEach(k => { if (salvate[k] === undefined) { delete global[k]; } else { global[k] = salvate[k]; } });
    }
}

test("foto con un nome nuovo, per tutte: nasce la foto della referenza e il box non si tocca", async () => {
    await conAzione({ nomeFile: "680443_2_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }], risposta: { result: true, hiddenVal: "tutte" } }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.deepStrictEqual(fatti.domande, [["Solo per questa lavorazione", "lavorazione", "Per tutte", "tutte"]]);
        assert.strictEqual(fatti.richieste.length, 1);
        const r = fatti.richieste[0];
        assert.strictEqual(r.url, "SyncFoto/updateFotoFromIndd/0");
        assert.strictEqual(r.campi.codice, "680443");
        assert.strictEqual(r.campi.nomeFile, "680443_2_AD.psd");
        assert.strictEqual(r.campi.nomeFileOld, "680443_1_AD.psd");
        assert.strictEqual(r.campi.uploadMethod, "0");
        assert.strictEqual(r.campi.idRec, "9");
        assert.ok(r.campi.file != null, "parte il file del box");
        //Nessun ricollegamento ne' copia: il file sta gia' nei Links e il collegamento e' aggiornato.
        assert.strictEqual(fatti.aggiornati, 0);
        assert.deepStrictEqual(fatti.copie, []);
        assert.deepStrictEqual(fatti.ricollegati, []);
        assert.deepStrictEqual(fatti.ricaricata, ["680443,680444", 9, 0]);
        assert.strictEqual(fatti.dopo, 1);
    });
});

test("foto con un nome nuovo, solo per questa lavorazione: metodo 3, Istanta la rinomina comunque e il riquadro si ricollega", async () => {
    await conAzione({
        nomeFile: "680443_2_AD.psd", archivio: [], nomeReale: "680443_2_AD_soloLavorazione_1.psd", risposta: { result: true, hiddenVal: "lavorazione" }
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.strictEqual(fatti.richieste.length, 1);
        assert.strictEqual(fatti.richieste[0].campi.uploadMethod, "3");
        assert.strictEqual(fatti.richieste[0].campi.rinominaSoloLavorazioneSempre, "true");
        assert.strictEqual(fatti.richieste[0].campi.salvaInArchivioSenzaUso, "false");
        //I20-1307: la domanda lo dice anche con un nome nuovo, e offre la casella.
        assert.match(fatti.testiDomanda[0], /si chiamerà 680443_2_AD_soloLavorazione_ con un numero/);
        assert.match(fatti.testiDomanda[0], /Salva in archivio/);
        assert.deepStrictEqual(fatti.copie, ["/Lavorazioni/P2622/Links/680443_2_AD_soloLavorazione_1.psd"]);
        assert.deepStrictEqual(fatti.ricollegati, ["file:///Lavorazioni/P2622/Links/680443_2_AD_soloLavorazione_1.psd"]);
    });
});

test("stesso nome, file sostituito, per tutte: si offrono entrambe, si sostituisce e il collegamento da aggiornare si aggiorna", async () => {
    await conAzione({
        nomeFile: "680443_1_AD.psd", nomeDato: "680443_1_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }], statoLink: "LINK_OUT_OF_DATE",
        risposte: [{ result: true, hiddenVal: "tutte" }, { result: true, hiddenVal: "sovrascrivi" }]
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        //I20-1307: con l'omonima diversa in archivio si chiede se sovrascriverla o mantenerla.
        assert.deepStrictEqual(fatti.domande, [["Solo per questa lavorazione", "lavorazione", "Per tutte", "tutte"], ["Sovrascrivi", "sovrascrivi", "Mantieni", "mantieni"]]);
        assert.match(fatti.testiDomanda[1], /c'è già una foto chiamata 680443_1_AD\.psd con un contenuto diverso/);
        //La domanda avvisa che solo per la lavorazione la foto avra' un altro nome.
        assert.match(fatti.testiDomanda[0], /si chiamerà 680443_1_AD_soloLavorazione_ con un numero/);
        assert.strictEqual(fatti.richieste[0].campi.uploadMethod, "1");
        assert.strictEqual(fatti.aggiornati, 1);
        assert.deepStrictEqual(fatti.ricollegati, []);
    });
});

test("stesso nome, file sostituito, solo per questa lavorazione: Istanta la rinomina, il file va nei Links col nome nuovo e il riquadro si ricollega", async () => {
    await conAzione({
        nomeFile: "680443_1_AD.psd", nomeDato: "680443_1_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }], statoLink: "LINK_OUT_OF_DATE",
        nomeReale: "680443_1_AD_soloLavorazione_1.psd", risposta: { result: true, hiddenVal: "lavorazione" }
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        const r = fatti.richieste[0];
        assert.strictEqual(r.url, "SyncFoto/updateFotoFromIndd/0");
        assert.strictEqual(r.campi.uploadMethod, "3");
        assert.strictEqual(r.campi.nomeFile, "680443_1_AD.psd", "il nome lo decide Istanta");
        assert.deepStrictEqual(fatti.copie, ["/Lavorazioni/P2622/Links/680443_1_AD_soloLavorazione_1.psd"]);
        assert.deepStrictEqual(fatti.ricollegati, ["file:///Lavorazioni/P2622/Links/680443_1_AD_soloLavorazione_1.psd"]);
        assert.strictEqual(fatti.aggiornati, 1, "dopo il ricollegamento il collegamento si aggiorna una volta");
        assert.deepStrictEqual(fatti.ricaricata, ["680443,680444", 9, 0]);
        assert.ok(!fatti.messaggi.some(m => /SRF-179/.test(m[1])));
    });
});

test("foto rinominata ma riquadro non ricollegato: si avvisa l'operatore con il nome nuovo", async () => {
    await conAzione({
        nomeFile: "680443_1_AD.psd", nomeDato: "680443_1_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }],
        nomeReale: "680443_1_AD_soloLavorazione_2.psd", relinkRotto: true, risposta: { result: true, hiddenVal: "lavorazione" }
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.match(fatti.messaggi.find(m => /SRF-179/.test(m[1]))[1], /680443_1_AD_soloLavorazione_2\.psd/);
    });
});

test("l'operatore annulla: non parte niente", async () => {
    await conAzione({ nomeFile: "680443_2_AD.psd", archivio: [], risposta: { result: false, hiddenVal: null } }, (esito, fatti) => {
        assert.strictEqual(esito, false);
        assert.strictEqual(fatti.richieste.length, 0);
        assert.strictEqual(fatti.ricaricata, null);
    });
});

test("una foto collegata fuori dai Links si copia nei Links col nome deciso da Istanta", async () => {
    await conAzione({ nomeFile: "680443_2_AD.psd", percorso: "/Users/grafico/Desktop/680443_2_AD.psd", archivio: [], risposta: { result: true, hiddenVal: "tutte" } }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.deepStrictEqual(fatti.copie, ["/Lavorazioni/P2622/Links/680443_2_AD.psd"]);
    });
});

test("foto della lista di Edro21 con il nome gia' in archivio: solo per questa lavorazione, rinominata", async () => {
    await conAzione({
        nomeFile: "680443_1_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }], origine: "tracciato", nomeLista: "680443_1_AD.psd",
        configLista: { cambioSoloPerLavorazione: true }, nomeReale: "680443_1_AD_soloLavorazione_1.psd", risposta: { result: true, hiddenVal: "lavorazione" }
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.deepStrictEqual(fatti.domande, [["Solo per questa lavorazione", "lavorazione", undefined, undefined]]);
        assert.deepStrictEqual(fatti.popup, []);
        assert.strictEqual(fatti.richieste[0].campi.uploadMethod, "3");
        assert.deepStrictEqual(fatti.ricollegati, ["file:///Lavorazioni/P2622/Links/680443_1_AD_soloLavorazione_1.psd"]);
    });
});

test("da un box derivato: solo per questa lavorazione, senza Salva in archivio", async () => {
    await conAzione({ nomeFile: "680443_2_AD.psd", archivio: [], idLavRec: 31, salvaInArchivio: true, risposta: { result: true, hiddenVal: "lavorazione" } }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.deepStrictEqual(fatti.domande, [["Solo per questa lavorazione", "lavorazione", undefined, undefined]]);
        //I20-1307: la casella non c'e' e si dice perche'.
        assert.match(fatti.testiDomanda[0], /Da un box derivato la foto non si salva in archivio/);
        assert.doesNotMatch(fatti.testiDomanda[0], /Salva in archivio:/);
        assert.strictEqual(fatti.richieste.length, 1);
        assert.strictEqual(fatti.richieste[0].campi.salvaInArchivioSenzaUso, "false");
        assert.strictEqual(fatti.richieste[0].campi.uploadMethod, "3");
        assert.strictEqual(fatti.richieste[0].campi.idLavRec, "31");
    });
});

test("una foto della referenza che il box non ha, o con il collegamento rotto, non parte", async () => {
    await conAzione({ nomeFile: "680443_2_AD.psd", statoLink: "LINK_MISSING", archivio: [], risposta: { result: true, hiddenVal: "tutte" } }, (esito, fatti) => {
        assert.strictEqual(esito, false);
        assert.strictEqual(fatti.richieste.length, 0);
        assert.match(fatti.messaggi[0][1], /collegamento rotto/);
    });
});

test("foto dell'archivio messa nel box, solo per questa lavorazione: si sceglie senza caricarla e il box non si tocca", async () => {
    await conAzione({
        nomeFile: "680443_3_AD.psd", md5: "abc123",
        archivio: [{ Id: 2, Nome: "680443_3_AD.psd", Hash: "ABC123", Attiva: true, Area: null, Canale: null }],
        risposta: { result: true, hiddenVal: "lavorazione" }
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.deepStrictEqual(fatti.domande, [["Solo per questa lavorazione", "lavorazione", "Per tutte", "tutte"]]);
        //I20-1307: e' gia' in archivio cosi' com'e': niente casella.
        assert.doesNotMatch(fatti.testiDomanda[0], /Salva in archivio/);
        assert.strictEqual(fatti.richieste.length, 1);
        const r = fatti.richieste[0];
        assert.strictEqual(r.url, "SyncFoto/updateImmagineEsistente/0");
        assert.strictEqual(r.metodo, "PUT");
        assert.strictEqual(r.campi.Id, "2");
        assert.strictEqual(r.campi.Codice, "680443");
        assert.strictEqual(r.campi.validaSoloPerLavorazione, "true");
        assert.strictEqual(r.campi.file, undefined, "nessun file caricato");
        assert.strictEqual(fatti.aggiornati, 0);
        assert.deepStrictEqual(fatti.copie, []);
        assert.deepStrictEqual(fatti.ricaricata, ["680443,680444", 9, 0]);
        assert.strictEqual(fatti.dopo, 1);
    });
});

test("foto dell'archivio messa nel box, per tutte: stessa scelta, valida per tutte", async () => {
    await conAzione({
        nomeFile: "680443_3_AD.psd", md5: "ABC123",
        archivio: [{ Id: 2, Nome: "680443_3_AD.psd", Hash: "abc123" }],
        risposta: { result: true, hiddenVal: "tutte" }
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.strictEqual(fatti.richieste[0].url, "SyncFoto/updateImmagineEsistente/0");
        assert.strictEqual(fatti.richieste[0].campi.validaSoloPerLavorazione, "false");
    });
});

test("stesso nome di una foto dell'archivio ma impronta diversa, per tutte: il file si carica e sostituisce", async () => {
    await conAzione({
        nomeFile: "680443_3_AD.psd", md5: "DIVERSA",
        archivio: [{ Id: 2, Nome: "680443_3_AD.psd", Hash: "ABC123" }],
        risposte: [{ result: true, hiddenVal: "tutte" }, { result: true, hiddenVal: "sovrascrivi" }]
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.deepStrictEqual(fatti.domande[0], ["Solo per questa lavorazione", "lavorazione", "Per tutte", "tutte"]);
        assert.deepStrictEqual(fatti.domande[1], ["Sovrascrivi", "sovrascrivi", "Mantieni", "mantieni"]);
        assert.strictEqual(fatti.richieste[0].url, "SyncFoto/updateFotoFromIndd/0");
        assert.strictEqual(fatti.richieste[0].campi.uploadMethod, "1");
        assert.ok(fatti.richieste[0].campi.file != null);
    });
});

test("una foto nel riquadro di una referenza non selezionata non si porta su Istanta: si corregge la selezione", async () => {
    await conAzione({ nomeFile: "8001480507081.jpg", label: "foto_secondaria$680445", archivio: [], risposta: { result: true, hiddenVal: "lavorazione" } }, (esito, fatti) => {
        assert.strictEqual(esito, false);
        assert.strictEqual(fatti.domande.length, 0);
        assert.strictEqual(fatti.richieste.length, 0);
        assert.match(fatti.messaggi[0][1], /SRF-178/);
        assert.match(fatti.messaggi[0][1], /680445, che non e' fra le referenze selezionate del box: correggi la selezione da Foto P\/S/);
    });
});

/* ---- I20-1307: Salva in archivio, Sovrascrivi e Mantieni ---- */

test("I20-1307 foto nuova, solo per questa lavorazione con Salva in archivio: va in archivio senza uso, poi si sceglie per la lavorazione, il box non si tocca", async () => {
    await conAzione({ nomeFile: "680443_2_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }], salvaInArchivio: true, risposta: { result: true, hiddenVal: "lavorazione" } }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.strictEqual(fatti.domande.length, 1, "nome libero: nessuna domanda sull'omonima");
        assert.strictEqual(fatti.richieste.length, 2);
        const [carica, scelta] = fatti.richieste;
        assert.strictEqual(carica.url, "SyncFoto/updateFotoFromIndd/0");
        assert.strictEqual(carica.campi.uploadMethod, "0");
        assert.strictEqual(carica.campi.salvaInArchivioSenzaUso, "true");
        assert.strictEqual(carica.campi.rinominaSoloLavorazioneSempre, "false");
        assert.strictEqual(scelta.url, "SyncFoto/updateImmagineEsistente/0");
        assert.strictEqual(scelta.metodo, "PUT");
        assert.strictEqual(scelta.campi.Id, "77", "la foto appena archiviata");
        assert.strictEqual(scelta.campi.validaSoloPerLavorazione, "true");
        assert.strictEqual(scelta.campi.propaga, "false");
        assert.deepStrictEqual(fatti.copie, []);
        assert.deepStrictEqual(fatti.ricollegati, []);
        assert.deepStrictEqual(fatti.ricaricata, ["680443,680444", 9, 0]);
        assert.match(fatti.messaggi.find(m => m[0] === "success")[1], /salvata in archivio/);
    });
});

test("I20-1307 stesso nome, per tutte, Mantieni: la foto entra con un nome nuovo, il file va nei Links e il riquadro si ricollega", async () => {
    await conAzione({
        nomeFile: "680443_1_AD.psd", nomeDato: "680443_1_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }], nomeReale: "680443_1_AD_2.psd",
        risposte: [{ result: true, hiddenVal: "tutte" }, { result: true, hiddenVal: "mantieni" }]
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.strictEqual(fatti.richieste.length, 1);
        assert.strictEqual(fatti.richieste[0].campi.uploadMethod, "2");
        assert.strictEqual(fatti.richieste[0].campi.salvaInArchivioSenzaUso, "false");
        assert.deepStrictEqual(fatti.copie, ["/Lavorazioni/P2622/Links/680443_1_AD_2.psd"]);
        assert.deepStrictEqual(fatti.ricollegati, ["file:///Lavorazioni/P2622/Links/680443_1_AD_2.psd"]);
    });
});

test("I20-1307 stesso nome, solo per la lavorazione con Salva in archivio, Sovrascrivi: il file dell'archivio cambia, si sceglie per la lavorazione e il box non si tocca", async () => {
    await conAzione({
        nomeFile: "680443_1_AD.psd", nomeDato: "680443_1_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }], salvaInArchivio: true,
        risposte: [{ result: true, hiddenVal: "lavorazione" }, { result: true, hiddenVal: "sovrascrivi" }]
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.strictEqual(fatti.domande.length, 2);
        assert.strictEqual(fatti.richieste.length, 2);
        assert.strictEqual(fatti.richieste[0].campi.uploadMethod, "1");
        assert.strictEqual(fatti.richieste[0].campi.salvaInArchivioSenzaUso, "true");
        assert.strictEqual(fatti.richieste[1].url, "SyncFoto/updateImmagineEsistente/0");
        assert.deepStrictEqual(fatti.ricollegati, []);
    });
});

test("I20-1307 stesso nome, solo per la lavorazione con Salva in archivio, Mantieni: nome nuovo in archivio, scelto per la lavorazione, riquadro ricollegato", async () => {
    await conAzione({
        nomeFile: "680443_1_AD.psd", nomeDato: "680443_1_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }], salvaInArchivio: true, nomeReale: "680443_1_AD_2.psd",
        risposte: [{ result: true, hiddenVal: "lavorazione" }, { result: true, hiddenVal: "mantieni" }]
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.strictEqual(fatti.richieste[0].campi.uploadMethod, "2");
        assert.strictEqual(fatti.richieste[0].campi.salvaInArchivioSenzaUso, "true");
        assert.strictEqual(fatti.richieste[1].campi.validaSoloPerLavorazione, "true");
        assert.deepStrictEqual(fatti.ricollegati, ["file:///Lavorazioni/P2622/Links/680443_1_AD_2.psd"]);
    });
});

test("I20-1307 stesso nome, solo per la lavorazione senza Salva in archivio: nessuna domanda sull'omonima", async () => {
    await conAzione({
        nomeFile: "680443_1_AD.psd", nomeDato: "680443_1_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }], nomeReale: "680443_1_AD_soloLavorazione_1.psd",
        risposte: [{ result: true, hiddenVal: "lavorazione" }]
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.strictEqual(fatti.domande.length, 1);
        assert.strictEqual(fatti.richieste[0].campi.uploadMethod, "3");
    });
});

test("I20-1307 l'operatore annulla la domanda sull'omonima: non parte niente", async () => {
    await conAzione({
        nomeFile: "680443_1_AD.psd", nomeDato: "680443_1_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }],
        risposte: [{ result: true, hiddenVal: "tutte" }, { result: false, hiddenVal: null }]
    }, (esito, fatti) => {
        assert.strictEqual(esito, false);
        assert.strictEqual(fatti.richieste.length, 0);
        assert.strictEqual(fatti.ricaricata, null);
    });
});

test("I20-1307 foto archiviata ma non scelta per la lavorazione: si avvisa con SRF-180 e il box non si tocca", async () => {
    await conAzione({
        nomeFile: "680443_1_AD.psd", nomeDato: "680443_1_AD.psd", archivio: [{ Nome: "680443_1_AD.psd" }], salvaInArchivio: true, nomeReale: "680443_1_AD_2.psd", sceltaFallita: true,
        risposte: [{ result: true, hiddenVal: "lavorazione" }, { result: true, hiddenVal: "mantieni" }]
    }, (esito, fatti) => {
        assert.strictEqual(esito, false);
        assert.ok(fatti.messaggi.some(m => /SRF-180 La foto 680443_1_AD_2\.psd è nell'archivio di Istanta, ma non è stata impostata per questa lavorazione/.test(m[1])));
        assert.deepStrictEqual(fatti.ricollegati, []);
        assert.strictEqual(fatti.ricaricata, null);
    });
});

test("I20-1307 foto salvata in archivio senza uso (disattiva) e identica al box, per tutte: si sceglie senza caricarla e senza chiedere Sovrascrivi o Mantieni", async () => {
    await conAzione({
        nomeFile: "8003385220706_pow.psd", md5: "8E8C5955B5324BABDFAE69803A228E7D",
        archivio: [
            { Id: 15041, Nome: "8003385220706_pow.psd", Hash: "8E8C5955B5324BABDFAE69803A228E7D", Attiva: false },
            { Id: 13812, Nome: "8003385220706.jpg", Hash: "EFE358C6023DF49DAE365AA4ECCD40B8", Attiva: true }
        ],
        risposta: { result: true, hiddenVal: "tutte" }
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.strictEqual(fatti.domande.length, 1, "nessuna domanda sull'omonima");
        assert.match(fatti.testiDomanda[0], /È la foto dell'archivio della referenza/);
        assert.strictEqual(fatti.richieste.length, 1);
        const r = fatti.richieste[0];
        assert.strictEqual(r.url, "SyncFoto/updateImmagineEsistente/0");
        assert.strictEqual(r.campi.Id, "15041");
        assert.strictEqual(r.campi.validaSoloPerLavorazione, "false");
        assert.strictEqual(r.campi.file, undefined, "nessun file caricato");
        assert.deepStrictEqual(fatti.ricollegati, []);
        assert.deepStrictEqual(fatti.copie, []);
    });
});
