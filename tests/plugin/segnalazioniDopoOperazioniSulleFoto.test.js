/*
 * Lotto L3 delle segnalazioni: le operazioni sulle foto della scheda ref.
 *
 * Dopo un'operazione sulle foto dalla scheda, le segnalazioni che non valgono piu' devono sparire da
 * dove si vedono: bollino, elenco della scheda, schermata "Segnalazioni di impaginazione" e Report
 * Integrita'. Prima alcune operazioni le lasciavano indietro:
 * - il cambio foto riscriveva la PSD-01 nel bollino e nella schermata, ma non nel report aperto;
 * - "togli il meta" e "porta su Istanta" non ricalcolavano la PSD-01;
 * - Estendi ed Elimina di un'extra parziale toglievano la FEX-01 dal bollino, ma l'elenco della scheda,
 *   la schermata e il report non lo sapevano;
 * - l'Applica P/S ricalcolava le differenze del box sul dato nuovo senza tenerle, e le azioni sulle
 *   extra e il Fix foto lasciavano in memoria le differenze di prima fino alla riapertura della scheda.
 *
 * Fuori dall'impaginazione le segnalazioni si tolgono e basta: "porta su Istanta" toglie la PSD-01 che
 * non vale piu' ma non ne aggiunge, perche' la foto in pagina non l'ha appena impaginata il Plugin.
 * Le operazioni che cambiano il dato sul server lo dicono al report con il canale della scheda.
 *
 * schedaRef (con schedaFoto dentro) si carica sotto Node; i flussi con InDesign e server si controllano
 * sul sorgente.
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
const FotoExtraGruppo = require("../../plugin/reperimentoFoto/fotoExtraGruppo.js");
const schedaRef = require("../../plugin/schedaRef.js");

const RADICE = path.join(__dirname, "..", "..");
const customEdro21 = JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json"), "utf8"));
const sorgenteFoto = leggiFileDelPlugin("reperimentoFoto/schedaFoto.js").replace(/\r/g, "");
const sorgenteScheda = leggiFileDelPlugin("schedaRef.js").replace(/\r/g, "");

/// Un metodo di un sorgente, dalla sua firma (a 4 spazi) alla chiusura.
function metodo(sorgente, firma) {
    const inizio = sorgente.indexOf("    " + firma);
    assert.ok(inizio >= 0, firma + " non trovato: il test va aggiornato");
    const fine = sorgente.indexOf("\n    },\n", inizio);
    return sorgente.substring(inizio, fine);
}

/// Un middleware finto con i due metodi veri delle segnalazioni personalizzate e la configurazione data.
function middleware(configurazione) {
    const sorgente = leggiFileDelPlugin("pluginMiddleware.js").replace(/\r/g, "");
    const me = new Function("return {" + metodo(sorgente, "getSegnalazioniPersonalizzate() {") + "\n    },\n" +
        metodo(sorgente, "segnalazioniPersonalizzate(campo, valore) {") + "\n    }};")();
    me.callCustom = false;
    me.customPluginDB = configurazione;
    return me;
}

const PSD_JPG = { g: "warning", c: "PSD-01", t: "Code PSD-01 La foto 123.jpg non e' un psd" };
const PSD_456 = { g: "warning", c: "PSD-01", t: "Code PSD-01 La foto 456.jpg non e' un psd" };
const CSF_013 = { g: "warning", c: "CSF-013", t: "Code CSF-013 la descrizione tocca la foto" };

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

/// Sostituisce per la prova i metodi dati di schedaRef e li rimette com'erano.
function conMetodi(sostituti, prova) {
    const originali = {};
    Object.keys(sostituti).forEach(k => {
        originali[k] = Object.prototype.hasOwnProperty.call(schedaRef, k) ? { c: schedaRef[k] } : null;
        schedaRef[k] = sostituti[k];
    });
    const fine = () => Object.keys(originali).forEach(k => {
        if (originali[k] == null) { delete schedaRef[k]; } else { schedaRef[k] = originali[k].c; }
    });
    let esito;
    try {
        esito = prova();
    }
    catch (e) {
        fine();
        throw e;
    }
    if (esito != null && typeof esito.then === "function") {
        return esito.finally(fine);
    }
    fine();
    return esito;
}

const scheda = (codice, stato, foto) => ({ recordInTracciato: { "Referenza.Codice": codice, StatoSelezione: stato, "Foto.Nome": foto } });

/// aggiornaSegnalazioniFotoDelBox di Edro21 sul bollino e le schede dati, con le opzioni date.
function ricalcoloFoto(voci, schede, opzioni, prova) {
    const { box, fatti } = boxConBollino(voci);
    const salvato = global.pluginMiddleware;
    global.pluginMiddleware = middleware(customEdro21);
    const riletti = [];
    try {
        conMetodi({
            schedeRefDati: schede,
            segnalazioniDisattivate: () => false,
            seguiBoxRicostruito: () => true,
            rileggiSegnalazioniDellaScheda: b => { riletti.push(b); },
            differenzeDaRifare: false
        }, () => {
            const nuovo = schedaRef.aggiornaSegnalazioniFotoDelBox(box, opzioni);
            prova(nuovo, box, fatti, riletti);
        });
    }
    finally {
        if (salvato === undefined) { delete global.pluginMiddleware; } else { global.pluginMiddleware = salvato; }
    }
}

/* ---- Porta su Istanta: la PSD-01 si toglie soltanto ---- */

