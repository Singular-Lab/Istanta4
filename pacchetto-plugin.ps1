#
# pacchetto-plugin.ps1 - crea il pacchetto .ccx del Plugin per il cliente montato. Versione Windows.
#
# TASK-c9537d6f: e' la traduzione in PowerShell di pacchetto-plugin.sh, con la stessa logica, gli
# stessi messaggi e gli stessi codici di uscita. Se cambi uno dei due script, cambia anche l'altro:
# tests/plugin/pacchettoPlugin.test.js li prova tutti e due con gli stessi casi. Il perche' di ogni
# passo e' spiegato nei commenti di pacchetto-plugin.sh.
#
# Il .ccx si chiama <id>_<app>.ccx e viene chiuso in <id>_<app>_<versione con _>.zip, da caricare
# su FTP con il manifest.json sciolto che gli sta accanto (vedi pacchetto-plugin.sh).
#
# Lo zip si crea con System.IO.Compression e i percorsi con la barra normale: Compress-Archive di
# Windows PowerShell 5.1 scrive la barra rovesciata, e un .ccx cosi' rischia di non installarsi.
#
# Uso:
#   .\pacchetto-plugin.ps1
#   .\pacchetto-plugin.ps1 -v 2.1.16
#   pacchetto-plugin -v 2.1.16      (da cmd, con pacchetto-plugin.cmd, senza fermarsi sull'execution policy)
#
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
[Environment]::CurrentDirectory = $PSScriptRoot

$Utf8SenzaBom = New-Object System.Text.UTF8Encoding($false)

function Scrivi([string]$testo) { [Console]::Out.WriteLine($testo) }
function Fermo([string]$messaggio) { Scrivi ("FERMO: " + $messaggio); exit 1 }
function Uso {
    Scrivi "Uso: $PSCommandPath [-v N.N.N]"
    Scrivi "  Crea il .ccx del Plugin per il cliente montato (plugin/clienteAttivo.json)."
    Scrivi "  -v, --versione   versione da scrivere nel pacchetto; senza, quella di plugin/manifest.json"
}
function Leggi-Json([string]$relativo) {
    $completo = Join-Path $PSScriptRoot $relativo
    if (-not (Test-Path -LiteralPath $completo -PathType Leaf)) { return $null }
    $testo = [IO.File]::ReadAllText($completo)
    if ($testo.Length -gt 0 -and $testo[0] -eq [char]0xFEFF) { $testo = $testo.Substring(1) }
    try { return ($testo | ConvertFrom-Json) }
    catch { Fermo ("$relativo non e' un JSON valido: " + $_.Exception.Message) }
}
function Salva-Json([string]$percorso, $oggetto) {
    [IO.File]::WriteAllText($percorso, ($oggetto | ConvertTo-Json -Depth 50) + "`n", $Utf8SenzaBom)
}
function Normalizza([string]$percorso) {
    $p = $percorso -replace '\\', '/'
    if ($p.StartsWith('./')) { $p = $p.Substring(2) }
    return $p
}
function Nome-Server($voce) { if ([string]$voce.flag) { return [string]$voce.flag } else { return 'produzione' } }
function E-Local($voce) { return ([string]$voce.flag).ToLowerInvariant() -eq 'local' }

$VERSIONE = ""
$i = 0
while ($i -lt $args.Count) {
    $a = [string]$args[$i]
    if ($a -ceq '-v' -or $a -ceq '--versione') {
        if ($i + 1 -ge $args.Count) { Fermo "$a vuole la versione, per esempio $a 2.1.16." }
        $VERSIONE = [string]$args[$i + 1]
        $i += 2
    }
    elseif ($a -ceq '-h' -or $a -ceq '--help') { Uso; exit 0 }
    else { Scrivi "FERMO: argomento sconosciuto: $a"; Uso; exit 1 }
}

$FORMATO_VERSIONE = '^[0-9]+\.[0-9]+\.[0-9]+$'

