/*
 * IST-632: il report dell'importazione di Edro21 (Leggi report, promo.js consultaReport) e il suo CSV.
 *
 * - Edro21 chiede la colonna Tipo DIFF (Cambiato, Nuovo, Uscito, Inalterato) e meccanica_origine, e mette le
 *   colonne, del core e sue, in un ordine proprio, diverso nella pagina e nel CSV (getImpostazioniReport).
 * - Il CSV si scarica solo dalla vista "Tutti" e ha tutte le cambiate, nuove e uscite, senza le inalterate e
 *   senza guardare filtri di colonna e ricerca.
 * - Il file si chiama lavorazione_etichetta_DIFF_<precedente>con<attuale>.csv.
 * - Gli altri clienti, senza impostazioni, restano come prima.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const Promo = require('../../Istanta/wwwroot/js/promo.js');

const radice = path.join(__dirname, '..', '..', 'Istanta');
const promo = fs.readFileSync(path.join(radice, 'wwwroot', 'js', 'promo.js'), 'utf8').replace(/\r/g, '');

/// Il valore che torna un metodo senza parametri dell'agenzia.js di un cliente.
function dallAgenzia(cliente, metodo) {
    const testo = fs.readFileSync(path.join(radice, 'ScriptAgenzia', cliente, 'agenzia.js'), 'utf8').replace(/\r/g, '');
    const trovato = testo.match(new RegExp('\\n    ' + metodo + '\\(\\) \\{\\n([\\s\\S]*?)\\n    \\}\\n'));
    return trovato == null ? undefined : new Function(trovato[1])();
}

/// L'agenzia di un cliente come la vede Promo: solo i metodi del report.
function agenzia(cliente) {
    const metodi = {};
    ['getImpostazioniReport', 'getNaturaScattoNelReport', 'getParametriReport', 'getColonneCoreEscluseReport'].forEach(m => {
        const valore = dallAgenzia(cliente, m);
        if (valore !== undefined) {
            metodi[m] = () => valore;
        }
    });
    return metodi;
}

const EDRO21 = agenzia('edro21');
const IMPOSTAZIONI = Promo.impostazioniDelReport(EDRO21);
const CORE = Promo.colonneCoreDelReport([], true, IMPOSTAZIONI.tipoDiff);
const CLIENTE = EDRO21.getParametriReport();

/// Un report di Edro21: lista PROMO alla versione 2, con una cambiata, una nuova, una uscita e un'inalterata.
function itemsEdro21() {
    const base = { AC: 'CNLA', EtichettaTracciato: 'PROMO', tipo_volantino: 'V - Volantino', reparto: '01' };
    return [
        Object.assign({}, base, { 'Referenza.Codice': '100', 'Scatto.CodiceGruppo': '100', versione: 2, 'Tracciato.Versione': 2,
            id_pop: '11', sezione: 'MERENDA', meccanica_origine: 'TAGLIO PREZZO', prezzo_offerta: '2,49', Alterazioni: { prezzo_offerta: '2,99' } }),
        Object.assign({}, base, { 'Referenza.Codice': '200', 'Scatto.CodiceGruppo': '200', versione: 1, 'Tracciato.Versione': 2,
            id_pop: '22', sezione: 'BENESSERE', meccanica_origine: 'VUOTA' }),
        Object.assign({}, base, { 'Referenza.Codice': '300', 'Scatto.CodiceGruppo': '300', versione: -1, 'Tracciato.Versione': 1,
            id_pop: '33', sezione: 'VEGETARIANO', meccanica_origine: '3X2' }),
        Object.assign({}, base, { 'Referenza.Codice': '400', 'Scatto.CodiceGruppo': '400', versione: 2, 'Tracciato.Versione': 2,
            id_pop: '44', sezione: 'MERENDA', meccanica_origine: 'VUOTA' })
    ];
}

function righeEdro21() {
    return Promo.righeDelReport(itemsEdro21(), CORE, CLIENTE);
}

/* ---- pagina ---- */

test('Edro21 chiede il tipo DIFF, gli ordini delle colonne, il CSV delle DIFF da Tutti e il nome con le versioni', () => {
    assert.strictEqual(IMPOSTAZIONI.tipoDiff, true);
    assert.strictEqual(IMPOSTAZIONI.csvSoloDiffDaTutti, true);
    assert.strictEqual(IMPOSTAZIONI.nomeCsvDiff, true);
    assert.ok(CLIENTE.includes('meccanica_origine'));
    assert.match(promo, /let impostazioni = Promo\.impostazioniDelReport\(this\.agenzia\);/);
});

