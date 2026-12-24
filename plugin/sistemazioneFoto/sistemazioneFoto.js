/// I20-1009: la sistemazione delle foto nel box, la parte che parla con InDesign.
///
/// Due passi, sempre in coppia: getSpazioImpaginazione(box) trova dove c'e' posto - gli
/// ostacoli, i rettangoli liberi - e fixFoto(box, candidate, obstacles) ci fa stare le foto
/// senza che si sovrappongano, scegliendo lo spazio con sceltaSpazio.
///
/// Il concetto sta in questa cartella, in quattro file:
///   sistemazioneFoto.js  questo: legge e scrive il documento, quindi sotto Node non si carica
///   spazioLibero.js      il calcolo dei rettangoli liberi, puro e verificato dai test
///   sceltaSpazio.js      quale rettangolo vince, puro e verificato dai test
///   selezioneFoto.js     I20-1130: cosa prende "Seleziona tutte le foto", puro e verificato dai test
///
/// Prima stava dentro CssFramework.js, mescolato a ridimensionamenti, allineamenti e
/// segnalazioni conflitti. CssFramework tiene ancora getSpazioImpaginazione, fixFoto e
/// safeFitToContent come rimandi a questo modulo, perche' le agenzie li chiamano da li'.
///
/// Da CssFramework prende sei cose che restano sue: makeRegexFromGroupName, i tre
/// lettori della configurazione del box (getSceltaSpazioFoto, getEstensioniFoto,
/// getConfigurazioneFixFoto), il
/// controllo delle segnalazioni conflitti e il suo interruttore. Le chiede al momento della
/// chiamata, con cssFramework(): CssFramework carica questo modulo in testa, e un require
/// reciproco a quel punto troverebbe CssFramework ancora vuoto.
///
/// Usa come globali Utility, messaggioUtente, addSegnalazione e pluginMiddleware, come il
/// resto del Plugin.
///
/// TASK-9bf94d47: la configurazione del fix - distanziamento, ostacoli, margini - non viene
/// piu' dal custom.js dell'agenzia ma dalla sezione fixFoto del CssFramework, voce per voce
/// (CssFramework.getConfigurazioneFixFoto). Qui restano i valori di default e la regola con
/// cui le voci si combinano (risolviConfigurazione).

const { FitOptions, ClippingPathType } = require('indesign');
const spazioLibero = require('./spazioLibero');
const sceltaSpazio = require('./sceltaSpazio');
const selezioneFoto = require('./selezioneFoto');
const etichettaSegnalazioni = require('../segnalazioni/etichetta');
//TASK-99de57d1: le condizioni sui campi della referenza, le stesse del CssFramework.
const condizioniRef = require('../cssFramework/sovrastrutture');
//I20-1240: la sequenza del fix foto (fixFoto.sequenza), letta e validata li'.
const cssSequenzaOperazioni = require('../cssFramework/sequenzaOperazioni');

/// CssFramework, chiesto quando serve: vedi l'intestazione.
function cssFramework() {
    return require('../CssFramework');
}

