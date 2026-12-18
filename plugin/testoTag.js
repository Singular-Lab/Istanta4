/// I20-1012: il testo dei campi con i suoi stili, uscito da utility.js.
///
/// I tag sono i nomi degli stili di carattere scritti nel testo, <StileA>ciao</StileA>: il Plugin
/// li legge da un campo (componiStringTagFromInndTextFrame), li scrive in un campo
/// (applicaTagStringToInndTextFrame), li scompone (parseContent). Qui stanno anche gli stili
/// annidati, i tratti di stile di un campo, la ricerca di uno stile per nome in tutte le cartelle
/// del documento (trovaStile, "Nome" o "Cartella.Nome") e la direzione in cui un campo cresce
/// quando il testo non ci sta.
///
/// Gli altri file lo chiamano TestoTag.X, come globale dichiarata da indexNew.js. Usa Utility
/// come globale anche lui, per parseLabel e replaceAllSpecialCharacters: utility.js importa
/// questo file, e un require al contrario creerebbe un ciclo.
///
/// SI CARICA SOTTO NODE, anche se parla con InDesign. Delle costanti di InDesign servono solo
/// FitOptions e NestedStyleDelimiters, e si chiedono con indesign() dentro le due funzioni che le
/// usano: cosi' parseContent, trimDescrizione, parseStile e parseObjStile si provano chiamandole,
/// le ultime due con un documento finto. Il resto si prova in collaudo.
//Si chiede al momento della chiamata: in testa al file, sotto Node il modulo non si caricherebbe.
function indesign() { return require('indesign'); }

