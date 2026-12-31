/*
 * IST-641: l'evita traccia negli angoli arrotondati della base.
 *
 * Nel format nuovo B&F di Edro21 la base (stile base_A-P_B&F) ha gli angoli arrotondati. Il logo
 * Conad di Loghi_DX, messo dall'ancora in alto a destra, stava dentro il rettangolo interno della
 * traccia ma con lo spigolo superava la curva: l'evita traccia guardava solo i lati e non vedeva il
 * contatto.
 *
 * Ora, per ogni angolo arrotondato i cui due lati la regola evita, lo spigolo dell'elemento rivolto
 * verso l'angolo deve stare dentro l'arco interno della traccia (raggio dell'angolo meno spessore che
 * entra nella base meno distanza). Se non ci sta, il gruppo si sposta in diagonale verso l'interno del
 * minimo che basta. Gli elementi in esclusiDagliAngoli (le margherite) contano solo per i lati.
 *
 * CssFramework.js si carica con un modulo indesign finto, come in tracciaBaseGruppo.test.js.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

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

const TUTTI = { x: { inizio: true, fine: true }, y: { inizio: true, fine: true } };
const ALTO_DESTRA = { x: { inizio: false, fine: true }, y: { inizio: true, fine: false } };
const BASSO_DESTRA = { x: { inizio: false, fine: true }, y: { inizio: false, fine: true } };
const ALTO_SINISTRA = { x: { inizio: true, fine: false }, y: { inizio: true, fine: false } };

//L'angolo in alto a destra: arco interno di raggio 10 con il centro in (90, 10).
const ANGOLO_ALTO_DESTRA = { sx: 1, sy: -1, cx: 90, cy: 10, raggio: 10 };

function distanzaDalCentro(bounds, angolo, spostamento) {
    const vx = (angolo.sx < 0 ? bounds[1] : bounds[3]) + spostamento[0];
    const vy = (angolo.sy < 0 ? bounds[0] : bounds[2]) + spostamento[1];
    return Math.hypot(vx - angolo.cx, vy - angolo.cy);
}

function vicini(a, b, tolleranza = 1e-6) {
    return Math.abs(a - b) < tolleranza;
}

/* ---- lo spostamento negli angoli ---- */

test("spigolo nell'angolo esatto: il gruppo va a sinistra e in basso della stessa misura, fino all'arco", () => {
    const logo = [0, 60, 8, 100];
    const spostamento = CssFramework.spostamentoAngoliTracciaBase([logo], [ANGOLO_ALTO_DESTRA], ALTO_DESTRA);
    const atteso = 10 * (1 - 1 / Math.SQRT2);
    assert.ok(vicini(spostamento[0], -atteso), "a sinistra di " + atteso + ": " + spostamento);
    assert.ok(vicini(spostamento[1], atteso), "in basso di " + atteso + ": " + spostamento);
    assert.ok(vicini(distanzaDalCentro(logo, ANGOLO_ALTO_DESTRA, spostamento), 10));
});

test("spigolo non simmetrico: lo spostamento e' il minimo che lo porta sull'arco", () => {
    const logo = [0.5, 60, 8, 99];
    const spostamento = CssFramework.spostamentoAngoliTracciaBase([logo], [ANGOLO_ALTO_DESTRA], TUTTI);
    assert.ok(vicini(spostamento[0], -spostamento[1]), "diagonale: " + spostamento);
    assert.ok(spostamento[1] > 0);
    assert.ok(vicini(distanzaDalCentro(logo, ANGOLO_ALTO_DESTRA, spostamento), 10));
});

test("spigolo che esce prima dalla zona dell'arco: basta il minore dei due scarti", () => {
    const logo = [9, 60, 20, 110];
    assert.deepStrictEqual(CssFramework.spostamentoAngoliTracciaBase([logo], [ANGOLO_ALTO_DESTRA], TUTTI), [-1, 1]);
});

test("spigolo dentro l'arco o fuori dalla zona dell'angolo: nessuno spostamento", () => {
    assert.deepStrictEqual(CssFramework.spostamentoAngoliTracciaBase([[4, 60, 8, 96]], [ANGOLO_ALTO_DESTRA], TUTTI), [0, 0]);
    assert.deepStrictEqual(CssFramework.spostamentoAngoliTracciaBase([[0, 40, 8, 85]], [ANGOLO_ALTO_DESTRA], TUTTI), [0, 0]);
    assert.deepStrictEqual(CssFramework.spostamentoAngoliTracciaBase([[12, 60, 20, 100]], [ANGOLO_ALTO_DESTRA], TUTTI), [0, 0]);
});

