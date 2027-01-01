#!/usr/bin/env bash
#
# pacchetto-plugin.sh - crea il pacchetto .ccx del Plugin per il cliente montato su QUESTA macchina.
#
# TASK-c9537d6f: il Plugin si distribuiva con tutta la cartella plugin/Agenzie, cioe' con la logica
# e gli ipconfig (indirizzi compresi) di tutti i clienti. Questo script prepara una copia che
# contiene solo il cliente montato, quello indicato da plugin/clienteAttivo.json (vedi
# monta-cliente.sh), e la chiude in un .ccx, che per UXP e' un normale zip con manifest.json alla
# radice: si installa con un doppio clic, senza passare da UXP Developer Tool.
#
# Il .ccx si chiama <id>_<app>.ccx, come lo chiama UXP Developer Tool, e viene chiuso in
# <id>_<app>_<versione>.zip (per esempio PluginIstantaImpaginazione_ID_2.1.16.zip): e' questo lo zip che si carica su FTP,
# insieme al manifest.json sciolto che gli sta accanto e che il sistema di download legge.
#
# Nella copia:
#   - i file del Plugin tracciati in git, presi dal workspace (quindi anche il manifest.json locale
#     con la versione di rilascio); i file non tracciati restano fuori, .DS_Store compreso;
#   - della cartella Agenzie, solo quella del cliente: il suo custom.js e il suo ipconfig;
#   - un clienteAttivo.json che punta a quel cliente;
#   - nell'ipconfig, tolte le voci con flag "local"; produzione e staging restano.
# L'ipconfig e il manifest del repository non si toccano.
#
# Prima di creare il pacchetto lo script mostra cliente, versione e server e chiede conferma.
# Con -v la versione va nel manifest del pacchetto e nel nome del file, non in plugin/manifest.json.
#
# La versione Windows e' pacchetto-plugin.ps1, con la stessa logica e gli stessi messaggi: se cambi
# uno dei due script, cambia anche l'altro. tests/plugin/pacchettoPlugin.test.js li prova tutti e due.
#
# Uso:
#   ./pacchetto-plugin.sh
#   ./pacchetto-plugin.sh -v 2.1.16
#
set -euo pipefail
cd "$(dirname "$0")"

uso() {
    echo "Uso: $0 [-v N.N.N]"
    echo "  Crea il .ccx del Plugin per il cliente montato (plugin/clienteAttivo.json)."
    echo "  -v, --versione   versione da scrivere nel pacchetto; senza, quella di plugin/manifest.json"
}

VERSIONE=""
while [ $# -gt 0 ]; do
    case "$1" in
        -v|--versione)
            if [ $# -lt 2 ]; then
                echo "FERMO: $1 vuole la versione, per esempio $1 2.1.16."
                exit 1
            fi
            VERSIONE="$2"
            shift 2
            ;;
        -h|--help)
            uso
            exit 0
            ;;
        *)
            echo "FERMO: argomento sconosciuto: $1"
            uso
            exit 1
            ;;
    esac
done

if ! command -v node >/dev/null 2>&1; then
    echo "FERMO: serve node per leggere e scrivere i JSON del Plugin."
    exit 1
fi
if ! command -v zip >/dev/null 2>&1; then
    echo "FERMO: serve zip per creare il .ccx."
    exit 1
fi

