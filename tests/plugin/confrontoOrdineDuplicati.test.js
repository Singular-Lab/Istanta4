/*
 * IST-645: dopo Reimpagina dal Report Integrita' (o un'azione sul box con confronto) resta in pagina
 * il box di prima, e gli elementi che ci sono solo nel box rifatto vi si aggiungono duplicati.
 * Prima restavano al livello in cui li metteva InDesign: gruppo_base sopra i prezzi, LBL_Titolari del
 * box diventato B&F dietro la base. Ora vanno al livello che avevano nel box rifatto
 * (confronti.pianoOrdineDuplicati, applicato da confronti.riordinaDuplicati).
 *
 * Ordine dei livelli come pageItems di InDesign: il primo davanti, l'ultimo dietro.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const confronti = require("../../plugin/confronti");

/* ---- il piano ---- */

test("LBL_Titolari comparso nel box rifatto va davanti a gruppo_base", () => {
    const rifatto = ["descrizione", "LBL_Titolari", "rect_prezzi", "immagine", "gruppo_base"];
    const piano = confronti.pianoOrdineDuplicati(rifatto, ["LBL_Titolari"], ["gruppo_base", "descrizione", "rect_prezzi", "immagine"]);
    assert.deepStrictEqual(piano, [{ etichetta: "LBL_Titolari", riferimento: "rect_prezzi", posizione: "davanti" }]);
});

test("rect_prezzi preso dal box rifatto va davanti alla foto e alla base", () => {
    const rifatto = ["descrizione", "rect_prezzi", "immagine", "gruppo_base"];
    const piano = confronti.pianoOrdineDuplicati(rifatto, ["rect_prezzi"], ["gruppo_base", "immagine", "descrizione"]);
    assert.deepStrictEqual(piano, [{ etichetta: "rect_prezzi", riferimento: "immagine", posizione: "davanti" }]);
});

test("un elemento che nel box rifatto sta in fondo va dietro al primo che gli stava davanti", () => {
    const rifatto = ["descrizione", "immagine", "gruppo_base"];
    const piano = confronti.pianoOrdineDuplicati(rifatto, ["gruppo_base"], ["descrizione", "immagine"]);
    assert.deepStrictEqual(piano, [{ etichetta: "gruppo_base", riferimento: "immagine", posizione: "dietro" }]);
});

test("piu' elementi aggiunti vicini si fanno da riferimento, dal piu' arretrato", () => {
    const rifatto = ["descrizione", "LBL_Titolari", "rect_prezzi", "gruppo_base"];
    const piano = confronti.pianoOrdineDuplicati(rifatto, ["LBL_Titolari", "rect_prezzi", "gruppo_base"], ["descrizione"]);
    assert.deepStrictEqual(piano, [
        { etichetta: "gruppo_base", riferimento: "descrizione", posizione: "dietro" },
        { etichetta: "rect_prezzi", riferimento: "gruppo_base", posizione: "davanti" },
        { etichetta: "LBL_Titolari", riferimento: "rect_prezzi", posizione: "davanti" },
    ]);
});

test("gli elementi senza etichetta e quelli assenti dal box tenuto non fanno da riferimento", () => {
    const rifatto = ["LBL_Titolari", "", "logo_tolto", "gruppo_base"];
    const piano = confronti.pianoOrdineDuplicati(rifatto, ["LBL_Titolari"], ["gruppo_base"]);
    assert.deepStrictEqual(piano, [{ etichetta: "LBL_Titolari", riferimento: "gruppo_base", posizione: "davanti" }]);
});

test("senza elementi aggiunti il piano e' vuoto", () => {
    assert.deepStrictEqual(confronti.pianoOrdineDuplicati(["descrizione", "gruppo_base"], [], ["descrizione", "gruppo_base"]), []);
    assert.deepStrictEqual(confronti.pianoOrdineDuplicati(null, null, null), []);
});

/* ---- l'applicazione, su un gruppo finto che si comporta come InDesign ---- */

