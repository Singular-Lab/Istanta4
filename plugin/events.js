const { app } = require('indesign');
const XMLHttpRequestClient = require('./XMLHttpRequestClient');
const {Utility} = require('./utility');
const { refSelected } = require('./schedaRef');
const {Logger} = require('./logger');
//I20-1124: la versione precedente di un box, sul suo livello, non e' una ref da aprire.
const VersionePrecedente = require('./versionePrecedente');

/// I20-1002: il registro degli eventi di background del Plugin.
///
/// InDesign non avvisa quando qualcosa cambia, e nemmeno il server: questa classe interroga
/// tutto a intervalli regolari, confronta con quello che aveva visto l'ultima volta, e quando
/// qualcosa e' cambiato emette un evento. Chi vuole saperlo si registra con addEventListener.
///
/// Gli eventi non sono solo quelli del documento: connessione, sessione e raggiungibilita' di
/// Istanta sono eventi di background come gli altri, ed e' il motivo per cui stanno qui.
///
/// indexNew ne crea UNA SOLA istanza, indesignEvents. Gli altri file la usano quasi solo per
/// setBusy, che sospende il ciclo durante le operazioni lunghe.
class InddEvents {
    mainInterval = null;
    lastActiveDocument = null;
    lastActiveLibro = null;
    lastSelectedPage = null;
    //TASK-11da31cc: quante pagine aveva il documento al giro prima (null dopo un cambio di documento).
    //TASK-d8441296: { identita, numero }: il numero vale solo per il documento con quell'identita'.
    ultimoConteggioPagine = null;
    //TASK-d8441296: { identita, ordine }: gli id delle pagine, per accorgersi di una pagina spostata, che
    //non cambia il numero. Si leggono ogni INTERVALLO_ORDINE_PAGINE, non a ogni giro.
    ultimoOrdinePagine = null;
    ultimaLetturaOrdinePagine = 0;
    INTERVALLO_ORDINE_PAGINE = 1000;

    lastSelectionID = []; //Array di id di oggetti selezionati
    lastSelectionIDValidated = [];
    lastSelectionDetails = [];
    lastInvalidSelectionID = [];//Tiene memoria dell'ultima selezione app presa in esame a prescindere dalle logiche di interpretazione

    lastValidRefsSelection={dataSelezione:null, refs:[]};

    timestampInizioSelezione = null;
    timeStampStatus = null;
    timeStampTime = null;
    //timeStampSession=null;
    //pingFailedNumber = 0;


    istantaState = IstantaState.None;//0-None 1-Logged 2-NotLogged 3-IstantaDown
    isOnline = false;

    checkStatusInProcess = false;
    // pingInProcess=false;
    // checkSessionInProgress = false;

    listeners = [];

    xhrCheckSession=null;
    sessionCallTimeout=null;

    isBusy=false;
    asleep=false;
    guardiaSelezione=null;
    avvisoAppMancante=false;

    //I20-981: il Report Integrita' tiene isBusy per tutto il tempo in cui resta aperto, e
    //con isBusy questo ciclo si fermava prima di accorgersi del cambio di documento. Il
    //controllo che chiude il report vive fuori da quel cancello, rallentato perche' chiedere
    //il percorso del documento attivo costa una chiamata a InDesign.
    INTERVALLO_CONTROLLO_REPORT = 500;
    timeStampControlloReport = 0;
    controlloReportInCorso = false;

    //Lista eventi
    EVENT_NEW_DOCUMENT_SELECTED = "newDocumentSelected";//Cambio di selezione di un documento
    EVENT_NEW_LIBRO_OPENED = "newLibroOpened";//Apertura libro
    EVENT_NO_DOCUMENT_OPENED = "noDocumentsOpened";//Nessun file aperto in InDesign

    EVENT_NEW_PAGE_SELECTED = "newPageSelected";//Cambio pagina di lavorazione
    EVENT_PAGES_CHANGED = "pagesChanged";//TASK-11da31cc: pagine aggiunte o eliminate nel documento

    EVENT_NEW_MULTISELECTION = "newMultiSelection";//Nuova selezione di oggetti
    EVENT_NEW_REF_SELECTED = "newRefSelected";//Nuova ref selezionata
    EVENT_NEW_VERSIONE_PRECEDENTE_SELECTED = "newVersionePrecedenteSelected";//I20-1124: selezionata la versione precedente di un box
    EVENT_NEW_MULTIREF_SELECTED = "newMultiRefSelected";//Nuova ref selezionata
    EVENT_NEW_MULTIREF_VERSIONI_MISTE_SELECTED = "newMultiRefVersioniMisteSelected";//I20-1063: versioni precedenti e box in pagina selezionati insieme
    EVENT_NEW_ARTWORK_MULTIREF_POTENTIAL_SELECTED = "newArtworkMultiRefSelected";//Nuovo possibile artwork
    EVENT_NEW_ARTWORK_SELECTED = "newArtworkSelected";//Nuova artwork selezionata
    EVENT_NEW_GRIGLIA_SELECTED = "newGrigliaSelected";//Nuova griglia selezionata
    EVENT_NEW_BOX_GRIGLIA_SELECTED = "newBoxGrigliaSelected";//TASK-13f15b99: selezionati soltanto box della griglia: [griglia, box]
    
    EVENT_NO_REF_SELECTED = "noRefSelected";//Nessuna ref selezionata
    EVENT_NEW_REF_FIELD_SELECTED = "newRefFieldSelected";//Nuovo campo ref selezionato
    EVENT_NEW_SELECTION_INVALID_POTENTIAL = "newSelectionInvalidPotential";//Nuova selezione di oggetti

    EVENT_ONLINE = "isOnline";//Connessione attiva
    EVENT_OFFLINE = "isOffline";//Connessione inattiva

    EVENT_USER_LOGGED = "userLogged";//Utente loggato
    EVENT_USER_NOT_LOGGED = "userNotLogged";//Utente non loggato

    EVENT_ISTANTA_DOWN = "istantaDown";

    EVENT_REF_PAGECHANGED = "refPagChanged";//Nuova griglia selezionata    

    //PARAMETRI VALUTAZIONALI
    INTERVALLO_SELEZIONE_STABILE = 100;//valore in millisecondi
    
    INTERVALLO_STATUS = 10000;//valore in millisecondi
    INTERVALLOTIMESTAMP = 3000;
    //TASK-9d0fffc9: oltre questo tempo www.google.com si considera senza risposta, e quindi la
    //connessione assente. Sta sotto INTERVALLO_STATUS: il controllo dopo parte all'ora giusta.
    TEMPO_MASSIMO_PING_MS = 8000;
    //TASK-9d0fffc9: il primo esito del controllo si comunica sempre, anche se e' offline.
    primoStatoEmesso = false;
    //TASK-9d0fffc9: quando e' partito il controllo in corso, per il registro dell'avvio.
    inizioControlloStato = null;
    //TASK-9d0fffc9: le uscite anticipate dal ciclo gia' registrate, una volta ciascuna.
    usciteRegistrate = {};
    //INTERVALLO_SESSIONE = 5000;//valore in millisecondi

    //dimensioni finestra del plugin
    lastWidthDimension = 0;
    lastHeightDimension = 0;

