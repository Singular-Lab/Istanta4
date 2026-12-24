/*
 * TASK-37e0eb6e: nei box bis di Edro21 sempre due foto, solo due. Istanta passa al Plugin al massimo la
 * primaria e una secondaria per le meccaniche NM (I20-1134, qualunque sia il box); quando c'e' una sola
 * foto, il CssFramework la duplica come foto secondaria (copia_foto_BIS). Il BOX7 del format vecchio la
 * duplicava gia'; il BOX107 del format nuovo no, e con una foto sola usciva con una foto.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const css = JSON.parse(fs.readFileSync(path.join(__dirname, "../../Istanta/wwwroot/external_source/Edro21/SourceFrameworkCss.json"), "utf8"));
const kit = css.dbRidimensionamentiAllineamenti.modificheCssPerKit;
const voce = (k, box) => (k.operazioniPerBox || []).find(v => JSON.stringify(v.nomiBox) === JSON.stringify([box]));

test("il BOX107 duplica la foto quando non c'e' la secondaria, con la stessa regola del BOX7, in ogni kit che ha il BOX7", () => {
    const kitConBis = kit.filter(k => voce(k, "BOX7") != null);
    assert.ok(kitConBis.length >= 2, "kit del volantino con il BOX7");
    for (const k of kitConBis) {
        const regolaBox7 = voce(k, "BOX7").duplicazioni.find(d => d.nomeGruppo === "copia_foto_BIS");
        assert.ok(regolaBox7, "copia_foto_BIS nel BOX7");
        const box107 = voce(k, "BOX107");
        assert.ok(box107, "BOX107 accanto al BOX7");
        const regola = box107.duplicazioni.find(d => d.nomeGruppo === "copia_foto_BIS");
        assert.deepStrictEqual(regola, regolaBox7);
    }
});

/*
 * IST-637: nel BOX107 la copia usciva davanti alla foto della referenza. Il BOX7 la manda dietro con
 * l'ordine copia_foto_BIS_dietro_alla_primaria; al BOX107 mancava, e la copia, nata per ultima,
 * restava sopra.
 */
test("nel BOX107 la foto secondaria, copia compresa, sta dietro la primaria come nel BOX7", () => {
    const kitConBis = kit.filter(k => voce(k, "BOX7") != null);
    assert.ok(kitConBis.length >= 2, "kit del volantino con il BOX7");
    for (const k of kitConBis) {
        const ordineBox7 = (voce(k, "BOX7").ordiniZ || []).find(o => o.nomeGruppo === "copia_foto_BIS_dietro_alla_primaria");
        assert.ok(ordineBox7, "ordine della copia nel BOX7");
        const ordine = (voce(k, "BOX107").ordiniZ || []).find(o => o.nomeGruppo === "copia_foto_BIS_dietro_alla_primaria");
        assert.deepStrictEqual(ordine, ordineBox7);
        assert.deepStrictEqual(ordine.etichette, ["foto_secondaria*"]);
        assert.strictEqual(ordine.posizione, "dietro");
        assert.deepStrictEqual(ordine.rispettoA, ["immagine*"]);
        assert.deepStrictEqual(ordine.listSetCondizioni, []);
    }
});

test("la copia nasce dalla foto, come secondaria marcata clone, solo senza un'altra secondaria", () => {
    for (const k of kit.filter(k => voce(k, "BOX107") != null)) {
        const regola = voce(k, "BOX107").duplicazioni.find(d => d.nomeGruppo === "copia_foto_BIS");
        assert.strictEqual(regola.etichettaSorgente, "immagine*");
        assert.strictEqual(regola.etichettaCopia, "foto_secondaria");
        assert.strictEqual(regola.marcaClone, true);
        assert.strictEqual(regola.mantieniSorgente, true);
        assert.deepStrictEqual(regola.listSetCondizioni.map(s => s.setCondizioni.map(c => c.elementiDaNonTrovare)), [[["foto_secondaria*"]]]);
    }
});
