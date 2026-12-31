/*
 * TASK-bf5029a5: le foto da post produrre che nel sync non partono (gia' in uscita, gia' in archivio con la
 * sovrascrittura spenta, non scelte) vanno nel registro, una volta sola, contate con le sincronizzate e
 * scritte "Da post produrre (non sincronizzata)". Senza foto da sincronizzare il registro non si scrive e
 * la pagina avvisa l'operatore.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');

const SyncFoto = require('../../Istanta/wwwroot/js/syncfoto.js');

const riga = (filename, stato, daPostProdurre, sincronizza = false, synced = false) =>
    ({ rec: { filename, stato, daPostProdurre, zipDirOrigin: 'zip1', md5: 'x', idRecView: '1_x' }, sincronizza, synced });

test('prende le ferme da post produrre dei tre casi, con i soli campi del registro', () => {
    const ferme = SyncFoto.fermeDaPostProdurre([
        riga('7441712_1_AD.jpg', 8, true),          // grigia, gia' in uscita
        riga('5000001_1_AD.jpg', 11, true),         // arancione, sovrascrittura spenta
        riga('5000002_1_AD.jpg', 6, true),          // nuova non scelta
        riga('9000000_1_AD.psd', 6, false, true)    // parte: non e' ferma
    ]);

    assert.deepStrictEqual(ferme.map((f) => f.filename), ['7441712_1_AD.jpg', '5000001_1_AD.jpg', '5000002_1_AD.jpg']);
    assert.deepStrictEqual(ferme[0], { filename: '7441712_1_AD.jpg', zipDirOrigin: 'zip1', stato: 8, daPostProdurre: true });
});

test('esclude le foto che partono, quelle gia sincronizzate, le non da post produrre e i doppioni', () => {
    const ferme = SyncFoto.fermeDaPostProdurre([
        riga('A.jpg', 6, true, true),          // parte
        riga('B.jpg', 8, true, false, true),   // sincronizzata in un giro precedente
        riga('C.jpg', 9, false),               // senza corrispondenza
        riga('D.jpg', 8, true),
        riga('d.JPG', 8, true)                 // stesso nome
    ]);

    assert.deepStrictEqual(ferme.map((f) => f.filename), ['D.jpg']);
});

test('le ferme partono solo con il primo invio, in JSON', () => {
    const ferme = [{ filename: 'D.jpg', zipDirOrigin: 'zip1', stato: 8, daPostProdurre: true }];

    assert.strictEqual(SyncFoto.fermeDelPrimoInvio(0, ferme), JSON.stringify(ferme));
    assert.strictEqual(SyncFoto.fermeDelPrimoInvio(20, ferme), null);
    assert.strictEqual(SyncFoto.fermeDelPrimoInvio(0, []), null);
});

test('senza foto da sincronizzare ma con foto da post produrre la pagina avvisa', () => {
    const avviso = SyncFoto.avvisoSenzaFotoDaSincronizzare(0, 3);

    assert.match(avviso, /registro non è stato scritto/);
    assert.match(avviso, /Ancora da post produrre/);
    assert.strictEqual(SyncFoto.avvisoSenzaFotoDaSincronizzare(5, 3), null);
    assert.strictEqual(SyncFoto.avvisoSenzaFotoDaSincronizzare(0, 0), null);
});

test('il registro elenca sincronizzate e ferme, e le conta tutte', () => {
    const meta = {
        fileSynced: [{ filename: '9000000_1_AD.psd', stato: 6, daPostProdurre: false }],
        fermeDaPostProdurre: [{ filename: '7441712_1_AD.jpg', stato: 8, daPostProdurre: true }]
    };

    const voci = SyncFoto.unisciVociDelRegistro(SyncFoto.vociDelRegistro(meta));

    assert.strictEqual(voci.length, 2);
    assert.strictEqual(SyncFoto.etichettaVoceDelRegistro(voci[1], () => 'Inalterata'), 'Da post produrre (non sincronizzata)');
    assert.strictEqual(SyncFoto.etichettaVoceDelRegistro(voci[0], () => 'Nuova'), 'Nuova');
});

test('un registro precedente, senza ferme, si legge come prima', () => {
    const voci = SyncFoto.vociDelRegistro({ fileSynced: [{ filename: 'A.jpg', stato: 7, daPostProdurre: true }] });

    assert.strictEqual(voci.length, 1);
    assert.strictEqual(SyncFoto.etichettaVoceDelRegistro(voci[0], () => ''), 'Da post produrre');
});

test('fra una sincronizzata e una ferma con lo stesso nome resta la sincronizzata', () => {
    const sincronizzata = { filename: 'A.jpg', stato: 6, daPostProdurre: true };
    const ferma = { filename: 'A.jpg', stato: 8, daPostProdurre: true, nonSincronizzata: true };

    assert.deepStrictEqual(SyncFoto.unisciVociDelRegistro([sincronizzata, ferma]), [sincronizzata]);
    assert.deepStrictEqual(SyncFoto.unisciVociDelRegistro([ferma, sincronizzata]), [sincronizzata]);
});
