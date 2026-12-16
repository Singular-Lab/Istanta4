/*
 * I20-1026: il formato Parmigiano Reggiano di Edro21, nella parte che decide il Plugin.
 *
 * Il server assegna a una ref Parmigiano tutti i loghi del formato. Qui si prova che le regole
 * del framework CSS di Edro21 (Istanta/wwwroot/external_source/Edro21/SourceFrameworkCss.json)
 * fanno vedere quelli giusti per la forma del box, li mettono dove chiede il cliente, e
 * riconoscono le sigle che il server scrive davvero. Poi il custom di Edro21, per lo stile della
 * base, e il fix foto, per la descrizione che non deve finire sui loghi.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const RADICE = path.join(__dirname, "..", "..");
const sovrastrutture = require("../../plugin/cssFramework/sovrastrutture.js");

function leggi(relativo) {
    return fs.readFileSync(path.join(RADICE, relativo), "utf8").replace(/\r/g, "");
}

const regole = JSON.parse(leggi("Istanta/wwwroot/external_source/Edro21/SourceFrameworkCss.json"));
const kit = regole.dbRidimensionamentiAllineamenti.modificheCssPerKit;
const kitVolantino = kit.filter(k => (k.kit.kitTipoLavorazioniValide || []).includes(1) && !(k.kit.canaliValidi || []).includes("BY"));

//Le sigle come le scrive il server (FormatoParmigianoEdro21 in AgenziaLib/Edro21.cs).
const edro21 = leggi("AgenziaLib/Edro21.cs");
function costante(nome) {
    const trovata = edro21.match(new RegExp("public const string " + nome + " = \"([^\"]+)\";"));
    assert.ok(trovata, nome + " non trovata in Edro21.cs");
    return trovata[1];
}
const SIGLA = {
    payoff: costante("SiglaPayoff"),
    caratteristiche: costante("SiglaCaratteristiche"),
    verticale: costante("SiglaTestoVerticale"),
    orizzontale: costante("SiglaTestoOrizzontale")
};

//Le label con cui il Plugin piazza i loghi: foto_extra$<sigla>$tipo_<tipo>, tipo 3 = Logo.
const label = sigla => "foto_extra$" + sigla + "$tipo_3";

//makeRegexFromGroupName di CssFramework: l'asterisco vale qualunque cosa, il resto e' letterale.
function regex(gruppo) {
    const pulito = gruppo.replace(/\[itemLink\]|\[exist\]/gi, "");
    return new RegExp("^" + pulito.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
}

function sovrastrutturaParmigiano(k) {
    const trovate = (k.sovrastrutture || []).filter(s => s.nome === "Parmigiano Reggiano");
    assert.strictEqual(trovate.length, 1, "una sola sovrastruttura Parmigiano per kit");
    return trovate[0];
}

/* ---- dove sta ---- */

test("la sovrastruttura Parmigiano c'e' nei due kit volantino, e non nel PoP", () => {
    assert.strictEqual(kitVolantino.length, 2);
    kitVolantino.forEach(sovrastrutturaParmigiano);

    const pop = kit.filter(k => (k.kit.kitTipoLavorazioniValide || []).includes(2));
    assert.ok(pop.length > 0);
    pop.forEach(k => assert.ok(!(k.sovrastrutture || []).some(s => s.nome === "Parmigiano Reggiano")));
});

test("si attiva sulla descrizione1 che dice Parmigiano Reggiano, come il server", () => {
    for (const k of kitVolantino) {
        const condizioni = sovrastrutturaParmigiano(k).listSetCondizioni;
        const vera = descrizione => condizioni.some(set => set.setCondizioni.every(c =>
            sovrastrutture.refConditionVera({ "Descrizioni.Descrizione1": descrizione }, c.refCondition)));

        assert.strictEqual(vera("PARMIGIANO REGGIANO DOP CONAD"), true);
        assert.strictEqual(vera("Parmigiano<br>Reggiano"), true);
        assert.strictEqual(vera("Grana Padano DOP"), false);
    }
});

/* ---- cosa si vede ---- */

//I loghi che la regola disattiva tiene fuori, per un box di quelle misure.
function disattivatiPerForma(k, larghezza, altezza) {
    const bounds = [0, 0, altezza, larghezza];
    const nascosti = [];
    for (const regola of sovrastrutturaParmigiano(k).operazioni.disattiva) {
        const vera = regola.listSetCondizioni.some(set => set.setCondizioni.every(c =>
            sovrastrutture.formaBoxConditionVera(bounds, c.formaBoxCondition)));
        if (!vera) continue;
        for (const [nome, sigla] of Object.entries(SIGLA)) {
            if (regola.elementi.some(e => regex(e).test(label(sigla)))) {
                nascosti.push(nome);
            }
        }
    }
    return nascosti.sort();
}

test("box standard: solo il payoff", () => {
    for (const k of kitVolantino) {
        assert.deepStrictEqual(disattivatiPerForma(k, 100, 100), ["caratteristiche", "orizzontale", "verticale"]);
    }
});

test("box alto: caratteristiche, testo verticale e payoff", () => {
    for (const k of kitVolantino) {
        assert.deepStrictEqual(disattivatiPerForma(k, 100, 160), ["orizzontale"]);
    }
});

test("box largo: caratteristiche, testo orizzontale e payoff", () => {
    for (const k of kitVolantino) {
        assert.deepStrictEqual(disattivatiPerForma(k, 160, 100), ["verticale"]);
    }
});

test("il payoff non e' mai disattivato", () => {
    for (const k of kitVolantino) {
        for (const regola of sovrastrutturaParmigiano(k).operazioni.disattiva) {
            assert.ok(!regola.elementi.some(e => regex(e).test(label(SIGLA.payoff))), regola.nomeGruppo);
        }
    }
});

/* ---- dove si mette ---- */

//I20-1113: la lettura dei livelli che, nel motore, mette ogni livello SOPRA il precedente, cosi' il
//livello 1 sta in basso. Si chiama righe_top_to_bottom, ed e' la 2: il nome si legge al contrario.
const LETTURA_LIVELLO_1_IN_BASSO = 2;

