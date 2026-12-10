/*
 * I20-1109: il Fix referenza chiede prima di toccare il documento, e con Annulla non tocca niente.
 *
 * Prima fixRefImpaginata riportava il box alle dimensioni originali per leggere dove stavano gli
 * elementi interni, e lo rimetteva com'era, prima della domanda: l'operatore vedeva il box cambiare
 * e la domanda arrivare in ritardo. Dopo la domanda gli elementi interni si spostavano anche con
 * Annulla. La mappa delle posizioni si leggeva dalla selezione invece che dal box: selezionando un
 * elemento interno gli altri risultavano aggiunti illegalmente (IDX-45/46). Senza selezione si
 * finiva nell'errore generico IDX-50.
 *
 * I20-1289: con la base in noRender (nascosta) il box rifatto usciva piu' grande o piu' piccolo,
 * perche' il ridimensionamento misura i soli elementi visibili. Ora, dopo la domanda, la base torna
 * visibile, il box si rifa' con le misure che ha con la base e alla fine la base torna nascosta,
 * anche se il fix si ferma.
 *
 * indexNew.js fa require('indesign') e non si carica sotto Node: la funzione si prende dal sorgente
 * e si esegue con un InDesign finto che registra, in ordine, domanda, caricamento e modifiche.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const indexNew = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");

function corpoDi(firma) {
    const inizio = indexNew.indexOf(firma);
    assert.ok(inizio >= 0, "manca " + firma);
    return indexNew.substring(inizio, indexNew.indexOf("\n}\n", inizio) + 2);
}

class Spread { }

//Un elemento di pagina: ogni cambio di dimensione o posizione finisce nel registro.
function elemento(registro, nome, bounds, proprieta = {}) {
    let attuali = bounds;
    return Object.assign({
        nome: nome,
        label: "",
        id: nome,
        get geometricBounds() { return attuali; },
        set geometricBounds(nuovi) { registro.push("modifica " + nome); attuali = nuovi; }
    }, proprieta);
}

//Un box di due elementi, allargato dall'operatore: originale 100x100, ora 100x150.
//I20-1289: con baseInNoRender il box ha anche la base nascosta, e le sue misure, come in InDesign,
//contano solo gli elementi visibili: senza la base 80x80, con la base 100x150.
function scena(selezione, risposta, opzioni = {}) {
    const registro = [];
    const messaggi = [];
    const aggiunte = [];
    const testo = elemento(registro, "testo", [10, 10, 40, 90], { label: "Descrizione" });
    const prezzo = elemento(registro, "prezzo", [50, 10, 90, 90], { id: 77 });
    let box;
    let base = null;
    if (opzioni.baseInNoRender || opzioni.baseVisibile) {
        base = elemento(registro, "base", [0, 0, 100, 150], { label: "base", visible: opzioni.baseVisibile === true, isValid: true });
        box = {
            nome: "box", label: "", id: "box", parent: new Spread(), allPageItems: [base, testo, prezzo],
            get geometricBounds() {
                const visibili = this.allPageItems.filter(e => e.visible !== false).map(e => e.geometricBounds);
                return [0, 1, 2, 3].map(i => i < 2 ? Math.min(...visibili.map(b => b[i])) : Math.max(...visibili.map(b => b[i])));
            },
            set geometricBounds(nuovi) { registro.push("modifica box"); }
        };
        base.parent = box;
    }
    else {
        box = elemento(registro, "box", [0, 0, 100, 150], { parent: new Spread(), allPageItems: [testo, prezzo] });
    }
    testo.parent = box;
    prezzo.parent = box;

    const ambiente = {
        //Il fix rimette le segnalazioni delle foto extra parziali del gruppo (FEX-01).
        FotoExtraGruppo: require('../../plugin/reperimentoFoto/fotoExtraGruppo'),
        app: { selection: selezione === "box" ? [box] : selezione === "interno" ? [testo] : [] },
        Utility: {
            getBoxFromElementOfBox: (el) => { let b = el; while (b.parent.constructor.name != "Spread") b = b.parent; return b; },
            getDnaOfBox: () => ({ codice_gruppo: "6322946", idRec: "10" }),
            parseLabel: (l) => l
        },
        //La ricerca della primaria del box e' quella vera di schedaRef.
        schedaRef: Object.assign(Object.create(require('../../plugin/schedaRef.js')), {
            schedeRefDati: [{ recordInTracciato: { "Scatto.CodiceGruppo": "6322946", StatoSelezione: 1, idRec: 10 } }],
            refSelected: { boxOriginalBounds: opzioni.baseInNoRender ? [10, 10, 90, 90] : [0, 0, 100, 100] }
        }),
        getIdRecFromItemRef: (r) => r.idRec,
        Modali: { confirm: async () => { registro.push("domanda"); return risposta; } },
        indesignEvents: { setBusy: () => { } },
        showLoading: () => registro.push("caricamento"),
        hideLoading: () => registro.push("fine caricamento"),
        CssFramework: { richiediDiScaricareFramework: () => { } },
        getSchedaRefAsync: async () => { throw new Error("non serve: la scheda e' gia' aperta"); },
        //TASK-7e7c539f: il bollino di prima, letto prima di toglierlo; le segnalazioni che il fix aggiunge.
        Segnalazioni: { togliDalBox: (b) => { registro.push("bollino tolto"); return b; }, leggiDalBox: () => (opzioni.bollinoPrima || []).slice() },
        //TASK-77c2d9c3: con le segnalazioni disattivate il bollino non si tocca.
        SchermataSegnalazioni: { disattivate: () => opzioni.segnalazioniDisattivate === true },
        etichettaSegnalazioni: require('../../plugin/segnalazioni/etichetta'),
        pluginMiddleware: { getSegnalazioniPersonalizzate: () => opzioni.personalizzate || [] },
        segnalazioniPersonalizzateDelRecord: (ref) => { if (opzioni.notaCategory && ref != null) aggiunte.push("Code NCT-01 Ci sono note category: " + opzioni.notaCategory); },
        addSegnalazione: (msg) => aggiunte.push(msg),
        callAllOperationFixBox: async (b, bounds) => {
            registro.push("rifacimento " + b.nome + " " + bounds.join(",") + (base != null ? " base " + (base.visible ? "visibile" : "nascosta") : ""));
            if (opzioni.rifacimentoFallisce) {
                throw new Error("rifacimento non riuscito");
            }
            return b;
        },
        finalizzaSegnalazioni: (r, c, b) => b,
        stampaSegnalazioni: () => { },
        messaggioUtente: (testoMessaggio) => messaggi.push(testoMessaggio),
        segnalazioniBoxImpaginato: [],
        securityCounter: 0,
        console: { error: () => { }, log: () => { } }
    };
    const nomi = Object.keys(ambiente);
    const fix = new Function(...nomi,
        corpoDi("function mostraBasiInNoRender(") + "\n" + corpoDi("function rimettiBasiInNoRender(") + "\n" +
        corpoDi("function segnalazioniDaTenereNelBollino(") + "\n" + corpoDi("async function rifaiBoxConIlSuoBollino(") + "\n" +
        corpoDi("async function fixRefImpaginata(") + "\nreturn fixRefImpaginata;")(...nomi.map(n => ambiente[n]));
    return { fix, registro, messaggi, box, base, aggiunte };
}

test("con Annulla il documento resta com'e': niente ridimensionamenti, niente spostamenti, niente rifacimento", async () => {
    const { fix, registro, messaggi, box } = scena("box", false);

    await fix();

    assert.deepStrictEqual(registro, ["domanda"]);
    assert.deepStrictEqual(box.geometricBounds, [0, 0, 100, 150]);
    assert.deepStrictEqual(messaggi, []);
});

test("la domanda arriva prima di qualunque modifica, poi il caricamento, poi il lavoro", async () => {
    const { fix, registro, messaggi, box } = scena("box", true);

    await fix();

    assert.strictEqual(registro[0], "domanda");
    assert.strictEqual(registro[1], "caricamento");
    //Il ridimensionamento di prova e il ripristino del box, gli elementi alle posizioni lette, il rifacimento.
    assert.deepStrictEqual(registro.slice(2), [
        "modifica box", "modifica box", "modifica testo", "modifica prezzo",
        "bollino tolto", "rifacimento box 0,0,100,150", "fine caricamento"
    ]);
    assert.deepStrictEqual(box.geometricBounds, [0, 0, 100, 150]);
    assert.deepStrictEqual(messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"]);
});

test("selezionando un elemento interno si lavora sul box intero, senza falsi elementi aggiunti", async () => {
    const { fix, registro, messaggi } = scena("interno", true);

    await fix();

    assert.ok(!messaggi.some(m => /IDX-4[56]/.test(m)), "nessun IDX-45/46: " + messaggi.join(" | "));
    assert.ok(registro.includes("rifacimento box 0,0,100,150"));
    assert.deepStrictEqual(messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"]);
});

test("senza selezione dice di selezionare un box e non tocca il documento", async () => {
    const { fix, registro, messaggi } = scena("niente", true);

    await fix();

    assert.deepStrictEqual(registro, []);
    assert.deepStrictEqual(messaggi, ["Code IDX-42 fixRef: nessun box selezionato, seleziona il box da sistemare"]);
});

/* ---- I20-1289: la base in noRender ---- */

