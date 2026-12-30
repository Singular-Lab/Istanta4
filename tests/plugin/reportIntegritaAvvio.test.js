/*
 * I20-981 (Lotto 1): le regole di avvio del Report Integrita'.
 *
 * Il difetto segnalato era che, quando la lista va scaricata, il report non parte piu'.
 * La sequenza vera vive in indexNew.js e non si carica sotto Node; qui si verificano le
 * decisioni che la guidano, che prima stavano inline nel gestore del bottone.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');

const avvio = require('../../plugin/reportIntegrita/avvio');

const adesso = new Date(2026, 8, 21, 12, 0, 0); //21/09/2026 12:00:00

test('la data italiana scritta dal plugin si rilegge', () => {
    const data = avvio.leggiDataItaliana('21/09/2026, 09:20:33');

    assert.notStrictEqual(data, null);
    assert.strictEqual(data.getFullYear(), 2026);
    assert.strictEqual(data.getMonth(), 8);
    assert.strictEqual(data.getDate(), 21);
    assert.strictEqual(data.getHours(), 9);
    assert.strictEqual(data.getMinutes(), 20);
    assert.strictEqual(data.getSeconds(), 33);

    //Senza virgola, come la scrivono alcuni runtime.
    assert.notStrictEqual(avvio.leggiDataItaliana('21/09/2026 09:20:33'), null);
});

test('una data non leggibile non viene inventata', () => {
    assert.strictEqual(avvio.leggiDataItaliana(null), null);
    assert.strictEqual(avvio.leggiDataItaliana(''), null);
    assert.strictEqual(avvio.leggiDataItaliana('Mai scaricato'), null);
    assert.strictEqual(avvio.leggiDataItaliana('21/09/26, 09:20:33'), null, 'anno a due cifre');
    //Date farebbe scorrere il 31 febbraio al primo marzo.
    assert.strictEqual(avvio.leggiDataItaliana('31/02/2026, 10:00:00'), null);
});

test('la lista e\' recente solo dentro l\'ora', () => {
    assert.strictEqual(avvio.listaERecente('21/09/2026, 11:30:00', adesso), true);
    assert.strictEqual(avvio.listaERecente('21/09/2026, 11:00:01', adesso), true);
    assert.strictEqual(avvio.listaERecente('21/09/2026, 10:59:00', adesso), false);
    assert.strictEqual(avvio.listaERecente('20/09/2026, 11:30:00', adesso), false);
});

test('una lista senza data o con data nel futuro si riscarica', () => {
    //Il lato sicuro: meglio un download in piu' che un confronto su una lista di eta' ignota.
    assert.strictEqual(avvio.listaERecente(null, adesso), false);
    assert.strictEqual(avvio.listaERecente('Mai scaricato', adesso), false);
    assert.strictEqual(avvio.listaERecente('21/09/2026, 13:00:00', adesso), false);
});

test('il report esistente si chiede solo entro le quattro ore', () => {
    const dueOreFa = new Date(2026, 8, 21, 10, 0, 0).toISOString();
    const treOreFa = new Date(2026, 8, 21, 9, 0, 0).toISOString();
    const cinqueOreFa = new Date(2026, 8, 21, 7, 0, 0).toISOString();

    const recente = avvio.decidiReportEsistente(new Date(2026, 8, 21, 11, 30, 0).toISOString(), adesso);
    assert.strictEqual(recente.chiedi, true);
    assert.strictEqual(recente.vecchio, false);

    //Esattamente due ore: si chiede ancora senza evidenziare.
    assert.deepStrictEqual(
        { chiedi: avvio.decidiReportEsistente(dueOreFa, adesso).chiedi, vecchio: avvio.decidiReportEsistente(dueOreFa, adesso).vecchio },
        { chiedi: true, vecchio: false });

    const vecchio = avvio.decidiReportEsistente(treOreFa, adesso);
    assert.strictEqual(vecchio.chiedi, true);
    assert.strictEqual(vecchio.vecchio, true, 'oltre due ore la data va in evidenza');

    const scaduto = avvio.decidiReportEsistente(cinqueOreFa, adesso);
    assert.strictEqual(scaduto.chiedi, false, 'oltre quattro ore si rifa senza chiedere');
});

test('un report senza data valida non blocca l\'operatore', () => {
    assert.strictEqual(avvio.decidiReportEsistente(null, adesso).chiedi, false);
    assert.strictEqual(avvio.decidiReportEsistente('', adesso).chiedi, false);
    assert.strictEqual(avvio.decidiReportEsistente('non una data', adesso).chiedi, false);
});

test('il range di pagine tiene solo i nomi numerici', () => {
    assert.strictEqual(avvio.componiRangePagine(['1', '2', '3']), '1,2,3');
    assert.strictEqual(avvio.componiRangePagine(['I', '1', 'Copertina', '2']), '1,2');
    assert.strictEqual(avvio.componiRangePagine([]), '');
    assert.strictEqual(avvio.componiRangePagine(null), '');
});

test('il report si chiude quando cambia il documento sotto', () => {
    const doc = '/Volumi/Lavori/vol_21-05-26.indd';

    assert.strictEqual(avvio.deveChiudereReport(doc, doc), false);
    assert.strictEqual(avvio.deveChiudereReport(doc, '/Volumi/Lavori/altro.indd'), true);
    //Nessun documento aperto: il report non si puo' piu' verificare, quindi si chiude.
    assert.strictEqual(avvio.deveChiudereReport(doc, null), true);
    assert.strictEqual(avvio.deveChiudereReport(doc, ''), true);
    //Se non sappiamo su cosa e' nato, non si chiude niente.
    assert.strictEqual(avvio.deveChiudereReport(null, doc), false);
    assert.strictEqual(avvio.deveChiudereReport('', doc), false);
});

test('dopo la scheda il record torna dove gli spetta', () => {
    //La stessa classificazione con cui il report nasce: un record ricontrollato e uno appena
    //analizzato devono finire nello stesso posto a parita' di esito.
    assert.strictEqual(
        avvio.categoriaRecordRicontrollato({ differenze: [], errors: [] }, false), 'recordGiusti');
    assert.strictEqual(
        avvio.categoriaRecordRicontrollato({ differenze: [{ label: 'Descrizione' }], errors: [] }, false), 'recordCambiati');
    assert.strictEqual(
        avvio.categoriaRecordRicontrollato({ differenze: [], errors: ['rotto'] }, false), 'recordConErrori');
    //Un box duplicato resta una segnalazione anche quando il resto e' a posto.
    assert.strictEqual(
        avvio.categoriaRecordRicontrollato({ differenze: [], errors: [] }, true), 'recordCambiati');
});

test('il box che non c\'e\' piu\' fa tornare la referenza fra le nuove', () => {
    //I nuovi si calcolano per differenza da chi nel report c'e' gia': basta che il record esca
    //dal report perche' la referenza ricompaia fra le nuove.
    const eliminato = avvio.esitoChiusuraScheda({ boxPresente: false, preAnalisi: null });
    assert.strictEqual(eliminato.azione, 'rimuovi');

    //Senza preanalisi non sappiamo niente di nuovo: dichiarare risolto quello che non abbiamo
    //controllato sarebbe peggio che lasciare il report com'era.
    const nonRicontrollato = avvio.esitoChiusuraScheda({ boxPresente: true, preAnalisi: null });
    assert.strictEqual(nonRicontrollato.azione, 'invariato');

    const risolto = avvio.esitoChiusuraScheda({
        boxPresente: true,
        preAnalisi: { differenze: [], errors: [] }
    });
    assert.strictEqual(risolto.azione, 'sposta');
    assert.strictEqual(risolto.categoria, 'recordGiusti');
});

test('le differenze di confronto sopravvivono al ricontrollo del box', () => {
    const record = {
        preAnalisi: {
            differenze: [
                { label: 'Descrizione', difference: 'vecchia -> nuova' },
                { label: 'tema', difference: 'Pasqua → Natale', origine: 'confronto' }
            ]
        }
    };

    //Il confronto guarda il dato della lista, non il box: il ricontrollo del box non lo puo'
    //vedere, e quindi va riportato com'era.
    const confronto = avvio.differenzeDiConfronto(record);
    assert.strictEqual(confronto.length, 1);
    assert.strictEqual(confronto[0].label, 'tema');

    const unite = avvio.differenzeDopoRicontrollo(
        [{ label: 'Foto', difference: 'mancante' }], confronto, null);

    assert.deepStrictEqual(unite.map(d => d.label), ['Foto', 'tema']);

    //Le vecchie segnalazioni di confronto non devono entrare due volte se arrivano gia' fra
    //quelle di integrita'.
    const senzaDoppioni = avvio.differenzeDopoRicontrollo(
        record.preAnalisi.differenze, confronto, null);
    assert.deepStrictEqual(senzaDoppioni.map(d => d.label), ['Descrizione', 'tema']);

    //Il duplicato si riscrive in fondo, come alla costruzione del report.
    const conDuplicato = avvio.differenzeDopoRicontrollo([], [], { index: 2, total: 3 });
    assert.strictEqual(conDuplicato.length, 1);
    assert.strictEqual(conDuplicato[0].label, 'Duplicato');
    assert.match(conDuplicato[0].difference, /istanza 2 di 3/);
});

test('il dato riletto dal server prende il posto di quello in lista', () => {
    const lista = [
        { idRec: 11, label: 'riga di lista', recordInTracciato: { 'Referenza.Codice': 'A', descr: 'vecchia' } },
        { idRec: 22, recordInTracciato: { 'Referenza.Codice': 'B', descr: 'altra' } }
    ];

    const esito = avvio.sostituisciRecordNellaLista(lista, [
        { idRec: 11, recordInTracciato: { 'Referenza.Codice': 'A', descr: 'nuova' } }
    ]);

    assert.strictEqual(esito.sostituiti, 1);
    assert.strictEqual(esito.records[0].recordInTracciato.descr, 'nuova');
    //La scheda non restituisce tutte le chiavi che la lista ha: quelle non si perdono.
    assert.strictEqual(esito.records[0].label, 'riga di lista');
    //Gli altri record non si toccano.
    assert.strictEqual(esito.records[1].recordInTracciato.descr, 'altra');

    //Senza idRec ci si aggancia al codice della referenza.
    const perCodice = avvio.sostituisciRecordNellaLista(
        [{ recordInTracciato: { 'Referenza.Codice': 'C', descr: 'vecchia' } }],
        [{ recordInTracciato: { 'Referenza.Codice': 'C', descr: 'nuova' } }]);
    assert.strictEqual(perCodice.sostituiti, 1);

    //Un record che nella lista non c'e' non si aggiunge: e' la lista a dire quali referenze
    //sono nel kit, e non e' questo il posto per cambiarlo.
    const estraneo = avvio.sostituisciRecordNellaLista(lista, [
        { idRec: 99, recordInTracciato: { 'Referenza.Codice': 'Z' } }
    ]);
    assert.strictEqual(estraneo.sostituiti, 0);
    assert.strictEqual(estraneo.records.length, 2);
});

test('il ricontrollo non tocca il report se non ha potuto confrontare', () => {
    //La preanalisi non rilancia: in caso di eccezione mette il messaggio negli errori e torna
    //le differenze raccolte fino a li', che possono essere zero. Quello zero non e' la prova
    //che le segnalazioni siano risolte, ed e' il caso che si presenta proprio quando il box e'
    //stato manomesso a mano, cioe' quando i problemi sono aumentati, non diminuiti.
    const inErrore = avvio.esitoChiusuraScheda({
        boxPresente: true,
        preAnalisi: { differenze: [], errors: ['Errore durante la pre analisi: qualcosa'] }
    });
    assert.strictEqual(inErrore.azione, 'invariato');
    assert.strictEqual(inErrore.motivo, 'errori');

    //Un record classificato per errore finirebbe fra quelli con errori, che il report non
    //mostra in nessuna scheda: sparirebbe dalla vista senza essere stato risolto.
    assert.strictEqual(
        avvio.categoriaRecordRicontrollato({ differenze: [], errors: ['rotto'] }, false), 'recordConErrori');

    //Niente da confrontare non vuol dire tutto a posto.
    const senzaDati = avvio.esitoChiusuraScheda({
        boxPresente: true,
        preAnalisi: { differenze: [], errors: [] },
        nienteDaConfrontare: true
    });
    assert.strictEqual(senzaDati.azione, 'invariato');
    assert.strictEqual(senzaDati.motivo, 'nienteDaConfrontare');

    //Con dati veri e analisi pulita si decide, come prima.
    assert.strictEqual(avvio.esitoChiusuraScheda({
        boxPresente: true,
        preAnalisi: { differenze: [], errors: [] }
    }).azione, 'sposta');
});

test('si riconosce quando non c\'e\' niente da confrontare', () => {
    assert.strictEqual(avvio.ciSonoDatiDaConfrontare(null), false);
    assert.strictEqual(avvio.ciSonoDatiDaConfrontare({}), false);
    assert.strictEqual(avvio.ciSonoDatiDaConfrontare(
        { compiledFields: [], listaFoto: [], fotoExtra: [], fotoExtraAuto: [] }), false);

    //Basta una cosa sola da guardare perche' il confronto abbia un senso.
    assert.strictEqual(avvio.ciSonoDatiDaConfrontare({ compiledFields: [{ labelName: 'descrizione' }] }), true);
    assert.strictEqual(avvio.ciSonoDatiDaConfrontare({ listaFoto: [{ nomeFoto: 'a.psd' }] }), true);
    assert.strictEqual(avvio.ciSonoDatiDaConfrontare({ fotoExtraAuto: [{ nome: 'bollo' }] }), true);
});


/* ---- I20-991: come si legge il nome di una label segnalata ---- */

