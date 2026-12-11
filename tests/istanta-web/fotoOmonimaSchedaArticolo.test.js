/*
 * TASK-c4b9a77a: una foto con lo stesso nome caricata dalla Scheda articolo.
 *
 * Il 10/12, caricando dalla Scheda articolo una foto con lo stesso nome della foto in uso, il caricamento
 * falliva con "fuori_sync" (un controllo pensato per il Plugin); con lo stesso nome di una foto non in
 * uso la sostituiva senza chiedere. Ora la pagina chiede prima a Istanta (SyncFoto/fotoOmonima) e, se il
 * nome c'e', domanda se sostituirla: OK carica con Sovrascrivi, Annulla non carica niente.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const Archivio = require('../../Istanta/wwwroot/js/archivio.js');

const sorgente = fs.readFileSync(path.join(__dirname, '..', '..', 'Istanta', 'wwwroot', 'js', 'archivio.js'), 'utf8').replace(/\r/g, '');

test('nessuna domanda se il nome non c\'e\' o il controllo non ha risposto', () => {
    assert.strictEqual(Archivio.domandaFotoOmonima({ esito: true, omonima: false }), null);
    assert.strictEqual(Archivio.domandaFotoOmonima(null), null);
    assert.strictEqual(Archivio.domandaFotoOmonima({ esito: false, omonima: true }), null);
});

test('la domanda nomina la foto e, se e\' quella in uso, dice che resta in uso', () => {
    assert.strictEqual(Archivio.domandaFotoOmonima({ esito: true, omonima: true, inUso: false, nome: '12345.psd' }),
        "Esiste gia' una foto con questo nome (12345.psd): sostituirla?\n\nOK per sostituirla, Annulla per non caricare niente.");
    assert.match(Archivio.domandaFotoOmonima({ esito: true, omonima: true, inUso: true, nome: '12345.psd' }),
        /OK per sostituirla \(e' la foto in uso: restera' in uso con il file nuovo\), Annulla per non caricare niente\.$/);
});

test('sostituire vuol dire caricare con Sovrascrivi, senza toccare gli altri dati', () => {
    const dati = Archivio.datiNuovaFotoArticolo('123', '12345.psd', { area: 'NORD', canale: 'GDO' });
    const sostituzione = Archivio.conSostituzione(dati);
    assert.strictEqual(sostituzione.uploadMethod, 1);
    assert.strictEqual(dati.uploadMethod, 0);
    assert.deepStrictEqual(Object.assign({}, sostituzione, { uploadMethod: 0 }), dati);
});

/// La pagina finta per CaricaChiedendoSeOmonima: Call.do risponde con esitoControllo, confirm con conferma.
function carica(esitoControllo, conferma) {
    const caricati = [];
    const domande = [];
    const avvisi = [];
    const prima = { Call: global.Call, showLoading: global.showLoading, hideLoading: global.hideLoading, confirm: global.confirm, alert: global.alert, FormData: global.FormData };
    global.showLoading = () => { };
    global.hideLoading = () => { };
    global.confirm = (testo) => { domande.push(testo); return conferma; };
    global.alert = (testo) => avvisi.push(testo);
    global.FormData = function () { this.dati = {}; this.append = (k, v) => { this.dati[k] = v; }; };
    global.Call = {
        do(controller, indirizzo, metodo, dati, mittente, callback) {
            assert.deepStrictEqual([controller, indirizzo, metodo], ['SyncFoto', 'fotoOmonima', 'GET']);
            assert.deepStrictEqual(dati, { codice: '123', nomeFile: '12345.psd' });
            callback(esitoControllo);
        },
        doWithUpload(controller, indirizzo, metodo, fd, mittente, callback) {
            caricati.push(fd.dati);
            callback({ esito: true });
        }
    };
    let dopo = 0;
    try {
        const scheda = Object.create(Archivio.prototype);
        scheda.CaricaChiedendoSeOmonima({ name: '12345.psd' }, Archivio.datiNuovaFotoExtra('123', 2, '12345.psd'), () => dopo++);
    }
    finally {
        Object.assign(global, prima);
    }
    return { caricati, domande, avvisi, dopo };
}

test('nome nuovo: si carica come prima, senza domande', () => {
    const r = carica({ esito: true, omonima: false }, true);
    assert.strictEqual(r.domande.length, 0);
    assert.strictEqual(r.caricati.length, 1);
    assert.strictEqual(r.caricati[0].uploadMethod, 0);
    assert.strictEqual(r.dopo, 1);
});

test('nome gia\' presente e OK: si carica con Sovrascrivi', () => {
    const r = carica({ esito: true, omonima: true, inUso: true, nome: '12345.psd' }, true);
    assert.strictEqual(r.domande.length, 1);
    assert.strictEqual(r.caricati.length, 1);
    assert.strictEqual(r.caricati[0].uploadMethod, 1);
    assert.strictEqual(r.dopo, 1);
});

test('nome gia\' presente e Annulla: non si carica niente', () => {
    const r = carica({ esito: true, omonima: true, nome: '12345.psd' }, false);
    assert.strictEqual(r.domande.length, 1);
    assert.strictEqual(r.caricati.length, 0);
    assert.strictEqual(r.dopo, 0);
});

test('controllo non riuscito: si avvisa e non si carica', () => {
    const r = carica({ esito: false, error: 'Codice o nome del file mancante' }, true);
    assert.deepStrictEqual(r.avvisi, ['Controllo del nome della foto non riuscito: Codice o nome del file mancante']);
    assert.strictEqual(r.caricati.length, 0);
});

test('foto del prodotto e foto extra passano tutte e due dal controllo del nome', () => {
    assert.match(sorgente, /ConfermaFotoArticolo\(\) \{[\s\S]*?this\.CaricaChiedendoSeOmonima\(file, dati, function \(\) \{/);
    assert.match(sorgente, /CaricaNuovaFotoExtra\(campo\) \{[\s\S]*?this\.CaricaChiedendoSeOmonima\(file, dati, function \(\) \{/);
    //Il caricamento vero e' in un posto solo.
    assert.strictEqual((sorgente.match(/"updateFotoFromIndd\/0"/g) || []).length, 1);
});
