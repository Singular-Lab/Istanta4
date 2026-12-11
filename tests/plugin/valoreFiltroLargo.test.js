/*
 * I20-1241: nella finestra dei filtri di una pagina del Menabo' un valore lungo (per esempio il tema
 * "PROMO SOCI ESCLUSIVA RICORR.NATALE (UFI+TDM+A)") restava tagliato anche allargando il pannello:
 * la finestra si allargava, ma la tendina del valore restava di 200px, e con lei il suo menu, che
 * tagliava le voci.
 *
 * Ora nel Menabo' la tendina del valore, e il campo del valore libero che compare al suo posto,
 * prendono lo spazio libero della riga (flexGrow). La base resta di 200px: a pannello stretto la
 * riga e' quella di prima, e setPickerWidthHack la allarga ancora al passaggio del mouse leggendo
 * minWidth e maxWidth della tendina. Nel Consulta Tracciato la tendina non cambia; i campi di testo
 * li sistema TASK-939e580f, in fondo.
 *
 * addCriterio costruisce l'interfaccia con jQuery e i picker di UXP: si controlla il sorgente, come
 * per gli altri pezzi di filtri.js che non si eseguono sotto Node. La prova vera e' in InDesign.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const filtri = leggiFileDelPlugin("filtri.js").replace(/\r/g, "");
const addCriterio = filtri.substring(filtri.indexOf("    addCriterio(body, criterio = null, isTracciato = false) {"), filtri.indexOf("    creaPickerTemplateFiltro("));

//La costruzione di un elemento della riga: dalla sua classe fino all'elemento successivo.
function elemento(classe) {
    const inizio = addCriterio.indexOf(".addClass('" + classe + "')");
    assert.notStrictEqual(inizio, -1, classe + " non trovato: il test va aggiornato");
    return addCriterio.substring(inizio, addCriterio.indexOf(".on(", inizio));
}

test("nel Menabo' la tendina del valore prende lo spazio libero della riga, nel tracciato no", () => {
    assert.match(elemento("filtro-valore-tendina"), /\.css\(\{ width: '200px', flexGrow: \(isTracciato \? '0' : '1'\),/);
});

test("anche il valore libero prende lo spazio libero nel Menabo'; nel tracciato fino a 200px (TASK-939e580f)", () => {
    assert.match(elemento("filtro-valore-hidden"), /\.css\(\{ width: \(isTracciato\?'200px':'30%'\), flexGrow: '1',[^)]*maxWidth: \(isTracciato \? '200px' : ''\) \}\)/);
});

test("la tendina del valore tiene minWidth e maxWidth: a pannello stretto si allarga ancora al passaggio del mouse", () => {
    const inizio = addCriterio.indexOf(".addClass('filtro-valore-tendina')");
    const costruzione = addCriterio.substring(addCriterio.lastIndexOf("$('<sp-picker", inizio), inizio);
    assert.match(costruzione, /\$\('<sp-picker maxWidth="300px" minWidth="200px"><\/sp-picker>'\)/);
    assert.match(addCriterio, /if \(!isTracciato\)\{\s*criterioHtml\.find\("sp-picker"\)\.each\(function\(\)\{\s*Menu\.setPickerWidthHack\(\$\(this\)\);/);
});

test("chiave e operatore non cambiano larghezza", () => {
    assert.match(elemento("filtro-chiave"), /\.css\(\{ width: '200px', marginRight: '10px', fontSize:'10px' \}\)/);
    //TASK-939e580f: l'operatore resta 100px anche a pannello stretto, senza restringersi.
    assert.match(elemento("filtro-operatore"), /\.css\(\{ width: '100px', marginRight: '10px', flexShrink: '0' \}\)/);
});

/*
 * TASK-939e580f: nel Consulta Tracciato, con la chiave scritta a mano e il valore libero, il campo del
 * valore usciva dal riquadro oltre il bordo del pannello e la X del criterio non si vedeva: i due campi
 * di testo avevano 200px fissi e si restringeva solo l'operatore, ridotto alla freccina.
 */
test("nel tracciato i campi di testo della chiave e del valore dividono lo spazio libero fino a 200px e si restringono fino a 60px", () => {
    assert.match(elemento("filtro-chiave-hidden"), /\.css\(\{ width: \(isTracciato\?'200px':'30%'\),[^)]*flexGrow: \(isTracciato \? '1' : '0'\), flexShrink: '1', minWidth: '60px', maxWidth: \(isTracciato \? '200px' : ''\) \}\)/);
    assert.match(elemento("filtro-valore-hidden"), /\.css\(\{ width: \(isTracciato\?'200px':'30%'\), flexGrow: '1',[^)]*flexShrink: '1', minWidth: '60px', maxWidth: \(isTracciato \? '200px' : ''\) \}\)/);
});

test("le etichette che staccano gli elementi del criterio restano di 10px, senza prendersi lo spazio libero", () => {
    const etichette = addCriterio.match(/\$\('<label><\/label>'\)[\s\S]*?\.css\(\{[^}]*\}\)/g) || [];
    assert.strictEqual(etichette.length, 3, "le tre etichette del criterio: il test va aggiornato");
    etichette.forEach(etichetta => assert.match(etichetta, /\.css\(\{ marginRight: '10px', flexGrow: '0', flexShrink: '0' \}\)/));
});

test("la X che toglie il criterio non si restringe e resta visibile", () => {
    const inizio = addCriterio.indexOf(".html('&times;')");
    assert.notStrictEqual(inizio, -1, "X del criterio non trovata: il test va aggiornato");
    const stile = addCriterio.substring(inizio, addCriterio.indexOf(".on('click'", inizio));
    assert.match(stile, /flexShrink: '0'/);
});
