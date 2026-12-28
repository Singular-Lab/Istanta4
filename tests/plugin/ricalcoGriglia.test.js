/*
 * TASK-77c2d9c3: il ricalco dalla griglia rifa' ogni box come il Fix referenza.
 *
 * Prima ogni box si spostava nella sua cella e si rifaceva senza referenza (le regole sulla referenza
 * non valevano), il bollino restava quello del giro di prima, non c'era attesa ne' report, e un errore
 * su un box fermava il ricalco a meta' senza dirlo, con la griglia gia' tolta o mai tolta a seconda del
 * punto. Ora (griglia.js, ricalca e ricalcaElementi):
 * - le referenze si leggono tutte prima di toccare la pagina, poche alla volta e con un'unica attesa
 *   per la pagina: con Istanta lento non si aspetta box per box;
 * - ogni box va nella sua cella, con la sua referenza se e' arrivata in tempo, e si rifa' con
 *   rifaiBoxConIlSuoBollino (indexNew.js), la stessa del Fix referenza;
 * - le segnalazioni finiscono nel bollino e nel report stampato alla fine;
 * - un box in errore si salta (GRD-44) e gli altri si rifanno; la griglia resta sulla pagina;
 * - attesa e blocco degli eventi si chiudono sempre.
 * Nella mappatura sequenziale un elemento prendeva la i-esima cella invece di quella libera.
 *
 * griglia.js, indexNew.js e schedaRef.js richiedono InDesign: i membri si estraggono dal sorgente e si
 * eseguono con un ambiente finto che registra cosa succede.
 *
 * Esecuzione: node --test tests/plugin/ricalcoGriglia.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const grigliaJs = leggiFileDelPlugin("griglia.js").replace(/\r/g, "");
const indexNew = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");
const schedaRefJs = leggiFileDelPlugin("schedaRef.js").replace(/\r/g, "");

/// Il testo di un membro "    nome(...) {...}" di un oggetto, graffe bilanciate.
function membro(testo, nome, rientro = "    ") {
    const inizio = testo.indexOf("\n" + rientro + nome + "(");
    assert.notStrictEqual(inizio, -1, nome + " non trovato");
    const apertura = testo.indexOf("{", inizio);
    let livello = 0;
    for (let i = apertura; i < testo.length; i++) {
        if (testo[i] === "{") {
            livello++;
        }
        else if (testo[i] === "}") {
            livello--;
            if (livello === 0) {
                return testo.substring(inizio + 1 + rientro.length, i + 1);
            }
        }
    }
    assert.fail(nome + " senza graffa di chiusura");
}

/// Un oggetto con i membri dati, le cui variabili libere sono quelle dell'ambiente.
function oggettoCon(testo, ambiente, nomi, altro = "") {
    const parametri = Object.keys(ambiente);
    return new Function(...parametri, "return {\n" + altro + nomi.map(nome => membro(testo, nome)).join(",\n") + "\n};")
        (...parametri.map(p => ambiente[p]));
}

function corpoDi(firma) {
    const inizio = indexNew.indexOf(firma);
    assert.ok(inizio >= 0, "manca " + firma);
    return indexNew.substring(inizio, indexNew.indexOf("\n}\n", inizio) + 2);
}

/* ---- il ricalco ---- */

//Un box della pagina: gli spostamenti finiscono nel registro.
function boxDellaPagina(registro, nome, opzioni = {}) {
    return {
        isValid: true,
        nome: nome,
        id: nome,
        geometricBounds: [0, 0, 10, 10],
        move: (punto) => registro.push("sposta " + nome + " " + punto.join(",")),
        ...opzioni
    };
}