test("vociGiaNelBollino tiene solo le voci ricalcolate che il bollino ha gia'", () => {
    assert.deepStrictEqual(Segnalazioni.vociGiaNelBollino([PSD_JPG, CSF_013], [Object.assign({}, PSD_JPG), PSD_456]), [PSD_JPG]);
    assert.deepStrictEqual(Segnalazioni.vociGiaNelBollino([], [PSD_456]), []);
    assert.deepStrictEqual(Segnalazioni.vociGiaNelBollino(null, null), []);
});

test("porta su Istanta: il dato ora ha il psd, la PSD-01 del jpg sparisce e il CSF-013 resta", () => {
    ricalcoloFoto([PSD_JPG, CSF_013], [scheda("123", 1, "123.psd")], { soloTogliere: true }, (nuovo, box, fatti, riletti) => {
        assert.deepStrictEqual(fatti.disegnati, [{ colore: "orange", voci: [CSF_013] }]);
        assert.deepStrictEqual(riletti, [nuovo]);
    });
});

test("porta su Istanta: un jpg nuovo nel dato non aggiunge la PSD-01", () => {
    ricalcoloFoto([CSF_013], [scheda("456", 1, "456.jpg")], { soloTogliere: true }, (nuovo, box, fatti, riletti) => {
        assert.strictEqual(nuovo, box);
        assert.deepStrictEqual(fatti.disegnati, []);
        assert.deepStrictEqual(riletti, []);
    });
});

test("porta su Istanta: la PSD-01 del jpg di prima esce, quella del jpg nuovo non entra", () => {
    ricalcoloFoto([PSD_JPG], [scheda("456", 1, "456.jpg")], { soloTogliere: true }, (nuovo, box, fatti, riletti) => {
        assert.strictEqual(fatti.tolti, 1);
        assert.deepStrictEqual(fatti.disegnati, []);
        assert.deepStrictEqual(Segnalazioni.leggiDalBox(box), []);
        assert.deepStrictEqual(riletti, [box]);
    });
});

test("porta su Istanta: la PSD-01 che vale ancora resta, e il bollino non si riscrive", () => {
    ricalcoloFoto([PSD_JPG], [scheda("123", 1, "123.jpg")], { soloTogliere: true }, (nuovo, box, fatti) => {
        assert.strictEqual(nuovo, box);
        assert.strictEqual(fatti.tolti, 0);
        assert.deepStrictEqual(fatti.disegnati, []);
    });
});

test("senza soloTogliere il cambio foto aggiunge la PSD-01 della foto nuova, come prima", () => {
    ricalcoloFoto([CSF_013], [scheda("456", 1, "456.jpg")], null, (nuovo, box, fatti) => {
        assert.deepStrictEqual(fatti.disegnati.map(d => d.voci), [[CSF_013, PSD_456]]);
    });
});

/* ---- Le differenze del box dopo un'operazione sulle foto ---- */

