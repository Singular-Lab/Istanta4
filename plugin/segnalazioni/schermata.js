/*
 * I20-1029, lotto 2: la schermata delle segnalazioni di impaginazione del documento.
 *
 * Un popup che legge i bollini del documento (Segnalazioni.leggiDocumento) e li mostra per pagina e
 * per box: la gravita' peggiore del box, ogni segnalazione con il suo codice e il suo testo,
 * "Vai al box", "Risolvi" per una segnalazione e "Risolvi tutte" per il box. Si apre dal pulsante
 * "Segnalazioni" in Menabo' -> Filtri e da sola a fine impaginazione, se il giro ne ha prodotte.
 *
 * Mostra tutte le segnalazioni del documento, non solo quelle dell'ultimo giro: quelle non
 * risolte dei giri prima restano nei bollini, e devono restare visibili.
 *
 * I20-1056, lotto 1: aperta a fine impaginazione mostra solo le pagine impaginate, e si apre solo
 * se li' ci sono bollini; rifare un box non la apre (impaginazioneSingoloIndd, apriSegnalazioni).
 * Dal pulsante mostra tutto il documento con il caricamento. Ne resta aperta una sola: una
 * richiesta nuova annulla quella in corso.
 *
 * Usa le globali di indexNew come gli altri moduli: $, Modali, Utility, app, docInLavorazione,
 * messaggioUtente, aggiornaBadgeSegnalazioniTracciato (lotto 3). Le funzioni che non toccano il
 * documento (perPagina, conta, coloreCss, testoRiepilogo, codiciAbbreviati, statoSegnalino) sono pure.
 *
 * I20-1116: oltre all'icona del menabo', il segnalino a segnalibro nella testata, in fondo alla riga
 * delle linguette e attaccato al bordo destro del pannello: stessi numeri e stesso colore,
 * aggiornato insieme all'icona, visibile da ogni sezione
 * del Plugin. Cliccandolo si apre la schermata di tutto il documento, come dal pulsante.
 *
 * I20-1116, lotto 2: la vista affiancata. Con il pannello largo almeno la soglia la schermata non
 * e' un popup ma una colonna fissa a destra, non modale: a sinistra il Plugin resta com'e', alla
 * larghezza minima, e si usa insieme alla colonna. Gli elementi fissi del Plugin che restano sempre
 * a schermo (testata, barre in fondo, messaggi) si confinano a sinistra; le finestre modali restano
 * a tutto pannello. adattaVista, chiamata da onresizeWindow, passa da popup a colonna e ritorno
 * quando il pannello cambia larghezza.
 *
 * I20-1121: soglia, misure, confinamento e guscio della colonna sono in vistaAffiancata.js, comuni
 * con il Report Integrita'; la soglia e' scesa a 924 px. Una colonna alla volta: con quella del
 * report aperta le segnalazioni si aprono come popup.
 *
 * I20-1126: le segnalazioni si possono disattivare per la lavorazione, dalla schermata ("Disattiva",
 * "Risolvi tutto e disattiva", "Annulla"), e riattivare da li'. Disattivate, l'impaginazione non
 * scrive bollini (finalizzaSegnalazioni di indexNew), la schermata non si apre da sola e il Report
 * Integrita' non avvisa; il segnalino e' grigio. La scelta sta nella voce della lavorazione, in
 * lavorazioni.json (Utility.voceLavorazione). Senza segnalazioni il segnalino e' verde.
 *
 * I20-1217: per il cliente che lo dichiara (segnalaFotoCambiate, Coop), quando ce ne sono, accanto a
 * "Tutte" c'e' la linguetta "Foto cambiate (N)", che mostra al posto delle segnalazioni i due casi che in Foto P/S danno il messaggio giallo: la foto del dato ha un nome
 * nuovo che nel box non c'e' (il sync ha cambiato la foto della ref), o il file nella cartella e' stato
 * sostituito con lo stesso nome e il collegamento non e' aggiornato. Si legge dal documento, dalla lista
 * della lavorazione e dalla cartella Links a ogni disegno, senza salvare niente: aggiornata la foto,
 * la riga sparisce. Ogni riga ha "Vai al box" e "Aggiorna", come il pulsante giallo di Foto P/S.
 * I20-1222: anche i box con il riquadro foto vuoto, che non hanno collegamenti.
 */

const Segnalazioni = require('./segnalazioni');
const etichettaSegnalazioni = require('./etichetta');
//I20-1056, lotto 2: le stesse regole del Report Integrita' per il dizionario del cliente e per la
//descrizione della referenza. Sono moduli puri: si caricano anche sotto Node.
const reportIntegritaAvvio = require('../reportIntegrita/avvio');
const reportConfrontoCsv = require('../reportIntegrita/csv');
//I20-1121: le regole della vista affiancata, comuni con il Report Integrita'.
const VistaAffiancata = require('../vistaAffiancata');
//I20-1123: riaprendo il popup dopo la scheda, il campo in cui si scriveva torna a riposo.
const CampiARiposo = require('../campiARiposo');
//I20-1261: la traccia SGN-17 sulla scelta delle segnalazioni disattivate, nel registro logs/.
const { Logger } = require('../logger');

//I colori della schermata, gli stessi del bollino: rosso gli errori, arancione i warning.
const COLORE_CSS = { error: "#c62828", warning: "#ef6c00", notifica: "#1565c0" };

//I20-1126: il segnalino senza segnalazioni e con le segnalazioni disattivate.
const COLORE_NESSUNA = "#2e7d32";
const COLORE_DISATTIVATE = "#9e9e9e";

//I20-1211: il viola delle segnalazioni che cadono in un filtro del cliente: il loro pallino nella
//schermata e il tondino accanto al segnalino. Nessun altro colore del Plugin e' viola.
const COLORE_FILTRI = "#7b1fa2";

