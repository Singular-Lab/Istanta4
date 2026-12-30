/*
 * I20-1064: il Plugin legge il cliente dalla sua cartella, senza copie in radice.
 *
 * Prima monta-cliente.sh copiava plugin/Agenzie/<Cliente>/custom.js in plugin/custom.js, fuori da
 * git, e una correzione fatta sulla copia si perdeva al montaggio successivo. Ora
 * plugin/clienteAttivo.json indica l'ipconfig del cliente, e l'ipconfig il custom.js d'archivio:
 * configurazioneCliente.js segue la catena e, se un anello manca, il Plugin non parte e dice quale.
 *
 * Qui: la catena con un require finto, il punto in cui indexNew.js la usa, il modello neutro
 * degli ipconfig, e monta-cliente.sh e monta-cliente.ps1 lanciati in una cartella temporanea.
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { leggiFileDelPlugin } = require("./fileDelPlugin");

const ConfigurazioneCliente = require("../../plugin/configurazioneCliente.js");

const RADICE = path.join(__dirname, "..", "..");
const CARTELLA_PLUGIN = path.join(RADICE, "plugin");

/* ---- la catena ---- */

const CUSTOM_EDRO = { callCustom: false, nome: "edro" };
const IPCONFIG_EDRO = { testMode: false, istantaIp: "http://istanta/", custom: "Agenzie/Edro21/custom.js" };

//Un require finto: i file sono le chiavi della mappa, i valori quello che il require restituisce.
//Una funzione come valore fa da file che si rompe al caricamento.
function richiedi(file) {
    const chiesti = [];
    const funzione = function (percorso) {
        chiesti.push(percorso);
        if (!(percorso in file)) {
            const e = new Error("Cannot find module './" + percorso + "'");
            e.code = "MODULE_NOT_FOUND";
            throw e;
        }
        const valore = file[percorso];
        return typeof valore === "function" ? valore() : valore;
    };
    funzione.chiesti = chiesti;
    return funzione;
}

function catenaEdro(modifiche = {}) {
    return Object.assign({
        "clienteAttivo.json": { ipconfig: "Agenzie/Edro21/ipconfig.json" },
        "Agenzie/Edro21/ipconfig.json": IPCONFIG_EDRO,
        "Agenzie/Edro21/custom.js": CUSTOM_EDRO
    }, modifiche);
}

test("con la catena completa arrivano l'ipconfig e il custom del cliente", () => {
    const r = richiedi(catenaEdro());
    const esito = ConfigurazioneCliente.carica(r);

    assert.strictEqual(esito.errore, undefined);
    assert.strictEqual(esito.ipconfig, IPCONFIG_EDRO);
    assert.strictEqual(esito.customAgenzia, CUSTOM_EDRO);
    assert.strictEqual(esito.percorsoCustom, "Agenzie/Edro21/custom.js");
    assert.deepStrictEqual(r.chiesti, ["clienteAttivo.json", "Agenzie/Edro21/ipconfig.json", "Agenzie/Edro21/custom.js"]);
});

test("i percorsi con ./ davanti o con le barre di Windows valgono lo stesso", () => {
    const esito = ConfigurazioneCliente.carica(richiedi(catenaEdro({
        "clienteAttivo.json": { ipconfig: "./Agenzie/Edro21/ipconfig.json" },
        "Agenzie/Edro21/ipconfig.json": Object.assign({}, IPCONFIG_EDRO, { custom: "Agenzie\\Edro21\\custom.js" })
    })));

    assert.strictEqual(esito.customAgenzia, CUSTOM_EDRO);
});

test("senza clienteAttivo.json il Plugin non parte e dice di montare il cliente", () => {
    const file = catenaEdro();
    delete file["clienteAttivo.json"];
    const esito = ConfigurazioneCliente.carica(richiedi(file));

    assert.match(esito.errore, /^Nessun cliente montato su questa postazione: manca plugin\/clienteAttivo\.json\./);
    assert.match(esito.errore, /\.\/monta-cliente\.sh <Cliente>/);
    assert.strictEqual(esito.customAgenzia, undefined);
});