function allineamento(k, nome) {
    const trovato = sovrastrutturaParmigiano(k).operazioni.allineamenti.find(a => a.nomeGruppo === nome);
    assert.ok(trovato, nome);
    return trovato;
}

test("payoff e testi in basso a sinistra, fuori dalla traccia, il payoff sopra il testo", () => {
    for (const k of kitVolantino) {
        const gruppo = allineamento(k, "Parmigiano_SX_BOTTOM");
        const ancora = gruppo.staticAnchor[0];

        //x: lato sinistro del box; y: lato basso del box.
        assert.strictEqual(ancora.xAnchor.allineaAlLato, 0);
        assert.strictEqual(ancora.yAnchor.allineaAlLato, 1);
        //Ogni livello va al bordo sinistro per conto suo, come in Loghi_SX: senza, il gruppo si
        //sposta del minimo fra i livelli, quello del testo gia' vicino al bordo, e il payoff resta fermo.
        //In verticale si muovono insieme, cosi' restano impilati.
        assert.strictEqual(ancora.xAnchor.applyToSingleLevels, true);
        assert.strictEqual(ancora.yAnchor.applyToSingleLevels, false);
        assert.strictEqual(gruppo.evitaTracciaAllineamento.evitaTracciaBase, true);
        //I20-1113: il livello 1 (i testi) sta sotto il livello 2 (il payoff). Lo fa la lettura 2, come nei
        //Campi_DX che partono dal fondo: nel motore la 3 mette ogni livello SOTTO il precedente, e con lei il
        //testo finiva sopra il payoff (vedi il test sulle letture qui sotto). Qui prima c'era 3.
        assert.strictEqual(gruppo.letturaLivelli, LETTURA_LIVELLO_1_IN_BASSO);
        const livelloDi = sigla => gruppo.ordinamentoLivelli.find(l => l.elementi.some(e => regex(e).test(label(sigla)))).livello;
        assert.ok(livelloDi(SIGLA.verticale) < livelloDi(SIGLA.payoff));
        assert.ok(livelloDi(SIGLA.orizzontale) < livelloDi(SIGLA.payoff));
    }
});

test("il bollo dei mesi segue la foto dopo il fix foto, a un quarto dell'altezza, a filo del bordo destro", () => {
    for (const k of kitVolantino) {
        const gruppo = allineamento(k, "Parmigiano_BolloMesi");
        assert.strictEqual(gruppo.fase, "dopoFixFoto");

        const ancora = gruppo.followAnchor[0];
        assert.deepStrictEqual(ancora.nomiGruppiSeguiti, ["immagine*"]);
        assert.strictEqual(ancora.yAnchor.distancePercentuale, 25);
        assert.strictEqual(ancora.yAnchor.allineaAlLato, 0);
        assert.strictEqual(ancora.yAnchor.allineaLato, 0);
        assert.strictEqual(ancora.xAnchor.allineaAlLato, 1);
        assert.strictEqual(ancora.xAnchor.allineaLato, 1);
    }
});

test("il gruppo del bollo prende ogni bollo dei mesi e nessun altro logo", () => {
    const gruppo = allineamento(kitVolantino[0], "Parmigiano_BolloMesi");
    const prende = l => gruppo.gruppoEtichette.some(e => regex(e).test(l));

    for (const mesi of [12, 24, 48, 100]) {
        assert.ok(prende(label("Parmigiano_" + mesi + "M")), mesi);
    }
    for (const sigla of Object.values(SIGLA)) {
        assert.ok(!prende(label(sigla)), sigla);
    }
});

function postRidimensionamento(k, nome) {
    const trovato = sovrastrutturaParmigiano(k).operazioni.postRidimensionamenti.find(p => p.nomeGruppo === nome);
    assert.ok(trovato, nome);
    return trovato;
}

test("i loghi restano alla misura di impaginazione, tranne caratteristiche e testo orizzontale nel box largo", () => {
    //I20-1131: nel box largo le caratteristiche in alto a sinistra arrivavano sul payoff e il testo
    //orizzontale sotto i prezzi. Due post ridimensionamenti, uno per ciascuno: payoff, testo verticale
    //e bollo dei mesi restano alla misura di impaginazione.
    for (const k of kitVolantino) {
        const post = sovrastrutturaParmigiano(k).operazioni.postRidimensionamenti;
        assert.deepStrictEqual(post.map(p => p.nomeGruppo).sort(), ["Parmigiano_Caratteristiche_Largo", "Parmigiano_Testo_Largo"]);
        for (const p of post) {
            for (const sigla of [SIGLA.payoff, SIGLA.verticale]) {
                assert.ok(!p.gruppoEtichette.some(e => regex(e).test(label(sigla))), p.nomeGruppo + " " + sigla);
            }
            assert.ok(!p.gruppoEtichette.some(e => regex(e).test(label("Parmigiano_24M"))), p.nomeGruppo);
        }

        const altezza = postRidimensionamento(k, "Parmigiano_Caratteristiche_Largo");
        assert.ok(altezza.gruppoEtichette.every(e => regex(e).test(label(SIGLA.caratteristiche))));
        assert.ok(!altezza.gruppoEtichette.some(e => regex(e).test(label(SIGLA.orizzontale))));
        assert.strictEqual(altezza.ridimensionamenti.length, 1);
        const r = altezza.ridimensionamenti[0];
        assert.strictEqual(r.setHeight, "45%");
        assert.strictEqual(r.setWidth, null);
        assert.strictEqual(r.instructionX, null);
        assert.strictEqual(r.instructionY, null);
        soloForme({ nomeGruppo: altezza.nomeGruppo, listSetCondizioni: r.listSetCondizioni }, ["largo"]);
        //Il motore applica il fit finale di un post ridimensionamento senza guardare le condizioni:
        //qui non ce n'e', la proporzione la ripristina l'allineamento del box largo.
        assert.deepStrictEqual(altezza.finalFit, []);
    }
});

