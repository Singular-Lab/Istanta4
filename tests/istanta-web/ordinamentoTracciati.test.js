/*
 * I20-973: ordine con cui compaiono i tracciati di una promo.
 *
 * Il modulo sotto test e' Istanta/wwwroot/js/ordinamentoTracciati.js. Il comportamento che
 * conta e' doppio: i tracciati appena importati devono stare in cima, e quelli arrivati con
 * la stessa importazione devono restare nell'ordine per sigla stabilito prima, altrimenti
 * l'elenco smette di essere leggibile per canale e area.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ordinamentoTracciati = require('../../Istanta/wwwroot/js/ordinamentoTracciati');

const radice = path.join(__dirname, '..', '..');

function sorgente(percorso) {
    return fs.readFileSync(path.join(radice, percorso), 'utf8');
}

const IMPORTAZIONI = [
    { id: 1, dataCaricamento: '2026-09-01T10:00:00' },
    { id: 2, dataCaricamento: '2026-09-15T09:30:00' },
    { id: 3, dataCaricamento: '2026-09-15T18:45:00' }
];

function tracciato(sigla, idImportazione) {
    return { id: sigla + idImportazione, sigla: sigla, idImportazione: idImportazione };
}

function sigle(lista) {
    return lista.map(t => t.sigla + '/' + t.idImportazione);
}

test('i tracciati appena importati stanno in cima', () => {
    const lista = [tracciato('SCTO', 1), tracciato('SCTO', 3), tracciato('SCTO', 2)];

    assert.deepStrictEqual(
        sigle(ordinamentoTracciati.dalPiuRecente(lista, IMPORTAZIONI)),
        ['SCTO/3', 'SCTO/2', 'SCTO/1']);
});

// Un file importato genera piu' tracciati insieme: fra quelli la data non distingue nulla,
// e deve sopravvivere l'ordine per sigla che agenzia.js ha appena stabilito.
test('a parita\' di importazione resta l\'ordine per sigla', () => {
    const lista = [
        tracciato('SCTO', 1), tracciato('SSTO', 1),
        tracciato('SCSP', 2), tracciato('SSSP', 2)
    ];

    assert.deepStrictEqual(
        sigle(ordinamentoTracciati.dalPiuRecente(lista, IMPORTAZIONI)),
        ['SCSP/2', 'SSSP/2', 'SCTO/1', 'SSTO/1']);
});

test('nello stesso giorno conta anche l\'ora', () => {
    const lista = [tracciato('SCTO', 2), tracciato('SCTO', 3)];

    assert.deepStrictEqual(
        sigle(ordinamentoTracciati.dalPiuRecente(lista, IMPORTAZIONI)),
        ['SCTO/3', 'SCTO/2']);
});

// Data ignota vuol dire posto prevedibile in fondo, non un confronto inventato.
test('un tracciato senza importazione conosciuta finisce in fondo', () => {
    const lista = [tracciato('SCTO', 99), tracciato('SCTO', 1), tracciato('SCTO', 3)];

    assert.deepStrictEqual(
        sigle(ordinamentoTracciati.dalPiuRecente(lista, IMPORTAZIONI)),
        ['SCTO/3', 'SCTO/1', 'SCTO/99']);
});

test('una data assente o illeggibile vale come ignota', () => {
    const importazioni = [
        { id: 1, dataCaricamento: '2026-09-01T10:00:00' },
        { id: 2, dataCaricamento: '' },
        { id: 3, dataCaricamento: 'non una data' },
        { id: 4 }
    ];

    assert.strictEqual(ordinamentoTracciati.istanteDiCaricamento(tracciato('SCTO', 2), importazioni), null);
    assert.strictEqual(ordinamentoTracciati.istanteDiCaricamento(tracciato('SCTO', 3), importazioni), null);
    assert.strictEqual(ordinamentoTracciati.istanteDiCaricamento(tracciato('SCTO', 4), importazioni), null);
    assert.ok(ordinamentoTracciati.istanteDiCaricamento(tracciato('SCTO', 1), importazioni) > 0);
});

// Senza importazioni la pagina deve continuare a disegnare l'elenco.
test('senza importazioni l\'elenco resta quello che era', () => {
    const lista = [tracciato('SCTO', 1), tracciato('SSTO', 2)];

    assert.deepStrictEqual(sigle(ordinamentoTracciati.dalPiuRecente(lista, null)), ['SCTO/1', 'SSTO/2']);
    assert.deepStrictEqual(sigle(ordinamentoTracciati.dalPiuRecente(lista, [])), ['SCTO/1', 'SSTO/2']);
    assert.strictEqual(ordinamentoTracciati.dalPiuRecente(null, IMPORTAZIONI), null);
    assert.deepStrictEqual(ordinamentoTracciati.dalPiuRecente([], IMPORTAZIONI), []);
});

test('l\'elenco ricevuto non viene toccato', () => {
    const lista = [tracciato('SCTO', 1), tracciato('SCTO', 3)];
    const copia = lista.slice();

    ordinamentoTracciati.dalPiuRecente(lista, IMPORTAZIONI);

    assert.deepStrictEqual(lista, copia);
});

test('il server puo\' scrivere i nomi con l\'iniziale maiuscola', () => {
    const lista = [{ sigla: 'SCTO', IdImportazione: 1 }, { sigla: 'SCTO', IdImportazione: 3 }];
    const importazioni = [
        { Id: 1, DataCaricamento: '2026-09-01T10:00:00' },
        { Id: 3, DataCaricamento: '2026-09-15T18:45:00' }
    ];

    const ordinati = ordinamentoTracciati.dalPiuRecente(lista, importazioni);

    assert.deepStrictEqual(ordinati.map(t => t.IdImportazione), [3, 1]);
});

/* ---- l'elenco delle promo ---- */

