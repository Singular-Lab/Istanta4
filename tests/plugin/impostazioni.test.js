/*
 * I20-1293: la schermata Impostazioni del Plugin e la sincronizzazione dei file di SingularData.
 *
 * Chi passava da una macchina all'altra doveva copiare a mano i filtri nella cartella di postazione
 * giusta, in SingularData. Ora il plugin di agenzia dichiara nella chiave settings del suo
 * SourceCustomPlugin la sezione Sincronizzazioni, una voce per gruppo di file di lavoro, spente e
 * modificabili. Il valore vero sta solo su Istanta: la casella cambiata dal Plugin si salva nel
 * SourceCustomPlugin (CustomPlugin/salvaImpostazione), e le altre postazioni lo vedono con Aggiorna, che
 * riscarica la configurazione; niente localStorage. Con una voce accesa, la postazione che scrive un file di
 * quella voce lo scrive anche nelle cartelle delle altre postazioni che vede in SingularData; alle altre
 * macchine lo porta Dropbox. Il file delle lavorazioni e la lista del kit non si propagano mai.
 * Nella stessa schermata, fissa e non dal SourceCustomPlugin, la sezione Percorsi della lavorazione:
 * Links e Loghi della voce del documento in lavorazioni.json.
 *
 * utility.js e pluginMiddleware.js non si caricano sotto Node (require('indesign')): i membri si prendono
 * dal sorgente e girano su cartelle vere in una cartella temporanea. La schermata e' un modulo senza
 * dipendenze e si carica com'e'.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { leggiFileDelPlugin } = require("./fileDelPlugin");
const SchermataImpostazioni = require("../../plugin/impostazioni/schermata");

const RADICE = path.join(__dirname, "..", "..");
const UTILITY = leggiFileDelPlugin("utility.js").replace(/\r/g, "");
const MIDDLEWARE = leggiFileDelPlugin("pluginMiddleware.js").replace(/\r/g, "");

/// Il testo di un membro, da "    nome" alla sua graffa di chiusura (o alla fine della riga per le costanti).
function membro(sorgente, intestazione) {
    const inizio = sorgente.indexOf("\n    " + intestazione);
    assert.notStrictEqual(inizio, -1, intestazione + " non trovato: il test va aggiornato");
    const riga = sorgente.substring(inizio + 1, sorgente.indexOf("\n", inizio + 1));
    if (!/[{(]\s*$/.test(riga)) {
        return riga.replace(/,\s*$/, "");
    }
    return sorgente.substring(inizio + 1, sorgente.indexOf("\n    },\n", inizio) + "\n    }".length);
}

/// Il pluginMiddleware vero, per le sole impostazioni, con la configurazione del cliente data. localStorage
/// e' una trappola: se il codice lo tocca il test lo sa.
function middleware(settings, localStorage = trappolaLocalStorage()) {
    const nomi = ["getCampo(", "getImpostazioni(", "voceImpostazione(", "valoreImpostazione(", "salvaImpostazione(",
        "async aggiornaImpostazioni("];
    const corpo = nomi.map(n => membro(MIDDLEWARE, n)).join(",\n");
    const pm = new Function("customAgenzia", "localStorage", "XMLHttpRequestClient", "return ({\n" + corpo + "\n});")(undefined, localStorage, undefined);
    pm.callCustom = false;
    pm.customPluginDB = settings === undefined ? {} : { settings: settings };
    return pm;
}

function trappolaLocalStorage() {
    const usi = [];
    return { usi, getItem: (k) => { usi.push(k); return null; }, setItem: (k) => { usi.push(k); } };
}

/// Un XMLHttpRequestClient finto: registra le richieste e risponde con la risposta data (o con un errore).
function clientFinto(risposta, { errore = null } = {}) {
    const richieste = [];
    function Client() {
        this.send = (url, corpo, metodo, tipo) => {
            richieste.push({ url, corpo: corpo != null ? JSON.parse(corpo) : null, metodo, tipo });
            if (errore != null) {
                this.onerror(errore);
            }
            else {
                this.onload(JSON.stringify(risposta), false);
            }
        };
    }
    Client.richieste = richieste;
    return Client;
}

/// La Utility vera, per le cartelle e la sincronizzazione. pluginMiddleware decide le voci accese.
function utility(pluginMiddleware, messaggi = []) {
    const nomi = ["CARTELLA_DATI:", "NOME_FILE_LAVORAZIONI:", "_utenteInDesign:", "_senzaBarraFinale(", "_vociDellaCartella(",
        "nomeUtenteInDesign(", "nomeCartellaPostazione(", "cartellaDatiMacchina(", "percorsoFileLavorazioniMacchina(",
        "leggiFileLavorazioni(", "_voceNellElenco(", "voceLavorazioneDellaPostazione(", "VOCI_SINCRONIZZAZIONE:",
        "voceSincronizzazioneDelFile(", "sincronizzazioneAccesa(", "cartelleAltrePostazioni(", "scriviFileDiLavoro(",
        "propagaFileDiLavoro(", "NOMI_UTENTE_PREDEFINITI:"];
    const corpo = nomi.map(n => membro(UTILITY, n)).join(",\n");
    return new Function("require", "pluginMiddleware", "messaggioUtente", "app",
        "const Utility = ({\n" + corpo + "\n});\nreturn Utility;")(require, pluginMiddleware, (m, s) => messaggi.push([m, s]), undefined);
}

const VOCI = ["filtri", "allineamenti", "conteggio", "reportIntegrita"];

/// settings con la sezione Sincronizzazioni: le voci date accese, le altre spente, tutte modificabili.
function settingsCon(accese = []) {
    return {
        sezioni: [{
            id: "sincronizzazioni", titolo: "Sincronizzazioni",
            voci: VOCI.map(id => ({ id: id, tipo: "sincronizzazione", etichetta: id, valore: accese.includes(id), modificabile: true }))
        }]
    };
}

/// Un documento con SingularData e le cartelle di tre postazioni; restituisce i percorsi.
function documentoConPostazioni() {
    const doc = fs.mkdtempSync(path.join(os.tmpdir(), "i20-1293-"));
    const dati = path.join(doc, "SingularData");
    const postazioni = ["Marco_imac-grafica_aaaa", "Luca_mbp-luca_bbbb", "cccc"].map(n => path.join(dati, n));
    postazioni.forEach(p => fs.mkdirSync(p, { recursive: true }));
    return { doc, dati, mia: postazioni[0], altre: postazioni.slice(1) };
}

const leggi = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null);

/* ---- la configurazione dei clienti ---- */