test("box orizzontale: il testo va a capo nello spazio a sinistra dei prezzi, con il corpo invariato", () => {
    //I20-1131: il testo orizzontale e' un TextFrame; largo quanto il box meno la colonna dei prezzi (la
    //descrizione e' larga quanto la colonna) e 9 mm di margini, alto abbastanza da non andare in
    //overflow, poi il riquadro si stringe sul testo. Il fit senza condizioni tocca solo lui, che
    //c'e' solo nei box larghi.
    for (const k of kitVolantino) {
        const testo = postRidimensionamento(k, "Parmigiano_Testo_Largo");
        assert.ok(testo.gruppoEtichette.length > 0);
        assert.ok(testo.gruppoEtichette.every(e => regex(e).test(label(SIGLA.orizzontale))));
        assert.ok(!testo.gruppoEtichette.some(e => regex(e).test(label(SIGLA.caratteristiche))));
        assert.strictEqual(testo.ridimensionamenti.length, 1);
        const r = testo.ridimensionamenti[0];
        assert.strictEqual(r.setWidth, "100%-descrizione[presente]-9");
        assert.strictEqual(r.setHeight, "50%");
        assert.strictEqual(r.instructionX, null);
        assert.strictEqual(r.instructionY, null);
        soloForme({ nomeGruppo: testo.nomeGruppo, listSetCondizioni: r.listSetCondizioni }, ["largo"]);
        //FRAME_TO_CONTENT: niente fit proporzionale, che su un riquadro di testo non fa niente.
        assert.strictEqual(testo.finalFit.length, 1);
        assert.ok(testo.finalFit[0].nomiElementi.every(e => regex(e).test(label(SIGLA.orizzontale))));
        assert.deepStrictEqual(testo.finalFit[0].fit, [0]);
    }
});

test("nel motore la larghezza del testo orizzontale lascia libera la colonna dei prezzi", () => {
    //Le misure della prova in InDesign (I20-1131): box [27, 291.5, 81.3, 400], descrizione larga 32 mm,
    //testo che parte da 294.3, riga al kg da 364.
    const Module = require("node:module");
    const caricaOriginale = Module._load;
    Module._load = function (richiesta) {
        return richiesta === "indesign" ? {} : caricaOriginale.apply(this, arguments);
    };
    let CssFramework;
    try {
        CssFramework = require("../../plugin/CssFramework.js");
    }
    finally {
        Module._load = caricaOriginale;
    }

    const espressione = postRidimensionamento(kitVolantino[0], "Parmigiano_Testo_Largo").ridimensionamenti[0].setWidth;
    const box = { geometricBounds: [27, 291.5, 81.3, 400] };
    const descrizione = { bounds: [27, 366.2, 48.8, 398.2], eliminato: false };

    const larghezza = CssFramework.calcolaValoreDimensione(espressione, "width", { descrizione }, box);
    assert.ok(Math.abs(larghezza - 67.5) < 0.001, String(larghezza));
    assert.ok(294.3 + larghezza < 364, "il testo finisce a " + (294.3 + larghezza));

    //Senza descrizione il termine non conta: resta il box meno i margini.
    assert.ok(Math.abs(CssFramework.calcolaValoreDimensione(espressione, "width", {}, box) - 99.5) < 0.001);
    const eliminata = { bounds: descrizione.bounds, eliminato: true };
    assert.ok(Math.abs(CssFramework.calcolaValoreDimensione(espressione, "width", { descrizione: eliminata }, box) - 99.5) < 0.001);
});

test("payoff e testi seguono il fondo del box al ridimensionamento, senza cambiare misura", () => {
    //Senza, restavano alla distanza dall'alto del box di partenza: restringendo un box alto il payoff
    //finiva sotto il fondo nuovo, gli allineamenti in basso si appoggiavano li' e i campi si
    //ammassavano; da alto a largo usciva dal tavolo di montaggio e followStaticAnchor si fermava.
    const SPOSTAMENTO_LINEARE = 2;
    for (const k of kitVolantino) {
        const ridimensionamenti = sovrastrutturaParmigiano(k).operazioni.ridimensionamenti;
        assert.strictEqual(ridimensionamenti.length, 1);
        const fondo = ridimensionamenti[0];
        assert.strictEqual(fondo.ridimensionamento.y, SPOSTAMENTO_LINEARE);
        assert.strictEqual(fondo.ridimensionamento.x, null);
        const prende = l => fondo.gruppoEtichette.some(e => regex(e).test(l));
        for (const sigla of [SIGLA.payoff, SIGLA.verticale, SIGLA.orizzontale]) {
            assert.ok(prende(label(sigla)), sigla);
        }
        //Le caratteristiche stanno in alto, con Loghi_DX, e il bollo segue la foto.
        assert.ok(!prende(label(SIGLA.caratteristiche)));
        assert.ok(!prende(label("Parmigiano_24M")));
    }
});

//I20-1308: nei box del format nuovo, con il logo di un marchio (ADQ, BDP, SDB), Loghi_DX raccoglie anche i
//loghi che nel format vecchio stavano a sinistra, impilati sotto le caratteristiche: queste restano al
//livello 6, sotto DOP e IGP, ma non sono piu' l'ultimo livello.
const delMarchioFormatNuovo = gruppo => (gruppo.listSetCondizioni || []).some(l => (l.setCondizioni || [])
    .some(c => (c.elementiDaTrovare || []).some(e => /Logo_(ADQnaz|BDP|SDB)/.test(e))));

