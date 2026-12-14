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
 * IST-454: un box derivato ha lo stesso codice gruppo e idRec dell'originale. Con la scheda del
 * derivato aperta, il Fix referenza dell'originale ne prendeva i meta e le misure originali, e alla
 * fine spostava la scheda sull'originale. Ora usa la scheda solo se e' del box (stesso oggetto e
 * stesso idLavRec), altrimenti chiede a Istanta, e la scheda resta al suo box.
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
        set geometricBounds(nuovi) { registro.push("modifica " + nome); attuali = nuovi; },
        //IST-589: l'operatore che trascina il box non passa dal Plugin, e non finisce nel registro.
        trascina(nuovi) { attuali = nuovi; }
    }, proprieta);
}

//Un box di due elementi, allargato dall'operatore: originale 100x100, ora 100x150.
//I20-1289: con baseInNoRender il box ha anche la base nascosta, e le sue misure, come in InDesign,
//contano solo gli elementi visibili: senza la base 80x80, con la base 100x150.
function scena(selezione, risposta, opzioni = {}) {
    const registro = [];
    const messaggi = [];
    const aggiunte = [];
    const misureAlRifacimento = [];
    const modelliCercati = [];
    const etichettePassate = [];
    const referenzeUsate = [];
    const chiamateIstanta = [];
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
        box = elemento(registro, "box", opzioni.allargaConLaDomandaAperta ? [0, 0, 100, 100] : [0, 0, 100, 150], { parent: new Spread(), allPageItems: [testo, prezzo] });
    }
    testo.parent = box;
    prezzo.parent = box;

    const ambiente = {
        //Il fix rimette le segnalazioni delle foto extra parziali del gruppo (FEX-01).
        FotoExtraGruppo: require('../../plugin/reperimentoFoto/fotoExtraGruppo'),
        app: { selection: selezione === "box" ? [box] : selezione === "interno" ? [testo] : [] },
        Utility: {
            getBoxFromElementOfBox: (el) => { let b = el; while (b.parent.constructor.name != "Spread") b = b.parent; return b; },
            getDnaOfBox: () => opzioni.dna || ({ codice_gruppo: "6322946", idRec: "10" }),
            parseLabel: (l) => l
        },
        DnaBox: require('../../plugin/dnaBox'),
        //La ricerca della primaria del box e' quella vera di schedaRef. IST-454: la scheda e' aperta
        //sul box del fix, salvo apertaSu (un altro box).
        schedaRef: Object.assign(Object.create(require('../../plugin/schedaRef.js')), {
            schedeRefDati: opzioni.schede || [{ recordInTracciato: { "Scatto.CodiceGruppo": "6322946", StatoSelezione: 1, idRec: 10 } }],
            refSelected: { item: opzioni.apertaSu || box, boxOriginalBounds: opzioni.baseInNoRender ? [10, 10, 90, 90] : [0, 0, 100, 100] }
        }),
        getIdRecFromItemRef: (r) => r.idRec,
        Modali: {
            confirm: async () => {
                registro.push("domanda");
                //IST-589: l'operatore allarga il box mentre la domanda e' aperta.
                if (opzioni.allargaConLaDomandaAperta) {
                    box.trascina([0, 0, 100, 150]);
                }
                return risposta;
            }
        },
        indesignEvents: { setBusy: () => { } },
        showLoading: () => registro.push("caricamento"),
        hideLoading: () => registro.push("fine caricamento"),
        CssFramework: { richiediDiScaricareFramework: () => { } },
        getSchedaRefAsync: async (scheda, codiceGruppo, idRec, idLavRec) => {
            if (opzioni.daIstanta === undefined) {
                throw new Error("non serve: la scheda e' gia' aperta");
            }
            chiamateIstanta.push([codiceGruppo, idRec, idLavRec]);
            return opzioni.daIstanta;
        },
        //TASK-7e7c539f: il bollino di prima, letto prima di toglierlo; le segnalazioni che il fix aggiunge.
        Segnalazioni: { togliDalBox: (b) => { registro.push("bollino tolto"); return b; }, leggiDalBox: () => (opzioni.bollinoPrima || []).slice() },
        //TASK-77c2d9c3: con le segnalazioni disattivate il bollino non si tocca.
        SchermataSegnalazioni: { disattivate: () => opzioni.segnalazioniDisattivate === true },
        etichettaSegnalazioni: require('../../plugin/segnalazioni/etichetta'),
        pluginMiddleware: { getSegnalazioniPersonalizzate: () => opzioni.personalizzate || [] },
        segnalazioniPersonalizzateDelRecord: (ref) => { if (opzioni.notaCategory && ref != null) aggiunte.push("Code NCT-01 Ci sono note category: " + opzioni.notaCategory); },
        addSegnalazione: (msg) => aggiunte.push(msg),
        //IST-589: il fix cerca il modello del box per limitare il ridimensionamento ai suoi elementi.
        docInLavorazione: { nome: "documento" },
        //IST-589: dopo il ritorno alle proporzioni originali, le caselle perdono il residuo di scala.
        TestoTag: { togliResiduoDiScala: (el) => registro.push("residuo " + el.nome) },
        etichetteDelModelloDelBox: (doc, meccanica, ref) => {
            modelliCercati.push({ doc: doc.nome, meccanica: meccanica, ref: ref != null });
            return opzioni.modello === undefined ? new Set(["Descrizione"]) : opzioni.modello;
        },
        callAllOperationFixBox: async (b, bounds, ref, garbageKey, modalita, etichetteDelModello) => {
            etichettePassate.push(etichetteDelModello);
            referenzeUsate.push(ref);
            misureAlRifacimento.push(b.geometricBounds);
            registro.push("rifacimento " + b.nome + " " + bounds.join(",") + (base != null ? " base " + (base.visible ? "visibile" : "nascosta") : ""));
            if (opzioni.rifacimentoFallisce) {
                throw new Error("rifacimento non riuscito");
            }
            return b;
        },
        //IST-454: con bollinoRigruppa il bollino rifa' il box come gruppo nuovo (addBollinoCustom).
        finalizzaSegnalazioni: (r, c, b) => opzioni.bollinoRigruppa || b,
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
    return { fix, registro, messaggi, box, base, aggiunte, misureAlRifacimento, modelliCercati, etichettePassate, referenzeUsate, chiamateIstanta, schedaRef: ambiente.schedaRef };
}