//Il ricalco con un ambiente finto: opzioni.mappe sostituisce la mappatura, referenze dice la primaria
//di ogni box, falliscono quali box non si rifanno.
function scenaRicalco(opzioni = {}) {
    const registro = [];
    const elementi = [];
    const messaggi = [];
    const finalizzati = [];
    const stampati = [];
    const raccolte = [];
    const grigliaInDesign = {
        isValid: true,
        parentPage: { name: "3" },
        remove: () => registro.push("griglia tolta")
    };
    const schedaRef = {
        refSelected: opzioni.refSelected || null,
        //IST-454: il box aperto lo dice schedaRef, anche al Fix referenza.
        idDelBoxAperto: require('../../plugin/schedaRef.js').idDelBoxAperto,
        setBusy: (v) => registro.push("scheda occupata " + v)
    };
    const ambiente = {
        Modali: { confirm: async () => { registro.push("domanda"); return opzioni.risposta !== false; } },
        messaggioUtente: (testo, stile) => messaggi.push({ testo, stile }),
        CssFramework: { richiediDiScaricareFramework: () => registro.push("framework da scaricare") },
        indesignEvents: { setBusy: (v) => registro.push("eventi occupati " + v) },
        schedaRef: schedaRef,
        showLoading: (testo) => registro.push("caricamento: " + testo),
        hideLoading: () => registro.push("fine caricamento"),
        stampaSegnalazioni: (report) => {
            stampati.push(report);
            if (opzioni.stampaFallisce) {
                throw new Error("stampa non riuscita");
            }
        },
        mostraBasiInNoRender: (box) => { registro.push("basi mostrate " + box.nome); return ["base di " + box.nome]; },
        rimettiBasiInNoRender: (basi, box) => { if (basi.length > 0) registro.push("basi rimesse " + box.nome); },
        referenzaDelBox: async (box, ignoraInvalidazione) => {
            registro.push("referenza " + box.nome + (ignoraInvalidazione === true ? " anche invalidata" : ""));
            if (opzioni.referenzaFallisce === box.nome) {
                throw new Error("referenza non riuscita");
            }
            return opzioni.referenze != null ? opzioni.referenze[box.nome] : { idRec: 1 };
        },
        rifaiBoxConIlSuoBollino: async (box, bounds, datiRef) => {
            registro.push("rifacimento " + box.nome + " " + bounds.join(",") + (datiRef == null ? " senza referenza" : ""));
            if (opzioni.falliscono != null && opzioni.falliscono.includes(box.nome)) {
                throw new Error("rifacimento non riuscito");
            }
            //il box rifatto e' un gruppo nuovo: quello di prima non vale piu', e leggerne l'id lancia
            Object.defineProperty(box, "id", { get: () => { throw new Error("oggetto non valido"); } });
            box.isValid = false;
            return { nome: box.nome + " rifatto", id: box.nome + "2", isValid: true, geometricBounds: [1, 2, 3, 4] };
        },
        addSegnalazione: (msg) => raccolte.push(msg),
        segnalazioniBoxImpaginato: [],
        Utility: { getDnaOfBox: (box) => ({ codice_gruppo: "CG-" + box.nome }) },
        finalizzaSegnalazioni: (report, codiceGruppo, box) => {
            finalizzati.push(codiceGruppo + " " + box.nome);
            report.segnalazioni.push({ codiceGruppo: codiceGruppo, msg: ["segnalazione di " + box.nome].concat(raccolte).join("\n"), typeMessage: raccolte.length > 0 ? "error" : "warning" });
            raccolte.length = 0;
            return box;
        },
        console: { error: () => { }, warn: () => { }, log: () => { } },
        setTimeout: setTimeout,
        clearTimeout: clearTimeout
    };
    const griglia = oggettoCon(grigliaJs, ambiente,
        //Segnalazioni L2: avvisaVisteDelRicalco, qui senza schermata ne' report.
        ["async ricalca", "async ricalcaElementi", "async referenzeDelRicalco", "idDelBoxDellaScheda", "aggiornaBoxDellaScheda", "avvisaVisteDelRicalco"],
        "ATTESA_REFERENZE_MS: " + (opzioni.attesa || 1000) + ",\nRICHIESTE_REFERENZE_INSIEME: 6,\n");
    griglia.ricalcaConteggio = async () => {
        registro.push("conteggio");
        return "mappe" in opzioni ? opzioni.mappe : { mappa: { "3": elementi } };
    };
    //un elemento della mappatura: il box della pagina e la cella assegnata
    const aggiungi = (nome, assegnata) => {
        const ref = boxDellaPagina(registro, nome);
        if (opzioni.spostamentoFallisce === nome) {
            ref.move = () => { throw new Error("spostamento non riuscito"); };
        }
        elementi.push({ ref: ref, codice: nome.toLowerCase(), boxAssegnato: assegnata });
        return ref;
    };
    return { griglia, grigliaInDesign, registro, messaggi, finalizzati, stampati, aggiungi };
}

