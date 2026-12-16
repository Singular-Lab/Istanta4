/*
 * TASK-c228b38b: un'ancora statica del CssFramework puo' dichiarare gli elementi a cui si applica.
 *
 * Nei box del format nuovo di Edro21 i campi di Campi_DX vanno col bordo destro sul lato destro del
 * box, mentre rect_prezzi resta dove lo mette la sua regola. Un'ancora spostava tutti gli elementi
 * della regola e valeva solo la prima con le condizioni vere: non c'era modo di allineare a destra
 * tutti tranne uno. Ora l'ancora ha "elementi" (vuoto = tutti):
 * - delle ancore senza elenco vale la prima, come prima;
 * - quelle con elenco si valutano tutte, in ordine, e spostano solo i loro elementi;
 * - su un asse un elemento gia' posizionato da un'ancora precedente non si ritocca;
 * - la traccia della base, sull'asse di un'ancora con elenco, sposta da soli i due blocchi.
 * Con l'occasione, dalla revisione del task: lo spostamento non passa piu' da un'ancora all'altra,
 * il minimo parte dal primo elemento valido, gli esiti delle ancore di follow si accumulano e il
 * ripiego "middle" usa il centro dell'elemento.
 *
 * CssFramework.js fa require('indesign'): si carica con un indesign vuoto; Utility e messaggioUtente
 * sono globali del Plugin e qui se ne danno di finti.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");

const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    if (richiesta === "indesign") {
        return {};
    }
    return caricaOriginale.apply(this, arguments);
};
let CssFramework;
try {
    CssFramework = require("../../plugin/CssFramework.js");
}
finally {
    Module._load = caricaOriginale;
}

const messaggi = [];
global.messaggioUtente = (testo) => messaggi.push(testo);
global.Utility = { parseLabel: (l) => String(l == null ? "" : l).split("$")[0] };

//Un oggetto InDesign finto: bounds [alto, sinistra, basso, destra], assegnabili e spostabili.
let prossimoId = 1;
function oggetto(label, bounds) {
    let misure = [...bounds];
    return {
        id: prossimoId++,
        label: label,
        isValid: true,
        get geometricBounds() { return [...misure]; },
        set geometricBounds(b) { misure = [...b]; },
        move(_, [dx, dy]) { misure = [misure[0] + dy, misure[1] + dx, misure[2] + dy, misure[3] + dx]; }
    };
}

//I livelli come li prepara AllineamentoInternoGruppo: un livello per elemento, label parsata.
function livelli(...oggetti) {
    return oggetti.map(o => ({ livelloEliminato: false, elementi: [{ label: o.label, item: o, eliminato: false }] }));
}

const vicino = (a, b) => Math.abs(a - b) < 1e-9;
const larghezza = b => b[3] - b[1];
const altezza = b => b[2] - b[0];

const X_DESTRA = (distance, applyToSingleLevels, elementi) => ({
    elementi: elementi,
    xAnchor: { distance: distance, applyToSingleLevels: applyToSingleLevels, allineaAlLato: 1, allineaLato: 1 },
    yAnchor: null, listSetCondizioni: null
});
const Y_BASSO = (distance) => ({
    xAnchor: null,
    yAnchor: { distance: distance, applyToSingleLevels: false, allineaAlLato: 1, allineaLato: 1 },
    listSetCondizioni: null
});

function segui(box, gruppo, ancore, riusciti = { x: false, y: false }) {
    return CssFramework.followStaticAnchor(box, gruppo, ancore, {}, {}, riusciti);
}

/* ---- le regole vere di Campi_DX nei box del format nuovo ---- */

function kitDelVolantino() {
    const file = path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json");
    const css = JSON.parse(fs.readFileSync(file, "utf8"));
    return css.dbRidimensionamentiAllineamenti.modificheCssPerKit.filter(k => JSON.stringify(k.kit.kitTipoLavorazioniValide) === "[1]" && !(k.kit.canaliValidi || []).includes("BY"));
}