test("le caratteristiche sono il livello 6 di ogni Loghi_DX dei kit volantino, sotto DOP e IGP", () => {
    let trovati = 0;
    let delMarchio = 0;
    for (const k of kitVolantino) {
        for (const voce of k.operazioniPerBox) {
            for (const gruppo of (voce.allineamenti || []).filter(a => a.nomeGruppo === "Loghi_DX")) {
                const livelli = gruppo.ordinamentoLivelli.map(l => l.livello);
                const caratteristiche = gruppo.ordinamentoLivelli.find(l => l.elementi.some(e => regex(e).test(label(SIGLA.caratteristiche))));
                const livelloDi = sigla => (gruppo.ordinamentoLivelli.find(l => l.elementi.includes(sigla)) || { livello: -1 }).livello;
                assert.ok(caratteristiche, "Loghi_DX di " + JSON.stringify(voce.nomiBox));
                assert.strictEqual(caratteristiche.livello, 6);
                assert.ok(caratteristiche.livello > livelloDi("*dop*") && caratteristiche.livello > livelloDi("*igp*"));
                assert.ok(gruppo.gruppoEtichette.some(e => regex(e).test(label(SIGLA.caratteristiche))));
                if (delMarchioFormatNuovo(gruppo)) {
                    delMarchio++;
                    continue;
                }
                assert.strictEqual(Math.max(...livelli), 6);
                trovati++;
            }
        }
    }
    //Due varianti (con e senza Conad) nelle regole generali, in BOX7 e in BOX12, per due kit.
    assert.strictEqual(trovati, 12);
    //I20-1308: una per ognuno dei sei box del format nuovo, per due kit.
    assert.strictEqual(delMarchio, 12);
});

/* ---- il custom di Edro21 e il fix foto ---- */

test("il custom di Edro21 applica base_A_Parmigiano per SC e base_P_Parmigiano per gli altri", () => {
    const custom = leggi("plugin/Agenzie/Edro21/custom.js");
    //I20-1064: il custom si carica dalla sua cartella, plugin/Agenzie/Edro21/.
    assert.match(custom, /const sovrastrutture = require\('\.\.\/\.\.\/cssFramework\/sovrastrutture'\);/);
    assert.match(custom, /sovrastrutture\.refConditionVera\(objItem, \[\{ campo: "Descrizioni\.Descrizione1", contiene: "parmigiano reggiano" \}\]\)/);
    assert.match(custom, /name: canale == "SC" \? "base_A_Parmigiano" : "base_P_Parmigiano"/);
    //Dopo gli altri stili della base: su una ref Parmigiano vince lui.
    assert.ok(custom.indexOf("base_P_Parmigiano") > custom.indexOf("base_P_VersoNatura"));
});

//Gli elementi che il fix foto di Edro21 tratta da ostacolo, come li scrive il CssFramework.
//TASK-9bf94d47: prima stavano nel custom (exceptionElementsToIgnoreFixFoto), ora nella sezione
//fixFoto generale delle regole.
function ostacoliFixFoto() {
    return regole.dbRidimensionamentiAllineamenti.fixFoto.eccezioniIgnorati;
}

test("payoff, testi e caratteristiche fanno da ostacolo al fix foto di Edro21", () => {
    //I20-1131: le caratteristiche in alto a sinistra del box largo finivano sotto la foto.
    const ostacoli = ostacoliFixFoto();
    for (const sigla of [SIGLA.payoff, SIGLA.verticale, SIGLA.orizzontale, SIGLA.caratteristiche]) {
        assert.ok(ostacoli.some(o => regex(o).test(label(sigla))), sigla);
    }
});

/* ---- il collaudo: la descrizione e i loghi ---- */

//Il fix foto di Edro21 spostava la descrizione in basso a sinistra, addosso al payoff.
//I20-1240: il fix non sta piu' nel custom: la variante "descrizioneInBasso" della sequenza del fix foto
//nel CssFramework si scarta se la descrizione tocca un logo (scartaSe.sovrapposizioni), e lo controlla
//SistemazioneFoto.motivoScarto. Qui la si prova con lo scartaSe vero del cliente e un box finto.
function motivoScarto(eccezioni = null) {
    const Module = require("node:module");
    const originale = Module._load;
    Module._load = function (richiesta) {
        return richiesta === "indesign" ? {} : originale.apply(this, arguments);
    };
    let SistemazioneFoto, CssFramework;
    try {
        SistemazioneFoto = require("../../plugin/sistemazioneFoto/sistemazioneFoto.js");
        CssFramework = require("../../plugin/CssFramework.js");
    }
    finally {
        Module._load = originale;
    }
    const cssSequenzaOperazioni = require("../../plugin/cssFramework/sequenzaOperazioni.js");
    const fixFoto = regole.dbRidimensionamentiAllineamenti.fixFoto;
    const variante = cssSequenzaOperazioni.normalizzaSequenza(fixFoto.sequenza)
        .find(p => p.tipo === "simulazioni").varianti.find(v => v.nome === "descrizioneInBasso");
    const scartaSe = eccezioni == null ? variante.scartaSe : Object.assign({}, variante.scartaSe, {
        sovrapposizioni: [{ elementi: ["descrizione"], con: eccezioni.map(e => "foto_extra" + e) }]
    });

    return function (box) {
        const realBounds = CssFramework.getRealBounds;
        const utility = global.Utility;
        CssFramework.getRealBounds = item => item.testo || item.geometricBounds;
        global.Utility = { parseLabel: l => (l.indexOf("foto_extra") === 0 ? l : l.split("$")[0]) };
        try {
            return SistemazioneFoto.motivoScarto(box, scartaSe);
        }
        finally {
            CssFramework.getRealBounds = realBounds;
            global.Utility = utility;
        }
    };
}

function boxCon(descrizione, altri) {
    const elementi = [Object.assign({ id: 1, constructorName: "TextFrame", overflows: false }, descrizione)]
        .concat(altri.map((a, i) => Object.assign({ id: i + 2 }, a)))
        .map(e => Object.assign({ isValid: true }, e));
    return { allPageItems: elementi };
}

test("la descrizione che tocca il payoff con il testo e' in conflitto", () => {
    const scarto = motivoScarto();
    const descrizione = { label: "descrizione", visible: true, geometricBounds: [50, 0, 90, 60], testo: [70, 0, 90, 40] };
    const payoff = { label: label(SIGLA.payoff), visible: true, geometricBounds: [80, 10, 95, 50] };

    assert.match(scarto(boxCon(descrizione, [payoff])), /descrizione tocca foto_extra\$Parmigiano_payoff/);
});