test("un angolo di un lato che la regola non evita non conta", () => {
    assert.deepStrictEqual(CssFramework.spostamentoAngoliTracciaBase([[0, 60, 8, 100]], [ANGOLO_ALTO_DESTRA], BASSO_DESTRA), [0, 0]);
    assert.deepStrictEqual(CssFramework.spostamentoAngoliTracciaBase([[0, 60, 8, 100]], [ANGOLO_ALTO_DESTRA], ALTO_SINISTRA), [0, 0]);
});

test("conta lo spigolo piu' lontano fra gli elementi del gruppo", () => {
    const vicino = [4, 60, 8, 96];
    const lontano = [0, 60, 8, 100];
    const spostamento = CssFramework.spostamentoAngoliTracciaBase([vicino, lontano], [ANGOLO_ALTO_DESTRA], TUTTI);
    assert.ok(vicini(distanzaDalCentro(lontano, ANGOLO_ALTO_DESTRA, spostamento), 10));
});

/* ---- gli angoli della base ---- */

function base(angoli) {
    return Object.assign({
        isValid: true, strokeWeight: 2, strokeAlignment: "CENTER_ALIGNMENT", geometricBounds: [0, 0, 120, 100],
        topLeftCornerOption: "NONE", topRightCornerOption: "NONE", bottomLeftCornerOption: "NONE", bottomRightCornerOption: "NONE",
        topLeftCornerRadius: 0, topRightCornerRadius: 0, bottomLeftCornerRadius: 0, bottomRightCornerRadius: 0
    }, angoli);
}

test("angoliTracciaBase legge solo gli angoli arrotondati, con l'arco interno della traccia", () => {
    const angoli = CssFramework.angoliTracciaBase(base({ topRightCornerOption: "ROUNDED_CORNER", topRightCornerRadius: 6 }), 1.5);
    assert.deepStrictEqual(angoli, [{ sx: 1, sy: -1, cx: 94, cy: 6, raggio: 4.5 }]);
});

test("angoli dritti, arrotondati all'inverso o con il raggio non oltre il rientro: come prima", () => {
    assert.deepStrictEqual(CssFramework.angoliTracciaBase(base({}), 1.5), []);
    assert.deepStrictEqual(CssFramework.angoliTracciaBase(base({ topRightCornerOption: "INVERSE_ROUNDED_CORNER", topRightCornerRadius: 6 }), 1.5), []);
    assert.deepStrictEqual(CssFramework.angoliTracciaBase(base({ topRightCornerOption: "ROUNDED_CORNER", topRightCornerRadius: 1.5 }), 1.5), []);
    assert.deepStrictEqual(CssFramework.angoliTracciaBase({ isValid: false }, 1.5), []);
});

/* ---- l'applicazione ---- */

function elemento(bounds) {
    let misure = [...bounds];
    return {
        isValid: true,
        label: "",
        get geometricBounds() { return [...misure]; },
        move(_, [dx, dy]) { misure = [misure[0] + dy, misure[1] + dx, misure[2] + dy, misure[3] + dx]; }
    };
}

function conBase(laBase, prova) {
    const precedente = global.Utility;
    global.Utility = { getFieldByLabel: () => laBase, parseLabel: (l) => String(l || "") };
    try {
        prova(CssFramework.insetTracciaBase(laBase));
    }
    finally {
        global.Utility = precedente;
    }
}

test("Loghi_DX nella base arrotondata: il logo Conad lascia la curva e resta allineato in diagonale", () => {
    const arrotondata = base({ topLeftCornerOption: "ROUNDED_CORNER", topRightCornerOption: "ROUNDED_CORNER", topLeftCornerRadius: 6, topRightCornerRadius: 6 });
    conBase(arrotondata, (inset) => {
        const rientro = inset + 1;
        const conad = elemento([rientro, 70, 10, 100 - rientro]);
        const sotto = elemento([12, 80, 20, 100 - rientro]);

        CssFramework.fixCollisioneTracciaBase({}, [{ elementi: [{ item: conad, label: "LOGO_conad" }, { item: sotto, label: "LOGO_filiera" }] }],
            { useTextBounds: false, distance: 1 }, ALTO_DESTRA);

        const angolo = { sx: 1, sy: -1, cx: 94, cy: 6, raggio: 6 - rientro };
        assert.ok(vicini(distanzaDalCentro(conad.geometricBounds, angolo, [0, 0]), angolo.raggio), "lo spigolo sta sull'arco interno");
        const dx = conad.geometricBounds[1] - 70;
        const dy = conad.geometricBounds[0] - rientro;
        assert.ok(dx < 0 && vicini(dx, -dy), "diagonale: " + [dx, dy]);
        assert.ok(vicini(sotto.geometricBounds[1] - 80, dx) && vicini(sotto.geometricBounds[0] - 12, dy), "il gruppo si sposta tutto");
    });
});

