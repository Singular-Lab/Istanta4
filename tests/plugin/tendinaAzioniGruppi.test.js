/*
 * I20-1297: la tendina delle azioni sul box con i gruppi che aprono un sottomenu di lato.
 *
 * Si verificano, senza InDesign, le parti che decidono: quali voci ha la tendina a partire dalle
 * azioni del JSON vero di Coop e da un box finto (gruppo in alto e titolo che cambia col prezzo info
 * pack, spunta sulla dicitura stampata, gruppo delle meccaniche al posto della sua prima azione), che
 * senza gruppi la tendina resti quella di sempre, che Correggo e la selezione multipla non cambino,
 * dove si apre il sottomenu e l'HTML della tendina. Il resto (mouse, InDesign) si prova nel Plugin.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { leggiFileDelPlugin } = require('./fileDelPlugin');

//Il Plugin usa Utility senza importarla: qui la globale la mette il test. Il box finto e' gia'
//l'elenco dei suoi campi, come lo restituirebbe getAllFieldsInGroup.
global.Utility = { parseLabel: (label) => label, getAllFieldsInGroup: (box) => box };
global.messaggioUtente = () => {};

const cambiStrutturali = require('../../plugin/cambiStrutturali');
const posizione = require('../../plugin/tooltip/posizione');
const Tendina = require('../../plugin/tendina/tendina');

/* ---------- dati ---------- */

/// Le chiavi come le manda il server (camelCase), dal JSON del file (PascalCase).
function camel(valore) {
    if (Array.isArray(valore)) {
        return valore.map(camel);
    }
    if (valore != null && typeof valore === 'object') {
        const r = {};
        Object.keys(valore).forEach(k => { r[k.charAt(0).toLowerCase() + k.slice(1)] = camel(valore[k]); });
        return r;
    }
    return valore;
}

function configurazione(cliente) {
    const testo = fs.readFileSync(path.join(__dirname, '..', '..', 'Istanta', 'wwwroot', 'external_source', cliente, 'SourceCustomPlugin.json'), 'utf8');
    return camel(JSON.parse(testo.replace(/^﻿/, '')));
}

const COOP = configurazione('Coopfi');

function campoTesto(label, contenuto) {
    return { label: label, item: { constructorName: 'TextFrame', contents: contenuto } };
}

/// Le azioni che la scheda ref offrirebbe per questo record e questo box, come in schedaRef.js.
async function azioniDelBox(config, record, box, area) {
    cambiStrutturali.cambiStrutturaliDB = config.cambiStrutturali;
    const azioni = await cambiStrutturali.getCambioStrutturalePath({ recordInTracciato: record }, box, area || 'B');
    const etichette = box.map(c => c.label);
    return azioni.filter(a => cambiStrutturali.azioneConCampiNelBox(a, etichette));
}

async function vociPer(config, record, box) {
    const azioni = await azioniDelBox(config, record, box);
    return cambiStrutturali.vociDellaTendina(azioni, config.gruppiAzioni, {
        condizioneVale: (blocchi) => cambiStrutturali._matchCambioStrutturale(record, blocchi, box),
        testoDelCampo: (etichetta) => cambiStrutturali.testoDelCampoNelBox(box, etichetta)
    });
}

const RECORD_STD = { codiceBox: 'BOX_STD', tema: '', is_linea: '' };
const DESCRIZIONE = campoTesto('descrizione', 'Petto di pollo\nCOOP\n500 g');
const BOX_CON_INFO_PACK = [DESCRIZIONE, campoTesto('prezzo_promo', '1,99'), campoTesto('prezzo_info_pack', 'al kg'), campoTesto('txt_sconto', '-30%')];
const BOX_SENZA_INFO_PACK = [DESCRIZIONE, campoTesto('prezzo_promo', '1,99'), campoTesto('txt_sconto', '-30%')];

/// I titoli delle azioni che la scheda ref offre per questo record e questo box.
async function titoliPer(record, box) {
    return (await azioniDelBox(COOP, record, box)).map(a => a.titolo);
}

const etichette = (voci) => voci.map(v => v.tipo === 'separatore' ? '---' : v.etichetta);

/* ---------- le voci della tendina di Coop ---------- */

test('Coop, box con il prezzo info pack: in cima «Cambia prezzo info pack», con la spunta sulla dicitura stampata', async () => {
    const voci = await vociPer(COOP, RECORD_STD, BOX_CON_INFO_PACK);

    assert.strictEqual(voci[0].tipo, 'gruppo');
    assert.strictEqual(voci[0].etichetta, 'Cambia prezzo info pack');
    assert.strictEqual(voci[1].tipo, 'separatore');
    assert.deepStrictEqual(etichette(voci[0].voci), ['a conf.', 'cad.', 'al kg', 'al pz.', 'ins. manuale', 'elimina info pack']);
    assert.deepStrictEqual(voci[0].voci.filter(v => v.spuntata).map(v => v.etichetta), ['al kg']);
    assert.strictEqual(voci[0].voci[1].titoloPannello, 'Cambia prezzo info pack › cad.');
});

