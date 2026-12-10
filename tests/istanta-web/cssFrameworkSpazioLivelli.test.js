/*
 * TASK-33f53eb5: nella pagina del CssFramework la tabella dei livelli di un allineamento ha la
 * colonna "Dal precedente" (spazioDalPrecedente), e un livello nuovo nasce senza.
 *
 * La classe della pagina si carica com'e' (il costruttore, che tocca il DOM, non serve).
 *
 * Esecuzione: node --test tests/istanta-web/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const sorgente = fs.readFileSync(path.join(__dirname, '..', '..', 'Istanta', 'wwwroot', 'js', 'cssFramework.js'), 'utf8');
const CssFramework = new Function(sorgente + '; return CssFramework;')();

function allineamento(livello) {
    return { nomeGruppo: 'Campi_DX', gruppoEtichette: [], letturaLivelli: 2, ordine: 999999, ordinamentoLivelli: [livello], staticAnchor: [], followAnchor: null, finalFit: [] };
}

test('la tabella dei livelli mostra e modifica lo spazio dal livello precedente', () => {
    const pagina = Object.create(CssFramework.prototype);
    const html = pagina.sezioneAllineamenti([allineamento({ livello: 2, elementi: ['LBL_Titolari'], internalAnchor: 1, spacing: 0, spazioDalPrecedente: -2.2 })], 'a');

    assert.ok(html.includes('>Dal precedente</th>'));
    assert.ok(html.includes('a.0.ordinamentoLivelli.0.spazioDalPrecedente'));
    assert.match(html, /value="-2\.2"/);
});

test('un livello nuovo nasce senza spazio dal precedente', () => {
    assert.match(sorgente, /return \{ livello: 1, elementi: \[\], internalAnchor: null, allineaATextBounds: false, spacing: null, spazioDalPrecedente: null, listSetCondizioni: null \};/);
});

test('la pagina carica la versione nuova dello script', () => {
    const vista = fs.readFileSync(path.join(__dirname, '..', '..', 'Istanta', 'Views', 'FrameworkCss', 'Index.cshtml'), 'utf8');
    assert.ok(vista.includes('cssFramework.js?v=3"'));
});
