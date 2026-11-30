/*
 * TASK-6fb580d3: in Foto P/S i pulsanti di ogni referenza devono agire su quella referenza.
 *
 * EditFotoPrimarieSecondarie disegna una riga per referenza con un ciclo `for (var obj ...)`. I
 * gestori del clic (scarica la foto, ricollegala, togli il meta) leggevano codice, fotoNomeDato,
 * fotoRectangle e objItem, dichiarate con var: una sola variabile per tutto il ciclo, che al clic
 * vale l'ultima referenza. Sul gruppo 6101647,6102211 scaricare 6101647 scaricava 6102211.
 *
 * La foto scelta solo per la lavorazione (il meta) ha in Foto P/S e in Cambia foto la stessa
 * etichetta From_Meta con una X che toglie il meta. In Cambia foto sta in cima, costruita dal
 * record: il meta non e' nell'archivio dell'articolo, e se lo e' la foto d'archivio non si ripete.
 *
 * Esecuzione: node --test tests/plugin/fotoPsGestoriDelCiclo.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

global.Utility = global.Utility || { parseLabel: (label) => (label == null ? "" : String(label).split("$")[0]) };
const schedaRef = require("../../plugin/schedaRef");

function senzaCommenti(testo) {
    return testo.replace(/\r/g, "").replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n").map(riga => riga.replace(/^\s*\/\/.*$/, "")).join("\n");
}

//Il blocco che si apre alla prima graffa dopo `da`, fino alla graffa che lo chiude.
function blocco(testo, da) {
    const apertura = testo.indexOf("{", da);
    assert.ok(apertura >= 0);
    let profondita = 0;
    for (let i = apertura; i < testo.length; i++) {
        if (testo[i] === "{") profondita++;
        if (testo[i] === "}") {
            profondita--;
            if (profondita === 0) return testo.substring(apertura, i + 1);
        }
    }
    assert.fail("blocco non chiuso");
}

function cicloDelleRighe() {
    const sorgente = senzaCommenti(leggiFileDelPlugin("reperimentoFoto/schedaFoto.js"));
    const funzione = sorgente.indexOf("async EditFotoPrimarieSecondarie(box)");
    assert.ok(funzione >= 0, "EditFotoPrimarieSecondarie non trovata");
    const ciclo = sorgente.indexOf("for (var obj = 0; obj < schedaRef.length; obj++)", funzione);
    assert.ok(ciclo >= 0, "ciclo delle righe non trovato");
    return blocco(sorgente, ciclo);
}

//I corpi dei gestori del clic registrati dentro il ciclo.
function gestoriDelClic(ciclo) {
    const gestori = [];
    const re = /\.on\(\s*['"]click['"]\s*,\s*(async\s+)?function\s*\(/g;
    let m;
    while ((m = re.exec(ciclo)) != null) {
        gestori.push(blocco(ciclo, m.index));
    }
    return gestori;
}

test("le variabili lette dai gestori del clic non sono var del ciclo", () => {
    let ciclo = cicloDelleRighe();
    //Una var dichiarata dentro un gestore e' sua, non del ciclo (es. Cambia foto legge data-codice).
    for (const corpo of gestoriDelClic(ciclo)) {
        ciclo = ciclo.replace(corpo, "{}");
    }
    for (const nome of ["codice", "fotoNomeDato", "fotoRectangle"]) {
        assert.doesNotMatch(ciclo, new RegExp("\\bvar\\s+" + nome + "\\s*="), nome + " dichiarata con var nel ciclo");
    }
});

test("nessun gestore del clic legge objItem, che al clic vale l'ultima referenza", () => {
    const gestori = gestoriDelClic(cicloDelleRighe());
    assert.ok(gestori.length >= 4, "attesi i gestori di download, ricollegamento e meta, trovati " + gestori.length);
    for (const corpo of gestori) {
        assert.doesNotMatch(corpo, /\bobjItem\b/, corpo.substring(0, 120));
    }
});

test("il controllo riconosce davvero un gestore che legge una var del ciclo", () => {
    const finto = "for (var obj = 0; obj < 2; obj++) { var codice = 1; x.on('click', function () { f(objItem['a'], codice); }); }";
    const gestori = gestoriDelClic(blocco(finto, 0));
    assert.strictEqual(gestori.length, 1);
    assert.match(gestori[0], /\bobjItem\b/);
    assert.match(blocco(finto, 0), /\bvar\s+codice\s*=/);
});

/* ---- la foto del meta ---- */

