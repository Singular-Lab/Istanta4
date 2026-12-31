/*
 * TASK-c9537d6f: pacchetto-plugin.sh e pacchetto-plugin.ps1 creano il .ccx del Plugin con il solo
 * cliente montato.
 *
 * Il Plugin si distribuiva con tutta plugin/Agenzie, cioe' con la logica e gli indirizzi di tutti i
 * clienti. Lo script prende il cliente da plugin/clienteAttivo.json, chiede conferma, copia i file
 * tracciati del Plugin piu' la sola cartella del cliente, toglie dall'ipconfig le voci "local" e
 * chiude tutto in uno zip con estensione .ccx, <id>_<app>.ccx come lo chiama UXP Developer Tool.
 * Il .ccx va poi in <id>_<app>_<versione>.zip (la versione tiene i punti), che si carica su FTP con il manifest.json
 * sciolto che gli sta accanto.
 *
 * Qui: gli script lanciati in un repository finto, in una cartella temporanea, e il .ccx letto
 * con un piccolo lettore di zip, cosi' da controllare anche i nomi delle voci (barra normale).
 *
 * Esecuzione: node --test tests/plugin/*.test.js
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { spawnSync } = require("node:child_process");

const RADICE = path.join(__dirname, "..", "..");

function interpretePowerShell() {
    for (const comando of process.platform === "win32" ? ["powershell", "pwsh"] : ["pwsh"]) {
        if (spawnSync(comando, ["-NoProfile", "-Command", "exit 0"]).status === 0) {
            return comando;
        }
    }
    return null;
}

const bashDisponibile = process.platform !== "win32" && spawnSync("bash", ["--version"]).status === 0 &&
    spawnSync("zip", ["-v"]).status === 0;
const gitDisponibile = spawnSync("git", ["--version"]).status === 0;
const powershell = interpretePowerShell();

const SCRIPT = [
    { nome: "pacchetto-plugin.sh", disponibile: bashDisponibile && gitDisponibile,
        lancia: (script, args, input) => spawnSync("bash", [script, ...args], { encoding: "utf8", input }) },
    { nome: "pacchetto-plugin.ps1", disponibile: powershell != null && gitDisponibile,
        lancia: (script, args, input) => spawnSync(powershell, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, ...args], { encoding: "utf8", input }) }
];

/* ---- un lettore di zip minimo: elenco delle voci e contenuto ---- */

function leggiZip(fileOBuffer) {
    const dati = Buffer.isBuffer(fileOBuffer) ? fileOBuffer : fs.readFileSync(fileOBuffer);
    let fine = dati.length - 22;
    while (fine >= 0 && dati.readUInt32LE(fine) !== 0x06054b50) {
        fine--;
    }
    assert.ok(fine >= 0, "il .ccx deve essere uno zip");
    const quante = dati.readUInt16LE(fine + 10);
    let posizione = dati.readUInt32LE(fine + 16);
    const voci = new Map();
    for (let i = 0; i < quante; i++) {
        assert.strictEqual(dati.readUInt32LE(posizione), 0x02014b50);
        const metodo = dati.readUInt16LE(posizione + 10);
        const compressa = dati.readUInt32LE(posizione + 20);
        const lunghezzaNome = dati.readUInt16LE(posizione + 28);
        const lunghezzaExtra = dati.readUInt16LE(posizione + 30);
        const lunghezzaCommento = dati.readUInt16LE(posizione + 32);
        const locale = dati.readUInt32LE(posizione + 42);
        const nome = dati.toString("utf8", posizione + 46, posizione + 46 + lunghezzaNome);
        voci.set(nome, () => {
            const inizio = locale + 30 + dati.readUInt16LE(locale + 26) + dati.readUInt16LE(locale + 28);
            const grezzi = dati.subarray(inizio, inizio + compressa);
            return metodo === 8 ? zlib.inflateRawSync(grezzi) : Buffer.from(grezzi);
        });
        posizione += 46 + lunghezzaNome + lunghezzaExtra + lunghezzaCommento;
    }
    const file_ = [...voci.keys()].filter(nome => !nome.endsWith("/"));
    return { nomi: file_, byte: nome => voci.get(nome)(), leggi: nome => voci.get(nome)().toString("utf8"),
        json: nome => JSON.parse(voci.get(nome)().toString("utf8").replace(/^\uFEFF/, "")) };
}

/* ---- il repository finto ---- */

const IPCONFIG_EDRO = {
    server: [
        { active: true, olimpoIp: "http://olimpo.prod.test/", istantaIp: "http://istanta.prod.test/", flag: "" },
        { active: false, olimpoIp: "http://olimpo.staging.test/", istantaIp: "http://istanta.staging.test/", flag: "staging" },
        { active: false, olimpoIp: "http://192.0.2.1/", istantaIp: "http://localhost:5078/", flag: "local" }
    ],
    custom: "Agenzie/Edro21/custom.js"
};

