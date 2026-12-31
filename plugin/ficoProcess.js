const XMLHttpRequestClient = require('./XMLHttpRequestClient');
const { app, ExportFormat, LocationOptions, FitOptions, CoordinateSpaces, AnchorPoint } = require('indesign');
const path = require('path');
const DnaBox = require('./dnaBox');
const EsportazioneCorreggo = require('./esportazioneCorreggo');
//TASK-2a519749: i kit maschera (canali e aree proxy): avvio con la scelta dei membri e propagazione dell'export.
const KitProxy = require('./kitProxy');
//TASK-4a7463f3: i tipi di export della lavorazione aperta, riletti da Istanta.
const TipiExportLavorazione = require('./tipiExportLavorazione');
/// I20-1002: il dialogo con Istanta su promo, kit e lavorazioni, e l'esportazione dei
/// materiali. "Fico" e' il nome del servizio lato Istanta.
///
/// Quattro mestieri: scaricare i dati di contesto (aree, canali, formati, tipi di export, promo
/// aperte), sapere su cosa si sta lavorando, cercare e aprire un kit, esportare.
///
/// I quattro get*LavorazioneCorrente sono la risposta alla domanda "su cosa sto lavorando" e li
/// chiede mezzo Plugin. Era stato proposto di portarli in un file loro, caricabile sotto Node
/// perche' leggono solo metaLavorazioneCorrente: l'operatore ha valutato e scartato la proposta
/// come non abbastanza utile. Annotato qui perche' non venga riproposta.
const FicoProcess=
{    
    errorScaricamentoFicoDataCallback:null,
    successScaricamentoFicoDataCallback:null,
    sourceAree:null,
    sourceCanali:null,
    sourceFormati:null,
    sourceTipiExport:null,
    listaPromoAperte:[],
    cacheKitSearchResult:null,
    cacheKitFilterResult:null,
    datiFicoScaricati:false,
    abortExport:false,
    /// TASK-b3447241: interruttore per le prove dell'export verso Correggo, da tenere a false. A true l'export
    /// CORREGGO fa i suoi controlli e crea il PDF nella cartella export, accanto al JSON dei dati che manderebbe
    /// (<nome del PDF>_correggo.json), ma non svuota il volantino su Fidelity e non invia niente: niente arriva
    /// a Fidelity, a Correggo ne' a Correggo4. Si accende qui o, per una prova sola, dalla console del Plugin
    /// con ficoProcess.provaSenzaInvioCorreggo = true (vale fino al ricaricamento).
    provaSenzaInvioCorreggo:false,
    listaElementiMateriali:[],
    /// { meta, formatoDetails, canaleDetails, areaDetails, idLavorazione } della lavorazione aperta.
    metaLavorazioneCorrente:{},
    /// TASK-4a7463f3: i guid dei tipi di export che la tendina della scheda Esporta mostra adesso; null se non e'
    /// ancora stata disegnata.
    tipiExportMostrati:null,
    /// TASK-a9aae73c: vero mentre il pulsante accanto alla tendina rilegge i tipi di export da Istanta.
    risincronizzazioneTipiExportInCorso:false,
    /// TASK-2a519749: la finestra di avvio di un kit maschera aperta: { elemento, maschera, guidPromo, stato,
    /// inAvvio }, null se chiusa. Lo stato sta qui e non nel DOM: la finestra si ridisegna da qui a ogni mossa.
    sceltaMascheraCorrente:null,
    /// TASK-fa294d39: la casella "Esporta solo pilota" della scheda Esporta, per l'export Correggo di una lavorazione
    /// maschera: true accesa (solo il pilota), false spenta (tutti i kit). Parte accesa.
    soloPilotaKitProxy:true,
    /// TASK-fa294d39: la lavorazione per cui vale soloPilotaKitProxy.
    lavorazioneSoloPilotaKitProxy:null,
    /// Scarica da Istanta tutto il set di dati fico. Da richiamare ogni volta che lo si vuole
    /// aggiornare.
    init:function(succesCbk, errorCbk)
    {
        //Inizializza FICO PRocess scaricando tutti i dati da Istanta
        //Funzione da richiamare ogniqualvolta si voglia aggiornare il set di dati fico
        this.errorScaricamentoFicoDataCallback=errorCbk;
        this.successScaricamentoFicoDataCallback=succesCbk;

        this.scaricaFicoData(true);
    },
    checklavorazioneSelezionata:async function()
    {
        //VAriabile globale
        idKitLavorazione = 0;

        //I20-1061: la voce si cerca nel file di questa macchina, poi in quelli delle altre; se c'e'
        //solo altrove viene copiata qui, e la lavorazione si carica senza passare dalla ricerca kit.
        //Resta sincrona fino a idKitLavorazione: initDocumentInLavorazione non aspetta questa funzione.
        let voceLavorazione = Utility.voceLavorazione(pathLavorazione, idMacchina(), app.activeDocument.name, libroDelDocumentoInLavorazione(app.activeDocument.name));
        let file = voceLavorazione != null ? [voceLavorazione] : [];
        
        if(file != null){
            //console.log(file);
            let refFileLavorazione = file;
            //console.log(resFileValorazione);
            if (refFileLavorazione.length >= 1)
            {
                //La lavorazione è stata trovata
                idKitLavorazione = refFileLavorazione[0].id;
                            
                let metaObj=JSON.parse(refFileLavorazione[0].details.meta);
                let titoloKit = metaObj.titolo || "";
                let titoloKitTroncato = titoloKit.length > 50 ? titoloKit.substring(0, 50) + "..." : titoloKit;
                $("#nomeKitInLavorazione").text(titoloKitTroncato).attr("title", titoloKit);

                if (this.sourceFormati == null || this.sourceCanali == null || this.sourceAree == null || this.sourceTipiExport == null) {
                    await ficoProcess.scaricaFicoData(true);
                }
                let formatoObj = this.sourceFormati.find(f=>f.guidID == metaObj.guidFormato);
                let canaleObj = this.sourceCanali.find(c=>c.guidID == metaObj.guidCanale);
                let areaObj = this.sourceAree.find(a=>a.guidID == metaObj.guidArea);
                if (formatoObj!=null)
                {
                    this.metaLavorazioneCorrente = {meta:metaObj, formatoDetails:formatoObj, canaleDetails:canaleObj, areaDetails:areaObj, idLavorazione:refFileLavorazione[0].id};
                }
                //TASK-a9aae73c: la tendina dei tipi di export si disegna quando arrivano i dati di contesto, e la
                //lavorazione puo' essere letta dopo: al primo documento aperto, o quando si inizia un kit.
                this.allineaTendinaTipiExport();
                //TASK-fa294d39: la casella Esporta solo pilota segue la lavorazione aperta.
                this.aggiornaSoloPilotaKitProxy();
                console.log("Lavorazione trovata: " + idKitLavorazione);

                if (formatoObj == null || canaleObj == null || areaObj == null)
                    return false;
            }
            else
            {
                console.log("Lavorazione non trovata");
                return false;
            }
        }
        else
        {
            console.log("File inseistente e quindi lavorazione non trovata");
            return false;
        }

        return true;

    },
    /// Il tipo della lavorazione aperta: 1 Volantino, 2 PoP. Zero se non c'e' lavorazione.
    /// E' da qui che tutto il Plugin sa che cosa sta facendo.
    getTipoLavorazioneCorrente:function()
    {
        if (this.metaLavorazioneCorrente!=null)
        {
            if (this.metaLavorazioneCorrente.formatoDetails!=null)
                return this.metaLavorazioneCorrente.formatoDetails.tipo;
        }
        
        return 0;
    },
    getFormatoLavorazioneCorrente:function()
    {
        if (this.metaLavorazioneCorrente!=null)
        {
            if (this.metaLavorazioneCorrente.formatoDetails!=null)
                return this.metaLavorazioneCorrente.formatoDetails;
        }
        
        return 0;
    },
    getCanaleLavorazioneCorrente:function()
    {
        if (this.metaLavorazioneCorrente!=null)
        {
            if (this.metaLavorazioneCorrente.canaleDetails!=null)
                return this.metaLavorazioneCorrente.canaleDetails;
        }
        
        return 0;
    },

    getAreaLavorazioneCorrente:function()
    {
        if (this.metaLavorazioneCorrente!=null)
        {
            if (this.metaLavorazioneCorrente.areaDetails!=null)
                return this.metaLavorazioneCorrente.areaDetails;
        }
        
        return 0;
    },

    // scaricaFicoData:function(force) 
    // {
    //     if (userLoggedDetails!=null)
    //     {       
    //         //Se non sono loggato è inutile fare la ricerca di fico data, rimbalzerei
    //         console.log("scarica Fico DATA " + [this.datiFicoScaricati,force]);
    //         if (!this.datiFicoScaricati || force)
    //         {
    //             console.log("scaricaFicoData");
                
    //             sourceAree=null;
    //             sourceCanali=null;
    //             sourceFormati=null;
    //             sourceTipiExport=null;
    //             pluginMiddleware.customPluginDB = null;
    //             pluginMiddleware.getCustomPlugin().then((result) => {
    //                 //Inizia la catena di scaricamento
    //                 this.refreshPromo();
    //             }).catch((err) => {
    //                 messaggioUtente("Code FIP-00 Errore generico durante il caricamento dei dati plugin di agenzia", "error");
    //                 console.log(err);
    //                 if (this.errorScaricamentoFicoDataCallback != null) {
    //                     this.errorScaricamentoFicoDataCallback(err);
    //                 }
    //             });
    //         }
    //     }
    //     else
    //     {
    //         this.datiFicoScaricati=false;
    //     }
    
    // },    


    scaricaFicoData: async function (force) {
        if (userLoggedDetails != null) {
            console.log("scarica Fico DATA " + [this.datiFicoScaricati, force]);

            if (!this.datiFicoScaricati || force) {
                console.log("scaricaFicoData");

                sourceAree = null;
                sourceCanali = null;
                sourceFormati = null;
                sourceTipiExport = null;
                pluginMiddleware.customPluginDB = null;

                try {
                    await pluginMiddleware.getCustomPlugin();
                    //I20-1231: i bolli nofoto e fotonofound si rileggono con la configurazione, cosi' un
                    //file cambiato nell'archivio Loghi e bolli vale dal documento successivo.
                    if (typeof ReperimentoFoto !== "undefined") {
                        ReperimentoFoto.caricaBolliDiRipiego();
                    }

                    // Aspetta che refreshPromo finisca
                    await this.refreshPromo();
                }
                catch (err) {
                    messaggioUtente(
                        "Code FIP-00 Errore generico durante il caricamento dei dati plugin di agenzia",
                        "error",
                        false, 
                        5, 
                        true
                    );

                    console.log(err);

                    if (this.errorScaricamentoFicoDataCallback != null) {
                        this.errorScaricamentoFicoDataCallback(err);
                    }
                }
            }
        }
        else {
            this.datiFicoScaricati = false;
        }
    },

    requestFicoData: function (url, method = "GET") {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequestClient();

            xhr.onload = (objResult, parsed) => {
                try {
                    if (!parsed) {
                        objResult = JSON.parse(objResult);
                    }

                    resolve(objResult);
                }
                catch (e) {
                    reject(e);
                }
            };

            xhr.onreadystatechange = function () {
                if (xhr.readyState == 4 && xhr.status != 200) {
                    reject("Errore HTTP " + xhr.status + " su " + url);
                }
            };

            xhr.onerror = function () {
                reject("Errore di rete su " + url);
            };

            xhr.send(url, null, method);
        });
    },

    // refreshPromo:function()
    // {
    //     //Refresh promo
    //     let me=this;

    //     var endend = false;
    //     const xhr = new XMLHttpRequestClient();
    //     xhr.onload = (objResult, parsed) => {
    //         try {
    //             if (!parsed) {
    //                 objResult = JSON.parse(objResult);
    //             }

    //             me.listaPromoAperte=objResult;
    //             //console.log("promo aperte");
    //             //console.log(objResult);
    //             var menu = $("#kitPromoCmb").find("sp-menu");
    //             menu.empty();
    //             menu.append("<sp-menu-item value='0' selected>Seleziona una promo</sp-menu-item>");

    //             for(let p=0; p<objResult.length; p++)
    //             {
    //                 //console.log(">>>>" + objResult[p].nomePromo);
    //                 menu.append("<sp-menu-item value="+ objResult[p].guidID +">"+objResult[p].nomePromo+"</sp-menu-item>");
    //             }

    //             me.refreshFormati();

    //             menu.on("change", function(e)
    //             {
    //                 console.log("Evvai!");
    //                 kitPromoCmb_changed();
    //             });

    //         }
    //         catch (ex) {
    //             messaggioUtente("Code FIP-01 Errore generico durante il caricamento delle promo", "error");
    //             console.log(ex);
    //             if (me.errorScaricamentoFicoDataCallback!=null)
    //             {
    //                 me.errorScaricamentoFicoDataCallback(ex);
    //             }

    //         }
    //         finally {
    //             endend = true;
    //         }
    //     }

    //     xhr.onreadystatechange = function () {
    //         if (xhr.readyState == 4) {
    //             if (xhr.status == 200) {
    //                 //messaggioUtente("Richiesta completata con successo", "success");
    //             } else {
    //                 //messaggioUtente("impostaTendinaTracciato: Errore durante la richiesta dei tracciati: " + xhr.status, "error");
    //             }
    //         }
    //     };

    //     xhr.onerror = function () {
    //         //messaggioUtente("impostaTendinaTracciato: Errore di rete", "error");
    //         if (me.errorScaricamentoFicoDataCallback!=null)
    //         {
    //             me.errorScaricamentoFicoDataCallback("refreshPromo error generico");
    //         }
    //     };


    //     xhr.send("Tracciati/getPromoAperte", null, "GET");
    // },

    // refreshFormati:function()
    // {
    //     let me=this;

    //     var xhr = new XMLHttpRequestClient();
    //     xhr.onload = async (objResult, parsed) => 
    //     {
    //         try {

    //             if (!parsed) {
    //                 try{
    //                     objResult = JSON.parse(objResult);
    //                 }
    //                 catch(e){
    //                     messaggioUtente("Code FIP-02 Errore durante il parsing della risposta:" + e, "error");
    //                     return;
    //                 }
    //             }

    //             me.sourceFormati=objResult.content != null ? objResult.content : objResult;


    //             //Per il momento li impagino una sola volta
    //             let menuFormati = $("#kitFormatiCmb").find("sp-menu");
    //             menuFormati.empty();
    //             menuFormati.append("<sp-menu-item value=\"0\" selected>Seleziona Formato</sp-menu-item>");

    //             for (let i=0; i<me.sourceFormati.length; i++)
    //             {
    //                 let formato=me.sourceFormati[i];
    //                 menuFormati.append("<sp-menu-item value=\""+formato.guidID+"\">" + formato.titolo + "</sp-menu-item>");
    //             }         

    //             me.refreshCanali();

    //         }
    //         catch (e) {

    //             if (me.errorScaricamentoFicoDataCallback!=null)
    //             {
    //                 me.errorScaricamentoFicoDataCallback(e);
    //             }
    //         }


    //     }
    //     xhr.onreadystatechange = function () {};
    //     xhr.onerror = function () {

    //         if (me.errorScaricamentoFicoDataCallback!=null)
    //         {
    //             me.errorScaricamentoFicoDataCallback("refreshFormati error generico");
    //         }

    //     };
    //     xhr.send("FicoProcess/getFormati", null, "GET");
    // },
    // refreshCanali:function()
    // {
    //     let me=this;

    //     var xhr = new XMLHttpRequestClient();
    //     xhr.onload = async (objResult, parsed) => {
    //         try {
    //             try {
    //                 if (!parsed) {
    //                     try{
    //                         objResult = JSON.parse(objResult);
    //                     }
    //                     catch(e){
    //                         messaggioUtente("Code FIP-02 Errore durante il parsing della risposta:" + e, "error");
    //                         return;
    //                     }
    //                 }
    //                 me.sourceCanali = objResult;
    //                 console.log("sourceCanali");
    //                 console.log(objResult);

    //                 me.refreshAree();



    //             }
    //             catch (e) {
    //                 if (me.errorScaricamentoFicoDataCallback!=null)
    //                 {
    //                     me.errorScaricamentoFicoDataCallback(e);
    //                 }
    //             }

    //         }
    //         catch (e) {
    //             if (me.errorScaricamentoFicoDataCallback!=null)
    //             {
    //                 me.errorScaricamentoFicoDataCallback(e);
    //             }
    //         }
    //     }
    //     xhr.onreadystatechange = function () {};
    //     xhr.onerror = function () {
    //         if (me.errorScaricamentoFicoDataCallback!=null)
    //         {
    //             me.errorScaricamentoFicoDataCallback("refreshCanali error generico");
    //         }
    //     };

    //     xhr.send("ACPV/getCanali", null, "GET");
    // },
    // refreshAree:function()
    // {
    //     let me=this;

    //     var xhr = new XMLHttpRequestClient();
    //     xhr.onload = async (objResult, parsed) => {
    //         try {
    //             try {
    //                 if (!parsed) {
    //                     try{
    //                         objResult = JSON.parse(objResult);
    //                     }
    //                     catch(e){
    //                         messaggioUtente("Code FIP-02 Errore durante il parsing della risposta:" + e, "error");
    //                         return;
    //                     }
    //                 }
    //                 //console.log(objResult);
    //                 me.sourceAree = objResult;
    //                 console.log("sourceAree");

    //                 me.refreshTipiExport();

    //             }
    //             catch (e) {

    //                 if (me.errorScaricamentoFicoDataCallback!=null)
    //                 {
    //                     me.errorScaricamentoFicoDataCallback(e);
    //                 }
    //             }

    //         }
    //         catch (e) {
    //             if (me.errorScaricamentoFicoDataCallback!=null)
    //             {
    //                 me.errorScaricamentoFicoDataCallback(e);
    //             }
    //         }


    //     }

    //     xhr.onreadystatechange = function () {};
    //     xhr.onerror = function () {
    //         if (me.errorScaricamentoFicoDataCallback!=null)
    //         {
    //             me.errorScaricamentoFicoDataCallback("refreshAree error generico");
    //         }
    //     };

    //     xhr.send("ACPV/getAree", null, "GET");
    // },
    // refreshTipiExport:function()
    // {
    //     let me=this;

    //     var xhr = new XMLHttpRequestClient();
    //     xhr.onload = async (objResult, parsed) => {
    //         try {
    //             try {
    //                 if (!parsed) {
    //                     try{
    //                         objResult = JSON.parse(objResult);
    //                     }
    //                     catch(e){
    //                         messaggioUtente("Code FIP-02 Errore durante il parsing della risposta:" + e, "error");
    //                         return;
    //                     }
    //                 }
    //                 //console.log(objResult);
    //                 me.sourceTipiExport = objResult;
    //                 console.log("sourceTipiDiExport");
    //                 console.log(me.sourceTipiExport);

    //                 let menuTipiExport = $("#cmbTipiDiExport").find("sp-menu");
    //                 menuTipiExport.empty();
    //                 //menuTipiExport.append('<option value="0" selected>Seleziona tipo di esportazione disponibile</option>');
    //                 menuTipiExport.append("<sp-menu-item selected value=\"0\">Seleziona tipo di esportazione disponibile</sp-menu-item>");

    //                 for(let te=0; te<me.sourceTipiExport.content.length; te++)
    //                 {
    //                     let item = me.sourceTipiExport.content[te];
    //                     //menuTipiExport.append('<option value="'+item.guidID+'">'+item.titolo+'</option>');

    //                     if(me.tipoDiExportValido(item.guidID))
    //                     {
    //                         menuTipiExport.append("<sp-menu-item value=\""+item.guidID+"\">"+item.titolo+"</sp-menu-item>");
    //                     }
    //                 }

    //                 me.datiFicoScaricati=true;
    //                 if (me.successScaricamentoFicoDataCallback!=null)
    //                 {
    //                     me.successScaricamentoFicoDataCallback();
    //                 }

    //             }
    //             catch (e) {
    //                 if (me.errorScaricamentoFicoDataCallback!=null)
    //                 {
    //                     me.errorScaricamentoFicoDataCallback(e);
    //                 }
    //             }

    //         }
    //         catch (e) {
    //             if (me.errorScaricamentoFicoDataCallback!=null)
    //             {
    //                 me.errorScaricamentoFicoDataCallback(e);
    //             }
    //         }


    //     }

    //     xhr.onreadystatechange = function () {};
    //     xhr.onerror = function () {
    //         if (me.errorScaricamentoFicoDataCallback!=null)
    //         {
    //             me.errorScaricamentoFicoDataCallback("refreshTipiExport error generico");
    //         }
    //     };
    //     xhr.send("FicoProcess/getTipiDiExport", null, "GET");
    // },

    /// I20-1115: le promo del menu "Seleziona Kit" dalla piu' recente, secondo la data in cui sono
    /// state create in Istanta (dataRegistrazione); a parita' prima quella creata dopo (id piu' alto),
    /// e in fondo quelle senza data. getPromoAperte le restituisce senza ordine e il menu le mostrava
    /// cosi', le piu' vecchie in alto: per le ultime bisognava scorrere. Si ordina qui e non sul server
    /// perche' lo stesso elenco serve alla pagina web delle promo. Si lavora su una copia.
    ordinaPromoPerKit: function (lista) {
        if (!Array.isArray(lista)) {
            return [];
        }
        var tempo = function (promo) {
            var t = promo != null && promo.dataRegistrazione != null ? Date.parse(promo.dataRegistrazione) : NaN;
            return isNaN(t) ? null : t;
        };
        return lista.slice().sort(function (a, b) {
            var ta = tempo(a);
            var tb = tempo(b);
            if (ta !== tb) {
                if (ta == null) {
                    return 1;
                }
                if (tb == null) {
                    return -1;
                }
                return tb - ta;
            }
            return ((b && b.id) || 0) - ((a && a.id) || 0);
        });
    },

    refreshPromo: async function () {
        try {
            let objResult = await this.requestFicoData("Tracciati/getPromoAperte");

            //I20-1115: le ultime create in alto. Una risposta che non e' un elenco resta com'era.
            if (Array.isArray(objResult)) {
                objResult = this.ordinaPromoPerKit(objResult);
            }

            this.listaPromoAperte = objResult;

            let menu = $("#kitPromoCmb").find("sp-menu");
            menu.empty();
            menu.append("<sp-menu-item value='0' selected>Seleziona una promo</sp-menu-item>");

            for (let p = 0; p < objResult.length; p++) {
                menu.append(
                    "<sp-menu-item value=\"" + objResult[p].guidID + "\">" +
                    objResult[p].nomePromo +
                    "</sp-menu-item>"
                );
            }

            menu.off("change").on("change", function (e) {
                console.log("Evvai!");
                kitPromoCmb_changed();
            });

            await this.refreshFormati();
        }
        catch (ex) {
            messaggioUtente("Code FIP-01 Errore generico durante il caricamento delle promo", "error", false, 5, true);
            console.log(ex);

            if (this.errorScaricamentoFicoDataCallback != null) {
                this.errorScaricamentoFicoDataCallback(ex);
            }

            throw ex;
        }
    },

    refreshFormati: async function () {
        try {
            let objResult = await this.requestFicoData("FicoProcess/getFormati");

            this.sourceFormati = objResult.content != null ? objResult.content : objResult;

            let menuFormati = $("#kitFormatiCmb").find("sp-menu");
            menuFormati.empty();
            menuFormati.append("<sp-menu-item value=\"0\" selected>Seleziona Formato</sp-menu-item>");

            for (let i = 0; i < this.sourceFormati.length; i++) {
                let formato = this.sourceFormati[i];

                menuFormati.append(
                    "<sp-menu-item value=\"" + formato.guidID + "\">" +
                    formato.titolo +
                    "</sp-menu-item>"
                );
            }

            await this.refreshCanali();
        }
        catch (e) {
            messaggioUtente("Code FIP-02 Errore durante il caricamento dei formati", "error", false, 5, true);
            console.log(e);

            if (this.errorScaricamentoFicoDataCallback != null) {
                this.errorScaricamentoFicoDataCallback(e);
            }

            throw e;
        }
    },

    refreshCanali: async function () {
        try {
            let objResult = await this.requestFicoData("ACPV/getCanali");

            this.sourceCanali = objResult;

            console.log("sourceCanali");
            console.log(objResult);

            await this.refreshAree();
        }
        catch (e) {
            messaggioUtente("Code FIP-03 Errore durante il caricamento dei canali", "error", false, 5, true);
            console.log(e);

            if (this.errorScaricamentoFicoDataCallback != null) {
                this.errorScaricamentoFicoDataCallback(e);
            }

            throw e;
        }
    },

    refreshAree: async function () {
        try {
            let objResult = await this.requestFicoData("ACPV/getAree");

            this.sourceAree = objResult;

            console.log("sourceAree");

            await this.refreshTipiExport();
        }
        catch (e) {
            messaggioUtente("Code FIP-04 Errore durante il caricamento delle aree", "error", false, 5, true);
            console.log(e);

            if (this.errorScaricamentoFicoDataCallback != null) {
                this.errorScaricamentoFicoDataCallback(e);
            }

            throw e;
        }
    },

    refreshTipiExport: async function () {
        try {
            let objResult = await this.requestFicoData("FicoProcess/getTipiDiExport");

            this.sourceTipiExport = objResult;

            console.log("sourceTipiDiExport");
            console.log(this.sourceTipiExport);

            this.disegnaTipiExport("0");

            this.datiFicoScaricati = true;

            if (this.successScaricamentoFicoDataCallback != null) {
                this.successScaricamentoFicoDataCallback();
            }
        }
        catch (e) {
            messaggioUtente("Code FIP-05 Errore durante il caricamento dei tipi export", "error", false, 5, true);
            console.log(e);

            if (this.errorScaricamentoFicoDataCallback != null) {
                this.errorScaricamentoFicoDataCallback(e);
            }

            throw e;
        }
    },
    
    /// Disegna la tendina della scheda Esporta con i tipi di export validi per la lavorazione aperta, tenendo scelto
    /// quello dato; "0" e' la voce che invita a scegliere.
    disegnaTipiExport: function (guidScelto) {
        let menuTipiExport = $("#cmbTipiDiExport").find("sp-menu");
        menuTipiExport.empty();

        let validi = this.sourceTipiExport.content.filter(item => this.tipoDiExportValido(item.guidID).valido);
        let scelto = validi.some(item => item.guidID == guidScelto) ? guidScelto : "0";

        menuTipiExport.append(
            "<sp-menu-item " + (scelto == "0" ? "selected " : "") + "value=\"0\">" +
            "Seleziona tipo di esportazione disponibile" +
            "</sp-menu-item>"
        );

        for (let te = 0; te < validi.length; te++) {
            menuTipiExport.append(
                "<sp-menu-item " + (scelto == validi[te].guidID ? "selected " : "") + "value=\"" + validi[te].guidID + "\">" +
                validi[te].titolo +
                "</sp-menu-item>"
            );
        }

        this.tipiExportMostrati = validi.map(item => item.guidID);
    },

    /// TASK-4a7463f3: rilegge da Istanta i tipi di export della lavorazione aperta, che in Fidelity si possono
    /// cambiare a kit avviato, e aggiorna il Meta in memoria, la voce di lavorazioni.json e la tendina della scheda
    /// Esporta. TASK-a9aae73c: la chiama solo il pulsante accanto alla tendina (risincronizzaTipiDiExport), mai
    /// l'apertura del documento.
    ///
    /// Rilegge anche l'elenco dei tipi dell'installazione: uno creato a Plugin aperto li' non c'e', e la tendina non
    /// potrebbe mostrarlo.
    ///
    /// Se Istanta non risponde, o nel frattempo cambia il documento, resta tutto com'era. Non lancia: restituisce com'e'
    /// finita (TipiExportLavorazione.ESITO).
    aggiornaTipiDiExportLavorazione: async function () {
        const ESITO = TipiExportLavorazione.ESITO;
        const idLavorazione = idKitLavorazione;
        const documento = docInLavorazione;
        if (!idLavorazione || documento == null) {
            return ESITO.SENZA_LAVORAZIONE;
        }
        try {
            const [risposta, installazione] = await Promise.all([
                this.requestFicoData("FicoProcess/getTipiDiExportLavorazione/" + idLavorazione),
                this.requestFicoData("FicoProcess/getTipiDiExport")
            ]);
            if (idKitLavorazione !== idLavorazione || docInLavorazione !== documento) {
                return ESITO.DOCUMENTO_CAMBIATO;
            }

            const tipi = TipiExportLavorazione.daRisposta(risposta);
            if (tipi == null) {
                console.warn("TASK-4a7463f3: tipi di export della lavorazione " + idLavorazione + " non riletti: " + (risposta != null ? risposta.error : "nessuna risposta"));
                return ESITO.NON_LETTI;
            }

            const corrente = this.metaLavorazioneCorrente;
            if (corrente == null || corrente.meta == null || corrente.idLavorazione !== idLavorazione) {
                console.warn("TASK-a9aae73c: tipi di export non aggiornati: la lavorazione " + idLavorazione + " non e' ancora in memoria");
                return ESITO.NON_LETTI;
            }

            const voce = TipiExportLavorazione.voceConTipi(
                Utility.voceLavorazione(pathLavorazione, idMacchina(), documento.name, libroDelDocumentoInLavorazione(documento.name)), idLavorazione, tipi);
            if (voce != null) {
                Utility.salvaVoceLavorazione(pathLavorazione, idMacchina(), voce);
            }

            if (installazione != null && Array.isArray(installazione.content)) {
                this.sourceTipiExport = installazione;
            }
            corrente.meta = TipiExportLavorazione.conTipi(corrente.meta, tipi);
            const prima = this.tipiExportMostrati;
            this.allineaTendinaTipiExport();
            return TipiExportLavorazione.stessiGuid(prima, this.tipiExportMostrati) ? ESITO.INVARIATI : ESITO.AGGIORNATI;
        }
        catch (e) {
            console.warn("TASK-4a7463f3: tipi di export della lavorazione " + idLavorazione + " non riletti: " + e);
            return ESITO.NON_LETTI;
        }
    },

    /// TASK-a9aae73c: il pulsante accanto alla tendina della scheda Esporta. Resta spento finche' Istanta non ha
    /// risposto, e poi dice all'operatore com'e' andata.
    risincronizzaTipiDiExport: async function () {
        if (this.risincronizzazioneTipiExportInCorso) {
            return;
        }
        this.risincronizzazioneTipiExportInCorso = true;
        const pulsante = document.getElementById("risincronizzaTipiExport");
        if (pulsante != null) {
            pulsante.disabled = true;
        }
        try {
            const messaggio = TipiExportLavorazione.messaggio(await this.aggiornaTipiDiExportLavorazione());
            messaggioUtente(messaggio.testo, messaggio.stile, false, messaggio.secondi);
        }
        finally {
            this.risincronizzazioneTipiExportInCorso = false;
            if (pulsante != null) {
                pulsante.disabled = false;
            }
        }
    },

    /// TASK-4a7463f3: ridisegna la tendina solo se i tipi validi non sono quelli che mostra, tenendo la scelta
    /// dell'operatore. Se il tipo scelto non c'e' piu' la scelta si azzera, e con lei il pulsante e le sue opzioni.
    allineaTendinaTipiExport: function () {
        if (this.sourceTipiExport == null || this.sourceTipiExport.content == null) {
            return;
        }
        const validi = this.sourceTipiExport.content.map(item => item.guidID).filter(guid => this.tipoDiExportValido(guid).valido);
        if (TipiExportLavorazione.stessiGuid(this.tipiExportMostrati, validi)) {
            return;
        }
        const scelto = $("#cmbTipiDiExport").val();
        this.disegnaTipiExport(scelto);
        if (validi.indexOf(scelto) < 0) {
            $("#exportProfileMissingBanner").empty();
            this.mostraOpzioniCorreggo(null);
            this.mostraSoloPilotaKitProxy(null);
            this.disattivaPulsanteExport();
        }
    },

    /// Cerca i kit disponibili per i filtri impostati dall'operatore.
    cercaKit:function(cbk)
    {
        console.log("Cerco KIT: " + $("#kitPromoCmb").val() + " - " + $("#kitFormatiCmb").val() + " - " + $("#kitCanaliCmb").val() + " - " + $("#kitAreeCmb").val());
    
        $("#listaKitTrovati").empty();
        //TASK-2a519749: una nuova ricerca chiude la finestra di avvio di un kit maschera.
        this.chiudiSceltaMaschera();
    
        let docAperti=(docInLavorazione && docInLavorazione.isValid);
        if (!docAperti) 
            $("#actMassivaSuKit").css("display", "block");
        else
            $("#actMassivaSuKit").css("display", "none");

        let me = this;
        const xhr = new XMLHttpRequestClient();
        xhr.onload = (objResult, parsed) => {
            try {
                console.log(objResult);
    
                let templateRowKit='<div id="item_%0" style="width:100%;display:flex;">'+
                  '<div style="float:left;width:10%;"><img src="images/%1.png" style="width:40px;"></div>'+
                  '<div style="float:left;width:70%;"><h3>%2</h3></div>'+
                  ((docAperti)?'<div style="float:left;width:20%;"><button class="btnActKit" id="btnAction_%3">%4</button></div>':'')+
                  '<hr>'+
                '</div>';
                
                me.cacheKitSearchResult=objResult.records;
    

                for (let i=0; i<objResult.records.length; i++)
                {
                    let item = objResult.records[i];
                    let recHtml=templateRowKit;
                    recHtml=recHtml.replace("%0",item.guidId);
                    recHtml=recHtml.replace("%1",item.id==0?"box":"unbox");
                    recHtml=recHtml.replace("%2",JSON.parse(item.meta).titolo);
                    recHtml=recHtml.replace("%3",item.id);
                    recHtml=recHtml.replace("%4",item.id==0?"INIZIA":"CONTINUA");
    
                    // if (i>0)
                    // {
                    //     $("#listaKitTrovati").append("<hr>");
                    // }
                        
                    console.log(recHtml);
                    let recHtmlObject=$(recHtml);
                    recHtmlObject.find("button").click(function(){
                        console.log("Lavora kit");
                        console.log([item.guidId, item.id]);
                        me.lavoraKit(item.guidId, item.id);
                    });
                    $("#listaKitTrovati").append(recHtmlObject);
    
                }
    
                $("#kitRicercaResult").css("visibility","visible");


                //Resize scoll container
                let _boundsKit = {_y:270};
                let _height = document.getElementById("wrapper").clientHeight;
                let avanzo =  _height - _boundsKit._y;

                //Sistemo la griafica
                let massButtVisible=($("#actMassivaSuKit").css("display")=="block");
                $("#listaKitTrovati").css("height", avanzo - (massButtVisible?150:100) + "px");
                if (massButtVisible)
                    $("#actMassivaSuKit").css("height", "70px");

                if (cbk!=null)
                {
                    cbk(objResult.records);
                }
            }
            catch (ex) {
                console.log(ex);
            }
            finally {
              
            }
        }
    
        xhr.onreadystatechange = function () {
            console.log("ready state change");
        };
    
        xhr.onerror = function () {
            messaggioUtente("Code FIP-15 Errore di rete durante la ricerca dei kit", "error");
            console.error("Code FIP-15 Errore di rete durante la ricerca dei kit");
        };
    
        let guidPromo = $("#kitPromoCmb").val();
        let guidFormato = $("#kitFormatiCmb").val();

        let guidCanale = $("#kitCanaliCmb").val();
        if (guidCanale=="")
            guidCanale = "0";

        let guidArea = $("#kitAreeCmb").val();
        if (guidArea=="")
            guidArea = "0";

    
    
        //xhr.send("FicoProcess/getCombinazioniKitFromIndd", formData, "PUT");
        xhr.send("FicoProcess/getCombinazioniByPromo/"+guidPromo+"/"+guidFormato+"/"+guidCanale+"/"+guidArea, null, "GET");
    
    },
    /// Apre un kit in lavorazione: da qui in poi il Plugin ha una lavorazione corrente.
    lavoraKit:async function(idKit, idLavorazioneLocale)
    {
        if (idLavorazioneLocale>0)
        {
            //Scarico diretto il kit
            //TASK-2a519749: per un kit maschera gia' avviato i details sono quelli freschi della ricerca, con il
            //pilota di adesso: in Fidelity il pilota si puo' cambiare, e la voce si riscrive con quello.
            let itemsInSearch =  this.cacheKitSearchResult.filter(f=>f.id==idLavorazioneLocale);
    
            if (itemsInSearch.length>0)
            {
                //Devo salvare il kit sul file
                //I20-1061: solo nel file di questa macchina; i percorsi si riprendono dalle sue voci,
                //perche' sono assoluti e valgono solo qui.
                var filePath = Utility.percorsoFileLavorazioniMacchina(pathLavorazione, idMacchina());
                //leggiamo il file di lavorazione e guardiamo se ha almeno un elemento, se lo ha proviamo a leggere il suo pathLinks e pathLoghi
                let file = Utility.leggiFileLavorazioni(filePath);
                //controlliamo se il file è vuoto
                //I20-1065: solo Links e Loghi; logs, export e i dati li crea il Plugin
                let pathLinks = "";
                let pathLoghi = "";
                if (file.length>0){
                    let item = file[0];
                    if (item.pathLinks!=null && item.pathLinks!="")
                    {
                        pathLinks = item.pathLinks;
                    }
                    if (item.pathLoghi!=null && item.pathLoghi!="")
                    {
                        pathLoghi = item.pathLoghi;
                    }
                }

                //La voce del documento si aggiorna se c'e' gia', altrimenti si aggiunge
                //I20-1066: con gli indirizzi del server dell'ipconfig montato: all'apertura si confrontano.
                let voce = {file:app.activeDocument.name, id:itemsInSearch[0].id, pathLinks:pathLinks, pathLoghi:pathLoghi, details:itemsInSearch[0], ip:ConfigurazioneCliente.indirizziServer(istantaIp, olimpoIp)};
                let libro = libroDelDocumentoInLavorazione(app.activeDocument.name, pathLavorazione);
                if (libro) {
                    voce.libro = libro;
                }
                //I20-1133: le cartelle di sistema nascono qui, quando si continua un kit. Se non si
                //creano lo dice IDX-177, e la voce non si scrive.
                if (!(await preparaCartelleDiSistema(pathLavorazione))) {
                    return;
                }
                Utility.salvaVoceLavorazione(pathLavorazione, idMacchina(), voce);
                
    
                initDocumentInLavorazione();
            }
        }
        else
        {
            //TASK-2a519749: un kit maschera non avviato non parte con iniziaLavorazione: prima l'operatore sceglie
            //nella finestra di avvio i membri e il pilota (apriSceltaMaschera). Gli altri kit partono come prima.
            let elementoMaschera = (this.cacheKitSearchResult || []).find(f => f != null && f.guidId == idKit && f.id == 0);
            let metaMaschera = KitProxy.metaDi(elementoMaschera);
            if (KitProxy.eMaschera(metaMaschera)) {
                this.apriSceltaMaschera(elementoMaschera, metaMaschera);
                return;
            }

            let me=this;
    
            //Inizio la lavorazione
            const xhr = new XMLHttpRequestClient();
            xhr.onload = async (objResult, parsed) => {
                console.log(objResult);
                if (objResult.esito && objResult.records.length>0)
                {
                    let lavorazioneItem = objResult.records[0];
                    //Scrivo il file di lavorazione o lo aggiungo al file di lavorazione
                    //I20-1061: nel file di questa macchina
                    //I20-1066: con gli indirizzi del server dell'ipconfig montato.
                    let voce = {file:app.activeDocument.name, id:lavorazioneItem.id,details:lavorazioneItem, ip:ConfigurazioneCliente.indirizziServer(istantaIp, olimpoIp)};
                    let libro = libroDelDocumentoInLavorazione(app.activeDocument.name, pathLavorazione);
                    if (libro) {
                        voce.libro = libro;
                    }
                    //I20-1133: le cartelle di sistema nascono qui, quando si inizia un kit.
                    if (!(await preparaCartelleDiSistema(pathLavorazione))) {
                        return;
                    }
                    Utility.salvaVoceLavorazione(pathLavorazione, idMacchina(), voce);
    
                    //Adesso posso procedere con il processare il kit
                    initDocumentInLavorazione();
                }
            };
            xhr.onerror = function () {
                messaggioUtente("Code FIP-16 Errore di rete durante la ricerca dei kit", "error");
                console.error("Code FIP-16 Errore di rete durante la ricerca dei kit");
            };
    
            let guidPromo = $("#kitPromoCmb").val();
            console.log("Inizio lavorazione kit: " + guidPromo + "/" + idKit);//idKit è il riferimetno ID del design
            xhr.send("FicoProcess/iniziaLavorazione/"+guidPromo+"/"+idKit, null, "GET");
        }
        
    },
    /// TASK-2a519749: apre, nella finestra di ricerca kit, la scelta dei membri di un kit maschera non avviato:
    /// per ogni asse maschera i membri con la casella e il radio Pilota. All'apertura sono spuntati i membri che
    /// stanno nei tracciati della promo e hanno almeno una combinazione disponibile, e il pilota e' il primo
    /// spuntato (KitProxy.statoIniziale).
    apriSceltaMaschera:function(elemento, meta)
    {
        let me = this;
        let guidPromo = $("#kitPromoCmb").val();
        let promo = (this.listaPromoAperte || []).find(p => p != null && p.guidID == guidPromo);
        let presenti = KitProxy.guidNeiTracciati(promo != null ? promo.promoTracciatis : []);
        this.sceltaMascheraCorrente = {
            elemento: elemento,
            maschera: meta.maschera,
            guidPromo: guidPromo,
            stato: KitProxy.statoIniziale(meta.maschera, presenti),
            inAvvio: false
        };
        $("#sceltaMascheraTitolo").text(meta.maschera.titolo || meta.titolo || "Kit maschera");
        //Un solo gestore delegato sul contenitore: le righe si ridisegnano a ogni mossa. Azione, asse e guid si
        //leggono con attr, la decisione la prende lo stato, non il DOM.
        //TASK-fa294d39: si ascolta change, non click. In UXP il clic su un radio manda solo input e change (provato
        //in console): con click il pallino si spostava a video ma il pilota restava il primo spuntato. this.checked
        //e' lo stato del controllo a video, che KitProxy.mossa applica senza invertire.
        $("#sceltaMascheraMembri").off("click change").on("change", "input", function () {
            me.mossaSceltaMaschera($(this).attr("data-azione"), $(this).attr("data-asse"), $(this).attr("data-guid"), this.checked === true);
        });
        this.disegnaSceltaMaschera();
        $("#kitRicercaResult").css("display", "none");
        $("#sceltaMascheraKit").css("display", "block");
    },

    /// TASK-2a519749: una casella o un radio della finestra di avvio: spunta/togli un membro o scegli il pilota.
    /// TASK-fa294d39: acceso e' lo stato del controllo a video (dal change); la mossa la decide KitProxy.mossa.
    mossaSceltaMaschera:function(azione, asse, guid, acceso)
    {
        let scelta = this.sceltaMascheraCorrente;
        if (scelta == null || scelta.inAvvio) {
            return;
        }
        scelta.stato = KitProxy.mossa(scelta.stato, azione, asse, guid, acceso);
        this.disegnaSceltaMaschera();
    },

    /// TASK-2a519749: le sigle di canali e aree per la finestra di avvio e i messaggi.
    sigleKitProxy:function()
    {
        let me = this;
        return {
            canale: (guid) => KitProxy.siglaDi(me.sourceCanali, guid),
            area: (guid) => KitProxy.siglaDi(me.sourceAree, guid)
        };
    },

    /// TASK-2a519749: ridisegna la finestra di avvio dallo stato. Con una scelta che non si puo' avviare il
    /// messaggio dice perche' e Avvia e' disattivo. messaggioServer, se c'e', e' il rifiuto di Fidelity.
    disegnaSceltaMaschera:function(messaggioServer = null)
    {
        let scelta = this.sceltaMascheraCorrente;
        if (scelta == null) {
            return;
        }
        let sigle = this.sigleKitProxy();
        $("#sceltaMascheraMembri").html(KitProxy.htmlMembri(scelta.stato, scelta.maschera, sigle));
        let verifica = KitProxy.valida(scelta.stato, scelta.maschera, sigle);
        let messaggio = messaggioServer != null ? messaggioServer : (verifica.valida ? "" : "Non si puo' avviare: " + verifica.messaggio);
        $("#sceltaMascheraMessaggio").text(messaggio);
        if (verifica.valida && !scelta.inAvvio) {
            $("#sceltaMascheraAvvia").removeAttr("disabled");
        }
        else {
            $("#sceltaMascheraAvvia").attr("disabled", "disabled");
        }
    },

    /// TASK-2a519749: Avvia della finestra di avvio. Manda a Istanta POST FicoProcess/iniziaLavorazioneMaschera
    /// con i membri scelti e il pilota; Istanta risponde sempre 200. Con esito positivo la lavorazione (quella del
    /// pilota) prende il posto del design nella ricerca e si apre come un kit da continuare. Con esito negativo il
    /// motivo di Fidelity (combinazioni mancanti, combinazioni gia' avviate come kit singoli, scelta diversa da
    /// quella gia' fatta) resta nella finestra e nel messaggio FIP-25.
    avviaKitMaschera:function()
    {
        let me = this;
        let scelta = this.sceltaMascheraCorrente;
        if (scelta == null || scelta.inAvvio) {
            return;
        }
        let sigle = this.sigleKitProxy();
        if (!KitProxy.valida(scelta.stato, scelta.maschera, sigle).valida) {
            this.disegnaSceltaMaschera();
            return;
        }
        let payload = KitProxy.payloadAvvio(scelta.guidPromo, scelta.elemento.guidId, scelta.stato);
        scelta.inAvvio = true;
        this.disegnaSceltaMaschera("Avvio in corso...");

        const xhr = new XMLHttpRequestClient();
        xhr.descrizione = "L'avvio del kit maschera";
        xhr.onload = async (objResult, parsed) => {
            scelta.inAvvio = false;
            if (!parsed && typeof objResult === "string") {
                try {
                    objResult = JSON.parse(objResult);
                }
                catch (e) {
                    objResult = { esito: false, error: objResult };
                }
            }
            let lavorazione = objResult != null && objResult.esito === true && Array.isArray(objResult.records) ? objResult.records[0] : null;
            if (lavorazione != null && lavorazione.id > 0) {
                if (me.sceltaMascheraCorrente !== scelta) {
                    //La finestra e' stata chiusa nel frattempo: il kit e' avviato, si continua dalla ricerca.
                    messaggioUtente("Code FIP-29 Kit maschera avviato: per aprirlo cercalo di nuovo e premi CONTINUA", "warning", false, 10);
                    return;
                }
                me.chiudiSceltaMaschera();
                me.cacheKitSearchResult = (me.cacheKitSearchResult || []).filter(f => f !== scelta.elemento).concat([lavorazione]);
                await me.lavoraKit(lavorazione.guidId, lavorazione.id);
                return;
            }
            let testo = KitProxy.testoRifiutoAvvio(objResult, sigle);
            me.disegnaSceltaMaschera(testo);
            messaggioUtente("Code FIP-25 Kit maschera non avviato: " + testo, "error", false, 10);
        };
        xhr.onerror = function (motivo) {
            scelta.inAvvio = false;
            let testo = XMLHttpRequestClient.testoErrore(motivo);
            me.disegnaSceltaMaschera("Avvio non riuscito: " + testo);
            messaggioUtente("Code FIP-26 Kit maschera non avviato: " + testo, "error", false, 10);
        };
        console.log("Inizio lavorazione kit maschera: " + JSON.stringify(payload));
        xhr.send("FicoProcess/iniziaLavorazioneMaschera", JSON.stringify(payload), "POST", "application/json");
    },

    /// TASK-2a519749: chiude la finestra di avvio e rimette i risultati della ricerca. Sicura da chiamare a
    /// finestra gia' chiusa: non tocca niente. La chiamano Annulla, una nuova ricerca e la riapertura della
    /// finestra di ricerca kit.
    chiudiSceltaMaschera:function()
    {
        if (this.sceltaMascheraCorrente == null) {
            return;
        }
        this.sceltaMascheraCorrente = null;
        $("#sceltaMascheraMembri").off("click change").empty();
        $("#sceltaMascheraMessaggio").text("");
        $("#sceltaMascheraKit").css("display", "none");
        $("#kitRicercaResult").css("display", "block");
    },

    lavoraKitMassivo:async function()
    {
        //TASK-2a519749: i kit maschera non entrano nell'avvio massivo: ognuno vuole la scelta dei membri e del
        //pilota, e si avvia da solo con INIZIA, a documento aperto. Gli altri kit partono come prima.
        let separati = KitProxy.separaMaschere(this.cacheKitSearchResult);
        if (separati.maschere.length > 0) {
            this.cacheKitSearchResult = separati.normali;
            messaggioUtente("Code FIP-27 Avvio massivo: " + separati.maschere.length + (separati.maschere.length == 1 ? " kit maschera saltato" : " kit maschera saltati") +
                " (" + separati.maschere.map(m => { let meta = KitProxy.metaDi(m); return meta != null && meta.titolo ? meta.titolo : m.guidId; }).join(", ") +
                "): si avviano uno alla volta con INIZIA, da un documento aperto", "warning", false, 10);
            if (separati.normali.length == 0) {
                return false;
            }
        }


        var fd = await selectFile();
        if (fd == null) {
            console.log("Nessun file selezionato");
            return;
        }
        else
        {
            setTimeout(function () {
            showLoading("Creazione lavorazione massiva...");

            }, 100);

            await Utility.sleep(1000);

            //Riempio il libro con le lavorazioni da fare
            let book = app.books.item(0);
            let fullName = await book.filePath;
            let nativeBookPath = fullName.nativePath;

            for (let f=0; f<this.cacheKitSearchResult.length; f++)
            {
                let item = this.cacheKitSearchResult[f];
                //let guidPromo = item.guidPromo;
                let guidCanale = item.guidCanale;
                let guidArea = item.guidArea;
                let areaItem = this.sourceAree.find(a=>a.guidID==guidArea);
                let canaleItem  =this.sourceCanali.find(c=>c.guidID==guidCanale);
                //let promoItem = this.listaPromoAperte.find(p=>p.guidID==guidPromo);


                let tit = canaleItem.sigla + "_" + areaItem.sigla;
                //Copio file fd e aggiungo al copia al libro
                let destFile=nativeBookPath + Utility.getDirSeparator() + tit + ".indd";
                fs.copyFile(fd.filePath, destFile);
                
                item.fullName = destFile;

                let tentativi=0;
                let max_tentativi=10;
                while(tentativi<max_tentativi)
                {
                    console.log("Tentativo " + tentativi + " per file: " + destFile);

                    await Utility.sleep(1000);
                    try {
                            // Leggi il contenuto del file
                        fs.readFileSync(destFile, 'utf8');
                        console.log("Il file esiste si puo proseguire")
                        
                        break;
                    }
                    catch(err)
                    {
                        if (err.message.indexOf("no such file or directory") >= 0) {
                            console.log("Tentativo fallito, il file non esiste: " + destFile);
                        }
                        else
                        {
                            console.error("Errore durante la lettura del file: " + err + " ma si procede lo stesso");
                            break;

                        }                        
                    }                    

                    tentativi++;
                }
                
                //await Utility.sleep(5000);

                book.bookContents.add(destFile);
            }


            //I20-1133: le cartelle di sistema dei file del kit massivo nascono qui, prima di scriverne
            //le lavorazioni, una volta per cartella. Una cartella che non si crea si dice con FIP-18,
            //come IDX-177 all'apertura.
            await this.preparaCartelleKitMassivo();

            let result = this.lavoraKitMassivo_Queue(0);
            if (result)
            {
                await Utility.sleep(3000);
                await initLibroInLavorazione();
            }
            else
            {
                messaggioUtente("Code FIP-03 Errore durante la creazione della lavorazione massiva", "error");
            }

            hideLoading();

            return result;
        }


       
        
    },
    /// I20-1133: le cartelle di sistema di ogni cartella dei file del kit massivo, senza toccare i
    /// percorsi del documento aperto. Restituisce le cartelle preparate.
    preparaCartelleKitMassivo:async function()
    {
        let sep = Utility.getDirSeparator();
        let cartelle = [...new Set((this.cacheKitSearchResult || [])
            .filter(f => f != null && f.fullName)
            .map(f => f.fullName.substring(0, f.fullName.lastIndexOf(sep))))];
        let pronte = [];
        for (let cartella of cartelle) {
            try {
                await Utility.preparaCartelleDiSistema(cartella, idMacchina());
                pronte.push(cartella);
            }
            catch (e) {
                console.error("Code FIP-18 Cartelle di sistema non create in " + cartella + ": " + e);
                messaggioUtente("Code FIP-18 Cartelle di sistema (logs, export, SingularData) non create in " + cartella + ": " + e, "error");
            }
        }
        return pronte;
    },
    lavoraKitMassivo_Queue:function(indice)
    {
        let objFileKit = this.cacheKitSearchResult[indice];

        if (objFileKit==null)
        {
            //Coda terminata
            return true;
        }


        let idKit = objFileKit.guidId;
        let idLavorazioneLocale = objFileKit.id;

        let fileTree = objFileKit.fullName.split(Utility.getDirSeparator());
        let nomeFile = fileTree[fileTree.length - 1];
        let _pathLavorazione=objFileKit.fullName.substring(0, objFileKit.fullName.lastIndexOf(Utility.getDirSeparator()));

        if (idLavorazioneLocale > 0) {
            //Scarico diretto il kit
            let itemsInSearch = this.cacheKitSearchResult.filter(f => f.id == idLavorazioneLocale);

            if (itemsInSearch.length > 0) {
                //Devo salvare il kit sul file
                //I20-1061: solo nel file di questa macchina
                var filePath = Utility.percorsoFileLavorazioniMacchina(_pathLavorazione, idMacchina());
                //leggiamo il file di lavorazione e guardiamo se ha almeno un elemento, se lo ha proviamo a leggere il suo pathLinks e pathLoghi
                let file = Utility.leggiFileLavorazioni(filePath);
                //controlliamo se il file è vuoto
                //I20-1065: solo Links e Loghi; logs, export e i dati li crea il Plugin
                let pathLinks = "";
                let pathLoghi = "";
                if (file!=null && file.length > 0) 
                {
                    let item = file[0];
                    if (item.pathLinks != null && item.pathLinks != "") {
                        pathLinks = item.pathLinks;
                    }
                    if (item.pathLoghi != null && item.pathLoghi != "") {
                        pathLoghi = item.pathLoghi;
                    }
                }



                //facciamo prima un controllo se nel file esiste già un elemento con questo file

                //I20-1066: con gli indirizzi del server dell'ipconfig montato.
                let voce = { file: nomeFile, id: itemsInSearch[0].id, pathLinks: pathLinks, pathLoghi: pathLoghi, details: itemsInSearch[0], ip: ConfigurazioneCliente.indirizziServer(istantaIp, olimpoIp) };
                let libro = libroDelDocumentoInLavorazione(nomeFile, _pathLavorazione);
                if (libro) {
                    voce.libro = libro;
                }
                Utility.salvaVoceLavorazione(_pathLavorazione, idMacchina(), voce);

                return this.lavoraKitMassivo_Queue(indice + 1);
            }
            else
            {
                console.error("Errore: lavorazione locale non trovata per kit massivo: " + nomeFile);
                return false;
            }

        }
        else {
            let me = this;

            //Inizio la lavorazione
            const xhr = new XMLHttpRequestClient();
            xhr.onload = (objResult, parsed) => {
                console.log(objResult);
                if (objResult.esito && objResult.records.length > 0) {
                    let lavorazioneItem = objResult.records[0];
                    //Scrivo il file di lavorazione o lo aggiungo al file di lavorazione
                    //I20-1061: nel file di questa macchina
                    //I20-1066: con gli indirizzi del server dell'ipconfig montato.
                    let voce = { file: nomeFile, id: lavorazioneItem.id, details: lavorazioneItem, ip: ConfigurazioneCliente.indirizziServer(istantaIp, olimpoIp) };
                    let libro = libroDelDocumentoInLavorazione(nomeFile, _pathLavorazione);
                    if (libro) {
                        voce.libro = libro;
                    }
                    Utility.salvaVoceLavorazione(_pathLavorazione, idMacchina(), voce);

                    return me.lavoraKitMassivo_Queue(indice + 1);
                }
                else
                {
                    console.error("Code FIP-17 Errore: impossibile iniziare lavorazione kit massivo: " + objFileKit.guidPromo + "/" + idKit);
                    messaggioUtente("Code FIP-17 Errore durante l'inizio della lavorazione kit massivo", "error");
                }
                

            };
            xhr.onerror = function () {
                messaggioUtente("Code FIP-16 Errore di rete durante l'inizio della lavorazione kit massivo", "error");
                console.error("Code FIP-16 iniziaLavorazione kit massivo: " + objFileKit.guidPromo + "/" + idKit);
                
            };


            console.log("Inizio lavorazione kit: " + objFileKit.guidPromo + "/" + idKit);//idKit è il riferimetno ID del design
            xhr.send("FicoProcess/iniziaLavorazione/" + objFileKit.guidPromo + "/" + idKit, null, "GET");
        }
    },
    // selezionatoTipoDiExport:function()
    // {
    //     let guidID = $("#cmbTipiDiExport").val();
    //     console.log("Selezionato tipo di export");
    //     if (guidID=="0")
    //     {
    //         $("#esportaButton").css("display", "none");
    //     }
    //     else
    //     {
            
    //         //Immaginiamo per semplicità di adesso di avere a che fare con FORMATI VOL
    //         let objTipoExport = this.sourceTipiExport.content.find(t=>t.guidID==guidID);

    //         //Adesso vedo se per la lavorazione corrente POSSO esportare con questo guid
    //         let tipoAutorizzato = this.metaLavorazioneCorrente.meta.tipiDiExportInKit.find(ik=>ik.tipoDiExportGuidID==guidID);
    //         if (tipoAutorizzato==null)
    //         {    
    //             $("#esportaButton").css("display", "none");
    //         }
    //         else
    //         {
    //             if (objTipoExport!=null)
    //             {
    //                 $("#esportaButton").css("display", "block");
    //                 let forWeb=(objTipoExport.codice=="WEB");
    //                 $("#esportaButton").text(forWeb?"Esporta Webpliant":"Esporta");
    //                 $("#esportaButton").attr("actionFormat", forWeb?"web":"pdf");
    //                 $("#esportaButton").attr("exportTemplate", forWeb?"none":objTipoExport.codice);
    //             }
    //             else
    //             {
    //                 $("#esportaButton").css("display", "none");
    //             }
    //         }
           
    //     }
    // },    
    
    tipoDiExportValido: function (guidID) {

        var res = {
            valido : false,
            objTipoExport : null
        }
        if (guidID == "0")
            return res;

        if(this.metaLavorazioneCorrente == null || this.metaLavorazioneCorrente.meta == null || this.metaLavorazioneCorrente.meta.tipiDiExportInKit == null)
        {
            //TASK-a9aae73c: senza la lavorazione in memoria non si sa quali tipi valgono, e non se ne offre nessuno: prima
            //si offrivano tutti, e la tendina restava cosi'. checklavorazioneSelezionata la riallinea appena l'ha letta.
            return res;
        }
        let objTipoExport = this.sourceTipiExport.content.find(t => t.guidID == guidID);
        res.objTipoExport = objTipoExport;

        if (objTipoExport == null)
            return res;

        let tipoAutorizzato = this.metaLavorazioneCorrente.meta.tipiDiExportInKit
            .find(ik => ik.tipoDiExportGuidID == guidID);

        if (tipoAutorizzato == null)
            return res;

        res.valido = true;

        return res;
    },

    disattivaPulsanteExport: function () {
        $("#esportaButton").css("display", "none");
    },

    attivaPulsanteExport: function (objTipoExport) {
        let forWeb = objTipoExport.codice == "WEB";

        $("#esportaButton").css("display", "block");
        $("#esportaButton").text(forWeb ? "Esporta Webpliant" : "Esporta");
        $("#esportaButton").attr("actionFormat", forWeb ? "web" : "pdf");
        $("#esportaButton").attr("exportTemplate", forWeb ? "none" : objTipoExport.codice);
    },

    selezionatoTipoDiExport: function () {
        let guidID = $("#cmbTipiDiExport").val();

        console.log("Selezionato tipo di export");

        let res = this.tipoDiExportValido(guidID);
        let objTipoExport = res.objTipoExport;
        let valido = res.valido;

        //rimuoviamo eventuale banner di avviso export
        $("#exportProfileMissingBanner").empty();

        //TASK-0dd7fb81: i campi dell'export Correggo, solo per Correggo e solo con la voce accesa nelle Impostazioni.
        //TASK-7761b5e1: Correggo si riconosce dal titolo del tipo di export, non dal codice.
        this.mostraOpzioniCorreggo(res.valido && objTipoExport != null ? objTipoExport.titolo : null);
        //TASK-fa294d39: la casella Esporta solo pilota, solo per Correggo su una lavorazione maschera; riparte accesa.
        this.mostraSoloPilotaKitProxy(res.valido && objTipoExport != null ? objTipoExport.titolo : null);

        if (res.valido == false) {
            this.disattivaPulsanteExport();
            return;
        }

        if(objTipoExport.codice != "WEB"){

            var templateObj = app.pdfExportPresets.itemByName(objTipoExport.codice);
    
            if (templateObj == null || !templateObj.isValid) {
                this.creaBannerAvviso(objTipoExport.codice);
                return;
            }
        }

        this.attivaPulsanteExport(objTipoExport);
    },

    /// TASK-7761b5e1: vero se il tipo di export e' quello di Correggo, riconosciuto dal titolo (EsportazioneCorreggo.eCorreggo)
    /// e non dal codice, che e' il nome della joboption. Lo usa indexNew per scegliere fra export Correggo ed export normale.
    eExportCorreggo: function (tipoExport) {
        return tipoExport != null && EsportazioneCorreggo.eCorreggo(tipoExport.titolo);
    },

    /// TASK-0dd7fb81: mostra i campi Pagine e Alias della promo della scheda Esporta per il tipo di export dato
    /// (EsportazioneCorreggo.opzioniVisibili). Un campo nascosto si svuota: non deve contare al prossimo export.
    mostraOpzioniCorreggo: function (titoloExport) {
        const visibili = EsportazioneCorreggo.opzioniVisibili(titoloExport,
            (idSezione, idVoce) => pluginMiddleware.valoreImpostazione(idSezione, idVoce));
        $("#rigaPagineCorreggo").css("display", visibili.intervalloPagine ? "flex" : "none");
        $("#rigaAliasCorreggo").css("display", visibili.promoAlias ? "flex" : "none");
        //I20-1316: il campo Pagine nascoste, primo, solo con la voce accesa e la sigla del simbolo nelle Impostazioni.
        const pagineNascoste = EsportazioneCorreggo.simboloDiCensura(titoloExport,
            (idSezione, idVoce) => pluginMiddleware.valoreImpostazione(idSezione, idVoce)) != null;
        $("#rigaPagineNascosteCorreggo").css("display", pagineNascoste ? "flex" : "none");
        //IST-611: la casella "Pubblica solo il PDF", con la voce soloPdf dichiarata: ne riporta il valore e, se la voce
        //non e' modificabile, non si cambia.
        const soloPdf = EsportazioneCorreggo.casellaSoloPdf(titoloExport,
            (idSezione, idVoce) => pluginMiddleware.valoreImpostazione(idSezione, idVoce));
        this.aggiornaCasellaSoloPdfCorreggo();
        $("#rigaSoloPdfCorreggo").css("display", soloPdf ? "flex" : "none");
        $("#opzioniExportCorreggo").css("display", visibili.intervalloPagine || visibili.promoAlias || pagineNascoste || soloPdf ? "flex" : "none");
        if (!pagineNascoste) {
            $("#pagineNascostePerCorreggo").val("");
        }
        if (!visibili.intervalloPagine) {
            $("#paginePerCorreggo").val("");
        }
        if (!visibili.promoAlias) {
            $("#aliasPromoCorreggo").val("");
        }
    },

    /// IST-611: la casella "Pubblica solo il PDF" della scheda Esporta riporta il valore della voce soloPdf delle
    /// Impostazioni, ed e' bloccata se la voce non e' modificabile.
    aggiornaCasellaSoloPdfCorreggo: function () {
        const casella = document.getElementById("soloPdfCorreggo");
        if (casella == null) {
            return;
        }
        const voce = pluginMiddleware.voceImpostazione(EsportazioneCorreggo.SEZIONE, EsportazioneCorreggo.SOLO_PDF);
        casella.checked = voce != null && voce.valore === true;
        casella.disabled = voce == null || voce.modificabile !== true;
    },

    /// IST-611: l'operatore cambia la casella: e' la voce soloPdf, e si salva su Istanta come dalla schermata
    /// Impostazioni. Mentre salva la casella resta ferma; poi mostra il valore che vale davvero, quello di prima
    /// (con l'avviso) se Istanta non l'ha salvato.
    cambiaSoloPdfCorreggo: async function () {
        const casella = document.getElementById("soloPdfCorreggo");
        if (casella == null) {
            return;
        }
        const valore = casella.checked === true;
        casella.disabled = true;
        try {
            const esito = await pluginMiddleware.salvaImpostazione(EsportazioneCorreggo.SEZIONE, EsportazioneCorreggo.SOLO_PDF, valore);
            if (!esito.esito) {
                messaggioUtente("Code IMP-01 Impostazione Pubblica solo il PDF non salvata su Istanta: " + esito.errore, "error");
            }
        }
        finally {
            this.aggiornaCasellaSoloPdfCorreggo();
        }
    },

    /// TASK-fa294d39: mostra sotto la tendina la casella "Esporta solo pilota" se la lavorazione e' di un kit
    /// maschera e il tipo di export e' Correggo (KitProxy.mostraSoloPilota); la nasconde altrimenti. Con azzera la
    /// casella riparte accesa: alla scelta del tipo di export e quando cambia la lavorazione; nascosta torna accesa
    /// per quando ricompare. Lo stato sta in soloPilotaKitProxy e la casella lo riflette. Nascosta non conta:
    /// l'export Correggo la legge solo dove compare.
    mostraSoloPilotaKitProxy: function (titoloExport, azzera = true) {
        const meta = this.metaLavorazioneCorrente != null ? this.metaLavorazioneCorrente.meta : null;
        const mostra = KitProxy.mostraSoloPilota(meta, titoloExport);
        if (azzera || !mostra) {
            this.soloPilotaKitProxy = true;
        }
        const casella = document.getElementById("soloPilotaKitProxy");
        if (casella != null) {
            casella.checked = this.soloPilotaKitProxy;
        }
        $("#rigaSoloPilotaKitProxy").css("display", mostra ? "flex" : "none");
    },

    /// TASK-fa294d39: rimostra (o nasconde) la casella per il tipo di export scelto quando si rilegge la lavorazione
    /// aperta. La scelta resta se la lavorazione e' la stessa (il Plugin la rilegge spesso), riparte accesa se e'
    /// cambiata. Non deve mai fermare chi la chiama.
    aggiornaSoloPilotaKitProxy: function () {
        try {
            const cambiata = this.lavorazioneSoloPilotaKitProxy !== idKitLavorazione;
            this.lavorazioneSoloPilotaKitProxy = idKitLavorazione;
            const res = this.tipoDiExportValido($("#cmbTipiDiExport").val());
            this.mostraSoloPilotaKitProxy(res.valido && res.objTipoExport != null ? res.objTipoExport.titolo : null, cambiata);
        }
        catch (e) {
            console.error("TASK-fa294d39: casella Esporta solo pilota non aggiornata: " + e);
        }
    },

    /// TASK-fa294d39: l'operatore ha acceso o spento la casella "Esporta solo pilota".
    cambiaSoloPilotaKitProxy: function () {
        const casella = document.getElementById("soloPilotaKitProxy");
        this.soloPilotaKitProxy = casella != null && casella.checked === true;
    },

    creaBannerAvviso: function (siglaExport) {
        //invece del pulsante di export mostro un banner di avviso che dice "Profilo di Export <siglaExport> non presente in Indesign, aggiungere il profilo di export e riprovare"
        let bannerId = "bannerExportMissing_" + siglaExport;
        let banner = $("#" + bannerId);
        if (banner.length == 0) {
            banner = $("<div id=\"" + bannerId + "\" style=\"background-color: #ffcccc; color: #990000; padding: 10px; margin-top: 10px; border: 1px solid #990000; border-radius: 5px;\">" +
                "Profilo di Export <span style=\"font-weight: bold;\" id=\"exportProfileMissingSigla_" + siglaExport + "\"></span> non presente in Indesign, aggiungere il profilo di export e riprovare." +
                "</div>");
            $("#exportProfileMissingBanner").append(banner);
        }
        $("#exportProfileMissingSigla_" + siglaExport).text(siglaExport);
    },
    
    //esportaMateriale:async function(actionFormat, guidExport, exportTemplate)
    /// Esporta il materiale della lavorazione secondo il tipo di export scelto, pagina per
    /// pagina, e lo invia a Istanta. paginaRestart riprende da dove un export interrotto si era
    /// fermato.
    esportaMateriale:async function(guidExport, callBack, paginaRestart = null)
    {
        try 
        {        
            setTimeout(function () {
                showLoading("Inizializzazione esportazione...");

            }, 100);

            await Utility.sleep(1000);

            this.abortExport = false;
            let me = this;

            let exportTemplate = ficoProcess.sourceTipiExport.content.find(te=>te.guidID==guidExport);
            let actionFormat = exportTemplate.codice.toLowerCase();

            let contatore= paginaRestart !== null ? paginaRestart : 1;

            async function esportaMaterialeOperation() {
                //controllo che l'id lavorazione sia stato selezionato e che il file listaKit + idlavorazione.json esista
                if (idKitLavorazione == null || idKitLavorazione == "" || idKitLavorazione == 0) {
                    messaggioUtente("Code FIP-04 Errore: Nessun kit selezionato", "error");
                    return;
                }


                let itemTipoExport = me.sourceTipiExport.content.find(te => te.guidID == guidExport);

                let metaIncluded = true;//itemTipoExport.metaIncluded;

                showLoading("Esportazione in corso...");
                let job = [];

                let fileName = "";
                if (actionFormat == "web") {

                    var file = readFile(Utility.percorsoListaKit(idKitLavorazione));
                    if (file == null) {
                        messaggioUtente("Code FIP-05 Errore: File " + Utility.percorsoListaKit(idKitLavorazione).split("/").pop() + " non trovato", "error");
                        return;
                    }

                    //scorriamo ogni pagina e cerchiamo tutti i gruppi della pagina, per ogni gruppo cerchiamo la sua base, se la troviamo salviamo la label in una variabile
                    me.listaElementiMateriali = [];
                    for (var i = 0; i < app.activeDocument.pages.length; i++) {

                        var page = app.activeDocument.pages.item(i);

                        if (me.abortExport) {
                            console.log("ABORT EXPORT!!!!");
                            hideLoading();
                            return;
                        }

                        await me.processExport(page, file);

                        console.log("Esporto pag " + page.name);
                        setTimeout(function () {
                            showLoading("Esportazione pag " + page.name);
                        }, 100);



                    }

                    //serializziamo e scriviamo il file con il nome di Esportazione_+ nome documento.json
                    fileName = "Esportazione_" + app.activeDocument.name.replace(".indd", "") + ".webpliant";
                    fs.writeFileSync(pathLavorazione + "/" + fileName, JSON.stringify(me.listaElementiMateriali));

                    job.push({ fileName: pathLavorazione + "/" + fileName, fileOnlyName: fileName, meta: {} });

                }
                else {
                    //Esporto il PDF con la specifiche SIGLA

                    var templateObj = app.pdfExportPresets.itemByName(exportTemplate.codice);

                    if (templateObj == null || !templateObj.isValid) {
                        hideLoading();
                        messaggioUtente("Code FIP-06 Errore: Export non trovato");
                        if (callBack != null) {
                            callBack(false, "Export non trovato");
                        }
                        return;
                    }
                    
                    let meta={};
                    
                    if (itemTipoExport.modalita <= 1) {

                        if (metaIncluded)
                        {

                            var file = readFile(Utility.percorsoListaKit(idKitLavorazione));
                            if (file == null) {
                                messaggioUtente("Code FIP-05 Errore: File " + Utility.percorsoListaKit(idKitLavorazione).split("/").pop() + " non trovato", "error");
                                return;
                            }
                            
                            let pagine = app.activeDocument.pages;     
                            me.listaElementiMateriali = [];
                            for (let p = 0; p < pagine.length; p++) {

                                let pagItem = pagine.item(p);

                                setTimeout(function () {
                                    showLoading("Analisi pag " + pagItem.name);
                                }, 100);

                                await me.processExport(pagItem, file);

                            }
                        }

                        setTimeout(function () {
                            showLoading("Creazione file...");
                        }, 100);

                        await Utility.sleep(1000);

                        //Prendiamo il primo elemento della lista e leggiamo name relativo al tipo di export
                        let firstRec = contenutoKitInLavorazione.records.find(f => f.recordInTracciato["StatoSelezione"] == 1);
                        let names = firstRec.recordInTracciato["Kit.Names"];
                        fileName = names.find(nc => nc.guidIdTipoExport == guidExport).nomeFile;
                        //fileName = "VOLTEST.pdf";

                        //Esporta tutto in unico OPDF
                        //app.activeDocument.asynchronousExportFile(ExportFormat.PDF_TYPE, pathLavorazione + "/" + fileName, false, templateObj);
                        app.pdfExportPreferences.pageRange = "";
                        app.activeDocument.exportFile(ExportFormat.PDF_TYPE, exportPath + fileName, false, templateObj);

                        //recuperiamo l'ultima pagina di indesign
                        let lastPage = app.activeDocument.pages.item(-1);
                        job.push({ fileName: exportPath + fileName, fileOnlyName: fileName, meta: me.listaElementiMateriali, page: lastPage.name });
                    }
                    else {
                        //Esportas pagina per pagina
                        //Solitamente è un PoP - Ma ci torneremo sopra proabilmente
                        let pagine = app.activeDocument.pages;

                        let localDbDataset = readFile(Utility.percorsoDati("listaImpaginata" + idKitLavorazione + ".json"))[0].result;
                        let listaLineareRef = [];
                        for (let r = 0; r < localDbDataset.length; r++) {
                            listaLineareRef = listaLineareRef.concat(localDbDataset[r].listaRef);
                        }

                         var file = readFile(Utility.percorsoListaKit(idKitLavorazione));
                            if (file == null) {
                                messaggioUtente("Code FIP-05 Errore: File " + Utility.percorsoListaKit(idKitLavorazione).split("/").pop() + " non trovato", "error");
                                return;
                            }
                        

                        for (let p = 0; p < pagine.length; p++) {

                            let pagItem = pagine.item(p);
                            if (paginaRestart != null && paginaRestart.toString() != "" && paginaRestart.toString() != pagItem.name) {
                                continue;
                            }
                            paginaRestart = null;
                            let pagLabel = "none";
                            let objItem = {};
                            let descrPag = "";

                            let foundObj = false;
                            let objMeta = {};
                            for (let p2 = 0; p2 < pagItem.groups.length; p2++) {

                                let rootElement = pagItem.groups.item(p2);

                                let boxDNA = Utility.getDnaOfBox(rootElement);

                                if (boxDNA != null) {
                                    pagLabel = Utility.parseLabel(rootElement.label);

                                    try {


                                        setTimeout(function () {
                                            showLoading("Analisi pag " + pagItem.name);
                                        }, 100);

                                        me.listaElementiMateriali = [];

                                        await me.processExport(pagItem, file);

                                        //objItem = listaLineareRef.find(el => el["Referenza.Codice"] == boxDNA.codice);//JSON.parse(pagLabel);
                                        objItem = me.listaElementiMateriali.find(el => el.recordInTracciato["Referenza.Codice"] == boxDNA.codice || el.recordInTracciato["Scatto.CodiceGruppo"] == boxDNA.codice);//JSON.parse(pagLabel);
                                        

                                        if (objItem != null) {
                                            objItem=objItem.recordInTracciato;
                                            foundObj = true;



                                            let kitNames = objItem["Kit.Names"];
                                            fileName = kitNames.find(kn => kn.guidIdTipoExport == guidExport).nomeFile;
                                            fileName = fileName.replace("{{pag}}", pagItem.name);
                                            fileName = fileName.replace("{{contatore}}", contatore);

                                            break;
                                        }
                                    }
                                    catch (err) {
                                        console.error("Errore nel trovare l'elemento per la pagina " + pagItem.name + " # label: " + pagLabel);
                                        console.error(err);
                                        messaggioUtente("Code FIP-07 Errore nel trovare l'elemento per la pagina " + pagItem.name + " # label: " + pagLabel + ": " + err, "error");
                                        hideLoading();
                                        return;

                                    }
                                }
                            }

                            if (!foundObj) {
                                console.error("Errore in esportazione pagina " + pagItem.name + " # label: " + pagLabel);
                                continue;
                            }

                     
                            objMeta=me.listaElementiMateriali;



                            app.pdfExportPreferences.pageRange = pagItem.name;

                            try {
                                let file_name = exportPath + fileName;
                                app.activeDocument.exportFile(ExportFormat.PDF_TYPE, file_name, false, templateObj);
                                console.log("Stream creato!");

                                //job.push({ fileName: file_name,  fileOnlyName:fileName, meta: { descrizione: descrPag } });
                                job.push({ fileName: file_name, fileOnlyName: fileName, meta: objMeta, page: pagItem.name, objItem: objItem });

                                //cerchiamo in objItem["Kit.Declinazioni"]per ogni elemento in lista
                                var declinazioni = objItem["Kit.Declinazioni"];
                                if (declinazioni != null) {
                                    for (let d = 0; d < declinazioni.length; d++) {
                                        let declinazioneItem = declinazioni[d];
                                        let codifica = declinazioneItem["codifica"];
                                        let codificaCorrispondente = codifica.find(c => c.guidIdTipoExport == guidExport);
                                        if (codificaCorrispondente != null && codificaCorrispondente.nomeFile != null && codificaCorrispondente.nomeFile != "") {
                                            let fileNameDeclinazione = codificaCorrispondente.nomeFile;
                                            //let percorsoEsportazioneDecl = pathLavorazione + percorsoEsportazione;

                                            let nuovoNomeFile = fileNameDeclinazione.replace("{{pag}}", pagItem.name);
                                            nuovoNomeFile = nuovoNomeFile.replace("{{contatore}}", contatore);
                                            Utility.duplicaFile(exportPath + fileName, exportPath + nuovoNomeFile);
                                            job.push({ fileName: exportPath + nuovoNomeFile, fileOnlyName: nuovoNomeFile, meta: objMeta, page: pagItem.name, objItem: objItem });
                                        }
                                    }
                                }
                            }
                            catch (e) {
                                console.error("Impossibile esportare la pagina " + pagItem.name);
                                hideLoading();
                                messaggioUtente("Code FIP-08 Errore durante l'esportazione della pagina " + pagItem.name + ": " + e, "error");
                                return;
                            }

                            contatore++;
                        }


                    }

                }

                if (fileName == "") {
                    messaggioUtente("Code FIP-09 Errore: Filename empty", "error");
                    return;
                }

                

                console.log(job);
                console.log("Parte la chiamata a FP!");

               
                
                setTimeout(function () {
                    showLoading("Uplaod verso FidelityPromotion...");
                }, 100);

                FicoProcess.processFPExport(0, job, guidExport, callBack);
            }

            if(paginaRestart != null){
                await esportaMaterialeOperation();
                return;
            }


            //Prima di qualsiasi cosa svuota il kit su FP
            let xhrSvuota= new XMLHttpRequestClient();
            xhrSvuota.onload = async (objResult, parsed) => {
                try {

                    if (objResult.esito)
                    {
                        await esportaMaterialeOperation();
                    }
                    else
                    {
                        hideLoading();
                        messaggioUtente("Code FIP-10 Errore nello svuotamento del kit runtime: " + objResult.error, "error");
                    }
                }
                catch (e) {
                    hideLoading();
                    messaggioUtente("Code FIP-11 Errore generico durante l'export: " + e, "error");
                }
            }

            xhrSvuota.onreadystatechange = function () {
                if (xhrInProcess.readyState == 4) {
                    if (xhrInProcess.status == 200) {
                        //messaggioUtente("Richiesta completata con successo", "success");
                    } else {
                    // messaggioUtente("refreshCambiaPS: Errore durante la richiesta: " + xhr.status, "error");
                    }
                }
            };

            xhrSvuota.onerror = function () {
                //messaggioUtente("refreshCambiaPS:Errore di rete", "error");
            }


            //TASK-2a519749: per una lavorazione maschera lo svuotamento porta propagazione ("tutti": fuori da Correggo
            //non si chiede) e pilota atteso; per le altre la query e' vuota e la chiamata e' quella di prima.
            const campiKitProxy = KitProxy.campiExport(me.metaLavorazioneCorrente != null ? me.metaLavorazioneCorrente.meta : null,
                KitProxy.propagazioneExport(exportTemplate.titolo, false));
            xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/" + idKitLavorazione+"/"+ guidExport + KitProxy.queryStringSvuotamento(campiKitProxy), null, "GET");


        }
        catch (e) {
            console.log(e);
            console.error(e.toString());
            messaggioUtente("Code FIP-12 Errore durante l'esportazione: " + e, "error");
            hideLoading();
        }
    },

    //Processo di lettura locale info
    /// TASK-22d7fad2: il record della lista copiato per un box dell'esportazione: pagina, posizione
    /// e ingombro si scrivono sulla copia. Null se il record non c'e'.
    copiaPerIlBox: function (record) {
        if (record == null) {
            return null;
        }
        return Object.assign({}, record, { recordInTracciato: Object.assign({}, record.recordInTracciato) });
    },

    processExport:async function (page, file)
    {
        return new Promise(resolve => setTimeout(() => {

            let pageOffset = 0;

            if (page.bounds[1] != 0)
                pageOffset = page.bounds[3] - page.bounds[1];//app.activeDocument.documentPreferences.pageWidth + marginXOffset;

            let page_data_bounds = [page.bounds[0], page.bounds[1] - pageOffset, page.bounds[2], page.bounds[3] - pageOffset];
            let wPag=page_data_bounds[3];
            let hPag=page_data_bounds[2];

            for (var j = 0; j < page.groups.length; j++) {
                var group = page.groups.item(j);
                let dna = Utility.getDnaOfBox(group);
                if (dna != null) {
                    for (var k = 0; k < group.allPageItems.length; k++) {
                        var item = group.allPageItems[k];
                        //i param sono rispettevimanete [0] = base, [1] = meccanica, [2] = codice, [3] = codiceGruppo
                        //troviamo nel file listaKit l'elemento con codice = param[2]
                        if (dna.codice != null) {
                            //var element = file.records.find(f => f.recordInTracciato["Scatto.CodiceGruppo"].toString() == dna.codice_gruppo && (f.recordInTracciato["StatoSelezione"].toString() == 1 || dna.codice==dna.codice_gruppo));
                            var elementoLista = file.records.find(f => f.recordInTracciato["Scatto.CodiceGruppo"].toString() == dna.codice_gruppo && f.recordInTracciato["Referenza.Codice"].toString() == dna.codice);
                            //TASK-22d7fad2: una copia per box. Scrivendo sul record della lista, due box
                            //dello stesso record (l'originale e un derivato) finivano con la stessa
                            //pagina e la stessa posizione: quelle dell'ultimo letto.
                            var element = this.copiaPerIlBox(elementoLista);
                            if (element != null) {
                                //Prendiamo dettagli sull'ingombro
                                element.recordInTracciato["View.wPag"]=wPag;
                                element.recordInTracciato["View.hPag"]=hPag;
                                element.recordInTracciato["View.h"]=group.geometricBounds[2]-group.geometricBounds[0];
                                element.recordInTracciato["View.w"]=group.geometricBounds[3]-group.geometricBounds[1];
                                element.recordInTracciato["View.percIngombro"] = (element.recordInTracciato["View.w"]*element.recordInTracciato["View.h"])/(wPag*hPag);
                                element.recordInTracciato["View.aspectRatio"] = element.recordInTracciato["View.w"] / element.recordInTracciato["View.h"];
                                element.recordInTracciato["View.x"] = group.geometricBounds[1];
                                element.recordInTracciato["View.y"] = group.geometricBounds[0];
                                element.recordInTracciato["View.pag"] = Number(page.name);

                                this.listaElementiMateriali.push(element);
                            }
                            else {
                                messaggioUtente("Code FIP-07 Errore: Elemento con codice " + dna.codice + " non trovato nella lista tracciato", "error");
                            }
                        }
                        break;

                    }
                }
            }

            resolve();
        }, 500));

    },

    //Processo di upload http verso FP
    processFPExport:async function(inx, job, guidExport, callBack)
    {

        try{
            let item = job[inx];
            let me=this;
    
            var xhr = new XMLHttpRequestClient();
            xhr.onload = async (objResult, parsed) => {
    
                try {
                    try {
    
                        if (objResult.esito) {
                            console.log("Fine upload");
                            //leggiamo il prossimo job, se la pagina è diversa o questo è l'ultimo elemento della lista, procediamo alla callback di update progresso

                            var nextItem = null;
                            if (inx + 1 < job.length) {
                                nextItem = job[inx + 1];
                            }

                            if (nextItem == null || nextItem.page != item.page) {
                                //Fine dell'upload
                                if(callBack!=null){
                                    //callback di fine
                                    callBack(true, "", { listaRef: [item.objItem], pag: item.page }, nextItem == null);
                                }
                                else{
                                    messaggioUtente("Code FIP-13 Esportazione terminata con successo", "success");
                                    hideLoading();
                                }
                                if(nextItem==null){
                                    messaggioUtente("Code FIP-13 Esportazione terminata con successo", "success");
                                    hideLoading();
                                    return;
                                }

                                me.processFPExport(inx + 1, job, guidExport, callBack);
                            }
                            else {
                                //il prossimo oggetto è della stessa pagina, procedo senza chiamare la callback
                                me.processFPExport(inx + 1, job, guidExport, callBack);
                            }
                        }
                        else {
                            messaggioUtente("Code FIP-14 Errore: " + objResult.error, "error");
                        }
    
                    }
                    catch (e) {
                        console.error(e);
                        hideLoading();
                        messaggioUtente("Code FIP-14 Errore: " + e, "error");
                        if(callBack!=null){
                            callBack(false, "Code FIP-14 Errore: " + e);
                        }
                    }
    
                }
                catch (e) { 
                    console.error(e);
                    hideLoading();
                    messaggioUtente("Code FIP-14 Errore generico: " + e, "error");
                    if (callBack != null) {
                        callBack(false, "Code FIP-14 Errore generico: " + e);
                    }
                }
            }
    
            xhr.onreadystatechange = function () { };
            xhr.onerror = function () { 
                console.error("Errore di chiamata!");
                messaggioUtente("Code FIP-14 Errore durante la chiamata al server", "error");
                if(callBack!=null){
                    callBack(false, "Code FIP-14 Errore di chiamata sul server");
                }
                hideLoading();
            };
    
    
            //I20-1061: la voce del documento per questa macchina (copiata qui se era solo altrove)
            var voceLavorazioneExport = Utility.voceLavorazione(pathLavorazione, idMacchina(), app.activeDocument.name, libroDelDocumentoInLavorazione(app.activeDocument.name));
            var file = voceLavorazioneExport != null ? [voceLavorazioneExport] : null;
            if(file == null){
                hideLoading();
                messaggioUtente("Code FIP-14 Errore: File lavorazioni.json non trovato", "error");
                if(callBack!=null){
                    callBack(false, "Code FIP-14 Errore: File lavorazioni.json non trovato");
                }
                return;
            }
            
            var guidId = file.find(f=>f.file == app.activeDocument.name).details.guidId;
            let fd = new FormData();
    
            fd.append("guidKitRuntime", guidId);//itemsInSearch[0].guidId);   
            fd.append("tipoExport", guidExport);//Etruria//"8f790d25-f3be-496f-98e8-952d04fc87d7");//Edro21 locale
            fd.append("nomeFile", item.fileOnlyName);
            let metaStr=JSON.stringify(item.meta);
            fd.append("meta", metaStr);
            //TASK-2a519749: propagazione e pilota atteso solo per una lavorazione maschera (Meta della voce, la
            //stessa di guidKitRuntime); fuori da Correggo la propagazione e' sempre "tutti". Altrimenti nessun campo.
            const tipoKitProxy = me.sourceTipiExport != null && me.sourceTipiExport.content != null ? me.sourceTipiExport.content.find(te => te.guidID == guidExport) : null;
            const campiKitProxy = KitProxy.campiExport(KitProxy.metaDi(file.find(f=>f.file == app.activeDocument.name).details),
                KitProxy.propagazioneExport(tipoKitProxy != null ? tipoKitProxy.titolo : null, false));
            Object.keys(campiKitProxy).forEach(k => fd.append(k, campiKitProxy[k]));
    
            
            const fileBuffer = fs.readFileSync(item.fileName);
            
            // console.log(fileBuffer);
            // const fileBlob = new Blob([fileBuffer], { type: 'application/json' });
    
            fd.append("file", fileBuffer);
    
            console.log(item.fileOnlyName);
            console.log(fileBuffer);
            
    
            setTimeout(function () {
                showLoading("Upload " + (inx+1) + " di " + job.length);
            }, 100);
    
            console.log("Inizio upload");
            xhr.sendFiles("FicoProcess/esportaMateriale", fd, "POST");
        }
        catch (e) {
            console.error(e);
            hideLoading();
            messaggioUtente("Code FIP-14 Errore generico: " + e, "error");
            callBack(false, "Code FIP-14 Errore generico: " + e, "error");
        }
    },

    /// TASK-d0adc1d8: il PDF esportato verso Correggo prende la versione che Correggo ha restituito, nome.pdf ->
    /// nome_v3.pdf (EsportazioneCorreggo.nomeConVersione), nella cartella di export. Un file con quel nome, da un
    /// export ripetuto, si sovrascrive. Se non riesce l'export resta riuscito: l'operatore riceve un avviso.
    /// Il nome e' solo quello del file locale: su Fidelity, Olimpo e Correggo resta quello inviato.
    /// Il fs di UXP non ha renameSync, copyFileSync ne' unlinkSync (prove del 18/12): il file si sposta con l'API
    /// storage (moveTo, che rinomina e sovrascrive); se non riesce, si scrive col nome nuovo e si cancella
    /// l'originale con delete() dello storage. Restituisce il nome nuovo, o null se il PDF ha ancora il vecchio.
    rinominaPdfConVersione: async function (cartella, nomeFile, versione) {
        const nuovoNome = EsportazioneCorreggo.nomeConVersione(nomeFile, versione);
        if (nuovoNome === nomeFile) {
            return nuovoNome;
        }
        let file = null;
        try {
            file = await fs2.getEntryWithUrl("file://" + cartella + nomeFile);
            const cartellaExport = await fs2.getEntryWithUrl("file://" + Utility._senzaBarraFinale(cartella));
            await file.moveTo(cartellaExport, { newName: nuovoNome, overwrite: true });
            messaggioUtente("Code FIP-14 PDF rinominato con la versione di Correggo: " + nuovoNome, "info");
            return nuovoNome;
        }
        catch (eSpostamento) {
            try {
                fs.writeFileSync(cartella + nuovoNome, fs.readFileSync(cartella + nomeFile));
                if (file == null) {
                    file = await fs2.getEntryWithUrl("file://" + cartella + nomeFile);
                }
                await file.delete();
                messaggioUtente("Code FIP-14 PDF rinominato con la versione di Correggo: " + nuovoNome +
                    " (copiato e cancellato, lo spostamento non e' riuscito: " + eSpostamento + ")", "info");
                return nuovoNome;
            }
            catch (e) {
                messaggioUtente("Code FIP-14 Esportazione riuscita, ma il PDF " + nomeFile + " non si e' potuto rinominare in " + nuovoNome +
                    ": spostamento " + eSpostamento + "; copia e cancellazione " + e, "warning");
                return null;
            }
        }
    },

    /// TASK-d0adc1d8: il popup di esportazione riuscita, quando Correggo restituisce il link del volantino: segno di
    /// spunta e titolo, la versione e il nome del PDF salvato, il link su una riga (intero nel suggerimento) e i
    /// pulsanti Chiudi e Copia tutto (TASK-70aa4679, prima Copia link; ogni link ha poi il suo Copia), come le conferme del Plugin: un riquadro che si adatta al contenuto, non la
    /// finestra fissa di Modali.popup. Il link si copia e non si apre: InDesign rifiuta lo schema http (prova del
    /// 18/12). In UXP word-break non spezza un testo senza spazi: per questo una riga sola coi puntini.
    popupEsportazioneRiuscita: function (link, versione, nomePdf) {
        try {
            CampiARiposo.tuttiARiposo();
            $("#popupEsportazioneCorreggo").remove();
            const sfondo = $('<div id="popupEsportazioneCorreggo" style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; background-color: rgba(0,0,0,0.5); z-index: ' + Modali.LIVELLO_CONFERMA + '; display: flex; justify-content: center; align-items: center; padding: 10px; box-sizing: border-box;"></div>');
            const riquadro = $('<div style="width: 92%; max-width: 420px; min-width: 220px; background-color: white; color: #222; display: flex; flex-direction: column; padding: 16px; box-sizing: border-box; border-radius: 6px;"></div>');

            const testata = $('<div style="display: flex; align-items: center; gap: 10px;"></div>');
            testata.append($('<div style="width: 28px; height: 28px; border-radius: 14px; background-color: #2d9d78; color: white; font-size: 16px; font-weight: bold; display: flex; justify-content: center; align-items: center; flex: 0 0 auto;">\u2713</div>'));
            testata.append($('<div style="font-size: 16px; font-weight: bold;"></div>').text("Esportazione riuscita"));
            riquadro.append(testata);

            riquadro.append($('<div style="font-size: 12px; color: #555; margin-top: 8px;"></div>').text("Il volantino e' arrivato a Correggo."));

            const dettagli = $('<div style="display: flex; flex-direction: column; gap: 4px; margin-top: 12px; font-size: 12px;"></div>');
            if (versione != null) {
                dettagli.append($('<div></div>').text("Versione: " + versione));
            }
            if (nomePdf != null && nomePdf !== "") {
                dettagli.append($('<div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"></div>').text("PDF: " + nomePdf).attr("title", String(nomePdf)));
            }
            riquadro.append(dettagli);

            //IST-611: il link di un Correggo esterno puo' essere un messaggio con righe separate da <br> e l'indirizzo
            //in fondo: il messaggio per intero, a capo ai <br>, e sotto "Link utili:" con gli indirizzi. Ogni indirizzo
            //e' spezzato in righe (in UXP un testo senza spazi non va a capo da solo).
            //TASK-70aa4679: ogni indirizzo ha accanto il suo Copia, che copia solo lui; in fondo, accanto a Chiudi,
            //Copia tutto copia il messaggio intero. Senza indirizzi, niente "Link utili:".
            const datiLink = EsportazioneCorreggo.linkDelPopup(link);
            const copiaNegliAppunti = function (pulsante, etichetta, testo) {
                navigator.clipboard.writeText(testo).then(function () {
                    pulsante.text("Copiato \u2713");
                    setTimeout(function () { pulsante.text(etichetta); }, 2000);
                    messaggioUtente("Copiato: " + testo, "success", false, 3, false, true);
                }, function (e) {
                    messaggioUtente("Code FIP-14 Il testo di Correggo non si e' potuto copiare: " + e, "warning", false, 0, false, true);
                });
            };
            const messaggio = $('<div style="display: flex; flex-direction: column; margin-top: 8px; font-size: 12px; color: #333;"></div>');
            datiLink.righeMessaggio.forEach(function (riga) {
                messaggio.append($('<div></div>').text(riga));
            });
            riquadro.append(messaggio);
            if (datiLink.indirizzi.length > 0) {
                riquadro.append($('<div style="font-size: 11px; color: #777; margin-top: 12px; margin-bottom: 4px;"></div>').text("Link utili:"));
                datiLink.indirizzi.forEach(function (voce) {
                    //Il riquadro del link prende lo spazio, il suo Copia resta a destra nella sua misura.
                    const rigaLink = $('<div style="display: flex; align-items: flex-start; gap: 6px; margin-bottom: 6px;"></div>');
                    const casellaLink = $('<div style="flex: 1 1 auto; min-width: 0; background-color: #f4f4f4; border: 1px solid #ddd; border-radius: 4px; padding: 6px 8px; font-size: 12px; display: flex; flex-direction: column;"></div>')
                        .attr("title", voce.indirizzo);
                    voce.righe.forEach(function (riga) {
                        casellaLink.append($('<div></div>').text(riga));
                    });
                    const copiaLink = $('<button style="flex: 0 0 auto; min-width: 64px; height: 26px; padding: 0 8px; background-color: #007bff; color: white; border: none; border-radius: 5px; cursor: pointer;">Copia</button>');
                    copiaLink.on("click", function () {
                        copiaNegliAppunti(copiaLink, "Copia", voce.indirizzo);
                    });
                    rigaLink.append(casellaLink).append(copiaLink);
                    riquadro.append(rigaLink);
                });
            }

            const pulsanti = $('<div style="display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 16px;"></div>');
            const chiudi = $('<button style="min-width: 88px; height: 26px; padding: 0 10px; background-color: #6c757d; color: white; border: none; border-radius: 5px; cursor: pointer;">Chiudi</button>');
            const copiaTutto = $('<button style="min-width: 88px; height: 26px; padding: 0 10px; background-color: #007bff; color: white; border: none; border-radius: 5px; cursor: pointer;">Copia tutto</button>');
            chiudi.on("click", function () {
                $("#popupEsportazioneCorreggo").remove();
            });
            copiaTutto.on("click", function () {
                copiaNegliAppunti(copiaTutto, "Copia tutto", datiLink.daCopiare);
            });
            pulsanti.append(chiudi).append(copiaTutto);
            riquadro.append(pulsanti);

            sfondo.on("click", function (e) {
                e.stopPropagation();
            });
            sfondo.append(riquadro);
            $("body").append(sfondo);
        }
        catch (e) {
            messaggioUtente("Code FIP-14 Esportazione riuscita. Link di Correggo: " + link, "success");
        }
    },

    /// Il record della lista che l'esportazione verso Correggo allega a un box: la primaria del suo
    /// gruppo (StatoSelezione 1). Prima bastava lo stesso codice gruppo e arrivava la prima referenza
    /// del gruppo nella lista, anche non selezionata: Correggo mostrava i prezzi di un'altra referenza
    /// (box Cesar: primaria 2864601 a 0,75, arrivata 6365606 a 0,79). Un singolo (codice referenza
    /// uguale al codice gruppo) puo' non avere StatoSelezione: allega la sua referenza comunque.
    /// null solo per un gruppo senza primaria, o per un box che non e' piu' nella lista.
    recordDelBoxPerCorreggo: function (records, dna) {
        const lista = records || [];
        const primaria = lista.find(el =>
            el.recordInTracciato["StatoSelezione"] == 1 &&
            (el.recordInTracciato["Referenza.Codice"] == dna.codice ||
             el.recordInTracciato["Scatto.CodiceGruppo"] == dna.codice_gruppo));
        if (primaria != null) {
            return primaria;
        }
        return lista.find(el =>
            el.recordInTracciato["Scatto.CodiceGruppo"] == dna.codice_gruppo &&
            el.recordInTracciato["Referenza.Codice"] == el.recordInTracciato["Scatto.CodiceGruppo"]) || null;
    },

    /// I box di gruppo del documento che hanno referenze del gruppo nella lista ma nessuna primaria: con
    /// questi l'esportazione verso Correggo si ferma, perche' non saprebbe quale referenza allegare.
    /// I box il cui gruppo non e' piu' nella lista non contano: l'esportazione li salta, come sempre.
    /// Restituisce [{ pagina, gruppo }], nell'ordine delle pagine.
    /// TASK-0dd7fb81: pagine sono i nomi delle pagine da esportare (campo Pagine); null, tutte.
    /// I20-1316: pagineNascoste sono quelle del campo Pagine nascoste: i loro box non si esportano e non contano.
    boxSenzaPrimariaPerCorreggo: function (documento, records, pagine = null, pagineNascoste = []) {
        const senzaPrimaria = [];
        const lista = records || [];
        for (let p = 0; p < documento.pages.length; p++) {
            const pagina = documento.pages.item(p);
            if (!EsportazioneCorreggo.includePagina(pagine, pagina.name) || EsportazioneCorreggo.nascondePagina(pagineNascoste, pagina.name)) {
                continue;
            }
            for (let j = 0; j < pagina.groups.length; j++) {
                const dna = Utility.getDnaOfBox(pagina.groups.item(j));
                if (dna == null) {
                    continue;
                }
                const nellaLista = lista.some(el =>
                    el.recordInTracciato["Referenza.Codice"] == dna.codice ||
                    el.recordInTracciato["Scatto.CodiceGruppo"] == dna.codice_gruppo);
                if (nellaLista && this.recordDelBoxPerCorreggo(lista, dna) == null) {
                    senzaPrimaria.push({ pagina: pagina.name, gruppo: dna.codice_gruppo });
                }
            }
        }
        return senzaPrimaria;
    },

    /// IST-462: i bollini del livello nomeLivello legati ai box, sulle pagine che si esportano e non sono nascoste
    /// (le stesse di boxSenzaPrimariaPerCorreggo). Legge da InDesign gli oggetti del livello e i box con DNA; il
    /// magnetismo e' EsportazioneCorreggo.assegnaBollini. Restituisce { perBox: { id del gruppo: testo }, errori }.
    /// Un documento senza quel livello non ha bollini: nessun errore, nessun alias.
    /// pagina.pageItems.item(k) in UXP da' un elemento generico (constructorName "PageItem", senza testo): ogni
    /// oggetto si legge risolto nel suo tipo vero con CssFramework.casellaVera, come nel resto del Plugin.
    bolliniPerCorreggo: function (documento, nomeLivello, pagine = null, pagineNascoste = []) {
        const elementi = [];
        const box = [];
        for (let p = 0; p < documento.pages.length; p++) {
            const pagina = documento.pages.item(p);
            if (!EsportazioneCorreggo.includePagina(pagine, pagina.name) || EsportazioneCorreggo.nascondePagina(pagineNascoste, pagina.name)) {
                continue;
            }
            const oggetti = pagina.pageItems;
            for (let k = 0; k < oggetti.length; k++) {
                const oggetto = CssFramework.casellaVera(oggetti.item(k));
                let livello = null;
                try {
                    livello = oggetto.itemLayer.name;
                }
                catch (e) {
                    livello = null;
                }
                if (livello === nomeLivello) {
                    elementi.push(this.elementoDelBollino(oggetto, pagina.name));
                }
            }
            for (let j = 0; j < pagina.groups.length; j++) {
                const gruppo = pagina.groups.item(j);
                const dna = Utility.getDnaOfBox(gruppo);
                if (dna != null) {
                    box.push({ id: gruppo.id, pagina: pagina.name, nome: dna.codice_gruppo || dna.codice, dna: dna.codice_gruppo || dna.codice, bounds: gruppo.geometricBounds });
                }
            }
        }
        return EsportazioneCorreggo.assegnaBollini(EsportazioneCorreggo.bolliniDaElementi(elementi), box);
    },

    /// IST-462: un oggetto del livello dei bollini come lo vuole EsportazioneCorreggo.bolliniDaElementi: un gruppo
    /// porta il testo delle sue cornici di testo, una cornice di testo il suo, ogni altra forma nessun testo.
    /// tipoInDesign e' il tipo letto, che il messaggio di un bollino senza testo riporta. Anche gli elementi del
    /// gruppo si leggono risolti (CssFramework.casellaVera).
    elementoDelBollino: function (oggetto, nomePagina) {
        const elemento = { id: oggetto.id, pagina: nomePagina, tipo: "forma", tipoInDesign: oggetto.constructorName, testo: null, bounds: oggetto.geometricBounds };
        if (oggetto.constructorName == "Group") {
            const testi = [];
            const interni = oggetto.allPageItems;
            for (let i = 0; i < interni.length; i++) {
                const interno = CssFramework.casellaVera(interni[i]);
                if (interno != null && interno.constructorName == "TextFrame") {
                    testi.push(interno.contents);
                }
            }
            elemento.tipo = "gruppo";
            elemento.testo = testi.join(" ");
        }
        else if (oggetto.constructorName == "TextFrame") {
            elemento.tipo = "testo";
            elemento.testo = oggetto.contents;
        }
        return elemento;
    },

    /// I20-1316: il file del simbolo di censura, scaricato nella cartella Loghi della lavorazione: la sigla si
    /// cerca nell'archivio Loghi/Bolli di Istanta (LoghiBolli/getBySigla), dimensione e impronta si chiedono a
    /// Olimpo (getInfoFotoDalServer) e il file si scarica come le altre foto, saltandolo se c'e' gia' uguale.
    /// Restituisce { percorso, errore }: con l'errore l'export non deve partire.
    simboloDiCensuraNeiLoghi: async function (sigla, Client = XMLHttpRequestClient) {
        const risposta = await new Promise((resolve) => {
            const xhr = new Client();
            xhr.onload = (objResult, parsed) => {
                try {
                    resolve(parsed ? objResult : JSON.parse(objResult));
                }
                catch (e) {
                    resolve(null);
                }
            };
            xhr.onreadystatechange = function () { };
            xhr.onerror = function () { resolve(null); };
            xhr.onNoConnection = async function () { resolve(null); };
            xhr.send("LoghiBolli/getBySigla/" + encodeURIComponent(sigla), null, "GET", null);
        });
        const logo = EsportazioneCorreggo.logoDelSimbolo(risposta, sigla);
        if (logo.errore != null) {
            return { percorso: null, errore: logo.errore };
        }
        const record = await ReperimentoFoto.getInfoFotoDalServer(logo.guidId, logo.nome);
        if (record == null) {
            return { percorso: null, errore: "Olimpo non ha restituito il file " + logo.nome + " del simbolo di censura «" + sigla + "»" };
        }
        await ReperimentoFoto.scaricaFotoSingolaNeiLinks(record, percorsoLoghi);
        const percorso = percorsoLoghi + logo.nome;
        if (!(await ReperimentoFoto.esisteFile(percorso))) {
            return { percorso: null, errore: "il file " + logo.nome + " del simbolo di censura «" + sigla + "» non e' stato scritto nella cartella Loghi (" + percorsoLoghi + ")" };
        }
        return { percorso: percorso, errore: null };
    },

    /// I20-1316: il bianco della carta del documento, per il fondo che copre una pagina nascosta. Il campione
    /// Paper ha un nome che dipende dalla lingua di InDesign; senza, un bianco CMYK aggiunto al documento.
    coloreCarta: function (documento) {
        for (const nome of ["Paper", "Carta"]) {
            try {
                const campione = documento.swatches.itemByName(nome);
                if (campione != null && campione.isValid) {
                    return campione;
                }
            }
            catch (e) { }
        }
        const nome = "Bianco censura Correggo";
        const esistente = documento.colors.itemByName(nome);
        if (esistente != null && esistente.isValid) {
            return esistente;
        }
        const { ColorModel, ColorSpace } = require('indesign');
        return documento.colors.add({ name: nome, model: ColorModel.PROCESS, space: ColorSpace.CMYK, colorValue: [0, 0, 0, 0] });
    },

    /// I20-1316: copre le pagine nascoste per il PDF dell'export verso Correggo. Su un livello nuovo, in cima a
    /// tutti (EsportazioneCorreggo.LIVELLO_CENSURA), per ogni pagina un riquadro bianco grande quanto la pagina e
    /// sopra il simbolo, ingrandito in proporzione finche' tocca il primo lato e centrato
    /// (EsportazioneCorreggo.simboloCentrato): un'immagine dentro il riquadro bianco, un .idms piazzato come gli
    /// altri loghi idms e scalato per intero, testo compreso. Il livello si toglie con
    /// togliCoperturaPagineNascoste appena fatto il PDF. Se una pagina non si copre lancia l'errore: il PDF non
    /// deve partire con una pagina nascosta scoperta.
    copriPagineNascoste: function (documento, nomiPagine, percorsoSimbolo) {
        this.togliCoperturaPagineNascoste(documento);
        if (nomiPagine == null || nomiPagine.length == 0) {
            return null;
        }
        const livello = documento.layers.add({ name: EsportazioneCorreggo.LIVELLO_CENSURA });
        livello.move(LocationOptions.AT_BEGINNING);
        livello.visible = true;
        livello.printable = true;
        livello.locked = false;
        const bianco = this.coloreCarta(documento);
        const idms = /\.idms$/i.test(String(percorsoSimbolo));
        for (const nome of nomiPagine) {
            //Il passo in corso, per dire nell'errore dove InDesign si e' fermato.
            let passo = "pagina";
            try {
                const pagina = documento.pages.itemByName(String(nome));
                const bounds = pagina.bounds;
                passo = "fondo bianco";
                const fondo = pagina.rectangles.add(livello);
                fondo.geometricBounds = bounds;
                fondo.fillColor = bianco;
                fondo.strokeWeight = 0;
                fondo.label = "censuraCorreggo";
                if (!idms) {
                    passo = "piazzamento dell'immagine " + percorsoSimbolo;
                    fondo.place(percorsoSimbolo);
                    passo = "adattamento dell'immagine";
                    fondo.fit(FitOptions.PROPORTIONALLY);
                    fondo.fit(FitOptions.CENTER_CONTENT);
                    continue;
                }
                passo = "piazzamento dell'idms " + percorsoSimbolo;
                //Un idms ricorda il livello su cui era (quello del simbolo e' «bollini», i loghi «InPagina») e con
                //«Incolla ricorda livelli» InDesign lo rimette li': se nel documento quel livello e' bloccato o
                //nascosto il piazzamento si interrompe. Per il tempo del piazzamento va sul livello della censura.
                const ricordaLivelli = this.ricordaLivelliSpento();
                let simbolo;
                try {
                    simbolo = this.piazzaIdmsSullaPagina(documento, pagina, bounds, livello, percorsoSimbolo);
                }
                finally {
                    ricordaLivelli.ripristina();
                }
                passo = "spostamento dell'idms sul livello della censura";
                simbolo.itemLayer = livello;
                passo = "misura dell'idms";
                const prima = simbolo.visibleBounds;
                const scala = EsportazioneCorreggo.simboloCentrato(bounds, { larghezza: prima[3] - prima[1], altezza: prima[2] - prima[0] });
                passo = "ingrandimento dell'idms (x" + scala.fattore.toFixed(2) + ")";
                simbolo.transform(CoordinateSpaces.PASTEBOARD_COORDINATES, AnchorPoint.CENTER_ANCHOR,
                    app.transformationMatrices.add({ horizontalScaleFactor: scala.fattore, verticalScaleFactor: scala.fattore }));
                passo = "centratura dell'idms";
                const dopo = simbolo.visibleBounds;
                const posto = EsportazioneCorreggo.simboloCentrato(bounds, { larghezza: dopo[3] - dopo[1], altezza: dopo[2] - dopo[0] });
                simbolo.move(undefined, [posto.x - dopo[1], posto.y - dopo[0]]);
                passo = "portare l'idms in primo piano";
                simbolo.label = "censuraCorreggo";
                simbolo.bringToFront();
            }
            catch (e) {
                console.error("I20-1316: copertura della pagina " + nome + " fermata al passo «" + passo + "»", e);
                throw new Error("Code FIP-23 la pagina nascosta " + nome + " non e' stata coperta dal simbolo di censura (passo: " + passo + "): " + (e && e.message ? e.message : e));
            }
        }
        return livello;
    },

    /// I20-1316: piazza l'idms del simbolo sulla pagina e restituisce l'elemento piazzato. Prima direttamente sulla
    /// pagina, nel livello della censura; se InDesign rifiuta, come piazza gia' gli altri loghi idms
    /// (FotoPlacer.piazzaFotoExtraAuto): sulla prima pagina a [0, 0] nel livello InPagina, poi una copia sulla
    /// pagina e l'originale tolto. Se falliscono tutti e due, l'errore dice com'e' andato ciascuno.
    piazzaIdmsSullaPagina: function (documento, pagina, bounds, livello, percorsoSimbolo) {
        const primo = (piazzati) => piazzati != null && piazzati.length != null ? piazzati[0] : piazzati;
        let erroreDiretto = null;
        try {
            return primo(pagina.place(percorsoSimbolo, [bounds[1], bounds[0]], livello));
        }
        catch (e) {
            erroreDiretto = e && e.message ? e.message : String(e);
            console.error("I20-1316: idms non piazzato direttamente sulla pagina " + pagina.name + ": " + erroreDiretto);
        }
        try {
            const inPagina = documento.layers.itemByName("InPagina");
            const livelloDiAppoggio = inPagina != null && inPagina.isValid ? inPagina : livello;
            const appoggio = primo(documento.pages.item(0).place(percorsoSimbolo, [0, 0], livelloDiAppoggio));
            const copia = appoggio.duplicate(pagina);
            appoggio.remove();
            console.log("I20-1316: idms piazzato sulla pagina " + pagina.name + " passando dalla prima pagina");
            return copia;
        }
        catch (e) {
            throw new Error("diretto: " + erroreDiretto + " · dalla prima pagina: " + (e && e.message ? e.message : e));
        }
    },

    /// I20-1316: spegne «Incolla ricorda livelli» di InDesign e restituisce { ripristina } per rimetterlo com'era.
    /// Se la preferenza non si legge o non si scrive non cambia niente.
    ricordaLivelliSpento: function () {
        let prima = null;
        try {
            prima = app.clipboardPreferences.pasteRemembersLayers;
            app.clipboardPreferences.pasteRemembersLayers = false;
        }
        catch (e) {
            prima = null;
        }
        return {
            ripristina: () => {
                if (prima == null) {
                    return;
                }
                try {
                    app.clipboardPreferences.pasteRemembersLayers = prima;
                }
                catch (e) { }
            }
        };
    },

    /// I20-1316: toglie dal documento il livello che copre le pagine nascoste, se c'e'.
    togliCoperturaPagineNascoste: function (documento) {
        try {
            const livello = documento.layers.itemByName(EsportazioneCorreggo.LIVELLO_CENSURA);
            if (livello != null && livello.isValid) {
                livello.locked = false;
                livello.remove();
            }
        }
        catch (e) {
            console.error("I20-1316: livello " + EsportazioneCorreggo.LIVELLO_CENSURA + " non tolto: " + e);
        }
    },

    processCorreggoExport: async function (tipoExportObj) {

        //TASK-b3447241: letto una volta, cosi' una prova non cambia a meta' export.
        const provaSenzaInvio = FicoProcess.provaSenzaInvioCorreggo === true;

       setTimeout(function () {
           
           showLoading("Esportazione per Correggo");
        }, 100);

        await Utility.sleep(1000);

        //TASK-0dd7fb81: le opzioni dell'export Correggo accese nelle Impostazioni. Il campo Pagine si legge qui,
        //prima di svuotare: un intervallo sbagliato ferma tutto e il volantino gia' esportato resta com'era.
        const opzioniCorreggo = EsportazioneCorreggo.opzioniVisibili(tipoExportObj.titolo,
            (idSezione, idVoce) => pluginMiddleware.valoreImpostazione(idSezione, idVoce));
        let pagineScelte = null;
        if (opzioniCorreggo.intervalloPagine) {
            const nomiPagine = [];
            for (let p = 0; p < app.activeDocument.pages.length; p++) {
                nomiPagine.push(app.activeDocument.pages.item(p).name);
            }
            const scelta = EsportazioneCorreggo.pagineDaEsportare($("#paginePerCorreggo").val(), nomiPagine,
                (testo) => confronti.pagineDellIntervallo(testo));
            if (scelta.errore != null) {
                hideLoading();
                messaggioUtente("Code FIP-20 Esportazione verso Correggo non avviata: nel campo Pagine " + scelta.errore +
                    ". Scrivi un intervallo come 1-4, pagine singole come 3,7,9, oppure lascialo vuoto per esportare tutto.", "error");
                return;
            }
            pagineScelte = scelta.pagine;
        }
        const promoDelPacchetto = opzioniCorreggo.promoAlias ? EsportazioneCorreggo.promoDelPacchetto($("#aliasPromoCorreggo").val()) : null;

        //I20-1316: le pagine nascoste, coperte dal simbolo di censura delle Impostazioni. Il campo si legge qui,
        //come il campo Pagine: un intervallo sbagliato ferma tutto prima di svuotare.
        const siglaCensura = EsportazioneCorreggo.simboloDiCensura(tipoExportObj.titolo,
            (idSezione, idVoce) => pluginMiddleware.valoreImpostazione(idSezione, idVoce));
        let pagineNascoste = [];
        if (siglaCensura != null) {
            const nomiPagine = [];
            for (let p = 0; p < app.activeDocument.pages.length; p++) {
                nomiPagine.push(app.activeDocument.pages.item(p).name);
            }
            const nascoste = EsportazioneCorreggo.pagineDaNascondere($("#pagineNascostePerCorreggo").val(), nomiPagine,
                (testo) => confronti.pagineDellIntervallo(testo));
            if (nascoste.errore != null) {
                hideLoading();
                messaggioUtente("Code FIP-21 Esportazione verso Correggo non avviata: nel campo Pagine nascoste " + nascoste.errore +
                    ". Scrivi un intervallo come 1-4, pagine singole come 3,7,9, oppure lascialo vuoto per non nascondere niente.", "error");
                return;
            }
            pagineNascoste = nascoste.pagine;
        }
        const pagineDaCoprire = EsportazioneCorreggo.pagineDaCoprire(pagineNascoste, pagineScelte);
        let percorsoSimbolo = null;

        //IST-462: il livello dei bollini dalle Impostazioni e, dopo il controllo qui sotto, il testo del bollino
        //di ogni box (per id del gruppo). Un box senza bollino ha l'alias vuoto.
        const livelloBollini = EsportazioneCorreggo.livelloDeiBollini(tipoExportObj.titolo,
            (idSezione, idVoce) => pluginMiddleware.valoreImpostazione(idSezione, idVoce));
        let aliasDeiBox = {};

        //IST-611: con la voce soloPdf delle Impostazioni si pubblica il solo PDF: pagine e lista dei box partono
        //vuote. I controlli sui box (primaria, bollini) non servono: nessun box viene inviato.
        const soloPdf = EsportazioneCorreggo.soloPdf(tipoExportObj.titolo,
            (idSezione, idVoce) => pluginMiddleware.valoreImpostazione(idSezione, idVoce));

        //TASK-2a519749: per una lavorazione maschera la propagazione (solo pilota o tutti i figli).
        //TASK-fa294d39: la decide la casella "Esporta solo pilota" della scheda Esporta (accesa: pilota; spenta:
        //tutti), che conta solo dove compare. Per le altre lavorazioni nessun campo nuovo.
        const metaKitProxy = ficoProcess.metaLavorazioneCorrente != null ? ficoProcess.metaLavorazioneCorrente.meta : null;
        const propagazioneKitProxy = KitProxy.propagazioneExport(tipoExportObj.titolo,
            KitProxy.mostraSoloPilota(metaKitProxy, tipoExportObj.titolo) && ficoProcess.soloPilotaKitProxy === true);
        const campiKitProxy = KitProxy.campiExport(metaKitProxy, propagazioneKitProxy);


        let xhrSvuota= new XMLHttpRequestClient();
        xhrSvuota.onload = async (objResult, parsed) => {
            try {

                if (objResult.esito) {
                    // let tipoExportObj = this.sourceTipiExport.content.find(te=>te.codice=="CORREGGO");
                    // if (tipoExportObj==null)
                    // {
                    //     hideLoading();
                    //     messaggioUtente("Tipo di export CORREGGO non trovato!");
                    //     return;
                    // }

                    //let tipoExportVOL = this.sourceTipiExport.content.find(te=>te.codice=="VOL");//Si usa questo per il naming convention, almeno per adesso 


                    //Leggo la lista che DEVE essere aggiornata
                    var file = readFile(Utility.percorsoListaKit(idKitLavorazione));

                    let pages = app.activeDocument.pages;

                    let resultEsportazioneDato = [];
                    let pagsData=[];

                    let marginXOffset=(app.activeDocument.marginPreferences.left + app.activeDocument.marginPreferences.right);

                    //IST-611: con soloPdf non si legge nessuna pagina: pagine e lista partono vuote, il PDF resta quello di sempre.
                    for (let p = 0; p < pages.length && !soloPdf; p++) {
                        let pItem = pages.item(p);
                        //TASK-0dd7fb81: solo le pagine del campo Pagine, se l'operatore le ha indicate.
                        if (!EsportazioneCorreggo.includePagina(pagineScelte, pItem.name)) {
                            continue;
                        }

                        showLoading("Esportazione pag. " + pItem.name);
                        await Utility.sleep(500);
                        //pagProg = pItem.name;

                        // setTimeout(function () {
                        //     showLoading("Esportazione pag. " + pItem.name);
                        // }, 100);
                        
                        let pageOffset=0;

                        if (pItem.bounds[1] !=0)
                            pageOffset=pItem.bounds[3]-pItem.bounds[1];//app.activeDocument.documentPreferences.pageWidth + marginXOffset;
                        //else if (pItem.bounds[1]<-1)
                            //pageOffset=(app.activeDocument.documentPreferences.pageWidth+marginXOffset)*-1;

                        let page_data_bounds= [pItem.bounds[0],pItem.bounds[1]-pageOffset,pItem.bounds[2],pItem.bounds[3]-pageOffset];

                        // if (pItem.bounds[1] >1)
                        //     pageOffset=app.activeDocument.documentPreferences.pageWidth + marginXOffset;
                        // else if (pItem.bounds[1]<-1)
                        //     pageOffset=(app.activeDocument.documentPreferences.pageWidth+marginXOffset)*-1;

                        pagsData.push({numero:parseInt(pItem.name), bounds:page_data_bounds});

                        //I20-1316: una pagina nascosta va nel PDF coperta dal simbolo, ma senza i suoi box:
                        //in Correggo non si tocca nessuna sua referenza.
                        if (EsportazioneCorreggo.nascondePagina(pagineNascoste, pItem.name)) {
                            continue;
                        }

                        //Preparazione dei dati
                        for (var j = 0; j < pItem.groups.length; j++) {
                            var group = pItem.groups.item(j);
                            
                            console.log("export progress -> pag " + pItem.name + " __ " + (j+1) + " di " + pItem.groups.length);

                            try
                            {
                                let dna = Utility.getDnaOfBox(group);
                                if (dna != null) {

                                    //Raccolgo tutte le label indd e relativi item
                                    //let allBoxItems = group.allPageItems;
                                    let dbItems = Utility.getAllFieldsInGroup(group); //[];
                                    // for (let bi = 0; bi < allBoxItems.length; bi++) {
                                    //     let element = allBoxItems[bi];
                                    //     if (element.label != "") {
                                    //         dbItems.push({ label: element.label, item: element });
                                    //     }
                                    // }

                                    //La primaria del gruppo: i box senza sono gia' stati fermati prima di svuotare.
                                    let objItem = ficoProcess.recordDelBoxPerCorreggo(file.records, dna);
                                    if (objItem != null) {
                                        
                                        //Ref dati estraiamo lo schema campi
                                        //I20-1157: anche per Correggo valgono solo le azioni dell'area della lavorazione
                                        let areaLav = ficoProcess.getAreaLavorazioneCorrente();
                                        let schemaAzioni = await cambiStrutturaliJs.getCambioStrutturalePath(objItem, group, areaLav ? areaLav.sigla : null);
                                        //I20-1297: le azioni dichiarate EsclusaDaCorreggo non arrivano alla sua tendina, che resta quella di prima.
                                        schemaAzioni = cambiStrutturaliJs.azioniPerCorreggo(schemaAzioni);
                                        let data = { boxName: group.label, azioni: [], itemRefStringfied:null, pag:parseInt(pItem.name), bounds:[group.geometricBounds[0],group.geometricBounds[1]-pageOffset,group.geometricBounds[2],group.geometricBounds[3]-pageOffset]};

                                        objItem = objItem.recordInTracciato;

                                        let objToStringy = {};

                                        //Raccolgo lista dei campi indd sensibili
                                        for (let i = 0; i < schemaAzioni.length; i++) {
                                            let azione = schemaAzioni[i];
                                            let labelIndd = "";
                                            let compiledValue = "";

                                            let boundsEl = [group.geometricBounds[0],group.geometricBounds[1]-pageOffset,group.geometricBounds[2],group.geometricBounds[3]-pageOffset];

                                            if (azione.campiInddCoinvolti != null && azione.campiInddCoinvolti.length > 0) {
                                                //Faccio il binding dei campi coinvolti  nell'istruzione, se li trovo
                                                for (let i2 = 0; i2 < azione.campiInddCoinvolti.length; i2++) {
                                                    let campoCoinvolto = azione.campiInddCoinvolti[i2];

                                                    let refItem = dbItems.find(c => Utility.parseLabel(c.label) == Utility.parseLabel(campoCoinvolto.label));
                                                    if (refItem != null) {
                                                        //campoCoinvolto.item=refItem;
                                                        labelIndd = Utility.parseLabel(campoCoinvolto.label);
                                                        if (azione.labelELementCorreggo!=null)
                                                            labelIndd = azione.labelELementCorreggo;

                                                        compiledValue = refItem.item.contents;

                                                        if (refItem.item.constructorName!="Line")
                                                        {
                                                            let startY=refItem.item.geometricBounds[0];//descrItem.item.lines.item(0).baseline-5;
                                                            if (Utility.parseLabel(refItem.item.label)=="descrizione")
                                                            {
                                                                startY = refItem.item.lines.item(0).baseline-5;
                                                            }

                                                            boundsEl = [startY,refItem.item.geometricBounds[1]-pageOffset,refItem.item.geometricBounds[2],refItem.item.geometricBounds[3]-pageOffset];
                                                        }
                                                        else
                                                        {
                                                            let endY = refItem.item.characters.item(0).baseline;
                                                            let startX = refItem.item.horizontalOffset;
                                                            let endX = refItem.item.endHorizontalOffset;
                                                            boundsEl = [endY-5,startX-pageOffset,endY,endX-pageOffset];

                                                        }

                                                        break;
                                                    }


                                                }
                                            }
                                            else {
                                                //Istruzioni al livello di box
                                                //L'unico compiled field a livello di box hce posso mettere è il codice del box
                                                labelIndd = "base";
                                                compiledValue = objItem.codiceBox;
                                            }

                                            if (labelIndd != "") {
                                                let objAz = { id:azione.id, titolo: azione.titolo, compiledValue: compiledValue, labelIndd: labelIndd, istruzioni: [], bounds:boundsEl };
                                                for (let i3 = 0; i3 < azione.istruzioni.length; i3++) {
                                                    let instr = azione.istruzioni[i3];

                                                    let objInstr = {};
                                                    if (instr.valore != null) {
                                                        if (typeof instr.valore === "object") {
                                                            //Scelta valore
                                                            objInstr.tipoDato = "array";
                                                            objInstr.valore = instr.valore;
                                                        }
                                                        else {
                                                            //Valore singolo netto
                                                            objInstr.tipoDato = typeof instr.valore;
                                                            objInstr.valore = [instr.valore];
                                                        }
                                                    }
                                                    else {
                                                        //Manuale dall'utente
                                                        objInstr.tipoDato = typeof objItem[instr.field];//leggo il tipo dato meta che verrebbe alterato dall'operatore
                                                        objInstr.valore = [];
                                                    }

                                                    objInstr.field = instr.field;
                                                    // if (instr.triggerActionId!=null)
                                                    //     objInstr.triggerActionId=instr.triggerActionId;
                                                    if (instr.primary!=null)
                                                        objInstr.primary=instr.primary;
                                                    // if (instr.autocomplete!=null)
                                                    //     objInstr.autocomplete=instr.autocomplete;

                                                    objToStringy[objInstr.field.replace("$",".")]=objItem[objInstr.field.replace("$",".")];

                                                    objAz.istruzioni.push(objInstr);
                                                }

                                                data.azioni.push(objAz);
                                                
                                            }

                                        }

                                        //Dopo averli raccolti è il momento di riumovere eventuali campi con triggerIdAction che puntano ad un'azione non esistente
                                        // data.azioni.forEach(a=>{

                                        //     let istruzioniNoTrigger = a.istruzioni.filter(a2 =>
                                        //         a2.triggerActionId==null
                                        //     );

                                        //     let triggerActionValide = a.istruzioni.filter(a2 =>
                                        //         data.azioni.some(a3 => a3.id === a2.triggerActionId)
                                        //     );

                                        //     a.istruzioni = istruzioniNoTrigger.concat(triggerActionValide);
                                        //     for (let i4 = 0; i4 < a.istruzioni.length; i4++) 
                                        //     {
                                        //         let objInstr = a.istruzioni[i4];
                                        //         if (objItem[objInstr.field]!=null)
                                        //             objToStringy[objInstr.field]=objItem[objInstr.field];
                                        //     }

                                        // });



                                        
                                        objToStringy["Referenza.Codice"]=objItem["Referenza.Codice"];
                                        objToStringy["Scatto.CodiceGruppo"]=objItem["Scatto.CodiceGruppo"];

                                        //I20-1257: chi e' il box, dal suo DNA. Un derivato ha lo stesso codice
                                        //dell'originale: senza questi campi Correggo li confonde. Viaggiano
                                        //dentro itemRefStringfied, che Istanta passa a Correggo com'e'.
                                        objToStringy["Correggo.Box"] = DnaBox.identitaPerCorreggo(dna);

                                        //IST-462: il testo del bollino legato al box. TASK-f458dc76: la chiave c'e'
                                        //sempre, "" senza bollino; Correggo4 tiene l'alias a null, col codice del box.
                                        objToStringy[EsportazioneCorreggo.CHIAVE_ALIAS] = EsportazioneCorreggo.aliasDelBox(aliasDeiBox, group.id);

                                        //Aggiunta custom di campi di controllo, non per forza coinvolti nelle istruzioni
                                        //Servono a Correggo ad esempio per la gestione delle policy
                                        if (pluginMiddleware.getCampo("metaAggiuntiviPerEsportazioneCorreggo") !== null)
                                        {
                                            pluginMiddleware.getCampo("metaAggiuntiviPerEsportazioneCorreggo").forEach(f=>{
                                                objToStringy[f]=objItem[f];
                                            });
                                        }

                                        data.itemRefStringfied = JSON.stringify(objToStringy);
                                        //Aggiungo anche la descrizione e questo si fa staticamente
                                        let descrItem = dbItems.find(c => Utility.parseLabel(c.label) == "descrizione");

                                        if (descrItem!=null)
                                        {
                                            try
                                            {
                                                let startY=descrItem.item.lines.item(0).baseline-5;
                                                let objAz = { titolo: "Cambia descrizione", compiledValue: TestoTag.componiStringTagFromInndTextFrame(descrItem.item), labelIndd: "descrizione", istruzioni: [], bounds:[startY,descrItem.item.geometricBounds[1]-pageOffset,descrItem.item.geometricBounds[2],descrItem.item.geometricBounds[3]-pageOffset] };
                                                data.azioni.push(objAz);
                                            }
                                            catch(err)
                                            {
                                                console.error(err);
                                            }
                                        }

                                        var nomeFotoPrimaria = pluginMiddleware.getCampo("nomeFotoPrimaria") !== null ? pluginMiddleware.getCampo("nomeFotoPrimaria") : "immagine";
                                        var nomeFotoSecondaria = pluginMiddleware.getCampo("nomeFotoSecondaria") !== null ? pluginMiddleware.getCampo("nomeFotoSecondaria") : "foto_secondaria";

                                        let immagineItem = dbItems.find(c => c.label.indexOf(nomeFotoPrimaria)==0);
                                        if(immagineItem==null)
                                        {
                                            //cerchiamo una secondaria come fallback
                                            immagineItem = dbItems.find(c => c.label.indexOf(nomeFotoSecondaria) == 0);
                                        }

                                        if (immagineItem!=null)
                                        {
                                            let objAzImg = { titolo: "Cambia immagine o selezione P/S", compiledValue: objItem["Foto.guidid"], labelIndd: "immagine", istruzioni: [], bounds:[immagineItem.item.geometricBounds[0],immagineItem.item.geometricBounds[1]-pageOffset,immagineItem.item.geometricBounds[2],immagineItem.item.geometricBounds[3]-pageOffset] };
                                            data.azioni.push(objAzImg);
                                        }

                                        resultEsportazioneDato.push(data);


                                    }
                                }
                            }
                            catch(err_export)
                            {
                                console.error(err_export);
                            }
                        }
                    }


                    console.log(resultEsportazioneDato);

                    //IST-611: con soloPdf resultEsportazioneDato e pagsData sono vuoti: a Correggo arrivano lista e pagine vuote.
                    if (soloPdf) {
                        messaggioUtente("Code FIP-30 Pubblicazione del solo PDF: nessun dato dei box inviato a Correggo", "info");
                    }
                    let pack = {lista:resultEsportazioneDato, pagine:pagsData};
                    //TASK-0dd7fb81: l'alias della promo, se l'operatore l'ha scritto. Istanta compone il resto della promo.
                    if (promoDelPacchetto != null) {
                        pack.promo = promoDelPacchetto;
                    }


                    console.log(pack);
           



                    let meta = JSON.stringify(pack);

                    var xhr = new XMLHttpRequestClient();
                    xhr.onload = async (objResult, parsed) => {
                        
                        try {
                            try {

                                //TASK-d0adc1d8: la risposta del servizio Correggo arriva intera e va nella console di
                                //Utility; poi il messaggio finale, che nel riquadro prende il suo posto.
                                const esitoCorreggo = EsportazioneCorreggo.esitoDellInvio(objResult);
                                if (esitoCorreggo.risposta != null)
                                {
                                    messaggioUtente("Code FIP-14 Risposta del servizio Correggo: " + esitoCorreggo.risposta, "info");
                                }
                                if (objResult.esito)
                                {
                                    console.log("Fine upload");
                                }
                                messaggioUtente(esitoCorreggo.testo, esitoCorreggo.stile);

                                hideLoading();

                                //TASK-d0adc1d8: un Correggo esterno restituisce versione e link. Con la versione il PDF
                                //esportato prende _vN; con il link si apre il popup di esportazione riuscita.
                                let nomePdf = fileName;
                                if (esitoCorreggo.versione != null)
                                {
                                    nomePdf = await ficoProcess.rinominaPdfConVersione(exportPath, fileName, esitoCorreggo.versione) || fileName;
                                }
                                if (esitoCorreggo.link != null)
                                {
                                    ficoProcess.popupEsportazioneRiuscita(esitoCorreggo.link, esitoCorreggo.versione, nomePdf);
                                }

                            }
                            catch (e) { }

                        }
                        catch (e) { 
                            messaggioUtente("Errore: " + e, "error");
                        }
                    }

                    xhr.onreadystatechange = function () { };
                    xhr.onerror = function () { 
                        messaggioUtente("Errore di chiamata!", "error");
                        hideLoading();
                    };


                    //I20-1061: la voce del documento per questa macchina (copiata qui se era solo altrove)
                    var voceLavorazioneExport = Utility.voceLavorazione(pathLavorazione, idMacchina(), app.activeDocument.name, libroDelDocumentoInLavorazione(app.activeDocument.name));
                    var file = voceLavorazioneExport != null ? [voceLavorazioneExport] : null;
                    if(file == null){
                        hideLoading();
                        messaggioUtente("Errore: File lavorazioni.json non trovato", "error");
                        return;
                    }
                    
                    let firstRec = contenutoKitInLavorazione.records.find(f=>f.recordInTracciato["StatoSelezione"]==1);//[0];
                    let names=firstRec.recordInTracciato["Kit.Names"];

                    //if (names==null)


                    //let guidIDDelCazzo = "691e92ec-9fd7-42b5-9b1e-e61ae20e203d";
                    //let fileName = names.find(nc => nc.guidIdTipoExport == guidIDDelCazzo).nomeFile;
                    let fileName = names.find(nc => nc.guidIdTipoExport == tipoExportObj.guidID).nomeFile;
                    let objLavorazione = file.find(f=>f.file == app.activeDocument.name)

                    let fd = new FormData();

                    fd.append("guidKitRuntime", objLavorazione.details.guidId);
                    fd.append("tipoExport", tipoExportObj.guidID);
                    fd.append("nomeFile", fileName);//Da togliere .pdf appena si sitema la NC
                    //let metaStr=JSON.stringify(meta);
                    fd.append("meta", meta);
                    //TASK-2a519749: propagazione e pilota atteso solo per una lavorazione maschera (Meta della voce, la
                    //stessa di guidKitRuntime), con la propagazione decisa prima di svuotare (TASK-fa294d39: dalla casella Esporta solo pilota).
                    const campiInvioKitProxy = KitProxy.campiExport(KitProxy.metaDi(objLavorazione.details), propagazioneKitProxy);
                    Object.keys(campiInvioKitProxy).forEach(k => fd.append(k, campiInvioKitProxy[k]));

                    showLoading("Creazione file...");
                    await Utility.sleep(500);

                    let templateObj = app.pdfExportPresets.itemByName(tipoExportObj.codice);
                    //TASK-0dd7fb81: il PDF ha le stesse pagine del pacchetto; "" e' tutto il documento, come prima.
                    app.pdfExportPreferences.pageRange = EsportazioneCorreggo.pageRange(pagineScelte);
                    try {
                        //I20-1316: le pagine nascoste coperte dal simbolo solo per il tempo del PDF.
                        ficoProcess.copriPagineNascoste(app.activeDocument, pagineDaCoprire, percorsoSimbolo);
                        app.activeDocument.exportFile(ExportFormat.PDF_TYPE, exportPath + fileName, false, templateObj);
                    }
                    finally {
                        app.pdfExportPreferences.pageRange = "";
                        ficoProcess.togliCoperturaPagineNascoste(app.activeDocument);
                    }
                    const fileBuffer = fs.readFileSync(exportPath + fileName);

                    fd.append("file", fileBuffer);

                    //TASK-b3447241: in prova il JSON del pacchetto resta accanto al PDF e ci si ferma prima dell'invio.
                    if (provaSenzaInvio) {
                        const percorsoJson = exportPath + String(fileName).replace(/\.pdf$/i, "") + "_correggo.json";
                        fs.writeFileSync(percorsoJson, JSON.stringify(pack, null, 2));
                        hideLoading();
                        messaggioUtente("PROVA SENZA INVIO: niente inviato a Fidelity e Correggo. PDF e JSON in " + exportPath, "success");
                        return;
                    }

                    console.log("Inizio upload");
                    showLoading("Upload verso FidelityPromotion...");

                    xhr.sendFiles("FicoProcess/esportaMateriale", fd, "POST");
                }
            }
            catch (e) {
                console.error("Errore durante l'upload: ", e);
                messaggioUtente("Code FIP-14 Errore generico durante l'upload: " + e, "error");
                hideLoading();
            }
        }

        //I box senza primaria fermano l'esportazione prima di svuotare: dopo, su Fidelity il volantino
        //esportato prima sarebbe gia' cancellato e Correggo resterebbe senza.
        //IST-611: con soloPdf non parte nessun box, e il controllo non serve.
        const listaKit = soloPdf ? null : readFile(Utility.percorsoListaKit(idKitLavorazione));
        if (listaKit != null && listaKit.records != null) {
            const senzaPrimaria = ficoProcess.boxSenzaPrimariaPerCorreggo(app.activeDocument, listaKit.records, pagineScelte, pagineNascoste);
            if (senzaPrimaria.length > 0) {
                hideLoading();
                messaggioUtente("Code FIP-19 Esportazione verso Correggo bloccata: questi box non hanno una referenza primaria selezionata, " +
                    "e Correggo riceverebbe i prezzi di un'altra referenza del gruppo. Scegli la primaria nella scheda ref e riesporta. " +
                    senzaPrimaria.map(b => "Pag. " + b.pagina + ": " + b.gruppo).join(" · "), "error");
                return;
            }
        }

        //IST-462: i bollini si legano ai box prima di svuotare: un bollino che non si sa a quale box dare ferma
        //l'export, e il volantino gia' esportato resta com'era.
        //IST-611: con soloPdf i bollini non si legano: nessun box viene inviato.
        if (livelloBollini != null && !soloPdf) {
            const bollini = ficoProcess.bolliniPerCorreggo(app.activeDocument, livelloBollini, pagineScelte, pagineNascoste);
            if (bollini.errori.length > 0) {
                hideLoading();
                messaggioUtente("Code FIP-24 Esportazione verso Correggo bloccata: alcuni bollini del livello " + livelloBollini +
                    " non si possono legare a un box. Sistemali e riesporta. " + bollini.errori.join(" · "), "error");
                return;
            }
            aliasDeiBox = bollini.perBox;
            //IST-607: un bollino che esce in parte dal suo box non ferma l'export: si segnala e si prosegue.
            if (bollini.sbordano.length > 0) {
                messaggioUtente("Code FIP-31 Esportazione verso Correggo: alcuni bollini del livello " + livelloBollini +
                    " escono in parte dal loro box, controllali. " + EsportazioneCorreggo.avvisoBolliniCheSbordano(bollini.sbordano), "warning", false, 10);
            }
        }

        //I20-1316: il simbolo si scarica prima di svuotare: senza, le pagine nascoste arriverebbero in Correggo scoperte.
        if (pagineDaCoprire.length > 0) {
            showLoading("Simbolo di censura " + siglaCensura);
            const simbolo = await ficoProcess.simboloDiCensuraNeiLoghi(siglaCensura);
            if (simbolo.errore != null) {
                hideLoading();
                messaggioUtente("Code FIP-22 Esportazione verso Correggo non avviata: " + simbolo.errore + ".", "error");
                return;
            }
            percorsoSimbolo = simbolo.percorso;
        }

        //TASK-b3447241: in prova il volantino gia' esportato su Fidelity non si svuota: si prepara subito.
        if (provaSenzaInvio) {
            await xhrSvuota.onload({ esito: true }, true);
            return;
        }

        xhrSvuota.send("FicoProcess/svuotaMaterialeKitFP/" + idKitLavorazione+"/"+ tipoExportObj.guidID + KitProxy.queryStringSvuotamento(campiKitProxy), null, "GET");



        

    }
}

module.exports = FicoProcess;