test("la descrizione che tocca le caratteristiche con il testo e' in conflitto, con gli ostacoli veri del cliente", () => {
    //I20-1131: le caratteristiche in alto a sinistra fanno da ostacolo anche per la descrizione.
    const scarto = motivoScarto(ostacoliFixFoto());
    const descrizione = { label: "descrizione", visible: true, geometricBounds: [0, 20, 30, 80], testo: [0, 20, 20, 60] };
    const caratteristiche = { label: label(SIGLA.caratteristiche), visible: true, geometricBounds: [1, 1, 40, 30] };
    assert.notStrictEqual(scarto(boxCon(descrizione, [caratteristiche])), null);

    //Il testo sta a destra delle caratteristiche: niente conflitto.
    const lontana = { label: "descrizione", visible: true, geometricBounds: [0, 20, 30, 80], testo: [0, 40, 20, 80] };
    assert.strictEqual(scarto(boxCon(lontana, [caratteristiche])), null);
});

test("conta il testo, non il riquadro; e un logo nascosto o che non fa da ostacolo non conta", () => {
    const scarto = motivoScarto();
    //Il riquadro tocca il payoff, il testo no.
    const descrizione = { label: "descrizione", visible: true, geometricBounds: [50, 0, 95, 60], testo: [50, 0, 70, 40] };
    const payoff = { label: label(SIGLA.payoff), visible: true, geometricBounds: [80, 10, 95, 50] };
    assert.strictEqual(scarto(boxCon(descrizione, [payoff])), null);

    const sopra = { label: "descrizione", visible: true, geometricBounds: [80, 10, 95, 50], testo: [80, 10, 95, 50] };
    const nascosto = { label: label(SIGLA.verticale), visible: false, geometricBounds: [80, 10, 95, 50] };
    const nonOstacolo = { label: label("Parmigiano_24M"), visible: true, geometricBounds: [80, 10, 95, 50] };
    assert.strictEqual(scarto(boxCon(sopra, [nascosto, nonOstacolo])), null);
});