test("con Annulla il documento resta com'e': niente ridimensionamenti, niente spostamenti, niente rifacimento", async () => {
    const { fix, registro, messaggi, box } = scena("box", false);

    await fix();

    assert.deepStrictEqual(registro, ["domanda"]);
    assert.deepStrictEqual(box.geometricBounds, [0, 0, 100, 150]);
    assert.deepStrictEqual(messaggi, []);
});

test("la domanda arriva prima di qualunque modifica, poi il caricamento, poi il lavoro", async () => {
    const { fix, registro, messaggi, misureAlRifacimento } = scena("box", true);

    await fix();

    assert.strictEqual(registro[0], "domanda");
    assert.strictEqual(registro[1], "caricamento");
    //IST-589: un solo ridimensionamento del box, alle proporzioni originali, poi il rifacimento alle misure nuove.
    assert.deepStrictEqual(registro.slice(2), [
        "modifica box", "residuo testo", "residuo prezzo", "bollino tolto", "rifacimento box 0,0,100,150", "fine caricamento"
    ]);
    assert.deepStrictEqual(misureAlRifacimento, [[0, 0, 100, 100]]);
    assert.deepStrictEqual(messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"]);
});

/* ---- IST-589: box ingranditi e caselle ruotate ---- */

test("IST-589: il box allargato con la domanda aperta si rifa' alle misure nuove, partendo dalle proporzioni di prima", async () => {
    const { fix, registro, messaggi, misureAlRifacimento } = scena("box", true, { allargaConLaDomandaAperta: true });

    await fix();

    //Prima le misure si leggevano prima della domanda: il fix non vedeva l'allargamento e rifaceva il box a 100x100.
    assert.ok(registro.includes("rifacimento box 0,0,100,150"), registro.join(" | "));
    assert.deepStrictEqual(misureAlRifacimento, [[0, 0, 100, 100]]);
    assert.deepStrictEqual(messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"]);
});

test("IST-589: gli elementi interni non ricevono misure: scala solo il box, che non deforma le caselle ruotate", async () => {
    for (const opzioni of [{}, { allargaConLaDomandaAperta: true }]) {
        const { fix, registro } = scena("box", true, opzioni);

        await fix();

        assert.ok(!registro.some(r => r === "modifica testo" || r === "modifica prezzo"), registro.join(" | "));
        assert.strictEqual(registro.filter(r => r === "modifica box").length, 1, registro.join(" | "));
    }
});

test("IST-589: un box non ridimensionato si rifa' senza toccarne le misure", async () => {
    //Le misure attuali sono le originali: niente da riportare indietro.
    const senza = scena("box", true);
    senza.box.trascina([0, 0, 100, 100]);

    await senza.fix();

    assert.ok(!senza.registro.includes("modifica box"), senza.registro.join(" | "));
    //IST-589: senza ridimensionamento non c'e' nessun residuo da togliere.
    assert.ok(!senza.registro.some(r => r.startsWith("residuo")), senza.registro.join(" | "));
    assert.ok(senza.registro.includes("rifacimento box 0,0,100,100"), senza.registro.join(" | "));
});

test("IST-589: il fix rifa' il box con le etichette del modello della sua meccanica", async () => {
    const { fix, box, modelliCercati, etichettePassate } = scena("box", true);
    box.label = "BOX107";

    await fix();

    assert.deepStrictEqual(modelliCercati, [{ doc: "documento", meccanica: "BOX107", ref: true }]);
    assert.deepStrictEqual(etichettePassate.map(e => Array.from(e)), [["Descrizione"]]);
});

test("IST-589: senza modello il fix lavora su tutti gli elementi, come prima", async () => {
    const { fix, etichettePassate, messaggi } = scena("box", true, { modello: null });

    await fix();

    assert.deepStrictEqual(etichettePassate, [null]);
    assert.deepStrictEqual(messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"]);
});

test("IST-589: le etichette del modello arrivano al ridimensionamento solo dal Fix referenza", () => {
    assert.ok(corpoDi("async function callAllOperationFixBox(").includes("componiBoxCss(boxImpaginato, bounds, itemRef, garbageKey, modalitaOperazioniRidimensionamento, etichetteDelModello)"));
    assert.ok(corpoDi("async function componiBoxCss(").includes("applicaRidimensionamentoCss(boxImpaginato, bounds, itemRef, garbageKey, modalitaOperazioniRidimensionamento, undefined, etichetteDelModello)"));
    //L'impaginazione non le passa: il suo ridimensionamento lavora sul modello vuoto.
    const impaginazione = corpoDi("async function impaginaBoxNelContesto(");
    assert.ok(impaginazione.includes("callAllOperationFixBox(boxImpaginato, bounds, itemRef, garbageKey, 2);"));
    assert.ok(impaginazione.includes("applicaRidimensionamentoCss(boxImpaginato, bounds, itemRef, null, 1);"));
});

test("IST-589: etichetteDelModelloDelBox legge il gruppo InPagina della meccanica nelle mastro della ref", () => {
    const crea = new Function("pluginMiddleware", "Utility", "console",
        corpoDi("function mastriDelleMeccaniche(") + "\n" + corpoDi("function mastriDellaRef(") + "\n" +
        corpoDi("function etichetteDelModelloDelBox(") + "\nreturn etichetteDelModelloDelBox;");
    const errori = [];
    const leggi = crea({ getDeclinazioneMeccanica: () => "" }, { parseLabel: (l) => l.split("$")[0] }, { error: (m) => errori.push(m) });
    const gruppo = (label, livello, etichette) => ({ label: label, itemLayer: { name: livello }, allPageItems: etichette.map(l => ({ label: l })) });
    const collezione = (lista) => ({ length: lista.length, item: (i) => lista[i] });
    const doc = {
        masterSpreads: collezione([
            { baseName: "altro", groups: collezione([gruppo("BOX107", "InPagina", ["sbagliato"])]) },
            { baseName: "Meccaniche", groups: collezione([
                gruppo("BOX107", "Sfondo", ["fuori livello"]),
                gruppo("BOX101", "InPagina", ["altro box"]),
                gruppo("BOX107", "InPagina", ["descrizione", "immagine", "", "rect_prezzi$x"])
            ]) }
        ])
    };

    assert.deepStrictEqual(Array.from(leggi(doc, "BOX107", {})), ["descrizione", "immagine", "rect_prezzi"]);
    assert.strictEqual(leggi(doc, "BOX999", {}), null);
    assert.strictEqual(leggi(doc, "", {}), null);
    assert.strictEqual(leggi({ get masterSpreads() { throw new Error("documento chiuso"); } }, "BOX107", {}), null);
    assert.strictEqual(errori.length, 1);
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
    const rifatto = corpo.indexOf("callAllOperationFixBox(box, bounds, datiRef, null, 0, etichetteDelModello)");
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

/* ---- IST-454: originale e derivato dello stesso record ---- */

//I record della scheda di un derivato portano il suo idLavRec (MenaboController, TASK-22d7fad2).
const schedaDelDerivato = () => [{ recordInTracciato: { "Scatto.CodiceGruppo": "6322946", StatoSelezione: 1, idRec: 10, idLavRec: 55, Descrizione: "meta del derivato" } }];
const rispostaDellOriginale = () => ({ esito: true, records: [{ recordInTracciato: { "Scatto.CodiceGruppo": "6322946", StatoSelezione: 1, idRec: 10, Descrizione: "dell'originale" } }] });

test("IST-454: con la scheda del derivato aperta, il Fix referenza dell'originale usa i suoi dati e lascia la scheda al derivato", async () => {
    const derivato = { id: "derivato", isValid: true };
    const s = scena("box", true, { schede: schedaDelDerivato(), apertaSu: derivato, daIstanta: rispostaDellOriginale() });

    await s.fix();

    assert.deepStrictEqual(s.chiamateIstanta, [["6322946", 10, 0]]);
    assert.strictEqual(s.referenzeUsate[0].Descrizione, "dell'originale");
    //Le misure originali della scheda sono del derivato: il box non si riporta a quelle.
    assert.ok(!s.registro.includes("modifica box"), s.registro.join(" | "));
    assert.strictEqual(s.schedaRef.refSelected.item, derivato);
    assert.deepStrictEqual(s.schedaRef.refSelected.boxOriginalBounds, [0, 0, 100, 100]);
    assert.deepStrictEqual(s.messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"]);
});

test("IST-454: la scheda aperta sull'originale ma con i dati del derivato non vale, e si chiede a Istanta", async () => {
    const s = scena("box", true, { schede: schedaDelDerivato(), daIstanta: rispostaDellOriginale() });

    await s.fix();

    assert.deepStrictEqual(s.chiamateIstanta, [["6322946", 10, 0]]);
    assert.strictEqual(s.referenzeUsate[0].Descrizione, "dell'originale");
    assert.ok(!s.registro.includes("modifica box"), s.registro.join(" | "));
    //La scheda era aperta su questo box: segue il box rifatto, come prima.
    assert.strictEqual(s.schedaRef.refSelected.item, s.box);
});

test("IST-454: il Fix referenza del derivato con la sua scheda aperta la usa, e la scheda segue il box rifatto", async () => {
    const s = scena("box", true, { schede: schedaDelDerivato(), dna: { codice_gruppo: "6322946", idRec: "10", idLavRec: "55" } });

    await s.fix();

    assert.strictEqual(s.referenzeUsate[0].Descrizione, "meta del derivato");
    assert.ok(s.registro.includes("modifica box"), s.registro.join(" | "));
    assert.strictEqual(s.schedaRef.refSelected.item, s.box);
    assert.strictEqual(s.schedaRef.refSelected.boxOriginalBounds, s.box.geometricBounds);
});

test("IST-454: una copia con lo stesso DNA prende i dati della scheda ma non le sue misure, e la scheda resta all'altra", async () => {
    const copia = { id: "copia", isValid: true };
    const s = scena("box", true, { apertaSu: copia });

    await s.fix();

    assert.deepStrictEqual(s.chiamateIstanta, []);
    assert.strictEqual(s.referenzeUsate[0], s.schedaRef.schedeRefDati[0].recordInTracciato);
    assert.ok(!s.registro.includes("modifica box"), s.registro.join(" | "));
    assert.strictEqual(s.schedaRef.refSelected.item, copia);
    assert.deepStrictEqual(s.messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"]);
});

test("IST-454: senza la referenza del box il messaggio dice il motivo di Istanta", async () => {
    const s = scena("box", true, {
        schede: schedaDelDerivato(), apertaSu: { id: "derivato", isValid: true },
        daIstanta: { esito: false, records: [], error: "getSchedaRef: il box derivato e' stato rimosso" }
    });

    await s.fix();

    assert.deepStrictEqual(s.referenzeUsate, []);
    assert.strictEqual(s.messaggi.length, 1);
    assert.match(s.messaggi[0], /^Code IDX-47 .*il box derivato e' stato rimosso/);
});

test("IST-454: senza motivo di Istanta resta il messaggio di prima", async () => {
    const s = scena("box", true, { schede: schedaDelDerivato(), apertaSu: { id: "derivato", isValid: true }, daIstanta: { esito: true, records: [] } });

    await s.fix();

    assert.match(s.messaggi[0], /^Code IDX-47 .*la referenza primaria del box non si trova/);
});

test("IST-454: la scheda segue il box rifatto dal bollino, con le misure di prima del bollino", async () => {
    const colBollino = { nome: "box col bollino", id: "box2", isValid: true, geometricBounds: [0, 0, 120, 150] };
    const s = scena("box", true, { bollinoRigruppa: colBollino });

    await s.fix();

    assert.strictEqual(s.schedaRef.refSelected.item, colBollino);
    assert.deepStrictEqual(s.schedaRef.refSelected.boxOriginalBounds, s.box.geometricBounds);
    //Il prossimo fix riconosce il box nuovo come quello aperto.
    assert.strictEqual(s.schedaRef.idDelBoxAperto(), "box2");
});

test("IST-454: la scheda aperta su un oggetto diverso con lo stesso id e' dello stesso box", async () => {
    //In UXP lo stesso box puo' arrivare come due oggetti diversi: conta l'id.
    const s = scena("box", true, { apertaSu: { id: "box", isValid: true } });

    await s.fix();

    assert.ok(s.registro.includes("modifica box"), s.registro.join(" | "));
    assert.deepStrictEqual(s.messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"]);
});

test("IST-454: con la scheda sul box non piu' valido o senza scheda il fix non ne prende le misure, e non si ferma", async () => {
    for (const caso of ["non valido", "senza scheda"]) {
        const s = scena("box", true, caso === "non valido" ? { apertaSu: { id: "box", isValid: false } } : {});
        if (caso === "senza scheda") {
            s.schedaRef.refSelected = null;
        }

        await s.fix();

        assert.ok(!s.registro.includes("modifica box"), caso + ": " + s.registro.join(" | "));
        assert.deepStrictEqual(s.messaggi, ["Code IDX-49 fixRef: Operazione completata con successo"], caso);
    }
});
