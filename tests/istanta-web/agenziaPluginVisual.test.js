/*
 * I20-1295: la scheda Visual della pagina Plugin Agenzia (SourceCustomPlugin.json).
 *
 * Si verificano le parti che decidono qualcosa: che il catalogo copra ogni chiave del modello di
 * Istanta, che gli schemi delle strutture corrispondano ai file veri dei clienti, che le modifiche
 * fatte dai form (condizioni, istruzioni, elementi, dizionari) cambino solo quello che devono, quando
 * si puo' salvare, l'editor delle Impostazioni del Plugin, le pagine e l'HTML che ne esce. La pagina
 * (jQuery, chiamate) non serve.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const AgenziaPluginVisual = require('../../Istanta/wwwroot/js/agenziaPluginVisual.js');

const CLIENTI = ['Coopfi', 'Edro21', 'Famila'];

function sorgente(percorso) {
    return fs.readFileSync(path.join(__dirname, '..', '..', percorso), 'utf8').replace(/^﻿/, '');
}

function configurazione(cliente) {
    return JSON.parse(sorgente('Istanta/wwwroot/external_source/' + cliente + '/SourceCustomPlugin.json'));
}

function pagina(radice) {
    const v = new AgenziaPluginVisual('x');
    v.ricomincia(radice);
    return v;
}

/// L'HTML della scheda Visual aperta sulla pagina di un'area.
function htmlDellaPagina(v, area, errori, esito) {
    v.paginaCorrente = area;
    return v.html(errori, esito);
}

/// L'attributo data-p di un punto, come lo scrive la pagina.
function attributo(percorso) {
    return 'data-p="' + AgenziaPluginVisual.esc(JSON.stringify(percorso)) + '"';
}

/// Il valore che darebbe il controllo di un punto: per una tendina il testo dell'opzione scelta.
function scegli(percorso, testoOpzione) {
    const s = AgenziaPluginVisual.schemaDelPercorso(percorso);
    const i = s.opzioni.findIndex(o => o.testo === testoOpzione);
    assert.ok(i >= 0, 'opzione ' + testoOpzione + ' non trovata');
    return AgenziaPluginVisual.valoreDalControllo(s, String(i));
}

function strutture() {
    return AgenziaPluginVisual.CATALOGO.filter(v => v.tipo === 'struttura');
}

/// Le chiavi pubbliche di AgenziaCustomPlugin, lette dal sorgente di IstantaLib: proprieta' e campi.
function chiaviDelModello() {
    const cs = sorgente('IstantaLib/IstantaLib/FicoTypes.cs');
    const inizio = cs.search(/public class AgenziaCustomPlugin\s*\r?\n/);
    const fine = cs.indexOf('public class AgenziaCustomPlugin_OutputRulesSet');
    assert.ok(inizio > 0 && fine > inizio, 'classe AgenziaCustomPlugin non trovata in FicoTypes.cs');
    const corpo = cs.substring(inizio, fine).replace(/\/\/.*$/gm, '');
    const chiavi = [];
    const re = /public\s+(?!class\b)[\w.]+(?:<[^;{}=()]*?>)?(?:\[\])?\??\s+(\w+)\s*(?:\{|=|;)/g;
    let m;
    while ((m = re.exec(corpo)) !== null) {
        chiavi.push(m[1]);
    }
    return chiavi;
}

/* ---- il catalogo ---- */

test('il catalogo ha una voce per ogni chiave del modello di Istanta, e solo quelle', () => {
    const modello = chiaviDelModello().sort();
    const catalogo = AgenziaPluginVisual.CATALOGO.map(v => v.chiave).sort();

    assert.ok(modello.length > 50, 'lette troppo poche chiavi dal modello: ' + modello.length);
    assert.deepStrictEqual(catalogo, modello);
});

test('ogni voce del catalogo ha area, nome, spiegazione e un controllo; nessuna e\' un blocco JSON', () => {
    const aree = AgenziaPluginVisual.AREE.map(a => a.id);
    const tipi = ['interruttore', 'testo', 'numero', 'scelta', 'lista', 'struttura', 'impostazioni'];

    AgenziaPluginVisual.CATALOGO.forEach(v => {
        assert.ok(aree.includes(v.area), v.chiave + ': area ' + v.area);
        assert.ok(tipi.includes(v.tipo), v.chiave + ': tipo ' + v.tipo);
        assert.ok(v.nome && v.spiegazione, v.chiave + ': nome o spiegazione mancanti');
        if (v.tipo === 'struttura') {
            assert.ok(v.schema && v.schema.t, v.chiave + ': struttura senza schema');
        }
    });
    aree.forEach(a => assert.ok(AgenziaPluginVisual.CATALOGO.some(v => v.area === a), 'area vuota: ' + a));
});

test('le voci di sincronizzazione suggerite sono quelle che il Plugin gestisce', () => {
    const utility = sorgente('plugin/utility.js');
    const blocco = utility.match(/VOCI_SINCRONIZZAZIONE:\s*\{([\s\S]*?)\n\s*\}/)[1];
    const delPlugin = [...blocco.matchAll(/^\s*(\w+)\s*:/gm)].map(m => m[1]);

    assert.deepStrictEqual(AgenziaPluginVisual.VOCI_SINCRONIZZAZIONE_PLUGIN, delPlugin);
});

//TASK-0dd7fb81: le opzioni dell'export Correggo, voci di tipo opzioneExportCorreggo.
test('le opzioni dell\'export Correggo suggerite sono quelle che il Plugin gestisce', () => {
    assert.deepStrictEqual(AgenziaPluginVisual.VOCI_OPZIONI_EXPORT_CORREGGO_PLUGIN, require('../../plugin/esportazioneCorreggo').VOCI);
});

