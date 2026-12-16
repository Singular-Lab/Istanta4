const FicoProcess = require("./ficoProcess");

/// I20-1002: il mediatore fra il Plugin e la configurazione del cliente. Quando il codice ha
/// bisogno di sapere come si comporta QUESTO cliente, lo chiede qui.
///
/// Le fonti sono due e un interruttore sceglie: se callCustom e' vero comanda il custom.js
/// montato in radice da monta-cliente.sh, altrimenti la configurazione scaricata dal server.
/// Quasi ogni metodo qui dentro ha percio' la stessa forma a due rami.
///
/// E' la traduzione in codice della direzione in cui il progetto si muove: dal comportamento
/// scritto in un .js per cliente alla configurazione dichiarata sul server.
const pluginMiddleware = {

    callCustom: true,
    customPluginDB: null,
    /// I20-1231: i nomi dei bolli nofoto e fotonofound dell'archivio Loghi e bolli, letti da Istanta.
    /// Stanno fuori da customPluginDB perche' quello si azzera e si riscarica a ogni cambio di
    /// documento (ficoProcess.scaricaFicoData): li' dentro il nome si perdeva e il Plugin tornava a
    /// nofoto.png anche con un altro file in archivio.
    bolliDiRipiego: { nomeNoFoto: "", fotoNotFound: "" },

    async getCustomPlugin() {
        let me = this;
        me.callCustom = customAgenzia.callCustom != null ? customAgenzia.callCustom : true;
        if(me.callCustom){
            return;
        }
        return new Promise((resolve, reject) => {
            var xhr = new XMLHttpRequestClient();

            xhr.onload = (objResult, parsed) => {
                try {
                    if (!parsed) {
                        try {
                            objResult = JSON.parse(objResult);
                        } catch (e) {
                            messaggioUtente("Code PMW-001: Errore durante il parsing della risposta di lettura dei dati plugin di agenzia: " + objResult, "error", false, 5, true);
                            reject(e);
                            return;
                        }
                    }

                    console.log(objResult);
                    me.customPluginDB = objResult;
                    //impostiamo il valore dei cambiStrutturaliDB
                    cambiStrutturaliJs.cambiStrutturaliDB = objResult.cambiStrutturali || [];
                    resolve(objResult);
                }
                catch (e) {
                    messaggioUtente("Code PMW-002: Errore generico durante la lettura dei dati plugin di agenzia: " + e, "error", false, 5, true);
                    reject(e);
                }
            };

            xhr.onreadystatechange = function () {
                if (xhr.readyState == 4) {
                    if (xhr.status != 200) {
                        hideLoading();
                        indesignEvents.setBusy(false);
                        reject(new Error("Code PMW-003: Errore HTTP durante la lettura dei dati plugin di agenzia: " + xhr.status));
                    }
                }
            };

            xhr.onerror = function () {
                messaggioUtente("Code PMW-004: Errore di rete durante la lettura dei dati plugin di agenzia", "error", false, 5, true);
                hideLoading();
                indesignEvents.setBusy(false);
                reject(new Error("Code PMW-004: Errore di rete durante la lettura dei dati plugin di agenzia"));
            };

            xhr.send("CustomPlugin/getCustomPlugin", null, "GET");
        });
    },

    /// Il valore di un campo di configurazione per il cliente corrente. E' la funzione da cui
    /// passa quasi tutto il resto del file.
    getCampo(nomeCampo){
        let me = this;
        if (me.callCustom) {
            if (typeof customAgenzia !== 'undefined') {
                return customAgenzia[nomeCampo] != null ? customAgenzia[nomeCampo] : null;
            } else {
                return null;
            }
        }
        return me.customPluginDB?.[nomeCampo] || null;
    },

    /// I20-1293: la chiave settings del SourceCustomPlugin del cliente: { sezioni: [ { id, titolo,
    /// descrizione, voci: [ { id, tipo, etichetta, descrizione, valore, modificabile } ] } ] }. null se il
    /// cliente non la dichiara o non ha le sezioni. Il valore vero sta solo su Istanta: questa e' la copia
    /// scaricata al login, al cambio di documento o con Aggiorna nelle Impostazioni.
    getImpostazioni() {
        const settings = this.getCampo("settings");
        return settings != null && typeof settings === "object" && Array.isArray(settings.sezioni) ? settings : null;
    },

    /// I20-1293: una voce delle Impostazioni, per sezione e voce; null se non c'e'.
    voceImpostazione(idSezione, idVoce) {
        const settings = this.getImpostazioni();
        const sezione = settings == null ? null : settings.sezioni.find(s => s != null && s.id === idSezione);
        if (sezione == null || !Array.isArray(sezione.voci)) {
            return null;
        }
        return sezione.voci.find(v => v != null && v.id === idVoce) || null;
    },

    /// I20-1293: il valore di una voce, quello del SourceCustomPlugin scaricato da Istanta; null se la voce
    /// non c'e'.
    valoreImpostazione(idSezione, idVoce) {
        const voce = this.voceImpostazione(idSezione, idVoce);
        return voce != null && voce.valore !== undefined ? voce.valore : null;
    },

    /// I20-1293: l'operatore cambia dal Plugin una voce modificabile: il valore si salva nel SourceCustomPlugin
    /// su Istanta (CustomPlugin/salvaImpostazione) e, se Istanta lo conferma, anche nella copia del Plugin.
    /// Le altre postazioni lo vedono quando riscaricano la configurazione (aggiornaImpostazioni). Restituisce
    /// { esito, errore }; una voce che non c'e' o non e' modificabile non parte nemmeno.
    salvaImpostazione(idSezione, idVoce, valore, Client = XMLHttpRequestClient) {
        const me = this;
        const voce = me.voceImpostazione(idSezione, idVoce);
        if (voce == null || voce.modificabile !== true) {
            return Promise.resolve({ esito: false, errore: "Impostazione " + idSezione + "." + idVoce + " non modificabile dal Plugin" });
        }
        return new Promise((resolve) => {
            const xhr = new Client();
            xhr.onload = (risposta, parsed) => {
                try {
                    const esito = parsed ? risposta : JSON.parse(risposta);
                    if (esito != null && esito.esito === true) {
                        voce.valore = valore;
                        resolve({ esito: true, errore: "" });
                    }
                    else {
                        resolve({ esito: false, errore: esito != null && esito.error ? esito.error : "risposta di Istanta non valida" });
                    }
                }
                catch (e) {
                    resolve({ esito: false, errore: "risposta di Istanta non leggibile: " + e });
                }
            };
            xhr.onerror = (errore) => resolve({ esito: false, errore: "Istanta non raggiungibile: " + errore });
            xhr.send("CustomPlugin/salvaImpostazione", JSON.stringify({ sezione: idSezione, voce: idVoce, valore: valore }), "PUT", "application/json");
        });
    },

    /// I20-1293: riscarica da Istanta la configurazione del cliente, Impostazioni comprese: il pulsante
    /// Aggiorna, quando un'altra postazione ha cambiato una voce.
    async aggiornaImpostazioni() {
        await this.getCustomPlugin();
        return this.getImpostazioni();
    },

    requiresIngombro(itemRef) {
        let me = this;
        if (me.callCustom) {
            if (typeof customAgenzia !== 'undefined' && typeof customAgenzia.requiresIngombro === 'function') {
                return customAgenzia.requiresIngombro(itemRef);
            } else {
                return null;
            }
        }
        const rules = me.customPluginDB.requiresIngombriConteggio || [];

        for (const ruleSet of rules) {
            if (me.valutaBlocchiRegole(itemRef, ruleSet.regole)) {
                return ruleSet.result || [""];
            }
        }

        return [""];
    },

    getInfoExtra(itemRef) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getInfoExtra === "function") {
                return customAgenzia.getInfoExtra(itemRef);
            } else {
                return null;
            }
        }

        const commands = me.customPluginDB?.infoExtraCommands || [];

        let string = "\n";

        for (const command of commands) {
            if (me.valutaBlocchiRegole(itemRef, command.regole)) {
                string += me.replacePlaceholders(command.text, itemRef);
            }
        }

        return string;
    },

    replacePlaceholders(text, itemRef) {
        let me = this;

        if (text === undefined || text === null) {
            return "";
        }

        return String(text).replace(/\{([^}]+)\}/g, (match, key) => {
            const value = me.getValueByPath(itemRef, key);

            if (value === undefined || value === null) {
                return "";
            }

            return value;
        });
    },

    getEtichette(itemRef, listaEtichette) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getEtichette === "function") {
                return customAgenzia.getEtichette(itemRef, listaEtichette);
            } else {
                return null;
            }
        }

        const commands = me.customPluginDB?.etichetteCommands || [];

        for (const command of commands) {
            if (me.valutaBlocchiRegole(itemRef, command.regole)) {
                switch (command.operazione){
                    case 0: //set
                        return command.etichette || [];
                    case 1: //append
                    case 3:
                        listaEtichette = (listaEtichette || []).concat(command.etichette || []);
                        break;
                    case 2: //remove
                    case 4:
                        listaEtichette = (listaEtichette || []).filter(e => !(command.etichette || []).includes(e));
                        break;
                    default:
                        messaggioUtente("Operazione non gestita: " + command.operazione, "error", false, 5, true);
                        break;
                }
            }
        }

        return listaEtichette;
    },

    isSchemaEditable(nomeStile) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.isSchemaEditable === "function") {
                return customAgenzia.isSchemaEditable(nomeStile);
            } else {
                return null;
            }
        }

        const schemasNotEditable = me.customPluginDB?.schemasNotEditable || [];

        for (const schema of schemasNotEditable) {
            if (nomeStile && nomeStile.includes(schema)) {
                return false;
            }
        }

        return true;
    },

    getFitTypeLogo(nomeLogo, tipo) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getFitTypeLogo === "function") {
                return customAgenzia.getFitTypeLogo(nomeLogo, tipo);
            } else {
                return null;
            }
        }

        const rules = me.customPluginDB?.fitTypeLogos || [];

        const context = {
            nomeLogo: nomeLogo,
            tipoLogo: tipo
        };

        for (const rule of rules) {
            if (me.valutaBlocchiRegole(context, rule.regole)) {
                return me.toFitOptions(rule.tipoFit);
            }
        }

        return null;
    },

    /// RICOLLOCAZIONE (I20-1002): traduce un numero in un FitOptions di InDesign. Non e'
    /// mediazione: destinazione utility.js, o accanto agli enum di CssFramework.
    toFitOptions(tipoFit) {
        let me = this;

        if (tipoFit === undefined || tipoFit === null || tipoFit === "") {
            return null;
        }

        switch (Number(tipoFit)) {
            case 0:
                return FitOptions.FRAME_TO_CONTENT;

            case 1:
                return FitOptions.CONTENT_TO_FRAME;

            case 2:
                return FitOptions.PROPORTIONALLY;

            case 3:
                return FitOptions.FILL_PROPORTIONALLY;

            default:
                return null;
        }
    },

    getOverflowsInstruction(field) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getOverflowsInstruction === "function") {
                return customAgenzia.getOverflowsInstruction(field);
            } else {
                return null;
            }
        }

        const overflowInstructions = me.customPluginDB?.campiSoggettiAOverflow || [];
        const tipoLavorazione = me.tipoLavorazioneCorrente();
        const overflowInstruction = overflowInstructions.find(c => Utility.parseLabel(c.label) == Utility.parseLabel(field.label) && me.voceDiOverflowValida(c, tipoLavorazione));

        if (overflowInstruction == null) {
            return null;
        }

        gbBKP = field.geometricBounds;

        const amountH = overflowInstruction.amountH != null
            ? Number(overflowInstruction.amountH)
            : 3;

        const amountW = overflowInstruction.amountW != null
            ? Number(overflowInstruction.amountW)
            : 3;

        const result = [0, 0, 0, 0];

        if (overflowInstruction.w == "left") {
            result[1] = -amountW;
        }
        else if (overflowInstruction.w == "right") {
            result[3] = amountW;
        }

        if (overflowInstruction.h == "top") {
            result[0] = -amountH;
        }
        else if (overflowInstruction.h == "bottom") {
            result[2] = amountH;
        }

        return result;
    },

    getColonneTracciatoIntestazione() {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getColonneTracciatoIntestazione === "function") {
                return customAgenzia.getColonneTracciatoIntestazione();
            } else {
                return null;
            }
        }

        return me.customPluginDB?.colonneTracciato || [];
    },

    getRegoleApplicazioneDNA(recordInTracciato) {
        let me = this;

        const rules = me.customPluginDB?.regoleApplicazioneDNA || [];
        const codiceBoxRecord = me.normalize(recordInTracciato?.codiceBox);
        const meccanicaRecord = me.normalize(recordInTracciato?.meccanicaAssegnata ?? recordInTracciato?.combinazioneAssegnata);

        const matchList = (values, actualValue) => {
            if (!Array.isArray(values) || values.length === 0) {
                return true;
            }

            return values.some(value => me.normalize(value) === actualValue);
        };

        for (const rule of rules) {
            if (!rule) {
                continue;
            }

            const codiceBoxMatch = matchList(rule.codiceBox, codiceBoxRecord);
            const meccanicaMatch = matchList(rule.meccanicaAssegnata, meccanicaRecord);

            if (codiceBoxMatch && meccanicaMatch) {
                return Array.isArray(rule.campiDNA) ? rule.campiDNA : ["base"];
            }
        }

        return ["base"];
    },

    aggiungiInfoRapidaVisioneDelDato(recordInTracciato) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.aggiungiInfoRapidaVisioneDelDato === "function") {
                return customAgenzia.aggiungiInfoRapidaVisioneDelDato(recordInTracciato);
            } else {
                return null;
            }
        }

        const infoRapide = me.customPluginDB?.infoRapide || [];
        const infoListObjects = [];

        for (const info of infoRapide) {
            infoListObjects.push({
                label: info.label,
                value: me.getValueByPath(recordInTracciato, info.keyInRecordInTracciato)
            });
        }

        return infoListObjects;
    },

    getOverflowDirection(tf) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getOverflowDirection === "function") {
                return customAgenzia.getOverflowDirection(tf);
            } else {
                return null;
            }
        }

        const overflowInstructions = me.customPluginDB?.campiSoggettiAOverflow || [];
        const labelTf = Utility.parseLabel(tf.label);
        const tipoLavorazione = me.tipoLavorazioneCorrente();

        const found = overflowInstructions.find(o => Utility.parseLabel(o.label) === labelTf && me.voceDiOverflowValida(o, tipoLavorazione));

        if (found) {
            //ancoraOrizzontale: "right" il campo cresce a destra dal suo bordo sinistro, "left" il
            //contrario; vuota, l'orizzontale non e' agganciata (TestoTag).
            return {
                vertical: !!found.h,
                horizontal: !!found.w,
                ancoraOrizzontale: found.w || ""
            };
        }

        return me.getDefaultOverflowDirection();
    },

    /// Una voce di campiSoggettiAOverflow vale nella lavorazione corrente se non ha tipiLavorazione,
    /// o se tra i suoi tipi (1 volantino, 2 PoP) c'e' quello corrente. Con il tipo sconosciuto vale
    /// solo una voce senza tipi.
    voceDiOverflowValida(voce, tipoLavorazione) {
        const tipi = voce != null && Array.isArray(voce.tipiLavorazione) ? voce.tipiLavorazione : [];
        if (tipi.length === 0) {
            return true;
        }
        return tipoLavorazione != null && tipi.some(t => Number(t) === Number(tipoLavorazione));
    },

    /// Il tipo della lavorazione aperta (1 volantino, 2 PoP), o null se non si conosce.
    tipoLavorazioneCorrente() {
        try {
            return typeof ficoProcess !== "undefined" && ficoProcess != null && typeof ficoProcess.getTipoLavorazioneCorrente === "function"
                ? ficoProcess.getTipoLavorazioneCorrente()
                : null;
        }
        catch (e) {
            return null;
        }
    },

    getDefaultOverflowDirection() {
        let me = this;

        const defaultDirection = Number(me.customPluginDB?.defaultDirectionOverflow || 2);

        if (defaultDirection === 1) {
            return {
                vertical: true,
                horizontal: false
            };
        }

        if (defaultDirection === 2) {
            return {
                vertical: false,
                horizontal: true
            };
        }

        return {
            vertical: false,
            horizontal: true
        };
    },

    getEditabilitaSchedaRef(itemRef) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getEditabilitaSchedaRef === "function") {
                return customAgenzia.getEditabilitaSchedaRef(itemRef);
            } else {
                return null;
            }
        }

        //I20-1051: le regole dicono dove la ref e' disattivata ("plugin", "revisore", "entrambi",
        //"nessuno"). Qui conta solo il Plugin: la scheda non si modifica se la prima regola che
        //corrisponde dice "plugin" o "entrambi". "revisore" riguarda il conteggio in Istanta.
        //Il server converte da se' i source col vecchio editSchedaRefRules: qui arriva solo questa chiave.
        const rules = me.customPluginDB?.disattivazioneRefRules || [];

        for (const rule of rules) {
            if (me.valutaBlocchiRegole(itemRef, rule.setRegole)) {
                const disattivato = me.normalize(rule.disattivato);
                return disattivato !== "plugin" && disattivato !== "entrambi";
            }
        }

        return true;
    },

    /*
     * L'avviso che l'agenzia vuole mostrare quando cambia il primario di un gruppo, null se
     * non ne ha. E' l'unico contributo dell'agenzia a quel flusso: riscaricare la scheda e
     * allineare il box sono comportamenti di tutti, e stanno in schedaRef.
     */
    getAvvisoCambioPrimario(itemRef) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getAvvisoCambioPrimario === "function") {
                return customAgenzia.getAvvisoCambioPrimario(itemRef);
            } else {
                return null;
            }
        }

        const rules = me.customPluginDB?.avvisiCambioPrimario || [];

        for (const rule of rules) {
            if (me.valutaBlocchiRegole(itemRef, rule.setRegole)) {
                return rule.messaggio;
            }
        }

        return null;
    },

    /// I20-1132: le descrizioni fondamentali che per questo record vanno in sola lettura nella scheda
    /// ref, con la nota da mostrare: [{ fondamentale, nota }]. Il plugin di agenzia le dichiara in
    /// descrizioniInSolaLettura, ognuna con la sua regola sul record e una nota con i segnaposto
    /// {campo}; qui restano quelle la cui regola vale, una per fondamentale. Una voce senza regole
    /// vale sempre. Il core non sa perche' una descrizione sia in sola lettura: per Edro21 e' la
    /// grammatura presa dalla confezione primaria, grammatura_da_confezione nel record.
    getDescrizioniInSolaLettura(itemRef) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getDescrizioniInSolaLettura === "function") {
                return customAgenzia.getDescrizioniInSolaLettura(itemRef) || [];
            }
            return [];
        }

        const regole = me.customPluginDB?.descrizioniInSolaLettura;
        if (!Array.isArray(regole)) {
            return [];
        }

        const valide = [];
        for (const regola of regole) {
            if (regola == null || typeof regola.fondamentale !== "string" || regola.fondamentale === "") {
                continue;
            }
            if (valide.some(v => v.fondamentale === regola.fondamentale)) {
                continue;
            }
            if (me.valutaBlocchiRegole(itemRef, regola.setRegole)) {
                valide.push({ fondamentale: regola.fondamentale, nota: me.replacePlaceholders(regola.nota, itemRef) });
            }
        }
        return valide;
    },

    /// I20-1140: i loghi idms che portano un testo preso dal dato: [{ sigla, keyInRecordInTracciato }].
    /// Il plugin di agenzia li dichiara in loghiConTesto; il confronto del box controlla che il testo
    /// del logo sia quello del campo. Per Edro21 e' il logo attributo italiano. Vuoto: nessun logo con
    /// testo, i loghi si confrontano solo per la presenza.
    getLoghiConTesto() {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getLoghiConTesto === "function") {
                return customAgenzia.getLoghiConTesto() || [];
            }
            return [];
        }

        const voci = me.customPluginDB?.loghiConTesto;
        if (!Array.isArray(voci)) {
            return [];
        }
        return voci.filter(v => v != null
            && typeof v.sigla === "string" && v.sigla !== ""
            && typeof v.keyInRecordInTracciato === "string" && v.keyInRecordInTracciato !== "");
    },

    getSuffissoLavorazione(listaRefImpaginate) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getSuffissoLavorazione === "function") {
                return customAgenzia.getSuffissoLavorazione(listaRefImpaginate);
            } else {
                return null;
            }
        }

        if (!listaRefImpaginate || listaRefImpaginate.length == 0) {
            return "";
        }

        const itemRef = listaRefImpaginate[0];
        const rulesSet = me.customPluginDB?.suffissiLavorazioneRules;

        if (!rulesSet || !rulesSet.rules) {
            return "";
        }

        const context = me.buildCustomContext(itemRef, rulesSet.contextKeys);

        for (const rule of rulesSet.rules) {
            if (me.valutaBlocchiRegole(context, rule.regole)) {
                return rule.result;
            }
        }

        return "";
    },

    getDeclinazioneMeccanica(itemRef) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getDeclinazioneMeccanica === "function") {
                return customAgenzia.getDeclinazioneMeccanica(itemRef);
            } else {
                // Istanta4: prima si restituiva null qui. Il chiamante (indexNew.js,
                // impaginaBox) lo concatena a "meccaniche" per formare il nome del
                // master spread da cercare: "meccaniche" + null diventa la stringa
                // "meccanichenull", che non esiste in nessun documento -> ogni box
                // di un cliente senza questo metodo falliva con "Meccanica non
                // trovata". "" e' il default corretto: master spread "meccaniche"
                // senza declinazione, che e' la convenzione di chi non ne ha bisogno.
                return "";
            }
        }

        const rulesSet = me.customPluginDB?.declinazioneMeccanicaRules;

        if (!rulesSet || !rulesSet.rules) {
            return "";
        }

        const context = me.buildCustomContext(itemRef, rulesSet.contextKeys);

        for (const rule of rulesSet.rules) {
            if (me.valutaBlocchiRegole(context, rule.regole)) {
                return rule.result;
            }
        }

        return rulesSet.defaultValue != null ? rulesSet.defaultValue : "";
    },

    buildCustomContext(itemRef, contextKeys) {
        let me = this;

        //TASK-ca393f2c: mastro e suffisso seguono il canale della grafica.
        const canaleObj = me.getCanaleGrafica();
        const areaObj = ficoProcess.getAreaLavorazioneCorrente();

        const context = {
            itemRef: itemRef,
            canale: canaleObj || {},
            area: areaObj || {}
        };

        const keys = contextKeys || [];

        for (const contextKey of keys) {
            const alias = contextKey.alias;
            const key = contextKey.key;
            const source = contextKey.source;

            if (!alias || !key || !source) {
                continue;
            }

            if (source === "Context.Tracciato") {
                context[alias] = Utility.cercaChiaveContesto(key, itemRef["Context.Tracciato"]);
            }
            else if (source === "itemRef") {
                context[alias] = me.getValueByPath(itemRef, key);
            }
            else if (source === "canale") {
                context[alias] = me.getValueByPath(context.canale, key);
            }
            else if (source === "area") {
                context[alias] = me.getValueByPath(context.area, key);
            }
        }

        return context;
    },

    getNameStileUniversale(stile) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.getNameStileUniversale === "function") {
                return customAgenzia.getNameStileUniversale(stile);
            } else {
                return null;
            }
        }

        const listaStiliUniversali = me.customPluginDB?.listaStiliUniversali || [];
        const universaleDi = function (nome) {
            for (let i = 0; i < listaStiliUniversali.length; i++) {
                const stileUniversale = listaStiliUniversali[i];

                if (!stileUniversale || !stileUniversale.rule) {
                    continue;
                }

                if (stileUniversale.rule.indexOf("IN$") >= 0) {
                    const ruleValue = stileUniversale.rule.replace("IN$", "");

                    if (nome && nome.indexOf(ruleValue) >= 0) {
                        return stileUniversale;
                    }
                }
            }
            return null;
        };

        const trovato = universaleDi(stile);
        if (trovato != null || !stile) {
            return trovato;
        }

        //TASK-35df25ed: uno stile equivalente di un altro (stiliEquivalenti) e' lo stesso stile
        //universale di quello che sostituisce, anche se il suo nome non contiene la regola.
        const senzaCartella = String(stile).split(".").pop();
        const equivalenti = me.getStiliEquivalenti();
        for (let i = 0; i < equivalenti.length; i++) {
            const voce = equivalenti[i];
            if (voce != null && typeof voce.stile === "string" && Array.isArray(voce.equivalenti)
                && voce.equivalenti.some(e => typeof e === "string" && e !== "" && (senzaCartella === e || senzaCartella.startsWith(e)))) {
                const universale = universaleDi(voce.stile);
                if (universale != null) {
                    return universale;
                }
            }
        }

        return null;
    },

    /// TASK-35df25ed: gli stili equivalenti dichiarati dal plugin di agenzia: [{ stile, equivalenti }],
    /// lo stile come lo nominano gli schemi delle descrizioni e i suoi equivalenti di un altro format
    /// (Edro21: DES_descr_nome e 27_DES_descr_nome del BOX101). Vuota senza configurazione.
    getStiliEquivalenti() {
        let me = this;

        const configurazione = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.stiliEquivalenti : null)
            : me.customPluginDB?.stiliEquivalenti;

        return Array.isArray(configurazione) ? configurazione : [];
    },

    /// I20-1082: se le decisioni sulle foto extra prese solo per una lavorazione volantino chiedono se
    /// valgono solo per il volantino o anche per i POP (Coop). La chiave sta nella configurazione del
    /// cliente sul server: se arriva si legge, altrimenti si ignora (falso). Niente ripiego su custom.js.
    getChiediAmbitoDecisioniLavorazione() {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && customAgenzia != null && typeof customAgenzia.chiediAmbitoDecisioniLavorazione === "boolean") {
                return customAgenzia.chiediAmbitoDecisioniLavorazione;
            }
            return false;
        }

        const valore = me.customPluginDB?.chiediAmbitoDecisioniLavorazione;
        return typeof valore === "boolean" ? valore : false;
    },

    /// I20-1217: se la schermata delle segnalazioni mostra la sezione "Foto cambiate", le foto dei
    /// box con il collegamento non aggiornato dopo il sync del pacchetto foto (Coop). La chiave sta
    /// nella configurazione del cliente sul server, come chiediAmbitoDecisioniLavorazione: senza, falso.
    getSegnalaFotoCambiate() {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && customAgenzia != null && typeof customAgenzia.segnalaFotoCambiate === "boolean") {
                return customAgenzia.segnalaFotoCambiate;
            }
            return false;
        }

        const valore = me.customPluginDB?.segnalaFotoCambiate;
        return typeof valore === "boolean" ? valore : false;
    },

    /// La voce "Fuori vol" del tracciato: se c'e' e le regole del cliente che portano una referenza
    /// fuori volantino senza il campo core, con i campi da correggere (Coop: il tema con "fuori
    /// depliant"). Senza configurazione e' spenta.
    getFuoriVolantinoInTracciato() {
        let me = this;

        const configurazione = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.fuoriVolantinoInTracciato : null)
            : me.customPluginDB?.fuoriVolantinoInTracciato;

        return {
            abilitato: configurazione != null && configurazione.abilitato === true,
            regole: configurazione != null && Array.isArray(configurazione.regole) ? configurazione.regole : []
        };
    },

    /// Contenitori del noRender: per ogni campo, il contenitore del box che va nascosto con lui e che
    /// la segnalazione indica quando manca insieme al campo (Coop: txt_sconto -> box_sconto). La
    /// chiave sta nella configurazione del cliente sul server, come chiediAmbitoDecisioniLavorazione;
    /// senza, o se non e' una mappa di testi, nessun contenitore.
    getContenitoriNoRender() {
        let me = this;

        const valore = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.contenitoriNoRender : null)
            : me.customPluginDB?.contenitoriNoRender;
        const contenitori = {};
        if (valore == null || typeof valore !== "object" || Array.isArray(valore)) {
            return contenitori;
        }
        Object.keys(valore).forEach(campo => {
            if (campo !== "" && typeof valore[campo] === "string" && valore[campo] !== "") {
                contenitori[campo] = valore[campo];
            }
        });
        return contenitori;
    },

    /// I20-1130: gli elementi del box connessi alle foto, che "Seleziona tutte le foto" prende
    /// insieme a loro (Edro21: le ombre, sy_ombra*). Nomi di etichetta, con l'asterisco come jolly.
    /// La chiave sta nella configurazione del cliente sul server, come contenitoriNoRender; senza,
    /// o se non e' una lista, nessun elemento.
    getElementiConnessiAlleFoto() {
        let me = this;

        const valore = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.elementiConnessiAlleFoto : null)
            : me.customPluginDB?.elementiConnessiAlleFoto;
        if (!Array.isArray(valore)) {
            return [];
        }
        return valore
            .filter(nome => typeof nome === "string" && nome.trim() !== "")
            .map(nome => nome.trim());
    },

    /// Le regole del cliente che tolgono alcune foto dalle proposte della schermata Cambia foto
    /// (AgenziaCustomPlugin_RegolaEsclusioneCambioFoto). La chiave sta nella configurazione del
    /// cliente sul server; senza, o se non e' una lista, nessuna regola e tutte le foto restano.
    /// Le estensioni tornano minuscole e senza punto; una regola senza estensioni non vale.
    getRegoleEsclusioneCambioFoto() {
        let me = this;

        const valore = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.regoleEsclusioneCambioFoto : null)
            : me.customPluginDB?.regoleEsclusioneCambioFoto;
        if (!Array.isArray(valore)) {
            return [];
        }
        const estensioni = (lista) => (Array.isArray(lista) ? lista : [])
            .filter(e => typeof e === "string" && e.trim() !== "")
            .map(e => e.trim().replace(/^\.+/, "").toLowerCase());
        return valore
            .filter(r => r != null && typeof r === "object")
            .map(r => ({
                estensioni: estensioni(r.estensioni),
                seEsisteEstensione: estensioni(r.seEsisteEstensione),
                mantieniSelezionata: r.mantieniSelezionata !== false
            }))
            .filter(r => r.estensioni.length > 0);
    },

    /// I20-1200: le segnalazioni di impaginazione decise dal cliente
    /// (AgenziaCustomPlugin_SegnalazionePersonalizzata). Senza la chiave, o se non e' una lista,
    /// nessuna. Una regola senza campo, deveContenere o testo non vale; la gravita' e' "error" solo
    /// se lo dice, altrimenti "warning". I20-1248: quando "compilato" scatta con qualunque valore
    /// non vuoto, e allora deveContenere non serve; ogni altro quando vale "non contiene".
    getSegnalazioniPersonalizzate() {
        let me = this;

        const valore = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.segnalazioniPersonalizzate : null)
            : me.customPluginDB?.segnalazioniPersonalizzate;
        if (!Array.isArray(valore)) {
            return [];
        }
        const testo = (v) => typeof v === "string" ? v.trim() : "";
        return valore
            .filter(r => r != null && typeof r === "object")
            .map(r => ({
                campo: testo(r.campo),
                deveContenere: testo(r.deveContenere),
                gravita: testo(r.gravita).toLowerCase() === "error" ? "error" : "warning",
                codice: testo(r.codice),
                testo: testo(r.testo),
                quando: testo(r.quando).toLowerCase() === "compilato" ? "compilato" : ""
            }))
            .filter(r => r.campo !== "" && r.testo !== "" && (r.quando === "compilato" || r.deveContenere !== ""));
    },

    /// I20-1200: le segnalazioni personalizzate che il valore di un campo fa scattare, come
    /// [{ testo, gravita }] da passare ad addSegnalazione. Un valore vuoto non si controlla: per
    /// nomeFoto e' la referenza senza foto, impaginata con la nofoto.
    segnalazioniPersonalizzate(campo, valore) {
        if (valore == null || String(valore).trim() === "") {
            return [];
        }
        const valoreTesto = String(valore);
        return this.getSegnalazioniPersonalizzate()
            .filter(r => r.campo === campo && (r.quando === "compilato" || !valoreTesto.toLowerCase().includes(r.deveContenere.toLowerCase())))
            .map(r => ({
                testo: (r.codice !== "" ? "Code " + r.codice + " " : "") + r.testo.split("{valore}").join(valoreTesto),
                gravita: r.gravita
            }));
    },

    /// I20-1211: i filtri della schermata delle segnalazioni decisi dal cliente
    /// (AgenziaCustomPlugin_FiltroSegnalazioni), come [{ nome, condizioni: [{ codice, testoContiene }] }].
    /// Senza la chiave, o se non e' una lista, nessuno. Una condizione senza codice non vale, e un
    /// filtro senza nome o senza condizioni valide nemmeno.
    getFiltriSegnalazioni() {
        let me = this;

        const valore = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.filtriSegnalazioni : null)
            : me.customPluginDB?.filtriSegnalazioni;
        if (!Array.isArray(valore)) {
            return [];
        }
        const testo = (v) => typeof v === "string" ? v.trim() : "";
        return valore
            .filter(f => f != null && typeof f === "object")
            .map(f => ({
                nome: testo(f.nome),
                condizioni: (Array.isArray(f.condizioni) ? f.condizioni : [])
                    .filter(c => c != null && typeof c === "object")
                    .map(c => ({ codice: testo(c.codice), testoContiene: testo(c.testoContiene) }))
                    .filter(c => c.codice !== "")
            }))
            .filter(f => f.nome !== "" && f.condizioni.length > 0);
    },

    /// I20-1264: gli avvisi di impaginazione che il cliente non vuole nel bollino
    /// (AgenziaCustomPlugin.segnalazioniEscluse), come [{ codice, testoContiene }], le stesse
    /// condizioni dei filtri. Senza la chiave, o se non e' una lista, nessuno: tutto come prima. Una
    /// condizione senza codice non vale.
    getSegnalazioniEscluse() {
        let me = this;

        const valore = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.segnalazioniEscluse : null)
            : me.customPluginDB?.segnalazioniEscluse;
        if (!Array.isArray(valore)) {
            return [];
        }
        const testo = (v) => typeof v === "string" ? v.trim() : "";
        return valore
            .filter(c => c != null && typeof c === "object")
            .map(c => ({ codice: testo(c.codice), testoContiene: testo(c.testoContiene) }))
            .filter(c => c.codice !== "");
    },

    /// I20-1287: se dopo un'azione sul box (scheda ref e selezione multipla) il box di prima si elimina
    /// invece di andare sul livello cloneVecchioImpaginato (AgenziaCustomPlugin.azioniSenzaVersionePrecedente).
    /// Solo true lo accende: senza la chiave, o con un altro valore, tutto come prima.
    azioniSenzaVersionePrecedente() {
        let me = this;

        const valore = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.azioniSenzaVersionePrecedente : null)
            : me.customPluginDB?.azioniSenzaVersionePrecedente;
        return valore === true;
    },

    /// I20-1297: i gruppi della tendina delle azioni sul box della scheda ref (AgenziaCustomPlugin.gruppiAzioni).
    /// Senza la chiave, o se non e' un elenco, vuoto: la tendina di sempre.
    gruppiAzioni() {
        let me = this;

        const valore = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.gruppiAzioni : null)
            : me.customPluginDB?.gruppiAzioni;
        return Array.isArray(valore) ? valore : [];
    },

    /// TASK-60aaf10d: come il cliente usa la foto indicata dal tracciato
    /// (AgenziaCustomPlugin_FotoDaTracciato). Per il Plugin conta solo se la foto della lista si
    /// cambia solo per la lavorazione. Senza la chiave, o se non e' un oggetto, null: tutto come prima.
    getFotoDaTracciato() {
        let me = this;

        const valore = me.callCustom
            ? (typeof customAgenzia !== "undefined" && customAgenzia != null ? customAgenzia.fotoDaTracciato : null)
            : me.customPluginDB?.fotoDaTracciato;
        if (valore == null || typeof valore !== "object" || Array.isArray(valore)) {
            return null;
        }
        return { cambioSoloPerLavorazione: valore.cambioSoloPerLavorazione === true };
    },

    /// I20-1088: se un meta dei testi del box non si segnala da verificare per la sola versione del
    /// record cambiata (la lista ricaricata con lo stesso valore). Come chiediAmbitoDecisioniLavorazione:
    /// la chiave sta nella configurazione del cliente sul server, e senza vale falso (si controlla).
    getIgnoraVersioneMeta() {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && customAgenzia != null && typeof customAgenzia.ignoraVersioneMeta === "boolean") {
                return customAgenzia.ignoraVersioneMeta;
            }
            return false;
        }

        const valore = me.customPluginDB?.ignoraVersioneMeta;
        return typeof valore === "boolean" ? valore : false;
    },

    /// NOTA DI DISEGNO (I20-1002): questa e setBolloFOTONOFOUND hanno la forma a due rami come
    /// le altre, quindi sono mediazione - ma cio' che mediano e' un'OPERAZIONE su InDesign, non
    /// un valore di configurazione. Se il middleware debba delegare operazioni oltre che
    /// rispondere a domande e' una decisione di disegno, non una ricollocazione.
    setBolloNOFOTO(name) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.setBolloNOFOTO === "function") {
                return customAgenzia.setBolloNOFOTO(name);
            } else {
                return null;
            }
        }

        me.bolliDiRipiego.nomeNoFoto = pluginMiddleware.nomeDiBollo(name);
        if (me.customPluginDB) {
            me.customPluginDB.nomeNoFoto = me.bolliDiRipiego.nomeNoFoto;
        }
    },

    setBolloFOTONOFOUND(name) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined" && typeof customAgenzia.setBolloFOTONOFOUND === "function") {
                return customAgenzia.setBolloFOTONOFOUND(name);
            } else {
                return null;
            }
        }

        me.bolliDiRipiego.fotoNotFound = pluginMiddleware.nomeDiBollo(name);
        if (me.customPluginDB) {
            me.customPluginDB.fotoNotFound = me.bolliDiRipiego.fotoNotFound;
        }
    },

    /// I20-1231: un nome di file valido o "": un errore o un oggetto non diventano un nome.
    nomeDiBollo(valore) {
        return typeof valore === "string" ? valore.trim() : "";
    },

    /// I20-1231: il file da mettere nel riquadro di una referenza senza foto: il bollo "nofoto"
    /// dell'archivio, oppure nofoto.png quando l'archivio non lo ha o Istanta non ha risposto.
    nomeNoFoto() {
        let me = this;
        let nome = me.callCustom ? me.getCampo("nomeNoFoto") : me.bolliDiRipiego.nomeNoFoto;
        nome = pluginMiddleware.nomeDiBollo(nome);
        return nome !== "" ? nome : pluginMiddleware.NOFOTO_INCORPORATO;
    },

    /// I20-1231: come nomeNoFoto, per la foto che non si trova (bollo "fotonofound").
    nomeFotoNonTrovata() {
        let me = this;
        let nome = me.callCustom ? me.getCampo("fotoNotFound") : me.bolliDiRipiego.fotoNotFound;
        nome = pluginMiddleware.nomeDiBollo(nome);
        return nome !== "" ? nome : pluginMiddleware.FOTONOFOUND_INCORPORATO;
    },

    /// I20-1231: vero se il file e' un segnaposto e non una foto: i bolli in uso o quelli incorporati,
    /// che restano nei box impaginati prima del cambio di file in archivio. Senza maiuscole.
    eSegnapostoFoto(nomeFile) {
        let nome = pluginMiddleware.nomeDiBollo(nomeFile).toLowerCase();
        if (nome === "") {
            return false;
        }
        return [
            this.nomeNoFoto(),
            this.nomeFotoNonTrovata(),
            pluginMiddleware.NOFOTO_INCORPORATO,
            pluginMiddleware.FOTONOFOUND_INCORPORATO
        ].some(segnaposto => segnaposto.toLowerCase() === nome);
    },

    NOFOTO_INCORPORATO: "nofoto.png",
    FOTONOFOUND_INCORPORATO: "fotoNoFound.png",

    applicaSchemaDiOrdinamentoConPesi(_lista, field, chiaveSchema) {
        let me = this;

        if (me.callCustom) {
            if (typeof customAgenzia !== "undefined") {
                if(chiaveSchema == "aree" && typeof customAgenzia.applicaSchemaDiOrdinamentoAree === "function"){
                    return customAgenzia.applicaSchemaDiOrdinamentoAree(_lista, field);
                }
                else if (chiaveSchema == "canali" && typeof customAgenzia.applicaSchemaDiOrdinamentoCanali === "function"){
                    return customAgenzia.applicaSchemaDiOrdinamentoCanali(_lista, field);
                }
            } else {
                return null;
            }
        }

        const schemi = me.customPluginDB?.schemiOrdinamentoConPesi || [];
        const schema = schemi.find(s => s.titolo === chiaveSchema);

        if (!schema) {
            return _lista;
        }

        const gerarchia = schema.gerarchia || [];
        const regex = schema.regex ? new RegExp(schema.regex) : null;

        const getPeso = function (text) {
            if (text === undefined || text === null) {
                return 9999;
            }

            const value = String(text);

            if (regex) {
                const match = value.match(regex);

                if (!match) {
                    return 9999;
                }

                const matchedValue = match[1] || match[0];
                const base = gerarchia.indexOf(matchedValue);

                return base === -1 ? 9999 : base;
            }

            const base = gerarchia.indexOf(value);
            return base === -1 ? 9999 : base;
        };

        const sorted = _lista.sort(function (a, b) {
            const valueA = field == "" ? a : a[field];
            const valueB = field == "" ? b : b[field];

            const pesoA = getPeso(valueA);
            const pesoB = getPeso(valueB);

            return pesoA - pesoB;
        });

        return sorted;
    },

    /// I20-1003: due valori di contesto sono lo stesso valore a meno di spazi e di maiuscole.
    stessoValoreContesto(primo, secondo) {
        const ripulisci = (v) => v == null ? "" : String(v).trim().toLowerCase();

        return ripulisci(primo) === ripulisci(secondo);
    },

    /// I20-1003: Context.Promo di un record, nelle due forme in cui arriva.
    ///
    /// Quasi ovunque e' gia' una lista di {nome_field, user_value}, ma i record clonati da
    /// Menabo/ClonaRecordRicollegato si portano dietro la stringa json della colonna Context
    /// della promo, cosi' com'e'. Chi legge deve reggerle entrambe, altrimenti proprio su
    /// quelle liste il difetto resterebbe.
    contestoPromoDelRecord(record) {
        const grezzo = record != null && record.recordInTracciato != null
            ? record.recordInTracciato["Context.Promo"]
            : null;

        if (grezzo == null) {
            return [];
        }

        let contesto = grezzo;

        if (typeof grezzo === "string") {
            try {
                contesto = JSON.parse(grezzo);
            }
            catch (err) {
                console.warn("Context.Promo non interpretabile come json:", grezzo, err);
                return [];
            }
        }

        if (!Array.isArray(contesto)) {
            return [];
        }

        return contesto.filter(c => c != null && c.nome_field != null);
    },

    /// I20-1003: i record della lavorazione, da dove si trovano in questo momento.
    ///
    /// In memoria c'e' la lista dell'ultimo scaricamento; se il Plugin e' appena partito e
    /// nessuno l'ha ancora letta, resta il file di quello scaricamento. Qui non si scarica
    /// niente: la scelta della libreria non deve dipendere da una chiamata al server.
    recordsDellaLavorazione() {
        try {
            if (typeof contenutoKitInLavorazione !== "undefined"
                && contenutoKitInLavorazione != null
                && Array.isArray(contenutoKitInLavorazione.records)) {
                return contenutoKitInLavorazione.records;
            }

            const lista = readFile(Utility.percorsoListaKit(idKitLavorazione));
            if (lista != null && Array.isArray(lista.records)) {
                return lista.records;
            }
        }
        catch (err) {
            console.warn("Lista della lavorazione non disponibile per il contesto promo:", err);
        }

        return [];
    },

    /// I20-1003: il contesto promo della lavorazione in corso.
    ///
    /// Prima si leggeva da ficoProcess.metaLavorazioneCorrente.meta.context, ma quel meta e' il
    /// FicoRuntimeKit che arriva da Fidelity e il suo campo context non lo riempie nessuno:
    /// restava sempre vuoto. Con la lista vuota la condizione rule.context.every(...) e' falsa
    /// per definizione, quindi le regole delle librerie che hanno un contesto non matchavano
    /// mai e si scivolava sulla regola generica. Su Edro21 saltavano cosi' le regole di BB e di
    /// MC, e con la libreria sbagliata arrivavano le griglie sbagliate.
    ///
    /// Il contesto vero sta su ogni record, in Context.Promo: lo scrive l'import e Istanta lo
    /// risincronizza su tutti i record a ogni cambio del contesto della promo. I tracciati di
    /// una lavorazione appartengono tutti alla stessa promo, quindi il contesto e' identico su
    /// ogni record e il primo che ce l'ha vale per tutti.
    ///
    /// Il meta resta come ripiego, per quando la lista non e' ancora stata scaricata.
    contestoPromoDellaLavorazione() {
        let me = this;

        const records = me.recordsDellaLavorazione();

        for (const record of records) {
            const contesto = me.contestoPromoDelRecord(record);
            if (contesto.length > 0) {
                return contesto;
            }
        }

        try {
            const meta = ficoProcess != null && ficoProcess.metaLavorazioneCorrente != null
                ? ficoProcess.metaLavorazioneCorrente.meta
                : null;

            if (meta != null && Array.isArray(meta.context)) {
                return meta.context;
            }
        }
        catch (err) {
            console.warn("Contesto promo non leggibile dal meta della lavorazione:", err);
        }

        return [];
    },

    /// TASK-ca393f2c: le etichette presenti nella lavorazione in corso, in maiuscolo. Le tengono
    /// record e recordInTracciato. Si raccolgono una volta per lista: chi chiede il canale della
    /// grafica lo fa a ogni condizione del CSS.
    _etichetteLavorazione: null,
    etichetteDellaLavorazione() {
        let me = this;

        const inMemoria = typeof contenutoKitInLavorazione !== "undefined" && contenutoKitInLavorazione != null
            && Array.isArray(contenutoKitInLavorazione.records);
        //Senza la lista in memoria si legge il file, una volta per kit.
        const chiave = inMemoria ? contenutoKitInLavorazione.records : "kit" + idKitLavorazione;
        const quanti = inMemoria ? chiave.length : 0;
        const cache = me._etichetteLavorazione;
        if (cache != null && cache.chiave === chiave && cache.quanti === quanti) {
            return cache.etichette;
        }

        const records = me.recordsDellaLavorazione();
        const etichette = me._etichetteDeiRecord(records);
        if (records.length > 0) {
            me._etichetteLavorazione = { chiave: chiave, quanti: quanti, etichette: etichette };
        }
        return etichette;
    },

    _etichetteDeiRecord(records) {
        const etichette = new Set();
        for (const record of records || []) {
            if (record == null) {
                continue;
            }
            for (const elenco of [record.allEtichette, record.recordInTracciato != null ? record.recordInTracciato.allEtichette : null]) {
                if (Array.isArray(elenco)) {
                    elenco.forEach(e => etichette.add(String(e).trim().toUpperCase()));
                }
            }
        }
        return etichette;
    },

    /// Se una referenza della lavorazione porta l'etichetta. Serve alle etichette che dipendono dalla
    /// promo (CAT EV, CAT LOC di Edro21), che sono di tutte le sue referenze o di nessuna.
    lavorazioneConEtichetta(etichetta) {
        return this.etichetteDellaLavorazione().has(String(etichetta).trim().toUpperCase());
    },

    /// TASK-ca393f2c: il canale di cui la lavorazione prende la grafica (mastro, griglie, regole CSS,
    /// colori). E' quello della lavorazione, tranne nei volantini con un'etichetta che il cliente
    /// dichiara in canaliGrafica: in Edro21 il catalogo Evento esce per tutti con la grafica di SC.
    /// Foto, messaggi, nomi dei file e scambi con gli altri servizi restano sul canale vero
    /// (ficoProcess.getCanaleLavorazioneCorrente).
    getCanaleGrafica() {
        let me = this;

        const canale = ficoProcess.getCanaleLavorazioneCorrente();
        const regole = me.callCustom ? null : me.customPluginDB?.canaliGrafica;
        if (!canale || !Array.isArray(regole) || regole.length === 0 || ficoProcess.getTipoLavorazioneCorrente() != 1) {
            return canale;
        }

        const regola = regole.find(r => r != null && r.etichetta && r.canale && me.lavorazioneConEtichetta(r.etichetta));
        return regola != null && regola.canale !== canale.sigla ? Object.assign({}, canale, { sigla: regola.canale }) : canale;
    },

    /// TASK-ca393f2c: l'etichetta su cui la lista scaricata e i record del server non sono d'accordo, o null.
    /// Il canale della grafica si legge dalla lista, gli stili li scrive il server: con una lista vecchia il
    /// box uscirebbe con una grafica mista. Contano le etichette di canaliGrafica e, dove si usano le griglie
    /// (conLibrerie), quelle di regoleLibrerie. I record senza etichette non dicono niente.
    etichettaNonAllineata(records, conLibrerie = false) {
        let me = this;

        const config = me.callCustom ? null : me.customPluginDB;
        if (config == null || ficoProcess.getTipoLavorazioneCorrente() != 1) {
            return null;
        }

        const etichette = (config.canaliGrafica || []).map(r => r != null ? r.etichetta : null);
        if (conLibrerie) {
            (config.regoleLibrerie || []).forEach(r => etichette.push(...(r != null && r.etichette || [])));
        }
        const daControllare = etichette.filter(e => e);
        if (daControllare.length === 0) {
            return null;
        }

        const delServer = me._etichetteDeiRecord(records);
        if (delServer.size === 0) {
            return null;
        }
        return daControllare.find(e => delServer.has(String(e).trim().toUpperCase()) !== me.lavorazioneConEtichetta(e)) || null;
    },

    /// Lancia IDX-216 se la lista scaricata non e' allineata ai record del server. Va chiamata prima di
    /// toccare i box o di cambiare i dati su Istanta.
    verificaListaAllineata(records, conLibrerie = false) {
        const etichetta = this.etichettaNonAllineata(records, conLibrerie);
        if (etichetta != null) {
            //Breve: il riquadro dei messaggi taglia a 200 caratteri.
            throw new Error("Code IDX-216 Lista non aggiornata (etichetta " + etichetta + "): aggiornare la lista, riaprire la scheda e ripetere.");
        }
    },

    getLibreria() {
        let me = this;

        if (me.callCustom) {
            return null;
        }

        const rulesSet = me.customPluginDB?.regoleLibrerie;

        if (!rulesSet || rulesSet.length === 0) {
            return null;
        }

        //ruleset è una lista di
//         public class AgenziaCustomPlugin_LibreriaIndd {
//             public int ordine { get; set; }
            // public List<string> canale { get; set; } = new List < string > (); //una lista vuota indica che va bene qualsiasi canale
            // public List < string > area { get; set; } = new List < string > (); //una lista vuota indica che va bene qualsiasi area
            // public List < string > etichette { get; set; } = new List < string > (); //una lista vuota indica che non ci sono controlli sulle etichette della lavorazione
            // public List < FicoContextField > context { get; set; }
            // public List < string > nomePromo { get; set; } = new List < string > (); //una lista vuota indica che non ci sono controlli sul nome promo
            // public List < string > formati { get; set; } = new List < string > (); //una lista vuota indica che non ci sono controlli sul nome promo
            // public List < int > tipoLavorazione { get; set; } = new List < int > (); //una lista vuota indica che non ci sono controlli sul tipoLavorazione
            // public List < string > nomeLibreria { get; set; } = new List < string > (); //la lista non può essere vuota
        // }

        //il primo passo è ordinarla
        const sortedRules = rulesSet.sort((a, b) => a.ordine - b.ordine);

        var titolo = "";
        var canale = me.getCanaleGrafica();
        var siglaCanale = canale ? canale.sigla : "";
        var area = ficoProcess.getAreaLavorazioneCorrente();
        var siglaArea = area ? area.sigla : "";
        var metaLavorazione = ficoProcess.metaLavorazioneCorrente;
        if (metaLavorazione) {
            var meta = metaLavorazione.meta;
            if (meta) {
                titolo = meta.titolo || "";
            }
        }

        //I20-1003: il contesto promo si legge dai record, non piu' dal meta della lavorazione.
        var promoContext = me.contestoPromoDellaLavorazione();
        //il risultato sarà 1 o 2
        var tipoLavorazione = ficoProcess.getTipoLavorazioneCorrente();

        //leggiamo il formato delle pagine di indd
        const doc = app.activeDocument;
        const pageWidth = doc.documentPreferences.pageWidth;
        const pageHeight = doc.documentPreferences.pageHeight;
        
        var libreria = null;
        //adesso cerchiamo la prima che regola che fa match
        //per ogni campo abbiamo una lista di valori, se anche solo uno di questi valori matcha allora la regola è soddisfatta. E' soddisfatta anche se la lista è vuota.
        //nomePromo è leggermente diverso e invece che fare un confronto preciso cerchiamo se è incluso dentro il titolo della promo
        //quando un campo è stato trovato prendiamo il suo nomeLibreria
        for (const rule of sortedRules) {
            const canaleMatch = !rule.canale || rule.canale.length === 0 || rule.canale.some(c => c === siglaCanale);
            const areaMatch = !rule.area || rule.area.length === 0 || rule.area.some(a => a === siglaArea);
            //I20-1003: il confronto non guarda spazi e maiuscole. Il contesto della regola lo
            //scrive chi configura il cliente, il valore lo scrive chi compila la promo in
            //Fidelity: una regola su "BB" non deve mancare la promo salvata come "bb".
            const contextMatch = !rule.context || rule.context.length === 0
            || rule.context.every(ctx => promoContext.some(pc => me.stessoValoreContesto(pc.nome_field, ctx.nome_field) && me.stessoValoreContesto(pc.user_value, ctx.user_value)));
            const formatoMatch = !rule.formati || rule.formati.length === 0 || rule.formati.some(f => {
                const parts = f.split("x");
                if (parts.length != 2) {
                    return false;
                }
                const width = Number(parts[0]);
                const height = Number(parts[1]);
                return (Math.abs(pageWidth - width) <= 1 && Math.abs(pageHeight - height) <= 1) || (Math.abs(pageWidth - height) <= 1 && Math.abs(pageHeight - width) <= 1);
            });
            const promoMatch = !rule.nomePromo || rule.nomePromo.length === 0 || rule.nomePromo.some(np => titolo.indexOf(np) >= 0);
            const tipoLavorazioneMatch = !rule.tipoLavorazione || rule.tipoLavorazione.length === 0 || rule.tipoLavorazione.some(tl => tl === tipoLavorazione);

            //TASK-ca393f2c: basta una delle etichette. Serve dove il contesto non basta: il catalogo
            //Evento di Edro21 si riconosce da una specifica che comincia con EV_.
            const etichetteMatch = !rule.etichette || rule.etichette.length === 0 || rule.etichette.some(e => me.lavorazioneConEtichetta(e));

            if (etichetteMatch && canaleMatch && areaMatch && contextMatch && formatoMatch && promoMatch && tipoLavorazioneMatch) {
                libreria = rule.nomeLibreria;
                break;
            }
        }

        //se libreria è ancora null allora prendiamo il valore di default
        if (libreria == null) {
            //nessuna regola ha matchato
            return null;
        }

        var openedLib = app.libraries.everyItem().getElements();
        //adesso cerchiamo la prima libreria valida in lista e la restituiamo
        for (const lib of libreria) {
            //lib è il nome della libreria da cercare
            var libName = lib;

            const found = openedLib.find(l => {
                const openedName = typeof l.name === "string" ? l.name.split("$")[0] : l.name;
                return openedName === libName;
            });
            if (found && found.isValid) {
                return found;
            }
        }

        //la libreria indicata non è stata trovata tra quelle aperte, restituiamo un errore che indica che la libreria indicata non è stata trovata tra quelle aperte
        //messaggioUtente("Code PMW-005: Nessuna delle librerie richieste per questa lavorazione (" + libreria.join(", ") + ") è stata trovata tra quelle aperte. Verificare che la libreria sia aperta in InDesign e che il nome sia corretto.", "error");
        throw new Error("Code PMW-005: Nessuna delle librerie richieste per questa lavorazione (" + libreria.join(", ") + ") è stata trovata tra quelle aperte. Verificare che la libreria sia aperta in InDesign e che il nome sia corretto.");

    },

    getTemplateFiltri() {
        return this.customPluginDB?.templateFiltro || [];
    },


    //*funzioni di lettura regole
    //#region valutazione regole e istruzioni

    valutaBlocchiRegole(itemRef, blocchiRegole) {
        let me = this;

        if (!blocchiRegole || blocchiRegole.length === 0) {
            return true;
        }

        return blocchiRegole.every(blocco => me.valutaBloccoRegole(itemRef, blocco));
    },

    valutaBloccoRegole(itemRef, blocco) {
        let me = this;

        if (!blocco) {
            return true;
        }

        const regole = blocco.regole || [];
        const regoleAnnidate = blocco.regoleAnnidate || [];

        const regoleValide = regole.every(regola => me.valutaRegolaCondizione(itemRef, regola));
        const annidateValide = regoleAnnidate.every(bloccoAnnidato => me.valutaBloccoRegole(itemRef, bloccoAnnidato));

        return regoleValide && annidateValide;
    },

    valutaRegolaCondizione(itemRef, regola) {
        let me = this;

        const campo = regola.campo;
        const operatore = regola.operatore;
        const expectedValue = regola.value;

        const actualValue = me.getValueByPath(itemRef, campo);

        switch (operatore) {
            case 0: // Equals
                return me.normalize(actualValue) === me.normalize(expectedValue);

            case 1: // NotEquals
                return me.normalize(actualValue) !== me.normalize(expectedValue);

            case 2: // Contains
                return me.normalize(actualValue).indexOf(me.normalize(expectedValue)) >= 0;

            case 3: // NotContains
                return me.normalize(actualValue).indexOf(me.normalize(expectedValue)) < 0;

            case 4: // In
                return me.isIn(actualValue, expectedValue);

            case 5: // NotIn
                return !me.isIn(actualValue, expectedValue);

            case 6: // Exist
                return actualValue !== undefined && actualValue !== null && actualValue !== "";

            case 7: // NotExist
                return actualValue === undefined || actualValue === null || actualValue === "";

            default:
                console.warn("Operatore non gestito:", operatore, regola);
                return false;
        }
    },

    /// Il valore di un campo, anche annidato: prima prova la chiave letterale, perche' un campo
    /// puo' contenere il punto nel nome, e solo se non c'e' spezza il percorso.
    ///
    /// RICOLLOCAZIONE (I20-1002): questa non media niente, e' un'utilita' generica finita qui
    /// perche' serviva qui. Insieme a normalize, isIn e toFitOptions andrebbe in utility.js.
    ///
    /// DA UNIFICARE: cambiStrutturali._getNestedValue fa esattamente questo. Sono due copie
    /// della stessa funzione. Non si uniscono oggi perche' questo file richiede InDesign e sotto
    /// Node non si carica, mentre cambiStrutturali si', e importarlo da li' gli farebbe perdere
    /// il test. Serve un modulo puro che entrambi possano importare.
    getValueByPath(source, path) {
        let me = this;

        if (!source || !path) {
            return null;
        }

        if (source[path] !== undefined) {
            return source[path];
        }

        const parts = path.split(".");
        let current = source;

        for (const part of parts) {
            if (current === undefined || current === null) {
                return null;
            }

            current = current[part];
        }

        return current;
    },

    /// RICOLLOCAZIONE (I20-1002): utilita' generica, non mediazione. Destinazione: utility.js.
    normalize(value) {
        let me = this;

        if (value === undefined || value === null) {
            return "";
        }

        return String(value).toLowerCase().trim();
    },

    /// RICOLLOCAZIONE (I20-1002): utilita' generica, non mediazione. Destinazione: utility.js.
    isIn(actualValue, expectedValue) {
        let me = this;

        const actual = me.normalize(actualValue);

        if (Array.isArray(expectedValue)) {
            return expectedValue
                .map(x => me.normalize(x))
                .includes(actual);
        }

        if (typeof expectedValue === "string" && expectedValue.indexOf("||") >= 0) {
            return expectedValue
                .split("||")
                .map(x => me.normalize(x))
                .includes(actual);
        }

        if (Array.isArray(actualValue)) {
            const expected = me.normalize(expectedValue);

            return actualValue
                .map(x => me.normalize(x))
                .includes(expected);
        }

        return actual.indexOf(me.normalize(expectedValue)) >= 0;
    },




    //#endregion
}

module.exports = pluginMiddleware;
