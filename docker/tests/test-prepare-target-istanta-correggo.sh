#!/usr/bin/env bash
# Test del controllo del segreto condiviso in docker/istanta-correggo/prepare-target.sh.
#
#   bash docker/tests/test-prepare-target-istanta-correggo.sh
#
# Non serve Docker ne' root: lo script gira in una directory di progetto finta,
# creata in una cartella temporanea e cancellata alla fine. Del suo output si
# guardano solo le righe del segreto: il resto (directory dei dati, schemi,
# certificati) qui manca apposta e lo script lo segnala, com'e' giusto.
#
# Verifica che (TASK-c8f3bc15):
#   - fico__secretKey vuota in istanta.env sia un errore: senza, Istanta parte e
#     il login diretto funziona, ma dall'hub di Fidelity non si entra;
#   - fico__secretKey e Fico__Secret di correggo4.env diversi siano un errore,
#     senza che nessuno dei due valori compaia nell'output;
#   - con i due segreti uguali la verifica passi.
set -uo pipefail

qui=$(cd "$(dirname "$0")" && pwd)
radice=$(dirname "$qui")
script="$radice/istanta-correggo/prepare-target.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

falliti=0
verifica() {
    local descrizione="$1" atteso="$2" reale="$3"
    if [ "$atteso" = "$reale" ]; then
        printf '  \033[32mok\033[0m    %s\n' "$descrizione"
    else
        printf '  \033[31mKO\033[0m    %s: atteso [%s], trovato [%s]\n' "$descrizione" "$atteso" "$reale"
        falliti=$((falliti + 1))
    fi
}

# Esegue prepare-target.sh in un progetto finto con i due segreti dati e ne
# lascia l'output, senza colori, in $tmp/<caso>/output.txt.
#   prova CASO SEGRETO_ISTANTA SEGRETO_CORREGGO
prova() {
    local caso="$1" istanta="$2" correggo="$3" dir="$tmp/$1"
    mkdir -p "$dir"
    printf 'COMPOSE_PROJECT_NAME=ptprova%s\n' "$$" > "$dir/release.env"
    printf 'fico__secretKey=%s\r\n' "$istanta" > "$dir/istanta.env"
    {
        printf 'Fico__OlimpoUrl=https://olimpo.esempio.it/olimpo\n'
        printf 'Fico__IstantaUrl=https://istanta.esempio.it\n'
        printf 'Fico__Secret=%s\n' "$correggo"
    } > "$dir/correggo4.env"
    (cd "$dir" && bash "$script" 2>&1) | sed 's/\x1b\[[0-9;]*m//g' > "$dir/output.txt"
}

# Quante righe dell'output del caso contengono il testo
righe() { grep -c -- "$2" "$tmp/$1/output.txt"; }

echo "Segreto di Istanta mancante"
prova vuoto "" "segreto-della-suite"
verifica "fico__secretKey indicata come mancante" 1 "$(righe vuoto 'manca     fico__secretKey in istanta.env')"
verifica "nessun confronto senza il valore di Istanta" 0 "$(righe vuoto 'diversi   fico__secretKey')"

echo "Segreti diversi fra Istanta e Correggo4"
prova diversi "segreto-di-istanta-XYZ" "segreto-di-correggo-QWE"
verifica "fico__secretKey presente" 1 "$(righe diversi 'ok        fico__secretKey')"
verifica "segreti indicati come diversi" 1 "$(righe diversi 'diversi   fico__secretKey di istanta.env e Fico__Secret di correggo4.env')"
verifica "il segreto di Istanta non compare" 0 "$(righe diversi 'segreto-di-istanta-XYZ')"
verifica "il segreto di Correggo4 non compare" 0 "$(righe diversi 'segreto-di-correggo-QWE')"

echo "Segreti uguali (in istanta.env con il CRLF di un file scritto su Windows)"
prova uguali "segreto-della-suite" "segreto-della-suite"
verifica "fico__secretKey presente" 1 "$(righe uguali 'ok        fico__secretKey')"
verifica "nessuna differenza segnalata" 0 "$(righe uguali 'diversi   fico__secretKey')"
verifica "nessun segreto mancante" 0 "$(righe uguali 'manca     fico__secretKey')"

echo
if [ "$falliti" -gt 0 ]; then
    printf '\033[31m%s verifiche fallite.\033[0m\n' "$falliti"
    exit 1
fi
printf '\033[32mTutte le verifiche sono passate.\033[0m\n'
