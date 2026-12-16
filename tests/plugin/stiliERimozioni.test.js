/*
 * I20-1308: stili di oggetto ed elementi tolti dal box, a condizione, dichiarati nel CssFramework.
 *
 * Nel format nuovo di Edro21 un box con il logo di un marchio (Artisti della Qualita', Buono del Paese,
 * Scelte di Benessere) da' alla base lo stile di oggetto del marchio e perde margine_base. Prima lo
 * faceva il custom.js dell'agenzia; ora lo dichiarano le regole stiliOggetto e rimozioni della voce del
 * box, con le condizioni di sempre.
 *
 * Si prova il modulo puro (plugin/cssFramework/stiliERimozioni.js), poi
 * CssFramework.applicaStiliERimozioni su un box finto, e infine, sul sorgente e sui dati di Edro21,
 * dove gira e per quali box.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const cssStiliERimozioni = require("../../plugin/cssFramework/stiliERimozioni");
const sovrastrutture = require("../../plugin/cssFramework/sovrastrutture");

const CON_SDB = [{ setCondizioni: [{ elementiDaTrovare: ["*Logo_SDB*"] }] }];
const STILE_SDB = { nomeGruppo: "base_SDB", elementi: ["base"], stile: "base_A-P_SDB", listSetCondizioni: CON_SDB };
const TOGLI_MARGINE = { nomeGruppo: "margine", elementi: ["margine_base"], listSetCondizioni: CON_SDB };

/* ---- il modulo puro ---- */

test("una regola senza elementi, o uno stile senza nome, non serve", () => {
    assert.strictEqual(cssStiliERimozioni.normalizzaStile(null), null);
    assert.strictEqual(cssStiliERimozioni.normalizzaStile({ elementi: [], stile: "base_A-P_SDB" }), null);
    assert.strictEqual(cssStiliERimozioni.normalizzaStile({ elementi: ["base"], stile: " " }), null);
    assert.strictEqual(cssStiliERimozioni.normalizzaStile({ elementi: ["base"] }), null);
    assert.strictEqual(cssStiliERimozioni.normalizzaRimozione({ elementi: [" ", null] }), null);
    assert.strictEqual(cssStiliERimozioni.normalizzaRimozione("margine_base"), null);

    assert.deepStrictEqual(cssStiliERimozioni.normalizzaStile({ nomeGruppo: "b", elementi: [" base ", ""], stile: " base_A-P_SDB " }),
        { nomeGruppo: "b", elementi: ["base"], stile: "base_A-P_SDB", listSetCondizioni: null });
    assert.deepStrictEqual(cssStiliERimozioni.normalizzaRimozione({ elementi: ["margine_base"], listSetCondizioni: CON_SDB }),
        { nomeGruppo: "", elementi: ["margine_base"], listSetCondizioni: CON_SDB });
});

test("la regola della voce piu' specifica sostituisce quella omonima, le altre si sommano", () => {
    const generale = { nomeGruppo: "base_SDB", elementi: ["base"], stile: "base_vecchio" };
    const altra = { nomeGruppo: "base_BDP", elementi: ["base"], stile: "base_A-P_BDP" };
    const regole = cssStiliERimozioni.regoleDelBox([
        { nomiBox: [], stiliOggetto: [generale, altra] },
        null,
        { nomiBox: ["BOX101"], stiliOggetto: [STILE_SDB, { elementi: [] }] },
        { nomiBox: ["BOX101"] }
    ], "stiliOggetto");

    assert.deepStrictEqual(regole.map(r => r.stile), ["base_A-P_BDP", "base_A-P_SDB"]);
    assert.deepStrictEqual(cssStiliERimozioni.regoleDelBox([{ rimozioni: [TOGLI_MARGINE] }], "rimozioni").map(r => r.elementi), [["margine_base"]]);
    assert.deepStrictEqual(cssStiliERimozioni.regoleDelBox(null, "rimozioni"), []);
});