test('Coop, box senza prezzo info pack: «Aggiungi prezzo info pack», senza «elimina info pack»', async () => {
    const voci = await vociPer(COOP, RECORD_STD, BOX_SENZA_INFO_PACK);

    assert.strictEqual(voci[0].etichetta, 'Aggiungi prezzo info pack');
    assert.deepStrictEqual(etichette(voci[0].voci), ['a conf.', 'cad.', 'al kg', 'al pz.', 'ins. manuale']);
    assert.ok(voci[0].voci.every(v => !v.spuntata));
    //ins. manuale qui e' «Aggiungi dicitura info pack» (Id 18), che chiede il valore.
    const manuale = voci[0].voci.find(v => v.etichetta === 'ins. manuale');
    const azione = (await azioniDelBox(COOP, RECORD_STD, BOX_SENZA_INFO_PACK)).find(a => String(a.id) === manuale.valore);
    assert.strictEqual(azione.idConfig, 18);
    assert.strictEqual(azione.istruzioni[0].valore, null);
});

test('Coop: «Cambia in meccanica» sta al posto della sua prima azione, con le meccaniche valide per il box', async () => {
    const voci = await vociPer(COOP, RECORD_STD, BOX_CON_INFO_PACK);
    const elenco = etichette(voci);

    const posto = elenco.indexOf('Cambia in meccanica');
    assert.ok(posto > elenco.indexOf('Cambia prezzo continuo'));
    assert.ok(posto < elenco.indexOf('Metti fuori volantino'));
    assert.strictEqual(elenco.filter(e => /meccanica/i.test(e)).length, 1, 'nessuna «Cambia meccanica in …» fuori dal gruppo');

    const gruppo = voci[posto];
    //Il box e' gia' STD, e LINEA non e' forzata: niente STD ne' «Rimuovi forzatura LINEA».
    assert.deepStrictEqual(etichette(gruppo.voci),
        ['SuperprezziOF', 'SpendiPunti', 'DoppioSconto', 'Forza LINEA', 'JOLLY', 'JOLLY EVIDENZIATO', 'SOCI ESCLUSIVA', '1+1', 'SPRINT']);
    assert.strictEqual(gruppo.voci[1].titoloPannello, 'Cambia in meccanica › SpendiPunti');
});

test('Coop: le azioni senza gruppo restano voci dirette, con il loro titolo', async () => {
    const voci = await vociPer(COOP, RECORD_STD, BOX_CON_INFO_PACK);
    const dirette = voci.filter(v => v.tipo === 'azione');

    assert.ok(dirette.some(v => v.etichetta === 'Cambia prezzo promo' && v.titoloPannello === 'Cambia prezzo promo'));
    assert.ok(dirette.some(v => v.etichetta === 'Metti fuori volantino'));
    assert.ok(!dirette.some(v => /info pack/i.test(v.etichetta)), 'le azioni dell\'info pack stanno solo nel gruppo');
});

test('il valore della voce e\' l\'id dell\'azione che la scheda ref aggiunge', async () => {
    const azioni = await azioniDelBox(COOP, RECORD_STD, BOX_CON_INFO_PACK);
    const voci = await vociPer(COOP, RECORD_STD, BOX_CON_INFO_PACK);
    const cad = voci[0].voci.find(v => v.etichetta === 'cad.');
    const azione = azioni.find(a => String(a.id) === cad.valore);

    assert.strictEqual(azione.titolo, 'Dicitura info pack cad.');
    assert.deepStrictEqual(azione.istruzioni.map(i => [i.field, i.valore]), [['force_infopack', 'cad.']]);
});

/* ---------- le azioni di Coop secondo il box (secondo giro della revisione) ---------- */

test('Coop: le bruciature si cambiano e si tolgono solo se la descrizione le riporta', async () => {
    const senza = await titoliPer(RECORD_STD, BOX_CON_INFO_PACK);
    assert.ok(!senza.includes('Cambia numero bruciature'));
    assert.ok(!senza.includes('Rimuovi bruciature'));

    const conBruciature = [campoTesto('descrizione', 'Petto di pollo\nMAX 3 PEZZI PER CARTA SOCIO')].concat(BOX_CON_INFO_PACK.slice(1));
    const con = await titoliPer(RECORD_STD, conBruciature);
    assert.ok(con.includes('Cambia numero bruciature'));
    assert.ok(con.includes('Rimuovi bruciature'));
});

test('Coop: «Cambia sconto» con lo sconto stampato, anche piccolo; «Aggiungi sconto» senza', async () => {
    const conSconto = await titoliPer(RECORD_STD, [DESCRIZIONE, campoTesto('txt_sconto', '-30%')]);
    assert.ok(conSconto.includes('Cambia sconto'));
    assert.ok(!conSconto.includes('Aggiungi sconto'));

    const piccolo = await titoliPer(RECORD_STD, [DESCRIZIONE, campoTesto('sconto_piccolo', '-20%')]);
    assert.ok(piccolo.includes('Cambia sconto'));
    assert.ok(!piccolo.includes('Aggiungi sconto'));

    for (const box of [[DESCRIZIONE], [DESCRIZIONE, campoTesto('txt_sconto', '')], [DESCRIZIONE, campoTesto('txt_sconto', ''), campoTesto('sconto_piccolo', '')]]) {
        const senza = await titoliPer(RECORD_STD, box);
        assert.ok(!senza.includes('Cambia sconto'), JSON.stringify(box.map(c => c.label)));
        assert.ok(senza.includes('Aggiungi sconto'), JSON.stringify(box.map(c => c.label)));
    }
});

test('Coop: «Cambia punti sprint» solo per un box BOX_SPRINT', async () => {
    assert.ok(!(await titoliPer(RECORD_STD, BOX_CON_INFO_PACK)).includes('Cambia punti sprint'));
    assert.ok((await titoliPer({ codiceBox: 'BOX_SPRINT', tema: 'SPRINT', is_linea: '' }, BOX_CON_INFO_PACK)).includes('Cambia punti sprint'));
});

