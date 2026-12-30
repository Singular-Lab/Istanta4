/*
 * I20-1293: la schermata Impostazioni, aperta dal pulsante con l'ingranaggio in testata.
 *
 * Mostra due cose:
 *   - le sezioni e le voci che il plugin di agenzia dichiara nella chiave settings del suo
 *     SourceCustomPlugin (pluginMiddleware.getImpostazioni), nell'ordine dichiarato. Oggi c'e' la sezione
 *     Sincronizzazioni: una voce per gruppo di file di lavoro di SingularData; accesa, la postazione che
 *     scrive quel file lo scrive anche nelle cartelle delle altre postazioni (Utility.scriviFileDiLavoro).
 *     Il valore vero sta solo su Istanta: una voce modificabile cambiata qui si salva nel SourceCustomPlugin
 *     (pluginMiddleware.salvaImpostazione); le altre postazioni la vedono premendo Aggiorna, che riscarica la
 *     configurazione (pluginMiddleware.aggiornaImpostazioni);
 *   - la sezione Percorsi della lavorazione, che non viene dal SourceCustomPlugin: Links e Loghi del
 *     documento aperto, letti dalla sua voce in lavorazioni.json, con "Scegli..." che li cambia come la
 *     finestra delle cartelle all'apertura (impostaPercorsiDiSistema).
 *
 * I20-1294: senza sezioni da mostrare (Edro21 non dichiara settings) la schermata non ha Aggiorna, che non
 * servirebbe, e al posto delle sezioni spiega che le sincronizzazioni non sono attive (TESTO_SENZA_IMPOSTAZIONI).
 *
 * settings e' JSON libero: una voce di un tipo, o con un id, che questa versione del Plugin non sa
 * gestire compare disattivata, con la scritta, e non impedisce di mostrare le altre.
 *
 * Usa le globali di indexNew come gli altri moduli: $, Utility, pluginMiddleware, idMacchina,
 * riferimentoLavorazioneAperta, impostaPercorsiDiSistema, messaggioUtente, showLoading, hideLoading.
 * sezioniDaMostrare e percorsiDellaVoce sono pure.
 *
 * TASK-0dd7fb81: gestisce anche le voci della sezione Esportazione Correggo (tipo opzioneExportCorreggo), che
 * accendono i campi Pagine e Alias della promo della scheda Esporta (esportazioneCorreggo.js).
 *
 * I20-1316: e la voce simboloCensura, che non e' acceso/spento ma un testo, la sigla del logo che copre le pagine
 * nascoste: la schermata la mostra in un campo di testo e la salva su Istanta quando l'operatore esce dal campo.
 */

const EsportazioneCorreggo = require("../esportazioneCorreggo");