const TRADUZIONI_EDRO = [
    { label: 'campo_offerta', traduzione: 'ANZICH\u00e8' },
    { label: 'campo_offerta_KgL_sconto', traduzione: 'PREZZI AL KG/L' },
    { label: 'sconto_effettivo_grande', traduzione: 'SCONTO EFFETTIVO' }
];

test('la label tradotta si legge come traduzione piu\' label fra parentesi', () => {
    // E' il caso della issue: davanti all'operatore "campo_offerta" non dice che quello e' il
    // prezzo di prima, ma la label serve ancora per ritrovare il campo in pagina.
    assert.strictEqual(
        avvio.etichettaSegnalazione('campo_offerta', TRADUZIONI_EDRO),
        'ANZICH\u00e8 (campo_offerta)');
    assert.strictEqual(
        avvio.etichettaSegnalazione('campo_offerta_KgL_sconto', TRADUZIONI_EDRO),
        'PREZZI AL KG/L (campo_offerta_KgL_sconto)');
    assert.strictEqual(
        avvio.etichettaSegnalazione('sconto_effettivo_grande', TRADUZIONI_EDRO),
        'SCONTO EFFETTIVO (sconto_effettivo_grande)');
});

test('maiuscole, minuscole e accenti della traduzione si riportano tali e quali', () => {
    // I20-991: la e accentata di ANZICHe' e' minuscola in coda a sei maiuscole. E' voluta, e
    // nessuno deve normalizzarla per fare ordine.
    const letto = avvio.etichettaSegnalazione('campo_offerta', TRADUZIONI_EDRO);

    assert.ok(letto.startsWith('ANZICH\u00e8'), 'la traduzione va riportata carattere per carattere');
    assert.strictEqual(letto.indexOf('ANZICH\u00c8'), -1, 'la e accentata non va resa maiuscola');
});