const cella = (y, x) => ({ bounds: [y, x, y + 50, x + 50] });

test("ogni box va nella sua cella, si rifa' con la sua referenza e il suo bollino, e la griglia si toglie", async () => {
    const s = scenaRicalco();
    s.aggiungi("A", cella(0, 0));
    s.aggiungi("B", cella(60, 0));

    await s.griglia.ricalca(s.grigliaInDesign);

    assert.deepStrictEqual(s.registro, [
        "domanda", "conteggio", "framework da scaricare",
        "eventi occupati true", "scheda occupata true", "caricamento: Lettura delle referenze...",
        //le referenze tutte insieme, prima di toccare la pagina
        "referenza A anche invalidata", "referenza B anche invalidata",
        "caricamento: Lettura delle referenze 1/2", "caricamento: Lettura delle referenze 2/2",
        "caricamento: Ricalco in corso...",
        "basi mostrate A", "sposta A 0,0", "rifacimento A 0,0,50,50", "basi rimesse A rifatto",
        "basi mostrate B", "sposta B 0,60", "rifacimento B 60,0,110,50", "basi rimesse B rifatto",
        "griglia tolta",
        "fine caricamento", "scheda occupata false", "eventi occupati false"
    ]);
    //finalizzaSegnalazioni riceve il box rifatto e il codice gruppo del suo DNA
    assert.deepStrictEqual(s.finalizzati, ["CG-A rifatto A rifatto", "CG-B rifatto B rifatto"]);
    assert.strictEqual(s.stampati.length, 1);
    assert.deepStrictEqual(s.stampati[0].segnalazioni.map(x => x.msg), ["segnalazione di A rifatto", "segnalazione di B rifatto"]);
    assert.deepStrictEqual(s.messaggi.map(m => m.stile), ["success"]);
    assert.match(s.messaggi[0].testo, /^Code GRD-46 Ricalco: 2 box ricalcati\. Segnalazioni nel report: 2$/);
});

test("un box fermo nel rifacimento si salta, il suo bollino dice l'errore, gli altri si rifanno e la griglia resta", async () => {
    const t = scenaRicalco({ falliscono: ["B"] });
    t.aggiungi("A", cella(0, 0));
    t.aggiungi("B", cella(60, 0));
    t.aggiungi("C", cella(120, 0));

    await t.griglia.ricalca(t.grigliaInDesign);

    //il box B ha perso il bollino di prima: il nuovo porta GRD-44
    assert.deepStrictEqual(t.finalizzati, ["CG-A rifatto A rifatto", "b B", "CG-C rifatto C rifatto"]);
    assert.ok(!t.registro.includes("griglia tolta"), t.registro.join(" | "));
    //la base del box in errore torna comunque in noRender
    assert.ok(t.registro.includes("basi rimesse B"), t.registro.join(" | "));
    const report = t.stampati[0].segnalazioni;
    assert.ok(report.some(x => x.codiceGruppo === "b" && /\nCode GRD-44 Box non ricalcato: Error: rifacimento non riuscito$/.test(x.msg) && x.typeMessage === "error"), JSON.stringify(report));
    assert.strictEqual(report.filter(x => /GRD-44/.test(x.msg)).length, 1);
    assert.strictEqual(t.messaggi.length, 1);
    assert.strictEqual(t.messaggi[0].stile, "error");
    assert.match(t.messaggi[0].testo, /2 box ricalcati, 1 in errore: la griglia resta sulla pagina\. Segnalazioni nel report: 3$/);
    assert.deepStrictEqual(t.registro.slice(-3), ["fine caricamento", "scheda occupata false", "eventi occupati false"]);
});