test("ogni cambio foto segna le differenze da rifare, anche con le segnalazioni disattivate", () => {
    conMetodi({ segnalazioniDisattivate: () => true, differenzeDaRifare: false }, () => {
        schedaRef.aggiornaSegnalazioniFotoDelBox({ isValid: true, allPageItems: [] });
        assert.strictEqual(schedaRef.differenzeDaRifare, true);
    });
});

test("le differenze si ricalcolano se mai fatte o se un'operazione sulle foto le ha toccate", () => {
    conMetodi({ segnalazioniDelBox: null, differenzeDaRifare: false }, () => {
        assert.strictEqual(schedaRef.differenzeDaRicalcolare(), true);
        schedaRef.memorizzaSegnalazioni([]);
        //Calcolate e non toccate: tornando sull'edit non si rifanno (I20-992).
        assert.strictEqual(schedaRef.differenzeDaRicalcolare(), false);
        schedaRef.segnaDifferenzeDaRifare();
        assert.strictEqual(schedaRef.differenzeDaRicalcolare(), true);
        schedaRef.memorizzaSegnalazioni([{ label: "x" }]);
        assert.strictEqual(schedaRef.differenzeDaRicalcolare(), false);
        schedaRef.segnaDifferenzeDaRifare();
        schedaRef.dimenticaSegnalazioni();
        //Un'altra scheda riparte da capo, senza il segno di quella di prima.
        assert.strictEqual(schedaRef.differenzeDaRifare, false);
        assert.strictEqual(schedaRef.segnalazioniInMemoria(), null);
    });
});

