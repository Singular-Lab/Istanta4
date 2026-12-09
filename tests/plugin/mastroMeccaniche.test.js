/*
 * TASK-fd0583fd: in quali pagine mastro impaginaBox cerca il modello di un box.
 *
 * Prima cercava solo nella mastro "meccaniche" + la declinazione del cliente (per Edro21 _A per il
 * canale SC, _P per il volantino). I box del format nuovo di Edro21 stanno invece nella mastro
 * "Meccaniche" base, comune alle declinazioni, e uscivano con "Meccanica non trovata". Ora, per
 * ogni cliente e senza configurazione, si cerca prima nella mastro della declinazione e poi nella
 * base: un box che sta nella sua mastro declinata si trova li', come prima.
 *
 * indexNew.js richiede InDesign: la funzione si prende dal sorgente, come in
 * baseFormatNuovoEdro21.test.js.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const indexNew = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");

function mastriDelleMeccaniche() {
    const inizio = indexNew.indexOf("function mastriDelleMeccaniche(declinazione) {");
    assert.notStrictEqual(inizio, -1, "mastriDelleMeccaniche non trovata");
    const fine = indexNew.indexOf("\n}\n", inizio);
    const corpo = indexNew.substring(indexNew.indexOf("{", inizio) + 1, fine);
    return new Function("declinazione", corpo);
}

test("prima la mastro della declinazione, poi la mastro meccaniche base", () => {
    const mastri = mastriDelleMeccaniche();

    assert.deepStrictEqual(mastri("_P"), ["meccaniche_p", "meccaniche"]);
    assert.deepStrictEqual(mastri("_A"), ["meccaniche_a", "meccaniche"]);
    assert.deepStrictEqual(mastri("_BY"), ["meccaniche_by", "meccaniche"]);
});

test("senza declinazione la mastro e' una sola, la base", () => {
    const mastri = mastriDelleMeccaniche();

    assert.deepStrictEqual(mastri(""), ["meccaniche"]);
    assert.deepStrictEqual(mastri(null), ["meccaniche"]);
    assert.deepStrictEqual(mastri(undefined), ["meccaniche"]);
});

test("impaginaBox cerca nelle mastro in quell'ordine e lo dice quando non trova il box", () => {
    const inizio = indexNew.indexOf("async function impaginaBoxNelContesto(");
    assert.notStrictEqual(inizio, -1);
    const corpo = indexNew.substring(inizio, indexNew.indexOf("\n}\n", inizio));

    assert.match(corpo, /var nomiMastro = mastriDelleMeccaniche\(declinazioneMeccanica\);/);
    // Le mastro si confrontano per nome base, senza maiuscole, nell'ordine dell'elenco.
    assert.match(corpo, /nomiMastro\.forEach\(function \(nome\) \{[\s\S]*?String\(mastro\.baseName\)\.toLowerCase\(\) == nome/);
    assert.match(corpo, /for \(var i = 0; i < mastriInOrdine\.length; i\+\+\) \{\n\s+var masterSpread = mastriInOrdine\[i\];/);
    // Il vecchio confronto con una sola mastro non c'e' piu'.
    assert.doesNotMatch(corpo, /nomeMasterSpread/);
    assert.match(corpo, /mastro cercate: " \+ nomiMastro\.join\(", "\)/);
});
