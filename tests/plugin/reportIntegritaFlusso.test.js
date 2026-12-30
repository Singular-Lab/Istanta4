/*
 * I20-981 (Lotto 1): la forma del flusso del Report Integrita'.
 *
 * indexNew.js, confronti.js, events.js e utility.js fanno require('indesign') e sotto Node
 * non si caricano: quello che si puo' verificare qui e' che le scelte di struttura restino in
 * piedi. Sono le stesse che facevano fallire il report quando la lista andava scaricata, o che
 * gli facevano scandire il documento intero una volta per box.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');

const fs = require('node:fs');
const path = require('node:path');

const cartellaPlugin = path.join(__dirname, '..', '..', 'plugin');

//I20-1015: la parte foto della scheda e le operazioni foto sono uscite in reperimentoFoto/. Per
//questi controlli la scheda e' schedaRef.js piu' schedaFoto.js (a runtime un oggetto solo), e
//indexNew.js e utility.js si leggono insieme a quello che hanno dato a reperimentoFoto.js.
const INSIEME_A = {
    "schedaRef.js": ["reperimentoFoto/schedaFoto.js"],
    "indexNew.js": ["reperimentoFoto/reperimentoFoto.js"],
    //I20-1012: e utility.js anche con i quattro oggetti che ne sono usciti.
    "utility.js": ["reperimentoFoto/reperimentoFoto.js", "reperimentoFoto/fotoPlacer.js",
        "modali/modali.js", "modali/eliminazione.js", "tooltip/tooltip.js", "menu.js", "testoTag.js"]
};
function sorgente(nome) {
    return [nome, ...(INSIEME_A[nome] || [])]
        .map(n => fs.readFileSync(path.join(cartellaPlugin, n), 'utf8')).join('\n');
}

//Il sorgente senza commenti: i nomi citati in un commento non sono codice.
function senzaCommenti(testo) {
    return testo
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const indexNew = sorgente('indexNew.js');
//I20-1014: il report sta in reportIntegrita/, diviso fra il flusso e i pannelli. A runtime sono
//un oggetto solo, e per questi controlli sono un testo solo. Le funzioni del report che stavano
//in indexNew.js ora sono membri di quell'oggetto.
const FILE_DEL_REPORT = ['reportIntegrita/reportIntegrita.js', 'reportIntegrita/pannelli.js'];
const confronti = FILE_DEL_REPORT.map(sorgente).join('\n');
const events = sorgente('events.js');
const utility = sorgente('utility.js');
const indexHtml = sorgente('index.html');

//La scheda si carica sotto Node: le sue regole si provano chiamandole, non leggendole.
const schedaRef = require('../../plugin/schedaRef.js');

//Il corpo di una funzione di primo livello di indexNew.js, isolato contando le graffe.
function corpoFunzione(testo, intestazione) {
    const inizio = testo.indexOf(intestazione);
    assert.notStrictEqual(inizio, -1, `${intestazione} non trovata: il test va aggiornato`);

    //Le graffe dentro le tonde non contano: un parametro con valore predefinito {}
    //chiuderebbe il conteggio prima ancora di entrare nel corpo.
    let tonde = 0;
    let livello = 0;
    let aperta = false;

    for (let i = inizio; i < testo.length; i++) {
        const c = testo[i];

        if (c === '(') { tonde++; continue; }
        if (c === ')') { tonde--; continue; }
        if (tonde > 0) { continue; }

        if (c === '{') { livello++; aperta = true; }
        else if (c === '}') { livello--; }

        if (aperta && livello === 0) {
            return testo.substring(inizio, i + 1);
        }
    }

    assert.fail(`corpo di ${intestazione} non delimitato`);
}

const avvio = corpoFunzione(confronti, 'async avviaReportIntegrita(');
const applicaConfronto = corpoFunzione(confronti, 'async applicaConfronto(');
const preAnalisiBoxMappato = corpoFunzione(confronti, 'async preAnalisiBoxMappato(');
const boxDellElementoMappa = corpoFunzione(confronti, '    boxDellElementoMappa(');

test('la lista e la mappatura sono attese, non piu\' sondate a cicli', () => {
    //Il difetto: il report partiva dentro la callback del download e la mappatura veniva
    //raccolta con due cicli di attesa identici da sessanta secondi.
    assert.match(avvio, /await Promise\.all\(\[attesaMappa, attesaLista\]\)/);
    assert.match(avvio, /scaricaContenutoKitAsync\(/);

    assert.doesNotMatch(avvio, /while \(mappa == null/);
    assert.doesNotMatch(avvio, /counter--/);

    //Il download attende davvero: la Promise si risolve in onload e fallisce su onerror.
    const wrapper = corpoFunzione(indexNew, 'function scaricaContenutoKitAsync(');
    assert.match(wrapper, /resolve\(objResult\)/);
    assert.match(wrapper, /reject\(/);
    assert.match(indexNew, /function scaricaContenutoKit\(idKit, noCacheValue = null, callback = null, skipMostraTracciato = false, onErrore = null\)/);
});

test('il rifacimento del tracciato non gira piu\' in mezzo al report', () => {
    //leggiContenutoKit rifa' il tracciato, e con lui la riga del bottone appena premuto:
    //stava nello stesso try della callback e un suo errore impediva l'avvio del report.
    const scarica = corpoFunzione(indexNew, 'function scaricaContenutoKit(');
    const posLeggi = scarica.indexOf('leggiContenutoKit(idKit, skipMostraTracciato)');
    const posCallback = scarica.indexOf('callback(objResult)');

    assert.ok(posLeggi > 0 && posCallback > 0);
    assert.ok(posLeggi < posCallback, 'la lettura precede la callback');
    assert.match(scarica, /catch \(exUi\)/, 'la lettura ha il suo catch e non travolge la callback');

    //E nel flusso del report il tracciato si rinfresca alla fine, solo se la lista e' cambiata.
    assert.match(avvio, /if \(listaScaricata\) \{[\s\S]*?await mostraTracciato\(\)/);
});

test('ogni passo del report ha un esito dichiarato', () => {
    ['IDX-84', 'IDX-85', 'IDX-86', 'IDX-166'].forEach(codice => {
        assert.ok(avvio.includes(codice), `manca il codice ${codice} nel flusso del report`);
    });

    //Qualunque cosa accada, loading e busy non restano accesi per sbaglio.
    assert.match(avvio, /finally \{[\s\S]*hideLoading\(\)/);
    //I20-1121: il report affiancato non tiene il busy (reportIntegritaColonna.test.js).
    assert.match(avvio, /if \(!ReportIntegrita\.reportIntegritaAperto\(\) \|\| ReportIntegrita\.reportAffiancato\(\)\) \{[\s\S]*?setBusy\(false\)/);
});

test('il fix senza report non e\' piu\' offerto', () => {
    assert.ok(indexNew.includes('{ value: "report_confronto", label: "Report integrità" }'));
    assert.ok(!indexNew.includes('label: "Fix integrità"'), 'il picker offre ancora il fix senza report');

    //Con lui sono spariti i due rami che il report non usava: i bollini in pagina e il
    //recupero delle schede dal server.
    //I20-1014: applicaConfronto e' un membro del report, non piu' una funzione di indexNew.
    //I20-1056, lotto 5: con la lettura dei bollini dell'avvio, per i numeri accanto ai record.
    //I20-1124: con la mappa delle versioni precedenti, a parte.
    assert.match(confronti, /async applicaConfronto\(mappa, letteSegnalazioni = null, versioniPrecedenti = null, derivatiRimossi = null\) \{/);
    assert.doesNotMatch(indexNew, /function applicaConfronto\(/);
    assert.doesNotMatch(applicaConfronto, /getSchedeRefsMassivo/);
    assert.doesNotMatch(applicaConfronto, /addBollinoCustom/);
    assert.doesNotMatch(applicaConfronto, /richiediDiScaricareFramework/);
});

test('la preanalisi usa il box che la mappa ha gia\' in mano', () => {
    //Prima passava da impaginazioneSingoloIndd: per ogni box, tutte le pagine del documento
    //materializzate, una page.select() e una scansione di allPageItems.
    //IST-607: con la memoria dei bollini letti nel giro del report, una volta per pagina.
    assert.match(applicaConfronto, /await ReportIntegrita\.preAnalisiBoxMappato\(schedaRef\.records, elMappa, null, bolliniPerPagina\)/);
    assert.doesNotMatch(applicaConfronto, /impaginazioneSingoloIndd/);

    assert.match(preAnalisiBoxMappato, /confrontoBoxCompiledFieldPreAnalisi/);
    assert.doesNotMatch(preAnalisiBoxMappato, /page\.select\(\)/);

    //Il riferimento della mappa viene prima delle ricerche, che restano come ripiego.
    const posRef = boxDellElementoMappa.indexOf('elementoMappa.ref.isValid');
    const posRicerca = boxDellElementoMappa.indexOf('_findBoxInExpectedPage');
    const posDocumento = boxDellElementoMappa.indexOf('_findBoxInDocument');
    const posCodiceGruppo = boxDellElementoMappa.indexOf('_findBoxByCodiceGruppoInPage');

    assert.ok(posRef > 0 && posRicerca > posRef, 'la mappa deve venire prima della ricerca');
    assert.ok(posDocumento > posRicerca, 'prima la pagina attesa, poi tutto il documento');
    assert.ok(posCodiceGruppo > posDocumento, 'per codice gruppo si cerca solo alla fine');
});

test('impaginazioneSingoloIndd impagina e non fa altro', () => {
    assert.match(indexNew, /async function impaginazioneSingoloIndd\(records, pagina, cercaInPaginaPerConfronto, mappaPagina, massiveOperation = false, bounds = null, richiederRicollegamento = false, apriSegnalazioni = true\) \{/);

    //I parametri morti non devono tornare da nessuna parte: chi li passasse per posizione
    //finirebbe per impaginare con i bounds sbagliati.
    ['indexNew.js', 'confronti.js', ...FILE_DEL_REPORT, 'schedaRef.js', 'griglia.js', 'filtri.js'].forEach(nome => {
        const codice = senzaCommenti(sorgente(nome));
        assert.ok(!codice.includes('getPreAnalisi'), `getPreAnalisi e\' ricomparso in ${nome}`);
        assert.ok(!codice.includes('elementoMappaTarget'), `elementoMappaTarget e\' ricomparso in ${nome}`);
    });

    //I dati del primario si leggono in un posto solo.
    assert.match(indexNew, /var datiPrimario = datiPrimarioPerConfronto\(records\)/);
    assert.match(preAnalisiBoxMappato, /datiPrimarioPerConfronto\(records\)/);
});

test('il report si chiude quando cambia il documento, senza chiedere', () => {
    //Il controllo deve stare prima del cancello isBusy: il report tiene isBusy per se', e
    //oltre quel return il ciclo non si accorgeva piu' di nulla.
    const posControllo = events.indexOf('await me.controllaChiusuraReportIntegrita()');
    const posBusy = events.indexOf('if (me.isBusy){');

    assert.ok(posControllo > 0, 'manca il controllo di chiusura nel ciclo degli eventi');
    assert.ok(posControllo < posBusy, 'il controllo deve precedere il cancello isBusy');

    //I20-1014: events guarda a intervalli, il report decide. La regola e' la stessa di prima.
    const controllo = corpoFunzione(events, 'async controllaChiusuraReportIntegrita()');
    assert.match(controllo, /ReportIntegrita\.chiudiSeNonValePiu\(documentoAttuale\)/);
    const decisione = corpoFunzione(confronti, 'chiudiSeNonValePiu(documentoAttuale) {');
    assert.match(decisione, /reportIntegritaAvvio\.deveChiudereReport/);
    assert.match(decisione, /this\.chiudiReportIntegrita\(/);
    assert.doesNotMatch(decisione, /Modali\.confirm/);
    //Non deve chiedere conferma: la domanda resta sulla chiusura fatta a mano.
    assert.doesNotMatch(controllo, /Modali\.confirm/);

    //Chi chiude, chiude passando da un punto solo, cosi' busy e stato restano coerenti.
    const chiusura = corpoFunzione(confronti, 'chiudiReportIntegrita(motivo = null) {');
    assert.match(chiusura, /_reportIntegritaAperto = false/);
    assert.match(chiusura, /setBusy\(false\)/);
    assert.match(chiusura, /Modali\.chiudiModal\(\)/);

    assert.match(indexHtml, /ReportIntegrita\.chiudiReportIntegrita\(\)/);
    assert.match(confronti, /this\._documentoDelReport = typeof indesignEvents/);
});

test('l\'hash di una foto si ricalcola solo se la foto e\' cambiata', () => {
    //I20-1070: il calcolo con la cache sta in hashDelFile, che getLinkHash chiama sul file del link.
    const getLinkHash = corpoFunzione(utility, 'async getLinkHash(rectangle) {');
    const hashDelFile = corpoFunzione(utility, 'async hashDelFile(filePath) {');
    assert.match(getLinkHash, /result\.hash = await ReperimentoFoto\.hashDelFile\(filePath\);/);

    const posCache = hashDelFile.indexOf('cacheHashFoto.ottieni(chiaveCache)');
    const posLettura = hashDelFile.indexOf('fileEntry.read(');
    const posMemorizza = hashDelFile.indexOf('cacheHashFoto.memorizza(');

    assert.ok(posCache > 0, 'hashDelFile non consulta la cache');
    assert.ok(posCache < posLettura, 'il file si legge solo se la cache non risponde');
    assert.ok(posMemorizza > posLettura);

    //La chiave porta dentro l'impronta del file: percorso e metadati.
    assert.match(hashDelFile, /cacheHashFoto\.chiave\(filePath, await fileEntry\.getMetadata\(\)\)/);
    //Lo stato del link non si mette in cache: si rilegge sempre.
    assert.match(getLinkHash, /if \(link\.status\.toString\(\) == "LINK_OUT_OF_DATE"\)/);
});

/* I20-981 (Lotto 2): il csv nasce col report, va dove dice l'operatore e non si rompe. */