test("senza referenza il box si rifa' senza le regole sulla referenza, e il messaggio lo conta", async () => {
    const t = scenaRicalco({ referenze: { A: null, B: { idRec: 2 } } });
    t.aggiungi("A", cella(0, 0));
    t.aggiungi("B", cella(60, 0));

    await t.griglia.ricalca(t.grigliaInDesign);

    assert.ok(t.registro.includes("rifacimento A 0,0,50,50 senza referenza"));
    assert.ok(t.registro.includes("rifacimento B 60,0,110,50"));
    assert.ok(t.registro.includes("griglia tolta"));
    assert.strictEqual(t.messaggi[0].stile, "warn");
    assert.match(t.messaggi[0].testo, /2 box ricalcati, 1 senza referenza/);
});

test("un box fermo prima del rifacimento tiene il bollino di prima, e l'errore va nel report", async () => {
    const t = scenaRicalco({ spostamentoFallisce: "A" });
    t.aggiungi("A", cella(0, 0));
    t.aggiungi("B", cella(60, 0));

    await t.griglia.ricalca(t.grigliaInDesign);

    assert.ok(!t.registro.some(r => r.startsWith("rifacimento A")), t.registro.join(" | "));
    assert.deepStrictEqual(t.finalizzati, ["CG-B rifatto B rifatto"]);
    const report = t.stampati[0].segnalazioni;
    assert.deepStrictEqual(report.filter(x => x.codiceGruppo === "a").map(x => x.msg), ["Code GRD-44 Box non ricalcato: Error: spostamento non riuscito"]);
    assert.ok(!t.registro.includes("griglia tolta"));
});

test("un elemento senza cella non si tocca, si conta e la griglia resta", async () => {
    const t = scenaRicalco();
    t.aggiungi("A", null);
    t.aggiungi("B", cella(60, 0));

    await t.griglia.ricalca(t.grigliaInDesign);

    //nemmeno la sua referenza si chiede
    assert.ok(!t.registro.some(r => / A( |$)/.test(r)), t.registro.join(" | "));
    assert.deepStrictEqual(t.finalizzati, ["CG-B rifatto B rifatto"]);
    assert.ok(!t.registro.includes("griglia tolta"));
    assert.strictEqual(t.messaggi[0].stile, "error");
    assert.match(t.messaggi[0].testo, /1 box ricalcati, 1 senza una cella della griglia: la griglia resta sulla pagina/);
});

test("se la mappatura non arriva il ricalco si ferma prima di toccare la pagina", async () => {
    for (const mappe of [undefined, null, { mappa: null }, { mappa: {} }]) {
        const t = scenaRicalco({ mappe: mappe });

        await t.griglia.ricalca(t.grigliaInDesign);

        assert.deepStrictEqual(t.registro, ["domanda", "conteggio"], JSON.stringify(mappe));
        assert.deepStrictEqual(t.stampati, []);
    }
});

test("con Annulla non si mappa niente", async () => {
    const t = scenaRicalco({ risposta: false });

    await t.griglia.ricalca(t.grigliaInDesign);

    assert.deepStrictEqual(t.registro, ["domanda"]);
});

test("attesa e blocco degli eventi si chiudono anche se la fine del ricalco fallisce", async () => {
    const t = scenaRicalco({ stampaFallisce: true });
    t.aggiungi("A", cella(0, 0));

    await t.griglia.ricalca(t.grigliaInDesign);

    assert.deepStrictEqual(t.registro.slice(-3), ["fine caricamento", "scheda occupata false", "eventi occupati false"]);
    assert.ok(t.messaggi.some(m => /^Code GRD-47 /.test(m.testo)), JSON.stringify(t.messaggi));
});

test("la scheda ref aperta sul box ricalcato prende il box rifatto e le sue misure, anche se il box di prima non vale piu'", async () => {
    const refSelected = { item: null, boxOriginalBounds: [0, 0, 10, 10] };
    const t = scenaRicalco({ refSelected });
    t.aggiungi("A", cella(0, 0));
    //la scheda ha un suo riferimento al box, diverso da quello della mappatura, con lo stesso id
    refSelected.item = { id: "A", isValid: true };
    t.aggiungi("B", cella(60, 0));

    await t.griglia.ricalca(t.grigliaInDesign);

    assert.strictEqual(refSelected.item.nome, "A rifatto");
    assert.deepStrictEqual(refSelected.boxOriginalBounds, [1, 2, 3, 4]);
    assert.strictEqual(t.messaggi[0].stile, "success", JSON.stringify(t.messaggi));
});