test("con la base in noRender il box si rifa' con le misure della base visibile, poi la base torna nascosta", async () => {
    const { fix, registro, messaggi, base } = scena("box", true, { baseInNoRender: true });

    await fix();

    //Il confronto con le misure originali (80x80, prese con la base nascosta) non ridimensiona niente;
    //il rifacimento vede la base e le misure del box intero.
    assert.ok(registro.includes("rifacimento box 0,0,100,150 base visibile"), registro.join(" | "));
    assert.strictEqual(base.visible, false);
    assert.deepStrictEqual(messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"]);
});

test("se il rifacimento non riesce la base torna comunque nascosta", async () => {
    const { fix, registro, messaggi, base } = scena("box", true, { baseInNoRender: true, rifacimentoFallisce: true });

    await fix();

    assert.ok(registro.includes("rifacimento box 0,0,100,150 base visibile"));
    assert.strictEqual(base.visible, false);
    assert.ok(messaggi.some(m => m.startsWith("Code IDX-47")), messaggi.join(" | "));
});

test("con Annulla la base in noRender non si tocca", async () => {
    const { fix, registro, base } = scena("box", false, { baseInNoRender: true });

    await fix();

    assert.deepStrictEqual(registro, ["domanda"]);
    assert.strictEqual(base.visible, false);
});

test("con la base visibile il fix e' quello di prima e la base resta visibile", async () => {
    const { fix, registro, base } = scena("box", true, { baseVisibile: true });

    await fix();

    assert.ok(registro.includes("rifacimento box 0,0,100,150 base visibile"));
    assert.strictEqual(base.visible, true);
});

test("rimettiBasiInNoRender: un riferimento non piu' valido si ritrova per etichetta nel box", () => {
    const crea = new Function("Utility", "console", corpoDi("function rimettiBasiInNoRender(") + "\nreturn rimettiBasiInNoRender;");
    const rimetti = crea({ parseLabel: (l) => l.split("$")[0] }, { error: () => { } });
    const vecchia = { isValid: false, visible: true };
    const nuova = { label: "base$123", visible: true };
    const testo = { label: "descrizione", visible: true };

    rimetti([vecchia], { allPageItems: [nuova, testo] });

    assert.strictEqual(nuova.visible, false);
    assert.strictEqual(testo.visible, true);
});

test("TASK-7e7c539f: il bollino rifatto tiene le segnalazioni delle foto (FNF-01, PSD-01) e ricalcola quelle del record (NCT-01)", async () => {
    const bollinoPrima = [
        { g: "warning", c: "FNF-01", t: "Code FNF-01 Foto 680443_1_AD.psd non trovata: al suo posto c'è fotonofound" },
        { g: "warning", c: "PSD-01", t: "Code PSD-01 La foto 680443_1_AD.jpg non e' un psd" },
        { g: "warning", c: "NCT-01", t: "Code NCT-01 Ci sono note category: VECCHIA" },
        { g: "error", c: "CSF-013", t: "Code CSF-013: descrizione tocca prezzo" }
    ];
    const { fix, aggiunte, messaggi } = scena("box", true, {
        bollinoPrima,
        personalizzate: [{ campo: "nomeFoto", codice: "PSD-01" }, { campo: "note_category", codice: "NCT-01" }],
        notaCategory: "NO FOTO AMBIENTATA"
    });

    await fix();

    assert.ok(!messaggi.some(m => /IDX-4[57]|IDX-50/.test(m)), messaggi.join("\n"));
    //le foto non si ripiazzano: le loro segnalazioni tornano; la NCT-01 si ricalcola dal record attuale,
    //le altre (CSF-013) le rifa' il rifacimento se valgono ancora
    assert.deepStrictEqual(aggiunte, [
        "Code NCT-01 Ci sono note category: NO FOTO AMBIENTATA",
        bollinoPrima[0].t,
        bollinoPrima[1].t
    ]);
});

test("TASK-7e7c539f: le voci si leggono prima di togliere il bollino", () => {
    //TASK-77c2d9c3: il Fix referenza rifa' il box con rifaiBoxConIlSuoBollino, condivisa con il ricalco.
    assert.ok(corpoDi("async function fixRefImpaginata(").includes("boxImpaginato = await rifaiBoxConIlSuoBollino(boxImpaginato, bounds, datiRef);"));
    const corpo = corpoDi("async function rifaiBoxConIlSuoBollino(");
    const lette = corpo.indexOf("segnalazioniDaTenereNelBollino(box, datiRef == null)");
    const tolto = corpo.indexOf("Segnalazioni.togliDalBox(box)");
    const rifatto = corpo.indexOf("callAllOperationFixBox(box, bounds, datiRef)");
    const rimesse = corpo.indexOf("daTenere.forEach(");
    assert.ok(lette > 0 && tolto > lette && rifatto > tolto && rimesse > rifatto);
    assert.ok(corpo.indexOf("segnalazioniPersonalizzateDelRecord(datiRef)") > rifatto);
});

test("TASK-77c2d9c3: con le segnalazioni disattivate il Fix referenza non toglie il bollino", async () => {
    const { fix, registro, messaggi } = scena("box", true, { segnalazioniDisattivate: true });

    await fix();

    assert.ok(registro.includes("rifacimento box 0,0,100,150"), registro.join(" | "));
    assert.ok(!registro.includes("bollino tolto"), registro.join(" | "));
    assert.deepStrictEqual(messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"]);
});

test("TASK-77c2d9c3: si tengono anche gli stili mancanti (TTG-01), e quelle del record solo senza referenza", () => {
    const crea = new Function("pluginMiddleware", "etichettaSegnalazioni", "Segnalazioni", "FotoExtraGruppo", "console",
        corpoDi("function segnalazioniDaTenereNelBollino(") + "\nreturn segnalazioniDaTenereNelBollino;");
    const bollino = [
        { g: "warning", c: "FNF-01", t: "Code FNF-01 foto" }, { g: "warning", c: "TTG-01", t: "Code TTG-01 stili" },
        { g: "warning", c: "FEX-01", t: "Code FEX-01 parziale" }, { g: "warning", c: "NCT-01", t: "Code NCT-01 note" },
        { g: "error", c: "CSF-013", t: "Code CSF-013 tocca" }
    ];
    const daTenere = crea(
        { getSegnalazioniPersonalizzate: () => [{ campo: "note_category", codice: "NCT-01" }, { campo: "nomeFoto", codice: "" }] },
        require('../../plugin/segnalazioni/etichetta'),
        { leggiDalBox: () => bollino.slice() },
        require('../../plugin/reperimentoFoto/fotoExtraGruppo'),
        { error: () => { } });

    assert.deepStrictEqual(daTenere({}).map(v => v.c), ["FNF-01", "TTG-01"]);
    assert.deepStrictEqual(daTenere({}, true).map(v => v.c), ["FNF-01", "TTG-01", "FEX-01", "NCT-01"]);
});

test("TASK-7e7c539f: conCodice tiene le voci con i codici richiesti, nel loro ordine", () => {
    const etichetta = require('../../plugin/segnalazioni/etichetta');
    const voci = [{ c: "A-01", t: "a" }, null, { c: null, t: "senza" }, { c: "B-02", t: "b" }, { c: "A-01", t: "a2" }];
    assert.deepStrictEqual(etichetta.conCodice(voci, ["A-01"]).map(v => v.t), ["a", "a2"]);
    assert.deepStrictEqual(etichetta.conCodice(voci, ["", null]), []);
    assert.deepStrictEqual(etichetta.conCodice(null, ["A-01"]), []);
});
