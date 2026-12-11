/*
 * TASK-85ee9339: le etichette di impaginazione.
 *
 * Segnali con un nome che un passo della composizione di un box accende quando accade qualcosa
 * (oggi: la variante delle simulazioni del fix foto che vince) e che i passi successivi leggono
 * come condizione del CssFramework (etichetteImpaginazioneDaTrovare / DaNonTrovare). Vivono in una
 * "lavagna" che dura una sessione di composizione del box: CssFramework la apre e la chiude, qui
 * c'e' solo la parte pura, verificabile con node --test. Qui sta anche il loro primo lettore, le
 * segnalazioni condizionali delle voci del CssFramework (segnalazioniDelBox).
 *
 * Una lavagna e' { etichette: [nomi], letturaValida: bool, avvisate: [nomi] }: letturaValida dice
 * se chi accende ha gia' avuto la possibilita' di farlo (dal fix foto in poi); prima, chi legge
 * vede tutto spento e la console lo avvisa una volta per nome (daAvvisare).
 */
const etichettaSegnalazioni = require('../segnalazioni/etichetta');

var etichetteImpaginazione = (function () {

    function nuova() {
        return { etichette: [], letturaValida: false, avvisate: [] };
    }

    /// I nomi di un elenco dei dati: stringhe non vuote, senza spazi ai bordi, ognuna una volta.
    function normalizzaElenco(valori) {
        var esito = [];
        (Array.isArray(valori) ? valori : []).forEach(function (v) {
            if (typeof v !== "string") {
                return;
            }
            var nome = v.trim();
            if (nome !== "" && esito.indexOf(nome) < 0) {
                esito.push(nome);
            }
        });
        return esito;
    }

    /// Accende i nomi sulla lavagna; restituisce quelli che prima erano spenti. Senza lavagna, niente.
    function accendi(lavagna, nomi) {
        if (lavagna == null) {
            return [];
        }
        var nuove = normalizzaElenco(nomi).filter(function (n) { return lavagna.etichette.indexOf(n) < 0; });
        nuove.forEach(function (n) { lavagna.etichette.push(n); });
        return nuove;
    }

    function elenco(lavagna) {
        return lavagna != null && Array.isArray(lavagna.etichette) ? lavagna.etichette.slice() : [];
    }

    /// Una copia indipendente, per salvare lo stato nelle simulazioni del fix foto.
    function copia(lavagna) {
        if (lavagna == null) {
            return null;
        }
        return {
            etichette: elenco(lavagna),
            letturaValida: lavagna.letturaValida === true,
            avvisate: Array.isArray(lavagna.avvisate) ? lavagna.avvisate.slice() : []
        };
    }

    /// Rimette nella lavagna lo stato di una copia, sul posto: la lavagna e' anche il gettone della
    /// sessione, e deve restare lo stesso oggetto. Senza l'una o l'altra non fa niente.
    function ripristina(lavagna, salvata) {
        if (lavagna == null || salvata == null) {
            return;
        }
        var stato = copia(salvata);
        lavagna.etichette = stato.etichette;
        lavagna.letturaValida = stato.letturaValida;
        lavagna.avvisate = stato.avvisate;
    }

    /// Come CssFramework.makeRegexFromGroupName (e selezioneFoto.espressione): l'asterisco vale
    /// qualunque testo, il resto e' letterale e le maiuscole contano.
    function espressione(modello) {
        var testo = String(modello).replace(/[-\/\\^$+?.()|[\]{}]/g, "\\$&").replace(/\*/g, ".*");
        return new RegExp("^" + testo + "$");
    }

    function accesa(lavagna, modello) {
        var regola = espressione(modello);
        return elenco(lavagna).some(function (n) { return regola.test(n); });
    }

    /// Le etichette di impaginazione che la condizione chiede, accese o spente.
    function nomiLetti(condizione) {
        if (condizione == null || typeof condizione !== "object") {
            return [];
        }
        return normalizzaElenco([].concat(condizione.etichetteImpaginazioneDaTrovare || [], condizione.etichetteImpaginazioneDaNonTrovare || []));
    }

    /// La parte della condizione sulle etichette di impaginazione: tutte quelle da trovare accese,
    /// nessuna di quelle da non trovare. Vera se non ne chiede. Fuori sessione (lavagna null) e'
    /// tutto spento. Pura.
    function parteEtichetteVera(condizione, lavagna) {
        if (nomiLetti(condizione).length === 0) {
            return true;
        }
        return normalizzaElenco(condizione.etichetteImpaginazioneDaTrovare).every(function (m) { return accesa(lavagna, m); })
            && !normalizzaElenco(condizione.etichetteImpaginazioneDaNonTrovare).some(function (m) { return accesa(lavagna, m); });
    }

    /// I nomi da avvisare ora: letti su una lavagna su cui ancora nessuno ha potuto accendere niente,
    /// una volta per nome e per sessione. La lavagna ricorda quelli gia' avvisati.
    function daAvvisare(lavagna, condizione) {
        if (lavagna == null || lavagna.letturaValida === true) {
            return [];
        }
        var nomi = nomiLetti(condizione).filter(function (n) { return lavagna.avvisate.indexOf(n) < 0; });
        nomi.forEach(function (n) { lavagna.avvisate.push(n); });
        return nomi;
    }

    /// Le segnalazioni condizionali delle voci del box, dalla piu' forte alla piu' debole: una per
    /// testo, senza quelle col testo vuoto; la gravita' e' una di quelle del bollino, warning se manca
    /// o non lo e'. Pura.
    function segnalazioniDelBox(voci) {
        var regole = [];
        (Array.isArray(voci) ? voci : []).forEach(function (voce) {
            if (voce == null || !Array.isArray(voce.segnalazioniCondizionali)) {
                return;
            }
            voce.segnalazioniCondizionali.forEach(function (regola) {
                var testo = regola != null && typeof regola.testo === "string" ? regola.testo.trim() : "";
                if (testo === "" || regole.some(function (r) { return r.testo === testo; })) {
                    return;
                }
                var gravita = regola.gravita != null ? String(regola.gravita).trim().toLowerCase() : "";
                regole.push({
                    testo: testo,
                    gravita: Object.prototype.hasOwnProperty.call(etichettaSegnalazioni.ORDINE_GRAVITA, gravita) ? gravita : "warning",
                    listSetCondizioni: Array.isArray(regola.listSetCondizioni) ? regola.listSetCondizioni : []
                });
            });
        });
        return regole;
    }

    return {
        nuova: nuova,
        normalizzaElenco: normalizzaElenco,
        accendi: accendi,
        elenco: elenco,
        copia: copia,
        ripristina: ripristina,
        accesa: accesa,
        parteEtichetteVera: parteEtichetteVera,
        daAvvisare: daAvvisare,
        segnalazioniDelBox: segnalazioniDelBox
    };
})();

module.exports = etichetteImpaginazione;
