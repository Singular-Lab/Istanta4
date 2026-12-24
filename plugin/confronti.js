/// Il motore di confronto: quello che c'e' nel documento InDesign messo a fianco di quello che
/// dice il dato.
///
///   confrontoBox                         due box a confronto: porta nel box nuovo quello che
///                                        l'operatore aveva cambiato a mano in quello vecchio
///   copiaTestoDelCampo                   il testo di una casella del box nuovo, con la sua
///                                        formattazione, nella casella del box vecchio
///   misureDelNuovoSeInOverflow           la casella in overflow prende le misure del box nuovo
///   pianoOrdineDuplicati                 a che livello vanno gli elementi presi dal box nuovo
///   riordinaDuplicati                    li porta a quel livello nel box vecchio
///   confrontoBoxCompiledFieldPreAnalisi  un box e i suoi record: cosa non corrisponde piu'
///   pagineDellIntervallo                 le pagine di un intervallo come "1,3-5", o perche' non vale
///   mappaturaImpaginato                  la mappa di cio' che e' impaginato, pagina per pagina
///   semplificazioneMappaImpaginato       la stessa mappa ridotta a quello che chiede il server
///   decodeSpecialCharacters              i caratteri speciali del testo InDesign
///
/// Lo usano il cambio strutturale e la reimpaginazione di una referenza, la scheda, il
/// ricalcolo del conteggio della griglia, il ricollegamento delle foto e il Report Integrita'.
///
/// I20-1014: fino ad allora questo file era anche il Report Integrita', con tutta la sua
/// interfaccia: 7.443 righe. Il report e' uscito in plugin/reportIntegrita/, e qui e' rimasto
/// il motore, che non usa niente del report.

const RicollegaEsiti = require('./ricollegaEsiti');
const fs = require('fs');
const NoRenderElementi = require('./noRenderElementi');
//I20-1124: la versione precedente di un box rifatto, messa da parte sul suo livello.
const VersionePrecedente = require('./versionePrecedente');
const DnaBox = require('./dnaBox');
//I20-1276: il bollino delle segnalazioni non e' un campo del box: lo decide il box rifatto.
const Segnalazioni = require('./segnalazioni/segnalazioni');
const etichettaSegnalazioni = require('./segnalazioni/etichetta');

/// I20-1046: gli elementi del box che decidono le regole e non l'operatore: la base (e gli altri
/// campi base*, a cui il custom del cliente da' lo stile oggetto del formato) e i loghi e gli sfondi
/// automatici (foto_extra$..., sfondo$...), che si vedono o no secondo il record. Dopo un cambio
/// strutturale per questi valgono visibilita' e stile oggetto del box nuovo.
function elementoDecisoDalleRegole(etichetta) {
    var e = String(etichetta == null ? "" : etichetta);
    if (e.indexOf("X_") == 0) {
        e = e.substring(2);
    }
    return e.indexOf("base") == 0 || e.indexOf("foto_extra$") == 0 || e.indexOf("sfondo$") == 0;
}

/// TASK-36599cf9: se un campo presente nei due box ha una scala di setScale diversa (lo sconto linea del BOX1_BY,
/// al 180%). Il confronto porta testi, stili e immagini, non le misure: il box vecchio terrebbe lo sconto grande
/// sotto i prezzi, o piccolo senza, e quindi deve restare in pagina il box rifatto.
function scalaDiversa(campiVecchi, campiNuovi) {
    const scale = campi => {
        const mappa = {};
        campi.forEach(campo => {
            const etichetta = Utility.parseLabel(campo.label);
            if (etichetta && mappa[etichetta] === undefined) {
                mappa[etichetta] = (typeof campo.extractLabel === "function" && campo.extractLabel(CssFramework.chiaveScala)) || "100";
            }
        });
        return mappa;
    };
    const vecchie = scale(campiVecchi);
    const nuove = scale(campiNuovi);
    return Object.keys(vecchie).some(etichetta => nuove[etichetta] !== undefined && Number(nuove[etichetta]) !== Number(vecchie[etichetta]));
}

/// Contenitori del noRender dichiarati dall'agenzia (pluginMiddleware.getContenitoriNoRender):
/// {campo: contenitore}, vuoto se non ce ne sono. Per Coop txt_sconto sta nel gruppo box_sconto.
function contenitoriNoRenderDellAgenzia() {
    return typeof pluginMiddleware !== "undefined" && pluginMiddleware != null
        && typeof pluginMiddleware.getContenitoriNoRender === "function"
        ? pluginMiddleware.getContenitoriNoRender()
        : {};
}

