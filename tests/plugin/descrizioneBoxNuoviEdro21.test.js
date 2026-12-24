/*
 * TASK-15145953: nei box del format nuovo di Edro21 descrizione e campo_offerta_KgL_sconto si provano
 * insieme in basso, 1 mm a sinistra di rect_prezzi, con la logica del vecchio fix foto; nel BOX104 vale
 * il maggiore fra 1 mm da rect_prezzi e 0,5 mm dal testo di LBL_quantitativi.
 *
 * Due opzioni generali del motore nascono qui:
 * - soloVerso sull'asse di un'ancora di follow: l'ancora sposta il gruppo solo in quel verso, cosi' fra
 *   due ancore vale la piu' lontana (CssFramework.followGroup, versoNonConsentito);
 * - stringiTesti nell'evita traccia: prima di spostare il gruppo, le caselle di testo che superano la
 *   traccia a sinistra o a destra si stringono, se il loro testo finisce gia' dentro il limite: gli a
 *   capo non cambiano (CssFramework.stringiTestiDentroLaTraccia).
 *
 * CssFramework.js fa require('indesign'): si carica con un indesign vuoto; Utility e messaggioUtente sono
 * globali del Plugin e qui se ne danno di finti.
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

global.messaggioUtente = () => { };
global.Utility = { parseLabel: (l) => String(l == null ? "" : l).split("$")[0] };

const vicino = (a, b) => Math.abs(a - b) < 1e-6;

//Un oggetto InDesign finto: bounds [alto, sinistra, basso, destra], assegnabili e spostabili.
function oggetto(label, bounds) {
    let misure = [...bounds];
    return {
        label: label,
        isValid: true,
        get geometricBounds() { return [...misure]; },
        set geometricBounds(b) { misure = [...b]; },
        move(_, [dx, dy]) { misure = [misure[0] + dy, misure[1] + dx, misure[2] + dy, misure[3] + dx]; }
    };
}

//Una casella di testo finta: le righe vanno da inizio a fine in orizzontale (assolute) e non si
//spostano con la casella; va in overflow se diventa piu' stretta di minimo.
class TextFrame {
    constructor(label, bounds, righe, minimo = 0) {
        this.label = label;
        this.isValid = true;
        this.rotationAngle = 0;
        this.absoluteRotationAngle = 0;
        this.misure = [...bounds];
        this.righe = righe;
        this.minimo = minimo;
        this.textFramePreferences = { insetSpacing: [0, 0, 0, 0] };
        const me = this;
        this.properties = { get overflows() { return me.misure[3] - me.misure[1] < me.minimo; } };
    }
    get geometricBounds() { return [...this.misure]; }
    set geometricBounds(b) { this.misure = [...b]; }
    get lines() {
        const righe = this.righe.map(r => ({ horizontalOffset: r[0], endHorizontalOffset: r[1] }));
        return { everyItem: () => ({ getElements: () => righe }) };
    }
    move(_, [dx, dy]) { this.misure = [this.misure[0] + dy, this.misure[1] + dx, this.misure[2] + dy, this.misure[3] + dx]; }
}

function blocco(...oggetti) {
    return [{ livelloEliminato: false, elementi: oggetti.map(o => ({ label: o.label, item: o, eliminato: false })) }];
}

//L'ancora x che mette il lato destro del gruppo a sinistra del lato sinistro del seguito.
const aSinistraDi = (distance, soloVerso) => {
    const ancora = { distance: distance, distancePercentuale: null, stopOnCollision: false, applyToSingleLevels: false, allineaAlLato: 0, allineaLato: 1 };
    if (soloVerso !== undefined) {
        ancora.soloVerso = soloVerso;
    }
    return ancora;
};

function segui(seguito, gruppo, ancora) {
    const log = console.log;
    console.log = () => { };
    try {
        return CssFramework.followGroup([{ item: seguito }], gruppo, ancora, "x", false, false);
    }
    finally {
        console.log = log;
    }
}

/* ---- soloVerso ---- */

test("senza soloVerso l'ancora sposta il gruppo in qualunque verso, come prima", () => {
    const descrizione = oggetto("descrizione", [50, 30, 60, 50]);
    assert.strictEqual(segui(oggetto("rect_prezzi", [40, 60, 70, 80]), blocco(descrizione), aSinistraDi(-1)), true);
    assert.ok(vicino(descrizione.geometricBounds[3], 59));
});

