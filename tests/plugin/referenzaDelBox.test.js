/*
 * La referenza di un box per i fix: la primaria attuale del suo gruppo.
 *
 * Il DNA del box porta l'idRec della primaria al momento dell'impaginazione. Dopo un cambio di
 * primaria da Foto P/S quell'idRec e' di una referenza non piu' primaria: il fix cercava "la primaria
 * con quell'idRec", non la trovava e ripiegava sull'intera risposta di getSchedaRef. Le regole sulla
 * referenza (FRESCHISSIMI a tutto box di Coop, regole CSS) non valevano fino al Reimpagina.
 *
 * IST-454: un box derivato ha lo stesso codice gruppo e idRec dell'originale, e lo distingue solo
 * l'idLavRec. Le schede in memoria valevano anche per l'altro box: il fix dell'originale prendeva i
 * meta del derivato, e viceversa. Ora contano solo le schede con l'idLavRec del box.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const { leggiFileDelPlugin } = require('./fileDelPlugin');

const schedaRef = require('../../plugin/schedaRef.js');

//Un gruppo di tre referenze impaginato con la primaria 101 (noFoto), poi primaria la 102.
const scheda = (idRec, codice, stato, etichette = []) => ({
    IdRec: idRec,
    recordInTracciato: { idRec: idRec, "Referenza.Codice": codice, "Scatto.CodiceGruppo": "A,B,C", StatoSelezione: stato, allEtichette: etichette }
});
const dopoIlCambio = () => [scheda(101, "A", 3), scheda(102, "B", 1, ["FRESCHISSIMI"]), scheda(103, "C", 3)];

test("dopo il cambio di primaria la referenza del box e' la primaria nuova", () => {
    const primaria = schedaRef.primariaDelBox(dopoIlCambio(), "A,B,C", "101");

    assert.strictEqual(primaria["Referenza.Codice"], "B");
    assert.deepStrictEqual(primaria.allEtichette, ["FRESCHISSIMI"]);
});

test("senza cambio, e senza idRec nel DNA, e' la primaria del gruppo", () => {
    const schede = [scheda(101, "A", 1), scheda(102, "B", 3)];
    assert.strictEqual(schedaRef.primariaDelBox(schede, "A,B,C", 101)["Referenza.Codice"], "A");
    assert.strictEqual(schedaRef.primariaDelBox(schede, "A,B,C", null)["Referenza.Codice"], "A");
    assert.strictEqual(schedaRef.primariaDelBox(schede, "A,B,C", "")["Referenza.Codice"], "A");
});

test("le schede di un'altra impaginazione dello stesso gruppo non valgono", () => {
    //Lo stesso gruppo impaginato anche nei soci: altri record, altri idRec.
    assert.strictEqual(schedaRef.primariaDelBox(dopoIlCambio(), "A,B,C", 201), null);
    assert.strictEqual(schedaRef.primariaDelBox(dopoIlCambio(), "X,Y", 101), null);
    assert.strictEqual(schedaRef.primariaDelBox(null, "A,B,C", 101), null);
});

test("l'idRec si legge anche dalla scheda, non solo dal record", () => {
    const schede = dopoIlCambio().map(s => ({ IdRec: s.IdRec, recordInTracciato: Object.assign({}, s.recordInTracciato, { idRec: undefined }) }));
    assert.strictEqual(schedaRef.primariaDelBox(schede, "A,B,C", 101)["Referenza.Codice"], "B");
});

//IST-454: la scheda di un derivato: i suoi record portano l'idLavRec (MenaboController, TASK-22d7fad2).
const delDerivato = (idLavRec) => dopoIlCambio().map(s => ({ IdRec: s.IdRec, recordInTracciato: Object.assign({}, s.recordInTracciato, { idLavRec: idLavRec }) }));

test("IST-454: la scheda del derivato non vale per l'originale, ne' quella dell'originale per il derivato", () => {
    assert.strictEqual(schedaRef.primariaDelBox(delDerivato(55), "A,B,C", 101), null);
    assert.strictEqual(schedaRef.primariaDelBox(delDerivato(55), "A,B,C", 101, 0), null);
    assert.strictEqual(schedaRef.primariaDelBox(delDerivato(55), "A,B,C", null), null);
    //Il derivato appena creato da Reimpagina box, con la scheda dell'originale ancora aperta.
    assert.strictEqual(schedaRef.primariaDelBox(dopoIlCambio(), "A,B,C", 101, 55), null);
});

test("IST-454: la scheda del derivato vale per quel derivato, anche con l'idLavRec scritto come testo", () => {
    assert.strictEqual(schedaRef.primariaDelBox(delDerivato(55), "A,B,C", 101, 55)["Referenza.Codice"], "B");
    assert.strictEqual(schedaRef.primariaDelBox(delDerivato(55), "A,B,C", 101, "55")["Referenza.Codice"], "B");
    assert.strictEqual(schedaRef.primariaDelBox(delDerivato("55"), "A,B,C", 101, 55)["Referenza.Codice"], "B");
    assert.strictEqual(schedaRef.primariaDelBox(delDerivato(55), "A,B,C", null, 55)["Referenza.Codice"], "B");
});

test("IST-454: la scheda di un derivato non vale per un altro derivato dello stesso record", () => {
    assert.strictEqual(schedaRef.primariaDelBox(delDerivato(55), "A,B,C", 101, 56), null);
});

test("IST-454: per l'originale un idLavRec assente, 0, \"0\" o nullo e' lo stesso", () => {
    for (const valore of [undefined, 0, "0", null, ""]) {
        assert.strictEqual(schedaRef.primariaDelBox(delDerivato(valore), "A,B,C", 101)["Referenza.Codice"], "B", String(valore));
    }
});

test("IST-454: con schede miste contano solo quelle con l'idLavRec del box", () => {
    //Non succede con le risposte di Istanta, che lo scrivono su tutti i record: si fissa il comportamento.
    const miste = [scheda(101, "A", 3), scheda(102, "B", 1), delDerivato(55)[2]];
    assert.strictEqual(schedaRef.primariaDelBox(miste, "A,B,C", 101)["Referenza.Codice"], "B");
    assert.strictEqual(schedaRef.primariaDelBox(miste, "A,B,C", 103, 55), null);
});

test("dalla risposta di Istanta si prende il record primario, con le sue etichette", () => {
    const risposta = { esito: true, records: dopoIlCambio() };

    const primaria = schedaRef.primariaDellaRisposta(risposta);

    assert.strictEqual(primaria["Referenza.Codice"], "B");
    assert.deepStrictEqual(primaria.allEtichette, ["FRESCHISSIMI"]);
    assert.strictEqual(schedaRef.primariaDellaRisposta({ esito: false, error: "x" }), null);
    assert.strictEqual(schedaRef.primariaDellaRisposta({ records: [scheda(101, "A", 3)] }), null);
    assert.strictEqual(schedaRef.primariaDellaRisposta(null), null);
});

test("referenzaDelBox e il Fix referenza usano la stessa ricerca, e la riserva da' il record", () => {
    const indexNew = leggiFileDelPlugin('indexNew.js').replace(/\r/g, '');
    const firma = "async function referenzaDelBox(box, ignoraInvalidazione = false) {";
    assert.ok(indexNew.includes(firma));
    const referenza = indexNew.substring(indexNew.indexOf(firma), indexNew.indexOf("\nfunction getSchedaRefAsync"));
    assert.match(referenza, /schedaRef\.primariaDelBox\(schedaRef\.schedeRefDati, codiceGruppo, idRec, DnaBox\.idLavRecDi\(dna\)\)/);
    assert.match(referenza, /return schedaRef\.primariaDellaRisposta\(await getSchedaRefAsync\(/);

    const fix = indexNew.substring(indexNew.indexOf("async function fixRefImpaginata("), indexNew.indexOf(firma));
    //IST-454: le misure originali solo per lo stesso box, letto prima di rifarlo, e con il suo idLavRec.
    assert.match(fix, /var idLavRec = DnaBox\.idLavRecDi\(dna\);/);
    assert.match(fix, /if \(eIlBoxAperto && schedaRef\.primariaDelBox\(schedaRef\.schedeRefDati, codiceGruppo, idRec, idLavRec\) != null\) \{\s*originalBounds = schedaRef\.refSelected\.boxOriginalBounds;/);
    assert.match(fix, /datiRef = schedaRef\.primariaDelBox\(schedaRef\.schedeRefDati, codiceGruppo, idRec, idLavRec\);\s*if \(datiRef == null\) \{\s*risposta = await getSchedaRefAsync\(schedaRef, codiceGruppo, idRec, idLavRec\);\s*datiRef = schedaRef\.primariaDellaRisposta\(risposta\);/);
    assert.match(fix, /"la referenza primaria del box non si trova"/);
    assert.doesNotMatch(fix + referenza, /getIdRecFromItemRef\(s\.recordInTracciato\) === idRec/);
});