//IST-462: dopo le Sincronizzazioni, l'Esportazione Correggo con il livello dei bollini, come Edro21.
test("Coop e Famila dichiarano le Sincronizzazioni: tutte le voci, spente e attivabili", () => {
    for (const cliente of ["Coopfi", "Famila"]) {
        const json = JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta/wwwroot/external_source", cliente, "SourceCustomPlugin.json"), "utf8"));
        const sezioni = json.settings.sezioni;
        assert.deepStrictEqual(sezioni.map(s => s.id), ["sincronizzazioni", "esportazioneCorreggo"], cliente + ": i percorsi non stanno nel JSON");
        assert.deepStrictEqual(sezioni[1].voci.map(v => [v.id, v.tipo, v.valore, v.modificabile]),
            [["livelloBollini", "opzioneExportCorreggo", "bollino_correggo", false]], cliente + ": livello dei bollini");
        assert.deepStrictEqual(sezioni[0].voci.map(v => v.id), VOCI, cliente);
        for (const voce of sezioni[0].voci) {
            assert.strictEqual(voce.tipo, "sincronizzazione", cliente + " " + voce.id);
            assert.strictEqual(voce.valore, false, cliente + " " + voce.id + " spenta");
            assert.strictEqual(voce.modificabile, true, cliente + " " + voce.id + " attivabile");
        }
    }
});

