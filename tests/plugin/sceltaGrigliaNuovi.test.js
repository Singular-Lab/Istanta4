/*
 * IST-636: la griglia per impaginare in coda i Nuovi del Report Integrita' la sceglie l'operatore.
 *
 * La tendina delle griglie del pannello Nuovi prendeva la prima griglia della libreria, che poteva
 * essere quella sbagliata, e "Impagina in coda" partiva con quella. Ora la tendina parte da
 * "Scegli griglia", senza griglia preselezionata, e senza una scelta "Impagina in coda" avvisa e
 * non impagina.
 *
 * Il report si carica sotto Node con InDesign finto (come in reportIntegritaColonna.test.js); il
 * pulsante, che e' interfaccia, si controlla sul sorgente.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const Module = require("module");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

function caricaReport() {
    const originale = Module._load;
    Module._load = function (richiesta) {
        if (richiesta === "indesign") {
            return { app: { libraries: [], selection: [] } };
        }
        return originale.apply(this, arguments);
    };
    try {
        return require("../../plugin/reportIntegrita/reportIntegrita.js");
    }
    finally {
        Module._load = originale;
    }
}

const ReportIntegrita = caricaReport();

/// Sostituisce per la durata di fn i membri indicati e li rimette.
async function conSostituti(oggetto, sostituti, fn) {
    const prima = {};
    Object.keys(sostituti).forEach(k => { prima[k] = { c: Object.prototype.hasOwnProperty.call(oggetto, k), v: oggetto[k] }; oggetto[k] = sostituti[k]; });
    try {
        return await fn();
    }
    finally {
        Object.keys(prima).forEach(k => { if (prima[k].c) { oggetto[k] = prima[k].v; } else { delete oggetto[k]; } });
    }
}

/// Un elemento finto con quello che la tendina usa: value, testo, attributi e figli.
function elementoFinto() {
    const el = {
        value: "",
        textContent: "",
        attributi: {},
        figli: [],
        setAttribute(nome, valore) { this.attributi[nome] = valore; },
        appendChild(figlio) { this.figli.push(figlio); return figlio; }
    };
    Object.defineProperty(el, "innerHTML", { set() { el.figli = []; }, get() { return ""; } });
    return el;
}

/// Una libreria InDesign finta con gli asset dai nomi dati.
function libreriaFinta(nomi) {
    return { isValid: true, assets: { length: nomi.length, item: (i) => ({ name: nomi[i] }) } };
}

function statoNuovi(sceltaNellaTendina) {
    const picker = elementoFinto();
    picker.value = sceltaNellaTendina;
    return {
        rowsCurrent: [{ raw: { codiceGruppo: "3397537" } }],
        pickerLibreria: picker,
        menuLibreria: elementoFinto(),
        libreriaCorrente: libreriaFinta(["4x4_SS_DX", "4x4_SS_SX", "3x3_SS"]),
        elementiLibreria: ["4x4_SS_DX", "4x4_SS_SX", "3x3_SS"].map(n => ({ name: n })),
        selectedLibraryItemName: null
    };
}

test("la tendina delle griglie parte da Scegli griglia, senza griglia preselezionata", async () => {
    const state = statoNuovi("");
    await conSostituti(globalThis, {
        document: { createElement: () => elementoFinto() },
        pluginMiddleware: { getLibreria: () => libreriaFinta(["4x4_SS_DX", "4x4_SS_SX", "3x3_SS"]) }
    }, () => conSostituti(ReportIntegrita, { _confrontoNuoviState: state }, () => {
        ReportIntegrita._refreshPickerLibreriaNuovi();
    }));

    const voci = state.menuLibreria.figli;
    assert.deepStrictEqual(voci.map(v => v.textContent), ["Scegli griglia", "4x4_SS", "3x3_SS"]);
    assert.strictEqual(voci[0].value, "");
    assert.strictEqual(voci[0].attributi.selected, "selected");
    //Nessuna griglia vera e' selezionata, ne' nella tendina ne' nello stato.
    assert.ok(voci.slice(1).every(v => v.attributi.selected === undefined));
    assert.strictEqual(state.pickerLibreria.value, "");
    assert.strictEqual(state.selectedLibraryItemName, null);
    //Gli asset restano tutti, varianti DX/SX comprese, per la scelta per pagina.
    assert.strictEqual(state.elementiLibreria.length, 3);
});

test("l'aggiornamento della libreria rimette la tendina su Scegli griglia", async () => {
    const state = statoNuovi("3x3_SS");
    state.selectedLibraryItemName = "3x3_SS";
    await conSostituti(globalThis, {
        document: { createElement: () => elementoFinto() },
        pluginMiddleware: { getLibreria: () => libreriaFinta(["3x3_SS"]) }
    }, () => conSostituti(ReportIntegrita, { _confrontoNuoviState: state }, () => {
        ReportIntegrita._refreshPickerLibreriaNuovi();
    }));

    assert.strictEqual(state.pickerLibreria.value, "");
    assert.strictEqual(state.selectedLibraryItemName, null);
    assert.strictEqual(state.menuLibreria.figli[0].textContent, "Scegli griglia");
});

test("senza griglia scelta Impagina in coda avvisa e non crea pagine", async () => {
    const messaggi = [];
    const pagine = [];
    const state = statoNuovi("");
    await conSostituti(globalThis, {
        messaggioUtente: (testo, tipo) => messaggi.push({ testo, tipo }),
        showLoading: () => {},
        hideLoading: () => {}
    }, () => conSostituti(ReportIntegrita, {
        _confrontoNuoviState: state,
        _createPageAtEnd: () => { pagine.push(1); return null; }
    }, async () => {
        await ReportIntegrita._impaginaTuttiNuoviInCoda();
        assert.strictEqual(ReportIntegrita._grigliaNuoviScelta(), false);
    }));

    assert.strictEqual(pagine.length, 0);
    assert.deepStrictEqual(messaggi, [
        { testo: "Scegli prima la griglia per impaginare in coda", tipo: "warning" },
        { testo: "Scegli prima la griglia per impaginare in coda", tipo: "warning" }
    ]);
});

test("con la griglia scelta Impagina in coda parte con gli asset di quella griglia", async () => {
    const messaggi = [];
    const pagine = [];
    const state = statoNuovi("4x4_SS");
    await conSostituti(globalThis, {
        messaggioUtente: (testo) => messaggi.push(testo),
        showLoading: () => {},
        hideLoading: () => {}
    }, () => conSostituti(ReportIntegrita, {
        _confrontoNuoviState: state,
        _updateMassiveLoadingNuovi: async () => {},
        //Ci si ferma alla prima pagina: basta sapere che l'impaginazione e' partita.
        _createPageAtEnd: () => { pagine.push(1); return null; }
    }, () => ReportIntegrita._impaginaTuttiNuoviInCoda()));

    assert.strictEqual(pagine.length, 1);
    assert.ok(!messaggi.includes("Scegli prima la griglia per impaginare in coda"));
    const asset = ReportIntegrita._getSelectedLibraryAssetNuovi.call(
        Object.assign(Object.create(ReportIntegrita), { _confrontoNuoviState: state }));
    assert.deepStrictEqual(asset.map(a => a.name), ["4x4_SS_DX", "4x4_SS_SX"]);
});

test("il pulsante Impagina in coda controlla la griglia prima di chiedere conferma", () => {
    const pannelli = leggiFileDelPlugin("reportIntegrita/pannelli.js").replace(/\r/g, "");
    const inizio = pannelli.indexOf('btnImpaginaTutti.addEventListener("click"');
    assert.notStrictEqual(inizio, -1);
    const gestore = pannelli.substring(inizio, pannelli.indexOf("\n        });\n", inizio));
    const controllo = gestore.indexOf("if (!this._grigliaNuoviScelta()) {");
    const conferma = gestore.indexOf("this._confirmReportAction(\"massive\"");
    assert.notStrictEqual(controllo, -1, "manca il controllo della griglia");
    assert.ok(controllo < conferma, "il controllo deve venire prima della conferma");
    //Nessuna griglia preselezionata nel riempimento della tendina.
    const riempi = pannelli.substring(pannelli.indexOf("    _refreshPickerLibreriaNuovi() {"), pannelli.indexOf("    _renderNuoviTable() {"));
    assert.doesNotMatch(riempi, /selectedLibraryItemName = nomeBase/);
});

/* IST-682: Impagina in coda riscarica le regole del CssFramework prima di impaginare, come Reimpagina.
 * Senza, i box uscivano con la copia locale delle regole, vecchia se il CssFramework era cambiato sul
 * server dopo l'apertura del Plugin. */