test('il csv si scrive quando nasce un report, non quando se ne riapre uno', () => {
    //Unico punto di creazione: applicaConfronto, subito dopo l'apertura del report.
    assert.match(applicaConfronto, /await ReportIntegrita\.scaricaReportConfrontoCsv\(reportObj, \{ automatico: true \}\)/);

    //La riapertura e il rinfresco dell'interfaccia non devono produrre altri file.
    const riapertura = avvio.substring(avvio.indexOf('azioneReport === "open"'), avvio.indexOf('//2.'));
    assert.doesNotMatch(riapertura, /scaricaReportConfrontoCsv/);

    //Nell'apertura del report il csv compare solo come gesto dell'operatore (il pulsante in
    //testata), mai come scrittura automatica.
    const compila = corpoFunzione(confronti, 'compilaReportConfronto(report, options = {}) {');
    assert.doesNotMatch(compila, /^\s*await this\.scaricaReportConfrontoCsv/m);
    assert.match(compila, /onclick = async \(\) => await this\.scaricaReportConfrontoCsv/);
});

test('il csv si scrive in byte utf8', () => {
    //Scritto come stringa da fs, il file usciva con le accentate rotte.
    const scrittura = corpoFunzione(confronti, 'async _scriviTestoUtf8(cartella, nomeFile, testo) {');

    assert.match(scrittura, /createFile\(nomeFile, \{ overwrite: true \}\)/);
    //I byte li calcoliamo noi: scritta come stringa, l'accentata dipendeva da chi la leggeva.
    assert.match(scrittura, /reportConfrontoCsv\.bytesUtf8\(testo\)/);
    assert.match(scrittura, /format: require\("uxp"\)\.storage\.formats\.binary/);

    const scarica = corpoFunzione(confronti, 'async scaricaReportConfrontoCsv(report, opzioni = {}) {');
    assert.match(scarica, /_scriviTestoUtf8/);
    assert.doesNotMatch(scarica, /fs\.writeFileSync/);
});