test("la scheda ref aperta su un altro box non cambia", async () => {
    const altro = { id: "Z", isValid: true };
    const refSelected = { item: altro, boxOriginalBounds: [0, 0, 10, 10] };
    const t = scenaRicalco({ refSelected });
    t.aggiungi("A", cella(0, 0));

    await t.griglia.ricalca(t.grigliaInDesign);

    assert.strictEqual(refSelected.item, altro);
    assert.deepStrictEqual(refSelected.boxOriginalBounds, [0, 0, 10, 10]);
});

test("una referenza che non si legge vale null, e il box si rifa' senza", async () => {
    const t = scenaRicalco({ referenzaFallisce: "A" });
    t.aggiungi("A", cella(0, 0));
    t.aggiungi("B", cella(60, 0));

    await t.griglia.ricalca(t.grigliaInDesign);

    assert.ok(t.registro.includes("rifacimento A 0,0,50,50 senza referenza"), t.registro.join(" | "));
    assert.match(t.messaggi[0].testo, /2 box ricalcati, 1 senza referenza/);
});

/// referenzeDelRicalco con referenzaDelBox finta: risposte(box) dice quando e cosa risponde.
function lettore(risposte, attesa) {
    const stato = { inCorso: 0, massimo: 0, chieste: [] };
    const griglia = oggettoCon(grigliaJs, {
        referenzaDelBox: async (box, ignoraInvalidazione) => {
            assert.strictEqual(ignoraInvalidazione, true);
            stato.chieste.push(box.nome);
            stato.inCorso++;
            stato.massimo = Math.max(stato.massimo, stato.inCorso);
            try {
                return await risposte(box);
            }
            finally {
                stato.inCorso--;
            }
        },
        showLoading: () => { },
        console: { error: () => { } },
        setTimeout: setTimeout,
        clearTimeout: clearTimeout
    }, ["async referenzeDelRicalco"], "ATTESA_REFERENZE_MS: " + attesa + ",\nRICHIESTE_REFERENZE_INSIEME: 6,\n");
    return { griglia, stato };
}

const pausa = (ms) => new Promise(resolve => setTimeout(resolve, ms));

test("le referenze si chiedono al massimo 6 alla volta, e arrivano tutte", async () => {
    const elementi = Array.from({ length: 14 }, (_, i) => ({ ref: { nome: "box" + i }, boxAssegnato: cella(0, i) }));
    const { griglia, stato } = lettore(async (box) => { await pausa(5); return { idRec: box.nome }; }, 5000);

    const referenze = await griglia.referenzeDelRicalco(elementi);

    assert.strictEqual(stato.massimo, 6);
    assert.strictEqual(stato.chieste.length, 14);
    assert.deepStrictEqual(referenze.map(r => r.idRec), elementi.map(e => e.ref.nome));
});

test("l'attesa e' una sola per la pagina: le referenze in ritardo valgono null e non la allungano", async () => {
    const elementi = Array.from({ length: 8 }, (_, i) => ({ ref: { nome: "box" + i }, boxAssegnato: cella(0, i) }));
    //box1 non risponde mai, box3 risponde dopo la scadenza, gli altri subito
    const { griglia, stato } = lettore(async (box) => {
        if (box.nome === "box1") {
            return new Promise(() => { });
        }
        if (box.nome === "box3") {
            await pausa(300);
        }
        return { idRec: box.nome };
    }, 60);

    const inizio = Date.now();
    const referenze = await griglia.referenzeDelRicalco(elementi);

    assert.ok(Date.now() - inizio < 250, "attesa di " + (Date.now() - inizio) + " ms");
    assert.deepStrictEqual(referenze.map(r => r != null ? r.idRec : null), ["box0", null, "box2", null, "box4", "box5", "box6", "box7"]);
    //arrivata tardi, la risposta di box3 non cambia l'elenco gia' restituito
    await pausa(300);
    assert.strictEqual(referenze[3], null);
    assert.ok(stato.chieste.length === 8);
});