function campiDx(kit, box) {
    const voce = kit.operazioniPerBox.find(o => JSON.stringify(o.nomiBox) === JSON.stringify([box]));
    return voce.allineamenti.find(a => a.nomeGruppo === "Campi_DX");
}

//La forma del dato (le due ancore di Campi_DX nei sei box) la verifica Box101CssFrameworkEdro21Tests;
//qui il comportamento delle regole vere del BOX101.

for (const [nome, boxBounds] of [["della misura del modello", [0, 0, 70, 66.75]], ["piu' largo del modello", [0, 0, 70, 100]]]) {
    test("BOX101 " + nome + ": i campi vanno sul lato destro, rect_prezzi non si sposta in orizzontale", () => {
        const regola = campiDx(kitDelVolantino()[1], "BOX101");
        const box = { geometricBounds: boxBounds };
        const rect = oggetto("rect_prezzi", [50, 40, 68, 64.75]);
        const titolari = oggetto("LBL_Titolari", [45, 30, 52, 60]);
        const kgl = oggetto("campo_offerta_KgL_sconto", [40, 35, 45, 62]);
        const descrizione = oggetto("descrizione", [20, 20, 40, 55]);
        const prima = [rect, titolari, kgl, descrizione].map(o => o.geometricBounds);

        const assi = segui(box, livelli(rect, titolari, kgl, descrizione), regola.staticAnchor);

        assert.deepStrictEqual(assi, { x: true, y: true });
        //Y: tutti scendono insieme, del minimo, cioe' finche' rect_prezzi arriva al fondo a 2.801%.
        assert.ok(vicino(rect.geometricBounds[2], 70 - 70 * 2.801 / 100));
        const discesa = rect.geometricBounds[0] - prima[0][0];
        [rect, titolari, kgl, descrizione].forEach((o, i) => {
            assert.ok(vicino(o.geometricBounds[0] - prima[i][0], discesa), o.label);
            assert.ok(vicino(altezza(o.geometricBounds), altezza(prima[i])), o.label);
            assert.ok(vicino(larghezza(o.geometricBounds), larghezza(prima[i])), o.label);
        });
        //X: rect_prezzi fermo, riga al kg e descrizione col bordo destro sul lato destro del box.
        //TASK-a3a77904: LBL_Titolari al 5,993% della larghezza dal lato destro, 4 mm nella meccanica base.
        assert.strictEqual(rect.geometricBounds[1], 40);
        assert.strictEqual(rect.geometricBounds[3], 64.75);
        for (const o of [kgl, descrizione]) {
            assert.ok(vicino(o.geometricBounds[3], boxBounds[3]), o.label);
        }
        const larghezzaBox = boxBounds[3] - boxBounds[1];
        assert.ok(vicino(titolari.geometricBounds[3], boxBounds[3] - larghezzaBox * 5.993 / 100), "LBL_Titolari " + titolari.geometricBounds[3]);
        if (larghezzaBox === 66.75) {
            assert.ok(Math.abs(boxBounds[3] - titolari.geometricBounds[3] - 4) < 0.001, "4 mm nella meccanica base");
        }
    });
}

//TASK-a1c54e12: nel BOX114 LBL_Titolari sta a 2 mm dal lato destro sulla sua meccanica base, larga 53,4 mm (3,745%).
for (const kit of kitDelVolantino()) {
    test("BOX114 della misura del modello: LBL_Titolari a 2 mm dal lato destro, riga al kg e descrizione sul bordo", () => {
        const regola = campiDx(kit, "BOX114");
        const box = { geometricBounds: [0, 0, 51, 53.4] };
        const rect = oggetto("rect_prezzi", [30, 30, 45, 51]);
        const titolari = oggetto("LBL_Titolari", [26, 25, 32, 48]);
        const kgl = oggetto("campo_offerta_KgL_sconto", [22, 28, 26, 50]);
        const descrizione = oggetto("descrizione", [10, 20, 22, 45]);

        segui(box, livelli(rect, titolari, kgl, descrizione), regola.staticAnchor);

        assert.ok(Math.abs(53.4 - titolari.geometricBounds[3] - 2) < 0.001, "LBL_Titolari " + titolari.geometricBounds[3]);
        for (const o of [kgl, descrizione]) {
            assert.ok(vicino(o.geometricBounds[3], 53.4), o.label);
        }
        assert.strictEqual(rect.geometricBounds[3], 51, "rect_prezzi non si sposta in orizzontale");
    });
}