test('la cartella dei csv si cambia dalla schermata del report', () => {
    const scelta = corpoFunzione(confronti, 'async scegliCartellaCsvReport() {');

    assert.match(scelta, /fs2\.getFolder\(\)/);
    //Il csv di questo confronto viene riscritto nella nuova cartella e tolto dalla vecchia.
    assert.match(scelta, /scaricaReportConfrontoCsv\(report, \{ automatico: true \}\)/);
    assert.match(scelta, /this\._eliminaFile\(precedente\)/);

    //Il suggerimento del pulsantino dice dove stanno andando i csv, e il testo del pulsante
    //non cambia: cambiarlo spostava la testata a ogni scelta.
    const titolo = corpoFunzione(confronti, '_aggiornaTitoloCartellaCsv() {');
    assert.match(titolo, /Tooltip\.impostaTooltip\(bottone, "Scegli cartella\. Attualmente impostata: "/);
    assert.doesNotMatch(titolo, /textContent/);

    //La memoria dura quanto il codice del plugin: e' un campo del modulo, non un file.
    assert.match(confronti, /_cartellaCsvSessione: null/);
});

test('il csv e l\'interfaccia usano la stessa descrizione composta', () => {
    const descrizione = corpoFunzione(confronti, '_getDescrizioneNuovo(item) {');
    assert.match(descrizione, /reportConfrontoCsv\.descrizioneComposta\(item\)/);

    //Le regole del csv stanno nel modulo, non piu' sparse in confronti.js.
    const build = corpoFunzione(confronti, '_buildReportConfrontoCsv(report) {');
    assert.match(build, /reportConfrontoCsv\.componiCsv\(voci\)/);
    assert.match(build, /reportConfrontoCsv\.datiRecordPerCsv\(raw\)/);
});

test('i title del plugin si vedono, tutti', () => {
    //In UXP l'attributo title non mostra nulla: il riquadro lo disegna il plugin, e lo fa per
    //qualunque elemento con un title, anche per quelli creati dopo l'avvio.
    const utility = sorgente('utility.js');
    const abilita = corpoFunzione(utility, 'abilitaTooltipGlobali() {');

    //Il gestore ascolta sia il nostro attributo sia i title rimasti in giro.
    assert.match(abilita, /\$\(document\)\.on\("mouseenter", "\[" \+ this\.ATTRIBUTO_TOOLTIP \+ "\], \[title\]"/);
    assert.match(abilita, /\$\(document\)\.on\("mouseleave", "\[" \+ this\.ATTRIBUTO_TOOLTIP \+ "\], \[title\]"/);
    assert.match(abilita, /me\._testoDelTooltip\(this\)/);

    //Acceso una volta sola, all'avvio del plugin.
    assert.match(indexNew, /Tooltip\.abilitaTooltipGlobali\(\);/);
    assert.match(abilita, /if \(this\._tooltipGlobaliAttivi\)/);

    //Il riquadro usa la classe gia' prevista in index.html.
    const crea = corpoFunzione(utility, '_creaRiquadroTooltip() {');
    assert.match(crea, /className = "jq-tooltip"/);
    assert.match(indexHtml, /\.jq-tooltip \{/);

    //Il vecchio title viene portato via al primo passaggio del mouse, cosi' InDesign non
    //mostra il suo suggerimento sopra al nostro.
    const testo = corpoFunzione(utility, '_testoDelTooltip(elemento) {');
    assert.match(testo, /getAttribute\("title"\)/);
    assert.match(testo, /this\.impostaTooltip\(elemento, titolo\)/);

    //Un suggerimento si da' scrivendo l'attributo: la proprieta' .title in UXP non lo crea,
    //ed e' per questo che i pulsanti del report erano muti.
    const imposta = corpoFunzione(utility, 'impostaTooltip(elemento, testo) {');
    assert.match(imposta, /setAttribute\(this\.ATTRIBUTO_TOOLTIP, pulito\)/);
    assert.match(imposta, /removeAttribute\("title"\)/);

    //E in confronti.js non deve restare nessun .title =, altrimenti il prossimo pulsante
    //aggiunto nasce muto senza che nessuno se ne accorga.
    assert.doesNotMatch(senzaCommenti(confronti), /\.title\s*=/);
});

test('il riquadro si misura sul pannello del plugin, non sulla finestra', () => {
    //I20-981: window.innerWidth in UXP non e' il pannello, e su quelle misure il riquadro
    //usciva dai bordi e il testo lungo non andava a capo dove doveva.
    const utility = sorgente('utility.js');
    const dimensioni = corpoFunzione(utility, '_dimensioniPannello() {');

    const posWrapper = dimensioni.indexOf('getElementById("wrapper")');
    const posWindow = dimensioni.indexOf('window.innerWidth');

    assert.ok(posWrapper > 0, 'il pannello non si misura piu\' da #wrapper');
    assert.ok(posWindow > posWrapper, 'window resta l\'ultimo ripiego, non il primo');

    //I limiti del riquadro vengono dall'ancoraggio e finiscono in stile: sono loro a rendere
    //vera la premessa del calcolo, cioe' che il riquadro non sia mai piu' grande del previsto.
    const mostra = corpoFunzione(utility, '_mostraTooltip(elemento, testo) {');
    assert.match(mostra, /tooltipPosizione\.ancoraggioTooltip\(/);
    assert.match(mostra, /maxWidth = ancoraggio\.maxWidth/);
    assert.match(mostra, /maxHeight = ancoraggio\.maxHeight/);
});

test('il riquadro non viene mai misurato', () => {
    //E' il difetto che si e' ripresentato tre volte: in UXP la misura del riquadro, appena
    //gli si cambia il testo, restituisce le dimensioni del testo precedente, e passando da un
    //elemento all'altro il riquadro usciva spostato di quella differenza. Ora nessuno lo
    //misura: si guardano il rettangolo dell'elemento e i limiti che imponiamo noi.
    const utility = sorgente('utility.js');
    const mostra = corpoFunzione(utility, '_mostraTooltip(elemento, testo) {');

    assert.match(mostra, /elemento\.getBoundingClientRect\(\)/);
    assert.doesNotMatch(mostra, /riquadro\.getBoundingClientRect/);
    assert.doesNotMatch(mostra, /riquadro\.offsetWidth/);
    assert.doesNotMatch(mostra, /riquadro\.offsetHeight/);

    //Uno solo dei due ancoraggi verticali, e l'altro rimesso ad auto: se restasse quello di
    //prima il riquadro si stirerebbe fra i due bordi.
    assert.match(mostra, /riquadro\.style\.bottom = "auto"/);
    assert.match(mostra, /riquadro\.style\.top = "auto"/);

    //Chi nasconde il riquadro dimentica anche l'elemento.
    const nascondi = corpoFunzione(utility, 'nascondiTooltip() {');
    assert.match(nascondi, /this\._ancoraTooltip = null/);
    assert.match(nascondi, /visibility = "hidden"/);
});

/* I20-981 (Lotto 3): l'interfaccia del report. */

test('i pulsanti che non facevano nulla non ci sono piu\'', () => {
    //"Fix all" e "Fix massivo" aprivano una conferma e dietro avevano un TODO: un pulsante
    //che promette un'azione inesistente e' peggio di un pulsante che manca.
    const codice = senzaCommenti(confronti);

    assert.ok(!codice.includes('"Fix all"'), 'Fix all e\' tornato');
    assert.ok(!codice.includes('"Fix massivo"'), 'Fix massivo e\' tornato');
    assert.ok(!codice.includes('btnFixAll'));
    assert.ok(!codice.includes('btnFixMassivo'));

    //Il piede resta vuoto e nascosto: lo spazio va all'elenco.
    assert.match(confronti, /footer\.style\.display = "none"/);

    //Il fix della singola segnalazione invece resta. I20-1124: e' un Reimpagina, con la sua icona.
    assert.match(confronti, /_crIconButton\("Reimpagina box", "images\/reimpaginaFix\.png"\)/);
});

test('le linguette contano quello che i pannelli mostrano', () => {
    const compila = corpoFunzione(confronti, 'compilaReportConfronto(report, options = {}) {');

    //I pannelli si costruiscono prima, perche' il conteggio dei nuovi viene dal loro stato.
    const posPannelli = compila.indexOf('this._buildPanelCambiati(recordsCambiati)');
    const posConteggi = compila.indexOf('reportConteggi.conteggiVisibili');
    const posLinguette = compila.indexOf('reportConteggi.etichettaLinguetta("Cambiati"');

    assert.ok(posPannelli > 0 && posConteggi > posPannelli, 'i conteggi vengono dopo i pannelli');
    assert.ok(posLinguette > posConteggi);

    //Si contano le liste mostrate, non il report intero: in vista whitelist sono diverse.
    //IST-640: anche i Risolti, che sono quelli del report in ogni vista.
    assert.match(compila, /conteggiVisibili\(\s*recordsCambiati,\s*recordsUsciti,\s*this\._confrontoNuoviState\?\.rowsOriginal,\s*recordsRisolti\)/);
    assert.match(compila, /const recordsCambiati = this\._getCurrentReportRecords\("recordCambiati"\)/);
});

test('il codice del gruppo si copia con un clic', () => {
    const crea = corpoFunzione(confronti, '_crCodiceGruppo(codiceGruppo) {');
    assert.match(crea, /addEventListener\("click", \(\) => this\.copiaCodiceGruppo\(testo\)\)/);
    assert.match(crea, /Clicca per copiare i codici del gruppo/);

    //writeText vuole una stringa: l'oggetto usato altrove nel plugin copia "[object Object]".
    const copia = corpoFunzione(confronti, 'copiaCodiceGruppo(codiceGruppo) {');
    assert.match(copia, /navigator\.clipboard\.writeText\(testo\)/);
    assert.doesNotMatch(copia, /writeText\(\{/);

    //Entrambi gli elenchi con i codici passano di li'.
    const occorrenze = (confronti.match(/this\._crCodiceGruppo\(item\.codiceGruppo\)/g) || []).length;
    assert.strictEqual(occorrenze, 2, 'cambiati ed eliminati devono usare lo stesso elemento');
});

test('i dialoghi si adattano invece di sbordare', () => {
    const utility = sorgente('utility.js');

    //Niente piu' altezze fisse nei due dialoghi che il report usa: il riquadro cresce col
    //messaggio e il testo scorre. (Modali.popup ha misure fisse ma scorre al suo interno,
    //quindi non fa uscire nulla e resta com'e'.)
    const confirm = corpoFunzione(utility, 'async confirm (message){');
    const confirmCustom = corpoFunzione(utility, 'async confirmCustom (message, bottoneConfirm1Text, hiddenVal1=null, bottoneConfirm2Text = null, hiddenVal2 = null){');

    [confirm, confirmCustom].forEach(dialogo => {
        assert.doesNotMatch(dialogo, /width: 60%; height: 40%/);
        assert.doesNotMatch(dialogo, /display: flex; height: 80%"/);
        //I pulsanti vanno a capo invece di uscire di lato.
        assert.match(dialogo, /flex-wrap: wrap/);
        assert.match(dialogo, /min-width: 88px/);
        assert.match(dialogo, /overflow: auto/);
    });

    const treAzioni = corpoFunzione(confronti, 'async _confirmTreAzioniReport(message, actions) {');
    assert.match(treAzioni, /flex-wrap:wrap/);
    assert.doesNotMatch(treAzioni, /min-width:90px/);
});

test('le righe portano il colore del loro stato', () => {
    assert.match(confronti, /COLORI_STATO: \{/);
    assert.match(confronti, /this\._crRow\("cambiato"\)/);
    assert.match(confronti, /this\._crRow\("uscito"\)/);

    const riga = corpoFunzione(confronti, '_crRow(stato = null) {');
    assert.match(riga, /borderLeft = "4px solid " \+ \(this\.COLORI_STATO\[stato\] \|\| "#444"\)/);
});

/* I20-981 (Lotto 3, collaudo): le correzioni nate dal collaudo. */

test('la finestra delle info ha misure sue, non "inset"', () => {
    //Era l'unico overlay del plugin a usare inset: senza misure esplicite si stringeva sul
    //contenuto, da cui la finestra ridotta a una colonna e lo scorrimento incompleto.
    const overlay = senzaCommenti(corpoFunzione(confronti, '_apriOverlayInfoReport(titolo) {'));

    assert.doesNotMatch(overlay, /inset: 0/);
    assert.match(overlay, /position: fixed; top: 0; left: 0; width: 100%; height: 100%/);
    assert.match(overlay, /max-height: 86%/);
    //Il corpo resta quello che scorre.
    assert.match(overlay, /id="confrontoInfoBody" style="flex:1 1 auto; min-height:0; overflow:auto/);

    //E le righe dell'informazione vanno a capo invece di schiacciare il valore.
    const schedaRef = sorgente('schedaRef.js');
    assert.match(schedaRef, /display:flex; flex-wrap:wrap; align-items:flex-start/);
});

test('"Elimina tutti" elimina davvero, e chiede prima', () => {
    const elimina = corpoFunzione(confronti, 'async _eliminaTuttiUsciti(records) {');

    //Una conferma sola, con scritto quanti box e che non si torna indietro.
    assert.match(elimina, /_confirmReportAction\(\s*"massive"/);
    assert.match(elimina, /L'operazione non si annulla/);
    assert.match(elimina, /if \(!ok\) \{[\s\S]*?return;/);

    //Il ciclo usa lo stesso riferimento del singolo, e un box gia' sparito non e' un errore.
    assert.match(elimina, /this\._resolveBoxFromRecord\(record\)/);
    assert.match(elimina, /box\.remove\(\)/);
    assert.match(elimina, /nonTrovati\+\+/);

    //Un solo salvataggio e un solo rinfresco alla fine, non uno per record.
    assert.strictEqual((elimina.match(/_refreshConfrontoReportUi\(\)/g) || []).length, 1);
    assert.strictEqual((elimina.match(/_saveCurrentReportAndWhitelist\(\)/g) || []).length, 1);

    //E il pulsante ci e' collegato, senza piu' il TODO.
    //I20-1121: con il report affiancato gli eventi si fermano finche' l'eliminazione lavora.
    assert.match(confronti, /btnDeleteAll\.addEventListener\("click", \(\) => this\._conEventiFermi\(\(\) => this\._eliminaTuttiUsciti\(records\)\)\)/);
    assert.ok(!senzaCommenti(confronti).includes('TODO: Elimina tutti'));
});

test('i messaggi compaiono davanti al modal', () => {
    //Il parametro modal esisteva da sempre ma nessuna chiamata del report lo passava: i
    //messaggi finivano nel contenitore della schermata principale, sotto all'overlay.
    const scelta = corpoFunzione(indexNew, 'function contenitoreMessaggi(modal) {');

    assert.match(scelta, /\$\("\.overlayModal"\)\.filter/);
    assert.match(scelta, /messaggiUtenteModal/);
    //Niente :visible: in UXP le misure su cui si basa non sono affidabili.
    assert.doesNotMatch(scelta, /:visible/);

    assert.match(indexNew, /contenitoreMessaggi\(modal\)\.append\(html\)/);
});

test('la copia negli appunti passa una stringa, in tutto il plugin', () => {
    //writeText vuole una stringa: con un oggetto si copia "[object Object]", e nessuno se ne
    //accorge finche' non prova a incollare.
    ['griglia.js', 'schedaRef.js', 'confronti.js', ...FILE_DEL_REPORT, 'indexNew.js', 'filtri.js'].forEach(nome => {
        const codice = sorgente(nome);
        assert.ok(!codice.includes("writeText({"), `${nome} copia ancora un oggetto`);
    });

    assert.match(sorgente('griglia.js'), /writeText\(String\(\$\(this\)\.attr\("codiceGruppo"\) \|\| ""\)\)/);
    //I20-992: i due punti che componevano il titolo della scheda ref erano scritti uguali;
    //ora passano entrambi da componiTitoloCodice, quindi il copia-appunti sta in un posto solo.
    assert.strictEqual((sorgente('schedaRef.js').match(/writeText\(String\(\$\(this\)\.attr\("codiceGruppo"\) \|\| ""\)\)/g) || []).length, 1);
});

/* I20-981 (Lotto 4a): le differenze sui campi osservati. */

test('le differenze di confronto diventano segnalazioni della referenza', () => {
    //Vivono nella scheda Cambiati insieme alle segnalazioni di integrita', cosi' l'operatore
    //ha sotto mano i pulsanti che gia' conosce: trova, risolvi, whitelist, info.
    const applica = corpoFunzione(confronti, 'async applicaConfronto(');

    assert.match(applica, /reportConfronti\.confrontoConSeStessa\(lista\.records, campiOsservati\)/);
    assert.match(applica, /reportConfronti\.indicizzaPerPresenza/);
    assert.match(applica, /reportConfronti\.differenzePerPresenza\(\s*differenzeConfronto, codiceGruppo, idRecScheda\)/);
    //Marcate, cosi' si distinguono da quelle dell'analisi di integrita'.
    assert.match(applica, /origine: "confronto"/);
});

test('nella riga le due cose restano separate, e il Fix vale solo per l\'integrita\'', () => {
    const pannello = corpoFunzione(confronti, '_buildPanelCambiati(records) {');

    //I20-1088: i meta dei testi da verificare sono una terza cosa, fuori dalle segnalazioni di integrita'.
    //IST-607: e neanche il bollino dell'export Correggo che sborda.
    assert.match(pannello, /const segnalazioniIntegrita = tutteLeDifferenze\.filter\(d => d\?\.origine !== "confronto" && d\?\.origine !== "meta" && d\?\.origine !== "bollino"\)/);
    assert.match(pannello, /const differenzeConfronto = tutteLeDifferenze\.filter\(d => d\?\.origine === "confronto"\)/);
    assert.match(pannello, /const differenzeMeta = tutteLeDifferenze\.filter\(d => d\?\.origine === "meta"\)/);
    assert.match(pannello, /this\._crRiquadroConfronto\(differenzeConfronto\)/);
    assert.match(pannello, /this\._crRiquadroMeta\(differenzeMeta\)/);

    //Il Fix rifa' il box: senza segnalazioni di integrita' non c'e' niente da rifare.
    assert.match(pannello, /if \(segnalazioniIntegrita\.length > 0\) \{\s*\n\s*actions\.appendChild\(btnFix\);/);

    //Gli altri pulsanti restano disponibili comunque.
    assert.match(pannello, /actions\.appendChild\(btnResolve\)/);
    assert.match(pannello, /actions\.appendChild\(btnWhitelist\)/);

    const riquadro = corpoFunzione(confronti, '_crRiquadroConfronto(differenze) {');
    assert.match(riquadro, /Campi osservati \(confronto\)/);
    assert.match(riquadro, /COLORI_STATO\.differente/);
});

test('anche le referenze nuove dicono cosa e\' cambiato', () => {
    //Una referenza non ancora impaginata puo' avere campi osservati cambiati, ed e' proprio
    //quello che serve sapere prima di decidere dove metterla.
    const estrai = corpoFunzione(confronti, '_estraiNuoviDaLista(report, listaTracciato) {');
    assert.match(estrai, /reportConfronti\.differenzePerPresenza\(/);
    assert.match(estrai, /confronto: confrontoRiga != null \? reportConfronti\.testoDifferenze/);

    //E la tabella ha la sua colonna, in fondo a destra: serve quando serve, e non deve rubare
    //spazio a codice e descrizione.
    const tabella = corpoFunzione(confronti, '_renderNuoviTable() {');
    assert.match(tabella, /const colonnaConfronto = \{\s*\n\s*key: "confronto"/);
    assert.match(tabella, /const colonne = \[\.\.\.colonneBase, \.\.\.colonneExtraFiltrate, colonnaConfronto\]/);
});

test('la tabella dei nuovi ha una larghezza vera, e quindi scorre', () => {
    const pannello = corpoFunzione(confronti, '_buildPanelNuovi(report) {');

    //Lo scorrimento laterale non e' piu' del contenitore: in UXP non funziona in nessun modo
    //nativo. Lo fa la barra disegnata dal plugin, spostando la tabella.
    assert.match(pannello, /tableScroll\.style\.overflowX = "hidden"/);
    assert.match(pannello, /tableScroll\.style\.overflowY = "scroll"/);
    assert.match(pannello, /this\._crBarraScorrimentoNuovi\(this\._confrontoNuoviState\)/);

    //La larghezza in pixel resta: e' quella che dice alla barra quanto c'e' da scorrere.
    //Conta le sole colonne dei dati, perche' quella dei pulsanti non si sposta.
    const render = corpoFunzione(confronti, '_renderNuoviTable() {');
    assert.match(render, /const larghezzaTotale = this\._larghezzaTotaleColonne\(colonneDati\)/);
    assert.match(render, /state\.table\.style\.width = larghezzaTotale \+ "px"/);
    assert.match(render, /state\.headerRow\.style\.width = larghezzaTotale \+ "px"/);
    assert.doesNotMatch(senzaCommenti(pannello), /fit-content/);
    //Dopo ogni ridisegno tabella e cursore tornano in accordo.
    assert.match(render, /this\._scorriNuovi\(state, state\.spostamento \|\| 0\)/);

    //Position sticky non si usa: in UXP non viene ignorato, toglie la cella dal flusso e manda
    //la colonna fuori dal riquadro. Il ritorno sarebbe una schermata rotta, non un pareggio.
    const codice = senzaCommenti(confronti);
    assert.ok(!codice.includes('sticky'), 'sticky e\' tornato: in UXP rompe la tabella');
});

test('i pulsanti dei nuovi stanno in una colonna che non si sposta', () => {
    //Due colonne dentro l'unico contenitore che scorre in verticale: cosi' scorrono insieme
    //per costruzione, senza dover sincronizzare niente.
    const pannello = corpoFunzione(confronti, '_buildPanelNuovi(report) {');
    assert.match(pannello, /divisione\.style\.flexDirection = "row"/);
    assert.match(pannello, /divisione\.appendChild\(colonnaAzioni\)/);
    assert.match(pannello, /divisione\.appendChild\(areaDati\)/);
    assert.match(pannello, /tableScroll\.appendChild\(divisione\)/);

    //Lo spostamento laterale e' confinato all'area dei dati: quello che esce resta nascosto.
    assert.match(pannello, /areaDati\.style\.overflow = "hidden"/);
    assert.match(pannello, /areaDati\.appendChild\(table\)/);

    //La tabella che si sposta contiene le sole colonne dei dati; i pulsanti hanno la loro.
    const render = corpoFunzione(confronti, '_renderNuoviTable() {');
    assert.match(render, /const colonneDati = colonne\.filter\(col => col\.key !== "__azione__"\)/);
    assert.match(render, /state\.headerAzioni\.appendChild\(this\._crNuoviHeaderCell\(colonnaAzione\)\)/);
    assert.match(render, /state\.bodyAzioni\.appendChild\(this\._crNuoviActionCell\(state\.rowsCurrent\[i\]\)\)/);
    assert.match(render, /this\._crNuoviDataRow\(state\.rowsCurrent\[i\], colonneDati\)/);

    //La riga dei dati non costruisce piu' i pulsanti, altrimenti comparirebbero due volte.
    const riga = corpoFunzione(confronti, '_crNuoviDataRow(rowData, colonne) {');
    assert.doesNotMatch(riga, /this\._crNuoviActionCell/);

    //La parte visibile che interessa alla barra e' quella dei dati, non tutto il contenitore.
    const misure = corpoFunzione(confronti, '_misureScorrimentoNuovi(state) {');
    assert.match(misure, /areaDati/);

    //Le due colonne restano appaiate solo se le altezze restano imposte.
    const cella = corpoFunzione(confronti, '_crNuoviActionCell(rowData) {');
    assert.match(cella, /cell\.style\.minHeight = "42px"/);
    assert.match(cella, /cell\.style\.maxHeight = "42px"/);
});

test('la barra di scorrimento funziona anche senza trascinamento', () => {
    //Frecce e clic sulla traccia usano solo "click", che nel plugin funziona di sicuro: se il
    //trascinamento non arrivasse, la tabella si scorre lo stesso.
    const barra = corpoFunzione(confronti, '_crBarraScorrimentoNuovi(state) {');

    assert.match(barra, /indietro\.addEventListener\("click"/);
    assert.match(barra, /avanti\.addEventListener\("click"/);
    assert.match(barra, /traccia\.addEventListener\("click"/);
    assert.match(barra, /cursore\.addEventListener\("mousedown"/);

    //I conti stanno nel modulo verificato, non qui.
    assert.match(barra, /barraScorrimento\.spostamentoDaClic/);

    const scorri = corpoFunzione(confronti, '_scorriNuovi(state, spostamento) {');
    assert.match(scorri, /barraScorrimento\.limitaSpostamento/);
    assert.match(scorri, /state\.table\.style\.marginLeft = "-" \+ state\.spostamento \+ "px"/);

    //Le misure si leggono al momento dell'uso: alla costruzione il pannello non e' impaginato.
    const misure = corpoFunzione(confronti, '_misureScorrimentoNuovi(state) {');
    assert.match(misure, /clientWidth/);

    //Il trascinamento si ascolta sul documento, non sul cursore: il mouse ne esce subito.
    const trascinamento = corpoFunzione(confronti, '_abilitaTrascinamentoBarra() {');
    assert.match(trascinamento, /\$\(document\)\.on\("mousemove"/);
    assert.match(trascinamento, /\$\(document\)\.on\("mouseup"/);
});

test('nel csv i cambiamenti di confronto stanno in una colonna sola', () => {
    const build = corpoFunzione(confronti, '_buildReportConfrontoCsv(report) {');

    //Una colonna per referenza, non righe in piu'.
    assert.match(build, /confronto: confronto/);
    assert.doesNotMatch(build, /stato: "Differente"/);
    //Le segnalazioni di confronto non si ripetono anche fra le differenze.
    assert.match(build, /const differenze = tutte\.filter\(d => d\?\.origine !== "confronto"\)/);

    const testo = corpoFunzione(confronti, '_testoConfrontoDelRecord(record) {');
    assert.match(testo, /filter\(d => d\?\.origine === "confronto"\)/);
});

test('la scheda Confronti ospita il confronto con un\'altra lista', () => {
    //I20-981 (Lotto 4b): finche' una lista non e' scelta la scheda dice cosa fare, e dice dove
    //sono finite le differenze con se stessa, per non farle cercare.
    const ridisegna = corpoFunzione(confronti, '_ridisegnaConfrontoListe(anchePannelloCampi = true) {');
    assert.match(ridisegna, /Nessuna lista di confronto selezionata/);
    assert.match(ridisegna, /scheda Cambiati/);
    //Cambiare un filtro ridisegna la sola scheda, non tutto il report.
    assert.doesNotMatch(ridisegna, /compilaReportConfronto|_refreshConfrontoReportUi/);

    //Le due sorgenti: una lavorazione della promo, o un json locale. I pulsanti ci sono, i
    //filtri anche: presenze, i due canali, i campi.
    const pannello = corpoFunzione(confronti, '_buildPanelConfronti() {');
    assert.match(pannello, /this\._scaricaListaConfrontoScelta\(\)/);
    assert.match(pannello, /this\._apriListaConfrontoLocale\(\)/);
    assert.match(pannello, /this\._scaricaCsvConfrontoListe\(\)/);
    assert.match(pannello, /this\._crPickerPresenza\(filtro\.presenza\)/);
    assert.match(pannello, /_crInterruttore\("Campi osservati"/);
    assert.match(pannello, /_crInterruttore\("Campi compilati"/);

    //Il confronto e il filtro stanno nel modulo verificato, non qui.
    const calcola = corpoFunzione(confronti, '_calcolaConfrontoAltraLista() {');
    assert.match(calcola, /reportConfronti\.confrontoConAltraLista\(/);
    const filtrate = corpoFunzione(confronti, '_vociConfrontoFiltrate() {');
    assert.match(filtrate, /reportConfronti\.filtraVociConfronto\(/);

    //La linguetta conta le voci che si vedono, e resta senza numero finche' non c'e' una lista.
    const compila = corpoFunzione(confronti, 'compilaReportConfronto(report, options = {}) {');
    assert.doesNotMatch(compila, /etichettaLinguetta\("Differenti"/);
    assert.match(compila, /reportConteggi\.etichettaLinguetta\("Confronti", this\._vociConfrontoFiltrate\(\)\.length\)/);
    assert.match(compila, /this\._vociConfrontoListe = this\._calcolaConfrontoAltraLista\(\)/);
});

test('la lista di confronto si scarica in memoria, senza toccare quella corrente', () => {
    //scaricaContenutoKit scrive la lista su disco, cancella il report locale e rifa' il
    //tracciato: tre cose che una lista di confronto non deve fare. Si usa una richiesta
    //propria, e la lista resta in memoria per la sessione.
    const scarica = corpoFunzione(confronti, '_scaricaListaConfrontoScelta() {');
    assert.match(scarica, /ficoProcess\.requestFicoData\(\s*\n?\s*"Menabo\/getListaTracciatoNew2\/" \+ id/);
    assert.doesNotMatch(scarica, /scaricaContenutoKit|writeFileSync|eliminaReportIntegritaLocale/);
    //Il download pesa: lo si dice e si mostra il caricamento finche' dura.
    assert.match(scarica, /showLoading\("Scaricamento lista di confronto\.\.\."\)/);
    assert.match(scarica, /hideLoading\(\)/);
    assert.match(scarica, /reportConfronti\.recordsDellaLista\(lista\)/);

    //Le lavorazioni fra cui scegliere sono quelle della stessa promo, chieste al server una
    //volta per sessione.
    const sorelle = corpoFunzione(confronti, '_lavorazioniDellaPromo() {');
    assert.match(sorelle, /"Menabo\/getLavorazioniDellaPromo\/" \+ idKitLavorazione/);
    assert.match(sorelle, /this\._lavorazioniSorelle = risposta/);

    //Il json locale: la promo si verifica dall'idKit contro quell'elenco, e se non si puo'
    //verificare decide l'operatore.
    const locale = corpoFunzione(confronti, '_apriListaConfrontoLocale() {');
    assert.match(locale, /fs2\.getFileForOpening\(\)/);
    assert.match(locale, /reportConfronti\.recordsDellaLista\(lista\)/);
    assert.match(locale, /sorelle\.lavorazioni\.find\(l => Number\(l\.id\) === idKit\)/);
    assert.match(locale, /Modali\.confirm\(/);

    //La lista scelta vale per la sessione: la si imposta una volta e il confronto si rifa'.
    const imposta = corpoFunzione(confronti, '_impostaListaConfronto(lista) {');
    assert.match(imposta, /this\._listaConfronto = Object\.assign\(/);
    assert.match(imposta, /reportConfronti\.identitaTracciato\(lista\.records\)/);

    //Il csv del confronto e' un file a se', con i filtri attivi in testa, e passa dal modulo
    //verificato e dallo stesso scrittore del csv del report.
    const csv = corpoFunzione(confronti, '_scaricaCsvConfrontoListe() {');
    assert.match(csv, /reportConfrontoCsv\.conSuffissoConfronto\(await this\._nomeFileReportCsv\(cartella\)\)/);
    assert.match(csv, /reportConfrontoCsv\.componiCsvConfronto\(/);
    assert.match(csv, /reportConfronti\.descriviFiltro\(/);
    assert.match(csv, /this\._scriviTestoUtf8\(cartella, nomeFile, testo\)/);
});

test('l\'endpoint delle lavorazioni della promo esiste e passa dalla forma verificata', () => {
    const controller = fs.readFileSync(path.join(cartellaPlugin, '..', 'Istanta', 'Controllers', 'MenaboController.cs'), 'utf8');
    assert.match(controller, /\[Route\("Menabo\/getLavorazioniDellaPromo\/\{idLavorazione\}"\)\]/);
    //Il controller legge; la forma dell'elenco la decide la classe senza database.
    assert.match(controller, /LavorazioniDellaPromo\.Componi\(corrente, tutte\)/);
});

test('il Trova apre la scheda referenza vera, non una sua copia', () => {
    const azione = corpoFunzione(confronti, '_eseguiAzioneConfronto(action, payloadId, payload) {');
    assert.match(azione, /case "find":\s*\n\s*await this\._apriSchedaDalReport\(payloadId, payload\)/);

    const apri = corpoFunzione(confronti, '_apriSchedaDalReport(payloadId, payload) {');

    //Prima porta l'operatore sul box, come faceva il Trova di prima.
    assert.match(apri, /const box = this\._findElemento\(payload\)/);

    //Poi chiude il report e apre la scheda dallo stesso punto da cui la apre l'evento di
    //selezione: e' quello che garantisce un flusso solo.
    assert.match(apri, /Modali\.chiudiModal\(\)/);
    assert.match(apri, /schedaRef\.initSchedaRef\(this\._refPerSchedaDalReport\(box, dna\)\)/);

    //La ref la compone il modulo verificato, non questo file.
    const ref = corpoFunzione(confronti, '_refPerSchedaDalReport(box, dna) {');
    assert.match(ref, /schedaRef\.refDalBoxPerReport\(box, dna/);

    //Nessuna copia della scheda: il report non ricostruisce i suoi pannelli.
    const codice = senzaCommenti(confronti);
    assert.ok(!codice.includes('editReferenza'), 'la scheda non si ridisegna dentro il report');
});

test('dalla scheda aperta dal report non si scappa', () => {
    const blocco = corpoFunzione(confronti, '_applicaBloccoSchedaDalReport() {');

    //Le voci nascoste sono quelle dichiarate nella scheda, non una lista scritta qui.
    assert.match(blocco, /schedaRef\.DAL_REPORT_VOCI_BARRA_NASCOSTE/);
    assert.match(blocco, /schedaRef\.DAL_REPORT_VOCI_SOTTOMENU_NASCOSTE/);

    //Gli eventi restano fermi: la scheda li libera uscendo da diversi suoi flussi, quindi il
    //blocco va riaffermato, non solo impostato all'apertura.
    assert.match(blocco, /indesignEvents\.setBusy\(true\)/);

    const vigila = corpoFunzione(confronti, '_vigilaSchedaDalReport() {');
    assert.match(vigila, /this\._applicaBloccoSchedaDalReport\(\)/);
    assert.match(vigila, /schedaRef\.serveRiaggancioDalReport\(stato\.box\)/);

    //Si esce solo dalla X: sgruppamenti e raggruppamenti deselezionano e riselezionano il box,
    //e una deselezione non vuol dire che l'operatore ha finito.
    const chiusura = corpoFunzione(confronti, '_crChiusuraSchedaDalReport() {');
    assert.match(chiusura, /bottone\.on\("click", \(\) => this\._chiudiSchedaDalReport\(\)\)/);
});

test('il box rifatto non lascia la scheda appesa al box morto', () => {
    //Reimpagina e cambi strutturali creano un box nuovo: con gli eventi fermi nessuno ripunta
    //la scheda, e allora la ripunta il report.
    const riaggancio = corpoFunzione(confronti, '_riagganciaSchedaDalReport() {');
    assert.match(riaggancio, /this\._resolveBoxByCodiceGruppo\(stato\.record\)/);
    assert.match(riaggancio, /schedaRef\.initSchedaRef\(this\._refPerSchedaDalReport\(box, dna\)\)/);

    //Se il box non si ritrova, la scheda si chiude e il report si aggiorna.
    assert.match(riaggancio, /this\._chiudiSchedaDalReport\(\)/);
});

test('chiudendo la scheda la referenza si ricontrolla da sola', () => {
    const chiudi = corpoFunzione(confronti, '_chiudiSchedaDalReport() {');

    //Una volta sola: la X si puo' premere due volte e il riaggancio puo' arrivarci insieme.
    assert.match(chiudi, /this\._schedaDalReport = null/);
    assert.match(chiudi, /clearInterval\(stato\.timer\)/);
    assert.match(chiudi, /await this\._ricontrollaReferenzaDopoScheda\(stato\)/);
    assert.match(chiudi, /this\._riapriReportDopoScheda\(\)/);

    const ricontrollo = corpoFunzione(confronti, '_ricontrollaReferenzaDopoScheda(stato) {');

    //La scheda si rilegge dal server: i record con cui il report e' nato sono di prima che
    //l'operatore ci mettesse mano.
    assert.match(ricontrollo, /await this\._leggiSchedaRefAggiornata\(stato\.codiceGruppo, stato\.idRec, this\._idLavRecDelRecord\(record, stato\)\)/);
    //La preanalisi e' quella del report, sul box che abbiamo in mano, che puo' essere nuovo.
    assert.match(ricontrollo, /await ReportIntegrita\.preAnalisiBoxMappato\(records, record\.elementoMappa, box\)/);
    //Le decisioni stanno nel modulo verificato.
    assert.match(ricontrollo, /reportIntegritaAvvio\.differenzeDopoRicontrollo\(/);
    assert.match(ricontrollo, /reportIntegritaAvvio\.esitoChiusuraScheda\(/);
    //Rifare tutto il report costerebbe quanto aprirlo: qui si tocca una referenza sola.
    assert.doesNotMatch(ricontrollo, /mappaturaImpaginato|syncImpaginatoConServer/);

    //Dalla whitelist non si ricontrolla: quelle segnalazioni sono parcheggiate apposta, e il
    //record non sta nemmeno negli elenchi del report.
    assert.match(ricontrollo, /state\.activeList === "whitelist"/);

    //Il box puo' essere un altro: chi lo cerchera' domani deve trovare questo.
    const riferimenti = corpoFunzione(confronti, '_aggiornaRiferimentiBox(record, box) {');
    assert.match(riferimenti, /record\.inddId = box\.id/);
    assert.match(riferimenti, /record\.elementoMappa\.refId = box\.id/);
});

test('il report che si chiude sotto la scheda non lascia l\'interfaccia bloccata', () => {
    //Al cambio di documento il report si chiude da solo: se l'operatore era dentro la scheda,
    //la barra deve tornare navigabile.
    const chiudiReport = corpoFunzione(confronti, 'chiudiReportIntegrita(motivo = null) {');
    assert.match(chiudiReport, /this\._schedaDalReport != null/);
    assert.match(chiudiReport, /this\._terminaSchedaDalReport\(\)/);

    const termina = corpoFunzione(confronti, '_terminaSchedaDalReport() {');
    assert.match(termina, /\$\("#chiudiSchedaDalReport"\)\.remove\(\)/);
    assert.match(termina, /\$\("#homeImage"\)\.show\(\)/);
});

test('il ricontrollo giudica col dato del server e allinea la lista', () => {
    const ricontrollo = corpoFunzione(confronti, '_ricontrollaReferenzaDopoScheda(stato) {');

    //Il dato riletto e' la verita': sistemando una segnalazione l'operatore allinea il box al
    //server, e una lista rimasta indietro farebbe giudicare il box con un dato che non c'e'
    //piu'.
    assert.match(ricontrollo, /await this\._leggiSchedaRefAggiornata\(stato\.codiceGruppo, stato\.idRec, this\._idLavRecDelRecord\(record, stato\)\)/);
    assert.match(ricontrollo, /this\._aggiornaListaKitConRecordFreschi\(records\)/);

    //La preanalisi si rifa' per intero: dice tutto quello che c'e', non solo quello che se ne va.
    assert.match(ricontrollo, /await ReportIntegrita\.preAnalisiBoxMappato\(records, record\.elementoMappa, box\)/);
    assert.match(ricontrollo, /reportIntegritaAvvio\.esitoChiusuraScheda\(/);

    //Non applica niente da se': torna il piano, perche' prima si fa vedere cosa se ne va.
    assert.match(ricontrollo, /applica: \(\) =>/);
    assert.match(ricontrollo, /chiaviRisolte/);

    //Una segnalazione che sparisce senza che nessuno abbia toccato niente va spiegata, non
    //subita: la diagnostica confronta il dato del server con quello della lista.
    const diagnostica = corpoFunzione(confronti, '_diagnosticaRicontrollo(record, recordsFreschi, chiaviPrima, preAnalisi) {');
    assert.match(diagnostica, /compiledFields/);
    assert.match(diagnostica, /campi diversi fra server e lista/);

    //La lista si riscrive sul disco e la copia in memoria la segue, altrimenti i Nuovi e il
    //tracciato mostrerebbero il dato vecchio fino al prossimo download.
    const lista = corpoFunzione(confronti, '_aggiornaListaKitConRecordFreschi(recordsFreschi) {');
    assert.match(lista, /reportIntegritaAvvio\.sostituisciRecordNellaLista\(lista\.records, recordsFreschi\)/);
    assert.match(lista, /fs\.writeFileSync\(percorso, JSON\.stringify\(lista\)\)/);
    assert.match(lista, /contenutoKitInLavorazione = lista/);
});

test('una segnalazione che se ne va lo fa vedere', () => {
    const dissolvi = corpoFunzione(confronti, '_dissolviElementi(elementi) {');

    //In UXP opacity si scrive e si rilegge ma non si ridisegna: il tracciato del collaudo lo
    //ha mostrato. Si attenua l'alfa dei colori, che UXP ridisegna, a passi radi, e i conti
    //stanno nel modulo verificato. Delle animazioni di jQuery nel plugin non c'e' un uso vivo.
    assert.match(dissolvi, /this\._bersagliDissolvenza\(el\)/);
    assert.match(dissolvi, /dissolvenza\.numeroDiPassi\(\)/);
    assert.match(dissolvi, /dissolvenza\.alfaAlPasso\(passo, passi\)/);
    assert.match(dissolvi, /setInterval/);
    assert.doesNotMatch(dissolvi, /fadeOut|\.animate\(/);

    const bersagli = corpoFunzione(confronti, '_bersagliDissolvenza(radice) {');
    assert.match(bersagli, /dissolvenza\.analizzaColore\(testo\)/);
    const passoDiss = corpoFunzione(confronti, '_applicaPassoDissolvenza(bersagli, alfa) {');
    assert.match(passoDiss, /dissolvenza\.coloreConAlfa\(bersaglio\.colori\[proprieta\], alfa\)/);
    //Le immagini non hanno un colore da attenuare: si spengono a meta' strada.
    assert.match(passoDiss, /dissolvenza\.immaginiSpente\(alfa\)/);

    //Tutte le azioni che tolgono una riga la fanno prima sfumare.
    ['_resolveSegnalazione(payloadId, payload) {',
     '_mandaInWhitelist(payloadId, payload) {',
     '_ripristinaDaWhitelist(payloadId, payload) {',
     '_deleteElemento(payloadId, payload) {',
     '_fixElemento(payloadId, payload) {'].forEach(firma => {
        const corpo = corpoFunzione(confronti, firma);
        assert.match(corpo, /await this\._dissolviRiga\(payloadId\)/, firma + ' deve dissolvere la riga');
    });

    //I pulsanti delle righe sono immagini: disabled non esiste e pointer-events in UXP non e'
    //verificabile, quindi il blocco vero e' un interruttore, che non dipende dallo stile.
    const azione = corpoFunzione(confronti, '_onConfrontoAction(ev, action) {');
    assert.match(azione, /if \(this\.azioneReportInCorso\(\)\)/);
    assert.match(azione, /this\._azioneReportInCorso = true/);
    assert.match(azione, /this\._azioneReportInCorso = false/);

    //Alla chiusura della scheda si vede andare via quello che e' stato risolto, e solo dopo lo
    //stato cambia.
    //I20-1121: l'applicazione del piano sta in _applicaPianoRicontrollo, che usa anche il box seguito
    //accanto al report affiancato.
    const chiudi = corpoFunzione(confronti, '_chiudiSchedaDalReport() {');
    assert.match(chiudi, /this\._riapriReportDopoScheda\(\)[\s\S]*await this\._applicaPianoRicontrollo\(piano\)/);
    const applica = corpoFunzione(confronti, '_applicaPianoRicontrollo(piano, opzioni = {}) {');
    assert.match(applica, /await this\._mostraSegnalazioniRisolte\(piano\)[\s\S]*piano\.applica\(\)/);
});

test('le azioni sul box ci sono anche nella scheda aperta dal report', () => {
    //I20-1083: prima non si offrivano a chi era venuto a sistemare una segnalazione. Ora ci sono
    //anche li', ma l'azione cambia il dato senza reimpaginare (azioniInVistaControllata.test.js).
    assert.strictEqual(schedaRef.mostraAzioniStrutturaliInEdit(), true);

    schedaRef.apertaDalReport = true;
    assert.strictEqual(schedaRef.mostraAzioniStrutturaliInEdit(), true);
    schedaRef.apertaDalReport = false;

    const sorgenteScheda = sorgente('schedaRef.js');
    assert.match(sorgenteScheda, /getCambioStrutturalePath != null && me\.mostraAzioniStrutturaliInEdit\(\)/);

    //L'interruttore lo accende il report, non la scheda.
    const apri = corpoFunzione(confronti, '_apriSchedaDalReport(payloadId, payload) {');
    assert.match(apri, /schedaRef\.apertaDalReport = true/);
    const termina = corpoFunzione(confronti, '_terminaSchedaDalReport() {');
    assert.match(termina, /schedaRef\.apertaDalReport = false/);
});

test('la descrizione applicata si vede anche in edit', () => {
    const sorgenteScheda = sorgente('schedaRef.js');

    //Il pulsante compare solo se box e server non dicono la stessa cosa, e il giudizio lo da'
    //sempre la preanalisi del report.
    //
    //I20-995: quando la preanalisi della scheda e' gia' stata fatta il giudizio si legge da
    //quella - stesso elenco di differenze, stesso filtro sul campo - invece di rifarne una a
    //ogni rientro nella schermata. Alla prima apertura lo si chiede alla stessa preanalisi sul
    //solo campo della descrizione.
    //I20-1143: si tengono le differenze e non solo il si' o no, perche' da quelle stesse si legge
    //il giallo delle caselle: pulsante e giallo nascono dallo stesso verdetto.
    assert.match(sorgenteScheda, /segnalazioniGiaInMemoria != null && campoDescrizioneDelPrimario != null\s*\n\s*\? this\.differenzeDaAllineare\(segnalazioniGiaInMemoria, campoDescrizioneDelPrimario\.labelName\)\s*\n\s*: await this\.differenzeDescrizioneDelBox\(this\.schedeRefDati, box\)/);
    assert.match(sorgenteScheda, /const descrizioneDaAllineare = differenzeDescrizione\.length > 0;/);
    assert.match(sorgenteScheda, /if \(descrizioneDaAllineare\) \{/);

    //I20-993: il contenuto che riporta e' quello composto per la variante che comanda, quindi
    //il pulsante si offre solo mentre si sta su quella. Stando sulla nazionale applicava la
    //descrizione della ss_sa, che e' il difetto che questa guardia chiude.
    assert.match(sorgenteScheda, /\$\("#applicaDescrizioneDaServer"\)\.hide\(\)/);

    //E la variante modificabile mostra l'impaginato, non l'archivio: e' il confronto fra quello
    //e il dato del server a far emergere il disallineamento, quindi i testi del box vanno
    //ricordati e rimessi quando si torna su di lei.
    assert.match(sorgenteScheda, /rimettiTestiDellImpaginato/);

    assert.match(sorgenteScheda, /confronti\.confrontoBoxCompiledFieldPreAnalisi\(\s*\n\s*box,\s*\n\s*\[campo\]/);

    //La schermata di edit legge il box: dopo averlo cambiato va rifatta, altrimenti mostra
    //ancora la descrizione di prima.
    const applica = corpoFunzione(sorgenteScheda, 'applicaDescrizioneDaServer() {');
    assert.match(applica, /TestoTag\.applicaTagStringToInndTextFrame\(campo, contenuto, box\.geometricBounds\)/);
    assert.match(applica, /await this\.selectSchedaRef\(1\)/);
});

test('un ricontrollo che non decide non scrive niente', () => {
    const ricontrollo = corpoFunzione(confronti, '_ricontrollaReferenzaDopoScheda(stato) {');

    //L'esito tiene conto degli errori dell'analisi e dell'assenza di dati da confrontare.
    assert.match(ricontrollo, /nienteDaConfrontare: !reportIntegritaAvvio\.ciSonoDatiDaConfrontare\(dati\)/);
    assert.match(ricontrollo, /this\._avvisaRicontrolloNonRiuscito\(esito\.motivo\)/);

    //Niente si dissolve se niente e' stato risolto davvero.
    assert.match(ricontrollo, /esito\.azione === "invariato"\s*\n\s*\? \[\]/);

    //Nel caso invariato non si sovrascrivono l'analisi del record, i suoi dati e la lista.
    const applica = ricontrollo.slice(ricontrollo.indexOf('applica: () =>'));
    const uscita = applica.indexOf('if (esito.azione === "invariato")');
    assert.ok(uscita >= 0, 'il caso invariato deve uscire prima di scrivere');
    assert.ok(applica.indexOf('record.preAnalisi = preAnalisi') > uscita,
        "l'analisi del record non si scrive prima di sapere se vale");
    assert.ok(applica.indexOf('this._aggiornaListaKitConRecordFreschi(records)') > uscita,
        'la lista del kit non si riscrive con un dato non verificato');

    //Prima di dire che il box non c'e' piu' lo si cerca come lo cerca il Trova.
    assert.match(ricontrollo, /box = this\._resolveBoxFromRecord\(record\)/);

    //La diagnostica riporta anche gli errori dell'analisi: sono la spiegazione del caso.
    const diagnostica = corpoFunzione(confronti, '_diagnosticaRicontrollo(record, recordsFreschi, chiaviPrima, preAnalisi) {');
    assert.match(diagnostica, /errori dell'analisi/);
});

test('il box della scheda dal report se lo tiene il report', () => {
    //La selezione dell'operatore va e viene, e la scheda svuotandosi perde il suo riferimento:
    //se il ricontrollo dipendesse da loro, una deselezione basterebbe a impedirlo.
    const apri = corpoFunzione(confronti, '_apriSchedaDalReport(payloadId, payload) {');
    assert.match(apri, /\n\s+box,\s/);

    const vigila = corpoFunzione(confronti, '_vigilaSchedaDalReport() {');
    assert.match(vigila, /schedaRef\.serveRiaggancioDalReport\(stato\.box\)/);

    const riaggancio = corpoFunzione(confronti, '_riagganciaSchedaDalReport() {');
    assert.match(riaggancio, /stato\.box = box/);

    const ricontrollo = corpoFunzione(confronti, '_ricontrollaReferenzaDopoScheda(stato) {');
    assert.match(ricontrollo, /let box = schedaRef\.serveRiaggancioDalReport\(stato\.box\) \? null : stato\.box/);

    //Quello che conta e' se il riferimento e' ancora valido, e lo si chiede al box.
    const codice = senzaCommenti(confronti);
    assert.ok(!codice.includes('schedaRef.refSelected'),
        'il report non deve leggere il box dalla scheda');
    assert.ok(!/=\s*app\.selection/.test(codice),
        'il report non deve leggere il box dalla selezione');
});

test('il record ricontrollato resta dove stava', () => {
    //Togliere e rimettere il record lo mandava in fondo al suo gruppo di pagina: il tracciato
    //del collaudo lo ha mostrato alla posizione 12 di 13, e l'operatore, che lo cercava
    //dov'era, lo dava per sparito. Se la categoria non cambia, il record si aggiorna in posto.
    const ricontrollo = corpoFunzione(confronti, '_ricontrollaReferenzaDopoScheda(stato) {');
    assert.match(ricontrollo, /const categoriaAttuale = this\._categoriaDelRecord\(record\)/);
    //IST-640: la categoria nuova passa da categoriaDopoRicontrollo (i Risolti).
    assert.match(ricontrollo, /categoriaNuova != null && categoriaNuova === categoriaAttuale/);

    //L'ultima applica e' quella del caso con il box: la prima e' quella del box sparito.
    const applica = ricontrollo.slice(ricontrollo.lastIndexOf('applica: () =>'));
    const inPosto = applica.indexOf('categoriaNuova === categoriaAttuale');
    const rimozione = applica.indexOf('this._rimuoviRecordDalReport(record)');
    assert.ok(inPosto >= 0 && rimozione > inPosto, 'la rimozione avviene solo se la categoria cambia');

    const categoria = corpoFunzione(confronti, '_categoriaDelRecord(record) {');
    assert.match(categoria, /this\._sameReportRecord\(item, target\)/);

    //E la vista si traccia: il dato puo' essere giusto e la vista no.
    //I20-1121: dopo la chiusura della scheda il piano lo applica _applicaPianoRicontrollo.
    const chiudi = corpoFunzione(confronti, '_applicaPianoRicontrollo(piano, opzioni = {}) {');
    assert.match(chiudi, /this\._tracciaScheda\("chiusura:vista", this\._descriviRigaDelRecord\(piano\.record\)\)/);

    //Il ridisegno riparte dall'alto: una riga al suo posto ma fuori dallo schermo sembra
    //sparita lo stesso. Se il record e' ancora in un elenco visibile lo si riporta sotto gli
    //occhi, con lo stesso gesto che il report usa per i duplicati.
    assert.match(chiudi, /this\._evidenziaRigaDelRecord\(piano\.record\)/);
    const evidenzia = corpoFunzione(confronti, '_evidenziaRigaDelRecord(record, tentativi = 5) {');
    assert.match(evidenzia, /this\._scrollReportRowIntoView\(riga\)/);
    //Il primo tentativo aspetta: in UXP le misure lette subito dopo aver costruito
    //l'interfaccia non sono attendibili.
    assert.match(evidenzia, /setTimeout\(/);
});

test('anche le scritte sfumano, e la riga sparisce appena sfumata', () => {
    //Il tracciato del collaudo: su 14 elementi solo 4 avevano un colore leggibile, i quattro
    //bordi della riga. Il colore del testo ereditato il motore non lo dice, e le scritte delle
    //segnalazioni restavano ferme mentre il resto sfumava. Serve un colore di base.
    const bersagli = corpoFunzione(confronti, '_bersagliDissolvenza(radice) {');
    assert.match(bersagli, /this\._coloreTestoDegliAntenati\(radice\) \|\| dissolvenza\.COLORE_TESTO_DI_BASE/);
    assert.match(bersagli, /if \(bersaglio\.colori\.color == null && !bersaglio\.immagine\)/);

    //Sfumata, la riga se ne va subito: il salvataggio del report e il ridisegno arrivano dopo,
    //e una riga sbiancata che li aspetta e' un istante di vuoto.
    const riga = corpoFunzione(confronti, '_dissolviRiga(payloadId) {');
    assert.match(riga, /await this\._dissolviElementi\(riga\)[\s\S]*this\._removeConfrontoRow\(payloadId\)/);

    //UXP ridisegna solo quando il ciclo degli eventi e' libero: dopo la rimozione si cede il
    //passo, altrimenti il salvataggio del report e il ridisegno la scavalcano e la riga
    //sbiancata resta a schermo finche' non hanno finito.
    assert.match(riga, /this\._removeConfrontoRow\(payloadId\);\s*\n\s*await this\._lasciaRidisegnare\(\)/);
    const attesa = corpoFunzione(confronti, '_lasciaRidisegnare() {');
    assert.match(attesa, /setTimeout\(resolve, this\.ATTESA_RIDISEGNO_MS\)/);

    //Quanto costano salvataggio e ridisegno lo dice il tracciato.
    const salva = corpoFunzione(confronti, '_saveCurrentReportAndWhitelist() {');
    assert.match(salva, /this\._tracciaScheda\("report:salvato"/);
    const ridisegna = corpoFunzione(confronti, '_refreshConfrontoReportUi() {');
    assert.match(ridisegna, /this\._tracciaScheda\("report:ridisegnato"/);

    const risolte = corpoFunzione(confronti, '_mostraSegnalazioniRisolte(piano) {');
    assert.match(risolte, /this\._rimuoviDallaVista\(elementi\)/);
    assert.match(risolte, /this\._rimuoviDallaVista\(\[riga\]\)/);
});

test('l\'intestazione del confronto non si schiaccia sulla prima riga', () => {
    //In UXP un figlio di una colonna flex senza flexShrink 0 viene schiacciato e finisce sopra
    //il vicino: l'intestazione con le due liste e i filtri si sovrapponeva al primo risultato.
    //E' la stessa regola che le righe del report chiamano "il punto importante".
    const intestazione = corpoFunzione(confronti, '_crIdentitaConfronto() {');
    assert.match(intestazione, /riga\.style\.flexShrink = "0"/);
    assert.match(intestazione, /riga\.style\.flexGrow = "0"/);
    assert.match(intestazione, /riga\.style\.flexBasis = "auto"/);
});

/* TASK-17651a1c: il Report Confronto su un documento con box copiati da un'altra area. */

test('i box con un idRec estraneo alla lista si abbinano per codice gruppo', () => {
    const applica = corpoFunzione(confronti, 'async applicaConfronto(');

    assert.match(applica, /var idRecDellaLista = reportIntegritaAvvio\.idRecDellaLista\(lista\.records, r => getIdRecFromItemRef\(r\.recordInTracciato\)\)/);
    //Una scheda sola per codice gruppo, con tutti i suoi record, anche se gli idRec copiati sono piu' d'uno.
    assert.match(applica, /if \(reportIntegritaAvvio\.idRecEstraneo\(presenza\.idRec, idRecDellaLista\)\) \{[\s\S]*?if \(!schedePerCodiceGruppo\[cgEstraneo\]\) \{[\s\S]*?schedeRefs\.push\(\{ records: candidati, perCodiceGruppo: true \}\);[\s\S]*?continue;/);
    //Il controllo sta dopo i derivati, che hanno la scheda dal server.
    assert.ok(applica.indexOf('if (presenza.idLavRec > 0) {') < applica.indexOf('reportIntegritaAvvio.idRecEstraneo(presenza.idRec'));
    assert.match(applica, /var idRecLista = DnaBox\.idLavRecDi\(schedaRef\) > 0 \? null : idRecDellaLista;/);
    assert.match(applica, /reportIntegritaAvvio\.boxDellaScheda\(candidato\.elMappa\.idRec, idRecScheda, schedaRef\.perCodiceGruppo === true, idRecLista\)/);
    assert.doesNotMatch(applica, /idRecRef !== idRecScheda/);
    assert.match(applica, /if \(schedaRef\.perCodiceGruppo === true\) \{\s*recordReport\.idRecDallaLista = idRecScheda;/);
});

//IST-670: il Reimpagina del report rifa' il box come quello della scheda ref, con l'evita traccia.
test('il Reimpagina box del report rifà il box con schedaRef.rifaiBox, senza il confronto che teneva le posizioni', () => {
    const fix = corpoFunzione(confronti, 'async _fixElemento(payloadId, payload) {');

    //il box di prima: quello della riga, altrimenti quello della mappa della pagina
    assert.match(fix, /const elementoDelBox = record\?\.elementoMappa != null \? record\.elementoMappa\s*: elementoPaginaMappa\.find\(el => el\.codiceGruppo == record\?\.codiceGruppo\);/);
    assert.match(fix, /const boxPrecedente = ReportIntegrita\.boxDellElementoMappa\(elementoDelBox\);/);
    //senza box non si rifa' niente, e l'operatore lo sa
    const senzaBox = fix.indexOf('if (boxPrecedente == null || !boxPrecedente.isValid) {');
    const rifai = fix.indexOf('var box = await schedaRef.rifaiBox(schedaRecords, boxPrecedente);');
    assert.ok(senzaBox > 0 && rifai > senzaBox, 'il box di prima si controlla prima di rifarlo');
    assert.match(fix.substring(senzaBox, rifai), /messaggioUtente\("Code CNF-99 Reimpagina box: [\s\S]*?return;/);
    //niente piu' impaginazione col confronto sul box vecchio
    assert.doesNotMatch(fix, /impaginazioneSingoloIndd\(/);
    //se rifaiBox si ferma, il motivo arriva all'operatore
    assert.match(fix, /catch \(err\) \{[\s\S]*?messaggioUtente\("Code CNF-99 Reimpagina box non riuscito: "/);
    //e il resto del Fix resta: box nuovo su InPagina, versione precedente fra i box da eliminare
    assert.ok(fix.indexOf('VersionePrecedente.boxInPaginaPer(') > rifai);
    assert.ok(fix.indexOf('this._aggiungiVersionePrecedenteTenuta(') > rifai);
});

test('il Fix di un box copiato da un\'altra area lo ritrova con l\'idRec della lista', () => {
    const fix = corpoFunzione(confronti, '_fixElemento(payloadId, payload) {');

    assert.match(fix, /const idRec = record\?\.idRecDallaLista != null \? record\.idRecDallaLista : idRecDelBox;/);
    //La riga passa al box nuovo prima della rianalisi.
    const passaggio = fix.indexOf('record.elementoMappa.idRec = record.idRecDallaLista;');
    assert.ok(passaggio > 0 && passaggio < fix.indexOf('await this._ricontrollaReferenzaDopoScheda('));
    //La versione precedente ha nel DNA l'idRec di prima.
    assert.match(fix, /this\._aggiungiVersionePrecedenteTenuta\(codiceGruppo, idRecDelBox, this\._idLavRecDelRecord\(record\)\)/);
});

//IST-648: esportando per Correggo il Plugin chiede prima se e' stato fatto il Report Integrita'.
test('l\'export Correggo chiede del Report Integrità prima di scaricare la lista, gli altri no', () => {
    const esporta = corpoFunzione(indexNew, 'async function esportaMateriale(sender)');
    const domanda = esporta.indexOf('prosegui = await ReportIntegrita.chiediReportPrimaDiCorreggo(idKitLavorazione);');
    const ramo = esporta.indexOf('if (ficoProcess.eExportCorreggo(itemTipoExport)) {');
    const scarica = esporta.indexOf('scaricaContenutoKit(idKitLavorazione');
    assert.ok(ramo > 0 && domanda > ramo && scarica > domanda, 'la domanda sta nel ramo Correggo, prima dello scaricamento');
    //Senza risposta positiva non si esporta.
    assert.match(esporta, /if \(!prosegui\) \{\s*return;\s*\}/);
    //Se la domanda si rompe l'export prosegue con l'avviso.
    assert.match(esporta, /catch \(e\) \{[\s\S]*?Code IDX-218 Report Integrità non controllato: l'esportazione prosegue/);
    //E' l'unica domanda: chiamata una volta sola in tutto il Plugin, da qui.
    assert.strictEqual(senzaCommenti(indexNew).split('chiediReportPrimaDiCorreggo(').length - 1, 1);
});

//IST-646: le caselle dei Cambiati e la fascia della selezione.
test('nei Cambiati le caselle stanno solo nella vista Segnalazioni e mai sulle versioni precedenti', () => {
    const cambiati = corpoFunzione(confronti, '_buildPanelCambiati(records) {');
    assert.match(cambiati, /const conSelezione = this\._confrontoReportState\?\.activeList !== "whitelist";/);
    assert.match(cambiati, /if \(conSelezione\) \{\s*selezionaTutte = this\._crSelezionaTutteCambiati\(\);\s*topbar\.appendChild\(selezionaTutte\);\s*fascia = this\._crBarraSelezioneCambiati\(\);/);
    assert.match(cambiati, /const conCasella = conSelezione && item\?\.versionePrecedente !== true;/);
    assert.match(cambiati, /if \(conCasella\) \{[\s\S]*?testata\.appendChild\(casella\);/);
    //La selezione tiene solo le righe disegnate, e la fascia segue la selezione.
    assert.match(cambiati, /this\._selezioneCambiati = selezioneTenuta;[\s\S]*?this\._aggiornaBarraSelezioneCambiati\(\);/);
    //Gli altri pannelli non hanno caselle.
    assert.doesNotMatch(corpoFunzione(confronti, '_buildPanelEliminati(records) {'), /_crCasellaSelezioneCambiati/);
});

test('la fascia della selezione sta fra la barra e l\'elenco, fuori dalla parte che scorre', () => {
    const cambiati = corpoFunzione(confronti, '_buildPanelCambiati(records) {');
    //IST-680: fra la fascia e l'elenco c'e' la barra delle pagine, anche lei ferma.
    assert.match(cambiati, /panel\.appendChild\(topbar\);\s*if \(fascia\) \{\s*panel\.appendChild\(fascia\);\s*\}\s*this\._aggiungiBarraPagineInCima\(panel, sfoglio\);\s*panel\.appendChild\(content\);/);
    //Nessuna fascia dentro l'elenco che scorre.
    assert.doesNotMatch(cambiati, /content\.appendChild\(fascia\)/);
});

test('la fascia ha Reimpagina, Risolvi e Whitelist con icona e testo, e Deseleziona', () => {
    const barra = corpoFunzione(confronti, '_crBarraSelezioneCambiati() {');
    assert.match(barra, /barra\.style\.display = "none";/);
    assert.match(barra, /\["fix", "Reimpagina", "Reimpagina i box selezionati", "images\/reimpaginaFix\.png"\]/);
    assert.match(barra, /\["resolve", "Risolvi", "Risolvi le segnalazioni dei box selezionati", "images\/risolviSegnalazioni\.png"\]/);
    assert.match(barra, /\["whitelist", "Whitelist", "Manda in whitelist i box selezionati", "images\/whitelist\.png"\]/);
    assert.match(barra, /this\._azioneSuSelezionati\(azione\)/);
    assert.match(barra, /deseleziona\.textContent = "Deseleziona";[\s\S]*?this\._selezionaTutteCambiati\(false\)/);
});

test('le linguette del Report non sono pulsanti nativi e il cambio di scheda ne scrive lo stile', () => {
    const linguetta = corpoFunzione(confronti, '_crTabButton(label, active = false, nomeSemplice = null) {');
    assert.match(linguetta, /document\.createElement\("div"\)/);
    assert.doesNotMatch(linguetta, /createElement\("button"\)/);
    assert.match(linguetta, /this\._stileLinguetta\(btn, active\);/);
    assert.match(confronti, /entry\.button\.classList\.toggle\("is-active", isActive\);\s*this\._stileLinguetta\(entry\.button, isActive\);/);
    //Scarica CSV e la cartella non sono piu' pulsanti nativi e prendono lo stile chiaro.
    assert.match(confronti, /btnScaricaCsv = document\.createElement\("div"\);/);
    assert.match(confronti, /btnCartellaCsv = document\.createElement\("div"\);/);
    assert.match(confronti, /this\._stilePulsanteTestata\(btnScaricaCsv\);/);
    assert.match(confronti, /this\._stilePulsanteTestata\(btnCartellaCsv, true\);/);
});

//IST-640: con i Risolti le linguette sono fino a sei, e restano su una riga: si stringono coi puntini.
test('le linguette del Report stanno su una riga e si stringono con i puntini', () => {
    const testata = corpoFunzione(confronti, '_crTabRoot() {');
    assert.match(testata, /header\.style\.flexWrap = "nowrap";/);
    assert.doesNotMatch(testata, /header\.style\.flexWrap = "wrap";/);
    assert.match(testata, /header\.style\.overflow = "hidden";/);
    const linguetta = corpoFunzione(confronti, '_crTabButton(label, active = false, nomeSemplice = null) {');
    assert.match(linguetta, /btn\.style\.whiteSpace = "nowrap";/);
    assert.match(linguetta, /btn\.style\.flex = "0 1 auto";/);
    assert.match(linguetta, /btn\.style\.minWidth = "0";/);
    assert.match(linguetta, /btn\.style\.overflow = "hidden";/);
    assert.match(linguetta, /btn\.style\.textOverflow = "ellipsis";/);
    assert.match(linguetta, /btn\.style\.padding = "6px 8px 4px 8px";/);
});

test('la barra dei Cambiati va a capo, cosi\' Seleziona tutte non esce dal pannello', () => {
    const cambiati = corpoFunzione(confronti, '_buildPanelCambiati(records) {');
    assert.match(cambiati, /const topbar = this\._crTabTopbar\(\);\s*\/\/[^\n]*\n\s*topbar\.style\.flexWrap = "wrap";/);
});

test('nella riga dei Cambiati casella, codice e pulsanti stanno sulla prima riga e le segnalazioni sotto', () => {
    const cambiati = corpoFunzione(confronti, '_buildPanelCambiati(records) {');
    //La riga e' una colonna: prima la testata, poi il corpo.
    assert.match(cambiati, /row\.style\.flexDirection = "column";/);
    assert.match(cambiati, /testata\.appendChild\(zonaCodice\);\s*testata\.appendChild\(actions\);\s*row\.appendChild\(testata\);\s*row\.appendChild\(left\);/);
    //I pulsanti non vanno a capo e non sono piu' limitati a meta' riga.
    assert.match(cambiati, /actions\.style\.flexWrap = "nowrap";/);
    assert.doesNotMatch(cambiati, /actions\.style\.flexWrap = "wrap";/);
    assert.doesNotMatch(cambiati, /actions\.style\.maxWidth = "50%";/);
    //Il codice si accorcia lui quando manca spazio.
    assert.match(cambiati, /zonaCodice\.style\.flex = "1 1 auto";\s*zonaCodice\.style\.minWidth = "0";/);
    //Le segnalazioni partono allineate al codice quando c'e' la casella.
    assert.match(cambiati, /left\.style\.paddingLeft = conCasella \? "22px" : "0";/);
});

test('la casella della riga non e\' piu\' centrata a meta\' del testo', () => {
    const casella = corpoFunzione(confronti, '_crCasellaSelezioneCambiati(record) {');
    assert.doesNotMatch(casella, /alignSelf/);
});

test('la selezione dei Cambiati scrive gli stili e non li legge, senza effetti al passaggio del mouse', () => {
    const membri = ['_buildPanelCambiati(records) {', '_stileRigaCambiati(row, { duplicato = false, selezionato = false } = {}) {',
        '_crBarraSelezioneCambiati() {', '_crPulsanteSelezione(etichetta, spiegazione, icona) {', '_crSelezionaTutteCambiati() {',
        '_aggiornaBarraSelezioneCambiati() {', '_selezionaTutteCambiati(selezionato) {', '_cambiaSelezioneCambiati(record, selezionato) {',
        '_crTabButton(label, active = false, nomeSemplice = null) {', '_stileLinguetta(linguetta, attiva) {', '_stilePulsanteTestata(pulsante, stretto = false) {'];
    membri.forEach(intestazione => {
        const corpo = corpoFunzione(confronti, intestazione);
        assert.doesNotMatch(corpo, /getComputedStyle|\.css\(|\.hide\(|\.show\(|\.toggle\(|mouseleave|mouseenter|mouseover/, intestazione);
    });
});

//IST-650: le righe che escono dai Cambiati col box in pagina restano nel report. IST-640: fra i Risolti.
test('Risolvi e il Reimpagina senza box ritrovato tengono la referenza nel report, fra i Risolti', () => {
    const risolvi = corpoFunzione(confronti, 'async _resolveSegnalazione(payloadId, payload) {');
    assert.match(risolvi, /this\._removeRecordFromArray\(state\.report\?\.\[key\], recordRisolto\);[\s\S]*?this\._mettiFraIRisolti\(recordRisolto, reportIntegritaAvvio\.COME_RISOLTA\.risolvi\);/);
    const fix = corpoFunzione(confronti, 'async _fixElemento(payloadId, payload) {');
    assert.match(fix, /if \(boxNuovo == null\) \{[\s\S]*?this\._removeRecordFromArray\([^;]*record\);[\s\S]*?this\._mettiFraIRisolti\(record, reportIntegritaAvvio\.COME_RISOLTA\.fix\);/);
    assert.match(fix, /_ricontrollaReferenzaDopoScheda\(\{[^}]*come: reportIntegritaAvvio\.COME_RISOLTA\.fix \}\)/);
    //Il box eliminato a mano invece esce dal report, e torna fra i Nuovi.
    assert.doesNotMatch(corpoFunzione(confronti, '_rimuoviRecordDalReport(record) {'), /_mettiFraIRisolti/);
    assert.doesNotMatch(confronti, /_tieniNelReportFraIGiusti/);
});

//IST-640: il ricontrollo manda fra i Risolti la riga che aveva qualcosa da dire, con come e le segnalazioni di prima.
test('il ricontrollo decide i Risolti con categoriaDopoRicontrollo e ricorda le segnalazioni di prima', () => {
    const ricontrollo = corpoFunzione(confronti, 'async _ricontrollaReferenzaDopoScheda(stato) {');
    const prima = ricontrollo.indexOf('const differenzePrima');
    const sostituzione = ricontrollo.indexOf('record.preAnalisi = preAnalisi;');
    assert.ok(prima > 0 && prima < sostituzione, 'le segnalazioni di prima si leggono prima di sostituirle');
    assert.match(ricontrollo, /reportIntegritaAvvio\.categoriaDopoRicontrollo\(categoriaAttuale, esito\.categoria\)/);
    assert.match(ricontrollo, /this\._mettiFraIRisolti\(record, stato\.come, differenzePrima\);/);
    assert.match(ricontrollo, /delete record\.risolto;/);
});

//IST-640: la scheda avvisa il report dopo i quattro interventi sui box, solo coi box riusciti.
test('la scheda avvisa il Report Integrita dopo Reimpagina e azioni sul box, da un box solo e dalla selezione multipla', () => {
    const scheda = sorgente('schedaRef.js');
    const multiplaReimpagina = corpoFunzione(scheda, 'async reimpaginaSelezioneMultipla() {');
    assert.match(multiplaReimpagina, /await me\.avvisaReportDeiBoxRifatti\(finali, "reimpaginaPagina"\);\s*me\.selezionaBoxDellaSelezioneMultipla\(finali\);/);

    //Il corpo fino alla funzione dopo: contare le parentesi si ferma su quelle dentro i testi.
    const inizioAzioni = scheda.indexOf('async azioniSulBoxSelezioneMultipla() {');
    const multiplaAzioni = scheda.substring(inizioAzioni, scheda.indexOf('cambioStrutturaleSulBox(params, dettaglio, rifai = null, saltaConfronto = false) {', inizioAzioni));
    assert.ok(inizioAzioni > 0 && multiplaAzioni.length > 0);
    assert.match(multiplaAzioni, /await me\.avvisaReportDeiBoxRifatti\(rifatti, "azioneSulBox"\);\s*me\.selezionaBoxDellaSelezioneMultipla\(finali\);/);
    //Il box che non riesce resta in finali per la selezione, ma non va al report.
    assert.match(multiplaAzioni, /if \(esito\.box != null\) \{\s*finali\.push\(esito\.box\);\s*rifatti\.push\(esito\.box\);/);
    assert.doesNotMatch(multiplaAzioni.substring(multiplaAzioni.indexOf('catch (e)')), /rifatti\.push/);

    const reimpagina = corpoFunzione(scheda, 'async applicaReimpaginazione(){');
    assert.match(reimpagina, /this\.boxReimpaginato = [^;]+;\s*await this\.avvisaReportDeiBoxRifatti\(\[this\.boxReimpaginato\], "reimpaginaPagina"\);/);

    const azione = corpoFunzione(scheda, 'salvaCambioStrutturaleDo(params, saltaConfronto = false) {');
    assert.match(azione, /Utility\.selezionaBox\(boxRimasto\);\s*\/\/[^\n]*\n\s*await me\.avvisaReportDeiBoxRifatti\(\[boxRimasto\], "azioneSulBox"\);/);
});

test('la scheda manda al report solo i box che ci sono, e non dalla scheda aperta dal report', async () => {
    const chiamate = [];
    const prima = Object.prototype.hasOwnProperty.call(global, 'ReportIntegrita') ? { valore: global.ReportIntegrita } : null;
    const erroreVero = console.error;
    console.error = () => {};
    try {
        let dalReport = false;
        global.ReportIntegrita = {
            schedaDalReportAperta: () => dalReport,
            boxSistematiFuoriDalReport: async (boxes, come) => { chiamate.push([boxes.length, come]); return boxes.length; }
        };
        const scheda = Object.create(schedaRef);
        scheda.apertaDalReport = false;
        assert.strictEqual(await scheda.avvisaReportDeiBoxRifatti([{ id: 1 }, null], 'reimpaginaPagina'), 1);
        assert.strictEqual(await scheda.avvisaReportDeiBoxRifatti([null], 'azioneSulBox'), 0);
        //La scheda aperta dal report si ricontrolla da se' alla chiusura.
        scheda.apertaDalReport = true;
        dalReport = true;
        assert.strictEqual(await scheda.avvisaReportDeiBoxRifatti([{ id: 2 }], 'azioneSulBox'), 0);
        //IST-664: aperta dalla schermata delle segnalazioni (vista controllata, ma non dal report) avvisa.
        dalReport = false;
        assert.strictEqual(await scheda.avvisaReportDeiBoxRifatti([{ id: 4 }], 'scheda'), 1);
        scheda.apertaDalReport = false;
        global.ReportIntegrita = { boxSistematiFuoriDalReport: async () => { throw new Error('report rotto'); } };
        assert.strictEqual(await scheda.avvisaReportDeiBoxRifatti([{ id: 3 }], 'azioneSulBox'), 0);
    }
    finally {
        console.error = erroreVero;
        if (prima) { global.ReportIntegrita = prima.valore; } else { delete global.ReportIntegrita; }
    }
    assert.deepStrictEqual(chiamate, [[1, 'reimpaginaPagina'], [1, 'scheda']]);
});

//IST-640: il pannello dei Risolti scrive gli stili senza leggerli. IST-666: le linguette seguono
//l'ordine di reportConteggi.ordineLinguette (Risolti dopo i Nuovi, Confronti per ultimi).
test('le linguette seguono ordineLinguette e il pannello dei Risolti non legge stili', () => {
    const compila = corpoFunzione(confronti, 'compilaReportConfronto(report, options = {}) {');
    assert.match(compila, /const panels = reportConteggi\.ordineLinguette\(correggoPanel != null\)\.map\(nome => linguette\[nome\]\);/);
    ['Cambiati', 'Eliminati', 'Nuovi', 'Risolti', 'Confronti'].forEach(nome => {
        assert.match(compila, new RegExp('\\b' + nome + ': \\{ button: '), nome);
    });
    assert.match(compila, /linguette\.Correggo = \{ button: correggoTab, panel: correggoPanel \};/);
    assert.doesNotMatch(compila, /panels\.push\(/);
    assert.match(compila, /reportConteggi\.etichettaLinguetta\("Risolti", conteggi\.risolti\)/);
    ['_buildPanelRisolti(records) {', '_crRigaRisolta(item, pagina) {'].forEach(intestazione => {
        const corpo = corpoFunzione(confronti, intestazione);
        assert.doesNotMatch(corpo, /getComputedStyle|\.css\(|\.hide\(|\.show\(|\.toggle\(|mouseleave|mouseenter|mouseover/, intestazione);
    });
    assert.match(corpoFunzione(confronti, '_crRigaRisolta(item, pagina) {'), /_onConfrontoAction\(ev, "find"\)[\s\S]*_onConfrontoAction\(ev, "info"\)/);
});