test("gli elementi senza cella non chiedono la referenza", async () => {
    const elementi = [{ ref: { nome: "A" }, boxAssegnato: null }, { ref: { nome: "B" }, boxAssegnato: cella(0, 0) }, { ref: { nome: "C" }, boxAssegnato: {} }];
    const { griglia, stato } = lettore(async (box) => ({ idRec: box.nome }), 1000);

    const referenze = await griglia.referenzeDelRicalco(elementi);

    assert.deepStrictEqual(stato.chieste, ["B"]);
    assert.deepStrictEqual(referenze, [null, { idRec: "B" }, null]);
});

test("i limiti stanno nella griglia: 6 richieste insieme e 30 s per pagina", () => {
    assert.match(grigliaJs, /\n    ATTESA_REFERENZE_MS: 30000,\n/);
    assert.match(grigliaJs, /\n    RICHIESTE_REFERENZE_INSIEME: 6,\n/);
});

/* ---- la mappatura sequenziale ---- */

test("mappatura sequenziale: con una cella bloccata ogni elemento prende la cella libera, non la i-esima", async () => {
    const celle = [
        { box: {}, bounds: [0, 0, 1, 1], bloccato: true, associato: false, elementiAssociati: [] },
        { box: {}, bounds: [0, 1, 1, 2], bloccato: false, associato: false, elementiAssociati: [] },
        { box: {}, bounds: [0, 2, 1, 3], bloccato: false, associato: false, elementiAssociati: [] }
    ];
    const elementi = [{ codice: "a", infoDescrizione: "" }, { codice: "b", infoDescrizione: "" }];
    const griglia = oggettoCon(grigliaJs, {
        $: () => ({ prop: () => true }), //toggleMode acceso: sequenziale
        confronti: { mappaturaImpaginato: async () => ({ "3": elementi }) },
        schedaRef: { setBusy: () => { } },
        showLoading: () => { },
        hideLoading: () => { },
        messaggioUtente: (testo) => assert.fail(testo),
        Utility: { sleep: async () => { } },
        console: { log: () => { }, error: (e) => assert.fail(String(e)) }
    }, ["async ricalcaConteggio"]);
    griglia.mappaturaGriglia = () => celle;
    griglia.getChildBoxByLabel = () => null;
    griglia.compilaGriglia = async () => { };

    const mappe = await griglia.ricalcaConteggio({ isValid: true, parentPage: { name: "3" } });

    assert.strictEqual(mappe.mappa["3"][0].boxAssegnato, celle[1]);
    assert.strictEqual(mappe.mappa["3"][1].boxAssegnato, celle[2]);
});

/* ---- rifaiBoxConIlSuoBollino senza referenza ---- */

