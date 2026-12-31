
class SyncFoto {

    agenzia;
    syncOp;
    pingInterval;
    scanCheckInterval;
    restoreInterval;
    firstJob = true;
    filesToSync = [];
    processi = [];
    //worker = null;
    lastCountFilesScanned = 0;

    constructor() {      
        this.agenzia = new Agenzia();
        //this.worker = new Worker('js/worker.js');

        //I20-1239: nella pagina la tendina parte nascosta; qui si mostra solo se l'agenzia non la nasconde.
        let nascondiFiltro = this.agenzia.nascondiFiltroTracciatiInSyncFoto();
        $("#cmbFiltroTracciato").css("display", nascondiFiltro ? "none" : "block");

        //// Log dal worker
        //this.worker.onmessage = (e) => {
        //    console.log(`Upload completato: ${e.data.name}`);
        //};
    }

    uploadZip(fileImpacchettato, inx, procObj, originDir)
    {
        let problemConnFlag = false;

        var formData = new FormData();
        let file = fileImpacchettato.blob;
        if (file == null)
        {
            //file = $("#fileZip")[0].files[0];
            file = $("#file")[0].files[0];
        }
        else
        {
            formData.append("processID", procObj.ID);
        }


        if (file == null) {
            mostraMessaggio("Selezionare un file ZIP da caricare", "danger");
            return;
        }
    
        //formData.append("fileZip", file);
        formData.append("file", file);

    
        //showLoading();

        //this.syncOp = { jobName: "", files: [] };

        let me = this;


        //fetch("http://"+$("#ipUploadGate").val()+"/api/upload", {
        //    method: "POST",
        //    body: formData
        //}).then(response => {
        //    if (!response.ok) {
        //        throw new Error("Upload failed");
        //    }
        //    else {
        //        //console.log("Response data:", data);
        //        return response.text(); // Usa .json() se ti aspetti una risposta JSON
        //    }
        //}).then(data => {
        //    console.log("Response data:", data); // Esegui un'azione con i dati di risposta
        //    me.scanZip(JSON.parse(data), "0");
        //})
        //.catch(error => console.error("Error uploading chunk:", error));

        if (this.pingInterval != null) {
            clearInterval(this.pingInterval);
        }


        var xhr = new XMLHttpRequest();
        //        xhr.open("POST", $("#ipUploadGate").val() + "/api/upload", true);
        xhr.open("POST", getWebAppRootUrl() + "SyncFoto/UploadFileZip", true);        
        xhr.me = this;
        xhr.onload = function ()
        {
            if (xhr.status === 200) {
                var obj = JSON.parse(xhr.response);

                //TASK-10858197: un pacchetto non salvato non si scansiona: prima la pagina ignorava l'errore e
                //lanciava la scansione di un file inesistente, che restava in attesa per sempre.
                let erroreCaricamento = SyncFoto.erroreDelCaricamento(obj);
                if (erroreCaricamento != null) {
                    if (me.pingInterval != null) {
                        clearInterval(me.pingInterval);
                    }
                    hideLoading();
                    mostraMessaggio(erroreCaricamento, "danger");
                    return;
                }

                fileImpacchettato.response = obj;

                procObj.zipProgress++;
                
                if (procObj.zipCount == procObj.zipProgress) {

                    console.log("FINE INVIO");
                    clearInterval(me.pingInterval);
                    //hideLoading();

                    let arrResponse = [];

                    for (let i = 0; i < procObj.files.length; i++) {
                        let fItem = procObj.files[i];
                        arrResponse.push(fItem.response.filename);
                    }

                    //this.me.scanZip(obj, "0");
                    this.me.scanZip(arrResponse, null, originDir);
                }
                else {
                    me.uploadZip(procObj.files[procObj.zipProgress], procObj.zipProgress, procObj, originDir);
                }


            } else {
                console.error("Errore nella richiesta:", xhr.status);
                problemConnFlag = true;
            }
        }

        xhr.onreadystatechange = function ()
        {
            console.log("readyState " + xhr.readyState);

            if (xhr.readyState == XMLHttpRequest.DONE) {
                if (xhr.status != 200) {
                    console.error("ERRORE " + xhr.status);
                    problemConnFlag = true;

                    // showLoading("Problemi con la rete. Tentativo di ripristino pacchetto n." + (inx + 1));

                    

                    // setTimeout(function () {
                    //     console.log("Riproviamo con l'indice " + inx);
                    //     me.uploadZip(fileImpacchettato, inx, procObj, originDir);
                    // }, 10000);

                }

            }
        }

        xhr.onerror = function (data) {

            console.warn("Errore di rete durante l'upload");
            problemConnFlag = true;
            // if (data.status == 0) {
            //     alert("Riscontrati problemi con la connessione, impossibile portare a termine l'operazione!");
            // }
            // else {
            //     alert("Errore " + data.status + ", impossibile portare a termine l'operazione!");
            // }

            // console.error("Errore di rete durante l'upload");

            // hideLoading();
        }

        xhr.ontimeout = function () {
            console.warn("Timeout durante l'upload");
        }
        xhr.onabort = function () {
            console.warn("Upload abortito");

        }

        xhr.upload.onprogress = function (e) {
            //console.log("progress " + e.loaded + " - " + e.total);

            fileImpacchettato.total = e.total;
            fileImpacchettato.loaded = e.loaded;

            $("#progress").css("display", "block");
            if (e.lengthComputable) {

                //Calcolo progressivo generale
                let t = 0;
                let l = 0;

                for (let u = 0; u < procObj.files.length; u++) {
                    let fItem = procObj.files[u];
                    t += fItem.total;
                    l += fItem.loaded;
                }

                let _perc = ((l / t) * 100);
                console.log("progress " + l + " - " + t);
                showLoading("Upload pacchetti " +parseInt(_perc) + "%");

                if (l == t) {
                    $("#progress").css("display", "none");
                    //showLoading("In attesa di scansione...");
                }
                else {
                    $(".progress-bar").css("width", _perc +"%");
                }
            }
            else {
                $(".progress-bar").css("width", "0%");
            }

        };


        xhr.timeout = 0;// 30*60*1000; //1 ora
        xhr.send(formData);

        this.pingInterval = setInterval(async function () {

            try {

                if (problemConnFlag) {
                    //Se è stata lanciata una flag esplicita dal processo di upload allora devo a prescindere lanciatre eccezione e far partire meccanismo di restore
                    throw new Error("Problemi di connessione durante l'upload");
                }

                let responsePing = await fetch(getWebAppRootUrl() + "ping");
                if (!responsePing.ok) {
                    console.log("Online, ma il server ha risposto con un errore:", responsePing.status);
                    xhr.abort();

                    alert("Operazione fallita: Il server ha risposto con codice errore: " + responsePing.status);
                    hideLoading();


                } else {
                    console.log("Ping riuscito!");
                }
            }
            catch (e) {
                //Qualcosa è andato storto
                console.log("Qualcosa è andato storto con la connessione: " + e.message);
                xhr.abort();

                showLoading("Problemi di connessione. Tentativo di ripristino pacchetto n." + (inx + 1));



                setTimeout(function () {
                    console.log("Riproviamo con l'indice " + inx);
                    me.uploadZip(fileImpacchettato, inx, procObj, originDir);
                }, 10000);

            }
        }, 5000);


        $("#stepScan").find("button").attr("disabled", "true");
        $("#cmbFiltroTracciato").attr("disabled", "true");
    
       
        
    }


