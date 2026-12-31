/*
 * TASK-36599cf9: il canale Benessity (BY) di Edro21 nel Plugin. Il BOX1_BY ha un kit suo nel CssFramework:
 * i prezzi stanno in blocco dentro il fagiolo, che con la meccanica TP_MM scende a 16 mm, e il fagiolo sale
 * in alto quando LBL_Carte non c'e'. Mastro e libreria stanno in catEvEdro21.test.js, con le altre.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

//Quanto basta per ingrandire un elemento: la matrice e' solo la coppia di fattori.
const INDESIGN = {
    app: { transformationMatrices: { add: m => m } },
    CoordinateSpaces: { PASTEBOARD_COORDINATES: "pagina" },
    AnchorPoint: { CENTER_ANCHOR: "centro" }
};
const caricaOriginale = Module._load;
Module._load = function (richiesta) {
    return richiesta === "indesign" ? INDESIGN : caricaOriginale.apply(this, arguments);
};
let CssFramework;
try {
    CssFramework = require("../../plugin/CssFramework.js");
}
finally {
    Module._load = caricaOriginale;
}
global.messaggioUtente = global.messaggioUtente || (() => { });
global.Utility = global.Utility || { parseLabel: l => String(l == null ? "" : l).split("$")[0] };

const css = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json"), "utf8"));
const kit = css.dbRidimensionamentiAllineamenti.modificheCssPerKit.filter(k => (k.kit.canaliValidi || []).includes("BY"));
const voce = kit[0].operazioniPerBox.find(o => o.nomiBox.includes("BOX1_BY"));
const regola = nome => voce.allineamenti.find(a => a.nomeGruppo === nome);

//Il modello del BOX1_BY, 95 x 70 mm: [alto, sinistra, basso, destra].
const MODELLO = {
    LBL_Carte: [1, 66, 5.86, 88],
    fagiolo_BY: [5.86, 60, 28.26, 94],
    campo_offerta_KgL_sconto: [23.94, 62, 28.26, 94],
    sconto_effettivo_grande: [8.52, 74, 12, 94],
    prezzo_offerta_gruppo: [15.69, 64, 23.94, 94],
    campo_offerta: [12, 70, 15.69, 94],
    gruppo_sconto: [9.74, 72.55, 15.69, 94.01]
};
const CONTENUTO = ["campo_offerta_KgL_sconto", "sconto_effettivo_grande", "prezzo_offerta_gruppo", "campo_offerta", "gruppo_sconto"];

let prossimoId = 1;
function oggetto(label) {
    let misure = [...MODELLO[label]];
    const etichette = {};
    return {
        id: prossimoId++, label, isValid: true, visible: true,
        insertLabel(chiave, valore) { etichette[chiave] = valore; },
        extractLabel(chiave) { return etichette[chiave] || ""; },
        transform(spazio, ancora, m) {
            assert.deepStrictEqual([spazio, ancora], ["pagina", "centro"]);
            const [y, x] = [(misure[0] + misure[2]) / 2, (misure[1] + misure[3]) / 2];
            const [h, w] = [(misure[2] - misure[0]) * m.verticalScaleFactor / 2, (misure[3] - misure[1]) * m.horizontalScaleFactor / 2];
            misure = [y - h, x - w, y + h, x + w];
        },
        get geometricBounds() { return [...misure]; },
        set geometricBounds(b) { misure = [...b]; },
        move(_, [dx, dy]) { misure = [misure[0] + dy, misure[1] + dx, misure[2] + dy, misure[3] + dx]; }
    };
}

//Esegue le regole vere, una per una, con le funzioni del motore: altezza del fagiolo, ancora statica del fagiolo, contenuto in blocco.
function impagina(combinazione, presenti, campi, passaggi = 1) {
    const ref = Object.assign({ combinazioneAssegnata: combinazione }, campi);
    const box = { label: "BOX1_BY", geometricBounds: [0, 0, 70, 95] };
    const mappa = {};
    ["fagiolo_BY", ...presenti].forEach(l => { mappa[l] = { label: l, item: oggetto(l), bounds: [...MODELLO[l]], eliminato: false }; });
    const livello = l => ({ livelloEliminato: false, elementi: [mappa[l]] });

    for (let p = 0; p < passaggi; p++) {
        voce.postRidimensionamenti.forEach(r => r.gruppoEtichette.filter(l => mappa[l]).forEach(l =>
            CssFramework.applicaPostRidimensionamenti(mappa[l], mappa, ref, r.ridimensionamenti, box, false)));
        CssFramework.followStaticAnchor(box, [livello("fagiolo_BY")], regola("fagiolo_BY").staticAnchor, mappa, ref, { x: false, y: false });
        const blocco = [{ livelloEliminato: false, elementi: CONTENUTO.filter(l => mappa[l]).map(l => mappa[l]) }];
        CssFramework.FollowAnchorGruppo(mappa, blocco, regola("contenuto_fagiolo").followAnchor, voce, null, null, null, ref, box, false);
    }

    const b = Object.fromEntries(Object.keys(mappa).map(l => [l, mappa[l].item.geometricBounds]));
    const prezzi = CONTENUTO.filter(l => b[l]).map(l => b[l]);
    return { fagiolo: b.fagiolo_BY, b, alto: Math.min(...prezzi.map(p => p[0])), basso: Math.max(...prezzi.map(p => p[2])), destra: Math.max(...prezzi.map(p => p[3])) };
}

const vicino = (a, b, m) => assert.ok(Math.abs(a - b) < 0.02, (m || "") + " " + a + " != " + b);

test("il canale BY ha un kit del volantino suo, con il solo BOX1_BY e senza sovrastrutture", () => {
    assert.strictEqual(kit.length, 1);
    assert.deepStrictEqual(kit[0].kit.canaliValidi, ["BY"]);
    assert.deepStrictEqual(kit[0].kit.kitTipoLavorazioniValide, [1]);
    assert.deepStrictEqual(kit[0].operazioniPerBox.map(o => o.nomiBox), [["BOX1_BY"]]);
    assert.deepStrictEqual(kit[0].sovrastrutture, []);
    assert.strictEqual(regola("contenuto_fagiolo").bloccoUnico, true);
});

test("il Fix Foto del BOX1_BY e' in modo semplice", () => {
    const perBox = css.dbRidimensionamentiAllineamenti.fixFoto.perBox.filter(p => p.nomiBox.includes("BOX1_BY"));
    assert.deepStrictEqual(perBox.map(p => p.modo), ["semplice"]);
});

test("il fagiolo e' alto 16 mm con TP_MM, altrimenti resta 22,4", () => {
    for (const c of ["TP_MM", "TP_MM_KgL", "TP_MM_bdp"]) {
        const { fagiolo } = impagina(c, ["prezzo_offerta_gruppo"]);
        vicino(fagiolo[2] - fagiolo[0], 16, c);
    }
    for (const c of ["TP_FID", "PERCENTO_MM", "PERCENTO_FID_ALL_KgL"]) {
        const { fagiolo } = impagina(c, ["prezzo_offerta_gruppo"]);
        vicino(fagiolo[2] - fagiolo[0], 22.4, c);
    }
});

test("il fagiolo sta sotto LBL_Carte se c'e', altrimenti in alto; sempre a 1 mm da destra", () => {
    const con = impagina("TP_FID", ["LBL_Carte", "prezzo_offerta_gruppo"]).fagiolo;
    const senza = impagina("TP_MM", ["prezzo_offerta_gruppo"]).fagiolo;
    vicino(con[0], 5.86);
    vicino(senza[0], 1);
    vicino(con[3], 94);
    vicino(senza[3], 94);
});

test("i prezzi seguono il fagiolo restando dentro, nelle combinazioni di campi che escono", () => {
    const casi = [
        ["TP_FID_KgL", ["LBL_Carte", "campo_offerta_KgL_sconto", "sconto_effettivo_grande", "prezzo_offerta_gruppo", "campo_offerta"], 0],
        ["TP_FID", ["LBL_Carte", "sconto_effettivo_grande", "prezzo_offerta_gruppo", "campo_offerta"], 2.9],
        ["PERCENTO_MM_ALL", ["gruppo_sconto", "prezzo_offerta_gruppo", "campo_offerta"], 2.9],
        ["PERCENTO_MM_ALL_KgL", ["campo_offerta_KgL_sconto", "gruppo_sconto", "prezzo_offerta_gruppo"], 0],
        ["PERCENTO_FID", ["LBL_Carte", "gruppo_sconto"], 8.2],
        ["TP_MM", ["prezzo_offerta_gruppo"], 3.9],
        ["TP_MM_KgL", ["campo_offerta_KgL_sconto", "prezzo_offerta_gruppo"], 0.5]
    ];
    for (const [combinazione, campi, dalFondo] of casi) {
        const r = impagina(combinazione, campi);
        vicino(r.fagiolo[2] - r.basso, dalFondo, combinazione + " dal fondo");
        assert.ok(r.alto >= r.fagiolo[0] - 0.02, combinazione + ": i prezzi escono in alto, " + r.alto + " < " + r.fagiolo[0]);
        vicino(r.fagiolo[3] - r.destra, combinazione === "PERCENTO_FID" ? 7.2 : 0, combinazione + " da destra");
    }
});

const LARGO = MODELLO.gruppo_sconto[3] - MODELLO.gruppo_sconto[1];
const ALTO = MODELLO.gruppo_sconto[2] - MODELLO.gruppo_sconto[0];
function scontoAlCentro(r, scala, nota) {
    const s = r.b.gruppo_sconto;
    vicino(s[3] - s[1], LARGO * scala, nota + " larghezza");
    vicino(s[2] - s[0], ALTO * scala, nota + " altezza");
    vicino(s[0] + s[2], r.fagiolo[0] + r.fagiolo[2], nota + " centro verticale");
    vicino(s[1] + s[3], r.fagiolo[1] + r.fagiolo[3], nota + " centro orizzontale");
}

test("sconto linea: lo sconto e' al 180% e al centro del fagiolo quando il server ha tolto i prezzi: ruolo, forzatura o cura persona con prezzi diversi", () => {
    scontoAlCentro(impagina("PERCENTO_MM_ALL", ["gruppo_sconto"], { ruolo: "SCONTO LINEA" }), 1.8, "ruolo");
    scontoAlCentro(impagina("PERCENTO_FID_ALL_KgL", ["LBL_Carte", "gruppo_sconto"], { ruolo: "Base - Sconto Linea" }), 1.8, "ruolo con altro testo");
    scontoAlCentro(impagina("PERCENTO_FID_ALL", ["LBL_Carte", "gruppo_sconto"], { ruolo: "BASE", sconto_linea_forzato: true }), 1.8, "forzata");
    scontoAlCentro(impagina("PERCENTO_MM_ALL", ["gruppo_sconto"], { ruolo: "BASE", prezzo_offerta: "" }), 1.8, "cura persona");
});

test("sconto linea: al centro va il testo, non la cornice del gruppo, che e' piu' larga", () => {
    const misura = CssFramework.getRealBounds;
    //Il testo sta a destra nella cornice, come nel modello: parte a un quarto della larghezza.
    const testo = b => [b[0], b[1] + (b[3] - b[1]) / 4, b[2] - 0.5, b[3]];
    CssFramework.getRealBounds = item => item.label === "gruppo_sconto" ? testo(item.geometricBounds) : misura.call(CssFramework, item);
    try {
        const r = impagina("PERCENTO_MM_ALL", ["gruppo_sconto"], { ruolo: "sconto linea" });
        const s = testo(r.b.gruppo_sconto);
        vicino(s[0] + s[2], r.fagiolo[0] + r.fagiolo[2], "centro verticale");
        vicino(s[1] + s[3], r.fagiolo[1] + r.fagiolo[3], "centro orizzontale");
    }
    finally {
        CssFramework.getRealBounds = misura;
    }
});

test("sconto linea: ripassare le regole, come fa il Fix referenza, non ingrandisce due volte", () => {
    scontoAlCentro(impagina("PERCENTO_FID_ALL", ["LBL_Carte", "gruppo_sconto"], { ruolo: "sconto linea" }, 3), 1.8, "tre passaggi");
});

test("senza sconto linea, o con i prezzi nel box, lo sconto resta alla sua misura e al suo posto", () => {
    const casi = [
        ["PERCENTO_MM_ALL", ["gruppo_sconto", "prezzo_offerta_gruppo", "campo_offerta"], { ruolo: "VEDETTE" }],
        ["PERCENTO_MM_ALL", ["gruppo_sconto", "prezzo_offerta_gruppo", "campo_offerta"], { ruolo: "sconto linea" }],
        ["PERCENTO_MM_ALL", ["gruppo_sconto", "campo_offerta"], { ruolo: "sconto linea" }],
        ["PERCENTO_MM_ALL", ["gruppo_sconto", "campo_offerta_KgL_sconto"], { ruolo: "sconto linea" }],
        ["PERCENTO_FID", ["LBL_Carte", "gruppo_sconto"], { ruolo: "sconto linea" }],
        ["PERCENTO_FID", ["LBL_Carte", "gruppo_sconto"], { sconto_linea_forzato: false }]
    ];
    for (const [combinazione, presenti, campi] of casi) {
        const atteso = impagina(combinazione, presenti, {});
        const r = impagina(combinazione, presenti, campi);
        vicino(r.b.gruppo_sconto[3] - r.b.gruppo_sconto[1], LARGO, combinazione);
        r.b.gruppo_sconto.forEach((v, i) => vicino(v, atteso.b.gruppo_sconto[i], combinazione));
    }
});

test("setScale: l'elemento ingrandito che sporge rientra intero nel box, quello che ci sta resta al suo centro", () => {
    const el = { item: oggetto("gruppo_sconto") };
    CssFramework.scalaElemento(el, "180%", { geometricBounds: [0, 0, 70, 95] });
    const b = el.item.geometricBounds;
    vicino(b[3], 95, "bordo destro");
    vicino(b[3] - b[1], LARGO * 1.8, "larghezza");
    vicino(b[0] + b[2], MODELLO.gruppo_sconto[0] + MODELLO.gruppo_sconto[2], "centro verticale");

    //Anche passando dalle regole, e con il box che, come un gruppo vero, si allarga con chi sporge.
    const mappa = { gruppo_sconto: { label: "gruppo_sconto", item: oggetto("gruppo_sconto"), bounds: [...MODELLO.gruppo_sconto], eliminato: false } };
    const box = { label: "BOX1_BY", get geometricBounds() {
        const g = mappa.gruppo_sconto.item.geometricBounds;
        return [Math.min(0, g[0]), Math.min(0, g[1]), Math.max(70, g[2]), Math.max(95, g[3])];
    } };
    CssFramework.applicaPostRidimensionamenti(mappa.gruppo_sconto, mappa, { combinazioneAssegnata: "PERCENTO_MM_ALL", ruolo: "sconto linea" },
        voce.postRidimensionamenti.find(p => p.nomeGruppo === "sconto_linea").ridimensionamenti, box, false);
    vicino(mappa.gruppo_sconto.item.geometricBounds[3], 95, "bordo destro dalle regole");

    const largo = { item: oggetto("gruppo_sconto") };
    CssFramework.scalaElemento(largo, "180%", { geometricBounds: [0, 0, 70, 140] });
    vicino(largo.item.geometricBounds[1] + largo.item.geometricBounds[3], MODELLO.gruppo_sconto[1] + MODELLO.gruppo_sconto[3], "centro orizzontale");
});

test("dopo il confronto resta il box rifatto se cambia la scala dello sconto, altrimenti decide il confronto", () => {
    const sorgente = leggiFileDelPlugin("confronti.js").replace(/\r/g, "");
    const inizio = sorgente.indexOf("function scalaDiversa(");
    const scalaDiversa = new Function("Utility", "CssFramework", sorgente.substring(inizio, sorgente.indexOf("\n}\n", inizio) + 2) + "\nreturn scalaDiversa;")(Utility, CssFramework);
    const sconto = scala => {
        const el = { item: oggetto("gruppo_sconto") };
        CssFramework.scalaElemento(el, scala);
        return el.item;
    };
    const prezzo = oggetto("prezzo_offerta_gruppo");
    assert.strictEqual(scalaDiversa([sconto("180%")], [sconto("100%"), prezzo]), true);
    assert.strictEqual(scalaDiversa([sconto("100%"), prezzo], [sconto("180%")]), true);
    assert.strictEqual(scalaDiversa([sconto("180%")], [sconto("180%")]), false);
    assert.strictEqual(scalaDiversa([sconto("100%")], [sconto("100%"), prezzo]), false);
    //Un campo in uno solo dei due box lo tratta gia' il confronto.
    assert.strictEqual(scalaDiversa([prezzo], [sconto("180%"), prezzo]), false);
    assert.strictEqual(scalaDiversa([{ label: "" }, { label: "base" }], [{ label: "" }, { label: "base" }]), false);

    const confronto = sorgente.substring(sorgente.indexOf("    async confrontoBox("));
    const forza = confronto.indexOf("forzaReimpaginazione = forzaReimpaginazione || scalaDiversa(box1campi, box2campi);");
    assert.ok(forza > 0 && forza < confronto.indexOf("&& !forzaReimpaginazione)"));
});

test("setScale: solo una percentuale positiva scala, e la differenza si calcola dalla scala gia' data", () => {
    const el = { item: oggetto("gruppo_sconto"), bounds: null };
    for (const v of ["", "abc", "0%", "-50%", "100%"]) {
        CssFramework.scalaElemento(el, v);
        assert.deepStrictEqual(el.item.geometricBounds, MODELLO.gruppo_sconto, v);
    }
    CssFramework.scalaElemento(el, "200%");
    CssFramework.scalaElemento(el, "150,0%");
    vicino(el.item.geometricBounds[3] - el.item.geometricBounds[1], LARGO * 1.5);
    assert.deepStrictEqual(el.bounds, el.item.geometricBounds);
    CssFramework.scalaElemento(el, "100%");
    el.item.geometricBounds.forEach((v, i) => vicino(v, MODELLO.gruppo_sconto[i]));
});

test("il blocco dei prezzi non si deforma: le distanze fra i campi sono quelle del modello", () => {
    const { b } = impagina("TP_FID_KgL", ["LBL_Carte", "campo_offerta_KgL_sconto", "prezzo_offerta_gruppo", "campo_offerta"]);
    vicino(b.campo_offerta_KgL_sconto[0] - b.prezzo_offerta_gruppo[0], 23.94 - 15.69);
    vicino(b.prezzo_offerta_gruppo[0] - b.campo_offerta[0], 15.69 - 12);
});

test("i conflitti della descrizione si segnalano con la foto, il fagiolo e LBL_Carte", () => {
    assert.deepStrictEqual(voce.segnalazioniConflitti.map(s => s.segnalazioni[1]), ["immagine*, foto_secondaria*", "fagiolo_BY", "LBL_Carte"]);
    //IST-593: la foto si misura sul tracciato di ritaglio anche qui.
    assert.strictEqual(voce.segnalazioniConflitti[0].useTracciatoFoto, true);
});

test("la base del BOX1_BY non prende gli stili dei marchi, con lo stato nuovoFormat acceso, spento o assente", () => {
    const custom = leggiFileDelPlugin("Agenzie/Edro21/custom.js").replace(/\r/g, "");
    const inizio = custom.indexOf("    baseDelFormatNuovo(objItem, stati) {");
    const fn = new Function("objItem", "stati", custom.substring(custom.indexOf("{", inizio) + 1, custom.indexOf("\n    },\n", inizio)));
    for (const stati of [["nuovoFormat"], ["nuovoFormat [x]"], [], undefined]) {
        assert.strictEqual(fn({ codiceBox: "BOX1_BY" }, stati), true);
    }
    assert.strictEqual(fn({ codiceBox: "BOX1" }, ["nuovoFormat"]), false);
});

test("le posizioni del kit BY: carte in alto a destra, descrizione in basso a destra, bolli in alto a sinistra, fagiolo prima dei prezzi", () => {
    const ancora = nome => {
        const { xAnchor: x, yAnchor: y } = regola(nome).staticAnchor[0];
        return [x.allineaLato, parseFloat(x.distance), y.allineaLato, parseFloat(y.distance)];
    };
    assert.deepStrictEqual(ancora("LBL_Carte"), [1, 7, 0, 1]);
    assert.deepStrictEqual(ancora("descrizione"), [1, 0, 1, 0]);
    assert.deepStrictEqual(ancora("PosizionamentoBolli"), [0, 0, 0, 0]);
    const nomi = voce.allineamenti.map(a => a.nomeGruppo);
    assert.ok(nomi.indexOf("fagiolo_BY") < nomi.indexOf("contenuto_fagiolo"));
});

/* IST-686: nella mastro nuova lo sconto effettivo grande sta subito sotto il prezzo, non sopra il barrato.
 * Con lo sconto effettivo i prezzi non si spostano piu' in blocco con le posizioni della mastro: si impilano
 * dal basso, riga al kg, sconto effettivo, prezzo, barrato, e il blocco si aggancia al fondo del fagiolo
 * come prima. Senza lo sconto effettivo resta la regola di sempre. */