const confronti = {
    /// Guarda un box impaginato e dice cosa non corrisponde piu' al dato del
    /// server: e' il confronto vero, quello da cui nascono le segnalazioni.
    /// I20-1287: eliminaVersionePrecedente (le azioni sul box di un plugin di agenzia che le dichiara
    /// senza versione precedente) cancella il box di prima invece di metterlo da parte.
    async confrontoBox(box1, box2, forzaReimpaginazione = false, eliminaVersionePrecedente = false){ //mode 0 -> cambio strutturale, mode 1 -> confrontoMassivo
        try {

            let useBox2 = false;
            //I20-1276: le segnalazioni del box rifatto, per il bollino del box che resta in pagina.
            //Il bollino ("segnalazioni$[...]") non si abbina come un campo: con un bollino in tutti e due
            //i box restava quello vecchio, con le segnalazioni di prima dell'azione sul box.
            const vociDelRifatto = Segnalazioni.leggiDalBox(box2);
            const nonBollino = campo => campo.isValid && !etichettaSegnalazioni.eDiSegnalazioni(campo.label);
            let box2CampiEsclusivi = [];
            let box2campi = box2.allPageItems.filter(nonBollino);
            let box2CampiLabels = box2campi.map(campo => Utility.parseLabel(campo.label));
            
            
            //duplichiamo il box1 nella stessa identica posizione
            let box1Duplicate = box1.duplicate();
            //i due box sono gruppi, facciamo una mappatura dei campi tramite label, i campi presenti solo nel primo box vengono messi in una lista chiamata box1CampiEsclusivi e viceversa
            let box1CampiEsclusivi = [];
            let box1campi = box1Duplicate.allPageItems.filter(nonBollino);
            let box1CampiLabels = box1campi.map(campo => Utility.parseLabel(campo.label));
            let listCampiConDifferenze = [];
            forzaReimpaginazione = forzaReimpaginazione || scalaDiversa(box1campi, box2campi);
            box1campi.forEach(campo => {
                if(!campo.isValid || campo.label == ""){
                    return;
                }
                if (!box2CampiLabels.includes(Utility.parseLabel(campo.label))) {
                    box1CampiEsclusivi.push(campo);
                }
            });
            box2campi.forEach(campo => {
                if(!campo.isValid || campo.label == ""){
                    return;
                }
                if (!box1CampiLabels.includes(Utility.parseLabel(campo.label))) {
                    box2CampiEsclusivi.push(campo);
                }
            });

            //per ora creiamo dei console log in questi risultati
            //I box hanno tutti campi identici
            //Il box 2 ha campi esclusivi
            //Il box 1 ha campi esclusivi

            if (box1CampiEsclusivi.length == 0 && box2CampiEsclusivi.length == 0) {
                console.log("I box hanno tutti campi identici");
            }

            if (box1CampiEsclusivi.length > 0) {
                console.log("Il box 1 ha i seguenti campi esclusivi:");
                box1CampiEsclusivi.forEach(campo => {
                    if(!campo.isValid){
                        return;
                    }
                    console.log(campo.label);
                });
            }

            if (box2CampiEsclusivi.length > 0) {
                console.log("Il box 2 ha i seguenti campi esclusivi:");
                box2CampiEsclusivi.forEach(campo => {
                    if(!campo.isValid){
                        return;
                    }
                    console.log(campo.label);
                });
            }

            let box1Rimosso = false;
            //Il box che resta in pagina per la referenza, per chi deve selezionarlo dopo.
            let boxFinale = null;

            if (box1Duplicate.label == box2.label && !forzaReimpaginazione) {
                //se tutti i campi sono comuni
                box1campi.forEach(campo => {
                    if (!campo.isValid || campo.label == "") {
                        return;
                    }
                    campoBox2 = box2campi.find(campo2 => campo2.isValid && Utility.parseLabel(campo2.label) == Utility.parseLabel(campo.label));
                    if (campoBox2 == undefined) {
                        return;
                    }

                    //I20-1046: visibilita' e stile oggetto della base e dei loghi e sfondi automatici
                    //li decidono le regole: vale il box nuovo, e la differenza conta come le altre, quindi
                    //il box vecchio resta come clone. Prima il confronto guardava solo testi, stili di
                    //paragrafo e immagini: la forzatura di Artisti della Qualita' (base ADQ, logo e sfondo
                    //del Buono del Paese nascosti) spariva con il box nuovo, e il clone non c'era.
                    if (elementoDecisoDalleRegole(campo.label)) {
                        let cambiatoDalleRegole = false;
                        if (campo.visible !== campoBox2.visible) {
                            campo.visible = campoBox2.visible;
                            cambiatoDalleRegole = true;
                        }
                        let stileVecchio = campo.appliedObjectStyle != null && campo.appliedObjectStyle.isValid ? campo.appliedObjectStyle.name : null;
                        let stileNuovo = campoBox2.appliedObjectStyle != null && campoBox2.appliedObjectStyle.isValid ? campoBox2.appliedObjectStyle.name : null;
                        if (stileNuovo != null && stileNuovo !== stileVecchio) {
                            campo.appliedObjectStyle = campoBox2.appliedObjectStyle;
                            cambiatoDalleRegole = true;
                        }
                        if (cambiatoDalleRegole && listCampiConDifferenze.find(c => c == Utility.parseLabel(campo.label)) == null) {
                            listCampiConDifferenze.push(Utility.parseLabel(campo.label));
                        }
                    }

                    //controlliamo il costruttore per decidere come agire, quelli che ci interessano sono textFrames e rectangles
                    if (campo.constructorName == "TextFrame") {
                        if (campo.contents != campoBox2.contents) {
                            //TASK-a6f5fa47: il testo del box nuovo con tutta la sua formattazione. Prima si
                            //scriveva contents e si copiavano gli stili di carattere dei soli caratteri visibili:
                            //quelli in overflow restavano con lo stile sbagliato.
                            confronti.copiaTestoDelCampo(campo, campoBox2);

                            if(listCampiConDifferenze.find(c => c == Utility.parseLabel(campo.label)) == null){
                                listCampiConDifferenze.push(Utility.parseLabel(campo.label));
                            }
                        }

                        //controlliamo lo stile di paragrafo, se è diverso lo cambiamo
                        if (campo.paragraphs.length > 0 && campoBox2.paragraphs.length > 0 && campo.paragraphs.item(0).appliedParagraphStyle.name != campoBox2.paragraphs.item(0).appliedParagraphStyle.name) {
                            campo.paragraphs.item(0).appliedParagraphStyle = campoBox2.paragraphs.item(0).appliedParagraphStyle;
                            if(listCampiConDifferenze.find(c => c == Utility.parseLabel(campo.label)) == null){
                                listCampiConDifferenze.push(Utility.parseLabel(campo.label));
                            }
                        }
                        else if (campo.paragraphs.length > 0 && campoBox2.paragraphs.length == 0) {
                            campo.paragraphs.item(0).appliedParagraphStyle = docInLavorazione.paragraphStyles.itemByName("None");
                            if(listCampiConDifferenze.find(c => c == Utility.parseLabel(campo.label)) == null){
                                listCampiConDifferenze.push(Utility.parseLabel(campo.label));
                            }
                        }

                        //se il testo del box1 è ora in overflow prende le misure del box2. TASK-a6f5fa47: dopo lo
                        //stile di paragrafo, che cambia la misura del testo (il reparto forzato di Edro21 cambia lo
                        //stile della descrizione): prima si guardava prima, e l'ultima riga usciva.
                        confronti.misureDelNuovoSeInOverflow(campo, campoBox2);
                    }
                    else if (campo.constructorName == "Rectangle") {
                        //controlliamo se ci sono immagini, se ci sono controlliamo che abbiano lo stesso path
                        if (campo.graphics.length > 0 && campoBox2.graphics.length > 0 && campo.graphics.item(0).itemLink.filePath != campoBox2.graphics.item(0).itemLink.filePath) {
                            campo.place(campoBox2.graphics.item(0).itemLink.filePath);
                            if(listCampiConDifferenze.find(c => c == Utility.parseLabel(campo.label)) == null){
                                listCampiConDifferenze.push(Utility.parseLabel(campo.label));
                            }
                        }
                        else if (campo.graphics.length > 0 && campoBox2.graphics.length == 0) {
                            campo.graphics.everyItem().remove();
                            if(listCampiConDifferenze.find(c => c == Utility.parseLabel(campo.label)) == null){
                                listCampiConDifferenze.push(Utility.parseLabel(campo.label));
                            }
                        }
                    }
                });

                var key = requireKeyForGarbage();

                // if (box1CampiEsclusivi.length != 0 && box2CampiEsclusivi.length != 0) {
                //     var baseBox1 = box1CampiEsclusivi.find(campo1 => campo1.isValid && campo1.label.startsWith("base"));
                //     var baseBox2 = box2CampiEsclusivi.find(campo2 => campo2.isValid && campo2.label.startsWith("base"));

                //     if (baseBox1 != undefined && baseBox2 != undefined) {
                //         baseBox1.label = baseBox2.label;
                //     }
                //     //rimuoviamo le basi dai due boxCampiEsclusivi
                //     box1CampiEsclusivi = box1CampiEsclusivi.filter(campo => campo.isValid && !campo.label.startsWith("base"));
                //     box2CampiEsclusivi = box2CampiEsclusivi.filter(campo => campo.isValid && !campo.label.startsWith("base"));
                // }
                
                if (box1CampiEsclusivi.length != 0){
                    box1CampiEsclusivi.forEach(campo => {
                        if(!campo.isValid){
                            return;
                        }
                        // var myColor = docInLavorazione.colors.itemByName("Red");
                        // if (myColor == null || myColor.isValid == false) {
                        //     myColor = docInLavorazione.colors.add({ name: "Red", model: ColorModel.process, colorValue: [0, 100, 20, 20] });
                        // }
                        // campo.fillColor = myColor;
                        addToGarbageCollector(campo);
                    });
                }
                var listDuplicati = [];
                var elementiDaRimuovere = [];
                if (box2CampiEsclusivi.length != 0) {                
                    //scorriamo ogni singolo campo esclusivo, lo duplichiamo, lo inseriamo in lista e lo coloriamo di verde
                    box2CampiEsclusivi.forEach(campo => {
                        if(useBox2 || !campo.isValid || campo.label == ""){
                            return;
                        }

                        var nomeElementoOriginale = Utility.parseLabel(campo.label);

                        //controlliamo la profondità a cui si trova l'elemento risalendo la gerarchia fino a trovare il box, il box è quello il cui parent è la spread
                        var parent = campo.parent;
                        while (parent.constructor.name != "Spread") {
                            parent = parent.parent;
                            if(parent.constructor.name != "Spread"){
                                campo = campo.parent;
                            }
                        }

                        //controlliamo che il campo non sia già stato duplicato e inserito nella lista
                        if (listDuplicati.find(campoDuplicato => campoDuplicato.isValid && Utility.parseLabel(campoDuplicato.label) == Utility.parseLabel(campo.label)) != undefined) {
                            return;
                        }

                        //cerchiamo il campo nel box1Campi e se lo troviamo lo aggiungiamo alla lista elementiDaRimuovere
                        var campoDaRimuovere = box1campi.find(campo1 => campo1.isValid && Utility.parseLabel(campo.label) != "" && Utility.parseLabel(campo1.label) == Utility.parseLabel(campo.label));
                        if (campoDaRimuovere != undefined) {
                            elementiDaRimuovere.push(campoDaRimuovere);
                        }
                        else if(campo.label == ""){
                            console.error("Il gruppo padre di "+nomeElementoOriginale+" non può essere modificato in quanto privo di EtichettaScript, verrà usato il nuovo impaginato, valutare il campionamento del campo se si vuole mantenere le modifiche di lavorazione del box originale.")
                            messaggioUtente("Code CNF-001 - Il contenitore dell'elemento non può essere modificato in quanto privo di etichetta. Verrà usato il nuovo impaginato, valutare il campionamento del campo se si vuole mantenere le modifiche di lavorazione del box originale.", "warning", false, 3);
                            useBox2 = true;
                        }

                        newCampo = campo.duplicate();
                        // var myColor = docInLavorazione.colors.itemByName("Green");
                        // if (myColor == null || myColor.isValid == false) {
                        //     myColor = docInLavorazione.colors.add({ name: "Green", model: ColorModel.process, colorValue: [100, 0, 100, 0] });
                        // }
                        // newCampo.fillColor = myColor;
                        listDuplicati.push(newCampo);

                        //calcoliamo la posizione relativa del newCampo rispetto al box 2
                        //var posizioneRelativa = [newCampo.geometricBounds[1] - box2.geometricBounds[1], newCampo.geometricBounds[0] - box2.geometricBounds[0]];

                        //muoviamo il newCampo sull'angolo in alto a sinistra di box1duplicate e poi lo spostiamo nella posizione relativa
                        //newCampo.move(undefined, [box1Duplicate.geometricBounds[0] - newCampo.geometricBounds[0] + posizioneRelativa[0], box1Duplicate.geometricBounds[1] - newCampo.geometricBounds[1] + posizioneRelativa[1]]);

                    });

                    if(!useBox2){
                        //rimuoviamo gli elementi da rimuovere usando un ciclo for contrario
                        for (let i = elementiDaRimuovere.length - 1; i >= 0; i--) {
                            elementiDaRimuovere[i].remove();
                        }
    
                        //sgruppiamo il boxDuplicato e aggiungiamo i campi duplicati

                        
                        var oldLabel = box1Duplicate.label;
                        var newItems = [box1Duplicate].concat(listDuplicati);
                        var newGroup = box1Duplicate.parentPage.groups.add(newItems);
                        box1Duplicate.ungroup();
                        newGroup.label = oldLabel;
                        box1Duplicate = newGroup;
                        //IST-645: i duplicati vanno al livello che avevano nel box rifatto. Prima restavano dove
                        //li metteva InDesign: LBL_Titolari dietro gruppo_base, i prezzi sotto la base.
                        confronti.riordinaDuplicati(box1Duplicate, box2, listDuplicati);

    
                        // let page = box1Duplicate.parentPage;
                        // var oldGroup = box1Duplicate;//field.parent;
                        // var oldLabel = oldGroup.label;
                        // var oldItems = oldGroup.pageItems.everyItem().getElements();
                        // oldGroup.ungroup();
    
                        // var newItems = oldItems.concat(listDuplicati);
                        // var newGroup = page.groups.add(newItems);
                        // //photo.sendToBack();
                        // newGroup.label = oldLabel;
                        // box1Duplicate = newGroup;
                    }
                }

                if(!useBox2){
                    //se ci sono differenze tra i due box chiamiamo la funzione di utility addBollino
                    if (box1CampiEsclusivi.length != 0 || box2CampiEsclusivi.length != 0) {
                        //box1Duplicate = Utility.addBollinoCustom(box1Duplicate, "Dif", "orange", null, 1, null);
                    }
                    else{
                        if (pluginMiddleware.getCampo("listCampiConfrontoBypass") !== null){
                            //controlliamo se tutti i campi contenuti in listCampiConDifferenze sono presenti in listCampiConfrontoBypass
                            //se lo sono rimuoviamo il box 1
                            let tuttiCampiBypassati = true;
                            listCampiConDifferenze.forEach(campo => {
                                if (!pluginMiddleware.getCampo("listCampiConfrontoBypass").includes(campo)) {
                                    tuttiCampiBypassati = false;
                                    return;
                                }
                            });
                            if (tuttiCampiBypassati) {
                                box1.remove();
                                box1Rimosso = true;
                            }
                            else{
                                //box1 = Utility.addBollinoCustom(box1, "Dif", "orange", null, 1, null);
                            }
                        }
                        else{
                            if(listCampiConDifferenze.length == 0){
                                box1.remove();
                                box1Rimosso = true;
                            }else{
                                //box1Duplicate = Utility.addBollinoCustom(box1Duplicate, "Dif", "orange", null, 1, null);                    
                            }
                        }
                    }

                    boxFinale = box1Duplicate;
                    box2.remove();

                }
                else{
                    boxFinale = box2;
                    box2.select();
                    box1Duplicate.remove();
                    //box2 = Utility.addBollinoCustom(box2, "Dif", "orange", null, 1, null);
                }


                activateKeyForGarbage(key);
            }
            else{
                //muoviamo il box1 in alto a sinistra di 10 px poi selezioniamo il box 2
                boxFinale = box2;
                box2.select();
                box1Duplicate.remove();
                //box2 = Utility.addBollinoCustom(box2, "Dif", "orange", null, 1, null);
            }

            if (!box1Rimosso) {
                //I20-1124: la versione precedente va da parte: sopra il nuovo, scostata, al 60%, sul
                //livello non stampabile. Lo stesso che fa Reimpagina box.
                //I20-1287: o si cancella, se il plugin di agenzia vuole le azioni sul box senza.
                VersionePrecedente.mettiDaParteOElimina(box1, docInLavorazione, eliminaVersionePrecedente === true);
            }

            //I20-1276: il box che resta in pagina puo' essere il vecchio con i testi del nuovo (un'azione
            //sul box, come Forza a sconto linea): le foto sono dove stavano, e la descrizione puo' esserci
            //finita sopra. Il bollino prende le segnalazioni del box rifatto, con le CSF-013 misurate qui:
            //quelle non piu' vere si tolgono, quelle gia' nel bollino non si ripetono, le altre si aggiungono.
            if (boxFinale != null && boxFinale.isValid) {
                boxFinale = CssFramework.segnalazioniDopoConfronto(boxFinale, vociDelRifatto);
            }

            return { boxFinale: boxFinale };
        } catch (error) {
            console.error(error);
            return { boxFinale: null };
        }
    },

    /// IST-645: dove collocare, nel box tenuto dal confronto, gli elementi presi dal box rifatto.
    /// etichetteRifatto sono le etichette dei figli diretti del box rifatto in ordine di livello (la
    /// prima davanti, l'ultima dietro, come pageItems di InDesign); etichetteDuplicate quelle degli
    /// elementi aggiunti; etichettePresenti quelle dei figli del box tenuto. Per ogni elemento
    /// aggiunto, dal piu' arretrato, il riferimento e' il primo elemento gia' al suo posto che nel
    /// box rifatto gli stava dietro (e l'elemento va subito davanti) o, se non ce n'e', il primo che
    /// gli stava davanti (e va subito dietro). Gli elementi gia' collocati fanno da riferimento ai
    /// successivi. Restituisce [{ etichetta, riferimento, posizione: "davanti" | "dietro" }].
    pianoOrdineDuplicati(etichetteRifatto, etichetteDuplicate, etichettePresenti) {
        const ordine = Array.isArray(etichetteRifatto) ? etichetteRifatto : [];
        const daCollocare = new Set((etichetteDuplicate || []).filter(e => e));
        const alSuoPosto = new Set((etichettePresenti || []).filter(e => e && !daCollocare.has(e)));
        const piano = [];
        const collocate = new Set();
        const primoAlSuoPosto = (da, passo, etichetta) => {
            for (let j = da; j >= 0 && j < ordine.length; j += passo) {
                if (ordine[j] && ordine[j] !== etichetta && alSuoPosto.has(ordine[j])) {
                    return ordine[j];
                }
            }
            return null;
        };
        for (let i = ordine.length - 1; i >= 0; i--) {
            const etichetta = ordine[i];
            if (!etichetta || !daCollocare.has(etichetta) || collocate.has(etichetta)) {
                continue;
            }
            collocate.add(etichetta);
            const dietro = primoAlSuoPosto(i + 1, 1, etichetta);
            const davanti = dietro == null ? primoAlSuoPosto(i - 1, -1, etichetta) : null;
            if (dietro != null) {
                piano.push({ etichetta: etichetta, riferimento: dietro, posizione: "davanti" });
            }
            else if (davanti != null) {
                piano.push({ etichetta: etichetta, riferimento: davanti, posizione: "dietro" });
            }
            alSuoPosto.add(etichetta);
        }
        return piano;
    },

    /// IST-645: porta gli elementi aggiunti dal confronto (duplicati del box rifatto, figli diretti
    /// del box tenuto) al livello che avevano nel box rifatto, secondo pianoOrdineDuplicati. Cosi'
    /// gruppo_base resta dietro le foto e i prezzi e le etichette aggiunti non finiscono dietro la
    /// base. Uno spostamento che non riesce si salta, scritto in console. Restituisce il piano.
    riordinaDuplicati(boxTenuto, boxRifatto, duplicati, etichettaDi) {
        try {
            const validi = (duplicati || []).filter(d => d != null && d.isValid);
            if (validi.length === 0 || boxTenuto == null || !boxTenuto.isValid || boxRifatto == null || !boxRifatto.isValid) {
                return [];
            }
            const etichetta = item => {
                try {
                    const label = item.label;
                    if (typeof etichettaDi === "function") {
                        return etichettaDi(label) || "";
                    }
                    return (typeof Utility !== "undefined" ? Utility.parseLabel(label) : label) || "";
                }
                catch (e) {
                    return "";
                }
            };
            const figli = box => box.pageItems.everyItem().getElements();
            const idDuplicati = new Set(validi.map(d => d.id));
            const figliTenuto = figli(boxTenuto);
            const piano = confronti.pianoOrdineDuplicati(
                figli(boxRifatto).map(etichetta),
                validi.map(etichetta),
                figliTenuto.filter(f => !idDuplicati.has(f.id)).map(etichetta));
            piano.forEach(voce => {
                const item = figliTenuto.find(f => f.isValid && idDuplicati.has(f.id) && etichetta(f) === voce.etichetta)
                    || validi.find(d => d.isValid && etichetta(d) === voce.etichetta);
                const riferimento = item == null ? null
                    : figliTenuto.find(f => f.isValid && f.id !== item.id && etichetta(f) === voce.riferimento);
                if (item == null || riferimento == null) {
                    return;
                }
                try {
                    if (voce.posizione === "davanti") {
                        item.bringToFront(riferimento);
                    }
                    else {
                        item.sendToBack(riferimento);
                    }
                    console.log("IST-645: " + voce.etichetta + " " + voce.posizione + " a " + voce.riferimento);
                }
                catch (e) {
                    console.error("IST-645: " + voce.etichetta + " non spostato " + voce.posizione + " a " + voce.riferimento);
                    console.error(e);
                }
            });
            return piano;
        }
        catch (error) {
            console.error(error);
            return [];
        }
    },

    /// TASK-a6f5fa47: porta nella casella del box vecchio il testo della casella del box nuovo, con la
    /// sua formattazione: stili di paragrafo, stili di carattere e override locali, anche dei caratteri
    /// che non stanno nel riquadro. Si lavora sulla storia, perche' i caratteri di un riquadro sono
    /// solo quelli visibili. Se duplicare il testo non riesce si copiano testo e stili di ogni
    /// paragrafo e di ogni carattere. inizio e' LocationOptions.AT_BEGINNING (iniettabile nei test).
    /// Restituisce true se il testo e' stato duplicato, false se si e' ripiegato sugli stili.
    copiaTestoDelCampo(campo, campoNuovo, inizio = null) {
        const storia = campo.parentStory;
        const storiaNuova = campoNuovo.parentStory;
        try {
            const posizione = inizio != null ? inizio : require('indesign').LocationOptions.AT_BEGINNING;
            storia.contents = "";
            storiaNuova.texts.item(0).duplicate(posizione, storia);
            //L'ultimo paragrafo non ha un a capo che porti il suo stile: lo si allinea.
            const ultimo = storia.paragraphs.length - 1;
            const ultimoNuovo = storiaNuova.paragraphs.length - 1;
            if (ultimo >= 0 && ultimoNuovo >= 0
                && storia.paragraphs.item(ultimo).appliedParagraphStyle.name != storiaNuova.paragraphs.item(ultimoNuovo).appliedParagraphStyle.name) {
                storia.paragraphs.item(ultimo).appliedParagraphStyle = storiaNuova.paragraphs.item(ultimoNuovo).appliedParagraphStyle;
            }
            return true;
        }
        catch (e) {
            console.error("Code CNF-002 Il testo di " + campo.label + " non si e' copiato con la sua formattazione: copio testo e stili. " + e);
            storia.contents = storiaNuova.contents;
            const paragrafi = Math.min(storia.paragraphs.length, storiaNuova.paragraphs.length);
            for (let p = 0; p < paragrafi; p++) {
                storia.paragraphs.item(p).appliedParagraphStyle = storiaNuova.paragraphs.item(p).appliedParagraphStyle;
            }
            const caratteri = Math.min(storia.characters.length, storiaNuova.characters.length);
            for (let c = 0; c < caratteri; c++) {
                storia.characters.item(c).appliedCharacterStyle = storiaNuova.characters.item(c).appliedCharacterStyle;
            }
            return false;
        }
    },

    /// TASK-a6f5fa47: una casella del box vecchio che con il testo nuovo e' in overflow prende le misure
    /// della casella del box nuovo, dove il testo stava. Si chiama quando testo e stile sono definitivi.
    misureDelNuovoSeInOverflow(campo, campoNuovo) {
        if (campo.overflows) {
            campo.geometricBounds = campoNuovo.geometricBounds;
            return true;
        }
        return false;
    },

    //elementiNoRender: elenco degli elementi che l'operatore ha messo in noRender (I20-968).
    //Un elemento marcato e poi cancellato dai livelli non e' un file perso: va detto, non gridato.
    /// Il confronto fatto sui campi gia' compilati, senza rileggere il box:
    /// e' la via veloce, usata quando la pre-analisi ha gia' raccolto tutto.
    /// checkMD5 a false salta il confronto degli hash delle foto, che e' la parte cara.
    async confrontoBoxCompiledFieldPreAnalisi(box1, compiledFields, deletedFields, listFoto, fotoExtra, fotoExtraAuto, checkMD5 = true, elementiNoRender = null, itemRef = null) { //mode 0 -> cambio strutturale, mode 1 -> confrontoMassivo
        let differenze = [];
        let errors = [];
        //I20-1073: gli elementi assenti dal box che l'operatore ha messo in noRender. Non sono
        //differenze da risolvere, ma la scheda li mostra come risolti, annullabili.
        let risolteNoRender = [];
        let me = this;
        try {
            //compiled fields è un array di oggetti con le proprietà label, content, labelName e paragraphName
            //content: "al kg da € 21,75 a € 17,32"
            //labelName: "campo_offerta_KgL_sconto"
            //paragraphName: "PREZ_CampoOfferta_KgL_SC"
            //deletedFields è un array di stringhe con le label dei campi da eliminare

            //nella pre analisi dobbiamo fare due cose:
            //1. controllare se i campi compilati sono presenti nel box1 e se sono con lo stesso contenuto e lo stesso stile di paragrafo/carattere 
            // (se paragraphName name è null o "" c'è lo stile di carattere in forma <stileCarattere>content</stileCarattere> nel content, potenzialmente anche più di uno)
            //2. controllare se nel box1 sono presenti i campi eliminati dai deletedFields

            //alla fine torniamo un oggetto con le proprità:
            // - differenze: un array di label dei campi che hanno differenze (sia se hanno valori diversi o stili diversi, sia se nel box sono presenti ma appaiono anche nei deletedFields)
            // - errors: un array di stringhe con gli errori riscontrati durante la pre analisi

            //I20-1081: il box e' del tipo che il dato dice? E' la differenza piu' grave, e va per prima.
            let boxDiverso = confronti.differenzaCodiceBox(box1.label, itemRef);
            if (boxDiverso != null) {
                differenze.push(boxDiverso);
            }

            let box1campi = box1.allPageItems.filter(campo => campo.isValid);
            //Contenitori del noRender: un campo in noRender vale anche per il suo contenitore dichiarato
            //dall'agenzia (Coop: txt_sconto nel gruppo box_sconto), anche nei meta salvati prima.
            const contenitori = contenitoriNoRenderDellAgenzia();
            elementiNoRender = NoRenderElementi.conContenitori(elementiNoRender, contenitori);
            //var base =  Utility.getFieldByLabel("base", box1);
            let listFotoBox1 = [];
            let listFotoExtraBox1 = [];
            //controlliamo se i campi compilati sono presenti nel box1 e se sono con lo stesso contenuto e lo stesso stile di paragrafo/carattere
            compiledFields.forEach(compiledField => {
                if (!compiledField.labelName || compiledField.labelName == "") {
                    errors.push("Il campo compilato " + compiledField.label + " non ha un labelName valido");
                    return;
                }
                let campoBox1 = box1campi.find(campo => campo.isValid && Utility.parseLabel(campo.label) == Utility.parseLabel(compiledField.labelName));
                if (campoBox1 == undefined) {
                    //se il campo compilato non è presente nel box1 allora lo aggiungiamo alle differenze
                    var labelCampo = Utility.parseLabel(compiledField.labelName);
                    var classificatoCampo = NoRenderElementi.classificaLabel(labelCampo);
                    //Contenitori del noRender: se manca anche il contenitore l'operatore ha tolto il gruppo
                    //intero, e l'assenza e' del contenitore; una sola anche se piu' campi stanno li' dentro.
                    var contenitoreAssente = NoRenderElementi.contenitoreAssente(classificatoCampo, contenitori,
                        etichetta => box1campi.some(campo => campo.isValid && Utility.parseLabel(campo.label) == etichetta));
                    if (contenitoreAssente !== "") {
                        if (differenze.concat(risolteNoRender).some(d => d != null && d.tipoElemento === NoRenderElementi.TIPO.campo && d.chiave === contenitoreAssente)) {
                            return;
                        }
                        labelCampo = contenitoreAssente;
                        classificatoCampo = NoRenderElementi.classificaLabel(contenitoreAssente);
                    }
                    //Un elemento in noRender che non c'e' piu' e' un'assenza voluta: non si segnala.
                    //I20-1073: l'assenza porta tipo e chiave dell'elemento, cosi' la scheda puo' metterlo
                    //in noRender; quella gia' voluta va fra le risolte.
                    var assenzaCampo = { label: labelCampo, difference: "non presente", tipo: "mancante",
                        tipoElemento: classificatoCampo.tipo, chiave: classificatoCampo.chiave };
                    if (NoRenderElementi.daSegnalareComeMancante(elementiNoRender, classificatoCampo.tipo, classificatoCampo.chiave)) {
                        differenze.push(assenzaCampo);
                    }
                    else {
                        risolteNoRender.push(assenzaCampo);
                    }
                    return;
                }

                if (campoBox1.constructorName == "TextFrame") {
                    //controlliamo il contenuto del campo compilato e quello del campo nel box1
                    if (campoBox1.contents != compiledField.content && compiledField.paragraphName && compiledField.paragraphName != "") {
                        //prima di dire che è diverso togliamo tutti gli spazi e tutti i ritorni a capo e confrontiamo i due contenuti
                        let contentBox1 = campoBox1.contents.replace(/<br\s*\/?>|\s+|\n/gi, '');
                        let contentCompiled = compiledField.content.replace(/<br\s*\/?>|\s+|\n/gi, '');
                        if (contentBox1 != contentCompiled) {
                            //I20-1071: i due valori, leggibili, per chi guarda la differenza.
                            //TASK-4b0592eb: e a righe, con i loro a capo, per le colonne della finestra.
                            differenze.push({ label: Utility.parseLabel(compiledField.labelName), difference: "contenuto",
                                valoreLocale: confronti.testoLeggibile(campoBox1.contents), valoreServer: confronti.testoLeggibile(compiledField.content),
                                righeLocale: confronti.righeLeggibili(campoBox1.contents), righeServer: confronti.righeLeggibili(compiledField.content) });
                        }
                    }
                    //controlliamo lo stile di paragrafo/carattere
                    if (compiledField.paragraphName && compiledField.paragraphName != "") {
                        //se il campo compilato ha un paragrafo allora controlliamo che sia lo stesso del campo nel box1

                        var stile = TestoTag.parseStile(compiledField.paragraphName, true);

                        if (campoBox1.paragraphs.length > 0 && (stile != null && stile.isValid ? stile.name : compiledField.paragraphName) != campoBox1.paragraphs.item(0).appliedParagraphStyle.name) {
                            //I20-1071: i due stili, quello nel box e quello atteso.
                            differenze.push({ label: Utility.parseLabel(compiledField.labelName), difference: "paragrafo",
                                valoreLocale: campoBox1.paragraphs.item(0).appliedParagraphStyle.name, valoreServer: (stile != null && stile.isValid ? stile.name : compiledField.paragraphName) });
                        }
                    }
                    else {
                        //se il campo compilato non ha un paragrafo allora controlliamo che lo stile di carattere sia lo stesso del campo nel box1
                        //i characterStyle sono in forma <stileCarattere>content</stileCarattere><stileCarattere>content</stileCarattere>...
                        //dobbiamo intanto controllare il content del campoBox1 che sarà un textframe e ricostruire la stringa in forma <tag>content</tag><tag>content</tag>... per poi confrontarla con il content del campo compilato
                        //I20-995: il campo si legge a tratti di stile invece che carattere per
                        //carattere. Prima ogni carattere costava due passaggi verso InDesign -
                        //l'oggetto e il nome del suo stile - e questa preanalisi gira a ogni
                        //apertura di scheda e per ogni referenza del Report Integrita'.
                        //TASK-b3d784d0: la ricomposizione sta in ricomponiTratti, dove il testo senza
                        //stile di carattere ([Nessuno]) resta senza tag, come il testo fuori dai tag del dato.
                        let trattiDelCampo = TestoTag.trattiDiStileDelCampo(campoBox1);
                        let stringaRicomposta = confronti.ricomponiTratti(trattiDelCampo, carattere => me.decodeSpecialCharacters(carattere));
                        //ora controlliamo se la stringa ricomposta è uguale al content del campo compilato
                        //prima di confrontare togliamo tutti gli spazi e i ritorni a capo
                        stringaRicomposta = stringaRicomposta
                            .replace(/[’']/g, "'")
                            .replace(/°/g, '')
                            .replace(/<br\s*\/?>|\s+|\n/gi, '');
                        let stringaConfronto = compiledField.content
                            .replace(/[’']/g, "'")
                            .replace(/°/g, '')
                            .replace(/<br\s*\/?>|\s+|\n/gi, '');
                        //la stringaConfronto sarà in una forma tipo questa
                        //                         "<DICITURA_Rep_21>Reparto Surgelati</DICITURA_Rep_21>
                        //                          <A.DES_descr_nome_SC>Barattolino  Delizie</A.DES_descr_nome_SC>
                        //                          <A.DES_descr_marca_SC>Sammontana</A.DES_descr_marca_SC>
                        //                          <A.DES_descr_tipo_SC>panna cotta variegato al gusto mou con granella di croccante di mandorle</A.DES_descr_tipo_SC>
                        //                          <A.DES_descr_gr_SC>500 g</A.DES_descr_gr_SC>"
                        // noi prima di poterla confrontare dobbiamo usare il parseStile per aggiustare i tag, ad esempio passando al parseStile A.DES_descr_nome_SC riceveremo lo stile di carattere corrispondente
                        //e leggendo il nome dello stile ricevuto possiamo sostituire il tag <A.DES_descr_nome_SC> con il nome dello stile di carattere (che sarà uguale senza A.)
                        let tagRegex = /<([^>]+)>/g;
                        let match;

                        //cerchiamo se esistono tag con _$Hidden e in caso li togliamo dalla stringa confronto con tutto il loro contenuto
                        let hiddenTagRegex = /<([^>]*_\$Hidden)>/g;
                        let hiddenMatch;

                        while ((hiddenMatch = hiddenTagRegex.exec(stringaConfronto))) {
                            let hiddenTagName = hiddenMatch[1];

                            let escapedTagName = hiddenTagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

                            let hiddenContentRegex = new RegExp(`<${escapedTagName}>.*?</${escapedTagName}>`, 'g');

                            stringaConfronto = stringaConfronto.replace(hiddenContentRegex, '');
                        }

                        while (match = tagRegex.exec(stringaConfronto)) {
                            let tagName = match[1];
                            let stile = TestoTag.parseStile(tagName);
                            if (stile != null && stile.isValid) {
                                stringaConfronto = stringaConfronto.replace(new RegExp(`<${tagName}>`, 'g'), `<${stile.name}>`);
                                stringaConfronto = stringaConfronto.replace(new RegExp(`</${tagName}>`, 'g'), `</${stile.name}>`);
                            }
                        }

                        //facciamo un ultimo controllo sulle due stringhe, se le stringhe contengono stili che si aprono e si chiudono senza contenuto togliamo quello stile
                        let emptyTagRegex = /<([^>]+)><\/\1>/g;
                        stringaRicomposta = stringaRicomposta.replace(emptyTagRegex, '');
                        stringaConfronto = stringaConfronto.replace(emptyTagRegex, '');

                        if (stringaRicomposta != stringaConfronto) {
                            //I20-1071: i due valori, leggibili: il testo del campo e il dato senza i suoi tag.
                            //I20-1143: e quali blocchi non tornano, perche' la scheda segni in giallo
                            //proprio quelli, con lo stesso verdetto che accende "Applica descrizione da server".
                            differenze.push({ label: compiledField.labelName, difference: "contenuto",
                                valoreLocale: confronti.testoLeggibile(campoBox1.contents), valoreServer: confronti.testoLeggibile(compiledField.content),
                                //TASK-4b0592eb: a righe, con i loro a capo, per le colonne della finestra.
                                righeLocale: confronti.righeLeggibili(campoBox1.contents), righeServer: confronti.righeLeggibili(compiledField.content),
                                blocchi: confronti.blocchiDescrizioneDiversi(trattiDelCampo, compiledField.content, function (tag) {
                                    let stile = TestoTag.parseStile(tag);
                                    return stile != null && stile.isValid ? stile.name : tag;
                                }) });
                        }
                    }
                }
            });

            //cataloghiamo le foto presenti nel box1
            const risultati = await Promise.all(
                box1campi.map(async campo => {
                    if (campo.constructorName !== "Rectangle") return null;

                    //I20-1022: il clone della primaria non e' una foto del dato, e' nato nel documento:
                    //contarlo farebbe sembrare il box diverso da quello che dice il server.
                    if (Utility.eUnClone(campo.label)) return null;

                    if (
                        Utility.parseLabel(campo.label).startsWith(pluginMiddleware.getCampo("nomeFotoPrimaria") ?? "immagine") ||
                        Utility.parseLabel(campo.label).startsWith(pluginMiddleware.getCampo("nomeFotoSecondaria") ?? "foto_secondaria")
                    ) {
                        if (campo.graphics.length > 0) {
                            let fullPath = campo.graphics.item(0).itemLink.filePath;
                            let nomeFile = fullPath.split("/").pop();

                            if (checkMD5){
                                const res = await ReperimentoFoto.getLinkHash(campo);
    
                                return {
                                    tipo: "principale",
                                    data: {
                                        nomeFoto: nomeFile,
                                        hash: res.hash,
                                        mismatch: res.mismatch,
                                        missing: res.missing,
                                        //Dove punta il box quando il collegamento e' rotto.
                                        percorsoLink: res.percorsoLink
                                    }
                                };
                            }
                            else{
                                return {
                                    tipo: "principale",
                                    data: {
                                        nomeFoto: nomeFile
                                    }
                                };
                            }
                        }
                    }

                    if (Utility.parseLabel(campo.label).startsWith("foto_extra") || Utility.parseLabel(campo.label).startsWith("sfondo$")) {
                        if (campo.graphics.length > 0) {
                            let fullPath = campo.graphics.item(0).itemLink.filePath;
                            let nomeFile = fullPath.split("/").pop();
                            //I20-1068: con il nome del file si tiene la sigla della label
                            //(foto_extra$<sigla>$tipo_<n>): serve a riconoscere la stessa foto
                            //extra con l'immagine cambiata.
                            let classificato = NoRenderElementi.classificaLabel(campo.label, pluginMiddleware.getCampo("nomeFotoPrimaria"), pluginMiddleware.getCampo("nomeFotoSecondaria"));

                            return {
                                tipo: "extra",
                                data: nomeFile,
                                sigla: classificato != null ? classificato.chiave : "",
                                //I20-1070: tipo e tipo_N della label, per chi vuole tenere la foto nel dato.
                                tipoElemento: classificato != null ? classificato.tipo : null,
                                tipoFoto: NoRenderElementi.tipoFotoDellaLabel(campo.label)
                            };
                        }
                    }

                    return null;
                })
            );

            // separazione pulita
            listFotoBox1 = risultati
                .filter(x => x?.tipo === "principale")
                .map(x => x.data);

            listFotoExtraBox1 = risultati
                .filter(x => x?.tipo === "extra")
                .map(x => x.data);

            //I20-1068: le stesse foto extra del box, con la sigla accanto al nome del file.
            let extraNelBox = risultati
                .filter(x => x?.tipo === "extra")
                .map(x => ({ nome: x.data, sigla: x.sigla, tipoElemento: x.tipoElemento, tipoFoto: x.tipoFoto }));

            //controlliamo se nel box1 sono presenti i campi eliminati dai deletedFields
            deletedFields.forEach(deletedField => {
                if (!deletedField || deletedField == "") {
                    errors.push("Il campo eliminato " + deletedField + " non ha un label valido");
                    return;
                }
                let campoBox1 = box1campi.find(campo => campo.isValid && Utility.parseLabel(campo.label) == Utility.parseLabel(deletedField));
                if (campoBox1 != undefined) {
                    //se il campo eliminato è presente nel box1 allora lo aggiungiamo alle differenze
                    differenze.push({ label: Utility.parseLabel(deletedField), difference: "eliminato" });
                }
            });

            //controlliamo se le foto nel box1 sono le stesse di quelle in listFoto
            if (listFoto && listFoto.length > 0) {
                //Un for e non un forEach: con il collegamento rotto si attende la lettura dei Links.
                for (const foto of listFoto) {
                    if (foto.nomeFoto != "" && listFotoBox1.find(f => f.nomeFoto == foto.nomeFoto) == undefined) {
                        //I20-1073: come per i campi, con il nome del file per chiave (la scheda lo traduce nel
                        //codice della referenza, che e' la chiave delle foto in noRender).
                        var assenzaFoto = { label: foto.nomeFoto, difference: "foto mancante nel box: " + foto.nomeFoto, tipo: "mancante",
                            tipoElemento: NoRenderElementi.TIPO_FOTO, chiave: foto.nomeFoto };
                        if (NoRenderElementi.daSegnalareComeMancante(elementiNoRender, NoRenderElementi.TIPO_FOTO, foto.nomeFoto)) {
                            differenze.push(assenzaFoto);
                        }
                        else {
                            risolteNoRender.push(assenzaFoto);
                        }
                        //controlliamo se la foto c'è nella cartella di lavorazione
                        var path = /*pathLavorazione +*/ percorsoLinks + foto.nomeFoto;
                        try{
                            var fileBuffer = fs.readFileSync(path);
                        }
                        catch{
                            differenze.push({ label: foto.nomeFoto, difference: "foto mancante nella cartella di lavorazione: " + foto.nomeFoto });
                        }
                    }
                    else {
                        if (checkMD5) {
                            var fotoCorrispondente = listFotoBox1.find(f => f.nomeFoto == foto.nomeFoto);
                            if(fotoCorrispondente != null){
                                //Con il collegamento rotto si guarda se il file sta nei Links: e' li' che la
                                //scheda ricollega. Negli altri casi nessuna lettura in piu'.
                                var percorsoNeiLinks = percorsoLinks + foto.nomeFoto;
                                var fileNeiLinks = fotoCorrispondente.missing ? await ReperimentoFoto.esisteFile(percorsoNeiLinks) : false;
                                differenze.push(...confronti.segnalazioniFotoCollegata(foto, fotoCorrispondente, fileNeiLinks, percorsoNeiLinks));
                            }
                        }
                        else {
                            var path = /*pathLavorazione +*/ percorsoLinks + foto.nomeFoto;
                            try {
                                var fileBuffer = fs.readFileSync(path);
                            }
                            catch {
                                differenze.push({ label: foto.nomeFoto, difference: "foto mancante nella cartella di lavorazione: " + foto.nomeFoto });
                            }
                        }
                    }
                }
                listFotoBox1.forEach(foto => {
                    //I20-1231: il segnaposto si riconosce dal nome del file, il bollo dell'archivio o quello
                    //incorporato. Prima si confrontava l'oggetto foto con un nome, e non era mai vero.
                    let noFoto = pluginMiddleware.eSegnapostoFoto(foto.nomeFoto);
                    if ((!noFoto && !listFoto.find(f => f.nomeFoto == foto.nomeFoto)) || (noFoto && !listFoto.find(f => f.nomeFoto == ""))) {
                        differenze.push({ label: foto.nomeFoto, difference: "foto in più nel box: " + foto.nomeFoto });
                    }
                });
            }

            if (fotoExtra && fotoExtra.length > 0) {
                fotoExtra.forEach(foto => {
                    let fotoCorrispondente = listFotoExtraBox1.find(f => f == foto.nome);
                    if (fotoCorrispondente == undefined) {
                        //la foto la cerchiamo perchè anche se non è attiva potrebbe esserci, ma se non c'è non è un errore
                        if (!foto.attiva) {
                            return;
                        }
                        //I20-1068: stessa sigla nel box ma immagine diversa: una segnalazione sola, non
                        //una mancante e una in piu'.
                        var cambiata = confronti.fotoExtraConImmagineCambiata(foto, listFotoExtraBox1, extraNelBox, "foto extra");
                        if (cambiata != null) {
                            differenze.push(cambiata.differenza);
                            listFotoExtraBox1 = listFotoExtraBox1.filter(f => f != cambiata.nomeNelBox);
                            return;
                        }
                        var tipoExtra = foto.tipo == 3 ? NoRenderElementi.TIPO.logo : NoRenderElementi.TIPO.fotoExtra;
                        if (NoRenderElementi.daSegnalareComeMancante(elementiNoRender, tipoExtra, foto.sigla)) {
                            differenze.push({ label: foto.nome, difference: "foto extra mancante nel box: " + foto.nome,
                                tipo: "extraMancante", famiglia: "extra", sigla: foto.sigla, tipoElemento: tipoExtra, nome: foto.nome });
                        }
                    }
                    else {
                        //togliamo la foto dalla lista
                        listFotoExtraBox1 = listFotoExtraBox1.filter(f => f != fotoCorrispondente);
                    }
                });
            }

            if (fotoExtraAuto && fotoExtraAuto.length > 0) {
                //I20-1026: un logo che la regola disattiva del framework CSS vuole fuori da questo box
                //non e' mancante, e se c'e' ancora lo togliera' il prossimo fix: non si segnala.
                var disattivatiDallaForma = itemRef != null && typeof CssFramework !== "undefined"
                    ? CssFramework.disattivatiDallaForma(box1, itemRef, box1.geometricBounds).disattivati
                    : new Set();
                //I20-1140: i loghi con testo dichiarati dal plugin di agenzia.
                var loghiConTesto = typeof pluginMiddleware !== "undefined" && pluginMiddleware != null && typeof pluginMiddleware.getLoghiConTesto === "function"
                    ? pluginMiddleware.getLoghiConTesto()
                    : [];
                fotoExtraAuto.forEach(foto => {
                    if (disattivatiDallaForma.has(foto.sigla)) {
                        listFotoExtraBox1 = listFotoExtraBox1.filter(f => f != foto.nome && f != foto.sigla);
                        return;
                    }
                    if(foto.nome.includes(".idms")){
                        //cerchiamo nel box un elemento con questa etichetta
                        let campoBox1 = box1campi.find(campo => campo.isValid && Utility.parseLabel(campo.label).includes(foto.sigla));
                        if (campoBox1 == undefined) {
                            if (!foto.escluso) {
                                differenze.push({ label: foto.sigla, difference: "foto extraAuto mancante nel box: " + foto.sigla,
                                    tipo: "extraMancante", famiglia: "extraAuto", sigla: foto.sigla, tipoElemento: confronti.tipoElementoExtra(foto), nome: foto.nome });
                            }
                        }
                        else {
                            if (foto.escluso) {
                                differenze.push({ label: foto.sigla, difference: "foto extraAuto esclusa ma presente nel box: " + foto.sigla });
                            }
                            else {
                                //I20-1140: un logo che il plugin di agenzia dichiara con testo deve portare
                                //il testo del dato (il logo attributo italiano di Edro21 segue la descrizione).
                                let testoDiverso = confronti.differenzaTestoLogo(foto, campoBox1, itemRef, loghiConTesto);
                                if (testoDiverso != null) {
                                    differenze.push(testoDiverso);
                                }
                            }
                            //togliamo la foto dalla lista
                            listFotoExtraBox1 = listFotoExtraBox1.filter(f => f != foto.sigla);
                        }
                    }
                    else{
                        let fotoCorrispondente = listFotoExtraBox1.find(f => f == foto.nome);
                        if (foto.escluso) {
                            if (fotoCorrispondente != undefined) {
                                differenze.push({ label: foto.nome, difference: "foto extraAuto esclusa ma presente nel box: " + foto.nome });
                                listFotoExtraBox1 = listFotoExtraBox1.filter(f => f != fotoCorrispondente);
                            }
                        }
                        else {
                            if (fotoCorrispondente == undefined) {
                                //I20-1068: e' il caso della issue: il logo ha la stessa sigla ma l'immagine
                                //e' cambiata. Prima uscivano "mancante" e "in piu'" insieme.
                                var cambiata = confronti.fotoExtraConImmagineCambiata(foto, listFotoExtraBox1, extraNelBox, "foto extraAuto");
                                if (cambiata != null) {
                                    differenze.push(cambiata.differenza);
                                    listFotoExtraBox1 = listFotoExtraBox1.filter(f => f != cambiata.nomeNelBox);
                                }
                                else {
                                    differenze.push({ label: foto.nome, difference: "foto extraAuto mancante nel box: " + foto.nome,
                                        tipo: "extraMancante", famiglia: "extraAuto", sigla: foto.sigla, tipoElemento: confronti.tipoElementoExtra(foto), nome: foto.nome });
                                }
                            }
                            else {
                                //togliamo la foto dalla lista
                                listFotoExtraBox1 = listFotoExtraBox1.filter(f => f != fotoCorrispondente);
                            }
                        }
                    }
                });
            }

            //scorriamo listFotoExtraBox1, sono tutti elementi che non ci dovrebbero essere
            listFotoExtraBox1.forEach(foto => {
                //I20-1070: con sigla e tipo della label l'operatore puo' tenerla solo per questa lavorazione.
                let nelBox = extraNelBox.find(e => e.nome == foto);
                differenze.push({ label: foto, difference: "foto extra in più nel box originale: " + foto,
                    tipo: "extraInPiu", sigla: nelBox != null ? nelBox.sigla : "", tipoElemento: nelBox != null ? nelBox.tipoElemento : null,
                    tipoFoto: nelBox != null ? nelBox.tipoFoto : 0, nome: foto });
            });

            //I20-968, caso opposto: l'elemento e' in noRender ma nel documento qualcuno lo ha
            //rimesso visibile. Qui la segnalazione serve: il box non rispetta piu' la scelta.
            if (elementiNoRender && elementiNoRender.length > 0) {
                var nomePrimariaBox = pluginMiddleware.getCampo("nomeFotoPrimaria");
                var nomeSecondariaBox = pluginMiddleware.getCampo("nomeFotoSecondaria");

                box1campi.forEach(campo => {
                    var classificatoCampo = NoRenderElementi.classificaLabel(campo.label, nomePrimariaBox, nomeSecondariaBox);
                    if (classificatoCampo == null) {
                        return;
                    }
                    if (NoRenderElementi.daSegnalareComeRiattivato(elementiNoRender, classificatoCampo.tipo, classificatoCampo.chiave, campo.visible)) {
                        differenze.push({
                            label: classificatoCampo.chiave,
                            difference: NoRenderElementi.segnalazioneElementoRiattivato(classificatoCampo.chiave)
                        });
                    }
                });
            }

        } catch (error) {
            console.error(error);
            errors.push("Errore durante la pre analisi: " + error.message);
        }

        return {
            differenze: differenze,
            errors: errors,
            risolteNoRender: risolteNoRender
        };
    },

    /// Legge il documento e ne fa una mappa: quali referenze stanno in quali
    /// box, a quale pagina. Con simplified torna la versione ridotta al necessario.
    /// I20-1124: la mappa delle versioni precedenti, pagina per pagina, nella stessa forma della
    /// mappa dell'impaginato ma senza foto e descrizioni: al Report Integrita' serve sapere dove
    /// stanno e di quale presenza sono. nomiPagine, se c'e', limita alle pagine del report.
    mappaturaVersioniPrecedenti(nomiPagine = null) {
        const mappa = {};
        try {
            const trovati = VersionePrecedente.gruppiConDnaSulLivello(docInLavorazione, VersionePrecedente.NOME_LIVELLO, Utility.getDnaOfBox, nomiPagine);
            trovati.forEach(t => {
                const gruppo = t.gruppo;
                const dna = t.dna;
                mappa[t.pagina] = mappa[t.pagina] || [];
                mappa[t.pagina].push({
                    ref: gruppo,
                    refId: gruppo.id,
                    codice: dna.codice,
                    codiceGruppo: dna.codice_gruppo,
                    idRec: dna.idRec != null && dna.idRec !== "" && !isNaN(parseInt(dna.idRec)) ? parseInt(dna.idRec) : null,
                    idLavRec: DnaBox.idLavRecDi(dna),
                    bounds: gruppo.geometricBounds,
                    pagina: t.pagina,
                    paginaAttuale: t.pagina,
                    versionePrecedente: true,
                    match: false,
                    foto: [],
                    stato: 1
                });
            });
        }
        catch (e) {
            console.error("Code CNF-90 Mappatura delle versioni precedenti non riuscita: " + e);
        }
        return mappa;
    },

    /// TASK-19c18841: le pagine di un intervallo come "1,3-5": [1, 3, 4, 5], senza ripetizioni, o
    /// l'errore che dice quale pezzo non va. Le stesse regole di MenaboController.PagineDellIntervallo:
    /// un estremo che non e' un numero, piu' di un trattino o un intervallo al contrario non sono
    /// pagine, e nemmeno un testo vuoto. Restituisce { pagine, errore }, con errore null se va bene.
    ///
    /// Prima lo svuotamento e la mappa leggevano l'intervallo ciascuno per conto suo, e tutti e due
    /// lasciavano passare "13-11" (o "11--13") come nessuna pagina, senza errore. La mappa, senza
    /// pagine, mappava tutto il documento: il 26/10/2026 la pre-analisi e le sync hanno lavorato su
    /// tutte le pagine, lo svuotamento su nessuna, e il Plugin ha scritto "Svuotamento completato".
    pagineDellIntervallo(testo) {
        const intero = testo == null ? "" : String(testo).trim();
        if (intero === "") {
            return { pagine: [], errore: "nessuna pagina indicata" };
        }
        const pagine = [];
        for (const blocco of intero.split(",")) {
            const estremi = blocco.split("-").map(e => e.trim());
            const numeri = estremi.every(e => /^\d+$/.test(e));
            const da = numeri ? parseInt(estremi[0], 10) : NaN;
            const a = numeri ? parseInt(estremi[estremi.length - 1], 10) : NaN;
            if (estremi.length > 2 || !numeri || da > a) {
                return { pagine: [], errore: "'" + blocco.trim() + "' non e' una pagina o un intervallo di pagine valido (come 3 o 3-5)" };
            }
            for (let pagina = da; pagina <= a; pagina++) {
                if (pagine.indexOf(pagina) < 0) {
                    pagine.push(pagina);
                }
            }
        }
        return { pagine: pagine, errore: null };
    },

    async mappaturaImpaginato(pag = null, infoDescrizione = false, simplified = false){
        try{
            let mappa = {};
            //scorriamo tutte le pagine, e creiamo un oggetto pagina che poi andremo a compilare, i parametri della pagina sono due, name (ovvero il nome della pagina) e gruppi ([] ovvero un array di gruppi)
            //per ogni pagina scorriamo i suoi gruppi e su ognuno usiamo la funzione di utility getDnaOfBox per ottenere il dna del box
            //poi se il risultato non è nullo creiamo un nuovo oggeto da mettere nell'array gruppi della pagina
            //l'oggetto è composto da ref che è il val[0] del dna, codice che è il val[1] del dna, codiceGruppo che è il val[2] del dna e infine stato che per ora varrà 0
            //poi aggiungiamo l'oggetto alla pagina e alla fine della pagina la aggiungiamo alla mappa

            let pagine = [];
            if (pag != null) {
                //TASK-19c18841: pagine indicate ma non valide non diventano "tutto il documento".
                const letto = this.pagineDellIntervallo(pag);
                if (letto.errore != null) {
                    messaggioUtente("Code CNF-003: Pagine da mappare non valide: " + letto.errore, "Error", false);
                    return;
                }
                pagine = letto.pagine;
            }


            if (isNaN(pag)) {
                try {
                    pag = parseInt(pag);
                }
                catch (e) {
                    console.error("Pagina non valida");
                    return;
                }
            }
            if (pagine.length == 0) {
                pagine = docInLavorazione.pages;
                for (let i = 0; i < pagine.length; i++) {
                    let pagina = pagine.item(i);
                    let gruppi = [];
                    let gruppiPagina = pagina.groups;
                    for (let j = 0; j < gruppiPagina.length; j++) {
                        let gruppo = gruppiPagina.item(j);
                        if (gruppo.itemLayer.name.toLowerCase() != "inpagina") {
                            continue;
                        }
                        let dna = Utility.getDnaOfBox(gruppo);
                        if (dna != null) {
                            //se infoDescrizione è true allora cerchiamo nel gruppo un textFrame con label descrizione e se lo troviamo copiamo il suo content in una variabile
                            let descrizione = "";
                            let foto = [];
                            if (infoDescrizione) {
                                for (let k = 0; k < gruppo.textFrames.length; k++) {
                                    if (Utility.parseLabel(gruppo.textFrames.item(k).label).toLowerCase().startsWith("descrizione")) {
                                        descrizione = gruppo.textFrames.item(k).contents;
                                        break;
                                    }
                                }
                            }

                            if (!simplified) {
                                //cerchiamo le foto nel gruppo, se sono presenti le aggiungiamo ad un array foto
                                for (let k = 0; k < gruppo.rectangles.length; k++) {
                                    let rect = gruppo.rectangles.item(k);

                                    //I20-986: cosa sia quel rettangolo lo decide un posto solo. Qui
                                    //la stessa lettura era scritta due volte, una per quando si mappa
                                    //tutto il documento e una per le pagine scelte, e le due copie
                                    //erano divergenti: la seconda non registrava il codice della foto.
                                    let riconosciuta = RicollegaEsiti.fotoDallaLabel(
                                        Utility.parseLabel(rect.label),
                                        pluginMiddleware.getCampo("nomeFotoPrimaria"),
                                        pluginMiddleware.getCampo("nomeFotoSecondaria"));

                                    if (riconosciuta != null && rect.graphics.length > 0) {
                                        let fullPath = rect.graphics.item(0).itemLink.filePath;
                                        let nomeFile = fullPath.split("/").pop();
                                        foto.push({
                                            nomeFoto: nomeFile,
                                            element: rect,
                                            statoSelezione: riconosciuta.statoSelezione,
                                            codiceFoto: riconosciuta.codiceFoto
                                        });
                                    }
                                }
                            }
                            let gruppoObj = {
                                ref: gruppo,
                                refId: gruppo.id,
                                codice: dna.codice,
                                codiceGruppo: dna.codice_gruppo,
                                idRec: dna.idRec != null && dna.idRec !== "" && !isNaN(parseInt(dna.idRec)) ? parseInt(dna.idRec) : null,
                                idLavRec: DnaBox.idLavRecDi(dna),
                                bounds: gruppo.geometricBounds,
                                pagina: pagina.name,
                                paginaAttuale: pagina.name,
                                infoDescrizione: infoDescrizione ? descrizione : null,
                                match: false,
                                foto: foto, //array di oggetti con nomeFoto, elemento e statoSelezione
                                stato: 1, //di base finchè non fa match si considera da sostituire
                                //gli stati sono:
                                //0 -> da non modificare
                                //1 -> da sostituire
                                //2 -> sostituito
                            };
                            gruppi.push(gruppoObj);
                        }
                    }
                    mappa[pagina.name] = gruppi;
                    console.log("Pagina " + pagina.name + " completata");
                }
            }
            else if (pagine.length > 0) {
                //prendiamo la pagina con il numero corrispondente a quello passato come parametro
                for (let i = 0; i < pagine.length; i++) {
                    let gruppi = [];

                    let nomePagina = pagine[i];
                    let pagina = docInLavorazione.pages.itemByName(nomePagina.toString());
                    if (pagina == null || !pagina.isValid) {
                        continue;
                    }
                    let gruppiPagina = pagina.groups;
                    for (let j = 0; j < gruppiPagina.length; j++) {
                        let gruppo = gruppiPagina.item(j);
                        if (gruppo.itemLayer.name.toLowerCase() != "inpagina") {
                            continue;
                        }
                        let dna = Utility.getDnaOfBox(gruppo);
                        if (dna != null) {
                            let descrizione = "";
                            let foto = [];
                            if (infoDescrizione) {
                                for (let k = 0; k < gruppo.textFrames.length; k++) {
                                    if (Utility.parseLabel(gruppo.textFrames.item(k).label).toLowerCase().startsWith("descrizione")) {
                                        descrizione = gruppo.textFrames.item(k).contents;
                                        break;
                                    }
                                }
                            }

                            if (!simplified) {
                                //cerchiamo le foto nel gruppo, se sono presenti le aggiungiamo ad un array foto
                                for (let k = 0; k < gruppo.rectangles.length; k++) {
                                    let rect = gruppo.rectangles.item(k);

                                    //I20-986: cosa sia quel rettangolo lo decide un posto solo. Qui
                                    //la stessa lettura era scritta due volte, una per quando si mappa
                                    //tutto il documento e una per le pagine scelte, e le due copie
                                    //erano divergenti: la seconda non registrava il codice della foto.
                                    let riconosciuta = RicollegaEsiti.fotoDallaLabel(
                                        Utility.parseLabel(rect.label),
                                        pluginMiddleware.getCampo("nomeFotoPrimaria"),
                                        pluginMiddleware.getCampo("nomeFotoSecondaria"));

                                    if (riconosciuta != null && rect.graphics.length > 0) {
                                        let fullPath = rect.graphics.item(0).itemLink.filePath;
                                        let nomeFile = fullPath.split("/").pop();
                                        foto.push({
                                            nomeFoto: nomeFile,
                                            element: rect,
                                            statoSelezione: riconosciuta.statoSelezione,
                                            codiceFoto: riconosciuta.codiceFoto
                                        });
                                    }
                                }
                            }

                            let gruppoObj = {
                                ref: gruppo,
                                refId: gruppo.id,
                                codice: dna.codice,
                                codiceGruppo: dna.codice_gruppo,
                                idRec: dna.idRec != null && dna.idRec !== "" && !isNaN(parseInt(dna.idRec)) ? parseInt(dna.idRec) : null,
                                idLavRec: DnaBox.idLavRecDi(dna),
                                bounds: gruppo.geometricBounds,
                                puntoCentrale: [gruppo.geometricBounds[1] + (gruppo.geometricBounds[3] - gruppo.geometricBounds[1]) / 2, gruppo.geometricBounds[0] + (gruppo.geometricBounds[2] - gruppo.geometricBounds[0]) / 2],
                                pagina: pagina.name,
                                paginaAttuale: pagina.name,
                                infoDescrizione: infoDescrizione ? descrizione : null,
                                match: false,
                                foto: foto, //array di oggetti con nomeFoto, elemento e statoSelezione
                                stato: 1, //di base finchè non fa match si considera da sostituire
                                //gli stati sono:
                                //0 -> da non modificare
                                //1 -> da sostituire
                                //2 -> sostituito
                            };
                            gruppi.push(gruppoObj);
                        }
                    }
                    mappa[pagina.name] = gruppi;
                }
            }
            console.log(mappa);

            //ordiniamo la mappa basandoci sui bounds dei gruppi
            //l'ordinamento segue tre regole, ogni pagina ordina i suoi elementi
            //l'ordinamento da priorità alla y e poi alla x
            //se la y di due gruppi ha una differenza inferiore a +/- 5 px allora si ordina per x

            for (let key in mappa) {
                mappa[key].sort((a, b) => {
                    // Calcola la differenza assoluta in Y
                    const diffY = Math.abs(a.bounds[0] - b.bounds[0]);

                    // Se la differenza in Y è 5 o meno, considerali uguali e confronta la X
                    if (diffY <= 5) {
                        return a.bounds[1] - b.bounds[1];
                    }

                    // Altrimenti ordina normalmente per Y
                    return a.bounds[0] - b.bounds[0];
                });
            }

            return mappa;

        }
        catch (error) {
            console.error("Errore durante la mappatura dell'impaginato: " + error);
            messaggioUtente("Code CNF-004: Errore durante la mappatura dell'impaginato: " + error, "error");
            return null;
        }
    },

    semplificazioneMappaImpaginato(mappa){
        let listaPagine = [];
        for (let key in mappa) {
            let paginaObj = {
                nomePagina: key,
                codiciConId: []
            };
            mappa[key].forEach(gruppo => {
                var codice = gruppo != null && gruppo.codiceGruppo != null ? gruppo.codiceGruppo.toString() : "";
                var idRec = gruppo != null && gruppo.idRec != null && !isNaN(parseInt(gruppo.idRec))
                    ? parseInt(gruppo.idRec)
                    : 0;

                if (codice === "") {
                    return;
                }

                //TASK-22d7fad2: un box derivato ha lo stesso codice e lo stesso idRec dell'originale:
                //la sua voce porta l'idLavRec, e non e' un doppione di quella dell'originale.
                var idLavRec = DnaBox.idLavRecDi(gruppo);

                var exists = paginaObj.codiciConId.some(c => c.codice === codice && parseInt(c.idRec) === idRec && DnaBox.idLavRecDi(c) === idLavRec);
                if (!exists) {
                    var voce = { codice: codice, idRec: idRec };
                    if (idLavRec > 0) {
                        voce.idLavRec = idLavRec;
                    }
                    paginaObj.codiciConId.push(voce);
                }
            });
            listaPagine.push(paginaObj);
        }

        var lista = {
            listRefPerPagina: listaPagine
        }

        return lista;
    },

    /// I20-1068: una foto extra che il server vuole nel box e che per nome di file non c'e'. Se nel
    /// box c'e' un elemento con la stessa sigla - la label e' foto_extra$<sigla>$tipo_<n> - e un
    /// file diverso, non sono due foto, una mancante e una in piu': e' la stessa foto con
    /// l'immagine cambiata, e la segnalazione e' una sola, con i due nomi.
    ///
    /// foto e' la voce del server ({ nome, sigla }), nomiNelBox i file del box non ancora
    /// spiegati da un'altra foto, extraNelBox [{ nome, sigla }] di tutte le foto extra del box,
    /// prefisso il nome della famiglia nel testo ("foto extra", "foto extraAuto").
    /// Torna null se nel box non c'e' nessun elemento con quella sigla, altrimenti
    /// { differenza, nomeNelBox }: nomeNelBox e' il file del box da non contare piu' fra quelli
    /// in piu'. Non guarda InDesign: si prova sotto Node.
    fotoExtraConImmagineCambiata(foto, nomiNelBox, extraNelBox, prefisso) {
        var sigla = foto != null && foto.sigla != null ? String(foto.sigla) : "";
        if (sigla === "" || !Array.isArray(extraNelBox)) {
            return null;
        }
        var nomi = Array.isArray(nomiNelBox) ? nomiNelBox : [];
        var stessaSigla = extraNelBox.find(e => e != null && String(e.sigla == null ? "" : e.sigla) === sigla &&
            e.nome != foto.nome && nomi.includes(e.nome));
        if (stessaSigla == null) {
            return null;
        }

        return {
            nomeNelBox: stessaSigla.nome,
            differenza: {
                label: sigla,
                difference: prefisso + " con immagine diversa da quella del server: nel box " + stessaSigla.nome + ", sul server " + foto.nome,
                //I20-1070: quello che serve alla finestra delle differenze per tenere l'immagine
                //del box o ricollegare quella del server.
                tipo: "immagineExtraCambiata",
                famiglia: prefisso === "foto extraAuto" ? "extraAuto" : "extra",
                sigla: sigla,
                tipoElemento: confronti.tipoElementoExtra(foto),
                nomeNelBox: stessaSigla.nome,
                nomeServer: foto.nome
            }
        };
    },

    /// I20-1140: la differenza sul testo di un logo idms, o null. Il plugin di agenzia dichiara in
    /// loghiConTesto ([{ sigla, keyInRecordInTracciato }]) i loghi che portano un testo del dato: per
    /// Edro21 il logo attributo italiano, con "prodotto<br>italiano" in logo_attributo_it. Il testo del
    /// logo nel box e' quello del suo primo riquadro di testo. Un logo non dichiarato, un dato senza
    /// quel campo o un logo senza riquadro di testo non si confrontano. Non guarda InDesign oltre
    /// all'elemento ricevuto: si prova sotto Node.
    differenzaTestoLogo(foto, elementoNelBox, itemRef, loghiConTesto) {
        var sigla = foto != null && foto.sigla != null ? String(foto.sigla) : "";
        if (sigla === "" || itemRef == null || !Array.isArray(loghiConTesto)) {
            return null;
        }
        var voce = loghiConTesto.find(v => v != null && v.sigla === sigla);
        if (voce == null || itemRef[voce.keyInRecordInTracciato] == null) {
            return null;
        }
        var nelBox = confronti.testoDelLogoNelBox(elementoNelBox);
        if (nelBox == null) {
            return null;
        }
        var atteso = String(itemRef[voce.keyInRecordInTracciato]);
        if (confronti.testoLogoConfrontabile(nelBox) === confronti.testoLogoConfrontabile(atteso)) {
            return null;
        }
        return {
            label: sigla,
            difference: "testo del logo " + sigla + " diverso dal dato: nel box \"" + confronti.testoLogoInRiga(nelBox)
                + "\", nel dato \"" + confronti.testoLogoInRiga(atteso) + "\""
        };
    },

    /// I20-1140: il testo del primo riquadro di testo di un logo idms (o del riquadro stesso), null
    /// se non ne ha o non si legge.
    testoDelLogoNelBox(elemento) {
        try {
            if (elemento == null) {
                return null;
            }
            if (elemento.textFrames != null && elemento.textFrames.length > 0) {
                var riquadro = elemento.textFrames.item(0);
                return riquadro != null && riquadro.contents != null ? String(riquadro.contents) : null;
            }
            return typeof elemento.contents === "string" ? elemento.contents : null;
        }
        catch (e) {
            return null;
        }
    },

    /// I20-1140: un testo di logo come si confronta: "<br>" e i ritorni a capo di InDesign valgono
    /// come a capo, le righe vuote e gli spazi in piu' non contano, e nemmeno le maiuscole (il logo
    /// le mette con lo stile).
    testoLogoConfrontabile(testo) {
        return String(testo == null ? "" : testo)
            .replace(/<br\s*\/?>/gi, "\n")
            .split(/\r\n|\r|\n/)
            .map(riga => riga.replace(/\s+/g, " ").trim())
            .filter(riga => riga !== "")
            .join("\n")
            .toLowerCase();
    },

    /// I20-1140: un testo di logo su una riga, per la segnalazione: gli a capo diventano " / ".
    testoLogoInRiga(testo) {
        return String(testo == null ? "" : testo)
            .replace(/<br\s*\/?>/gi, "\n")
            .split(/\r\n|\r|\n/)
            .map(riga => riga.trim())
            .filter(riga => riga !== "")
            .join(" / ");
    },

    /// I20-1070: il tipo di elemento del box di una foto extra del dato: tipo 3 (TipoFoto.Logo)
    /// e' un logo, il resto una foto extra. E' lo stesso tipo di noRender e del meta.
    tipoElementoExtra(foto) {
        return foto != null && foto.tipo == 3 ? NoRenderElementi.TIPO.logo : NoRenderElementi.TIPO.fotoExtra;
    },

    /* ---------- I20-1081: il tipo di box diverso da quello del dato ---------- */

    /// Il codice del box che il dato chiede: codiceBox o, se vuoto, la combinazione assegnata, come
    /// fa l'impaginazione quando sceglie il box modello. "" se il dato non lo dice.
    codiceBoxAtteso(record) {
        if (record == null) {
            return "";
        }
        const codice = record.codiceBox != null ? String(record.codiceBox).trim() : "";
        if (codice !== "") {
            return codice;
        }
        return record.combinazioneAssegnata != null ? String(record.combinazioneAssegnata).trim() : "";
    },

    /// La differenza fra il box impaginato, che ha per label il codice del box modello da cui e'
    /// nato, e il box che il dato chiede. null se coincidono o se uno dei due codici manca: senza
    /// codice non si segnala a indovinare. Non ha scelte: si risolve reimpaginando con il dato.
    differenzaCodiceBox(labelDelBox, record) {
        const nelBox = labelDelBox != null ? String(labelDelBox).trim() : "";
        const atteso = confronti.codiceBoxAtteso(record);
        if (nelBox === "" || atteso === "" || nelBox === atteso) {
            return null;
        }
        return { label: "Tipo di box", difference: "diverso fra box e dato", tipo: "codiceBox",
            valoreLocale: nelBox, valoreServer: atteso };
    },

    /// Le differenze gravi, da mostrare in evidenza: per ora il tipo di box diverso dal dato.
    eDifferenzaGrave(diff) {
        return diff != null && diff.tipo === "codiceBox";
    },

    /// I20-1071: il testo di un campo compilato come lo legge una persona: senza i tag di stile
    /// (<A.DES_descr_nome_SC>...</A.DES_descr_nome_SC>), senza i tratti _$Hidden che nel box non
    /// ci sono, con <br>, i ritorni a capo e i caratteri di controllo di InDesign come spazio, e
    /// gli spazi compattati. Vale anche per il contenuto di un campo InDesign, che tag non ne ha.
    testoLeggibile(testo) {
        if (testo == null) {
            return "";
        }
        let leggibile = String(testo);
        leggibile = leggibile.replace(/<([^>]*_\$Hidden)>[\s\S]*?<\/\1>/g, "");
        leggibile = leggibile.replace(/<br\s*\/?>/gi, " ");
        //Un tag di chiusura diventa uno spazio: due tratti di stile uno dietro l'altro non si incollano.
        leggibile = leggibile.replace(/<\/[^>]+>/g, " ");
        leggibile = leggibile.replace(/<[^>]+>/g, "");
        leggibile = leggibile.replace(/[\u0000-\u001f\u2028\u2029]/g, " ");
        return leggibile.replace(/\s+/g, " ").trim();
    },

    /// TASK-4b0592eb: come testoLeggibile, ma a righe: gli a capo restano. Vanno a capo <br>, il
    /// ritorno di paragrafo e l'a capo forzato di InDesign; dentro ogni riga gli spazi si compattano,
    /// e le righe vuote non ci sono. Lista vuota per un testo vuoto.
    righeLeggibili(testo) {
        if (testo == null) {
            return [];
        }
        let leggibile = String(testo);
        leggibile = leggibile.replace(/<([^>]*_\$Hidden)>[\s\S]*?<\/\1>/g, "");
        leggibile = leggibile.replace(/<br\s*\/?>/gi, "\n");
        leggibile = leggibile.replace(/<\/[^>]+>/g, " ");
        leggibile = leggibile.replace(/<[^>]+>/g, "");
        leggibile = leggibile.replace(/\r\n|\r|\u2028|\u2029/g, "\n");
        leggibile = leggibile.replace(/[\u0000-\u0009\u000b-\u001f]/g, " ");
        return leggibile.split("\n").map(r => r.replace(/\s+/g, " ").trim()).filter(r => r !== "");
    },

    /// TASK-4b0592eb: i due valori di una differenza in colonne, Box e Server, riga per riga:
    /// [[box, server], ...], con "" dove un valore ha meno righe dell'altro. Le righe sono quelle
    /// della differenza (righeLocale, righeServer) o, se non le porta, il valore su una riga; un valore
    /// vuoto e' "(vuoto)". Null se la differenza non ha valori (non presente, eliminato, foto).
    righeAConfronto(diff) {
        if (diff == null || (diff.valoreLocale == null && diff.valoreServer == null)) {
            return null;
        }
        const righe = function (elenco, valore) {
            let lista = Array.isArray(elenco)
                ? elenco.map(r => String(r))
                : (valore == null || String(valore) === "" ? [] : [String(valore)]);
            return lista.length > 0 ? lista : ["(vuoto)"];
        };
        const box = righe(diff.righeLocale, diff.valoreLocale);
        const server = righe(diff.righeServer, diff.valoreServer);
        const coppie = [];
        for (let i = 0; i < Math.max(box.length, server.length); i++) {
            coppie.push([i < box.length ? box[i] : "", i < server.length ? server[i] : ""]);
        }
        return coppie;
    },

    /// I20-1071: i due valori di una differenza, pronti per la riga: null se la differenza non
    /// li porta (non presente, eliminato, foto). Oltre massimo caratteri il testo si abbrevia con
    /// i puntini, e l'intero va nel suggerimento.
    valoriDifferenza(diff, massimo = 120) {
        if (diff == null || (diff.valoreLocale == null && diff.valoreServer == null)) {
            return null;
        }
        const prepara = function (valore) {
            const intero = valore == null ? "" : String(valore);
            const abbreviato = intero.length > massimo;
            return {
                intero: intero,
                breve: abbreviato ? intero.substring(0, massimo - 1).replace(/\s+$/, "") + "…" : intero,
                abbreviato: abbreviato
            };
        };
        return { locale: prepara(diff.valoreLocale), server: prepara(diff.valoreServer) };
    },

    /// I20-1088: se il cliente non vuole che un meta dei testi si segnali per la sola versione del
    /// record cambiata (ignoraVersioneMeta nella configurazione del plugin). Fuori da InDesign, o
    /// senza middleware, la versione si controlla.
    ignoraVersioneMeta() {
        return typeof pluginMiddleware !== "undefined" && pluginMiddleware != null
            && typeof pluginMiddleware.getIgnoraVersioneMeta === "function"
            && pluginMiddleware.getIgnoraVersioneMeta() === true;
    },

    /// I20-1088: i meta dei testi del box da verificare, come differenze della finestra della scheda
    /// e del Report Integrita' (origine "meta"). Il server li restituisce col record, sotto
    /// testiDalBox: il testo del meta, il valore originale e la versione registrati, il contenuto
    /// che il server compone ora e la versione attuale del record. Un meta e' da verificare se il
    /// server compone altro rispetto al valore originale, o se il record ha cambiato versione (la
    /// lista ricaricata, anche con lo stesso valore). La versione non conta se il cliente la ignora
    /// o se il meta non l'ha registrata (i meta di prima). Il meta intanto continua a valere: e'
    /// l'operatore a decidere se e' decaduto.
    differenzeDeiMeta(record, ignoraVersione = confronti.ignoraVersioneMeta()) {
        const stati = record != null && Array.isArray(record.testiDalBox) ? record.testiDalBox : [];
        const differenze = [];
        stati.forEach(function (stato) {
            if (stato == null || stato.label == null || String(stato.label) === "" || stato.allineato === true) {
                return;
            }
            const originale = stato.contenutoServer == null ? "" : String(stato.contenutoServer);
            const attuale = stato.contenutoServerAttuale == null ? "" : String(stato.contenutoServerAttuale);
            const valoreCambiato = originale !== attuale;
            const versioneCambiata = ignoraVersione !== true && stato.versione != null && stato.versioneAttuale != null
                && Number(stato.versione) !== Number(stato.versioneAttuale);
            if (!valoreCambiato && !versioneCambiata) {
                return;
            }
            //La label come quella delle altre differenze del campo (senza la chiave dopo il $),
            //cosi' nella finestra il meta sta nel riquadro del suo campo; il campo intero va al server.
            const campo = String(stato.label);
            const label = typeof Utility !== "undefined" && Utility != null && typeof Utility.parseLabel === "function"
                ? Utility.parseLabel(campo)
                : campo.split("$")[0];
            differenze.push({
                label: label,
                campo: campo,
                difference: valoreCambiato
                    ? "meta da verificare: il server compone un testo diverso da quello di quando si e' tenuto il box"
                    : "meta da verificare: la lista e' stata ricaricata (versione " + stato.versione + ", ora " + stato.versioneAttuale + ")",
                tipo: "metaDaVerificare",
                origine: "meta",
                motivo: valoreCambiato ? "valore" : "versione",
                contenutoMeta: stato.contenuto == null ? "" : String(stato.contenuto),
                contenutoServer: originale,
                contenutoServerAttuale: attuale
            });
        });
        return differenze;
    },

    /// I20-1088: i tre valori di un meta da verificare, leggibili e abbreviati come in
    /// valoriDifferenza: il testo del meta, il valore originale e quello che il server compone ora.
    /// Elenco vuoto se la differenza non e' un meta.
    valoriDelMeta(diff, massimo = 120) {
        if (diff == null || diff.tipo !== "metaDaVerificare") {
            return [];
        }
        return [
            ["Nel meta", diff.contenutoMeta],
            ["Originale", diff.contenutoServer],
            ["Sul server", diff.contenutoServerAttuale]
        ].map(function (coppia) {
            const intero = confronti.testoLeggibile(coppia[1]);
            const abbreviato = intero.length > massimo;
            return {
                etichetta: coppia[0],
                intero: intero,
                breve: abbreviato ? intero.substring(0, massimo - 1).replace(/\s+$/, "") + "…" : intero,
                abbreviato: abbreviato
            };
        });
    },

    /// TASK-b3d784d0: gli stili di carattere che vogliono dire "nessuno stile": [Nessuno] (InDesign in
    /// italiano), [None] (in inglese), lo stile NESSUNO che il Plugin applica al suo posto quando il
    /// documento ce l'ha (TestoTag), e lo stile vuoto.
    STILI_SENZA_STILE: ["[nessuno]", "[none]", "nessuno"],

    stileNessuno(nome) {
        const testo = nome == null ? "" : String(nome).trim().toLowerCase();
        return testo === "" || confronti.STILI_SENZA_STILE.indexOf(testo) >= 0;
    },

    /// TASK-b3d784d0: il testo di un campo del box ricomposto come il dato del server, per la preanalisi:
    /// ogni tratto dentro il tag del suo stile di carattere, <stile>testo</stile>, e il testo senza stile
    /// ([Nessuno]) senza tag, come il testo che il dato riporta fuori dai tag. Prima finiva dentro
    /// <[Nessuno]>, e un campo che il server manda senza stile risultava sempre diverso.
    /// tratti come TestoTag.trattiDiStileDelCampo ({ nome, contenuto }). Il testo si scorre carattere per
    /// carattere: il tag si apre sul primo carattere che conta, e un tratto di soli spazi non ne apre
    /// nessuno (I20-995). decodifica come decodeSpecialCharacters.
    ricomponiTratti(tratti, decodifica) {
        const decodifica_ = typeof decodifica === "function" ? decodifica : (c => confronti.decodeSpecialCharacters(c));
        let stringa = "";
        //Lo stile dell'ultimo carattere scritto (null se senza stile, undefined prima del primo) e il tag aperto.
        let corrente = undefined;
        let tagAperto = null;

        (tratti || []).forEach(function (tratto) {
            if (tratto == null) {
                return;
            }
            const stile = confronti.stileNessuno(tratto.nome) ? null : String(tratto.nome);
            const testo = tratto.contenuto == null ? "" : tratto.contenuto;

            for (let i = 0; i < testo.length; i++) {
                const carattere = testo[i];
                let chParsed = decodifica_(carattere);
                //se il character content non è una stringa continua
                if ((typeof chParsed !== 'string' && typeof carattere !== 'string') || chParsed.trim() === '') {
                    continue;
                }
                else if (typeof chParsed !== 'string') {
                    chParsed = chParsed.contents;
                }

                if (stile !== corrente) {
                    if (tagAperto != null) {
                        stringa += `</${tagAperto}>`;
                        tagAperto = null;
                    }
                    corrente = stile;
                    if (stile != null) {
                        stringa += `<${stile}>`;
                        tagAperto = stile;
                    }
                }

                stringa += chParsed;
            }
        });

        // Chiudi l'ultimo tag aperto
        if (tagAperto != null) {
            stringa += `</${tagAperto}>`;
        }
        return stringa;
    },

    /// I20-1090: dove sta la differenza fra la descrizione del box e quella del server: nelle
    /// quattro descrizioni fondamentali, negli altri tratti (gli stili che non sono fondamentali,
    /// come le bruciature di Coop), o in entrambi. trattiBox come li legge TestoTag.trattiDiStileDelCampo
    /// ({ nome, nomeCompleto, contenuto }), trattiServer come TestoTag.parseContent ({ stile, content });
    /// fondamentaleDi(stile) dice a quale descrizione porta uno stile ("descrizione1".."descrizione4")
    /// o null. Gli stili si confrontano senza gruppo, i testi senza spazi, a capo e <br>, e i tratti
    /// nascosti del server non contano: nel box non ci sono.
    dovePortaLaDescrizione(trattiBox, trattiServer, fondamentaleDi) {
        const senzaGruppo = function (stile) {
            const testo = stile == null ? "" : String(stile);
            const punto = testo.lastIndexOf(".");
            return punto >= 0 ? testo.substring(punto + 1) : testo;
        };
        const pulito = function (testo) {
            return String(testo == null ? "" : testo)
                .replace(/<br\s*\/?>/gi, "")
                .replace(/[\u2018\u2019]/g, "'")
                .replace(/[\s\u0000-\u001f\u2028\u2029]/g, "");
        };
        const fondamentale = function (stile) {
            const trovata = typeof fondamentaleDi === "function" ? fondamentaleDi(stile) : null;
            return trovata == null || trovata === "" ? null : String(trovata);
        };
        const riassumi = function (tratti) {
            const fondamentali = {};
            const altri = [];
            tratti.forEach(function (tratto) {
                const testo = pulito(tratto.testo);
                if (testo === "") {
                    return;
                }
                const quale = fondamentale(tratto.stile);
                if (quale != null) {
                    fondamentali[quale] = (fondamentali[quale] || "") + testo;
                }
                else {
                    altri.push(tratto.stile + ":" + testo);
                }
            });
            return { fondamentali: fondamentali, altri: altri.join("|") };
        };

        const box = riassumi((trattiBox || []).filter(t => t != null).map(function (t) {
            return { stile: senzaGruppo(t.nomeCompleto != null && t.nomeCompleto !== "" ? t.nomeCompleto : t.nome), testo: t.contenuto };
        }));
        const server = riassumi((trattiServer || []).filter(t => t != null && !String(t.stile || "").endsWith("_$Hidden")).map(function (t) {
            return { stile: senzaGruppo(t.stile), testo: t.content };
        }));

        const quali = new Set(Object.keys(box.fondamentali).concat(Object.keys(server.fondamentali)));
        let fondamentaliDiverse = false;
        quali.forEach(function (quale) {
            if ((box.fondamentali[quale] || "") !== (server.fondamentali[quale] || "")) {
                fondamentaliDiverse = true;
            }
        });
        return { fondamentali: fondamentaliDiverse, altri: box.altri !== server.altri };
    },

    /// I20-1143: i blocchi di un contenuto composto dal server, nell'ordine: uno per tag,
    /// { stile, testo }, con il testo com'e' dentro il tag. I tratti nascosti (_$Hidden) non ci
    /// sono, come nel box, e nemmeno il testo fuori dai tag, che non porta a nessuno stile.
    blocchiDelContenuto(contenuto) {
        const blocchi = [];
        const testo = contenuto == null ? "" : String(contenuto);
        const regola = /<([^<>\/][^<>]*)>([\s\S]*?)<\/\1>/g;
        let trovato;

        while ((trovato = regola.exec(testo)) !== null) {
            const stile = trovato[1].trim();
            if (stile === "" || stile.endsWith("_$Hidden")) {
                continue;
            }
            blocchi.push({ stile: stile, testo: trovato[2] });
        }
        return blocchi;
    },

    /// TASK-4b0592eb: il testo di un blocco del server come lo mostra una casella della scheda: <br>
    /// e gli a capo di InDesign come a capo, senza tag.
    testoDelBlocco(testo) {
        return String(testo == null ? "" : testo)
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<[^>]+>/g, "")
            .replace(/\r\n|\r|\u2028|\u2029/g, "\n");
    },

    /// TASK-4b0592eb: per l'anteprima della descrizione del server nella scheda ref: dato lo stile di
    /// ogni casella, nell'ordine (con o senza cartella), il testo che il server compone per quello
    /// stile. La k-esima casella di uno stile prende il k-esimo blocco di quello stile; "" se il
    /// server non ne ha. Gli stili si confrontano senza cartella, come nel giallo delle caselle.
    testiDelServerPerCaselle(stili, contenutoServer) {
        const senzaCartella = function (stile) {
            const parti = String(stile == null ? "" : stile).split(".");
            return parti[parti.length - 1];
        };
        const perStile = {};
        confronti.blocchiDelContenuto(contenutoServer).forEach(function (blocco) {
            const nome = senzaCartella(blocco.stile);
            (perStile[nome] = perStile[nome] || []).push(confronti.testoDelBlocco(blocco.testo));
        });
        const usati = {};
        return (stili || []).map(function (stile) {
            const nome = senzaCartella(stile);
            const quale = usati[nome] || 0;
            usati[nome] = quale + 1;
            const blocchi = perStile[nome] || [];
            return quale < blocchi.length ? blocchi[quale] : "";
        });
    },

    /// I20-1143: quali blocchi della descrizione del box non corrispondono a quelli del server,
    /// con le regole con cui la preanalisi giudica il campo: il blocco del box per il nome dello
    /// stile senza gruppo, quello del server per il nome dello stile del documento che il tag
    /// indica (nomeDelloStile, come parseStile; senza, il tag senza gruppo), i testi senza spazi,
    /// a capo, <br> e "°", con gli apostrofi uguagliati. Un blocco di soli spazi non conta, e i
    /// blocchi con lo stesso stile valgono insieme. Restituisce { diversi, mancanti, ordineDiverso }:
    /// diversi gli stili del box che il server non ha o ha con un altro testo, mancanti quelli del
    /// server che nel box non ci sono, ordineDiverso se coincidono tutti ma in un altro ordine.
    blocchiDescrizioneDiversi(trattiBox, contenutoServer, nomeDelloStile) {
        const pulito = function (testo) {
            return String(testo == null ? "" : testo)
                .replace(/[’']/g, "'")
                .replace(/°/g, "")
                .replace(/<br\s*\/?>|\s+/gi, "");
        };
        const senzaGruppo = function (stile) {
            const punto = stile.lastIndexOf(".");
            return punto >= 0 ? stile.substring(punto + 1) : stile;
        };
        const risolvi = typeof nomeDelloStile === "function" ? nomeDelloStile : senzaGruppo;
        const raggruppa = function (blocchi) {
            const testi = {};
            const ordine = [];
            blocchi.forEach(function (blocco) {
                const testo = pulito(blocco.testo);
                if (testo === "") {
                    return;
                }
                testi[blocco.stile] = (testi[blocco.stile] || "") + testo;
                if (ordine[ordine.length - 1] !== blocco.stile) {
                    ordine.push(blocco.stile);
                }
            });
            return { testi: testi, ordine: ordine };
        };

        //TASK-b3d784d0: il testo senza stile ([Nessuno]) non e' un blocco, come il testo fuori dai tag del server.
        const box = raggruppa((trattiBox || []).filter(t => t != null && !confronti.stileNessuno(t.nome)).map(function (t) {
            return { stile: String(t.nome == null ? "" : t.nome), testo: t.contenuto };
        }));
        const server = raggruppa(confronti.blocchiDelContenuto(contenutoServer).map(function (b) {
            const nome = risolvi(b.stile);
            return { stile: String(nome == null || nome === "" ? b.stile : nome), testo: b.testo };
        }));

        const diversi = Object.keys(box.testi).filter(s => server.testi[s] !== box.testi[s]);
        const mancanti = Object.keys(server.testi).filter(s => box.testi[s] == null);
        const ordineDiverso = diversi.length === 0 && mancanti.length === 0 && box.ordine.join("|") !== server.ordine.join("|");

        return { diversi: diversi, mancanti: mancanti, ordineDiverso: ordineDiverso };
    },

    /// I20-1143: il testo con cui il contenuto composto dal server riporta ciascuna descrizione
    /// fondamentale: { descrizione1: testo, ... }, i blocchi della stessa fondamentale uniti
    /// nell'ordine. fondamentaleDi(stile) come in dovePortaLaDescrizione; normalizza, se c'e', si
    /// applica a ogni testo (nel Plugin Utility.replaceAllSpecialCharacters, la stessa dei campi
    /// della scheda). Una fondamentale che il contenuto non riporta non c'e'.
    testiDelleFondamentali(contenutoServer, fondamentaleDi, normalizza) {
        const testi = {};

        confronti.blocchiDelContenuto(contenutoServer).forEach(function (blocco) {
            const quale = typeof fondamentaleDi === "function" ? fondamentaleDi(blocco.stile) : null;
            if (quale == null || quale === "") {
                return;
            }
            const testo = typeof normalizza === "function" ? normalizza(blocco.testo) : blocco.testo;
            testi[quale] = (testi[quale] || "") + (testo == null ? "" : String(testo));
        });
        return testi;
    },

    /// I20-1143: le descrizioni fondamentali che l'esportazione ha alterato: quelle il cui testo
    /// nel contenuto composto dal server e' diverso da quello in archivio (archivio[0..3], come lo
    /// usa la scheda) anche togliendo spazi, a capo e <br>. Cosi' i separatori che gli export
    /// aggiungono ai bordi (Coop uno spazio davanti, Edro21 un a capo in coda) non bastano, mentre
    /// un testo cambiato, nascosto o tolto si'. Senza contenuto non si giudica: nessuna.
    fondamentaliAlterateDaEsportazione(contenutoServer, archivio, fondamentaleDi, normalizza) {
        if (contenutoServer == null || String(contenutoServer) === "") {
            return [];
        }
        const pulito = function (testo) {
            const normale = typeof normalizza === "function" ? normalizza(testo == null ? "" : String(testo)) : testo;
            return String(normale == null ? "" : normale)
                .replace(/<br\s*\/?>|\$br/gi, "")
                .replace(/[\s\u0000-\u001f\u2028\u2029]/g, "");
        };
        const composte = confronti.testiDelleFondamentali(contenutoServer, fondamentaleDi, null);
        //Nessun blocco che porti a una fondamentale: gli stili dell'agenzia non si riconoscono, e
        //dire alterate tutte e quattro bloccherebbe la scheda per un difetto di configurazione.
        if (Object.keys(composte).length === 0) {
            return [];
        }

        return ["descrizione1", "descrizione2", "descrizione3", "descrizione4"].filter(function (quale, indice) {
            const inArchivio = Array.isArray(archivio) ? archivio[indice] : null;
            return pulito(composte[quale]) !== pulito(inArchivio);
        });
    },

    decodeSpecialCharacters(text) {
        var originalText = text;
        var textString = text.toString();

        textString = textString
            // Pseudo-tag testuali che vuoi rimuovere o trasformare
            .replace(/<br>/gi, "\n")
            .replace(/<\[Paragrafo base\]>/gi, '')
            .replace(/<\/\[Paragrafo base\]>/gi, '')

            // Simboli speciali da InDesign (se presenti come testo, non come oggetti)
            .replace(/DOUBLE_RIGHT_QUOTE/g, '"')
            .replace(/DOUBLE_LEFT_QUOTE/g, '"')
            .replace(/SINGLE_RIGHT_QUOTE/g, "'")
            .replace(/SINGLE_LEFT_QUOTE/g, "'")
            .replace(/DOUBLE_STRAIGHT_QUOTE/g, '"')
            .replace(/SINGLE_STRAIGHT_QUOTE/g, "'")
            .replace(/FORCED_LINE_BREAK/g, "\n")

            // HTML entities standard
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&amp;/g, "&")
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'");

        if (textString != originalText.toString()) {
            return textString;
        }
        else {
            return originalText;
        }

    },
    /// Le foto del dato da confrontare con il box, una volta ciascuna: le secondarie da
    /// membriGruppoFoto (statoSelezione 2) e la foto della referenza (Foto.Nome), con i loro hash.
    /// E' la stessa lista che usa l'impaginazione (indexNew, i dati del primario).
    /// La primaria viaggia dentro membriGruppoFoto insieme alle secondarie, con statoSelezione 1
    /// (AgenziaLib, getFotoSecondarieDelGruppo): prendere tutti i membri e poi Foto.Nome la metteva
    /// due volte, e ogni sua segnalazione nella finestra delle differenze usciva doppia. Un nome
    /// ripetuto si tiene una volta sola: il confronto cerca le foto per nome.
    fotoDelDatoDaConfrontare(record) {
        var lista = [];
        var nomi = {};
        var aggiungi = function (nomeFoto, hash) {
            var nome = nomeFoto == null ? "" : String(nomeFoto);
            if (nome === "" || nomi[nome]) {
                return;
            }
            nomi[nome] = true;
            lista.push({ nomeFoto: nome, hash: hash });
        };
        if (record == null) {
            return lista;
        }
        (Array.isArray(record.membriGruppoFoto) ? record.membriGruppoFoto : []).forEach(function (membro) {
            if (membro != null && membro.statoSelezione == 2) {
                aggiungi(membro.nomeFoto, membro.hash);
            }
        });
        aggiungi(record["Foto.Nome"], record["Foto.Hash"]);
        return lista;
    },
    /// Le differenze per una foto del dato che nel box c'e' con lo stesso nome, dall'esito del
    /// link (getLinkHash) e dalla presenza del file nella cartella Links:
    /// - collegamento rotto (LINK_MISSING) e file nei Links: una sola differenza, tipo linkRotto,
    ///   "foto da ricollegare", con il percorso nei Links per il ricollegamento dalla finestra
    ///   della scheda (i percorsi non si mostrano: all'operatore basta sapere che va ricollegata);
    /// - collegamento rotto e file assente: foto mancante nella cartella di lavorazione;
    /// - stesso nome e impronta diversa da quella di Istanta (tutte e due presenti): sul server c'e'
    ///   una nuova versione della foto, e la scheda lo dice con parole sue invece del generico
    ///   "non corrispondente" (IST-642);
    /// - altrimenti la regola di sempre: link non aggiornato o impronta mancante, non corrispondente.
    /// Prima un collegamento rotto diventava "mancante nella cartella" anche col file nei Links, e
    /// siccome senza file l'hash e' nullo usciva anche "non corrispondente": due segnalazioni per
    /// una causa sola, e la prima sbagliata.
    /// Prefisso della differenza "stesso nome, file diverso da quello di Istanta" (IST-642): la
    /// usano anche schedaRef e schedaFoto per offrire gli stessi pulsanti di "non corrispondente".
    NUOVA_VERSIONE_SUL_SERVER: "è stata caricata una nuova versione di questa foto sul server:",

    /// IST-643: la differenza "nuova versione della foto sul server", riconosciuta dalla sua dicitura,
    /// per mostrarla in blu nella scheda e nel Report Integrita': non e' un errore del box, e' una
    /// novita' del server.
    eNuovaVersioneSulServer(diff) {
        return diff != null && typeof diff.difference === "string"
            && diff.difference.startsWith(confronti.NUOVA_VERSIONE_SUL_SERVER);
    },

    segnalazioniFotoCollegata(foto, esitoLink, fileNeiLinks, percorsoNeiLinks) {
        var nome = foto == null || foto.nomeFoto == null ? "" : String(foto.nomeFoto);
        var esito = esitoLink || {};
        if (esito.missing) {
            if (fileNeiLinks) {
                return [{
                    label: nome, difference: "foto da ricollegare: " + nome, tipo: "linkRotto", nomeFoto: nome,
                    percorsoNeiLinks: percorsoNeiLinks == null ? "" : String(percorsoNeiLinks)
                }];
            }
            return [{ label: nome, difference: "foto mancante nella cartella di lavorazione: " + nome }];
        }
        var hashBox = esito.hash ? String(esito.hash).toUpperCase() : null;
        var hashDato = foto != null && foto.hash ? String(foto.hash).toUpperCase() : null;
        if (hashBox != null && hashDato != null && hashDato != hashBox) {
            return [{ label: nome, difference: confronti.NUOVA_VERSIONE_SUL_SERVER + " " + nome }];
        }
        if (esito.mismatch || hashDato != hashBox) {
            return [{ label: nome, difference: "foto non corrispondente nel box: " + nome }];
        }
        return [];
    },
};

module.exports = confronti;