test("il fix foto di Edro21 rimette la descrizione dov'era se tocca un logo", () => {
    //I20-1240: gli ostacoli della variante sono le foto extra fra le eccezioni degli ostacoli del fix
    //foto, come li guardava il custom; la variante scartata non vince e il box torna com'era.
    const fixFoto = regole.dbRidimensionamentiAllineamenti.fixFoto;
    const varianti = fixFoto.sequenza.find(p => p.tipo === "simulazioni").varianti;
    const con = varianti.find(v => v.nome === "descrizioneInBasso").scartaSe.sovrapposizioni.flatMap(r => r.con);
    for (const ostacolo of fixFoto.eccezioniIgnorati) {
        assert.ok(con.includes("foto_extra" + ostacolo), ostacolo);
    }
    const sistemazione = leggi("plugin/sistemazioneFoto/sistemazioneFoto.js").replace(/\r/g, "");
    assert.match(sistemazione, /var motivo = this\.motivoScarto\(box, variante\.scartaSe, statoPrima\);\s*if \(motivo != null\) \{[^}]*esiti\.push\(null\);/);
    //prima della variante successiva, o se non vince, il box torna com'era
    assert.match(sistemazione, /var tornaAllaBase = \(\) => \{\s*if \(corrente >= 0 && base != null\) \{\s*this\.ripristinaPosizioni\(base\.posizioni\);/);
});

/* ---- riapertura: sfondo nascosto e campi principali sulla traccia ---- */

test("nel formato Parmigiano il custom nasconde il campo sfondo quando lo visita, non con un'azione", () => {
    const custom = leggi("plugin/Agenzie/Edro21/custom.js");
    //Il formato si decide una volta, prima del ciclo sugli elementi del box.
    const calcolo = custom.indexOf('var formatoParmigiano = meccanica.indexOf("focus") < 0 && sovrastrutture.refConditionVera(objItem, [{ campo: "Descrizioni.Descrizione1", contiene: "parmigiano reggiano" }]);');
    const ciclo = custom.indexOf("for (var $xa = 0; $xa < box.allPageItems.length; $xa++) {");
    assert.ok(calcolo > 0 && calcolo < ciclo);
    //La base prende lo stile, lo sfondo si nasconde nel suo giro del ciclo.
    assert.match(custom, /if \(formatoParmigiano\) \{\s*var a_eff = \{ tipo: "effect", campo_indd: "base", name: canale == "SC" \? "base_A_Parmigiano" : "base_P_Parmigiano" \};/);
    //TASK-b6f30344: non nei box del format nuovo, dove lo sfondo e' sempre vuoto.
    assert.match(custom, /else if \(formatoParmigiano && !baseDelFormatNuovo && nome_proprieta\.indexOf\("sfondo"\) == 0\) \{[^}]*pItem\.visible = false;\s*\}/);
    //Non passa dalle azioni: nascono visitando la base, che puo' venire dopo lo sfondo.
    assert.doesNotMatch(custom, /"nascondi"/);
});

test("i gruppi principali evitano la traccia della base in tutti i box dei kit volantino, a distanza zero", () => {
    let trovati = 0;
    for (const k of kitVolantino) {
        for (const voce of k.operazioniPerBox) {
            const principali = (voce.allineamenti || []).filter(a => a.nomeGruppo === "Campi_DX" || a.nomeGruppo === "Campi_SX");
            //TASK-2c3a4901: nel BOX114 la traccia della base (base_MC) resta ma nessuna regola la evita.
            if (JSON.stringify(voce.nomiBox) === JSON.stringify(["BOX114"])) {
                const campiDx = principali.find(a => a.nomeGruppo === "Campi_DX");
                assert.ok(campiDx && campiDx.evitaTracciaAllineamento.evitaTracciaBase === false, "Campi_DX BOX114");
                continue;
            }
            for (const gruppo of principali) {
                const evita = gruppo.evitaTracciaAllineamento;
                assert.ok(evita && evita.evitaTracciaBase === true, gruppo.nomeGruppo + " " + JSON.stringify(voce.nomiBox));
                assert.strictEqual(evita.distance, 0, gruppo.nomeGruppo + " " + JSON.stringify(voce.nomiBox));
                trovati++;
            }
        }
    }
    assert.ok(trovati >= 20, "regole trovate: " + trovati);
});

/* ---- I20-1113: il box verticale ---- */

//I20-1113: la produzione ha chiesto, per il box verticale, le caratteristiche in alto a sinistra fuori
//dalla traccia e i prezzi all'altezza del payoff. Due regole della sovrastruttura, solo per la forma alta,
//dopo tutte le altre (ordine 999999).
//I20-1131: per il box largo una regola sua, con le caratteristiche in proporzione; restano anche il
//livello 6 dei Loghi_DX, l'ultimo: spostate, non lasciano buchi tra gli altri loghi.
const ORDINE_DOPO_LE_ALTRE = 1000000;

function soloForme(gruppo, forme) {
    const insiemi = gruppo.listSetCondizioni || [];
    assert.strictEqual(insiemi.length, 1, gruppo.nomeGruppo);
    const condizioni = insiemi[0].setCondizioni;
    assert.strictEqual(condizioni.length, 1, gruppo.nomeGruppo);
    assert.deepStrictEqual(condizioni[0].formaBoxCondition, [{ forme, rapporto: 1.6 }], gruppo.nomeGruppo);
}

function soloFormaAlta(gruppo) {
    soloForme(gruppo, ["alto"]);
}

//Le caratteristiche in alto a sinistra, fuori dalla traccia, dopo i Loghi_DX.
function caratteristicheInAltoASinistra(gruppo) {
    assert.strictEqual(gruppo.ordine, ORDINE_DOPO_LE_ALTRE);
    assert.ok(gruppo.gruppoEtichette.every(e => regex(e).test(label(SIGLA.caratteristiche))));
    const ancora = gruppo.staticAnchor[0];
    //x: lato sinistro; y: lato alto. A 1 mm, come Loghi_DX dall'altra parte.
    assert.strictEqual(ancora.xAnchor.allineaAlLato, 0);
    assert.strictEqual(ancora.xAnchor.allineaLato, 0);
    assert.strictEqual(ancora.yAnchor.allineaAlLato, 0);
    assert.strictEqual(ancora.yAnchor.allineaLato, 0);
    assert.strictEqual(ancora.xAnchor.distance, "1");
    assert.strictEqual(ancora.yAnchor.distance, "1");
    assert.strictEqual(gruppo.evitaTracciaAllineamento.evitaTracciaBase, true);
    assert.notStrictEqual(gruppo.bloccoUnico, true);
}

//Le regole della sovrastruttura con una condizione di forma che valgono per un box di quelle misure.
function regolePerForma(k, larghezza, altezza) {
    const bounds = [0, 0, altezza, larghezza];
    const operazioni = sovrastrutturaParmigiano(k).operazioni;
    const vale = insiemi => insiemi.some(set => set.setCondizioni.every(c =>
        sovrastrutture.formaBoxConditionVera(bounds, c.formaBoxCondition)));
    const allineamenti = operazioni.allineamenti
        .filter(a => (a.listSetCondizioni || []).length > 0 && vale(a.listSetCondizioni))
        .map(a => a.nomeGruppo);
    const post = operazioni.postRidimensionamenti
        .filter(p => p.ridimensionamenti.some(r => vale(r.listSetCondizioni || [])))
        .map(p => p.nomeGruppo);
    return allineamenti.concat(post).sort();
}

test("box verticale: le caratteristiche in alto a sinistra, fuori dalla traccia, dopo i Loghi_DX", () => {
    for (const k of kitVolantino) {
        const gruppo = allineamento(k, "Parmigiano_Caratteristiche_SX_TOP");
        soloFormaAlta(gruppo);
        caratteristicheInAltoASinistra(gruppo);
        assert.ok(gruppo.finalFit.some(f => f.nomiElementi.some(e => regex(e).test(label(SIGLA.caratteristiche)))));
    }
});

test("box orizzontale: le caratteristiche in alto a sinistra, fuori dalla traccia, in proporzione", () => {
    for (const k of kitVolantino) {
        const gruppo = allineamento(k, "Parmigiano_Caratteristiche_SX_TOP_Largo");
        soloForme(gruppo, ["largo"]);
        caratteristicheInAltoASinistra(gruppo);
        //PROPORTIONALLY e poi FRAME_TO_CONTENT: dopo l'altezza al 45% il logo si riduce senza deformarsi
        //e il riquadro lo stringe. CONTENT_TO_FRAME, quello del verticale, lo stirerebbe.
        assert.strictEqual(gruppo.finalFit.length, 1);
        assert.ok(gruppo.finalFit[0].nomiElementi.every(e => regex(e).test(label(SIGLA.caratteristiche))));
        assert.deepStrictEqual(gruppo.finalFit[0].fit, [2, 0]);
    }
});

test("ogni forma ha le sue regole: caratteristiche e prezzi nel verticale, caratteristiche nell'orizzontale", () => {
    for (const k of kitVolantino) {
        assert.deepStrictEqual(regolePerForma(k, 100, 160), ["Parmigiano_Caratteristiche_SX_TOP", "Parmigiano_Prezzi_Payoff"]);
        assert.deepStrictEqual(regolePerForma(k, 160, 100), ["Parmigiano_Caratteristiche_Largo", "Parmigiano_Caratteristiche_SX_TOP_Largo", "Parmigiano_Testo_Largo"]);
        assert.deepStrictEqual(regolePerForma(k, 100, 100), []);
    }
});

test("nel box orizzontale le caratteristiche al 45% lasciano posto a payoff e testo", () => {
    //Le misure della prova in InDesign (I20-1131, box da 54,3 mm): payoff 12,9 mm, testo orizzontale
    //5,8 mm su 82 mm di larghezza, che a 67,5 mm va a capo su circa una riga in piu' (7,7 mm); sopra il
    //payoff 1 mm di spazio fra i livelli e 1 mm dal bordo, sopra e sotto.
    const altezzaBox = 54.3;
    const altezza = postRidimensionamento(kitVolantino[0], "Parmigiano_Caratteristiche_Largo").ridimensionamenti[0].setHeight;
    const caratteristiche = altezzaBox * parseFloat(altezza) / 100;
    const sinistra = 1 + caratteristiche + 1 + 12.9 + 1 + 7.7 + 1;
    assert.ok(sinistra <= altezzaBox, sinistra + " mm su " + altezzaBox);
});

//TASK-141f1746: i box che una lista di condizioni esclude (boxInvalidi).
function boxEsclusi(listSetCondizioni) {
    return (listSetCondizioni || [])
        .flatMap(set => set.setCondizioni)
        .flatMap(c => c.boxCondition || [])
        .flatMap(b => b.boxInvalidi || []);
}

//TASK-fd0583fd: anche i box speciali del format nuovo (lotto 2: BOX104, BOX107, BOX115; lotto 3: BOX114, BOX130).
const BOX_DEL_FORMAT_NUOVO = ["BOX101", "BOX104", "BOX107", "BOX115", "BOX114", "BOX130"];

//TASK-108182e8: i loghi del Parmigiano hanno le posizioni del vecchio format anche nei box nuovi (richiesta del
//cliente del 2026-12-10). Resta fuori dai box nuovi solo la colonna dei prezzi allineata al payoff: li' i prezzi
//stanno in rect_prezzi con le regole del box.
test("il Parmigiano si applica a tutti i box, anche a quelli del format nuovo", () => {
    for (const k of kitVolantino) {
        assert.deepStrictEqual(boxEsclusi(sovrastrutturaParmigiano(k).listSetCondizioni), []);
        //Un solo insieme di condizioni: la descrizione Parmigiano Reggiano.
        const condizioni = sovrastrutturaParmigiano(k).listSetCondizioni;
        assert.strictEqual(condizioni.length, 1);
        assert.strictEqual(condizioni[0].setCondizioni.length, 1);
        const c = condizioni[0].setCondizioni[0];
        assert.deepStrictEqual(c.boxCondition, []);
        assert.strictEqual(c.refCondition[0].contiene, "parmigiano reggiano");
    }
});

test("nei box del format nuovo i prezzi non si allineano al payoff", () => {
    for (const k of kitVolantino) {
        const gruppo = allineamento(k, "Parmigiano_Prezzi_Payoff");
        assert.deepStrictEqual(boxEsclusi(gruppo.listSetCondizioni), BOX_DEL_FORMAT_NUOVO);
        //Le altre regole del Parmigiano non escludono nessun box.
        for (const a of sovrastrutturaParmigiano(k).operazioni.allineamenti.filter(a => a !== gruppo)) {
            assert.deepStrictEqual(boxEsclusi(a.listSetCondizioni), [], a.nomeGruppo);
        }
    }
});

test("box verticale: la colonna dei prezzi sale intera finche' il suo fondo e' sul fondo del payoff", () => {
    //Tutti gli elementi che un Campi_DX dei kit volantino puo' avere: il box ha i suoi, gli altri mancano.
    //TASK-141f1746: solo dei box a cui la colonna dei prezzi si applica; i box nuovi ne sono esclusi (boxInvalidi).
    const elementiCampiDX = new Set();
    for (const k of kitVolantino) {
        const esclusi = boxEsclusi(allineamento(k, "Parmigiano_Prezzi_Payoff").listSetCondizioni);
        for (const voce of k.operazioniPerBox) {
            if (voce.nomiBox.length > 0 && voce.nomiBox.every(b => esclusi.includes(b))) {
                continue;
            }
            for (const a of (voce.allineamenti || []).filter(a => a.nomeGruppo === "Campi_DX")) {
                (a.gruppoEtichette || []).forEach(e => elementiCampiDX.add(e));
            }
        }
    }
    assert.ok(elementiCampiDX.has("prezzo_offerta_gruppo"));

    for (const k of kitVolantino) {
        const gruppo = allineamento(k, "Parmigiano_Prezzi_Payoff");
        soloFormaAlta(gruppo);
        assert.strictEqual(gruppo.ordine, ORDINE_DOPO_LE_ALTRE);

        //Un blocco solo: niente ricomposizione per livelli, la disposizione di Campi_DX resta.
        assert.strictEqual(gruppo.bloccoUnico, true);
        for (const e of elementiCampiDX) {
            assert.ok(gruppo.gruppoEtichette.includes(e), "manca " + e);
        }
        assert.ok(gruppo.gruppoEtichette.includes("sy_etto"), "l'ALL'ETTO segue il prezzo");
        //I20-1201: anche il rettangolo rosso dell'etto, che la regola del box ancora in fondo alla base:
        //fuori dal blocco restava giu', sopra il testo verticale.
        assert.ok(gruppo.gruppoEtichette.includes("rect_etto"), "il rettangolo dell'etto segue il prezzo");

        //Solo in verticale, fondo su fondo, sull'etichetta del payoff: un gruppo con etichette a
        //asterisco non si risolve come gruppo seguito, l'etichetta si'.
        assert.strictEqual(gruppo.staticAnchor, null);
        assert.strictEqual(gruppo.followAnchor.length, 1);
        const segui = gruppo.followAnchor[0];
        assert.deepStrictEqual(segui.nomiGruppiSeguiti, ["*Parmigiano_payoff*"]);
        assert.ok(regex(segui.nomiGruppiSeguiti[0]).test(label(SIGLA.payoff)));
        assert.strictEqual(segui.xAnchor, null);
        assert.strictEqual(segui.yAnchor.allineaAlLato, 1);
        assert.strictEqual(segui.yAnchor.allineaLato, 1);
        assert.strictEqual(segui.yAnchor.distance, 0);
        //Come i Campi_DX: evita la traccia della base a distanza zero.
        assert.strictEqual(gruppo.evitaTracciaAllineamento.evitaTracciaBase, true);
        assert.strictEqual(gruppo.evitaTracciaAllineamento.distance, 0);
    }
});

test("le regole del box verticale vengono dopo quelle che sistemano payoff, loghi e prezzi", () => {
    for (const k of kitVolantino) {
        const sv = sovrastrutturaParmigiano(k);
        const sotto = allineamento(k, "Parmigiano_SX_BOTTOM");
        assert.ok(sotto.ordine < ORDINE_DOPO_LE_ALTRE);
        for (const voce of k.operazioniPerBox) {
            for (const a of (voce.allineamenti || []).filter(a => a.nomeGruppo === "Campi_DX" || a.nomeGruppo === "Loghi_DX")) {
                assert.ok(a.ordine < ORDINE_DOPO_LE_ALTRE, a.nomeGruppo + " " + JSON.stringify(voce.nomiBox));
            }
        }
        assert.ok(sv.operazioni.allineamenti.some(a => a.nomeGruppo === "Parmigiano_Prezzi_Payoff"));
    }
});

test("nel motore la lettura 2 mette ogni livello sopra il precedente, la 3 sotto", () => {
    //I20-1113: Parmigiano_SX_BOTTOM usava la 3 credendo dal nome che il livello 1 andasse in basso, e il
    //testo verticale finiva sopra il payoff. Qui si legge dal motore cosa fanno davvero le due letture.
    const motore = leggi("plugin/CssFramework.js");
    const letture = motore.substring(motore.indexOf("    enumLetturaLivelli(numericValue){"));
    assert.match(letture, /case 2:\s*return "righe_top_to_bottom";/);
    assert.match(letture, /case 3:\s*return "righe_bottom_to_top";/);

    const spazio = motore.substring(motore.indexOf("//ora applichiamo lo Spacing tra i gruppi se c'è"));
    //top_to_bottom: il fondo del livello va sopra la cima del precedente.
    assert.match(spazio, /case "righe_top_to_bottom":[\s\S]*?var spostamento = \(gruppoPrecedente\.bounds\[0\] - Spacing\) - gruppo\.bounds\[2\];/);
    //bottom_to_top: la cima del livello va sotto il fondo del precedente.
    assert.match(spazio, /case "righe_bottom_to_top":[\s\S]*?var spostamento = \(gruppoPrecedente\.bounds\[2\] \+ Spacing\) - gruppo\.bounds\[0\];/);

    //I Campi_DX partono dal fondo con la stessa lettura.
    for (const k of kitVolantino) {
        const generale = k.operazioniPerBox.find(v => (v.nomiBox || []).length === 0 && (v.allineamenti || []).some(a => a.nomeGruppo === "Campi_DX"));
        assert.ok(generale);
        assert.strictEqual(generale.allineamenti.find(a => a.nomeGruppo === "Campi_DX").letturaLivelli, LETTURA_LIVELLO_1_IN_BASSO);
    }
});

/* ---- TASK-2e79b332: Parmigiano con distintivita' TIPICO ---- */

/// Il criterio del custom, preso dal sorgente: il custom fa require('indesign') e sotto Node non si carica.
function formatTipicoDelParmigiano() {
    const custom = leggi("plugin/Agenzie/Edro21/custom.js").replace(/\r/g, "");
    const inizio = custom.indexOf("    formatTipicoDelParmigiano(etichette, meccanica) {");
    assert.notStrictEqual(inizio, -1, "formatTipicoDelParmigiano non trovata");
    const fine = custom.indexOf("\n    },\n", inizio);
    return new Function("etichette", "meccanica", custom.substring(custom.indexOf("{", inizio) + 1, fine));
}

test("il custom tiene il format tipico solo con l'etichetta PARMIGIANO TIPICO in un box _bdp, come il server", () => {
    const tipico = formatTipicoDelParmigiano();
    assert.strictEqual(tipico(["DIS.TIPICO", "PARMIGIANO TIPICO"], "PREZZO_MM_bdp"), true);
    assert.strictEqual(tipico(["PARMIGIANO TIPICO"], "percento_mm_BDP"), true);
    //Il tipico non scatta: resta il Parmigiano.
    assert.strictEqual(tipico(["PARMIGIANO TIPICO"], "PREZZO_MM_sottocosto"), false);
    //TIPICO_ con un brand non ha l'etichetta.
    assert.strictEqual(tipico(["DIS.TIPICO", "DIS.TIPICO_BRAND"], "PREZZO_MM_bdp"), false);
    assert.strictEqual(tipico(undefined, "PREZZO_MM_bdp"), false);
    assert.strictEqual(tipico(["PARMIGIANO TIPICO"], null), false);

    //L'etichetta e' la stessa del server, e il custom spegne il formato dopo averlo calcolato.
    assert.strictEqual(costante("EtichettaTipico"), "PARMIGIANO TIPICO");
    const custom = leggi("plugin/Agenzie/Edro21/custom.js").replace(/\r/g, "");
    const calcolo = custom.indexOf('var formatoParmigiano = meccanica.indexOf("focus") < 0');
    const spegne = custom.indexOf("if (formatoParmigiano && this.formatTipicoDelParmigiano(objItem.allEtichette, meccanica)) {\n            formatoParmigiano = false;");
    assert.ok(calcolo > 0 && spegne > calcolo);
    assert.ok(spegne < custom.indexOf("base_P_Parmigiano"), "prima di scegliere la base");
});

test("i prezzi seguono il payoff solo se il payoff c'e': con il format tipico non c'e'", () => {
    for (const k of kitVolantino) {
        const gruppo = sovrastrutturaParmigiano(k).operazioni.allineamenti.find(a => a.nomeGruppo === "Parmigiano_Prezzi_Payoff");
        assert.ok(gruppo, "Parmigiano_Prezzi_Payoff");
        for (const lista of gruppo.listSetCondizioni) {
            for (const condizione of lista.setCondizioni) {
                assert.deepStrictEqual(condizione.elementiDaTrovare, ["*Parmigiano_payoff*"]);
                //La condizione sulla forma resta.
                assert.deepStrictEqual(condizione.formaBoxCondition.map(f => f.forme), [["alto"]]);
            }
        }
    }
});

test("il bollo dei mesi resta nella sovrastruttura legata alla descrizione: lo posiziona anche con il tipico", () => {
    for (const k of kitVolantino) {
        const s = sovrastrutturaParmigiano(k);
        assert.ok(s.operazioni.allineamenti.some(a => a.nomeGruppo === "Parmigiano_BolloMesi"));
        assert.deepStrictEqual(s.listSetCondizioni.map(l => l.setCondizioni.map(c => c.elementiDaTrovare)), [[[]]]);
    }
});