test("con lo sconto effettivo i prezzi si impilano dal basso: riga al kg, sconto effettivo, prezzo, barrato", () => {
    const conSconto = regola("contenuto_fagiolo_sconto_effettivo");
    assert.ok(conSconto, "manca la regola dello sconto effettivo");
    assert.notStrictEqual(conSconto.bloccoUnico, true);
    //letturaLivelli 2: ogni livello sopra il precedente, il livello 1 in fondo (come Campi_DX).
    assert.strictEqual(conSconto.letturaLivelli, 2);
    assert.deepStrictEqual(conSconto.ordinamentoLivelli.map(l => l.elementi),
        [["campo_offerta_KgL_sconto"], ["sconto_effettivo_grande"], ["prezzo_offerta_gruppo"], ["campo_offerta"], ["gruppo_sconto"]]);
    conSconto.ordinamentoLivelli.forEach(l => {
        assert.strictEqual(l.spacing, 0);
        assert.strictEqual(l.spazioDalPrecedente, null);
        assert.strictEqual(l.listSetCondizioni, null);
    });
    assert.deepStrictEqual(conSconto.listSetCondizioni.map(c => c.setCondizioni.map(s => [s.elementiDaTrovare, s.elementiDaNonTrovare])),
        [[[["sconto_effettivo_grande"], []]]]);
    //Agganci al fagiolo identici alla regola di sempre: il blocco resta dove stava.
    assert.deepStrictEqual(conSconto.followAnchor, regola("contenuto_fagiolo").followAnchor);
    assert.deepStrictEqual(conSconto.gruppoEtichette, regola("contenuto_fagiolo").gruppoEtichette);
});

test("senza lo sconto effettivo resta la regola in blocco di sempre", () => {
    const sempre = regola("contenuto_fagiolo");
    assert.strictEqual(sempre.bloccoUnico, true);
    assert.deepStrictEqual(sempre.listSetCondizioni.map(c => c.setCondizioni.map(s => [s.elementiDaTrovare, s.elementiDaNonTrovare])),
        [[[[], ["sconto_effettivo_grande"]]]]);
    const nomi = voce.allineamenti.map(a => a.nomeGruppo);
    assert.ok(nomi.indexOf("fagiolo_BY") < nomi.indexOf("contenuto_fagiolo_sconto_effettivo"));
});