# La parte sui JSON, in node: legge il cliente montato, prepara l'ipconfig del pacchetto e la
# versione. Con "analizza" scrive su stdout le righe CHIAVE=valore, con "scrivi" crea i tre file
# nella cartella del pacchetto. Gli errori vanno su stdout con FERMO davanti, e l'uscita e' 1.
JS=$(cat <<'FINE_JS'
const fs = require("fs");
const path = require("path");
const [modo, versioneRichiesta, destinazione] = process.argv.slice(1);

function fermo(messaggio) {
    console.log("FERMO: " + messaggio);
    process.exit(1);
}
function leggiJson(relativo) {
    let testo;
    try {
        testo = fs.readFileSync(relativo, "utf8");
    }
    catch (e) {
        return undefined;
    }
    try {
        return JSON.parse(testo.replace(/^\uFEFF/, ""));
    }
    catch (e) {
        fermo(relativo + " non e' un JSON valido: " + e.message);
    }
}
const FORMATO_VERSIONE = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const nomeServer = voce => (voce.flag ? String(voce.flag) : "produzione");
const eLocal = voce => String(voce.flag || "").toLowerCase() === "local";

const puntatore = leggiJson("plugin/clienteAttivo.json");
if (puntatore === undefined) {
    fermo("nessun cliente montato: manca plugin/clienteAttivo.json. Lancia prima ./monta-cliente.sh <Cliente>.");
}
const percorsoIpconfig = String(puntatore.ipconfig || "").replace(/\\/g, "/").replace(/^\.\//, "");
const corrispondenza = /^Agenzie\/([^/]+)\/ipconfig\.json$/.exec(percorsoIpconfig);
if (!corrispondenza) {
    fermo("plugin/clienteAttivo.json non indica l'ipconfig di un cliente (Agenzie/<Cliente>/ipconfig.json). Lancia ./monta-cliente.sh <Cliente>.");
}
const cliente = corrispondenza[1];
const ipconfig = leggiJson("plugin/" + percorsoIpconfig);
if (ipconfig === undefined) {
    fermo("manca plugin/" + percorsoIpconfig + ", indicato da plugin/clienteAttivo.json. Lancia ./monta-cliente.sh " + cliente + ".");
}
const custom = String(ipconfig.custom || "").replace(/\\/g, "/").replace(/^\.\//, "");
if (!custom.startsWith("Agenzie/" + cliente + "/") || !fs.existsSync("plugin/" + custom)) {
    fermo("plugin/" + percorsoIpconfig + " non indica in \"custom\" un file esistente nella cartella Agenzie/" + cliente + ".");
}

let descrizioneServer;
if (Array.isArray(ipconfig.server)) {
    const attive = ipconfig.server.filter(voce => voce && voce.active === true);
    if (attive.length !== 1) {
        fermo("in plugin/" + percorsoIpconfig + " le voci con active a true sono " + attive.length + ", ne serve una sola. Correggi l'ipconfig e rilancia.");
    }
    if (eLocal(attive[0])) {
        fermo("in plugin/" + percorsoIpconfig + " e' attivo il server local, che nel pacchetto non va. Attiva produzione o staging e rilancia.");
    }
    const tenute = ipconfig.server.filter(voce => !(voce && eLocal(voce)));
    const tolte = ipconfig.server.length - tenute.length;
    ipconfig.server = tenute;
    descrizioneServer = "attivo " + nomeServer(attive[0]) + "; nel pacchetto " + tenute.map(nomeServer).join(", ") +
        "; tolte " + tolte + " voci local";
}
else {
    if (ipconfig.testMode === true) {
        fermo("plugin/" + percorsoIpconfig + " ha testMode a true: nel pacchetto vanno gli indirizzi di produzione. Mettilo a false e rilancia.");
    }
    descrizioneServer = "ipconfig senza elenco dei server, copiato com'e'";
}

const manifest = leggiJson("plugin/manifest.json");
if (manifest === undefined) {
    fermo("manca plugin/manifest.json.");
}
if (!manifest.id) {
    fermo("plugin/manifest.json non ha l'id del Plugin.");
}
const host = Array.isArray(manifest.host) ? manifest.host[0] : manifest.host;
if (!host || !host.app) {
    fermo("plugin/manifest.json non dice in host.app per quale applicazione e' il Plugin.");
}
if (versioneRichiesta && !FORMATO_VERSIONE.test(versioneRichiesta)) {
    fermo("la versione " + versioneRichiesta + " non e' nel formato N.N.N, per esempio 2.1.16.");
}
const versione = versioneRichiesta || String(manifest.version || "");
if (!FORMATO_VERSIONE.test(versione)) {
    fermo("la versione di plugin/manifest.json (" + versione + ") non e' nel formato N.N.N: passala con -v.");
}

if (modo === "analizza") {
    console.log("CLIENTE=" + cliente);
    console.log("ID=" + manifest.id);
    console.log("APP=" + host.app);
    console.log("VERSIONE=" + versione);
    console.log("VERSIONE_MANIFEST=" + (manifest.version || ""));
    console.log("CUSTOM=" + custom);
    console.log("SERVER=" + descrizioneServer);
}
else if (modo === "scrivi") {
    manifest.version = versione;
    const cartellaCliente = path.join(destinazione, "Agenzie", cliente);
    fs.mkdirSync(cartellaCliente, { recursive: true });
    fs.writeFileSync(path.join(destinazione, percorsoIpconfig), JSON.stringify(ipconfig, null, 4) + "\n");
    fs.writeFileSync(path.join(destinazione, "manifest.json"), JSON.stringify(manifest, null, 4) + "\n");
    fs.writeFileSync(path.join(destinazione, "clienteAttivo.json"), JSON.stringify({ ipconfig: percorsoIpconfig }) + "\n");
}
FINE_JS
)

ANALISI=$(node -e "$JS" analizza "$VERSIONE") || { echo "$ANALISI"; exit 1; }

CLIENTE="" ; ID="" ; APP="" ; VERSIONE_PACCHETTO="" ; VERSIONE_MANIFEST="" ; CUSTOM="" ; SERVER=""
while IFS='=' read -r chiave valore; do
    case "$chiave" in
        CLIENTE)           CLIENTE="$valore" ;;
        ID)                ID="$valore" ;;
        APP)               APP="$valore" ;;
        VERSIONE)          VERSIONE_PACCHETTO="$valore" ;;
        VERSIONE_MANIFEST) VERSIONE_MANIFEST="$valore" ;;
        CUSTOM)            CUSTOM="$valore" ;;
        SERVER)            SERVER="$valore" ;;
    esac