test("le etichette della regola accettano l'asterisco e valgono per intero", () => {
    const regola = cssStiliERimozioni.normalizzaRimozione({ elementi: ["margine_*", "base"] });

    assert.strictEqual(cssStiliERimozioni.nominaElemento(regola, "margine_base"), true);
    assert.strictEqual(cssStiliERimozioni.nominaElemento(regola, "base"), true);
    assert.strictEqual(cssStiliERimozioni.nominaElemento(regola, "gruppo_base"), false);
    assert.strictEqual(cssStiliERimozioni.nominaElemento(regola, "base_inostriori_territorio"), false);
    assert.strictEqual(cssStiliERimozioni.nominaElemento(regola, ""), false);
});

test("una sovrastruttura puo' dichiarare stiliOggetto e rimozioni, che sostituiscono le omonime del box", () => {
    assert.ok(sovrastrutture.CHIAVI_PER_NOME.includes("stiliOggetto"));
    assert.ok(sovrastrutture.CHIAVI_PER_NOME.includes("rimozioni"));
    const voce = sovrastrutture.fondiOperazioni(
        { nomiBox: ["BOX101"], stiliOggetto: [STILE_SDB], rimozioni: [] },
        { stiliOggetto: [{ nomeGruppo: "base_SDB", elementi: ["base"], stile: "base_speciale" }] });

    assert.deepStrictEqual(voce.stiliOggetto.map(r => r.stile), ["base_speciale"]);
});

/* ---- sul documento, con un box finto ---- */

function caricaCssFramework() {
    const originale = Module._load;
    Module._load = function (richiesta) {
        return richiesta === "indesign" ? {} : originale.apply(this, arguments);
    };
    try {
        return require("../../plugin/CssFramework.js");
    }
    finally {
        Module._load = originale;
    }
}

const CssFramework = caricaCssFramework();
//Come Utility.parseLabel: le foto extra tengono tutta l'etichetta, gli altri elementi la parte prima del $.
global.Utility = {
    parseLabel: label => {
        const testo = String(label == null ? "" : label);
        return testo.startsWith("foto_extra") ? testo : testo.split("$")[0];
    },
    eUnClone: () => false
};

const STILI_DEL_DOCUMENTO = { "base_A-P_SDB": { name: "base_A-P_SDB", isValid: true } };
global.TestoTag = { parseObjStile: nome => STILI_DEL_DOCUMENTO[nome] || null };

function elemento(label, bounds) {
    const el = {
        label: label,
        isValid: true,
        geometricBounds: bounds || [0, 0, 10, 10],
        appliedObjectStyle: { name: "base_A-P" },
        remove() { el.isValid = false; }
    };
    return el;
}

function boxFinto(etichette) {
    const elementi = etichette.map(e => elemento(e));
    return { label: "BOX101", isValid: true, geometricBounds: [0, 0, 70, 66.75], allPageItems: elementi, elementi: elementi };
}

const DB = [{ nomiBox: ["BOX101"], stiliOggetto: [STILE_SDB], rimozioni: [TOGLI_MARGINE] }];

function trova(box, label) {
    return box.elementi.find(e => e.label === label);
}

test("con il logo del marchio nel box la base prende lo stile e margine_base esce dal box", () => {
    const box = boxFinto(["base", "margine_base", "foto_extra$Logo_SDB$tipo_3", "descrizione"]);

    const risultato = CssFramework.applicaStiliERimozioni(box, {}, DB, null, []);

    assert.strictEqual(risultato, box);
    assert.strictEqual(trova(box, "base").appliedObjectStyle.name, "base_A-P_SDB");
    assert.strictEqual(trova(box, "margine_base").isValid, false);
    //Gli altri elementi non si toccano.
    assert.strictEqual(trova(box, "descrizione").appliedObjectStyle.name, "base_A-P");
    assert.strictEqual(trova(box, "descrizione").isValid, true);
});

test("senza il logo del marchio il box resta com'e'", () => {
    const box = boxFinto(["base", "margine_base", "foto_extra$Logo_BDP$tipo_3"]);

    CssFramework.applicaStiliERimozioni(box, {}, DB, null, []);

    assert.strictEqual(trova(box, "base").appliedObjectStyle.name, "base_A-P");
    assert.strictEqual(trova(box, "margine_base").isValid, true);
});

