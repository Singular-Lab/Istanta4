/*
 * I20-984: i campi editabili del blocco di dettaglio nella scheda del revisore.
 *
 * La libreria sotto esame e' Istanta/ScriptAgenzia/edro21/agenzia.js. Dopo I20-997 gli archivi
 * per cliente stanno fuori da wwwroot - non sono piu' serviti staticamente, li legge il server -
 * e non esiste piu' nessuna copia in radice da montare.
 *
 * "Note per impaginato" e i campi editabili della sua zona non partecipavano al rilevamento
 * delle modifiche: niente bordo rosso e niente "salva in gruppo". Il motivo e' che il controllo
 * dei campi custom guarda solo gli elementi con l'attributo chiave, che quelli non hanno,
 * perche' non vivono negli extra della revisione ma nel dato del tracciato.
 *
 * Ora quei campi dichiarano la loro chiave sul tracciato, si ricordano il valore di partenza e,
 * al salvataggio di gruppo, partono verso la loro destinazione: ma solo se sono cambiati.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const Revisore = require('../../Istanta/wwwroot/js/revisore.js');

function sorgente(percorso) {
    return fs.readFileSync(path.join(__dirname, '..', '..', percorso), 'utf8');
}

/* ---- e' cambiato? ---- */

test('un testo diverso da quello di partenza e\' una modifica', () => {
    assert.ok(Revisore.valoreCampoCambiato('nuova nota', 'vecchia nota'));
    assert.ok(!Revisore.valoreCampoCambiato('stessa nota', 'stessa nota'));
});

// Un campo mai riempito e uno svuotato sono la stessa cosa per chi legge il dato.
test('il nulla e la stringa vuota valgono uguale', () => {
    assert.ok(!Revisore.valoreCampoCambiato('', null));
    assert.ok(!Revisore.valoreCampoCambiato(null, ''));
    assert.ok(!Revisore.valoreCampoCambiato(undefined, ''));
    assert.ok(Revisore.valoreCampoCambiato('qualcosa', null));
    assert.ok(Revisore.valoreCampoCambiato('', 'c\'era qualcosa'));
});

test('gli spazi contano, perche\' finiscono nel dato', () => {
    assert.ok(Revisore.valoreCampoCambiato('nota ', 'nota'));
});

/* ---- cosa si manda ---- */

test('si mandano solo i campi cambiati', () => {
    const campi = [
        { codice: '111', chiave: 'noteImpaginato', valore: 'nuova', originale: 'vecchia' },
        { codice: '222', chiave: 'noteImpaginato', valore: 'ferma', originale: 'ferma' }
    ];

    assert.deepStrictEqual(Revisore.campiTracciatoDaSalvare(campi),
        [{ codice: '111', chiave: 'noteImpaginato', valore: 'nuova' }]);
});

// Il salvataggio di gruppo scorre piu' schede e puo' incontrare lo stesso campo dello stesso
// gruppo piu' volte: mandarlo due volte sarebbe due scritture per una modifica.
test('lo stesso campo dello stesso codice si manda una volta sola', () => {
    const campi = [
        { codice: '111,222', chiave: 'noteImpaginato', valore: 'nuova', originale: 'vecchia' },
        { codice: '111,222', chiave: 'noteImpaginato', valore: 'nuova', originale: 'vecchia' }
    ];

    assert.strictEqual(Revisore.campiTracciatoDaSalvare(campi).length, 1);
});

test('lo stesso campo di codici diversi si manda per ognuno', () => {
    const campi = [
        { codice: '111', chiave: 'noteImpaginato', valore: 'nuova', originale: '' },
        { codice: '222', chiave: 'noteImpaginato', valore: 'nuova', originale: '' }
    ];

    assert.deepStrictEqual(Revisore.campiTracciatoDaSalvare(campi).map(c => c.codice), ['111', '222']);
});

test('un campo senza chiave o senza codice non si manda', () => {
    const campi = [
        { codice: '111', chiave: '', valore: 'x', originale: '' },
        { codice: '', chiave: 'noteImpaginato', valore: 'x', originale: '' },
        null
    ];

    assert.deepStrictEqual(Revisore.campiTracciatoDaSalvare(campi), []);
});

test('senza campi non si manda niente', () => {
    assert.deepStrictEqual(Revisore.campiTracciatoDaSalvare([]), []);
    assert.deepStrictEqual(Revisore.campiTracciatoDaSalvare(null), []);
});