test("con soloVerso 0 l'ancora non sposta verso destra, e verso sinistra si'", () => {
    const descrizione = oggetto("descrizione", [50, 30, 60, 50]);
    assert.strictEqual(segui(oggetto("rect_prezzi", [40, 60, 70, 80]), blocco(descrizione), aSinistraDi(-1, 0)), false);
    assert.deepStrictEqual(descrizione.geometricBounds, [50, 30, 60, 50]);

    assert.strictEqual(segui(oggetto("rect_prezzi", [40, 40, 70, 80]), blocco(descrizione), aSinistraDi(-1, 0)), true);
    assert.ok(vicino(descrizione.geometricBounds[3], 39));
});

test("con soloVerso 1 l'ancora sposta solo verso destra", () => {
    const descrizione = oggetto("descrizione", [50, 30, 60, 50]);
    assert.strictEqual(segui(oggetto("rect_prezzi", [40, 40, 70, 80]), blocco(descrizione), aSinistraDi(-1, 1)), false);
    assert.deepStrictEqual(descrizione.geometricBounds, [50, 30, 60, 50]);
    assert.strictEqual(segui(oggetto("rect_prezzi", [40, 60, 70, 80]), blocco(descrizione), aSinistraDi(-1, 1)), true);
    assert.ok(vicino(descrizione.geometricBounds[3], 59));
});

test("BOX104: prima LBL_quantitativi a -0,5, poi rect_prezzi a -1 solo verso sinistra: vale la piu' lontana", () => {
    //La fascia comincia piu' a sinistra del prezzo: resta mezzo millimetro prima della fascia.
    let descrizione = oggetto("descrizione", [50, 10, 60, 30]);
    let kgl = oggetto("campo_offerta_KgL_sconto", [60, 15, 64, 30]);
    segui(oggetto("LBL_quantitativi", [64, 40, 70, 90]), blocco(descrizione, kgl), aSinistraDi(-0.5));
    segui(oggetto("rect_prezzi", [40, 60, 64, 90]), blocco(descrizione, kgl), aSinistraDi(-1, 0));
    assert.ok(vicino(descrizione.geometricBounds[3], 39.5));
    assert.ok(vicino(kgl.geometricBounds[3], 39.5), "il blocco si sposta insieme");

    //Il prezzo comincia piu' a sinistra: un millimetro prima del prezzo.
    descrizione = oggetto("descrizione", [50, 10, 60, 30]);
    kgl = oggetto("campo_offerta_KgL_sconto", [60, 15, 64, 30]);
    segui(oggetto("LBL_quantitativi", [64, 70, 70, 90]), blocco(descrizione, kgl), aSinistraDi(-0.5));
    segui(oggetto("rect_prezzi", [40, 60, 64, 90]), blocco(descrizione, kgl), aSinistraDi(-1, 0));
    assert.ok(vicino(descrizione.geometricBounds[3], 59));
    assert.ok(vicino(kgl.geometricBounds[3], 59));
});

test("versoNonConsentito: lo 0 conta, valori diversi da 0 e 1 non limitano", () => {
    const verso = (delta) => [{ boundsPrima: [0, 10, 0, 20], boundsPostSpostamento: [0, 10 + delta, 0, 20 + delta] }];
    assert.strictEqual(CssFramework.versoNonConsentito(0, verso(5), "x"), true);
    assert.strictEqual(CssFramework.versoNonConsentito(0, verso(-5), "x"), false);
    assert.strictEqual(CssFramework.versoNonConsentito(1, verso(-5), "x"), true);
    assert.strictEqual(CssFramework.versoNonConsentito(undefined, verso(5), "x"), false);
    assert.strictEqual(CssFramework.versoNonConsentito(null, verso(5), "x"), false);
    assert.strictEqual(CssFramework.versoNonConsentito("0", verso(5), "x"), false);
});

/* ---- stringiTesti ---- */

function conBase(prova) {
    //La base da 0 a 100 nei due assi, traccia di 2 pt al centro: 1 pt dentro la base.
    const base = { isValid: true, strokeWeight: 2, strokeAlignment: "CENTER_ALIGNMENT", geometricBounds: [0, 0, 100, 100] };
    const prima = global.Utility;
    global.Utility = { parseLabel: prima.parseLabel, getFieldByLabel: () => base };
    try {
        prova(CssFramework.insetTracciaBase(base));
    }
    finally {
        global.Utility = prima;
    }
}

const IMPOSTAZIONI = { evitaTracciaBase: true, useTextBounds: false, distance: 0 };