    previousSelectionEventTriggered = null;
    policyIsLocked = false;

    constructor() {
        this.timeStampStatus = Date.now();
        console.log(this.timeStampStatus);

        this.init(true);

    }

    /// Avvia il ciclo. E' lungo perche' E' il ciclo: a ogni giro interroga InDesign e il
    /// server, confronta con l'ultima osservazione ed emette quello che e' cambiato.
    init(firstCheck = false) {
        let me = this;

        //this.checkSession();
        //this.checkStatus(this.checkStatusResonse);

        this.mainInterval = setInterval(async function () {

            try {

                //TASK-9d0fffc9: il primo giro, nel registro dell'avvio.
                if (!me.primoGiroRegistrato) {
                    me.primoGiroRegistrato = true;
                    me.passoAvvio("Ciclo degli eventi: primo giro");
                }

                if (me.asleep) {
                    me.uscitaAvvio("pannello sospeso (asleep)");
                    return;
                }

                //I20-1045: senza app il ciclo non puo' far niente. Usciva in silenzio, e il pannello
                //restava su "Avvio in corso" senza un log; ora lo dice, una volta sola.
                if (app == null) {
                    if (!me.avvisoAppMancante) {
                        me.avvisoAppMancante = true;
                        console.error("I20-1045: InDesign non ha reso disponibile app: il ciclo degli eventi non parte.");
                        me.uscitaAvvio("app di InDesign assente (I20-1045)");
                    }
                    return;
                }

                //I20-1116, lotto 2: anche la larghezza del pannello. Nella vista affiancata #wrapper
                //resta fermo alla larghezza di sinistra, e allargare o stringere il pannello non si vedrebbe.
                if(document.getElementById("wrapper").clientWidth != lastWidthDimension || document.getElementById("wrapper").clientHeight != lastHeightDimension
                    || (typeof VistaAffiancata !== "undefined" && VistaAffiancata.larghezzaPannello() != lastPannelloDimension)){
                    onresizeWindow();
                }

                await me.controllaChiusuraReportIntegrita();

                if (me.isBusy){
                    //console.warn("IsBusy: "+me.isBusy)
                    me.uscitaAvvio("Plugin occupato (isBusy)");
                    return;
                }

                //I20-1074: con una scheda aperta in vista controllata la selezione non porta altrove.
                //isBusy da solo non basta: molte funzioni lo rimettono a false e la vigilanza della
                //scheda lo riafferma ogni 600 ms; in mezzo una deselezione mandava alla home con le
                //icone nascoste. Deselezionare il box lo gestisce la vigilanza, come la X.
                if (me.vistaControllataAperta()) {
                    return;
                }
                //console.warn("IsBusy: "+me.isBusy)



            //Unica funzione perpetua nel tempo ed in ascolto di ciò che avviene in inDesign
                // if (Date.now() - me.timeStampTime > me.INTERVALLOTIMESTAMP)
                // {
                //     me.timestamp();
                //     me.timeStampTime = Date.now();
                // }

                //console.log("Entro in interval ---> " + (Date.now() - me.timeStampStatus) );

                //if (Date.now() - me.timeStampStatus > me.INTERVALLO_STATUS) {


                    //console.log(">>>PROCESS");
                    
                    //Unica funzione perpetua nel tempo ed in ascolto di ciò che avviene in inDesign
                    if (Date.now() - me.timeStampTime > me.INTERVALLOTIMESTAMP) {
                        //console.log("timestamp");
                        me.timestamp();
                        me.timeStampTime = Date.now();
                        //console.log("timestamp");
                    }

                    if (Date.now() - me.timeStampStatus > me.INTERVALLO_STATUS) {

                        //console.log("check status");
                        //console.log("Check ping " + me.pingInProcess);
                        if (me.checkStatusInProcess) {
                            //TASK-9d0fffc9: il controllo di prima non ha ancora risposto.
                            if (!me.usciteRegistrate.controlloInCorso) {
                                me.usciteRegistrate.controlloInCorso = true;
                                me.passoAvvio("Controllo connessione: il precedente non ha ancora risposto, non ne parte un altro",
                                    me.inizioControlloStato != null ? "in corso da " + (Date.now() - me.inizioControlloStato) + " ms" : null, "warning");
                            }
                        }
                        if (!me.checkStatusInProcess) {
                            //Effettuo ping per controllare la connesione
                            me.checkStatus(me.checkStatusResonse);
                            //console.log("Check ping");
                            me.timeStampStatus = Date.now();
                        }
                    }

                    //I20-1047: a sessione aperta la versione del Plugin si ricontrolla ogni due minuti
                    //(VersionePlugin.INTERVALLO_CONTROLLO_MS), con la stessa funzione del login. Prima
                    //si controllava solo al login, e chi non perdeva mai la sessione non vedeva mai una
                    //versione nuova. Il ciclo qui e' gia' fermo se il Plugin e' occupato: il blocco non
                    //arriva a meta' di un'impaginazione. checkStatus e getSession restano ogni 10 s.
                    if (typeof VersionePlugin !== "undefined" && typeof controllaVersionePubblicata === "function"
                        && VersionePlugin.eOraDiControllare(VersionePlugin.ultimoControllo, Date.now(), me.istantaState == IstantaState.Logged)) {
                        controllaVersionePubblicata();
                    }

                    if (app.documents.length > 0) {
                        //console.log("Documenti aperti: "+app.documents.length);

                        //Controllo intanto se il documento è lo stesso
                        //console.log("Documenti aperti: "+app.documents.length);

                        //console.log("Selezione intercettata");

                        //TASK-325cdb29: il percorso, o il nome per un documento mai salvato (Cmd+N).
                        //TASK-d8441296: il documento attivo si legge una volta sola: identita' e numero di
                        //pagine vengono dallo stesso documento, anche se in mezzo cambia quello davanti.
                        const documentoAttivo = app.activeDocument;
                        var identita = await InddEvents.identitaDocumento(documentoAttivo);
                        if (me.lastActiveDocument != identita) {
                            me.lastActiveDocument = identita;
                            me.lastActiveLibro=null;
                            me.ultimoConteggioPagine=null;
                            me.ultimoOrdinePagine=null;
                            me.policyIsLocked=false;
                            me.fireEvent(me.EVENT_NEW_DOCUMENT_SELECTED, [app.activeDocument]);
                        }
                        else {

                            //Se si tratta di un documemto NON ancora in lavorazione, fermare i controlli
                            if(me.policyIsLocked){
                                return;
                            }

                            //Analisi del cambio pagina
                            let activeWindow = await app.activeWindow;
                            if (activeWindow != null) {
                                if (activeWindow.activePage != null && me.lastSelectedPage != activeWindow.activePage.name) {
                                    me.lastSelectedPage = activeWindow.activePage.name;
                                    me.fireEvent(me.EVENT_NEW_PAGE_SELECTED, [me.lastSelectedPage]);
                                }
                            }

                            //TASK-11da31cc: pagine aggiunte o eliminate, per esempio dal pannello Pagine di InDesign:
                            //chi mostra le pagine (la griglia del Menabo') si ridisegna. Una sola lettura a giro.
                            //TASK-d8441296: si contano le pagine del documento di cui si e' letta l'identita', e il
                            //numero si ricorda insieme a lei. Il giro ha attese in mezzo e due giri possono
                            //accavallarsi: rileggendo app.activeDocument, aprendo una lavorazione si contavano le
                            //pagine del documento nuovo contro quelle del vecchio, e partiva la lettura dei filtri.
                            let numeroPagine = InddEvents.numeroPagine(documentoAttivo);
                            if (InddEvents.pagineCambiateNelDocumento(me.ultimoConteggioPagine, identita, numeroPagine)) {
                                me.fireEvent(me.EVENT_PAGES_CHANGED, [numeroPagine]);
                            }
                            if (numeroPagine != null) {
                                me.ultimoConteggioPagine = { identita: identita, numero: numeroPagine };
                            }
                            //TASK-d8441296: una pagina spostata non cambia il numero: ogni secondo si guarda
                            //anche l'ordine delle pagine, dello stesso documento.
                            if (Date.now() - me.ultimaLetturaOrdinePagine >= me.INTERVALLO_ORDINE_PAGINE) {
                                me.ultimaLetturaOrdinePagine = Date.now();
                                let ordinePagine = InddEvents.ordinePagine(documentoAttivo);
                                if (InddEvents.ordinePagineCambiato(me.ultimoOrdinePagine, identita, ordinePagine)) {
                                    me.fireEvent(me.EVENT_PAGES_CHANGED, [numeroPagine]);
                                }
                                if (ordinePagine != null) {
                                    me.ultimoOrdinePagine = { identita: identita, ordine: ordinePagine };
                                }
                                //IST-629: anche i box della schermata delle segnalazioni aperta: se uno e' uscito
                                //dal documento (svuotato, eliminato in InDesign) la schermata si rilegge.
                                if (typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null
                                    && typeof SchermataSegnalazioni.ricontrollaBoxSpariti === "function") {
                                    SchermataSegnalazioni.ricontrollaBoxSpariti();
                                }
                            }


                            //I20-1205: una schermata con modifiche non applicate trattiene la selezione e chiede
                            //all'operatore prima di lasciarla: il giro, se lo prende lei, finisce qui. Sta qui,
                            //subito prima di leggere la selezione, e non in cima al giro: fra la cima e la
                            //lettura ci sono le attese del documento e della pagina, e un clic arrivato in
                            //mezzo passava senza domanda (la deselezione chiudeva la scheda).
                            if (await me.selezioneTrattenuta()) {
                                return;
                            }

                            //Andiamo ad ognimodo ad ascoltare la selzione dell'utente all'interno del documento

                            //Intanto cercando di capire se è selezione singola o multipla
                            let newIDSelection = [];
                            //me.lastAppSelection=app.selection;

                            if (app.selection.length > 0) {
                                let validation=true;
                                if (app.selection.length == 1) {
                                    //Selezione singola
                                    if(app.selection[0].isInvalid){
                                        console.error("Element isInvalid");
                                        validation=false
                                    }
                                    else
                                    {
                                        newIDSelection = [app.selection[0].id];
                                    }

                                }
                                else {
                                    //Selezione multipla
                                    app.selection.forEach(element => {
                                        if(element.isInvalid){
                                            console.error("Element isInvalid");
                                            validation=false;
                                            return;
                                        }
                                        newIDSelection.push(element.id);
                                    });
                                }

                                if (!validation)
                                {
                                    return;
                                }

                                //Ordino per id crescente
                                newIDSelection.sort();

                                if (me.interpretaSelezione(newIDSelection)) {
                                    //Se è la stessa di prima
                                    //Controllo la pagina


                                    //Selezione stabile
                                    //Solo nel caso in cui sia signola è il caso di fare un'analisi più approfondita
                                    if (newIDSelection.length == 1) {
                                        let el = app.selection[0];
                                        if(el.isInvalid){
                                            console.error("Elemento isInvalid");
                                            return;
                                        }
                                        if (el.label.startsWith("artwork")) {
                                            me.fireEvent(me.EVENT_NEW_ARTWORK_SELECTED, [el]);
                                            me.lastSelectionDetails = [];
                                            me.previousSelectionEventTriggered = me.EVENT_NEW_ARTWORK_SELECTED;
                                        }
                                        else if(el.label.startsWith("griglia")){
                                            me.fireEvent(me.EVENT_NEW_GRIGLIA_SELECTED, [el]);
                                            me.previousSelectionEventTriggered = me.EVENT_NEW_GRIGLIA_SELECTED;
                                        }
                                        //TASK-13f15b99: un box della griglia non e' una selezione sconosciuta: la
                                        //schermata Griglia resta aperta e la sua riga si evidenzia (indexNew).
                                        else if (me.eBoxDiGriglia(el)) {
                                            me.fireEvent(me.EVENT_NEW_BOX_GRIGLIA_SELECTED, [el.parent, [el]]);
                                            me.previousSelectionEventTriggered = me.EVENT_NEW_BOX_GRIGLIA_SELECTED;
                                        }
                                        else if (el.constructor.name == "Group") {

                                            //Analisi dell'elemento base
                                            let dna = Utility.getDnaOfBox(el);
                                            let is_ref = dna!=null;

                                            //let refParams = [];
                                            // for (let t = 0; t < el.allPageItems.length; t++) {
                                            //     let b = el.allPageItems[t].label;
                                            //     if (b.indexOf("base") == 0) {
                                            //         refParams = b.split("$");
                                            //         if (refParams.length > 1) {
                                            //             is_ref = true;
                                            //             break;
                                            //         }
                                            //     }
                                            // }

                                            //Verifichiamo se è una ref                                
                                            //I20-1124: la versione precedente di un box, sul livello cloneVecchioImpaginato, non
                                            //apre la scheda: il Plugin mostra solo "Riporta in pagina". L'evento parte una volta
                                            //per selezione, come per le ref: la vigilanza passa di qui a ogni giro.
                                            if (is_ref && VersionePrecedente.eVersionePrecedente(el)) {
                                                let giaSegnalata = me.lastSelectionDetails.length > 0 &&
                                                    me.lastSelectionDetails[0].versionePrecedente === true &&
                                                    me.lastSelectionDetails[0].idInDesign == el.id;
                                                if (!giaSegnalata) {
                                                    me.lastSelectionDetails = [{
                                                        versionePrecedente: true,
                                                        idInDesign: el.id,
                                                        pag: el.parentPage == null ? -1 : parseInt(el.parentPage.name),
                                                        pagRef: el.parentPage,
                                                        item: el,
                                                        codice: dna.codice,
                                                        codiceGruppo: dna.codice_gruppo,
                                                        idRec: dna.idRec,
                                                        idLavRec: dna.idLavRec,
                                                        meccanica: dna.box
                                                    }];
                                                    me.fireEvent(me.EVENT_NEW_VERSIONE_PRECEDENTE_SELECTED, me.lastSelectionDetails);
                                                    me.previousSelectionEventTriggered = me.EVENT_NEW_VERSIONE_PRECEDENTE_SELECTED;
                                                }
                                            }
                                            else if (is_ref) {
                                                let currPag = el.parentPage == null ? -1 : parseInt(el.parentPage.name);

                                                if (me.lastSelectionDetails.length > 0 &&
                                                    me.lastSelectionDetails[0].codice == dna.codice &&
                                                    me.lastSelectionDetails[0].codiceGruppo == dna.codice_gruppo &&
                                                    me.lastSelectionDetails[0].idRec == dna.idRec &&
                                                    //TASK-22d7fad2: un box derivato ha lo stesso idRec dell'originale.
                                                    (me.lastSelectionDetails[0].idLavRec || 0) == (dna.idLavRec || 0)) {

                                                    //Controlliamo il cambiop pagina
                                                    if (me.lastSelectionDetails[0].pag != currPag) {
                                                        //la ref ha cambiato pagina
                                                        if (currPag == -1) {
                                                            //La ref è fuori vol
                                                        }
                                                        else {
                                                            //Cambio pagina

                                                        }
                                                    }
                                                }
                                                else {
                                                    var pagNumber = el.parentPage == null ? -1 : parseInt(el.parentPage.name);
                                                    me.lastSelectionDetails = [{
                                                        pag: pagNumber,
                                                        pagRef: el.parentPage,
                                                        item: el,
                                                        boxOriginalBounds: el.geometricBounds,
                                                        codice: dna.codice,
                                                        codiceGruppo: dna.codice_gruppo,
                                                        idRec: dna.idRec,
                                                        idLavRec: dna.idLavRec,
                                                        meccanica: dna.box
                                                    }];

                                                    //Nuova ref selezionata
                                                    me.lastValidRefsSelection.dataSelezione = Date.now();
                                                    me.lastValidRefsSelection.refs = me.lastSelectionDetails;

                                                    me.fireEvent(me.EVENT_NEW_REF_SELECTED, me.lastSelectionDetails);
                                                }

                                            }
                                            else {
                                                if (me.lastSelectionID.length > 0) {

                                                    me.lastInvalidSelectionID = newIDSelection;
                                                    console.log("EVENT_NO_REF_SELECTED 1");
                                                    me.fireEvent(me.EVENT_NO_REF_SELECTED, [me.previousSelectionEventTriggered]);
                                                    me.previousSelectionEventTriggered = null;

                                                }
                                                else
                                                {
                                                    me.resetLastSelection();
                                                }
                                                
                                            }
                                        }
                                        else {
                                            //Label nulla, potrebbe non aver senso la selezione
                                            me.lastInvalidSelectionID = newIDSelection;
                                            if (el.label!="")
                                            {
                                                let tentativi = 0; 
                                                let scope = el;
                                                let dna = "";
                                                while(tentativi<10)
                                                {
                                                    scope=scope.parent;
                                                    dna = Utility.getDnaOfBox(scope);
                                                    if (dna!=null)
                                                        break;
                                                    tentativi++;
                                                }

                                                if (dna!=null)
                                                {
                                                    Logger.log("ATTENZIONE: Selezionato elemento non autorizzato:"+ Utility.parseLabel(el.label) + " REF: " + dna.codice, "warn");
                                                }
                                                
                                                me.fireEvent(me.EVENT_NEW_REF_FIELD_SELECTED, app.selection);
                                                me.previousSelectionEventTriggered = me.EVENT_NEW_REF_FIELD_SELECTED;
                                                
                                            }
                                            else
                                            {
                                                me.fireEvent(me.EVENT_NEW_SELECTION_INVALID_POTENTIAL, app.selection);
                                                me.previousSelectionEventTriggered = me.EVENT_NEW_SELECTION_INVALID_POTENTIAL;
                                            }
                                        }
                                    }
                                    else {
                                        //Qui dobbiamo verificare se è una multiselezione di referenze oppure di oggetti misti
                                        
                                        me.lastSelectionID = newIDSelection;

                                        //TASK-13f15b99: piu' box della griglia e nient'altro: non e' una multiselezione
                                        //sconosciuta, e' la griglia (vedi la selezione singola).
                                        let grigliaDeiBox = me.grigliaDeiBoxSelezionati(app.selection);
                                        if (grigliaDeiBox != null) {
                                            me.fireEvent(me.EVENT_NEW_BOX_GRIGLIA_SELECTED, [grigliaDeiBox, Array.from(app.selection)]);
                                            me.previousSelectionEventTriggered = me.EVENT_NEW_BOX_GRIGLIA_SELECTED;
                                        }
                                        else {
                                            let isMultiRefs = true;
                                            me.lastSelectionDetails = [];
                                            let refInvalidCounted = 0;
                                            var potentialArtwork = null;
                                            for (let t = 0; t < app.selection.length; t++) {
                                                let potentialRef = app.selection[t];
                                                if (potentialRef.isInvalid){
                                                    console.error("Element isInvalid");
                                                    return;
                                                }

                                            
                                                if (potentialRef.constructor.name != "Group") {
                                                    refInvalidCounted++;
                                                    if(refInvalidCounted > 1){
                                                        break;
                                                    }
                                                    potentialArtwork = potentialRef;
                                                    isMultiRefs = false;
                                                }
                                                else{
                                                    let dna=Utility.getDnaOfBox(potentialRef);
                                                    if (dna==null)
                                                    {
                                                        isMultiRefs=false;
                                                        refInvalidCounted++;
                                                        potentialArtwork = potentialRef;

                                                        if(refInvalidCounted > 1){
                                                            break;
                                                        }
                                                    }
                                                    else
                                                    {
                                                        let pagNumber = potentialRef.parentPage == null ? -1 : parseInt(potentialRef.parentPage.name);
    
                                                        //I20-1063: come per un box solo, anche idRec e misure: la scheda
                                                        //della selezione multipla scarica il record del box, non il primo
                                                        //del codice gruppo.
                                                        me.lastSelectionDetails.push({
                                                            pag: pagNumber,
                                                            pagRef: potentialRef.parentPage,
                                                            item: potentialRef,
                                                            boxOriginalBounds: potentialRef.geometricBounds,
                                                            codice: dna.codice,
                                                            codiceGruppo: dna.codice_gruppo,
                                                            idRec: dna.idRec,
                                                            idLavRec: dna.idLavRec,
                                                            meccanica: dna.box,
                                                            //Sul livello cloneVecchioImpaginato, come per un box solo.
                                                            versionePrecedente: VersionePrecedente.eVersionePrecedente(potentialRef)
                                                        });
                                                    }
                                                }


                                            }

                                            if (isMultiRefs) 
                                            {
                                                me.lastValidRefsSelection.dataSelezione = Date.now();
                                                me.lastValidRefsSelection.refs = me.lastSelectionDetails;

                                                //I20-1063: le versioni precedenti non aprono la scheda nemmeno insieme.
                                                //Tutte versioni precedenti: "Riporta in pagina" per tutte, come per una;
                                                //insieme a box in pagina: la scheda non si apre e si avvisa.
                                                let versioniPrecedenti = me.lastSelectionDetails.filter(d => d.versionePrecedente === true).length;
                                                if (versioniPrecedenti === me.lastSelectionDetails.length) {
                                                    me.fireEvent(me.EVENT_NEW_VERSIONE_PRECEDENTE_SELECTED, me.lastSelectionDetails);
                                                    me.previousSelectionEventTriggered = me.EVENT_NEW_VERSIONE_PRECEDENTE_SELECTED;
                                                }
                                                else if (versioniPrecedenti > 0) {
                                                    me.fireEvent(me.EVENT_NEW_MULTIREF_VERSIONI_MISTE_SELECTED, me.lastSelectionDetails);
                                                    me.previousSelectionEventTriggered = me.EVENT_NEW_MULTIREF_VERSIONI_MISTE_SELECTED;
                                                }
                                                else {
                                                    me.fireEvent(me.EVENT_NEW_MULTIREF_SELECTED, me.lastSelectionDetails);
                                                    me.previousSelectionEventTriggered = me.EVENT_NEW_MULTIREF_SELECTED;
                                                }
                                            }
                                            else if(refInvalidCounted == 1){
                                                me.fireEvent(me.EVENT_NEW_ARTWORK_MULTIREF_POTENTIAL_SELECTED, [me.lastSelectionDetails, potentialArtwork]);
                                                me.previousSelectionEventTriggered = me.EVENT_NEW_ARTWORK_MULTIREF_POTENTIAL_SELECTED;
                                            }
                                            else
                                            {
                                                me.fireEvent(me.EVENT_NEW_MULTISELECTION, app.selection);
                                                me.previousSelectionEventTriggered = me.EVENT_NEW_MULTISELECTION;
                                            }
                                        }
                                    }
                                }
                                else
                                {
                                    if (me.lastSelectionDetails!=null)
                                    {
                                        //Facciamo una prova con un singolo
                                        if (me.lastSelectionDetails.length==1)
                                        {
                                            let objLast = me.lastSelectionDetails[0];
                                            //console.log(objLast.pag + " != " + app.selection[0].parentPage.name);
                                            if (objLast.pag !=app.selection[0].parentPage.name)
                                            {
                                                //Cambio pagina
                                                me.fireEvent(me.EVENT_REF_PAGECHANGED, 
                                                    [{codiceGruppo:me.lastSelectionDetails[0].codiceGruppo, codice:me.lastSelectionDetails[0].codice, pag:parseInt(app.selection[0].parentPage.name)}]);
                                                
                                                objLast.pag = parseInt(app.selection[0].parentPage.name);
                                            }
                                        }
                                    }
                                }
                            }
                            else {
                                //Nessuna selezione
                                if (me.lastSelectionID.length > 0) {
                                    console.log("EVENT_NO_REF_SELECTED 2");
                                    me.fireEvent(me.EVENT_NO_REF_SELECTED, [me.previousSelectionEventTriggered]);
                                    me.previousSelectionEventTriggered = null;
                                }
                                newIDSelection = [];
                                me.resetLastSelection();
                            }


                        }


                    }
                    else if (app.books.count()>0)
                    {
                        let _b = app.books.item(0);
                        let _f = await _b.fullName;
                        if (me.lastActiveLibro != _f.nativePath) {
                            //console.log("Nuovo libro aperto: " + _b.name);
                            me.lastActiveLibro = _f.nativePath;
                            me.fireEvent(me.EVENT_NEW_LIBRO_OPENED, [_b]);
                        }
                        else
                        {
                            //me.fireEvent(me.EVENT_NO_DOCUMENT_OPENED, []);
                        }
                    }
                    else {


                        let _flag=false;
                        //Nessuna selezione, indesign ha chiuso tutti i documenti
                        if (me.lastActiveDocument != null || firstCheck) {
                            me.lastActiveDocument = null;
                            _flag=true;
                            me.fireEvent(me.EVENT_NO_DOCUMENT_OPENED, []);
                        }

                        //console.log("No Selezione intercettata");
                        if (me.lastActiveLibro != null) {
                            me.lastActiveLibro = null;
                            if (_flag==false)
                            {
                                me.fireEvent(me.EVENT_NO_DOCUMENT_OPENED, []);
                            }
                        }
                        
                    }

                    //console.log("fine interval");
                //}
                firstCheck = false;
            }catch(err)
            {
                console.log("INTERVAL ERROR " + err);
                //TASK-9d0fffc9: un errore nel giro del ciclo, durante l'avvio, una volta per messaggio.
                me.uscitaAvvio("errore: " + (err != null && err.message ? err.message : String(err)), err != null && err.stack ? String(err.stack) : null);
            }
        }
            , 100);
    }