done <<< "$ANALISI"

echo "Pacchetto del Plugin"
echo "  cliente:   $CLIENTE"
if [ "$VERSIONE_PACCHETTO" = "$VERSIONE_MANIFEST" ]; then
    echo "  versione:  $VERSIONE_PACCHETTO"
else
    echo "  versione:  $VERSIONE_PACCHETTO   (nel manifest: $VERSIONE_MANIFEST)"
fi
echo "  server:    $SERVER"
printf "Procedo? [y/n] "
RISPOSTA=""
read -r RISPOSTA || true
case "$RISPOSTA" in
    y|Y) ;;
    *)
        echo "Annullato: nessun pacchetto creato."
        exit 1
        ;;
esac

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "FERMO: lo script legge da git i file del Plugin, ma questa cartella non e' un repository."
    exit 1
fi

USCITA="dist/plugin/$CLIENTE"
CONTENUTO="$USCITA/contenuto"
NOME="${ID}_${APP}.ccx"
NOME_ZIP="${ID}_${APP}_${VERSIONE_PACCHETTO}.zip"
rm -rf "$USCITA"
mkdir -p "$CONTENUTO"

# I file tracciati del Plugin, tranne la cartella Agenzie: del cliente si copia solo il custom,
# l'ipconfig lo scrive node gia' senza le voci local. Un file tracciato ma cancellato nel
# workspace si salta.
while IFS= read -r -d '' FILE; do
    RELATIVO="${FILE#plugin/}"
    case "$RELATIVO" in
        Agenzie/*) continue ;;
    esac
    [ -f "$FILE" ] || continue
    mkdir -p "$CONTENUTO/$(dirname "$RELATIVO")"
    cp "$FILE" "$CONTENUTO/$RELATIVO"
done < <(git -c core.quotepath=off ls-files -z -- plugin)

mkdir -p "$CONTENUTO/$(dirname "$CUSTOM")"
cp "plugin/$CUSTOM" "$CONTENUTO/$CUSTOM"
node -e "$JS" scrivi "$VERSIONE" "$CONTENUTO" >/dev/null || { echo "FERMO: non sono riuscito a scrivere i JSON del pacchetto."; exit 1; }

(cd "$CONTENUTO" && zip -q -r -X "../$NOME" .)
(cd "$USCITA" && zip -q -X "$NOME_ZIP" "$NOME")
cp "$CONTENUTO/manifest.json" "$USCITA/manifest.json"

echo "ok $USCITA/$NOME"
echo "   la copia da cui e' stato creato e' in $CONTENUTO/"
echo "da caricare su FTP:"
echo "   $USCITA/$NOME_ZIP"
echo "   $USCITA/manifest.json"