/* ---- la semantica dell'elenco ---- */

test("senza applicazione per livello gli elementi dell'elenco si spostano insieme, anche se il primo livello e' escluso", () => {
    const box = { geometricBounds: [0, 0, 100, 100] };
    const a = oggetto("rect_prezzi", [80, 10, 90, 30]);
    const b = oggetto("titolo", [60, 50, 70, 90]);
    const c = oggetto("descrizione", [40, 40, 55, 80]);

    segui(box, livelli(a, b, c), [X_DESTRA("0", false, ["titolo", "descrizione"])]);

    //Il minimo dei due e' quello di b (10): prima il minimo partiva da a, escluso, e restava 0.
    assert.deepStrictEqual(a.geometricBounds, [80, 10, 90, 30]);
    assert.deepStrictEqual(b.geometricBounds, [60, 60, 70, 100]);
    assert.deepStrictEqual(c.geometricBounds, [40, 50, 55, 90]);
});

test("l'elenco riconosce le etichette con * e con il $ come i livelli", () => {
    const box = { geometricBounds: [0, 0, 100, 100] };
    const logo = oggetto("foto_extra$Logo_BDP$tipo_3", [10, 10, 20, 20]);
    const altro = oggetto("descrizione", [30, 10, 40, 20]);
    const gruppo = [{ livelloEliminato: false, elementi: [{ item: logo }, { label: "descrizione", item: altro }] }];

    segui(box, gruppo, [X_DESTRA("0", true, ["foto_extra*"])]);

    assert.deepStrictEqual(logo.geometricBounds, [10, 90, 20, 100]);
    assert.deepStrictEqual(altro.geometricBounds, [30, 10, 40, 20]);
});

test("delle ancore senza elenco si applica solo la prima con le condizioni vere, come prima", () => {
    const box = { geometricBounds: [0, 0, 100, 100] };
    const a = oggetto("a", [10, 10, 20, 20]);

    segui(box, livelli(a), [Y_BASSO("0"), X_DESTRA("0", false, undefined)]);
    assert.deepStrictEqual(a.geometricBounds, [90, 10, 100, 20]);

    const b = oggetto("b", [10, 10, 20, 20]);
    segui(box, livelli(b), [X_DESTRA("0", false, [])]);
    assert.deepStrictEqual(b.geometricBounds, [10, 90, 20, 100], "elenco vuoto = tutti");
});

test("un elenco che non trova nessun elemento non sposta niente e le altre ancore si applicano", () => {
    const box = { geometricBounds: [0, 0, 100, 100] };
    const a = oggetto("a", [10, 10, 20, 20]);

    const assi = segui(box, livelli(a), [X_DESTRA("0", false, ["non_c_e"]), Y_BASSO("0")]);

    assert.deepStrictEqual(a.geometricBounds, [90, 10, 100, 20]);
    assert.deepStrictEqual(assi, { x: true, y: true });
    assert.deepStrictEqual(assi.itemPerAsse, { x: [], y: null });
});

test("su un asse un elemento gia' posizionato da un'ancora precedente non si ritocca", () => {
    const box = { geometricBounds: [0, 0, 100, 100] };
    const a = oggetto("a", [10, 10, 20, 20]);
    const b = oggetto("b", [30, 10, 40, 30]);

    //Prima a a 5 mm da destra, poi tutti a 0: b va a 0, a resta a 5.
    segui(box, livelli(a, b), [X_DESTRA("5", true, ["a"]), X_DESTRA("0", true, undefined)]);

    assert.deepStrictEqual(a.geometricBounds, [10, 85, 20, 95]);
    assert.deepStrictEqual(b.geometricBounds, [30, 80, 40, 100]);
});

