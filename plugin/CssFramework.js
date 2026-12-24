const { app, FitOptions, LocationOptions, Justification, VerticalJustification, NestedStyleDelimiters, Leading } = require('indesign');
const InDesign = require('indesign');
const { ClippingPathType, ClippingPathSettings, Image } = require('indesign');
//I20-1007: le parti pure del motore stanno in cssFramework/.
const cssComposizioneBox = require('./cssFramework/composizioneBox');
const cssSequenzaOperazioni = require('./cssFramework/sequenzaOperazioni');
//I20-1009: la sistemazione delle foto sta in un modulo suo; qui ne restano tre rimandi.
const SistemazioneFoto = require('./sistemazioneFoto/sistemazioneFoto');
const cssRegoleConflitti = require('./cssFramework/regoleConflitti');
//I20-1178: per rimisurare le CSF-013 del bollino (ricontrollaConflittiDelBox).
const Segnalazioni = require('./segnalazioni/segnalazioni');
//I20-1204: per riconoscere i bollini fra gli elementi da posizionare a mano.
const etichettaSegnalazioni = require('./segnalazioni/etichetta');
//I20-1026: le sovrastrutture, le condizioni sulla ref e sulla forma del box, la regola disattiva.
const sovrastrutture = require('./cssFramework/sovrastrutture');
//I20-1102: il piano dei gruppi di allineamento a slot.
const cssSlot = require('./cssFramework/slot');
//I20-1180: testi tenuti lontani da un elemento del box (applicaEvitaElementiTesto).
const cssEvitaElementiTesto = require('./cssFramework/evitaElementiTesto');
//TASK-665b78e3: caratteri a larghezza fissa nei testi del box (applicaSpaziatureTesto).
const cssSpaziatureTesto = require('./cssFramework/spaziatureTesto');
//I20-1308: stili di oggetto ed elementi tolti dal box, a condizione (applicaStiliERimozioni).
const cssStiliERimozioni = require('./cssFramework/stiliERimozioni');
//TASK-85ee9339: le etichette di impaginazione del box in composizione e le segnalazioni condizionali.
const cssEtichetteImpaginazione = require('./cssFramework/etichetteImpaginazione');
const FotoPlacer = require('./reperimentoFoto/fotoPlacer');

/// TASK-ca393f2c: il canale che sceglie le regole del CSS (pluginMiddleware.getCanaleGrafica): di solito
/// quello della lavorazione, per il catalogo Evento di Edro21 sempre SC.
function canaleDellaGrafica() {
    return typeof pluginMiddleware !== "undefined" && typeof pluginMiddleware.getCanaleGrafica === "function"
        ? pluginMiddleware.getCanaleGrafica()
        : ficoProcess.getCanaleLavorazioneCorrente();
}

const CssFramework =
{
    /// I20-1009: la sistemazione delle foto nel box - trovare dove c'e' posto e farcele stare -
    /// e' un concetto a se' e vive in sistemazioneFoto/. Qui restano tre rimandi, perche' li
    /// chiamano le agenzie (Agenzie/*/custom.js e custom.js in radice) e getRealBounds.
    /// Chi scrive codice nuovo nel core chiami SistemazioneFoto direttamente.
    getSpazioImpaginazione(box) {
        return SistemazioneFoto.getSpazioImpaginazione(box);
    },

    /// Rimanda a SistemazioneFoto.fixFoto: vedi sopra.
    fixFoto(box, candidateRects, obstacles, projection = false) {
        return SistemazioneFoto.fixFoto(box, candidateRects, obstacles, projection);
    },

    /// I20-1025: rimanda a SistemazioneFoto.proiezioneFixFoto. La prova di fixFoto con l'area e la
    /// distanza dal centro: le agenzie che provano il box in due modi (Edro21) la confrontano.
    proiezioneFixFoto(box, candidateRects, obstacles) {
        return SistemazioneFoto.proiezioneFixFoto(box, candidateRects, obstacles);
    },

    /// I20-1025: rimanda a SistemazioneFoto.preferisciDisposizione: "prima" o "seconda".
    preferisciDisposizioneFoto(box, prima, seconda) {
        return SistemazioneFoto.preferisciDisposizione(box, prima, seconda);
    },

    /// Rimanda a SistemazioneFoto.safeFitToContent: la usa anche getRealBounds, qui sotto.
    safeFitToContent(textFrame) {
        return SistemazioneFoto.safeFitToContent(textFrame);
    },

    semaforoDownloadFramework:true,

    /// Alza il semaforo: le regole andranno riscaricate alla prima operazione che le usa.
    /// Lo chiama indexNew a ogni impaginazione, una volta sola per tutto il volantino.
    richiediDiScaricareFramework()
    {
        this.semaforoDownloadFramework = true;
    },

    getAllineamentiDB(callback){

        let me=this;
        var xhr = new XMLHttpRequestClient();
    
        xhr.onload = async (objResult, parsed) => {
            try {

                if (!parsed) {
                    try {
                        
                        objResult = JSON.parse(objResult);
                    } catch (e) {
                        messaggioUtente("Code CSF-002: Errore durante il parsing della risposta: " + e, "error");
                        return;
                    }
                }
                
                me.semaforoDownloadFramework = false;

                // Chiamata alla callback con il risultato ottenuto
                if (callback) {
                    try
                    {
                        var allineamentiDB = objResult;
                        //TASK-9bf94d47: il fix foto legge da qui la sua configurazione fuori dal contesto.
                        me.regoleScaricate = allineamentiDB;
                        cssSequenzaOperazioni.registraFasiDelFile(allineamentiDB);
                        Utility.scriviFileDiLavoro(Utility.percorsoDati("allineamenti.json"), JSON.stringify(allineamentiDB));
                        callback(null, allineamentiDB); // Passiamo `null` come primo argomento per indicare che non c'è errore
                    }catch(e){
                        //I20-1002: qui il console.error era commentato. Se la copia di riserva in
                        //allineamenti.json non si scrive, il prossimo scaricamento fallito non ha
                        //su cosa ripiegare e l'operazione si annulla: va detto adesso, non allora.
                        console.error("Code CSF-009: impossibile scrivere la copia di riserva delle regole in allineamenti.json: " + e);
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


        xhr.send("FrameworkCssController/scaricaAllineamenti", null, "GET");

    },

    /*
     * Mappa degli elementi del box indicizzata per etichetta: e' cio' su cui lavorano
     * ridimensionamenti e allineamenti.
     *
     * L'etichetta viene normalizzata togliendo quello che segue il $, cosi' "descrizione$1"
     * e "descrizione" sono la stessa cosa. Per le copie delle duplicazioni quel taglio sarebbe
     * rovinoso: due ombre finirebbero sulla stessa chiave e la seconda cancellerebbe la prima.
     * Le foto sono gia' un'eccezione dentro Utility.parseLabel per lo stesso motivo.
     */
    /// Fotografa il box prima che lo si tocchi: per ogni elemento con una label, l'oggetto
    /// InDesign e i suoi bounds RELATIVI al box.
    /// Relativi perche' il box verra' spostato e ridimensionato, e una misura assoluta scadrebbe
    /// al primo movimento; tagliati ai bordi del box, cosi' un elemento che sporge non falsa i
    /// conti successivi.
    /// La chiave dipende da cosa e' l'elemento: per una copia nata da duplicazione e' la label
    /// intera, per gli altri quella normalizzata. Normalizzare la label di una copia taglierebbe
    /// il suffisso e farebbe di due ombre un elemento solo.
    creaMappaturaBoxOriginale(box, prefissiDerivati) {
        var mappaElementi = {};
        try {
            //facciamo una mappatura degli elementi del box di cui la chiave di ricerca sarà la label
            for (var i = 0; i < box.allPageItems.length; i++) {
                var item = box.allPageItems[i];
                if (item.label) {
                    let relativeBounds = [
                        item.geometricBounds[0] - box.geometricBounds[0],
                        item.geometricBounds[1] - box.geometricBounds[1],
                        item.geometricBounds[2] - box.geometricBounds[0],
                        item.geometricBounds[3] - box.geometricBounds[1]
                    ];

                    // Ensure bounds do not exceed the box boundaries
                    relativeBounds[0] = Math.max(relativeBounds[0], 0);
                    relativeBounds[1] = Math.max(relativeBounds[1], 0);
                    relativeBounds[2] = Math.min(relativeBounds[2], box.geometricBounds[2] - box.geometricBounds[0]);
                    relativeBounds[3] = Math.min(relativeBounds[3], box.geometricBounds[3] - box.geometricBounds[1]);

                    var chiaveElemento = cssComposizioneBox.etichettaDerivata(item.label, prefissiDerivati)
                        ? item.label
                        : Utility.parseLabel(item.label);

                    mappaElementi[chiaveElemento] = {
                        item: item,
                        label: chiaveElemento,
                        bounds: relativeBounds, // Adjusted bounds relative to the box
                        eliminato: false
                    };
                }
            }
        } catch (err) {
            console.log(err);
        }

        //IST-654: l'angolo da cui si misurano i bounds relativi, legato alla base (angoloDiRiferimento).
        this.fissaRiferimentoMappa(mappaElementi, box);

        return mappaElementi;
    },

    /// IST-654: i bounds della mappa sono relativi all'angolo in alto a sinistra del box al momento
    /// della mappatura. L'angolo del box pero' e' quello dell'ingombro di tutti i suoi elementi: se uno
    /// sporgeva dalla base (le parentesi del BOX41, l'LBL_Reparto del BOX6) e il rientro in griglia lo
    /// riporta dentro, l'angolo cambia senza che la base si sia mossa, e chi si rimette al suo posto
    /// dalla mappa (lo sfondo di FIX_sfondo) slitta di quanto l'elemento sporgeva.
    /// Si ricordano quindi l'angolo, la base e dove stava la base: l'angolo segue la base. Se si sposta
    /// tutto il box la base si sposta con lui, e l'angolo anche.
    /// Non enumerabile: la mappa si scorre con for...in e Object.keys, e non deve sembrare un elemento.
    fissaRiferimentoMappa(mappa, box) {
        if (mappa == null || box == null) {
            return;
        }
        try {
            //la base come la cerca il fix foto: la ricerca sta in un punto solo
            var base = SistemazioneFoto.trovaBase(box);
            if (base == null) {
                return;
            }
            var angoloBox = box.geometricBounds;
            var misureBase = base.geometricBounds;
            Object.defineProperty(mappa, "riferimentoBox", {
                value: {
                    angolo: [angoloBox[0], angoloBox[1]],
                    base: base,
                    angoloBase: [misureBase[0], misureBase[1]]
                },
                enumerable: false,
                configurable: true,
                writable: true
            });
        } catch (err) {
            console.log(err);
        }
    },

    /// IST-654: l'angolo [y, x] a cui si sommano i bounds relativi della mappa: quello della mappatura,
    /// spostato di quanto si e' spostata la base. Senza riferimento (box senza base, base non piu' valida,
    /// mappa costruita a mano) e' l'angolo attuale del box, come prima.
    angoloDiRiferimento(box, mappa) {
        var riferimento = mappa != null ? mappa.riferimentoBox : null;
        try {
            if (riferimento != null && riferimento.base != null && riferimento.base.isValid !== false) {
                var misureBase = riferimento.base.geometricBounds;
                return [
                    riferimento.angolo[0] + misureBase[0] - riferimento.angoloBase[0],
                    riferimento.angolo[1] + misureBase[1] - riferimento.angoloBase[1]
                ];
            }
        } catch (err) {
            //base illeggibile: l'angolo del box, come prima
        }
        var misureBox = box.geometricBounds;
        return [misureBox[0], misureBox[1]];
    },

    /// Non ricostruisce niente: marca eliminato quello che InDesign non considera piu' valido.
    /// Un elemento rimosso resta nella mappa come lapide, perche' le regole che lo nominavano
    /// devono sapere che non c'e' piu', non trovarsi un buco.
    updateMap(mappaBoxOriginale) {
        //scorriamp la mappaBoxOriginale per vedere quali elementi sono ancora validi, se non lo sono impostiamo eliminato=true
        for (var key in mappaBoxOriginale) {
            if (mappaBoxOriginale.hasOwnProperty(key)) {
                var elemento = mappaBoxOriginale[key];
                if (!elemento.item.isValid) {
                    elemento.eliminato = true;
                }
            }
        }

        return mappaBoxOriginale;
    },

    /*
     * Aggiunge alla mappa gli elementi comparsi dopo che e' stata creata.
     * Le copie delle duplicazioni nascono a valle degli allineamenti: senza questo passaggio
     * le regole eseguite in un momento successivo non le vedrebbero affatto.
     */
    aggiungiNuoviElementiAllaMappa(box, mappaBoxOriginale, prefissiDerivati) {
        if (box == null || !box.isValid || mappaBoxOriginale == null) {
            return mappaBoxOriginale;
        }

        try {
            //I20-1240: l'elenco, l'etichetta e le misure si chiedono a InDesign una volta: nella
            //condizione del for l'elenco tornava intero a ogni giro (come in getFieldByLabel, I20-995).
            var elementi = box.allPageItems;
            var misureBox = null;
            for (var i = 0; i < elementi.length; i++) {
                var item = elementi[i];
                if (item == null || !item.isValid) {
                    continue;
                }
                var label = item.label;
                if (!label) {
                    continue;
                }

                var chiaveElemento = cssComposizioneBox.etichettaDerivata(label, prefissiDerivati)
                    ? label
                    : Utility.parseLabel(label);

                var gia = mappaBoxOriginale[chiaveElemento];
                if (gia != null && gia.item != null && gia.item.isValid) {
                    continue;
                }

                var misure = item.geometricBounds;
                if (misureBox == null) {
                    //IST-654: lo stesso angolo degli altri elementi della mappa
                    misureBox = this.angoloDiRiferimento(box, mappaBoxOriginale);
                }
                var relativeBounds = [
                    misure[0] - misureBox[0],
                    misure[1] - misureBox[1],
                    misure[2] - misureBox[0],
                    misure[3] - misureBox[1]
                ];

                mappaBoxOriginale[chiaveElemento] = {
                    item: item,
                    label: chiaveElemento,
                    bounds: relativeBounds,
                    eliminato: false
                };
            }
        }
        catch (err) {
            console.log(err);
        }

        return mappaBoxOriginale;
    },

    /*
     * Le regole del box, cercate prima fra quelle del kit e poi fra quelle di default.
     * La stessa ricerca serviva in piu' punti: tenerla in un posto solo evita che divergano.
     */
    /// Cerca le regole del box per meccanica, cioe' per la sua label: prima nel DB del cliente,
    /// poi in quello di default. E' la gerarchia a due livelli di tutto il framework.
    getElementoBoxDB(box, DBallineamenti, DBDefault) {
        if (box == null) {
            return null;
        }

        var meccanica = box.label;
        var elementoBox = DBallineamenti ? DBallineamenti.find(el => el.nomiBox != null && el.nomiBox.includes(meccanica)) : null;
        if (elementoBox == null) {
            elementoBox = DBDefault ? DBDefault.find(el => el.nomiBox != null && el.nomiBox.includes(meccanica)) : null;
        }

        return elementoBox;
    },

    /// I prefissi delle etichette che nascono dalle duplicazioni di questo box.
    getPrefissiDerivati(box, DBallineamenti, DBDefault) {
        var elementoBox = this.getElementoBoxDB(box, DBallineamenti, DBDefault);
        return elementoBox != null ? cssComposizioneBox.prefissiDerivati(elementoBox.duplicazioni) : [];
    },

    /// I20-1180: le regole evitaElementiTesto del box (cssFramework/evitaElementiTesto): la voce
    /// del box, poi quella di default del kit e quella del kit di default, lette dal contesto
    /// dell'ultima applicazione del CSS come getSceltaSpazioFoto. Lista vuota se il contesto e' di
    /// un altro box.
    getEvitaElementiTesto(box) {
        var contesto = this.contestoCss;
        if (contesto == null || box == null || contesto.etichettaBox != box.label) {
            return [];
        }

        var voceDiDefault = function (db) {
            return Array.isArray(db) ? db.find(el => el != null && Array.isArray(el.nomiBox) && el.nomiBox.length == 0) : null;
        };
        return cssEvitaElementiTesto.regoleDelBox([
            this.getElementoBoxDB(box, contesto.DBallineamenti, contesto.DBDefault),
            voceDiDefault(contesto.DBallineamenti),
            voceDiDefault(contesto.DBDefault)
        ]);
    },

    /// I20-1204: gli elementi che il box dichiara da posizionare a mano (elementiDaPosizionare), dalle
    /// stesse voci di getEvitaElementiTesto: quella del box, quella di default del kit e quella del kit
    /// di default. Le etichette si sommano, ognuna una volta. Lista vuota se il contesto e' di un
    /// altro box.
    getElementiDaPosizionare(box) {
        var contesto = this.contestoCss;
        if (contesto == null || box == null || contesto.etichettaBox != box.label) {
            return [];
        }
        return this.etichetteDaPosizionare(box, contesto.DBallineamenti, contesto.DBDefault);
    },

    /// I20-1204: le stesse etichette dalla copia delle regole scaricate (allineamenti.json), nel kit
    /// della lavorazione corrente, come regoleConflittiDallaCopia: all'apertura della scheda ref il
    /// contesto del CSS e' quello dell'ultimo box impaginato. Lista vuota se la copia o il kit non ci sono.
    getElementiDaPosizionareDallaCopia(box) {
        try {
            var file = readFile(Utility.percorsoDati("allineamenti.json"));
            if (!file || !Array.isArray(file.modificheCssPerKit)) {
                return [];
            }
            var kit = this.kitDelleRegole(file);
            if (kit == null) {
                return [];
            }
            return this.etichetteDaPosizionare(box,
                kit.fileModifiche ? kit.fileModifiche.operazioniPerBox : null,
                kit.fileModificheDef ? kit.fileModificheDef.operazioniPerBox : null);
        }
        catch (e) {
            return [];
        }
    },

    /// I20-1204: le etichette elementiDaPosizionare delle voci del box: la sua, quella di default del
    /// kit e quella del kit di default.
    etichetteDaPosizionare(box, DBallineamenti, DBDefault) {
        var voceDiDefault = function (db) {
            return Array.isArray(db) ? db.find(el => el != null && Array.isArray(el.nomiBox) && el.nomiBox.length == 0) : null;
        };
        var etichette = [];
        [
            this.getElementoBoxDB(box, DBallineamenti, DBDefault),
            voceDiDefault(DBallineamenti),
            voceDiDefault(DBDefault)
        ].forEach(voce => {
            if (voce == null || !Array.isArray(voce.elementiDaPosizionare)) {
                return;
            }
            voce.elementiDaPosizionare.forEach(etichetta => {
                if (typeof etichetta === "string" && etichetta.trim() !== "" && etichette.indexOf(etichetta.trim()) < 0) {
                    etichette.push(etichetta.trim());
                }
            });
        });
        return etichette;
    },

    /*
     * Preferenza del box su come scegliere lo spazio delle foto: la sua, o quella di default del kit.
     * Null: area massima, come sempre.
     */
    /// I20-1009: la usa solo sistemazioneFoto, ma resta qui perche' legge la configurazione CSS
    /// del box attraverso contestoCss, che e' di CssFramework.
    getSceltaSpazioFoto(box) {
        var contesto = this.contestoCss;
        if (contesto == null || box == null) {
            return null;
        }

        var elementoBox = this.getElementoBoxDB(box, contesto.DBallineamenti, contesto.DBDefault);
        if (elementoBox != null && elementoBox.sceltaSpazioFoto != null) {
            return elementoBox.sceltaSpazioFoto;
        }

        //I20-1025: un box senza preferenza sua prende quella della voce di default del kit
        //(nomiBox vuoto), poi di quella del framework di default, come fa gia' il ridimensionamento.
        //Cosi' il cliente la scrive una volta per tutti i box, e chi ne vuole un'altra la dice per se'.
        var voceDiDefault = function (db) {
            return Array.isArray(db) ? db.find(el => el != null && Array.isArray(el.nomiBox) && el.nomiBox.length == 0) : null;
        };
        var predefinita = voceDiDefault(contesto.DBallineamenti);
        if (predefinita == null || predefinita.sceltaSpazioFoto == null) {
            predefinita = voceDiDefault(contesto.DBDefault);
        }
        return predefinita != null && predefinita.sceltaSpazioFoto != null ? predefinita.sceltaSpazioFoto : null;
    },

    /*
     * Spazio da riservare attorno alle foto, per lato, in millimetri.
     *
     * La regola del box (estensioniFoto) usa le stesse espressioni dei post ridimensionamenti:
     * un numero, oppure un'etichetta con le sue specifiche, come "sy_ombra*[H][50%]" per meta'
     * dell'altezza dell'ombra. Si misura sul box com'e' adesso, non sulla mappa d'origine,
     * perche' gli elementi derivati nascono dopo quella mappa. Un'etichetta che nel box non
     * c'e', o che c'e' ma e' invisibile, azzera il lato: non c'e' nulla per cui fare spazio.
     */
    /// I20-1009: come getSceltaSpazioFoto, la usa solo sistemazioneFoto e resta qui per il
    /// contesto e la mappa del box.
    getEstensioniFoto(box) {
        var vuote = { alto: 0, sinistra: 0, basso: 0, destra: 0 };
        var contesto = this.contestoCss;
        if (contesto == null || box == null || !box.isValid) {
            return vuote;
        }

        var elementoBox = this.getElementoBoxDB(box, contesto.DBallineamenti, contesto.DBDefault);
        var regola = elementoBox != null ? elementoBox.estensioniFoto : null;
        if (regola == null) {
            return vuote;
        }

        try {
            var mappaCorrente = this.creaMappaturaBoxOriginale(box, contesto.prefissiDerivati);
            for (var chiave in mappaCorrente) {
                var voce = mappaCorrente[chiave];
                if (voce == null || voce.item == null || !voce.item.isValid || voce.item.visible === false) {
                    delete mappaCorrente[chiave];
                }
            }

            var valuta = function (espressione, asse) {
                var valore = CssFramework.calcolaValoreDimensione(espressione, asse, mappaCorrente, box);
                return valore != null && isFinite(valore) && valore > 0 ? valore : 0;
            };

            return {
                alto: valuta(regola.alto, "height"),
                sinistra: valuta(regola.sinistra, "width"),
                basso: valuta(regola.basso, "height"),
                destra: valuta(regola.destra, "width")
            };
        }
        catch (e) {
            console.error("Code CSF-17: estensioni foto del box " + box.label + " non calcolate: " + e);
            return vuote;
        }
    },

    /// TASK-9bf94d47: la configurazione del fix foto del box, dalla sezione fixFoto delle sue voci,
    /// dalla piu' forte: la voce del box nel kit, quella del box nel kit di default, la voce di
    /// default del kit, quella del kit di default e infine la sezione fixFoto generale delle regole,
    /// che vale anche dove un kit non c'e': prima la sua voce per il box (perBox), poi i valori
    /// generali. Le combina SistemazioneFoto.risolviConfigurazione.
    ///
    /// Le voci dei kit sono quelle del contesto quando e' di un box con la stessa etichetta, come
    /// all'impaginazione subito dopo il CSS; altrimenti quelle delle regole scaricate, nel kit
    /// della lavorazione corrente. Cosi' anche il Fix foto premuto prima di ogni impaginazione,
    /// quando il contesto non c'e', usa la configurazione del cliente. box null: solo le voci di
    /// default e la sezione generale. Senza regole valgono i default del Plugin.
    /// TASK-99de57d1: referenza e' il record della ref del box, per le regole condizionali; senza,
    /// quelle regole non valgono. Il tipo di lavorazione e' quello corrente.
    getConfigurazioneFixFoto(box, referenza = null) {
        var voci = [];
        var tipoLavorazione = null;
        try {
            if (typeof ficoProcess !== "undefined") {
                tipoLavorazione = ficoProcess.getTipoLavorazioneCorrente();
            }
        }
        catch (e) {
            tipoLavorazione = null;
        }
        //IST-460: la sigla dell'area della lavorazione, per le regole condizionali che la chiedono.
        var siglaArea = null;
        try {
            if (typeof ficoProcess !== "undefined") {
                var area = ficoProcess.getAreaLavorazioneCorrente();
                siglaArea = area != null && area.sigla != null ? area.sigla : null;
            }
        }
        catch (e) {
            siglaArea = null;
        }
        try {
            var etichetta = box != null ? box.label : null;
            var regole = this.regoleDallaCopia();
            var DB = null;
            var DBDef = null;
            var contesto = this.contestoCss;
            if (contesto != null && etichetta != null && contesto.etichettaBox == etichetta) {
                DB = contesto.DBallineamenti;
                DBDef = contesto.DBDefault;
            }
            else if (regole != null && typeof ficoProcess !== "undefined") {
                //Se il kit non si trova vale comunque la sezione generale.
                try {
                    var kit = this.kitDelleRegole(regole);
                    if (kit != null) {
                        DB = kit.fileModifiche ? kit.fileModifiche.operazioniPerBox : null;
                        DBDef = kit.fileModificheDef ? kit.fileModificheDef.operazioniPerBox : null;
                    }
                }
                catch (e) {
                    console.error("Code CSF-32: kit della lavorazione non trovato per il fix foto del box " + (etichetta || "") + ", uso la sezione generale: " + e);
                }
            }

            var delBox = db => Array.isArray(db) && etichetta != null
                ? db.find(el => el != null && Array.isArray(el.nomiBox) && el.nomiBox.includes(etichetta)) : null;
            var diDefault = db => Array.isArray(db)
                ? db.find(el => el != null && Array.isArray(el.nomiBox) && el.nomiBox.length == 0) : null;
            var generale = regole != null && regole.fixFoto != null ? regole.fixFoto : null;
            var generaleDelBox = generale != null && Array.isArray(generale.perBox) && etichetta != null
                ? generale.perBox.find(el => el != null && Array.isArray(el.nomiBox) && el.nomiBox.includes(etichetta)) : null;
            voci = [delBox(DB), delBox(DBDef), diDefault(DB), diDefault(DBDef),
                { fixFoto: generaleDelBox }, { fixFoto: generale }];
        }
        catch (e) {
            console.error("Code CSF-32: configurazione del fix foto del box " + (box != null ? box.label : "") + " non letta, uso i valori di default: " + e);
            voci = [];
        }
        return SistemazioneFoto.risolviConfigurazione(voci, referenza, tipoLavorazione, siglaArea);
    },

    /// TASK-9bf94d47: l'ultima copia delle regole scaricate, tenuta in memoria perche' il fix foto la
    /// chiede piu' volte per box. La rinnova getAllineamentiDB a ogni scaricamento; finche' non ce
    /// n'e' una si legge allineamenti.json, la copia di riserva su disco.
    regoleScaricate: null,

    /// TASK-9bf94d47: le regole scaricate (regoleScaricate), o null se non ce ne sono.
    regoleDallaCopia() {
        if (this.regoleScaricate == null) {
            //readFile e' di indexNew: senza, non c'e' una copia da leggere.
            if (typeof readFile !== "function") {
                return null;
            }
            var file = readFile(Utility.percorsoDati("allineamenti.json"));
            if (!file || !Array.isArray(file.modificheCssPerKit)) {
                return null;
            }
            this.regoleScaricate = file;
            cssSequenzaOperazioni.registraFasiDelFile(file);
        }
        return this.regoleScaricate;
    },

    /// I20-1026: i bounds su cui si misura la forma del box (largo, alto, standard). Sono quelli
    /// che il passaggio in corso ha ricevuto: la cella della griglia all'impaginazione, le misure
    /// attuali del box al fix. In mancanza valgono quelli del box.
    boundsFormaCorrente: null,

    /// I20-1026: i bounds per le condizioni di forma.
    boundsDellaForma(box) {
        if (Array.isArray(this.boundsFormaCorrente) && this.boundsFormaCorrente.length >= 4) {
            return this.boundsFormaCorrente;
        }
        try {
            return box != null ? box.geometricBounds : null;
        }
        catch (e) {
            return null;
        }
    },

    /// I20-1026: fonde nel DB le sovrastrutture del kit le cui condizioni sono vere per questo
    /// box, con cssFramework/sovrastrutture.js. Le condizioni si valutano sul box com'e' adesso,
    /// prima che il motore sposti qualcosa. Una sovrastruttura senza condizioni vale per tutti i
    /// box del kit. Se qualcosa va storto restano le regole di sempre.
    applicaSovrastrutture(DB, fileModifiche, box, itemRef) {
        try {
            if (fileModifiche == null || !Array.isArray(fileModifiche.sovrastrutture) || fileModifiche.sovrastrutture.length === 0) {
                return DB;
            }

            var me = this;
            var mappa = this.creaMappaturaBoxOriginale(box, []);
            var attive = fileModifiche.sovrastrutture.filter(function (sovrastruttura) {
                return sovrastruttura != null && sovrastruttura.operazioni != null
                    && me.checkAllConditions(mappa, itemRef, sovrastruttura.listSetCondizioni, box);
            });

            return sovrastrutture.fondiNelDB(DB, box.label, attive.map(s => s.operazioni));
        }
        catch (error) {
            console.error("Code CSF-21: sovrastrutture del box " + (box != null ? box.label : "") + " non applicate: " + error);
            return DB;
        }
    },

    /// I20-1026: quali loghi automatici della ref la regola disattiva vuole fuori da questo box, e
    /// quali dentro. Le regole si leggono dalla copia locale (allineamenti.json), con le
    /// sovrastrutture del kit; la forma si misura sui bounds dati - la cella della griglia
    /// all'impaginazione, le misure nuove al fix - o, in mancanza, su quelli del box.
    /// Restituisce { disattivati, attivati }, due insiemi di sigle (sovrastrutture.esitoDisattiva).
    /// Un logo che nessuna regola nomina non e' in nessuno dei due, e resta com'e'.
    disattivatiDallaForma(box, itemRef, bounds = null) {
        var esito = { disattivati: new Set(), attivati: new Set() };
        try {
            if (box == null || !box.isValid || itemRef == null
                || !Array.isArray(itemRef["Foto.ExtraAuto"]) || itemRef["Foto.ExtraAuto"].length === 0) {
                return esito;
            }

            var file = readFile(Utility.percorsoDati("allineamenti.json"));
            if (!file || !Array.isArray(file.modificheCssPerKit)) {
                return esito;
            }

            var kit = this.kitDelleRegole(file);
            if (kit == null || kit.fileModifiche == null) {
                return esito;
            }

            this.boundsFormaCorrente = Array.isArray(bounds) && bounds.length >= 4 ? bounds : box.geometricBounds;
            var DB = this.applicaSovrastrutture(kit.fileModifiche.operazioniPerBox, kit.fileModifiche, box, itemRef);
            var DBDef = kit.fileModificheDef == null ? null
                : kit.fileModificheDef === kit.fileModifiche ? DB
                : this.applicaSovrastrutture(kit.fileModificheDef.operazioniPerBox, kit.fileModificheDef, box, itemRef);

            var meccanica = box.label;
            var voce = function (lista, delBox) {
                if (!Array.isArray(lista)) {
                    return null;
                }
                return lista.find(el => el != null && Array.isArray(el.nomiBox)
                    && (delBox ? el.nomiBox.includes(meccanica) : el.nomiBox.length == 0)) || null;
            };
            var regole = sovrastrutture.regoleDisattiva([voce(DBDef, false), voce(DBDef, true), voce(DB, false), voce(DB, true)]);
            if (regole.length === 0) {
                return esito;
            }

            var me = this;
            var mappa = this.creaMappaturaBoxOriginale(box, []);
            var valutate = regole.map(function (regola) {
                return {
                    espressioni: (regola.elementi || []).map(e => me.makeRegexFromGroupName(e)),
                    vera: me.checkAllConditions(mappa, itemRef, regola.listSetCondizioni, box)
                };
            });

            return sovrastrutture.esitoDisattiva(itemRef["Foto.ExtraAuto"], valutate);
        }
        catch (error) {
            console.error("Code CSF-22: regola disattiva del box " + (box != null ? box.label : "") + " non valutata: " + error);
            return esito;
        }
    },

    /// I20-1026: porta il box alla sua forma. Toglie dal box i loghi automatici che la regola
    /// disattiva vuole fuori, e rimette quelli che vuole dentro e mancano, con
    /// FotoPlacer.piazzaFotoExtraAuto: la stessa strada dell'impaginazione. Un logo escluso
    /// dall'operatore (escluso) non si rimette mai: la sua scelta vince. Un logo disattivato
    /// non sta nel box, quindi non ne allarga l'ingombro, e torna quando il box cambia forma.
    /// Restituisce il box: un gruppo nuovo se si e' aggiunto qualcosa, perche' per mettere un
    /// elemento in un gruppo lo si scioglie e lo si rifa', come quando l'operatore include una
    /// foto extra dalla scheda.
    applicaDisattivazioni(box, itemRef, bounds = null) {
        try {
            var esito = this.disattivatiDallaForma(box, itemRef, bounds);
            if (esito.disattivati.size === 0 && esito.attivati.size === 0) {
                return box;
            }

            var voci = itemRef["Foto.ExtraAuto"].filter(e => e != null && e.tipo != 5);
            var daTogliere = new Set(voci.filter(e => esito.disattivati.has(e.sigla)).map(e => sovrastrutture.labelFotoExtraAuto(e)));
            var presenti = new Set();
            Array.from(box.allPageItems).forEach(function (item) {
                if (item == null || !item.isValid || !item.label) {
                    return;
                }
                if (daTogliere.has(item.label)) {
                    item.remove();
                }
                else {
                    presenti.add(item.label);
                }
            });

            var daAggiungere = voci.filter(e => e.escluso !== true && esito.attivati.has(e.sigla)
                && !presenti.has(sovrastrutture.labelFotoExtraAuto(e)));
            if (daAggiungere.length === 0) {
                return box;
            }

            var pagina = box.parentPage;
            var nuovi = daAggiungere.map(e => FotoPlacer.piazzaFotoExtraAuto(e, box, pagina)).filter(el => el != null);
            if (nuovi.length === 0) {
                return box;
            }

            var etichetta = box.label;
            var vecchi = box.pageItems.everyItem().getElements();
            box.ungroup();
            var gruppo = pagina.groups.add(vecchi.concat(nuovi));
            gruppo.label = etichetta;
            return gruppo;
        }
        catch (error) {
            console.error("Code CSF-23: regola disattiva non applicata al box " + (box != null ? box.label : "") + ": " + error);
            return box;
        }
    },

    /// TASK-12cf863c: allinea il testo di una casella come chiede una regola allineamentiTesto (normalizzata):
    /// orizzontale a tutti i paragrafi, verticale alla casella; quello che la regola non dice resta com'e'. Un
    /// elemento che non e' una casella di testo, o non si lascia allineare, resta com'era.
    allineaTestoDellaCasella(item, regola) {
        try {
            var casella = this.casellaVera(item);
            if (!this.isTextFrame(casella)) {
                return;
            }
            var orizzontale = { sinistra: Justification.LEFT_ALIGN, centro: Justification.CENTER_ALIGN, destra: Justification.RIGHT_ALIGN }[regola.orizzontale];
            var verticale = { alto: VerticalJustification.TOP_ALIGN, centro: VerticalJustification.CENTER_ALIGN, basso: VerticalJustification.BOTTOM_ALIGN }[regola.verticale];
            if (orizzontale != null) {
                casella.paragraphs.everyItem().justification = orizzontale;
            }
            if (verticale != null) {
                casella.textFramePreferences.verticalJustification = verticale;
            }
        }
        catch (e) {
            console.warn("Code CSF-35: testo di " + item.label + " non allineato (" + regola.nomeGruppo + "): " + e);
        }
    },

    /// I20-1308: le regole stiliOggetto e rimozioni del box (cssFramework/stiliERimozioni), cercate nelle
    /// quattro voci come la regola disattiva. Girano prima della mappa del box e del ridimensionamento,
    /// con le condizioni di sempre valutate sul box com'e': lo stile di oggetto va agli elementi nominati,
    /// di qualunque tipo, e gli elementi da togliere escono dal box, cosi' non contano per le regole che
    /// seguono. Uno stile che il documento non ha lascia l'elemento com'e', con la CSF-35 in console.
    /// Restituisce il box.
    applicaStiliERimozioni(box, itemRef, DB, DBDef, prefissiDerivati) {
        try {
            if (box == null || !box.isValid) {
                return box;
            }
            var meccanica = box.label;
            var voce = function (lista, delBox) {
                if (!Array.isArray(lista)) {
                    return null;
                }
                return lista.find(el => el != null && Array.isArray(el.nomiBox)
                    && (delBox ? el.nomiBox.includes(meccanica) : el.nomiBox.length == 0)) || null;
            };
            var voci = [voce(DBDef, false), voce(DBDef, true), voce(DB, false), voce(DB, true)];
            var stili = cssStiliERimozioni.regoleDelBox(voci, "stiliOggetto");
            var rimozioni = cssStiliERimozioni.regoleDelBox(voci, "rimozioni");
            //TASK-12cf863c: e l'allineamento del testo delle caselle (allineamentiTesto).
            var allineamentiTesto = cssStiliERimozioni.regoleDelBox(voci, "allineamentiTesto");
            if (stili.length === 0 && rimozioni.length === 0 && allineamentiTesto.length === 0) {
                return box;
            }

            var me = this;
            var mappa = this.creaMappaturaBoxOriginale(box, prefissiDerivati || []);
            var vera = function (regola) {
                return me.checkAllConditions(mappa, itemRef, regola.listSetCondizioni, box);
            };
            var stiliVeri = stili.filter(vera);
            var rimozioniVere = rimozioni.filter(vera);
            var allineamentiVeri = allineamentiTesto.filter(vera);
            if (stiliVeri.length === 0 && rimozioniVere.length === 0 && allineamentiVeri.length === 0) {
                return box;
            }

            var elementi = Array.from(box.allPageItems).filter(item => item != null && item.isValid && item.label);
            var nominati = function (regola) {
                return elementi.filter(item => item.isValid && cssStiliERimozioni.nominaElemento(regola, Utility.parseLabel(item.label)));
            };

            stiliVeri.forEach(function (regola) {
                var stile = TestoTag.parseObjStile(regola.stile);
                if (stile == null || !stile.isValid) {
                    console.warn("Code CSF-35: stile di oggetto " + regola.stile + " non trovato nel documento: il box " + meccanica + " resta con lo stile del modello");
                    return;
                }
                nominati(regola).forEach(function (item) {
                    item.appliedObjectStyle = stile;
                });
            });

            allineamentiVeri.forEach(function (regola) {
                nominati(regola).forEach(function (item) {
                    me.allineaTestoDellaCasella(item, regola);
                });
            });

            rimozioniVere.forEach(function (regola) {
                nominati(regola).forEach(function (item) {
                    item.remove();
                });
            });
            return box;
        }
        catch (error) {
            console.error("Code CSF-35: stili di oggetto e rimozioni non applicati al box " + (box != null ? box.label : "") + ": " + error);
            return box;
        }
    },

    /// I20-1026: il kit di regole della lavorazione corrente, come lo scelgono le applicazioni
    /// del CSS: area e canale, poi la sola area, poi il solo canale; il default e' il kit senza
    /// area e senza canale.
    kitDelleRegole(file) {
        var area = ficoProcess.getAreaLavorazioneCorrente();
        var canale = canaleDellaGrafica();
        var tipoLavorazione = ficoProcess.getTipoLavorazioneCorrente();
        var formatoObj = ficoProcess.getFormatoLavorazioneCorrente();
        if (area == null || canale == null || tipoLavorazione == null || tipoLavorazione == 0 || formatoObj == null) {
            return null;
        }

        var vale = function (el) {
            return (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.length === 0 || el.kit.kitTipoLavorazioniValide.includes(tipoLavorazione))
                && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.length === 0 || el.kit.kitFormatiValidi.includes(formatoObj.codice));
        };
        var conAree = el => el.kit.areeValide != null && el.kit.areeValide.length > 0;
        var conCanali = el => el.kit.canaliValidi != null && el.kit.canaliValidi.length > 0;
        var kit = file.modificheCssPerKit;

        var fileModifiche = kit.find(el => vale(el) && conAree(el) && el.kit.areeValide.includes(area.sigla) && conCanali(el) && el.kit.canaliValidi.includes(canale.sigla))
            || kit.find(el => vale(el) && conAree(el) && el.kit.areeValide.includes(area.sigla) && !conCanali(el))
            || kit.find(el => vale(el) && !conAree(el) && conCanali(el) && el.kit.canaliValidi.includes(canale.sigla));
        var fileModificheDef = kit.find(el => vale(el) && !conAree(el) && !conCanali(el));

        return {
            fileModifiche: fileModifiche || fileModificheDef,
            fileModificheDef: fileModificheDef
        };
    },

    /// I20-1026: la distanza di un followAnchor: i mm di distance, piu' distancePercentuale per
    /// cento della dimensione del gruppo seguito sull'asse dell'ancora - la larghezza per x,
    /// l'altezza per y. Il bollo "a un quarto dell'altezza della foto" e' distancePercentuale 25.
    distanzaDellAncora(anchor, gruppoBounds, direction) {
        var mm = Number(anchor.distance) || 0;
        var percentuale = Number(anchor.distancePercentuale);
        if (!isFinite(percentuale) || percentuale === 0 || !Array.isArray(gruppoBounds)) {
            return mm;
        }
        var dimensione = direction == "y" ? gruppoBounds[2] - gruppoBounds[0] : gruppoBounds[3] - gruppoBounds[1];
        return mm + dimensione * percentuale / 100;
    },

    /*
     * Contesto dell'ultima applicazione del CSS a un box: consente ai passaggi successivi
     * (scelta dello spazio foto, operazioni del momento dopoFixFoto, ricomposizione) di
     * lavorare senza rileggere il file delle regole a ogni box.
     */
    contestoCss: null,

    /// Ricorda su cosa si sta lavorando: box, bounds da impaginato, mappa originale, referenza,
    /// i due DB e i prefissi delle copie. Serve perche' passare questi dati come parametri lungo
    /// tutte le catene di chiamate era impraticabile.
    /// Il prezzo e' che il motore lavora su un box alla volta e NON e' rientrante: due box in
    /// parallelo si sovrascriverebbero il contesto a vicenda.
    memorizzaContestoCss(box, boundsBoxImpaginato, mappaBoxOriginale, itemRef, DBallineamenti, DBDefault) {
        this.contestoCss = {
            etichettaBox: box != null ? box.label : null,
            //I20-1240: l'etichetta non basta a riconoscere il box (ci sono tanti BOX1): le fasi della
            //sequenza del fix foto usano questo contesto solo se e' proprio di quel box.
            idBox: box != null ? box.id : null,
            boundsBoxImpaginato: boundsBoxImpaginato,
            mappaBoxOriginale: mappaBoxOriginale,
            itemRef: itemRef,
            DBallineamenti: DBallineamenti,
            DBDefault: DBDefault,
            prefissiDerivati: this.getPrefissiDerivati(box, DBallineamenti, DBDefault)
        };

        return this.contestoCss;
    },

    /// Ridimensiona il contenuto del box per le misure che la griglia gli ha assegnato.
    /// Non misura il box sui suoi bounds dichiarati ma sull'ingombro degli elementi VISIBILI,
    /// prendendo il piu' stretto fra i due: un box il cui riquadro e' piu' grande del contenuto
    /// non deve ingrandire tutto in proporzione al vuoto.
    /// IST-589: etichetteDelModello, se c'e', limita il ridimensionamento agli elementi del modello del box
    /// (cssComposizioneBox.fuoriDalRidimensionamento): la passa il Fix referenza, che trova il box gia'
    /// composto. Gli altri elementi restano dove sono, e li dispongono gli allineamenti.
    applicaRidimensionamento(box, boxInGrigliaBounds, mappaBoxOriginale, itemRef, DBallineamenti, DBDef, etichetteDelModello = null, prefissiDerivati = []) {
        try{

            this.etichetteSegnalate = [];

            let wBOX_ridimensionato = boxInGrigliaBounds[3] - boxInGrigliaBounds[1];
            let hBOX_ridimensionato = boxInGrigliaBounds[2] - boxInGrigliaBounds[0];
    
            var boxOriginalBounds = box.geometricBounds.slice();
    
            //mappiamo il box
            var boundsVisibleBox = null;
            //calcoliamo i bounds del box usando i bounds dei suoi elementi visibili, prendiamo [minY, minX, maxY, maxX]
            for (var i = 0; i < box.allPageItems.length; i++) {
                var item = box.allPageItems[i];
                //dobbiamo controllare se lui o uno dei suoi genitori è nascosto
                var parent = item.parent;
                var itemVisible = item.visible;
                while (parent.constructorName != "Spread" && parent.constructorName != "Document") {
                    if (!parent.visible) {
                        itemVisible = false;
                        break;
                    }
                    parent = parent.parent;
                }

                if (itemVisible && item.geometricBounds) {
                    if (!boundsVisibleBox) {
                        boundsVisibleBox = item.geometricBounds.slice();
                    } else {
                        if (item.geometricBounds[0] < boundsVisibleBox[0])
                            boundsVisibleBox[0] = item.geometricBounds[0];
                        if (item.geometricBounds[1] < boundsVisibleBox[1])
                            boundsVisibleBox[1] = item.geometricBounds[1];
                        if (item.geometricBounds[2] > boundsVisibleBox[2])
                            boundsVisibleBox[2] = item.geometricBounds[2];
                        if (item.geometricBounds[3] > boundsVisibleBox[3])
                            boundsVisibleBox[3] = item.geometricBounds[3];
                    }
                }
            }

            //li confrontiamo con i bounds del box e per ognuno prendiamo quello che darebbe il box più piccolo
            if (!boundsVisibleBox) {
                //Se non ci sono elementi visibili usiamo i bounds del box
                boundsVisibleBox = box.geometricBounds.slice();
            } else {
                if (boxOriginalBounds[0] > boundsVisibleBox[0])
                    boundsVisibleBox[0] = boxOriginalBounds[0];
                if (boxOriginalBounds[1] > boundsVisibleBox[1])
                    boundsVisibleBox[1] = boxOriginalBounds[1];
                if (boxOriginalBounds[2] < boundsVisibleBox[2])
                    boundsVisibleBox[2] = boxOriginalBounds[2];
                if (boxOriginalBounds[3] < boundsVisibleBox[3])
                    boundsVisibleBox[3] = boxOriginalBounds[3];
            }

            let wBOX = boundsVisibleBox[3] - boundsVisibleBox[1];
            let hBOX = boundsVisibleBox[2] - boundsVisibleBox[0];

            let percIngrandimentoX = wBOX_ridimensionato / wBOX;
            let percIngrandimentoY = hBOX_ridimensionato / hBOX;

            var diff_x =  wBOX_ridimensionato - wBOX;
            var diff_y =  hBOX_ridimensionato - hBOX;
            var meccanica = box.label;


            var elementDB = DBallineamenti ? DBallineamenti.find(el => el.nomiBox.includes(meccanica)) : null;
            var elementDBDefault = DBallineamenti ? DBallineamenti.find(el => el.nomiBox.length == 0) : null;

            var elementDefaultDB = DBDef ? DBDef.find(el => el.nomiBox.includes(meccanica)) : null;
            var elementDefaultDBDefault = DBDef ? DBDef.find(el => el.nomiBox.length == 0) : null;


            if (!elementDB && !elementDBDefault) {
                console.error("Non è stato trovato nessun allineamento per la meccanica " + meccanica + " e l'allineamento di default non è definito");
                return;
            }

            var listFitToDo = [];

            for (var $gn = 0; $gn < box.allPageItems.length; $gn++) {
                var item = box.allPageItems[$gn];
                if(item.label == ""){
                    continue;
                }
                if (cssComposizioneBox.fuoriDalRidimensionamento(item.label, etichetteDelModello, prefissiDerivati)) {
                    continue;
                }

                //cerchiamo nell'allineamento.ridimensionamenti l'elemento che contiene il nome dell'elemento, prendiamo l'ultimo se ce ne sono più di uno
                    
                var ridimensionamentoElemento = null;
                if(elementDB){
                    ridimensionamentoElemento = elementDB.ridimensionamenti.find(el => {
                        return el.gruppoEtichette.some(etichetta => {
                            if (etichetta.includes('*')) {
                                // Convert the wildcard pattern to a regular expression
                                var regex = this.makeRegexFromGroupName(etichetta);
                                return regex.test(Utility.parseLabel(item.label));
                            } else {
                                return etichetta === Utility.parseLabel(item.label);
                            }
                        });
                    });

                    if(ridimensionamentoElemento && ridimensionamentoElemento.listSetCondizioni != null){
                        var condizioneValida = this.checkAllConditions(mappaBoxOriginale, itemRef, ridimensionamentoElemento.listSetCondizioni, box);
                        if(!condizioneValida){
                            ridimensionamentoElemento = null;
                        }
                    }
                }

                //proviamo a cercarlo in quello di default
                if (!ridimensionamentoElemento && elementDBDefault) {
                    ridimensionamentoElemento = elementDBDefault.ridimensionamenti.find(el => {
                        return el.gruppoEtichette.some(etichetta => {
                            if (etichetta.includes('*')) {
                                // Convert the wildcard pattern to a regular expression
                                var regex = this.makeRegexFromGroupName(etichetta);
                                return regex.test(Utility.parseLabel(item.label));
                            } else {
                                return etichetta === Utility.parseLabel(item.label);
                            }
                        });
                    });

                    if(ridimensionamentoElemento && ridimensionamentoElemento.listSetCondizioni != null){
                        var condizioneValida = this.checkAllConditions(mappaBoxOriginale, itemRef, ridimensionamentoElemento.listSetCondizioni, box);
                        if(!condizioneValida){
                            ridimensionamentoElemento = null;
                        }
                    }
                }

                //se non è stato trovato l'elemento prendiamo se c'è dove gruppoEtichette è vuoto se c'è
                if (!ridimensionamentoElemento && elementDB) {
                    ridimensionamentoElemento = elementDB.ridimensionamenti.find(el => el.gruppoEtichette.length == 0);

                    if(ridimensionamentoElemento && ridimensionamentoElemento.listSetCondizioni != null){
                        var condizioneValida = this.checkAllConditions(mappaBoxOriginale, itemRef, ridimensionamentoElemento.listSetCondizioni, box);
                        if(!condizioneValida){
                            ridimensionamentoElemento = null;
                        }
                    }
                }

                if (!ridimensionamentoElemento && elementDBDefault) {
                    ridimensionamentoElemento = elementDBDefault.ridimensionamenti.find(el => el.gruppoEtichette.length == 0);

                    if(ridimensionamentoElemento && ridimensionamentoElemento.listSetCondizioni != null){
                        var condizioneValida = this.checkAllConditions(mappaBoxOriginale, itemRef, ridimensionamentoElemento.listSetCondizioni, box);
                        if(!condizioneValida){
                            ridimensionamentoElemento = null;
                        }
                    }
                }

                if (!ridimensionamentoElemento) {
                    if (elementDefaultDB) {
                        ridimensionamentoElemento = elementDefaultDB.ridimensionamenti.find(el => {
                            return el.gruppoEtichette.some(etichetta => {
                                if (etichetta.includes('*')) {
                                    // Convert the wildcard pattern to a regular expression
                                    var regex = this.makeRegexFromGroupName(etichetta);
                                    return regex.test(Utility.parseLabel(item.label));
                                } else {
                                    return etichetta === Utility.parseLabel(item.label);
                                }
                            });
                        });

                        if (ridimensionamentoElemento && ridimensionamentoElemento.listSetCondizioni != null) {
                            var condizioneValida = this.checkAllConditions(mappaBoxOriginale, itemRef, ridimensionamentoElemento.listSetCondizioni, box);
                            if (!condizioneValida) {
                                ridimensionamentoElemento = null;
                            }
                        }
                    }

                    //proviamo a cercarlo in quello di default
                    if (!ridimensionamentoElemento && elementDefaultDBDefault) {
                        ridimensionamentoElemento = elementDefaultDBDefault.ridimensionamenti.find(el => {
                            return el.gruppoEtichette.some(etichetta => {
                                if (etichetta.includes('*')) {
                                    // Convert the wildcard pattern to a regular expression
                                    var regex = this.makeRegexFromGroupName(etichetta);
                                    return regex.test(Utility.parseLabel(item.label));
                                } else {
                                    return etichetta === Utility.parseLabel(item.label);
                                }
                            });
                        });

                        if (ridimensionamentoElemento && ridimensionamentoElemento.listSetCondizioni != null) {
                            var condizioneValida = this.checkAllConditions(mappaBoxOriginale, itemRef, ridimensionamentoElemento.listSetCondizioni, box);
                            if (!condizioneValida) {
                                ridimensionamentoElemento = null;
                            }
                        }
                    }

                    //se non è stato trovato l'elemento prendiamo se c'è dove gruppoEtichette è vuoto se c'è
                    if (!ridimensionamentoElemento && elementDefaultDB) {
                        ridimensionamentoElemento = elementDefaultDB.ridimensionamenti.find(el => el.gruppoEtichette.length == 0);

                        if (ridimensionamentoElemento && ridimensionamentoElemento.listSetCondizioni != null) {
                            var condizioneValida = this.checkAllConditions(mappaBoxOriginale, itemRef, ridimensionamentoElemento.listSetCondizioni, box);
                            if (!condizioneValida) {
                                ridimensionamentoElemento = null;
                            }
                        }
                    }

                    if (!ridimensionamentoElemento && elementDefaultDBDefault) {
                        ridimensionamentoElemento = elementDefaultDBDefault.ridimensionamenti.find(el => el.gruppoEtichette.length == 0);

                        if (ridimensionamentoElemento && ridimensionamentoElemento.listSetCondizioni != null) {
                            var condizioneValida = this.checkAllConditions(mappaBoxOriginale, itemRef, ridimensionamentoElemento.listSetCondizioni, box);
                            if (!condizioneValida) {
                                ridimensionamentoElemento = null;
                            }
                        }
                    }
                }

                if (!ridimensionamentoElemento) {
                    console.warn("Non è stato trovato nessun ridimensionamento per l'elemento " + Utility.parseLabel(item.label) + " della meccanica " + meccanica);
                    continue;
                }

                

                //controlliamo il tipo di ridimensionamento su X e Y (Ridimensionamento.X e Ridimensionamento.Y)
                var ridX = this.enumAxisResizeMode(ridimensionamentoElemento.ridimensionamento.x);
                var ridY = this.enumAxisResizeMode(ridimensionamentoElemento.ridimensionamento.y);


                switch (ridX) {
                    case "proporzionale":
                        //Ridimensionamento proporzionale
                        //usiamo la percentuale di ingrandimento calcolata per modificare i bounds
                        mappaBoxOriginale[Utility.parseLabel(item.label)].bounds = [
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[0],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[1] * percIngrandimentoX,
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[2],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[3] * percIngrandimentoX,
                        ];
                        break;
                    case "ingrandimento_lineare":
                        //allarghiamo l'elemento aggiungendo al bounds 3 la diff_x
                        mappaBoxOriginale[Utility.parseLabel(item.label)].bounds = [
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[0],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[1],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[2],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[3] + diff_x
                        ];
                        break;
                    case "spostamento_lineare":
                        //spostiamo l'elemento aggiungendo ai bounds 1,3 la diff_x
                        mappaBoxOriginale[Utility.parseLabel(item.label)].bounds = [
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[0],      
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[1] + diff_x,
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[2],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[3] + diff_x
                        ];
                        break;
                    case "spostamento_lineare_centrato":
                        //spostiamo l'elemento aggiungendo ai bounds 1,3 la diff_x
                        mappaBoxOriginale[Utility.parseLabel(item.label)].bounds = [
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[0],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[1] + diff_x/2,
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[2],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[3] + diff_x/2
                        ];
                        break;
                    default:
                        //niente
                        break;
                }

                switch (ridY) {
                    case "proporzionale":
                        //Ridimensionamento proporzionale
                        //usiamo la percentuale di ingrandimento calcolata per modificare i bounds
                        mappaBoxOriginale[Utility.parseLabel(item.label)].bounds = [
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[0] * percIngrandimentoY,
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[1],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[2] * percIngrandimentoY,
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[3],
                        ];
                        break;
                    case "ingrandimento_lineare":
                        //allarghiamo l'elemento aggiungendo al bounds 2 la diff_y
                        mappaBoxOriginale[Utility.parseLabel(item.label)].bounds = [
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[0],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[1],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[2] + diff_y,
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[3]
                        ];
                        break;
                    case "spostamento_lineare":
                        //spostiamo l'elemento aggiungendo ai bounds 0,2 la diff_y
                        mappaBoxOriginale[Utility.parseLabel(item.label)].bounds = [
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[0] + diff_y,
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[1],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[2] + diff_y,
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[3]
                        ];
                        break;
                    case "spostamento_lineare_centrato":
                        //spostiamo l'elemento aggiungendo ai bounds 0,2 la diff_y
                        mappaBoxOriginale[Utility.parseLabel(item.label)].bounds = [
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[0] + diff_y/2,
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[1],
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[2] + diff_y/2,
                            mappaBoxOriginale[Utility.parseLabel(item.label)].bounds[3]
                        ];
                        break;
                    default:
                        //niente
                        break;
                }

                if (mappaBoxOriginale[Utility.parseLabel(item.label)]) {
                    //applichiamo i nuovi bounds all'elemento.
                    //I20-1026: le posizioni si misurano dall'angolo in alto a sinistra della CELLA
                    //(boxInGrigliaBounds), non da quello del gruppo. All'impaginazione coincidono; al
                    //fix no, se l'operatore ha mosso il bordo alto o quello sinistro: misurando dal
                    //gruppo la base finiva sopra la cella e gli allineamenti lavoravano su posizioni
                    //false. La mappa ha gia' sommato lo spostamento, quindi l'elemento va dove dice la mappa.
                    //Chi cosi' sporge dalla cella NON rientra qui, elemento per elemento: nel BOX7 di
                    //Edro21 la descrizione rientrava e il BIS, nello stesso gruppo InDesign, no, e
                    //finiva dentro la sua cornice. Rientra subito dopo, in applicaRidimensionamentoCss,
                    //con fixOverflowFromBox: stringe le caselle e muove gli elementi di primo livello,
                    //un gruppo intero, prima che la mappa si ricostruisca dal box.
                    var relativi = mappaBoxOriginale[Utility.parseLabel(item.label)].bounds;

                    if(ridY != null){
                        item.geometricBounds = [
                            boxInGrigliaBounds[0] + relativi[0],
                            item.geometricBounds[1],
                            boxInGrigliaBounds[0] + relativi[2],
                            item.geometricBounds[3]
                        ];
                    }

                    if (ridX != null) {
                        item.geometricBounds = [
                            item.geometricBounds[0],
                            boxInGrigliaBounds[1] + relativi[1],
                            item.geometricBounds[2],
                            boxInGrigliaBounds[1] + relativi[3]
                        ];
                    }
                }


                //facciamo un controllo che l'elemento sia ancora dentro il box, se non lo è lo riportiamo dentro
                // if (mappaBoxOriginale[item.label] && !item.label.startsWith ("base")) {
                //     //controllo superiore
                //     if (boxOriginalBounds[0] + mappaBoxOriginale[item.label].bounds[0] < boxInGrigliaBounds[0]) {
                //         let diffFuori = boxInGrigliaBounds[0] - (boxOriginalBounds[0] + mappaBoxOriginale[item.label].bounds[0]);
                //         //spostiamo l'elemento dentro
                //         item.move(undefined, [0, -diffFuori]);
                //     }
                //     //controllo sinistro
                //     if (boxOriginalBounds[1] + mappaBoxOriginale[item.label].bounds[1] < boxInGrigliaBounds[1]) {
                //         let diffFuori = boxInGrigliaBounds[1] - (boxOriginalBounds[1] + mappaBoxOriginale[item.label].bounds[1]);
                //         //spostiamo l'elemento dentro
                //         item.move(undefined, [-diffFuori, 0]);
                //     }
                //     //controllo inferiore
                //     if (boxOriginalBounds[0] + mappaBoxOriginale[item.label].bounds[2] > boxInGrigliaBounds[2]) {
                //         let diffFuori = (boxOriginalBounds[0] + mappaBoxOriginale[item.label].bounds[2]) - boxInGrigliaBounds[2];
                //         //spostiamo l'elemento dentro
                //         item.move(undefined, [0, -diffFuori]);
                //     }
                //     //controllo destro
                //     if (boxOriginalBounds[1] + mappaBoxOriginale[item.label].bounds[3] > boxInGrigliaBounds[3]) {
                //         let diffFuori = (boxOriginalBounds[1] + mappaBoxOriginale[item.label].bounds[3]) - boxInGrigliaBounds[3];
                //         //spostiamo l'elemento dentro
                //         item.move(undefined, [-diffFuori, 0]);
                //     }
                // }
                
                //TASK-15997dbb: l'overflow si corregge sull'elemento stesso: i membri dei gruppi sono gia' in
                //allPageItems e hanno il loro giro qui (prima getItemContained, che con i figli generici non trovava niente).
                if (item.constructorName == "TextFrame" && item.overflows) {
                    applyOverflowFix(boxInGrigliaBounds, item);
                }

                if(ridimensionamentoElemento.finalFit && ridimensionamentoElemento.finalFit.length > 0){
                    //cerchiamo se l'item è in lista di FinalFit
                    //facciamo la regex
                    for(var f=0; f<ridimensionamentoElemento.finalFit.length; f++){
                        var fit = ridimensionamentoElemento.finalFit[f];
                        if (fit.nomiElementi.some(etichetta => {
                            if (etichetta.includes('*')) {
                                // Convert the wildcard pattern to a regular expression
                                var regex = this.makeRegexFromGroupName(etichetta);
                                return regex.test(Utility.parseLabel(item.label));
                            } else {
                                return etichetta === Utility.parseLabel(item.label);
                            }
                        })) {
                            listFitToDo.push(fit);
                            break;
                        }
                    }
                }
            }

            if(listFitToDo.length > 0){
                //rimuoviamo i duplicati (se un elemento è presente più volte in lista)
                this.finalFit(mappaBoxOriginale, listFitToDo);
            }

        }
        catch (error) {
            //console.error("Errore nel ridimensionamentoCustom della box " + box.label);
            console.error(error);
        }
    },

    /// Le regole che devono girare DOPO che le dimensioni si sono assestate.
    applicaPostRidimensionamento(box, mappaBoxOriginale, itemRef, DBallineamenti, DBDef) {
        try {

            mappaBoxOriginale = CssFramework.updateMap(mappaBoxOriginale);

            var meccanica = box.label;
            var elementDB = DBallineamenti ? DBallineamenti.find(el => el.nomiBox.includes(meccanica)) : null;
            var elementDBDefault = DBallineamenti ? DBallineamenti.find(el => el.nomiBox.length == 0) : null;

            var elementDefaultDB = DBDef ? DBDef.find(el => el.nomiBox.includes(meccanica)) : null;
            var elementDefaultDBDefault = DBDef ? DBDef.find(el => el.nomiBox.length == 0) : null;

            if (!elementDB && !elementDBDefault) {
                console.error("Non è stato trovato nessun allineamento per la meccanica " + meccanica + " e l'allineamento di default non è definito");
                return;
            }

            var listPostRidimensionamenti = [];

            if (elementDefaultDBDefault) {
                for (var i = 0; i < elementDefaultDBDefault.postRidimensionamenti.length; i++) {
                    var postRidimensionamento = elementDefaultDBDefault.postRidimensionamenti[i];

                    // cerchiamo se il NomeGruppo è presente in elementDefaultDB, elementDB o elementDBDefault, se c'è per ora saltiamo
                    if ((elementDefaultDB && elementDefaultDB.postRidimensionamenti.find(el => el.nomeGruppo == postRidimensionamento.nomeGruppo)) ||
                        (elementDB && elementDB.postRidimensionamenti.find(el => el.nomeGruppo == postRidimensionamento.nomeGruppo)) ||
                        (elementDBDefault && elementDBDefault.postRidimensionamenti.find(el => el.nomeGruppo == postRidimensionamento.nomeGruppo))) {
                        continue;
                    }

                    listPostRidimensionamenti.push(postRidimensionamento);

                    // // recuperiamo tutti gli elementi listati in gruppoEtichette
                    // var gruppoElementi = [];
                    // for (var j = 0; j < postRidimensionamento.gruppoEtichette.length; j++) {
                    //     var labelElemento = postRidimensionamento.gruppoEtichette[j];
                    //     var isItemLinkLabel = /\[itemLink\]$/i.test(labelElemento);
                        
                    //     var regex = this.makeRegexFromGroupName(labelElemento);
                    //     for (var key in mappaBoxOriginale) {
                    //         if (regex.test(key)) {
                    //             gruppoElementi.push({
                    //                 elemento: mappaBoxOriginale[key],
                    //                 isItemLink: isItemLinkLabel
                    //             });
                    //         }
                    //     }
                    // }

                    // // qui inseriremo i PostRidimensionamenti
                    // for (var k = 0; k < gruppoElementi.length; k++) {
                    //     var elemento = gruppoElementi[k];
                    //     this.applicaPostRidimensionamenti(elemento.elemento, mappaBoxOriginale, itemRef, postRidimensionamento.ridimensionamenti, box, elemento.isItemLink);
                    // }

                    // if (postRidimensionamento.finalFit && postRidimensionamento.finalFit.length > 0) {
                    //     this.finalFit(mappaBoxOriginale, postRidimensionamento.finalFit);
                    // }
                }
            }

            // ripetiamo per elementDefaultDB se esiste
            if (elementDefaultDB) {
                for (var i = 0; i < elementDefaultDB.postRidimensionamenti.length; i++) {
                    var postRidimensionamento = elementDefaultDB.postRidimensionamenti[i];

                    // cerchiamo se il NomeGruppo è presente in elementDB o elementDBDefault, se c'è per ora saltiamo
                    if ((elementDB && elementDB.postRidimensionamenti.find(el => el.nomeGruppo == postRidimensionamento.nomeGruppo)) ||
                        (elementDBDefault && elementDBDefault.postRidimensionamenti.find(el => el.nomeGruppo == postRidimensionamento.nomeGruppo))) {
                        continue;
                    }

                    listPostRidimensionamenti.push(postRidimensionamento);


                    // // recuperiamo tutti gli elementi listati in gruppoEtichette
                    // var gruppoElementi = [];
                    // for (var j = 0; j < postRidimensionamento.gruppoEtichette.length; j++) {
                    //     var labelElemento = postRidimensionamento.gruppoEtichette[j];
                    //     var isItemLinkLabel = /\[itemLink\]$/i.test(labelElemento);
                    //     var regex = this.makeRegexFromGroupName(labelElemento);
                    //     for (var key in mappaBoxOriginale) {
                    //         if (regex.test(key)) {
                    //             gruppoElementi.push({
                    //                 elemento: mappaBoxOriginale[key],
                    //                 isItemLink: isItemLinkLabel
                    //             });
                    //         }
                    //     }
                    // }

                    // // qui inseriremo i PostRidimensionamenti
                    // for (var k = 0; k < gruppoElementi.length; k++) {
                    //     var elemento = gruppoElementi[k];
                    //     this.applicaPostRidimensionamenti(elemento.elemento, mappaBoxOriginale, itemRef, postRidimensionamento.ridimensionamenti, box, elemento.isItemLink);
                    // }

                    // if (postRidimensionamento.finalFit && postRidimensionamento.finalFit.length > 0) {
                    //     this.finalFit(mappaBoxOriginale, postRidimensionamento.finalFit);
                    // }
                }
            }



            if (elementDBDefault) {
                for (var i = 0; i < elementDBDefault.postRidimensionamenti.length; i++) {
                    var postRidimensionamento = elementDBDefault.postRidimensionamenti[i];

                    //cerchiamo se il NomeGruppo è presente in elementDB, se c'è per ora saltiamo
                    if (elementDB) {
                        if (elementDB.postRidimensionamenti.find(el => el.nomeGruppo == postRidimensionamento.nomeGruppo)) {
                            continue;
                        }
                    }

                    listPostRidimensionamenti.push(postRidimensionamento);


                    // //recuperiamo tutti gli elementi listati in gruppoEtichette
                    // var gruppoElementi = [];
                    // for (var j = 0; j < postRidimensionamento.gruppoEtichette.length; j++) {
                    //     var labelElemento = postRidimensionamento.gruppoEtichette[j];
                    //     var isItemLinkLabel = /\[itemLink\]$/i.test(labelElemento);
                    //     var regex = this.makeRegexFromGroupName(labelElemento);
                    //     for (var key in mappaBoxOriginale) {
                    //         if (regex.test(key)) {
                    //             gruppoElementi.push({
                    //                 elemento: mappaBoxOriginale[key],
                    //                 isItemLink: isItemLinkLabel
                    //             });
                    //         }
                    //     }
                    // }

                    // //qui inseriremo i PostRidimensionamenti
                    // for (var k = 0; k < gruppoElementi.length; k++) {
                    //     var elemento = gruppoElementi[k];
                    //     this.applicaPostRidimensionamenti(elemento.elemento, mappaBoxOriginale, itemRef, postRidimensionamento.ridimensionamenti, box, elemento.isItemLink);
                    // }

                    // if (postRidimensionamento.finalFit && postRidimensionamento.finalFit.length > 0) {
                    //     this.finalFit(mappaBoxOriginale, postRidimensionamento.finalFit);
                    // }
                }
            }


            //ripetiamo per elementDB se esiste
            if (elementDB) {
                for (var i = 0; i < elementDB.postRidimensionamenti.length; i++) {
                    var postRidimensionamento = elementDB.postRidimensionamenti[i];
                    listPostRidimensionamenti.push(postRidimensionamento);


                    // //recuperiamo tutti gli elementi listati in gruppoEtichette
                    // var gruppoElementi = [];
                    // for (var j = 0; j < postRidimensionamento.gruppoEtichette.length; j++) {
                    //     var labelElemento = postRidimensionamento.gruppoEtichette[j];
                    //     var isItemLinkLabel = /\[itemLink\]$/i.test(labelElemento);
                    //     var regex = this.makeRegexFromGroupName(labelElemento);
                    //     for (var key in mappaBoxOriginale) {
                    //         if (regex.test(key)) {
                    //             gruppoElementi.push({
                    //                 elemento: mappaBoxOriginale[key],
                    //                 isItemLink: isItemLinkLabel
                    //             });
                    //         }
                    //     }
                    // }

                    // //qui inseriremo i PostRidimensionamenti
                    // for (var k = 0; k < gruppoElementi.length; k++) {
                    //     var elemento = gruppoElementi[k];
                    //     this.applicaPostRidimensionamenti(elemento.elemento, mappaBoxOriginale, itemRef, postRidimensionamento.ridimensionamenti, box, elemento.isItemLink);
                    // }

                    // if (postRidimensionamento.finalFit && postRidimensionamento.finalFit.length > 0) {
                    //     this.finalFit(mappaBoxOriginale, postRidimensionamento.finalFit);
                    // }
                }
            }

            listPostRidimensionamenti = listPostRidimensionamenti.sort((a, b) => {a.ordine - b.ordine});

            for (var i = 0; i < listPostRidimensionamenti.length; i++) {
                var postRidimensionamento = listPostRidimensionamenti[i];
                // recuperiamo tutti gli elementi listati in gruppoEtichette
                var gruppoElementi = [];
                for (var j = 0; j < postRidimensionamento.gruppoEtichette.length; j++) {
                    var labelElemento = postRidimensionamento.gruppoEtichette[j];
                    var isItemLinkLabel = /\[itemLink\]$/i.test(labelElemento);

                    var regex = this.makeRegexFromGroupName(labelElemento);
                    for (var key in mappaBoxOriginale) {
                        if (regex.test(key)) {
                            gruppoElementi.push({
                                elemento: mappaBoxOriginale[key],
                                isItemLink: isItemLinkLabel
                            });
                        }
                    }
                }

                // qui inseriremo i PostRidimensionamenti
                for (var k = 0; k < gruppoElementi.length; k++) {
                    var elemento = gruppoElementi[k];
                    this.applicaPostRidimensionamenti(elemento.elemento, mappaBoxOriginale, itemRef, postRidimensionamento.ridimensionamenti, box, elemento.isItemLink);
                }

                if (postRidimensionamento.finalFit && postRidimensionamento.finalFit.length > 0) {
                    this.finalFit(mappaBoxOriginale, postRidimensionamento.finalFit);
                }
            }

        }
        catch (error) {
            //console.error("Errore nel ridimensionamentoCustom della box " + box.label);
            console.error(error);
        }
    },

    /// TASK-36599cf9: la scala gia' data a un elemento da setScale, scritta sull'oggetto di InDesign.
    chiaveScala: "istanta_setScale",

    /// TASK-36599cf9: porta un elemento, con i testi e gli elementi che contiene, alla percentuale data della
    /// misura del modello, dal suo centro. La scala applicata resta scritta sull'oggetto: il Fix referenza, che
    /// ripassa le stesse regole sullo stesso box, applica solo la differenza e non ingrandisce due volte.
    /// Se ingrandito sporge dal box, ci rientra spostandosi intero: il rientro in griglia che segue
    /// (fixOverflowFromBox) stringerebbe le sue caselle di testo, cambiando le distanze fra i testi.
    /// Un valore che non e' una percentuale positiva non fa niente.
    scalaElemento(elemento, percentuale, box = null) {
        var voluta = parseFloat(String(percentuale).replace(",", "."));
        if (!isFinite(voluta) || voluta <= 0) {
            return;
        }
        var item = elemento.item;
        var applicata = parseFloat(item.extractLabel(this.chiaveScala)) || 100;
        var fattore = voluta / applicata;
        if (Math.abs(fattore - 1) < 0.001) {
            return;
        }
        //Prima di scalare: il box e' un gruppo, e si allarga con l'elemento che sporge.
        var boundsBox = box != null ? box.geometricBounds.slice() : null;
        item.transform(InDesign.CoordinateSpaces.PASTEBOARD_COORDINATES, InDesign.AnchorPoint.CENTER_ANCHOR,
            app.transformationMatrices.add({ horizontalScaleFactor: fattore, verticalScaleFactor: fattore }));
        item.insertLabel(this.chiaveScala, String(voluta));
        if (boundsBox != null) {
            var b = item.geometricBounds;
            var rientro = (inizio, fine) => Math.max(boundsBox[inizio] - b[inizio], Math.min(0, boundsBox[fine] - b[fine]));
            var rientroX = rientro(1, 3);
            var rientroY = rientro(0, 2);
            if (rientroX !== 0 || rientroY !== 0) {
                item.move(undefined, [rientroX, rientroY]);
            }
        }
        elemento.bounds = item.geometricBounds.slice();
    },

    /// I post ridimensionamenti di un singolo elemento. Con isItemLink agisce sulla grafica
    /// dentro il riquadro invece che sul riquadro.
    applicaPostRidimensionamenti(elemento, mappaBoxOriginale, itemRef, listaPostRidimensionamenti, box, isItemLink) {
        try {
            if (!elemento || elemento.eliminato) {
                return;
            }

            if (isItemLink === undefined) {
                isItemLink = false;
            }

            // target su cui applicare i geometricBounds
            var targetItem = elemento.item;
            if (isItemLink && targetItem && targetItem.graphics && targetItem.graphics.length > 0) {
                try {
                    targetItem = targetItem.graphics.item(0);
                } catch (e) {
                    // se qualcosa va storto, ripieghiamo sul container
                    return;
                }
            }

            //listaPostRidimensionamenti è una lista di oggetti con le seguenti proprietà: 
            // - instructionX: string (andrà decodificata)
            // - instructionY: string (andrà decodificata)
            // - setWidth: float (se presente la larghezza dell'elemento sarà impostata a questo valore)
            // - setHeight: float (se presente l'altezza dell'elemento sarà impostata a questo valore)
            // - setScale: string (TASK-36599cf9: la scala in percentuale, per esempio "180%", testi compresi: scalaElemento)
            // - ListSetCondizioni: array di condizioni

            for (var i = 0; i < listaPostRidimensionamenti.length; i++) {
                var postRidimensionamento = listaPostRidimensionamenti[i];

                if (postRidimensionamento.listSetCondizioni != null) {
                    var condizioneValida = this.checkAllConditions(mappaBoxOriginale, itemRef, postRidimensionamento.listSetCondizioni, box);
                    if (!condizioneValida) {
                        continue;
                    }
                }

                // if(postRidimensionamento.setWidth != null){
                //     var nuovaLarghezza = postRidimensionamento.setWidth;
                //     if (typeof nuovaLarghezza === 'string' && nuovaLarghezza.endsWith('%')) {
                //         //dobbiamo stare attenti alla dicitura, i numeri frazionali potrebbero avere la virgola
                //         nuovaLarghezza = nuovaLarghezza.replace(',', '.');
                //         //è una percentuale
                //         var perc = parseFloat(nuovaLarghezza);
                //         if (!isNaN(perc)) {
                //             var larghezzaBox = itemRef.geometricBounds[3] - itemRef.geometricBounds[1];
                //             nuovaLarghezza = (larghezzaBox * perc) / 100;
                //         } else {
                //             //valore non valido, saltiamo questa istruzione
                //             nuovaLarghezza = null;
                //         }
                //     } else {
                //         nuovaLarghezza = parseFloat(nuovaLarghezza);
                //         if (isNaN(nuovaLarghezza)) {
                //             //valore non valido, saltiamo questa istruzione
                //             nuovaLarghezza = null;
                //         }
                //     }

                //     if (nuovaLarghezza != null) {
                //         //impostiamo la nuova larghezza
                //         elemento.bounds[3] = elemento.bounds[1] + nuovaLarghezza;
                //         //aggiorniamo anche i veri geometricBounds
                //         elemento.item.geometricBounds = [
                //             elemento.item.geometricBounds[0],
                //             elemento.item.geometricBounds[1],
                //             elemento.item.geometricBounds[2],
                //             elemento.item.geometricBounds[1] + nuovaLarghezza
                //         ];
                //     }
                // }

                // if(postRidimensionamento.setHeight != null){
                //     var nuovaAltezza = postRidimensionamento.setHeight;
                //     if (typeof nuovaAltezza === 'string' && nuovaAltezza.endsWith('%')) {
                //         //dobbiamo stare attenti alla dicitura, i numeri frazionali potrebbero avere la virgola
                //         nuovaAltezza = nuovaAltezza.replace(',', '.');
                //         //è una percentuale
                //         var perc = parseFloat(nuovaAltezza);
                //         if (!isNaN(perc)) {
                //             var altezzaBox = itemRef.geometricBounds[2] - itemRef.geometricBounds[0];
                //             nuovaAltezza = (altezzaBox * perc) / 100;
                //         } else {
                //             //valore non valido, saltiamo questa istruzione
                //             nuovaAltezza = null;
                //         }
                //     } else {
                //         nuovaAltezza = parseFloat(nuovaAltezza);
                //         if (isNaN(nuovaAltezza)) {
                //             //valore non valido, saltiamo questa istruzione
                //             nuovaAltezza = null;
                //         }
                //     }

                //     if (nuovaAltezza != null) {
                //         //impostiamo la nuova altezza
                //         elemento.bounds[2] = elemento.bounds[0] + nuovaAltezza;
                //         //aggiorniamo anche i veri geometricBounds
                //         elemento.item.geometricBounds = [
                //             elemento.item.geometricBounds[0],
                //             elemento.item.geometricBounds[1],
                //             elemento.item.geometricBounds[0] + nuovaAltezza,
                //             elemento.item.geometricBounds[3]
                //         ];
                //     }
                // }

                if (postRidimensionamento.setWidth != null) {
                    var nuovaLarghezza = this.calcolaValoreDimensione(
                        postRidimensionamento.setWidth,
                        "width",
                        mappaBoxOriginale,
                        box
                    );

                    if (nuovaLarghezza != null && !isNaN(nuovaLarghezza)) {
                        // aggiorno bounds "virtuali"
                        if(!isItemLink){
                            elemento.bounds[3] = elemento.bounds[1] + nuovaLarghezza;
                        }

                        // aggiorno i geometricBounds reali
                        targetItem.geometricBounds = [
                            targetItem.geometricBounds[0],
                            targetItem.geometricBounds[1],
                            targetItem.geometricBounds[2],
                            targetItem.geometricBounds[1] + nuovaLarghezza
                        ];
                    }
                }

                if (postRidimensionamento.setHeight != null) {
                    var nuovaAltezza = this.calcolaValoreDimensione(
                        postRidimensionamento.setHeight,
                        "height",
                        mappaBoxOriginale,
                        box
                    );

                    if (nuovaAltezza != null && !isNaN(nuovaAltezza)) {
                        if(!isItemLink){
                            // aggiorno bounds "virtuali"
                            elemento.bounds[2] = elemento.bounds[0] + nuovaAltezza;
                        }

                        //IST-656: come la larghezza, sull'immagine con [itemLink]. Scritta sulla cornice, la cornice
                        //prendeva le misure dell'immagine (lo sfondo BDP/SDB del BOX6 e del BOX12 non copriva piu' il box).
                        targetItem.geometricBounds = [
                            targetItem.geometricBounds[0],
                            targetItem.geometricBounds[1],
                            targetItem.geometricBounds[0] + nuovaAltezza,
                            targetItem.geometricBounds[3]
                        ];
                    }
                }

                if (postRidimensionamento.setScale != null && !isItemLink) {
                    this.scalaElemento(elemento, postRidimensionamento.setScale, box);
                }




                //le istruzioni sono in queste possibili forme:
                // "+/-number" esempio "+10", "-5"
                // "+/-etichetta" esempio "+prezzo_promo", "-descrizione"
                // "+/-etichetta+/-number" esempio "+prezzo_promo+10", "-descrizione+5"
                // "+/-etichetta [specifica]" esempio "+prezzo_promo[50%]", "-descrizione[10%]"

                //come si interpreta:
                // -/+ number: aumenta/diminuisce il bound[2](y)[3](x) di quel numero
                // -/+ etichetta: aumenta/diminuisce il bound[2](y)[3](x) pari alla larghezza(x)/altezza(y) dell'elemento con quell'etichetta
                // qualsiasi specifica dopo un etichetta indica la percentuale della larghezza/altezza dell'elemento da usare per il calcolo, ad esempio -prezzo_promo[50%] (su y) indica che se l'elemento prezzo_promo è alto 100px, allora useremo 50px per il calcolo
                //la stringa può contenere un qualsiasi numero di istruzioni concatenate, ad esempio "+10-prezzo_promo+5+descrizione[30%]"

                //iniziamo con l'asse X
                if (postRidimensionamento.instructionX && postRidimensionamento.instructionX != "") {
                    var istruzioni = postRidimensionamento.instructionX.replace(/\s+/g, '')       // rimuove tutti gli spazi
                    .replace(/\+\+/g, '+')     // ++ → +
                    .replace(/--/g, '-')       // -- → -
                    .replace(/\+-/g, '-')      // +- → -
                    .replace(/-\+/g, '+')     // -+ → +
                    .match(/([+-][^\+-]+)/g);
                    if (istruzioni) {
                        for (var j = 0; j < istruzioni.length; j++) {
                            var istruzione = istruzioni[j];
                            var segno = istruzione.charAt(0);
                            var corpo = istruzione.substring(1);

                            if (!corpo || corpo == "") {
                                continue;
                            }

                            //controlliamo se il corpo è un numero
                            corpo = corpo.replace(',', '.');
                            var valoreNumerico = parseFloat(corpo);
                            if (!isNaN(valoreNumerico)) {
                                //è un numero
                                if (segno == "+") {
                                    if(!isItemLink){
                                        elemento.bounds[3] += valoreNumerico;
                                    }
                                    //aggiorniamo anche i veri geometricBounds
                                    targetItem.geometricBounds = [
                                        targetItem.geometricBounds[0],
                                        targetItem.geometricBounds[1],
                                        targetItem.geometricBounds[2],
                                        targetItem.geometricBounds[3] + valoreNumerico
                                    ];
                                } else {
                                    if(!isItemLink){
                                        elemento.bounds[3] -= valoreNumerico;
                                    }
                                    //aggiorniamo anche i veri geometricBounds
                                    targetItem.geometricBounds = [
                                        targetItem.geometricBounds[0],
                                        targetItem.geometricBounds[1],
                                        targetItem.geometricBounds[2],
                                        targetItem.geometricBounds[3] - valoreNumerico
                                    ];
                                }
                            }
                            else {
                                //non è un numero, controlliamo se c'è una specifica tra parentesi quadre
                                const matchSpec = corpo.match(/^([^\[\]]+)(\[(\d+(?:[.,]\d+)?)%\])?$/);
                                if (matchSpec) {
                                    var etichetta = matchSpec[1];
                                    var percentuale = matchSpec[3] ? parseFloat(matchSpec[3].replace(',', '.')) : 100;

                                    //cerchiamo l'elemento con quell'etichetta
                                    var regex = this.makeRegexFromGroupName(etichetta);
                                    var elementoRiferimento = null;
                                    for (var key in mappaBoxOriginale) {
                                        if (regex.test(key)) {
                                            elementoRiferimento = mappaBoxOriginale[key];
                                            break;
                                        }
                                    }

                                    if (elementoRiferimento) {
                                        var larghezzaElementoRiferimento = elementoRiferimento.bounds[3] - elementoRiferimento.bounds[1];
                                        var valoreDaUsare = (larghezzaElementoRiferimento * percentuale) / 100;
                                        if (segno == "+") {
                                            if(!isItemLink){
                                                elemento.bounds[3] += valoreDaUsare;
                                            }
                                            //aggiorniamo anche i veri geometricBounds
                                            targetItem.geometricBounds = [
                                                targetItem.geometricBounds[0],
                                                targetItem.geometricBounds[1],
                                                targetItem.geometricBounds[2],
                                                targetItem.geometricBounds[3] + valoreDaUsare
                                            ];
                                        } else {
                                            if(!isItemLink){
                                                elemento.bounds[3] -= valoreDaUsare;
                                            }
                                            //aggiorniamo anche i veri geometricBounds
                                            targetItem.geometricBounds = [
                                                targetItem.geometricBounds[0],
                                                targetItem.geometricBounds[1],
                                                targetItem.geometricBounds[2],
                                                targetItem.geometricBounds[3] - valoreDaUsare
                                            ];
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                //ora l'asse Y
                if (postRidimensionamento.instructionY && postRidimensionamento.instructionY != "") {
                    var istruzioni = postRidimensionamento.instructionY.replace(/\s+/g, '')       // rimuove tutti gli spazi
                    .replace(/\+\+/g, '+')     // ++ → +
                    .replace(/--/g, '-')       // -- → -
                    .replace(/\+-/g, '-')      // +- → -
                    .replace(/-\+/g, '+')     // -+ → +
                    .match(/([+-][^\+-]+)/g);
                    if (istruzioni) {
                        for (var j = 0; j < istruzioni.length; j++) {
                            var istruzione = istruzioni[j];
                            var segno = istruzione.charAt(0);
                            var corpo = istruzione.substring(1);

                            if (!corpo || corpo == "") {
                                continue;
                            }

                            //controlliamo se il corpo è un numero
                            var valoreNumerico = parseFloat(corpo);
                            if (!isNaN(valoreNumerico)) {
                                //è un numero
                                if (segno == "+") {
                                    elemento.bounds[2] += valoreNumerico;
                                    elemento.item.geometricBounds = [
                                        elemento.item.geometricBounds[0],
                                        elemento.item.geometricBounds[1],
                                        elemento.item.geometricBounds[2] + valoreNumerico,
                                        elemento.item.geometricBounds[3]
                                    ];
                                } else {
                                    elemento.bounds[2] -= valoreNumerico;
                                    elemento.item.geometricBounds = [
                                        elemento.item.geometricBounds[0],
                                        elemento.item.geometricBounds[1],
                                        elemento.item.geometricBounds[2] - valoreNumerico,
                                        elemento.item.geometricBounds[3]
                                    ];
                                }
                            }
                            else {
                                //non è un numero, controlliamo se c'è una specifica tra parentesi quadre
                                const matchSpec = corpo.match(/^([^\[\]]+)(\[(\d+(?:[.,]\d+)?)%\])?$/);
                                if (matchSpec) {
                                    var etichetta = matchSpec[1];
                                    var percentuale = matchSpec[3] ? parseFloat(matchSpec[3].replace(',', '.')) : 100;

                                    //cerchiamo l'elemento con quell'etichetta
                                    var regex = this.makeRegexFromGroupName(etichetta);
                                    var elementoRiferimento = null;
                                    for (var key in mappaBoxOriginale) {
                                        if (regex.test(key)) {
                                            elementoRiferimento = mappaBoxOriginale[key];
                                            break;
                                        }
                                    }

                                    if (elementoRiferimento) {
                                        var altezzaElementoRiferimento = elementoRiferimento.bounds[2] - elementoRiferimento.bounds[0];
                                        var valoreDaUsare = (altezzaElementoRiferimento * percentuale) / 100;
                                        if (segno == "+") {
                                            elemento.bounds[2] += valoreDaUsare;
                                            //aggiorniamo anche i veri geometricBounds
                                            elemento.item.geometricBounds = [
                                                elemento.item.geometricBounds[0],
                                                elemento.item.geometricBounds[1],
                                                elemento.item.geometricBounds[2] + valoreDaUsare,
                                                elemento.item.geometricBounds[3]
                                            ];
                                        } else {
                                            elemento.bounds[2] -= valoreDaUsare;
                                            //aggiorniamo anche i veri geometricBounds
                                            elemento.item.geometricBounds = [
                                                elemento.item.geometricBounds[0],
                                                elemento.item.geometricBounds[1],
                                                elemento.item.geometricBounds[2] - valoreDaUsare,
                                                elemento.item.geometricBounds[3]
                                            ];
                                        }

                                    }
                                }
                            }
                        }
                    }
                }
            }

            
        }
        catch (error) {
            console.error(error);
            return;
        }
    },

    /// L'interprete delle espressioni di dimensione, cioe' la sintassi che il cliente scrive
    /// nella configurazione. I termini si sommano e si sottraggono: "+prezzo[W]-10" e' valido.
    ///   40               quaranta millimetri
    ///   20%              il 20% della dimensione del box sull'asse richiesto
    ///   sy_ombra         la dimensione di quell'elemento
    ///   sy_ombra[W] [H]  forzando l'asse invece di usare quello richiesto
    ///   sy_ombra[text]   i bounds del TESTO, non del riquadro
    ///   sy_ombra[presente]  il termine vale solo se l'elemento c'e' e non e' stato eliminato
    ///   sy_ombra[H][50%] meta' dell'altezza dell'ombra
    /// Virgole trasformate in punti, spazi ignorati, sequenze +- e -- normalizzate.
    calcolaValoreDimensione: function (espressione, asse, mappaBoxOriginale, box) {
        // asse: "width" oppure "height"
        if (espressione == null) {
            return null;
        }

        var txt = ("" + espressione).replace(/\s+/g, ""); // tolgo tutti gli spazi
        if (txt === "") {
            return null;
        }

        // normalizzo sequenze di + e -
        txt = txt
            .replace(/\+\+/g, "+")
            .replace(/--/g, "-")
            .replace(/\+-/g, "-")
            .replace(/-\+/g, "+");

        // se non inizia con + o -, aggiungo un +
        if (txt.charAt(0) !== "+" && txt.charAt(0) !== "-") {
            txt = "+" + txt;
        }

        var pezzi = txt.match(/([+-][^+-]+)/g);
        if (!pezzi || pezzi.length === 0) {
            return null;
        }

        var isWidth = (asse === "width");
        var baseWidth = box.geometricBounds[3] - box.geometricBounds[1];
        var baseHeight = box.geometricBounds[2] - box.geometricBounds[0];

        var totale = 0;
        var haTerminiValidi = false;

        for (var i = 0; i < pezzi.length; i++) {
            var istr = pezzi[i];
            var segno = istr.charAt(0);
            var corpo = istr.substring(1);

            if (!corpo) {
                continue;
            }

            corpo = corpo.replace(/,/g, "."); // virgole → punti

            var valoreTermine = null;

            // 1) CASO: numero o numero%
            //    es: "40"   → 40
            //        "20%"  → 20% della dimensione del box (width o height a seconda dell’asse)
            var matchNum = corpo.match(/^(\d+(?:\.\d+)?)(%)?$/);
            if (matchNum) {
                var num = parseFloat(matchNum[1]);
                if (!isNaN(num)) {
                    if (matchNum[2] === "%") {
                        // percentuale del box "corrente"
                        var base = isWidth ? baseWidth : baseHeight;
                        valoreTermine = (base * num) / 100;
                    } else {
                        valoreTermine = num;
                    }
                }
            } else {
                // 2) CASO: etichetta con zero o più specifiche tra []
                //    nome
                //    nome[text]
                //    nome[W]
                //    nome[H]
                //    nome[50%]
                //    nome[presente]
                //    nome[text][H][30%] ecc.
                var labelMatch = corpo.match(/^([^\[\]]+)/);
                if (labelMatch) {
                    var etichetta = labelMatch[1];
                    var rest = corpo.substring(etichetta.length);

                    var usaWidth = isWidth;    // di default uso l’asse richiesto
                    var percent = null;        // eventuale % da applicare
                    var usaTextBounds = false; // se vedo [text] diventa true
                    var richiedePresenza = false; // se vedo [presente] diventa true


                    // parso tutte le [ ... ]
                    var specRegex = /\[([^\]]+)\]/g;
                    var m;
                    while ((m = specRegex.exec(rest)) !== null) {
                        var spec = m[1];
                        var specNorm = spec.toLowerCase().replace(/,/g, ".");

                        if (specNorm === "text") {
                            usaTextBounds = true;
                        } else if (specNorm === "w") {
                            usaWidth = true;
                        } else if (specNorm === "h") {
                            usaWidth = false;
                        } else if (specNorm === "presente") {
                            // il termine vale solo se l’elemento esiste e non è eliminato
                            richiedePresenza = true;
                        } else {
                            var mPerc = specNorm.match(/^(\d+(?:\.\d+)?)%$/);
                            if (mPerc) {
                                var p = parseFloat(mPerc[1]);
                                if (!isNaN(p)) {
                                    percent = p;
                                }
                            }
                        }
                    }

                    // cerco elemento di riferimento
                    var regex = this.makeRegexFromGroupName(etichetta);
                    var elementoRiferimento = null;
                    for (var key in mappaBoxOriginale) {
                        if (regex.test(key)) {
                            elementoRiferimento = mappaBoxOriginale[key];
                            break;
                        }
                    }

                    if (elementoRiferimento) {
                        if(richiedePresenza && elementoRiferimento.eliminato){}
                        else{
                            // scelgo i bounds di partenza
                            var boundsArr;
                            if (usaTextBounds) {
                                // textBounds dell’elemento; se la tua getRealBounds
                                // si aspetta direttamente l’item, puoi togliere il fallback
                                boundsArr = this.getRealBounds(
                                    elementoRiferimento.item || elementoRiferimento
                                );
                            } else {
                                boundsArr = elementoRiferimento.bounds;
                            }
    
                            if (boundsArr && boundsArr.length === 4) {
                                var wRef = boundsArr[3] - boundsArr[1];
                                var hRef = boundsArr[2] - boundsArr[0];
    
                                var baseVal = usaWidth ? wRef : hRef;
                                if (percent != null && !isNaN(percent)) {
                                    baseVal = (baseVal * percent) / 100;
                                }
    
                                valoreTermine = baseVal;
                            }
                        }
                    }
                }
            }

            if (valoreTermine != null && !isNaN(valoreTermine)) {
                haTerminiValidi = true;
                if (segno === "+") {
                    totale += valoreTermine;
                } else {
                    totale -= valoreTermine;
                }
            }
        }

        return haTerminiValidi ? totale : null;
    },

    /// IST-589: etichetteDelModello la passa il Fix referenza (applicaRidimensionamento).
    async applicaRidimensionamentoCss(box, boxInGrigliaBounds, itemRef, garbageKey, modalitaOperazioni = 0, momento = cssSequenzaOperazioni.standard, etichetteDelModello = null) {
        try {
            //modalità operazioni: 0 = tutto, 1 = solo ridimensionamentoBase, 2 = escludi ridimensionamentoBase
            let me = this;
            let result = null;

            if (this.semaforoDownloadFramework){//!bypassDownload) {
                this.getAllineamentiDB(async function (err, allineamentiDB) {
                    var file = allineamentiDB;
                    if (file) {
                        //facciamo il parse del file JSON
                        console.log(file);
                    }
                    if (err) {
                        file = readFile(Utility.percorsoDati("allineamenti.json"));
                        if (!file) {
                            console.error("Non è stato possibile leggere il file di allineamenti in locale. Operazione annullata.");
                            return;
                        }
                        else {
                            console.error("Non è stato possibile aggiornare il file di allineamenti, sarà usata l'ultima versione scaricata: Versione " + file.version, err);
                        }
                    }

                    //I20-1240: le fasi delle sequenze del fix foto di questo file non sono del momento standard.
                    cssSequenzaOperazioni.registraFasiDelFile(file);
                    var ficoArea = ficoProcess.getAreaLavorazioneCorrente();
                    if(ficoArea==null){
                        messaggioUtente("Code CSF-003: Non è stata trovata l'area di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                        result = {
                            esito: false,
                            mappaBoxOriginale: null
                        }
                        return;
                    }

                    var currentArea = ficoArea.sigla;

                    var ficoCanale = canaleDellaGrafica();
                    if(ficoCanale==null){
                        messaggioUtente("Code CSF-004: Non è stato trovato il canale di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                        result = {
                            esito: false,
                            mappaBoxOriginale: null
                        }
                        return;
                    }

                    var currentCanale = ficoCanale.sigla;

                    var kitTipoLavorazione = ficoProcess.getTipoLavorazioneCorrente();
                    if(kitTipoLavorazione==null || kitTipoLavorazione == 0){
                        messaggioUtente("Code CSF-005: Non è stato trovato il tipo di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                        result = {
                            esito: false,
                            mappaBoxOriginale: null
                        }
                        return;
                    }

                    var ficoFormato = ficoProcess.getFormatoLavorazioneCorrente();
                    if(ficoFormato==null){
                        messaggioUtente("Code CSF-006: Non è stato trovato il formato di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                        result = {
                            esito: false,
                            mappaBoxOriginale: null
                        }
                        return;
                    }

                    var kitFormato = ficoFormato.codice;
                    //cerchiamo in file.ModificheCssPerKit un elemento con area e canale uguali a quelli correnti
                    var fileModifiche = file.modificheCssPerKit.find(el => el.kit.areeValide != null && el.kit.areeValide.includes(currentArea) 
                    && el.kit.canaliValidi != null && el.kit.canaliValidi.includes(currentCanale) 
                    && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0)
                    && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                    //se non lo troviamo proviamo a cercare solo per area
                    if (!fileModifiche) {
                        fileModifiche = file.modificheCssPerKit.find(el => el.kit.areeValide != null && el.kit.areeValide.includes(currentArea) 
                        && (el.kit.canaliValidi == null || el.kit.canaliValidi.length === 0) 
                        && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0)
                        && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                    }
                    //se non lo troviamo proviamo a cercare solo per canale
                    if (!fileModifiche) {
                        fileModifiche = file.modificheCssPerKit.find(el => (el.kit.areeValide == null || el.kit.areeValide.length === 0) && el.kit.canaliValidi != null && el.kit.canaliValidi.includes(currentCanale) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                    }
                    //se non lo troviamo prendiamo quello di default (area e canale vuoti)
                    //if (!fileModifiche) {
                    var fileModificheDef = file.modificheCssPerKit.find(el => (el.kit.areeValide == null || el.kit.areeValide.length === 0) && (el.kit.canaliValidi == null || el.kit.canaliValidi.length === 0) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                    //}

                    if(!fileModifiche){
                        fileModifiche = fileModificheDef;
                    }

                    //se non c'è mandiamo un errore perchè non sono state inserite nell'external source nessuna modifica css
                    if (!fileModifiche) {
                        console.error("Code CSF-007: Non sono state trovate modifiche css per l'area " + currentArea + " e il canale " + currentCanale + " e non è stato definito un default.");
                        messaggioUtente("Code CSF-007: Non sono state trovate modifiche css per l'area " + currentArea + " e il canale " + currentCanale + " e non è stato definito un default.", "error");
                        result = {
                            esito: false,
                            mappaBoxOriginale: null
                        }
                        return;
                    }

                    var DB = fileModifiche ? fileModifiche.operazioniPerBox : null;
                    var DBDef = fileModificheDef ? fileModificheDef.operazioniPerBox : null;
                    //I20-1026: le sovrastrutture attive per questa ref e per questa forma si fondono nelle
                    //regole del box; la regola disattiva si applica dopo il ridimensionamento, qui sotto.
                    me.boundsFormaCorrente = boxInGrigliaBounds;
                    DB = me.applicaSovrastrutture(DB, fileModifiche, box, itemRef);
                    DBDef = fileModificheDef === fileModifiche ? DB : me.applicaSovrastrutture(DBDef, fileModificheDef, box, itemRef);
                    //TASK-665b78e3: i caratteri a larghezza fissa (spaziatureTesto) si regolano sul testo appena
                    //compilato, prima del ridimensionamento: rect_prezzi si adatta gia' al prezzo regolato.
                    me.applicaSpaziatureTesto(box, DB, DBDef);

                    //Le copie generate dalle duplicazioni vanno riconosciute per etichetta prima
                    //di costruire la mappa, altrimenti due omonime collassano in una sola voce.
                    var prefissiDerivati = me.getPrefissiDerivati(box, DB, DBDef);
                    //Il motore riceve le sole regole del momento richiesto: una regola senza fase
                    //appartiene al momento standard, quindi l'ordine di sempre non cambia.
                    DB = cssSequenzaOperazioni.filtraDBPerMomento(DB, momento);
                    DBDef = cssSequenzaOperazioni.filtraDBPerMomento(DBDef, momento);

                    //I20-1308: stili di oggetto ed elementi tolti dal box (stiliOggetto, rimozioni), prima della mappa:
                    //un elemento tolto non conta per il ridimensionamento. Solo nel momento standard, una volta.
                    if (cssSequenzaOperazioni.normalizzaMomento(momento) === cssSequenzaOperazioni.standard) {
                        box = me.applicaStiliERimozioni(box, itemRef, DB, DBDef, prefissiDerivati);
                    }

                    var mappaBoxOriginale = null;
                    if (modalitaOperazioni != 2){
                        mappaBoxOriginale = me.creaMappaturaBoxOriginale(box, prefissiDerivati);
                        me.applicaRidimensionamento(box, boxInGrigliaBounds, mappaBoxOriginale, itemRef, DB, DBDef, etichetteDelModello, prefissiDerivati);
                        //Chi sporge dalla cella rientra ora, solo spostandosi, con i gruppi di allineamento del box, prima che
                        //la mappa si ricostruisca dal box: un box deformato sposterebbe l'origine delle misure.
                        box = me.fixOverflowFromBox(boxInGrigliaBounds, box, mappaBoxOriginale, me.gruppiDiAllineamentoDelBox(box, mappaBoxOriginale, itemRef, DB, DBDef), false);
    
                        if (modalitaOperazioni == 1) {
                            result = {
                                esito: true,
                                mappaBoxOriginale: mappaBoxOriginale
                            }
                            return;
                        }
                    }

                    //I20-1026: la regola disattiva va dopo il ridimensionamento, che deve scalare gli
                    //elementi com'erano: un logo tolto o rimesso prima ne cambierebbe la geometria di
                    //partenza. Poi i loghi entrano alla misura di impaginazione e si allineano con gli altri,
                    //come all'impaginazione. Se si aggiunge qualcosa il box e' un gruppo nuovo.
                    box = me.applicaDisattivazioni(box, itemRef, boxInGrigliaBounds);
                    mappaBoxOriginale = me.creaMappaturaBoxOriginale(box, prefissiDerivati);
                    if(garbageKey!=null){
                        activateKeyForGarbage(garbageKey);
                    }

                    await Utility.sleep(200);


                    me.applicaPostRidimensionamento(box, mappaBoxOriginale, itemRef, DB, DBDef);
                    box = me.fixOverflowFromBox(boxInGrigliaBounds, box, mappaBoxOriginale);

                    result = {
                        esito: true,
                        mappaBoxOriginale: mappaBoxOriginale,
                        box : box
                    }
                });

                //aspettiamo che il risultato sia pronto
                counter = 600;
                while (result == null && counter != 0) {
                    await Utility.sleep(100);
                    counter--;
                }

                if (counter == 0) {
                    console.error("Timeout scaduto nell'applicazione del ridimensionamento CSS alla box " + box.label);
                    return {
                        esito: false,
                        mappaBoxOriginale: null
                    };
                }

                return result;
            }
            else{
                var file = readFile(Utility.percorsoDati("allineamenti.json"));
                if (!file) {
                    console.error("Non è stato possibile leggere il file di allineamenti in locale. Operazione annullata.");
                    return {
                        esito: false,
                        mappaBoxOriginale: null
                    };
                }

                //I20-1240: le fasi delle sequenze del fix foto di questo file non sono del momento standard.
                cssSequenzaOperazioni.registraFasiDelFile(file);
                var ficoArea = ficoProcess.getAreaLavorazioneCorrente();
                if(ficoArea==null){
                    messaggioUtente("Code CSF-003: Non è stata trovata l'area di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                    result = {
                        esito: false,
                        mappaBoxOriginale: null
                    }
                    return;
                }

                var currentArea = ficoArea.sigla;
                
                var ficoCanale = canaleDellaGrafica();
                if(ficoCanale==null){
                    messaggioUtente("Code CSF-004: Non è stato trovato il canale di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                    result = {
                        esito: false,
                        mappaBoxOriginale: null
                    }
                    return;
                }

                var currentCanale = ficoCanale.sigla;

                var kitTipoLavorazione = ficoProcess.getTipoLavorazioneCorrente();
                if(kitTipoLavorazione==null || kitTipoLavorazione == 0){
                    messaggioUtente("Code CSF-005: Non è stato trovato il tipo di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                    result = {
                        esito: false,
                        mappaBoxOriginale: null
                    }
                    return;
                }

                var ficoFormato = ficoProcess.getFormatoLavorazioneCorrente();
                if(ficoFormato==null){
                    messaggioUtente("Code CSF-006: Non è stato trovato il formato di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                    result = {
                        esito: false,
                        mappaBoxOriginale: null
                    }
                    return;
                }

                var kitFormato = ficoFormato.codice;
                //cerchiamo in file.modificheCssPerKit un elemento con area e canale uguali a quelli correnti
                //cerchiamo in file.ModificheCssPerKit un elemento con area e canale uguali a quelli correnti
                var fileModifiche = file.modificheCssPerKit.find(el => el.kit.areeValide != null && el.kit.areeValide.includes(currentArea) && el.kit.canaliValidi != null && el.kit.canaliValidi.includes(currentCanale) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                //se non lo troviamo proviamo a cercare solo per area
                if (!fileModifiche) {
                    fileModifiche = file.modificheCssPerKit.find(el => el.kit.areeValide != null && el.kit.areeValide.includes(currentArea) && (el.kit.canaliValidi == null || el.kit.canaliValidi.length === 0) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                }
                //se non lo troviamo proviamo a cercare solo per canale
                if (!fileModifiche) {
                    fileModifiche = file.modificheCssPerKit.find(el => (el.kit.areeValide == null || el.kit.areeValide.length === 0) && el.kit.canaliValidi != null && el.kit.canaliValidi.includes(currentCanale) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                }
                //se non lo troviamo prendiamo quello di default (area e canale vuoti)
                //if (!fileModifiche) {
                var fileModificheDef = file.modificheCssPerKit.find(el => (el.kit.areeValide == null || el.kit.areeValide.length === 0) && (el.kit.canaliValidi == null || el.kit.canaliValidi.length === 0) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                //}

                if (!fileModifiche) {
                    fileModifiche = fileModificheDef;
                }

                //se non c'è mandiamo un errore perchè non sono state inserite nell'external source nessuna modifica css
                if (!fileModifiche) {
                    console.error("Code CSF-007: Non sono state trovate modifiche css per l'area " + currentArea + " e il canale " + currentCanale + " e non è stato definito un default.");
                    messaggioUtente("Code CSF-007: Non sono state trovate modifiche css per l'area " + currentArea + " e il canale " + currentCanale + " e non è stato definito un default.", "error");
                    result = {
                        esito: false,
                        mappaBoxOriginale: null
                    }
                    return;
                }

                var DB = fileModifiche ? fileModifiche.operazioniPerBox : null;
                var DBDef = fileModificheDef ? fileModificheDef.operazioniPerBox : null;
                //I20-1026: le sovrastrutture attive per questa ref e per questa forma si fondono nelle
                //regole del box; la regola disattiva si applica dopo il ridimensionamento, qui sotto.
                me.boundsFormaCorrente = boxInGrigliaBounds;
                DB = me.applicaSovrastrutture(DB, fileModifiche, box, itemRef);
                DBDef = fileModificheDef === fileModifiche ? DB : me.applicaSovrastrutture(DBDef, fileModificheDef, box, itemRef);
                //TASK-665b78e3: i caratteri a larghezza fissa (spaziatureTesto) si regolano sul testo appena
                //compilato, prima del ridimensionamento: rect_prezzi si adatta gia' al prezzo regolato.
                me.applicaSpaziatureTesto(box, DB, DBDef);

                //Le copie generate dalle duplicazioni vanno riconosciute per etichetta prima
                //di costruire la mappa, altrimenti due omonime collassano in una sola voce.
                var prefissiDerivati = me.getPrefissiDerivati(box, DB, DBDef);
                //Il motore riceve le sole regole del momento richiesto: una regola senza fase
                //appartiene al momento standard, quindi l'ordine di sempre non cambia.
                DB = cssSequenzaOperazioni.filtraDBPerMomento(DB, momento);
                DBDef = cssSequenzaOperazioni.filtraDBPerMomento(DBDef, momento);

                //I20-1308: stili di oggetto ed elementi tolti dal box (stiliOggetto, rimozioni), prima della mappa:
                //un elemento tolto non conta per il ridimensionamento. Solo nel momento standard, una volta.
                if (cssSequenzaOperazioni.normalizzaMomento(momento) === cssSequenzaOperazioni.standard) {
                    box = me.applicaStiliERimozioni(box, itemRef, DB, DBDef, prefissiDerivati);
                }

                var mappaBoxOriginale = null;
                if (modalitaOperazioni != 2) {
                    mappaBoxOriginale = me.creaMappaturaBoxOriginale(box, prefissiDerivati);
                    me.applicaRidimensionamento(box, boxInGrigliaBounds, mappaBoxOriginale, itemRef, DB, DBDef, etichetteDelModello, prefissiDerivati);
                    //Chi sporge dalla cella rientra ora, solo spostandosi, con i gruppi di allineamento del box, prima che
                    //la mappa si ricostruisca dal box: un box deformato sposterebbe l'origine delle misure.
                    box = me.fixOverflowFromBox(boxInGrigliaBounds, box, mappaBoxOriginale, me.gruppiDiAllineamentoDelBox(box, mappaBoxOriginale, itemRef, DB, DBDef), false);
                    if (modalitaOperazioni == 1) {
                        result = {
                            esito: true,
                            mappaBoxOriginale: mappaBoxOriginale
                        }
                        return;
                    }
                }
                //I20-1026: la regola disattiva va dopo il ridimensionamento, che deve scalare gli
                //elementi com'erano: un logo tolto o rimesso prima ne cambierebbe la geometria di
                //partenza. Poi i loghi entrano alla misura di impaginazione e si allineano con gli altri,
                //come all'impaginazione. Se si aggiunge qualcosa il box e' un gruppo nuovo.
                box = me.applicaDisattivazioni(box, itemRef, boxInGrigliaBounds);
                mappaBoxOriginale = me.creaMappaturaBoxOriginale(box, prefissiDerivati);
                if (garbageKey != null) {
                    activateKeyForGarbage(garbageKey);
                }

                await Utility.sleep(200);


                me.applicaPostRidimensionamento(box, mappaBoxOriginale, itemRef, DB, DBDef);
                box = me.fixOverflowFromBox(boxInGrigliaBounds, box, mappaBoxOriginale);

                return {
                    esito: true,
                    mappaBoxOriginale: mappaBoxOriginale,
                    box: box
                }
            }
        }
        catch (error) {
            console.error("Errore nell'applicazione del CSS alla box " + box.label);
            console.error(error);
        }
    },

    /// Le etichette gia' segnalate per questo box, per non ripetere la stessa segnalazione.
    /// Azzerata a ogni applicaRidimensionamento, cioe' una volta per box.
    etichetteSegnalate: [],

    /// I20-1042: gli spostamenti in griglia (CSF-008) in attesa del controllo di fine box.
    /// fixOverflowFromBox gira molte volte per box - dopo il ridimensionamento e dopo ogni regola
    /// di allineamento - e solo dopo arrivano il fix foto e le regole dopoFixFoto, che ricollocano
    /// gli elementi. Segnalare subito voleva dire avvisare di posizioni intermedie: l'operatore
    /// andava a vedere il box e non trovava niente. Qui si annota dove la correzione ha messo
    /// l'elemento; controllaSpostamentiGrigliaPendenti, a fine box, segnala solo quelli rimasti li'.
    spostamentiGrigliaPendenti: null,

    /// Annota lo spostamento appena fatto. Un elemento spostato di nuovo nella stessa direzione
    /// aggiorna la sua annotazione: conta la posizione dell'ultima correzione. Le annotazioni di
    /// un altro box, rimaste da un'impaginazione interrotta, si buttano.
    annotaSpostamentoGriglia(box, pageItem, direzione) {
        try {
            var boxKey = this.getBoxKeySegnalazioniConflitti(box);
            var boxLabel = box && box.label ? box.label : "";
            var pendente = this.spostamentiGrigliaPendenti;
            if (!pendente || (pendente.boxKey != boxKey && pendente.boxLabel != boxLabel)) {
                pendente = { boxKey: boxKey, boxLabel: boxLabel, spostamenti: [] };
                this.spostamentiGrigliaPendenti = pendente;
            }

            var itemKey = this.getItemKeySegnalazioniConflitti(pageItem, Utility.parseLabel(pageItem.label));
            var annotazione = {
                itemKey: itemKey,
                item: pageItem,
                label: pageItem.label != "" ? Utility.parseLabel(pageItem.label) : "senza etichetta",
                direzione: direzione,
                bounds: pageItem.geometricBounds.slice()
            };

            var esistente = pendente.spostamenti.findIndex(s => s.itemKey == itemKey && s.direzione == direzione);
            if (esistente >= 0) {
                pendente.spostamenti[esistente] = annotazione;
            }
            else {
                pendente.spostamenti.push(annotazione);
            }
        }
        catch (error) {
            console.error("Errore nell'annotazione dello spostamento in griglia");
            console.error(error);
        }
    },

    /// I20-1281: se il cliente ha escluso questo avviso (avvisoEsclusoDalCliente di indexNew.js, le
    /// stesse condizioni del bollino): allora non va nemmeno nel riquadro dei messaggi. Senza la
    /// funzione, o se fallisce, l'avviso si mostra come prima.
    avvisoEsclusoNelRiquadro(msg) {
        try {
            return typeof avvisoEsclusoDalCliente === "function" && avvisoEsclusoDalCliente(msg) === true;
        }
        catch (e) {
            return false;
        }
    },

    /// Il controllo di fine box, dopo il fix foto e le regole dopoFixFoto. Un elemento che sta
    /// ancora dove la correzione l'ha messo e' rimasto nella posizione forzata: CSF-008, nel banner
    /// e nel bollino del box. Se un passaggio successivo l'ha ricollocato, la segnalazione parlava
    /// di una posizione che non esiste piu' e si scarta. Le annotazioni si consumano comunque.
    controllaSpostamentiGrigliaPendenti(box) {
        var pendente = this.spostamentiGrigliaPendenti;
        this.spostamentiGrigliaPendenti = null;
        //IST-656: anche i rientri dalla traccia della base valgono per un box solo.
        this.rientriDallaTraccia = [];
        try {
            if (!pendente || pendente.spostamenti.length == 0 || !box) {
                return;
            }

            //Solo gli elementi che stanno davvero in questo box: un'annotazione di un box
            //omonimo, rimasta da un errore, non deve finire qui.
            var chiaviDelBox = [];
            for (var i = 0; i < box.allPageItems.length; i++) {
                chiaviDelBox.push(this.getItemKeySegnalazioniConflitti(box.allPageItems[i], Utility.parseLabel(box.allPageItems[i].label)));
            }

            var boxLabel = box.label != "" ? box.label : "senza etichetta";
            var descrizioneSegnalata = false;
            var sovrapposizioniDescrizione = null;
            for (var s = 0; s < pendente.spostamenti.length; s++) {
                var spostamento = pendente.spostamenti[s];
                var item = spostamento.item;
                if (!item || item.isValid === false || chiaviDelBox.indexOf(spostamento.itemKey) < 0 || !this.elementoVisibilePerSegnalazioniConflitti(item)) {
                    continue;
                }

                if (!this.stessiBounds(item.geometricBounds, spostamento.bounds, 0.05)) {
                    console.log("CSF-008 scartato: " + spostamento.label + " spostato " + spostamento.direzione + " e poi ricollocato.");
                    continue;
                }

                //I20-1235: la descrizione rimasta nella posizione forzata si segnala solo se il suo testo
                //finisce sopra un altro elemento del box: spostata e basta, il Plugin l'ha gia' sistemata.
                //Allora ha anche il suo avviso di sempre, una volta per box, con la chiave che lo tiene unico.
                if (String(spostamento.label).toLowerCase() == "descrizione") {
                    if (sovrapposizioniDescrizione == null) {
                        sovrapposizioniDescrizione = this.sovrapposizioniDellaDescrizione(box, item);
                    }
                    if (sovrapposizioniDescrizione.length == 0) {
                        console.log("CSF-008 scartato: descrizione spostata " + spostamento.direzione + " senza coprire altri elementi.");
                        continue;
                    }
                    if (!descrizioneSegnalata) {
                        descrizioneSegnalata = true;
                        addSegnalazione("Descrizione spostata poichè uscita dai limiti del box", "warning", 2, true, ["Descrizione spostata poichè uscita dai limiti del box", "orange"], "descrizione_spostata");
                    }
                }

                var msg = "Code CSF-008: Elemento " + spostamento.label + " nel box " + boxLabel + " spostato " + spostamento.direzione + " per rientrare nei limiti della griglia. Verificare le dimensioni dell'elemento.";
                //I20-1281: l'avviso escluso dal cliente non va nemmeno nel riquadro dei messaggi.
                if (!this.avvisoEsclusoNelRiquadro(msg)) {
                    messaggioUtente(msg, "warning");
                }
                addSegnalazione(msg, "warning", 2, true, ["CSF-008", "orange"]);
            }
        }
        catch (error) {
            console.error("Errore nel controllo degli spostamenti in griglia per la box " + (box && box.label ? box.label : ""));
            console.error(error);
        }
    },

    /// TASK-b4b2614f: gli elementi che una regola di allineamento ha appena posizionato non sono piu'
    /// nella posizione forzata dal rientro in griglia, anche se la regola li rimette nello stesso
    /// punto: nel BOX6 di Edro21 rect_etto e sy_etto, allargati dal ridimensionamento, rientravano
    /// sul bordo destro e basso e Rect_etto_All e sy_etto_All li ancoravano proprio li'. I bounds
    /// coincidevano e controllaSpostamentiGrigliaPendenti li segnalava. Si tolgono le loro
    /// annotazioni sugli assi allineati; se la regola li rimette fuori, il fixOverflowFromBox che la
    /// segue li annota di nuovo. elementi come le voci della mappa del box ({ item }) o gli item;
    /// assi { x, y } come li restituiscono l'aggancio e l'ancora statica.
    scartaSpostamentiRicollocati(elementi, assi, nomeRegola = "") {
        try {
            var pendente = this.spostamentiGrigliaPendenti;
            if (!pendente || !Array.isArray(pendente.spostamenti) || pendente.spostamenti.length == 0) {
                return;
            }
            if (assi == null || typeof assi !== "object" || (assi.x !== true && assi.y !== true)) {
                return;
            }

            var me = this;
            var chiaviDi = function (lista) {
                return lista
                    .map(el => el != null && el.item != null ? el.item : el)
                    .filter(item => item != null && item.isValid !== false)
                    .map(item => me.getItemKeySegnalazioniConflitti(item, Utility.parseLabel(item.label)));
            };
            var chiavi = chiaviDi(Array.isArray(elementi) ? elementi : []);

            //TASK-c228b38b: con un'ancora con elenco, su un asse contano solo gli elementi della regola che
            //ha posizionato (followStaticAnchor, itemPerAsse: null = tutti).
            var perAsse = assi.itemPerAsse || {};
            var chiaviDellAsse = {};
            ["x", "y"].forEach(function (asse) {
                chiaviDellAsse[asse] = Array.isArray(perAsse[asse])
                    ? chiaviDi(perAsse[asse]).filter(chiave => chiavi.indexOf(chiave) >= 0)
                    : chiavi;
            });
            pendente.spostamenti = pendente.spostamenti.filter(function (spostamento) {
                var lato = me.latiGriglia.find(l => l.direzione == spostamento.direzione);
                var asse = lato != null && lato.verticale ? "y" : "x";
                if (chiaviDellAsse[asse].indexOf(spostamento.itemKey) < 0) {
                    return true;
                }
                if (assi[asse] !== true) {
                    return true;
                }
                console.log("CSF-008 scartato: " + spostamento.label + " spostato " + spostamento.direzione + " e poi riallineato dalla regola " + nomeRegola + ".");
                return false;
            });
        }
        catch (error) {
            console.error("Errore nello scarto degli spostamenti in griglia riallineati");
            console.error(error);
        }
    },

    /// Due bounds uguali a meno della tolleranza, lato per lato.
    stessiBounds(a, b, tolleranza) {
        if (!a || !b || a.length != 4 || b.length != 4) {
            return false;
        }
        for (var i = 0; i < 4; i++) {
            if (Math.abs(a[i] - b[i]) > tolleranza) {
                return false;
            }
        }
        return true;
    },

    /// I quattro lati della griglia, nell'ordine in cui fixOverflowFromBox li controlla. indice e'
    /// la posizione nei bounds [y1, x1, y2, x2]; minimo dice se si esce verso il valore piu'
    /// piccolo (sopra, a sinistra), verticale se lo spostamento e' sull'asse Y.
    latiGriglia: [
        { indice: 0, opposto: 2, minimo: true, verticale: true, direzione: "verso il basso" },
        { indice: 1, opposto: 3, minimo: true, verticale: false, direzione: "verso destra" },
        { indice: 2, opposto: 0, minimo: false, verticale: true, direzione: "verso l'alto" },
        { indice: 3, opposto: 1, minimo: false, verticale: false, direzione: "verso sinistra" }
    ],

    /// Riporta dentro la griglia un elemento che ne esce da un lato. Una casella di testo prova
    /// prima a stringersi fino al limite; se cosi' andrebbe in overflow, sui lati alto e basso si
    /// stringe di quanto puo', poi si sposta del resto. Un gruppo prova prima a stringere, con la
    /// stessa regola, le sue caselle di testo che escono da quel lato: se cosi' rientra, non si
    /// sposta. Con l'elemento si sposta il suo gruppo di allineamento, se intero resta dentro la
    /// griglia (elementiDaSpostareConIlResponsabile). Lo spostamento aggiorna la mappa del box,
    /// sullo stesso asse, perche' le regole che seguono la leggono. Con stringiCaselle false si
    /// passa subito allo spostamento, senza toccare le caselle. Torna true se l'elemento e'
    /// stato spostato di piu' di 1 mm: e' la soglia sotto la quale non si segnala. I20-1235: con annota
    /// false lo spostamento si fa ma non si annota, e non arriva mai al controllo di fine box.
    riportaLatoInGriglia(box, pageItem, boxInGrigliaBounds, lato, mappaBoxOriginale, gruppiAllineamento = null, stringiCaselle = true, annota = true) {
        var limite = boxInGrigliaBounds[lato.indice];
        if (!this.fuoriDalLato(pageItem, limite, lato)) {
            return false;
        }

        if (!stringiCaselle) {
            //dopo il ridimensionamento: solo spostamenti, lo stringimento lo decidono gli allineamenti
        }
        else if (this.isTextFrame(pageItem)) {
            //ridotto senza overflow: resta cosi', nessuno spostamento
            if (this.stringiTestoAlLimite(pageItem, limite, lato)) {
                return false;
            }
            //I20-1235: per la descrizione, dopo la riduzione, decide il testo e non la casella. Nel CY
            //Lazio la casella usciva di 20 mm dall'alto con il testo dentro: la si spostava tutta e
            //nasceva la coppia "Descrizione spostata" + CSF-008 su un box che a vista era a posto.
            if (this.eDescrizione(pageItem)) {
                var bordoTesto = this.bordoDelTestoSulLato(pageItem, lato);
                if (bordoTesto != null) {
                    if (!this.oltreIlLimite(bordoTesto, limite, lato)) {
                        //il testo sta nella griglia: sporge solo la parte vuota della casella
                        return false;
                    }
                    //si sposta di quanto esce il testo, non la casella
                    return this.spostaNellaGriglia(box, pageItem, boxInGrigliaBounds, lato, limite - bordoTesto, mappaBoxOriginale, gruppiAllineamento, annota);
                }
            }
        }
        //Un gruppo, per esempio il prezzo con l'info pack: le caselle che si sono strette restano
        //strette anche se non basta, perche' accorciano lo spostamento senza overflow.
        else if (this.stringiTestiDelGruppo(pageItem, limite, lato) && !this.fuoriDalLato(pageItem, limite, lato)) {
            return false;
        }

        return this.spostaNellaGriglia(box, pageItem, boxInGrigliaBounds, lato, limite - pageItem.geometricBounds[lato.indice], mappaBoxOriginale, gruppiAllineamento, annota);
    },

    /// Lo spostamento di riportaLatoInGriglia, della misura data, con chi si sposta insieme
    /// all'elemento. Lo annota se supera 1 mm (e annota e' vero). Torna true oltre 1 mm.
    spostaNellaGriglia(box, pageItem, boxInGrigliaBounds, lato, movimento, mappaBoxOriginale, gruppiAllineamento, annota) {
        var etichetta = pageItem.label != "" ? Utility.parseLabel(pageItem.label) : "senza etichetta";
        console.warn("Elemento " + etichetta + " spostato " + lato.direzione + " per rientrare nei limiti della griglia.");

        var oltreSoglia = Math.abs(movimento) > 1;
        var daSpostare = this.elementiDaSpostareConIlResponsabile(box, pageItem, boxInGrigliaBounds, lato, movimento, gruppiAllineamento);
        for (var s = 0; s < daSpostare.length; s++) {
            daSpostare[s].move(undefined, lato.verticale ? [0, movimento] : [movimento, 0]);
            this.aggiornaMappaDopoSpostamento(mappaBoxOriginale, daSpostare[s], lato, movimento);
        }

        //I20-1042: non si segnala qui, si annota: lo decide il controllo di fine box.
        if (oltreSoglia && annota) {
            this.annotaSpostamentoGriglia(box, pageItem, lato.direzione);
        }
        return oltreSoglia;
    },

    /// Chi si sposta insieme al responsabile che sporge. Se il responsabile sta in uno dei gruppi
    /// di allineamento dati e l'insieme degli elementi presenti del gruppo, spostato della stessa
    /// misura, resta dentro la griglia sul lato opposto, si spostano tutti: il gruppo conserva la
    /// sua disposizione. Se uscirebbe dall'altro lato, o nessun gruppo lo nomina, si sposta il solo
    /// responsabile: l'ancora del gruppo resta ferma e chi rientra non diventa l'ancora. Prima di
    /// questa regola un gruppo spostato intero usciva dal lato opposto. Il calcolo e' sui soli
    /// bounds, senza muovere niente.
    elementiDaSpostareConIlResponsabile(box, responsabile, boxInGrigliaBounds, lato, movimento, gruppiAllineamento) {
        var gruppo = this.gruppoDiAllineamentoDellElemento(box, responsabile, gruppiAllineamento);
        if (gruppo == null || gruppo.elementi.length < 2) {
            return [responsabile];
        }

        var etichetta = responsabile.label != "" ? Utility.parseLabel(responsabile.label) : "senza etichetta";
        var estremo = null;
        for (var i = 0; i < gruppo.elementi.length; i++) {
            var bordo = gruppo.elementi[i].geometricBounds[lato.opposto];
            if (estremo == null || (lato.minimo ? bordo > estremo : bordo < estremo)) {
                estremo = bordo;
            }
        }
        var limiteOpposto = boxInGrigliaBounds[lato.opposto];
        var restaDentro = lato.minimo
            ? estremo + movimento <= limiteOpposto + 0.05
            : estremo + movimento >= limiteOpposto - 0.05;
        if (!restaDentro) {
            console.warn("Il gruppo di allineamento " + gruppo.nome + " spostato intero uscirebbe dal lato opposto: si sposta il solo " + etichetta + ".");
            return [responsabile];
        }
        console.warn("Con " + etichetta + " si sposta intero il gruppo di allineamento " + gruppo.nome + ", " + gruppo.elementi.length + " elementi.");
        return gruppo.elementi;
    },

    /// Il primo gruppo di allineamento che nomina l'elemento, con i suoi elementi presenti e
    /// visibili fra quelli di primo livello del box, l'elemento compreso. null se nessuno lo nomina.
    gruppoDiAllineamentoDellElemento(box, elemento, gruppiAllineamento) {
        if (!gruppiAllineamento || gruppiAllineamento.length == 0 || !elemento.label) {
            return null;
        }
        var etichetta = Utility.parseLabel(elemento.label);
        var nomina = (gruppo, nome) => gruppo != null && Array.isArray(gruppo.gruppoEtichette) &&
            gruppo.gruppoEtichette.some(e => this.makeRegexFromGroupName(e).test(nome));
        var gruppo = gruppiAllineamento.find(g => nomina(g, etichetta));
        if (!gruppo) {
            return null;
        }

        var elementi = [];
        for (var i = 0; i < box.pageItems.length; i++) {
            var candidato = box.pageItems.item(i);
            if (candidato.visible === false || !candidato.label) {
                continue;
            }
            var stesso = candidato === elemento || (candidato.id != null && candidato.id == elemento.id);
            if (stesso || nomina(gruppo, Utility.parseLabel(candidato.label))) {
                elementi.push(candidato);
            }
        }
        return { nome: gruppo.nomeGruppo, elementi: elementi };
    },

    /// Dopo uno spostamento la mappa del box dice la posizione nuova sull'asse mosso: la voce
    /// dell'elemento e, se e' un gruppo InDesign, quelle dei suoi figli, che prima restavano
    /// indietro. Una voce si aggiorna una volta sola anche se due elementi la condividono.
    aggiornaMappaDopoSpostamento(mappaBoxOriginale, elemento, lato, movimento) {
        if (!mappaBoxOriginale) {
            return;
        }
        var elementi = [elemento];
        try {
            if (elemento.allPageItems && elemento.allPageItems.length > 0) {
                for (var i = 0; i < elemento.allPageItems.length; i++) {
                    elementi.push(elemento.allPageItems[i]);
                }
            }
        } catch (e) {
            //un elemento senza figli leggibili: si aggiorna lui solo
        }

        var voci = [];
        for (var j = 0; j < elementi.length; j++) {
            var label = elementi[j] ? elementi[j].label : null;
            if (!label) {
                continue;
            }
            var voce = mappaBoxOriginale[label] || mappaBoxOriginale[Utility.parseLabel(label)];
            if (voce && voce.bounds && voci.indexOf(voce) < 0) {
                voci.push(voce);
            }
        }
        for (var k = 0; k < voci.length; k++) {
            if (lato.verticale) {
                voci[k].bounds[0] += movimento;
                voci[k].bounds[2] += movimento;
            }
            else {
                voci[k].bounds[1] += movimento;
                voci[k].bounds[3] += movimento;
            }
        }
    },

    /// Se l'elemento esce dal lato della griglia, oltre la tolleranza di 0,05 mm.
    fuoriDalLato(pageItem, limite, lato) {
        return lato.minimo
            ? pageItem.geometricBounds[lato.indice] < limite - 0.05
            : pageItem.geometricBounds[lato.indice] > limite + 0.05;
    },

    /// Stringe una casella di testo fino al limite del lato da cui esce. Resta stretta solo se il
    /// testo non va in overflow e le resta spazio fra il lato ridotto e quello opposto. Se fino al
    /// limite il testo non ci sta, sui lati alto e basso la casella si stringe di quanto puo' senza
    /// overflow (stringiLatoAlMassimo), sui lati sinistro e destro fino a dove finisce il suo testo
    /// (bordoDelTesto), che non cambia gli a capo, sempre senza overflow: chi la contiene si spostera'
    /// solo del resto. Altrimenti torna com'era. Torna true solo se e' arrivata al limite. Il corpo
    /// del testo non cambia.
    /// TASK-0e68bed7: una casella ruotata, lei o un suo contenitore, non si stringe: riscriverne la cornice
    /// ne cambia la forma e il margine interno. Torna false e chi la contiene si sposta. La rotazione si legge
    /// dalla casella vera: qui arrivano anche elementi generici.
    stringiTestoAlLimite(casella, limite, lato) {
        if (this.casellaRuotata(this.casellaVera(casella))) {
            return false;
        }
        var originalBounds = casella.geometricBounds;
        if (this.stringiLatoFinoA(casella, originalBounds, lato, limite)) {
            return true;
        }

        //Nel PoP Coop "al kg" a corpo 50 e' largo 43 mm in una casella di 59: fino al bordo del box
        //ne restavano 34, e la casella tornava com'era con tutti i suoi 16 mm vuoti.
        var bordo = this.bordoDelTesto(casella, lato);
        if (bordo != null) {
            this.stringiLatoFinoA(casella, originalBounds, lato, bordo);
        }
        return false;
    },

    /// Porta il lato della casella a valore, solo verso l'interno. Resta cosi' se le resta spazio
    /// fra il lato ridotto e quello opposto e il testo non va in overflow; altrimenti la casella torna
    /// ai bounds originali. Torna true se e' rimasta ridotta.
    stringiLatoFinoA(casella, originalBounds, lato, valore) {
        var ridotti = originalBounds.slice();
        ridotti[lato.indice] = lato.minimo
            ? Math.max(originalBounds[lato.indice], valore)
            : Math.min(originalBounds[lato.indice], valore);
        if (ridotti[lato.indice] == originalBounds[lato.indice]) {
            return false;
        }
        //quello che resta fra il lato ridotto e quello opposto
        var spazio = lato.minimo
            ? originalBounds[lato.opposto] - ridotti[lato.indice]
            : ridotti[lato.indice] - originalBounds[lato.opposto];
        if (!(spazio > 0)) {
            return false;
        }

        casella.geometricBounds = ridotti;
        if (!casella.properties.overflows) {
            return true;
        }
        //Sui lati alto e basso vale anche una riduzione parziale, la massima senza overflow: chi
        //contiene la casella si spostera' solo del resto.
        if (lato.verticale && this.stringiLatoAlMassimo(casella, originalBounds, lato, ridotti[lato.indice])) {
            return false;
        }
        casella.geometricBounds = originalBounds;
        return false;
    },

    /// Fra il lato com'era (senza overflow) e il valore fino a cui non ci sta (in overflow) cerca
    /// per bisezione, otto passi al massimo e un quarto di millimetro di tolleranza, la riduzione
    /// piu' grande che lascia il testo senza overflow, e la tiene. Torna false, con la casella
    /// com'era, se nessuna riduzione ci sta.
    stringiLatoAlMassimo(casella, originalBounds, lato, valoreInOverflow) {
        var dentro = originalBounds[lato.indice];
        var fuori = valoreInOverflow;
        var migliore = null;
        for (var passo = 0; passo < 8 && Math.abs(dentro - fuori) > 0.25; passo++) {
            var mezzo = (dentro + fuori) / 2;
            var prova = originalBounds.slice();
            prova[lato.indice] = mezzo;
            casella.geometricBounds = prova;
            if (casella.properties.overflows) {
                fuori = mezzo;
            }
            else {
                dentro = mezzo;
                migliore = mezzo;
            }
        }
        if (migliore == null) {
            casella.geometricBounds = originalBounds;
            return false;
        }
        var finali = originalBounds.slice();
        finali[lato.indice] = migliore;
        casella.geometricBounds = finali;
        return true;
    },

    /// Dove finisce il testo di una casella sul lato sinistro o destro, dalle sue righe come in
    /// getRealBounds, con il margine interno come appare sulla pagina (insetOrizzontaliSullaPagina) e
    /// mezzo millimetro di respiro. null sui lati alto e basso, o se le righe non si leggono.
    bordoDelTesto(casella, lato) {
        if (lato.verticale) {
            return null;
        }
        return this.bordoDelTestoSulLato(casella, lato);
    },

    /// TASK-3a27d4d9: le righe della casella vera di un elemento, lette una volta: { vera, righe }, oppure
    /// null se non si leggono o non ce ne sono. (Le righe come rettangoli, per i conflitti, sono righeDiTesto.)
    righeLetteDellaCasella(casella) {
        //I20-1235: dall'elenco degli elementi del box arriva un elemento generico, senza le righe.
        var vera = this.casellaVera(casella);
        try {
            var righe = vera.lines.everyItem().getElements();
            return righe && righe.length > 0 ? { vera: vera, righe: righe } : null;
        } catch (e) {
            return null;
        }
    },

    /// TASK-3a27d4d9: in orizzontale, dove comincia la riga che comincia prima (minimo) o finisce quella
    /// che finisce dopo, dalle righe gia' lette (non vuote), senza margine interno. Legge solo il valore
    /// di quel lato: un errore sull'altro non lo tocca. Puo' lanciare.
    estremoDelleRighe(righe, minimo) {
        if (minimo) {
            return Math.min(...righe.map(r => r.horizontalOffset));
        }
        return Math.max(...righe.map(r => r.endHorizontalOffset));
    },

    /// TASK-3a27d4d9: dove arriva il testo su un lato, dalle righe gia' lette di una casella (non vuote).
    /// Ai lati sinistro e destro estremoDelleRighe con il margine interno sulla pagina (inset di
    /// insetOrizzontaliSullaPagina, che sui lati alto e basso non serve) e mezzo millimetro di respiro; in
    /// alto la cima della prima riga, in basso il fondo dell'ultima (linea di base meno ascendente, piu'
    /// discendente). Legge solo i valori del lato chiesto. Puo' lanciare.
    bordoDelleRighe(righe, inset, lato) {
        if (lato.verticale) {
            if (lato.minimo) {
                return Math.min(...righe.map(r => Number(r.baseline) - Number(r.ascent)));
            }
            return Math.max(...righe.map(r => Number(r.baseline) + Number(r.descent)));
        }
        var respiro = 0.5;
        if (lato.minimo) {
            return this.estremoDelleRighe(righe, true) - inset.sinistro - respiro;
        }
        return this.estremoDelleRighe(righe, false) + inset.destro + respiro;
    },

    /// I20-1235: l'elemento come InDesign lo conosce davvero. box.pageItems.item(i) da' un elemento
    /// generico: ha bounds ed etichetta, ma non le righe ne' le preferenze della casella di testo,
    /// che si leggono solo dall'elemento risolto con getElements(). Se non si risolve, quello dato.
    casellaVera(item) {
        try {
            if (item != null && typeof item.getElements === "function") {
                var elementi = item.getElements();
                if (elementi && elementi.length > 0 && elementi[0] != null) {
                    return elementi[0];
                }
            }
        } catch (e) {
            //resta quello dato
        }
        return item;
    },

    /// I20-1235: se l'elemento e' la descrizione del box.
    eDescrizione(pageItem) {
        try {
            return Utility.parseLabel(pageItem.label).toLowerCase() == "descrizione";
        } catch (e) {
            return false;
        }
    },

    /// I20-1235: dove arriva il testo di una casella su un lato, dalle sue righe: in alto la cima della
    /// prima riga, in basso il fondo dell'ultima (linea di base piu' o meno ascendente e discendente),
    /// ai lati come bordoDelTesto (TASK-3a27d4d9: il corpo comune e' qui). null se le righe non si leggono.
    bordoDelTestoSulLato(casella, lato) {
        var lette = this.righeLetteDellaCasella(casella);
        if (lette == null) {
            return null;
        }
        try {
            //TASK-da0df38c: ai lati il margine come appare sulla pagina, come in getRealBounds.
            var inset = lato.verticale ? null : this.insetOrizzontaliSullaPagina(lette.vera);
            return this.bordoDelleRighe(lette.righe, inset, lato);
        } catch (e) {
            return null;
        }
    },

    /// I20-1235: se un bordo sta oltre il limite del lato, con la stessa tolleranza di fuoriDalLato.
    oltreIlLimite(bordo, limite, lato) {
        return lato.minimo ? bordo < limite - 0.05 : bordo > limite + 0.05;
    },

    /// I20-1235: i bounds con cui si controlla se un elemento e' fuori dalla griglia: per la descrizione
    /// quelli del suo testo, lato per lato, dove si leggono; per tutti gli altri quelli dell'elemento.
    boundsPerLaGriglia(pageItem) {
        if (!this.eDescrizione(pageItem) || !this.isTextFrame(pageItem)) {
            return pageItem.geometricBounds.slice();
        }
        return this.boundsDelTesto(pageItem);
    },

    /// I20-1235: dove sta il testo di una casella, lato per lato, dalle sue righe. Mai oltre la casella:
    /// il testo ci sta dentro, e bordoDelTesto aggiunge mezzo millimetro di respiro che su una casella
    /// appoggiata al bordo della cella faceva nascere una CSF-009 falsa. Dove le righe non si leggono,
    /// il bordo della casella.
    boundsDelTesto(casella) {
        var bounds = casella.geometricBounds.slice();
        //TASK-3a27d4d9: casella vera, righe e margine si leggono una volta per i quattro lati (prima una
        //volta per lato). La cornice resta quella dell'elemento dato; righe e margine vengono dalla casella
        //vera, che sola li ha. Righe illeggibili o assenti: la cornice, come prima.
        var lette = this.righeLetteDellaCasella(casella);
        if (lette == null) {
            return bounds;
        }
        var inset = this.insetOrizzontaliSullaPagina(lette.vera);
        for (var l = 0; l < this.latiGriglia.length; l++) {
            var lato = this.latiGriglia[l];
            var bordo = null;
            try {
                bordo = this.bordoDelleRighe(lette.righe, inset, lato);
            } catch (e) {
                bordo = null;
            }
            if (bordo == null || isNaN(bordo)) {
                continue;
            }
            bounds[lato.indice] = lato.minimo ? Math.max(bounds[lato.indice], bordo) : Math.min(bounds[lato.indice], bordo);
        }
        return bounds;
    },

    /// I20-1235: quanto si vede di un elemento del box: il testo per una casella di testo, l'ingombro
    /// degli elementi visibili per un gruppo, i bordi per il resto. null se non si vede.
    ingombroVisibile(item) {
        try {
            if (item == null || item.visible === false || Utility.eUnClone(item.label)) {
                return null;
            }
            if (this.isTextFrame(item)) {
                return this.boundsDelTesto(item);
            }
            var vero = this.casellaVera(item);
            if (vero != null && vero.constructorName == "Group" && vero.pageItems != null) {
                var unione = null;
                for (var i = 0; i < vero.pageItems.length; i++) {
                    var parte = this.ingombroVisibile(vero.pageItems.item(i));
                    if (parte == null) {
                        continue;
                    }
                    unione = unione == null ? parte.slice()
                        : [Math.min(unione[0], parte[0]), Math.min(unione[1], parte[1]), Math.max(unione[2], parte[2]), Math.max(unione[3], parte[3])];
                }
                return unione;
            }
            return item.geometricBounds.slice();
        } catch (e) {
            return null;
        }
    },

    /// I20-1235: gli elementi visibili del box su cui finisce il testo della descrizione, con quanto si
    /// sovrappongono: { label, x, y }. Non contano quelli che contengono tutto il testo (gli sfondi) ne'
    /// un contatto fino a 0,1 mm.
    sovrapposizioniDellaDescrizione(box, descrizione) {
        var trovate = [];
        var testo = this.boundsDelTesto(descrizione);
        var idDescrizione = null;
        try {
            idDescrizione = descrizione.id;
        } catch (e) {
            idDescrizione = null;
        }
        for (var i = 0; i < box.pageItems.length; i++) {
            var item = box.pageItems.item(i);
            try {
                if (item === descrizione || (idDescrizione != null && item.id == idDescrizione) || this.eDescrizione(item)) {
                    continue;
                }
                if (!this.elementoVisibilePerSegnalazioniConflitti(item)) {
                    continue;
                }
            } catch (e) {
                continue;
            }
            var b = this.ingombroVisibile(item);
            if (b == null) {
                continue;
            }
            var contieneTutto = b[0] <= testo[0] + 0.05 && b[1] <= testo[1] + 0.05 && b[2] >= testo[2] - 0.05 && b[3] >= testo[3] - 0.05;
            if (contieneTutto) {
                continue;
            }
            var x = Math.min(testo[3], b[3]) - Math.max(testo[1], b[1]);
            var y = Math.min(testo[2], b[2]) - Math.max(testo[0], b[0]);
            if (x > 0.1 && y > 0.1) {
                trovate.push({ label: item.label != "" ? Utility.parseLabel(item.label) : "senza etichetta", x: x, y: y });
            }
        }
        return trovate;
    },

    /// Le caselle di testo visibili di un gruppo, anche in gruppi annidati, che escono dal lato si
    /// stringono fino al limite con stringiTestoAlLimite. Il gruppo del prezzo usciva dal box per
    /// l'info pack, la cui casella era quasi vuota, e veniva spostato e rimpicciolito (CSF-009),
    /// con il prezzo in overset. Torna true se almeno una casella e' rimasta stretta.
    stringiTestiDelGruppo(gruppo, limite, lato) {
        var stretta = false;
        this.caselleDiTesto(gruppo, false).forEach(figlio => {
            if (this.fuoriDalLato(figlio, limite, lato) && this.stringiTestoAlLimite(figlio, limite, lato)) {
                stretta = true;
            }
        });
        return stretta;
    },

    /// TASK-15145953: le caselle di testo visibili di un elemento: l'elemento stesso se e' una casella (e
    /// conAncheLElemento e' vero), altrimenti quelle dentro di lui, anche in gruppi annidati. Una casella
    /// nascosta (noRender) non conta. La usano stringiTestiDelGruppo e stringiTestiDentroLaTraccia.
    /// IST-653: le caselle di un logo o di una foto extra (foto_extra$...) non ci sono: il testo fa parte
    /// dell'immagine e il logo si sposta intero. Il logo attributo italiano di Edro21 (un .idms) nasce
    /// nell'angolo del box, oltre la griglia: il rientro stringeva di 3,25 mm la sua casella soggetto_IT,
    /// larga quanto lo scudetto, e il testo centrato finiva a destra, fuori dallo scudetto.
    caselleDiTesto(item, conAncheLElemento = true) {
        if (item == null) {
            return [];
        }
        if (conAncheLElemento && this.isTextFrame(item)) {
            return item.visible === false ? [] : [item];
        }
        if (this.eFotoExtra(item)) {
            return [];
        }
        return Array.from(item.allPageItems || []).filter(figlio => figlio.visible !== false && this.isTextFrame(figlio)
            && !this.dentroUnaFotoExtra(figlio, item));
    },

    /// IST-653: se l'elemento e' un logo o una foto extra del box: la sua etichetta comincia con foto_extra$,
    /// come la scrivono l'impaginazione e FotoPlacer. Se l'etichetta non si legge, no.
    eFotoExtra(elemento) {
        try {
            var etichetta = elemento != null ? elemento.label : null;
            return typeof etichetta === "string" && etichetta.indexOf("foto_extra$") === 0;
        } catch (e) {
            return false;
        }
    },

    /// IST-653: se la casella sta dentro un logo o una foto extra, risalendo i contenitori fino a contenitore
    /// escluso (l'elemento di cui si cercano le caselle). Se un contenitore non si legge, no: la casella
    /// resta fra quelle che si possono stringere, come prima.
    dentroUnaFotoExtra(casella, contenitore) {
        try {
            var idContenitore = contenitore != null ? contenitore.id : null;
            var corrente = casella;
            for (var passi = 0; corrente != null && passi < 20; passi++) {
                if (idContenitore != null && corrente.id === idContenitore) {
                    return false;
                }
                if (this.eFotoExtra(corrente)) {
                    return true;
                }
                corrente = corrente.parent;
            }
        } catch (e) {
            //contenitore illeggibile: come prima
        }
        return false;
    },

    /// Chi e' uscito dai bordi del box rientra. Su una casella di testo prova PRIMA a
    /// stringerla, e solo se andrebbe in overflow la sposta. gruppiAllineamento sono i gruppi di
    /// allineamento con cui chi sporge puo' trascinare i compagni: dopo un allineamento il gruppo
    /// appena composto, dopo il ridimensionamento i gruppi del box; senza, si sposta il solo
    /// elemento di primo livello, un gruppo InDesign intero. Con stringiCaselle false non si stringe
    /// nessuna casella: e' il rientro dopo il ridimensionamento, che viene prima degli allineamenti
    /// e non sa ancora quanto spazio avra' ogni campo. Al collaudo una descrizione veniva ridotta
    /// benche', composta la colonna, ci sarebbe stata.
    /// I20-1235: con annota false (il controllo prima del ridimensionamento, callAllOperationFixBox) gli
    /// spostamenti si fanno ma non si annotano: si segnala solo quello che succede dal ridimensionamento in poi.
    fixOverflowFromBox(boxInGrigliaBounds, box, mappaBoxOriginale = null, gruppiAllineamento = null, stringiCaselle = true, annota = true){
        //controlliamo per ogni pageItem di box se esce dai bounds di boxInGrigliaBounds
        //se esce lo riportiamo dentro
        //I20-1240: il numero degli elementi si chiede una volta (gira dopo ogni regola di allineamento).
        var quantiElementi = box.pageItems.length;
        for (var i = 0; i < quantiElementi; i++) {
            var pageItem = box.pageItems.item(i);
            //I20-1026: un elemento nascosto, per esempio dal noRender dell'operatore,
            //non va costretto dentro il box: non si vede, e rimpicciolirlo lo rovinerebbe per quando
            //tornera' visibile.
            if (pageItem.visible === false) {
                continue;
            }
            //I20-1240: chi sta dentro la griglia su tutti e quattro i lati non ha niente da riportare:
            //le sue misure si leggono una volta invece che una per lato (fuoriDalLato).
            var misureElemento = pageItem.geometricBounds;
            if (!this.latiGriglia.some(lato => lato.minimo
                ? misureElemento[lato.indice] < boxInGrigliaBounds[lato.indice] - 0.05
                : misureElemento[lato.indice] > boxInGrigliaBounds[lato.indice] + 0.05)) {
                continue;
            }
            //I20-1042: i quattro lati facevano la stessa cosa in quattro copie, e due copie su
            //quattro aggiornavano la mappa sull'asse sbagliato. Ora e' un lato alla volta.
            //I20-1235: "Descrizione spostata" non si scrive piu' qui, a ogni passaggio: la scrive
            //controllaSpostamentiGrigliaPendenti a fine box, con la regola degli altri spostamenti in griglia.
            for (var l = 0; l < this.latiGriglia.length; l++) {
                this.riportaLatoInGriglia(box, pageItem, boxInGrigliaBounds, this.latiGriglia[l], mappaBoxOriginale, gruppiAllineamento, stringiCaselle, annota);
            }
        }

        //controlliamo che post spostamento non abbia causato overflow, se è uscito vuol dire che l'elemento è troppo grande e dobbiamo mandare un messaggioUtente
        for (var i = 0; i < box.pageItems.length; i++) {
            var pageItem = box.pageItems.item(i);
            //I20-1022: il clone non si segnala: lo sistema il fix foto, come la foto da cui nasce.
            if (Utility.eUnClone(pageItem.label)) {
                continue;
            }
            //I20-1026: un elemento invisibile non si segnala e non si rimpicciolisce: e' questo il
            //passaggio che rimpicciolisce (la CSF-009, che dal I20-1244 non si segnala piu').
            if (pageItem.visible === false) {
                continue;
            }
            //I20-1235: per la descrizione conta il testo: la parte vuota della casella puo' sporgere.
            var boundsControllo = this.boundsPerLaGriglia(pageItem);
            if (boundsControllo[0] < boxInGrigliaBounds[0] - 0.05 ||
                boundsControllo[1] < boxInGrigliaBounds[1] - 0.05 ||
                boundsControllo[2] > boxInGrigliaBounds[2] + 0.05 ||
                boundsControllo[3] > boxInGrigliaBounds[3] + 0.05) {
                if (!this.etichetteSegnalate.includes(Utility.parseLabel(pageItem.label))) {
                    //I20-1244: il rimpicciolimento resta, la segnalazione CSF-009 no: il cliente non la
                    //vuole piu' vedere, ne' nel bollino ne' nella console. Sulle foto era anche falsa:
                    //nasce prima del fix foto, che poi le rimette a posto. Resta solo nella console
                    //degli sviluppatori. etichetteSegnalate fa ancora da guardia: un elemento si
                    //rimpicciolisce una volta sola per box.
                    console.log("CSF-009 (non segnalata, I20-1244): " + (pageItem.label != "" ? Utility.parseLabel(pageItem.label) : "senza etichetta") + " nel box " + (box.label != "" ? box.label : "senza etichetta") + " eccede la griglia dopo il ridimensionamento, rimpicciolito.");
                    this.etichetteSegnalate.push(Utility.parseLabel(pageItem.label));

                    //Rimpiccioliamo l'elemento in modo proporzionale per farlo rientrare nei limiti della griglia
                    //calcoliamo quanto esce in ogni direzione
                    var boxHeight = boxInGrigliaBounds[2] - boxInGrigliaBounds[0];
                    var boxWidth = boxInGrigliaBounds[3] - boxInGrigliaBounds[1];

                    var itemHeight = pageItem.geometricBounds[2] - pageItem.geometricBounds[0];
                    var itemWidth = pageItem.geometricBounds[3] - pageItem.geometricBounds[1];

                    var scaleFactorVertical = boxHeight / itemHeight;
                    var scaleFactorHorizontal = boxWidth / itemWidth;

                    var scaleFactor = Math.min(scaleFactorVertical, scaleFactorHorizontal);
                    scaleFactor = Math.min(scaleFactor, 1);
                    scaleFactor = Math.max(scaleFactor, 0.01);

                    pageItem.resize(
                        CoordinateSpaces.INNER_COORDINATES,
                        AnchorPoint.CENTER_ANCHOR,
                        ResizeMethods.MULTIPLYING_CURRENT_DIMENSIONS_BY,
                        [scaleFactor, scaleFactor]
                    );
                }
            }
        }

        return box;
    },

    isTextFrame(item) {
        try {
            return item.constructor.name == "TextFrame" ||
                (item.properties.parentStory != null &&
                item.properties.textFramePreferences != null &&
                item.properties.overflows != null &&
                item.properties.contents != null);
        } catch (e) {
            return false;
        }
    },

    /// I20-1058: quanto la traccia del bordo entra nella base, in millimetri. InDesign misura lo
    /// spessore in punti e geometricBounds sta sul tracciato: una traccia interna entra di tutto
    /// lo spessore, una al centro della meta', una esterna per niente; se l'allineamento non si
    /// legge, prudenti, della meta'. Senza base valida o senza traccia vale 0.
    /// E' il bordo che evitano i gruppi di allineamento (fixCollisioneTracciaBase) e da cui parte
    /// lo spazio per le foto (sistemazioneFoto.calcolaSpazioLibero).
    insetTracciaBase(base) {
        if (base == null || !base.isValid) {
            return 0;
        }

        var stroke = Number(base.strokeWeight);
        if (!isFinite(stroke) || stroke <= 0) {
            return 0;
        }

        var inset = 0;
        try {
            switch (base.strokeAlignment.toString()) {
                case "INSIDE_ALIGNMENT":
                    inset = stroke;
                    break;
                case "CENTER_ALIGNMENT":
                    inset = stroke / 2;
                    break;
                case "OUTSIDE_ALIGNMENT":
                    inset = 0;
                    break;
                default:
                    inset = stroke / 2;
                    break;
            }
        } catch (e) {
            // fallback prudente: in caso di valore non leggibile
            inset = stroke / 2;
        }

        return inset * 0.352777778; // convertiamo da punti a mm (1pt = 0.352777778 mm)
    },

    /// IST-656: gli elementi che l'evita traccia ha riportato dentro la base da fuori della base, non solo
    /// dalla traccia. Uscire dalla base vuol dire uscire dalla cella: per lo scarto delle varianti del Fix
    /// Foto (scartaSe.rientroInGriglia) e' un rientro in griglia, anche se lo fa l'evita traccia, che passa
    /// prima di fixOverflowFromBox. Non fanno CSF-008: li legge solo SistemazioneFoto.motivoScarto, che le
    /// confronta con quelle salvate prima della variante. Si consumano a fine box, con gli spostamenti in griglia.
    rientriDallaTraccia: [],

    /// IST-656: la direzione in cui l'evita traccia riporta dentro la base un elemento che ne usciva, come
    /// la scrive il rientro in griglia, o null se l'elemento stava nella base (toccava al piu' la traccia).
    /// bounds: le misure dell'elemento prima dello spostamento; spostamento: [dx, dy]. Pura.
    direzioneRientroDallaBase(bounds, spostamento, baseBounds) {
        //Lo stesso margine del rientro in griglia (fixOverflowFromBox).
        var margine = 0.05;
        if (spostamento[0] > 0 && bounds[1] < baseBounds[1] - margine) {
            return "verso destra";
        }
        if (spostamento[0] < 0 && bounds[3] > baseBounds[3] + margine) {
            return "verso sinistra";
        }
        if (spostamento[1] > 0 && bounds[0] < baseBounds[0] - margine) {
            return "verso il basso";
        }
        if (spostamento[1] < 0 && bounds[2] > baseBounds[2] + margine) {
            return "verso l'alto";
        }
        return null;
    },

    /// IST-656: annota il rientro di un elemento riportato dentro la base dall'evita traccia (rientriDallaTraccia).
    /// Non lancia: un'annotazione mancata non deve fermare le regole del box.
    annotaRientroDallaTraccia(item, bounds, spostamento, baseBounds) {
        try {
            var direzione = this.direzioneRientroDallaBase(bounds, spostamento, baseBounds);
            if (direzione == null) {
                return;
            }
            var etichetta = Utility.parseLabel(item.label);
            this.rientriDallaTraccia.push({
                itemKey: this.getItemKeySegnalazioniConflitti(item, etichetta),
                label: etichetta != "" ? etichetta : "senza etichetta",
                direzione: direzione,
                bounds: bounds.slice()
            });
        }
        catch (error) {
            console.error("Code CSF-37: rientro dalla traccia della base non annotato: " + error);
        }
    },

    /// Allontana gli elementi dalla traccia del bordo della base, di uno spessore piu' la
    /// distanza configurata. Se la base non c'e' o non e' valida non fa niente.
    fixCollisioneTracciaBase(box, gruppoElementi, evitaTracciaImpostazioni, lati = null) {
        var useTextBounds = false;
        var distance = 0;
        if (evitaTracciaImpostazioni && evitaTracciaImpostazioni.useTextBounds != null) {
            useTextBounds = evitaTracciaImpostazioni.useTextBounds;
        }
        if (evitaTracciaImpostazioni && evitaTracciaImpostazioni.distance != null && !isNaN(evitaTracciaImpostazioni.distance)) {
            distance = evitaTracciaImpostazioni.distance;
        }

        var base = Utility.getFieldByLabel("base", box);
        //I20-1058: quanto la traccia entra nella base lo dice insetTracciaBase, come al fix foto.
        var inset = this.insetTracciaBase(base);
        if (inset <= 0) {
            return;
        }

        //I20-1054: gli elementi del gruppo, con i bounds su cui si misura la traccia
        var misura = item => useTextBounds ? this.getRealBounds(item) : item.geometricBounds; // [top, left, bottom, right]
        var elementiGruppo = [];
        for (var i = 0; i < gruppoElementi.length; i++) {
            var elementi = gruppoElementi[i].elementi;
            for (var j = 0; j < elementi.length; j++) {
                var item = elementi[j].item;
                if (item && item.isValid) {
                    elementiGruppo.push({ item: item, bounds: misura(item), elemento: elementi[j] });
                }
            }
        }

        if (elementiGruppo.length == 0) {
            return;
        }

        var baseBounds = base.geometricBounds; // [top, left, bottom, right]
        var interno = [
            baseBounds[0] + inset + distance,
            baseBounds[1] + inset + distance,
            baseBounds[2] - inset - distance,
            baseBounds[3] - inset - distance
        ];

        //I20-1054: si evita la traccia solo dai lati a cui il gruppo e' ancorato. Un gruppo ancorato
        //in basso che tocca la traccia in alto non scende: scendendo spingeva fuori dal fondo gli
        //elementi ancorati, e fixOverflowFromBox li riportava dentro uno per uno, accavallati.
        lati = lati || this.latiTracciaBaseTutti();

        //TASK-15145953: con stringiTesti le caselle di testo che superano la traccia a sinistra o a
        //destra si stringono prima, senza cambiare gli a capo; il gruppo si sposta solo del resto.
        if (evitaTracciaImpostazioni && evitaTracciaImpostazioni.stringiTesti === true
            && this.stringiTestiDentroLaTraccia(elementiGruppo.map(el => el.item), interno, lati)) {
            elementiGruppo.forEach(el => { el.bounds = misura(el.item); });
        }

        var spostamento = this.spostamentoTracciaBase(elementiGruppo.map(el => el.bounds), interno, lati);

        //TASK-c228b38b: sull'asse di un'ancora con elenco (latiTracciaBase, lati.elenchi) gli elementi
        //dell'elenco e gli altri sono due blocchi, che la traccia sposta ciascuno da solo: l'ancora li
        //ha posizionati in modo diverso. La traccia viene dopo l'ancora e ha sempre ragione.
        var elenchi = lati.elenchi || {};
        var nessuno = { inizio: false, fine: false };
        var spostamentiPerElemento = elementiGruppo.map(() => [spostamento[0], spostamento[1]]);
        var me = this;
        [["x", 0], ["y", 1]].forEach(function (voce) {
            var asse = voce[0];
            var indice = voce[1];
            var elenco = elenchi[asse];
            if (elenco == null) {
                return;
            }
            var dentro = elementiGruppo.map(el => me.elementoNellElenco(el.elemento, elenco.etichette));
            [true, false].forEach(function (nellElenco) {
                var blocco = elementiGruppo.filter((el, k) => dentro[k] === nellElenco);
                var latiDelBlocco = asse == "x"
                    ? { x: nellElenco ? elenco.lati : lati.x, y: nessuno }
                    : { x: nessuno, y: nellElenco ? elenco.lati : lati.y };
                var delBlocco = me.spostamentoTracciaBase(blocco.map(el => el.bounds), interno, latiDelBlocco)[indice];
                elementiGruppo.forEach(function (el, k) {
                    if (dentro[k] === nellElenco) {
                        spostamentiPerElemento[k][indice] = delBlocco;
                    }
                });
            });
        });

        //IST-641: negli angoli arrotondati della base la traccia curva: un elemento dentro il rettangolo
        //interno puo' superarla con lo spigolo. Dopo i lati, il gruppo si sposta in diagonale del minimo
        //che riporta dentro l'arco ogni elemento non escluso (esclusiDagliAngoli).
        var angoli = this.angoliTracciaBase(base, inset + distance);
        if (angoli.length > 0) {
            var esclusi = this.elencoEsclusiDagliAngoli(evitaTracciaImpostazioni);
            var boundsPerAngoli = [];
            for (var e = 0; e < elementiGruppo.length; e++) {
                if (esclusi != null && this.elementoNellElenco(elementiGruppo[e].elemento, esclusi)) {
                    continue;
                }
                var b = elementiGruppo[e].bounds;
                var d = spostamentiPerElemento[e];
                boundsPerAngoli.push([b[0] + d[1], b[1] + d[0], b[2] + d[1], b[3] + d[0]]);
            }
            var diagonale = this.spostamentoAngoliTracciaBase(boundsPerAngoli, angoli, lati);
            if (diagonale[0] !== 0 || diagonale[1] !== 0) {
                spostamentiPerElemento = spostamentiPerElemento.map(d => [d[0] + diagonale[0], d[1] + diagonale[1]]);
            }
        }

        for (var k = 0; k < elementiGruppo.length; k++) {
            if (spostamentiPerElemento[k][0] !== 0 || spostamentiPerElemento[k][1] !== 0) {
                this.annotaRientroDallaTraccia(elementiGruppo[k].item, elementiGruppo[k].bounds, spostamentiPerElemento[k], baseBounds);
                elementiGruppo[k].item.move(undefined, spostamentiPerElemento[k]);
            }
        }
    },

    /// IST-641: le etichette (anche con *) che l'evita traccia esclude dal controllo degli angoli
    /// arrotondati (evitaTracciaAllineamento.esclusiDagliAngoli). Null se non ce ne sono.
    elencoEsclusiDagliAngoli(evitaTracciaImpostazioni) {
        var elenco = evitaTracciaImpostazioni != null && Array.isArray(evitaTracciaImpostazioni.esclusiDagliAngoli)
            ? evitaTracciaImpostazioni.esclusiDagliAngoli.filter(e => e != null && String(e).trim() !== "")
            : [];
        return elenco.length > 0 ? elenco : null;
    },

    /// IST-641: se l'opzione di un angolo di InDesign (topLeftCornerOption...) e' l'arrotondato. In UXP
    /// l'enumerazione puo' arrivare come valore di CornerOptions o come nome: si accettano tutti e due.
    /// L'arrotondato inverso curva verso l'esterno e non e' questo caso.
    eAngoloArrotondato(opzione) {
        if (opzione == null) {
            return false;
        }
        var CornerOptions = InDesign != null ? InDesign.CornerOptions : null;
        if (CornerOptions != null && CornerOptions.ROUNDED_CORNER != null && opzione === CornerOptions.ROUNDED_CORNER) {
            return true;
        }
        var nome = String(opzione).toUpperCase();
        return nome.indexOf("ROUNDED_CORNER") >= 0 && nome.indexOf("INVERSE") < 0;
    },

    /// IST-641: gli angoli arrotondati della base, con il centro dell'arco e il raggio dell'arco interno
    /// della traccia: il raggio dell'angolo meno rientro (lo spessore che entra nella base piu' la distanza
    /// della regola). sx e sy dicono verso dove sta l'angolo: -1 sinistra/alto, +1 destra/basso. Un angolo
    /// non arrotondato, o con il raggio non maggiore del rientro, non c'e': li' basta il rettangolo interno.
    /// Raggio e geometricBounds sono nelle stesse unita' del documento.
    angoliTracciaBase(base, rientro) {
        var angoli = [];
        if (base == null || !base.isValid) {
            return angoli;
        }
        var bounds = base.geometricBounds; // [top, left, bottom, right]
        var voci = [
            { nome: "topLeft", sx: -1, sy: -1 },
            { nome: "topRight", sx: 1, sy: -1 },
            { nome: "bottomLeft", sx: -1, sy: 1 },
            { nome: "bottomRight", sx: 1, sy: 1 }
        ];
        for (var i = 0; i < voci.length; i++) {
            var voce = voci[i];
            var opzione, raggio;
            try {
                opzione = base[voce.nome + "CornerOption"];
                raggio = Number(base[voce.nome + "CornerRadius"]);
            } catch (e) {
                continue;
            }
            if (!this.eAngoloArrotondato(opzione) || !isFinite(raggio) || raggio - rientro <= 0) {
                continue;
            }
            angoli.push({
                sx: voce.sx,
                sy: voce.sy,
                cx: voce.sx < 0 ? bounds[1] + raggio : bounds[3] - raggio,
                cy: voce.sy < 0 ? bounds[0] + raggio : bounds[2] - raggio,
                raggio: raggio - rientro
            });
        }
        return angoli;
    },

    /// IST-641: lo spostamento [x, y] che porta dentro l'arco interno degli angoli arrotondati i bounds
    /// [top, left, bottom, right] degli elementi. Conta solo un angolo i cui due lati sono fra quelli da
    /// evitare (lati, come in spostamentoTracciaBase). Di ogni elemento si guarda il vertice rivolto
    /// verso l'angolo: e' in contatto se sta oltre il centro dell'arco su tutti e due gli assi e piu'
    /// lontano del raggio. Il gruppo si sposta verso l'interno della stessa misura sui due assi, del minimo
    /// che basta: la radice di (a-s)^2 + (b-s)^2 = r^2, oppure il minore fra a e b, quando prima il
    /// vertice esce dalla zona dell'arco (da li' bastano i lati).
    spostamentoAngoliTracciaBase(boundsElementi, angoli, lati) {
        var spostamento = [0, 0];
        if (boundsElementi.length == 0 || angoli.length == 0) {
            return spostamento;
        }
        for (var i = 0; i < angoli.length; i++) {
            var angolo = angoli[i];
            var latoX = lati.x[angolo.sx < 0 ? "inizio" : "fine"];
            var latoY = lati.y[angolo.sy < 0 ? "inizio" : "fine"];
            if (!latoX || !latoY) {
                continue;
            }
            var massimo = 0;
            for (var j = 0; j < boundsElementi.length; j++) {
                var b = boundsElementi[j];
                var vx = angolo.sx < 0 ? b[1] : b[3];
                var vy = angolo.sy < 0 ? b[0] : b[2];
                var a = (vx - angolo.cx) * angolo.sx;
                var c = (vy - angolo.cy) * angolo.sy;
                var r = angolo.raggio;
                if (a <= 0 || c <= 0 || a * a + c * c <= r * r) {
                    continue;
                }
                var s = Math.min(a, c);
                var discriminante = 2 * r * r - (a - c) * (a - c);
                if (discriminante >= 0) {
                    s = Math.min(s, ((a + c) - Math.sqrt(discriminante)) / 2);
                }
                massimo = Math.max(massimo, s);
            }
            spostamento[0] -= angolo.sx * massimo;
            spostamento[1] -= angolo.sy * massimo;
        }
        return spostamento;
    },

    /// TASK-15145953: prima di spostare il gruppo per la traccia (evitaTracciaAllineamento.stringiTesti),
    /// stringe le caselle di testo visibili e non ruotate fra gli elementi (o dentro i loro gruppi) che
    /// superano la traccia dal lato sinistro o destro, fra quelli da evitare. I lati delle ancore con
    /// elenco (lati.elenchi) si uniscono a quelli generali: stringere una casella che sporge non toglie
    /// niente, e lo spostamento che segue tratta poi i due blocchi ciascuno coi suoi lati.
    /// Una casella si stringe fino al limite (interno) solo se il suo testo, riga per riga, finisce gia'
    /// dentro il limite (bordoDelTesto): gli a capo non cambiano. stringiLatoFinoA la rimette com'era se
    /// andasse in overflow. Come il vecchio fix foto di Edro21, che stringeva la descrizione al box
    /// prima di rinunciare allo spostamento. Torna true se ha stretto almeno una casella.
    stringiTestiDentroLaTraccia(items, interno, lati) {
        var me = this;
        var elenchi = lati.elenchi || {};
        var evitaX = function (parte) {
            return (lati.x && lati.x[parte]) || (elenchi.x != null && elenchi.x.lati != null && elenchi.x.lati[parte]);
        };
        var latiOrizzontali = this.latiGriglia.filter(l => !l.verticale && evitaX(l.minimo ? "inizio" : "fine"));
        var stretta = false;
        items.forEach(function (item) {
            me.caselleDiTesto(item).forEach(function (casella) {
                casella = me.casellaVera(casella);
                if (me.casellaRuotata(casella)) {
                    return;
                }
                latiOrizzontali.forEach(function (lato) {
                    var limite = interno[lato.indice];
                    if (!me.fuoriDalLato(casella, limite, lato)) {
                        return;
                    }
                    var bordo = me.bordoDelTesto(casella, lato);
                    var testoDentro = bordo != null && !me.oltreIlLimite(bordo, limite, lato);
                    if (testoDentro && me.stringiLatoFinoA(casella, casella.geometricBounds, lato, limite)) {
                        stretta = true;
                    }
                });
            });
        });
        return stretta;
    },

    /// TASK-15145953: se una casella e' ruotata: su una casella ruotata geometricBounds e' il riquadro
    /// esterno, e riscriverlo ne cambia la forma. Nel dubbio si', cosi' non si tocca.
    casellaRuotata(casella) {
        try {
            var angolo = Number(casella.rotationAngle) || 0;
            var assoluto = Number(casella.absoluteRotationAngle) || 0;
            return Math.abs(angolo) > 0.01 || Math.abs(assoluto) > 0.01;
        } catch (e) {
            return true;
        }
    },

    /// I20-1054: i lati della traccia da evitare quando il gruppo non e' ancorato a un lato: tutti.
    latiTracciaBaseTutti() {
        return { x: { inizio: true, fine: true }, y: { inizio: true, fine: true } };
    },

    /// I20-1054: i lati della traccia che un gruppo evita, asse per asse, dalla sua ancora statica.
    /// L'ancora e' quella che applica followStaticAnchor: la prima senza elenco con le condizioni
    /// valide (verificaCondizioni riceve listSetCondizioni), e solo sugli assi che l'ancora che segue un
    /// altro gruppo non ha gia' allineato (riuscitiDaFollow). Ancorato in alto o a sinistra: solo il
    /// lato iniziale; in basso o a destra: solo quello finale; al centro, senza ancora o con l'asse
    /// seguito: tutti e due, come prima.
    ///
    /// TASK-c228b38b: le ancore con elenco di elementi spostano solo quelli, e la traccia li misura a
    /// parte: per asse, la prima ancora con elenco valida che ha quell'asse va in lati.elenchi come
    /// { etichette, lati }. fixCollisioneTracciaBase su quell'asse sposta da soli gli elementi
    /// dell'elenco e da soli gli altri. elenchi e' non enumerabile, perche' chi confronta i lati non
    /// lo veda: i lati vanno passati com'e', una copia lo perde.
    latiTracciaBase(staticAnchor, riuscitiDaFollow, verificaCondizioni) {
        var lati = this.latiTracciaBaseTutti();
        if (!staticAnchor || staticAnchor.length == 0) {
            return lati;
        }

        //Come in followStaticAnchor: senza lato vale l'inizio (left, top).
        function latoDaEvitare(asse) {
            switch (asse.allineaAlLato) {
                case 1:
                    return { inizio: false, fine: true };
                case 2:
                    return { inizio: true, fine: true };
                default:
                    return { inizio: true, fine: false };
            }
        }

        var elenchi = {};
        var ancora = null;
        var me = this;
        this.ancoreStaticheApplicabili(staticAnchor, verificaCondizioni).forEach(function (candidata) {
            var elenco = me.elencoDellAncora(candidata);
            if (elenco == null) {
                ancora = candidata;
                return;
            }
            ["x", "y"].forEach(function (asse) {
                var ancoraAsse = candidata[asse + "Anchor"];
                if (ancoraAsse && elenchi[asse] == null && !(riuscitiDaFollow && riuscitiDaFollow[asse])) {
                    elenchi[asse] = { etichette: elenco, lati: latoDaEvitare(ancoraAsse) };
                }
            });
        });
        if (Object.keys(elenchi).length > 0) {
            Object.defineProperty(lati, "elenchi", { value: elenchi, enumerable: false });
        }
        if (ancora == null) {
            return lati;
        }

        if (ancora.xAnchor && !(riuscitiDaFollow && riuscitiDaFollow.x)) {
            lati.x = latoDaEvitare(ancora.xAnchor);
        }
        if (ancora.yAnchor && !(riuscitiDaFollow && riuscitiDaFollow.y)) {
            lati.y = latoDaEvitare(ancora.yAnchor);
        }
        return lati;
    },

    /// I20-1054: lo spostamento [x, y] che tiene il gruppo dentro la traccia, guardando su ogni asse
    /// solo i lati indicati in lati. boundsElementi sono i bounds [top, left, bottom, right] degli
    /// elementi, interno lo spazio dentro la traccia nello stesso formato. Il gruppo si sposta tutto.
    spostamentoTracciaBase(boundsElementi, interno, lati) {
        var spostamento = [0, 0];
        if (boundsElementi.length == 0) {
            return spostamento;
        }

        //posizione nello spostamento, lati del box su quell'asse, indici dei due lati nei bounds
        var assi = [
            { posizione: 0, lati: lati.x, primo: 1, ultimo: 3 },
            { posizione: 1, lati: lati.y, primo: 0, ultimo: 2 }
        ];
        for (var a = 0; a < assi.length; a++) {
            var asse = assi[a];
            var inizio = Math.min.apply(null, boundsElementi.map(function (b) { return b[asse.primo]; }));
            var fine = Math.max.apply(null, boundsElementi.map(function (b) { return b[asse.ultimo]; }));

            if (asse.lati.inizio && inizio < interno[asse.primo]) {
                spostamento[asse.posizione] = interno[asse.primo] - inizio;
            }
            else if (asse.lati.fine && fine > interno[asse.ultimo]) {
                spostamento[asse.posizione] = interno[asse.ultimo] - fine;
            }
        }
        return spostamento;
    },

    /// TASK-f39e7d5e: sposta l'oggetto InDesign di un elemento del box di dx e dy (mm), senza
    /// cambiarne la misura; dx prima di dy, come move. Un oggetto con dei figli (un gruppo, un
    /// riquadro con un oggetto incollato dentro o con un'immagine, una casella di testo con oggetti
    /// ancorati) si sposta con move, che porta dietro tutto il contenuto: riscrivendo i
    /// geometricBounds di un gruppo, nel Plugin il contenuto incollato in una sua cornice restava
    /// indietro (Range_Punti_1 del BOX130 di Edro21). Un oggetto senza figli, o senza allPageItems
    /// come gli oggetti finti dei test, si sposta riscrivendo i geometricBounds, come prima.
    /// Se move non riesce si ripiega sui geometricBounds: un errore qui fermerebbe tutte le regole
    /// del box che restano (il catch e' quello di applicaAllineamentoCss).
    /// Le misure dell'elemento (bounds, textBounds) restano da aggiornare a chi chiama.
    spostaElemento(item, dx, dy) {
        if (dx == 0 && dy == 0) {
            return;
        }
        //allPageItems si legge una volta: in UXP ogni lettura e' una chiamata a InDesign.
        var figli = item.allPageItems;
        if (figli != null && figli.length > 0) {
            try {
                item.move(undefined, [dx, dy]);
                return;
            }
            catch (error) {
                console.error("Spostamento con move non riuscito per " + (item.label != "" ? Utility.parseLabel(item.label) : "senza etichetta") + ", si spostano i suoi bordi: " + error);
            }
        }
        var bounds = item.geometricBounds;
        item.geometricBounds = [bounds[0] + dy, bounds[1] + dx, bounds[2] + dy, bounds[3] + dx];
    },

    /// Dispone gli elementi di un gruppo: ordinamento per livello, direzione di lettura
    /// (colonne o righe, in un verso o nell'altro) e spaziatura fra uno e l'altro.
    /// I bounds in arrivo sono relativi al box e qui diventano assoluti.
    /// E' la funzione piu' grande del file.
    AllineamentoInternoGruppo(box, nomeGruppo, gruppoElementiOriginal, ordinamento, lettura, Spacing, mappaBoxOriginale, itemRef) {
        let me = this;
        //ordiniamo gli elementi in ordinamento per valore di Livello
        ordinamento.sort((a, b) => a.livello - b.livello);
        //IST-654: l'angolo della mappatura, che segue la base: non quello dell'ingombro attuale del box,
        //che cambia quando un elemento che sporgeva rientra in griglia.
        let angoloTopLeft = this.angoloDiRiferimento(box, mappaBoxOriginale); //y,x
        //i bounds in gruppoElementiOriginal sono relativi al box, creiamo quindi un gruppoElementi con bounds assoluti
        let gruppoElementi = gruppoElementiOriginal.map(el => {
            return {
                item: el.item,
                label: Utility.parseLabel(el.label),
                bounds: [
                    el.bounds[0] + angoloTopLeft[0],
                    el.bounds[1] + angoloTopLeft[1],
                    el.bounds[2] + angoloTopLeft[0],
                    el.bounds[3] + angoloTopLeft[1]
                ],
                eliminato: el.eliminato
            }
        });

        //per ogni livello controlliamo se le condizioni sono valide, se non lo sono rimuoviamo il livello dall'ordinamento
        for (var i = ordinamento.length - 1; i >= 0; i--) {
            var livelloDiOrdinamento = ordinamento[i];
            if (livelloDiOrdinamento.listSetCondizioni && livelloDiOrdinamento.listSetCondizioni.length > 0) {
                var condizioneValida = this.checkAllConditions(mappaBoxOriginale, itemRef, livelloDiOrdinamento.listSetCondizioni, box);
                if (!condizioneValida) {
                    //rimuoviamo il livello dall'ordinamento
                    ordinamento.splice(i, 1);
                }
            }
        }

        //ora possiamo procedere con l'allineamento
        //per ogni livello di ordinamento, recuperiamo gli elementi corrispondenti e li ordiniamo in base alla lettura
        let listGruppiAllineamentoBounds = [];

        for (var i = 0; i < ordinamento.length; i++) {
            var livelloDiOrdinamento = ordinamento[i];
            var elementiDaAllineare = [];
            var elementiEliminati = [];
            for (var j = 0; j < livelloDiOrdinamento.elementi.length; j++) {
                var labelElemento = livelloDiOrdinamento.elementi[j];
                var regex = this.makeRegexFromGroupName(labelElemento);
                var elementoTrovato = gruppoElementi.find(el => regex.test(Utility.parseLabel(el.label)) && !el.eliminato);
                if (elementoTrovato) {
                    elementiDaAllineare.push(elementoTrovato);
                }
                else {
                    var elementoEliminato = gruppoElementi.find(el => {
                        var regex = this.makeRegexFromGroupName(labelElemento);
                        return regex.test(Utility.parseLabel(el.label)) && el.eliminato;
                    });
                    if (elementoEliminato) {
                        elementiEliminati.push(elementoEliminato);
                    }
                }
            }

            switch (this.enumLetturaLivelli(lettura)) {
                case "righe_bottom_to_top":
                    //cerchiamo il bound[2] più basso tra gli elementiDaAllineare e eliminati
                    var maxBottomElementiDaAllineare = Math.max(...elementiDaAllineare.map(el => el.bounds[2]));
                    var maxBottomElementiEliminati = elementiEliminati.length > 0 ? Math.max(...elementiEliminati.map(el => el.bounds[2])) : null;
                    var max = maxBottomElementiEliminati && maxBottomElementiEliminati > maxBottomElementiDaAllineare ? maxBottomElementiEliminati : maxBottomElementiDaAllineare;
                    //calcoliamo senza allineare quale sarebbero i bounds dell'ipotetico gruppo post allineamento
                    var ipoticalBounds = [];
                    for (var k = 0; k < elementiDaAllineare.length; k++) {
                        var elemento = elementiDaAllineare[k];
                        var hElemento = elemento.bounds[2] - elemento.bounds[0];
                        ipoticalBounds.push([
                            max - hElemento,
                            elemento.item.geometricBounds[1],
                            max,
                            elemento.item.geometricBounds[3]
                        ]);
                    }

                    for (var k = 0; k < elementiEliminati.length; k++) {
                        var elemento = elementiEliminati[k];
                        var hElemento = elemento.bounds[2] - elemento.bounds[0];
                        ipoticalBounds.push([
                            max - hElemento,
                            elemento.bounds[1],
                            max,
                            elemento.bounds[3]
                        ]);
                    }

                    //ora calcoliamo quali sarebbero i bounds del gruppo
                    var gruppoBounds = [
                        Math.min(...ipoticalBounds.map(b => b[0])),
                        Math.min(...ipoticalBounds.map(b => b[1])),
                        Math.max(...ipoticalBounds.map(b => b[2])),
                        Math.max(...ipoticalBounds.map(b => b[3])),
                    ];

                    if(elementiDaAllineare.length > 0 || elementiEliminati.length > 0){
                        listGruppiAllineamentoBounds.push({
                            bounds: gruppoBounds,
                            elementi: elementiDaAllineare,
                            elementiEliminati : elementiEliminati,
                            elementiOrdinati: livelloDiOrdinamento.elementi,
                            livelloEliminato : elementiDaAllineare.length === 0 ? true : false,
                            InternalAnchor : this.enumInternalAnchor(livelloDiOrdinamento.internalAnchor),
                            InternalSpacing : livelloDiOrdinamento.spacing,
                            SpazioDalPrecedente : livelloDiOrdinamento.spazioDalPrecedente,
                            allineaATextBounds: livelloDiOrdinamento.allineaATextBounds
                        });
                    }


                    break;
                case "righe_top_to_bottom":
                    let maxTopElementiDaAllineare = Math.max(...elementiDaAllineare.map(el => el.bounds[0]));
                    let maxTopElementiEliminati = elementiEliminati.length > 0 ? Math.max(...elementiEliminati.map(el => el.bounds[0])) : null;
                    var max = maxTopElementiEliminati && maxTopElementiEliminati > maxTopElementiDaAllineare ? maxTopElementiEliminati : maxTopElementiDaAllineare;
                    //calcoliamo senza allineare quale sarebbero i bounds dell'ipotetico gruppo post allineamento
                    var ipoticalBounds = [];
                    for (var k = 0; k < elementiDaAllineare.length; k++) {
                        var elemento = elementiDaAllineare[k];
                        var hElemento = elemento.bounds[2] - elemento.bounds[0];
                        ipoticalBounds.push([
                            max,
                            elemento.item.geometricBounds[1],
                            max + hElemento,
                            elemento.item.geometricBounds[3]
                        ]);
                    }

                    for (var k = 0; k < elementiEliminati.length; k++) {
                        var elemento = elementiEliminati[k];
                        var hElemento = elemento.bounds[2] - elemento.bounds[0];
                        ipoticalBounds.push([
                            max,
                            elemento.bounds[1],
                            max + hElemento,
                            elemento.bounds[3]
                        ]);
                    }

                    //ora calcoliamo quali sarebbero i bounds del gruppo
                    var gruppoBounds = [
                        Math.min(...ipoticalBounds.map(b => b[0])),
                        Math.min(...ipoticalBounds.map(b => b[1])),
                        Math.max(...ipoticalBounds.map(b => b[2])),
                        Math.max(...ipoticalBounds.map(b => b[3])),
                    ];

                    if(elementiDaAllineare.length > 0 || elementiEliminati.length > 0){
                        listGruppiAllineamentoBounds.push({
                            bounds: gruppoBounds,
                            elementi: elementiDaAllineare,
                            elementiEliminati : elementiEliminati,
                            elementiOrdinati: livelloDiOrdinamento.elementi,
                            livelloEliminato : elementiDaAllineare.length === 0 ? true : false,
                            InternalAnchor : this.enumInternalAnchor(livelloDiOrdinamento.internalAnchor),
                            InternalSpacing : livelloDiOrdinamento.spacing,
                            SpazioDalPrecedente : livelloDiOrdinamento.spazioDalPrecedente,
                            allineaATextBounds: livelloDiOrdinamento.allineaATextBounds
                        });
                    }
                    break;
                case "colonne_left_to_right":
                    let maxLeftElementiDaAllineare = Math.max(...elementiDaAllineare.map(el => el.bounds[1]));
                    let maxLeftElementiEliminati = elementiEliminati.length > 0 ? Math.max(...elementiEliminati.map(el => el.bounds[1])) : null;
                    var max = maxLeftElementiEliminati && maxLeftElementiEliminati > maxLeftElementiDaAllineare ? maxLeftElementiEliminati : maxLeftElementiDaAllineare;
                    //calcoliamo senza allineare quale sarebbero i bounds dell'ipotetico gruppo post allineamento
                    var ipoticalBounds = [];
                    for (var k = 0; k < elementiDaAllineare.length; k++) {
                        var elemento = elementiDaAllineare[k];
                        var wElemento = elemento.bounds[3] - elemento.bounds[1];
                        ipoticalBounds.push([
                            elemento.item.geometricBounds[0],
                            max,
                            elemento.item.geometricBounds[2],
                            max + wElemento
                        ]);
                    }

                    for (var k = 0; k < elementiEliminati.length; k++) {
                        var elemento = elementiEliminati[k];
                        var wElemento = elemento.bounds[3] - elemento.bounds[1];
                        ipoticalBounds.push([
                            elemento.bounds[0],
                            max,
                            elemento.bounds[2],
                            max + wElemento
                        ]);
                    }

                    //ora calcoliamo quali sarebbero i bounds del gruppo
                    var gruppoBounds = [
                        Math.min(...ipoticalBounds.map(b => b[0])),
                        Math.min(...ipoticalBounds.map(b => b[1])),
                        Math.max(...ipoticalBounds.map(b => b[2])),
                        Math.max(...ipoticalBounds.map(b => b[3])),
                    ];

                    if (elementiDaAllineare.length > 0 || elementiEliminati.length > 0) {
                        listGruppiAllineamentoBounds.push({
                            bounds: gruppoBounds,
                            elementi: elementiDaAllineare,
                            elementiEliminati : elementiEliminati,
                            elementiOrdinati: livelloDiOrdinamento.elementi,
                            livelloEliminato : elementiDaAllineare.length === 0 ? true : false,
                            InternalAnchor : this.enumInternalAnchor(livelloDiOrdinamento.internalAnchor),
                            InternalSpacing : livelloDiOrdinamento.spacing,
                            SpazioDalPrecedente : livelloDiOrdinamento.spazioDalPrecedente,
                            allineaATextBounds: livelloDiOrdinamento.allineaATextBounds
                        });
                    }
                    break;
                case "colonne_right_to_left":
                    let maxRightElementiDaAllineare = Math.max(...elementiDaAllineare.map(el => el.bounds[3]));
                    let maxRightElementiEliminati = elementiEliminati.length > 0 ? Math.max(...elementiEliminati.map(el => el.bounds[3])) : null;
                    var max = maxRightElementiEliminati && maxRightElementiEliminati > maxRightElementiDaAllineare ? maxRightElementiEliminati : maxRightElementiDaAllineare;
                    //calcoliamo senza allineare quale sarebbero i bounds dell'ipotetico gruppo post allineamento
                    var ipoticalBounds = [];
                    for (var k = 0; k < elementiDaAllineare.length; k++) {
                        var elemento = elementiDaAllineare[k];
                        var wElemento = elemento.bounds[3] - elemento.bounds[1];
                        ipoticalBounds.push([
                            elemento.item.geometricBounds[0],
                            max - wElemento,
                            elemento.item.geometricBounds[2],
                            max
                        ]);
                    }

                    for (var k = 0; k < elementiEliminati.length; k++) {
                        var elemento = elementiEliminati[k];
                        var wElemento = elemento.bounds[3] - elemento.bounds[1];
                        ipoticalBounds.push([
                            elemento.bounds[0],
                            max - wElemento,
                            elemento.bounds[2],
                            max
                        ]);
                    }

                    //ora calcoliamo quali sarebbero i bounds del gruppo
                    var gruppoBounds = [
                        Math.min(...ipoticalBounds.map(b => b[0])),
                        Math.min(...ipoticalBounds.map(b => b[1])),
                        Math.max(...ipoticalBounds.map(b => b[2])),
                        Math.max(...ipoticalBounds.map(b => b[3])),
                    ];

                    if (elementiDaAllineare.length > 0 || elementiEliminati.length > 0) {
                        listGruppiAllineamentoBounds.push({
                            bounds: gruppoBounds,
                            elementi: elementiDaAllineare,
                            elementiEliminati : elementiEliminati,
                            elementiOrdinati: livelloDiOrdinamento.elementi,
                            livelloEliminato : elementiDaAllineare.length === 0 ? true : false,
                            InternalAnchor : this.enumInternalAnchor(livelloDiOrdinamento.internalAnchor),
                            InternalSpacing : livelloDiOrdinamento.spacing,
                            SpazioDalPrecedente : livelloDiOrdinamento.spazioDalPrecedente,
                            allineaATextBounds: livelloDiOrdinamento.allineaATextBounds
                        });
                    }
                    break;
                default:
                    //cerchiamo il bound[2] più basso tra gli elementiDaAllineare e eliminati
                    var maxBottomElementiDaAllineare = Math.max(...elementiDaAllineare.map(el => el.bounds[2]));
                    var maxBottomElementiEliminati = elementiEliminati.length > 0 ? Math.max(...elementiEliminati.map(el => el.bounds[2])) : null;
                    var max = maxBottomElementiEliminati && maxBottomElementiEliminati > maxBottomElementiDaAllineare ? maxBottomElementiEliminati : maxBottomElementiDaAllineare;
                    //calcoliamo senza allineare quale sarebbero i bounds dell'ipotetico gruppo post allineamento
                    var ipoticalBounds = [];
                    for (var k = 0; k < elementiDaAllineare.length; k++) {
                        var elemento = elementiDaAllineare[k];
                        var hElemento = elemento.bounds[2] - elemento.bounds[0];
                        ipoticalBounds.push([
                            max - hElemento,
                            elemento.item.geometricBounds[1],
                            max,
                            elemento.item.geometricBounds[3]
                        ]);
                    }

                    for (var k = 0; k < elementiEliminati.length; k++) {
                        var elemento = elementiEliminati[k];
                        var hElemento = elemento.bounds[2] - elemento.bounds[0];
                        ipoticalBounds.push([
                            max - hElemento,
                            elemento.bounds[1],
                            max,
                            elemento.bounds[3]
                        ]);
                    }

                    //ora calcoliamo quali sarebbero i bounds del gruppo
                    var gruppoBounds = [
                        Math.min(...ipoticalBounds.map(b => b[0])),
                        Math.min(...ipoticalBounds.map(b => b[1])),
                        Math.max(...ipoticalBounds.map(b => b[2])),
                        Math.max(...ipoticalBounds.map(b => b[3])),
                    ];

                    if (elementiDaAllineare.length > 0 || elementiEliminati.length > 0) {
                        listGruppiAllineamentoBounds.push({
                            bounds: gruppoBounds,
                            elementi: elementiDaAllineare,
                            elementiEliminati: elementiEliminati,
                            elementiOrdinati: livelloDiOrdinamento.elementi,
                            livelloEliminato: elementiDaAllineare.length === 0 ? true : false,
                            InternalAnchor: this.enumInternalAnchor(livelloDiOrdinamento.internalAnchor),
                            InternalSpacing: livelloDiOrdinamento.InternalSpacing,
                            SpazioDalPrecedente: livelloDiOrdinamento.spazioDalPrecedente,
                            allineaATextBounds: livelloDiOrdinamento.allineaATextBounds
                        });
                    }

                    break;
            }
        }


        var spostamentoLivelloPrecedente = [0,0]; //y,x
        for (var g = 0; g < listGruppiAllineamentoBounds.length; g++) {
            var gruppo = listGruppiAllineamentoBounds[g];
            var boundsGruppoDaSostituire = gruppo.bounds;
            //controlliamo il livello precedente per vedere se era stato eliminato
            var livelloPrecedenteEliminato = g > 0 ? listGruppiAllineamentoBounds[g - 1].livelloEliminato : false;
            //se è stato eliminato scendiamo di un livello alla volta per trovare l'ultimo livello contiguo ad essere eliminato
            if (livelloPrecedenteEliminato) {
                var indiceLivelloContiguoEliminato = g - 1;
                while (indiceLivelloContiguoEliminato > 0 && listGruppiAllineamentoBounds[indiceLivelloContiguoEliminato].livelloEliminato) {
                    indiceLivelloContiguoEliminato--;
                }
                if(!listGruppiAllineamentoBounds[indiceLivelloContiguoEliminato].livelloEliminato){
                    indiceLivelloContiguoEliminato++;
                }
                //ora indiceLivelloContiguoEliminato è l'indice dell'ultimo livello non eliminato prima di una serie di livelli eliminati
                boundsGruppoDaSostituire = listGruppiAllineamentoBounds[indiceLivelloContiguoEliminato].bounds;
            }

            //C'è DA ALLINEARE I LIVELLI TRA DI LORO, NON SOLO CON LO SPACING COME è STATO FATTO

            //ora allineiamo gli elementi del gruppo al gruppo da sostiuire basandoci sulla lettura, ad esempio se la lettura è righe_bottom_to_top allineiamo il bound[2] di ogni elemento al bound[2] del gruppo da sostituire e il bound[0] di ogni elemento al bound[2] - hElemento
            var spostamentoMinore = [null,null]; //y,x
            for (var e = 0; e < gruppo.elementi.length; e++) {
                var elemento = gruppo.elementi[e];
                var hElemento = elemento.bounds[2] - elemento.bounds[0];
                var wElemento = elemento.bounds[3] - elemento.bounds[1];
                var spostamento = [0, 0]; // [spostamentoY, spostamentoX]

                switch (this.enumLetturaLivelli(lettura)) {
                    case "righe_bottom_to_top":
                        spostamento[0] = boundsGruppoDaSostituire[0] /*- hElemento*/ - elemento.item.geometricBounds[0];
                        me.spostaElemento(elemento.item, 0, spostamento[0] + spostamentoLivelloPrecedente[0]);
                        break;
                    case "righe_top_to_bottom":
                        spostamento[0] = boundsGruppoDaSostituire[2] - elemento.item.geometricBounds[2];
                        me.spostaElemento(elemento.item, 0, spostamento[0] + spostamentoLivelloPrecedente[0]);
                        break;
                    case "colonne_left_to_right":
                        spostamento[1] = boundsGruppoDaSostituire[1] /*- wElemento*/ - elemento.item.geometricBounds[1];
                        me.spostaElemento(elemento.item, spostamento[1] + spostamentoLivelloPrecedente[1], 0);
                        break;
                    case "colonne_right_to_left":
                        spostamento[1] = boundsGruppoDaSostituire[3] - elemento.item.geometricBounds[3];
                        me.spostaElemento(elemento.item, spostamento[1] + spostamentoLivelloPrecedente[1], 0);
                        break;
                    default:
                        spostamento[0] = boundsGruppoDaSostituire[2] - hElemento - elemento.item.geometricBounds[0];
                        me.spostaElemento(elemento.item, 0, spostamento[0] + spostamentoLivelloPrecedente[0]);
                        break;
                }

                if(spostamentoMinore[0] == null || Math.abs(spostamento[0]) < Math.abs(spostamentoMinore[0])){
                    spostamentoMinore[0] = spostamento[0];
                }
                if(spostamentoMinore[1] == null || Math.abs(spostamento[1]) < Math.abs(spostamentoMinore[1])){
                    spostamentoMinore[1] = spostamento[1];
                }

                console.log(`Elemento ${Utility.parseLabel(elemento.label)} spostato di Y: ${spostamento[0]}, X: ${spostamento[1]}`);
            }

            spostamentoLivelloPrecedente = spostamentoMinore;

            //ricalcoliamo i bounds del gruppo usando solo gli elementi non eliminati, se il livello è eliminato per ora si salta poichè poi elimineremo tale livello dalla lista
            if (!gruppo.livelloEliminato) {
                let nuovoGruppoBounds = [
                    Math.min(...gruppo.elementi.map(el => el.item.geometricBounds[0])),
                    Math.min(...gruppo.elementi.map(el => el.item.geometricBounds[1])),
                    Math.max(...gruppo.elementi.map(el => el.item.geometricBounds[2])),
                    Math.max(...gruppo.elementi.map(el => el.item.geometricBounds[3])),
                ];

                gruppo.bounds = nuovoGruppoBounds;
            }
            
        }

        //un primo allineamento alla base di ogni livello è stato fatto, ora se togliamo dalla lista i livelli eliminati
        listGruppiAllineamentoBounds = listGruppiAllineamentoBounds.filter(g => !g.livelloEliminato);
        
        //ora applichiamo lo Spacing tra i gruppi se c'è
        //TASK-33f53eb5: un livello puo' dichiarare il suo spazio dal livello presente subito prima
        //(spazioDalPrecedente, mm, anche negativo per sovrapporsi): vale al posto di quello unico. Un
        //livello eliminato e' gia' fuori dalla lista, quindi il suo spazio non si applica.
        if ((Spacing != null || listGruppiAllineamentoBounds.some(l => this.spazioFraLivelli(l.SpazioDalPrecedente, null) != null)) && listGruppiAllineamentoBounds.length > 1) {
            const spazioUnico = Spacing;
            for (var g = 1; g < listGruppiAllineamentoBounds.length; g++) {
                var gruppo = listGruppiAllineamentoBounds[g];
                var gruppoPrecedente = listGruppiAllineamentoBounds[g - 1];
                //Lo spazio di questo livello: i casi qui sotto lo leggono in Spacing.
                Spacing = this.spazioFraLivelli(gruppo.SpazioDalPrecedente, spazioUnico);
                if (Spacing == null) {
                    //senza spazio unico e senza il suo: il livello resta dove l'ha messo l'impilamento
                    continue;
                }
                switch (this.enumLetturaLivelli(lettura)) {
                    case "righe_top_to_bottom":
                        //spostiamo il gruppo corrente in modo che il suo bound[2] sia uguale al bound[0] del gruppo precedente - Spacing
                        var spostamento = (gruppoPrecedente.bounds[0] - Spacing) - gruppo.bounds[2];
                        for (var e = 0; e < gruppo.elementi.length; e++) {
                            var elemento = gruppo.elementi[e];
                            me.spostaElemento(elemento.item, 0, spostamento);
                        }

                        //aggiorniamo la posizione del gruppo
                        gruppo.bounds = [
                            gruppo.bounds[0] + spostamento,
                            gruppo.bounds[1],
                            gruppo.bounds[2] + spostamento,
                            gruppo.bounds[3]
                        ];
                        break;
                    case "righe_bottom_to_top":
                        //spostiamo il gruppo corrente in modo che il suo bound[0] sia uguale al bound[2] del gruppo precedente + Spacing
                        var spostamento = (gruppoPrecedente.bounds[2] + Spacing) - gruppo.bounds[0];
                        for (var e = 0; e < gruppo.elementi.length; e++) {
                            var elemento = gruppo.elementi[e];
                            me.spostaElemento(elemento.item, 0, spostamento);
                        }

                        //aggiorniamo la posizione del gruppo
                        gruppo.bounds = [
                            gruppo.bounds[0] + spostamento,
                            gruppo.bounds[1],
                            gruppo.bounds[2] + spostamento,
                            gruppo.bounds[3]
                        ];
                        break;
                    case "colonne_right_to_left":
                        //spostiamo il gruppo corrente in modo che il suo bound[3] sia uguale al bound[1] del gruppo precedente - Spacing
                        var spostamento = (gruppoPrecedente.bounds[1] - Spacing) - gruppo.bounds[3];
                        for (var e = 0; e < gruppo.elementi.length; e++) {
                            var elemento = gruppo.elementi[e];
                            me.spostaElemento(elemento.item, spostamento, 0);
                        }

                        //aggiorniamo la posizione del gruppo
                        gruppo.bounds = [
                            gruppo.bounds[0],
                            gruppo.bounds[1] + spostamento,
                            gruppo.bounds[2],
                            gruppo.bounds[3] + spostamento
                        ];
                        break;
                    case "colonne_left_to_right":
                        //spostiamo il gruppo corrente in modo che il suo bound[1] sia uguale al bound[3] del gruppo precedente + Spacing
                        var spostamento = (gruppoPrecedente.bounds[3] + Spacing) - gruppo.bounds[1];
                        for (var e = 0; e < gruppo.elementi.length; e++) {
                            var elemento = gruppo.elementi[e];
                            me.spostaElemento(elemento.item, spostamento, 0);
                        }

                        //aggiorniamo la posizione del gruppo
                        gruppo.bounds = [
                            gruppo.bounds[0],
                            gruppo.bounds[1] + spostamento,
                            gruppo.bounds[2],
                            gruppo.bounds[3] + spostamento
                        ];
                        break;
                    default:
                        //spostiamo il gruppo corrente in modo che il suo bound[2] sia uguale al bound[0] del gruppo precedente - Spacing
                        var spostamento = (gruppoPrecedente.bounds[0] - Spacing) - gruppo.bounds[2];
                        for (var e = 0; e < gruppo.elementi.length; e++) {
                            var elemento = gruppo.elementi[e];
                            me.spostaElemento(elemento.item, 0, spostamento);
                        }

                        //aggiorniamo la posizione del gruppo
                        gruppo.bounds = [
                            gruppo.bounds[0] + spostamento,
                            gruppo.bounds[1],
                            gruppo.bounds[2] + spostamento,
                            gruppo.bounds[3]
                        ];
                        break;
                }
            }
        }

        //ora iniziamo l'ordinamento interno per ogni livello
        for (var g = 0; g < listGruppiAllineamentoBounds.length; g++) {
            var gruppo = listGruppiAllineamentoBounds[g];
            var InternalAnchor = gruppo.InternalAnchor;
            var InternalSpacing = gruppo.InternalSpacing;

            if(!InternalAnchor || gruppo.elementi.length < 2){
                //il livello non vuole essere ordinato internamente
                continue;
            }

            //se il gruppo ha allineaATextBounds allora dobbiamo ricalcolare i bounds dei singoli elementi
            //se sono textframe i bounds X diventano quelli dell'horizontalOffset (minore per [1] e maggiore per [3])
            //a questo punto usiamo i nuovi bounds calcolati senza però sostituire i bounds originali dell'elemento
            if(gruppo.allineaATextBounds){
                for(var e=0; e<gruppo.elementi.length; e++){
                    var elemento = gruppo.elementi[e];
                    if(elemento.item.constructorName == "TextFrame"){
                        var lines = elemento.item.lines.everyItem().getElements();
                        if(lines.length > 0){
                            var estremi = this.estremiDelleRighe(lines);

                            //TASK-da0df38c: il margine come appare sulla pagina, come in getRealBounds
                            //(anche con insetSpacing di un numero solo, che qui dava NaN).
                            var inset = this.insetOrizzontaliSullaPagina(elemento.item);

                            elemento.textBounds = elemento.bounds.slice(); //copiamo i bounds originali
                            elemento.textBounds[1] = estremi.sinistro - inset.sinistro;
                            elemento.textBounds[3] = estremi.destro + inset.destro;
                        }
                    }
                }
            }

            //ordiniamo gli elementi del gruppo in base all'InternalAnchor usando il primo elemento come elemento fisso di riferimento
            var elementoRiferimento = gruppo.elementi[0];

            for (var e = 1; e < gruppo.elementi.length; e++) {
                var elemento = gruppo.elementi[e];

                if(elemento.eliminato){
                    continue;
                }

                //cerchiamo di trovare l'elemento precedente non eliminato, per spostarci fino a distanza di spancing da esso
                //se non c'è usiamo l'elemento di riferimento ma invece che spostarci a distanza di spacing ci spostiamo fino a far combaciare il bound corrispondente (es. bound[3] per right, bound[1] per left, bound[0] per top, bound[2] per bottom)
                var elementoPrecedente = null;
                for(var k = e - 1; k >= 0; k--){
                    if(!gruppo.elementi[k].eliminato){
                        elementoPrecedente = gruppo.elementi[k];
                        break;
                    }
                }

                var boundsToUse = null;
                if(elementoPrecedente){
                    boundsToUse = elementoPrecedente.textBounds ? elementoPrecedente.textBounds : elementoPrecedente.bounds;
                }

                switch (InternalAnchor.toLowerCase()) {
                    case "left":
                        //left indica che si va da sinistra verso destra
                        if(boundsToUse){
                            var spostamento = (boundsToUse[3] + InternalSpacing) - elemento.item.geometricBounds[1];
                            me.spostaElemento(elemento.item, spostamento, 0);

                            if (gruppo.allineaATextBounds) {
                                elemento.textBounds = [
                                    elemento.textBounds[0],
                                    elemento.textBounds[1] + spostamento,
                                    elemento.textBounds[2],
                                    elemento.textBounds[3] + spostamento
                                ];
                            }
                        }
                        else{
                            //non c'è un elemento precedente non eliminato, usiamo l'elemento di riferimento
                            var spostamento = elementoRiferimento.item.geometricBounds[1] - elemento.item.geometricBounds[1];
                            me.spostaElemento(elemento.item, spostamento, 0);
                            if (gruppo.allineaATextBounds) {
                                elemento.textBounds = [
                                    elemento.textBounds[0],
                                    elemento.textBounds[1] + spostamento,
                                    elemento.textBounds[2],
                                    elemento.textBounds[3] + spostamento
                                ];
                            }
                        }
                        break;
                    case "right":
                        //right indica che si va da destra verso sinistra
                        if(boundsToUse){
                            var spostamento = (boundsToUse[1] - InternalSpacing) - elemento.item.geometricBounds[3];
                            me.spostaElemento(elemento.item, spostamento, 0);
                            if (gruppo.allineaATextBounds) {
                                elemento.textBounds = [
                                    elemento.textBounds[0],
                                    elemento.textBounds[1] + spostamento,
                                    elemento.textBounds[2],
                                    elemento.textBounds[3] + spostamento
                                ];
                            }
                        }
                        else{
                            //non c'è un elemento precedente non eliminato, usiamo l'elemento di riferimento
                            var spostamento = (elementoRiferimento.item.geometricBounds[3] - InternalSpacing) - elemento.item.geometricBounds[3];
                            me.spostaElemento(elemento.item, spostamento, 0);
                            if (gruppo.allineaATextBounds) {
                                elemento.textBounds = [
                                    elemento.textBounds[0],
                                    elemento.textBounds[1] + spostamento,
                                    elemento.textBounds[2],
                                    elemento.textBounds[3] + spostamento
                                ];
                            }
                        }

                        break;
                    case "top":
                        //top indica che si va dall'alto verso il basso
                        if(boundsToUse){
                            var spostamento = (boundsToUse[2] + InternalSpacing) - elemento.item.geometricBounds[0];
                            me.spostaElemento(elemento.item, 0, spostamento);
                            if (gruppo.allineaATextBounds) {
                                elemento.textBounds = [
                                    elemento.textBounds[0] + spostamento,
                                    elemento.textBounds[1],
                                    elemento.textBounds[2] + spostamento,
                                    elemento.textBounds[3] 
                                ];
                            }
                        }
                        else{
                            //non c'è un elemento precedente non eliminato, usiamo l'elemento di riferimento
                            var spostamento = elementoRiferimento.item.geometricBounds[0] - elemento.item.geometricBounds[0];
                            me.spostaElemento(elemento.item, 0, spostamento);
                            if (gruppo.allineaATextBounds) {
                                elemento.textBounds = [
                                    elemento.textBounds[0] + spostamento,
                                    elemento.textBounds[1],
                                    elemento.textBounds[2] + spostamento,
                                    elemento.textBounds[3]
                                ];
                            }
                        }
                        break;
                    case "bottom":
                        //bottom indica che si va dal basso verso l'alto
                        if(boundsToUse){
                            var spostamento = (boundsToUse[0] - InternalSpacing) - elemento.item.geometricBounds[2];
                            me.spostaElemento(elemento.item, 0, spostamento);
                            if (gruppo.allineaATextBounds) {
                                elemento.textBounds = [
                                    elemento.textBounds[0] + spostamento,
                                    elemento.textBounds[1],
                                    elemento.textBounds[2] + spostamento,
                                    elemento.textBounds[3]
                                ];
                            }
                        }
                        else{
                            //non c'è un elemento precedente non eliminato, usiamo l'elemento di riferimento
                            var spostamento = (elementoRiferimento.item.geometricBounds[2] - InternalSpacing) - elemento.item.geometricBounds[2];
                            me.spostaElemento(elemento.item, 0, spostamento);
                            if (gruppo.allineaATextBounds) {
                                elemento.textBounds = [
                                    elemento.textBounds[0] + spostamento,
                                    elemento.textBounds[1],
                                    elemento.textBounds[2] + spostamento,
                                    elemento.textBounds[3]
                                ];
                            }
                        }
                        break;
                    default:
                        //left indica che si va da sinistra verso destra
                        if(boundsToUse){
                            var spostamento = (boundsToUse[3] + InternalSpacing) - elemento.item.geometricBounds[1];
                            me.spostaElemento(elemento.item, spostamento, 0);
                            if (gruppo.allineaATextBounds) {
                                elemento.textBounds = [
                                    elemento.textBounds[0],
                                    elemento.textBounds[1] + spostamento,
                                    elemento.textBounds[2],
                                    elemento.textBounds[3] + spostamento
                                ];
                            }
                        }
                        else {
                            //non c'è un elemento precedente non eliminato, usiamo l'elemento di riferimento
                            var spostamento = elementoRiferimento.item.geometricBounds[1] - elemento.item.geometricBounds[1];
                            me.spostaElemento(elemento.item, spostamento, 0);

                            if (gruppo.allineaATextBounds) {
                                elemento.textBounds = [
                                    elemento.textBounds[0],
                                    elemento.textBounds[1] + spostamento,
                                    elemento.textBounds[2],
                                    elemento.textBounds[3] + spostamento
                                ];
                            }

                        }
                        break;
                }
            }
        }

        return listGruppiAllineamentoBounds

    },

    /// I20-1113: il gruppo di una regola con bloccoUnico, nella forma che restituisce
    /// AllineamentoInternoGruppo: un livello solo con tutti gli elementi presenti e non eliminati,
    /// nelle posizioni in cui si trovano, e il loro ingombro. Niente ricomposizione per livelli:
    /// ancore e agganci spostano ogni elemento del livello della stessa quantita', quindi la
    /// disposizione che hanno dato le regole precedenti (la colonna dei prezzi di un box, per
    /// esempio) resta com'e'. Un elemento preso da piu' etichette conta una volta. Senza elementi,
    /// nessun livello: la regola non sposta niente, come un gruppo a livelli vuoto.
    gruppoInBlocco(gruppoElementi) {
        var elementi = [];
        var visti = [];
        for (var i = 0; i < (gruppoElementi || []).length; i++) {
            var el = gruppoElementi[i];
            if (el == null || el.eliminato || el.item == null || visti.indexOf(el.item) >= 0) {
                continue;
            }
            visti.push(el.item);
            var b = el.item.geometricBounds;
            elementi.push({
                item: el.item,
                label: Utility.parseLabel(el.label),
                bounds: [b[0], b[1], b[2], b[3]],
                eliminato: false
            });
        }

        if (elementi.length === 0) {
            return [];
        }

        return [{
            bounds: [
                Math.min(...elementi.map(e => e.bounds[0])),
                Math.min(...elementi.map(e => e.bounds[1])),
                Math.max(...elementi.map(e => e.bounds[2])),
                Math.max(...elementi.map(e => e.bounds[3]))
            ],
            elementi: elementi,
            elementiEliminati: [],
            elementiOrdinati: [],
            livelloEliminato: false,
            InternalAnchor: this.enumInternalAnchor(0),
            InternalSpacing: 0,
            allineaATextBounds: false
        }];
    },

    /// Se una regola si applica a questo box: elementi che devono esserci, elementi che non
    /// devono esserci, contatti fra etichette e le altre condizioni descritte qui sotto.
    checkCondition(mappaBoxOriginale, itemRef, condizione, box) {
        try{
            //la condizione ha questa struttura
            /*
            {
                "elementiDaTrovare": List<string>, //la condizione diventa false se anche solo uno di questi elementi non viene trovato
                "elementiDaNonTrovare": List<string>, //la condizione diventa false se anche solo uno di questi elementi viene trovato
                "touchCondition": [{
                    "etichetteToccanti": List<string>, //se almeno una di queste etichette
                    "etichetteToccate": List<string>, //tocca almeno una di queste etichette
                    "trueOnContact": bool //se true la condizione diventa false se non c'è contatto, se false la condizione diventa false se c'è contatto
                    "useTextBounds": bool //se true usa i textBounds invece dei bounds normali per verificare il contatto
                }],
                "kitCondition":[{
                    "canaliValidi": List<string>, //se la lista contiene almeno un elemento dobbiamo controllare che ficoProcess.getCanaleLavorazioneCorrente().codice sia uno di questi
                    "areeValide": List<string>, //se la lista contiene almeno un elemento dobbiamo controllare che ficoProcess.getAreaLavorazioneCorrente().codice sia uno di questi
                    "kitTipoLavorazioniValide": List<int>, //se la lista contiene almeno un elemento dobbiamo controllare che ficoProcess.getTipoLavorazioneCorrente() sia uno di questi
                    "kitFormatiValidi": List<string>, //se la lista contiene almeno un elemento dobbiamo controllare che ficoProcess.getFormatoLavorazioneCorrente().codice sia uno di questi
                }],
                "boxCondition":[{
                    "boxValidi": List<string>, //se la lista contiene almeno un elemento dobbiamo controllare che il box corrente sia uno di questi
                    "boxInvalidi": List<string>, //se la lista contiene almeno un elemento dobbiamo controllare che il box corrente non sia uno di questi
                }],
                "refCondition":[{ //I20-1026
                    "campo": string, //un campo della ref, per esempio "Descrizioni.Descrizione1"
                    "contiene": string //il testo che deve contenere, senza distinguere maiuscole e minuscole
                }],
                "formaBoxCondition":[{ //I20-1026
                    "forme": List<string>, //"largo", "alto", "standard"
                    "rapporto": double //opzionale, 1.6 se manca
                }],
                "etichetteImpaginazioneDaTrovare": List<string>, //TASK-85ee9339: etichette di impaginazione tutte accese (con l'asterisco)
                "etichetteImpaginazioneDaNonTrovare": List<string>, //TASK-85ee9339: etichette di impaginazione tutte spente
                "etichetteReferenzaDaTrovare": List<string>, //TASK-85ee9339: etichette della ref tutte presenti (nome esatto, senza maiuscole)
                "etichetteReferenzaDaNonTrovare": List<string> //TASK-85ee9339: etichette della ref tutte assenti; senza ref la parte e' falsa

            }
            */
           if(!condizione){
               //se non c'è condizione la consideriamo sempre vera
               return true;
           }

            //TASK-8f2542b7: se una voce della mappa conta come presente. Non eliminata; con [visibile] anche
            //valida e visibile (la visibilita' dell'elemento, non dei gruppi che lo contengono). Senza
            //[visibile] un elemento nascosto conta come presente, come sempre. Qui e non in un metodo: i
            //motori parziali dei test copiano checkCondition con i soli metodi che usa da sempre.
            var presente = function (voce, soloVisibili) {
                if (voce == null || voce.eliminato) {
                    return false;
                }
                return !soloVisibili || (voce.item != null && voce.item.isValid !== false && voce.item.visible !== false);
            };

            //Avendo la mappa dobbiamo controllare se la condizione è rispettata o no
            //Controlliamo prima gli elementiDaTrovare
            if (condizione.elementiDaTrovare && condizione.elementiDaTrovare.length > 0) {
                for (var i = 0; i < condizione.elementiDaTrovare.length; i++) {
                    var specDaTrovare = this.parseGroupSpec(condizione.elementiDaTrovare[i]);
                    var regex = this.makeRegexFromGroupName(specDaTrovare.name);
                    var elementoTrovato = Object.keys(mappaBoxOriginale).some(key =>
                        regex.test(key) && presente(mappaBoxOriginale[key], specDaTrovare.soloVisibili));
                    if (!elementoTrovato) {
                        //non è stato trovato un elemento che doveva essere trovato, la condizione è falsa
                        return false;
                    }
                }
            }

            //Controlliamo poi gli elementiDaNonTrovare
            if (condizione.elementiDaNonTrovare && condizione.elementiDaNonTrovare.length > 0) {
                for (var i = 0; i < condizione.elementiDaNonTrovare.length; i++) {
                    var labelSpec = condizione.elementiDaNonTrovare[i];
                    var parsed = this.parseGroupSpec(labelSpec);
                    var regex = this.makeRegexFromGroupName(parsed.name);

                    var keys = Object.keys(mappaBoxOriginale);

                    // esiste almeno un match, anche eliminato?
                    var esisteNelMap = keys.some(key => regex.test(key));

                    // esiste un match NON eliminato (con [visibile]: anche visibile)?
                    var trovatoNonEliminato = keys.some(key =>
                        regex.test(key) && presente(mappaBoxOriginale[key], parsed.soloVisibili)
                    );

                    // regola base: se trovo un elemento non eliminato che non doveva esserci => false
                    if (trovatoNonEliminato) {
                        return false;
                    }

                    // regola aggiuntiva [exist]:
                    // se doveva comunque esistere ma non esiste proprio nemmeno tra eliminati => false
                    if (parsed.mustExist && !esisteNelMap) {
                        return false;
                    }
                }
            }

            //Controlliamo infine le touchCondition
            if (condizione.touchCondition && condizione.touchCondition.length > 0) {
                for (var i = 0; i < condizione.touchCondition.length; i++) {
                    var touchCond = condizione.touchCondition[i];
                    if (touchCond.etichetteToccanti && touchCond.etichetteToccanti.length > 0 && touchCond.etichetteToccate && touchCond.etichetteToccate.length > 0) {
                        //dobbiamo controllare se almeno una delle etichette toccanti tocca almeno una delle etichette toccate
                        var tocca = false;
                        for (var j = 0; j < touchCond.etichetteToccanti.length; j++) {
                            var labelToccante = touchCond.etichetteToccanti[j];
                            var regex = this.makeRegexFromGroupName(labelToccante);
                            //non possiamo usare il find ma dobbiamo applicare la regex
                            var elementoToccante = Object.values(mappaBoxOriginale).find(el => regex.test(Utility.parseLabel(el.label)) && !el.eliminato);
                            if (elementoToccante) {
                                for (var k = 0; k < touchCond.etichetteToccate.length; k++) {
                                    var labelToccata = touchCond.etichetteToccate[k];
                                    var regex = this.makeRegexFromGroupName(labelToccata);
                                    var elementoToccata = Object.values(mappaBoxOriginale).find(el => regex.test(Utility.parseLabel(el.label)) && !el.eliminato);
                                    if (elementoToccata) {
                                        //controlliamo se i due elementi si toccano
                                        if (this.elementsTouching(elementoToccante.item, elementoToccata.item, touchCond.useTextBounds)) {
                                            tocca = true;
                                            break;
                                        }
                                    }
                                }
                            }
                            if (tocca) {
                                break;
                            }
                        }

                        if (touchCond.trueOnContact) {
                            //la condizione diventa false se non c'è contatto
                            if (!tocca) {
                                return false;
                            }
                        }
                        else {
                            //la condizione diventa false se c'è contatto
                            if (tocca) {
                                return false;
                            }
                        }
                    }
                }
            }

            //Controlliamo infine le kitCondition
            if (condizione.kitCondition && condizione.kitCondition.length > 0) {
                var canaleObj = canaleDellaGrafica();
                if(canaleObj == null){
                    console.error("Impossibile recuperare il canale della lavorazione corrente");
                    return false;
                }
                var canale = canaleObj.sigla;
                var areaObj = ficoProcess.getAreaLavorazioneCorrente();
                if(areaObj == null){
                    console.error("Impossibile recuperare l'area della lavorazione corrente");
                    return false;
                }
                var area = areaObj.sigla;
                var tipoLavorazione = ficoProcess.getTipoLavorazioneCorrente();
                if(tipoLavorazione == null || tipoLavorazione == 0){
                    console.error("Impossibile recuperare il tipo di lavorazione corrente");
                    return false;
                }

                var formatoObj = ficoProcess.getFormatoLavorazioneCorrente();
                if(formatoObj == null){
                    console.error("Impossibile recuperare il formato della lavorazione corrente");
                    return false;
                }
                var formato = formatoObj.codice;

                var valida = false;
                for (var i = 0; i < condizione.kitCondition.length; i++) {
                    var kitCond = condizione.kitCondition[i];
                    if (kitCond.canaliValidi && kitCond.canaliValidi.length > 0) {
                        if (kitCond.canaliValidi.includes(canale)) {
                            valida = true;
                        }
                    }
                    if (kitCond.areeValide && kitCond.areeValide.length > 0) {
                        if (kitCond.areeValide.includes(area)) {
                            valida = true;
                        }
                    }
                    if (kitCond.kitTipoLavorazioniValide && kitCond.kitTipoLavorazioniValide.length > 0) {
                        if (kitCond.kitTipoLavorazioniValide.includes(tipoLavorazione)) {
                            valida = true;
                        }
                    }
                    if (kitCond.kitFormatiValidi && kitCond.kitFormatiValidi.length > 0) {
                        if (kitCond.kitFormatiValidi.includes(formato)) {
                            valida = true;
                        }
                    }
                    if (valida) {
                        break;
                    }
                }
                if (!valida) {
                    return false;
                }
            }

            //Controlliamo infine le boxCondition
            if (condizione.boxCondition && condizione.boxCondition.length > 0) {
                var valida = true;
                for (var i = 0; i < condizione.boxCondition.length; i++) {
                    var boxCond = condizione.boxCondition[i];
                    if (boxCond.boxValidi && boxCond.boxValidi.length > 0) {
                        if (!boxCond.boxValidi.includes(box.label)) {
                            valida = false;
                        }
                    }
                    if (boxCond.boxInvalidi && boxCond.boxInvalidi.length > 0) {
                        if (boxCond.boxInvalidi.includes(box.label)) {
                            valida = false;
                        }
                    }
                    if (valida) {
                        break;
                    }
                }
                if (!valida) {
                    return false;
                }
            }

            //I20-1026: le condizioni sui dati della ref e sulla forma del box. Come le altre a
            //elenco, basta che una delle voci sia vera.
            if (condizione.refCondition && condizione.refCondition.length > 0) {
                if (!sovrastrutture.refConditionVera(itemRef, condizione.refCondition)) {
                    return false;
                }
            }

            if (condizione.formaBoxCondition && condizione.formaBoxCondition.length > 0) {
                if (!sovrastrutture.formaBoxConditionVera(this.boundsDellaForma(box), condizione.formaBoxCondition)) {
                    return false;
                }
            }

            //TASK-85ee9339: le etichette di impaginazione e quelle della ref si valutano solo se la condizione
            //le chiede, con le chiavi lette qui: un errore nella parte nuova non deve far cadere le condizioni
            //che non le usano (questo metodo restituisce false su qualunque eccezione).
            if ((condizione.etichetteImpaginazioneDaTrovare || condizione.etichetteImpaginazioneDaNonTrovare)
                && !this.etichetteImpaginazioneVere(condizione)) {
                return false;
            }
            if ((condizione.etichetteReferenzaDaTrovare || condizione.etichetteReferenzaDaNonTrovare)
                && !sovrastrutture.etichetteRefVere(itemRef, condizione.etichetteReferenzaDaTrovare, condizione.etichetteReferenzaDaNonTrovare)) {
                return false;
            }

            //se siamo arrivati qui la condizione è rispettata
            return true;

        }
        catch(error){
            console.error("Errore nel controllo della condizione " + JSON.stringify(condizione));
            console.error(error);
            return false;
        }
    },

    /*
     * TASK-85ee9339: la lavagna delle etichette di impaginazione (cssFramework/etichetteImpaginazione)
     * della sessione di composizione del box, aperta e chiusa nel finally da chi compone
     * (callAllOperationFixBox, il ricollegamento delle foto box per box). Fuori sessione e' null e
     * nessuna etichetta e' accesa. Non dipende dall'id del box, che cambia a meta' composizione. Come
     * contestoCss e' uno stato del motore, che non e' rientrante: resta aperta attraverso gli await
     * della composizione, e chi valuta condizioni in quella finestra vede le etichette di questo box.
     */
    lavagnaEtichette: null,

    /// Apre la sessione se non ce n'e' una e restituisce il gettone per chiuderla, che e' la lavagna
    /// stessa; dentro una sessione gia' aperta (una composizione annidata) restituisce null.
    apriSessioneEtichette() {
        if (this.lavagnaEtichette != null) {
            return null;
        }
        this.lavagnaEtichette = cssEtichetteImpaginazione.nuova();
        return this.lavagnaEtichette;
    },

    /// Chiude la sessione aperta con quel gettone; con null (sessione annidata) non fa niente.
    chiudiSessioneEtichette(gettone) {
        if (gettone != null && this.lavagnaEtichette === gettone) {
            this.lavagnaEtichette = null;
        }
    },

    /// Da qui in poi chi accende le etichette ha potuto farlo: chi le legge non va piu' avvisato.
    /// La chiama il fix foto, a fine simulazioni e a fine sistemazione delle foto.
    segnaLetturaEtichetteValida() {
        if (this.lavagnaEtichette != null) {
            this.lavagnaEtichette.letturaValida = true;
        }
    },

    /// Accende le etichette sulla lavagna della sessione (origine: chi le accende, per la console).
    accendiEtichetteImpaginazione(nomi, origine) {
        var nuove = cssEtichetteImpaginazione.accendi(this.lavagnaEtichette, nomi);
        if (nuove.length > 0) {
            console.log("Etichette di impaginazione accese da " + origine + ": " + nuove.join(", "));
        }
        return nuove;
    },

    /// La parte di una condizione sulle etichette di impaginazione. Prima del fix foto nessuno puo'
    /// averne accesa una: chi le legge lo dice in console, una volta per nome.
    etichetteImpaginazioneVere(condizione) {
        var avvisare = cssEtichetteImpaginazione.daAvvisare(this.lavagnaEtichette, condizione);
        if (avvisare.length > 0) {
            console.warn("Code CSF-36: una regola legge le etichette di impaginazione " + avvisare.join(", ") +
                " prima del fix foto, quando nessuno le ha ancora potute accendere: per lei sono spente.");
        }
        return cssEtichetteImpaginazione.parteEtichetteVera(condizione, this.lavagnaEtichette);
    },

    /// TASK-85ee9339: la voce del box, quella di default del kit e quella del kit di default, nell'ordine
    /// in cui le leggono le regole che si sommano fra voci (evitaElementiTesto, elementiDaPosizionare).
    vociDelBox(box, DBallineamenti, DBDefault) {
        var voceDiDefault = function (db) {
            return Array.isArray(db) ? db.find(el => el != null && Array.isArray(el.nomiBox) && el.nomiBox.length == 0) : null;
        };
        return [
            this.getElementoBoxDB(box, DBallineamenti, DBDefault),
            voceDiDefault(DBallineamenti),
            voceDiDefault(DBDefault)
        ];
    },

    /// TASK-85ee9339: le segnalazioni condizionali delle voci del box, dal contesto del CSS come gli
    /// elementi da posizionare. Lista vuota se il contesto e' di un altro box.
    getSegnalazioniCondizionali(box) {
        var contesto = this.contestoCss;
        if (contesto == null || box == null || contesto.etichettaBox != box.label) {
            return [];
        }
        return cssEtichetteImpaginazione.segnalazioniDelBox(this.vociDelBox(box, contesto.DBallineamenti, contesto.DBDefault));
    },

    /// TASK-85ee9339: a fine composizione, sulle posizioni finali, le segnalazioni condizionali vere
    /// vanno nel bollino come le altre (addSegnalazione: esclusioni del cliente, doppioni). Non si
    /// rimisurano dopo: restano finche' l'operatore non le risolve o non rifa' il box. Restituisce il box.
    applicaSegnalazioniCondizionali(box, itemRef) {
        try {
            if (box == null || !box.isValid) {
                return box;
            }
            this.getSegnalazioniCondizionali(box).forEach(regola => {
                if (this.condizioniVere(box, regola.listSetCondizioni, itemRef)) {
                    addSegnalazione(regola.testo, regola.gravita, 2, true);
                }
            });
        }
        catch (error) {
            console.error("Code CSF-36: segnalazioni condizionali non valutate nel box " + (box && box.label ? box.label : "") + ": " + error);
        }
        return box;
    },

    checkSetCondition(mappaBoxOriginale, itemRef, setCondition, box) {
        try {
            if (!setCondition || !setCondition.setCondizioni || setCondition.setCondizioni.length == 0) {
                //non ci sono condizioni da rispettare
                return true;
            }
            // Controlliamo se la condizione di set è rispettata
            for (var i = 0; i < setCondition.setCondizioni.length; i++) {
                var condizione = setCondition.setCondizioni[i];
                if (!this.checkCondition(mappaBoxOriginale, itemRef, condizione, box)) {
                    return false;
                }
            }
            return true;
        }
        catch (error) {
            console.error("Errore nel controllo della condizione di set " + JSON.stringify(setCondition));
            console.error(error);
            return false;
        }
    },

    checkAllConditions(mappaBoxOriginale, itemRef, ListSetCondizioni, box) {
        try {
            if(ListSetCondizioni == null || ListSetCondizioni.length == 0){
                //non ci sono condizioni da rispettare
                return true;
            }
            //controlliamo se almeno una delle setCondition è rispettata
            for (var i = 0; i < ListSetCondizioni.length; i++) {
                var setCondizioni = ListSetCondizioni[i];
                if (this.checkSetCondition(mappaBoxOriginale, itemRef, setCondizioni, box)) {
                    return true;
                }
            }
            return false;
        }
        catch (error) {
            console.error("Errore nel controllo delle condizioni " + JSON.stringify(ListSetCondizioni));
            console.error(error);
            return false;
        }
    },

    /// TASK-665b78e3: le regole spaziatureTesto del box (cssFramework/spaziatureTesto): la voce del
    /// box, poi quella di default del kit e quella del kit di default, dai DB che il ridimensionamento
    /// ha appena scelto, sovrastrutture comprese.
    getSpaziatureTesto(box, DBallineamenti, DBDefault) {
        if (box == null) {
            return [];
        }
        var voceDiDefault = function (db) {
            return Array.isArray(db) ? db.find(el => el != null && Array.isArray(el.nomiBox) && el.nomiBox.length == 0) : null;
        };
        return cssSpaziatureTesto.regoleDelBox([
            this.getElementoBoxDB(box, DBallineamenti, DBDefault),
            voceDiDefault(DBallineamenti),
            voceDiDefault(DBDefault)
        ]);
    },

    /// TASK-665b78e3: i caratteri che una regola spaziatureTesto vuole larghi quanto un riferimento,
    /// come i centesimi del prezzo del BOX101 di Edro21. Gira sul testo compilato, prima del
    /// ridimensionamento; i campi si cercano per etichetta come per le segnalazioni di conflitto.
    /// Restituisce il box.
    applicaSpaziatureTesto(box, DBallineamenti, DBDefault) {
        try {
            if (box == null || !box.isValid) {
                return box;
            }

            var regole = this.getSpaziatureTesto(box, DBallineamenti, DBDefault);
            for (var r = 0; r < regole.length; r++) {
                var testi = this.getElementiSegnalazioniConflitti(box, regole[r].campi);
                for (var t = 0; t < testi.length; t++) {
                    if (testi[t].item.constructorName == "TextFrame") {
                        this.regolaSpaziatureDelTesto(testi[t].item, regole[r]);
                    }
                }
            }
        }
        catch (error) {
            console.error("Code CSF-34: caratteri a larghezza fissa non regolati nel box " + (box && box.label ? box.label : "") + ": " + error);
        }
        return box;
    },

    /// TASK-665b78e3: mette prima di ogni carattere da regolare la crenatura che gli fa occupare lo
    /// spazio del riferimento. Per ogni carattere misura, sullo stesso testo e con la stessa
    /// formattazione: quanto sposta un'unita' di crenatura in quel punto, la sua larghezza e quella
    /// del riferimento messo al suo posto per un attimo. La crenatura dopo il carattere resta
    /// quella che era, cosi' le due larghezze si confrontano alla pari; dopo l'ultimo carattere del
    /// testo InDesign non ne ha, e li' non si legge ne' si rimette. La riga si riconosce dalle righe
    /// del testo, non dalla linea di base, che fra virgola e centesimi cambia sulla stessa riga. Un
    /// carattere su una riga diversa dal precedente, o il primo del testo, non si regola e il
    /// registro lo dice (CSF-34).
    regolaSpaziatureDelTesto(tf, regola) {
        var punto = function (n) { return tf.insertionPoints.item(n); };
        var ricomponi = function () { try { tf.parentStory.recompose(); } catch (e) { } };
        var testo = String(tf.contents);
        var righe = this.righeDelTesto(tf);
        var distanza = function (da, a) {
            if (!cssSpaziatureTesto.stessaRiga(righe, da, a)) {
                return null;
            }
            ricomponi();
            return Math.abs(punto(a).horizontalOffset - punto(da).horizontalOffset);
        };

        var indici = cssSpaziatureTesto.indiciDaRegolare(testo, regola);
        for (var k = indici.length - 1; k >= 0; k--) {
            var i = indici[k];
            if (i < 1) {
                continue;
            }
            var ultimo = i + 1 >= testo.length;
            var sostituito = false;
            var originale = null;
            var crenaturaDopo = null;
            try {
                var senzaPasso = distanza(i - 1, i + 1);
                var larghezza = distanza(i, i + 1);
                if (senzaPasso == null || larghezza == null) {
                    console.warn("Code CSF-34: carattere " + i + " di " + tf.label + " non regolato: non sta sulla riga del precedente");
                    continue;
                }

                var crenaturaQui = Number(punto(i).kerningValue) || 0;
                crenaturaDopo = ultimo ? null : punto(i + 1).kerningValue;

                punto(i).kerningValue = crenaturaQui + cssSpaziatureTesto.PASSO_DI_MISURA;
                var conPasso = distanza(i - 1, i + 1);
                punto(i).kerningValue = crenaturaQui;
                var perUnita = cssSpaziatureTesto.spostamentoPerUnita(senzaPasso, conPasso);

                var riferimento = larghezza;
                originale = tf.characters.item(i).contents;
                if (originale !== regola.comeCarattere) {
                    tf.characters.item(i).contents = regola.comeCarattere;
                    sostituito = true;
                    if (!ultimo) {
                        punto(i + 1).kerningValue = crenaturaDopo;
                    }
                    riferimento = distanza(i, i + 1);
                    tf.characters.item(i).contents = originale;
                    sostituito = false;
                    if (!ultimo) {
                        punto(i + 1).kerningValue = crenaturaDopo;
                    }
                }

                var crenatura = cssSpaziatureTesto.crenaturaPerLaLarghezza(larghezza, riferimento, perUnita);
                if (crenatura == null) {
                    console.warn("Code CSF-34: carattere " + i + " di " + tf.label + " non regolato: misure non utili (" + senzaPasso + ", " + conPasso + ", " + larghezza + ", " + riferimento + ")");
                    continue;
                }
                punto(i).kerningValue = crenatura;
            }
            catch (e) {
                console.error("Code CSF-34: carattere " + i + " di " + tf.label + " non regolato: " + e);
            }
            finally {
                if (sostituito) {
                    try {
                        tf.characters.item(i).contents = originale;
                        if (!ultimo) {
                            punto(i + 1).kerningValue = crenaturaDopo;
                        }
                    }
                    catch (e2) {
                        console.error("Code CSF-34: carattere " + i + " di " + tf.label + " non ripristinato: " + e2);
                    }
                }
            }
        }
        ricomponi();
        return tf;
    },

    /// TASK-665b78e3: la riga di ogni carattere della casella, dalle sue righe. Vuoto se le righe
    /// non si leggono: allora nessun carattere si regola.
    righeDelTesto(tf) {
        try {
            var lunghezze = [];
            var linee = tf.lines;
            for (var r = 0; r < linee.length; r++) {
                lunghezze.push(linee.item(r).characters.length);
            }
            return cssSpaziatureTesto.righeDeiCaratteri(lunghezze);
        }
        catch (e) {
            console.error("Code CSF-34: righe di " + tf.label + " non lette: " + e);
            return [];
        }
    },

    /// I20-1180: i testi che una regola evitaElementiTesto vuole lontani da un elemento si staccano
    /// da lui (staccaTestoDaElemento). Gira a fine composizione del box, sulle posizioni finali e
    /// con il noRender gia' applicato: un elemento nascosto non conta. Elementi e testi si cercano
    /// come per le segnalazioni di conflitto, visibili e per etichetta. Restituisce il box.
    applicaEvitaElementiTesto(box) {
        try {
            if (box == null || !box.isValid) {
                return box;
            }

            var regole = this.getEvitaElementiTesto(box);
            for (var r = 0; r < regole.length; r++) {
                var regola = regole[r];
                var testi = this.getElementiSegnalazioniConflitti(box, regola.testi);
                if (testi.length == 0) {
                    continue;
                }
                var elementi = this.getElementiSegnalazioniConflitti(box, regola.elementi);
                for (var t = 0; t < testi.length; t++) {
                    if (testi[t].item.constructorName != "TextFrame") {
                        continue;
                    }
                    for (var e = 0; e < elementi.length; e++) {
                        if (elementi[e].key != testi[t].key) {
                            this.staccaTestoDaElemento(box, testi[t], elementi[e], regola.margine);
                        }
                    }
                }
            }
        }
        catch (error) {
            console.error("Code CSF-29: testi non staccati dagli elementi nel box " + (box && box.label ? box.label : "") + ": " + error);
        }
        return box;
    },

    /// I20-1204: l'opacita' con cui escono gli elementi da posizionare a mano, e l'intervallo in cui la
    /// loro segnalazione resta vera. Fuori dall'intervallo - anche a 100, rimesso a mano - l'operatore
    /// l'ha gia' sistemato.
    OPACITA_DA_POSIZIONARE: 40,
    OPACITA_DA_VERIFICARE_MIN: 40,
    OPACITA_DA_VERIFICARE_MAX: 50,

    /// I20-1204: gli elementi che il CssFramework del box dichiara da posizionare a mano
    /// (elementiDaPosizionare), come il logo attributo italiano di Edro21, escono al 40% di opacita'
    /// con un warning nel bollino (CSF-30): la posizione automatica va verificata dall'operatore. La
    /// voce del bollino porta l'etichetta dell'elemento (v.posizione): Risolvi lo riporta al 100%
    /// (elementiPosizionati) e il ricontrollo toglie la segnalazione se l'operatore l'ha gia'
    /// sistemato (ricontrollaElementiDaPosizionare). Gira a fine composizione, col noRender applicato:
    /// un elemento nascosto non si tocca. Restituisce il box.
    applicaElementiDaPosizionare(box) {
        try {
            if (box == null || !box.isValid) {
                return box;
            }

            var etichette = this.getElementiDaPosizionare(box);
            if (etichette.length == 0) {
                return box;
            }
            var elementi = this.elementiDaPosizionareNelBox(box, etichette);
            for (var i = 0; i < elementi.length; i++) {
                elementi[i].item.transparencySettings.blendingSettings.opacity = this.OPACITA_DA_POSIZIONARE;
                var segnalazione = this.segnalazioneDaPosizionare(elementi[i].label);
                addSegnalazione(segnalazione.msg, segnalazione.typeMessage, 2, true, null, "CSF-30$" + elementi[i].label, segnalazione.verifica);
            }
        }
        catch (error) {
            console.error("Code CSF-30: elementi da posizionare a mano non applicati nel box " + (box && box.label ? box.label : "") + ": " + error);
        }
        return box;
    },

    /// I20-1204: gli elementi visibili del box con quelle etichette, cercati come per le segnalazioni
    /// di conflitto, senza i bollini: la loro etichetta contiene il testo delle segnalazioni, e
    /// "*logo_attributo_it*" ci si riconoscerebbe.
    elementiDaPosizionareNelBox(box, etichette) {
        return this.getElementiSegnalazioniConflitti(box, etichette)
            .filter(e => !etichettaSegnalazioni.eDiSegnalazioni(e.item.label));
    },

    /// I20-1204: la CSF-30 di un elemento da posizionare a mano, come la vuole addSegnalazione: la scrive
    /// l'impaginazione e, se l'operatore rimette l'elemento fra 40 e 50, la riaggiunge la scheda ref.
    segnalazioneDaPosizionare(etichetta) {
        return {
            msg: "Code CSF-30: " + etichetta + " in posizione da verificare: spostalo se serve e risolvi la segnalazione",
            typeMessage: "warning",
            verifica: { posizione: etichetta }
        };
    },

    /// I20-1204: l'etichetta dell'elemento di una voce CSF-30 del bollino; null per le altre voci.
    etichettaDaPosizionare(voce) {
        return voce != null && voce.v != null && typeof voce.v.posizione === "string" && voce.v.posizione !== "" ? voce.v.posizione : null;
    },

    /// I20-1204: se l'opacita' dell'elemento e' ancora quella di un elemento da verificare (40-50).
    opacitaDaVerificare(item) {
        var opacita = Number(item.transparencySettings.blendingSettings.opacity);
        return isFinite(opacita) && opacita >= this.OPACITA_DA_VERIFICARE_MIN && opacita <= this.OPACITA_DA_VERIFICARE_MAX;
    },

    /// I20-1204: se nel box c'e' ancora, visibile, un elemento con quell'etichetta da verificare. Se
    /// la lettura non riesce risponde di si', cosi' la segnalazione resta.
    elementoAncoraDaVerificare(box, etichetta) {
        try {
            var me = this;
            return this.elementiDaPosizionareNelBox(box, [etichetta]).some(e => me.opacitaDaVerificare(e.item));
        }
        catch (e) {
            console.error("Code CSF-31: opacita' di " + etichetta + " non letta: " + e);
            return true;
        }
    },

    /// I20-1204: "Risolvi" su una CSF-30 (Segnalazioni.risolviVoce e risolviTutte) vuol dire che
    /// l'elemento e' a posto: torna al 100%. Un elemento gia' fuori da 40-50 resta com'e'.
    elementiPosizionati(box, voci) {
        try {
            var me = this;
            (Array.isArray(voci) ? voci : []).forEach(voce => {
                var etichetta = me.etichettaDaPosizionare(voce);
                if (etichetta == null) {
                    return;
                }
                me.elementiDaPosizionareNelBox(box, [etichetta]).forEach(e => {
                    if (me.opacitaDaVerificare(e.item)) {
                        e.item.transparencySettings.blendingSettings.opacity = 100;
                    }
                });
            });
        }
        catch (error) {
            console.error("Code CSF-31: opacita' non riportata al 100% nel box " + (box && box.label ? box.label : "") + ": " + error);
        }
    },

    /// I20-1204: le CSF-30 del bollino si ricontrollano, come le CSF-013 (ricontrollaConflittiDelBox):
    /// se l'operatore ha gia' sistemato l'elemento - l'opacita' non e' piu' fra 40 e 50, o l'elemento
    /// non e' piu' visibile nel box - la voce si toglie e il registro lo dice (CSF-31). Gira
    /// all'apertura della scheda ref e alla lettura delle segnalazioni del documento. Restituisce il
    /// box, che riscrivere il bollino rigruppa: va usato quello restituito.
    /// Con aggiungi (la scheda ref) vale anche al contrario: un elemento dichiarato nella copia delle
    /// regole, visibile, fra 40 e 50 e senza la sua CSF-30 - l'operatore l'ha rimesso li' dopo averlo
    /// sistemato - la riceve di nuovo, salvo con le segnalazioni disattivate. La lettura delle
    /// segnalazioni non aggiunge: guarda solo i box con un bollino.
    ricontrollaElementiDaPosizionare(box, aggiungi = false) {
        try {
            if (box == null || !box.isValid) {
                return box;
            }

            var voci = Segnalazioni.leggiDalBox(box);
            var restanti = [];
            var tolte = 0;
            for (var i = 0; i < voci.length; i++) {
                var etichetta = this.etichettaDaPosizionare(voci[i]);
                if (etichetta == null || this.elementoAncoraDaVerificare(box, etichetta)) {
                    restanti.push(voci[i]);
                    continue;
                }

                tolte++;
                messaggioUtente("Code CSF-31: Segnalazione CSF-30 tolta dal box " + box.label + ": " + etichetta +
                    " non e' piu' all'opacita' da verificare.", "success");
            }

            var aggiunte = aggiungi && !this.segnalazioniDisattivate() ? this.daPosizionareSenzaSegnalazione(box, restanti) : [];
            for (var a = 0; a < aggiunte.length; a++) {
                restanti.push(etichettaSegnalazioni.daSegnalazione(this.segnalazioneDaPosizionare(aggiunte[a])));
                messaggioUtente("Code CSF-31: Segnalazione CSF-30 aggiunta al box " + box.label + ": " + aggiunte[a] +
                    " e' all'opacita' da verificare.", "success");
            }

            if (tolte == 0 && aggiunte.length == 0) {
                return box;
            }
            return restanti.length > 0 ? Segnalazioni.applicaAlBox(box, restanti) : Segnalazioni.togliDalBox(box);
        }
        catch (error) {
            console.error("Code CSF-31: ricontrollo degli elementi da posizionare non riuscito per il box " + (box && box.label ? box.label : "") + ": " + error);
            return box;
        }
    },

    /// I20-1204: le etichette degli elementi dichiarati nella copia delle regole, visibili e fra 40 e 50,
    /// che fra le voci non hanno la loro CSF-30. Ognuna una volta.
    daPosizionareSenzaSegnalazione(box, voci) {
        var me = this;
        var segnalate = voci.map(voce => me.etichettaDaPosizionare(voce)).filter(e => e != null);
        var etichette = this.getElementiDaPosizionareDallaCopia(box);
        if (etichette.length == 0) {
            return [];
        }
        var mancanti = [];
        this.elementiDaPosizionareNelBox(box, etichette).forEach(e => {
            if (segnalate.indexOf(e.label) < 0 && mancanti.indexOf(e.label) < 0 && me.opacitaDaVerificare(e.item)) {
                mancanti.push(e.label);
            }
        });
        return mancanti;
    },

    /// I20-1204: se le segnalazioni sono disattivate per la lavorazione (schermata delle segnalazioni).
    segnalazioniDisattivate() {
        try {
            return typeof SchermataSegnalazioni !== "undefined" && SchermataSegnalazioni != null &&
                typeof SchermataSegnalazioni.disattivate === "function" && SchermataSegnalazioni.disattivate() === true;
        }
        catch (e) {
            return false;
        }
    },

    /// I20-1180: se una riga del testo tocca l'elemento allargato del margine, il bordo del riquadro
    /// rivolto verso l'elemento passa oltre di lui: le righe si accorciano e vanno a capo da sole, il
    /// testo non cambia. Se cosi' va in overflow il bordo alto sale verso quello del box, un passo
    /// alla volta; se non basta, o se non resta larghezza, il riquadro torna com'era e il registro
    /// lo dice (CSF-29): la regola di conflitto del cliente, se c'e', segnala poi il contatto.
    /// Un testo che era gia' in overflow non peggiora: basta il restringimento. True se staccato.
    staccaTestoDaElemento(box, testo, elemento, margine) {
        var riquadro = testo.item;
        var ingombro = cssEvitaElementiTesto.ingombro(elemento.item.geometricBounds, margine);
        var righe = this.righeDiTesto(riquadro);
        if (righe.length == 0 || !cssRegoleConflitti.contattoConLeRighe(ingombro, righe, riquadro.geometricBounds)) {
            return false;
        }

        //TASK-0e68bed7: un riquadro ruotato non si restringe: riscriverne la cornice ne cambia la forma e il
        //margine interno. Resta com'e'; il contatto lo segnala, se c'e', la regola di conflitto del cliente.
        if (this.casellaRuotata(this.casellaVera(riquadro))) {
            console.log("Testo " + testo.label + " non staccato da " + elemento.label + ": la casella e' ruotata");
            return false;
        }

        var prima = riquadro.geometricBounds;
        var ristretto = cssEvitaElementiTesto.riquadroRistretto(prima, ingombro);
        if (ristretto == null) {
            this.segnalaTestoNonStaccato(box, testo, elemento, ingombro, "non resta larghezza");
            return false;
        }

        var eraInOverflow = riquadro.overflows === true;
        riquadro.geometricBounds = ristretto;
        if (eraInOverflow || !riquadro.overflows) {
            return true;
        }

        var altezze = cssEvitaElementiTesto.altezzeDiProva(ristretto[0], box.geometricBounds[0]);
        for (var i = 0; i < altezze.length; i++) {
            riquadro.geometricBounds = [altezze[i], ristretto[1], ristretto[2], ristretto[3]];
            if (!riquadro.overflows) {
                return true;
            }
        }

        riquadro.geometricBounds = prima;
        this.segnalaTestoNonStaccato(box, testo, elemento, ingombro, "il testo ristretto non ci sta nel box");
        return false;
    },

    /// I20-1180: il registro dice quale testo e' rimasto sull'elemento e perche', con le misure.
    segnalaTestoNonStaccato(box, testo, elemento, ingombro, motivo) {
        messaggioUtente("Code CSF-29: Nel box " + (box && box.label ? box.label : "") + " " + testo.label +
            " non si e' potuto staccare da " + elemento.label + ": " + motivo + ". Misure in mm [alto, sinistra, basso, destra]: " +
            testo.label + " " + cssRegoleConflitti.scriviRettangolo(testo.item.geometricBounds) + "; " +
            elemento.label + " con il margine " + cssRegoleConflitti.scriviRettangolo(ingombro) + ".", "warning");
    },

    /// Rettangoli delle righe di un campo di testo, uno per riga. Sono la geometria vera
    /// del testo: baseline, ascent e descent per l'altezza, gli offset orizzontali per la
    /// larghezza, senza i margini interni del riquadro. Per quel che non e' testo, o quando
    /// le righe non si possono leggere, l'elenco resta vuoto e si torna al rettangolo unico.
    /// I rettangoli delle singole righe di una casella di testo, costruiti con
    /// cssRegoleConflitti.rettangoloDiRiga. Lista vuota per tutto cio' che non e' un TextFrame.
    righeDiTesto(item) {
        try {
            if (item == null || item.constructorName != "TextFrame" || !item.lines) {
                return [];
            }

            var righe = [];
            var elenco = item.lines.everyItem().getElements();
            for (var i = 0; i < elenco.length; i++) {
                var linea = elenco[i];
                righe.push(cssRegoleConflitti.rettangoloDiRiga(
                    linea.baseline, linea.ascent, linea.descent,
                    linea.horizontalOffset, linea.endHorizontalOffset));
            }

            return righe;
        }
        catch (e) {
            console.log("Impossibile leggere le righe di " + (item != null ? item.label : "elemento nullo") + ": " + e);
            return [];
        }
    },

    /// I20-1178: le parole di ogni riga di un campo di testo, nello stesso ordine di
    /// righeDiTesto. Servono solo al messaggio della CSF-013: lista vuota se non si leggono.
    testiDelleRighe(item) {
        try {
            if (item == null || item.constructorName != "TextFrame" || !item.lines) {
                return [];
            }
            var testi = [];
            var elenco = item.lines.everyItem().getElements();
            for (var i = 0; i < elenco.length; i++) {
                testi.push(String(elenco[i].contents));
            }
            return testi;
        }
        catch (e) {
            return [];
        }
    },

    /// TASK-b2d612d7: il rettangolo con cui un elemento entra nel controllo dei conflitti. Prima
    /// era sempre la cornice (o il testo, con useTextBounds), anche per un'immagine: due loghi
    /// le cui cornici si sovrapponevano erano in conflitto anche se le immagini no. Una cornice
    /// con un'immagine piazzata si misura sulla parte visibile dell'immagine.
    /// TASK-3a27d4d9: rettangoliMisurati e' facoltativo: un oggetto vuoto che una ricerca di conflitti
    /// crea e tiene per se' (coppieInConflitto, conflittoAncoraPresente), durante la quale niente si sposta.
    /// Con rettangoliMisurati ogni elemento si misura una volta sola invece che a ogni coppia: la misura sul
    /// testo adatta la casella e, se e' in overflow, ripeteva la CSF-001. Una misura che lancia non si
    /// conserva. Le righe del testo (righeDiTesto) in elementsTouching si leggono ancora a ogni coppia.
    rettangoloPerConflitti(item, useTextBounds = false, rettangoliMisurati = null) {
        var chiave = rettangoliMisurati != null ? this.chiaveDelRettangolo(item, useTextBounds) : null;
        if (chiave != null && Object.prototype.hasOwnProperty.call(rettangoliMisurati, chiave)) {
            var conservato = rettangoliMisurati[chiave];
            return Array.isArray(conservato) ? conservato.slice() : conservato;
        }
        var cornice = useTextBounds ? this.getRealBounds(item) : item.geometricBounds;
        var rettangolo = cssRegoleConflitti.rettangoloVisibile(cornice, this.boundsImmaginePiazzata(item));
        if (chiave != null) {
            rettangoliMisurati[chiave] = Array.isArray(rettangolo) ? rettangolo.slice() : rettangolo;
        }
        return rettangolo;
    },

    /// TASK-3a27d4d9: la chiave di un elemento nei rettangoli misurati di una ricerca di conflitti: l'id
    /// e il modo di misurare. null (niente rettangolo conservato) se l'elemento non ha un id leggibile.
    chiaveDelRettangolo(item, useTextBounds) {
        try {
            if (item == null || item.id == null) {
                return null;
            }
            return String(item.id) + (useTextBounds ? "|testo" : "|cornice");
        } catch (e) {
            return null;
        }
    },

    /// TASK-b2d612d7: i bounds dell'immagine piazzata in una cornice, null se la cornice non ne
    /// ha o non si leggono. Solo l'immagine diretta: testi e gruppi si misurano come prima.
    boundsImmaginePiazzata(item) {
        try {
            if (item == null || item.constructorName == "TextFrame" || item.constructorName == "Group" || !item.graphics || item.graphics.length == 0) {
                return null;
            }
            var immagine = item.graphics.item(0);
            if (immagine == null || immagine.isValid === false) {
                return null;
            }
            return immagine.geometricBounds;
        }
        catch (e) {
            return null;
        }
    },

    /// I20-1178: le misure del contatto fra due elementi, prese come le prende elementsTouching,
    /// per il messaggio della CSF-013 nel registro del Plugin. Stringa vuota se non si leggono.
    misureContatto(item1, item2, useTextBounds = false, useTracciatoFoto = false) {
        try {
            var me = this;
            var parte = function (item) {
                if (useTracciatoFoto) {
                    var forma = me.formaPerTracciato(item);
                    return { rettangolo: me.rettangoloSulTracciato(item, forma), righe: forma.righe, testi: me.testiDelleRighe(item) };
                }
                if (!useTextBounds) {
                    return { rettangolo: me.rettangoloPerConflitti(item, false), righe: [], testi: [] };
                }
                return { rettangolo: me.rettangoloPerConflitti(item, true), righe: me.righeDiTesto(item), testi: me.testiDelleRighe(item) };
            };
            return cssRegoleConflitti.descriviContatto(parte(item1), parte(item2));
        }
        catch (e) {
            return "";
        }
    },

    /// IST-593: come entra un elemento in un conflitto misurato sul tracciato delle foto: { rettangolo, righe,
    /// tracciato }. Il testo sono le sue righe, lette una volta per ricerca e senza adattare la casella
    /// (getRealBounds la adatta e la ripristina: e' la parte che costa). Il resto, e un testo di cui
    /// non si leggono le righe, si misura come prima. tracciato resta undefined finche' non serve.
    formaPerTracciato(item, rettangoliMisurati = null) {
        var chiave = rettangoliMisurati != null ? this.chiaveDelRettangolo(item, true) : null;
        chiave = chiave != null ? chiave + "|tracciato" : null;
        if (chiave != null && Object.prototype.hasOwnProperty.call(rettangoliMisurati, chiave)) {
            return rettangoliMisurati[chiave];
        }
        var righe = this.righeDiTesto(item);
        var forma = {
            rettangolo: righe.length > 0 ? cssRegoleConflitti.rettangoloDelleRighe(righe) : this.rettangoloPerConflitti(item, true),
            righe: righe,
            tracciato: undefined
        };
        if (chiave != null) {
            rettangoliMisurati[chiave] = forma;
        }
        return forma;
    },

    /// IST-593: il rettangolo di una foto ristretto all'ingombro del suo tracciato di ritaglio, nella parte
    /// dentro la cornice; per un testo, o una foto senza tracciato, quello della forma.
    rettangoloSulTracciato(item, forma) {
        if (forma.righe.length > 0) {
            return forma.rettangolo;
        }
        if (forma.tracciato === undefined) {
            forma.tracciato = this.ingombroTracciatoRitaglio(item);
        }
        return cssRegoleConflitti.rettangoloVisibile(forma.rettangolo, forma.tracciato);
    },

    /// IST-593: l'ingombro del tracciato di ritaglio che la foto ha gia' (lo mette il fix foto, o e' nel
    /// file). Si legge e basta: il tracciato non si crea e non si cambia. null se non c'e' o non si legge.
    ingombroTracciatoRitaglio(item) {
        try {
            if (item == null || item.constructorName == "TextFrame" || item.constructorName == "Group") {
                return null;
            }
            var raccolte = [item.images, item.epss, item.pdfs];
            for (var r = 0; r < raccolte.length; r++) {
                if (raccolte[r] == null || raccolte[r].length == 0) {
                    continue;
                }
                var percorsi = raccolte[r].item(0).clippingPath.paths;
                var tracciati = [];
                for (var p = 0; p < percorsi.length; p++) {
                    tracciati.push(percorsi.item(p).entirePath);
                }
                return cssRegoleConflitti.ingombroDelTracciato(tracciati);
            }
        }
        catch (e) {
            console.log("Tracciato di ritaglio di " + item.label + " non letto: " + e);
        }
        return null;
    },

    /// Se due elementi si toccano. Con useTextBounds il confronto e' RIGA PER RIGA: il
    /// rettangolo unico ingloba tutte le righe, quindi una riga lunga presterebbe la sua
    /// larghezza alla fascia dove c'e' solo una riga corta, e lo spazio fra le righe
    /// conterebbe come testo.
    /// TASK-3a27d4d9: rettangoliMisurati come in rettangoloPerConflitti, facoltativo.
    /// IST-593: con useTracciatoFoto le foto si misurano sul tracciato di ritaglio (formaPerTracciato). Il
    /// tracciato si legge solo se testo e foto si toccano gia' senza: puo' solo togliere un contatto.
    elementsTouching(item1, item2, useTextBounds = false, rettangoliMisurati = null, useTracciatoFoto = false) {
        if (useTracciatoFoto) {
            var forma1 = this.formaPerTracciato(item1, rettangoliMisurati);
            var forma2 = this.formaPerTracciato(item2, rettangoliMisurati);
            return cssRegoleConflitti.elementiInContatto(forma1, forma2) && cssRegoleConflitti.elementiInContatto(
                { rettangolo: this.rettangoloSulTracciato(item1, forma1), righe: forma1.righe },
                { rettangolo: this.rettangoloSulTracciato(item2, forma2), righe: forma2.righe });
        }

        //controlliamo se i due item si toccano. TASK-b2d612d7: un'immagine con la parte che si vede.
        var b1 = this.rettangoloPerConflitti(item1, useTextBounds, rettangoliMisurati);
        var b2 = this.rettangoloPerConflitti(item2, useTextBounds, rettangoliMisurati);

        if (!useTextBounds) {
            return cssRegoleConflitti.rettangoliInContatto(b1, b2);
        }

        //Sul testo il rettangolo unico non basta: ingloba tutte le righe, quindi una riga
        //lunga presta la sua larghezza alla fascia dove c'e' solo una riga corta, e lo
        //spazio fra le righe conta come testo. Si confronta riga per riga.
        var righe1 = this.righeDiTesto(item1);
        var righe2 = this.righeDiTesto(item2);

        if (righe1.length == 0 && righe2.length == 0) {
            return cssRegoleConflitti.rettangoliInContatto(b1, b2);
        }

        if (righe1.length > 0 && righe2.length > 0) {
            for (var i = 0; i < righe1.length; i++) {
                if (cssRegoleConflitti.contattoConLeRighe(righe1[i], righe2, b2)) {
                    return true;
                }
            }
            return false;
        }

        //Uno solo dei due e' testo: l'altro si confronta con le sue righe.
        return righe1.length > 0
            ? cssRegoleConflitti.contattoConLeRighe(b2, righe1, b1)
            : cssRegoleConflitti.contattoConLeRighe(b1, righe2, b2);
    },

    segnalazioniConflittiPendenti: null,
    sospendiControlloSegnalazioniConflitti: false,

    getBoxKeySegnalazioniConflitti(box) {
        try {
            if (box && box.id != null) {
                return box.id.toString();
            }
        } catch (e) { /* id illeggibile: si ripiega sulla label, qui sotto */ }

        return box && box.label ? box.label : "";
    },

    getListaRegoleSegnalazioniConflitti(segnalazioniConflitti) {
        return cssRegoleConflitti.getListaRegole(segnalazioniConflitti);
    },

    aggiungiRegoleSegnalazioniConflitti(listRegole, elementDB, chiaviRegole) {
        if (!elementDB || elementDB.segnalazioniConflitti == null) {
            return;
        }

        var regole = this.getListaRegoleSegnalazioniConflitti(elementDB.segnalazioniConflitti);
        for (var i = 0; i < regole.length; i++) {
            var regola = regole[i];
            var key = cssRegoleConflitti.chiaveRegola(regola);
            if (chiaviRegole.indexOf(key) >= 0) {
                continue;
            }

            chiaviRegole.push(key);
            listRegole.push(regola);
        }
    },

    /// Le regole di conflitto di un box: quelle della voce di default e della voce del box, nel kit
    /// della lavorazione e nel kit di default, senza doppioni. I20-1178: tolta da
    /// preparaSegnalazioniConflitti, perche' serve anche a ricontrollaConflittiDelBox.
    regoleConflittiDelBox(meccanica, DBallineamenti, DBDefault) {
        var elementAllineamento = DBallineamenti ? DBallineamenti.find(el => el.nomiBox.includes(meccanica)) : null;
        var elementAllineamentoDefault = DBallineamenti ? DBallineamenti.find(el => el.nomiBox.length == 0) : null;
        var elementDefaultAllineamento = DBDefault ? DBDefault.find(el => el.nomiBox.includes(meccanica)) : null;
        var elementDefaultAllineamentoDefault = DBDefault ? DBDefault.find(el => el.nomiBox.length == 0) : null;

        var regole = [];
        var chiaviRegole = [];

        this.aggiungiRegoleSegnalazioniConflitti(regole, elementDefaultAllineamentoDefault, chiaviRegole);
        this.aggiungiRegoleSegnalazioniConflitti(regole, elementDefaultAllineamento, chiaviRegole);
        this.aggiungiRegoleSegnalazioniConflitti(regole, elementAllineamentoDefault, chiaviRegole);
        this.aggiungiRegoleSegnalazioniConflitti(regole, elementAllineamento, chiaviRegole);

        return regole;
    },

    /// Raccoglie le regole di conflitto del box e le mette in sospeso: il controllo vero
    /// avviene alla fine, quando gli elementi hanno preso la posizione definitiva.
    /// La lettura delle regole non e' qui, vive in cssRegoleConflitti.
    preparaSegnalazioniConflitti(box, DBallineamenti, DBDefault) {
        try {
            var meccanica = box.label;
            var regole = this.regoleConflittiDelBox(meccanica, DBallineamenti, DBDefault);

            this.segnalazioniConflittiPendenti = {
                boxKey: this.getBoxKeySegnalazioniConflitti(box),
                boxLabel: meccanica,
                regole: regole,
                controllato: false,
                chiaviSegnalate: []
            };
        }
        catch (error) {
            console.error("Errore nella preparazione delle segnalazioni conflitti per la box " + (box && box.label ? box.label : ""));
            console.error(error);
        }
    },

    /// Se l'elemento si vede: lui e i suoi contenitori, fino allo spread. TASK-27dc77d2: la usano anche il reflow
    /// della descrizione PoP e indexNew (componiBoxCss), non solo le segnalazioni dei conflitti.
    elementoVisibilePerSegnalazioniConflitti(item) {
        try {
            var current = item;
            while (current != null && current.constructorName != "Spread" && current.constructorName != "Document") {
                if (current.visible === false) {
                    return false;
                }
                current = current.parent;
            }
        } catch (e) { /* catena dei genitori illeggibile: si assume visibile, qui sotto */ }

        return true;
    },

    getItemKeySegnalazioniConflitti(item, index) {
        try {
            if (item && item.id != null) {
                return item.id.toString();
            }
        } catch (e) { /* id illeggibile: si ripiega sull'indice, qui sotto */ }

        return "idx_" + index;
    },

    getElementiSegnalazioniConflitti(box, listaEtichette) {
        var result = [];
        var chiaviAggiunte = [];
        if (!box || !box.allPageItems || !listaEtichette || listaEtichette.length == 0) {
            return result;
        }

        for (var i = 0; i < box.allPageItems.length; i++) {
            var item = box.allPageItems[i];
            if (!item || item.isValid === false || item.label == null || item.label == "" || !item.geometricBounds || !this.elementoVisibilePerSegnalazioniConflitti(item)) {
                continue;
            }

            //I20-1022: il clone sta sopra la foto da cui nasce per costruzione: non e' un conflitto.
            if (Utility.eUnClone(item.label)) {
                continue;
            }

            var label = Utility.parseLabel(item.label);
            for (var j = 0; j < listaEtichette.length; j++) {
                var regex = this.makeRegexFromGroupName(listaEtichette[j]);
                if (!regex.test(label)) {
                    continue;
                }

                var itemKey = this.getItemKeySegnalazioniConflitti(item, i);
                if (chiaviAggiunte.indexOf(itemKey) < 0) {
                    chiaviAggiunte.push(itemKey);
                    result.push({
                        item: item,
                        label: label,
                        key: itemKey
                    });
                }
                break;
            }
        }

        return result;
    },

    /// I20-1178: nel registro del Plugin la CSF-013 porta anche le misure del contatto, cosi' un
    /// caso visto solo in produzione si capisce dal file di log. Il bollino resta com'era.
    segnalaConflittoElementi(box, elementoA, elementoB, pendente, useTextBounds = false, useTracciatoFoto = false) {
        var labels = [elementoA.label, elementoB.label].sort();
        var pairKey = labels[0] + "|" + labels[1] + "|" + [elementoA.key, elementoB.key].sort().join("|");
        if (pendente.chiaviSegnalate.indexOf(pairKey) >= 0) {
            return;
        }

        pendente.chiaviSegnalate.push(pairKey);

        var msg = this.testoConflitto(box, elementoA, elementoB);
        var misure = this.misureContatto(elementoA.item, elementoB.item, useTextBounds, useTracciatoFoto);
        //I20-1281: l'avviso escluso dal cliente non va nemmeno nel riquadro dei messaggi.
        if (!this.avvisoEsclusoNelRiquadro(msg)) {
            messaggioUtente(misure != "" ? msg + " " + misure : msg, "warning");
        }
        addSegnalazione(msg, "warning", 2, true, ["CSF-013", "yellow"], null, cssRegoleConflitti.datiDiVerifica(elementoA.label, elementoB.label, useTextBounds, useTracciatoFoto));
    },

    /// Il testo della CSF-013 (lo rilegge cssRegoleConflitti.voceDiConflitto).
    testoConflitto(box, elementoA, elementoB) {
        var boxLabel = box && box.label ? box.label : "senza etichetta";
        return "Code CSF-013: Conflitto tra elementi nel box " + boxLabel + ": " + elementoA.label + " non dovrebbe toccare " + elementoB.label + ".";
    },

    /// Le coppie di elementi del box che una regola di conflitto vieta e che si toccano: [{ a, b }],
    /// con a e b come li da' getElementiSegnalazioniConflitti. I20-1276: tolta da
    /// controllaSegnalazioniConflittiPendenti, perche' serve anche dopo il confronto del box.
    coppieInConflitto(box, regola) {
        var coppie = [];
        //TASK-3a27d4d9: ogni elemento si misura una volta per tutta la ricerca, che non sposta niente.
        var rettangoliMisurati = {};
        var elementiA = this.getElementiSegnalazioniConflitti(box, regola.latoA);

        if (regola.latoB.length == 0) {
            for (var a = 0; a < elementiA.length; a++) {
                for (var b = a + 1; b < elementiA.length; b++) {
                    if (this.elementsTouching(elementiA[a].item, elementiA[b].item, regola.useTextBounds, rettangoliMisurati, regola.useTracciatoFoto)) {
                        coppie.push({ a: elementiA[a], b: elementiA[b] });
                    }
                }
            }
            return coppie;
        }

        var elementiB = this.getElementiSegnalazioniConflitti(box, regola.latoB);
        for (var a = 0; a < elementiA.length; a++) {
            for (var b = 0; b < elementiB.length; b++) {
                if (elementiA[a].key == elementiB[b].key) {
                    continue;
                }

                if (this.elementsTouching(elementiA[a].item, elementiB[b].item, regola.useTextBounds, rettangoliMisurati, regola.useTracciatoFoto)) {
                    coppie.push({ a: elementiA[a], b: elementiB[b] });
                }
            }
        }
        return coppie;
    },

    /// I20-1276: le segnalazioni del box che resta in pagina dopo il confronto (confronti.confrontoBox).
    /// Dopo un'azione sul box (Forza a sconto linea, Forza reparto in descrizione) il box rifatto passa
    /// testi e stili al box vecchio, che tiene le sue foto dove stavano. Prima il bollino si abbinava
    /// come un campo: se c'erano tutti e due restava quello vecchio (una CSF-013 della forzatura restava
    /// anche dopo averla tolta), se c'era solo il vecchio si buttava. E il box che resta non lo
    /// misurava nessuno: una descrizione cresciuta di una riga finiva sopra la foto senza segnalazione.
    ///
    /// Ora il bollino ha le segnalazioni del box rifatto (vociDelRifatto), come per ogni box rifatto,
    /// con le CSF-013 misurate su questo box: quelle che non sono piu' vere si tolgono senza messaggio
    /// (erano misurate sul box rifatto, con le foto altrove), quelle vere restano una volta sola, quelle
    /// che mancano si aggiungono con le misure nel registro, salvo quelle che il cliente esclude. Con le
    /// segnalazioni disattivate il box rifatto non ne ha, e il bollino vecchio se ne va. Restituisce il
    /// box, che riscrivere il bollino rigruppa: va usato quello restituito.
    segnalazioniDopoConfronto(box, vociDelRifatto) {
        try {
            if (box == null || !box.isValid) {
                return box;
            }

            var voci = Array.isArray(vociDelRifatto) ? vociDelRifatto.slice() : [];
            if (!this.segnalazioniDisattivate()) {
                voci = this.conflittiMisuratiSulBox(box, voci);
            }

            return voci.length > 0 ? Segnalazioni.applicaAlBox(box, voci) : Segnalazioni.togliDalBox(box);
        }
        catch (error) {
            console.error("Code CSF-013: segnalazioni dopo il confronto non riuscite per il box " + (box && box.label ? box.label : "") + ": " + error);
            return box;
        }
    },

    /// I20-1276: le voci del bollino con le CSF-013 misurate sul box: tolte quelle che non si toccano
    /// piu' (nel dubbio restano, come in ricontrollaConflittiDelBox), aggiunte quelle delle regole del
    /// box (la copia delle regole) che si toccano e non ci sono gia', in un ordine o nell'altro.
    conflittiMisuratiSulBox(box, voci) {
        var regole = this.regoleConflittiDallaCopia(box);
        var me = this;
        var restanti = [];
        for (var i = 0; i < voci.length; i++) {
            var dati = cssRegoleConflitti.voceDiConflitto(voci[i]);
            if (dati == null) {
                restanti.push(voci[i]);
                continue;
            }
            var useTextBounds = dati.useTextBounds != null ? dati.useTextBounds
                : cssRegoleConflitti.modoDiMisura(regole, dati.a, dati.b, (motivo, etichetta) => me.makeRegexFromGroupName(motivo).test(etichetta));
            if (useTextBounds == null || this.conflittoAncoraPresente(box, dati.a, dati.b, useTextBounds, this.voceSulTracciato(dati, regole))) {
                restanti.push(voci[i]);
                continue;
            }
            console.log("Code CSF-013: dopo il confronto " + dati.a + " e " + dati.b + " non si toccano nel box " + box.label + ": la segnalazione del box rifatto non resta.");
        }

        if (!Array.isArray(regole) || regole.length == 0) {
            return restanti;
        }

        var giaNelBollino = restanti.map(v => cssRegoleConflitti.voceDiConflitto(v)).filter(d => d != null);
        var stessaCoppia = (d, a, b) => (d.a == a && d.b == b) || (d.a == b && d.b == a);
        for (var r = 0; r < regole.length; r++) {
            var coppie = this.coppieInConflitto(box, regole[r]);
            for (var c = 0; c < coppie.length; c++) {
                var a = coppie[c].a.label;
                var b = coppie[c].b.label;
                if (giaNelBollino.some(d => stessaCoppia(d, a, b))) {
                    continue;
                }
                giaNelBollino.push({ a: a, b: b });

                var msg = this.testoConflitto(box, coppie[c].a, coppie[c].b);
                var segnalazione = {
                    msg: msg,
                    typeMessage: "warning",
                    priority: 2,
                    applicaBollino: true,
                    impostazioniBollino: ["CSF-013", "yellow", null, 0, null, false],
                    key: null,
                    verifica: cssRegoleConflitti.datiDiVerifica(a, b, regole[r].useTextBounds, regole[r].useTracciatoFoto)
                };
                //I20-1264: come addSegnalazione, cio' che il cliente esclude non entra nel bollino.
                if (typeof segnalazioneEsclusaDalCliente === "function" && segnalazioneEsclusaDalCliente(segnalazione)) {
                    continue;
                }

                restanti.push(etichettaSegnalazioni.daSegnalazione(segnalazione));
                var misure = this.misureContatto(coppie[c].a.item, coppie[c].b.item, regole[r].useTextBounds, regole[r].useTracciatoFoto);
                messaggioUtente(misure != "" ? msg + " " + misure : msg, "warning");
            }
        }
        return restanti;
    },

    /// Il controllo finale: guarda se gli elementi che non dovevano toccarsi si toccano, e
    /// segnala. Non fa niente se il controllo e' sospeso o se e' gia' stato fatto per il box.
    controllaSegnalazioniConflittiPendenti(box) {
        try {
            var pendente = this.segnalazioniConflittiPendenti;
            if (!pendente || pendente.controllato || !pendente.regole || pendente.regole.length == 0 || !box) {
                return;
            }

            var boxKey = this.getBoxKeySegnalazioniConflitti(box);
            if (pendente.boxKey != "" && boxKey != "" && pendente.boxKey != boxKey && pendente.boxLabel != box.label) {
                return;
            }

            for (var i = 0; i < pendente.regole.length; i++) {
                var regola = pendente.regole[i];
                var coppie = this.coppieInConflitto(box, regola);
                for (var c = 0; c < coppie.length; c++) {
                    this.segnalaConflittoElementi(box, coppie[c].a, coppie[c].b, pendente, regola.useTextBounds, regola.useTracciatoFoto);
                }
            }

            pendente.controllato = true;
        }
        catch (error) {
            console.error("Errore nel controllo delle segnalazioni conflitti per la box " + (box && box.label ? box.label : ""));
            console.error(error);
        }
    },

    /// I20-1178: le CSF-013 del bollino si rimisurano. Il controllo dei conflitti misura il box una
    /// volta, a fine impaginazione, e il bollino ne conserva il risultato; quello che lo sposta dopo
    /// (il fix foto custom nella sincronizzazione delle foto, il Fix foto dopo un cambio foto, una
    /// mano dell'operatore) non lo ricontrolla. In produzione restava cosi' una CSF-013 fra una
    /// descrizione e un logo che non si toccavano piu'.
    ///
    /// Per ogni CSF-013 si cercano i due elementi e si misura il contatto con la regola di allora:
    /// se non si toccano piu' - anche perche' uno e' nascosto o non c'e' - la voce si toglie e il
    /// registro lo dice (CSF-28). Resta se si toccano, se il modo di misura non si conosce o se la
    /// misura non riesce: nel dubbio non si toglie niente. Restituisce il box, che riscrivere il
    /// bollino rigruppa: va usato quello restituito.
    ricontrollaConflittiDelBox(box) {
        try {
            if (box == null || !box.isValid) {
                return box;
            }

            //I20-1204: anche le CSF-30 degli elementi da posizionare a mano: la scheda ref passa da qui, e
            //qui si riaggiungono quelle di un elemento rimesso fra 40 e 50.
            box = this.ricontrollaElementiDaPosizionare(box, true);

            var me = this;
            var voci = Segnalazioni.leggiDalBox(box);
            var regoleDellaCopia;
            var restanti = [];
            var tolte = 0;
            for (var i = 0; i < voci.length; i++) {
                var voce = voci[i];
                var dati = cssRegoleConflitti.voceDiConflitto(voce);
                if (dati == null) {
                    restanti.push(voce);
                    continue;
                }

                var useTextBounds = dati.useTextBounds;
                if (useTextBounds == null) {
                    if (regoleDellaCopia === undefined) {
                        regoleDellaCopia = this.regoleConflittiDallaCopia(box);
                    }
                    useTextBounds = cssRegoleConflitti.modoDiMisura(regoleDellaCopia, dati.a, dati.b,
                        (motivo, etichetta) => me.makeRegexFromGroupName(motivo).test(etichetta));
                }

                var sulTracciato = dati.useTracciatoFoto === true;
                var ancoraPresente = useTextBounds == null || this.conflittoAncoraPresente(box, dati.a, dati.b, useTextBounds, sulTracciato);
                //IST-593: una voce sul testo scritta prima del tracciato delle foto che si tocca ancora si
                //rimisura come chiedono le regole di oggi, lette solo adesso.
                if (ancoraPresente && useTextBounds && !sulTracciato) {
                    if (regoleDellaCopia === undefined) {
                        regoleDellaCopia = this.regoleConflittiDallaCopia(box);
                    }
                    sulTracciato = this.voceSulTracciato(dati, regoleDellaCopia);
                    ancoraPresente = !sulTracciato || this.conflittoAncoraPresente(box, dati.a, dati.b, useTextBounds, true);
                }

                if (ancoraPresente) {
                    restanti.push(voce);
                    continue;
                }

                tolte++;
                messaggioUtente("Code CSF-28: Segnalazione CSF-013 tolta dal box " + box.label + ": " + dati.a + " e " + dati.b +
                    " non si toccano piu'. " + this.posizioniPerConflitto(box, dati.a, dati.b, useTextBounds, sulTracciato), "success");
            }

            if (tolte == 0) {
                return box;
            }
            return restanti.length > 0 ? Segnalazioni.applicaAlBox(box, restanti) : Segnalazioni.togliDalBox(box);
        }
        catch (error) {
            console.error("Code CSF-28: ricontrollo delle segnalazioni di conflitto non riuscito per il box " + (box && box.label ? box.label : "") + ": " + error);
            return box;
        }
    },

    /// I20-1178: le regole di conflitto del box dall'ultima copia delle regole scaricate
    /// (allineamenti.json), nel kit della lavorazione corrente. Servono alle CSF-013 scritte prima
    /// che la voce portasse il modo di misura. Null se la copia o il kit non ci sono.
    regoleConflittiDallaCopia(box) {
        try {
            var file = readFile(Utility.percorsoDati("allineamenti.json"));
            if (!file || !Array.isArray(file.modificheCssPerKit)) {
                return null;
            }
            var kit = this.kitDelleRegole(file);
            if (kit == null) {
                return null;
            }
            return this.regoleConflittiDelBox(box.label,
                kit.fileModifiche ? kit.fileModifiche.operazioniPerBox : null,
                kit.fileModificheDef ? kit.fileModificheDef.operazioniPerBox : null);
        }
        catch (e) {
            return null;
        }
    },

    /// IST-593: se una CSF-013 del bollino si rimisura sul tracciato delle foto: lo dice la voce, o le
    /// regole di oggi per una voce scritta prima. Una voce misurata sui riquadri (useTextBounds false) no.
    voceSulTracciato(dati, regole) {
        return dati.useTracciatoFoto === true || dati.useTextBounds !== false && cssRegoleConflitti.misuraSulTracciato(regole, dati.a, dati.b,
            (motivo, etichetta) => this.makeRegexFromGroupName(motivo).test(etichetta));
    },

    /// I20-1178: se nel box un elemento con etichetta a tocca ancora uno con etichetta b, misurati
    /// come li misura il controllo dei conflitti: elementi visibili, e lo stesso useTextBounds.
    /// Se la misura non riesce risponde di si', cosi' la segnalazione resta.
    conflittoAncoraPresente(box, etichettaA, etichettaB, useTextBounds, useTracciatoFoto = false) {
        try {
            //TASK-3a27d4d9: ogni elemento si misura una volta per tutta la ricerca, che non sposta niente.
            var rettangoliMisurati = {};
            var elementiA = this.getElementiSegnalazioniConflitti(box, [etichettaA]);
            var elementiB = this.getElementiSegnalazioniConflitti(box, [etichettaB]);
            for (var a = 0; a < elementiA.length; a++) {
                for (var b = 0; b < elementiB.length; b++) {
                    if (elementiA[a].key == elementiB[b].key) {
                        continue;
                    }
                    if (this.elementsTouching(elementiA[a].item, elementiB[b].item, useTextBounds, rettangoliMisurati, useTracciatoFoto)) {
                        return true;
                    }
                }
            }
            return false;
        }
        catch (e) {
            console.error("Code CSF-28: contatto fra " + etichettaA + " e " + etichettaB + " non misurato: " + e);
            return true;
        }
    },

    /// I20-1178: dove stanno i due elementi di una CSF-013 tolta, per il registro: il primo con
    /// ciascuna etichetta, misurato come nel controllo. Stringa vuota se non si leggono.
    posizioniPerConflitto(box, etichettaA, etichettaB, useTextBounds, useTracciatoFoto = false) {
        try {
            var me = this;
            var posizione = function (etichetta) {
                var trovati = me.getElementiSegnalazioniConflitti(box, [etichetta]);
                if (trovati.length == 0) {
                    return etichetta + " non visibile nel box";
                }
                var item = trovati[0].item;
                var rettangolo = useTracciatoFoto
                    ? me.rettangoloSulTracciato(item, me.formaPerTracciato(item))
                    : me.rettangoloPerConflitti(item, useTextBounds);
                return etichetta + " " + cssRegoleConflitti.scriviRettangolo(rettangolo);
            };
            return "Misure in mm [alto, sinistra, basso, destra]: " + posizione(etichettaA) + "; " + posizione(etichettaB) + ".";
        }
        catch (e) {
            return "";
        }
    },


    /// L'ingresso degli allineamenti, chiamato da indexNew. Scarica le regole se il semaforo
    /// e' alzato e passa ad allineamenti().
    applicaAllineamentoCss(box, boundsBoxImpaginato, mappaBoxOriginale, itemRef, bypassDownload = true, momento = cssSequenzaOperazioni.standard) {
        try {
            let me = this;

            mappaBoxOriginale = CssFramework.updateMap(mappaBoxOriginale);

            if (this.semaforoDownloadFramework) {// !bypassDownload) {
                this.getAllineamentiDB(async function (err, allineamentiDB) {
                    var file = allineamentiDB;
                    if (file) {
                        //facciamo il parse del file JSON
                        console.log(file);
                    }
                    if (err) {
                        file = readFile(Utility.percorsoDati("allineamenti.json"));
                        if (!file) {
                            console.error("Non è stato possibile leggere il file di allineamenti in locale. Operazione annullata.");
                            return box;
                        }
                        else {
                            console.error("Non è stato possibile aggiornare il file di allineamenti, sarà usata l'ultima versione scaricata: Versione " + file.version, err);
                        }
                    }

                    //I20-1240: le fasi delle sequenze del fix foto di questo file non sono del momento standard.
                    cssSequenzaOperazioni.registraFasiDelFile(file);
                    var ficoArea = ficoProcess.getAreaLavorazioneCorrente();
                    if(ficoArea==null){
                        messaggioUtente("Code CSF-03: Non è stata trovata l'area di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                        result = {
                            esito: false,
                            mappaBoxOriginale: null,
                            box: box
                        }
                        return box;
                    }

                    var currentArea = ficoArea.sigla;

                    var ficoCanale = canaleDellaGrafica();
                    if(ficoCanale==null){
                        messaggioUtente("Code CSF-04: Non è stato trovato il canale di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                        result = {
                            esito: false,
                            mappaBoxOriginale: null,
                            box: box
                        }
                        return box;
                    }

                    var currentCanale = ficoCanale.sigla;

                    var kitTipoLavorazione = ficoProcess.getTipoLavorazioneCorrente();
                    if(kitTipoLavorazione==null || kitTipoLavorazione == 0){
                        messaggioUtente("Code CSF-05: Non è stato trovato il tipo di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                        result = {
                            esito: false,
                            mappaBoxOriginale: null,
                            box: box
                        }
                        return box;
                    }

                    var ficoFormato = ficoProcess.getFormatoLavorazioneCorrente();
                    if(ficoFormato==null){
                        messaggioUtente("Code CSF-06: Non è stato trovato il formato di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                        result = {
                            esito: false,
                            mappaBoxOriginale: null,
                            box: box
                        }
                        return box;
                    }

                    var kitFormato = ficoFormato.codice;

                    //cerchiamo in file.modificheCssPerKit un elemento con area e canale uguali a quelli correnti
                    var fileModifiche = file.modificheCssPerKit.find(el => el.kit.areeValide != null && el.kit.areeValide.includes(currentArea) && el.kit.canaliValidi != null && el.kit.canaliValidi.includes(currentCanale) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                    //se non lo troviamo proviamo a cercare solo per area
                    if (!fileModifiche) {
                        fileModifiche = file.modificheCssPerKit.find(el => el.kit.areeValide != null && el.kit.areeValide.includes(currentArea) && (el.kit.canaliValidi == null || el.kit.canaliValidi.length === 0) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0) );
                    }
                    //se non lo troviamo proviamo a cercare solo per canale
                    if (!fileModifiche) {
                        fileModifiche = file.modificheCssPerKit.find(el => (el.kit.areeValide == null || el.kit.areeValide.length === 0) && el.kit.canaliValidi != null && el.kit.canaliValidi.includes(currentCanale) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0) );
                    }
                    //se non lo troviamo prendiamo quello di default (area e canale vuoti)
                    //if (!fileModifiche) {
                    var fileModificheDef = file.modificheCssPerKit.find(el => (el.kit.areeValide == null || el.kit.areeValide.length === 0) && (el.kit.canaliValidi == null || el.kit.canaliValidi.length === 0) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0) );
                    //}
                    if(!fileModifiche){
                        fileModifiche = fileModificheDef;
                    }

                    //se non c'è mandiamo un errore perchè non sono state inserite nell'external source nessuna modifica css
                    if (!fileModifiche) {
                        if(kitFormato != null){
                            console.error("Code CSF-07: Non sono state trovate modifiche css per l'area " + currentArea + ", il canale " + currentCanale + " e il formato " + kitFormato + " e non è stato definito un default.");
                            messaggioUtente("Code CSF-07: Non sono state trovate modifiche css per l'area " + currentArea + ", il canale " + currentCanale + " e il formato " + kitFormato + " e non è stato definito un default.", "error");
                            return box;
                        }
                        console.error("Code CSF-07: Non sono state trovate modifiche css per l'area " + currentArea + " e il canale " + currentCanale + " e non è stato definito un default.");
                        messaggioUtente("Code CSF-07: Non sono state trovate modifiche css per l'area " + currentArea + " e il canale " + currentCanale + " e non è stato definito un default.", "error");
                        return box;
                    }
                    

                    var DB = fileModifiche ? fileModifiche.operazioniPerBox : null;
                    var DBDefault = fileModificheDef ? fileModificheDef.operazioniPerBox : null;
                    //I20-1026: le stesse sovrastrutture del ridimensionamento.
                    me.boundsFormaCorrente = boundsBoxImpaginato;
                    DB = me.applicaSovrastrutture(DB, fileModifiche, box, itemRef);
                    DBDefault = fileModificheDef === fileModifiche ? DB : me.applicaSovrastrutture(DBDefault, fileModificheDef, box, itemRef);

                    me.memorizzaContestoCss(box, boundsBoxImpaginato, mappaBoxOriginale, itemRef, DB, DBDefault);

                    var DBMomento = cssSequenzaOperazioni.filtraDBPerMomento(DB, momento);
                    var DBDefaultMomento = cssSequenzaOperazioni.filtraDBPerMomento(DBDefault, momento);

                    me.preparaSegnalazioniConflitti(box, DB, DBDefault);
                    box = me.allineamenti(box, boundsBoxImpaginato, mappaBoxOriginale, itemRef, DBMomento, DBDefaultMomento);
                    //Dopo gli allineamenti: le copie derivano dalla posizione definitiva degli elementi.
                    box = me.applicaComposizioneBox(box, mappaBoxOriginale, itemRef, DB, DBDefault);
                    return box;
                });
            }
            else{
                var file = readFile(Utility.percorsoDati("allineamenti.json"));
                if (!file) {
                    console.error("Non è stato possibile leggere il file di allineamenti in locale. Operazione annullata.");
                    return;
                }

                //I20-1240: le fasi delle sequenze del fix foto di questo file non sono del momento standard.
                cssSequenzaOperazioni.registraFasiDelFile(file);
                var ficoArea = ficoProcess.getAreaLavorazioneCorrente();
                if (ficoArea == null) {
                    messaggioUtente("Code CSF-03: Non è stata trovata l'area di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                    result = {
                        esito: false,
                        mappaBoxOriginale: null,
                        box: box
                    }
                    return box;
                }

                var currentArea = ficoArea.sigla;

                var ficoCanale = canaleDellaGrafica();
                if (ficoCanale == null) {
                    messaggioUtente("Code CSF-04: Non è stato trovato il canale di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                    result = {
                        esito: false,
                        mappaBoxOriginale: null,
                        box: box
                    }
                    return box;
                }

                var currentCanale = ficoCanale.sigla;

                var kitTipoLavorazione = ficoProcess.getTipoLavorazioneCorrente();
                if (kitTipoLavorazione == null || kitTipoLavorazione == 0) {
                    messaggioUtente("Code CSF-05: Non è stato trovato il tipo di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                    result = {
                        esito: false,
                        mappaBoxOriginale: null,
                        box: box
                    }
                    return box;
                }

                var ficoFormato = ficoProcess.getFormatoLavorazioneCorrente();
                if (ficoFormato == null) {
                    messaggioUtente("Code CSF-06: Non è stato trovato il formato di lavorazione corrente. Impossibile procedere con il ridimensionamento CSS.", "error");
                    result = {
                        esito: false,
                        mappaBoxOriginale: null,
                        box: box
                    }
                    return box;
                }

                var kitFormato = ficoFormato.codice;

                //cerchiamo in file.modificheCssPerKit un elemento con area e canale uguali a quelli correnti
                var fileModifiche = file.modificheCssPerKit.find(el => el.kit.areeValide != null && el.kit.areeValide.includes(currentArea) && el.kit.canaliValidi != null && el.kit.canaliValidi.includes(currentCanale) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                //se non lo troviamo proviamo a cercare solo per area
                if (!fileModifiche) {
                    fileModifiche = file.modificheCssPerKit.find(el => el.kit.areeValide != null && el.kit.areeValide.includes(currentArea) && (el.kit.canaliValidi == null || el.kit.canaliValidi.length === 0) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                }
                //se non lo troviamo proviamo a cercare solo per canale
                if (!fileModifiche) {
                    fileModifiche = file.modificheCssPerKit.find(el => (el.kit.areeValide == null || el.kit.areeValide.length === 0) && el.kit.canaliValidi != null && el.kit.canaliValidi.includes(currentCanale) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                }
                //se non lo troviamo prendiamo quello di default (area e canale vuoti)
                // if (!fileModifiche) {
                //     fileModifiche = file.modificheCssPerKit.find(el => (el.kit.areeValide == null || el.kit.areeValide.length === 0) && (el.kit.canaliValidi == null || el.kit.canaliValidi.length === 0) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0));
                // }

                var fileModificheDef = file.modificheCssPerKit.find(el => (el.kit.areeValide == null || el.kit.areeValide.length === 0) && (el.kit.canaliValidi == null || el.kit.canaliValidi.length === 0) && (el.kit.kitTipoLavorazioniValide == null || el.kit.kitTipoLavorazioniValide.includes(kitTipoLavorazione) || el.kit.kitTipoLavorazioniValide.length === 0) && (el.kit.kitFormatiValidi == null || el.kit.kitFormatiValidi.includes(kitFormato) || el.kit.kitFormatiValidi.length === 0));
                
                if (!fileModifiche) {
                    fileModifiche = fileModificheDef;
                }

                //se non c'è mandiamo un errore perchè non sono state inserite nell'external source nessuna modifica css
                if (!fileModifiche) {
                    if (kitFormato != null) {
                        console.error("Code CSF-07: Non sono state trovate modifiche css per l'area " + currentArea + ", il canale " + currentCanale + " e il formato " + kitFormato + " e non è stato definito un default.");
                        messaggioUtente("Code CSF-07: Non sono state trovate modifiche css per l'area " + currentArea + ", il canale " + currentCanale + " e il formato " + kitFormato + " e non è stato definito un default.", "error");
                        return box;
                    }
                    console.error("Code CSF-07: Non sono state trovate modifiche css per l'area " + currentArea + " e il canale " + currentCanale + " e non è stato definito un default.");
                    messaggioUtente("Code CSF-07: Non sono state trovate modifiche css per l'area " + currentArea + " e il canale " + currentCanale + " e non è stato definito un default.", "error");
                    return box;
                }

                var DB = fileModifiche ? fileModifiche.operazioniPerBox : null;
                var DBDefault = fileModificheDef ? fileModificheDef.operazioniPerBox : null;
                //I20-1026: le stesse sovrastrutture del ridimensionamento.
                me.boundsFormaCorrente = boundsBoxImpaginato;
                DB = me.applicaSovrastrutture(DB, fileModifiche, box, itemRef);
                DBDefault = fileModificheDef === fileModifiche ? DB : me.applicaSovrastrutture(DBDefault, fileModificheDef, box, itemRef);

                //Il contesto resta a disposizione dei passaggi successivi: la scelta dello spazio
                //foto e le operazioni del momento dopoFixFoto non rileggono il file per ogni box.
                me.memorizzaContestoCss(box, boundsBoxImpaginato, mappaBoxOriginale, itemRef, DB, DBDefault);

                var DBMomento = cssSequenzaOperazioni.filtraDBPerMomento(DB, momento);
                var DBDefaultMomento = cssSequenzaOperazioni.filtraDBPerMomento(DBDefault, momento);

                me.preparaSegnalazioniConflitti(box, DB, DBDefault);
                box = me.allineamenti(box, boundsBoxImpaginato, mappaBoxOriginale, itemRef, DBMomento, DBDefaultMomento);
                //Dopo gli allineamenti: le copie derivano dalla posizione definitiva degli elementi.
                box = me.applicaComposizioneBox(box, mappaBoxOriginale, itemRef, DB, DBDefault);
                return box;
            }
        }
        catch (error) {
            console.error("Errore nell'applicazione del CSS alla box " + box.label);
            console.error(error);
        }

        return box;
    },

    /// I gruppi di allineamento che valgono per questo box, nell'ordine di applicazione, con la
    /// gerarchia a quattro livelli: kit e box, kit e default, default e box, default e default. Un
    /// gruppo di un livello generico si salta se uno piu' specifico con lo stesso nome vale per il
    /// box, senza condizioni o con condizioni vere; un gruppo con condizioni false si salta.
    /// Era il preambolo di allineamenti; da qui lo legge anche il rientro nella cella dopo il
    /// ridimensionamento, per spostare un gruppo intero. null se il box non ha regole ne' un default.
    gruppiDiAllineamentoDelBox(box, mappaBoxOriginale, itemRef, DBallineamenti, DBDefault) {
        var meccanica = box.label;
        var elementAllineamento = DBallineamenti ? DBallineamenti.find(el => el.nomiBox.includes(meccanica)) : null;
        var elementAllineamentoDefault = DBallineamenti ? DBallineamenti.find(el => el.nomiBox.length == 0) : null;
        var elementDefaultAllineamento = DBDefault ? DBDefault.find(el => el.nomiBox.includes(meccanica)) : null;
        var elementDefaultAllineamentoDefault = DBDefault ? DBDefault.find(el => el.nomiBox.length == 0) : null;

        if (!elementAllineamento && !elementAllineamentoDefault) {
            return null;
        }

        var listAllineamenti = [];

        if (elementDefaultAllineamentoDefault) {
            for (var i = 0; i < elementDefaultAllineamentoDefault.allineamenti.length; i++) {
                var allineamentoSingolo = elementDefaultAllineamentoDefault.allineamenti[i];

                //cerchiamo se il NomeGruppo è presente in elementDefaultAllineamento, elementAllineamentoDefault o elementAllineamento, se c'è per ora saltiamo
                if (elementDefaultAllineamento || elementAllineamentoDefault || elementAllineamento) {
                    var allineamentiPossibili = [];

                    if (elementDefaultAllineamento) {
                        allineamentiPossibili = allineamentiPossibili.concat(elementDefaultAllineamento.allineamenti.filter(el => el.nomeGruppo == allineamentoSingolo.nomeGruppo));
                    }

                    if (elementAllineamentoDefault) {
                        allineamentiPossibili = allineamentiPossibili.concat(elementAllineamentoDefault.allineamenti.filter(el => el.nomeGruppo == allineamentoSingolo.nomeGruppo));
                    }

                    if (elementAllineamento) {
                        allineamentiPossibili = allineamentiPossibili.concat(elementAllineamento.allineamenti.filter(el => el.nomeGruppo == allineamentoSingolo.nomeGruppo));
                    }

                    if (allineamentiPossibili.length > 0) {
                        var skip = false;
                        for (var k = 0; k < allineamentiPossibili.length; k++) {
                            var allineamentoEl = allineamentiPossibili[k];
                            //controlliamo se l'elemento corrispondente ha condizioni, se le ha le controlliamo
                            if (allineamentoEl.listSetCondizioni && allineamentoEl.listSetCondizioni.length > 0) {
                                if (this.checkAllConditions(mappaBoxOriginale, itemRef, allineamentoEl.listSetCondizioni, box)) {
                                    //le condizioni sono rispettate, saltiamo l'allineamento di default
                                    skip = true;
                                    break;
                                }
                            }
                            else {
                                //non ha condizioni, saltiamo l'allineamento di default
                                skip = true;
                                break;
                            }
                        }
                        if (skip) {
                            continue;
                        }
                    }
                }

                //controlliamo le condizioni se ci sono, se non sono rispettate saltiamo questo allineamento
                if (allineamentoSingolo.listSetCondizioni && allineamentoSingolo.listSetCondizioni.length > 0) {
                    if (!this.checkAllConditions(mappaBoxOriginale, itemRef, allineamentoSingolo.listSetCondizioni, box)) {
                        //le condizioni non sono rispettate, saltiamo questo allineamento
                        continue;
                    }
                }

                listAllineamenti.push(allineamentoSingolo);

            }
        }

        //ripetiamo per elementAllineamento se esiste
        if (elementDefaultAllineamento) {
            for (var i = 0; i < elementDefaultAllineamento.allineamenti.length; i++) {
                var allineamentoSingolo = elementDefaultAllineamento.allineamenti[i];

                //lo controlliamo in elementAllineamento e elementAllineamentoDefault, se c'è per ora saltiamo
                if (elementAllineamento || elementAllineamentoDefault) {
                    var allineamentiPossibili = [];

                    if (elementAllineamento) {
                        allineamentiPossibili = allineamentiPossibili.concat(elementAllineamento.allineamenti.filter(el => el.nomeGruppo == allineamentoSingolo.nomeGruppo));
                    }

                    if (elementAllineamentoDefault) {
                        allineamentiPossibili = allineamentiPossibili.concat(elementAllineamentoDefault.allineamenti.filter(el => el.nomeGruppo == allineamentoSingolo.nomeGruppo));
                    }

                    if (allineamentiPossibili.length > 0) {
                        var skip = false;
                        for (var k = 0; k < allineamentiPossibili.length; k++) {
                            var allineamentoEl = allineamentiPossibili[k];
                            //controlliamo se l'elemento corrispondente ha condizioni, se le ha le controlliamo
                            if (allineamentoEl.listSetCondizioni && allineamentoEl.listSetCondizioni.length > 0) {
                                if (this.checkAllConditions(mappaBoxOriginale, itemRef, allineamentoEl.listSetCondizioni, box)) {
                                    //le condizioni sono rispettate, saltiamo l'allineamento di default
                                    skip = true;
                                    break;
                                }
                            }
                            else {
                                //non ha condizioni, saltiamo l'allineamento di default
                                skip = true;
                                break;
                            }
                        }
                        if (skip) {
                            continue;
                        }
                    }
                }

                //controlliamo le condizioni se ci sono, se non sono rispettate saltiamo questo allineamento
                if (allineamentoSingolo.listSetCondizioni && allineamentoSingolo.listSetCondizioni.length > 0) {
                    if (!this.checkAllConditions(mappaBoxOriginale, itemRef, allineamentoSingolo.listSetCondizioni, box)) {
                        //le condizioni non sono rispettate, saltiamo questo allineamento
                        continue;
                    }
                }

                listAllineamenti.push(allineamentoSingolo);
            }
        }




        if (elementAllineamentoDefault) {
            for (var i = 0; i < elementAllineamentoDefault.allineamenti.length; i++) {
                var allineamentoSingolo = elementAllineamentoDefault.allineamenti[i];

                //cerchiamo se il NomeGruppo è presente in elementAllineamento, se c'è per ora saltiamo
                if (elementAllineamento) {
                    var allineamentoElemento = elementAllineamento.allineamenti.filter(el => el.nomeGruppo == allineamentoSingolo.nomeGruppo);

                    if (allineamentoElemento.length > 0) {
                        var skip = false;
                        for (var k = 0; k < allineamentoElemento.length; k++) {
                            var allineamentoEl = allineamentoElemento[k];
                            //controlliamo se l'elemento corrispondente in elementAllineamento ha condizioni, se le ha le controlliamo
                            if (allineamentoEl.listSetCondizioni && allineamentoEl.listSetCondizioni.length > 0) {
                                if (this.checkAllConditions(mappaBoxOriginale, itemRef, allineamentoEl.listSetCondizioni, box)) {
                                    //le condizioni sono rispettate, saltiamo l'allineamento di default
                                    skip = true;
                                    break;
                                }
                            }
                            else {
                                //non ha condizioni, saltiamo l'allineamento di default
                                skip = true;
                                break;
                            }
                        }
                        if (skip) {
                            continue;
                        }
                    }
                }

                //controlliamo le condizioni se ci sono, se non sono rispettate saltiamo questo allineamento
                if (allineamentoSingolo.listSetCondizioni && allineamentoSingolo.listSetCondizioni.length > 0) {
                    if (!this.checkAllConditions(mappaBoxOriginale, itemRef, allineamentoSingolo.listSetCondizioni, box)) {
                        //le condizioni non sono rispettate, saltiamo questo allineamento
                        continue;
                    }
                }

                listAllineamenti.push(allineamentoSingolo);

            }
        }

        //ripetiamo per elementAllineamento se esiste
        if (elementAllineamento) {
            for (var i = 0; i < elementAllineamento.allineamenti.length; i++) {
                var allineamentoSingolo = elementAllineamento.allineamenti[i];


                //controlliamo le condizioni se ci sono, se non sono rispettate saltiamo questo allineamento
                if (allineamentoSingolo.listSetCondizioni && allineamentoSingolo.listSetCondizioni.length > 0) {
                    if (!this.checkAllConditions(mappaBoxOriginale, itemRef, allineamentoSingolo.listSetCondizioni, box)) {
                        //le condizioni non sono rispettate, saltiamo questo allineamento
                        continue;
                    }
                }

                listAllineamenti.push(allineamentoSingolo);

            }
        }

        //ordiniamo la listAllineamenti usando .ordine come chiave
        listAllineamenti.sort((a, b) => a.ordine - b.ordine);
        return listAllineamenti;
    },

    /// Cerca le regole di allineamento del box per meccanica, con la gerarchia a due livelli
    /// - cliente prima, default poi - e le applica gruppo per gruppo.
    allineamenti(box, boundsBoxImpaginato, mappaBoxOriginale, itemRef, DBallineamenti, DBDefault) {
        //leggiamo la label del box per capire che meccanica è
        //cerchiamo nel DB l'elemento la cui variabile nomiBox contiene la meccanica

        var meccanica = box.label;
        var elementAllineamento = DBallineamenti ? DBallineamenti.find(el => el.nomiBox.includes(meccanica)) : null;
        var elementAllineamentoDefault = DBallineamenti ? DBallineamenti.find(el => el.nomiBox.length == 0) : null;
        var elementDefaultAllineamento = DBDefault ? DBDefault.find(el => el.nomiBox.includes(meccanica)) : null;
        var elementDefaultAllineamentoDefault = DBDefault ? DBDefault.find(el => el.nomiBox.length == 0) : null;

        if (!elementAllineamento && !elementAllineamentoDefault) {
            console.error("Non è stato trovato nessun allineamento per la meccanica " + meccanica + " e l'allineamento di default non è definito");
            return box;
        }

        var listAllineamenti = this.gruppiDiAllineamentoDelBox(box, mappaBoxOriginale, itemRef, DBallineamenti, DBDefault) || [];

        for (var i = 0; i < listAllineamenti.length; i++) {
            var allineamentoSingolo = listAllineamenti[i];
            var gruppoElementi = [];
            var isItemLinkGruppo = false;

            for (var j = 0; j < allineamentoSingolo.gruppoEtichette.length; j++) {
                var labelElemento = allineamentoSingolo.gruppoEtichette[j];

                if (/\[itemLink\]$/i.test(labelElemento)) {
                    isItemLinkGruppo = true;
                }

                var regex = this.makeRegexFromGroupName(labelElemento);
                for (var key in mappaBoxOriginale) {
                    if (regex.test(key)) {
                        gruppoElementi.push(mappaBoxOriginale[key]);
                    }
                }
            }

            if (isItemLinkGruppo && allineamentoSingolo.gruppoEtichette.length > 1) {
                // allineamento non valido per un itemLink
                isItemLinkGruppo = false;
            }

            //I20-1102: un gruppo a slot mette i suoi elementi nei riquadri del modello. Se il box non
            //ne ha nessuno, il gruppo prosegue come gruppo a livelli, con le sue ancore.
            if (allineamentoSingolo.slot != null && this.allineaASlot(box, allineamentoSingolo, gruppoElementi, mappaBoxOriginale, itemRef)) {
                if (allineamentoSingolo.finalFit && allineamentoSingolo.finalFit.length > 0) {
                    this.finalFit(mappaBoxOriginale, allineamentoSingolo.finalFit);
                }
                box = this.fixOverflowFromBox(boundsBoxImpaginato, box, mappaBoxOriginale, [allineamentoSingolo]);
                continue;
            }

            //I20-1113: con bloccoUnico gli elementi non si ricompongono per livelli: restano dove sono e
            //ancore, agganci ed evita traccia li spostano tutti insieme, come un blocco solo.
            let listGruppoAllineamento = allineamentoSingolo.bloccoUnico === true
                ? this.gruppoInBlocco(gruppoElementi)
                : this.AllineamentoInternoGruppo(
                    box,
                    allineamentoSingolo.nomeGruppo,
                    gruppoElementi, // Create a deep copy to avoid modifying the original structure
                    JSON.parse(JSON.stringify(allineamentoSingolo.ordinamentoLivelli)),
                    allineamentoSingolo.letturaLivelli,
                    allineamentoSingolo.spacingLivelli,
                    mappaBoxOriginale, // Create a deep copy to avoid modifying the original structure
                    itemRef
                );
            let allineamentiRiusciti = {
                x: false,
                y: false
            };
            if (allineamentoSingolo.followAnchor != null && allineamentoSingolo.followAnchor.length > 0) {
                allineamentiRiusciti = this.FollowAnchorGruppo(mappaBoxOriginale, listGruppoAllineamento, allineamentoSingolo.followAnchor, elementAllineamento, elementAllineamentoDefault, elementDefaultAllineamento, elementDefaultAllineamentoDefault, itemRef, box, isItemLinkGruppo);
            }

            //I20-1054: i lati della traccia da evitare si leggono dall'ancora statica prima di applicarla,
            //con le stesse condizioni e sapendo quali assi ha gia' allineato l'ancora che segue.
            let latiTracciaBase = this.latiTracciaBase(allineamentoSingolo.staticAnchor, allineamentiRiusciti,
                listSetCondizioni => this.checkAllConditions(mappaBoxOriginale, itemRef, listSetCondizioni, box));

            if (allineamentoSingolo.staticAnchor != null && allineamentoSingolo.staticAnchor.length > 0) {
                allineamentiRiusciti = this.followStaticAnchor(box, listGruppoAllineamento, allineamentoSingolo.staticAnchor, mappaBoxOriginale, itemRef, allineamentiRiusciti, isItemLinkGruppo);
            }

            //TASK-b4b2614f: chi la regola ha appena posizionato non e' piu' nella posizione forzata dal
            //rientro in griglia, anche se ci torna; se la regola lo rimette fuori, il fixOverflowFromBox
            //qui sotto lo annota di nuovo.
            this.scartaSpostamentiRicollocati(gruppoElementi, allineamentiRiusciti, allineamentoSingolo.nomeGruppo);

            if (allineamentoSingolo.finalFit && allineamentoSingolo.finalFit.length > 0) {
                this.finalFit(mappaBoxOriginale, allineamentoSingolo.finalFit);
            }

            if (allineamentoSingolo.evitaTracciaAllineamento && allineamentoSingolo.evitaTracciaAllineamento.evitaTracciaBase) {
                this.fixCollisioneTracciaBase(box, listGruppoAllineamento, allineamentoSingolo.evitaTracciaAllineamento, latiTracciaBase);
            }

            box = this.fixOverflowFromBox(boundsBoxImpaginato, box, mappaBoxOriginale, [allineamentoSingolo]);

        }

        return box;
    },

    /// I20-1102: esegue un gruppo a slot (cssFramework/slot.js). Gli elementi presenti e visibili del
    /// gruppo, nell'ordine dei suoi livelli, vanno nei riquadri delle cornici presenti nel box, nel
    /// loro ordine: centro su centro, e con la misura del riquadro in modalita' posizioneEDimensione.
    /// Quelli in piu' vanno in alto a destra nel box, e il bollino lo dice. Poi i riquadri da
    /// rimuovere si tolgono, pieni o vuoti. Falso, senza toccare niente, se il box non ha nessuna
    /// delle cornici: allora il gruppo si allinea a livelli, come senza slot.
    allineaASlot(box, allineamento, gruppoElementi, mappaBoxOriginale, itemRef) {
        const slot = allineamento.slot;
        const cornici = (Array.isArray(slot.cornici) ? slot.cornici : [])
            .map(nome => ({ nome: nome, voce: mappaBoxOriginale[nome] }))
            .filter(c => c.voce != null && !c.voce.eliminato && c.voce.item != null && c.voce.item.isValid)
            .map(c => ({ nome: c.nome, bounds: c.voce.item.geometricBounds }));
        if (cornici.length === 0) {
            return false;
        }

        //I livelli con condizioni non vere non contano, come in AllineamentoInternoGruppo.
        const livelli = (allineamento.ordinamentoLivelli || []).filter(livello =>
            !(livello.listSetCondizioni && livello.listSetCondizioni.length > 0) ||
            this.checkAllConditions(mappaBoxOriginale, itemRef, livello.listSetCondizioni, box));
        const nomiCornici = new Set(cornici.map(c => c.nome));
        const presenti = [];
        (gruppoElementi || []).forEach(voce => {
            if (voce == null || voce.eliminato || voce.item == null || !voce.item.isValid || voce.item.visible === false) {
                return;
            }
            const chiave = Utility.parseLabel(voce.label);
            if (nomiCornici.has(chiave) || presenti.some(p => p.chiave === chiave)) {
                return;
            }
            presenti.push({ chiave: chiave, voce: voce, bounds: voce.item.geometricBounds });
        });
        const elementi = cssSlot.elementiInOrdine(livelli, presenti, (etichetta, chiave) => this.makeRegexFromGroupName(etichetta).test(chiave));

        //Le eccezioni del gruppo: alcuni elementi vanno nello slot con modalita' e allineamento
        //orizzontale propri, sotto le loro condizioni (box, formato del kit...). Vale la prima valida.
        elementi.forEach(elemento => {
            const eccezione = cssSlot.eccezioneDi(slot.eccezioni, elemento.chiave,
                (etichetta, chiave) => this.makeRegexFromGroupName(etichetta).test(chiave),
                listSetCondizioni => this.checkAllConditions(mappaBoxOriginale, itemRef, listSetCondizioni, box));
            if (eccezione != null) {
                elemento.modalita = eccezione.modalita || slot.modalita;
                elemento.allineamentoOrizzontale = eccezione.allineamentoOrizzontale || "";
            }
        });

        const piano = cssSlot.pianifica(cornici, elementi, slot.modalita, box.geometricBounds);
        const daElemento = new Map(elementi.map(e => [e.chiave, e.voce]));
        const piazza = (chiave, bounds, ridimensiona) => {
            const voce = daElemento.get(chiave);
            try {
                if (ridimensiona) {
                    voce.item.geometricBounds = bounds;
                }
                else {
                    const attuali = voce.item.geometricBounds;
                    voce.item.move(undefined, [bounds[1] - attuali[1], bounds[0] - attuali[0]]);
                }
                voce.bounds = cssSlot.boundsRelativi(voce.item.geometricBounds, box.geometricBounds);
            }
            catch (e) {
                console.error("Code CSF-25 Elemento " + chiave + " non piazzato nel gruppo a slot " + allineamento.nomeGruppo + ": " + e);
            }
        };
        const modalitaPerElemento = new Map(elementi.map(e => [e.chiave, cssSlot.modalitaDi(e, slot.modalita)]));
        piano.assegnati.forEach(a => piazza(a.chiave, a.bounds, modalitaPerElemento.get(a.chiave) === cssSlot.MODALITA_POSIZIONE_E_DIMENSIONE));
        piano.inEccesso.forEach(a => piazza(a.chiave, a.bounds, false));

        if (piano.inEccesso.length > 0) {
            addSegnalazione("Code CSF-24 Gruppo " + allineamento.nomeGruppo + ": " + elementi.length + " elementi per " + cornici.length + " slot, "
                + piano.inEccesso.map(e => e.chiave).join(", ") + " in alto a destra nel box", "warning", 2, true, ["CSF-24", "orange"], "slot_in_eccesso_" + allineamento.nomeGruppo);
        }

        //I riquadri si tolgono tutti, anche quelli rimasti vuoti.
        cssSlot.corniciDaRimuovere(slot).forEach(etichetta => {
            const regex = this.makeRegexFromGroupName(etichetta);
            for (var key in mappaBoxOriginale) {
                const voce = mappaBoxOriginale[key];
                if (regex.test(key) && voce != null && !voce.eliminato && voce.item != null && voce.item.isValid) {
                    try {
                        voce.item.remove();
                    }
                    catch (e) {
                        console.error("Code CSF-25 Riquadro " + key + " del gruppo a slot " + allineamento.nomeGruppo + " non rimosso: " + e);
                    }
                }
            }
        });
        this.updateMap(mappaBoxOriginale);
        //TASK-b4b2614f: gli slot posizionano i loro elementi su tutti e due gli assi: non sono piu'
        //nella posizione forzata dal rientro in griglia, e il rientro che segue la regola li riannota.
        this.scartaSpostamentiRicollocati(gruppoElementi, { x: true, y: true }, allineamento.nomeGruppo);
        return true;
    },

    /// Fa seguire un gruppo a un altro. La struttura dell'ancora e' descritta qui sotto: per
    /// ogni asse la distanza da tenere, il lato del bersaglio a cui avvicinarsi, il proprio
    /// lato di riferimento e se fermarsi in caso di collisione.
    FollowAnchorGruppo(mappaBoxOriginale, gruppoAllineamento, anchor, elementAllineamento, elementAllineamentoDefault, elementDefaultAllineamento, elementDefaultAllineamentoDefault, itemRef, box, isItemLinkGruppo) {
        //struttura di un anchor
        // followAnchor: [{
        //     nomiGruppiSeguiti: ["id"], //il nome del gruppo che viene seguito, può essere anche il nome di una label, in quel caso viene seguita quella label
        //     XAnchor:{
        //         distance: 0, //la distanza orizzontale in mm che deve essere mantenuta tra la y del gruppo corrente e la y del gruppo seguito.
        //         allineaAlLato: "left", //ha due valori (left-right-middle). Indica il lato del gruppo target al quale ci avviciniamo
        //         allineaLato: "left", //I valori sono (left-right-middle). Indica il lato di riferimento del gruppo in allineamento
        //         stopOnCollision: true, //Quando si fa il follow ci si ferma in anticipo in caso di collisione
        //     YAnchor:{
        //         distance: 0, //la distanza orizzontale in mm che deve essere mantenuta tra la y del gruppo corrente e la y del gruppo seguito.
        //         allineaAlLato: "top", //ha due valori (top-down-middle). Indica il lato del gruppo target al quale ci avviciniamo
        //         allineaLato: "top", //I valori sono (top-down-middle). Indica il lato di riferimento del gruppo in allineamento
        //         stopOnCollision: true, //Quando si fa il follow ci si ferma in anticipo in caso di collisione
        //     },
        //     condition: {}
        //     priority: "x", //indica se la priorità è sulla x o sulla y, se non specificato o il valore non è valido viene considerata la x
        // }]

        var allineamentoRiuscito = {
            x: false,
            y: false
        };

        if(gruppoAllineamento.length == 0){
            return allineamentoRiuscito;
        }

        //scorriamo uno ad uno gli anchor
        for (var a = 0; a < anchor.length; a++) {
            var singleAnchor = anchor[a];

            //controlliamo se la lista dei nomi dei gruppi seguiti contiene elementi, se non c'è saltiamo
            if (!singleAnchor.nomiGruppiSeguiti || singleAnchor.nomiGruppiSeguiti.length == 0) {
                continue;
            }

            //controlliamo le condizioni
            if (singleAnchor.listSetCondizioni && singleAnchor.listSetCondizioni.length > 0) {
                if (!this.checkAllConditions(mappaBoxOriginale, itemRef, singleAnchor.listSetCondizioni, box)) {
                    //le condizioni non sono rispettate, saltiamo questo anchor
                    continue;
                }
            }



            var gruppoSeguito = [];


            //scorriamo uno ad uno i nomi dei gruppi seguiti, per ognuno proviamo a cercarlo prima in nel DBallineamenti, se non c'è proviamo a cercarlo come label in mappaBoxOriginale
            for (var n = 0; n < singleAnchor.nomiGruppiSeguiti.length; n++) {
                var nomeGruppoSeguito = singleAnchor.nomiGruppiSeguiti[n];

                //cerchiamo il gruppo nel DBallineamenti
                var allineamentoSeguito = null;
                var allineamentiPossibili = [];

                if (elementAllineamento) {
                    allineamentiPossibili = elementAllineamento.allineamenti.filter(a => {
                        var regex = this.makeRegexFromGroupName(nomeGruppoSeguito);
                        return regex.test(a.nomeGruppo);
                    });
                }

                //controlliamo le condizioni dell'allineamento seguito
                if (allineamentiPossibili && allineamentiPossibili.length > 0) {
                    for (var ap = 0; ap < allineamentiPossibili.length; ap++) {
                        var possibile = allineamentiPossibili[ap];
                        if (possibile.listSetCondizioni && possibile.listSetCondizioni.length > 0) {
                            if (this.checkAllConditions(mappaBoxOriginale, itemRef, possibile.listSetCondizioni, box)) {
                                allineamentoSeguito = possibile;
                                break;
                            }
                        }
                        else{
                            allineamentoSeguito = possibile;
                            break;
                        }
                    }
                }

                allineamentiPossibili = [];

                if (!allineamentoSeguito && elementAllineamentoDefault) {
                    allineamentiPossibili = elementAllineamentoDefault.allineamenti.filter(a => {
                        var regex = this.makeRegexFromGroupName(nomeGruppoSeguito);
                        return regex.test(a.nomeGruppo);
                    });
                }

                //controlliamo le condizioni dell'allineamento seguito di default
                if (allineamentiPossibili && allineamentiPossibili.length > 0) {
                    for (var ap = 0; ap < allineamentiPossibili.length; ap++) {
                        var possibile = allineamentiPossibili[ap];
                        if (possibile.listSetCondizioni && possibile.listSetCondizioni.length > 0) {
                            if (this.checkAllConditions(mappaBoxOriginale, itemRef, possibile.listSetCondizioni, box)) {
                                allineamentoSeguito = possibile;
                                break;
                            }
                        }
                        else{
                            allineamentoSeguito = possibile;
                            break;
                        }
                    }
                }

                allineamentiPossibili = [];

                if (!allineamentoSeguito && elementDefaultAllineamento) {
                    allineamentiPossibili = elementDefaultAllineamento.allineamenti.filter(a => {
                        var regex = this.makeRegexFromGroupName(nomeGruppoSeguito);
                        return regex.test(a.nomeGruppo);
                    });
                }

                //controlliamo le condizioni dell'allineamento seguito di default del default
                if (allineamentiPossibili && allineamentiPossibili.length > 0) {
                    for (var ap = 0; ap < allineamentiPossibili.length; ap++) {
                        var possibile = allineamentiPossibili[ap];
                        if (possibile.listSetCondizioni && possibile.listSetCondizioni.length > 0) {
                            if (this.checkAllConditions(mappaBoxOriginale, itemRef, possibile.listSetCondizioni, box)) {
                                allineamentoSeguito = possibile;
                                break;
                            }
                        }
                        else{
                            allineamentoSeguito = possibile;
                            break;
                        }
                    }
                }

                allineamentiPossibili = [];

                if (!allineamentoSeguito && elementDefaultAllineamentoDefault) {
                    allineamentiPossibili = elementDefaultAllineamentoDefault.allineamenti.filter(a => {
                        var regex = this.makeRegexFromGroupName(nomeGruppoSeguito);
                        return regex.test(a.nomeGruppo);
                    });
                }

                //controlliamo le condizioni dell'allineamento seguito di default del default
                if (allineamentiPossibili && allineamentiPossibili.length > 0) {
                    for (var ap = 0; ap < allineamentiPossibili.length; ap++) {
                        var possibile = allineamentiPossibili[ap];
                        if (possibile.listSetCondizioni && possibile.listSetCondizioni.length > 0) {
                            if (this.checkAllConditions(mappaBoxOriginale, itemRef, possibile.listSetCondizioni, box)) {
                                allineamentoSeguito = possibile;
                                break;
                            }
                        }
                        else{
                            allineamentoSeguito = possibile;
                            break;
                        }
                    }
                }

                if (allineamentoSeguito) {
                    for (var i = 0; i < allineamentoSeguito.gruppoEtichette.length; i++) {
                        var etichetta = allineamentoSeguito.gruppoEtichette[i];
                        // cerchiamo l'elemento in mappaBoxOriginale e se non è eliminato lo mettiamo nel gruppo seguito
                        if (mappaBoxOriginale[etichetta] && !mappaBoxOriginale[etichetta].eliminato) {
                            gruppoSeguito.push(mappaBoxOriginale[etichetta]);
                        }         
                    }
                    if (gruppoSeguito.length > 0) {
                        break;
                    }
                }
                else {
                    //cerchiamo l'elemento in mappaBoxOriginale e se non è eliminato lo mettiamo nel gruppo seguito
                    var regex = this.makeRegexFromGroupName(nomeGruppoSeguito);
                    for (var key in mappaBoxOriginale) {
                        if (regex.test(key) && !mappaBoxOriginale[key].eliminato) {
                            gruppoSeguito.push(mappaBoxOriginale[key]);
                            break;
                        }
                    }
                }
            }

            if (gruppoSeguito.length == 0) {
                //non è stato trovato nessun gruppo da seguire, passiamo a vedere la prossima ancora di follow
                continue;
            }

            console.log("Follow Anchor: Gruppo seguito composto da " + gruppoSeguito.length + " elementi");
            console.log(gruppoSeguito);
            console.log("Gruppo di allineamento: ", gruppoAllineamento);
            console.log("Anchor: ", singleAnchor);

            //TASK-c228b38b: tutte le ancore valide si applicano in sequenza, e un asse resta posizionato se
            //una qualsiasi l'ha posizionato: prima un'ancora senza quell'asse lo faceva risultare libero.
            if(this.enumPriorityAxis(singleAnchor.priority) == "y"){
                allineamentoRiuscito.y = this.followGroup(gruppoSeguito, gruppoAllineamento, singleAnchor.yAnchor, "y", singleAnchor.useTextBounds, isItemLinkGruppo) || allineamentoRiuscito.y;
                allineamentoRiuscito.x = this.followGroup(gruppoSeguito, gruppoAllineamento, singleAnchor.xAnchor, "x", singleAnchor.useTextBounds, isItemLinkGruppo) || allineamentoRiuscito.x;
            }
            else{
                allineamentoRiuscito.x = this.followGroup(gruppoSeguito, gruppoAllineamento, singleAnchor.xAnchor, "x", singleAnchor.useTextBounds, isItemLinkGruppo) || allineamentoRiuscito.x;
                allineamentoRiuscito.y = this.followGroup(gruppoSeguito, gruppoAllineamento, singleAnchor.yAnchor, "y", singleAnchor.useTextBounds, isItemLinkGruppo) || allineamentoRiuscito.y;
            }
        }

        return allineamentoRiuscito;
    },

    // makeRegexFromGroupName(groupName) {
    //     // Escapa i caratteri speciali, tranne *
    //     let escaped = groupName.replace(/[-\/\\^$+?.()|[\]{}]/g, '\\$&');
    //     // Converte * in .*
    //     let regexStr = '^' + escaped.replace(/\*/g, '.*') + '$';
    //     return new RegExp(regexStr);
    // },

    /*
     * I20-970: elementi derivati e ordine di sovrapposizione.
     *
     * Il framework sapeva spostare, ridimensionare e allineare quello che gia' esisteva nel box,
     * non crearne di nuovi ne' decidere chi sta davanti a chi. Le due regole vivono nel DB come
     * tutte le altre, cosi' il comportamento resta dato e non finisce in custom.js.
     *
     * Le decisioni (quali copie, con che etichetta, con che bounds, cosa mandare dietro a cosa)
     * stanno in cssComposizioneBox, verificabile fuori da InDesign; qui si esegue soltanto.
     */
    getElementiComposizione(box) {
        var elementi = [];
        for (var i = 0; i < box.allPageItems.length; i++) {
            var item = box.allPageItems[i];
            if (item == null || !item.isValid || item.label == null || item.label === "") {
                continue;
            }
            elementi.push({ etichetta: item.label, bounds: item.geometricBounds, item: item });
        }
        return elementi;
    },

    regoleComposizioneAttive(regole, mappaBoxOriginale, itemRef, box) {
        var attive = [];
        if (regole == null) {
            return attive;
        }
        for (var i = 0; i < regole.length; i++) {
            var regola = regole[i];
            if (regola == null) {
                continue;
            }
            if (regola.listSetCondizioni != null && regola.listSetCondizioni.length > 0
                && !this.checkAllConditions(mappaBoxOriginale, itemRef, regola.listSetCondizioni, box)) {
                continue;
            }
            attive.push(regola);
        }
        return attive;
    },

    /// Esegue sul documento il piano calcolato da cssComposizioneBox: duplicazioni degli
    /// elementi e ordine di sovrapposizione.
    applicaComposizioneBox(box, mappaBoxOriginale, itemRef, DBallineamenti, DBDefault) {
        try {
            var me = this;
            var elementoBox = me.getElementoBoxDB(box, DBallineamenti, DBDefault);
            if (elementoBox == null) {
                return box;
            }

            var regoleDuplicazioni = me.regoleComposizioneAttive(elementoBox.duplicazioni, mappaBoxOriginale, itemRef, box);
            var regoleOrdiniZ = me.regoleComposizioneAttive(elementoBox.ordiniZ, mappaBoxOriginale, itemRef, box);

            if (regoleDuplicazioni.length === 0 && regoleOrdiniZ.length === 0) {
                return box;
            }

            var corrisponde = function (etichetta, spec) {
                return me.makeRegexFromGroupName(spec).test(etichetta);
            };

            var adattaContenuto = function (item, fitContenuto) {
                //Ridimensionare il riquadro non ridimensiona il grafico che contiene.
                if (fitContenuto == null || item.graphics == null || item.graphics.length === 0) {
                    return;
                }
                item.fit(fitContenuto === "proporzionale" ? FitOptions.PROPORTIONALLY : FitOptions.CONTENT_TO_FRAME);
            };

            if (regoleDuplicazioni.length > 0) {
                var elementi = me.getElementiComposizione(box);
                var piano = cssComposizioneBox.pianificaDuplicazioni(regoleDuplicazioni, elementi, corrisponde);
                var copieCreate = [];

                for (var c = 0; c < piano.copie.length; c++) {
                    var copia = piano.copie[c];
                    var modello = elementi.find(el => el.etichetta === copia.etichettaModello);
                    if (modello == null || !modello.item.isValid) {
                        continue;
                    }
                    try {
                        //La copia nasce sullo spread, fuori dal gruppo: InDesign non permette di
                        //aggiungere un elemento a un gruppo esistente. Si rientra dopo, tutte insieme.
                        var nuovo = modello.item.duplicate();
                        nuovo.label = copia.etichetta;
                        nuovo.geometricBounds = copia.bounds;
                        adattaContenuto(nuovo, copia.fitContenuto);
                        copieCreate.push(nuovo);
                    }
                    catch (e) {
                        console.error("Code CSF-10: duplicazione di " + copia.etichettaModello + " non riuscita: " + e);
                    }
                }

                for (var a = 0; a < piano.aggiornamenti.length; a++) {
                    var aggiornamento = piano.aggiornamenti[a];
                    var daAggiornare = elementi.find(el => el.etichetta === aggiornamento.etichetta);
                    if (daAggiornare == null || !daAggiornare.item.isValid) {
                        continue;
                    }
                    try {
                        daAggiornare.item.geometricBounds = aggiornamento.bounds;
                        adattaContenuto(daAggiornare.item, aggiornamento.fitContenuto);
                    }
                    catch (e) {
                        console.error("Code CSF-14: aggiornamento di " + aggiornamento.etichetta + " non riuscito: " + e);
                    }
                }

                //Le rimozioni per ultime: il modello serve finche' ci sono copie da creare.
                for (var r = 0; r < piano.rimozioni.length; r++) {
                    var daRimuovere = elementi.find(el => el.etichetta === piano.rimozioni[r]);
                    if (daRimuovere == null || !daRimuovere.item.isValid) {
                        continue;
                    }
                    try {
                        daRimuovere.item.remove();
                    }
                    catch (e) {
                        console.error("Code CSF-11: rimozione di " + piano.rimozioni[r] + " non riuscita: " + e);
                    }
                }

                //Fuori dal gruppo le copie non le vedrebbe piu' nessuno: ne' gli allineamenti,
                //ne' il passaggio successivo che deve riportarle sotto alla propria foto.
                //Da qui in avanti "box" puo' essere un oggetto nuovo.
                box = me.riportaDentroAlBox(box, copieCreate);
            }

            if (regoleOrdiniZ.length > 0) {
                //La lista va riletta: le copie appena create partecipano all'ordinamento.
                var elementiAggiornati = me.getElementiComposizione(box);
                var operazioni = cssComposizioneBox.pianificaOrdineZ(regoleOrdiniZ, elementiAggiornati, corrisponde);

                for (var o = 0; o < operazioni.length; o++) {
                    var operazione = operazioni[o];
                    var elemento = elementiAggiornati.find(el => el.etichetta === operazione.etichetta);
                    if (elemento == null || !elemento.item.isValid) {
                        continue;
                    }
                    try {
                        var riferimenti = operazione.riferimenti
                            .map(et => elementiAggiornati.find(el => el.etichetta === et))
                            .filter(el => el != null && el.item.isValid);

                        if (riferimenti.length === 0) {
                            if (operazione.posizione === "davanti") {
                                elemento.item.bringToFront();
                            }
                            else {
                                elemento.item.sendToBack();
                            }
                            continue;
                        }

                        //Dietro a tutti i riferimenti, o davanti a tutti. InDesign mette l'elemento
                        //subito dietro (o davanti) al riferimento indicato: con piu' riferimenti conta
                        //il piu' arretrato (o il piu' avanzato), non l'ultimo elencato. Nel BOX41 di
                        //Edro21 le parentesi, mandate dietro alle foto dopo le ombre, finivano fra la
                        //foto e la sua ombra. Il primo spostamento rivela il verso dell'indice nel
                        //gruppo; da li' si sceglie il riferimento estremo e si fa lo spostamento finale.
                        me.spostaRispettoA(elemento.item, riferimenti[0].item, operazione.posizione);

                        var estremo = me.riferimentoEstremoNelGruppo(elemento, riferimenti);
                        if (estremo != null) {
                            if (estremo.etichetta !== riferimenti[0].etichetta) {
                                me.spostaRispettoA(elemento.item, estremo.item, operazione.posizione);
                            }
                        }
                        else {
                            //Verso dell'indice non leggibile: uno spostamento per ogni riferimento,
                            //l'ultimo e' quello che resta.
                            for (var k = 1; k < riferimenti.length; k++) {
                                me.spostaRispettoA(elemento.item, riferimenti[k].item, operazione.posizione);
                            }
                        }
                    }
                    catch (e) {
                        console.error("Code CSF-12: ordinamento di " + operazione.etichetta + " non riuscito: " + e);
                    }
                }
            }
        }
        catch (error) {
            console.error("Code CSF-13: errore nella composizione del box " + box.label);
            console.error(error);
        }

        return box;
    },

    /// Manda un elemento subito dietro, o subito davanti, a un riferimento.
    spostaRispettoA(item, riferimento, posizione) {
        if (posizione === "davanti") {
            item.bringToFront(riferimento);
        }
        else {
            item.sendToBack(riferimento);
        }
    },

    /// Il riferimento piu' arretrato (o avanzato) fra quelli di un'operazione di ordine Z,
    /// da chiamare dopo lo spostamento rispetto al primo. Serve che elemento e riferimenti
    /// stiano nello stesso gruppo, altrimenti gli indici non si confrontano: null, e chi
    /// chiama ripiega sugli spostamenti uno per uno.
    riferimentoEstremoNelGruppo(elemento, riferimenti) {
        try {
            if (riferimenti.length < 2) {
                return riferimenti[0] || null;
            }
            var genitore = elemento.item.parent;
            if (genitore == null || genitore.id == null) {
                return null;
            }
            var conIndice = [];
            for (var k = 0; k < riferimenti.length; k++) {
                var itemRif = riferimenti[k].item;
                if (itemRif.parent == null || itemRif.parent.id !== genitore.id) {
                    return null;
                }
                conIndice.push({ etichetta: riferimenti[k].etichetta, indice: itemRif.index, item: itemRif });
            }
            return cssComposizioneBox.riferimentoEstremo(elemento.item.index, conIndice);
        }
        catch (e) {
            console.error("Code CSF-14: verso dell'ordine Z non leggibile per " + elemento.etichetta + ": " + e);
            return null;
        }
    },

    /*
     * Porta dentro al gruppo del box elementi che stanno fuori.
     *
     * InDesign non permette di aggiungere un elemento a un gruppo esistente, ne' passando il
     * gruppo a duplicate() ne' a move(). La tecnica usata in tutto il plugin (bollini, foto
     * extra) e': raggruppare il box con i nuovi elementi, sciogliere il gruppo interno e dare
     * al gruppo esterno l'etichetta del box. Il box che torna e' un oggetto nuovo, con gli
     * stessi figli: chi lo riceve deve usare quello e non il vecchio riferimento.
     */
    riportaDentroAlBox(box, elementi) {
        if (box == null || !box.isValid || elementi == null || elementi.length === 0) {
            return box;
        }

        var daInserire = elementi.filter(el => el != null && el.isValid && !this.elementoDentroAlBox(el, box));
        if (daInserire.length === 0) {
            return box;
        }

        var etichetta = box.label;
        var nuovoGruppo = null;

        try {
            var contenitore = box.parentPage != null ? box.parentPage : box.parent;
            nuovoGruppo = contenitore.groups.add([box].concat(daInserire));
        }
        catch (e) {
            console.error("Code CSF-15: impossibile raggruppare il box " + etichetta + " con i suoi elementi derivati: " + e);
            return box;
        }

        try {
            box.ungroup();
        }
        catch (e) {
            //Il box e' rimasto intero dentro a un gruppo anonimo: meglio scioglierlo e tornare com'era.
            console.error("Code CSF-15: impossibile sciogliere il gruppo interno del box " + etichetta + ": " + e);
            try {
                nuovoGruppo.ungroup();
            }
            catch (e2) {
                console.error("Code CSF-15: il box " + etichetta + " e' rimasto annidato in un gruppo senza etichetta: " + e2);
            }
            return box;
        }

        nuovoGruppo.label = etichetta;
        return nuovoGruppo;
    },

    elementoDentroAlBox(item, box) {
        try {
            if (item == null || !item.isValid || box == null) {
                return false;
            }

            var contenitore = item.parent;
            while (contenitore != null) {
                if (contenitore === box || (contenitore.id != null && box.id != null && contenitore.id === box.id)) {
                    return true;
                }
                if (contenitore.constructorName === "Spread" || contenitore.constructorName === "Page" || contenitore.constructorName === "Layer") {
                    return false;
                }
                contenitore = contenitore.parent;
            }
        }
        catch (e) {
            //Non poter rispondere vale come "non lo so": si tenta comunque il rientro nel gruppo.
        }

        return false;
    },

    /*
     * Ricompone il box col contesto dell'ultima applicazione del CSS.
     * Va chiamata dopo la sistemazione delle foto: gli elementi derivati prendono le misure
     * dalle immagini, che fino a quel momento possono ancora spostarsi.
     * Il piano e' rieseguibile, quindi ripassare non duplica nulla due volte.
     */
    riapplicaComposizioneBox(box) {
        if (box == null || !box.isValid || this.contestoCss == null) {
            return box;
        }
        var contesto = this.contestoCss;
        return this.applicaComposizioneBox(box, contesto.mappaBoxOriginale, contesto.itemRef, contesto.DBallineamenti, contesto.DBDefault);
    },

    /*
     * Operazioni dichiarate per il momento dopoFixFoto, seguite dalla ricomposizione del box.
     *
     * E' il punto in cui le immagini hanno preso la loro posizione definitiva: chi si era
     * allineato a loro prima stava seguendo una posizione provvisoria. Lavora sul contesto
     * dell'ultima applicazione del CSS, quindi non rilegge il file delle regole.
     */
    /// Il momento "dopoFixFoto" di cssSequenzaOperazioni: le regole che hanno senso solo
    /// quando le foto hanno preso la posizione definitiva.
    applicaOperazioniDopoFixFoto(box, boundsBoxImpaginato) {
        if (box == null || !box.isValid) {
            return box;
        }

        var contesto = this.contestoCss;

        try {
            if (contesto != null) {
                box = this.eseguiRegoleDelMomento(box, contesto, cssSequenzaOperazioni.dopoFixFoto,
                    boundsBoxImpaginato != null ? boundsBoxImpaginato : contesto.boundsBoxImpaginato);
            }
        }
        catch (error) {
            console.error("Code CSF-16: errore nelle operazioni successive alla sistemazione delle foto del box " + box.label);
            console.error(error);
        }

        return this.riapplicaComposizioneBox(box);
    },

    /// I20-1240: ridimensionamenti, post ridimensionamenti e allineamenti di un momento (dopoFixFoto,
    /// o una fase della sequenza del fix foto), sul contesto dato. Se il momento non ha regole non
    /// tocca niente. Non ricompone il box: lo fa chi chiama, quando le posizioni sono definitive.
    /// soloRegolePresenti: salta i ridimensionamenti, i post ridimensionamenti o gli allineamenti se il
    /// momento non ne ha. Lo chiedono le fasi della sequenza: applicaRidimensionamento legge le misure di
    /// ogni elemento del box anche senza regole, e la sequenza puo' passare piu' volte per box.
    eseguiRegoleDelMomento(box, contesto, momento, bounds, soloRegolePresenti = false) {
        if (!cssSequenzaOperazioni.esistonoRegole(contesto.DBallineamenti, momento) &&
            !cssSequenzaOperazioni.esistonoRegole(contesto.DBDefault, momento)) {
            return box;
        }
        var ha = chiave => !soloRegolePresenti
            || cssSequenzaOperazioni.esistonoRegole(contesto.DBallineamenti, momento, [chiave])
            || cssSequenzaOperazioni.esistonoRegole(contesto.DBDefault, momento, [chiave]);

        this.boundsFormaCorrente = bounds;

        //Le copie sono nate dopo la mappa: senza questo passaggio non esisterebbero
        //per le regole che stanno per essere eseguite.
        var mappa = this.aggiungiNuoviElementiAllaMappa(box, this.updateMap(contesto.mappaBoxOriginale), contesto.prefissiDerivati);

        var DB = cssSequenzaOperazioni.filtraDBPerMomento(contesto.DBallineamenti, momento);
        var DBDefault = cssSequenzaOperazioni.filtraDBPerMomento(contesto.DBDefault, momento);

        if (ha("ridimensionamenti")) {
            this.applicaRidimensionamento(box, bounds, mappa, contesto.itemRef, DB, DBDefault);
        }
        if (ha("postRidimensionamenti")) {
            this.applicaPostRidimensionamento(box, mappa, contesto.itemRef, DB, DBDefault);
        }
        return ha("allineamenti") ? this.allineamenti(box, bounds, mappa, contesto.itemRef, DB, DBDefault) : box;
    },

    /// I20-1240: il contesto CSS del box per la sequenza del fix foto. All'impaginazione e al Fix
    /// referenza e' quello appena memorizzato dall'applicazione del CSS, se e' proprio di questo box
    /// (stesso id). Fuori, come al ricollegamento delle foto, si costruisce dalle regole scaricate
    /// e dal kit della lavorazione, con le sovrastrutture della referenza e la mappa del box com'e'
    /// ora, e diventa il contesto corrente. Null se le regole o il kit non ci sono.
    contestoDelBox(box, referenza) {
        if (box == null || !box.isValid) {
            return null;
        }
        var contesto = this.contestoCss;
        if (contesto != null && contesto.idBox != null && contesto.idBox === box.id) {
            return contesto;
        }

        var regole = this.regoleDallaCopia();
        if (regole == null || typeof ficoProcess === "undefined") {
            return null;
        }
        var kit = this.kitDelleRegole(regole);
        if (kit == null || kit.fileModifiche == null) {
            return null;
        }
        var bounds = box.geometricBounds;
        this.boundsFormaCorrente = bounds;
        var DB = this.applicaSovrastrutture(kit.fileModifiche.operazioniPerBox, kit.fileModifiche, box, referenza);
        var DBDef = kit.fileModificheDef == null ? null
            : (kit.fileModificheDef === kit.fileModifiche ? DB : this.applicaSovrastrutture(kit.fileModificheDef.operazioniPerBox, kit.fileModificheDef, box, referenza));
        var mappa = this.creaMappaturaBoxOriginale(box, this.getPrefissiDerivati(box, DB, DBDef));
        return this.memorizzaContestoCss(box, bounds, mappa, referenza, DB, DBDef);
    },

    /// I20-1240: il passo "fase" della sequenza del fix foto: le regole del CssFramework con quella
    /// fase, eseguite sul box adesso (eseguiRegoleDelMomento). Se il contesto non c'e' o qualcosa va
    /// storto il box resta com'e', con un errore in console. Torna il box.
    applicaFase(box, fase, referenza) {
        try {
            //Una fase che il file non dichiara varrebbe come standard: rieseguirebbe tutte le regole di sempre.
            if (cssSequenzaOperazioni.normalizzaMomento(fase) === cssSequenzaOperazioni.standard) {
                console.warn("Code CSF-33: fase " + fase + " del fix foto non eseguita sul box " + (box != null ? box.label : "") + ": non e' una fase delle sequenze del CssFramework");
                return box;
            }
            var contesto = this.contestoDelBox(box, referenza);
            if (contesto == null) {
                console.warn("Code CSF-33: fase " + fase + " del fix foto non eseguita sul box " + (box != null ? box.label : "") + ": regole del CssFramework non disponibili");
                return box;
            }
            return this.eseguiRegoleDelMomento(box, contesto, fase, contesto.boundsBoxImpaginato, true);
        }
        catch (error) {
            console.error("Code CSF-33: errore nella fase " + fase + " del fix foto del box " + (box != null ? box.label : ""));
            console.error(error);
            return box;
        }
    },

    /// I20-1240: se le condizioni di una variante delle simulazioni del fix foto sono vere per il
    /// box, con le stesse regole delle condizioni del CssFramework (checkAllConditions). Senza
    /// condizioni la variante vale sempre; senza contesto non si possono verificare e non vale.
    condizioniVere(box, listSetCondizioni, referenza) {
        if (!Array.isArray(listSetCondizioni) || listSetCondizioni.length === 0) {
            return true;
        }
        try {
            var contesto = this.contestoDelBox(box, referenza);
            if (contesto == null) {
                return false;
            }
            this.boundsFormaCorrente = contesto.boundsBoxImpaginato;
            var mappa = this.aggiungiNuoviElementiAllaMappa(box, this.updateMap(contesto.mappaBoxOriginale), contesto.prefissiDerivati);
            return this.checkAllConditions(mappa, contesto.itemRef, listSetCondizioni, box);
        }
        catch (error) {
            console.error("Code CSF-33: condizioni di una variante del fix foto non verificate sul box " + (box != null ? box.label : "") + ": " + error);
            return false;
        }
    },

    /// I20-1240: lo stato del motore che una prova delle simulazioni del fix foto cambia, da rimettere
    /// insieme alle posizioni: le segnalazioni del box ancora in sospeso (spostamenti in griglia,
    /// CSF-009 gia' gestite) e le misure della mappa del contesto, che il rientro in griglia aggiorna.
    /// Una variante che non vince non deve lasciare tracce.
    salvaStatoMotore() {
        var pendente = this.spostamentiGrigliaPendenti;
        var mappa = this.contestoCss != null ? this.contestoCss.mappaBoxOriginale : null;
        var misure = [];
        if (mappa != null) {
            Object.keys(mappa).forEach(chiave => {
                var voce = mappa[chiave];
                if (voce != null) {
                    misure.push({ voce: voce, bounds: Array.isArray(voce.bounds) ? voce.bounds.slice() : voce.bounds, eliminato: voce.eliminato });
                }
            });
        }
        return {
            spostamenti: pendente != null ? Object.assign({}, pendente, { spostamenti: (pendente.spostamenti || []).slice() }) : null,
            //IST-656: i rientri dalla traccia della base, per riconoscere quelli di una variante.
            rientriDallaTraccia: Array.isArray(this.rientriDallaTraccia) ? this.rientriDallaTraccia.slice() : [],
            etichetteSegnalate: Array.isArray(this.etichetteSegnalate) ? this.etichetteSegnalate.slice() : [],
            //TASK-85ee9339: una variante che non vince non lascia etichette di impaginazione accese.
            lavagnaEtichette: cssEtichetteImpaginazione.copia(this.lavagnaEtichette),
            //IST-455: e nemmeno segnalazioni nel bollino del box.
            segnalazioniBox: this.segnalazioniDelBoxInCorso(),
            mappa: mappa,
            misure: misure
        };
    },

    /// IST-455: le segnalazioni raccolte finora per il bollino del box in impaginazione
    /// (segnalazioniBoxImpaginato di indexNew, dove scrive addSegnalazione), copiate; null dove
    /// l'elenco non c'e' (fuori dal pannello).
    segnalazioniDelBoxInCorso() {
        return typeof segnalazioniBoxImpaginato !== "undefined" && Array.isArray(segnalazioniBoxImpaginato)
            ? segnalazioniBoxImpaginato.slice() : null;
    },

    /// I20-1240: rimette lo stato del motore salvato da salvaStatoMotore.
    ripristinaStatoMotore(salvato) {
        if (salvato == null) {
            return;
        }
        this.spostamentiGrigliaPendenti = salvato.spostamenti != null
            ? Object.assign({}, salvato.spostamenti, { spostamenti: salvato.spostamenti.spostamenti.slice() }) : null;
        //IST-656: uno stato salvato senza rientri dalla traccia non li tocca.
        if (Array.isArray(salvato.rientriDallaTraccia)) {
            this.rientriDallaTraccia = salvato.rientriDallaTraccia.slice();
        }
        this.etichetteSegnalate = salvato.etichetteSegnalate.slice();
        //TASK-85ee9339: sulla stessa lavagna della sessione; uno stato salvato senza lavagna non la tocca.
        cssEtichetteImpaginazione.ripristina(this.lavagnaEtichette, salvato.lavagnaEtichette);
        //IST-455: le segnalazioni del bollino tornano quelle salvate. Si riscrive lo stesso elenco, non se ne
        //assegna uno nuovo; uno stato salvato senza segnalazioni non lo tocca.
        if (Array.isArray(salvato.segnalazioniBox) && typeof segnalazioniBoxImpaginato !== "undefined" && Array.isArray(segnalazioniBoxImpaginato)) {
            segnalazioniBoxImpaginato.splice(0, segnalazioniBoxImpaginato.length, ...salvato.segnalazioniBox);
        }
        if (salvato.mappa != null && this.contestoCss != null && this.contestoCss.mappaBoxOriginale === salvato.mappa) {
            salvato.misure.forEach(m => {
                m.voce.bounds = Array.isArray(m.bounds) ? m.bounds.slice() : m.bounds;
                m.voce.eliminato = m.eliminato;
            });
        }
    },

    /// Trasforma il nome di un gruppo in una regex: "sy_ombra*" diventa /^sy_ombra.*$/.
    /// Toglie i suffissi [itemLink], [exist] e [visibile] e protegge i caratteri speciali tranne l'asterisco.
    makeRegexFromGroupName(groupName) {
        // rimuovo i suffissi finali [itemLink], [exist] e [visibile] (TASK-8f2542b7), in qualunque ordine e
        // senza distinguere le maiuscole: non fanno parte del nome confrontato con le etichette
        var baseName = groupName.replace(/(\[(itemLink|exist|visibile)\])+$/i, '');

        // Escapa i caratteri speciali, tranne *
        var escaped = baseName.replace(/[-\/\\^$+?.()|[\]{}]/g, '\\$&');
        // Converte * in .*
        var regexStr = '^' + escaped.replace(/\*/g, '.*') + '$';
        return new RegExp(regexStr);
    },

    /// Separa dal nome del gruppo i suffissi finali, in qualunque ordine: [exist], che dice "vale solo
    /// se c'e'", e [visibile] (TASK-8f2542b7), che fa contare solo gli elementi visibili.
    parseGroupSpec(groupName) {
        const suffissi = (String(groupName).match(/(\[(exist|visibile)\])+$/i) || [""])[0].toLowerCase();
        const cleanName = String(groupName).replace(/(\[(exist|visibile)\])+$/i, '');

        return {
            raw: groupName,
            name: cleanName,
            mustExist: suffissi.indexOf("[exist]") >= 0,
            soloVisibili: suffissi.indexOf("[visibile]") >= 0
        };
    },



    /// TASK-da0df38c: i margini interni sinistro e destro di una casella di testo come appaiono sulla
    /// pagina, in mm. insetSpacing e' nelle misure del modello: in una casella scalata (nel BOX114 di
    /// Edro21 le caselle sono al 64%) il margine vero e' insetSpacing per la scala orizzontale della
    /// casella, come in safeFitToContent (che aggiunge un 3% di agio). Una scala che non si legge vale 100, una negativa
    /// (casella specchiata) vale come positiva; insetSpacing puo' essere anche un numero solo.
    insetOrizzontaliSullaPagina(casella) {
        var inset = null;
        var scala = 100;
        try {
            inset = casella.textFramePreferences.insetSpacing;
            scala = Math.abs(Number(casella.absoluteHorizontalScale)) || 100;
        } catch (e) {
            // casella senza preferenze leggibili: niente margine, scala 100
        }
        var sinistro = Number(inset != null && inset[1] != null ? inset[1] : inset) || 0;
        var destro = Number(inset != null && inset[3] != null ? inset[3] : inset) || 0;
        return { sinistro: sinistro * scala / 100, destro: destro * scala / 100 };
    },

    /// TASK-3a27d4d9: dove comincia la prima riga e dove finisce l'ultima, in orizzontale, dalle righe
    /// gia' lette di una casella: { sinistro, destro } senza margine interno (estremoDelleRighe), null se
    /// non ci sono righe. Non intercetta gli errori: li gestisce chi chiama.
    estremiDelleRighe(righe) {
        if (!righe || righe.length == 0) {
            return null;
        }
        return {
            sinistro: this.estremoDelleRighe(righe, true),
            destro: this.estremoDelleRighe(righe, false)
        };
    },

    /// TASK-3a27d4d9: il rettangolo che contiene tutti i bounds [alto, sinistra, basso, destra] della
    /// lista, sempre un array nuovo; undefined se la lista e' vuota.
    unioneBounds(lista) {
        if (!lista || lista.length == 0) {
            return undefined;
        }
        return [
            Math.min(...lista.map(b => b[0])),
            Math.min(...lista.map(b => b[1])),
            Math.max(...lista.map(b => b[2])),
            Math.max(...lista.map(b => b[3])),
        ];
    },

    /// I bounds veri di un elemento: su una casella di testo sono quelli del TESTO, non del
    /// riquadro che lo contiene.
    getRealBounds(item) {
        //TASK-15997dbb: un elemento che si dichiara cancellato (isValid false) non si misura: undefined, come un
        //gruppo senza figli misurabili, e chi misura lo scarta. Prima si guardava item.isInvalid, che in UXP
        //non esiste: il controllo non scattava mai e la lettura successiva lanciava "Object is invalid".
        if (item == null || item.isValid === false) {
            return undefined;
        }
        if (item.constructorName == "TextFrame") {

            //mettiamo da parte i bounds dell'elemento
            var gb = item.geometricBounds; // [y1, x1, y2, x2]

            //TASK-da0df38c: la casella torna com'era anche se la misura si interrompe a meta'.
            try {
                this.safeFitToContent(item);

                var lines = item.lines.everyItem().getElements();
                //TASK-da0df38c: una casella senza righe vale la sua cornice. Prima la funzione non
                //restituiva niente e l'evita traccia si fermava con un errore.
                if (lines.length == 0) {
                    return gb;
                }
                var estremi = this.estremiDelleRighe(lines);
                var minX = estremi.sinistro;
                var maxX = estremi.destro;
                var minY = item.geometricBounds[0];
                var maxY = item.geometricBounds[2];

                if (minY == maxY || minX == maxX) {
                    return gb;
                }

                //TASK-da0df38c: il margine interno come appare sulla pagina. Nelle caselle scalate
                //insetSpacing (misure del modello) gonfiava la misura oltre la cornice: al 64%, con
                //2,3 mm di margine, di 0,83 mm per lato.
                var inset = this.insetOrizzontaliSullaPagina(item);
                return [
                    minY,                      // alto: la casella adattata, margine compreso
                    minX - inset.sinistro,
                    maxY,                      // basso: la casella adattata, margine compreso
                    maxX + inset.destro
                ];
            }
            finally {
                //ripristiniamo i bounds originali. TASK-0e68bed7: solo se il fit li ha cambiati: su una casella
                //ruotata, che il fit salta, riscrivere la cornice ne puo' cambiare forma e margine interno.
                if (!this.stessiBounds(item.geometricBounds, gb, 0)) {
                    item.geometricBounds = gb;
                }
            }
        }
        else if (item.constructorName == "Group") {
            //dobbiamo calcolare i bounds di tutti i figli del gruppo
            var boundsList = [];
            for (var j = 0; j < item.pageItems.length; j++) {
                var child = item.pageItems.item(j);
                // If it's a group, we need to check its children for text frames
                var bounds = this.getRealBounds(child);
                if (bounds) {
                    boundsList.push(bounds);
                }
            }
            //TASK-3a27d4d9: senza figli misurabili resta undefined, come prima.
            return this.unioneBounds(boundsList);
        }
        else if (item.constructorName == "PageItem"){

            if(item.pageItems && item.pageItems.length > 0){
                //è un gruppo
                var boundsList = [];
                for (var j = 0; j < item.pageItems.length; j++) {
                    var child = item.pageItems.item(j);
                    // If it's a group, we need to check its children for text frames
                    var bounds = this.getRealBounds(child);
                    if (bounds) {
                        boundsList.push(bounds);
                    }
                }
                //TASK-3a27d4d9: senza figli misurabili resta undefined, come prima.
                return this.unioneBounds(boundsList);
            }
            else {
                var properties = item.properties;
                if (properties) {
                    var startTextFrame = properties.startTextFrame;
                    if (startTextFrame) {
                        return this.getRealBounds(startTextFrame);
                    }
                    else{
                        return item.geometricBounds;
                    }
                }
            }
        }
        else {
            return item.geometricBounds;
        }
    },

    /// Il rettangolo [alto, sinistra, basso, destra] di una riga per il reflow della descrizione PoP:
    /// linea di base meno ascendente e piu' discendente, come nei conflitti fra elementi (rettangoloDiRiga).
    /// null se non e' una riga (constructorName diverso da "Line"): i chiamanti la saltano.
    /// TASK-0e68bed7: prima l'alto toglieva anche il corpo del carattere piu' grande, in punti, da misure in
    /// millimetri. Nel BOX101 di Edro21 una riga a corpo 9 saliva di 9 mm invece di circa 3, e risultava in
    /// conflitto con elementi sopra di lei che non toccava.
    getBoundsLine(line) {
        if (line == null || line.constructorName != "Line") {
            return null;
        }
        return cssRegoleConflitti.rettangoloDiRiga(line.baseline, line.ascent, line.descent,
            line.horizontalOffset, line.endHorizontalOffset);
    },

    /// [sinistra, destra, larghezza] dei caratteri da startIndex a endIndex di una riga, senza l'a capo
    /// finale. TASK-0e68bed7: null (prima 0, che il chiamante leggeva come array) se la riga non ha
    /// caratteri o se, tolto l'a capo, non resta niente.
    getSubstringBoundsAndWidth(line, startIndex, endIndex) {
        if (!line || !line.characters) {
            throw new Error("Line non valida");
        }

        var chars = line.characters;
        var len = chars.length;

        if (len === 0) return null;

        if (startIndex < 0 || endIndex < 0 || startIndex >= len || endIndex >= len) {
            throw new Error("Indici fuori range");
        }

        if (startIndex > endIndex) {
            throw new Error("startIndex > endIndex");
        }

        // escludi eventuale fine riga
        if (chars.item(endIndex).contents === "\r") {
            endIndex--;
            if (endIndex < startIndex) return null;
        }

        var left = chars.item(startIndex).horizontalOffset;
        var right = chars.item(endIndex).endHorizontalOffset;

        var width = right - left;
        return [left, right, width];
    },

    /**
 * Ristruttura un TextFrame evitando conflitti con items nel box.
 *
 * @param {TextFrame} textFrame
 * @param {Array} box - array di PageItem (può includere textFrame)
 * @param {Array} labelEscluse - array di stringhe (pattern con * supportato) da ignorare (match su item.label)
 * @param {Array} characterSuddivision - array come ["car1,car2", "car2,car3", ...] (controllo: nome stile CONTIENE stringa)
 * @param {Boolean} reducePointSizeFallback
 * @param {String} expandVericalToFindSpace - "bottom" | "top" | "none"
 */
    /// Manda a capo la descrizione perche' non si sovrapponga agli altri elementi del box.
    /// Tre leve, in quest'ordine: inserire a capo nei punti consentiti, espandere il frame
    /// verso il basso o l'alto, e come ultima risorsa ridurre il corpo del carattere un punto
    /// alla volta fino a un minimo di 3.
    /// Tiene traccia degli a capo che inserisce lei, per poterli togliere se cambia strada.
    /// Una trentina di funzioni locali e tre guardie anti-ciclo: 200 giri principali, 50 per
    /// conflitto singolo, 50 nel fallback sul corpo.
    ///
    /// NON HA MAI FUNZIONATO fino a I20-1002: chiamava makeRegexFromGroupName senza this.,
    /// nel preambolo, e il ReferenceError finiva nel catch in fondo che torna false. Il
    /// chiamante, indexNew per le sole lavorazioni PoP, quel false non lo guarda.
    ///
    /// I catch vuoti qui dentro - una dozzina - sono deliberati e vanno letti cosi': l'algoritmo
    /// interroga InDesign su proprieta' che su un certo oggetto possono non esistere, e subito
    /// dopo prova la strada alternativa. Scriverci un log vorrebbe dire una riga in console per
    /// ogni carattere esaminato. E' lo stesso silenzio che ha nascosto il difetto qui sopra per
    /// anni, e per questo il difetto lo previene ora un test sul sorgente
    /// (tests/plugin/cssFrameworkChiamateMembri.test.js) invece della lettura dei log.
    reflowTextFrameAvoidConflicts(
        textFrame,
        box,
        labelEscluse,
        characterSuddivision,
        reducePointSizeFallback = true,
        expandVericalToFindSpace
    ) {
        try{
            labelEscluse = labelEscluse.concat("") || [""];
            //concateniamo anche base* e sfondo*
            labelEscluse = labelEscluse.concat(["base*", "sfondo*"]);
            characterSuddivision = characterSuddivision || [];
            reducePointSizeFallback = !!reducePointSizeFallback;
            expandVericalToFindSpace = expandVericalToFindSpace || "bottom";
    
            var MIN_POINT_SIZE = 3;
            var MAX_MAIN_ITERS = 200;     // anti-loop
            var MAX_LOCAL_ITERS = 50;     // anti-loop per conflitto singolo
            //TASK-0e68bed7: passate del ciclo esterno. Ripartiva senza limite finche' una passata cambiava
            //qualcosa: due mosse che si annullano a vicenda bloccavano InDesign. 200 lascia spazio alle 50
            //riduzioni del corpo di fallbackGuard e alle passate che risolvono davvero.
            var MAX_OUTER_PASSES = 200;
            var EXPAND_STEP = 1;          // pt (o unità documento corrente)
    
            // --- dipendenze esterne richieste ---
            // getRealBounds(item) -> [t,l,b,r]
            // makeRegexFromGroupName(name) -> RegExp  (la tua)
            // getSubstringBoundsAndWidth(line, startIndex, endIndex) -> [left,right,width] o null (la tua)
    
            if (!textFrame || !textFrame.isValid) throw new Error("textFrame non valido");
    
            // Story di riferimento
            var story = textFrame.parentStory;
            if (!story || !story.isValid) throw new Error("parentStory non valido");
    
            // Traccia degli a-capo che inseriamo noi (indici in story.contents)
            var insertedBreakStoryIndices = {}; // {index:true}
    
            // Prepariamo i matcher delle label escluse
            var excludeRegexes = [];
            for (var i = 0; i < labelEscluse.length; i++) {
                //I20-1002: il this. qui mancava, e senza di lui makeRegexFromGroupName non e'
                //un nome noto: e' un membro dell'oggetto, non una funzione globale. La riga
                //lanciava ReferenceError, il catch in fondo alla funzione lo inghiottiva e
                //tornava false, cosi' il reflow della descrizione non e' MAI avvenuto. Il
                //chiamante, in indexNew, il false non lo guarda nemmeno.
                excludeRegexes.push(this.makeRegexFromGroupName(labelEscluse[i]));
            }

            // Cache bounds oggetti esterni (immutabili durante l'esecuzione)
            var itemBoundsCache = {}; // key -> [t,l,b,r]
            var cachedBoxItems = [];  // lista items validi che consideriamo

            function cacheKeyForItem(it) {
                // id è comodo ma non sempre presente; fallback su toSpecifier()
                try {
                    if (it.id !== undefined) return String(it.id);
                } catch (e) { }
                try {
                    return it.toSpecifier();
                } catch (e2) { }
                // ultima spiaggia
                return String(it);
            }

            function buildItemBoundsCache() {
                itemBoundsCache = {};
                cachedBoxItems = [];

                var all = box.allPageItems; // collection
                for (var i = 0; i < all.length; i++) {
                    var it = all.item ? all.item(i) : all[i];
                    if (!it || !it.isValid) continue;

                    if (Utility.parseLabel(it.label) === Utility.parseLabel(textFrame.label)) continue;
                    if (it.constructorName === "Group" || it.constructorName === "PDF") continue;
                    if (isExcludedItem(it)) continue;
                    //TASK-27dc77d2: un elemento nascosto, lui o un contenitore, non si evita (CssFramework., non this.:
                    //qui this non e' il CssFramework, e l'errore farebbe saltare il reflow in silenzio).
                    if (!CssFramework.elementoVisibilePerSegnalazioniConflitti(it)) continue;

                    var key = cacheKeyForItem(it);
                    itemBoundsCache[key] = CssFramework.getRealBounds(it);
                    cachedBoxItems.push(it);
                }
            }

            function getCachedBounds(it) {
                var key = cacheKeyForItem(it);
                return itemBoundsCache[key];
            }

            buildItemBoundsCache();

    
            function isExcludedItem(item) {
                if (!item || !item.isValid) return true;
                if (item === textFrame) return true; // non collide con sé stesso
                var lab = "";
                try { lab = Utility.parseLabel(item.label) || ""; } catch (e) { lab = ""; }
                for (var k = 0; k < excludeRegexes.length; k++) {
                    if (excludeRegexes[k].test(lab)) return true;
                }
                return false;
            }
    
            function boundsIntersect(a, b) {
                const tol = 0.5;

                const separatedHorizontally =
                    a[3] <= b[1] + tol ||
                    a[1] >= b[3] - tol;

                const separatedVertically =
                    a[2] <= b[0] + tol ||
                    a[0] >= b[2] - tol;

                return !(separatedHorizontally || separatedVertically);
            }

            function getLineJustification(line) {
                try {
                    return line.paragraphs.item(0).justification;
                } catch (e) {
                    return null;
                }
            }

            function getLimitsForLine(lineBounds, tfBounds) {
                var leftLimit = tfBounds[1];
                var rightLimit = tfBounds[3];

                for (var i = 0; i < cachedBoxItems.length; i++) {
                    var it = cachedBoxItems[i];
                    if (!it || !it.isValid) continue;

                    var itB = getCachedBounds(it);
                    if (!itB) continue;

                    if (lineBounds[2] <= itB[0] || lineBounds[0] >= itB[2]) continue;

                    if (itB[1] > lineBounds[1]) rightLimit = Math.min(rightLimit, itB[1]);
                    if (itB[3] < lineBounds[3]) leftLimit = Math.max(leftLimit, itB[3]);
                }

                return { left: leftLimit, right: rightLimit };
            }

            function getFirstWordRangeInLine(line) {
                var chars = line.characters;
                var len = chars.length;

                // skip spazi/tab
                var s = 0;
                while (s < len) {
                    var c = chars.item(s);
                    if (!c || !c.isValid) { s++; continue; }
                    if (c.contents === " " || c.contents === "\t") { s++; continue; }
                    break;
                }
                if (s >= len) return null;

                // end fino a spazio/tab/\r
                var e = s;
                while (e < len) {
                    var c2 = chars.item(e);
                    if (!c2 || !c2.isValid) { e++; continue; }
                    var t = c2.contents;
                    if (t === " " || t === "\t" || t === "\r") break;
                    e++;
                }
                if (e <= s) return null;

                return { start: s, end: e - 1 };
            }


            function canPullFirstWordUp(prevLine, currLine, tfBounds, boxItems) {
                //TASK-0e68bed7: se prevLine non e' una riga (getBoundsLine null) o la parola non ha caratteri da
                //misurare, la parola non si sposta.
                var prevB = CssFramework.getBoundsLine(prevLine);
                if (prevB == null) return false;

                var wordRange = getFirstWordRangeInLine(currLine);
                if (!wordRange) return false;

                var w = CssFramework.getSubstringBoundsAndWidth(currLine, wordRange.start, wordRange.end);
                if (w == null) return false;
                var wordWidth = w[2];

                // serve spazio?
                var prevChars = prevLine.characters;
                var prevLen = prevChars.length;
                if (prevLen === 0) return false;

                var last = prevChars.item(prevLen - 1);
                if (last && last.isValid && last.contents === "\r" && prevLen > 1) last = prevChars.item(prevLen - 2);
                if (!last || !last.isValid) return false;

                var needsSpace = (last.contents !== " " && last.contents !== "\t");
                var spaceWidth = 0;

                if (needsSpace) {
                    var sw = getSpaceWidthForLine(currLine, textFrame);
                    if (sw === null) return false;
                    spaceWidth = sw;
                }

                // characterSuddivision
                var styleA = styleNameOfChar(last);
                var firstWordChar = currLine.characters.item(wordRange.start);
                var styleB = styleNameOfChar(firstWordChar);
                if (!canMergeBetweenStyles(styleA, styleB)) return false;

                // limiti riga
                var limits = getLimitsForLine(prevB, tfBounds);

                // allineamento
                //TASK-0e68bed7: un allineamento che non si legge non dice da che parte cresce la riga: la parola
                //resta dov'e'. Prima toString() sul null lanciava e il reflow usciva a meta'.
                var just = getLineJustification(prevLine);
                if (just == null) return false;
                just = just.toString();
                var extra = spaceWidth + wordWidth;

                // LEFT
                if (
                    just == "LEFT_ALIGN" ||
                    just == "LEFT_JUSTIFIED" ||
                    just == "FULLY_JUSTIFIED"
                ) {
                    var prevRight = prevB[3];
                    return (prevRight + extra) <= limits.right;
                }

                // RIGHT
                if (
                    just == "RIGHT_ALIGN" ||
                    just == "RIGHT_JUSTIFIED"
                ) {
                    var prevLeft = prevB[1];
                    return (prevLeft - extra) >= limits.left;
                }

                // CENTER
                if (just == "CENTER_ALIGN") {
                    var centerOKRight = (prevB[3] + extra / 2) <= limits.right;
                    var centerOKLeft = (prevB[1] - extra / 2) >= limits.left;
                    return centerOKLeft && centerOKRight;
                }


                // fallback conservativo
                return false;
            }

            function justValue(j) {
                if (j === null || j === undefined) return null;
                try { return j.valueOf(); } catch (e) { }
                try { return Number(j); } catch (e2) { }
                return null;
            }

            function getSpaceWidthForLine(line, textFrame) {
                if (!line || !line.isValid) return null;

                // 1) stessa riga
                var w = findSpaceWidthInCharacters(line.characters);
                if (w !== null) return w;

                // 2) altre righe dello stesso frame
                if (textFrame && textFrame.isValid) {
                    var lines = textFrame.texts.item(0).lines;
                    for (var i = 0; i < lines.length; i++) {
                        var ln = lines.item(i);
                        if (!ln || !ln.isValid) continue;
                        w = findSpaceWidthInCharacters(ln.characters);
                        if (w !== null) return w;
                    }
                }

                // 3) qualsiasi spazio nello story (range del frame se possibile)
                try {
                    var story = textFrame.parentStory;
                    var txt = textFrame.texts.item(0);
                    var startIdx = txt.insertionPoints.firstItem().index;
                    var endIdx = txt.insertionPoints.lastItem().index;
                    var chars = story.characters;

                    for (var j = startIdx; j <= endIdx && j < chars.length; j++) {
                        var ch = chars.item(j);
                        if (!ch || !ch.isValid) continue;
                        if (ch.contents === " ") {
                            return ch.endHorizontalOffset - ch.horizontalOffset;
                        }
                    }
                } catch (e) { }

                // 4) fallback stimato (ultimo resort)
                try {
                    var ch0 = line.characters.length > 0 ? line.characters.item(0) : null;
                    if (ch0 && ch0.isValid) {
                        // valore tipico: spazio ≈ 0.25–0.33 del pointSize (dipende dal font)
                        return ch0.pointSize * 0.3;
                    }
                } catch (e2) { }

                return null;
            }

            function findSpaceWidthInCharacters(chars) {
                var len = chars.length;
                for (var i = 0; i < len; i++) {
                    var ch = chars.item(i);
                    if (ch && ch.isValid && ch.contents === " ") {
                        return ch.endHorizontalOffset - ch.horizontalOffset;
                    }
                }
                return null;
            }

            function minimizeLinesByPullingWordsUp(textFrame) {
                if (!textFrame || !textFrame.isValid) throw new Error("textFrame non valido");

                // precondizione: niente conflitti e niente overset (se vuoi, puoi forzare un check qui)
                // if (getConflictingItems().length > 0 || textFrame.overflows) return false;

                var story = textFrame.parentStory;
                if (!story || !story.isValid) throw new Error("parentStory non valido");

                var txt = textFrame.texts.item(0);
                if (!txt || !txt.isValid) return false;

                var startIdx = txt.insertionPoints.firstItem().index;
                var endIdx = txt.insertionPoints.lastItem().index;

                var storyChars = story.characters;
                var n = storyChars.length;

                //TASK-0e68bed7: il testo dei caratteri della storia da da (compreso) ad a (escluso); null se un
                //carattere non si legge o se l'intervallo esce dalla storia.
                function testoFra(da, a) {
                    try {
                        if (da < 0 || a > storyChars.length) return null;
                        var testo = "";
                        for (var k = da; k < a; k++) testo += storyChars.item(k).contents;
                        return testo;
                    } catch (eTesto) {
                        return null;
                    }
                }

                //TASK-0e68bed7: dopo il ripristino di un tentativo, rimette lo spazio o la tabulazione che
                //seguiva la parola, se la pulizia degli spazi a inizio riga l'ha tolto. Solo se fra wStart e
                //wEnd c'e' ancora la stessa parola: altrimenti gli indici non sono piu' quelli e non si tocca.
                function rimettiDopoLaParola(wStart, wEnd, parola, dopoLaParola) {
                    if ((dopoLaParola !== " " && dopoLaParola !== "\t") || testoFra(wStart, wEnd) !== parola) return;
                    if (testoFra(wEnd, wEnd + 1) === dopoLaParola) return;
                    try {
                        story.insertionPoints.item(wEnd).contents = dopoLaParola;
                    } catch (eSpazio) { }
                }

                var madeAnyChange = false;

                // più pass: spostare una parola può abilitare altri spostamenti
                var PASS_GUARD = 50;
                for (var pass = 0; pass < PASS_GUARD; pass++) {
                    var changedThisPass = false;
                    var tfBounds = CssFramework.getRealBounds(textFrame);

                    // scansiono i break nel range del frame
                    for (var i = startIdx; i <= endIdx && i < n; i++) {
                        var br = storyChars.item(i);
                        if (!br || !br.isValid) continue;
                        if (br.contents !== "\r") continue;

                        // devo avere carattere prima e dopo
                        if (i - 1 < 0 || i + 1 >= storyChars.length) continue;

                        // trova inizio della prima parola dopo il break (salta spazi/tab)
                        var wStart = i + 1;
                        while (wStart <= endIdx && wStart < storyChars.length) {
                            var c0 = storyChars.item(wStart);
                            if (!c0.isValid) { wStart++; continue; }
                            if (c0.contents === " " || c0.contents === "\t") { wStart++; continue; }
                            break;
                        }
                        if (wStart > endIdx || wStart >= storyChars.length) continue;

                        // se il prossimo non è una lettera/numero, comunque lo considero "token" (ma puoi filtrare se vuoi)
                        // trova fine parola (fino a spazio/tab/\r)
                        var wEnd = wStart;
                        while (wEnd <= endIdx && wEnd < storyChars.length) {
                            var c1 = storyChars.item(wEnd);
                            if (!c1.isValid) { wEnd++; continue; }
                            var s = c1.contents;
                            if (s === " " || s === "\t" || s === "\r") break;
                            wEnd++;
                        }
                        if (wEnd === wStart) continue; // parola vuota

                        // constraint characterSuddivision: stile tra char prima del break e primo char della parola
                        var before = storyChars.item(i - 1);
                        var firstWordChar = storyChars.item(wStart);
                        if (!before.isValid || !firstWordChar.isValid) continue;

                        var styleA = styleNameOfChar(before);
                        var styleB = styleNameOfChar(firstWordChar);

                        if (!canMergeBetweenStyles(styleA, styleB)) {
                            continue; // non posso mettere quella parola sulla riga sopra
                        }

                        // --- PRE-CHECK (veloce) usando lines reali ---
                        // Trovo la line corrente e la precedente a partire dall'indice story i
                        // Nota: i è l'indice del carattere '\r' nello story
                        var ipBeforeBreak = story.insertionPoints.item(i); // insertion point al break
                        var currLine = null;
                        var prevLine = null;

                        try {
                            // line dopo il break: prendo l'insertion point subito dopo e leggo la sua linea
                            var ipAfter = story.insertionPoints.item(i + 1);
                            currLine = ipAfter.lines.item(0);
                            prevLine = ipBeforeBreak.lines.item(0);
                        } catch (eLine) {
                            currLine = null;
                            prevLine = null;
                        }

                        // Se non riesco a risalire alle line, non faccio pre-check (fallback al tentativo classico)
                        if (prevLine && prevLine.isValid && currLine && currLine.isValid) {
                            // IMPORTANTE: passare anche textFrame a getSpaceWidthForLine (canPullFirstWordUp lo usa)
                            if (!canPullFirstWordUp(prevLine, currLine, tfBounds, box.allPageItems)) {
                                continue; // non ci sta, skip senza recompose
                            }
                        }

                        //TASK-0e68bed7: la parola e il carattere che la segue, per il ripristino:
                        //trimLeadingSpacesEachComposedLine toglie lo spazio che, dopo l'a capo inserito, apre la
                        //riga seguente, e se il tentativo falliva le due parole restavano attaccate
                        //("prev\rparolaresto").
                        var parola = testoFra(wStart, wEnd);
                        var dopoLaParola = parola == null ? null : testoFra(wEnd, wEnd + 1);

                        // --- TENTATIVO: sposta solo la prima parola ---
                        // 1) sostituisci break con spazio (lunghezza invariata => indici stabili)
                        br.contents = " ";

                        // 2) inserisci break dopo la parola
                        // wEnd è un insertion point (indice) dopo l'ultimo char della parola
                        var ip = story.insertionPoints.item(wEnd);
                        ip.contents = "\r";

                        // riferimento al break inserito (dopo l'inserimento, è un char a indice wEnd)
                        var insertedBreak = storyChars.item(wEnd);

                        //se la riga è rimasta vuota la eliminiamo
                        trimEmptyComposedLines(textFrame);
                        // pulizia spazi iniziali riga (importante dopo la manovra)
                        trimLeadingSpacesEachComposedLine(textFrame);

                        // ricomponi prima di valutare conflitti
                        try { story.recompose(); } catch (e) { }

                        // verifica: niente conflitti, niente overset
                        var ok = (getConflictingItems().length === 0 && !textFrame.overflows);

                        if (ok) {
                            changedThisPass = true;
                            madeAnyChange = true;

                            // aggiornamenti indici/range: la story è cresciuta di 1 char
                            endIdx += 1;
                            n += 1;

                            // continua a scansionare (ma attenzione: indici dopo wEnd sono shiftati; per semplicità riparto dal pass successivo)
                            break;
                        } else {
                            // --- ROLLBACK ---
                            // rimuovi break inserito e ripristina il break originale
                            try {
                                if (insertedBreak && insertedBreak.isValid && insertedBreak.contents === "\r") {
                                    insertedBreak.remove();
                                }
                            } catch (e2) { }

                            try {
                                // ripristina il carattere al vecchio indice i: essendo stato " " torna "\r"
                                storyChars.item(i).contents = "\r";
                            } catch (e3) { }

                            //TASK-0e68bed7: lo spazio (o tab) dopo la parola, se la pulizia l'ha tolto. Solo se la
                            //parola sta ancora fra wStart e wEnd: altrimenti gli indici non sono piu' quelli.
                            rimettiDopoLaParola(wStart, wEnd, parola, dopoLaParola);

                            trimEmptyComposedLines(textFrame);
                            trimLeadingSpacesEachComposedLine(textFrame);
                            try { story.recompose(); } catch (e4) { }

                            // range torna com'era (se rimozione riuscita)
                            // se per qualche motivo la rimozione non è riuscita, non forzo aggiustamenti qui: lo noteresti dai conflitti.
                        }
                    }

                    if (!changedThisPass) break; // stallo: non si può minimizzare oltre
                }

                return madeAnyChange;
            }

            // function trimEmptyComposedLines(textFrame) {
            //     if (!textFrame || !textFrame.isValid) return;
            //     var story = textFrame.parentStory;
            //     if (!story || !story.isValid) return;
            //     var txt = textFrame.texts.item(0);
            //     if (!txt || !txt.isValid) return;
            //     var startIdx = txt.insertionPoints.firstItem().index;
            //     var endIdx = txt.insertionPoints.lastItem().index;
            //     var storyChars = story.characters;
            //     for (var i = endIdx; i >= startIdx; i--) {
            //         var ch = storyChars.item(i);
            //         if (!ch || !ch.isValid) continue;
            //         if (ch.contents === "\r") {
            //             // controlla se la riga è vuota (solo spazi/tab)
            //             var ipBefore = story.insertionPoints.item(i - 1);
            //             var line = null;
            //             try {
            //                 line = ipBefore.lines.item(0);
            //             } catch (e) {
            //                 line = null;
            //             }
            //             if (line && line.isValid) {
            //                 var isEmpty = true;
            //                 var lineChars = line.characters;
            //                 for (var j = 0; j < lineChars.length; j++) {
            //                     var lc = lineChars.item(j);
            //                     if (!lc || !lc.isValid) continue;
            //                     var s = lc.contents;
            //                     if (s !== " " && s !== "\t" && s !== "\r") {
            //                         isEmpty = false;
            //                         break;
            //                     }
            //                 }
            //                 if (isEmpty) {
            //                     // rimuovi il break
            //                     ch.remove();
            //                 }
            //             }
            //         }
            //     }
            // }

            function trimEmptyComposedLines(textFrame) {
                if (!textFrame || !textFrame.isValid) return;

                var lines;
                try {
                    lines = textFrame.lines;
                } catch (e) {
                    return;
                }
                if (!lines || lines.length === 0) return;

                // Scorri dal basso per evitare problemi di reindex
                for (var i = lines.length - 1; i >= 0; i--) {
                    var line = lines.item(i);
                    if (!line || !line.isValid) continue;

                    var content = "";
                    try {
                        content = line.contents;
                    } catch (e) {
                        continue;
                    }

                    // Normalizzazione aggressiva:
                    // - elimina spazi/tab
                    // - elimina \r
                    // - elimina caratteri invisibili tipici
                    // - elimina eventuali unicode “strani” usati dagli enumerator
                    var cleaned = content
                        .replace(/[ \t\r\n]/g, "")
                        .replace(/\u2028/g, "")
                        .replace(/\u2029/g, "")
                        .replace(/\uFEFF/g, "")
                        .replace(/\u200B/g, "")
                        .replace(/\u202F/g, "")
                        .replace(/\u00A0/g, "");

                    //Dobbiamo controllare se ci sono enumerator per farlo sappiamo che facendo il toSting() del character enumerator otteniamo "[object Character]"
                    var chars = line.characters;
                    for (var cIdx = 0; cIdx < chars.length; cIdx++) {
                        var ch = chars.item(cIdx);
                        if (!ch || !ch.isValid) continue;
                        var chStr = ch.contents.toString();
                        //questo non funzionerà mai perchè contents di un character non sarà mai "[object Character]", se troviamo un nuovo caso di enumerator 
                        //dobbiamo capire come trattarlo qui dentro
                        if (chStr === "[object Character]") {
                            cleaned = cleaned.replace(ch.contents, "");
                        }
                    }

                    // Se dopo la pulizia è vuota, eliminiamo il break finale
                    if (cleaned.length === 0) {
                        try {
                            // La "line" in InDesign finisce sempre prima del return del paragrafo.
                            // Il return è spesso nel carattere successivo nello story.
                            var lastIP = line.insertionPoints.lastItem();
                            var ch = lastIP.characters.item(0);

                            // se è un ritorno a capo, lo togliamo
                            if (ch && ch.isValid && ch.contents === "\r") {
                                ch.remove();
                            } else {
                                // fallback: proviamo a rimuovere l'ultimo carattere della linea se è \r
                                var lastChar = line.characters.lastItem();
                                if (lastChar && lastChar.isValid && lastChar.contents === "\r") {
                                    lastChar.remove();
                                }
                            }
                        } catch (e) {
                            // Se fallisce, ignoriamo e andiamo avanti
                        }
                    }
                }
            }


            function getConflictingItems() {
                var tfB = CssFramework.getRealBounds(textFrame);
                var conflicts = [];

                // Cache bounds righe (eviti di richiamare getBoundsLine 1000 volte per item)
                var tfLines = textFrame.texts.item(0).lines;
                var lineBoundsCache = []; // [{line: Line, b:[t,l,b,r]}]

                for (var li = 0; li < tfLines.length; li++) {
                    var ln = tfLines.item(li);
                    if (!ln || !ln.isValid) continue;
                    var lb = CssFramework.getBoundsLine(ln); // [t,l,b,r]
                    //TASK-0e68bed7: cio' che non e' una riga (getBoundsLine null) non entra nei conflitti; prima
                    //lb[2] lanciava e il reflow usciva a meta'.
                    if (lb == null) continue;
                    lineBoundsCache.push({ line: ln, b: lb, index: li });
                }

                for (var j = 0; j < cachedBoxItems.length; j++) {
                    var item = cachedBoxItems[j];
                    if (!item || !item.isValid) continue;

                    var itB = getCachedBounds(item);
                    if (!itB) continue;

                    if (!boundsIntersect(tfB, itB)) continue;

                    // Narrow-phase: trova righe realmente in conflitto
                    var hitLines = [];
                    for (var k = 0; k < lineBoundsCache.length; k++) {
                        var lb = lineBoundsCache[k].b;

                        // micro-ottimizzazione: se la riga è completamente sopra o sotto l'item, skip
                        if (lb[2] <= itB[0] || lb[0] >= itB[2]) continue;

                        if (boundsIntersect(lb, itB)) {
                            hitLines.push({
                                line: lineBoundsCache[k].line,
                                lineBounds: lb,
                                lineIndex: lineBoundsCache[k].index
                            });
                        }
                    }

                    // Se nessuna riga collide davvero, è un falso positivo: skip
                    if (hitLines.length === 0) continue;

                    conflicts.push({
                        item: item,
                        itemBounds: itB,
                        tfBounds: tfB,
                        lines: hitLines
                    });
                }

                return conflicts;
            }

    
            // --- characterSuddivision parsing ---
            // Regola: default [] => NON permettere che due stili diversi stiano nella stessa riga (separazione forte).
            // Se compilato: ogni entry "a,b,c" indica che questi possono convivere a coppie “a-b”, “b-c” ma non tutti e tre assieme.
            // Implemento: per decidere se posso rimuovere un \r tra due righe, guardo lo stile dell’ultimo char riga sopra e primo char riga sotto.
            // Se []: consentito solo se "contiene" la stessa stringa stile (quindi praticamente uguale criterio per contains).
            function styleNameOfChar(ch) {
                try {
                    var cs = ch.appliedCharacterStyle;
                    if (cs && cs.isValid) return cs.name || "";
                } catch (e) { }
                // fallback: stile paragrafo o none
                return "";
            }
    
            function styleMatchesToken(styleName, token) {
                if (!token) return false;
                return styleName.indexOf(token) !== -1;
            }
    
            // Costruisco una lista di gruppi: [["car1","car2"], ["car2","car3"], ...] da stringhe "car1,car2"
            var sudGroups = [];
            for (var sg = 0; sg < characterSuddivision.length; sg++) {
                var parts = String(characterSuddivision[sg]).split(",");
                var cleaned = [];
                for (var p = 0; p < parts.length; p++) {
                    var t = parts[p].replace(/^\s+|\s+$/g, "");
                    if (t) cleaned.push(t);
                }
                if (cleaned.length) sudGroups.push(cleaned);
            }
    
            function canMergeBetweenStyles(styleA, styleB) {
                // styleA/styleB sono nomi reali degli appliedCharacterStyle
                if (sudGroups.length === 0) {
                    // default: non mischiare stili diversi nella stessa riga
                    // Qui "stesso" lo interpreto come: se uno contiene l'altro? No.
                    // Interpreto: se sono identici, ok. Se diversi, no.
                    return styleA === styleB;
                }
    
                // Con suddivision: permetto merge se esiste un gruppo dove A e B sono “adiacenti” o comunque presenti,
                // ma con regola “catena”: a può con b, b con c, ecc.
                // Qui, per merge tra due righe basta che in almeno un gruppo:
                // - A matcha token i
                // - B matcha token i+1 oppure i-1
                for (var g = 0; g < sudGroups.length; g++) {
                    var grp = sudGroups[g];
                    for (var idx = 0; idx < grp.length; idx++) {
                        if (styleMatchesToken(styleA, grp[idx])) {
                            if (idx > 0 && styleMatchesToken(styleB, grp[idx - 1])) return true;
                            if (idx < grp.length - 1 && styleMatchesToken(styleB, grp[idx + 1])) return true;
                        }
                    }
                }
                return false;
            }
    
            // --- utilità per operare su break in story ---
            function storyIndexOfCharacter(ch) {
                // ch.insertionPoints[0].index è spesso affidabile
                try {
                    return ch.insertionPoints.item(0).index;
                } catch (e) {
                    // fallback brutale: null
                    return null;
                }
            }

            function trimLeadingSpacesEachComposedLine(textFrame) {
                var lines = textFrame.texts.item(0).lines;
                for (var li = 0; li < lines.length; li++) {
                    var line = lines.item(li);
                    if (!line || !line.isValid) continue;

                    // rimuove spazi/tab all'inizio della line finché ci sono
                    while (line.characters.length > 0) {
                        var ch = line.characters.item(0);
                        if (!ch || !ch.isValid) break;
                        if (ch.contents === " " || ch.contents === "\t") {
                            ch.remove();
                        } else {
                            break;
                        }
                    }
                }
            }



            function insertBreakAtSpace(line, spaceCharIndexInLine) {
                // sostituisce lo spazio con \r.
                // Opero sul character della line: se è uno spazio vero.
                var ch = line.characters.item(spaceCharIndexInLine);
                if (!ch || !ch.isValid) return false;
                if (ch.contents !== " ") return false;
    
                var idx = storyIndexOfCharacter(ch);
                if (idx === null) return false;
    
                // sostituisco lo spazio con a-capo
                ch.contents = "\r";
                insertedBreakStoryIndices[idx] = true;
                return true;
            }
    
            function isInsertedBreakByUs(storyIndex) {
                return !!insertedBreakStoryIndices[storyIndex];
            }
    
            function tryRemoveNextMergeableBreakAfter(line) {
                // Cerca nella story dopo questa line un "\r" che:
                // - non sia uno dei nostri break inseriti
                // - sia mergeabile secondo characterSuddivision (stile ultimo char prima del break, primo dopo break)
                // Ritorna true se rimosso.
                var lineText = line; // Line object
                var lastChar = null;
                try {
                    if (lineText.characters.length > 0) {
                        lastChar = lineText.characters.item(lineText.characters.length - 1);
                        // se ultimo è \r, prendo quello prima
                        if (lastChar.contents === "\r" && lineText.characters.length > 1) {
                            lastChar = lineText.characters.item(lineText.characters.length - 2);
                        }
                    }
                } catch (e) { }
    
                if (!lastChar || !lastChar.isValid) return false;
    
                // punto di partenza: fine riga (insertionPoint dopo ultimo char)
                var startIdx = storyIndexOfCharacter(lastChar);
                if (startIdx === null) return false;
    
                // scorriamo un po' avanti nello story per trovare un break candidato
                // Limite scan per non andare in loop infinito
                var scanLimit = 300;
    
                var sp = story.insertionPoints.item(startIdx);
                if (!sp || !sp.isValid) return false;
    
                // lavoriamo su story.characters per indicizzare
                var storyChars = story.characters;
                var n = storyChars.length;
    
                for (var i = startIdx; i < Math.min(n, startIdx + scanLimit); i++) {
                    var c = storyChars.item(i);
                    if (!c || !c.isValid) continue;
                    if (c.contents === "\r") {
                        // if (isInsertedBreakByUs(i)) {
                        //     continue; // non posso rimuovere i nostri break
                        // }
    
                        // stile prima break: carattere i-1 (se esiste), dopo break: i+1
                        if (i - 1 < 0 || i + 1 >= n) continue;
                        var before = storyChars.item(i - 1);
                        var after = storyChars.item(i + 1);
                        if (!before.isValid || !after.isValid) continue;
    
                        var styleA = styleNameOfChar(before);
                        var styleB = styleNameOfChar(after);
    
                        if (canMergeBetweenStyles(styleA, styleB)) {
                            c.contents = " "; // rimpiazzo break con spazio
                            return true;
                        } else {
                            return false;
                        }
                    }
                }
    
                return false;
            }

            
    
            function lineTouchesItemHorizontally(line, itemBounds) {
                // la riga “tocca” l’oggetto se:
                // - overlap in Y tra bounds riga e bounds oggetto
                // - overlap in X tra bounds riga e bounds oggetto
                // Bounds riga: ricostruisco in modo leggero usando left/right dagli offset e top/bottom da baseline/ascent/descent (+ leading extra sarebbe meglio ma per collisioni basta spesso)
                var lineBounds = CssFramework.getBoundsLine(line);
                //TASK-0e68bed7: cio' che non e' una riga (getBoundsLine null) non tocca niente.
                if (lineBounds == null) return false;
                var top = lineBounds[0];
                var bottom = lineBounds[2];
                var left = lineBounds[1];
                var right = lineBounds[3];
    
                var overlapX = !(right <= itemBounds[1] || left >= itemBounds[3]);
                var overlapY = !(bottom <= itemBounds[0] || top >= itemBounds[2]);
                return overlapX && overlapY;
            }
    
            function findBreakSpaceBeforeCollision(line, itemBounds) {
                // Trova uno spazio nella riga tale che il suo endHorizontalOffset sia <= itemBounds.left (o <= itemBounds.right se l'oggetto è “a sinistra”?)
                // Strategia:
                // - se l’oggetto invade da destra (oggetto a destra del testo), soglia = itemBounds[1]
                // - se invade da sinistra, soglia = itemBounds[3]
                // Determino lato in base a dove cade il centro della riga rispetto al box.
                var threshold;
                var lineMid = (line.horizontalOffset + line.endHorizontalOffset) / 2;
                var objMid = (itemBounds[1] + itemBounds[3]) / 2;
                if (objMid >= lineMid) threshold = itemBounds[1]; else threshold = itemBounds[3];
    
                var chars = line.characters;
                var len = chars.length;
    
                // Scorro indietro cercando ' '
                for (var i = len - 1; i >= 0; i--) {
                    var ch = chars.item(i);
                    if (!ch || !ch.isValid) continue;
                    if (ch.contents !== " ") continue;
    
                    var endX = ch.endHorizontalOffset;
                    if (endX <= threshold) return i;
                }
                return -1;
            }
    
            function tryResolveHorizontalConflict(conflict) {
                // trova righe incriminate e mette a capo
                var itemBounds = conflict.itemBounds;
    
                var lines = textFrame.texts.item(0).lines;
                for (var li = 0; li < lines.length; li++) {
                    var line = lines.item(li);
                    if (!line || !line.isValid) continue;
    
                    if (!lineTouchesItemHorizontally(line, itemBounds)) continue;
    
                    var spaceIdx = findBreakSpaceBeforeCollision(line, itemBounds);
                    if (spaceIdx === -1) {
                        // nessuno spazio: non posso spezzare qui senza andare a “spaccare” parole
                        // qui potresti decidere: hyphenation / tracking / fallback. Io lo lascio al fallback pointSize.
                        return false;
                    }
    
                    // inserisco break sostituendo lo spazio
                    if (!insertBreakAtSpace(line, spaceIdx)) return false;
    
                    // poi provo a rimuovere un break successivo mergeabile secondo suddivisione
                    tryRemoveNextMergeableBreakAfter(line);
    
                    return true; // ho fatto una modifica, esco e ricontrollo conflitti
                }
    
                return false;
            }
    
            function tryResolveVerticalByRemovingBreaks() {
                // Prova a ridurre altezza testo rimuovendo break “mergeabili” (non nostri)
                // Strategia: scansiono story in range del textFrame, cerco \r rimuovibili.
                var changed = false;
    
                // range story del frame: non banale; uso textFrame.texts.item(0) per scoprire start/end insertionPoint
                var txt = textFrame.texts.item(0);
                if (!txt || !txt.isValid) return false;
    
                var startIP = txt.insertionPoints.firstItem();
                var endIP = txt.insertionPoints.lastItem();
                if (!startIP.isValid || !endIP.isValid) return false;
    
                var startIdx = startIP.index;
                var endIdx = endIP.index;
    
                var storyChars = story.characters;
    
                for (var i = startIdx; i <= endIdx; i++) {
                    var c = storyChars.item(i);
                    if (!c || !c.isValid) continue;
                    if (c.contents !== "\r") continue;
    
                    if (isInsertedBreakByUs(i)) continue; // non tocco i nostri
    
                    // devo verificare mergeabilità tra char prima e dopo
                    if (i - 1 < 0 || i + 1 >= storyChars.length) continue;
                    var before = storyChars.item(i - 1);
                    var after = storyChars.item(i + 1);
                    if (!before.isValid || !after.isValid) continue;
    
                    var styleA = styleNameOfChar(before);
                    var styleB = styleNameOfChar(after);
    
                    if (canMergeBetweenStyles(styleA, styleB)) {
                        c.contents = " ";
                        changed = true;
                        // faccio una rimozione per iterazione, per controllo graduale
                        break;
                    }
                }
    
                return changed;
            }
    
            function expandFrameIfOverset() {
                if (expandVericalToFindSpace === "none") return false;
                if (!textFrame.overflows) return false;
    
                var expanded = false;
    
                // bounds del frame (geometric bounds, non real bounds)
                var gb = textFrame.geometricBounds; // [t,l,b,r]
    
                for (var step = 0; step < 200; step++) {
                    if (!textFrame.overflows) break;
    
                    var newGb = gb.slice(0);
                    if (expandVericalToFindSpace === "bottom") {
                        newGb[2] = newGb[2] + EXPAND_STEP;
                    } else if (expandVericalToFindSpace === "top") {
                        newGb[0] = newGb[0] - EXPAND_STEP;
                    } else {
                        break;
                    }
    
                    // prima di applicare: verifica che l'espansione non crei collisione con altri items
                    // uso getRealBounds del frame dopo espansione? Non posso senza applicare.
                    // faccio check conservativo usando geometricBounds espansi contro getRealBounds(items).
                    // (è un'approssimazione, ma evita disastri)
                    var wouldCollide = false;
                    var tmpTfB = newGb; // approx
                    for (var j = 0; j < cachedBoxItems.length; j++) {
                        var it = cachedBoxItems[j];
                        if (!it || !it.isValid) continue;

                        var itB = getCachedBounds(it);
                        if (!itB) continue;

                        if (boundsIntersect(tmpTfB, itB)) { wouldCollide = true; break; }
                    }
    
                    if (wouldCollide) break;
    
                    textFrame.geometricBounds = newGb;
                    gb = newGb;
                    expanded = true;
                }
    
                return expanded;
            }
    
            function reducePointSizeAllTextBy1() {
                var txt = textFrame.texts.item(0);
                if (!txt || !txt.isValid) return false;

                // bounds originali da ripristinare
                var originalGB = textFrame.geometricBounds.slice(0);

                // trova pointSize corrente minimo “rappresentativo”
                var cur = null;
                try { cur = txt.characters.item(0).pointSize; } catch (e) { cur = null; }
                if (cur === null || cur === undefined) return false;
                if (cur <= MIN_POINT_SIZE) return false;

                // 1) se overset, espandi temporaneamente finché non lo è più (o fino a un limite ragionevole)
                if (textFrame.overflows) {
                    // espansione semplice: aumenta bottom a step
                    // (se vuoi top, cambia indice 0 invece di 2)
                    var gb = textFrame.geometricBounds.slice(0);
                    var guard = 0;

                    while (textFrame.overflows && guard++ < 500) {
                        gb[2] += 5; // step più grosso per essere veloce
                        textFrame.geometricBounds = gb;
                    }

                    // se ancora overset dopo il tentativo, non garantisco che riesci a scalare tutto
                    // ma comunque provo (meglio di niente)
                }

                // 2) applica riduzione a TUTTO il testo dello story relativo al frame
                // Qui la scelta più robusta è agire su parentStory, ma limitandosi al range del frame.
                var story = textFrame.parentStory;
                if (!story || !story.isValid) {
                    // fallback: almeno sui chars del txt
                    try {
                        var pointSize = Math.max(MIN_POINT_SIZE, cur - 1);
                        txt.characters.everyItem().pointSize = pointSize;
                        //leading
                        txt.characters.everyItem().leading = pointSize;
                        return true;
                    } catch (e2) {
                        return false;
                    } finally {
                        // ripristina bounds
                        textFrame.geometricBounds = originalGB;
                    }
                }

                var startIdx = txt.insertionPoints.firstItem().index;
                var endIdx = txt.insertionPoints.lastItem().index;

                var storyChars = story.characters;
                for (var i = startIdx; i <= endIdx && i < storyChars.length; i++) {
                    var ch = storyChars.item(i);
                    if (!ch || !ch.isValid) continue;

                    var ps = ch.pointSize;
                    if (typeof ps === "number" && isFinite(ps)) {
                        var pointSize = Math.max(MIN_POINT_SIZE, ps - 1);
                        ch.pointSize = pointSize;
                        ch.leading = pointSize;
                    }
                }

                // 3) ripristina bounds originali
                textFrame.geometricBounds = originalGB;

                return true;
            }

            function resolveOversetFirst() {
                // ritorna true se ha fatto qualcosa (o se non era overset), false se bloccato
                if (!textFrame.overflows) return true;

                // 1) prova ad espandere se permesso
                if (expandVericalToFindSpace !== "none") {
                    var didExpand = expandFrameIfOverset(); // la tua funzione
                    if (!textFrame.overflows) return true;
                    // anche se ha espanso ma non basta, continua con compattazione
                }

                // 2) prova a compattare togliendo break consentiti
                // fai qualche tentativo, perché togliere un break può far ricomporre più righe
                var guard = 0;
                while (textFrame.overflows && guard++ < 200) {
                    var didCompact = tryResolveVerticalByRemovingBreaks(); // la tua funzione
                    if (!didCompact) break;
                }

                return !textFrame.overflows;
            }

    
            // === MAIN LOOP ===
            // Strategia:
            // 1) tenta risoluzioni orizzontali (inserisci break) finché ci sono conflitti
            // 2) se overflow, prova expand (se permesso), altrimenti prova compattare (rimuovi break) dove possibile
            // 3) se ancora conflitti e fallback, riduci pointSize e riparti (reset tracking break nostri)
            var fallbackGuard = 0;
            var outerPasses = 0;

            trimEmptyComposedLines(textFrame);
            trimLeadingSpacesEachComposedLine(textFrame);

            while (true) {
                if (outerPasses++ >= MAX_OUTER_PASSES) {
                    console.error("[ERROR] Reflow della descrizione fermato dopo " + MAX_OUTER_PASSES + " passate senza assestarsi.");
                    return false;
                }
                var mainIter = 0;

                // Questo flag decide se possiamo fare fallback pointSize
                var didAnyChangeThisPass = false;

                while (mainIter++ < MAX_MAIN_ITERS) {
                    var changedThisIteration = false;

                    // 1) Overset handling (è una "mossa" a tutti gli effetti)
                    if (textFrame.overflows) {
                        var didExpand = expandFrameIfOverset();
                        if (didExpand) {
                            changedThisIteration = true;
                        } else {
                            var didCompact = tryResolveVerticalByRemovingBreaks();
                            if (didCompact) changedThisIteration = true;
                        }
                    }

                    // 2) Conflitti
                    var conflicts = getConflictingItems();

                    if (conflicts.length > 0) {
                        // Provo risolvere conflitti: se anche uno cambia qualcosa, continuo a iterare
                        for (var c = 0; c < conflicts.length; c++) {
                            var localIter = 0;
                            while (localIter++ < MAX_LOCAL_ITERS) {
                                conflicts[c].tfBounds = CssFramework.getRealBounds(textFrame);
                                var cb = getCachedBounds(conflicts[c].item);
                                if (!cb) {
                                    // item non cache-ato o non valido: trattalo come non risolvibile oppure ricache-alo al volo
                                    // scelta conservativa:
                                    break;
                                }
                                conflicts[c].itemBounds = cb;

                                // Se non intersect broad-phase, passa oltre
                                if (!boundsIntersect(conflicts[c].tfBounds, conflicts[c].itemBounds)) break;

                                // ORIZZONTALE
                                var did = tryResolveHorizontalConflict(conflicts[c]);
                                if (did) {
                                    changedThisIteration = true;
                                    break; // esci localIter, passa al prossimo conflitto (o ricomponi)
                                }

                                // VERTICALE/COMPACT
                                var didV = tryResolveVerticalByRemovingBreaks();
                                if (didV) {
                                    changedThisIteration = true;
                                    break;
                                }

                                // Bloccato su questo conflitto
                                break;
                            }
                            trimEmptyComposedLines(textFrame);
                            trimLeadingSpacesEachComposedLine(textFrame);

                            // Non breakare sul primo conflitto risolto: continua a vedere se ce ne sono altri nello stesso giro
                            // (Se preferisci ricomporre subito, puoi fare un "break" qui e lasciare che il loop riparta.
                        }
                    } else {
                        // Nessun conflitto: se non overset, finito
                        if (!textFrame.overflows) {
                            var didMin = minimizeLinesByPullingWordsUp(textFrame); // o la versione calcolata
                            if (didMin) {
                                trimEmptyComposedLines(textFrame);
                                trimLeadingSpacesEachComposedLine(textFrame);
                                continue; // rientra e ricontrolla (sicurezza)
                            }
                            return true; // già ottimizzato o non ottimizzabile
                        }

                        // Overset senza conflitti: prova ancora a risolvere overset (già fatto sopra, ma qui puoi ribadire)
                        var didExpand2 = expandFrameIfOverset();
                        if (didExpand2) changedThisIteration = true;
                        else {
                            var didCompact2 = tryResolveVerticalByRemovingBreaks();
                            if (didCompact2) changedThisIteration = true;
                        }
                    }

                    trimEmptyComposedLines(textFrame);
                    trimLeadingSpacesEachComposedLine(textFrame);

                    if (changedThisIteration) {
                        didAnyChangeThisPass = true;
                        // Continua: ricomputa bounds/conflicts nella prossima iterazione
                        continue;
                    }

                    // Se arrivi qui: nessuna mossa applicabile in questa iterazione -> stallo locale.
                    break;
                }

                // Check finale dopo aver iterato finché possibile
                var finalConflicts = getConflictingItems();

                if (finalConflicts.length === 0 && !textFrame.overflows) {
                    // fase di ottimizzazione finale
                    var didMin = minimizeLinesByPullingWordsUp(textFrame); // o la versione calcolata
                    if (didMin) {
                        trimEmptyComposedLines(textFrame);
                        trimLeadingSpacesEachComposedLine(textFrame);
                        continue; // rientra e ricontrolla (sicurezza)
                    }
                    return true; // già ottimizzato o non ottimizzabile
                }

                // Se nel pass abbiamo cambiato qualcosa, NON fare fallback: riparti e riprova
                // Questo risolve il tuo caso "Fix1 poi Fix2 crea nuovo conflitto": il pass successivo vede nuove mosse.
                if (didAnyChangeThisPass) {
                    continue;
                }

                // Qui sei davvero in stallo: nessuna operazione ha fatto nulla.
                // Prima prova a risolvere overset (se presente) con la routine dedicata
                if (textFrame.overflows) {
                    var oversetSolved = resolveOversetFirst();
                    if (oversetSolved) continue;
                    // se anche qui non risolve, resti in stallo -> fallback
                }

                if (reducePointSizeFallback) {
                    var ok = reducePointSizeAllTextBy1();
                    if (!ok) {
                        console.error("Non posso ridurre ulteriormente il pointSize.");
                        return false;
                    }

                    // dopo riduzione, reset tracking break e riparti
                    insertedBreakStoryIndices = {};
                    fallbackGuard++;
                    if (fallbackGuard > 50) {
                        console.error("[ERROR] Loop eccessivo nel fallback pointSize.");
                        return false;
                    }
                    continue;
                } else {
                    console.error("[ERROR] Impossibile aggiustare: conflitti/overflow persistenti e fallback disattivato.");
                    return false;
                }
            }

            
        }
        catch(e){
            console.error("Errore in reflowTextFrameAvoidConflicts: " + e.message);
            return false;
        }
    },


    /// Sposta un gruppo perche' segua un altro su un asse, rispettando distanza e lati
    /// dell'ancora, e fermandosi in caso di collisione se l'ancora lo chiede.
    followGroup(gruppoSeguito, gruppoAllineamento, anchor, direction = "x", useTextBounds = false, isItemLinkGruppo = false) {
        try {
            let me = this;
            //I20-1240: la misura del testo di un elemento (getRealBounds: adatta la casella, legge le righe, la
            //rimette) si fa una volta sola per chiamata: prima si ripeteva a ogni confronto. Gli elementi si
            //spostano solo alla fine, quindi le misure restano buone; si restituisce una copia.
            var misureTesto = {};
            var misuraTesto = function (item) {
                var chiave = item != null && item.id != null ? String(item.id) : null;
                if (chiave == null) {
                    return me.getRealBounds(item);
                }
                if (!Object.prototype.hasOwnProperty.call(misureTesto, chiave)) {
                    misureTesto[chiave] = me.getRealBounds(item);
                }
                var misura = misureTesto[chiave];
                return Array.isArray(misura) ? misura.slice() : misura;
            };
            if (!anchor) {
                return false;
            }

            if (direction != "x" && direction != "y") {
                direction = "x";
            }

            // helper: per il gruppo di allineamento, se è itemLink usiamo la graphic interna
            function getTargetItem(wrapperEl) {
                // wrapperEl è l'oggetto di livello.elementi (ha .item, .eliminato, ecc.)
                var baseItem = wrapperEl.item;
                if (!isItemLinkGruppo || !baseItem) {
                    return baseItem;
                }
                try {
                    if (baseItem.graphics && baseItem.graphics.length > 0) {
                        return baseItem.graphics.item(0);
                    }
                } catch (e) {
                    // se qualcosa va storto, fallback al container
                }
                return baseItem;
            }

            //se useTextBounds è true dobbiamo calcolare i bounds del testo per i textframe e per i figli dei gruppi
            var gruppoBounds;
            if (useTextBounds) {
                var boundsList = [];
                for (var i = 0; i < gruppoSeguito.length; i++) {
                    var el = gruppoSeguito[i];
                    boundsList.push(misuraTesto(el.item));
                }
                gruppoBounds = [
                    Math.min(...boundsList.map(b => b[0])),
                    Math.min(...boundsList.map(b => b[1])),
                    Math.max(...boundsList.map(b => b[2])),
                    Math.max(...boundsList.map(b => b[3])),
                ];
            }
            else {
                gruppoBounds = [
                    Math.min(...gruppoSeguito.map(el => el.item.geometricBounds[0])),
                    Math.min(...gruppoSeguito.map(el => el.item.geometricBounds[1])),
                    Math.max(...gruppoSeguito.map(el => el.item.geometricBounds[2])),
                    Math.max(...gruppoSeguito.map(el => el.item.geometricBounds[3])),
                ];
            }


            //I20-1026: i mm dell'ancora, piu' l'eventuale percentuale del gruppo seguito.
            var distanza = this.distanzaDellAncora(anchor, gruppoBounds, direction);

            var spostamentoDaApplicare = [0, 0];
            var allineaAlLato = "left";
            var allineaLato = "left";
            if (direction == "x") {
                allineaAlLato = anchor.allineaAlLato ? this.enumHorizontalReferenceLine(anchor.allineaAlLato) : "left";
                allineaLato = anchor.allineaLato ? this.enumHorizontalReferenceLine(anchor.allineaLato) : "left";
            }
            else if (direction == "y") {
                allineaAlLato = anchor.allineaAlLato ? this.enumVerticalReferenceLine(anchor.allineaAlLato) : "top";
                allineaLato = anchor.allineaLato ? this.enumVerticalReferenceLine(anchor.allineaLato) : "top";
            }

            var elemento = null; // wrapper dell'elemento scelto nel gruppoAllineamento
            for (var g = 0; g < gruppoAllineamento.length; g++) {
                var livello = gruppoAllineamento[g];

                //all'interno del livello scorriamo tutti i suoi elementi per cercare quello più estremo
                if (direction == "x") {
                    if (allineaLato == "left") {
                        var minValore = elemento ? getTargetItem(elemento).geometricBounds[1] : Infinity;
                        for (var e = 0; e < livello.elementi.length; e++) {
                            var el = livello.elementi[e];
                            if (el.eliminato) {
                                continue;
                            }
                            var target = getTargetItem(el);
                            if (!target) continue;

                            var valoreLato = useTextBounds ? misuraTesto(target)[1] : target.geometricBounds[1];
                            if (valoreLato < minValore) {
                                minValore = valoreLato;
                                if (!elemento || valoreLato < (useTextBounds ? misuraTesto(getTargetItem(elemento))[1] : getTargetItem(elemento).geometricBounds[1])) {
                                    elemento = el;
                                }
                            }
                        }
                    }
                    else if (allineaLato == "right") {
                        var maxValore = elemento ? getTargetItem(elemento).geometricBounds[3] : -Infinity;
                        for (var e = 0; e < livello.elementi.length; e++) {
                            var el = livello.elementi[e];
                            if (el.eliminato) {
                                continue;
                            }
                            var target = getTargetItem(el);
                            if (!target) continue;

                            var valoreLato = useTextBounds ? misuraTesto(target)[3] : target.geometricBounds[3];
                            if (valoreLato > maxValore) {
                                maxValore = valoreLato;
                                if (!elemento || valoreLato > (useTextBounds ? misuraTesto(getTargetItem(elemento))[3] : getTargetItem(elemento).geometricBounds[3])) {
                                    elemento = el;
                                }
                            }
                        }
                    }
                    else if (allineaLato == "middle") {
                        var centroGruppo = (gruppoBounds[1] + gruppoBounds[3]) / 2;
                        var minDiff = elemento ? getTargetItem(elemento).geometricBounds[1] - ((getTargetItem(elemento).geometricBounds[3] - getTargetItem(elemento).geometricBounds[1]) / 2) : Infinity;
                        for (var e = 0; e < livello.elementi.length; e++) {
                            var el = livello.elementi[e];
                            if (el.eliminato) {
                                continue;
                            }
                            var target = getTargetItem(el);
                            if (!target) continue;

                            var valoreLato = useTextBounds ? misuraTesto(target) : target.geometricBounds;
                            var centroElemento = (valoreLato[1] + valoreLato[3]) / 2;
                            var diff = Math.abs(centroElemento - centroGruppo);
                            if (diff < minDiff) {
                                minDiff = diff;
                                if (!elemento || diff < Math.abs(((useTextBounds ? (misuraTesto(getTargetItem(elemento))[1] + misuraTesto(getTargetItem(elemento))[3]) : (getTargetItem(elemento).geometricBounds[1] + getTargetItem(elemento).geometricBounds[3])) / 2) - centroGruppo)) {
                                    elemento = el;
                                }
                            }
                        }
                    }
                    else {
                        //mandiamo un avviso messaggioUtente di warn ed eseguiamo come fosse left
                        var minValore = elemento ? getTargetItem(elemento).geometricBounds[1] : Infinity;
                        for (var e = 0; e < livello.elementi.length; e++) {
                            var el = livello.elementi[e];
                            if (el.eliminato) {
                                continue;
                            }
                            var target = getTargetItem(el);
                            if (!target) continue;

                            var valoreLato = useTextBounds ? misuraTesto(target)[1] : target.geometricBounds[1];
                            if (valoreLato < minValore) {
                                minValore = valoreLato;
                                if (!elemento || valoreLato < (useTextBounds ? misuraTesto(getTargetItem(elemento))[1] : getTargetItem(elemento).geometricBounds[1])) {
                                    elemento = el;
                                }
                            }
                        }
                        messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaLato + " non supportato, eseguito come left");
                    }
                }
                else if (direction == "y") {
                    if (allineaLato == "top") {
                        var minValore = elemento ? getTargetItem(elemento).geometricBounds[0] : Infinity;
                        for (var e = 0; e < livello.elementi.length; e++) {
                            var el = livello.elementi[e];
                            if (el.eliminato) {
                                continue;
                            }
                            var target = getTargetItem(el);
                            if (!target) continue;

                            var valoreLato = useTextBounds ? misuraTesto(target)[0] : target.geometricBounds[0];
                            if (valoreLato < minValore) {
                                minValore = valoreLato;
                                if (!elemento || valoreLato < (useTextBounds ? misuraTesto(getTargetItem(elemento))[0] : getTargetItem(elemento).geometricBounds[0])) {
                                    elemento = el;
                                }
                            }
                        }
                    }
                    else if (allineaLato == "bottom") {
                        var maxValore = elemento ? getTargetItem(elemento).geometricBounds[2] : -Infinity;
                        for (var e = 0; e < livello.elementi.length; e++) {
                            var el = livello.elementi[e];
                            if (el.eliminato) {
                                continue;
                            }
                            var target = getTargetItem(el);
                            if (!target) continue;

                            var valoreLato = useTextBounds ? misuraTesto(target)[2] : target.geometricBounds[2];
                            if (valoreLato > maxValore) {
                                maxValore = valoreLato;
                                if (!elemento || valoreLato > (useTextBounds ? misuraTesto(getTargetItem(elemento))[2] : getTargetItem(elemento).geometricBounds[2])) {
                                    elemento = el;
                                }
                            }
                        }
                    }
                    else if (allineaLato == "middle") {
                        var centroGruppo = (gruppoBounds[0] + gruppoBounds[2]) / 2;
                        var minDiff = elemento ? getTargetItem(elemento).geometricBounds[0] - ((getTargetItem(elemento).geometricBounds[2] - getTargetItem(elemento).geometricBounds[0]) / 2) : Infinity;
                        for (var e = 0; e < livello.elementi.length; e++) {
                            var el = livello.elementi[e];
                            if (el.eliminato) {
                                continue;
                            }
                            var target = getTargetItem(el);
                            if (!target) continue;

                            var valoreLato = useTextBounds ? misuraTesto(target) : target.geometricBounds;
                            var centroElemento = (valoreLato[0] + valoreLato[2]) / 2;
                            var diff = Math.abs(centroElemento - centroGruppo);
                            if (diff < minDiff) {
                                minDiff = diff;
                                if (!elemento || diff < Math.abs(((useTextBounds ? (misuraTesto(getTargetItem(elemento))[0] + misuraTesto(getTargetItem(elemento))[2]) : (getTargetItem(elemento).geometricBounds[0] + getTargetItem(elemento).geometricBounds[2])) / 2) - centroGruppo)) {
                                    elemento = el;
                                }
                            }
                        }
                    }
                    else {
                        //mandiamo un avviso messaggioUtente di warn ed eseguiamo come fosse top
                        var minValore = elemento ? getTargetItem(elemento).geometricBounds[0] : Infinity;
                        for (var e = 0; e < livello.elementi.length; e++) {
                            var el = livello.elementi[e];
                            if (el.eliminato) {
                                continue;
                            }
                            var target = getTargetItem(el);
                            if (!target) continue;

                            var valoreLato = useTextBounds ? misuraTesto(target)[0] : target.geometricBounds[0];
                            if (valoreLato < minValore) {
                                minValore = valoreLato;
                                if (!elemento || valoreLato < (useTextBounds ? misuraTesto(getTargetItem(elemento))[0] : getTargetItem(elemento).geometricBounds[0])) {
                                    elemento = el;
                                }
                            }
                        }
                        messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaLato + " non supportato, eseguito come top");
                    }
                }
            }

            if (!elemento) {
                //nessun elemento trovato in questo livello, passiamo al prossimo
                return false;
            }

            var spostamento = [0, 0];
            var targetElemento = getTargetItem(elemento);
            if (!targetElemento) {
                return false;
            }
            //TASK-36599cf9: il centro di un'ancora "middle" e' quello del testo, con useTextBounds.
            var misuraElemento = (useTextBounds ? misuraTesto(targetElemento) : null) || targetElemento.geometricBounds;

            if (direction == "x") {
                if (allineaAlLato == "left") {
                    if (allineaLato == "left") {
                        spostamento[0] = (gruppoBounds[1] + distanza) - targetElemento.geometricBounds[1];
                    }
                    else if (allineaLato == "right") {
                        spostamento[0] = (gruppoBounds[1] + distanza) - targetElemento.geometricBounds[3];
                    }
                    else if (allineaLato == "middle") {
                        var centroElemento = (misuraElemento[1] + misuraElemento[3]) / 2;
                        spostamento[0] = (gruppoBounds[1] + distanza) - centroElemento;
                    }
                    else {
                        spostamento[0] = (gruppoBounds[1] + distanza) - targetElemento.geometricBounds[1];
                        messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaLato + " non supportato, eseguito come left");
                    }
                }
                else if (allineaAlLato == "right") {
                    if (allineaLato == "left") {
                        spostamento[0] = (gruppoBounds[3] - distanza) - targetElemento.geometricBounds[1];
                    }
                    else if (allineaLato == "right") {
                        spostamento[0] = (gruppoBounds[3] - distanza) - targetElemento.geometricBounds[3];
                    }
                    else if (allineaLato == "middle") {
                        var centroElemento = (misuraElemento[1] + misuraElemento[3]) / 2;
                        spostamento[0] = (gruppoBounds[3] - distanza) - centroElemento;
                    }
                    else {
                        spostamento[0] = (gruppoBounds[3] - distanza) - targetElemento.geometricBounds[3];
                        messaggioUtente("Code CSF-10 Attenzione: allineamento " + anchor.allineaLato + " non supportato, eseguito come right");
                    }
                }
                else if (allineaAlLato == "middle") {
                    var centroGruppo = (gruppoBounds[1] + gruppoBounds[3]) / 2;
                    if (allineaLato == "left") {
                        spostamento[0] = (centroGruppo + distanza) - targetElemento.geometricBounds[1];
                    }
                    else if (allineaLato == "right") {
                        spostamento[0] = (centroGruppo + distanza) - targetElemento.geometricBounds[3];
                    }
                    else if (allineaLato == "middle") {
                        var centroElemento = (misuraElemento[1] + misuraElemento[3]) / 2;
                        spostamento[0] = (centroGruppo + distanza) - centroElemento;
                    }
                    else {
                        //TASK-c228b38b: come dice il messaggio, il centro dell'elemento (prima il lato iniziale).
                        spostamento[0] = (centroGruppo + distanza) - (targetElemento.geometricBounds[1] + targetElemento.geometricBounds[3]) / 2;
                        messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaLato + " non supportato, eseguito come middle");
                    }
                }
                else {
                    spostamento[0] = (gruppoBounds[1] + distanza) - targetElemento.geometricBounds[1];
                    messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaAlLato + " non supportato, eseguito come left");
                }
            }
            else {
                if (allineaAlLato == "top") {
                    if (allineaLato == "top") {
                        spostamento[1] = (gruppoBounds[0] + distanza) - targetElemento.geometricBounds[0];
                    }
                    else if (allineaLato == "bottom") {
                        spostamento[1] = (gruppoBounds[0] + distanza) - targetElemento.geometricBounds[2];
                    }
                    else if (allineaLato == "middle") {
                        var centroElemento = (misuraElemento[0] + misuraElemento[2]) / 2;
                        spostamento[1] = (gruppoBounds[0] + distanza) - centroElemento;
                    }
                    else {
                        spostamento[1] = (gruppoBounds[0] + distanza) - targetElemento.geometricBounds[0];
                        messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaLato + " non supportato, eseguito come top");
                    }
                }
                else if (allineaAlLato == "bottom") {
                    if (allineaLato == "top") {
                        spostamento[1] = (gruppoBounds[2] - distanza) - targetElemento.geometricBounds[0];
                    }
                    else if (allineaLato == "bottom") {
                        spostamento[1] = (gruppoBounds[2] - distanza) - targetElemento.geometricBounds[2];
                    }
                    else if (allineaLato == "middle") {
                        var centroElemento = (misuraElemento[0] + misuraElemento[2]) / 2;
                        spostamento[1] = (gruppoBounds[2] - distanza) - centroElemento;
                    }
                    else {
                        spostamento[1] = (gruppoBounds[2] - distanza) - targetElemento.geometricBounds[2];
                        messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaLato + " non supportato, eseguito come bottom");
                    }
                }
                else if (allineaAlLato == "middle") {
                    var centroGruppo = (gruppoBounds[0] + gruppoBounds[2]) / 2;
                    if (allineaLato == "top") {
                        spostamento[1] = (centroGruppo + distanza) - targetElemento.geometricBounds[0];
                    }
                    else if (allineaLato == "bottom") {
                        spostamento[1] = (centroGruppo + distanza) - targetElemento.geometricBounds[2];
                    }
                    else if (allineaLato == "middle") {
                        var centroElemento = (misuraElemento[0] + misuraElemento[2]) / 2;
                        spostamento[1] = (centroGruppo + distanza) - centroElemento;
                    }
                    else {
                        //TASK-c228b38b: come dice il messaggio, il centro dell'elemento (prima il lato iniziale).
                        spostamento[1] = (centroGruppo + distanza) - (targetElemento.geometricBounds[0] + targetElemento.geometricBounds[2]) / 2;
                        messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaLato + " non supportato, eseguito come middle");
                    }
                }
                else {
                    spostamento[1] = (gruppoBounds[0] + distanza) - targetElemento.geometricBounds[0];
                    messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaAlLato + " non supportato, eseguito come top");
                }
            }

            //spostamento da applicare a tutti gli elementi del gruppoAllineamento
            spostamentoDaApplicare = spostamento;


            // bounds per collisioni: qui usiamo SEMPRE il targetItem
            var listBoundsGruppoSeguito = gruppoSeguito.map(el => {
                return misuraTesto(el.item);
            });

            var listBoundsGruppoAllineamento = [];

            for (var g = 0; g < gruppoAllineamento.length; g++) {
                var gruppo = gruppoAllineamento[g];

                if (gruppo.livelloEliminato) {
                    continue;
                }

                for (var e = 0; e < gruppo.elementi.length; e++) {
                    var elemWrapper = gruppo.elementi[e];

                    if (elemWrapper.eliminato) {
                        continue;
                    }

                    var target = getTargetItem(elemWrapper);
                    if (!target) continue;

                    //TASK-15145953: da dove parte l'elemento, misurato come dopo lo spostamento: serve a soloVerso.
                    var boundsPrima = useTextBounds ? misuraTesto(target) : target.geometricBounds;
                    var boundsPostSpostamento = [
                        boundsPrima[0] + spostamentoDaApplicare[1],
                        boundsPrima[1] + spostamentoDaApplicare[0],
                        boundsPrima[2] + spostamentoDaApplicare[1],
                        boundsPrima[3] + spostamentoDaApplicare[0],
                    ];

                    listBoundsGruppoAllineamento.push({
                        item: target,
                        boundsPostSpostamento: boundsPostSpostamento,
                        boundsPrima: boundsPrima
                    });
                }
            }

            // --- collisioni e spostamento finale rimangono invariati, lavorano su item = target ---

            if (anchor.stopOnCollision) {
                var collisioneRilevata = true;
                var securityCounter = 1000;
                while (collisioneRilevata && securityCounter > 0) {

                    collisioneRilevata = false;
                    for (var j = 0; j < listBoundsGruppoAllineamento.length; j++) {
                        var boundsAllineamento = listBoundsGruppoAllineamento[j];

                        for (var i = 0; i < listBoundsGruppoSeguito.length; i++) {
                            var boundsSeguito = listBoundsGruppoSeguito[i];

                            if (this.checkCollision(boundsSeguito, boundsAllineamento.boundsPostSpostamento)) {

                                var spostamentoCollisione = 0;
                                if (direction == "x") {
                                    if (allineaLato == "left") {
                                        spostamentoCollisione = boundsSeguito[3] - boundsAllineamento.boundsPostSpostamento[1];
                                    }
                                    else if (allineaLato == "right") {
                                        spostamentoCollisione = boundsSeguito[1] - boundsAllineamento.boundsPostSpostamento[3];
                                    }
                                    else if (allineaLato == "middle") {
                                        var distanzaLeft = Math.abs(boundsSeguito[1] - boundsAllineamento.boundsPostSpostamento[3]);
                                        var distanzaRight = Math.abs(boundsSeguito[3] - boundsAllineamento.boundsPostSpostamento[1]);
                                        if (distanzaLeft <= distanzaRight) {
                                            spostamentoCollisione = boundsSeguito[3] - boundsAllineamento.boundsPostSpostamento[1];
                                        }
                                        else {
                                            spostamentoCollisione = boundsSeguito[1] - boundsAllineamento.boundsPostSpostamento[3];
                                        }
                                    }
                                    else {
                                        spostamentoCollisione = boundsSeguito[3] - boundsAllineamento.boundsPostSpostamento[1];
                                        messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaLato + " non supportato, eseguito come left");
                                    }
                                }
                                else {
                                    if (allineaLato == "top") {
                                        spostamentoCollisione = boundsSeguito[2] - boundsAllineamento.boundsPostSpostamento[0];
                                    }
                                    else if (allineaLato == "bottom") {
                                        spostamentoCollisione = boundsSeguito[0] - boundsAllineamento.boundsPostSpostamento[2];
                                    }
                                    else if (allineaLato == "middle") {
                                        var distanzaTop = Math.abs(boundsSeguito[0] - boundsAllineamento.boundsPostSpostamento[2]);
                                        var distanzaBottom = Math.abs(boundsSeguito[2] - boundsAllineamento.boundsPostSpostamento[0]);
                                        if (distanzaTop <= distanzaBottom) {
                                            spostamentoCollisione = boundsSeguito[2] - boundsAllineamento.boundsPostSpostamento[0];
                                        }
                                        else {
                                            spostamentoCollisione = boundsSeguito[0] - boundsAllineamento.boundsPostSpostamento[2];
                                        }
                                    }
                                    else {
                                        spostamentoCollisione = boundsSeguito[2] - boundsAllineamento.boundsPostSpostamento[0];
                                        messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaLato + " non supportato, eseguito come top");
                                    }
                                }

                                for (var k = 0; k < listBoundsGruppoAllineamento.length; k++) {
                                    if (direction == "x") {
                                        listBoundsGruppoAllineamento[k].boundsPostSpostamento[1] += spostamentoCollisione;
                                        listBoundsGruppoAllineamento[k].boundsPostSpostamento[3] += spostamentoCollisione;
                                    }
                                    else {
                                        listBoundsGruppoAllineamento[k].boundsPostSpostamento[0] += spostamentoCollisione;
                                        listBoundsGruppoAllineamento[k].boundsPostSpostamento[2] += spostamentoCollisione;
                                    }
                                }

                                collisioneRilevata = true;
                                securityCounter--;
                                break;
                            }
                        }
                        if (collisioneRilevata) {
                            break;
                        }
                    }
                }

                if (securityCounter == 0) {
                    console.error("Follow Anchor: Rilevato possibile ciclo infinito nel calcolo dello spostamento per evitare collisioni, l'operazione di follow potrebbe non essere stata completata correttamente");
                }

            }

            //TASK-15145953: un'ancora con soloVerso non sposta il gruppo se lo spostamento finale, collisioni
            //comprese, va nell'altro verso: cosi' fra due ancore vale la piu' lontana.
            if (this.versoNonConsentito(anchor.soloVerso, listBoundsGruppoAllineamento, direction)) {
                console.log("Follow Anchor: spostamento saltato, va contro soloVerso " + anchor.soloVerso);
                return false;
            }

            for (var k = 0; k < listBoundsGruppoAllineamento.length; k++) {
                var elementoItem = listBoundsGruppoAllineamento[k].item;
                if (direction == "x") {
                    if (allineaLato == "left") {
                        let deltaX = listBoundsGruppoAllineamento[k].boundsPostSpostamento[1] - elementoItem.geometricBounds[1];
                        elementoItem.move(undefined, [deltaX, 0]);
                    }
                    else if (allineaLato == "right") {
                        let deltaX = listBoundsGruppoAllineamento[k].boundsPostSpostamento[3] - elementoItem.geometricBounds[3];
                        elementoItem.move(undefined, [deltaX, 0]);
                    }
                    else if (allineaLato == "middle") {
                        //TASK-36599cf9: dalla misura di partenza a quella d'arrivo (prima il verso era invertito).
                        let deltaX = listBoundsGruppoAllineamento[k].boundsPostSpostamento[1] - listBoundsGruppoAllineamento[k].boundsPrima[1];
                        elementoItem.move(undefined, [deltaX, 0]);
                    }
                }
                else {
                    if (allineaLato == "top") {
                        let deltaY = listBoundsGruppoAllineamento[k].boundsPostSpostamento[0] - elementoItem.geometricBounds[0];
                        elementoItem.move(undefined, [0, deltaY]);
                    }
                    else if (allineaLato == "bottom") {
                        let deltaY = listBoundsGruppoAllineamento[k].boundsPostSpostamento[2] - elementoItem.geometricBounds[2];
                        elementoItem.move(undefined, [0, deltaY]);
                    }
                    else if (allineaLato == "middle") {
                        //TASK-36599cf9: dalla misura di partenza a quella d'arrivo (prima il verso era invertito).
                        let deltaY = listBoundsGruppoAllineamento[k].boundsPostSpostamento[0] - listBoundsGruppoAllineamento[k].boundsPrima[0];
                        elementoItem.move(undefined, [0, deltaY]);
                    }
                }
            }

            return true;
        }
        catch (err) {
            console.error("Follow Anchor: Errore imprevisto durante il follow del gruppo", err);
            messaggioUtente("Code CSF-11 Attenzione: Errore generico durante il follow del gruppo");
            return false;
        }
    },

    /// TASK-15145953: se lo spostamento di un'ancora di follow va contro il suo soloVerso (0: solo verso
    /// l'inizio dell'asse, sinistra o alto; 1: solo verso la fine, destra o basso). misureGruppo: gli
    /// elementi come li prepara followGroup, con boundsPrima e boundsPostSpostamento misurati allo stesso
    /// modo. Si confronta con === perche' lo 0 e' un valore. Senza soloVerso, o con un valore diverso da
    /// 0 e 1, mai. Pura.
    versoNonConsentito(soloVerso, misureGruppo, direction) {
        if (soloVerso !== 0 && soloVerso !== 1) {
            return false;
        }
        var indice = direction == "x" ? 1 : 0;
        var tolleranza = 0.001;
        return (misureGruppo || []).some(function (b) {
            var delta = b.boundsPostSpostamento[indice] - b.boundsPrima[indice];
            return soloVerso === 0 ? delta > tolleranza : delta < -tolleranza;
        });
    },

    /// Come followGroup, ma il bersaglio e' un punto fisso del box invece di un altro gruppo.
    ///
    /// TASK-c228b38b: un'ancora puo' dichiarare in "elementi" le etichette a cui si applica (anche con
    /// *); senza elenco, o con l'elenco vuoto, vale per tutti gli elementi della regola. Delle ancore
    /// senza elenco si applica solo la prima con le condizioni vere, come prima; quelle con elenco si
    /// valutano tutte, in ordine, prima o dopo. Su un asse un elemento gia' posizionato da un'ancora
    /// precedente della regola non si ritocca. Cosi' un Plugin che non conosce l'elenco, con l'ancora
    /// con elenco scritta dopo quella senza, si ferma alla prima e fa quello che faceva.
    ///
    /// Restituisce gli assi posizionati { x, y }, con quelli dell'aggancio che l'ha preceduta. Quando
    /// un'ancora con elenco ha lavorato, il risultato porta anche itemPerAsse: per asse gli item
    /// posizionati, null se tutti; scartaSpostamentiRicollocati lo usa. E' non enumerabile perche' chi
    /// confronta { x, y } non lo veda: il risultato va passato com'e', una copia lo perde.
    followStaticAnchor(box, gruppoAllineamento, anchor, mappaBoxOriginale, itemRef, allineamentiRiusciti, isItemLinkGruppo = false) {

        if (gruppoAllineamento.length == 0) {
            return true;
        }

        // helper: se è un gruppo itemLink, lavoriamo sulla graphic interna
        function getTargetItem(elementoWrapper) {
            var baseItem = elementoWrapper.item;
            if (!isItemLinkGruppo || !baseItem) {
                return baseItem;
            }
            try {
                if (baseItem.graphics && baseItem.graphics.length > 0) {
                    return baseItem.graphics.item(0);
                }
            } catch (e) {
                // fallback al container se qualcosa va storto
            }
            return baseItem;
        }

        //TASK-b4b2614f: gli assi su cui l'ancora posiziona gli elementi, per restituirli.
        var assiDellAncora = { x: false, y: false };
        //TASK-c228b38b: per asse, gli elementi gia' posizionati da un'ancora di questa regola.
        var posizionati = { x: [], y: [] };
        var conElenco = { x: false, y: false };
        var me = this;

        var daApplicare = this.ancoreStaticheApplicabili(anchor, listSetCondizioni => this.checkAllConditions(mappaBoxOriginale, itemRef, listSetCondizioni, box));
        for (var i = 0; i < daApplicare.length; i++) {
            var singleAnchor = daApplicare[i];
            var elenco = this.elencoDellAncora(singleAnchor);

            //lo spostamento comune di quest'ancora, per asse, e gli elementi a cui va applicato
            var spostamentoDaApplicare = [0, 0];
            var daSpostareInsieme = { x: [], y: [] };

            [["x", "xAnchor", 0], ["y", "yAnchor", 1]].forEach(function (voce) {
                var asse = voce[0];
                var ancoraAsse = singleAnchor[voce[1]];
                var indice = voce[2];
                if (!ancoraAsse || allineamentiRiusciti[asse]) {
                    return;
                }
                assiDellAncora[asse] = true;
                if (elenco != null) {
                    conElenco[asse] = true;
                }

                var bb = box.geometricBounds;
                var distanza = me.distanzaAncoraStatica(ancoraAsse.distance, asse == "x" ? bb[3] - bb[1] : bb[2] - bb[0], asse);

                for (var g = 0; g < gruppoAllineamento.length; g++) {
                    var gruppo = gruppoAllineamento[g];

                    if (gruppo.livelloEliminato) {
                        continue;
                    }

                    //TASK-c228b38b: il minimo parte dal primo elemento che l'ancora sposta davvero, non dal
                    //primo per posizione, che puo' essere escluso, eliminato o senza oggetto.
                    var minimo = null;
                    var delLivello = [];

                    for (var e = 0; e < gruppo.elementi.length; e++) {
                        var elemento = gruppo.elementi[e];

                        if (elemento.eliminato || !me.elementoNellElenco(elemento, elenco) || posizionati[asse].indexOf(elemento) >= 0) {
                            continue;
                        }

                        var targetItem = getTargetItem(elemento);
                        if (!targetItem) {
                            continue;
                        }

                        var spostamento = me.spostamentoVersoIlBox(bb, targetItem.geometricBounds, distanza, ancoraAsse.allineaAlLato, ancoraAsse.allineaLato, asse);
                        if (minimo == null || Math.abs(spostamento) < Math.abs(minimo)) {
                            minimo = spostamento;
                        }
                        delLivello.push({ elemento: elemento, item: targetItem });
                    }

                    if (minimo == null) {
                        continue;
                    }

                    //se applyToSingleLevels è true invece che calcolare lo spostamento minimo e spostare tutti come un gruppo muoviamo tutti gli elementi di questo livello singolarmente
                    //in questo modo ogni livello si allinea singolarmente
                    if (ancoraAsse.applyToSingleLevels) {
                        delLivello.forEach(function (d) {
                            d.item.move(undefined, asse == "x" ? [minimo, 0] : [0, minimo]);
                            posizionati[asse].push(d.elemento);
                        });
                    }
                    else {
                        //spostamento da applicare è il minimo tra tutti gli elementi del gruppo di allineamento
                        if (daSpostareInsieme[asse].length == 0 || Math.abs(minimo) < Math.abs(spostamentoDaApplicare[indice])) {
                            spostamentoDaApplicare[indice] = minimo;
                        }
                        delLivello.forEach(function (d) { daSpostareInsieme[asse].push(d); });
                    }
                }
            });

            //applichiamo lo spostamento comune agli elementi che quest'ancora sposta insieme, asse per asse
            var spostamenti = new Map();
            [["x", 0], ["y", 1]].forEach(function (voce) {
                daSpostareInsieme[voce[0]].forEach(function (d) {
                    posizionati[voce[0]].push(d.elemento);
                    var delta = spostamenti.get(d.item) || [0, 0];
                    delta[voce[1]] = spostamentoDaApplicare[voce[1]];
                    spostamenti.set(d.item, delta);
                });
            });
            spostamenti.forEach(function (delta, item) {
                me.spostaElemento(item, delta[0], delta[1]);
            });
        }

        //TASK-b4b2614f: gli assi su cui la regola ha posizionato i suoi elementi, con l'aggancio che
        //l'ha preceduta (allineamentiRiusciti) e con quest'ancora. Prima non restituiva niente.
        var esito = {
            x: (allineamentiRiusciti != null && allineamentiRiusciti.x === true) || assiDellAncora.x,
            y: (allineamentiRiusciti != null && allineamentiRiusciti.y === true) || assiDellAncora.y
        };
        //TASK-c228b38b: con un'ancora con elenco, quali elementi ha posizionato su ciascun asse (null =
        //tutti). Non enumerabile: chi confronta { x, y } non lo vede.
        if (conElenco.x || conElenco.y) {
            var perAsse = {};
            ["x", "y"].forEach(function (asse) {
                perAsse[asse] = conElenco[asse] && !(allineamentiRiusciti != null && allineamentiRiusciti[asse] === true)
                    ? posizionati[asse].map(el => el.item)
                    : null;
            });
            Object.defineProperty(esito, "itemPerAsse", { value: perAsse, enumerable: false });
        }
        return esito;
    },

    /// TASK-c228b38b: le ancore statiche di una regola da applicare, in ordine. Delle ancore senza
    /// elenco di elementi vale la prima con le condizioni vere, come prima; quelle con elenco valgono
    /// tutte, con le condizioni vere. verificaCondizioni riceve listSetCondizioni; senza, un'ancora con
    /// condizioni non vale. La usano followStaticAnchor e latiTracciaBase, che devono scegliere uguale.
    ancoreStaticheApplicabili(ancore, verificaCondizioni) {
        var scelte = [];
        var senzaElenco = false;
        for (var i = 0; i < (ancore || []).length; i++) {
            var ancora = ancore[i];
            var conElenco = this.elencoDellAncora(ancora) != null;
            if (!conElenco && senzaElenco) {
                continue;
            }
            var condizioni = ancora.listSetCondizioni;
            if (condizioni && condizioni.length > 0 && !(verificaCondizioni && verificaCondizioni(condizioni))) {
                continue;
            }
            senzaElenco = senzaElenco || !conElenco;
            scelte.push(ancora);
        }
        return scelte;
    },

    /// TASK-c228b38b: le etichette a cui si applica un'ancora statica; null se valgono tutti gli
    /// elementi della regola (elenco assente o vuoto).
    elencoDellAncora(ancora) {
        var elenco = ancora != null && Array.isArray(ancora.elementi)
            ? ancora.elementi.filter(e => e != null && String(e).trim() !== "")
            : [];
        return elenco.length > 0 ? elenco : null;
    },

    /// TASK-c228b38b: se un elemento di un gruppo di allineamento ({ label, item }) e' nell'elenco di
    /// un'ancora, con la stessa lettura dei livelli: etichetta parsata, * e suffissi come
    /// makeRegexFromGroupName. Senza elenco ci sono tutti.
    elementoNellElenco(elemento, elenco) {
        if (elenco == null) {
            return true;
        }
        var label = elemento != null && elemento.label != null
            ? elemento.label
            : (elemento != null && elemento.item != null ? Utility.parseLabel(elemento.item.label) : "");
        return elenco.some(nome => this.makeRegexFromGroupName(nome).test(label));
    },

    /// La distanza di un'ancora statica in mm: un numero vale come mm, una stringa con % come
    /// percentuale della misura del box sull'asse (larghezza per x, altezza per y), una stringa senza
    /// % come mm. Vuota o assente: 0.
    distanzaAncoraStatica(distance, misuraBox, asse) {
        if (typeof distance == "number") {
            return distance;
        }
        if (distance == null || distance === "") {
            return 0;
        }
        var testo = String(distance);
        var numero = parseFloat(testo.replace(",", ".").replace("%", ""));
        if (isNaN(numero)) {
            messaggioUtente("Code CSF-12 Attenzione: distanza " + asse.toUpperCase() + " dell'anchor statica non valida, usato 0");
            console.error("Follow Static Anchor: distanza " + asse.toUpperCase() + " dell'anchor statica non valida, usato 0");
            return 0;
        }
        return testo.indexOf("%") > -1 ? misuraBox * numero / 100 : numero;
    },

    /// Lo spostamento lungo un asse che porta il lato allineaLato dell'elemento sul lato allineaAlLato
    /// del box, alla distanza data (verso l'interno per i lati iniziale e finale, in avanti dal centro).
    /// bounds come geometricBounds. Un lato dell'elemento non riconosciuto vale come quello del box,
    /// con la CSF-10; sul centro, il centro dell'elemento (prima prendeva il lato iniziale). Un lato
    /// del box non riconosciuto: sull'asse x vale l'inizio, con la CSF-10; sull'asse y nessuno
    /// spostamento, come prima.
    spostamentoVersoIlBox(boxBounds, elementoBounds, distanza, allineaAlLatoEnum, allineaLatoEnum, asse) {
        var x = asse == "x";
        var inizio = x ? 1 : 0;
        var fine = x ? 3 : 2;
        var nomeInizio = x ? "left" : "top";
        var nomeFine = x ? "right" : "bottom";
        var leggi = valore => x ? this.enumHorizontalReferenceLine(valore) : this.enumVerticalReferenceLine(valore);
        var allineaAlLato = allineaAlLatoEnum ? leggi(allineaAlLatoEnum) : nomeInizio;
        var allineaLato = allineaLatoEnum ? leggi(allineaLatoEnum) : nomeInizio;

        var bersaglio;
        if (allineaAlLato == nomeInizio) {
            bersaglio = boxBounds[inizio] + distanza;
        }
        else if (allineaAlLato == nomeFine) {
            bersaglio = boxBounds[fine] - distanza;
        }
        else if (allineaAlLato == "middle") {
            bersaglio = (boxBounds[inizio] + boxBounds[fine]) / 2 + distanza;
        }
        else if (x) {
            //mandiamo un avviso messaggioUtente di warn ed eseguiamo come fosse left
            messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaAlLato + " non supportato, eseguito come left");
            return (boxBounds[inizio] + distanza) - elementoBounds[inizio];
        }
        else {
            return 0;
        }

        var centroElemento = (elementoBounds[inizio] + elementoBounds[fine]) / 2;
        if (allineaLato == nomeInizio) {
            return bersaglio - elementoBounds[inizio];
        }
        if (allineaLato == nomeFine) {
            return bersaglio - elementoBounds[fine];
        }
        if (allineaLato == "middle") {
            return bersaglio - centroElemento;
        }
        //mandiamo un avviso messaggioUtente di warn ed eseguiamo come il lato del box
        messaggioUtente("Code CSF-10 Attenzione: allineamento " + allineaLato + " non supportato, eseguito come " + allineaAlLato);
        if (allineaAlLato == "middle") {
            return bersaglio - centroElemento;
        }
        return bersaglio - elementoBounds[allineaAlLato == nomeInizio ? inizio : fine];
    },


    checkCollision(boundsA, boundsB) {
        // Controlla se due bounding box si sovrappongono
        return !(boundsA[2] <= boundsB[0] || // A è a sinistra di B
            boundsA[0] >= boundsB[2] || // A è a destra di B
            boundsA[3] <= boundsB[1] || // A è sopra B
            boundsA[1] >= boundsB[3]);   // A è sotto B
    },

    /// Applica in ordine i fit dichiarati per ogni etichetta.
    finalFit(mappaBoxOriginale, fitRichiesti) {
        //fitRichiesti è un array di
        // {
        //     "nomiElementi": ["string"], //l'etichetta dell'elemento che deve subire il fit
        //     "Fit": ["sting"] //i fit da effettuare in ordine i valori possono essere "FRAME_TO_CONTENT", "CONTENT_TO_FRAME", "PROPORTIONALLY"
        // }

        //scorriamo i fit richiesti
        for (var f = 0; f < fitRichiesti.length; f++) {
            var fitRichiesto = fitRichiesti[f];

            //cerchiamo gli elementi nell'array listGruppoAllineamento
            var elementiTrovati = [];
            for (var i = 0; i < fitRichiesto.nomiElementi.length; i++) {
                var nomeElemento = fitRichiesto.nomiElementi[i];
                //usiamo di nuovo le regex per cercare l'elemento
                var regex = this.makeRegexFromGroupName(nomeElemento);

                for (var key in mappaBoxOriginale) {
                    if (regex.test(key) && !mappaBoxOriginale[key].eliminato) {
                        elementiTrovati.push({item: mappaBoxOriginale[key].item, fitRichiesto: fitRichiesto.fit});
                        //break;
                    }
                }
            }

            if (elementiTrovati.length > 0) {
                //eseguiamo i fit richiesti in ordine per ogni elemento trovato
                for (var e = 0; e < elementiTrovati.length; e++) {
                    var elementoTrovato = elementiTrovati[e];
                    for (var fitIndex = 0; fitIndex < elementoTrovato.fitRichiesto.length; fitIndex++) {
                        var fitType = this.enumFitOperation(elementoTrovato.fitRichiesto[fitIndex]);
                        if (fitType == "FRAME_TO_CONTENT") {
                            try {
                                elementoTrovato.item.fit(FitOptions.FRAME_TO_CONTENT);
                            } catch (error) {
                                messaggioUtente("Code CSF-11 Attenzione: impossibile eseguire il fit FRAME_TO_CONTENT sull'elemento " + elementoTrovato.item.name + ", operazione ignorata");
                            }
                        }
                        else if (fitType == "CONTENT_TO_FRAME") {
                            try {
                                elementoTrovato.item.fit(FitOptions.CONTENT_TO_FRAME);
                            } catch (error) {
                                messaggioUtente("Code CSF-11 Attenzione: impossibile eseguire il fit CONTENT_TO_FRAME sull'elemento " + elementoTrovato.item.name + ", operazione ignorata");
                            }
                        }
                        else if (fitType == "PROPORTIONALLY") {
                            try {
                                elementoTrovato.item.fit(FitOptions.PROPORTIONALLY);
                            } catch (error) {
                                messaggioUtente("Code CSF-11 Attenzione: impossibile eseguire il fit PROPORTIONALLY sull'elemento " + elementoTrovato.item.name + ", operazione ignorata");
                            }
                        }
                        else if (fitType == "FILL_PROPORTIONALLY") {
                            try {
                                elementoTrovato.item.fit(FitOptions.FILL_PROPORTIONALLY);
                            } catch (error) {
                                messaggioUtente("Code CSF-11 Attenzione: impossibile eseguire il fit FILL_PROPORTIONALLY sull'elemento " + elementoTrovato.item.name + ", operazione ignorata");
                            }
                        }
                        //TASK-99de57d1: l'immagine larga (o alta) quanto la cornice, centrata sull'altro asse.
                        else if (fitType == "FILL_WIDTH_CENTERED" || fitType == "FILL_HEIGHT_CENTERED") {
                            try {
                                SistemazioneFoto.adattaImmagine(elementoTrovato.item, fitType == "FILL_WIDTH_CENTERED" ? "larghezza" : "altezza");
                            } catch (error) {
                                messaggioUtente("Code CSF-11 Attenzione: impossibile eseguire il fit " + fitType + " sull'elemento " + elementoTrovato.item.name + ", operazione ignorata");
                            }
                        }
                        else {
                            messaggioUtente("Code CSF-11 Attenzione: tipo di fit " + fitType + " non riconosciuto per l'elemento " + elementoTrovato.item.name + ", operazione ignorata");
                        }
                    }
                }
            }
        }
            
    },

    /// I sette enum qui di seguito traducono in nomi i numeri che arrivano dalla configurazione
    /// del cliente. Tutti tornano null su un valore sconosciuto, tranne enumPriorityAxis che
    /// torna "x": per l'asse prioritario esiste un default sensato, per gli altri no, e un null
    /// fa saltare la regola invece di applicarla a caso.
    enumAxisResizeMode(numericValue){
        switch(numericValue){
            case 0:
                return "proporzionale";
            case 1:
                return "ingrandimento_lineare";
            case 2:
                return "spostamento_lineare";
            case 3:
                return "spostamento_lineare_centrato";
            default:
                return null;
        }
    },

    /// TASK-33f53eb5: lo spazio fra un livello e quello presente subito prima: il suo
    /// spazioDalPrecedente se e' un numero (mm, anche negativo), altrimenti lo spazio unico dei
    /// livelli (spacingLivelli), null se non c'e' nemmeno quello. Pura.
    spazioFraLivelli(spazioDelLivello, spazioUnico) {
        if (spazioDelLivello != null && spazioDelLivello !== "" && isFinite(Number(spazioDelLivello))) {
            return Number(spazioDelLivello);
        }
        return spazioUnico != null && isFinite(Number(spazioUnico)) ? Number(spazioUnico) : null;
    },

    enumLetturaLivelli(numericValue){
        switch(numericValue){
            case 0:
                return "colonne_left_to_right";
            case 1:
                return "colonne_right_to_left";
            case 2:
                return "righe_top_to_bottom";
            case 3:
                return "righe_bottom_to_top";
            default:
                return null;
        }
    },

    enumInternalAnchor(numericValue){
        switch(numericValue){
            case 0:
                return "left";
            case 1:
                return "right";
            case 2:
                return "top";
            case 3:
                return "bottom";
            default:
                return null;
        }
    },

    enumVerticalReferenceLine(numericValue){
        switch(numericValue){
            case 0:
                return "top";
            case 1:
                return "bottom";
            case 2:
                return "middle";
            default:
                return null;
        }
    },
    
    enumHorizontalReferenceLine(numericValue){
        switch(numericValue){
            case 0:
                return "left";
            case 1:
                return "right";
            case 2:
                return "middle";
            default:
                return null;
        }
    },

    enumPriorityAxis(numericValue){
        switch(numericValue){
            case 0:
                return "x";
            case 1:
                return "y";
            default:
                return "x";
        }
    },

    enumFitOperation(numericValue){
        switch(numericValue){
            case 0:
                return "FRAME_TO_CONTENT";
            case 1:
                return "CONTENT_TO_FRAME";
            case 2:
                return "PROPORTIONALLY";
            case 3:
                return "FILL_PROPORTIONALLY";
            //TASK-99de57d1
            case 4:
                return "FILL_WIDTH_CENTERED";
            case 5:
                return "FILL_HEIGHT_CENTERED";
            default:
                return null;
        }
    },
}

module.exports = CssFramework;
