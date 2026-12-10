/*
 * I20-1296: la scheda Visual della pagina Mappa stili, modificabile (mappaStiliVisual.js).
 *
 * Si verificano le parti che decidono qualcosa, senza la pagina: che sui file veri dei clienti la
 * vista non cambi niente finche' non si modifica, la ricerca, la sostituzione in una riga e in tutte
 * (con la conferma e senza scrivere il file), le righe aggiunte, tolte, le meccaniche nuove, rinominate
 * e duplicate, il riepilogo, la validazione prima del salvataggio e l'HTML che ne esce.
 * I20-1300: l'eliminazione di una meccanica, con conferma e riepilogo.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const MappaStiliVisual = require('../../Istanta/wwwroot/js/mappaStiliVisual.js');

function sorgente(percorso) {
    return fs.readFileSync(path.join(__dirname, '..', '..', percorso), 'utf8').replace(/^﻿/, '');
}

const FILE = {};
function mappa(cliente) {
    if (!FILE[cliente]) {
        FILE[cliente] = JSON.parse(sorgente('Istanta/wwwroot/external_source/' + cliente + '/SourceMappaStili.json'));
    }
    return FILE[cliente];
}

/// Le versioni dei file veri: la principale di Edro21 e di Trea, e il nuovo format di Edro21.
const VERSIONI = [['Edro21', 'stileList'], ['Edro21', 'nuovoFormat'], ['Trea', 'stileList']];

function vista(righe, opzioni) {
    const v = new MappaStiliVisual('x', opzioni);
    v.ricomincia(righe);
    return v;
}

/// Una mappa piccola, scritta qui, per i casi precisi.
function piccola() {
    return [
        { meccanica: 'TP_MM', nome_campo: 'descr_nome', stile: '27_DESCR_Nome' },
        { meccanica: 'TP_MM', nome_campo: 'Reparto_33', stile: '27_DIC_Rep_33' },
        { meccanica: 'TP_FID', nome_campo: 'descr_nome', stile: '27_DESCR_Nome' },
        { meccanica: 'TP_FID', nome_campo: 'Reparto_33', stile: '27_DIC_Rep_33' },
        { meccanica: 'TP_MM', nome_campo: 'prezzo', stile: 'PREZ_27_Offerta_27' }
    ];
}

function copia(x) { return JSON.parse(JSON.stringify(x)); }

const STILE = { testo: '', dove: 'stile', maiuscole: false, intero: false };
function criteri(c) { return Object.assign({}, STILE, c); }

/* ---------- file veri ---------- */

for (const [cliente, versione] of VERSIONI) {
    test(cliente + ' ' + versione + ': senza modifiche si salva identico e la validazione passa', () => {
        const righe = mappa(cliente)[versione];
        const v = vista(righe);
        assert.strictEqual(v.numeroModifiche(), 0);
        assert.deepStrictEqual(v.valida(), []);
        assert.strictEqual(JSON.stringify(v.righeDaSalvare()), JSON.stringify(righe));
        assert.deepStrictEqual(v.riepilogo(), []);
    });

    test(cliente + ' ' + versione + ': ogni riga ha la forma che il server accetta', () => {
        const v = vista(mappa(cliente)[versione]);
        for (const r of v.righeDaSalvare()) {
            for (const c of ['meccanica', 'nome_campo', 'stile']) {
                assert.strictEqual(typeof r[c], 'string', JSON.stringify(r));
            }
        }
    });
}