test("una referenza con meta mostra in Cambia foto la foto del record", () => {
    const meta = schedaRef.fotoDelMetaNelCambioFoto({ "Foto.IsMeta": true, "Foto.Nome": "IMG_9717.png", "Foto.guidid": "guid-meta" });
    assert.strictEqual(meta.Nome, "IMG_9717.png");
    assert.strictEqual(meta.GuidId, "guid-meta");
});

test("senza meta, o con il meta senza foto, Cambia foto resta com'era", () => {
    assert.strictEqual(schedaRef.fotoDelMetaNelCambioFoto(null), null);
    assert.strictEqual(schedaRef.fotoDelMetaNelCambioFoto({ "Foto.IsMeta": false, "Foto.Nome": "6101647_1_T5.psd", "Foto.guidid": "g" }), null);
    assert.strictEqual(schedaRef.fotoDelMetaNelCambioFoto({ "Foto.IsMeta": true, "Foto.Nome": "", "Foto.guidid": "g" }), null);
    assert.strictEqual(schedaRef.fotoDelMetaNelCambioFoto({ "Foto.IsMeta": true, "Foto.Nome": null }), null);
});

test("la foto d'archivio scelta come meta esce dalle liste, le altre restano", () => {
    const meta = schedaRef.fotoDelMetaNelCambioFoto({ "Foto.IsMeta": true, "Foto.Nome": "6101647_1_T5.psd", "Foto.guidid": "guid-a" });
    assert.strictEqual(meta.eLaStessaDi({ GuidId: "guid-a", Nome: "6101647_1_T5.psd" }), true);
    assert.strictEqual(meta.eLaStessaDi({ GuidId: "guid-b", Nome: "6101647_1_T5.psd" }), false);
    assert.strictEqual(meta.eLaStessaDi(null), false);
    //Senza GUID nel record non si toglie niente: meglio una foto ripetuta che una sparita.
    const senzaGuid = schedaRef.fotoDelMetaNelCambioFoto({ "Foto.IsMeta": true, "Foto.Nome": "x.psd" });
    assert.strictEqual(senzaGuid.eLaStessaDi({ GuidId: "", Nome: "x.psd" }), false);
});

test("Foto P/S e Cambia foto usano la stessa etichetta con la X, che toglie il meta della sua referenza", () => {
    const sorgente = senzaCommenti(leggiFileDelPlugin("reperimentoFoto/schedaFoto.js"));
    const ciclo = cicloDelleRighe();
    assert.match(ciclo, /const codiceDelMeta = objItem\["Referenza\.Codice"\];/);
    assert.match(ciclo, /me\.etichettaFromMeta\(false, function \(\) \{\s*me\.chiediDiTogliereIlMeta\(codiceDelMeta\);/);
    //L'etichetta sta in un contenitore a blocco, sopra la foto della riga.
    assert.match(ciclo, /postoEtichetta\.append\(me\.etichettaFromMeta\(false,[\s\S]*?iconCol\.append\(postoEtichetta\);/);

    const cambiaFoto = blocco(sorgente, sorgente.indexOf("async openModalCambiaFoto(codice)"));
    assert.match(cambiaFoto, /me\.etichettaFromMeta\(true,/);
    assert.match(cambiaFoto, /me\.chiediDiTogliereIlMeta\(codice\)/);
    //La scheda del meta va in cima e la funzione si ferma li': la foto d'archivio non diventa "attuale".
    assert.match(cambiaFoto, /if \(fotoDelMeta != null\) \{[\s\S]*?buildMetaCard\(\$\('#sectionFotoAttuale'\)\);[\s\S]*?return;\s*\}/);

    //La X non lascia arrivare il clic alla scheda, che in Cambia foto sceglierebbe la foto.
    const etichetta = blocco(sorgente, sorgente.indexOf("etichettaFromMeta(sfondoChiaro, togliIlMeta)"));
    assert.match(etichetta, /e\.stopPropagation\(\);\s*togliIlMeta\(\);/);
});