test('una label senza traduzione resta quella che e\'', () => {
    // Le agenzie che non dichiarano nulla, e le label che l'agenzia non ha ritenuto oscure,
    // devono continuare a leggersi come prima.
    assert.strictEqual(avvio.etichettaSegnalazione('descrizione', TRADUZIONI_EDRO), 'descrizione');
    assert.strictEqual(avvio.etichettaSegnalazione('descrizione', []), 'descrizione');
    assert.strictEqual(avvio.etichettaSegnalazione('descrizione', null), 'descrizione');
    assert.strictEqual(avvio.etichettaSegnalazione('descrizione', undefined), 'descrizione');
});

test('il confronto sulla label e\' esatto, come quello di InDesign', () => {
    // Le label di InDesign si confrontano lettera per lettera in tutto il resto del plugin:
    // tradurre una label che somiglia a quella dichiarata metterebbe in pagina il nome sbagliato.
    assert.strictEqual(avvio.etichettaSegnalazione('CAMPO_OFFERTA', TRADUZIONI_EDRO), 'CAMPO_OFFERTA');
    assert.strictEqual(avvio.etichettaSegnalazione('campo_offerta_KgL', TRADUZIONI_EDRO), 'campo_offerta_KgL');
});

test('una segnalazione senza label non si inventa una parentesi vuota', () => {
    // Le segnalazioni che parlano del record e non di un campo - "Presente in impaginato ma
    // non nel tracciato" - arrivano con label vuota, e la riga non deve cambiare aspetto.
    assert.strictEqual(avvio.etichettaSegnalazione('', TRADUZIONI_EDRO), '');
    assert.strictEqual(avvio.etichettaSegnalazione(null, TRADUZIONI_EDRO), '');
    assert.strictEqual(avvio.etichettaSegnalazione(undefined, TRADUZIONI_EDRO), '');
});