function git(cartella, ...args) {
    const esito = spawnSync("git", args, { cwd: cartella, encoding: "utf8" });
    assert.strictEqual(esito.status, 0, esito.stderr);
}

//Un repository con il Plugin ridotto all'osso: manifest, un file in una sottocartella, due clienti
//in Agenzie e il modello degli ipconfig, tutti in git. L'ipconfig e il puntatore no, come nella
//realta' (sono in .gitignore), e nemmeno un file sparso che non deve finire nel pacchetto.
const MANIFEST = { id: "PluginProva", name: "Prova", version: "2.1.14", host: [{ app: "ID", minVersion: "19.0.0" }] };

function repositoryFinto(script, { ipconfig = IPCONFIG_EDRO, monta = true, manifest = MANIFEST, prepara } = {}) {
    const cartella = fs.mkdtempSync(path.join(os.tmpdir(), "pacchetto-plugin-"));
    const scrivi = (relativo, testo) => {
        fs.mkdirSync(path.dirname(path.join(cartella, relativo)), { recursive: true });
        fs.writeFileSync(path.join(cartella, relativo), testo);
    };
    fs.copyFileSync(path.join(RADICE, script.nome), path.join(cartella, script.nome));
    scrivi("plugin/manifest.json", "\uFEFF" + JSON.stringify(manifest, null, 4));
    scrivi("plugin/index.html", "<html></html>\n");
    scrivi("plugin/reportIntegrita/conteggi.js", "//conteggi\n");
    scrivi("plugin/file con spazio.json", "{}\n");
    scrivi("plugin/Agenzie/ipconfig.template.json", "{}\n");
    scrivi("plugin/Agenzie/Edro21/custom.js", "//EDRO21\n");
    scrivi("plugin/Agenzie/Coopfi/custom.js", "//COOPFI\n");
    git(cartella, "init", "-q");
    git(cartella, "add", "plugin");
    scrivi("plugin/sparso.js", "//non tracciato\n");
    if (ipconfig) {
        scrivi("plugin/Agenzie/Edro21/ipconfig.json", JSON.stringify(ipconfig, null, 4));
        scrivi("plugin/Agenzie/Coopfi/ipconfig.json", JSON.stringify({ istantaIp: "http://coop.test/", custom: "Agenzie/Coopfi/custom.js" }));
    }
    if (monta) {
        scrivi("plugin/clienteAttivo.json", JSON.stringify({ ipconfig: "Agenzie/Edro21/ipconfig.json" }));
    }
    if (prepara) {
        prepara(cartella, scrivi);
    }
    return {
        cartella,
        lancia: (args = [], input = "y\n") => {
            const esito = script.lancia(path.join(cartella, script.nome), args, input);
            return { codice: esito.status, uscita: esito.stdout + esito.stderr };
        },
        percorso: relativo => path.join(cartella, relativo),
        esiste: relativo => fs.existsSync(path.join(cartella, relativo)),
        leggi: relativo => fs.readFileSync(path.join(cartella, relativo), "utf8"),
        pulisci: () => fs.rmSync(cartella, { recursive: true, force: true })
    };
}

const CCX = "dist/plugin/Edro21/PluginProva_ID.ccx";
const ZIP = "dist/plugin/Edro21/PluginProva_ID_2.1.14.zip";