test("uno stile che il documento non ha lascia la base com'e', con la CSF-35, e la rimozione vale lo stesso", () => {
    const box = boxFinto(["base", "margine_base", "foto_extra$Logo_SDB$tipo_3"]);
    const db = [{ nomiBox: ["BOX101"], stiliOggetto: [{ ...STILE_SDB, stile: "base_che_non_c_e" }], rimozioni: [TOGLI_MARGINE] }];
    const avvisi = [];
    const warn = console.warn;
    console.warn = messaggio => avvisi.push(String(messaggio));
    try {
        CssFramework.applicaStiliERimozioni(box, {}, db, null, []);
    }
    finally {
        console.warn = warn;
    }

    assert.strictEqual(trova(box, "base").appliedObjectStyle.name, "base_A-P");
    assert.strictEqual(trova(box, "margine_base").isValid, false);
    assert.ok(avvisi.some(a => a.includes("CSF-35") && a.includes("base_che_non_c_e")), avvisi.join("\n"));
});

test("le regole si cercano anche nella voce di default del kit, e un box senza regole non cambia", () => {
    const box = boxFinto(["base", "margine_base", "foto_extra$Logo_SDB$tipo_3"]);
    CssFramework.applicaStiliERimozioni(box, {}, [{ nomiBox: [] }], [{ nomiBox: [], stiliOggetto: [STILE_SDB] }], []);
    assert.strictEqual(trova(box, "base").appliedObjectStyle.name, "base_A-P_SDB");
    assert.strictEqual(trova(box, "margine_base").isValid, true);

    const senzaRegole = boxFinto(["base", "margine_base", "foto_extra$Logo_SDB$tipo_3"]);
    CssFramework.applicaStiliERimozioni(senzaRegole, {}, [{ nomiBox: ["BOX101"] }], null, []);
    assert.strictEqual(trova(senzaRegole, "base").appliedObjectStyle.name, "base_A-P");
    assert.strictEqual(trova(senzaRegole, "margine_base").isValid, true);
});

/* ---- sul sorgente e sui dati ---- */

const RADICE = path.join(__dirname, "..", "..");
const sorgente = fs.readFileSync(path.join(RADICE, "plugin", "CssFramework.js"), "utf8").replace(/\r/g, "");