    scanZip(uploadResult, reqCache, originDir) {


        let req = reqCache;
        if (req == null) {

            req = {
                idFiltroTracciato: $("#cmbFiltroTracciato").val(),
                workDir: "0",
                packagesName: uploadResult
            };

            req.files = [];
            req.originDir = originDir;
            this.syncOp = req;
        }
        else {
            req.workDir = "1";//Specifico che leggo dalla cache
        }

        let me = this;
        showLoading("Analisi dati del pacchetto...");
        //Call.do("SyncFoto", "ScanPacchettoFoto/" + $("#cmbFiltroTracciato").val() + "/" + (uploadResult!=null?uploadResult.filename:"0") + "/" + workDir, "GET", null, this, function (result, me) {        
        Call.do("SyncFoto", "ScanPacchettoFoto", "PUT", req, this, this.scanPacchettoFotoResultCallback, function (err) { 

            //alert("ScanPacchettoFoto error: " + err.message);
            //hideLoading();

            showLoading("Problemi con la rete...Tentativo di ripristino dell'operazione");
            setTimeout(function () {
                me.scanZip(uploadResult, reqCache, originDir);
            }, 10000);

        });
    }

    scanPacchettoFotoResultCallback(result, me) {

        //Qui arriva la risposta immediata della presa in carico della scansione
        //Con il guidid della scansione faccio partire il ciclo di controllo
        if (me.scanCheckInterval != null)
            clearInterval(me.scanCheckInterval);

        showLoading("Inizializzazione della scansione...");

        me.scanCheckInterval = setInterval(function () {

            console.log("Check stato della scansione");
            Call.do("SyncFoto", "ScanPacchettoFotoCheck/" + result.guidid, "GET", null, me,
                function (result) {

                    clearInterval(me.scanCheckInterval);

                    let tblBody = $("#tblResult > tbody");
                    tblBody.empty();
                    $("#headerResult").find("h5").text("Report scansione");
                    $("#tblResult").css("visibility", "visible");
                    $("#headerResult").css("visibility", "visible");
                    $("#countResult").css("visibility", "visible");

                    console.log(result);

                    //me.syncOp.jobName = result.jobName;
                    me.syncOp.files = result.files;//Inizialmente li prendo tutti!
                    me.syncOp.originDir = result.originDir;


                    if (result.error == null) {
                        $("#countResult").find("h6").text("File trovati: " + result.files.length);

                        let template = $("#template").clone();


                        let lista_file = result.files;
                        let ciSonoNoMatch = false;
                        let ciSonoPP = false;

                        for (let i = 0; i < lista_file.length; i++) {
                            let item = lista_file[i];
                            let itemHtml = $(template.html());

                            itemHtml.attr("id", (i + 1) + "_" + item.md5);//item.filename.replace(".", ""));

                            item.idRecView = (i + 1) + "_" + item.md5;

                            itemHtml.find("#lab_filename").text(item.filename);
                            let _circle = itemHtml.find("#status");

                            _circle.attr("stato", item.stato);
                            _circle.attr("dpp", item.daPostProdurre);

                            if (item.daPostProdurre)
                                ciSonoPP = true;

                            if (item.stato == SyncFileStato.NoMatch || item.stato == SyncFileStato.NotInTracciato || item.stato == SyncFileStato.AlreadyExists) {
                                if (item.stato == SyncFileStato.NoMatch) {
                                    _circle.css("background-color", ColorSyncStatoNoMatch);
                                    ciSonoNoMatch = true;
                                }
                                else {
                                    _circle.css("background-color", ColorSyncStatoNoChanges);
                                }
                                itemHtml.find("#chSync").attr("disabled", true);
                                itemHtml.find("#chSync").attr("checked", false);

                            }
                            else if (item.stato == SyncFileStato.New)//item.stato == 1 || item.stato == 5 || item.stato == 6) {
                            {
                                _circle.css("background-color", ColorSyncStatoOk);
                                itemHtml.find("#chSync").attr("checked", true);
                                itemHtml.attr("selezionato", "1");
                            }
                            else if (item.stato == SyncFileStato.Changed || item.stato == SyncFileStato.AlreadyExistsButNotSelected) {
                                if (item.stato == SyncFileStato.Changed) {
                                    _circle.css("background-color", ColorSyncStatoConWarning);
                                }
                                else {

                                    _circle.css("background", ColorAlreayExistsButNotSelected);
                                }

                                //checked solo se è abilitato l'overwrite'
                                if ($("#ChOverwrite").is(":checked")) {
                                    itemHtml.find("#chSync").attr("checked", true);
                                    itemHtml.attr("selezionato", "1");
                                }
                                else {
                                    itemHtml.find("#chSync").attr("disabled", true);
                                }
                            }

                            if (item.details != null) {
                                _circle.attr("title", item.details);
                                itemHtml.find("#lab_result").text(item.details);
                            }


                            tblBody.append(itemHtml);

                        }

                        if (ciSonoNoMatch) {
                            $("#alertNoMatch").css("display", "block");
                        }

                        if (ciSonoPP) {
                            $("#alertPP").css("display", "block");
                        }

                        //TASK-10858197: la colonna "Dopo il sync" con le scelte appena disegnate; le righe nuove
                        //seguono la scelta dell'operatore di vederla o no.
                        SyncFoto.applicaColonnaDopoSync(SyncFoto.colonnaDopoSyncVisibile());
                        me.aggiornaAnteprima(true);
                    }
                    else {
                        mostraMessaggio(result.error, "danger");
                        //TASK-10858197: con una scansione non riuscita il sync diretto non parte.
                        hideLoading();
                        return;
                    }

                    if (me.firstJob) {

                        //Conrolliamo se devo andare diretto verso il SYNC
                        let chDiretto = $("#ChBypassCheck").prop("checked");



                        $("#stepSync").css("display", "block");
                        $("#stepScan").css("display", "none");
                        $("#rowOptDiretto").css("display", "none");
                        $("#cmbFiltroTracciato").attr("disabled", "true");
                        $("#stepSceltaOverwrite").css("display", "block");

                        if (chDiretto) {
                            $("#stepSceltaOverwrite").css("display", "none");
                            $("#stepSync").css("display", "none");

                            //Seleione automatica per overwrite
                            me.selezionataOpzioneSovrascrittura($("#ChOverwrite"));
                            me.startSyncZip();

                        }
                        else {
                            hideLoading();
                        }
                    }
                    else {
                        //$("#div_rescan").css("display", "none");
                        //$("#div_resync").css("display", "block");
                        hideLoading();
                    }
                },
                function (err) {
                    if (err.info.status == 0) {
                        showLoading("Problemi con la rete...Tentativo di ripristino dell'operazione");
                    }
                    else {
                        if (err.info.status == 404)
                        {
                            //Risorsa non ancora disponibile
                            showLoading("In attesa del risultato...");
                        }
                        else
                        {
                            showLoading("Errore durante il check. Codice: " + err.info.status); 
                        }
                    }
                    
                }
            );


        },5000);

    }