test("senza referenza il bollino tiene anche le segnalazioni del record, e non le ricalcola", async () => {
    const aggiunte = [];
    const registro = [];
    const bollino = [
        { g: "warning", c: "FEX-01", t: "Code FEX-01 parziale", v: { fotoExtraParziale: "BIO" } },
        { g: "warning", c: "NCT-01", t: "Code NCT-01 note" },
        { g: "error", c: "CSF-013", t: "Code CSF-013 tocca" }
    ];
    const ambiente = {
        pluginMiddleware: { getSegnalazioniPersonalizzate: () => [{ campo: "note_category", codice: "NCT-01" }] },
        etichettaSegnalazioni: require('../../plugin/segnalazioni/etichetta'),
        Segnalazioni: { leggiDalBox: () => bollino.slice(), togliDalBox: (b) => { registro.push("bollino tolto"); return b; } },
        SchermataSegnalazioni: { disattivate: () => false },
        FotoExtraGruppo: { CODICE_SEGNALAZIONE: "FEX-01", parzialiDelBox: () => assert.fail("senza referenza non si ricalcola") },
        segnalazioniPersonalizzateDelRecord: () => assert.fail("senza referenza non si ricalcola"),
        //IST-589: il modello del box non si trova, e il rifacimento lavora su tutti gli elementi.
        docInLavorazione: null,
        etichetteDelModelloDelBox: () => null,
        callAllOperationFixBox: async (b) => { registro.push("rifacimento"); return b; },
        addSegnalazione: (msg, tipo, p, a, i, k, verifica) => aggiunte.push({ msg, tipo, verifica }),
        segnalazioniBoxImpaginato: [],
        console: { error: (e) => assert.fail(String(e)) }
    };
    const nomi = Object.keys(ambiente);
    const rifai = new Function(...nomi,
        corpoDi("function segnalazioniDaTenereNelBollino(") + "\n" + corpoDi("async function rifaiBoxConIlSuoBollino(") +
        "\nreturn rifaiBoxConIlSuoBollino;")(...nomi.map(n => ambiente[n]));

    const box = {};
    assert.strictEqual(await rifai(box, [0, 0, 1, 1], null), box);

    assert.deepStrictEqual(registro, ["bollino tolto", "rifacimento"]);
    assert.deepStrictEqual(aggiunte, [
        { msg: "Code FEX-01 parziale", tipo: "warning", verifica: { fotoExtraParziale: "BIO" } },
        { msg: "Code NCT-01 note", tipo: "warning", verifica: undefined }
    ]);
});

test("se il rifacimento si ferma, le segnalazioni da tenere tornano comunque fra quelle del box", async () => {
    const aggiunte = [];
    const ambiente = {
        pluginMiddleware: { getSegnalazioniPersonalizzate: () => [] },
        etichettaSegnalazioni: require('../../plugin/segnalazioni/etichetta'),
        Segnalazioni: { leggiDalBox: () => [{ g: "warning", c: "FNF-01", t: "Code FNF-01 foto" }], togliDalBox: (b) => b },
        SchermataSegnalazioni: { disattivate: () => false },
        FotoExtraGruppo: { CODICE_SEGNALAZIONE: "FEX-01" },
        segnalazioniPersonalizzateDelRecord: () => { },
        docInLavorazione: null,
        etichetteDelModelloDelBox: () => null,
        callAllOperationFixBox: async () => { throw new Error("rifacimento non riuscito"); },
        addSegnalazione: (msg) => aggiunte.push(msg),
        segnalazioniBoxImpaginato: [],
        console: { error: (e) => assert.fail(String(e)) }
    };
    const nomi = Object.keys(ambiente);
    const rifai = new Function(...nomi,
        corpoDi("function segnalazioniDaTenereNelBollino(") + "\n" + corpoDi("async function rifaiBoxConIlSuoBollino(") +
        "\nreturn rifaiBoxConIlSuoBollino;")(...nomi.map(n => ambiente[n]));

    await assert.rejects(rifai({}, [0, 0, 1, 1], { idRec: 1 }), /rifacimento non riuscito/);
    assert.deepStrictEqual(aggiunte, ["Code FNF-01 foto"]);
});

/* ---- schedaRef: la risposta illeggibile ---- */

test("SRF-06: se la risposta della scheda non si legge, chi la aspetta riceve l'errore", () => {
    let richiesta = null;
    class XMLHttpRequestClientFinto {
        constructor() { richiesta = this; }
        send() { }
    }
    const messaggi = [];
    const scheda = oggettoCon(schedaRefJs, {
        XMLHttpRequestClient: XMLHttpRequestClientFinto,
        messaggioUtente: (testo) => messaggi.push(testo),
        FormData: class { append() { } },
        DnaBox: { idValido: (v) => v },
        idKitLavorazione: 1,
        console: { warn: () => { }, error: () => { } }
    }, ["getSchedaRef"]);
    scheda.isInvalidated = false;
    const risposte = [];

    scheda.getSchedaRef("6322946", (errore, dati) => risposte.push({ errore, dati }));
    return richiesta.onload("{ non e' json", false).then(() => {
        assert.strictEqual(risposte.length, 1);
        assert.ok(risposte[0].errore != null);
        assert.strictEqual(risposte[0].dati, null);
        assert.ok(messaggi.some(m => /^Code SRF-06 /.test(m)));
    });
});