test('il valore parte come testo, anche quando arriva vuoto', () => {
    const campi = [{ codice: '111', chiave: 'noteImpaginato', valore: null, originale: 'c\'era' }];

    assert.deepStrictEqual(Revisore.campiTracciatoDaSalvare(campi),
        [{ codice: '111', chiave: 'noteImpaginato', valore: '' }]);
});

/* ---- come la pagina li tratta ---- */

// La nota esiste nelle librerie di piu' clienti: la modifica non e' di uno solo.
test('ogni cliente che ha il campo ne dichiara la chiave sul tracciato', () => {
    //I20-1107: anche coopfi, che e' tornato la copia di edro21 usata dalla produzione Coop.
    const clienti = ['edro21', 'coopfi', 'famila', 'pac', 'trea'];

    for (const cliente of clienti) {
        const agenzia = sorgente('Istanta/ScriptAgenzia/' + cliente + '/agenzia.js');

        assert.ok(agenzia.includes('id="NoteImpaginato"'),
            'il caso va aggiornato se ' + cliente + ' non ha piu\' quel campo');
        assert.ok(agenzia.includes('campoTracciato="noteImpaginato"'),
            'senza chiave dichiarata, in ' + cliente + ' nessuno sa dove va salvato');
    }
});

// Alcuni clienti non implementano nemmeno il controllo dei campi custom: se la regola stesse
// li', da loro non succederebbe niente.
test('il rilevamento sta nel revisore, non nelle librerie di agenzia', () => {
    const revisore = sorgente('Istanta/wwwroot/js/revisore.js');

    assert.ok(revisore.includes('controlChangeCampiTracciato(box) {'),
        'la regola deve valere per tutti i clienti');
    assert.ok(revisore.includes('$(document).on("input", "[campoTracciato]"'),
        'senza ascolto il bordo rosso non compare mai, e l\'ascolto vale per i campi di tutti');

    for (const cliente of ['edro21', 'coopfi', 'famila', 'pac', 'trea']) {
        const agenzia = sorgente('Istanta/ScriptAgenzia/' + cliente + '/agenzia.js');
        assert.ok(!agenzia.includes('controlChangeCampiTracciato'),
            'la regola non va duplicata in ' + cliente);
    }
});

// Il valore di partenza e' quello del record, da cui la scheda e' stata riempita: non si
// conserva da nessun'altra parte, e il salvataggio lo aggiorna.
test('il valore di partenza si legge dal record', () => {
    const revisore = sorgente('Istanta/wwwroot/js/revisore.js');

    const inizio = revisore.indexOf('controlChangeCampiTracciato(box) {');
    const metodo = revisore.slice(inizio, revisore.indexOf('recordDellaScheda(scheda) {', inizio));

    assert.ok(metodo.includes('record.recordInTracciato[chiave]'),
        'la chiave dichiarata sul campo e\' anche la chiave nel record');
});

// La casella del salva in gruppo sta sulla scheda: cercandola nel container piu' vicino non si
// spuntava niente, il pulsante compariva e il salvataggio non trovava schede selezionate.
test('la casella si cerca sulla scheda quando il contenitore vicino non ce l\'ha', () => {
    const revisore = sorgente('Istanta/wwwroot/js/revisore.js');

    const inizio = revisore.indexOf('changeBorderAndSave(box) {');
    const metodo = revisore.slice(inizio, revisore.indexOf('undoBorder(box) {', inizio));

    assert.ok(metodo.includes('.checkbox-salva-gruppo").length === 0'),
        'serve accorgersi che li\' la casella non c\'e\'');
    assert.ok(metodo.includes('.content.active'),
        'si prende quella della linguetta aperta, che e\' quella che l\'operatore guarda');
});

// Chi lavora su una scheda a meta' elenco si ritrovava all'inizio della pagina.
test('il salvataggio non riporta piu\' in cima alla pagina', () => {
    const revisore = sorgente('Istanta/wwwroot/js/revisore.js');

    const inizio = revisore.indexOf('salvaTuttoRevisioni(callback) {');
    const metodo = revisore.slice(inizio, revisore.indexOf('salvaFunction(listAct, callback, senderButton) {', inizio));

    assert.ok(!metodo.includes('scrollToTop = true'),
        'nessun salvataggio deve piu\' chiedere il salto in cima');
});