//I20-1294: per Edro21 le sincronizzazioni non ci sono.
//IST-462: Edro21 dichiara solo l'Esportazione Correggo, con il livello dei bollini, fisso.
//Dal 18/12 (233bb4ba) anche pagine nascoste, simbolo di censura, intervallo di pagine e alias promo,
//tutte accese e fisse.
//Dal 18/12 (2b1d9ecb) il livello dei bollini di Edro21 si chiama «bollini x Correggo», come nei documenti.
//IST-611: in piu' «Pubblica solo il PDF», spenta e modificabile dall'operatore.
test("Edro21 dichiara solo l'Esportazione Correggo con il livello dei bollini", () => {
    const json = JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json"), "utf8"));
    const sezioni = json.settings.sezioni;
    assert.deepStrictEqual(sezioni.map(s => s.id), ["esportazioneCorreggo"], "niente sincronizzazioni per Edro21");
    assert.deepStrictEqual(sezioni[0].voci.map(v => [v.id, v.tipo, v.valore, v.modificabile]),
        [["livelloBollini", "opzioneExportCorreggo", "bollini x Correggo", false],
         ["pagineNascoste", "opzioneExportCorreggo", true, false],
         ["simboloCensura", "opzioneExportCorreggo", "censura_export", false],
         ["intervalloPagine", "opzioneExportCorreggo", true, false],
         ["promoAlias", "opzioneExportCorreggo", true, false],
         ["soloPdf", "opzioneExportCorreggo", false, true]]);
});

test("ogni voce dichiarata dai clienti e' una voce che il Plugin sa sincronizzare", () => {
    const u = utility(middleware(settingsCon()));
    assert.deepStrictEqual(Object.keys(u.VOCI_SINCRONIZZAZIONE), VOCI);
});

/* ---- il valore di una voce: solo quello di Istanta ---- */

test("il valore di una voce e' quello del SourceCustomPlugin scaricato, senza localStorage", () => {
    const trappola = trappolaLocalStorage();
    const pm = middleware(settingsCon(["filtri"]), trappola);

    assert.strictEqual(pm.valoreImpostazione("sincronizzazioni", "filtri"), true);
    assert.strictEqual(pm.valoreImpostazione("sincronizzazioni", "allineamenti"), false);
    assert.deepStrictEqual(trappola.usi, []);
});

test("una voce modificabile cambiata dal Plugin si salva su Istanta e, confermata, cambia anche nel Plugin", async () => {
    const trappola = trappolaLocalStorage();
    const pm = middleware(settingsCon(), trappola);
    const Client = clientFinto({ esito: true });

    const esito = await pm.salvaImpostazione("sincronizzazioni", "allineamenti", true, Client);

    assert.deepStrictEqual(esito, { esito: true, errore: "" });
    assert.deepStrictEqual(Client.richieste, [{
        url: "CustomPlugin/salvaImpostazione", metodo: "PUT", tipo: "application/json",
        corpo: { sezione: "sincronizzazioni", voce: "allineamenti", valore: true }
    }]);
    assert.strictEqual(pm.valoreImpostazione("sincronizzazioni", "allineamenti"), true);
    assert.deepStrictEqual(trappola.usi, []);
});

test("se Istanta rifiuta o non risponde il valore resta quello di prima, con il motivo", async () => {
    const pm = middleware(settingsCon(["filtri"]));

    const rifiutata = await pm.salvaImpostazione("sincronizzazioni", "filtri", false, clientFinto({ esito: false, error: "non modificabile dal Plugin" }));
    const irraggiungibile = await pm.salvaImpostazione("sincronizzazioni", "filtri", false, clientFinto(null, { errore: 500 }));

    assert.deepStrictEqual(rifiutata, { esito: false, errore: "non modificabile dal Plugin" });
    assert.strictEqual(irraggiungibile.esito, false);
    assert.match(irraggiungibile.errore, /500/);
    assert.strictEqual(pm.valoreImpostazione("sincronizzazioni", "filtri"), true);
});

test("una voce non modificabile, o che non c'e', non parte nemmeno verso Istanta", async () => {
    const settings = settingsCon(["filtri"]);
    settings.sezioni[0].voci[0].modificabile = false;
    const pm = middleware(settings);
    const Client = clientFinto({ esito: true });

    assert.strictEqual((await pm.salvaImpostazione("sincronizzazioni", "filtri", false, Client)).esito, false);
    assert.strictEqual((await pm.salvaImpostazione("sincronizzazioni", "inventata", true, Client)).esito, false);
    assert.deepStrictEqual(Client.richieste, []);
    assert.strictEqual(pm.valoreImpostazione("sincronizzazioni", "filtri"), true);
});

