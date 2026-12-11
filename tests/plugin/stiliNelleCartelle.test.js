/*
 * TASK-bdf482dc: gli stili si cercano in tutte le cartelle del documento.
 *
 * I clienti mettono gli stili in cartelle, anche annidate: nel documento delle meccaniche di Edro21
 * 486 stili su 491 stanno in una cartella e 112 in una sottocartella. La mappa stili e i campi
 * compilati li nominano col solo nome, o con "Cartella.Nome" quando il server sa la cartella. Prima
 * "Nome" si cercava solo in radice e "Cartella.Nome" solo in una cartella di primo livello, e gli
 * stili spostati dal cliente non si trovavano piu'.
 *
 * Ora il nome basta, la cartella e' una preferenza. Fra piu' stili con lo stesso nome vince la
 * cartella scritta nel nome, poi quella prevalente nel modello del box, poi la radice, poi il primo
 * nell'ordine del pannello con un avviso.
 *
 * testoTag.js si carica sotto Node: la ricerca si prova con un documento finto; dove serve InDesign
 * (indexNew.js, utility.js, schedaArtwork.js) si prova sul sorgente.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const TestoTag = require(path.join(__dirname, "..", "..", "plugin", "testoTag.js"));

const CHIAVI = {
    paragrafo: { stili: "paragraphStyles", cartelle: "paragraphStyleGroups", gruppo: "ParagraphStyleGroup" },
    carattere: { stili: "characterStyles", cartelle: "characterStyleGroups", gruppo: "CharacterStyleGroup" },
    oggetto: { stili: "objectStyles", cartelle: "objectStyleGroups", gruppo: "ObjectStyleGroup" }
};

//Una collezione di InDesign: si scorre con everyItem().getElements(). letture conta quante volte si
//scorre, per vedere quando l'indice si ricostruisce.
function collezione(elementi, letture) {
    return {
        length: elementi.length,
        everyItem: () => ({ getElements: () => { if (letture) letture.n++; return elementi; } })
    };
}

//Un documento finto: per ogni tipo { stili: [nomi], cartelle: { nome: { stili, cartelle } } }.
//Ogni stile sa il suo padre, come in InDesign.
function documento(definizione, letture) {
    const doc = { constructorName: "Document" };
    Object.keys(CHIAVI).forEach(function (tipo) {
        const chiavi = CHIAVI[tipo];
        const riempi = function (contenitore, def) {
            const stili = (def.stili || []).map(nome => ({ name: nome, isValid: true, parent: contenitore, cartella: contenitore.name || "" }));
            const cartelle = Object.keys(def.cartelle || {}).map(function (nome) {
                const cartella = { name: nome, constructorName: chiavi.gruppo, parent: contenitore };
                riempi(cartella, def.cartelle[nome]);
                return cartella;
            });
            contenitore[chiavi.stili] = collezione(stili, letture);
            contenitore[chiavi.cartelle] = collezione(cartelle, letture);
        };
        riempi(doc, definizione[tipo] || {});
    });
    return doc;
}

function conDocumento(doc, prova) {
    const prima = global.docInLavorazione;
    global.docInLavorazione = doc;
    TestoTag._indiceStili = null;
    try {
        prova();
    }
    finally {
        global.docInLavorazione = prima;
        TestoTag._indiceStili = null;
    }
}

//Il documento delle meccaniche di Edro21, ridotto: le cartelle sono quelle vere.
function meccanicheEdro21() {
    return documento({
        paragrafo: {
            stili: ["[Paragrafo base]", "27_Etichetta"],
            cartelle: {
                "A-P_PROMO-BB-MC-CATLOC_2027": { stili: ["27_DES_Descrizione", "27_DIC_Rep_33"] },
                "LAZIO": { stili: ["DIC_Rep_33", "PREZ_CampoOfferta"] },
                "da aggiornare a indicazioni 27": { cartelle: { "CAT RIC": { stili: ["PREZ_NoSconto_boxetto_RIC"] } } }
            }
        },
        carattere: {
            stili: ["[Nessuno]"],
            cartelle: {
                "A-P_PROMO-BB-MC-CATLOC_2027": { stili: ["27_DES_descr_nome", "27_DES_descr_marca"] },
                "CAT EV ex SC": { stili: ["DES_descr_nome_SC"] },
                "LAZIO": { stili: ["DES_descr_marca"] },
                "vanno a morire": { cartelle: { "MC old": { stili: ["CPREZ_Fidelity_Euro_MC"] } } }
            }
        },
        oggetto: {
            stili: ["[Nessuno]"],
            cartelle: { "Etichette": { stili: ["Etichetta"] } }
        }
    });
}

test("uno stile in una cartella o in una sottocartella si trova col solo nome", () => {
    conDocumento(meccanicheEdro21(), () => {
        assert.strictEqual(TestoTag.parseStile("27_DES_descr_nome").cartella, "A-P_PROMO-BB-MC-CATLOC_2027");
        assert.strictEqual(TestoTag.parseStile("PREZ_NoSconto_boxetto_RIC", true).cartella, "CAT RIC");
        assert.strictEqual(TestoTag.parseStile("CPREZ_Fidelity_Euro_MC").cartella, "MC old");
        assert.strictEqual(TestoTag.parseStile("27_Etichetta", true).name, "27_Etichetta");
        //Paragrafo e carattere non si confondono: 27_DES_descr_nome e' solo di carattere.
        assert.strictEqual(TestoTag.parseStile("27_DES_descr_nome", true), null);
    });
});

test("la cartella scritta nel nome che non c'e' piu' non impedisce di trovare lo stile", () => {
    conDocumento(meccanicheEdro21(), () => {
        //Il server scrive "A." davanti agli stili _SC, il cliente li ha spostati in "CAT EV ex SC".
        const stile = TestoTag.parseStile("A.DES_descr_nome_SC");
        assert.strictEqual(stile.name, "DES_descr_nome_SC");
        assert.strictEqual(stile.cartella, "CAT EV ex SC");
    });
});

test("fra due stili con lo stesso nome vince la cartella scritta nel nome, anche annidata", () => {
    const doc = documento({
        carattere: {
            stili: ["DES_descr_nome"],
            cartelle: {
                "LAZIO": { stili: ["DES_descr_nome"] },
                "vanno a morire": { cartelle: { "MC old": { stili: ["DES_descr_nome"] } } }
            }
        }
    });
    conDocumento(doc, () => {
        assert.strictEqual(TestoTag.parseStile("LAZIO.DES_descr_nome").cartella, "LAZIO");
        assert.strictEqual(TestoTag.parseStile("MC old.DES_descr_nome").cartella, "MC old");
        //La forma che scrive la scheda ref, "cartella.nome" con la cartella che contiene lo stile.
        assert.strictEqual(TestoTag.parseStile(TestoTag.nomeCompletoStile("DES_descr_nome", "MC old")).cartella, "MC old");
    });
});

test("senza cartella nel nome vince la cartella prevalente del box, poi la radice", () => {
    const doc = documento({
        carattere: {
            stili: ["DES_descr_nome"],
            cartelle: { "LAZIO": { stili: ["DES_descr_nome"] }, "BY": { stili: ["DES_descr_nome"] } }
        }
    });
    conDocumento(doc, () => {
        assert.strictEqual(TestoTag.parseStile("DES_descr_nome", false, ["BY", "A-P_PROMO-BB-MC-CATLOC_2027"]).cartella, "BY");
        assert.strictEqual(TestoTag.parseStile("DES_descr_nome", false, ["CAT RIC", "LAZIO"]).cartella, "LAZIO");
        //Nessuna cartella del box ha lo stile: vince la radice.
        assert.strictEqual(TestoTag.parseStile("DES_descr_nome", false, ["CAT RIC"]).cartella, "");
        assert.strictEqual(TestoTag.parseStile("DES_descr_nome").cartella, "");
    });
});

test("le cartelle del box si calcolano solo se il nome e' in piu' cartelle", () => {
    const doc = documento({
        carattere: {
            cartelle: { "LAZIO": { stili: ["DES_descr_nome", "DES_descr_marca"] }, "BY": { stili: ["DES_descr_nome"] } }
        }
    });
    conDocumento(doc, () => {
        let calcoli = 0;
        const preferite = () => { calcoli++; return ["BY"]; };

        assert.strictEqual(TestoTag.parseStile("DES_descr_marca", false, preferite).cartella, "LAZIO");
        assert.strictEqual(calcoli, 0);
        assert.strictEqual(TestoTag.parseStile("DES_descr_nome", false, preferite).cartella, "BY");
        assert.strictEqual(calcoli, 1);
    });
});

test("senza preferenze ne' radice vince il primo nell'ordine del pannello, con un avviso solo", () => {
    const doc = documento({
        carattere: { cartelle: { "LAZIO": { stili: ["DES_descr_nome"] }, "BY": { stili: ["DES_descr_nome"] } } }
    });
    conDocumento(doc, () => {
        const avvisi = [];
        const log = console.log;
        console.log = messaggio => avvisi.push(String(messaggio));
        try {
            assert.strictEqual(TestoTag.parseStile("DES_descr_nome").cartella, "LAZIO");
            assert.strictEqual(TestoTag.parseStile("DES_descr_nome").cartella, "LAZIO");
        }
        finally {
            console.log = log;
        }
        assert.strictEqual(avvisi.length, 1);
        assert.match(avvisi[0], /DES_descr_nome presente in piu' cartelle \(LAZIO, BY\): uso LAZIO/);
    });
});

test("uno stile che non c'e' in nessuna cartella e' null, e non rifa' l'indice a ogni tratto", () => {
    const letture = { n: 0 };
    const doc = documento({ carattere: { cartelle: { "LAZIO": { stili: ["DES_descr_nome"] } } } }, letture);
    conDocumento(doc, () => {
        assert.strictEqual(TestoTag.parseStile("27_PezzConf_tris"), null);
        const dopoIlPrimo = letture.n;
        assert.strictEqual(TestoTag.parseStile("27_PezzConf_tris"), null);
        assert.strictEqual(letture.n, dopoIlPrimo, "il nome mancante non rifa' l'indice");
        assert.strictEqual(TestoTag.parseStile("LAZIO.27_PezzConf_tris"), null);
        const dopoLaCartella = letture.n;
        assert.strictEqual(TestoTag.parseStile("LAZIO.27_PezzConf_tris"), null);
        assert.strictEqual(letture.n, dopoLaCartella, "nemmeno con la cartella nel nome");
        assert.strictEqual(TestoTag.parseStile("DES_descr_nome").name, "DES_descr_nome");
        assert.strictEqual(letture.n, dopoLaCartella, "un nome presente si prende dall'indice");
    });
});

test("uno stile cancellato o aggiunto dopo la costruzione dell'indice si ritrova rifacendolo", () => {
    const doc = documento({ carattere: { cartelle: { "LAZIO": { stili: ["DES_descr_nome"] } } } });
    conDocumento(doc, () => {
        const primo = TestoTag.parseStile("DES_descr_nome");
        assert.strictEqual(primo.cartella, "LAZIO");

        //Il cliente lo sposta in BY: quello vecchio non e' piu' valido.
        primo.isValid = false;
        const by = { name: "BY", constructorName: "CharacterStyleGroup", parent: doc };
        by.characterStyles = collezione([{ name: "DES_descr_nome", isValid: true, parent: by, cartella: "BY" }]);
        by.characterStyleGroups = collezione([]);
        doc.characterStyleGroups = collezione([by]);

        assert.strictEqual(TestoTag.parseStile("DES_descr_nome").cartella, "BY");
    });
});

test("il documento cambiato ha il suo indice", () => {
    conDocumento(meccanicheEdro21(), () => {
        assert.notStrictEqual(TestoTag.parseStile("DES_descr_marca"), null);
        global.docInLavorazione = documento({ carattere: { stili: ["Altro"] } });
        assert.strictEqual(TestoTag.parseStile("DES_descr_marca"), null);
        assert.strictEqual(TestoTag.parseStile("Altro").name, "Altro");
    });
});

test("gli stili oggetto seguono la stessa regola", () => {
    conDocumento(meccanicheEdro21(), () => {
        assert.strictEqual(TestoTag.parseObjStile("Etichetta").cartella, "Etichette");
        assert.strictEqual(TestoTag.parseObjStile("Vecchia.Etichetta").cartella, "Etichette");
        assert.strictEqual(TestoTag.parseObjStile("Cornice"), null);
        //Con un documento passato a mano, come fa Utility.applyObjectStyle.
        const altro = documento({ oggetto: { stili: ["Cornice"] } });
        assert.strictEqual(TestoTag.parseObjStile("Cornice", null, altro).name, "Cornice");
    });
});

test("le cartelle prevalenti del box contano gli stili di tutto il box, non del solo riquadro", () => {
    const cartella = (nome, padre) => ({ name: nome, constructorName: "CharacterStyleGroup", parent: padre });
    const radice = { constructorName: "Document" };
    const catEv = cartella("CAT EV ex SC", radice);
    const nuovo = cartella("A-P_PROMO-BB-MC-CATLOC_2027", radice);
    const mcOld = cartella("MC old", cartella("vanno a morire", radice));
    const stile = padre => ({ name: "s", parent: padre });
    const riquadro = function (stiliParagrafo, stiliCarattere) {
        return {
            paragraphs: collezione(stiliParagrafo.map(s => ({ appliedParagraphStyle: s }))),
            textStyleRanges: collezione(stiliCarattere.map(s => ({ appliedCharacterStyle: s })))
        };
    };

    //Il BOX1 della mastro A: quasi tutto in CAT EV ex SC, la dicitura reparto nel format nuovo.
    const reparto = riquadro([stile(nuovo)], [stile(nuovo)]);
    const descrizione = riquadro([stile(catEv)], [stile(catEv), stile(catEv), stile(catEv)]);
    const prezzo = riquadro([stile(catEv)], [stile(catEv), stile(mcOld)]);
    const interno = { constructorName: "Group", textFrames: collezione([prezzo]), groups: collezione([]) };
    const box = { constructorName: "Group", parent: { constructorName: "Spread" }, textFrames: collezione([reparto, descrizione]), groups: collezione([interno]) };
    interno.parent = box;
    reparto.parent = box;
    prezzo.parent = interno;

    assert.deepStrictEqual(TestoTag.cartellePrevalentiDelBox(reparto), ["CAT EV ex SC", "A-P_PROMO-BB-MC-CATLOC_2027", "MC old"]);
    //Dal riquadro dentro il gruppo interno si risale al box intero.
    assert.deepStrictEqual(TestoTag.cartellePrevalentiDelBox(prezzo), ["CAT EV ex SC", "A-P_PROMO-BB-MC-CATLOC_2027", "MC old"]);
    assert.deepStrictEqual(TestoTag.cartelleDelloStile(stile(mcOld)), ["vanno a morire", "MC old"]);
    assert.deepStrictEqual(TestoTag.cartelleDelloStile({ name: "[Nessuno]", parent: radice }), []);

    //cartelleDelBoxDi le calcola una volta sola.
    const preferite = TestoTag.cartelleDelBoxDi(reparto);
    assert.strictEqual(preferite(), preferite());
});

test("impaginazione, etichette e stili oggetto passano dalla ricerca in tutte le cartelle", () => {
    const indexNew = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");
    assert.match(indexNew, /TestoTag\.parseStile\(parag, true, TestoTag\.cartelleDelBoxDi\(field\)\)/);
    assert.match(indexNew, /var parBase = TestoTag\.parseStile\(paragrafoBase, true\) \|\| doc\.paragraphStyles\.item\(paragrafoBase\);/);
    assert.match(indexNew, /var etichettaPar = TestoTag\.parseStile\("Etichetta", true\) \|\|/);
    assert.match(indexNew, /var etichettaObjStyle = TestoTag\.parseObjStile\("Etichetta"\) \|\|/);

    const schedaArtwork = leggiFileDelPlugin("schedaArtwork.js").replace(/\r/g, "");
    assert.match(schedaArtwork, /appliedParagraphStyle = TestoTag\.parseStile\("Etichetta", true\) \|\|/);

    const utility = leggiFileDelPlugin("utility.js").replace(/\r/g, "");
    const inizio = utility.indexOf("applyObjectStyle(doc, ctrl, style) {");
    const corpo = utility.substring(inizio, utility.indexOf("\n    },", inizio));
    assert.match(corpo, /let trovato = TestoTag\.parseObjStile\(style, null, doc\);/);
    assert.doesNotMatch(corpo, /for \(var o = 0; o < doc\.allObjectStyles\.length; o\+\+\)/);
});