    /// I20-981: il report integrita' descrive un documento preciso. Se l'operatore passa a un
    /// altro file, o li chiude tutti, quelle segnalazioni non si possono piu' verificare e il
    /// report va chiuso senza chiedere niente: la domanda "sicuro di voler interrompere?"
    /// resta per la chiusura fatta a mano.
    /// I20-1014: qui resta solo il "quando guardare" - a intervalli, un controllo alla volta, col
    /// documento attivo letto da InDesign. Il "quando chiudere" e' del report:
    /// ReportIntegrita.chiudiSeNonValePiu, che usa deveChiudereReport di reportIntegrita/avvio.js.
    async controllaChiusuraReportIntegrita() {
        if (this.controlloReportInCorso) {
            return;
        }

        if (Date.now() - this.timeStampControlloReport < this.INTERVALLO_CONTROLLO_REPORT) {
            return;
        }

        this.timeStampControlloReport = Date.now();

        if (typeof ReportIntegrita === "undefined" || ReportIntegrita == null || !ReportIntegrita.reportIntegritaAperto()) {
            return;
        }

        this.controlloReportInCorso = true;

        try {
            let documentoAttuale = null;

            if (app.documents.length > 0) {
                documentoAttuale = await InddEvents.identitaDocumento(app.activeDocument);
            }

            ReportIntegrita.chiudiSeNonValePiu(documentoAttuale);
        }
        catch (err) {
            console.error("Errore durante il controllo di chiusura del report integrita':", err);
        }
        finally {
            this.controlloReportInCorso = false;
        }
    }