test("Aggiorna riscarica da Istanta la configurazione e le voci prendono i valori nuovi", async () => {
    const pm = middleware(settingsCon());
    //Un'altra postazione ha acceso Filtri su Istanta: getCustomPlugin riscarica la configurazione.
    pm.getCustomPlugin = async function () { this.customPluginDB = { settings: settingsCon(["filtri"]) }; };

    await pm.aggiornaImpostazioni();

    assert.strictEqual(pm.valoreImpostazione("sincronizzazioni", "filtri"), true);
});

test("senza settings, o con una voce che non c'e', non c'e' niente da leggere", () => {
    assert.strictEqual(middleware(undefined).getImpostazioni(), null);
    assert.strictEqual(middleware(undefined).valoreImpostazione("sincronizzazioni", "filtri"), null);
    assert.strictEqual(middleware(settingsCon()).valoreImpostazione("sincronizzazioni", "inventata"), null);
});

test("il Plugin non usa piu' il localStorage per le Impostazioni", () => {
    assert.ok(!MIDDLEWARE.includes("impostazioniPostazione"));
    assert.ok(!leggiFileDelPlugin("impostazioni/schermata.js").includes("localStorage"));
});

test("la schermata ha il pulsante Aggiorna e la casella salva su Istanta", () => {
    const schermata = leggiFileDelPlugin("impostazioni/schermata.js").replace(/\r/g, "");
    assert.ok(schermata.includes("await pluginMiddleware.aggiornaImpostazioni();"));
    assert.ok(schermata.includes("await pluginMiddleware.salvaImpostazione(idSezione, idVoce, valore);"));
    assert.ok(schermata.includes('<button id="aggiornaImpostazioni">Aggiorna</button>'));
});

/* ---- la sincronizzazione ---- */

test("con la voce Filtri accesa i filtri confermati si ritrovano identici in tutte le postazioni", () => {
    const { mia, altre } = documentoConPostazioni();
    const u = utility({ valoreImpostazione: (s, v) => s === "sincronizzazioni" && v === "filtri" });
    const testo = JSON.stringify([{ pagina: 4, filtri: [{ limite: 3 }] }]);

    const nonScritte = u.scriviFileDiLavoro(mia + "/FiltriPROMO24B.json", testo);

    assert.deepStrictEqual(nonScritte, []);
    for (const cartella of [mia, ...altre]) {
        assert.strictEqual(leggi(cartella + "/FiltriPROMO24B.json"), testo, cartella);
    }
});

test("con la voce spenta il file cambia solo nella cartella della postazione", () => {
    const { mia, altre } = documentoConPostazioni();
    fs.writeFileSync(altre[0] + "/Filtri.json", "vecchio");
    const u = utility({ valoreImpostazione: () => false });

    u.scriviFileDiLavoro(mia + "/Filtri.json", "nuovo");

    assert.strictEqual(leggi(mia + "/Filtri.json"), "nuovo");
    assert.strictEqual(leggi(altre[0] + "/Filtri.json"), "vecchio");
    assert.strictEqual(leggi(altre[1] + "/Filtri.json"), null);
});

test("ogni voce propaga solo i suoi file", () => {
    const { mia, altre } = documentoConPostazioni();
    const u = utility({ valoreImpostazione: (s, v) => v === "conteggio" });

    u.scriviFileDiLavoro(mia + "/listaRefConteggio.json", "c");
    u.scriviFileDiLavoro(mia + "/listaRefEsclusePROMO.json", "e");
    u.scriviFileDiLavoro(mia + "/allineamenti.json", "a");

    assert.strictEqual(leggi(altre[0] + "/listaRefConteggio.json"), "c");
    assert.strictEqual(leggi(altre[0] + "/listaRefEsclusePROMO.json"), "e");
    assert.strictEqual(leggi(altre[0] + "/allineamenti.json"), null);
});

