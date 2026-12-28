/*
 * TASK-2a519749: i kit maschera, cioe' i kit di design su un canale o un'area proxy (maschera).
 *
 * - Le tendine della ricerca kit mostrano, in fondo alle voci di sempre, le maschere con almeno un membro nei
 *   tracciati della promo.
 * - Un kit maschera non avviato non parte con iniziaLavorazione: la finestra di avvio fa scegliere i membri di
 *   ogni asse maschera e il pilota, e Avvia manda POST FicoProcess/iniziaLavorazioneMaschera. Un membro che non e'
 *   nei tracciati, o che non ha nessuna combinazione disponibile, e' disattivo; una combinazione del prodotto non
 *   disponibile blocca l'avvio con "manca la combinazione CY·TO: togli un membro o rivedi le liste caricate".
 * - L'avvio massivo salta i kit maschera e lo dice.
 * - L'export di una lavorazione maschera porta propagazione e guidPilotaAtteso (invio e svuotamento); per
 *   Correggo la propagazione viene dalla casella "Esporta solo pilota" della scheda Esporta (TASK-fa294d39:
 *   compare solo per Correggo su una lavorazione maschera, parte spenta; accesa pilota, spenta tutti), per gli
 *   altri tipi e' sempre "tutti". Le lavorazioni normali non cambiano.
 *
 * kitProxy.js e' puro e si carica com'e'. ficoProcess.js e indexNew.js fanno require('indesign'): i pezzi si
 * prendono dal sorgente, come negli altri test del Plugin.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");
const KitProxy = require("../../plugin/kitProxy");

const FICO = leggiFileDelPlugin("ficoProcess.js").replace(/\r/g, "");
const INDEX_NEW = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");
const HTML = leggiFileDelPlugin("index.html").replace(/\r/g, "");
const SORGENTE_KIT_PROXY = leggiFileDelPlugin("kitProxy.js").replace(/\r/g, "");

/* ---- dati di prova ---- */

const CANALI = [
    { guidID: "c-cn", sigla: "CN" },
    { guidID: "c-cy", sigla: "CY" },
    { guidID: "c-es", sigla: "ES" },
    { guidID: "c-xx", sigla: "XX" },
    { guidID: "c-ss", sigla: "SS", proxy: ["c-cn", "c-cy", "c-xx"] },
    { guidID: "c-mm", sigla: "MM", proxy: ["c-zz"] },
    { guidID: "c-vuoto", sigla: "VU", proxy: [] }
];
const AREE = [
    { guidID: "a-la", sigla: "LA" },
    { guidID: "a-to", sigla: "TO" },
    { guidID: "a-mi", sigla: "MI" },
    { guidID: "a-no", sigla: "NO", proxy: ["a-to", "a-mi"] }
];
const SIGLE = {
    canale: (g) => KitProxy.siglaDi(CANALI, g),
    area: (g) => KitProxy.siglaDi(AREE, g)
};

/// Canale maschera SS (CN, CY, XX) su area normale LA: tutte le combinazioni disponibili.
const MASCHERA_CANALE = {
    guidIdKitMaschera: null,
    guidCanaleMaschera: "c-ss",
    guidAreaMaschera: "a-la",
    titolo: "Volantino SS/LA",
    canali: ["c-cn", "c-cy", "c-xx"],
    aree: ["a-la"],
    combinazioni: [
        { guidCanale: "c-cn", guidArea: "a-la", disponibile: true },
        { guidCanale: "c-cy", guidArea: "a-la", disponibile: true },
        { guidCanale: "c-xx", guidArea: "a-la", disponibile: true }
    ]
};

/// Canale e area maschera: CN, CY, ES per TO, MI. CY·TO non e' disponibile; ES non ha combinazioni disponibili.
const MASCHERA_DOPPIA = {
    guidIdKitMaschera: null,
    guidCanaleMaschera: "c-ss",
    guidAreaMaschera: "a-no",
    titolo: "Volantino SS/NO",
    canali: ["c-cn", "c-cy", "c-es"],
    aree: ["a-to", "a-mi"],
    combinazioni: [
        { guidCanale: "c-cn", guidArea: "a-to", disponibile: true },
        { guidCanale: "c-cn", guidArea: "a-mi", disponibile: true },
        { guidCanale: "c-cy", guidArea: "a-to", disponibile: false },
        { guidCanale: "c-cy", guidArea: "a-mi", disponibile: true },
        { guidCanale: "c-es", guidArea: "a-to", disponibile: false },
        { guidCanale: "c-es", guidArea: "a-mi", disponibile: false }
    ]
};

const TRACCIATI = [
    { guidCanale: "c-cn", guidArea: "a-la" },
    { guidCanale: "c-cy", guidArea: "a-la" },
    { guidCanale: "c-cn", guidArea: "a-to" },
    { guidCanale: "c-cy", guidArea: "a-mi" },
    { guidCanale: "c-es", guidArea: "a-mi" }
];
const PRESENTI = KitProxy.guidNeiTracciati(TRACCIATI);

const vista = (stato, asse) => stato[asse].map(m => [m.guid, m.selezionabile, m.spuntato]);

/* ---- il modulo ---- */