test('Coop: le stesse condizioni valgono per Correggo, che riceve le azioni dallo stesso elenco', async () => {
    const perCorreggo = cambiStrutturali.azioniPerCorreggo(await azioniDelBox(COOP, RECORD_STD, [DESCRIZIONE])).map(a => a.titolo);
    assert.ok(perCorreggo.includes('Aggiungi sconto'));
    assert.ok(!perCorreggo.includes('Cambia sconto'));
    assert.ok(!perCorreggo.includes('Cambia numero bruciature'));
    assert.ok(!perCorreggo.includes('Cambia punti sprint'));
});

/* ---------- senza gruppi, Correggo, selezione multipla ---------- */

test('senza gruppi la tendina resta quella di sempre', async () => {
    for (const cliente of ['Edro21', 'Famila']) {
        const config = configurazione(cliente);
        assert.strictEqual(config.gruppiAzioni, undefined, cliente);
        const azioni = await azioniDelBox(config, {}, []);
        assert.strictEqual(cambiStrutturali.vociDellaTendina(azioni, config.gruppiAzioni, {}), null, cliente);
    }
    assert.strictEqual(cambiStrutturali.vociDellaTendina([{ id: 1, titolo: 'X' }], [], {}), null);
    assert.strictEqual(cambiStrutturali.vociDellaTendina([{ id: 1, titolo: 'X' }], [{ titolo: 'senza nome' }], {}), null);
});

test('Correggo riceve le azioni di prima, con i titoli di prima', async () => {
    const azioni = await azioniDelBox(COOP, RECORD_STD, BOX_CON_INFO_PACK);
    const perCorreggo = cambiStrutturali.azioniPerCorreggo(azioni).map(a => a.titolo);

    assert.ok(!perCorreggo.some(t => /^Dicitura info pack/.test(t)));
    assert.ok(perCorreggo.includes('Cambia prezzo info pack'));
    assert.ok(perCorreggo.includes('Togli dicitura info pack'));
    assert.ok(perCorreggo.includes('Cambia meccanica in SpendiPunti'));
    assert.strictEqual(perCorreggo.length, azioni.length - 4);

    //Il file usato da ficoProcess per l'export filtra con la stessa funzione.
    assert.match(leggiFileDelPlugin('ficoProcess.js'), /schemaAzioni = cambiStrutturaliJs\.azioniPerCorreggo\(schemaAzioni\);/);
});

test('la selezione multipla resta l\'elenco di sempre, con i titoli interi', async () => {
    const box1 = await azioniDelBox(COOP, RECORD_STD, BOX_CON_INFO_PACK);
    const box2 = await azioniDelBox(COOP, RECORD_STD, BOX_SENZA_INFO_PACK);
    const voci = cambiStrutturali.azioniDellaSelezione([box1, box2]);
    const titoli = voci.map(v => v.titolo);

    assert.strictEqual(new Set(titoli).size, titoli.length);
    assert.ok(titoli.includes('Cambia meccanica in SpendiPunti'));
    assert.ok(titoli.includes('Dicitura info pack al kg'));
    assert.ok(voci.find(v => v.titolo === 'Dicitura info pack al kg').comune);
    assert.ok(!voci.find(v => v.titolo === 'Togli dicitura info pack').comune);

    //Nella scheda della selezione multipla c'e' ancora lo sp-picker, senza la tendina a gruppi.
    const schedaRef = leggiFileDelPlugin('schedaRef.js');
    const multipla = schedaRef.slice(schedaRef.indexOf('<sp-picker id=\\"cmbActCambioStrutturaleMultipla'), schedaRef.indexOf('aggiungiAzioneSelezioneMultipla(parseInt(val))'));
    assert.ok(multipla.length > 0);
    assert.ok(multipla.includes('<sp-picker id=\\"cmbActCambioStrutturaleMultipla\\">'));
    assert.ok(!multipla.includes('Tendina.crea'));
});

/* ---------- regole dei gruppi ---------- */

test('gruppi in alto nell\'ordine dichiarato, linea solo se dopo c\'e\' altro, gruppo vuoto nascosto', () => {
    const gruppi = [
        { nome: 'b', titolo: 'B', inAlto: true },
        { nome: 'a', titolo: 'A', inAlto: true },
        { nome: 'vuoto', titolo: 'Vuoto' }
    ];
    const azioni = [
        { id: 1, titolo: 'Uno', gruppo: 'a', istruzioni: [] },
        { id: 2, titolo: 'Due', gruppo: 'b', istruzioni: [] },
        { id: 3, titolo: 'Tre', istruzioni: [] }
    ];
    assert.deepStrictEqual(etichette(cambiStrutturali.vociDellaTendina(azioni, gruppi, {})), ['B', 'A', '---', 'Tre']);
    assert.deepStrictEqual(etichette(cambiStrutturali.vociDellaTendina(azioni.slice(0, 2), gruppi, {})), ['B', 'A']);
});

test('i gruppi si leggono nella forma del file e del server; un nome ripetuto vale una volta', () => {
    const gruppi = cambiStrutturali.gruppiValidi([
        { Nome: 'infopack', Titolo: 'T', InAlto: true, TitoloAlternativo: 'Alt', CampoSpunta: 'c',
            CondizioneTitolo: [{ Id: 1, Regole: [{ isBox: true, Campo: 'c', Operatore: 6, Value: '' }], RegoleAnnidate: [] }] },
        { nome: 'INFOPACK', titolo: 'doppio' },
        null,
        { nome: '  ' }
    ]);
    assert.strictEqual(gruppi.length, 1);
    assert.deepStrictEqual(gruppi[0].condizioneTitolo, [{ id: 1, regole: [{ isBox: true, campo: 'c', operatore: 6, value: '' }], regoleAnnidate: [] }]);
    assert.strictEqual(gruppi[0].titoloAlternativo, 'Alt');
});