    startSyncZip() {
        this.filesToSync = [];
        let me = this;
        let recs = $("#tblResult > tbody").children();
        //TASK-bf5029a5: tutte le righe, partano o no, per le foto da post produrre che restano ferme.
        let righe = [];

        recs.each(function () {
            //Se è selezionato
            let _id = $(this).attr("id");

            //console.log("Analizzo rec in lista " + _id);
            let rec = (me.syncOp && me.syncOp.files ? me.syncOp.files : []).find(f => f.idRecView == _id);
            let parte = false;

            if ($(this).attr("selezionato") == "1") {
                if ($(this).attr("synced") != "1" && $(this).css("display") != "none" && $(this).find("#chSync").is(':checked')) {

                    let md5 = _id.split("_")[1];
                    console.log(md5 + "---> approvato");
                    rec = me.syncOp.files.find(f => f.md5 == md5 && f.idRecView==_id);
                    console.log(rec);
                    me.filesToSync.push(rec);
                    parte = true;
                }
            }
            if (rec != null) {
                righe.push({ rec: rec, sincronizza: parte, synced: $(this).attr("synced") == "1" });
            }
        });

        this.fermeDaPostProdurre = SyncFoto.fermeDaPostProdurre(righe);

        console.log("SYNC files preparati");
        console.log(this.filesToSync);

        //TASK-bf5029a5: senza foto da sincronizzare il registro non si scrive; le foto da post produrre
        //restano da scaricare da questa schermata, e lo si dice.
        let avviso = SyncFoto.avvisoSenzaFotoDaSincronizzare(this.filesToSync.length, this.fermeDaPostProdurre.length);
        if (avviso != null) {
            mostraMessaggio(avviso, "warning");
        }

        this.syncZip(0, 20);
    }

    syncZip(from, count) {


        let _to = (from + count);
        if (_to>this.filesToSync.length)
            _to = this.filesToSync.length;

        showLoading("Sync " + _to + " di " + this.filesToSync.length);

        let me = this;

        let obj = { files: [] };
        for (let i2 = from; i2 < from + count; i2++)
        {
            if (i2 >= this.filesToSync.length)
                break;

            obj.files.push(this.filesToSync[i2]);
        }

        if (obj.files.length > 0)
        {
            obj.originDir = this.syncOp.originDir;
            if (this.syncOp.originDir == null)
                obj.originDir = "fromUri";

            obj.totalFilesScanned = this.lastCountFilesScanned;

            //TASK-bf5029a5: le foto da post produrre che non partono vanno nel registro una volta sola, con il primo invio.
            let ferme = SyncFoto.fermeDelPrimoInvio(from, this.fermeDaPostProdurre);
            if (ferme != null) {
                obj.fermeDaPostProdurre = ferme;
            }

            console.log("Sincronizzo da " + from + " to " + (from+count));
            Call.do("SyncFoto", "SyncPacchettoFoto/" + $("#ChOverwrite").is(':checked') , "PUT", obj, this, function (result, me) {
                console.log(result);

                let lista_file = result.files;
                let id_attivita = result.id_attivita;

                for (let i = 0; i < lista_file.length; i++) {
                    let item = lista_file[i];                    
                    let idRec = item.idRecView;

                    //I20-1212: l'elenco della scansione segue il sync, per ConsolidaSelezione a fine giro.
                    SyncFoto.aggiornaFileDellaScansione(me.syncOp.files, item);

                    if (item.stato == SyncFileStato.Synced) {
                        let olUri = $("#ipOlympus").val() +"/foto/getThumbNailOnDemand?guidId=" + item.guidid + "&width=30&height=0";

                        $("#" + idRec).find("#colIcon").append("<img src=\"images/done.png\" style=\"width:30px; height:30px;\">");
                        $("#" + idRec).find("#colIcon").find("#preview").attr("src", olUri);

                        $("#" + idRec).attr("synced", "1");
                    }
                    else {                        
                        let olUri = $("#ipOlympus").val() + "/foto/getThumbNailOnDemand?guidId=" + item.guidid + "&width=30&height=0";
                        $("#" + idRec).find("#colIcon").find("#preview").attr("src", "images/warning_icon.png");
                        $("#" + idRec).closest("tr").css("background-color", "#fffb9c");
                        //Metto icona di errore sul record
                        
                        console.error("ERROR SU RECORD " + idRec + " stato # " + item.stato);

                    }
                }

                me.syncZip(from + count, count);
            }, function (err) { 

                if (err.info.status == 0) {
                    showLoading("Problemi di connessione. Tentativo di ripristino operazione a partire dal file n." + (from + 1));



                    setTimeout(function () {
                        console.log("Riproviamo sync a partire dal file n." + (from + 1));
                        me.syncZip(from, count);
                    }, 10000);
                }
                else
                {
                    alert("Operazione di sync fallita, codice di errore: " + err.info.status );
                    hideLoading();
                }

                
            });
        }
        else
        {
            //I20-1212: finiti i blocchi, la foto in uscita di ogni articolo si decide sul pacchetto intero.
            this.consolidaSelezione(this.syncOp.files, () => this.fineSync());
        }
    }