test('Edro21 stileList: l\'elenco ha una sezione chiusa per meccanica, senza JSON e senza Fidelity Promotion', () => {
    const righe = mappa('Edro21').stileList;
    const v = vista(righe);
    const h = v.html();
    const meccaniche = new Set(righe.map(r => r.meccanica));
    assert.strictEqual((h.match(/<details class="msvMeccanica/g) || []).length, meccaniche.size);
    assert.ok(!/<details[^>]* open/.test(h), 'nessuna meccanica aperta all\'inizio');
    assert.ok(!h.includes('[{') && !h.includes('{"'), 'niente JSON nella vista');
    assert.ok(!/Fidelity Promotion/i.test(h), 'gli stili possono chiamarsi PREZ_Fidelity, la frase no');
    assert.match(h, /id="msvSalva" disabled/);
});

test('Edro21 nuovoFormat: Sostituisci tutti cambia ogni punto trovato e nient\'altro', () => {
    const righe = mappa('Edro21').nuovoFormat;
    const prima = copia(righe);
    const v = vista(righe);
    const c = criteri({ testo: '27_' });
    const attese = righe.filter(r => r.stile.toLowerCase().includes('27_')).length;
    assert.ok(attese > 0);
    assert.strictEqual(v.cerca(c).length, attese);

    const n = v.sostituisciTutti('28_', c);
    assert.strictEqual(n, attese);
    const dopo = v.righeDaSalvare();
    assert.strictEqual(dopo.length, righe.length);
    dopo.forEach((r, i) => {
        const o = prima[i];
        assert.strictEqual(r.meccanica, o.meccanica);
        assert.strictEqual(r.nome_campo, o.nome_campo);
        assert.strictEqual(r.stile, o.stile.replace(/27_/gi, '28_'));
    });
    assert.deepStrictEqual(righe, prima, 'le righe lette non si toccano');
    assert.strictEqual(v.numeroModifiche(), attese);
});

/* ---------- ricerca ---------- */

test('ricerca negli stili, nei campi e nelle meccaniche, con maiuscole e valore intero', () => {
    const v = vista(piccola());
    assert.strictEqual(v.cerca(criteri({ testo: 'dic_rep' })).length, 2);
    assert.strictEqual(v.cerca(criteri({ testo: 'dic_rep', maiuscole: true })).length, 0);
    assert.strictEqual(v.cerca(criteri({ testo: 'DIC_Rep', maiuscole: true })).length, 2);
    assert.strictEqual(v.cerca(criteri({ testo: '27_DIC_Rep_33', intero: true })).length, 2);
    assert.strictEqual(v.cerca(criteri({ testo: '27_DIC_Rep', intero: true })).length, 0);
    assert.strictEqual(v.cerca(criteri({ testo: 'reparto', dove: 'nome_campo' })).length, 2);
    assert.strictEqual(v.cerca(criteri({ testo: 'TP_FID', dove: 'meccanica' })).length, 2);
    assert.deepStrictEqual(v.cerca(criteri({ testo: '' })), []);
});

test('i risultati dicono quante righe e quante meccaniche, con il testo trovato evidenziato', () => {
    const v = vista(piccola());
    v.criteri = criteri({ testo: '27_' });
    const h = v.htmlRisultati();
    assert.match(h, /<strong>5 righe trovate<\/strong> in 2 meccaniche/);
    assert.ok(h.includes('<mark>27_</mark>DIC_Rep_33'));
    assert.ok(h.includes('PREZ_<mark>27_</mark>Offerta_27'));
    assert.strictEqual((h.match(/data-azione="sostituisci"/g) || []).length, 5);
});

/* ---------- sostituzione ---------- */

test('Sostituisci cambia solo la riga scelta', () => {
    const v = vista(piccola());
    const c = criteri({ testo: '27_DIC_Rep_33' });
    const trovate = v.cerca(c);
    assert.strictEqual(trovate.length, 2);
    const tpMM = trovate.find(t => t.riga.meccanica === 'TP_MM');
    assert.ok(v.sostituisci(tpMM.id, '28_DIC_Rep_33', c));
    const r = v.righeDaSalvare();
    assert.strictEqual(r[1].stile, '28_DIC_Rep_33');
    assert.strictEqual(r[3].stile, '27_DIC_Rep_33');
    assert.strictEqual(v.numeroModifiche(), 1);
});

test('la sostituzione cambia ogni punto in cui compare il testo, o il valore intero se richiesto', () => {
    const v = vista(piccola());
    assert.strictEqual(v.sostituito('PREZ_27_Offerta_27', criteri({ testo: '27' }), '28'), 'PREZ_28_Offerta_28');
    assert.strictEqual(v.sostituito('PREZ_27_Offerta', criteri({ testo: 'prez', maiuscole: false }), 'X'), 'X_27_Offerta');
    assert.strictEqual(v.sostituito('PREZ_27_Offerta', criteri({ testo: 'prez', maiuscole: true }), 'X'), 'PREZ_27_Offerta');
    assert.strictEqual(v.sostituito('27_DIC_Rep_33', criteri({ testo: '27_DIC_Rep_33', intero: true }), 'NUOVO'), 'NUOVO');
    assert.strictEqual(v.sostituito('a.b', criteri({ testo: '.' }), '_'), 'a_b', 'i caratteri speciali si cercano per quello che sono');
});

test('Sostituisci tutti chiede conferma con il numero di righe; senza conferma non cambia niente', () => {
    let domanda = null;
    const v = vista(piccola(), { conferma: (t) => { domanda = t; return false; } });
    const c = criteri({ testo: '27_DIC_Rep_33' });
    assert.strictEqual(v.sostituisciTuttiConConferma('28_DIC_Rep_33', c), null);
    assert.match(domanda, /in 2 righe di 2 meccaniche/);
    assert.match(domanda, /Il file non viene salvato: per scrivere le modifiche premi Salva/);
    assert.strictEqual(v.numeroModifiche(), 0);
});

test('Sostituisci tutti confermato cambia solo la copia: il file si scrive con Salva', () => {
    const righe = piccola();
    const v = vista(righe, { conferma: () => true });
    // Se la sostituzione provasse a salvare, Call (che sotto Node non c'e') farebbe fallire il test.
    assert.strictEqual(typeof globalThis.Call, 'undefined');
    assert.strictEqual(v.sostituisciTuttiConConferma('28_', criteri({ testo: '27_' })), 5);
    assert.deepStrictEqual(righe, piccola(), 'le righe lette restano quelle del file');
    assert.strictEqual(v.righeDaSalvare()[4].stile, 'PREZ_28_Offerta_27', 'solo dove c\'e\' 27_');
    assert.match(v.htmlBarra(), /id="msvSalva">Salva/);
});

test('niente da sostituire: nessuna domanda', () => {
    let chiesto = false;
    const v = vista(piccola(), { conferma: () => { chiesto = true; return true; } });
    assert.strictEqual(v.sostituisciTuttiConConferma('x', criteri({ testo: 'nonCe' })), null);
    assert.strictEqual(chiesto, false);
});

test('sostituendo nelle meccaniche le righe passano alla meccanica nuova', () => {
    const v = vista(piccola());
    v.sostituisciTutti('TP_CARTA', criteri({ testo: 'TP_FID', dove: 'meccanica', intero: true }));
    assert.deepStrictEqual(v.meccaniche(), ['TP_CARTA', 'TP_MM']);
    assert.strictEqual(v.gruppi.get('TP_CARTA').length, 2);
});

/* ---------- modifiche alle righe e alle meccaniche ---------- */

test('una riga aggiunta va dopo l\'ultima riga della sua meccanica e va completata prima di salvare', () => {
    const v = vista(piccola());
    const voce = v.aggiungiRiga('TP_FID');
    let r = v.righeDaSalvare();
    assert.strictEqual(r.length, 6);
    assert.deepStrictEqual(r[4], { meccanica: 'TP_FID', nome_campo: '', stile: '' });
    assert.deepStrictEqual(v.valida().map(e => e.testo), ['Meccanica TP_FID: 1 riga senza campo, 1 riga senza stile']);

    v.imposta(voce.id, 'nome_campo', ' prezzo ');
    v.imposta(voce.id, 'stile', 'PREZ_Fid');
    assert.deepStrictEqual(v.valida(), []);
    r = v.righeDaSalvare();
    assert.deepStrictEqual(r[4], { meccanica: 'TP_FID', nome_campo: 'prezzo', stile: 'PREZ_Fid' }, 'senza spazi ai bordi');
    assert.deepStrictEqual(v.riepilogo(), [{ meccanica: 'TP_FID', cambiate: 0, aggiunte: 1, tolte: 0 }]);
});

test('una riga tolta sparisce dal file e conta fra le tolte; una riga nuova tolta non conta', () => {
    const v = vista(piccola());
    const tpMM = v.gruppi.get('TP_MM');
    v.rimuovi(tpMM[1].id);
    assert.strictEqual(v.righeDaSalvare().length, 4);
    assert.ok(!v.righeDaSalvare().some(r => r.meccanica === 'TP_MM' && r.nome_campo === 'Reparto_33'));
    assert.deepStrictEqual(v.riepilogo(), [{ meccanica: 'TP_MM', cambiate: 0, aggiunte: 0, tolte: 1 }]);

    const nuova = v.aggiungiRiga('TP_MM');
    v.rimuovi(nuova.id);
    assert.strictEqual(v.numeroModifiche(), 1);
});

test('uno stile svuotato blocca il salvataggio e il messaggio dice la meccanica', () => {
    const v = vista(piccola());
    v.imposta(v.gruppi.get('TP_MM')[0].id, 'stile', '  ');
    assert.deepStrictEqual(v.valida().map(e => e.meccanica), ['TP_MM']);
    assert.match(v.valida()[0].testo, /Meccanica TP_MM: 1 riga senza stile/);
});

test('un valore riportato com\'era non e\' una modifica', () => {
    const v = vista(piccola());
    const id = v.gruppi.get('TP_MM')[0].id;
    v.imposta(id, 'stile', 'ALTRO');
    assert.strictEqual(v.numeroModifiche(), 1);
    v.imposta(id, 'stile', '27_DESCR_Nome');
    assert.strictEqual(v.numeroModifiche(), 0);
});

test('nuova meccanica: nome obbligatorio e diverso dagli altri, con una riga da completare', () => {
    const v = vista(piccola());
    assert.match(v.nuovaMeccanica('  '), /vuoto/);
    assert.match(v.nuovaMeccanica('TP_MM'), /esiste già/);
    assert.strictEqual(v.nuovaMeccanica(' TP_NUOVA '), null);
    assert.deepStrictEqual(v.righeDaSalvare()[5], { meccanica: 'TP_NUOVA', nome_campo: '', stile: '' });
    assert.ok(v.aperti.has('TP_NUOVA'));
    assert.strictEqual(v.valida().length, 1);
});

test('rinomina: tutte le righe passano al nome nuovo, che non deve esistere', () => {
    const v = vista(piccola());
    assert.match(v.rinomina('TP_MM', 'TP_FID'), /esiste già/);
    assert.strictEqual(v.rinomina('TP_MM', 'TP_MM2'), null);
    const r = v.righeDaSalvare();
    assert.deepStrictEqual(r.map(x => x.meccanica), ['TP_MM2', 'TP_MM2', 'TP_FID', 'TP_FID', 'TP_MM2']);
    assert.deepStrictEqual(v.rinomine, [{ da: 'TP_MM', a: 'TP_MM2' }]);
    assert.deepStrictEqual(v.riepilogo(), [{ meccanica: 'TP_MM2', cambiate: 3, aggiunte: 0, tolte: 0 }]);
});

test('duplica: le righe copiate col nome nuovo dopo l\'ultima dell\'originale, che resta identica', () => {
    const v = vista(piccola());
    assert.match(v.duplica('TP_FID', 'TP_MM'), /esiste già/);
    assert.strictEqual(v.duplica('TP_FID', 'TP_FID2'), null);
    const r = v.righeDaSalvare();
    assert.strictEqual(r.length, 7);
    assert.deepStrictEqual(r.slice(2, 6), [
        piccola()[2], piccola()[3],
        { meccanica: 'TP_FID2', nome_campo: 'descr_nome', stile: '27_DESCR_Nome' },
        { meccanica: 'TP_FID2', nome_campo: 'Reparto_33', stile: '27_DIC_Rep_33' }
    ]);
    assert.deepStrictEqual(v.riepilogo(), [{ meccanica: 'TP_FID2', cambiate: 0, aggiunte: 2, tolte: 0 }]);
});

test('Edro21 nuovoFormat: duplicare una meccanica lascia identiche le altre righe', () => {
    const righe = mappa('Edro21').nuovoFormat;
    const v = vista(righe);
    const n = righe.filter(r => r.meccanica === 'TP_MM').length;
    assert.strictEqual(v.duplica('TP_MM', 'TP_MM2'), null);
    const dopo = v.righeDaSalvare();
    assert.strictEqual(dopo.length, righe.length + n);
    assert.deepStrictEqual(dopo.filter(r => r.meccanica !== 'TP_MM2'), righe);
});

/* ---------- I20-1300: eliminare una meccanica ---------- */

/// La vista con conferma e pagina finte: azione() si prova senza il browser.
function vistaConPagina(righe, risposta) {
    const fatti = { domande: [], ridisegni: 0 };
    const v = vista(righe, { conferma: t => { fatti.domande.push(t); return risposta; } });
    v.dopoModifica = () => { };
    v.ridisegna = () => { fatti.ridisegni++; };
    return { v, fatti };
}

test('elimina meccanica: chiede conferma con il numero di righe, toglie tutte le sue righe e lascia identiche le altre', () => {
    const { v, fatti } = vistaConPagina(piccola(), true);
    v.aperti.add('TP_MM');
    v.azione('eliminaMeccanica', null, 'TP_MM');
    assert.deepStrictEqual(fatti.domande, ['Eliminare la meccanica TP_MM con 3 righe?\n\nIl file non viene salvato: per scrivere le modifiche premi Salva.']);
    assert.strictEqual(v.gruppi.has('TP_MM'), false);
    assert.strictEqual(v.aperti.has('TP_MM'), false);
    assert.deepStrictEqual(v.righeDaSalvare(), [piccola()[2], piccola()[3]]);
    assert.deepStrictEqual(v.riepilogo(), [{ meccanica: 'TP_MM', cambiate: 0, aggiunte: 0, tolte: 3 }]);
    assert.strictEqual(v.numeroModifiche(), 3);
    assert.match(v.messaggio.testo, /Meccanica TP_MM eliminata\. Il file non è ancora salvato: premi Salva\./);
    assert.strictEqual(fatti.ridisegni, 1);
});

test('elimina meccanica non confermata: niente cambia', () => {
    const { v, fatti } = vistaConPagina(piccola(), false);
    v.azione('eliminaMeccanica', null, 'TP_MM');
    assert.strictEqual(fatti.domande.length, 1);
    assert.strictEqual(v.gruppi.get('TP_MM').length, 3);
    assert.strictEqual(v.numeroModifiche(), 0);
    assert.deepStrictEqual(v.eliminate, []);
    assert.strictEqual(fatti.ridisegni, 0);
});

test('il riepilogo dice quali meccaniche sono eliminate e con quante righe; Annulla modifiche le rimette', () => {
    const { v } = vistaConPagina(piccola(), true);
    assert.strictEqual(v.eliminaMeccanica('TP_FID'), null);
    v.riepilogoAperto = true;
    assert.match(v.htmlRiepilogo(), /<li>Meccanica <code>TP_FID<\/code> eliminata \(2 righe\)<\/li>/);
    v.azione('annullaModifiche');
    assert.strictEqual(v.gruppi.get('TP_FID').length, 2);
    assert.deepStrictEqual(v.eliminate, []);
    assert.strictEqual(JSON.stringify(v.righeDaSalvare()), JSON.stringify(piccola()));
});

test('una meccanica nuova mai salvata, eliminata, sparisce senza comparire nel riepilogo', () => {
    const v = vista(piccola());
    assert.strictEqual(v.nuovaMeccanica('TP_NUOVA'), null);
    assert.strictEqual(v.eliminaMeccanica('TP_NUOVA'), null);
    assert.deepStrictEqual(v.eliminate, []);
    assert.strictEqual(v.numeroModifiche(), 0);
    assert.strictEqual(JSON.stringify(v.righeDaSalvare()), JSON.stringify(piccola()));
    assert.match(v.eliminaMeccanica('ASSENTE'), /non c'è/);
});

test('eliminando una meccanica con righe aggiunte, le aggiunte spariscono e contano solo le righe del file', () => {
    const v = vista(piccola());
    v.aggiungiRiga('TP_FID');
    assert.strictEqual(v.eliminaMeccanica('TP_FID'), null);
    assert.deepStrictEqual(v.eliminate, [{ meccanica: 'TP_FID', righe: 2 }]);
    assert.deepStrictEqual(v.riepilogo(), [{ meccanica: 'TP_FID', cambiate: 0, aggiunte: 0, tolte: 2 }]);
});

test('Edro21 nuovoFormat: eliminare una meccanica lascia identiche, e nello stesso ordine, le altre righe', () => {
    const righe = mappa('Edro21').nuovoFormat;
    const v = vista(righe);
    const n = righe.filter(r => r.meccanica === 'TP_MM').length;
    assert.ok(n > 0);
    assert.strictEqual(v.eliminaMeccanica('TP_MM'), null);
    const dopo = v.righeDaSalvare();
    assert.strictEqual(dopo.length, righe.length - n);
    assert.deepStrictEqual(dopo, righe.filter(r => r.meccanica !== 'TP_MM'));
    assert.deepStrictEqual(v.valida(), []);
});

/* ---------- riepilogo e HTML ---------- */

test('il riepilogo prima del salvataggio elenca le meccaniche con cambiate, aggiunte e tolte', () => {
    const v = vista(piccola());
    v.imposta(v.gruppi.get('TP_MM')[0].id, 'stile', 'NUOVO');
    v.rimuovi(v.gruppi.get('TP_FID')[1].id);
    v.riepilogoAperto = true;
    const h = v.htmlRiepilogo();
    assert.match(h, /<code>TP_FID<\/code><\/td><td class="text-end"><\/td><td class="text-end"><\/td><td class="text-end">1<\/td>/);
    assert.match(h, /<code>TP_MM<\/code><\/td><td class="text-end">1<\/td>/);
    assert.match(h, /data-azione="confermaSalva"/);
    assert.match(h, /data-azione="chiudiRiepilogo"/);
    v.riepilogoAperto = false;
    assert.strictEqual(v.htmlRiepilogo(), '');
});

test('una meccanica aperta mostra le righe modificabili; le modificate sono segnate', () => {
    const v = vista(piccola());
    v.imposta(v.gruppi.get('TP_MM')[0].id, 'stile', 'NUOVO');
    v.aperti.add('TP_MM');
    const h = v.htmlElenco();
    assert.match(h, /<details class="msvMeccanica[^"]*" data-meccanica="TP_MM" open>/);
    assert.match(h, /data-meccanica="TP_MM" open>.*\(modificata\)/s);
    assert.strictEqual((h.match(/class="form-control form-control-sm msvCampo"/g) || []).length, 6, 'campo e stile delle 3 righe di TP_MM');
    assert.ok(h.includes('class="table-info"'));
    assert.ok(h.includes('data-azione="duplica" data-meccanica="TP_MM"'));
    assert.ok(h.includes('data-azione="rinomina" data-meccanica="TP_MM"'));
    //I20-1300
    assert.ok(h.includes('class="btn btn-sm btn-outline-danger msvAzione" data-azione="eliminaMeccanica" data-meccanica="TP_MM">Elimina meccanica</button>'));
    assert.ok(h.includes('data-azione="aggiungiRiga" data-meccanica="TP_MM"'));
});

test('i testi del file passano dall\'escape', () => {
    const v = vista([{ meccanica: '<b>x</b>', nome_campo: 'a"b', stile: "<script>alert('1')</script>" }]);
    v.aperti.add('<b>x</b>');
    v.criteri = criteri({ testo: 'script' });
    const h = v.html();
    assert.ok(!h.includes('<script>'));
    assert.ok(!h.includes('<b>x</b>'));
    assert.ok(h.includes('&lt;b&gt;x&lt;/b&gt;'));
    assert.ok(h.includes('a&quot;b'));
});

test('una versione senza righe invita a creare una meccanica', () => {
    const v = vista([]);
    assert.match(v.htmlElenco(), /non ha ancora righe/);
});

test('la pagina usa la vista nuova e non dice piu\' che la mappa arriva da Fidelity', () => {
    const pagina = sorgente('Istanta/Views/FrameworkCss/MappaStili.cshtml');
    assert.match(pagina, /src="~\/js\/mappaStiliVisual\.js\?v=\d+"/);
    assert.match(pagina, /new MappaStiliVisual\("visualBody"/);
    assert.ok(!pagina.includes('mostra("MappaStili")'));
    assert.ok(!/MappaStili/.test(sorgente('Istanta/wwwroot/js/visualSource.js').replace(/\/\/I20-1296.*$/m, '')),
        'visualSource.js non disegna piu\' la Mappa stili');
    assert.ok(!/Fidelity/i.test(sorgente('Istanta/wwwroot/js/mappaStiliVisual.js')));
});

/* ---- TASK-4d2589bb: versioni aggiunte ed eliminate dalla pagina ---- */

test('nuova versione: nome valido e che nel file non c\'e\'', () => {
    const chiavi = ['stileList', 'nuovoFormat', 'altro'];
    assert.strictEqual(MappaStiliVisual.controllaNuovaVersione('box7', chiavi), null);
    assert.strictEqual(MappaStiliVisual.controllaNuovaVersione('  box7 ', chiavi), null);
    assert.strictEqual(MappaStiliVisual.controllaNuovaVersione('nuovoFormat', chiavi), "La versione nuovoFormat c'e' gia' nel file.");
    //Anche una chiave che non e' una versione blocca il nome.
    assert.strictEqual(MappaStiliVisual.controllaNuovaVersione('altro', chiavi), "La versione altro c'e' gia' nel file.");
    assert.match(MappaStiliVisual.controllaNuovaVersione('nuovo-format', chiavi), /^Nome di versione non valido: nuovo-format\./);
    assert.strictEqual(MappaStiliVisual.controllaNuovaVersione('', chiavi), 'Scrivi il nome della versione.');
    assert.strictEqual(MappaStiliVisual.controllaNuovaVersione(null, chiavi), 'Scrivi il nome della versione.');
});

test('elimina versione: solo se vuota, mai la principale, e dice perche\'', () => {
    const riga = { meccanica: 'TP_MM', nome_campo: 'prezzo', stile: 'S' };
    assert.strictEqual(MappaStiliVisual.controllaEliminaVersione('prova', []), null);
    assert.strictEqual(MappaStiliVisual.controllaEliminaVersione('prova', [riga]),
        "La versione prova ha 1 riga: si puo' eliminare solo una versione vuota. Togli tutte le righe, salva e riprova.");
    assert.strictEqual(MappaStiliVisual.controllaEliminaVersione('prova', [riga, riga]),
        "La versione prova ha 2 righe: si puo' eliminare solo una versione vuota. Togli tutte le righe, salva e riprova.");
    assert.strictEqual(MappaStiliVisual.controllaEliminaVersione('stileList', []), "La versione principale stileList non si puo' eliminare.");
    assert.strictEqual(MappaStiliVisual.controllaEliminaVersione('manca', undefined), "La versione manca non c'e' nel file.");
    //Il file vero di Edro21: nuovoFormat ha righe e non si elimina.
    assert.match(MappaStiliVisual.controllaEliminaVersione('nuovoFormat', mappa('Edro21').nuovoFormat), /^La versione nuovoFormat ha .* righe: si puo' eliminare solo una versione vuota/);
});