// Una promo porta la sua data di registrazione, mentre un tracciato prende quella
// dell'importazione: sono due elenchi e due date diverse.
test('le promo registrate per ultime stanno in cima', () => {
    const promo = [
        { id: 1, nomePromo: 'vecchia', dataRegistrazione: '2026-08-01T10:00:00' },
        { id: 2, nomePromo: 'nuova', dataRegistrazione: '2026-09-18T10:00:00' },
        { id: 3, nomePromo: 'mezzana', dataRegistrazione: '2026-09-01T10:00:00' }
    ];

    assert.deepStrictEqual(
        ordinamentoTracciati.promoDallaPiuRecente(promo).map(p => p.nomePromo),
        ['nuova', 'mezzana', 'vecchia']);
});

test('una promo senza data di registrazione finisce in fondo', () => {
    const promo = [
        { id: 1, nomePromo: 'senza data' },
        { id: 2, nomePromo: 'con data', dataRegistrazione: '2026-09-18T10:00:00' }
    ];

    assert.deepStrictEqual(
        ordinamentoTracciati.promoDallaPiuRecente(promo).map(p => p.nomePromo),
        ['con data', 'senza data']);
});

test('l\'elenco delle promo ricevuto non viene toccato', () => {
    const promo = [
        { id: 1, dataRegistrazione: '2026-08-01T10:00:00' },
        { id: 2, dataRegistrazione: '2026-09-18T10:00:00' }
    ];
    const copia = promo.slice();

    ordinamentoTracciati.promoDallaPiuRecente(promo);

    assert.deepStrictEqual(promo, copia);
});

test('senza elenco delle promo non si rompe nulla', () => {
    assert.strictEqual(ordinamentoTracciati.promoDallaPiuRecente(null), null);
    assert.deepStrictEqual(ordinamentoTracciati.promoDallaPiuRecente([]), []);
    assert.deepStrictEqual(
        ordinamentoTracciati.promoDallaPiuRecente([{ id: 1, DataRegistrazione: '2026-09-18T10:00:00' }]).map(p => p.id),
        [1]);
});

/* ---- come la pagina usa il modulo ---- */