test('le opzioni dell\'export Correggo conosciute non danno avvisi; una sconosciuta si segnala e non blocca', () => {
    const sezioni = [{
        id: 'esportazioneCorreggo', titolo: 'Esportazione Correggo', voci: [
            { id: 'intervalloPagine', tipo: 'opzioneExportCorreggo', etichetta: 'Intervallo di pagine', valore: true, modificabile: true },
            { id: 'promoAlias', tipo: 'opzioneExportCorreggo', etichetta: 'Alias della promo', valore: false, modificabile: true },
            { id: 'inventata', tipo: 'opzioneExportCorreggo', etichetta: 'Inventata', valore: false, modificabile: true }
        ]
    }];

    const esito = AgenziaPluginVisual.validaImpostazioni(sezioni);

    assert.deepStrictEqual(esito.errori, []);
    assert.deepStrictEqual(esito.avvisi.map(a => a.voce), [2]);
    assert.match(esito.avvisi[0].messaggio, /opzione dell'export Correggo «inventata»/);
});

//IST-462: il livello dei bollini di Edro21, un testo.
test('il livello dei bollini e\' una voce conosciuta e si scrive in un campo di testo', () => {
    const sezioni = [{
        id: 'esportazioneCorreggo', titolo: 'Esportazione Correggo', voci: [
            { id: 'livelloBollini', tipo: 'opzioneExportCorreggo', etichetta: 'Livello dei bollini', valore: 'bollino_correggo', modificabile: false }
        ]
    }];

    assert.deepStrictEqual(AgenziaPluginVisual.validaImpostazioni(sezioni).avvisi, []);
    assert.ok(AgenziaPluginVisual.VOCI_OPZIONI_EXPORT_CORREGGO_PLUGIN.includes('livelloBollini'));
    assert.ok(AgenziaPluginVisual.VOCI_TESTO_EXPORT_CORREGGO_PLUGIN.includes('livelloBollini'));
});

//TASK-fa294d39: la propagazione dei kit maschera non e' una voce: la decide la casella della scheda Esporta del Plugin.
//IST-611: in piu' soloPdf, acceso/spento.
test('le opzioni Correggo conosciute sono sei, nello stesso ordine del Plugin', () => {
    assert.deepStrictEqual(AgenziaPluginVisual.VOCI_OPZIONI_EXPORT_CORREGGO_PLUGIN,
        ['intervalloPagine', 'promoAlias', 'pagineNascoste', 'simboloCensura', 'livelloBollini', 'soloPdf']);
    assert.deepStrictEqual(AgenziaPluginVisual.VOCI_TESTO_EXPORT_CORREGGO_PLUGIN, ['simboloCensura', 'livelloBollini']);
});

//IST-611: la voce «Pubblica solo il PDF» di Edro21 e' conosciuta e si spunta, non si scrive.
test('soloPdf e\' una voce conosciuta, acceso/spento, senza avvisi', () => {
    const sezioni = [{
        id: 'esportazioneCorreggo', titolo: 'Esportazione Correggo', voci: [
            { id: 'soloPdf', tipo: 'opzioneExportCorreggo', etichetta: 'Pubblica solo il PDF', valore: false, modificabile: true }
        ]
    }];

    assert.deepStrictEqual(AgenziaPluginVisual.validaImpostazioni(sezioni).avvisi, []);
    assert.ok(!AgenziaPluginVisual.VOCI_TESTO_EXPORT_CORREGGO_PLUGIN.includes('soloPdf'));
});

//IST-611: il SourceCustomPlugin di Edro21 dichiara la voce, spenta e modificabile; Coop e Famila no.
test('Edro21 ha la voce soloPdf spenta e modificabile, gli altri clienti no', () => {
    const voceDi = (cliente) => {
        const cfg = JSON.parse(sorgente('Istanta/wwwroot/external_source/' + cliente + '/SourceCustomPlugin.json').replace(/^\uFEFF/, ''));
        const sezione = ((cfg.settings || {}).sezioni || []).find(x => x.id === 'esportazioneCorreggo');
        return sezione ? sezione.voci.find(v => v.id === 'soloPdf') : undefined;
    };
    assert.deepStrictEqual(voceDi('Edro21'),
        { id: 'soloPdf', tipo: 'opzioneExportCorreggo', etichetta: 'Pubblica solo il PDF', valore: false, modificabile: true });
    assert.strictEqual(voceDi('Coopfi'), undefined);
    assert.strictEqual(voceDi('Famila'), undefined);
});

test('propagazioneKitProxy ed esportaSoloPilota danno l\'avviso di opzione non gestita', () => {
    const sezioni = [{ id: 'esportazioneCorreggo', titolo: 'Esportazione Correggo', voci: [
        { id: 'propagazioneKitProxy', tipo: 'opzioneExportCorreggo', etichetta: 'Propagazione', valore: 'pilota', modificabile: true },
        { id: 'esportaSoloPilota', tipo: 'opzioneExportCorreggo', etichetta: 'Esporta solo pilota', valore: true, modificabile: true }
    ] }];
    const avvisi = AgenziaPluginVisual.validaImpostazioni(sezioni).avvisi.map(a => a.messaggio);
    assert.deepStrictEqual(avvisi, [
        "Il Plugin non gestisce l'opzione dell'export Correggo «propagazioneKitProxy»: mostrera' la voce disattivata.",
        "Il Plugin non gestisce l'opzione dell'export Correggo «esportaSoloPilota»: mostrera' la voce disattivata."]);
});

//I20-1316: le pagine nascoste e il simbolo di censura, la cui sigla e' un testo.
test('le voci delle pagine nascoste non danno avvisi, e la sigla del simbolo si scrive in un campo', () => {
    const radice = { settings: { sezioni: [{
        id: 'esportazioneCorreggo', titolo: 'Esportazione Correggo', voci: [
            { id: 'pagineNascoste', tipo: 'opzioneExportCorreggo', etichetta: 'Pagine nascoste', valore: true, modificabile: true },
            { id: 'simboloCensura', tipo: 'opzioneExportCorreggo', etichetta: 'Simbolo di censura', valore: 'CENSURA', modificabile: true }
        ]
    }] } };

    assert.deepStrictEqual(AgenziaPluginVisual.validaImpostazioni(radice.settings.sezioni).avvisi, []);
    assert.deepStrictEqual(AgenziaPluginVisual.VOCI_TESTO_EXPORT_CORREGGO_PLUGIN, require('../../plugin/esportazioneCorreggo').VOCI_TESTO);

    const html = htmlDellaPagina(pagina(radice), 'impostazioni');
    assert.match(html, /<input type="text" class="form-control form-control-sm apvVoceCampo" data-campo="valore" placeholder="Sigla del logo"[^>]*value="CENSURA">/);
    //La voce accesa/spenta resta una casella.
    assert.match(html, /<input type="checkbox" class="form-check-input apvVoceSpunta" data-campo="valore" checked>/);
    assert.ok(!/si cambia dalla scheda Source">CENSURA</.test(html), 'la sigla non e\' un valore da cambiare dalla Source');

    //Senza sigla il campo e' vuoto, anche se la voce era nata acceso/spento.
    radice.settings.sezioni[0].voci[1].valore = false;
    assert.match(htmlDellaPagina(pagina(radice), 'impostazioni'), /placeholder="Sigla del logo"[^>]*value="">/);
});

test('gli operatori delle condizioni sono quelli che il Plugin valuta, nello stesso ordine', () => {
    const middleware = sorgente('plugin/pluginMiddleware.js');
    const valutazione = middleware.substring(middleware.indexOf('valutaRegolaCondizione(itemRef, regola) {'), middleware.indexOf('getValueByPath(source, path) {'));
    const delPlugin = [...valutazione.matchAll(/case (\d): \/\/ (\w+)/g)].map(m => Number(m[1]));

    assert.deepStrictEqual(AgenziaPluginVisual.S.operatore.opzioni.map(o => o.v), delPlugin);
    assert.deepStrictEqual(AgenziaPluginVisual.S.operatore.opzioni.map(o => o.testo),
        ['è uguale a', 'è diverso da', 'contiene', 'non contiene', 'è fra', 'non è fra', 'esiste', 'non esiste']);
});

/* ---- i file veri ---- */

for (const cliente of CLIENTI) {
    test('la configurazione di ' + cliente + ' si legge e, senza modifiche, si salva identica', () => {
        const radice = configurazione(cliente);
        const v = pagina(radice);

        const esito = v.daSalvare();

        assert.deepStrictEqual(esito.errori, []);
        assert.deepStrictEqual(esito.radice, radice);
        assert.deepStrictEqual(AgenziaPluginVisual.chiaviSconosciute(radice), []);
    });

    test('gli schemi corrispondono alle strutture vere di ' + cliente + ', che risultano valide', () => {
        const radice = configurazione(cliente);

        strutture().forEach(voce => {
            assert.deepStrictEqual(AgenziaPluginVisual.nonConformi(voce.schema, radice[voce.chiave], [voce.chiave]), [], voce.chiave);
            assert.deepStrictEqual(AgenziaPluginVisual.valida({ [voce.chiave]: radice[voce.chiave] }), [], voce.chiave);
        });
    });

    test('la scheda Visual di ' + cliente + ' ha una pagina per area, con le sole sue chiavi e senza JSON', () => {
        const v = pagina(configurazione(cliente));
        // Tutte le schede aperte, cosi' si disegna ogni elemento.
        strutture().forEach(voce => {
            (Array.isArray(v.radice[voce.chiave]) ? v.radice[voce.chiave] : []).forEach((e, i) => { v.aperti[JSON.stringify([voce.chiave, i])] = true; });
        });

        AgenziaPluginVisual.AREE.forEach(a => {
            const html = htmlDellaPagina(v, a.id);
            AgenziaPluginVisual.AREE.forEach(b => assert.ok(html.includes('apvPagina' + (b.id === a.id ? ' active' : '') + '" data-area="' + b.id + '"'), a.id + ': scheda ' + b.id));
            AgenziaPluginVisual.CATALOGO.forEach(c => assert.strictEqual(html.includes('data-chiave="' + c.chiave + '"'), c.area === a.id, a.id + ': ' + c.chiave));
            assert.ok(!html.includes('apvNonPrevisto'), a.id + ': formato non previsto');
            assert.ok(!html.includes('font-monospace') && !html.includes('apvBlocco'), a.id + ': blocco JSON');
            assert.ok(!html.includes('data-area="altre"'));
        });
    });
}

test('una chiave che il file non ha compare vuota nella sua area, pronta per aggiungere', () => {
    const radice = configurazione('Famila');
    assert.strictEqual(radice.traduzioniLabelSegnalazioni, undefined);

    const html = htmlDellaPagina(pagina(radice), 'segnalazioni');
    const inizio = html.indexOf('data-chiave="traduzioniLabelSegnalazioni"');
    const pezzo = html.substring(inizio, html.indexOf('class="mb-4 apvVoce"', inizio + 10));

    assert.ok(inizio > html.indexOf('id="apvArea_segnalazioni"'));
    assert.match(pezzo, /Nessuna riga\./);
    assert.match(pezzo, /data-azione="aggiungi" data-p="\[&quot;traduzioniLabelSegnalazioni&quot;\]"/);
});

/* ---- chiavi semplici ---- */

test('spegnere un interruttore cambia solo quella chiave', () => {
    const radice = configurazione('Edro21');
    assert.strictEqual(radice.controlloNomeFileFiltri, true);
    const v = pagina(radice);

    v.modifiche.controlloNomeFileFiltri = false;
    const salvato = v.daSalvare().radice;

    const atteso = JSON.parse(JSON.stringify(radice));
    atteso.controlloNomeFileFiltri = false;
    assert.deepStrictEqual(salvato, atteso);
    assert.strictEqual(radice.controlloNomeFileFiltri, true, 'il file letto non deve cambiare');
});

test('testi, liste e scelte toccati si salvano puliti', () => {
    const v = pagina({ nomeLibreriaIndd: 'A', elementiConnessiAlleFoto: [], defaultDirectionOverflow: 1, altro: [1] });

    v.modifiche.nomeLibreriaIndd = '  Griglie_IS2  ';
    v.modifiche.elementiConnessiAlleFoto = AgenziaPluginVisual.listaDaTesto(' sy_ombra* \n\n  sy_riflesso\r\n');
    v.modifiche.defaultDirectionOverflow = 2;

    assert.deepStrictEqual(v.daSalvare().radice, {
        nomeLibreriaIndd: 'Griglie_IS2', elementiConnessiAlleFoto: ['sy_ombra*', 'sy_riflesso'], defaultDirectionOverflow: 2, altro: [1]
    });
});

test('il modo del confronto vuole un intero fra 0 e 255', () => {
    assert.deepStrictEqual(AgenziaPluginVisual.valida({ modeConfronto: 2 }), []);
    for (const sbagliato of [null, 1.5, -1, 300, NaN]) {
        assert.strictEqual(AgenziaPluginVisual.valida({ modeConfronto: sbagliato }).length, 1, String(sbagliato));
    }
});

/* ---- le condizioni ---- */

const AZIONE_SDB = ['cambiStrutturali', 0];
const REGOLA_SDB = AZIONE_SDB.concat(['Condizione', 0, 'Regole', 0]);

test('la condizione di un\'azione sul box si legge come campo, operatore e valore', () => {
    const radice = configurazione('Edro21');
    assert.strictEqual(radice.cambiStrutturali[0].Titolo, 'Forza format SDB');
    const v = pagina(radice);
    v.aperti[JSON.stringify(AZIONE_SDB)] = true;

    const html = htmlDellaPagina(v, 'impaginazione');

    assert.match(html, /<summary[^>]*><span class="me-auto">Forza format SDB<\/span>/);
    assert.match(html, /Tutte queste condizioni devono essere vere\./);
    assert.ok(html.includes(attributo(REGOLA_SDB.concat(['Campo'])) + ' value="distintivita"'));
    assert.ok(new RegExp(attributo(REGOLA_SDB.concat(['Operatore'])).replace(/[[\]]/g, '\\$&') + '>[\\s\\S]*?<option value="3" selected>non contiene</option>').test(html));
    assert.ok(html.includes(attributo(REGOLA_SDB.concat(['Value'])) + ' value="benessere"'));
});

test('cambiare l\'operatore di una condizione cambia solo quello', () => {
    const radice = configurazione('Edro21');
    const v = pagina(radice);

    v.imposta(REGOLA_SDB.concat(['Operatore']), scegli(REGOLA_SDB.concat(['Operatore']), 'contiene'));
    const salvato = v.daSalvare().radice;

    const atteso = JSON.parse(JSON.stringify(radice));
    atteso.cambiStrutturali[0].Condizione[0].Regole[0].Operatore = 2;
    assert.deepStrictEqual(salvato, atteso);
});

test('con "esiste" e "non esiste" la condizione non chiede il valore', () => {
    const v = pagina(configurazione('Edro21'));
    v.aperti[JSON.stringify(AZIONE_SDB)] = true;

    v.imposta(REGOLA_SDB.concat(['Operatore']), scegli(REGOLA_SDB.concat(['Operatore']), 'esiste'));
    const html = htmlDellaPagina(v, 'impaginazione');

    assert.ok(!html.includes(attributo(REGOLA_SDB.concat(['Value']))));
    assert.ok(html.includes(attributo(REGOLA_SDB.concat(['Campo']))));
});

test('condizioni e gruppi si aggiungono e si tolgono, con Id e livello giusti', () => {
    const v = pagina(configurazione('Edro21'));
    const condizione = AZIONE_SDB.concat(['Condizione']);

    v.azione('aggiungiRegola', condizione.concat([0, 'Regole']));
    v.azione('aggiungi', condizione.concat([0, 'RegoleAnnidate']));
    v.azione('aggiungi', condizione);
    const blocchi = AgenziaPluginVisual.leggi(v.modifiche, condizione);

    assert.deepStrictEqual(blocchi[0].Regole[2], { isBox: false, Campo: '', Operatore: 0, Value: '' });
    assert.deepStrictEqual(blocchi[0].RegoleAnnidate, [{ Id: 1, Deepness: 1, Regole: [{ isBox: false, Campo: '', Operatore: 0, Value: '' }], RegoleAnnidate: [] }]);
    assert.deepStrictEqual(blocchi[1], { Id: 2, Deepness: 0, Regole: [{ isBox: false, Campo: '', Operatore: 0, Value: '' }], RegoleAnnidate: [] });

    v.azione('rimuovi', condizione.concat([0, 'Regole', 0]));
    v.azione('rimuovi', condizione.concat([1]));
    assert.strictEqual(blocchi.length, 1);
    assert.strictEqual(blocchi[0].Regole.length, 2);
    assert.strictEqual(blocchi[0].Regole[0].Campo, 'sezione');
});

test('una condizione senza campo ferma il salvataggio e apre la pagina giusta', () => {
    const v = pagina(configurazione('Edro21'));
    v.azione('aggiungiRegola', AZIONE_SDB.concat(['Condizione', 0, 'Regole']));

    const esito = v.daSalvare();

    assert.strictEqual(esito.radice, null);
    assert.deepStrictEqual(esito.errori.map(e => e.chiave), ['cambiStrutturali']);
    assert.match(esito.errori[0].messaggio, /Forza format SDB › gruppo di condizioni 1 › condizione 3: manca campo\./);
    v.mostraErrori(esito);
    assert.strictEqual(v.paginaCorrente, 'impaginazione');
    assert.match(v.html(esito.errori), /data-area="impaginazione"[^>]*>Impaginazione<span class="apvSegnoModifica[^"]*"[^>]*display:inline;[^>]*>●<\/span><span class="apvSegnoErrore/);
});

/* ---- istruzioni, elementi, valori fissi ---- */

test('l\'operazione di un\'istruzione si sceglie per nome e si salva come numero', () => {
    const v = pagina(configurazione('Edro21'));
    const operazione = AZIONE_SDB.concat(['Istruzioni', 0, 'Operazione']);
    assert.strictEqual(AgenziaPluginVisual.leggi(v.radice, operazione), 1);

    v.imposta(operazione, scegli(operazione, 'Aggiungi alla lista'));

    assert.strictEqual(v.daSalvare().radice.cambiStrutturali[0].Istruzioni[0].Operazione, 3);
});

test('un\'azione sul box nuova ha il primo Id libero e si apre', () => {
    const radice = configurazione('Edro21');
    const v = pagina(radice);
    const massimo = Math.max(...radice.cambiStrutturali.map(c => c.Id));

    v.azione('aggiungi', ['cambiStrutturali']);
    const nuova = v.modifiche.cambiStrutturali[radice.cambiStrutturali.length];

    assert.strictEqual(nuova.Id, massimo + 1);
    assert.strictEqual(nuova.Locked, true);
    assert.strictEqual(nuova.Confronto, true);
    assert.deepStrictEqual(nuova.Condizione, []);
    assert.strictEqual(v.aperti[JSON.stringify(['cambiStrutturali', radice.cambiStrutturali.length])], true);
});

test('le regole si spostano e si tolgono, e l\'ordine nuovo si salva', () => {
    const regola = (d) => ({ disattivato: d, setRegole: [] });
    const v = pagina({ disattivazioneRefRules: [regola('plugin'), regola('entrambi'), regola('revisore')] });

    v.azione('su', ['disattivazioneRefRules', 1]);
    v.azione('su', ['disattivazioneRefRules', 0]);        // gia' in cima: non cambia niente
    v.azione('giu', ['disattivazioneRefRules', 2]);       // gia' in fondo: non cambia niente
    v.azione('rimuovi', ['disattivazioneRefRules', 2]);

    assert.deepStrictEqual(v.daSalvare().radice.disattivazioneRefRules.map(r => r.disattivato), ['entrambi', 'plugin']);
});

test('i valori fissi si salvano nella forma del file: testo per la disattivazione, numero per l\'adattamento', () => {
    const v = pagina(configurazione('Edro21'));

    v.imposta(['disattivazioneRefRules', 0, 'disattivato'], scegli(['disattivazioneRefRules', 0, 'disattivato'], 'Plugin'));
    v.imposta(['fitTypeLogos', 0, 'tipoFit'], scegli(['fitTypeLogos', 0, 'tipoFit'], 'Riempi proporzionale'));
    const salvato = v.daSalvare().radice;

    assert.strictEqual(salvato.disattivazioneRefRules[0].disattivato, 'plugin');
    assert.strictEqual(salvato.fitTypeLogos[0].tipoFit, 3);
    assert.strictEqual(scegli(['fitTypeLogos', 0, 'tipoFit'], 'Nessun adattamento'), null);
});

test('i campi che lo schema non conosce restano nell\'elemento', () => {
    const v = pagina({ regoleLibrerie: [{ ordine: 1, nomeLibreria: ['A'], futuro: { x: 1 } }] });

    v.imposta(['regoleLibrerie', 0, 'ordine'], AgenziaPluginVisual.valoreDalControllo({ t: 'numero' }, '4'));
    v.imposta(['regoleLibrerie', 0, 'nomeLibreria'], AgenziaPluginVisual.valoreDalControllo({ t: 'listaTesti' }, 'A\n B '));

    assert.deepStrictEqual(v.daSalvare().radice.regoleLibrerie, [{ ordine: 4, nomeLibreria: ['A', 'B'], futuro: { x: 1 } }]);
});

//TASK-ca393f2c: le etichette delle regole delle librerie e il canale della grafica si vedono e si salvano.
test('etichette delle librerie e canale della grafica si modificano dalla pagina', () => {
    const v = pagina({ regoleLibrerie: [{ ordine: 1, nomeLibreria: ['A'] }], canaliGrafica: [{ etichetta: 'CAT EV', canale: 'SC' }] });

    v.imposta(['regoleLibrerie', 0, 'etichette'], AgenziaPluginVisual.valoreDalControllo({ t: 'listaTesti' }, ' CAT EV \n'));
    v.imposta(['canaliGrafica', 0, 'canale'], 'SS');

    const salvato = v.daSalvare().radice;
    assert.deepStrictEqual(salvato.regoleLibrerie, [{ ordine: 1, nomeLibreria: ['A'], etichette: ['CAT EV'] }]);
    assert.deepStrictEqual(salvato.canaliGrafica, [{ etichetta: 'CAT EV', canale: 'SS' }]);
    assert.ok(AgenziaPluginVisual.CATALOGO.some(c => c.chiave === 'canaliGrafica'));
});

test('un numero svuotato in una struttura ferma il salvataggio', () => {
    const v = pagina(configurazione('Coopfi'));

    v.imposta(['colonneTracciato', 0, 'percColonna'], AgenziaPluginVisual.valoreDalControllo({ t: 'numero' }, ''));
    const esito = v.daSalvare();

    assert.strictEqual(esito.radice, null);
    assert.match(esito.errori[0].messaggio, /Colonne del tracciato › riga 1: manca larghezza %\./);
});

test('le info rapide si modificano come righe e una riga senza chiave ferma il salvataggio', () => {
    const v = pagina({ infoRapide: [{ label: 'Reparto', keyInRecordInTracciato: 'reparto', extra: 7 }] });

    v.imposta(['infoRapide', 0, 'label'], 'Reparto merce');
    v.azione('aggiungi', ['infoRapide']);
    assert.match(v.daSalvare().errori[0].messaggio, /Info rapide › riga 2: manca chiave nel record\./);

    v.imposta(['infoRapide', 1, 'keyInRecordInTracciato'], 'tema');
    assert.deepStrictEqual(v.daSalvare().radice.infoRapide, [
        { label: 'Reparto merce', keyInRecordInTracciato: 'reparto', extra: 7 },
        { label: '', keyInRecordInTracciato: 'tema' }
    ]);
});

test('un oggetto non impostato si imposta vuoto, con i suoi elenchi', () => {
    const radice = configurazione('Coopfi');
    assert.strictEqual(radice.suffissiLavorazioneRules, null);
    const v = pagina(radice);

    assert.match(htmlDellaPagina(v, 'impaginazione'), /data-azione="imposta" data-p="\[&quot;suffissiLavorazioneRules&quot;\]"/);
    v.azione('imposta', ['suffissiLavorazioneRules']);

    assert.deepStrictEqual(v.daSalvare().radice.suffissiLavorazioneRules, { contextKeys: [], rules: [], defaultValue: '' });
    assert.strictEqual(v.daSalvare().radice.declinazioneMeccanicaRules, null);
});

/* ---- dizionari e proprieta' libere ---- */

test('i contenitori del noRender si rinominano, si aggiungono e si tolgono mantenendo l\'ordine', () => {
    const v = pagina({ contenitoriNoRender: { txt_sconto: 'box_sconto', txt_punti: 'box_punti' } });

    assert.strictEqual(v.rinominaVoce(['contenitoriNoRender'], 'txt_sconto', ' txt_sconto2 '), null);
    assert.match(v.rinominaVoce(['contenitoriNoRender'], 'txt_punti', 'txt_sconto2'), /c'e' gia'/);
    assert.match(v.rinominaVoce(['contenitoriNoRender'], 'txt_punti', '  '), /vuoto/);
    v.azione('aggiungiVoce', ['contenitoriNoRender']);
    v.imposta(['contenitoriNoRender', 'nuovo1'], 'box_nuovo');
    v.azione('rimuoviVoce', ['contenitoriNoRender', 'txt_punti']);

    const salvato = v.daSalvare().radice.contenitoriNoRender;
    assert.deepStrictEqual(salvato, { txt_sconto2: 'box_sconto', nuovo1: 'box_nuovo' });
    assert.deepStrictEqual(Object.keys(salvato), ['txt_sconto2', 'nuovo1']);
});

test('i campi dei contenitori sono elenchi di nomi', () => {
    const v = pagina(configurazione('Edro21'));
    const campi = ['campiDeiContenitori', 'Range_Punti_2'];

    v.imposta(campi, AgenziaPluginVisual.valoreDalControllo(AgenziaPluginVisual.schemaDelPercorso(campi), 'range2\npunti2'));

    assert.deepStrictEqual(v.daSalvare().radice.campiDeiContenitori.Range_Punti_2, ['range2', 'punti2']);
});

test('TASK-35df25ed: gli stili equivalenti sono uno stile e l\'elenco dei suoi equivalenti, nell\'area revisione', () => {
    const voce = AgenziaPluginVisual.CATALOGO.find(c => c.chiave === 'stiliEquivalenti');
    assert.ok(voce, 'stiliEquivalenti non e\' nel catalogo');
    assert.strictEqual(voce.area, 'revisione');

    const v = pagina(configurazione('Edro21'));
    const equivalenti = ['stiliEquivalenti', 0, 'equivalenti'];
    assert.strictEqual(v.daSalvare().radice.stiliEquivalenti[0].stile, 'DICITURA_Rep');

    v.imposta(equivalenti, AgenziaPluginVisual.valoreDalControllo(AgenziaPluginVisual.schemaDelPercorso(equivalenti), '27_DIC_Rep\n 28_DIC_Rep '));

    assert.deepStrictEqual(v.daSalvare().radice.stiliEquivalenti[0], { stile: 'DICITURA_Rep', equivalenti: ['27_DIC_Rep', '28_DIC_Rep'] });
});

test('le macro dell\'impaginazione sono proprieta\' con nome, tipo e valore', () => {
    const v = pagina(configurazione('Edro21'));
    const macro = ['policyImpaginazioneMechanism', 0, 'macro', 0];
    v.aperti[JSON.stringify(['policyImpaginazioneMechanism', 0])] = true;
    v.aperti[JSON.stringify(macro)] = true;

    const html = htmlDellaPagina(v, 'impaginazione');
    assert.ok(html.includes('data-k="azione" value="azione"'));
    assert.ok(html.includes(attributo(macro.concat(['azione'])) + ' value="clippingPath"'));
    assert.ok(new RegExp('class="form-select form-select-sm apvTipoProprieta" ' + attributo(macro.concat(['tolerance'])).replace(/[[\]]/g, '\\$&') + '><option value="testo">Testo</option><option value="numero" selected>').test(html));

    v.cambiaTipoProprieta(macro.concat(['threshold']), 'testo');
    v.imposta(macro.concat(['valore']), false);
    assert.strictEqual(v.rinominaVoce(macro, 'tolerance', 'tolleranza'), null);

    assert.deepStrictEqual(v.daSalvare().radice.policyImpaginazioneMechanism[0].macro[0],
        { azione: 'clippingPath', valore: false, tolleranza: 0, threshold: '1' });
});

/* ---- forme non previste ---- */

test('un valore con una forma non prevista non si modifica dal Visual e resta com\'era', () => {
    const radice = { grandezzeBox: [1, 2], loghiConTesto: [{ sigla: 'A', keyInRecordInTracciato: { x: 1 } }] };
    const v = pagina(radice);

    assert.match(htmlDellaPagina(v, 'revisione'), /Formato non previsto: si modifica dalla scheda Source\./);
    assert.match(htmlDellaPagina(v, 'foto'), /apvNonPrevisto/);
    assert.deepStrictEqual(AgenziaPluginVisual.nonConformi(AgenziaPluginVisual.S.loghiConTesto, radice.loghiConTesto, ['loghiConTesto']),
        [['loghiConTesto', 0, 'keyInRecordInTracciato']]);
    assert.deepStrictEqual(v.daSalvare().radice, radice);
});

/* ---- le Impostazioni del Plugin ---- */

test('accendere una voce delle impostazioni cambia solo quel valore', () => {
    const radice = configurazione('Coopfi');
    const v = pagina(radice);
    const filtri = v.sezioni[0].voci.find(x => x.id === 'filtri');
    assert.strictEqual(filtri.valore, false);

    filtri.valore = true;
    v.impostazioniToccate = true;
    const salvato = v.daSalvare().radice;

    const atteso = JSON.parse(JSON.stringify(radice));
    atteso.settings.sezioni[0].voci.find(x => x.id === 'filtri').valore = true;
    assert.deepStrictEqual(salvato, atteso);
    assert.strictEqual(radice.settings.sezioni[0].voci.find(x => x.id === 'filtri').valore, false);
});

test('una voce aggiunta finisce nella sua sezione, e i campi che la vista non mostra restano', () => {
    const v = pagina({ settings: { versione: 2, sezioni: [{ id: 'sincronizzazioni', titolo: 'Sincronizzazioni', ordine: 3,
        voci: [{ id: 'filtri', tipo: 'sincronizzazione', etichetta: 'Filtri', valore: false, modificabile: true, colore: 'blu' }] }] } });

    v.sezioni[0].voci[0].etichetta = 'Filtri del menabò';
    const nuova = AgenziaPluginVisual.nuovaVoce();
    nuova.id = ' conteggio ';
    nuova.etichetta = 'Conteggio';
    v.sezioni[0].voci.push(nuova);
    v.impostazioniToccate = true;

    assert.deepStrictEqual(v.daSalvare().radice.settings, { versione: 2, sezioni: [{ id: 'sincronizzazioni', titolo: 'Sincronizzazioni', ordine: 3, voci: [
        { id: 'filtri', tipo: 'sincronizzazione', etichetta: 'Filtri del menabò', valore: false, modificabile: true, colore: 'blu' },
        { id: 'conteggio', tipo: 'sincronizzazione', etichetta: 'Conteggio', valore: false, modificabile: true }
    ] }] });
});

test('tolte tutte le sezioni, settings diventa nullo come per un cliente senza impostazioni', () => {
    const v = pagina(configurazione('Famila'));
    v.sezioni.splice(0, v.sezioni.length);
    v.impostazioniToccate = true;

    assert.strictEqual(v.daSalvare().radice.settings, null);
    assert.match(htmlDellaPagina(v, 'impostazioni'), /apvSenzaImpostazioni/);
});

test('un cliente senza settings non la riceve se le impostazioni non si toccano', () => {
    //IST-462: Edro21 ora ha la sezione Esportazione Correggo; il caso resta quello di un file salvato con "settings": null.
    const radice = configurazione('Edro21');
    radice.settings = null;
    const v = pagina(radice);
    v.modifiche.mostraEtichettaVeicolata = false;

    //TASK-c228b38b: il file di Edro21, salvato da Istanta, ha gia' "settings": null; l'editor non ne crea una.
    assert.ok(v.daSalvare().radice.settings == null);
});

test('sezione o voce senza identificativo, o ripetuta, fermano il salvataggio', () => {
    const v = pagina({ settings: { sezioni: [
        { id: 's', voci: [{ id: 'filtri', tipo: 'sincronizzazione' }, { id: 'filtri ', tipo: 'sincronizzazione' }, { id: '', tipo: 'sincronizzazione' }] },
        { id: ' s', voci: [] },
        { id: '', voci: [] }
    ] } });
    v.impostazioniToccate = true;

    const esito = v.daSalvare();

    assert.strictEqual(esito.radice, null);
    assert.deepStrictEqual(esito.errori.map(e => e.chiave), ['settings']);
    assert.deepStrictEqual(esito.esitoImpostazioni.errori.map(e => [e.sezione, e.voce]), [[0, 1], [0, 2], [1, null], [2, null]]);
    v.mostraErrori(esito);
    assert.strictEqual(v.paginaCorrente, 'impostazioni');
    assert.match(v.html(esito.errori, esito.esitoImpostazioni), /La voce «filtri» c'e' gia'/);
});

test('una voce che il Plugin non gestisce e\' un avviso, non un errore', () => {
    const v = pagina({ settings: { sezioni: [{ id: 's', voci: [
        { id: 'colori', tipo: 'sincronizzazione', valore: false },
        { id: 'tema', tipo: 'scelta', valore: 'blu' }
    ] }] } });
    v.impostazioniToccate = true;

    const esito = v.daSalvare();

    assert.deepStrictEqual(esito.errori, []);
    assert.strictEqual(esito.esitoImpostazioni.avvisi.length, 2);
    const html = htmlDellaPagina(v, 'impostazioni');
    assert.match(html, /non gestisce la sincronizzazione «colori»/);
    assert.match(html, /non gestisce il tipo «scelta»/);
    //Un valore non acceso/spento non diventa una casella: si mostra e si cambia dalla Source.
    assert.match(html, /title="Valore non acceso\/spento: si cambia dalla scheda Source">blu</);
});

test('una voce appena aggiunta non mostra errori finche\' non si salva', () => {
    const v = pagina({ settings: { sezioni: [{ id: 's', voci: [] }] } });
    v.sezioni[0].voci.push(AgenziaPluginVisual.nuovaVoce());

    assert.ok(!/non ha l'identificativo/.test(htmlDellaPagina(v, 'impostazioni')));
});

/* ---- le pagine ---- */

test('all\'apertura si vede la prima pagina', () => {
    const html = pagina(configurazione('Coopfi')).html();

    assert.match(html, /apvPagina active" data-area="filtri"/);
    assert.ok(html.includes('data-chiave="campiFiltro"'));
    assert.ok(!html.includes('data-chiave="cambiStrutturali"'));
});

test('le modifiche restano cambiando pagina, e la scheda della pagina modificata ha il segno', () => {
    const v = pagina(configurazione('Edro21'));

    htmlDellaPagina(v, 'filtri');
    v.modifiche.controlloNomeFileFiltri = false;
    htmlDellaPagina(v, 'foto');
    v.imposta(['loghiConTesto', 0, 'sigla'], 'NUOVA');
    const html = htmlDellaPagina(v, 'impaginazione');

    function segno(area) {
        return html.match(new RegExp('data-area="' + area + '"[^>]*>[^<]*<span class="apvSegnoModifica[^"]*"[^>]*display:(\\w+)'))[1];
    }
    assert.strictEqual(segno('filtri'), 'inline');
    assert.strictEqual(segno('foto'), 'inline');
    assert.strictEqual(segno('impaginazione'), 'none');

    const salvato = v.daSalvare().radice;
    assert.strictEqual(salvato.controlloNomeFileFiltri, false);
    assert.strictEqual(salvato.loghiConTesto[0].sigla, 'NUOVA');
    assert.match(htmlDellaPagina(v, 'filtri'), /id="apv_controlloNomeFileFiltri">/);
});

test('una pagina che non c\'e\' piu\' lascia il posto alla prima', () => {
    const v = pagina({ chiaveInventata: 1 });
    v.paginaCorrente = 'altre';
    v.ricomincia({});

    assert.strictEqual(v.paginaDaMostrare(), 'filtri');
});

test('la prima area con errori segue l\'ordine delle schede', () => {
    assert.strictEqual(AgenziaPluginVisual.primaAreaConErrori([{ chiave: 'settings' }, { chiave: 'modeConfronto' }, { chiave: 'cambiStrutturali' }]), 'impaginazione');
    assert.strictEqual(AgenziaPluginVisual.primaAreaConErrori([]), null);
});

/* ---- l'HTML ---- */

test('i controlli seguono il tipo della chiave', () => {
    const v = pagina(configurazione('Edro21'));
    function pezzo(chiave) {
        const html = htmlDellaPagina(v, AgenziaPluginVisual.areaDellaChiave(chiave));
        const i = html.indexOf('data-chiave="' + chiave + '"');
        const fine = html.indexOf('class="mb-4 apvVoce"', i + 10);
        return html.substring(i, fine < 0 ? html.length : fine);
    }

    assert.match(pezzo('controlloNomeFileFiltri'), /apvInterruttore" type="checkbox" role="switch" id="apv_controlloNomeFileFiltri" checked/);
    assert.match(pezzo('nomeLibreriaIndd'), /apvTesto" id="apv_nomeLibreriaIndd" value="Griglie_IS2_EDRO"/);
    assert.match(pezzo('defaultDirectionOverflow'), /<option value="2" selected>Orizzontale<\/option>/);
    assert.match(pezzo('elementiConnessiAlleFoto'), /<textarea class="form-control form-control-sm apvLista"/);
    assert.match(pezzo('infoRapide'), /Chiave nel record/);
    assert.strictEqual((pezzo('cambiStrutturali').match(/<details class="apvElemento/g) || []).length, 11);
    assert.match(pezzo('regoleLibrerie'), /<span class="me-auto">\d+\. Griglie/);
    assert.match(pezzo('modeConfronto'), /type="number"/);
    assert.match(pezzo('contenitoriNoRender') + pezzo('campiDeiContenitori'), /data-k="Range_Punti_2"/);
});

test('le spunte mostrano i tipi di lavorazione scelti', () => {
    const v = pagina({ campiSoggettiAOverflow: [{ label: 'descrizione', h: 'top', w: '', amountH: 3, amountW: 3, tipiLavorazione: [2] }] });
    v.aperti[JSON.stringify(['campiSoggettiAOverflow', 0])] = true;

    const html = htmlDellaPagina(v, 'impaginazione');
    const p = attributo(['campiSoggettiAOverflow', 0, 'tipiLavorazione']);

    assert.ok(html.includes('data-i="0" ' + p + '> Volantino'));
    assert.ok(html.includes('data-i="1" ' + p + ' checked> PoP'));
});

test('i testi del file passano dall\'escape', () => {
    const v = pagina({
        nomeFotoPrimaria: '"><script>x</script>',
        cambiStrutturali: [{ Titolo: '<img onerror=x>', Condizione: [{ Id: 1, Deepness: 0, Regole: [{ Campo: '"x', Operatore: 0, Value: '<b>' }], RegoleAnnidate: [] }] }],
        settings: { sezioni: [{ id: '<b>', voci: [] }] }
    });
    v.aperti[JSON.stringify(['cambiStrutturali', 0])] = true;
    const html = htmlDellaPagina(v, 'foto') + htmlDellaPagina(v, 'impostazioni') + htmlDellaPagina(v, 'impaginazione');

    assert.ok(!html.includes('<script>x') && !html.includes('<img onerror') && !html.includes('value="<b>"'));
    assert.ok(html.includes('&quot;&gt;&lt;script&gt;x&lt;/script&gt;'));
    assert.ok(html.includes('&lt;img onerror=x&gt;'));
    assert.ok(html.includes('value="&lt;b&gt;"'));
});

test('le chiavi che Istanta non conosce compaiono a parte, con l\'avviso e senza il loro contenuto', () => {
    const v = pagina({ chiaveInventata: { segreto: 'valore-interno' } });

    assert.deepStrictEqual(AgenziaPluginVisual.chiaviSconosciute({ chiaveInventata: 1, settings: null }), ['chiaveInventata']);
    assert.match(htmlDellaPagina(v, 'filtri'), /apvPagina" data-area="altre">Altre chiavi/);
    assert.ok(!htmlDellaPagina(v, 'filtri').includes('id="apvArea_altre"'));
    const altre = htmlDellaPagina(v, 'altre');
    assert.match(altre, /id="apvArea_altre"/);
    assert.match(altre, /non le conserva/);
    assert.match(altre, /<code>chiaveInventata<\/code>/);
    assert.ok(!altre.includes('valore-interno'));
});

/* ---- le chiavi complesse in sezioni chiuse ---- */

/// Il tag di apertura della sezione di una chiave complessa.
function sezione(html, chiave) {
    const m = html.match(new RegExp('<details class="apvSezioneChiave[^"]*" data-sezione-chiave="' + chiave + '"( open)?><summary[^>]*>([\\s\\S]*?)</summary>'));
    assert.ok(m, 'sezione ' + chiave + ' non trovata');
    return { aperta: m[1] === ' open', titolo: m[2] };
}

test('all\'apertura le chiavi complesse sono sezioni chiuse, con nome, chiave e riassunto nel titolo', () => {
    const edro = pagina(configurazione('Edro21'));
    const coop = pagina(configurazione('Coopfi'));

    const azioni = sezione(htmlDellaPagina(edro, 'impaginazione'), 'cambiStrutturali');
    assert.strictEqual(azioni.aperta, false);
    assert.match(azioni.titolo, /Azioni sul box \(cambi strutturali\)<\/span> <code[^>]*>cambiStrutturali<\/code> <span class="text-muted apvRiassunto">\(11 elementi\)<\/span>/);
    assert.match(azioni.titolo, /Le azioni sul box offerte dal Plugin/);

    assert.match(sezione(htmlDellaPagina(coop, 'impaginazione'), 'suffissiLavorazioneRules').titolo, /\(non impostato\)/);
    assert.match(sezione(htmlDellaPagina(edro, 'revisione'), 'grandezzeBox').titolo, /\(impostato\)/);
    assert.match(sezione(htmlDellaPagina(edro, 'segnalazioni'), 'campiDeiContenitori').titolo, /\(7 righe\)/);
    assert.match(sezione(htmlDellaPagina(coop, 'impostazioni'), 'settings').titolo, /\(2 sezioni\)/);
    assert.match(sezione(htmlDellaPagina(edro, 'impostazioni'), 'settings').titolo, /\(1 sezione\)/);
    const senzaSettings = configurazione('Edro21');
    senzaSettings.settings = null;
    assert.match(sezione(htmlDellaPagina(pagina(senzaSettings), 'impostazioni'), 'settings').titolo, /\(nessuna sezione\)/);
});

test('ogni chiave complessa, e solo quelle, ha la sua sezione', () => {
    const v = pagina(configurazione('Edro21'));

    AgenziaPluginVisual.AREE.forEach(a => {
        const html = htmlDellaPagina(v, a.id);
        AgenziaPluginVisual.CATALOGO.filter(c => c.area === a.id).forEach(c => {
            const complessa = c.tipo === 'struttura' || c.tipo === 'impostazioni';
            assert.strictEqual(html.includes('data-sezione-chiave="' + c.chiave + '"'), complessa, c.chiave);
        });
    });
    // Le chiavi semplici restano visibili: l'interruttore non sta in nessuna sezione.
    const filtri = htmlDellaPagina(v, 'filtri');
    const interruttore = filtri.indexOf('id="apv_controlloNomeFileFiltri"');
    assert.ok(filtri.lastIndexOf('<details', interruttore) < filtri.lastIndexOf('</details>', interruttore));
});

test('una sezione aperta resta aperta dopo un\'aggiunta, e dice che e\' modificata', () => {
    const v = pagina(configurazione('Edro21'));
    v.aperti['sezione:loghiConTesto'] = true;

    v.azione('aggiungi', ['loghiConTesto']);
    const loghi = sezione(htmlDellaPagina(v, 'foto'), 'loghiConTesto');

    assert.strictEqual(loghi.aperta, true);
    assert.match(loghi.titolo, /\(modificato\)/);
    assert.strictEqual(sezione(htmlDellaPagina(v, 'foto'), 'regoleEsclusioneCambioFoto').aperta, false);
});

test('dopo un Salva fallito la sezione con l\'errore si apre da sola', () => {
    const v = pagina(configurazione('Edro21'));
    v.azione('aggiungiRegola', AZIONE_SDB.concat(['Condizione', 0, 'Regole']));

    const esito = v.daSalvare();
    v.mostraErrori(esito);
    const html = v.html(esito.errori);

    assert.strictEqual(sezione(html, 'cambiStrutturali').aperta, true);
    assert.strictEqual(sezione(html, 'regoleLibrerie').aperta, false);
});
