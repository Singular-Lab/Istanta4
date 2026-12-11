/*
 * TASK-0dd7fb81: le opzioni dell'esportazione verso Correggo, che l'agenzia accende per cliente nelle
 * Impostazioni (chiave settings del SourceCustomPlugin, sezione esportazioneCorreggo):
 *   - intervalloPagine: il campo Pagine della scheda Esporta, "1-4", "3,7,9" o "1-4,7". PDF, pagine e box
 *     inviati sono solo quelli delle pagine indicate; vuoto, tutto il documento come prima;
 *   - promoAlias: il campo Alias della promo. Compilato, il pacchetto porta "promo": { "promoAlias": ... },
 *     che Istanta rimette nella promo composta dal database; serve a un Correggo esterno alla suite, Correggo4
 *     lo ignora. Vuoto, il pacchetto e' quello di prima.
 *   - pagineNascoste + simboloCensura (I20-1316): con la prima accesa e nella seconda la sigla di un logo
 *     dell'archivio Loghi/Bolli, il campo Pagine nascoste, primo della scheda Esporta. Le pagine indicate vanno
 *     nel PDF e nei dati delle pagine coperte dal simbolo (fondo bianco a pagina intera, simbolo ingrandito in
 *     proporzione e centrato), ma senza i loro box: in Correggo non si tocca nessuna loro referenza. La sigla
 *     sta solo nelle Impostazioni; vuoto il campo, l'export e' quello di prima.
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
    PAGINE_NASCOSTE: "pagineNascoste",
    SIMBOLO_CENSURA: "simboloCensura",

    /// Le voci che questa versione del Plugin sa usare.
    VOCI: ["intervalloPagine", "promoAlias", "pagineNascoste", "simboloCensura"],

    /// I20-1316: le voci il cui valore e' un testo, non acceso/spento: la schermata Impostazioni le mostra in un
    /// campo di testo. simboloCensura e' la sigla del logo dell'archivio Loghi/Bolli che copre le pagine nascoste.
    VOCI_TESTO: ["simboloCensura"],

    /// I20-1316: il nome del livello temporaneo, in cima a tutti, su cui l'export copre le pagine nascoste. Si
    /// cancella appena fatto il PDF; se ne resta uno (InDesign interrotto a meta'), all'export dopo si ricrea pulito.
    LIVELLO_CENSURA: "CENSURA_CORREGGO",

    /// Quali campi mostrare nella scheda Esporta: solo per l'export CORREGGO, e solo quelli con la voce
    /// accesa. valoreDi(idSezione, idVoce) e' pluginMiddleware.valoreImpostazione: una voce assente vale spenta.
    opzioniVisibili(codiceExport, valoreDi) {
        const correggo = codiceExport === this.CODICE_EXPORT && typeof valoreDi === "function";
        return {
            intervalloPagine: correggo && valoreDi(this.SEZIONE, this.INTERVALLO_PAGINE) === true,
            promoAlias: correggo && valoreDi(this.SEZIONE, this.PROMO_ALIAS) === true
        };
    },

    /// I20-1316: la sigla del simbolo di censura se il campo Pagine nascoste va mostrato, altrimenti null. Serve
    /// l'export CORREGGO, la voce pagineNascoste accesa e la voce simboloCensura compilata: senza sigla il Plugin
    /// non saprebbe con cosa coprire le pagine, e il campo non compare.
    simboloDiCensura(codiceExport, valoreDi) {
        if (codiceExport !== this.CODICE_EXPORT || typeof valoreDi !== "function"
            || valoreDi(this.SEZIONE, this.PAGINE_NASCOSTE) !== true) {
            return null;
        }
        const sigla = valoreDi(this.SEZIONE, this.SIMBOLO_CENSURA);
        const testo = typeof sigla === "string" ? sigla.trim() : "";
        return testo === "" ? null : testo;
    },

    /// I20-1316: le pagine da coprire, dal testo del campo Pagine nascoste, con le stesse regole del campo Pagine.
    /// Testo vuoto: { pagine: [], errore: null }, cioe' nessuna. Un testo che non e' un intervallo, o una pagina
    /// che il documento non ha, danno l'errore da mostrare all'operatore.
    pagineDaNascondere(testo, nomiPagine, pagineDellIntervallo) {
        const letto = this.pagineDaEsportare(testo, nomiPagine, pagineDellIntervallo);
        return { pagine: letto.errore == null && letto.pagine != null ? letto.pagine : [], errore: letto.errore };
    },

    /// I20-1316: se una pagina, per nome, e' nascosta: va nel PDF coperta, ma senza i suoi box.
    nascondePagina(pagineNascoste, nomePagina) {
        return pagineNascoste != null && pagineNascoste.indexOf(String(nomePagina)) >= 0;
    },

    /// I20-1316: le pagine da coprire nel documento: le nascoste fra quelle che si esportano. Una pagina nascosta
    /// fuori dal campo Pagine non va nel PDF, e non c'e' niente da coprire.
    pagineDaCoprire(pagineNascoste, pagineScelte) {
        return (pagineNascoste || []).filter(nome => this.includePagina(pagineScelte, nome));
    },

    /// I20-1316: il logo del simbolo dalla risposta di Istanta a LoghiBolli/getBySigla, o l'errore da mostrare
    /// all'operatore: { nome, guidId, errore }. Istanta risponde { esito, error, item }, con not_found nell'errore
    /// quando l'archivio Loghi/Bolli non ha quella sigla. Pura.
    logoDelSimbolo(risposta, sigla) {
        const nonTrovato = { nome: null, guidId: null };
        if (risposta == null || typeof risposta !== "object") {
            return Object.assign(nonTrovato, { errore: "Istanta non ha risposto alla richiesta del simbolo di censura «" + sigla + "»" });
        }
        if (risposta.esito !== true) {
            const errore = risposta.error == null ? "" : String(risposta.error);
            if (errore.indexOf("not_found") >= 0) {
                return Object.assign(nonTrovato, { errore: "il simbolo di censura «" + sigla + "» non e' nell'archivio Loghi/Bolli di Istanta: controlla la sigla nelle Impostazioni, sezione Esportazione Correggo" });
            }
            return Object.assign(nonTrovato, { errore: "Istanta non ha restituito il simbolo di censura «" + sigla + "»: " + errore.split("\n")[0] });
        }
        const logo = risposta.item || {};
        if (!logo.nome || !logo.guidId) {
            return Object.assign(nonTrovato, { errore: "il simbolo di censura «" + sigla + "» dell'archivio Loghi/Bolli non ha un file" });
        }
        return { nome: String(logo.nome), guidId: String(logo.guidId), errore: null };
    },

    /// I20-1316: come piazzare il simbolo su una pagina di bounds [y1, x1, y2, x2] (quelli di InDesign), dato il
    /// suo ingombro { larghezza, altezza }: il fattore che lo ingrandisce (o rimpicciolisce) in proporzione finche'
    /// tocca il primo lato della pagina, e l'angolo in alto a sinistra { x, y } che lo centra. Pura.
    simboloCentrato(boundsPagina, ingombro) {
        const larghezzaPagina = boundsPagina[3] - boundsPagina[1];
        const altezzaPagina = boundsPagina[2] - boundsPagina[0];
        const fattore = ingombro != null && ingombro.larghezza > 0 && ingombro.altezza > 0
            ? Math.min(larghezzaPagina / ingombro.larghezza, altezzaPagina / ingombro.altezza)
            : 1;
        const larghezza = (ingombro != null ? ingombro.larghezza : 0) * fattore;
        const altezza = (ingombro != null ? ingombro.altezza : 0) * fattore;
        return {
            fattore: fattore,
            x: boundsPagina[1] + (larghezzaPagina - larghezza) / 2,
            y: boundsPagina[0] + (altezzaPagina - altezza) / 2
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