test("stringiTesti: la casella che supera la traccia a sinistra col testo dentro si stringe e il blocco non si sposta", () => {
    conBase((inset) => {
        //Testo allineato a destra: le righe cominciano a 10, la casella a -5.
        const descrizione = new TextFrame("descrizione", [70, -5, 90, 40], [[10, 40], [20, 40]]);
        const kgl = new TextFrame("campo_offerta_KgL_sconto", [90, 20, 95, 40], [[25, 40]]);

        CssFramework.fixCollisioneTracciaBase({}, blocco(descrizione, kgl), { ...IMPOSTAZIONI, stringiTesti: true }, CssFramework.latiTracciaBaseTutti());

        assert.ok(vicino(descrizione.geometricBounds[1], inset), "il lato sinistro al limite della traccia");
        assert.strictEqual(descrizione.geometricBounds[3], 40, "il lato destro resta 1 mm prima del prezzo");
        assert.deepStrictEqual(kgl.geometricBounds, [90, 20, 95, 40]);
    });
});

test("stringiTesti: se una riga comincia oltre il limite la casella non si stringe e il blocco si sposta, come prima", () => {
    conBase((inset) => {
        const descrizione = new TextFrame("descrizione", [70, -5, 90, 40], [[-3, 40]]);
        const kgl = new TextFrame("campo_offerta_KgL_sconto", [90, 20, 95, 40], [[25, 40]]);

        CssFramework.fixCollisioneTracciaBase({}, blocco(descrizione, kgl), { ...IMPOSTAZIONI, stringiTesti: true }, CssFramework.latiTracciaBaseTutti());

        assert.ok(vicino(descrizione.geometricBounds[3] - descrizione.geometricBounds[1], 45), "la casella e' intera");
        assert.ok(vicino(descrizione.geometricBounds[1], inset), "il blocco rientra spostandosi");
        assert.ok(vicino(kgl.geometricBounds[1], 25 + inset), "insieme al KgL");
    });
});

test("stringiTesti: una casella che stretta andrebbe in overflow torna com'era", () => {
    conBase((inset) => {
        const descrizione = new TextFrame("descrizione", [70, -5, 90, 40], [[10, 40]], 44);

        CssFramework.fixCollisioneTracciaBase({}, blocco(descrizione), { ...IMPOSTAZIONI, stringiTesti: true }, CssFramework.latiTracciaBaseTutti());

        assert.ok(vicino(descrizione.geometricBounds[3] - descrizione.geometricBounds[1], 45));
        assert.ok(vicino(descrizione.geometricBounds[1], inset));
    });
});

test("senza stringiTesti il blocco si sposta tutto, come prima", () => {
    conBase((inset) => {
        const descrizione = new TextFrame("descrizione", [70, -5, 90, 40], [[10, 40]]);

        CssFramework.fixCollisioneTracciaBase({}, blocco(descrizione), IMPOSTAZIONI, CssFramework.latiTracciaBaseTutti());

        assert.ok(vicino(descrizione.geometricBounds[3] - descrizione.geometricBounds[1], 45));
        assert.ok(vicino(descrizione.geometricBounds[1], inset));
    });
});

test("stringiTesti non tocca le caselle ruotate", () => {
    conBase(() => {
        const descrizione = new TextFrame("descrizione", [70, -5, 90, 40], [[10, 40]]);
        descrizione.rotationAngle = 5;
        assert.strictEqual(CssFramework.stringiTestiDentroLaTraccia([descrizione], [1, 1, 99, 99], CssFramework.latiTracciaBaseTutti()), false);
        assert.deepStrictEqual(descrizione.geometricBounds, [70, -5, 90, 40]);
    });
});

/* ---- le regole vere di Edro21 ---- */

const css = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json"), "utf8"));
const kitVolantino = css.dbRidimensionamentiAllineamenti.modificheCssPerKit.filter(k => JSON.stringify(k.kit.kitTipoLavorazioniValide) === "[1]" && !(k.kit.canaliValidi || []).includes("BY"));
const regolaInBasso = (kit, box) => kit.operazioniPerBox.find(o => JSON.stringify(o.nomiBox) === JSON.stringify([box]))
    .allineamenti.find(a => a.nomeGruppo === "descrizioneInBasso");