    /// Dimentica l'ultima osservazione, cosi' il prossimo giro riemette anche se nulla e'
    /// cambiato davvero. Serve dopo le operazioni che rifanno il documento sotto al ciclo.
    resetLastSelection(){
        this.lastSelectionID = [];
        this.lastSelectionIDValidated = [];
        this.lastSelectionDetails = [];
        this.lastInvalidSelectionID=[];
    }

    /// I20-1132: prende per buona una selezione fatta dal Plugin, come gia' validata: gli id degli
    /// oggetti, nell'ordine in cui il ciclo li confronta. Serve quando un'operazione rifa' il box
    /// sotto al ciclo e lo riseleziona: senza, al primo giro il ciclo lo vedrebbe come una selezione
    /// nuova e riaprirebbe la scheda. Senza id validi non cambia niente.
    accettaSelezione(ids){
        if (!Array.isArray(ids) || ids.length === 0 || ids.some(id => id == null)) {
            return false;
        }
        const ordinati = ids.slice().sort();
        this.lastSelectionID = ordinati;
        this.lastSelectionIDValidated = ordinati.slice();
        this.lastInvalidSelectionID = [];
        this.timestampInizioSelezione = Date.now();
        return true;
    }

    /// TASK-9d0fffc9: un passo nel registro dell'avvio (indexNew.js), se c'e'. Dopo l'avvio solo con
    /// ancheDopo: il controllo dello stato gira ogni 10 secondi e riempirebbe il log.
    passoAvvio(testo, dettagli = null, stile = "info", ancheDopo = false) {
        try {
            if (typeof registroAvvio === "undefined" || registroAvvio == null) {
                return;
            }
            if (registroAvvio.concluso && !ancheDopo) {
                return;
            }
            registroAvvio.passo(testo, dettagli, stile);
        }
        catch (e) {
            //il registro non deve fermare il ciclo
        }
    }