# Il cliente montato, come in pacchetto-plugin.sh.
$puntatore = Leggi-Json 'plugin/clienteAttivo.json'
if ($null -eq $puntatore) { Fermo "nessun cliente montato: manca plugin/clienteAttivo.json. Lancia prima .\monta-cliente.ps1 <Cliente>." }
$percorsoIpconfig = Normalizza ([string]$puntatore.ipconfig)
if ($percorsoIpconfig -notmatch '^Agenzie/([^/]+)/ipconfig\.json$') {
    Fermo "plugin/clienteAttivo.json non indica l'ipconfig di un cliente (Agenzie/<Cliente>/ipconfig.json). Lancia .\monta-cliente.ps1 <Cliente>."
}
$CLIENTE = $Matches[1]
$ipconfig = Leggi-Json ("plugin/" + $percorsoIpconfig)
if ($null -eq $ipconfig) { Fermo "manca plugin/$percorsoIpconfig, indicato da plugin/clienteAttivo.json. Lancia .\monta-cliente.ps1 $CLIENTE." }
$CUSTOM = Normalizza ([string]$ipconfig.custom)
if (-not $CUSTOM.StartsWith("Agenzie/$CLIENTE/") -or -not (Test-Path -LiteralPath (Join-Path $PSScriptRoot ("plugin/" + $CUSTOM)) -PathType Leaf)) {
    Fermo "plugin/$percorsoIpconfig non indica in `"custom`" un file esistente nella cartella Agenzie/$CLIENTE."
}

$proprieta = $ipconfig.PSObject.Properties['server']
if ($null -ne $proprieta -and $proprieta.Value -is [System.Array]) {
    $voci = @($proprieta.Value)
    $attive = @($voci | Where-Object { $null -ne $_ -and $_.active -eq $true })
    if ($attive.Count -ne 1) {
        Fermo ("in plugin/$percorsoIpconfig le voci con active a true sono " + $attive.Count + ", ne serve una sola. Correggi l'ipconfig e rilancia.")
    }
    if (E-Local $attive[0]) {
        Fermo "in plugin/$percorsoIpconfig e' attivo il server local, che nel pacchetto non va. Attiva produzione o staging e rilancia."
    }
    $tenute = @($voci | Where-Object { -not ($null -ne $_ -and (E-Local $_)) })
    $tolte = $voci.Count - $tenute.Count
    $ipconfig.server = $tenute
    $SERVER = "attivo " + (Nome-Server $attive[0]) + "; nel pacchetto " + ((@($tenute | ForEach-Object { Nome-Server $_ })) -join ", ") + "; tolte $tolte voci local"
}
else {
    if ($ipconfig.testMode -eq $true) {
        Fermo "plugin/$percorsoIpconfig ha testMode a true: nel pacchetto vanno gli indirizzi di produzione. Mettilo a false e rilancia."
    }
    $SERVER = "ipconfig senza elenco dei server, copiato com'e'"
}

$manifest = Leggi-Json 'plugin/manifest.json'
if ($null -eq $manifest) { Fermo "manca plugin/manifest.json." }
if (-not [string]$manifest.id) { Fermo "plugin/manifest.json non ha l'id del Plugin." }
$host_ = $null
if ($null -ne $manifest.PSObject.Properties['host']) { $host_ = @($manifest.host)[0] }
if ($null -eq $host_ -or -not [string]$host_.app) { Fermo "plugin/manifest.json non dice in host.app per quale applicazione e' il Plugin." }
$APP = [string]$host_.app
if ($VERSIONE -and $VERSIONE -notmatch $FORMATO_VERSIONE) { Fermo "la versione $VERSIONE non e' nel formato N.N.N, per esempio 2.1.16." }
$VERSIONE_MANIFEST = [string]$manifest.version
$VERSIONE_PACCHETTO = if ($VERSIONE) { $VERSIONE } else { $VERSIONE_MANIFEST }
if ($VERSIONE_PACCHETTO -notmatch $FORMATO_VERSIONE) { Fermo "la versione di plugin/manifest.json ($VERSIONE_PACCHETTO) non e' nel formato N.N.N: passala con -v." }
$ID = [string]$manifest.id

Scrivi "Pacchetto del Plugin"
Scrivi "  cliente:   $CLIENTE"
if ($VERSIONE_PACCHETTO -eq $VERSIONE_MANIFEST) { Scrivi "  versione:  $VERSIONE_PACCHETTO" }
else { Scrivi "  versione:  $VERSIONE_PACCHETTO   (nel manifest: $VERSIONE_MANIFEST)" }
Scrivi "  server:    $SERVER"
[Console]::Out.Write("Procedo? [y/n] ")
$RISPOSTA = [Console]::In.ReadLine()
if ($RISPOSTA -cne 'y' -and $RISPOSTA -cne 'Y') {
    Scrivi "Annullato: nessun pacchetto creato."
    exit 1
}

# Con Stop, Windows PowerShell 5.1 trasforma in eccezione anche lo stderr rediretto di un comando
# esterno: attorno a git si torna a Continue e si guarda il codice di uscita.
$ErrorActionPreference = 'Continue'
& git rev-parse --is-inside-work-tree 2>$null | Out-Null
$inRepository = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = 'Stop'
if (-not $inRepository) { Fermo "lo script legge da git i file del Plugin, ma questa cartella non e' un repository." }

$USCITA = "dist/plugin/$CLIENTE"
$CONTENUTO = "$USCITA/contenuto"
$NOME = "${ID}_${APP}.ccx"
$NOME_ZIP = "${ID}_${APP}_" + $VERSIONE_PACCHETTO.Replace('.', '_') + ".zip"
$uscitaCompleta = Join-Path $PSScriptRoot $USCITA
$contenutoCompleto = Join-Path $PSScriptRoot $CONTENUTO
if (Test-Path -LiteralPath $uscitaCompleta) { Remove-Item -LiteralPath $uscitaCompleta -Recurse -Force }
New-Item -ItemType Directory -Path $contenutoCompleto -Force | Out-Null

function Copia-NelPacchetto([string]$relativo) {
    $destinazione = Join-Path $contenutoCompleto $relativo
    $cartella = Split-Path -Parent $destinazione
    if (-not (Test-Path -LiteralPath $cartella)) { New-Item -ItemType Directory -Path $cartella -Force | Out-Null }
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot ("plugin/" + $relativo)) -Destination $destinazione -Force
}

# I file tracciati del Plugin, tranne la cartella Agenzie.
# Una riga per file: con core.quotepath=off git non mette fra virgolette i nomi con spazi o accenti.
$vecchiaCodifica = [Console]::OutputEncoding
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
try { $elenco = @(& git -c core.quotepath=off ls-files -- plugin) }
finally { [Console]::OutputEncoding = $vecchiaCodifica }
foreach ($file in $elenco) {
    $file = ([string]$file).Trim("`r", "`n")
    if (-not $file.StartsWith('plugin/')) { continue }
    $relativo = $file.Substring('plugin/'.Length)
    if ($relativo.StartsWith('Agenzie/')) { continue }
    if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $file) -PathType Leaf)) { continue }
    Copia-NelPacchetto $relativo
}

Copia-NelPacchetto $CUSTOM
$manifest.version = $VERSIONE_PACCHETTO
Salva-Json (Join-Path $contenutoCompleto $percorsoIpconfig) $ipconfig
Salva-Json (Join-Path $contenutoCompleto 'manifest.json') $manifest
[IO.File]::WriteAllText((Join-Path $contenutoCompleto 'clienteAttivo.json'), "{`"ipconfig`":`"$percorsoIpconfig`"}`n", $Utf8SenzaBom)

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipCompleto = Join-Path $uscitaCompleta $NOME
$zip = [System.IO.Compression.ZipFile]::Open($zipCompleto, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    $radice = (Resolve-Path -LiteralPath $contenutoCompleto).ProviderPath.TrimEnd('\', '/')
    foreach ($f in (Get-ChildItem -LiteralPath $radice -Recurse -File -Force)) {
        # Non $nome: PowerShell non distingue le maiuscole, e sovrascriverebbe $NOME del pacchetto.
        $voceZip = $f.FullName.Substring($radice.Length + 1) -replace '\\', '/'
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $voceZip) | Out-Null
    }
}
finally { $zip.Dispose() }

# Lo zip da caricare su FTP, con dentro il solo .ccx, e accanto il manifest sciolto.
$zipFtp = [System.IO.Compression.ZipFile]::Open((Join-Path $uscitaCompleta $NOME_ZIP), [System.IO.Compression.ZipArchiveMode]::Create)
try { [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zipFtp, $zipCompleto, $NOME) | Out-Null }
finally { $zipFtp.Dispose() }
Copy-Item -LiteralPath (Join-Path $contenutoCompleto 'manifest.json') -Destination (Join-Path $uscitaCompleta 'manifest.json') -Force

Scrivi "ok $USCITA/$NOME"
Scrivi "   la copia da cui e' stato creato e' in $CONTENUTO/"
Scrivi "da caricare su FTP:"
Scrivi "   $USCITA/$NOME_ZIP"
Scrivi "   $USCITA/manifest.json"
exit 0