test("kitProxy.js e' puro: niente InDesign ne' UXP", () => {
    assert.doesNotMatch(SORGENTE_KIT_PROXY, /require\(['"](indesign|uxp|fs)['"]\)/);
    assert.match(SORGENTE_KIT_PROXY, /module\.exports = KitProxy;\s*$/);
});

/* ---- le tendine della ricerca kit ---- */

test("i guid dei tracciati, senza ripetizioni", () => {
    assert.deepStrictEqual(PRESENTI, { canali: ["c-cn", "c-cy", "c-es"], aree: ["a-la", "a-to", "a-mi"] });
    assert.deepStrictEqual(KitProxy.guidNeiTracciati(null), { canali: [], aree: [] });
});

test("in tendina le maschere con almeno un membro nei tracciati, e nessun'altra voce", () => {
    assert.deepStrictEqual(KitProxy.vociMaschera(CANALI, PRESENTI.canali).map(v => v.sigla), ["SS"]);
    assert.deepStrictEqual(KitProxy.vociMaschera(AREE, PRESENTI.aree).map(v => v.sigla), ["NO"]);
    //Nessun membro nei tracciati: MM non compare; proxy vuoto non e' una maschera.
    assert.deepStrictEqual(KitProxy.vociMaschera(CANALI, ["c-xx"]).map(v => v.sigla), ["SS"]);
    assert.deepStrictEqual(KitProxy.vociMaschera(CANALI, []), []);
    assert.deepStrictEqual(KitProxy.vociMaschera(null, PRESENTI.canali), []);
    //Una maschera gia' nei tracciati c'e' gia' come voce normale e non si ripete.
    assert.deepStrictEqual(KitProxy.vociMaschera(CANALI, ["c-cn", "c-ss"]), []);
    assert.strictEqual(KitProxy.eVoceMaschera({ guidID: "x", sigla: "X" }), false);
    assert.strictEqual(KitProxy.eVoceMaschera({ guidID: "x", sigla: "X", proxy: [] }), false);
});

/// kitPromoCmb_changed preso dal sorgente, con tendine finte che registrano le voci.
function tendineDopoLaPromo(sourceCanali, sourceAree, tracciati) {
    const inizio = INDEX_NEW.indexOf("function kitPromoCmb_changed()");
    assert.ok(inizio > 0, "kitPromoCmb_changed non trovata");
    const corpo = INDEX_NEW.substring(inizio, INDEX_NEW.indexOf("\n}\n", inizio) + 2);
    const menu = { "#kitCanaliCmb": [], "#kitAreeCmb": [] };
    const $ = (selettore) => ({
        val: () => "promo-1",
        css: () => undefined,
        find: () => ({ empty: () => { menu[selettore].length = 0; }, append: (html) => menu[selettore].push(html) })
    });
    const ficoProcess = { listaPromoAperte: [{ guidID: "promo-1", promoTracciatis: tracciati }], sourceCanali, sourceAree };
    const pluginMiddleware = { applicaSchemaDiOrdinamentoConPesi: (lista) => lista };
    const console = { log: () => {} };
    new Function("$", "ficoProcess", "pluginMiddleware", "KitProxy", "console", corpo + "\nkitPromoCmb_changed();")(
        $, ficoProcess, pluginMiddleware, KitProxy, console);
    const testi = (righe) => righe.map(r => r.replace(/<[^>]*>/g, ""));
    return { canali: testi(menu["#kitCanaliCmb"]), aree: testi(menu["#kitAreeCmb"]) };
}

test("le tendine: prima le voci di sempre, poi le maschere con membri nei tracciati", () => {
    const tendine = tendineDopoLaPromo(CANALI, AREE, TRACCIATI);
    assert.deepStrictEqual(tendine.canali, ["Seleziona Canale", "CN", "CY", "ES", "SS"]);
    assert.deepStrictEqual(tendine.aree, ["Seleziona Area", "LA", "TO", "MI", "NO"]);
});

test("senza voci proxy le tendine sono quelle di prima", () => {
    const tendine = tendineDopoLaPromo(CANALI.filter(c => !c.proxy), AREE.filter(a => !a.proxy), TRACCIATI);
    assert.deepStrictEqual(tendine.canali, ["Seleziona Canale", "CN", "CY", "ES"]);
    assert.deepStrictEqual(tendine.aree, ["Seleziona Area", "LA", "TO", "MI"]);
});

/* ---- la finestra di avvio: stato iniziale ---- */

test("all'apertura i membri nei tracciati sono spuntati, quelli assenti disattivi; il pilota e' il primo spuntato", () => {
    const stato = KitProxy.statoIniziale(MASCHERA_CANALE, PRESENTI);
    assert.deepStrictEqual(vista(stato, "canali"), [["c-cn", true, true], ["c-cy", true, true], ["c-xx", false, false]]);
    //L'asse area non e' maschera: il suo solo membro, l'area del design, sempre scelto.
    assert.deepStrictEqual(vista(stato, "aree"), [["a-la", true, true]]);
    assert.strictEqual(stato.pilotaCanale, "c-cn");
    assert.strictEqual(stato.pilotaArea, "a-la");
    assert.strictEqual(KitProxy.eAsseMaschera(MASCHERA_CANALE, "canali"), true);
    assert.strictEqual(KitProxy.eAsseMaschera(MASCHERA_CANALE, "aree"), false);
});

test("un membro senza nessuna combinazione disponibile con l'altro asse e' disattivo", () => {
    const stato = KitProxy.statoIniziale(MASCHERA_DOPPIA, PRESENTI);
    //ES e' nei tracciati, ma con TO e MI non ha combinazioni disponibili.
    assert.deepStrictEqual(vista(stato, "canali"), [["c-cn", true, true], ["c-cy", true, true], ["c-es", false, false]]);
    assert.deepStrictEqual(vista(stato, "aree"), [["a-to", true, true], ["a-mi", true, true]]);
    assert.strictEqual(stato.pilotaCanale, "c-cn");
    assert.strictEqual(stato.pilotaArea, "a-to");
});

test("un membro dell'altro asse assente dai tracciati non rende disponibile una combinazione", () => {
    //Senza MI nei tracciati CY resta con la sola CY·TO, che non e' disponibile: CY e' disattivo.
    const stato = KitProxy.statoIniziale(MASCHERA_DOPPIA, { canali: ["c-cn", "c-cy", "c-es"], aree: ["a-to"] });
    assert.deepStrictEqual(vista(stato, "canali"), [["c-cn", true, true], ["c-cy", false, false], ["c-es", false, false]]);
    assert.deepStrictEqual(vista(stato, "aree"), [["a-to", true, true], ["a-mi", false, false]]);
});

/* ---- la finestra di avvio: le mosse ---- */

test("togliendo il pilota, il pilota passa al primo spuntato rimasto", () => {
    let stato = KitProxy.statoIniziale(MASCHERA_DOPPIA, PRESENTI);
    stato = KitProxy.spunta(stato, "canali", "c-cn", false);
    assert.strictEqual(stato.pilotaCanale, "c-cy");
    stato = KitProxy.spunta(stato, "canali", "c-cy", false);
    assert.strictEqual(stato.pilotaCanale, null, "nessuno spuntato, nessun pilota");
    stato = KitProxy.spunta(stato, "canali", "c-cy", true);
    assert.strictEqual(stato.pilotaCanale, "c-cy", "il primo rispuntato torna pilota");
    stato = KitProxy.spunta(stato, "canali", "c-cn", true);
    assert.strictEqual(stato.pilotaCanale, "c-cy", "rispuntare un altro non sposta il pilota");
});

test("il pilota si sceglie solo fra gli spuntati; un membro disattivo non si spunta", () => {
    let stato = KitProxy.statoIniziale(MASCHERA_DOPPIA, PRESENTI);
    stato = KitProxy.scegliPilota(stato, "aree", "a-mi");
    assert.strictEqual(stato.pilotaArea, "a-mi");
    stato = KitProxy.spunta(stato, "aree", "a-to", false);
    stato = KitProxy.scegliPilota(stato, "aree", "a-to");
    assert.strictEqual(stato.pilotaArea, "a-mi", "TO non e' spuntata");
    const prima = KitProxy.statoIniziale(MASCHERA_DOPPIA, PRESENTI);
    const dopo = KitProxy.spunta(prima, "canali", "c-es", true);
    assert.deepStrictEqual(vista(dopo, "canali"), vista(prima, "canali"));
    //Le mosse non toccano lo stato di partenza.
    assert.deepStrictEqual(vista(prima, "aree"), [["a-to", true, true], ["a-mi", true, true]]);
});

/* ---- la finestra di avvio: la validazione ---- */

test("una combinazione del prodotto non disponibile blocca l'avvio e lo dice con le sigle", () => {
    const stato = KitProxy.statoIniziale(MASCHERA_DOPPIA, PRESENTI);
    const verifica = KitProxy.valida(stato, MASCHERA_DOPPIA, SIGLE);
    assert.strictEqual(verifica.valida, false);
    assert.deepStrictEqual(verifica.combinazioniMancanti, [{ guidCanale: "c-cy", guidArea: "a-to", etichetta: "CY·TO" }]);
    assert.strictEqual(verifica.messaggio, "manca la combinazione CY·TO: togli un membro o rivedi le liste caricate");
});

test("piu' combinazioni mancanti si dicono al plurale; tolto un membro la scelta si avvia", () => {
    const maschera = MASCHERA_DOPPIA;
    let stato = KitProxy.statoIniziale(maschera, PRESENTI);
    //Senza CN·MI anche quella manca.
    const senzaCnMi = Object.assign({}, maschera, { combinazioni: maschera.combinazioni.filter(c => !(c.guidCanale === "c-cn" && c.guidArea === "a-mi")) });
    assert.strictEqual(KitProxy.valida(stato, senzaCnMi, SIGLE).messaggio,
        "mancano le combinazioni CN·MI, CY·TO: togli un membro o rivedi le liste caricate");

    stato = KitProxy.spunta(stato, "aree", "a-to", false);
    const verifica = KitProxy.valida(stato, maschera, SIGLE);
    assert.deepStrictEqual([verifica.valida, verifica.messaggio, verifica.combinazioniMancanti], [true, "", []]);
});

test("serve almeno un membro per asse, con il suo pilota", () => {
    let stato = KitProxy.statoIniziale(MASCHERA_CANALE, PRESENTI);
    stato = KitProxy.spunta(stato, "canali", "c-cn", false);
    stato = KitProxy.spunta(stato, "canali", "c-cy", false);
    const verifica = KitProxy.valida(stato, MASCHERA_CANALE, SIGLE);
    assert.strictEqual(verifica.valida, false);
    assert.deepStrictEqual(verifica.errori, ["spunta almeno un canale"]);

    const senzaPilota = Object.assign(KitProxy.statoIniziale(MASCHERA_CANALE, PRESENTI), { pilotaCanale: "c-xx" });
    assert.deepStrictEqual(KitProxy.valida(senzaPilota, MASCHERA_CANALE, SIGLE).errori, ["scegli il canale pilota fra quelli spuntati"]);
});

test("il corpo di iniziaLavorazioneMaschera: membri spuntati in ordine di Fidelity e pilota per asse", () => {
    let stato = KitProxy.statoIniziale(MASCHERA_DOPPIA, PRESENTI);
    stato = KitProxy.spunta(stato, "aree", "a-to", false);
    stato = KitProxy.scegliPilota(stato, "canali", "c-cy");
    assert.deepStrictEqual(KitProxy.payloadAvvio("promo-1", "design-9", stato), {
        guidPromo: "promo-1", idDesign: "design-9", canali: ["c-cn", "c-cy"], aree: ["a-mi"], pilotaCanale: "c-cy", pilotaArea: "a-mi"
    });
    //L'asse che non e' maschera porta il suo solo membro.
    assert.deepStrictEqual(KitProxy.payloadAvvio("p", "d", KitProxy.statoIniziale(MASCHERA_CANALE, PRESENTI)).aree, ["a-la"]);
});

test("un avvio rifiutato si legge: errore, combinazioni mancanti, conflitti, scelta esistente", () => {
    assert.strictEqual(KitProxy.testoRifiutoAvvio({ esito: false, error: "combinazioni non disponibili",
        combinazioniMancanti: [{ guidCanale: "c-cy", guidArea: "a-to" }] }, SIGLE),
    "combinazioni non disponibili · manca la combinazione CY·TO: togli un membro o rivedi le liste caricate");
    assert.strictEqual(KitProxy.testoRifiutoAvvio({ esito: false, error: "conflitto",
        conflitti: [{ guidCanale: "c-cn", guidArea: "a-mi", titolo: "Promo CN/MI" }] }, SIGLE),
    "conflitto · combinazioni gia' avviate come kit singoli: CN·MI (Promo CN/MI)");
    assert.strictEqual(KitProxy.testoRifiutoAvvio({ esito: false, error: "",
        sceltaEsistente: { canali: ["c-cn"], aree: ["a-to", "a-mi"], pilotaCanale: "c-cn", pilotaArea: "a-mi" } }, SIGLE),
    "Fidelity non ha avviato il kit maschera · il kit maschera e' gia' avviato con canali CN, aree TO, MI e pilota CN·MI: rifai la stessa scelta per continuarlo");
    assert.strictEqual(KitProxy.testoRifiutoAvvio(null, SIGLE), "Fidelity non ha avviato il kit maschera");
});

test("l'HTML dei membri: solo gli assi maschera, caselle e radio disattivi, testi con escape", () => {
    const stato = KitProxy.statoIniziale(MASCHERA_CANALE, PRESENTI);
    const html = KitProxy.htmlMembri(stato, MASCHERA_CANALE, {
        canale: (g) => (g === "c-cn" ? "<b>CN</b>" : KitProxy.siglaDi(CANALI, g)), area: SIGLE.area
    });
    assert.ok(html.includes("<h3>Canali</h3>"));
    assert.ok(!html.includes("<h3>Aree</h3>"), "l'area del design non e' maschera");
    assert.ok(html.includes("&lt;b&gt;CN&lt;/b&gt;") && !html.includes("<b>CN</b>"));
    const righe = html.split('<div class="kitProxyMembro"').slice(1);
    assert.strictEqual(righe.length, 3);
    assert.match(righe[0], /type="checkbox" data-azione="spunta" data-asse="canali" data-guid="c-cn" checked>/);
    assert.match(righe[0], /type="radio" name="kitProxyPilota_canali" data-azione="pilota" data-asse="canali" data-guid="c-cn" checked>/);
    assert.match(righe[1], /data-guid="c-cy">/, "spuntato ma non pilota");
    assert.match(righe[2], /type="checkbox" data-azione="spunta" data-asse="canali" data-guid="c-xx" disabled>/);
    assert.match(righe[2], /data-azione="pilota" data-asse="canali" data-guid="c-xx" disabled>/);
});

/* ---- l'export ---- */

const META_MASCHERA = {
    titolo: "Promo CN/LA", guidCanale: "c-cn", guidArea: "a-la",
    maschera: Object.assign({}, MASCHERA_CANALE, { guidIdKitMaschera: "km-1", pilota: { guidIdRuntime: "rt-cn", guidCanale: "c-cn", guidArea: "a-la" } })
};
const META_NORMALE = { titolo: "Promo CN/LA", guidCanale: "c-cn", guidArea: "a-la" };

//TASK-fa294d39: la casella "Esporta solo pilota" al posto della voce di testo chiedi/pilota/tutti.
test("propagazione: Correggo dalla casella (accesa pilota, spenta tutti), gli altri export sempre tutti", () => {
    assert.strictEqual(KitProxy.propagazioneExport("Correggo", true), "pilota");
    assert.strictEqual(KitProxy.propagazioneExport(" CORREGGO ", true), "pilota");
    assert.strictEqual(KitProxy.propagazioneExport("Correggo", false), "tutti");
    assert.strictEqual(KitProxy.propagazioneExport("Correggo", null), "tutti");
    assert.strictEqual(KitProxy.propagazioneExport("Correggo", undefined), "tutti");
    assert.strictEqual(KitProxy.propagazioneExport("Correggo", "pilota"), "tutti", "solo true e' la casella accesa");
    assert.strictEqual(KitProxy.propagazioneExport("Correggo", "true"), "tutti", "solo true e' la casella accesa");
    assert.strictEqual(KitProxy.propagazioneExport("VOL", true), "tutti");
    assert.strictEqual(KitProxy.propagazioneExport("Web", false), "tutti");
    assert.strictEqual(KitProxy.propagazioneExport(null, true), "tutti");
});

test("niente piu' domanda: il valore chiedi e la funzione che decideva quando chiedere non ci sono", () => {
    assert.strictEqual(KitProxy.PROPAGAZIONE_CHIEDI, undefined);
    assert.strictEqual(KitProxy.chiedePropagazione, undefined);
    assert.strictEqual(KitProxy.VOCE_PROPAGAZIONE, undefined, "nessuna voce delle Impostazioni");
    assert.strictEqual(KitProxy.VOCE_SOLO_PILOTA, undefined, "nessuna voce delle Impostazioni");
});

test("la casella Esporta solo pilota compare solo per Correggo su una lavorazione maschera", () => {
    assert.strictEqual(KitProxy.mostraSoloPilota(META_MASCHERA, "Correggo"), true);
    assert.strictEqual(KitProxy.mostraSoloPilota(META_MASCHERA, " CORREGGO "), true);
    assert.strictEqual(KitProxy.mostraSoloPilota(META_MASCHERA, "Export Volantino"), false);
    assert.strictEqual(KitProxy.mostraSoloPilota(META_MASCHERA, null), false);
    assert.strictEqual(KitProxy.mostraSoloPilota(META_NORMALE, "Correggo"), false);
    assert.strictEqual(KitProxy.mostraSoloPilota(null, "Correggo"), false, "nessuna lavorazione");
});

test("i campi dell'export ci sono solo per le lavorazioni maschera", () => {
    assert.deepStrictEqual(KitProxy.campiExport(META_MASCHERA, "pilota"), { propagazione: "pilota", guidPilotaAtteso: "rt-cn" });
    assert.deepStrictEqual(KitProxy.campiExport(META_MASCHERA, "tutti"), { propagazione: "tutti", guidPilotaAtteso: "rt-cn" });
    assert.deepStrictEqual(KitProxy.campiExport(META_MASCHERA, "chiedi"), { guidPilotaAtteso: "rt-cn" }, "chiedi non si manda");
    assert.deepStrictEqual(KitProxy.campiExport(META_NORMALE, "tutti"), {});
    assert.deepStrictEqual(KitProxy.campiExport(null, "tutti"), {});
    assert.deepStrictEqual(KitProxy.campiExport({ maschera: null }, "tutti"), {});
    //Dal Meta della voce, che e' una stringa.
    assert.deepStrictEqual(KitProxy.campiExport(KitProxy.metaDi({ meta: JSON.stringify(META_MASCHERA) }), "tutti"),
        { propagazione: "tutti", guidPilotaAtteso: "rt-cn" });
    assert.strictEqual(KitProxy.metaDi({ meta: "non json" }), null);
    assert.strictEqual(KitProxy.metaDi(null), null);
});

test("la query dello svuotamento: vuota per le lavorazioni normali", () => {
    assert.strictEqual(KitProxy.queryStringSvuotamento({}), "");
    assert.strictEqual(KitProxy.queryStringSvuotamento(null), "");
    assert.strictEqual(KitProxy.queryStringSvuotamento({ propagazione: "pilota", guidPilotaAtteso: "rt-cn" }),
        "?propagazione=pilota&guidPilotaAtteso=rt-cn");
    assert.strictEqual(KitProxy.queryStringSvuotamento({ guidPilotaAtteso: "a b&c" }), "?guidPilotaAtteso=a%20b%26c");
});

/* ---- ficoProcess.js: avvio, avvio massivo ed export, sul sorgente ---- */

function corpoMetodo(intestazione) {
    const inizio = FICO.indexOf("    " + intestazione);
    assert.notStrictEqual(inizio, -1, intestazione + " non trovato");
    return FICO.substring(inizio, FICO.indexOf("\n    },\n", inizio) + "\n    }".length);
}

test("separaMaschere divide i risultati della ricerca", () => {
    const normale = { id: 0, guidId: "d-1", meta: JSON.stringify(META_NORMALE) };
    const maschera = { id: 0, guidId: "d-2", meta: JSON.stringify(Object.assign({}, META_MASCHERA, { titolo: "SS/LA" })) };
    const avviata = { id: 7, guidId: "km-1", meta: JSON.stringify(META_MASCHERA) };
    assert.deepStrictEqual(KitProxy.separaMaschere([normale, maschera, avviata]), { normali: [normale], maschere: [maschera, avviata] });
    assert.deepStrictEqual(KitProxy.separaMaschere(null), { normali: [], maschere: [] });
});

/// lavoraKitMassivo preso dal sorgente: si ferma a selectFile, che restituisce null.
async function avvioMassivo(records) {
    const metodo = corpoMetodo("lavoraKitMassivo:async function()");
    const corpo = metodo.substring(metodo.indexOf("{"));
    const messaggi = [];
    const scelte = [];
    const oggetto = { cacheKitSearchResult: records };
    const fn = new Function("KitProxy", "messaggioUtente", "selectFile", "console", "return async function()" + corpo + ";")(
        KitProxy, (testo, stile) => messaggi.push([testo, stile]), async () => { scelte.push("file"); return null; }, { log: () => {} });
    const esito = await fn.call(oggetto);
    return { esito, messaggi, scelte, cache: oggetto.cacheKitSearchResult };
}

test("l'avvio massivo salta i kit maschera e lo dice; gli altri partono come prima", async () => {
    const normale = { id: 0, guidId: "d-1", meta: JSON.stringify(META_NORMALE) };
    const maschera = { id: 0, guidId: "d-2", meta: JSON.stringify(Object.assign({}, META_MASCHERA, { titolo: "Promo SS/LA" })) };

    const misto = await avvioMassivo([normale, maschera]);
    assert.deepStrictEqual(misto.cache, [normale]);
    assert.strictEqual(misto.messaggi.length, 1);
    assert.match(misto.messaggi[0][0], /^Code FIP-27 Avvio massivo: 1 kit maschera saltato \(Promo SS\/LA\)/);
    assert.strictEqual(misto.messaggi[0][1], "warning");
    assert.deepStrictEqual(misto.scelte, ["file"], "i kit normali proseguono");

    const soloMaschere = await avvioMassivo([maschera]);
    assert.strictEqual(soloMaschere.esito, false);
    assert.deepStrictEqual(soloMaschere.scelte, [], "senza kit normali non chiede nemmeno il file");

    const soloNormali = await avvioMassivo([normale]);
    assert.deepStrictEqual([soloNormali.messaggi, soloNormali.scelte, soloNormali.cache], [[], ["file"], [normale]]);
});

test("INIZIA su un kit maschera apre la finestra di avvio invece di iniziaLavorazione", () => {
    const lavoraKit = corpoMetodo("lavoraKit:async function(idKit, idLavorazioneLocale)");
    const maschera = lavoraKit.indexOf("if (KitProxy.eMaschera(metaMaschera)) {");
    const get = lavoraKit.indexOf('xhr.send("FicoProcess/iniziaLavorazione/"+guidPromo+"/"+idKit, null, "GET");');
    assert.ok(maschera > 0 && get > maschera, "il controllo va prima del GET");
    assert.match(lavoraKit, /if \(KitProxy\.eMaschera\(metaMaschera\)\) \{\s*this\.apriSceltaMaschera\(elementoMaschera, metaMaschera\);\s*return;\s*\}/);
    //Il controllo e' nel ramo INIZIA: CONTINUA non cambia.
    assert.ok(maschera > lavoraKit.indexOf("else\n        {"));
});

test("Avvia manda il POST iniziaLavorazioneMaschera in JSON e, riuscito, continua la lavorazione del pilota", () => {
    const avvia = corpoMetodo("avviaKitMaschera:function()");
    assert.match(avvia, /xhr\.send\("FicoProcess\/iniziaLavorazioneMaschera", JSON\.stringify\(payload\), "POST", "application\/json"\);/);
    assert.match(avvia, /let payload = KitProxy\.payloadAvvio\(scelta\.guidPromo, scelta\.elemento\.guidId, scelta\.stato\);/);
    assert.match(avvia, /if \(!KitProxy\.valida\(scelta\.stato, scelta\.maschera, sigle\)\.valida\) \{/);
    assert.match(avvia, /await me\.lavoraKit\(lavorazione\.guidId, lavorazione\.id\);/);
    assert.match(avvia, /let testo = KitProxy\.testoRifiutoAvvio\(objResult, sigle\);/);
    assert.match(avvia, /messaggioUtente\("Code FIP-25 Kit maschera non avviato: " \+ testo, "error", false, 10\);/);
});

test("la finestra di avvio: stato fuori dal DOM, niente alert/confirm, niente letture di stile", () => {
    const metodi = ["apriSceltaMaschera:function(elemento, meta)", "mossaSceltaMaschera:function(azione, asse, guid, acceso)",
        "disegnaSceltaMaschera:function(messaggioServer = null)", "avviaKitMaschera:function()", "chiudiSceltaMaschera:function()"]
        .map(corpoMetodo).join("\n");
    assert.doesNotMatch(metodi, /\balert\(|\bconfirm\(|\bprompt\(/);
    assert.doesNotMatch(metodi, /\.data\(/);
    assert.doesNotMatch(metodi, /\.css\("[a-z-]+"\)/, "lo stile si scrive soltanto");
    assert.doesNotMatch(metodi, /\.(hide|show|toggle)\(/);
    assert.doesNotMatch(metodi, /mouseleave/);
});

test("chiudiSceltaMaschera e' sicura a finestra chiusa, e la chiamano ricerca e riapertura della finestra kit", () => {
    const chiudi = corpoMetodo("chiudiSceltaMaschera:function()");
    assert.match(chiudi, /if \(this\.sceltaMascheraCorrente == null\) \{\s*return;\s*\}/);
    assert.match(corpoMetodo("cercaKit:function(cbk)"), /this\.chiudiSceltaMaschera\(\);/);
    const aperture = INDEX_NEW.match(/ficoProcess\.chiudiSceltaMaschera\(\);\s*\$\("#dialogSelectKit"\)\.css\("display", ?"block"\);/g) || [];
    assert.strictEqual(aperture.length, 2);
});

test("la finestra di avvio sta in index.html, nascosta, con Avvia e Annulla", () => {
    assert.match(HTML, /<div style="width:100%; display: none;" id="sceltaMascheraKit">/);
    for (const id of ["sceltaMascheraTitolo", "sceltaMascheraMembri", "sceltaMascheraMessaggio"]) {
        assert.ok(HTML.includes('id="' + id + '"'), id);
    }
    assert.match(HTML, /<button id="sceltaMascheraAvvia"[^>]*onclick="ficoProcess\.avviaKitMaschera\(\)">Avvia<\/button>/);
    assert.match(HTML, /<button id="sceltaMascheraAnnulla"[^>]*onclick="ficoProcess\.chiudiSceltaMaschera\(\)">Annulla<\/button>/);
    const dialogo = HTML.substring(HTML.indexOf('<div id="dialogSelectKit"'), HTML.indexOf('<div id="dialogSleepLock"'));
    assert.ok(dialogo.includes('id="sceltaMascheraKit"'), "dentro la finestra di ricerca kit");
});

test("export normale: svuotamento e invio portano i campi della maschera solo tramite KitProxy", () => {
    const esporta = FICO.substring(FICO.indexOf("    esportaMateriale:async function(guidExport, callBack, paginaRestart = null)"),
        FICO.indexOf("    copiaPerIlBox: function (record)"));
    assert.match(esporta, /const campiKitProxy = KitProxy\.campiExport\(me\.metaLavorazioneCorrente != null \? me\.metaLavorazioneCorrente\.meta : null,\s*KitProxy\.propagazioneExport\(exportTemplate\.titolo, false\)\);/);
    assert.ok(esporta.includes('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/" + idKitLavorazione+"/"+ guidExport + KitProxy.queryStringSvuotamento(campiKitProxy), null, "GET");'));

    const invio = corpoMetodo("processFPExport:async function(inx, job, guidExport, callBack)");
    assert.match(invio, /fd\.append\("meta", metaStr\);[\s\S]*const campiKitProxy = KitProxy\.campiExport\(KitProxy\.metaDi\(/);
    assert.match(invio, /Object\.keys\(campiKitProxy\)\.forEach\(k => fd\.append\(k, campiKitProxy\[k\]\)\);[\s\S]*xhr\.sendFiles\("FicoProcess\/esportaMateriale", fd, "POST"\);/);
});

//TASK-fa294d39: la propagazione viene dalla casella della scheda Esporta, senza domande e senza blocchi (niente FIP-28).
test("export Correggo: la propagazione si legge dalla casella prima di svuotare, e l'export non si ferma", () => {
    const inizio = FICO.indexOf("processCorreggoExport: async function");
    const correggo = FICO.substring(inizio, FICO.indexOf('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/', inizio) + 300);
    const decisione = correggo.indexOf("const propagazioneKitProxy = KitProxy.propagazioneExport(tipoExportObj.titolo,");
    const svuota = correggo.indexOf('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/');
    assert.ok(decisione > 0 && decisione < svuota);
    assert.match(correggo, /KitProxy\.propagazioneExport\(tipoExportObj\.titolo,\s*KitProxy\.mostraSoloPilota\(metaKitProxy, tipoExportObj\.titolo\) && ficoProcess\.soloPilotaKitProxy === true\);/);
    assert.ok(!/valoreImpostazione\([^)]*(SOLO_PILOTA|PROPAGAZIONE)/.test(FICO), "nessuna voce delle Impostazioni");
    assert.ok(!FICO.includes("FIP-28"), "nessun blocco per la scelta mancante");
    assert.ok(!FICO.includes("propagazioneSceltaKitProxy"), "nessuna scelta della scheda Esporta");
    assert.ok(correggo.includes('xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/" + idKitLavorazione+"/"+ tipoExportObj.guidID + KitProxy.queryStringSvuotamento(campiKitProxy), null, "GET");'));
    const pdf = correggo.indexOf('fd.append("meta", meta);');
    const campi = correggo.indexOf("Object.keys(campiInvioKitProxy).forEach(k => fd.append(k, campiInvioKitProxy[k]));");
    assert.ok(pdf > 0 && campi > pdf && campi < correggo.indexOf('xhr.sendFiles("FicoProcess/esportaMateriale", fd, "POST");'));
});

test("la scheda Esporta non chiede piu' Solo pilota / Propaga su tutti", () => {
    assert.ok(!HTML.includes('id="rigaPropagazioneKitProxy"'));
    assert.ok(!HTML.includes("scegliPropagazioneKitProxy"));
    assert.ok(!/(mostra|aggiorna|scegli|disegna)PropagazioneKitProxy/.test(FICO));
});

/* ---- TASK-fa294d39: la casella "Esporta solo pilota" della scheda Esporta ---- */

test("la casella sta in index.html sotto la tendina dei tipi di export, nascosta, prima dei campi di Correggo", () => {
    const tendina = HTML.indexOf('<sp-picker id="cmbTipiDiExport"');
    const riga = HTML.indexOf('<div class="row" id="rigaSoloPilotaKitProxy" style="display: none;');
    const opzioni = HTML.indexOf('<div class="row" id="opzioniExportCorreggo"');
    assert.ok(tendina > 0 && riga > tendina && riga < opzioni);
    assert.match(HTML, /<input type="checkbox" id="soloPilotaKitProxy" checked[^>]*onchange="ficoProcess\.cambiaSoloPilotaKitProxy\(\)">/);
    assert.match(FICO, /\n {4}soloPilotaKitProxy:true,\n/, "parte accesa anche nello stato");
    assert.match(HTML, /<label for="soloPilotaKitProxy"[^>]*>Esporta solo pilota<\/label>/);
});

test("la scelta del tipo di export e la lettura della lavorazione aggiornano la casella", () => {
    const scelta = corpoMetodo("selezionatoTipoDiExport: function ()");
    assert.ok(scelta.includes("this.mostraSoloPilotaKitProxy(res.valido && objTipoExport != null ? objTipoExport.titolo : null);"));
    const lettura = corpoMetodo("checklavorazioneSelezionata:async function()");
    const meta = lettura.indexOf("this.metaLavorazioneCorrente = {meta:metaObj");
    const aggiorna = lettura.indexOf("this.aggiornaSoloPilotaKitProxy();");
    assert.ok(meta > 0 && aggiorna > meta);
});

/// I metodi della casella presi dal sorgente, con un jQuery e un document finti e la lavorazione aperta in ctx.
function schedaEsporta(meta) {
    const pagina = { display: null, tipo: "0" };
    const casella = { checked: true };
    const ctx = { idKitLavorazione: 10 };
    const $ = (selettore) => ({
        css: (nome, valore) => { if (selettore === "#rigaSoloPilotaKitProxy" && nome === "display") { pagina.display = valore; } },
        val: () => pagina.tipo
    });
    const documento = { getElementById: (id) => id === "soloPilotaKitProxy" ? casella : null };
    const metodo = (intestazione) => {
        const testo = corpoMetodo(intestazione).replace(/\bidKitLavorazione\b/g, "ctx.idKitLavorazione");
        const parametri = testo.substring(testo.indexOf("(") + 1, testo.indexOf(")"));
        return new Function("$", "KitProxy", "document", "ctx", "return function(" + parametri + ")" + testo.substring(testo.indexOf("{")) + ";")($, KitProxy, documento, ctx);
    };
    const oggetto = {
        soloPilotaKitProxy: true,
        lavorazioneSoloPilotaKitProxy: null,
        metaLavorazioneCorrente: { meta: meta },
        sourceTipiExport: { content: [{ guidID: "t-cor", titolo: "Correggo" }, { guidID: "t-vol", titolo: "Export Volantino" }] },
        tipoDiExportValido: metodo("tipoDiExportValido: function (guidID)"),
        mostraSoloPilotaKitProxy: metodo("mostraSoloPilotaKitProxy: function (titoloExport, azzera = true)"),
        aggiornaSoloPilotaKitProxy: metodo("aggiornaSoloPilotaKitProxy: function ()"),
        cambiaSoloPilotaKitProxy: metodo("cambiaSoloPilotaKitProxy: function ()")
    };
    const operatore = (acceso) => { casella.checked = acceso; oggetto.cambiaSoloPilotaKitProxy(); };
    return { oggetto, pagina, casella, ctx, operatore };
}

test("casella: compare accesa con Correggo su una maschera, e l'operatore la spegne", () => {
    const meta = Object.assign({}, META_MASCHERA, { tipiDiExportInKit: [{ tipoDiExportGuidID: "t-cor" }, { tipoDiExportGuidID: "t-vol" }] });
    const { oggetto, pagina, casella, operatore } = schedaEsporta(meta);
    pagina.tipo = "t-cor";
    oggetto.mostraSoloPilotaKitProxy("Correggo");
    assert.strictEqual(pagina.display, "flex");
    assert.strictEqual(casella.checked, true);
    assert.strictEqual(oggetto.soloPilotaKitProxy, true);
    operatore(false);
    assert.strictEqual(oggetto.soloPilotaKitProxy, false);
    operatore(true);
    assert.strictEqual(oggetto.soloPilotaKitProxy, true);
});

test("casella: una rilettura della stessa lavorazione la lascia com'e'; un'altra lavorazione la riaccende", () => {
    const meta = Object.assign({}, META_MASCHERA, { tipiDiExportInKit: [{ tipoDiExportGuidID: "t-cor" }] });
    const { oggetto, pagina, casella, ctx, operatore } = schedaEsporta(meta);
    pagina.tipo = "t-cor";
    oggetto.aggiornaSoloPilotaKitProxy();
    assert.strictEqual(pagina.display, "flex");
    assert.strictEqual(casella.checked, true);
    operatore(false);
    oggetto.aggiornaSoloPilotaKitProxy();
    oggetto.aggiornaSoloPilotaKitProxy();
    assert.strictEqual(oggetto.soloPilotaKitProxy, false, "il Plugin rilegge spesso la stessa lavorazione");
    assert.strictEqual(casella.checked, false);
    ctx.idKitLavorazione = 11;
    oggetto.aggiornaSoloPilotaKitProxy();
    assert.strictEqual(oggetto.soloPilotaKitProxy, true);
    assert.strictEqual(casella.checked, true);
});

test("casella: riparte accesa a ogni scelta del tipo di export, e con un altro tipo sparisce", () => {
    const meta = Object.assign({}, META_MASCHERA, { tipiDiExportInKit: [{ tipoDiExportGuidID: "t-cor" }, { tipoDiExportGuidID: "t-vol" }] });
    const { oggetto, pagina, casella, operatore } = schedaEsporta(meta);
    oggetto.mostraSoloPilotaKitProxy("Correggo");
    operatore(false);
    oggetto.mostraSoloPilotaKitProxy("Export Volantino");
    assert.strictEqual(pagina.display, "none");
    oggetto.mostraSoloPilotaKitProxy("Correggo");
    assert.strictEqual(pagina.display, "flex");
    assert.strictEqual(casella.checked, true);
    assert.strictEqual(oggetto.soloPilotaKitProxy, true);
});

test("casella: su un kit normale non compare, neanche con Correggo", () => {
    const meta = Object.assign({}, META_NORMALE, { tipiDiExportInKit: [{ tipoDiExportGuidID: "t-cor" }] });
    const { oggetto, pagina } = schedaEsporta(meta);
    pagina.tipo = "t-cor";
    oggetto.aggiornaSoloPilotaKitProxy();
    assert.strictEqual(pagina.display, "none");
    oggetto.mostraSoloPilotaKitProxy("Correggo");
    assert.strictEqual(pagina.display, "none");
});

test("casella: nascosta non conta, l'export Correggo la legge solo dove compare", () => {
    //Lo stesso calcolo di processCorreggoExport: kit normale con la casella accesa, la propagazione resta "tutti".
    const decidi = (meta, titolo, casella) => KitProxy.propagazioneExport(titolo, KitProxy.mostraSoloPilota(meta, titolo) && casella === true);
    assert.strictEqual(decidi(META_MASCHERA, "Correggo", true), "pilota");
    assert.strictEqual(decidi(META_MASCHERA, "Correggo", false), "tutti");
    assert.strictEqual(decidi(META_NORMALE, "Correggo", true), "tutti");
    assert.strictEqual(decidi(META_MASCHERA, "Export Volantino", true), "tutti");
});

test("casella: Correggo non abilitato sul kit non la mostra", () => {
    const meta = Object.assign({}, META_MASCHERA, { tipiDiExportInKit: [{ tipoDiExportGuidID: "t-vol" }] });
    const { oggetto, pagina } = schedaEsporta(meta);
    pagina.tipo = "t-cor";
    oggetto.aggiornaSoloPilotaKitProxy();
    assert.strictEqual(pagina.display, "none");
});

/* ---- TASK-fa294d39: caselle e radio della finestra di avvio, dall'evento change ---- */
/* In UXP il clic su un radio manda solo input e change, mai click (provato in console): la finestra ascoltava
 * click, il pallino si spostava a video ma il pilota restava il primo spuntato e Avvia mandava quello. */

test("mossa: un radio acceso sceglie il pilota, lo stesso evento ripetuto non cambia niente", () => {
    const prima = KitProxy.statoIniziale(MASCHERA_DOPPIA, PRESENTI);
    assert.strictEqual(prima.pilotaCanale, "c-cn");
    const dopo = KitProxy.mossa(prima, "pilota", "canali", "c-cy", true);
    assert.strictEqual(dopo.pilotaCanale, "c-cy");
    assert.deepStrictEqual(KitProxy.mossa(dopo, "pilota", "canali", "c-cy", true), dopo);
    assert.strictEqual(prima.pilotaCanale, "c-cn", "la mossa non tocca lo stato di partenza");
});

test("mossa: un radio spento, o su un membro non spuntato, non cambia il pilota", () => {
    let stato = KitProxy.statoIniziale(MASCHERA_DOPPIA, PRESENTI);
    assert.strictEqual(KitProxy.mossa(stato, "pilota", "canali", "c-cy", false).pilotaCanale, "c-cn");
    stato = KitProxy.mossa(stato, "spunta", "canali", "c-cy", false);
    assert.strictEqual(KitProxy.mossa(stato, "pilota", "canali", "c-cy", true).pilotaCanale, "c-cn", "CY non e' spuntato");
    assert.strictEqual(KitProxy.mossa(stato, "pilota", "canali", "c-es", true).pilotaCanale, "c-cn", "ES e' disattivo");
    assert.deepStrictEqual(KitProxy.mossa(stato, "sconosciuta", "canali", "c-cy", true), stato);
});

test("mossa: la casella segue lo stato a video, senza invertire; spento il pilota, passa al primo spuntato", () => {
    let stato = KitProxy.statoIniziale(MASCHERA_DOPPIA, PRESENTI);
    stato = KitProxy.mossa(stato, "spunta", "canali", "c-cy", true);
    assert.deepStrictEqual(vista(stato, "canali"), [["c-cn", true, true], ["c-cy", true, true], ["c-es", false, false]],
        "una casella gia' spuntata accesa di nuovo resta spuntata");
    stato = KitProxy.mossa(stato, "spunta", "canali", "c-cn", false);
    stato = KitProxy.mossa(stato, "spunta", "canali", "c-cn", false);
    assert.deepStrictEqual(KitProxy.spuntati(stato, "canali"), ["c-cy"], "spenta due volte resta spenta");
    assert.strictEqual(stato.pilotaCanale, "c-cy", "il pilota tolto passa al primo spuntato rimasto");
    stato = KitProxy.mossa(stato, "spunta", "canali", "c-es", true);
    assert.deepStrictEqual(KitProxy.spuntati(stato, "canali"), ["c-cy"], "un membro disattivo non si spunta");
});

/// La finestra di avvio presa dal sorgente (apriSceltaMaschera, mossaSceltaMaschera, disegnaSceltaMaschera,
/// sigleKitProxy), con un jQuery finto che registra i gestori delegati e un controllo finto per $(this).
function finestraDiAvvio() {
    const gestori = {};
    const pagina = { membri: "", messaggio: "", avviaAttivo: null };
    const $ = (selettore) => {
        if (selettore != null && typeof selettore === "object") {
            return { attr: (nome) => selettore.attributi[nome] };
        }
        const w = {
            val: () => "promo-1",
            text: (testo) => { if (selettore === "#sceltaMascheraMessaggio") { pagina.messaggio = testo; } return w; },
            off: (eventi) => { String(eventi).split(" ").forEach(e => delete gestori[e]); return w; },
            on: (evento, figli, fn) => { gestori[evento] = { figli: figli, fn: fn }; return w; },
            html: (html) => { if (selettore === "#sceltaMascheraMembri") { pagina.membri = html; } return w; },
            css: () => w,
            empty: () => w,
            removeAttr: () => { pagina.avviaAttivo = true; return w; },
            attr: () => { pagina.avviaAttivo = false; return w; }
        };
        return w;
    };
    const metodo = (intestazione) => {
        const testo = corpoMetodo(intestazione);
        const parametri = testo.substring(testo.indexOf("(") + 1, testo.indexOf(")"));
        return new Function("$", "KitProxy", "return function(" + parametri + ")" + testo.substring(testo.indexOf("{")) + ";")($, KitProxy);
    };
    const oggetto = {
        listaPromoAperte: [{ guidID: "promo-1", promoTracciatis: TRACCIATI }],
        sourceCanali: CANALI,
        sourceAree: AREE,
        apriSceltaMaschera: metodo("apriSceltaMaschera:function(elemento, meta)"),
        mossaSceltaMaschera: metodo("mossaSceltaMaschera:function(azione, asse, guid, acceso)"),
        disegnaSceltaMaschera: metodo("disegnaSceltaMaschera:function(messaggioServer = null)"),
        sigleKitProxy: metodo("sigleKitProxy:function()")
    };
    /// Come fa UXP al clic su una casella o un radio: solo change sul contenitore, con il controllo come this.
    const cambia = (azione, asse, guid, acceso) => gestori.change.fn.call({
        attributi: { "data-azione": azione, "data-asse": asse, "data-guid": guid }, checked: acceso
    });
    return { oggetto, gestori, pagina, cambia };
}

test("finestra di avvio: con il solo change, come in UXP, Avvia manda il pilota e i membri scelti a video", () => {
    const { oggetto, gestori, pagina, cambia } = finestraDiAvvio();
    oggetto.apriSceltaMaschera({ guidId: "d-1" }, { titolo: "Promo SS/LA", maschera: MASCHERA_CANALE });
    assert.ok(gestori.change != null && gestori.change.figli === "input", "la finestra ascolta change sugli input");
    assert.strictEqual(gestori.click, undefined, "click in UXP non arriva dai radio: non si ascolta");
    assert.strictEqual(oggetto.sceltaMascheraCorrente.stato.pilotaCanale, "c-cn", "all'apertura il pilota e' il primo spuntato");

    cambia("pilota", "canali", "c-cy", true);
    let corpo = KitProxy.payloadAvvio("promo-1", "d-1", oggetto.sceltaMascheraCorrente.stato);
    assert.deepStrictEqual([corpo.canali, corpo.pilotaCanale, corpo.pilotaArea], [["c-cn", "c-cy"], "c-cy", "a-la"]);
    assert.match(pagina.membri, /data-azione="pilota" data-asse="canali" data-guid="c-cy" checked>/, "ridisegnata col pilota nuovo");
    assert.strictEqual(pagina.avviaAttivo, true);

    cambia("spunta", "canali", "c-cy", false);
    corpo = KitProxy.payloadAvvio("promo-1", "d-1", oggetto.sceltaMascheraCorrente.stato);
    assert.deepStrictEqual([corpo.canali, corpo.pilotaCanale], [["c-cn"], "c-cn"], "tolta la spunta al pilota, passa a CN");
});

test("finestra di avvio: chiudendola si staccano anche i gestori di change", () => {
    assert.match(corpoMetodo("chiudiSceltaMaschera:function()"), /\$\("#sceltaMascheraMembri"\)\.off\("click change"\)\.empty\(\);/);
    assert.doesNotMatch(corpoMetodo("apriSceltaMaschera:function(elemento, meta)"), /\.on\("click"/);
});