test('una traduzione dichiarata vuota non nasconde la label', () => {
    // Caso limite del dato d'agenzia: meglio la label che una parentesi con dentro il nulla.
    const traduzioni = [{ label: 'campo_offerta', traduzione: '   ' }, { label: 'altro' }];

    assert.strictEqual(avvio.etichettaSegnalazione('campo_offerta', traduzioni), 'campo_offerta');
    assert.strictEqual(avvio.etichettaSegnalazione('altro', traduzioni), 'altro');
});

/* TASK-17651a1c: box copiati da un documento impaginato sulla lista di un'altra area. */

//La lista SA ha il codice A due volte (idRec 10 e 20); i box copiati da TO hanno gli idRec di TO.
const LISTA_SA = [
    { recordInTracciato: { 'Scatto.CodiceGruppo': 'A', idRec: 10 } },
    { recordInTracciato: { 'Scatto.CodiceGruppo': 'A', idRec: '20' } },
    { recordInTracciato: { 'Scatto.CodiceGruppo': 'B' } }
];
const ID_REC_SA = avvio.idRecDellaLista(LISTA_SA, r => r.recordInTracciato.idRec);

test('gli idRec della lista sono quelli dei suoi record, senza quelli mancanti', () => {
    assert.deepStrictEqual([...ID_REC_SA].sort(), [10, 20]);
    assert.strictEqual(avvio.idRecDellaLista(null, r => r).size, 0);
});