    /// TASK-10858197: la colonna "Dopo il sync" del report: l'esito che il sync avra' su ogni foto con le scelte
    /// correnti (righe spuntate e sovrascrittura), calcolato da Istanta con la stessa regola del sync. Una
    /// chiamata leggera, senza database: subito se richiesto, altrimenti dopo 300 ms dall'ultimo cambio.
    aggiornaAnteprima(subito = false) {
        let me = this;
        if (me._timerAnteprima != null) {
            clearTimeout(me._timerAnteprima);
            me._timerAnteprima = null;
        }
        let esegui = function () {
            let righe = [];
            $("#tblResult > tbody").children().each(function () {
                let riga = $(this);
                let rec = (me.syncOp && me.syncOp.files ? me.syncOp.files : []).find(f => f.idRecView == riga.attr("id"));
                if (rec == null) {
                    return;
                }
                let ch = riga.find("#chSync");
                //Come startSyncZip: parte la riga selezionata, spuntata, visibile e non gia' sincronizzata.
                let sincronizza = riga.attr("selezionato") == "1" && riga.attr("synced") != "1"
                    && riga.css("display") != "none" && ch.is(":checked") && !ch.is(":disabled");
                righe.push({ riga: riga, rec: rec, sincronizza: sincronizza });
            });
            if (righe.length == 0) {
                return;
            }
            //TASK-c0dd1af9: in JSON, come form oltre le 1024 foto il server non leggeva l'elenco.
            Call.doWithLargePayload("SyncFoto", "AnteprimaSync", "PUT", { files: SyncFoto.fotoPerAnteprima(righe) }, me, function (result) {
                let esiti = result && result.esiti ? result.esiti : [];
                righe.forEach((r, i) => r.riga.find("#lab_dopo").text(esiti[i] != null ? esiti[i] : ""));
            }, function (err) {
                console.error("Anteprima del sync non riuscita", err);
            });
        };
        if (subito) {
            esegui();
        }
        else {
            me._timerAnteprima = setTimeout(esegui, 300);
        }
    }

    /// I20-1212: a sync finito, Istanta sceglie per ogni articolo con foto registrate la foto del pacchetto
    /// che resta in uscita (la post prodotta, o l'ultima dello zip). Una chiamata sola, con i soli campi che
    /// servono. Se non riesce le foto restano registrate e lo si dice: la selezione va controllata.
    consolidaSelezione(files, fine) {
        let obj = { files: SyncFoto.fileDaConsolidare(files) };
        if (obj.files.length == 0) {
            fine();
            return;
        }
        showLoading("Scelta delle foto in uscita...");
        //TASK-c0dd1af9: in JSON, come form oltre le 1024 foto il server non leggeva l'elenco.
        Call.doWithLargePayload("SyncFoto", "ConsolidaSelezione", "PUT", obj, this, function () {
            fine();
        }, function (err) {
            console.error("Selezione delle foto in uscita non riuscita", err);
            mostraMessaggio("Foto sincronizzate, ma non è stato possibile scegliere la foto in uscita degli articoli: controllala in Archivio.", "warning");
            fine();
        });
    }

    fineSync() {
        hideLoading();
        if (this.pingInterval != null) {
            clearInterval(this.pingInterval);
        }


        if (this.firstJob) {
            //$("#commandBar").css("display", "none");
            $("#bFirstSync").css("display", "none");
            $("#commandBarPostJob").css("display", "block");
        }
        else {
            //$("#div_rescan").css("display", "block");
            //$("#div_resync").css("display", "none");
        }
    }

    rescan() {
        showLoading("Ripetizione scansione...");
        this.firstJob = false;
        this.scanZip(null, this.syncOp, this.syncOp.originDir);
    }

    syncAsSingle(sender) {

        var fileSingle = sender.closest("tr").find("#lab_filename").text();
        console.log("sync single: " + fileSingle);
        

        if (confirm("Conferma sincronizzazione del file: " + fileSingle)) {
            showLoading();

            var file = { FileName: fileSingle }
            Call.do("SyncFoto", "ScanSingle", "PUT", file, this, function (result, me) {

                console.log(result);
                let imgThumb = sender.closest("tr").find("#preview");
                imgThumb.attr("src", "Thumb?id_foto=" + result.id + "&w=40&h=40");    
                sender.css("display", "none");

                hideLoading();
            });
        }
    }

    filtraPerStato() {

        var filtroVal = $("#cmbFiltroStato").val();
        let _count = 0;

        //TASK-f7eb1dd8: la regola e' in passaFiltroStato, la stessa del registro.
        $("#tblResult").find(".status_circle").each(function () {
            if (SyncFoto.passaFiltroStato($(this).attr("stato"), $(this).attr("dpp"), filtroVal)) {
                $(this).closest("tr").css("display", "revert");
                _count++;
            }
            else {
                $(this).closest("tr").css("display", "none");
            }
        });

        $("#countResult").find("h6").text("File trovati: " + _count);

        /*
         
        None=0,
        Synced=1,
        SyncedError=2,
        Scanned=3,//Solo temporaneo dopodichè il CORE decide
        ScannedError=4,
            Syncable=5,
            SyncableAsNew=6,
            SyncableAsOverwrite = 7,
            AlreadyExist =8,
        NoMatch=9,
        NotInTracciato=10

          */

        /*
                         <option value="0">Seleziona stato</option>
                <option value="1">Foto nuove</option>
                <option value="2">Foto cambiate</option>
                <option value="3">Foto inalterate</option>
                <option value="4">Articolo nuovo</option>
                <option value="5">Non sincronizzabili</option>
                */

    }

    filtraPerTracciatoPromo(sender) {
        let val = sender.val();


        if (val != "0") {
            $("#bScanByUri").css("display", "block");
        }
        else
        {
            $("#bScanByUri").css("display", "none");
        }
        
    }

    scanFotoByUri() {
        let val = $("#cmbFiltroTracciato").val();
        let idPromo = "0";
        let idTracciato = "0";


        if (val != "0") {
            if (val[0] == 'p') {
                //Promo
                idPromo = val.substring(1);

            }
            else {
                //tracciato
                idTracciato = val.substring(1);
            }
            $("#bScanByUri").css("display", "block");

            showLoading("Scansione foto by URI...");

            let req = {
                idFiltroTracciato: $("#cmbFiltroTracciato").val(),
                workDir: "0",//in questo caso ininfluente
                packagesName: []//in questo caso ininfluente
            };

            req.files = [];

            this.syncOp = req;

            Call.do("SyncFoto", "ScanPacchettoFotoByFotoUri/" + idPromo + "/" + idTracciato, "GET", null, this, this.scanPacchettoFotoResultCallback);

        }
        else {
            $("#bScanByUri").css("display", "none");
        }
    }

    downloadPerStato(forcedStatus) {

        let lista_foto = [];
        let me = this;

        showLoading("Preparazione pacchetto...");

        $("#tblResult").find(".status_circle").each(function () {

            if (forcedStatus!=null) {
                var myStatoVal = $(this).attr("stato");
                if (forcedStatus == myStatoVal) {

                    let _id = $(this).closest("tr").attr("id");
                    let md5 = _id.split("_")[1];
                    let rec = me.syncOp.files.find(f => f.md5 == md5 && f.idRecView == _id);
                    lista_foto.push(rec);

                }
            }
            else {
                if ($(this).closest("tr").css("display") != "none") {

                    let _id = $(this).closest("tr").attr("id");
                    let md5 = _id.split("_")[1];
                    let rec = me.syncOp.files.find(f => f.md5 == md5 && f.idRecView == _id);


                    lista_foto.push(rec);//$(this).closest("tr").find("#lab_filename").text());
                }
            }

        });

        if (lista_foto.length <= 0) {
            hideLoading();
            alert("Nessun file da scaricare");
            return;
        }

        let objReq = {
            jobName: "",
            lista: [],
            files: lista_foto,
            dirOperatore: $("#dirOperatore").val(),
            tipoFiltro: $("#cmbFiltroStato").val()
        };

        if (confirm("Confermi download del file ?"))
        {
            Call.do("SyncFoto", "downloadPacchettoFoto", "PUT", objReq, this, function (result, sender) {
                SyncFoto.scaricaPacchetto(sender, result);
            }, function (err) {
                hideLoading();
                alert(SyncFoto.messaggioDownloadNonRiuscito(err));
            });
        }
        else {
            alert("Download annullato!");
            hideLoading();
        }

    }