for (const script of SCRIPT) {

test(`${script.nome} crea il .ccx del cliente montato, con la sola sua cartella in Agenzie`, { skip: !script.disponibile }, () => {
    const r = repositoryFinto(script);
    try {
        const esito = r.lancia();
        assert.strictEqual(esito.codice, 0, esito.uscita);
        assert.match(esito.uscita, /cliente: {3}Edro21/);
        assert.match(esito.uscita, /versione: {2}2\.1\.14\r?\n/);
        assert.match(esito.uscita, /Procedo\? \[y\/n\]/);
        assert.match(esito.uscita, /ok dist\/plugin\/Edro21\/PluginProva_ID\.ccx/);

        const zip = leggiZip(r.percorso(CCX));
        assert.deepStrictEqual([...zip.nomi].sort(), [
            "Agenzie/Edro21/custom.js",
            "Agenzie/Edro21/ipconfig.json",
            "clienteAttivo.json",
            "file con spazio.json",
            "index.html",
            "manifest.json",
            "reportIntegrita/conteggi.js"
        ]);
        assert.ok(zip.nomi.every(nome => !nome.includes("\\")), "nello zip i percorsi hanno la barra normale");
        assert.deepStrictEqual(zip.json("clienteAttivo.json"), { ipconfig: "Agenzie/Edro21/ipconfig.json" });
        assert.strictEqual(zip.leggi("Agenzie/Edro21/custom.js"), "//EDRO21\n");
        assert.strictEqual(zip.json("manifest.json").version, "2.1.14");
    }
    finally {
        r.pulisci();
    }
});

test(`${script.nome} toglie dall'ipconfig del pacchetto le voci local e tiene staging, senza toccare l'originale`, { skip: !script.disponibile }, () => {
    const r = repositoryFinto(script);
    try {
        const originale = r.leggi("plugin/Agenzie/Edro21/ipconfig.json");
        const esito = r.lancia();
        assert.strictEqual(esito.codice, 0, esito.uscita);
        assert.match(esito.uscita, /server: {4}attivo produzione; nel pacchetto produzione, staging; tolte 1 voci local/);

        const ipconfig = leggiZip(r.percorso(CCX)).json("Agenzie/Edro21/ipconfig.json");
        assert.deepStrictEqual(ipconfig.server.map(voce => voce.flag), ["", "staging"]);
        assert.deepStrictEqual(ipconfig.server.map(voce => voce.active), [true, false]);
        assert.strictEqual(ipconfig.server[1].istantaIp, "http://istanta.staging.test/");
        assert.strictEqual(ipconfig.custom, "Agenzie/Edro21/custom.js");
        assert.strictEqual(r.leggi("plugin/Agenzie/Edro21/ipconfig.json"), originale);
    }
    finally {
        r.pulisci();
    }
});

test(`${script.nome} con -v scrive la versione nel pacchetto e nel nome, non in plugin/manifest.json`, { skip: !script.disponibile }, () => {
    const r = repositoryFinto(script);
    try {
        const manifestPrima = r.leggi("plugin/manifest.json");
        const esito = r.lancia(["-v", "2.1.16"]);
        assert.strictEqual(esito.codice, 0, esito.uscita);
        assert.match(esito.uscita, /versione: {2}2\.1\.16 {3}\(nel manifest: 2\.1\.14\)/);
        assert.ok(r.esiste("dist/plugin/Edro21/PluginProva_ID_2.1.16.zip"));
        assert.ok(!r.esiste("dist/plugin/Edro21/PluginProva_ID_2_1_16.zip"), "la versione non prende i trattini bassi");
        const zip = leggiZip(r.percorso(CCX));
        const manifest = zip.json("manifest.json");
        assert.strictEqual(manifest.version, "2.1.16");
        assert.strictEqual(manifest.id, "PluginProva");
        assert.deepStrictEqual(manifest.host, [{ app: "ID", minVersion: "19.0.0" }]);
        assert.strictEqual(r.leggi("plugin/manifest.json"), manifestPrima);
        assert.deepStrictEqual(fs.readFileSync(r.percorso("dist/plugin/Edro21/manifest.json")), zip.byte("manifest.json"),
            "il manifest sciolto e' lo stesso del pacchetto");
    }
    finally {
        r.pulisci();
    }
});

test(`${script.nome} senza conferma non crea niente`, { skip: !script.disponibile }, () => {
    const r = repositoryFinto(script);
    try {
        for (const risposta of ["n\n", "\n", ""]) {
            const esito = r.lancia([], risposta);
            assert.strictEqual(esito.codice, 1, esito.uscita);
            assert.match(esito.uscita, /Annullato: nessun pacchetto creato\./);
            assert.ok(!r.esiste("dist"), "con una risposta diversa da y non si crea niente");
        }
    }
    finally {
        r.pulisci();
    }
});

test(`${script.nome} rifiuta una versione non nel formato N.N.N, o -v senza versione`, { skip: !script.disponibile }, () => {
    const r = repositoryFinto(script);
    try {
        let esito = r.lancia(["-v", "2.1"]);
        assert.strictEqual(esito.codice, 1);
        assert.match(esito.uscita, /FERMO: la versione 2\.1 non e' nel formato N\.N\.N/);
        assert.doesNotMatch(esito.uscita, /Procedo\?/);
        esito = r.lancia(["-v"]);
        assert.strictEqual(esito.codice, 1);
        assert.match(esito.uscita, /FERMO: -v vuole la versione/);
        assert.ok(!r.esiste("dist"));
    }
    finally {
        r.pulisci();
    }
});

test(`${script.nome} si ferma prima della domanda se il server attivo e' local o se gli attivi non sono uno`, { skip: !script.disponibile }, () => {
    const localAttivo = { ...IPCONFIG_EDRO, server: IPCONFIG_EDRO.server.map(voce => ({ ...voce, active: voce.flag === "local" })) };
    let r = repositoryFinto(script, { ipconfig: localAttivo });
    try {
        const esito = r.lancia();
        assert.strictEqual(esito.codice, 1);
        assert.match(esito.uscita, /FERMO: in plugin\/Agenzie\/Edro21\/ipconfig\.json e' attivo il server local/);
        assert.doesNotMatch(esito.uscita, /Procedo\?/);
        assert.ok(!r.esiste("dist"));
    }
    finally {
        r.pulisci();
    }

    const dueAttivi = { ...IPCONFIG_EDRO, server: IPCONFIG_EDRO.server.map(voce => ({ ...voce, active: voce.flag !== "local" })) };
    r = repositoryFinto(script, { ipconfig: dueAttivi });
    try {
        const esito = r.lancia();
        assert.strictEqual(esito.codice, 1);
        assert.match(esito.uscita, /le voci con active a true sono 2, ne serve una sola/);
        assert.ok(!r.esiste("dist"));
    }
    finally {
        r.pulisci();
    }
});

test(`${script.nome} chiude il .ccx nello zip da caricare su FTP e gli mette accanto il manifest`, { skip: !script.disponibile }, () => {
    const r = repositoryFinto(script);
    try {
        const esito = r.lancia();
        assert.strictEqual(esito.codice, 0, esito.uscita);
        assert.match(esito.uscita, /da caricare su FTP:\r?\n {3}dist\/plugin\/Edro21\/PluginProva_ID_2\.1\.14\.zip\r?\n {3}dist\/plugin\/Edro21\/manifest\.json/);

        const zipFtp = leggiZip(r.percorso(ZIP));
        assert.deepStrictEqual(zipFtp.nomi, ["PluginProva_ID.ccx"], "nello zip c'e' solo il .ccx, alla radice");
        assert.deepStrictEqual(zipFtp.byte("PluginProva_ID.ccx"), fs.readFileSync(r.percorso(CCX)));
        const ccx = leggiZip(zipFtp.byte("PluginProva_ID.ccx"));
        assert.ok(ccx.nomi.includes("Agenzie/Edro21/custom.js"));

        assert.deepStrictEqual(fs.readFileSync(r.percorso("dist/plugin/Edro21/manifest.json")), ccx.byte("manifest.json"));
        assert.strictEqual(JSON.parse(r.leggi("dist/plugin/Edro21/manifest.json")).version, "2.1.14");
    }
    finally {
        r.pulisci();
    }
});

test(`${script.nome} legge l'applicazione anche da host scritto come oggetto, e si ferma senza host`, { skip: !script.disponibile }, () => {
    let r = repositoryFinto(script, { manifest: { ...MANIFEST, host: { app: "ID", minVersion: "19.0.0" } } });
    try {
        const esito = r.lancia();
        assert.strictEqual(esito.codice, 0, esito.uscita);
        assert.ok(r.esiste(ZIP));
    }
    finally {
        r.pulisci();
    }

    const { host, ...senzaHost } = MANIFEST;
    r = repositoryFinto(script, { manifest: senzaHost });
    try {
        const esito = r.lancia();
        assert.strictEqual(esito.codice, 1);
        assert.match(esito.uscita, /FERMO: plugin\/manifest\.json non dice in host\.app per quale applicazione e' il Plugin/);
        assert.doesNotMatch(esito.uscita, /Procedo\?/);
        assert.ok(!r.esiste("dist"));
    }
    finally {
        r.pulisci();
    }
});

test(`${script.nome} si ferma se nessun cliente e' montato`, { skip: !script.disponibile }, () => {
    const r = repositoryFinto(script, { monta: false });
    try {
        const esito = r.lancia();
        assert.strictEqual(esito.codice, 1);
        assert.match(esito.uscita, /FERMO: nessun cliente montato: manca plugin\/clienteAttivo\.json/);
        assert.ok(!r.esiste("dist"));
    }
    finally {
        r.pulisci();
    }
});

test(`${script.nome} ricrea il pacchetto da capo, senza residui del giro precedente`, { skip: !script.disponibile }, () => {
    const r = repositoryFinto(script);
    try {
        assert.strictEqual(r.lancia().codice, 0);
        fs.writeFileSync(r.percorso("dist/plugin/Edro21/contenuto/residuo.js"), "//vecchio\n");
        const esito = r.lancia(["-v", "2.1.15"]);
        assert.strictEqual(esito.codice, 0, esito.uscita);
        assert.ok(!r.esiste(ZIP), "lo zip del giro prima se ne va con la cartella");
        assert.ok(r.esiste("dist/plugin/Edro21/PluginProva_ID_2.1.15.zip"));
        assert.ok(!leggiZip(r.percorso(CCX)).nomi.includes("residuo.js"));
    }
    finally {
        r.pulisci();
    }
});

}

test("pacchetto-plugin.cmd lancia la versione PowerShell senza fermarsi sull'execution policy", () => {
    const cmd = fs.readFileSync(path.join(RADICE, "pacchetto-plugin.cmd"), "utf8");
    assert.match(cmd, /powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0pacchetto-plugin\.ps1" %\*/);
});
