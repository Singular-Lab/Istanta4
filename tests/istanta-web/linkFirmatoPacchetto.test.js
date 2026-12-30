/*
 * TASK-f7eb1dd8: lo zip del pacchetto foto si scarica con il link firmato restituito da
 * SyncFoto/downloadPacchettoFoto, sia dalla pagina del sync sia dal registro delle sincronizzazioni,
 * e la pagina mostra quel link, che si apre anche senza login. Un download non riuscito lo dice.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');

const SyncFoto = require('../../Istanta/wwwroot/js/syncfoto.js');

const FIRMATO = { fileName: 'LP2702_NUOVE.zip', url: '/exported_files/LP2702_NUOVE.zip?t=1798000000.abc_-' };

function registroFinto() {
    const record = {
        css: () => 'flex',
        attr: (nome) => (nome === 'ziporigindir' ? '01_09_2026_10_00_00_aaa' : undefined),
        find: () => ({ text: () => '1234.jpg' })
    };
    const contenitore = { find: () => ({ each(fn) { fn.call(record); } }) };
    const corpo = { find: () => contenitore };
    const voce = { attr: () => '01_09_2026_10_00_00_aaa' };
    const riga = { find: () => ({ val: () => '0' }) };
    return {
        closest(selettore) {
            if (selettore === '.accordion-body') { return corpo; }
            if (selettore === '.accordion-item') { return voce; }
            return riga;
        }
    };
}

/* La pagina finta: confirm risponde si', Call.do restituisce il link firmato, il riquadro del link
 * e il download sono registrati invece di toccare il DOM e la rete. */
async function conPagina(prova, { downloadFallisce = false } = {}) {
    const visto = { alert: [], link: [], scaricati: [] };
    const globali = {
        $: (x) => x,
        showLoading: () => { },
        hideLoading: () => { visto.nascosto = true; },
        alert: (t) => visto.alert.push(t),
        confirm: () => true,
        Call: { do(c, a, m, p, sender, ok) { ok(FIRMATO, sender); } }
    };
    const prima = {};
    for (const k of Object.keys(globali)) { prima[k] = global[k]; global[k] = globali[k]; }
    const mostraPrima = SyncFoto.mostraLinkPacchetto;
    const errorePrima = console.error;
    SyncFoto.mostraLinkPacchetto = (url) => visto.link.push(url);
    console.error = () => { };
    const pagina = {
        downloadFile: (url, nome) => {
            visto.scaricati.push({ url, nome });
            return downloadFallisce ? Promise.reject(new Error('Errore HTTP 400')) : Promise.resolve();
        }
    };
    try {
        await prova(pagina, visto);
        await new Promise((r) => setImmediate(r));
    } finally {
        for (const k of Object.keys(prima)) { global[k] = prima[k]; }
        SyncFoto.mostraLinkPacchetto = mostraPrima;
        console.error = errorePrima;
    }
    return visto;
}

test('dal registro si scarica il link firmato e la pagina lo mostra', async () => {
    const visto = await conPagina((pagina) => SyncFoto.prototype.downloadFilesDaRegistro.call(pagina, registroFinto()));

    assert.deepStrictEqual(visto.scaricati, [{ url: FIRMATO.url, nome: FIRMATO.fileName }]);
    assert.deepStrictEqual(visto.link, [FIRMATO.url]);
    assert.deepStrictEqual(visto.alert, []);
});

test('dalla pagina del sync si scarica il link firmato e la pagina lo mostra', async () => {
    const visto = await conPagina((pagina) => SyncFoto.scaricaPacchetto(pagina, FIRMATO));

    assert.deepStrictEqual(visto.scaricati, [{ url: FIRMATO.url, nome: FIRMATO.fileName }]);
    assert.deepStrictEqual(visto.link, [FIRMATO.url]);
});

test('un download non riuscito lo dice e chiude il caricamento', async () => {
    const visto = await conPagina((pagina) => SyncFoto.scaricaPacchetto(pagina, FIRMATO), { downloadFallisce: true });

    assert.strictEqual(visto.alert.length, 1);
    assert.match(visto.alert[0], /Download non riuscito/);
    assert.ok(visto.nascosto);
});

test('il link da copiare e\' assoluto e mantiene la firma', () => {
    assert.strictEqual(
        SyncFoto.linkAssoluto(FIRMATO.url, 'https://edro21.istantacno.it/SyncFoto/Registro'),
        'https://edro21.istantacno.it/exported_files/LP2702_NUOVE.zip?t=1798000000.abc_-');
});