const SchermataSegnalazioni = {

    ID_ELENCO: "elencoSegnalazioniImpaginazione",

    /// I20-1056, lotto 2: oltre quanti caratteri la descrizione si abbrevia. Circa due righe nel
    /// pannello: UXP non sa tagliare per righe, e il testo appena disegnato non si misura bene.
    LUNGHEZZA_DESCRIZIONE: 120,

    /// I20-1056, lotto 2: ogni quanto, con la scheda aperta dalla schermata, si riafferma il blocco
    /// e si controlla se il box e' stato rifatto. Lo stesso del Report Integrita'.
    INTERVALLO_VIGILANZA_SCHEDA: 600,

    /// La scheda aperta da "Vai al box", finche' la si chiude: { box, elenco, popup, record, idRec, timer }.
    _schedaAperta: null,

    /// I20-1056, lotto 3: l'icona del pulsante Segnalazioni del menabo'.
    ID_ICONA: "iconaSegnalazioniImpaginazione",

    /// I20-1116: il segnalino della testata, in fondo alla riga delle linguette, e il suo testo.
    ID_SEGNALINO: "segnalinoSegnalazioni",
    ID_TESTO_SEGNALINO: "testoSegnalinoSegnalazioni",

    /// I20-1211: il tondino viola a sinistra del segnalibro.
    ID_TONDINO_SEGNALINO: "tondinoSegnalazioni",
    COLORE_FILTRI: COLORE_FILTRI,

    /// I20-1126: il campo della voce della lavorazione (lavorazioni.json) che dice se le segnalazioni
    /// sono disattivate.
    CAMPO_DISATTIVATE: "segnalazioniDisattivate",

    /// I20-1126: l'ultima lettura del campo, per documento: finalizzaSegnalazioni lo chiede a ogni box,
    /// e il file delle lavorazioni non si rilegge ogni volta. { documento, cartella, valore }.
    /// I20-1261: vale solo per lo stesso documento nella stessa cartella della lavorazione, e solo se
    /// il file si e' letto davvero (vedi disattivate).
    _disattivateInMemoria: null,

    /// I20-1116, lotto 2: la colonna della vista affiancata (regole in vistaAffiancata.js, I20-1121).
    ID_COLONNA: "colonnaSegnalazioni",
    TITOLO: "Segnalazioni di impaginazione",

    /// I20-1217: la sezione "Foto cambiate" in cima alla schermata, e lo stato del collegamento
    /// InDesign che la fa nascere (lo stesso che in Foto P/S da' "la foto impaginata e' da ricollegare").
    ID_FOTO_CAMBIATE: "fotoCambiateSegnalazioni",
    /// I20-1217: la linguetta "Foto cambiate" accanto a "Tutte": la scelta sta nell'elenco come quella
    /// dei filtri (data 'filtro'), con un nome che nessun filtro del cliente puo' avere.
    VISTA_FOTO_CAMBIATE: "\u0000fotoCambiate",
    STATO_FOTO_CAMBIATA: "LINK_OUT_OF_DATE",

    /// I20-1056, lotto 3: l'ultimo controllo dei bollini del documento, pagina per pagina:
    /// { chiave, pagine: { nome: { segnalazioni, errori, gravita } } }. Solo i numeri: i dati della
    /// schermata si rileggono sempre.
    _ultimoControllo: null,

    /// Il colore di una gravita' sulla schermata.
    coloreCss(gravita) {
        return COLORE_CSS[gravita] || COLORE_CSS.notifica;
    },

    /// I20-1211: i filtri della schermata dichiarati dal cliente (pluginMiddleware.getFiltriSegnalazioni):
    /// [{ nome, condizioni: [{ codice, testoContiene }] }]. Nessuno se non si sanno leggere: la
    /// schermata resta com'era.
    filtriDelCliente() {
        try {
            if (typeof pluginMiddleware !== "undefined" && pluginMiddleware != null && typeof pluginMiddleware.getFiltriSegnalazioni === "function") {
                const filtri = pluginMiddleware.getFiltriSegnalazioni();
                return Array.isArray(filtri) ? filtri : [];
            }
        }
        catch (e) {
            console.error("Code SGN-08 Filtri delle segnalazioni non letti:", e);
        }
        return [];
    },

    /// I20-1211: se una segnalazione cade in un filtro: ha il codice di una sua condizione e, se la
    /// condizione lo chiede, il testo lo contiene, senza distinguere maiuscole (CSF-013 solo quando
    /// nomina una foto). Una segnalazione senza codice non cade in nessun filtro.
    voceNelFiltro(voce, filtro) {
        if (voce == null || !voce.c || filtro == null || !Array.isArray(filtro.condizioni)) {
            return false;
        }
        const codice = String(voce.c).toUpperCase();
        const testo = String(voce.t || "").toLowerCase();
        return filtro.condizioni.some(condizione => condizione != null
            && String(condizione.codice || "").toUpperCase() === codice
            && (!condizione.testoContiene || testo.indexOf(String(condizione.testoContiene).toLowerCase()) >= 0));
    },

    /// I20-1264: se una segnalazione e' fra quelle che il cliente non vuole nel bollino: soddisfa una
    /// delle condizioni, come nei filtri, e non e' un errore. Gli errori si vedono sempre.
    voceEsclusa(voce, condizioni) {
        if (voce == null || voce.g === "error" || !Array.isArray(condizioni) || condizioni.length === 0) {
            return false;
        }
        return SchermataSegnalazioni.voceNelFiltro(voce, { condizioni: condizioni });
    },

    /// I20-1211: se una segnalazione cade in almeno uno dei filtri: e' una di quelle viola.
    voceDeiFiltri(voce, filtri) {
        return (Array.isArray(filtri) ? filtri : []).some(filtro => SchermataSegnalazioni.voceNelFiltro(voce, filtro));
    },

    /// I20-1211: le letture viste col filtro scelto: per contarle, ciascuna con le sole segnalazioni
    /// del filtro, senza i box che ne restano senza. Senza filtro le letture come sono.
    letturePerFiltro(lette, filtro) {
        const elenco = Array.isArray(lette) ? lette : [];
        if (filtro == null) {
            return elenco;
        }
        return elenco
            .map(lettura => Object.assign({}, lettura, { voci: (Array.isArray(lettura.voci) ? lettura.voci : []).filter(voce => SchermataSegnalazioni.voceNelFiltro(voce, filtro)) }))
            .filter(lettura => lettura.voci.length > 0);
    },

    /// Le letture di Segnalazioni.leggiDocumento raggruppate per pagina, nell'ordine in cui
    /// arrivano: [{ pagina, box: [lettura, ...] }, ...].
    perPagina(lette) {
        const pagine = [];
        (Array.isArray(lette) ? lette : []).forEach(lettura => {
            let pagina = pagine.find(p => p.pagina === lettura.pagina);
            if (pagina == null) {
                pagina = { pagina: lettura.pagina, box: [] };
                pagine.push(pagina);
            }
            pagina.box.push(lettura);
        });
        return pagine;
    },

    /// Lotto 3: il suggerimento del badge di pagina del tracciato, da una voce di
    /// Segnalazioni.riepilogoPerRecord: "2 segnalazioni di impaginazione (1 errore)". Vuoto se
    /// la referenza non ha segnalazioni.
    testoRiepilogo(riepilogo) {
        if (riepilogo == null || !(riepilogo.segnalazioni > 0)) {
            return "";
        }
        let testo = riepilogo.segnalazioni + (riepilogo.segnalazioni === 1 ? " segnalazione" : " segnalazioni") + " di impaginazione";
        if (riepilogo.errori > 0) {
            testo += " (" + riepilogo.errori + (riepilogo.errori === 1 ? " errore" : " errori") + ")";
        }
        return testo;
    },

    /// I20-1044: i codici di un gruppo da mostrare: i primi due e poi i puntini, "6771109,
    /// 5062150, …". Un gruppo puo' avere decine di articoli, e la riga diventava lunghissima.
    codiciAbbreviati(codiceGruppo, quanti = 2) {
        const codici = String(codiceGruppo == null ? "" : codiceGruppo).split(",").map(c => c.trim()).filter(c => c !== "");
        if (codici.length <= quanti) {
            return codici.join(", ");
        }
        return codici.slice(0, quanti).join(", ") + ", …";
    },

    /// Quanti box e quante segnalazioni.
    conta(lette) {
        const elenco = Array.isArray(lette) ? lette : [];
        return {
            box: elenco.length,
            segnalazioni: elenco.reduce((totale, lettura) => totale + (Array.isArray(lettura.voci) ? lettura.voci.length : 0), 0)
        };
    },

    /// Il documento su cui si lavora: quello della lavorazione, o quello attivo.
    _documento() {
        try {
            if (typeof docInLavorazione !== "undefined" && docInLavorazione != null) {
                return docInLavorazione;
            }
            return app.activeDocument;
        }
        catch (e) {
            return null;
        }
    },

    /// I20-1056: il turno dell'ultima richiesta di apertura. Una richiesta che, finita la lettura,
    /// non e' piu' l'ultima, non apre niente: con i click ripetuti si aprivano popup uno sopra
    /// l'altro (dieci, nella prova dell'operatore).
    _turno: 0,

    /// Apre il popup con le segnalazioni.
    /// opzioni.pagine: solo quelle pagine (nomi), altrimenti tutto il documento.
    /// opzioni.soloSeCiSono: se non c'e' nessun bollino non si apre niente.
    /// opzioni.aFineImpaginazione: il caricamento lo mostra gia' l'impaginazione, e chi chiama lo
    /// chiude subito dopo: la lettura si fa qui e ora, senza attese. Dal pulsante invece si mostra
    /// il caricamento e lo si lascia disegnare prima di leggere.
    /// opzioni.lette (I20-1056, lotto 5): una lettura appena fatta da chi chiama, con le stesse
    /// pagine; la schermata la usa invece di rileggere, e non serve il caricamento. La usa il
    /// Report Integrita', che ha appena controllato il documento per decidere se avvisare.
    /// Restituisce true se la schermata si e' aperta.
    async apri(opzioni = {}) {
        const turno = ++SchermataSegnalazioni._turno;
        const pagine = Array.isArray(opzioni.pagine) ? opzioni.pagine : null;
        const giaLette = Array.isArray(opzioni.lette) ? opzioni.lette : null;
        const conCaricamento = !opzioni.aFineImpaginazione && giaLette == null;

        if (conCaricamento) {
            SchermataSegnalazioni._caricamento(true);
        }
        try {
            if (conCaricamento) {
                //UXP non ridisegna mentre si legge il documento: si lascia comparire il caricamento.
                await new Promise(fatto => setTimeout(fatto, 100));
                if (turno !== SchermataSegnalazioni._turno) {
                    return false;
                }
            }

            const lette = giaLette != null ? giaLette : SchermataSegnalazioni._leggi(pagine);
            if (turno !== SchermataSegnalazioni._turno) {
                return false;
            }
            if (opzioni.soloSeCiSono && lette.length === 0) {
                return false;
            }

            SchermataSegnalazioni.chiudiAperta();
            const elenco = $('<div></div>').attr('id', SchermataSegnalazioni.ID_ELENCO)
                .css({ width: '100%', color: 'black', fontSize: '12px' });
            elenco.data('pagine', pagine);
            //I20-1234: il documento di cui la schermata parla, per ricordarla se l'operatore ne porta
            //davanti un altro.
            elenco.data('documento', SchermataSegnalazioni._identitaDocumento());
            //I20-1056, lotto 2: il conteggio sta accanto al titolo, cosi' non scorre via.
            const conteggio = $('<span></span>').css({ fontSize: '12px', fontWeight: 'normal', color: '#555' });
            elenco.data('conteggio', conteggio);
            SchermataSegnalazioni._disegna(elenco, lette, pagine);
            //I20-1116, lotto 2: a pannello largo una colonna a destra invece del popup.
            if (SchermataSegnalazioni.formaSchermata() === "colonna") {
                SchermataSegnalazioni._apriColonna(elenco);
                return true;
            }
            //Il popup aspetta finche' non lo si chiude: non si aspetta qui.
            Modali.popup(SchermataSegnalazioni.TITOLO, elenco, "xl", SchermataSegnalazioni.allaChiusura, null, conteggio);
            return true;
        }
        finally {
            if (conCaricamento && turno === SchermataSegnalazioni._turno) {
                SchermataSegnalazioni._caricamento(false);
            }
        }
    },

    /// I20-1056: toglie la schermata gia' aperta, se c'e'. Chiamata prima di aprirne un'altra.
    chiudiAperta() {
        try {
            $("#" + SchermataSegnalazioni.ID_ELENCO).closest("#popup").remove();
        }
        catch (e) {
            //niente da chiudere
        }
        //I20-1116, lotto 2: o la colonna della vista affiancata.
        SchermataSegnalazioni.chiudiColonna(false);
    },

    /// I20-1234: le schermate lasciate aperte su un documento quando l'operatore ne ha portato davanti
    /// un altro, per documento: { pagine }. Tornando su quel documento si riaprono.
    _lasciatePerDocumento: {},

    /// I20-1234: il documento attivo come lo riconosce il ciclo degli eventi (percorso, o nome per un
    /// documento mai salvato: InddEvents.identitaDocumento), lo stesso con cui il Report Integrita'
    /// sa di che documento e'. Sotto Node, o prima del primo giro, la chiave dell'id del documento.
    _identitaDocumento() {
        try {
            if (typeof indesignEvents !== "undefined" && indesignEvents != null
                && indesignEvents.lastActiveDocument != null && String(indesignEvents.lastActiveDocument) !== "") {
                return String(indesignEvents.lastActiveDocument);
            }
        }
        catch (e) {
            //si ripiega sull'id
        }
        const chiave = Segnalazioni._chiaveDocumento(SchermataSegnalazioni._documento());
        return typeof chiave === "string" ? chiave : null;
    },

    /// I20-1234: l'operatore porta davanti un altro documento, o li chiude tutti. La schermata aperta,
    /// popup o colonna, parla del documento di prima: si chiude, senza ricolorare i badge del tracciato
    /// (sono del documento che arriva), e si ricorda per il suo documento con le sue pagine. La scheda
    /// in vista controllata non si tocca: con lei aperta gli eventi sono fermi e qui non si arriva.
    /// Restituisce true se c'era una schermata da lasciare.
    lasciaAlDocumento() {
        if (SchermataSegnalazioni._schedaAperta != null) {
            return false;
        }
        let elenco = null;
        try {
            elenco = $("#" + SchermataSegnalazioni.ID_ELENCO);
        }
        catch (e) {
            return false;
        }
        if (elenco == null || !(elenco.length > 0)) {
            return false;
        }
        const documento = elenco.data('documento');
        const pagine = elenco.data('pagine');
        SchermataSegnalazioni.chiudiAperta();
        if (documento != null && String(documento) !== "") {
            SchermataSegnalazioni._lasciatePerDocumento[String(documento)] = { pagine: Array.isArray(pagine) ? pagine.slice() : null };
        }
        return true;
    },

    /// I20-1234: il documento attivo e' pronto. Se ci si era lasciata aperta la schermata, si riapre
    /// rileggendo i bollini, con le stesse pagine e nella forma che vale adesso per il pannello.
    /// Una schermata chiusa dall'operatore non e' fra quelle lasciate, e non torna.
    /// La lettura dei bollini fatta all'avvio del documento, appena prima, si usa invece di rileggere:
    /// senza caricamento e senza attesa, come quando la apre il Report Integrita'.
    riprendiDelDocumento() {
        const documento = SchermataSegnalazioni._identitaDocumento();
        if (documento == null) {
            return Promise.resolve(false);
        }
        const lasciata = SchermataSegnalazioni._lasciatePerDocumento[documento];
        if (lasciata == null) {
            return Promise.resolve(false);
        }
        delete SchermataSegnalazioni._lasciatePerDocumento[documento];
        const opzioni = Array.isArray(lasciata.pagine) ? { pagine: lasciata.pagine } : {};
        const lette = SchermataSegnalazioni.letturaRecente(opzioni.pagine || null);
        if (lette != null) {
            opzioni.lette = lette;
        }
        return SchermataSegnalazioni.apri(opzioni);
    },

    /// I20-1234: l'ultima lettura di tutto il documento (letturaControllata): { documento, lette, quando }.
    _ultimaLettura: null,

    /// I20-1234: per quanto l'ultima lettura si puo' riusare. Copre l'avvio del documento e la riapertura
    /// che lo segue; dopo, qualcosa nei bollini puo' essere cambiato.
    RIUSO_LETTURA_MS: 10000,

    /// I20-1234: l'ultima lettura di tutto il documento, se e' del documento attivo e di meno di
    /// RIUSO_LETTURA_MS fa; con le pagine, solo le letture di quelle pagine. Null se non si puo' riusare.
    letturaRecente(pagine = null, ora = Date.now()) {
        const ultima = SchermataSegnalazioni._ultimaLettura;
        const documento = SchermataSegnalazioni._identitaDocumento();
        if (ultima == null || documento == null || ultima.documento !== documento || !Array.isArray(ultima.lette)) {
            return null;
        }
        const eta = ora - ultima.quando;
        if (!(eta >= 0 && eta < SchermataSegnalazioni.RIUSO_LETTURA_MS)) {
            return null;
        }
        if (!Array.isArray(pagine)) {
            return ultima.lette.slice();
        }
        const nomi = pagine.map(nome => String(nome));
        return ultima.lette.filter(lettura => lettura != null && nomi.indexOf(String(lettura.pagina)) >= 0);
    },

    /// I20-1116, lotto 2: popup o colonna. I20-1121: la soglia e' quella di vistaAffiancata.js, e con
    /// un'altra colonna aperta (il Report Integrita') le segnalazioni restano popup: una colonna alla volta.
    formaSchermata() {
        if (VistaAffiancata.altraColonnaAperta(SchermataSegnalazioni.ID_COLONNA)) {
            return "popup";
        }
        return VistaAffiancata.forma(VistaAffiancata.larghezzaPannello());
    },

    /// I20-1116, lotto 2: la schermata come colonna fissa a destra, non modale: titolo, conteggio,
    /// X e l'elenco che scorre. Sta sotto le finestre modali (popup 9000, conferme), che possono
    /// coprirla finche' sono aperte, e sopra il resto del pannello.
    _apriColonna(elenco) {
        //I20-1121: il guscio della colonna e il confinamento a sinistra sono in vistaAffiancata.js.
        const guscio = VistaAffiancata.creaColonna({
            id: SchermataSegnalazioni.ID_COLONNA,
            titolo: SchermataSegnalazioni.TITOLO,
            accantoAlTitolo: elenco.data('conteggio'),
            alChiudi: () => SchermataSegnalazioni.chiudiColonna(true)
        });
        guscio.corpo.append(elenco);
        SchermataSegnalazioni.allineaSegnalino();
    },

    /// I20-1116, lotto 2: chiude la colonna e rimette il Plugin a tutta larghezza. conAvviso: come
    /// la X del popup, i badge del tracciato si ricolorano.
    chiudiColonna(conAvviso = true) {
        const colonna = $("#" + SchermataSegnalazioni.ID_COLONNA);
        if (!(colonna.length > 0)) {
            return false;
        }
        //I20-1121: il Plugin torna a tutta larghezza solo se non resta un'altra colonna aperta.
        VistaAffiancata.togliColonna(SchermataSegnalazioni.ID_COLONNA);
        SchermataSegnalazioni.allineaSegnalino();
        if (conAvviso) {
            SchermataSegnalazioni.allaChiusura();
        }
        return true;
    },

    /// I20-1116, lotto 2: il pannello ha cambiato larghezza (onresizeWindow). Sotto la soglia la
    /// colonna torna popup; sopra, il popup aperto diventa colonna. L'elenco si sposta com'e', con
    /// le sue pagine e il suo conteggio. Con la scheda aperta da "Vai al box" in vista controllata
    /// il popup e' staccato dalla pagina, e non si tocca: si riattacca alla chiusura della scheda.
    adattaVista() {
        //Il segnalino segue il bordo del pannello, anche quando la forma non cambia.
        SchermataSegnalazioni.allineaSegnalino();
        try {
            const forma = SchermataSegnalazioni.formaSchermata();
            const colonna = $("#" + SchermataSegnalazioni.ID_COLONNA);
            if (colonna.length > 0) {
                if (forma === "colonna") {
                    return;
                }
                const elenco = colonna.find("#" + SchermataSegnalazioni.ID_ELENCO).detach();
                SchermataSegnalazioni.chiudiColonna(false);
                Modali.popup(SchermataSegnalazioni.TITOLO, elenco, "xl", SchermataSegnalazioni.allaChiusura, null, elenco.data('conteggio'));
                return;
            }
            if (forma !== "colonna" || SchermataSegnalazioni._schedaAperta != null) {
                return;
            }
            const elenco = $("#" + SchermataSegnalazioni.ID_ELENCO);
            const popup = elenco.closest("#popup");
            if (elenco.length === 0 || popup.length === 0) {
                return;
            }
            elenco.detach();
            popup.remove();
            SchermataSegnalazioni._apriColonna(elenco);
        }
        catch (e) {
            console.error("Code SGN-06 Vista delle segnalazioni non adattata al pannello:", e);
        }
    },

    /// I20-1116, lotto 2: la colonna si rilegge quando il documento e' stato ricontrollato da fuori
    /// (una risoluzione dalla scheda ref, un Reimpagina, un documento appena aperto).
    _rileggiColonna() {
        const elenco = $("#" + SchermataSegnalazioni.ID_COLONNA).find("#" + SchermataSegnalazioni.ID_ELENCO);
        if (elenco.length > 0) {
            SchermataSegnalazioni.riempi(elenco);
        }
    },

    _caricamento(mostra) {
        try {
            if (mostra && typeof showLoading === "function") {
                showLoading("Lettura delle segnalazioni...");
            }
            else if (!mostra && typeof hideLoading === "function") {
                hideLoading();
            }
        }
        catch (e) {
            //il caricamento non deve fermare la schermata
        }
    },

    /// Lotto 3: chiusa la schermata, i badge di pagina del tracciato si ricolorano: dopo un
    /// "Risolvi" il colore di prima non e' piu' vero. aggiornaBadgeSegnalazioniTracciato e' di
    /// indexNew; sotto Node non c'e', e non succede niente.
    allaChiusura() {
        if (typeof aggiornaBadgeSegnalazioniTracciato === "function") {
            aggiornaBadgeSegnalazioniTracciato();
        }
    },

    /// I20-1056: le pagine impaginate da un giro, dal risultato del server: i nomi in testo, una
    /// volta sola, dall'indice da cui il giro e' ripartito (PoP).
    pagineDelRisultato(risultato, daIndice = 0) {
        const nomi = [];
        const elencoRisultati = risultato != null && Array.isArray(risultato.result) ? risultato.result : [];
        for (let i = Math.max(0, daIndice || 0); i < elencoRisultati.length; i++) {
            const voce = elencoRisultati[i];
            if (voce == null || voce.pag == null || String(voce.pag) === "") {
                continue;
            }
            const nome = String(voce.pag);
            if (nomi.indexOf(nome) < 0) {
                nomi.push(nome);
            }
        }
        return nomi;
    },

    /// A fine impaginazione: la schermata si apre solo se le pagine impaginate hanno bollini - quelli
    /// nati ora e quelli rimasti dai giri prima - e mostra solo quelle pagine, dalla prima in ordine
    /// di pagina. Senza pagine non si apre. Il report del giro resta il parametro di prima: le sue
    /// segnalazioni sono gia' nei bollini.
    apriSeCiSono(reportImpaginazioneObj, pagine = null) {
        //I20-1261: a fine impaginazione, che cosa vale e da dove (memoria o file).
        const inMemoria = SchermataSegnalazioni._disattivateInMemoria;
        SchermataSegnalazioni._traccia("fine impaginazione", {
            documento: (SchermataSegnalazioni._documento() || {}).name || null,
            inMemoria: inMemoria != null ? inMemoria.documento + " = " + inMemoria.valore : "niente",
            disattivate: SchermataSegnalazioni.disattivate()
        });
        //I20-1126: con le segnalazioni disattivate la schermata non si apre da sola.
        if (SchermataSegnalazioni.disattivate()) {
            return Promise.resolve(false);
        }
        const nomi = Array.isArray(pagine) ? pagine.filter(nome => nome != null && String(nome) !== "") : [];
        if (nomi.length === 0) {
            return Promise.resolve(false);
        }
        return SchermataSegnalazioni.apri({ pagine: nomi, soloSeCiSono: true, aFineImpaginazione: true });
    },

    /// Le letture dei bollini: delle sole pagine indicate, o di tutto il documento.
    /// I20-1056, lotto 3: ogni lettura e' un controllo, e aggiorna l'icona del menabo'.
    _leggi(pagine) {
        const lette = SchermataSegnalazioni.letturaControllata(pagine);
        return lette != null ? lette : [];
    },

    /// I20-1056, lotto 5: come _leggi, ma se la lettura non riesce torna null invece di una lista
    /// vuota. Il Report Integrita' deve poter distinguere "nessuna segnalazione" da "non ho letto":
    /// nel secondo caso non puo' dire all'operatore che il documento e' pulito.
    letturaControllata(pagine) {
        try {
            const documento = SchermataSegnalazioni._documento();
            const lette = Array.isArray(pagine) ? Segnalazioni.leggiPagine(documento, pagine) : Segnalazioni.leggiDocumento(documento);
            //I20-1204: le CSF-30 degli elementi gia' sistemati dall'operatore si tolgono prima di contarle,
            //e le letture si rifanno al posto di quelle di prima.
            if (SchermataSegnalazioni.ricontrollaElementiDaPosizionare(lette)) {
                lette.splice(0, lette.length, ...(Array.isArray(pagine) ? Segnalazioni.leggiPagine(documento, pagine) : Segnalazioni.leggiDocumento(documento)));
            }
            SchermataSegnalazioni.registraControllo(Segnalazioni._chiaveDocumento(documento), lette, pagine);
            SchermataSegnalazioni.aggiornaIcona();
            //I20-1234: la lettura di tutto il documento si tiene, per chi la chiede subito dopo (letturaRecente).
            SchermataSegnalazioni._ultimaLettura = Array.isArray(pagine) ? SchermataSegnalazioni._ultimaLettura
                : { documento: SchermataSegnalazioni._identitaDocumento(), lette: lette.slice(), quando: Date.now() };
            return lette;
        }
        catch (e) {
            console.error("Code SGN-01 Segnalazioni non lette dal documento:", e);
            return null;
        }
    },

    /// I20-1204: nelle letture, i box con una CSF-30 (elemento da posizionare a mano) si ricontrollano
    /// con CssFramework.ricontrollaElementiDaPosizionare: se l'operatore ha gia' sistemato
    /// l'elemento, la voce si toglie dal bollino. Un box selezionato e rigruppato resta selezionato,
    /// come dopo "Risolvi". True se c'era da ricontrollare: le letture vanno rifatte.
    ricontrollaElementiDaPosizionare(lette) {
        if (!Array.isArray(lette) || typeof CssFramework === "undefined" || CssFramework == null ||
            typeof CssFramework.ricontrollaElementiDaPosizionare !== "function" || typeof CssFramework.etichettaDaPosizionare !== "function") {
            return false;
        }
        let ricontrollati = false;
        lette.forEach(lettura => {
            if (lettura == null || !Array.isArray(lettura.voci) || !lettura.voci.some(voce => CssFramework.etichettaDaPosizionare(voce) != null)) {
                return;
            }
            const eraSelezionato = SchermataSegnalazioni.eSelezionato(lettura.box);
            const dopo = CssFramework.ricontrollaElementiDaPosizionare(lettura.box);
            SchermataSegnalazioni.seguiBoxRigruppato(lettura.box, dopo, eraSelezionato);
            ricontrollati = true;
        });
        return ricontrollati;
    },

    /// I20-1056, lotto 3: un controllo senza schermata, per la sola icona: le pagine indicate
    /// (dopo un Reimpagina, quella del box) o tutto il documento (alla sua apertura).
    controllaPagine(pagine) {
        if (!Array.isArray(pagine) || pagine.length === 0) {
            return;
        }
        //Segnalazioni L2: durante un'operazione su piu' box le pagine si raccolgono e si leggono alla fine.
        const rinvio = SchermataSegnalazioni._rinvioAttivo();
        if (rinvio != null) {
            SchermataSegnalazioni._aggiungiPagine(rinvio.pagine, pagine);
            return;
        }
        SchermataSegnalazioni._leggi(pagine);
        SchermataSegnalazioni._rileggiColonna();
    },

    controllaDocumento() {
        const rinvio = SchermataSegnalazioni._rinvioAttivo();
        if (rinvio != null) {
            rinvio.documento = true;
            return;
        }
        SchermataSegnalazioni._leggi(null);
        SchermataSegnalazioni._rileggiColonna();
    },

    /// Segnalazioni L2: dopo un'operazione del Plugin fuori dall'impaginazione del singolo box (azioni
    /// sul box, Raggruppa/Sgruppa, Elimina, fix referenza, ricalco...) la schermata, se aperta, e l'icona
    /// del menabo' si rileggono: una sola lettura per le pagine toccate, senza doppioni, e il popup si
    /// ridisegna se mostra box che non ci sono piu'. Non lancia: l'operazione e' fatta, al peggio l'icona
    /// si riallinea alla prossima lettura.
    aggiornaDopoOperazione(pagine) {
        try {
            const nomi = SchermataSegnalazioni._aggiungiPagine([], pagine);
            if (nomi.length > 0) {
                SchermataSegnalazioni.controllaPagine(nomi);
            }
            //Il popup non e' la colonna: si rilegge se mostra box che non ci sono piu' (rifatti o tolti).
            SchermataSegnalazioni.ricontrollaBoxSpariti();
        }
        catch (e) {
            console.error("Code SGN-23 Segnalazioni non rilette dopo l'operazione sui box:", e);
        }
    },

    /// Segnalazioni L2: aggiunge a elenco i nomi delle pagine, senza vuoti ne' doppioni. Restituisce elenco.
    _aggiungiPagine(elenco, pagine) {
        (Array.isArray(pagine) ? pagine : []).forEach(pagina => {
            const nome = pagina != null ? String(pagina).trim() : "";
            if (nome !== "" && elenco.indexOf(nome) < 0) {
                elenco.push(nome);
            }
        });
        return elenco;
    },

    /// Segnalazioni L2: il rinvio delle letture durante un'operazione su piu' box (conLettureRinviate):
    /// { livello, pagine, documento, spariti, scade }. Null fuori da un rinvio.
    _rinvio: null,

    /// Segnalazioni L2: oltre questo tempo un rinvio non si tiene piu': un'operazione rimasta appesa non
    /// deve fermare per sempre le letture delle segnalazioni.
    DURATA_MASSIMA_RINVIO_MS: 120000,

    /// Segnalazioni L2: il rinvio in corso, o null. Un rinvio scaduto si chiude qui: le letture raccolte
    /// si fanno subito, e da li' in poi si legge come sempre.
    _rinvioAttivo(ora = Date.now()) {
        const rinvio = SchermataSegnalazioni._rinvio;
        if (rinvio == null) {
            return null;
        }
        if (!(rinvio.livello > 0) || ora > rinvio.scade) {
            SchermataSegnalazioni._rinvio = null;
            if (rinvio.livello > 0) {
                console.warn("Code SGN-24 Rinvio delle letture delle segnalazioni scaduto: si legge subito");
            }
            SchermataSegnalazioni._eseguiLettureRinviate(rinvio);
            return null;
        }
        return rinvio;
    },

    /// Segnalazioni L2: esegue operazione (anche asincrona) tenendo ferme le letture delle segnalazioni:
    /// le pagine che i box rifatti o tolti chiedono di rileggere si raccolgono, e alla fine si leggono
    /// una volta sola. Le chiamate si possono annidare: si legge quando si chiude la piu' esterna, anche
    /// se l'operazione lancia. Restituisce cio' che restituisce operazione.
    async conLettureRinviate(operazione) {
        let rinvio = SchermataSegnalazioni._rinvioAttivo();
        if (rinvio == null) {
            rinvio = { livello: 0, pagine: [], documento: false, spariti: false, scade: Date.now() + SchermataSegnalazioni.DURATA_MASSIMA_RINVIO_MS };
            SchermataSegnalazioni._rinvio = rinvio;
        }
        rinvio.livello++;
        try {
            return await operazione();
        }
        finally {
            //Un rinvio scaduto nel frattempo ha gia' fatto le sue letture.
            if (SchermataSegnalazioni._rinvio === rinvio) {
                rinvio.livello = Math.max(0, rinvio.livello - 1);
                if (rinvio.livello === 0) {
                    SchermataSegnalazioni._rinvio = null;
                    SchermataSegnalazioni._eseguiLettureRinviate(rinvio);
                }
            }
        }
    },

    /// Segnalazioni L2: le letture raccolte da un rinvio: tutto il documento o le sue pagine, una volta,
    /// e i box spariti dal popup. Non lancia.
    _eseguiLettureRinviate(rinvio) {
        try {
            if (rinvio.documento) {
                SchermataSegnalazioni.controllaDocumento();
            }
            else if (rinvio.pagine.length > 0) {
                SchermataSegnalazioni.controllaPagine(rinvio.pagine.slice());
            }
        }
        catch (e) {
            console.error("Code SGN-25 Segnalazioni rinviate non rilette:", e);
        }
        if (rinvio.spariti) {
            SchermataSegnalazioni.ricontrollaBoxSpariti();
        }
    },

    /// IST-629: le pagine dei box che la schermata mostra e che non ci sono piu' nel documento (svuotati,
    /// eliminati in InDesign), senza doppioni. Un box che InDesign non sa piu' dire valido conta come
    /// sparito, e cosi' quello il cui riferimento ora ha un altro id: il riferimento e' per posizione nella
    /// pagina, e tolto il box passa al gruppo dopo, che e' valido. Vuoto se sono tutti al loro posto.
    pagineDeiBoxSpariti(lette) {
        const pagine = [];
        (Array.isArray(lette) ? lette : []).forEach(lettura => {
            if (lettura == null) {
                return;
            }
            let valido = false;
            try {
                valido = lettura.box != null && lettura.box.isValid === true
                    && (lettura.idBox == null || lettura.box.id === lettura.idBox);
            }
            catch (e) {
                valido = false;
            }
            const pagina = lettura.pagina != null ? String(lettura.pagina) : "";
            if (!valido && pagina !== "" && pagine.indexOf(pagina) < 0) {
                pagine.push(pagina);
            }
        });
        return pagine;
    },

    /// IST-629: con la schermata aperta, popup o colonna, se uno dei box che mostra e' uscito dal
    /// documento si rileggono le pagine di quei box (per l'icona del menabo') e si ridisegna l'elenco,
    /// che non deve piu' mostrare le sue segnalazioni. La chiama il ciclo degli eventi ogni secondo:
    /// chiede a InDesign solo se i box mostrati esistono ancora, e rilegge solo se ne manca qualcuno.
    /// Una schermata di un altro documento non si tocca (la lascia lasciaAlDocumento). True se ha riletto.
    ricontrollaBoxSpariti() {
        try {
            //Segnalazioni L2: durante un'operazione su piu' box si ricontrolla alla fine, una volta.
            const rinvio = SchermataSegnalazioni._rinvioAttivo();
            if (rinvio != null) {
                rinvio.spariti = true;
                return false;
            }
            const elenco = $("#" + SchermataSegnalazioni.ID_ELENCO);
            if (elenco == null || !(elenco.length > 0)) {
                return false;
            }
            const documento = elenco.data('documento');
            if (documento != null && String(documento) !== "" && documento !== SchermataSegnalazioni._identitaDocumento()) {
                return false;
            }
            const pagine = SchermataSegnalazioni.pagineDeiBoxSpariti(elenco.data('lette'));
            if (pagine.length === 0) {
                return false;
            }
            SchermataSegnalazioni._leggi(pagine);
            SchermataSegnalazioni.riempi(elenco);
            return true;
        }
        catch (e) {
            console.error("Code SGN-21 Segnalazioni dei box usciti dal documento non rilette:", e);
            return false;
        }
    },

    /// I20-1056, lotto 3: registra una lettura nell'ultimo controllo. Una lettura di tutto il
    /// documento (pagine null) sostituisce tutto; una di alcune pagine aggiorna solo quelle, anche a
    /// zero se li' non c'e' piu' niente. Un altro documento riparte da capo.
    registraControllo(chiaveDocumento, lette, pagine = null) {
        let controllo = SchermataSegnalazioni._ultimoControllo;
        if (controllo == null || controllo.chiave !== chiaveDocumento || !Array.isArray(pagine)) {
            controllo = { chiave: chiaveDocumento, pagine: {} };
        }
        //I20-1211: per ogni pagina anche quante segnalazioni cadono nei filtri del cliente.
        const filtri = SchermataSegnalazioni.filtriDelCliente();
        if (Array.isArray(pagine)) {
            pagine.forEach(nome => { controllo.pagine[String(nome)] = { segnalazioni: 0, errori: 0, gravita: null, deiFiltri: 0 }; });
        }
        (Array.isArray(lette) ? lette : []).forEach(lettura => {
            const nome = String(lettura.pagina);
            const pagina = controllo.pagine[nome] || (controllo.pagine[nome] = { segnalazioni: 0, errori: 0, gravita: null, deiFiltri: 0 });
            const voci = Array.isArray(lettura.voci) ? lettura.voci : [];
            pagina.segnalazioni += voci.length;
            pagina.errori += voci.filter(voce => etichettaSegnalazioni.gravita(voce.g) === "error").length;
            pagina.deiFiltri += voci.filter(voce => SchermataSegnalazioni.voceDeiFiltri(voce, filtri)).length;
            pagina.gravita = etichettaSegnalazioni.gravitaPeggiore((pagina.gravita != null ? [{ g: pagina.gravita }] : []).concat(voci));
        });
        SchermataSegnalazioni._ultimoControllo = controllo;
        return controllo;
    },

    /// I20-1056, lotto 3: quante segnalazioni irrisolte all'ultimo controllo del documento, quanti
    /// errori e la gravita' peggiore. Zero se il controllo e' di un altro documento.
    riepilogoControllo(chiaveDocumento) {
        //I20-1126: controllato dice se i numeri vengono da un controllo di questo documento: senza,
        //lo zero non vuol dire "nessuna segnalazione", e il segnalino verde mentirebbe.
        const riepilogo = { segnalazioni: 0, errori: 0, gravita: null, controllato: false };
        const controllo = SchermataSegnalazioni._ultimoControllo;
        if (controllo == null || chiaveDocumento == null || controllo.chiave !== chiaveDocumento) {
            return riepilogo;
        }
        riepilogo.controllato = true;
        Object.keys(controllo.pagine).forEach(nome => {
            const pagina = controllo.pagine[nome];
            riepilogo.segnalazioni += pagina.segnalazioni;
            riepilogo.errori += pagina.errori;
            if (pagina.gravita != null) {
                riepilogo.gravita = etichettaSegnalazioni.gravitaPeggiore([{ g: pagina.gravita }].concat(riepilogo.gravita != null ? [{ g: riepilogo.gravita }] : []));
            }
        });
        return riepilogo;
    },

    /// I20-1211: quante segnalazioni dell'ultimo controllo del documento cadono nei filtri del
    /// cliente. Zero se il controllo e' di un altro documento.
    segnalazioniDeiFiltri(chiaveDocumento) {
        const controllo = SchermataSegnalazioni._ultimoControllo;
        if (controllo == null || chiaveDocumento == null || controllo.chiave !== chiaveDocumento) {
            return 0;
        }
        return Object.keys(controllo.pagine).reduce((totale, nome) => totale + (controllo.pagine[nome].deiFiltri || 0), 0);
    },

    /// I20-1211: il tondino viola accanto al segnalino: { visibile, suggerimento }. Si vede solo con
    /// il segnalino, segnalazioni attive e almeno una segnalazione che cade nei filtri del cliente.
    statoTondino(deiFiltri, statoSegnalino, disattivate = false, filtri = []) {
        if (statoSegnalino == null || !statoSegnalino.visibile || disattivate === true || !(deiFiltri > 0)) {
            return { visibile: false, suggerimento: "" };
        }
        const nomi = (Array.isArray(filtri) ? filtri : []).map(filtro => filtro.nome).filter(nome => nome);
        return {
            visibile: true,
            suggerimento: deiFiltri + (deiFiltri === 1 ? " segnalazione" : " segnalazioni") + (nomi.length > 0 ? " in " + nomi.join(", ") : " nei filtri")
        };
    },

    /// Il suggerimento dell'icona: "3 segnalazioni irrisolte (1 errore) all'ultimo controllo".
    testoIcona(riepilogo) {
        if (riepilogo == null || !(riepilogo.segnalazioni > 0)) {
            return "";
        }
        let testo = riepilogo.segnalazioni + (riepilogo.segnalazioni === 1 ? " segnalazione irrisolta" : " segnalazioni irrisolte");
        if (riepilogo.errori > 0) {
            testo += " (" + riepilogo.errori + (riepilogo.errori === 1 ? " errore" : " errori") + ")";
        }
        return testo + " all'ultimo controllo";
    },

    /// I20-1116: come mostrare il segnalino della testata dal riepilogo dell'ultimo controllo:
    /// { visibile, testo, colore, suggerimento }. I20-1126: senza un controllo del documento (nessun
    /// documento, o un altro) non si vede; con le segnalazioni disattivate e' grigio; senza
    /// segnalazioni e' verde, "Nessuna segnalazione". Al clic apre comunque la schermata.
    statoSegnalino(riepilogo, disattivate = false) {
        if (riepilogo == null || riepilogo.controllato === false) {
            return { visibile: false, testo: "", colore: null, suggerimento: "" };
        }
        if (disattivate === true) {
            return {
                visibile: true,
                testo: "Segnalazioni disattivate",
                colore: COLORE_DISATTIVATE,
                suggerimento: "Segnalazioni disattivate per questa lavorazione: clicca per aprire la schermata e riattivarle"
            };
        }
        if (!(riepilogo.segnalazioni > 0)) {
            return {
                visibile: true,
                testo: "Nessuna segnalazione",
                colore: COLORE_NESSUNA,
                suggerimento: "Nessuna segnalazione all'ultimo controllo: clicca per aprire le segnalazioni"
            };
        }
        return {
            visibile: true,
            testo: riepilogo.segnalazioni + (riepilogo.segnalazioni === 1 ? " segnalazione" : " segnalazioni"),
            colore: SchermataSegnalazioni.coloreCss(riepilogo.gravita),
            suggerimento: SchermataSegnalazioni.testoIcona(riepilogo) + ": clicca per aprire le segnalazioni"
        };
    },

    /// L'icona numerata del pulsante Segnalazioni: rossa con almeno un errore, arancione con soli
    /// warning, nascosta senza segnalazioni. I20-1116: insieme a lei il segnalino della testata.
    /// Un documento diverso da quello controllato (o nessun documento) li nasconde entrambi.
    aggiornaIcona() {
        try {
            const chiave = Segnalazioni._chiaveDocumento(SchermataSegnalazioni._documento());
            const riepilogo = SchermataSegnalazioni.riepilogoControllo(chiave);
            SchermataSegnalazioni._aggiornaSegnalino(riepilogo, SchermataSegnalazioni.segnalazioniDeiFiltri(chiave));
            const icona = $("#" + SchermataSegnalazioni.ID_ICONA);
            if (icona.length === 0) {
                return;
            }
            if (riepilogo.segnalazioni === 0) {
                icona.text("").attr('title', "").css({ display: 'none' });
                return;
            }
            icona.text(String(riepilogo.segnalazioni))
                .attr('title', SchermataSegnalazioni.testoIcona(riepilogo))
                .css({ display: 'inline-block', backgroundColor: SchermataSegnalazioni.coloreCss(riepilogo.gravita) });
        }
        catch (e) {
            //l'icona non deve fermare niente
        }
    },

    /// I20-1116: il segnalino a segnalibro, una linguetta col testo colorata con la gravita'.
    _aggiornaSegnalino(riepilogo, deiFiltri = 0) {
        const segnalino = $("#" + SchermataSegnalazioni.ID_SEGNALINO);
        if (segnalino.length === 0) {
            return;
        }
        const disattivate = SchermataSegnalazioni.disattivate();
        const stato = SchermataSegnalazioni.statoSegnalino(riepilogo, disattivate);
        //I20-1211: il tondino viola, dentro il segnalino a sinistra del segnalibro.
        const tondino = $("#" + SchermataSegnalazioni.ID_TONDINO_SEGNALINO);
        if (tondino != null && tondino.length > 0) {
            const statoTondino = SchermataSegnalazioni.statoTondino(deiFiltri, stato, disattivate, SchermataSegnalazioni.filtriDelCliente());
            tondino.attr('title', statoTondino.suggerimento).css({ display: statoTondino.visibile ? 'inline-block' : 'none' });
        }
        if (!stato.visibile) {
            segnalino.attr('title', "").css({ display: 'none' });
            return;
        }
        $("#" + SchermataSegnalazioni.ID_TESTO_SEGNALINO).text(stato.testo).css({ backgroundColor: stato.colore });
        segnalino.attr('title', stato.suggerimento).css({ display: 'flex' });
        SchermataSegnalazioni.allineaSegnalino();
    },

    /// I20-1116: il segnalino esce dal bordo destro del pannello, come un segnalibro che lo avvolge.
    /// E' fisso con right 0 (index.html): al bordo lo aggancia il motore grafico, senza misure, perche'
    /// le misure orizzontali del layout in UXP non tornavano e il testo veniva tagliato. Qui si fissa
    /// solo l'altezza, quella della riga delle linguette, e nella vista affiancata il lato sinistro, cosi'
    /// che finisca contro la colonna. Senza misure resta agganciato al bordo del pannello.
    allineaSegnalino() {
        try {
            const appoggio = document.getElementById("appoggioSegnalino");
            const segnalino = document.getElementById(SchermataSegnalazioni.ID_SEGNALINO);
            if (appoggio == null || segnalino == null) {
                return;
            }
            const riga = appoggio.getBoundingClientRect();
            if (riga != null && riga.height > 0) {
                segnalino.style.top = Math.round(riga.top) + "px";
            }
            const larghezza = segnalino.offsetWidth || 0;
            //I20-1121: contro qualunque colonna aperta, delle segnalazioni o del Report Integrita'.
            if (VistaAffiancata.colonnaAperta() && larghezza > 0) {
                segnalino.style.right = "auto";
                segnalino.style.left = Math.round(VistaAffiancata.inizioColonna() - larghezza) + "px";
            }
            else {
                segnalino.style.left = "auto";
                segnalino.style.right = "0px";
            }
        }
        catch (e) {
            //resta dov'e'
        }
    },

    /// I20-1116: il clic sul segnalino apre la schermata di tutto il documento, come il pulsante
    /// del menabo'. Con una scheda in vista controllata (dal Report Integrita' o da qui) non fa
    /// niente: si esce da quella con la sua X, e un popup sopra la lascerebbe a meta'.
    apriDalSegnalino() {
        try {
            if (typeof indesignEvents !== "undefined" && indesignEvents != null
                && typeof indesignEvents.vistaControllataAperta === "function" && indesignEvents.vistaControllataAperta()) {
                return Promise.resolve(false);
            }
        }
        catch (e) {
            //senza eventi non c'e' vista controllata
        }
        return SchermataSegnalazioni.apri();
    },

    /// Riempie l'elenco rileggendo il documento, o le sole pagine con cui la schermata si e'
    /// aperta. Dopo ogni "Risolvi" si rifa' da capo: gli indici delle segnalazioni e i box (che il
    /// bollino ridisegnato regruppa) cambiano.
    riempi(elenco) {
        const pagine = elenco.data('pagine');
        SchermataSegnalazioni._disegna(elenco, SchermataSegnalazioni._leggi(Array.isArray(pagine) ? pagine : null), pagine);
    },

    /// I20-1217: ridisegna dall'ultima lettura, senza chiedere niente a InDesign: e' il cambio di
    /// linguetta ("Tutte", un filtro del cliente, "Foto cambiate"), che rileggendo tutto il documento
    /// impiegava secondi. Senza una lettura tenuta, rilegge come riempi.
    ridisegna(elenco) {
        const lette = elenco.data('lette');
        const fotoCambiate = elenco.data('fotoCambiate');
        if (!Array.isArray(lette) || !Array.isArray(fotoCambiate)) {
            SchermataSegnalazioni.riempi(elenco);
            return;
        }
        SchermataSegnalazioni._disegna(elenco, lette, elenco.data('pagine'), fotoCambiate);
    },

    /// I20-1217: fotoCambiate e' la lettura delle foto cambiate gia' fatta (ridisegna); senza, si legge.
    /// Bollini e foto cambiate restano nell'elenco (data 'lette' e 'fotoCambiate') per ridisegna.
    _disegna(elenco, lette, pagine, fotoCambiate = null) {
        //I20-1217: le foto cambiate, lette una volta per disegno: servono alla linguetta (la barra le
        //prende dall'elenco) e alla sua vista. Solo per il cliente che lo dichiara. Senza foto cambiate
        //la linguetta sparisce e si torna a Tutte.
        if (!Array.isArray(fotoCambiate)) {
            fotoCambiate = SchermataSegnalazioni._fotoCambiate();
        }
        elenco.data('lette', Array.isArray(lette) ? lette : []);
        elenco.data('fotoCambiate', fotoCambiate);
        if (elenco.data('filtro') === SchermataSegnalazioni.VISTA_FOTO_CAMBIATE && fotoCambiate.length === 0) {
            elenco.data('filtro', "");
        }
        elenco.empty();

        //I20-1126: in cima, disattivare o riattivare le segnalazioni della lavorazione.
        elenco.append(SchermataSegnalazioni._barraDisattivazione(elenco));

        //I20-1217: scelta la linguetta, la schermata mostra solo le foto cambiate, con il loro conteggio
        //accanto al titolo. Anche con le segnalazioni disattivate: non sono bollini.
        if (elenco.data('filtro') === SchermataSegnalazioni.VISTA_FOTO_CAMBIATE) {
            const conteggioFoto = elenco.data('conteggio');
            if (conteggioFoto != null) {
                conteggioFoto.text(SchermataSegnalazioni.testoFotoCambiate(fotoCambiate));
            }
            elenco.append(SchermataSegnalazioni._sezioneFotoCambiate(elenco, fotoCambiate));
            return;
        }

        //I20-1056, lotto 2: il conteggio e' accanto al titolo del popup, e si aggiorna a ogni giro.
        //I20-1126: con le segnalazioni disattivate la schermata e' "pulita": solo la barra con
        //"Riattiva", niente conteggio e niente elenco. I bollini nel documento restano dove sono.
        //I20-1211: il filtro scelto nella barra; senza, tutte le segnalazioni. Da qui lette sono quelle
        //del filtro, per contarle; i box si disegnano da tutte, perche' "Risolvi" usa l'indice del
        //bollino, e le righe fuori dal filtro le salta _bloccoBox.
        const filtri = SchermataSegnalazioni.filtriDelCliente();
        const filtro = filtri.find(f => f.nome === elenco.data('filtro')) || null;
        const tutte = Array.isArray(lette) ? lette : [];
        lette = SchermataSegnalazioni.letturePerFiltro(tutte, filtro);

        const disattivate = SchermataSegnalazioni.disattivate();
        const conteggio = elenco.data('conteggio');
        if (conteggio != null) {
            conteggio.text(disattivate ? "" : SchermataSegnalazioni.testoConteggio(lette));
        }
        if (disattivate) {
            return;
        }

        const perPagina = SchermataSegnalazioni.perPagina(filtro == null ? tutte : tutte.filter(lettura => lette.some(l => l.box === lettura.box)));
        if (perPagina.length === 0) {
            if (filtro != null) {
                elenco.append($('<div></div>').text("Nessuna segnalazione in " + filtro.nome + ".").css({ padding: '8px' }));
                return;
            }
            elenco.append($('<div></div>').text(Array.isArray(pagine) ? "Nessuna segnalazione nelle pagine impaginate." : "Nessuna segnalazione nel documento.").css({ padding: '8px' }));
            return;
        }

        const contesto = {
            traduzioni: SchermataSegnalazioni._traduzioni(),
            records: SchermataSegnalazioni._recordsDellaLavorazione(),
            filtri: filtri,
            filtro: filtro
        };

        perPagina.forEach((pagina, indice) => {
            //I20-1056, lotto 2: la testata di pagina come quella del Report Integrita', perche' si
            //veda dove finisce una pagina e comincia l'altra.
            elenco.append($('<div></div>').text("Pagina " + pagina.pagina).attr('data-pagina', String(pagina.pagina))
                .css({
                    fontWeight: '700', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '.4px',
                    padding: '6px 8px', marginTop: indice === 0 ? '0' : '14px', marginBottom: '4px',
                    borderBottom: '2px solid #8ab661', backgroundColor: '#eef7e3'
                }));
            pagina.box.forEach(lettura => elenco.append(SchermataSegnalazioni._bloccoBox(lettura, elenco, contesto)));
        });
    },

    /// I20-1126: la barra in cima all'elenco: "Disattiva segnalazioni", o "Riattiva segnalazioni" se
    /// sono disattivate.
    /// I20-1217: con foto cambiate (quelle dell'ultimo disegno, nell'elenco) la scelta "Mostra:" c'e'
    /// sempre, anche senza filtri del cliente e con le segnalazioni disattivate, per la linguetta.
    _barraDisattivazione(elenco) {
        const barra = $('<div></div>').css({ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', padding: '4px 8px', marginBottom: '6px' });
        const fotoCambiate = elenco != null && typeof elenco.data === "function" ? elenco.data('fotoCambiate') : null;
        const quanteFoto = Array.isArray(fotoCambiate) ? fotoCambiate.length : 0;
        if (SchermataSegnalazioni.disattivate()) {
            if (quanteFoto > 0) {
                barra.append(SchermataSegnalazioni._sceltaFiltro(elenco, [], quanteFoto));
            }
            barra.append($('<span></span>').text("Segnalazioni disattivate per questa lavorazione").css({ color: '#555', marginRight: '8px' }));
            barra.append($('<button type="button"></button>').text("Riattiva segnalazioni").on('click', () => {
                if (SchermataSegnalazioni.impostaDisattivate(false)) {
                    SchermataSegnalazioni.riempi(elenco);
                }
            }));
        }
        else {
            //I20-1211: a sinistra i filtri del cliente, solo se ne ha almeno uno.
            const filtri = SchermataSegnalazioni.filtriDelCliente();
            if (filtri.length > 0 || quanteFoto > 0) {
                barra.append(SchermataSegnalazioni._sceltaFiltro(elenco, filtri, quanteFoto));
            }
            barra.append($('<button type="button"></button>').text("Disattiva segnalazioni").on('click', () => {
                SchermataSegnalazioni.chiediDisattivazione(elenco);
            }));
        }
        return barra;
    },

    /// I20-1211: la scelta del filtro: "Tutte" e un pulsante per filtro del cliente, quello scelto
    /// in evidenza. Il filtro scelto sta nell'elenco (data 'filtro') e la schermata si ridisegna.
    /// I20-1217: dopo i filtri, la linguetta "Foto cambiate (N)" se fotoCambiate e' piu' di zero.
    _sceltaFiltro(elenco, filtri, fotoCambiate = 0) {
        const scelta = $('<span></span>').css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px', marginRight: 'auto' });
        const attuale = elenco.data('filtro') || "";
        const pulsante = (testo, nome, colore = COLORE_FILTRI) => {
            const scelto = nome === attuale;
            return $('<button type="button"></button>').text(testo)
                .css({ fontWeight: scelto ? 'bold' : 'normal', borderBottom: scelto ? '2px solid ' + (nome === "" ? '#555' : colore) : '2px solid transparent' })
                .on('click', () => {
                    elenco.data('filtro', nome);
                    //I20-1217: cambiare linguetta non cambia il documento: si ridisegna dall'ultima lettura.
                    SchermataSegnalazioni.ridisegna(elenco);
                });
        };
        scelta.append($('<span></span>').text("Mostra:").css({ color: '#555' }));
        scelta.append(pulsante("Tutte", ""));
        filtri.forEach(filtro => scelta.append(pulsante(filtro.nome, filtro.nome)));
        if (fotoCambiate > 0) {
            scelta.append(pulsante("Foto cambiate (" + fotoCambiate + ")", SchermataSegnalazioni.VISTA_FOTO_CAMBIATE, '#f9a825'));
        }
        return scelta;
    },

    /// I20-1126: le tre scelte: "Disattiva", "Risolvi tutto e disattiva" (prima toglie tutti i bollini
    /// del documento), "Annulla". La domanda sta sopra la schermata (Modali.LIVELLO_CONFERMA).
    /// Restituisce la scelta: "disattiva", "risolvi" o null.
    async chiediDisattivazione(elenco = null) {
        const risposta = await Modali.confirmCustom(
            "Disattivare le segnalazioni per questa lavorazione? Durante l'impaginazione non si scriveranno bollini nei box e questa finestra non si aprirà da sola. Si riattivano da qui.",
            "Disattiva", "disattiva", "Risolvi tutto e disattiva", "risolvi");
        if (risposta == null || !risposta.result) {
            return null;
        }
        if (risposta.hiddenVal === "risolvi") {
            SchermataSegnalazioni.risolviTuttoIlDocumento();
        }
        if (!SchermataSegnalazioni.impostaDisattivate(true)) {
            return null;
        }
        if (elenco != null) {
            SchermataSegnalazioni.riempi(elenco);
        }
        SchermataSegnalazioni.allaChiusura();
        return risposta.hiddenVal;
    },

    /// I20-1126: "Risolvi tutto": ogni box del documento resta senza bollino. Restituisce quanti box.
    risolviTuttoIlDocumento() {
        let risolti = 0;
        try {
            const lette = Segnalazioni.leggiDocumento(SchermataSegnalazioni._documento());
            (Array.isArray(lette) ? lette : []).forEach(lettura => {
                try {
                    Segnalazioni.risolviTutte(lettura.box);
                    risolti++;
                }
                catch (e) {
                    console.error("Code SGN-09 Bollino non tolto:", e);
                }
            });
        }
        catch (e) {
            console.error("Code SGN-10 Segnalazioni del documento non risolte:", e);
        }
        return risolti;
    },

    /// I20-1126: la voce della lavorazione del documento aperto, su questa macchina; null senza
    /// lavorazione. Usa le globali di indexNew (pathLavorazione, idMacchina,
    /// libroDelDocumentoInLavorazione).
    /// I20-1261: dettagli, se c'e', riceve da dove si e' letto (documento, cartella, libro, esito)
    /// per la traccia SGN-17.
    _voceDellaLavorazione(dettagli = null) {
        const annota = (campi) => { if (dettagli != null) Object.assign(dettagli, campi); };
        try {
            const documento = SchermataSegnalazioni._documento();
            const cartella = typeof pathLavorazione === "undefined" ? undefined : pathLavorazione;
            annota({ documento: documento != null ? documento.name : null, cartella: cartella });
            if (documento == null || typeof pathLavorazione === "undefined" || !pathLavorazione) {
                annota({ esito: documento == null ? "nessun documento" : "cartella della lavorazione vuota" });
                return null;
            }
            const nome = documento.name;
            const libro = typeof libroDelDocumentoInLavorazione === "function" ? libroDelDocumentoInLavorazione(nome) : null;
            annota({ libro: libro });
            const voce = Utility.voceLavorazione(pathLavorazione, idMacchina(), nome, libro);
            annota({ esito: voce != null ? "voce trovata" : "voce non trovata in lavorazioni.json" });
            return voce;
        }
        catch (e) {
            console.error("Code SGN-11 Voce della lavorazione non letta:", e);
            annota({ esito: "errore: " + (e && e.message ? e.message : e) });
            return null;
        }
    },

    /// I20-1261: una riga SGN-17 nel registro del Plugin (logs/, file [segnalazioni]-log_<giorno>.log)
    /// e in console. Serve a vedere quando la scelta delle segnalazioni disattivate si perde: non
    /// cambia niente, e un errore della traccia non ferma niente.
    _traccia(evento, dati = null) {
        try {
            const testo = "Code SGN-17 " + evento + (dati != null ? " " + JSON.stringify(dati) : "");
            console.log(testo);
            Logger.log(testo, "segnalazioni");
        }
        catch (e) {
            //la traccia non deve fermare niente
        }
    },

    /// I20-1261: gli esiti di _voceDellaLavorazione che vengono dal file delle lavorazioni: solo
    /// questi si tengono in memoria. Senza documento, senza cartella o con un errore si rilegge.
    ESITI_DAL_FILE: ["voce trovata", "voce non trovata in lavorazioni.json"],

    /// I20-1126: se la voce dice che le segnalazioni sono disattivate.
    disattivateNellaVoce(voce) {
        return voce != null && voce[SchermataSegnalazioni.CAMPO_DISATTIVATE] === true;
    },

    /// I20-1126: se le segnalazioni sono disattivate per la lavorazione del documento aperto. La
    /// lettura si tiene per documento: la chiede ogni box impaginato.
    /// I20-1261: il segnalino la chiede anche cambiando documento e all'avvio, prima che il Plugin
    /// sappia in quale cartella sta la lavorazione: quella risposta ("attive") non si tiene, e la
    /// memoria vale solo per la stessa cartella. Altrimenti la scelta salvata nel file non si
    /// rileggeva piu' e i bollini tornavano.
    disattivate() {
        try {
            const documento = SchermataSegnalazioni._documento();
            const chiave = documento != null ? documento.name : null;
            if (chiave == null) {
                return false;
            }
            const cartella = typeof pathLavorazione === "undefined" ? "" : (pathLavorazione || "");
            const inMemoria = SchermataSegnalazioni._disattivateInMemoria;
            if (inMemoria != null && inMemoria.documento === chiave && inMemoria.cartella === cartella) {
                return inMemoria.valore;
            }
            const dettagli = {};
            const voce = SchermataSegnalazioni._voceDellaLavorazione(dettagli);
            const valore = SchermataSegnalazioni.disattivateNellaVoce(voce);
            //I20-1261: ogni lettura dal file, con quello che c'era in memoria prima.
            SchermataSegnalazioni._traccia("lettura dal file", Object.assign(dettagli, {
                campo: voce != null ? (voce[SchermataSegnalazioni.CAMPO_DISATTIVATE] === undefined ? "assente" : voce[SchermataSegnalazioni.CAMPO_DISATTIVATE]) : "nessuna voce",
                disattivate: valore,
                inMemoriaPrima: inMemoria != null ? inMemoria.documento + " = " + inMemoria.valore : "niente"
            }));
            SchermataSegnalazioni._disattivateInMemoria = SchermataSegnalazioni.ESITI_DAL_FILE.includes(dettagli.esito)
                ? { documento: chiave, cartella: cartella, valore: valore }
                : null;
            return valore;
        }
        catch (e) {
            SchermataSegnalazioni._traccia("lettura non riuscita, vale 'attive'", { errore: e && e.message ? e.message : String(e) });
            return false;
        }
    },

    /// I20-1126: disattiva o riattiva le segnalazioni della lavorazione, nella sua voce. false se la
    /// lavorazione non c'e' o il file non si scrive: la scelta non e' stata salvata.
    impostaDisattivate(disattivate) {
        const voce = SchermataSegnalazioni._voceDellaLavorazione();
        if (voce == null) {
            messaggioUtente("Code SGN-12 Nessuna lavorazione per questo documento: le segnalazioni restano come sono", "warning", false, 6);
            return false;
        }
        try {
            if (disattivate === true) {
                voce[SchermataSegnalazioni.CAMPO_DISATTIVATE] = true;
            }
            else {
                //Si scrive false, non si toglie il campo: salvaVoceLavorazione unisce la voce a quella
                //del file (Object.assign), e un campo tolto li' resterebbe true.
                voce[SchermataSegnalazioni.CAMPO_DISATTIVATE] = false;
            }
            Utility.salvaVoceLavorazione(pathLavorazione, idMacchina(), voce);
            SchermataSegnalazioni._traccia("scelta salvata", { disattivate: disattivate === true, documento: voce.file, libro: voce.libro || null, idLavorazione: voce.id, cartella: pathLavorazione });
        }
        catch (e) {
            console.error("Code SGN-13 Voce della lavorazione non salvata:", e);
            messaggioUtente("Code SGN-13 La scelta sulle segnalazioni non e' stata salvata", "error", false, 6);
            return false;
        }
        //I20-1126: i bollini gia' nel documento si nascondono disattivando, senza toglierli, e
        //ricompaiono riattivando. Dopo "Risolvi tutto" non ce n'e' piu' nessuno da nascondere.
        try {
            Segnalazioni.mostraBolliniDelDocumento(SchermataSegnalazioni._documento(), disattivate !== true);
        }
        catch (e) {
            console.error("Code SGN-15 Bollini del documento non " + (disattivate === true ? "nascosti" : "mostrati") + ":", e);
        }
        SchermataSegnalazioni._disattivateInMemoria = null;
        SchermataSegnalazioni.aggiornaIcona();
        return true;
    },

    /// I20-1056, lotto 2: il testo del conteggio accanto al titolo.
    testoConteggio(lette) {
        const totali = SchermataSegnalazioni.conta(lette);
        if (totali.segnalazioni === 0) {
            return "";
        }
        return totali.segnalazioni + (totali.segnalazioni === 1 ? " segnalazione" : " segnalazioni") + " in " + totali.box + " box";
    },

    /// I20-1056, lotto 5: l'avviso prima del Report Integrita', o "" se non c'e' niente da dire:
    /// "Nel documento ci sono 3 segnalazioni di impaginazione irrisolte in 2 box (1 errore)."
    testoAvvisoReport(lette) {
        const totali = SchermataSegnalazioni.conta(lette);
        if (totali.segnalazioni === 0) {
            return "";
        }
        const errori = (Array.isArray(lette) ? lette : []).reduce((totale, lettura) => totale
            + (Array.isArray(lettura.voci) ? lettura.voci.filter(voce => etichettaSegnalazioni.gravita(voce.g) === "error").length : 0), 0);
        let testo = (totali.segnalazioni === 1
            ? "Nel documento c'è 1 segnalazione di impaginazione irrisolta"
            : "Nel documento ci sono " + totali.segnalazioni + " segnalazioni di impaginazione irrisolte")
            + " in " + totali.box + " box";
        if (errori > 0) {
            testo += " (" + errori + (errori === 1 ? " errore" : " errori") + ")";
        }
        return testo + ".";
    },

    /// I20-1056, lotto 5: le voci di un box ridotte a quello che il report mostra accanto al record:
    /// quante, quanti errori, la gravita' peggiore e le voci per il suggerimento. null se non ce ne
    /// sono.
    riepilogoVoci(voci) {
        const elenco = Array.isArray(voci) ? voci.filter(voce => voce != null) : [];
        if (elenco.length === 0) {
            return null;
        }
        return {
            segnalazioni: elenco.length,
            errori: elenco.filter(voce => etichettaSegnalazioni.gravita(voce.g) === "error").length,
            gravita: etichettaSegnalazioni.gravitaPeggiore(elenco),
            voci: elenco.map(voce => ({ g: voce.g, c: voce.c, t: voce.t }))
        };
    },

    /// I20-1056, lotto 5: mette in record.segnalazioniImpaginazione il riepilogo dei bollini del suo
    /// box, dalla lettura del documento. Tocca solo i record ricevuti: un box con le sole
    /// segnalazioni, che nel report non c'e', non ci entra.
    /// Il box si riconosce dall'id (inddId, l'id del gruppo nella mappatura). Se l'id non torna,
    /// come in un report riaperto dopo che un bollino e' stato ridisegnato (il gruppo cambia), si
    /// prova con l'idRec del DNA (dnaDelBox, di norma Utility.getDnaOfBox), letto solo per quei box.
    /// Torna quanti record hanno segnalazioni.
    assegnaAiRecord(records, lette, dnaDelBox) {
        const leggiDna = typeof dnaDelBox === "function" ? dnaDelBox : (box) => Utility.getDnaOfBox(box);
        const elencoRecord = (Array.isArray(records) ? records : []).filter(record => record != null);
        elencoRecord.forEach(record => { delete record.segnalazioniImpaginazione; });

        const aggiungi = (mappa, chiave, record) => {
            if (chiave == null || chiave === "") {
                return;
            }
            if (!mappa.has(chiave)) {
                mappa.set(chiave, []);
            }
            mappa.get(chiave).push(record);
        };
        const perId = new Map();
        elencoRecord.forEach(record => {
            const id = record.inddId != null ? record.inddId : (record.elementoMappa != null ? record.elementoMappa.refId : null);
            aggiungi(perId, id != null ? String(id) : null, record);
        });

        const vociDelRecord = new Map();
        const accumula = (record, voci) => vociDelRecord.set(record, (vociDelRecord.get(record) || []).concat(voci));
        const senzaId = [];
        (Array.isArray(lette) ? lette : []).forEach(lettura => {
            const voci = Array.isArray(lettura.voci) ? lettura.voci : [];
            if (voci.length === 0) {
                return;
            }
            let id = null;
            try {
                id = lettura.box != null && lettura.box.id != null ? String(lettura.box.id) : null;
            }
            catch (e) {
                id = null;
            }
            const trovati = id != null ? perId.get(id) : null;
            if (trovati != null) {
                trovati.forEach(record => accumula(record, voci));
            }
            else {
                senzaId.push(lettura);
            }
        });

        if (senzaId.length > 0) {
            const perIdRec = new Map();
            elencoRecord.filter(record => !vociDelRecord.has(record)).forEach(record => {
                aggiungi(perIdRec, Segnalazioni.chiaveBox(record.elementoMappa != null ? record.elementoMappa.idRec : null, record.elementoMappa != null ? record.elementoMappa.idLavRec : 0), record);
            });
            senzaId.forEach(lettura => {
                let dna = null;
                try {
                    dna = leggiDna(lettura.box);
                }
                catch (e) {
                    dna = null;
                }
                const trovati = perIdRec.get(Segnalazioni.chiaveBox(dna != null ? dna.idRec : null, dna != null ? dna.idLavRec : 0));
                if (trovati != null) {
                    trovati.forEach(record => accumula(record, lettura.voci));
                }
            });
        }

        vociDelRecord.forEach((voci, record) => {
            record.segnalazioniImpaginazione = SchermataSegnalazioni.riepilogoVoci(etichettaSegnalazioni.senzaDoppioni(voci));
        });
        return vociDelRecord.size;
    },

    /// I20-1056, lotto 5: il suggerimento del numero accanto al record del report: quante e le
    /// voci, con il dizionario del cliente. Sulla stessa riga, separate da un pallino: il riquadro
    /// del suggerimento (tooltip.js) scrive il testo cosi' com'e', e non andrebbe a capo.
    testoSegnalazioniDelRecord(riepilogo, traduzioni) {
        if (riepilogo == null || !(riepilogo.segnalazioni > 0)) {
            return "";
        }
        const righe = [riepilogo.segnalazioni + (riepilogo.segnalazioni === 1
            ? " segnalazione di impaginazione irrisolta:"
            : " segnalazioni di impaginazione irrisolte:")];
        (Array.isArray(riepilogo.voci) ? riepilogo.voci : []).forEach(voce => {
            righe.push("• " + (voce.c ? voce.c + " " : "") + SchermataSegnalazioni.traduciTesto(voce.t || "", traduzioni));
        });
        return righe.join(" ");
    },

    /// I20-1056, lotto 2: il dizionario del cliente sulle etichette degli elementi citate nel testo
    /// di una segnalazione (CSF-008, CSF-009, CSF-013 nominano gli elementi del box), nella forma
    /// delle differenze rilevate: "ANZICHE' (campo_offerta)". Un'etichetta si riconosce intera,
    /// non dentro un'altra parola, e vince la piu' lunga: campo_offerta_KgL_sconto non diventa
    /// "ANZICHE' (campo_offerta)_KgL_sconto". Il passaggio e' uno solo, cosi' una traduzione non
    /// viene ritradotta. Il codice e il resto del testo restano com'erano.
    /// Solo a schermo: il bollino tiene il testo vero, che "Risolvi" usa per riconoscere la voce.
    traduciTesto(testo, traduzioni) {
        const originale = testo == null ? "" : String(testo);
        const elenco = (Array.isArray(traduzioni) ? traduzioni : [])
            .filter(t => t != null && t.label != null && String(t.label) !== "" && t.traduzione != null && String(t.traduzione).trim() !== "")
            .sort((a, b) => String(b.label).length - String(a.label).length);
        if (originale === "" || elenco.length === 0) {
            return originale;
        }
        const protetta = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const etichette = new RegExp("(^|[^A-Za-z0-9_$])(" + elenco.map(t => protetta(String(t.label))).join("|") + ")(?=$|[^A-Za-z0-9_$])", "g");
        return originale.replace(etichette, (intero, prima, etichetta) => prima + reportIntegritaAvvio.etichettaSegnalazione(etichetta, elenco));
    },

    /// I20-1056, lotto 2: la descrizione della referenza del box, come la mostra il tracciato: le
    /// descrizioni unite da " | ", o quella del gruppo se c'e'. Vuota se la referenza non e' nella
    /// lista della lavorazione.
    descrizioneDelRecord(records, idRec) {
        const chiave = Segnalazioni.chiaveRecord(idRec);
        if (chiave == null) {
            return "";
        }
        const trovato = (Array.isArray(records) ? records : []).find(r => r != null && r.recordInTracciato != null
            && Segnalazioni.chiaveRecord(r.recordInTracciato.idRec) === chiave);
        return trovato != null ? reportConfrontoCsv.descrizioneComposta(trovato.recordInTracciato) : "";
    },

    /// Un testo lungo, abbreviato con i puntini: il testo intero va nel suggerimento.
    abbrevia(testo, massimo = SchermataSegnalazioni.LUNGHEZZA_DESCRIZIONE) {
        const intero = testo == null ? "" : String(testo);
        if (intero.length <= massimo) {
            return intero;
        }
        return intero.substring(0, massimo).replace(/\s+$/, "") + "…";
    },

    /// I20-1056, lotto 2: copia negli appunti il codice gruppo intero. Una stringa, sempre: gli
    /// appunti di UXP rifiutano il resto.
    copiaCodice(codiceGruppo, appunti = null) {
        const testo = String(codiceGruppo == null ? "" : codiceGruppo);
        const destinazione = appunti != null ? appunti : (typeof navigator !== "undefined" ? navigator.clipboard : null);
        if (destinazione == null || typeof destinazione.writeText !== "function") {
            return Promise.reject(new Error("appunti non disponibili"));
        }
        return Promise.resolve(destinazione.writeText(testo));
    },

    _traduzioni() {
        try {
            if (typeof ReportIntegrita !== "undefined" && typeof ReportIntegrita.traduzioniLabelSegnalazioni === "function") {
                return ReportIntegrita.traduzioniLabelSegnalazioni();
            }
        }
        catch (e) {
            //senza dizionario le etichette restano quelle vere
        }
        return [];
    },

    _recordsDellaLavorazione() {
        try {
            if (typeof pluginMiddleware !== "undefined" && typeof pluginMiddleware.recordsDellaLavorazione === "function") {
                return pluginMiddleware.recordsDellaLavorazione();
            }
        }
        catch (e) {
            //senza lista non c'e' la descrizione
        }
        return [];
    },

    _pallino(gravita) {
        return $('<span></span>').css({
            display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', flexShrink: '0',
            backgroundColor: SchermataSegnalazioni.coloreCss(gravita)
        });
    },

    /// I20-1211: il pallino di una segnalazione: viola se cade in un filtro del cliente, altrimenti il
    /// colore della gravita'.
    _pallinoVoce(voce, contesto) {
        const filtri = contesto != null && Array.isArray(contesto.filtri) ? contesto.filtri : SchermataSegnalazioni.filtriDelCliente();
        const pallino = SchermataSegnalazioni._pallino(voce.g);
        return SchermataSegnalazioni.voceDeiFiltri(voce, filtri) ? pallino.css({ backgroundColor: COLORE_FILTRI }) : pallino;
    },

    /// Il box sulla schermata: la meccanica (l'etichetta del box) e, se il DNA si legge, il codice
    /// gruppo e l'idRec della referenza.
    _datiBox(box) {
        const dati = { meccanica: "", codiceGruppo: "", idRec: null };
        try {
            dati.meccanica = box.label || "";
            const dna = Utility.getDnaOfBox(box);
            if (dna != null) {
                dati.codiceGruppo = dna.codice_gruppo || "";
                dati.idRec = dna.idRec;
                //TASK-22d7fad2: solo per un box derivato, che ha lo stesso idRec dell'originale.
                if (parseInt(dna.idLavRec) > 0) {
                    dati.idLavRec = parseInt(dna.idLavRec);
                }
            }
        }
        catch (e) {
            //resta quello che c'e'
        }
        return dati;
    },

    /// I20-1217: se la sezione "Foto cambiate" vale per il cliente (pluginMiddleware.getSegnalaFotoCambiate).
    fotoCambiateAttive() {
        try {
            return typeof pluginMiddleware !== "undefined" && pluginMiddleware != null &&
                typeof pluginMiddleware.getSegnalaFotoCambiate === "function" && pluginMiddleware.getSegnalaFotoCambiate() === true;
        }
        catch (e) {
            return false;
        }
    },

    /// I20-1217: se l'etichetta di un riquadro e' quella di una foto primaria o secondaria del box,
    /// con i nomi del cliente come in Foto P/S. Il clone della primaria non e' una foto del dato.
    eFotoDelBox(etichetta) {
        if (typeof etichetta !== "string" || etichetta === "") {
            return false;
        }
        if (typeof Utility !== "undefined" && Utility != null && typeof Utility.eUnClone === "function" && Utility.eUnClone(etichetta)) {
            return false;
        }
        const campo = (nome, predefinito) => {
            const valore = typeof pluginMiddleware !== "undefined" && pluginMiddleware != null && typeof pluginMiddleware.getCampo === "function"
                ? pluginMiddleware.getCampo(nome) : null;
            return typeof valore === "string" && valore !== "" ? valore : predefinito;
        };
        return etichetta.startsWith(campo("nomeFotoPrimaria", "immagine")) || etichetta.startsWith(campo("nomeFotoSecondaria", "foto_secondaria"));
    },

    /// I20-1217: le foto cambiate del documento, i due casi che in Foto P/S danno il messaggio giallo:
    /// - "nomeNuovo": il dato del box (il suo record nella lista della lavorazione) vuole una foto
    ///   primaria o secondaria che nessun riquadro foto del box ha, e il file e' gia' nella cartella
    ///   Links: il sync ha dato alla ref una foto con un nome nuovo ("la foto non risulta impaginata");
    /// - "stessoNome": il collegamento InDesign di una foto del box non e' aggiornato, perche' il file
    ///   nella cartella e' stato sostituito con lo stesso nome ("la foto impaginata e' da ricollegare").
    /// I box si trovano dai collegamenti del documento e, per i riquadri foto vuoti, che collegamenti non
    /// ne hanno, dagli spread (I20-1222). Senza la lista o senza i nomi dei file di Links il primo caso non si
    /// controlla. Collegamenti rotti e foto extra non danno righe. Ordinate per pagina.
    /// Ogni riga: { tipo, foto, fotoNelBox, codice, pagina, box, rettangolo, meccanica, codiceGruppo, idRec }.
    fotoCambiateDelDocumento(documento, records = [], fileNeiLinks = null) {
        const righe = [];
        if (documento == null || documento.links == null) {
            return righe;
        }

        //I box incontrati, ciascuno con i suoi riquadri foto, in una mappa per id: gli oggetti di InDesign
        //cambiano a ogni lettura e ogni proprieta' e' una chiamata a InDesign. Confrontare l'id di ogni
        //collegamento con quello di ogni box trovato faceva migliaia di chiamate e secondi di attesa:
        //l'id si legge una volta per collegamento. Pagina e DNA del box si leggono una volta per box.
        const boxTrovati = new Map();
        //I20-1305: le pagine si leggono dal documento, come le segnalazioni: box.parentPage in InDesign
        //non dava la pagina e le righe restavano senza.
        const pagine = SchermataSegnalazioni._paginePerId(documento);
        const voceDelBox = (box) => {
            let id = null;
            try {
                id = box.id;
            }
            catch (e) {
                id = null;
            }
            const chiave = id != null ? "id:" + id : "box:" + boxTrovati.size;
            let voce = boxTrovati.get(chiave);
            if (voce == null) {
                voce = { box: box, riquadri: [], dati: null, id: id, pagine: pagine };
                boxTrovati.set(chiave, voce);
            }
            return voce;
        };

        const collegamenti = documento.links;
        for (let i = 0; i < collegamenti.length; i++) {
            try {
                const link = collegamenti.item(i);
                const grafica = link != null ? link.parent : null;
                const rettangolo = grafica != null ? grafica.parent : null;
                const etichetta = rettangolo != null ? rettangolo.label : null;
                if (rettangolo == null || !SchermataSegnalazioni.eFotoDelBox(etichetta)) {
                    continue;
                }
                const box = Utility.getBoxFromElementOfBox(rettangolo);
                if (box == null) {
                    continue;
                }
                const codice = String(etichetta).split("$")[1] || null;
                const nome = link.name;
                const voce = voceDelBox(box);
                voce.riquadri.push({ rettangolo: rettangolo, nome: nome, codice: codice });
                if (link.status != null && link.status.toString() === SchermataSegnalazioni.STATO_FOTO_CAMBIATA) {
                    righe.push(SchermataSegnalazioni._rigaFotoCambiata("stessoNome", voce,
                        { foto: nome, fotoNelBox: nome, codice: codice, rettangolo: rettangolo }));
                }
            }
            catch (e) {
                console.error("Code SGN-17 Collegamento non letto per le foto cambiate:", e);
            }
        }

        //I20-1222: un box con il riquadro foto vuoto non ha collegamenti, e dai collegamenti non si trova:
        //Foto P/S, che scorre i riquadri del box, dava "la foto non risulta impaginata" e qui non c'era riga.
        SchermataSegnalazioni._aggiungiBoxSenzaCollegamenti(documento, boxTrovati, voceDelBox);

        if (fileNeiLinks != null && Array.isArray(records) && records.length > 0) {
            boxTrovati.forEach(voce => {
                try {
                    const previste = SchermataSegnalazioni.fotoPrevisteDelBox(records, SchermataSegnalazioni._datiDellaVoce(voce).idRec);
                    previste.forEach(prevista => {
                        if (voce.riquadri.some(r => r.nome === prevista.nomeFoto) || !fileNeiLinks.has(prevista.nomeFoto)) {
                            return;
                        }
                        //La foto che il box ha ancora per quella ref, se c'e': quella che "Aggiorna" sostituisce.
                        const vecchia = voce.riquadri.find(r => r.codice != null && prevista.codice != null && r.codice === prevista.codice);
                        righe.push(SchermataSegnalazioni._rigaFotoCambiata("nomeNuovo", voce,
                            { foto: prevista.nomeFoto, fotoNelBox: vecchia != null ? vecchia.nome : null, codice: prevista.codice, rettangolo: null }));
                    });
                }
                catch (e) {
                    console.error("Code SGN-17 Foto del dato non confrontate con il box:", e);
                }
            });
        }
        //I20-1305: la descrizione dell'articolo della foto, che sulla riga prende il posto della meccanica.
        righe.forEach(riga => {
            riga.descrizione = SchermataSegnalazioni.descrizioneDellaFoto(records, riga);
        });
        return SchermataSegnalazioni.ordinaFotoCambiate(righe);
    },

    /// I20-1305: la descrizione dell'articolo a cui appartiene la foto di una riga delle foto cambiate:
    /// il record della lista con il codice della ref della foto (riga.codice), preferendo quello del gruppo
    /// del box e selezionato, con i suoi campi Descrizione uniti da " | " e non quelli del gruppo: in un
    /// box linea ogni foto ha il suo articolo. Senza quel record, la descrizione del box come nelle
    /// segnalazioni (descrizioneDelRecord). Vuota se la lista non ha niente.
    descrizioneDellaFoto(records, riga) {
        const elenco = (Array.isArray(records) ? records : []).map(r => r != null ? r.recordInTracciato : null).filter(r => r != null);
        const delBox = riga == null ? "" : SchermataSegnalazioni.descrizioneDelRecord(records, riga.idRec);
        if (riga == null || riga.codice == null || String(riga.codice) === "") {
            return delBox;
        }
        const chiave = Segnalazioni.chiaveRecord(riga.idRec);
        const recordDelBox = chiave == null ? null : elenco.find(r => Segnalazioni.chiaveRecord(r.idRec) === chiave);
        const gruppo = recordDelBox != null && recordDelBox["Scatto.CodiceGruppo"] != null ? String(recordDelBox["Scatto.CodiceGruppo"]) : null;
        const peso = (r) => (gruppo != null && String(r["Scatto.CodiceGruppo"]) === gruppo ? 0 : 2) + (r.StatoSelezione == 3 ? 1 : 0);
        const candidati = elenco.filter(r => r["Referenza.Codice"] != null && String(r["Referenza.Codice"]) === String(riga.codice))
            .sort((a, b) => peso(a) - peso(b));
        if (candidati.length > 0) {
            const propria = reportConfrontoCsv.descrizioneComposta(Object.assign({}, candidati[0], { descrizione_gruppo: null }));
            if (propria !== "") {
                return propria;
            }
        }
        return delBox;
    },

    /// I20-1222: i box degli spread che i collegamenti non hanno portato ma che hanno riquadri foto
    /// primari o secondari: un riquadro vuoto non ha collegamento, ma Foto P/S lo vede e la foto del dato
    /// "non risulta impaginata". Ogni riquadro entra con il nome del file che ha, se lo ha. Di ogni
    /// elemento di primo livello si legge l'id una volta; i riquadri si scorrono solo nei box non ancora
    /// trovati, quindi un documento con tutte le foto collegate costa una lettura per elemento.
    _aggiungiBoxSenzaCollegamenti(documento, boxTrovati, voceDelBox) {
        let spread = null;
        try {
            spread = documento.spreads;
        }
        catch (e) {
            spread = null;
        }
        const elencoSpread = SchermataSegnalazioni._elementiDi(spread);
        elencoSpread.forEach(unoSpread => {
            let elementi = [];
            try {
                elementi = SchermataSegnalazioni._elementiDi(unoSpread.pageItems);
            }
            catch (e) {
                console.error("Code SGN-17 Elementi dello spread non letti per le foto cambiate:", e);
            }
            elementi.forEach(elemento => {
                try {
                    const id = elemento.id;
                    if (id != null && boxTrovati.has("id:" + id)) {
                        return;
                    }
                    const riquadri = [elemento].concat(SchermataSegnalazioni._elementiDi(elemento.allPageItems))
                        .filter(riquadro => SchermataSegnalazioni.eFotoDelBox(riquadro.label));
                    if (riquadri.length === 0) {
                        return;
                    }
                    const voce = voceDelBox(elemento);
                    riquadri.forEach(riquadro => voce.riquadri.push({
                        rettangolo: riquadro, nome: SchermataSegnalazioni._nomeDelFile(riquadro), codice: String(riquadro.label).split("$")[1] || null
                    }));
                }
                catch (e) {
                    console.error("Code SGN-17 Box non letto per le foto cambiate:", e);
                }
            });
        });
    },

    /// I20-1222: una collezione di InDesign (length e item) o un array, come array; altrimenti vuoto.
    _elementiDi(collezione) {
        if (Array.isArray(collezione)) {
            return collezione;
        }
        if (collezione == null || typeof collezione.length !== "number" || typeof collezione.item !== "function") {
            return [];
        }
        const elementi = [];
        for (let i = 0; i < collezione.length; i++) {
            elementi.push(collezione.item(i));
        }
        return elementi;
    },

    /// I20-1222: il nome del file collegato a un riquadro, null se il riquadro e' vuoto.
    _nomeDelFile(riquadro) {
        try {
            if (riquadro.graphics != null && riquadro.graphics.length > 0) {
                const link = riquadro.graphics.item(0).itemLink;
                return link != null ? link.name : null;
            }
        }
        catch (e) {
            //senza file il riquadro conta come vuoto
        }
        return null;
    },

    /// I20-1305: il nome della pagina di ogni elemento di primo livello delle pagine del documento, per
    /// id: { "id:<id>" -> nome }. Si legge come leggono le segnalazioni (documento.pages e i loro
    /// elementi), che la pagina la mostrano: un id per elemento. Senza pagine, una mappa vuota.
    _paginePerId(documento) {
        const pagine = new Map();
        let elenco = [];
        try {
            elenco = SchermataSegnalazioni._elementiDi(documento.pages);
        }
        catch (e) {
            elenco = [];
        }
        elenco.forEach(pagina => {
            try {
                const nome = pagina.name;
                SchermataSegnalazioni._elementiDi(pagina.pageItems).forEach(elemento => {
                    try {
                        const id = elemento.id;
                        if (id != null && !pagine.has("id:" + id)) {
                            pagine.set("id:" + id, nome);
                        }
                    }
                    catch (e) {
                        //l'elemento resta senza pagina
                    }
                });
            }
            catch (e) {
                console.error("Code SGN-20 Pagina non letta per le foto cambiate:", e);
            }
        });
        return pagine;
    },

    /// I20-1217: pagina e DNA del box di una voce, letti da InDesign la prima volta e poi tenuti.
    /// I20-1305: la pagina viene dalle pagine del documento (voce.pagine, per id) e, se il box non c'e',
    /// da box.parentPage. Senza pagina resta una traccia SGN-20 nel registro, con id ed etichetta del box.
    _datiDellaVoce(voce) {
        if (voce.dati == null) {
            let pagina = voce.pagine instanceof Map && voce.id != null ? voce.pagine.get("id:" + voce.id) : null;
            let errore = null;
            if (pagina == null || pagina === "") {
                try {
                    pagina = voce.box.parentPage != null ? voce.box.parentPage.name : null;
                }
                catch (e) {
                    pagina = null;
                    errore = e && e.message ? e.message : String(e);
                }
            }
            voce.dati = Object.assign({ pagina: pagina }, SchermataSegnalazioni._datiBox(voce.box));
            if (pagina == null || pagina === "") {
                SchermataSegnalazioni._tracciaSenzaPagina(voce, errore);
            }
        }
        return voce.dati;
    },

    /// I20-1305: una riga SGN-20 nel registro del Plugin (logs/, [segnalazioni]) per un box delle foto
    /// cambiate di cui non si e' trovata la pagina. Non cambia niente, e un errore della traccia non ferma niente.
    _tracciaSenzaPagina(voce, errore) {
        try {
            const testo = "Code SGN-20 Box senza pagina nelle foto cambiate " + JSON.stringify({
                id: voce.id, etichetta: voce.dati != null ? voce.dati.meccanica : null,
                idRec: voce.dati != null ? voce.dati.idRec : null, pagineLette: voce.pagine instanceof Map ? voce.pagine.size : 0, errore: errore
            });
            console.log(testo);
            Logger.log(testo, "segnalazioni");
        }
        catch (e) {
            //la traccia non deve fermare niente
        }
    },

    /// I20-1217: una riga della sezione, con la pagina e i dati del box della voce.
    _rigaFotoCambiata(tipo, voce, dati) {
        const datiBox = SchermataSegnalazioni._datiDellaVoce(voce);
        const riga = Object.assign({ tipo: tipo, pagina: datiBox.pagina, box: voce.box, meccanica: datiBox.meccanica, codiceGruppo: datiBox.codiceGruppo, idRec: datiBox.idRec }, dati);
        if (datiBox.idLavRec > 0) {
            riga.idLavRec = datiBox.idLavRec;
        }
        return riga;
    },

    /// I20-1217: le foto che il dato vuole nel box, come le elenca Foto P/S (EditFotoPrimarieSecondarie):
    /// una per ogni ref del gruppo del box, cioe' i record della lista con lo stesso Scatto.CodiceGruppo
    /// del record del box, tranne quelle non selezionate (StatoSelezione 3) e quelle senza foto. Ognuna
    /// con il codice della sua ref, che e' quello nell'etichetta del riquadro. Il record del DNA del box
    /// puo' essere una ref non selezionata: la sua foto non va nel box. Un nome ripetuto vale una volta.
    /// [{ nomeFoto, codice }].
    fotoPrevisteDelBox(records, idRec) {
        const chiave = Segnalazioni.chiaveRecord(idRec);
        if (chiave == null || !Array.isArray(records)) {
            return [];
        }
        const delRecord = (r) => r != null && r.recordInTracciato != null ? r.recordInTracciato : null;
        const trovato = records.map(delRecord).find(r => r != null && Segnalazioni.chiaveRecord(r.idRec) === chiave);
        if (trovato == null) {
            return [];
        }
        const gruppo = trovato["Scatto.CodiceGruppo"] == null ? "" : String(trovato["Scatto.CodiceGruppo"]);
        const delGruppo = gruppo === ""
            ? [trovato]
            : records.map(delRecord).filter(r => r != null && String(r["Scatto.CodiceGruppo"]) === gruppo);
        const previste = [];
        delGruppo.forEach(record => {
            if (record.StatoSelezione == 3) {
                return;
            }
            const nome = record["Foto.Nome"] == null ? "" : String(record["Foto.Nome"]).trim();
            if (nome === "" || previste.some(p => p.nomeFoto === nome)) {
                return;
            }
            const codice = record["Referenza.Codice"];
            previste.push({ nomeFoto: nome, codice: codice == null || codice === "" ? null : String(codice) });
        });
        return previste;
    },

    /// I20-1217: per pagina (numerica, le pagine senza numero in fondo), poi per nome della foto.
    ordinaFotoCambiate(righe) {
        const numero = (pagina) => {
            const n = parseInt(pagina, 10);
            return isNaN(n) ? Number.MAX_SAFE_INTEGER : n;
        };
        return righe.slice().sort((a, b) =>
            (numero(a.pagina) - numero(b.pagina)) ||
            String(a.pagina).localeCompare(String(b.pagina)) ||
            String(a.foto).localeCompare(String(b.foto)));
    },

    /// I20-1217: "2 foto cambiate in 1 box". I box si contano per record, o per id InDesign.
    testoFotoCambiate(righe) {
        const elenco = Array.isArray(righe) ? righe : [];
        const box = new Set(elenco.map((riga, indice) => riga.idRec != null && riga.idRec !== ""
            ? "rec:" + riga.idRec + (riga.idLavRec > 0 ? "*" + riga.idLavRec : "")
            : (riga.box != null && riga.box.id != null ? "id:" + riga.box.id : "riga:" + indice)));
        return elenco.length + (elenco.length === 1 ? " foto cambiata" : " foto cambiate") + " in " + box.size + " box";
    },

    /// I20-1217: i nomi dei file nella cartella Links della lavorazione (percorsoLinks di indexNew),
    /// letta una volta. null se non si legge: allora le foto con un nome nuovo non si controllano.
    _fileNeiLinks() {
        try {
            if (typeof percorsoLinks === "undefined" || !percorsoLinks) {
                return null;
            }
            return new Set(require('fs').readdirSync(percorsoLinks) || []);
        }
        catch (e) {
            console.error("Code SGN-19 Cartella Links non letta per le foto cambiate:", e);
            return null;
        }
    },

    /// I20-1217: le foto cambiate del documento aperto, se il cliente le vuole; altrimenti nessuna.
    /// Il dato e' quello della lista della lavorazione: a fine pacchetto foto il tracciato si riscarica.
    _fotoCambiate() {
        if (!SchermataSegnalazioni.fotoCambiateAttive()) {
            return [];
        }
        try {
            return SchermataSegnalazioni.fotoCambiateDelDocumento(SchermataSegnalazioni._documento(),
                SchermataSegnalazioni._recordsDellaLavorazione(), SchermataSegnalazioni._fileNeiLinks());
        }
        catch (e) {
            console.error("Code SGN-17 Foto cambiate non lette dal documento:", e);
            return [];
        }
    },

    /// I20-1217: a fine scaricamento del pacchetto foto, quante foto sono cambiate e in quanti box.
    /// Restituisce il numero di foto cambiate; senza, non dice niente.
    avvisaFotoCambiate() {
        const righe = SchermataSegnalazioni._fotoCambiate();
        if (righe.length === 0) {
            return 0;
        }
        messaggioUtente("Code FTC-01 " + SchermataSegnalazioni.testoFotoCambiate(righe) + ": le trovi in Segnalazioni, sezione Foto cambiate", "warning", false, 10);
        return righe.length;
    },

    /// I20-1217: "Aggiorna" su una foto cambiata fa quello che fa il pulsante giallo di Foto P/S:
    /// FotoPlacer.updateFoto con la foto del dato. Con lo stesso nome ("da ricollegare") ripiazza il
    /// file nel suo riquadro; con un nome nuovo ("non risulta impaginata") passa il codice della ref e
    /// nessun riquadro, e FotoPlacer sostituisce la foto di quella ref (o ne crea il riquadro), che poi
    /// va dietro la primaria come in Foto P/S. FotoPlacer si carica qui, al clic, perche' vuole InDesign.
    /// Restituisce true se la foto e' stata aggiornata.
    aggiornaFotoCambiata(riga, placer = null) {
        try {
            const fotoPlacer = placer != null ? placer : require('../reperimentoFoto/fotoPlacer');
            const primaria = riga.tipo === "nomeNuovo" ? SchermataSegnalazioni._primariaDelBox(riga.box) : null;
            const esito = fotoPlacer.updateFoto(riga.foto, riga.box, riga.tipo === "nomeNuovo" ? null : riga.rettangolo, riga.codice);
            if (esito != null && esito.warning) {
                messaggioUtente("Code SGN-18 La foto " + riga.foto + " non e' stata aggiornata: " + esito.warning, "warning", false, 6);
                return false;
            }
            const impaginata = esito != null ? esito.fotoRectangle : null;
            if (primaria != null && impaginata != null && impaginata !== primaria && (impaginata.id == null || impaginata.id !== primaria.id)) {
                try {
                    impaginata.sendToBack(primaria);
                }
                catch (e) {
                    console.error("Code SGN-18 Foto aggiornata ma non portata dietro la primaria:", e);
                }
            }
            SchermataSegnalazioni.togliVociFotoDopoAggiorna(esito != null && esito.box != null ? esito.box : riga.box);
            return true;
        }
        catch (e) {
            console.error("Code SGN-18 Foto cambiata non aggiornata:", e);
            messaggioUtente("Code SGN-18 La foto " + (riga != null ? riga.foto : "") + " non e' stata aggiornata: riapri le segnalazioni", "error", false, 6);
            return false;
        }
    },

    /// L4: aggiornata una foto cambiata, la FNF-01 della foto ora in pagina e la PSD-01 del file che non
    /// c'e' piu' escono dal bollino (Segnalazioni.togliVociFotoNonPiuVere); nessuna entra, come per i
    /// pulsanti di Foto P/S. La schermata si ridisegna da se' (riempi); il Report Integrita' aperto rilegge
    /// le voci del box. Con le segnalazioni disattivate il bollino non si tocca. Non lancia.
    togliVociFotoDopoAggiorna(box) {
        try {
            if (box == null || !box.isValid || SchermataSegnalazioni.disattivate()) {
                return false;
            }
            const esito = Segnalazioni.togliVociFotoNonPiuVere(box, etichetta => SchermataSegnalazioni.eFotoDelBox(etichetta));
            if (esito.cambiate && typeof ReportIntegrita !== "undefined" && ReportIntegrita != null
                && typeof ReportIntegrita.vociDelBoxCambiate === "function") {
                ReportIntegrita.vociDelBoxCambiate(esito.box);
            }
            return esito.cambiate;
        }
        catch (e) {
            console.error("Code SGN-27 Segnalazioni sulle foto non ricontrollate dopo Aggiorna:", e);
            return false;
        }
    },

    /// I20-1217: il riquadro della foto primaria del box, o null.
    _primariaDelBox(box) {
        try {
            const nome = typeof pluginMiddleware !== "undefined" && pluginMiddleware != null && typeof pluginMiddleware.getCampo === "function"
                ? pluginMiddleware.getCampo("nomeFotoPrimaria") : null;
            const primaria = typeof nome === "string" && nome !== "" ? nome : "immagine";
            const elementi = box != null && box.allPageItems != null ? box.allPageItems : [];
            for (let i = 0; i < elementi.length; i++) {
                const etichetta = elementi[i] != null ? elementi[i].label : null;
                if (typeof etichetta === "string" && etichetta.startsWith(primaria) && SchermataSegnalazioni.eFotoDelBox(etichetta)) {
                    return elementi[i];
                }
            }
        }
        catch (e) {
            //senza primaria la foto resta dove FotoPlacer la mette
        }
        return null;
    },

    /// I20-1217: cosa e' cambiato, in breve: la foto vecchia e la nuova, o il file sostituito.
    testoCambio(riga) {
        if (riga.tipo === "nomeNuovo") {
            return riga.fotoNelBox ? "nel box c'e' " + riga.fotoNelBox + ", il dato vuole " + riga.foto : "il dato vuole " + riga.foto + ", che nel box non c'e'";
        }
        return "file sostituito nella cartella, il box ha ancora quello vecchio";
    },

    /// I20-1305: il codice di una foto, cioe' il nome del file senza l'estensione: 8001120019189.jpg
    /// da' 8001120019189. Un nome senza punto resta com'e'.
    codiceDellaFoto(nome) {
        const intero = nome == null ? "" : String(nome);
        return intero.replace(/\.[^.\/\\]*$/, "");
    },

    /// I20-1217: la sezione "Foto cambiate": la testata con il numero e una riga per foto, con la
    /// pagina, il box e il suo gruppo, "Vai al box" (come per le segnalazioni) e "Aggiorna".
    /// I20-1305: accanto alla foto "Copia" (il codice della foto), sotto la descrizione dell'articolo
    /// della foto; la meccanica del box non c'e' piu': la riga dice pagina e gruppo.
    _sezioneFotoCambiate(elenco, righe) {
        const sezione = $('<div></div>').attr('id', SchermataSegnalazioni.ID_FOTO_CAMBIATE).css({ marginBottom: '14px' });
        sezione.append($('<div></div>').text("Foto cambiate (" + righe.length + ")")
            .attr('title', "Foto dei box diverse da quelle del dato o dal file nella cartella, per esempio dopo il sync del pacchetto foto")
            .css({
                fontWeight: '700', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '.4px',
                padding: '6px 8px', marginBottom: '4px', borderBottom: '2px solid #f9a825', backgroundColor: '#fff8e1'
            }));

        righe.forEach(riga => {
            const blocco = $('<div></div>').css({ margin: '4px 0', padding: '6px', border: '1px solid #ddd', borderRadius: '4px' });
            const testata = $('<div></div>').css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' });
            testata.append(SchermataSegnalazioni._testoCheSiRestringe($('<span></span>')).text(riga.foto).css({ fontWeight: 'bold', flexBasis: '120px' }));
            //I20-1305: il codice della foto, cioe' il nome senza estensione, si copia con un clic.
            const codiceFoto = SchermataSegnalazioni.codiceDellaFoto(riga.foto);
            const copia = $('<button type="button"></button>').text("Copia").attr('title', "Copia " + codiceFoto).css({ flexShrink: '0' });
            copia.on('click', () => {
                SchermataSegnalazioni.copiaCodice(codiceFoto)
                    .then(() => {
                        //La conferma sta qui: un messaggio del Plugin finirebbe sotto il popup.
                        copia.css({ backgroundColor: '#c8e6c9' });
                        setTimeout(() => copia.css({ backgroundColor: '' }), 600);
                    })
                    .catch(e => console.error("Code SGN-04 Codice della foto non copiato:", e));
            });
            testata.append(copia);
            testata.append($('<button type="button"></button>').text("Vai al box").css({ flexShrink: '0' })
                .on('click', () => SchermataSegnalazioni.vaiAlBox(riga.box, elenco)));
            testata.append($('<button type="button"></button>').text("Aggiorna").css({ flexShrink: '0' })
                .on('click', () => {
                    SchermataSegnalazioni.aggiornaFotoCambiata(riga);
                    SchermataSegnalazioni.riempi(elenco);
                }));
            blocco.append(testata);
            blocco.append($('<div></div>').text(SchermataSegnalazioni.testoCambio(riga))
                .css({ fontSize: '11px', color: '#333', marginTop: '2px', overflowWrap: 'anywhere' }));

            //I20-1305: la descrizione dell'articolo della foto al posto della meccanica, abbreviata oltre
            //due righe circa e intera nel suggerimento, come nelle segnalazioni.
            const descrizione = riga.descrizione == null ? "" : String(riga.descrizione);
            if (descrizione !== "") {
                const breve = SchermataSegnalazioni.abbrevia(descrizione);
                const rigaDescrizione = $('<div></div>').text(breve)
                    .css({ fontSize: '11px', color: '#333', marginTop: '2px', maxHeight: '30px', overflow: 'hidden', overflowWrap: 'anywhere' });
                if (breve !== descrizione) {
                    rigaDescrizione.attr('title', descrizione);
                }
                blocco.append(rigaDescrizione);
            }

            const dettaglio = [];
            if (riga.pagina != null && riga.pagina !== "") {
                dettaglio.push("Pagina " + riga.pagina);
            }
            if (riga.codiceGruppo) {
                dettaglio.push("gruppo " + SchermataSegnalazioni.codiciAbbreviati(riga.codiceGruppo));
            }
            blocco.append($('<div></div>').text(dettaglio.join(" · "))
                .attr('title', riga.codiceGruppo ? "Gruppo " + SchermataSegnalazioni.codiciAbbreviati(riga.codiceGruppo, Infinity) : "")
                .css({ fontSize: '11px', color: '#666', marginTop: '2px', overflowWrap: 'anywhere' }));
            sezione.append(blocco);
        });
        return sezione;
    },

    //I20-1044: un testo dentro una riga flex che si restringe col pannello. Senza minWidth 0 non
    //scende sotto la sua parola piu' lunga - i codici del gruppo uniti dalle virgole, le etichette
    //come foto_extra$logo_attributo_it$tipo_3 - e restringendo il pannello la riga restava larga,
    //con i pulsanti fuori dal bordo destro. Le parole troppo lunghe vanno a capo.
    _testoCheSiRestringe(elemento) {
        return elemento.css({ flex: '1 1 0', minWidth: '0', overflowWrap: 'anywhere', wordBreak: 'break-word' });
    },

    _bloccoBox(lettura, elenco, contesto = {}) {
        const blocco = $('<div></div>').css({ margin: '4px 0 8px 0', padding: '6px', border: '1px solid #ddd', borderRadius: '4px' });
        const datiBox = SchermataSegnalazioni._datiBox(lettura.box);
        //I20-1056, lotto 2: per ritrovare il box tornando dalla scheda, anche se nel frattempo e' stato rifatto.
        const chiave = Segnalazioni.chiaveBox(datiBox.idRec, datiBox.idLavRec);
        if (chiave != null) {
            blocco.attr('data-idrec', chiave);
        }

        //I20-1044: se non c'e' spazio, i pulsanti vanno a capo sotto il nome invece di uscire a destra.
        const testata = $('<div></div>').css({ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' });
        //I20-1211: con un filtro scelto, la gravita' delle sole segnalazioni mostrate.
        const mostrate = contesto.filtro == null ? lettura.voci : lettura.voci.filter(voce => SchermataSegnalazioni.voceNelFiltro(voce, contesto.filtro));
        testata.append(SchermataSegnalazioni._pallino(etichettaSegnalazioni.gravitaPeggiore(mostrate)));
        const nome = SchermataSegnalazioni._testoCheSiRestringe($('<span></span>')).css({ fontWeight: 'bold', flexBasis: '120px' });
        nome.append($('<span></span>').text("Box " + datiBox.meccanica));
        if (datiBox.codiceGruppo) {
            //I20-1056, lotto 2: il codice gruppo, abbreviato a schermo, si copia intero con un clic.
            const codice = $('<span></span>').text(SchermataSegnalazioni.codiciAbbreviati(datiBox.codiceGruppo))
                .attr('title', "Clicca per copiare: " + SchermataSegnalazioni.codiciAbbreviati(datiBox.codiceGruppo, Infinity))
                .css({ cursor: 'pointer', textDecoration: 'underline dotted', fontWeight: 'normal' })
                .on('click', () => {
                    SchermataSegnalazioni.copiaCodice(datiBox.codiceGruppo)
                        .then(() => {
                            //La conferma sta qui: un messaggio del Plugin finirebbe sotto il popup.
                            codice.css({ backgroundColor: '#c8e6c9' });
                            setTimeout(() => codice.css({ backgroundColor: '' }), 600);
                        })
                        .catch(e => console.error("Code SGN-04 Codice non copiato:", e));
                });
            nome.append($('<span></span>').text(" · gruppo "));
            nome.append(codice);
        }
        testata.append(nome);

        const vai = $('<button type="button"></button>').text("Vai al box").css({ flexShrink: '0' })
            .on('click', () => SchermataSegnalazioni.vaiAlBox(lettura.box, elenco));

        const ridisegna = () => SchermataSegnalazioni.riempi(elenco);
        testata.append(vai);
        testata.append(SchermataSegnalazioni._azioniTutte(lettura.box, ridisegna));
        blocco.append(testata);

        //I20-1056, lotto 2: la descrizione della referenza, in piccolo, abbreviata oltre due righe circa.
        const descrizione = SchermataSegnalazioni.descrizioneDelRecord(contesto.records, datiBox.idRec);
        if (descrizione !== "") {
            const breve = SchermataSegnalazioni.abbrevia(descrizione);
            const riga = $('<div></div>').text(breve)
                .css({ fontSize: '11px', color: '#666', marginTop: '2px', paddingLeft: '16px', maxHeight: '30px', overflow: 'hidden', overflowWrap: 'anywhere' });
            if (breve !== descrizione) {
                riga.attr('title', descrizione);
            }
            blocco.append(riga);
        }

        //I20-1211: fuori dal filtro scelto la riga non c'e'; l'indice resta quello del bollino.
        lettura.voci.forEach((voce, indice) => {
            if (contesto.filtro == null || SchermataSegnalazioni.voceNelFiltro(voce, contesto.filtro)) {
                blocco.append(SchermataSegnalazioni._rigaVoce(lettura.box, voce, indice, contesto, ridisegna));
            }
        });

        return blocco;
    },

    /// "Risolvi tutte" per un box, con la conferma dentro il popup: la conferma di Modali
    /// starebbe sotto. alCambio ridisegna chi la mostra (la schermata o la scheda ref).
    _azioniTutte(box, alCambio) {
        const azioniTutte = $('<span></span>').css({ flexShrink: '0' });
        const tutte = $('<button type="button"></button>').text("Risolvi tutte")
            .on('click', () => {
                azioniTutte.empty();
                azioniTutte.append($('<span></span>').text("Sicuro? ").css({ fontWeight: 'bold' }));
                azioniTutte.append($('<button type="button"></button>').text("Sì").on('click', () => {
                    Segnalazioni.risolviTutte(box);
                    alCambio();
                }));
                azioniTutte.append($('<button type="button"></button>').text("No").on('click', () => {
                    alCambio();
                }));
            });
        azioniTutte.append(tutte);
        return azioniTutte;
    },

    /// Una segnalazione del box, con "Risolvi". La stessa riga nella schermata e nella scheda ref
    /// (I20-1056, lotto 4): si risolve allo stesso modo da tutte e due.
    _rigaVoce(box, voce, indice, contesto, alCambio) {
        const riga = $('<div></div>').css({ display: 'flex', alignItems: 'flex-start', gap: '6px', marginTop: '4px', paddingLeft: '16px' });
        riga.append(SchermataSegnalazioni._pallinoVoce(voce, contesto).css({ marginTop: '3px' }));
        const testo = SchermataSegnalazioni._testoCheSiRestringe($('<span></span>'));
        if (voce.c) {
            testo.append($('<b></b>').text(voce.c + " "));
        }
        //I20-1056, lotto 2: le etichette degli elementi con il dizionario del cliente.
        testo.append($('<span></span>').text(SchermataSegnalazioni.traduciTesto(voce.t || "", contesto.traduzioni)));
        //Lotto 4: un bollino di prima del I20-1029 mostrava solo il codice o una frase breve, e
        //il messaggio intero non c'e'. Lo si dice, perche' il testo corto non sembri un errore.
        if (voce.vecchio) {
            testo.append($('<span></span>').text(" (bollino vecchio)").css({ color: '#777', fontStyle: 'italic' }));
        }
        riga.append(testo);
        //Una foto extra solo su alcune referenze del gruppo (FEX-01) si risolve in Foto extra.
        if (voce.v != null && voce.v.fotoExtraParziale) {
            riga.append($('<button type="button"></button>').text("Vai a Foto extra").css({ flexShrink: '0' })
                .on('click', () => SchermataSegnalazioni.vaiAFotoExtra(box, contesto)));
        }
        riga.append($('<button type="button"></button>').text("Risolvi").css({ flexShrink: '0' }).on('click', () => {
            //I20-1138: la selezione si guarda prima, perche' risolvere puo' rifare il gruppo del box.
            const eraSelezionato = SchermataSegnalazioni.eSelezionato(box);
            const dopo = Segnalazioni.risolviVoce(box, indice);
            SchermataSegnalazioni.seguiBoxRigruppato(box, dopo, eraSelezionato);
            alCambio(dopo);
        }));
        return riga;
    },

    /// Dalla segnalazione FEX-01 alla schermata Foto extra del box. Nella scheda ref ci si va subito;
    /// dalla schermata si seleziona il box, e la scheda che si apre va su Foto extra.
    vaiAFotoExtra(box, contesto) {
        if (typeof schedaRef === "undefined" || schedaRef == null) {
            return SchermataSegnalazioni._selezionaBox(box);
        }
        if (contesto != null && contesto.inScheda === true) {
            return schedaRef.vaiAFotoExtra();
        }
        schedaRef.apriSuFotoExtra = true;
        return SchermataSegnalazioni.vaiAlBox(box);
    },

    /// I20-1138: se il box e' la selezione corrente di InDesign (da solo).
    eSelezionato(box) {
        try {
            const selezione = typeof app !== "undefined" && app != null ? app.selection : null;
            return box != null && selezione != null && selezione.length === 1 && selezione[0] != null && selezione[0].id === box.id;
        }
        catch (e) {
            return false;
        }
    },

    /// I20-1138: "Risolvi" con altre segnalazioni nel box ridisegna il bollino, e il disegno rifa' il
    /// gruppo del box (Utility.addBollinoCustom): il gruppo nuovo ha un altro id. Se il box era
    /// selezionato, il ciclo degli eventi lo prendeva per una ref appena scelta e chiudeva tutte le
    /// finestre (EVENT_NEW_REF_SELECTED, Modali.closeAllModal), compresa questa. Qui il box nuovo si
    /// seleziona e il ciclo lo accetta come gia' visto, con la scheda ref che lo segue come in I20-1132
    /// (seguiBoxRicostruito). Un box non rifatto, non selezionato o non valido non tocca niente.
    seguiBoxRigruppato(prima, dopo, eraSelezionato) {
        try {
            if (!eraSelezionato || dopo == null || dopo === prima || !dopo.isValid) {
                return false;
            }
            if (typeof schedaRef !== "undefined" && schedaRef != null && typeof schedaRef.seguiBoxRicostruito === "function") {
                return schedaRef.seguiBoxRicostruito(dopo);
            }
            Utility.selezionaBox(dopo);
            if (typeof indesignEvents !== "undefined" && indesignEvents != null && typeof indesignEvents.accettaSelezione === "function") {
                indesignEvents.accettaSelezione([dopo.id]);
            }
            return true;
        }
        catch (e) {
            console.error("Code SGN-07 Box rifatto dopo Risolvi non seguito:", e);
            return false;
        }
    },

    /// I20-1056, lotto 4: le segnalazioni di un box per la scheda ref: "Risolvi tutte" e le righe,
    /// come nella schermata. alCambio rilegge e ridisegna dopo ogni risoluzione.
    elencoVociDelBox(box, voci, alCambio) {
        //I20-1211: anche nella scheda ref le segnalazioni dei filtri del cliente sono viola.
        const contesto = { traduzioni: SchermataSegnalazioni._traduzioni(), filtri: SchermataSegnalazioni.filtriDelCliente() };
        //"Vai a Foto extra" (FEX-01): nella scheda ref si va subito alla schermata.
        contesto.inScheda = true;
        const elenco = $('<div></div>');
        const azioni = $('<div></div>').css({ display: 'flex', justifyContent: 'flex-end' });
        azioni.append(SchermataSegnalazioni._azioniTutte(box, alCambio));
        elenco.append(azioni);
        (Array.isArray(voci) ? voci : []).forEach((voce, indice) => elenco.append(SchermataSegnalazioni._rigaVoce(box, voce, indice, contesto, alCambio)));
        return elenco;
    },

    /// I20-1116: centra la finestra di InDesign sulla selezione senza cambiare lo zoom: riassegnare
    /// lo zoom corrente la ricentra sugli oggetti selezionati. Se non riesce la selezione resta com'e'.
    /// La finestra e' quella del documento: con il pannello flottante sopra, il centro puo' cadere
    /// ancora sotto il Plugin; agganciato, la finestra e' lo spazio libero e il box si vede.
    centraSullaSelezione(finestra) {
        try {
            if (finestra == null) {
                return false;
            }
            const zoom = finestra.zoomPercentage;
            finestra.zoomPercentage = zoom;
            return true;
        }
        catch (e) {
            console.error("Code SGN-07 Vista non centrata sul box:", e);
            return false;
        }
    },

    /// Porta alla pagina del box e lo seleziona, come fa il Report Integrita'. false se non si puo'.
    _selezionaBox(box) {
        try {
            if (box.parentPage) {
                app.activeWindow.activePage = box.parentPage;
            }
            app.selection = [box];
            //I20-1116: la vista si centra sul box, che altrimenti puo' restare fuori o dietro il pannello.
            SchermataSegnalazioni.centraSullaSelezione(app.activeWindow);
            return true;
        }
        catch (e) {
            console.error("Code SGN-02 Box non raggiungibile:", e);
            messaggioUtente("Code SGN-02 Il box non si raggiunge: potrebbe essere stato tolto o spostato. Riapri le segnalazioni.", "warning", false, 5);
            return false;
        }
    },

    /// I20-1056, lotto 2: "Vai al box" apre la scheda ref del box in vista controllata, come il
    /// "Trova" del Report Integrita': menu bloccati, eventi fermi, si esce solo con la X. La
    /// schermata non si distrugge: si stacca dalla pagina e si rimette alla chiusura della scheda,
    /// riletta e posizionata sullo stesso box. Staccarla serve anche perche' la scheda apre i suoi
    /// popup con lo stesso id #popup, e chiudendoli toglierebbe la schermata nascosta.
    /// Riusa i pezzi della scheda dal report (ReportIntegrita, schedaRef), senza cambiarli.
    /// Un box senza DNA leggibile (finito dentro un altro gruppo) si seleziona soltanto.
    vaiAlBox(box, elenco = null) {
        if (SchermataSegnalazioni._schedaAperta != null) {
            return false;
        }

        //I20-1116, lotto 2: dalla colonna della vista affiancata si seleziona soltanto il box: la
        //scheda ref si apre a sinistra come per ogni selezione, con tutti i menu, e la colonna resta.
        //Basta che la colonna sia aperta: la schermata e' una sola, quindi il pulsante e' suo.
        //elenco.closest sulla colonna, in UXP, non la riconosceva, e si finiva nella vista controllata.
        if (VistaAffiancata.colonnaAperta(SchermataSegnalazioni.ID_COLONNA)) {
            return SchermataSegnalazioni._selezionaBox(box);
        }

        let dna = null;
        try {
            dna = Utility.getDnaOfBox(box);
        }
        catch (e) {
            dna = null;
        }
        const schedaDisponibile = typeof schedaRef !== "undefined" && typeof ReportIntegrita !== "undefined";
        if (dna == null || elenco == null || !schedaDisponibile) {
            const selezionato = SchermataSegnalazioni._selezionaBox(box);
            if (selezionato && dna == null) {
                messaggioUtente("Code SGN-03 Il box non ha un dna leggibile: e' selezionato, ma la scheda non si puo' aprire", "warning", false, 5);
            }
            return false;
        }

        //Fermi prima di selezionare: altrimenti la selezione aprirebbe la scheda per conto suo.
        SchermataSegnalazioni._eventiFermi(true);
        if (!SchermataSegnalazioni._selezionaBox(box)) {
            SchermataSegnalazioni._eventiFermi(false);
            return false;
        }

        let pagina = null;
        try {
            pagina = box.parentPage != null ? box.parentPage.name : null;
        }
        catch (e) {
            pagina = null;
        }

        const popup = elenco.closest("#popup");
        SchermataSegnalazioni._schedaAperta = {
            box: box,
            elenco: elenco,
            popup: popup,
            idRec: dna.idRec,
            //TASK-22d7fad2: 0 se il box non e' un derivato.
            idLavRec: parseInt(dna.idLavRec) > 0 ? parseInt(dna.idLavRec) : 0,
            //Per ritrovare il box se la scheda lo rifa': la forma che il Report Integrita' sa leggere.
            record: { codiceGruppo: dna.codice_gruppo, elementoMappa: { idRec: dna.idRec, idLavRec: parseInt(dna.idLavRec) > 0 ? parseInt(dna.idLavRec) : 0, pagina: pagina } },
            timer: null,
            riaggancioInCorso: false
        };

        popup.detach();

        $("#refImage").show();
        SchermataSegnalazioni._creaChiusuraScheda();
        ReportIntegrita._applicaBloccoSchedaDalReport();

        showLoading("Caricamento scheda REF");
        schedaRef.apertaDalReport = true;
        schedaRef.setInvalidated(false);
        schedaRef.initSchedaRef(ReportIntegrita._refPerSchedaDalReport(box, dna));

        //initSchedaRef libera gli eventi uscendo: si riaffermano qui e a ogni giro del vigilante.
        ReportIntegrita._applicaBloccoSchedaDalReport();
        SchermataSegnalazioni._schedaAperta.timer = setInterval(
            () => SchermataSegnalazioni._vigilaScheda(), SchermataSegnalazioni.INTERVALLO_VIGILANZA_SCHEDA);
        return true;
    },

    _eventiFermi(fermi) {
        if (typeof indesignEvents !== "undefined" && indesignEvents != null && typeof indesignEvents.setBusy === "function") {
            indesignEvents.setBusy(fermi);
        }
    },

    /// La X della scheda aperta dalla schermata: l'unica via d'uscita, come dal Report Integrita'.
    _creaChiusuraScheda() {
        $("#chiudiSchedaDalleSegnalazioni").remove();

        const testata = $("#referenza");
        testata.css("display", "flex");
        testata.css("align-items", "center");
        testata.css("justify-content", "space-between");

        const bottone = $('<div id="chiudiSchedaDalleSegnalazioni">✕</div>');
        bottone.css("color", "white");
        bottone.css("cursor", "pointer");
        bottone.css("padding", "0px 10px");
        bottone.css("font-size", "14px");
        bottone.on("click", () => SchermataSegnalazioni.chiudiScheda());
        testata.append(bottone);

        const elemento = document.getElementById("chiudiSchedaDalleSegnalazioni");
        if (elemento != null && typeof Tooltip !== "undefined") {
            Tooltip.impostaTooltip(elemento, "Chiudi la scheda e torna alle segnalazioni");
        }
    },

    /// Reimpagina e cambi strutturali rifanno il box: la scheda si ripunta sul box nuovo, cercato
    /// per codice gruppo come fa il Report Integrita'. Se non c'e' piu', si torna alla schermata.
    _vigilaScheda() {
        const stato = SchermataSegnalazioni._schedaAperta;
        if (stato == null) {
            return;
        }

        ReportIntegrita._applicaBloccoSchedaDalReport();

        if (stato.riaggancioInCorso) {
            return;
        }

        if (!schedaRef.serveRiaggancioDalReport(stato.box)) {
            //I20-1074: deselezionare il box vale come la X: si torna alla schermata.
            if (ReportIntegrita._deselezionatoDaChiudere(stato)) {
                SchermataSegnalazioni.chiudiScheda();
            }
            return;
        }

        stato.riaggancioInCorso = true;
        const box = ReportIntegrita._resolveBoxByCodiceGruppo(stato.record);
        const dna = box != null ? Utility.getDnaOfBox(box) : null;
        if (box == null || dna == null) {
            messaggioUtente("Code SGN-05 Il box non e' piu' in pagina: la scheda si chiude e si torna alle segnalazioni", "warning", false, 6);
            stato.riaggancioInCorso = false;
            SchermataSegnalazioni.chiudiScheda();
            return;
        }

        try {
            app.selection = [box];
        }
        catch (e) {
            console.error("Errore selezione del box rifatto:", e);
        }
        schedaRef.setBusy(false);
        schedaRef.setInvalidated(false);
        stato.box = box;

        showLoading("Ricarico la scheda sul box rifatto");
        schedaRef.initSchedaRef(ReportIntegrita._refPerSchedaDalReport(box, dna));
        stato.riaggancioInCorso = false;
        ReportIntegrita._applicaBloccoSchedaDalReport();
    },

    /// La X: la scheda si chiude e torna la schermata, riletta - nella scheda il box puo' essere
    /// stato rifatto o risolto - e posizionata sullo stesso box.
    chiudiScheda() {
        const stato = SchermataSegnalazioni._schedaAperta;
        if (stato == null) {
            return;
        }
        //Una volta sola: la X si puo' premere due volte, e il vigilante puo' arrivarci insieme.
        SchermataSegnalazioni._schedaAperta = null;
        if (stato.timer != null) {
            clearInterval(stato.timer);
        }

        $("#chiudiSchedaDalleSegnalazioni").remove();
        ReportIntegrita._terminaSchedaDalReport();
        SchermataSegnalazioni._eventiFermi(false);

        $("body").append(stato.popup);
        CampiARiposo.tuttiARiposo();
        SchermataSegnalazioni.riempi(stato.elenco);
        setTimeout(() => SchermataSegnalazioni._evidenziaBox(stato.elenco, stato.idRec, stato.idLavRec), 50);
    },

    /// Porta sotto gli occhi il blocco del box e lo evidenzia per un momento. Il ridisegno riparte
    /// dall'alto, e un box che non si vede sembra sparito.
    _evidenziaBox(elenco, idRec, idLavRec = 0) {
        const chiave = Segnalazioni.chiaveBox(idRec, idLavRec);
        if (chiave == null) {
            return;
        }
        try {
            const blocco = elenco.find('[data-idrec="' + chiave + '"]').first();
            const elemento = blocco.get(0);
            const contenitore = elenco.parent().get(0);
            if (elemento == null || contenitore == null) {
                return;
            }
            const scarto = elemento.getBoundingClientRect().top - contenitore.getBoundingClientRect().top;
            contenitore.scrollTop = Math.max(0, contenitore.scrollTop + scarto - 20);
            blocco.css({ outline: '2px solid #ef6c00' });
            setTimeout(() => blocco.css({ outline: '' }), 2500);
        }
        catch (e) {
            //non posizionata: la schermata c'e' comunque
        }
    }
};

module.exports = SchermataSegnalazioni;
