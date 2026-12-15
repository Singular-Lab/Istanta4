/*
 * TASK-bd956007: nella tendina degli operatori delle regole (Etichette e CssFramework) le voci "<" e
 * "<=" avevano il valore ">=": scegliendole si salvava ">=", e riaprendo una regola con "<" o "<="
 * la tendina restava vuota.
 *
 * Qui si esegue il vero appendiOperatoriOptions di ciascuna pagina con una tendina finta che
 * raccoglie le voci, e si controlla che ogni voce salvi l'operatore che mostra. Per il salvataggio,
 * che gira solo nella pagina, si controlla il sorgente nel punto in cui decide se tenere la regola.
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const PAGINE = ['etichette.js', 'frameworkCss.js'];

function sorgente(file) {
    return fs.readFileSync(path.join(__dirname, '..', '..', 'Istanta', 'wwwroot', 'js', file), 'utf8');
}

//Il corpo di un membro, isolato contando le graffe a partire dalla sua intestazione.
function corpoMembro(testo, intestazione) {
    const inizio = testo.indexOf(intestazione);
    assert.notStrictEqual(inizio, -1, `${intestazione} non trovata: il test va aggiornato`);

    let livello = 0;
    let aperta = false;
    for (let i = inizio; i < testo.length; i++) {
        if (testo[i] === '{') { livello++; aperta = true; }
        else if (testo[i] === '}') { livello--; }
        if (aperta && livello === 0) {
            return testo.substring(inizio + intestazione.length, i + 1);
        }
    }
    assert.fail(`${intestazione}: corpo non chiuso`);
}

//Le voci della tendina come { valore, etichetta }, dal vero appendiOperatoriOptions della pagina.
function vociOperatori(file) {
    const corpo = corpoMembro(sorgente(file), 'appendiOperatoriOptions(tendina)');
    const appendiOperatoriOptions = new Function('tendina', corpo);
    const aggiunte = [];
    appendiOperatoriOptions({ append(html) { aggiunte.push(html); } });

    return aggiunte.map(html => {
        const voce = /^<option\s+value="([^"]*)">(.*)<\/option>$/.exec(html);
        assert.ok(voce, `voce non riconosciuta: ${html}`);
        return { valore: voce[1], etichetta: voce[2] };
    });
}

for (const file of PAGINE) {
    //vale anche per la riapertura, che fa tendina.val(regola.operatore): senza la voce resta vuota
    test(`${file}: i confronti numerici salvano l'operatore che mostrano`, () => {
        const voci = vociOperatori(file);

        for (const operatore of ['>', '>=', '<', '<=']) {
            const voce = voci.find(v => v.etichetta === operatore);
            assert.ok(voce, `manca la voce ${operatore}`);
            assert.strictEqual(voce.valore, operatore, `la voce ${operatore} salva ${voce.valore}`);
        }
    });

    test(`${file}: due voci diverse non salvano lo stesso operatore`, () => {
        const valori = vociOperatori(file).map(v => v.valore);
        const doppi = valori.filter((v, i) => valori.indexOf(v) !== i);

        assert.deepStrictEqual(doppi, []);
    });

    test(`${file}: al salvataggio si scarta la regola col campo non scelto della tendina`, () => {
        const testo = sorgente(file);

        //regola.campo porta davanti il percorso, quindi non vale mai "0": si guarda la tendina
        assert.match(testo, /if \(\$\(this\)\.find\("#campo"\)\.val\(\) != "0" && regola\.Operatore != "0"\)/);
        assert.doesNotMatch(testo, /if \(regola\.campo != "0"/);
    });
}