    /// TASK-9d0fffc9: un'uscita anticipata dal giro del ciclo, registrata una volta per motivo.
    uscitaAvvio(motivo, dettagli = null) {
        if (this.usciteRegistrate[motivo]) {
            return;
        }
        this.usciteRegistrate[motivo] = true;
        this.passoAvvio("Ciclo degli eventi: giro interrotto, " + motivo, dettagli, "warning");
    }

    checkStatusResonse(conn, login, me, params) {
        //console.log("checkStatusResonse " + conn + " - " + login);
        //console.log(this);

        //TASK-9d0fffc9: OFFLINE partiva solo passando da online a offline. Il ciclo parte offline,
        //quindi senza internet all'avvio non arrivava nessun evento e restava "Avvio del plugin in
        //corso...". Il primo esito ora si comunica sempre.
        const primo = !me.primoStatoEmesso;
        me.primoStatoEmesso = true;
        if (!conn) {
            if (me.isOnline || primo) {
                me.isOnline = false;
                //console.log("SISTEMA OFFLINE");
                me.passoAvvio("Evento OFFLINE", primo ? "primo esito del controllo" : "connessione persa", "warning", true);
                me.fireEvent(me.EVENT_OFFLINE, []);
                
            }

        }
        else if (conn) {
            if (!me.isOnline) {
                me.isOnline = me;
                //console.log("SISTEMA ONLINE");
                me.passoAvvio("Evento ONLINE", primo ? "primo esito del controllo" : "connessione tornata", "info", true);
                me.fireEvent(me.EVENT_ONLINE, []);
                
            }

        }
        //console.log("checkStatusResonse > step 2");

        if (login > 0) {
            if (me.istantaState != login) {
                me.istantaState = login;

                if (login == IstantaState.Logged) {
                    console.log("UTENTE LOGGATO");
                    me.passoAvvio("Evento sessione: utente collegato", null, "info", true);
                    me.fireEvent(me.EVENT_USER_LOGGED, params);
                }
                else if (login == IstantaState.NotLogged) {
                    console.log("UTENTE NON LOGGATO");
                    me.passoAvvio("Evento sessione: utente non collegato", null, "info", true);
                    me.fireEvent(me.EVENT_USER_NOT_LOGGED, []);
                }
                else if (login == IstantaState.IstantaDown) {
                    console.log("ISTANTA DOWN");
                    me.passoAvvio("Evento sessione: Istanta non disponibile", null, "warning", true);
                    me.fireEvent(me.EVENT_ISTANTA_DOWN, []);
                }
            }
        }
        else {
            if (me.istantaState == IstantaState.NotLogged) {
                //Stato non definito di Istanta,
                //Il sistema praticamente non è mai arrivato ad intrerrogarlo
                //Succede quando il sistema si avvia in una sitazione OFFLINE perenne
            }

        }
    }