test('la pagina di Edro21 ha le colonne nell\'ordine della issue', () => {
    const colonne = Promo.colonneDelReport(CORE, CLIENTE, IMPOSTAZIONI.ordineColonne);
    assert.deepStrictEqual(colonne.map(c => c.titolo), ['Area/canale', 'Tipo DIFF', 'Etichetta', 'reparto', 'Scatto', 'Scatto.CodiceGruppo',
        'Codice', 'sezione', 'Alterazioni', 'meccanica_origine', 'tipo_volantino', 'id_pop']);
    //Le colonne del cliente restano del cliente (evidenziate quando cambiano), quelle del core del core.
    assert.deepStrictEqual(colonne.filter(c => c.cliente).map(c => c.nome),
        ['reparto', 'Scatto.CodiceGruppo', 'sezione', 'meccanica_origine', 'tipo_volantino', 'id_pop']);
});

test('il tipo DIFF vale Cambiato, Nuovo, Uscito e Inalterato, e si filtra come le altre colonne', () => {
    const righe = righeEdro21();
    assert.deepStrictEqual(righe.map(r => r.valori.TipoDiff), ['Cambiato', 'Nuovo', 'Uscito', 'Inalterato']);
    assert.deepStrictEqual(righe.map(r => r.valori.meccanica_origine), ['TAGLIO PREZZO', 'VUOTA', '3X2', 'VUOTA']);
    const visibili = righe.filter(r => Promo.rigaVisibile(r, { stato: null, testo: '', colonne: { TipoDiff: ['Nuovo', 'Uscito'] } }));
    assert.deepStrictEqual(visibili.map(r => r.codice), ['200', '300']);
});

test('senza impostazioni dell\'agenzia la pagina resta come prima: niente tipo DIFF, core e poi cliente', () => {
    const vuote = Promo.impostazioniDelReport({});
    assert.deepStrictEqual(vuote, { tipoDiff: false, ordineColonne: [], ordineCsv: [], csvSoloDiffDaTutti: false, nomeCsvDiff: false });
    assert.deepStrictEqual(Promo.impostazioniDelReport(null), vuote);
    const core = Promo.colonneCoreDelReport([], false, vuote.tipoDiff);
    assert.deepStrictEqual(Promo.colonneDelReport(core, ['tema'], vuote.ordineColonne).map(c => c.titolo),
        ['Area/canale', 'Codice', 'Alterazioni', 'Etichetta', 'tema']);
    //Coop non dichiara impostazioni.
    assert.strictEqual(dallAgenzia('coopfi', 'getImpostazioniReport'), undefined);
    assert.strictEqual(dallAgenzia('famila', 'getImpostazioniReport'), undefined);
});

test('le colonne non nominate nell\'ordine vanno dopo, nell\'ordine che avevano', () => {
    const colonne = [{ nome: 'a' }, { nome: 'b' }, { nome: 'c' }, { nome: 'd' }];
    assert.deepStrictEqual(Promo.ordinaColonne(colonne, ['c', 'a']).map(c => c.nome), ['c', 'a', 'b', 'd']);
    assert.deepStrictEqual(Promo.ordinaColonne(colonne, null).map(c => c.nome), ['a', 'b', 'c', 'd']);
});

/* ---- CSV ---- */

test('il CSV di Edro21 ha le colonne nell\'ordine della issue, con Campo, Prima, Dopo e Forzatura in mezzo', () => {
    const csv = Promo.csvDelReport(Promo.righeDelCsv(righeEdro21(), null, IMPOSTAZIONI), CORE, CLIENTE, IMPOSTAZIONI.ordineCsv);
    const linee = csv.trimEnd().split('\r\n');
    assert.strictEqual(linee[0], 'Area/canale;Tipo DIFF;Etichetta;reparto;Scatto;Scatto.CodiceGruppo;Codice;sezione;meccanica_origine;'
        + 'Campo;Prima;Dopo;Forzatura;tipo_volantino;id_pop');
    assert.deepStrictEqual(linee.slice(1), [
        'CNLA;Cambiato;PROMO;01;Singolo;100;100;MERENDA;TAGLIO PREZZO;prezzo_offerta;2,99;2,49;;V - Volantino;11',
        'CNLA;Nuovo;PROMO;01;Singolo;200;200;BENESSERE;VUOTA;;;;;V - Volantino;22',
        'CNLA;Uscito;PROMO;01;Singolo;300;300;VEGETARIANO;3X2;;;;;V - Volantino;33'
    ]);
});

