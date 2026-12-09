/*
 * I20-1308: stili di oggetto ed elementi tolti dal box, a condizione.
 *
 * Nel format nuovo di Edro21 i box con il logo di un marchio (Artisti della Qualita', Buono del Paese,
 * Scelte di Benessere) cambiano la base: prende lo stile di oggetto del marchio e perde margine_base.
 * Prima queste cose le faceva il custom.js dell'agenzia; ora una voce del CssFramework le dichiara,
 * con le condizioni di sempre (qui: il logo del marchio presente nel box).
 *
 *   "stiliOggetto": [{ "nomeGruppo": "base_SDB", "elementi": ["base"], "stile": "base_A-P_SDB",
 *                      "listSetCondizioni": [{ "setCondizioni": [{ "elementiDaTrovare": ["*Logo_SDB*"] }] }] }]
 *   "rimozioni":    [{ "nomeGruppo": "margine_SDB", "elementi": ["margine_base"], "listSetCondizioni": [...] }]
 *
 * Le regole si cercano come la regola disattiva: nelle quattro voci del box, dalla meno alla piu'
 * specifica, e una regola sostituisce le omonime (stesso nomeGruppo) delle voci piu' generali.
 * Le etichette degli elementi accettano l'asterisco.
 *
 * Qui soltanto il piano, puro. CssFramework lo esegue sul documento (applicaStiliERimozioni), prima
 * della mappa del box e del ridimensionamento: un elemento tolto non conta per le regole che seguono.
 *
 * Esecuzione dei test: node --test tests/plugin/*.test.js
 */

const sovrastrutture = require('./sovrastrutture');

const cssStiliERimozioni = {

    /// Le etichette di una regola: stringhe non vuote, senza spazi intorno.
    etichette(elementi) {
        return (Array.isArray(elementi) ? elementi : [])
            .filter(e => typeof e === "string" && e.trim() !== "")
            .map(e => e.trim());
    },

    /// Una regola stiliOggetto letta dalla configurazione: { nomeGruppo, elementi, stile,
    /// listSetCondizioni }. Null se non ha elementi o stile.
    normalizzaStile(regola) {
        if (regola == null || typeof regola !== "object") {
            return null;
        }
        const elementi = cssStiliERimozioni.etichette(regola.elementi);
        const stile = typeof regola.stile === "string" ? regola.stile.trim() : "";
        if (elementi.length === 0 || stile === "") {
            return null;
        }
        return {
            nomeGruppo: typeof regola.nomeGruppo === "string" ? regola.nomeGruppo : "",
            elementi: elementi,
            stile: stile,
            listSetCondizioni: Array.isArray(regola.listSetCondizioni) ? regola.listSetCondizioni : null
        };
    },

    /// Una regola rimozioni letta dalla configurazione: { nomeGruppo, elementi, listSetCondizioni }.
    /// Null se non ha elementi.
    normalizzaRimozione(regola) {
        if (regola == null || typeof regola !== "object") {
            return null;
        }
        const elementi = cssStiliERimozioni.etichette(regola.elementi);
        if (elementi.length === 0) {
            return null;
        }
        return {
            nomeGruppo: typeof regola.nomeGruppo === "string" ? regola.nomeGruppo : "",
            elementi: elementi,
            listSetCondizioni: Array.isArray(regola.listSetCondizioni) ? regola.listSetCondizioni : null
        };
    },

    /// Le regole di una chiave ("stiliOggetto" o "rimozioni") dalle voci del box, dalla meno alla piu'
    /// specifica: la regola di una voce piu' specifica sostituisce le omonime. Le regole non valide si
    /// scartano.
    regoleDelBox(vociDallaMenoSpecifica, chiave) {
        const normalizza = chiave === "stiliOggetto" ? cssStiliERimozioni.normalizzaStile : cssStiliERimozioni.normalizzaRimozione;
        let regole = [];
        (Array.isArray(vociDallaMenoSpecifica) ? vociDallaMenoSpecifica : []).forEach(voce => {
            if (voce != null && Array.isArray(voce[chiave])) {
                regole = sovrastrutture.sostituisciPerNome(regole, voce[chiave]);
            }
        });
        return regole.map(normalizza).filter(r => r != null);
    },

    /// L'espressione di un'etichetta con l'asterisco, intera.
    espressione(etichetta) {
        const escaped = etichetta.replace(/[-\/\\^$+?.()|[\]{}]/g, '\\$&');
        return new RegExp('^' + escaped.replace(/\*/g, '.*') + '$');
    },

    /// Vero se l'etichetta di un elemento del box (gia' senza prefissi) e' fra quelle della regola.
    nominaElemento(regola, etichetta) {
        if (regola == null || typeof etichetta !== "string" || etichetta === "") {
            return false;
        }
        return regola.elementi.some(e => cssStiliERimozioni.espressione(e).test(etichetta));
    }
};

module.exports = cssStiliERimozioni;
