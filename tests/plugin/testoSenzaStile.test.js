/*
 * TASK-b3d784d0: il testo senza stile di carattere nella preanalisi.
 *
 * La preanalisi ricompone il testo di un campo del box mettendo ogni tratto nel tag del suo stile di
 * carattere e lo confronta con il dato del server. Il testo senza stile ([Nessuno]) finiva dentro
 * <[Nessuno]>, mentre il dato riporta senza tag il testo che il server manda senza stile: il campo
 * risultava sempre diverso e il box veniva segnalato. Ora il testo senza stile si ricompone senza
 * tag; quello che il dato chiede dentro uno stile resta una differenza.
 *
 * Esecuzione: node --test tests/plugin/testoSenzaStile.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const confronti = require("../../plugin/confronti");

function tratto(nome, contenuto) {
    return { nome: nome, nomeCompleto: nome, contenuto: contenuto };
}

/// Come la preanalisi prima del confronto: senza spazi, a capo e <br>, apostrofi uguagliati, senza "°".
function pulito(testo) {
    return testo.replace(/[’']/g, "'").replace(/°/g, "").replace(/<br\s*\/?>|\s+|\n/gi, "");
}

function uguali(tratti, contenutoServer) {
    return pulito(confronti.ricomponiTratti(tratti)) === pulito(contenutoServer);
}

test("un campo tutto senza stile vale come il dato senza tag", () => {
    assert.strictEqual(confronti.ricomponiTratti([tratto("[Nessuno]", "Offerta valida fino al 31/12")]), "Offertavalidafinoal31/12");
    assert.strictEqual(uguali([tratto("[Nessuno]", "Offerta valida fino al 31/12")], "Offerta valida fino al 31/12"), true);
});

test("parte con stile e parte senza: il testo senza stile resta fuori dai tag", () => {
    const tratti = [tratto("DES_nome", "Biscotti"), tratto("[Nessuno]", " al burro")];
    assert.strictEqual(confronti.ricomponiTratti(tratti), "<DES_nome>Biscotti</DES_nome>alburro");
    assert.strictEqual(uguali(tratti, "<DES_nome>Biscotti</DES_nome> al burro"), true);
    //Anche col testo senza stile in mezzo.
    const inMezzo = [tratto("A", "uno"), tratto("[Nessuno]", " e "), tratto("B", "due")];
    assert.strictEqual(confronti.ricomponiTratti(inMezzo), "<A>uno</A>e<B>due</B>");
});

test("lo stile che il dato chiede e che il box non ha resta una differenza", () => {
    assert.strictEqual(uguali([tratto("[Nessuno]", "Biscotti")], "<DES_nome>Biscotti</DES_nome>"), false);
    //E il contrario: uno stile nel box dove il dato non ne chiede.
    assert.strictEqual(uguali([tratto("DES_nome", "Biscotti")], "Biscotti"), false);
});

test("[None], NESSUNO e lo stile vuoto valgono come [Nessuno]", () => {
    for (const nome of ["[None]", "NESSUNO", "", null, " [nessuno] "]) {
        assert.strictEqual(confronti.stileNessuno(nome), true, String(nome));
        assert.strictEqual(confronti.ricomponiTratti([tratto(nome, "Testo")]), "Testo", String(nome));
    }
    for (const nome of ["DES_nome", "NESSUNO_2", "Nessuno stile"]) {
        assert.strictEqual(confronti.stileNessuno(nome), false, nome);
    }
});

test("i tratti con stile si ricompongono come prima", () => {
    //Il tag si apre sul primo carattere che conta: un tratto di soli spazi non ne apre nessuno, e il
    //tratto dopo con lo stesso stile continua il tag di prima.
    const tratti = [tratto("A", "Mele "), tratto("B", "   "), tratto("A", "rosse"), tratto("C", "1 kg")];
    assert.strictEqual(confronti.ricomponiTratti(tratti), "<A>Melerosse</A><C>1kg</C>");
    assert.strictEqual(confronti.ricomponiTratti([]), "");
    assert.strictEqual(confronti.ricomponiTratti([tratto("A", "   ")]), "");
    //I caratteri speciali passano dalla decodifica.
    assert.strictEqual(confronti.ricomponiTratti([tratto("A", "x")], c => (c === "x" ? "y" : c)), "<A>y</A>");
});

test("i blocchi gialli della scheda ignorano il testo senza stile", () => {
    const tratti = [tratto("DES_nome", "Biscotti"), tratto("[Nessuno]", " al burro")];
    assert.deepStrictEqual(confronti.blocchiDescrizioneDiversi(tratti, "<DES_nome>Biscotti</DES_nome> al burro"),
        { diversi: [], mancanti: [], ordineDiverso: false });
    //Lo stile chiesto dal dato e assente nel box resta mancante.
    assert.deepStrictEqual(confronti.blocchiDescrizioneDiversi([tratto("[Nessuno]", "Biscotti")], "<DES_nome>Biscotti</DES_nome>").mancanti, ["DES_nome"]);
});

test("la preanalisi ricompone il campo con ricomponiTratti", () => {
    const sorgente = leggiFileDelPlugin("confronti.js").replace(/\r/g, "");
    assert.match(sorgente, /let trattiDelCampo = TestoTag\.trattiDiStileDelCampo\(campoBox1\);\s*let stringaRicomposta = confronti\.ricomponiTratti\(trattiDelCampo, carattere => me\.decodeSpecialCharacters\(carattere\)\);/);
    assert.doesNotMatch(sorgente, /currentCharacterStyle/);
});