// La domanda "vale per tutti i tracciati" compariva una volta per campo: con piu' schede
// selezionate diventava un mitragliamento.
test('la conferma sui tracciati si chiede una volta sola', () => {
    const revisore = sorgente('Istanta/wwwroot/js/revisore.js');

    const inizio = revisore.indexOf('salvaTuttoRevisioni(callback) {');
    const metodo = revisore.slice(inizio, revisore.indexOf('salvaFunction(listAct, callback, senderButton) {', inizio));

    assert.strictEqual((metodo.match(/confirm\(/g) || []).length, 1,
        'una domanda per tutto il salvataggio, non una per campo');
    assert.ok(metodo.includes('me.inviaCampoInDatoTracciato('),
        'l\'invio deve saltare la domanda, che e\' gia\' stata fatta');
    assert.ok(metodo.includes('this.salvaFunction(listAct, callback, null);'),
        'le descrizioni si salvano comunque');
});

test('il salvataggio del singolo campo continua a chiedere conferma', () => {
    const revisore = sorgente('Istanta/wwwroot/js/revisore.js');

    const inizio = revisore.indexOf('salvaCampoInDatoTracciato(key, value, codice) {');
    const metodo = revisore.slice(inizio, revisore.indexOf('inviaCampoInDatoTracciato(key, value, codice) {', inizio));

    assert.ok(metodo.includes('confirm('), 'il pulsante Salva del campo non cambia comportamento');
    assert.ok(metodo.includes('this.inviaCampoInDatoTracciato('), 'e poi passa dall\'invio comune');
});

/* ---- il Salva delle note per impaginato ---- */

// Una pagina finta di schede, con quel tanto di jQuery che serve al salvataggio dal pulsante:
// ogni scheda ha il suo campo, con lo stesso id in tutte come negli script di agenzia.
function paginaDiSchede(schede) {
    return schede.map(s => {
        const scheda = {
            attr: nome => ({ is_gruppo: s.gruppo ? 'true' : 'false', referenzaCodice: s.codice, codice_gruppo: s.codice })[nome],
            find: selettore => ({
                first: () => (selettore === '[campoTracciato="' + s.chiave + '"]'
                    ? { length: 1, val: () => s.testo }
                    : { length: 0, val: () => undefined })
            })
        };
        return { closest: selettore => (selettore === '.record-revisione' ? scheda : null) };
    });
}

function conJQueryFinto(prova) {
    const prima = global.$;
    global.$ = x => x;
    try { prova(); } finally { global.$ = prima; }
}

function salvataggiDalPulsante(pulsante, chiave) {
    const salvati = [];
    const revisore = Object.create(Revisore.prototype);
    revisore.salvaCampoInDatoTracciato = (key, value, codice) => salvati.push({ key, value, codice });
    conJQueryFinto(() => revisore.salvaCampoTracciatoDaPulsante(pulsante, chiave));
    return salvati;
}

// Il 23/12 su Edro21 un Salva mandava un salvataggio per ogni scheda disegnata e il testo
// era sempre quello della prima scheda, letto per id.
test('il Salva della nota salva una volta il testo della sua scheda, non della prima', () => {
    const pulsanti = paginaDiSchede([
        { codice: '111', chiave: 'noteImpaginato', testo: 'A' },
        { codice: '222', chiave: 'noteImpaginato', testo: '' },
        { codice: '333', chiave: 'noteImpaginato', testo: 'B' }
    ]);

    assert.deepStrictEqual(salvataggiDalPulsante(pulsanti[2], 'noteImpaginato'),
        [{ key: 'noteImpaginato', value: 'B', codice: '333' }]);
});

test('sulla scheda di un gruppo la nota va al gruppo', () => {
    const pulsanti = paginaDiSchede([{ codice: '111,222', gruppo: true, chiave: 'noteImpaginato', testo: 'nota del gruppo' }]);

    assert.deepStrictEqual(salvataggiDalPulsante(pulsanti[0], 'noteImpaginato'),
        [{ key: 'noteImpaginato', value: 'nota del gruppo', codice: '111,222' }]);
});

test('una nota svuotata si salva vuota', () => {
    const pulsanti = paginaDiSchede([{ codice: '111', chiave: 'noteImpaginato', testo: '' }]);

    assert.deepStrictEqual(salvataggiDalPulsante(pulsanti[0], 'noteImpaginato'),
        [{ key: 'noteImpaginato', value: '', codice: '111' }]);
});

test('senza il campo nella scheda non si salva niente', () => {
    const pulsanti = paginaDiSchede([{ codice: '111', chiave: 'altroCampo', testo: 'x' }]);

    assert.deepStrictEqual(salvataggiDalPulsante(pulsanti[0], 'noteImpaginato'), []);
});

// Il gestore agganciato al documento dentro il ciclo delle schede si moltiplicava: uno in piu'
// per ogni scheda disegnata, e uno in piu' a ogni ridisegno dell'elenco. E un onclick scritto
// nell'HTML non parte proprio: la Content-Security-Policy di Istanta lo blocca.
test('negli script di agenzia il Salva della nota e\' un pulsante con il nome del campo', () => {
    for (const cliente of ['edro21', 'coopfi', 'famila', 'pac', 'trea']) {
        const agenzia = sorgente('Istanta/ScriptAgenzia/' + cliente + '/agenzia.js');

        assert.ok(!agenzia.includes("$(document).on('click', '#salvaNoteImpaginato'"),
            'in ' + cliente + ' il clic agganciato al documento si ripete per ogni scheda');
        assert.ok(!agenzia.includes("$('#NoteImpaginato').val()"),
            'in ' + cliente + ' il testo letto per id e\' quello della prima scheda');

        const inizio = agenzia.indexOf('id="salvaNoteImpaginato"');
        assert.ok(inizio >= 0, 'il caso va aggiornato se ' + cliente + ' non ha piu\' quel pulsante');
        const pulsante = agenzia.slice(inizio, agenzia.indexOf('/>', inizio));

        assert.ok(pulsante.includes('salvaCampoTracciato="noteImpaginato"'),
            'in ' + cliente + ' il pulsante deve dire quale campo salva');
        assert.ok(!pulsante.includes('onclick='),
            'in ' + cliente + ' un onclick nell\'HTML e\' bloccato dalla Content-Security-Policy');
    }
});

test('il revisore ascolta il Salva dei campi del tracciato una volta sola, nel costruttore', () => {
    const revisore = sorgente('Istanta/wwwroot/js/revisore.js');

    const inizio = revisore.indexOf('constructor() {');
    const costruttore = revisore.slice(inizio, revisore.indexOf('\n    }', inizio));

    assert.ok(costruttore.includes('$(document).on("click", "[salvaCampoTracciato]"'),
        'l\'ascolto deve stare dove si esegue una volta per pagina');
    assert.ok(costruttore.includes('salvaCampoTracciatoDaPulsante($(this), $(this).attr("salvaCampoTracciato"))'),
        'il campo da salvare e\' quello scritto sul pulsante');
    assert.strictEqual((revisore.match(/\[salvaCampoTracciato\]/g) || []).length, 1,
        'un secondo ascolto farebbe due salvataggi per clic');
});

/* ---- TASK-4ea3000e: dopo il Salva il bordo rosso se ne va ---- */

// Una pagina finta di schede per il dopo salvataggio: $(".record-revisione") le elenca, ogni scheda
// ha i suoi attributi e il suo campo; i campi rivalutati finiscono in rivalutati.
// opzioni (facoltativo): vistaSottogruppi, List dei record; vi si scrive inviati, i valori mandati al server.
function salvataggioDelCampo(schede, esito, opzioni) {
    opzioni = opzioni || {};
    const rivalutati = [];
    const elementi = schede.map(s => {
        const campo = { scheda: s.nome };
        return {
            attr: nome => ({ is_gruppo: s.gruppo ? 'true' : 'false', referenzaCodice: s.codice, codice_gruppo: s.gruppo ? s.codice : s.gruppoDi || s.codice })[nome],
            find: selettore => ({ each: fn => { if (selettore === '[campoTracciato="' + s.chiave + '"]') fn.call(campo); } })
        };
    });
    const globali = {
        $: x => {
            if (x === '.record-revisione') return { each: fn => elementi.forEach(e => fn.call(e)) };
            if (x === '#CmbTracciato') return { val: () => '0' };
            if (x === '#Promo') return { val: () => '1' };
            return x;
        },
        Call: {
            do: (controller, azione, metodo, dati, sender, risposta) => { opzioni.inviati = dati.stringhe; risposta(esito, sender); },
            motivoDellErrore: r => (r && r.errore ? r.errore : null)
        },
        showLoading: () => {}, hideLoading: () => {}, mostraMessaggio: () => {},
        keyScattoCodiceGruppo: 'Scatto.CodiceGruppo', keyScattoCodiceSottogruppo: 'Scatto.CodiceSottogruppo',
        keyRefCodice: 'Referenza.Codice',
        revInstance: { modalitaSottogruppi: opzioni.vistaSottogruppi == true }
    };
    const prima = {};
    Object.keys(globali).forEach(k => { prima[k] = global[k]; global[k] = globali[k]; });
    const errore = console.error;
    console.error = () => {};
    try {
        const revisore = Object.create(Revisore.prototype);
        revisore.List = opzioni.List || [];
        revisore.controlChangeText = campo => rivalutati.push(campo.scheda);
        revisore.inviaCampoInDatoTracciato('noteImpaginato', 'nota', schede[0].codice);
    }
    finally {
        Object.keys(globali).forEach(k => { global[k] = prima[k]; });
        console.error = errore;
    }
    return rivalutati;
}

test('TASK-4ea3000e: salvata la nota, il suo campo si rivaluta solo nella scheda del codice salvato', () => {
    assert.deepStrictEqual(salvataggioDelCampo([
        { nome: 'salvata', codice: '111', chiave: 'noteImpaginato' },
        { nome: 'altra', codice: '222', chiave: 'noteImpaginato' },
        { nome: 'gruppo omonimo', codice: '111', gruppo: true, chiave: 'noteImpaginato' }
    ], {}), ['salvata']);

    assert.deepStrictEqual(salvataggioDelCampo([
        { nome: 'del gruppo', codice: '111,222', gruppo: true, chiave: 'noteImpaginato' },
        { nome: 'referenza del gruppo', codice: '111', gruppoDi: '111,222', chiave: 'noteImpaginato' }
    ], {}), ['del gruppo']);
});

test('TASK-4ea3000e: se il salvataggio fallisce il bordo resta', () => {
    assert.deepStrictEqual(salvataggioDelCampo([{ nome: 'salvata', codice: '111', chiave: 'noteImpaginato' }], { errore: 'no' }), []);
});

/* ---- TASK-4ea3000e: il salvataggio dalla vista Sottogruppi ---- */

function recordDi(ref, gruppo, sottogruppo) {
    const r = { 'Referenza.Codice': ref, 'Scatto.CodiceGruppo': gruppo };
    if (sottogruppo) r['Scatto.CodiceSottogruppo'] = sottogruppo;
    return { isGruppo: false, recordInTracciato: r };
}

test('TASK-4ea3000e: dalla vista Sottogruppi il salvataggio porta il flag e aggiorna solo i record del sottogruppo', () => {
    const gruppo = '103902,15862,539753';
    const sottogruppo = '15862,539753';
    const List = [
        recordDi('15862', gruppo, sottogruppo),
        recordDi('539753', gruppo, sottogruppo),
        recordDi('103902', gruppo, '103902')
    ];
    const opzioni = { vistaSottogruppi: true, List };
    const rivalutati = salvataggioDelCampo([
        { nome: 'sottogruppo', codice: sottogruppo, gruppo: true, chiave: 'noteImpaginato' },
        { nome: 'altro sottogruppo', codice: '103902,15862', gruppo: true, chiave: 'noteImpaginato' }
    ], {}, opzioni);

    assert.deepStrictEqual(opzioni.inviati, [sottogruppo, 'noteImpaginato', 'nota', 'sottogruppo']);
    assert.deepStrictEqual(List.map(r => r.recordInTracciato.noteImpaginato), ['nota', 'nota', undefined]);
    assert.deepStrictEqual(rivalutati, ['sottogruppo']);
});

test('TASK-4ea3000e: nella vista normale niente flag e il gruppo si cerca solo per codice gruppo', () => {
    const gruppo = '103902,15862,539753';
    const List = [
        recordDi('15862', gruppo, '15862,539753'),
        recordDi('103902', gruppo),
        recordDi('15862', '15862,539753')
    ];
    const opzioni = { List };
    salvataggioDelCampo([{ nome: 'gruppo', codice: gruppo, gruppo: true, chiave: 'noteImpaginato' }], {}, opzioni);

    assert.deepStrictEqual(opzioni.inviati, [gruppo, 'noteImpaginato', 'nota']);
    assert.deepStrictEqual(List.map(r => r.recordInTracciato.noteImpaginato), ['nota', 'nota', undefined]);
});

test('TASK-4ea3000e: una referenza singola nella vista Sottogruppi non porta il flag', () => {
    const opzioni = { vistaSottogruppi: true };
    salvataggioDelCampo([{ nome: 'singola', codice: '111', chiave: 'noteImpaginato' }], {}, opzioni);
    assert.deepStrictEqual(opzioni.inviati, ['111', 'noteImpaginato', 'nota']);
});
