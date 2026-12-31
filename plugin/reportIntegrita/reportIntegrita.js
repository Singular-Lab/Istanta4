/// I20-1014: il Report Integrita' - il confronto fra quello che c'e' nel documento InDesign e
/// quello che dice il server, e tutto quello che l'operatore ci fa sopra.
///
/// Il concetto sta in questa cartella:
///   reportIntegrita.js   questo: il flusso. Avvio, sync col server, file del report e della
///                        whitelist, azioni sulle segnalazioni, la scheda aperta dal report, il
///                        csv, le liste da confrontare, l'impaginazione dei nuovi
///   pannelli.js          l'interfaccia: i pannelli, le righe, lo scorrimento, la dissolvenza
///   avvio.js             le soglie e le decisioni: quando parte, quando smette di valere   puro
///   sezioneConfronti.js  la sezione Confronti: cosa e' cambiato nei campi osservati        puro
///   csv.js               il csv: nome del file, ordine delle righe, virgolettatura        puro
///   conteggi.js          i numeri sulle linguette                                         puro
///
/// Flusso e pannelli sono un oggetto solo: pannelli.js si mescola qui sotto con Object.assign,
/// quindi a runtime c'e' un solo this, come quando stavano insieme in confronti.js. La
/// divisione e' di file, non di stato.
///
/// Prima era sparso su otto file: confronti.js, indexNew.js (avviaReportIntegrita,
/// applicaConfronto e le funzioni che usavano solo loro), events.js (la regola di chiusura) e i
/// quattro moduli puri in radice. Restano fuori, di proposito:
///   - il motore di confronto, in plugin/confronti.js: lo usano anche altri;
///   - datiPrimarioPerConfronto, in indexNew.js: la usa anche la reimpaginazione;
///   - i membri di schedaRef che dicono come si comporta la scheda aperta dal report
///     (apertaDalReport, DAL_REPORT_VOCI_*...): sono stato della scheda, il report li imposta.
///
/// indexNew.js dichiara ReportIntegrita; events.js e index.html lo usano da li'. Usa come
/// globali quelle di indexNew (idKitLavorazione, pathLavorazione, messaggioUtente, showLoading,
/// scaricaContenutoKitAsync, datiPrimarioPerConfronto, ...), come faceva confronti.js.

const confronti = require('../confronti');
//I20-1124: la versione precedente di un box rifatto, sul suo livello.
const VersionePrecedente = require('../versionePrecedente');
const DnaBox = require('../dnaBox');
const BoxDerivati = require('../boxDerivati');
const XMLHttpRequestClient = require('../XMLHttpRequestClient');
const { app, PDFExportOptions, CompressionQuality } = require('indesign');
const fs = require('fs');
const NoRenderElementi = require('../noRenderElementi');
const reportIntegritaAvvio = require('./avvio');
const reportConfrontoCsv = require('./csv');
//IST-607: le regole dei bollini dell'export Correggo, per la riga del bollino che sborda.
const EsportazioneCorreggo = require('../esportazioneCorreggo');
const reportConteggi = require('./conteggi');
const reportConfronti = require('./sezioneConfronti');
//I20-1221: la sezione Correggo, le correzioni di Correggo4 da approvare e applicare.
const sezioneCorreggo = require('./sezioneCorreggo');
const cambiStrutturaliCorreggo = require('../cambiStrutturali');
//I20-1036: le statistiche della cache degli hash, scritte nel log a fine confronto. Fino a I20-1015
//cacheHashFoto era una globale di indexNew; da li' e' uscita insieme a reperimentoFoto, e senza
//questo require il confronto finiva in un ReferenceError (IDX-41) proprio prima di mostrare il
//report. E' lo stesso file di reperimentoFoto.js, quindi lo stesso oggetto e gli stessi contatori.
const cacheHashFoto = require('../reperimentoFoto/cacheHash');
//I20-1121: soglia, misure e guscio della colonna a destra, condivisi con le segnalazioni.
const VistaAffiancata = require('../vistaAffiancata');