const SchermataImpostazioni = {

    ID_SCHEDA: "TabImpostazioni",
    ID_CONTENITORE: "contenitoreImpostazioni",

    /// La scritta delle voci che questa versione del Plugin non gestisce.
    TESTO_NON_GESTITA: "non gestita da questa versione del Plugin",

    /// I20-1294: il testo al posto delle sezioni, quando il cliente non ne dichiara. Senza titolo: sono
    /// impostazioni di sistema, non dell'agenzia.
    TESTO_SENZA_IMPOSTAZIONI: "Le sincronizzazioni dei file di SingularData non sono attive: ogni postazione salva i suoi file di lavoro solo nella propria cartella.",

    /// I20-1294: Aggiorna c'e' solo quando ci sono sezioni da mostrare: senza, non ha niente da riscaricare. Pura.
    conAggiorna(sezioni) {
        return Array.isArray(sezioni) && sezioni.length > 0;
    },

    /// I tipi di voce che la schermata sa mostrare, e per ognuno se una voce di quel tipo e' gestita.
    /// vociSincronizzazione sono le voci che il Plugin sa sincronizzare (Utility.VOCI_SINCRONIZZAZIONE).
    TIPI_GESTITI: {
        sincronizzazione: (voce, vociSincronizzazione) =>
            vociSincronizzazione != null && Object.prototype.hasOwnProperty.call(vociSincronizzazione, voce.id),
        //TASK-0dd7fb81: le opzioni dell'export Correggo (campo Pagine, alias della promo) della scheda Esporta.
        [EsportazioneCorreggo.TIPO_VOCE]: (voce) => EsportazioneCorreggo.VOCI.indexOf(voce.id) >= 0
    },

    /// Le sezioni di settings come le mostra la schermata, nell'ordine dichiarato: per ogni voce il valore
    /// su questa postazione (valoreDi(idSezione, idVoce)), se e' gestita e se l'operatore la puo' cambiare.
    /// Voci e sezioni nascoste (visibile: false) non compaiono. Pura.
    sezioniDaMostrare(settings, valoreDi, vociSincronizzazione) {
        if (settings == null || !Array.isArray(settings.sezioni)) {
            return [];
        }
        return settings.sezioni
            .filter(sezione => sezione != null && sezione.visibile !== false)
            .map(sezione => ({
                id: sezione.id,
                titolo: sezione.titolo != null ? String(sezione.titolo) : String(sezione.id || ""),
                descrizione: sezione.descrizione != null ? String(sezione.descrizione) : "",
                voci: (Array.isArray(sezione.voci) ? sezione.voci : [])
                    .filter(voce => voce != null && voce.visibile !== false)
                    .map(voce => {
                        const regola = SchermataImpostazioni.TIPI_GESTITI[voce.tipo];
                        const gestita = typeof regola === "function" && regola(voce, vociSincronizzazione) === true;
                        return {
                            id: voce.id,
                            tipo: voce.tipo,
                            etichetta: voce.etichetta != null ? String(voce.etichetta) : String(voce.id || ""),
                            descrizione: voce.descrizione != null ? String(voce.descrizione) : "",
                            gestita: gestita,
                            modificabile: gestita && voce.modificabile === true,
                            //I20-1316: una voce con valore testo (EsportazioneCorreggo.VOCI_TESTO) si scrive, non si spunta.
                            testo: voce.tipo === EsportazioneCorreggo.TIPO_VOCE && EsportazioneCorreggo.VOCI_TESTO.indexOf(voce.id) >= 0,
                            valore: valoreDi(sezione.id, voce.id)
                        };
                    })
            }));
    },

    /// Links e Loghi di una voce di lavorazioni.json; null senza voce (nessuna lavorazione aperta). Pura.
    percorsiDellaVoce(voce) {
        if (voce == null) {
            return null;
        }
        return {
            links: voce.pathLinks != null ? String(voce.pathLinks) : "",
            loghi: voce.pathLoghi != null ? String(voce.pathLoghi) : ""
        };
    },

    /// Se la scheda Impostazioni e' quella aperta.
    aperta() {
        const scheda = typeof document !== "undefined" ? document.getElementById(this.ID_SCHEDA) : null;
        return scheda != null && scheda.style.display == "block";
    },

    /// Ridisegna la schermata se e' aperta: al cambio di documento e dopo l'apertura della lavorazione.
    async aggiornaSeAperta() {
        if (this.aperta()) {
            await this.mostra();
        }
    },

    /// Links e Loghi della lavorazione aperta, dalla voce del documento nel file delle lavorazioni di
    /// questa postazione; null se non c'e' una lavorazione aperta.
    async _percorsiLavorazioneAperta() {
        try {
            const aperta = await riferimentoLavorazioneAperta();
            const voce = Utility.voceLavorazioneDellaPostazione(aperta.base, idMacchina(), aperta.docName, aperta.libro);
            return this.percorsiDellaVoce(voce);
        }
        catch (e) {
            console.error("I20-1293: percorsi della lavorazione non letti: " + e);
            return null;
        }
    },

    async mostra() {
        const contenitore = $("#" + this.ID_CONTENITORE);
        contenitore.empty();
        const sezioni = this.sezioniDaMostrare(pluginMiddleware.getImpostazioni(),
            (idSezione, idVoce) => pluginMiddleware.valoreImpostazione(idSezione, idVoce),
            Utility.VOCI_SINCRONIZZAZIONE);
        if (this.conAggiorna(sezioni)) {
            contenitore.append(this._barraAggiorna());
            sezioni.forEach(sezione => contenitore.append(this._sezione(sezione)));
        }
        else {
            //I20-1294: il cliente non dichiara impostazioni: lo si dice, e Aggiorna non c'e'.
            const riquadro = this._riquadro("", this.TESTO_SENZA_IMPOSTAZIONI);
            riquadro.attr("data-sezione", "senzaImpostazioni");
            contenitore.append(riquadro);
        }
        contenitore.append(this._sezionePercorsi(await this._percorsiLavorazioneAperta()));
    },

    /// Il pulsante Aggiorna, in cima: riscarica le Impostazioni da Istanta.
    _barraAggiorna() {
        const barra = $('<div style="display: flex; flex-direction: row; justify-content: flex-end; margin: 0 8px 8px 0;"></div>');
        const aggiorna = $('<button id="aggiornaImpostazioni">Aggiorna</button>');
        aggiorna.attr("title", "Riscarica le impostazioni da Istanta, se sono state cambiate da un'altra postazione");
        aggiorna.on("click", () => this.aggiorna());
        barra.append(aggiorna);
        return barra;
    },

    /// Aggiorna: riscarica da Istanta la configurazione del cliente e ridisegna la schermata con i valori nuovi.
    async aggiorna() {
        showLoading("Aggiornamento delle impostazioni");
        try {
            await pluginMiddleware.aggiornaImpostazioni();
            messaggioUtente("Impostazioni aggiornate da Istanta", "success");
        }
        catch (e) {
            messaggioUtente("Code IMP-02 Impostazioni non aggiornate da Istanta: " + e, "error");
        }
        finally {
            hideLoading();
            await this.mostra();
        }
    },

    _riquadro(titolo, descrizione) {
        const riquadro = $('<div class="impostazioniSezione" style="margin: 0 8px 14px 0; padding: 8px 10px; border: 1px solid #666; border-radius: 4px; color: white;"></div>');
        //I20-1294: il riquadro senza impostazioni non ha titolo.
        if (titolo) {
            riquadro.append($('<div style="font-size: 13px; font-weight: bold; margin-bottom: 4px;"></div>').text(titolo));
        }
        if (descrizione) {
            //Senza titolo il testo e' tutto il riquadro: un po' piu' grande, senza spazio sotto.
            const stile = titolo ? "font-size: 11px; color: #cfcfcf; margin-bottom: 8px;" : "font-size: 12px; color: #cfcfcf;";
            riquadro.append($('<div style="' + stile + '"></div>').text(descrizione));
        }
        return riquadro;
    },

    _sezione(sezione) {
        const riquadro = this._riquadro(sezione.titolo, sezione.descrizione);
        riquadro.attr("data-sezione", sezione.id);
        sezione.voci.forEach(voce => riquadro.append(this._voce(sezione.id, voce)));
        return riquadro;
    },

    _voce(idSezione, voce) {
        if (voce.testo) {
            return this._voceTesto(idSezione, voce);
        }
        const riga = $('<div class="impostazioniVoce" style="display: flex; flex-direction: row; align-items: center; margin: 4px 0;"></div>');
        riga.attr("data-voce", voce.id);
        const casella = $('<input type="checkbox" style="margin-right: 6px;">');
        casella.prop("checked", voce.valore === true);
        casella.prop("disabled", !voce.modificabile);
        if (voce.modificabile) {
            casella.on("change", () => this.cambiaVoce(idSezione, voce.id, casella.prop("checked") === true));
        }
        riga.append(casella);
        const testo = $('<div style="font-size: 12px;"></div>').text(voce.etichetta);
        if (!voce.gestita) {
            testo.css("color", "#9e9e9e");
            testo.append($('<span style="font-size: 10px; font-style: italic; margin-left: 6px;"></span>').text("(" + this.TESTO_NON_GESTITA + ")"));
        }
        riga.append(testo);
        if (voce.descrizione) {
            riga.attr("title", voce.descrizione);
        }
        return riga;
    },

    /// I20-1316: una voce con valore testo (la sigla del simbolo di censura): l'etichetta e sotto il campo, largo la
    /// riga. Si salva quando l'operatore esce dal campo, solo se il testo e' cambiato.
    _voceTesto(idSezione, voce) {
        const riga = $('<div class="impostazioniVoce" style="display: flex; flex-direction: column; margin: 4px 0;"></div>');
        riga.attr("data-voce", voce.id);
        const testo = $('<div style="font-size: 12px; margin-bottom: 2px;"></div>').text(voce.etichetta);
        if (!voce.gestita) {
            testo.css("color", "#9e9e9e");
            testo.append($('<span style="font-size: 10px; font-style: italic; margin-left: 6px;"></span>').text("(" + this.TESTO_NON_GESTITA + ")"));
        }
        riga.append(testo);
        const campo = $('<input type="text" style="width: 100%; height: 28px; font-size: 13px; box-sizing: border-box;">');
        campo.val(typeof voce.valore === "string" ? voce.valore : "");
        campo.prop("disabled", !voce.modificabile);
        if (voce.modificabile) {
            campo.on("change", () => {
                const nuovo = String(campo.val() == null ? "" : campo.val()).trim();
                const attuale = pluginMiddleware.valoreImpostazione(idSezione, voce.id);
                if (nuovo !== (typeof attuale === "string" ? attuale : "")) {
                    this.cambiaVoce(idSezione, voce.id, nuovo);
                }
            });
        }
        riga.append(campo);
        if (voce.descrizione) {
            riga.attr("title", voce.descrizione);
        }
        return riga;
    },

    /// L'operatore cambia una voce modificabile: si salva nel SourceCustomPlugin su Istanta. Mentre salva la
    /// casella resta ferma; poi mostra il valore che vale davvero, quello di prima se Istanta non l'ha salvato.
    /// I20-1316: per una voce testo il campo mostra il testo che vale davvero.
    async cambiaVoce(idSezione, idVoce, valore) {
        const casella = $("#" + this.ID_CONTENITORE).find('[data-sezione="' + idSezione + '"] [data-voce="' + idVoce + '"] input');
        casella.prop("disabled", true);
        try {
            const esito = await pluginMiddleware.salvaImpostazione(idSezione, idVoce, valore);
            if (!esito.esito) {
                messaggioUtente("Code IMP-01 Impostazione " + idSezione + "." + idVoce + " non salvata su Istanta: " + esito.errore, "error");
            }
        }
        finally {
            const vale = pluginMiddleware.valoreImpostazione(idSezione, idVoce);
            if (typeof valore === "string") {
                casella.val(typeof vale === "string" ? vale : "");
            }
            else {
                casella.prop("checked", vale === true);
                //IST-611: la stessa voce mostrata altrove (la casella "Pubblica solo il PDF" della scheda Esporta,
                //con data-impostazione="sezione.voce") prende il valore che vale davvero.
                $('input[data-impostazione="' + idSezione + "." + idVoce + '"]').prop("checked", vale === true);
            }
            casella.prop("disabled", false);
        }
    },

    _sezionePercorsi(percorsi) {
        const riquadro = this._riquadro("Percorsi della lavorazione", "");
        riquadro.attr("data-sezione", "percorsiLavorazione");
        if (percorsi == null) {
            riquadro.append($('<div style="font-size: 12px; color: #cfcfcf;"></div>').text("Nessuna lavorazione aperta."));
            return riquadro;
        }
        riquadro.append(this._percorso("links", "Links", percorsi.links, 0));
        riquadro.append(this._percorso("loghi", "Loghi", percorsi.loghi, 1));
        return riquadro;
    },

    /// Una riga dei percorsi: etichetta, percorso intero (va a capo se e' lungo) e "Scegli...".
    /// tipo e' quello di impostaPercorsiDiSistema: 0 Links, 1 Loghi.
    _percorso(id, etichetta, valore, tipo) {
        const riga = $('<div style="display: flex; flex-direction: row; align-items: center; margin: 4px 0;"></div>');
        riga.attr("data-percorso", id);
        riga.append($('<div style="font-size: 12px; font-weight: bold; width: 50px; flex-shrink: 0;"></div>').text(etichetta));
        riga.append($('<div class="valorePercorso" style="font-size: 11px; flex: 1; word-break: break-all; margin-right: 6px;"></div>').text(valore || "-"));
        const scegli = $('<button class="sceltaPercorso">Scegli...</button>');
        scegli.on("click", () => this.scegliPercorso(tipo));
        riga.append(scegli);
        return riga;
    },

    /// "Scegli...": la stessa scelta della finestra delle cartelle, che scrive il percorso nella voce della
    /// lavorazione; poi la schermata si ridisegna col percorso nuovo.
    async scegliPercorso(tipo) {
        try {
            await impostaPercorsiDiSistema(tipo);
        }
        finally {
            await this.mostra();
        }
    }
};

module.exports = SchermataImpostazioni;