test("un puntatore senza ipconfig, o che esce dal Plugin, non vale", () => {
    for (const puntatore of [{}, { ipconfig: "" }, { ipconfig: "../ipconfig.json" }, { ipconfig: "/etc/ipconfig.json" },
        { ipconfig: "C:\\ipconfig.json" }, { ipconfig: "Agenzie/../../fuori.json" }, null]) {
        const esito = ConfigurazioneCliente.carica(richiedi(catenaEdro({ "clienteAttivo.json": puntatore })));
        assert.match(esito.errore, /clienteAttivo\.json non indica un ipconfig valido/, JSON.stringify(puntatore));
    }
});

test("l'ipconfig indicato che non c'e' viene nominato, con il modello da cui crearlo", () => {
    const file = catenaEdro();
    delete file["Agenzie/Edro21/ipconfig.json"];
    const esito = ConfigurazioneCliente.carica(richiedi(file));

    assert.match(esito.errore, /^Non riesco a leggere plugin\/Agenzie\/Edro21\/ipconfig\.json \(Cannot find module/);
    assert.match(esito.errore, /plugin\/Agenzie\/ipconfig\.template\.json/);
});

test("un ipconfig senza custom lo dice", () => {
    const senza = Object.assign({}, IPCONFIG_EDRO);
    delete senza.custom;
    const esito = ConfigurazioneCliente.carica(richiedi(catenaEdro({ "Agenzie/Edro21/ipconfig.json": senza })));

    assert.match(esito.errore, /Agenzie\/Edro21\/ipconfig\.json non indica in "custom" il custom\.js del cliente/);
});

test("un custom che manca o si rompe al caricamento viene nominato, con il motivo", () => {
    const file = catenaEdro();
    delete file["Agenzie/Edro21/custom.js"];
    assert.match(ConfigurazioneCliente.carica(richiedi(file)).errore,
        /^Non riesco a caricare plugin\/Agenzie\/Edro21\/custom\.js \(Cannot find module/);

    const rotto = catenaEdro({ "Agenzie/Edro21/custom.js": () => { throw new SyntaxError("Unexpected token"); } });
    assert.strictEqual(ConfigurazioneCliente.carica(richiedi(rotto)).errore,
        "Non riesco a caricare plugin/Agenzie/Edro21/custom.js (Unexpected token).");
});

/* ---- dove la usa indexNew ---- */

test("indexNew carica il cliente dalla catena e si ferma se manca qualcosa", () => {
    const indexNew = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");

    assert.doesNotMatch(indexNew, /require\(['"]\.\/custom['"]\)/);
    assert.doesNotMatch(indexNew, /require\(['"]\.\/ipconfig\.json['"]\)/);
    assert.match(indexNew, /const configurazioneCliente = ConfigurazioneCliente\.carica\(function \(percorso\) \{ return require\('\.\/' \+ percorso\); \}\);/);
    assert.match(indexNew, /if \(configurazioneCliente\.errore != null\) \{[\s\S]*?mostraAvvioPannello\(configurazioneCliente\.errore, false\);\s*throw new Error\("I20-1064: "/);
    assert.match(indexNew, /const customAgenzia = configurazioneCliente\.customAgenzia;/);
    assert.match(indexNew, /const ipconfig = configurazioneCliente\.ipconfig;/);

    //Il custom si carica dove si caricava prima: dopo il controllo dell'avvio, prima degli altri moduli.
    const controlloAvvio = indexNew.indexOf("if (!AvvioPannello.controlla({");
    const carica = indexNew.indexOf("ConfigurazioneCliente.carica(");
    assert.ok(controlloAvvio > 0 && carica > controlloAvvio);
    assert.ok(carica < indexNew.indexOf("require('./XMLHttpRequestClient')"));
});

/* ---- TASK-cf93aa0e: il server di riferimento ---- */

const PRODUZIONE = { olimpoIp: "https://olimpo.prod/foto/", istantaIp: "https://istanta.prod/", flag: "", active: false };
const STAGING = { olimpoIp: "https://olimpo.staging/foto/", istantaIp: "https://istanta.staging/", flag: "staging", active: false };
const LOCALE = { olimpoIp: "http://192.168.0.2:13300/olimpo/foto/", istantaIp: "http://localhost:5078/", flag: "local", active: false };

function conAttivo(...attivi) {
    return { server: [PRODUZIONE, STAGING, LOCALE].map(v => Object.assign({}, v, { active: attivi.includes(v) })), custom: "Agenzie/Edro21/custom.js" };
}

test("vale l'unico server attivo dell'elenco, col suo flag", () => {
    assert.deepStrictEqual(ConfigurazioneCliente.serverAttivo(conAttivo(PRODUZIONE)),
        { istantaIp: PRODUZIONE.istantaIp, olimpoIp: PRODUZIONE.olimpoIp, flag: "", testMode: false });
    assert.deepStrictEqual(ConfigurazioneCliente.serverAttivo(conAttivo(STAGING)),
        { istantaIp: STAGING.istantaIp, olimpoIp: STAGING.olimpoIp, flag: "staging", testMode: false });
    assert.deepStrictEqual(ConfigurazioneCliente.serverAttivo(conAttivo(LOCALE)),
        { istantaIp: LOCALE.istantaIp, olimpoIp: LOCALE.olimpoIp, flag: "local", testMode: true });
});

test("solo local fa da copia di sviluppo: lo staging resta un server controllato", () => {
    assert.strictEqual(ConfigurazioneCliente.serverAttivo(conAttivo(STAGING)).testMode, false);
    const maiuscolo = { server: [Object.assign({}, LOCALE, { flag: " Local ", active: true })] };
    assert.deepStrictEqual(ConfigurazioneCliente.serverAttivo(maiuscolo), { istantaIp: LOCALE.istantaIp, olimpoIp: LOCALE.olimpoIp, flag: "Local", testMode: true });
});

test("piu' server attivi bloccano il Plugin e chiedono di correggere l'ipconfig", () => {
    const esito = ConfigurazioneCliente.serverAttivo(conAttivo(PRODUZIONE, STAGING));
    assert.strictEqual(esito.errore,
        "sono stati specificati piu' indirizzi di riferimento (https://istanta.prod/, staging). Correggere l'ipconfig e ricaricare il Plugin.");
    assert.strictEqual(esito.istantaIp, undefined);
});

test("active vale solo se e' true: \"true\" o 1 non attivano", () => {
    const quasi = { server: [Object.assign({}, PRODUZIONE, { active: "true" }), Object.assign({}, STAGING, { active: 1 })] };
    assert.match(ConfigurazioneCliente.serverAttivo(quasi).errore, /^nessun indirizzo di riferimento ha "active": true\. Correggere l'ipconfig e ricaricare il Plugin\.$/);
});

test("un elenco vuoto, non elenco o con la voce attiva senza istantaIp non vale", () => {
    for (const server of [[], {}, "https://istanta/"]) {
        assert.match(ConfigurazioneCliente.serverAttivo({ server }).errore, /"server" deve essere un elenco/, JSON.stringify(server));
    }
    const senza = { server: [Object.assign({}, STAGING, { istantaIp: " ", active: true })] };
    assert.match(ConfigurazioneCliente.serverAttivo(senza).errore, /l'indirizzo di riferimento attivo \(staging\) non ha istantaIp/);
});

test("il formato di prima funziona come prima", () => {
    const vecchio = { testMode: false, olimpoIp: "o", olimpoIpTestMode: "ot", istantaIp: "i", istantaIpTestMode: "it", custom: "Agenzie/Edro21/custom.js" };
    assert.deepStrictEqual(ConfigurazioneCliente.serverAttivo(vecchio), { istantaIp: "i", olimpoIp: "o", flag: "", testMode: false });
    assert.deepStrictEqual(ConfigurazioneCliente.serverAttivo(Object.assign({}, vecchio, { testMode: true })),
        { istantaIp: "it", olimpoIp: "ot", flag: "testmode", testMode: true });
    //Senza testMode, o con un valore che non e' true, si resta in produzione; le chiavi mancanti sono vuote.
    assert.deepStrictEqual(ConfigurazioneCliente.serverAttivo({ testMode: "true", istantaIp: "i" }), { istantaIp: "i", olimpoIp: "", flag: "", testMode: false });
});

test("con l'elenco le chiavi del formato di prima non contano", () => {
    const misto = Object.assign(conAttivo(STAGING), { testMode: true, istantaIpTestMode: "http://vecchio/" });
    assert.strictEqual(ConfigurazioneCliente.serverAttivo(misto).istantaIp, STAGING.istantaIp);
    assert.strictEqual(ConfigurazioneCliente.serverAttivo(misto).flag, "staging");
});

test("carica restituisce il server attivo, e con piu' server attivi si ferma prima del custom", () => {
    const buono = richiedi(catenaEdro({ "Agenzie/Edro21/ipconfig.json": conAttivo(STAGING) }));
    assert.strictEqual(ConfigurazioneCliente.carica(buono).server.flag, "staging");
    assert.strictEqual(ConfigurazioneCliente.carica(richiedi(catenaEdro())).server.istantaIp, "http://istanta/");

    const doppio = richiedi(catenaEdro({ "Agenzie/Edro21/ipconfig.json": conAttivo(STAGING, LOCALE) }));
    const esito = ConfigurazioneCliente.carica(doppio);
    assert.strictEqual(esito.errore,
        "plugin/Agenzie/Edro21/ipconfig.json: sono stati specificati piu' indirizzi di riferimento (staging, local). Correggere l'ipconfig e ricaricare il Plugin.");
    assert.deepStrictEqual(doppio.chiesti, ["clienteAttivo.json", "Agenzie/Edro21/ipconfig.json"]);
});

test("indexNew prende indirizzi, testMode e la scritta in fondo dal server attivo", () => {
    const indexNew = leggiFileDelPlugin("indexNew.js").replace(/\r/g, "");
    assert.match(indexNew, /const serverDiRiferimento = configurazioneCliente\.server;/);
    assert.match(indexNew, /const testMode = serverDiRiferimento\.testMode;/);
    assert.match(indexNew, /const olimpoIp = serverDiRiferimento\.olimpoIp;/);
    assert.match(indexNew, /const istantaIp = serverDiRiferimento\.istantaIp;/);
    assert.match(indexNew, /\$\("#versionePlugin"\)\.text\("Istanta v\. " \+ versione \+ \(serverDiRiferimento\.flag !== "" \? " - \(" \+ serverDiRiferimento\.flag \+ "\)" : ""\)\);/);
    assert.doesNotMatch(indexNew, /ipconfig\.(testMode|istantaIp|olimpoIp)/);
});

/* ---- il modello ---- */

const MODELLO = path.join(CARTELLA_PLUGIN, "Agenzie", "ipconfig.template.json");

test("il modello neutro ha le voci che il Plugin legge, senza indirizzi, e sta in git", () => {
    const modello = JSON.parse(fs.readFileSync(MODELLO, "utf8"));

    //TASK-cf93aa0e: il modello e' nel formato nuovo, l'elenco dei server, con la sola produzione
    //attiva. Senza indirizzi il Plugin non parte: chi monta il cliente deve scriverli.
    assert.deepStrictEqual(Object.keys(modello).sort(), ["custom", "server"]);
    assert.deepStrictEqual(modello.server.map(v => v.flag), ["", "staging", "local"]);
    assert.deepStrictEqual(modello.server.map(v => v.active), [true, false, false]);
    for (const voce of modello.server) {
        //active per primo: e' il campo che si cambia per passare da un server all'altro.
        assert.deepStrictEqual(Object.keys(voce), ["active", "olimpoIp", "istantaIp", "flag"]);
        assert.strictEqual(voce.istantaIp, "");
        assert.strictEqual(voce.olimpoIp, "");
    }
    assert.match(ConfigurazioneCliente.serverAttivo(modello).errore, /non ha istantaIp/);
    assert.strictEqual(modello.custom, "Agenzie/__CLIENTE__/custom.js");

    const gitignore = fs.readFileSync(path.join(RADICE, ".gitignore"), "utf8").replace(/\r/g, "").split("\n");
    assert.ok(gitignore.indexOf("!plugin/Agenzie/ipconfig.template.json") > gitignore.indexOf("**/ipconfig*.json"),
        "il modello deve essere un'eccezione alla regola degli ipconfig");
});

test("per ogni cliente del Plugin il modello porta a un custom.js che esiste", () => {
    const testo = fs.readFileSync(MODELLO, "utf8");
    const clienti = fs.readdirSync(path.join(CARTELLA_PLUGIN, "Agenzie"), { withFileTypes: true }).filter(v => v.isDirectory());
    assert.ok(clienti.length > 0);
    for (const cliente of clienti) {
        const custom = JSON.parse(testo.replace("__CLIENTE__", cliente.name)).custom;
        assert.ok(ConfigurazioneCliente.percorsoValido(custom), custom);
        assert.ok(fs.existsSync(path.join(CARTELLA_PLUGIN, custom)), custom);
    }
});

/* ---- monta-cliente.sh e monta-cliente.ps1 ---- */

//TASK-d5f2adb8: monta-cliente.ps1 e' la versione Windows di monta-cliente.sh, con la stessa logica e
//gli stessi messaggi. Gli stessi casi girano su tutti e due; ognuno si salta se manca il suo interprete.
//PowerShell: powershell.exe su Windows, pwsh altrove (dove c'e').
function interpretePowerShell() {
    for (const comando of process.platform === "win32" ? ["powershell", "pwsh"] : ["pwsh"]) {
        if (spawnSync(comando, ["-NoProfile", "-Command", "exit 0"]).status === 0) {
            return comando;
        }
    }
    return null;
}

const bashDisponibile = spawnSync("bash", ["--version"]).status === 0;
const powershell = interpretePowerShell();

const SCRIPT_MONTA = [
    { nome: "monta-cliente.sh", disponibile: bashDisponibile, lancia: (script, args) => spawnSync("bash", [script, ...args], { encoding: "utf8" }) },
    { nome: "monta-cliente.ps1", disponibile: powershell != null,
        lancia: (script, args) => spawnSync(powershell, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, ...args], { encoding: "utf8" }) }
];

const MODELLO_AVVIO = path.join(RADICE, "Istanta", "Properties", "launchSettings.template.json");

//Una radice finta con lo script, il modello e l'archivio di Edro21: il resto (Istanta, la dll)
//manca, e lo script lo segnala, ma la parte del Plugin si fa lo stesso.
function radiceFinta(script, prepara, args = ["Edro21"]) {
    const cartella = fs.mkdtempSync(path.join(os.tmpdir(), "monta-cliente-"));
    fs.copyFileSync(path.join(RADICE, script.nome), path.join(cartella, script.nome));
    fs.mkdirSync(path.join(cartella, "plugin", "Agenzie", "Edro21"), { recursive: true });
    fs.copyFileSync(MODELLO, path.join(cartella, "plugin", "Agenzie", "ipconfig.template.json"));
    fs.writeFileSync(path.join(cartella, "plugin", "Agenzie", "Edro21", "custom.js"), "//EDRO21 archivio\n");
    if (prepara) {
        prepara(cartella);
    }
    const esito = script.lancia(path.join(cartella, script.nome), args);
    return { cartella, codice: esito.status, uscita: esito.stdout + esito.stderr,
        leggi: (relativo) => fs.readFileSync(path.join(cartella, relativo), "utf8"),
        esiste: (relativo) => fs.existsSync(path.join(cartella, relativo)) };
}

for (const script of SCRIPT_MONTA) {

test(`${script.nome} scrive il puntatore e crea l'ipconfig dal modello, senza copiare il custom`, { skip: !script.disponibile }, () => {
    const r = radiceFinta(script);
    try {
        assert.deepStrictEqual(JSON.parse(r.leggi("plugin/clienteAttivo.json")), { ipconfig: "Agenzie/Edro21/ipconfig.json" });
        assert.strictEqual(JSON.parse(r.leggi("plugin/Agenzie/Edro21/ipconfig.json")).custom, "Agenzie/Edro21/custom.js");
        assert.ok(!r.esiste("plugin/custom.js"), "il custom non si copia piu' in radice");
        assert.match(r.uscita, /creato dal modello: SCRIVI GLI INDIRIZZI/);
    }
    finally {
        fs.rmSync(r.cartella, { recursive: true, force: true });
    }
});

test(`${script.nome} non tocca un ipconfig che c'e' gia', ne' i vecchi file in radice`, { skip: !script.disponibile }, () => {
    const ipconfig = JSON.stringify({ testMode: false, istantaIp: "http://mio/", custom: "Agenzie/Edro21/custom.js" });
    const r = radiceFinta(script, cartella => {
        fs.writeFileSync(path.join(cartella, "plugin", "Agenzie", "Edro21", "ipconfig.json"), ipconfig);
        fs.writeFileSync(path.join(cartella, "plugin", "custom.js"), "//correzione mai riportata\n");
    });
    try {
        assert.strictEqual(r.leggi("plugin/Agenzie/Edro21/ipconfig.json"), ipconfig);
        assert.strictEqual(r.leggi("plugin/custom.js"), "//correzione mai riportata\n");
        assert.match(r.uscita, /ATTENZIONE: plugin\/custom\.js non e' piu' usato ed e' DIVERSO/);
        assert.ok(r.esiste("plugin/clienteAttivo.json"));
    }
    finally {
        fs.rmSync(r.cartella, { recursive: true, force: true });
    }
});

test(`${script.nome} si ferma su un ipconfig senza custom, e non scrive il puntatore`, { skip: !script.disponibile }, () => {
    const r = radiceFinta(script, cartella => {
        fs.writeFileSync(path.join(cartella, "plugin", "Agenzie", "Edro21", "ipconfig.json"), JSON.stringify({ testMode: false }));
    });
    try {
        assert.match(r.uscita, /FERMO: plugin\/Agenzie\/Edro21\/ipconfig\.json non ha la voce "custom"/);
        assert.match(r.uscita, /salto Istanta\/Properties\/launchSettings\.json: il montaggio non e' andato a buon fine/);
        assert.ok(!r.esiste("plugin/clienteAttivo.json"));
        assert.ok(!r.esiste("Istanta/Properties/launchSettings.json"));
        assert.strictEqual(r.codice, 1);
    }
    finally {
        fs.rmSync(r.cartella, { recursive: true, force: true });
    }
});

test(`${script.nome} crea il profilo di avvio dal modello e poi ne cambia solo ISTANTA_CLIENTE`, { skip: !script.disponibile }, () => {
    const preparaModello = cartella => {
        fs.mkdirSync(path.join(cartella, "Istanta", "Properties"), { recursive: true });
        fs.copyFileSync(MODELLO_AVVIO, path.join(cartella, "Istanta", "Properties", "launchSettings.template.json"));
    };
    const r = radiceFinta(script, preparaModello);
    try {
        const avvio = JSON.parse(r.leggi("Istanta/Properties/launchSettings.json"));
        assert.strictEqual(avvio.profiles.Istanta.environmentVariables.ISTANTA_CLIENTE, "edro21");
        assert.match(r.uscita, /ok Istanta\/Properties\/launchSettings\.json creato dal modello, ISTANTA_CLIENTE=edro21/);
        assert.ok(!r.leggi("Istanta/Properties/launchSettings.json").startsWith("﻿"), "niente BOM");
    }
    finally {
        fs.rmSync(r.cartella, { recursive: true, force: true });
    }

    //un profilo che c'e' gia', con un'impostazione personale: cambia solo il valore del cliente
    const personale = JSON.stringify({ profiles: { Istanta: { applicationUrl: "http://localhost:5555",
        environmentVariables: { ISTANTA_CLIENTE: "coopfi" } } } }, null, 2);
    const r2 = radiceFinta(script, cartella => {
        preparaModello(cartella);
        fs.writeFileSync(path.join(cartella, "Istanta", "Properties", "launchSettings.json"), personale);
    });
    try {
        assert.strictEqual(r2.leggi("Istanta/Properties/launchSettings.json"), personale.replace('"coopfi"', '"edro21"'));
        assert.match(r2.uscita, /ok Istanta\/Properties\/launchSettings\.json aggiornato, ISTANTA_CLIENTE=edro21/);
    }
    finally {
        fs.rmSync(r2.cartella, { recursive: true, force: true });
    }
});

test(`${script.nome} rifiuta un cliente che non conosce`, { skip: !script.disponibile }, () => {
    const r = radiceFinta(script, null, ["Nessuno"]);
    try {
        assert.strictEqual(r.codice, 1);
        assert.match(r.uscita, /Clienti: Edro21 Coopfi Famila Gross/);
        assert.ok(!r.esiste("plugin/clienteAttivo.json"));
    }
    finally {
        fs.rmSync(r.cartella, { recursive: true, force: true });
    }
});

}