test('un idRec che la lista non ha e\' estraneo, uno che ha o nessun idRec no', () => {
    assert.strictEqual(avvio.idRecEstraneo(1080312, ID_REC_SA), true);
    assert.strictEqual(avvio.idRecEstraneo('1080312', ID_REC_SA), true);
    assert.strictEqual(avvio.idRecEstraneo(10, ID_REC_SA), false);
    assert.strictEqual(avvio.idRecEstraneo('20', ID_REC_SA), false);
    assert.strictEqual(avvio.idRecEstraneo(null, ID_REC_SA), false);
    assert.strictEqual(avvio.idRecEstraneo('', ID_REC_SA), false);
    //Senza l'insieme (la scheda di un derivato) vale la regola di sempre.
    assert.strictEqual(avvio.idRecEstraneo(1080312, null), false);
});

test('il documento confrontato con la sua lista si abbina per codice gruppo e idRec, come prima', () => {
    assert.strictEqual(avvio.boxDellaScheda(10, 10, false, ID_REC_SA), true);
    assert.strictEqual(avvio.boxDellaScheda('20', 20, false, ID_REC_SA), true);
    assert.strictEqual(avvio.boxDellaScheda(10, 20, false, ID_REC_SA), false);
    //Un box senza idRec va con la scheda, come prima.
    assert.strictEqual(avvio.boxDellaScheda(null, 10, false, ID_REC_SA), true);
});

test('il box copiato da un\'altra area va con la scheda per codice gruppo', () => {
    //Prima finiva fra i box da eliminare: nessuna scheda della lista aveva il suo idRec.
    assert.strictEqual(avvio.boxDellaScheda(1080312, 10, true, ID_REC_SA), true);
    assert.strictEqual(avvio.boxDellaScheda(1080312, 10, false, ID_REC_SA), false);
});