    logout() {
        this.istantaState = IstantaState.NotLogged;
    }

    async test() {
        let res = await app.activeWindow;
        console.log(res.activePage.name);
    }

    /// TASK-13f15b99: un box della griglia e' un gruppo con etichetta "box_N" dentro il gruppo
    /// della griglia (etichetta "griglia..."). E' la stessa regola di griglia.js (mappaturaGriglia).
    eBoxDiGriglia(item) {
        try {
            if (item == null || item.constructor.name != "Group" || typeof item.label != "string" ||
                !item.label.toLowerCase().startsWith("box")) {
                return false;
            }
            const genitore = item.parent;
            return genitore != null && typeof genitore.label == "string" && genitore.label.toLowerCase().startsWith("griglia");
        }
        catch (e) {
            return false;
        }
    }

    /// Se la selezione e' fatta soltanto di box della griglia torna la griglia che li contiene,
    /// quella del primo; altrimenti null. Una selezione vuota non e' di box.
    grigliaDeiBoxSelezionati(selezione) {
        let items = [];
        try {
            items = Array.from(selezione);
        }
        catch (e) {
            return null;
        }
        if (items.length == 0) {
            return null;
        }
        for (let i = 0; i < items.length; i++) {
            if (!this.eBoxDiGriglia(items[i])) {
                return null;
            }
        }
        return items[0].parent;
    }

    /// Da una selezione grezza di InDesign capisce cosa ha selezionato l'operatore DAVVERO:
    /// una ref, piu' ref, un artwork, una griglia, un campo, o niente di valido.
    interpretaSelezione(newSelection) {
        //Funzione di analisi comportamentale della selezione
        if (newSelection.join()==this.lastInvalidSelectionID.join() && this.lastInvalidSelectionID.length>0)
            return false;

        //console.log(newSelection.join() + " == " + this.lastInvalidSelectionID.join());

        if (this.lastSelectionID.join() != newSelection.join()) {
            //Selezione cambiata
            this.lastSelectionID = newSelection;
            this.timestampInizioSelezione = Date.now();
            // this.fireEvent("selectionChanged", [newSelection]);
        }
        else {
            //Incremento intervallo d validità
            let intervalValiditaSelezione = Date.now() - this.timestampInizioSelezione;
            if (intervalValiditaSelezione > this.INTERVALLO_SELEZIONE_STABILE) {
                //Selezione stabile
                //Se è già stato innescato come ultimo, non lo innesco più
                if (newSelection.join()==this.lastSelectionIDValidated.join() && this.lastSelectionIDValidated.length>0)
                    return false;

                this.lastSelectionIDValidated=newSelection;
                return true;
            }
        }

        return false;
    }

    /// Chi vuole sapere di un evento si registra qui. L'evento si nomina con le costanti
    /// EVENT_* dichiarate in testa, non con la stringa.
    addEventListener(event, callback) {
        this.listeners.push({ eventName: event, callback: callback });
    }

    /// Avvisa tutti quelli che si sono registrati per questo evento.
    fireEvent(eventName, params) {
        console.log("Fire event: " + eventName);
        //console.log(params);
        //return;

        this.listeners.forEach(listener => {
            //console.log(listener.eventName + " - " + eventName);
            if (listener.eventName == eventName) {
                listener.callback(params);
            }
        });
    }