test("nei box nuovi con lo spostamento descrizione e riga al kg vanno insieme, 1 mm prima di rect_prezzi, stringendo i testi", () => {
    assert.strictEqual(kitVolantino.length, 2);
    for (const kit of kitVolantino) {
        for (const box of ["BOX101", "BOX104", "BOX107", "BOX115"]) {
            const regola = regolaInBasso(kit, box);
            assert.strictEqual(regola.fase, "descrizioneInBasso", box);
            assert.deepStrictEqual(regola.gruppoEtichette, ["campo_offerta_KgL_sconto", "descrizione"], box);
            assert.strictEqual(regola.bloccoUnico, true, box);
            assert.strictEqual(regola.evitaTracciaAllineamento.evitaTracciaBase, true, box);
            assert.strictEqual(regola.evitaTracciaAllineamento.stringiTesti, true, box);
            const x = regola.followAnchor.filter(a => a.xAnchor != null);
            const prezzi = x.find(a => JSON.stringify(a.nomiGruppiSeguiti) === '["rect_prezzi"]');
            assert.strictEqual(prezzi.xAnchor.distance, -1, box);
            assert.strictEqual(prezzi.xAnchor.allineaAlLato, 0, box);
            assert.strictEqual(prezzi.xAnchor.allineaLato, 1, box);
            if (box === "BOX104") {
                //Prima la fascia, sul testo; poi il prezzo, solo se porta piu' a sinistra. Un Plugin che non
                //conosce soloVerso si ferma all'ultima, cioe' a 1 mm dal prezzo come prima.
                assert.deepStrictEqual(x.map(a => a.nomiGruppiSeguiti[0]), ["LBL_quantitativi", "rect_prezzi"]);
                assert.strictEqual(x[0].xAnchor.distance, -0.5);
                assert.strictEqual(x[0].useTextBounds, true);
                assert.strictEqual(x[0].xAnchor.soloVerso, undefined);
                assert.strictEqual(prezzi.xAnchor.soloVerso, 0);
            }
            else {
                assert.strictEqual(x.length, 1, box);
                assert.strictEqual(prezzi.xAnchor.soloVerso, undefined, box);
            }
        }
    }
});

test("nei box a punti il fix foto e' semplice: nel BOX130 la regola descrizioneInBasso resta ma non gira, nel BOX114 non c'e' piu'", () => {
    const perBox = css.dbRidimensionamentiAllineamenti.fixFoto.perBox.find(p => p.nomiBox.includes("BOX114"));
    assert.deepStrictEqual(perBox.nomiBox, ["BOX114", "BOX130"]);
    assert.strictEqual(perBox.modo, "semplice");
    for (const kit of kitVolantino) {
        assert.deepStrictEqual(regolaInBasso(kit, "BOX130").gruppoEtichette, ["descrizione"], "BOX130");
        //TASK-12cf863c: tolta dal BOX114, dove era inerte (la descrizione delle mini collection a soli punti sta
        //in alto a sinistra, le altre dove la mette Campi_DX).
        assert.strictEqual(regolaInBasso(kit, "BOX114"), undefined, "BOX114");
    }
});

test("nel BOX114 la traccia della base resta ma nessuna regola di allineamento la evita", () => {
    //TASK-2c3a4901: la base del BOX114 (stile base_MC) ha una traccia interna di 0,5 pt che fa parte della
    //grafica della mini collection. L'evita traccia di Campi_DX riportava descrizione, riga al kg e titolari
    //indietro dal bordo destro del box, annullando l'ancora.
    const voce = (kit, box) => kit.operazioniPerBox.find(o => JSON.stringify(o.nomiBox) === JSON.stringify([box]));
    const evita = regola => regola.evitaTracciaAllineamento != null && regola.evitaTracciaAllineamento.evitaTracciaBase === true;
    assert.strictEqual(kitVolantino.length, 2);
    for (const kit of kitVolantino) {
        const regole = voce(kit, "BOX114").allineamenti;
        assert.ok(regole.some(r => r.nomeGruppo === "Campi_DX"));
        assert.deepStrictEqual(regole.filter(evita).map(r => r.nomeGruppo), []);
        //Il BOX130 la evita come prima.
        assert.ok(evita(voce(kit, "BOX130").allineamenti.find(r => r.nomeGruppo === "Campi_DX")));
    }
});

/* ---- IST-653: le caselle di un logo non si stringono ---- */

//Un gruppo finto: i bounds sono l'unione dei figli, move sposta tutti i figli, allPageItems li da' tutti,
//anche quelli dei gruppi annidati, e ogni figlio conosce il suo parent.
let prossimoId = 1000;
class Gruppo {
    constructor(label, figli) {
        this.label = label;
        this.id = prossimoId++;
        this.isValid = true;
        this.figli = figli;
        figli.forEach(f => {
            f.parent = this;
            if (f.id == null) {
                f.id = prossimoId++;
            }
        });
    }
    get allPageItems() {
        return this.figli.flatMap(f => [f].concat(f instanceof Gruppo ? f.allPageItems : []));
    }
    get geometricBounds() {
        const b = this.figli.map(f => f.geometricBounds);
        return [Math.min(...b.map(x => x[0])), Math.min(...b.map(x => x[1])), Math.max(...b.map(x => x[2])), Math.max(...b.map(x => x[3]))];
    }
    move(_, delta) {
        this.figli.forEach(f => f.move(undefined, delta));
    }
}

