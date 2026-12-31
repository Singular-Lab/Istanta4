/*
 * TASK-4a7463f3: i tipi di export della lavorazione aperta, riletti da Istanta.
 *
 * Il Plugin tiene in lavorazioni.json una copia del kit di quando la lavorazione e' iniziata, tipi di export
 * compresi, e la scheda Esporta offre quelli. In Fidelity i tipi di un kit avviato si possono cambiare: con il
 * pulsante accanto alla tendina il Plugin chiede a Istanta quelli di adesso (GET FicoProcess/getTipiDiExportLavorazione)
 * e li mette al posto dei suoi. Senza una risposta valida restano quelli salvati. TASK-a9aae73c: parte solo dal
 * pulsante, mai da solo.
 *
 * Qui sta cio' che si decide senza InDesign e senza DOM; la richiesta e la tendina stanno in ficoProcess.
 */

const TipiExportLavorazione = {

    /// Com'e' finita la risincronizzazione chiesta dall'operatore.
    ESITO: {
        AGGIORNATI: "aggiornati",
        INVARIATI: "invariati",
        NON_LETTI: "non_letti",
        DOCUMENTO_CAMBIATO: "documento_cambiato",
        SENZA_LAVORAZIONE: "senza_lavorazione"
    },

    /// Cosa dire all'operatore per un esito: { testo, stile, secondi } di messaggioUtente.
    messaggio(esito) {
        switch (esito) {
            case this.ESITO.AGGIORNATI:
                return { testo: "Tipi di esportazione aggiornati", stile: "success", secondi: 4 };
            case this.ESITO.INVARIATI:
                return { testo: "I tipi di esportazione erano già aggiornati", stile: "info", secondi: 4 };
            case this.ESITO.DOCUMENTO_CAMBIATO:
                return { testo: "Code FIP-32 Tipi di esportazione non aggiornati: il documento è cambiato durante la lettura", stile: "warning", secondi: 8 };
            case this.ESITO.SENZA_LAVORAZIONE:
                return { testo: "Code FIP-32 Tipi di esportazione non aggiornati: il documento non ha una lavorazione", stile: "warning", secondi: 8 };
            default:
                return { testo: "Code FIP-32 Tipi di esportazione non aggiornati: lettura da Istanta non riuscita. Restano quelli di prima", stile: "warning", secondi: 8 };
        }
    },

    /// I tipi di export della risposta di Istanta; null se la risposta non li porta (lavorazione non trovata,
    /// errore, elenco vuoto o senza identificativi): chi chiama tiene i suoi.
    daRisposta(risposta) {
        if (risposta == null || risposta.esito !== true || !Array.isArray(risposta.tipiDiExportInKit)) {
            return null;
        }
        const tipi = risposta.tipiDiExportInKit.filter(tipo => tipo != null && tipo.tipoDiExportGuidID);
        return tipi.length > 0 ? tipi : null;
    },

    /// Il Meta (gia' letto, non la stringa) con i tipi dati, senza toccare quello ricevuto. Un kit maschera li ha
    /// anche dentro maschera.
    conTipi(meta, tipi) {
        const nuovo = Object.assign({}, meta, { tipiDiExportInKit: tipi });
        if (meta != null && meta.maschera != null && typeof meta.maschera === "object") {
            nuovo.maschera = Object.assign({}, meta.maschera, { tipiDiExportInKit: tipi });
        }
        return nuovo;
    },

    /// La voce di lavorazioni.json con i tipi dati nel suo Meta, che e' una stringa JSON; null se non c'e' niente da
    /// riscrivere: la voce e' di un'altra lavorazione, il Meta non si legge, o i tipi sono gia' quelli.
    voceConTipi(voce, idLavorazione, tipi) {
        if (voce == null || voce.id != idLavorazione || voce.details == null || typeof voce.details.meta !== "string") {
            return null;
        }
        let meta = null;
        try {
            meta = JSON.parse(voce.details.meta);
        }
        catch (e) {
            return null;
        }
        if (meta == null || JSON.stringify(meta.tipiDiExportInKit) === JSON.stringify(tipi)) {
            return null;
        }
        return Object.assign({}, voce, {
            details: Object.assign({}, voce.details, { meta: JSON.stringify(this.conTipi(meta, tipi)) })
        });
    },

    /// Vero se i due elenchi di guid hanno le stesse voci nello stesso ordine: la tendina non va ridisegnata.
    stessiGuid(prima, dopo) {
        return Array.isArray(prima) && Array.isArray(dopo) && prima.length === dopo.length
            && prima.every((guid, i) => guid === dopo[i]);
    }
};

module.exports = TipiExportLavorazione;