const TestoTag = {
    /// I20-1233: un pezzo di testo pronto da scrivere in un campo di InDesign. I caratteri speciali
    /// letti dai box come parole (FORCED_LINE_BREAK, DOUBLE_LEFT_QUOTE, ...) tornano caratteri, con la
    /// stessa tabella di Utility.replaceAllSpecialCharacters.
    testoDaScrivere: function(testo)
    {
        if (testo == null) return "";
        return Utility.replaceAllSpecialCharacters(String(testo));
    },

    /// Scompone un testo con i tag, <StileA>ciao</StileA><StileB>mondo</StileB>, in
    /// [{ stile, content }]. Senza un tag in testa il testo e' un pezzo solo, senza stile. Un tag
    /// non chiuso ferma la lettura e lascia un pezzo che lo dice.
    parseContent: function(content)
    {
        let result=[];
        let tagInLettura="";
        let inxLettura=0;

        //Controllo subito se il primo carattere è un tag altrimenti significa cheil contenuto non è taggettizzato
        if (content[0]!='<')
        {
            result.push({stile:"", content:content});
            return result;
        }    


        for (let i=0; i<content.length; i++)
        {
            //I20-1012: qui c'era un console.log per ogni carattere del testo, su ogni campo.

            if (content[i]=='<')
            {
                if (tagInLettura=="")
                {
                    //tag aperto
                    
                    let inxChiusuraTagApertura=content.indexOf(">", i);
                    
                    let tagName = content.substring(i+1, inxChiusuraTagApertura);
                    tagInLettura=tagName
                    
                    //i=inxChiusuraTagApertura;
                    inxLettura = inxChiusuraTagApertura;+1;

                    //Cerco la chiusura 
                    let keyTagChiuso="</"+tagInLettura+">";
                    let inxChiusuraTag = content.indexOf(keyTagChiuso, inxLettura);
                    if (inxChiusuraTag<0)
                    {
                        //Error
                        result.push({stile:tagName, content:"No found end of tag "+ tagName});
                        break;
                    }
                    else
                    {
                        tagInLettura="";

                        //guardiamo se subito dopo la chiusura del tag c'è \n, se c'è aggiungeremo al substring lo \n
                        let valText = content.substring(inxLettura+1, inxChiusuraTag);
                        valText = Utility.replaceAllSpecialCharacters(valText);

                        if (content[inxChiusuraTag+keyTagChiuso.length] == '\n')
                        {
                            //Aggiungo \n
                            result.push({stile:tagName, content:valText + "\n"});
                        }
                        else{
                            //Aggiungo il contenuto senza \n
                            result.push({stile:tagName, content:valText});
                        }
                        //Mi sposto all'indice dopo la chiusura del tag per iniziare a leggere il prossimo
                        i=((inxChiusuraTag+keyTagChiuso.length)-1);//-1 perchè poi al cisclo dopo prima di entrare fa i++
                        //inxLettura = i;
                    }

                }
                else
                {
                    // //let inxChiusuraTagChiusura=content.indexOf(">", inxLettura);
                    // let keyTagChiuso="</"+tagInLettura+">";
                    // let inxChiusuraTagChiusura=content.indexOf(keyTagChiuso, inxLettura);
                    // let tagName = content.substring(i+1, inxChiusuraTagChiusura+keyTagChiuso.length);
                    // if (tagName!="/"+tagInLettura)
                    // {
                    //     result.push({stile:"", content:"error"});
                    // }

                    // i=inxChiusuraTagChiusura;
                    // inxLettura=i+1;
                    // tagInLettura="";
                }
            }
            // else    
            //     result[result.length-1].content += content[i];   
            

        }

        return result;

    },
    /// Il contrario di applicaTagStringToInndTextFrame: legge un campo di InDesign e ne scrive il
    /// testo con i tag, un tag a ogni cambio di stile di carattere.
    componiStringTagFromInndTextFrame: function(tf)
    {
        let lastStyle="";
        let stringaFormata="";
        for (let t=0; t<tf.characters.length; t++)
        {
            let ch = tf.characters.item(t);
            let style = ch.appliedCharacterStyle.name;
            if (style!=lastStyle)
            {  
                if (lastStyle!="")
                {  
                    stringaFormata +="</" + lastStyle +  ">";
                }

                stringaFormata +="<" + style +  ">";
            }
            
            stringaFormata += TestoTag.testoDelCarattere(ch.contents);

            lastStyle=style;

        }

        if (lastStyle!="")
            stringaFormata +="</" + lastStyle +  ">";

        return stringaFormata;
    },

    /// TASK-8494bdb7: un carattere speciale di InDesign letto da solo (l'apostrofo, le virgolette,
    /// il pallino, il grado) arriva con il suo nome, e in Correggo4 si e' visto
    /// «DIMMIDISISINGLE_STRAIGHT_QUOTE». Il nome torna carattere con la tabella dei caratteri
    /// speciali di Utility, la stessa delle scritture nel box (testoDaScrivere). FORCED_LINE_BREAK
    /// resta il nome: e' cosi' che l'a capo forzato arriva a Correggo4 e torna nel box (I20-1151,
    /// I20-1233). Un carattere vero e' lungo uno: resta com'era.
    testoDelCarattere: function(contenuto)
    {
        const testo = "" + contenuto;
        if (testo.length <= 1 || testo === "FORCED_LINE_BREAK") {
            return testo;
        }
        return Utility.replaceAllSpecialCharacters(testo);
    },

    // Prende una stringa tipo: <StyleA>ciao</StyleA><StyleB>mondo</StyleB>
    // e la scrive nel textFrame applicando i characterStyle corretti ai range di testo.
    // NOTA: i "tag" devono chiamarsi ESATTAMENTE come i Character Style in InDesign.
    applicaTagStringToInndTextFrame: function (tf, taggedString, boxBounds) {
        const { FitOptions } = indesign();
        try{
            if (!tf || !tf.isValid) return false;
            if (taggedString == null) return false;
    
            // --- parser semplice a stack: supporta annidamenti e testo libero ---
            function parseTaggedString(str) {
                let tokens = [];
                let i = 0;
    
                while (i < str.length) {
                    // trova prossimo tag
                    let lt = str.indexOf("<", i);
                    if (lt === -1) {
                        // solo testo finale
                        if (i < str.length) tokens.push({ type: "text", value: str.slice(i) });
                        break;
                    }
    
                    // testo prima del tag
                    if (lt > i) {
                        tokens.push({ type: "text", value: str.slice(i, lt) });
                    }
    
                    let gt = str.indexOf(">", lt + 1);
                    if (gt === -1) {
                        // tag rotto -> tutto testo
                        tokens.push({ type: "text", value: str.slice(lt) });
                        break;
                    }
    
                    let tagBody = str.slice(lt + 1, gt).trim();
                    if (tagBody.length === 0) {
                        i = gt + 1;
                        continue;
                    }
    
                    if (tagBody[0] === "/") {
                        tokens.push({ type: "close", name: tagBody.slice(1).trim() });
                    } else {
                        tokens.push({ type: "open", name: tagBody });
                    }
    
                    i = gt + 1;
                }
    
                return tokens;
            }
    
            // --- normalizza ritorni a capo a \r (InDesign) ---
            function normalizeIndesignBreaks(s) {
                if (s == null) return "";
                return String(s).replace(/\r\n/g, "\r").replace(/\n/g, "\r");
            }
    
            // --- ricostruisce testo + segmenti con style attivo ---
            function buildSegments(tokens) {
                let fullText = "";
                let segments = []; // {start,end,styleName}
    
                let styleStack = []; // stack di styleName
                let cursor = 0;
    
                for (let k = 0; k < tokens.length; k++) {
                    let tok = tokens[k];
    
                    if (tok.type === "open") {
                        styleStack.push(tok.name);
                        continue;
                    }
    
                    if (tok.type === "close") {
                        // chiusura: pop fino a quel nome (tollerante)
                        for (let s = styleStack.length - 1; s >= 0; s--) {
                            if (styleStack[s] === tok.name) {
                                styleStack.splice(s, 1);
                                break;
                            }
                        }
                        continue;
                    }
    
                    if (tok.type === "text") {
                        //let txt = normalizeIndesignBreaks(tok.value);
                        //I20-1233: l'a capo forzato letto dal box arriva come la parola FORCED_LINE_BREAK
                        //(componiStringTagFromInndTextFrame): qui si rimette a capo, come gli altri
                        //caratteri speciali. Prima finiva nel box scritto per intero.
                        let txt = TestoTag.testoDaScrivere(tok.value);
                        if (txt.length === 0) continue;
    
                        let activeStyle = styleStack.length > 0 ? styleStack[styleStack.length - 1] : null;

                        if (activeStyle && activeStyle.includes("$Hidden")) {
                            continue;
                        }
    
                        let start = cursor;
                        fullText += txt;
                        cursor += txt.length;
                        let end = cursor;
    
                        if (activeStyle) {
                            segments.push({ start: start, end: end, styleName: activeStyle });
                        }
                    }
                }
    
                return { fullText: fullText, segments: segments };
            }
    
            //prendiamo le misure originali del text frame
            let tfBounds = tf.geometricBounds;
            //prendiamo l'allineamento verticale del text frame
            let allineamento = tf.textFramePreferences.verticalJustification.toString();

            let overflowDirection = this.getDefaultOverflowDirection(tf);

            //cerchiamo in agenzia getOverflowDirection per vedere se c'è una configurazione specifica per questo text frame
            if (pluginMiddleware.getOverflowDirection) {
                let overflowDirectionCustom = pluginMiddleware.getOverflowDirection(tf);
                if (overflowDirectionCustom) {
                    overflowDirection.vertical = overflowDirectionCustom.vertical;
                    overflowDirection.horizontal = overflowDirectionCustom.horizontal;
                    overflowDirection.ancoraOrizzontale = overflowDirectionCustom.ancoraOrizzontale || "";
                }
            }

            let tokens = parseTaggedString(String(taggedString));
            let built = buildSegments(tokens);
    
            //impostiamo lo stile del textFrame a nessuno
            let nessCharStyle=docInLavorazione.characterStyles.item("NESSUNO");
            //let nessCharStyleSys=docInLavorazione.characterStyles.item("[Nessuno]");
            if (!nessCharStyle.isValid)
            {
                nessCharStyle=docInLavorazione.characterStyles.item("[Nessuno]");
            }
            var invalidareStileDiCarattere = pluginMiddleware.getCampo("invalidareStileDiCarattere") !== null ? pluginMiddleware.getCampo("invalidareStileDiCarattere") : false;

            if (invalidareStileDiCarattere){
                tf.characters.everyItem().appliedCharacterStyle = nessCharStyle;
            }
    
            //TASK-141f1746: una casella ruotata, lei o un suo contenitore, riceve solo testo e stili.
            //Prima si guardava absoluteRotationAngle, che dentro un gruppo ruotato vale 0: nel BOX101
            //di Edro21 il prezzo, ruotato di 5 gradi con rect_prezzi, veniva allargato al box (InDesign
            //gli azzerava l'inset), adattato e rimesso, e scendeva di 17 mm sotto il suo "€".
            let ruotata = this.casellaRuotata(tf);

            //allarghiamo il textframe alle dimensioni del box (con un margine di 1mm)
            let margine = 1; //mm
            if (!ruotata) {
                tf.geometricBounds = [boxBounds[0]+margine, boxBounds[1]+margine, boxBounds[2]-margine, boxBounds[3]-margine];
            }
            // scrivi testo "pulito" nel frame
            tf.contents = built.fullText;
    
            // applica stili ai range
            //Uno stile di carattere che nel documento non c'e' non si salta in silenzio: il tratto
            //prenderebbe la formattazione che il riquadro aveva prima (il segnaposto del modello), e la
            //descrizione uscirebbe con gli stili spostati senza che nessuno se ne accorga. Prende lo
            //stile nessuno, e il box riceve una segnalazione con i nomi degli stili mancanti.
            let stiliMancanti = [];
            //TASK-bdf482dc: se due cartelle hanno uno stile con lo stesso nome, vince quella del box.
            let preferite = TestoTag.cartelleDelBoxDi(tf);
            for (let i = 0; i < built.segments.length; i++) {
                let seg = built.segments[i];
                let st = this.parseStile(seg.styleName, false, preferite);
                if (!st) {
                    if (stiliMancanti.indexOf(seg.styleName) < 0) {
                        stiliMancanti.push(seg.styleName);
                    }
                    st = nessCharStyle;
                }
    
                try {
                    // characters.itemByRange accetta indici inclusivi
                    let from = seg.start;
                    let to = seg.end - 1;
                    if (to < from) continue;
    
                    tf.characters.itemByRange(from, to).appliedCharacterStyle = st;
                } catch (e) {
                    // ignora errori sui range
                }
            }

            if (stiliMancanti.length > 0 && typeof addSegnalazione === "function") {
                let campo = String(tf.label || "").split("$")[0];
                addSegnalazione("Code TTG-01 Stili di carattere non trovati nel documento: " + stiliMancanti.join(", ") + (campo !== "" ? " (campo " + campo + ")" : ""),
                    "warning", 2, true, ["TTG-01", "orange"], "stili_mancanti_" + campo);
            }

            // if(built.segments.length==0 && invalidareStileDiCarattere){
            //     //se non ci sono segmenti con stili applicati, applichiamo lo stile nessuno a tutto il testo
            //     tf.characters.itemByRange(0, tf.characters.length - 1).appliedCharacterStyle = nessCharStyleSys;
            // }

            if (ruotata) {
                return true;
            }

            //controlliamo che overflow sono supportati, 
            // se non è supportato vertical rimettiamo l'altezza originale
            // se non è supportato horizontal rimettiamo la larghezza originale
            if (!overflowDirection.vertical) {
                //ripristino altezza originale
                tf.geometricBounds = [tfBounds[0], tf.geometricBounds[1], tfBounds[2], tf.geometricBounds[3]];
            }
            if (!overflowDirection.horizontal) {
                //ripristino larghezza originale
                tf.geometricBounds = [tf.geometricBounds[0], tfBounds[1], tf.geometricBounds[2], tfBounds[3]];
            }

            //Facciamo il fit del text frame al contenuto
            tf.parentStory.recompose();
            tf.fit(FitOptions.FRAME_TO_CONTENT);
    
    
            var newTfBounds = tf.geometricBounds;
    
            //controlliamo separatamente larghezza e altezza tra newTfBounds e TfBounds
            // se altezza tf > altezza newTf allora ripristiniamo i bounds verticali originali
            // se larghezza tf > larghezza newTf allora ripristiniamo i bounds orizzontali originali
            // se altezza newTf > tf dovremo spostare il textframe per ancorarlo dove era prima, per farlo leggiamo allineamento per capire 
            // come è allineato il testo, se è allineato in alto non c'è niente da fare
            // se è allineato in basso dobbiamo spostare il textframe per farlo coincidere con il bordo inferiore originale senza modificare l'altezza
            // se è allineato al centro dobbiamo spostare il textframe per farlo coincidere con il centro originale
    
            let altezzaOriginale = tfBounds[2] - tfBounds[0];
            let larghezzaOriginale = tfBounds[3] - tfBounds[1];
            let altezzaNuova = newTfBounds[2] - newTfBounds[0];
            let larghezzaNuova = newTfBounds[3] - newTfBounds[1];
    
            if (altezzaOriginale > altezzaNuova) {
                //ripristino altezza originale
                tf.geometricBounds = [tfBounds[0], newTfBounds[1], tfBounds[2], newTfBounds[3]];
            }
            else {
                //dobbiamo spostare il textframe per ancorarlo dove era prima
                if (allineamento == "TOP_ALIGN") {
                    //la linea di base del testo va rimessa a quella originale
                    tf.geometricBounds = [tfBounds[0], newTfBounds[1], tfBounds[0] + altezzaNuova, newTfBounds[3]];
                }
                else if (allineamento == "BOTTOM_ALIGN") {
                    //dobbiamo spostare il textframe per farlo coincidere con il bordo inferiore originale senza modificare l'altezza               
                    tf.geometricBounds = [tfBounds[2] - altezzaNuova, newTfBounds[1], tfBounds[2], newTfBounds[3]];
                }
                else if (allineamento == "CENTER_ALIGN") {
                    //dobbiamo spostare il textframe per farlo coincidere con il centro originale, l'altezza si usa quella del newTfBounds
                    let centroOriginale = tfBounds[0] + altezzaOriginale / 2;
                    tf.geometricBounds = [centroOriginale - altezzaNuova / 2, newTfBounds[1], centroOriginale + altezzaNuova / 2, newTfBounds[3]];
                }
            }
    
            if (larghezzaOriginale > larghezzaNuova) {
                //ripristino larghezza originale
                tf.geometricBounds = [tf.geometricBounds[0], tfBounds[1], tf.geometricBounds[2], tfBounds[3]];
            }
            else {
                //Il campo e' cresciuto in orizzontale: se la configurazione lo aggancia a un bordo, quel
                //bordo resta dov'era nel modello (boundsOrizzontaliDopoOverflow).
                let orizzontali = this.boundsOrizzontaliDopoOverflow(tfBounds, tf.geometricBounds, overflowDirection.ancoraOrizzontale);
                if (orizzontali != null) {
                    tf.geometricBounds = [tf.geometricBounds[0], orizzontali[0], tf.geometricBounds[2], orizzontali[1]];
                }
            }

            //occupiamoci di eventuali sforamenti dai bounds del box

            if (tf.visibleBounds[0] < boxBounds[0] - 0.05) {
                tf.move(undefined, [0, boxBounds[0] - tf.visibleBounds[0]]);
                console.warn(`Elemento '${Utility.parseLabel(tf.label)}' spostato verso il basso per rientrare nei limiti della griglia.`);
                //mandiamo il messaggioUtente solo il margine di spostamento è superiore a 1
                if(Math.abs(boxBounds[0] - tf.visibleBounds[0]) > 1){
                    messaggioUtente(`Code TLY-01 Elemento '${Utility.parseLabel(tf.label)}' spostato verso il basso per rientrare nei limiti della griglia. Verificare le dimensioni dell'elemento.`, "warning");
                }
            }
            if (tf.visibleBounds[1] < boxBounds[1] - 0.05) {
                tf.move(undefined, [boxBounds[1] - tf.visibleBounds[1], 0]);
                console.warn(`Elemento '${Utility.parseLabel(tf.label)}' spostato verso destra per rientrare nei limiti della griglia.`);
                if(Math.abs(boxBounds[1] - tf.visibleBounds[1]) > 1){
                    messaggioUtente(`Code TLY-02 Elemento '${Utility.parseLabel(tf.label)}' spostato verso destra per rientrare nei limiti della griglia. Verificare le dimensioni dell'elemento.`, "warning");
                }
            }
            if (tf.visibleBounds[2] > boxBounds[2] + 0.05) {
                tf.move(undefined, [0, boxBounds[2] - tf.visibleBounds[2]]);
                console.warn(`Elemento '${Utility.parseLabel(tf.label)}' spostato verso l'alto per rientrare nei limiti della griglia.`);
                if(Math.abs(boxBounds[2] - tf.visibleBounds[2]) > 1){
                    messaggioUtente(`Code TLY-03 Elemento '${Utility.parseLabel(tf.label)}' spostato verso l'alto per rientrare nei limiti della griglia. Verificare le dimensioni dell'elemento.`, "warning");
                }
            }
            if (tf.visibleBounds[3] > boxBounds[3] + 0.05) {
                tf.move(undefined, [boxBounds[3] - tf.visibleBounds[3], 0]);
                console.warn(`Elemento '${Utility.parseLabel(tf.label)}' spostato verso sinistra per rientrare nei limiti della griglia.`);
                if(Math.abs(boxBounds[3] - tf.visibleBounds[3]) > 1){
                    messaggioUtente(`Code TLY-04 Elemento '${Utility.parseLabel(tf.label)}' spostato verso sinistra per rientrare nei limiti della griglia. Verificare le dimensioni dell'elemento.`, "warning");
                }
            }
    
            return true;

        }
        catch(ex){
            messaggioUtente("Code TLY-05: Errore generico durante l'applicazione degli stili al textframe: " + ex, "error");
            console.error(ex);
            return false;
        }
        
    },

    /// I bordi orizzontali [sinistra, destra] di un campo cresciuto in larghezza, secondo l'aggancio
    /// della configurazione (campiSoggettiAOverflow, w): "right" tiene il bordo sinistro del modello e
    /// cresce verso destra, "left" tiene il bordo destro e cresce verso sinistra. Senza aggancio null:
    /// il campo resta dove l'ha lasciato l'adattamento al contenuto, come prima.
    boundsOrizzontaliDopoOverflow(boundsOriginali, boundsNuovi, ancora) {
        let larghezza = boundsNuovi[3] - boundsNuovi[1];
        if (ancora === "right") {
            return [boundsOriginali[1], boundsOriginali[1] + larghezza];
        }
        if (ancora === "left") {
            return [boundsOriginali[3] - larghezza, boundsOriginali[3]];
        }
        return null;
    },

    /// Da che parte puo' crescere un campo quando il testo non ci sta, secondo la sua etichetta: la
    /// descrizione in verticale, ogni altro campo in orizzontale.
    /// TASK-141f1746: gli angoli di rotazione di una casella e dei suoi contenitori, fino allo spread.
    /// Un oggetto ancorato prosegue dalla casella che lo ospita. Una lettura che fallisce si salta.
    angoliFinoAlloSpread(tf) {
        let angoli = [];
        let corrente = tf;
        for (let n = 0; n < 50 && corrente != null; n++) {
            try {
                angoli.push(corrente.rotationAngle);
            }
            catch (e) {
                //angolo non leggibile: conta come dritto
            }
            let padre = null;
            try {
                padre = corrente.parent;
            }
            catch (e) {
                break;
            }
            if (padre == null) {
                break;
            }
            let tipo = padre.constructorName;
            if (tipo === "Spread" || tipo === "MasterSpread" || tipo === "Page" || tipo === "Document") {
                break;
            }
            if (tipo === "Character") {
                try {
                    padre = padre.parentTextFrames[0];
                }
                catch (e) {
                    break;
                }
            }
            corrente = padre;
        }
        return angoli;
    },

    /// TASK-141f1746: vero se almeno un angolo non e' zero (360 vale zero).
    ruotata(angoli) {
        return (angoli || []).some(a => typeof a === "number" && Math.abs(a % 360) > 0.001);
    },

    /// TASK-141f1746: una casella e' ruotata se lo e' lei, uno dei suoi contenitori o il suo angolo
    /// assoluto. absoluteRotationAngle da solo non basta: dentro un gruppo ruotato vale 0.
    casellaRuotata(tf) {
        let angoli = this.angoliFinoAlloSpread(tf);
        try {
            angoli.push(tf.absoluteRotationAngle);
        }
        catch (e) {
            //non leggibile: decidono gli altri angoli
        }
        return this.ruotata(angoli);
    },

    /// IST-589: il passo, in unita' del documento (mm), a cui si arrotonda per eccesso una casella che
    /// un ridimensionamento avanti e indietro ha lasciato piu' piccola di un niente.
    PASSO_RESIDUO_DI_SCALA: 0.001,

    /// IST-589: i bounds [y1, x1, y2, x2] con altezza e larghezza portate al multiplo di passo subito
    /// superiore, con l'angolo in alto a sinistra fermo. Non rimpicciolisce mai: una misura gia' multipla
    /// del passo (a meno di un miliardesimo) resta com'e'.
    boundsSenzaResiduo(bounds, passo = TestoTag.PASSO_RESIDUO_DI_SCALA) {
        const perEccesso = (misura) => {
            const multipli = misura / passo;
            const tondi = Math.round(multipli);
            return (Math.abs(multipli - tondi) < 1e-6 ? tondi : Math.ceil(multipli)) * passo;
        };
        const altezza = Math.max(bounds[2] - bounds[0], perEccesso(bounds[2] - bounds[0]));
        const larghezza = Math.max(bounds[3] - bounds[1], perEccesso(bounds[3] - bounds[1]));
        return [bounds[0], bounds[1], bounds[0] + altezza, bounds[1] + larghezza];
    },

    /// IST-589: il Fix referenza riporta il box ingrandito dall'operatore alle proporzioni di prima, e
    /// InDesign lascia nelle misure un resto: il campo_offerta_KgL_sconto di Edro21, alto 11,05 pt col testo
    /// al limite, tornava alto 0,0000001 mm meno del modello e andava in overflow. Una casella di testo non
    /// ruotata in overflow cresce al passo subito superiore (boundsSenzaResiduo); se l'overflow resta, il
    /// testo non ci sta davvero e la casella torna com'era. Le caselle ruotate non si toccano: scriverne i
    /// bounds ne azzera il margine interno. Restituisce true se la casella e' cresciuta. Non lancia.
    togliResiduoDiScala(casella) {
        try {
            if (casella == null || casella.constructorName !== "TextFrame" || casella.overflows !== true || this.casellaRuotata(casella)) {
                return false;
            }
            const prima = casella.geometricBounds.slice();
            const dopo = this.boundsSenzaResiduo(prima);
            if (dopo[2] === prima[2] && dopo[3] === prima[3]) {
                return false;
            }
            casella.geometricBounds = dopo;
            if (casella.overflows === true) {
                casella.geometricBounds = prima;
                return false;
            }
            return true;
        }
        catch (e) {
            console.error("Code TTG-02 Residuo di scala non tolto dalla casella " + (casella != null ? casella.label : "") + ": " + e);
            return false;
        }
    },

    getDefaultOverflowDirection(tf){
        let overflowDirection = [
            {
                label: "descrizione",
                vertical: true,
                horizontal: false
            },
            {
                label: "defaultLabelNotFound",
                vertical: false,
                horizontal: true
            }
        ]
        //cerchiamo l'elemento di overflowDirection che ha label uguale a quella del text frame, se non lo troviamo usiamo defaultLabelNotFound
        let labelTf = Utility.parseLabel(tf.label);
        let found = overflowDirection.find(o => o.label === labelTf);
        if (found) {
            return { vertical: found.vertical, horizontal: found.horizontal };
        }
        else {
            let defaultFound = overflowDirection.find(o => o.label === "defaultLabelNotFound");
            return { vertical: defaultFound.vertical, horizontal: defaultFound.horizontal };
        }
    },

    /// Applica al campo ctrl, carattere per carattere, gli stili annidati dello stile di paragrafo:
    /// per parole, per caratteri, fino al tab.
    applyNeastedStyles:function(ctrl, paragraph) {
        const { NestedStyleDelimiters } = indesign();
        try {
            var step = paragraph.nestedStyles;
    
            var current_indice = -1;
    
            console.log("NEASTED STYLE");

            //alert(paragraph.name);
            //if (paragraph.name == "PREZ_Fidelity_EV_EURprima")
            //alert(ctrl.label + " steps:"+step.length);
    
            for (var $va = 0; $va < step.length; $va++) {
                //alert(ctrl.label + " step " + $va);
                var flag = step.item($va).delimiter;
    
    
                console.log("Step neatesd " + flag);

                /* if (paragraph.name == "PREZ_Fidelity_EV_EURprima")
                 {
                     alert("..." + step[$va].appliedCharacterStyle.name);
                 }*/
    
                //alert("..." + flag);
                //alert(typeof(flag));		
                if (flag == NestedStyleDelimiters.ANY_WORD || flag == NestedStyleDelimiters.ANY_CHARACTER) {
                    current_indice++;
    
                    //ctrl.characters[current_indice].appliedCharacterStyle=step[$va].appliedCharacterStyle;
                    // alert("any word");
    
    
                    // if (paragraph.name == "PREZ_Sconto_boxetto_EURprima")
                    //alert("entro qui 1 da " + current_indice + " a " + ctrl.contents.length + " - char? " + (flag==NestedStyleDelimiters.ANY_CHARACTER) + " rep " + step[$va].repetition);
    
                    var rep = 0;
                    for (var ich = current_indice; ich < ctrl.contents.length; ich++) {
    
                        //EXT
                        if (flag == NestedStyleDelimiters.ANY_WORD && ctrl.characters.item(ich).contents == " ")
                            break;
    
                        if (flag == NestedStyleDelimiters.ANY_CHARACTER && rep >= step.item($va).repetition)
                            break;
    
                        rep++;
                        //EXT
    
                        ctrl.characters.item(ich).appliedCharacterStyle = step.item($va).appliedCharacterStyle;
                       
                        console.log("Character style  " + step.item($va).appliedCharacterStyle.name);

                        current_indice = ich;
    
                        if (color != null && color != "") {
                            //applico anche il colore
                            ctrl.characters.item(current_indice).fillColor = color;
                        }
    
                    }
    
                }
                else if (flag == NestedStyleDelimiters.TABS) {
                    current_indice++;
    
                    //if (paragraph.name == "PREZ_Sconto_boxetto_EURprima")
                    //alert("entro qui 2 da " + current_indice + " a " + ctrl.contents.length);
    
                    for (var ich = current_indice; ich < ctrl.contents.length; ich++) {
    
                        ctrl.characters.item(ich).appliedCharacterStyle = step.item($va).appliedCharacterStyle;
                        current_indice = ich;
                    }
                }
                else {
                    if (!step.item($va).inclusive) {
                        current_indice++;
                        //alert(ctrl.label + " inclusive : cerco delimiter");
                        var indice_delimiter = ctrl.contents.indexOf(flag, current_indice);
                        //alert(ctrl.label + " delimiter " + indice_delimiter);
    
                        // if (paragraph.name == "PREZ_Sconto_boxetto_EURprima")
                        //alert("entro qui 3 da " + current_indice + " a " + indice_delimiter + " delimiter " + flag + " in "  + ctrl.contents);
    
                        for (var ich = current_indice; ich < indice_delimiter; ich++) {
                            //alert(ctrl.characters[ich]);
                            ctrl.characters.item(ich).appliedCharacterStyle = step.item($va).appliedCharacterStyle;
                            current_indice = ich;
                        }
                        // alert(ctrl.label + " fine");
                    }
                    else {
                        current_indice++;
                        ctrl.characters.item(current_indice).appliedCharacterStyle = step.item($va).appliedCharacterStyle;
                    }
                }
    
    
            }
    
            console.log(ctrl.label + " set parag to " + paragraph.name + " " + ctrl.paragraphs.length);
            if (paragraph != null && ctrl.paragraphs.length > 0) {
                ctrl.paragraphs.item(0).appliedParagraphStyle = paragraph;
            }
    
        }
        catch (error) {
            console.log(error);            
        }
    
    },
    /// I20-995: i tratti di stile di un campo, letti in un colpo solo.
    ///
    /// textStyleRanges da' i pezzi di testo con stile omogeneo: sono pochi, mentre i caratteri
    /// sono tanti, e ogni carattere chiesto a InDesign e' un passaggio che si paga. I tratti
    /// consecutivi con lo stesso stile si accorpano, perche' InDesign spezza anche dove cambia
    /// soltanto un attributo locale e la scheda invece ragiona per nome di stile.
    trattiDiStileDelCampo:function(item)
    {
        if (item == null || !item.isValid)
        {
            return [];
        }

        let tratti=[];
        let pezzi=item.textStyleRanges.everyItem().getElements();

        for (let i=0; i<pezzi.length; i++)
        {
            let pezzo=pezzi[i];
            let stile=pezzo.appliedCharacterStyle;
            let nome=stile!=null ? stile.name : "";
            let gruppo=null;

            if (stile!=null && stile.parent!=null && stile.parent.constructorName=="CharacterStyleGroup")
            {
                gruppo=stile.parent.name;
            }

            tratti.push({
                nome: nome,
                nomeCompleto: TestoTag.nomeCompletoStile(nome, gruppo),
                contenuto: pezzo.contents,
                origine: pezzo
            });
        }

        return TestoTag.accorpa(tratti);
    },

    /// I20-995, I20-1007: il lavoro sui tratti, fatto su stringhe. Stava in trattiDescrizione.js,
    /// nato fuori da schedaRef.js e utility.js perche' quelli non si caricano sotto Node; ora che
    /// testoTag.js si carica, il file a parte non serve piu'. Quello che queste funzioni NON fanno
    /// e' cambiare il risultato: il testo delle textarea si compone carattere per carattere
    /// esattamente come prima, comprese le asimmetrie del codice vecchio.

    /// Il nome con cui la scheda riconosce uno stile: "gruppo.nome" se lo stile sta dentro un
    /// gruppo, altrimenti il nome e basta.
    nomeCompletoStile(nomeStile, nomeGruppo) {
        const nome = nomeStile == null ? '' : String(nomeStile);

        if (nomeGruppo == null || String(nomeGruppo) === '') {
            return nome;
        }

        return String(nomeGruppo) + '.' + nome;
    },

    /// Unisce i tratti consecutivi che portano lo stesso stile. InDesign spezza i tratti anche
    /// dove cambia solo un attributo locale - un corpo, un colore - mentre la scheda ragiona per
    /// nome di stile: senza questo passaggio lo stesso stile aprirebbe due textarea.
    accorpa(tratti) {
        const risultato = [];

        (tratti || []).forEach(function (tratto) {
            if (tratto == null) {
                return;
            }

            const contenuto = tratto.contenuto == null ? '' : String(tratto.contenuto);

            //Un tratto senza testo non apre niente e non chiude niente: per la scheda non esiste.
            if (contenuto === '') {
                return;
            }

            const ultimo = risultato.length > 0 ? risultato[risultato.length - 1] : null;

            if (ultimo != null && ultimo.nomeCompleto === tratto.nomeCompleto) {
                ultimo.contenuto += contenuto;
                ultimo.ultimaOrigine = tratto.origine;
                return;
            }

            //origine e ultimaOrigine sono il pezzo di InDesign da cui il tratto viene, il primo e
            //l'ultimo di quelli accorpati. Qui dentro non si guardano mai: servono a chi, dopo,
            //deve risalire alla riga in cui il tratto finisce.
            risultato.push({
                nome: tratto.nome,
                nomeCompleto: tratto.nomeCompleto,
                contenuto: contenuto,
                origine: tratto.origine,
                ultimaOrigine: tratto.origine
            });
        });

        return risultato;
    },

    /// I20-1090: i tratti di un campo come testo con i tag, nella forma del campo compilato:
    /// <Gruppo.Nome>testo</Gruppo.Nome>. Il nome completo dello stile, col gruppo, e' quello che
    /// applicaTagStringToInndTextFrame sa ritrovare nel documento; un tratto senza stile resta testo.
    stringaConTagDeiTratti(tratti) {
        return (tratti || []).map(function (tratto) {
            if (tratto == null) {
                return '';
            }
            const contenuto = tratto.contenuto == null ? '' : String(tratto.contenuto);
            const nome = tratto.nomeCompleto != null && String(tratto.nomeCompleto) !== '' ? String(tratto.nomeCompleto)
                : (tratto.nome != null ? String(tratto.nome) : '');
            return nome === '' ? contenuto : '<' + nome + '>' + contenuto + '</' + nome + '>';
        }).join('');
    },

    /// Gli stili nell'ordine in cui compaiono, uno stile ripetuto piu' avanti compare di nuovo.
    /// E' la lista con cui si riconosce lo schema della descrizione.
    stiliInOrdine(tratti) {
        return (tratti || []).map(function (tratto) { return tratto.nomeCompleto; });
    },

    /// I due testi di un tratto: quello che si vede nella textarea e quello che serve a confrontare
    /// il tratto con il contenuto del server.
    ///
    /// Si differenziano sull'a capo, che nella textarea e' "\n" e nel confronto resta "\r". La
    /// differenza vale dal secondo carattere in poi: sul primo carattere del tratto il codice
    /// vecchio non guardava l'a capo, e cambiarlo adesso vorrebbe dire cambiare di nascosto il
    /// contenuto di un campo. Ogni carattere passa dalla normalizzazione, uno per uno, perche'
    /// applicarla al tratto intero riconoscerebbe sequenze lunghe - "<br>", "\r\n" - che carattere
    /// per carattere non si vedono mai.
    testiDelTratto(contenuto, normalizzaCarattere) {
        const testo = contenuto == null ? '' : String(contenuto);
        const normalizza = typeof normalizzaCarattere === 'function' ? normalizzaCarattere : function (c) { return c; };

        let perLaTextarea = '';
        let perIlConfronto = '';

        for (let i = 0; i < testo.length; i++) {
            const carattere = testo[i];

            if (i > 0 && carattere === '\r') {
                perLaTextarea += '\n';
                perIlConfronto += '\r';
                continue;
            }

            const normalizzato = normalizza(carattere);
            perLaTextarea += normalizzato;
            perIlConfronto += normalizzato;
        }

        return { perLaTextarea: perLaTextarea, perIlConfronto: perIlConfronto };
    },

    /// Una descrizione ridotta per il confronto: senza a capo e senza spazi, nemmeno in mezzo.
    /// Non e' un trim: "Pasta di semola" diventa "Pastadisemola".
    trimDescrizione(val)
    {
        let result=val;
        
        result=val.trim();

        //Rimuovo \n
        while(result.indexOf('\n')>=0)
        {
            result=result.replace('\n', '');
        }
        while(result.indexOf('\r')>=0)
        {
            result=result.replace('\r', '');
        }
        while(result.indexOf(' ')>=0)
        {
            result=result.replace(' ', '');
        }
    
        

        return result;
    },

    /// TASK-bdf482dc: dove si cerca uno stile. I clienti mettono gli stili in cartelle, anche
    /// annidate (Edro21: 486 stili su 491 in cartella, 112 in sottocartelle), mentre mappa stili e
    /// campi compilati li nominano col solo nome, o con "Cartella.Nome" quando il server sa la
    /// cartella. Prima "Nome" si cercava solo in radice e "Cartella.Nome" solo in una cartella di
    /// primo livello: uno stile spostato dal cliente in una cartella non si trovava piu'.
    ///
    /// Ora lo stile si cerca per nome in tutto l'albero, con un indice per documento, e la cartella
    /// e' una preferenza, non un vincolo. Fra piu' stili con lo stesso nome vince, nell'ordine:
    /// la cartella scritta nel nome, le cartelle preferite (quelle del modello del box, vedi
    /// cartelleDelBoxDi), la radice, il primo nell'ordine del pannello con un avviso in console.
    /// Nessuna configurazione del cliente: vale per tutti.
    TIPI_DI_STILE: {
        paragrafo: { stili: "paragraphStyles", cartelle: "paragraphStyleGroups" },
        carattere: { stili: "characterStyles", cartelle: "characterStyleGroups" },
        oggetto: { stili: "objectStyles", cartelle: "objectStyleGroups" }
    },
    PROFONDITA_MASSIMA_CARTELLE: 10,
    //Per quanto un nome non trovato resta mancante senza rifare l'indice: uno stile aggiunto dopo
    //si trova al piu' tardi dopo questo tempo, e i tratti con lo stesso stile mancante non rifanno
    //l'indice uno per uno.
    MANCANTE_PER_MS: 60000,
    _indiceStili: null,

    /// Il documento globale del Plugin, null dove non c'e' (sotto Node).
    documentoInLavorazione() {
        return typeof docInLavorazione !== "undefined" ? docInLavorazione : null;
    },

    /// Gli elementi di una collezione di InDesign in un colpo solo (everyItem().getElements()); il
    /// ciclo per indice solo dove getElements manca.
    elementiDi(collezione) {
        if (collezione == null || !(collezione.length > 0)) {
            return [];
        }
        if (typeof collezione.everyItem === "function") {
            return collezione.everyItem().getElements();
        }
        const elementi = [];
        for (let i = 0; i < collezione.length; i++) {
            elementi.push(collezione.item(i));
        }
        return elementi;
    },

    /// Tutti gli stili di un tipo del documento, per nome: { nome: [{ stile, cartelle }] }, con le
    /// cartelle dalla radice e gli stili nell'ordine del pannello (prima quelli di un livello, poi
    /// quelli delle sue cartelle).
    costruisciIndiceStili(doc, tipo) {
        const chiavi = TestoTag.TIPI_DI_STILE[tipo];
        const indice = {};

        function visita(contenitore, cartelle) {
            if (cartelle.length > TestoTag.PROFONDITA_MASSIMA_CARTELLE) {
                return;
            }
            TestoTag.elementiDi(contenitore[chiavi.stili]).forEach(function (stile) {
                const nome = stile.name;
                (indice[nome] = indice[nome] || []).push({ stile: stile, cartelle: cartelle });
            });
            TestoTag.elementiDi(contenitore[chiavi.cartelle]).forEach(function (cartella) {
                visita(cartella, cartelle.concat([cartella.name]));
            });
        }

        visita(doc, []);
        return indice;
    },

    /// L'indice degli stili del documento in lavorazione, costruito alla prima richiesta e tenuto
    /// finche' il documento non cambia. ricostruisci lo rifa' da capo.
    indiceStiliDi(doc, tipo, ricostruisci = false) {
        let id = null;
        try { id = doc.id; } catch (e) { id = null; }

        let cache = TestoTag._indiceStili;
        const stessoDocumento = cache != null && (cache.doc === doc || (id != null && cache.id === id));
        if (!stessoDocumento) {
            cache = TestoTag._indiceStili = { doc: doc, id: id, tipi: {} };
        }
        if (ricostruisci || cache.tipi[tipo] == null) {
            const prima = cache.tipi[tipo];
            cache.tipi[tipo] = { stili: TestoTag.costruisciIndiceStili(doc, tipo),
                mancanti: prima != null ? prima.mancanti : {}, avvisati: prima != null ? prima.avvisati : {} };
        }
        return cache.tipi[tipo];
    },

    /// La scelta fra gli stili che portano lo stesso nome. candidati: [{ stile, cartelle }];
    /// cartellaIndicata: la cartella scritta nel nome ("Cartella.Nome"), o null; preferite: le
    /// cartelle in ordine di preferenza, un elenco o una funzione che lo da' (si chiama solo se
    /// serve, perche' calcolarlo parla con InDesign). Restituisce { scelto, ambiguo }.
    scegliStile(candidati, cartellaIndicata, preferite) {
        if (candidati == null || candidati.length === 0) {
            return { scelto: null, ambiguo: false };
        }
        if (candidati.length === 1) {
            return { scelto: candidati[0], ambiguo: false };
        }

        const ultima = c => (c.cartelle.length > 0 ? c.cartelle[c.cartelle.length - 1] : null);

        if (cartellaIndicata != null && cartellaIndicata !== "") {
            const nellaCartella = candidati.find(c => ultima(c) === cartellaIndicata)
                || candidati.find(c => c.cartelle.indexOf(cartellaIndicata) >= 0);
            if (nellaCartella) {
                return { scelto: nellaCartella, ambiguo: false };
            }
        }

        const elenco = typeof preferite === "function" ? preferite() : preferite;
        if (Array.isArray(elenco)) {
            for (let i = 0; i < elenco.length; i++) {
                const preferito = candidati.find(c => ultima(c) === elenco[i]);
                if (preferito) {
                    return { scelto: preferito, ambiguo: false };
                }
            }
        }

        const inRadice = candidati.find(c => c.cartelle.length === 0);
        if (inRadice) {
            return { scelto: inRadice, ambiguo: false };
        }

        return { scelto: candidati[0], ambiguo: true };
    },

    /// Lo stile di un tipo ("paragrafo", "carattere", "oggetto") per nome, in tutto il documento.
    /// "Cartella.Nome" preferisce quella cartella; se non c'e', o non ha lo stile, vale il nome.
    /// null se nessuno stile porta quel nome.
    trovaStile(nomeCompleto, tipo, preferite = null, doc = TestoTag.documentoInLavorazione()) {
        if (nomeCompleto == null || doc == null) {
            return null;
        }
        const testo = String(nomeCompleto);
        if (testo === "") {
            return null;
        }

        //Uno stile il cui nome contiene il punto si trova col nome intero; altrimenti il punto
        //separa la cartella dal nome, come scrivono il server e la scheda ref.
        const punto = testo.indexOf(".");
        const forme = [{ nome: testo, cartella: null }];
        if (punto > 0 && punto < testo.length - 1) {
            forme.push({ nome: testo.substring(punto + 1), cartella: testo.substring(0, punto) });
        }

        const valido = c => c != null && c.stile != null && c.stile.isValid !== false;

        for (let tentativo = 0; tentativo < 2; tentativo++) {
            //Al secondo giro l'indice si rifa': uno stile aggiunto, rinominato o cancellato dopo
            //la costruzione. Un nome che manca anche dopo resta fra i mancanti, e non rifa'
            //l'indice a ogni tratto che lo porta.
            const indice = TestoTag.indiceStiliDi(doc, tipo, tentativo === 1);

            for (let f = 0; f < forme.length; f++) {
                const forma = forme[f];
                const candidati = indice.stili[forma.nome];
                if (candidati == null) {
                    continue;
                }
                const esito = TestoTag.scegliStile(candidati, forma.cartella, preferite);
                if (!valido(esito.scelto)) {
                    break;
                }
                if (esito.ambiguo && !indice.avvisati[forma.nome]) {
                    indice.avvisati[forma.nome] = true;
                    console.log("Stile " + tipo + " " + forma.nome + " presente in piu' cartelle ("
                        + candidati.map(c => c.cartelle.join("/") || "radice").join(", ") + "): uso " + (esito.scelto.cartelle.join("/") || "radice"));
                }
                return esito.scelto.stile;
            }

            const adesso = Date.now();
            const ancoraMancante = forma => indice.mancanti[forma.nome] != null && adesso - indice.mancanti[forma.nome] < TestoTag.MANCANTE_PER_MS;
            if (tentativo === 0 && forme.every(ancoraMancante)) {
                return null;
            }
            if (tentativo === 1) {
                forme.forEach(forma => { if (indice.stili[forma.nome] == null) indice.mancanti[forma.nome] = adesso; });
            }
        }

        return null;
    },

    /// La cartella di uno stile, come elenco dalla radice. [] se sta in radice.
    cartelleDelloStile(stile) {
        const cartelle = [];
        try {
            let padre = stile != null ? stile.parent : null;
            for (let i = 0; i < TestoTag.PROFONDITA_MASSIMA_CARTELLE && padre != null && /StyleGroup$/.test(String(padre.constructorName)); i++) {
                cartelle.unshift(padre.name);
                padre = padre.parent;
            }
        } catch (e) {
            //Uno stile di sistema non ha un padre da chiedere: sta in radice.
        }
        return cartelle;
    },

    /// Le cartelle degli stili applicati nel box che contiene item, dalla piu' usata, come funzione
    /// da passare a parseStile: si calcola solo se due cartelle hanno uno stile con lo stesso nome, e
    /// una volta sola. Conta tutto il box e non il solo riquadro perche' un riquadro del modello
    /// puo' portare lo stile di un'altra cartella (in Edro21 la dicitura reparto dei box vecchi usa
    /// gli stili del format nuovo), mentre la cartella del box e' quella che usano quasi tutti.
    cartelleDelBoxDi(item) {
        let calcolate = null;
        return function () {
            if (calcolate == null) {
                calcolate = TestoTag.cartellePrevalentiDelBox(item);
            }
            return calcolate;
        };
    },

    cartellePrevalentiDelBox(item) {
        const conteggi = {};
        try {
            //Il box e' il gruppo piu' esterno che contiene item.
            let box = item;
            for (let i = 0; i < TestoTag.PROFONDITA_MASSIMA_CARTELLE && box != null && box.parent != null && String(box.parent.constructorName) === "Group"; i++) {
                box = box.parent;
            }

            const conta = function (stile) {
                if (stile == null || typeof stile === "string") return;
                const cartelle = TestoTag.cartelleDelloStile(stile);
                if (cartelle.length > 0) {
                    const ultima = cartelle[cartelle.length - 1];
                    conteggi[ultima] = (conteggi[ultima] || 0) + 1;
                }
            };
            const visita = function (contenitore, profondita) {
                if (profondita > TestoTag.PROFONDITA_MASSIMA_CARTELLE) return;
                const riquadri = contenitore.textFrames != null ? TestoTag.elementiDi(contenitore.textFrames)
                    : (contenitore.paragraphs != null ? [contenitore] : []);
                riquadri.forEach(function (tf) {
                    TestoTag.elementiDi(tf.paragraphs).forEach(p => conta(p.appliedParagraphStyle));
                    TestoTag.elementiDi(tf.textStyleRanges).forEach(r => conta(r.appliedCharacterStyle));
                });
                TestoTag.elementiDi(contenitore.groups).forEach(g => visita(g, profondita + 1));
            };
            visita(box, 0);
        } catch (e) {
            console.log("Cartelle degli stili del box non lette: " + e);
        }

        return Object.keys(conteggi).sort((a, b) => conteggi[b] - conteggi[a]);
    },

    /// Lo stile di paragrafo o di carattere del documento, dato il nome: "Nome" o "Cartella.Nome",
    /// in qualsiasi cartella (trovaStile). preferite: le cartelle da preferire se piu' stili portano
    /// quel nome, di solito TestoTag.cartelleDelBoxDi(riquadro). null se non c'e'.
    parseStile(stile, paragraph = false, preferite = null) {
        return TestoTag.trovaStile(stile, paragraph ? "paragrafo" : "carattere", preferite);
    },

    /// Come parseStile, per gli stili oggetto.
    parseObjStile(stile, preferite = null, doc = TestoTag.documentoInLavorazione()) {
        return TestoTag.trovaStile(stile, "oggetto", preferite, doc);
    },
};

module.exports = TestoTag;