//Il logo attributo italiano di Edro21 come lo piazza l'impaginazione: lo scudetto e la casella soggetto_IT,
//larga quanto lo scudetto (14,28 mm), con "latte / italiano" centrato: la riga piu' lunga e' 10,78 mm.
function logoAttributoItaliano(sinistra) {
    const scudetto = oggetto("", [10, sinistra, 21.1, sinistra + 14.28]);
    const centro = sinistra + 7.14;
    const testo = new TextFrame("soggetto_IT", [14.55, sinistra, 19.65, sinistra + 14.28], [[centro - 2.6, centro + 2.6], [centro - 5.39, centro + 5.39]], 10.78);
    return { logo: new Gruppo("foto_extra$logo_attributo_it$tipo_3", [new Gruppo("attributo_IT", [scudetto]), testo]), testo: testo };
}

test("IST-653: il logo che esce dalla griglia non si fa stringere la casella del testo", () => {
    //Nasce 3,25 mm oltre il limite sinistro: prima la casella si stringeva a 11,03 mm e il testo andava a destra.
    const { logo, testo } = logoAttributoItaliano(-3.25);
    const lato = CssFramework.latiGriglia.find(l => l.indice === 1);

    assert.strictEqual(CssFramework.stringiTestiDelGruppo(logo, 0, lato), false);
    assert.deepStrictEqual(testo.geometricBounds, [14.55, -3.25, 19.65, 11.03], "la casella resta larga quanto lo scudetto");
    assert.deepStrictEqual(CssFramework.caselleDiTesto(logo, false), []);
});

test("IST-653: una casella dentro un logo annidato in un altro gruppo non si stringe, le altre si'", () => {
    const { logo, testo } = logoAttributoItaliano(-3.25);
    //Un info pack quasi vuoto, come nel gruppo del prezzo: lui si stringe come prima.
    const infoPack = new TextFrame("prezzo_info_pack", [30, -3, 35, 20], [[2, 20]], 15);
    const gruppo = new Gruppo("gruppo_prezzo", [logo, infoPack]);
    const lato = CssFramework.latiGriglia.find(l => l.indice === 1);

    assert.deepStrictEqual(CssFramework.caselleDiTesto(gruppo, false), [infoPack]);
    assert.strictEqual(CssFramework.stringiTestiDelGruppo(gruppo, 0, lato), true);
    assert.deepStrictEqual(infoPack.geometricBounds, [30, 0, 35, 20], "l'info pack si stringe fino al limite");
    assert.deepStrictEqual(testo.geometricBounds, [14.55, -3.25, 19.65, 11.03], "il testo del logo resta com'era");
});

test("IST-653: con stringiTesti nell'evita traccia il logo si sposta intero, col testo al suo posto", () => {
    conBase((inset) => {
        //Le righe cominciano dentro il limite della traccia: una casella qualsiasi si stringerebbe.
        const { logo, testo } = logoAttributoItaliano(-1);
        assert.ok(testo.righe.every(r => r[0] > inset));

        CssFramework.fixCollisioneTracciaBase({}, blocco(logo), { ...IMPOSTAZIONI, stringiTesti: true }, CssFramework.latiTracciaBaseTutti());

        assert.ok(vicino(testo.geometricBounds[3] - testo.geometricBounds[1], 14.28), "la casella non si stringe");
        assert.ok(vicino(logo.geometricBounds[1], inset), "il logo rientra spostandosi");
        assert.ok(vicino(testo.geometricBounds[1], logo.geometricBounds[1]), "il testo resta allineato allo scudetto");
    });
});

test("IST-653: eFotoExtra riconosce i loghi dall'etichetta, anche illeggibile", () => {
    assert.strictEqual(CssFramework.eFotoExtra({ label: "foto_extra$logo_attributo_it$tipo_3" }), true);
    assert.strictEqual(CssFramework.eFotoExtra({ label: "foto_extra_finta" }), false);
    assert.strictEqual(CssFramework.eFotoExtra({ label: "gruppo_prezzo" }), false);
    assert.strictEqual(CssFramework.eFotoExtra(null), false);
    assert.strictEqual(CssFramework.eFotoExtra({ get label() { throw new Error("illeggibile"); } }), false);
});
