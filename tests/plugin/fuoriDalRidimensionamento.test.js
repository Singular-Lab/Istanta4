/*
 * IST-589: il Fix referenza ridimensiona solo gli elementi del modello del box.
 *
 * L'impaginazione ridimensiona alla cella il modello vuoto, e solo dopo aggiunge loghi automatici
 * (foto_extra$..., simbolo$...), copie delle duplicazioni e cloni. Il Fix referenza trova il box gia'
 * composto: la regola foto_extra* di Edro21, che sposta di tutto l'ingrandimento, portava i loghi a
 * meta' del box ingrandito. cssComposizioneBox.fuoriDalRidimensionamento dice chi resta fermo, e
 * CssFramework.applicaRidimensionamento lo salta.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const cssComposizioneBox = require("../../plugin/cssFramework/composizioneBox.js");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

//Le etichette del modello del BOX107 di Edro21 misurate in InDesign (parseLabel).
const modello = new Set(["immagine", "LBL_Reparto", "campo_offerta_KgL_sconto", "LBL_Titolari", "descrizione", "BIS",
    "rect_prezzi", "M_MM", "prezzo_offerta", "sy_euro", "gruppo_base", "margine_base", "base", "sfondo", "sy_ombra"]);
const fuori = (etichetta, prefissi = []) => cssComposizioneBox.fuoriDalRidimensionamento(etichetta, modello, prefissi);

test("i loghi automatici, che l'impaginazione aggiunge dopo il ridimensionamento, restano fermi", () => {
    assert.strictEqual(fuori("foto_extra$27_Margherita_BDP$tipo_3"), true);
    assert.strictEqual(fuori("foto_extra$Logo_BDP$tipo_3"), true);
    assert.strictEqual(fuori("foto_extra$conad_saporidintorni$tipo_3"), true);
    assert.strictEqual(fuori("simbolo$BIO$tipo_1"), true);
});

test("gli elementi del modello si ridimensionano, anche rinominati impaginandoli", () => {
    assert.strictEqual(fuori("descrizione"), false);
    assert.strictEqual(fuori("rect_prezzi"), false);
    assert.strictEqual(fuori("campo_offerta_KgL_sconto"), false);
    //Il riquadro immagine del modello prende il codice della foto.
    assert.strictEqual(fuori("immagine$4118948"), false);
});

test("copie delle duplicazioni e cloni restano fermi, anche se la sorgente e' nel modello", () => {
    assert.strictEqual(fuori("sy_ombra$4118948", ["sy_ombra$"]), true);
    assert.strictEqual(fuori("descrizione$clone"), true);
    //Il prefisso da solo non e' una copia.
    assert.strictEqual(fuori("sy_ombra", ["sy_ombra$"]), false);
});

test("un elemento che il modello non ha resta fermo", () => {
    assert.strictEqual(fuori("segnalazioni"), true);
    assert.strictEqual(fuori("$senzaNome"), true);
});

test("senza modello, o senza etichetta, nessuno resta fermo: il ridimensionamento e' quello di prima", () => {
    assert.strictEqual(cssComposizioneBox.fuoriDalRidimensionamento("foto_extra$Logo_BDP$tipo_3", null, []), false);
    assert.strictEqual(cssComposizioneBox.fuoriDalRidimensionamento("", modello, []), false);
    assert.strictEqual(cssComposizioneBox.fuoriDalRidimensionamento(null, modello, []), false);
    //Le etichette del modello possono arrivare anche come elenco.
    assert.strictEqual(cssComposizioneBox.fuoriDalRidimensionamento("foto_extra$x$tipo_3", ["descrizione"], []), true);
});

test("applicaRidimensionamento salta gli elementi fuori dal modello prima di cercarne la regola", () => {
    const sorgente = leggiFileDelPlugin("CssFramework.js").replace(/\r/g, "");
    const inizio = sorgente.indexOf("    applicaRidimensionamento(box, boxInGrigliaBounds, mappaBoxOriginale, itemRef, DBallineamenti, DBDef, etichetteDelModello = null, prefissiDerivati = []) {");
    assert.ok(inizio > 0, "firma di applicaRidimensionamento");
    const corpo = sorgente.substring(inizio, sorgente.indexOf("\n    },\n", inizio));
    const salto = corpo.indexOf("cssComposizioneBox.fuoriDalRidimensionamento(item.label, etichetteDelModello, prefissiDerivati)");
    const regola = corpo.indexOf("var ridimensionamentoElemento = null;");
    assert.ok(salto > 0 && regola > salto, "il salto viene prima della ricerca della regola");
    //Le due strade di applicaRidimensionamentoCss passano etichette e prefissi.
    const chiamate = sorgente.split("me.applicaRidimensionamento(box, boxInGrigliaBounds, mappaBoxOriginale, itemRef, DB, DBDef, etichetteDelModello, prefissiDerivati);").length - 1;
    assert.strictEqual(chiamate, 2);
});
