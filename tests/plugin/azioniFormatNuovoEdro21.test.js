/*
 * TASK-b6f30344: nei box del format nuovo di Edro21 le azioni del format vecchio non valgono.
 *
 * parseMeccanica_provvisorioCompiled (custom.js di Edro21) da' le azioni grafiche del format vecchio
 * legate alla meccanica: colori forzati di prezzo_offerta e sy_euro (Rosso prezzi, Nero_Prezzi,
 * Bianco), colori, bordi ed effetti della base, spostamenti del prezzo, riposizionamenti per INT/RIL,
 * allineamento della descrizione, ridimensionamenti. Nei box del format nuovo (BOX101 e i box speciali,
 * stato nuovoFormat acceso) non ne da' nessuna: vale lo stile di paragrafo e di carattere. Lo sfondo
 * del Parmigiano non si nasconde, mentre ADQ continua a nascondere logo e sfondo del Buono del Paese.
 * I box vecchi, e il BOX101 a stato spento, restano come prima.
 *
 * Il custom fa require('indesign'): le funzioni si prendono dal sorgente e si eseguono con contesto,
 * Utility e pluginMiddleware finti.
 *
 * Esecuzione: node --test tests/plugin/azioniFormatNuovoEdro21.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const custom = leggiFileDelPlugin("Agenzie/Edro21/custom.js").replace(/\r/g, "");

/// Il corpo di un metodo "    nome(parametri) {" del custom, fino alla sua chiusura "\n    },".
function corpoDelMetodo(firma) {
    const inizio = custom.indexOf("    " + firma + " {");
    assert.notStrictEqual(inizio, -1, firma + " non trovato");
    const fine = custom.indexOf("\n    },\n", inizio);
    return custom.substring(custom.indexOf("{", inizio) + 1, fine);
}

/// Le azioni di parseMeccanica_provvisorioCompiled per una ref nel box dato, con il contesto della
/// promo e gli stati di transizione dati. Restituisce anche il contesto, che la funzione puo' cambiare.
function azioni(ref, contesto, stati = ["nuovoFormat"], allEtichette = [], canale = "SS") {
    const Utility = { cercaChiaveContesto: (chiave, ctx) => ctx[chiave] };
    const pluginMiddleware = { getCampo: (campo) => (campo === "statiTransizione" ? stati : null) };
    const parse = new Function("Utility", "pluginMiddleware", "return function (objRef, allEtichette, canale) {" +
        corpoDelMetodo("parseMeccanica_provvisorioCompiled(objRef, allEtichette,canale)") + "};")(Utility, pluginMiddleware);
    const custom_ = {
        contesto_promo: Object.assign({}, contesto),
        meccanicaGrafica: new Function("objItem", corpoDelMetodo("meccanicaGrafica(objItem)")),
        baseDelFormatNuovo: new Function("objItem", "stati", corpoDelMetodo("baseDelFormatNuovo(objItem, stati)")),
        assegnaNuovoValoreContesto: (chiave, valore, ctx) => Object.assign({}, ctx, { [chiave]: valore })
    };
    const risultato = parse.call(custom_, Object.assign({ tema: "", tipo_tema: "", reparto: 0, settore: "" }, ref), allEtichette, canale);
    return { azioni: risultato.azioni, contesto: custom_.contesto_promo };
}

const descrivi = (lista) => lista.map(a => a.tipo + " " + a.campo_indd + (a.colore ? " " + a.colore : "") + (a.name ? " " + a.name : ""));

test("TP_FID: nel BOX101 nessuna azione, nel BOX6 sy_euro resta Rosso prezzi", () => {
    const volantino = { materiale: "VOL", tema: "" };

    assert.deepStrictEqual(azioni({ codiceBox: "BOX101", combinazioneAssegnata: "TP_FID" }, volantino).azioni, []);
    assert.ok(descrivi(azioni({ codiceBox: "BOX6", combinazioneAssegnata: "TP_FID" }, volantino).azioni).includes("color sy_euro Rosso prezzi"));
});

test("Bassi e Fissi nel corpo del volantino: nel BOX101 nessun colore, nel BOX1 i colori di prima", () => {
    const bassiFissi = { materiale: "BASSI&FISSI", tema: "" };

    assert.deepStrictEqual(azioni({ codiceBox: "BOX101", combinazioneAssegnata: "TP_MM" }, bassiFissi).azioni, []);
    assert.ok(descrivi(azioni({ codiceBox: "BOX1", combinazioneAssegnata: "TP_MM" }, bassiFissi).azioni).includes("color sy_euro Nero_Prezzi"));
});

test("punti bonus: nel BOX130 niente ridimensionamento di Range_Punti_1_cornice ne' stile della data", () => {
    const primaData = { materiale: "1a DATA", tema: "" };
    const vecchio = descrivi(azioni({ codiceBox: "BOX30", combinazioneAssegnata: "PUNTI_TP_bonus" }, primaData).azioni);

    //nel box vecchio le due azioni ci sono: il confronto ha senso
    assert.ok(vecchio.includes("resize Range_Punti_1_cornice"), vecchio.join(" | "));
    assert.ok(vecchio.includes("effect base Punti/Bonus 1a DATA"), vecchio.join(" | "));
    assert.deepStrictEqual(azioni({ codiceBox: "BOX130", combinazioneAssegnata: "PUNTI_TP_bonus" }, primaData).azioni, []);
});

test("tutti i box del format nuovo, e solo a stato acceso", () => {
    const volantino = { materiale: "VOL", tema: "" };
    for (const box of ["BOX101", "BOX104", "BOX107", "BOX114", "BOX115", "BOX130"]) {
        assert.deepStrictEqual(azioni({ codiceBox: box, combinazioneAssegnata: "TP_FID" }, volantino).azioni, [], box);
    }
    //a stato spento, o assente, il BOX101 ha le azioni di prima
    for (const stati of [["nuovoFormat [x]"], [], null]) {
        assert.ok(descrivi(azioni({ codiceBox: "BOX101", combinazioneAssegnata: "TP_FID" }, volantino, stati).azioni).includes("color sy_euro Rosso prezzi"), JSON.stringify(stati));
    }
});

test("con il tema LOC il materiale diventa VOL anche nel box del format nuovo", () => {
    const { azioni: lista, contesto } = azioni({ codiceBox: "BOX101", combinazioneAssegnata: "TP_MM" }, { materiale: "MZ", tema: "LOC" });

    assert.deepStrictEqual(lista, []);
    assert.strictEqual(contesto.materiale, "VOL");
});

test("lo sfondo del Parmigiano si nasconde solo fuori dal format nuovo; ADQ nasconde il Buono del Paese ovunque", () => {
    assert.match(custom, /else if \(formatoParmigiano && !baseDelFormatNuovo && nome_proprieta\.indexOf\("sfondo"\) == 0\) \{\s*(\/\/[^\n]*\s*)*pItem\.visible = false;/);
    //il ramo di ADQ non guarda il format: vale anche nei box nuovi
    assert.match(custom, /else if \(formatoArtistiQualita && this\.elementoBuonoDelPaese\(pItem\.label\)\) \{\s*(\/\/[^\n]*\s*)*pItem\.visible = false;/);
    //e la variabile del format nuovo e' calcolata prima del ciclo sugli elementi
    assert.ok(custom.indexOf("var baseDelFormatNuovo = this.baseDelFormatNuovo(objItem") < custom.indexOf("for (var $xa = 0; $xa < box.allPageItems.length; $xa++)"));
});