test("la schermata di edit rifa' le differenze quando differenzeDaRicalcolare lo dice", () => {
    assert.match(sorgenteScheda, /if \(me\.differenzeDaRicalcolare\(\)\) \{\n\s+me\.memorizzaSegnalazioni\(await me\.differenzeDatiNelBox\(box, schedaRef\)\);/);
    assert.doesNotMatch(sorgenteScheda, /if \(me\.segnalazioniInMemoria\(\) == null\) \{\n\s+me\.memorizzaSegnalazioni/);
});

/// allineaBoxDopoSalvataggioPS con le differenze e l'esito dati.
async function allineamento(opzioni) {
    const memorizzate = [];
    let reimpaginato = 0;
    const salvati = { Modali: global.Modali, messaggioUtente: global.messaggioUtente };
    global.Modali = { confirm: async () => opzioni.aggiorna === true };
    global.messaggioUtente = () => { };
    try {
        return await conMetodi({
            codiceBoxDellaScheda: () => opzioni.codiceNuovo || "BOX1",
            differenzeDatiNelBox: async () => opzioni.differenze,
            differenzeDaChiedereDopoSalvaDescrizione: () => [],
            memorizzaSegnalazioni: d => { memorizzate.push(d); },
            applicaReimpaginazione: async () => { reimpaginato++; }
        }, async () => {
            const esito = await schedaRef.allineaBoxDopoSalvataggioPS({ isValid: true }, "BOX1", opzioni.dopoSalvaDescrizione || null);
            return { esito, memorizzate, reimpaginato };
        });
    }
    finally {
        Object.keys(salvati).forEach(k => { if (salvati[k] === undefined) { delete global[k]; } else { global[k] = salvati[k]; } });
    }
}

test("Applica P/S senza rifare il box: l'elenco della scheda tiene le differenze del dato nuovo", async () => {
    const differenze = [{ label: "descrizione", serverValue: "nuova" }];
    const r = await allineamento({ differenze: differenze, aggiorna: false });
    assert.strictEqual(r.esito, schedaRef.ESITI_ALLINEAMENTO_BOX.nessuno);
    assert.deepStrictEqual(r.memorizzate, [differenze]);
    assert.strictEqual(r.reimpaginato, 0);
});

test("dopo il Salva si tengono tutte le differenze, non solo quelle da chiedere", async () => {
    const differenze = [{ label: "descrizione", serverValue: "nuova" }];
    const r = await allineamento({ differenze: differenze, dopoSalvaDescrizione: { differenzePrecedenti: [] } });
    assert.strictEqual(r.esito, schedaRef.ESITI_ALLINEAMENTO_BOX.nessuno);
    assert.deepStrictEqual(r.memorizzate, [differenze]);
});

test("il box rifatto non memorizza le differenze di quello di prima", async () => {
    const r = await allineamento({ differenze: [{ label: "descrizione", serverValue: "nuova" }], aggiorna: true });
    assert.strictEqual(r.reimpaginato, 1);
    assert.deepStrictEqual(r.memorizzate, []);
    const cambioBox = await allineamento({ differenze: [], codiceNuovo: "BOX6" });
    assert.strictEqual(cambioBox.reimpaginato, 1);
    assert.deepStrictEqual(cambioBox.memorizzate, []);
});

test("il Fix foto applicato segna le differenze da rifare, rifiutato no", async () => {
    const salvati = { Modali: global.Modali, SistemazioneFoto: global.SistemazioneFoto, referenzaDelBox: global.referenzaDelBox, messaggioUtente: global.messaggioUtente };
    let risposta = true;
    global.Modali = { confirm: async () => risposta };
    global.SistemazioneFoto = { avvisoFotoAMano: () => null, sistemaFotoDelBox: () => { } };
    global.referenzaDelBox = async () => null;
    global.messaggioUtente = () => { };
    try {
        await conMetodi({ differenzeDaRifare: false }, async () => {
            risposta = false;
            assert.strictEqual(await schedaRef.proponiFixFoto({ isValid: true }, "?"), false);
            assert.strictEqual(schedaRef.differenzeDaRifare, false);
            risposta = true;
            assert.strictEqual(await schedaRef.proponiFixFoto({ isValid: true }, "?"), true);
            assert.strictEqual(schedaRef.differenzeDaRifare, true);
        });
    }
    finally {
        Object.keys(salvati).forEach(k => { if (salvati[k] === undefined) { delete global[k]; } else { global[k] = salvati[k]; } });
    }
});

test("aggiungere o togliere una foto extra nel box segna le differenze da rifare", () => {
    assert.match(metodo(sorgenteFoto, "impaginaFotoExtra(fotoExtraNome"), /this\.refSelected\.item = masterGroup;\n[^\n]*\n\s+this\.segnaDifferenzeDaRifare\(\);/);
    assert.match(metodo(sorgenteFoto, "eliminaFotoNelBox(nomeFoto"), /\.remove\(\);\n[^\n]*\n\s+this\.segnaDifferenzeDaRifare\(\);/);
    assert.match(metodo(sorgenteFoto, "escludiIncludiFotoExtraAuto("), /el\.remove\(\);\n\s+me\.segnaDifferenzeDaRifare\(\);/);
});

/* ---- Le viste: scheda, schermata e report ---- */

test("riletta la scheda dopo un cambio foto, anche il report aperto rilegge le voci del box", () => {
    const avvisati = [];
    const salvato = global.ReportIntegrita;
    global.ReportIntegrita = { vociDelBoxCambiate: b => { avvisati.push(b); } };
    const box = { isValid: true, parentPage: null };
    try {
        conMetodi({ leggiVociBollino: () => { }, aggiornaPulsanteSegnalazioni: () => { } }, () => {
            schedaRef.rileggiSegnalazioniDellaScheda(box);
        });
        assert.deepStrictEqual(avvisati, [box]);
        //Senza report non si lancia.
        delete global.ReportIntegrita;
        conMetodi({ leggiVociBollino: () => { }, aggiornaPulsanteSegnalazioni: () => { } }, () => {
            schedaRef.rileggiSegnalazioniDellaScheda(box);
        });
    }
    finally {
        if (salvato === undefined) { delete global.ReportIntegrita; } else { global.ReportIntegrita = salvato; }
    }
});

/// togliSegnalazioneParzialeDallaScheda su un box con le voci date.
function togliParziale(voci, guidId, prova) {
    const { box } = boxConBollino(voci);
    const riletti = [];
    conMetodi({ refSelected: { item: box }, rileggiSegnalazioniDellaScheda: b => { riletti.push(b); } }, () => {
        const dopo = schedaRef.togliSegnalazioneParzialeDallaScheda(box, guidId);
        prova(dopo, box, riletti, schedaRef.refSelected.item);
    });
}

const FEX = guidId => etichettaSegnalazioni.daSegnalazione(FotoExtraGruppo.segnalazione({ guidId: guidId, nome: "logo.psd", presenti: 1, totale: 2 }));

test("Estendi o Elimina di un'extra parziale: tolta la FEX-01, scheda, schermata e report lo sanno", () => {
    togliParziale([FEX("g1"), CSF_013], "g1", (dopo, box, riletti, seguito) => {
        assert.strictEqual(dopo.rigruppato, true);
        assert.strictEqual(seguito, dopo);
        assert.deepStrictEqual(riletti, [dopo]);
        assert.deepStrictEqual(Segnalazioni.leggiDalBox(dopo).map(v => v.c), ["CSF-013"]);
    });
});

test("la FEX-01 era l'unica: il bollino sparisce e la scheda si rilegge lo stesso", () => {
    togliParziale([FEX("g1")], "g1", (dopo, box, riletti) => {
        assert.strictEqual(dopo, box);
        assert.deepStrictEqual(riletti, [box]);
    });
});

test("senza la FEX-01 di quell'extra non si rilegge niente", () => {
    togliParziale([FEX("g2"), CSF_013], "g1", (dopo, box, riletti) => {
        assert.strictEqual(dopo, box);
        assert.deepStrictEqual(riletti, []);
    });
});

test("le operazioni che cambiano il dato sul server lo dicono al report con il canale della scheda", async () => {
    const chiamate = [];
    const box = { isValid: true };
    const seguito = { isValid: true, seguito: true };
    await conMetodi({ refSelected: { item: seguito }, avvisaReportDeiBoxRifatti: async (boxes, come) => { chiamate.push({ boxes, come }); return 1; } }, async () => {
        assert.strictEqual(await schedaRef.avvisaReportDelBoxDellaScheda(box), 1);
    });
    //Il box e' quello che la scheda segue adesso: il bollino o il fix possono averlo rigruppato.
    assert.deepStrictEqual(chiamate, [{ boxes: [seguito], come: "scheda" }]);
    await conMetodi({ refSelected: { item: { isValid: false } }, avvisaReportDeiBoxRifatti: async () => { chiamate.push("no"); return 1; } }, async () => {
        assert.strictEqual(await schedaRef.avvisaReportDelBoxDellaScheda(null), 0);
    });
    assert.strictEqual(chiamate.length, 1);
});

test("Applica P/S, porta su Istanta, Estendi ed Elimina avvisano il report; togli il meta ricalcola la PSD-01", () => {
    //L4: dopo il fix si va avanti con il box che la scheda segue (il fix puo' averlo rigruppato).
    assert.match(sorgenteFoto, /await me\.proponiFixFoto\(box, "Modifiche salvate\. Applicare il Fix Foto automatico\?"\);\n(?:\s*\/\/[^\n]*\n)*\s*if \(me\.refSelected != null && me\.refSelected\.item != null && me\.refSelected\.item\.isValid\) \{\s*box = me\.refSelected\.item;\s*\}\n\n[^\n]*\n[^\n]*\n\s+await me\.avvisaReportDelBoxDellaScheda\(box\);/);
    const porta = metodo(sorgenteFoto, "async aggiornaIstantaConFotoDelBox(");
    assert.match(porta, /me\.aggiornaSegnalazioniFotoDelBox\(me\.refSelected != null \? me\.refSelected\.item : null, \{ soloTogliere: true \}\);/);
    assert.match(porta, /if \(schedaRiscaricata\) \{\n[^\n]*\n\s+await me\.avvisaReportDelBoxDellaScheda\(null\);/);
    const estendi = metodo(sorgenteFoto, "async estendiFotoExtra(");
    assert.match(estendi, /me\.togliSegnalazioneParzialeDallaScheda\(box, parziale\.guidId\)/);
    assert.strictEqual((estendi.match(/await me\.avvisaReportDelBoxDellaScheda\(box\);/g) || []).length, 2);
    const elimina = metodo(sorgenteFoto, "async eliminaFotoExtraParziale(");
    assert.match(elimina, /me\.togliSegnalazioneParzialeDallaScheda\(box, parziale\.guidId\)/);
    assert.match(elimina, /await me\.avvisaReportDelBoxDellaScheda\(box\);/);
    assert.match(metodo(sorgenteFoto, "async eliminaMetaFoto("), /box = me\.aggiornaSegnalazioniFotoDelBox\(box\);\n\s+await me\.EditFotoPrimarieSecondarie\(box\);/);
});