test("Impagina in coda chiede di riscaricare il CssFramework prima della prima pagina", async () => {
    const ordine = [];
    const state = statoNuovi("4x4_SS");
    await conSostituti(globalThis, {
        messaggioUtente: () => {},
        showLoading: () => {},
        hideLoading: () => {},
        CssFramework: { richiediDiScaricareFramework: () => ordine.push("riscarica") }
    }, () => conSostituti(ReportIntegrita, {
        _confrontoNuoviState: state,
        _updateMassiveLoadingNuovi: async () => {},
        _createPageAtEnd: () => { ordine.push("pagina"); return null; }
    }, () => ReportIntegrita._impaginaTuttiNuoviInCoda()));

    assert.deepStrictEqual(ordine, ["riscarica", "pagina"]);
});

test("senza griglia scelta Impagina in coda non riscarica il CssFramework", async () => {
    const chiamate = [];
    const state = statoNuovi("");
    await conSostituti(globalThis, {
        messaggioUtente: () => {},
        showLoading: () => {},
        hideLoading: () => {},
        CssFramework: { richiediDiScaricareFramework: () => chiamate.push(1) }
    }, () => conSostituti(ReportIntegrita, {
        _confrontoNuoviState: state,
        _createPageAtEnd: () => null
    }, () => ReportIntegrita._impaginaTuttiNuoviInCoda()));

    assert.strictEqual(chiamate.length, 0);
});