    downloadFile(url, fileName, onProgress)
    {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open("GET", url, true);
            xhr.responseType = "blob";

            xhr.onprogress = function (event) {
                if (event.lengthComputable) {
                    const percent = Math.round((event.loaded / event.total) * 100);
                    onProgress?.({
                        loaded: event.loaded,
                        total: event.total,
                        percent: percent,
                        lengthComputable: true
                    });
                } else {
                    onProgress?.({
                        loaded: event.loaded,
                        total: null,
                        percent: null,
                        lengthComputable: false
                    });
                }
            };

            xhr.onload = function () {
                if (xhr.status >= 200 && xhr.status < 300) {
                    const blob = xhr.response;
                    const downloadUrl = URL.createObjectURL(blob);

                    const a = document.createElement("a");
                    a.href = downloadUrl;
                    a.download = fileName;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();

                    URL.revokeObjectURL(downloadUrl);
                    resolve();
                } else {
                    reject(new Error(`Errore HTTP ${xhr.status}`));
                }
            };

            xhr.onerror = function () {
                reject(new Error("Errore di rete durante il download"));
            };

            xhr.send();
        });
    }


    selezionaDeselezionaTutti() {
        let chAll = $("#chAll").is(":checked");
        let recs = $("#tblResult > tbody").children();

        recs.each(function () {
            let stato = parseInt($(this).find("#status").attr("stato"));
            if (stato != SyncFileStato.NoMatch && stato != SyncFileStato.NotInTracciato && stato != SyncFileStato.AlreadyExists) {

                if (stato != SyncFileStato.AlreadyExistsButNotSelected && stato != SyncFileStato.Changed) {

                    $(this).find("#chSync").prop("checked", chAll);
                    $(this).attr("selezionato", chAll ? "1" : "0");
                }
                else {
                    if ($("#ChOverwrite").is(":checked")) {
                        $(this).find("#chSync").prop("checked", chAll);
                        $(this).attr("selezionato", chAll ? "1" : "0");
                    }
                    else {
                        $(this).find("#chSync").prop("checked", false);
                        $(this).find("#chSync").attr("disabled", true);
                    }
                }

            }
        });
        
    }

    selezionaDeselezionaSingolo(sender)
    {
        sender.parent().parent().attr("selezionato", sender.is(":checked") ? "1" : "0");
    }

    selezionataOpzioneSovrascrittura(sender) {

        if (sender.is(":checked")) {
            //Seleziono automaticamente tutte le foto cambiate e le abilito a passare

            let recs = $("#tblResult > tbody").children();
            recs.each(function () {
                let stato = parseInt($(this).find("#status").attr("stato"));
                if (stato == SyncFileStato.Changed  || stato == SyncFileStato.AlreadyExistsButNotSelected) {
                    $(this).find("#chSync").prop("checked", true);
                    $(this).find("#chSync").attr("disabled", false);
                    $(this).attr("selezionato", "1");
                }
            });
        }
        else {
            //Deseleziono tutte le foto cambiate e disabilito il checkbox
            let recs = $("#tblResult > tbody").children();
            recs.each(function () {
                let stato = parseInt($(this).find("#status").attr("stato"));
                if (stato == SyncFileStato.Changed || stato == SyncFileStato.AlreadyExistsButNotSelected) {
                    $(this).find("#chSync").prop("checked", false);
                    $(this).find("#chSync").attr("disabled", true);
                    $(this).attr("selezionato", "0");

                }
            });
        }

    }

    //Creazione e preparazione zip
    async creaZipDaCartella() {



        let procObj = { ID: "1234", zipCount: 0, zipProgress: 0, files:[] };

        let relPath = $("#fileZip")[0].files[0].webkitRelativePath;
        let dir = relPath.substring(0, relPath.indexOf("/"));
        $("#dirOperatore").val(dir);

        showLoading("Creazione pacchetti upload...");

        const filesInFolder = $("#fileZip")[0].files;



        let zip = JSZip();

        let progDim = 0;
        let countFileProcessed = 0;

        this.lastCountFilesScanned = filesInFolder.length;

        for (let i = 0; i < filesInFolder.length; i++) {

            let file = filesInFolder[i];

            const content = await file.arrayBuffer();
            let relPath =  file.webkitRelativePath.substring(file.webkitRelativePath.indexOf("/") + 1); // Rimuove la parte iniziale del percorso
            zip.file(relPath, content);

            countFileProcessed++;
            console.log("Zippped file " + countFileProcessed + " di " + filesInFolder);

            progDim += (file.size / 1024 / 1024);
            if (progDim > 500 || i == filesInFolder.length - 1)//Se si supera 500MB si chiude il pacchetto
            //if (progDim > 5 || i == filesInFolder.length - 1)//Se si supera 5MB si chiude il pacchetto
            {
                console.log("Creazione pacchetto");
                procObj.zipCount++;
                progDim = 0;

                const blob = await zip.generateAsync({ type: "blob" });
                //Vorrei creare un oggetto File
                const file = new File([blob], "test" + (procObj.files.length+1) + ".zip", { type: "application/zip" });
                procObj.files.push({ blob: file, total: file.size, loaded: 0, response:null });

                zip = JSZip();

                showLoading("Pacchetti creati: " + procObj.zipCount + " Files rimanenti: " + (filesInFolder.length - countFileProcessed));

            }

        }

        let jobs = [];
        let me = this;

        // for (let inx = 0; inx < procObj.files.length; inx++)
        // {
            this.uploadZip(procObj.files[0], 0, procObj, dir);
        //}


    }

    cercaNelRegistro(obj)
    {
        showLoading();
        $("#tblResult").empty();

        Call.do("SyncFoto", "ricercaNelRegistro", "POST", obj, this, function (result, me) {
            //Status code
            console.log(result);
            let arrDef = [];
            let lastGroup = { dir: "", list: [], dataRegistrazione: null, totalFilesScanned:0 };
            for (const element of result.list)
            {
                let rec = element.meta;
                let myDir = rec.dir;

                if (myDir == lastGroup.dir) {
                    lastGroup.list = lastGroup.list.concat(SyncFoto.vociDelRegistro(rec));
                    //reduce
                    lastGroup.list = SyncFoto.unisciVociDelRegistro(lastGroup.list);
                }
                else {
                    if (lastGroup.dir == "") {

                        lastGroup.list = lastGroup.list.concat(SyncFoto.vociDelRegistro(rec));
                        //reduce
                        lastGroup.list = SyncFoto.unisciVociDelRegistro(lastGroup.list);

                    }
                    else {
                        arrDef.push({ dir: lastGroup.dir, list: lastGroup.list, dataRegistrazione: lastGroup.dataRegistrazione, url: lastGroup.url, totalFilesScanned: lastGroup.totalFilesScanned });

                        //Registro
                        lastGroup.list = SyncFoto.vociDelRegistro(rec);
                        //reduce
                        lastGroup.list = SyncFoto.unisciVociDelRegistro(lastGroup.list);
                    }
                }

                lastGroup.dir = myDir;
                lastGroup.dataRegistrazione = element.dataRegistrazione;
                lastGroup.url = element.url;
                lastGroup.totalFilesScanned = rec.totalFilesScanned;
                
            }


            //console.log(unique);

            arrDef.push({ dir: lastGroup.dir, totalFilesScanned: lastGroup.totalFilesScanned, list: lastGroup.list, dataRegistrazione: lastGroup.dataRegistrazione, url: lastGroup.url });

            console.log(arrDef);


            let prog = 0;
            for (const el of arrDef)
            {
                prog++;

                let obj = $($("#template").clone().html());
                let _id="row" + prog;
                obj.find(".accordion-collapse").attr("id", _id);
                obj.closest(".accordion-item").attr("dir", el.dir);
                let counterText = el.list.length.toString();
                if (el.totalFilesScanned > 0) {
                    counterText = counterText + " di " + el.totalFilesScanned;
                }
                obj.find(".accordion-button").text(el.dataRegistrazione + " - " + el.dir + " (" + counterText + ")");
                obj.find(".accordion-button").attr("data-bs-target","#"+_id);                

                let container = obj.find(".accordion-body").find(".containerRecords");
                

                for (const el2 of el.list) {
                    let rec = $($("#template_file").clone().html());
                    rec.find(".nomeFileLabel").text(el2.filename);
                    rec.find(".statoFilelabel").text(SyncFoto.etichettaVoceDelRegistro(el2, statoToString));
                    rec.attr("stato", el2.stato);
                    rec.attr("dpp", el2.daPostProdurre);
                    rec.attr("ziporigindir", el2.zipOriginDir);

                    container.append(rec);
                }

                obj.find(".fileNameFilterText").on("keyup", function () {
                    me.ricercaRecordFileLocale($(this));
                });
                obj.find(".statoFilterCmb").on("change", function () {
                    me.ricercaRecordFileLocale($(this));
                });
                obj.find(".btnDownloadFiles").on("click", function () {
                    me.downloadFilesDaRegistro($(this));
                });

                $("#tblResult").append(obj);
            }

            hideLoading();
            
        }, function (err) {

            alert(SyncFoto.messaggioRicercaRegistroNonRiuscita(err));
            hideLoading();
        });
    }

    ricercaRecordFileLocale(sender) {
        let _body = sender.closest(".accordion-body");
        let txtFilter = _body.find(".fileNameFilterText").val().toLowerCase();
        let statoFilter = _body.find(".statoFilterCmb").val();
        let _container = _body.find(".containerRecords");
        let counter = 0;

        _container.find(".recordFileSync").each(function () {
            let _rec = $(this);//.find(".recordFileSync");
            let _nomeFileRec = _rec.find(".nomeFileLabel").text().toLowerCase();

            //TASK-f7eb1dd8: lo stato con passaFiltroStato, come nel report della scansione. Prima
            //"Ancora da post produrre" prendeva tutti gli stati 6, 7 e 11 qualunque fosse il dpp.
            if (
                (txtFilter == "" || _nomeFileRec.indexOf(txtFilter) >= 0) &&
                SyncFoto.passaFiltroStato(_rec.attr("stato"), _rec.attr("dpp"), statoFilter)
            ) {
                //Match
                _rec.css("display", "flex");
                counter++;
            }
            else {
                _rec.css("display", "none");
            }
        });

        _body.find(".labCounterFiltroRegistro").text("Trovati: "+counter);
    }

    downloadFilesDaRegistro(sender) {

        showLoading("Preparazione del pacchetto...");

        let _body = sender.closest(".accordion-body");
        let _container = _body.find(".containerRecords");
        let accItem = sender.closest(".accordion-item")
        let dirName = accItem.attr("dir");

        let _list = [];

        _container.find(".recordFileSync").each(function () {
            let _rec = $(this);//.find(".recordFileSync");
                           
            if (_rec.css("display") != "none") {
                let _nomeFileRec = _rec.find(".nomeFileLabel").text()
                _list.push({ zipDirOrigin: _rec.attr("ziporigindir"), filename: _nomeFileRec });
            }     
        });

        if (_list.length <= 0) {
            hideLoading();
            alert("Nessun file da scaricare");            
            return;
        }

        let objReq = {
            jobName: "",
            lista: [],
            files: _list,
            dirOperatore: dirName,//ATTENZIONE, da sistemare
            tipoFiltro: sender.closest(".row").find(".statoFilterCmb").val()
        };

        //xhr.send(objReq);

        Call.do("SyncFoto", "downloadPacchettoFoto", "PUT", objReq, this, function (result, sender) {

            if (confirm("Confermi download del file " + result.fileName + "?")) {
                SyncFoto.scaricaPacchetto(sender, result);
            }
            else {
                alert("Download annullato!");
                hideLoading();
            }

        }, function (err) {
            hideLoading();
            alert(SyncFoto.messaggioDownloadNonRiuscito(err));
        });


    }

    /// TASK-f7eb1dd8: se una foto passa il filtro per stato, nel report della scansione e nel registro.
    /// - 0 Tutti: sempre;
    /// - 1-4 (nuove, cambiate, inalterate, non corrispondenti): gli stati della loro lista;
    /// - 5 Ancora da post produrre: solo le foto che la scansione ha segnalato da post produrre (dpp),
    ///   qualunque sia lo stato. La regola sta nella scansione (EsitoPostProduzione): un grezzo nuovo o
    ///   cambiato, o senza post produzione in archivio; non un jpg invariato con il suo psd.
    /// Prima il registro confrontava anche il numero del filtro con lo stato ("1" prendeva le
    /// sincronizzate, stato 1) e con il 5 prendeva tutti i 6, 7 e 11.
    static passaFiltroStato(stato, dpp, filtro) {
        const f = String(filtro == null ? "0" : filtro);
        if (f === "0") {
            return true;
        }
        if (f === "5") {
            return String(dpp).toLowerCase() === "true";
        }
        const stati = SyncFoto.STATI_DEL_FILTRO[f];
        return stati != null && stati.includes(String(stato));
    }

    /// TASK-f7eb1dd8: scarica lo zip preparato da SyncFoto/downloadPacchettoFoto, dal report della
    /// scansione e dal registro, e mostra il suo link firmato, che si apre anche senza login (per
    /// chi scarica le foto da post produrre). Un download non riuscito ora lo dice: prima la
    /// promessa rifiutata non la guardava nessuno e non succedeva niente.
    static scaricaPacchetto(sender, result) {
        SyncFoto.mostraLinkPacchetto(result.url);
        showLoading("Download in corso...");
        return Promise.resolve(sender.downloadFile(result.url, result.fileName, (p) => {
            if (p.lengthComputable) {
                showLoading(`Download al ${p.percent}%`);
            } else {
                console.log(`Scaricati ${p.loaded} byte`);
            }

            if (p.percent >= 100) {
                hideLoading();
            }
        })).catch((err) => {
            hideLoading();
            console.error("Download dello zip non riuscito", err);
            alert("Download non riuscito. Puoi riprovare con il link del pacchetto.");
        });
    }

    /// Il link da dare a chi scarica: assoluto, con la firma.
    static linkAssoluto(url, base) {
        return new URL(url, base).href;
    }

    /// Il riquadro con il link del pacchetto e il pulsante per copiarlo, in basso a destra, uguale
    /// nella pagina del sync e nel registro. Creato qui: la pagina non ammette script in linea.
    static mostraLinkPacchetto(url) {
        if (typeof document === "undefined" || url == null) {
            return;
        }
        const link = SyncFoto.linkAssoluto(url, window.location.href);

        let box = document.getElementById("boxLinkPacchetto");
        if (box == null) {
            box = document.createElement("div");
            box.id = "boxLinkPacchetto";
            box.className = "alert alert-info shadow";
            box.style.cssText = "position:fixed;right:1rem;bottom:1rem;z-index:2000;max-width:640px;width:90%;";

            const titolo = document.createElement("div");
            titolo.className = "d-flex justify-content-between align-items-center mb-1";
            const testo = document.createElement("strong");
            testo.textContent = "Link del pacchetto (si apre anche senza accesso, per un periodo limitato)";
            const chiudi = document.createElement("button");
            chiudi.type = "button";
            chiudi.className = "btn-close";
            chiudi.setAttribute("aria-label", "Chiudi");
            chiudi.addEventListener("click", () => box.remove());
            titolo.append(testo, chiudi);

            const riga = document.createElement("div");
            riga.className = "input-group input-group-sm";
            const campo = document.createElement("input");
            campo.id = "linkPacchetto";
            campo.type = "text";
            campo.readOnly = true;
            campo.className = "form-control";
            const copia = document.createElement("button");
            copia.type = "button";
            copia.className = "btn btn-primary";
            copia.textContent = "Copia link";
            copia.addEventListener("click", async () => {
                campo.select();
                try {
                    await navigator.clipboard.writeText(campo.value);
                    copia.textContent = "Copiato";
                } catch {
                    document.execCommand("copy");
                    copia.textContent = "Copiato";
                }
            });
            riga.append(campo, copia);

            box.append(titolo, riga);
            document.body.appendChild(box);
        }

        document.getElementById("linkPacchetto").value = link;
        const pulsante = box.querySelector(".btn-primary");
        if (pulsante) { pulsante.textContent = "Copia link"; }
    }

    /// Il messaggio per un download dal registro che il server non ha preparato. La pulizia
    /// notturna elimina i pacchetti dopo il periodo di conservazione: in quel caso il server
    /// risponde "pacchetto_scaduto", ed e' una cosa normale, non un guasto. Gli altri errori non
    /// mostrano all'utente i dettagli tecnici, che restano nella console.
    static messaggioDownloadNonRiuscito(err) {
        if (err && err.message === "pacchetto_scaduto") {
            return "Questo pacchetto è scaduto e non si può più scaricare: le foto delle sincronizzazioni " +
                "restano disponibili per un periodo limitato dopo la scansione, poi vengono eliminate.";
        }
        console.error("Download del pacchetto non riuscito", err);
        return "Non è stato possibile preparare il pacchetto da scaricare. Riprova più tardi.";
    }

    /// Il messaggio per una ricerca nel registro rifiutata. Call.do mette in err.message il codice
    /// che SyncFoto/ricercaNelRegistro scrive in error: prima si leggeva err.message.error, una
    /// proprieta' di una stringa, e l'utente vedeva "undefined". Un errore imprevisto porta con se'
    /// lo stack trace del server, che resta nella console.
    /// TASK-10858197: il nome del pulsante di avvio: con "Esegui Sync diretto" la scansione e' seguita dal sync.
    static testoPulsanteScan(diretto) {
        return diretto ? "Scan & Sync" : "Scan";
    }

    /// TASK-10858197: il messaggio per un caricamento non riuscito (UploadFileZip risponde con error), o null.
    static erroreDelCaricamento(obj) {
        if (obj == null || typeof obj !== "object") {
            return "Caricamento del pacchetto non riuscito: risposta non valida dal server.";
        }
        if (obj.error != null && String(obj.error).trim() !== "") {
            return "Caricamento del pacchetto non riuscito: " + obj.error;
        }
        if (obj.filename == null || String(obj.filename).trim() === "") {
            return "Caricamento del pacchetto non riuscito: il server non ha restituito il pacchetto salvato.";
        }
        return null;
    }

    /// TASK-10858197: le foto del report per SyncFoto/AnteprimaSync, nell'ordine delle righe, con i soli campi
    /// che servono e se partiranno nel sync. righe: { rec, sincronizza }.
    static fotoPerAnteprima(righe) {
        return (righe || []).map(r => Object.assign(SyncFoto.campiDellaFoto(r.rec), { sincronizza: r.sincronizza === true }));
    }

    /// TASK-bf5029a5: le foto del report da post produrre che in questo sync non partono (gia' in uscita, gia' in
    /// archivio con la sovrascrittura spenta, non scelte o nascoste dal filtro), con i soli campi del registro.
    /// Non quelle gia' sincronizzate in un giro precedente: sono gia' nel suo registro. righe: { rec, sincronizza, synced }.
    static fermeDaPostProdurre(righe) {
        let visti = new Set();
        let ferme = [];
        (righe || []).forEach(r => {
            let f = r && r.rec;
            if (f == null || r.sincronizza === true || r.synced === true || f.daPostProdurre !== true
                || f.filename == null || String(f.filename).trim() === "") {
                return;
            }
            let chiave = String(f.filename).toLowerCase();
            if (visti.has(chiave)) {
                return;
            }
            visti.add(chiave);
            ferme.push({
                filename: f.filename,
                zipDirOrigin: f.zipDirOrigin == null ? "" : f.zipDirOrigin,
                stato: (f.stato == null || isNaN(Number(f.stato))) ? 0 : Number(f.stato),
                daPostProdurre: true
            });
        });
        return ferme;
    }

    /// TASK-bf5029a5: le foto ferme da mandare con un invio del sync, in JSON: solo con il primo (from 0), cosi'
    /// il registro le conta una volta. Null quando non vanno mandate.
    static fermeDelPrimoInvio(from, ferme) {
        if (Number(from) !== 0 || ferme == null || ferme.length === 0) {
            return null;
        }
        return JSON.stringify(ferme);
    }

    /// TASK-bf5029a5: senza foto da sincronizzare il sync non chiama Istanta e il registro non si scrive. Se ci
    /// sono foto da post produrre, l'avviso dice dove scaricarle; altrimenti null.
    static avvisoSenzaFotoDaSincronizzare(daSincronizzare, ferme) {
        if (Number(daSincronizzare) > 0 || !(Number(ferme) > 0)) {
            return null;
        }
        return "Nessuna foto da sincronizzare: il registro non è stato scritto. Le foto da post produrre si scaricano da questa schermata con il filtro «Ancora da post produrre».";
    }

    /// TASK-bf5029a5: le righe di un registro: le sincronizzate e le foto da post produrre rimaste ferme, segnate
    /// non sincronizzate. I registri precedenti non hanno le ferme.
    static vociDelRegistro(meta) {
        let sincronizzate = (meta && meta.fileSynced) ? meta.fileSynced : [];
        let ferme = (meta && meta.fermeDaPostProdurre) ? meta.fermeDaPostProdurre : [];
        return sincronizzate.concat(ferme.map(f => Object.assign({}, f, { daPostProdurre: true, nonSincronizzata: true })));
    }

    /// TASK-bf5029a5: una riga per nome, come prima; fra una sincronizzata e una ferma con lo stesso nome resta
    /// la sincronizzata, altrimenti l'ultima letta.
    static unisciVociDelRegistro(voci) {
        let perNome = new Map();
        (voci || []).forEach(v => {
            if (v == null) {
                return;
            }
            let presente = perNome.get(v.filename);
            if (presente != null && presente.nonSincronizzata !== true && v.nonSincronizzata === true) {
                return;
            }
            perNome.set(v.filename, v);
        });
        return [...perNome.values()];
    }

    /// TASK-bf5029a5: la scritta dello stato di una riga del registro.
    static etichettaVoceDelRegistro(voce, statoInTesto) {
        if (voce && voce.daPostProdurre) {
            return voce.nonSincronizzata ? "Da post produrre (non sincronizzata)" : "Da post produrre";
        }
        return statoInTesto ? statoInTesto(voce ? voce.stato : null) : "";
    }

    /// TASK-c0dd1af9: i campi di una foto della scansione che servono ad AnteprimaSync e ConsolidaSelezione.
    /// Vanno in JSON, e un null o un testo su un campo numerico farebbe scartare al server l'elenco intero:
    /// i numeri mancanti diventano 0, e tipo resta quello della foto del prodotto se manca.
    static campiDellaFoto(f) {
        let numero = (v, predefinito) => (v == null || v === "" || isNaN(Number(v))) ? predefinito : Number(v);
        return {
            filename: f.filename, stato: numero(f.stato, 0), id: numero(f.id, 0), idArticolo: numero(f.idArticolo, 0),
            tipo: numero(f.tipo, 1),
            //TASK-2c8e7046: il server decide se un grezzo invariato lascia in uso la sua post produzione.
            daPostProdurre: f.daPostProdurre === true
        };
    }

    /// TASK-10858197: mostra o nasconde la colonna "Dopo il sync" e ricorda la scelta nel browser. Senza
    /// memoria del browser (anteprima, finestra privata) la colonna si vede.
    static mostraColonnaDopoSync(visibile) {
        SyncFoto.applicaColonnaDopoSync(visibile);
        try {
            localStorage.setItem(SyncFoto.CHIAVE_DOPO_SYNC, visibile ? "1" : "0");
        }
        catch (e) {
            //la scelta vale solo per questa pagina
        }
    }

    static applicaColonnaDopoSync(visibile) {
        $(".colDopoSync").css("display", visibile ? "" : "none");
        $("#btnColonnaDopoSync").text(visibile ? "Nascondi esito dopo il sync" : "Mostra esito dopo il sync");
    }

    static colonnaDopoSyncVisibile() {
        try {
            return localStorage.getItem(SyncFoto.CHIAVE_DOPO_SYNC) !== "0";
        }
        catch (e) {
            return true;
        }
    }

    /// I20-1212: dell'elenco della scansione, per ConsolidaSelezione, le sole foto abbinate a un articolo e i
    /// soli campi che servono, nell'ordine della scansione (lo zip).
    static fileDaConsolidare(files) {
        return (files || [])
            .filter(f => f != null && f.idArticolo > 0)
            .map(f => SyncFoto.campiDellaFoto(f));
    }

    /// I20-1212: lo stato e l'id che il sync di un blocco ha dato a un file, riportati sulla sua riga
    /// dell'elenco della scansione (stessa riga della tabella, idRecView).
    static aggiornaFileDellaScansione(files, item) {
        let rec = (files || []).find(f => f != null && item != null && f.idRecView == item.idRecView);
        if (rec == null) {
            return false;
        }
        rec.stato = item.stato;
        rec.id = item.id;
        return true;
    }

    static messaggioRicercaRegistroNonRiuscita(err) {
        var codice = err ? err.message : undefined;
        if (codice === "not_more_40") {
            return "Si possono cercare al massimo 40 giorni alla volta: restringi l'intervallo di date.";
        }
        if (codice === "a_maggiore_di_da") {
            return "La data finale è precedente a quella iniziale: correggi l'intervallo.";
        }
        if (codice === "Date not valid") {
            return "Indica sia la data di inizio sia quella di fine.";
        }
        console.error("Ricerca nel registro non riuscita", err);
        return "Non è stato possibile cercare nel registro. Riprova più tardi.";
    }

}

//TASK-10858197: dove il browser ricorda se la colonna "Dopo il sync" si vede.
SyncFoto.CHIAVE_DOPO_SYNC = "syncfoto.colonnaDopoSync";

//TASK-f7eb1dd8: gli stati di ogni filtro (1-4); il 5 guarda solo il dpp. Vedi passaFiltroStato.
SyncFoto.STATI_DEL_FILTRO = {
    "1": ["6"],
    "2": ["7", "11"],
    "3": ["8"],
    "4": ["9", "10"]
};

//Pulizia estrazioni: in Node si esporta per i test (tests/istanta-web). Nella pagina module
//non esiste e questa riga non fa nulla.
if (typeof module !== "undefined" && module.exports) {
    module.exports = SyncFoto;
}