const ReportIntegrita = {
    /// Cerca le referenze finite su una pagina diversa da quella prevista.
    async preAnalisiMismatchNumeriPagina(rangePagine, mappa) {

        //se rangePagine è null allora rangePagine diventa tutte le pagine del documento
        if (rangePagine == null || rangePagine == "") {
            rangePagine = "";
            for (let i = 0; i < docInLavorazione.pages.length; i++) {
                let pagina = docInLavorazione.pages.item(i);
                if (i == 0) {
                    rangePagine += pagina.name;
                }
                else {
                    rangePagine += "," + pagina.name;
                }
            }
        }

        if (mappa == null) {
            mappa = await confronti.mappaturaImpaginato(rangePagine, false, true);
        }
        //il server si aspetta una lista di {
        //  string nomePagina: "1",
        //  List<string>: codici: []
        //}
        //leggiamo la mappa e per ogni pagina creiamo l'oggetto con nomePagina e codici (leggendo i codiciGruppo)
        var lista = confronti.semplificazioneMappaImpaginato(mappa);

        var formData = new FormData();
        formData.append("lista", JSON.stringify(lista));

        var res = null;
        var annullata = false;

        xhrInProcess = new XMLHttpRequestClient();
        xhrInProcess.descrizione = "Confronto preliminare del Report Integrita'";
        xhrInProcess.onload = (objResult, parsed) => {
            try {
                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    }
                    catch (e) {
                        console.error("preAnalisiMismatchNumeriPagina: Errore durante il parsing della risposta JSON: " + e, "error");
                        messaggioUtente("Code CNF-005: Errore durante il parsing della risposta di preanalisi Mismatch numerica: " + e, "error");
                        inProcess = false;
                        return;
                    }
                }
                console.log(objResult);
                //mi dovrebbe tornare un oggetto con due parametri, esito, error
                if (!objResult.esito) {
                    if(objResult.errors && objResult.errors.length > 0){
                    messaggioUtente("Code CNF-006: Errore durante la preanalisi Mismatch numerica: " + objResult.errors.join(", "), "error");
                    }
                    else{
                        messaggioUtente("Code CNF-006.5: Errore indefinito durante la preanalisi Mismatch numerica", "error");
                    }
                    res = objResult;
                    return;
                }
                res = objResult;
            }
            catch (e) {
                messaggioUtente("Code CNF-007: Errore durante la preanalisi Mismatch numerica: " + e, "error");
            }
        };


        xhrInProcess.onreadystatechange = function () {
            if (xhrInProcess.readyState == 4) {
                if (xhrInProcess.status == 200) {
                } else {
                }
            }
        };

        xhrInProcess.onerror = function () {
            messaggioUtente("Code CNF-008: Errore di connessione al server durante la preanalisi", "error");
        }

        //I20-1004: annullata, non arrivera' piu' niente. Il messaggio l'ha gia' dato abort.
        xhrInProcess.onabort = function () {
            annullata = true;
        }

        xhrInProcess.send("Menabo/PreAnalisiMismatch/"+idKitLavorazione, formData, "PUT");

        var securityCounter = 0;
        while (res == null && !annullata) {
            if (securityCounter > 600) {
                messaggioUtente("Code CNF-009: Timeout durante la preanalisi", "error");
                hideLoading();
                break;
            }else{
                securityCounter++;
                await Utility.sleep(100);
            }
        }

        return res;
    },

    /// Confronta la mappa dell'impaginato coi dati del server e puo'
    /// restituire i record da reimpaginare, pagina per pagina.
    ///
    /// TASK-19c18841: origine "report" dice al server che a spostare i box e' il Report
    /// Integrita': l'autore dei box che cambiano pagina diventa il report, avviato dall'utente
    /// della sessione, invece dell'utente stesso. Senza origine l'autore e' l'utente.
    async syncImpaginatoConServer(mappa = null, preAnalisi, applicaImpaginazioni = false, origine = null){

        var lista = null;
        if (mappa != null){
            lista = confronti.semplificazioneMappaImpaginato(mappa);
        }


        var formData = new FormData();
        formData.append("preAnalisi", JSON.stringify(preAnalisi.resultPaginas));
        if (lista != null) {
            formData.append("mappa", JSON.stringify(lista));
        }
        if (origine != null) {
            formData.append("origine", origine);
        }

        var stato = null;
        var annullata = false;

        xhrInProcess = new XMLHttpRequestClient();
        xhrInProcess.descrizione = "Allineamento del Report Integrita' con il server";
        xhrInProcess.onload = async (objResult, parsed) => {
            try {
                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    }
                    catch (e) {
                        console.error("syncImpaginatoConServer: Errore durante il parsing della risposta JSON: " + e, "error");
                        messaggioUtente("Code CNF-011: Errore durante il parsing della risposta JSON: " + e, "error");
                        inProcess = false;
                        stato = "Fallita";
                        return;
                    }
                }
                console.log(objResult);
                //mi dovrebbe tornare un oggetto con due parametri, esito, error
                if (!objResult.esito) {
                    messaggioUtente("Code CNF-010: Errore durante la sincronizzazione dell'impaginato: " + objResult.error, "error");
                    stato = "Fallita";
                    return;
                }

                stato = "InProgress";
                //per objresult.recordsPerPagina, che è una lista di oggetti con nomePagina e List<List<record>> records
                //chiamiamo la funzione impaginazioneSingoloIndd(records, nomePagina) per ogni pagina
                if (objResult.recordsPerPagina && objResult.recordsPerPagina.length > 0) {
                    for (let i = 0; i < objResult.recordsPerPagina.length; i++) {
                        let paginaObj = objResult.recordsPerPagina[i];
                        if (paginaObj.records && paginaObj.records.length > 0) {
                            for (let j = 0; j < paginaObj.records.length; j++) {
                                let gruppoRecords = paginaObj.records[j];
                                //I20-1067: un box gia' nel documento il server lo ha appena registrato: le
                                //sue differenze le mostra il report, non si rifa' (diventava un box nuovo
                                //sfalsato su quello vecchio, prima ancora di vedere il report).
                                if (reportIntegritaAvvio.gruppoGiaNellaMappa(gruppoRecords, mappa)) {
                                    continue;
                                }
                                var box = await impaginazioneSingoloIndd(gruppoRecords, paginaObj.nomePagina, applicaImpaginazioni, undefined, false, null, false, false);//I20-1056: niente schermata a ogni box

                                if (box == null) {
                                    messaggioUtente("Code CNF-012: Errore durante l'impaginazione della pagina " + paginaObj.nomePagina, "error");
                                }
                            }
                        }
                    }
                }

                stato = "Completed";

            }
            catch (e) {
                console.error(e);
                messaggioUtente("Code CNF-013: Errore generico durante la sincronizzazione dell'impaginato: " + e, "error");
                //Prima lo stato restava "InProgress" e l'attesa sotto non finiva.
                stato = "Fallita";
            }
        };


        xhrInProcess.onreadystatechange = function () {
            if (xhrInProcess.readyState == 4) {
                if (xhrInProcess.status == 200) {
                } else {
                }
            }
        };

        xhrInProcess.onerror = function () {
            messaggioUtente("Code CNF-014: Errore di connessione al server durante la sincronizzazione dell'impaginato", "error");
            stato = "Fallita";
        }

        //I20-1004: annullata, non arrivera' piu' niente. Il messaggio l'ha gia' dato abort.
        xhrInProcess.onabort = function () {
            annullata = true;
        }

        xhrInProcess.send("Menabo/syncImpaginatoConServer/"+idKitLavorazione+"/"+applicaImpaginazioni, formData, "PUT");

        var securityCounter = 0;
        while (stato == null && !annullata) {
            if (securityCounter > 100) {
                messaggioUtente("Code CNF-015: Timeout durante la sincronizzazione dell'impaginato", "error");
                break;
            }
            securityCounter++;
            await Utility.sleep(100);
        }

        //I20-1004: sotto, qualunque cosa succeda, lo stato diventa "Completed". Una sync
        //annullata non e' completata: il chiamante deve fermarsi.
        if (annullata) {
            return null;
        }

        while (stato == "InProgress") {
            await Utility.sleep(100);
        }

        //I20-1040: "Fallita" se il server ha rifiutato o la risposta non si e' letta, cosi'
        //chi deve fermarsi lo sa (lo svuotamento). Il Report Integrita' controlla solo null e
        //prosegue come prima, ma senza piu' aspettare il timeout.
        if (stato === "Fallita") {
            return stato;
        }

        stato = "Completed";

        return stato;
    },

    /// I20-1040: prima di svuotare delle pagine, le referenze su cui documento e server non
    /// concordano. TASK-19c18841: vanno tutte nella finestra dello svuotamento, comprese quelle
    /// che il documento non ha piu'.
    ///
    /// resultPaginas e' la pre-analisi (Menabo/PreAnalisiMismatch) delle sole pagine da svuotare;
    /// listaDocumento la mappa di tutto il documento ridotta da semplificazioneMappaImpaginato,
    /// o null quando nessuna referenza e' presente solo sul server; pagineDaSvuotare i nomi
    /// delle pagine.
    ///
    ///   spostate       il server le ha in una pagina da svuotare, ma nel documento stanno in
    ///                  un'altra pagina, che non si svuota: { codice, idRec, paginaServer,
    ///                  paginaDocumento }. La sync le porta a quella pagina, cosi' lo
    ///                  svuotamento non ne cancella il record.
    ///   nonImpaginate  il server le ha in una pagina da svuotare, ma nel documento non ci sono
    ///                  da nessuna parte: { codice, idRec, paginaServer }. Il loro record si
    ///                  cancella con lo svuotamento.
    ///   nonRegistrate  stanno in una pagina da svuotare ma il server non le ha impaginate:
    ///                  { codice, idRec, pagina }.
    ///   registrateAltrove  stanno in una pagina da svuotare ma il server le ha impaginate su
    ///                  un'altra pagina, perche' l'operatore le ha portate li': { codice, idRec,
    ///                  pagina }. La sync le porta a questa pagina, e lo svuotamento le toglie.
    ///
    /// Una referenza che il server ha in una pagina da svuotare e che nel documento sta in
    /// un'altra pagina da svuotare non entra fra le prime due: la pre-analisi di quell'altra
    /// pagina la da' fra le registrate altrove, e cosi' compare una volta sola.
    classificaPerSvuotamento(resultPaginas, listaDocumento, pagineDaSvuotare) {
        const daSvuotare = (Array.isArray(pagineDaSvuotare) ? pagineDaSvuotare : []).map(p => String(p));
        const pagineDocumento = listaDocumento != null && Array.isArray(listaDocumento.listRefPerPagina)
            ? listaDocumento.listRefPerPagina
            : [];
        const spostate = [];
        const nonImpaginate = [];
        const nonRegistrate = [];
        const registrateAltrove = [];

        (Array.isArray(resultPaginas) ? resultPaginas : []).forEach(pagina => {
            if (pagina == null) {
                return;
            }
            const nomePagina = String(pagina.nomePagina);

            ReportIntegrita._codiciConId(pagina.codiciPresentiSoloSulServerConId, pagina.codiciPresentiSoloSulServer).forEach(codice => {
                const dove = pagineDocumento.find(p => p != null
                    && ReportIntegrita._codiciConId(p.codiciConId, p.codici).some(c => ReportIntegrita._stessaReferenza(c, codice)));
                if (dove == null) {
                    nonImpaginate.push(ReportIntegrita._conIdLavRec({ codice: codice.codice, idRec: codice.idRec, paginaServer: nomePagina }, codice));
                }
                else if (daSvuotare.indexOf(String(dove.nomePagina)) < 0) {
                    spostate.push(ReportIntegrita._conIdLavRec({ codice: codice.codice, idRec: codice.idRec, paginaServer: nomePagina, paginaDocumento: String(dove.nomePagina) }, codice));
                }
            });

            ReportIntegrita._codiciConId(pagina.codiciNonImpaginatiSulServerConId, pagina.codiciNonImpaginatiSulServer).forEach(codice => {
                nonRegistrate.push(ReportIntegrita._conIdLavRec({ codice: codice.codice, idRec: codice.idRec, pagina: nomePagina }, codice));
            });

            ReportIntegrita._codiciConId(pagina.codiciImpaginatiAPaginaDifferenteConId, pagina.codiciImpaginatiAPaginaDifferente).forEach(codice => {
                registrateAltrove.push(ReportIntegrita._conIdLavRec({ codice: codice.codice, idRec: codice.idRec, pagina: nomePagina }, codice));
            });
        });

        return { spostate: spostate, nonImpaginate: nonImpaginate, nonRegistrate: nonRegistrate, registrateAltrove: registrateAltrove };
    },

    /// Una lista di codici della pre-analisi come { codice, idRec }: quella con l'idRec se c'e',
    /// altrimenti quella di soli codici, con idRec 0. Come NormalizzaListaConFallback del server.
    _codiciConId(listaConId, listaCodici) {
        const conId = (Array.isArray(listaConId) ? listaConId : [])
            .filter(c => c != null && c.codice != null && String(c.codice) !== "")
            .map(c => ReportIntegrita._conIdLavRec({ codice: String(c.codice), idRec: !isNaN(parseInt(c.idRec)) ? parseInt(c.idRec) : 0 }, c));
        if (conId.length > 0) {
            return conId;
        }
        return (Array.isArray(listaCodici) ? listaCodici : [])
            .filter(c => c != null && String(c) !== "")
            .map(c => ({ codice: String(c), idRec: 0 }));
    },

    /// Due codici sono la stessa referenza se il codice e' uguale e, quando entrambi hanno
    /// l'idRec, anche quello: lo stesso codice puo' stare in due record del tracciato.
    /// TASK-22d7fad2: un box derivato ha codice e idRec dell'originale, ma e' un'altra referenza:
    /// e' la stessa solo di chi ha il suo idLavRec.
    _stessaReferenza(a, b) {
        if (a == null || b == null || String(a.codice).toLowerCase() !== String(b.codice).toLowerCase()) {
            return false;
        }
        if (DnaBox.idLavRecDi(a) !== DnaBox.idLavRecDi(b)) {
            return false;
        }
        return !(a.idRec > 0 && b.idRec > 0) || a.idRec === b.idRec;
    },

    /// TASK-22d7fad2: la voce con l'idLavRec dell'origine, solo se e' di un box derivato: le voci
    /// degli altri box restano com'erano.
    _conIdLavRec(voce, origine) {
        const idLavRec = DnaBox.idLavRecDi(origine);
        if (idLavRec > 0) {
            voce.idLavRec = idLavRec;
        }
        return voce;
    },

    /// TASK-22d7fad2: l'idLavRec del box di una riga del report, 0 se non e' un derivato. stato e'
    /// quello della scheda aperta o del box seguito, quando c'e'.
    _idLavRecDelRecord(record, stato = null) {
        return DnaBox.idLavRecDi(stato) || DnaBox.idLavRecDi(record?.elementoMappa);
    },

    percorsoFileReport(idKit = null) {
        const kit = idKit != null ? idKit : (typeof idKitLavorazione !== "undefined" ? idKitLavorazione : "kit");
        return Utility.percorsoDati(Utility.nomeFileReportIntegrita(kit));
    },

    _getWhitelistIntegritaFilePath(idKit = null) {
        const kit = idKit != null ? idKit : (typeof idKitLavorazione !== "undefined" ? idKitLavorazione : "kit");
        return Utility.percorsoDati(Utility.nomeFileWhitelistIntegrita(kit));
    },

    _formatReportDate(dateValue) {
        const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
        if (isNaN(date.getTime())) {
            return "";
        }

        const pad = (value) => value < 10 ? "0" + value : String(value);
        return pad(date.getDate()) + "/" + pad(date.getMonth() + 1) + "/" + date.getFullYear()
            + ", " + pad(date.getHours()) + ":" + pad(date.getMinutes()) + ":" + pad(date.getSeconds());
    },

    _cloneForReportStorage(value) {
        try {
            return JSON.parse(JSON.stringify(value, (key, val) => {
                if (key === "ref" || key === "element" || key === "item") {
                    return null;
                }

                if (typeof val === "function") {
                    return undefined;
                }

                return val;
            }));
        } catch (err) {
            console.error("Errore durante la serializzazione del report integrità:", err);
            return value;
        }
    },

    _normalizeReportIntegritaWrapper(data) {
        if (!data) return null;

        if (data.report) {
            data.report.recordCambiati = data.report.recordCambiati || [];
            data.report.recordUsciti = data.report.recordUsciti || [];
            data.report.recordConErrori = data.report.recordConErrori || [];
            data.report.recordGiusti = data.report.recordGiusti || [];
            data.report.recordNuoviRisolti = data.report.recordNuoviRisolti || [];
            //IST-640: i report salvati prima dei Risolti li prendono vuoti.
            data.report.recordRisolti = data.report.recordRisolti || [];
            data.uiPrefs = data.uiPrefs || {};
            return data;
        }

        data.recordCambiati = data.recordCambiati || [];
        data.recordUsciti = data.recordUsciti || [];
        data.recordConErrori = data.recordConErrori || [];
        data.recordGiusti = data.recordGiusti || [];
        data.recordNuoviRisolti = data.recordNuoviRisolti || [];
        data.recordRisolti = data.recordRisolti || [];

        const createdAt = new Date().toISOString();
        return {
            schemaVersion: 1,
            idKit: typeof idKitLavorazione !== "undefined" ? idKitLavorazione : null,
            createdAt,
            createdAtLabel: this._formatReportDate(createdAt),
            report: data,
            uiPrefs: {}
        };
    },

    /// Il report vive in un file JSON nella cartella di lavorazione.
    /// ATTENZIONE: indexNew ricostruisce a mano lo stesso percorso quando
    /// percorsoFileReport non risponde. Il nome del file e' scritto in due posti, ed e'
    /// uno dei motivi per cui il report andrebbe raccolto in un modulo suo.
    leggiReportIntegritaLocale(idKit = null) {
        try {
            const filePath = this.percorsoFileReport(idKit);
            let data = readFile(filePath);
            if (typeof data === "string") {
                data = JSON.parse(data);
            }

            const wrapper = this._normalizeReportIntegritaWrapper(data);
            if (wrapper) {
                wrapper.filePath = filePath;
            }
            return wrapper;
        } catch (err) {
            console.error("Errore lettura report integrità locale:", err);
            return null;
        }
    },

    salvaReportIntegritaLocale(report, options = {}) {
        const createdAt = options.createdAt || new Date().toISOString();
        const wrapper = {
            schemaVersion: 1,
            idKit: typeof idKitLavorazione !== "undefined" ? idKitLavorazione : null,
            createdAt,
            createdAtLabel: this._formatReportDate(createdAt),
            report: this._cloneForReportStorage(report || {}),
            uiPrefs: this._cloneForReportStorage(options.uiPrefs || {})
        };

        const filePath = this.percorsoFileReport();
        Utility.scriviFileDiLavoro(filePath, JSON.stringify(wrapper, null, 2));
        return wrapper;
    },

    eliminaReportIntegritaLocale(idKit = null) {
        try {
            const filePath = this.percorsoFileReport(idKit);
            fs.unlinkSync(filePath);
        } catch (err) {

        }
    },

    _getEmptyWhitelistIntegrita() {
        return {
            schemaVersion: 1,
            idKit: typeof idKitLavorazione !== "undefined" ? idKitLavorazione : null,
            recordCambiati: [],
            recordUsciti: []
        };
    },

    leggiWhitelistIntegritaLocale() {
        try {
            const filePath = this._getWhitelistIntegritaFilePath();

            let data = readFile(filePath);
            if(data == null){
                return this._getEmptyWhitelistIntegrita();
            }
            if (typeof data === "string") {
                data = JSON.parse(data);
            }

            data = data || {};
            data.recordCambiati = data.recordCambiati || [];
            data.recordUsciti = data.recordUsciti || [];
            return data;
        } catch (err) {
            return this._getEmptyWhitelistIntegrita();
        }
    },

    salvaWhitelistIntegritaLocale(whitelist) {
        const data = Object.assign(this._getEmptyWhitelistIntegrita(), whitelist || {});
        Utility.scriviFileDiLavoro(this._getWhitelistIntegritaFilePath(), JSON.stringify(this._cloneForReportStorage(data), null, 2));
        return data;
    },

    /// Cosa fare quando un report e' gia' aperto: riusarlo, chiedere
    /// all'operatore o rifarlo. Le soglie orarie stanno in reportIntegritaAvvio.js, che e'
    /// verificabile; qui resta il dialogo con l'operatore.
    async richiediAzioneReportIntegritaEsistente(wrapper) {
        //I20-981: le soglie (oltre quattro ore si rifa' senza chiedere, oltre due la data va
        //in evidenza) stanno in reportIntegritaAvvio, dove si possono verificare.
        const createdAt = wrapper?.createdAt || wrapper?.createdAtLabel;
        const decisione = reportIntegritaAvvio.decidiReportEsistente(createdAt);

        if (!decisione.chiedi) {
            return "new";
        }

        const oldStyle = decisione.vecchio ? "color:#b00020;font-weight:700;" : "color:#111;";
        const message = "Esiste già un report integrità creato in data "
            + "<span style=\"" + oldStyle + "\">" + this._formatReportDate(decisione.data) + "</span>.";

        return await this._confirmTreAzioniReport(message, [
            { value: "open", label: "Riapri", color: "#007bff" },
            { value: "new", label: "Nuovo report", color: "#007bff" },
            { value: "cancel", label: "Annulla", color: "#dc3545" }
        ]);
    },

    //I20-981: il report resta aperto su un documento preciso e tiene isBusy per se'.
    //Chi lo chiude, a mano o perche' il documento e' cambiato, passa da qui: cosi' lo stato,
    //il busy e le finestre restano coerenti.
    _reportIntegritaAperto: false,

    _documentoDelReport: "",

    reportIntegritaAperto() {
        return this._reportIntegritaAperto === true;
    },

    documentoDelReport() {
        return this._documentoDelReport || "";
    },

    chiudiReportIntegrita(motivo = null) {
        if (!this.reportIntegritaAperto()) {
            return false;
        }

        //Il report puo' chiudersi mentre l'operatore sta nella scheda di una sua referenza
        //(succede al cambio di documento): la scheda va smontata, ma senza ricontrollare
        //niente, perche' il report a cui il ricontrollo servirebbe non c'e' piu'.
        if (this._schedaDalReport != null) {
            const schedaAperta = this._schedaDalReport;
            this._schedaDalReport = null;

            if (schedaAperta.timer != null) {
                clearInterval(schedaAperta.timer);
            }

            this._terminaSchedaDalReport();
        }

        //I20-1121: nella forma a colonna il box portato sotto gli occhi da Trova non si ricontrolla:
        //il report a cui il ricontrollo servirebbe se ne sta andando.
        this._smettiDiSeguireBox();

        const forma = this._formaReport;
        this._reportIntegritaAperto = false;
        this._documentoDelReport = "";
        this._formaReport = null;

        try {
            $("#confrontoInfoOverlay").remove();
            if (forma === "colonna") {
                this._chiudiColonnaReport();
            }
            else {
                Modali.chiudiModal();
            }
        }
        catch (err) {
            console.error("Errore durante la chiusura del report integrità:", err);
        }

        //Affiancato il report non tiene il busy (a sinistra si lavora), e non lo toglie a chi lo
        //tiene adesso.
        if (forma !== "colonna" && typeof indesignEvents !== "undefined" && indesignEvents?.setBusy) {
            indesignEvents.setBusy(false);
        }

        if (motivo != null) {
            messaggioUtente("Report integrità chiuso: " + motivo, "warning", false, 6);
        }

        return true;
    },

    //I20-1121: la vista affiancata del report. Con il pannello largo almeno VistaAffiancata.SOGLIA il
    //report non copre piu' il Plugin: e' una colonna fissa a destra, e a sinistra il Plugin resta
    //com'e', con gli eventi accesi. "Trova" allora porta sul box senza vista controllata: la scheda si
    //apre a sinistra come per qualunque box selezionato, con tutti i suoi menu, e il report resta
    //aperto. La riga si ricontrolla quando l'operatore lascia il box (due vigilanze), preme Trova su
    //un'altra riga, preme "Ricontrolla box" o il pannello si stringe sotto la soglia. Una colonna alla
    //volta, e il report ha la precedenza: le segnalazioni affiancate si chiudono, e mentre il report
    //e' affiancato si aprono come popup.
    ID_COLONNA: "colonnaReportIntegrita",

    ID_CORPO_COLONNA: "bodyConfrontoReportColonna",

    ID_AZIONI_COLONNA: "pulsantiTestataConfrontoColonna",

    ID_RICONTROLLA_BOX: "ricontrollaBoxReport",

    /// "popup" o "colonna" mentre il report e' aperto, null da chiuso.
    _formaReport: null,

    /// Il box su cui Trova ha portato l'operatore nella forma a colonna, finche' la sua riga non si
    /// ricontrolla: { payloadId, payload, record, box, codiceGruppo, idRec, timer, vigilanzeFuori }.
    _boxSeguito: null,

    /// Il pannello ha cambiato forma mentre un'azione del report lavorava: si adatta alla fine.
    _adattaDopoAzione: false,

    reportAffiancato() {
        return this.reportIntegritaAperto() && this._formaReport === "colonna";
    },

    /// Il report nella colonna. Il guscio lo fa VistaAffiancata; qui il corpo e le azioni in testata
    /// (i pulsanti del csv li mette compilaReportConfronto, come nella testata del popup). Se la
    /// colonna c'e' gia' si riusa: il ridisegno del report passa di qui ad ogni azione.
    _apriColonnaReport() {
        if (VistaAffiancata.colonnaAperta(this.ID_COLONNA) && document.getElementById(this.ID_CORPO_COLONNA) != null) {
            this._formaReport = "colonna";
            return;
        }

        //Una colonna alla volta: le segnalazioni affiancate lasciano il posto al report.
        if (typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null) {
            SchermataSegnalazioni.chiudiColonna(true);
        }

        //Dal popup: la finestra si chiude e gli eventi ripartono, perche' accanto al report si
        //lavora sul documento e la scheda segue la selezione.
        if (this._formaReport === "popup") {
            $("#confrontoInfoOverlay").remove();
            Modali.chiudiModal();
            if (typeof indesignEvents !== "undefined" && indesignEvents?.setBusy) {
                indesignEvents.setBusy(false);
            }
        }

        const ricontrolla = document.createElement("button");
        ricontrolla.id = this.ID_RICONTROLLA_BOX;
        ricontrolla.type = "button";
        ricontrolla.textContent = "Ricontrolla box";
        ricontrolla.style.height = "25px";
        ricontrolla.style.cursor = "pointer";
        ricontrolla.style.marginRight = "8px";
        ricontrolla.style.display = "none";
        Tooltip.impostaTooltip(ricontrolla, "Ricontrolla adesso la riga del box trovato, senza lasciarlo");
        ricontrolla.onclick = () => this._ricontrollaBoxSeguito("pulsante");

        const azioni = document.createElement("div");
        azioni.id = this.ID_AZIONI_COLONNA;
        azioni.style.display = "flex";
        azioni.style.alignItems = "center";
        azioni.appendChild(ricontrolla);

        const guscio = VistaAffiancata.creaColonna({
            id: this.ID_COLONNA,
            titolo: "Report Integrità",
            azioni: [azioni],
            scorre: false,
            alChiudi: async () => {
                //La stessa domanda della X del popup (index.html).
                if (await Modali.confirm('Sicuro di voler interrompere il processo di controllo integrità?')) {
                    this.chiudiReportIntegrita();
                }
            }
        });

        guscio.corpo.append($('<div></div>').attr('id', this.ID_CORPO_COLONNA)
            .css({ flex: '1 1 auto', minHeight: '0', display: 'flex', flexDirection: 'column' }));

        this._formaReport = "colonna";
        this._allineaSegnalino();
    },

    _chiudiColonnaReport() {
        VistaAffiancata.togliColonna(this.ID_COLONNA);
        this._allineaSegnalino();
    },

    /// Il segnalino delle segnalazioni si aggancia al bordo della colonna aperta, qualunque sia.
    _allineaSegnalino() {
        try {
            if (typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null) {
                SchermataSegnalazioni.allineaSegnalino();
            }
        }
        catch (err) {
            //il segnalino resta dov'e'
        }
    },

    /// Il pannello ha cambiato larghezza (onresizeWindow): il report aperto prende la forma che gli
    /// spetta. Con la scheda in vista controllata (Trova dal popup) non si tocca: torna alla X. Mentre
    /// un'azione lavora si aspetta che finisca. Passando a popup, la riga del box seguito si
    /// ricontrolla prima: nel popup non c'e' un box da seguire.
    async adattaVista() {
        try {
            if (!this.reportIntegritaAperto() || this._schedaDalReport != null) {
                return;
            }

            const forma = VistaAffiancata.forma(VistaAffiancata.larghezzaPannello());
            if (forma === this._formaReport) {
                return;
            }

            if (this.azioneReportInCorso()) {
                this._adattaDopoAzione = true;
                return;
            }

            if (forma === "popup" && this._boxSeguito != null) {
                await this._ricontrollaBoxSeguito("pannello stretto");
                if (!this.reportIntegritaAperto()
                    || VistaAffiancata.forma(VistaAffiancata.larghezzaPannello()) === this._formaReport) {
                    return;
                }
            }

            this._saveCurrentReportAndWhitelist();
            this._refreshConfrontoReportUi();
        }
        catch (err) {
            console.error("Code CNF-87 Report non adattato alla larghezza del pannello:", err);
        }
    },

    /// Le azioni che lavorano sul documento, nella forma a colonna, fermano gli eventi finche'
    /// lavorano: nel popup li ferma gia' il report aperto. Alla fine, se intanto il pannello ha
    /// cambiato forma, il report si adatta.
    async _conEventiFermi(lavoro) {
        const affiancato = this.reportAffiancato();
        if (affiancato && typeof indesignEvents !== "undefined" && indesignEvents?.setBusy) {
            indesignEvents.setBusy(true);
        }

        try {
            return await lavoro();
        }
        finally {
            if (affiancato && typeof indesignEvents !== "undefined" && indesignEvents?.setBusy) {
                indesignEvents.setBusy(false);
            }
            this._adattaSeRimandato();
        }
    },

    /// Se il pannello ha cambiato forma mentre un'azione lavorava, il report si adatta adesso.
    /// Il controllo lo fa adattaVista, appena l'azione ha liberato l'interruttore.
    _adattaSeRimandato() {
        if (this._adattaDopoAzione) {
            this._adattaDopoAzione = false;
            setTimeout(() => this.adattaVista(), 0);
        }
    },

    /// Trova nella forma a colonna: la riga del box seguito fin qui si ricontrolla, poi si porta
    /// l'operatore sul nuovo box. Niente vista controllata: la selezione fa aprire la scheda a
    /// sinistra come sempre, appena gli eventi ripartono.
    async _seguiBoxDalReport(payloadId, payload) {
        const record = payload?.record?._fullReportRecord || payload?.record;

        if (this._boxSeguito != null) {
            const categoriaPrima = this._categoriaDelRecord(record);
            await this._ricontrollaBoxSeguito("altro trova");
            //Il ricontrollo puo' aver tolto dal report proprio questa riga: allora non c'e' piu'
            //niente da trovare.
            if (categoriaPrima != null && this._categoriaDelRecord(record) == null) {
                return;
            }
        }

        //IST-647: il percorso del Trova resta nel tracciato: quale riga, come si e' trovato il box e
        //dove sta la selezione subito dopo. Se il box selezionato non e' quello della riga, qui si vede.
        this._tracciaScheda("trova:richiesta", { payloadId, record: this._descriviRecord(record) });
        const ricerca = {};
        const box = this._findElemento(payload, ricerca);
        this._tracciaScheda("trova:box", {
            via: ricerca.via || null,
            scartato: ricerca.scartato || null,
            box: this._descriviBox(box),
            selezione: this._idsDellaSelezione()
        });
        if (box == null) {
            return;
        }

        try {
            if (typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null) {
                SchermataSegnalazioni.centraSullaSelezione(app.activeWindow);
            }
        }
        catch (err) {
            //la vista resta dov'e'
        }

        const dna = Utility.getDnaOfBox(box);
        if (dna == null) {
            //Si seleziona soltanto: senza dna la scheda non si rilegge, e la riga non si ricontrolla.
            messaggioUtente("Code CNF-88 Il box non ha un dna leggibile: la riga non si potra' ricontrollare", "warning", false, 5);
            return;
        }

        this._boxSeguito = {
            payloadId,
            payload,
            record,
            box,
            codiceGruppo: dna.codice_gruppo,
            idRec: dna.idRec,
            idLavRec: DnaBox.idLavRecDi(dna),
            timer: null,
            vigilanzeFuori: 0
        };

        this._tracciaScheda("seguito:inizio", {
            record: this._descriviRecord(record),
            box: this._descriviBox(box),
            dna: { codice: dna.codice, codiceGruppo: dna.codice_gruppo, idRec: dna.idRec }
        });

        this._mostraRicontrollaBox(true);
        this._boxSeguito.timer = setInterval(() => this._vigilaBoxSeguito(), this.INTERVALLO_VIGILANZA_SCHEDA);
    },

    _mostraRicontrollaBox(visibile) {
        const pulsante = document.getElementById(this.ID_RICONTROLLA_BOX);
        if (pulsante != null) {
            pulsante.style.display = visibile ? "" : "none";
        }
    },

    /// Smette di seguire il box, senza ricontrollare. Restituisce lo stato che si seguiva.
    _smettiDiSeguireBox() {
        const stato = this._boxSeguito;
        this._boxSeguito = null;
        if (stato != null && stato.timer != null) {
            clearInterval(stato.timer);
        }
        this._mostraRicontrollaBox(false);
        return stato;
    },

    /// Ad ogni vigilanza: l'operatore e' ancora sul box (o dentro)? Due vigilanze di fila fuori, e la
    /// riga si ricontrolla (reportIntegritaAvvio.contoAbbandono). Mentre il report o la scheda
    /// lavorano, o c'e' una vista controllata aperta, non si conta.
    _vigilaBoxSeguito() {
        const stato = this._boxSeguito;
        if (stato == null || stato.ricontrolloInCorso) {
            return;
        }

        let inPausa = this.azioneReportInCorso() || (typeof schedaRef !== "undefined" && schedaRef?.isBusy === true);
        try {
            if (typeof indesignEvents !== "undefined" && indesignEvents?.vistaControllataAperta?.()) {
                inPausa = true;
            }
        }
        catch (err) {
            //senza eventi non c'e' vista controllata
        }

        let sulBox = true;
        if (!inPausa) {
            //La selezione dice solo se l'operatore e' ancora sul box: il box lo tiene il report.
            try {
                sulBox = reportIntegritaAvvio.selezioneSulBox(app.selection, this._idDelBoxSeguito(stato));
            }
            catch (err) {
                //Una selezione che non si legge non dice che l'operatore se n'e' andato.
                return;
            }

            //IST-647: alla prima vigilanza libera si scrive dove sta la selezione: se qualcuno l'ha
            //riportata su un altro box dopo il Trova, il tracciato lo dice.
            if (stato.selezioneTracciata !== true) {
                stato.selezioneTracciata = true;
                this._tracciaScheda("trova:selezioneAllaVigilanza", {
                    sulBox,
                    box: this._descriviBox(stato.box),
                    selezione: this._idsDellaSelezione()
                });
            }
        }

        const esito = reportIntegritaAvvio.contoAbbandono(stato.vigilanzeFuori, sulBox, inPausa);
        stato.vigilanzeFuori = esito.conto;
        if (esito.ricontrolla) {
            this._tracciaScheda("seguito:abbandono", { box: this._descriviBox(stato.box) });
            this._ricontrollaBoxSeguito("box lasciato");
        }
    },

    /// L'id del box seguito. Reimpagina e cambi strutturali lo rifanno: allora lo si ritrova per
    /// codice gruppo, come fa il riaggancio della scheda dal report. null se non c'e' piu'.
    _idDelBoxSeguito(stato) {
        try {
            if (!schedaRef.serveRiaggancioDalReport(stato.box)) {
                return stato.box.id;
            }
        }
        catch (err) {
            //si ritrova sotto
        }

        const box = this._resolveBoxByCodiceGruppo(stato.record);
        if (box == null) {
            return null;
        }
        stato.box = box;
        try {
            return box.id;
        }
        catch (err) {
            return null;
        }
    },

    /// Il ricontrollo della riga del box seguito: lo stesso della chiusura della scheda dal report
    /// (_ricontrollaReferenzaDopoScheda), ma il report e' rimasto aperto e non si riapre.
    async _ricontrollaBoxSeguito(motivo) {
        const stato = this._smettiDiSeguireBox();
        if (stato == null || !this.reportIntegritaAperto()) {
            return;
        }
        stato.ricontrolloInCorso = true;

        const giaInCorso = this.azioneReportInCorso();
        this._azioneReportInCorso = true;
        showLoading("Aggiorno la referenza nel report...");

        this._tracciaScheda("seguito:ricontrollo", {
            motivo,
            box: this._descriviBox(stato.box),
            record: this._descriviRecord(stato.record)
        });

        try {
            let piano = null;
            try {
                piano = await this._ricontrollaReferenzaDopoScheda(stato);
            }
            catch (err) {
                console.error("Ricontrollo della referenza non riuscito:", err);
                this._tracciaScheda("seguito:eccezione", { errore: String(err), stack: err?.stack || null });
                messaggioUtente("Code CNF-89 Ricontrollo della referenza non riuscito: il report resta com'era", "error", false, 6);
            }

            hideLoading();

            if (piano != null && this.reportIntegritaAperto()) {
                //IST-647: con un altro Trova l'operatore va su un'altra riga: il report non lo riporta
                //sulla riga di prima.
                await this._applicaPianoRicontrollo(piano, { evidenzia: motivo !== "altro trova" });
            }
        }
        finally {
            hideLoading();
            if (!giaInCorso) {
                this._azioneReportInCorso = false;
                this._adattaSeRimandato();
            }
        }
    },

    /// IST-647: la riga del box seguito si ricontrolla senza lasciare il box: l'operatore resta li',
    /// e il report continua a seguirlo. Serve quando nella scheda cambia il segnalino (una
    /// segnalazione risolta, una differenza sistemata). Mentre il report o un altro ricontrollo
    /// lavorano non si fa: ci pensano loro, o la vigilanza quando l'operatore lascia il box.
    async _ricontrollaRigaSeguita(motivo) {
        const stato = this._boxSeguito;
        if (stato == null || stato.ricontrolloInCorso || this.azioneReportInCorso() || !this.reportIntegritaAperto()) {
            return false;
        }
        stato.ricontrolloInCorso = true;
        this._azioneReportInCorso = true;
        showLoading("Aggiorno la referenza nel report...");

        this._tracciaScheda("seguito:ricontrolloSulBox", {
            motivo,
            box: this._descriviBox(stato.box),
            record: this._descriviRecord(stato.record)
        });

        try {
            //Risolvere una segnalazione rifa' il gruppo del box: il riferimento si ritrova prima.
            this._idDelBoxSeguito(stato);

            let piano = null;
            try {
                piano = await this._ricontrollaReferenzaDopoScheda(stato);
            }
            catch (err) {
                console.error("Ricontrollo della referenza non riuscito:", err);
                this._tracciaScheda("seguito:eccezione", { errore: String(err), stack: err?.stack || null });
                messaggioUtente("Code CNF-95 Ricontrollo della referenza non riuscito: il report resta com'era", "error", false, 6);
            }

            hideLoading();

            if (piano != null && this.reportIntegritaAperto() && this._boxSeguito === stato) {
                await this._applicaPianoRicontrollo(piano);
            }
            return piano != null;
        }
        finally {
            hideLoading();
            stato.ricontrolloInCorso = false;
            this._azioneReportInCorso = false;
            this._adattaSeRimandato();
        }
    },

    /// IST-647: la scheda ref ha ridisegnato il segnalino accanto al codice (schedaRef.
    /// aggiornaPulsanteSegnalazioni). Con il report affiancato, se la scheda e' sul box seguito e il
    /// segnalino e' cambiato dall'ultima volta, la riga si ricontrolla subito, senza lasciare il box.
    /// Mentre la scheda lavora il segnalino puo' passare per stati di mezzo: si ricorda, ma non conta.
    segnalinoDellaScheda(box, dati) {
        const stato = this._boxSeguito;
        if (stato == null || !this.reportAffiancato() || !this._eDelBoxSeguito(stato, box)) {
            return false;
        }

        const firma = reportIntegritaAvvio.firmaSegnalino(dati);
        const prima = stato.firmaSegnalino;
        stato.firmaSegnalino = firma;

        if (typeof schedaRef !== "undefined" && schedaRef?.isBusy === true) {
            return false;
        }
        if (!reportIntegritaAvvio.segnalinoCambiato(prima, firma)) {
            return false;
        }

        this._tracciaScheda("seguito:segnalinoCambiato", { prima, adesso: firma, box: this._descriviBox(box) });
        this._ricontrollaRigaSeguita("segnalino cambiato");
        return true;
    },

    /// IST-647: se un box e' quello seguito. Non per id: risolvere una segnalazione rifa' il gruppo,
    /// e il box nuovo ha un altro id. Si guarda il dna: codice gruppo, idRec e derivato.
    _eDelBoxSeguito(stato, box) {
        if (box == null) {
            return false;
        }
        let dna = null;
        try {
            dna = Utility.getDnaOfBox(box);
        }
        catch (err) {
            dna = null;
        }
        if (dna == null) {
            return false;
        }
        return String(dna.codice_gruppo || "").trim() === String(stato.codiceGruppo || "").trim()
            && !reportIntegritaAvvio.boxDiUnAltraRiga(
                { codiceGruppo: dna.codice_gruppo, idRec: dna.idRec, idLavRec: DnaBox.idLavRecDi(dna) },
                { codiceGruppo: stato.codiceGruppo, idRec: stato.idRec, idLavRec: stato.idLavRec });
    },

    /// IST-647: le azioni di una riga (Risolvi, Whitelist, Elimina, Fix) la tolgono o la rifanno: se
    /// era la riga del box seguito, il report smette di seguirlo. Altrimenti il Trova successivo
    /// ricontrollerebbe prima una riga che non c'e' piu', lasciando la selezione su quel box mentre
    /// rilegge il dato, e la potrebbe rimettere nel report.
    _lasciaBoxSeguitoDellaRiga(record, azione) {
        const stato = this._boxSeguito;
        const target = record?._fullReportRecord || record;
        if (stato == null || target == null || !this._sameReportRecord(stato.record, target)) {
            return false;
        }
        this._tracciaScheda("seguito:lasciatoDallAzione", { azione, record: this._descriviRecord(target) });
        this._smettiDiSeguireBox();
        return true;
    },

    /// IST-647: gli id degli oggetti selezionati in InDesign, solo per il tracciato: il box il report
    /// lo tiene da se', non lo legge dalla selezione. null se non si legge.
    _idsDellaSelezione() {
        try {
            return this._idsDegliOggetti(app.selection);
        }
        catch (err) {
            return null;
        }
    },

    _idsDegliOggetti(selezione) {
        try {
            if (selezione == null) {
                return [];
            }
            const ids = [];
            for (let i = 0; i < selezione.length; i++) {
                try {
                    ids.push(selezione[i].id);
                }
                catch (err) {
                    ids.push(null);
                }
            }
            return ids;
        }
        catch (err) {
            return null;
        }
    },


    //I20-981 (Lotto 4a): la scheda referenza aperta dal report. Non e' una copia della scheda:
    //e' la scheda vera, mostrata al posto del report. Una copia avrebbe voluto dire duplicare
    //il markup di index.html e i suoi id, cioe' due schede destinate ad allontanarsi; e in
    //ogni caso i modal della scheda (info, noRender, cambia foto) svuotano #bodyModal, che e'
    //dove vive il report: sotto la scheda il report non sopravvivrebbe comunque. Percio' il
    //report si chiude e si riapre dal suo stato, che e' in memoria e su disco.,

    //Ogni quanto si controlla che la scheda sia ancora agganciata al suo box e che la
    //navigazione resti bloccata. La scheda si ridisegna da sola e diversi suoi flussi
    //liberano gli eventi uscendo: il blocco va riaffermato, non solo impostato.
    /// Ogni quanto si controlla se la scheda aperta dal report e' stata
    /// chiusa, per rifare il confronto su quella referenza.
    INTERVALLO_VIGILANZA_SCHEDA: 600,

    //Oltre questo tempo la rilettura della scheda dal server si considera persa: meglio
    //lasciare il report com'era che restare appesi con il caricamento davanti.
    /// Oltre questa attesa si smette di aspettare la rilettura della scheda.
    /// getSchedaRef non ha un modo di essere fermata: la risposta tardiva si lascia cadere, ma
    /// l'operatore non deve restare fermo.
    ATTESA_MASSIMA_RILETTURA_SCHEDA: 20000,

    schedaDalReportAperta() {
        return this._schedaDalReport != null;
    },

    //I20-981: il tracciato di quello che la scheda aperta dal report fa davvero. Il collaudo
    //vede il risultato ma non il percorso, e senza il percorso si tira a indovinare: qui ogni
    //passo lascia una riga in logs/schedaDalReport.log nella cartella di lavorazione, oltre
    //che in console. Non puo' mai fermare il flusso: se non riesce a scrivere, tace.
    FILE_TRACCIATO_SCHEDA: "/logs/schedaDalReport.log",

    _tracciaScheda(evento, dati) {
        try {
            const riga = "[" + new Date().toISOString() + "] " + evento +
                (dati != null ? " | " + JSON.stringify(dati) : "");

            console.log("SchedaDalReport " + riga);

            const percorso = pathLavorazione + this.FILE_TRACCIATO_SCHEDA;
            let contenuto = "";

            try {
                contenuto = fs.readFileSync(percorso, "utf8") || "";
            }
            catch (err) {
                contenuto = "";
            }

            fs.writeFileSync(percorso, contenuto + riga + "\n");
        }
        catch (err) {
            console.error("Tracciato della scheda non scritto:", err);
        }
    },

    _descriviBox(box) {
        try {
            if (box == null) {
                return { presente: false };
            }

            return {
                presente: true,
                valido: box.isValid === true,
                id: box.isValid ? box.id : null,
                pagina: box.isValid && box.parentPage != null ? box.parentPage.name : null
            };
        }
        catch (err) {
            return { presente: true, valido: false, errore: String(err) };
        }
    },

    _descriviRecord(record) {
        try {
            const differenze = Array.isArray(record?.preAnalisi?.differenze) ? record.preAnalisi.differenze : [];
            return {
                codiceGruppo: record?.codiceGruppo || null,
                inddId: record?.inddId ?? null,
                refIdMappa: record?.elementoMappa?.refId ?? null,
                numeroPagina: record?.numeroPagina ?? null,
                duplicato: record?.duplicateInfo != null,
                recordsScheda: Array.isArray(record?.schedaRef?.records) ? record.schedaRef.records.length : null,
                differenze: differenze.map(d => (d?.label || "") + ": " + (d?.difference || "") + (d?.origine ? " [" + d.origine + "]" : "")),
                errori: Array.isArray(record?.preAnalisi?.errors) ? record.preAnalisi.errors : []
            };
        }
        catch (err) {
            return { errore: String(err) };
        }
    },

    _descriviDatiConfronto(records) {
        try {
            const dati = typeof datiPrimarioPerConfronto === "function" ? datiPrimarioPerConfronto(records) : null;
            if (dati == null) {
                return { primario: false, records: (records || []).length };
            }

            return {
                primario: true,
                records: (records || []).length,
                sottogruppo: dati.primario?.sottogruppo != null,
                compiledFields: (dati.compiledFields || []).map(c => c?.labelName),
                deletedFields: (dati.deletedFields || []).length,
                listaFoto: (dati.listaFoto || []).map(f => f?.nomeFoto),
                fotoExtra: (dati.fotoExtra || []).length,
                fotoExtraAuto: (dati.fotoExtraAuto || []).length,
                noRender: (dati.tracciatoPrimario?.noRenderElementi || []).length
            };
        }
        catch (err) {
            return { errore: String(err) };
        }
    },

    /// Il Trova: prima porta l'operatore sul box, poi gli apre la scheda di quella referenza
    /// al posto del report.
    async _apriSchedaDalReport(payloadId, payload) {
        if (this._schedaDalReport != null) {
            return;
        }

        //I20-1124: la versione precedente di un box si seleziona e basta: la scheda non si apre,
        //ne' in vista controllata ne' accanto al report.
        if (reportIntegritaAvvio.eRecordVersionePrecedente(payload?.record)) {
            this._findElemento(payload);
            return;
        }

        //I20-1121: accanto al report non c'e' vista controllata: si segue il box.
        if (this.reportAffiancato()) {
            await this._seguiBoxDalReport(payloadId, payload);
            return;
        }

        const box = this._findElemento(payload);
        if (box == null) {
            return;
        }

        const dna = Utility.getDnaOfBox(box);
        if (dna == null) {
            messaggioUtente("Code CNF-70 Il box non ha un dna leggibile: la scheda non si puo' aprire", "error", false, 5);
            return;
        }

        const record = payload?.record?._fullReportRecord || payload?.record;

        this._schedaDalReport = {
            payloadId,
            payload,
            record,
            //Il box lo teniamo noi: la selezione dell'operatore va e viene, e anche la scheda
            //la puo' perdere svuotandosi. Quello che conta e' se questo riferimento e' ancora
            //valido, e quello si chiede al box, non a chi lo ha selezionato.
            box,
            codiceGruppo: dna.codice_gruppo,
            idRec: dna.idRec,
            idLavRec: DnaBox.idLavRecDi(dna),
            timer: null,
            riaggancioInCorso: false
        };

        this._tracciaScheda("apertura", {
            payloadId,
            tipo: payload?.tipo || null,
            recordVisibileEraFiltrato: payload?.record?._fullReportRecord != null,
            record: this._descriviRecord(record),
            box: this._descriviBox(box),
            dna: { codice: dna.codice, codiceGruppo: dna.codice_gruppo, idRec: dna.idRec },
            report: this._dimensioniReport()
        });

        //Il report si chiude qui: il suo stato resta in _confrontoReportState e lo si riapre
        //alla X. chiudiModal rimette visibile la schermata principale, che e' dove sta la
        //scheda.
        Modali.chiudiModal();

        $("#refImage").show();
        this._crChiusuraSchedaDalReport();
        this._applicaBloccoSchedaDalReport();

        showLoading("Caricamento scheda REF");
        //La scheda deve sapere da dove arriva: le azioni strutturali della schermata di edit
        //non si offrono a chi e' venuto qui a sistemare una segnalazione.
        schedaRef.apertaDalReport = true;
        schedaRef.setInvalidated(false);
        schedaRef.initSchedaRef(this._refPerSchedaDalReport(box, dna));

        //initSchedaRef libera gli eventi uscendo: da qui in avanti devono restare fermi, e il
        //vigilante li riafferma ad ogni giro.
        this._applicaBloccoSchedaDalReport();
        this._schedaDalReport.timer = setInterval(
            () => this._vigilaSchedaDalReport(), this.INTERVALLO_VIGILANZA_SCHEDA);
    },

    _refPerSchedaDalReport(box, dna) {
        let pagina = -1;
        let paginaRef = null;
        let bounds = null;

        try {
            paginaRef = box.parentPage;
            pagina = paginaRef == null ? -1 : parseInt(paginaRef.name);
            bounds = box.geometricBounds;
        }
        catch (err) {
            console.error("Pagina o dimensioni del box non leggibili:", err);
        }

        return schedaRef.refDalBoxPerReport(box, dna, { pagina, paginaRef, bounds });
    },

    /// La barra resta sulla sola referenza e gli eventi restano fermi. Si riapplica ad ogni
    /// giro perche' la scheda, ridisegnandosi, rimette in piedi quello che le appartiene.
    _applicaBloccoSchedaDalReport() {
        try {
            schedaRef.DAL_REPORT_VOCI_BARRA_NASCOSTE.forEach(id => $("#" + id).hide());
            schedaRef.DAL_REPORT_VOCI_SOTTOMENU_NASCOSTE.forEach(
                tab => $(".subTab5").find('img[tab="' + tab + '"]').hide());

            if (typeof indesignEvents !== "undefined" && indesignEvents?.setBusy) {
                indesignEvents.setBusy(true);
            }
        }
        catch (err) {
            console.error("Blocco della navigazione non applicato:", err);
        }
    },

    _vigilaSchedaDalReport() {
        const stato = this._schedaDalReport;
        if (stato == null) {
            return;
        }

        this._applicaBloccoSchedaDalReport();

        if (stato.riaggancioInCorso) {
            return;
        }

        if (!schedaRef.serveRiaggancioDalReport(stato.box)) {
            //I20-1074: deselezionare il box vale come la X: si torna al report.
            if (this._deselezionatoDaChiudere(stato)) {
                this._tracciaScheda("chiusura:deselezione", { box: this._descriviBox(stato.box) });
                this._chiudiSchedaDalReport();
            }
            return;
        }

        stato.riaggancioInCorso = true;
        this._riagganciaSchedaDalReport();
    },

    /// I20-1074: alla vigilanza di una scheda in vista controllata (questa, o quella aperta dalla
    /// schermata delle segnalazioni): true quando nulla e' selezionato da abbastanza vigilanze di
    /// fila (reportIntegritaAvvio.contoDeselezione). Mentre la scheda lavora non si conta: Reimpagina
    /// rifa' il box e per un momento la selezione e' vuota.
    _deselezionatoDaChiudere(stato) {
        const esito = reportIntegritaAvvio.contoDeselezione(stato.vigilanzeSenzaSelezione, this._quantiSelezionati(), schedaRef.isBusy === true);
        stato.vigilanzeSenzaSelezione = esito.conto;
        return esito.chiudi;
    },

    /// Quanti oggetti sono selezionati in InDesign; se non si legge, come se qualcosa lo fosse: nel
    /// dubbio la scheda resta aperta.
    _quantiSelezionati() {
        try {
            return app.selection != null ? app.selection.length : 1;
        }
        catch (err) {
            return 1;
        }
    },

    /// Reimpagina e cambi strutturali rifanno il box: con gli eventi fermi nessuno ripunta la
    /// scheda, e allora la ripuntiamo noi, cercando il box nuovo per codice gruppo.
    _riagganciaSchedaDalReport() {
        const stato = this._schedaDalReport;
        if (stato == null) {
            return;
        }

        const box = this._resolveBoxByCodiceGruppo(stato.record);
        const dna = box != null ? Utility.getDnaOfBox(box) : null;

        this._tracciaScheda("riaggancio", {
            boxPrecedente: this._descriviBox(stato.box),
            boxNuovo: this._descriviBox(box),
            dnaLetto: dna != null
        });

        if (box == null || dna == null) {
            messaggioUtente("Code CNF-71 Il box non e' piu' in pagina: la scheda si chiude e il report si aggiorna", "warning", false, 6);
            stato.riaggancioInCorso = false;
            this._chiudiSchedaDalReport();
            return;
        }

        try {
            app.selection = [box];
        }
        catch (err) {
            console.error("Errore selezione del box rifatto:", err);
        }

        //Una scheda morta a meta' resta occupata, e occupata rifiuterebbe di ripartire.
        schedaRef.setBusy(false);
        schedaRef.setInvalidated(false);

        stato.box = box;

        showLoading("Ricarico la scheda sul box rifatto");
        schedaRef.initSchedaRef(this._refPerSchedaDalReport(box, dna));

        stato.riaggancioInCorso = false;
        this._applicaBloccoSchedaDalReport();
    },

    /// La chiusura: si ricontrolla la referenza, perche' l'operatore puo' averne risolto le
    /// segnalazioni standoci dentro, e si torna al report aggiornato.
    async _chiudiSchedaDalReport() {
        const stato = this._schedaDalReport;
        if (stato == null) {
            return;
        }

        //Una volta sola: la X si puo' premere due volte, e il riaggancio puo' arrivarci nello
        //stesso momento.
        this._schedaDalReport = null;
        if (stato.timer != null) {
            clearInterval(stato.timer);
        }

        showLoading("Aggiorno la referenza nel report...");

        this._tracciaScheda("chiusura:inizio", {
            box: this._descriviBox(stato.box),
            record: this._descriviRecord(stato.record),
            report: this._dimensioniReport()
        });

        let piano = null;

        try {
            piano = await this._ricontrollaReferenzaDopoScheda(stato);
        }
        catch (err) {
            console.error("Ricontrollo della referenza non riuscito:", err);
            this._tracciaScheda("chiusura:eccezione", { errore: String(err), stack: err?.stack || null });
            messaggioUtente("Code CNF-72 Ricontrollo della referenza non riuscito: il report resta com'era", "error", false, 6);
        }

        this._terminaSchedaDalReport();
        hideLoading();

        //Il report torna con la referenza ancora al suo posto: quello che il ricontrollo ha
        //trovato risolto lo si vede andare via, non lo si trova gia' sparito.
        this._riapriReportDopoScheda();
        this._tracciaScheda("chiusura:reportRiaperto", { report: this._dimensioniReport(), pianoPresente: piano != null });

        if (piano == null) {
            return;
        }

        this._azioneReportInCorso = true;

        try {
            await this._applicaPianoRicontrollo(piano);
        }
        finally {
            this._azioneReportInCorso = false;
        }
    },

    /// Il piano del ricontrollo di una referenza, applicato al report aperto: si vede andare via
    /// quello che e' stato risolto, e solo dopo lo stato cambia. I20-1121: lo usano la chiusura
    /// della scheda dal report e il ricontrollo del box seguito accanto al report.
    async _applicaPianoRicontrollo(piano, opzioni = {}) {
        try {
            await this._mostraSegnalazioniRisolte(piano);
            const prima = this._dimensioniReport();
            piano.applica();
            this._tracciaScheda("chiusura:applicato", {
                prima,
                dopo: this._dimensioniReport(),
                record: this._descriviRecord(piano.record)
            });
            this._saveCurrentReportAndWhitelist();
            this._refreshConfrontoReportUi();
            this._tracciaScheda("chiusura:vista", this._descriviRigaDelRecord(piano.record));

            //Il ridisegno riparte dall'alto: la riga, anche restando al suo posto, puo' essere
            //finita fuori dallo schermo, e una riga che non si vede sembra sparita. Se il record
            //e' ancora in un elenco visibile, lo si riporta sotto gli occhi e lo si evidenzia.
            const categoriaFinale = this._categoriaDelRecord(piano.record);
            if (opzioni.evidenzia !== false && (categoriaFinale === "recordCambiati" || categoriaFinale === "recordUsciti")) {
                this._evidenziaRigaDelRecord(piano.record);
            }
        }
        catch (err) {
            console.error("Aggiornamento del report dopo la scheda non riuscito:", err);
            this._tracciaScheda("chiusura:eccezioneApplicazione", { errore: String(err), stack: err?.stack || null });
        }
    },

    /// La riga del record dopo che il report si e' ridisegnato: i payload sono altri, quindi
    /// si cerca per record, non per identificativo.
    _payloadIdDelRecord(record) {
        if (record == null || this._confrontoReportStore == null) {
            return null;
        }

        let trovato = null;

        this._confrontoReportStore.forEach((payload, id) => {
            if (trovato != null) {
                return;
            }

            const candidato = payload?.record?._fullReportRecord || payload?.record;
            if (candidato === record || this._sameReportRecord(candidato, record)) {
                trovato = id;
            }
        });

        return trovato;
    },

    _terminaSchedaDalReport() {
        try {
            //I20-1083: la finestra delle differenze della scheda si chiude con lei, e non resta sopra
            //il report (o la schermata delle segnalazioni) che torna.
            schedaRef.chiudiFinestraDifferenze();
            $("#chiudiSchedaDalReport").remove();
            $("#referenza").css("display", "");
            $("#referenza").css("justify-content", "");

            schedaRef.apertaDalReport = false;
            schedaRef.setInvalidated(true);
            schedaRef.svuotaRef();
            schedaRef.resetRefInterface();

            //L'interfaccia torna come quando non c'e' niente di selezionato: e' lo stato che il
            //plugin conosce gia', non uno nuovo inventato qui.
            $("#homeImage").show();
            $("#menaboTab").show();
            $("#utilityImage").show();
            $("#refImage").hide();
            $("#raggruppaImage").hide();
            $("#grigliaTab").hide();
            schedaRef.DAL_REPORT_VOCI_SOTTOMENU_NASCOSTE.forEach(
                tab => $(".subTab5").find('img[tab="' + tab + '"]').show());

            jsIndexControls.changeSubMenu($("#homeImage").attr("subTab"));
            jsIndexControls.changeImage($("#homeImage"));
        }
        catch (err) {
            console.error("Chiusura della scheda dal report non completata:", err);
        }
    },

    _riapriReportDopoScheda() {
        const state = this._confrontoReportState;
        if (state == null) {
            return;
        }

        this._saveCurrentReportAndWhitelist();

        this.compilaReportConfronto(state.report, {
            wrapper: {
                createdAt: state.createdAt,
                createdAtLabel: state.createdAtLabel,
                report: state.report,
                uiPrefs: state.uiPrefs
            },
            skipSave: true,
            activeList: state.activeList,
            activeTab: state.activeTab,
            sfoglio: state.sfoglio
        });
    },

    /// Il ricontrollo di una sola referenza alla chiusura della scheda. La scheda si rilegge
    /// dal server e quel dato diventa la verita': sistemando una segnalazione l'operatore
    /// allinea il box al server, e se la lista restasse indietro il report continuerebbe a
    /// giudicare il box con un dato che non e' piu' quello vero. Per questo il record riletto
    /// prende il posto di quello in lista, e la preanalisi si rifa' per intero: dice tutto
    /// quello che c'e', non solo quello che se ne va.
    /// Non applica niente: torna il piano, cosi' chi chiama puo' far vedere le segnalazioni
    /// che se ne stanno andando prima che se ne vadano davvero.
    /// Quando l'operatore chiude la scheda di una referenza aperta dal
    /// report, si rifa' il confronto solo su quella e si aggiorna la riga, invece di rifare
    /// tutto il report. Le regole di cosa resta da segnalare stanno in reportIntegritaAvvio.js.
    async _ricontrollaReferenzaDopoScheda(stato) {
        const state = this._confrontoReportState;
        const record = stato?.record;

        if (state == null || record == null) {
            return null;
        }

        //Nella whitelist le segnalazioni stanno parcheggiate apposta: ricontrollarle da qui
        //vorrebbe dire rimettere in circolo quello che l'operatore ha messo da parte, e per
        //giunta in un elenco, quello del report, dove quel record non sta.
        if (state.activeList === "whitelist") {
            this._tracciaScheda("ricontrollo:saltato", { motivo: "vista whitelist" });
            return null;
        }

        //Il box e' quello che ci siamo tenuti aprendo la scheda, o quello su cui l'abbiamo
        //riagganciata: non lo si chiede alla selezione, che nel frattempo l'operatore puo'
        //aver spostata, ne' alla scheda, che svuotandosi lo perde.
        let box = schedaRef.serveRiaggancioDalReport(stato.box) ? null : stato.box;
        let viaDelBox = box != null ? "memoria" : null;

        if (box == null) {
            //Prima di dire che non c'e' piu' lo si cerca come lo cerca il Trova: per id e poi
            //per codice gruppo. Dichiararlo sparito costa al record l'uscita dal report.
            box = this._resolveBoxFromRecord(record);
            viaDelBox = box != null ? "ricerca" : "nessuno";
        }

        this._tracciaScheda("ricontrollo:box", { via: viaDelBox, box: this._descriviBox(box) });

        if (box == null) {
            //Il box non c'e' piu': la referenza esce dal report e ricompare fra le Nuove, che
            //si calcolano per differenza da chi nel report c'e' gia'.
            return {
                record,
                chiaviRisolte: this._chiaviSegnalazioniDelRecord(record),
                applica: () => this._rimuoviRecordDalReport(record)
            };
        }

        //I20-1056, lotto 5: il numero di segnalazioni si rilegge dal box prima di tutto il resto,
        //cosi' resta giusto anche se il ricontrollo del dato non riesce.
        this._aggiornaSegnalazioniDelRecord(record, box);

        const records = await this._leggiSchedaRefAggiornata(stato.codiceGruppo, stato.idRec, this._idLavRecDelRecord(record, stato));

        this._tracciaScheda("ricontrollo:schedaRiletta", {
            richiesta: { codiceGruppo: stato.codiceGruppo, idRec: stato.idRec },
            dalServer: this._descriviDatiConfronto(records),
            dellaLista: this._descriviDatiConfronto(record?.schedaRef?.records)
        });

        if (records == null || records.length === 0) {
            messaggioUtente("Code CNF-73 Scheda della referenza non riletta: il report resta com'era", "warning", false, 6);
            return null;
        }

        const preAnalisi = await ReportIntegrita.preAnalisiBoxMappato(records, record.elementoMappa, box);

        this._tracciaScheda("ricontrollo:preanalisi", {
            nulla: preAnalisi == null,
            differenze: (preAnalisi?.differenze || []).map(d => (d?.label || "") + ": " + (d?.difference || "")),
            errori: preAnalisi?.errors || []
        });

        if (preAnalisi == null) {
            messaggioUtente("Code CNF-74 Referenza non ricontrollata: il report resta com'era", "warning", false, 6);
            return null;
        }

        preAnalisi.differenze = reportIntegritaAvvio.differenzeDopoRicontrollo(
            preAnalisi.differenze,
            reportIntegritaAvvio.differenzeDiConfronto(record),
            record.duplicateInfo);

        const chiaviPrima = this._chiaviSegnalazioniDelRecord(record);
        const chiaviDopo = new Set(preAnalisi.differenze.map(d => this._getSegnalazioneKey(d)));
        //IST-640: le segnalazioni di prima, per la riga fra i Risolti: applica le sostituisce.
        const differenzePrima = Array.isArray(record?.preAnalisi?.differenze) ? record.preAnalisi.differenze.slice() : [];

        this._diagnosticaRicontrollo(record, records, chiaviPrima, preAnalisi);

        //Il dato riletto puo' non avere niente da confrontare: allora lo zero differenze non
        //dice "a posto", dice "non ho guardato".
        const dati = typeof datiPrimarioPerConfronto === "function"
            ? datiPrimarioPerConfronto(records)
            : null;

        const esito = reportIntegritaAvvio.esitoChiusuraScheda({
            boxPresente: true,
            preAnalisi,
            haDuplicato: record.duplicateInfo != null,
            nienteDaConfrontare: !reportIntegritaAvvio.ciSonoDatiDaConfrontare(dati)
        });

        if (esito.azione === "invariato") {
            this._avvisaRicontrolloNonRiuscito(esito.motivo);
        }

        //Si fa vedere andare via solo cio' che si e' visto risolvere davvero.
        const chiaviRisolte = esito.azione === "invariato"
            ? []
            : chiaviPrima.filter(chiave => !chiaviDopo.has(chiave));

        this._tracciaScheda("ricontrollo:esito", {
            esito,
            chiaviPrima,
            chiaviDopo: Array.from(chiaviDopo),
            chiaviRisolte
        });

        return {
            record,
            chiaviRisolte,
            applica: () => {
                //Il riferimento al box si aggiorna comunque: quello lo abbiamo in mano.
                this._aggiornaRiferimentiBox(record, box);

                //Di quello che non abbiamo potuto verificare non si scrive niente: ne' l'analisi
                //del record, ne' i suoi dati, ne' la lista del kit.
                if (esito.azione === "invariato") {
                    return;
                }

                record.schedaRef = { records };
                record.preAnalisi = preAnalisi;
                this._aggiornaListaKitConRecordFreschi(records);

                //Se il record resta nella stessa categoria non lo si tocca: togliere e
                //rimettere lo manderebbe in fondo al suo gruppo di pagina, e l'operatore, che lo
                //cercherebbe dov'era, lo darebbe per sparito. E' successo.
                const categoriaAttuale = this._categoriaDelRecord(record);
                //IST-640: senza piu' niente da dire, una riga che aveva segnalazioni va fra i Risolti.
                const categoriaNuova = esito.azione === "sposta"
                    ? reportIntegritaAvvio.categoriaDopoRicontrollo(categoriaAttuale, esito.categoria)
                    : null;
                if (categoriaNuova !== "recordRisolti" && record.risolto != null) {
                    //Tornata con qualcosa da dire: non e' piu' risolta.
                    delete record.risolto;
                }

                if (categoriaNuova != null && categoriaNuova === categoriaAttuale) {
                    this._tracciaScheda("report:recordAggiornatoInPosto", { categoria: categoriaAttuale });
                }
                else if (categoriaNuova === "recordRisolti") {
                    this._mettiFraIRisolti(record, stato.come, differenzePrima);
                }
                else {
                    this._rimuoviRecordDalReport(record);

                    if (categoriaNuova != null) {
                        const state2 = this._confrontoReportState;
                        if (state2 != null && state2.report != null) {
                            state2.report[categoriaNuova] = state2.report[categoriaNuova] || [];
                            state2.report[categoriaNuova].push(record);
                        }
                    }
                }

                this._removeConfrontoPayload(stato.payloadId);
            }
        };
    },

    /// Quando il ricontrollo non decide, l'operatore deve sapere perche': altrimenti crede di
    /// aver sistemato qualcosa e il report, restando fermo, sembra rotto.
    _avvisaRicontrolloNonRiuscito(motivo) {
        if (motivo === "errori") {
            messaggioUtente("Code CNF-75 Il ricontrollo della referenza e' andato in errore: il report resta com'era", "warning", false, 6);
            return;
        }

        if (motivo === "nienteDaConfrontare") {
            messaggioUtente("Code CNF-76 Il dato riletto non ha campi da confrontare: il report resta com'era", "warning", false, 6);
        }
    },

    _chiaviSegnalazioniDelRecord(record) {
        const differenze = Array.isArray(record?.preAnalisi?.differenze) ? record.preAnalisi.differenze : [];
        return differenze.map(diff => this._getSegnalazioneKey(diff));
    },

    /// Una segnalazione che se ne va senza che l'operatore abbia fatto niente e' un fatto da
    /// spiegare, non da subire: qui si scrive cosa ha risposto il server rispetto a cosa
    /// diceva la lista, cosi' il collaudo dice come stanno le cose invece di farmele indovinare.
    _diagnosticaRicontrollo(record, recordsFreschi, chiaviPrima, preAnalisi) {
        try {
            const campiDaGuardare = ["compiledFields", "deletedFields", "Foto.Nome", "Foto.Hash", "Foto.Extra", "Foto.ExtraAuto", "membriGruppoFoto"];

            const primarioFresco = (recordsFreschi || []).find(r => r?.recordInTracciato?.StatoSelezione == 1);
            const primarioLista = (record?.schedaRef?.records || []).find(r => r?.recordInTracciato?.StatoSelezione == 1);

            const tracciatoFresco = primarioFresco?.sottogruppo || primarioFresco?.recordInTracciato || {};
            const tracciatoLista = primarioLista?.sottogruppo || primarioLista?.recordInTracciato || {};

            const diversi = campiDaGuardare.filter(campo => {
                try {
                    return JSON.stringify(tracciatoFresco[campo]) !== JSON.stringify(tracciatoLista[campo]);
                }
                catch (err) {
                    return true;
                }
            });

            const differenzeDopo = preAnalisi != null ? preAnalisi.differenze || [] : [];
            const erroriAnalisi = preAnalisi != null ? preAnalisi.errors || [] : [];

            console.log("Ricontrollo referenza " + (record?.codiceGruppo || "") +
                ": segnalazioni prima " + chiaviPrima.length + ", dopo " + differenzeDopo.length +
                "; errori dell'analisi " + erroriAnalisi.length +
                "; record dal server " + (recordsFreschi || []).length +
                "; campi diversi fra server e lista: " + (diversi.length > 0 ? diversi.join(", ") : "nessuno"));

            if (erroriAnalisi.length > 0) {
                console.warn("Ricontrollo referenza " + (record?.codiceGruppo || "") +
                    ": l'analisi e' finita in errore, il report non si tocca. " + erroriAnalisi.join(" | "));
            }

            if (diversi.length === 0 && differenzeDopo.length < chiaviPrima.length) {
                console.warn("Ricontrollo referenza " + (record?.codiceGruppo || "") +
                    ": segnalazioni risolte con dato identico a quello della lista. Il box e' cambiato, oppure il confronto non e' lo stesso del report.");
            }
        }
        catch (err) {
            console.error("Diagnostica del ricontrollo non riuscita:", err);
        }
    },

    /// Il dato riletto sostituisce quello della lista del kit: da qui in poi il resto del
    /// report, l'elenco dei Nuovi e il prossimo Fix guardano lo stesso dato che ha deciso il
    /// ricontrollo.
    _aggiornaListaKitConRecordFreschi(recordsFreschi) {
        try {
            const percorso = Utility.percorsoListaKit(idKitLavorazione);
            const lista = readFile(percorso);

            if (lista == null || !Array.isArray(lista.records)) {
                console.warn("Lista del kit non aggiornata: file non leggibile o senza record");
                return false;
            }

            const esito = reportIntegritaAvvio.sostituisciRecordNellaLista(lista.records, recordsFreschi);

            if (esito.sostituiti === 0) {
                console.warn("Lista del kit non aggiornata: nessun record corrispondente");
                return false;
            }

            lista.records = esito.records;
            fs.writeFileSync(percorso, JSON.stringify(lista));

            //La copia in memoria deve seguire il file, altrimenti l'elenco dei Nuovi e il
            //tracciato continuerebbero a mostrare il dato vecchio fino al prossimo download.
            if (this._confrontoReportState != null) {
                this._confrontoReportState.listaKit = lista;
            }

            try {
                contenutoKitInLavorazione = lista;
            }
            catch (err) {
                console.error("Copia in memoria della lista non aggiornata:", err);
            }

            console.log("Lista del kit aggiornata dal server: " + esito.sostituiti + " record");
            return true;
        }
        catch (err) {
            console.error("Lista del kit non aggiornata:", err);
            return false;
        }
    },

    /// L'elenco del report in cui il record sta adesso, o null se non sta in nessuno.
    _categoriaDelRecord(record) {
        const report = this._confrontoReportState?.report;
        if (report == null || record == null) {
            return null;
        }

        const target = record._fullReportRecord || record;
        const categorie = ["recordCambiati", "recordUsciti", "recordConErrori", "recordGiusti", "recordNuoviRisolti", "recordRisolti"];

        for (let i = 0; i < categorie.length; i++) {
            const elenco = report[categorie[i]];
            if (Array.isArray(elenco) && elenco.some(item => this._sameReportRecord(item, target))) {
                return categorie[i];
            }
        }

        return null;
    },

    /// IST-640 (con IST-650 andava fra i Giusti, che nessuna linguetta mostra): una riga uscita dai
    /// Cambiati perche' sistemata va fra i Risolti, con come, quando e le segnalazioni che aveva
    /// (differenzePrima, altrimenti quelle che porta ancora). Il box resta in pagina: la referenza
    /// non deve tornare fra i Nuovi, che si calcolano per differenza da chi nel report c'e' gia'. Una
    /// riga sta in un elenco solo, quindi esce dagli altri. Si salva col report. Vero se e' nuova
    /// fra i Risolti; una gia' presente si aggiorna al suo posto.
    _mettiFraIRisolti(record, come, differenzePrima = null) {
        const state = this._confrontoReportState;
        if (state == null || state.report == null || record == null) {
            return false;
        }

        const daTenere = record._fullReportRecord || record;
        const prima = Array.isArray(differenzePrima) ? differenzePrima : daTenere?.preAnalisi?.differenze;
        daTenere.risolto = reportIntegritaAvvio.voceRisolta(come, new Date().toISOString(), prima);

        ["recordCambiati", "recordUsciti", "recordConErrori", "recordGiusti"]
            .forEach(chiave => this._removeRecordFromArray(state.report[chiave], daTenere));

        state.report.recordRisolti = Array.isArray(state.report.recordRisolti) ? state.report.recordRisolti : [];
        const presente = state.report.recordRisolti.findIndex(item => item === daTenere || this._sameReportRecord(item, daTenere));
        if (presente >= 0) {
            state.report.recordRisolti[presente] = daTenere;
            return false;
        }

        state.report.recordRisolti.push(daTenere);
        return true;
    },

    _rimuoviRecordDalReport(record) {
        const state = this._confrontoReportState;
        if (state == null || state.report == null) {
            return;
        }

        const tolti = {};

        ["recordCambiati", "recordUsciti", "recordConErrori", "recordGiusti", "recordNuoviRisolti", "recordRisolti"]
            .forEach(chiave => {
                tolti[chiave] = this._removeRecordFromArray(state.report[chiave], record) ? 1 : 0;
            });

        this._tracciaScheda("report:recordTolto", { tolti });
    },

    /// Il box puo' essere un altro rispetto a quello con cui il report e' nato: chi lo cerchera'
    /// domani deve trovare questo.
    _aggiornaRiferimentiBox(record, box) {
        try {
            record.inddId = box.id;

            if (record.elementoMappa != null) {
                record.elementoMappa.refId = box.id;
            }

            const pagina = box.parentPage != null ? box.parentPage.name : null;
            if (pagina != null) {
                record.numeroPagina = pagina;

                if (record.elementoMappa != null) {
                    record.elementoMappa.pagina = pagina;
                    record.elementoMappa.paginaAttuale = pagina;
                }
            }
        }
        catch (err) {
            console.error("Riferimenti del box non aggiornati:", err);
        }
    },

    /// La scheda si rilegge dal server per quella sola referenza: i record con cui il report e'
    /// nato sono di prima che l'operatore ci mettesse mano.
    /// TASK-22d7fad2: con idLavRec la scheda e' quella del box derivato, con i suoi meta.
    _leggiSchedaRefAggiornata(codiceGruppo, idRec, idLavRec = 0) {
        return new Promise(resolve => {
            let risposto = false;

            const rispondi = (valore) => {
                if (risposto) {
                    return;
                }
                risposto = true;
                resolve(valore);
            };

            //getSchedaRef non si puo' fermare: la richiesta tardiva la si lascia cadere, ma
            //l'attesa non deve tenere fermo l'operatore.
            setTimeout(() => rispondi(null), this.ATTESA_MASSIMA_RILETTURA_SCHEDA);

            try {
                schedaRef.getSchedaRef(codiceGruppo, (errore, risultato) => {
                    if (errore != null || risultato == null || (risultato.error != null && risultato.error !== "")) {
                        console.error("Rilettura della scheda non riuscita:", errore || risultato?.error);
                        rispondi(null);
                        return;
                    }

                    rispondi(risultato.records || null);
                }, idRec, true, idLavRec);
            }
            catch (err) {
                console.error("Rilettura della scheda non partita:", err);
                rispondi(null);
            }
        });
    },

    /// Compone il report di confronto fra due liste. Le regole del csv - nome
    /// del file, ordine delle righe, virgolettatura - stanno in reportConfrontoCsv.js.
    compilaReportConfronto(report, options = {}) {
        const wrapper = this._normalizeReportIntegritaWrapper(options.wrapper || null);
        const createdAt = options.createdAt || wrapper?.createdAt || new Date().toISOString();
        const activeTab = options.activeTab != null ? options.activeTab : (this._confrontoReportState?.activeTab || 0);
        const activeList = options.activeList || this._confrontoReportState?.activeList || "report";
        const uiPrefs = options.uiPrefs || wrapper?.uiPrefs || this._confrontoReportState?.uiPrefs || {};
        const pendingScrollToDuplicateInstanceId = options.pendingScrollToDuplicateInstanceId || this._confrontoReportState?.pendingScrollToDuplicateInstanceId || "";
        const pendingScrollRecordType = options.pendingScrollRecordType || this._confrontoReportState?.pendingScrollRecordType || "";
        const reportData = wrapper?.report || report || {};

        reportData.recordCambiati = reportData.recordCambiati || [];
        reportData.recordUsciti = reportData.recordUsciti || [];
        reportData.recordConErrori = reportData.recordConErrori || [];
        reportData.recordGiusti = reportData.recordGiusti || [];
        reportData.recordNuoviRisolti = reportData.recordNuoviRisolti || [];
        reportData.recordRisolti = reportData.recordRisolti || [];

        const savedWrapper = options.skipSave
            ? (wrapper || { createdAt, createdAtLabel: this._formatReportDate(createdAt), report: reportData, uiPrefs })
            : this.salvaReportIntegritaLocale(reportData, { createdAt, uiPrefs });

        this._confrontoReportState = {
            report: reportData,
            createdAt: savedWrapper.createdAt || createdAt,
            createdAtLabel: savedWrapper.createdAtLabel || this._formatReportDate(createdAt),
            activeTab,
            activeList,
            uiPrefs: savedWrapper.uiPrefs || uiPrefs,
            whitelist: this.leggiWhitelistIntegritaLocale(),
            pendingScrollToDuplicateInstanceId,
            pendingScrollRecordType,
            //IST-680: la pagina mostrata e le pagine viste per pannello. Il ridisegno se le porta
            //dietro; un report aperto da capo riparte dalla prima pagina.
            sfoglio: options.sfoglio || {}
        };

        this.salvaWhitelistIntegritaLocale(this._confrontoReportState.whitelist);

        //I20-1121: da VistaAffiancata.SOGLIA px di pannello il report e' una colonna a destra, non
        //modale, e non ferma gli eventi; sotto, la finestra di sempre, che li ferma finche' e' aperta.
        //Gli id della testata nella colonna sono altri: le copie della testata del popup restano nel
        //documento anche a finestra chiusa, e getElementById troverebbe quelle.
        const affiancato = VistaAffiancata.forma(VistaAffiancata.larghezzaPannello()) === "colonna";

        if (affiancato) {
            this._apriColonnaReport();
        }
        else {
            if (this._formaReport === "colonna") {
                this._smettiDiSeguireBox();
                this._chiudiColonnaReport();
            }

            if (typeof indesignEvents !== "undefined" && indesignEvents?.setBusy) {
                indesignEvents.setBusy(true);
            }

            Modali.apriModal("dialogConfrontoReport", "Report Integrità", false, ["pulsantiTestataConfronto"]);
            this._formaReport = "popup";
        }

        //Il documento su cui questo report vale: se l'operatore ne apre un altro, il report
        //si chiude da solo (il controllo sta in events.js).
        this._reportIntegritaAperto = true;
        this._documentoDelReport = typeof indesignEvents !== "undefined" && indesignEvents != null
            ? (indesignEvents.lastActiveDocument || "")
            : "";

        const headerActions = document.getElementById(affiancato ? this.ID_AZIONI_COLONNA : "pulsantiTestataConfronto");
        if (headerActions) {
            const idScaricaCsv = affiancato ? "scaricaReportConfrontoCsvColonna" : "scaricaReportConfrontoCsv";
            let btnScaricaCsv = document.getElementById(idScaricaCsv);
            if (!btnScaricaCsv) {
                //IST-646: un elemento del Plugin e non un pulsante nativo, per lo stile chiaro.
                btnScaricaCsv = document.createElement("div");
                btnScaricaCsv.id = idScaricaCsv;
                btnScaricaCsv.textContent = "Scarica CSV";
                Tooltip.impostaTooltip(btnScaricaCsv, "Scarica il report integrità in formato CSV");

                const closeButton = affiancato ? null : document.getElementById("closeModalConfronto");
                if (closeButton) {
                    headerActions.insertBefore(btnScaricaCsv, closeButton);
                } else {
                    headerActions.appendChild(btnScaricaCsv);
                }
            }

            Tooltip.impostaTooltip(btnScaricaCsv, "Scarica il report integrità in formato CSV");
            this._stilePulsanteTestata(btnScaricaCsv);
            btnScaricaCsv.onclick = async () => await this.scaricaReportConfrontoCsv(this._confrontoReportState?.report || reportData);

            //I20-981: il pulsantino accanto cambia la cartella dei csv. Il title dice dove
            //stanno andando adesso, cosi' non serve aprire il selettore per saperlo.
            const idCartellaCsv = affiancato ? "cartellaReportConfrontoCsvColonna" : "cartellaReportConfrontoCsv";
            let btnCartellaCsv = document.getElementById(idCartellaCsv);
            if (!btnCartellaCsv) {
                btnCartellaCsv = document.createElement("div");
                btnCartellaCsv.id = idCartellaCsv;
                btnCartellaCsv.textContent = "...";

                btnScaricaCsv.parentNode.insertBefore(btnCartellaCsv, btnScaricaCsv.nextSibling);
            }

            this._stilePulsanteTestata(btnCartellaCsv, true);
            btnCartellaCsv.onclick = async () => await this.scegliCartellaCsvReport();
            this._aggiornaTitoloCartellaCsv();
        }

        const body = document.getElementById(affiancato ? this.ID_CORPO_COLONNA : "bodyConfrontoReport");
        if (!body) {
            console.error("Elemento #bodyConfrontoReport non trovato");
            return;
        }

        //I20-981: via il piede del report. Conteneva solo "Fix massivo", che dietro aveva un
        //TODO e non faceva nulla: un pulsante che promette un'azione inesistente e' peggio di
        //un pulsante che manca. Lo spazio recuperato va all'elenco, che su questo pannello
        //conta piu' di tutto.
        const footer = document.getElementById("footerConfrontoReport");
        if (footer) {
            footer.innerHTML = "";
            footer.style.display = "none";
        }
        //IST-680: nella finestra il contenitore dell'elenco era alto il 90%, e il 10% del piede
        //restava una fascia vuota anche col piede nascosto. Senza piede l'elenco prende tutto.
        if (!affiancato && body.parentElement != null) {
            body.parentElement.style.height = "100%";
        }

        // Store runtime per recuperare i dati reali al click dei pulsanti
        this._confrontoReportStore = new Map();
        this._confrontoReportCounter = 0;

        body.innerHTML = "";
        body.style.display = "flex";
        body.style.flexDirection = "column";
        body.style.height = "100%";
        body.style.minHeight = "0";
        body.style.overflow = "hidden";

        const metaBar = document.createElement("div");
        metaBar.textContent = "Report creato il " + (this._confrontoReportState.createdAtLabel || this._formatReportDate(this._confrontoReportState.createdAt));
        metaBar.style.flexShrink = "0";
        //IST-646: la data in piccolo e in grigio, per non competere con le linguette.
        metaBar.style.fontSize = "11px";
        metaBar.style.fontWeight = "400";
        metaBar.style.color = "#555555";
        metaBar.style.padding = "0 2px 6px 2px";

        const tabsRoot = this._crTabRoot();

        //I20-981: i pannelli si costruiscono per primi, perche' le linguette portano il
        //conteggio di cio' che i pannelli mostrano davvero. In vista whitelist le liste sono
        //altre, e un numero preso dal report intero direbbe il falso.
        //I20-981: le differenze sui campi osservati servono ai nuovi e al csv, quindi si
        //calcolano prima dei pannelli e restano indicizzate per presenza.
        this._confrontoReportState.confronti = this._calcolaConfronti();
        this._indiceConfronti = reportConfronti.indicizzaPerPresenza(this._confrontoReportState.confronti.voci);
        //I20-981 (Lotto 4b): se una lista di confronto e' stata scelta in questa sessione, il
        //confronto si rifa' sulla lista corrente di adesso, che puo' essere cambiata.
        this._vociConfrontoListe = this._calcolaConfrontoAltraLista();

        const recordsCambiati = this._getCurrentReportRecords("recordCambiati");
        const recordsUsciti = this._getCurrentReportRecords("recordUsciti");

        const changedPanel = this._buildPanelCambiati(recordsCambiati);
        const removedPanel = this._buildPanelEliminati(recordsUsciti);
        const confrontiPanel = this._buildPanelConfronti();

        const newPanel = this._buildPanelNuovi(this._confrontoReportState.report);
        //I20-1221: la linguetta Correggo solo per il cliente che la dichiara.
        const correggoPanel = this.correggoAbilitato() ? this._buildPanelCorreggo() : null;
        //IST-640: i Risolti sono quelli del report anche in vista whitelist, che non ne ha.
        const recordsRisolti = Array.isArray(this._confrontoReportState.report?.recordRisolti) ? this._confrontoReportState.report.recordRisolti : [];
        const risoltiPanel = this._buildPanelRisolti(recordsRisolti);

        const conteggi = reportConteggi.conteggiVisibili(
            recordsCambiati,
            recordsUsciti,
            this._confrontoNuoviState?.rowsOriginal,
            recordsRisolti);

        const changedTab = this._crTabButton(reportConteggi.etichettaLinguetta("Cambiati", conteggi.cambiati), true, "Cambiati");
        const removedTab = this._crTabButton(reportConteggi.etichettaLinguetta("Eliminati", conteggi.eliminati), false, "Eliminati");
        const newTab = this._crTabButton(reportConteggi.etichettaLinguetta("Nuovi", conteggi.nuovi), false, "Nuovi");
        const confrontiTab = this._crTabButton(
            this._listaConfronto == null
                ? "Confronti"
                : reportConteggi.etichettaLinguetta("Confronti", this._vociConfrontoFiltrate().length),
            false, "Confronti");
        if (this._confrontoListeUi != null) {
            this._confrontoListeUi.tab = confrontiTab;
        }

        const risoltiTab = this._crTabButton(reportConteggi.etichettaLinguetta("Risolti", conteggi.risolti), false, "Risolti");

        const linguette = {
            Cambiati: { button: changedTab, panel: changedPanel },
            Eliminati: { button: removedTab, panel: removedPanel },
            Nuovi: { button: newTab, panel: newPanel },
            Risolti: { button: risoltiTab, panel: risoltiPanel },
            Confronti: { button: confrontiTab, panel: confrontiPanel }
        };
        if (correggoPanel != null) {
            const correggoTab = this._crTabButton(this._etichettaLinguettaCorreggo(), false, "Correggo");
            this._correggoUi.tab = correggoTab;
            linguette.Correggo = { button: correggoTab, panel: correggoPanel };
        }
        //IST-666: i Risolti subito dopo i Nuovi e i Confronti per ultimi. La linguetta aperta si
        //ricorda per posizione solo in memoria: Cambiati (0) ed Eliminati (1) non si spostano.
        const panels = reportConteggi.ordineLinguette(correggoPanel != null).map(nome => linguette[nome]);

        const activateTab = (activeIndex) => {
            if (this._confrontoReportState) {
                this._confrontoReportState.activeTab = activeIndex;
            }
            panels.forEach((entry, index) => {
                const isActive = index === activeIndex;
                entry.button.classList.toggle("is-active", isActive);
                this._stileLinguetta(entry.button, isActive);
                entry.panel.style.display = isActive ? "flex" : "none";
            });
        };

        panels.forEach((entry, index) => {
            entry.button.addEventListener("click", () => activateTab(index));
            tabsRoot.header.appendChild(entry.button);
            tabsRoot.content.appendChild(entry.panel);
        });

        body.appendChild(metaBar);
        body.appendChild(tabsRoot.root);

        activateTab(activeTab < panels.length ? activeTab : 0);
        this._restorePendingReportScroll();
    },

    /* ---- I20-1221: le correzioni di Correggo ---- */

    /// Le correzioni importate, con la scelta dell'operatore su ognuna. Restano finche' il report e'
    /// aperto in questa sessione: alla conferma si reimportano da Correggo4.
    _correggo: { voci: [], importate: false, volantino: "", inCorso: false },

    /// Gli elementi dell'interfaccia della sezione (pannelli.js).
    _correggoUi: {},

    correggoAbilitato() {
        try {
            return sezioneCorreggo.configurazione(pluginMiddleware.getCampo("correzioniCorreggo")) != null;
        }
        catch (e) {
            return false;
        }
    },

    _superAdminPerCorreggo() {
        return typeof ruoloUtenteLoggato !== "undefined" && typeof RuoloUtente !== "undefined" && ruoloUtenteLoggato == RuoloUtente.superAdmin;
    },

    /// Una chiamata a Istanta che si risolve con la risposta letta; fallisce con il motivo.
    _chiamaIstantaPerCorreggo(url, corpo, metodo, tipo) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequestClient();
            xhr.onload = (risposta, letta) => {
                try {
                    resolve(letta ? risposta : JSON.parse(risposta));
                }
                catch (e) {
                    reject(new Error("risposta di Istanta non leggibile (" + url + ")"));
                }
            };
            xhr.onerror = (motivo) => reject(new Error("richiesta non riuscita (" + url + "): " + XMLHttpRequestClient.testoErrore(motivo)));
            xhr.send(url, corpo, metodo, tipo);
        });
    },

    /// "Importa correzioni": le correzioni aperte in Correggo4 sul volantino della lavorazione.
    async importaCorrezioniCorreggo() {
        if (this._correggo.inCorso) {
            return;
        }
        this._correggo.inCorso = true;
        showLoading("Importazione delle correzioni di Correggo...");
        try {
            const r = await this._chiamaIstantaPerCorreggo("FicoProcess/correzioniCorreggo/" + idKitLavorazione, null, "GET");
            if (r == null || r.esito !== true) {
                messaggioUtente("Code RIC-01 Correzioni di Correggo non importate: " + (r != null && r.error ? r.error : "risposta vuota"), "error", false, 8);
                return;
            }
            const dati = r.dati || {};
            this._correggo.voci = sezioneCorreggo.importa(dati.correzioni || [], pluginMiddleware.getCampo("correzioniCorreggo"), this._superAdminPerCorreggo());
            //I20-1233: quelle rifiutate in un giro precedente tornano rifiutate, nella sezione Rifiutati.
            sezioneCorreggo.applicaRifiuti(this._correggo.voci, this._leggiRifiutateCorreggo());
            this._segnaScambiGiaAlLoroPosto(this._correggo.voci);
            this._correggo.importate = true;
            this._correggo.volantino = dati.volantino || "";
            messaggioUtente("Code RIC-02 Correzioni di Correggo importate: " + this._correggo.voci.length, "success", false, 4);
        }
        catch (e) {
            messaggioUtente("Code RIC-01 Correzioni di Correggo non importate: " + (e && e.message ? e.message : e), "error", false, 8);
        }
        finally {
            hideLoading();
            this._correggo.inCorso = false;
            this._disegnaCorrezioniCorreggo();
        }
    },

    /// I20-1233: le correzioni rifiutate di questa lavorazione, ricordate in un file della postazione come
    /// la whitelist del Report Integrita'.
    _percorsoRifiutateCorreggo(idKit = null) {
        const kit = idKit != null ? idKit : (typeof idKitLavorazione !== "undefined" ? idKitLavorazione : "kit");
        return Utility.percorsoDati(Utility.nomeFileCorreggoRifiutate(kit));
    },

    _leggiRifiutateCorreggo() {
        try {
            let dati = readFile(this._percorsoRifiutateCorreggo());
            if (typeof dati === "string") {
                dati = JSON.parse(dati);
            }
            return dati != null && Array.isArray(dati.rifiutate) ? dati.rifiutate : [];
        }
        catch (e) {
            return [];
        }
    },

    _salvaRifiutateCorreggo(rifiutate) {
        try {
            fs.writeFileSync(this._percorsoRifiutateCorreggo(), JSON.stringify({ rifiutate: rifiutate || [] }, null, 2));
        }
        catch (e) {
            console.error("Code RIC-08 Correzioni rifiutate non salvate:", e);
        }
    },

    /// I20-1233: dopo Approva o Rifiuta nel Report Correggo, il rifiuto si ricorda o si dimentica.
    registraSceltaCorreggo(voce) {
        this._salvaRifiutateCorreggo(sezioneCorreggo.aggiornaRifiuti(this._leggiRifiutateCorreggo(), voce));
    },

    /// "Conferma correzioni": applica le approvate box per box, chiude in Correggo4 quelle applicate
    /// per intero e reimporta. Con referenze da eliminare chiede prima; annullando non si applica niente.
    async confermaCorrezioniCorreggo() {
        const voci = this._correggo.voci || [];
        if (this._correggo.inCorso) {
            return;
        }
        if (!voci.some(v => v.scelta === sezioneCorreggo.SCELTA.approva)) {
            messaggioUtente("Code RIC-03 Nessuna correzione approvata da applicare", "warning", false, 4);
            return;
        }
        const domanda = sezioneCorreggo.domandaEliminazione(voci);
        if (domanda != null && !(await Modali.confirm(domanda))) {
            return;
        }

        this._correggo.inCorso = true;
        const piano = sezioneCorreggo.pianoDellaConferma(voci);
        const esiti = {};
        const motivi = [];
        //I20-1257: i derivati dei box rifatti, che restano col dato vecchio finche' non si reimpaginano
        const derivati = [];
        piano.senzaLavoro.forEach(v => { esiti[v.chiave] = true; });

        indesignEvents.setBusy(true);
        //Segnalazioni L2: i box rifatti e tolti dalle correzioni, per il Report Integrita' alla fine.
        this._boxDiCorreggo = { rifatti: [], tolti: [] };
        try {
            //Segnalazioni L2: le letture delle segnalazioni che ogni box chiede si fanno una volta alla fine.
            await this._conLettureSegnalazioniRinviate(async () => {
                for (let i = 0; i < piano.box.length; i++) {
                    const p = piano.box[i];
                    showLoading("Correzioni di Correggo: box " + (i + 1) + " di " + piano.box.length);
                    try {
                        await this._applicaCorrezioniAlBox(p, esiti, motivi, derivati);
                    }
                    catch (e) {
                        const motivo = e && e.message ? e.message : String(e);
                        p.voci.forEach(v => { if (esiti[v.chiave] == null) esiti[v.chiave] = false; });
                        motivi.push(p.basecode + ": " + motivo);
                        console.error("Code RIC-04 Correzioni di Correggo sul box " + p.basecode + ":", e);
                    }
                }

                //I20-1233: gli scambi del menabo' avanzato, dopo le correzioni dei box.
                for (let i = 0; i < piano.scambi.length; i++) {
                    showLoading("Menabò avanzato: pagina " + piano.scambi[i].pagina);
                    await this._applicaScambiDellaPagina(piano.scambi[i], esiti, motivi);
                }
            });

            let chiuse = [];
            const daChiudere = sezioneCorreggo.correzioniDaChiudere(voci, esiti);
            if (daChiudere.length > 0) {
                showLoading("Chiusura delle correzioni in Correggo4...");
                try {
                    const r = await this._chiamaIstantaPerCorreggo("FicoProcess/correzioniCorreggo/" + idKitLavorazione + "/chiudi",
                        JSON.stringify({ approvate: daChiudere }), "PUT", "application/json");
                    if (r == null || r.esito !== true) {
                        motivi.push("chiusura in Correggo4: " + (r != null && r.error ? r.error : "risposta vuota"));
                    }
                    else {
                        (r.dati || []).forEach(c => {
                            if (c != null && c.ok === true) chiuse.push(c.id);
                            //I20-1233: il FATTO del menabo' avanzato ha un motivo solo per tutti i suoi scambi.
                            else if (c != null && c.codice === "timone_non_fatto") {
                                const m = "menabò avanzato non FATTO: " + (c.messaggio || "non riuscito");
                                if (!motivi.includes(m)) motivi.push(m);
                            }
                            else if (c != null) motivi.push("chiusura di " + c.id + ": " + (c.messaggio || c.codice || "non riuscita"));
                        });
                    }
                }
                catch (e) {
                    motivi.push("chiusura in Correggo4: " + (e && e.message ? e.message : e));
                }
            }

            const r = sezioneCorreggo.riepilogo(voci, esiti, chiuse);
            messaggioUtente("Code RIC-05 " + r.testo + (motivi.length > 0 ? " Non riuscite: " + motivi.join("; ") : ""),
                motivi.length > 0 ? "warning" : r.tipo, false, motivi.length > 0 ? 0 : 8);
            //I20-1257: i derivati non si rifanno da soli (decisione del 24/11): si dice quali reimpaginare.
            const avvisoDerivati = BoxDerivati.testoAvvisoDerivati(derivati, "I box corretti da Correggo hanno");
            if (avvisoDerivati != null) {
                messaggioUtente(avvisoDerivati, "warning", false, 0);
            }
        }
        finally {
            //I20-1233: le versioni precedenti lasciate dai box rifatti non si vedono piu' (richiesta dell'operatore).
            try { VersionePrecedente.nascondiLivello(app.activeDocument); } catch (e) { }
            hideLoading();
            indesignEvents.setBusy(false);
            this._correggo.inCorso = false;
        }
        //Segnalazioni L2 (come IST-640 per Reimpagina e azioni sul box): le righe dei box rifatti da Correggo
        //si ricontrollano nel report, e possono anche prendere segnalazioni nuove; quelle dei box usciti dal
        //volantino da sistemare vanno fra i Risolti.
        const diCorreggo = this._boxDiCorreggo;
        this._boxDiCorreggo = null;
        if (diCorreggo != null) {
            try {
                await this.boxSistematiFuoriDalReport(diCorreggo.rifatti, "correggo");
                await this.boxTolteDalPlugin(diCorreggo.tolti, "uscitaVolantino");
            }
            catch (e) {
                console.error("Code RIC-10 Report Integrità non aggiornato dopo le correzioni di Correggo:", e);
            }
        }
        //Le chiuse spariscono, le altre restano con lo stato di Correggo4.
        await this.importaCorrezioniCorreggo();
    },

    /// I20-1233: gli scambi approvati di una pagina, e dopo di loro i raggruppamenti. Ogni referenza si rifa'
    /// nel rettangolo della sua casella come Reimpagina box (il box di prima da parte su
    /// cloneVecchioImpaginato); un raggruppamento unisce i suoi box con il Raggruppa di Istanta. Uno che non
    /// riesce non ferma gli altri.
    async _applicaScambiDellaPagina(pagina, esiti, motivi) {
        //Ogni box va nel rettangolo che la sua casella aveva nell'impaginato esportato a Correggo
        //(boundsDestinazione), non dove sta adesso il box che c'era: cosi' i giri del Marketing sullo
        //stesso export si applicano uno dopo l'altro, e un box gia' al suo posto non si rifa'. Prova del
        //13/11: Linea Fette, rimessa dal Marketing nella sua casella dopo un giro gia' applicato, restava
        //dove l'aveva messa il giro prima.
        //Il box si cerca subito prima di rifarlo: in UXP il riferimento a un gruppo della pagina segue il
        //suo posto nell'elenco dei gruppi, non il box, e dopo un Reimpagina (il vecchio su
        //cloneVecchioImpaginato, il nuovo al suo posto) puntava a un altro box.
        //I raggruppamenti vengono dopo gli scambi: la casella del gruppo puo' essere quella di un box che
        //uno scambio porta via.
        const unisce = (v) => Array.isArray(v.unisci);
        const ordinate = pagina.voci.filter(v => !unisce(v)).concat(pagina.voci.filter(unisce));
        for (const v of ordinate) {
            const fallisce = (motivo) => {
                esiti[v.chiave] = false;
                const chi = unisce(v) ? "gruppo di " + [v.basecode].concat(v.unisci.map(b => b.basecode)).join(" e ")
                    : v.basecode + (v.basecode === v.basecodeDestinazione ? " al suo posto" : " al posto di " + v.basecodeDestinazione);
                motivi.push(chi + ": " + motivo);
            };
            try {
                const motivo = unisce(v) ? await this._applicaRaggruppamento(v, pagina.pagina) : await this._applicaScambio(v, pagina.pagina);
                if (motivo != null) {
                    fallisce(motivo);
                    continue;
                }
                esiti[v.chiave] = true;
            }
            catch (e) {
                console.error("Code RIC-07 Menabò avanzato " + v.basecode + ":", e);
                fallisce(e && e.message ? e.message : String(e));
            }
        }
    },

    /// I20-1233: uno scambio del menabo' avanzato. Restituisce il motivo se non riesce, null se il box e' nel
    /// rettangolo della sua casella. Se il box e' un gruppo formato in Correggo da cui il Marketing ha
    /// staccato questa referenza non si tocca: lo sgruppa si fa a mano (decisione dell'operatore del 13/11).
    async _applicaScambio(v, numeroPagina) {
        const box = this._boxDelloScambio(v.basecode, numeroPagina);
        if (box == null) {
            return "box non trovato nel documento";
        }
        const pezzi = this._pezziDaSgruppare(v, box);
        if (pezzi != null) {
            return this._motivoSgruppaAMano(pezzi);
        }
        return this._mettiNelRettangolo(box, v.boundsDestinazione, numeroPagina, v.basecode);
    },

    _motivoSgruppaAMano(pezzi) {
        return "staccata nel menabò dal gruppo " + pezzi.originale + ": lo sgruppa va fatto a mano";
    },

    /// I20-1233: se lo scambio stacca la sua referenza da un gruppo formato in Correggo, le referenze del box
    /// del documento, o null. E' un gruppo formato in Correggo quando il box ha referenze in piu' di quelle
    /// che nel menabo' stanno con lo scambio (codici), e quelle in piu' sono tutte referenze del menabo' su
    /// quella pagina (codiciTimone) che nell'export stavano in altri box. Se vengono da altrove (il listato
    /// cambiato dopo l'export) il box si sposta intero, come prima.
    _pezziDaSgruppare(v, box) {
        const separa = (c) => String(c || "").split(",").map(x => x.trim()).filter(x => x !== "");
        const insieme = Array.isArray(v.codici) && v.codici.length > 0 ? v.codici.map(String) : separa(v.basecode);
        const timone = Array.isArray(v.codiciTimone) ? v.codiciTimone.map(String) : [];
        const delBox = Array.isArray(v.codiciDelBox) ? v.codiciDelBox.map(String) : [];
        let dna = null;
        try { dna = Utility.getDnaOfBox(box); } catch (e) { dna = null; }
        const nelBox = separa(dna != null ? dna.codice_gruppo : "");
        if (nelBox.length === 0 || !insieme.every(c => nelBox.includes(c))) {
            return null;
        }
        const resto = nelBox.filter(c => !insieme.includes(c));
        if (resto.length === 0 || !resto.every(c => timone.includes(c) && !delBox.includes(c))) {
            return null;
        }
        return { originale: String(dna.codice_gruppo).trim(), scambio: insieme, resto: resto };
    },

    /// I20-1233: un raggruppamento del menabo' avanzato: il box del capogruppo (basecode) e quelli di unisci
    /// diventano un box solo, nel rettangolo della casella del gruppo, con il Raggruppa di Istanta. Se nel
    /// documento c'e' gia' un box con tutte le referenze del gruppo (un giro gia' applicato) non si unisce
    /// di nuovo: lo si porta nel rettangolo, come uno scambio.
    async _applicaRaggruppamento(v, numeroPagina) {
        const codici = Array.isArray(v.codici) ? v.codici.filter(c => String(c).trim() !== "") : [];
        const unito = codici.length > 1 ? this._boxDelloScambio(codici.join(","), numeroPagina) : null;
        if (unito != null) {
            return this._mettiNelRettangolo(unito, v.boundsDestinazione, numeroPagina, codici.join(","));
        }

        const capo = this._boxDelloScambio(v.basecode, numeroPagina);
        if (capo == null) {
            return "box " + v.basecode + " non trovato nel documento";
        }
        const altri = [];
        for (const b of v.unisci) {
            const box = this._boxDelloScambio(b.basecode, b.pagina != null ? b.pagina : numeroPagina);
            if (box == null) {
                return "box " + b.basecode + " non trovato nel documento";
            }
            altri.push(box);
        }
        //Un box che nel documento e' gia' in un gruppo formato in Correggo con altre referenze del menabo' non
        //si unisce: si porterebbe dietro anche quelle. Va sistemato a mano.
        const giaUnito = [{ box: capo, codici: v.codiciDelBox, basecode: v.basecode }]
            .concat(v.unisci.map((b, i) => ({ box: altri[i], codici: b.codici, basecode: b.basecode })))
            .find(x => this._pezziDaSgruppare({ codici: x.codici, codiciTimone: v.codiciTimone, codiciDelBox: x.codici, basecode: x.basecode }, x.box) != null);
        if (giaUnito != null) {
            return "il box " + giaUnito.basecode + " nel documento è già unito ad altre referenze del menabò: da sistemare a mano";
        }
        const bounds = this._boundsDelloScambio(v.boundsDestinazione, numeroPagina, capo);
        if (bounds == null) {
            return "posizione di destinazione non nota";
        }
        const pagina = this._getDocumentPageByName(numeroPagina) || capo.parentPage;
        if (pagina == null) {
            return "pagina " + numeroPagina + " non trovata nel documento";
        }
        //Il capogruppo va per primo: Istanta mette il gruppo nuovo nella pagina del primo box.
        const lista = [capo].concat(altri).map((box, i) => {
            const dna = Utility.getDnaOfBox(box);
            const ripiego = i === 0 ? v.basecode : v.unisci[i - 1].basecode;
            return {
                codice: dna != null && String(dna.codice_gruppo || "").trim() !== "" ? String(dna.codice_gruppo).trim() : ripiego,
                idRec: dna != null && dna.idRec != null && !isNaN(parseInt(dna.idRec)) ? parseInt(dna.idRec) : 0
            };
        });
        const esito = await schedaRef.raggruppaBox(lista, pagina, bounds, [capo].concat(altri));
        return esito != null && esito.esito === true ? null : (esito != null ? esito.errore : "Raggruppa non riuscito");
    },

    /// I20-1233: porta un box nel rettangolo di una casella dell'export come Reimpagina box. Null se c'e'
    /// gia' o se e' stato rifatto, altrimenti il motivo.
    async _mettiNelRettangolo(box, boundsDestinazione, numeroPagina, ripiego) {
        const bounds = this._boundsDelloScambio(boundsDestinazione, numeroPagina, box);
        if (bounds == null) {
            return "posizione di destinazione non nota";
        }
        if (this._giaAlSuoPosto(box.geometricBounds, bounds)) {
            return null;
        }
        const dna = Utility.getDnaOfBox(box);
        const idRec = dna != null && dna.idRec != null && !isNaN(parseInt(dna.idRec)) ? parseInt(dna.idRec) : 0;
        //La scheda si chiede con il codice che il box ha adesso: una linea che ha cambiato
        //referenze dopo l'export, chiesta con il codice di allora, Istanta non la trova.
        const codiceAttuale = dna != null && String(dna.codice_gruppo || "").trim() !== "" ? String(dna.codice_gruppo).trim() : ripiego;
        const records = await this._leggiSchedaRefAggiornata(codiceAttuale, idRec);
        if (records == null) {
            return "scheda della referenza non letta";
        }
        const esito = await schedaRef.rifaiBox(records, box, bounds);
        if (esito == null || (esito.boxFinale || esito.boxAggiunto) == null) {
            return "il box non e' stato reimpaginato";
        }
        this._segnaBoxDiCorreggo(esito.boxFinale || esito.boxAggiunto);
        return null;
    },

    /// Segnalazioni L2: durante la conferma delle correzioni di Correggo (_boxDiCorreggo non null) tiene un box
    /// rifatto, o i dna dei box tolti (tolti), per il Report Integrita' alla fine della conferma.
    _segnaBoxDiCorreggo(box, tolti = null) {
        const raccolta = this._boxDiCorreggo;
        if (raccolta == null) {
            return;
        }
        if (box != null) {
            raccolta.rifatti.push(box);
        }
        if (Array.isArray(tolti)) {
            raccolta.tolti.push(...tolti);
        }
    },

    /// I20-1233: il box vivo di una referenza in pagina. Un Reimpagina lascia il box di prima su
    /// cloneVecchioImpaginato con lo stesso DNA, e la ricerca per codice puo' trovare quello: con i giri
    /// del menabo' avanzato uno dopo l'altro succede. Allora si cerca fra i gruppi della pagina quello che
    /// non sta su quel livello.
    /// Il codice e' quello dell'export a Correggo, e una linea puo' aver cambiato referenze dopo: se il
    /// codice esatto non c'e', vale il box che le contiene tutte, purche' sia uno solo sulla pagina. Prova
    /// del 13/11: il Formaggio era 4031872 nell'export e 4031872,4031873,6382378 nel documento.
    _boxDelloScambio(codiceGruppo, numeroPagina) {
        const box = this._resolveBoxByCodiceGruppo({ codiceGruppo: codiceGruppo, numeroPagina: numeroPagina });
        if (box != null && !VersionePrecedente.eVersionePrecedente(box)) {
            return box;
        }
        const pagina = this._getDocumentPageByName(numeroPagina);
        if (pagina == null) {
            return null;
        }
        const codice = String(codiceGruppo).trim();
        const referenze = codice.split(",").map(c => c.trim()).filter(c => c !== "");
        const contenenti = [];
        const esatto = this._findItemInCollection(pagina.groups, (gruppo) => {
            try {
                if (!gruppo || !gruppo.isValid || VersionePrecedente.eVersionePrecedente(gruppo)) {
                    return false;
                }
                const dna = Utility.getDnaOfBox(gruppo);
                const codici = dna != null ? String(dna.codice_gruppo || "").trim() : "";
                if (codici === codice) {
                    return true;
                }
                const elenco = codici.split(",").map(c => c.trim());
                if (referenze.length > 0 && referenze.every(r => elenco.includes(r))) {
                    contenenti.push(gruppo);
                }
                return false;
            }
            catch (err) {
                return false;
            }
        });
        return esatto || (contenenti.length === 1 ? contenenti[0] : null);
    },

    /// I20-1233: gli scambi il cui box sta gia' nel rettangolo di destinazione non si fanno decidere di
    /// nuovo. Succede quando un giro e' stato applicato ma il FATTO non si e' registrato (per esempio per
    /// uno scambio da sistemare a mano su un'altra pagina): il piano torna intero.
    _segnaScambiGiaAlLoroPosto(voci) {
        (voci || []).forEach(v => {
            if (v.tipo !== sezioneCorreggo.TIPO.scambio || v.approvabile === false) {
                return;
            }
            try {
                //Un raggruppamento e' gia' fatto se c'e' un box con tutte le referenze del gruppo, nella sua casella.
                const codice = Array.isArray(v.unisci) ? (v.codici || []).join(",") : v.basecode;
                const box = Array.isArray(v.unisci) && (v.codici || []).length < 2 ? null : this._boxDelloScambio(codice, v.pagina);
                const bounds = box != null ? this._boundsDelloScambio(v.boundsDestinazione, v.pagina, box) : null;
                const pezzi = box != null && !Array.isArray(v.unisci) ? this._pezziDaSgruppare(v, box) : null;
                if (pezzi != null) {
                    sezioneCorreggo.segnaDaSistemareAMano(v, this._motivoSgruppaAMano(pezzi));
                    return;
                }
                if (bounds != null && this._giaAlSuoPosto(box.geometricBounds, bounds)) {
                    sezioneCorreggo.segnaGiaAlSuoPosto(v);
                }
            }
            catch (e) {
                console.error("Scambio del menabò avanzato non controllato:", e);
            }
        });
    },

    /// I20-1233: il rettangolo dell'export portato nelle coordinate del documento. L'export per Correggo
    /// (ficoProcess.processCorreggoExport) toglie alla x la larghezza della pagina quando la pagina non
    /// comincia a 0, cioe' sulla pagina destra dello spread: qui si rimette, con la stessa regola.
    _boundsDelloScambio(boundsPagina, numeroPagina, box) {
        if (!Array.isArray(boundsPagina) || boundsPagina.length !== 4 || boundsPagina.some(n => n == null || isNaN(Number(n)))) {
            return null;
        }
        let spostamento = 0;
        try {
            let paginaDoc = this._getDocumentPageByName(numeroPagina);
            if (paginaDoc == null && box != null) {
                paginaDoc = box.parentPage;
            }
            const pb = paginaDoc != null ? paginaDoc.bounds : null;
            if (pb != null && pb[1] != 0) {
                spostamento = pb[3] - pb[1];
            }
        }
        catch (e) {
            spostamento = 0;
        }
        const b = boundsPagina.map(Number);
        return [b[0], b[1] + spostamento, b[2], b[3] + spostamento];
    },

    /// I20-1233: il box sta gia' nel rettangolo di destinazione? L'angolo in alto a sinistra entro un
    /// punto (l'export arrotonda a due decimali); larghezza e altezza entro il 5%, perche' un box rifatto
    /// puo' cambiare un poco di misura ma una referenza allargata no: parte dallo stesso angolo ed e' larga
    /// il doppio.
    _giaAlSuoPosto(attuali, destinazione) {
        if (attuali == null || attuali.length !== 4) {
            return false;
        }
        const a = [0, 1, 2, 3].map(i => Number(attuali[i]));
        const misura = (x1, x2, y1, y2) => Math.abs((x2 - x1) - (y2 - y1)) <= Math.max(1, Math.abs(y2 - y1) * 0.05);
        return Math.abs(a[0] - destinazione[0]) <= 1 && Math.abs(a[1] - destinazione[1]) <= 1
            && misura(a[0], a[2], destinazione[0], destinazione[2]) && misura(a[1], a[3], destinazione[1], destinazione[3]);
    },

    /// Le voci approvate di un box: prima le modifiche sul server (foto, primarie e secondarie, loghi),
    /// poi il box si rifa' una volta sola, con le azioni sul box (prezzi, azioni, timbri) se ci sono,
    /// altrimenti dalla scheda riletta. Un timbro Elimina toglie la referenza e basta.
    /// I20-1233: il box si rifa' sempre come Reimpagina box (schedaRef.rifaiBox): il nuovo al posto
    /// del vecchio, il vecchio da parte su cloneVecchioImpaginato. La descrizione non arriva qui.
    async _applicaCorrezioniAlBox(p, esiti, motivi, derivati = null) {
        const fallisce = (voci, motivo) => {
            voci.forEach(v => { esiti[v.chiave] = false; });
            motivi.push(p.basecode + ": " + motivo);
        };
        const riesce = (voci) => voci.forEach(v => { if (esiti[v.chiave] == null) esiti[v.chiave] = true; });

        //I20-1257: una correzione su un box derivato non si applica: il derivato si corregge
        //dall'originale. Le voci di un derivato non si approvano (sezioneCorreggo), questo e' il fermo.
        if (DnaBox.idValido(p.idLavRec) > 0) {
            fallisce(p.voci, sezioneCorreggo.MOTIVO_DERIVATO);
            return;
        }
        //I20-1257: il box e' l'originale (idLavRec 0), non un suo derivato su un'altra pagina.
        const box = this._resolveBoxByCodiceGruppo({ codiceGruppo: p.basecode, numeroPagina: p.pagina, elementoMappa: { idLavRec: 0 } });
        if (box == null) {
            fallisce(p.voci, "box non trovato nel documento");
            return;
        }
        const dna = Utility.getDnaOfBox(box);
        const idRec = dna != null && dna.idRec != null && !isNaN(parseInt(dna.idRec)) ? parseInt(dna.idRec) : 0;
        const destinazione = { codiceGruppo: p.basecode, idRec: idRec };
        //I20-1257: i derivati di questo box nel documento, da avvisare se il box si rifa'
        const segnaDerivati = () => {
            if (!Array.isArray(derivati)) {
                return;
            }
            try {
                BoxDerivati.derivatiNelDocumento(docInLavorazione, p.basecode, idRec, Utility.getDnaOfBox)
                    .forEach(d => derivati.push(d));
            }
            catch (e) {
                console.warn("Derivati del box " + p.basecode + " non letti:", e);
            }
        };

        if (p.elimina) {
            const elimina = p.voci.filter(v => v.eliminaRef === true);
            const altre = p.voci.filter(v => v.eliminaRef !== true);
            const rimossa = await rimuoviRefImpaginata([{ codice: p.basecode, idRec: idRec }], true, { eliminaDaTracciato: true, boxes: [box] });
            if (rimossa) {
                riesce(elimina);
                if (altre.length > 0) fallisce(altre, "la referenza e' stata eliminata: le altre correzioni del box non si applicano");
            }
            else {
                fallisce(p.voci, "eliminazione della referenza non riuscita");
            }
            return;
        }

        let records = await this._leggiSchedaRefAggiornata(p.basecode, idRec);
        if (records == null) {
            fallisce(p.voci, "scheda della referenza non letta");
            return;
        }
        //TASK-ca393f2c: con la lista vecchia il box non si puo' rifare: ci si ferma prima di cambiare i dati.
        try {
            pluginMiddleware.verificaListaAllineata(records);
        }
        catch (e) {
            fallisce(p.voci, e.message);
            return;
        }
        const vociDi = (tipo) => p.voci.filter(v => v.tipo === tipo);
        let cambiatoSulServer = false;

        //Foto: quelle con un file diverso cambiano in archivio, poi primarie e secondarie, poi i file nei Links.
        if (p.foto.length > 0) {
            try {
                await this._applicaFotoCorreggo(records, p.foto, destinazione);
                cambiatoSulServer = true;
            }
            catch (e) {
                fallisce(vociDi(sezioneCorreggo.TIPO.foto), "foto: " + (e && e.message ? e.message : e));
            }
        }

        if (p.loghiAggiunti.length > 0 || p.loghiTolti.length > 0) {
            try {
                await this._applicaLoghiCorreggo(records, p.loghiAggiunti, p.loghiTolti, destinazione);
                cambiatoSulServer = true;
            }
            catch (e) {
                fallisce(vociDi(sezioneCorreggo.TIPO.loghi), "loghi: " + (e && e.message ? e.message : e));
            }
        }

        //Le azioni sul box, tutte in una richiesta: i prezzi come azione a valori fissi.
        const azioni = [];
        const valori = {};
        const vociAzioni = [];
        const prezzi = sezioneCorreggo.azioneDeiPrezzi(p.prezzi);
        if (prezzi != null) {
            azioni.push(prezzi);
            vociAzioni.push(...vociDi(sezioneCorreggo.TIPO.prezzi));
        }
        if (p.azioni.length > 0) {
            let strutture = cambiStrutturaliCorreggo.cambiStrutturaliDB;
            if (!Array.isArray(strutture) || strutture.length === 0) {
                strutture = await cambiStrutturaliCorreggo.getCambioStrutturale();
            }
            const primario = (records.find(r => r != null && r.recordInTracciato != null && r.recordInTracciato.StatoSelezione == 1) || records[0] || {}).recordInTracciato || {};
            p.azioni.forEach(a => {
                const voce = p.voci.find(v => v.chiave === a.chiave);
                const struttura = sezioneCorreggo.strutturaDellAzione(strutture, a);
                if (struttura == null) {
                    fallisce([voce], "azione «" + (a.titolo || a.idAzione) + "» non trovata fra le azioni sul box del cliente");
                    return;
                }
                const legacy = cambiStrutturaliCorreggo._mapCambioStrutturaleToLegacy(struttura, primario, azioni.length + 1);
                Object.assign(valori, sezioneCorreggo.valoriPerIstruzioni(legacy.istruzioni, a.valori));
                azioni.push(legacy);
                vociAzioni.push(voce);
            });
        }

        const daRifare = p.voci.filter(v => esiti[v.chiave] == null);
        if (daRifare.length === 0) {
            return;
        }
        if (azioni.length > 0) {
            records = (await this._leggiSchedaRefAggiornata(p.basecode, idRec)) || records;
            const params = schedaRef.parametriAzioniDelBox(records, azioni, valori, "tutto");
            const dettaglio = { item: box, pagRef: box.parentPage, codiceGruppo: p.basecode, idRec: idRec };
            //I20-1233: dopo il cambio sul server il box si rifa' come Reimpagina box, dalla scheda riletta.
            const esitoCambio = await schedaRef.cambioStrutturaleSulBox(params, dettaglio, async () => {
                const aggiornati = await this._leggiSchedaRefAggiornata(p.basecode, idRec);
                if (aggiornati == null) {
                    throw new Error("scheda della referenza non riletta dopo il cambio");
                }
                const esito = await schedaRef.rifaiBox(aggiornati, box);
                return esito != null ? (esito.boxFinale || esito.boxAggiunto || null) : null;
            });
            //Segnalazioni L2: il box rifatto o, se la referenza e' uscita dal volantino, il dna del box tolto.
            this._segnaBoxDiCorreggo(esitoCambio != null ? esitoCambio.box : null, esitoCambio != null ? esitoCambio.tolti : null);
            riesce(daRifare);
            segnaDerivati();
        }
        else if (cambiatoSulServer) {
            records = (await this._leggiSchedaRefAggiornata(p.basecode, idRec)) || records;
            const rifatto = await schedaRef.rifaiBox(records, box);
            //TASK-ca393f2c: senza il box nuovo la correzione non e' fatta, e in Correggo non va chiusa.
            if (rifatto == null || (rifatto.boxFinale || rifatto.boxAggiunto) == null) {
                throw new Error("il box non e' stato reimpaginato");
            }
            this._segnaBoxDiCorreggo(rifatto.boxFinale || rifatto.boxAggiunto);
            riesce(daRifare);
            segnaDerivati();
        }
        else {
            riesce(daRifare);
        }
    },

    /// Le foto di Correggo4 su un box: il file cambiato in archivio (come la conferma dell'Agenzia
    /// dall'editor di Correggo4), le primarie e secondarie della lavorazione, i file nei Links.
    async _applicaFotoCorreggo(records, foto, destinazione) {
        const cambiate = sezioneCorreggo.fotoDaCambiare(records, foto);
        if (cambiate.length > 0) {
            const voce = Utility.voceLavorazione(pathLavorazione, idMacchina(), app.activeDocument.name, libroDelDocumentoInLavorazione(app.activeDocument.name));
            const guidLavorazione = voce != null && voce.details != null ? voce.details.guidId : null;
            if (guidLavorazione == null) {
                throw new Error("lavorazione del documento non trovata in lavorazioni.json");
            }
            const r = await this._chiamaIstantaPerCorreggo("FicoProcess/correggiFotoESelezioniFromCorreggo", JSON.stringify({
                guidIdLavorazione: guidLavorazione, codice: destinazione.codiceGruppo, idRec: destinazione.idRec,
                foto: cambiate.map(f => ({ guidid: f.guidid, codice: f.codice, nomeFile: f.nomeFile, md5: "", stato: f.stato }))
            }), "PUT", "application/json");
            if (r == null || r.esito !== true) {
                throw new Error("cambio della foto non registrato: " + (r != null && r.error ? r.error : "risposta vuota"));
            }
        }

        const ps = sezioneCorreggo.primarieSecondarie(records, foto);
        if (ps != null) {
            const formData = new FormData();
            formData.append("idLavorazione", idKitLavorazione);
            formData.append("CodiceGruppo", destinazione.codiceGruppo);
            formData.append("idRec", destinazione.idRec);
            formData.append("ps", JSON.stringify(ps));
            const r = await this._chiamaIstantaPerCorreggo("Menabo/modificaPrimarieSecondarie/0", formData, "PUT");
            if (r == null || r.esito === false) {
                throw new Error("primarie e secondarie non registrate: " + (r != null && r.error ? r.error : "risposta vuota"));
            }
        }

        //Le foto che finiranno nel box devono essere nei Links (I20-1230).
        for (const f of foto.filter(x => x.stato === sezioneCorreggo.STATO_FOTO.primaria || x.stato === sezioneCorreggo.STATO_FOTO.secondaria)) {
            if (f.nomeFile !== "") {
                await ReperimentoFoto.assicuraFotoNeiLinks(f.nomeFile, f.guidid);
            }
        }
    },

    /// I loghi di Correggo4 su un box: un logo inserito si collega alla referenza primaria, come
    /// dalla scheda; uno rimosso si esclude per la lavorazione.
    async _applicaLoghiCorreggo(records, aggiunti, tolti, destinazione) {
        const primario = (records.find(r => r != null && r.recordInTracciato != null && r.recordInTracciato.StatoSelezione == 1) || records[0] || {}).recordInTracciato || {};
        for (const logo of aggiunti) {
            const formData = new FormData();
            formData.append("guidId", logo.guidid);
            formData.append("nomeReale", logo.nomeFile);
            formData.append("fileHash", logo.md5);
            formData.append("codiceReferenza", primario["Referenza.Codice"]);
            const r = await this._chiamaIstantaPerCorreggo("SyncFoto/linkLogoBollo/", formData, "PUT");
            //Gia' collegato va bene lo stesso: il logo c'e'.
            if (r != null && r.esito === false && !String(r.error || "").includes("associata al prodotto")) {
                throw new Error("logo " + logo.sigla + " non collegato: " + r.error);
            }
        }
        for (const logo of tolti) {
            const registrata = await schedaRef.salvaExtraLavorazione({
                rimuovi: false,
                voce: { tipo: 2, sigla: logo.sigla, azione: schedaRef.AZIONE_EXTRA.escludi, ambito: schedaRef.AMBITO_DECISIONE.tutto }
            }, destinazione);
            if (!registrata) {
                throw new Error("logo " + logo.sigla + " non escluso");
            }
        }
    },

    _etichettaLinguettaCorreggo() {
        //I20-1233: gli scambi gia' al loro posto non si contano: non c'e' niente da vedere.
        const voci = (this._correggo.voci || []).filter(v => v.giaAlSuoPosto !== true);
        return this._correggo.importate ? reportConteggi.etichettaLinguetta("Correggo", voci.length) : "Correggo";
    },

    //I20-981: il csv del report.
    //Il salvataggio ora avviene da solo quando nasce un report nuovo (automatico = true) e
    //resta disponibile a mano dalla testata. La cartella di destinazione puo' essere cambiata
    //dalla schermata del report: vale per la sessione del codice del plugin, un reload di UXP
    //la riporta alla cartella di esportazione.
    _cartellaCsvSessione: null,

    _csvDelReportCorrente: null,

    async scaricaReportConfrontoCsv(report, opzioni = {}) {
        const automatico = opzioni.automatico === true;

        try {
            const cartella = this.cartellaCsvReport();
            const testo = this._buildReportConfrontoCsv(report);
            const nomeFile = await this._nomeFileReportCsv(cartella);

            const filePath = await this._scriviTestoUtf8(cartella, nomeFile, testo);
            this._csvDelReportCorrente = filePath;

            messaggioUtente((automatico ? "Report integrità salvato in CSV: " : "Report integrità scaricato in CSV: ") + filePath, "success", false, 10);
            return filePath;
        } catch (err) {
            console.error("Errore durante lo scaricamento del report CSV:", err);
            messaggioUtente("Code CNF-020: Errore durante lo scaricamento del report CSV: " + (err?.message || err), "error", false, 10);
            return null;
        }
    },

    /// La cartella dove finiscono i csv: quella scelta per questa sessione, altrimenti la
    /// cartella di esportazione (I20-1065: export sotto la cartella del documento, exportPath).
    cartellaCsvReport() {
        const scelta = this._cartellaCsvSessione;
        const cartella = scelta != null && scelta !== ""
            ? String(scelta)
            : (typeof exportPath !== "undefined" ? String(exportPath || "") : "");

        if (!cartella) {
            throw new Error("cartella di export non configurata");
        }

        return cartella.endsWith("/") ? cartella : cartella + "/";
    },

    /// Il selettore di cartella dalla schermata del report. Cambiando cartella il csv di
    /// questo confronto viene riscritto subito la' dentro e tolto da dove stava: cosi' il
    /// report e il suo csv restano nello stesso posto.
    async scegliCartellaCsvReport() {
        try {
            const cartella = await fs2.getFolder();
            if (!cartella) {
                return null;
            }

            let attuale = "";
            try {
                attuale = this.cartellaCsvReport();
            }
            catch (errCartella) {
                attuale = "";
            }

            const scelta = String(cartella.nativePath || "");
            if (attuale !== "" && (scelta === attuale || scelta + "/" === attuale)) {
                //Stessa cartella: non c'e' niente da spostare e non serve un file in piu'.
                this._aggiornaTitoloCartellaCsv();
                return this._cartellaCsvSessione;
            }

            const precedente = this._csvDelReportCorrente;
            this._cartellaCsvSessione = scelta;

            const report = this._confrontoReportState?.report;
            if (report != null) {
                const nuovoPercorso = await this.scaricaReportConfrontoCsv(report, { automatico: true });

                if (nuovoPercorso != null && precedente != null && precedente !== nuovoPercorso) {
                    this._eliminaFile(precedente);
                }
            }

            this._aggiornaTitoloCartellaCsv();
            return this._cartellaCsvSessione;
        }
        catch (err) {
            console.error("Errore durante la scelta della cartella dei csv:", err);
            messaggioUtente("Code CNF-021: Errore durante la scelta della cartella dei csv: " + (err?.message || err), "error", false, 10);
            return null;
        }
    },

    /// Il nome del prossimo csv in quella cartella. Il progressivo guarda i file gia' presenti
    /// la' dentro, quindi cambiando cartella riparte da quello che la nuova cartella contiene.
    async _nomeFileReportCsv(cartella) {
        const titolo = this._titoloKitPerCsv();
        const dataReport = new Date(this._confrontoReportState?.createdAt || Date.now());
        const progressivo = reportConfrontoCsv.prossimoProgressivo(await this._nomiFileNellaCartella(cartella));

        return reportConfrontoCsv.nomeFileReport(progressivo, titolo, dataReport);
    },

    /// Il titolo del kit come lo mostra la testata del plugin: e' quello che dice all'operatore
    /// a che volantino si riferisce il csv.
    _titoloKitPerCsv() {
        try {
            const meta = ficoProcess?.metaLavorazioneCorrente?.meta;
            if (meta != null && meta.titolo) {
                return String(meta.titolo);
            }
        }
        catch (err) {
            console.warn("Titolo del kit non disponibile per il nome del csv:", err);
        }

        return typeof idKitLavorazione !== "undefined" ? String(idKitLavorazione || "kit") : "kit";
    },

    async _nomiFileNellaCartella(cartella) {
        try {
            const percorso = cartella.endsWith("/") ? cartella.slice(0, -1) : cartella;
            const entry = await fs2.getEntryWithUrl("file://" + percorso);
            const voci = await entry.getEntries();

            return (voci || []).filter(v => v.isFile).map(v => v.name);
        }
        catch (err) {
            //Cartella non leggibile: il csv si scrive lo stesso, il progressivo riparte da uno.
            console.warn("Cartella dei csv non leggibile, progressivo da capo:", err);
            return [];
        }
    },

    /// I20-981: il csv si scrive in byte utf8, non come stringa.
    /// Scritto come stringa, il file usciva con le accentate rotte: l'operatore apriva il csv
    /// e al posto di "è" trovava segni che non c'entravano nulla, perche' l'interpretazione
    /// della stringa non era piu' nelle nostre mani. I byte li calcola reportConfrontoCsv e
    /// il BOM in testa dice a Excel come leggerli.
    async _scriviTestoUtf8(cartella, nomeFile, testo) {
        const percorso = cartella.endsWith("/") ? cartella.slice(0, -1) : cartella;
        const entry = await fs2.getEntryWithUrl("file://" + percorso);
        const file = await entry.createFile(nomeFile, { overwrite: true });

        const bytes = reportConfrontoCsv.bytesUtf8(testo);
        await file.write(bytes, { format: require("uxp").storage.formats.binary });

        return cartella + nomeFile;
    },

    _eliminaFile(percorso) {
        try {
            fs.unlinkSync(percorso);
        }
        catch (err) {
            console.warn("Il csv precedente non e' stato rimosso:", percorso, err);
        }
    },

    _buildReportConfrontoCsv(report) {
        const voci = [];

        const aggiungi = (stato, records, dettagliDelRecord) => {
            (records || []).forEach(record => {
                const raw = this._getReportRecordRaw(record);
                const dati = reportConfrontoCsv.datiRecordPerCsv(raw);
                const dettagli = dettagliDelRecord(record) || [{ campo: "", dettaglio: "" }];

                //I20-981: i cambiamenti sui campi osservati stanno tutti in una colonna sola,
                //ripetuta su ogni riga della referenza: in Excel si filtra "non vuota".
                const confronto = this._testoConfrontoDelRecord(record);

                dettagli.forEach(dettaglio => {
                    voci.push({
                        //I20-1124: le versioni precedenti portano il contrassegno "Clone".
                        stato: reportConfrontoCsv.statoVoce(stato, record?.versionePrecedente === true),
                        pagina: this._getReportRecordPage(record),
                        codiceGruppo: record?.codiceGruppo || "",
                        etichetta: dati.etichetta,
                        versione: dati.versione,
                        reparto: dati.reparto,
                        descrizione: dati.descrizione,
                        campo: dettaglio?.campo || "",
                        dettaglio: dettaglio?.dettaglio || "",
                        confronto: confronto
                    });
                });
            });
        };

        aggiungi("Cambiato", report?.recordCambiati, (record) => {
            const tutte = Array.isArray(record?.preAnalisi?.differenze) ? record.preAnalisi.differenze : [];
            //Le differenze sui campi osservati hanno la loro colonna: qui restano le
            //segnalazioni dell'analisi di integrita', altrimenti si leggerebbero due volte.
            const differenze = tutte.filter(d => d?.origine !== "confronto");

            if (differenze.length === 0) {
                return [{ campo: "", dettaglio: tutte.length > 0 ? "" : "Differenza non specificata" }];
            }

            return differenze.map(diff => ({
                campo: this.etichettaSegnalazione(diff?.label),
                dettaglio: diff?.difference || ""
            }));
        });

        aggiungi("Eliminato", report?.recordUsciti, () => {
            return [{ campo: "", dettaglio: "Presente in impaginato ma non nel tracciato" }];
        });

        aggiungi("Errore", report?.recordConErrori, (record) => {
            const errors = Array.isArray(record?.preAnalisi?.errors) ? record.preAnalisi.errors : [];
            if (errors.length === 0) {
                return [{ campo: "", dettaglio: "Errore non specificato" }];
            }

            return errors.map(error => ({ campo: "", dettaglio: error }));
        });

        //I nuovi non hanno una pagina: nel documento non ci sono ancora, e in coda ci vanno.
        this._getReportNuoviRows(report).forEach(row => {
            const dati = reportConfrontoCsv.datiRecordPerCsv(row.raw);

            voci.push({
                stato: "Nuovo",
                pagina: "",
                codiceGruppo: row.codiceGruppo || "",
                etichetta: dati.etichetta,
                versione: dati.versione,
                reparto: dati.reparto,
                descrizione: row.descrizione || dati.descrizione,
                campo: "",
                dettaglio: "Presente nel tracciato ma non in impaginato",
                confronto: row.confronto || ""
            });
        });

        return reportConfrontoCsv.componiCsv(voci);
    },

    //I20-981: la lista del kit si legge una volta sola per ogni apertura del report.
    //La leggevano il pannello dei nuovi e il csv, ognuno per conto suo, e su un volantino sono
    //parecchi megabyte di json; adesso la sezione Confronti sarebbe stata la terza.
    _leggiListaKitLocale() {
        const stato = this._confrontoReportState;

        if (stato != null && stato.listaKit !== undefined) {
            return stato.listaKit;
        }

        let lista = readFile(Utility.percorsoListaKit(idKitLavorazione));

        if (typeof lista === "string") {
            try {
                lista = JSON.parse(lista);
            }
            catch (err) {
                console.error("Errore parse listaKit:", err);
                lista = null;
            }
        }

        if (stato != null) {
            stato.listaKit = lista;
        }

        return lista;
    },

    /// I record della lista del kit, o un elenco vuoto se la lista non c'e'.
    _recordsListaKit() {
        const lista = this._leggiListaKitLocale();

        if (Array.isArray(lista)) {
            return lista;
        }

        return Array.isArray(lista?.records) ? lista.records : [];
    },

    _getReportNuoviRows(report) {
        const listaTracciato = this._leggiListaKitLocale();

        return this._estraiNuoviDaLista(report, listaTracciato);
    },

    /// I cambiamenti sui campi osservati di una referenza, in una riga sola per il csv.
    _testoConfrontoDelRecord(record) {
        const differenze = Array.isArray(record?.preAnalisi?.differenze) ? record.preAnalisi.differenze : [];

        return differenze
            .filter(d => d?.origine === "confronto")
            .map(d => (d.label || "") + ": " + (d.difference || ""))
            .join(" | ");
    },

    _getReportRecordRaw(record) {
        if (Array.isArray(record?.schedaRef?.records) && record.schedaRef.records.length > 0) {
            return record.schedaRef.records[0]?.recordInTracciato || null;
        }

        return record?.recordInTracciato || record?.raw || null;
    },

    _getReportRecordPage(record) {
        return record?.numeroPagina ?? record?.elementoMappa?.numeroPagina ?? record?.elementoMappa?.pagina ?? "";
    },

    _getReportRecordRefId(record) {
        return record?.inddId
            ?? record?.refId
            ?? record?.duplicateInfo?.refId
            ?? record?.elementoMappa?.refId
            ?? record?.elementoMappa?.idRec
            ?? "";
    },

    _getCurrentReportRecords(key) {
        const state = this._confrontoReportState;
        if (!state) return [];

        if (state.activeList === "whitelist") {
            return this._applyReportToWhitelistRecords(state.report?.[key] || [], state.whitelist?.[key] || [], key);
        }

        return this._applyWhitelistToReportRecords(state.report?.[key] || [], state.whitelist?.[key] || [], key);
    },

    _applyReportToWhitelistRecords(records, whitelistRecords, key) {
        const result = [];

        (whitelistRecords || []).forEach(whitelistRecord => {
            const reportRecord = (records || []).find(item => this._sameReportRecord(item, whitelistRecord));
            if (!reportRecord) {
                return;
            }

            const reportSegnalazioni = this._getRecordSegnalazioni(reportRecord, key);
            const reportKeys = new Set(reportSegnalazioni.map(item => item.key));
            const whitelistSegnalazioni = this._getRecordSegnalazioni(whitelistRecord, key);
            const segnalazioniAncoraPresenti = whitelistSegnalazioni.filter(item => reportKeys.has(item.key));

            if (segnalazioniAncoraPresenti.length === 0) {
                return;
            }

            const filtered = this._cloneForReportStorage(whitelistRecord);
            filtered._fullWhitelistRecord = whitelistRecord;
            filtered._fullReportRecord = reportRecord;
            filtered.elementoMappa = reportRecord.elementoMappa || filtered.elementoMappa;
            filtered.numeroPagina = reportRecord.numeroPagina ?? filtered.numeroPagina;
            filtered.elementoPaginaMappa = reportRecord.elementoPaginaMappa || filtered.elementoPaginaMappa;
            filtered.schedaRef = reportRecord.schedaRef || filtered.schedaRef;
            //I20-1056, lotto 5: il numero di segnalazioni e' quello del report, non quello salvato.
            filtered.segnalazioniImpaginazione = reportRecord.segnalazioniImpaginazione;

            if (key === "recordCambiati") {
                filtered.preAnalisi = filtered.preAnalisi || {};
                filtered.preAnalisi.differenze = segnalazioniAncoraPresenti.map(item => item.value);
            }

            result.push(filtered);
        });

        return result;
    },

    _applyWhitelistToReportRecords(records, whitelistRecords, key) {
        const result = [];

        (records || []).forEach(record => {
            const whitelistRecord = (whitelistRecords || []).find(item => this._sameReportRecord(item, record));
            if (!whitelistRecord) {
                result.push(record);
                return;
            }

            const reportSegnalazioni = this._getRecordSegnalazioni(record, key);
            const whitelistSegnalazioni = this._getRecordSegnalazioni(whitelistRecord, key);
            const whitelistKeys = new Set(whitelistSegnalazioni.map(item => item.key));
            const segnalazioniVisibili = reportSegnalazioni.filter(item => !whitelistKeys.has(item.key));

            if (segnalazioniVisibili.length === 0) {
                return;
            }

            const filtered = this._cloneForReportStorage(record);
            filtered._fullReportRecord = record;
            filtered._hasWhitelistOtherSegnalazioni = true;

            if (key === "recordCambiati") {
                filtered.preAnalisi = filtered.preAnalisi || {};
                filtered.preAnalisi.differenze = segnalazioniVisibili.map(item => item.value);
            }

            result.push(filtered);
        });

        return result;
    },

    _getRecordSegnalazioni(record, key) {
        if (key === "recordUsciti") {
            return [{
                key: "uscito",
                value: { label: "", difference: "Presente in impaginato ma non nel tracciato" }
            }];
        }

        const differenze = Array.isArray(record?.preAnalisi?.differenze) ? record.preAnalisi.differenze : [];
        return differenze.map(diff => ({
            key: this._getSegnalazioneKey(diff),
            value: diff
        }));
    },

    _getSegnalazioneKey(diff) {
        return JSON.stringify({
            label: String(diff?.label || "").trim(),
            difference: String(diff?.difference || "").trim()
        });
    },

    _getDuplicateInfo(record) {
        return record?.duplicateInfo || record?.elementoMappa?.duplicateInfo || null;
    },

    _getDuplicateActiveRecords(duplicateKey, options = {}) {
        const includeWhitelist = options.includeWhitelist !== false;
        const includeReport = options.includeReport !== false;
        const state = this._confrontoReportState;
        if (!state || !duplicateKey) return [];

        const result = [];
        const collect = (records, key, listMode) => {
            (records || []).forEach(record => {
                const info = this._getDuplicateInfo(record);
                if (!info || info.key !== duplicateKey) return;
                result.push({ record, key, listMode });
            });
        };

        if (includeReport) {
            collect(this._applyWhitelistToReportRecords(state.report?.recordCambiati || [], state.whitelist?.recordCambiati || [], "recordCambiati"), "recordCambiati", "report");
            collect(this._applyWhitelistToReportRecords(state.report?.recordUsciti || [], state.whitelist?.recordUsciti || [], "recordUsciti"), "recordUsciti", "report");
        }

        if (includeWhitelist) {
            collect(this._applyReportToWhitelistRecords(state.report?.recordCambiati || [], state.whitelist?.recordCambiati || [], "recordCambiati"), "recordCambiati", "whitelist");
            collect(this._applyReportToWhitelistRecords(state.report?.recordUsciti || [], state.whitelist?.recordUsciti || [], "recordUsciti"), "recordUsciti", "whitelist");
        }

        result.sort((a, b) => {
            const ia = Number(this._getDuplicateInfo(a.record)?.index || 0);
            const ib = Number(this._getDuplicateInfo(b.record)?.index || 0);
            return ia - ib;
        });

        return result;
    },

    _getDuplicateResolvedCount(record) {
        const info = this._getDuplicateInfo(record);
        if (!info) return 0;

        const total = Number(info.total || 0);
        const activeCount = this._getDuplicateActiveRecords(info.key, { includeWhitelist: true }).length;
        return Math.max(0, total - activeCount);
    },

    _getRecordIdentity(record) {
        const codiceGruppo = String(record?.codiceGruppo || record?.elementoMappa?.codiceGruppo || "").trim();
        const idRec = record?.elementoMappa?.idRec
            ?? record?.schedaRef?.records?.[0]?.recordInTracciato?.idRec
            ?? record?.schedaRef?.records?.[0]?.recordInTracciato?.IdRec
            ?? null;
        const refId = record?.elementoMappa?.refId ?? "";
        const pagina = record?.numeroPagina ?? record?.elementoMappa?.pagina ?? "";
        const duplicateInstanceId = record?.duplicateInfo?.instanceId || record?.elementoMappa?.duplicateInfo?.instanceId || "";

        return {
            codiceGruppo,
            idRec: idRec == null || isNaN(parseInt(idRec)) ? "" : String(parseInt(idRec)),
            idLavRec: String(DnaBox.idLavRecDi(record?.elementoMappa) || ""),
            refId: String(refId || ""),
            pagina: String(pagina || ""),
            duplicateInstanceId: String(duplicateInstanceId || "")
        };
    },

    _sameReportRecord(a, b) {
        const ia = this._getRecordIdentity(a);
        const ib = this._getRecordIdentity(b);

        if (ia.duplicateInstanceId || ib.duplicateInstanceId) {
            return ia.duplicateInstanceId !== "" && ia.duplicateInstanceId === ib.duplicateInstanceId;
        }

        if (ia.codiceGruppo !== ib.codiceGruppo) return false;
        if (ia.idRec !== ib.idRec) return false;
        if (ia.idLavRec !== ib.idLavRec) return false;

        if (ia.refId || ib.refId) {
            return ia.refId !== "" && ia.refId === ib.refId;
        }

        if (ia.idRec || ib.idRec) {
            return true;
        }

        return ia.pagina === ib.pagina;
    },

    _removeRecordFromArray(arr, record) {
        const list = arr || [];
        const target = record?._fullReportRecord || record;
        const index = list.findIndex(item => this._sameReportRecord(item, target));
        if (index >= 0) {
            list.splice(index, 1);
            return true;
        }
        return false;
    },

    _saveCurrentReportAndWhitelist() {
        const state = this._confrontoReportState;
        if (!state) return;

        //Il salvataggio e' sincrono e il file e' grosso: quanto costa lo dice il tracciato.
        const inizioSalvataggio = Date.now();
        try {
            this._salvaReportEWhitelist(state);
        }
        finally {
            this._tracciaScheda("report:salvato", { ms: Date.now() - inizioSalvataggio });
        }
    },

    _salvaReportEWhitelist(state) {
        const saved = this.salvaReportIntegritaLocale(state.report, {
            createdAt: state.createdAt,
            uiPrefs: state.uiPrefs || {}
        });

        state.createdAt = saved.createdAt;
        state.createdAtLabel = saved.createdAtLabel;
        state.uiPrefs = saved.uiPrefs || state.uiPrefs || {};
        state.whitelist = this.salvaWhitelistIntegritaLocale(state.whitelist || this._getEmptyWhitelistIntegrita());
    },

    _ricostruisciReport(state) {
        this.compilaReportConfronto(state.report, {
            createdAt: state.createdAt,
            activeTab: state.activeTab,
            activeList: state.activeList,
            uiPrefs: state.uiPrefs,
            skipSave: true,
            sfoglio: state.sfoglio,
            wrapper: {
                createdAt: state.createdAt,
                createdAtLabel: state.createdAtLabel,
                report: state.report,
                uiPrefs: state.uiPrefs
            }
        });
    },

    _getReportCategoryFromTipo(tipo) {
        if (tipo === "uscito") return "recordUsciti";
        return "recordCambiati";
    },

    _getReportRecordRawForInfo(record) {
        const raw = this._getReportRecordRaw(record);
        if (raw) return raw;

        return {
            "Scatto.CodiceGruppo": record?.codiceGruppo || record?.elementoMappa?.codiceGruppo || "",
            "Pagina": this._getReportRecordPage(record),
            "RefId": this._getReportRecordRefId(record)
        };
    },

    _getConfrontoVisibilityFilter() {
        return this._confrontoVisibilityFilter || "visible";
    },

    /// Mentre una riga sta sparendo non si accetta nessun'altra azione del report. I pulsanti
    /// delle righe sono immagini, non bottoni: disabled non esiste e pointer-events in UXP non
    /// e' verificabile, quindi il blocco vero e' questo interruttore, che non dipende da come
    /// il motore tratta lo stile.
    azioneReportInCorso() {
        return this._azioneReportInCorso === true;
    },

    async _onConfrontoAction(ev, action) {
        //Mentre una riga sta sparendo non si accetta altro: un secondo clic lavorerebbe su un
        //record che sta gia' uscendo dal report.
        if (this.azioneReportInCorso()) {
            return;
        }

        const payloadId = ev.currentTarget?.dataset?.payloadId;
        const payload = this._getConfrontoPayload(payloadId);

        if (!payload) {
            console.warn("Payload non trovato:", payloadId);
            return;
        }

        this._azioneReportInCorso = true;

        try {
            //I20-1121: accanto al report gli eventi sono accesi; l'azione li ferma finche' lavora.
            await this._conEventiFermi(() => this._eseguiAzioneConfronto(action, payloadId, payload));
        }
        finally {
            this._azioneReportInCorso = false;
        }
    },

    async _eseguiAzioneConfronto(action, payloadId, payload) {
        switch (action) {
            case "find":
                await this._apriSchedaDalReport(payloadId, payload);
                break;

            case "tornaInPagina":
                await this._tornaInPaginaVersionePrecedente(payloadId, payload);
                break;

            case "info":
                this._openInfoReportRecord(payload.record);
                break;

            case "fix":
                this._findElemento(payload);
                await this._fixElemento(payloadId, payload);
                break;

            case "resolve":
                await this._resolveSegnalazione(payloadId, payload);
                break;

            case "whitelist":
                await this._mandaInWhitelist(payloadId, payload);
                break;

            case "restoreWhitelist":
                await this._ripristinaDaWhitelist(payloadId, payload);
                break;

            case "delete":
                await this._deleteElemento(payloadId, payload);
                break;
        }
    },

    /// IST-646: i pulsanti della selezione multipla dei Cambiati. Una conferma sola, poi l'azione
    /// della riga su ogni riga selezionata che la accetta (reportIntegritaAvvio.azioneMultiplaVale),
    /// una dopo l'altra e senza le conferme di ogni riga. Dopo ogni azione l'elenco si ridisegna e
    /// gli identificativi delle righe ricominciano: la riga si ritrova ogni volta dal record. Una
    /// riga che non c'e' piu' si salta. Finita l'azione la selezione si svuota; con Annulla resta.
    async _azioneSuSelezionati(azione) {
        if (this.azioneReportInCorso()) {
            return;
        }

        const selezionati = Array.isArray(this._selezioneCambiati) ? this._selezioneCambiati.slice() : [];
        const validi = selezionati.filter(record => reportIntegritaAvvio.azioneMultiplaVale(azione, record));
        if (validi.length === 0) {
            messaggioUtente("Code IDX-219 Nessuno dei box selezionati ammette questa azione", "warning", false, 5);
            return;
        }

        const ok = await Modali.confirm(this.testoConfermaSelezionati(azione, validi.length, selezionati.length));
        if (!ok) {
            return;
        }

        let fatti = 0;
        this._azioneReportInCorso = true;
        this._azioneSuSelezionatiInCorso = true;
        try {
            //Segnalazioni L2: le letture delle segnalazioni che ogni box chiede si fanno una volta alla fine.
            await this._conLettureSegnalazioniRinviate(() => this._conEventiFermi(async () => {
                for (const record of validi) {
                    const payloadId = this._payloadIdDelRecord(record);
                    const payload = payloadId != null ? this._getConfrontoPayload(payloadId) : null;
                    if (payload == null) {
                        continue;
                    }
                    try {
                        await this._eseguiAzioneConfronto(azione, payloadId, payload);
                        fatti++;
                    }
                    catch (err) {
                        console.error("Azione " + azione + " sul box selezionato non riuscita:", err);
                    }
                }
            }));
        }
        finally {
            this._azioneSuSelezionatiInCorso = false;
            this._azioneReportInCorso = false;
            this._selezioneCambiati = [];
            this._refreshConfrontoReportUi();
        }
        console.log("Report integrità: " + azione + " su " + fatti + " dei " + validi.length + " box selezionati");
    },

    /// IST-646: la conferma dei pulsanti della selezione, con il numero dei box. Reimpagina dice anche
    /// quanti selezionati restano com'erano perche' non offrono il Fix.
    testoConfermaSelezionati(azione, validi, selezionati) {
        const box = validi === 1 ? "il box selezionato" : "i " + validi + " box selezionati";
        let testo;
        if (azione === "fix") {
            testo = "Reimpaginare " + box + "?";
            const esclusi = selezionati - validi;
            if (esclusi > 0) {
                testo += "<br><span style=\"font-weight:normal;\">" + (esclusi === 1 ? "1 box resta com'era" : esclusi + " box restano com'erano")
                    + ": non ha" + (esclusi === 1 ? "" : "nno") + " segnalazioni da sistemare con il Fix.</span>";
            }
        }
        else if (azione === "resolve") {
            testo = "Risolvere le segnalazioni " + (validi === 1 ? "del box selezionato" : "dei " + validi + " box selezionati") + "?";
        }
        else {
            testo = "Mandare in whitelist " + box + "?";
        }
        return testo;
    },

    async _resolveSegnalazione(payloadId, payload) {
        const ok = await this._confirmReportAction("resolve", "Risolvi questa segnalazione?");
        if (!ok) return;

        const state = this._confrontoReportState;
        if (!state) return;

        const key = this._getReportCategoryFromTipo(payload?.tipo);
        const recordRisolto = payload.record;
        const duplicateInfo = this._getDuplicateInfo(recordRisolto);

        this._lasciaBoxSeguitoDellaRiga(recordRisolto, "risolvi");
        await this._dissolviRiga(payloadId);

        this._removeRecordFromArray(state.report?.[key], recordRisolto);
        //IST-650: il box resta in pagina, la referenza non e' una Nuova. IST-640: fra i Risolti.
        this._mettiFraIRisolti(recordRisolto, reportIntegritaAvvio.COME_RISOLTA.risolvi);
        this._removeConfrontoPayload(payloadId);
        this._saveCurrentReportAndWhitelist();
        this._refreshConfrontoReportUi();

        //IST-646: durante un'azione sui selezionati non si salta da un duplicato all'altro.
        if (duplicateInfo && this._azioneSuSelezionatiInCorso !== true) {
            const altreIstanze = this._getDuplicateActiveRecords(duplicateInfo.key, { includeWhitelist: false });
            if (altreIstanze.length > 0) {
                const vaiAllaProssima = await Modali.confirm("Ci sono altre istanze non risolte di questo box duplicato. Vuoi andare alla prossima?");
                if (vaiAllaProssima) {
                    this._goToNextDuplicate(recordRisolto, key, false);
                }
            }
        }
    },

    async _mandaInWhitelist(payloadId, payload) {
        const state = this._confrontoReportState;
        if (!state) return;

        this._lasciaBoxSeguitoDellaRiga(payload?.record, "whitelist");
        await this._dissolviRiga(payloadId);

        const key = this._getReportCategoryFromTipo(payload?.tipo);
        const recordDaSpostare = payload?.record?._fullReportRecord || payload.record;
        state.whitelist = state.whitelist || this._getEmptyWhitelistIntegrita();
        state.whitelist[key] = state.whitelist[key] || [];

        this._removeRecordFromArray(state.whitelist[key], recordDaSpostare);
        state.whitelist[key].push(this._cloneForReportStorage(recordDaSpostare));

        this._removeConfrontoPayload(payloadId);
        this._saveCurrentReportAndWhitelist();
        this._refreshConfrontoReportUi();
    },

    async _ripristinaDaWhitelist(payloadId, payload) {
        const state = this._confrontoReportState;
        if (!state) return;

        await this._dissolviRiga(payloadId);

        const key = this._getReportCategoryFromTipo(payload?.tipo);
        const recordDaRipristinare = payload?.record?._fullReportRecord || payload.record;
        const recordWhitelistVisibile = payload.record;
        state.report[key] = state.report[key] || [];

        if (!state.report[key].some(item => this._sameReportRecord(item, recordDaRipristinare))) {
            state.report[key].push(this._cloneForReportStorage(recordDaRipristinare));
        }

        this._removeSegnalazioniFromWhitelistRecord(state.whitelist?.[key], recordWhitelistVisibile, key);
        this._removeConfrontoPayload(payloadId);
        this._saveCurrentReportAndWhitelist();
        this._refreshConfrontoReportUi();
    },

    _removeSegnalazioniFromWhitelistRecord(arr, visibleRecord, key) {
        const list = arr || [];
        const targetRecord = visibleRecord?._fullWhitelistRecord || visibleRecord;
        const index = list.findIndex(item => this._sameReportRecord(item, targetRecord));
        if (index < 0) {
            return false;
        }

        if (key === "recordUsciti") {
            list.splice(index, 1);
            return true;
        }

        const visibleKeys = new Set(this._getRecordSegnalazioni(visibleRecord, key).map(item => item.key));
        const target = list[index];
        const differenze = Array.isArray(target?.preAnalisi?.differenze) ? target.preAnalisi.differenze : [];
        target.preAnalisi = target.preAnalisi || {};
        target.preAnalisi.differenze = differenze.filter(diff => !visibleKeys.has(this._getSegnalazioneKey(diff)));

        if (target.preAnalisi.differenze.length === 0) {
            list.splice(index, 1);
        }

        return true;
    },

    _findElemento(payload, ricerca = null) {
        const record = payload?.record;
        const box = this._resolveBoxFromRecord(record, ricerca);

        if (!box) {
            messaggioUtente("Impossibile trovare l'elemento nel documento il riferimento potrebbe essere stato perso", "warning", false, 5);
            console.warn("Elemento non trovato");
            return null;
        }

        try {
            if (box.parentPage) {
                app.activeWindow.activePage = box.parentPage;
            }
            app.selection = [box];
        } catch (err) {
            console.error("Errore selezione:", err);
        }

        return box;
    },

    /// ricerca, se c'e', dice come si e' trovato il box: via "id" o "codiceGruppo", e scartato
    /// l'id del box trovato per id ma di un'altra riga.
    _resolveBoxFromRecord(record, ricerca = null) {
        const esito = ricerca || {};
        const isDuplicato = !!this._getDuplicateInfo(record);
        let boxById = this._resolveBoxByInddId(record);

        //IST-647: l'id che la riga ricorda puo' essere rimasto quello di un altro box (i box si rifanno
        //e cambiano id). Un box per id con il dna di un'altra riga non e' il suo: si cerca per codice
        //gruppo, e il Trova non porta mai sul box di un'altra referenza.
        if (boxById && this._boxDiUnAltraRiga(boxById, record)) {
            try {
                esito.scartato = boxById.id;
            }
            catch (err) {
                esito.scartato = "?";
            }
            boxById = null;
        }

        if (boxById) {
            esito.via = "id";
            return boxById;
        }

        if (isDuplicato && esito.scartato == null) {
            messaggioUtente("Il riferimento InDesign dell'istanza duplicata non è più valido. La ricerca proverà a selezionare la prima istanza trovata per codice gruppo.", "warning", false, 5, false, true);
        }

        const box = this._resolveBoxByCodiceGruppo(record);
        esito.via = box != null ? "codiceGruppo" : null;
        return box;
    },

    /// IST-647: se il box ha il dna di un'altra riga del report (reportIntegritaAvvio.boxDiUnAltraRiga).
    /// Senza dna leggibile non si scarta.
    _boxDiUnAltraRiga(box, record) {
        let dna = null;
        try {
            dna = Utility.getDnaOfBox(box);
        }
        catch (err) {
            dna = null;
        }
        if (dna == null) {
            return false;
        }
        return reportIntegritaAvvio.boxDiUnAltraRiga(
            { codiceGruppo: dna.codice_gruppo, idRec: dna.idRec, idLavRec: DnaBox.idLavRecDi(dna) },
            { codiceGruppo: this._getRecordCodiceGruppo(record), idRec: this._getRecordIdRec(record), idLavRec: this._idLavRecDelRecord(record) });
    },

    _resolveBoxByInddId(record) {
        const refId = this._getRecordInddId(record);
        if (refId == null) {
            return null;
        }

        const pagina = record?.numeroPagina ?? record?.elementoMappa?.pagina ?? record?.elementoMappa?.numeroPagina ?? null;
        return this._findBoxByInddId(refId, pagina);
    },

    _getRecordInddId(record) {
        const refId = record?.duplicateInfo?.refId
            ?? record?.elementoMappa?.duplicateInfo?.refId
            ?? record?.inddId
            ?? record?.refId
            ?? record?.elementoMappa?.refId
            ?? null;

        if (refId == null || refId === "") {
            return null;
        }

        const parsed = Number(refId);
        return Number.isNaN(parsed) ? refId : parsed;
    },

    _findBoxByInddId(refId, pageName = null) {
        const matchesId = (item) => {
            try {
                return item && item.isValid && item.id === refId;
            } catch (e) {
                return false;
            }
        };

        const page = this._getDocumentPageByName(pageName);
        const boxInPage = this._findItemInCollection(page?.allPageItems, matchesId);
        if (boxInPage) {
            return boxInPage;
        }

        try {
            return this._findItemInCollection(app.activeDocument?.allPageItems, matchesId);
        } catch (err) {
            console.error("Errore ricerca box per id InDesign:", err);
            return null;
        }
    },

    _resolveBoxByCodiceGruppo(record) {
        const codiceGruppo = this._getRecordCodiceGruppo(record);
        if (!codiceGruppo) {
            return null;
        }

        const idRec = this._getRecordIdRec(record);
        const pagina = record?.numeroPagina ?? record?.elementoMappa?.pagina ?? record?.elementoMappa?.numeroPagina ?? null;

        //TASK-22d7fad2: il box di una riga e' quello col suo idLavRec: l'originale non e' il derivato.
        const idLavRec = this._idLavRecDelRecord(record);

        const boxInPage = this._findBoxByCodiceGruppoInPage(codiceGruppo, idRec, pagina, idLavRec);
        if (boxInPage) {
            return boxInPage;
        }

        return this._findBoxByCodiceGruppoInDocument(codiceGruppo, idRec, idLavRec);
    },

    _getRecordCodiceGruppo(record) {
        return String(record?.codiceGruppo
            || record?.elementoMappa?.codiceGruppo
            || record?.schedaRef?.records?.[0]?.recordInTracciato?.["Scatto.CodiceGruppo"]
            || "").trim();
    },

    _getRecordIdRec(record) {
        const idRec = record?.elementoMappa?.idRec
            ?? record?.schedaRef?.records?.[0]?.recordInTracciato?.idRec
            ?? record?.schedaRef?.records?.[0]?.recordInTracciato?.IdRec
            ?? null;

        if (idRec == null || idRec === "" || isNaN(parseInt(idRec))) {
            return null;
        }

        return parseInt(idRec);
    },

    _findBoxByCodiceGruppoInPage(codiceGruppo, idRec, pageName, idLavRec = 0) {
        const page = this._getDocumentPageByName(pageName);
        if (!page) {
            return null;
        }

        return this._findBoxByCodiceGruppoInGroups(page.groups, codiceGruppo, idRec, idLavRec);
    },

    _findBoxByCodiceGruppoInDocument(codiceGruppo, idRec, idLavRec = 0) {
        try {
            const doc = app.activeDocument;
            for (let i = 0; i < doc.pages.length; i++) {
                const page = doc.pages.item(i);
                const box = this._findBoxByCodiceGruppoInGroups(page.groups, codiceGruppo, idRec, idLavRec);
                if (box) {
                    return box;
                }
            }
        } catch (err) {
            console.error("Errore ricerca box per codice gruppo:", err);
        }

        return null;
    },

    _findBoxByCodiceGruppoInGroups(groups, codiceGruppo, idRec, idLavRec = 0) {
        return this._findItemInCollection(groups, (group) => {
            try {
                if (!group || !group.isValid) {
                    return false;
                }

                const dna = Utility.getDnaOfBox(group);
                if (!dna || String(dna.codice_gruppo || "").trim() !== codiceGruppo) {
                    return false;
                }

                if (DnaBox.idLavRecDi(dna) !== DnaBox.idValido(idLavRec)) {
                    return false;
                }

                if (idRec != null) {
                    const dnaIdRec = dna.idRec != null && dna.idRec !== "" && !isNaN(parseInt(dna.idRec)) ? parseInt(dna.idRec) : null;
                    if (dnaIdRec != null && dnaIdRec !== idRec) {
                        return false;
                    }
                }

                return true;
            } catch (err) {
                return false;
            }
        });
    },

    _getDocumentPageByName(pageName) {
        if (pageName == null || pageName === "") {
            return null;
        }

        try {
            const page = app.activeDocument.pages.itemByName(String(pageName));
            return page && page.isValid ? page : null;
        } catch (err) {
            return null;
        }
    },

    _findItemInCollection(collection, predicate) {
        if (!collection) {
            return null;
        }

        try {
            const length = collection.length;
            for (let i = 0; i < length; i++) {
                const item = typeof collection.item === "function" ? collection.item(i) : collection[i];
                if (predicate(item)) {
                    return item;
                }
            }
        } catch (err) {
            console.error("Errore scansione collezione InDesign:", err);
        }

        return null;
    },

    async _deleteElemento(payloadId, payload) {
        const record = payload?.record;
        const box = this._resolveBoxFromRecord(record);

        if (!box) {
            console.warn("Riferimento box mancante, impossibile eliminare");
            return;
        }

        try {
            if (!box.isValid) {
                console.warn("Il riferimento al box non è più valido");
                return;
            }

            this._lasciaBoxSeguitoDellaRiga(record, "elimina");
            box.remove();

            await this._dissolviRiga(payloadId);

            const key = this._getReportCategoryFromTipo(payload?.tipo);
            this._removeRecordFromArray(this._confrontoReportState?.report?.[key], record);
            this._removeConfrontoPayload(payloadId);
            this._saveCurrentReportAndWhitelist();
            this._refreshConfrontoReportUi();

        } catch (err) {
            console.error("Errore durante eliminazione box:", err);
        }
    },

    //I20-981: l'eliminazione di tutti i box usciti, che prima era un pulsante con dietro un
    //TODO. Toglie dal documento gli stessi box che il singolo "Elimina" toglie uno per uno:
    //una conferma sola all'inizio, con scritto quanti sono, e un solo rinfresco alla fine.
    //Un box gia' sparito dal documento non e' un errore: e' il caso di chi ha fatto pulizia a
    //mano prima di aprire il report, e nel riepilogo si conta a parte.
    async _eliminaTuttiUsciti(records) {
        const elenco = Array.isArray(records) ? records.slice() : [];

        if (elenco.length === 0) {
            messaggioUtente("Nessun elemento da eliminare", "warning", false, 3);
            return;
        }

        const ok = await this._confirmReportAction(
            "massive",
            "Eliminare dal documento " + elenco.length + " box segnalati come usciti dal tracciato? L'operazione non si annulla.");

        if (!ok) {
            return;
        }

        let eliminati = 0;
        let nonTrovati = 0;
        let errori = 0;

        for (let i = 0; i < elenco.length; i++) {
            const record = elenco[i];

            try {
                const box = this._resolveBoxFromRecord(record);

                if (!box || !box.isValid) {
                    nonTrovati++;
                    continue;
                }

                box.remove();
                this._removeRecordFromArray(this._confrontoReportState?.report?.recordUsciti, record);
                eliminati++;
            }
            catch (err) {
                console.error("Errore durante l'eliminazione massiva del box:", err);
                errori++;
            }
        }

        this._saveCurrentReportAndWhitelist();
        this._refreshConfrontoReportUi();

        let riepilogo = "Eliminati " + eliminati + " box su " + elenco.length;
        if (nonTrovati > 0) {
            riepilogo += ", " + nonTrovati + " non piu' in pagina";
        }
        if (errori > 0) {
            riepilogo += ", " + errori + " con errori (vedi console)";
        }

        messaggioUtente("Code CNF-023: " + riepilogo, errori > 0 ? "warning" : "success", false, 8);
    },

    /// Il Fix di una riga: rifa' il box dal dato. I20-1124: e' un Reimpagina a tutti gli effetti.
    /// Il box nuovo si ritrova su InPagina per codice gruppo e idRec, perche' il valore restituito
    /// dall'impaginazione puo' essere un box che il confronto ha gia' rimosso; poi lo si rianalizza
    /// come alla chiusura della scheda, e la riga resta finche' ha qualcosa da dire: a volte il
    /// problema sopravvive alla reimpaginazione, ed e' un sintomo di agenzia o di meccanica che
    /// si deve vedere. La versione precedente entra subito fra i box da eliminare, col contrassegno
    /// Clone, e il csv si riscrive.
    /// IST-670: il box si rifa' come Reimpagina box della scheda ref (schedaRef.rifaiBox): impaginato da
    /// capo con le regole del CssFramework, evita traccia compresa, e il box di prima da parte su
    /// cloneVecchioImpaginato. Prima passava da impaginazioneSingoloIndd col confronto, che con la stessa
    /// etichetta copiava solo i testi nel duplicato del box vecchio e ne teneva le posizioni.
    async _fixElemento(payloadId, payload) {
        const ok = await this._confirmReportAction("fixSingle", "Procedere con il fix di questa segnalazione?");
        if (!ok) return;

        const record = payload?.record;
        //IST-647: il Fix rifa' il box e ricontrolla la riga da se'.
        this._lasciaBoxSeguitoDellaRiga(record, "fix");
        const schedaRecords = record?.schedaRef?.records;
        const numeroPagina = record?.numeroPagina;
        const elementoPaginaMappa = record?.elementoPaginaMappa;

        if (!schedaRecords) {
            console.warn("Fix impossibile: schedaRef.records mancante");
            return;
        }

        if (numeroPagina == null) {
            console.warn("Fix impossibile: numeroPagina mancante");
            return;
        }

        if (!elementoPaginaMappa) {
            console.warn("Fix impossibile: elementoPaginaMappa mancante");
            return;
        }

        try {
            //IST-670: il box di prima, quello della riga; se la riga non lo ha, quello della mappa della pagina.
            const elementoDelBox = record?.elementoMappa != null ? record.elementoMappa
                : elementoPaginaMappa.find(el => el.codiceGruppo == record?.codiceGruppo);
            const boxPrecedente = ReportIntegrita.boxDellElementoMappa(elementoDelBox);
            if (boxPrecedente == null || !boxPrecedente.isValid) {
                messaggioUtente("Code CNF-99 Reimpagina box: il box di " + (record?.codiceGruppo || "questa riga") +
                    " non e' stato trovato nel documento.", "error", false, 6);
                return;
            }

            var box = await schedaRef.rifaiBox(schedaRecords, boxPrecedente);

            rimuoviSimboli();

            if (box == null) {
                console.log("Fix non eseguito", payload);
                return;
            }

            const codiceGruppo = record?.codiceGruppo;
            //TASK-17651a1c: un box copiato da un'altra lista si rifa' col record di questa, quindi
            //il box nuovo ha l'idRec della lista; la versione precedente tiene nel DNA quello di
            //prima, e con quello si cerca.
            const idRecDelBox = record?.elementoMappa?.idRec != null ? record.elementoMappa.idRec : null;
            const idRec = record?.idRecDallaLista != null ? record.idRecDallaLista : idRecDelBox;

            let boxNuovo = VersionePrecedente.boxInPaginaPer(docInLavorazione, codiceGruppo, idRec, Utility.getDnaOfBox, this._idLavRecDelRecord(record));
            if (boxNuovo == null && box.boxAggiunto != null && box.boxAggiunto.isValid) {
                boxNuovo = box.boxAggiunto;
            }

            if (boxNuovo == null) {
                //Senza un box da rianalizzare la riga esce dal report, com'era prima.
                await this._dissolviRiga(payloadId);
                const key = this._getReportCategoryFromTipo(payload?.tipo);
                this._removeRecordFromArray(this._confrontoReportState?.report?.[key], record);
                //IST-650: il box e' stato rifatto, quindi e' in pagina: la referenza non e' una Nuova.
                //IST-640: fra i Risolti.
                this._mettiFraIRisolti(record, reportIntegritaAvvio.COME_RISOLTA.fix);
                this._removeConfrontoPayload(payloadId);
            }
            else {
                //Da qui in poi la riga e' quella del box nuovo, con l'idRec della lista.
                if (record.idRecDallaLista != null && record.elementoMappa != null) {
                    record.elementoMappa.idRec = record.idRecDallaLista;
                    delete record.idRecDallaLista;
                }

                const piano = await this._ricontrollaReferenzaDopoScheda({ record, box: boxNuovo, codiceGruppo, idRec, payloadId, come: reportIntegritaAvvio.COME_RISOLTA.fix });
                if (piano != null) {
                    await this._applicaPianoRicontrollo(piano);
                }
                else {
                    this._aggiornaRiferimentiBox(record, boxNuovo);
                }
            }

            this._aggiungiVersionePrecedenteTenuta(codiceGruppo, idRecDelBox, this._idLavRecDelRecord(record));
            this._saveCurrentReportAndWhitelist();
            this._refreshConfrontoReportUi();
            await this._riscriviCsvDelReport();

            //Il box nuovo resta selezionato, come dopo ogni reimpaginazione.
            Utility.selezionaBox(boxNuovo);

            //Segnalazioni L2: rifaiBox aggiorna solo l'icona della pagina del box (IST-670): la schermata, se
            //aperta, e l'icona si rileggono qui per la pagina di prima e quella del box nuovo.
            this._aggiornaSchermataDopoIlReport([numeroPagina].concat(this._paginaDelBox(boxNuovo)));

            console.log("Fix completato", payload);

        } catch (err) {
            console.error("Errore durante il fix:", err);
            //IST-670: rifaiBox spiega da se' perche' non ha rifatto il box (pagina, lista non allineata).
            messaggioUtente("Code CNF-99 Reimpagina box non riuscito: " + (err && err.message ? err.message : err), "error", false, 6);
        }
    },

    /* ---------- I20-1124: le versioni precedenti dei box nel report ---------- */

    /// Le versioni precedenti entrano nel report alla sua nascita: i cloni fra i box da eliminare,
    /// le versioni senza box in pagina fra i modificati (reportIntegritaAvvio decide).
    aggiungiVersioniPrecedenti(reportObj, versioniPrecedenti, mappa) {
        if (reportObj == null || versioniPrecedenti == null) {
            return;
        }
        const classificate = reportIntegritaAvvio.classificaVersioniPrecedenti(versioniPrecedenti, mappa);
        classificate.daEliminare.forEach(voce => reportObj.recordUsciti.push(reportIntegritaAvvio.recordVersionePrecedente(voce, true)));
        classificate.daRiportare.forEach(voce => reportObj.recordCambiati.push(reportIntegritaAvvio.recordVersionePrecedente(voce, false)));
    },

    /// "Torna in pagina" su una versione precedente senza box in pagina: il box torna su InPagina,
    /// opaco, dov'era. Sul server non si registra niente; se la referenza non risulta impaginata
    /// (getSchedaRef con errorCode 8) la si ricollega in automatico. Poi il box si rianalizza come
    /// alla chiusura della scheda e la riga va nella categoria che le spetta, senza rifare il
    /// report; il csv si riscrive nello stesso file.
    async _tornaInPaginaVersionePrecedente(payloadId, payload) {
        const record = payload?.record;
        const box = this._resolveBoxFromRecord(record);

        if (box == null || !box.isValid) {
            messaggioUtente("Code CNF-91 La versione precedente non si trova piu' nel documento", "warning", false, 5);
            return;
        }

        try {
            VersionePrecedente.riportaInPagina(box, docInLavorazione);
        }
        catch (err) {
            console.error("Code CNF-92 Torna in pagina non riuscito:", err);
            messaggioUtente("Code CNF-92 Torna in pagina non riuscito: " + (err && err.message ? err.message : err), "error", false, 6);
            return;
        }

        record.versionePrecedente = false;
        if (record.elementoMappa != null) {
            record.elementoMappa.versionePrecedente = false;
        }

        const dna = Utility.getDnaOfBox(box);
        const codiceGruppo = dna != null ? dna.codice_gruppo : record?.codiceGruppo;
        const idRec = dna != null ? dna.idRec : (record?.elementoMappa?.idRec != null ? record.elementoMappa.idRec : null);

        const lettura = await this._leggiSchedaRefConStato(codiceGruppo, idRec, dna != null ? DnaBox.idLavRecDi(dna) : this._idLavRecDelRecord(record));
        if (lettura.nonImpaginata) {
            const esito = await this._ricollegaDalReport(box);
            (esito.messaggi || []).forEach(m => messaggioUtente(m.testo, m.tipo, false, 5));
            if (esito.esito !== "ricollegato") {
                messaggioUtente("Code CNF-93 Box riportato in pagina ma non ricollegato: " + (esito.messaggio || esito.esito), "warning", false, 8);
                this._aggiornaRiferimentiBox(record, box);
                this._saveCurrentReportAndWhitelist();
                this._refreshConfrontoReportUi();
                await this._riscriviCsvDelReport();
                return;
            }
        }

        const piano = await this._ricontrollaReferenzaDopoScheda({ record, box, codiceGruppo, idRec, payloadId, come: reportIntegritaAvvio.COME_RISOLTA.tornaInPagina });
        if (piano != null) {
            await this._applicaPianoRicontrollo(piano);
        }
        else {
            this._aggiornaRiferimentiBox(record, box);
            this._saveCurrentReportAndWhitelist();
            this._refreshConfrontoReportUi();
        }

        await this._riscriviCsvDelReport();
    },

    /// La scheda riletta dal server, distinguendo la referenza che il server non considera
    /// impaginata (errorCode 8): e' il caso in cui va ricollegata.
    _leggiSchedaRefConStato(codiceGruppo, idRec, idLavRec = 0) {
        return new Promise(resolve => {
            let risposto = false;

            const rispondi = (valore) => {
                if (risposto) {
                    return;
                }
                risposto = true;
                resolve(valore);
            };

            setTimeout(() => rispondi({ records: null, nonImpaginata: false }), this.ATTESA_MASSIMA_RILETTURA_SCHEDA);

            try {
                schedaRef.getSchedaRef(codiceGruppo, (errore, risultato) => {
                    if (errore == null && risultato != null && risultato.errorCode == 8) {
                        rispondi({ records: null, nonImpaginata: true });
                        return;
                    }
                    if (errore != null || risultato == null || (risultato.error != null && risultato.error !== "")) {
                        console.error("Rilettura della scheda non riuscita:", errore || risultato?.error);
                        rispondi({ records: null, nonImpaginata: false });
                        return;
                    }
                    rispondi({ records: risultato.records || null, nonImpaginata: false });
                }, idRec, true, idLavRec);
            }
            catch (err) {
                console.error("Rilettura della scheda non partita:", err);
                rispondi({ records: null, nonImpaginata: false });
            }
        });
    },

    //Il ricollegamento passa dal server: oltre questa attesa si lascia perdere e lo si dice.
    ATTESA_MASSIMA_RICOLLEGAMENTO: 30000,

    /// Il ricollegamento di un box come lo attende il report: l'esito della scheda, o il timeout.
    async _ricollegaDalReport(box) {
        const attesa = new Promise(resolve => setTimeout(() => resolve({
            esito: "errore",
            messaggio: "Code CNF-94 Ricollegamento senza risposta dal server",
            messaggi: []
        }), this.ATTESA_MASSIMA_RICOLLEGAMENTO));
        return Promise.race([schedaRef.ricollegaBoxImpaginatoAttendendo(box), attesa]);
    },

    /// Dopo un Fix, la versione precedente che il confronto ha tenuto sul suo livello entra subito
    /// fra i box da eliminare, col contrassegno Clone: il report resta fedele al documento.
    _aggiungiVersionePrecedenteTenuta(codiceGruppo, idRec, idLavRec = 0) {
        const state = this._confrontoReportState;
        if (state == null || state.report == null) {
            return false;
        }
        const clone = VersionePrecedente.versionePrecedenteDi(docInLavorazione, codiceGruppo, idRec, Utility.getDnaOfBox, idLavRec);
        if (clone == null) {
            return false;
        }
        state.report.recordUsciti = state.report.recordUsciti || [];
        if (state.report.recordUsciti.some(r => r?.versionePrecedente === true && r.inddId === clone.id)) {
            return false;
        }
        const dna = Utility.getDnaOfBox(clone);
        const pagina = clone.parentPage != null ? String(clone.parentPage.name) : "";
        const elemento = {
            ref: clone,
            refId: clone.id,
            codice: dna != null ? dna.codice : null,
            codiceGruppo: codiceGruppo,
            idRec: idRec,
            idLavRec: DnaBox.idValido(idLavRec),
            bounds: clone.geometricBounds,
            pagina: pagina,
            paginaAttuale: pagina,
            versionePrecedente: true,
            match: false,
            foto: [],
            stato: 1
        };
        state.report.recordUsciti.push(reportIntegritaAvvio.recordVersionePrecedente({ elemento, pagina, elementiPagina: [elemento] }, true));
        return true;
    },

    /* ---------- IST-640: i box sistemati fuori dal report ---------- */

    /// IST-640: la scheda ref ha rifatto dei box dalla pagina (Reimpagina, azioni sul box, da un box
    /// solo o dalla selezione multipla). Il Report Integrita' della lavorazione si aggiorna come alla
    /// chiusura della scheda aperta dal report: ogni riga di quei box si ricontrolla, e senza piu'
    /// niente da dire va fra i Risolti; la versione precedente tenuta entra fra i box da eliminare
    /// come Clone. Con il report aperto si ridisegna una volta sola alla fine; chiuso, si aggiorna il
    /// suo file e la whitelist non si tocca. Senza report non succede niente. La scheda aperta dal
    /// report si ricontrolla da se' quando si chiude, e durante un'azione del report ci pensa lui.
    /// come: una chiave di reportIntegritaAvvio.COME_RISOLTA. Torna quante righe si sono aggiornate.
    async boxSistematiFuoriDalReport(boxes, come) {
        if (this.schedaDalReportAperta() || this.azioneReportInCorso()) {
            return 0;
        }
        const daGuardare = this._boxRifattiConDna(boxes);
        if (daGuardare.length === 0) {
            return 0;
        }

        const aperto = this.reportIntegritaAperto() && this._confrontoReportState?.report != null;
        let wrapper = null;
        if (!aperto) {
            wrapper = this.leggiReportIntegritaLocale();
            if (wrapper == null || wrapper.report == null) {
                return 0;
            }
        }

        const testoCome = reportIntegritaAvvio.COME_RISOLTA[come] || come;
        const statoPrima = this._confrontoReportState;
        if (!aperto) {
            //Il ricontrollo lavora sullo stato del report: per un report chiuso se ne fa uno di
            //passaggio dal file, senza whitelist, e alla fine torna quello di prima.
            this._confrontoReportState = {
                report: wrapper.report,
                createdAt: wrapper.createdAt,
                createdAtLabel: wrapper.createdAtLabel,
                uiPrefs: wrapper.uiPrefs || {},
                activeList: "report",
                activeTab: 0,
                whitelist: null
            };
        }

        let aggiornate = 0;
        let cambiato = false;
        this._azioneReportInCorso = true;
        try {
            const lavoro = async () => {
                const abbinati = this._righeDeiBoxRifatti(daGuardare);
                for (let i = 0; i < abbinati.length; i++) {
                    showLoading("Aggiorno il Report Integrità: " + (i + 1) + " di " + abbinati.length);
                    const voce = abbinati[i];
                    let piano = null;
                    try {
                        piano = await this._ricontrollaReferenzaDopoScheda({
                            record: voce.record,
                            box: voce.box,
                            codiceGruppo: voce.dna.codiceGruppo,
                            idRec: voce.dna.idRec,
                            idLavRec: voce.dna.idLavRec,
                            payloadId: aperto ? this._payloadIdDelRecord(voce.record) : null,
                            come: testoCome
                        });
                    }
                    catch (err) {
                        console.error("Code CNF-96 Ricontrollo nel report del box " + voce.dna.codiceGruppo + " non riuscito:", err);
                    }
                    if (piano != null) {
                        piano.applica();
                        aggiornate++;
                        cambiato = true;
                    }
                }
                daGuardare.forEach(voce => {
                    if (this._aggiungiVersionePrecedenteTenuta(voce.dna.codiceGruppo, voce.dna.idRec, voce.dna.idLavRec)) {
                        cambiato = true;
                    }
                });
                if (!cambiato) {
                    return;
                }
                if (aperto) {
                    this._saveCurrentReportAndWhitelist();
                }
                else {
                    this.salvaReportIntegritaLocale(wrapper.report, { createdAt: wrapper.createdAt, uiPrefs: wrapper.uiPrefs || {} });
                }
            };
            if (aperto) {
                await this._conEventiFermi(lavoro);
            }
            else {
                await lavoro();
            }
        }
        catch (err) {
            console.error("Code CNF-97 Report Integrità non aggiornato dopo l'intervento sui box:", err);
        }
        finally {
            hideLoading();
            if (!aperto) {
                this._confrontoReportState = statoPrima;
            }
            this._azioneReportInCorso = false;
        }

        if (cambiato && aperto && this.reportIntegritaAperto()) {
            this._refreshConfrontoReportUi();
            await this._riscriviCsvDelReport();
        }
        console.log("Report integrità: " + aggiornate + " righe ricontrollate dopo l'intervento su " + daGuardare.length + " box" + (aperto ? "" : " (report chiuso)"));
        return aggiornate;
    },

    /// IST-640: i box validi, una volta ciascuno, con il loro dna: { box, dna: { codiceGruppo, idRec,
    /// idLavRec, pagina } }. Un box senza dna leggibile o senza codice gruppo non e' di nessuna riga.
    _boxRifattiConDna(boxes) {
        const visti = new Set();
        const validi = [];
        (Array.isArray(boxes) ? boxes : []).forEach(box => {
            try {
                if (box == null || box.isValid !== true || visti.has(box.id)) {
                    return;
                }
                //Segnalazioni L2: la versione precedente tenuta di un box non e' il box: non e' di nessuna riga.
                if (VersionePrecedente.eVersionePrecedente(box)) {
                    return;
                }
                const dna = Utility.getDnaOfBox(box);
                const codiceGruppo = dna != null ? String(dna.codice_gruppo == null ? "" : dna.codice_gruppo).trim() : "";
                if (codiceGruppo === "") {
                    return;
                }
                visti.add(box.id);
                validi.push({
                    box,
                    dna: {
                        codiceGruppo,
                        idRec: dna.idRec,
                        idLavRec: DnaBox.idLavRecDi(dna),
                        pagina: box.parentPage != null ? String(box.parentPage.name) : ""
                    }
                });
            }
            catch (err) {
                console.error("Box rifatto non letto per il report:", err);
            }
        });
        return validi;
    },

    /// Segnalazioni L2: i dna dei box, da leggere prima di toglierli dalla pagina (boxTolteDalPlugin):
    /// [{ codiceGruppo, idRec, idLavRec, pagina }]. I box senza dna, i non validi e le versioni
    /// precedenti non ci sono. Non lancia.
    dnaDeiBox(boxes) {
        try {
            return this._boxRifattiConDna(boxes).map(voce => voce.dna);
        }
        catch (err) {
            console.error("Dna dei box per il report non letti:", err);
            return [];
        }
    },

    /// Segnalazioni L2: il Plugin ha tolto dei box dalla pagina fuori dal report: Elimina dal pannello o
    /// dal tracciato, svuota pagina o menabo', uscita dal volantino, Raggruppa e Sgruppa. voci sono i
    /// dna dei box letti prima di toglierli (dnaDeiBox). Ogni box trova la sua riga come un box rifatto.
    /// Con come null la riga esce dal report: la referenza e' ancora da impaginare, e torna fra i Nuovi
    /// se e' primaria nella lista e nessun'altra riga ha il suo codice gruppo (IST-650: i Nuovi si
    /// calcolano per differenza). Con come, una chiave di reportIntegritaAvvio.COME_RISOLTA, la riga che
    /// era da sistemare (Cambiati, Con errori, Usciti) va fra i Risolti; una Giusta o gia' Risolta resta
    /// dov'e'. In entrambi i casi la referenza non torna fra i Nuovi. Report aperto o chiuso, come
    /// boxSistematiFuoriDalReport, e tace negli stessi casi. Nessuna lettura del server: le righe si
    /// spostano soltanto. Torna quante righe ha cambiato.
    async boxTolteDalPlugin(voci, come = null) {
        if (this.schedaDalReportAperta() || this.azioneReportInCorso()) {
            return 0;
        }
        const daGuardare = (Array.isArray(voci) ? voci : [])
            .filter(dna => dna != null && String(dna.codiceGruppo == null ? "" : dna.codiceGruppo).trim() !== "")
            .map(dna => ({ box: null, dna }));
        if (daGuardare.length === 0) {
            return 0;
        }

        const aperto = this.reportIntegritaAperto() && this._confrontoReportState?.report != null;
        let wrapper = null;
        if (!aperto) {
            wrapper = this.leggiReportIntegritaLocale();
            if (wrapper == null || wrapper.report == null) {
                return 0;
            }
        }

        const testoCome = come == null ? null : (reportIntegritaAvvio.COME_RISOLTA[come] || come);
        const statoPrima = this._confrontoReportState;
        if (!aperto) {
            this._confrontoReportState = {
                report: wrapper.report,
                createdAt: wrapper.createdAt,
                createdAtLabel: wrapper.createdAtLabel,
                uiPrefs: wrapper.uiPrefs || {},
                activeList: "report",
                activeTab: 0,
                whitelist: null
            };
        }

        let cambiate = 0;
        this._azioneReportInCorso = true;
        try {
            this._righeDeiBoxRifatti(daGuardare).forEach(voce => {
                if (testoCome == null) {
                    this._rimuoviRecordDalReport(voce.record);
                    cambiate++;
                    return;
                }
                const categoria = this._categoriaDelRecord(voce.record);
                if (reportIntegritaAvvio.CATEGORIE_DA_SISTEMARE.indexOf(categoria) >= 0) {
                    this._mettiFraIRisolti(voce.record, testoCome);
                    cambiate++;
                }
            });
            if (cambiate > 0) {
                if (aperto) {
                    this._saveCurrentReportAndWhitelist();
                }
                else {
                    this.salvaReportIntegritaLocale(wrapper.report, { createdAt: wrapper.createdAt, uiPrefs: wrapper.uiPrefs || {} });
                }
            }
        }
        catch (err) {
            console.error("Code CNF-98 Report Integrità non aggiornato dopo i box tolti:", err);
        }
        finally {
            if (!aperto) {
                this._confrontoReportState = statoPrima;
            }
            this._azioneReportInCorso = false;
        }

        if (cambiate > 0 && aperto && this.reportIntegritaAperto()) {
            this._refreshConfrontoReportUi();
            await this._riscriviCsvDelReport();
        }
        console.log("Report integrità: " + cambiate + " righe " + (testoCome == null ? "tolte" : "fra i Risolti (" + testoCome + ")")
            + " per " + daGuardare.length + " box tolti" + (aperto ? "" : " (report chiuso)"));
        return cambiate;
    },

    /// IST-640: per ogni box rifatto la sua riga del report (reportIntegritaAvvio.rigaDelBoxRifatto),
    /// una riga per box: i box di un duplicato vanno ciascuno sulla sua. [{ record, box, dna }].
    _righeDeiBoxRifatti(daGuardare) {
        const report = this._confrontoReportState?.report;
        if (report == null) {
            return [];
        }
        const righe = [];
        //IST-683: anche i Nuovi impaginati dal report, perche' Elimina e Reimpagina li ritrovino.
        ["recordCambiati", "recordConErrori", "recordUsciti", "recordRisolti", "recordGiusti", "recordNuoviRisolti"].forEach(chiave => {
            (Array.isArray(report[chiave]) ? report[chiave] : []).forEach(record => righe.push({
                record,
                codiceGruppo: this._getRecordCodiceGruppo(record),
                idRec: this._getRecordIdRec(record),
                idLavRec: this._idLavRecDelRecord(record),
                pagina: String(record?.numeroPagina ?? record?.elementoMappa?.pagina ?? ""),
                versionePrecedente: record?.versionePrecedente === true
            }));
        });

        const usate = new Set();
        const abbinati = [];
        daGuardare.forEach(voce => {
            const record = reportIntegritaAvvio.rigaDelBoxRifatto(righe.filter(riga => !usate.has(riga.record)), voce.dna);
            if (record != null) {
                usate.add(record);
                abbinati.push({ record, box: voce.box, dna: voce.dna });
            }
        });
        return abbinati;
    },

    /// Il csv del report riscritto nello stesso file, dallo stato corrente. I20-981 vuole un file
    /// per report: non se ne crea un altro, si aggiorna quello.
    async _riscriviCsvDelReport() {
        const percorso = this._csvDelReportCorrente;
        const report = this._confrontoReportState?.report;
        if (!percorso || report == null) {
            return null;
        }
        try {
            const taglio = percorso.lastIndexOf("/");
            const cartella = percorso.substring(0, taglio + 1);
            const nomeFile = percorso.substring(taglio + 1);
            const testo = this._buildReportConfrontoCsv(report);
            await this._scriviTestoUtf8(cartella, nomeFile, testo);
            return percorso;
        }
        catch (err) {
            console.error("Csv del report non riscritto:", err);
            return null;
        }
    },

    _storeConfrontoPayload(payload) {
        const id = `confronto_${++this._confrontoReportCounter}`;
        this._confrontoReportStore.set(id, payload);
        return id;
    },

    _removeConfrontoPayload(payloadId) {
        if (!this._confrontoReportStore) return;
        this._confrontoReportStore.delete(payloadId);
    },

    _getConfrontoPayload(id) {
        if (!this._confrontoReportStore) return null;
        return this._confrontoReportStore.get(id) || null;
    },

    _groupByPage(records) {
        const map = new Map();

        (records || []).forEach(item => {
            const page = String(item?.numeroPagina ?? item?.elementoMappa?.pagina ?? "?");
            if (!map.has(page)) {
                map.set(page, []);
            }
            map.get(page).push(item);
        });

        return [...map.entries()]
            .sort((a, b) => {
                const na = parseInt(a[0], 10);
                const nb = parseInt(b[0], 10);
                if (Number.isNaN(na) || Number.isNaN(nb)) {
                    return String(a[0]).localeCompare(String(b[0]));
                }
                return na - nb;
            })
            .map(([page, items]) => ({ page, items }));
    },

    //I20-981 (Lotto 4a): la sezione Confronti, nella modalita' che si apre per prima.
    //Confronta la lista con se stessa: per i campi che l'agenzia tiene d'occhio, mostra cosa
    //aveva la referenza prima e cosa ha adesso. Evidenzia e basta, non propone correzioni: a
    //decidere se la referenza va spostata di pagina e' l'operatore.
    //I20-991: le label che l'agenzia ha dichiarato illeggibili per chi lavora, con il nome
    //da mostrare al loro posto. Chi non dichiara nulla vede le label come sempre.
    traduzioniLabelSegnalazioni() {
        try {
            const traduzioni = pluginMiddleware.getCampo("traduzioniLabelSegnalazioni");
            return Array.isArray(traduzioni) ? traduzioni : [];
        }
        catch (err) {
            console.error("Traduzioni delle label non disponibili:", err);
            return [];
        }
    },

    //Il nome della label come va letto: la regola sta in reportIntegritaAvvio, qui si porta
    //solo il dato dell'agenzia. Pubblico perche' lo usa anche il popup della pre analisi
    //all'apertura della scheda ref, che di suo non legge il SourceCustomPlugin.
    etichettaSegnalazione(label) {
        return reportIntegritaAvvio.etichettaSegnalazione(label, this.traduzioniLabelSegnalazioni());
    },

    campiOsservatiConfronto() {
        try {
            const campi = pluginMiddleware.getCampo("campiOsservatiConfronto");
            return Array.isArray(campi) ? campi : [];
        }
        catch (err) {
            console.error("Campi osservati per il confronto non disponibili:", err);
            return [];
        }
    },

    _calcolaConfronti() {
        const campi = this.campiOsservatiConfronto();

        if (campi.length === 0) {
            return { campi: campi, voci: [] };
        }

        return {
            campi: campi,
            voci: reportConfronti.confrontoConSeStessa(this._recordsListaKit(), campi)
        };
    },

    //I20-981 (Lotto 4b): il confronto con un'altra lista della stessa promo. La lista si
    //sceglie fra le lavorazioni sorelle, chieste al server, o si apre da un json locale; resta
    //in memoria per la sessione del plugin. Il confronto vero sta in reportConfronti.js, il
    //csv in reportConfrontoCsv.js: qui c'e' solo la scheda, con i suoi filtri.
    _listaConfronto: null,

    _lavorazioniSorelle: null,

    _filtroConfronto: null,

    _vociConfrontoListe: null,

    filtroConfrontoCorrente() {
        if (this._filtroConfronto == null) {
            this._filtroConfronto = {
                presenza: reportConfronti.FILTRO_PRESENZA.tutte,
                canali: { osservato: true, compilato: true },
                campi: null
            };
        }
        return this._filtroConfronto;
    },

    /// Le voci del confronto, complete: e' il filtro a decidere cosa si vede.
    _calcolaConfrontoAltraLista() {
        if (this._listaConfronto == null) {
            return [];
        }

        try {
            return reportConfronti.confrontoConAltraLista(
                this._recordsListaKit(),
                this._listaConfronto.records,
                this.campiOsservatiConfronto());
        }
        catch (err) {
            console.error("Confronto con l'altra lista non calcolato:", err);
            return [];
        }
    },

    _vociConfrontoFiltrate() {
        return reportConfronti.filtraVociConfronto(this._vociConfrontoListe || [], this.filtroConfrontoCorrente());
    },

    _descriviListaConfronto(lista) {
        return reportConfrontoCsv.descriviLista(lista);
    },

    _identitaListaCorrente() {
        return Object.assign({
            titolo: this._titoloKitPerCsv(),
            idKit: typeof idKitLavorazione !== "undefined" ? idKitLavorazione : ""
        }, reportConfronti.identitaTracciato(this._recordsListaKit()));
    },

    /// Le lavorazioni della stessa promo, chieste al server una volta per sessione.
    async _lavorazioniDellaPromo() {
        if (this._lavorazioniSorelle != null) {
            return this._lavorazioniSorelle;
        }

        try {
            const risposta = await ficoProcess.requestFicoData("Menabo/getLavorazioniDellaPromo/" + idKitLavorazione);
            if (risposta != null && risposta.esito === true && Array.isArray(risposta.lavorazioni)) {
                this._lavorazioniSorelle = risposta;
                return risposta;
            }
            console.warn("Elenco delle lavorazioni della promo non disponibile:", risposta?.error);
            return null;
        }
        catch (err) {
            console.error("Elenco delle lavorazioni della promo non letto:", err);
            return null;
        }
    },

    async _scaricaListaConfrontoScelta() {
        const ui = this._confrontoListeUi;
        const id = ui != null && ui.pickerLavorazioni != null ? String(ui.pickerLavorazioni.value || "") : "";

        if (id === "") {
            messaggioUtente("Scegli prima una lavorazione della promo", "warning", false, 4);
            return;
        }

        const sorelle = this._lavorazioniSorelle;
        const scelta = sorelle != null ? sorelle.lavorazioni.find(l => String(l.id) === id) : null;
        const titolo = scelta != null ? scelta.titolo : "Lavorazione " + id;

        //Il download puo' pesare: lo si dice, e si mostra il caricamento finche' dura.
        messaggioUtente("Scarico la lista di \"" + titolo + "\": puo' richiedere qualche secondo", "warning", false, 6);
        showLoading("Scaricamento lista di confronto...");

        try {
            const lista = await ficoProcess.requestFicoData(
                "Menabo/getListaTracciatoNew2/" + id + "/" + (typeof noCache !== "undefined" ? noCache : true));
            const records = reportConfronti.recordsDellaLista(lista);

            if (records == null || (lista != null && lista.esito === false)) {
                messaggioUtente("Code CNF-80 La lista della lavorazione " + id + " non e' arrivata: " + (lista?.error || "risposta non valida"), "error", false, 8);
                return;
            }

            this._impostaListaConfronto({ origine: "scaricata", idKit: Number(id), titolo, records });
        }
        catch (err) {
            console.error("Lista di confronto non scaricata:", err);
            messaggioUtente("Code CNF-81 Lista di confronto non scaricata: " + (err?.message || err), "error", false, 8);
        }
        finally {
            hideLoading();
        }
    },

    async _apriListaConfrontoLocale() {
        try {
            const file = await fs2.getFileForOpening();
            if (!file) {
                return;
            }

            if (!String(file.name || "").toLowerCase().endsWith(".json")) {
                messaggioUtente("Code CNF-82 Il file scelto non e' un json", "error", false, 5);
                return;
            }

            showLoading("Lettura della lista...");
            let lista = null;
            try {
                lista = JSON.parse(await file.read());
            }
            catch (err) {
                messaggioUtente("Code CNF-83 Il file non si legge come json: " + (err?.message || err), "error", false, 6);
                return;
            }
            finally {
                hideLoading();
            }

            const records = reportConfronti.recordsDellaLista(lista);
            if (records == null) {
                messaggioUtente("Code CNF-84 Il file non e' una lista del kit: manca l'elenco dei record", "error", false, 6);
                return;
            }

            //La promo non si legge dal contenuto: la si verifica dall'idKit, contro l'elenco
            //delle lavorazioni della promo. Se non si puo' verificare, decide l'operatore.
            const idKit = lista != null && lista.idKit != null ? Number(lista.idKit) : null;
            const sorelle = await this._lavorazioniDellaPromo();
            let titolo = String(file.name || "lista locale");

            if (sorelle == null) {
                const procedi = await Modali.confirm("Non riesco a verificare che la lista sia della stessa promo (elenco delle lavorazioni non disponibile). Vuoi confrontarla comunque?");
                if (!procedi) {
                    return;
                }
            }
            else {
                const sorella = idKit != null ? sorelle.lavorazioni.find(l => Number(l.id) === idKit) : null;
                if (sorella == null) {
                    const procedi = await Modali.confirm("La lista " + (idKit != null ? "della lavorazione " + idKit : "scelta") + " non risulta della stessa promo. Il confronto fra promo diverse non ha senso: vuoi procedere comunque?");
                    if (!procedi) {
                        return;
                    }
                }
                else {
                    titolo = sorella.titolo + " - " + file.name;
                }
            }

            this._impostaListaConfronto({ origine: "locale", idKit: idKit, titolo, records });
        }
        catch (err) {
            console.error("Lista di confronto locale non aperta:", err);
            messaggioUtente("Code CNF-85 Lista di confronto non aperta: " + (err?.message || err), "error", false, 8);
        }
    },

    /// La lista scelta diventa quella del confronto, per tutta la sessione del plugin: si
    /// ricalcolano le voci, si azzera il filtro sui campi (i campi disponibili sono altri) e
    /// si ridisegna la scheda.
    _impostaListaConfronto(lista) {
        this._listaConfronto = Object.assign({}, lista, reportConfronti.identitaTracciato(lista.records), { sceltaIl: new Date() });
        this._vociConfrontoListe = this._calcolaConfrontoAltraLista();
        this.filtroConfrontoCorrente().campi = null;
        this._ridisegnaConfrontoListe();

        const voci = this._vociConfrontoFiltrate();
        messaggioUtente("Lista di confronto pronta: " + this._listaConfronto.primari + " referenze, " + voci.length + " voci con differenze", "success", false, 6);
    },

    async _scaricaCsvConfrontoListe() {
        if (this._listaConfronto == null) {
            messaggioUtente("Scegli prima una lista di confronto", "warning", false, 4);
            return;
        }

        try {
            const cartella = this.cartellaCsvReport();
            const nomeFile = reportConfrontoCsv.conSuffissoConfronto(await this._nomeFileReportCsv(cartella));
            const voci = this._vociConfrontoFiltrate();

            const testo = reportConfrontoCsv.componiCsvConfronto({
                corrente: this._identitaListaCorrente(),
                altra: this._listaConfronto,
                filtri: reportConfronti.descriviFiltro(this.filtroConfrontoCorrente(), reportConfronti.campiDisponibili(this._vociConfrontoListe || []))
            }, voci);

            const filePath = await this._scriviTestoUtf8(cartella, nomeFile, testo);
            messaggioUtente("Confronto fra liste scaricato in CSV: " + filePath, "success", false, 10);
        }
        catch (err) {
            console.error("Csv del confronto non scritto:", err);
            messaggioUtente("Code CNF-86 Csv del confronto non scritto: " + (err?.message || err), "error", false, 8);
        }
    },

    async _impaginaTuttiNuoviInCoda() {
        const state = this._confrontoNuoviState;
        if (!state) {
            console.error("Stato nuovi non disponibile.");
            return;
        }

        // if (!app.libraries || app.libraries.length === 0) {
        //     console.error("Nessuna libreria caricata.");
        //     return;
        // }

        // if (app.libraries.length > 1) {
        //     console.error("Sono presenti più librerie caricate. Deve essercene una sola.");
        //     return;
        // }

        //IST-636: la griglia la sceglie l'operatore, nessuna e' preselezionata.
        if (!this._grigliaNuoviScelta()) {
            return;
        }

        if (!state.libreriaCorrente || !state.libreriaCorrente.isValid) {
            console.error("Libreria selezionata non valida.");
            return;
        }

        const libraryAssets = this._getSelectedLibraryAssetNuovi();
        if (!libraryAssets || libraryAssets.length === 0) {
            console.error("Nessun asset compatibile trovato per la griglia selezionata.");
            return;
        }

        let queue = [...(state.rowsCurrent || [])];
        if (!queue.length) {
            console.log("Nessun nuovo elemento da impaginare.");
            return;
        }

        //IST-682: le regole del CssFramework si riscaricano dal server, una volta, come fanno Reimpagina e
        //l'impaginazione dei filtri. I box si impaginano come operazione massiva, che non le riscarica: con
        //il Plugin aperto da prima di un aggiornamento del CssFramework uscivano con la copia locale vecchia
        //(LBL_Titolari sul lato destro del box invece che al 5,993%), e un Reimpagina li rimetteva giusti.
        if (typeof CssFramework !== "undefined" && CssFramework != null) {
            CssFramework.richiediDiScaricareFramework();
        }

        const totale = queue.length;
        let completati = 0;
        const startedAt = Date.now();
        //Segnalazioni L2: le pagine riempite, da rileggere una volta alla fine.
        const pagineRiempite = [];
        //IST-683: i box dei Nuovi impaginati che il report si e' segnato: alla fine si salva una volta e
        //si controllano tutti insieme.
        const boxNuoviImpaginati = [];

        try {
            await this._updateMassiveLoadingNuovi(completati, totale, startedAt);

            while (queue.length > 0) {
                const nuovaPagina = this._createPageAtEnd();
                if (!nuovaPagina) {
                    console.error("Impossibile creare una nuova pagina in coda al documento.");
                    return;
                }

                const assetScelto = this._chooseLibraryAssetForPage(libraryAssets, nuovaPagina);
                if (!assetScelto) {
                    console.error("Impossibile determinare la variante corretta della griglia per la pagina:", nuovaPagina?.name);
                    return;
                }

                const griglia = await this._placeSelectedGridAssetOnPage(assetScelto, nuovaPagina, "GRIGLIA");
                if (!griglia) {
                    console.error("Impossibile piazzare la griglia sulla pagina:", nuovaPagina?.name);
                    return;
                }

                const boxInGriglia = this._getValidGridBoxes(griglia);
                if (!boxInGriglia.length) {
                    console.error("La griglia piazzata non contiene box validi.");
                    return;
                }

                const impaginatiInQuestaPagina = [];
                const paginaNome = String(nuovaPagina.name || "").trim();
                pagineRiempite.push(paginaNome);

                for (let i = 0; i < boxInGriglia.length; i++) {
                    if (queue.length === 0) break;

                    const rowData = queue.shift();
                    const box = boxInGriglia[i];
                    const boxBounds = this._getBoundsFromPageItem(box);

                    if (!boxBounds) {
                        console.error("Impossibile leggere i bounds del box:", box);
                        completati++;
                        await this._updateMassiveLoadingNuovi(completati, totale, startedAt);
                        continue;
                    }

                    const records = [{
                        recordInTracciato: rowData.raw
                    }];

                    try {
                        await impaginazioneSingoloIndd(
                            records,
                            paginaNome,
                            false,
                            null,
                            true,
                            boxBounds,
                            true
                        );

                        impaginatiInQuestaPagina.push(rowData);
                        //IST-683: il report se la ricorda, cosi' non torna fra i Nuovi.
                        const boxNuovo = this._mettiFraINuoviImpaginati(rowData.raw, paginaNome, reportIntegritaAvvio.COME_NUOVO_IMPAGINATO.inCoda);
                        if (boxNuovo != null) {
                            boxNuoviImpaginati.push(boxNuovo);
                        }

                    } catch (err) {
                        console.error("Errore durante impaginazione massiva del record:", rowData, err);
                    }

                    completati++;
                    await this._updateMassiveLoadingNuovi(completati, totale, startedAt);
                }

                rimuoviSimboli();


                for (let i = 0; i < impaginatiInQuestaPagina.length; i++) {
                    this._removeNuovoRowData(impaginatiInQuestaPagina[i], false);
                }

                try {
                    griglia.remove();
                } catch (err) {
                    console.error("Errore rimozione griglia dopo impaginazione:", err);
                }

                this._renderNuoviTable();
                queue = [...(this._confrontoNuoviState?.rowsCurrent || [])];
            }

        } finally {
            hideLoading();
            //Segnalazioni L2: l'impaginazione massiva non rilegge le segnalazioni: schermata e icona, una volta.
            this._aggiornaSchermataDopoIlReport(pagineRiempite);
            if (boxNuoviImpaginati.length > 0) {
                this._saveCurrentReportAndWhitelist();
            }
            //IST-683: per ultimo, i box impaginati si controllano: con qualcosa da dire vanno nei Cambiati.
            await this._controllaNuoviImpaginati(boxNuoviImpaginati, reportIntegritaAvvio.COME_NUOVO_IMPAGINATO.inCoda);
        }
    },

    /// IST-683: i box dei Nuovi appena impaginati dal report si controllano come dopo un Reimpagina
    /// (boxSistematiFuoriDalReport): la scheda si rilegge dal server e si confronta con il box. Con
    /// differenze o segnalazioni la riga passa nei Cambiati, alla sua pagina; senza, resta fra i Nuovi
    /// impaginati (reportIntegritaAvvio.categoriaDopoRicontrollo). Il report si salva, si ridisegna e
    /// riscrive il csv una volta. Prima si aspetta che il server abbia registrato ogni box: il
    /// ricollegamento dell'impaginazione parte senza attesa, e una scheda chiesta subito risponde "da
    /// ricollegare". Un box che non si e' potuto controllare va nei Cambiati con la segnalazione
    /// DIFFERENZA_NUOVO_NON_CONTROLLATO: non deve sparire dalla vista. Non lancia.
    async _controllaNuoviImpaginati(boxes, come) {
        if (!Array.isArray(boxes) || boxes.length === 0) {
            return 0;
        }
        let righe = [];
        try {
            righe = this._righeDeiBoxRifatti(this._boxRifattiConDna(boxes));
            const registrati = [];
            for (let i = 0; i < righe.length; i++) {
                showLoading("Attendo il server per il controllo: " + (i + 1) + " di " + righe.length);
                if (await this._attendiNuovoRegistrato(righe[i].dna.codiceGruppo, righe[i].dna.idRec, righe[i].dna.idLavRec)) {
                    registrati.push(righe[i].box);
                }
            }
            hideLoading();
            if (registrati.length > 0) {
                await this.boxSistematiFuoriDalReport(registrati, come);
            }
        }
        catch (err) {
            hideLoading();
            console.error("IST-683: Nuovi impaginati non controllati:", err);
        }
        return this._nonControllatiNeiCambiati(righe.map(riga => riga.record));
    },

    /// IST-683: i Nuovi impaginati rimasti senza controllo - ancora fra i Nuovi impaginati e senza
    /// preAnalisi, che il ricontrollo scrive solo quando riesce - vanno nei Cambiati con la
    /// segnalazione DIFFERENZA_NUOVO_NON_CONTROLLATO; il report si salva e si ridisegna. Torna quanti.
    _nonControllatiNeiCambiati(records) {
        const report = this._confrontoReportState?.report;
        if (report == null) {
            return 0;
        }
        let spostati = 0;
        (Array.isArray(records) ? records : []).forEach(record => {
            if (record == null || record.preAnalisi != null || this._categoriaDelRecord(record) !== "recordNuoviRisolti") {
                return;
            }
            record.preAnalisi = { differenze: [Object.assign({}, reportIntegritaAvvio.DIFFERENZA_NUOVO_NON_CONTROLLATO)] };
            this._removeRecordFromArray(report.recordNuoviRisolti, record);
            report.recordCambiati = Array.isArray(report.recordCambiati) ? report.recordCambiati : [];
            report.recordCambiati.push(record);
            spostati++;
        });
        if (spostati > 0) {
            this._saveCurrentReportAndWhitelist();
            if (this.reportIntegritaAperto()) {
                this._refreshConfrontoReportUi();
            }
            messaggioUtente("Code CNF-99 " + spostati + " box impaginati dal report non si sono potuti controllare: sono nei Cambiati, apri la loro scheda", "warning", false, 8);
        }
        return spostati;
    },

    //Il server registra un box impaginato con il ricollegamento: si richiede la scheda ogni
    //ATTESA_REGISTRAZIONE_NUOVO ms, al piu' TENTATIVI_REGISTRAZIONE_NUOVO volte (circa 10 s).
    ATTESA_REGISTRAZIONE_NUOVO: 1000,
    TENTATIVI_REGISTRAZIONE_NUOVO: 10,

    /// IST-683: aspetta che il server dia la scheda del box appena impaginato, cioe' che il
    /// ricollegamento partito con l'impaginazione sia arrivato. Vero quando la scheda e' pronta; falso
    /// dopo i tentativi, o subito con un errore diverso dal "da ricollegare".
    async _attendiNuovoRegistrato(codiceGruppo, idRec, idLavRec = 0) {
        for (let i = 0; i < this.TENTATIVI_REGISTRAZIONE_NUOVO; i++) {
            const stato = await this._statoSchedaSulServer(codiceGruppo, idRec, idLavRec);
            if (stato === "pronta") {
                return true;
            }
            if (stato !== "daRicollegare") {
                return false;
            }
            await new Promise(resolve => setTimeout(resolve, this.ATTESA_REGISTRAZIONE_NUOVO));
        }
        return false;
    },

    /// IST-683: lo stato della scheda di una referenza sul server (reportIntegritaAvvio.statoSchedaRiletta).
    _statoSchedaSulServer(codiceGruppo, idRec, idLavRec = 0) {
        return new Promise(resolve => {
            let risposto = false;
            const rispondi = (stato) => {
                if (!risposto) {
                    risposto = true;
                    resolve(stato);
                }
            };
            setTimeout(() => rispondi("errore"), this.ATTESA_MASSIMA_RILETTURA_SCHEDA);
            try {
                schedaRef.getSchedaRef(codiceGruppo, (errore, risultato) => {
                    rispondi(reportIntegritaAvvio.statoSchedaRiletta(errore, risultato));
                }, idRec, true, idLavRec);
            }
            catch (err) {
                rispondi("errore");
            }
        });
    },


    /// IST-683: una referenza dei Nuovi impaginata dal report entra fra i Nuovi impaginati
    /// (recordNuoviRisolti), che i Nuovi contano come presenti: non torna fra i Nuovi al ridisegno ne'
    /// riaprendo il report, e un Reimpagina con l'eliminazione del Clone non la fa ricomparire. Solo se
    /// il suo box c'e' davvero nella pagina: un'impaginazione non riuscita non lascia traccia, e al
    /// prossimo ridisegno la referenza e' di nuovo fra i Nuovi. Non salva e non controlla il box: lo fa
    /// chi chiama (_controllaNuoviImpaginati). Torna il box, o null se non l'ha segnata.
    _mettiFraINuoviImpaginati(raw, pagina, come) {
        const state = this._confrontoReportState;
        if (state == null || state.report == null) {
            return null;
        }
        const record = reportIntegritaAvvio.recordNuovoImpaginato(raw, pagina, come, new Date().toISOString());
        if (record == null) {
            return null;
        }
        const box = this._findBoxByCodiceGruppoInPage(record.codiceGruppo, record.elementoMappa.idRec, record.numeroPagina);
        if (box == null) {
            console.warn("Report integrità: " + record.codiceGruppo + " non trovata a pagina " + record.numeroPagina + " dopo l'impaginazione: resta fra i Nuovi");
            return null;
        }
        this._aggiornaRiferimentiBox(record, box);
        state.report.recordNuoviRisolti = Array.isArray(state.report.recordNuoviRisolti) ? state.report.recordNuoviRisolti : [];
        const presente = state.report.recordNuoviRisolti.findIndex(item => this._sameReportRecord(item, record));
        if (presente >= 0) {
            state.report.recordNuoviRisolti[presente] = record;
        }
        else {
            state.report.recordNuoviRisolti.push(record);
        }
        return box;
    },

    /// Segnalazioni L2: dopo un'azione del report che rifa' dei box come operazione massiva (Fix, Impagina
    /// tutti i nuovi), la schermata delle segnalazioni, se aperta, e l'icona del menabo' rileggono le pagine
    /// toccate, una volta (SchermataSegnalazioni.aggiornaDopoOperazione). Non lancia.
    _aggiornaSchermataDopoIlReport(pagine) {
        try {
            if (typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null
                && typeof SchermataSegnalazioni.aggiornaDopoOperazione === "function") {
                SchermataSegnalazioni.aggiornaDopoOperazione(pagine);
            }
        }
        catch (err) {
            console.error("Segnalazioni non rilette dopo l'azione del report:", err);
        }
    },

    /// Segnalazioni L2: esegue operazione con le letture delle segnalazioni rinviate alla fine
    /// (SchermataSegnalazioni.conLettureRinviate); senza la schermata, la esegue e basta.
    async _conLettureSegnalazioniRinviate(operazione) {
        if (typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null
            && typeof SchermataSegnalazioni.conLettureRinviate === "function") {
            return await SchermataSegnalazioni.conLettureRinviate(operazione);
        }
        return await operazione();
    },

    /// Segnalazioni L2: il nome della pagina del box, in un elenco; vuoto se il box non la dice.
    _paginaDelBox(box) {
        try {
            return box != null && box.isValid && box.parentPage != null ? [String(box.parentPage.name)] : [];
        }
        catch (err) {
            return [];
        }
    },

    _createPageAtEnd() {
        try {
            const doc = app.activeDocument;
            return doc.pages.add(LocationOptions.AT_END);
        } catch (err) {
            console.error("Errore creazione pagina in fondo al documento:", err);
            return null;
        }
    },

    _chooseLibraryAssetForPage(assets, pagina) {
        if (!assets || !assets.length || !pagina) return null;

        const pageName = String(pagina.name || "").trim();
        const pageNum = parseInt(pageName, 10);

        const isRightPage = !Number.isNaN(pageNum) ? (pageNum % 2 !== 0) : true;
        const suffixWanted = isRightPage ? "_DX" : "_SX";

        let fallback = null;

        for (let i = 0; i < assets.length; i++) {
            const asset = assets[i];
            const name = String(asset?.name || "").trim();

            if (!name) continue;
            if (!fallback) fallback = asset;

            if (name.toUpperCase().endsWith(suffixWanted)) {
                return asset;
            }
        }

        return fallback;
    },

    async _placeSelectedGridAssetOnPage(asset, pagina, nomeLayer = "GRIGLIA") {
        if (!asset || !pagina) return null;

        try {
            const doc = app.activeDocument;
            let layer = null;

            try {
                layer = doc.layers.itemByName(nomeLayer);
                if (layer && !layer.isValid) layer = null;
            } catch (e) {
                layer = null;
            }

            if (!layer) {
                console.error("Layer non trovato:", nomeLayer);
                return null;
            }

            let grigliaObj = asset.placeAsset(docInLavorazione)[0];
            var offsetPag = 0;
            var wPage = pagina.bounds[3] - pagina.bounds[1];
            if (parseInt(pagina.name) % 2 != 0 && parseInt(pagina.name) > 1) {
                offsetPag += wPage;
            }
            grigliaObj.move([offsetPag, 0]);

            return grigliaObj;

        } catch (err) {
            console.error("Errore piazzamento griglia:", err);
            return null;
        }
    },

    _getValidGridBoxes(griglia) {
        const boxInGriglia = [];

        try {
            if (!griglia || !griglia.groups) return boxInGriglia;

            for (let iG = 0; iG < griglia.groups.length; iG++) {
                const gruppo = griglia.groups.item(iG);
                const label = String(gruppo?.label || "").trim();

                if (!label) continue;
                if (!label.toLowerCase().startsWith("box_")) continue;

                boxInGriglia.push(gruppo);
            }

            boxInGriglia.sort((a, b) => {
                const labelA = String(a?.label || "");
                const labelB = String(b?.label || "");

                const numA = parseInt(labelA.split("_")[1], 10);
                const numB = parseInt(labelB.split("_")[1], 10);

                const safeA = Number.isNaN(numA) ? 999999 : numA;
                const safeB = Number.isNaN(numB) ? 999999 : numB;

                return safeA - safeB;
            });

        } catch (err) {
            console.error("Errore lettura box griglia:", err);
        }

        return boxInGriglia;
    },

    _getBoundsFromPageItem(item) {
        if (!item) return null;

        try {
            if (item.geometricBounds && item.geometricBounds.length === 4) {
                return item.geometricBounds;
            }
        } catch (err) {
            console.error("Errore lettura geometricBounds:", err);
        }

        return null;
    },

    _normalizeLibraryGridName(nome) {
        const value = String(nome || "").trim();
        if (!value) return "";

        return value.replace(/_(DX|SX)$/i, "");
    },

    /// IST-636: true se l'operatore ha scelto una griglia nella tendina del pannello Nuovi;
    /// altrimenti lo avvisa e risponde false. La tendina parte da "Scegli griglia" (valore vuoto).
    _grigliaNuoviScelta() {
        const state = this._confrontoNuoviState;
        const scelta = String(state?.pickerLibreria?.value || state?.selectedLibraryItemName || "").trim();
        if (scelta) {
            return true;
        }
        messaggioUtente("Scegli prima la griglia per impaginare in coda", "warning", false, 4);
        return false;
    },

    _getSelectedLibraryAssetNuovi() {
        const state = this._confrontoNuoviState;
        if (!state) return [];

        // if (!app.libraries || app.libraries.length === 0) {
        //     console.error("Nessuna libreria caricata.");
        //     return [];
        // }

        // if (app.libraries.length > 1) {
        //     console.error("Sono presenti più librerie caricate. Deve essercene una sola.");
        //     return [];
        // }

        if (!state.libreriaCorrente || state.libreriaCorrente.isValid === false) {
            console.error("Libreria corrente non valida.");
            return [];
        }

        const selectedName = state.pickerLibreria?.value || state.selectedLibraryItemName || "";
        if (!selectedName) return [];

        const matches = [];

        for (let i = 0; i < state.elementiLibreria.length; i++) {
            const asset = state.elementiLibreria[i];
            const assetName = String(asset?.name || "").trim();
            if (!assetName) continue;

            const normalized = this._normalizeLibraryGridName(assetName);
            if (normalized === String(selectedName)) {
                matches.push(asset);
            }
        }

        return matches;
    },

    _estraiNuoviDaLista(report, listaTracciato) {
        const codiciPresenti = new Set();

        const addCodici = (arr) => {
            (arr || []).forEach(item => {
                const codice = String(item?.codiceGruppo || "").trim();
                if (codice) {
                    codiciPresenti.add(codice);
                }
            });
        };

        addCodici(report?.recordCambiati);
        addCodici(report?.recordUsciti);
        addCodici(report?.recordGiusti);
        addCodici(report?.recordConErrori);
        addCodici(report?.recordNuoviRisolti);
        //IST-640: le righe sistemate hanno il box in pagina: non sono Nuove.
        addCodici(report?.recordRisolti);

        let lista = [];
        if (Array.isArray(listaTracciato)) {
            lista = listaTracciato;
        } else if (Array.isArray(listaTracciato?.records)) {
            lista = listaTracciato.records;
        }

        const result = [];

        for (let i = 0; i < lista.length; i++) {
            const item = lista[i].recordInTracciato;
            if (Number(item?.StatoSelezione) !== 1) continue;

            const codiceGruppo = String(item["Scatto.CodiceGruppo"] || "").trim();
            if (!codiceGruppo) continue;

            if (codiciPresenti.has(codiceGruppo)) continue;

            //I20-981: anche una referenza non ancora impaginata puo' avere campi osservati
            //cambiati, ed e' un'informazione che serve prima di decidere dove metterla.
            const confrontoRiga = reportConfronti.differenzePerPresenza(
                this._indiceConfronti, codiceGruppo, reportConfronti.idRecDelRecord(item));

            result.push({
                raw: item,
                originalIndex: i,
                codiceGruppo,
                descrizione: this._getDescrizioneNuovo(item),
                confronto: confrontoRiga != null ? reportConfronti.testoDifferenze(confrontoRiga.differenze) : ""
            });
        }

        return result;
    },

    //I20-981: una sola descrizione composta per il csv, per la tabella dei nuovi e per le
    //info, con la barra al posto del trattino: due separatori diversi fra schermo e file
    //sarebbero una trappola per chi confronta l'uno con l'altro.
    _getDescrizioneNuovo(item) {
        return reportConfrontoCsv.descrizioneComposta(item);
    },

    async _impaginaNuovoSingolo(rowData, inputEl = null) {
        if (!rowData || !rowData.raw) {
            console.error("Impaginazione singolo nuovo: rowData non valido");
            return;
        }

        let pagina = "";

        if (inputEl && inputEl.value != null) {
            pagina = String(inputEl.value).trim();
        }

        if (!pagina) {
            let paginaCorrente = "";

            try {
                paginaCorrente = pagSelected;
            } catch (err) {
                console.error("Impossibile leggere la pagina corrente di InDesign:", err);
            }

            if (!paginaCorrente) {
                console.error("Nessuna pagina specificata e impossibile determinare la pagina corrente.");
                return;
            }

            const conferma = await Modali.confirm(
                "Non hai specificato una pagina. La referenza verrà impaginata nella pagina corrente: " + paginaCorrente + ". Continuare?"
            );

            if (!conferma) {
                return;
            }

            pagina = paginaCorrente;
        }

        const records =[{
           recordInTracciato : rowData.raw
        }];
            

        try {
            await impaginazioneSingoloIndd(
                records,
                pagina,
                false,
                null,
                false,
                null,
                true,
                false //I20-1056: dal Report Integrita' niente schermata delle segnalazioni
            );

            //IST-683: il report se la ricorda, cosi' non torna fra i Nuovi; per ultimo il box si controlla,
            //e con qualcosa da dire va nei Cambiati.
            const boxNuovo = this._mettiFraINuoviImpaginati(rowData.raw, pagina, reportIntegritaAvvio.COME_NUOVO_IMPAGINATO.singolo);
            if (boxNuovo != null) {
                this._saveCurrentReportAndWhitelist();
            }
            this._removeNuovoRowData(rowData);
            if (boxNuovo != null) {
                await this._controllaNuoviImpaginati([boxNuovo], reportIntegritaAvvio.COME_NUOVO_IMPAGINATO.singolo);
            }
        } catch (err) {
            console.error("Errore durante impaginazioneSingoloIndd:", err);
        }
    },

    _removeNuovoRowData(rowData, rerender = true) {
        const state = this._confrontoNuoviState;
        if (!state || !rowData) return;

        const sameRow = (item) => {
            if (!item) return false;

            if (item === rowData) return true;

            if (item.originalIndex != null && rowData.originalIndex != null) {
                return item.originalIndex === rowData.originalIndex;
            }

            if (item.raw && rowData.raw) {
                return item.raw === rowData.raw;
            }

            return false;
        };

        state.rowsOriginal = (state.rowsOriginal || []).filter(item => !sameRow(item));
        state.rowsCurrent = (state.rowsCurrent || []).filter(item => !sameRow(item));

        if (rerender) {
            this._renderNuoviTable();
        }
    },

    //I20-981: il box di cui la mappa dell'impaginato ha gia' il riferimento.
    //La mappa tiene il gruppo InDesign in `ref`: si usa quello. Si torna a cercarlo solo se il
    //riferimento non e' piu' valido, perche' il sync dei numeri di pagina puo' aver rifatto il
    //box; in quel caso si ripetono, nell'ordine, le ricerche che faceva prima
    //impaginazioneSingoloIndd: per id nella pagina attesa, per id in tutto il documento, per
    //codice gruppo fra i gruppi della pagina.
    /// I20-981: il box di cui la mappa dell'impaginato ha gia' il riferimento.
    ///
    /// La mappa tiene il gruppo InDesign in `ref`: si usa quello. Si torna a cercarlo solo se
    /// il riferimento non e' piu' valido, perche' il sync dei numeri di pagina puo' aver rifatto
    /// il box; in quel caso si ripetono, nell'ordine, le ricerche che faceva prima
    /// impaginazioneSingoloIndd: per id nella pagina attesa, per id in tutto il documento, per
    /// codice gruppo fra i gruppi della pagina.
    ///
    /// L'ordine non e' casuale: va dalla ricerca piu' stretta alla piu' larga, perche' ognuna
    /// costa piu' della precedente.
    boxDellElementoMappa(elementoMappa) {
        if (elementoMappa == null) {
            return null;
        }

        try {
            if (elementoMappa.ref != null && elementoMappa.ref.isValid) {
                return elementoMappa.ref;
            }
        }
        catch (e) {
            //Riferimento morto: si cerca.
        }

        var box = Utility._findBoxInExpectedPage(elementoMappa.refId, elementoMappa.pagina);

        if (box == null) {
            box = Utility._findBoxInDocument(elementoMappa.refId);
        }

        if (box == null) {
            box = ReportIntegrita._findBoxByCodiceGruppoInPage(elementoMappa.codiceGruppo, elementoMappa.idRec, elementoMappa.pagina, DnaBox.idLavRecDi(elementoMappa));
        }

        return box;
    },

    //I20-981: la preanalisi di un box che la mappa ha gia' trovato.
    //Il Report Integrita' passava da impaginazioneSingoloIndd solo per arrivare qui, e per ogni
    //box pagava la materializzazione di tutte le pagine del documento
    //(pages.everyItem().getElements()), una page.select() e una ricerca dentro page.allPageItems
    //o, peggio, dentro doc.allPageItems: tutte cose che la mappa aveva gia' risolto. La
    //preanalisi non impagina nulla, quindi della pagina non ha bisogno.
    //Il box si puo' passare gia' trovato: chi richiude la scheda referenza aperta dal report ce
    //l'ha in mano, e puo' essere un box rifatto, che nell'elemento di mappa non c'e' ancora.
    /// I20-981: la preanalisi di un box che la mappa ha gia' trovato.
    ///
    /// Il Report Integrita' passava da impaginazioneSingoloIndd solo per arrivare qui, e per
    /// ogni box pagava la materializzazione di tutte le pagine del documento
    /// (pages.everyItem().getElements()), una page.select() e una ricerca dentro
    /// page.allPageItems o, peggio, dentro doc.allPageItems: tutte cose che la mappa aveva gia'
    /// risolto. La preanalisi non impagina nulla, quindi della pagina non ha bisogno.
    ///
    /// Il box si puo' passare gia' trovato: chi richiude la scheda referenza aperta dal report
    /// ce l'ha in mano, e puo' essere un box rifatto, che nell'elemento di mappa non c'e'
    /// ancora.
    ///
    /// Senza primario non si confronta niente, e nel report non e' un errore da mostrare
    /// all'operatore: il box finisce fra quelli senza analisi.
    ///
    /// IST-607: bolliniPerPagina e' la memoria dei bollini letti nel giro del report (differenzaDelBollino).
    async preAnalisiBoxMappato(records, elementoMappa, boxGiaTrovato = null, bolliniPerPagina = null) {
        var dati = datiPrimarioPerConfronto(records);
        if (dati == null) {
            //Nessun primario nel gruppo: senza di lui non c'e' nulla da confrontare. Nel report
            //non e' un errore da mostrare all'operatore, il box finira' fra quelli senza analisi.
            console.warn("Preanalisi confronto: nessun elemento primario nel gruppo");
            return null;
        }

        var box = boxGiaTrovato != null ? boxGiaTrovato : ReportIntegrita.boxDellElementoMappa(elementoMappa);
        if (box == null) {
            return null;
        }

        var preAnalisi = await confronti.confrontoBoxCompiledFieldPreAnalisi(
            box,
            dati.compiledFields,
            dati.deletedFields,
            dati.listaFoto,
            dati.fotoExtra,
            dati.fotoExtraAuto,
            true,
            NoRenderElementi.elencoPerSegnalazioni(dati.tracciatoPrimario.noRenderElementi, dati.tracciatoPrimario.membriGruppoFoto),
            dati.tracciatoPrimario);

        //I20-1088: i meta dei testi da verificare fanno del record un cambiato, con origine "meta":
        //nella riga stanno in un riquadro loro e non chiedono il Fix. Si risolvono dalla scheda.
        var differenzeMeta = confronti.differenzeDeiMeta(dati.tracciatoPrimario);
        if (differenzeMeta.length > 0) {
            preAnalisi = preAnalisi || { differenze: [], errors: [] };
            preAnalisi.differenze = (preAnalisi.differenze || []).concat(differenzeMeta);
        }

        //IST-607: il bollino dell'export Correggo che esce in parte dal box: una riga con origine "bollino",
        //senza Fix, come i meta.
        var differenzaBollino = ReportIntegrita.differenzaDelBollino(box, bolliniPerPagina);
        if (differenzaBollino != null) {
            preAnalisi = preAnalisi || { differenze: [], errors: [] };
            preAnalisi.differenze = (preAnalisi.differenze || []).concat([differenzaBollino]);
        }
        return preAnalisi;
    },

    /// IST-607: la riga "Bollino Correggo" del box se il suo bollino del livello dei bollini (voce livelloBollini
    /// dell'Esportazione Correggo) esce in parte dal box; null senza la voce, senza bollino o col bollino tutto
    /// dentro. Le regole sono quelle dell'export (ficoProcess.bolliniPerCorreggo sulla pagina del box). I bollini
    /// si leggono una volta per pagina: bolliniPerPagina e' la Map del giro del report (nome pagina -> esito);
    /// senza, come nel ricontrollo di una riga sola, si rileggono. Un errore di lettura non ferma il report.
    differenzaDelBollino(box, bolliniPerPagina = null) {
        try {
            const livello = EsportazioneCorreggo.livelloDeiBollini(EsportazioneCorreggo.TITOLO_EXPORT,
                (idSezione, idVoce) => pluginMiddleware.valoreImpostazione(idSezione, idVoce));
            if (livello == null || box == null || box.parentPage == null) {
                return null;
            }
            const nomePagina = String(box.parentPage.name);
            let esito = bolliniPerPagina != null ? bolliniPerPagina.get(nomePagina) : null;
            if (esito == null) {
                const documento = docInLavorazione != null ? docInLavorazione : app.activeDocument;
                esito = ficoProcess.bolliniPerCorreggo(documento, livello, [nomePagina]);
                if (bolliniPerPagina != null) {
                    bolliniPerPagina.set(nomePagina, esito);
                }
            }
            return EsportazioneCorreggo.differenzaBollinoCheSborda(esito.sbordano, box.id);
        }
        catch (e) {
            console.warn("IST-607: bollini non letti per il report: " + (e && e.message ? e.message : e));
            return null;
        }
    },

    //I nomi delle pagine del documento in lavorazione, nell'ordine in cui stanno nel documento.
    /// I nomi delle pagine del documento in lavorazione, nell'ordine in cui stanno nel
    /// documento. Elenco vuoto se non c'e' un documento aperto.
    ///
    /// Si usano i nomi e non i numeri perche' in InDesign le due cose non coincidono: una
    /// sezione puo' far ripartire la numerazione, e il nome e' quello che l'operatore legge.
    nomiPagineDelDocumento() {
        var nomi = [];

        if (docInLavorazione == null) {
            return nomi;
        }

        for (var i = 0; i < docInLavorazione.pages.length; i++) {
            nomi.push(docInLavorazione.pages.item(i).name);
        }

        return nomi;
    },

    //I20-981: la sequenza del Report Integrita', tutta in un posto e tutta attesa.
    //Prima viveva dentro il gestore del bottone "Avvia": la lista si scaricava con una callback
    //il cui esito nessuno controllava, la mappatura dell'impaginato partiva in parallelo e veniva
    //raccolta con due cicli di attesa identici da sessanta secondi, e in mezzo al report girava
    //il rifacimento del tracciato, che ricostruisce anche la riga del bottone appena premuto.
    //Quando la lista andava scaricata, il report spesso non si apriva e l'operatore doveva
    //richiederlo: qui ogni passo e' atteso e ogni errore ha un codice.
    /// La sequenza di avvio: guarda se ce n'e' uno aperto, decide con le soglie
    /// di reportIntegritaAvvio.js se riusarlo o rifarlo, compone l'intervallo di pagine.
    /// Le decisioni stanno nel modulo puro, qui resta la sequenza.
    async avviaReportIntegrita(idKit = null) {
        if (idKit == null) {
            idKit = idKitLavorazione;
        }

        const inizio = Date.now();
        let listaScaricata = false;

        //I20-1121: affiancato, il report lascia il menu a portata di mano. Un report nuovo prende il
        //posto di quello aperto, e mentre si prepara il vecchio non deve restare sotto le mani.
        if (ReportIntegrita.reportAffiancato()) {
            ReportIntegrita.chiudiReportIntegrita();
        }

        try {
            //0. I20-1056, lotto 5: prima di tutto, anche di riaprire un report, le segnalazioni di
            //impaginazione rimaste nel documento. Si rilegge il documento: l'ultimo controllo in
            //memoria puo' dire cose che nel frattempo l'operatore ha gia' sistemato.
            const avviso = await ReportIntegrita.avvisoSegnalazioniPrimaDelReport();

            if (avviso.azione === "vai") {
                await ReportIntegrita.vaiASegnalazioniDalReport(avviso.lette);
                return;
            }

            if (avviso.azione !== "procedi") {
                return;
            }

            //1. Un report gia' salvato si puo' riaprire, se non e' troppo vecchio.
            const reportLocale = ReportIntegrita.leggiReportIntegritaLocale(idKit);
            if (reportLocale != null) {
                const azioneReport = await ReportIntegrita.richiediAzioneReportIntegritaEsistente(reportLocale);

                if (azioneReport === "cancel") {
                    return;
                }

                if (azioneReport === "open") {
                    //I20-1056, lotto 5: i numeri accanto ai record sono quelli di adesso, non quelli
                    //salvati con il report.
                    ReportIntegrita.assegnaSegnalazioniAlReport(reportLocale.report, avviso.lette);
                    ReportIntegrita.compilaReportConfronto(reportLocale.report, {
                        wrapper: reportLocale,
                        skipSave: true,
                        activeList: "report",
                        activeTab: 0
                    });
                    return;
                }
            }

            //2. La lista: quella scaricata da meno di un'ora si puo' riusare, se l'operatore vuole.
            const listaLocale = readFile(Utility.percorsoListaKit(idKit));
            let usaListaLocale = reportIntegritaAvvio.listaERecente(
                listaLocale != null ? listaLocale["DataScaricamento"] : null);

            if (usaListaLocale) {
                const res = await Modali.confirmCustom(
                    "La lista degli elementi è stata scaricata meno di un'ora fa, vuoi utilizzare la lista recente?",
                    "Usa lista",
                    "1",
                    "Riscarica",
                    "2"
                );

                if (res.hiddenVal == "2") {
                    usaListaLocale = false;
                }
                else if (res.hiddenVal != "1") {
                    return;
                }
            }

            indesignEvents.setBusy(true);
            showLoading("Calcolo pagine in corso...");
            await Utility.sleep(100);

            //3. Mappatura dell'impaginato e, se serve, download della lista: in parallelo come
            //prima, ma attesi entrambi. Se uno dei due fallisce il report si ferma dicendolo,
            //invece di restare appeso al timeout.
            const rangePagine = reportIntegritaAvvio.componiRangePagine(ReportIntegrita.nomiPagineDelDocumento());
            console.log("Range pagine: " + rangePagine);

            const attesaMappa = confronti.mappaturaImpaginato(rangePagine, false, false);
            const attesaLista = usaListaLocale
                ? Promise.resolve(null)
                : scaricaContenutoKitAsync(idKit, true, true);

            const esiti = await Promise.all([attesaMappa, attesaLista]);
            const mappa = esiti[0];
            listaScaricata = !usaListaLocale;

            //I20-1124: anche il livello delle versioni precedenti si scansiona, a parte: quei box
            //non sono impaginati, ma il report deve dire che ci sono e cosa farne.
            const versioniPrecedenti = confronti.mappaturaVersioniPrecedenti(ReportIntegrita.nomiPagineDelDocumento());

            if (mappa == null) {
                messaggioUtente("Code IDX-84 Mappatura dell'impaginato non riuscita: report annullato.", "error", false, 10);
                return;
            }

            //4. I numeri di pagina: preanalisi e sync col server.
            showLoading("Inizio sync numeri di pagina...");
            await Utility.sleep(10);

            const preAnalisiMismatchNumeriPagina = await ReportIntegrita.preAnalisiMismatchNumeriPagina(rangePagine, mappa);
            if (preAnalisiMismatchNumeriPagina == null) {
                messaggioUtente("Code IDX-85 PreAnalisi di confronto fallita", "error", false, 10);
                return;
            }

            //TASK-19c18841: i box che la sync sposta di pagina risultano spostati dal report.
            const statoRes = await ReportIntegrita.syncImpaginatoConServer(mappa, preAnalisiMismatchNumeriPagina, true, "report");
            if (statoRes == null) {
                messaggioUtente("Code IDX-86 Sync con server fallita", "error", false, 10);
                return;
            }

            messaggioUtente("Code IDX-87 Sync pagine con server completata con successo", "success", false, 2);

            //5. Il confronto box per box e l'apertura del report.
            showLoading("Inizio confronto box...");
            await Utility.sleep(100);
            await ReportIntegrita.applicaConfronto(mappa, avviso.lette, versioniPrecedenti, reportIntegritaAvvio.derivatiNonRegistrati(preAnalisiMismatchNumeriPagina));

            console.log("Report integrità: sequenza completa in " + ((Date.now() - inizio) / 1000).toFixed(1) + " s");
        }
        catch (e) {
            console.error(e);
            messaggioUtente("Code IDX-166 Errore durante il report integrità: " + e, "error", false, 10);
        }
        finally {
            hideLoading();

            //Il report aperto tiene il busy per se': lo libera la sua chiusura. I20-1121: affiancato
            //no, a sinistra si lavora.
            if (!ReportIntegrita.reportIntegritaAperto() || ReportIntegrita.reportAffiancato()) {
                indesignEvents.setBusy(false);
            }

            //Il tracciato si rinfresca alla fine, e solo se la lista e' cambiata: prima girava in
            //mezzo al report e ne rifaceva l'interfaccia sotto i piedi.
            if (listaScaricata) {
                try {
                    await mostraTracciato();
                }
                catch (exUi) {
                    console.error("Errore durante il rinfresco del tracciato dopo il report:", exUi);
                }
            }
        }
    },

    /// I20-1056, lotto 5: l'avviso delle segnalazioni di impaginazione prima del report. Rilegge i
    /// bollini di tutto il documento (90-400 ms misurati, piu' i 100 per far comparire il
    /// caricamento: il tempo va in console) e, se ce ne sono, chiede all'operatore cosa fare.
    /// Torna { azione: "procedi" | "vai" | "annulla", lette }. Se la lettura non riesce si procede
    /// senza numeri, dicendolo: non si puo' affermare che il documento sia pulito.
    async avvisoSegnalazioniPrimaDelReport() {
        let lette = null;
        showLoading("Controllo delle segnalazioni...");
        try {
            await Utility.sleep(100);
            const inizio = Date.now();
            lette = SchermataSegnalazioni.letturaControllata(null);
            console.log("Report integrità: controllo delle segnalazioni in " + (Date.now() - inizio) + " ms");
        }
        finally {
            hideLoading();
        }

        if (lette == null) {
            messaggioUtente("Code IDX-176 Segnalazioni di impaginazione non controllate: il report prosegue senza", "warning", false, 6);
            return { azione: "procedi", lette: null };
        }

        //I20-1126: con le segnalazioni disattivate per la lavorazione non si avvisa: il report parte.
        if (SchermataSegnalazioni.disattivate()) {
            return { azione: "procedi", lette };
        }

        const testo = SchermataSegnalazioni.testoAvvisoReport(lette);
        if (testo === "") {
            return { azione: "procedi", lette };
        }

        //L'ordine dei pulsanti e' quello scelto dall'operatore: prima l'azione suggerita.
        const azione = await this._confirmTreAzioniReport(testo
            + "<br><span style=\"font-weight:normal;\">Conviene sistemarle prima del report integrità.</span>", [
            { value: "vai", label: "Vai a segnalazioni", color: "#007bff", tooltip: "Annulla il report e apre la schermata delle segnalazioni nel menabò" },
            { value: "procedi", label: "Procedi comunque", color: "#6c757d", tooltip: "Fa il report integrità senza sistemare le segnalazioni" },
            { value: "annulla", label: "Annulla", color: "#dc3545" }
        ]);
        return { azione, lette };
    },

    /// IST-648: prima di esportare verso Correggo, la domanda se e' stato fatto il Report Integrita',
    /// con la data dell'ultimo report salvato della lavorazione o la sua assenza. "Vai al Report
    /// Integrita'" non esporta e avvia il report come dal suo pulsante, con le sue domande; "Esporta
    /// comunque" lascia proseguire l'export; "Annulla" non fa partire niente.
    /// Restituisce vero se l'esportazione deve proseguire.
    async chiediReportPrimaDiCorreggo(idKit = null) {
        const reportLocale = this.leggiReportIntegritaLocale(idKit);
        const stato = reportIntegritaAvvio.statoReportPrimaDiCorreggo(reportLocale?.createdAt || reportLocale?.createdAtLabel);
        const azione = await this._confirmTreAzioniReport(this.testoReportPrimaDiCorreggo(stato), [
            { value: "vai", label: "Vai al Report Integrità", color: "#007bff", tooltip: "Non esporta e avvia il Report Integrità della lavorazione" },
            { value: "esporta", label: "Esporta comunque", color: "#6c757d", tooltip: "Esporta per Correggo senza fare il Report Integrità" },
            { value: "annulla", label: "Annulla", color: "#dc3545" }
        ]);

        if (azione === "vai") {
            await this.avviaReportIntegrita(idKit);
            return false;
        }
        return azione === "esporta";
    },

    /// IST-648: il testo della domanda, da statoReportPrimaDiCorreggo. La data va in rosso se il report
    /// ha piu' di due ore, come nella riapertura del report; l'assenza del report sempre.
    testoReportPrimaDiCorreggo(stato) {
        const domanda = "Prima di esportare per Correggo, hai fatto il Report Integrità?";
        let riga;
        if (stato != null && stato.fatto) {
            const stile = stato.vecchio ? "color:#b00020;font-weight:700;" : "color:#111;";
            riga = "Ultimo report di questa lavorazione: <span style=\"" + stile + "\">" + this._formatReportDate(stato.data) + "</span>";
        }
        else {
            riga = "<span style=\"color:#b00020;font-weight:700;\">Per questa lavorazione non c'è un Report Integrità salvato.</span>";
        }
        return domanda + "<br><span style=\"font-weight:normal;\">" + riga + "</span>";
    },

    /// I20-1056, lotto 5: "Vai a segnalazioni" dall'avviso: il report non parte, si apre il menabo'
    /// come dal suo pulsante e poi la schermata di tutto il documento, con la lettura appena fatta.
    /// I filtri del menabo' si aspettano: hanno un loro caricamento, che coprirebbe la schermata.
    async vaiASegnalazioniDalReport(lette) {
        try {
            jsIndexControls.changeImage($("#menaboTab"));
            jsIndexControls.changeSubMenu($("#menaboTab").attr("subTab"));
            await filtriJs.visualizzaHomePageFiltri();
        }
        catch (err) {
            console.error("Menabo' non aperto dall'avviso delle segnalazioni:", err);
        }
        await SchermataSegnalazioni.apri({ lette });
    },

    /// I20-1056, lotto 5: i numeri di segnalazioni accanto ai record dei pannelli Cambiati ed
    /// Eliminati, dalla lettura dell'avviso. Solo quei record: nessuno entra nel report per le sole
    /// segnalazioni. Senza lettura (non riuscita) si tolgono anche quelli salvati, che sarebbero
    /// vecchi.
    assegnaSegnalazioniAlReport(report, lette) {
        if (report == null) {
            return;
        }
        try {
            const records = [].concat(report.recordCambiati || [], report.recordUsciti || []);
            const conSegnalazioni = SchermataSegnalazioni.assegnaAiRecord(records, Array.isArray(lette) ? lette : []);
            console.log("Report integrità: " + conSegnalazioni + " record con segnalazioni di impaginazione");
        }
        catch (err) {
            console.error("Segnalazioni non assegnate ai record del report:", err);
        }
    },

    /// I20-1056, lotto 5: alla chiusura della scheda aperta dal report, il numero del record si
    /// rilegge dal suo box: nella scheda le segnalazioni si possono risolvere.
    _aggiornaSegnalazioniDelRecord(record, box) {
        try {
            const riepilogo = SchermataSegnalazioni.riepilogoVoci(Segnalazioni.leggiDalBox(box));
            if (riepilogo != null) {
                record.segnalazioniImpaginazione = riepilogo;
            }
            else {
                delete record.segnalazioniImpaginazione;
            }
        }
        catch (err) {
            console.error("Segnalazioni del record non rilette:", err);
        }
    },

    /// IST-664: la scheda ref ha cambiato le voci del bollino di un box (ricontrolli all'apertura: CSF-013
    /// non piu' vere, segnalazioni sul dato spente). Con il report aperto la riga del box, ritrovata per
    /// dna come per i box rifatti, rilegge il numero delle segnalazioni dal bollino e il report si
    /// ridisegna. E' il canale leggero: niente server, niente preanalisi, niente file; il report chiuso
    /// riprende i numeri dai bollini quando si riapre. Tace con la scheda aperta dal report (che si
    /// ricontrolla alla chiusura), durante un'azione del report e nella vista whitelist. Torna quante
    /// righe ha aggiornato.
    vociDelBoxCambiate(box) {
        try {
            if (!this.reportIntegritaAperto() || this.schedaDalReportAperta() || this.azioneReportInCorso()) {
                return 0;
            }
            const state = this._confrontoReportState;
            if (state == null || state.report == null || state.activeList === "whitelist") {
                return 0;
            }
            const abbinati = this._righeDeiBoxRifatti(this._boxRifattiConDna([box]));
            abbinati.forEach(abbinato => this._aggiornaSegnalazioniDelRecord(abbinato.record, abbinato.box));
            if (abbinati.length > 0) {
                this._refreshConfrontoReportUi();
            }
            return abbinati.length;
        }
        catch (err) {
            console.error("Voci del box cambiate non riportate nel report:", err);
            return 0;
        }
    },

    //I20-981: il confronto del Report Integrita', box per box.
    //Prima questa funzione serviva due flussi: il report e il "Fix integrità" senza report.
    //Il secondo e' stato rimosso dal picker su richiesta, e con lui sono spariti il ramo che
    //metteva i bollini in pagina e quello che scaricava le schede dal server
    //(getSchedeRefsMassivo), che nel report non si e' mai usato. Resta il confronto sulla lista
    //locale, che il chiamante ha appena verificato o riscaricato.
    /// Applica il confronto alla mappa dell'impaginato, appoggiandosi a
    /// reportConfronti.js per le differenze sui campi osservati dall'agenzia. 359 righe.
    /// I20-1056, lotto 5: letteSegnalazioni e' la lettura dei bollini fatta all'avvio, che da' i
    /// numeri accanto ai record; null se non e' riuscita.
    /// TASK-22d7fad2: derivatiRimossi sono gli idLavRec dei box derivati che il server non registra
    /// piu' (avvio.derivatiNonRegistrati): non hanno una scheda, e finiscono fra i box da eliminare.
    async applicaConfronto(mappa, letteSegnalazioni = null, versioniPrecedenti = null, derivatiRimossi = null) {
        console.log(mappa);
        showLoading("Controllo dei box in pagina per ricerca differenze...");
        await Utility.sleep(10);
        //la mappa ha una struttura:
        //1: (3) [{…}, {…}, {…}]
        //dove la chiave è il numero di pagina, dentro tutte le ref a quella pagina
        //una ref ha poi struttura:
        // bounds: (4)[33.999999999999524, 4.9999981350347795, 112.39999999999935, 70.99999813503479]
        // codice: "5329719"
        // codiceGruppo: "5329719,5365965,5365999,5633416,6344292,6927108,6927146"
        // foto: (3)[{… }, {… }, {… }]
        // infoDescrizione: null
        // match: false
        // pagina: "1"
        // paginaAttuale: "1"
        // puntoCentrale: (2)[37.99999813503478, 73.19999999999945]
        // ref: { }
        // refId: 3466160
        // stato: 1

        indesignEvents.setBusy(true);

        const inizioConfronto = Date.now();

        //I20-981: due indici costruiti una volta sola. Prima, per ogni box in pagina, si
        //riscorreva tutta la mappa e si rifiltrava tutta la lista del kit: su un volantino sono
        //centinaia di box per migliaia di record, e il lavoro cresceva col quadrato.
        var boxPerCodiceGruppo = {};
        for (var key in mappa) {
            var listaRefPagina = mappa[key];
            for (var i = 0; i < listaRefPagina.length; i++) {
                var refPagina = listaRefPagina[i];
                var cgPagina = refPagina.codiceGruppo != null ? refPagina.codiceGruppo.toString() : "";

                if (boxPerCodiceGruppo[cgPagina] == null) {
                    boxPerCodiceGruppo[cgPagina] = [];
                }

                boxPerCodiceGruppo[cgPagina].push({
                    elMappa: refPagina,
                    elementoPaginaMappa: listaRefPagina,
                    numeroPagina: key.toString()
                });
            }
        }

        //Le presenze da confrontare: codice gruppo e idRec insieme, perche' lo stesso codice puo'
        //comparire piu' volte con idRec diversi (flusso-impaginazione-indesign, identita' della
        //presenza impaginata).
        var presenze = [];
        var presenzeViste = {};
        for (var key in mappa) {
            var listaRef = mappa[key];
            for (var i = 0; i < listaRef.length; i++) {
                var ref = listaRef[i];
                var idRecNorm = null;
                if (ref.idRec != null && ref.idRec !== "" && !isNaN(parseInt(ref.idRec))) {
                    idRecNorm = parseInt(ref.idRec);
                }

                //TASK-22d7fad2: un box derivato e' una presenza a se', col suo idLavRec.
                var idLavRecNorm = DnaBox.idLavRecDi(ref);

                var chiavePresenza = (ref.codiceGruppo != null ? ref.codiceGruppo : "") + "|" + (idRecNorm != null ? idRecNorm : "") + (idLavRecNorm > 0 ? "|" + idLavRecNorm : "");
                if (presenzeViste[chiavePresenza]) {
                    continue;
                }

                presenzeViste[chiavePresenza] = true;
                presenze.push({ codiceGruppo: ref.codiceGruppo, idRec: idRecNorm, idLavRec: idLavRecNorm });
            }
        }

        if (presenze.length == 0) {
            messaggioUtente("Code IDX-40 Confronto: Nessun elemento trovato in pagina", "warning");
            hideLoading();
            indesignEvents.setBusy(false);
            return;
        }

        //recuperiamo dalla lista scaricata le schedeRefs con i codici gruppo presenti in pagina
        var lista = readFile(Utility.percorsoListaKit(idKitLavorazione));
        if (lista == null || lista.records == null) {
            messaggioUtente("Code IDX-165 Confronto: lista del kit non disponibile in locale", "error", false, 10);
            hideLoading();
            indesignEvents.setBusy(false);
            return;
        }

        var recordsPerCodiceGruppo = {};
        for (var i = 0; i < lista.records.length; i++) {
            var recordLista = lista.records[i];
            var cgRecord = recordLista.recordInTracciato["Scatto.CodiceGruppo"] != null
                ? recordLista.recordInTracciato["Scatto.CodiceGruppo"].toString()
                : "";

            if (recordsPerCodiceGruppo[cgRecord] == null) {
                recordsPerCodiceGruppo[cgRecord] = [];
            }

            recordsPerCodiceGruppo[cgRecord].push(recordLista);
        }

        //TASK-17651a1c: gli idRec della lista dicono quali box sono stati impaginati su questa
        //lista. Un box copiato da un documento di un'altra area ha gli idRec di quella, e si
        //abbina per solo codice gruppo.
        var idRecDellaLista = reportIntegritaAvvio.idRecDellaLista(lista.records, r => getIdRecFromItemRef(r.recordInTracciato));
        var schedePerCodiceGruppo = {};

        //I20-981: le differenze sui campi osservati dall'agenzia si calcolano una volta sola, su
        //tutta la lista, e si agganciano poi alla presenza giusta. Non cambiano l'aspetto del box,
        //quindi l'analisi di integrita' non le vede: e' l'unico posto dove l'operatore le incontra.
        var differenzeConfronto = {};
        try {
            const campiOsservati = ReportIntegrita.campiOsservatiConfronto();
            if (campiOsservati.length > 0) {
                differenzeConfronto = reportConfronti.indicizzaPerPresenza(
                    reportConfronti.confrontoConSeStessa(lista.records, campiOsservati));
            }
        }
        catch (exConfronto) {
            console.error("Differenze sui campi osservati non calcolate:", exConfronto);
        }

        var schedeRefs = [];
        for (var i = 0; i < presenze.length; i++) {
            var presenza = presenze[i];

            //TASK-22d7fad2: la lista del kit porta i meta dell'originale. Un box derivato ha i
            //suoi: la sua scheda si chiede al server, con l'idLavRec. Quello che il server non
            //registra piu' resta senza scheda, e sotto finisce fra i box da eliminare.
            if (presenza.idLavRec > 0) {
                var recordsDerivato = null;
                if ((derivatiRimossi || []).indexOf(presenza.idLavRec) < 0) {
                    recordsDerivato = await ReportIntegrita._leggiSchedaRefAggiornata(presenza.codiceGruppo, presenza.idRec != null ? presenza.idRec : 0, presenza.idLavRec);
                    if (recordsDerivato == null) {
                        messaggioUtente("Code IDX-167 Scheda del box derivato " + presenza.codiceGruppo + " non letta: il box compare fra quelli da eliminare, rilanciare il report prima di toglierlo", "warning", false, 10);
                    }
                }
                schedeRefs.push({ records: recordsDerivato || [], idLavRec: presenza.idLavRec });
                continue;
            }

            var candidati = recordsPerCodiceGruppo[presenza.codiceGruppo] || [];

            //TASK-17651a1c: i box con un idRec estraneo alla lista prendono tutti i record del
            //loro codice gruppo, in una sola scheda per codice gruppo anche se gli idRec copiati
            //sono piu' d'uno: con due schede lo stesso box si confronterebbe due volte.
            if (reportIntegritaAvvio.idRecEstraneo(presenza.idRec, idRecDellaLista)) {
                var cgEstraneo = String(presenza.codiceGruppo);
                if (!schedePerCodiceGruppo[cgEstraneo]) {
                    schedePerCodiceGruppo[cgEstraneo] = true;
                    schedeRefs.push({ records: candidati, perCodiceGruppo: true });
                }
                continue;
            }

            schedeRefs.push({
                records: candidati.filter(r => {
                    if (presenza.idRec == null) {
                        return true;
                    }

                    return getIdRecFromItemRef(r.recordInTracciato) === presenza.idRec;
                })
            });
        }

        await impaginaSingoliConfrontati(schedeRefs);

        async function impaginaSingoliConfrontati(schedeRefs){
            try {
                console.log("Schede refs recuperate per confronto:");
                console.log(schedeRefs);

                if (schedeRefs != null && schedeRefs.length > 0) {
                    var reportObj ={
                        recordCambiati: [],
                        recordUsciti: [],
                        recordConErrori: [],
                        recordGiusti: [],
                        errori : []
                    }

                    //IST-607: i bollini dell'export Correggo si leggono una volta per pagina in tutto il giro.
                    var bolliniPerPagina = new Map();

                    var duplicateGroups = {};
                    for (var keyDup in mappa) {
                        var listaDup = mappa[keyDup] || [];
                        for (var d = 0; d < listaDup.length; d++) {
                            var refDup = listaDup[d];
                            var idRecDup = refDup.idRec != null && !isNaN(parseInt(refDup.idRec)) ? parseInt(refDup.idRec) : "";
                            var dupKey = [refDup.codiceGruppo || "", idRecDup].join("|");
                            //TASK-22d7fad2: originale e derivato non sono duplicati l'uno dell'altro;
                            //due copie dello stesso derivato si'.
                            if (DnaBox.idLavRecDi(refDup) > 0) {
                                dupKey += "|" + DnaBox.idLavRecDi(refDup);
                            }
                            if (duplicateGroups[dupKey] == null) {
                                duplicateGroups[dupKey] = [];
                            }
                            duplicateGroups[dupKey].push(refDup);
                        }
                    }

                    for (var dupKey in duplicateGroups) {
                        var gruppoDup = duplicateGroups[dupKey];
                        if (gruppoDup.length <= 1) {
                            continue;
                        }

                        for (var gd = 0; gd < gruppoDup.length; gd++) {
                            gruppoDup[gd].duplicateInfo = {
                                key: dupKey,
                                total: gruppoDup.length,
                                index: gd + 1,
                                refId: gruppoDup[gd].refId != null ? gruppoDup[gd].refId : "",
                                instanceId: dupKey + "|" + (gruppoDup[gd].refId != null ? gruppoDup[gd].refId : "") + "|" + (gd + 1)
                            };
                        }
                    }

                    for (var i = 0; i < schedeRefs.length; i++) {
                        var schedaRef = schedeRefs[i];

                        if (schedaRef.records == null || schedaRef.records.length == 0) {
                            //la seguente scheda ref ha riportato un errore o warning. Probabilmente la ref non esiste più nel tracciato
                            //a causa di un cambio di lista.
                            continue;
                        }


                        var codiceGruppo = schedaRef.records[0].recordInTracciato["Scatto.CodiceGruppo"].toString();
                        var idRecScheda = getIdRecFromItemRef(schedaRef.records[0].recordInTracciato);

                        var elementiDaAnalizzare = (boxPerCodiceGruppo[codiceGruppo] || []).filter(candidato => {
                            //TASK-17651a1c: la scheda di un derivato arriva dal server e segue la
                            //regola di sempre; per le altre un idRec estraneo alla lista va solo
                            //con la scheda per codice gruppo.
                            var idRecLista = DnaBox.idLavRecDi(schedaRef) > 0 ? null : idRecDellaLista;
                            if (!reportIntegritaAvvio.boxDellaScheda(candidato.elMappa.idRec, idRecScheda, schedaRef.perCodiceGruppo === true, idRecLista)) {
                                return false;
                            }

                            //TASK-22d7fad2: la scheda di un derivato vale per il suo box, quella
                            //della lista per i box che non sono derivati.
                            return DnaBox.idLavRecDi(candidato.elMappa) === DnaBox.idLavRecDi(schedaRef);
                        });

                        if (elementiDaAnalizzare.length === 0) {
                            console.log("Mismatch tra schedeRef e mappa durante il confronto per il codice gruppo: " + codiceGruppo);
                        }

                        for (var em = 0; em < elementiDaAnalizzare.length; em++) {
                            var matchMappa = elementiDaAnalizzare[em];
                            var elMappa = matchMappa.elMappa;
                            var elementoPaginaMappa = matchMappa.elementoPaginaMappa;
                            var numeroPagina = matchMappa.numeroPagina;

                            elMappa.match = true;

                            var resAnalisi = null;
                            if (elementoPaginaMappa != null && numeroPagina != null) {
                                console.log("Preanalisi ref confronto per codice gruppo: " + codiceGruppo + " a pagina " + numeroPagina);
                                resAnalisi = await ReportIntegrita.preAnalisiBoxMappato(schedaRef.records, elMappa, null, bolliniPerPagina);
                            }

                            //Le differenze sui campi osservati diventano segnalazioni della
                            //referenza, marcate con l'origine: nella riga stanno in un riquadro
                            //loro, e il Fix non si offre per quelle, perche' in pagina non c'e'
                            //niente da rifare.
                            var confrontoPresenza = reportConfronti.differenzePerPresenza(
                                differenzeConfronto, codiceGruppo, idRecScheda);

                            if (confrontoPresenza != null && confrontoPresenza.differenze.length > 0) {
                                if (resAnalisi == null) {
                                    resAnalisi = { differenze: [], errors: [] };
                                }

                                resAnalisi.differenze = resAnalisi.differenze || [];

                                confrontoPresenza.differenze.forEach(function (d) {
                                    resAnalisi.differenze.push({
                                        label: d.etichetta,
                                        difference: (d.prima || "(vuoto)") + " \u2192 " + (d.adesso || "(vuoto)"),
                                        origine: "confronto"
                                    });
                                });
                            }

                            var recordReport = {
                                elementoMappa: elMappa,
                                inddId: elMappa.refId != null ? elMappa.refId : null,
                                codiceGruppo: codiceGruppo,
                                schedaRef: schedaRef,
                                preAnalisi: resAnalisi,
                                numeroPagina: numeroPagina,
                                elementoPaginaMappa: elementoPaginaMappa
                            }

                            //TASK-17651a1c: il box copiato da un'altra lista si rifa' col record
                            //di questa, e il Fix lo ritrova con l'idRec di questa.
                            if (schedaRef.perCodiceGruppo === true) {
                                recordReport.idRecDallaLista = idRecScheda;
                            }

                            if (elMappa.duplicateInfo != null) {
                                recordReport.duplicateInfo = {
                                    key: elMappa.duplicateInfo.key,
                                    total: elMappa.duplicateInfo.total,
                                    index: elMappa.duplicateInfo.index,
                                    refId: elMappa.duplicateInfo.refId,
                                    instanceId: elMappa.duplicateInfo.instanceId,
                                    resolvedCount: 0
                                };
                            }

                            if (recordReport.duplicateInfo != null) {
                                if (resAnalisi == null) {
                                    resAnalisi = { differenze: [], errors: [] };
                                    recordReport.preAnalisi = resAnalisi;
                                }

                                resAnalisi.differenze = resAnalisi.differenze || [];
                                resAnalisi.differenze.push({
                                    label: "Duplicato",
                                    difference: "box duplicato: istanza " + recordReport.duplicateInfo.index + " di " + recordReport.duplicateInfo.total
                                });
                            }

                            if (recordReport.duplicateInfo != null) {
                                reportObj.recordCambiati.push(recordReport);
                            }
                            else if (resAnalisi != null && resAnalisi.errors.length > 0) {
                                reportObj.recordConErrori.push(recordReport);
                            }
                            else if (resAnalisi != null && resAnalisi.differenze.length > 0) {
                                reportObj.recordCambiati.push(recordReport);
                            }
                            else if (resAnalisi != null && resAnalisi.differenze.length == 0) {
                                reportObj.recordGiusti.push(recordReport);
                            }
                        }
                    }

                    //adesso scorriamo tutte le ref in mappa e vediamo quali non sono state processate (match = false)
                    for (var key in mappa) {
                        var listaRef = mappa[key];
                        for (var i = 0; i < listaRef.length; i++) {
                            var ref = listaRef[i];
                            if (!ref.match) {
                                //lo aggiungiamo ai record usciti
                                var recordUscito = {
                                    elementoMappa: ref,
                                    inddId: ref.refId != null ? ref.refId : null,
                                    codiceGruppo: ref.codiceGruppo,
                                    schedaRef: null,
                                    preAnalisi: null,
                                    numeroPagina: key,
                                    elementoPaginaMappa: listaRef
                                };

                                if (ref.duplicateInfo != null) {
                                    recordUscito.duplicateInfo = {
                                        key: ref.duplicateInfo.key,
                                        total: ref.duplicateInfo.total,
                                        index: ref.duplicateInfo.index,
                                        refId: ref.duplicateInfo.refId,
                                        instanceId: ref.duplicateInfo.instanceId,
                                        resolvedCount: 0
                                    };
                                }

                                reportObj.recordUsciti.push(recordUscito);
                            }
                        }
                    }

                    //I20-1124: le versioni precedenti: con un box in pagina sono cloni da eliminare, senza
                    //sono da riportare in pagina o da eliminare, e stanno fra i modificati.
                    ReportIntegrita.aggiungiVersioniPrecedenti(reportObj, versioniPrecedenti, mappa);


                    hideLoading();
                    console.log(reportObj);

                    var statisticheHash = cacheHashFoto.statistiche();
                    console.log("Report integrità: confronto di " + schedeRefs.length + " presenze in "
                        + ((Date.now() - inizioConfronto) / 1000).toFixed(1) + " s"
                        + " (hash foto: " + statisticheHash.richieste + " richiesti, "
                        + statisticheHash.risposte + " riusati dalla cache)");

                    var reportFilePath = ReportIntegrita.percorsoFileReport(idKitLavorazione);
                    messaggioUtente("Report integrità creato con successo: " + reportFilePath, "success", false, 10);
                    ReportIntegrita.assegnaSegnalazioniAlReport(reportObj, letteSegnalazioni);
                    ReportIntegrita.compilaReportConfronto(reportObj);

                    //I20-981: il csv nasce da solo insieme al report. Solo qui, che e' l'unico
                    //posto dove un report viene creato: riaprire un report gia' fatto o rinfrescare
                    //l'interfaccia non deve produrre altri file.
                    await ReportIntegrita.scaricaReportConfrontoCsv(reportObj, { automatico: true });
                }
            }
            catch (ex) {
                console.error(ex);
                messaggioUtente("Code IDX-41 Errore generico durante l'impaginazione del confronto: " + ex.toString(), "error");
                hideLoading();
                indesignEvents.setBusy(false);
            }
        }
    },

    /// La regola di chiusura: un report aperto descrive un documento preciso, e se l'operatore
    /// passa a un altro file, o li chiude tutti, va chiuso senza chiedere niente.
    /// I20-1014: la decisione stava in events.js, che ora si limita a chiamare questa a
    /// intervalli col documento attivo; il "quando" e' deveChiudereReport di avvio.js.
    /// I20-1234: il report si ricorda per il suo documento, e tornandoci si riapre (riprendiDelDocumento).
    chiudiSeNonValePiu(documentoAttuale) {
        if (!this.reportIntegritaAperto()) {
            return false;
        }
        if (reportIntegritaAvvio.deveChiudereReport(this.documentoDelReport(), documentoAttuale)) {
            const stato = this._confrontoReportState || {};
            this._lasciatoAlDocumento = {
                documento: this.documentoDelReport(),
                idKit: typeof idKitLavorazione !== "undefined" ? idKitLavorazione : null,
                activeList: stato.activeList || "report",
                activeTab: stato.activeTab || 0
            };
            this.chiudiReportIntegrita("lo ritrovi tornando sul suo documento");
            return true;
        }
        return false;
    },

    /// I20-1234: il report chiuso dal cambio di documento: { documento, idKit, activeList, activeTab }.
    /// Uno solo: un report alla volta. Quello chiuso dall'operatore non si ricorda.
    _lasciatoAlDocumento: null,

    /// I20-1234: l'operatore e' tornato sul documento del report chiuso dal cambio di documento: si
    /// riapre il report salvato della lavorazione come "Apri" su un report esistente, con le
    /// segnalazioni di adesso accanto ai record, nella forma che vale per il pannello. Niente domande
    /// dell'avvio e niente confronto: e' lo stesso report che era aperto. Restituisce true se si e' riaperto.
    riprendiDelDocumento() {
        const lasciato = this._lasciatoAlDocumento;
        if (lasciato == null || this.reportIntegritaAperto()) {
            return false;
        }
        const attuale = typeof indesignEvents !== "undefined" && indesignEvents != null ? (indesignEvents.lastActiveDocument || "") : "";
        if (String(attuale) === "" || String(attuale) !== String(lasciato.documento)) {
            return false;
        }
        this._lasciatoAlDocumento = null;

        const kit = typeof idKitLavorazione !== "undefined" ? idKitLavorazione : null;
        if (kit == null || lasciato.idKit == null || String(kit) !== String(lasciato.idKit)) {
            return false;
        }
        const reportLocale = this.leggiReportIntegritaLocale(kit);
        if (reportLocale == null || reportLocale.report == null) {
            return false;
        }

        //La lettura dei bollini fatta dall'avvio del documento, appena prima, se c'e': rileggere tutto il
        //documento rallentava il ritorno.
        let lette = null;
        let riusata = false;
        try {
            if (typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null) {
                lette = SchermataSegnalazioni.letturaRecente(null);
                riusata = lette != null;
                if (lette == null) {
                    lette = SchermataSegnalazioni.letturaControllata(null);
                }
            }
        }
        catch (err) {
            lette = null;
        }
        this.assegnaSegnalazioniAlReport(reportLocale.report, lette);
        this.compilaReportConfronto(reportLocale.report, {
            wrapper: reportLocale,
            skipSave: true,
            activeList: lasciato.activeList || "report",
            activeTab: lasciato.activeTab || 0
        });
        return true;
    },
};

//L'interfaccia sta in pannelli.js, ma e' lo stesso oggetto: vedi l'intestazione.
Object.assign(ReportIntegrita, require('./pannelli'));

module.exports = ReportIntegrita;