test("i file di ogni voce sono riconosciuti per nome; file delle lavorazioni e lista del kit non sono di nessuna", () => {
    const u = utility({ valoreImpostazione: () => true });
    const attese = {
        "Filtri.json": "filtri", "FiltriPROMO24B_UFI.json": "filtri", "allineamenti.json": "allineamenti",
        "listaRefConteggio.json": "conteggio", "listaRefEscluse.json": "conteggio",
        "reportIntegrita_3238.json": "reportIntegrita", "whitelistIntegrita_3238.json": "reportIntegrita",
        //Le correzioni Correggo rifiutate restano della postazione: non sono una voce.
        "correggoRifiutate_3238.json": null,
        "lavorazioni.json": null, "CN_TO_listaKit3238.json": null, "listaKit3238.json": null, "listaImpaginata3238.json": null
    };
    for (const nome of Object.keys(attese)) {
        assert.strictEqual(u.voceSincronizzazioneDelFile(nome), attese[nome], nome);
    }
});

test("con tutte le voci accese, file delle lavorazioni e lista del kit restano nella cartella della postazione", () => {
    const { mia, altre } = documentoConPostazioni();
    const u = utility({ valoreImpostazione: () => true });

    u.scriviFileDiLavoro(mia + "/lavorazioni.json", "[]");
    u.scriviFileDiLavoro(mia + "/CN_TO_listaKit3238.json", "{}");

    for (const altra of altre) {
        assert.deepStrictEqual(fs.readdirSync(altra), [], altra);
    }
});

test("il conteggio scritto a pezzi si propaga rileggendolo dal file", () => {
    const { mia, altre } = documentoConPostazioni();
    const u = utility({ valoreImpostazione: (s, v) => v === "conteggio" });
    fs.writeFileSync(mia + "/listaRefConteggio.json", "[{\"Pag\":2}]");

    u.propagaFileDiLavoro(mia + "/listaRefConteggio.json");

    assert.strictEqual(leggi(altre[1] + "/listaRefConteggio.json"), "[{\"Pag\":2}]");
});

test("fuori da SingularData non si propaga niente", () => {
    const doc = fs.mkdtempSync(path.join(os.tmpdir(), "i20-1293-"));
    fs.mkdirSync(path.join(doc, "logs", "postazione"), { recursive: true });
    fs.mkdirSync(path.join(doc, "logs", "altra"), { recursive: true });
    const u = utility({ valoreImpostazione: () => true });

    u.scriviFileDiLavoro(path.join(doc, "logs", "postazione", "Filtri.json"), "x");

    assert.deepStrictEqual(fs.readdirSync(path.join(doc, "logs", "altra")), []);
});

test("una postazione non scrivibile non ferma il salvataggio: le altre ricevono il file e l'operatore e' avvisato", { skip: process.getuid && process.getuid() === 0 }, () => {
    const { mia, altre } = documentoConPostazioni();
    fs.chmodSync(altre[0], 0o555);
    const messaggi = [];
    const u = utility({ valoreImpostazione: () => true }, messaggi);
    try {
        const nonScritte = u.scriviFileDiLavoro(mia + "/Filtri.json", "nuovo");

        assert.deepStrictEqual(nonScritte, [altre[0]]);
        assert.strictEqual(leggi(mia + "/Filtri.json"), "nuovo");
        assert.strictEqual(leggi(altre[1] + "/Filtri.json"), "nuovo");
        assert.strictEqual(messaggi.length, 1);
        assert.match(messaggi[0][0], /^Code TLY-11 .*Filtri\.json.*Luca_mbp-luca_bbbb/);
        assert.strictEqual(messaggi[0][1], "warning");
    }
    finally {
        fs.chmodSync(altre[0], 0o755);
    }
});

test("un errore nella cartella della postazione arriva a chi scrive, come prima", () => {
    const u = utility({ valoreImpostazione: () => true });
    assert.throws(() => u.scriviFileDiLavoro(path.join(os.tmpdir(), "i20-1293-non-esiste", "SingularData", "x", "Filtri.json"), "x"));
});

/* ---- le scritture dei file di lavoro passano dalla sincronizzazione ---- */