test("la margherita esclusa dagli angoli non si sposta per la curva, ma rientra ancora dai lati", () => {
    const arrotondata = base({ topLeftCornerOption: "ROUNDED_CORNER", topLeftCornerRadius: 8 });
    conBase(arrotondata, (inset) => {
        const margherita = elemento([inset, inset, 30, 30]);
        CssFramework.fixCollisioneTracciaBase({}, [{ elementi: [{ item: margherita, label: "27_Margherita_BeF" }] }],
            { useTextBounds: false, distance: 0, esclusiDagliAngoli: ["*27_Margherita_*"] }, ALTO_SINISTRA);
        assert.deepStrictEqual(margherita.geometricBounds, [inset, inset, 30, 30]);

        const fuori = elemento([-2, -2, 28, 28]);
        CssFramework.fixCollisioneTracciaBase({}, [{ elementi: [{ item: fuori, label: "27_Margherita_BeF" }] }],
            { useTextBounds: false, distance: 0, esclusiDagliAngoli: ["*27_Margherita_*"] }, ALTO_SINISTRA);
        assert.ok(vicini(fuori.geometricBounds[0], inset) && vicini(fuori.geometricBounds[1], inset), "rientra dai lati: " + fuori.geometricBounds);
    });
});

test("la stessa margherita senza esclusione si sposta in diagonale", () => {
    const arrotondata = base({ topLeftCornerOption: "ROUNDED_CORNER", topLeftCornerRadius: 8 });
    conBase(arrotondata, (inset) => {
        const margherita = elemento([inset, inset, 30, 30]);
        CssFramework.fixCollisioneTracciaBase({}, [{ elementi: [{ item: margherita, label: "27_Margherita_BeF" }] }],
            { useTextBounds: false, distance: 0 }, ALTO_SINISTRA);
        const dx = margherita.geometricBounds[1] - inset;
        const dy = margherita.geometricBounds[0] - inset;
        assert.ok(dx > 0 && vicini(dx, dy), "verso destra e in basso: " + [dx, dy]);
    });
});

test("una base senza angoli arrotondati si comporta come prima", () => {
    conBase(base({}), (inset) => {
        const conad = elemento([inset + 1, 70, 10, 100 - inset - 1]);
        CssFramework.fixCollisioneTracciaBase({}, [{ elementi: [{ item: conad, label: "LOGO_conad" }] }],
            { useTextBounds: false, distance: 1 }, ALTO_DESTRA);
        assert.deepStrictEqual(conad.geometricBounds, [inset + 1, 70, 10, 100 - inset - 1]);
    });
});

/* ---- la configurazione di Edro21 ---- */

test("Edro21: le margherite sono escluse dagli angoli, Loghi_DX no", () => {
    const file = path.join(__dirname, "..", "..", "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json");
    const css = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    const regole = [];
    (function cerca(nodo) {
        if (Array.isArray(nodo)) {
            nodo.forEach(cerca);
        }
        else if (nodo != null && typeof nodo === "object") {
            if (typeof nodo.nomeGruppo === "string" && nodo.evitaTracciaAllineamento != null) {
                regole.push(nodo);
            }
            Object.values(nodo).forEach(cerca);
        }
    })(css.dbRidimensionamentiAllineamenti);

    const di = nome => regole.filter(r => r.nomeGruppo === nome);
    assert.ok(di("Margherita_marchio").length > 0 && di("Logo_BassieFissi").length > 0 && di("Loghi_DX").length > 0);
    di("Margherita_marchio").forEach(r => assert.deepStrictEqual(r.evitaTracciaAllineamento.esclusiDagliAngoli, ["*27_Margherita_*"]));
    di("Logo_BassieFissi").forEach(r => assert.deepStrictEqual(r.evitaTracciaAllineamento.esclusiDagliAngoli, ["*logo_BassieFissi*"]));
    //IST-681: la margherita B&F sta a filo dell'angolo in alto a sinistra: non evita la traccia nemmeno sui lati.
    di("Logo_BassieFissi").forEach(r => assert.strictEqual(r.evitaTracciaAllineamento.evitaTracciaBase, false));
    di("Loghi_DX").forEach(r => assert.strictEqual(r.evitaTracciaAllineamento.esclusiDagliAngoli, undefined));
});