test('con box della lista e box copiati sullo stesso codice nessuno si confronta due volte', () => {
    //Il box della lista solo con la scheda del suo idRec, quello copiato solo con quella per codice gruppo.
    assert.strictEqual(avvio.boxDellaScheda(10, 10, true, ID_REC_SA), false);
    assert.strictEqual(avvio.boxDellaScheda(null, 10, true, ID_REC_SA), false);
    assert.strictEqual(avvio.boxDellaScheda(1080312, 20, false, ID_REC_SA), false);
});

test('la scheda di un derivato segue la regola di sempre anche con un idRec estraneo', () => {
    assert.strictEqual(avvio.boxDellaScheda(1080312, 1080312, false, null), true);
    assert.strictEqual(avvio.boxDellaScheda(1080312, 10, false, null), false);
});

/* ---- IST-648: lo stato del report per la domanda prima dell'esportazione verso Correggo ---- */

test('senza report salvato, o con la data illeggibile, il report non risulta fatto', () => {
    for (const createdAt of [null, undefined, '', 'non una data']) {
        assert.deepStrictEqual(avvio.statoReportPrimaDiCorreggo(createdAt, adesso), { fatto: false, data: null, vecchio: false }, String(createdAt));
    }
});

test('un report recente risulta fatto con la sua data, non vecchio', () => {
    const createdAt = new Date(2026, 8, 21, 11, 0, 0).toISOString();
    const stato = avvio.statoReportPrimaDiCorreggo(createdAt, adesso);
    assert.strictEqual(stato.fatto, true);
    assert.strictEqual(stato.vecchio, false);
    assert.strictEqual(stato.data.getTime(), new Date(createdAt).getTime());
});

test('un report di piu\' di due ore risulta fatto ma vecchio, anche oltre le quattro ore', () => {
    //La soglia e' quella della riapertura del report (ORE_REPORT_VECCHIO); oltre le quattro ore la
    //riapertura non chiede piu', ma qui il report c'e' comunque e si dice quando e' stato fatto.
    for (const ore of [2.5, 5, 48]) {
        const createdAt = new Date(adesso.getTime() - ore * 60 * 60 * 1000).toISOString();
        const stato = avvio.statoReportPrimaDiCorreggo(createdAt, adesso);
        assert.strictEqual(stato.fatto, true, String(ore));
        assert.strictEqual(stato.vecchio, true, String(ore));
    }
    const dueOre = new Date(adesso.getTime() - 2 * 60 * 60 * 1000).toISOString();
    assert.strictEqual(avvio.statoReportPrimaDiCorreggo(dueOre, adesso).vecchio, false);
});

/* ---- IST-647: Trova sul box della riga e segnalino della scheda ---- */

test('IST-647: un box con il dna di un\'altra riga si riconosce, quello della riga no', () => {
    const riga = { codiceGruppo: '1078545', idRec: 12, idLavRec: 0 };

    assert.strictEqual(avvio.boxDiUnAltraRiga({ codiceGruppo: '1078545', idRec: '12', idLavRec: 0 }, riga), false);
    //Un altro codice gruppo, un altro idRec, il derivato al posto dell'originale: un'altra riga.
    assert.strictEqual(avvio.boxDiUnAltraRiga({ codiceGruppo: '2000001', idRec: 12, idLavRec: 0 }, riga), true);
    assert.strictEqual(avvio.boxDiUnAltraRiga({ codiceGruppo: '1078545', idRec: 13, idLavRec: 0 }, riga), true);
    assert.strictEqual(avvio.boxDiUnAltraRiga({ codiceGruppo: '1078545', idRec: 12, idLavRec: 5 }, riga), true);
});

test('IST-647: quello che uno dei due non dice non fa scartare il box', () => {
    //Riga senza idRec, box senza codice gruppo, nessun dna: non si sa di chi e', e il box resta.
    assert.strictEqual(avvio.boxDiUnAltraRiga({ codiceGruppo: '1078545', idRec: 12, idLavRec: 0 }, { codiceGruppo: '1078545', idRec: null, idLavRec: 0 }), false);
    assert.strictEqual(avvio.boxDiUnAltraRiga({ codiceGruppo: '', idRec: 12, idLavRec: 0 }, { codiceGruppo: '1078545', idRec: 12, idLavRec: 0 }), false);
    assert.strictEqual(avvio.boxDiUnAltraRiga(null, { codiceGruppo: '1078545' }), false);
});