test("filtri, conteggio, referenze escluse, allineamenti e report si scrivono con scriviFileDiLavoro", () => {
    const senzaCommenti = (f) => leggiFileDelPlugin(f).replace(/\r/g, "").split("\n").filter(r => !r.trim().startsWith("//")).join("\n");
    const vietate = {
        "filtri.js": ["fs.writeFileSync(filtri.getNomeFileFiltriJson()"],
        "griglia.js": ["fs.writeFileSync(Utility.percorsoConteggio()", "fs.writeFileSync(Utility.percorsoRefEscluse()"],
        "CssFramework.js": ['fs.writeFileSync(Utility.percorsoDati("allineamenti.json")'],
        "reportIntegrita/reportIntegrita.js": ["fs.writeFileSync(filePath, JSON.stringify(wrapper", "fs.writeFileSync(this._getWhitelistIntegritaFilePath()"]
    };
    for (const file of Object.keys(vietate)) {
        const testo = senzaCommenti(file);
        for (const v of vietate[file]) {
            assert.ok(!testo.includes(v), file + ": " + v);
        }
    }
    assert.ok(senzaCommenti("filtri.js").includes("Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), "));
    assert.ok(senzaCommenti("griglia.js").includes("Utility.scriviFileDiLavoro(Utility.percorsoRefEscluse(), "));

    const indexNew = senzaCommenti("indexNew.js");
    const svuota = indexNew.indexOf("clearFile(filePath);\n                        Utility.propagaFileDiLavoro(filePath);");
    const pezzo = indexNew.indexOf("appendToFile(filePath, data);\n                            Utility.propagaFileDiLavoro(filePath);");
    assert.ok(svuota > 0 && pezzo > svuota, "il conteggio scritto a pezzi va propagato");
});

/* ---- la schermata ---- */

test("la schermata mostra le sezioni dichiarate, nell'ordine, col valore di Istanta", () => {
    const settings = settingsCon(["allineamenti"]);
    const u = utility({ valoreImpostazione: () => false });

    const sezioni = SchermataImpostazioni.sezioniDaMostrare(settings, (s, v) => v === "allineamenti", u.VOCI_SINCRONIZZAZIONE);

    assert.deepStrictEqual(sezioni.map(s => s.titolo), ["Sincronizzazioni"]);
    assert.deepStrictEqual(sezioni[0].voci.map(v => [v.id, v.valore, v.gestita, v.modificabile]),
        VOCI.map(id => [id, id === "allineamenti", true, true]));
});

test("una voce che il Plugin non conosce compare non gestita e non modificabile, e le altre restano", () => {
    const settings = settingsCon();
    settings.sezioni[0].voci.push({ id: "fotoLinks", tipo: "sincronizzazione", etichetta: "Foto", modificabile: true });
    settings.sezioni.push({ id: "futura", titolo: "Futura", voci: [{ id: "colore", tipo: "scelta", etichetta: "Colore", modificabile: true }] });
    const u = utility({ valoreImpostazione: () => false });

    const sezioni = SchermataImpostazioni.sezioniDaMostrare(settings, () => null, u.VOCI_SINCRONIZZAZIONE);

    const foto = sezioni[0].voci.find(v => v.id === "fotoLinks");
    assert.deepStrictEqual([foto.gestita, foto.modificabile], [false, false]);
    assert.deepStrictEqual(sezioni[1].voci.map(v => [v.id, v.gestita, v.modificabile]), [["colore", false, false]]);
    assert.strictEqual(sezioni[0].voci.filter(v => v.gestita).length, VOCI.length);
});

test("senza settings la schermata non ha sezioni dell'agenzia", () => {
    assert.deepStrictEqual(SchermataImpostazioni.sezioniDaMostrare(null, () => null, {}), []);
});

/* ---- I20-1294: la schermata senza impostazioni ---- */