test("lo spostamento di un'ancora non passa alla successiva", () => {
    const box = { geometricBounds: [0, 0, 100, 100] };
    const a = oggetto("a", [10, 10, 20, 20]);
    const b = oggetto("b", [30, 10, 40, 20]);

    //La prima ancora sposta a in blocco (senza per livello); la seconda solo b in basso.
    segui(box, livelli(a, b), [X_DESTRA("0", false, ["a"]), { elementi: ["b"], xAnchor: null, yAnchor: { distance: "0", applyToSingleLevels: false, allineaAlLato: 1, allineaLato: 1 }, listSetCondizioni: null }]);

    assert.deepStrictEqual(a.geometricBounds, [10, 90, 20, 100]);
    assert.deepStrictEqual(b.geometricBounds, [90, 10, 100, 20], "b non riceve lo spostamento in x di a");
});

test("un asse gia' allineato dall'aggancio non si tocca, e gli elementi per asse lo dicono", () => {
    const box = { geometricBounds: [0, 0, 100, 100] };
    const a = oggetto("a", [10, 10, 20, 20]);

    const assi = segui(box, livelli(a), [X_DESTRA("0", true, ["a"])], { x: true, y: false });

    assert.deepStrictEqual(a.geometricBounds, [10, 10, 20, 20]);
    assert.deepStrictEqual(assi, { x: true, y: false });
    assert.strictEqual(assi.itemPerAsse, undefined);
});

test("le distanze: percentuale della misura del box, mm, vuota o numero", () => {
    assert.strictEqual(CssFramework.distanzaAncoraStatica("10%", 200, "x"), 20);
    assert.strictEqual(CssFramework.distanzaAncoraStatica("2,5", 200, "x"), 2.5);
    assert.strictEqual(CssFramework.distanzaAncoraStatica("", 200, "y"), 0);
    assert.strictEqual(CssFramework.distanzaAncoraStatica(null, 200, "y"), 0);
    assert.strictEqual(CssFramework.distanzaAncoraStatica(3, 200, "y"), 3);
    messaggi.length = 0;
    assert.strictEqual(CssFramework.distanzaAncoraStatica("abc", 200, "x"), 0);
    assert.match(messaggi[0], /^Code CSF-12/);
});

test("il ripiego del lato non riconosciuto al centro usa il centro dell'elemento", () => {
    messaggi.length = 0;
    //box da 0 a 100: centro 50; elemento da 10 a 30, centro 20.
    const spostamento = CssFramework.spostamentoVersoIlBox([0, 0, 100, 100], [0, 10, 10, 30], 0, 2, 7, "x");
    assert.strictEqual(spostamento, 30);
    assert.match(messaggi[0], /^Code CSF-10 Attenzione: allineamento .* eseguito come middle/);
});

/* ---- la traccia della base ---- */

test("latiTracciaBase: i lati dall'ancora senza elenco, quelli dell'elenco a parte", () => {
    const lati = CssFramework.latiTracciaBase([Y_BASSO("0"), X_DESTRA("0", true, ["descrizione"])], { x: false, y: false });

    //enumerabili come prima: l'asse x senza ancora senza elenco evita tutti e due i lati
    assert.deepStrictEqual(lati, { x: { inizio: true, fine: true }, y: { inizio: false, fine: true } });
    assert.deepStrictEqual(lati.elenchi, { x: { etichette: ["descrizione"], lati: { inizio: false, fine: true } } });

    const senza = CssFramework.latiTracciaBase([Y_BASSO("0")], { x: false, y: false });
    assert.strictEqual(senza.elenchi, undefined);
});