const SistemazioneFoto = {

    //sono i valori sulla x e sulla y in percentuale (0-1) di cui deve essere distanziato dall'immagine prima
    /// Per ogni numero di foto, le percentuali di distanziamento fra una e l'altra, scelte in
    /// base al rapporto altezza/larghezza. Il cliente la sovrascrive con fixFoto.distanziamento
    /// nel CssFramework.
    calcoloDistanziamentoFoto: [ //il ratio è calcolato Y/X
        {
            foto: 0,
            percDistFoto: [{
                percDistanceXFoto: [],
                percDistanceYFoto: [],
                startRangeRatioCondition: 0.0,
                endRangeRatioCondition: Infinity,
            }],
        },
        {
            foto: 1,
            percDistFoto: [{
                percDistanceXFoto: [],
                percDistanceYFoto: [],
                startRangeRatioCondition: 0.0,
                endRangeRatioCondition: Infinity,
            }],
        },
        {
            foto: 2,
            percDistFoto: [{
                percDistanceXFoto: [0.5],
                percDistanceYFoto: [-0.25],
                startRangeRatioCondition: 0.0,
                endRangeRatioCondition: Infinity,
            }],
        },
        {
            foto: 3,
            percDistFoto: [{
                percDistanceXFoto: [0.5, -1.05],
                percDistanceYFoto: [-0.3, 0],
                startRangeRatioCondition: 0,
                endRangeRatioCondition: 1.1,
            },
            {
                percDistanceXFoto: [0.3, -0.3],
                percDistanceYFoto: [-0.3, -0.3],
                startRangeRatioCondition: 1.1,
                endRangeRatioCondition: Infinity,
            }
            ],
        }
    ],

    /// TASK-9bf94d47: i valori del fix quando nessuna voce del CssFramework li dice.
    /// marginiBox null lascia a spazioLibero il suo margine di default.
    configurazionePredefinita() {
        return {
            lavorazioni: [1],
            modo: "automatico",
            distanziamento: this.calcoloDistanziamentoFoto,
            elementiIgnorati: [],
            eccezioniIgnorati: [],
            marginiElementi: [],
            marginiBox: null,
            marginiFoto: [0, 0],
            adattamentoImmagine: null,
            //I20-1240: la sequenza del fix foto; null: il fix di sempre.
            sequenza: null,
            agenzia: {}
        };
    },

    /// TASK-99de57d1: se la condizione di una regola condizionale vale per la referenza e la
    /// lavorazione: le etichette tutte fra quelle della referenza (senza distinguere maiuscole),
    /// ogni campo che contiene il suo testo, il tipo di lavorazione fra quelli elencati. Una parte
    /// assente non conta. Senza referenza nessuna regola condizionale vale. Pura.
    /// IST-460: e la sigla dell'area della lavorazione fra le aree elencate (senza distinguere
    /// maiuscole); con le aree chieste e l'area sconosciuta la condizione e' falsa.
    condizioneVera(quando, referenza, tipoLavorazione, area = null) {
        if (quando == null || typeof quando !== "object" || referenza == null) {
            return false;
        }

        //TASK-85ee9339: la stessa regola delle condizioni del CssFramework (etichetteReferenzaDaTrovare).
        if (Array.isArray(quando.etichette) && !condizioniRef.etichetteRefVere(referenza, quando.etichette, [])) {
            return false;
        }

        if (Array.isArray(quando.campi) && quando.campi.length > 0
            && !quando.campi.every(c => condizioniRef.refConditionVera(referenza, [c]))) {
            return false;
        }

        if (Array.isArray(quando.lavorazioni) && quando.lavorazioni.length > 0
            && !quando.lavorazioni.some(t => t == tipoLavorazione)) {
            return false;
        }

        if (Array.isArray(quando.aree) && quando.aree.length > 0) {
            var sigla = area == null ? "" : String(area).trim().toUpperCase();
            if (sigla === "" || !quando.aree.some(a => a != null && String(a).trim().toUpperCase() === sigla)) {
                return false;
            }
        }

        return true;
    },

    /// TASK-9bf94d47: la configurazione del fix da una lista di voci del CssFramework, dalla piu'
    /// forte alla piu' debole (CssFramework.getConfigurazioneFixFoto). Ogni chiave la decide la
    /// prima voce che ne ha una non null nella sua sezione fixFoto, altrimenti il default; i dati
    /// dell'agenzia (agenzia) allo stesso modo, chiave per chiave. Nel JSON un intervallo di
    /// distanziamento senza fine ha endRangeRatioCondition null: qui torna Infinity. Pura.
    /// TASK-99de57d1: le regole condizionali di una sezione la cui condizione e' vera (condizioneVera,
    /// con referenza e tipoLavorazione) contano subito prima della sezione, nel loro ordine.
    /// IST-460: area e' la sigla dell'area della lavorazione, per le regole che la chiedono.
    risolviConfigurazione(voci, referenza = null, tipoLavorazione = null, area = null) {
        var esito = this.configurazionePredefinita();
        var me = this;
        var sezioni = [];
        (Array.isArray(voci) ? voci : []).forEach(voce => {
            var sezione = voce != null && voce.fixFoto != null && typeof voce.fixFoto === "object" ? voce.fixFoto : null;
            if (sezione == null) {
                return;
            }
            (Array.isArray(sezione.condizionali) ? sezione.condizionali : []).forEach(regola => {
                if (regola != null && typeof regola === "object" && me.condizioneVera(regola.quando, referenza, tipoLavorazione, area)) {
                    sezioni.push(regola);
                }
            });
            sezioni.push(sezione);
        });

        Object.keys(esito).forEach(chiave => {
            if (chiave === "agenzia") {
                return;
            }
            var sezione = sezioni.find(s => s[chiave] != null);
            if (sezione != null) {
                esito[chiave] = sezione[chiave];
            }
        });

        sezioni.forEach(sezione => {
            var datiAgenzia = sezione.agenzia;
            if (datiAgenzia == null || typeof datiAgenzia !== "object") {
                return;
            }
            Object.keys(datiAgenzia).forEach(chiave => {
                if (esito.agenzia[chiave] === undefined && datiAgenzia[chiave] != null) {
                    esito.agenzia[chiave] = datiAgenzia[chiave];
                }
            });
        });

        //I20-1240: solo i passi validi; null se non ce n'e' nessuno.
        esito.sequenza = cssSequenzaOperazioni.normalizzaSequenza(esito.sequenza);

        esito.distanziamento = (Array.isArray(esito.distanziamento) ? esito.distanziamento : []).map(d => Object.assign({}, d, {
            percDistFoto: (Array.isArray(d.percDistFoto) ? d.percDistFoto : []).map(intervallo => Object.assign({}, intervallo, {
                endRangeRatioCondition: intervallo.endRangeRatioCondition == null ? Infinity : intervallo.endRangeRatioCondition
            }))
        }));

        return esito;
    },

    /// TASK-9bf94d47: la configurazione del fix per questo box, dal CssFramework.
    /// TASK-99de57d1: con la referenza del fix in corso (conReferenza), per le regole condizionali.
    configurazione(box) {
        return cssFramework().getConfigurazioneFixFoto(box, this.referenzaInCorso);
    },

    /// TASK-99de57d1: la referenza del box di cui si stanno sistemando le foto. La mette conReferenza,
    /// perche' arrivi anche alle letture della configurazione dentro il fix senza cambiarne la firma.
    referenzaInCorso: null,

    /// TASK-99de57d1: esegue operazione con referenza come referenza del fix in corso, e poi la toglie.
    conReferenza(referenza, operazione) {
        var prima = this.referenzaInCorso;
        this.referenzaInCorso = referenza;
        try {
            return operazione();
        }
        finally {
            this.referenzaInCorso = prima;
        }
    },

    /// TASK-99de57d1: il Fix foto chiesto dall'operatore su un box, con la sua referenza: nel modo a
    /// tutto box la foto torna a tutto box, altrimenti il fix di sempre. Il modo nessuno non lo
    /// ferma: l'operatore il fix l'ha chiesto.
    sistemaFotoDelBox(box, referenza) {
        var me = this;
        //TASK-15997dbb: una CSF-001 per casella, a fix finito.
        return this.conCsf001Sospesa(function () {
            return me.conReferenza(referenza, function () {
                var configurazione = me.configurazione(box);
                if (configurazione.modo == "aTuttoBox") {
                    return me.fotoATuttoBox(box, configurazione);
                }
                var spazio = me.getSpazioImpaginazione(box);
                return me.fixFoto(box, spazio.candidate, spazio.obstacles);
            });
        });
    },

    /// TASK-99de57d1: la sistemazione delle foto all'impaginazione, come la decide la configurazione
    /// del box per la sua referenza: niente fuori dalle lavorazioni previste o nel modo nessuno; la
    /// foto a tutto box nel modo aTuttoBox; nel modo automatico la sequenza del fix foto, se il box ne
    /// dichiara una (eseguiSequenza); altrimenti quello del Plugin. Torna il box.
    /// I20-1240: il fix dell'agenzia (setCustomFixFoto nel custom.js, solo Edro21) non c'e' piu': la sua
    /// logica e' diventata la sequenza del CssFramework.
    sistemaFotoAllImpaginazione(box, referenza, tipoLavorazione) {
        var me = this;
        try {
            //TASK-15997dbb: una CSF-001 per casella, a fix finito: le varianti delle simulazioni misurano le
            //stesse caselle una volta ciascuna.
            return this.conCsf001Sospesa(function () {
                return me.conReferenza(referenza, function () {
                    var configurazione = me.configurazione(box);
                    if (!configurazione.lavorazioni.includes(tipoLavorazione) || configurazione.modo == "nessuno") {
                        return box;
                    }
                    if (configurazione.modo == "aTuttoBox") {
                        return me.fotoATuttoBox(box, configurazione);
                    }
                    if (configurazione.modo != "semplice" && Array.isArray(configurazione.sequenza) && configurazione.sequenza.length > 0) {
                        return me.eseguiSequenza(box, configurazione.sequenza);
                    }
                    var spazio = me.getSpazioImpaginazione(box);
                    me.fixFoto(box, spazio.candidate, spazio.obstacles);
                    return box;
                });
            });
        }
        finally {
            //TASK-85ee9339: dopo il fix foto, qualunque modo abbia preso, chi accende le etichette di
            //impaginazione ha potuto farlo: chi le legge da qui in poi non va avvisato.
            cssFramework().segnaLetturaEtichetteValida();
        }
    },

    /// I20-1240: la sequenza del fix foto del box (fixFoto.sequenza, gia' normalizzata), passo per
    /// passo: "fixFoto" sistema le foto, "fase" esegue le regole del CssFramework con quella fase,
    /// "simulazioni" prova il box nelle sue varianti e tiene la migliore (eseguiSimulazioni). Il
    /// controllo dei conflitti si fa una volta, a sequenza finita, se nessuno l'ha sospeso: le
    /// posizioni intermedie non contano. Torna il box.
    eseguiSequenza(box, sequenza) {
        var css = cssFramework();
        var giaSospeso = css.sospendiControlloSegnalazioniConflitti;
        css.sospendiControlloSegnalazioniConflitti = true;
        this.spazioPronto = null;
        try {
            (Array.isArray(sequenza) ? sequenza : []).forEach(passo => {
                if (passo.tipo === cssSequenzaOperazioni.passoSimulazioni) {
                    box = this.eseguiSimulazioni(box, passo.varianti);
                    //TASK-85ee9339: i passi dopo le simulazioni leggono le etichette della vincente.
                    css.segnaLetturaEtichetteValida();
                }
                else {
                    box = this.eseguiPassi(box, [passo]);
                }
            });
        }
        finally {
            css.sospendiControlloSegnalazioniConflitti = giaSospeso;
            this.spazioPronto = null;
        }
        if (!giaSospeso) {
            css.controllaSegnalazioniConflittiPendenti(box);
        }
        return box;
    },

    /// I20-1240: i passi semplici di una sequenza o di una variante: "fixFoto" e "fase". Torna il box.
    /// Il fix foto usa lo spazio libero gia' calcolato dalla prova della variante vincente
    /// (spazioPronto), se e' del box e nessun passo e' venuto in mezzo, come faceva il fix di Edro21:
    /// ricalcolarlo costa quanto la prova.
    eseguiPassi(box, passi) {
        (Array.isArray(passi) ? passi : []).forEach(passo => {
            if (passo.tipo === cssSequenzaOperazioni.passoFixFoto) {
                var pronto = this.spazioPronto;
                var spazio = pronto != null && box != null && pronto.idBox === box.id ? pronto.spazio : this.getSpazioImpaginazione(box);
                this.spazioPronto = null;
                this.fixFoto(box, spazio.candidate, spazio.obstacles);
            }
            else if (passo.tipo === cssSequenzaOperazioni.passoFase) {
                this.spazioPronto = null;
                box = cssFramework().applicaFase(box, passo.fase, this.referenzaInCorso);
            }
        });
        return box;
    },

    /// I20-1240: lo spazio libero calcolato dalla prova della variante vincente, { idBox, spazio }, per
    /// il passo fixFoto che la segue subito. Qualunque altro passo lo butta.
    spazioPronto: null,

    /// I20-1240: il passo "simulazioni", il fix di Edro21 reso generale. Ogni variante si prova sul
    /// box: se le sue condizioni sono vere se ne eseguono i passi, si scarta se cade in scartaSe,
    /// altrimenti si misura il fix foto che ne verrebbe (proiezioneFixFoto: area, centratura e, se
    /// il box lo chiede, vuoto). Prima della variante successiva il box torna com'era, posizioni e
    /// stato del motore (segnalazioni in sospeso, mappa). Vince la variante migliore per la
    /// preferenza del box sullo spazio delle foto (sceltaSpazio.migliorDisposizione, a parita' la
    /// prima): il box resta, o torna, com'era alla fine della sua prova, senza rieseguirne i passi.
    /// Se nessuna ha posto per le foto il box resta com'era. Le foto le sistema il passo successivo.
    eseguiSimulazioni(box, varianti) {
        var css = cssFramework();
        var esiti = [];
        var etichetta = box != null && box.label ? box.label : "";
        var elenco = Array.isArray(varianti) ? varianti : [];
        //base: il box prima delle prove; corrente: la variante i cui passi sono ora sul box (-1 nessuna)
        var base = null;
        var corrente = -1;
        var tornaAllaBase = () => {
            if (corrente >= 0 && base != null) {
                this.ripristinaPosizioni(base.posizioni);
                css.ripristinaStatoMotore(base.stato);
            }
            corrente = -1;
        };
        elenco.forEach((variante, i) => {
            //TASK-85ee9339: le condizioni si valutano sul box com'era prima delle prove, non su quello
            //lasciato dalla variante precedente.
            tornaAllaBase();
            if (!css.condizioniVere(box, variante.listSetCondizioni, this.referenzaInCorso)) {
                console.log("fixFoto simulazioni " + etichetta + ": variante " + variante.nome + " non provata, condizioni false");
                esiti.push(null);
                return;
            }
            var conPassi = variante.passi.length > 0;
            if (conPassi && base == null) {
                base = { posizioni: this.salvaPosizioni(box), stato: css.salvaStatoMotore() };
            }
            //le annotazioni prima dei passi, per riconoscere i rientri in griglia della variante
            var statoPrima = base != null ? base.stato : css.salvaStatoMotore();
            try {
                if (conPassi) {
                    corrente = i;
                    box = this.eseguiPassi(box, variante.passi);
                }
                var motivo = this.motivoScarto(box, variante.scartaSe, statoPrima);
                if (motivo != null) {
                    console.log("fixFoto simulazioni " + etichetta + ": variante " + variante.nome + " scartata, " + motivo);
                    esiti.push(null);
                    return;
                }
                var spazio = this.getSpazioImpaginazione(box);
                var prova = this.proiezioneFixFoto(box, spazio.candidate, spazio.obstacles);
                console.log("fixFoto simulazioni " + etichetta + ": variante " + variante.nome + " " + JSON.stringify(prova));
                //se dopo questa ne vengono altre, il box andra' rimesso com'e' adesso nel caso vincesse lei
                var altre = elenco.length > i + 1;
                esiti.push({
                    prova: prova,
                    spazio: spazio,
                    dopo: conPassi && altre ? { posizioni: this.salvaPosizioni(box), stato: css.salvaStatoMotore() } : null
                });
            }
            catch (e) {
                console.error("Code CSF-33: variante " + variante.nome + " del fix foto non provata sul box " + etichetta + ": " + e);
                esiti.push(null);
                tornaAllaBase();
            }
        });

        var vincente = sceltaSpazio.migliorDisposizione(esiti.map(e => e != null ? e.prova : null), css.getSceltaSpazioFoto(box));
        if (vincente < 0) {
            tornaAllaBase();
            console.log("fixFoto simulazioni " + etichetta + ": nessuna variante con posto per le foto, il box resta com'e'");
            return box;
        }
        console.log("fixFoto simulazioni " + etichetta + ": vince " + elenco[vincente].nome);
        if (vincente !== corrente) {
            tornaAllaBase();
            var dopo = esiti[vincente].dopo;
            if (dopo != null) {
                this.ripristinaPosizioni(dopo.posizioni);
                css.ripristinaStatoMotore(dopo.stato);
            }
        }
        this.spazioPronto = { idBox: box != null ? box.id : null, spazio: esiti[vincente].spazio };
        //TASK-85ee9339: le etichette della vincente si accendono ora, sullo stato della sua prova: prima il
        //ripristino le avrebbe spente.
        css.accendiEtichetteImpaginazione(elenco[vincente].attivaEtichette, "variante " + elenco[vincente].nome + " del fix foto");
        return box;
    },

    /// I20-1240: la posizione di ogni elemento del box, per rimetterlo dov'era dopo una prova. I gruppi
    /// no: le loro misure seguono quelle degli elementi. Le immagini si, dopo la loro cornice.
    salvaPosizioni(box) {
        var posizioni = [];
        var elementi = box != null && box.allPageItems != null ? box.allPageItems : [];
        for (var i = 0; i < elementi.length; i++) {
            var item = elementi[i];
            try {
                if (item == null || !item.isValid || item.constructorName == "Group" || item.constructor.name == "Group") {
                    continue;
                }
                posizioni.push({ item: item, bounds: item.geometricBounds.slice() });
            }
            catch (e) {
                //un elemento che non dice le sue misure non si puo' spostare: resta com'e'
            }
        }
        return posizioni;
    },

    /// I20-1240: rimette gli elementi dove li ha trovati salvaPosizioni. Scrive solo quelli che si sono
    /// mossi: in InDesign scrivere una misura costa molto piu' che leggerla.
    ripristinaPosizioni(posizioni) {
        (Array.isArray(posizioni) ? posizioni : []).forEach(p => {
            try {
                if (p.item != null && p.item.isValid) {
                    var ora = p.item.geometricBounds;
                    var uguale = Array.isArray(ora) && ora.length === p.bounds.length && ora.every((v, k) => Math.abs(v - p.bounds[k]) < 0.0001);
                    if (!uguale) {
                        p.item.geometricBounds = p.bounds;
                    }
                }
            }
            catch (e) {
                console.error("Code CSF-33: elemento non rimesso al suo posto dopo una prova del fix foto: " + e);
            }
        });
    },

    /// I20-1240: perche' scartare una variante (scartaSe gia' normalizzato), o null se va bene:
    /// un testo di overflow che trabocca, un elemento di sovrapposizioni.elementi che tocca uno dei
    /// suoi "con" (i testi misurati sulle righe), un elemento di fuoriBase che esce dalla base, un
    /// elemento di rientroInGriglia che il motore ha riportato dentro la griglia durante la variante.
    /// Contano solo gli elementi visibili. annotazioniPrima: le annotazioni in sospeso prima della
    /// variante (CssFramework.salvaStatoMotore), per riconoscere i rientri nuovi.
    motivoScarto(box, scartaSe, annotazioniPrima = null) {
        if (scartaSe == null) {
            return null;
        }
        var css = cssFramework();

        //Il rientro in griglia non si ricalcola: e' quello che il motore annota gia' per la CSF-008
        //(annotaSpostamentoGriglia). Conta se dopo i passi della variante c'e' un'annotazione che prima
        //non c'era, o che e' cambiata, per uno degli elementi elencati. E' il caso che il custom di
        //Edro21 scartava: la descrizione che non sta nel box nemmeno stretta.
        if (Array.isArray(scartaSe.rientroInGriglia) && scartaSe.rientroInGriglia.length > 0) {
            var chiave = s => s.itemKey + "|" + s.direzione + "|" + JSON.stringify(s.bounds);
            var spostamentiPrima = annotazioniPrima != null && annotazioniPrima.spostamenti != null && Array.isArray(annotazioniPrima.spostamenti.spostamenti)
                ? annotazioniPrima.spostamenti.spostamenti.map(chiave) : [];
            var pendente = css.spostamentiGrigliaPendenti;
            var regoleRientro = scartaSe.rientroInGriglia.map(e => css.makeRegexFromGroupName(e));
            var rientrato = (pendente != null && Array.isArray(pendente.spostamenti) ? pendente.spostamenti : [])
                .find(s => spostamentiPrima.indexOf(chiave(s)) < 0 && regoleRientro.some(r => r.test(s.label)));
            if (rientrato != null) {
                return "riportato nella griglia: " + rientrato.label + " " + rientrato.direzione;
            }
            //IST-656: anche quando a riportarlo dentro e' l'evita traccia della base, che passa prima del
            //rientro in griglia: la descrizione uscita dal box non ci sta, anche se la traccia la rimette dentro.
            var rientriPrima = annotazioniPrima != null && Array.isArray(annotazioniPrima.rientriDallaTraccia)
                ? annotazioniPrima.rientriDallaTraccia.map(chiave) : [];
            var dallaTraccia = (Array.isArray(css.rientriDallaTraccia) ? css.rientriDallaTraccia : [])
                .find(s => rientriPrima.indexOf(chiave(s)) < 0 && regoleRientro.some(r => r.test(s.label)));
            if (dallaTraccia != null) {
                return "riportato nella base dalla traccia: " + dallaTraccia.label + " " + dallaTraccia.direzione;
            }
        }
        //Le etichette si leggono una volta per elemento; validita' e visibilita' solo di quelli che una
        //regola nomina: ogni lettura e' una chiamata a InDesign.
        var letti = [];
        var elementi = box.allPageItems;
        for (var i = 0; i < elementi.length; i++) {
            var item = elementi[i];
            var label = item != null ? item.label : null;
            if (label) {
                letti.push({ item: item, etichetta: Utility.parseLabel(label), visibile: null });
            }
        }
        var conEtichette = function (etichette) {
            var regole = etichette.map(e => css.makeRegexFromGroupName(e));
            return letti.filter(l => regole.some(r => r.test(l.etichetta))).filter(l => {
                if (l.visibile == null) {
                    l.visibile = l.item.isValid && l.item.visible !== false;
                }
                return l.visibile;
            }).map(l => l.item);
        };
        var eTesto = item => item.constructorName == "TextFrame" || (item.constructor != null && item.constructor.name == "TextFrame");
        var testiDi = function (item) {
            if (eTesto(item)) {
                return [item];
            }
            var figli = item.allPageItems != null ? item.allPageItems : [];
            var testi = [];
            for (var f = 0; f < figli.length; f++) {
                if (eTesto(figli[f])) {
                    testi.push(figli[f]);
                }
            }
            return testi;
        };

        //un testo, o un gruppo di testi, si misura sulle sue righe, come lo vede l'occhio: una casella
        //larga ma con il testo allineato a destra non tocca quello che sta nella sua parte vuota.
        //Il resto, come i loghi, sul suo ingombro.
        var eGruppo = item => item.constructorName == "Group" || (item.constructor != null && item.constructor.name == "Group");
        var ingombroVisto = function (item) {
            if (eTesto(item) || eGruppo(item)) {
                var bounds = css.getRealBounds(item);
                if (Array.isArray(bounds) && bounds.length >= 4 && bounds[0] !== -1) {
                    return bounds;
                }
            }
            return item.geometricBounds;
        };

        var traboccano = conEtichette(scartaSe.overflow).filter(item => testiDi(item).some(t => t.overflows));
        if (traboccano.length > 0) {
            return "testo che trabocca: " + Utility.parseLabel(traboccano[0].label);
        }

        for (var s = 0; s < scartaSe.sovrapposizioni.length; s++) {
            var regola = scartaSe.sovrapposizioni[s];
            var altri = conEtichette(regola.con);
            var daControllare = conEtichette(regola.elementi);
            for (var a = 0; a < daControllare.length; a++) {
                var elemento = daControllare[a];
                var ingombro = ingombroVisto(elemento);
                //gli oggetti di InDesign si confrontano per id: due letture dello stesso elemento sono oggetti diversi
                var interni = (elemento.allPageItems != null ? Array.from(elemento.allPageItems) : []).map(i => i.id);
                for (var b = 0; b < altri.length; b++) {
                    var altro = altri[b];
                    if (altro.id === elemento.id || interni.indexOf(altro.id) >= 0) {
                        continue;
                    }
                    if (sceltaSpazio.rettangoliSiToccano(ingombro, ingombroVisto(altro))) {
                        return Utility.parseLabel(elemento.label) + " tocca " + Utility.parseLabel(altro.label);
                    }
                }
            }
        }

        if (scartaSe.fuoriBase.length > 0) {
            var base = this.trovaBase(box);
            if (base != null) {
                var fuori = conEtichette(scartaSe.fuoriBase).filter(item => !sceltaSpazio.rettangoloDentro(item.geometricBounds, base.geometricBounds));
                if (fuori.length > 0) {
                    return "fuori dalla base: " + Utility.parseLabel(fuori[0].label);
                }
            }
        }
        return null;
    },

    /// TASK-99de57d1: il modo a tutto box. La cornice della foto primaria prende misure e posizione
    /// della base, senza ostacoli, e l'immagine si adatta come dice adattamentoImmagine. Senza base:
    /// CSF-19, come il fix di sempre, e il box resta com'e'.
    fotoATuttoBox(box, configurazione) {
        var base = this.trovaBase(box);
        if (base == null) {
            this.segnalaBaseMancante(box);
            return box;
        }
        var primaria = this.fotoDelFix(box)[0];
        if (primaria == null) {
            return box;
        }
        primaria.geometricBounds = base.geometricBounds;
        this.adattaImmagine(primaria, configurazione != null ? configurazione.adattamentoImmagine : null);
        return box;
    },

    /// TASK-99de57d1: adatta l'immagine dentro la cornice: "larghezza" o "altezza"
    /// (boundsImmagineAdattata), altrimenti in proporzione. Una cornice senza immagine resta com'e'.
    adattaImmagine(cornice, adattamento) {
        if (cornice == null || cornice.graphics == null || cornice.graphics.length == 0) {
            return;
        }
        if (adattamento != "larghezza" && adattamento != "altezza") {
            cornice.fit(FitOptions.PROPORTIONALLY);
            return;
        }
        var immagine = cornice.graphics.item(0);
        var bounds = this.boundsImmagineAdattata(cornice.geometricBounds, immagine.geometricBounds, adattamento);
        if (bounds != null) {
            immagine.geometricBounds = bounds;
        }
    },

    /// TASK-99de57d1: i bounds [alto, sinistra, basso, destra] dell'immagine adattata alla cornice.
    /// "larghezza": larga quanto la cornice, in proporzione, centrata in verticale. "altezza": alta
    /// quanto la cornice, in proporzione, centrata in orizzontale. Sull'altro asse puo' uscire dalla
    /// cornice. Null se le misure non lo permettono. Pura.
    boundsImmagineAdattata(cornice, immagine, adattamento) {
        if (!Array.isArray(cornice) || !Array.isArray(immagine)) {
            return null;
        }
        var larghezzaCornice = cornice[3] - cornice[1];
        var altezzaCornice = cornice[2] - cornice[0];
        var larghezzaImmagine = immagine[3] - immagine[1];
        var altezzaImmagine = immagine[2] - immagine[0];
        if (!(larghezzaCornice > 0 && altezzaCornice > 0 && larghezzaImmagine > 0 && altezzaImmagine > 0)) {
            return null;
        }

        if (adattamento == "larghezza") {
            var altezza = larghezzaCornice * altezzaImmagine / larghezzaImmagine;
            var alto = cornice[0] + (altezzaCornice - altezza) / 2;
            return [alto, cornice[1], alto + altezza, cornice[3]];
        }
        if (adattamento == "altezza") {
            var larghezza = altezzaCornice * larghezzaImmagine / altezzaImmagine;
            var sinistra = cornice[1] + (larghezzaCornice - larghezza) / 2;
            return [cornice[0], sinistra, cornice[2], sinistra + larghezza];
        }
        return null;
    },

    /// La porta d'ingresso del gruppo: quali porzioni del box sono libere per le foto.
    /// Mette in fila i tre passi - ostacoli, candidati grossolani, raffinamento - e torna
    /// { candidate, obstacles }. Chi chiama passa poi tutti e due a fixFoto.
    ///
    /// Lo spazio si cerca dentro la base del box: senza base non c'e' niente da calcolare.
    /// I20-1010: allora si avvisa (CSF-19) e si torna uno spazio vuoto, con cui fixFoto non
    /// sposta nessuna foto: si ferma quel box, non l'operazione. La base si cerca per prima,
    /// cosi' senza base nessun testo prende il fit. Prima si rompeva con un TypeError, dopo
    /// aver gia' fatto il fit ai testi del box.
    ///
    /// Se qualcosa va storto dopo getObstacles, gli ostacoli tornano alle misure di prima
    /// del fit e l'errore prosegue: fixFoto, che li ripristina, non ci arriverebbe.
    getSpazioImpaginazione(box) {
        var base = this.trovaBase(box);
        if (base == null) {
            this.segnalaBaseMancante(box);
            return {candidate: [], obstacles: []};
        }

        let obs = this.getObstacles(box);
        try {
            return this.calcolaSpazioLibero(box, base, obs);
        }
        catch (e) {
            this.ripristinaOstacoli(obs);
            throw e;
        }
    },

    /// Il resto di getSpazioImpaginazione, una volta che base e ostacoli ci sono: candidati
    /// grossolani e raffinamento.
    ///
    /// I20-1058: lo spazio si cerca dentro la traccia della base, non sui suoi bordi geometrici:
    /// con una traccia al centro meta' dello spessore cadeva nello spazio libero, e la foto finiva
    /// sul bordo. Il calcolo si fa nel rettangolo interno alla traccia - ostacoli spostati, misure
    /// ridotte - e i candidati tornano poi nelle coordinate della base. Il paddingBox del cliente
    /// vale cosi' dal bordo interno della traccia. Senza traccia lo spostamento e' zero e non
    /// cambia niente. Gli ostacoli restituiti restano quelli ricevuti: fixFoto li ripristina.
    calcolaSpazioLibero(box, base, obs) {
        let traccia = cssFramework().insetTracciaBase(base);
        let baseWidth = base.geometricBounds[3] - base.geometricBounds[1] - 2 * traccia;
        let baseHeight = base.geometricBounds[2] - base.geometricBounds[0] - 2 * traccia;
        let ostacoliInterni = obs.map(o => Object.assign({}, o, { x: o.x - traccia, y: o.y - traccia }));

        //calcoliamo i rettangoli liberi
        //Il margine attorno agli ostacoli e' del cliente: se il CssFramework non lo dice vale il
        //default di spazioLibero.
        let paddingBox = this.configurazione(box).marginiBox;
        let candidate = spazioLibero.generateCandidateRects(baseWidth, baseHeight, ostacoliInterni, 0, paddingBox);

        //refiniamo i rettangoli liberi
        //I20-1011: l'esito dice come e' andato il raffinamento. La riga in console serve a
        //misurare sui volantini veri quanto costa: il numero di rettangoli, e con lui il
        //tempo, cresce in fretta con gli ostacoli.
        let esito = {};
        let inizioRaffinamento = Date.now();
        let refinedRects = spazioLibero.refineRects(ostacoliInterni, candidate, baseWidth, baseHeight, 0, esito)
            .map(r => Object.assign({}, r, { x: r.x + traccia, y: r.y + traccia }));
        let codiceGruppo = this.codiceGruppoDelBox(box);
        console.log("refineRects " + codiceGruppo + ": " + esito.ostacoli + " ostacoli, " + esito.iterazioni + " iterazioni, " +
            esito.rettangoli + " rettangoli, " + (Date.now() - inizioRaffinamento) + " ms");

        if (esito.interrotto) {
            //Non dovrebbe succedere mai: vedi refineRects. Se succede, lo spazio per le foto e'
            //calcolato a meta' e l'operatore deve saperlo prima di guardare l'impaginato.
            console.warn("refineRects " + codiceGruppo + ": interrotto dalla guardia dopo " + esito.iterazioni +
                " iterazioni, con " + esito.rettangoli + " rettangoli e " + esito.ostacoli + " ostacoli");
            messaggioUtente("Code CSF-18: Nel box con codice gruppo " + codiceGruppo + " lo spazio per le foto non e' stato calcolato fino in fondo: " +
                "controllare la posizione delle foto.", "warning");
        }

        return {candidate: refinedRects, obstacles: obs};

    },

    /// La base del box: il primo elemento la cui label comincia per "base". E' lo spazio
    /// dentro cui si cerca lo spazio per le foto. Null se non c'e'.
    trovaBase(box) {
        //I20-1240: l'elenco degli elementi si chiede a InDesign una volta, come in getFieldByLabel
        //(I20-995): nella condizione del for tornava a chiederlo intero a ogni giro.
        var elementi = box.allPageItems;
        for (var i = 0; i < elementi.length; i++) {
            var el = elementi[i];
            if (Utility.parseLabel(el.label).startsWith("base")) {
                return el;
            }
        }
        return null;
    },

    /// I20-1010: la base manca. Lo si dice all'operatore e nelle segnalazioni, con il box e
    /// il suo codice gruppo, perche' la causa si possa trovare: un box malformato, una base
    /// rinominata, un livello cancellato.
    segnalaBaseMancante(box) {
        var nomeBox = "";
        try {
            nomeBox = Utility.parseLabel(box.label);
        }
        catch (e) {
            nomeBox = "senza etichetta";
        }
        var testo = "Code CSF-19: Nel box " + nomeBox + " con codice gruppo " + this.codiceGruppoDelBox(box) +
            " manca la base: lo spazio per le foto non si può calcolare e le foto non vengono sistemate.";
        console.warn(testo);
        messaggioUtente(testo, "warning");
        addSegnalazione(testo, "warning", 2, false);
    },

    /// Il codice gruppo del box, per i messaggi. "sconosciuto" se il DNA non lo dice o non si
    /// legge: e' solo un'etichetta, non deve poter fermare il calcolo.
    codiceGruppoDelBox(box) {
        try {
            let dna = Utility.getDnaOfBox(box);
            return dna != null && dna.codice_gruppo != null ? dna.codice_gruppo : "sconosciuto";
        }
        catch (e) {
            return "sconosciuto";
        }
    },

    /// Rimette i frame alle misure che avevano prima del fit: [{ object, originalBounds }].
    /// Un frame che non si lascia rimettere non ferma gli altri.
    /// TASK-15997dbb: riscrive solo chi si e' mosso (stessiBounds, tolleranza 0,0001, come
    /// ripristinaPosizioni). Le caselle ruotate, che il fit salta, e gli ostacoli senza fit restano
    /// com'erano: prima si riscrivevano a ogni ripristino, decine di volte per box e una per variante.
    ripristinaFit(fitApplicati) {
        for (let i = 0; i < fitApplicati.length; i++) {
            let f = fitApplicati[i];
            try {
                if (cssFramework().stessiBounds(f.object.geometricBounds, f.originalBounds, 0.0001)) {
                    continue;
                }
                f.object.geometricBounds = [f.originalBounds[0], f.originalBounds[1], f.originalBounds[2], f.originalBounds[3]];
            }
            catch (e) {
                console.error("Ripristino delle misure non riuscito:", e);
            }
        }
    },

    /// Gli ostacoli tornano alle misure che avevano prima di getObstacles. I gruppi si saltano:
    /// non prendono il fit. Rimettere due volte le stesse misure non fa danni, per questo
    /// fixFoto puo' chiamarla sia prima dei controlli sia in chiusura.
    ripristinaOstacoli(obstacles) {
        if (obstacles == null) {
            return;
        }
        this.ripristinaFit(obstacles.filter(obs => obs.constructor == null || obs.constructor.toLowerCase() != "group"));
    },

    /// Quali elementi del box sono ostacoli per le foto, in coordinate relative alla base.
    /// Non lo sono le foto stesse, le loro etichette e gli sfondi: le foto vengono collocate
    /// tutte insieme dal fixFoto, e lo sfondo sta dietro a tutto.
    /// I20-1059: non lo e' nemmeno il bollino delle segnalazioni, che il Plugin disegna sopra il
    /// box: in alto a sinistra toglieva 10 mm allo spazio delle foto, e il fix foto lanciato da
    /// solo, dopo l'impaginazione, le lasciava piccole anche dopo aver fatto posto.
    /// Il cliente puo' intervenire da custom.js con ignoreElementsFixFoto per aggiungerne,
    /// exceptionElementsToIgnoreFixFoto per fare eccezioni, customPadding per dare a un elemento
    /// un margine suo.
    ///
    /// I testi prendono il fit (safeFitToContent), cosi' l'ostacolo e' il testo e non il suo
    /// riquadro. I20-1010: ogni fit viene ricordato con le misure di prima, legato all'id
    /// dell'elemento. Chi ha preso il fit ma non diventa ostacolo - senza label, o di misura
    /// nulla - torna subito com'era; gli ostacoli li rimette fixFoto. Se qui dentro qualcosa
    /// va storto, torna tutto com'era e l'errore prosegue.
    /// Senza base: CSF-19 e nessun ostacolo, senza toccare niente.
    getObstacles(box) {
        var base = this.trovaBase(box);
        if (base == null) {
            this.segnalaBaseMancante(box);
            return [];
        }
        //scorriamo tutti gli elementi tranne quelli elencati nella variabile ignoreElements
        //Gli elementi ignorati del cliente si aggiungono a questi; le eccezioni fanno da ostacolo
        //anche se sono fra gli ignorati.
        let configurazione = this.configurazione(box);
        let ignoreElements = ["base*", "immagine*", "foto_secondaria*", "etichetta*", "foto_extra*", "sfondo*"].concat(configurazione.elementiIgnorati);
        let exception = configurazione.eccezioniIgnorati;
        let customPadding = configurazione.marginiElementi; //[{label: "string", padding: [top, left, bottom, right]}]
        //I20-1240: ogni lettura di un elemento (l'elenco del box, l'etichetta, le misure) e' una chiamata
        //a InDesign. Prima si richiedeva l'elenco intero a ogni giro dei due cicli, l'etichetta una volta
        //per ogni modello di confronto (con Edro21 una trentina) e le misure una dozzina di volte per
        //elemento: era quasi tutto il tempo dello spazio libero. Ora l'elenco si legge una volta, le
        //espressioni si preparano una volta, etichetta e tipo una volta per elemento, le misure una volta
        //dopo il fit. Il risultato e' lo stesso: stessi ostacoli, stessi fit, stesse misure.
        let css = cssFramework();
        let regoleIgnorati = ignoreElements.map(e => css.makeRegexFromGroupName(e));
        let regoleEccezioni = exception.map(e => css.makeRegexFromGroupName(e));
        let regolePadding = customPadding.map(p => ({ regex: css.makeRegexFromGroupName(p.label), padding: p.padding }));
        let eOstacolo = (label, etichetta) =>
            !regoleIgnorati.some(r => label && r.test(etichetta)) || regoleEccezioni.some(r => label && r.test(etichetta));
        let obstacles = [];
        //scorriamo tutti gli elementi del box
        let listObjFitted = [];
        let fitApplicati = [];
        try {
            const elementi = box.allPageItems;
            const letti = [];
            for (let i = 0; i < elementi.length; i++) {
                const item = elementi[i];
                const label = item.label;
                if (etichettaSegnalazioni.eDiSegnalazioni(label)) {
                    continue;
                }
                const voce = { item: item, label: label, etichetta: label ? Utility.parseLabel(label) : label, id: null, tipo: null };
                letti.push(voce);
                //controlliamo se l'elemento è valido e non è uno degli elementi da ignorare (se la label inizia con uno degli ignoreElements)
                //se però è presente in exception non lo ignoriamo
                if (eOstacolo(voce.label, voce.etichetta)) {
                    voce.id = item.id;
                    voce.tipo = item.constructorName;
                    const misure = item.geometricBounds;
                    var obj = {
                        id: voce.id,
                        originalBounds: misure,
                        originalWidth: misure[3] - misure[1],
                        originalHeight: misure[2] - misure[0],
                        label: voce.etichetta,
                    }
                    //controlliamo se è un textFrame
                    if (voce.tipo === "TextFrame") {
                        //applichiamo il fit al contenuto, ricordando com'era prima
                        fitApplicati.push({ object: item, originalBounds: obj.originalBounds });
                        this.safeFitToContent(item);
                    }
                    listObjFitted.push(obj);
                }
            }
            //la base non prende fit: le sue misure si leggono una volta
            const misureBase = base.geometricBounds;
            for (let i = 0; i < letti.length; i++) {
                const voce = letti[i];
                const item = voce.item;
                //controlliamo se l'elemento è valido e non è uno degli elementi da ignorare (se la label inizia con uno degli ignoreElements)
                if (item.isValid && voce.label != "" && eOstacolo(voce.label, voce.etichetta)) {
                    //aggiungiamo l'elemento come ostacolo
                    //controlliamo se l'elemento ha un padding personalizzato
                    let padding = [0, 0, 0, 0]; // [top, left, bottom, right]
                    if (regolePadding.length > 0) {
                        let customPad = regolePadding.find(p => voce.label && p.regex.test(voce.etichetta));
                        if (customPad) {
                            padding = customPad.padding;
                        }
                    }
                    //I20-1010: per id, non per label. Con due elementi della stessa label il secondo
                    //prendeva le misure del primo, e al ripristino gli finiva sopra.
                    var obj = listObjFitted.find(o => o.id == voce.id);
                    //I20-1240: il fit qui non si rifa': il testo l'ha gia' preso nel primo ciclo. Rifarlo
                    //costava quasi meta' del tempo dello spazio libero, e allargava la casella ancora del 3%
                    //dei suoi margini interni e rientri (safeFitToContent): centesimi di millimetro.
                    const g = item.geometricBounds;
                    const b = misureBase;
                    obj = {
                        x: (g[1] > b[1] ? g[1] : b[1]) - b[1] - padding[1],
                        y: (g[0] > b[0] ? g[0] : b[0]) - b[0] - padding[0],
                        width: (g[3] - g[1] <= b[3] - b[1] ? g[3] - g[1] : box.geometricBounds[3] - box.geometricBounds[1]) + padding[1] + padding[3],
                        height: (g[2] - g[0] <= b[2] - b[0] ? g[2] - g[0] : box.geometricBounds[2] - box.geometricBounds[0]) + padding[0] + padding[2],
                        label: voce.etichetta,
                        constructor: voce.tipo,
                        object: item,
                        originalBounds: obj.originalBounds,
                        originalWidth: obj.originalWidth,
                        originalHeight: obj.originalHeight,
                    }
                    //Se width e height sono positivi, aggiungiamo l'ostacolo
                    if (obj.width > 0 && obj.height > 0) {
                        obstacles.push(obj);
                    }
                }
            }
        }
        catch (e) {
            this.ripristinaFit(fitApplicati);
            throw e;
        }
        //Chi ha preso il fit ma non e' un ostacolo non lo rimettera' nessuno: lo si fa adesso.
        let idOstacoli = obstacles.map(o => o.object.id);
        this.ripristinaFit(fitApplicati.filter(f => !idOstacoli.includes(f.object.id)));
        return obstacles;
    },

    /// TASK-15997dbb: quante sospensioni della CSF-001 sono aperte (conCsf001Sospesa), e le caselle che
    /// nel frattempo erano in overflow.
    csf001Sospensioni: 0,
    csf001DaSegnalare: [],

    /// TASK-15997dbb: esegue operazione con la CSF-001 sospesa e ne restituisce il risultato. Durante la
    /// sospensione una casella in overflow non si segnala: si annota, una volta sola; chiusa l'ultima
    /// sospensione, anche se operazione lancia, si segnalano le annotate ancora valide e ancora in overflow.
    /// Serve a chi misura le stesse caselle molte volte (il fix foto, le sue varianti, il reflow della
    /// descrizione PoP): prima ogni misura ripeteva la CSF-001, anche per un overflow che il passo poi
    /// risolveva o per una variante poi scartata. Le sospensioni si possono annidare. E' un servizio di
    /// tutto il Plugin: lo usano anche CssFramework (reflow) e indexNew (impaginazione, applyOverflowFix).
    conCsf001Sospesa(operazione) {
        this.csf001Sospensioni++;
        try {
            return operazione();
        }
        finally {
            this.csf001Sospensioni--;
            if (this.csf001Sospensioni == 0) {
                this.segnalaCsf001Annotate();
            }
        }
    },

    /// TASK-15997dbb: le CSF-001 annotate durante la sospensione, una per casella, se la casella e' ancora
    /// valida e ancora in overflow.
    segnalaCsf001Annotate() {
        var annotate = this.csf001DaSegnalare;
        this.csf001DaSegnalare = [];
        for (var i = 0; i < annotate.length; i++) {
            var ancoraInOverflow = false;
            try {
                ancoraInOverflow = annotate[i].casella.isValid !== false && annotate[i].casella.overflows;
            }
            catch (e) {
                //una casella che non si legge piu' non si segnala
            }
            if (ancoraInOverflow) {
                this.segnalaCsf001(annotate[i].casella, annotate[i].motivo);
            }
        }
    },

    /// TASK-15997dbb: la CSF-001 di una casella in overflow (prima scritta dentro safeFitToContent), con
    /// il motivo. Durante una sospensione (conCsf001Sospesa) la casella si annota, una volta sola.
    segnalaCsf001(textFrame, motivo) {
        if (this.csf001Sospensioni > 0) {
            var id = null;
            try {
                id = textFrame.id;
            } catch (e) {
                id = null;
            }
            if (!this.csf001DaSegnalare.some(a => a.casella === textFrame || (id != null && a.id === id))) {
                this.csf001DaSegnalare.push({ casella: textFrame, id: id, motivo: motivo });
            }
            return;
        }
        //risaliamo al box che contiene il textframe
        let currentElement = textFrame;
        while (currentElement.parent != null && currentElement.parent.constructorName != "Spread") {
            currentElement = currentElement.parent;
        }

        var box = Utility.getBoxFromElementOfBox(currentElement);
        if (box == null) {
            messaggioUtente("Code CSF-000: Impossibile risalire al box padre dell'elemento " + textFrame.label, "error");
            return;
        }
        var codiceGruppo = this.codiceGruppoDelBox(currentElement);
        messaggioUtente("Code CSF-001: Nel box con codice gruppo " + codiceGruppo + ", il TextFrame " + Utility.parseLabel(textFrame.label) + " è in overflow, " + motivo, "error");
    },

    /// Fit di un TextFrame al contenuto, conservando la posizione del testo.
    /// InDesign, con FRAME_TO_CONTENT, sposta anche il testo: qui si misura la baseline prima e
    /// dopo e si rimette il frame dov'era, altrimenti ogni fit farebbe salire il testo.
    /// Sui frame di piu' righe stringe anche in orizzontale sulla larghezza vera del testo, riga
    /// per riga, tenendo conto di inset, indent e scala orizzontale, con un 3% di margine.
    /// Se il frame e' in overflow non tocca niente e lo segnala (CSF-001): un fit su un testo che
    /// non ci sta gia' peggiorerebbe le cose. CSF-000 se non si risale al box.
    safeFitToContent(textFrame) {
        if (!textFrame || !textFrame.lines || textFrame.lines.length === 0 || textFrame.rotationAngle != 0) return;
    
        // 1. Salva il punto iniziale della baseline della prima linea
        if(textFrame.overflows){
            this.segnalaCsf001(textFrame, "impossibile fare il fit");
            return;
        }
        //I20-1010: fit, spostamento e restringimento sono tre passi. Se uno va storto il frame
        //non deve restare a meta': torna com'era e l'errore prosegue.
        var boundsIniziali = textFrame.geometricBounds;
        try {
            var originalBaseline = textFrame.lines.item(0).baseline;
            
            // 3. Fit
            textFrame.fit(FitOptions.FRAME_TO_CONTENT);
    
            // 4. Nuova baseline
            var newBaseline = textFrame.lines.item(0).baseline;
    
            // 5. Calcola la differenza e sposta verticalmente
            var deltaY = originalBaseline - newBaseline;
    
            // 6. Applica lo spostamento
            textFrame.move(undefined, [0, deltaY]);

            if (textFrame.lines.length > 1) {

                var left = Infinity;
                var right = -Infinity;

                //TASK-3a27d4d9: le righe, gia' ricomposte dal fit, si leggono una volta sola (prima
                //lines.length e lines.item(i) a ogni giro). I confronti restano quelli di prima, che
                //ignorano un offset illeggibile (NaN): Math.min lo propagherebbe.
                var righe = textFrame.lines.everyItem().getElements();
                for (var i = 0; i < righe.length; i++) {
                    var line = righe[i];
                    var start = line.horizontalOffset;
                    var end = line.endHorizontalOffset;

                    if (start < left) left = start;
                    if (end > right) right = end;
                }

                var prefs = textFrame.textFramePreferences;

                var insetLeft = prefs.insetSpacing[1];
                var insetRight = prefs.insetSpacing[3];
                var absoluteHorizontalScale = textFrame.absoluteHorizontalScale / 100;
            

                //controlliamo anche i left e rightindent del paragrafo 0

                var leftIndent = 0;
                var rightIndent = 0;
                if (textFrame.paragraphs.length > 0) {
                    var firstPara = textFrame.paragraphs.item(0);
                    if (firstPara.leftIndent != null) {
                        leftIndent = firstPara.leftIndent;
                    }
                    if (firstPara.rightIndent != null) {
                        rightIndent = firstPara.rightIndent;
                    }
                }

                if (insetLeft == null || insetRight == null) {
                    //per qualche motivo l'insetSpacing può essere o un array di 4 unità o un singolo valore int, questo è un fallback nel caso non fosse un array
                    insetLeft = prefs.insetSpacing;
                    insetRight = prefs.insetSpacing;
                }

                //Aumentiamolo del 3% per starci largo
                absoluteHorizontalScale += (absoluteHorizontalScale*0.03);

                insetLeft = insetLeft * absoluteHorizontalScale;
                insetRight = insetRight * absoluteHorizontalScale;
                leftIndent = leftIndent * absoluteHorizontalScale;
                rightIndent = rightIndent * absoluteHorizontalScale;

                textFrame.geometricBounds = [textFrame.geometricBounds[0], left - insetLeft - leftIndent, textFrame.geometricBounds[2], right + insetRight + rightIndent];
            }
        }
        catch (e) {
            this.ripristinaFit([{ object: textFrame, originalBounds: boundsIniziali }]);
            throw e;
        }
    },

    /// Fa stare le foto nello spazio trovato, senza che si sovrappongano.
    /// Riceve i candidati di getSpazioImpaginazione, dispone le foto in gruppo, sceglie il
    /// candidato con sceltaSpazio, ridimensiona il gruppo perche' ci stia e lo applica.
    /// Con projection = true calcola soltanto l'area occupata SENZA toccare il documento:
    /// serve a sapere quanto spazio servirebbe, prima di decidere.
    /// Si ferma senza fare nulla se non c'e' una configurazione di distanziamento per quel
    /// numero di foto (CSF-12) o se nessun candidato puo' ospitare il gruppo.
    /// In coda ripristina la dimensione originale degli ostacoli, che getObstacles aveva
    /// alterato col fit, e fa scattare il controllo delle segnalazioni conflitti.
    /// I20-1010: il ripristino avviene sempre, prima del controllo dei conflitti - che deve
    /// vedere i testi alle loro misure vere - anche nelle uscite anticipate, e comunque in
    /// chiusura, anche se qualcosa va storto. Prima le uscite senza foto e CSF-12 lasciavano i
    /// testi ristretti dal fit.
    fixFoto(box, candidateRects, obstacles, projection = false) {
        try {
            return this.eseguiFixFoto(box, candidateRects, obstacles, projection);
        }
        finally {
            this.ripristinaOstacoli(obstacles);
        }
    },

    /// I20-1025: prova fixFoto senza toccare il documento e restituisce { area, distanzaDalCentro },
    /// o null se le foto non trovano posto. fixFoto in prova restituisce solo l'area, e senza
    /// posto undefined: chi confrontava due prove con Math.floor otteneva NaN e sceglieva sempre
    /// la seconda.
    proiezioneFixFoto(box, candidateRects, obstacles) {
        this.ultimaProiezione = null;
        this.fixFoto(box, candidateRects, obstacles, true);
        return this.ultimaProiezione;
    },

    /// I20-1025: fra due prove di proiezioneFixFoto del box, quale tenere ("prima" o "seconda"),
    /// con la preferenza del box sullo spazio delle foto: tolleranza e centratura, non solo l'area.
    preferisciDisposizione(box, prima, seconda) {
        return sceltaSpazio.preferisciDisposizione(prima, seconda, cssFramework().getSceltaSpazioFoto(box));
    },

    /// I20-1205: la configurazione di distanziamento in uso per il box, quella del cliente se il
    /// CssFramework la dichiara. TASK-9bf94d47: non sovrascrive piu' quella di default, perche'
    /// ogni box puo' avere la sua.
    configurazioneDistanziamento(box) {
        return this.configurazione(box).distanziamento;
    },

    /// I20-1205: le foto del box che il fix dispone (selezioneFoto.fotoDelFix), fra i rettangoli
    /// diretti del box come le ha sempre cercate.
    fotoDelFix(box) {
        var rettangoli = [];
        for (let k = 0; k < box.rectangles.length; k++) {
            rettangoli.push(box.rectangles.item(k));
        }
        //Senza rettangoli niente da chiedere al plugin di agenzia, come quando il ciclo stava nel fix.
        if (rettangoli.length === 0) {
            return [];
        }
        return selezioneFoto.fotoDelFix(rettangoli, {
            nomeFotoPrimaria: pluginMiddleware.getCampo("nomeFotoPrimaria"),
            nomeFotoSecondaria: pluginMiddleware.getCampo("nomeFotoSecondaria"),
            etichetta: (label) => Utility.parseLabel(label),
        });
    },

    /// I20-1205: il testo della finestra "Foto da sistemare a mano" se il fix non ha una disposizione
    /// per le foto visibili del box, o null se proporre il fix ha senso.
    avvisoFotoAMano(box) {
        return selezioneFoto.avvisoFotoAMano(this.fotoDelFix(box).length, this.configurazioneDistanziamento(box));
    },

    /// Il corpo di fixFoto. Si chiama solo da li': e' fixFoto a garantire il ripristino.
    eseguiFixFoto(box, candidateRects, obstacles, projection) {

        //I20-1025: l'esito di questa prova, per proiezioneFixFoto. Resta null nelle uscite senza posto.
        this.ultimaProiezione = null;

        var base = this.trovaBase(box);

        //TASK-9bf94d47: la configurazione del box, letta una volta per tutto il fix.
        var configurazione = this.configurazione(box);

        //I20-1205: le foto le sceglie fotoDelFix, la stessa regola con cui si contano prima di
        //proporre il fix (avvisoFotoAMano): primarie in testa, quelle in noRender fuori.
        var listFoto = this.fotoDelFix(box);

        //I20-1236: le ambientate entrano nella disposizione come prime foto della cascata, se la
        //configurazione ne ha una per il numero totale; altrimenti si sistemano a parte, dopo.
        var conAmbientate = selezioneFoto.fotoConAmbientate(listFoto, this.ambientateDelBox(box), configurazione.distanziamento);
        listFoto = conAmbientate.lista;

        console.log(listFoto);

        var fotos = [];
        //Le foto misurate senza tracciato di ritaglio, per la segnalazione CSF-26.
        var senzaTracciato = [];
        for (let i = 0; i < listFoto.length; i++) {
            let foto = listFoto[i];
            //calcoliamo i bounds della foto
            let paddingFoto = configurazione.marginiFoto;
            let esitoMisura = {};
            let boundsFoto = this.getRealBoundsOfFoto(foto, paddingFoto, esitoMisura);
            if (esitoMisura.origine != null && esitoMisura.origine !== "tracciato") {
                senzaTracciato.push(Utility.parseLabel(foto.label));
            }
            let obj = {
                object: foto,
                bounds: boundsFoto,
                altezzaFoto: boundsFoto[2] - boundsFoto[0],
                larghezzaFoto: boundsFoto[3] - boundsFoto[1],
                aspectRatioX: (boundsFoto[2] - boundsFoto[0]) / (boundsFoto[3] - boundsFoto[1]),
                aspectRatioY: (boundsFoto[3] - boundsFoto[1]) / (boundsFoto[2] - boundsFoto[0]),
            }
            fotos.push(obj);
        }

        if(fotos.length == 0){
            this.ripristinaOstacoli(obstacles);
            if (!projection && !cssFramework().sospendiControlloSegnalazioniConflitti) {
                cssFramework().controllaSegnalazioniConflittiPendenti(box);
            }
            return 0;
        }

        console.log(fotos);

        //Una foto senza tracciato di ritaglio (la rilevazione dei bordi e' spenta nella policy del
        //cliente, o il file non ne ha) si dispone secondo l'immagine intera: l'operatore lo sa dal box.
        if (senzaTracciato.length > 0 && !projection) {
            var testoSenzaTracciato = "Code CSF-26: Foto senza tracciato di ritaglio, disposte secondo l'immagine intera: " + senzaTracciato.join(", ");
            console.warn(testoSenzaTracciato);
            //segnalazione volutamente disattivata, lasciamo solo il warning in console
            //addSegnalazione(testoSenzaTracciato, "warning", 2, false);
        }

        //cerchiamo in calcoloDistanziamentoFoto l'oggetto che ha foto uguale alla lunghezza della lista delle foto
        var distanzFoto = configurazione.distanziamento.find(d => d.foto == fotos.length);
        //se non lo troviamo prendiamo l'ultimo elemento in lista come valido
        if(distanzFoto == null){
            //non esiste una configurazione per questo numero di foto, mandiamo l'avviso e torniamo senza fare nulla
            messaggioUtente("Code CSF-12: Non esiste una configurazione di fix foto automatico per " + fotos.length + " foto.", "warning");
            addSegnalazione("Code CSF-12: Non esiste una configurazione di fix foto automatico per " + fotos.length + " foto.", "warning", 2, false);
            this.ripristinaOstacoli(obstacles);
            if (!projection && !cssFramework().sospendiControlloSegnalazioniConflitti) {
                cssFramework().controllaSegnalazioniConflittiPendenti(box);
            }
            return;
            // distanzFoto = JSON.parse(JSON.stringify(this.calcoloDistanziamentoFoto[this.calcoloDistanziamentoFoto.length - 1]));
            // for(var i = 0; i < distanzFoto.foto - fotos.length; i++){
            //     //leggiamo l'ultimo elemento di percDistanceXFoto e ne copiamo il valore
            //     distanzFoto.percDistFoto.push({
            //         percDistanceXFoto: distanzFoto.percDistanceXFoto[distanzFoto.percDistanceXFoto.length - 1],
            //         percDistanceYFoto: distanzFoto.percDistanceYFoto[distanzFoto.percDistanceYFoto.length - 1],
            //         startRangeRatioCondition: 0,
            //         endRangeRatioCondition: Infinity
            //     })
            // }
        }

        //I20-978: prima di disporle, le foto tornano tutte alla stessa scala. Senza questo, un
        //fix foto girato su un gruppo ridotto lascia ingrandite le foto rimaste e la foto
        //riattivata dopo, mai toccata, risulta piu' piccola per sempre.
        this.normalizzaScalaDelleFoto(fotos);

        var res = this.getRaggruppamentoFoto(fotos, distanzFoto)
        var boundsGruppo = res.boundsGruppo;
        fotos = res.fotos;

        //Una misura che non e' un numero rende inservibile tutto il gruppo: nessun candidato lo
        //ospiterebbe e il fix foto uscirebbe in silenzio, con le foto sovrapposte. Lo si dice.
        if (!boundsGruppo.every(valore => isFinite(valore))) {
            var testoMisure = "Code CSF-27: Nel box con codice gruppo " + this.codiceGruppoDelBox(box) + " le misure delle foto non sono valide: le foto non vengono sistemate.";
            console.warn(testoMisure);
            if (!projection) {
                messaggioUtente(testoMisure, "warning");
                addSegnalazione(testoMisure, "warning", 2, false);
            }
            this.ripristinaOstacoli(obstacles);
            if (!projection && !cssFramework().sospendiControlloSegnalazioniConflitti) {
                cssFramework().controllaSegnalazioniConflittiPendenti(box);
            }
            return;
        }

        //ora che abbiamo i bounds del gruppo cerchiamo fra i candidati quello che lo ospita meglio.
        //Di norma "meglio" vuol dire piu' grande; il box puo' chiedere di privilegiare la
        //centratura, e allora si accetta qualche millimetro in meno per non finire di lato.
        //La scelta vive in sceltaSpazio, fuori da InDesign e quindi verificabile.
        var bestCandidate = null;
        var bestArea = 0;
        let useXaxisForReference = false;

        let larghezzaBase = base != null ? base.geometricBounds[3] - base.geometricBounds[1] : 0;
        let altezzaBase = base != null ? base.geometricBounds[2] - base.geometricBounds[0] : 0;

        let preferenzaSpazio = cssFramework().getSceltaSpazioFoto(box);

        //Cio' che sta attaccato alla foto e sporge (un'ombra) non e' un ostacolo, ma occupa
        //spazio: lo si toglie ai candidati prima di adattarvi il gruppo, cosi' la foto viene
        //quel poco piu' piccola che serve e la sporgenza non finisce sugli altri elementi.
        let estensioniFoto = cssFramework().getEstensioniFoto(box);
        let candidatiUtili = sceltaSpazio.restringiCandidati(candidateRects, estensioniFoto);

        //I20-1009: lo spazio scelto si chiamava sceltaSpazio, come il modulo che lo sceglie:
        //dopo il rinomina del modulo la variabile lo nascondeva, e fixFoto si rompeva qui.
        let spazioScelto = sceltaSpazio.scegli(candidatiUtili, boundsGruppo, preferenzaSpazio, larghezzaBase, altezzaBase);

        console.log("fixFoto " + box.label + ": " + sceltaSpazio.descriviScelta(candidatiUtili, spazioScelto, preferenzaSpazio, larghezzaBase, altezzaBase, estensioniFoto));

        if (spazioScelto != null) {
            bestCandidate = spazioScelto.candidato;
            bestArea = spazioScelto.area;
            useXaxisForReference = spazioScelto.useXaxisForReference;
        }

        if (bestCandidate == null) {
            //ripristiniamo la grandezza originale degli ostacoli
            this.ripristinaOstacoli(obstacles);
            console.error("Nessun candidato trovato per le foto");
            if (!projection && !cssFramework().sospendiControlloSegnalazioniConflitti) {
                cssFramework().controllaSegnalazioniConflittiPendenti(box);
            }
            return;
        }
        //ora che abbiamo il candidato migliore, calcoliamo di quanto il gruppo deve ridimensionarsi in % per adattarsi al candidato
        let ratio = 1;
        if(!useXaxisForReference)
            ratio = bestCandidate.height / (boundsGruppo[2] - boundsGruppo[0]);
        else
            ratio = bestCandidate.width / (boundsGruppo[3] - boundsGruppo[1]);

        //moltiplichiamo i bounds delle foto per il ratio
        for (let i = 0; i < fotos.length; i++) {
            let foto = fotos[i];
            foto.bounds[0] *= ratio;
            foto.bounds[1] *= ratio;
            foto.bounds[2] *= ratio;
            foto.bounds[3] *= ratio;

            //applichiamo il ratio anche alle dimensioni della foto
            foto.larghezzaFoto *= ratio;
            foto.altezzaFoto *= ratio;
        }
        
        //ricalcoliamo i bounds del gruppo dopo il ridimensionamento
        boundsGruppo[0] *= ratio;
        boundsGruppo[1] *= ratio;
        boundsGruppo[2] *= ratio;
        boundsGruppo[3] *= ratio;

        //i bounds del gruppo sono in posizione assoluta, calcoliamo il vettore per spostare il gruppo al centro del candidato
        let offsetX =  (bestCandidate.width - (boundsGruppo[3] - boundsGruppo[1])) / 2;
        let offsetY =  (bestCandidate.height - (boundsGruppo[2] - boundsGruppo[0])) / 2;
        
        //calcoliamo la posizione assoluta del gruppo
        let absoluteBounds = [
            offsetY + bestCandidate.y,
            offsetX + bestCandidate.x,
            offsetY + bestCandidate.y + (boundsGruppo[2] - boundsGruppo[0]),
            offsetX + bestCandidate.x + (boundsGruppo[3] - boundsGruppo[1])
        ];

        //leggiamo quale è la x negativa massima e la y negativa massima
        let minX = Math.min(...fotos.map(f => f.bounds[1]));
        let minY = Math.min(...fotos.map(f => f.bounds[0]));

        //per ognuna, se il valore è negativo, sommiamo il valore assoluto a tutti i bounds corrispondenti (X con X, Y con Y)
        if (minY < 0) {
            for (let i = 0; i < fotos.length; i++) {
                let foto = fotos[i];
                foto.bounds[0] += Math.abs(minY);
                foto.bounds[2] += Math.abs(minY);
            }
        }
        if (minX < 0) {
            for (let i = 0; i < fotos.length; i++) {
                let foto = fotos[i];
                foto.bounds[1] += Math.abs(minX);
                foto.bounds[3] += Math.abs(minX);
            }
        }

        if (!projection) { //se true non applichiamo i bounds alle foto, ma solo calcoliamo l'area occupata dal gruppo
            //applichiamo i bounds del gruppo a tutte le foto
            for (let i = 0; i < fotos.length; i++) {
                let foto = fotos[i];
                //calcoliamo i padding della foto
                let padding = configurazione.marginiFoto;
                foto.object.geometricBounds = [
                    absoluteBounds[0] + foto.bounds[0] + base.geometricBounds[0] + padding[0],
                    absoluteBounds[1] + foto.bounds[1] + base.geometricBounds[1] + padding[1],
                    absoluteBounds[0] + foto.bounds[2] + base.geometricBounds[0] - padding[0],
                    absoluteBounds[1] + foto.bounds[3] + base.geometricBounds[1] - padding[1]
                ];

                foto.object.fit(FitOptions.CONTENT_TO_FRAME);

                foto.object.geometricBounds = [
                    foto.object.geometricBounds[0] - padding[0],
                    foto.object.geometricBounds[1] - padding[1],
                    foto.object.geometricBounds[2] + padding[0],
                    foto.object.geometricBounds[3] + padding[1]
                ];
            }

            //I20-1236: le ambientate disposte con le foto del prodotto vanno in primo piano; senza una
            //disposizione per loro prendono la scala della primaria, in basso a sinistra dello spazio scelto.
            if (conAmbientate.ambientateNelFix) {
                this.ambientateInPrimoPiano(fotos.map(f => f.object));
            }
            else {
                this.sistemaAmbientate(box, base, bestCandidate, fotos.map(f => f.object));
            }
        }
        
        //ripristiniamo la grandezza originale degli ostacoli
        this.ripristinaOstacoli(obstacles);

        //calcoliamo l'area finale occupato dal gruppo
        let areaFinale = (absoluteBounds[2] - absoluteBounds[0]) * (absoluteBounds[3] - absoluteBounds[1]);
        //I20-1025: il gruppo e' centrato nel candidato, quindi la sua distanza dal centro della base
        //e' quella del candidato, sull'asse che il box chiede.
        this.ultimaProiezione = {
            area: areaFinale,
            distanzaDalCentro: sceltaSpazio.distanzaDalCentro(bestCandidate, larghezzaBase, altezzaBase, sceltaSpazio.normalizzaPreferenza(preferenzaSpazio).asseCentratura)
        };
        //I20-1240: se il box chiede lo spareggio sul vuoto, la prova dice anche quanto vuoto lascia:
        //gli ostacoli come li ha misurati il fix (testi adattati al contenuto) e le foto dove andrebbero.
        if (sceltaSpazio.normalizzaPreferenza(preferenzaSpazio).spareggio === sceltaSpazio.vuotoMinore) {
            this.ultimaProiezione.vuoto = this.vuotoDellaDisposizione(larghezzaBase, altezzaBase, obstacles, absoluteBounds);
        }
        if (!projection && !cssFramework().sospendiControlloSegnalazioniConflitti) {
            cssFramework().controllaSegnalazioniConflittiPendenti(box);
        }
        return areaFinale;
    },

    /// I20-1240: il vuoto della base con gli ostacoli del fix ({ x, y, width, height }, relativi alla
    /// base) e il gruppo delle foto in boundsFoto ([y1, x1, y2, x2], relativi alla base): l'esito di
    /// sceltaSpazio.vuotoMaggiore, o null se non si misura.
    vuotoDellaDisposizione(larghezzaBase, altezzaBase, ostacoli, boundsFoto) {
        var rettangoli = (Array.isArray(ostacoli) ? ostacoli : []).map(o => ({ x: o.x, y: o.y, width: o.width, height: o.height }));
        if (Array.isArray(boundsFoto) && boundsFoto.length === 4) {
            rettangoli.push({ x: boundsFoto[1], y: boundsFoto[0], width: boundsFoto[3] - boundsFoto[1], height: boundsFoto[2] - boundsFoto[0] });
        }
        return sceltaSpazio.vuotoMaggiore(larghezzaBase, altezzaBase, rettangoli);
    },

    /// I20-1236: le foto ambientate visibili del box (foto_extra$<sigla>$tipo_4), nel loro ordine.
    ambientateDelBox(box) {
        var elementi = [];
        try {
            for (var i = 0; i < box.allPageItems.length; i++) {
                elementi.push(box.allPageItems[i]);
            }
        }
        catch (e) {
            console.warn("Code CSF-33 Elementi del box non leggibili: " + e);
        }
        return selezioneFoto.ambientateDelBox(elementi);
    },

    /// I20-1236: porta in primo piano, davanti a tutto il box, le ambientate fra le foto appena disposte.
    ambientateInPrimoPiano(foto) {
        for (var i = 0; i < foto.length; i++) {
            try {
                if (selezioneFoto.eAmbientata(String(foto[i].label))) {
                    foto[i].bringToFront();
                }
            }
            catch (e) {
                console.warn("Code CSF-33 Foto ambientata non portata in primo piano: " + e);
            }
        }
    },

    /// I20-1236: ripiego, quando le ambientate non entrano nella disposizione del fix. FotoPlacer le piazzava grandi
    /// quanto il box e nessuno le sistemava. Le regole dell'operatore: l'ambientata prende la stessa
    /// percentuale di ingrandimento della foto primaria (la prima di fotoDelProdotto, gia' sistemata dal
    /// fix), sta in primo piano davanti a tutto il box e puo' sovrapporsi agli altri elementi. Va in
    /// basso a sinistra dello spazio scelto per le foto, dentro la base (selezioneFoto.boundsAmbientata).
    /// Senza una foto primaria con una scala leggibile l'ambientata resta com'e'. Torna quante ne ha
    /// sistemate.
    sistemaAmbientate(box, base, candidato, fotoDelProdotto) {
        try {
            var ambientate = this.ambientateDelBox(box);
            if (ambientate.length == 0 || base == null || fotoDelProdotto == null || fotoDelProdotto.length == 0) {
                return 0;
            }
            var scala = this.scalaXYDellaFoto(fotoDelProdotto[0]);
            if (scala == null) {
                console.warn("Code CSF-33 Scala della foto primaria non leggibile: ambientata non sistemata nel box " + (box.label || ""));
                return 0;
            }
            var sistemate = 0;
            for (var a = 0; a < ambientate.length; a++) {
                var ambientata = ambientate[a];
                var grafica = this.graficaDellaFoto(ambientata);
                if (grafica == null) {
                    //una cornice senza immagine resta com'e'
                    continue;
                }
                grafica.horizontalScale = scala.orizzontale;
                grafica.verticalScale = scala.verticale;
                ambientata.fit(FitOptions.FRAME_TO_CONTENT);
                var attuali = ambientata.geometricBounds;
                var bounds = selezioneFoto.boundsAmbientata(base.geometricBounds, candidato, attuali[3] - attuali[1], attuali[2] - attuali[0]);
                if (bounds != null) {
                    ambientata.move(undefined, [bounds[1] - attuali[1], bounds[0] - attuali[0]]);
                }
                //in primo piano: davanti alla confezione e a tutto il resto del box
                ambientata.bringToFront();
                sistemate++;
            }
            return sistemate;
        }
        catch (e) {
            console.error("Code CSF-33 Foto ambientata non sistemata nel box " + (box && box.label ? box.label : "") + ": " + e);
            return 0;
        }
    },

    /// I20-1236: l'immagine dentro una cornice, o null se la cornice e' vuota.
    graficaDellaFoto(rect) {
        if (rect.images != null && rect.images.length > 0) {
            return rect.images.item(0);
        }
        if (rect.graphics != null && rect.graphics.length > 0) {
            return rect.graphics.item(0);
        }
        return null;
    },

    /// I20-1236: la scala orizzontale e verticale dell'immagine di una foto, in percentuale, oppure
    /// null se la foto e' vuota o la scala non si legge.
    scalaXYDellaFoto(rect) {
        try {
            var grafica = this.graficaDellaFoto(rect);
            if (grafica == null) {
                return null;
            }
            var orizzontale = grafica.horizontalScale;
            var verticale = grafica.verticalScale;
            if (typeof orizzontale !== "number" || typeof verticale !== "number" || !(orizzontale > 0) || !(verticale > 0)) {
                return null;
            }
            return { orizzontale: orizzontale, verticale: verticale };
        }
        catch (e) {
            return null;
        }
    },

    /// La scala a cui e' inserita l'immagine di una foto, in percentuale, oppure null se la
    /// foto e' vuota o la scala non si legge.
    scalaDellaFoto(rect) {
        try {
            var grafica = null;
            if (rect.images != null && rect.images.length > 0) {
                grafica = rect.images.item(0);
            }
            else if (rect.graphics != null && rect.graphics.length > 0) {
                grafica = rect.graphics.item(0);
            }

            if (grafica == null) {
                return null;
            }

            return grafica.horizontalScale;
        }
        catch (e) {
            //Una scala illeggibile non deve fermare il fix foto: quella foto resta com'e'.
            console.log("Scala della foto non leggibile: " + e);
            return null;
        }
    },

    /// Riporta le foto alla scala della prima, che e' la primaria. La regola vive in
    /// sceltaSpazio, fuori da InDesign e quindi verificabile.
    normalizzaScalaDelleFoto(fotos) {
        var scale = [];
        for (var i = 0; i < fotos.length; i++) {
            scale.push(this.scalaDellaFoto(fotos[i].object));
        }

        var fattori = sceltaSpazio.fattoriDiNormalizzazione(scale);

        for (var f = 0; f < fotos.length; f++) {
            var fattore = fattori[f];
            if (fattore === 1) {
                continue;
            }

            var foto = fotos[f];
            foto.altezzaFoto *= fattore;
            foto.larghezzaFoto *= fattore;
            foto.bounds = [
                foto.bounds[0] * fattore,
                foto.bounds[1] * fattore,
                foto.bounds[2] * fattore,
                foto.bounds[3] * fattore
            ];
        }

        return fattori;
    },

    /// Dispone le foto a cascata: ognuna centrata rispetto alla precedente e scostata delle
    /// percentuali configurate. Il set di percentuali si sceglie sul rapporto altezza/larghezza
    /// della PRIMA foto. Torna l'ingombro complessivo del gruppo e le foto con i nuovi bounds,
    /// normalizzati con l'angolo in 0,0.
    getRaggruppamentoFoto(fotos, distanzFoto){
        //adattiamo i bounds della foto di modo che le misure diventino normalizzate con l'angolo in 0,0

        //usiamo la prima foto per calcolare il ratio Y/X
        var ratio = fotos[0].altezzaFoto / fotos[0].larghezzaFoto;
        //cerchiamo in distanzFoto il primo oggetto che ha startRangeRatioCondition <= ratio <= endRangeRatioCondition
        for (var i = 0; i < distanzFoto.percDistFoto.length; i++) {
            var distanz = distanzFoto.percDistFoto[i];
            if (distanz.startRangeRatioCondition <= ratio && ratio <= distanz.endRangeRatioCondition) {
                distanzFoto = distanz;
                break;
            }
        }

        for (var i = 0; i < fotos.length; i++) {
            var foto = fotos[i];

            if(i==0){
                foto.bounds[0] = 0;
                foto.bounds[1] = 0;
                foto.bounds[2] = foto.altezzaFoto;
                foto.bounds[3] = foto.larghezzaFoto;
                continue;
            }
            else{
                //se non è la prima foto, prendiamo i bounds della foto precedente
                var prevFoto = fotos[i - 1];
                var spostamentoXRelativo = prevFoto.larghezzaFoto / 2 - foto.larghezzaFoto / 2;
                var spostamentoYRelativo = prevFoto.altezzaFoto / 2 - foto.altezzaFoto / 2;
                foto.bounds[0] = prevFoto.bounds[0] + spostamentoYRelativo;
                foto.bounds[1] = prevFoto.bounds[1] + spostamentoXRelativo;
                foto.bounds[2] = foto.bounds[0] + foto.altezzaFoto;
                foto.bounds[3] = foto.bounds[1] + foto.larghezzaFoto;
            }

            //prendiamo la distanzaX e la distanzaY dalla distanzaFoto
            var distanceX = distanz.percDistanceXFoto[i - 1];
            var distanceY = distanz.percDistanceYFoto[i - 1];

            //moltiplichiamo il ratio per la distanza
            var distanzaPercXPostRatio = this.approachOne(foto.aspectRatioX) * distanceX;
            var distanzaPercYPostRatio = this.approachOne(foto.aspectRatioY) * distanceY;

            //calcoliamo la distanza effettiva
            var distanzaX = foto.larghezzaFoto * distanzaPercXPostRatio;
            var distanzaY = foto.altezzaFoto * distanzaPercYPostRatio;

            //applichiamo la distanza ai bounds della foto
            fotos[i].bounds[0] += distanzaY;
            fotos[i].bounds[1] += distanzaX;    
            fotos[i].bounds[2] += distanzaY;
            fotos[i].bounds[3] += distanzaX;
        }

        //calcoliamo i bounds del rettangolo che contiene tutte le foto
        var minY = Math.min(...fotos.map(f => f.bounds[0]));
        var minX = Math.min(...fotos.map(f => f.bounds[1]));
        var maxY = Math.max(...fotos.map(f => f.bounds[2]));
        var maxX = Math.max(...fotos.map(f => f.bounds[3]));
        var boundsGruppo = [minY, minX, maxY, maxX];
        console.log(boundsGruppo);
        return {boundsGruppo:boundsGruppo, fotos:fotos};
    },

    /// Avvicina un valore a 1 con un decadimento esponenziale. Smorza l'effetto del rapporto
    /// d'aspetto sul distanziamento: una foto molto allungata non deve allontanarsi dalle altre
    /// in proporzione alla sua stranezza.
    approachOne(x, k = 1.2) {
        let resOperation = 1 + ((x - 1) * Math.exp(-k));
        console.log("Res: "+resOperation);
        return resOperation;
    },

    /// I vertici dell'immagine dentro il riquadro, per getRealBoundsOfFoto.
    /// E' l'unica sopravvissuta della vecchia geometria del fix iterativo: tutte le altre
    /// servivano solo alla catena MAIN_fixFoto, cancellata in I20-1002.
    getVertex(img, offset) {
        //img.graphics[0].clippingPath.clippingType = ClippingPathType.ALPHA_CHANNEL;    

        var result = [];
        if (img == null) {
            result.push({ nvert: [], vertx: [], verty: [], points: [] });
            return result;
        }

        var vertx = new Array();
        var verty = new Array();
        var points = [];
        var nvertTotal = 0;

        try {
            // console.log(img.images.item(0));
            // if (img.images.item(0) instanceof Image)
            // {
            //    console.log("Sono un inomage"); 
            // }  
            // //console.log(img.graphics.item(0).clippingPath);
            // console.log(img.graphics.item(0).itemLink.filePath);


            let policy = pluginMiddleware.getCampo("policyImpaginazioneMechanism");
            let permettoClipping=true;
            let clippingOptions={tolerance : 0, threshold : 1};

            if (policy!=null && policy.length>0)
            {
                let polUser = policy.find(f=>f.idUtente==idUtente)
                
                if (polUser==null)
                    polUser = policy.find(f=> f.tipo_utente ==ruoloUtenteLoggato);

                if(polUser==null)
                    polUser = policy.find(f=> f.tipo_utente ==0);

                if (polUser!=null)
                {
                    clippingOptions = polUser.macro.find(p=>p.azione=="clippingPath");

                }
            }
            
            if (clippingOptions!=null && clippingOptions.valore)
            {
                if (img.images.length > 0) {
                    img.images.item(0).clippingPath.clippingType = ClippingPathType.DETECT_EDGES;
                    img.images.item(0).clippingPath.tolerance = clippingOptions.tolerance;
                    img.images.item(0).clippingPath.threshold = clippingOptions.threshold;
                }
                else if (img.epss.length > 0){
                    img.epss.item(0).clippingPath.clippingType = ClippingPathType.DETECT_EDGES;
                    img.epss.item(0).clippingPath.tolerance = clippingOptions.tolerance;
                    img.epss.item(0).clippingPath.threshold = clippingOptions.threshold;
                }
                else if (img.pdfs.length > 0){
                    img.pdfs.item(0).clippingPath.clippingType = ClippingPathType.DETECT_EDGES;
                    img.pdfs.item(0).clippingPath.tolerance = 0;
                    img.pdfs.item(0).clippingPath.tolerance = clippingOptions.tolerance;
                    img.pdfs.item(0).clippingPath.threshold = clippingOptions.threshold;
                }
            }

            //alert(img.label);
            //alert(img.graphics[0].clippingPath.paths.length);


            // if (img.images.item(0).clippingPath.paths.length>1)
            // {
            //     //Path complesso, prendiamo il   boundary
            // }

            if (img.images.length > 0) {
                for (var $p = 0; $p < img.images.item(0).clippingPath.paths.length; $p++) {
                    var path = img.images.item(0).clippingPath.paths.item($p).entirePath;
                    var nvert = path.length;
                    nvertTotal += nvert;
                    //alert("Numero vertici " + img.graphics[0].clippingPath.paths.length);
                    //alert([path[0][0], path[0][1]]);

                    for (var $v = 0; $v < nvert; $v++) {
                        if (path[$v][0] instanceof Array) {
                            //alert("Vert " + $v + " is a group of " + path[$v].length);
                            vertx.push(path[$v][0][0] + offset[0]);
                            verty.push(path[$v][0][1] + offset[1]);
                            points.push([vertx[vertx.length - 1], verty[verty.length - 1]]);
                        }
                        else {
                            //alert(path[$v][0]+offset[0] + ";" + path[$v][1]+offset[1]);
                            vertx.push(path[$v][0] + offset[0]);
                            verty.push(path[$v][1] + offset[1]);
                            points.push([vertx[vertx.length - 1], verty[verty.length - 1]]);
                        }
                    }

                    //alert(vertx);
                    //alert(verty);
                    //alert(vertx);


                }
            }
            else  if (img.epss.length > 0){
                for (var $p = 0; $p < img.epss.item(0).clippingPath.paths.length; $p++) {
                    var path = img.epss.item(0).clippingPath.paths.item($p).entirePath;
                    var nvert = path.length;
                    nvertTotal += nvert;
                    //alert("Numero vertici " + img.graphics[0].clippingPath.paths.length);
                    //alert([path[0][0], path[0][1]]);

                    for (var $v = 0; $v < nvert; $v++) {
                        if (path[$v][0] instanceof Array) {
                            //alert("Vert " + $v + " is a group of " + path[$v].length);
                            vertx.push(path[$v][0][0] + offset[0]);
                            verty.push(path[$v][0][1] + offset[1]);
                            points.push([vertx[vertx.length - 1], verty[verty.length - 1]]);
                        }
                        else {
                            //alert(path[$v][0]+offset[0] + ";" + path[$v][1]+offset[1]);
                            vertx.push(path[$v][0] + offset[0]);
                            verty.push(path[$v][1] + offset[1]);
                            points.push([vertx[vertx.length - 1], verty[verty.length - 1]]);
                        }
                    }

                    //alert(vertx);
                    //alert(verty);
                    //alert(vertx);


                }
            }
            else  if (img.pdfs.length > 0){
                for (var $p = 0; $p < img.pdfs.item(0).clippingPath.paths.length; $p++) {
                    var path = img.pdfs.item(0).clippingPath.paths.item($p).entirePath;
                    var nvert = path.length;
                    nvertTotal += nvert;

                    for (var $v = 0; $v < nvert; $v++) {
                        if (path[$v][0] instanceof Array) {
                            //alert("Vert " + $v + " is a group of " + path[$v].length);
                            vertx.push(path[$v][0][0] + offset[0]);
                            verty.push(path[$v][0][1] + offset[1]);
                            points.push([vertx[vertx.length - 1], verty[verty.length - 1]]);
                        }
                        else {
                            //alert(path[$v][0]+offset[0] + ";" + path[$v][1]+offset[1]);
                            vertx.push(path[$v][0] + offset[0]);
                            verty.push(path[$v][1] + offset[1]);
                            points.push([vertx[vertx.length - 1], verty[verty.length - 1]]);
                        }
                    }
                }
            }


        } catch (err) {
            console.error(err);
        }

        //alert(points);

        result.push({ nvert: nvertTotal, vertx: vertx, verty: verty, points: points });

        return result;//nvert:nvert, vertx:vertx, verty:verty};
    },

    /// L'ingombro reale dell'immagine dentro il riquadro, che non coincide col riquadro:
    /// e' quello che conta per disporre le foto senza spazi vuoti fra l'una e l'altra.
    ///
    /// Si misura dal tracciato di ritaglio. Una foto che non ne ha - la rilevazione dei bordi e'
    /// spenta nella policy del cliente e il file non porta un tracciato Photoshop - risultava 0x0:
    /// il suo rapporto d'aspetto diventava NaN, con lui le misure di tutto il gruppo, e il fix foto
    /// lasciava le foto sovrapposte. Ora si ripiega sull'immagine visibile nel riquadro, e senza
    /// immagine sul riquadro (ingombroDellaFoto). esito, se c'e', riceve in origine da dove viene
    /// la misura: "tracciato", "immagine", "riquadro" o "nessuna".
    getRealBoundsOfFoto(img, offset, esito = null)//Funione da spostare in Utility (ora è occupata)
    {
        var foto_vertex_list = this.getVertex(img, offset);
        var riquadro = null;
        try {
            riquadro = img != null ? img.geometricBounds : null;
        }
        catch (e) {
            riquadro = null;
        }
        var misura = this.ingombroDellaFoto(foto_vertex_list, this.ingombroDellImmagine(img), riquadro, offset);
        if (esito != null) {
            esito.origine = misura.origine;
        }
        return misura.bounds; // [ymin, xmin, ymax, xmax]
    },

    /// L'ingombro della grafica dentro il riquadro (immagine, eps, pdf), cosi' com'e' posata: puo'
    /// uscire dal riquadro. Null se il riquadro e' vuoto o la grafica non si legge.
    ingombroDellImmagine(img) {
        try {
            if (img == null) {
                return null;
            }
            var raccolte = [img.images, img.epss, img.pdfs, img.graphics];
            for (var r = 0; r < raccolte.length; r++) {
                var raccolta = raccolte[r];
                if (raccolta != null && raccolta.length > 0) {
                    return raccolta.item(0).geometricBounds;
                }
            }
        }
        catch (e) {
            console.log("Ingombro dell'immagine non leggibile: " + e);
        }
        return null;
    },

    /// La misura di una foto per il fix foto, senza InDesign. vertici e' quello che da' getVertex
    /// (gruppi di vertx e verty), ingombroImmagine e riquadro sono [alto, sinistra, basso, destra].
    ///   - con i vertici del tracciato, il loro ingombro, come sempre;
    ///   - senza vertici, l'immagine visibile: la sua parte dentro il riquadro;
    ///   - senza immagine, o se non tocca il riquadro, il riquadro;
    ///   - se nemmeno il riquadro e' una misura valida, NaN: il fix foto lo segnala (CSF-27).
    /// offset e' il padding della foto e si applica come al tracciato.
    ingombroDellaFoto(vertici, ingombroImmagine, riquadro, offset) {
        var padding = Array.isArray(offset) ? offset : [0, 0];
        var xmin = null;
        var xmax = null;
        var ymin = null;
        var ymax = null;
        (vertici || []).forEach(function (gruppo) {
            var xs = gruppo && gruppo.vertx ? gruppo.vertx : [];
            var ys = gruppo && gruppo.verty ? gruppo.verty : [];
            for (var v = 0; v < xs.length; v++) {
                var x = xs[v];
                var y = ys[v];
                if (!isFinite(x) || !isFinite(y)) {
                    continue;
                }
                xmin = xmin == null || x < xmin ? x : xmin;
                xmax = xmax == null || x > xmax ? x : xmax;
                ymin = ymin == null || y < ymin ? y : ymin;
                ymax = ymax == null || y > ymax ? y : ymax;
            }
        });
        if (xmin != null) {
            return { bounds: [ymin - padding[0], xmin - padding[1], ymax + padding[0], xmax + padding[1]], origine: "tracciato" };
        }

        var valido = function (b) {
            return Array.isArray(b) && b.length === 4 && b.every(function (n) { return typeof n === "number" && isFinite(n); }) && b[2] > b[0] && b[3] > b[1];
        };
        var conPadding = function (b) {
            return [b[0] - padding[0], b[1] - padding[1], b[2] + padding[0], b[3] + padding[1]];
        };

        if (valido(ingombroImmagine)) {
            var visibile = valido(riquadro)
                ? [Math.max(ingombroImmagine[0], riquadro[0]), Math.max(ingombroImmagine[1], riquadro[1]),
                    Math.min(ingombroImmagine[2], riquadro[2]), Math.min(ingombroImmagine[3], riquadro[3])]
                : ingombroImmagine;
            if (valido(visibile)) {
                return { bounds: conPadding(visibile), origine: "immagine" };
            }
        }
        if (valido(riquadro)) {
            return { bounds: conPadding(riquadro), origine: "riquadro" };
        }
        return { bounds: [NaN, NaN, NaN, NaN], origine: "nessuna" };
    },

    /// I20-1130: "Seleziona tutte le foto" dal pannello, premuto con una foto del box selezionata.
    /// Mette nella selezione di InDesign le foto del box e, con loro, gli elementi che il plugin
    /// di agenzia dichiara connessi alle foto (Edro21: le ombre sy_ombra*), cosi' spostando le
    /// foto si spostano anche loro. La decisione e' di selezioneFoto; qui si risale al box e si
    /// imposta la selezione. Senza foto nel box non si seleziona niente, nemmeno le ombre da
    /// sole, e si logga l'errore. Torna true se ha selezionato.
    selezionaTutteLeFoto(elemento) {
        // risaliamo di parent fino a trovare la spread
        var box = elemento;
        while (box.parent != null && box.parent.constructorName != "Spread") {
            box = box.parent;
        }

        var scelta = selezioneFoto.daSelezionare(box.allPageItems, {
            nomeFotoPrimaria: pluginMiddleware.getCampo("nomeFotoPrimaria"),
            nomeFotoSecondaria: pluginMiddleware.getCampo("nomeFotoSecondaria"),
            elementiConnessi: pluginMiddleware.getElementiConnessiAlleFoto()
        });
        if (scelta.foto.length === 0) {
            console.error("Non sono riuscito a trovare immagini nel box");
            return false;
        }
        app.selection = scelta.foto.concat(scelta.connessi);
        return true;
    },
};

module.exports = SistemazioneFoto;