    //callback deve essere una fuinzione di ascolto risultato che espone due parametri in ingresso
    //0- Connectivity state (true-online, false-offline)
    //1 - Istanta state IstantaState enum
    /// Chiede al server se la connessione c'e' e se la sessione e' ancora valida. L'esito
    /// diventa EVENT_ONLINE / EVENT_OFFLINE, EVENT_USER_LOGGED / EVENT_USER_NOT_LOGGED o
    /// EVENT_ISTANTA_DOWN.
    /// Il controllo della connessione: www.google.com risponde, allora c'e' internet e si passa alla
    /// sessione di Istanta (checkSession); altrimenti offline.
    ///
    /// TASK-9d0fffc9: la richiesta a Google non aveva un tempo massimo. Se restava appesa,
    /// checkStatusInProcess restava true e il controllo non ripartiva piu': all'avvio il pannello
    /// restava su "Avvio del plugin in corso...". Ora, passato TEMPO_MASSIMO_PING_MS, vale come
    /// offline, e una risposta arrivata dopo si ignora. Ogni esito, durante l'avvio, va nel registro.
    checkStatus(callback) {

        //console.log("Check status");    

        let me = this;

        this.checkStatusInProcess = true;
        this.inizioControlloStato = Date.now();
        const inizio = this.inizioControlloStato;
        let chiuso = false;
        const chiudi = function () {
            if (chiuso) {
                return false;
            }
            chiuso = true;
            clearTimeout(scadenza);
            return true;
        };
        const offline = function (motivo, stile) {
            me.passoAvvio("Controllo connessione: www.google.com " + motivo, "dopo " + (Date.now() - inizio) + " ms", stile);
            me.checkStatusInProcess = false;
            me.inizioControlloStato = null;
            callback(false, IstantaState.None, me);
        };

        this.passoAvvio("Controllo connessione: richiesta a www.google.com");
        const scadenza = setTimeout(function () {
            if (chiudi()) {
                offline("non ha risposto entro " + me.TEMPO_MASSIMO_PING_MS + " ms", "warning");
            }
        }, this.TEMPO_MASSIMO_PING_MS);

        //Prima faccio il PING
        let richiesta;
        try {
            richiesta = fetch('https://www.google.com');
        }
        catch (e) {
            richiesta = Promise.reject(e);
        }
        richiesta
            .then(response => {

                if (!chiudi()) {
                    me.passoAvvio("Controllo connessione: risposta di www.google.com arrivata dopo il tempo massimo, ignorata",
                        "dopo " + (Date.now() - inizio) + " ms");
                    return;
                }

                if (response.ok) {
                    //Sono online, los tato è per forza 1
                    //Ora vado a vedere la session
                    me.passoAvvio("Controllo connessione: www.google.com risponde", "stato " + response.status + " dopo " + (Date.now() - inizio) + " ms");
                    me.checkSession(callback);

                }
                else {
                    offline("ha risposto con lo stato " + response.status, "warning");
                }

            })
            .catch(error => {

                if (!chiudi()) {
                    return;
                }
                offline("non raggiungibile: " + (error != null && error.message ? error.message : String(error)), "warning");
            });

    }

    checkSession(callback) {

        //console.log("Check session");
        let me = this;

        //if (this.xhrCheckSession!=null)
            //this.xhrCheckSession.abort();

        let _xhrCheckSession = new XMLHttpRequestClient();
        _xhrCheckSession.onload = async (objResult) => {
            //console.log("checkSession onload");
            me.checkSessionInProgress = false;
            try {

                //console.log("Result check session");
                //console.log(objResult);
                clearTimeout(me.sessionCallTimeout);

                if (objResult.esito) {
                    //Utente loggato
                    // if (!me.isUserLogged)
                    // {
                    //     me.isUserLogged=true;
                    //     me.fireEvent(me.EVENT_USER_LOGGED, [objResult]);
                    // }

                    //console.log("Utente loggato");

                    me.checkStatusInProcess = false;
                    me.inizioControlloStato = null;
                    me.passoAvvio("Sessione Istanta: utente collegato");
                    callback(true, IstantaState.Logged, me, [objResult]);
                }
                else {
                    //Utente non loggato
                    // if (me.isUserLogged)
                    // {
                    // me.isUserLogged = false;
                    // me.fireEvent(me.EVENT_USER_NOT_LOGGED, []);

                    //console.log("Utente non loggato");

                    me.checkStatusInProcess = false;
                    me.inizioControlloStato = null;
                    me.passoAvvio("Sessione Istanta: utente non collegato");
                    callback(true, IstantaState.NotLogged, me);

                    // }
                }


            }
            catch (e) {
            }
            finally {

            }
        }

        _xhrCheckSession.onreadystatechange = function () {
            //console.log("checkSession onreadystatechange");
            if (_xhrCheckSession.readyState == 4) {
                if (_xhrCheckSession.status == 200) {
                } else {
                }
            }
        }

        _xhrCheckSession.onerror = function (code) {

            //console.log("Istanta DOWN " + code);

            // me.fireEvent(me.EVENT_ISTANTA_DOWN,[]);
            // me.isUserLogged=false;
            // me.checkSessionInProgress=false;
            clearTimeout(me.sessionCallTimeout);

            me.checkStatusInProcess = false;
            me.inizioControlloStato = null;
            me.passoAvvio("Sessione Istanta: errore", String(code), "warning");
            callback(true, IstantaState.IstantaDown, me);

        };


        //console.log("Call " + "LoginController/getSession");
        //this.checkSessionInProgress=true;

        _xhrCheckSession.timeout = 5000; // Potrebbe non rispettarlo, allora per paracadute ci procuriamo pure noi un timeout locale
        this.passoAvvio("Sessione Istanta: richiesta LoginController/getSession");
        _xhrCheckSession.send("LoginController/getSession", null, "GET");

        this.sessionCallTimeout = setTimeout(function(){
            
            console.log("TIMEOUT checkSESSIOn FIRED!!!");
            me.passoAvvio("Sessione Istanta: nessuna risposta entro 7 s", null, "warning");
            me.inizioControlloStato = null;

            if (_xhrCheckSession!=null)
            {
                _xhrCheckSession.abort();                
            }            
            
            
            me.checkStatusInProcess = false;
            callback(true, IstantaState.IstantaDown, me);

        }, 7000);

    }


    timestamp()
    {        
        const now = new Date();
    
        // Ottieni le ore, i minuti e i secondi
        let hours = now.getHours();
        let minutes = now.getMinutes();
        let seconds = now.getSeconds();
    
        // Aggiungi uno zero davanti ai numeri singoli (es. 9 diventa 09)
        hours = hours < 10 ? '0' + hours : hours;
        minutes = minutes < 10 ? '0' + minutes : minutes;
        seconds = seconds < 10 ? '0' + seconds : seconds;
    
        // Restituisci l'ora nel formato hh:mm:ss
        $("#timestamp").text(`${hours}:${minutes}:${seconds}`)
        
    }

    setBusy(busy)
    {
        this.isBusy=busy;
    }

    /// TASK-325cdb29: chi e' un documento, per accorgersi che il documento attivo cambia: il suo
    /// percorso. Un documento mai salvato (Cmd+N, "Senza titolo-1") non ne ha, e fullName lancia
    /// "Non esiste un nome completo per i documenti non salvati": l'errore finiva nel catch del
    /// ciclo a ogni giro, e il Plugin restava fermo finche' quel documento stava davanti. Ora si
    /// riconosce dal nome, con un prefisso che nessun percorso ha. Non lancia mai.
    /// Su un documento salvato fullName e' una Promise (va aspettata, come faceva il ciclo: senza
    /// await nativePath era undefined e il documento d'avvio non si riconosceva mai); su uno non
    /// salvato lancia subito. Il try copre tutti e due.
    /// TASK-11da31cc: quante pagine ha il documento, o null se non si legge.
    static numeroPagine(documento) {
        try {
            return documento != null && documento.pages != null ? documento.pages.length : null;
        }
        catch (e) {
            return null;
        }
    }