test('la spunta guarda il testo del campo, senza maiuscole e spazi; mai su una voce senza valore fisso', () => {
    const gruppi = [{ nome: 'g', titolo: 'G', campoSpunta: 'campo' }];
    const azioni = [
        { id: 1, titolo: 'Al kg', gruppo: 'g', voceNelGruppo: 'al kg', istruzioni: [{ field: 'f', valore: 'al kg' }] },
        { id: 2, titolo: 'Togli', gruppo: 'g', istruzioni: [{ field: 'f', valore: '' }] },
        { id: 3, titolo: 'A mano', gruppo: 'g', istruzioni: [{ field: 'f', valore: null }] }
    ];
    const voci = (testo) => cambiStrutturali.vociDellaTendina(azioni, gruppi, { testoDelCampo: () => testo })[0].voci.map(v => v.spuntata);
    assert.deepStrictEqual(voci(' AL KG '), [true, false, false]);
    assert.deepStrictEqual(voci(''), [false, false, false]);
    assert.deepStrictEqual(voci(null), [false, false, false]);
});

test('il testo di un campo del box si legge solo da una casella di testo', () => {
    const box = [campoTesto('a', 'testo'), { label: 'b', item: { constructorName: 'Rectangle' } }];
    assert.strictEqual(cambiStrutturali.testoDelCampoNelBox(box, 'a'), 'testo');
    assert.strictEqual(cambiStrutturali.testoDelCampoNelBox(box, 'b'), null);
    assert.strictEqual(cambiStrutturali.testoDelCampoNelBox(box, 'c'), null);
});

/* ---------- dove si apre il sottomenu ---------- */

test('il sottomenu si apre a destra della voce se ci sta, altrimenti a sinistra', () => {
    const finestra = { width: 600, height: 500 };
    const voce = { left: 20, right: 250, top: 100, bottom: 124 };
    const destra = posizione.ancoraggioSottomenu(voce, finestra, 230, 200);
    assert.strictEqual(destra.left, 250 - posizione.SOVRAPPOSIZIONE_SOTTOMENU);
    assert.strictEqual(destra.top, 100 - posizione.MARGINE_SOTTOMENU);

    const voceADestra = { left: 340, right: 570, top: 100, bottom: 124 };
    const sinistra = posizione.ancoraggioSottomenu(voceADestra, finestra, 230, 200);
    assert.strictEqual(sinistra.left, 340 + posizione.SOVRAPPOSIZIONE_SOTTOMENU - 230);
});

test('pannello stretto: il sottomenu non sta da nessuna parte e si apre al posto dell\'elenco', () => {
    const finestra = { width: 300, height: 500 };
    assert.strictEqual(posizione.ancoraggioSottomenu({ left: 10, right: 240, top: 100 }, finestra, 230, 200), null);
    assert.deepStrictEqual(Tendina.vociAlPostoDellElenco({ voci: [{ tipo: 'azione', etichetta: 'cad.' }] }).map(v => v.tipo),
        ['indietro', 'separatore', 'azione']);
});

test('vicino al fondo il sottomenu sale quanto basta; troppo alto, scorre', () => {
    const finestra = { width: 600, height: 300 };
    const basso = posizione.ancoraggioSottomenu({ left: 20, right: 250, top: 250 }, finestra, 230, 120);
    assert.strictEqual(basso.top, 300 - posizione.BORDO - 120);

    const altissimo = posizione.ancoraggioSottomenu({ left: 20, right: 250, top: 150 }, finestra, 230, 2000);
    assert.strictEqual(altissimo.top, posizione.BORDO);
    assert.strictEqual(altissimo.maxHeight, 300 - posizione.BORDO * 2);
});

test('dentro lo spazio della scheda il sottomenu non scende sotto il suo bordo basso ne\' sale sopra quello alto', () => {
    const spazio = { width: 524, top: 60, height: 560 };
    const basso = posizione.ancoraggioSottomenu({ left: 8, right: 238, top: 500 }, spazio, 230, 230);
    assert.strictEqual(basso.top, 560 - posizione.BORDO - 230);
    const alto = posizione.ancoraggioSottomenu({ left: 8, right: 238, top: 70 }, spazio, 230, 2000);
    assert.strictEqual(alto.top, 60 + posizione.BORDO);
    assert.strictEqual(alto.maxHeight, 560 - 60 - posizione.BORDO * 2);
});

test('l\'elenco si apre sotto il pulsante se ci sta, altrimenti sopra se c\'e\' piu\' spazio', () => {
    const spazio = { width: 524, top: 0, height: 560 };
    //Lo screenshot dell'operatore: pulsante a 421-447, sopra la barra in fondo al pannello.
    const pulsante = { left: 8, right: 168, top: 421, bottom: 447 };
    const sopra = posizione.ancoraggioElenco(pulsante, spazio, 230, 257);
    assert.strictEqual(sopra.left, 8);
    assert.strictEqual(sopra.top, 421 - posizione.DISTANZA - 257);

    const sotto = posizione.ancoraggioElenco({ left: 8, right: 168, top: 100, bottom: 126 }, spazio, 230, 257);
    assert.strictEqual(sotto.top, 126 + posizione.DISTANZA);

    //Non ci sta da nessuna parte: dalla parte con piu' spazio, e l'elenco scorre.
    const scorre = posizione.ancoraggioElenco({ left: 8, right: 168, top: 200, bottom: 226 }, { width: 524, top: 0, height: 320 }, 230, 600);
    assert.strictEqual(scorre.top, posizione.BORDO);
    assert.strictEqual(scorre.maxHeight, 200 - posizione.DISTANZA - posizione.BORDO);
});

