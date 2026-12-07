/*
 * TASK-dc0c0350: in Cambia foto (anche da Foto P/S) l'operatore sceglie dall'archivio la foto che e'
 * gia' nel riquadro del box, per allineare Istanta all'impaginato. Esempio: nel box 1234.jpg, su
 * Istanta 12345.jpg; da Foto P/S, Carica foto, sceglie 1234.jpg fra le foto gia' caricate.
 *
 * Prima updateImmagineEsistente cercava il riquadro col nome della foto del dato (12345.jpg), non lo
 * trovava e reimpaginava 1234.jpg: il box si spostava. Ora, se nel box c'e' il riquadro della
 * referenza con quel nome e il suo file ha l'impronta della foto scelta, si aggiorna solo Istanta e
 * l'impaginato non cambia di un millimetro. Con un'impronta diversa, o senza quel riquadro, si
 * impagina come prima.
 *
 * schedaRef.js (con schedaFoto.js mescolato dentro) si carica sotto Node: InDesign, uxp e il server
 * sono finti.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");

const schedaRef = require("../../plugin/schedaRef.js");
const XMLHttpRequestClient = require("../../plugin/XMLHttpRequestClient.js");

const CAMPI = { nomeFotoPrimaria: "immagine", nomeFotoSecondaria: "foto_secondaria" };

/// Un riquadro foto finto: label, nome del file collegato, cartella.
function riquadro(label, nome, stato = "NORMAL") {
    const link = { name: nome, filePath: "/Lavorazioni/P2622/Links/" + nome, status: { toString: () => stato } };
    return { label, link, graphics: { length: 1, item: () => ({ itemLink: link }) } };
}

/// Prova updateImmagineEsistente: opzioni.riquadri gli elementi del box, opzioni.md5DelFile
/// l'impronta dei file del box, opzioni.risposta quello che risponde Istanta.
async function conScelta(opzioni, prova) {
    const fatti = { richieste: [], scaricate: [], impaginate: [], letti: [], schedaRidisegnata: 0 };
    const box = { isValid: true, allPageItems: opzioni.riquadri };
    const salvate = {};
    const globali = {
        XMLHttpRequest: class { },
        pluginMiddleware: { getCampo: n => CAMPI[n] || null, getFotoDaTracciato: () => null, eSegnapostoFoto: () => false },
        ficoProcess: { getCanaleLavorazioneCorrente: () => ({ sigla: "VOL" }), getAreaLavorazioneCorrente: () => ({ sigla: "NAZ" }) },
        idKitLavorazione: 55,
        messaggioUtente: () => { },
        ReperimentoFoto: {
            assicuraFotoNeiLinks: async (nome, guid) => { fatti.scaricate.push(nome); return true; },
            impaginaFotoAppenaDisponibile: async (nome, b, rettangolo, codice) => { fatti.impaginate.push([nome, codice]); return { box: b, fotoRectangle: rettangolo }; }
        },
        scaricamentoFoto: { md5ArrayBuffer: () => opzioni.md5DelFile }
    };
    Object.keys(globali).forEach(k => { salvate[k] = Object.prototype.hasOwnProperty.call(global, k) ? global[k] : undefined; global[k] = globali[k]; });
    const originali = { refSelected: schedaRef.refSelected, schedeRefDati: schedaRef.schedeRefDati, EditFotoPrimarieSecondarie: schedaRef.EditFotoPrimarieSecondarie, idRecDelBoxAperto: schedaRef.idRecDelBoxAperto, idLavRecDelBoxAperto: schedaRef.idLavRecDelBoxAperto };
    schedaRef.refSelected = { item: box };
    schedaRef.schedeRefDati = [
        { idRec: 9, recordInTracciato: { "Referenza.Codice": "680443", StatoSelezione: 1, "Foto.Nome": "12345.jpg", "Scatto.CodiceGruppo": "680443,680444" } },
        { idRec: 10, recordInTracciato: { "Referenza.Codice": "680444", StatoSelezione: 2, "Foto.Nome": "680444_1_AD.psd", "Scatto.CodiceGruppo": "680443,680444" } }
    ];
    schedaRef.EditFotoPrimarieSecondarie = async () => { fatti.schedaRidisegnata++; };
    schedaRef.idRecDelBoxAperto = () => 9;
    schedaRef.idLavRecDelBoxAperto = () => 0;
    const sendVero = XMLHttpRequestClient.prototype.send;
    XMLHttpRequestClient.prototype.send = function (url, formData, metodo) {
        fatti.richieste.push({ url, metodo, campi: Object.fromEntries(formData.entries()) });
        this.onload(Object.assign({ esito: true, guidId: "G7", id: 7 }, opzioni.risposta), true);
    };
    const caricaVero = Module._load;
    Module._load = function (richiesta) {
        if (richiesta === "uxp") {
            return {
                storage: {
                    formats: { binary: "binary" },
                    localFileSystem: { getEntryWithUrl: async url => { fatti.letti.push(url); return { read: async () => new Uint8Array([1, 2, 3]).buffer }; } }
                }
            };
        }
        return caricaVero.apply(this, arguments);
    };
    try {
        const esito = await schedaRef.updateImmagineEsistente(opzioni.codice || "680443", null, null, opzioni.soloLavorazione === true, 7, opzioni.archivio || []);
        await prova(esito, fatti, schedaRef.schedeRefDati);
    }
    finally {
        Module._load = caricaVero;
        XMLHttpRequestClient.prototype.send = sendVero;
        Object.keys(originali).forEach(k => { schedaRef[k] = originali[k]; });
        Object.keys(salvate).forEach(k => { if (salvate[k] === undefined) { delete global[k]; } else { global[k] = salvate[k]; } });
    }
}

test("la foto dell'impaginato scelta dall'archivio, identica: si aggiorna Istanta e il box non si tocca", async () => {
    await conScelta({
        riquadri: [riquadro("immagine$680443", "1234.jpg"), riquadro("foto_secondaria$680444", "680444_1_AD.psd")],
        md5DelFile: "abc123",
        risposta: { nomeReale: "1234.jpg", Hash: "ABC123" }
    }, (esito, fatti, schede) => {
        assert.strictEqual(esito, true);
        assert.strictEqual(fatti.richieste.length, 1);
        assert.strictEqual(fatti.richieste[0].url, "SyncFoto/updateImmagineEsistente/0");
        assert.strictEqual(fatti.richieste[0].campi.Id, "7");
        //Il box non cambia: niente scaricamento, niente impaginazione.
        assert.deepStrictEqual(fatti.scaricate, []);
        assert.deepStrictEqual(fatti.impaginate, []);
        assert.deepStrictEqual(fatti.letti, ["file:///Lavorazioni/P2622/Links/1234.jpg"]);
        //La scheda ha la foto nuova di Istanta.
        assert.strictEqual(schede[0].recordInTracciato["Foto.Nome"], "1234.jpg");
        assert.strictEqual(schede[0].recordInTracciato["Foto.Hash"], "ABC123");
        assert.strictEqual(fatti.schedaRidisegnata, 1);
    });
});

test("l'impronta puo' venire dall'elenco dell'archivio, e vale anche solo per la lavorazione", async () => {
    await conScelta({
        riquadri: [riquadro("immagine$680443", "1234.JPG")],
        md5DelFile: "ABC123",
        soloLavorazione: true,
        archivio: [{ Id: 7, Nome: "1234.jpg", Hash: "abc123" }],
        risposta: { nomeReale: "1234.jpg" }
    }, (esito, fatti, schede) => {
        assert.strictEqual(esito, true);
        assert.strictEqual(fatti.richieste[0].campi.validaSoloPerLavorazione, "true");
        assert.deepStrictEqual(fatti.impaginate, []);
        assert.strictEqual(schede[0].recordInTracciato["Foto.IsMeta"], true);
    });
});

test("stesso nome ma impronta diversa: si impagina come prima", async () => {
    await conScelta({
        riquadri: [riquadro("immagine$680443", "1234.jpg")],
        md5DelFile: "DIVERSA",
        risposta: { nomeReale: "1234.jpg", Hash: "ABC123" }
    }, (esito, fatti) => {
        assert.strictEqual(esito, true);
        assert.deepStrictEqual(fatti.scaricate, ["1234.jpg"]);
        assert.deepStrictEqual(fatti.impaginate, [["1234.jpg", "680443"]]);
    });
});

test("la foto scelta non e' nel box: si impagina come prima", async () => {
    await conScelta({
        riquadri: [riquadro("immagine$680443", "12345.jpg")],
        md5DelFile: "ABC123",
        risposta: { nomeReale: "1234.jpg", Hash: "ABC123" }
    }, (esito, fatti) => {
        assert.deepStrictEqual(fatti.impaginate, [["1234.jpg", "680443"]]);
        assert.deepStrictEqual(fatti.letti, []);
    });
});

test("la foto e' nel riquadro di un'altra referenza del box: si impagina come prima", async () => {
    await conScelta({
        riquadri: [riquadro("immagine$680443", "12345.jpg"), riquadro("foto_secondaria$680444", "1234.jpg")],
        md5DelFile: "ABC123",
        risposta: { nomeReale: "1234.jpg", Hash: "ABC123" }
    }, (esito, fatti) => {
        assert.deepStrictEqual(fatti.impaginate, [["1234.jpg", "680443"]]);
    });
});

test("collegamento mancante o impronta sconosciuta: non si puo' dire che sia identica, si impagina", async () => {
    await conScelta({
        riquadri: [riquadro("immagine$680443", "1234.jpg", "LINK_MISSING")],
        md5DelFile: "ABC123",
        risposta: { nomeReale: "1234.jpg", Hash: "ABC123" }
    }, (esito, fatti) => {
        assert.deepStrictEqual(fatti.impaginate, [["1234.jpg", "680443"]]);
    });
    await conScelta({
        riquadri: [riquadro("immagine$680443", "1234.jpg")],
        md5DelFile: "ABC123",
        risposta: { nomeReale: "1234.jpg" }
    }, (esito, fatti) => {
        assert.deepStrictEqual(fatti.impaginate, [["1234.jpg", "680443"]]);
    });
});

test("il riquadro della referenza con la foto: per codice dalla label, nome senza maiuscole, solo riquadri foto", () => {
    const salvati = { dati: schedaRef.schedeRefDati, middleware: global.pluginMiddleware };
    global.pluginMiddleware = { getCampo: n => CAMPI[n] || null };
    schedaRef.schedeRefDati = [{ recordInTracciato: { "Referenza.Codice": "680443" } }, { recordInTracciato: { "Referenza.Codice": 680444 } }];
    try {
        const primaria = riquadro("immagine$680443", "1234.jpg");
        const secondaria = riquadro("foto_secondaria$680444", "5678.psd");
        const logo = riquadro("foto_extra$1234.jpg$tipo_2", "1234.jpg");
        const box = { allPageItems: [logo, { label: "testo", graphics: { length: 0 } }, primaria, secondaria] };
        assert.strictEqual(schedaRef.riquadroDellaReferenzaConFoto(box, "680443", "1234.JPG").item, primaria);
        assert.strictEqual(schedaRef.riquadroDellaReferenzaConFoto(box, "680444", "5678.psd").item, secondaria);
        assert.strictEqual(schedaRef.riquadroDellaReferenzaConFoto(box, "680444", "1234.jpg"), null, "nome di un'altra referenza");
        assert.strictEqual(schedaRef.riquadroDellaReferenzaConFoto(box, "680443", "assente.jpg"), null);
        assert.strictEqual(schedaRef.riquadroDellaReferenzaConFoto(box, "680443", ""), null);
        assert.strictEqual(schedaRef.riquadroDellaReferenzaConFoto(null, "680443", "1234.jpg"), null);
    }
    finally {
        schedaRef.schedeRefDati = salvati.dati;
        if (salvati.middleware === undefined) { delete global.pluginMiddleware; } else { global.pluginMiddleware = salvati.middleware; }
    }
});