// La pagina scorre lista_promo_scaricate per indice quando cerca le importazioni in attesa:
// l'elenco memorizzato e quello disegnato devono essere lo stesso, nello stesso ordine.
test('la pagina ordina le promo prima di disegnarle e di memorizzarle', () => {
    const promo = sorgente('Istanta/wwwroot/js/promo.js');

    const ordina = promo.indexOf('ordinamentoTracciati.promoDallaPiuRecente(result)');
    const memorizza = promo.indexOf('me.lista_promo_scaricate = result;');
    const disegna = promo.indexOf('for (let i = 0; i < result.length; i++)');

    assert.ok(ordina > 0, 'le promo devono essere ordinate');
    assert.ok(ordina < memorizza, 'si memorizza l\'elenco gia\' ordinato');
    assert.ok(memorizza < disegna, 'e si disegna quello stesso elenco');
});


// L'ordine per data si vede solo se arriva dopo quello per sigla: invertendo i due passaggi
// la sigla tornerebbe a comandare e la modifica sarebbe invisibile.
test('la pagina ordina per data dopo aver ordinato per sigla', () => {
    const promo = sorgente('Istanta/wwwroot/js/promo.js');

    const perSigla = promo.indexOf('applicaSchemaDiOrdinamentoTracciati(item.promoTracciatis, "sigla")');
    const perData = promo.indexOf('ordinamentoTracciati.dalPiuRecente(item.promoTracciatis, item.promoImportazionis)');

    assert.ok(perSigla > 0, 'l\'ordinamento per sigla deve restare');
    assert.ok(perData > 0, 'la pagina deve ordinare i tracciati per data');
    assert.ok(perData > perSigla, 'la data deve essere applicata dopo la sigla');
});