/// Un jQuery finto, quanto basta a mostra(): ogni elemento ricorda l'html con cui nasce, il testo e i figli.
function jQueryFinto() {
    const contenitore = nodo("#contenitoreImpostazioni");
    function nodo(html) {
        const n = {
            html: html, testo: "", figli: [], attributi: {},
            empty() { n.figli = []; return n; },
            append(figlio) { n.figli.push(figlio); return n; },
            attr(k, v) { if (v === undefined) { return n.attributi[k]; } n.attributi[k] = v; return n; },
            text(s) { if (s === undefined) { return n.testo; } n.testo = String(s); return n; },
            css() { return n; }, on() { return n; }, prop() { return n; }, find() { return nodo(""); }
        };
        return n;
    }
    const $ = (s) => (s === "#contenitoreImpostazioni" ? contenitore : nodo(s));
    const tutti = (n = contenitore) => [n, ...n.figli.flatMap(f => tutti(f))];
    return { $, contenitore, tutti };
}

/// mostra() con la configurazione data e un documento senza lavorazione; restituisce gli elementi disegnati.
async function disegna(settings) {
    const finto = jQueryFinto();
    const globali = {
        $: finto.$,
        pluginMiddleware: middleware(settings),
        Utility: { VOCI_SINCRONIZZAZIONE: utility({ valoreImpostazione: () => false }).VOCI_SINCRONIZZAZIONE, voceLavorazioneDellaPostazione: () => null },
        riferimentoLavorazioneAperta: async () => ({ base: "", docName: "", libro: null }),
        idMacchina: () => "sm2_b8yQMMSqxt"
    };
    const prima = {};
    Object.keys(globali).forEach(k => { prima[k] = global[k]; global[k] = globali[k]; });
    try {
        await SchermataImpostazioni.mostra();
    }
    finally {
        Object.keys(globali).forEach(k => { if (prima[k] === undefined) { delete global[k]; } else { global[k] = prima[k]; } });
    }
    return finto.tutti();
}

const conAggiorna = (elementi) => elementi.some(e => String(e.html).includes('id="aggiornaImpostazioni"'));
const conTestoSenzaImpostazioni = (elementi) => elementi.some(e => e.testo === SchermataImpostazioni.TESTO_SENZA_IMPOSTAZIONI);
const sezioniDisegnate = (elementi) => elementi.map(e => e.attributi["data-sezione"]).filter(Boolean);

test("senza impostazioni del cliente la schermata lo spiega, senza Aggiorna, e mostra i percorsi", async () => {
    for (const settings of [undefined, null, {}, { sezioni: [] }]) {
        const elementi = await disegna(settings);

        assert.ok(!conAggiorna(elementi), JSON.stringify(settings) + ": Aggiorna non c'e'");
        assert.ok(conTestoSenzaImpostazioni(elementi), JSON.stringify(settings) + ": c'e' il testo");
        assert.deepStrictEqual(sezioniDisegnate(elementi), ["senzaImpostazioni", "percorsiLavorazione"], JSON.stringify(settings));
        //Il riquadro ha solo il testo, senza titolo: sono impostazioni di sistema, non dell'agenzia.
        const riquadro = elementi.find(e => e.attributi["data-sezione"] === "senzaImpostazioni");
        assert.deepStrictEqual(riquadro.figli.map(f => f.testo), [SchermataImpostazioni.TESTO_SENZA_IMPOSTAZIONI]);
        assert.ok(!elementi.some(e => /agenzia/i.test(e.testo)), JSON.stringify(settings) + ": niente \"agenzia\" nella schermata");
    }
});

test("il testo senza impostazioni e' quello scelto", () => {
    assert.strictEqual(SchermataImpostazioni.TESTO_SENZA_IMPOSTAZIONI,
        "Le sincronizzazioni dei file di SingularData non sono attive: ogni postazione salva i suoi file di lavoro solo nella propria cartella.");
});

test("con le impostazioni del cliente c'e' Aggiorna e non c'e' il testo", async () => {
    const elementi = await disegna(settingsCon(["filtri"]));

    assert.ok(conAggiorna(elementi));
    assert.ok(!conTestoSenzaImpostazioni(elementi));
    assert.deepStrictEqual(sezioniDisegnate(elementi), ["sincronizzazioni", "percorsiLavorazione"]);
});