//Un gruppo con i figli in ordine di livello; bringToFront(rif) e sendToBack(rif) spostano il figlio
//subito davanti o subito dietro al riferimento, come in InDesign.
function gruppoFinto(etichette, primoId) {
    const gruppo = { isValid: true, figli: [] };
    etichette.forEach((label, i) => {
        const figlio = {
            id: primoId + i,
            label: label,
            isValid: true,
            bringToFront(rif) { gruppo.sposta(figlio, rif, 0); },
            sendToBack(rif) { gruppo.sposta(figlio, rif, 1); },
        };
        gruppo.figli.push(figlio);
    });
    gruppo.sposta = (figlio, rif, scarto) => {
        gruppo.figli.splice(gruppo.figli.indexOf(figlio), 1);
        gruppo.figli.splice(gruppo.figli.indexOf(rif) + scarto, 0, figlio);
    };
    gruppo.pageItems = { everyItem: () => ({ getElements: () => gruppo.figli.slice() }) };
    return gruppo;
}

const etichette = gruppo => gruppo.figli.map(f => f.label);
const senzaCodice = label => String(label).split("$")[0];

test("nel box tenuto LBL_Titolari e i prezzi tornano davanti a gruppo_base, come nel box rifatto", () => {
    const rifatto = gruppoFinto(["descrizione$1", "LBL_Titolari$1", "rect_prezzi$1", "immagine", "gruppo_base"], 100);
    //InDesign ha lasciato in fondo i duplicati: dietro a gruppo_base
    const tenuto = gruppoFinto(["descrizione$1", "immagine", "gruppo_base", "LBL_Titolari$1", "rect_prezzi$1"], 1);
    const duplicati = tenuto.figli.filter(f => f.label.startsWith("LBL_Titolari") || f.label.startsWith("rect_prezzi"));

    confronti.riordinaDuplicati(tenuto, rifatto, duplicati, senzaCodice);

    assert.deepStrictEqual(etichette(tenuto), ["descrizione$1", "LBL_Titolari$1", "rect_prezzi$1", "immagine", "gruppo_base"]);
});

test("i duplicati finiti davanti a tutto tornano anche loro al loro livello", () => {
    const rifatto = gruppoFinto(["descrizione", "rect_prezzi", "immagine", "gruppo_base"], 100);
    const tenuto = gruppoFinto(["gruppo_base", "descrizione", "immagine"], 1);
    //gruppo_base preso dal box rifatto e finito davanti (per esempio con lo stile B&F nuovo)
    const duplicati = [tenuto.figli[0]];

    confronti.riordinaDuplicati(tenuto, rifatto, duplicati, senzaCodice);

    assert.deepStrictEqual(etichette(tenuto), ["descrizione", "immagine", "gruppo_base"]);
});

test("senza duplicati il box tenuto non cambia", () => {
    const rifatto = gruppoFinto(["descrizione", "immagine", "gruppo_base"], 100);
    const tenuto = gruppoFinto(["immagine", "descrizione", "gruppo_base"], 1);

    assert.deepStrictEqual(confronti.riordinaDuplicati(tenuto, rifatto, [], senzaCodice), []);
    assert.deepStrictEqual(etichette(tenuto), ["immagine", "descrizione", "gruppo_base"]);
});

test("uno spostamento che InDesign rifiuta non ferma gli altri", () => {
    const rifatto = gruppoFinto(["LBL_Titolari", "rect_prezzi", "immagine", "gruppo_base"], 100);
    const tenuto = gruppoFinto(["immagine", "gruppo_base", "LBL_Titolari", "rect_prezzi"], 1);
    const [, , titolari, prezzi] = tenuto.figli;
    prezzi.bringToFront = () => { throw new Error("rifiutato"); };
    const erroreOriginale = console.error;
    console.error = () => {};
    try {
        confronti.riordinaDuplicati(tenuto, rifatto, [titolari, prezzi], senzaCodice);
    }
    finally {
        console.error = erroreOriginale;
    }

    //rect_prezzi resta dov'era, LBL_Titolari va comunque davanti a lui
    assert.deepStrictEqual(etichette(tenuto), ["immagine", "gruppo_base", "LBL_Titolari", "rect_prezzi"]);
});

test("il confronto riordina i duplicati subito dopo averli aggiunti al box tenuto", () => {
    const sorgente = require("node:fs").readFileSync(require.resolve("../../plugin/confronti"), "utf8").replace(/\r/g, "");
    const aggiunta = sorgente.indexOf("box1Duplicate = newGroup;\n");
    assert.notStrictEqual(aggiunta, -1, "aggiunta dei duplicati non trovata: il test va aggiornato");
    const dopo = sorgente.substring(aggiunta, sorgente.indexOf("\n                    }\n", aggiunta));
    assert.ok(dopo.includes("confronti.riordinaDuplicati(box1Duplicate, box2, listDuplicati)"));
});
