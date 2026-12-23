class Promo {
    /// TASK-c4fdc17b: le chiavi delle colonne del core che non sono campi del dato: l'etichetta la scrive il
    /// server in ogni riga del report (ReportImportazione.KeyEtichetta), la natura dello scatto la calcola qui.
    static KEY_ETICHETTA = "EtichettaTracciato";
    static KEY_NATURA_SCATTO = "NaturaScatto";
    /// I20-1247: i campi forzati per cui la lista porta un altro valore, campo -> valore della lista
    /// (ReportImportazione.KeyForzature).
    static KEY_FORZATURE = "Forzature";
    /// IST-632: la colonna del core con il tipo DIFF della riga (Promo.TIPI_DIFF), se l'agenzia la chiede.
    static KEY_TIPO_DIFF = "TipoDiff";
    /// IST-632: il tipo DIFF per stato della riga del report (1 inalterato, 2 cambiato, 3 nuovo, 4 uscito).
    static TIPI_DIFF = { 1: "Inalterato", 2: "Cambiato", 3: "Nuovo", 4: "Uscito" };
    /// IST-632: le colonne del CSV di ogni campo alterato. Senza un ordine dell'agenzia vanno in fondo.
    static COLONNE_CAMPO_CSV = ["Campo", "Prima", "Dopo", "Forzatura"];


    agenzia;
    addestramento;
    codaProcessi = {};
    intervalCheckStatoAttivita;
    lista_promo_scaricate;
    repordDbCache = [];
    intervalConteggio;

    constructor() {

        this.refresh();

        //Configurazione del contenuto di importazione tracciato
        this.agenzia = new Agenzia();
        this.addestramento = new Addestramento();

        //this.agenzia.getForm_importazioneTracciato(function (result) {

        //    $("#agenziaTracciatoForm").html(result);

        //});

        if (this.agenzia.isAutoRvisioneInImportazioneEnabled != null) {
            if (!this.agenzia.isAutoRvisioneInImportazioneEnabled()) {
                $("#containerOpzioneAutoRevisione").css("display", "none");
                $("#OpzioneAutoRevisione").prop("checked", false);                
            }
        }

        $('#modalImportazioneTracciato').on('show.bs.modal', function (event) {
            var button = $(event.relatedTarget); // bottone che ha aperto la finestra modale
            var parameterVal = button.data('idpromo'); // estrai il valore del parametro
            $('#idPromo').val(parameterVal); // imposta il valore del parametro nella finestra modale

            $('#cmbLabels').append("<option value=\"-1\">Attendere...</option>");

            console.log("labels get...");
            //Devo riempire la tendina delle importazioni in base alla promo indicata
            let rndVersion = Math.floor(Math.random() * 999999);
            $.getJSON('external_source/SourceLabels.json?v=1.' + rndVersion, function (data) {
                console.log(data);
                $('#cmbLabels').empty();
                $('#cmbLabels').append("<option value=\"\">Nessuna etichetta</option>");
                data.source.forEach(i => {
                    $('#cmbLabels').append("<option value=\"" + i.Codice + "\">" + i.Nome + "</option>");

                });
            });
            /*
            Call.do("Tracciati", "getImportazioni/" + parameterVal, "GET", null, null, function (result) {

                console.log(result);
                $('#cmbImportazione').empty();
                $('#cmbImportazione').append("<option value=\"-1\">Nuova</option>");
                result.forEach(i => {
                    $('#cmbImportazione').append("<option value=\""+i.id+"\">"+i.nomeFile+"</option>");

                });


            });
            */
        });

        /*
        setInterval(function (sender) {

            sender.checkStatoAttivita();

        }, 3000, this);*/
    }

    refresh() {
        let me = this;        
        let _container = $("#promoList");
        _container.html("");

        Call.do("Tracciati", "getPromoAperte", "GET", null, null, function (result) {
            
            let template = $("#promoItem");

            console.log(result);

            //I20-973: le promo appena registrate vanno in cima. Come per i tracciati, il
            //modulo arriva da uno script a parte: se manca, l'elenco resta nell'ordine del
            //server invece di non comparire.
            if (typeof ordinamentoTracciati !== "undefined") {
                result = ordinamentoTracciati.promoDallaPiuRecente(result);
            }

            me.lista_promo_scaricate = result;

            for (let i = 0; i < result.length; i++) {
                let item = result[i];
                let _html = $(template.clone().html());
                console.log(item.nomePromo);

                let _b = _html.find(".accordion-button");

                _html.attr("id", "promo_" + item.id);
                //_b.html("<div style=\"margin-right:10px;\"><img src=\"images/download_json.svg\" style=\"width: 31px;\" onclick=\"promoCtrl.downloadForDataDump("+item.id+")\"></div>" + item.nomePromo + );               
                //_b.html(
                //   "<b>"+item.nomePromo+"</b>"
                //);

                _b.html(
                    "<img src='images/copyIcon.png' class='copyPromo' data-promo='" + item.nomePromo + "' style='cursor:pointer; width:16px; vertical-align:middle; margin-right:5px'>"+
                    "<b>" + item.nomePromo + "</b> "
                );

                _b.find(".copyPromo").on("click", function () {
                    const $img = $(this);
                    const promo = $img.data("promo");

                    navigator.clipboard.writeText(promo)
                        .then(() => {

                            const originalSrc = $img.attr("src");

                            // Cambia immagine
                            $img.attr("src", "images/done.png");

                            // Dopo 1 secondo torna normale
                            setTimeout(() => {
                                $img.attr("src", originalSrc);
                            }, 1000);

                        })
                        .catch(err => {
                            console.error("Errore copia:", err);
                        });
                });

                _b.attr("idpromo", item.id);
                _b.attr("data-bs-target", "#c_" + i);
                _b.attr("aria-controls", "c_" + i);

                _html.find(".accordion-header").attr("id", "h_" + i);
                _html.find(".accordion-collapse").attr("id", "c_" + i);
                _html.find(".accordion-collapse").attr("aria-labelledby", "h_" + i);


                let _body = _html.find(".accordion-body");

                _body.append(`<div class='row' style='display:flex;padding:10px;background:#c9cfc8;'><div class='col-10' id="actionButtons" style=\"display:flex;\"><img id="imgButtonRefresh_${item.id}" title="Aggiorna importazioni pending" src="images/refresh.svg" style="width: 31px; margin-right:10px;cursor:pointer;"><img title="Gestisci traccaiti da FidelityPromotion" id="imgButtonFP_${item.id}" guidid="${item.guidID}" src="images/fp.svg" style="width: 31px; margin-right:10px;cursor:pointer;"><img id="btnDownloadJson_${item.id}" title="Scarica dati per dump" src="images/download_json.svg" style="width: 31px; margin-right:10px;cursor:pointer;">`+
                    `<a id="b_revisione_${item.id}" href="Revisore?id_promo=${item.id}" class="link-primary mx-2" style="margin:auto;"><img src="images/revisore.png" style="width:30px;"></a></div><div class='col-2 text-end counterRev'></div></div>`);
                //Controllo se ci sono da fare rivisioni
                //_body.append("<div class=\"row\"><div class=\"col mb-2\"><button type=\"button\" class=\"btn btn-primary\" data-bs-toggle=\"modal\" data-bs-target=\"#modalImportazioneTracciato\" data-idpromo=\"" + item.id + "\">Importa nuovo tracciato</button></div><div class=\"col mb-2\"><input class=\"float-end\" id=\"b_revisione\" type=\"button\" value=\"Revisiona\" ></div></div>");
                _body.append("<div class=\"row\"><div class=\"col mb-2 p-2\" style=\"background-color:#e6f1f1;\"><div class=\"container\" id=\"importazioniPending\"></div></div></div>");
                _body.append("<div class=\"row\" style=\"display:none;mb-1\"><div class=\"col mb-2\"><button type=\"button\" class=\"btn btn-primary\" data-bs-toggle=\"modal\" data-bs-target=\"#modalImportazioneTracciato\" data-idpromo=\"" + item.id + "\">Importa nuovo tracciato</button></div><div class=\"col mb-2\"><div style='cursor:pointer;' class='fas fa-exclamation-triangle float-end' onclick='promoCtrl.impostaBadgeRevisioni($(this).closest(\".accordion-body\").find(\"#b_revisione\"))'></div><button class=\"float-end\" id=\"b_revisione\" type=\"button\">Revisiona</button>" + '<button class="float-end" promo="' + item.id +'" type="button" onclick="promoCtrl.apriRevisioniModal($(this).attr(\'promo\'))"><span class="fas fa-cog"></span></button></div></div>');
                let templateTracciato = $("#tracciatoItem").clone();
                _b.find("#b_revisione").attr("href", "Revisore?id_promo=" + item.id);
                _b.find("#b_revisione").addClass("link-primary mx-2");

                _body.find("#imgButtonFP_" + item.id).on("click", function (event) {
                    event.stopPropagation();
                    let _id = $(this).attr("guidid");
                    promoCtrl.prepareLinkToFP(_id);
                });

                _body.find("#imgButtonRefresh_" + item.id).on("click", function (event) {
                    console.log(event);
                    event.stopPropagation();
                    let _id = $(this).attr("id").replace("imgButtonRefresh_","");
                    promoCtrl.getImportazioniPendingByIdPromo(-1, _id);
                });

                _body.find("#btnDownloadJson_"+item.id).on("click", function (event) {
                    event.stopPropagation();
                    let _id = $(this).attr("id").replace("btnDownloadJson_", "");
                    promoCtrl.downloadForDataDump(_id);
                });

                if (me.agenzia.applicaSchemaDiOrdinamentoTracciati != null) {

                    item.promoTracciatis = me.agenzia.applicaSchemaDiOrdinamentoTracciati(item.promoTracciatis, "sigla");
                }

                //I20-973: i tracciati appena importati vanno in cima. Va dopo l'ordinamento
                //per sigla, ed e' stabile, cosi' la data comanda e la sigla decide fra quelli
                //arrivati con la stessa importazione.
                //Il modulo sta in uno script a parte, caricato dal layout, che e' una view
                //compilata nell'assembly: fra una pubblicazione dei soli file statici e
                //quella dell'applicazione c'e' una finestra in cui questo file e' nuovo e il
                //layout ancora vecchio. Senza questa guardia l'elenco spariva del tutto.
                if (typeof ordinamentoTracciati !== "undefined") {
                    item.promoTracciatis = ordinamentoTracciati.dalPiuRecente(item.promoTracciatis, item.promoImportazionis);
                }

                for (let t = 0; t < item.promoTracciatis.length; t++) {
                    let trItem = item.promoTracciatis[t];
                    let metaTr = JSON.parse(trItem.meta);

                    console.log(trItem);

                    let recHtml = $(templateTracciato.html());
                    recHtml.attr("id_tracciato", trItem.id);

                    //recHtml.find("#labNomeArea").text(metaTr.Area);
                    let ctxDetail = "";
                    if (item.context != null && item.context != "")
                    {
                        try {
                            let ctxObj = JSON.parse(item.context);
                            if (ctxObj.length > 0) {
                                for (let cx = 0; cx < ctxObj.length; cx++) {
                                    let itemCtx = ctxObj[cx];
                                    ctxDetail += itemCtx.nome_field + ": " + itemCtx.user_value + " ";
                                }
                            }

                            if (ctxDetail != "")
                                ctxDetail = "<br><span style=\"font-size:11px; font-weight:bold; background-color:#b5cedf; padding:5px; border-radius:10px;\">" + ctxDetail+"</span>";
                        } catch (e) {
                            //console.error("Errore nel parsing del contesto della promo: " + e.message);
                        }

                    }
                    recHtml.find("#labNomeArea").html(trItem.canale + "/" + trItem.area + ctxDetail);
                    //I20-1119: il contesto del tracciato, per esempio il tema. Una promo puo' avere piu'
                    //tracciati con lo stesso canale e area, e solo il contesto li distingue: sopra c'e'
                    //quello della promo, uguale per tutti.
                    if (typeof ordinamentoTracciati !== "undefined") {
                        const campiTracciato = ordinamentoTracciati.campiDelContesto(trItem.context);
                        if (campiTracciato.length > 0) {
                            recHtml.find("#labNomeArea").append("<br>").append($("<span></span>")
                                .text(campiTracciato.join(", "))
                                .attr("style", "font-size:11px; font-weight:bold; background-color:#b5cedf; padding:5px; border-radius:10px;"));
                        }
                    }
                    
                    recHtml.find("#labNomeEsportazione").text(metaTr.NomeEsportazione);
                    recHtml.find("#aRev").attr("href", "Revisore?id_promo=" + 0 + "&id_tracciati=" + trItem.id);

                    recHtml.find("#btnEsportaCollapse").attr("data-bs-target", "#collapseExport_" + trItem.id);
                    recHtml.find(".collapse").attr("id", "collapseExport_"+trItem.id);
                    _body.append(recHtml);
                    //_body.append("<div class=\"row border bg-light mb-2 p-2\"><div class=\"container\"><div class=\"row\"><div class=\"col-8\">" + metaTr.Area + "</div><div class=\"col-2\"><input type=\"button\" class=\"btn btn-primary\" value=\"Esporta\"></div><div class=\"col\"><a href=\"Revisore?id_importazione=" + trItem .idImportazione + "\" class=\"link-primary\"><img src=\"images/revisore.png\" style=\"width:30px;\"></a></div><div class=\"col\"><a href=\"Menabo?id_tracciato=" + trItem.id +"\" class=\"link-primary\"><img src=\"images/menabo.png\" style=\"width:30px;\"></a></div></div><div class=\"col\"><p style=\"font-size:10px;\">" + metaTr.NomeEsportazione + "</p></div></div></div>");
                }

                _container.append(_html);

                //_html.find(".accordion-body").append();
                _b.find("#b_revisione").on("click", function (e) {
                    window.location = "Revisore?id_promo=" + item.id;

                });

                //Mi aggancio all'evento di apertura pannello per conteggiare lo stato delle revisioni
                $(".accordion").on('shown.bs.collapse', (e) => {
                   
                    console.log('Aperto!', $(e.target).parent().attr("id"));

                    let _idPromo = $(e.target).parent().attr("id").replace("promo_", "");

                    //Ripulisco l'area e metto spinner
                    let _badgeArea = $(e.target).find(".counterRev");
                    _badgeArea.empty();
                    _badgeArea.append(
                        `<div class="spinner-border text-danger" role="status">
                        <span class="visually-hidden">Loading...</span>
                        </div>`
                    );

                    let me = promoCtrl;

                    if (me.intervalConteggio != null)
                        clearInterval(me.intervalConteggio);

                    me.intervalConteggio = setInterval(function () {
                        //Revisore/getConteggio
                        clearInterval(me.intervalConteggio);
                        Call.do("Revisore", "getConteggio", "POST", { idPromo: _idPromo }, null, function (result) {

                            //console.log(result);

                            let _globalCount = result.globalCount;
                            let _countTracciati = result.countTracciati;

                            if (_globalCount.length > 1) {
                                let _tot = _globalCount[0];
                                let _totSottogruppi = _globalCount[1];

                                _badgeArea.empty();
                                //Scrivo i risultati
                                _badgeArea.append(
                                    `<span class="badge bg-danger" style="border: 2px solid #392929;" title="Conteggio singoli/gruppi">${(_tot)}</span><span class="badge bg-warning text-dark ms-2" style="border: 2px solid #392929;" title="Conteggio sottogruppi">${_totSottogruppi}</span>`
                                );

                            }

                            console.log("riport count per ogni singolo");
                            $(e.target).find(".record_tracciato").each(function () {
                                let id_tracciato = $(this).attr("id_tracciato");
                                let countForTracciato = _countTracciati[id_tracciato];
                                console.log(id_tracciato + " -> " + countForTracciato);
                                $(this).find("#counter_tracciato").empty();
                                $(this).find("#counter_tracciato").append(
                                    `<span class="badge bg-danger" style="border: 2px solid #392929;" title="Conteggio singoli/gruppi">${(countForTracciato[0])}</span><span class="badge bg-warning text-dark ms-2" style="border: 2px solid #392929;" title="Conteggio sottogruppi">${countForTracciato[1]}</span>`
                                );
                            });



                            
                            
                        });
                    }, 300);
                });
            }
            //me.impostaBadgeRevisioni()

            document.querySelectorAll('.inner-btn').forEach(btn => {
                btn.addEventListener('click', function (event) {
                    event.stopPropagation(); // Impedisce la propagazione al bottone dell'accordion
                    console.log("Pulsante interno cliccato");
                    // Esegui l'azione desiderata qui
                });
            });

            me.getImportazioniPending(0);
        });
    }

    getImportazioniPending(indice) {
        if (indice >= this.lista_promo_scaricate.length)
            return;

        let promo = this.lista_promo_scaricate[indice];
        this.getImportazioniPendingByIdPromo(indice, promo.id);
        
    }

    getImportazioniPendingByIdPromo(indice, id) {


        let promoEl = $("#promo_" + id);
        let me = this;

        Call.do("Tracciati", "getImportazioniPending/" + id, "GET", null, null, function (result) {

            promoEl.find("#importazioniPending").empty();

            for (let r = 0; r < result.length; r++) {

                let rec = result[r];
                if (r > 0)
                    promoEl.find("#importazioniPending").append("<hr>");

                promoEl.find("#importazioniPending").append("<div class=\"row mb-2\" id=\"attivita_" + rec.id + "\"><div class=\"col-2\" style=\"width: 97px;\"><button class=\"btn btn-danger btnAttivitaImport\" id=\"btnAttivitaImport\" id_attivita=\"" + rec.id + "\" id_promo=\"" + rec.idPromo + "\">Importa</button></div><div class=\"col-2\"><select class=\"form-select tipo_azione\" id=\"tipo_azione\">" + Promo.htmlOpzioniImportazione(me.opzioniImportazioneEscluse()) + "</select></div><div class=\"col-7\" id=\"file_attivita\" style=\"display:flex;\"><h6><span class=\"badge bg-secondary me-2\">"+rec.label+"</span></h6>" + rec.titolo + "</div><div class=\"col-1\" style=\"text-align:right;\"><img id=\"imgGarbage_"+rec.id+"\" src=\"images/garbage_ico.png\" style=\"width:30px;cursor:pointer;\"></div>");// </div></div><div class=\"col-12\"><div class=\"progress mt-2\" id=\"progress_"+rec.id+"\" style=\"display:none;\"><div class=\"progress-bar progress-bar-striped progress-bar-animated progressBar\" id_attivita=\""+ rec.id +"\" role=\"progressbar\" aria-valuenow=\"0\" aria-valuemin=\"0\" aria-valuemax=\"100\" style=\"width:0%; height:20px;\"></div></div></div>");
                promoEl.find("#importazioniPending").append(
                    '<div class="row mt-4 progressBar" id_attivita="' + rec.id + '" id="progress_' + rec.id + '" style="display:none;">' +
                    '<div class= "container">' +
                    '<div class="row">' +
                    '<div class="col mb-2">' +
                    '<div class="progress">' +
                    '<div class="progress-bar progress-bar-striped progress-bar-animated progressBar" id="progressbar" role="progressbar" style="width:0%;"></div>' +
                    '</div>' +
                    '</div>' +
                    '</div>' +
                    '<div class="row">' +
                    '<div class="col text-center text-secondary">' +
                    '<p class="progressMsg" id="progressMsg"></p>' +
                    '</div>' +
                    '</div>' +
                    '</div>' +
                    '</div>'
                );

                //TASK-f434bd2f: importazione ferma per codici doppi: "Importa" mostra prima l'avviso.
                if (rec.codiciDoppi) {
                    Promo.segnaCodiciDoppi($("#attivita_" + rec.id));
                }

                promoEl.find(".btnAttivitaImport").on("click", function () {
                    promoCtrl.eseguiAttivitaPending($(this).attr("id_attivita"), $(this));
                });

                promoEl.find("#imgGarbage_" + rec.id).on("click", function()
                {
                    if(confirm('Sicuro di voler scartare?'))
                    {
                        let _id = $(this).attr("id").replace("imgGarbage_","");
                        promoCtrl.scartaAttivitaPending(_id);
                    }
                });

            }

            if (result.length <= 0) {
                promoEl.find("#importazioniPending").closest(".row").css("display", "none");
            }
            else {
                promoEl.find("#importazioniPending").closest(".row").css("display", "block");
                promoEl.find("#importazioniPending").closest(".row").css("display", "block");
                if (result.length > 1) {
                    //Import multiplo
                    let accBody = promoEl.find(".accordion-body");
                    let b = $(`<button class="btn btn-danger btn-sm ms-3">Importa tutti</button>`);
                    let _divMassivo = $("<div style=\"display:flex;margin-left:10px;background-color: #949d93;padding: 8px;border-radius: 12px;\"></div>");
                    //TASK-c4fdc17b: le stesse opzioni della riga, meno quelle che l'agenzia esclude.
                    _divMassivo.append($(`<select class="form-select tipo_azione" id="tipo_azione" style="width:180px;">
                    ${Promo.htmlOpzioniImportazione(me.opzioniImportazioneEscluse())}
                    </select>`));

                    _divMassivo.append(b);
                    accBody.find("#actionButtons").append(_divMassivo);
                    b.on("click", function () {
                        if (confirm('ATTENZIONE, questa operazione importa il dato di tutti i tracciati in attesa di questa prmo ed è irreversibile.Sicuro di voler procedere?'))
                        {
                            

                            //Prenod il valore di .tipo_azione del primo record
                            let _valMassivo = accBody.find("#actionButtons").find(".tipo_azione").val();
                            promoEl.find("#importazioniPending").find(".tipo_azione").val(_valMassivo);
                            promoEl.find("#importazioniPending").find(".tipo_azione").attr("disabled", true);
                            accBody.find("#actionButtons").find(".tipo_azione").attr("disabled", true);

                            $(this).attr("disabled", true);
                            promoEl.find(".btnAttivitaImport").css("display", "none");

                            showLoading();

                            //Il pulsante di import singolo deve sparire definitivamente

                            let _persistenzaMassiva = "false"
                            let _reportMassivo = "false";
                            if (_valMassivo == 1) {
                                _persistenzaMassiva = "true";
                            }                            
                            else if (_valMassivo == 3) {
                                _persistenzaMassiva = "true";
                                _reportMassivo = "true";
                            }
                            else if (_valMassivo == 2) {
                                _reportMassivo = "true";
                            }

                            console.log("attivita/confermaAttivitaDellaPromoByUtente/" + id + "/" + _persistenzaMassiva + "/" + _reportMassivo);


                            Call.do("api", "attivita/confermaAttivitaDellaPromoByUtente/" + id + "/" + _persistenzaMassiva + "/" + _reportMassivo, "GET", null, this, function (result, sender) {
                                if (result.boolEsito) {
                                    let arrAtt = result.esito.split(",");
                                    for (let id_attivita of arrAtt) {
                                        $("#progress_" + id_attivita).css("display", "block");
                                        //TASK-c4fdc17b: con la scelta fatta: prima valeva sempre "Salva e fai report", e dopo un
                                        //"Salva" massivo compariva "Leggi report" su un report che non c'era.
                                        me.codaProcessi["act_" + id_attivita] = { id_attivita, persistent: _persistenzaMassiva == "true", askReport: _reportMassivo == "true", idPromo: id };
                                        taskManager.Add(id_attivita);
                                    }
                                }
                                else {
                                    console.error("Errore: " + result.error);
                                }

                                hideLoading();

                            });
                        }
                    });


                }
            }


            if (indice>=0)
                me.getImportazioniPending(indice + 1);

        });
    }

    crea()
    {
        let obj = { NomePromo: $("#PromoName").val(), ValiditaDal: $("#data_inizio_validita").val(), ValiditaAl: $("#data_fine_validita").val(), DataScadenza: $("#data_scadenza").val() };
        showLoading();
        Call.do("Tracciati", "creaPromo", "PUT", obj, this, function (result, senderOwn) {
            console.log(result);

            hideLoading();
            if (result.esito) {
                senderOwn.refresh();
            }

        });
    }


    async importaTracciato()
    {
        $("#modalImportazioneTracciato").find("input").each(function () {
            $(this).attr("disabled", true);
        });

        $("#modalImportazioneTracciato").find("select").each(function () {
            $(this).attr("disabled", true);
        });

        $("#row_progress").css("display", "block");

        var obj = {};
        obj.files = [];
        obj.filenames = [];

        let obj2 = null;

        var _input_files = $("#modalImportazioneTracciato").find("input[type=file]");
        for (let i_f = 0; i_f < _input_files.length; i_f++)
        {
            var files = document.querySelector('[name=FileTracciato]').files;


            for (let i_fItem = 0; i_fItem < files.length; i_fItem++)
            { 
                const base64 = await convertBase64(files[i_fItem]);
                //obj.files.push(base64);
                obj.files.push(files[i_fItem]);
                //obj.filenames.push(files[0].name);

            }

        }

        /*if (obj.files.length <= 0) {
            alert("Nessun file selezionato!");
            return;
        }*/

        //ATTENZIONE, il tipo tracciato è stato erroneamente messo tra gli optional custom agenzia
        //in realtà ai fini del progetto, questo dato è mandatario quanto l'addestramento
        //Andrà spostato di nuovo da agenzia.js alla pagina statica di Tracciato
        //obj.cmbTipoTracciato = $("#cmbTipoTracciato").val();
        obj.cmbAddestramento = $("#cmbAddestramenti").val();
        obj.idImportazione = $("#cmbImportazione").val();
        obj.idPromo = $("#idPromo").val();
        obj.fields = {};

        if (obj.cmbAddestramento == "0")
        {
            alert("Selezionare schema");
            return;
        }

        var _input_fields = $("#modalImportazioneTracciato").find("input:not([type=file]), select");

        let fd = new FormData();
        //fd.append("cmbTipoTracciato", obj.cmbTipoTracciato);
        //fd.append("cmbAddestramenti", obj.cmbAddestramento);

        let fields = "";
        for (let i_fd = 0; i_fd < _input_fields.length; i_fd++) {

            let _field = $(_input_fields[i_fd]);
            //console.log(_field[0].className);
            fields += _field.attr("id") + "=";

            if (_field[0].className != "form-check-input") {
                obj.fields[_field.attr("id")] = _field.val();
                fields += _field.val();
            }
            else {
                obj.fields[_field.attr("id")] = _field.is(":checked");
                fields += _field.is(":checked");
            }

            fields += "&";
        }

        console.log(fields);


        /*
        let fd2 = new FormData();
        fd2.append("content", obj.files[0]);
        fd2.append("Nome", "Ciao");
        fd2.append("Titolo", "Ciao2");
        fd2.append("fields", fields);



        Call.doWithUpload("Tracciati", "Upload2", "POST", fd2, this, function (result, sender) {

        });*/

        fd = new FormData();
        fd.append("file", obj.files[0]);
        fd.append("requestForms", fields);
        
        Call.doWithUpload("Tracciati", "Upload", "POST", fd, this, function (result, sender) {

            console.log(result);
            //Metto in coda ai processi di check stato l'attività creata
            if (result.attivita != null) {

                $("#row_progress").attr("id_attivita", result.attivita.id);
                taskManager.Add(result.attivita.id);

                $("#row_progress").css("display", "block");
                $("#statoMsg").text("Caricamento in corso");
                $("#progressbar").css("style", "0%");
            }
            //codaProcessi
        });
        
    }

    async eseguiAttivitaPending(id_attivita, senderButton, ignoraDoppioni = false)
    {

        //showLoading();

        let persistent = false;
        let askReport = false;
        let cmb = senderButton.closest(".row").find("#tipo_azione");
        if (cmb.val() == 1) {
            persistent= true;
        }
        if (cmb.val() == 2) {
            askReport = true;
        }
        if (cmb.val() == 3) {
            askReport = true;
            persistent = true;
        }

        //TASK-f434bd2f: un'importazione ferma per codici doppi riparte solo dopo l'avviso, con "Continua".
        if (!ignoraDoppioni && senderButton.attr("codici_doppi") == "1") {
            this.mostraAvvisoCodiciDoppi(id_attivita);
            return;
        }

        Call.do("api", Promo.indirizzoConferma(id_attivita, persistent, askReport, ignoraDoppioni), "GET", null, this, function (result, sender) {
            if (result.esito) {
                senderButton.attr("disabled", true);
                $("#progress_" + id_attivita).css("display", "block");
                sender.codaProcessi["act_" + id_attivita] = { id_attivita, persistent: persistent, askReport: askReport, idPromo: senderButton.attr("id_promo") };
                taskManager.Add(id_attivita);
            }
            else {
                console.error("Errore: " + result.error);
            }

            hideLoading();
          
        });
        //attivita / confermaAttivitaByUtente / { id }


    }

    async eseguiImportazioniPendingDellaPromo(id_promo)
    {

        Call.do("api", "attivita/confermaAttivitaByUtente/" + id_attivita + "/" + persistent + "/" + askReport, "GET", null, this, function (result, sender) {
            if (result.esito) {
                senderButton.attr("disabled", true);
                $("#progress_" + id_attivita).css("display", "block");
                sender.codaProcessi["act_" + id_attivita] = { id_attivita, persistent: persistent, askReport: askReport };
                taskManager.Add(id_attivita);
            }
            else {
                console.error("Errore: " + result.error);
            }

            hideLoading();

        });
    }

    async scartaAttivitaPending(id_attivita)
    {
        let rowParent = $("#attivita_" + id_attivita);
        showLoading();
        Call.do("api", "attivita/scartaAttivitaByUtente/" + id_attivita, "GET", null, this, function (result, sender) {
            if (result.esito) {
                $("#attivita_" + id_attivita).remove();
                $("#progress_" + id_attivita).remove();
                delete sender.codaProcessi["act_" + id_attivita];
            }
            else {
                console.error("Errore: " + result.error);
            }

            hideLoading();
        });
    }

    /// TASK-c4fdc17b: le opzioni d'importazione che l'agenzia esclude (Edro21: "Salva").
    opzioniImportazioneEscluse() {
        return this.agenzia != null && this.agenzia.getOpzioniImportazioneEscluse != null ? this.agenzia.getOpzioniImportazioneEscluse() : [];
    }

    /// TASK-c4fdc17b: haReport dice se l'importazione ha lasciato un report da leggere (attivita/getStato).
    onAttivitaChageStatus(id_attivita, stato, haReport) {

        //TASK-f434bd2f: l'importazione si e' fermata prima di salvare per codici doppi nella lista.
        if (stato == 8) {
            let rowParent = $("#attivita_" + id_attivita);
            delete this.codaProcessi["act_" + id_attivita];
            rowParent.parent().find(".progressBar").each(function () {
                if ($(this).attr("id_attivita") == id_attivita)
                    $(this).css("display", "none");
            });
            Promo.segnaCodiciDoppi(rowParent);
            rowParent.find("#btnAttivitaImport").prop("disabled", false);
            hideLoading();
            this.mostraAvvisoCodiciDoppi(id_attivita);
            return;
        }
        
        if (stato == 6 || stato == 7 || stato == 9) {
            //Refresh pagina

            //setTimeout(function () { window.location = "Tracciati"; }, 2000);
            let details = this.codaProcessi["act_" + id_attivita];
            let rowParent = $("#attivita_" + id_attivita);
            //TASK-c4fdc17b: senza report (prima versione dell'etichetta) finisce come un "Salva".
            let esito = Promo.esitoFineImportazione(details, stato, haReport);

            if (esito.leggiReport) {
                //Mostrare Vedi report al posto della tendina               
                rowParent.find("#btnReport").remove();
                rowParent.find("#file_attivita").prepend("<input id=\"btnReport\" type=\"button\" class=\"btn btn-primary me-2 btnReport\" id_attivita=\"" + id_attivita + "\" id_promo=\"" + details.idPromo+"\" value=\"Leggi report\">");

                rowParent.find("#btnReport").on("click", function () {
                    promoCtrl.consultaReport($(this).attr("id_attivita"), $(this).attr("id_promo"));
                });

            }

            if (stato == 7) {
                rowParent.find("#btnErrorReport").remove();
                rowParent.find("#file_attivita").prepend("<input id=\"btnErrorReport\" type=\"button\" class=\"btn btn-danger me-2 btnErrorReport\" value=\"Leggi errori\" id_attivita=\"" + id_attivita +"\">");

                rowParent.find("#btnErrorReport").on("click", function () {
                    promoCtrl.consultaErrorReport($(this).attr("id_attivita"));
                });

            }

            delete this.codaProcessi["act_" + id_attivita];

            if (details!=null && !details.persistent) {

                rowParent.find("#btnAttivitaImport").prop("disabled", false);
            }
            


            //Controllo se ci sono attività pending
            if (Object.keys(this.codaProcessi).length == 0) {

                let countBtnErrorInPag = $(".btnErrorReport").length;
                let countBtnReportInPag = $(".btnReport").length;

                //Posso fare refresh della pagina solo se non ci sono report o errori da leggere
                if (countBtnErrorInPag <= 0 && countBtnReportInPag <= 0) {
                    setTimeout(function () { window.location = "Tracciati"; }, 1000);
                }
            }
            else {
                if (esito.chiudiRiga) {
                    //Toglo la riga dell'attività in quanto l'importazione è terminata con successo e l'operatore non aveva chiesto il report
                    rowParent.parent().remove();
                }
            }

            

            rowParent.parent().find(".progressBar").each(function () {
                if ($(this).attr("id_attivita") == id_attivita)
                    $(this).css("display", "none");
            })
                

            hideLoading();

            //console.log("FINE");
        }
    }

    /// TASK-f434bd2f: l'avviso bloccante dei codici doppi di un'importazione ferma. "Annulla" (consigliato)
    /// scarta l'importazione; "Continua" la rilancia con la modalita' scelta nella riga e ignoraDoppioni.
    mostraAvvisoCodiciDoppi(id_attivita) {
        let me = this;
        Call.do("Tracciati", "codiciDoppiAttivita/" + id_attivita, "GET", null, this, function (codici) {
            if (!Array.isArray(codici) || codici.length == 0) {
                //Non e' (piu') ferma per codici doppi: si importa come sempre.
                let bottone = $("#attivita_" + id_attivita).find("#btnAttivitaImport");
                bottone.attr("codici_doppi", "0");
                me.eseguiAttivitaPending(id_attivita, bottone, true);
                return;
            }
            let modal = $("#AvvisoCodiciDoppi");
            modal.find(".modal-body").html(Promo.testoAvvisoCodiciDoppi(codici));
            modal.find("#btnAnnullaCodiciDoppi").off("click").on("click", function () {
                modal.modal("hide");
                me.scartaAttivitaPending(id_attivita);
            });
            modal.find("#btnContinuaCodiciDoppi").off("click").on("click", function () {
                modal.modal("hide");
                let riga = $("#attivita_" + id_attivita);
                riga.find("#badgeCodiciDoppi").remove();
                riga.find("#btnAttivitaImport").attr("codici_doppi", "0");
                me.eseguiAttivitaPending(id_attivita, riga.find("#btnAttivitaImport"), true);
            });
            modal.modal("show");
        }, function (err) {
            console.error("Codici doppi dell'attivita' non letti", err);
        });
    }

    /// TASK-f434bd2f: la riga di un'importazione ferma per codici doppi: segno rosso e "Importa" che passa
    /// dall'avviso.
    static segnaCodiciDoppi(riga) {
        riga.find("#btnAttivitaImport").attr("codici_doppi", "1");
        riga.find("#badgeCodiciDoppi").remove();
        riga.find("#file_attivita").prepend("<span id=\"badgeCodiciDoppi\" class=\"badge bg-danger me-2 align-self-center\">Codici doppi</span>");
    }

    static indirizzoConferma(id_attivita, persistent, askReport, ignoraDoppioni) {
        return "attivita/confermaAttivitaByUtente/" + id_attivita + "/" + persistent + "/" + askReport + (ignoraDoppioni ? "?ignoraDoppioni=true" : "");
    }

    /// TASK-f434bd2f: il testo dell'avviso: i codici doppi raggruppati per etichetta, canale e area.
    static testoAvvisoCodiciDoppi(codici) {
        let gruppi = [];
        (codici || []).forEach(c => {
            let gruppo = gruppi.find(g => g.label == c.label && g.canale == c.canale && g.area == c.area);
            if (gruppo == null) {
                gruppo = { label: c.label, canale: c.canale, area: c.area, codici: [] };
                gruppi.push(gruppo);
            }
            gruppo.codici.push(c.codice);
        });
        let righe = gruppi.map(g => "<li>I prodotti <strong>" + g.codici.map(Promo.html).join(", ") + "</strong> appaiono più volte in lista con etichetta <strong>"
            + Promo.html(g.label) + "</strong>, canale <strong>" + Promo.html(g.canale) + "</strong> e area <strong>" + Promo.html(g.area) + "</strong>.</li>");
        return "<p class=\"text-danger fw-bold\">La lista è sbagliata.</p><ul>" + righe.join("") + "</ul>"
            + "<p>Vuoi annullare l'importazione e correggere la lista, oppure procedere lo stesso?</p>";
    }

    static html(testo) {
        return String(testo == null ? "" : testo).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    /// TASK-110bdfa0: le colonne del core del report dell'importazione, ognuna con il nome del suo campo nel
    /// dato e il titolo. L'agenzia ne esclude alcune per nome (getColonneCoreEscluseReport): Coop toglie le
    /// Alterazioni. Il resto del report non cambia: stato, colori e conteggi si calcolano come sempre.
    /// TASK-c4fdc17b: anche l'etichetta del tracciato con cui la lista e' stata caricata e, se l'agenzia la
    /// chiede (getNaturaScattoNelReport, Edro21), la natura dello scatto: di gruppo o singolo.
    /// IST-632: e, se l'agenzia la chiede (getImpostazioniReport().tipoDiff, Edro21), il tipo DIFF della riga.
    static colonneCoreDelReport(escluse, conNaturaScatto = false, conTipoDiff = false) {
        let fuori = Array.isArray(escluse) ? escluse : [];
        let colonne = [
            { nome: "AC", titolo: "Area/canale" },
            { nome: "Referenza.Codice", titolo: "Codice" },
            { nome: "Alterazioni", titolo: "Alterazioni" },
            { nome: Promo.KEY_ETICHETTA, titolo: "Etichetta" }
        ];
        if (conNaturaScatto) {
            colonne.push({ nome: Promo.KEY_NATURA_SCATTO, titolo: "Scatto" });
        }
        if (conTipoDiff) {
            colonne.push({ nome: Promo.KEY_TIPO_DIFF, titolo: "Tipo DIFF" });
        }
        return colonne.filter(c => fuori.indexOf(c.nome) < 0);
    }

    /// IST-632: le scelte dell'agenzia sul report dell'importazione (getImpostazioniReport del suo agenzia.js),
    /// con i valori di prima per quelle che non dichiara:
    /// - tipoDiff: la colonna del tipo DIFF (Cambiato, Nuovo, Uscito, Inalterato);
    /// - ordineColonne e ordineCsv: l'ordine delle colonne nella pagina e nel CSV, per nome del campo, colonne
    ///   del core comprese (e nel CSV Campo, Prima, Dopo e Forzatura); quelle non nominate vanno dopo;
    /// - csvSoloDiffDaTutti: il CSV si scarica solo dalla vista "Tutti" e ha tutte le cambiate, nuove e
    ///   uscite, senza le inalterate e senza guardare filtri e ricerca;
    /// - nomeCsvDiff: il file si chiama lavorazione_etichetta_DIFF_<precedente>con<attuale>.
    static impostazioniDelReport(agenzia) {
        let date = agenzia != null && typeof agenzia.getImpostazioniReport === "function" ? agenzia.getImpostazioniReport() : null;
        date = date || {};
        return {
            tipoDiff: date.tipoDiff === true,
            ordineColonne: Array.isArray(date.ordineColonne) ? date.ordineColonne : [],
            ordineCsv: Array.isArray(date.ordineCsv) ? date.ordineCsv : [],
            csvSoloDiffDaTutti: date.csvSoloDiffDaTutti === true,
            nomeCsvDiff: date.nomeCsvDiff === true
        };
    }

    /// IST-632: le colonne nell'ordine dato, per nome; quelle non nominate dopo, nell'ordine che avevano.
    static ordinaColonne(colonne, ordine) {
        let lista = colonne || [];
        if (!Array.isArray(ordine) || ordine.length == 0) {
            return lista.slice();
        }
        let posto = c => {
            let i = ordine.indexOf(c.nome);
            return i < 0 ? ordine.length : i;
        };
        return lista.map((c, i) => ({ c: c, i: i })).sort((a, b) => posto(a.c) - posto(b.c) || a.i - b.i).map(x => x.c);
    }

    /// IST-632: le colonne della pagina del report, quelle del core e quelle del cliente (cliente: true, con il
    /// nome del campo come titolo), nell'ordine dell'agenzia.
    static colonneDelReport(colonneCore, colonneCliente, ordine) {
        let colonne = (colonneCore || []).map(c => ({ nome: c.nome, titolo: c.titolo, cliente: false }))
            .concat((colonneCliente || []).map(col => ({ nome: col, titolo: col, cliente: true })));
        return Promo.ordinaColonne(colonne, ordine);
    }

    /// TASK-110bdfa0: la cella di una colonna del core per una riga del report. Le alterazioni sono l'elenco
    /// dei campi cambiati, uno per riga. TASK-c4fdc17b: il testo viene da righeDelReport.
    /// I20-1247: dopo le alterazioni, i campi forzati di cui la lista porta un altro valore, con "(forzato)".
    static cellaCoreDelReport(colonna, item, campiAlterati, campiForzati) {
        if (colonna.nome == "Alterazioni") {
            let voci = (campiAlterati || []).concat(Promo.vociForzate(campiForzati));
            return `<td>${voci.map(Promo.html).join("<br>")}</td>`;
        }
        return `<td>${Promo.html(item[colonna.nome] ?? "")}</td>`;
    }

    /// I20-1247: il testo del tooltip di una cella del report il cui campo e' forzato e la lista porta un
    /// altro valore; null se non lo e'.
    static forzaturaDellaCella(item, campo) {
        let forzature = item ? item[Promo.KEY_FORZATURE] : null;
        if (!forzature || !Object.prototype.hasOwnProperty.call(forzature, campo)) {
            return null;
        }
        return `Forzato: resta ${item[campo] ?? ""}, la lista porta ${forzature[campo] ?? ""}`;
    }

    /// I20-1247: come si leggono i campi forzati fra le alterazioni del report.
    static vociForzate(campiForzati) {
        return (campiForzati || []).map(c => c + " (forzato)");
    }

    /// TASK-c4fdc17b: la natura dello scatto di ogni riga del report: "Gruppo" quando il suo codice gruppo e'
    /// di piu' referenze dello stesso area/canale, o non e' il suo codice; altrimenti "Singolo".
    static naturaDelloScatto(items) {
        let gruppo = item => String(item["Scatto.CodiceGruppo"] ?? item["Referenza.Codice"] ?? "");
        let conteggi = {};
        (items || []).forEach(item => {
            let chiave = (item.AC ?? "") + "|" + gruppo(item);
            conteggi[chiave] = (conteggi[chiave] || 0) + 1;
        });
        return (items || []).map(item => {
            let chiave = (item.AC ?? "") + "|" + gruppo(item);
            return conteggi[chiave] > 1 || gruppo(item) != String(item["Referenza.Codice"] ?? "") ? "Gruppo" : "Singolo";
        });
    }

    /// TASK-c4fdc17b: le righe del report dai dati di Report.json: stato (1 inalterato, 2 cambiato, 3 nuovo,
    /// 4 uscito), campi alterati e il testo di ogni colonna, del core e del cliente, su cui lavorano filtri e CSV.
    static righeDelReport(items, colonneCore, colonneCliente) {
        let nature = Promo.naturaDelloScatto(items);
        return (items || []).map((item, indice) => {
            let stato = 1;
            if (item.versione === 1) {
                stato = 3;
            } else if (item.versione === -1) {
                stato = 4;
            }
            let alterazione = item.Alterazioni;
            let alterate = alterazione ? Object.keys(alterazione) : [];
            //I20-1247: i campi forzati che la lista avrebbe cambiato. Il dato non cambia, ma la riga conta
            //fra le cambiate perche' l'operatore la veda.
            let forzate = item[Promo.KEY_FORZATURE] ? Object.keys(item[Promo.KEY_FORZATURE]) : [];
            if (alterate.length > 0 || forzate.length > 0) {
                stato = 2;
            }
            let valori = {};
            (colonneCore || []).forEach(c => {
                valori[c.nome] = c.nome == "Alterazioni" ? alterate.concat(Promo.vociForzate(forzate)).join(", ")
                    : c.nome == Promo.KEY_NATURA_SCATTO ? nature[indice]
                    : c.nome == Promo.KEY_TIPO_DIFF ? Promo.TIPI_DIFF[stato]
                    : String(item[c.nome] ?? "");
            });
            (colonneCliente || []).forEach(col => {
                valori[col] = String(item[col] ?? "");
            });
            return {
                indice: indice,
                stato: stato,
                codice: String(item["Referenza.Codice"] ?? ""),
                ac: String(item.AC ?? ""),
                alterate: alterate,
                forzate: forzate,
                valori: valori,
                item: item
            };
        });
    }

    /// TASK-c4fdc17b: se la riga si vede con i filtri del report, che valgono tutti insieme: lo stato (null:
    /// tutti), la ricerca su codice e area/canale, e per ogni colonna i valori scelti (assente: tutti).
    static rigaVisibile(riga, filtri) {
        if (filtri == null) {
            return true;
        }
        if (filtri.stato != null && String(riga.stato) != String(filtri.stato)) {
            return false;
        }
        let testo = String(filtri.testo || "").toLowerCase();
        if (testo != "" && !(riga.codice + " " + riga.ac).toLowerCase().includes(testo)) {
            return false;
        }
        let colonne = filtri.colonne || {};
        return Object.keys(colonne).every(col => !Array.isArray(colonne[col]) || colonne[col].indexOf(riga.valori[col] ?? "") >= 0);
    }

    /// TASK-c4fdc17b: i valori presenti in una colonna, una volta ciascuno, in ordine.
    static valoriDellaColonna(righe, colonna) {
        return [...new Set((righe || []).map(r => r.valori[colonna] ?? ""))].sort((a, b) => a.localeCompare(b, "it", { numeric: true }));
    }

    /// TASK-c4fdc17b: il CSV delle righe: le colonne del report (meno Alterazioni) e, per ogni campo alterato,
    /// una riga con il campo, il valore precedente e quello attuale; una riga sola senza alterazioni.
    /// Separatore ; come lo vuole Excel in italiano. I20-1247: per un campo forzato Prima e' il valore che
    /// resta, Dopo quello della lista non applicato, e la colonna Forzatura dice "trattenuta".
    /// IST-632: le colonne seguono l'ordine dell'agenzia (ordineCsv), che puo' mettere Campo, Prima, Dopo e
    /// Forzatura fra le altre; senza ordine stanno in fondo, come prima.
    static csvDelReport(righe, colonneCore, colonneCliente, ordine) {
        let cella = v => {
            let testo = String(v ?? "");
            return /[;"\r\n]/.test(testo) ? "\"" + testo.replace(/"/g, "\"\"") + "\"" : testo;
        };
        let colonne = Promo.ordinaColonne((colonneCore || []).filter(c => c.nome != "Alterazioni").map(c => ({ nome: c.nome, titolo: c.titolo }))
            .concat((colonneCliente || []).map(col => ({ nome: col, titolo: col })))
            .concat(Promo.COLONNE_CAMPO_CSV.map(c => ({ nome: c, titolo: c, campo: true }))), ordine);
        let linee = [colonne.map(c => c.titolo).map(cella).join(";")];
        (righe || []).forEach(riga => {
            let linea = (campo, prima, dopo, forzatura) => {
                let celleCampo = { Campo: campo, Prima: prima, Dopo: dopo, Forzatura: forzatura };
                return colonne.map(c => c.campo ? celleCampo[c.nome] : (riga.valori[c.nome] ?? "")).map(cella).join(";");
            };
            let forzate = riga.forzate || [];
            if (riga.alterate.length == 0 && forzate.length == 0) {
                linee.push(linea("", "", "", ""));
                return;
            }
            riga.alterate.forEach(campo => {
                linee.push(linea(campo, riga.item.Alterazioni[campo], riga.item[campo], ""));
            });
            forzate.forEach(campo => {
                linee.push(linea(campo, riga.item[campo], riga.item[Promo.KEY_FORZATURE][campo], "trattenuta"));
            });
        });
        return linee.join("\r\n") + "\r\n";
    }

    /// IST-632: le righe del CSV. Di solito quelle visibili con i filtri; con csvSoloDiffDaTutti tutte le
    /// cambiate, nuove e uscite, qualunque filtro o ricerca ci sia, e nessuna inalterata.
    static righeDelCsv(righe, filtri, impostazioni) {
        if (impostazioni != null && impostazioni.csvSoloDiffDaTutti) {
            return (righe || []).filter(r => r.stato != 1);
        }
        return (righe || []).filter(r => Promo.rigaVisibile(r, filtri));
    }

    /// IST-632: se il CSV si puo' scaricare: con csvSoloDiffDaTutti solo dalla vista "Tutti" (nessuno stato scelto).
    static csvScaricabile(filtri, impostazioni) {
        return !(impostazioni != null && impostazioni.csvSoloDiffDaTutti) || filtri == null || filtri.stato == null;
    }

    /// IST-632: il nome del file CSV. Di solito Report_<attivita'>.csv; con nomeCsvDiff
    /// <lavorazione>_<etichetta>_DIFF_<precedente>con<attuale>.csv, per esempio LP2701_LAZIO_07-01-27_PROMO_DIFF_1con2.csv.
    /// La versione attuale e' la piu' alta delle righe non uscite (Tracciato.Versione, che il server scrive
    /// in ogni riga); con sole uscite quella delle uscite piu' uno. I caratteri che un nome di file non
    /// accetta diventano "-".
    static nomeFileCsvReport(idAttivita, nomePromo, righe, impostazioni) {
        if (impostazioni == null || !impostazioni.nomeCsvDiff) {
            return "Report_" + idAttivita + ".csv";
        }
        let items = (righe || []).map(r => r.item || {});
        let massima = lista => lista.map(i => Number(i["Tracciato.Versione"])).filter(n => Number.isFinite(n) && n > 0)
            .reduce((m, n) => (m == null || n > m ? n : m), null);
        let attuale = massima(items.filter(i => i.versione !== -1));
        if (attuale == null) {
            let uscite = massima(items);
            attuale = uscite == null ? null : uscite + 1;
        }
        let etichette = [...new Set(items.map(i => String(i[Promo.KEY_ETICHETTA] ?? "").trim()).filter(e => e != ""))];
        let parti = [String(nomePromo ?? "").trim(), etichette.join("-")].filter(p => p != "");
        if (parti.length == 0) {
            parti = ["Report_" + idAttivita];
        }
        parti.push(attuale == null ? "DIFF" : "DIFF_" + (attuale - 1) + "con" + attuale);
        return parti.join("_").replace(/[\\/:*?"<>|\r\n\t]+/g, "-") + ".csv";
    }

    /// TASK-c4fdc17b: le opzioni della scelta d'importazione, meno quelle che l'agenzia esclude
    /// (getOpzioniImportazioneEscluse, per esempio [1] per togliere "Salva"). Resta scelta "Solo report", o la prima rimasta.
    static htmlOpzioniImportazione(escluse) {
        let fuori = (Array.isArray(escluse) ? escluse : []).map(Number);
        let opzioni = [{ valore: 1, testo: "Salva" }, { valore: 2, testo: "Solo report" }, { valore: 3, testo: "Salva e fai report" }]
            .filter(o => fuori.indexOf(o.valore) < 0);
        let scelta = opzioni.some(o => o.valore == 2) ? 2 : (opzioni.length > 0 ? opzioni[0].valore : null);
        return opzioni.map(o => `<option ${o.valore == scelta ? "selected " : ""}value="${o.valore}">${o.testo}</option>`).join("");
    }

    /// TASK-c4fdc17b: quale riga d'importazione chiudere e se mostrare "Leggi report", a fine importazione.
    /// haReport false: un "Salva e fai report" sulla prima versione dell'etichetta, finito come un "Salva".
    static esitoFineImportazione(details, stato, haReport) {
        let conReport = details != null && details.askReport && stato != 7 && haReport !== false;
        return {
            leggiReport: conReport,
            chiudiRiga: details != null && stato == 6 && !conReport
        };
    }

    esporta(sender) {

        let container = sender.closest(".record_tracciato");
        

        //console.log(container);

        let obj = {
            CartellaDiEsportazione: container.find("#CartellaDiEsportazione").val(),
            ChEsportaDaArchivio: container.find("#ChEsportaDaArchivio").is(":checked"),
            ChEsportaFoto: container.find("#ChEsportaFoto").is(":checked"),
            ChEsportaDaMenabo: false,
            fields: {
                id_tracciato: container.attr("id_tracciato")
            }
        };

        Call.do("Tracciati", "esporta", "PUT", obj, this, function (result, me) {
            console.log(result);
            container.find(".progressBar").css("display", "block");
            container.find(".progressBar").attr("id_attivita", result.attivita.id);
            taskManager.Add(result.attivita.id);

        });
    }

    impostaBadgeRevisioni(sender) {
        console.log(sender);
        let me = this;
        sender.parent().find(".fa-exclamation-triangle").css("display", "none");
        var promoAperta = sender.closest(".accordion-item").find(".accordion-button");
        sender.html('Revisiona <span class=\"spinner-border spinner-border-sm\" role=\"status\" aria-hidden=\"true\"></span>');

        
        //promoAperte.each(function () {
            //let promo = $(this);
        let idPromo = promoAperta.attr("idpromo");
        Call.do("Revisore", "ControllaRevisioniPromo/" + idPromo, "Get", null, this, function (result, sender) {
            console.log(promoAperta.parent());
            console.log(promoAperta.parent().find("#b_revisione"));
            me.replaceSpinnerWithBadge(promoAperta.closest(".accordion-item").find("#b_revisione"), result);
        });
        //});
    }

    replaceSpinnerWithBadge(btn, numeroBadge) {
        btn.html('Revisiona <span class="badge bg-secondary">' + numeroBadge + '</span>');
    }

    apriRevisioniModal(idPromo) {

    }

    tracciatoCheckboxModificato(checkBox) {
        let checkBoxVal = checkBox.prop('checked');
        console.log(checkBoxVal);
        if (checkBoxVal) {
            var modalBody = $("#RevisioniModal").find(".modal-body");
            var checkboxes = modalBody.find('input[type="checkbox"]');
            let link = "Revisore?id_promo=" + 0 + "&id_tracciati=";
            checkboxes.filter(':checked').each(function () {
                link += $(this).attr("idTracciato") + ",";
            });
            link = link.replace(/,$/, "");
            $("#RevisioniModal").find("#aperturaTracciatiSelezionati").prop("disabled", false);
            $("#RevisioniModal").find("#aperturaTracciatiSelezionati").attr("href", link);
        }
        else {
            var modalBody = $("#RevisioniModal").find(".modal-body");
            var checkboxes = modalBody.find('input[type="checkbox"]');
            var countChecked = checkboxes.filter(':checked').length;
            if (countChecked == 0) {
                $("#RevisioniModal").find("#aperturaTracciatiSelezionati").prop("disabled", true);
                $("#RevisioniModal").find("#aperturaTracciatiSelezionati").attr("href", "");
            }
            else {
                let link = "Revisore?id_promo=" + 0 + "&id_tracciati=";
                checkboxes.filter(':checked').each(function () {
                    link += $(this).attr("idTracciato") + ",";
                });
                link = link.replace(/,$/, "");
                $("#RevisioniModal").find("#aperturaTracciatiSelezionati").attr("href", link);
            }
        }
    }

    downloadForDataDump(idPromo) {
        showLoading();
        var xhr = new XMLHttpRequest();
        xhr.open('GET', "/" + getWebAppRootFolder() + 'Tracciati/downloadForDump/'+idPromo, true);
        xhr.responseType = 'blob';

        xhr.onload = function () {
            if (this.status === 200) {
                var blob = new Blob([this.response], { type: 'application/json' });
                var downloadUrl = URL.createObjectURL(blob);
                var a = document.createElement("a");
                a.href = downloadUrl;
                a.download = "data"+idPromo+".json";
                document.body.appendChild(a);
                a.click();
                a.remove();  // Dopo il click rimuove l'elemento <a> dal DOM

                hideLoading();
            }
        };

        xhr.send();
    }

    /// TASK-c4fdc17b: stato (dai pulsanti; "" per tutti) e ricerca valgono insieme, e insieme ai filtri delle
    /// colonne. Prima stato e ricerca si escludevano: l'uno toglieva l'altro.
    searchReportTable = function (stato) {
        if (this.filtriReport == null) {
            this.filtriReport = { stato: null, testo: "", colonne: {} };
        }
        if (stato !== undefined) {
            this.filtriReport.stato = stato === "" || stato == null ? null : stato;
        }
        this.filtriReport.testo = $("#searchInput").val() || "";
        this.applicaFiltriReport();
    }

    /// TASK-c4fdc17b: mostra le righe del report che passano tutti i filtri (Promo.rigaVisibile).
    applicaFiltriReport() {
        let me = this;
        if (me.reportCorrente == null) {
            return;
        }
        $("#reportTable tbody tr").each(function () {
            let riga = me.reportCorrente.righe[Number($(this).attr("data-indice"))];
            if (riga != null && Promo.rigaVisibile(riga, me.filtriReport)) {
                $(this).show();
            } else {
                $(this).hide();
            }
        });
        me.aggiornaPulsanteCsvReport();
    }

    /// IST-632: con csvSoloDiffDaTutti il pulsante del CSV si usa solo dalla vista "Tutti".
    aggiornaPulsanteCsvReport() {
        if (this.reportCorrente == null) {
            return;
        }
        let scaricabile = Promo.csvScaricabile(this.filtriReport, this.reportCorrente.impostazioni);
        $("#btnCsvReport").prop("disabled", !scaricabile)
            .attr("title", scaricabile ? "" : "Passa alla vista Tutti per scaricare il CSV");
    }

    /// TASK-c4fdc17b: la tendina di una colonna: i suoi valori da spuntare, tutti spuntati se la colonna non ha
    /// filtro. Tutti spuntati di nuovo: il filtro della colonna si toglie.
    filtroColonnaReport(pulsante) {
        let me = this;
        let colonna = pulsante.attr("data-colonna");
        $(".menuFiltroColonna").remove();
        let valori = Promo.valoriDellaColonna(me.reportCorrente.righe, colonna);
        let scelti = me.filtriReport.colonne[colonna];
        let menu = $(`<div class="dropdown-menu show p-2 menuFiltroColonna" style="max-height:320px;overflow:auto;min-width:200px;top:100%;left:0;"></div>`);
        menu.append(`<div class="mb-1"><a href="#" class="me-2 tuttiValori">Tutti</a><a href="#" class="nessunValore">Nessuno</a></div>`);
        valori.forEach((valore, i) => {
            let id = "valoreFiltro_" + i;
            menu.append(`<div class="form-check"><input class="form-check-input" type="checkbox" id="${id}" data-valore="${Promo.html(valore)}" ${scelti == null || scelti.indexOf(valore) >= 0 ? "checked" : ""}>
                <label class="form-check-label" for="${id}">${valore === "" ? "<i>(vuoto)</i>" : Promo.html(valore)}</label></div>`);
        });
        let aggiorna = function () {
            let spuntati = menu.find("input:checked").map(function () { return $(this).attr("data-valore"); }).get();
            if (spuntati.length == valori.length) {
                delete me.filtriReport.colonne[colonna];
                pulsante.removeClass("btn-warning").addClass("btn-light");
            } else {
                me.filtriReport.colonne[colonna] = spuntati;
                pulsante.removeClass("btn-light").addClass("btn-warning");
            }
            me.applicaFiltriReport();
        };
        menu.on("click", function (e) { e.stopPropagation(); });
        menu.find("input").on("change", aggiorna);
        menu.find(".tuttiValori").on("click", function (e) { e.preventDefault(); menu.find("input").prop("checked", true); aggiorna(); });
        menu.find(".nessunValore").on("click", function (e) { e.preventDefault(); menu.find("input").prop("checked", false); aggiorna(); });
        pulsante.closest("th").append(menu);
        $(document).one("click", function () { menu.remove(); });
    }

    /// TASK-c4fdc17b: il CSV delle righe visibili del report, con le stesse colonne (Promo.csvDelReport).
    scaricaCsvReport() {
        let me = this;
        if (me.reportCorrente == null) {
            return;
        }
        //IST-632: con csvSoloDiffDaTutti solo dalla vista "Tutti", con tutte le DIFF (Promo.righeDelCsv).
        let impostazioni = me.reportCorrente.impostazioni;
        if (!Promo.csvScaricabile(me.filtriReport, impostazioni)) {
            return;
        }
        let righe = Promo.righeDelCsv(me.reportCorrente.righe, me.filtriReport, impostazioni);
        let testo = Promo.csvDelReport(righe, me.reportCorrente.colonneCore, me.reportCorrente.colonneCliente, impostazioni ? impostazioni.ordineCsv : []);
        let blob = new Blob(["\ufeff" + testo], { type: "text/csv;charset=utf-8" });
        let url = URL.createObjectURL(blob);
        let a = document.createElement("a");
        a.href = url;
        a.download = Promo.nomeFileCsvReport(me.reportCorrente.idAttivita, me.reportCorrente.nomePromo, me.reportCorrente.righe, impostazioni);
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    consultaReport(id_attivita, id_promo) {
        showLoading();

        var colonneDinamiche = []

        if (this.agenzia.getParametriReport != null) {
            colonneDinamiche = this.agenzia.getParametriReport();
        } // es: ['area', 'descrizione_iniziativa', ...]
        //TASK-110bdfa0: le colonne del core meno quelle che l'agenzia esclude.
        //TASK-c4fdc17b: con l'etichetta del tracciato e, se l'agenzia la chiede, la natura dello scatto.
        //IST-632: le scelte dell'agenzia su tipo DIFF, ordine delle colonne, CSV e nome del file.
        let impostazioni = Promo.impostazioniDelReport(this.agenzia);
        let colonneCore = Promo.colonneCoreDelReport(this.agenzia.getColonneCoreEscluseReport != null ? this.agenzia.getColonneCoreEscluseReport() : [],
            this.agenzia.getNaturaScattoNelReport != null && this.agenzia.getNaturaScattoNelReport() === true, impostazioni.tipoDiff);
        //IST-632: core e cliente insieme, nell'ordine dell'agenzia: le colonne del core possono stare fra le sue.
        let colonne = Promo.colonneDelReport(colonneCore, colonneDinamiche, impostazioni.ordineColonne);
        let promoDelReport = (this.lista_promo_scaricate || []).find(p => String(p.id) == String(id_promo));
        let nomePromo = promoDelReport != null ? promoDelReport.nomePromo : "";
        //TASK-c4fdc17b: l'agenzia puo' togliere la tendina delle azioni dirette e le caselle di selezione (Edro21).
        let conAzioniDirette = !(this.agenzia.nascondiAzioniDiretteReport != null && this.agenzia.nascondiAzioniDiretteReport() === true);

        let me = this;

        // Il report si chiede al controller: sta in path_to_import, che in Docker e' /data/imported_files/
        // e non sotto wwwroot, quindi come file statico rispondeva 404.
        let rndVersion = Math.floor(Math.random() * 999999);
        $.getJSON("/" + getWebAppRootFolder() + 'Tracciati/reportAttivita/' + id_attivita + '?v' + rndVersion, function (data) {
            console.log(data);

            me.repordDbCache = data;

            //TASK-c4fdc17b: le righe con stato e testo di ogni colonna, su cui lavorano filtri e CSV.
            let righe = Promo.righeDelReport(data, colonneCore, colonneDinamiche);
            me.reportCorrente = { idAttivita: id_attivita, righe: righe, colonneCore: colonneCore, colonneCliente: colonneDinamiche, impostazioni: impostazioni, nomePromo: nomePromo };
            me.filtriReport = { stato: null, testo: "", colonne: {} };

            let conteggio = stato => righe.filter(r => r.stato == stato).length;
            let ref_inalterate = conteggio(1);
            let ref_cambiate = conteggio(2);
            let ref_nuove = conteggio(3);
            let ref_uscite = conteggio(4);
            let sfondi = { 1: "white", 2: "#ebcbcb", 3: "#ceebcb", 4: "orange" };

            let body = $("#ReportAttivita").find(".modal-body");
            body.empty();

            let tblRows = "";

            righe.forEach(riga => {
                let item = riga.item;
                let alterazione = item.Alterazioni;

                //TASK-110bdfa0: codice e area/canale stanno anche sulla riga, per la ricerca e le azioni dirette,
                //cosi' non dipendono dalla posizione delle colonne, che l'agenzia puo' togliere.
                tblRows += `<tr style="background-color:${sfondi[riga.stato]};" stato="${riga.stato}" data-indice="${riga.indice}" data-codice="${Promo.html(riga.codice)}" data-ac="${Promo.html(riga.ac)}">`;

                // 🔒 Colonne Fisse
                if (conAzioniDirette) {
                    tblRows += `<td><input type="checkbox" ${riga.stato==3?"":"disabled"} class="chDirectAct"></td>`;
                }
                //IST-632: le colonne del core e quelle del cliente in un solo giro, nell'ordine dell'agenzia.
                colonne.forEach(colonna => {
                    if (!colonna.cliente) {
                        tblRows += colonna.nome == "Alterazioni" ? Promo.cellaCoreDelReport(colonna, item, riga.alterate, riga.forzate)
                            : `<td>${Promo.html(riga.valori[colonna.nome])}</td>`;
                        return;
                    }

                    // ➕ Colonne Dinamiche
                    let col = colonna.nome;
                    let valore = riga.valori[col];
                    let cellStyle = "";
                    let cellTooltip = "";

                    if (alterazione && alterazione[col] != null) {
                        cellStyle = "background-color:yellow;";
                        cellTooltip = `title="Da: ${Promo.html(alterazione[col])} → A: ${Promo.html(valore)}"`;
                    }
                    //I20-1247: un campo forzato che la lista avrebbe cambiato: resta il valore forzato.
                    let forzatura = Promo.forzaturaDellaCella(item, col);
                    if (forzatura != null) {
                        cellStyle = "background-color:#f4b183;";
                        cellTooltip = `title="${Promo.html(forzatura)}"`;
                    }

                    tblRows += `<td style="${cellStyle}" ${cellTooltip}>${Promo.html(valore)}</td>`;
                });

                tblRows += `</tr>`;
            });

            //TASK-c4fdc17b: ogni intestazione ha la tendina dei suoi valori (filtroColonnaReport).
            let intestazione = (chiave, titolo) => `<th style="position:relative;white-space:nowrap;">${Promo.html(titolo)}
                <button type="button" class="btn btn-sm btn-light py-0 px-1 ms-1 btnFiltroColonna" data-colonna="${Promo.html(chiave)}" title="Filtra i valori">&#9662;</button></th>`;

            // Costruzione dell’header
            let headerHTML = `
            <tr style="background:white;">
                ${conAzioniDirette ? "<th></th>" : ""}
                ${colonne.map(colonna => intestazione(colonna.nome, colonna.titolo)).join("")}
            </tr>
        `;

            let tableHTML = `
            <div class="table-responsive" style="overflow-x:auto;">
                <table class="table table-bordered table-hover" id="reportTable">
                    <thead>${headerHTML}</thead>
                    <tbody>${tblRows}</tbody>
                </table>
            </div>
        `;

            let azioniHTML = !conAzioniDirette ? "" : `
                    <select id="cmbAzioneDirettaSuReport" class="form-select me-2" style="width:200px;">
                        <option value="-3" selected>Seleziona azione...</option>
                        <option value="-2">Seleziona tutti...</option>
                        <option value="-1">Deseleziona tutti...</option>
                        <option value="1">Integra selezionati in tracciato</option>
                    </select>`;

            let searchBarHTML = `
            <div id="reportSearchBar" style="position:sticky; top:0; background:white; z-index:10; padding:10px;">
                <input type="text" class="form-control mb-2" id="searchInput" placeholder="Cerca codice o area/canale..." onkeyup="promoCtrl.searchReportTable()">
                <div style="margin-bottom:10px;display:flex;flex-wrap:wrap;gap:4px;">
                    ${azioniHTML}
                    <input type="button" filter="" class="btn btn-secondary me-2 btnFilter" value="Tutti (${righe.length})">
                    <input type="button" filter="1" class="btn btn-primary me-2 btnFilter" value="Inalterati (${ref_inalterate})">
                    <input type="button" filter="2" class="btn btn-primary me-2 btnFilter" value="Cambiati (${ref_cambiate})">
                    <input type="button" filter="3" class="btn btn-primary me-2 btnFilter" value="Nuovi (${ref_nuove})">
                    <input type="button" filter="4" class="btn btn-primary me-2 btnFilter" value="Usciti (${ref_uscite})">
                    <input type="button" class="btn btn-success ms-auto" id="btnCsvReport" value="Scarica CSV">
                </div>
            </div>
        `;
            

            body.append(searchBarHTML);
            body.append(tableHTML);

            body.find(".btnFilter").on("click", function () {
                promoCtrl.searchReportTable($(this).attr("filter"));
            });

            body.find(".btnFiltroColonna").on("click", function (e) {
                e.stopPropagation();
                me.filtroColonnaReport($(this));
            });

            body.find("#btnCsvReport").on("click", function () {
                me.scaricaCsvReport();
            });
            //IST-632: il pulsante del CSV spento fuori dalla vista "Tutti", se l'agenzia lo chiede.
            me.aggiornaPulsanteCsvReport();

            $("#cmbAzioneDirettaSuReport").on("change", function () {

                if ($(this).val() > 0) {
                    if (confirm("Attenzione, l'operazione che stai per confermare altera in maniera irreversibile il dato del tracciato. Sicuro di continuare?")) {

                        showLoading();
                        //Collezioo i records selezionati
                        let selectedRecords = [];
                        $("#reportTable tbody tr").each(function () {
                            let row = $(this);
                            let isChecked = row.find(".chDirectAct").is(":checked");
                            let isVisibile = row.css("display") != "none";

                            if (isChecked && isVisibile) {
                                let codiceRef = row.attr("data-codice"); // TASK-110bdfa0: dalla riga
                                let areacanale = row.attr("data-ac");
                                selectedRecords.push({ cr: codiceRef, ac: areacanale });
                            }
                        });

                        let refsToUpload = [];
                        //Ciclo i codici e li pesco dal db cache
                        for (let i = 0; i < selectedRecords.length; i++) {
                            let _obj = selectedRecords[i];
                            let objInDb = me.repordDbCache.find(f => f["Referenza.Codice"] == _obj.cr && f["AC"] == _obj.ac);
                            if (objInDb != null) {
                                refsToUpload.push({ codice: objInDb["Referenza.Codice"], ac: objInDb["AC"], result:"" });
                            }
                        }

                        let _req = { items: refsToUpload, idPromo: Number(id_promo), idAttivita: Number(id_attivita) };
                        console.log(JSON.stringify(_req));

                        $.ajax({
                            //dataType: 'json',
                            type: "PUT",
                            url: "/" + getWebAppRootFolder() + "Tracciati/integrazioneMirataInTracciato",
                            contentType: "application/json; charset=utf-8",
                            data: JSON.stringify(_req),
                            xhrFields: {
                                responseType: 'application/json'  // Assicura che la risposta sia gestita come Blob
                            },
                            success: function (data, textStatus, xhr) {
                                console.log(data);
                                if (data.esito) {
                                    for (let i = 0; i < data.output.length; i++) {
                                        let resItem = data.output[i];
                                        //Aggiorno la riga
                                        $("#reportTable tbody tr").each(function () {
                                            let row = $(this);
                                            let codiceRef = row.attr("data-codice"); // TASK-110bdfa0: dalla riga
                                            let areacanale = row.attr("data-ac");
                                            if (resItem.codice == codiceRef && resItem.ac == areacanale && resItem.result == "ok") {//Trovata la riga
                                                row.css("background-color", "#fdb6f1");
                                            }
                                            else {
                                                row.css("background-color", "rgb(142 95 143)");                                             
                                            }
                                        });
                                    }
                                }
                                else {
                                    alert(data.error);
                                }
                                hideLoading();
                            }
                        });

                        //Call.do("Tracciati", "integrazioneMirataInTracciato", "PUT", _req, this, function (result, sender) {
                        //    console.log(result);
                        //});

                    }
                }
                else if ($(this).val() == -2) {
                    //Seleziono tutti
                    $("#reportTable tbody tr").each(function () {
                        //Controllo se visibile
                        if ($(this).css("display")!="none")
                            $(this).find(".chDirectAct").prop("checked", true);
                    });
                }
                else if ($(this).val() == -1) {
                    //Deseleziono tutti
                    $("#reportTable tbody tr").each(function () {
                        //Controllo se visibile
                        if ($(this).css("display") != "none")
                            $(this).find(".chDirectAct").prop("checked", false);
                    });
                }

                $(this).val(-3);

            });

            $("#ReportAttivita").modal("show");
            hideLoading();
        }).fail(function (xhr) {
            hideLoading();
            alert(xhr.status === 404 ? "Report non disponibile per questa attività." : "Impossibile leggere il report dell'attività.");
        });
    }



    consultaErrorReport(id_attivita) {
        showLoading();
        Call.do("api", "attivita/getLogErrorAttivita/" + id_attivita, "GET", null, this, function (result, sender) {

            let body = $("#ReportErrorsAttivita").find(".modal-body");
            body.empty();

            if (result.length > 0) {
                let str = "";
                for (let i = 0; i < result.length; i++)
                    str += "<b>"+(i+1) + ".</b> " + result[i] + "<br>";

                body.append(str);
            }
            else {
                body.append("Nessun errore riscontrato");
            }


            $("#ReportErrorsAttivita").modal("show");

            hideLoading();

        });

    }

    prepareLinkToFP(guidIdPromo) {
        showLoading();
        Call.do("FicoProcess", "getAuthUrlSchedaPromoLavorazioneToFP", "PUT", { guidIdPromo: guidIdPromo }, null, function (result, sender) {
            console.log("Risultato")
            console.log(result);

            if (result.esito) {
                //Crea link e aprilo in _blank
                let url = result.url;
                let a = document.createElement("a");
                a.href = url;
                a.target = "_blank";
                a.click();

            }
            else {
                let url ="Login";
                let a = document.createElement("a");
                a.href = url;
                a.target = "_self";
                a.click();
            }

            hideLoading();
        });
    }
}

//TASK-f434bd2f: per i test sotto Node; nel browser module non c'e' e non cambia niente.
if (typeof module !== "undefined" && module.exports) {
    module.exports = Promo;
}