test('IST-647: il segnalino cambia quando cambiano numero o colore, non alla prima lettura', () => {
    const due = avvio.firmaSegnalino({ testo: '2', colore: '#d7373f', suggerimento: 'a' });
    const dueAltroSuggerimento = avvio.firmaSegnalino({ testo: '2', colore: '#d7373f', suggerimento: 'b' });
    const uno = avvio.firmaSegnalino({ testo: '1', colore: '#d7373f' });
    const nessuno = avvio.firmaSegnalino(null);

    assert.strictEqual(nessuno, '');
    assert.strictEqual(avvio.segnalinoCambiato(undefined, due), false);
    assert.strictEqual(avvio.segnalinoCambiato(due, dueAltroSuggerimento), false);
    assert.strictEqual(avvio.segnalinoCambiato(due, uno), true);
    //Risolta l'ultima, il segnalino sparisce: e' un cambio.
    assert.strictEqual(avvio.segnalinoCambiato(uno, nessuno), true);
});

/* ---- IST-646: quali righe dei Cambiati accettano le azioni della selezione multipla ---- */

test('le versioni precedenti non accettano nessuna azione della selezione', () => {
    const versione = { versionePrecedente: true, preAnalisi: { differenze: [{ label: 'x', difference: 'contenuto' }] } };
    for (const azione of ['fix', 'resolve', 'whitelist']) {
        assert.strictEqual(avvio.azioneMultiplaVale(azione, versione), false, azione);
    }
    assert.strictEqual(avvio.azioneMultiplaVale('resolve', null), false);
});

test('il Fix della selezione vuole almeno una segnalazione di integrita\'', () => {
    const integrita = { preAnalisi: { differenze: [{ label: 'x', difference: 'contenuto' }] } };
    const soloOsservati = { preAnalisi: { differenze: [{ label: 'pagina', origine: 'confronto' }, { label: 'descrizione', origine: 'meta' }] } };
    const misti = { preAnalisi: { differenze: [{ label: 'pagina', origine: 'confronto' }, { label: 'x', difference: 'foto mancante nel box: x' }] } };
    assert.strictEqual(avvio.azioneMultiplaVale('fix', integrita), true);
    assert.strictEqual(avvio.azioneMultiplaVale('fix', misti), true);
    assert.strictEqual(avvio.azioneMultiplaVale('fix', soloOsservati), false);
    assert.strictEqual(avvio.azioneMultiplaVale('fix', {}), false);
});

test('IST-607: il bollino dell\'export Correggo che sborda non chiede il Fix, ne\' da solo ne\' in selezione', () => {
    const soloBollino = { preAnalisi: { differenze: [{ label: 'Bollino Correggo', difference: 'il bollino «H4» esce in parte dal box', origine: 'bollino' }] } };
    const conIntegrita = { preAnalisi: { differenze: [{ label: 'Bollino Correggo', origine: 'bollino' }, { label: 'x', difference: 'contenuto' }] } };
    assert.strictEqual(avvio.azioneMultiplaVale('fix', soloBollino), false);
    assert.strictEqual(avvio.azioneMultiplaVale('fix', conIntegrita), true);
    assert.strictEqual(avvio.azioneMultiplaVale('resolve', soloBollino), true);
});

test('Risolvi e whitelist della selezione valgono per ogni altra riga, le altre azioni per nessuna', () => {
    const soloOsservati = { preAnalisi: { differenze: [{ label: 'pagina', origine: 'confronto' }] } };
    assert.strictEqual(avvio.azioneMultiplaVale('resolve', soloOsservati), true);
    assert.strictEqual(avvio.azioneMultiplaVale('whitelist', soloOsservati), true);
    assert.strictEqual(avvio.azioneMultiplaVale('delete', soloOsservati), false);
    assert.strictEqual(avvio.azioneMultiplaVale('find', soloOsservati), false);
});

/* ---- IST-640: i Risolti e i box rifatti fuori dal report ---- */

