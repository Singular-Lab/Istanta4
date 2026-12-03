/*
 * TASK-0dd7fb81: le opzioni dell'esportazione verso Correggo, che l'agenzia accende per cliente nelle
 * Impostazioni (chiave settings del SourceCustomPlugin, sezione esportazioneCorreggo):
 *   - intervalloPagine: il campo Pagine della scheda Esporta, "1-4", "3,7,9" o "1-4,7". PDF, pagine e box
 *     inviati sono solo quelli delle pagine indicate; vuoto, tutto il documento come prima;
 *   - promoAlias: il campo Alias della promo. Compilato, il pacchetto porta "promo": { "promoAlias": ... },
 *     che Istanta rimette nella promo composta dal database; serve a un Correggo esterno alla suite, Correggo4
 *     lo ignora. Vuoto, il pacchetto e' quello di prima.
 * Valgono solo per il tipo di export CORREGGO: con gli altri i campi non compaiono e non contano.
 *
 * Modulo puro, senza dipendenze: l'intervallo lo legge confronti.pagineDellIntervallo, lo stesso dello
 * svuotamento, che il chiamante passa. Usato da ficoProcess e dalla schermata Impostazioni.
 */

const EsportazioneCorreggo = {

    CODICE_EXPORT: "CORREGGO",
    SEZIONE: "esportazioneCorreggo",
    TIPO_VOCE: "opzioneExportCorreggo",
    INTERVALLO_PAGINE: "intervalloPagine",
    PROMO_ALIAS: "promoAlias",

    /// Le voci che questa versione del Plugin sa usare.
    VOCI: ["intervalloPagine", "promoAlias"],

    /// Quali campi mostrare nella scheda Esporta: solo per l'export CORREGGO, e solo quelli con la voce
    /// accesa. valoreDi(idSezione, idVoce) e' pluginMiddleware.valoreImpostazione: una voce assente vale spenta.
    opzioniVisibili(codiceExport, valoreDi) {
        const correggo = codiceExport === this.CODICE_EXPORT && typeof valoreDi === "function";
        return {
            intervalloPagine: correggo && valoreDi(this.SEZIONE, this.INTERVALLO_PAGINE) === true,
            promoAlias: correggo && valoreDi(this.SEZIONE, this.PROMO_ALIAS) === true
        };
    },

    /// Le pagine da esportare, dal testo del campo Pagine e dai nomi delle pagine del documento, nell'ordine
    /// del documento. Testo vuoto: { pagine: null, errore: null }, cioe' tutte. Un testo che non e' un
    /// intervallo, o una pagina che il documento non ha, danno l'errore da mostrare all'operatore.
    /// pagineDellIntervallo e' confronti.pagineDellIntervallo: { pagine: [numeri], errore }.
    pagineDaEsportare(testo, nomiPagine, pagineDellIntervallo) {
        const intero = testo == null ? "" : String(testo).trim();
        if (intero === "") {
            return { pagine: null, errore: null };
        }
        const letto = pagineDellIntervallo(intero);
        if (letto.errore != null) {
            return { pagine: null, errore: letto.errore };
        }
        const nomi = (nomiPagine || []).map(n => String(n));
        const mancanti = letto.pagine.filter(n => nomi.indexOf(String(n)) < 0);
        if (mancanti.length > 0) {
            return { pagine: null, errore: "il documento non ha " + (mancanti.length == 1 ? "la pagina " : "le pagine ") + mancanti.join(", ") };
        }
        const richieste = letto.pagine.map(n => String(n));
        return { pagine: nomi.filter(n => richieste.indexOf(n) >= 0), errore: null };
    },

    /// Se una pagina, per nome, va esportata: con pagine null (campo vuoto) tutte.
    includePagina(pagine, nomePagina) {
        return pagine == null || pagine.indexOf(String(nomePagina)) >= 0;
    },

    /// Il pageRange del PDF di InDesign: i nomi delle pagine separati da virgola, "" per tutto il documento.
    pageRange(pagine) {
        return pagine == null ? "" : pagine.join(",");
    },

    /// La sezione promo del pacchetto: { promoAlias } con l'alias senza spazi ai lati, null senza alias.
    promoDelPacchetto(alias) {
        const testo = alias == null ? "" : String(alias).trim();
        return testo === "" ? null : { promoAlias: testo };
    }
};

module.exports = EsportazioneCorreggo;