test('la tendina delle azioni apre l\'elenco sotto se c\'e\' abbastanza spazio, altrimenti sopra', () => {
    assert.match(leggiFileDelPlugin('tendina/tendina.js'), /ancoraggioElenco\(pulsante\.getBoundingClientRect\(\), spazio, this\.LARGHEZZA, this\.altezzaDelleVoci\(voci\)\);/);
    const spazio = { width: 524, top: 0, height: 560 };
    assert.strictEqual(posizione.ancoraggioElenco({ left: 8, right: 168, top: 200, bottom: 226 }, spazio, 230, 257).top, 226 + posizione.DISTANZA);
    assert.strictEqual(posizione.ancoraggioElenco({ left: 8, right: 168, top: 421, bottom: 447 }, spazio, 230, 257).top, 421 - posizione.DISTANZA - 257);
});

test('con la tendina a gruppi il RESET nuovo sta accanto alla tendina; senza, resta quello di prima', () => {
    const schedaRef = leggiFileDelPlugin('schedaRef.js');
    assert.match(schedaRef, /let btnReset = vociTendina == null\s+\? \$\("<sp-action-buttom[^\n]*RESET<\/sp-action-buttom>"\)\s+: Tendina\.creaPulsanteReset\(\);/);
    assert.match(schedaRef, /if \(vociTendina == null\) \{\s+testataCampiOffertaRight\.append\(btnReset\);\s+\}\s+else \{\s+testataCampiOffertaLeft\.css\("align-items", "center"\)\.append\(btnReset\);/);

    const tendina = leggiFileDelPlugin('tendina/tendina.js');
    const reset = tendina.slice(tendina.indexOf('creaPulsanteReset()'), tendina.indexOf('/* ---------- elenco e sottomenu'));
    assert.ok(reset.includes('borderRadius: "4px"') && reset.includes('height: "26px"') && !/border:/.test(reset), 'rosa, arrotondato, alto come la tendina, senza bordo');
});

test('mentre la tendina e\' aperta i campi sempre nativi non si vedono, e alla chiusura tornano', () => {
    const campo = { style: { visibility: '' } };
    const giaNascosto = { style: { visibility: 'hidden' } };
    global.$ = () => ({ each: (f) => [campo, giaNascosto].forEach(el => f.call(el)) });
    try {
        Tendina._nascondiCampiNativi();
        assert.strictEqual(campo.style.visibility, 'hidden');
        Tendina._rimettiCampiNativi();
        assert.strictEqual(campo.style.visibility, '');
        assert.strictEqual(giaNascosto.style.visibility, 'hidden', 'quello che era gia\' nascosto resta nascosto');
    } finally {
        delete global.$;
    }
});

test('con la tendina aperta i campi a riposo non si riaccendono al passaggio del mouse', () => {
    const CampiARiposo = require('../../plugin/campiARiposo');
    const campo = { disabled: false, __riposo: { inModifica: false, anteprima: null, riquadro: { style: {} } } };

    CampiARiposo.sospendi();
    try {
        assert.strictEqual(CampiARiposo.mostra(campo), false);
        assert.strictEqual(campo.__riposo.inModifica, false);
    } finally {
        CampiARiposo.riprendi();
    }
    assert.strictEqual(CampiARiposo._sospensioni, 0);
    CampiARiposo.riprendi();
    assert.strictEqual(CampiARiposo._sospensioni, 0, 'un riprendi in piu\' non va sotto zero');
});

test('lo spazio della tendina va dal fondo della testata alla cima della barra piu\' alta in fondo', () => {
    const elementi = {
        '#header': { getBoundingClientRect: () => ({ top: 0, bottom: 145, height: 145 }) },
        '#footerRef': { getBoundingClientRect: () => ({ top: 760, bottom: 810, height: 50 }) },
        '#footer': { getBoundingClientRect: () => ({ top: 810, bottom: 840, height: 30 }) },
        '#nascosto': { getBoundingClientRect: () => ({ top: 0, bottom: 0, height: 0 }) }
    };
    global.document = { querySelector: (sel) => elementi[sel] || null, getElementById: () => null };
    try {
        assert.deepStrictEqual(Tendina._spazioConcesso({ sopra: ['#header'], sotto: ['#footerRef', '#footer'] }).top, 145);
        assert.strictEqual(Tendina._spazioConcesso({ sopra: ['#header'], sotto: ['#footerRef', '#footer'] }).height, 760);
        //Una barra che non si vede (display none: rettangolo vuoto) non conta.
        assert.strictEqual(Tendina._spazioConcesso({ sotto: ['#nascosto', '#footer'] }).height, 810);
    } finally {
        delete global.document;
    }
    //Nel codice della tendina lo stato del sottomenu non si legge dallo stile (in UXP va in errore).
    const tendina = leggiFileDelPlugin('tendina/tendina.js');
    assert.ok(!/\.css\("display"\)\s*[!=]/.test(tendina) && !/\.hide\(\)|\.show\(\)/.test(tendina));
});

/* ---------- la tendina ---------- */

test('l\'altezza delle voci viene dalle misure della tendina, non dal DOM', () => {
    const voci = [{ tipo: 'azione' }, { tipo: 'separatore' }, { tipo: 'gruppo', voci: [] }];
    assert.strictEqual(Tendina.altezzaDelleVoci(voci), Tendina.MARGINE * 2 + Tendina.ALTEZZA_VOCE * 2 + Tendina.ALTEZZA_SEPARATORE);
});

test('l\'HTML delle voci ha spunta, freccia dei gruppi, voci spente e testi con l\'escape', () => {
    const h = Tendina.htmlDelleVoci([
        { tipo: 'gruppo', etichetta: 'Cambia in meccanica', voci: [] },
        { tipo: 'separatore' },
        { tipo: 'azione', etichetta: 'al kg', spuntata: true },
        { tipo: 'azione', etichetta: '<b>x</b>', disattivata: true }
    ]);
    assert.match(h, /class="tnd-voce tnd-gruppo" data-indice="0"/);
    assert.ok(h.includes('Cambia in meccanica<span style="position:absolute; right:8px;">›</span>'));
    assert.match(h, /class="tnd-separatore"/);
    assert.ok(h.includes('<span style="position:absolute; left:7px;">✓</span>al kg'));
    assert.match(h, /class="tnd-voce tnd-spenta" data-indice="3"/);
    assert.ok(!h.includes('<b>x</b>') && h.includes('&lt;b&gt;x&lt;/b&gt;'));
});

/* ---------- collegamenti nel Plugin ---------- */

test('la scheda ref usa la tendina a gruppi solo quando ci sono i gruppi', () => {
    const schedaRef = leggiFileDelPlugin('schedaRef.js');
    assert.match(schedaRef, /cambiStrutturaliJs\.vociDellaTendina\(azioniPossibili, pluginMiddleware\.gruppiAzioni\(\)/);
    assert.match(schedaRef, /let controlloAzioni = vociTendina == null\s+\? spPicker\s+: Tendina\.crea\(/);
    assert.match(schedaRef, /testataCampiOffertaLeft\.append\(controlloAzioni\);/);
    assert.match(schedaRef, /limiti: \{ sopra: \["#header"\], sotto: \["#footerRef", "#footer"\] \}, onScelta: \(voce\) => scegliAzione\(voce\.valore, voce\.titoloPannello\)/);
    assert.match(schedaRef, /template_panelAzione\.replace\("\$tit", \(\) => titoloPannello \|\| objCS\.titolo\)/);

    assert.match(leggiFileDelPlugin('indexNew.js'), /const Tendina = require\('\.\/tendina\/tendina'\);/);
    assert.match(leggiFileDelPlugin('pluginMiddleware.js'), /gruppiAzioni\(\) \{/);
});

/* ---------- TASK-04185086: la scheda che si chiude chiude la tendina ---------- */

/// Un $ finto che accetta ogni catena di jQuery e ricorda i selettori chiesti.
function jQueryFinto() {
    const chiesti = [];
    const catena = new Proxy(function () {}, {
        get: (t, k) => (k === 'length' ? 0 : catena),
        apply: () => catena
    });
    const $ = function (selettore) { chiesti.push(selettore); return catena; };
    return { $, chiesti };
}

/// La tendina come la lascia apri(): riquadro aperto, un campo nativo nascosto, i campi a riposo
/// sospesi, gli ascoltatori di Esc e scorrimento agganciati.
function tendinaAperta() {
    const CampiARiposo = require('../../plugin/campiARiposo');
    const campo = { style: { visibility: 'hidden' } };
    const stato = { campo, ascoltatoriTolti: false };
    Tendina._riquadro = {};
    Tendina._campiNascosti = [{ elemento: campo, visibility: '' }];
    CampiARiposo.sospendi();
    Tendina._sospesi = true;
    Tendina._chiusuraAgganciata = () => { stato.ascoltatoriTolti = true; };
    return stato;
}

/// Il $ finto e un document vuoto (Menu.chiudiFloatingMenu fa $(document).off), rimessi com'erano alla fine.
function conJQueryFinto(prova) {
    const finto = jQueryFinto();
    const prima = { $: global.$, document: global.document };
    global.$ = finto.$;
    global.document = {};
    try {
        prova(finto);
    } finally {
        ['$', 'document'].forEach(nome => {
            if (prima[nome] === undefined) {
                delete global[nome];
            } else {
                global[nome] = prima[nome];
            }
        });
    }
}

test('deselezionando il box in InDesign la scheda si svuota e chiude la tendina aperta', () => {
    const CampiARiposo = require('../../plugin/campiARiposo');
    const schedaRef = require('../../plugin/schedaRef.js');
    conJQueryFinto((finto) => {
        const stato = tendinaAperta();

        schedaRef.svuotaRef();

        assert.strictEqual(Tendina._riquadro, null, 'la tendina risulta chiusa');
        assert.ok(finto.chiesti.includes('.utility-floating-menu'), 'il riquadro dell\'elenco e del sottomenu e\' tolto dal pannello');
        assert.strictEqual(stato.campo.style.visibility, '', 'il campo di testo nativo torna visibile');
        assert.strictEqual(CampiARiposo._sospensioni, 0, 'i campi a riposo si riaccendono di nuovo al passaggio del mouse');
        assert.strictEqual(stato.ascoltatoriTolti, true, 'Esc e scorrimento non sono piu\' ascoltati');
    });
});

test('selezionando un campo o un elemento sconosciuto la scheda azzerata chiude la tendina aperta', () => {
    const CampiARiposo = require('../../plugin/campiARiposo');
    const schedaRef = require('../../plugin/schedaRef.js');
    conJQueryFinto((finto) => {
        const stato = tendinaAperta();

        schedaRef.resetInitSchedaRef();

        assert.strictEqual(Tendina._riquadro, null);
        assert.ok(finto.chiesti.includes('.utility-floating-menu'));
        assert.strictEqual(stato.campo.style.visibility, '');
        assert.strictEqual(CampiARiposo._sospensioni, 0);
    });
});

test('con la tendina gia\' chiusa svuotare la scheda non tocca il pannello ne\' i campi a riposo', () => {
    const CampiARiposo = require('../../plugin/campiARiposo');
    const schedaRef = require('../../plugin/schedaRef.js');
    conJQueryFinto((finto) => {
        Tendina._riquadro = null;
        CampiARiposo.sospendi();
        try {
            schedaRef.svuotaRef();

            assert.ok(!finto.chiesti.includes('.utility-floating-menu'), 'nessun menu flottante di altri chiuso per niente');
            assert.strictEqual(CampiARiposo._sospensioni, 1, 'una sospensione d\'altri resta com\'era');
        } finally {
            CampiARiposo.riprendi();
        }
    });
});

/* ---------- TASK-04185086: una voce evidenziata alla volta, anche con il mouse veloce ---------- */

/// Elementi finti, un registro delle volte che ognuno e' stato dipinto e il colore che ha ora.
function vociFinte(...nomi) {
    const dipinte = [];
    const colore = {};
    const dipingi = (el, stato) => {
        dipinte.push(el.nome + ':' + stato);
        if (stato == null) { delete colore[el.nome]; } else { colore[el.nome] = stato; }
    };
    const voci = {};
    nomi.forEach(n => { voci[n] = { nome: n }; });
    return { voci, dipingi, dipinte, colore };
}

test('mouse veloce: entrando in tre voci di fila, senza nessuna uscita, resta accesa solo l\'ultima', () => {
    const { voci, dipingi, colore } = vociFinte('A', 'B', 'C');
    const evidenze = Tendina.nuoveEvidenze(dipingi);

    evidenze.nellElenco(voci.A);
    evidenze.nellElenco(voci.B);
    evidenze.nellElenco(voci.C);

    assert.deepStrictEqual(colore, { C: 'acceso' });
});

test('rientrando nella stessa voce non la si ridipinge', () => {
    const { voci, dipingi, dipinte } = vociFinte('A');
    const evidenze = Tendina.nuoveEvidenze(dipingi);

    evidenze.nellElenco(voci.A);
    evidenze.nellElenco(voci.A);
    evidenze.nellElenco(voci.A);

    assert.deepStrictEqual(dipinte, ['A:acceso']);
});

test('nel sottomenu il gruppo che l\'ha aperto e\' grigio chiaro e solo la voce sotto il mouse e\' blu; uscendo resta solo il gruppo grigio', () => {
    const { voci, dipingi, colore } = vociFinte('Meccanica', 'SpendiPunti', 'Jolly');
    const evidenze = Tendina.nuoveEvidenze(dipingi);

    evidenze.nellElenco(voci.Meccanica);
    evidenze.sottomenuAperto(voci.Meccanica);
    assert.deepStrictEqual(colore, { Meccanica: 'acceso' }, 'col mouse sul gruppo il gruppo e\' blu');

    evidenze.nelSottomenu(voci.SpendiPunti);
    evidenze.nelSottomenu(voci.Jolly);
    assert.deepStrictEqual(colore, { Meccanica: 'percorso', Jolly: 'acceso' });
    assert.strictEqual(Tendina.COLORI.percorso, '#5e5e5e');

    evidenze.fuori();
    assert.deepStrictEqual(colore, { Meccanica: 'percorso' });
});

test('voci ridisegnate: quelle accese si dimenticano senza dipingerle, e la prossima si accende da sola', () => {
    const { voci, dipingi, dipinte } = vociFinte('A', 'B');
    const evidenze = Tendina.nuoveEvidenze(dipingi);

    evidenze.nellElenco(voci.A);
    evidenze.elencoRidisegnato();
    evidenze.nellElenco(voci.B);

    assert.deepStrictEqual(dipinte, ['A:acceso', 'B:acceso']);
});

test('dal gruppo aperto a un\'altra voce dell\'elenco il gruppo si spegne subito, anche col sottomenu ancora aperto', () => {
    const { voci, dipingi, colore } = vociFinte('Meccanica', 'CambiaSconto');
    const evidenze = Tendina.nuoveEvidenze(dipingi);
    evidenze.nellElenco(voci.Meccanica);
    evidenze.sottomenuAperto(voci.Meccanica);

    evidenze.nellElenco(voci.CambiaSconto);
    assert.deepStrictEqual(colore, { CambiaSconto: 'acceso' });

    //Il sottomenu si chiude 250 ms dopo: il gruppo e' gia' spento e non si ridipinge.
    evidenze.sottomenuChiuso();
    assert.deepStrictEqual(colore, { CambiaSconto: 'acceso' });
});

test('dal gruppo aperto a un altro gruppo resta blu solo il nuovo', () => {
    const { voci, dipingi, colore } = vociFinte('InfoPack', 'Meccanica');
    const evidenze = Tendina.nuoveEvidenze(dipingi);
    evidenze.nellElenco(voci.InfoPack);
    evidenze.sottomenuAperto(voci.InfoPack);

    evidenze.nellElenco(voci.Meccanica);
    assert.deepStrictEqual(colore, { Meccanica: 'acceso' }, 'prima che si apra il sottomenu nuovo');

    evidenze.sottomenuChiuso();
    evidenze.sottomenuAperto(voci.Meccanica);
    evidenze.nellElenco(voci.Meccanica);
    assert.deepStrictEqual(colore, { Meccanica: 'acceso' }, 'dopo');
});

test('da una voce dell\'elenco rientrando nel sottomenu ancora aperto la voce si spegne e il gruppo torna grigio', () => {
    const { voci, dipingi, colore } = vociFinte('Meccanica', 'CambiaSconto', 'Sprint');
    const evidenze = Tendina.nuoveEvidenze(dipingi);
    evidenze.nellElenco(voci.Meccanica);
    evidenze.sottomenuAperto(voci.Meccanica);
    evidenze.nellElenco(voci.CambiaSconto);

    evidenze.nelSottomenu(null);
    assert.deepStrictEqual(colore, { Meccanica: 'percorso' }, 'sul margine del sottomenu');

    evidenze.nelSottomenu(voci.Sprint);
    assert.deepStrictEqual(colore, { Meccanica: 'percorso', Sprint: 'acceso' });

    evidenze.sottomenuChiuso();
    assert.deepStrictEqual(colore, { Sprint: 'acceso' }, 'il gruppo grigio si spegne; la voce del sottomenu sparisce col sottomenu');
});

/// Un timer finto: le attese partono solo quando il test lo dice.
function timerFinto() {
    const attese = new Map();
    let prossimo = 1;
    return {
        imposta: (f, ms) => { const id = prossimo++; attese.set(id, { f, ms }); return id; },
        annulla: (id) => { attese.delete(id); },
        scadi: () => { const tutte = [...attese.values()]; attese.clear(); tutte.forEach(a => a.f()); },
        attese
    };
}

test('un gruppo sfiorato e lasciato prima del ritardo non apre il sottomenu; fermandosi si apre', () => {
    const aperti = [];
    const timer = timerFinto();
    const apertura = Tendina.nuovaApertura((el, gruppo) => aperti.push(gruppo), Tendina.RITARDO_APERTURA, timer);

    apertura.pianifica('voce1', 'Cambia prezzo info pack');
    apertura.annulla();
    timer.scadi();
    assert.deepStrictEqual(aperti, [], 'passandoci sopra senza fermarsi il sottomenu non si ridisegna');

    apertura.pianifica('voce1', 'Cambia prezzo info pack');
    apertura.pianifica('voce2', 'Cambia in meccanica');
    assert.strictEqual(timer.attese.size, 1, 'il gruppo nuovo prende il posto di quello sfiorato');
    assert.strictEqual([...timer.attese.values()][0].ms, 100);
    timer.scadi();
    assert.deepStrictEqual(aperti, ['Cambia in meccanica']);
});

test('col clic il sottomenu si apre subito e annulla l\'apertura in attesa', () => {
    const aperti = [];
    const timer = timerFinto();
    const apertura = Tendina.nuovaApertura((el, gruppo) => aperti.push(gruppo), Tendina.RITARDO_APERTURA, timer);

    apertura.pianifica('voce1', 'Cambia prezzo info pack');
    apertura.subito('voce2', 'Cambia in meccanica');

    assert.deepStrictEqual(aperti, ['Cambia in meccanica']);
    assert.strictEqual(timer.attese.size, 0);
});

test('la voce sotto il mouse si trova risalendo dal testo della voce, e si sa se sta nel sottomenu', () => {
    const radice = { className: 'utility-floating-menu tendina-gruppi', parentNode: null };
    const elenco = { className: 'tnd-elenco', parentNode: radice };
    const sottomenu = { className: 'tnd-sottomenu', parentNode: radice };
    const voceElenco = { className: 'tnd-voce tnd-gruppo', parentNode: elenco };
    const freccia = { className: '', parentNode: voceElenco };
    const voceSottomenu = { className: 'tnd-voce', parentNode: sottomenu };
    const separatore = { className: 'tnd-separatore', parentNode: elenco };

    assert.deepStrictEqual(Tendina.voceDa(freccia, radice), { voce: voceElenco, nelSottomenu: false });
    assert.deepStrictEqual(Tendina.voceDa(voceSottomenu, radice), { voce: voceSottomenu, nelSottomenu: true });
    assert.deepStrictEqual(Tendina.voceDa(sottomenu, radice), { voce: null, nelSottomenu: true }, 'il margine del sottomenu lo tiene aperto');
    assert.deepStrictEqual(Tendina.voceDa(separatore, radice), { voce: null, nelSottomenu: false });
    assert.strictEqual(Tendina.voceDa({ className: 'tnd-voce-x', parentNode: elenco }, radice).voce, null, 'la classe va confrontata intera');
});

test('l\'evidenza non dipende piu\' dall\'uscita di ogni voce ne\' da jQuery a ogni passaggio del mouse', () => {
    const sorgente = leggiFileDelPlugin('tendina/tendina.js');
    assert.doesNotMatch(sorgente, /riquadro\.on\("mouseleave", "\.tnd-voce"/);
    assert.doesNotMatch(sorgente, /riquadro\.on\("mouseenter", "\.tnd-voce"/);
    assert.match(sorgente, /radice\.addEventListener\("mouseover", /);
    assert.match(sorgente, /radice\.addEventListener\("mouseleave", /);
    assert.match(sorgente, /me\._apertura\.subito\(this, v\)/);
});