test("fixCollisioneTracciaBase: sull'asse dell'elenco i due blocchi rientrano ciascuno da solo", () => {
    //La base: da 0 a 100 nei due assi, traccia di 2 pt al centro, quindi 1 pt dentro.
    const base = { isValid: true, strokeWeight: 2, strokeAlignment: "CENTER_ALIGNMENT", geometricBounds: [0, 0, 100, 100] };
    const precedente = global.Utility;
    global.Utility = { getFieldByLabel: () => base, parseLabel: precedente.parseLabel };
    try {
        const inset = CssFramework.insetTracciaBase(base);
        assert.ok(inset > 0);
        const rect = oggetto("rect_prezzi", [80, 60, 95, 97]);
        const descrizione = oggetto("descrizione", [50, 50, 70, 100]);
        const gruppo = livelli(rect, descrizione);
        const lati = CssFramework.latiTracciaBase([Y_BASSO("0"), X_DESTRA("0", true, ["descrizione"])], { x: false, y: false });

        CssFramework.fixCollisioneTracciaBase({}, gruppo, { useTextBounds: false, distance: 0 }, lati);

        //la descrizione sulla traccia a destra rientra; rect_prezzi, che non la tocca, resta
        assert.ok(vicino(descrizione.geometricBounds[3], 100 - inset));
        assert.deepStrictEqual(rect.geometricBounds, [80, 60, 95, 97]);
    }
    finally {
        global.Utility = precedente;
    }
});

/* ---- le segnalazioni di spostamento in griglia ---- */

test("una CSF-008 sull'asse x si scarta solo per gli elementi che l'ancora con elenco ha posizionato", () => {
    const rect = oggetto("rect_prezzi", [0, 0, 1, 1]);
    const descrizione = oggetto("descrizione", [0, 0, 1, 1]);
    const prima = CssFramework.spostamentiGrigliaPendenti;
    CssFramework.spostamentiGrigliaPendenti = {
        spostamenti: [
            { itemKey: String(rect.id), direzione: "verso sinistra", label: "rect_prezzi" },
            { itemKey: String(descrizione.id), direzione: "verso sinistra", label: "descrizione" }
        ]
    };
    try {
        const assi = { x: true, y: true };
        Object.defineProperty(assi, "itemPerAsse", { value: { x: [descrizione], y: null }, enumerable: false });

        CssFramework.scartaSpostamentiRicollocati([{ item: rect }, { item: descrizione }], assi, "Campi_DX");

        assert.deepStrictEqual(CssFramework.spostamentiGrigliaPendenti.spostamenti.map(s => s.label), ["rect_prezzi"]);
    }
    finally {
        CssFramework.spostamentiGrigliaPendenti = prima;
    }
});

/* ---- le ancore di follow ---- */

test("ancore di follow: un'ancora solo Y dopo un'ancora X non fa risultare libero l'asse x", () => {
    const seguito = oggetto("rect_prezzi", [0, 0, 10, 10]);
    const mappa = { rect_prezzi: { item: seguito, eliminato: false } };
    const finto = Object.create(CssFramework);
    const chiamate = [];
    finto.followGroup = (gruppoSeguito, gruppo, ancora, direzione) => {
        chiamate.push(direzione);
        return ancora != null;
    };
    const ancore = [
        { nomiGruppiSeguiti: ["rect_prezzi"], xAnchor: { distance: -1, allineaAlLato: 0, allineaLato: 1 }, yAnchor: null, priority: 0, listSetCondizioni: null },
        { nomiGruppiSeguiti: ["rect_prezzi"], xAnchor: null, yAnchor: { distance: 0, allineaAlLato: 0, allineaLato: 1 }, priority: 0, listSetCondizioni: null }
    ];
    const log = console.log;
    console.log = () => { };
    try {
        const esito = CssFramework.FollowAnchorGruppo.call(finto, mappa, livelli(oggetto("descrizione", [0, 0, 1, 1])), ancore, null, null, null, null, {}, {}, false);
        assert.deepStrictEqual(esito, { x: true, y: true });
        assert.deepStrictEqual(chiamate, ["x", "y", "x", "y"]);
    }
    finally {
        console.log = log;
    }
});