// Il modulo arriva da uno script a parte, caricato dal layout, che e' una view compilata
// nell'assembly: pubblicando i soli file statici si ottiene un promo.js nuovo con un layout
// vecchio, e senza guardia la pagina perdeva l'intero elenco invece di una riga d'ordine.
test('senza il modulo gli elenchi si disegnano comunque', () => {
    const promo = sorgente('Istanta/wwwroot/js/promo.js');
    const guardia = 'typeof ordinamentoTracciati !== "undefined"';

    const usi = [...promo.matchAll(/ordinamentoTracciati\.\w+\(/g)].map(trovato => trovato.index);

    //I20-1119: il terzo uso e' il contesto del tracciato, sotto la stessa protezione.
    assert.strictEqual(usi.length, 3, 'tre usi del modulo: le promo, i tracciati e il loro contesto');

    for (const uso of usi) {
        const protezione = promo.lastIndexOf(guardia, uso);
        assert.ok(protezione > 0, 'ogni uso del modulo deve essere protetto');
        assert.ok(uso - protezione < 200, 'la chiamata deve stare dentro la protezione che la precede');
    }
});

test('il layout carica il modulo prima di promo.js', () => {
    const layout = sorgente('Istanta/Views/Shared/_Layout.cshtml');

    const modulo = layout.indexOf('js/ordinamentoTracciati.js');
    const pagina = layout.indexOf('js/promo.js');

    assert.ok(modulo > 0, 'senza il tag lo script non esiste nella pagina');
    assert.ok(modulo < pagina, 'promo.js lo usa mentre disegna, deve essere gia\' caricato');
});

/* ---- I20-1119: tracciati con la stessa sigla, distinti dal contesto ---- */

const CONTESTO_MC = JSON.stringify([{ nome_field: 'tema', user_value: 'MC' }]);

test('la voce di un tracciato porta la sigla e il suo contesto', () => {
    assert.strictEqual(ordinamentoTracciati.etichetta({ sigla: 'SCTO', context: CONTESTO_MC }), 'SCTO · tema: MC');
    assert.strictEqual(ordinamentoTracciati.etichetta({
        sigla: 'SCTO',
        context: JSON.stringify([{ nome_field: 'materiale', user_value: 'BB' }, { nome_field: 'tema', user_value: 'RIC' }])
    }), 'SCTO · materiale: BB, tema: RIC');
});

test('due tracciati SC/TO con tema diverso hanno voci diverse', () => {
    const mc = ordinamentoTracciati.etichetta({ sigla: 'SCTO', context: CONTESTO_MC });
    const ric = ordinamentoTracciati.etichetta({ sigla: 'SCTO', context: JSON.stringify([{ nome_field: 'tema', user_value: 'RIC' }]) });
    assert.notStrictEqual(mc, ric);
});

test('senza contesto, o con un contesto che non si legge, resta la sola sigla', () => {
    assert.strictEqual(ordinamentoTracciati.etichetta({ sigla: 'SCSA', context: null }), 'SCSA');
    assert.strictEqual(ordinamentoTracciati.etichetta({ sigla: 'SCSA', context: '' }), 'SCSA');
    assert.strictEqual(ordinamentoTracciati.etichetta({ sigla: 'SCSA', context: '[]' }), 'SCSA');
    assert.strictEqual(ordinamentoTracciati.etichetta({ sigla: 'SCSA', context: '{rotto' }), 'SCSA');
    //I valori vuoti non si mostrano.
    assert.strictEqual(ordinamentoTracciati.etichetta({ sigla: 'SCSA', context: JSON.stringify([{ nome_field: 'tema', user_value: ' ' }]) }), 'SCSA');
    assert.deepStrictEqual(ordinamentoTracciati.campiDelContesto(undefined), []);
});

test('il revisore scrive le voci con il contesto e ordina per sigla prima di crearle', () => {
    const revisore = sorgente('Istanta/wwwroot/js/revisore.js').replace(/\r/g, '');
    const compila = revisore.substring(revisore.indexOf('    compilaTracciati() {'), revisore.indexOf('    socketOnMessage(message) {'));
    assert.strictEqual((compila.match(/\.text\(Revisore\.etichettaTracciato\(item\)\);/g) || []).length, 2);
    assert.doesNotMatch(compila, /\.text\(item\.sigla\)/);
    const ordina = compila.indexOf('ME.listTracciati = sender.agenzia.applicaSchemaDiOrdinamentoTracciati(ME.listTracciati, "sigla");');
    assert.ok(ordina > 0 && ordina < compila.indexOf('Revisore.etichettaTracciato(item)'));
    //Il vecchio riordino per testo delle voci non c'e' piu': con il contesto nel testo non riconoscerebbe la sigla.
    assert.doesNotMatch(compila, /applicaSchemaDiOrdinamentoTracciati\(_list, ""\)/);
    assert.match(revisore, /static etichettaTracciato\(tracciato\) \{[\s\S]*?ordinamentoTracciati\.etichetta\(tracciato\)/);
});

test('la pagina Tracciati mostra il contesto del tracciato, non solo quello della promo', () => {
    const promo = sorgente('Istanta/wwwroot/js/promo.js').replace(/\r/g, '');
    assert.match(promo, /ordinamentoTracciati\.campiDelContesto\(trItem\.context\)/);
});

/* ---- I20-1302: il filtro combinazioni della pagina Confronti ---- */

test('nel filtro dei Confronti la combinazione con tema e quella senza si distinguono', () => {
    //La pagina passa a etichetta il titolo "Canale_Area" e il contesto che Istanta manda con la voce.
    assert.strictEqual(ordinamentoTracciati.etichetta({ sigla: 'CN_SA', context: CONTESTO_MC }), 'CN_SA · tema: MC');
    assert.strictEqual(ordinamentoTracciati.etichetta({ sigla: 'CN_SA', context: '' }), 'CN_SA');
});

test('i Confronti scrivono le voci del filtro con il contesto, come testo', () => {
    const confronti = sorgente('Istanta/wwwroot/js/confronti.js').replace(/\r/g, '');
    assert.match(confronti, /ordinamentoTracciati\.etichetta\(\{ sigla: comb\.titolo, context: comb\.contesto \}\)/);
    assert.strictEqual((confronti.match(/\$\("<option><\/option>"\)\.val\(comb\.id\)\.text\(etichettaCombinazione\(comb\)\)/g) || []).length, 2);
    //Le voci non si incollano piu' come HTML: il contesto puo' contenere qualunque carattere.
    assert.doesNotMatch(confronti, /"<option value='" \+ comb\.id/);

    const layout = sorgente('Istanta/Views/Shared/_Layout.cshtml');
    assert.ok(layout.indexOf('js/ordinamentoTracciati.js') < layout.indexOf('js/confronti.js'), 'confronti.js lo usa: deve essere caricato prima');
});
