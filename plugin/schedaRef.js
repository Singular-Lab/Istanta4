
const InputEditController = require('./InputEditController');
const XMLHttpRequestClient = require('./XMLHttpRequestClient');
const NoRenderElementi = require('./noRenderElementi');
//TASK-22d7fad2: lo slot dell'idRec nel DNA e l'Id della riga di un box derivato.
const DnaBox = require('./dnaBox');
const BoxDerivati = require('./boxDerivati');
//I20-1105: l'altezza in pixel della lista noRender, l'unico modo perche' in UXP scorra davvero.
const AltezzaScorrimento = require('./altezzaScorrimento');
const RicollegaEsiti = require('./ricollegaEsiti');
//I20-1124: la versione precedente di un box rifatto, messa da parte sul suo livello.
const VersionePrecedente = require('./versionePrecedente');
const variantiDescrizione = require('./variantiDescrizione');
//I20-1007: i tratti di stile stanno in testoTag.js. La scheda lo importa, perche' sotto Node
//la globale di indexNew non c'e'.
const TestoTag = require('./testoTag');
//I20-1056, lotto 4: la gravita' delle segnalazioni del bollino, per il segnalino della scheda.
const etichettaDelBollino = require('./segnalazioni/etichetta');
//Le foto extra di un gruppo: quelle comuni a tutte le referenze sono quelle del box.
const FotoExtraGruppo = require('./reperimentoFoto/fotoExtraGruppo');
//I20-1123: i campi di testo a riposo, sopra cui passano popup e finestre.
const CampiARiposo = require('./campiARiposo');
//Il gruppo che un'azione sul box manda fuori volantino passa nella sua sezione della lista del kit.
const FuoriVolantino = require('./fuoriVolantino');
//I20-1247: gli Id delle azioni sul box per setCambioStrutturale; il modulo non ha dipendenze, e cosi'
//non serve il globale cambiStrutturaliJs di indexNew.
const CambiStrutturali = require('./cambiStrutturali');
//TASK-04185086: la tendina delle azioni a gruppi (I20-1297) si chiude quando la scheda si svuota. E' lo
//stesso oggetto della globale di indexNew, che sotto Node non c'e'.
const Tendina = require('./tendina/tendina');

/// I20-1002: la scheda della referenza - quello che l'operatore vede e modifica quando
/// seleziona un box nel documento.
///
/// 145 membri propri in 6.200 righe, piu' i 36 della parte foto mescolati dal I20-1015, tutti
/// sullo stesso piano: qui non c'e' distinzione fra pubblico e
/// privato come nel Report Integrita' (plugin/reportIntegrita/).
///
/// Dentro ci sono TRE CONCETTI che il file non distingue, e che l'operatore ha deciso di
/// separare. Ogni membro che appartiene a uno di essi e' marcato qui sotto:
///
///   PROCURARSI LA FOTO - fatto in I20-1015: i 36 membri foto stanno in
///   reperimentoFoto/schedaFoto.js e si mescolano qui in fondo con Object.assign, quindi sono
///   ancora membri di schedaRef. Da non confondere con sistemazioneFoto, che decide DOVE la
///   foto sta dentro il box.
///
///   CLONAZIONE - 26 membri: duplicare una referenza su piu' box e' un'altra cosa rispetto al
///   modificarne i campi.
///
///   REPORT INTEGRITA' - 5 membri: come la scheda si comporta quando viene aperta DAL report
///   invece che dal documento. I20-1014: il report ha una cartella sua, ma questi restano qui
///   di proposito - sono stato della scheda, e il report li imposta da fuori. E' l'aggancio,
///   descritto in sorgenti/documentazione/plugin/reportIntegrita/README.md.
const schedaRef = {
    /// La referenza aperta nella scheda. E' la variabile piu' letta del Plugin: quasi ogni file
    /// che vuole sapere "su cosa sta lavorando l'operatore" guarda qui.
    refSelected: null,
    multiSelection: null,
    schedeRefDati: [],
    //Stato del modal noRender: la lista degli elementi del box con la loro opzione di rendering.
    elementiNoRenderDelBox: null,
    //I20-1105: il noRender com'e' salvato (all'apertura, o dopo l'ultimo salvataggio riuscito).
    statoNoRenderSalvato: null,
    urlAnteprimaPsd: null,
    multiSchedeRef: [],
    editRefFieldController: null,
    idRecordLavorazione: 0,
    addestramentoCampi: null,
    salvaCambioStrutturaleButton: null,
    isInvalidated: false,
    isBusy: false,

    selezioneClonazioneCorrente: null,

    //I20-992: la pre analisi del box si fa una volta sola, all'apertura della scheda, e da
    //li' in poi si legge questa copia. Tornare alla schermata di edit da foto o struttura
    //non la rifa': prima ripartiva a ogni ritorno, e su box pesanti si aspettava ogni volta.
    //null vuol dire "non ancora fatta per questa scheda"; la svuota svuotaRef.
    segnalazioniDelBox: null,

    //I20-1056, lotto 4: le segnalazioni di impaginazione del bollino del box della scheda. Si
    //rileggono a ogni apertura della schermata di edit: costano poco, e un Reimpagina le cambia.
    vociBollinoDelBox: null,

    //I20-992: le referenze per cui l'operatore ha chiesto di non rivedere le segnalazioni, e
    //l'interruttore che le silenzia tutte. Vivono in memoria e basta: riavviare il plugin o
    //InDesign le riporta a zero, come chiede la issue. Non passano da svuotaRef, altrimenti
    //riaprire la stessa scheda le farebbe tornare e il silenzio non sarebbe silenzio.
    refConSegnalazioniSilenziate: [],
    segnalazioniSilenziateOvunque: false,

    //I20-992: se la finestra si e' gia' proposta da sola per la scheda aperta. Proporla una
    //volta e' un avviso, riproporla a ogni ritorno alla schermata di edit e' un ostacolo:
    //l'operatore torna dalle foto, o riapplica la descrizione, e se la ritrova davanti. Il
    //segnalino intanto resta, e da li' si riapre a mano quando serve. Vale per la scheda
    //aperta: svuotaRef la rimette disponibile, perche' la scheda dopo e' un'altra cosa.
    modalSegnalazioniGiaProposto: false,



    constructor() {


    },

    setInvalidated(value) {
        if (value != true) {
            value = false;
        }
        this.isInvalidated = value;
    },


    setBusy(value) {
        if (value != true) {
            value = false;
        }
        this.isBusy = value;
    },

    //I20-981 (Lotto 4a): dal Report Integrita' si arriva a questa scheda, ed e' questa scheda,
    //mostrata al posto del report: non una copia, che vorrebbe dire duplicare il markup di
    //index.html e i suoi id, cioe' due schede che col tempo si allontanano. Quello che cambia
    //e' solo cosa resta raggiungibile, e sono le regole qui sotto.

    //Dalla scheda aperta dal report non si naviga altrove: gli eventi del plugin restano
    //fermi, e il resto dell'interfaccia non sarebbe governato da nessuno.
    /// REPORT INTEGRITA'. Quando la scheda si apre dal report, la barra e i sottomenu' si
    /// riducono: l'operatore sta guardando una referenza segnalata, non navigando il documento.
    DAL_REPORT_VOCI_BARRA_NASCOSTE: ["homeImage", "menaboTab", "grigliaTab", "utilityImage", "artworkTab", "raggruppaImage"],

    //Sgruppa e Struttura restano fuori: cambiano la composizione del gruppo, e non e' quello
    //che si viene a fare da qui.
    DAL_REPORT_VOCI_SOTTOMENU_NASCOSTE: ["Tab8", "Tab13"],

    //Vero mentre la scheda e' stata aperta dal Report Integrita'. Lo accende e lo spegne il
    //report; la scheda lo legge soltanto, per sapere cosa non deve offrire.
    apertaDalReport: false,

    /// Le azioni strutturali offerte dalla schermata di edit. I20-1083: ci sono anche quando si
    /// arriva dal report o dalla schermata delle segnalazioni (vista controllata), ma li' l'azione
    /// cambia il dato senza reimpaginare il box (aggiornaDopoAzioneInVistaControllata).
    /// TASK-22d7fad2: non da un box derivato, e non con un derivato nella selezione multipla: le
    /// azioni sul box cambiano il dato del record, e si fanno dall'originale.
    mostraAzioniStrutturaliInEdit() {
        return this.inSelezioneMultipla ? !this.selezioneConDerivati() : this.idLavRecDelBoxAperto() === 0;
    },

    /// I20-1083: la scheda e' aperta in vista controllata, dal Report Integrita' o dalla schermata
    /// delle segnalazioni (tutte e due accendono apertaDalReport).
    inVistaControllata() {
        return this.apertaDalReport === true;
    },

    /// I20-1083: rimette la selezione di InDesign sul box. In vista controllata la scheda si chiude
    /// se il box resta deselezionato, e la ricarica della scheda non deve sembrare una deselezione.
    riselezionaBox(box) {
        try {
            if (box != null && box.isValid) {
                app.selection = [box];
                return true;
            }
        }
        catch (e) {
            console.error("Code SRF-114 Il box non si e' potuto riselezionare: " + e);
        }
        return false;
    },

    /// I20-1083: un'azione sul box registrata dal server mentre la scheda e' in vista controllata. Il
    /// dato e' cambiato, ma il box non si reimpagina: si ricarica la scheda, che rifa' la preanalisi
    /// e quindi ricalcola le segnalazioni del box com'e', e la selezione resta sul box.
    aggiornaDopoAzioneInVistaControllata() {
        var box = this.refSelected != null ? this.refSelected.item : null;
        hideLoading();
        indesignEvents.setBusy(false);
        this.riselezionaBox(box);
        messaggioUtente("Azione registrata: il box non e' stato reimpaginato, le segnalazioni sono state ricalcolate", "success", false, 5);
        this.dimenticaSegnalazioni();
        this.initSchedaRef(this.refSelected);
        this.riselezionaBox(box);
    },

    /// I20-1083: chiude la finestra delle differenze rilevate, se e' aperta, con la sua X (che fa la
    /// sua pulizia). Serve quando la scheda in vista controllata si chiude e torna il report.
    chiudiFinestraDifferenze() {
        if (typeof $ === "undefined" || $("#popup").length === 0) {
            return false;
        }
        $("#popupCloseButton").trigger("click");
        return true;
    },

    /// I20-1049: le azioni sul box offerte dalla scheda aperta, e se la sua ref e' un gruppo.
    /// Le imposta la schermata di edit quando costruisce la sezione.
    azioniStrutturaliDisponibili: [],
    azioniDiGruppo: false,

    /// I20-1278: la riga "confronto" sotto i parametri di un'azione sul box: una tendina true/false
    /// che parte dal valore dell'azione (il campo Confronto del plugin di agenzia, true se non c'e').
    /// classe distingue la scheda di un box (confrontoAzioneBox) dalla selezione multipla
    /// (confrontoAzioneBoxMultipla). Non ha la classe dei campi dell'azione: non va a Istanta.
    rigaConfrontoAzione(classe, valoreDiBase) {
        const diBase = CambiStrutturali.confrontoDiBase({ confronto: valoreDiBase });
        const nome = CambiStrutturali.PARAMETRO_CONFRONTO;
        const riga = $('<div class="row" style="display:block;"><div class="col" style="display:block;"></div></div>');
        const colonna = riga.find(".col");
        colonna.append($('<div style="color: white;width:100%;"></div>').text(nome));
        //Il valore scelto sta in data-valore: in UXP il valore di un sp-picker non si scrive con .val() (vedi
        //Menu.setPickerValue), e non e' detto che si legga prima che l'operatore lo tocchi. Il valore di
        //partenza e' segnato con selected sulla sua voce.
        const tendina = $('<sp-picker style="vertical-align:middle;"></sp-picker>');
        tendina.addClass(classe);
        tendina.attr("data-valore", diBase);
        const menuTendina = $('<sp-menu slot="options"></sp-menu>');
        CambiStrutturali.VALORI_CONFRONTO.forEach(v => {
            menuTendina.append($('<sp-menu-item' + (v === diBase ? " selected" : "") + ' value="' + v + '"></sp-menu-item>').text(v));
        });
        tendina.append(menuTendina);
        tendina.on('change', function (e) {
            //Il change non deve arrivare ad altri gestori (la tendina delle azioni sta piu' su).
            e.stopPropagation();
            const scelto = e.target && e.target.value != null ? String(e.target.value) : "";
            $(this).attr("data-valore", CambiStrutturali.VALORI_CONFRONTO.includes(scelto) ? scelto : diBase);
        });
        colonna.append(tendina);
        return riga;
    },

    /// I20-1278: se il confronto va saltato: almeno un'azione aggiunta nel contenitore ha "confronto" a false.
    confrontoDaSaltare(contenitore, classe) {
        const valori = $(contenitore).find("." + classe).toArray().map(el => $(el).attr("data-valore"));
        return CambiStrutturali.confrontoDaSaltare(valori);
    },

    /// I20-1049: le azioni sul box gia' aggiunte, nell'ordine dei pannelli.
    azioniStrutturaliAggiunte() {
        const disponibili = this.azioniStrutturaliDisponibili || [];
        return $("#azioni_strutturali").children(".panel").toArray()
            .map(el => disponibili.find(a => "az_" + a.id == el.id))
            .filter(a => a != null);
    },

    /// I20-1049: l'opzione con cui applicare le azioni scelte, "tutto" o "primario". Con una sola
    /// opzione valida e' quella, senza chiederla; altrimenti la sceglie l'operatore dalla
    /// tendina. Fuori da un gruppo non c'e' niente da scegliere.
    opzioneAzioniStrutturali() {
        if (!this.azioniDiGruppo) {
            return null;
        }
        const opzioni = cambiStrutturaliJs.opzioniComuni(this.azioniStrutturaliAggiunte());
        if (opzioni.length == 1) {
            return opzioni[0];
        }
        return $("#cmbTipoSalvataggioStrutturale").val();
    },

    /// I20-1049: la tendina gruppo/primario si vede solo per un gruppo, con almeno un'azione
    /// aggiunta e piu' di un'opzione valida. Con "Seleziona un'azione" e nessuna azione
    /// aggiunta resta nascosta. RESET non cambia.
    aggiornaTendinaOpzioniStrutturali() {
        const opzioni = cambiStrutturaliJs.opzioniComuni(this.azioniStrutturaliAggiunte());
        $("#cmbTipoSalvataggioStrutturale").css("display", this.azioniDiGruppo && opzioni.length > 1 ? "" : "none");
    },

    /// Il primario del gruppo e il suo tracciato: la regola del sottogruppo e' la stessa che
    /// usa la preanalisi, se c'e' comanda lui. Altrimenti si allineerebbe il box a un dato
    /// diverso da quello con cui viene giudicato.
    tracciatoDelPrimario(records) {
        const primario = (records || []).find(
            r => r != null && r.recordInTracciato != null && r.recordInTracciato["StatoSelezione"] == 1);

        if (primario == null) {
            return null;
        }

        return primario.sottogruppo ? primario.sottogruppo : primario.recordInTracciato;
    },

    /// Il campo compilato della descrizione per il primario della scheda caricata. E'
    /// esattamente cio' con cui il Report Integrita' confronta il box, quindi riportarlo nel
    /// box allinea le due cose per costruzione.
    campoDescrizioneCompilatoDelPrimario(records) {
        const tracciato = this.tracciatoDelPrimario(records);
        const campi = (tracciato != null && tracciato.compiledFields) || [];

        const campo = campi.find(
            c => c != null && String(c.labelName || "").toLowerCase() === "descrizione");

        return campo != null && campo.content ? campo : null;
    },

    descrizioneCompilataDelPrimario(records) {
        const campo = this.campoDescrizioneCompilatoDelPrimario(records);
        return campo != null ? campo.content : null;
    },

    /// Se la scheda deve chiedere all'operatore di convalidare la firma: si', quando la firma
    /// della revisione non e' quella del tracciato. Solo un singolo porta la firma con se'.
    ///
    /// I20-1051: una ref disattivata nel Plugin non si modifica e non si salva, quindi non c'e'
    /// niente da convalidare: niente messaggio "Convalidare firma" e niente pulsante giallo.
    richiedeConvalidaFirma(primario, refEditabile) {
        if (!refEditabile) {
            return false;
        }

        const firmaConvalidata = (
            primario != null &&
            primario.recordInTracciato != null &&
            primario.recordInTracciato["Tracciato.Firma"] == primario.firmaRevisione &&
            primario.firmaRevisione != "" &&
            primario.firmaRevisione != null
        );

        return !firmaConvalidata;
    },

    /// Del verdetto della preanalisi si guarda solo il campo che stiamo per riscrivere. La
    /// preanalisi giudica tutto il box e non i soli campi che le passi: le foto extra che
    /// stanno nel box e non nell'elenco che le hai dato risultano tutte in piu', e gli
    /// elementi nascosti rimessi visibili diventano segnalazioni loro. Sono cose vere, ma che
    /// riscrivere la descrizione non aggiusta: offrire il pulsante per quelle sarebbe una
    /// promessa che non manteniamo.
    differenzaDaAllineare(differenze, labelName) {
        return this.differenzeDaAllineare(differenze, labelName).length > 0;
    },

    /// I20-1143: le differenze stesse, non solo se ce ne sono: da loro si legge anche cosa segnare
    /// in giallo (gialloDellaDescrizione), cosi' pulsante e giallo nascono dallo stesso verdetto.
    differenzeDaAllineare(differenze, labelName) {
        const etichetta = String(labelName || "").toLowerCase();

        if (etichetta === "") {
            return [];
        }

        return (differenze || []).filter(differenza => {
            if (differenza == null) {
                return false;
            }

            if (String(differenza.label || "").toLowerCase() !== etichetta) {
                return false;
            }

            //Il testo o il suo stile: tutti e due si allineano riscrivendo il campo, perche' il
            //contenuto del server si porta dietro gli stili di carattere. Un campo che nel box
            //non c'e' proprio non si aggiusta scrivendoci dentro.
            return differenza.difference === "contenuto" || differenza.difference === "paragrafo";
        });
    },

    /// Il box dice una descrizione diversa da quella del server? Non lo decidiamo qui: lo
    /// chiediamo alla stessa preanalisi che usa il Report Integrita', sul solo campo della
    /// descrizione. Cosi' il pulsante si offre esattamente quando il report si lamenterebbe,
    /// e non compare quando non c'e' niente da allineare.
    async descrizioneDisallineata(records, box) {
        return (await this.differenzeDescrizioneDelBox(records, box)).length > 0;
    },

    /// I20-1143: le differenze della descrizione che la preanalisi trova nel box, quelle di
    /// descrizioneDisallineata. Se il giudizio non si puo' chiedere ce n'e' una, generica: il
    /// pulsante si offre lo stesso e il giallo dice che la descrizione non torna.
    async differenzeDescrizioneDelBox(records, box) {
        const campo = this.campoDescrizioneCompilatoDelPrimario(records);

        if (campo == null || box == null) {
            return [];
        }

        try {
            if (!box.isValid) {
                return [];
            }

            const tracciato = this.tracciatoDelPrimario(records);

            const preAnalisi = await confronti.confrontoBoxCompiledFieldPreAnalisi(
                box,
                [campo],
                [],
                [],
                null,
                null,
                false,
                NoRenderElementi.elencoPerSegnalazioni(tracciato.noRenderElementi, tracciato.membriGruppoFoto)
            );

            return this.differenzeDaAllineare(
                preAnalisi != null ? preAnalisi.differenze : null, campo.labelName);
        }
        catch (error) {
            //Se non riusciamo a giudicare, il pulsante si offre lo stesso: proporre un
            //allineamento che non serviva costa un clic, nasconderlo quando serviva costa una
            //segnalazione che l'operatore non sa come togliersi.
            console.error("Allineamento della descrizione non verificabile:", error);
            return [{ label: campo.labelName, difference: "contenuto" }];
        }
    },

    /// I20-1143: cosa segnare in giallo nella schermata di modifica, dalle stesse differenze che
    /// accendono "Applica descrizione da server": { stili, righe }. stili sono i nomi (senza
    /// gruppo) degli stili dei blocchi del box che non tornano, da segnare sulle loro caselle;
    /// righe dice cio' che su una casella non si puo' segnare: un blocco del server che nel box
    /// manca, un ordine diverso, uno stile di paragrafo diverso, o una differenza di cui non si sa
    /// il blocco. Con almeno una differenza c'e' sempre almeno uno dei due: giallo e pulsante
    /// vanno insieme per costruzione, e una differenza di soli spazi o a capo non c'e' perche'
    /// la preanalisi non la vede.
    gialloDellaDescrizione(differenze) {
        const stili = [];
        const righe = [];
        const aggiungi = function (lista, valore) {
            if (lista.indexOf(valore) < 0) {
                lista.push(valore);
            }
        };

        (differenze || []).forEach(function (differenza) {
            if (differenza == null) {
                return;
            }
            if (differenza.difference === "paragrafo") {
                aggiungi(righe, "Stile di paragrafo diverso dal server" +
                    (differenza.valoreLocale != null && differenza.valoreServer != null
                        ? ": nel box " + differenza.valoreLocale + ", sul server " + differenza.valoreServer : ""));
                return;
            }

            const blocchi = differenza.blocchi;
            const diversi = blocchi != null && Array.isArray(blocchi.diversi) ? blocchi.diversi : [];
            const mancanti = blocchi != null && Array.isArray(blocchi.mancanti) ? blocchi.mancanti : [];
            const ordineDiverso = blocchi != null && blocchi.ordineDiverso === true;

            if (diversi.length === 0 && mancanti.length === 0 && !ordineDiverso) {
                aggiungi(righe, "La descrizione del box e' diversa da quella del server");
                return;
            }
            diversi.forEach(stile => aggiungi(stili, stile));
            mancanti.forEach(stile => aggiungi(righe, "Nel box manca " + stile));
            if (ordineDiverso) {
                aggiungi(righe, "I blocchi della descrizione sono in un ordine diverso da quello del server");
            }
        });

        return { stili: stili, righe: righe };
    },

    /// I20-1143: un campo descrizione vuoto si riempie col contenuto del server prima di decidere
    /// se offrire "Applica descrizione da server". Prima si riempiva dopo, e alla prima apertura il
    /// pulsante si decideva sul campo vuoto - comparendo - mentre le caselle si leggevano dal campo
    /// pieno, senza giallo.
    /// Se non riesce non ferma la schermata: il campo lo riempie comunque, piu' avanti, il giro
    /// delle caselle, come prima.
    riempiDescrizioneVuota(box, campo) {
        try {
            if (box == null || !box.isValid || campo == null || !campo.content) {
                return;
            }
            const elementi = box.allPageItems;
            for (let i = 0; i < elementi.length; i++) {
                const elemento = elementi[i];
                if (Utility.parseLabel(elemento.label) == "descrizione") {
                    if (elemento.contents == "" && !elemento.overflows) {
                        TestoTag.applicaTagStringToInndTextFrame(elemento, campo.content, box.geometricBounds);
                    }
                    return;
                }
            }
        }
        catch (e) {
            console.error("Campo descrizione vuoto non riempito prima del giudizio:", e);
        }
    },

    /// I20-1143: le descrizioni fondamentali alterate dall'esportazione per il primario della
    /// scheda, come { fondamentale, nota } da trattare come quelle in sola lettura dell'agenzia:
    /// casella in sola lettura con l'indicazione accanto al nome, nota sotto le caselle solo se non
    /// ne hanno nessuna (noteSottoICampi), salvate come non toccate. archivio e' quello
    /// della scheda (archivioDescrizioneDelPrimario). Con la descrizione nei meta non si giudica:
    /// il contenuto del server e' il meta, e le caselle sono gia' in sola lettura.
    ///
    /// Gira mentre si costruisce la schermata: se non riesce non deve fermarla. Nessuna alterata,
    /// la scheda come prima di I20-1143, e un avviso per l'operatore.
    descrizioniAlterateDaEsportazione(records, archivio) {
        try {
            if (this.statoMetaDescrizione(records) != null) {
                return [];
            }
            const contenuto = this.descrizioneCompilataDelPrimario(records);
            const fondamentaleDi = function (stile) {
                const universale = pluginMiddleware.getNameStileUniversale(stile);
                return universale != null ? universale.fondamentale : null;
            };

            //Dal suo oggetto: replaceAllSpecialCharacters usa this, e passata da sola lanciava.
            return confronti.fondamentaliAlterateDaEsportazione(contenuto, archivio, fondamentaleDi, testo => Utility.replaceAllSpecialCharacters(testo))
                .map(function (fondamentale) {
                    return {
                        fondamentale: fondamentale,
                        nota: fondamentale.charAt(0).toUpperCase() + fondamentale.substring(1) + " (Alterato da logiche agenzia)"
                    };
                });
        }
        catch (e) {
            console.error(e);
            messaggioUtente("Code SRF-133 Non e' stato possibile capire se l'esportazione ha alterato la descrizione: " + (e && e.message ? e.message : e), "warning");
            return [];
        }
    },

    /// I20-1143: le quattro descrizioni fondamentali in archivio con cui la scheda confronta il
    /// box e che il salvataggio aggiorna, piu' la DescrizioneIndd: quelle della referenza, o del
    /// gruppo per un membro di un gruppo. Erano scritte dentro la scheda, ora servono anche prima.
    archivioDescrizioneDelPrimario(primario, dna) {
        const tracciato = primario != null ? primario.recordInTracciato : null;
        if (tracciato == null) {
            return [null, null, null, null, null];
        }
        let fonte = tracciato;
        if (dna != null && dna.codice != dna.codice_gruppo && tracciato["descrizione_gruppo"] != null) {
            fonte = tracciato["descrizione_gruppo"];
        }
        return [fonte["Descrizioni.Descrizione1"], fonte["Descrizioni.Descrizione2"], fonte["Descrizioni.Descrizione3"],
            fonte["Descrizioni.Descrizione4"], fonte["Descrizioni.DescrizioneIndd"]];
    },

    /// I20-1143: il testo con cui il server compone nel box ciascuna descrizione fondamentale, per
    /// il salvataggio: un campo che ne differisce anche solo per spazi o a capo si salva. Se non
    /// riesce, null: il salvataggio torna al confronto di prima, e l'operatore e' avvisato.
    testiCompostiDelPrimario(records) {
        try {
            const fondamentaleDi = function (stile) {
                const universale = pluginMiddleware.getNameStileUniversale(stile);
                return universale != null ? universale.fondamentale : null;
            };
            //Dal suo oggetto: replaceAllSpecialCharacters usa this, e passata da sola lanciava.
            return confronti.testiDelleFondamentali(this.descrizioneCompilataDelPrimario(records), fondamentaleDi, testo => Utility.replaceAllSpecialCharacters(testo));
        }
        catch (e) {
            console.error(e);
            messaggioUtente("Code SRF-133 Non e' stato possibile leggere la descrizione composta dal server: " + (e && e.message ? e.message : e), "warning");
            return null;
        }
    },

    /// La ref che initSchedaRef si aspetta, composta dal box e dal suo dna: la stessa forma
    /// che prepara l'evento di selezione, perche' da li' in poi il flusso deve essere uno solo.
    refDalBoxPerReport(box, dna, contesto) {
        if (box == null || dna == null) {
            return null;
        }

        const dati = contesto || {};

        return {
            pag: dati.pagina != null ? dati.pagina : -1,
            pagRef: dati.paginaRef != null ? dati.paginaRef : null,
            item: box,
            boxOriginalBounds: dati.bounds != null ? dati.bounds : null,
            codice: dna.codice,
            codiceGruppo: dna.codice_gruppo,
            idRec: dna.idRec,
            idLavRec: dna.idLavRec,
            meccanica: dna.box
        };
    },

    /// Il box su cui la scheda sta lavorando va ripreso: reimpagina e cambi strutturali ne
    /// creano uno nuovo e il vecchio decade, e con gli eventi fermi nessuno ripunta la scheda.
    serveRiaggancioDalReport(box) {
        if (box == null) {
            return true;
        }

        try {
            return box.isValid !== true;
        }
        catch (err) {
            //Un box che non risponde nemmeno su isValid e' un box perso.
            return true;
        }
    },

    initSchedaRef(ref) {
        try {


            console.log("INIRT SCHEDA REF - BUSY " + this.isBusy);
            if (this.isBusy) {
                messaggioUtente("Code SRF-01 Scheda occupata", "error", false, 3);
                hideLoading();
                return;
            }
            let me = this;
            this.addestramentoCampi = null;

            this.svuotaRef();
            //I20-1063: un box solo: se il pannello mostrava la selezione multipla, se ne esce.
            this.esciDaSelezioneMultipla();
            this.riapriFotoExtraPiuBox = false;
            this.setInvalidated(false);
            me.refSelected = ref;

            console.log("SET BUSY TRUE")
            this.setBusy(true);
            indesignEvents.setBusy(true);

            //$("#editReferenza").empty();

            //cerchiamo in listaKit l'elemento con codice uguale a refSelected.codice
            // var file = readFile(pathLavorazione + "/listaKit" + idKitLavorazione + ".json");
            // if (file != null) {
            // var item = file.records.find(f => f.recordInTracciato["Referenza.Codice"] == me.refSelected.codice);
            // console.log(item);
            // if (item != null) {

            me.getSchedaRef(me.refSelected.codiceGruppo, (error, schedaRef) => {
                //writeDebugMessageForCrash("Scheda ref RESULT Returned");

                console.log("Scheda ref RESULT Returned");
                console.log(error);
                //I20-1063: nel frattempo e' arrivata un'altra selezione (anche multipla): questa
                //scheda non e' piu' quella da mostrare.
                if (me.refSelected !== ref) {
                    console.warn("Scheda ref di una selezione non piu' attuale");
                    me.setBusy(false);
                    return;
                }
                if (me.isInvalidated) {
                    //writeDebugMessageForCrash("La scheda 1 ref non è più valida");
                    console.warn("La scheda ref non è più valida");
                    messaggioUtente("Code SRF-02 La scheda ref non è più valida", "error");
                    hideLoading();
                    //writeDebugMessageForCrash("SetBusy false per invalidated");
                    me.setBusy(false);
                    //writeDebugMessageForCrash("Settato busy false per invalidated");
                    return;
                }
                console.log("step1");
                if (error != null) {
                    console.error("Errore durante la richiesta:", error);
                    //I20-1062: il motivo che arriva dal client HTTP si dice, invece di coprirlo con un messaggio generico.
                    var motivo = typeof error === "string" ? error : (error && error.message ? error.message : "");
                    messaggioUtente("Code SRF-03 Errore generico durante la richiesta" + (motivo ? ": " + motivo : ""), "error");
                    hideLoading();
                    me.setBusy(false);
                    return;
                }
                console.log("step2");
                if (schedaRef.error != null && schedaRef.error != "") {
                    if (schedaRef.errorCode == 8) {
                        me.selectSchedaRef(6);
                        jsIndexControls.changeSubMenu($("#refImage").attr("subTab"));
                        jsIndexControls.changeImage($("#refImage"));
                        return;
                    }
                    else {
                        console.error("Errore durante la richiesta:", schedaRef.error);
                        //I20-1062: error e' il messaggio breve; la traccia completa del server sta in dettaglio.
                        if (schedaRef.dettaglio) {
                            console.error("Dettaglio dell'errore del server:", schedaRef.dettaglio);
                        }
                        messaggioUtente("Code SRF-04 Errore sul server durante la richiesta: " + schedaRef.error, "error");
                        hideLoading();
                        me.setBusy(false);
                        return;
                    }
                }
                if (schedaRef.warn != null && schedaRef.warn != "") {
                    console.warn("Warn durante la richiesta:", schedaRef.warn);
                }
                console.log("step3");
                console.log(me.refSelected);
                if (!me.refSelected.item.isValid) {
                    console.log("step3_1");
                    //writeDebugMessageForCrash("La scheda ref non è più valida");
                    me.setInvalidated(true);
                    console.warn("La scheda 2 ref non è più valida");
                    messaggioUtente("Code SRF-02 La scheda ref non è più valida", "error");
                    hideLoading();
                    //writeDebugMessageForCrash("SetBusy false per invalidated 2");
                    me.setBusy(false);
                    //writeDebugMessageForCrash("Settato busy false per invalidated 2");
                    return;

                }

                console.log("Risultato ottenuto:");
                console.log(schedaRef);
                // Puoi ora usare `schedaRef` qui

                // me.setBusy(false);
                // console.log("SET BUSY FALSE");
                //writeDebugMessageForCrash("Scheda ref ottenuta correttamente");

                me.schedeRefDati = schedaRef.records;
                me.idRecordLavorazione = schedaRef.idRecInLavorazione;
                me.selectSchedaRef(1);
                jsIndexControls.changeSubMenu($("#refImage").attr("subTab"));
                jsIndexControls.changeImage($("#refImage"));
                //"Vai a Foto extra" dalla schermata delle segnalazioni: la scheda si apre su Foto extra.
                if (me.apriSuFotoExtra === true) {
                    me.apriSuFotoExtra = false;
                    me.vaiAFotoExtra();
                }
            }, me.refSelected.idRec, false, me.refSelected.idLavRec);
            // }
            // else {
            //     messaggioUtente("Elemento " + me.refSelected.codice + " non trovato nel tracciato", "error");
            //     indesignEvents.setBusy(false);
            //     hideLoading();
            // }
            // }
            // else {
            //     messaggioUtente("Errore durante la lettura del file listaKit" + idKitLavorazione + ".json", "error");
            //     indesignEvents.setBusy(false);
            //     hideLoading();
            // }

        } catch (error) {

            indesignEvents.setBusy(false);

            console.log(error);
            messaggioUtente("Code SRF-05 Errore generico durante l'inizializzazione della scheda ref: " + error.message, "error");
            hideLoading();
            me.setBusy(false);
        }
        finally {
            indesignEvents.setBusy(false);
        }
    },

    /// I20-1063: piu' box selezionati insieme. Si scaricano le schede di tutti, poi si apre la
    /// scheda della selezione multipla (mostraSchedaMultipla). Prima si apriva solo Raggruppa e
    /// restava in piedi la scheda del box selezionato prima: Fix ed Elimina agivano sul primo box
    /// della selezione, le altre voci su nessuno.
    async initMultiSchedaRef(refs) {
        showLoading("Caricamento scheda...");
        let me = this;
        try {
            me.multiSelection = refs;
            me.multiSchedeRef = [];
            me.boxSelezioneMultipla = [];
            //Raggruppa lo rimostra mostraSchedaMultipla, e solo se i box sono tutti impaginati: non
            //deve restare quello della selezione di prima mentre arrivano le schede.
            $("#raggruppaImage").hide();
            indesignEvents.setBusy(true);
            var listaCodiciGruppo = [];
            var listaIdRec = [];
            //TASK-22d7fad2: l'idLavRec dei box derivati della selezione, 0 per gli altri.
            var listaIdLavRec = [];
            $("#editReferenza").empty();
            for (let i = 0; i < refs.length; i++) {
                listaCodiciGruppo.push(refs[i].codiceGruppo);
                listaIdLavRec.push(me.idLavRecDelDettaglio(refs[i]));

                var idRec = null;
                if (refs[i].idRec != null && refs[i].idRec !== "" && !isNaN(parseInt(refs[i].idRec))) {
                    idRec = parseInt(refs[i].idRec);
                }
                else if (refs[i].IdRec != null && refs[i].IdRec !== "" && !isNaN(parseInt(refs[i].IdRec))) {
                    idRec = parseInt(refs[i].IdRec);
                }

                listaIdRec.push(idRec);
            }

            await getSchedeRefsMassivo(listaCodiciGruppo, listaIdRec, function (error, schedeRefs) {
                //Nel frattempo la selezione e' cambiata: queste schede non servono piu'.
                if (me.multiSelection !== refs) {
                    return;
                }

                if (error) {
                    console.error("Errore durante la richiesta:", error);
                    messaggioUtente("Code SRF-03 Errore generico durante la richiesta: " + error.message, "error");
                    hideLoading();
                    return;
                }

                console.log("Risultato ottenuto:", schedeRefs);

                //Le schede arrivano nell'ordine dei codici chiesti, cioe' della selezione.
                var schede = Array.isArray(schedeRefs) ? schedeRefs : [];
                me.multiSchedeRef = [];
                me.boxSelezioneMultipla = [];
                for (let i = 0; i < refs.length; i++) {
                    var scheda = schede[i] || {};
                    var records = Array.isArray(scheda.records) ? scheda.records : [];
                    me.multiSchedeRef.push(records);
                    me.boxSelezioneMultipla.push({ dettaglio: refs[i], records: records, errorCode: scheda.errorCode, error: scheda.error });
                }

                me.mostraSchedaMultipla();
            }, listaIdLavRec);
        }
        catch (error) {

            indesignEvents.setBusy(false);

            console.log(error);
            hideLoading();
        }
        finally {
            indesignEvents.setBusy(false);
        }
    },

    /* ---- I20-1063: la scheda della selezione multipla ---- */

    /// Vero mentre il pannello mostra la scheda della selezione multipla.
    inSelezioneMultipla: false,

    /// I box della selezione multipla nell'ordine della selezione: { dettaglio, records,
    /// errorCode, error }. dettaglio e' quello di events.js (item, codiceGruppo, idRec, pagRef...),
    /// records la sua scheda, vuota per un box da ricollegare.
    boxSelezioneMultipla: [],

    /// Le azioni sul box della selezione multipla, come le restituisce
    /// cambiStrutturali.azioniDellaSelezione, e se fra i box c'e' un gruppo.
    azioniSelezioneMultipla: [],
    azioniDiGruppoSelezioneMultipla: false,

    STATI_SELEZIONE_MULTIPLA: {
        impaginati: "impaginati",
        daRicollegare: "daRicollegare",
        misti: "misti",
        nonLeggibili: "nonLeggibili"
    },

    /// Come stanno i box selezionati, dalle loro schede. Il codice 8 (CodArticoloNonTrovato) vuol
    /// dire box da ricollegare, come per un box solo; una scheda senza record e senza quel codice
    /// non si e' potuta leggere, e allora la selezione non si apre.
    statoDellaSelezioneMultipla(schede) {
        const elenco = Array.isArray(schede) ? schede : [];
        const stati = this.STATI_SELEZIONE_MULTIPLA;

        if (elenco.length === 0) {
            return stati.nonLeggibili;
        }

        const daRicollegare = elenco.filter(s => s != null && s.errorCode == 8).length;
        const leggibili = elenco.filter(s => s != null && s.errorCode != 8 && Array.isArray(s.records) && s.records.length > 0).length;

        if (daRicollegare + leggibili < elenco.length) {
            return stati.nonLeggibili;
        }
        if (daRicollegare === 0) {
            return stati.impaginati;
        }
        if (leggibili === 0) {
            return stati.daRicollegare;
        }
        return stati.misti;
    },

    /// Il primario fra i record di una scheda, o null.
    primarioDeiRecords(records) {
        return (Array.isArray(records) ? records : []).find(
            r => r != null && r.recordInTracciato != null && r.recordInTracciato.StatoSelezione == 1) || null;
    },

    /// Codice e descrizione di un box selezionato, per l'elenco della scheda e delle conferme. La
    /// descrizione e' quella del primario, o quella di gruppo se il gruppo ne ha una, come nella
    /// lista dei filtri; senza scheda resta vuota.
    voceDellaSelezioneMultipla(dettaglio, records) {
        const lista = (Array.isArray(records) ? records : []).filter(r => r != null && r.recordInTracciato != null);
        const primario = this.primarioDeiRecords(lista) || lista[0] || null;

        let codice = dettaglio != null && dettaglio.codiceGruppo != null ? String(dettaglio.codiceGruppo) : "";
        let descrizione = "";

        if (primario != null) {
            const rec = primario.recordInTracciato;
            if (codice === "" && rec["Scatto.CodiceGruppo"] != null) {
                codice = String(rec["Scatto.CodiceGruppo"]);
            }
            const diGruppo = rec["Referenza.Codice"] != rec["Scatto.CodiceGruppo"];
            const fonte = diGruppo && rec.descrizione_gruppo != null ? rec.descrizione_gruppo : rec;
            descrizione = [fonte["Descrizioni.Descrizione1"], fonte["Descrizioni.Descrizione2"]]
                .filter(d => d != null && String(d).trim() !== "")
                .map(d => String(d).trim())
                .join(" ");
        }

        //TASK-22d7fad2: un derivato si riconosce nell'elenco.
        if (this.idLavRecDelDettaglio(dettaglio) > 0) {
            descrizione = ("[derivato] " + descrizione).trim();
        }

        return { codice: codice, descrizione: descrizione };
    },

    /// TASK-22d7fad2: cosa si dice quando fra i box selezionati ci sono dei derivati.
    testoDerivatiInSelezioneMultipla(codici) {
        const elenco = (Array.isArray(codici) ? codici : []).map(c => String(c == null ? "" : c)).filter(c => c !== "");
        if (elenco.length <= 1) {
            return "Code SRF-168 Il box " + (elenco[0] || "") + " e' un derivato e non puo' essere alterato con una multi selezione";
        }
        return "Code SRF-168 I box " + elenco.join("; ") + " sono derivati e non possono essere alterati con una multi selezione";
    },

    /// TASK-22d7fad2: se fra i box della selezione multipla c'e' un derivato.
    selezioneConDerivati() {
        return (this.boxSelezioneMultipla || []).some(b => b != null && this.idLavRecDelDettaglio(b.dettaglio) > 0);
    },

    /// Le voci di tutti i box della selezione multipla, nell'ordine della selezione.
    vociSelezioneMultipla() {
        return (this.boxSelezioneMultipla || []).map(b => this.voceDellaSelezioneMultipla(b.dettaglio, b.records));
    },

    /// Il riepilogo di un'operazione fatta box per box. esiti: [{ voce, ok, motivo }]. Restituisce
    /// { tipo, testo }: success se sono riusciti tutti, error se nessuno, warning altrimenti, con
    /// i box non riusciti e il loro motivo.
    riepilogoSelezioneMultipla(operazione, esiti) {
        const elenco = Array.isArray(esiti) ? esiti : [];
        const riusciti = elenco.filter(e => e != null && e.ok === true).length;
        const falliti = elenco.filter(e => e == null || e.ok !== true);

        let testo = operazione + ": " + riusciti + " box su " + elenco.length;
        if (falliti.length === 0) {
            return { tipo: "success", testo: testo };
        }

        testo += ". Non riusciti: " + falliti.map(e => {
            const codice = e != null && e.voce != null && e.voce.codice ? e.voce.codice : "?";
            const motivo = e != null && e.motivo != null && String(e.motivo) !== "" ? String(e.motivo) : "motivo sconosciuto";
            return codice + " (" + motivo + ")";
        }).join("; ");

        return { tipo: riusciti === 0 ? "error" : "warning", testo: testo };
    },

    /// Nasconde o rimostra le voci che la selezione multipla non offre, segnate nel markup con
    /// data-selezione-multipla="nascosta": le voci del sottomenu' e, nel piede, i contenitori delle
    /// icone, cosi' le icone che restano si avvicinano. Ogni voce torna com'era prima (il display
    /// in linea si tiene da parte, perche' i contenitori del piede sono flex). Sgruppa non torna
    /// da qui: lo mostra la scheda di un box solo, e solo per un gruppo.
    impostaVociSelezioneMultipla(attiva) {
        this.inSelezioneMultipla = attiva === true;

        $('[data-selezione-multipla="nascosta"]').each(function () {
            const voce = $(this);
            if (attiva) {
                if (voce.attr("data-display-prima") == null) {
                    voce.attr("data-display-prima", this.style.display || "");
                }
                this.style.display = "none";
            }
            else {
                const prima = voce.attr("data-display-prima");
                voce.removeAttr("data-display-prima");
                if (prima != null && voce.attr("id") !== "sgruppa") {
                    this.style.display = prima;
                }
            }
        });
    },

    /// Esce dalla selezione multipla, se c'era: le voci tornano e i box si dimenticano.
    esciDaSelezioneMultipla() {
        if (this.inSelezioneMultipla) {
            this.impostaVociSelezioneMultipla(false);
        }
        this.boxSelezioneMultipla = [];
        this.azioniSelezioneMultipla = [];
        this.azioniDiGruppoSelezioneMultipla = false;
        this.noRenderPiuBox = null;
    },

    /// La scheda della selezione multipla. Con tutti i box impaginati offre le azioni sul box
    /// comuni, Elimina, Reimpagina e Raggruppa; con tutti i box da ricollegare il solo Ricollega; con
    /// box dell'uno e dell'altro tipo, o con schede non leggibili, non si apre ne' la scheda ne'
    /// Raggruppa, e lo dice. Il titolo dice quanti
    /// box sono, e sotto c'e' l'elenco dei box.
    async mostraSchedaMultipla() {
        let me = this;
        try {
            const schede = me.boxSelezioneMultipla || [];
            const stati = me.STATI_SELEZIONE_MULTIPLA;
            const stato = me.statoDellaSelezioneMultipla(schede);
            //Vale per questa rilettura soltanto.
            const riapriFotoExtra = me.riapriFotoExtraPiuBox === true;
            me.riapriFotoExtraPiuBox = false;

            me.resetInitSchedaRef();

            //TASK-22d7fad2: un box derivato non si lavora in selezione multipla: da li' partono
            //operazioni che cambiano anche l'originale. La selezione non si apre, e si dice quale box.
            const derivatiSelezionati = me.boxSelezioneMultipla.filter(b => b != null && me.idLavRecDelDettaglio(b.dettaglio) > 0);
            if (derivatiSelezionati.length > 0) {
                me.impostaVociSelezioneMultipla(false);
                $("#refImage").hide();
                $("#raggruppaImage").hide();
                messaggioUtente(me.testoDerivatiInSelezioneMultipla(derivatiSelezionati.map(b => b.dettaglio != null ? b.dettaglio.codiceGruppo : "")), "warning", false, 8);
                jsIndexControls.changeSubMenu($("#homeImage").attr("subTab"));
                jsIndexControls.changeImage($("#homeImage"));
                return;
            }

            if (stato === stati.misti || stato === stati.nonLeggibili) {
                me.impostaVociSelezioneMultipla(false);
                $("#refImage").hide();
                $("#raggruppaImage").hide();
                if (stato === stati.misti) {
                    messaggioUtente("Code SRF-134 Fra i box selezionati ci sono sia box da ricollegare sia box impaginati: la selezione multipla non si apre. Selezionare solo box da ricollegare o solo box impaginati", "warning", false, 8);
                }
                else {
                    const nonLetti = schede
                        .filter(s => s == null || (s.errorCode != 8 && !(Array.isArray(s.records) && s.records.length > 0)))
                        .map(s => me.voceDellaSelezioneMultipla(s ? s.dettaglio : null, null).codice + (s && s.error ? " (" + s.error + ")" : ""));
                    messaggioUtente("Code SRF-135 La selezione multipla non si apre: scheda non leggibile per " + nonLetti.join("; "), "error", false, 8);
                }
                //Ne' scheda ne' Raggruppa: il pannello torna come senza selezione.
                jsIndexControls.changeSubMenu($("#homeImage").attr("subTab"));
                jsIndexControls.changeImage($("#homeImage"));
                return;
            }

            //Raggruppa solo con tutti i box impaginati: un box da ricollegare non si raggruppa.
            if (stato === stati.impaginati) {
                $("#raggruppaImage").show();
                $("#raggruppa").attr("codiciConId", encodeURIComponent(JSON.stringify(me.getCodiciConIdFromMultiSelection(me.multiSelection))));
                me.SchermataRaggruppamento();
            }
            else {
                $("#raggruppaImage").hide();
            }

            me.impostaVociSelezioneMultipla(true);

            const voci = me.vociSelezioneMultipla();
            me.componiTitoloSelezioneMultipla(voci.length);
            $("#editReferenza").empty();
            $("#editReferenza").append(Modali.elencoBox(voci, true));

            if (stato === stati.daRicollegare) {
                me.interfacciaRicollegaSelezioneMultipla(voci.length);
            }
            else {
                await me.azioniSulBoxSelezioneMultipla();
            }

            $("#refImage").show();
            jsIndexControls.changeSubMenu($("#refImage").attr("subTab"));
            jsIndexControls.changeImage($("#refImage"));
            //I20-1063, lotto 3: dopo un'operazione di Foto extra la selezione si rilegge e la scheda
            //torna su Foto extra, non su Edit.
            if (riapriFotoExtra && stato === stati.impaginati) {
                const voceFotoExtra = $(".subTab5").find('img[tab="Tab7"]');
                jsIndexControls.openTab(null, "Tab7");
                jsIndexControls.changeImage(voceFotoExtra);
                await me.FotoExtraPanelPiuBox();
            }
            onresizeWindow();
        }
        catch (e) {
            console.error(e);
            messaggioUtente("Code SRF-136 La scheda della selezione multipla non si e' aperta: " + (e && e.message ? e.message : e), "error");
        }
        finally {
            hideLoading();
        }
    },

    /// Il titolo della scheda al posto del codice e del suo pulsante di copia.
    componiTitoloSelezioneMultipla(quanti) {
        $("#codiceRef").empty();
        $("#codiceRef").css({ "display": "flex", "align-items": "center", "flex": "1 1 auto", "min-width": "0", "overflow": "hidden" });
        const titolo = $('<span id="testoCodiceTitolo"></span>').text("Selezione multipla (" + quanti + " box)");
        titolo.css({ "flex": "1 1 auto", "min-width": "0", "overflow": "hidden", "white-space": "nowrap", "text-overflow": "ellipsis", "margin-left": "10px" });
        $("#codiceRef").append(titolo);
    },

    /// Le azioni sul box della selezione multipla: nella tendina quelle che valgono per tutti i box,
    /// e disattivate, col numero dei box che le ammettono, quelle che valgono solo per alcuni. I
    /// pannelli delle azioni scelte e la scelta gruppo/primario sono come nella scheda di un box.
    async azioniSulBoxSelezioneMultipla() {
        let me = this;
        me.azioniSelezioneMultipla = [];
        me.azioniDiGruppoSelezioneMultipla = false;

        if (cambiStrutturaliJs.getCambioStrutturalePath == null || !me.mostraAzioniStrutturaliInEdit()) {
            return;
        }

        const areaLav = ficoProcess.getAreaLavorazioneCorrente();
        const siglaArea = areaLav ? areaLav.sigla : null;
        const azioniPerBox = [];
        for (const b of me.boxSelezioneMultipla) {
            const box = b.dettaglio.item;
            let azioni = await cambiStrutturaliJs.getCambioStrutturalePath(me.primarioDeiRecords(b.records), box, siglaArea);
            const etichette = Utility.getAllFieldsInGroup(box).map(c => Utility.parseLabel(c.label));
            azioniPerBox.push((azioni || []).filter(a => cambiStrutturaliJs.azioneConCampiNelBox(a, etichette)));
        }

        const voci = cambiStrutturaliJs.azioniDellaSelezione(azioniPerBox);
        me.azioniSelezioneMultipla = voci;
        me.azioniDiGruppoSelezioneMultipla = me.boxSelezioneMultipla.some(b => {
            const primario = me.primarioDeiRecords(b.records);
            return primario != null && primario.recordInTracciato["Referenza.Codice"] != primario.recordInTracciato["Scatto.CodiceGruppo"];
        });

        if (voci.length === 0) {
            return;
        }

        const quantiBox = me.boxSelezioneMultipla.length;
        const divAzioni = $('<div id="edit_campi_offerta" style="margin-top: 14px; padding-top: 2px; border-top: 1px solid #5f5f5f;"></div>');
        divAzioni.append('<h3 style="color:white;">Azioni sul box</h3>');

        const spPicker = $("<sp-picker id=\"cmbActCambioStrutturaleMultipla\"></sp-picker>");
        const spMenu = $('<sp-menu slot="options"></sp-menu>');
        spMenu.append($('<sp-menu-item selected></sp-menu-item>').text("Seleziona un'azione").val("-1"));
        voci.forEach((voce, indice) => {
            if (voce.comune) {
                spMenu.append($('<sp-menu-item></sp-menu-item>').text(voce.titolo).val(String(indice)));
            }
            else {
                const quanti = voce.azioniPerBox.filter(a => a != null).length;
                spMenu.append($('<sp-menu-item disabled></sp-menu-item>').text(voce.titolo + " (" + quanti + " box su " + quantiBox + ")").val(String(indice)));
            }
        });
        spPicker.append(spMenu);

        spPicker.on("change", function () {
            const val = $(this).val();
            Menu.setPickerValue($("#cmbActCambioStrutturaleMultipla"), "-1", false);
            if (val == null || val === "" || val == "-1") {
                return;
            }
            me.aggiungiAzioneSelezioneMultipla(parseInt(val));
        });

        const testata = $("<div style=\"display:flex;\"></div>");
        const testataSinistra = $("<div style=\"width:50%;display:flex;\"></div>");
        const testataDestra = $("<div style=\"width:50%;text-align:right;display:flex;\"></div>");
        testataSinistra.append(spPicker);

        if (me.azioniDiGruppoSelezioneMultipla) {
            //Nasce nascosta, come nella scheda di un box: la mostra aggiornaTendinaOpzioniMultipla.
            const cmbModo = $("<sp-picker id=\"cmbTipoSalvataggioStrutturaleMultipla\" style=\"display:none;\">");
            cmbModo.on('change', function (e) {
                let val = e.target.selectedOptions[0]._properties.values().next().value;
                $(this).val(val);
            }).append(
                $("<sp-menu slot=\"options\"></sp-menu>")
                    .append("<sp-menu-item selected value=\"tutto\">Per tutto il gruppo</sp-menu-item>")
                    .append("<sp-menu-item value=\"primario\">Solo il primario</sp-menu-item>")
            );
            testataDestra.append(cmbModo);
        }

        const btnReset = $("<sp-action-buttom style=\"background-color: #f58ab2;border: 1px solid black;width: 100px;text-align: center;padding-top: 8px;cursor:pointer;margin-left:15px;\">RESET</sp-action-buttom>")
            .on('click', function () {
                $("#azioni_strutturali_multiple").empty();
                me.aggiornaTendinaOpzioniMultipla();
            });
        testataDestra.append(btnReset);

        testata.append(testataSinistra);
        testata.append(testataDestra);
        divAzioni.append(testata);
        divAzioni.append('<div id="azioni_strutturali_multiple" style="color:white;margin-top:15px;"></div>');
        $("#editReferenza").append(divAzioni);

        const salva = $('<sp-action-button id="salvaButton" style="color:lightgreen; margin-right:10px;">Applica ai box</sp-action-button>');
        salva.on('click', function () {
            me.applicaAzioniSelezioneMultipla();
        });
        $("#pulsantiExtra").empty();
        $("#pulsantiExtra").append(salva);
    },

    /// Il valore di un campo nei primari dei box selezionati, se e' lo stesso per tutti; "" se
    /// cambia da box a box o non c'e'.
    valoreComuneSelezioneMultipla(campo) {
        const chiave = Utility.replaceAll(campo, "$", ".");
        const valori = (this.boxSelezioneMultipla || []).map(b => {
            const primario = this.primarioDeiRecords(b.records);
            const v = primario != null ? primario.recordInTracciato[chiave] : null;
            return v == null ? "" : String(v);
        });
        return valori.length > 0 && valori.every(v => v === valori[0]) ? valori[0] : "";
    },

    /// Aggiunge il pannello di un'azione comune, con le sue istruzioni. Un valore da scrivere
    /// parte da quello dei box se e' lo stesso per tutti; un valore fisso che cambia da box a box
    /// si dice, e a ogni box va il suo.
    aggiungiAzioneSelezioneMultipla(indice) {
        let me = this;
        const voce = me.azioniSelezioneMultipla[indice];
        if (voce == null || !voce.comune) {
            return;
        }
        if ($("#azioni_strutturali_multiple").find('[data-azione="' + indice + '"]').length > 0) {
            return;
        }
        //Come nella scheda di un box (I20-1049): l'opzione gruppo/primario e' una sola per tutte le azioni.
        if (me.azioniDiGruppoSelezioneMultipla && cambiStrutturaliJs.opzioniComuni(me.azioniSelezioneMultiplaAggiunte().map(a => a.voce).concat([voce])).length == 0) {
            messaggioUtente("Code SRF-137 L'azione \"" + voce.titolo + "\" non si può applicare insieme a quelle già scelte: valgono per parti diverse del gruppo", "warning", false, 5);
            return;
        }

        const pannello = $('<div class="panel" style="width: 90%;margin: 0px auto;border: 1px solid #6e6e6e;border-radius: 6px;padding: 10px;margin-bottom: 10px;"></div>');
        pannello.attr("data-azione", String(indice));
        const intestazione = $('<div class="row" style="margin-bottom: 10px;"></div>');
        intestazione.append($('<div class="col" style="font-size: 13px;width:90%;"></div>').text(voce.titolo));
        const chiudi = $('<div class="col" style="width: 10%;text-align: center;margin-top: -10px;background-color: white;color: black;border-radius: 5px;margin-right: -5px;height: 20px; cursor:pointer;"><div style="margin-top: 3px;">X</div></div>');
        chiudi.on('click', function () {
            pannello.remove();
            me.aggiornaTendinaOpzioniMultipla();
        });
        intestazione.append(chiudi);
        pannello.append(intestazione);

        const azioniDeiBox = voce.azioniPerBox.filter(a => a != null);
        (azioniDeiBox[0].istruzioni || []).forEach((istruzione, i) => {
            const riga = $('<div class="row" style="display:block;"><div class="col" style="display:block;"></div></div>');
            const colonna = riga.find(".col");
            colonna.append($('<div style="color: white;width:100%;"></div>').text(istruzione.field));

            if (istruzione.valore == null) {
                const campo = $('<input type="text" class="fieldCambioStrutturaleMultipla singular-inputTextfield" data-sempre-nativo style="width: 90%; color: black; background-color:white;">');
                campo.attr("data-field", istruzione.field);
                campo.val(me.valoreComuneSelezioneMultipla(istruzione.field));
                colonna.append($('<div style="width:100%"></div>').append(campo));
            }
            else if (typeof istruzione.valore === "object") {
                const tendina = $("<sp-picker style=\"vertical-align:middle;\" class=\"fieldCambioStrutturaleMultipla\"></sp-picker>");
                tendina.attr("data-field", istruzione.field);
                const menuTendina = $('<sp-menu slot="options"></sp-menu>');
                istruzione.valore.forEach((v, n) => {
                    menuTendina.append($('<sp-menu-item' + (n === 0 ? " selected" : "") + '></sp-menu-item>').text(v).val(v));
                });
                tendina.append(menuTendina);
                tendina.val(istruzione.valore[0]);
                tendina.on('change', function (e) {
                    let val = e.target.selectedOptions[0]._properties.values().next().value;
                    $(this).val(val);
                });
                colonna.append(tendina);
            }
            else {
                const valori = azioniDeiBox.map(a => a.istruzioni && a.istruzioni[i] ? String(a.istruzioni[i].valore) : "");
                const uguali = valori.every(v => v === valori[0]);
                const fisso = $('<input type="text" class="singular-inputTextfield" data-sempre-nativo readonly style="width: 90%; color: black; background:#dcdc82;">');
                fisso.val(uguali ? valori[0] : "Diverso per ogni box");
                colonna.append($('<div style="width:100%"></div>').append(fisso));
            }

            pannello.append(riga);
        });

        //I20-1278: sotto i parametri, il confronto, come nella scheda di un box: dal valore dell'azione,
        //false se in uno dei box l'azione e' dichiarata senza confronto.
        const confrontoDiBase = CambiStrutturali.confrontoDaSaltare(azioniDeiBox.map(a => a.confronto)) ? "false" : "true";
        pannello.append(me.rigaConfrontoAzione("confrontoAzioneBoxMultipla", confrontoDiBase));

        $("#azioni_strutturali_multiple").append(pannello);
        me.aggiornaTendinaOpzioniMultipla();
        setTimeout(() => $("#Tab5").scrollTop($("#Tab5")[0].scrollHeight - $("#Tab5")[0].clientHeight), 50);
    },

    /// Le azioni aggiunte, nell'ordine dei pannelli: [{ indice, voce }].
    azioniSelezioneMultiplaAggiunte() {
        const voci = this.azioniSelezioneMultipla || [];
        return $("#azioni_strutturali_multiple").children(".panel").toArray()
            .map(el => {
                const indice = parseInt($(el).attr("data-azione"));
                return { indice: indice, voce: voci[indice] };
            })
            .filter(a => a.voce != null);
    },

    /// Come aggiornaTendinaOpzioniStrutturali: la scelta gruppo/primario si vede solo se fra i box
    /// c'e' un gruppo, con almeno un'azione aggiunta e piu' di un'opzione valida.
    aggiornaTendinaOpzioniMultipla() {
        const opzioni = cambiStrutturaliJs.opzioniComuni(this.azioniSelezioneMultiplaAggiunte().map(a => a.voce));
        $("#cmbTipoSalvataggioStrutturaleMultipla").css("display", this.azioniDiGruppoSelezioneMultipla && opzioni.length > 1 ? "" : "none");
    },

    /// L'opzione con cui applicare le azioni, come opzioneAzioniStrutturali.
    opzioneSelezioneMultipla() {
        if (!this.azioniDiGruppoSelezioneMultipla) {
            return null;
        }
        const opzioni = cambiStrutturaliJs.opzioniComuni(this.azioniSelezioneMultiplaAggiunte().map(a => a.voce));
        if (opzioni.length == 1) {
            return opzioni[0];
        }
        return $("#cmbTipoSalvataggioStrutturaleMultipla").val() || "tutto";
    },

    /// I parametri di Menabo/setCambioStrutturale per un box, come li compone
    /// preparaCambioStrutturale nella scheda di un box. azioniDelBox sono le azioni scelte nella
    /// forma di quel box; valori i valori scritti o scelti dall'operatore, per campo, che valgono
    /// per tutti i box. Un valore fisso resta quello del box. L'opzione "primario" vale solo per
    /// un gruppo.
    parametriAzioniDelBox(records, azioniDelBox, valori, opzione) {
        const enc = encodeURIComponent;
        const primo = records[0];
        const primario = this.primarioDeiRecords(records);
        const diGruppo = primario != null && primario.recordInTracciato["Referenza.Codice"] != primario.recordInTracciato["Scatto.CodiceGruppo"];
        const kAz = "azioni[0]";

        let params = "codiceGruppo=" + enc(primo.recordInTracciato["Scatto.CodiceGruppo"]);
        params += "&idRec=" + enc(primo.idRec);
        //TASK-22d7fad2: i record della scheda di un box derivato portano il suo idLavRec. Lo si
        //manda: Istanta rifiuta le azioni sul box per quel derivato, e lo dice per quel box.
        const idLavRec = DnaBox.idValido(primo.recordInTracciato["idLavRec"]);
        if (idLavRec > 0) {
            params += "&idLavRec=" + enc(idLavRec);
        }
        if (diGruppo && opzione == "primario") {
            params += "&" + kAz + ".codice=" + enc(primo.recordInTracciato["Referenza.Codice"]);
        }

        (azioniDelBox || []).forEach(azione => (azione && azione.istruzioni || []).forEach(istruzione => {
            const daOperatore = istruzione.valore == null || typeof istruzione.valore === "object";
            const valore = daOperatore ? (valori != null && valori[istruzione.field] != null ? valori[istruzione.field] : "") : istruzione.valore;
            params += "&" + kAz + ".attributi." + enc(istruzione.field) + "=" + enc(valore);
        }));

        //I20-1247: quali azioni sono, perche' il server legga nella configurazione se bloccano i campi.
        const idAzioni = CambiStrutturali.idAzioni(azioniDelBox);
        if (idAzioni !== "") {
            params += "&" + kAz + ".idAzioni=" + enc(idAzioni);
        }

        return params;
    },

    /// Applica le azioni scelte a tutti i box, uno dopo l'altro, e rifa' ogni box come la scheda di
    /// un box. Un box che non riesce non ferma gli altri: alla fine il riepilogo dice quali non
    /// sono riusciti e perche', e restano selezionati i box in pagina.
    async applicaAzioniSelezioneMultipla() {
        let me = this;
        const aggiunte = me.azioniSelezioneMultiplaAggiunte();
        if (aggiunte.length === 0) {
            messaggioUtente("Code SRF-138 Scegliere almeno un'azione da applicare ai box", "warning", false, 4);
            return;
        }

        const valori = {};
        $("#azioni_strutturali_multiple").find(".fieldCambioStrutturaleMultipla").each(function () {
            valori[$(this).attr("data-field")] = $(this).val();
        });
        const opzione = me.opzioneSelezioneMultipla();
        //I20-1278: con "confronto" a false in un'azione, ogni box rifatto resta com'e', senza confronto.
        const saltaConfronto = me.confrontoDaSaltare("#azioni_strutturali_multiple", "confrontoAzioneBoxMultipla");
        const boxes = (me.boxSelezioneMultipla || []).slice();
        const esiti = [];
        const finali = [];
        //IST-640: i box rifatti davvero, per il Report Integrita'.
        const rifatti = [];
        //Segnalazioni L2: le pagine dei box prima delle azioni, e i dna dei box usciti dal volantino.
        const pagineToccate = me.pagineDeiBox(boxes.map(b => b.dettaglio != null ? b.dettaglio.item : null));
        const tolti = [];

        try {
            for (let i = 0; i < boxes.length; i++) {
                const b = boxes[i];
                const voce = me.voceDellaSelezioneMultipla(b.dettaglio, b.records);
                indesignEvents.setBusy(true);
                showLoading("Azioni sul box " + (i + 1) + " di " + boxes.length);
                try {
                    pluginMiddleware.verificaListaAllineata(b.records);
                    const params = me.parametriAzioniDelBox(b.records, aggiunte.map(a => a.voce.azioniPerBox[i]), valori, opzione);
                    const esito = await me.cambioStrutturaleSulBox(params, b.dettaglio, null, saltaConfronto);
                    if (esito.box != null) {
                        finali.push(esito.box);
                        rifatti.push(esito.box);
                    }
                    else if (Array.isArray(esito.tolti)) {
                        tolti.push(...esito.tolti);
                    }
                    esiti.push({ voce: voce, ok: true });
                }
                catch (e) {
                    console.error("Azioni sul box " + voce.codice + ":", e);
                    esiti.push({ voce: voce, ok: false, motivo: e && e.message ? e.message : e });
                    finali.push(b.dettaglio.item);
                }
            }
        }
        finally {
            indesignEvents.setBusy(false);
            hideLoading();
        }

        const riepilogo = me.riepilogoSelezioneMultipla("Azioni sul box applicate", esiti);
        messaggioUtente("Code SRF-139 " + riepilogo.testo, riepilogo.tipo, false, 8);
        await me.avvisaReportDeiBoxRifatti(rifatti, "azioneSulBox");
        me.selezionaBoxDellaSelezioneMultipla(finali);
        //Segnalazioni L2: la schermata e l'icona si rileggono una volta per tutte le pagine toccate; le
        //righe dei box usciti dal volantino vanno fra i Risolti del report.
        me.aggiornaSchermataDopoOperazione(pagineToccate.concat(me.pagineDeiBox(finali)));
        await me.avvisaReportDeiBoxTolti(tolti, "uscitaVolantino");
    },

    /// Un cambio strutturale su un box della selezione: lo manda a Istanta e rifa' il box, come
    /// salvaCambioStrutturaleDo per il box della scheda. Si risolve con { box } (il box che resta
    /// in pagina, null se la referenza non va piu' impaginata) e fallisce col motivo.
    /// I20-1233: rifai, se c'e', rifa' il box al posto di impaginaBox e del confronto (il Report
    /// Correggo lo rifa' come Reimpagina box); restituisce il box che resta in pagina.
    /// I20-1278: saltaConfronto (il parametro "confronto" a false) lascia in pagina il box rifatto
    /// com'e', senza confronto; quello di prima va da parte come versione precedente.
    cambioStrutturaleSulBox(params, dettaglio, rifai = null, saltaConfronto = false) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequestClient();

            xhr.onload = async (objResult, parsed) => {
                try {
                    if (!parsed) {
                        objResult = JSON.parse(objResult);
                    }

                    if (!objResult.esito) {
                        if (objResult.dettaglio) {
                            console.error("Dettaglio dell'errore del server:", objResult.dettaglio);
                        }
                        reject(new Error(objResult.error || "salvataggio non riuscito"));
                        return;
                    }

                    const boxPrecedente = dettaglio.item;
                    const itemRef = objResult.item;
                    if (itemRef == null) {
                        //Segnalazioni L2: il dna del box, letto prima di toglierlo, per il Report Integrita'.
                        const tolti = this.dnaDeiBoxPerIlReport([boxPrecedente]);
                        //Come per un box solo: la referenza non va piu' impaginata.
                        if (boxPrecedente != null && boxPrecedente.isValid) {
                            boxPrecedente.remove();
                        }
                        //Il gruppo e' uscito dal volantino: passa nella sezione dei fuori volantino della lista.
                        await FuoriVolantino.aggiornaDopoUscita(params);
                        resolve({ box: null, tolti: tolti });
                        return;
                    }

                    if (boxPrecedente == null || !boxPrecedente.isValid) {
                        throw new Error("il box non c'e' piu' in pagina");
                    }
                    if (typeof rifai === "function") {
                        const boxRifatto = await rifai();
                        if (boxRifatto == null) {
                            throw new Error("il box non e' stato reimpaginato");
                        }
                        resolve({ box: boxRifatto });
                        return;
                    }
                    const bounds = misureDelBoxConLaBase(boxPrecedente);
                    const pagina = dettaglio.pagRef != null ? dettaglio.pagRef : boxPrecedente.parentPage;
                    if (pagina == null) {
                        throw new Error("impossibile trovare la pagina del box");
                    }

                    const meccanica = itemRef["codiceBox"].toString() != "" ? itemRef["codiceBox"].toString() : itemRef["combinazioneAssegnata"].toString();
                    CssFramework.richiediDiScaricareFramework();
                    const rifatto = await impaginaBox(meccanica, pagina, bounds, itemRef, pathLavorazione, [], 1);

                    let finale = rifatto != null ? rifatto.boxAggiunto : null;
                    if (finale == null) {
                        throw new Error("il box non e' stato reimpaginato");
                    }
                    if (boxPrecedente.isValid) {
                        //I20-1287: il box di prima si cancella se il plugin di agenzia lo chiede.
                        const esitoConfronto = await confronti.confrontoBox(boxPrecedente, finale, saltaConfronto === true, pluginMiddleware.azioniSenzaVersionePrecedente());
                        if (esitoConfronto != null && esitoConfronto.boxFinale != null) {
                            finale = esitoConfronto.boxFinale;
                        }
                    }
                    resolve({ box: finale });
                }
                catch (e) {
                    reject(e);
                }
            };

            xhr.onerror = function (motivo) {
                reject(new Error("richiesta non riuscita: " + XMLHttpRequestClient.testoErrore(motivo)));
            };

            xhr.send("Menabo/setCambioStrutturale/" + idKitLavorazione + "/0", params, "PUT", "application/x-www-form-urlencoded");
        });
    },

    /// Reimpagina tutti i box della selezione, dopo una conferma con il loro elenco. Un box che non
    /// riesce non ferma gli altri; alla fine il riepilogo, e restano selezionati i box rifatti.
    async reimpaginaSelezioneMultipla() {
        let me = this;
        const boxes = (me.boxSelezioneMultipla || []).slice();
        if (boxes.length === 0) {
            return;
        }
        if (me.statoDellaSelezioneMultipla(boxes) !== me.STATI_SELEZIONE_MULTIPLA.impaginati) {
            messaggioUtente("Code SRF-140 Reimpagina: i box selezionati non risultano impaginati, vanno prima ricollegati", "warning", false, 5);
            return;
        }

        const voci = boxes.map(b => me.voceDellaSelezioneMultipla(b.dettaglio, b.records));
        if (!(await Modali.confermaSuPiuBox("Reimpaginare questi " + boxes.length + " box?", voci))) {
            return;
        }

        //Segnalazioni L2: ogni box rifatto chiederebbe la lettura della sua pagina; si legge una volta alla fine.
        await me.conLettureSegnalazioniRinviate(async () => {
            const esiti = [];
            const finali = [];
            const pagineToccate = me.pagineDeiBox(boxes.map(b => b.dettaglio != null ? b.dettaglio.item : null));
            try {
                for (let i = 0; i < boxes.length; i++) {
                    indesignEvents.setBusy(true);
                    showLoading("Reimpaginazione del box " + (i + 1) + " di " + boxes.length);
                    try {
                        const esito = await me.rifaiBox(boxes[i].records, boxes[i].dettaglio.item);
                        const nuovo = esito != null ? (esito.boxFinale || esito.boxAggiunto) : null;
                        if (nuovo == null) {
                            throw new Error("il box non e' stato reimpaginato");
                        }
                        finali.push(nuovo);
                        esiti.push({ voce: voci[i], ok: true });
                    }
                    catch (e) {
                        console.error("Reimpagina " + voci[i].codice + ":", e);
                        esiti.push({ voce: voci[i], ok: false, motivo: e && e.message ? e.message : e });
                    }
                }
            }
            finally {
                indesignEvents.setBusy(false);
                hideLoading();
            }

            const riepilogo = me.riepilogoSelezioneMultipla("Box reimpaginati", esiti);
            messaggioUtente("Code SRF-141 " + riepilogo.testo, riepilogo.tipo, false, 8);
            await me.avvisaReportDeiBoxRifatti(finali, "reimpaginaPagina");
            me.selezionaBoxDellaSelezioneMultipla(finali);
            me.aggiornaSchermataDopoOperazione(pagineToccate.concat(me.pagineDeiBox(finali)));
        });
    },

    /// Il Ricollega della selezione multipla, quando tutti i box sono da ricollegare.
    interfacciaRicollegaSelezioneMultipla(quanti) {
        let me = this;
        const bottone = $('<sp-action-button id="ricollegaButton" style="color:lightgreen; margin-top:10px;"></sp-action-button>').text("Ricollega " + quanti + " box");
        $("#editReferenza").append('<div style="color:white; margin-top:10px;">I box selezionati non risultano al momento impaginati, tentare il ricollegamento?</div>');
        $("#editReferenza").append(bottone);
        bottone.on("click", function () {
            me.ricollegaSelezioneMultipla();
        });
    },

    /// Ricollega i box uno dopo l'altro, come il Report Integrita' (ricollegaBoxImpaginatoAttendendo),
    /// scrivendo nel box il record scelto dal server. Una referenza che chiede la clonazione si
    /// ricollega dalla scheda del suo box: qui risulta non riuscita, col motivo.
    async ricollegaSelezioneMultipla() {
        let me = this;
        const boxes = (me.boxSelezioneMultipla || []).slice();
        const esiti = [];
        const finali = [];

        try {
            for (let i = 0; i < boxes.length; i++) {
                const item = boxes[i].dettaglio.item;
                const voce = me.voceDellaSelezioneMultipla(boxes[i].dettaglio, boxes[i].records);
                indesignEvents.setBusy(true);
                showLoading("Ricollegamento del box " + (i + 1) + " di " + boxes.length);

                const esito = await me.ricollegaBoxImpaginatoAttendendo(item);
                (esito.messaggi || []).forEach(avviso => {
                    if (avviso != null && avviso.testo) {
                        messaggioUtente(avviso.testo, avviso.tipo, false, 5);
                    }
                });

                if (esito.esito === "ricollegato") {
                    if (item != null && item.isValid) {
                        me.scriviIdRecNelDna(Utility.getDnaOfBox(item), esito.idRecSelezionato);
                    }
                    esiti.push({ voce: voce, ok: true });
                }
                else {
                    esiti.push({ voce: voce, ok: false, motivo: esito.messaggio });
                }
                if (item != null && item.isValid) {
                    finali.push(item);
                }
            }
        }
        finally {
            indesignEvents.setBusy(false);
            hideLoading();
        }

        const riepilogo = me.riepilogoSelezioneMultipla("Box ricollegati", esiti);
        messaggioUtente("Code SRF-142 " + riepilogo.testo, riepilogo.tipo, false, 8);
        me.selezionaBoxDellaSelezioneMultipla(finali);
    },

    /// Rimette la selezione di InDesign sui box, che si rileggono come una selezione nuova: la
    /// scheda si riapre con i dati di adesso.
    selezionaBoxDellaSelezioneMultipla(boxes) {
        try {
            const validi = (boxes || []).filter(b => b != null && b.isValid);
            indesignEvents.resetLastSelection();
            app.selection = validi.length > 0 ? validi : [];
        }
        catch (e) {
            console.error("Selezione dei box non ripristinata:", e);
        }
    },

    //I20-1121: ignoraInvalidazione serve al ricontrollo del report affiancato, che rilegge la scheda
    //quando l'operatore ha gia' lasciato il box (e la scheda del pannello e' stata invalidata).
    /// La referenza di un box per i fix (foto, CssFramework), dalle schede in memoria: la primaria
    /// attuale del gruppo. L'idRec del DNA e' quello della primaria all'impaginazione e identifica il
    /// box, non la sua primaria: dopo un cambio da Foto P/S la primaria ha un altro idRec. Le schede
    /// sono quelle del box se fra le referenze del gruppo c'e' quella dell'idRec, in qualunque stato;
    /// cosi' due impaginazioni dello stesso gruppo (main e soci) restano distinte. Senza idRec vale la
    /// primaria del gruppo. Null se le schede non sono di questo box. Pura.
    ///
    /// IST-454: un box derivato ha lo stesso codice gruppo e idRec dell'originale. Contano solo le
    /// schede con l'idLavRec del box (Istanta lo scrive nei record della scheda di un derivato; 0 per
    /// l'originale): con la scheda dell'altro box in memoria il fix non ne prende i meta.
    primariaDelBox(schede, codiceGruppo, idRecBox, idLavRecBox = 0) {
        if (!Array.isArray(schede) || codiceGruppo == null || String(codiceGruppo) === "") {
            return null;
        }
        const idLavRec = DnaBox.idValido(idLavRecBox);
        const delGruppo = schede.filter(s => s != null && s.recordInTracciato != null
            && s.recordInTracciato["Scatto.CodiceGruppo"] != null
            && s.recordInTracciato["Scatto.CodiceGruppo"].toString() == String(codiceGruppo)
            && DnaBox.idValido(s.recordInTracciato.idLavRec) === idLavRec);
        const idRec = idRecBox != null && idRecBox !== "" && !isNaN(parseInt(idRecBox)) ? parseInt(idRecBox) : null;
        if (idRec != null && !delGruppo.some(s => (this.idRecDelRecord(s.recordInTracciato) ?? this.idRecDelRecord(s)) === idRec)) {
            return null;
        }
        const primaria = delGruppo.find(s => s.recordInTracciato.StatoSelezione == 1);
        return primaria != null ? primaria.recordInTracciato : null;
    },

    /// La primaria dalla risposta di getSchedaRef ({ records: [...] }): il suo recordInTracciato, con
    /// le etichette. Null se la risposta non ha record o non ha una primaria. Pura.
    primariaDellaRisposta(risposta) {
        if (risposta == null || !Array.isArray(risposta.records)) {
            return null;
        }
        const primaria = risposta.records.find(r => r != null && r.recordInTracciato != null && r.recordInTracciato.StatoSelezione == 1);
        return primaria != null ? primaria.recordInTracciato : null;
    },

    /// L'idRec di un record della scheda, come getIdRecFromItemRef (indexNew).
    idRecDelRecord(record) {
        if (record == null) {
            return null;
        }
        const valore = record.idRec != null ? record.idRec : record.IdRec;
        return valore != null && !isNaN(parseInt(valore)) ? parseInt(valore) : null;
    },

    /// TASK-22d7fad2: idLavRec e' l'Id della riga di un box derivato (0 per gli altri box): con
    /// quello Istanta compone la scheda con i meta del derivato, non con quelli dell'originale.
    getSchedaRef(codiceGruppo, callback, idRec = 0, ignoraInvalidazione = false, idLavRec = 0) {
        let me = this;

        var xhr = new XMLHttpRequestClient();

        xhr.onload = async (objResult, parsed) => {
            try {

                if (me.isInvalidated && !ignoraInvalidazione) {
                    console.warn("La scheda ref non è più valida");
                    callback("La scheda ref non è più valida", null);
                    return;
                }

                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    } catch (e) {
                        messaggioUtente("Code SRF-06 Errore durante il parsing della risposta: " + e.message, "error");
                        //TASK-77c2d9c3: chi aspetta la scheda (getSchedaRefAsync) deve saperlo, o resta fermo.
                        callback(e, null);
                        return;
                    }
                }
                // Chiamata alla callback con il risultato ottenuto
                if (callback) {
                    try {
                        callback(null, objResult); // Passiamo `null` come primo argomento per indicare che non c'è errore
                    } catch (e) {
                        console.error(e);
                        messaggioUtente("Code SRF-07 Errore generico durante l'elaborazione del risultato: " + e.message, "error");
                        this.isBusy = false;
                    }
                }
            } catch (e) {
                // Gestione dell'errore e chiamata alla callback con l'errore
                if (callback) {
                    callback(e, null);
                }
            }
        };

        xhr.onerror = function (e) {
            // Gestione degli errori di rete e chiamata alla callback con l'errore
            if (callback) {
                callback(e, null);
            }
        };

        // Esegui la richiesta GET
        var formData = new FormData();
        formData.append("codiceGruppo", codiceGruppo);
        formData.append("idRec", idRec);
        formData.append("idLavRec", DnaBox.idValido(idLavRec));

        xhr.send("Menabo/getSchedaRef/" + idKitLavorazione + "/" + false, formData, "PUT");
    },

    async selectSchedaRef(enumSchede) {
        console.log("SELECT SCHEDA REF " + enumSchede);
        //writeDebugMessageForCrash("SELECT SCHEDA REF " + enumSchede);

        let me = this;
        //I20-1063, lotto 3: con piu' box selezionati Foto extra vale per tutti.
        if (enumSchede == 3 && this.inSelezioneMultipla) {
            await me.FotoExtraPanelPiuBox();
            return;
        }
        if (enumSchede != 6) {
            //in questo caso la scheda ref non c'è ed è normale perchè dobbiamo ricollegarla
            if (this.refSelected == null || this.schedeRefDati.length == 0) {

                me.setBusy(false);
                console.log("SET BUSY FALSE");

                hideLoading();
                return;
            }
        }
        switch (enumSchede) {
            case 1:
                await me.attivaSchermateReferenza(this.refSelected.meccanica, this.refSelected.item, this.refSelected.pagRef);
                break;
            case 2:
                me.EditFotoPrimarieSecondarie(this.refSelected.item);
                break;
            case 3:
                me.FotoExtraPanel(this.refSelected.item);
                break;
            case 4:
                me.suddividiGruppo();
                break;
            case 5:
                me.CambiaStrutturaDato(this.refSelected.item);
                break;
            case 6:
                me.interfacciaRicollegamentoBoxImpaginato(this.refSelected.item);
                break;
            default:
                console.error("Scheda non trovata");
                break;
        }

        me.setBusy(false);
        console.log("SET BUSY FALSE");
    },

    interfacciaRicollegamentoBoxImpaginato(box) {
        this.resetInitSchedaRef();
        var dna = Utility.getDnaOfBox(box);
        if(dna == null){
            messaggioUtente("Code SRF-17.5 Impossibile ricollegare il box, non è stato possibile leggere il dna del box.", "error");
            return;
        }
        //leggiamo il codice gruppo dalla base
        var codice = dna.codice_gruppo;

        this.componiTitoloCodice(codice);

        //creiamo un piccolo pulsante da appendere a $("#editReferenza") con scritto ricollega, sopra una didascalia con scritto "Il box non risulta al momento impaginato, tentare il ricollegamento?"
        var ricollegaButton = $('<sp-action-button id="ricollegaButton" style="color:lightgreen; margin-top:10px;">Ricollega</sp-action-button>');
        $("#editReferenza").append('<div style="color:white; margin-top:10px;">Il box non risulta al momento impaginato, tentare il ricollegamento?</div>');
        $("#editReferenza").append(ricollegaButton);

        ricollegaButton.on("click", async function () {
            schedaRef.ricollegaBoxImpaginato(box);
        });

        indesignEvents.setBusy(false);
        hideLoading();
        onresizeWindow();

    },

    /// Riaggancia un box impaginato alla sua referenza. Gli esiti che il server manda indietro
    /// si leggono con ricollegaEsiti.js, che e' verificabile.
    async ricollegaBoxImpaginato(box, externalCall = false, codiceGruppo = null) {
        try {
            var dna = null;
            if(box != null && box.isValid){
                dna = Utility.getDnaOfBox(box);
            }
            //se il codiceGruppo è definito vuol dire che non abbiamo un box di riferimento
            if (dna == null /*codiceGruppo == null */) {
                //controlliamo se box è valido
                if (box!=null && !box.isValid) {
                    //proviamo a guardare se his.refSelected.item è valido
                    if (this.refSelected.item.isValid) {
                        box = this.refSelected.item;
                        dna = Utility.getDnaOfBox(box);
                    }
                    else {
                        //infine controlliamo come ultima risorsa la selezione dell'utente, se è un singolo elemento e se è valido lo prendiamo come box
                        if (app.selection.length == 1 && app.selection[0].isValid) {
                            box = app.selection[0];
                            dna = Utility.getDnaOfBox(box);
                        }
                        else {
                            console.error("Code SRF-08 Impossibile ricollegare il box, non è stato possibile identificare il box da ricollegare. Deselezionare e riselezionare solo il box interessato.");
                            messaggioUtente("Code SRF-08 Impossibile ricollegare il box, non è stato possibile identificare il box da ricollegare. Deselezionare e riselezionare solo il box interessato.", "error");
                            return;
                        }
                    }
                }
    
                //controlliamo se box ha la base
                // var base = Utility.getFieldByLabel("base", box);
                // if (base == null) {
                //     console.error("Code SRF-09 Impossibile ricollegare il box, non è stata trovata la base nell'elemento selezionato.");
                //     messaggioUtente("Code SRF-09 Impossibile ricollegare il box, non è stata trovata la base nell'elemento selezionato.", "error");
                //     return;
                // }
    
                // //leggiamo il codice gruppo dalla base
                // var codiceGruppo = base.label.split("$")[3];
                // if (codiceGruppo == null || codiceGruppo == "") {
                //     console.error("Code SRF-10 Impossibile ricollegare il box, non è stato possibile leggere il codice gruppo dalla base.");
                //     messaggioUtente("Code SRF-10 Impossibile ricollegare il box, non è stato possibile leggere il codice gruppo dalla base.", "error");
                //     return;
                // }
            }

            codiceGruppo = codiceGruppo != null ? codiceGruppo : dna.codice_gruppo;

            //chiediamo conferma all'utente se vuole ricollegare il box al codice letto
            if (externalCall || await Modali.confirm("Ricollegare il box al codice gruppo " + codiceGruppo + "?")) {
                if(!externalCall){
                    indesignEvents.setBusy(true);
                    showLoading("Ricollegamento in corso...");
                }
                // Logica per ricollegare il box
                var xhr = new XMLHttpRequestClient();
                xhr.onload = async (objResult, parsed) => {
                    try {
                        console.log(objResult);
                        if (!parsed) {
                            objResult = JSON.parse(objResult);
                        }
                        if (objResult.error != null && objResult.error != "") {
                            messaggioUtente("Code SRF-13 Ricollegamento fallito: " + objResult.error, "error");
                            console.error("Code SRF-13 Ricollegamento fallito: " + objResult.error);
                            //I20-1069: la traccia completa del server, per chi guarda la console.
                            if (objResult.dettaglio) {
                                console.error("Dettaglio dell'errore del server:", objResult.dettaglio);
                            }
                        }
                        
                        if (objResult.codici.length > 0){
                            var element = objResult.codici[0];
                            var allElementGruppo = objResult.codici;

                            //I20-986: si riferisce l'esito di ogni elemento, non solo del primo, e
                            //soprattutto si mostra l'errore che il server scrive dentro al singolo:
                            //prima veniva letto solo l'errore generale, e un ricollegamento fallito
                            //passava per riuscito con la scheda che si aggiornava come se nulla fosse.
                            //I20-1280: con la pagina del box, per dire se Istanta registra la
                            //referenza su un'altra pagina.
                            var paginaDelBox = richiesta != null && richiesta.request != null ? richiesta.request.elementoDaRicollegare.pag : null;
                            for (var iEsito = 0; iEsito < allElementGruppo.length; iEsito++) {
                                var avviso = RicollegaEsiti.messaggioPerElemento(allElementGruppo[iEsito], paginaDelBox);
                                if (avviso != null) {
                                    messaggioUtente(avviso.testo, avviso.tipo, false, 5);
                                    if (avviso.tipo === "error") {
                                        console.error(avviso.testo);
                                    }
                                }
                            }

                            if(element.stato == 1 || element.stato == 2 || element.stato == 3){
                                if (!externalCall && box != null && box.isValid) {
                                    if (this.scriviIdRecNelDna(dna, objResult.idRecSelezionato)) {
                                        this.refSelected.idRec = objResult.idRecSelezionato;
                                    }

                                    this.initSchedaRef(this.refSelected);
                                }
                            }
                            else if (element.stato == 5){
                                //il messaggio l'ha gia' dato il giro sugli esiti
                            }
                            else if (element.stato == 7){
                                var skipImpaginazione = codiceGruppo != null;
                                this.gestisciRichiestaClonazione(element, objResult.idLavorazione, allElementGruppo, skipImpaginazione);
                            }
                        }

                        if (!externalCall) {
                            indesignEvents.setBusy(false);
                            hideLoading();
                        }
                    }
                    catch (e) {
                        indesignEvents.setBusy(false);
                        hideLoading();
                        messaggioUtente("Code SRF-14 Errore durante il parsing della risposta:" + e, "error");
                        return;
                    }
                }

                xhr.onreadystatechange = function () {
                    console.log(xhr);
                };

                //I20-1069: prima solo "error" in console: con Istanta spento il ricollegamento non diceva niente.
                xhr.onerror = function (motivo) {
                    indesignEvents.setBusy(false);
                    hideLoading();
                    messaggioUtente("Code SRF-126 Ricollegamento: richiesta non riuscita: " + XMLHttpRequestClient.testoErrore(motivo), "error");
                };
                //I20-1124: la richiesta la compone richiestaDiRicollegamento, che serve anche al
                //Report Integrita' (ricollegaBoxImpaginatoAttendendo).
                var richiesta = this.richiestaDiRicollegamento(box, dna, codiceGruppo);
                if (richiesta.errore != null) {
                    indesignEvents.setBusy(false);
                    hideLoading();
                    messaggioUtente(richiesta.errore, "error");
                    console.error("Code SRF-18 Box fuori pagina durante il ricollegamento del codice " + codiceGruppo);
                    return;
                }
                xhr.send("Menabo/ricollegaBox", richiesta.formData, "PUT");

            }

        }
        catch (e) {
            indesignEvents.setBusy(false);
            hideLoading();
            console.error("Code SRF-15 Si è verificato un errore durante il ricollegamento del box: " + e);
            messaggioUtente("Code SRF-15 Si è verificato un errore generico durante il ricollegamento del box: " + e.message, "error");
        }
    },

    /// I20-1124: la richiesta di Menabo/ricollegaBox per un box: canale e area della lavorazione,
    /// la pagina del box, codice gruppo e idRec. Un box fuori pagina (I20-986) da' un errore da
    /// dire, non una richiesta.
    richiestaDiRicollegamento(box, dna, codiceGruppo) {
        var canaleObj = ficoProcess.getCanaleLavorazioneCorrente();
        var canale = canaleObj != null ? canaleObj.sigla : "";
        var areaObj = ficoProcess.getAreaLavorazioneCorrente();
        var area = areaObj != null ? areaObj.sigla : "";

        var idRec = (dna != null && dna.idRec != null && dna.idRec !== "" && !isNaN(parseInt(dna.idRec))) ? parseInt(dna.idRec) : 0;
        //TASK-22d7fad2: un box derivato si ricollega solo alla sua riga.
        var idLavRec = DnaBox.idLavRecDi(dna);

        //I20-986: un box appoggiato fuori dalla pagina non ha una pagina, e chiederne il
        //nome faceva fallire tutto con l'errore generico, che non dice cosa fare. Si
        //riconosce il caso e lo si dice.
        var nomePagina = "1";
        if (box != null) {
            var paginaDelBox = null;
            try { paginaDelBox = box.parentPage; } catch (e) { paginaDelBox = null; }

            if (paginaDelBox == null) {
                return { errore: "Code SRF-18 Il box non si trova su una pagina del documento: spostalo nella pagina in cui deve stare e riprova il ricollegamento." };
            }

            nomePagina = paginaDelBox.name;
        }

        var formData = new FormData();
        var request = {
            idLavorazione: idKitLavorazione,
            canaleDiPartenza: canale,
            areaDiPartenza: area,
            rangePagine: nomePagina,
            elementoDaRicollegare: {
                codiceGruppo: codiceGruppo,
                idRec: idRec,
                idLavRec: idLavRec,
                pag: nomePagina,
                forzaloAllaPaginaIndicata: true,
            }
        }

        formData.append("stringRequest", JSON.stringify(request));
        return { formData: formData, request: request };
    },

    /// Dopo un ricollegamento il server puo' aver scelto un altro record: il suo idRec va nel dna
    /// del box, e nella label che lo porta. Restituisce true se l'ha cambiato. I20-1063: la usano
    /// il ricollegamento della scheda e quello della selezione multipla.
    scriviIdRecNelDna(dna, idRecSelezionato) {
        if (dna == null || idRecSelezionato == null || idRecSelezionato == 0 || idRecSelezionato == dna.idRec) {
            return false;
        }

        dna.idRec = idRecSelezionato.toString();
        if (dna.item != null) {
            //TASK-22d7fad2: cambia il record, non la riga di un derivato: l'idLavRec dello slot resta.
            let nuovaLabel = DnaBox.labelConIdRec(dna.item.label, dna.oldBoxFormat ? 4 : 5, idRecSelezionato);
            if (nuovaLabel != null) {
                dna.item.label = nuovaLabel;
            }
        }
        return true;
    },

    /// I20-1124: il ricollegamento come lo attende il Report Integrita' quando riporta in pagina
    /// una versione precedente: senza conferma, senza scheda e senza caricamento, e con l'esito
    /// restituito a chi chiama (RicollegaEsiti.esitoDellaRisposta). ricollegaBoxImpaginato invece
    /// manda la richiesta e torna subito, e l'esito lo mette nella scheda.
    ricollegaBoxImpaginatoAttendendo(box) {
        var me = this;
        return new Promise(function (resolve) {
            try {
                var dna = box != null && box.isValid ? Utility.getDnaOfBox(box) : null;
                if (dna == null) {
                    resolve({ esito: "errore", messaggio: "Code SRF-08 Impossibile ricollegare il box: dna non leggibile", messaggi: [] });
                    return;
                }
                var richiesta = me.richiestaDiRicollegamento(box, dna, dna.codice_gruppo);
                if (richiesta.errore != null) {
                    resolve({ esito: "errore", messaggio: richiesta.errore, messaggi: [] });
                    return;
                }
                var xhr = new XMLHttpRequestClient();
                xhr.onload = function (objResult, parsed) {
                    try {
                        if (!parsed) {
                            objResult = JSON.parse(objResult);
                        }
                        //I20-1280: con la pagina del box, come nel ricollegamento dalla scheda.
                        resolve(RicollegaEsiti.esitoDellaRisposta(objResult, richiesta.request.elementoDaRicollegare.pag));
                    }
                    catch (e) {
                        resolve({ esito: "errore", messaggio: "Code SRF-14 Errore durante il parsing della risposta: " + e, messaggi: [] });
                    }
                };
                xhr.onerror = function (motivo) {
                    resolve({ esito: "errore", messaggio: "Code SRF-126 Ricollegamento: richiesta non riuscita: " + XMLHttpRequestClient.testoErrore(motivo), messaggi: [] });
                };
                xhr.send("Menabo/ricollegaBox", richiesta.formData, "PUT");
            }
            catch (e) {
                resolve({ esito: "errore", messaggio: "Code SRF-15 Si è verificato un errore generico durante il ricollegamento del box: " + (e && e.message ? e.message : e), messaggi: [] });
            }
        });
    },

    gestisciRichiestaClonazione(element, idKitLavorazione, allElementGruppo, skipImpaginazione) {
        var me = this;

        me.preparaContenutoKitPerClonazione(idKitLavorazione, function (ok) {
            if (!ok) {
                messaggioUtente("Code SRF-16 Impossibile recuperare la lista del kit in lavorazione", "error", false, 5);
                return;
            }

            me.apriEMontaDialogClonaRecord(element, idKitLavorazione, allElementGruppo, skipImpaginazione);
        });
    },

    preparaContenutoKitPerClonazione(idKitLavorazione, callback) {
        var primoRecordKit = null;

        function getPrimoRecordDaGlobale() {
            if (
                typeof contenutoKitInLavorazione !== "undefined" &&
                contenutoKitInLavorazione &&
                contenutoKitInLavorazione.records &&
                Array.isArray(contenutoKitInLavorazione.records) &&
                contenutoKitInLavorazione.records.length > 0
            ) {
                return contenutoKitInLavorazione.records[0];
            }
            return null;
        }

        // 1) già disponibile
        primoRecordKit = getPrimoRecordDaGlobale();
        if (primoRecordKit) {
            callback(true);
            return;
        }

        // 2) provo a rileggere
        leggiContenutoKit(idKitLavorazione, true);

        primoRecordKit = getPrimoRecordDaGlobale();
        if (primoRecordKit) {
            callback(true);
            return;
        }

        // 3) provo a scaricare
        scaricaContenutoKit(idKitLavorazione, true, function () {
            leggiContenutoKit(idKitLavorazione, true);

            primoRecordKit = getPrimoRecordDaGlobale();
            if (primoRecordKit) {
                callback(true);
                return;
            }

            callback(false);
        }, true);
    },

    apriEMontaDialogClonaRecord(element, idKitLavorazione, allElementGruppo, skipImpaginazione) {
        selezioneClonazioneCorrente = null;
        var datiClonazione = element.riscontriInAltriTracciati || {};
        var suggeriti = this.costruisciSuggeritiAccorpati(datiClonazione);
        var tuttiRiscontri = Array.isArray(datiClonazione.tuttiRiscontri) ? datiClonazione.tuttiRiscontri : [];

        this.salvaSelezioneClonazione(null);

        Modali.apriModal("dialogClonaRecord", "Clona");

        this.montaBodyDialogClonaRecord(suggeriti, tuttiRiscontri, element, idKitLavorazione);
        this.montaFooterDialogClonaRecord(element, idKitLavorazione, allElementGruppo, skipImpaginazione);
    },

    costruisciSuggeritiAccorpati(datiClonazione) {
        let me = this;
        var mappaEtichette = {
            piuRecente: "più recente",
            stessaArea: "stessa area",
            stessaPromo: "stessa promo",
            stessoCanale: "stesso canale",
            stessoCanaleArea: "stesso canale e area"
        };

        var ordineLabel = ["piuRecente", "stessaPromo", "stessoCanaleArea", "stessaArea", "stessoCanale"];

        var gruppi = {};
        var output = [];

        ordineLabel.forEach(function (chiave) {
            var item = datiClonazione[chiave];
            if (!item) return;

            var keyUnivoca = (item.idPromo || "") + "_" + (item.idTracciato || "");
            if (!gruppi[keyUnivoca]) {
                gruppi[keyUnivoca] = {
                    key: keyUnivoca,
                    item: item,
                    labels: []
                };
                output.push(gruppi[keyUnivoca]);
            }

            gruppi[keyUnivoca].labels.push(mappaEtichette[chiave]);
        });

        output.forEach(function (g) {
            g.labelCompatta = me.compattaLabelSuggerite(g.labels);
        });

        return output;
    },

    compattaLabelSuggerite(labels) {
        if (!labels || labels.length === 0) return "";

        if (labels.length === 1) return labels[0];
        if (labels.length === 2) return labels[0] + " e " + labels[1];

        return labels.slice(0, labels.length - 1).join(", ") + " e " + labels[labels.length - 1];
    },

    montaBodyDialogClonaRecord(suggeriti, tuttiRiscontri, element, idKitLavorazione) {
        var $body = $("#bodyClonaRecord");
        $body.empty();
        let me = this;

        var html = "";
        html += "<div class='clona-record-wrapper' style='height:100%; display:flex; flex-direction:column; gap:8px; padding:10px; box-sizing:border-box; overflow:hidden;'>";

        html += "  <div style='padding:8px 10px; background:#f5f7fa; border:1px solid #d9e1ea; border-radius:8px; flex:0 0 auto;'>";
        html += "      <div style='font-size:16px; font-weight:bold; margin-bottom:2px;'>Da dove clonare</div>";
        html += "      <div style='font-size:12px; color:#666; line-height:1.3;'>Seleziona un suggerimento oppure scegli manualmente da tutti i riscontri trovati.</div>";
        html += "  </div>";

        html += "  <div id='clonaRecordSuggeritiContainer' style='display:flex; flex-wrap:wrap; gap:8px; flex:0 0 auto; align-content:flex-start;'></div>";

        html += "  <div style='padding:10px; border:1px solid #dcdcdc; border-radius:8px; background:#fff; flex:0 0 auto;'>";
        html += "      <div style='font-weight:bold; font-size:12px; margin-bottom:6px;'>Tutti i riscontri</div>";
        html += "      <select id='selectTuttiRiscontriClona' style='width:100%; padding:7px 8px; box-sizing:border-box;'>";
        html += "          <option value=''>Nessuna selezione</option>";
        html += "      </select>";
        html += "  </div>";

        html += "  <div id='clonaRecordDettaglioSelezione' style='flex:1 1 auto; min-height:90px; overflow:auto; padding:10px; border:1px solid #dcdcdc; border-radius:8px; background:#fcfcfc;'>";
        html += "      <div style='color:#777; font-size:12px;'>Nessun elemento selezionato.</div>";
        html += "  </div>";

        html += "</div>";

        $body.html(html);

        me.renderSuggeritiClona(suggeriti);
        me.renderSelectTuttiRiscontri(tuttiRiscontri);
        me.bindEventiDialogClonaRecord(suggeriti, tuttiRiscontri, element, idKitLavorazione);
    },

    renderSuggeritiClona(suggeriti) {
        let me = this;
        var $container = $("#clonaRecordSuggeritiContainer");
        $container.empty();

        if (!suggeriti || suggeriti.length === 0) {
            $container.append(
                "<div style='padding:10px; border:1px dashed #ccc; border-radius:8px; color:#777; background:#fafafa; font-size:12px;'>" +
                "Nessun suggerimento disponibile." +
                "</div>"
            );
            return;
        }

        suggeriti.forEach(function (s, index) {
            var item = s.item;
            var titolo = me.escapeHtml(s.labelCompatta);
            var promo = me.escapeHtml(item.promo || "");

            var card = "";
            card += "<div class='clona-suggerito-card' " +
                "data-index='" + index + "' " +
                "data-idpromo='" + (item.idPromo || "") + "' " +
                "data-idtracciato='" + (item.idTracciato || "") + "' " +
                "title='" + promo + "' " +
                "style='cursor:pointer; min-width:100px; max-width:240px; flex:1 1 auto; border:1px solid #d6dce5; border-radius:8px; background:#fff; padding:8px 10px; box-sizing:border-box; transition:all .15s; overflow:hidden;'>";

            card += "   <div style='font-size:12px; font-weight:bold; color:#2b5fab; margin-bottom:4px; line-height:1.2; word-break:break-word;'>" + titolo + "</div>";
            card += "   <div style='font-size:14px; font-weight:bold; line-height:1.25; word-break:break-word; overflow-wrap:anywhere;'>" + promo + "</div>";
            card += "</div>";

            $container.append(card);
        });
    },

    renderSelectTuttiRiscontri(tuttiRiscontri) {
        var $select = $("#selectTuttiRiscontriClona");
        $select.empty();

        $select.append(
            $("<option></option>")
                .val(-1)
                .text("Nessuna selezione")
        );

        (tuttiRiscontri || []).forEach(function (item, index) {
            var testo = (item.promo || "") + " - " + (item.canale || "") + " - " + (item.area || "");
            $select.append(
                $("<option></option>")
                    .val(index)
                    .text(testo)
            );
        });

        $select.val(-1);
    },

    bindEventiDialogClonaRecord(suggeriti, tuttiRiscontri, element, idKitLavorazione) {
        $("#clonaRecordSuggeritiContainer").off("click", ".clona-suggerito-card");
        $("#selectTuttiRiscontriClona").off("change");
        let me = this;

        function resetCardSuggeriti() {
            $(".clona-suggerito-card").removeClass("selected").css({
                "border": "1px solid #d6dce5",
                "background": "#fff",
                "box-shadow": "none"
            });
        }

        $("#clonaRecordSuggeritiContainer").on("click", ".clona-suggerito-card", function () {
            var index = parseInt($(this).attr("data-index"), 10);
            var selezione = suggeriti[index];

            $("#selectTuttiRiscontriClona").val("");

            resetCardSuggeriti();

            $(this).addClass("selected").css({
                "border": "2px solid #2b5fab",
                "background": "#eef4ff",
                "box-shadow": "0 0 0 1px rgba(43,95,171,0.10)"
            });

            me.salvaSelezioneClonazione({
                tipo: "suggerito",
                item: selezione.item,
                labels: selezione.labels
            });

            me.aggiornaDettaglioSelezione(
                selezione.item,
                "Suggerito: " + selezione.labelCompatta,
                element,
                idKitLavorazione
            );

            //reimpostiamo $("#selectTuttiRiscontriClona") a nessuna selezione
            $("#selectTuttiRiscontriClona").val(-1);
        });

        $("#selectTuttiRiscontriClona").on("change", function () {
            var value = $(this).val();

            if (Array.isArray(value)) {
                value = value[value.length - 1] || "";
            }

            resetCardSuggeriti();

            if (value === "-1") {
                me.salvaSelezioneClonazione(null);
                me.aggiornaDettaglioSelezione(null, null, element, idKitLavorazione);
                return;
            }

            var item = tuttiRiscontri[parseInt(value, 10)];

            me.salvaSelezioneClonazione({
                tipo: "tuttiRiscontri",
                item: item
            });

            me.aggiornaDettaglioSelezione(
                item,
                "Selezionato da tutti i riscontri",
                element,
                idKitLavorazione
            );
        });
    },

    aggiornaDettaglioSelezione(item, origineLabel, element, idKitLavorazione) {
        var $box = $("#clonaRecordDettaglioSelezione");
        $box.empty();
        let me = this;

        if (!item) {
            $box.html("<div style='color:#777; font-size:12px;'>Nessun elemento selezionato.</div>");
            return;
        }

        var html = "";
        html += "<div style='font-size:14px; font-weight:bold; margin-bottom:4px; word-break:break-word;'>" + me.escapeHtml(origineLabel || "Selezione") + "</div>";
        html += "<div style='display:flex; flex-wrap:wrap; gap:10px; font-size:12px; line-height:1.35;'>";

        html += "  <div style='min-width:180px; flex:1 1 180px; word-break:break-word;'>";
        html += "      <div style='margin-bottom:4px;'><b>Promo:</b> " + me.escapeHtml(item.promo || "") + "</div>";
        html += "      <div style='margin-bottom:4px;'><b>Canale:</b> " + me.escapeHtml(item.canale || "") + "</div>";
        html += "  </div>";

        html += "  <div style='min-width:180px; flex:1 1 180px; word-break:break-word;'>";
        html += "      <div style='margin-bottom:4px;'><b>Area:</b> " + me.escapeHtml(item.area || "") + "</div>";
        html += "      <div style='margin-bottom:4px;'><b>Data promo:</b> " + me.formattaData(item.dataPromo) + "</div>";
        html += "  </div>";

        html += "</div>";

        $box.html(html);
    },

    montaFooterDialogClonaRecord(element, idKitLavorazione, allElementGruppo, skipImpaginazione) {
        var $footer = $("#footerClonaRecord");
        $footer.empty();
        let me = this;

        var html = "";
        html += "<div style='height:100%; display:flex; align-items:center; justify-content:flex-end; gap:10px; padding:10px 12px; box-sizing:border-box; border-top:1px solid #ddd; background:#fafafa;'>";
        html += "   <button type='button' id='btnConfermaClonaRecord' class='btn btn-primary' style='display:none;'>Conferma selezione</button>";
        html += "</div>";

        $footer.html(html);

        $("#btnConfermaClonaRecord").off("click").on("click", function () {
            if (!selezioneClonazioneCorrente || !selezioneClonazioneCorrente.item) {
                return;
            }

            me.mostraSecondaSchermataClonazione(element, idKitLavorazione, selezioneClonazioneCorrente, allElementGruppo, skipImpaginazione);
        });
    },

    aggiornaVisibilitaConfermaClonaRecord() {
        if (selezioneClonazioneCorrente && selezioneClonazioneCorrente.item) {
            $("#btnConfermaClonaRecord").show();
        } else {
            $("#btnConfermaClonaRecord").hide();
        }
    },

    formattaData(data) {
        if (!data) return "";

        var d = new Date(data);
        if (isNaN(d.getTime())) return data;

        var gg = ("0" + d.getDate()).slice(-2);
        var mm = ("0" + (d.getMonth() + 1)).slice(-2);
        var yyyy = d.getFullYear();

        return gg + "/" + mm + "/" + yyyy;
    },

    escapeHtml(value) {
        if (value == null) return "";
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    },

    salvaSelezioneClonazione(selezione) {
        selezioneClonazioneCorrente = selezione;
        this.aggiornaVisibilitaConfermaClonaRecord();
    },

    /// L'apertura della scheda: legge il DNA del box, costruisce tutte le schermate, aggancia i
    /// controlli. E' la funzione piu' lunga del file, 1.194 righe.
    async attivaSchermateReferenza(meccanica, box, page) {

        let me = this;
        console.log("getDnaOfBox da scheda");
        // console.log(Utility);
        // console.log(Utility.getDnaOfBox);

        let dna = Utility.getDnaOfBox(box);
        showLoading("Caricamento scheda...");
        Utility.sleep(10);
        if (dna == null) {
            //Invalida
            console.error("La scheda ref non è più valida");

            this.setInvalidated(true);
            messaggioUtente("Code SRF-2 La scheda ref non è più valida", "error");

            return;

        }

        var schedaRef = this.schedeRefDati;
        //writeDebugMessageForCrash("Scheda ref count: " + schedaRef.length);
        var primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
        if (primario == null) {
            messaggioUtente("Code SRF-17 Primario non trovato nella scheda del prodotto", "error");
            console.error("Code SRF-17 Primario non trovato nella scheda del prodotto");
            return;
        }
        var refEditabile = pluginMiddleware.getEditabilitaSchedaRef != null ? pluginMiddleware.getEditabilitaSchedaRef(primario.recordInTracciato) : true;
        //TASK-22d7fad2: un box derivato non si revisiona: i campi nascono in sola lettura, come
        //per una ref non modificabile, e la revisione si fa dal box originale.
        var schedaDiDerivato = me.idLavRecDelBoxAperto() > 0;
        if (schedaDiDerivato) {
            refEditabile = false;
        }

        //I20-1132: le descrizioni fondamentali che l'agenzia dichiara in sola lettura per questo
        //record, con la nota: la casella nasce readonly e il salvataggio non le manda.
        var descrizioniInSolaLettura = pluginMiddleware.getDescrizioniInSolaLettura != null ? (pluginMiddleware.getDescrizioniInSolaLettura(primario.recordInTracciato) || []) : [];
        //I20-1143: e quelle che l'esportazione ha alterato rispetto all'archivio, con la nota
        //"(Alterato da logiche agenzia)": stessa casella in sola lettura, stesso salvataggio da non
        //toccate, e il pannello del mismatch non le conta. Se l'agenzia la dichiara gia' in sola
        //lettura vale la sua nota, che dice di piu'.
        var archivioDescrizione = this.archivioDescrizioneDelPrimario(primario, dna);
        var descrizioniAlterate = this.descrizioniAlterateDaEsportazione(this.schedeRefDati, archivioDescrizione)
            .filter(alterata => !descrizioniInSolaLettura.some(d => d != null && d.fondamentale === alterata.fondamentale));
        descrizioniInSolaLettura = descrizioniInSolaLettura.concat(descrizioniAlterate);
        me.noteSolaLetturaDaMostrare = [];
        me.fondamentaliConCasellaInSolaLettura = [];
        //La nota di una descrizione alterata si raccoglie anche se nel box non ha nessuna casella:
        //l'esportazione puo' averla tolta del tutto. Sotto i campi resta solo in quel caso, perche'
        //una casella ha gia' l'indicazione accanto al nome (TASK-5d3fea89, noteSottoICampi).
        descrizioniAlterate.forEach(function (alterata) {
            me.segnaCasellaInSolaLettura(null, alterata);
        });

        let convalidaFirmaRevisione = !this.richiedeConvalidaFirma(primario, refEditabile);

        this.resetInitSchedaRef();
        //writeDebugMessageForCrash("Reset init scheda ref");
        console.log("COMPILO REF");
        var codice = primario.recordInTracciato["Scatto.CodiceGruppo"];
        this.componiTitoloCodice(codice);
        this.segnaSchedaDiDerivato(schedaDiDerivato);
        if (codice.includes(",") && !schedaDiDerivato) {
            $("#sgruppa").show();
        }

        this.preparaInfoIspezioneDelDato(primario.recordInTracciato, primario);

        $("#editReferenza").empty();

        //Inserisco lo spazio per far immettere le info di MISMATCH se ci sono
        $("#editReferenza").append('<div id="mismatchWarningPanel" style="padding:5px;"></div>');
        if (schedaDiDerivato) {
            $("#editReferenza").append($('<div id="avvisoSchedaDerivato" style="padding:5px; font-size:12px; color:#ffd24d;"></div>').text(me.TESTO_SCHEDA_DERIVATO));
        }

        //I20-981: la descrizione del server si puo' riportare nel box senza passare dal
        //salvataggio, per quando il dato e' gia' a posto a monte e il box e' rimasto indietro.
        //Si offre solo quando le due cose non dicono la stessa cosa.
        //
        //I20-993: il contenuto che riporta viene da compiledFields, cioe' e' la descrizione che
        //il server ha gia' composto per la variante che comanda. Prima il pulsante restava
        //attivo su qualunque linguetta, e stando sulla nazionale applicava la descrizione della
        //ss_sa. Ora lo si offre solo quando si sta sulla variante a cui quel contenuto
        //appartiene: sulle altre si guarda soltanto, e il pulsante non c'e'.
        //I20-995: quando la preanalisi della scheda e' gia' stata fatta, il pulsante si decide
        //da quella invece di rifarne una tutta per se'. Era il costo che tornava a ogni
        //rientro nella schermata di edit: la preanalisi delle segnalazioni si fa una volta per
        //scheda da I20-992, questa no, e ripartiva anche solo tornando dalle foto.
        //
        //Alla prima apertura le segnalazioni non ci sono ancora - quella preanalisi gira a
        //schermata costruita, e va lasciata li' - e il giudizio si chiede alla stessa preanalisi
        //sul solo campo della descrizione (differenzeDescrizioneDelBox).
        const segnalazioniGiaInMemoria = this.segnalazioniInMemoria();
        const campoDescrizioneDelPrimario = this.campoDescrizioneCompilatoDelPrimario(this.schedeRefDati);
        //I20-1143: il campo vuoto si riempie prima di giudicarlo, non dopo: il pulsante e le
        //caselle devono guardare lo stesso testo.
        this.riempiDescrizioneVuota(box, campoDescrizioneDelPrimario);
        const differenzeDescrizione = segnalazioniGiaInMemoria != null && campoDescrizioneDelPrimario != null
            ? this.differenzeDaAllineare(segnalazioniGiaInMemoria, campoDescrizioneDelPrimario.labelName)
            : await this.differenzeDescrizioneDelBox(this.schedeRefDati, box);
        const descrizioneDaAllineare = differenzeDescrizione.length > 0;
        //I20-1143: cosa segnare in giallo, dalle stesse differenze: giallo e pulsante insieme.
        const gialloDescrizione = this.gialloDellaDescrizione(differenzeDescrizione);

        if (descrizioneDaAllineare) {
            const bottoneDescrizione = $('<sp-action-button id="applicaDescrizioneDaServer" style="font-size: 12px; margin: 4px 0px 8px 0px;">Applica descrizione da server</sp-action-button>');
            bottoneDescrizione.on("click", function () {
                me.applicaDescrizioneDaServer();
            });
            $("#editReferenza").append(bottoneDescrizione);
        }
        //I20-1090: accanto, i pulsanti del meta della descrizione; si disegnano quando il controller
        //dei campi c'e' (applicaStatoMetaDescrizione).
        this.descrizioneDaAllineareNellaScheda = descrizioneDaAllineare === true;
        $("#editReferenza").append($('<div id="metaDescrizioneScheda" style="display: flex; flex-wrap: wrap;"></div>'));


        if (codice != $("#elementiArtwork").val()) {
            $("#panelElementiArtwork").empty();
        }



        //da qui in poi inzia la parte che si occupa di compilare la tab di primarie/secondarie
        $("#cambiaPS").empty();


        try {
            //writeDebugMessageForCrash("Inizio try descrizioni regionali e canale");
            //I20-993: al posto delle due caselle, una scheda a linguette per variante, come
            //quella del revisore. Creare e cancellare varianti resta sul revisore: qui si
            //sceglie quale guardare, e si modifica solo quella che comanda, cioe' la piu'
            //specifica valida per questa lavorazione. Sulle altre i campi si bloccano.
            var rowOpzioniRegionaliEArtwork = $('<div class="row" style="justify-content: flex-start; display: flex; flex-wrap: wrap;"></div>');

            var elencoVarianti = primario.recordInTracciato["varianti_descrizione"] || [];
            var areaObjLav = ficoProcess.getAreaLavorazioneCorrente();
            var canaleObjLav = ficoProcess.getCanaleLavorazioneCorrente();
            var areaLav = areaObjLav != null ? areaObjLav.sigla : null;
            var canaleLav = canaleObjLav != null ? canaleObjLav.sigla : null;

            var varianteChePuoiModificare = variantiDescrizione.varianteApplicabile(elencoVarianti, areaLav, canaleLav);
            var varianteMostrata = varianteChePuoiModificare;

            //I20-993: il salvataggio sta in un altro metodo e deve sapere su quale variante si
            //sta scrivendo, altrimenti il server sceglie la prima riga che capita e la modifica
            //finisce sulla nazionale. Vale anche quando la variante e' una sola.
            me.varianteDescrizioneScelta = varianteChePuoiModificare;

            //Blocca o sblocca i campi della scheda. Si agisce anche direttamente sulle textarea
            //e non solo tramite il controller, perche' quello nasce piu' tardi e la prima
            //selezione non deve dipendere da quel tempo. Chi era gia' in sola lettura ci resta:
            //l'agenzia o la revisione possono averlo deciso per conto loro.
            var bloccaCampiScheda = function (bloccare) {
                $("#editReferenza").find("textarea").each(function () {
                    var campo = $(this);

                    if (campo.attr("data-solaletturaoriginale") == null) {
                        campo.attr("data-solaletturaoriginale", campo.prop("readonly") ? "1" : "0");
                    }

                    var originale = campo.attr("data-solaletturaoriginale") === "1";
                    //I20-1090: con la descrizione nei meta i suoi campi restano in sola lettura.
                    var nelMeta = campo.attr("labelcorrispondente") === "descrizione" && me.statoMetaDescrizione(me.schedeRefDati) != null;
                    campo.prop("readonly", bloccare || originale || nelMeta);
                    campo.css("opacity", bloccare ? "0.6" : "");
                });

                if (me.editRefFieldController != null) {
                    me.editRefFieldController.solaLettura = bloccare === true;
                }
            };

            //Le linguette servono se c'e' da scegliere fra piu' varianti, oppure se ce n'e' da
            //creare: con la sola nazionale e niente da creare la scheda resta com'era.
            var quanteValgono = variantiDescrizione.variantiApplicabili(elencoVarianti, areaLav, canaleLav).length;
            var quanteSeNePossonoCreare = variantiDescrizione.variantiCreabili(elencoVarianti, areaLav, canaleLav).length;

            if (quanteValgono > 1 || quanteSeNePossonoCreare > 0) {
                var linguette = $('<div id="tabVariantiDescrizione" style="display:flex; flex-wrap:wrap; align-items:flex-end; border-bottom:1px solid #777; margin:6px 0 0 0; width:100%;"></div>');

                //I20-1110: la spiegazione del piu' e' una riga fra le linguette e i campi, non un
                //suggerimento: il riquadro del Tooltip si posava sopra i campi di testo, e in UXP i
                //campi stanno sopra a tutto, quindi lo coprivano e non si leggeva.
                var spiegazioneCreaVariante = $('<div class="spiegazioneCreaVariante" style="display:none; width:100%; margin:4px 0 0 0; font-size:11px; color:#cccccc;">Crea una descrizione regionale per questa lavorazione</div>');

                //I testi che il box ha all'apertura, cioe' l'impaginato. Si ricordano una volta
                //sola, prima che qualcuno li tocchi: sono quelli che la variante modificabile
                //deve mostrare, ed e' il confronto fra loro e l'archivio a far emergere il
                //disallineamento. Guardando un'altra variante i campi si riempiono col suo dato,
                //e tornando su quella modificabile questi vengono rimessi.
                var testiDellImpaginato = null;

                var ricordaTestiDellImpaginato = function () {
                    if (testiDellImpaginato != null) {
                        return;
                    }

                    testiDellImpaginato = [];
                    $("#editReferenza").find('textarea[labelCorrispondente="descrizione"]').each(function () {
                        testiDellImpaginato.push({ campo: this, valore: $(this).val() });
                    });
                };

                var rimettiTestiDellImpaginato = function () {
                    if (testiDellImpaginato == null) {
                        return;
                    }

                    testiDellImpaginato.forEach(function (voce) { $(voce.campo).val(voce.valore); });
                };

                //Scrive i testi di una variante nei box delle descrizioni, ciascuno nel suo.
                //Il campo dichiara a quale descrizione appartiene con il suo stile di carattere;
                //quando lo stile non si risolve - e succede - si procede in ordine sui campi
                //rimasti, invece di ammucchiare tutto nel primo.
                var scriviVarianteNeiBox = function (variante) {
                    var testi = [variante.descrizione1, variante.descrizione2, variante.descrizione3, variante.descrizione4];
                    var campi = $("#editReferenza").find('textarea[labelCorrispondente="descrizione"]');
                    var assegnati = {};
                    var senzaStile = [];

                    campi.each(function () {
                        var campo = $(this);
                        var universale = pluginMiddleware.getNameStileUniversale(campo.attr("currentcharacterstyle"));
                        var fondamentale = universale != null ? universale.fondamentale : null;
                        var indice = fondamentale != null ? ["descrizione1", "descrizione2", "descrizione3", "descrizione4"].indexOf(fondamentale) : -1;

                        if (indice >= 0 && assegnati[indice] !== true) {
                            assegnati[indice] = true;
                            campo.val(testi[indice] != null ? testi[indice] : "");
                        }
                        else if (indice < 0) {
                            senzaStile.push(campo);
                        }
                    });

                    //I campi che non dicono chi sono prendono le descrizioni non ancora assegnate,
                    //nell'ordine in cui compaiono.
                    var daAssegnare = [];
                    for (var i = 0; i < testi.length; i++) {
                        if (assegnati[i] !== true) {
                            daAssegnare.push(testi[i]);
                        }
                    }

                    senzaStile.forEach(function (campo, posizione) {
                        campo.val(posizione < daAssegnare.length && daAssegnare[posizione] != null ? daAssegnare[posizione] : "");
                    });
                };
                var mostraVariante = function (variante) {
                    varianteMostrata = variante;
                    me.varianteDescrizioneScelta = variante;

                    var etichettaScelta = variantiDescrizione.etichetta(variante);
                    var modificabile = variantiDescrizione.eModificabile(variante, elencoVarianti, areaLav, canaleLav);

                    linguette.find(".linguettaVariante").each(function () {
                        var sua = $(this).attr("data-variante");
                        var attiva = sua === etichettaScelta;
                        $(this).css({
                            "background": attiva ? "#ffffff" : "#4d4c4c",
                            "color": attiva ? "#000000" : "#cccccc",
                            "font-weight": attiva ? "bold" : "normal"
                        });
                    });

                    bloccaCampiScheda(!modificabile);

                    //Il contenuto del pulsante e' quello composto per la variante che comanda:
                    //offrirlo mentre se ne guarda un'altra vorrebbe dire scriverle addosso il
                    //testo sbagliato.
                    //Si mostra solo sulla variante a cui quel contenuto appartiene: il suo
                    //contenuto e' quello composto per lei.
                    if (modificabile) {
                        $("#applicaDescrizioneDaServer").show();
                        $("#metaDescrizioneScheda").show();
                    }
                    else {
                        $("#applicaDescrizioneDaServer").hide();
                        $("#metaDescrizioneScheda").hide();
                    }
                    //I20-1090: con la descrizione nei meta, "da server" scriverebbe il meta.
                    if (me.statoMetaDescrizione(me.schedeRefDati) != null) {
                        $("#applicaDescrizioneDaServer").hide();
                    }

                    ricordaTestiDellImpaginato();

                    //La modificabile mostra l'impaginato, le altre il loro dato d'archivio, e in
                    //entrambi i casi nei box delle descrizioni: e' li' che si leggono.
                    if (modificabile && variante.nuova !== true) {
                        rimettiTestiDellImpaginato();
                    }
                    else {
                        //Una variante appena creata nasce vuota: riempirla con l'impaginato
                        //vorrebbe dire copiarci dentro la descrizione di un'altra variante.
                        scriviVarianteNeiBox(variante);
                    }
                };

                var creaLinguetta = function (variante) {
                    var etichetta = variantiDescrizione.etichetta(variante);
                    var linguetta = $('<div class="linguettaVariante"></div>');
                    linguetta.attr("data-variante", etichetta);
                    linguetta.text(etichetta);
                    linguetta.css({
                        "padding": "3px 12px",
                        "margin-right": "2px",
                        "cursor": "pointer",
                        "border": "1px solid #777",
                        "border-bottom": "none",
                        "border-radius": "4px 4px 0 0",
                        "font-size": "11px",
                        "background": "#4d4c4c",
                        "color": "#cccccc"
                    });
                    linguetta.on("click", function () { mostraVariante(variante); });

                    //I20-993: chiudere una variante la cancella davvero, come l'elimina del
                    //revisore: sparisce di qui e di la'. Per questo si chiede conferma e si
                    //dice per esteso cosa si sta per perdere. La nazionale non ha la crocetta,
                    //e il server rifiuta comunque di eliminarla su richiesta del Plugin.
                    if (variantiDescrizione.siPuoChiudere(variante)) {
                        //I20-1110: senza suggerimento, finiva sotto i campi come quello del piu';
                        //la conferma al clic dice gia' quale descrizione si elimina.
                        var crocetta = $('<span>&#10005;</span>');
                        crocetta.css({ "margin-left": "8px", "cursor": "pointer", "opacity": "0.7" });
                        crocetta.on("click", async function (evento) {
                            evento.stopPropagation();

                            var avviso = $('<div style="display:block;"></div>');
                            avviso.append($('<div style="color:black; font-size:16px;"></div>')
                                .text("Eliminare la descrizione " + etichetta + " di questa referenza?"));
                            avviso.append($('<div style="color:black; font-size:13px; margin-top:6px;"></div>')
                                .text("Viene cancellata anche dal revisore e non si recupera. Resteranno le varianti meno specifiche, e quella che comanda diventera' la prima ancora valida."));

                            if (!(await Modali.confirm(avviso))) {
                                return;
                            }

                            me.eliminaVarianteDescrizione(dna, variante, function () {
                                //Si ricarica la scheda dal server, non la si ridisegna. Ridisegnarla
                                //la rifarebbe con l'elenco di varianti e con compiledFields gia'
                                //scaricati, dove la variante eliminata c'e' ancora e la descrizione
                                //composta e' quella di allora. Ricaricandola arrivano l'elenco
                                //aggiornato, la composizione della variante che comanda adesso, e il
                                //controllo del disallineamento rifatto su quella: e' quel controllo
                                //a decidere se offrire "Applica descrizione da server".
                                me.initSchedaRef(me.refSelected);
                            });
                        });
                        linguetta.append(crocetta);
                    }

                    linguette.append(linguetta);
                };

                variantiDescrizione.variantiApplicabili(elencoVarianti, areaLav, canaleLav).forEach(creaLinguetta);

                //I20-993: il piu' crea una descrizione regionale per questa lavorazione. Sul
                //revisore si crea qualunque combinazione; qui solo quelle che servono al lavoro
                //aperto, e la riga d'archivio nasce al primo salvataggio.
                var disegnaPiu = function () {
                    linguette.find(".creaVariante").remove();
                    //Il piu' tolto col mouse sopra non manda l'uscita: la spiegazione resterebbe accesa.
                    spiegazioneCreaVariante.hide();

                    var creabili = variantiDescrizione.variantiCreabili(elencoVarianti, areaLav, canaleLav);
                    var nazionale = elencoVarianti.filter(function (v) { return variantiDescrizione.specificita(v) === 0; })[0];

                    if (creabili.length === 0) {
                        return;
                    }

                    var piu = $('<div class="creaVariante">+</div>');
                    piu.css({
                        "padding": "3px 10px",
                        "margin-left": "4px",
                        "cursor": "pointer",
                        "border": "1px dashed #777",
                        "border-bottom": "none",
                        "border-radius": "4px 4px 0 0",
                        "font-size": "11px",
                        "color": "#cccccc"
                    });

                    piu.on("mouseenter", function () {
                        spiegazioneCreaVariante.show();
                    });
                    piu.on("mouseleave", function () {
                        spiegazioneCreaVariante.hide();
                    });

                    //Le possibilita' si mostrano come voci cliccabili accanto al piu'. In UXP
                    //prompt e alert non esistono - nel Plugin non li usa nessuno - e chiamarli
                    //interrompe il gestore senza dire niente: era il motivo per cui il piu' non
                    //faceva nulla.
                    piu.on("click", function () {
                        if (linguette.find(".sceltaVariante").length > 0) {
                            linguette.find(".sceltaVariante").remove();
                            return;
                        }

                        creabili.forEach(function (scelta) {
                            var voce = $('<div class="sceltaVariante"></div>');
                            voce.text(variantiDescrizione.etichetta(scelta));
                            voce.css({
                                "padding": "3px 10px",
                                "margin-left": "4px",
                                "cursor": "pointer",
                                "border": "1px dashed #9ecbff",
                                "border-bottom": "none",
                                "border-radius": "4px 4px 0 0",
                                "font-size": "11px",
                                "color": "#9ecbff"
                            });

                            voce.on("click", function () {
                                linguette.find(".sceltaVariante").remove();

                                //Nasce vuota e sta nell'elenco come le altre: se e' la piu'
                                //specifica diventa lei la modificabile, e salvando la scheda la
                                //riga viene creata in archivio.
                                elencoVarianti.push({
                                    area: scelta.area,
                                    canale: scelta.canale,
                                    specificita: variantiDescrizione.specificita(scelta),
                                    //Nasce con i campi della nazionale, che e' il punto di
                                    //partenza naturale per una variante: si prende da lei e si
                                    //cambia quello che cambia. Si legge dall'elenco e non
                                    //dall'impaginato, cosi' e' davvero la nazionale anche quando
                                    //il box dice altro.
                                    descrizione1: nazionale != null ? nazionale.descrizione1 : "",
                                    descrizione2: nazionale != null ? nazionale.descrizione2 : "",
                                    descrizione3: nazionale != null ? nazionale.descrizione3 : "",
                                    descrizione4: nazionale != null ? nazionale.descrizione4 : "",
                                    nuova: true
                                });

                                var nuova = elencoVarianti[elencoVarianti.length - 1];

                                //Non si ricarica dal server: la riga li' non esiste ancora, e
                                //ricaricando la variante appena creata sparirebbe.
                                creaLinguetta(nuova);
                                disegnaPiu();
                                varianteChePuoiModificare = variantiDescrizione.varianteApplicabile(elencoVarianti, areaLav, canaleLav);
                                linguette.show();
                                mostraVariante(nuova);

                                messaggioUtente("Descrizione " + variantiDescrizione.etichetta(scelta) + " creata: si scrive in archivio salvando la scheda", "success", false, 5);
                            });

                            linguette.append(voce);
                        });
                    });

                    linguette.append(piu);
                };

                rowOpzioniRegionaliEArtwork.append(linguette);
                rowOpzioniRegionaliEArtwork.append(spiegazioneCreaVariante);

                //Il pulsante viene creato prima delle linguette e finiva sopra di loro. Qui lo si
                //sposta sotto: append di un elemento che esiste gia' lo muove, non lo duplica.
                rowOpzioniRegionaliEArtwork.append($("#applicaDescrizioneDaServer"));
                rowOpzioniRegionaliEArtwork.append($("#metaDescrizioneScheda"));

                disegnaPiu();

                //Si parte da quella che comanda, cioe' dallo stato di prima di I20-993.
                setTimeout(function () { mostraVariante(varianteChePuoiModificare); }, 10);
            }

            //se artworkId è definito allora dentro elementiArtwork mettiamo due pulsanti, uno per eliminare l'artwork e uno per selezionarlo
            if (primario.recordInTracciato["artworkId"] != null && primario.recordInTracciato["artworkId"] != "") {
                rowOpzioniRegionaliEArtwork.append('<sp-action-button id="selezionaArtwork" style="color:lightgreen; margin-right:10px; font-size:10px;">Seleziona Artwork</sp-action-button>');
            }

            // if (descrizioneRegionaleCheckbox != null || descrizioneCanaleCheckbox != null) {
            // }
            $("#editReferenza").append(rowOpzioniRegionaliEArtwork);

            //writeDebugMessageForCrash("Scheda ref artworkId: " + primario.recordInTracciato["artworkId"]);

            if (primario.recordInTracciato["artworkId"] != null && primario.recordInTracciato["artworkId"] != "") {
                $("#selezionaArtwork").on("click", async function () {
                    //chiediamo conferma

                    //cerchiamo nella stessa pagina del box se c'è un elemento con label = ad primario.recordInTracciato["artworkId"]
                    //se lo troviamo lo eliminiamo, se non lo troviamo iniziamo a cercare nelle altre pagine partendo prima da quelle limitrofe
                    //ad esempio se siamo a pagina 8 e non lo troviamo cerchiamo prima nella 7 e nella 9, poi nella 6 e nella 10, e così via
                    //page è la pagina indesign dove si trova anche il box, iniziamo a cercare nella pagina corrente



                    let artwork = await schedaArtwork.cercaArtwork(page, primario.recordInTracciato["artworkId"]);
                    console.log("Artwork trovato: " + artwork);
                    if (artwork == null) {
                        //costruiamo il messaggio per il confirm, nel messaggio mettiamo un immagine con src
                        //var imgSrc = olimpoIp + "getThumbNailOnDemand?width=50&guidId=" + primario.recordInTracciato["artworkFotoId"];
                        //poi mettiamo il testo "L'artwork non è stato trovato nell'impaginato, vuoi scollegarlo dai suoi elementi?"

                        var img = $('<img src="' + olimpoIp + 'getThumbNailOnDemand?width=50&guidId=' + primario.recordInTracciato["artworkFotoId"] + '" style="height:100px; margin-right:10px;">');
                        var container = $('<div style="display: block; align-items: center;"></div>');
                        var confirmMessage = $('<div style="display: flex; align-items: center; justify-content:center;"></div>');
                        confirmMessage.append(img);
                        container.append(confirmMessage);
                        container.append('<div><span style="color:black; font-size:16px">L\'artwork non è stato trovato nell\'impaginato, vuoi scollegarlo dai suoi elementi?</span></div>');
                        //mostriamo il confirm
                        if (!(await Modali.confirm(container))) {
                            return;
                        }
                        schedaArtwork.eliminaArtwork(primario.recordInTracciato["artworkId"]);
                        primario.recordInTracciato["artworkId"] = null;
                        primario.recordInTracciato["artworkFotoId"] = null;
                    }
                    else {
                        app.selection = [artwork];
                    }

                });
            }

            //writeDebugMessageForCrash("Inizio ciclo box allPageItems");

            //scarichiamo dal custom la lista di liste schemiDescrizioni
            var schemi = null;
            var listaStili = [];

            if (pluginMiddleware.getCampo("schemiDescrizioni") !== null) {
                schemi = pluginMiddleware.getCampo("schemiDescrizioni");
            }



            var grandezzeBox = pluginMiddleware.getCampo("grandezzeBox");
            for (var $i = 0; $i < box.allPageItems.length; $i++) {

                var item = box.allPageItems[$i];
                //writeDebugMessageForCrash("Box allPageItems item label: " + item.label+". Item numero: "+$i+" di "+box.allPageItems.length);
                if (Utility.parseLabel(item.label) == "descrizione") {

                    let matchFieldData = primario.recordInTracciato.compiledFields.find(f => Utility.parseLabel(f.labelName) == "descrizione");
                    //Posso compilare il campo con i dati che leggo
                    let content = matchFieldData.content;
                    //Parsing del content
                    let contentObj = TestoTag.parseContent(content);
                    //mettiamoci da parte una lista di tutti gli stili di tutte le row in contentObj post parse
                    let contentObjParsedStiles = [];
                    for (let r = 0; r < contentObj.length; r++) {
                        let itemRow = contentObj[r];
                        if (itemRow.stile != null && itemRow.stile != "" && !contentObjParsedStiles.includes(itemRow.stile)) {
                            let objParsed = {
                                stile: itemRow.stile,
                                content: itemRow.content
                            }
                            contentObjParsedStiles.push(objParsed);
                        }
                    }

                    //se il content è "" allora lo scriviamo con il valore della descrizione trovata nella schedaRef
                    if (item.contents == "" && !item.overflows) {
                        TestoTag.applicaTagStringToInndTextFrame(item, content, box.geometricBounds);
                    }

                    //I20-995: il campo si legge qui, una volta, a tratti di stile. Prima ogni
                    //carattere veniva chiesto a InDesign due volte - una per la lista degli
                    //stili, una per riempire le textarea - e ogni volta si chiedevano anche lo
                    //stile, il suo nome e il suo gruppo. Si legge dopo il riempimento qui
                    //sopra, altrimenti di un campo vuoto si leggerebbe il vuoto.
                    var trattiDelCampo = TestoTag.trattiDiStileDelCampo(item);

                    //La stessa normalizzazione di prima, applicata a un carattere per volta:
                    //sul tratto intero riconoscerebbe sequenze lunghe come "<br>" o "\r\n" e
                    //cambierebbe di nascosto il testo che l'operatore vede nel campo.
                    var normalizzaCarattere = function (carattere) {
                        return Utility.replaceAllSpecialCharacters(carattere.toString());
                    };

                    var schemaTrovato = null;
                    var lastStileSchemaInserito = 0;
                    if (schemi != null) {
                        //scorriamo tutta la descrizione e ci salviamo tutti gli stili che troviamo nell'ordine che li troviamo, uno stile può essere presente se intermezzato da uno stile differente
                        //I20-995: i tratti arrivano gia' accorpati per stile, quindi la loro
                        //sequenza di nomi e' esattamente la lista che si costruiva a mano.
                        TestoTag.stiliInOrdine(trattiDelCampo).forEach(function (nomeStile) {
                            listaStili.push(nomeStile);
                        });

                        //TASK-5d3fea89: lo schema lo sceglie schemaDellaDescrizione. Gli stili che nessuno schema
                        //prevede (il campo offerta dei boxetti di Edro21) non fanno piu' fallire tutti gli schemi, e
                        //le regole degli schemi si valutano davvero: prima vinceva sempre il primo.
                        schemaTrovato = me.schemaDellaDescrizione(listaStili, schemi, primario.recordInTracciato, function (record, blocco) {
                            return pluginMiddleware.valutaBloccoRegole != null ? pluginMiddleware.valutaBloccoRegole(record, blocco) : true;
                        });
                    }
                    //TASK-5d3fea89: i tratti che l'esportazione ha nascosto (_$Hidden). Dove lo schema li prevede
                    //compaiono in sola lettura al posto della casella vuota (casellaDelTrattoNascosto); gli altri
                    //restano nella riga nascosta, come prima.
                    var nascostiDellaDescrizione = contentObjParsedStiles
                        .filter(o => o != null && typeof o.stile === "string" && o.stile.indexOf("_$Hidden") >= 0)
                        .map(o => ({ stileServer: o.stile, stile: o.stile.replace("_$Hidden", ""), contenuto: o.content, mostrato: false }));
                    var currentCharacterStyle = "";
                    var row = $('<div class="row"></div>');
                    //TASK-5d3fea89: caselle per riga, altezza e spazio fra le caselle, dalla configurazione dell'agenzia.
                    //Le caselle sono larghe quanto la loro parte di riga e seguono il pannello (stileDellaColonna).
                    var misureCaselle = me.misureDelleCaselle(grandezzeBox);
                    //TASK-35df25ed: le caselle che lo schema aggiunge prendono lo stile del format del box: in un
                    //BOX101 di Edro21 27_DES_descr_tipo, non DES_descr_tipo, che riscrivendo il box ci entrerebbe.
                    var equivalentiDegliStili = me.stiliEquivalenti();
                    var formatoDelBox = me.formatoDelBox(trattiDelCampo.map(t => t.nome), equivalentiDegliStili);
                    //TASK-5d3fea89: le caselle degli elementi dello schema che il box non ha mostrato: vuote, o il
                    //tratto nascosto dall'esportazione. Vanno prima dei blocchi in coda che nessuno schema prevede (il
                    //campo offerta dei boxetti di Edro21): prima finivano dopo di loro, e l'ordine cambiava da una
                    //referenza all'altra secondo quali descrizioni il box aveva.
                    var ultimoTrattoDelloSchema = schemaTrovato != null ? me.ultimoTrattoDelloSchema(trattiDelCampo.map(t => t.nome), schemaTrovato) : -1;
                    var completaLoSchema = function () {
                        if (schemaTrovato != null) {
                            for (var $k = lastStileSchemaInserito; $k < schemaTrovato.length; $k++) {
                                var elSchema = schemaTrovato[$k].split("$");
                                if (elSchema.length == 1) {
                                    //TASK-5d3fea89: era insert(0, ""), che sugli array non esiste.
                                    elSchema.unshift("");
                                }
                                lastStileSchemaInserito++;

                                //TASK-5d3fea89: al posto della casella vuota, il tratto nascosto dall'esportazione.
                                var nascostoInCoda = me.trattoNascostoDelloSchema(nascostiDellaDescrizione, schemaTrovato[$k]);
                                if (nascostoInCoda != null) {
                                    var notaDelNascosto = me.notaDescrizioneInSolaLettura(descrizioniInSolaLettura, nascostoInCoda.stile);
                                row.append(me.casellaDelTrattoNascosto(nascostoInCoda, grandezzeBox, notaDelNascosto,
                                    notaDelNascosto != null ? me.indicazioneSolaLettura(notaDelNascosto, false, descrizioniAlterate) : "nascosta da logiche agenzia"));
                                    if (row.children().length == misureCaselle.perRiga) {
                                        $("#editReferenza").append(row);
                                        row = $('<div class="row"></div>');
                                    }
                                    continue;
                                }

                                let nome_schema = schemaTrovato[$k];
                                if (nome_schema.indexOf("$") >= 0) {
                                    nome_schema = nome_schema.substring(nome_schema.indexOf("$") + 1);
                                }
                                //TASK-35df25ed: nel format del box; senza equivalente resta il nome dello schema.
                                nome_schema = me.nomeDellaCasellaDelloSchema(schemaTrovato[$k], nome_schema, formatoDelBox, equivalentiDegliStili);
                                elSchema[1] = nome_schema;


                                var column = $('<div class="column" style="' + me.stileDellaColonna(grandezzeBox) + '"></div>');
                                var label = '<label style="margin-top: 10px;color:white;">' + elSchema[1] + '</label><br>';

                                var isEditable = true;
                                if (pluginMiddleware.isSchemaEditable != null) {
                                    isEditable = pluginMiddleware.isSchemaEditable(elSchema[1]);
                                }
                                //I20-1132: fondamentale in sola lettura per regola dell'agenzia.
                                var notaSolaLettura = me.notaDescrizioneInSolaLettura(descrizioniInSolaLettura, elSchema[1]);
                                if (notaSolaLettura != null) {
                                    isEditable = false;
                                }

                                //I20-1123: il primo class resta, vuoto (era "hideble"): dei due class della casella vale il primo,
                                //e il secondo non e' mai valso. Toglierlo del tutto avrebbe acceso il secondo, e cambiato il salvataggio.
                                var textarea = $('<textarea ' + (isEditable && refEditabile ? '' : 'readonly') + ' class="" labelCorrispondente="descrizione" currentCharacterStyle="' + nome_schema + '" class="textArea nonCancellareSeVuoto" name="myTextarea" style="height: ' + misureCaselle.altezza + 'px; width: 100%; margin: 0; background-color:white; color:black;"></textarea><br>');
                                //TASK-5d3fea89: il nome senza cartella e, in sola lettura, il perche' accanto (intero al passaggio del mouse); sfondo e bordo propri.
                                label = me.etichettaDellaCasella(elSchema[1], null, me.indicazioneSolaLettura(notaSolaLettura, isEditable, descrizioniAlterate));
                                column.append(label).append(textarea);
                                me.segnaCasellaInSolaLettura(textarea, notaSolaLettura);
                                if (!(isEditable && refEditabile)) {
                                    me.segnaCasellaDisattivata(textarea);
                                }
                                row.append(column);
                                if (row.children().length == misureCaselle.perRiga) {
                                    $("#editReferenza").append(row);
                                    row = $('<div class="row"></div>');
                                }
                            }
                        }
                    };
                    //I20-995: un giro per tratto di stile invece che per carattere. Il ramo che
                    //allungava la textarea un carattere alla volta non serve piu': il testo del
                    //tratto si scrive tutto insieme, in fondo al blocco.
                    for (var $j = 0; $j < trattiDelCampo.length; $j++) {
                        let tratto = trattiDelCampo[$j];
                        var characterName = tratto.nome;

                        //Quello che era il ramo "lo stile e' cambiato" vale adesso per ogni
                        //tratto, perche' due tratti di fila con lo stesso stile non esistono.
                        {
                            //I20-1143: il giallo della casella lo decide la stessa preanalisi che
                            //accende "Applica descrizione da server" (gialloDellaDescrizione), per il
                            //nome dello stile senza gruppo come lo confronta lei. Prima lo decideva un
                            //confronto a parte, che contava anche spazi e a capo e non vedeva i blocchi
                            //del server assenti dal box: giallo senza pulsante, e pulsante senza giallo.
                            var stileInMismatch = gialloDescrizione.stili.indexOf(characterName) >= 0;

                            if (row.children().length == misureCaselle.perRiga) {
                                $("#editReferenza").append(row);
                                row = $('<div class="row"></div>');
                            }
                            //TASK-5d3fea89: un blocco in coda che lo schema non prevede viene dopo le caselle dello
                            //schema che mancano: prima si completano quelle.
                            if (schemaTrovato != null && $j > ultimoTrattoDelloSchema) {
                                completaLoSchema();
                            }
                            //se lo schema non è null si scorre lo schema fino a trovare lo stile corrispondente e inserendo nel frattempo i box vuoti di ogni stile trovato prima di quello attuale, poi ci si salva l'indice a cui si è arrivati
                            //TASK-5d3fea89: solo uno stile che lo schema prevede fa nascere le caselle vuote degli
                            //elementi che lo precedono. Prima uno stile fuori dallo schema (il campo offerta dei boxetti
                            //di Edro21) faceva scorrere lo schema fino in fondo, una casella vuota per elemento, a ogni
                            //tratto. Al posto della casella vuota di un elemento nascosto dall'esportazione, il tratto.
                            var postoNelloSchema = schemaTrovato != null ? me.postoNelloSchema(characterName, schemaTrovato, lastStileSchemaInserito) : -1;
                            if (postoNelloSchema >= 0) {
                                for (var $k = lastStileSchemaInserito; $k < postoNelloSchema; $k++) {
                                    var schemaSplitted = me.elementoDelloSchema(schemaTrovato[$k]).nome;

                                    var nascostoDelloSchema = me.trattoNascostoDelloSchema(nascostiDellaDescrizione, schemaTrovato[$k]);
                                    if (nascostoDelloSchema != null) {
                                        var notaDelNascosto = me.notaDescrizioneInSolaLettura(descrizioniInSolaLettura, nascostoDelloSchema.stile);
                                        row.append(me.casellaDelTrattoNascosto(nascostoDelloSchema, grandezzeBox, notaDelNascosto,
                                            notaDelNascosto != null ? me.indicazioneSolaLettura(notaDelNascosto, false, descrizioniAlterate) : "nascosta da logiche agenzia"));
                                        if (row.children().length == misureCaselle.perRiga) {
                                            $("#editReferenza").append(row);
                                            row = $('<div class="row"></div>');
                                        }
                                    }
                                    else {

                                        let nome_schema = schemaSplitted;
                                        if (nome_schema.indexOf("$") >= 0) {
                                            nome_schema = nome_schema.substring(nome_schema.indexOf("$") + 1);
                                        }
                                        //TASK-35df25ed: nel format del box; senza equivalente resta il nome dello schema.
                                        nome_schema = me.nomeDellaCasellaDelloSchema(schemaTrovato[$k], nome_schema, formatoDelBox, equivalentiDegliStili);

                                        var column = $('<div class="column" style="' + me.stileDellaColonna(grandezzeBox) + '"></div>');
                                        var label = '<label style="margin-top: 10px;color:white;">' + nome_schema + '</label><br>';

                                        //mandiamo all'agenzia una riciesta per il controllo del nome schema se è editabile, se la risposta è false la textarea sarà readonly
                                        let isEditable = true;
                                        if (pluginMiddleware.isSchemaEditable != null) {
                                            isEditable = pluginMiddleware.isSchemaEditable(nome_schema);
                                        }
                                        //I20-1132: fondamentale in sola lettura per regola dell'agenzia.
                                        var notaSolaLettura = me.notaDescrizioneInSolaLettura(descrizioniInSolaLettura, nome_schema);
                                        if (notaSolaLettura != null) {
                                            isEditable = false;
                                        }

                                        //I20-1123: il primo class resta, vuoto (era "hideble"): dei due class della casella vale il primo,
                                        //e il secondo non e' mai valso. Toglierlo del tutto avrebbe acceso il secondo, e cambiato il salvataggio.
                                        var textarea = $('<textarea ' + (isEditable  && refEditabile ? '' : 'readonly') + ' class="" labelCorrispondente="descrizione" currentCharacterStyle="' + nome_schema + '" class="textArea nonCancellareSeVuoto" name="myTextarea" style="height: ' + misureCaselle.altezza + 'px; width: 100%; margin: 0; background-color:white; color:black;"></textarea><br>');
                                        //TASK-5d3fea89: il nome senza cartella e, in sola lettura, il perche' accanto (intero al passaggio del mouse); sfondo e bordo propri.
                                        label = me.etichettaDellaCasella(nome_schema, null, me.indicazioneSolaLettura(notaSolaLettura, isEditable, descrizioniAlterate));
                                        column.append(label).append(textarea);
                                        me.segnaCasellaInSolaLettura(textarea, notaSolaLettura);
                                        if (!(isEditable && refEditabile)) {
                                            me.segnaCasellaDisattivata(textarea);
                                        }
                                        row.append(column);
                                        if (row.children().length == misureCaselle.perRiga) {
                                            $("#editReferenza").append(row);
                                            row = $('<div class="row"></div>');
                                        }
                                    }
                                }
                                lastStileSchemaInserito = postoNelloSchema + 1;
                            }
                            //Il nome completo, gruppo compreso, lo porta gia' il tratto.
                            currentCharacterStyle = tratto.nomeCompleto;
                            var label = '<label style="margin-top: 10px;color:' + (stileInMismatch ? 'gold' : 'white') + ';">' + currentCharacterStyle + '</label><br>';
                            let isEditable = true;
                            if (pluginMiddleware.isSchemaEditable != null) {
                                isEditable = pluginMiddleware.isSchemaEditable(currentCharacterStyle);
                            }
                            //I20-1132: fondamentale in sola lettura per regola dell'agenzia.
                            var notaSolaLettura = me.notaDescrizioneInSolaLettura(descrizioniInSolaLettura, currentCharacterStyle);
                            if (notaSolaLettura != null) {
                                isEditable = false;
                            }

                            //I20-1123: il primo class resta, vuoto (era "hideble"): dei due class della casella vale il primo,
                            //e il secondo non e' mai valso. Toglierlo del tutto avrebbe acceso il secondo, e cambiato il salvataggio.
                            var textarea = $('<textarea ' + (isEditable && refEditabile ? '' : 'readonly') + ' class="" labelCorrispondente="descrizione" currentCharacterStyle="' + currentCharacterStyle + '" class="textArea nonCancellareSeVuoto' + (stileInMismatch ? ' mismatchInImpaginato' : '') + '" name="myTextarea" style="height: ' + misureCaselle.altezza + 'px; width: 100%; margin: 0; background-color:white; color:black;' + (stileInMismatch ? ' border: 2px solid gold;' : '') + '"></textarea><br>');
                            //TASK-5d3fea89: il nome senza cartella e, in sola lettura, il perche' accanto (intero al passaggio del mouse); sfondo e bordo propri.
                            //TASK-4b0592eb: sulle caselle gialle l'icona dell'anteprima della descrizione del server.
                            label = me.etichettaDellaCasella(currentCharacterStyle, stileInMismatch ? 'gold' : null, me.indicazioneSolaLettura(notaSolaLettura, isEditable, descrizioniAlterate), stileInMismatch);
                            var column = $('<div class="column" style="' + me.stileDellaColonna(grandezzeBox) + '"></div>').append(label).append(textarea);
                            me.segnaCasellaInSolaLettura(textarea, notaSolaLettura);
                            if (!(isEditable && refEditabile)) {
                                me.segnaCasellaDisattivata(textarea, stileInMismatch);
                            }
                            row.append(column);

                            //Il testo del tratto, quello che si vede nella textarea. La normalizzazione
                            //passa carattere per carattere come faceva il ciclo vecchio, e l'a capo
                            //diventa "\n". Il confronto col server non si fa piu' qui (I20-1143).
                            var testiDelTratto = TestoTag.testiDelTratto(tratto.contenuto, normalizzaCarattere);
                            var currentTextarea = row.find('textarea').last();
                            currentTextarea.val(testiDelTratto.perLaTextarea); // Aggiungi il contenuto alla textarea qui
                        }
                    }


                    if (row.children().length == misureCaselle.perRiga) {
                        $("#editReferenza").append(row);
                        row = $('<div class="row"></div>');
                    }

                    completaLoSchema();

                    // Aggiungi l'ultima riga a #editReferenza, anche se ha solo una colonna                               
                    if (row.children().length > 0) {
                        $("#editReferenza").append(row);
                    }
                    
                    row = $('<div style="display:none;" class="row"></div>');
                    //scorriamo contentObjParsedStiles e cerchiamo gli stili che contengono _$Hidden, per ognuno creiamo un textarea nascosto con label corrispondente al nome dello stile senza $Hidden
                    for (let $j = 0; $j < contentObjParsedStiles.length; $j++) {
                        let stile = contentObjParsedStiles[$j].stile;
                        let content = contentObjParsedStiles[$j].content;
                        //TASK-5d3fea89: quelli gia' mostrati al loro posto nello schema non si ripetono qui.
                        if (nascostiDellaDescrizione.some(n => n.mostrato && n.stileServer === stile)) {
                            continue;
                        }
                        if (stile.indexOf("_$Hidden") >= 0) {
                            let nome_stile = stile.replace("_$Hidden", "");
                            let label = '<label style="margin-top: 10px;color:white;">' + nome_stile + '</label><br>';
                            //I20-1084: trattonascosto dice al salvataggio che l'operatore questo campo non lo vede.
                            let textarea = $('<textarea labelCorrispondente="descrizione" trattonascosto="1" currentCharacterStyle="' + nome_stile + '" class="textArea nonCancellareSeVuoto" name="myTextarea" style="height: 50px; width: 100%; background-color:white; color:black;">' + content + '</textarea><br>');
                            row.append(label).append(textarea);
                        }
                    }

                    if (row.children().length > 0) {
                        $("#editReferenza").append(row);
                    }
                    //I20-1132: le note delle caselle in sola lettura, su una riga sotto i campi; non quelle gia' accanto a una casella.
                    me.mostraNoteSolaLettura(descrizioniAlterate);
                    var button = $('<sp-action-button id="salvaButton" style="color:lightgreen; margin-right:10px;">Salva modifiche</sp-action-button>');
                    button.on('click', function () {
                        me.salvaModifiche(schedaRef, codice, box, meccanica, page);
                    });

                    $("#pulsantiExtra").empty();
                    $("#pulsantiExtra").append(button);

                    //I20-1143: in giallo, sotto i campi e le note, le differenze col server che non
                    //stanno su una casella: un blocco che nel box manca, l'ordine, lo stile di paragrafo.
                    me.mostraGialloDescrizione(gialloDescrizione.righe);
                    //TASK-4b0592eb: le icone delle caselle gialle mostrano la descrizione del server.
                    me.attivaAnteprimaDelServer(campoDescrizioneDelPrimario != null ? campoDescrizioneDelPrimario.content : "");

                    break;
                }
            }

            //I20-993: il Salva deve esserci sempre. Nasceva soltanto dentro il ramo che disegna
            //il campo descrizione del box, quindi su un box senza quel campo non compariva, e
            //si nascondeva anche quando la Tab5 non era visibile. Qui si garantisce che ci sia.
            if ($("#salvaButton").length === 0) {
                var salvaSempre = $('<sp-action-button id="salvaButton" style="color:lightgreen; margin-right:10px;">Salva modifiche</sp-action-button>');
                salvaSempre.on('click', function () {
                    me.salvaModifiche(schedaRef, codice, box, meccanica, page);
                });
                $("#pulsantiExtra").append(salvaSempre);
            }
            //I20-1077: lo stesso salvataggio del pulsante, per chi lo chiede da codice (la scelta del
            //testo del box nella finestra delle differenze). Premere il pulsante con trigger("click")
            //lo faceva partire due volte: il secondo giro trovava la scheda occupata (SRF-01).
            me.salvaModificheDellaScheda = function () {
                me.salvaModifiche(schedaRef, codice, box, meccanica, page);
            };

            $("#salvaButton").css("display", "");
            //TASK-22d7fad2: su un derivato non c'e' niente da salvare con la revisione.
            if (schedaDiDerivato) {
                $("#salvaButton").remove();
            }

            //writeDebugMessageForCrash("Inizio cambio strutturale");


            if (cambiStrutturaliJs.getCambioStrutturalePath != null && me.mostraAzioniStrutturaliInEdit()) {
                //Implementazioni path di cambio strutturale

                //I20-1157: l'area della lavorazione, per le azioni che valgono solo in alcune aree
                let areaLav = ficoProcess.getAreaLavorazioneCorrente();
                let cambiStrutturali = await cambiStrutturaliJs.getCambioStrutturalePath(primario, box, areaLav ? areaLav.sigla : null);
                me.azioniStrutturaliDisponibili = cambiStrutturali;
                me.azioniDiGruppo = primario.recordInTracciato["Referenza.Codice"] != primario.recordInTracciato["Scatto.CodiceGruppo"];
                if (cambiStrutturali.length > 0) {
                    //Scansiono groupIndd per capire quali labels ci sono
                    let labInBox = Utility.getAllFieldsInGroup(box);

                    //TASK-5d3fea89: una linea sottile la separa dalla descrizione.
                    let divCampiOfferta = $('<div id="edit_campi_offerta" style="margin-top: 14px; padding-top: 2px; border-top: 1px solid #5f5f5f;"></div>');

                    divCampiOfferta.append('<h3 style="color:white;">Azioni sul box</h3>');

                    //let spMenu = $("<select id=\"cmbActCambioStrutturale\"><select>");
                    //spMenu.append($('<option selected></option>').text("Seleziona un'azione").val("0"));
                    let spPicker =
                        $("<sp-picker id=\"cmbActCambioStrutturale\"></sp-picker>");
                    spPicker.append(
                        $('<sp-menu slot="options"></sp-menu>').append($('<sp-menu-item selected selected></sp-menu-item>').text("Seleziona un'azione").val("0"))
                    );

                    let spMenu = spPicker.find("sp-menu");


                    //I20-1063: lo stesso controllo serve alla selezione multipla, e sta in cambiStrutturali.
                    let etichetteNelBox = labInBox.map(c => Utility.parseLabel(c.label));
                    //I20-1297: le azioni che il box ammette, per la tendina a gruppi.
                    let azioniPossibili = [];
                    for (let cs = 0; cs < cambiStrutturali.length; cs++) {
                        let obj = cambiStrutturali[cs];

                        //Richiesto filtro campi, condizione di esistenza: basta che almeno uno ci sia.
                        let canDo = cambiStrutturaliJs.azioneConCampiNelBox(obj, etichetteNelBox);

                        if (canDo) {
                            spMenu.append(
                                //$('<option></option>').text(obj.titolo).val(obj.id)
                                $('<sp-menu-item></sp-menu-item>').text(obj.titolo).val(obj.id)
                            );
                            azioniPossibili.push(obj);
                        }



                    }

                    //I20-1297: quello che succede scelta un'azione, dalla tendina di sempre o da quella a gruppi.
                    //titoloPannello e' il titolo del pannello dell'azione ("Cambia in meccanica \u203A SpendiPunti");
                    //senza, il titolo dell'azione, come prima.
                    const scegliAzione = function (val, titoloPannello) {

                        let template_panelAzione = '<div id="az_$id" class="panel" style="width: 90%;margin: 0px auto;border: 1px solid #6e6e6e;border-radius: 6px;padding: 10px;margin-bottom: 10px;">'+
                                                '<div class="row" style="margin-bottom: 10px;">'+
                                                '<div class="col" style="font-size: 13px;width:90%;">$tit</div>' +
                                                '<div class="delAzButton" class="col" style="width: 10%;text-align: center;margin-top: -10px;background-color: white;color: black;border-radius: 5px;margin-right: -5px;height: 20px; cursor:pointer;"><div style="margin-top: 3px;">X</div></div>'
                                                '</div></div>';
                        

                        //if ($("#azioni_strutturali").find(".act" + val).length <= 0) {
                        if ($("#azioni_strutturali").find("#az_" + val).length <= 0) {
                            let objCS = cambiStrutturali.find(cs => cs.id == val);

                            //I20-1049: al salvataggio l'opzione gruppo/primario e' una sola per tutte le
                            //azioni: una che non ne ha in comune con quelle gia' aggiunte non si aggiunge.
                            if (me.azioniDiGruppo && cambiStrutturaliJs.opzioniComuni(me.azioniStrutturaliAggiunte().concat([objCS])).length == 0) {
                                messaggioUtente("Code SRF-99 L'azione \"" + objCS.titolo + "\" non si può applicare insieme a quelle già scelte: valgono per parti diverse del gruppo", "warning", false, 5);
                                return;
                            }
                            
                            let panelAzione = template_panelAzione.replace("$tit", () => titoloPannello || objCS.titolo).replace("$id", objCS.id);
                            let panelAzioneEl = $(panelAzione); 
                            for (let ist = 0; ist < objCS.istruzioni.length; ist++) {
                                console.log(objCS);
                                let istruzione = objCS.istruzioni[ist];
                                let contInstr = $("<div><div>");
                                contInstr.append("<span class=\"act" + val + "\">" + istruzione.field + "</span>");
                                if (istruzione.valore == null) {
                                    //Devo poterlo cambiare liberamente
                                    let currVal = primario.recordInTracciato[Utility.replaceAll(istruzione.field, "$", ".")];
                                    if (currVal == null) {
                                        currVal = "";
                                    }
                                    //I20-1137: i campi dei cambi strutturali restano nativi (data-sempre-nativo): a riposo, al passaggio
                                    //del mouse il campo vero rientrava nella riga e UXP non la ridisponeva bene, e il campo si spostava
                                    //sopra l'etichetta. Vale per le quattro caselle qui sotto.
                                    contInstr.append("<input style=\"width:100px;vertical-align:middle;background-color:#79d4e8;color:black;\" class=\"fieldCambioStrutturale\" data-sempre-nativo type=\"text\" id=\"" + istruzione.field + "\" value=\"" + currVal + "\"></input>");
                                    panelAzioneEl.append('<div class="row" style="display:block;"><div class="col" style="display:block;"><div style="color: white;width:100%">'+istruzione.field +'</div><div  style="width:100%"><input type="text" class="fieldCambioStrutturale singular-inputTextfield" data-sempre-nativo id="'+istruzione.field +'" style="width: 90%; color: black; background-color:white;" value="'+currVal+'"></input></div></div></div>');
                                }
                                else {
                                    if (typeof istruzione.valore === "object") {
                                        //Tendina di scelta
                                        //let cmb = $("<select id=\""+istruzione.field+"\" style=\"vertical-align:middle;\" class=\"fieldCambioStrutturale\"><select>");
                                        let cmb = $("<sp-picker id=\"" + istruzione.field + "\" style=\"vertical-align:middle;\" class=\"fieldCambioStrutturale\"><sp-picker>").append('<sp-menu slot="options"></sp-menu>');
                                        let flagSel = false;
                                        istruzione.valore.forEach(obj => {
                                            cmb.append(
                                                //$('<option></option>').text(obj).val(obj)
                                                $('<sp-menu-item' + (!flagSel ? " selected" : "") + '></sp-menu-item>').text(obj).val(obj)
                                            );
                                            flagSel = true;
                                        });

                                        cmb.val(istruzione.valore[0]);
                                        cmb.on('change', function (e) {
                                            let val = e.target.selectedOptions[0]._properties.values().next().value;
                                            $(this).val(val);
                                        });

                                        contInstr.append(cmb);
                                    }
                                    else {
                                        //Valore assegnato forzato
                                        contInstr.append("<input style=\"width:100px;vertical-align:middle;\" class=\"fieldCambioStrutturale\" data-sempre-nativo type=\"text\" readonly disabled id=\"" + istruzione.field + "\" value=\"" + istruzione.valore + "\"></input>");
                                        panelAzioneEl.append('<div class="row" style="display:block;"><div class="col" style="display:block;"><div style="color: white;width:100%;">'+istruzione.field +'</div><div style="width:100%"><input type="text" class="fieldCambioStrutturale singular-inputTextfield" data-sempre-nativo id="'+istruzione.field +'" readonly style="width: 90%; color: black; background:#dcdc82;" value="'+istruzione.valore+'"></input></div></div></div>');

                                    }
                                }


                            }


                            //I20-1278: sotto i parametri, il confronto, dal valore dell'azione.
                            panelAzioneEl.append(me.rigaConfrontoAzione("confrontoAzioneBox", objCS.confronto));

                            //$("#azioni_strutturali").append(contInstr);
                            $("#azioni_strutturali").append(panelAzioneEl);
                            me.aggiornaTendinaOpzioniStrutturali();

                            let tester = panelAzioneEl.find(".delAzButton");

                            panelAzioneEl.find(".delAzButton").on('click', function () {
                                console.log("Rimuovo azione strutturale: ");
                                console.log($(this).closest(".panel"));
                                $(this).closest(".panel").remove();
                                me.aggiornaTendinaOpzioniStrutturali();
                            });


                        }

                        $("#salvaButton").show();


                        // requestAnimationFrame(() => {
                        //     const $tab = $("#Tab5");
                        //     $tab.scrollTop($tab[0].scrollHeight);
                        // });
                        // const $tab = document.getElementById("Tab5");
                        // $tab.scrollTo({
                        //     top: $tab.scrollHeight,
                        //     behavior: "smooth" // Spesso risolve i problemi di freeze dell'hit-area
                        // });

                        // // Piccolo hack per forzare il refresh degli eventi di clic
                        // $("#Tab5").css("opacity", 0.99);
                        setTimeout(() =>                         
                        $("#Tab5").scrollTop($("#Tab5")[0].scrollHeight - $("#Tab5")[0].clientHeight), 50);


                    };

                    //spMenu.on('change', function (e) {
                    spPicker.on('change', function (e) {
                        //let val = e.target.selectedOptions[0]._properties.values().next().value;
                        let val = $(this).val();
                        if (val == "0")
                            return;

                        Menu.setPickerValue($("#cmbActCambioStrutturale"), "0", false);
                        scegliAzione(val);
                    });

                    //I20-1297: se il plugin di agenzia dichiara i gruppi delle azioni, la tendina e' quella a
                    //gruppi, con i sottomenu di lato; senza gruppi resta lo sp-picker di sempre.
                    let vociTendina = cambiStrutturaliJs.vociDellaTendina(azioniPossibili, pluginMiddleware.gruppiAzioni(), {
                        condizioneVale: (blocchi) => cambiStrutturaliJs._matchCambioStrutturale(primario.recordInTracciato, blocchi, labInBox),
                        testoDelCampo: (etichetta) => cambiStrutturaliJs.testoDelCampoNelBox(labInBox, etichetta)
                    });
                    let controlloAzioni = vociTendina == null
                        ? spPicker
                        : Tendina.crea({ id: "tndActCambioStrutturale", voci: vociTendina, limiti: { sopra: ["#header"], sotto: ["#footerRef", "#footer"] }, onScelta: (voce) => scegliAzione(voce.valore, voce.titoloPannello) });

                    let testataCampiOfferta = $("<div style=\"display:flex;\"></div>");
                    let testataCampiOffertaLeft = $("<div style=\"width:50%;display:flex;\"></div>");
                    let testataCampiOffertaRight = $("<div style=\"width:50%;text-align:right;display:flex;\"></div>");

                    //testataCampiOffertaLeft.append(spMenu);
                    testataCampiOffertaLeft.append(controlloAzioni);


                    if (me.azioniDiGruppo) {
                        //Se si tratta di un gruppo metto la scelta del estendi a tutto il gruppo o solo primario.
                        //I20-1049: nasce nascosta, la mostra aggiornaTendinaOpzioniStrutturali quando serve.
                        //let cmbMode = $("<select id=\"cmbTipoSalvataggioStrutturale\"><option selected value=\"tutto\">Per tutto il gruppo</option><option value=\"primario\">Solo il primario</option></select>")
                        let cmbMode = $("<sp-picker id=\"cmbTipoSalvataggioStrutturale\" style=\"display:none;\">")
                        cmbMode.on('change', function (e) {
                            let val = e.target.selectedOptions[0]._properties.values().next().value;
                            $(this).val(val);
                        })
                            .append(
                                $("<sp-menu slot=\"options\"></sp-menu>")
                                    // .append("<option selected value=\"tutto\">Per tutto il gruppo</option>")
                                    // .append("<option value=\"primario\">Solo il primario</option></select>")
                                    .append("<sp-menu-item selected value=\"tutto\">Per tutto il gruppo</sp-menu-item>")
                                    .append("<sp-menu-item value=\"primario\">Solo il primario</sp-menu-item>")

                            );



                        testataCampiOffertaRight.append(cmbMode);
                    }

                    let btnReset = vociTendina == null
                        ? $("<sp-action-buttom style=\"background-color: #f58ab2;border: 1px solid black;width: 100px;text-align: center;padding-top: 8px;cursor:pointer;margin-left:15px;\">RESET</sp-action-buttom>")
                        : Tendina.creaPulsanteReset();
                    btnReset.on('click', function () {

                            $("#azioni_strutturali").empty();
                            me.aggiornaTendinaOpzioniStrutturali();
                            me.editRefFieldController.checkStato();
                            
                        });

                    //I20-1297: con la tendina a gruppi il RESET sta subito accanto alla tendina; senza, dov'era.
                    if (vociTendina == null) {
                        testataCampiOffertaRight.append(btnReset);
                    }
                    else {
                        testataCampiOffertaLeft.css("align-items", "center").append(btnReset);
                    }

                    let btnSalva = $("<sp-action-buttom style=\"background-color: #98dc9b;border: 1px solid black;width: 100px;text-align: center;padding-top: 8px;cursor:pointer;\">SALVA</sp-action-buttom >")
                        .on('click', function () {

                        });
                    //testataCampiOffertaRight.append(btnSalva);


                    testataCampiOfferta.append(testataCampiOffertaLeft);
                    testataCampiOfferta.append(testataCampiOffertaRight);

                    divCampiOfferta.append(testataCampiOfferta);//spMenu);
                    divCampiOfferta.append('<div id="azioni_strutturali" style=\"color:white;margin-top:15px;\"></div>');

                    $("#editReferenza").append(divCampiOfferta);
                }
            }



            setTimeout(function () {

                //writeDebugMessageForCrash("Inizio try descrizioni regionali e canale");
                //Le descrizioni della referenza, o del gruppo per un membro di un gruppo
                //(archivioDescrizioneDelPrimario, I20-1143): una copia, perche' il controller la cambia.
                let archivioDelController = archivioDescrizione.slice();

                let compiledFields = primario.recordInTracciato.compiledFields;

                //I20-1132: le fondamentali in sola lettura partono come non toccate, anche se il box differisce.
                //I20-1143: anche quelle alterate dall'esportazione; e coi testi composti dal server un
                //campo che ne differisce per soli spazi o a capo si salva.
                me.editRefFieldController = new InputEditController($("#editReferenza"), convalidaFirmaRevisione, archivioDelController, compiledFields, descrizioniInSolaLettura.map(function (d) { return d.fondamentale; }), me.testiCompostiDelPrimario(me.schedeRefDati));
                //I20-1090: la descrizione nei meta (sola lettura, niente revisione) e i suoi pulsanti.
                me.applicaStatoMetaDescrizione();
                //TASK-22d7fad2: su un derivato anche gli altri campi restano fermi.
                if (schedaDiDerivato) {
                    me.editRefFieldController.solaLettura = true;
                }
                //writeDebugMessageForCrash("Fine try descrizioni regionali e canale");
            }, 5);

            //I20-992: la pre analisi del box si fa una volta sola, all'apertura della scheda.
            //Prima ripartiva a ogni ritorno alla schermata di edit - anche solo tornando dalle
            //foto - e su box pesanti l'attesa si ripeteva senza che nulla fosse cambiato.
            //Si aggiorna solo con l'Aggiorna del modal o riaprendo la scheda, che passa da
            //svuotaRef e quindi dimentica.
            //L3: si rifa' anche dopo un'operazione sulle foto della scheda (differenzeDaRicalcolare).
            if (me.differenzeDaRicalcolare()) {
                me.memorizzaSegnalazioni(await me.differenzeDatiNelBox(box, schedaRef));
            }

            const segnalazioniDellaScheda = me.segnalazioniInMemoria() || [];
            //I20-1081: il box di un tipo diverso da quello del dato si dice subito, in rosso.
            me.avvisaDifferenzeGravi(segnalazioniDellaScheda);
            //IST-664: le voci del bollino prima dei ricontrolli, per sapere se le altre viste vanno avvisate.
            const vociPrimaDeiRicontrolli = me.vociDelBollinoDi(box);
            //I20-1178: prima le CSF-013 del bollino si rimisurano, e quelle non piu' vere si tolgono.
            box = me.ricontrollaConflittiDelBollino(box);
            //IST-661: e si tolgono le segnalazioni personalizzate sul record che sul dato non scattano piu'.
            box = me.ricontrollaSegnalazioniDelRecord(box);
            //I20-1056, lotto 4: anche le segnalazioni di impaginazione del bollino del box.
            me.leggiVociBollino(box);
            me.aggiornaPulsanteSegnalazioni();
            //IST-664: se i ricontrolli hanno tolto qualcosa lo sanno anche la schermata e il report.
            me.avvisaVisteDelleVociCambiate(box, vociPrimaDeiRicontrolli);

            //I20-992: proposta una volta per scheda. Si segna prima del setTimeout, perche'
            //quello che conta e' la decisione presa qui: se si segnasse dentro la finestra,
            //due passaggi ravvicinati dalla schermata di edit ne aprirebbero due.
            if (me.deveAprirsiDaSola(segnalazioniDellaScheda, codice, me.vociBollinoInMemoria())) {
                me.segnaSegnalazioniGiaProposte();
                setTimeout(function () {
                    me.mostraModalSegnalazioni();
                }, 5);
            }


            indesignEvents.setBusy(false);

        }
        catch (e) {
            //messaggioUtente("Errore durante il caricamento delle informazioni in formazione scheda ref: " + e, "error");
            console.log(e);
        }

        $("#cambiaMeccanicaButton").attr("codice", codice);
        $("#cambiaMeccanicaButton").show();

        //writeDebugMessageForCrash("Fine init scheda ref");

        hideLoading();
        onresizeWindow();

    },

    /// Riporta nel box la descrizione come la dice il server, senza toccare il dato: allinea
    /// il box a quello che il Report Integrita' si aspetta di leggerci.
    /// I20-993: elimina una variante di descrizione, cioe' la "chiude". Passa dallo stesso
    /// endpoint del revisore, con sender indd: stessa logica, stesso registro, nessuna seconda
    /// strada per cancellare le stesse righe. La nazionale non arriva mai qui, e comunque il
    /// server la rifiuta.
    eliminaVarianteDescrizione(dna, variante, aEliminazioneAvvenuta) {
        var me = this;

        if (!variantiDescrizione.siPuoChiudere(variante)) {
            messaggioUtente("Code SRF-95 La descrizione nazionale non si puo' eliminare", "warning", false, 4);
            return;
        }

        var eSingola = dna.codice === dna.codice_gruppo;

        //RevisoreController e' un Controller senza ApiController: i parametri complessi non si
        //legano dal corpo JSON ma dal form, ed e' cosi' che li manda il revisore. Mandando JSON
        //il binding non legava niente, la coda restava vuota e il server rispondeva Esito falso
        //senza errore, che e' il default di BoolResult.
        //
        //I campi nulli vanno omessi, non mandati vuoti: una stringa vuota si lega come "" e non
        //come null, e il confronto con la colonna nulla non troverebbe la riga.
        var corpo = "idPromo=0";
        corpo += "&coda[0].Codice=" + encodeURIComponent(eSingola ? dna.codice : "");
        corpo += "&coda[0].CodiceGruppo=" + encodeURIComponent(dna.codice_gruppo != null ? dna.codice_gruppo : "");

        if (variante.area != null && String(variante.area).trim() !== "") {
            corpo += "&coda[0].revRegionale.area=" + encodeURIComponent(variante.area);
        }

        if (variante.canale != null && String(variante.canale).trim() !== "") {
            corpo += "&coda[0].revRegionale.canale=" + encodeURIComponent(variante.canale);
        }

        var xhr = new XMLHttpRequestClient();

        xhr.onload = async function (objResult, parsed) {
            if (!parsed) {
                try { objResult = JSON.parse(objResult); }
                catch (e) {
                    messaggioUtente("Code SRF-96 Eliminazione variante: risposta non leggibile: " + e, "error", false, 5);
                    return;
                }
            }

            if (objResult == null) {
                messaggioUtente("Code SRF-97 Eliminazione variante: il server non ha risposto nulla di leggibile", "error", false, 5);
                return;
            }

            if (objResult.esito === false) {
                var motivo = objResult.error != null && objResult.error !== "" ? objResult.error : "nessun motivo indicato dal server";
                messaggioUtente("Code SRF-97 Il server ha rifiutato l'eliminazione: " + motivo, "error", false, 5);
                return;
            }

            messaggioUtente("Descrizione " + variantiDescrizione.etichetta(variante) + " eliminata", "success", false, 4);

            //Non si ricarica la scheda: la rifarebbe con l'elenco di varianti gia' scaricato, in
            //cui quella appena eliminata c'e' ancora, e la linguetta tornerebbe. L'allineamento
            //lo fa chi ha chiesto l'eliminazione, che quell'elenco ce l'ha in mano.
            if (typeof aEliminazioneAvvenuta === "function") {
                aEliminazioneAvvenuta();
            }
        };

        xhr.onerror = function () {
            messaggioUtente("Code SRF-98 Errore di rete durante l'eliminazione della variante", "error", false, 5);
        };

        xhr.send("Revisore/elimina/0/0/1", corpo, "PUT", "application/x-www-form-urlencoded");
    },

    async applicaDescrizioneDaServer() {
        try {
            const contenuto = this.descrizioneCompilataDelPrimario(this.schedeRefDati);

            if (contenuto == null) {
                messaggioUtente("Code SRF-91 Nessuna descrizione compilata dal server per questa referenza", "warning", false, 4);
                return;
            }

            const box = this.refSelected != null ? this.refSelected.item : null;

            if (box == null || !box.isValid) {
                messaggioUtente("Code SRF-92 Il box non e' piu' valido: descrizione non applicata", "error", false, 4);
                return;
            }

            const campo = Utility.getFieldByLabel("descrizione", box);

            if (campo == null) {
                messaggioUtente("Code SRF-93 Il box non ha un campo descrizione", "warning", false, 4);
                return;
            }

            //Lo stesso passaggio che usa il salvataggio delle modifiche: il contenuto e' gia'
            //nella forma a tag di stile di carattere.
            TestoTag.applicaTagStringToInndTextFrame(campo, contenuto, box.geometricBounds);
            //L4: la TTG-01 della descrizione esce dal bollino se gli stili ora ci sono.
            this.togliStiliMancantiRisolti(box, [campo]);
            messaggioUtente("Descrizione allineata al dato del server", "success", false, 3);

            //La schermata di edit legge il box: dopo averlo cambiato va rifatta, altrimenti
            //continuerebbe a mostrare la descrizione di prima.
            //
            //I20-992: e va rifatta anche la pre analisi, che altrimenti resterebbe quella di
            //prima e continuerebbe a contare una segnalazione appena risolta. E' l'eccezione al
            //"una volta sola": non e' un ritorno alla schermata, e' il box che e' cambiato per
            //volonta' dell'operatore, quindi vale come l'Aggiorna della finestra. Quello che
            //non si rimette e' l'apertura automatica: il conto si aggiorna, il segnalino
            //sparisce se non resta altro, ma nessuna finestra torna davanti da sola.
            this.dimenticaSegnalazioni();
            await this.selectSchedaRef(1);
            //IST-664: il dato del box e' cambiato: il report sposta la riga fra i Risolti, se lo e'.
            await this.avvisaReportDeiBoxRifatti([this.refSelected != null ? this.refSelected.item : box], "scheda");
        }
        catch (error) {
            console.error(error);
            messaggioUtente("Code SRF-94 Errore applicando la descrizione dal server: " + error.message, "error", false, 5);
        }
    },

    /// TASK-22d7fad2: l'icona Reimpagina box del footer. Con un box solo chiede conferma, e nel
    /// Volantino, per un box che non e' un derivato, offre "Impagina come derivato" con la pagina:
    /// in quel caso il box resta com'e' e ne nasce un derivato a quella pagina. Con piu' box la
    /// conferma e' quella della selezione multipla. Chi rifa' il box da codice (l'allineamento dopo
    /// il Salva, i meta del box) chiama applicaReimpaginazione, senza domande.
    async chiediReimpaginazione() {
        var schedaRef = this.schedeRefDati;
        if (this.inSelezioneMultipla || schedaRef == null || schedaRef.length == 0 || this.refSelected == null) {
            return await this.applicaReimpaginazione();
        }

        var idLavRec = this.idLavRecDelBoxAperto();
        var voce = this.voceDellaSelezioneMultipla(this.refSelected, schedaRef);
        var tipoLavorazione = typeof ficoProcess !== "undefined" && ficoProcess != null && typeof ficoProcess.getTipoLavorazioneCorrente === "function"
            ? ficoProcess.getTipoLavorazioneCorrente()
            : null;
        var scelta = await BoxDerivati.chiediReimpagina({
            codiceGruppo: voce.codice,
            descrizione: voce.descrizione,
            eDerivato: idLavRec > 0,
            puoDerivare: BoxDerivati.puoDerivare(tipoLavorazione, idLavRec),
            nomiPagine: BoxDerivati.nomiPagine(docInLavorazione)
        });

        if (scelta.azione === "reimpagina") {
            return await this.applicaReimpaginazione();
        }
        if (scelta.azione === "derivato") {
            return await BoxDerivati.creaEImpagina({ codiceGruppo: voce.codice, idRec: this.idRecDelBoxAperto(), idLavRec: idLavRec, pagina: scelta.pagina });
        }
        return null;
    },

    /// TASK-22d7fad2: cosa si dice in cima alla scheda di un box derivato.
    TESTO_SCHEDA_DERIVATO: "Box derivato: revisione dei campi, azioni sul box, Struttura e Sgruppa si fanno dal box originale. Da qui: foto, noRender, foto extra, testi del box, Reimpagina ed Elimina.",

    /// TASK-22d7fad2: il contrassegno "DERIVATO" accanto al codice nel titolo della scheda, e la voce
    /// Struttura del sottomenu, che su un derivato non si offre. In vista controllata la voce
    /// resta nascosta comunque (la nasconde il report).
    segnaSchedaDiDerivato(eDerivato) {
        $("#segnoDerivato").remove();
        var voceStruttura = $(".subTab5").find('img[tab="Tab13"]');
        if (eDerivato) {
            $("#testoCodiceTitolo").before($('<span id="segnoDerivato" style="flex: 0 0 auto; margin-right: 6px; padding: 0 4px; font-size: 10px; line-height: 14px; border-radius: 3px; background-color: #ffd24d; color: black;"></span>').text("DERIVATO"));
            voceStruttura.hide();
        }
        else if (!this.inVistaControllata()) {
            voceStruttura.show();
        }
    },

    /// TASK-22d7fad2: dopo una modifica registrata dal box originale (revisione, azione sul box,
    /// struttura), se nel documento ci sono suoi derivati lo si dice: vanno reimpaginati per
    /// prendere il dato nuovo. Non si rifanno da soli.
    avvisaDerivatiDelBoxAperto() {
        try {
            if (this.inSelezioneMultipla || this.refSelected == null) {
                return;
            }
            var dna = Utility.getDnaOfBox(this.refSelected.item);
            if (dna == null || DnaBox.idLavRecDi(dna) > 0) {
                return;
            }
            var testo = BoxDerivati.testoAvvisoDerivati(BoxDerivati.derivatiNelDocumento(docInLavorazione, dna.codice_gruppo, dna.idRec, Utility.getDnaOfBox));
            if (testo != null) {
                messaggioUtente(testo, "warning", false, 10);
            }
        }
        catch (e) {
            console.warn("Avviso dei derivati non dato:", e);
        }
    },

    async applicaReimpaginazione(){
        //I20-1140: il box rifatto, per chi deve seguirlo dopo (il Salva della scheda).
        this.boxReimpaginato = null;
        //I20-1063: con piu' box selezionati si rifanno tutti.
        if (this.inSelezioneMultipla) {
            return await this.reimpaginaSelezioneMultipla();
        }
        var schedaRef = this.schedeRefDati;
        if (schedaRef == null || schedaRef.length == 0) {
            messaggioUtente("Code SRF-1 Scheda ref non trovata", "error");
            console.error("Code SRF-1 Scheda ref non trovata");
            return;
        }

        var esito;
        try {
            esito = await this.rifaiBox(schedaRef, this.refSelected.item);
        }
        catch (e) {
            var motivo = e && e.message ? e.message : String(e);
            messaggioUtente(motivo, "error");
            console.error(motivo);
            return;
        }
        //Il box nuovo resta selezionato: e' quello su cui l'operatore sta lavorando.
        Utility.selezionaBox(esito != null ? (esito.boxFinale || esito.boxAggiunto) : null);
        this.boxReimpaginato = esito != null ? (esito.boxFinale || esito.boxAggiunto || null) : null;
        await this.avvisaReportDeiBoxRifatti([this.boxReimpaginato], "reimpaginaPagina");
        return esito;
    },

    /// Rifa' un box dalla sua scheda, nella posizione del box di prima, e restituisce l'esito di
    /// impaginazioneSingoloIndd. Senza la pagina del box lancia l'errore SRF-22. I20-1063: la usano
    /// il Reimpagina della scheda e quello della selezione multipla.
    /// I20-1233: boundsDestinazione, se c'e', e' la posizione in cui esce il box nuovo al posto di quella
    /// del box di prima (gli scambi del menabo' avanzato del Report Correggo).
    async rifaiBox(schedaRef, boxPrecedente, boundsDestinazione = null) {
        //I20-1124: il box nuovo esce nella posizione del box di prima; e' il box di prima che va da
        //parte, scostato di dieci punti, al 60%, sul livello cloneVecchioImpaginato. Prima era il
        //contrario: il nuovo usciva scostato e il vecchio restava al suo posto su InPagina, dove
        //la mappa dell'impaginato lo contava due volte.
        var bounds = boundsDestinazione != null ? boundsDestinazione : misureDelBoxConLaBase(boxPrecedente);

        var pagina = null;
        try {
            pagina = boxPrecedente.parentPage.name;
        } catch { }

        if (pagina == null || pagina === "") {
            throw new Error("Code SRF-22 Impossibile recuperare la pagina di destinazione.");
        }

        //TASK-ca393f2c: con la lista vecchia il box nuovo non uscirebbe, e quello di prima resterebbe da parte.
        pluginMiddleware.verificaListaAllineata(schedaRef);

        try {
            VersionePrecedente.mettiDaParte(boxPrecedente, docInLavorazione);
        }
        catch (e) {
            console.error("Code SRF-131 La versione precedente del box non e' stata messa da parte: " + e);
            messaggioUtente("Code SRF-131 La versione precedente del box non e' stata messa da parte: " + (e && e.message ? e.message : e), "warning", false, 6);
        }

        //I20-1056: rifare un box non apre la schermata delle segnalazioni: restano nel suo bollino.
        var esito = await impaginazioneSingoloIndd(schedaRef, pagina, false, null, false, bounds, false, false);
        return esito;
    },

    mostraSecondaSchermataClonazione(element, idKitLavorazione, selezioneClonazione, allElementGruppo, skipImpaginazione) {
        let me = this;
        var $body = $("#bodyClonaRecord");
        var $footer = $("#footerClonaRecord");

        if (!selezioneClonazione || !selezioneClonazione.item || !selezioneClonazione.item.Dato) {
            messaggioUtente("Code SRF-23 Sorgente clonazione non valida", "error", false, 4);
            return;
        }

        var itemSelezionato = selezioneClonazione.item;

        if (allElementGruppo && allElementGruppo.length > 0) {
            var idTracciato = itemSelezionato.idTracciato;
            var tuttiHannoSorgenteValida = allElementGruppo.every(el => {
                return el.riscontriInAltriTracciati.tuttiRiscontri.find(r => r.idTracciato == idTracciato && r.Dato) != null;
            });

            if (!tuttiHannoSorgenteValida) {
                messaggioUtente("Code SRF-24 Tutti gli elementi del gruppo devono avere una sorgente di clonazione valida e con lo stesso tracciato", "error", false, 5);
                return;
            }
        }

        var dati = [];

        allElementGruppo.forEach(el => {
            var riscontro = el.riscontriInAltriTracciati.tuttiRiscontri.find(r => r.idTracciato == itemSelezionato.idTracciato);
            if (riscontro && riscontro.Dato) {
                dati.push(riscontro.Dato);
            }
        });

        if (!dati || dati.length === 0) {
            messaggioUtente("Code SRF-25 Nessun dato disponibile per la clonazione", "error", false, 4);
            return;
        }

        var listCampiNonEditabili = [];
        var listCampiEditabiliPrioritari = [];

        try { listCampiNonEditabili = pluginMiddleware.getCampo("listCampiNonEditabili") || []; } catch { }
        try { listCampiEditabiliPrioritari = pluginMiddleware.getCampo("listCampiEditabiliPrioritari") || []; } catch { }

        $body.empty();

        var html = "";
        html += "<div class='clona-seconda-schermata' style='height:100%; display:flex; flex-direction:column; gap:8px; padding:10px; box-sizing:border-box; overflow:hidden;'>";

        html += "  <div style='padding:8px 10px; background:#f5f7fa; border:1px solid #d9e1ea; border-radius:8px; flex:0 0 auto;'>";
        html += "      <div style='font-size:16px; font-weight:bold; margin-bottom:2px;'>Modifica dati da clonare</div>";
        html += "      <div style='font-size:12px; color:#666; line-height:1.3;'>Controlla i campi proposti prima di creare il clone.</div>";
        html += "  </div>";

        html += "  <div style='padding:6px 10px; border:1px solid #dcdcdc; border-radius:8px; background:#fff; flex:0 0 auto;'>";
        html += "      <div style='display:flex; flex-wrap:wrap; gap:10px 16px; align-items:center; font-size:11px; line-height:1.2;'>";
        html += "          <div style='color:#666;'><b>Sorgente</b>";
        html += "          <b> Promo: </b> " + me.escapeHtml((itemSelezionato.promo || "") + " ") +
            "          <b> Canale: </b> " + me.escapeHtml((itemSelezionato.canale || "") + " ") +
            "          <b> Area: </b> " + me.escapeHtml((itemSelezionato.area || "") + " ") +
            "          <b> Data: </b> " + me.formattaData(itemSelezionato.dataPromo) + "</div>";
        html += "      </div>";
        html += "  </div>";

        html += "  <div style='padding:8px 10px; border:1px solid #dcdcdc; border-radius:8px; background:#fafafa; flex:0 0 auto;'>";
        html += "      <div style='font-size:13px; font-weight:bold; margin-bottom:4px;'>Referenza da modificare</div>";
        html += "      <sp-picker id='pickerCodiceClonazione' style='width:100%;'>";
        html += "          <sp-menu slot='options' style='white-space:nowrap;'></sp-menu>";
        html += "      </sp-picker>";
        html += "  </div>";

        html += "  <div id='clonaLabelSpecialeContainer' style='flex:0 0 auto;'></div>";

        html += "  <div id='clonaRecordCampiScrollBox' style='padding:10px; border:1px solid #dcdcdc; border-radius:8px; background:#fff; flex:1 1 auto; overflow:auto; position:relative;'>";
        html += "      <div id='clonaRecordCampiContainer'></div>";
        html += "  </div>";

        html += "</div>";

        $body.html(html);

        me.renderPickerCodiciClonazione(dati);
        me.renderSelectLabelClonazione(dati[0]);
        me.renderCampiClonazione(
            dati,
            listCampiNonEditabili,
            listCampiEditabiliPrioritari,
        );

        $footer.html(
            "<div style='height:100%; display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; box-sizing:border-box; border-top:1px solid #ddd; background:#fafafa;'>" +
            "   <button type='button' id='btnIndietroClonaRecord' class='btn btn-secondary'>Indietro</button>" +
            "   <button type='button' id='btnEseguiClonaRecord' class='btn btn-primary' style='display:none;'>Clona record</button>" +
            "</div>"
        );

        $("#btnIndietroClonaRecord").off("click").on("click", function () {
            me.apriEMontaDialogClonaRecord(element, idKitLavorazione, allElementGruppo);
        });

        $("#btnEseguiClonaRecord").off("click").on("click", async function () {
            var esito = me.validaTuttiCampiClonazione(true);

            if (!esito.valido) {
                messaggioUtente("Code SRF-26 Alcuni campi non erano validi e sono stati ripristinati. Controlla i valori prima di procedere.", "warning", false, 5);
                return;
            }

            var datiClonazione = me.costruisciDatiFinaliClonazione(selezioneClonazione.item, dati, skipImpaginazione);

            if (!datiClonazione.ok) {
                messaggioUtente("Code SRF-27 " + datiClonazione.messaggio, "warning", false, 5);
                return;
            }

            var campiPrioritariNonModificati = me.getCampiPrioritariClonazioneNonModificati();
            if (campiPrioritariNonModificati.length > 0) {
                var confermaPromemoria = await me.confirmCampiPrioritariClonazioneNonModificati(campiPrioritariNonModificati);
                if (!confermaPromemoria) {
                    return;
                }
            }

            console.log("Dati finali clonazione:", datiClonazione.payloadFinale);

            me.clonaRecord(
                datiClonazione.payloadFinale.label,
                datiClonazione.payloadFinale.idAddestramento,
                datiClonazione.payloadFinale.pagina,
                datiClonazione.payloadFinale.codiceGruppo,
                datiClonazione.payloadFinale.meta
            );
        });
    },

    /// I20-1206: il codice gruppo con cui impaginare un record appena clonato. Istanta salva il clone
    /// con il gruppo dei soli codici clonati: un codice che nella promo vecchia era in un gruppo piu'
    /// grande diventa un singolo, e impaginarlo con il gruppo d'origine dava IDX-90. Un'Istanta che
    /// non lo restituisce lascia il codice gruppo di prima.
    codiceGruppoDelClone(risposta, codiceGruppoDOrigine) {
        var codiceGruppo = risposta != null && risposta.codiceGruppo != null ? String(risposta.codiceGruppo).trim() : "";
        return codiceGruppo !== "" ? codiceGruppo : codiceGruppoDOrigine;
    },

    async clonaRecord(label, idAddestramento, pagina, codiceGruppo, meta) {
        let me = this;
        var codiceBox = "";
        if (pagina != "0"){
            try {
                codiceBox = me.refSelected.item.label;
            } catch (e) {
                console.error("Errore durante il recupero del codiceBox:", e);
                return;
            }
        }
        indesignEvents.setBusy(true);
        showLoading("Clonazione in corso...");

        // Logica per ricollegare il box
        var xhr = new XMLHttpRequestClient();
        xhr.onload = async (objResult, parsed) => {
            try {
                console.log(objResult);
                if (!parsed) {
                    objResult = JSON.parse(objResult);
                }
                var clonazioneFallita = objResult.error != null && objResult.error != "";
                if (clonazioneFallita) {
                    messaggioUtente("Code SRF-28 Ricollegamento fallito: " + objResult.error, "error");
                    console.error("Code SRF-28 Ricollegamento fallito: " + objResult.error);
                }

                Modali.closeAllModal();
                if (pagina != "0"){
                    this.initSchedaRef(this.refSelected);
                }else if (!clonazioneFallita){
                    //I20-1206: dopo un errore la clonazione non e' completata, e non c'e' niente da impaginare.
                    hideLoading();
                    if (await Modali.confirm("Clonazione completata con successo. Vuoi impaginare subito l'elemento a pagina corrente?")) {
                        showLoading("Impaginazione in corso...");
                        await impaginaSingolo(me.codiceGruppoDelClone(objResult, codiceGruppo), null);
                    }
                }

                indesignEvents.setBusy(false);
                hideLoading();

            }
            catch (e) {
                indesignEvents.setBusy(false);
                hideLoading();
                messaggioUtente("Code SRF-29 errore generico " + e, "error");
                return;
            }
        }

        xhr.onreadystatechange = function () {
            console.log(xhr);
        };

        xhr.onerror = function () {
            indesignEvents.setBusy(false);
            hideLoading();
            console.log("error");
        };
        //creiamo un formData con codiceGruppo e il nome della pagina a cui si trova il box
        var formData = new FormData();
        var req = {
            idAddestramento: idAddestramento,
            pagina: pagina,
            label: label,
            meta: meta,
            codiceBox: codiceBox
        }
        // formData.append("codice", codice);
        // formData.append("pag", box.parentPage.name);
        // xhr.send("Menabo/inserisciBoxInPromoLavorazioniRecord/" + idKitLavorazione, formData, "PUT");                
        //xhr.send("Menabo/inserisciBoxInPromoLavorazioniRecord/" + idKitLavorazione, formData, "PUT");
        formData.append("req", JSON.stringify(req));
        xhr.send("Menabo/ClonaRecordRicollegato/"+idKitLavorazione, formData, "PUT");

    },

    costruisciDatiFinaliClonazione(selezioneClonazione, dati, skipImpaginazione) {
        let me = this;

        var pickerEl = document.getElementById("selectClonaTracciatoLabel");
        var labelSelezionata = "-1";

        if (pickerEl) {
            labelSelezionata = pickerEl.value || "-1";

            if (labelSelezionata === "-1") {
                var menuEl = pickerEl.querySelector("sp-menu[slot='options']");
                if (menuEl) {
                    labelSelezionata = menuEl.getAttribute("selectedoptions") || "-1";
                }
            }
        }

        if (labelSelezionata == null || labelSelezionata === "-1") {
            return {
                ok: false,
                messaggio: "Devi selezionare una label prima di procedere."
            };
        }

        var idAddestramento = null;
        try {
            idAddestramento = selezioneClonazione.idAddestramento;
        } catch { }

        if (idAddestramento == null) {
            return {
                ok: false,
                messaggio: "Impossibile recuperare l'idAddestramento."
            };
        }

        var pagina = "0";
        if (!skipImpaginazione) {
            try {
                pagina = me.refSelected.item.parentPage.name;
            } catch { }

            if (pagina == null || pagina === "") {
                return {
                    ok: false,
                    messaggio: "Impossibile recuperare la pagina di destinazione."
                };
            }
        }

        var payloadRecord = me.costruisciPayloadClonazione(dati);

        if (!Array.isArray(payloadRecord) || payloadRecord.length === 0) {
            return {
                ok: false,
                messaggio: "Nessun record valido da clonare."
            };
        }

        var codiceGruppo = dati[0]["Scatto.CodiceGruppo"];

        var meta = payloadRecord.map(function (record) {
            return JSON.stringify(record);
        });

        return {
            ok: true,
            payloadFinale: {
                label: labelSelezionata,
                idAddestramento: idAddestramento,
                pagina: pagina,
                codiceGruppo: codiceGruppo,
                meta: meta
            }
        };
    },

    aggiornaVisibilitaInputClonazione() {
        var $scrollBox = $("#clonaRecordCampiScrollBox");
        if ($scrollBox.length === 0) return;

        var scrollEl = $scrollBox[0];
        if (!scrollEl || typeof scrollEl.getBoundingClientRect !== "function") return;

        var containerRect = scrollEl.getBoundingClientRect();

        $scrollBox.find("input[type='text'], textarea").each(function () {
            var el = this;
            if (!el || typeof el.getBoundingClientRect !== "function") return;

            // se il parent è nascosto, nascondi anche l'input
            var parent = el.parentElement;
            if (parent && $(parent).css("display") === "none") {
                $(el).css("visibility", "hidden");
                return;
            }

            var rect = el.getBoundingClientRect();

            var fuoriSopra = rect.bottom < containerRect.top;
            var fuoriSotto = rect.top > containerRect.bottom;
            var fuoriSinistra = rect.right < containerRect.left;
            var fuoriDestra = rect.left > containerRect.right;

            if (fuoriSopra || fuoriSotto || fuoriSinistra || fuoriDestra) {
                $(el).css("visibility", "hidden");
            } else {
                $(el).css("visibility", "visible");
            }
        });
    },

    // renderCampiClonazione(datoOriginale, listCampiNonEditabili, listCampiEditabiliPrioritari, listCampiEreditaDalTracciato) {
    //     let me = this;
    //     var $container = $("#clonaRecordCampiContainer");
    //     $container.empty();

    //     var keys = Object.keys(datoOriginale || {}).sort(function (a, b) {
    //         return a.localeCompare(b, undefined, { sensitivity: "base" });
    //     });

    //     var keysPrioritari = [];
    //     var keysAltri = [];

    //     keys.forEach(function (key) {
    //         if (listCampiNonEditabili.includes(key)) return;
    //         if (key === "Tracciato.Label") return;
    //         if (!me.isCampoPrimitiveEditable(datoOriginale[key])) return;

    //         if (listCampiEditabiliPrioritari.includes(key)) {
    //             keysPrioritari.push(key);
    //         } else {
    //             keysAltri.push(key);
    //         }
    //     });

    //     var html = "";

    //     html += "<div id='clonaLabelSpecialeContainer'></div>";

    //     html += "<div style='margin-bottom:10px;'>";
    //     html += "  <div style='font-size:13px; font-weight:bold; margin-bottom:4px;'>Campi in evidenza</div>";
    //     html += "  <div id='clonaCampiPrioritari'></div>";
    //     html += "</div>";

    //     html += "<div style='margin-top:8px;'>";
    //     html += "  <button type='button' id='btnToggleAltriCampiClona' class='btn btn-secondary' style='width:100%;'>Mostra altri campi</button>";
    //     html += "  <div id='clonaCampiAltriWrapper' style='display:none; margin-top:10px;'>";
    //     html += "      <div style='font-size:13px; font-weight:bold; margin-bottom:4px;'>Tutti i campi</div>";
    //     html += "      <div id='clonaCampiAltri'></div>";
    //     html += "  </div>";
    //     html += "</div>";

    //     $container.html(html);

    //     me.renderSelectLabelClonazione(datoOriginale);

    //     keysPrioritari.forEach(function (key) {
    //         $("#clonaCampiPrioritari").append(
    //             me.creaEditorCampoClonazione(key, datoOriginale, listCampiEreditaDalTracciato)
    //         );
    //     });

    //     keysAltri.forEach(function (key) {
    //         $("#clonaCampiAltri").append(
    //             me.creaEditorCampoClonazione(key, datoOriginale, listCampiEreditaDalTracciato)
    //         );
    //     });

    //     $("#btnToggleAltriCampiClona").off("click").on("click", function () {
    //         var $wrap = $("#clonaCampiAltriWrapper");
    //         var visible = $wrap.css("display") !== "none";

    //         if (visible) {
    //             $wrap.css("display", "none");
    //             $(this).text("Mostra altri campi");
    //         } else {
    //             $wrap.css("display", "block");
    //             $(this).text("Nascondi altri campi");
    //         }

    //         setTimeout(function () {
    //             me.aggiornaVisibilitaInputClonazione();
    //         }, 0);
    //     });

    //     $("#clonaRecordCampiContainer")
    //         .off("blur", ".campo-clonazione-input")
    //         .on("blur", ".campo-clonazione-input", function () {
    //             me.validaCampoClonazione($(this), false);
    //         });

    //     var $scrollBox = $("#clonaRecordCampiScrollBox");

    //     $scrollBox.off("scroll.clonaInputVis");
    //     $scrollBox.on("scroll.clonaInputVis", function () {
    //         me.aggiornaVisibilitaInputClonazione();
    //     });

    //     $(window).off("resize.clonaInputVis");
    //     $(window).on("resize.clonaInputVis", function () {
    //         me.aggiornaVisibilitaInputClonazione();
    //     });

    //     setTimeout(function () {
    //         me.aggiornaVisibilitaInputClonazione();
    //     }, 0);
    // },
    
    renderCampiClonazione(dati, listCampiNonEditabili, listCampiEditabiliPrioritari) {
        let me = this;
        var $container = $("#clonaRecordCampiContainer");
        $container.empty();

        if (!Array.isArray(dati) || dati.length === 0) {
            $container.html("<div style='color:#777;'>Nessun dato disponibile.</div>");
            return;
        }

        dati.forEach(function (datoOriginale, index) {
            var codice = (datoOriginale && datoOriginale["Referenza.Codice"] != null) ? String(datoOriginale["Referenza.Codice"]) : ("record_" + index);

            var keys = Object.keys(datoOriginale || {}).sort(function (a, b) {
                return a.localeCompare(b, undefined, { sensitivity: "base" });
            });

            var keysPrioritari = [];
            var keysAltri = [];

            keys.forEach(function (key) {
                if (listCampiNonEditabili.includes(key)) return;
                if (key === "Tracciato.Label") return;
                if (!me.isCampoPrimitiveEditable(datoOriginale[key])) return;

                if (listCampiEditabiliPrioritari.includes(key)) {
                    keysPrioritari.push(key);
                } else {
                    keysAltri.push(key);
                }
            });

            var safeCodice = me.escapeHtmlAttr(codice);
            var html = "";

            html += "<div class='contenitore-codice-clonazione' data-codice='" + safeCodice + "' style='display:none;'>";

            html += "  <div style='margin-bottom:10px;'>";
            html += "      <div style='font-size:13px; font-weight:bold; margin-bottom:4px;'>Campi in evidenza</div>";
            html += "      <div id='clonaCampiPrioritari_" + safeCodice + "'></div>";
            html += "  </div>";

            html += "  <div style='margin-top:8px;'>";
            html += "      <button type='button' class='btn btn-secondary btnToggleAltriCampiClona' data-codice='" + safeCodice + "' style='width:100%;'>Mostra altri campi</button>";
            html += "      <div id='clonaCampiAltriWrapper_" + safeCodice + "' style='display:none; margin-top:10px;'>";
            html += "          <div style='font-size:13px; font-weight:bold; margin-bottom:4px;'>Tutti i campi</div>";
            html += "          <div id='clonaCampiAltri_" + safeCodice + "'></div>";
            html += "      </div>";
            html += "  </div>";

            html += "</div>";

            $container.append(html);

            keysPrioritari.forEach(function (key) {
                $("#clonaCampiPrioritari_" + me.escapeSelector(codice)).append(
                    me.creaEditorCampoClonazione(key, datoOriginale, codice, true)
                );
            });

            keysAltri.forEach(function (key) {
                $("#clonaCampiAltri_" + me.escapeSelector(codice)).append(
                    me.creaEditorCampoClonazione(key, datoOriginale, codice)
                );
            });
        });

        $(".btnToggleAltriCampiClona").off("click").on("click", function () {
            var codice = $(this).attr("data-codice");
            var $wrap = $("#clonaCampiAltriWrapper_" + me.escapeSelector(codice));
            var visible = $wrap.css("display") !== "none";

            if (visible) {
                $wrap.css("display", "none");
                $(this).text("Mostra altri campi");
            } else {
                $wrap.css("display", "block");
                $(this).text("Nascondi altri campi");
            }

            setTimeout(function () {
                me.aggiornaVisibilitaInputClonazione();
            }, 0);
        });

        $("#clonaRecordCampiContainer")
            .off("blur", ".campo-clonazione-input")
            .on("blur", ".campo-clonazione-input", function () {
                me.validaCampoClonazione($(this), false);
            });

        var $scrollBox = $("#clonaRecordCampiScrollBox");

        $scrollBox.off("scroll.clonaInputVis");
        $scrollBox.on("scroll.clonaInputVis", function () {
            me.aggiornaVisibilitaInputClonazione();
        });

        $(window).off("resize.clonaInputVis");
        $(window).on("resize.clonaInputVis", function () {
            me.aggiornaVisibilitaInputClonazione();
        });

        var primoCodice = dati[0] && dati[0]["Referenza.Codice"] != null ? String(dati[0]["Referenza.Codice"]) : "record_0";
        me.mostraContainerCodiceClonazione(primoCodice);

        setTimeout(function () {
            me.aggiornaVisibilitaInputClonazione();
        }, 0);
    },

    renderPickerCodiciClonazione(dati) {
        let me = this;

        var pickerEl = document.getElementById("pickerCodiceClonazione");
        if (!pickerEl) return;

        var menuEl = pickerEl.querySelector("sp-menu[slot='options']");
        if (!menuEl) return;

        menuEl.innerHTML = "";

        var primoCodice = null;

        dati.forEach(function (dato, index) {
            var codice = (dato && dato["Referenza.Codice"] != null) ? String(dato["Referenza.Codice"]) : ("record_" + index);

            if (primoCodice == null) {
                primoCodice = codice;
            }

            var item = document.createElement("sp-menu-item");
            item.setAttribute("value", codice);
            item.textContent = codice;

            if (index === 0) {
                item.setAttribute("selected", "");
            }

            menuEl.appendChild(item);
        });

        if (primoCodice == null) return;

        pickerEl.value = primoCodice;
        menuEl.setAttribute("selectedoptions", primoCodice);

        pickerEl.removeEventListener("change", me._onPickerCodiceClonazioneChangeBound || function () { });

        me._onPickerCodiceClonazioneChangeBound = function () {
            var codiceSelezionato = pickerEl.value || menuEl.getAttribute("selectedoptions");
            me.mostraContainerCodiceClonazione(codiceSelezionato);
        };

        pickerEl.addEventListener("change", me._onPickerCodiceClonazioneChangeBound);

        me.mostraContainerCodiceClonazione(primoCodice);
    },

    mostraContainerCodiceClonazione(codiceSelezionato) {
        $(".contenitore-codice-clonazione").css("display", "none");

        $(".contenitore-codice-clonazione").each(function () {
            if ($(this).attr("data-codice") === String(codiceSelezionato)) {
                $(this).css("display", "block");
            }
        });

        let me = this;
        setTimeout(function () {
            me.aggiornaVisibilitaInputClonazione();
        }, 0);
    },

    // renderSelectLabelClonazione(datoOriginale) {
    //     let me = this;
    //     var $container = $("#clonaLabelSpecialeContainer");
    //     $container.empty();

    //     var labelsDisponibili = me.recuperaLabelsDisponibiliDaKit();
    //     var valoreIniziale = "-1";

    //     if (
    //         datoOriginale &&
    //         typeof datoOriginale["Tracciato.Label"] !== "undefined" &&
    //         datoOriginale["Tracciato.Label"] != null
    //     ) {
    //         valoreIniziale = String(datoOriginale["Tracciato.Label"]);
    //     }

    //     var html = "";
    //     html += "<div style='margin-bottom:12px; padding:10px; border:1px solid #dcdcdc; border-radius:8px; background:#fafafa;'>";
    //     html += "  <div style='font-size:13px; font-weight:bold; margin-bottom:4px;'>Label tracciato</div>";
    //     html += "  <sp-picker id='selectClonaTracciatoLabel' style='width:100%;'>";
    //     html += "      <sp-menu slot='options' style='white-space:nowrap;'>";
    //     html += "          <sp-menu-item value='-1'>Seleziona label</sp-menu-item>";

    //     labelsDisponibili.forEach(function (label) {
    //         html += "      <sp-menu-item value='" + me.escapeHtmlAttr(label) + "'>" + me.escapeHtml(label) + "</sp-menu-item>";
    //     });

    //     html += "      </sp-menu>";
    //     html += "  </sp-picker>";
    //     html += "</div>";

    //     $container.html(html);

    //     var pickerEl = document.getElementById("selectClonaTracciatoLabel");
    //     if (!pickerEl) return;

    //     var valoreFinale = labelsDisponibili.includes(valoreIniziale) ? valoreIniziale : "-1";
    //     pickerEl.value = valoreFinale;

    //     var menuEl = pickerEl.querySelector("sp-menu[slot='options']");
    //     if (menuEl) {
    //         menuEl.setAttribute("selectedoptions", valoreFinale);

    //         var items = menuEl.querySelectorAll("sp-menu-item");
    //         items.forEach(function (item) {
    //             if (item.getAttribute("value") === valoreFinale) {
    //                 item.setAttribute("selected", "");
    //             } else {
    //                 item.removeAttribute("selected");
    //             }
    //         });
    //     }
    // },

    renderSelectLabelClonazione(datoOriginale) {
        let me = this;
        var $container = $("#clonaLabelSpecialeContainer");
        $container.empty();

        var labelsDisponibili = me.recuperaLabelsDisponibiliDaKit();
        var valoreIniziale = "-1";

        if (
            datoOriginale &&
            typeof datoOriginale["Tracciato.Label"] !== "undefined" &&
            datoOriginale["Tracciato.Label"] != null
        ) {
            valoreIniziale = String(datoOriginale["Tracciato.Label"]);
        }

        var html = "";
        html += "<div style='padding:8px 10px; border:1px solid #dcdcdc; border-radius:8px; background:#fafafa;'>";
        html += "  <div style='font-size:13px; font-weight:bold; margin-bottom:4px;'>Label tracciato</div>";
        html += "  <sp-picker id='selectClonaTracciatoLabel' style='width:100%;'>";
        html += "      <sp-menu slot='options' style='white-space:nowrap;'>";
        html += "          <sp-menu-item value='-1'>Seleziona label</sp-menu-item>";

        labelsDisponibili.forEach(function (label) {
            html += "      <sp-menu-item value='" + me.escapeHtmlAttr(label) + "'>" + me.escapeHtml(label) + "</sp-menu-item>";
        });

        html += "      </sp-menu>";
        html += "  </sp-picker>";
        html += "</div>";

        $container.html(html);

        var pickerEl = document.getElementById("selectClonaTracciatoLabel");
        if (!pickerEl) return;

        var valoreFinale = labelsDisponibili.includes(valoreIniziale) ? valoreIniziale : "-1";
        pickerEl.value = valoreFinale;

        var menuEl = pickerEl.querySelector("sp-menu[slot='options']");
        if (menuEl) {
            menuEl.setAttribute("selectedoptions", valoreFinale);

            var items = menuEl.querySelectorAll("sp-menu-item");
            items.forEach(function (item) {
                if (item.getAttribute("value") === valoreFinale) {
                    item.setAttribute("selected", "");
                } else {
                    item.removeAttribute("selected");
                }
            });
        }

        pickerEl.removeEventListener("change", me._onLabelClonazioneChangeBound || function () { });

        me._onLabelClonazioneChangeBound = function () {
            if (menuEl) {
                menuEl.setAttribute("selectedoptions", pickerEl.value || "-1");
            }
            me.aggiornaVisibilitaBottoneClonaRecord();
        };

        pickerEl.addEventListener("change", me._onLabelClonazioneChangeBound);

        //me.aggiornaVisibilitaBottoneClonaRecord();
    },

    recuperaLabelsDisponibiliDaKit() {
        var labels = [];

        try {
            if (
                typeof contenutoKitInLavorazione !== "undefined" &&
                contenutoKitInLavorazione &&
                Array.isArray(contenutoKitInLavorazione.records)
            ) {
                contenutoKitInLavorazione.records.forEach(function (recordKit) {
                    if (!recordKit || !recordKit.recordInTracciato) return;

                    var label = recordKit.recordInTracciato["Tracciato.Label"];
                    if (label == null) return;

                    label = String(label).trim();
                    if (!label) return;

                    if (!labels.includes(label)) {
                        labels.push(label);
                    }
                });
            }
        } catch { }

        labels.sort(function (a, b) {
            return a.localeCompare(b, undefined, { sensitivity: "base" });
        });

        return labels;
    },

    aggiornaVisibilitaBottoneClonaRecord() {
        var $btn = $("#btnEseguiClonaRecord");
        if ($btn.length === 0) return;

        var pickerEl = document.getElementById("selectClonaTracciatoLabel");
        var labelSelezionata = "-1";

        if (pickerEl) {
            labelSelezionata = pickerEl.value || "-1";

            if (labelSelezionata === "-1") {
                var menuEl = pickerEl.querySelector("sp-menu[slot='options']");
                if (menuEl) {
                    labelSelezionata = menuEl.getAttribute("selectedoptions") || "-1";
                }
            }
        }

        if (labelSelezionata && labelSelezionata !== "-1") {
            $btn.show();
        } else {
            $btn.hide();
        }
    },

    // creaEditorCampoClonazione(key, datoOriginale) {
    //     let me = this;

    //     var valoreOriginale = typeof datoOriginale[key] === "undefined" ? null : datoOriginale[key];
    //     var valoreCorrente = valoreOriginale;

    //     var tipoAtteso = me.getTipoCampoClonazione(valoreOriginale);
    //     var inheritedBadge = listCampiEreditaDalTracciato.includes(key)
    //         ? "<span style='font-size:10px; color:#2b5fab; margin-left:6px;'>(ereditato dal tracciato)</span>"
    //         : "";

    //     var $row = $("<div style='display:block; width:100%; margin-bottom:6px;'></div>");

    //     var labelHtml = "";
    //     labelHtml += "<div style='font-size:11px; font-weight:bold; margin-bottom:3px; word-break:break-word; line-height:1.2;'>";
    //     labelHtml += me.escapeHtml(key) + inheritedBadge;
    //     labelHtml += "</div>";

    //     $row.append($(labelHtml));

    //     if (tipoAtteso === "boolean") {
    //         var $checkboxWrap = $("<div style='padding:3px 0;'></div>");
    //         var $checkbox = $(
    //             "<input type='checkbox' class='campo-clonazione-input' " +
    //             "data-key='" + me.escapeHtmlAttr(key) + "' " +
    //             "data-tipo-atteso='boolean' " +
    //             "data-valore-originale='" + me.escapeHtmlAttr(JSON.stringify(!!valoreCorrente)) + "'" +
    //             " />"
    //         );

    //         $checkbox.prop("checked", !!valoreCorrente);
    //         $checkboxWrap.append($checkbox);
    //         $row.append($checkboxWrap);
    //     } else {
    //         var valoreStringa = valoreCorrente == null ? "" : String(valoreCorrente);

    //         var $input = $(
    //             "<input type='text' class='campo-clonazione-input' " +
    //             "style='width:100%; margin: 0px; box-sizing:border-box;' " +
    //             "data-key='" + me.escapeHtmlAttr(key) + "' " +
    //             "data-tipo-atteso='" + me.escapeHtmlAttr(tipoAtteso) + "' " +
    //             "data-valore-originale='" + me.escapeHtmlAttr(JSON.stringify(valoreCorrente)) + "' " +
    //             "value='" + me.escapeHtmlAttr(valoreStringa) + "'" +
    //             " />"
    //         );

    //         $row.append($input);
    //     }

    //     return $row;
    // },

    creaEditorCampoClonazione(key, datoOriginale, codice, isPrioritario = false) {
        let me = this;

        var valoreOriginale = typeof datoOriginale[key] === "undefined" ? null : datoOriginale[key];
        var valoreCorrente = valoreOriginale;
        var attrPrioritario = isPrioritario ? "data-prioritario='true' " : "";

        var tipoAtteso = me.getTipoCampoClonazione(valoreOriginale);
        var $row = $("<div style='display:block; width:100%; margin-bottom:6px;'></div>");

        var labelHtml = "";
        labelHtml += "<div style='font-size:11px; font-weight:bold; margin-bottom:3px; word-break:break-word; line-height:1.2;'>";
        labelHtml += me.escapeHtml(key);
        labelHtml += "</div>";

        $row.append($(labelHtml));

        if (tipoAtteso === "boolean") {
            var $checkboxWrap = $("<div style='padding:3px 0;'></div>");
            var $checkbox = $(
                "<input type='checkbox' class='campo-clonazione-input' " +
                "data-codice='" + me.escapeHtmlAttr(codice) + "' " +
                "data-key='" + me.escapeHtmlAttr(key) + "' " +
                "data-tipo-atteso='boolean' " +
                attrPrioritario +
                "data-valore-originale='" + me.escapeHtmlAttr(JSON.stringify(!!valoreCorrente)) + "'" +
                " />"
            );

            $checkbox.prop("checked", !!valoreCorrente);
            $checkboxWrap.append($checkbox);
            $row.append($checkboxWrap);
        } else {
            var valoreStringa = valoreCorrente == null ? "" : String(valoreCorrente);

            var $input = $(
                "<input type='text' class='campo-clonazione-input' " +
                "style='width:100%; margin:0px; box-sizing:border-box;' " +
                "data-codice='" + me.escapeHtmlAttr(codice) + "' " +
                "data-key='" + me.escapeHtmlAttr(key) + "' " +
                "data-tipo-atteso='" + me.escapeHtmlAttr(tipoAtteso) + "' " +
                attrPrioritario +
                "data-valore-originale='" + me.escapeHtmlAttr(JSON.stringify(valoreCorrente)) + "' " +
                "value='" + me.escapeHtmlAttr(valoreStringa) + "'" +
                " />"
            );

            $row.append($input);
        }

        return $row;
    },

    isCampoPrimitiveEditable(value) {
        if (value == null) return true;

        var t = typeof value;
        if (t === "string" || t === "number" || t === "boolean") return true;

        return false;
    },

    getTipoCampoClonazione(value) {
        if (typeof value === "boolean") return "boolean";
        if (typeof value === "number") return "number";
        return "string";
    },

    validaCampoClonazione($campo, silent) {
        let me = this;

        if (!$campo || $campo.length === 0) {
            return { valido: true };
        }

        var key = $campo.attr("data-key");
        var tipoAtteso = $campo.attr("data-tipo-atteso");
        var valoreOriginaleRaw = $campo.attr("data-valore-originale");
        var valoreOriginale;

        try {
            valoreOriginale = JSON.parse(valoreOriginaleRaw);
        } catch {
            valoreOriginale = null;
        }

        if (tipoAtteso === "boolean") {
            return { valido: true, valore: $campo.is(":checked") };
        }

        var valoreInserito = $campo.val();

        if (tipoAtteso === "number") {
            if (valoreInserito == null || String(valoreInserito).trim() === "" || isNaN(Number(valoreInserito))) {
                $campo.val(valoreOriginale == null ? "" : String(valoreOriginale));

                if (!silent) {
                    messaggioUtente("Code SRF-26 Valore non valido ripristinato per il campo: " + key, "warning", false, 4);
                }

                return { valido: false, valore: valoreOriginale };
            }

            return { valido: true, valore: Number(valoreInserito) };
        }

        return { valido: true, valore: valoreInserito == null ? "" : String(valoreInserito) };
    },

    validaTuttiCampiClonazione(silent) {
        let me = this;
        var valido = true;

        $(".campo-clonazione-input").each(function () {
            var esito = me.validaCampoClonazione($(this), silent);
            if (!esito.valido) {
                valido = false;
            }
        });

        return { valido: valido };
    },

    getCampiPrioritariClonazioneNonModificati() {
        let me = this;
        var result = [];
        var giaInseriti = {};

        $(".campo-clonazione-input[data-prioritario='true']").each(function () {
            var $campo = $(this);
            var key = $campo.attr("data-key") || "";
            var codice = $campo.attr("data-codice") || "";
            var tipoAtteso = $campo.attr("data-tipo-atteso");
            var valoreOriginaleRaw = $campo.attr("data-valore-originale");
            var valoreOriginale;

            try {
                valoreOriginale = JSON.parse(valoreOriginaleRaw);
            } catch {
                valoreOriginale = null;
            }

            var valoreCorrente = null;
            var nonModificato = false;

            if (tipoAtteso === "boolean") {
                valoreCorrente = $campo.is(":checked");
                nonModificato = !!valoreOriginale === valoreCorrente;
            }
            else if (tipoAtteso === "number") {
                valoreCorrente = Number($campo.val());
                nonModificato = Number(valoreOriginale) === valoreCorrente;
            }
            else {
                valoreCorrente = $campo.val();
                var testoOriginale = valoreOriginale == null ? "" : String(valoreOriginale);
                var testoCorrente = valoreCorrente == null ? "" : String(valoreCorrente);
                nonModificato = testoOriginale === testoCorrente;
            }

            if (!nonModificato) {
                return;
            }

            var idCampo = codice + "$" + key;
            if (giaInseriti[idCampo]) {
                return;
            }

            giaInseriti[idCampo] = true;
            result.push({
                codice: codice,
                key: key
            });
        });

        return result;
    },

    async confirmCampiPrioritariClonazioneNonModificati(campi) {
        if (!Array.isArray(campi) || campi.length === 0) {
            return true;
        }

        var maxCampiVisibili = 20;
        var $container = $("<div style='display:flex; flex-direction:column; gap:8px; color:black; font-size:13px; line-height:1.35; width:100%;'></div>");
        $container.append("<div style='font-size:16px; font-weight:bold;'>Campi prioritari non modificati</div>");
        $container.append("<div>Prima di clonare, controlla questi campi in evidenza: risultano ancora uguali ai valori della sorgente.</div>");

        var $lista = $("<div style='max-height:150px; overflow:auto; border:1px solid #ddd; background:#fafafa; padding:8px;'></div>");

        campi.slice(0, maxCampiVisibili).forEach(function (campo) {
            var testo = campo.key || "";
            if (campo.codice) {
                testo = campo.codice + " - " + testo;
            }

            $("<div style='margin-bottom:4px; word-break:break-word;'></div>")
                .text(testo)
                .appendTo($lista);
        });

        if (campi.length > maxCampiVisibili) {
            $("<div style='margin-top:6px; color:#666;'></div>")
                .text("... altri " + (campi.length - maxCampiVisibili) + " campi non modificati")
                .appendTo($lista);
        }

        $container.append($lista);
        $container.append("<div style='font-weight:bold;'>Vuoi procedere comunque con la clonazione?</div>");

        return await Modali.confirm($container);
    },

    // costruisciPayloadClonazione(datoOriginale, listCampiEreditaDalTracciato) {
    //     let me = this;

    //     var payload = $.extend(true, {}, datoOriginale);

    //     $(".campo-clonazione-input").each(function () {
    //         var $campo = $(this);
    //         var key = $campo.attr("data-key");
    //         var tipoAtteso = $campo.attr("data-tipo-atteso");

    //         if (tipoAtteso === "boolean") {
    //             payload[key] = $campo.is(":checked");
    //             return;
    //         }

    //         var value = $campo.val();

    //         if (tipoAtteso === "number") {
    //             payload[key] = Number(value);
    //             return;
    //         }

    //         payload[key] = value;
    //     });

    //     var pickerEl = document.getElementById("selectClonaTracciatoLabel");
    //     var labelSelezionata = "-1";

    //     if (pickerEl) {
    //         labelSelezionata = pickerEl.value || "-1";

    //         if (labelSelezionata === "-1") {
    //             var menuEl = pickerEl.querySelector("sp-menu[slot='options']");
    //             if (menuEl) {
    //                 labelSelezionata = menuEl.getAttribute("selectedoptions") || "-1";
    //             }
    //         }
    //     }

    //     if (labelSelezionata != null && labelSelezionata !== "-1") {
    //         payload["Tracciato.Label"] = labelSelezionata;
    //     }

    //     return payload;
    // },

    costruisciPayloadClonazione(dati) {
        let me = this;
        var payload = [];

        if (!Array.isArray(dati)) return payload;

        var pickerEl = document.getElementById("selectClonaTracciatoLabel");
        var labelSelezionata = "-1";

        if (pickerEl) {
            labelSelezionata = pickerEl.value || "-1";

            if (labelSelezionata === "-1") {
                var menuEl = pickerEl.querySelector("sp-menu[slot='options']");
                if (menuEl) {
                    labelSelezionata = menuEl.getAttribute("selectedoptions") || "-1";
                }
            }
        }

        dati.forEach(function (datoOriginale, index) {
            var codice = (datoOriginale && datoOriginale["Referenza.Codice"] != null)
                ? String(datoOriginale["Referenza.Codice"])
                : ("record_" + index);

            var recordPayload = $.extend(true, {}, datoOriginale);

            $(".campo-clonazione-input[data-codice='" + me.escapeSelector(codice) + "']").each(function () {
                var $campo = $(this);
                var key = $campo.attr("data-key");
                var tipoAtteso = $campo.attr("data-tipo-atteso");

                if (tipoAtteso === "boolean") {
                    recordPayload[key] = $campo.is(":checked");
                    return;
                }

                var value = $campo.val();

                if (tipoAtteso === "number") {
                    recordPayload[key] = Number(value);
                    return;
                }

                recordPayload[key] = value;
            });

            if (labelSelezionata != null && labelSelezionata !== "-1") {
                recordPayload["Tracciato.Label"] = labelSelezionata;
            }

            payload.push(recordPayload);
        });

        return payload;
    },

    escapeHtmlAttr(value) {
        if (value == null) return "";
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/"/g, "&quot;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
    },

    escapeSelector(value) {
        if (value == null) return "";
        return String(value).replace(/([ #;?%&,.+*~\':"!^$[\]()=>|\/@])/g, "\\$1");
    },

    creaTestoInfo(listItem, opts = {}) {

        // helper: escape HTML per mettere testo dentro tag senza romperli
        function escHtml(s) {
            return String(s)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#39;");
        }

        // helper: escape per attributi (title, data-*)
        function escAttr(s) {
            return escHtml(s).replace(/\r?\n/g, " "); // title multiline spesso è brutto: lo appiattisco
        }

        // stringify “robusto” per valori complessi
        function stringifySmart(v, opts = {}) {
            const cfg = Object.assign({
                maxLen: 2000,   // limite per evitare title enormi
                indent: 0       // 0 = una riga, >0 = pretty (sconsigliato per title)
            }, opts);

            if (v === null) return "null";
            if (v === undefined) return "undefined";

            const t = typeof v;

            if (t === "string") return v;
            if (t === "number" || t === "boolean" || t === "bigint") return String(v);
            if (t === "symbol") return String(v);
            if (t === "function") return "[Function]";

            try {
                if (v instanceof Date) return isNaN(v.getTime()) ? "Invalid Date" : v.toISOString();
                if (v instanceof Error) return v.stack || v.message || String(v);
            } catch (e) { }

            // Gestione circular + fallback
            const seen = new Set();
            const replacer = (key, val) => {
                if (typeof val === "object" && val !== null) {
                    if (seen.has(val)) return "[Circular]";
                    seen.add(val);
                }
                if (typeof val === "function") return "[Function]";
                if (typeof val === "symbol") return String(val);
                return val;
            };

            let s;
            try {
                s = JSON.stringify(v, replacer, cfg.indent);
                if (s === undefined) s = String(v);
            } catch (e) {
                try { s = String(v); } catch (e2) { s = "[Unstringifiable]"; }
            }

            if (s.length > cfg.maxLen) s = s.slice(0, cfg.maxLen - 1) + "…";
            return s;
        }

        function clampText(full, maxChars) {
            const s = String(full);
            if (s.length <= maxChars) return { shown: s, full: s, truncated: false };
            return { shown: s.slice(0, Math.max(0, maxChars - 2)) + "…", full: s, truncated: true };
        }
        const cfg = Object.assign({
            maxKeyChars: 20,
            maxValueChars: 120,
            keyMinWidthPx: 160,
            keyMaxWidthPx: 400,
            maxFullValueLen: 2000 // limite per title/data-copy
        }, opts);

        let content = "";

        for (let i = 0; i < listItem.length; i++) {
            const item = listItem[i] || {};
            const color = item.color && item.color !== "" ? item.color : null;

            const labelFull = stringifySmart(item.label ?? "", { maxLen: cfg.maxFullValueLen });
            const valueFull = stringifySmart(item.value ?? item.valore ?? "", { maxLen: cfg.maxFullValueLen });

            const labelC = clampText(labelFull, cfg.maxKeyChars);
            const valueC = clampText(valueFull, cfg.maxValueChars);

            const rowBg = i % 2 === 0 ? "background-color: rgba(255,255,255,0.03);" : "";
            //I20-981: su un pannello stretto etichetta e valore non ci stanno affiancati e il
            //valore veniva schiacciato: ora vanno a capo, e il valore puo' spezzarsi.
            const rowStyle = "padding:4px 6px; margin-bottom:2px; line-height:1.5; font-size:13px; display:flex; flex-wrap:wrap; align-items:flex-start;" + rowBg;

            const labelStyle =
                (color ? "color:" + color + ";" : "") +
                "font-weight:600; margin-right:6px; display:inline-block; min-width:" + cfg.keyMinWidthPx + "px; max-width:100%;" +
                "cursor:pointer; user-select:text; border-radius:4px; padding:1px 3px;";

            const valueStyle =
                (color ? "color:" + color + ";" : "") +
                "opacity:0.95; cursor:pointer; user-select:text; border-radius:4px; padding:1px 3px;" +
                "min-width:0; overflow-wrap:anywhere; word-break:break-word;";

            // data-copy = testo completo (quello che copio)
            // title = testo completo (per leggere tutto)
            content +=
                "<div class='row' style=\"" + rowStyle + "\">" +
                "<strong class='tt-copy' " +
                "style=\"" + labelStyle + "\" " +
                "title=\"" + escAttr(labelFull) + "\" " +
                "data-copy=\"" + escAttr(labelFull) + "\">" +
                escHtml(labelC.shown) + ":" +
                "</strong>" +
                "<span class='tt-copy' " +
                "style=\"" + valueStyle + "\" " +
                "title=\"" + escAttr(valueFull) + "\" " +
                "data-copy=\"" + escAttr(valueFull) + "\">" +
                escHtml(valueC.shown) +
                "</span>" +
                "</div>";
        }

        return content;
    },

    scaricaJson() {
        var datoDaScaricare = $("#infoPerLeggiInfoRef").data("datoDaScaricare");
        if (datoDaScaricare != null) {
            var recordInTracciato = datoDaScaricare.recordInTracciato != null ? datoDaScaricare.recordInTracciato : datoDaScaricare;
            var codiceDato = (recordInTracciato["Scatto.CodiceGruppo"] || recordInTracciato["Referenza.Codice"] || "dato").toString().substring(0, 20);
            var fileNameDato = "schedaRef_" + codiceDato + ".json";

            fs.writeFileSync(pathLavorazione + "/" + fileNameDato, JSON.stringify(datoDaScaricare));
            messaggioUtente("File salvato in: " + pathLavorazione + "/" + fileNameDato, "success", false, 0, true, true);
            return;
        }

        var schedaRef = this.schedeRefDati;
        if (schedaRef == null || schedaRef.length == 0) {
            messaggioUtente("Code SRF-27 Nessuna scheda referenza caricata", "error", false, 0, true, true);
            return;
        }
        var primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
        if (primario == null) {
            messaggioUtente("Code SRF-28 Nessun primario trovato", "error", false, 0, true, true);
            return;
        }

        var codiceGruppo = (primario.recordInTracciato["Scatto.CodiceGruppo"] || "").toString().substring(0, 20);
        var fileName = "schedaRef_" + codiceGruppo + ".json";
        //scriviamo il file
        fs.writeFileSync(pathLavorazione + "/" + fileName, JSON.stringify(primario));

        messaggioUtente("File salvato in: " + pathLavorazione + "/" + fileName, "success", false, 0, true, true);
    },

    bindCopyOnTooltipTextOnce() {
        // evita doppio bind
        if (window.__ttCopyBound) return;
        window.__ttCopyBound = true;

        $(document).on("click", ".tt-copy", function (e) {
            e.preventDefault();
            e.stopPropagation();

            const $el = $(this);
            const textToCopy = $el.attr("data-copy") || "";

            navigator.clipboard.writeText(textToCopy).then(() => {
                const prevBg = $el.css("background-color");
                $el.css("background-color", "rgba(80, 200, 120, 0.25)");
                setTimeout(() => $el.css("background-color", prevBg), 800);
            });
        });
    },

    /// Manda al server quello che l'operatore ha cambiato. Cosa sia cambiato davvero lo dice
    /// InputEditController, che tiene da parte i valori di partenza.
    salvaModifiche(schedaRef, codice, box, meccanica, page) {
        //I20-1075: dalla finestra delle differenze, "giusta quella del box": la descrizione si manda
        //per intero, come per una variante nuova, anche se il controller non ha visto il mismatch.
        //Vale per questo salvataggio soltanto, anche se si ferma prima.
        const descrizioneDelBox = this.salvaConDescrizioneDelBox === true;
        this.salvaConDescrizioneDelBox = false;
        //I20-1077: e, per gli altri campi di testo, i testi del box da registrare nella lavorazione.
        const testiDalBox = Array.isArray(this.testiDalBoxDaSalvare) ? this.testiDalBoxDaSalvare : [];
        this.testiDalBoxDaSalvare = null;
        //I20-1090: e, per "Revisiona e imposta nei meta", la descrizione del box da mettere nel meta
        //dopo la revisione. Se il salvataggio si ferma prima (tratti ripetuti) non si fa nemmeno questo.
        const metaDescrizioneDopo = this.metaDescrizioneDaImpostare != null ? this.metaDescrizioneDaImpostare : null;
        this.metaDescrizioneDaImpostare = null;
        try {
            console.log("Salva modifiche " + codice);

            let me = this;

            //TASK-22d7fad2: la revisione non si fa da un derivato, da qualunque parte arrivi il Salva.
            if (me.idLavRecDelBoxAperto() > 0) {
                messaggioUtente("Code SRF-167 Questo box e' un derivato: la revisione dei campi si fa dal box originale", "warning", false, 6);
                return;
            }

            //cerchiamo il primario nella schedaRef
            let primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
            if (primario == null) {
                messaggioUtente("Code SRF-28 Nessun primario trovato", "error");
                return;
            }   

            //I20-1140: il codice del box va letto adesso, sul dato ancora vecchio: dopo il salvataggio
            //la scheda si riscarica, e un codice diverso vuol dire box da rifare.
            const codiceBoxPrecedente = this.codiceBoxDellaScheda(this.schedeRefDati);
            //I20-1301: e, adesso, anche le differenze che il box ha gia' (quelle del segnalino): dopo il
            //salvataggio quelle rimaste identiche non fanno chiedere "Aggiorno il box?". Null se
            //l'analisi del box non e' stata fatta.
            const segnalazioniPrima = this.segnalazioniInMemoria();
            const differenzePrecedenti = Array.isArray(segnalazioniPrima) ? segnalazioniPrima.slice() : null;
            //I20-1140: vero quando Istanta ha registrato il salvataggio: solo allora il dato puo' essere
            //cambiato (una descrizione nuova porta o toglie i loghi che ne dipendono).
            let salvatoSuIstanta = false;

            //descrizioneEreditata è un bool che è vero se la ref è un gruppo (codice != codice_gruppo) e descrizione_gruppo non esiste come chiave
            let descrizioneEreditata = (primario.recordInTracciato["Referenza.Codice"] != primario.recordInTracciato["Scatto.CodiceGruppo"]) && !(primario.recordInTracciato.hasOwnProperty("descrizione_gruppo"));

            //I20-996: una variante appena creata e' lo stesso caso, e va scritta per intero. Senza
            //questo i campi non toccati partono come "non toccato", e in creazione non c'e' niente
            //da lasciare com'era: nascerebbero vuoti. Il server se ne difende ereditando dalla
            //nazionale, ma il posto giusto per dirlo e' qui, dove si sa che la variante e' nuova.
            if (this.varianteDescrizioneScelta != null && this.varianteDescrizioneScelta.nuova === true) {
                descrizioneEreditata = true;
            }
            //Chiedo al controller le operazioni che devo fare
            let opResult = this.editRefFieldController.getOperazioniDiSalvataggioDaFare(descrizioneEreditata || descrizioneDelBox);
            console.log(opResult);

            //I20-1084: due tratti per la stessa descrizione e non si sa quale mandare. Ci si ferma
            //prima di chiamare il server, e si dice perche'.
            if (Array.isArray(opResult.trattiRipetuti) && opResult.trattiRipetuti.length > 0) {
                messaggioUtente("Code SRF-115 " + this.motivoTrattiRipetuti(opResult.trattiRipetuti) + " Non e' stato salvato niente.", "warning", false, 8);
                return;
            }


            if(box == null || box == undefined){
                box = app.selection[0];
            }
            let dna = Utility.getDnaOfBox(box);

            if (dna == null) {
                messaggioUtente("Code SRF-29 DNA non valido", "error");
                return;
            }
            //cerchiamo se c'è la descrizione tra i campi offerta
            let descrizioneCampo = opResult.campi_offerta.find(c => Utility.parseLabel(c.label) == "descrizione");

            //Adesso procedo con Istanta
            //I20-993: si scrive sulla variante su cui si sta, non sulla prima riga che il server
            //trova. Senza questi due campi le modifiche finivano sulla nazionale.
            let varianteScelta = this.varianteDescrizioneScelta;

            let req = {
                codice: dna.codice,
                codice_gruppo: dna.codice_gruppo,
                idLavorazione: idKitLavorazione,
                revisione: opResult.revisione,
                campi_offerta: opResult.campi_offerta,
                area: varianteScelta != null ? varianteScelta.area : null,
                canale: varianteScelta != null ? varianteScelta.canale : null
            };
            if (testiDalBox.length > 0) {
                req.testiDalBox = testiDalBox;
            }
            //I20-1088: il record del box, per la riga della lavorazione dei meta e la loro versione.
            req.idRec = this.idRecDelBoxAperto();
            req.idLavRec = this.idLavRecDelBoxAperto();

            //creiamo una funzione richiamabile
            //L4: i campi che il Salva riscrive con i tag di stile, per la TTG-01 (togliStiliMancantiRisolti).
            let campiRiscrittiConTag = [];
            let applicaCambiStrutturali = function () {
                var originFile = readFile(Utility.percorsoListaKit(idKitLavorazione));
                if (originFile == null) {
                    //currentSelection = null;
                    messaggioUtente("Code SRF-30 ATTENZIONE - La lista tracciato non è stata scaricata", "warning");
                    return;
                }

                let file = originFile.records;

                //scorriamo tutti gli elementi di parentGroup in cerca di da_revisionere e lo mettiamo a visibible false
                for (var i = 0; i < box.allPageItems.length; i++) {
                    var item = box.allPageItems[i];
                    if (item.label != null && (item.label == "etichetta_DA REVISIONARE" || item.label == "etichetta_DA CONFERMARE")) {
                        //item.visible = false;
                        item.remove();
                        break;
                    }
                }

                if ($("#azioni_strutturali").find(".fieldCambioStrutturale").length > 0) {
                    //C'è da fare unc cambio strutturale che signficia reimpaginare la ref per cui inutile ricaricare la scheda
                    showLoading("Salvataggio campi offerta...")
                    me.preparaCambioStrutturale();
                }
                else {
                    if (descrizioneCampo != null) {
                        let field = Utility.getFieldByLabel("descrizione", box);

                        //cerchiamo tutte le textArea con labelCorrispondente="descrizione"
                        let descr = "";
                        let campiDescrizione = $("#editReferenza").find('textarea[labelCorrispondente="descrizione"]');
                        //ora scorriamo tutti i campi, currentcharacterstyle contiene lo stile 
                        for (let cd = 0; cd < campiDescrizione.length; cd++) {
                            let campoDesc = $(campiDescrizione[cd]);
                            let stile = campoDesc.attr("currentCharacterStyle");
                            let testo = campoDesc.val();
                            //TASK-5d3fea89: un tratto nascosto dall'esportazione resta nascosto anche nel box:
                            //scritto col suo stile e basta diventava testo visibile.
                            if (campoDesc.attr("trattonascosto") == "1") {
                                stile = stile + "_$Hidden";
                            }

                            //Applichiamo lo stile
                            descr += "<" + stile + ">" + testo + "</" + stile + ">";
                        }

                        //il testo è in formato <stile>testo</stile><stile>testo2</stile>
                        TestoTag.applicaTagStringToInndTextFrame(field, descr, box.geometricBounds);
                        campiRiscrittiConTag.push(field);
                    }
                    //I20-1140: come dopo il salvataggio di primarie e secondarie, la scheda riscaricata si
                    //confronta col box: tipo di box cambiato, si reimpagina; dati non piu' allineati (per
                    //esempio un logo che la descrizione fa entrare o uscire), si chiede. Se il box e' stato
                    //rifatto la scheda segue quello nuovo, come dopo le primarie e secondarie (I20-1132), e
                    //si ricarica su quello; altrimenti si ricarica come prima.
                    //I20-1301: non chiedono le differenze che il box aveva gia', identiche, ne' il testo
                    //della descrizione appena scritto qui sopra.
                    if (salvatoSuIstanta) {
                        me.allineaBoxDopoSalvataggioScheda(box, codiceBoxPrecedente, dna.codice_gruppo, req.idRec, differenzePrecedenti).then(async rifatto => {
                            if (rifatto && me.boxReimpaginato != null && me.boxReimpaginato.isValid && typeof me.seguiBoxRicostruito === "function") {
                                me.seguiBoxRicostruito(me.boxReimpaginato);
                            }
                            //IST-664: il box rifatto il report lo sa gia' dalla reimpaginazione; quello
                            //solo salvato glielo dice la scheda, prima di ricaricarsi.
                            if (!rifatto) {
                                //L4: prima, la TTG-01 della descrizione riscritta, se gli stili ora ci sono.
                                me.togliStiliMancantiRisolti(me.refSelected != null && me.refSelected.item != null ? me.refSelected.item : box, campiRiscrittiConTag);
                                await me.avvisaReportDeiBoxRifatti([me.refSelected != null && me.refSelected.item != null ? me.refSelected.item : box], "scheda");
                            }
                            me.initSchedaRef(me.refSelected);
                        });
                        return;
                    }
                    //L4: la TTG-01 della descrizione riscritta, se gli stili ora ci sono.
                    me.togliStiliMancantiRisolti(box, campiRiscrittiConTag);
                    //Ricarico la scheda ref
                    //Probabilmente è necessario verificare lo stato della selezione (Questo se nella sciagurata ipotesi, tra il click di Salva modifiche e la fine dell'operazione l'utente cambia follemente la selezione)
                    me.initSchedaRef(me.refSelected);
                }
            };

            var isEditabile = pluginMiddleware.getEditabilitaSchedaRef ? pluginMiddleware.getEditabilitaSchedaRef(primario.recordInTracciato) : true;
            if(isEditabile){
                if (xhrInProcess != null)
                    xhrInProcess.abort("Salvataggio della scheda referenza");
    
                //I20-1004: il salvataggio ha un client suo e non diventa xhrInProcess, cosi'
                //nessun altro puo' annullarlo. Il server salverebbe lo stesso, e senza la risposta
                //i cambi strutturali non arriverebbero al documento: documento e server
                //andrebbero ognuno per conto suo.
                let xhrSalva = new XMLHttpRequestClient();
                xhrSalva.onload = async (objResult, parsed) => {
                    try {
                        if (!parsed) {
                            objResult = JSON.parse(objResult);
                        }
                        console.log(objResult);
    
                        //controlliamo se ci sono stati errori
                        if (objResult.esito) {
                            salvatoSuIstanta = true;
                            //I20-1140: salvato: le caselle non sono piu' modificate e non restano rosse mentre
                            //il box si confronta con la scheda riscaricata.
                            if (this.editRefFieldController != null && typeof this.editRefFieldController.segnaComeSalvati === "function") {
                                this.editRefFieldController.segnaComeSalvati();
                            }
                            messaggioUtente("SalvaModifiche: Richiesta completata con successo", "success", false, 5);
                            this.avvisaDerivatiDelBoxAperto();
                            //I20-1090: a revisione salvata, il meta della descrizione.
                            if (metaDescrizioneDopo != null) {
                                await this.metaDescrizioneDopoLaRevisione(metaDescrizioneDopo);
                            }
                            applicaCambiStrutturali();
                        }
                        else {
                            messaggioUtente("Code SRF-31 Errore durante il salvataggio delle modifiche: " + objResult.error, "error", false, 5);
                            return;
                        }
    
    
                    }
                    catch (e) {
                        messaggioUtente("Code SRF-32 Errore generico durante il salvataggio delle modifiche: " + e, "error");
                    }
    
                }
    
                xhrSalva.onreadystatechange = function () {
                    if (xhrSalva.readyState == 4) {
                        if (xhrSalva.status == 200) {
                            //currentSelection = null;
                        } else {
                            //currentSelection = null;
                            //messaggioUtente("SalvaModifiche: Errore durante la richiesta: " + xhr.status, "error");
                        }
                    }
                };
    
                xhrSalva.onerror = function () {
                    //currentSelection = null;
                    //messaggioUtente("SalvaModifiche: Errore di rete", "error");
                };
    
                console.log(req);
    
                let reqPass = JSON.stringify(req);
                reqPass = encodeURIComponent(reqPass);
                xhrSalva.send("Revisore/salvaRefFromIndd", "reqStr=" + reqPass, "PUT", "application/x-www-form-urlencoded");
                messaggioUtente("SalvaModifiche: Richiesta inviata", "success", true, 3, true);
            }
            else {
                applicaCambiStrutturali();
            }

        }
        catch (e) {
            console.log(e);
            messaggioUtente("Code SRF-32 Errore generico durante il salvataggio delle modifiche: " + e, "error");
        }
    },
    preparaCambioStrutturale() {

        let listaFields = $("#azioni_strutturali").find(".fieldCambioStrutturale");


        let params = "";
        params += "codiceGruppo=" + encodeURIComponent(this.schedeRefDati[0].recordInTracciato["Scatto.CodiceGruppo"]);
        params += "&idRec=" + encodeURIComponent(this.schedeRefDati[0].idRec);
        //TASK-22d7fad2: da un box derivato Istanta rifiuta il cambio, che e' del box originale.
        params += "&idLavRec=" + encodeURIComponent(this.idLavRecDelBoxAperto());

        let kAz = "azioni[0]";
        //I20-1049: con una sola opzione valida la tendina non si vede, e l'opzione e' quella.
        if (this.opzioneAzioniStrutturali() == "primario") {
            params += "&" + kAz + ".codice=" + encodeURIComponent(this.schedeRefDati[0].recordInTracciato["Referenza.Codice"]);
        }

        for (let f = 0; f < listaFields.length; f++) {
            console.log($(listaFields[f]).attr("id") + " = " + $(listaFields[f]).val());
            let kAttr = kAz + ".attributi";//["+attr+"]";
            params += "&" + kAttr + "." + encodeURIComponent($(listaFields[f]).attr("id")) + "=" + encodeURIComponent($(listaFields[f]).val());
        }

        //I20-1247: quali azioni sono, perche' il server legga nella configurazione se bloccano i campi.
        const idAzioni = CambiStrutturali.idAzioni(this.azioniStrutturaliAggiunte());
        if (idAzioni !== "") {
            params += "&" + kAz + ".idAzioni=" + encodeURIComponent(idAzioni);
        }

        console.log(params);
        //I20-1278: il parametro "confronto" non va fra gli attributi: decide solo come si rifa' il box.
        this.salvaCambioStrutturaleDo(params, this.confrontoDaSaltare("#azioni_strutturali", "confrontoAzioneBox"));

    },

    //Esiti possibili per il box dopo un salvataggio primarie/secondarie, in ordine di
    //precedenza: se cambia il tipo di box si reimpagina e basta, altrimenti si guarda se il
    //contenuto e' ancora allineato alla scheda.
    ESITI_ALLINEAMENTO_BOX: {
        nessuno: "nessuno",
        reimpagina: "reimpagina",
        proponiAggiornamento: "proponiAggiornamento"
    },

    /*
     * Il primario del gruppo e' cambiato?
     *
     * recordsScheda: i record della scheda come sono adesso, cioe' prima dell'applica.
     * listaSingoli: [{Codice, StatoSelezione}] come li ha appena impostati l'operatore.
     *
     * Senza un primario prima o dopo non si segnala nulla: quei casi hanno gia' i loro
     * controlli e messaggi nell'applica.
     */
    primarioCambiato(recordsScheda, listaSingoli) {
        var esito = { cambiato: false, codicePrecedente: null, codiceNuovo: null };

        var precedente = (recordsScheda || []).find(f => f != null && f.recordInTracciato != null && f.recordInTracciato.StatoSelezione == 1);
        var nuovo = (listaSingoli || []).find(f => f != null && f.StatoSelezione == 1);

        esito.codicePrecedente = precedente != null ? precedente.recordInTracciato["Referenza.Codice"] : null;
        esito.codiceNuovo = nuovo != null ? nuovo.Codice : null;

        if (esito.codicePrecedente == null || esito.codiceNuovo == null) {
            return esito;
        }

        esito.cambiato = String(esito.codicePrecedente) !== String(esito.codiceNuovo);
        return esito;
    },

    /*
     * L'avviso che l'agenzia vuole mostrare quando cambia il primario, "" se non ne ha.
     *
     * E' l'unico pezzo di questo flusso che appartiene all'agenzia: riscaricare la scheda e
     * allineare il box sono comportamenti di tutti. Per Edro serve a dire che l'esempio e'
     * governato dal gruppo e che quindi il cambio di primario non lo tocca.
     *
     * leggiAvviso(recordInTracciato) -> messaggio, e' pluginMiddleware.getAvvisoCambioPrimario;
     * arriva iniettata perche' la decisione resti verificabile senza middleware ne' server.
     * Si valuta su tutti i record della scheda: la provenienza dell'esempio e' del gruppo.
     */
    avvisoCambioPrimario(recordsScheda, listaSingoli, leggiAvviso) {
        if (!schedaRef.primarioCambiato(recordsScheda, listaSingoli).cambiato) {
            return "";
        }

        var regola = leggiAvviso;
        if (regola == null && typeof pluginMiddleware !== "undefined" && pluginMiddleware != null) {
            regola = function (recordInTracciato) { return pluginMiddleware.getAvvisoCambioPrimario(recordInTracciato); };
        }
        if (regola == null) {
            return "";
        }

        for (var i = 0; i < (recordsScheda || []).length; i++) {
            var record = recordsScheda[i];
            if (record == null || record.recordInTracciato == null) {
                continue;
            }

            var messaggio = null;
            try {
                messaggio = regola(record.recordInTracciato);
            }
            catch (e) {
                console.error("Code SRF-46 Avviso di agenzia sul cambio primario non valutato: " + e);
                return "";
            }

            if (messaggio != null && messaggio !== "") {
                return messaggio;
            }
        }

        return "";
    },

    /*
     * Cosa fare del box, confrontando la scheda riscaricata con quello che c'e' in pagina.
     *
     * Il codice del box vince su tutto: se cambia, il box va rifatto e confrontarne il
     * contenuto non avrebbe senso. Senza uno dei due codici non si reimpagina a indovinare.
     */
    esitoAllineamentoBox(codiceBoxPrecedente, codiceBoxNuovo, differenze) {
        var esiti = schedaRef.ESITI_ALLINEAMENTO_BOX;

        var precedente = codiceBoxPrecedente != null ? String(codiceBoxPrecedente).trim() : "";
        var nuovo = codiceBoxNuovo != null ? String(codiceBoxNuovo).trim() : "";

        if (precedente !== "" && nuovo !== "" && precedente !== nuovo) {
            return esiti.reimpagina;
        }

        return (differenze || []).length > 0 ? esiti.proponiAggiornamento : esiti.nessuno;
    },

    /*
     * I20-1301: dopo il Salva modifiche della scheda, le differenze per cui chiedere "Aggiorno il box?".
     * Restano fuori:
     * - quelle che il box aveva gia' prima del salvataggio, identiche (stesso campo, stessa differenza,
     *   stessi valori nel box e nel dato): un valore cambiato, come il testo di un logo, chiede ancora;
     * - la differenza di contenuto della descrizione, che il Salva ha appena scritto nel box col testo
     *   dell'operatore: reimpaginare la sostituirebbe con quella del server. Un logo che la descrizione fa
     *   entrare o uscire e' un'altra differenza, e chiede.
     * differenzePrecedenti null: non si sa cosa c'era, e resta fuori solo la descrizione. Pura.
     */
    differenzeDaChiedereDopoSalvaDescrizione(differenze, differenzePrecedenti) {
        var precedenti = new Set((Array.isArray(differenzePrecedenti) ? differenzePrecedenti : [])
            .filter(d => d != null)
            .map(d => schedaRef.firmaDifferenza(d)));

        var daChiedere = [];
        var ignorate = [];
        (differenze || []).forEach(function (differenza) {
            if (differenza == null) {
                return;
            }
            if (schedaRef.contenutoDellaDescrizione(differenza) || precedenti.has(schedaRef.firmaDifferenza(differenza))) {
                ignorate.push(differenza);
            }
            else {
                daChiedere.push(differenza);
            }
        });

        //Perche' la domanda esce, o non esce, si legge in console.
        if (daChiedere.length > 0 || ignorate.length > 0) {
            var elenco = lista => lista.map(d => (d.label != null ? d.label : "?") + ": " + d.difference).join(" | ");
            console.log("I20-1301 Box dopo il Salva della scheda - differenze nuove: " + (daChiedere.length > 0 ? elenco(daChiedere) : "nessuna")
                + "; ignorate (gia' presenti o descrizione appena salvata): " + (ignorate.length > 0 ? elenco(ignorate) : "nessuna"));
        }

        return daChiedere;
    },

    /// I20-1301: cio' che rende uguali due differenze del confronto fra box e dato. Pura.
    firmaDifferenza(differenza) {
        var valore = v => (v === undefined ? null : v);
        return JSON.stringify([
            valore(differenza.label), valore(differenza.campo), valore(differenza.difference), valore(differenza.tipo),
            valore(differenza.valoreLocale), valore(differenza.valoreServer)
        ]);
    },

    /// I20-1301: la differenza e' il contenuto della descrizione (la label, senza la parte dopo il $). Pura.
    contenutoDellaDescrizione(differenza) {
        var label = differenza != null && differenza.label != null ? String(differenza.label).split("$")[0].trim().toLowerCase() : "";
        return label === "descrizione" && differenza.difference === "contenuto";
    },

    /*
     * I20-1132: la voce di sola lettura a cui porta uno stile della descrizione, null se lo stile non
     * porta a una fondamentale dichiarata in sola lettura dall'agenzia per il record. descrizioni:
     * [{ fondamentale, nota }] dal middleware; lo stile si traduce in fondamentale con lo stile
     * universale.
     */
    notaDescrizioneInSolaLettura(descrizioni, stile) {
        var universale = stile != null && pluginMiddleware.getNameStileUniversale != null ? pluginMiddleware.getNameStileUniversale(stile) : null;
        return schedaRef.descrizioneInSolaLettura(descrizioni, universale != null ? universale.fondamentale : null);
    },

    /// TASK-5d3fea89: le due parti di un elemento dello schema delle descrizioni del plugin di
    /// agenzia: la regola ("", "IN", "!IN", "START", "END") e il nome dello stile senza gruppo.
    /// "START$A.DES_descr_nome" diventa { regola: "START", nome: "DES_descr_nome" }; senza "$" la
    /// regola e' vuota, cioe' il nome esatto. Pura.
    elementoDelloSchema(elemento) {
        var testo = elemento == null ? "" : String(elemento);
        var dollaro = testo.indexOf("$");
        var nome = dollaro >= 0 ? testo.substring(dollaro + 1) : testo;
        var parti = nome.split(".");
        return { regola: dollaro >= 0 ? testo.substring(0, dollaro) : "", nome: parti.length > 1 ? parti[1] : nome };
    },

    /// TASK-5d3fea89: se lo stile di un tratto, con o senza gruppo, corrisponde a un elemento dello
    /// schema, con le regole che la scheda ha sempre usato. TASK-35df25ed: l'elemento accetta, con la
    /// stessa regola, anche gli stili equivalenti del suo (stiliEquivalenti del plugin di agenzia: in
    /// Edro21 START$A.DES_descr_nome vale anche per 27_DES_descr_nome del BOX101). Senza "equivalenti"
    /// si leggono dalla configurazione. Pura, a parte quella lettura.
    stileNelloSchema(stile, elemento, equivalenti) {
        var parti = String(stile == null ? "" : stile).split(".");
        var nomeStile = parti.length > 1 ? parti[1] : parti[0];
        var voce = schedaRef.elementoDelloSchema(elemento);
        var nomi = [voce.nome].concat(schedaRef.equivalentiDelloStile(voce.nome, equivalenti === undefined ? schedaRef.stiliEquivalenti() : equivalenti));
        //"Non contiene" vale se non contiene nessuno dei nomi; le altre regole se ne vale uno.
        if (voce.regola === "!IN") {
            return nomi.every(nome => !nomeStile.includes(nome));
        }
        return nomi.some(function (nome) {
            switch (voce.regola) {
                case "": return nomeStile === nome;
                case "IN": return nomeStile.includes(nome);
                case "START": return nomeStile.startsWith(nome);
                case "END": return nomeStile.endsWith(nome);
                default: return false;
            }
        });
    },

    /// TASK-35df25ed: gli stili equivalenti dichiarati dal plugin di agenzia, ripuliti:
    /// [{ stile, equivalenti: [...] }], con lo stile e almeno un equivalente. Vuota senza configurazione.
    stiliEquivalenti() {
        var configurazione = typeof pluginMiddleware !== "undefined" && pluginMiddleware != null && typeof pluginMiddleware.getStiliEquivalenti === "function"
            ? pluginMiddleware.getStiliEquivalenti()
            : null;
        return schedaRef.normalizzaStiliEquivalenti(configurazione);
    },

    /// TASK-35df25ed: la lista degli stili equivalenti come la usano schemi e caselle. Pura.
    normalizzaStiliEquivalenti(configurazione) {
        return (Array.isArray(configurazione) ? configurazione : [])
            .filter(v => v != null && typeof v.stile === "string" && v.stile.trim() !== "" && Array.isArray(v.equivalenti))
            .map(v => ({
                stile: v.stile.trim(),
                equivalenti: v.equivalenti.map(e => e == null ? "" : String(e).trim())
            }))
            .filter(v => v.equivalenti.some(e => e !== ""));
    },

    /// TASK-35df25ed: gli equivalenti di uno stile (nome senza cartella, come negli schemi), nell'ordine
    /// dichiarato; vuota se lo stile non ne ha. Pura.
    equivalentiDelloStile(nome, equivalenti) {
        var voce = (Array.isArray(equivalenti) ? equivalenti : []).find(v => v != null && v.stile === nome);
        return voce != null ? voce.equivalenti.filter(e => e !== "") : [];
    },

    /// TASK-35df25ed: il format degli stili del box: la posizione, fra gli equivalenti, del primo stile
    /// del box che e' l'equivalente di un altro (27_DES_descr_nome, o 27_DIC_Rep_33 per 27_DIC_Rep),
    /// cioe' la colonna da cui prendere i nomi delle caselle che lo schema aggiunge; -1 se il box usa gli
    /// stili degli schemi. Pura.
    formatoDelBox(stiliDelBox, equivalenti) {
        var lista = Array.isArray(equivalenti) ? equivalenti : [];
        var stili = (stiliDelBox || []).map(s => schedaRef.nomeSenzaCartella(s));
        //TASK-36599cf9: uno stile puo' stare in piu' colonne (27_DIC_Rep e' anche nel canale Benessity): vale la
        //prima colonna che va bene a tutti gli stili riconosciuti, o la prima del primo se non ce n'e' una.
        var colonne = stili.map(function (stile) {
            for (var v = 0; v < lista.length; v++) {
                var posti = lista[v].equivalenti.map((e, c) => e !== "" && (stile === e || stile.startsWith(e)) ? c : -1).filter(c => c >= 0);
                if (posti.length > 0) {
                    return posti;
                }
            }
            return [];
        }).filter(posti => posti.length > 0);
        if (colonne.length === 0) {
            return -1;
        }
        var comune = colonne[0].find(c => colonne.every(posti => posti.includes(c)));
        return comune !== undefined ? comune : colonne[0][0];
    },

    /// TASK-35df25ed: il nome con cui nasce la casella di un elemento dello schema che il box non ha:
    /// nel format del box l'equivalente del suo stile, cosi' riscrivendo il box non entrano stili
    /// dell'altro format; altrimenti "nomeDiPrima", come la scheda ha sempre fatto. Pura.
    nomeDellaCasellaDelloSchema(elemento, nomeDiPrima, formato, equivalenti) {
        if (!(formato >= 0)) {
            return nomeDiPrima;
        }
        var voce = (Array.isArray(equivalenti) ? equivalenti : []).find(v => v != null && v.stile === schedaRef.elementoDelloSchema(elemento).nome);
        var equivalente = voce != null ? voce.equivalenti[formato] : null;
        return equivalente != null && equivalente !== "" ? equivalente : nomeDiPrima;
    },

    /// TASK-5d3fea89: il primo elemento dello schema, da "da" in poi, a cui lo stile corrisponde; -1
    /// se non ce n'e'. Pura.
    postoNelloSchema(stile, schema, da) {
        var lista = Array.isArray(schema) ? schema : [];
        for (var k = Math.max(0, da || 0); k < lista.length; k++) {
            if (schedaRef.stileNelloSchema(stile, lista[k])) {
                return k;
            }
        }
        return -1;
    },

    /// TASK-5d3fea89: se le regole di uno schema valgono per il record. Arrivano come gli altri blocchi
    /// del plugin di agenzia, { regole: [{ campo, operatore, value }], regoleAnnidate }, e si valutano
    /// con valutaBlocco (nel Plugin pluginMiddleware.valutaBloccoRegole); prima il codice si aspettava
    /// liste di { campo, operatore: "==", valore } e, non trovandole, le dava tutte per valide. Quella
    /// forma resta (regoleVecchieDelloSchemaValide). Devono valere tutti i blocchi. Pura.
    regoleDelloSchemaValide(setRegole, record, valutaBlocco) {
        if (!Array.isArray(setRegole) || setRegole.length === 0) {
            return true;
        }
        return setRegole.every(function (blocco) {
            if (Array.isArray(blocco)) {
                return schedaRef.regoleVecchieDelloSchemaValide(blocco, record);
            }
            if (blocco == null || typeof blocco !== "object" || typeof valutaBlocco !== "function") {
                return true;
            }
            return valutaBlocco(record, blocco) !== false;
        });
    },

    /// La forma vecchia delle regole di uno schema: [{ campo, operatore, valore }], con gli operatori
    /// ==, !=, <, >, <=, >=, IN, !IN, startswith, endswith. Un campo che il record non ha non vale. Pura.
    regoleVecchieDelloSchemaValide(regole, record) {
        return (regole || []).every(function (regola) {
            if (regola == null) {
                return true;
            }
            var attuale = record != null ? record[regola.campo] : null;
            if (attuale == null) {
                return false;
            }
            var valore = regola.valore;
            var testo = attuale.toString().toLowerCase();
            var atteso = valore == null ? "" : valore.toString().toLowerCase();
            var numeri = typeof attuale === "number" && typeof valore === "number";
            switch (regola.operatore) {
                case "==": return testo === atteso;
                case "!=": return testo !== atteso;
                case "<": return !numeri || attuale < valore;
                case ">": return !numeri || attuale > valore;
                case "<=": return !numeri || attuale <= valore;
                case ">=": return !numeri || attuale >= valore;
                case "IN": return testo.indexOf(atteso) >= 0;
                case "!IN": return testo.indexOf(atteso) < 0;
                case "startswith": return testo.startsWith(atteso);
                case "endswith": return testo.endsWith(atteso);
                default: return true;
            }
        });
    },

    /// TASK-5d3fea89: lo schema delle descrizioni da applicare alla scheda, o null. Vale il primo le
    /// cui regole valgono per il record e i cui elementi contengono, nell'ordine, gli stili del box
    /// che gli schemi conoscono. Uno stile che nessuno schema nomina non decide niente: in Edro21 il
    /// campo offerta accodato alla descrizione dei boxetti (CPREZ_CampoOfferta_Descr2_boxetto, con
    /// l'euro in EURO piccolo_Descr2_boxetto) faceva fallire tutti gli schemi. Pura.
    schemaDellaDescrizione(stiliDelBox, schemi, record, valutaBlocco) {
        if (!Array.isArray(schemi) || schemi.length === 0) {
            return null;
        }
        var conosciuti = (stiliDelBox || []).filter(function (stile) {
            return schemi.some(s => s != null && Array.isArray(s.schema) && schedaRef.postoNelloSchema(stile, s.schema, 0) >= 0);
        });

        for (var i = 0; i < schemi.length; i++) {
            var schema = schemi[i] != null ? schemi[i].schema : null;
            if (!Array.isArray(schema)) {
                continue;
            }
            var indice = 0;
            var tuttiAlPosto = true;
            for (var k = 0; k < conosciuti.length; k++) {
                var posto = schedaRef.postoNelloSchema(conosciuti[k], schema, indice);
                if (posto < 0) {
                    tuttiAlPosto = false;
                    break;
                }
                indice = posto;
            }
            if (tuttiAlPosto && schedaRef.regoleDelloSchemaValide(schemi[i].setRegole, record, valutaBlocco)) {
                return schema;
            }
        }
        return null;
    },

    /// TASK-5d3fea89: l'indice dell'ultimo tratto del box che lo schema colloca, seguendo lo schema
    /// come fa la schermata; -1 se nessuno. I tratti dopo di lui che lo schema non prevede (il campo
    /// offerta dei boxetti di Edro21) sono blocchi in coda: le caselle dello schema che mancano vanno
    /// prima di loro. Pura.
    ultimoTrattoDelloSchema(stili, schema) {
        var ultimo = -1;
        var da = 0;
        (stili || []).forEach(function (stile, indice) {
            var posto = schedaRef.postoNelloSchema(stile, schema, da);
            if (posto >= 0) {
                ultimo = indice;
                da = posto + 1;
            }
        });
        return ultimo;
    },

    /// TASK-5d3fea89: il nome di uno stile come lo legge l'operatore, senza la cartella in cui sta:
    /// "A.DES_descr_tipo" diventa "DES_descr_tipo". Pura.
    nomeSenzaCartella(nome) {
        var parti = String(nome == null ? "" : nome).split(".");
        return parti[parti.length - 1];
    },

    /// TASK-5d3fea89: le misure delle caselle della descrizione dalla configurazione dell'agenzia
    /// (grandezzeBox): quante per riga, l'altezza e lo spazio fra l'una e l'altra, in pixel. La larghezza
    /// in pixel (bigBoxWidth) non conta piu': la casella prende la sua parte di riga. Senza configurazione,
    /// o con "auto", i valori di prima: 2, 50 e 10. Pura.
    misureDelleCaselle(grandezzeBox) {
        var valore = function (chiave, predefinito, ancheZero) {
            var dato = grandezzeBox != null ? grandezzeBox[chiave] : null;
            var numero = dato != null && dato !== "auto" ? parseFloat(dato) : NaN;
            return isFinite(numero) && (numero > 0 || (ancheZero && numero === 0)) ? numero : predefinito;
        };
        return {
            perRiga: Math.max(1, Math.round(valore("bigBoxPerRow", 2, false))),
            altezza: valore("bigBoxHeight", 50, false),
            spazio: valore("marginBetweenBigBox", 10, true)
        };
    },

    /// TASK-5d3fea89: lo stile della colonna di una casella della descrizione. Ogni colonna e' larga la
    /// sua parte di riga (50% con due per riga) e la casella dentro e' al 100%: allargando o stringendo il
    /// pannello le caselle lo seguono, tutte uguali anche nell'ultima riga incompleta. Lo spazio fra le
    /// caselle sta a destra di ogni colonna, cosi' la prima casella e' allineata alle linguette; sotto,
    /// lo spazio fra le righe. Il margine sostituisce quello di .row > *. Pura.
    /// TASK-059dd745: la colonna e' posizionata (relative). A riposo CampiARiposo mette la casella vera,
    /// invisibile, in position absolute, e il suo 100% si misurava sul primo antenato posizionato, il
    /// pannello: la casella della seconda colonna sporgeva di mezzo pannello e la schermata scorreva in
    /// orizzontale con la rotella (in console: 524 px invece di 252).
    stileDellaColonna(grandezzeBox) {
        var misure = schedaRef.misureDelleCaselle(grandezzeBox);
        var parte = Math.floor(10000 / misure.perRiga) / 100;
        return "position: relative; flex: 0 0 auto; width: " + parte + "%; box-sizing: border-box; margin: 0 0 6px 0; padding: 0 " + misure.spazio + "px 0 0;";
    },

    /// TASK-5d3fea89: l'etichetta di una casella della descrizione: il nome dello stile senza cartella e,
    /// per una casella in sola lettura, un'indicazione breve accanto. Sta su una riga sola, larga quanto
    /// la colonna, e se non ci sta finisce con "…": andando a capo si alzava e la riga di caselle si
    /// disallineava. Il testo intero sta nel title, che il Tooltip del Plugin mostra al passaggio del
    /// mouse. Vicina alla sua casella, lontana da quella sopra. colore: null il grigio chiaro di
    /// sempre, 'gold' per una differenza col server. Pura: restituisce l'HTML.
    /// TASK-4b0592eb: conAnteprima mette prima del nome l'icona dell'anteprima della descrizione del
    /// server (attivaAnteprimaDelServer). L'icona ha un data-tooltip vuoto: il Tooltip vale per
    /// l'elemento piu' interno, e cosi' il title dell'etichetta non compare sopra le caselle mentre
    /// il mouse e' sull'icona. Alta quanto il testo, perche' l'etichetta resti alta come le altre.
    etichettaDellaCasella(nomeStile, colore, indicazione, conAnteprima = false) {
        var proteggi = function (testo) {
            return String(testo == null ? "" : testo).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        };
        var nome = proteggi(schedaRef.nomeSenzaCartella(nomeStile));
        var conIndicazione = indicazione != null && indicazione !== "";
        var accanto = conIndicazione
            ? ' <span class="indicazioneSolaLettura" style="font-size: 10px; color: #a8a8a8;">&middot; ' + proteggi(indicazione) + '</span>'
            : '';
        var intero = nome + (conIndicazione ? ' &middot; ' + proteggi(indicazione) : '');
        var icona = conAnteprima
            ? '<img class="iconaAnteprimaServer" data-tooltip="" src="images/swap.png" alt="" style="width: 14px; height: 11px; vertical-align: middle; margin: 0 4px 0 0; cursor: help;">'
            : '';
        return '<label title="' + intero + '" style="display: block; margin: 8px 0 4px 0; font-size: 11px; color:' + (colore || "#e0e0e0")
            + '; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">' + icona + nome + accanto + '</label>';
    },

    /// TASK-4b0592eb: l'anteprima della descrizione del server. Finche' il mouse resta sull'icona di una
    /// casella gialla, tutte le caselle della descrizione - non solo quella - mostrano il testo che il
    /// server compone per il loro stile, in sola lettura e col bordo verde; all'uscita tornano il loro.
    /// Lo mostra il riquadro a riposo di ogni casella (CampiARiposo.mostraAnteprima), che ha gia' le misure
    /// della casella: niente si sposta, e il testo delle caselle e del box non cambia.
    attivaAnteprimaDelServer(contenutoServer) {
        const me = this;
        $("#editReferenza").find(".iconaAnteprimaServer").each(function () {
            $(this).on("mouseenter", function () {
                me.mostraAnteprimaDelServer(contenutoServer);
            });
            $(this).on("mouseleave", function () {
                me.togliAnteprimaDelServer();
            });
        });
    },

    /// TASK-4b0592eb: le caselle della descrizione che l'anteprima riguarda: non quelle dei tratti
    /// nascosti dall'esportazione (trattonascosto), che restano come sono.
    caselleDellAnteprima() {
        return $("#editReferenza").find('textarea[labelCorrispondente="descrizione"]').toArray()
            .filter(casella => $(casella).attr("trattonascosto") !== "1");
    },

    mostraAnteprimaDelServer(contenutoServer) {
        try {
            const caselle = this.caselleDellAnteprima();
            const testi = confronti.testiDelServerPerCaselle(caselle.map(casella => $(casella).attr("currentcharacterstyle")), contenutoServer);
            caselle.forEach((casella, i) => CampiARiposo.mostraAnteprima(casella, testi[i]));
        }
        catch (error) {
            console.error("Code SRF-151 Anteprima della descrizione del server non mostrata: " + error);
        }
    },

    togliAnteprimaDelServer() {
        try {
            $("#editReferenza").find('textarea[labelCorrispondente="descrizione"]').toArray()
                .forEach(casella => CampiARiposo.togliAnteprima(casella));
        }
        catch (error) {
            console.error("Code SRF-152 Anteprima della descrizione del server non tolta: " + error);
        }
    },

    /// TASK-5d3fea89: perche' una casella della descrizione e' in sola lettura, in breve, per accanto al
    /// nome; null se e' modificabile o se a bloccarla e' solo la referenza disattivata, che blocca tutto.
    /// voce come da notaDescrizioneInSolaLettura; alterate le fondamentali alterate dall'esportazione.
    indicazioneSolaLettura(voce, modificabile, alterate) {
        if (voce != null) {
            return (alterate || []).some(a => a != null && a.fondamentale === voce.fondamentale) ? "alterato da logiche agenzia" : "sola lettura";
        }
        return modificabile ? null : "sola lettura";
    },

    /// TASK-5d3fea89: una casella in sola lettura si riconosce da sfondo grigio, bordo tratteggiato e testo
    /// spento. Si segna nello stile della casella, che il riquadro a riposo (CampiARiposo) ricopia; l'opacita'
    /// no, e a riposo non si vedeva. Il bordo giallo di una differenza col server resta.
    segnaCasellaDisattivata(textarea, conBordoGiallo = false) {
        if (textarea == null || typeof textarea.css !== "function") {
            return false;
        }
        textarea.css("background-color", "#d9d9d9");
        textarea.css("color", "#4a4a4a");
        if (!conBordoGiallo) {
            textarea.css("border", "1px dashed #7a7a7a");
        }
        return true;
    },

    /// TASK-5d3fea89: il tratto nascosto dall'esportazione (_$Hidden) che corrisponde a un elemento
    /// dello schema e non e' ancora stato mostrato, o null. nascosti come { stile, contenuto, mostrato }.
    trattoNascostoDelloSchema(nascosti, elemento) {
        return (nascosti || []).find(n => n != null && !n.mostrato && schedaRef.stileNelloSchema(n.stile, elemento)) || null;
    },

    /// TASK-5d3fea89: la casella di un tratto nascosto dall'esportazione, al posto di quella vuota del
    /// suo elemento dello schema: si vede, col suo testo, in sola lettura e attenuata come le altre in
    /// sola lettura. Resta un tratto nascosto (trattonascosto="1"): il salvataggio la tratta come
    /// prima, e riscrivendo il box non diventa testo visibile.
    casellaDelTrattoNascosto(nascosto, grandezzeBox, notaSolaLettura, indicazione = "nascosta da logiche agenzia") {
        var misure = schedaRef.misureDelleCaselle(grandezzeBox);

        var column = $('<div class="column" style="' + schedaRef.stileDellaColonna(grandezzeBox) + '"></div>');
        var label = $(schedaRef.etichettaDellaCasella(nascosto.stile, null, indicazione));
        var textarea = $('<textarea readonly class="" labelCorrispondente="descrizione" trattonascosto="1" name="myTextarea" style="height: ' + misure.altezza + 'px; width: 100%; margin: 0; background-color:white; color:black;"></textarea>');
        textarea.attr("currentCharacterStyle", nascosto.stile);
        textarea.val(nascosto.contenuto == null ? "" : nascosto.contenuto);
        column.append(label).append(textarea).append($('<br>'));
        this.segnaCasellaInSolaLettura(textarea, notaSolaLettura);
        this.segnaCasellaDisattivata(textarea);
        nascosto.mostrato = true;
        return column;
    },

    /// La voce di sola lettura di una fondamentale, { fondamentale, nota }, o null se non c'e'. Pura.
    descrizioneInSolaLettura(descrizioni, fondamentale) {
        if (!Array.isArray(descrizioni) || typeof fondamentale !== "string" || fondamentale === "") {
            return null;
        }
        var voce = descrizioni.find(function (d) { return d != null && d.fondamentale === fondamentale; });
        if (voce == null) {
            return null;
        }
        return { fondamentale: voce.fondamentale, nota: typeof voce.nota === "string" ? voce.nota : "" };
    },

    /// I20-1132: una casella in sola lettura per regola dell'agenzia: resta readonly, si attenua come
    /// quelle con il meta della descrizione, e la sua nota va da parte per la riga sotto i campi
    /// (mostraNoteSolaLettura). Dentro la colonna la nota la faceva piu' alta delle altre e la riga,
    /// allineata in basso, si sfalsava. Una nota per fondamentale. Senza voce non fa niente.
    /// TASK-5d3fea89: con la casella, la fondamentale si ricorda fra quelle che ne hanno una
    /// (fondamentaliConCasellaInSolaLettura), per noteSottoICampi.
    segnaCasellaInSolaLettura(textarea, voce) {
        if (voce == null) {
            return false;
        }
        if (textarea != null && typeof textarea.css === "function") {
            textarea.css("opacity", "0.6");
        }
        if (textarea != null) {
            if (!Array.isArray(this.fondamentaliConCasellaInSolaLettura)) {
                this.fondamentaliConCasellaInSolaLettura = [];
            }
            if (!this.fondamentaliConCasellaInSolaLettura.includes(voce.fondamentale)) {
                this.fondamentaliConCasellaInSolaLettura.push(voce.fondamentale);
            }
        }
        if (!Array.isArray(this.noteSolaLetturaDaMostrare)) {
            this.noteSolaLetturaDaMostrare = [];
        }
        if (voce.nota !== "" && !this.noteSolaLetturaDaMostrare.some(function (n) { return n.fondamentale === voce.fondamentale; })) {
            this.noteSolaLetturaDaMostrare.push({ fondamentale: voce.fondamentale, nota: voce.nota });
        }
        return true;
    },

    /// TASK-5d3fea89: le note da mostrare sotto i campi della descrizione. Quella di una descrizione
    /// alterata solo se nessuna casella la mostra: la casella ha gia' accanto al nome "alterato da
    /// logiche agenzia". Quelle dell'agenzia restano tutte, perche' dicono di piu' di "sola lettura".
    /// note come noteSolaLetturaDaMostrare, alterate come descrizioniAlterateDaEsportazione,
    /// conCasella le fondamentali che hanno una casella. Pura.
    noteSottoICampi(note, alterate, conCasella) {
        var casellate = Array.isArray(conCasella) ? conCasella : [];
        var giaAccanto = (Array.isArray(alterate) ? alterate : [])
            .filter(a => a != null && casellate.includes(a.fondamentale))
            .map(a => a.fondamentale);
        return (Array.isArray(note) ? note : []).filter(n => n != null && !giaAccanto.includes(n.fondamentale));
    },

    /// La riga delle note sotto i campi della descrizione, con il margine laterale delle colonne.
    /// Niente se non ci sono note. Si ridisegna a ogni apertura della schermata. alterate: le
    /// descrizioni alterate, la cui nota non si ripete se hanno una casella (noteSottoICampi).
    mostraNoteSolaLettura(alterate) {
        var note = schedaRef.noteSottoICampi(this.noteSolaLetturaDaMostrare, alterate, this.fondamentaliConCasellaInSolaLettura);
        $("#noteDescrizioniSolaLettura").remove();
        if (note.length === 0) {
            return false;
        }
        var contenitore = $('<div id="noteDescrizioniSolaLettura" style="margin: 4px 10px 6px 0;"></div>');
        note.forEach(function (voce) {
            contenitore.append(schedaRef.elementoNotaSolaLettura(voce));
        });
        $("#editReferenza").append(contenitore);
        return true;
    },

    /// I20-1143: le righe gialle sotto i campi della descrizione, per le differenze col server che
    /// non stanno su una casella (gialloDellaDescrizione): un blocco che nel box manca, l'ordine,
    /// lo stile di paragrafo. Stesso margine della riga delle note. Niente se non ce ne sono.
    mostraGialloDescrizione(righe) {
        var elenco = Array.isArray(righe) ? righe.filter(r => typeof r === "string" && r !== "") : [];
        $("#gialloDescrizione").remove();
        if (elenco.length === 0) {
            return false;
        }
        var contenitore = $('<div id="gialloDescrizione" style="margin: 4px 10px 6px 0;"></div>');
        elenco.forEach(function (riga) {
            var testo = $('<div class="rigaGialloDescrizione" style="font-size: 11px; color: gold; margin-top: 4px; ' + schedaRef.stileDellAvviso("gold", "#57523a") + '"></div>');
            testo.text(riga);
            contenitore.append(testo);
        });
        $("#editReferenza").append(contenitore);
        return true;
    },

    /// TASK-5d3fea89: lo stile di un avviso sotto le caselle della descrizione: un riquadro appena piu'
    /// chiaro del pannello, col bordo sinistro del colore dell'avviso (giallo per le differenze col
    /// server, grigio per le note), perche' non si confonda con le etichette. Pura.
    stileDellAvviso(bordo, sfondo) {
        return "padding: 4px 8px; background-color: " + sfondo + "; border-left: 3px solid " + bordo + "; border-radius: 2px;";
    },

    /// Una riga di nota, piccola e grigia, nel riquadro degli avvisi. Senza testo, un elemento vuoto
    /// che non si vede.
    elementoNotaSolaLettura(voce) {
        var conTesto = voce != null && voce.nota !== "";
        var nota = $('<div class="notaSolaLettura" style="font-size: 11px; color: #d0d0d0; margin-top: 4px;' + (conTesto ? ' ' + schedaRef.stileDellAvviso("#8a8a8a", "#555555") : '') + '"></div>');
        if (conTesto) {
            nota.text(voce.nota);
        }
        return nota;
    },

    //Il codice del box della scheda, letto dal primario o, in mancanza, dal primo record.
    codiceBoxDellaScheda(recordsScheda) {
        var records = recordsScheda || [];
        var record = records.find(f => f != null && f.recordInTracciato != null && f.recordInTracciato.StatoSelezione == 1);

        if (record == null) {
            record = records.find(f => f != null && f.recordInTracciato != null);
        }
        if (record == null) {
            return "";
        }

        var codice = record.recordInTracciato.codiceBox;
        return codice != null ? String(codice) : "";
    },

    /*
     * getSchedaRef con la callback avvolta in una promessa: dentro un flusso async si legge
     * meglio. Scarica soltanto: la navigazione fra le schermate non la tocca nessuno.
     */
    async ricaricaDatiScheda(codiceGruppo, idRec, idLavRec = 0) {
        let me = this;

        return new Promise(function (resolve) {
            try {
                me.getSchedaRef(codiceGruppo, function (errore, scheda) {
                    if (errore != null || scheda == null || scheda.records == null || scheda.records.length === 0) {
                        console.error("Code SRF-47 Riscaricamento della scheda non riuscito: " + errore);
                        resolve(false);
                        return;
                    }

                    me.schedeRefDati = scheda.records;
                    me.idRecordLavorazione = scheda.idRecInLavorazione;
                    resolve(true);
                }, idRec, false, idLavRec);
            }
            catch (e) {
                console.error("Code SRF-47 Riscaricamento della scheda non riuscito: " + e);
                resolve(false);
            }
        });
    },

    /* ---------- I20-992: le segnalazioni del box nella scheda ref ---------- */

    /// La chiave con cui si riconosce una referenza fra quelle silenziate: il codice gruppo,
    /// cioe' quello che l'operatore si vede scritto nel titolo della scheda.
    chiaveRefPerSilenzio(codice) {
        return codice == null ? "" : String(codice).trim();
    },

    /// Le segnalazioni gia' calcolate per la scheda aperta, oppure null se l'analisi per
    /// questa scheda non e' ancora stata fatta.
    segnalazioniInMemoria() {
        return this.segnalazioniDelBox;
    },

    memorizzaSegnalazioni(differenze) {
        this.segnalazioniDelBox = Array.isArray(differenze) ? differenze : [];
        this.differenzeDaRifare = false;
    },

    dimenticaSegnalazioni() {
        this.segnalazioniDelBox = null;
        this.vociBollinoDelBox = null;
        this.risolteNoRenderDelBox = null;
        this.differenzeDaRifare = false;
    },

    /// L3: un'operazione sulle foto della scheda (cambio foto, foto extra, Fix foto) cambia il box o il
    /// dato, e le differenze in memoria non sono piu' quelle giuste. Non si ricalcolano subito: la
    /// schermata delle foto non le mostra, e tornando sulla schermata di edit si rifanno una volta sola,
    /// insieme alla rimisura delle CSF-013 e all'avviso alle altre viste.
    segnaDifferenzeDaRifare() {
        this.differenzeDaRifare = true;
    },

    /// L3: se le differenze del box vanno calcolate tornando sulla schermata di edit: mai fatte per
    /// questa scheda (I20-992), oppure toccate da un'operazione sulle foto (segnaDifferenzeDaRifare).
    differenzeDaRicalcolare() {
        return this.segnalazioniInMemoria() == null || this.differenzeDaRifare === true;
    },

    /// I20-1073: gli elementi assenti dal box che l'operatore ha messo in noRender, dall'ultima
    /// preanalisi (differenzeDatiNelBox). Non sono differenze da risolvere: la finestra li mostra
    /// come risolti, annullabili, e il segnalino verde li conta con le foto extra decise.
    risolteNoRenderInMemoria() {
        return Array.isArray(this.risolteNoRenderDelBox) ? this.risolteNoRenderDelBox : [];
    },

    /// I20-1178: all'apertura della scheda le CSF-013 del bollino si rimisurano
    /// (CssFramework.ricontrollaConflittiDelBox). Se il bollino si riscrive il box si rigruppa, con un
    /// altro id: come dopo "Risolvi" (I20-1138) scheda e selezione seguono il gruppo nuovo, perche' il
    /// ciclo degli eventi non lo prenda per una ref appena scelta. Restituisce il box da usare.
    ricontrollaConflittiDelBollino(box) {
        try {
            if (box == null || typeof CssFramework === "undefined" || CssFramework == null || typeof CssFramework.ricontrollaConflittiDelBox !== "function") {
                return box;
            }
            const eraSelezionato = SchermataSegnalazioni.eSelezionato(box);
            const dopo = CssFramework.ricontrollaConflittiDelBox(box);
            if (dopo == null || dopo === box || !dopo.isValid) {
                return box;
            }
            //Anche col box non selezionato (scheda aperta dal report) la scheda segue il gruppo nuovo.
            if (this.refSelected != null && this.refSelected.item === box) {
                this.refSelected.item = dopo;
            }
            this.seguiNelleVisteControllate(box, dopo);
            SchermataSegnalazioni.seguiBoxRigruppato(box, dopo, eraSelezionato);
            return dopo;
        }
        catch (e) {
            console.error("Code SRF-145 Segnalazioni di conflitto del bollino non ricontrollate: " + e);
            return box;
        }
    },

    /// IST-664: le voci del bollino di un box, senza toccare quelle che la scheda tiene in memoria.
    vociDelBollinoDi(box) {
        try {
            return box != null && typeof Segnalazioni !== "undefined" ? Segnalazioni.leggiDalBox(box) : [];
        }
        catch (e) {
            console.error("Code SRF-202 Segnalazioni del bollino non lette: " + e);
            return [];
        }
    },

    /// IST-661: all'apertura della scheda, e a ogni ritorno sulla schermata di edit, dal bollino si
    /// tolgono le segnalazioni personalizzate sui campi del record (Edro21: ESM-01, NCT-01, NIM-01) che
    /// sul dato di adesso non scattano piu': per esempio l'esempio compilato nel revisore, che toglie
    /// esempio_senza_testo dal dato. Si guarda il tracciato del primario come all'impaginazione (il
    /// sottogruppo, se c'e'). Si toglie soltanto: le segnalazioni nascono all'impaginazione, e una voce
    /// risolta a mano non deve tornare. Con le segnalazioni disattivate, o senza dato, non si tocca
    /// niente. Se il bollino si riscrive il box si rigruppa: si segue come per le CSF-013, e si
    /// restituisce il box da usare. Non lancia.
    ricontrollaSegnalazioniDelRecord(box) {
        try {
            if (box == null || !box.isValid || typeof Segnalazioni === "undefined" || this.segnalazioniDisattivate()) {
                return box;
            }
            const spenti = Segnalazioni.codiciPersonalizzatiSpenti(
                pluginMiddleware.getSegnalazioniPersonalizzate(),
                this.tracciatoDelPrimario(this.schedeRefDati),
                (campo, valore) => pluginMiddleware.segnalazioniPersonalizzate(campo, valore));
            if (spenti.length === 0) {
                return box;
            }
            const eraSelezionato = SchermataSegnalazioni.eSelezionato(box);
            const esito = Segnalazioni.aggiornaVociFoto(box, spenti, []);
            const dopo = esito.box != null ? esito.box : box;
            if (dopo === box || !dopo.isValid) {
                return box;
            }
            if (this.refSelected != null && this.refSelected.item === box) {
                this.refSelected.item = dopo;
            }
            this.seguiNelleVisteControllate(box, dopo);
            SchermataSegnalazioni.seguiBoxRigruppato(box, dopo, eraSelezionato);
            return dopo;
        }
        catch (e) {
            console.error("Code SRF-203 Segnalazioni personalizzate del bollino non ricontrollate: " + e);
            return box;
        }
    },

    /// IST-664: la scheda aperta dalla schermata delle segnalazioni o dal report tiene il suo box, e
    /// il vigilante lo controlla: se il bollino lo rigruppa, quel riferimento va spostato sul box
    /// nuovo, altrimenti il vigilante lo crede perso e riaggancia la scheda mentre si sta caricando.
    seguiNelleVisteControllate(prima, dopo) {
        try {
            if (prima == null || dopo == null || prima === dopo) {
                return;
            }
            const schermata = typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null ? SchermataSegnalazioni._schedaAperta : null;
            if (schermata != null && schermata.box === prima) {
                schermata.box = dopo;
            }
            const report = typeof ReportIntegrita !== "undefined" && ReportIntegrita != null ? ReportIntegrita._schedaDalReport : null;
            if (report != null && report.box === prima) {
                report.box = dopo;
            }
        }
        catch (e) {
            console.error("Code SRF-204 Box rigruppato non seguito dalla vista controllata: " + e);
        }
    },

    /// IST-664: se le voci del bollino non sono piu' quelle di prima, le altre viste le rileggono: la
    /// schermata delle segnalazioni (colonna, icona e segnalino della pagina) e, se e' aperto, il
    /// Report Integrita' (ReportIntegrita.vociDelBoxCambiate, senza server e senza scrivere il file).
    /// Il report chiuso le rilegge dai bollini quando si riapre. Non lancia.
    avvisaVisteDelleVociCambiate(box, vociPrima) {
        try {
            if (box == null || !box.isValid || typeof Segnalazioni === "undefined"
                || Segnalazioni.stesseVoci(vociPrima, this.vociBollinoInMemoria())) {
                return false;
            }
            if (box.parentPage != null) {
                SchermataSegnalazioni.controllaPagine([box.parentPage.name]);
            }
            if (typeof ReportIntegrita !== "undefined" && ReportIntegrita != null && typeof ReportIntegrita.vociDelBoxCambiate === "function") {
                ReportIntegrita.vociDelBoxCambiate(box);
            }
            return true;
        }
        catch (e) {
            console.error("Code SRF-205 Viste delle segnalazioni non avvisate: " + e);
            return false;
        }
    },

    /// L4: dopo che la scheda ha riscritto con i tag di stile dei campi del box (Usa quella del server,
    /// Scegli quella del server, Salva della descrizione), la TTG-01 di quei campi esce dal bollino se
    /// tutti gli stili che nomina ora si trovano nel documento: il testo e' stato appena scritto con loro.
    /// Fuori dall'impaginazione si toglie soltanto: una TTG-01 nuova non entra. Le TTG-01 degli altri
    /// campi, o senza campo, restano. campi: i riquadri riscritti. Se le voci cambiano la scheda segue il
    /// box e rilegge le voci, e con lei la schermata e il report aperto. Restituisce il box. Non lancia.
    togliStiliMancantiRisolti(box, campi) {
        try {
            const riquadri = (Array.isArray(campi) ? campi : []).filter(c => c != null && c.isValid !== false);
            if (box == null || !box.isValid || riquadri.length === 0 || this.segnalazioniDisattivate()) {
                return box;
            }
            const SegnalazioniDelBox = require('./segnalazioni/segnalazioni');
            const perCampo = {};
            riquadri.forEach(r => { perCampo[String(r.label || "").split("$")[0]] = r; });
            const ancoraVere = SegnalazioniDelBox.leggiDalBox(box).filter(voce => {
                const mancanti = SegnalazioniDelBox.stiliMancantiDellaVoce(voce);
                if (mancanti == null) {
                    return false;
                }
                const riquadro = perCampo[mancanti.campo];
                if (mancanti.campo === "" || riquadro == null) {
                    return true;
                }
                const preferite = TestoTag.cartelleDelBoxDi(riquadro);
                return !mancanti.stili.every(stile => !!TestoTag.parseStile(stile, false, preferite));
            });
            const esito = SegnalazioniDelBox.togliVociNonPiuVere(box, [SegnalazioniDelBox.CODICE_STILI_MANCANTI], ancoraVere);
            const dopo = esito.box != null ? esito.box : box;
            if (esito.cambiate) {
                if (dopo !== box) {
                    this.seguiBoxRicostruito(dopo);
                }
                this.rileggiSegnalazioniDellaScheda(dopo);
            }
            return dopo;
        }
        catch (e) {
            console.error("Code SRF-210 Stili mancanti del bollino non ricontrollati: " + e);
            return box;
        }
    },

    /// I20-1056, lotto 4: le segnalazioni del bollino del box, lette dal documento.
    leggiVociBollino(box) {
        try {
            this.vociBollinoDelBox = box != null && typeof Segnalazioni !== "undefined" ? Segnalazioni.leggiDalBox(box) : [];
        }
        catch (e) {
            console.error("Code SRF-99 Segnalazioni del bollino non lette: " + e);
            this.vociBollinoDelBox = [];
        }
        return this.vociBollinoDelBox;
    },

    vociBollinoInMemoria() {
        return Array.isArray(this.vociBollinoDelBox) ? this.vociBollinoDelBox : [];
    },

    /// I20-1056, lotto 4: il segnalino accanto al codice, dalle differenze (X) e dalle segnalazioni
    /// del bollino (Y). Solo differenze: rosso, "X", come prima. Solo segnalazioni: il colore della
    /// piu' grave, "Y". Tutte e due: rosso, "X+Y". null se non c'e' niente da risolvere.
    /// I20-1089: le foto extra decise per questa lavorazione e gli elementi assenti messi in noRender
    /// non tengono piu' acceso il segnalino (verde, da I20-1072 e I20-1073): sono meta del box, e si
    /// vedono dall'icona blu accanto.
    segnalinoScheda(differenze, voci) {
        const x = Array.isArray(differenze) ? differenze.length : 0;
        const y = Array.isArray(voci) ? voci.length : 0;
        if (x === 0 && y === 0) {
            return null;
        }
        const testoX = x === 1 ? "1 differenza fra il box e il dato" : x + " differenze fra il box e il dato";
        const testoY = y === 1 ? "1 segnalazione di impaginazione" : y + " segnalazioni di impaginazione";
        if (y === 0) {
            return { testo: String(x), colore: "#b21d1d", suggerimento: x === 1 ? testoX + " - clicca per rivederla" : testoX + " - clicca per rivederle" };
        }
        if (x === 0) {
            const gravita = etichettaDelBollino.gravitaPeggiore(voci);
            const colore = gravita === "error" ? "#c62828" : (gravita === "warning" ? "#ef6c00" : "#1565c0");
            return { testo: String(y), colore: colore, suggerimento: testoY + (y === 1 ? " - clicca per rivederla" : " - clicca per rivederle") };
        }
        return { testo: x + "+" + y, colore: "#b21d1d", suggerimento: testoX + " e " + testoY + " - clicca per rivederle" };
    },

    /// I20-992: la finestra si e' proposta da sola per questa scheda, e non lo rifara'.
    segnaSegnalazioniGiaProposte() {
        this.modalSegnalazioniGiaProposto = true;
    },

    /// I20-992: la scheda che si apre e' un'altra, quindi la finestra puo' proporsi di nuovo.
    /// Sta separato da dimenticaSegnalazioni perche' le due cose non vanno sempre insieme:
    /// applicare la descrizione dal server rifa' l'analisi sul box appena cambiato, ma non e'
    /// una scheda nuova e non deve riaprire niente.
    consentiAperturaAutomatica() {
        this.modalSegnalazioniGiaProposto = false;
    },

    /// C'e' qualcosa da risolvere? E' questo che decide se il pulsante si vede.
    ciSonoSegnalazioniIrrisolte(differenze) {
        return Array.isArray(differenze) && differenze.length > 0;
    },

    refESilenziata(codice) {
        const chiave = this.chiaveRefPerSilenzio(codice);
        return chiave !== "" && this.refConSegnalazioniSilenziate.indexOf(chiave) >= 0;
    },

    /// Se la finestra deve aprirsi da sola all'apertura della scheda. Silenziata quella
    /// referenza, o silenziate tutte, non si apre - ma il pulsante resta, e da li' si riapre
    /// a mano: silenziare vuol dire non essere interrotti, non perdere l'informazione.
    ///
    /// I20-992: non si apre nemmeno se per questa scheda si e' gia' proposta. La schermata di
    /// edit si rifa' a ogni ritorno - dalle foto, dalla struttura, dopo aver applicato la
    /// descrizione dal server - e senza questo controllo l'avviso tornava davanti ogni volta,
    /// anche a chi non aveva chiesto nessun silenzio.
    /// I20-1056, lotto 4: si apre anche per le sole segnalazioni del bollino (voci), con le stesse
    /// regole: silenziare vale per tutte e due.
    /// I20-1224: con la colonna delle segnalazioni aperta (vista affiancata) non si apre da sola, ne'
    /// per le segnalazioni del bollino ne' per le differenze: si aprirebbe sopra la colonna. Resta il
    /// segnalino, da cui si apre a mano. Il box di un altro tipo (differenza grave) la apre comunque.
    deveAprirsiDaSola(differenze, codice, voci = []) {
        if (!this.ciSonoSegnalazioniIrrisolte(differenze) && !(Array.isArray(voci) && voci.length > 0)) {
            return false;
        }
        if (this.modalSegnalazioniGiaProposto) {
            return false;
        }
        //I20-1081: una differenza grave (il box di un altro tipo) si mostra anche col silenzio.
        if (this.ciSonoDifferenzeGravi(differenze)) {
            return true;
        }
        if (this.colonnaSegnalazioniAperta()) {
            return false;
        }
        if (this.segnalazioniSilenziateOvunque) {
            return false;
        }
        return !this.refESilenziata(codice);
    },

    /// I20-1224: se e' aperta la colonna delle segnalazioni della vista affiancata. Senza la vista
    /// affiancata o la schermata (sotto Node, per esempio) la colonna non c'e'.
    colonnaSegnalazioniAperta() {
        try {
            return typeof VistaAffiancata !== "undefined" && VistaAffiancata != null && typeof VistaAffiancata.colonnaAperta === "function"
                && typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null && SchermataSegnalazioni.ID_COLONNA != null
                && VistaAffiancata.colonnaAperta(SchermataSegnalazioni.ID_COLONNA) === true;
        }
        catch (e) {
            return false;
        }
    },

    /* ---------- I20-1081: le differenze gravi, molto visibili ---------- */

    STILE_RIQUADRO_GRAVE: {
        "border": "2px solid #b21d1d",
        "border-left": "6px solid #b21d1d",
        "border-radius": "4px",
        "padding": "8px 10px",
        "background-color": "#fdecea"
    },

    TESTO_RISOLVI_GRAVE: "Il box impaginato non e' del tipo che il dato chiede: usa Reimpagina per rifarlo con il dato.",

    /// Una differenza grave: il box impaginato e' di un tipo diverso da quello del dato. Lo decide
    /// il motore di confronto (confronti.eDifferenzaGrave).
    differenzaGrave(diff) {
        return typeof confronti !== "undefined" && confronti != null && typeof confronti.eDifferenzaGrave === "function"
            && confronti.eDifferenzaGrave(diff);
    },

    /// IST-643: la nuova versione della foto sul server, in blu nella finestra. La riconosce il motore
    /// di confronto (confronti.eNuovaVersioneSulServer).
    differenzaNuovaVersione(diff) {
        return typeof confronti !== "undefined" && confronti != null && typeof confronti.eNuovaVersioneSulServer === "function"
            && confronti.eNuovaVersioneSulServer(diff);
    },

    COLORE_NUOVA_VERSIONE: "#1565c0",

    ciSonoDifferenzeGravi(differenze) {
        return Array.isArray(differenze) && differenze.some(d => this.differenzaGrave(d));
    },

    /// Il testo dell'avviso per il box di un altro tipo, o "" se non c'e'.
    testoAvvisoDifferenzeGravi(differenze) {
        const grave = Array.isArray(differenze) ? differenze.find(d => this.differenzaGrave(d)) : null;
        if (grave == null) {
            return "";
        }
        return "Code SRF-111 ATTENZIONE: il box impaginato e' " + grave.valoreLocale + " ma il dato chiede " + grave.valoreServer
            + ". Usa Reimpagina per rifarlo con il dato.";
    },

    /// All'apertura della scheda l'avviso rosso, oltre alla finestra.
    avvisaDifferenzeGravi(differenze) {
        const testo = this.testoAvvisoDifferenzeGravi(differenze);
        if (testo !== "") {
            messaggioUtente(testo, "error", false, 10);
        }
    },

    silenziaSegnalazioniDellaRef(codice) {
        const chiave = this.chiaveRefPerSilenzio(codice);
        if (chiave !== "" && !this.refESilenziata(chiave)) {
            this.refConSegnalazioniSilenziate.push(chiave);
        }
    },

    togliSilenzioDellaRef(codice) {
        const chiave = this.chiaveRefPerSilenzio(codice);
        const posizione = this.refConSegnalazioniSilenziate.indexOf(chiave);

        if (posizione >= 0) {
            this.refConSegnalazioniSilenziate.splice(posizione, 1);
        }
    },

    riattivaSegnalazioniOvunque() {
        this.segnalazioniSilenziateOvunque = false;
    },

    /// Come si aprono le caselle del modal per una referenza. Con il silenzio generale acceso
    /// ogni referenza si presenta con entrambe spuntate, perche' e' quello che sta succedendo;
    /// altrimenti conta solo se questa referenza e' stata dichiarata una per una.
    statoCaselleSilenziamento(codice) {
        const tutte = this.segnalazioniSilenziateOvunque === true;

        return {
            questa: tutte || this.refESilenziata(codice),
            tutte: tutte
        };
    },

    /// Registra quello che l'operatore ha dichiarato, alla chiusura del modal.
    ///
    /// Togliere la spunta al generale lo spegne, e restano zitte solo le referenze dichiarate
    /// una per una: e' il motivo per cui una referenza aperta mentre il generale era acceso non
    /// entra nell'elenco, la sua spunta non era una scelta ma il riflesso del generale.
    applicaScelteSilenziamento(codice, questa, tutte) {
        if (tutte === true) {
            this.silenziaSegnalazioniOvunque();
            return;
        }

        this.riattivaSegnalazioniOvunque();

        if (questa === true) {
            this.silenziaSegnalazioniDellaRef(codice);
        }
        else {
            this.togliSilenzioDellaRef(codice);
        }
    },
    silenziaSegnalazioniOvunque() {
        this.segnalazioniSilenziateOvunque = true;
    },

    /// Rimette il silenzio com'era all'avvio del plugin.
    azzeraSilenziamenti() {
        this.refConSegnalazioniSilenziate = [];
        this.segnalazioniSilenziateOvunque = false;
    },

    /// Il codice gruppo della referenza aperta, che e' anche la chiave del silenziamento.
    codiceDellaRefAperta() {
        const primario = (this.schedeRefDati || []).find(f => f != null && f.recordInTracciato != null && f.recordInTracciato.StatoSelezione == 1);
        return primario != null ? primario.recordInTracciato["Scatto.CodiceGruppo"] : null;
    },

    /// Compone il titolo della scheda: il pulsante delle segnalazioni, poi quello per copiare
    /// il codice, poi il codice. Stava scritto uguale in due punti, e il pulsante nuovo
    /// sarebbe comparso in uno e non nell'altro.
    componiTitoloCodice(codice) {
        const testo = codice == null ? "" : String(codice);

        $("#copiaCodiceTitolo").remove();

        //I20-1087: il copia non si restringe mai.
        const copyButton = $('<img src="images/icon_small_copia.png" style="height: 16px; margin-left:10px; margin-right:10px; flex: 0 0 auto;" id="copiaCodiceTitolo" codiceGruppo="' + testo + '">');
        copyButton.codice = testo;

        copyButton.on('click', function () {
            navigator.clipboard.writeText(String($(this).attr("codiceGruppo") || ""));
            messaggioUtente("Codice copiato negli appunti", "success", false, 1, true);
            $(this).attr("src", "images/check.png");
            setTimeout(function () {
                copyButton.attr("src", "images/icon_small_copia.png");
            }, 1000);
        });

        //codiceRef e' un h3: dentro ci vanno il segnalino, il copy e il testo. La riga e' flex
        //con gli elementi centrati, perche' vertical-align allinea alla meta' della x-height del
        //testo e non al centro della barra: il numerino restava un po' alto.
        //I20-1087: nella scheda aperta dal report a destra c'e' anche la X, e con un codice gruppo lungo
        //il primo a cedere era il segnalino, che spariva. Ora segnalino, copia e X non si restringono:
        //si restringe solo il codice, nel suo span, tagliato se non ci sta; l'intero sta nel
        //suggerimento e nel copia. L'h3 stesso si restringe dentro la barra.
        $("#codiceRef").empty();
        $("#codiceRef").css({ "display": "flex", "align-items": "center", "flex": "1 1 auto", "min-width": "0", "overflow": "hidden" });
        $("#codiceRef").append(copyButton);
        const codiceVisibile = $('<span id="testoCodiceTitolo"></span>').text(testo.substring(0, 45) + (testo.length > 45 ? "..." : ""));
        codiceVisibile.css({ "flex": "1 1 auto", "min-width": "0", "overflow": "hidden", "white-space": "nowrap", "text-overflow": "ellipsis" });
        $("#codiceRef").append(codiceVisibile);
        if (testo !== "") {
            Tooltip.impostaTooltip(codiceVisibile[0], testo);
        }

        this.aggiornaPulsanteSegnalazioni();
    },

    /// Il segnalino nel titolo della scheda: quante differenze ci sono fra il box e il dato,
    /// e un modo per riaprirle. Sta prima del codice e si vede solo quando c'e' davvero
    /// qualcosa da risolvere.
    ///
    /// La barra #referenza e' alta 25px fisse e l'h3 dentro ha 5px di padding sopra e sotto:
    /// restano 15px. Un componente Spectrum non ci sta, cresce e spinge il codice fuori dal
    /// fondo scuro, che di 25px resta. Quindi uno span alto quanto l'icona della copia, che
    /// in quella riga convive da sempre: e' la misura che la barra tollera.
    /// IST-647: il segnalino appena calcolato va anche al Report Integrita': affiancato, se la scheda e'
    /// sul box che il report segue e il segnalino e' cambiato, la riga del box si ricontrolla
    /// (ReportIntegrita.segnalinoDellaScheda). Senza report, o se l'avviso non riesce, la scheda non
    /// cambia niente.
    avvisaReportDelSegnalino(dati) {
        try {
            if (typeof ReportIntegrita === "undefined" || ReportIntegrita == null || typeof ReportIntegrita.segnalinoDellaScheda !== "function") {
                return false;
            }
            const box = this.refSelected != null ? this.refSelected.item : null;
            return ReportIntegrita.segnalinoDellaScheda(box, dati);
        }
        catch (e) {
            console.error("Code SRF-184 Report Integrita' non avvisato del segnalino: " + e);
            return false;
        }
    },

    /// IST-640: i box rifatti dalla pagina (Reimpagina, azioni sul box, da un box solo o dalla
    /// selezione multipla) vanno al Report Integrita', aperto o salvato, che ricontrolla le loro righe
    /// (ReportIntegrita.boxSistematiFuoriDalReport). Solo i box riusciti. La scheda aperta dal report
    /// non avvisa: il report la ricontrolla quando si chiude. Senza report, o se l'avviso non riesce,
    /// la scheda non cambia niente. come: "reimpaginaPagina" o "azioneSulBox".
    async avvisaReportDeiBoxRifatti(boxes, come) {
        try {
            //IST-664: si tace solo con la scheda aperta dal report, che si ricontrolla da se' alla
            //chiusura. Aperta dalla schermata delle segnalazioni (anche lei in vista controllata,
            //apertaDalReport) il report lo deve sapere.
            if (typeof ReportIntegrita === "undefined" || ReportIntegrita == null
                || typeof ReportIntegrita.boxSistematiFuoriDalReport !== "function"
                || (typeof ReportIntegrita.schedaDalReportAperta === "function" && ReportIntegrita.schedaDalReportAperta())) {
                return 0;
            }
            const rifatti = (Array.isArray(boxes) ? boxes : []).filter(box => box != null);
            if (rifatti.length === 0) {
                return 0;
            }
            return await ReportIntegrita.boxSistematiFuoriDalReport(rifatti, come);
        }
        catch (e) {
            console.error("Code SRF-185 Report Integrita' non aggiornato dopo l'intervento sui box: " + e);
            return 0;
        }
    },

    /// Segnalazioni L2: i box tolti dalla pagina dal Plugin (uscita dal volantino, Raggruppa, Sgruppa,
    /// Elimina, svuotamenti) vanno al Report Integrita', aperto o salvato
    /// (ReportIntegrita.boxTolteDalPlugin). voci sono i loro dna, letti prima di toglierli
    /// (dnaDeiBoxPerIlReport). come null: la riga esce dal report e la referenza torna fra i Nuovi;
    /// con una chiave di COME_RISOLTA la riga da sistemare va fra i Risolti. Tace con la scheda aperta
    /// dal report. Non lancia.
    async avvisaReportDeiBoxTolti(voci, come = null) {
        try {
            if (typeof ReportIntegrita === "undefined" || ReportIntegrita == null
                || typeof ReportIntegrita.boxTolteDalPlugin !== "function"
                || (typeof ReportIntegrita.schedaDalReportAperta === "function" && ReportIntegrita.schedaDalReportAperta())) {
                return 0;
            }
            const tolti = (Array.isArray(voci) ? voci : []).filter(voce => voce != null);
            if (tolti.length === 0) {
                return 0;
            }
            return await ReportIntegrita.boxTolteDalPlugin(tolti, come);
        }
        catch (e) {
            console.error("Code SRF-206 Report Integrita' non aggiornato dopo i box tolti: " + e);
            return 0;
        }
    },

    /// Segnalazioni L2: i dna dei box per il Report Integrita' (ReportIntegrita.dnaDeiBox), da leggere
    /// prima di toglierli dalla pagina. Vuoto senza report caricato o se non si leggono. Non lancia.
    dnaDeiBoxPerIlReport(boxes) {
        try {
            if (typeof ReportIntegrita === "undefined" || ReportIntegrita == null || typeof ReportIntegrita.dnaDeiBox !== "function") {
                return [];
            }
            return ReportIntegrita.dnaDeiBox((Array.isArray(boxes) ? boxes : []).filter(box => box != null));
        }
        catch (e) {
            console.error("Code SRF-207 Dna dei box per il report non letti: " + e);
            return [];
        }
    },

    /// Segnalazioni L2: i nomi delle pagine dei box validi, senza doppioni. Si leggono prima di toccare i
    /// box: un box tolto o rifatto non dice piu' la sua pagina.
    pagineDeiBox(boxes) {
        const pagine = [];
        (Array.isArray(boxes) ? boxes : []).forEach(box => {
            try {
                if (box != null && box.isValid && box.parentPage != null) {
                    const nome = String(box.parentPage.name);
                    if (nome !== "" && pagine.indexOf(nome) < 0) {
                        pagine.push(nome);
                    }
                }
            }
            catch (e) {
                //un box che non dice la sua pagina non ne aggiunge
            }
        });
        return pagine;
    },

    /// Segnalazioni L2: dopo un'operazione del Plugin sui box fuori dall'impaginazione del box singolo, la
    /// schermata delle segnalazioni, se aperta, e l'icona del menabo' si rileggono per le pagine toccate
    /// (SchermataSegnalazioni.aggiornaDopoOperazione): una lettura sola. Non lancia.
    aggiornaSchermataDopoOperazione(pagine) {
        try {
            if (typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null
                && typeof SchermataSegnalazioni.aggiornaDopoOperazione === "function") {
                SchermataSegnalazioni.aggiornaDopoOperazione(pagine);
            }
        }
        catch (e) {
            console.error("Code SRF-208 Segnalazioni non rilette dopo l'operazione sui box: " + e);
        }
    },

    /// Segnalazioni L2: esegue operazione con le letture delle segnalazioni rinviate alla fine
    /// (SchermataSegnalazioni.conLettureRinviate); senza la schermata, la esegue e basta.
    async conLettureSegnalazioniRinviate(operazione) {
        if (typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null
            && typeof SchermataSegnalazioni.conLettureRinviate === "function") {
            return await SchermataSegnalazioni.conLettureRinviate(operazione);
        }
        return await operazione();
    },

    aggiornaPulsanteSegnalazioni() {
        try {
            $("#segnalazioniBoxButton").remove();
            //I20-1089: l'icona blu dei meta c'e' sempre; il segnalino, se c'e', le va davanti.
            this.aggiornaIconaMeta();

            //I20-1056, lotto 4: le differenze e le segnalazioni di impaginazione del bollino.
            const dati = this.segnalinoScheda(this.segnalazioniInMemoria(), this.vociBollinoInMemoria());
            //IST-647: il Report Integrita' affiancato aggiorna la riga del box quando il segnalino cambia.
            this.avvisaReportDelSegnalino(dati);
            if (dati == null) {
                return;
            }

            const me = this;
            const segnalino = $('<span id="segnalazioniBoxButton"></span>');

            //Il solo numero: il senso lo da' il suggerimento, e la riga resta pulita.
            segnalino.text(dati.testo);
            segnalino.css({
                "display": "inline-block",
                "height": "16px",
                "line-height": "16px",
                "padding": "0 5px",
                "font-size": "10px",
                "font-weight": "700",
                "border-radius": "3px",
                "background-color": dati.colore,
                "color": "#fff",
                "margin-right": "8px",
                "cursor": "pointer",
                //I20-1087: non si restringe mai, anche con un codice lungo e la X del report.
                "flex": "0 0 auto"
            });

            //In UXP elemento.title come proprieta' non crea l'attributo e il suggerimento
            //resta muto: si passa sempre da qui.
            Tooltip.impostaTooltip(segnalino[0], dati.suggerimento);

            segnalino.on("click", function () {
                me.mostraModalSegnalazioni();
            });

            $("#codiceRef").prepend(segnalino);
        }
        catch (e) {
            console.error("Code SRF-95 Segnalino delle differenze non aggiornato: " + e);
        }
    },

    /// Riscrive il riepilogo e l'elenco dentro il modal. Tenuto separato dall'apertura perche' lo
    /// rifa' anche l'Aggiorna, senza riaprire nulla.
    ///
    /// I20-1075: l'elenco e' a riquadri, uno per elemento del box (raggruppaPerElemento), con dentro i
    /// suoi problemi, i valori nel box e sul server e i pulsanti. In cima una riga sola dice quanto c'e'
    /// da risolvere e quante segnalazioni di impaginazione ci sono: queste stanno nella sezione
    /// richiudibile sotto. I20-1089: quello che e' gia' deciso non sta piu' qui, ma fra i meta del box.
    riempiElencoSegnalazioni(contenitore, intestazione, differenze, vociBollino = [], dopoAzione = null) {
        contenitore.empty();
        intestazione.empty();

        const me = this;
        const daRisolvere = Array.isArray(differenze) ? differenze.length : 0;
        const impaginazione = Array.isArray(vociBollino) ? vociBollino.length : 0;
        const colore = daRisolvere > 0 ? "#b21d1d" : (impaginazione > 0 ? "#ef6c00" : "#1b7f3b");

        const pallino = $('<span></span>');
        pallino.css({
            "display": "inline-block",
            "width": "8px",
            "height": "8px",
            "border-radius": "50%",
            "background-color": colore,
            "margin-right": "8px",
            "flex": "0 0 auto"
        });
        const testo = $('<span></span>').text(this.testoRiepilogoFinestra(daRisolvere, impaginazione));
        testo.css({ "font-size": "13px", "font-weight": "600", "color": colore });
        intestazione.append(pallino).append(testo);

        if (daRisolvere === 0) {
            //I20-1056, lotto 4: senza differenze ma con segnalazioni di impaginazione, il box non e'
            //"tutto risolto": le segnalazioni stanno nella loro sezione sotto.
            if (impaginazione > 0) {
                return;
            }
            //I20-1089: le decisioni per questa lavorazione e gli assenti in noRender si vedono fra i meta.
            const nota = $('<div></div>').text("Il box corrisponde al dato.");
            nota.css({ "font-size": "12px", "color": "#767676", "padding": "2px 0" });
            contenitore.append(nota);
            return;
        }

        this.raggruppaPerElemento(differenze).forEach(function (gruppo) {
            const riquadro = $('<div class="riquadroDifferenza"></div>');
            //I20-1081: la differenza grave (il box di un altro tipo) arriva per prima ed e' tutta in rosso.
            const grave = gruppo.differenze.some(d => me.differenzaGrave(d));
            //IST-643: il bordo e' blu solo se nel riquadro c'e' soltanto la nuova versione della foto
            //sul server; con un'altra differenza accanto resta rosso, perche' c'e' anche un errore.
            const soloNuovaVersione = !grave && gruppo.differenze.length > 0 && gruppo.differenze.every(d => me.differenzaNuovaVersione(d));
            riquadro.css(grave ? me.STILE_RIQUADRO_GRAVE : {
                "border": "1px solid #e3e3e3",
                "border-left": "3px solid " + (soloNuovaVersione ? me.COLORE_NUOVA_VERSIONE : "#b21d1d"),
                "border-radius": "4px",
                "padding": "6px 8px"
            });
            const testoTitolo = (grave ? "⚠ " : "") + ReportIntegrita.etichettaSegnalazione(gruppo.label);
            const titolo = $('<div class="titoloDifferenza"></div>').text(testoTitolo);
            titolo.css(grave
                ? { "font-size": "13px", "font-weight": "700", "color": "#b21d1d" }
                : { "font-size": "12px", "font-weight": "700", "color": "#2c2c2c" });
            //TASK-b0195bb3: il titolo sta su una riga sua, sopra problema e pulsanti: un nome senza spazi
            //(Bollino_ProdottoinToscana.psd) non va a capo e nella colonna di sinistra finiva sotto i
            //pulsanti. Piu' largo del riquadro si accorcia con "..." e si legge intero al passaggio del
            //mouse (come l'etichetta delle caselle: word-break in UXP non e' provato).
            titolo.attr("title", testoTitolo);
            titolo.css({ "white-space": "nowrap", "overflow": "hidden", "text-overflow": "ellipsis", "max-width": "100%" });

            gruppo.differenze.forEach(function (diff, indice) {
                const riga = $('<div></div>');
                riga.css({ "padding": indice === 0 ? "0 0 2px 0" : "4px 0 2px 0", "border-top": indice === 0 ? "none" : "1px dashed #e3e3e3" });
                const problema = $('<div></div>').text(me.testoDifferenza(diff));
                problema.css({ "font-size": "12px", "color": me.differenzaNuovaVersione(diff) ? me.COLORE_NUOVA_VERSIONE : "#555555" });
                //TASK-4b0592eb: la testata in due colonne, senza separatori: a sinistra il problema,
                //che va a capo se serve; a destra i pulsanti (aggiungiAzioniDifferenza), che hanno lo
                //spazio che chiedono. Sotto, i valori. Con i pulsanti in fondo restavano staccati dal problema.
                //TASK-b0195bb3: il titolo dell'elemento (sulla prima differenza) sopra la testata.
                if (indice === 0) {
                    riga.append(titolo);
                }
                const sinistra = $('<div class="testiDifferenza"></div>');
                sinistra.css({ "flex": "1 1 auto", "min-width": "0" });
                sinistra.append(problema);
                const testata = $('<div class="testataDifferenza"></div>');
                testata.css({ "display": "flex", "align-items": "flex-start", "gap": "8px" });
                testata.append(sinistra);
                riga.append(testata);
                //I20-1071: sotto una differenza di contenuto, il valore nel box e quello del dato.
                me.aggiungiValoriDifferenza(riga, diff);
                //I20-1070: le decisioni si prendono da qui, senza toccare il box.
                me.aggiungiAzioniDifferenza(riga, diff, dopoAzione);
                riquadro.append(riga);
            });
            if (grave) {
                const comeRisolvere = $('<div></div>').text(me.TESTO_RISOLVI_GRAVE);
                comeRisolvere.css({ "font-size": "12px", "font-weight": "700", "color": "#b21d1d", "padding-top": "4px" });
                riquadro.append(comeRisolvere);
            }
            contenitore.append(riquadro);
        });
    },

    /// I20-1075: la riga di riepilogo della finestra.
    /// I20-1089: senza piu' il conto delle risolte, che sono meta del box.
    testoRiepilogoFinestra(daRisolvere, impaginazione) {
        let prima;
        if (daRisolvere > 0) {
            prima = daRisolvere + " da risolvere";
        }
        else if (impaginazione > 0) {
            prima = "Nessuna differenza fra il box e il dato";
        }
        else {
            prima = "Tutte le segnalazioni risolte";
        }
        const parti = [prima];
        if (impaginazione > 0) {
            parti.push(impaginazione + " di impaginazione");
        }
        return parti.join(" · ");
    },

    /// I20-1075: le differenze raggruppate per elemento del box (la label), nell'ordine in cui la
    /// preanalisi le restituisce: [{ label, differenze: [...] }].
    raggruppaPerElemento(differenze) {
        const gruppi = [];
        (Array.isArray(differenze) ? differenze : []).forEach(function (diff) {
            if (diff == null) {
                return;
            }
            const label = diff.label == null ? "" : String(diff.label);
            let gruppo = gruppi.find(g => g.label === label);
            if (gruppo == null) {
                gruppo = { label: label, differenze: [] };
                gruppi.push(gruppo);
            }
            gruppo.differenze.push(diff);
        });
        return gruppi;
    },

    /// I20-1075: il problema di una differenza come si legge nel suo riquadro. Le diciture brevi della
    /// preanalisi diventano frasi; le altre restano, senza il nome dell'elemento in coda, che sta gia'
    /// nel titolo del riquadro ("foto mancante nel box: X" diventa "Foto mancante nel box").
    testoDifferenza(diff) {
        if (diff == null) {
            return "";
        }
        const testo = diff.difference == null ? "" : String(diff.difference);
        const brevi = {
            "contenuto": "Contenuto diverso",
            "paragrafo": "Stile di paragrafo diverso",
            "non presente": "Manca nel box",
            "eliminato": "Nel box, ma eliminato dal dato"
        };
        if (Object.prototype.hasOwnProperty.call(brevi, testo)) {
            return brevi[testo];
        }
        const label = diff.label == null ? "" : String(diff.label);
        let breve = testo;
        if (label !== "" && breve.endsWith(": " + label)) {
            breve = breve.substring(0, breve.length - label.length - 2);
        }
        return breve.charAt(0).toUpperCase() + breve.substring(1);
    },

    /// I20-1075: la sezione secondaria della finestra (le segnalazioni di impaginazione) e' aperta a
    /// ogni apertura; se l'operatore la chiude o la riapre, resta come l'ha lasciata finche' la
    /// finestra e' aperta. TASK-f0f86260: prima si apriva da sola solo quando non c'era niente da
    /// risolvere, e con delle differenze andava aperta per vedere cosa conteneva.
    sezioneApertaAllInizio(daRisolvere) {
        return true;
    },

    /// I20-1075: una sezione richiudibile della finestra: una testata col titolo, il numero e una
    /// freccia, e il corpo, che si restituisce per riempirlo. La scelta dell'operatore sta in
    /// sezioniFinestra (azzerata all'apertura della finestra).
    sezioneRichiudibile(sezione, chiave, titolo, quante) {
        const stato = this.sezioniFinestra || (this.sezioniFinestra = {});
        const daRisolvere = (this.segnalazioniInMemoria() || []).length;
        let aperta = stato[chiave] != null ? stato[chiave] : this.sezioneApertaAllInizio(daRisolvere);

        const testata = $('<div></div>');
        testata.css({ "font-size": "13px", "font-weight": "600", "color": "#2c2c2c", "border-top": "1px solid #ddd", "padding-top": "8px", "cursor": "pointer" });
        const corpo = $('<div></div>');
        corpo.css({ "padding-top": "4px" });

        const disegna = function () {
            testata.text((aperta ? "▾ " : "▸ ") + titolo + " (" + quante + ")");
            corpo.css("display", aperta ? "block" : "none");
        };
        testata.on("click", function () {
            aperta = !aperta;
            stato[chiave] = aperta;
            disegna();
        });
        disegna();

        sezione.append(testata).append(corpo);
        return corpo;
    },

    /// I20-1071: sotto una differenza di contenuto o di paragrafo, il valore nel box e quello
    /// del dato, leggibili. Un valore lungo e' abbreviato con i puntini e il testo intero sta nel
    /// suggerimento: in UXP si da' con Tooltip.impostaTooltip, non con title.
    aggiungiValoriDifferenza(riga, diff) {
        const valori = confronti.valoriDifferenza(diff);
        //I20-1088: un meta da verificare mostra il suo testo, il valore originale e il server di adesso.
        const valoriMeta = confronti.valoriDelMeta(diff);
        if (valoriMeta.length === 0 && valori == null) {
            return;
        }
        //TASK-4b0592eb: il box e il server in due colonne, con i loro a capo.
        if (valoriMeta.length === 0) {
            this.aggiungiColonneBoxServer(riga, confronti.righeAConfronto(diff));
            return;
        }
        const coppie = valoriMeta.map(v => [v.etichetta, v]);
        //I20-1075: le etichette in grassetto, i valori normali. Le etichette stanno in una colonna larga
        //quanto la piu' lunga, cosi' i due valori partono dallo stesso punto, e un valore che va a capo
        //resta allineato sotto se stesso.
        coppie.forEach(function (coppia) {
            const r = $('<div class="valoreDifferenza"></div>');
            r.css({ "display": "flex", "align-items": "flex-start", "font-size": "12px", "color": "#2c2c2c", "padding-left": "8px" });
            const etichetta = $('<span></span>').text(coppia[0] + ":");
            etichetta.css({ "font-weight": "700", "color": "#2c2c2c", "flex": "0 0 76px" });
            const valore = $('<span></span>').text(coppia[1].breve === "" ? "(vuoto)" : coppia[1].breve);
            valore.css({ "flex": "1 1 auto", "min-width": "0" });
            if (coppia[1].abbreviato) {
                Tooltip.impostaTooltip(valore[0], coppia[1].intero);
            }
            r.append(etichetta).append(valore);
            riga.append(r);
        });
    },

    /// TASK-4b0592eb: i due valori di una differenza in due colonne, Box e Server, sotto una riga di
    /// separazione: una riga per ogni riga del testo, allineate (confronti.righeAConfronto). Un testo
    /// lungo va a capo dentro la sua colonna, senza puntini.
    aggiungiColonneBoxServer(riga, righe) {
        if (righe == null) {
            return;
        }
        const colonne = $('<div class="valoreDifferenza"></div>');
        colonne.css({ "border-top": "1px solid #d0d0d0", "margin-top": "4px", "padding-top": "2px", "font-size": "12px", "color": "#2c2c2c" });
        const rigaDiColonne = function (sinistra, destra, intestazione) {
            const r = $('<div></div>');
            r.css({ "display": "flex", "align-items": "flex-start" });
            [sinistra, destra].forEach(function (testo, i) {
                const cella = $('<span></span>').text(testo);
                cella.css({
                    "flex": "1 1 0px", "min-width": "0", "white-space": "normal", "overflow-wrap": "anywhere",
                    "padding": i === 0 ? "1px 6px 1px 8px" : "1px 0 1px 6px",
                    "border-right": i === 0 ? "1px solid #d0d0d0" : "none",
                    "font-weight": intestazione ? "700" : "400"
                });
                r.append(cella);
            });
            return r;
        };
        colonne.append(rigaDiColonne("Box:", "Server:", true));
        righe.forEach(function (coppia) {
            colonne.append(rigaDiColonne(coppia[0], coppia[1], false));
        });
        riga.append(colonne);
    },

    /* ---------- I20-1070: le foto extra decise per questa lavorazione ---------- */

    /// Le tre decisioni possibili, come le conosce il server (AzioneExtraLavorazione).
    AZIONE_EXTRA: { sovrascrivi: 1, aggiungi: 2, escludi: 3 },

    /// I20-1082: per chi vale una decisione presa in un volantino (AmbitoDecisioneLavorazione del server).
    AMBITO_DECISIONE: { tutto: 0, soloVolantino: 1 },

    /// I20-1082: chiede se la decisione vale solo per il volantino o anche per i POP della stessa promo,
    /// area e canale. Solo se la configurazione del cliente lo vuole (Coop) e non in un POP, che non
    /// decide: altrimenti vale per tutto senza chiedere. Null se l'operatore annulla.
    async chiediAmbitoDecisione() {
        var chiedi = typeof pluginMiddleware !== "undefined" && pluginMiddleware != null
            && typeof pluginMiddleware.getChiediAmbitoDecisioniLavorazione === "function"
            && pluginMiddleware.getChiediAmbitoDecisioniLavorazione() === true;
        if (!chiedi) {
            return this.AMBITO_DECISIONE.tutto;
        }
        var tipo = typeof ficoProcess !== "undefined" && ficoProcess != null && typeof ficoProcess.getTipoLavorazioneCorrente === "function"
            ? ficoProcess.getTipoLavorazioneCorrente()
            : 0;
        if (tipo == 2) {
            return this.AMBITO_DECISIONE.tutto;
        }
        var risposta = await Modali.confirmCustom("Vale solo per il volantino o anche per i POP?",
            "Solo volantino", this.AMBITO_DECISIONE.soloVolantino,
            "Tutto (volantino e POP)", this.AMBITO_DECISIONE.tutto);
        return risposta != null && risposta.result ? risposta.hiddenVal : null;
    },


    /// I20-1082: la chiave di una foto extra per le decisioni della lavorazione: la sigla o, per le
    /// extra caricate a mano che non ne hanno, il nome del file, come nella label del box.
    chiaveExtra(elemento) {
        if (elemento == null) {
            return "";
        }
        var sigla = elemento.sigla == null ? "" : String(elemento.sigla);
        if (sigla !== "" && sigla !== "null" && sigla !== "undefined") {
            return sigla;
        }
        return elemento.nome == null ? "" : String(elemento.nome);
    },

    /// I20-1082: la foto extra manuale di una decisione (specchio di FicoProcessController.stessaExtraManuale).
    stessaExtraManuale(extra, chiave) {
        if (extra == null || chiave == null || String(chiave) === "") {
            return false;
        }
        var sigla = extra.sigla == null ? "" : String(extra.sigla);
        if (sigla !== "") {
            return sigla == chiave;
        }
        return extra.nome == chiave;
    },

    /// Quali azioni spettano a una differenza della preanalisi. Su una foto extra con
    /// l'immagine cambiata si puo' tenere quella del box o usare quella del server; su una in
    /// piu' tenerla solo per questa lavorazione; su una mancante escluderla per questa
    /// lavorazione. Senza sigla non c'e' una chiave per il meta, e niente azioni.
    /// I20-1073: su un campo, un'etichetta o una foto del gruppo assenti dal box, metterli in
    /// noRender, se l'elemento si riconosce (per la foto serve il membro del gruppo).
    azioniPerDifferenza(diff) {
        //I20-1088: un meta del testo da verificare si aggiorna al server di adesso, oppure si lascia
        //per il testo del server. Toglierlo e basta si fa dalla schermata dei meta.
        if (diff != null && diff.tipo === "metaDaVerificare") {
            return ["aggiornaMeta", "metaServer"];
        }
        if (diff != null && diff.tipo === "mancante") {
            return this.elementoNoRenderDellAssenza(diff) != null ? ["noRender"] : [];
        }
        //I20-1075: sulla descrizione in mismatch si sceglie quale delle due e' giusta.
        if (this.eDescrizioneInMismatch(diff)) {
            //I20-1090: con la descrizione nei meta non si revisiona: si usa il meta o lo si aggiorna.
            //Senza, oltre al server una scelta sola per il box, secondo dove sta la differenza.
            if (this.statoMetaDescrizione(this.schedeRefDati) != null) {
                return ["usaMetaDescrizione", "aggiornaMetaDescrizione"];
            }
            //TASK-22d7fad2: un derivato non si revisiona: la descrizione del box puo' solo diventare
            //il suo meta, dovunque stia la differenza.
            if (this.idLavRecDelBoxAperto() > 0) {
                return ["descrizioneServer", "impostaMetaDescrizione"];
            }
            return ["descrizioneServer", this.sceltaDelBoxPerLaDescrizione(this.dovePortaLaDescrizioneDelBox())];
        }
        //I20-1077: e cosi' su ogni altro campo di testo con il contenuto diverso.
        if (this.campoTestoInMismatch(diff) != null) {
            //TASK-f2c5e6a8: su un derivato "Scegli quella del box" passava dal Salva, cioe' dalla
            //revisione, e si fermava con SRF-167. Il testo del box diventa il meta del derivato.
            if (this.idLavRecDelBoxAperto() > 0) {
                return ["testoServer", "impostaMetaTesto"];
            }
            return ["testoServer", "testoBox"];
        }
        //Il collegamento della foto e' rotto ma il file sta nei Links: si ricollega da qui.
        if (diff != null && diff.tipo === "linkRotto") {
            return ["ricollegaLinks"];
        }
        if (diff == null || diff.sigla == null || String(diff.sigla) === "") {
            return [];
        }
        if (diff.tipo === "immagineExtraCambiata") {
            return ["tieniBox", "usaServer"];
        }
        if (diff.tipo === "extraInPiu") {
            return ["tieniLavorazione"];
        }
        if (diff.tipo === "extraMancante") {
            return ["escludiLavorazione"];
        }
        return [];
    },

    /// I20-1199: le differenze delle foto primarie e secondarie che si correggono scegliendo le foto
    /// del box: su queste la finestra offre il passaggio a Foto P/S. Le diciture sono quelle della
    /// preanalisi (confronti.js). Le foto extra cominciano con "foto extra" e hanno le loro azioni, il
    /// collegamento rotto si ricollega dalla finestra e la foto assente dalla cartella si sincronizza.
    FOTO_PS_DA_SCEGLIERE: ["foto mancante nel box:", "foto non corrispondente nel box:", "foto in più nel box:",
        "è stata caricata una nuova versione di questa foto sul server:"],

    portaAFotoPS(diff) {
        if (diff == null || diff.difference == null) {
            return false;
        }
        const testo = String(diff.difference);
        return this.FOTO_PS_DA_SCEGLIERE.some(inizio => testo.startsWith(inizio));
    },

    /// I20-1199: chiude la finestra delle differenze con la sua X (che legge le caselle del
    /// silenziamento e rifa' il segnalino) e porta la scheda su Foto P/S, come il clic sulla voce del
    /// sottomenu.
    /// Dalla segnalazione FEX-01 (una foto extra solo su alcune referenze del gruppo) alla schermata
    /// Foto extra del box, dove si estende o si elimina.
    async vaiAFotoExtra() {
        this.chiudiFinestraDifferenze();
        const voceFotoExtra = $(".subTab5").find('img[tab="Tab7"]');
        jsIndexControls.openTab(null, "Tab7");
        jsIndexControls.changeImage(voceFotoExtra);
        await this.selectSchedaRef(3);
    },

    async vaiAFotoPS() {
        this.chiudiFinestraDifferenze();
        const voceFotoPS = $(".subTab5").find('img[tab="Tab6"]');
        jsIndexControls.openTab(null, "Tab6");
        jsIndexControls.changeImage(voceFotoPS);
        await this.selectSchedaRef(2);
    },

    /// La richiesta per il server, da una differenza e dall'azione scelta. Null se l'azione
    /// non e' una decisione da registrare: usaServer tocca il box, non il dato.
    richiestaExtraLavorazione(diff, azione) {
        if (diff == null || diff.sigla == null || String(diff.sigla) === "") {
            return null;
        }
        var voce = { tipo: diff.tipoElemento, sigla: String(diff.sigla), azione: 0, nome: null, nomeServer: null, tipoFoto: diff.tipoFoto || 0 };
        if (azione === "tieniBox") {
            voce.azione = this.AZIONE_EXTRA.sovrascrivi;
            voce.nome = diff.nomeNelBox;
            voce.nomeServer = diff.nomeServer;
        }
        else if (azione === "tieniLavorazione") {
            voce.azione = this.AZIONE_EXTRA.aggiungi;
            voce.nome = diff.nome;
        }
        else if (azione === "escludiLavorazione") {
            voce.azione = this.AZIONE_EXTRA.escludi;
            voce.nomeServer = diff.nome;
        }
        else {
            return null;
        }
        return { rimuovi: false, voce: voce };
    },

    /// La richiesta con cui si toglie una decisione gia' presa.
    richiestaRimozioneExtraLavorazione(voce) {
        return { rimuovi: true, voce: { tipo: voce.tipo, sigla: voce.sigla, azione: voce.azione, nome: voce.nome, nomeServer: voce.nomeServer, tipoFoto: voce.tipoFoto || 0 } };
    },

    /// Applica ai record in memoria quello che il server fara' alla prossima lettura, cosi' la
    /// preanalisi rifatta subito vede la decisione senza riscaricare la scheda. Specchio di
    /// FicoProcessController.applicaExtraDellaLavorazione.
    applicaExtraLavorazioneAiRecord(records, voce) {
        var me = this;
        var azioni = this.AZIONE_EXTRA;
        (records || []).forEach(function (record) {
            var rec = record != null ? record.recordInTracciato : null;
            if (rec == null) {
                return;
            }
            var automatiche = Array.isArray(rec["Foto.ExtraAuto"]) ? rec["Foto.ExtraAuto"] : null;
            var manuali = Array.isArray(rec["Foto.Extra"]) ? rec["Foto.Extra"] : null;
            //Anche sulle foto extra del gruppo, quelle del box: come fa Istanta.
            if (Array.isArray(rec["Foto.ExtraGruppo"])) {
                manuali = (manuali || []).concat(rec["Foto.ExtraGruppo"]);
            }

            if (voce.azione === azioni.sovrascrivi && voce.nome) {
                (automatiche || []).filter(l => l.sigla == voce.sigla).forEach(l => { l.nome = voce.nome; });
                (manuali || []).filter(e => me.stessaExtraManuale(e, voce.sigla)).forEach(e => { e.nome = voce.nome; });
            }
            else if (voce.azione === azioni.aggiungi && voce.nome) {
                if (automatiche == null) {
                    automatiche = [];
                    rec["Foto.ExtraAuto"] = automatiche;
                }
                if (!automatiche.some(l => l.sigla == voce.sigla)) {
                    automatiche.push({ id: "", nome: voce.nome, guidId: "", sigla: voce.sigla, dataModifica: "", tipo: voce.tipoFoto > 0 ? voce.tipoFoto : (voce.tipo === NoRenderElementi.TIPO.logo ? 3 : 1), escluso: false });
                }
            }
            else if (voce.azione === azioni.escludi) {
                (automatiche || []).filter(l => l.sigla == voce.sigla).forEach(l => { l.escluso = true; });
                (manuali || []).filter(e => me.stessaExtraManuale(e, voce.sigla)).forEach(e => { e.attiva = false; });
            }

            var decise = (Array.isArray(rec.extraLavorazione) ? rec.extraLavorazione : []).filter(v => !(v.tipo == voce.tipo && v.sigla == voce.sigla));
            decise.push(voce);
            rec.extraLavorazione = decise;
        });
    },

    /// Le decisioni gia' prese per il box aperto, dal record primario.
    extraLavorazioneInMemoria() {
        var primario = (this.schedeRefDati || []).find(r => r != null && r.recordInTracciato != null && r.recordInTracciato.StatoSelezione == 1);
        var lista = primario != null ? primario.recordInTracciato.extraLavorazione : null;
        return Array.isArray(lista) ? lista : [];
    },

    /// Come si legge una decisione nell'elenco della finestra.
    descriviExtraLavorazione(voce) {
        if (voce == null) {
            return "";
        }
        var sigla = voce.sigla == null ? "" : String(voce.sigla);
        var ambito = this.testoAmbitoDecisione(voce);
        if (voce.azione === this.AZIONE_EXTRA.sovrascrivi) {
            return sigla + ": tenuta l'immagine del box " + voce.nome + (voce.nomeServer ? " al posto di " + voce.nomeServer : "") + ambito;
        }
        if (voce.azione === this.AZIONE_EXTRA.aggiungi) {
            return sigla + ": " + voce.nome + " tenuta solo per questa lavorazione" + ambito;
        }
        if (voce.azione === this.AZIONE_EXTRA.escludi) {
            return sigla + ": esclusa per questa lavorazione" + ambito;
        }
        return sigla;
    },

    /// TASK-22d7fad2: l'Id della riga del box aperto se e' un derivato, dal suo DNA; 0 per gli altri
    /// box o se non si legge. Va in ogni richiesta che porta l'idRec del box aperto: senza, la
    /// decisione finirebbe sulla riga dell'originale, che ha lo stesso codice gruppo e idRec.
    idLavRecDelBoxAperto() {
        try {
            var dna = this.refSelected != null ? Utility.getDnaOfBox(this.refSelected.item) : null;
            return DnaBox.idLavRecDi(dna);
        }
        catch (e) {
            console.warn("Impossibile recuperare idLavRec dal box", e);
        }
        return 0;
    },

    /// IST-454: l'id InDesign del box aperto nella scheda, o null se non c'e' o non e' piu' valido. Chi
    /// rifa' un box lo legge prima: il box rifatto e' un gruppo nuovo, con un altro id.
    idDelBoxAperto() {
        try {
            var aperto = this.refSelected != null ? this.refSelected.item : null;
            return aperto != null && aperto.isValid !== false ? aperto.id : null;
        }
        catch (e) {
            return null;
        }
    },

    /// L'idRec del box aperto, dal suo DNA; 0 se non si legge.
    idRecDelBoxAperto() {
        try {
            var dna = this.refSelected != null ? Utility.getDnaOfBox(this.refSelected.item) : null;
            if (dna != null && dna.idRec != null && dna.idRec !== "" && !isNaN(parseInt(dna.idRec))) {
                return parseInt(dna.idRec);
            }
        }
        catch (e) {
            console.warn("Impossibile recuperare idRec dal box", e);
        }
        return 0;
    },

    /// Manda al server una decisione, da registrare o da togliere. Torna true se il server
    /// l'ha registrata; gli errori si dicono qui.
    /// I20-1063: destinazione ({ codiceGruppo, idRec }), se c'e', e' un box della selezione
    /// multipla; senza, il box della scheda come prima.
    salvaExtraLavorazione(richiesta, destinazione = null) {
        var me = this;
        return new Promise(function (resolve) {
            var schedaRef = me.schedeRefDati;
            if ((destinazione == null && (schedaRef == null || schedaRef.length < 1)) || richiesta == null) {
                resolve(false);
                return;
            }
            var formData = new FormData();
            formData.append("idLavorazione", idKitLavorazione);
            formData.append("CodiceGruppo", destinazione != null ? destinazione.codiceGruppo : schedaRef[0].recordInTracciato["Scatto.CodiceGruppo"]);
            formData.append("idRec", destinazione != null ? destinazione.idRec : me.idRecDelBoxAperto());
            formData.append("idLavRec", destinazione != null ? DnaBox.idLavRecDi(destinazione) : me.idLavRecDelBoxAperto());
            formData.append("richiesta", JSON.stringify(richiesta));

            var xhr = new XMLHttpRequestClient();
            xhr.onload = function (objResult, parsed) {
                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    }
                    catch (e) {
                        messaggioUtente("Code SRF-100 Foto extra: risposta del server non leggibile: " + e, "error");
                        resolve(false);
                        return;
                    }
                }
                if (objResult == null || objResult.esito === false) {
                    messaggioUtente("Code SRF-101 Foto extra: il server non ha registrato la decisione" + (objResult != null && objResult.error ? ": " + objResult.error : ""), "error");
                    resolve(false);
                    return;
                }
                resolve(true);
            };
            xhr.onerror = function () {
                resolve(false);
            };
            xhr.send("Menabo/modificaExtraLavorazione/0", formData, "PUT");
        });
    },

    /// L'elemento del box di quella foto extra: la label porta la sigla, il file collegato il nome.
    /// Senza sigla o senza nome si cerca per l'altro soltanto.
    elementoExtraDelBox(sigla, nomeFile) {
        var box = this.refSelected != null ? this.refSelected.item : null;
        if (box == null || !box.isValid) {
            return null;
        }
        var nomePrimaria = pluginMiddleware.getCampo("nomeFotoPrimaria");
        var nomeSecondaria = pluginMiddleware.getCampo("nomeFotoSecondaria");
        for (var i = 0; i < box.allPageItems.length; i++) {
            var item = box.allPageItems[i];
            try {
                if (!item.isValid || item.constructorName !== "Rectangle" || item.graphics.length == 0) {
                    continue;
                }
                var classificato = NoRenderElementi.classificaLabel(item.label, nomePrimaria, nomeSecondaria);
                if (classificato == null || (classificato.tipo !== NoRenderElementi.TIPO.logo && classificato.tipo !== NoRenderElementi.TIPO.fotoExtra)) {
                    continue;
                }
                var nomeCollegato = String(item.graphics.item(0).itemLink.filePath).split("/").pop();
                if ((sigla == null || sigla === "" || classificato.chiave == sigla) && (nomeFile == null || nomeFile === "" || nomeCollegato == nomeFile)) {
                    return item;
                }
            }
            catch (e) {
                //un elemento che non si legge non e' quello cercato
            }
        }
        return null;
    },

    /// Copia nella cartella Loghi il file collegato nel box, se non c'e' gia': e' da li' che la
    /// reimpaginazione prende le foto extra. Il box non si tocca.
    copiaFileDelBoxInLoghi(sigla, nomeFile) {
        try {
            var item = this.elementoExtraDelBox(sigla, nomeFile);
            if (item == null || nomeFile == null || nomeFile === "") {
                return false;
            }
            var fs = require('fs');
            var origine = String(item.graphics.item(0).itemLink.filePath);
            var destinazione = percorsoLoghi + nomeFile;
            if (origine.replace(/\\/g, "/") === destinazione.replace(/\\/g, "/")) {
                return true;
            }
            try {
                fs.readFileSync(destinazione);
                return true;
            }
            catch (nonCe) {
                //non c'e' ancora: si copia
            }
            fs.writeFileSync(destinazione, fs.readFileSync(origine));
            return true;
        }
        catch (e) {
            console.error("Code SRF-102 Copia della foto extra nella cartella Loghi non riuscita: " + e);
            messaggioUtente("Code SRF-102 Non sono riuscito a copiare " + nomeFile + " nella cartella Loghi: la reimpaginazione potrebbe non trovarla", "warning", false, 6);
            return false;
        }
    },

    /// Esegue una decisione scelta nella finestra: la registra sul server, la riflette nei
    /// record in memoria, copia il file nei Loghi se la decisione tiene un file del box, e
    /// poi rifa' l'analisi.
    async eseguiAzioneExtra(diff, azione, dopoAzione) {
        var richiesta = this.richiestaExtraLavorazione(diff, azione);
        if (richiesta == null) {
            return false;
        }
        //I20-1082: per Coop, prima per chi vale: solo il volantino o anche i POP.
        var ambito = await this.chiediAmbitoDecisione();
        if (ambito == null) {
            return false;
        }
        richiesta.voce.ambito = ambito;
        var registrata = await this.salvaExtraLavorazione(richiesta);
        if (!registrata) {
            return false;
        }
        if (richiesta.voce.azione !== this.AZIONE_EXTRA.escludi) {
            this.copiaFileDelBoxInLoghi(richiesta.voce.sigla, richiesta.voce.nome);
        }
        this.applicaExtraLavorazioneAiRecord(this.schedeRefDati, richiesta.voce);
        messaggioUtente("Foto extra " + richiesta.voce.sigla + ": decisione registrata per questa lavorazione", "success", false, 5);
        if (dopoAzione) {
            await dopoAzione();
        }
        return true;
    },

    /// Toglie una decisione: il server la cancella, la scheda si riscarica cosi' il dato torna
    /// esatto, e l'analisi si rifa'.
    async togliExtraLavorazione(voce, dopoAzione) {
        var registrata = await this.salvaExtraLavorazione(this.richiestaRimozioneExtraLavorazione(voce));
        if (!registrata) {
            return false;
        }
        var schedaRef = this.schedeRefDati;
        var codice = schedaRef != null && schedaRef.length > 0 ? schedaRef[0].recordInTracciato["Scatto.CodiceGruppo"] : this.codiceDellaRefAperta();
        var ricaricata = await this.ricaricaDatiScheda(codice, this.idRecDelBoxAperto(), this.idLavRecDelBoxAperto());
        if (!ricaricata) {
            messaggioUtente("Code SRF-103 Decisione tolta, ma la scheda non si e' riscaricata: riaprila per vedere il dato aggiornato", "warning", false, 6);
        }
        if (dopoAzione) {
            await dopoAzione();
        }
        return true;
    },

    /// Il file del server per una foto extra con immagine cambiata, se sta nella cartella Loghi
    /// ed e' identico per md5 a quello collegato nel box. Torna il percorso, o null.
    async fileDelServerIdentico(diff) {
        try {
            if (diff == null || diff.nomeServer == null || diff.nomeServer === "") {
                return null;
            }
            var item = this.elementoExtraDelBox(diff.sigla, diff.nomeNelBox);
            if (item == null) {
                return null;
            }
            var percorso = percorsoLoghi + diff.nomeServer;
            var hashServer = await ReperimentoFoto.hashDelFile(percorso);
            if (hashServer == null) {
                return null;
            }
            var hashBox = await ReperimentoFoto.getLinkHash(item);
            if (!hashBox.success || hashBox.hash == null) {
                return null;
            }
            return String(hashBox.hash).toUpperCase() === String(hashServer).toUpperCase() ? percorso : null;
        }
        catch (e) {
            console.warn("Confronto fra l'immagine del box e quella del server non riuscito", e);
            return null;
        }
    },

    /// Ricollega il riquadro all'immagine del server, identica per contenuto: il riquadro
    /// resta dov'e' e com'e', cambia solo il file a cui punta. Poi rifa' l'analisi.
    async ricollegaAllImmagineDelServer(diff, dopoAzione) {
        try {
            var percorso = await this.fileDelServerIdentico(diff);
            if (percorso == null) {
                messaggioUtente("Code SRF-104 L'immagine del server non e' nella cartella Loghi o non e' identica a quella del box: non ricollegata", "warning", false, 6);
                return false;
            }
            var item = this.elementoExtraDelBox(diff.sigla, diff.nomeNelBox);
            var link = item.graphics.item(0).itemLink;
            //Come in ricollegaAllaCartellaLinks: relink vuole l'URL file://, non la stringa.
            link.relink(this.urlDiPercorso(percorso));
            link.update();
            messaggioUtente("Foto extra " + diff.sigla + ": ricollegata a " + diff.nomeServer, "success", false, 5);
            if (dopoAzione) {
                await dopoAzione();
            }
            return true;
        }
        catch (e) {
            console.error("Code SRF-105 Ricollegamento all'immagine del server non riuscito: " + e);
            messaggioUtente("Code SRF-105 Ricollegamento non riuscito: " + (e && e.message ? e.message : e), "error");
            return false;
        }
    },

    /// Il riquadro del box la cui immagine collegata ha quel nome di file, anche con il
    /// collegamento rotto: il nome resta nel link. Null se non c'e'.
    riquadroDellaFotoCollegata(nomeFile) {
        var box = this.refSelected != null ? this.refSelected.item : null;
        if (box == null || !box.isValid || nomeFile == null || String(nomeFile) === "") {
            return null;
        }
        for (var i = 0; i < box.allPageItems.length; i++) {
            var item = box.allPageItems[i];
            try {
                if (!item.isValid || item.constructorName !== "Rectangle" || item.graphics.length == 0) {
                    continue;
                }
                var link = item.graphics.item(0).itemLink;
                if (link != null && String(link.filePath).split("/").pop() == String(nomeFile)) {
                    return item;
                }
            }
            catch (e) {
                //un elemento che non si legge non e' quello cercato
            }
        }
        return null;
    },

    /// Il percorso nei Links a cui ricollegare una foto col collegamento rotto: quello che la
    /// differenza porta (percorsoNeiLinks), altrimenti la cartella Links piu' il nome. Null senza nome.
    percorsoNeiLinksPerRicollegare(diff) {
        if (diff == null) {
            return null;
        }
        if (diff.percorsoNeiLinks != null && String(diff.percorsoNeiLinks) !== "") {
            return String(diff.percorsoNeiLinks);
        }
        var nome = diff.nomeFoto != null && String(diff.nomeFoto) !== "" ? String(diff.nomeFoto) : (diff.label != null ? String(diff.label) : "");
        if (nome === "") {
            return null;
        }
        var cartella = typeof percorsoLinks !== "undefined" && percorsoLinks != null ? String(percorsoLinks) : "";
        return cartella + nome;
    },

    /// Ricollega il riquadro di una foto col collegamento rotto al file della cartella Links: il
    /// riquadro resta dov'e' e com'e', cambia solo il file a cui punta. Poi rifa' l'analisi.
    async ricollegaAllaCartellaLinks(diff, dopoAzione) {
        try {
            var nome = diff != null ? (diff.nomeFoto || diff.label || "") : "";
            var percorso = this.percorsoNeiLinksPerRicollegare(diff);
            var item = percorso != null ? this.riquadroDellaFotoCollegata(nome) : null;
            if (item == null) {
                messaggioUtente("Code SRF-129 Il riquadro della foto " + nome + " non si trova nel box: non ricollegato", "warning", false, 6);
                return false;
            }
            var link = item.graphics.item(0).itemLink;
            //In UXP relink vuole l'URL file:// del percorso: la stringa, che place accetta, viene
            //respinta ("Impossibile creare la risorsa di collegamento dall'URI specificato"),
            //almeno con gli spazi nel percorso. Provato dalla console il 21/10/2026.
            link.relink(this.urlDiPercorso(percorso));
            link.update();
            messaggioUtente("Foto " + nome + ": ricollegata alla cartella Links", "success", false, 5);
            if (dopoAzione) {
                await dopoAzione();
            }
            return true;
        }
        catch (e) {
            console.error("Code SRF-130 Ricollegamento alla cartella Links non riuscito: " + e);
            messaggioUtente("Code SRF-130 Ricollegamento non riuscito: " + (e && e.message ? e.message : e), "error");
            return false;
        }
    },

    /// I pulsanti delle azioni su una riga della finestra delle differenze.
    aggiungiAzioniDifferenza(riga, diff, dopoAzione) {
        //I20-1199: sulle foto primarie e secondarie, prima delle decisioni, il passaggio a Foto P/S.
        //I20-1304: e, sulla foto cambiata nel box, portarla su Istanta senza toccare il box.
        var azioni = (this.portaAFotoPS(diff) ? ["fotoPS"] : [])
            .concat(this.offreFotoDelBoxSuIstanta(diff) ? ["fotoBoxSuIstanta"] : [])
            .concat(this.azioniPerDifferenza(diff));
        if (azioni.length === 0) {
            return;
        }
        var me = this;
        var testi = {
            fotoPS: ["Vai a Foto P/S", "La finestra si chiude e la scheda passa a Foto P/S, dove si scelgono le foto primarie e secondarie del box"],
            fotoBoxSuIstanta: [this.TESTI_FOTO_DEL_BOX.pulsante, this.TESTI_FOTO_DEL_BOX.suggerimento],
            tieniBox: ["Tieni l'immagine del box", "Il box non cambia: per questa lavorazione il dato usa l'immagine che sta nel box"],
            usaServer: ["Usa l'immagine del server", "Ricollega il riquadro all'immagine del server, identica per contenuto: il risultato non cambia"],
            tieniLavorazione: ["Tieni solo per questa lavorazione", "La foto extra resta nel dato di questa sola lavorazione"],
            escludiLavorazione: ["Escludi per questa lavorazione", "Per questa lavorazione il dato non chiede piu' questa foto extra"],
            noRender: ["Metti in noRender", "L'elemento non va nel box: lo si mette fra i noRender e la differenza risulta risolta"],
            descrizioneServer: ["Usa quella del server", "Il box riprende la descrizione del server, con i suoi stili"],
            //I20-1090: le scelte del box sulla descrizione, una per volta secondo dove sta la differenza.
            descrizioneBox: ["Revisiona con valore del box", "Le descrizioni fondamentali del box vanno nel dato della referenza (come Salva modifiche): il box non cambia"],
            impostaMetaDescrizione: ["Imposta come meta", "La descrizione del box vale per questa lavorazione come meta: il dato e il box non cambiano"],
            revisionaEMeta: ["Revisiona e imposta nei meta", "Le descrizioni fondamentali del box vanno nel dato della referenza, e la descrizione intera del box diventa il meta: il box non cambia"],
            usaMetaDescrizione: ["Usa quella del meta", "Il box riprende la descrizione del meta, con i suoi stili"],
            aggiornaMetaDescrizione: ["Aggiorna il meta con il box", "Il meta della descrizione prende il testo del box: il box non cambia"],
            testoServer: ["Scegli quella del server", "Il campo nel box riprende il testo del server, con i suoi stili"],
            testoBox: ["Scegli quella del box", "Il testo del box vale per questa lavorazione (come Salva modifiche): il box non cambia"],
            impostaMetaTesto: ["Imposta come meta", "Il testo del box diventa il meta di questo derivato: il dato, il box e il box originale non cambiano"],
            aggiornaMeta: ["Aggiorna meta", "Il meta resta: il testo del server di adesso diventa il suo valore originale, e il box non cambia"],
            metaServer: ["Usa quella del server", "Il meta si toglie e il campo nel box riprende il testo del server, con i suoi stili"],
            ricollegaLinks: ["Ricollega alla cartella Links", "Il riquadro resta dov'e': cambia solo il file a cui punta, quello della cartella Links della lavorazione"]
        };
        //I20-1075: i pulsanti a destra, sotto il problema a cui servono.
        //TASK-4b0592eb: accanto al problema, nella testata della riga, se c'e'.
        //Li', in colonna, larghi uguali e vicini, con lo spazio che chiedono: e' il testo a sinistra
        //che va a capo. Senza il margine nativo dei pulsanti di UXP, che li staccava fra loro e dalla cima.
        var testata = riga.children(".testataDifferenza").first();
        var barra = $('<div class="barraAzioniDifferenza"></div>');
        if (testata.length > 0) {
            barra.css({ "display": "flex", "flex-direction": "column", "align-items": "stretch", "gap": "4px", "flex": "0 0 auto" });
        }
        else {
            barra.css({ "display": "flex", "gap": "6px", "margin-top": "4px", "flex-wrap": "wrap", "justify-content": "flex-end" });
        }

        azioni.forEach(function (azione) {
            var pulsante = me.pulsanteFinestra(testi[azione][0], testi[azione][1]);
            //I20-1084: con tratti ripetuti la descrizione del box non si puo' mandare: il pulsante
            //resta, spento, e dice perche'.
            var ripetuti = (azione === "descrizioneBox" || azione === "revisionaEMeta") ? me.trattiRipetutiNelPannello() : [];
            if (ripetuti.length > 0) {
                me.spegniSceltaDelBox(pulsante, riga, ripetuti);
                barra.append(pulsante);
                return;
            }
            pulsante.on("click", async function () {
                //I20-1089: fra il clic e l'effetto c'e' un'attesa: si vede il caricamento, e un secondo
                //clic sullo stesso pulsante non rifa' l'azione.
                if (!me.inizioAttesa(pulsante)) {
                    return;
                }
                pulsante.prop("disabled", true);
                try {
                    if (azione === "fotoPS") {
                        await me.vaiAFotoPS();
                    }
                    else if (azione === "fotoBoxSuIstanta") {
                        await me.aggiornaIstantaConFotoDelBox(String(diff.label), dopoAzione);
                    }
                    else if (azione === "usaServer") {
                        await me.ricollegaAllImmagineDelServer(diff, dopoAzione);
                    }
                    else if (azione === "ricollegaLinks") {
                        await me.ricollegaAllaCartellaLinks(diff, dopoAzione);
                    }
                    else if (azione === "noRender") {
                        await me.cambiaNoRenderDellAssenza(diff, true, dopoAzione);
                    }
                    else if (azione === "descrizioneServer") {
                        await me.applicaDescrizioneDaServer();
                        //Il pannello di modifica e' stato ricostruito con caselle nuove: in UXP i campi
                        //nativi stanno sopra a tutto, e con la finestra ancora aperta vanno messi a riposo
                        //subito, senza aspettare il giro (I20-1123).
                        CampiARiposo.giro();
                        if (typeof dopoAzione === "function") {
                            await dopoAzione();
                        }
                    }
                    else if (azione === "descrizioneBox") {
                        me.tieniDescrizioneDelBox();
                    }
                    else if (azione === "revisionaEMeta") {
                        me.tieniDescrizioneDelBox(true);
                    }
                    else if (azione === "impostaMetaDescrizione" || azione === "aggiornaMetaDescrizione" || azione === "usaMetaDescrizione") {
                        //TASK-22d7fad2: registrato il meta la scheda sotto si ridisegna: banner, bordi gialli
                        //e icone del server erano quelli di prima del meta, e restavano finche' non la
                        //si riapriva.
                        if (azione === "impostaMetaDescrizione") {
                            if (await me.impostaDescrizioneComeMeta()) {
                                await me.ridisegnaSchedaDopoIlMeta();
                            }
                        }
                        else if (azione === "aggiornaMetaDescrizione") {
                            if (await me.aggiornaMetaDescrizioneColBox()) {
                                await me.ridisegnaSchedaDopoIlMeta();
                            }
                        }
                        else {
                            //Con il meta il campo compilato e' il meta: e' quello che si riscrive nel box.
                            await me.applicaDescrizioneDaServer();
                            CampiARiposo.giro();
                        }
                        if (typeof dopoAzione === "function") {
                            await dopoAzione();
                        }
                    }
                    else if (azione === "testoServer") {
                        await me.applicaCampoDaServer(diff);
                        //Come per la descrizione: il pannello ricostruito non deve finire sopra la finestra.
                        CampiARiposo.giro();
                        if (typeof dopoAzione === "function") {
                            await dopoAzione();
                        }
                    }
                    else if (azione === "testoBox") {
                        me.tieniTestoDelBox(diff);
                    }
                    else if (azione === "impostaMetaTesto") {
                        //TASK-f2c5e6a8: come "Imposta come meta" della descrizione: registrato il meta la
                        //scheda sotto si ridisegna, e la finestra si rifa'.
                        if (await me.impostaTestoComeMeta(diff)) {
                            await me.ridisegnaSchedaDopoIlMeta();
                        }
                        if (typeof dopoAzione === "function") {
                            await dopoAzione();
                        }
                    }
                    else if (azione === "aggiornaMeta") {
                        await me.aggiornaMetaDelTesto(diff, dopoAzione);
                    }
                    else if (azione === "metaServer") {
                        await me.usaServerAlPostoDelMeta(diff, dopoAzione);
                    }
                    else {
                        await me.eseguiAzioneExtra(diff, azione, dopoAzione);
                    }
                }
                finally {
                    pulsante.prop("disabled", false);
                    me.fineAttesa(pulsante);
                }
            });
            barra.append(pulsante);

            //Usa l'immagine del server solo se c'e' ed e' identica: lo si verifica dopo aver
            //disegnato la riga, perche' leggere i file e' asincrono.
            if (azione === "usaServer") {
                me.fileDelServerIdentico(diff).then(function (percorso) {
                    if (percorso == null) {
                        pulsante.remove();
                    }
                });
            }
        });
        if (testata.length > 0) {
            barra.children().css("margin", "0");
        }
        (testata.length > 0 ? testata : riga).append(barra);
    },

    /* ---------- I20-1088: i meta dei testi del box da verificare ---------- */

    /// Le azioni sui meta dei testi, come le conosce il server (AzioneTestoDalBox).
    AZIONE_TESTO_DAL_BOX: { aggiorna: 1, rimuovi: 2, crea: 3 },

    /// La richiesta per il server da un meta da verificare: Aggiorna porta il contenuto che il
    /// server compone ora, che diventa il valore originale (la versione la mette il server);
    /// Rimuovi solo il campo. Null se la differenza non e' un meta.
    richiestaTestiDalBox(diff, azione) {
        if (diff == null || diff.tipo !== "metaDaVerificare" || diff.campo == null || String(diff.campo) === "") {
            return null;
        }
        const voce = { label: String(diff.campo), azione: azione };
        if (azione === this.AZIONE_TESTO_DAL_BOX.aggiorna) {
            voce.contenutoServer = diff.contenutoServerAttuale == null ? "" : String(diff.contenutoServerAttuale);
        }
        return { voci: [voce] };
    },

    /// Manda al server le modifiche ai meta dei testi del box aperto. Vero se le ha registrate.
    /// I20-1221: destinazione ({ codiceGruppo, idRec }), se c'e', e' un altro box (il Report Correggo),
    /// come per salvaExtraLavorazione.
    salvaTestiDalBox(richiesta, destinazione = null) {
        var me = this;
        return new Promise(function (resolve) {
            var schedaRef = me.schedeRefDati;
            if ((destinazione == null && (schedaRef == null || schedaRef.length < 1)) || richiesta == null) {
                resolve(false);
                return;
            }
            var formData = new FormData();
            formData.append("idLavorazione", idKitLavorazione);
            formData.append("CodiceGruppo", destinazione != null ? destinazione.codiceGruppo : schedaRef[0].recordInTracciato["Scatto.CodiceGruppo"]);
            formData.append("idRec", destinazione != null ? destinazione.idRec : me.idRecDelBoxAperto());
            formData.append("idLavRec", destinazione != null ? DnaBox.idLavRecDi(destinazione) : me.idLavRecDelBoxAperto());
            formData.append("richiesta", JSON.stringify(richiesta));

            var xhr = new XMLHttpRequestClient();
            xhr.onload = function (objResult, parsed) {
                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    }
                    catch (e) {
                        messaggioUtente("Code SRF-116 Meta del testo: risposta del server non leggibile: " + e, "error");
                        resolve(false);
                        return;
                    }
                }
                if (objResult == null || objResult.esito === false) {
                    messaggioUtente("Code SRF-117 Meta del testo: il server non ha registrato la modifica" + (objResult != null && objResult.error ? ": " + objResult.error : ""), "error");
                    resolve(false);
                    return;
                }
                resolve(true);
            };
            xhr.onerror = function () {
                resolve(false);
            };
            xhr.send("Menabo/modificaTestiDalBox/0", formData, "PUT");
        });
    },

    /// Dopo una modifica a un meta la scheda si riscarica: il meta si applica sul server, e il dato
    /// in memoria ha ancora lo stato di prima.
    /// TASK-22d7fad2: la scheda di modifica ridisegnata da capo dopo un meta della descrizione
    /// registrato dalla finestra delle differenze, con i dati gia' riscaricati. Le segnalazioni in
    /// memoria sono di prima del meta e si dimenticano; le caselle nuove vanno a riposo subito,
    /// perche' la finestra e' ancora aperta sopra (I20-1123).
    async ridisegnaSchedaDopoIlMeta() {
        this.dimenticaSegnalazioni();
        await this.selectSchedaRef(1);
        CampiARiposo.giro();
    },

    async riscaricaDopoIlMeta() {
        var schedaRef = this.schedeRefDati;
        var codice = schedaRef != null && schedaRef.length > 0 ? schedaRef[0].recordInTracciato["Scatto.CodiceGruppo"] : this.codiceDellaRefAperta();
        var ricaricata = await this.ricaricaDatiScheda(codice, this.idRecDelBoxAperto(), this.idLavRecDelBoxAperto());
        if (!ricaricata) {
            messaggioUtente("Code SRF-118 Meta registrato, ma la scheda non si e' riscaricata: riaprila per vedere il dato aggiornato", "warning", false, 6);
        }
        return ricaricata;
    },

    /// "Aggiorna meta": il meta resta e prende come valore originale il testo che il server compone
    /// ora, con la versione attuale del record. Il box non cambia, e il meta non si segnala piu'.
    async aggiornaMetaDelTesto(diff, dopoAzione) {
        var registrata = await this.salvaTestiDalBox(this.richiestaTestiDalBox(diff, this.AZIONE_TESTO_DAL_BOX.aggiorna));
        if (!registrata) {
            return false;
        }
        await this.riscaricaDopoIlMeta();
        messaggioUtente("Meta di " + diff.label + " aggiornato al testo del server di adesso", "success", false, 4);
        if (typeof dopoAzione === "function") {
            await dopoAzione();
        }
        return true;
    },

    /// "Usa quella del server": il meta si toglie e il campo del box riprende il testo del server,
    /// con i suoi stili. Prima la scheda si riscarica: solo dopo il dato ha il testo del server.
    async usaServerAlPostoDelMeta(diff, dopoAzione) {
        var registrata = await this.salvaTestiDalBox(this.richiestaTestiDalBox(diff, this.AZIONE_TESTO_DAL_BOX.rimuovi));
        if (!registrata) {
            return false;
        }
        var ricaricata = await this.riscaricaDopoIlMeta();
        if (ricaricata) {
            //I20-1090: la descrizione ha la sua strada, con i suoi stili.
            if (String(diff.label || "").toLowerCase() === "descrizione") {
                await this.applicaDescrizioneDaServer();
            }
            else {
                await this.applicaCampoDaServer({ label: diff.label, difference: "contenuto" });
            }
            //Come per "Scegli quella del server": il pannello ricostruito non deve finire sopra la finestra.
            CampiARiposo.giro();
        }
        if (typeof dopoAzione === "function") {
            await dopoAzione();
        }
        return true;
    },

    /* ---------- I20-1084: i tratti della descrizione ripetuti ---------- */

    /// Le descrizioni fondamentali con piu' tratti nei campi della scheda, come le vede il
    /// salvataggio. Vuoto se la scheda non ha ancora i suoi campi.
    trattiRipetutiNelPannello() {
        const controller = this.editRefFieldController;
        if (controller == null || typeof controller.trattiRipetutiDellaDescrizione !== "function") {
            return [];
        }
        return controller.trattiRipetutiDellaDescrizione();
    },

    /// Il perche' e il rimedio, per il messaggio del salvataggio e per la finestra.
    motivoTrattiRipetuti(ripetuti) {
        return "La descrizione del box ha piu' tratti dello stesso stile (" + InputEditController.nomiDeiTrattiRipetuti(ripetuti)
            + "): unisci i testi in un solo tratto per stile, oppure usa \"Usa quella del server\".";
    },

    /// "Scegli quella del box" spento: si vede, il suggerimento dice perche', e il clic mette
    /// l'avviso sotto la riga, nella finestra. Non e' disabled: in UXP un pulsante disabilitato non
    /// riceve il clic, e l'avviso non comparirebbe mai.
    spegniSceltaDelBox(pulsante, riga, ripetuti) {
        const motivo = this.motivoTrattiRipetuti(ripetuti);
        pulsante.css({ "opacity": "0.5", "cursor": "not-allowed" });
        pulsante.attr("data-spento", "1");
        Tooltip.impostaTooltip(pulsante[0], motivo);
        pulsante.on("click", function () {
            if (riga.find(".avvisoTrattiRipetuti").length > 0) {
                return;
            }
            const avviso = $('<div class="avvisoTrattiRipetuti"></div>').text(motivo);
            avviso.css({ "color": "#8a4b00", "background-color": "#fff4e0", "border": "1px solid #e0a040", "padding": "4px 6px", "margin-top": "4px", "font-size": "11px" });
            riga.append(avviso);
        });
    },

    /* ---------- I20-1075: la descrizione in mismatch ---------- */

    /// La differenza dice che il contenuto della descrizione del box non e' quello del server: e'
    /// la riga su cui si sceglie quale delle due e' giusta. Solo il contenuto: una differenza di
    /// paragrafo non si risolve salvando il testo del box. Solo il campo descrizione della
    /// referenza, quello che applicaDescrizioneDaServer riscrive.
    eDescrizioneInMismatch(diff) {
        if (diff == null || diff.difference !== "contenuto") {
            return false;
        }
        const campo = this.campoDescrizioneCompilatoDelPrimario(this.schedeRefDati);
        return campo != null && String(diff.label || "").toLowerCase() === String(campo.labelName || "").toLowerCase();
    },

    /// "Scegli quella del box": e' il Salva modifiche della scheda, con la descrizione mandata per
    /// intero (salvaConDescrizioneDelBox): il controllo di mismatch del pannello guarda le
    /// descrizioni una per una e non sempre vede la differenza che vede la preanalisi. Si scrive
    /// sulla variante che la scheda puo' modificare, come il Salva. La finestra si chiude con la
    /// sua X: il salvataggio ricarica la scheda, e con lei differenze e segnalino.
    /// I20-1090: con eImpostaNeiMeta e' "Revisiona e imposta nei meta": il testo del box si prende
    /// adesso, e il meta si registra solo a revisione salvata (salvaModifiche).
    tieniDescrizioneDelBox(eImpostaNeiMeta = false) {
        if (typeof this.salvaModificheDellaScheda !== "function") {
            messaggioUtente("Code SRF-108 Salvataggio della scheda non disponibile: la descrizione del box non e' stata salvata", "error", false, 5);
            return false;
        }
        this.salvaConDescrizioneDelBox = true;
        this.metaDescrizioneDaImpostare = eImpostaNeiMeta === true ? this.testoDescrizioneDelBoxPerMeta() : null;
        $("#popupCloseButton").trigger("click");
        //I20-1077: una volta sola, come il pulsante Salva modifiche.
        this.salvaModificheDellaScheda();
        return true;
    },

    /* ---------- I20-1077: gli altri campi di testo in mismatch ---------- */

    /// Il campo compilato di una differenza di contenuto su un campo di testo che non e' la
    /// descrizione (quella ha le sue azioni, I20-1075), o null. La preanalisi scrive la label senza
    /// la parte dopo il "$" o, per i campi a stili di carattere, il labelName intero: vanno bene
    /// tutte e due.
    campoTestoInMismatch(diff) {
        if (diff == null || diff.difference !== "contenuto" || this.eDescrizioneInMismatch(diff)) {
            return null;
        }
        const rec = this.recordPrimarioDellaScheda();
        const campi = rec != null && Array.isArray(rec.compiledFields) ? rec.compiledFields : [];
        const cercata = String(diff.label || "").toLowerCase();
        if (cercata === "" || cercata === "descrizione") {
            return null;
        }
        const senzaChiave = (label) => typeof Utility !== "undefined" && Utility != null && typeof Utility.parseLabel === "function"
            ? Utility.parseLabel(label)
            : String(label).split("$")[0];
        return campi.find(c => c != null && c.labelName != null
            && (String(c.labelName).toLowerCase() === cercata || String(senzaChiave(c.labelName)).toLowerCase() === cercata)) || null;
    },

    /// Il testo del box nella forma del campo compilato, come lo confronta la preanalisi: per un
    /// campo con stile di paragrafo il testo semplice, con gli a capo come <br>; per un campo a
    /// stili di carattere la stringa con i tag degli stili.
    testoDalBoxPerIlServer(campoCompilato, testoSemplice, testoConTag) {
        if (campoCompilato != null && campoCompilato.paragraphName && campoCompilato.paragraphName !== "") {
            return String(testoSemplice == null ? "" : testoSemplice).replace(/\r\n|\r|\n/g, "<br>");
        }
        return String(testoConTag == null ? "" : testoConTag);
    },

    /// "Scegli quella del server": il campo del box riprende il contenuto del server, con i suoi stili,
    /// come fa applicaDescrizioneDaServer per la descrizione.
    async applicaCampoDaServer(diff) {
        try {
            const campoCompilato = this.campoTestoInMismatch(diff);
            const box = this.refSelected != null ? this.refSelected.item : null;
            if (campoCompilato == null || box == null || !box.isValid) {
                messaggioUtente("Code SRF-109 Il campo non si e' potuto riscrivere: box o dato non trovati", "error", false, 4);
                return;
            }
            const campo = Utility.getFieldByLabel(Utility.parseLabel(campoCompilato.labelName), box);
            if (campo == null) {
                messaggioUtente("Code SRF-109 Il box non ha il campo " + campoCompilato.labelName, "warning", false, 4);
                return;
            }
            TestoTag.applicaTagStringToInndTextFrame(campo, campoCompilato.content, box.geometricBounds);
            //L4: la TTG-01 del campo esce dal bollino se gli stili ora ci sono.
            this.togliStiliMancantiRisolti(box, [campo]);
            messaggioUtente("Campo " + campoCompilato.labelName + " allineato al dato del server", "success", false, 3);
            //La schermata di edit e la preanalisi leggono il box: si rifanno, come dopo la descrizione.
            this.dimenticaSegnalazioni();
            await this.selectSchedaRef(1);
            //IST-664: come dopo la descrizione del server.
            await this.avvisaReportDeiBoxRifatti([this.refSelected != null ? this.refSelected.item : box], "scheda");
        }
        catch (error) {
            console.error(error);
            messaggioUtente("Code SRF-110 Errore riscrivendo il campo dal server: " + error.message, "error", false, 5);
        }
    },

    /// "Scegli quella del box": come per la descrizione e' il Salva modifiche della scheda; in piu'
    /// porta il testo del campo letto dal box (testiDalBoxDaSalvare), che il server registra nella
    /// lavorazione e rimette nel campo compilato. I20-1088: finche' il meta esiste; se il server poi
    /// compone altro (contenutoServer) o la lista si ricarica, il meta si segnala da verificare.
    /// La finestra si chiude: il salvataggio ricarica la scheda.
    tieniTestoDelBox(diff) {
        //TASK-f2c5e6a8: un derivato non si revisiona: il testo del box diventa il suo meta, senza Salva.
        if (this.idLavRecDelBoxAperto() > 0) {
            const me = this;
            this.impostaTestoComeMeta(diff).then(function (registrato) {
                return registrato ? me.ridisegnaSchedaDopoIlMeta() : null;
            }).catch(function (e) {
                console.error("Code SRF-169 Meta del testo del derivato:", e);
            });
            return true;
        }
        const campoCompilato = this.campoTestoInMismatch(diff);
        const box = this.refSelected != null ? this.refSelected.item : null;
        const campo = campoCompilato != null && box != null ? Utility.getFieldByLabel(Utility.parseLabel(campoCompilato.labelName), box) : null;
        if (typeof this.salvaModificheDellaScheda !== "function" || campo == null) {
            messaggioUtente("Code SRF-108 Salvataggio della scheda non disponibile: il testo del box non e' stato salvato", "error", false, 5);
            return false;
        }
        this.testiDalBoxDaSalvare = [{
            label: campoCompilato.labelName,
            contenuto: this.testoDalBoxPerIlServer(campoCompilato, campo.contents, TestoTag.componiStringTagFromInndTextFrame(campo)),
            contenutoServer: campoCompilato.content
        }];
        $("#popupCloseButton").trigger("click");
        //Una volta sola, come il pulsante Salva modifiche.
        this.salvaModificheDellaScheda();
        return true;
    },

    /// TASK-f2c5e6a8: "Imposta come meta" su un campo di testo di un derivato: il testo del box (come
    /// lo manderebbe "Scegli quella del box") diventa il meta del campo per questo derivato, con
    /// valore originale il testo che il server compone ora. Nessuna revisione: il dato della
    /// referenza, il box e il box originale non cambiano. Vero se il server l'ha registrato; la
    /// scheda allora e' gia' riscaricata.
    async impostaTestoComeMeta(diff) {
        const campoCompilato = this.campoTestoInMismatch(diff);
        const box = this.refSelected != null ? this.refSelected.item : null;
        const campo = campoCompilato != null && box != null ? Utility.getFieldByLabel(Utility.parseLabel(campoCompilato.labelName), box) : null;
        if (campo == null) {
            messaggioUtente("Code SRF-169 Testo del box o del server non trovato: il meta non e' stato impostato", "error", false, 5);
            return false;
        }
        const registrato = await this.salvaTestiDalBox({ voci: [{
            label: campoCompilato.labelName,
            azione: this.AZIONE_TESTO_DAL_BOX.crea,
            contenuto: this.testoDalBoxPerIlServer(campoCompilato, campo.contents, TestoTag.componiStringTagFromInndTextFrame(campo)),
            contenutoServer: String(campoCompilato.content == null ? "" : campoCompilato.content)
        }] });
        if (!registrato) {
            return false;
        }
        await this.riscaricaDopoIlMeta();
        messaggioUtente("Testo di " + campoCompilato.labelName + " impostato come meta del derivato", "success", false, 4);
        return true;
    },

    /* ---------- I20-1073: gli elementi assenti risolti con noRender ---------- */

    /// Il record primario della scheda aperta: da li' si leggono la lista noRender e i membri del
    /// gruppo, come fa la preanalisi.
    recordPrimarioDellaScheda() {
        var primario = (this.schedeRefDati || []).find(f => f != null && f.recordInTracciato != null && f.recordInTracciato.StatoSelezione == 1);
        return primario != null ? primario.recordInTracciato : null;
    },

    /// L'elemento noRender di un'assenza della preanalisi, o null se non si riconosce.
    elementoNoRenderDellAssenza(diff) {
        var rec = this.recordPrimarioDellaScheda();
        return NoRenderElementi.elementoDaAssenza(diff, rec != null ? rec.membriGruppoFoto : null);
    },

    /// Mette in noRender, o ne toglie, l'elemento di un'assenza: la lista noRender del box con
    /// quell'elemento in piu' o in meno va al server; se la registra, i record della scheda si
    /// allineano e la finestra si rifa' (dopoAzione). E' lo stesso dato che cambia la schermata
    /// noRender. Torna true se e' andata.
    async cambiaNoRenderDellAssenza(diff, inNoRender, dopoAzione) {
        var elemento = this.elementoNoRenderDellAssenza(diff);
        var rec = this.recordPrimarioDellaScheda();
        if (elemento == null || rec == null) {
            messaggioUtente("Code SRF-106 noRender: elemento non riconosciuto" + (diff != null && diff.label ? ": " + diff.label : ""), "error");
            return false;
        }
        var elementi = inNoRender
            ? NoRenderElementi.conElemento(rec.noRenderElementi, elemento)
            : NoRenderElementi.senzaElemento(rec.noRenderElementi, elemento);
        if (!(await this.inviaNoRender(elementi))) {
            return false;
        }
        this.aggiornaNoRenderNeiRecord(elementi);
        messaggioUtente("noRender: " + elemento.nome + (inNoRender ? " messo in noRender" : " tolto dal noRender"), "success", false, 5);
        if (typeof dopoAzione === "function") {
            await dopoAzione();
        }
        return true;
    },

    /// I20-1075: i pulsanti della finestra, piccoli e chiari: prima erano pillole scure grandi quanto
    /// le scritte, e la finestra sembrava un pannello di comandi.
    pulsanteFinestra(etichetta, suggerimento) {
        const pulsante = $('<button></button>').text(etichetta);
        pulsante.css({
            "font-size": "11px",
            "padding": "2px 8px",
            "flex": "0 0 auto",
            "background-color": "#ffffff",
            "color": "#2c2c2c",
            "border": "1px solid #9a9a9a",
            "border-radius": "3px",
            "cursor": "pointer"
        });
        Tooltip.impostaTooltip(pulsante[0], suggerimento);
        return pulsante;
    },

    /// I20-1056, lotto 4: la sezione delle segnalazioni di impaginazione del bollino del box, con
    /// "Risolvi" e "Risolvi tutte" come nella schermata delle segnalazioni (la stessa resa). Dopo
    /// ogni risoluzione si rilegge il bollino, si ridisegna, e si aggiornano il segnalino e
    /// l'icona del menabo'.
    riempiSezioneBollino(sezione, elenco, intestazione) {
        sezione.empty();
        const voci = this.vociBollinoInMemoria();
        if (voci.length === 0 || typeof SchermataSegnalazioni === "undefined") {
            sezione.css("display", "none");
            return;
        }
        sezione.css("display", "block");

        //I20-1075: richiudibile, come quella delle risolte.
        const corpo = this.sezioneRichiudibile(sezione, "impaginazione", "Segnalazioni di impaginazione", voci.length);

        const me = this;
        const box = this.refSelected != null ? this.refSelected.item : null;
        //I20-1138: "Risolvi" passa il box com'e' dopo: se il bollino l'ha rigruppato, quello di prima
        //non c'e' piu', e le voci si rileggono dal nuovo.
        corpo.append(SchermataSegnalazioni.elencoVociDelBox(box, voci, function (dopo) {
            const attuale = dopo != null && dopo.isValid ? dopo : box;
            //Anche col box non selezionato (scheda aperta dal report) la scheda segue il gruppo nuovo.
            if (attuale !== box && me.refSelected != null && me.refSelected.item === box) {
                me.refSelected.item = attuale;
            }
            me.leggiVociBollino(attuale);
            me.riempiElencoSegnalazioni(elenco, intestazione, me.segnalazioniInMemoria() || [], me.vociBollinoInMemoria(), me.dopoAzioneFinestra);
            me.riempiSezioneBollino(sezione, elenco, intestazione);
            me.aggiornaPulsanteSegnalazioni();
            try {
                SchermataSegnalazioni.controllaPagine([attuale.parentPage.name]);
            }
            catch (e) {
                //l'icona si riallinea al prossimo controllo
            }
        }));
    },

    /// Le caselle dell'intestazione: scelte, non azioni. Si leggono quando il popup si chiude,
    /// e fino ad allora non succede niente.
    ///
    /// La seconda compare solo quando la prima e' spuntata: estendere a tutte una cosa che non
    /// si sta facendo nemmeno qui non vuol dire niente, e tenerla sempre in vista costringeva a
    /// leggere due righe per capirne una.
    caselleSilenziamento(codice) {
        const stato = this.statoCaselleSilenziamento(codice);
        const riquadro = $('<div style="display: flex; flex-direction: column; gap: 3px;"></div>');

        const crea = (id, etichetta, spuntata) => {
            const riga = $('<div style="display: flex; align-items: center; gap: 5px;"></div>');
            const casella = $('<input type="checkbox" id="' + id + '">');
            const testo = $('<label for="' + id + '" style="font-size: 11px; color: #2c2c2c; cursor: pointer;"></label>');

            casella.prop("checked", spuntata === true);
            testo.text(etichetta);
            riga.append(casella).append(testo);
            riquadro.append(riga);

            return { riga: riga, casella: casella };
        };

        const questa = crea("segnalazioniSilenziaQuesta", "Non mostrare piu' questo avviso", stato.questa);
        const tutte = crea("segnalazioniSilenziaTutte", "Applica a tutte le segnalazioni", stato.tutte);

        const mostraSeconda = () => {
            const accesa = questa.casella.prop("checked") === true;
            tutte.riga.css("display", accesa ? "flex" : "none");

            //Sparendo non deve lasciarsi dietro una scelta che non si vede piu'.
            if (!accesa) {
                tutte.casella.prop("checked", false);
            }
        };

        questa.casella.on("change", mostraSeconda);
        mostraSeconda();

        return riquadro;
    },

    /// Il lampo: il contenuto sparisce e torna. Il modal e' gia' su fondo bianco, quindi basta
    /// portare a zero l'opacita' e non serve sovrapporre nulla.
    ///
    /// Dura sempre la stessa frazione, non quanto il lavoro: legato alla durata vera, su un box
    /// svelto non si vedrebbe e su uno lento sembrerebbe bloccato. Serve a dire "ho fatto
    /// qualcosa" quando le segnalazioni restano le stesse e nulla cambia a schermo.
    lampeggiaContenuto(contenuto) {
        const DURATA = 250;

        try {
            contenuto.css("opacity", "0");
            setTimeout(function () {
                contenuto.css("opacity", "1");
            }, DURATA);
        }
        catch (e) {
            console.error("Code SRF-98 Lampeggio del contenuto non riuscito: " + e);
            contenuto.css("opacity", "1");
        }
    },

    /// La finestra delle segnalazioni. Si apre da sola all'apertura della scheda quando c'e'
    /// qualcosa da dire e la referenza non e' stata silenziata, e si riapre a mano dal
    /// segnalino nel titolo. Alla chiusura si leggono le caselle e il segnalino si riallinea a
    /// quello che resta.
    async mostraModalSegnalazioni() {
        try {
            const me = this;
            const codice = this.codiceDellaRefAperta();

            //I20-1073: le sezioni non hanno un'altezza e uno scorrimento loro: scorre solo la finestra,
            //con una barra sola (con le due, una dentro l'altra, l'operatore non ci si ritrovava).
            //I20-1075: in cima una riga di riepilogo con l'Aggiorna, sotto i riquadri da risolvere, poi
            //la sezione richiudibile delle segnalazioni di impaginazione. I20-1089: le risolte sono
            //uscite, sono meta del box.
            const contenuto = $(`
                <div style="width: 100%; display: flex; flex-direction: column; gap: 8px; font-family: Arial, sans-serif; color: #2c2c2c;">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <div id="segnalazioniIntestazione" style="flex: 1 1 auto; display: flex; align-items: center; min-width: 0;"></div>
                        <div id="segnalazioniAzioni" style="flex: 0 0 auto;"></div>
                    </div>

                    <div style="display: flex; align-items: center; gap: 6px; font-size: 11px; color: #767676;">
                        <span>Per correggere i dati nel box usa il pulsante</span>
                        <img src="images/reimpaginaFix.png" alt="Correggi" style="width: 14px; height: 14px; object-fit: contain; vertical-align: middle;" />
                    </div>

                    <div id="segnalazioniElenco" style="width: 100%; display: flex; flex-direction: column; gap: 8px; box-sizing: border-box;"></div>

                    <div id="segnalazioniBollinoScheda" style="width: 100%; box-sizing: border-box; display: none;"></div>
                </div>
            `);

            const intestazione = contenuto.find("#segnalazioniIntestazione");
            const elenco = contenuto.find("#segnalazioniElenco");
            const azioni = contenuto.find("#segnalazioniAzioni");
            const sezioneBollino = contenuto.find("#segnalazioniBollinoScheda");
            //I20-1075: ogni apertura riparte dalle sezioni aperte o chiuse secondo quello che c'e'.
            this.sezioniFinestra = {};

            //I20-1070: dopo una decisione sulle foto extra la preanalisi si rifa' e tutto si
            //ridisegna. E' lo stesso lavoro del pulsante Aggiorna, che da qui in poi lo chiama.
            const rifaiAnalisi = async function () {
                const box = me.refSelected != null ? me.refSelected.item : null;
                me.memorizzaSegnalazioni(await me.differenzeDatiNelBox(box, me.schedeRefDati));
                me.leggiVociBollino(box);
                me.riempiElencoSegnalazioni(elenco, intestazione, me.segnalazioniInMemoria(), me.vociBollinoInMemoria(), rifaiAnalisi);
                me.riempiSezioneBollino(sezioneBollino, elenco, intestazione);
            };
            //Chi ridisegna l'elenco da fuori (la sezione del bollino) passa le stesse azioni.
            this.dopoAzioneFinestra = rifaiAnalisi;

            this.riempiElencoSegnalazioni(elenco, intestazione, this.segnalazioniInMemoria() || [], this.vociBollinoInMemoria(), rifaiAnalisi);
            this.riempiSezioneBollino(sezioneBollino, elenco, intestazione);

            //Rifa' la pre analisi adesso: e' il modo per vedere l'effetto delle correzioni senza
            //chiudere e riaprire la scheda. Icona, non scritta: sta sulla riga dello stato.
            const aggiorna = $('<img src="images/refresh.png" alt="Aggiorna">');
            aggiorna.css({
                //I20-1075: sulla riga del riepilogo, alta quanto lei.
                "height": "18px",
                "padding": "3px",
                "box-sizing": "content-box",
                "border": "1px solid #d0d0d0",
                "border-radius": "4px",
                "cursor": "pointer",
                "display": "inline-block"
            });
            Tooltip.impostaTooltip(aggiorna[0], "Rifai il controllo e aggiorna l'elenco");

            aggiorna.on("click", async function () {
                try {
                    me.lampeggiaContenuto(contenuto);
                    await rifaiAnalisi();
                }
                catch (err) {
                    console.error("Code SRF-96 Aggiornamento delle segnalazioni non riuscito: " + err);
                    messaggioUtente("Code SRF-96 Non e' stato possibile aggiornare le segnalazioni", "error", false, 4);
                    contenuto.css("opacity", "1");
                }
            });
            azioni.append(aggiorna);

            const caselle = this.caselleSilenziamento(codice);

            //Alla chiusura si leggono le scelte dichiarate e il segnalino nel titolo si rifa' i
            //conti: se l'Aggiorna ha trovato tutto risolto, sparisce.
            Modali.popup("Differenze rilevate", contenuto, "lg", function () {
                //Le caselle si leggono dal riquadro che si e' tenuto, non dal documento: quando
                //questo callback parte il popup e' gia' stato rimosso, e un selettore globale
                //non troverebbe piu' niente. Il sottoalbero staccato conserva lo stato.
                me.applicaScelteSilenziamento(
                    codice,
                    caselle.find("#segnalazioniSilenziaQuesta").prop("checked") === true,
                    caselle.find("#segnalazioniSilenziaTutte").prop("checked") === true);

                me.aggiornaPulsanteSegnalazioni();
            }, caselle);
        }
        catch (e) {
            console.error("Code SRF-97 Finestra delle segnalazioni non aperta: " + e);
        }
    },

    /*
     * Le differenze fra i dati della scheda e quello che c'e' nel box, con la stessa pre
     * analisi che gira all'apertura della schermata di edit.
     */
    /// I20-1073: le assenze gia' risolte con noRender, che la preanalisi restituisce a parte, restano
    /// in memoria per la finestra e il segnalino (risolteNoRenderInMemoria).
    async differenzeDatiNelBox(box, recordsScheda) {
        this.risolteNoRenderDelBox = [];
        try {
            if (box == null || !box.isValid) {
                return [];
            }

            var primario = (recordsScheda || []).find(f => f != null && f.recordInTracciato != null && f.recordInTracciato.StatoSelezione == 1);
            if (primario == null) {
                return [];
            }

            var rec = primario.recordInTracciato;
            //Le secondarie e la foto della referenza, una volta ciascuna: la primaria sta anche
            //dentro membriGruppoFoto, e prenderla da tutti e due i posti doppiava le sue segnalazioni.
            var listaFoto = confronti.fotoDelDatoDaConfrontare(rec);

            var preAnalisi = await confronti.confrontoBoxCompiledFieldPreAnalisi(
                box,
                rec.compiledFields,
                rec.deletedFields,
                listaFoto,
                FotoExtraGruppo.fotoExtraDelBox(primario.sottogruppo || rec),
                rec["Foto.ExtraAuto"],
                true,
                NoRenderElementi.elencoPerSegnalazioni(rec.noRenderElementi, rec.membriGruppoFoto),
                rec
            );

            this.risolteNoRenderDelBox = preAnalisi != null && Array.isArray(preAnalisi.risolteNoRender) ? preAnalisi.risolteNoRender : [];
            var differenze = preAnalisi != null && preAnalisi.differenze != null ? preAnalisi.differenze : [];
            //I20-1088: i meta dei testi da verificare sono differenze da risolvere come le altre.
            return differenze.concat(confronti.differenzeDeiMeta(rec));
        }
        catch (e) {
            console.error("Code SRF-48 Confronto dei dati del box non riuscito: " + e);
            return [];
        }
    },

    /*
     * Allinea il box alla scheda appena riscaricata. Ritorna l'esito applicato, cosi' il
     * chiamante sa se il box e' stato rifatto e deve fermarsi.
     *
     * I20-1301: dopoSalvaDescrizione, solo dal Salva modifiche della scheda, e' { differenzePrecedenti }:
     * le differenze del box prima del salvataggio. Senza (Foto P/S) si chiede per ogni differenza, come prima.
     */
    async allineaBoxDopoSalvataggioPS(box, codiceBoxPrecedente, dopoSalvaDescrizione = null) {
        let me = this;
        var esiti = me.ESITI_ALLINEAMENTO_BOX;

        var codiceBoxNuovo = me.codiceBoxDellaScheda(me.schedeRefDati);
        var differenze = [];
        //L3: il box resta com'e' solo con esito nessuno, e allora l'elenco della scheda deve mostrare le
        //differenze appena calcolate sul dato nuovo, tutte e non solo quelle da chiedere.
        var differenzeDelBox = [];

        //Se cambia il tipo di box si reimpagina comunque: confrontare i campi di un box che
        //sta per essere rifatto sarebbe tempo speso per niente.
        if (codiceBoxPrecedente == codiceBoxNuovo) {
            differenze = await me.differenzeDatiNelBox(box, me.schedeRefDati);
            differenzeDelBox = differenze;
            if (dopoSalvaDescrizione != null) {
                differenze = me.differenzeDaChiedereDopoSalvaDescrizione(differenze, dopoSalvaDescrizione.differenzePrecedenti);
            }
        }

        var esito = me.esitoAllineamentoBox(codiceBoxPrecedente, codiceBoxNuovo, differenze);

        if (esito === esiti.reimpagina) {
            messaggioUtente("Il tipo di box e' cambiato (" + codiceBoxPrecedente + " -> " + codiceBoxNuovo + "): il box viene reimpaginato.", "warning", false, 10);
            await me.applicaReimpaginazione();
            return esito;
        }

        if (esito === esiti.proponiAggiornamento) {
            var aggiorna = await Modali.confirm("I dati del box non sono piu' allineati alla scheda. Aggiorno il box?");
            if (aggiorna) {
                await me.applicaReimpaginazione();
                return esito;
            }
        }

        if (codiceBoxPrecedente == codiceBoxNuovo) {
            me.memorizzaSegnalazioni(differenzeDelBox);
        }
        return esiti.nessuno;
    },

    /*
     * I20-1140: dopo il Salva modifiche della scheda, lo stesso controllo del salvataggio di primarie e
     * secondarie: si riscarica la scheda e si allinea il box (allineaBoxDopoSalvataggioPS). Vero se il
     * box e' stato rifatto, e chi chiama si ferma. Se la scheda non si riscarica, o qualcosa va storto,
     * falso: si prosegue come prima del controllo, senza toccare il box.
     * I20-1301: differenzePrecedenti sono le differenze del box prima del salvataggio (null se non note).
     */
    async allineaBoxDopoSalvataggioScheda(box, codiceBoxPrecedente, codiceGruppo, idRec, differenzePrecedenti = null) {
        let me = this;
        try {
            showLoading("Aggiornamento della scheda in corso...");
            var schedaRicaricata = false;
            try {
                schedaRicaricata = await me.ricaricaDatiScheda(codiceGruppo, idRec, me.idLavRecDelBoxAperto());
            }
            finally {
                hideLoading();
            }
            if (!schedaRicaricata) {
                return false;
            }

            var esito = await me.allineaBoxDopoSalvataggioPS(box, codiceBoxPrecedente, { differenzePrecedenti: differenzePrecedenti });
            return esito !== me.ESITI_ALLINEAMENTO_BOX.nessuno;
        }
        catch (e) {
            console.error("Code SRF-132 Box non confrontato con la scheda dopo il salvataggio: " + e);
            return false;
        }
    },

    cartellaDiPercorso(percorso) {
        if (typeof percorso !== "string") {
            return null;
        }

        var taglio = Math.max(percorso.lastIndexOf("/"), percorso.lastIndexOf("\\"));
        if (taglio <= 0) {
            return null;
        }

        return percorso.substring(0, taglio);
    },

    CambiaStrutturaDato(box) {
        let me = this;
        var schedaRef = this.schedeRefDati;
        //me.resetRefInterface();

        //troviamo il primario in schedaRef
        var primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
        if (primario == null) {
            messaggioUtente("Code SRF-61 Nessun elemento primario trovato", "error");
            return;
        }

        showLoading("Preparazione interfaccia");

        let codiceGruppo = primario.recordInTracciato["Scatto.CodiceGruppo"];

        //Setto la tendina con i codici della ref
        //<sp-menu-item selected value="0">Seleziona </sp-menu-item>
        // let menuCodici = $("#cmbCodiceCambioStrutturale").find("sp-menu");
        // menuCodici.empty();
        let menuCodici = $("#cmbCodiceCambioStrutturale").find("sp-menu");
        this.resetCambioStrutturale();

        let codici = codiceGruppo.split(',');

        menuCodici.append("<sp-menu-item value=\"" + codiceGruppo + "\" selected>" + codiceGruppo + "</sp-menu-item>");

        if (codici.length > 1) {

            for (var i = 0; i < codici.length; i++) {
                menuCodici.append("<sp-menu-item value=\"" + codici[i] + "\">" + codici[i] + "</sp-menu-item>");
            }
        }

        if (this.addestramentoCampi == null) {
            //Caricamento dei campi di addestramento
            var xhr = new XMLHttpRequestClient();

            xhr.onload = async (objResult, parsed) => {
                try {
                    if (!parsed) {
                        try {
                            objResult = JSON.parse(objResult);
                        } catch (e) {
                            messaggioUtente("Code SRF-62 Errore durante il parsing della risposta: " + e, "error");
                            return;
                        }
                    }

                    me.addestramentoCampi = objResult.schemaCampiExcels;

                    hideLoading();

                } catch (e) {
                    // Gestione dell'errore e chiamata alla callback con l'errore
                    if (callback) {
                        callback(e, null);
                    }

                    hideLoading();
                }
            };

            xhr.onerror = function (e) {
                // Gestione degli errori di rete e chiamata alla callback con l'errore
                if (callback) {
                    callback(e, null);
                }

                hideLoading();
            };


            xhr.send("Tracciati/getAddestramentoByIdRecordLavorazione/" + this.idRecordLavorazione, null, "GET");
        }
        else {
            hideLoading();
        }

        //Aggiungo pulsante
        if (this.salvaCambioStrutturaleButton == null) {
            this.salvaCambioStrutturaleButton = $('<sp-action-button id="salvaButtonCambioStrutturale" style="color:lightgreen; margin-right:10px;">Salva modifiche</sp-action-button>');
            this.salvaCambioStrutturaleButton.on('click', function () {
                me.salvaCambioStrutturale();
            });
            $("#pulsantiExtra").append(this.salvaCambioStrutturaleButton);
        }
        else {
            this.salvaCambioStrutturaleButton.css("display", "block");
        }

    },
    aggiungiSetDiCambioStrutturale() {
        let me = this;

        let codiceCoinvolto = $("#cmbCodiceCambioStrutturale").val();
        let containerSets = $("#CambioStrutturale");

        let progSetter = containerSets.find(".setterCambioStrtturale").length + 1;

        let containerDivTemplate = "<div style=\"border: 2px solid white;padding: 5px;border-radius: 2%;margin-bottom:10px;\"></div>"

        let newSetRegole = $(containerDivTemplate);
        newSetRegole.attr("class", "setterCambioStrtturale");
        newSetRegole.attr("codice", codiceCoinvolto);
        newSetRegole.attr("id", "setter" + progSetter);
        newSetRegole.append("<h3 style=\"color:white;text-overflow: ellipsis;overflow: hidden;width: 550px;white-space: nowrap;\">" + codiceCoinvolto + "</h3>");

        //Aggiungo record di settaggio campo
        let row = this.aggiungiRigaKeyValCambioStrutturale(newSetRegole);
        // let campiSettaggioCmb=$("<div style=\"width:100%; display:flex;\"><div style=\"width:50%;display:flex;\"><sp-picker id=\"provaID\"><sp-menu slot=\"options\"></sp-menu></sp-picker></div><div style=\"width:45%;display:flex;\"><sp-textfield style=\"width: 45%\"; color: white;\"></sp-textfield></div></div>");
        // let menu = campiSettaggioCmb.find("sp-menu");

        // menu.append("<sp-menu-item value=\"0\" selected>Seleziona chiave</sp-menu-item>");

        // for (var i = 0; i < this.addestramentoCampi.length; i++) {
        //     let itemAddestr = this.addestramentoCampi[i]; 
        //     if (itemAddestr.nomeColonna!=null)
        //     {
        //         menu.append("<sp-menu-item value=\""+itemAddestr.nomeColonna+"\">"+itemAddestr.nomeColonna+"</sp-menu-item>");
        //     }
        // }
        newSetRegole.append(row);

        // campiSettaggioCmb.find("sp-picker").on("change",function(){
        //     schedaRef.leggiCampoAddestramentoDellaRef($(this));
        // });

        let bAddKeyVal = $("<sp-action-button style=\"color:lightgreen;margin-top:10px;\">Aggiungi chiave/valore</sp-action-button>");
        newSetRegole.append(bAddKeyVal);
        bAddKeyVal.on("click", function () {

            let row = me.aggiungiRigaKeyValCambioStrutturale(newSetRegole);
            row.insertBefore($(this));
        });

        containerSets.prepend(newSetRegole);

    },
    aggiungiRigaKeyValCambioStrutturale(container) {
        //Aggiungo record di settaggio campo
        let campiSettaggioCmb = $("<div class=\"keyValPair\" style=\"width:100%; display:flex;\"><div style=\"width:50%;display:flex;\"><sp-picker id=\"provaID\"><sp-menu slot=\"options\"></sp-menu></sp-picker></div><div style=\"width:45%;display:flex;\"><input type=\"text\" style=\"width: 45%; color: white;\"></input></div></div>");
        let menu = campiSettaggioCmb.find("sp-menu");

        menu.append("<sp-menu-item value=\"0\" selected>Seleziona chiave</sp-menu-item>");

        for (var i = 0; i < this.addestramentoCampi.length; i++) {
            let itemAddestr = this.addestramentoCampi[i];
            if (itemAddestr.nomeColonna != null) {
                menu.append("<sp-menu-item value=\"" + itemAddestr.nomeColonna + "\">" + itemAddestr.nomeColonna + "</sp-menu-item>");
            }
        }

        //container.append(campiSettaggioCmb);

        campiSettaggioCmb.find("sp-picker").on("change", function () {
            schedaRef.leggiCampoAddestramentoDellaRef($(this));
        });

        return campiSettaggioCmb;
    },
    onScrollingSetterCambioStrtturale() {
        //Metto invisibili tutti i sp-textfield che superano un certo livello
        let currScroll = $("#Tab13").scrollTop() + 5;

        //console.log("SCROLL -> " + currScroll);

        let containerSets = $("#CambioStrutturale");
        let offsetCalc = 0;
        containerSets.find(".setterCambioStrtturale").each(function () {
            //Check Y
            //let top = $(this).offset().top;
            let myOffset = $(this)[0].offsetTop;

            if (myOffset - currScroll < 0) {
                //Togliere input text
                $(this).find("input").css("display", "none");
            }
            else {
                //Mettere input text
                $(this).find("input").css("display", "block");
            }
        });

    },
    salvaCambioStrutturale() {
        let me = this;

        let containerSets = $("#CambioStrutturale");
        //Raccolgo le info e mando il dato a Istanta 

        //troviamo il primario in schedaRef
        let primario = this.schedeRefDati.find(f => f.recordInTracciato.StatoSelezione == 1);

        showLoading("Salvataggio in corso...");

        let codiceGruppo = primario.recordInTracciato["Scatto.CodiceGruppo"];
        let idRec = getIdRecFromItemRef(primario.recordInTracciato);
        let cambioMetaRequest = { codiceGruppo: codiceGruppo, azioni: [] };

        containerSets.find(".setterCambioStrtturale").each(function () {
            let codice = $(this).attr("codice");

            let azione = cambioMetaRequest.azioni.find(f => f.codice == codice);

            if (azione == null) {
                let isGruppo = codice.split(',').length > 1;
                azione = { codice: (!isGruppo ? codice : null), codiceSottoGruppo: null, attributi: [] };
                cambioMetaRequest.azioni.push(azione);
            }

            let container = $(this);
            let obj = {
                codice: codice,
                campi: []
            };

            container.find(".keyValPair").each(function () {
                let key = $(this).find("sp-picker").val();
                let val = $(this).find("input").val();

                azione.attributi.push({ key: key, val: val });
            });

        });

        console.log(cambioMetaRequest);

        let params = "codiceGruppo=" + encodeURIComponent(cambioMetaRequest.codiceGruppo);
        params += "&idRec=" + encodeURIComponent(idRec);
        //TASK-22d7fad2: da un box derivato Istanta rifiuta il cambio, che e' del box originale.
        params += "&idLavRec=" + encodeURIComponent(me.idLavRecDelBoxAperto());
        for (let a = 0; a < cambioMetaRequest.azioni.length; a++) {
            let azione = cambioMetaRequest.azioni[a];
            let kAz = "azioni[" + a + "]";
            if (azione.codice != null) {
                params += "&" + kAz + ".codice=" + encodeURIComponent(azione.codice);
            }

            for (let attr = 0; attr < azione.attributi.length; attr++) {
                let attributo = azione.attributi[attr];
                let kAttr = kAz + ".attributi";//["+attr+"]";
                //params += "&"+kAttr+".Key=" + encodeURIComponent(attributo.key);
                //params += "&"+kAttr+".Value=" + encodeURIComponent(attributo.val);
                params += "&" + kAttr + "." + attributo.key + "=" + encodeURIComponent(attributo.val);
            }

        }

        console.log(params);
        indesignEvents.setBusy(true);

        this.salvaCambioStrutturaleDo(params);
    },

    /// TASK-ca393f2c: false, con il messaggio all'operatore, se la lista scaricata non e' allineata ai record.
    listaAllineataOAvviso(records) {
        try {
            pluginMiddleware.verificaListaAllineata(records);
            return true;
        }
        catch (e) {
            messaggioUtente(e.message, "error");
            return false;
        }
    },

    /// I20-1278: saltaConfronto (il parametro "confronto" a false) lascia in pagina il box rifatto
    /// com'e', senza confronto; quello di prima va da parte come versione precedente.
    salvaCambioStrutturaleDo(params, saltaConfronto = false) {
        let me = this;

        //TASK-ca393f2c: prima di cambiare il dato, se poi il box va rifatto.
        if (!me.inVistaControllata() && !me.listaAllineataOAvviso(me.schedeRefDati)) {
            hideLoading();
            indesignEvents.setBusy(false);
            return;
        }

        var xhr = new XMLHttpRequestClient();

        xhr.onload = async (objResult, parsed) => {
            try {
                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    } catch (e) {
                        messaggioUtente("Code SRF-63 Errore durante il parsing della risposta: " + e, "error");
                        return;
                    }
                }

                if (objResult.esito) {
                    //TASK-22d7fad2: il dato del record e' cambiato: i derivati vanno reimpaginati.
                    me.avvisaDerivatiDelBoxAperto();
                    //I20-1083: in vista controllata l'azione cambia solo il dato: niente box nuovo.
                    if (me.inVistaControllata()) {
                        me.aggiornaDopoAzioneInVistaControllata();
                        return;
                    }

                    showLoading("Impaginazione della referenza");


                    let box = me.refSelected.item;
                    let bounds = misureDelBoxConLaBase(box);
                    let pagCoinvolta = me.refSelected.pagRef;
                    if (pagCoinvolta == null) {
                        //leggiamo la pagina da me.refSelected.item e la usiamo come pagCoinvolta
                        pagCoinvolta = me.refSelected.item.parentPage;
                        if (pagCoinvolta == null) {
                            throw "Impossibile trovare la pagina, assicurarsi di avere il box in pagina e riprovare";
                        }
                    }
                    //Prendo il primario per l'impaginazione
                    let itemRef = objResult.item;

                    if(itemRef == null){
                        //Segnalazioni L2: pagina e dna del box, letti prima di toglierlo.
                        const pagineTolte = me.pagineDeiBox([box]);
                        const tolti = me.dnaDeiBoxPerIlReport([box]);
                        //rimuoviamo dall'impaginato il box
                        if(box != null){
                            box.remove();
                        }
                        //Il gruppo e' uscito dal volantino: passa nella sezione dei fuori volantino della lista.
                        await FuoriVolantino.aggiornaDopoUscita(params);
                        //Segnalazioni L2: le sue segnalazioni escono dalla schermata e dall'icona, e la sua riga
                        //da sistemare va fra i Risolti del report.
                        me.aggiornaSchermataDopoOperazione(pagineTolte);
                        await me.avvisaReportDeiBoxTolti(tolti, "uscitaVolantino");
                        hideLoading();
                        indesignEvents.setBusy(false);
                        return;
                    }

                    let meccanica = itemRef["codiceBox"].toString() != "" ? itemRef["codiceBox"].toString() : itemRef["combinazioneAssegnata"].toString();
                    let listElementiNonImpaginati = [];

                    CssFramework.richiediDiScaricareFramework();

                    res = await impaginaBox(meccanica, pagCoinvolta, bounds, itemRef, pathLavorazione, listElementiNonImpaginati, 1);

                    indesignEvents.setBusy(false);

                    hideLoading();

                    if (me.refSelected.item.isValid) {
                        //me.refSelected.item.remove();
                        //I20-1287: il box di prima si cancella se il plugin di agenzia lo chiede.
                        var esitoConfronto = await confronti.confrontoBox(me.refSelected.item, res.boxAggiunto, saltaConfronto === true, pluginMiddleware.azioniSenzaVersionePrecedente());
                        //Il box che resta in pagina si seleziona in ogni caso: il confronto lo faceva solo
                        //quando sopravviveva il box nuovo, non quando sopravvive il duplicato del vecchio.
                        var boxRimasto = esitoConfronto != null && esitoConfronto.boxFinale != null ? esitoConfronto.boxFinale : res.boxAggiunto;
                        Utility.selezionaBox(boxRimasto);
                        //IST-640: il Report Integrita' ricontrolla la riga del box.
                        await me.avvisaReportDeiBoxRifatti([boxRimasto], "azioneSulBox");
                        //Segnalazioni L2: la schermata e l'icona rileggono la pagina del box rifatto.
                        me.aggiornaSchermataDopoOperazione([String(pagCoinvolta.name)].concat(me.pagineDeiBox([boxRimasto])));
                    }
                }
                else {
                    messaggioUtente("Code SRF-64 Errore durante il salvataggio delle modifiche: " + objResult.error, "error");
                    //I20-1069: error dice anche quanti record erano gia' salvati, se il cambio si e' fermato a
                    //meta'; la traccia completa del server va in console.
                    if (objResult.dettaglio) {
                        console.error("Dettaglio dell'errore del server:", objResult.dettaglio);
                    }
                    hideLoading();
                    indesignEvents.setBusy(false);
                }



            } catch (e) {
                // Gestione dell'errore e chiamata alla callback con l'errore
                console.error(e);
                //I20-1069: prima solo in console, e l'operatore non sapeva che il box non era stato rifatto.
                messaggioUtente("Code SRF-127 Cambio strutturale: il box non e' stato reimpaginato: " + (e && e.message ? e.message : e), "error");
                hideLoading();
                indesignEvents.setBusy(false);
                //Eseguo la reimpaginazione
            }
        };

        //I20-1069: prima nessun messaggio, e il cambio sembrava fatto.
        xhr.onerror = function (motivo) {
            // Gestione degli errori di rete e chiamata alla callback con l'errore
            messaggioUtente("Code SRF-128 Cambio strutturale: richiesta non riuscita: " + XMLHttpRequestClient.testoErrore(motivo), "error");
            hideLoading();
            indesignEvents.setBusy(false);
        };

        xhr.send("Menabo/setCambioStrutturale/" + idKitLavorazione + "/0", params, "PUT", "application/x-www-form-urlencoded");
    },

    leggiCampoAddestramentoDellaRef(sender) {
        let campo = sender.val();
        let containerMaster = sender.closest(".setterCambioStrtturale");
        let codice = containerMaster.attr("codice");

        let container = sender.parent().parent();

        //Prendo sempre il primo che trovo tanto in caso di CODICE GRUPPO, voglio unificare il campo ad un unico VALORRE a prescindere
        //Una cosa che andrebbe fatta successivaemente è far vedere quel valore per ogni cod (in consultazione)

        var element = this.schedeRefDati.find(f => f.recordInTracciato["Referenza.Codice"] == codice || f.recordInTracciato["Scatto.CodiceGruppo"] == codice);
        container.find("input").val(element.recordInTracciato[campo]);
    },
    // resetRefInterface(){
    //     //$("#codiceRef").empty();
    //     $("#editReferenza").empty();
    //     $("#cambiaPS").empty();
    //     $("#FotoExtra").empty();
    //     $("#alterazioneGruppo").empty();
    //     $("#gruppiFormati").empty(); 
    //     $("#meccanicaSelezionataText").text("Nessuna");
    //     $("#mastroSelezionataText").text("Nessuna");
    //     this.annullaCambiaMeccanica();
    //     $("#lastRowModificaMeccanica").css("visibility", "hidden");
    //     $("#pulsantiExtra").empty();
    //     $("#gruppiSelezionati").empty();
    //     //var multiSelection = this.multiSelection;
    //     // if(multiSelection != null && multiSelection.length > 0){
    //     //     $("#raggruppaImage").show();
    //     // }
    //     // else{
    //     //     $("#raggruppaImage").hide();
    //     // }
    //     var schedaRef = this.schedeRefDati;
    //     if(schedaRef == null || schedaRef.length == 0){
    //         $("#sgruppa").hide();
    //     }
    //     else{
    //         var codice = schedaRef[0].recordInTracciato["Scatto.CodiceGruppo"];
    //         if(!codice.includes(",")){
    //             $("#sgruppa").hide();
    //         }
    //     }
    //     $("#artworkTab").hide();

    //     this.salvaCambioStrutturaleButton=null;
    // },    

    resetRefInterface() {
        //I20-1063: niente di selezionato, o una versione precedente: la selezione multipla finisce.
        this.esciDaSelezioneMultipla();
        this.resetInitSchedaRef();
        this.resetFotoPS();
        this.resetFotoExtra();
        this.resetRaggruppa();
        this.resetCambioStrutturale();
    },

    resetInitSchedaRef() {
        //TASK-04185086: il pulsante della tendina a gruppi sta in #editReferenza, ma l'elenco aperto e' un
        //riquadro sopra il pannello: svuotando la scheda resterebbe li', con i campi di testo spenti.
        Tendina.chiudi();
        //$("#codiceRef").empty();
        $("#editReferenza").empty();
        $("#meccanicaSelezionataText").text("Nessuna");
        $("#mastroSelezionataText").text("Nessuna");
        $("#pulsantiExtra").empty();

        this.annullaCambiaMeccanica();
        var schedaRef = this.schedeRefDati;
        if (schedaRef == null || schedaRef.length == 0) {
            $("#sgruppa").hide();
        }
        else {
            var codice = schedaRef[0].recordInTracciato["Scatto.CodiceGruppo"];
            if (!codice.includes(",")) {
                $("#sgruppa").hide();
            }
        }

        $("#artworkTab").hide();
        this.salvaCambioStrutturaleButton = null;
    },

    resetRaggruppa() {
        $("#alterazioneGruppo").empty();
        $("#gruppiFormati").empty();
        $("#gruppiSelezionati").empty();
        $("#pulsantiExtra").empty();

    },

    resetCambioStrutturale() {
        let menuCodici = $("#cmbCodiceCambioStrutturale").find("sp-menu");
        menuCodici.empty();
        $("#CambioStrutturale").empty();
    },

    svuotaRef() {
        //se refSelected non è null controlliamo se refSelected.item è valido, se refSelected.boxOriginalBounds non è null ed è un vettore di 4 elementi
        //se entambi i controlli sono positivi, controlliamo se le dimensioni di refSelected.item.geometricBounds sono diverse da refSelected.boxOriginalBounds.
        //Controlliamo width e height non la posizione nello spazio
        //se width e/o height sono diversi è stata fatta una manomissione illegale delle dimensioni del box e va ripristinato
        
        //DISATTIVATO PER TEST (AI GRAFICI DAVA NOIA) FUNZIONANTE NON CANCELLARE.
        // if (this.refSelected != null) {
        //     if (this.refSelected.item != null && this.refSelected.item.isValid) {
        //         if (this.refSelected.boxOriginalBounds != null && Array.isArray(this.refSelected.boxOriginalBounds) && this.refSelected.boxOriginalBounds.length == 4) {
        //             var currentBounds = this.refSelected.item.geometricBounds;
        //             var originalBounds = this.refSelected.boxOriginalBounds;
        //             var currentWidth = currentBounds[3] - currentBounds[1];
        //             var currentHeight = currentBounds[2] - currentBounds[0];
        //             var originalWidth = originalBounds[3] - originalBounds[1];
        //             var originalHeight = originalBounds[2] - originalBounds[0];
        //             if (currentWidth != originalWidth || currentHeight != originalHeight) {
        //                 const top = currentBounds[0];
        //                 const left = currentBounds[1];
        //                 this.refSelected.item.geometricBounds = [
        //                     top,
        //                     left,
        //                     top + originalHeight,
        //                     left + originalWidth
        //                 ];
        //             }
        //         }
        //     }
        // }

        //TASK-04185086: la scheda si chiude o passa a un altro box, anche per un cambio di selezione in
        //InDesign, che non arriva al clic fuori della tendina: la tendina aperta va chiusa qui.
        Tendina.chiudi();

        this.refSelected = null;
        this.schedeRefDati = [];
        this.multiSelection = [];
        this.multiSchedeRef = [];
        this.isBusy = false;

        //I20-992: la scheda che si apre e' un'altra, quindi la pre analisi va rifatta e la
        //finestra puo' proporsi di nuovo. Il silenziamento invece resta: dura per la sessione,
        //e riaprire la stessa referenza non deve farlo decadere.
        this.dimenticaSegnalazioni();
        this.consentiAperturaAutomatica();
    },

    annullaCambiaMeccanica() {
        $('#AnnullaRow').hide();
        //$('#ModificaRow').show();
        $("#meccaniche").attr("initialized", "false");
        $("#meccanicaSelezionata").show();
        $("#meccaniche").hide();
    },

    async scegliSostituisciOMantieni(messageHtml) {
        var result = null;
        CampiARiposo.tuttiARiposo();

        var modal = $('<div id="confirmModal" style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; background-color: rgba(0,0,0,0.5); z-index: 5000; display: flex; justify-content: center; align-items: center; padding: 10px;"></div>');
        var dialog = $('<div style="width: 60%; height: 40%; background-color: white; display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 10px; box-sizing:border-box;"></div>');
        var header = $('<div style="display:flex; justify-content:flex-end; align-items:center; width:100%; height:24px; flex:0 0 auto;"></div>');
        var closeButton = $('<button style="width:24px; height:24px; background-color: transparent; color:#111; border:none; cursor:pointer; font-size:18px; line-height:18px;">&times;</button>');
        var messaggio = $('<div style="display: flex; height: calc(80% - 24px); width:100%; overflow:auto;"></div>');
        var contenuto = $('<div style="width:100%;"></div>');
        var pulsanti = $('<div style="display: flex; justify-content: space-between; align-items: flex-end; width: 100%; height: 20%;"></div>');
        var sostituisci = $('<button style="width: 110px; height: 24px; background-color: #007bff; color: white; border: none; border-radius: 5px; cursor: pointer;">Sostituisci</button>');
        var mantieni = $('<button style="width: 110px; height: 24px; background-color: #007bff; color: white; border: none; border-radius: 5px; cursor: pointer;">Mantieni</button>');

        contenuto.html(messageHtml);
        messaggio.append(contenuto);

        modal.click(function (e) {
            e.stopPropagation();
        });

        sostituisci.click(function () {
            result = 1;
            $("#confirmModal").remove();
        });

        mantieni.click(function () {
            result = 2;
            $("#confirmModal").remove();
        });

        closeButton.click(function () {
            result = 0;
            $("#confirmModal").remove();
        });

        header.append(closeButton);
        pulsanti.append(sostituisci);
        pulsanti.append(mantieni);
        dialog.append(header);
        dialog.append(messaggio);
        dialog.append(pulsanti);
        modal.append(dialog);
        $("body").append(modal);

        while (result == null) {
            await Utility.sleep(100);
        }

        return {
            result: result !== 0,
            hiddenVal: result !== 0 ? result : null
        };
    },

    suddividiGruppo() {
        let me = this;
        //this.resetRefInterface();
        let schedaRef = this.schedeRefDati;
        if (schedaRef == null || schedaRef.length <= 1) {
            return;
        }
        $("#alterazioneGruppo").empty();
        $("#gruppiFormati").empty();
        //mandiamo la richiesta con xhr per scaricare il codice gruppo    

        var codici = schedaRef[0].recordInTracciato["Scatto.CodiceGruppo"].split(",");
        for (var i = 0; i < codici.length; i++) {
            //troviamo l'elemento con il codice corrispondente in objResult
            var objItem = schedaRef.find(function (item) {
                return item.recordInTracciato["Referenza.Codice"] == codici[i];
            });

            var row = $('<div class="row align-items-center" style="margin-bottom:10px" codice="' + codici[i] + '"></div>'); // Crea una nuova riga
            var text = $('<span>(' + codici[i] + ')</span>'); // Crea il testo
            text.css({ "font-size": "12px", "color": "white" });
            //creiamo un checkbox per ogni elemento con la classe "checkboxSgruppa"
            var checkbox = $('<input class="checkboxSgruppa" type="checkbox" codice="' + codici[i] + '" style="vertical-align: middle;">');
            //prima del checkbox controlliamo se l'elemento ha l'immagine e inseriamo l'icona corrispondente
            //var imgSrc = objItem.recordInTracciato["Foto.Nome"] != "" ? 'images/immaginePresente.png' : 'images/immagineNonPresente.png';
            var imgSrc = objItem.recordInTracciato["Foto.Nome"] != "" ? olimpoIp + "getThumbNailOnDemand?width=50&guidId=" + objItem.recordInTracciato["Foto.guidid"] : 'images/immagineNonPresente.png';
            var img = $('<img>', { src: imgSrc, style: "width:50px; cursor:pointer", 'data-codice': objItem.recordInTracciato["Referenza.Codice"] });
            row.append(img, checkbox, text); // Aggiunge il testo alla riga
            $("#alterazioneGruppo").append(row); // Aggiunge la riga a #alterazioneGruppo
        }

        //aggiungiamo un bottono con scritto conferma gruppo, se premuto avvia la chiamata alla funzione formaGruppo
        var confermaButton = $('<sp-action-button id="confermaButtonGruppo" style="color:lightgreen">Conferma gruppo</sp-action-button>');
        confermaButton.on('click', function () {
            me.formaGruppo();
        });
        $("#alterazioneGruppo").append(confermaButton);
        $("#alterazioneGruppo").show();
    },

    // async sincronizzaImmagine(guidId, fotoDaSostituire){
    //     let me = this;
    //     let box = this.refSelected.item;
    //     try {
    //         var xhr = new XMLHttpRequestClient();
    //         xhr.onload = async (data, parsed) => {
    //             try {
    //                 if (data.error != null && data.error != "") {
    //                     messaggioUtente("SincronizzaImmagine: " + data.error, "error");
    //                 }
    //                 if (data.esito == false) {
    //                     return;
    //                 }
    //                 console.log(data);
    //                 var cartella = await fs2.getFolder();
    //                 //creiamo un oggetto contenente due funzioni, onProgress e onComplete
    //                 var objProcess = {

    //                     onComplete: async function ([nomeFile]) {
    //                         box = me.placeFoto(nomeFile, box, fotoDaSostituire, pathLavorazione);
    //                         me.refreshCambiaPS();
    //                     }
    //                 };
    //                 downloadImages([data], objProcess, cartella);

    //             }
    //             catch (e) {
    //                 console.log(e);
    //             }
    //         }

    //         xhr.onreadystatechange = function () {}

    //         xhr.onerror = function () {}

    //         xhr.onNoConnection = async function () {}

    //         xhr.send("SyncFoto/getInfoFoto/"+guidId, null, "GET", null);

    //     }
    //     catch (e) {
    //         console.log(e);
    //         messaggioUtente("SincronizzaImmagine: Errore durante la sincronizzazione dell'immagine: " + e, "error");
    //     }
    // },

    formaGruppo() {
        let me = this;
        //cerchiamo tutti i checkbox con classe checkboxSgruppa e controlliamo quali sono selezionati
        var checkboxes = $("#alterazioneGruppo").find("input[type='checkbox']:checked");
        if (checkboxes.length == 0) {
            return;
        }
        //modifichiamo il testo di #gruppiFormati per far si che mostri un codice gruppo formato dai codici selezionati separati da , con accanto un bottone X per eliminare il gruppo formato
        var codiceGruppo = "";
        var codici = [];
        for (var i = 0; i < checkboxes.length; i++) {
            var codice = $(checkboxes[i]).attr("codice");
            codici.push(codice);
            codiceGruppo += codice + ",";
        }
        codiceGruppo = codiceGruppo.slice(0, -1);
        var row = $('<div class="row align-items-center" style="margin-bottom:10px" codice="' + codiceGruppo + '"></div>'); // Crea una nuova riga
        var text = $('<span>(' + codiceGruppo + ')</span>'); // Crea il testo
        text.css({ "font-size": "12px", "color": "white" });
        var button = $('<button style="color:red">X</button>');
        //il bottone X oltre a rimuovere la riga deve anche chiamare la funzione RipristinaGruppo
        button.on('click', function () {
            me.RipristinaGruppo($(this).parent().attr("codice"));
        });
        row.append(button, text); // Aggiunge il testo alla riga
        $("#gruppiFormati").append(row); // Aggiunge la riga a #gruppiFormati

        //a questo punto togliamo la spunta da tutti i checkbox in #alterazioneGruppo e nascondiamo le righe di quei checkbox
        for (var i = 0; i < checkboxes.length; i++) {
            $(checkboxes[i]).prop("checked", false);
            $(checkboxes[i]).parent().hide();
        }
        //a questo punto se tutti i checkbox sono nascosti aggiungiamo un pulsante a #alterazioneGruppo con scritto "Sgruppa" che se premuto chiama la funzione Sgruppa passandogli 
        //come parametri la lista di codici gruppo formati leggendo da #gruppiFormati i valori di tutti i codici gruppo formati
        //se invece ci sono ancora checkbox visibili nascondiamo il pulsante Sgruppa se presente

        // $("#alterazioneGruppo .row").each(function () {
        //     console.log($(this).attr("style")); // This should print "display: none" for hidden rows
        // });

        var visibleRows = $("#alterazioneGruppo .row").filter(function () {
            return $(this).attr("style").indexOf("display: none") === -1;
        });

        console.log(visibleRows.length);

        if (visibleRows.length == 0) {
            var impostaPSButton = $('<sp-action-button id="ImpostaPS" style="color:lightgreen">Conferma</sp-action-button>');
            impostaPSButton.on('click', function () {
                var codici = [];
                for (var i = 0; i < $("#gruppiFormati").find(".row").length; i++) {
                    codici.push($($("#gruppiFormati").find(".row")[i]).attr("codice"));
                }

                me.Sgruppa(codici);

            });
            $("#alterazioneGruppo").append(impostaPSButton);
            //nascondiamo il pulsante conferma mettendo il suo display a none
            $("#confermaButtonGruppo").hide();
        }
        else {
            $("#ImpostaPS").remove();
            $("#confermaButtonGruppo").show();
        }
    },

    RipristinaGruppo(codice) {
        if (codice == null || codice == "") {
            return;
        }
        //cerchiamo la riga con codice uguale a quello passato come parametro e la rimuoviamo
        $("#gruppiFormati").find(".row[codice='" + codice + "']").remove();
        //facciamo lo split del codiceGruppo ricevuto e poi cerchiamo i checkbox con codice uguale a quelli splittati e li mostriamo
        var codici = codice.split(",");
        for (var i = 0; i < codici.length; i++) {
            $("#alterazioneGruppo").find(".row[codice='" + codici[i] + "']").show();
        }
        $("#ImpostaPS").remove();
        $("#confermaButtonGruppo").show();
    },


    Sgruppa(codiciGruppi = []) {

        //TASK-ca393f2c: prima della richiesta, che cambia i gruppi su Istanta.
        if (!this.listaAllineataOAvviso(this.schedeRefDati)) {
            return;
        }

        showLoading("Operazione in corso...");

        let me = this;
        let box = this.refSelected.item;
        let CodiceGruppoOriginale = this.refSelected.codiceGruppo;
        let idRec = 0;
        try {
            var dna = Utility.getDnaOfBox(box);
            if (dna != null && dna.idRec != null && dna.idRec !== "" && !isNaN(parseInt(dna.idRec))) {
                idRec = parseInt(dna.idRec);
            }
        }
        catch (e) {
            console.warn("Impossibile recuperare idRec del gruppo originale in Sgruppa", e);
        }
        //cerchiamo tutti i containerGruppoPerSgruppamento e per ognuno di essi cerchiamo i checkbox selezionati
        //se non ci sono checkbox con classe primario selezionati all'interno di un container mandiamo un alert e ritorniamo
        //se ci sono più di un checkbox con classe primario selezionati all'interno di un container mandiamo un alert e ritorniamo

        var objToSend = [];
        console.log(objToSend);
        //mandiamo la richiesta con xhr
        var params = "";
        for (var i = 0; i < codiciGruppi.length; i++) {
            params += "ListaGruppi[" + i + "].CodiceGruppo=" + codiciGruppi[i] + "&";
        }
        params += "originalGroup=" + CodiceGruppoOriginale;
        params += "&idRec=" + encodeURIComponent(idRec);
        //TASK-22d7fad2: da un box derivato Istanta rifiuta lo sgruppamento, che e' del box originale.
        params += "&idLavRec=" + encodeURIComponent(me.idLavRecDelBoxAperto());
        console.log(params);


        var xhr = new XMLHttpRequestClient();
        xhr.onload = async (objResult, parsed) => {
            try {
                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    } catch (e) {
                        messaggioUtente("Code RSF-91: Errore durante il parsing della risposta: " + e, "error");
                        hideLoading();
                        return;
                    }
                }
                console.log(objResult);
                //mi dovrebbe tornare un oggetto con tre parametri, esito, error e listaGruppi
                if (!objResult.esito) {
                    messaggioUtente("Code RSF-92: Errore durante il salvataggio delle modifiche: " + objResult.error, "error");
                    hideLoading();
                    return;
                }

                //per ogni gruppo formato trovato in objResult.listaGruppi
                for (var i = 0; i < objResult.listaGruppi.length; i++) {
                    var itemRef = objResult.listaGruppi[i];

                    console.log(itemRef);

                    var bounds = misureDelBoxConLaBase(box);
                    var meccanica = itemRef["codiceBox"].toString() != "" ? itemRef["codiceBox"].toString() : itemRef["combinazioneAssegnata"].toString();
                    var pagCoinvolta = me.refSelected.pagRef;
                    if (pagCoinvolta == null) {
                        //leggiamo la pagina da me.refSelected.item e la usiamo come pagCoinvolta
                        pagCoinvolta = me.refSelected.item.parentPage;
                        if (pagCoinvolta == null) {
                            throw "Impossibile trovare la pagina, assicurarsi di avere il box in pagina e riprovare";
                        }
                    }
                    var listElementiNonImpaginati = [];

                    //Il risultato di questa funzione è fatto di una lista di ArticoloInRevisioneKitResult
                    //Non puo essere dato in pasto a impaginaBox  perchè questa funzione si aspetta un Dictionary<>string,object>
                    //Quini la soluzione è adattare il risuiltato di Sgruppa a quello che fa già adesso il Menab/impaginaFromIndesignNew
                    CssFramework.richiediDiScaricareFramework();
                    showLoading("Impaginazione in corso...");
                    res = await impaginaBox(meccanica, pagCoinvolta, bounds, itemRef, pathLavorazione, listElementiNonImpaginati, 1);
                    trovato = res.trovato;
                    listElementiNonImpaginati = res.listElementiNonImpaginati;
                }

                //Segnalazioni L2: pagina e dna del box originale, letti prima di toglierlo.
                const pagineSgruppate = me.pagineDeiBox([me.refSelected.item]);
                const sgruppati = me.dnaDeiBoxPerIlReport([me.refSelected.item]);

                //rimuoviamo il box originale
                me.refSelected.item.remove();
                me.resetRefSelected();

                indesignEvents.resetLastSelection();

                //Segnalazioni L2: la schermata e l'icona rileggono la pagina dei box nuovi, senza il box
                //originale; la sua riga da sistemare va fra i Risolti del report.
                me.aggiornaSchermataDopoOperazione(pagineSgruppate);
                await me.avvisaReportDeiBoxTolti(sgruppati, "sgruppata");

                hideLoading();

            }
            catch (e) {
                messaggioUtente("Code RSF-93: Errore generico durante l'impaginazione: " + e, "error");
                hideLoading();
                console.log(e);
            }
        }

        xhr.onreadystatechange = function () {
            if (xhr.readyState == 4) {
                if (xhr.status == 200) {
                    messaggioUtente("Code RSF-94: Richiesta completata con successo", "success", false, 5);
                } else {
                    //messaggioUtente("Sgruppa: Errore durante la richiesta: " + xhr.status, "error");
                }
            }
        };

        xhr.onerror = function () {
            //messaggioUtente("Sgruppa: Errore di rete", "error");
        };

        xhr.send("Menabo/Sgruppa/" + idKitLavorazione + "/" + 0, params, "PUT", "application/x-www-form-urlencoded");
        messaggioUtente("Sgruppa: Richiesta inviata", "success", true, 3, true);
    },

    async SchermataRaggruppamento() {
        let me = this;
        var multiSchedeRef = this.multiSchedeRef;
        var multiSelection = this.multiSelection;
        var listaCodiciConId = this.getCodiciConIdFromMultiSelection(multiSelection);
        $("#raggruppa").attr("codiciConId", encodeURIComponent(JSON.stringify(listaCodiciConId)));
        $("#gruppiSelezionati").empty();
        //me.resetRefInterface();
        var listaCodiciGruppo = [];
        for (var i = 0; i < multiSelection.length; i++) {
            listaCodiciGruppo.push(multiSelection[i].codiceGruppo);
            var codiceGruppo = multiSelection[i].codiceGruppo;
            //scarichiamo le schedeRefDati per ogni codiceGruppo
            //I20-1063: un box da ricollegare non ha scheda, e la riga resta senza miniatura.
            var gruppo = multiSchedeRef.find(f => Array.isArray(f) && f.length > 0 && f[0].recordInTracciato["Scatto.CodiceGruppo"] == codiceGruppo) || [];
            var primario = gruppo.find(f => f.recordInTracciato.StatoSelezione == 1);
            // Puoi ora usare `schedaRef` qui
            //compiliamo la riga con il codiceGruppo e l'immagine
            var row = $('<div class="row align-items-center" style="margin-bottom:10px" codice="' + codiceGruppo + '"></div>'); // Crea una nuova riga
            var text = $('<span>(' + codiceGruppo + ')</span>'); // Crea il testo
            text.css({ "font-size": "12px", "color": "white" });
            //creiamo l'immagine
            var imgSrc = primario != null && primario.recordInTracciato["Foto.Nome"] != "" ? olimpoIp + "getThumbNailOnDemand?width=50&guidId=" + primario.recordInTracciato["Foto.guidid"] : 'images/immagineNonPresente.png';
            var img = $('<img>', { src: imgSrc, style: "width:50px; cursor:pointer", 'data-codice': codiceGruppo });
            row.append(img, text); // Aggiunge il testo alla riga
            $("#gruppiSelezionati").append(row); // Aggiunge la riga a #raggruppaImage

        }

        hideLoading();
        indesignEvents.setBusy(false);

    },

    /// TASK-22d7fad2: l'idLavRec di un box della selezione (0 se non e' un derivato): quello che la
    /// selezione ha letto dal DNA, altrimenti il DNA del box.
    idLavRecDelDettaglio(dettaglio) {
        if (dettaglio == null) {
            return 0;
        }
        const letto = DnaBox.idLavRecDi(dettaglio);
        if (letto > 0) {
            return letto;
        }
        try {
            return dettaglio.item != null && dettaglio.item.isValid ? DnaBox.idLavRecDi(Utility.getDnaOfBox(dettaglio.item)) : 0;
        }
        catch (e) {
            return 0;
        }
    },

    getCodiciConIdFromMultiSelection(multiSelection) {
        var lista = [];
        if (!Array.isArray(multiSelection)) {
            return lista;
        }

        for (var i = 0; i < multiSelection.length; i++) {
            var item = multiSelection[i] || {};
            var codice = item.codiceGruppo != null ? item.codiceGruppo.toString() : "";
            if (codice === "") {
                continue;
            }

            var idRec = 0;
            if (item.idRec != null && item.idRec !== "" && !isNaN(parseInt(item.idRec))) {
                idRec = parseInt(item.idRec);
            }
            else if (item.IdRec != null && item.IdRec !== "" && !isNaN(parseInt(item.IdRec))) {
                idRec = parseInt(item.IdRec);
            }
            else if (item.item != null && item.item.isValid) {
                var dna = Utility.getDnaOfBox(item.item);
                if (dna != null && dna.idRec != null && dna.idRec !== "" && !isNaN(parseInt(dna.idRec))) {
                    idRec = parseInt(dna.idRec);
                }
            }

            //TASK-22d7fad2: la voce di un box derivato porta il suo idLavRec, le altre restano com'erano.
            var voce = { codice: codice, idRec: idRec };
            var idLavRec = this.idLavRecDelDettaglio(item);
            if (idLavRec > 0) {
                voce.idLavRec = idLavRec;
            }
            lista.push(voce);
        }

        return lista;
    },

    raggruppa(codiciConIdEncoded = null) {
        //TASK-ca393f2c: prima della richiesta, che cambia i gruppi su Istanta.
        if (!this.listaAllineataOAvviso((this.multiSchedeRef || []).flat())) {
            return;
        }

        showLoading("Operazione in corso...");
        let me = this;

        var listaCodiciConId = [];
        if (codiciConIdEncoded != null && codiciConIdEncoded !== "") {
            try {
                listaCodiciConId = JSON.parse(decodeURIComponent(codiciConIdEncoded));
            }
            catch (e) {
                console.warn("Payload codiciConId non valido, uso fallback da multiSelection");
            }
        }

        var multiSelection = this.multiSelection;
        if (!Array.isArray(listaCodiciConId) || listaCodiciConId.length === 0) {
            listaCodiciConId = this.getCodiciConIdFromMultiSelection(multiSelection);
        }

        if (!Array.isArray(listaCodiciConId) || listaCodiciConId.length === 0) {
            messaggioUtente("Code RSF-95A: Nessun elemento valido da raggruppare", "error");
            hideLoading();
            return;
        }

        console.log(listaCodiciConId);
        let box = multiSelection[0].item;
        var pagCoinvolta = multiSelection[0].pagRef;
        if (pagCoinvolta == null) {
            //leggiamo la pagina da me.refSelected.item e la usiamo come pagCoinvolta
            pagCoinvolta = box != null ? box.parentPage : null;
        }
        if (pagCoinvolta == null) {
            messaggioUtente("Code RSF-97: Errore generico durante l'impaginazione: Impossibile trovare la pagina, assicurarsi di avere il box in pagina e riprovare", "error");
            hideLoading();
            return;
        }

        messaggioUtente("raggruppa: Richiesta inviata", "success", true, 3, true);
        me.raggruppaBox(listaCodiciConId, pagCoinvolta, misureDelBoxConLaBase(box), multiSelection.map(m => m.item)).then(esito => {
            if (esito.esito) {
                messaggioUtente("Code RSF-98: Richiesta completata con successo", "success", false, 5);
                me.resetRefSelected();
                indesignEvents.resetLastSelection();
            }
            else {
                messaggioUtente(esito.codice + ": " + esito.errore, "error");
            }
            hideLoading();
        });
    },

    /// I20-1233: il Raggruppa di Istanta su box gia' scelti, senza la selezione: lo usa il bottone Raggruppa
    /// della selezione multipla e il Report Correggo per i raggruppamenti del menabo' avanzato.
    /// listaCodiciConId e' [{ codice: codice gruppo del box, idRec }], il primo e' il box da cui il gruppo
    /// eredita la pagina in Istanta. Il box nuovo si impagina nel rettangolo bounds della pagina e i box di
    /// boxDaTogliere si tolgono, come ha sempre fatto il Raggruppa. Non mostra messaggi: restituisce
    /// { esito, codice, errore }.
    /// I box da togliere si ritrovano per id, letto prima di impaginare: in UXP il riferimento a un gruppo
    /// della pagina segue il suo posto nell'elenco dei gruppi, e con il box nuovo in pagina puntava a un
    /// altro box. Prova del 13/11, pagina 12: spariva la Pizza Margherita e restavano i Pisellini.
    raggruppaBox(listaCodiciConId, pagina, bounds, boxDaTogliere) {
        const idDaTogliere = (boxDaTogliere || []).map(b => {
            try {
                return b != null && b.isValid !== false ? b.id : null;
            }
            catch (e) {
                return null;
            }
        });
        //Segnalazioni L2: pagine e dna dei box da togliere, letti prima di impaginare il box nuovo.
        const me = this;
        const pagineRaggruppate = me.pagineDeiBox(boxDaTogliere || []);
        const raggruppati = me.dnaDeiBoxPerIlReport(boxDaTogliere || []);
        return new Promise(resolve => {
            var params = "";
            for (var i = 0; i < listaCodiciConId.length; i++) {
                var codice = listaCodiciConId[i] != null && listaCodiciConId[i].codice != null ? listaCodiciConId[i].codice.toString() : "";
                var idRec = listaCodiciConId[i] != null && listaCodiciConId[i].idRec != null && !isNaN(parseInt(listaCodiciConId[i].idRec))
                    ? parseInt(listaCodiciConId[i].idRec)
                    : 0;

                if (codice === "") {
                    continue;
                }

                params += "ListaCodiciConId[" + i + "].codice=" + encodeURIComponent(codice) + "&";
                params += "ListaCodiciConId[" + i + "].idRec=" + encodeURIComponent(idRec) + "&";
                //TASK-22d7fad2: con un derivato nella selezione Istanta rifiuta il raggruppamento.
                if (DnaBox.idLavRecDi(listaCodiciConId[i]) > 0) {
                    params += "ListaCodiciConId[" + i + "].idLavRec=" + encodeURIComponent(DnaBox.idLavRecDi(listaCodiciConId[i])) + "&";
                }
            }

            var xhr = new XMLHttpRequestClient();
            xhr.onload = async (objResult, parsed) => {
                try {
                    if (!parsed) {
                        try {
                            objResult = JSON.parse(objResult);
                        } catch (e) {
                            resolve({ esito: false, codice: "Code RSF-95", errore: "Errore durante il parsing della risposta: " + e });
                            return;
                        }
                    }
                    console.log(objResult);
                    //mi dovrebbe tornare un oggetto con tre parametri, esito, error e listaGruppi
                    if (!objResult.esito) {
                        resolve({ esito: false, codice: "Code RSF-96", errore: "Errore durante il salvataggio delle modifiche: " + objResult.error });
                        return;
                    }

                    var itemRef = objResult.gruppo;
                    var meccanica = itemRef["codiceBox"].toString() != "" ? itemRef["codiceBox"].toString() : itemRef["combinazioneAssegnata"].toString();

                    CssFramework.richiediDiScaricareFramework();
                    showLoading("Impaginazione in corso...");

                    await impaginaBox(meccanica, pagina, bounds, itemRef, pathLavorazione, [], 1);

                    //rimuoviamo dalla pagina i box che sono stati raggruppati
                    for (var b = 0; b < idDaTogliere.length; b++) {
                        if (idDaTogliere[b] == null) {
                            continue;
                        }
                        var daTogliere = null;
                        try {
                            daTogliere = app.activeDocument.pageItems.itemByID(idDaTogliere[b]);
                        }
                        catch (e) {
                            daTogliere = null;
                        }
                        if (daTogliere != null && daTogliere.isValid) {
                            daTogliere.remove();
                        }
                    }
                    //Segnalazioni L2: la schermata e l'icona rileggono le pagine del box nuovo e dei box tolti;
                    //le righe da sistemare dei box tolti vanno fra i Risolti del report.
                    me.aggiornaSchermataDopoOperazione(pagineRaggruppate.concat(pagina != null && pagina.name != null ? [String(pagina.name)] : []));
                    await me.avvisaReportDeiBoxTolti(raggruppati, "raggruppata");
                    resolve({ esito: true, gruppo: itemRef });
                }
                catch (e) {
                    console.log(e);
                    resolve({ esito: false, codice: "Code RSF-97", errore: "Errore generico durante l'impaginazione: " + e });
                }
            };

            xhr.onerror = function (motivo) {
                resolve({ esito: false, codice: "Code RSF-96", errore: "Raggruppa non riuscito: " + motivo });
            };

            xhr.send("Menabo/Raggruppa/" + idKitLavorazione + "/" + 0, params, "PUT", "application/x-www-form-urlencoded");
        });
    },

    resetRefSelected() {

        if (this.refSelected != null) {
            if (this.refSelected.item != null && this.refSelected.item.isValid) {
                if (this.refSelected.boxOriginalBounds != null && Array.isArray(this.refSelected.boxOriginalBounds) && this.refSelected.boxOriginalBounds.length == 4) {
                    var currentBounds = this.refSelected.item.geometricBounds;
                    var originalBounds = this.refSelected.boxOriginalBounds;
                    var currentWidth = currentBounds[3] - currentBounds[1];
                    var currentHeight = currentBounds[2] - currentBounds[0];
                    var originalWidth = originalBounds[3] - originalBounds[1];
                    var originalHeight = originalBounds[2] - originalBounds[0];
                    if (currentWidth != originalWidth || currentHeight != originalHeight) {
                        const top = currentBounds[0];
                        const left = currentBounds[1];
                        this.refSelected.item.geometricBounds = [
                            top,
                            left,
                            top + originalHeight,
                            left + originalWidth
                        ];
                    }
                }
            }
        }

        this.refSelected = null;
        this.schedeRefDati = null;
    },

    /// I20-968: elenco di tutti gli elementi del box, ciascuno con il suo interruttore di
    /// rendering. Sostituisce la checkbox NR che stava nella scheda primarie/secondarie.
    apriModalNoRender() {
        let me = this;
        //I20-1063: con piu' box selezionati la schermata vale per tutti.
        if (this.inSelezioneMultipla) {
            this.apriModalNoRenderPiuBox();
            return;
        }
        var schedaRef = this.schedeRefDati;
        if (schedaRef == null || schedaRef.length < 1 || this.refSelected == null) {
            messaggioUtente("Code SRF-50 Nessun box selezionato per l'opzione di rendering", "error");
            return;
        }

        var primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
        if (primario == null) {
            messaggioUtente("Code SRF-51 Nessun elemento primario trovato", "error");
            return;
        }

        try {
            this.elementiNoRenderDelBox = this.leggiElementiDelBox(this.refSelected.item, primario);
            this.statoFotoAllApertura = NoRenderElementi.statoDelleFoto(this.elementiNoRenderDelBox);
            //I20-1105: com'e' salvato il noRender, per sapere alla X se ci sono modifiche da perdere.
            this.statoNoRenderSalvato = NoRenderElementi.statoDiRendering(this.elementiNoRenderDelBox);
            //apriModal clona il dialog dentro bodyModal: la lista va disegnata dopo l'apertura,
            //cosi' si scrive nel clone e i gestori dei bottoni restano vivi.
            Modali.apriModal('dialogNoRender', 'Elementi non renderizzati', true, [], true);
            //I20-1105: dopo apriModal, che azzera il controllo della finestra precedente.
            Modali.impostaControlloPrimaDiChiudere(function () {
                return me.avvisoModificheNoRender();
            });
            this.disegnaListaNoRender();
            this.fissaAltezzaListaNoRender();
        }
        catch (e) {
            //Un modal vuoto non dice niente a chi lo guarda: meglio un errore leggibile.
            console.error("Errore nell'apertura del modal noRender", e);
            messaggioUtente("Code SRF-54 noRender: impossibile leggere gli elementi del box: " + e, "error");
        }
    },

    /// Compone la lista mostrata dal modal: gli elementi vivi nel box uniti a quelli che i meta
    /// danno per messi in noRender ma che dal documento sono spariti.
    leggiElementiDelBox(box, primario) {
        var nomePrimaria = pluginMiddleware.getCampo("nomeFotoPrimaria");
        var nomeSecondaria = pluginMiddleware.getCampo("nomeFotoSecondaria");
        //Gli extra del box stanno in due collezioni: quella dell'operatore e quella
        //piazzata dall'automatismo. Cercarne una sola lascia gli extra automatici senza
        //nome, senza sigla e senza guid, quindi senza miniatura.
        var fotoExtra = FotoExtraGruppo.fotoExtraDelBox(primario.sottogruppo || primario.recordInTracciato) || [];
        var fotoExtraAuto = primario.recordInTracciato["Foto.ExtraAuto"] || [];
        var membriGruppoFoto = primario.recordInTracciato.membriGruppoFoto || [];
        //TASK-4af966a1: gli elementi nascosti dall'agenzia non sono una scelta dell'operatore: non
        //si elencano, e salvare la schermata non li riaccende e non li scrive nei meta.
        var nascostiDallAgenzia = NoRenderElementi.elementiDellAgenzia(primario.recordInTracciato.noRenderAgenzia);
        var vivi = [];

        try {
            for (var i = 0; i < box.allPageItems.length; i++) {
                var item = box.allPageItems[i];
                //La label si classifica grezza: Utility.parseLabel troncherebbe al primo $
                //e un simbolo finirebbe fra i campi.
                var classificato = NoRenderElementi.classificaLabel(item.label, nomePrimaria, nomeSecondaria);
                if (classificato == null || classificato.chiave === ""
                    || NoRenderElementi.inNoRender(nascostiDallAgenzia, classificato.tipo, classificato.chiave)) {
                    continue;
                }

                var nome = classificato.chiave;
                var guidId = "";
                var marcatoNelDocumento = false;

                if (classificato.tipo === NoRenderElementi.TIPO_FOTO) {
                    //Per le immagini il campo da mostrare e' il nome della foto.
                    var membro = membriGruppoFoto.find(m => m.codRef == classificato.chiave);
                    if (membro != null && membro.nomeFoto) {
                        nome = membro.nomeFoto;
                    }
                    guidId = this.guidFotoDiRef(classificato.chiave);
                    marcatoNelDocumento = membro != null && membro.noRender === true;
                }
                else if (classificato.tipo === NoRenderElementi.TIPO.logo || classificato.tipo === NoRenderElementi.TIPO.fotoExtra) {
                    //Per i loghi il campo da mostrare e' nome e sigla.
                    var extra = NoRenderElementi.datiExtraDiSigla(classificato.chiave, fotoExtra, fotoExtraAuto);
                    if (extra != null) {
                        nome = extra.nome ? extra.nome : nome;
                        guidId = extra.guidId;
                    }
                }

                vivi.push({ tipo: classificato.tipo, chiave: classificato.chiave, nome: nome, guidId: guidId, noRender: marcatoNelDocumento });
            }
        }
        catch (e) {
            console.error("Impossibile leggere gli elementi del box per il modal noRender", e);
        }

        var marcatiNeiMeta = primario.recordInTracciato.noRenderElementi || [];
        var lista = NoRenderElementi.componiLista(vivi, marcatiNeiMeta);

        //Gli elementi marcati e poi cancellati dal documento non portano il guid nei meta:
        //lo recuperiamo dai dati della ref, cosi' mostrano comunque la loro miniatura.
        for (var e = 0; e < lista.length; e++) {
            if (lista[e].guidId) {
                continue;
            }
            if (lista[e].tipo === NoRenderElementi.TIPO_FOTO) {
                lista[e].guidId = this.guidFotoDiRef(lista[e].chiave);
            }
            else {
                var extraMarcato = NoRenderElementi.datiExtraDiSigla(lista[e].chiave, fotoExtra, fotoExtraAuto);
                if (extraMarcato != null) {
                    lista[e].guidId = extraMarcato.guidId;
                    lista[e].nome = lista[e].nome ? lista[e].nome : extraMarcato.nome;
                }
            }
        }

        //Gli elementi gia' nascosti stanno in cima. L'ordine si fissa qui, che e' il momento
        //dell'apertura: ridisegnando la lista dopo un click l'ordine non cambia piu'.
        return NoRenderElementi.conNascostiInCima(lista);
    },

    disegnaListaNoRender() {
        let me = this;
        if (this.inSelezioneMultipla) {
            this.disegnaListaNoRenderPiuBox();
            return;
        }
        var lista = this.elementiNoRenderDelBox || [];
        $("#bodyNoRender").empty();

        //Riquadro dell'ingrandimento, stesso schema del modal di conferma foto: sta sopra
        //a tutto, non intercetta il mouse e mostra la miniatura grande della riga puntata.
        var anteprima = $('<div class="norender-anteprima" style="display:none; position:fixed; top:50%; left:50%; transform:translate(-50%, -50%); background:#fff; border:1px solid #999; padding:10px; z-index:99999; box-shadow:0 2px 10px rgba(0,0,0,0.35); pointer-events:none;"><img src="" style="max-width:300px; max-height:300px; display:block;"></div>');
        $("#bodyNoRender").append(anteprima);

        //Il modal ha il fondo bianco: qui non si forza il colore del testo, come fanno
        //gli altri modal. Il bianco delle schede vale nei tab scuri del pannello, non qui.
        if (lista.length == 0) {
            console.log("Modal noRender: nessun elemento trovato nel box selezionato");
            $("#bodyNoRender").append($('<span style="font-size:12px;">Nessun elemento nel box.</span>'));
            return;
        }

        //Quanti elementi sono nascosti, senza doverli contare a occhio nell'elenco.
        $("#bodyNoRender").append(
            $('<div style="font-size:12px; font-weight:600; margin-bottom:10px;"></div>').text(NoRenderElementi.riepilogo(lista)));

        for (var i = 0; i < lista.length; i++) {
            var elemento = lista[i];
            var indirizzoOlimpo = typeof olimpoIp !== "undefined" ? olimpoIp : "";
            var datiRiga = NoRenderElementi.datiRiga(elemento, indirizzoOlimpo);

            var row = $('<div class="row align-items-center" style="margin-bottom:8px; display:flex; align-items:center; padding:4px 6px; border-radius:4px;"></div>');
            //La riga nascosta si distingue a colpo d'occhio: fondo, bordo e nome barrato.
            if (datiRiga.noRender) {
                row.css({ "background-color": "#ececec", "border-left": "3px solid #b00" });
            }

            var bottone = $('<button class="norender-toggle" indice="' + i + '" style="min-width:74px; height:26px; margin-right:8px; border:1px solid #999; border-radius:4px; cursor:pointer; font-size:11px;"></button>');
            //Il bottone dice cosa fa, non come sta: e' l'azione che l'operatore sta per compiere.
            bottone.text(datiRiga.testoBottone);
            bottone.css("background-color", datiRiga.noRender ? "#d8d8d8" : "#f2f2f2");
            bottone.attr("title", datiRiga.noRender ? "Elemento non renderizzato: clicca per farlo tornare visibile" : "Impagina l'elemento ma non renderizzarlo");
            bottone.on('click', function () {
                var indice = parseInt($(this).attr("indice"), 10);
                me.elementiNoRenderDelBox[indice].noRender = !me.elementiNoRenderDelBox[indice].noRender;
                me.disegnaListaNoRender();
            });

            row.append(bottone);

            if (datiRiga.urlMiniatura !== "") {
                //La cornice rende visibile anche una miniatura che non si carica: cosi' si
                //distingue un'immagine assente da una riga senza immagine.
                var miniatura = $('<img src="' + datiRiga.urlMiniatura + '" urlIngrandita="' + datiRiga.urlIngrandita + '" style="width:32px; height:32px; object-fit:contain; margin-right:8px; border:1px solid #ddd; background-color:#fafafa; cursor:zoom-in;">');
                //Attenuata quando l'elemento e' nascosto: e' cosi' che apparira' nel documento.
                miniatura.css("opacity", datiRiga.noRender ? "0.4" : "1");

                //L'indirizzo dell'ingrandimento sta sull'immagine e si legge da li', come
                //l'indice sul bottone: una variabile del ciclo sarebbe condivisa da tutte le
                //righe e mostrerebbe sempre l'ultima immagine.
                miniatura.on('mouseenter', function () {
                    anteprima.find("img").attr("src", $(this).attr("urlIngrandita"));
                    anteprima.css("display", "block");
                });
                miniatura.on('mouseleave', function () {
                    anteprima.css("display", "none");
                    anteprima.find("img").attr("src", "");
                });

                row.append(miniatura);
            }
            else {
                //Campi ed etichette non hanno una miniatura: lo spazio resta per tenere allineate le righe.
                row.append($('<span style="display:inline-block; width:32px; margin-right:8px;"></span>'));
            }

            var testo = $('<span style="font-size:12px;"></span>').text(datiRiga.descrizione);
            if (datiRiga.barrato) {
                testo.css({ "text-decoration": "line-through", "color": "#666" });
            }
            row.append(testo);

            if (datiRiga.etichettaStato !== "") {
                row.append($('<span style="font-size:10px; font-weight:600; color:#b00; margin-left:8px; border:1px solid #b00; border-radius:3px; padding:1px 4px;"></span>')
                    .text(datiRiga.etichettaStato));
            }

            if (!elemento.presente) {
                //Elemento marcato ma non piu' nel documento: resta in elenco per poterlo liberare.
                row.append($('<span style="font-size:11px; color:#777; margin-left:6px;">(non presente nel box)</span>'));
            }

            $("#bodyNoRender").append(row);
        }
    },

    /// I20-1105: la lista della schermata noRender prende in pixel lo spazio che resta sopra il
    /// Salva, e scorre lei sola. Il margine tiene il piede (pulsante e spaziatura). Si cerca il
    /// clone dentro #overlayModal: il modello in index.html ha lo stesso id.
    ///
    /// Subito dopo l'apertura UXP non ha ancora le misure (zero, e l'altezza non si fissa): si
    /// riprova ogni 50 ms, come fanno le conferme, per al massimo un secondo. Se non si riesce,
    /// scorre la finestra come prima di I20-1105: una barra sola, mai una lista tagliata.
    /// Torna l'altezza fissata, o null.
    fissaAltezzaListaNoRender(tentativo = 0) {
        var me = this;
        var altezza = null;
        try {
            var contenitore = $("#overlayModal").find("#bodyModal")[0];
            var lista = $("#overlayModal").find("#listaNoRender")[0];
            altezza = AltezzaScorrimento.fissaAltezza(contenitore, lista, { margine: 56 });
        }
        catch (e) {
            console.error("noRender: altezza della lista non fissata", e);
        }

        if (altezza != null) {
            return altezza;
        }
        if (tentativo < 20) {
            setTimeout(function () {
                me.fissaAltezzaListaNoRender(tentativo + 1);
            }, 50);
            return null;
        }

        //Ripiego: la finestra torna a scorrere, come prima, cosi' nessun elemento resta irraggiungibile.
        console.warn("noRender: altezza della lista non fissata dopo " + tentativo + " tentativi, scorre la finestra");
        $("#overlayModal").find("#dialogNoRender").css("overflow", "auto");
        return null;
    },

    /// I20-1105: l'avviso della X della schermata noRender, oppure null se non c'e' niente da
    /// perdere. Un elemento cambiato e poi rimesso com'era non conta.
    avvisoModificheNoRender() {
        //I20-1063: con piu' box si contano le modifiche di tutti.
        var diverse = this.inSelezioneMultipla
            ? (this.noRenderPiuBox || []).reduce((somma, b) => somma + NoRenderElementi.modificheNonSalvate(b.lista, b.statoSalvato), 0)
            : NoRenderElementi.modificheNonSalvate(this.elementiNoRenderDelBox, this.statoNoRenderSalvato);
        if (diverse === 0) {
            return null;
        }
        return "Ci sono modifiche al noRender non salvate (" + diverse + (diverse === 1 ? " elemento" : " elementi") +
            "). Uscire senza salvare?";
    },

    /// Salva l'opzione di rendering del box. Gli elementi viaggiano sul nuovo endpoint, le foto
    /// primarie/secondarie restano sul canale P/S di I20-965: sono due dati distinti.
    salvaNoRender() {
        if (this.inSelezioneMultipla) {
            this.salvaNoRenderPiuBox();
            return;
        }
        var schedaRef = this.schedeRefDati;
        if (schedaRef == null || schedaRef.length < 1) {
            return;
        }

        var lista = this.elementiNoRenderDelBox || [];
        //Le foto viaggiano nella stessa struttura degli altri elementi: una sola chiamata,
        //quindi una sola scrittura sul meta e nessuna corsa fra due salvataggi.
        var elementi = NoRenderElementi.elementiDaSalvare(lista);

        //I20-1105: la fotografia di quello che si sta salvando. Diventa "salvato" solo se Istanta lo
        //registra: se il salvataggio fallisce, la X deve continuare ad avvisare.
        var statoInviato = NoRenderElementi.statoDiRendering(lista);
        var me = this;
        this.inviaNoRender(elementi).then(function (registrato) {
            if (registrato) {
                me.statoNoRenderSalvato = statoInviato;
                messaggioUtente("noRender: modifiche salvate", "success", false, 5);
            }
        });

        this.aggiornaNoRenderNeiRecord(elementi);
        this.applicaNoRenderAlDocumento();
        this.proponiFixFotoSeServe();
        //I20-1073: le differenze e il segnalino della scheda seguono il noRender nuovo: un elemento
        //assente ripristinato torna fra le differenze, uno messo in noRender fra i risolti.
        this.ricalcolaSegnalazioniDellaScheda();
    },

    /// I20-1073: manda al server la lista noRender del box, che la sostituisce per intero. La usano
    /// la schermata noRender e la finestra delle differenze. Torna true se il server l'ha
    /// registrata; gli errori si dicono qui.
    /// I20-1063: destinazione ({ codiceGruppo, idRec }), se c'e', e' il box della selezione
    /// multipla a cui va la lista; senza, e' il box della scheda come prima.
    inviaNoRender(elementi, destinazione = null) {
        var me = this;
        return new Promise(function (resolve) {
            var schedaRef = me.schedeRefDati;
            if (destinazione == null && (schedaRef == null || schedaRef.length < 1)) {
                resolve(false);
                return;
            }
            var formData = new FormData();
            formData.append("idLavorazione", idKitLavorazione);
            formData.append("CodiceGruppo", destinazione != null ? destinazione.codiceGruppo : schedaRef[0].recordInTracciato["Scatto.CodiceGruppo"]);
            formData.append("idRec", destinazione != null ? destinazione.idRec : me.idRecDelBoxAperto());
            formData.append("idLavRec", destinazione != null ? DnaBox.idLavRecDi(destinazione) : me.idLavRecDelBoxAperto());
            formData.append("elementi", JSON.stringify(elementi || []));

            var xhr = new XMLHttpRequestClient();
            xhr.onload = function (objResult, parsed) {
                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    }
                    catch (e) {
                        messaggioUtente("Code SRF-52 noRender: errore durante il salvataggio: " + e, "error");
                        resolve(false);
                        return;
                    }
                }
                if (objResult != null && objResult.esito === false) {
                    //I20-1069: con il motivo, e la traccia del server in console.
                    if (objResult.dettaglio) {
                        console.error("Dettaglio dell'errore del server:", objResult.dettaglio);
                    }
                    messaggioUtente("Code SRF-53 noRender: il server ha rifiutato il salvataggio" + (objResult.error ? ": " + objResult.error : ""), "error");
                    resolve(false);
                    return;
                }
                resolve(true);
            };
            //I20-1069: prima nessun messaggio, e il noRender sembrava salvato.
            xhr.onerror = function (motivo) {
                messaggioUtente("Code SRF-125 noRender: richiesta non riuscita: " + XMLHttpRequestClient.testoErrore(motivo), "error");
                resolve(false);
            };
            xhr.send("Menabo/modificaNoRender/0", formData, "PUT");
        });
    },

    /// I20-1073: rifa' la preanalisi del box aperto e il segnalino, dopo un cambio del noRender.
    async ricalcolaSegnalazioniDellaScheda() {
        try {
            var box = this.refSelected != null ? this.refSelected.item : null;
            this.memorizzaSegnalazioni(await this.differenzeDatiNelBox(box, this.schedeRefDati));
            this.aggiornaPulsanteSegnalazioni();
        }
        catch (e) {
            console.error("Code SRF-107 Differenze non ricalcolate dopo il noRender: " + e);
        }
    },

    /// I20-1063: records, se c'e', e' la scheda di un box della selezione multipla.
    aggiornaNoRenderNeiRecord(elementi, records = null) {
        var schedaRef = records || this.schedeRefDati || [];

        for (var i = 0; i < schedaRef.length; i++) {
            var record = schedaRef[i].recordInTracciato;
            if (record == null) {
                continue;
            }

            record.noRenderElementi = elementi;

            //membriGruppoFoto resta allineato: lo legge l'impaginazione della foto e lo
            //consuma chi esporta. La fonte ora e' la struttura unica.
            var membri = record.membriGruppoFoto;
            if (membri == null) {
                continue;
            }
            for (var m = 0; m < membri.length; m++) {
                membri[m].noRender = (elementi || []).some(
                    e => e.tipo === NoRenderElementi.TIPO.foto && e.chiave == membri[m].codRef);
            }
        }
    },

    /// Riflette subito nel documento quanto scelto nel modal, senza attendere una reimpaginazione.
    /// I20-1063: box e lista, se ci sono, sono quelli di un box della selezione multipla.
    applicaNoRenderAlDocumento(boxDellaSelezione = null, listaDelBox = null) {
        var box = boxDellaSelezione != null ? boxDellaSelezione : (this.refSelected != null ? this.refSelected.item : null);
        var lista = listaDelBox != null ? listaDelBox : (this.elementiNoRenderDelBox || []);
        if (box == null) {
            return;
        }

        var nomePrimaria = pluginMiddleware.getCampo("nomeFotoPrimaria");
        var nomeSecondaria = pluginMiddleware.getCampo("nomeFotoSecondaria");

        try {
            for (var i = 0; i < box.allPageItems.length; i++) {
                var item = box.allPageItems[i];
                var classificato = NoRenderElementi.classificaLabel(item.label, nomePrimaria, nomeSecondaria);
                if (classificato == null) {
                    continue;
                }
                var scelta = lista.find(e => e.tipo === classificato.tipo && e.chiave === classificato.chiave);
                if (scelta != null) {
                    FotoPlacer.applicaNoRender(item, scelta.noRender === true);
                }
            }
        }
        catch (e) {
            console.error("Impossibile applicare l'opzione di rendering agli elementi del box", e);
        }
    },
    /* ---- I20-1063: la schermata noRender per piu' box ---- */

    /// Per ogni box della selezione: { box, lista, codicePrimario, statoSalvato }. La lista e'
    /// quella della schermata di un box solo, letta dal box e dai meta del suo primario.
    noRenderPiuBox: null,

    /// Apre la schermata noRender per tutti i box selezionati: una riga per elemento, prima quelli
    /// presenti in tutti i box (NoRenderElementi.righePerPiuBox).
    apriModalNoRenderPiuBox() {
        let me = this;
        try {
            me.noRenderPiuBox = (me.boxSelezioneMultipla || []).map(b => {
                const primario = me.primarioDeiRecords(b.records);
                const lista = primario != null ? me.leggiElementiDelBox(b.dettaglio.item, primario) : [];
                return {
                    box: b,
                    lista: lista,
                    codicePrimario: primario != null ? primario.recordInTracciato["Referenza.Codice"] : "",
                    statoSalvato: NoRenderElementi.statoDiRendering(lista)
                };
            });
            Modali.apriModal('dialogNoRender', 'Elementi non renderizzati (' + me.noRenderPiuBox.length + ' box)', true, [], true);
            Modali.impostaControlloPrimaDiChiudere(function () {
                return me.avvisoModificheNoRender();
            });
            me.disegnaListaNoRenderPiuBox();
            me.fissaAltezzaListaNoRender();
        }
        catch (e) {
            console.error("Errore nell'apertura del modal noRender per piu' box", e);
            messaggioUtente("Code SRF-143 noRender: impossibile leggere gli elementi dei box: " + e, "error");
        }
    },

    /// Disegna le righe per piu' box: come per un box solo, con in piu' in quanti box c'e'
    /// l'elemento e, per una riga mista, i due pulsanti.
    disegnaListaNoRenderPiuBox() {
        let me = this;
        const righe = NoRenderElementi.righePerPiuBox(me.noRenderPiuBox || []);
        $("#bodyNoRender").empty();

        const anteprima = $('<div class="norender-anteprima" style="display:none; position:fixed; top:50%; left:50%; transform:translate(-50%, -50%); background:#fff; border:1px solid #999; padding:10px; z-index:99999; box-shadow:0 2px 10px rgba(0,0,0,0.35); pointer-events:none;"><img src="" style="max-width:300px; max-height:300px; display:block;"></div>');
        $("#bodyNoRender").append(anteprima);

        if (righe.length == 0) {
            $("#bodyNoRender").append($('<span style="font-size:12px;">Nessun elemento nei box.</span>'));
            return;
        }

        $("#bodyNoRender").append(
            $('<div style="font-size:12px; font-weight:600; margin-bottom:10px;"></div>').text(NoRenderElementi.riepilogoPiuBox(righe, (me.noRenderPiuBox || []).length)));

        const indirizzoOlimpo = typeof olimpoIp !== "undefined" ? olimpoIp : "";
        righe.forEach(riga => {
            const dati = NoRenderElementi.datiRigaPiuBox(riga, indirizzoOlimpo);
            const row = $('<div class="row align-items-center" style="margin-bottom:8px; display:flex; align-items:center; padding:4px 6px; border-radius:4px; min-width:0;"></div>');
            if (dati.stato === NoRenderElementi.STATO_RIGA.nascosto) {
                row.css({ "background-color": "#ececec", "border-left": "3px solid #b00" });
            }
            else if (dati.stato === NoRenderElementi.STATO_RIGA.misto) {
                row.css({ "background-color": "#fff6e5", "border-left": "3px solid #d98200" });
            }

            dati.pulsanti.forEach(p => {
                const bottone = $('<button class="norender-toggle" style="min-width:74px; height:26px; margin-right:8px; border:1px solid #999; border-radius:4px; cursor:pointer; font-size:11px; flex:0 0 auto;"></button>');
                bottone.text(p.testo);
                bottone.css("background-color", p.noRender ? "#f2f2f2" : "#d8d8d8");
                bottone.on('click', function () {
                    NoRenderElementi.applicaAPiuBox(me.noRenderPiuBox, riga.chiaveFraBox, p.noRender);
                    me.disegnaListaNoRenderPiuBox();
                });
                row.append(bottone);
            });

            if (dati.urlMiniatura !== "") {
                const miniatura = $('<img src="' + dati.urlMiniatura + '" urlIngrandita="' + dati.urlIngrandita + '" style="width:32px; height:32px; object-fit:contain; margin-right:8px; border:1px solid #ddd; background-color:#fafafa; cursor:zoom-in; flex:0 0 auto;">');
                miniatura.css("opacity", dati.stato === NoRenderElementi.STATO_RIGA.nascosto ? "0.4" : "1");
                miniatura.on('mouseenter', function () {
                    anteprima.find("img").attr("src", $(this).attr("urlIngrandita"));
                    anteprima.css("display", "block");
                });
                miniatura.on('mouseleave', function () {
                    anteprima.css("display", "none");
                    anteprima.find("img").attr("src", "");
                });
                row.append(miniatura);
            }
            else {
                row.append($('<span style="display:inline-block; width:32px; margin-right:8px; flex:0 0 auto;"></span>'));
            }

            const testo = $('<span style="font-size:12px; min-width:0; overflow:hidden; white-space:nowrap; text-overflow:ellipsis;"></span>').text(dati.descrizione);
            testo.attr("title", dati.descrizione);
            if (dati.barrato) {
                testo.css({ "text-decoration": "line-through", "color": "#666" });
            }
            row.append(testo);

            if (dati.etichettaStato !== "") {
                const colore = dati.stato === NoRenderElementi.STATO_RIGA.misto ? "#d98200" : "#b00";
                row.append($('<span style="font-size:10px; font-weight:600; margin-left:8px; border-radius:3px; padding:1px 4px; flex:0 0 auto;"></span>')
                    .css({ "color": colore, "border": "1px solid " + colore })
                    .text(dati.etichettaStato));
            }
            if (dati.presenza !== "") {
                row.append($('<span style="font-size:11px; color:#777; margin-left:6px; flex:0 0 auto;"></span>').text("(" + dati.presenza + ")"));
            }

            $("#bodyNoRender").append(row);
        });
    },

    /// Salva il noRender box per box, solo per i box cambiati, ciascuno con la sua lista intera
    /// come per un box solo. Un box che non si salva non ferma gli altri e resta da salvare;
    /// alla fine il riepilogo. Il documento si aggiorna per i box salvati.
    async salvaNoRenderPiuBox() {
        let me = this;
        const daSalvare = (me.noRenderPiuBox || []).filter(b => NoRenderElementi.modificheNonSalvate(b.lista, b.statoSalvato) > 0);
        if (daSalvare.length === 0) {
            messaggioUtente("noRender: nessuna modifica da salvare", "success", false, 3);
            return;
        }

        const esiti = [];
        for (const voceBox of daSalvare) {
            const b = voceBox.box;
            const voce = me.voceDellaSelezioneMultipla(b.dettaglio, b.records);
            const elementi = NoRenderElementi.elementiDaSalvare(voceBox.lista);
            const statoInviato = NoRenderElementi.statoDiRendering(voceBox.lista);
            const idRec = (me.getCodiciConIdFromMultiSelection([b.dettaglio])[0] || {}).idRec || 0;
            const destinazione = { codiceGruppo: b.records[0].recordInTracciato["Scatto.CodiceGruppo"], idRec: idRec };
            //TASK-22d7fad2: per un box derivato anche il suo idLavRec, cosi' la lista va ai suoi meta.
            const idLavRec = me.idLavRecDelDettaglio(b.dettaglio);
            if (idLavRec > 0) {
                destinazione.idLavRec = idLavRec;
            }
            const registrato = await me.inviaNoRender(elementi, destinazione);
            if (registrato) {
                voceBox.statoSalvato = statoInviato;
                me.aggiornaNoRenderNeiRecord(elementi, b.records);
                me.applicaNoRenderAlDocumento(b.dettaglio.item, voceBox.lista);
                esiti.push({ voce: voce, ok: true });
            }
            else {
                esiti.push({ voce: voce, ok: false, motivo: "salvataggio non riuscito" });
            }
        }

        const riepilogo = me.riepilogoSelezioneMultipla("noRender salvato", esiti);
        messaggioUtente("Code SRF-144 " + riepilogo.testo, riepilogo.tipo, false, 6);
    },

    apriModalInfoReferenza() {
        var schedaRef = this.schedeRefDati;
        if (schedaRef != null && schedaRef.length > 0) {
            var primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
            if (primario != null) {
                this.preparaInfoIspezioneDelDato(primario.recordInTracciato, primario);
            }
        }

        Modali.apriModal('dialogLeggiInfoRef', 'Info dati referenza', true, [], true);
        this.visibilitaCampiIspezioneDelDato(true);
    },

    apriModalIspezioneDelDato(recordInTracciato, titolo = "Info dati referenza", datoDaScaricare = null) {
        this.preparaInfoIspezioneDelDato(recordInTracciato, datoDaScaricare);
        Modali.apriModal('dialogLeggiInfoRef', titolo, true, [], true);
        this.visibilitaCampiIspezioneDelDato(true);
    },

    preparaInfoIspezioneDelDato(recordInTracciato, datoDaScaricare = null) {
        if (recordInTracciato == null) {
            $("#infoPerLeggiInfoRef").data("infoRapide", "");
            $("#infoPerLeggiInfoRef").data("infoComplete", "");
            $("#infoPerLeggiInfoRef").removeData("datoDaScaricare");
            return;
        }

        //mettiamo il codicebox nel tooltip
        var infoListObjects = [];
        infoListObjects.push({
            label: "Codice Box",
            value: recordInTracciato.codiceBox
        });

        //mettiamo combinazione assegnata se non è null nel tooltip
        if (recordInTracciato.combinazioneAssegnata != null && recordInTracciato.combinazioneAssegnata != "") {
            infoListObjects.push({
                label: "Combinazione Assegnata",
                value: recordInTracciato.combinazioneAssegnata
            })
        }

        infoListObjects.push({
            label: "Versione Tracciato",
            value: recordInTracciato["Tracciato.Versione"]
        });

        infoListObjects.push({
            label: "Nome Xlsx",
            value: recordInTracciato["Tracciato.Xlsx"]
        });

        if (pluginMiddleware.aggiungiInfoRapidaVisioneDelDato != null) {
            let customInfo = pluginMiddleware.aggiungiInfoRapidaVisioneDelDato(recordInTracciato);
            if (customInfo != null && Array.isArray(customInfo)) {
                infoListObjects = infoListObjects.concat(customInfo);
            }
        }

        var content = this.creaTestoInfo(infoListObjects);
        $("#infoPerLeggiInfoRef").data("infoRapide", content);

        //adesso creiamo le info complete che sono composte da tutte le proprietà di recordInTracciato
        var infoCompleteListObjects = Object.keys(recordInTracciato)
            .sort((a, b) => a.localeCompare(b))
            .map(key => ({
                label: key,
                value: recordInTracciato[key]
            }));

        var contentComplete = this.creaTestoInfo(infoCompleteListObjects);
        //Utility.impostaValHiddenVal($("#dialogLeggiInfoRef"), "infoComplete", contentComplete);
        $("#infoPerLeggiInfoRef").data("infoComplete", contentComplete);
        $("#infoPerLeggiInfoRef").data("datoDaScaricare", datoDaScaricare != null ? datoDaScaricare : recordInTracciato);

        this.bindCopyOnTooltipTextOnce();
    },

    visibilitaCampiIspezioneDelDato(informazioniRapide = true) {
        //leggiamo da #dialogLeggiInfoRef il val di infoRapide e infoComplete
        var infoRapide = $("#infoPerLeggiInfoRef").data("infoRapide");
        var infoComplete = $("#infoPerLeggiInfoRef").data("infoComplete");

        //compiliamo bodyIspezionaDatiRef con il valore trovato che è già un testo formattato in html
        var html = informazioniRapide ? infoRapide : infoComplete;

        var $container = $("#bodyIspezionaDatiRef");
        $container.empty();

        // Inserisco barra di ricerca (filtra per chiave e valore)
        var $searchWrap = $("<div style='margin-bottom:8px; display:flex; gap:8px; align-items:center;'></div>");
        $searchWrap.append("<input id='ispezionaSearch' placeholder='Cerca chiave/valore...' style='flex:1;padding:6px;border-radius:4px;background:#222;color:white;border:1px solid #444;'>");
        $searchWrap.append("<sp-action-button id='ispezionaClear' style='color:lightgreen'>Cancella</sp-action-button>");
        $container.append($searchWrap);

        var $contentWrap = $("<div id='ispezionaContent'></div>");

        // Parsing robusto: se l'HTML contiene elementi top-level li utilizziamo quelli come righe,
        // altrimenti splittiamo per <br> o newline per ottenere righe separabili.
        var $parsed = $('<div>').html(html || "");

        if ($parsed.children().length === 0) {
            // fallback: split su <br> o newline
            var parts = (html || "").split(/<br\s*\/?>|\n/);
            parts.forEach(function (p) {
                if (p == null) return;
                var line = p.toString().trim();
                if (line === "") return;
                var $row = $("<div class='ispezione-row' style='padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.03);'></div>").html(line);
                $contentWrap.append($row);
            });
        } else {
            $parsed.children().each(function () {
                var $el = $(this);
                $el.addClass('ispezione-row');
                $contentWrap.append($el);
            });
        }

        $container.append($contentWrap);

        // Evento di filtro: ricerca sia in chiave sia in valore (testo dell'elemento)
        $(document).off('input', '#ispezionaSearch').on('input', '#ispezionaSearch', function () {
            var term = $(this).val().toLowerCase().trim();
            if (term === "") {
                $contentWrap.find('.ispezione-row').show();
                return;
            }
            $contentWrap.find('.ispezione-row').each(function () {
                var txt = $(this).text().toLowerCase();
                if (txt.indexOf(term) !== -1) $(this).show(); else $(this).hide();
            });
        });

        $(document).off('click', '#ispezionaClear').on('click', '#ispezionaClear', function () {
            $('#ispezionaSearch').val('');
            $('#ispezionaSearch').trigger('input');
        });

        //se informazioniRapide è true vediMenoInspezioneDelDato viene nascosto e viene mostrato vediTuttoInspezioneDelDato e viceversa
        if (informazioniRapide) {
            $("#vediMenoInspezioneDelDato").hide();
            $("#vediTuttoInspezioneDelDato").show();
        } else {
            $("#vediMenoInspezioneDelDato").show();
            $("#vediTuttoInspezioneDelDato").hide();
        }
    }
}

//I20-1015: la parte foto della scheda sta in reperimentoFoto/schedaFoto.js, ma e' lo stesso
//oggetto: si mescola qui, e ogni this di quei membri e' schedaRef.
Object.assign(schedaRef, require('./reperimentoFoto/schedaFoto'));
//I20-1063, lotto 3: la schermata Foto extra della selezione multipla, allo stesso modo.
Object.assign(schedaRef, require('./reperimentoFoto/fotoExtraPiuBox'));
//I20-1089: i meta del box e la loro finestra, allo stesso modo.
Object.assign(schedaRef, require('./metaDelBox'));

module.exports = schedaRef;