test('il CSV di Edro21 ha tutte le DIFF anche con filtri e ricerca, e nessuna inalterata', () => {
    const righe = righeEdro21();
    const filtri = { stato: null, testo: '100', colonne: { sezione: ['MERENDA'] } };
    //A video il filtro lascia la cambiata e l'inalterata; nel CSV vanno cambiata, nuova e uscita.
    assert.deepStrictEqual(righe.filter(r => Promo.rigaVisibile(r, filtri)).map(r => r.codice), ['100']);
    assert.deepStrictEqual(Promo.righeDelCsv(righe, filtri, IMPOSTAZIONI).map(r => r.codice), ['100', '200', '300']);
});

test('il CSV di Edro21 si scarica solo dalla vista Tutti', () => {
    assert.strictEqual(Promo.csvScaricabile({ stato: null, testo: '', colonne: {} }, IMPOSTAZIONI), true);
    assert.strictEqual(Promo.csvScaricabile(null, IMPOSTAZIONI), true);
    assert.strictEqual(Promo.csvScaricabile({ stato: '2', testo: '', colonne: {} }, IMPOSTAZIONI), false);
    //Il pulsante si spegne con un messaggio, e lo scaricamento non parte fuori da Tutti.
    assert.match(promo, /\$\("#btnCsvReport"\)\.prop\("disabled", !scaricabile\)\s*\.attr\("title", scaricabile \? "" : "Passa alla vista Tutti per scaricare il CSV"\);/);
    assert.match(promo, /if \(!Promo\.csvScaricabile\(me\.filtriReport, impostazioni\)\) \{\s*return;\s*\}/);
    assert.match(promo, /me\.applicaFiltriReport[\s\S]*?me\.aggiornaPulsanteCsvReport\(\);/);
});

test('gli altri clienti scaricano le righe visibili da ogni vista, con le colonne del campo in fondo', () => {
    const vuote = Promo.impostazioniDelReport({});
    const righe = righeEdro21();
    assert.strictEqual(Promo.csvScaricabile({ stato: '2', testo: '', colonne: {} }, vuote), true);
    const filtri = { stato: '1', testo: '', colonne: {} };
    assert.deepStrictEqual(Promo.righeDelCsv(righe, filtri, vuote).map(r => r.codice), ['400']);
    const core = Promo.colonneCoreDelReport([], true);
    const csv = Promo.csvDelReport(Promo.righeDelReport(itemsEdro21(), core, ['sezione']), core, ['sezione'], vuote.ordineCsv);
    assert.strictEqual(csv.split('\r\n')[0], 'Area/canale;Codice;Etichetta;Scatto;sezione;Campo;Prima;Dopo;Forzatura');
});

/* ---- nome del file ---- */

test('il file di Edro21 si chiama lavorazione_etichetta_DIFF_<precedente>con<attuale>', () => {
    assert.strictEqual(Promo.nomeFileCsvReport(20486, 'LP2701_LAZIO_07-01-27', righeEdro21(), IMPOSTAZIONI), 'LP2701_LAZIO_07-01-27_PROMO_DIFF_1con2.csv');
    assert.match(promo, /a\.download = Promo\.nomeFileCsvReport\(me\.reportCorrente\.idAttivita, me\.reportCorrente\.nomePromo, me\.reportCorrente\.righe, impostazioni\);/);
    //Il nome della lavorazione e' quello della promo del report.
    assert.match(promo, /let promoDelReport = \(this\.lista_promo_scaricate \|\| \[\]\)\.find\(p => String\(p\.id\) == String\(id_promo\)\);/);
});

test('con sole uscite la versione attuale e\' quella delle uscite piu\' uno', () => {
    const uscite = righeEdro21().filter(r => r.stato == 4);
    assert.strictEqual(Promo.nomeFileCsvReport(7, 'LP2701', uscite, IMPOSTAZIONI), 'LP2701_PROMO_DIFF_1con2.csv');
});

test('i caratteri che un nome di file non accetta diventano un trattino; senza dati resta un nome valido', () => {
    const righe = [{ item: { EtichettaTracciato: 'A/B', versione: 4, 'Tracciato.Versione': 4 } }];
    assert.strictEqual(Promo.nomeFileCsvReport(7, 'LP: 27?', righe, IMPOSTAZIONI), 'LP- 27-_A-B_DIFF_3con4.csv');
    assert.strictEqual(Promo.nomeFileCsvReport(7, '', [], IMPOSTAZIONI), 'Report_7_DIFF.csv');
});

test('gli altri clienti tengono il nome Report_<attivita\'>.csv', () => {
    assert.strictEqual(Promo.nomeFileCsvReport(20486, 'LP2701', righeEdro21(), Promo.impostazioniDelReport({})), 'Report_20486.csv');
});