    /// TASK-11da31cc: le pagine sono cambiate se il numero letto adesso e' diverso da quello del giro
    /// prima. Il primo giro su un documento (prima null) non e' un cambio.
    static pagineCambiate(prima, adesso) {
        return prima != null && adesso != null && prima !== adesso;
    }

    /// TASK-d8441296: le pagine sono cambiate solo se il conteggio di prima ({ identita, numero }) e' dello
    /// stesso documento e il numero letto adesso e' diverso. Un altro documento, per esempio una
    /// lavorazione appena aperta, non e' un cambio di pagine, e nemmeno il primo giro (prima null).
    static pagineCambiateNelDocumento(prima, identita, adesso) {
        return prima != null && identita != null && prima.identita === identita && InddEvents.pagineCambiate(prima.numero, adesso);
    }

    /// TASK-d8441296: gli id delle pagine del documento nel loro ordine, o null se non si leggono.
    static ordinePagine(documento) {
        try {
            return documento != null && documento.pages != null ? documento.pages.everyItem().getElements().map(p => p.id) : null;
        }
        catch (e) {
            return null;
        }
    }

    /// TASK-d8441296: le pagine sono state spostate se, nello stesso documento e con lo stesso numero di
    /// pagine, l'ordine degli id e' diverso. Con un numero diverso il cambio lo dice gia' il conteggio.
    static ordinePagineCambiato(prima, identita, adesso) {
        if (prima == null || identita == null || prima.identita !== identita || !Array.isArray(prima.ordine) || !Array.isArray(adesso)) {
            return false;
        }
        return prima.ordine.length === adesso.length && prima.ordine.some((id, i) => id !== adesso[i]);
    }

    static async identitaDocumento(documento)
    {
        if (documento == null) {
            return null;
        }
        try {
            const nomeCompleto = await documento.fullName;
            return nomeCompleto.nativePath;
        }
        catch (e) {
            try {
                return "non salvato:" + documento.name;
            }
            catch (e2) {
                return "non salvato:";
            }
        }
    }

    /// TASK-325cdb29: vero se il documento non e' mai stato salvato, e quindi non puo' avere una
    /// lavorazione.
    static async documentoNonSalvato(documento)
    {
        const identita = await InddEvents.identitaDocumento(documento);
        return identita != null && identita.startsWith("non salvato:");
    }

    /// TASK-325cdb29: durante un lavoro sul documento (l'impaginazione) l'operatore puo' portarne
    /// davanti un altro, per esempio crearne uno con Cmd+N. Il lavoro resta sul suo documento, ma
    /// l'operatore guarderebbe quello sbagliato: qui lo si rimette davanti. I documenti si
    /// confrontano per id: app.activeDocument e il documento fissato all'avvio possono essere
    /// oggetti diversi per lo stesso documento. True se l'ha rimesso davanti. Non lancia mai.
    static riportaDavanti(documento, applicazione)
    {
        try {
            if (documento == null || applicazione == null || documento.isValid === false) {
                return false;
            }
            if (applicazione.documents.length === 0) {
                return false;
            }
            const attivo = applicazione.activeDocument;
            if (attivo != null && attivo.id === documento.id) {
                return false;
            }
            applicazione.activeDocument = documento;
            return true;
        }
        catch (e) {
            console.warn("TASK-325cdb29: il documento del lavoro non si e' potuto rimettere davanti: " + e);
            return false;
        }
    }

    /// I20-1205: chi puo' trattenere la selezione, una funzione asincrona che torna true quando il
    /// cambio di selezione l'ha gestito lei (oggi la scheda Foto P/S con spunte non applicate).
    /// La registra indexNew; null, nessuno.
    impostaGuardiaSelezione(guardia) {
        this.guardiaSelezione = typeof guardia === "function" ? guardia : null;
    }

    /// I20-1205: se la selezione di InDesign e' cambiata rispetto all'ultima presa per buona e la
    /// guardia la trattiene. Senza guardia, o con la selezione di prima, false subito: il ciclo va
    /// avanti come sempre. Un errore della guardia non ferma il ciclo.
    async selezioneTrattenuta()
    {
        if (typeof this.guardiaSelezione !== "function") {
            return false;
        }
        let ids = [];
        try {
            ids = Array.from(app.selection).map(elemento => elemento.id).sort();
        }
        catch (e) {
            return false;
        }
        const ultima = this.lastSelectionID || [];
        if (ids.length === ultima.length && ids.every((id, i) => id === ultima[i])) {
            return false;
        }
        try {
            return (await this.guardiaSelezione()) === true;
        }
        catch (e) {
            console.error("I20-1205: la guardia della selezione non ha risposto: " + e);
            return false;
        }
    }

    /// TASK-16def236: vero se il documento non c'e' piu', per esempio perche' l'operatore l'ha
    /// chiuso (Cmd+W) mentre il Plugin ci lavorava. Un documento chiuso ha isValid a false; se
    /// anche leggerlo lancia, il documento non si puo' piu' usare e vale come chiuso. Non lancia mai.
    static documentoChiuso(documento)
    {
        try {
            return documento == null || documento.isValid === false;
        }
        catch (e) {
            return true;
        }
    }

    /// TASK-16def236: il messaggio per l'operatore quando il documento del lavoro e' stato chiuso.
    /// Il nome va letto all'avvio del lavoro: da un documento chiuso non si legge piu'.
    static messaggioDocumentoChiuso(nomeDocumento, impagina = true)
    {
        const nome = nomeDocumento != null && String(nomeDocumento) !== "" ? " " + nomeDocumento : "";
        const lavoro = impagina ? "durante l'impaginazione: l'impaginazione si è fermata" : "durante il conteggio: il conteggio si è fermato";
        return "Code IDX-201 Il documento" + nome + " è stato chiuso " + lavoro;
    }

    /// TASK-16def236: ferma l'impaginazione, con il messaggio IDX-201, se il documento e' stato
    /// chiuso. Si chiama prima di ogni pagina e di ogni box: senza, ogni box rimasto dava il suo
    /// errore IDX-59 prima che il ciclo si fermasse.
    static fermaSeDocumentoChiuso(documento, nomeDocumento)
    {
        if (InddEvents.documentoChiuso(documento)) {
            throw new Error(InddEvents.messaggioDocumentoChiuso(nomeDocumento, true));
        }
    }

    /// I20-1074: la scheda ref e' aperta in vista controllata, dal Report Integrita' o dalla
    /// schermata delle segnalazioni: si esce solo dalla sua X (o deselezionando il box).
    vistaControllataAperta()
    {
        try {
            if (typeof ReportIntegrita !== "undefined" && ReportIntegrita != null && ReportIntegrita.schedaDalReportAperta()) {
                return true;
            }
            if (typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null && SchermataSegnalazioni._schedaAperta != null) {
                return true;
            }
        }
        catch (e) {
            //senza i moduli non c'e' nessuna vista controllata
        }
        return false;
    }
    
    sleep(sleep)
    {
        this.asleep=sleep;
    }

}

module.exports = InddEvents;
