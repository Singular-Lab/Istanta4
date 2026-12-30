/*
 * I20-1107: il revisore web di Coop come la produzione l'ha sempre visto.
 *
 * Fino a I20-997 la pagina caricava js/agenzia.js alla radice, che in tutte le installazioni era la
 * copia dello script di Edro21. Da I20-997 il server serve l'archivio del cliente montato, e per Coop
 * questo era un archivio vecchio, mai usato in produzione: etichette di Descrizione2 e Descrizione3
 * scambiate ("Tipo" sul marchio, "Brand" sul tipo) e senza molte funzioni del revisore. L'archivio
 * Coop e' tornato la copia di quello di Edro21.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

function archivio(cliente) {
    return fs.readFileSync(path.join(__dirname, "..", "..", "Istanta", "ScriptAgenzia", cliente, "agenzia.js"), "utf8").replace(/\r/g, "");
}

test("nella scheda di revisione Coop il marchio e' Brand e il tipo e' Tipo/Gusto", () => {
    const coop = archivio("coopfi");
    const inizio = coop.indexOf("    setRecord_revisioneArticolo(htmlItem) {");
    const metodo = coop.substring(inizio, coop.indexOf("\n    }\n", inizio));
    const attese = { 1: "Nome", 2: "Brand", 3: "Tipo/Gusto", 4: "Grammatura" };

    //I campi della revisione (#DescrizioneN) e quelli del tracciato (#DescrizioneNTracciato).
    const revisione = {};
    const tracciato = {};
    for (const m of metodo.matchAll(/descr([1-4])(T?)\.parent\(\)\.find\("\.form-label"\)\.text\("([^"]+)"\);/g)) {
        (m[2] === "T" ? tracciato : revisione)[m[1]] = m[3];
    }
    assert.deepStrictEqual(revisione, attese);
    assert.deepStrictEqual(tracciato, attese);
});

//TASK-e9620c69: le funzioni che Edro21 ha e Coop no, per scelta. preparaRevisioniDaSalvare svuota le descrizioni
//fatte solo di spazi e a capo al salvataggio dal revisore e dall'Archivio: l'ha chiesto Edro21, e Coop non deve
//cambiare. Ogni altra differenza fra i due archivi il test la segnala ancora.
//TASK-c4fdc17b: e le opzioni del report dell'importazione che vuole solo Edro21: la natura dello scatto, niente
//azioni dirette e niente "Salva". Nell'ordine in cui stanno nel file.
//IST-632: e il report con il tipo DIFF, l'ordine delle colonne e il CSV delle DIFF dalla vista Tutti.
//IST-614: e il campo Caratteristiche del revisore e della Scheda articolo, chiesto per il Benessity.
const SOLO_EDRO21 = ["rigaCaratteristiche", "caratteristicheInSolaLettura", "getNaturaScattoNelReport", "getImpostazioniReport", "nascondiAzioniDiretteReport", "getOpzioniImportazioneEscluse", "preparaRevisioniDaSalvare"];

//TASK-110bdfa0: le funzioni che Coop ha diverse da Edro21, o solo sue, per scelta: le colonne del report
//dell'importazione (tema e settore al posto del segmento, senza la colonna Alterazioni).
//I20-1239: e il filtro Tracciato/Promo della sincronizzazione foto, che Coop vede e Edro21 no.
//I20-1292: e i campi osservati fra le aree nel revisore: Edro21 osserva anche la meccanica, Coop no.
//IST-614: e i campi extra del revisore e della Scheda articolo, dove Edro21 ha anche Caratteristiche.
//IST-677: e le info della scheda del revisore, con i campi del tracciato Coop al posto di quelli di Edro21.
const DIVERSE_IN_COOP = ["getParametriReport", "getColonneCoreEscluseReport", "nascondiFiltroTracciatiInSyncFoto", "getCampiToCheckMismatch", "aggiungiCampiExtra", "aggiungiCampiExtraSchedaArticolo", "aggiungiCampiRevisioneArchivio"];

/// Il testo senza le funzioni che ha solo Edro21, commento di testa compreso.
function senzaLeFunzioniSoloDiEdro21(testo) {
    return senzaLeFunzioni(testo, SOLO_EDRO21);
}

/// Il testo senza le funzioni nominate, commento di testa compreso.
function senzaLeFunzioni(testo, nomi) {
    return nomi.reduce(function (risultato, nome) {
        const inizio = risultato.indexOf("\n    " + nome + "(");
        if (inizio < 0) {
            return risultato;
        }
        let inizioCommento = inizio;
        while (true) {
            const rigaPrima = risultato.lastIndexOf("\n", inizioCommento - 1);
            if (rigaPrima < 0 || !/^\s*\/\/\//.test(risultato.substring(rigaPrima + 1, inizioCommento))) {
                break;
            }
            inizioCommento = rigaPrima;
        }
        const fine = risultato.indexOf("\n    }\n", inizio) + "\n    }\n".length;
        //Anche la riga vuota che la separava dalla funzione prima.
        const primaDelCommento = risultato.substring(0, inizioCommento).replace(/\n$/, "");
        return primaDelCommento + "\n" + risultato.substring(fine);
    }, testo);
}

test("l'archivio Coop ha tutte le funzioni dello script di Edro21, tranne quelle solo di Edro21", () => {
    const funzioni = (testo) => new Set([...testo.matchAll(/^    ([A-Za-z_]+)\(/gm)].map(m => m[1]));
    const coop = funzioni(archivio("coopfi"));
    const mancanti = [...funzioni(archivio("edro21"))].filter(f => !coop.has(f));
    assert.deepStrictEqual(mancanti, SOLO_EDRO21);
});

test("l'archivio Coop e' la copia di quello di Edro21, intestazione e funzioni solo di Edro21 a parte", () => {
    //Se uno dei due cambia, il test lo dice: allinearli o separarli diventa una scelta, non una dimenticanza.
    const senzaIntestazione = (testo) => testo.replace(/^\uFEFF?(\/\/[^\n]*\n)+/, "");
    assert.strictEqual(senzaIntestazione(senzaLeFunzioni(archivio("coopfi"), DIVERSE_IN_COOP)),
        senzaIntestazione(senzaLeFunzioni(senzaLeFunzioniSoloDiEdro21(archivio("edro21")), DIVERSE_IN_COOP)));
    assert.match(archivio("coopfi"), /^\uFEFF?\/\/Coopfi\n\/\/I20-1107: copia di edro21\/agenzia\.js/);
});

test("TASK-110bdfa0: nel report dell'importazione Coop vede tema e settore, non segmento e Alterazioni", () => {
    const coop = archivio("coopfi");
    assert.match(coop, /getParametriReport\(\) \{\n        return \["tema", "settore", "reparto", "Referenza\.Ean"\];/);
    assert.match(coop, /getColonneCoreEscluseReport\(\) \{\n        return \["Alterazioni"\];/);
    //IST-532: Edro21 ha le sue colonne, senza segmento e Referenza.Ean. IST-632: con meccanica_origine.
    assert.match(archivio("edro21"), /getParametriReport\(\) \{\n        return \["Scatto\.CodiceGruppo", "tipo_volantino", "id_pop", "sezione", "reparto", "meccanica_origine"\];/);
    assert.doesNotMatch(archivio("edro21"), /getColonneCoreEscluseReport/);
});