test("i percorsi della lavorazione sono Links e Loghi della voce del documento in lavorazioni.json", () => {
    const { doc, mia } = documentoConPostazioni();
    fs.writeFileSync(mia + "/lavorazioni.json", JSON.stringify([
        { file: "altro.indd", id: 1, pathLinks: "/altro/Links/", pathLoghi: "/altro/Links/Loghi/" },
        { file: "PROMO24B_UFI.indd", id: 3238, pathLinks: doc + "/Links/", pathLoghi: doc + "/Links/Loghi/" }
    ]));
    const u = utility({ valoreImpostazione: () => false });
    //La cartella della postazione comincia col nome utente di InDesign: qui quella di Marco.
    u._utenteInDesign = "Marco";

    const voce = u.voceLavorazioneDellaPostazione(doc, "imac-grafica_aaaa", "PROMO24B_UFI.indd");

    assert.deepStrictEqual(SchermataImpostazioni.percorsiDellaVoce(voce), { links: doc + "/Links/", loghi: doc + "/Links/Loghi/" });
});

test("senza lavorazione aperta non ci sono percorsi da mostrare", () => {
    const { doc } = documentoConPostazioni();
    const u = utility({ valoreImpostazione: () => false });

    assert.strictEqual(u.voceLavorazioneDellaPostazione(doc, "imac-grafica_aaaa", "nuovo.indd"), null);
    assert.strictEqual(u.voceLavorazioneDellaPostazione("", "imac-grafica_aaaa", ""), null);
    assert.strictEqual(SchermataImpostazioni.percorsiDellaVoce(null), null);
});

test("il pulsante Impostazioni in testata apre la scheda, che si ridisegna a ogni apertura", () => {
    const html = fs.readFileSync(path.join(RADICE, "plugin/index.html"), "utf8");
    assert.match(html, /id="impostazioniImage" src="images\/header_impostazioni_button\.png"[^>]*subTab="TabImpostazioni"/);
    assert.match(html, /changeSubMenu\('TabImpostazioni', true\)/);
    assert.match(html, /class="subTabImpostazioni"[\s\S]*?data-method="SchermataImpostazioni\.mostra"/);
    assert.match(html, /id="TabImpostazioni"[^>]*class="tabcontent"/);
    assert.ok(fs.existsSync(path.join(RADICE, "plugin/images/header_impostazioni_button.png")));
    assert.ok(fs.existsSync(path.join(RADICE, "plugin/images/header_impostazioni_button_active.png")));
});

/* ---- I20-1299: il pulsante Impostazioni lo vede il solo superAdmin ---- */

test("il pulsante Impostazioni parte nascosto in index.html", () => {
    const html = fs.readFileSync(path.join(RADICE, "plugin/index.html"), "utf8");
    const pulsante = /<img id="impostazioniImage"[^>]*>/.exec(html)[0];
    assert.match(pulsante, /style="[^"]*display:\s*none;?[^"]*"/);
});

test("setFinestrePerRuolo mostra le Impostazioni al solo superAdmin, e le nasconde a tutti gli altri ruoli", () => {
    const sorgente = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");
    const ruoli = /const RuoloUtente = \{[\s\S]*?\};/.exec(sorgente)[0];
    const inizio = sorgente.indexOf("function setFinestrePerRuolo()");
    const fine = sorgente.indexOf("\n}\n", inizio) + 2;
    const funzione = sorgente.slice(inizio, fine);

    const visibilitaPer = ruolo => {
        const stato = {};
        const $ = selettore => ({
            show() { stato[selettore] = true; return this; },
            hide() { stato[selettore] = false; return this; }
        });
        new Function("$", "ruoloUtenteLoggato", "testMode", ruoli + "\n" + funzione + "\nsetFinestrePerRuolo();")($, ruolo, false);
        return stato["#impostazioniImage"];
    };

    assert.strictEqual(visibilitaPer(1), true, "superAdmin");
    assert.strictEqual(visibilitaPer(2), false, "agenzia");
    assert.strictEqual(visibilitaPer(4), false, "GDO");
    assert.strictEqual(visibilitaPer(5), false, "punto vendita");
    assert.strictEqual(visibilitaPer(0), false, "ruolo non trovato");
});