test("le regole girano nel momento standard, prima della mappa del box e del ridimensionamento, in entrambi i rami", () => {
    const chiamata = /if \(cssSequenzaOperazioni\.normalizzaMomento\(momento\) === cssSequenzaOperazioni\.standard\) \{\n\s+box = me\.applicaStiliERimozioni\(box, itemRef, DB, DBDef, prefissiDerivati\);\n\s+\}\n\n\s+var mappaBoxOriginale = null;\n\s+if \(modalitaOperazioni != 2\) ?\{\n\s+mappaBoxOriginale = me\.creaMappaturaBoxOriginale\(box, prefissiDerivati\);\n\s+me\.applicaRidimensionamento\(/g;
    assert.strictEqual((sorgente.match(chiamata) || []).length, 2);
});

const BOX_NUOVI = ["BOX101", "BOX104", "BOX107", "BOX114", "BOX115", "BOX130"];
const MARCHI = ["*Logo_ADQnaz*", "*Logo_BDP*", "*Logo_SDB*"];

function kitDelVolantinoEdro21() {
    const file = JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json"), "utf8"));
    return file.dbRidimensionamentiAllineamenti.modificheCssPerKit.filter(k => JSON.stringify(k.kit.kitTipoLavorazioniValide) === "[1]" && !(k.kit.canaliValidi || []).includes("BY"));
}

//TASK-108182e8: le regole del format di un marchio vogliono anche la margherita 2027: con il format B&F il server
//da' il logo del marchio senza la margherita, e il marchio resta un logo qualunque.
const MARGHERITA = "*27_Margherita_*";

function conUnMarchio(listSetCondizioni, conMargherita) {
    return JSON.stringify((listSetCondizioni || []).map(l => l.setCondizioni.map(c => c.elementiDaTrovare)))
        === JSON.stringify(MARCHI.map(m => [conMargherita ? [m, MARGHERITA] : [m]]));
}

const FORMAT_BEF = { etichetteReferenzaDaTrovare: ["RICHIAMO B&F"], etichetteReferenzaDaNonTrovare: ["ISTITUZIONALE"] };

function formatBeF(setCondizioni) {
    return setCondizioni.length === 1
        && JSON.stringify(setCondizioni[0].etichetteReferenzaDaTrovare) === JSON.stringify(FORMAT_BEF.etichetteReferenzaDaTrovare)
        && JSON.stringify(setCondizioni[0].etichetteReferenzaDaNonTrovare) === JSON.stringify(FORMAT_BEF.etichetteReferenzaDaNonTrovare)
        && setCondizioni[0].elementiDaTrovare.length === 0;
}

test("nei box nuovi di Edro21, con il format del marchio o il format B&F, la base cambia stile e margine_base si toglie", () => {
    const kit = kitDelVolantinoEdro21();
    assert.strictEqual(kit.length, 2);
    kit.forEach(k => BOX_NUOVI.forEach(codice => {
        const voce = k.operazioniPerBox.find(o => JSON.stringify(o.nomiBox) === JSON.stringify([codice]));
        assert.ok(voce, codice);
        assert.deepStrictEqual(voce.stiliOggetto.map(s => [s.elementi, s.stile, s.listSetCondizioni[0].setCondizioni[0].elementiDaTrovare]), [
            [["base"], "base_A-P_ADQnaz", ["*Logo_ADQnaz*", MARGHERITA]],
            [["base"], "base_A-P_BDP", ["*Logo_BDP*", MARGHERITA]],
            [["base"], "base_A-P_SDB", ["*Logo_SDB*", MARGHERITA]],
            [["base"], "base_A-P_B&F", []]
        ], codice);
        assert.ok(formatBeF(voce.stiliOggetto[3].listSetCondizioni[0].setCondizioni), codice);
        assert.strictEqual(voce.rimozioni.length, 1, codice);
        assert.deepStrictEqual(voce.rimozioni[0].elementi, ["margine_base"]);
        const insiemi = voce.rimozioni[0].listSetCondizioni;
        assert.ok(conUnMarchio(insiemi.slice(0, 3), true), codice);
        assert.strictEqual(insiemi.length, 5, codice);
        assert.ok(formatBeF(insiemi[3].setCondizioni), codice);
        //TASK-4af966a1: nel catalogo locale margine_base non c'e' mai.
        assert.strictEqual(insiemi[4].setCondizioni.length, 1, codice);
        assert.deepStrictEqual(insiemi[4].setCondizioni[0].etichetteReferenzaDaTrovare, ["CAT LOC"], codice);
        assert.deepStrictEqual(insiemi[4].setCondizioni[0].etichetteReferenzaDaNonTrovare, [], codice);
        assert.deepStrictEqual(insiemi[4].setCondizioni[0].elementiDaTrovare, [], codice);
    }));
});

/* ---- TASK-108182e8: il format B&F nel corpo del volantino, sulle regole vere del BOX101 ---- */

function voceDelBox101() {
    return kitDelVolantinoEdro21()[0].operazioniPerBox.find(o => JSON.stringify(o.nomiBox) === JSON.stringify(["BOX101"]));
}

function conGliStiliDelFormat(fn) {
    const aggiunti = ["base_A-P_B&F", "base_A-P_BDP"];
    aggiunti.forEach(n => { STILI_DEL_DOCUMENTO[n] = { name: n, isValid: true }; });
    try {
        fn();
    }
    finally {
        aggiunti.forEach(n => { delete STILI_DEL_DOCUMENTO[n]; });
    }
}

test("format B&F: con RICHIAMO B&F la base prende base_A-P_B&F e margine_base esce, anche con il logo di un marchio", () => {
    conGliStiliDelFormat(() => {
        //Il server da' il logo BDP senza la margherita: vince B&F.
        const box = boxFinto(["base", "margine_base", "foto_extra$logo_BassieFissi$tipo_3", "foto_extra$Logo_BDP$tipo_3"]);
        CssFramework.applicaStiliERimozioni(box, { allEtichette: ["FOOD", "RICHIAMO B&F"] }, [voceDelBox101()], null, []);
        assert.strictEqual(trova(box, "base").appliedObjectStyle.name, "base_A-P_B&F");
        assert.strictEqual(trova(box, "margine_base").isValid, false);
    });
});

test("format B&F: il B&F istituzionale e il focus B&F non cambiano la base", () => {
    conGliStiliDelFormat(() => {
        for (const etichette of [["RICHIAMO B&F", "ISTITUZIONALE"], ["IS BASSI E FISSI", "TIPO TEMA FOCUS"]]) {
            const box = boxFinto(["base", "margine_base", "foto_extra$logo_BassieFissi$tipo_3"]);
            CssFramework.applicaStiliERimozioni(box, { allEtichette: etichette }, [voceDelBox101()], null, []);
            assert.strictEqual(trova(box, "base").appliedObjectStyle.name, "base_A-P", etichette.join());
            assert.strictEqual(trova(box, "margine_base").isValid, true, etichette.join());
        }
    });
});

test("un focus B&F con il format di un marchio resta nel format del marchio", () => {
    conGliStiliDelFormat(() => {
        const box = boxFinto(["base", "margine_base", "foto_extra$logo_BassieFissi$tipo_3", "foto_extra$Logo_BDP$tipo_3", "foto_extra$27_Margherita_BDP$tipo_3"]);
        CssFramework.applicaStiliERimozioni(box, { allEtichette: ["IS BASSI E FISSI"] }, [voceDelBox101()], null, []);
        assert.strictEqual(trova(box, "base").appliedObjectStyle.name, "base_A-P_BDP");
        assert.strictEqual(trova(box, "margine_base").isValid, false);
    });
});

test("il logo di un marchio senza la sua margherita non fa il format del marchio", () => {
    conGliStiliDelFormat(() => {
        const box = boxFinto(["base", "margine_base", "foto_extra$Logo_BDP$tipo_3"]);
        CssFramework.applicaStiliERimozioni(box, { allEtichette: [] }, [voceDelBox101()], null, []);
        assert.strictEqual(trova(box, "base").appliedObjectStyle.name, "base_A-P");
        assert.strictEqual(trova(box, "margine_base").isValid, true);
    });
});

test("nei box nuovi di Edro21, con il logo del marchio, la margherita sta in alto a sinistra, il marchio 1 mm alla sua destra e gli altri loghi a destra 1 mm sotto il marchio", () => {
    kitDelVolantinoEdro21().forEach(k => BOX_NUOVI.forEach(codice => {
        const voce = k.operazioniPerBox.find(o => JSON.stringify(o.nomiBox) === JSON.stringify([codice]));
        const gruppo = nome => voce.allineamenti.find(g => g.nomeGruppo === nome);

        //Sostituiscono i gruppi omonimi di default solo con il logo del marchio nel box; TASK-108182e8: i loghi
        //anche con la margherita, che col format B&F manca.
        ["Loghi_SX", "Loghi_SX_FIX_IGP_DOP", "Loghi_DX"].forEach(nome => {
            assert.ok(gruppo(nome), codice + " " + nome);
            assert.ok(conUnMarchio(gruppo(nome).listSetCondizioni, true), codice + " " + nome);
        });
        assert.ok(conUnMarchio(gruppo("Margherita_marchio").listSetCondizioni, false), codice);

        //I20-1308, ciclo 2: la margherita si allinea prima del marchio, che la segue.
        const nomi = voce.allineamenti.map(g => g.nomeGruppo);
        assert.ok(nomi.indexOf("Margherita_marchio") < nomi.indexOf("Loghi_SX"), codice);

        ["Loghi_SX", "Loghi_SX_FIX_IGP_DOP"].forEach(nome => {
            const marchio = gruppo(nome);
            assert.deepStrictEqual(marchio.gruppoEtichette, MARCHI);
            //Un'etichetta e non il gruppo Margherita_marchio: di un gruppo il follow cerca le
            //etichette come chiavi esatte, e "*27_Margherita_*" non lo e'.
            assert.strictEqual(marchio.followAnchor.length, 1, codice + " " + nome);
            const accanto = marchio.followAnchor[0];
            assert.deepStrictEqual(accanto.nomiGruppiSeguiti, ["foto_extra*27_Margherita_*"]);
            assert.ok(!voce.allineamenti.some(g => g.nomeGruppo.startsWith("foto_extra")));
            assert.strictEqual(accanto.yAnchor, null);
            assert.strictEqual(accanto.xAnchor.allineaAlLato, 1, "il lato destro della margherita");
            assert.strictEqual(accanto.xAnchor.allineaLato, 0, "il lato sinistro del marchio");
            //Sul lato destro il motore sottrae la distanza: -1 e' 1 mm a destra.
            assert.strictEqual(accanto.xAnchor.distance, -1);
            //L'ancora statica resta come riserva, se la margherita non c'e'.
            assert.strictEqual(marchio.staticAnchor[0].yAnchor.allineaAlLato, 0, "in alto");
        });

        const margherita = gruppo("Margherita_marchio");
        assert.deepStrictEqual(margherita.gruppoEtichette, ["*27_Margherita_*"]);
        assert.strictEqual(margherita.staticAnchor[0].xAnchor.allineaAlLato, 0, "a sinistra");
        assert.strictEqual(margherita.staticAnchor[0].yAnchor.allineaAlLato, 0, "in alto");

        const altri = gruppo("Loghi_DX");
        assert.strictEqual(altri.staticAnchor[0].xAnchor.allineaAlLato, 1, "a destra");
        assert.deepStrictEqual(altri.followAnchor[0].nomiGruppiSeguiti, MARCHI);
        assert.strictEqual(altri.followAnchor[0].yAnchor.allineaAlLato, 1, "sotto il marchio");
        assert.strictEqual(altri.followAnchor[0].yAnchor.allineaLato, 0);
        //Sul lato basso il motore sottrae la distanza: con +1 i loghi salivano di 1 mm sul marchio.
        assert.strictEqual(altri.followAnchor[0].yAnchor.distance, -1, codice);
        //I loghi che nel format vecchio stavano a sinistra e quelli di destra; nessun marchio.
        ["*conad*", "*LOGO_filiera*", "*LOGO_bandiera_italiana*", "*dop*", "*igp*", "*logo_BassieFissi*"].forEach(e =>
            assert.ok(altri.gruppoEtichette.includes(e), codice + " " + e));
        MARCHI.forEach(m => assert.ok(!altri.gruppoEtichette.includes(m)));
    }));
});

test("nei box nuovi di Edro21 descrizione e riga al kg si provano in basso sempre, con le regole del vecchio fix foto", () => {
    //TASK-15145953: il cliente torna alla logica generale del vecchio fix foto di Edro21 (setCustomFixFoto,
    //poi la sequenza di I20-1240): i testi in basso si provano qualunque siano i loghi del box, e vince la
    //disposizione con piu' spazio per la foto. I20-1308 li spostava solo con BDP o SDB e un altro logo.
    //TASK-0daa6358: Istanta, salvando, scrive a null le chiavi che non usa; per il Plugin sono come assenti.
    const file = JSON.parse(fs.readFileSync(path.join(RADICE, "Istanta", "wwwroot", "external_source", "Edro21", "SourceFrameworkCss.json"), "utf8"),
        (chiave, valore) => valore === null ? undefined : valore);
    const fix = file.dbRidimensionamentiAllineamenti.fixFoto;
    const perBox = fix.perBox.filter(p => p.nomiBox.some(b => BOX_NUOVI.includes(b)));
    assert.deepStrictEqual(perBox.map(p => p.nomiBox), [["BOX101", "BOX104", "BOX107", "BOX115"], ["BOX114", "BOX130"]]);
    //I box a punti non spostano la descrizione: solo il fix foto del Plugin, come il vecchio BOX14.
    assert.strictEqual(perBox[1].modo, "semplice");
    assert.strictEqual(perBox[1].sequenza, undefined);
    //Ciclo 3 di I20-1308, resta: il gruppo della base dei modelli nuovi non e' un ostacolo.
    ["gruppo_base", "margine_base"].forEach(e => assert.ok(fix.elementiIgnorati.includes(e), e));

    const sequenza = perBox[0].sequenza;
    assert.deepStrictEqual(sequenza.map(p => p.tipo), ["simulazioni", "fixFoto"]);
    const variante = nome => sequenza[0].varianti.find(v => v.nome === nome);
    assert.deepStrictEqual(variante("testiALato"), { nome: "testiALato", passi: [] });
    const inBasso = variante("descrizioneInBasso");
    assert.deepStrictEqual(inBasso.passi, [{ tipo: "fase", fase: "descrizioneInBasso" }]);
    assert.strictEqual(inBasso.attivaEtichette, undefined);
    //Le condizioni della sequenza generale: c'e' la descrizione e non c'e' il logo degli antibiotici.
    assert.deepStrictEqual(inBasso.listSetCondizioni, fix.sequenza[0].varianti[1].listSetCondizioni);

    const casi = [
        { etichette: ["foto_extra$Logo_BDP$tipo_3", "foto_extra$27_Margherita_BDP$tipo_3", "foto_extra$conad_saporidintorniPQ$tipo_3"], inBasso: true },
        { etichette: ["foto_extra$Logo_BDP$tipo_3", "foto_extra$27_Margherita_BDP$tipo_3"], inBasso: true },
        { etichette: ["foto_extra$Logo_ADQnaz$tipo_3", "foto_extra$27_Margherita_ADQnaz$tipo_3"], inBasso: true },
        { etichette: [], inBasso: true },
        { etichette: ["foto_extra$LOGO_carneS_USOdiANTIBIOTICI$tipo_3"], inBasso: false }
    ];
    casi.forEach(caso => {
        const mappa = {};
        ["base", "descrizione", "campo_offerta_KgL_sconto", "rect_prezzi"].concat(caso.etichette).forEach(e => { mappa[e] = { eliminato: false }; });
        assert.strictEqual(CssFramework.checkAllConditions(mappa, {}, inBasso.listSetCondizioni, null), caso.inBasso, caso.etichette.join(", "));
    });

    //Si scarta per l'overflow della sola descrizione, come il vecchio fix: un KgL gia' in overset non
    //dipende dallo spostamento. I due testi non devono toccare i loghi ne' gli elementi del prezzo, ne'
    //uscire dalla base o dalla griglia.
    const scarta = inBasso.scartaSe;
    const testi = ["campo_offerta_KgL_sconto", "descrizione"];
    assert.deepStrictEqual(scarta.overflow, ["descrizione"]);
    assert.deepStrictEqual(scarta.fuoriBase, testi);
    assert.deepStrictEqual(scarta.rientroInGriglia, testi);
    assert.strictEqual(scarta.sovrapposizioni.length, 1);
    assert.deepStrictEqual(scarta.sovrapposizioni[0].elementi, testi);
    //Il compagno di blocco non e' un ostacolo: la descrizione gli sta sopra e scarterebbe sempre.
    assert.ok(!scarta.sovrapposizioni[0].con.includes("campo_offerta_KgL_sconto"));
    //Il vecchio fix si allineava a tutti i prezzi; qui si segue rect_prezzi e il resto lo protegge lo scarto.
    ["rect_prezzi", "LBL_Titolari", "BIS", "sottocosto", "LBL_quantitativi", "Range_Punti_*",
        "foto_extra*Logo_BDP*", "foto_extra*Logo_SDB*", "foto_extra*Logo_ADQnaz*", "foto_extra*27_Margherita_*", "foto_extra*conad*"].forEach(e =>
        assert.ok(scarta.sovrapposizioni[0].con.includes(e), e));
    //Tutti i loghi dello scarto della sequenza generale.
    fix.sequenza[0].varianti[1].scartaSe.sovrapposizioni[0].con.forEach(e => assert.ok(scarta.sovrapposizioni[0].con.includes(e), e));
});