test("IST-640: una riga ricontrollata senza piu' niente da dire va fra i Risolti, se aveva qualcosa da dire", () => {
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordCambiati", "recordGiusti"), "recordRisolti");
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordConErrori", "recordGiusti"), "recordRisolti");
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordUsciti", "recordGiusti"), "recordRisolti");
    //Gia' risolta, ci resta.
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordRisolti", "recordGiusti"), "recordRisolti");
    //A posto gia' alla nascita del report: resta fra i Giusti, come una riga fuori dal report.
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordGiusti", "recordGiusti"), "recordGiusti");
    assert.strictEqual(avvio.categoriaDopoRicontrollo(null, "recordGiusti"), "recordGiusti");
    //Con qualcosa da dire la categoria non cambia.
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordRisolti", "recordCambiati"), "recordCambiati");
    assert.strictEqual(avvio.categoriaDopoRicontrollo("recordCambiati", "recordConErrori"), "recordConErrori");
});

test("IST-640: la voce dei Risolti tiene come, quando e le segnalazioni di prima ridotte a nome e testo", () => {
    const voce = avvio.voceRisolta(avvio.COME_RISOLTA.reimpaginaPagina, "2026-12-24T10:00:00.000Z", [
        { label: "foto", difference: "foto extra in piu' nel box originale: Logo_BDP.psd", valori: { box: "a" }, origine: "integrita" },
        null,
        { label: "", difference: "" },
        { difference: "solo testo" }
    ]);
    assert.deepStrictEqual(voce, {
        come: "Reimpagina dalla pagina",
        quando: "2026-12-24T10:00:00.000Z",
        segnalazioni: [
            { label: "foto", difference: "foto extra in piu' nel box originale: Logo_BDP.psd" },
            { label: "", difference: "solo testo" }
        ]
    });
    //Senza come e' la scheda; senza segnalazioni l'elenco e' vuoto.
    assert.deepStrictEqual(avvio.voceRisolta("", null, null), { come: "Scheda", quando: null, segnalazioni: [] });
});

test("IST-640: la riga di un box rifatto si trova dal dna, mai su un clone, e col duplicato vince la pagina del box", () => {
    const riga = (record, codiceGruppo, idRec, pagina, altro = {}) => Object.assign({ record, codiceGruppo, idRec, idLavRec: 0, pagina }, altro);
    const righe = [
        riga("clone", "5612157", 11, "2", { versionePrecedente: true }),
        riga("altroIdRec", "5612157", 99, "2"),
        riga("derivato", "5612157", 11, "2", { idLavRec: 7 }),
        riga("pagina3", "5612157", 11, "3"),
        riga("pagina2", "5612157", 11, "2"),
        riga("altroCodice", "3865507", 11, "2")
    ];
    assert.strictEqual(avvio.rigaDelBoxRifatto(righe, { codiceGruppo: "5612157", idRec: "11", idLavRec: 0, pagina: "2" }), "pagina2");
    assert.strictEqual(avvio.rigaDelBoxRifatto(righe, { codiceGruppo: "5612157", idRec: "11", idLavRec: 0, pagina: "3" }), "pagina3");
    //Su una pagina senza righe del gruppo, la prima che corrisponde.
    assert.strictEqual(avvio.rigaDelBoxRifatto(righe, { codiceGruppo: "5612157", idRec: "11", idLavRec: 0, pagina: "8" }), "pagina3");
    assert.strictEqual(avvio.rigaDelBoxRifatto(righe, { codiceGruppo: "5612157", idRec: "11", idLavRec: 7, pagina: "2" }), "derivato");
    assert.strictEqual(avvio.rigaDelBoxRifatto(righe, { codiceGruppo: "1111111", idRec: "11", pagina: "2" }), null);
    assert.strictEqual(avvio.rigaDelBoxRifatto(righe, { codiceGruppo: " ", idRec: "11" }), null);
    assert.strictEqual(avvio.rigaDelBoxRifatto(righe, null), null);
    assert.strictEqual(avvio.rigaDelBoxRifatto([riga("clone", "5612157", 11, "2", { versionePrecedente: true })], { codiceGruppo: "5612157", idRec: "11", pagina: "2" }), null);
});
