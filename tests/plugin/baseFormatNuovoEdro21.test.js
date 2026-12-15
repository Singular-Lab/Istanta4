/*
 * TASK-ce622978: la base del BOX101 di Edro21 nel custom.
 *
 * Nel format nuovo (BOX101, stato di transizione nuovoFormat acceso nel SourceCustomPlugin) la base
 * non prende nessuno degli stili di oggi (SDB, BDP, Piacersi, Parmigiano, Artisti della Qualita',
 * colori, bordi): avra' regole sue. I box vecchi li tengono anche con lo stato acceso, perche' il
 * Lazio e i CAT Evento restano nel format vecchio.
 *
 * Il custom di Edro21 fa require('indesign'): la funzione si prende dal sorgente, il resto si
 * controlla sul sorgente, come in artistiQualitaEdro21.test.js.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const custom = leggiFileDelPlugin("Agenzie/Edro21/custom.js").replace(/\r/g, "");

function baseDelFormatNuovo() {
    const inizio = custom.indexOf("    baseDelFormatNuovo(objItem, stati) {");
    assert.notStrictEqual(inizio, -1, "baseDelFormatNuovo non trovata");
    const fine = custom.indexOf("\n    },\n", inizio);
    const corpo = custom.substring(custom.indexOf("{", inizio) + 1, fine);
    return new Function("objItem", "stati", corpo);
}

/// IST-456: la posizione della graffa che chiude il blocco aperto dalla prima "{" dopo da, contando le
/// graffe (nel ramo della base non ce ne sono dentro stringhe o regex).
function fineDelBlocco(testo, da) {
    let profondita = 0;
    for (let i = testo.indexOf("{", da); i >= 0 && i < testo.length; i++) {
        if (testo[i] === "{") {
            profondita++;
        }
        else if (testo[i] === "}" && --profondita === 0) {
            return i;
        }
    }
    assert.fail("il blocco che parte da " + da + " non si chiude");
}

test("il BOX101 con nuovoFormat acceso e' la base del format nuovo", () => {
    const formatNuovo = baseDelFormatNuovo();

    assert.strictEqual(formatNuovo({ codiceBox: "BOX101" }, ["nuovoFormat"]), true);
    assert.strictEqual(formatNuovo({ codiceBox: " box101 " }, ["altro", " NuovoFormat "]), true);
});

test("TASK-fd0583fd: anche i box speciali del format nuovo hanno la base del format nuovo", () => {
    const formatNuovo = baseDelFormatNuovo();

    for (const box of ["BOX104", "BOX107", "BOX114", "BOX115", "BOX130", " box130 "]) {
        assert.strictEqual(formatNuovo({ codiceBox: box }, ["nuovoFormat"]), true, box);
        assert.strictEqual(formatNuovo({ codiceBox: box }, ["nuovoFormat [x]"]), false, box + " a stato spento");
    }
});

test("con lo stato spento, o assente, il BOX101 tiene gli stili di oggi", () => {
    const formatNuovo = baseDelFormatNuovo();

    assert.strictEqual(formatNuovo({ codiceBox: "BOX101" }, ["nuovoFormat [x]"]), false);
    assert.strictEqual(formatNuovo({ codiceBox: "BOX101" }, ["[X] nuovoFormat"]), false);
    assert.strictEqual(formatNuovo({ codiceBox: "BOX101" }, []), false);
    assert.strictEqual(formatNuovo({ codiceBox: "BOX101" }, null), false);
});

test("i box vecchi tengono gli stili della base anche con lo stato acceso", () => {
    const formatNuovo = baseDelFormatNuovo();

    for (const box of ["BOX1", "BOX6", "BOX12", "BOX41", "BOX40", "BOX4", "BOX7", "BOX14", "BOX30", "BOX1010", "BOX10", ""]) {
        assert.strictEqual(formatNuovo({ codiceBox: box }, ["nuovoFormat"]), false, box);
    }
    assert.strictEqual(formatNuovo(null, ["nuovoFormat"]), false);
});

test("il ramo della base applica gli stili solo fuori dal format nuovo, e la condizione legge il SourceCustomPlugin", () => {
    assert.match(custom, /var baseDelFormatNuovo = this\.baseDelFormatNuovo\(objItem, pluginMiddleware\.getCampo\("statiTransizione"\)\);/);

    const ramo = custom.indexOf('if (nome_proprieta.indexOf("base") == 0) {');
    assert.notStrictEqual(ramo, -1);
    const guardia = custom.indexOf("if (!baseDelFormatNuovo && !baseNascosta) {", ramo);
    assert.ok(guardia > ramo && guardia - ramo < 120, "la guardia deve aprire il ramo della base");

    //Tutti gli stili della base stanno dentro la guardia: dopo la sua chiusura il ramo della base finisce.
    const fineGuardia = fineDelBlocco(custom, guardia);
    assert.match(custom.substring(fineGuardia + 1), /^\s*\}\s*else if \(/, "dopo la guardia il ramo della base deve chiudersi");
    const dentro = custom.substring(guardia, fineGuardia);
    for (const stile of ["base_A_SDB", "base_A_BDP", "base_A_Piacersi", "base_A_Parmigiano", "base_A_ADQnaz"]) {
        assert.ok(dentro.includes(stile), stile + " fuori dalla guardia");
    }
});
