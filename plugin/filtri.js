const InddEvents = require('./events');
//I20-1031: i conti della barra orizzontale della griglia, gli stessi del Report Integrita' e della Home.
const barraScorrimento = require('./reportIntegrita/barraScorrimento');
//I20-1181: l'altezza della griglia dallo spazio vero, come la lista della Home.
const AltezzaScorrimento = require('./altezzaScorrimento');
const FuoriVolantino = require('./fuoriVolantino');
//Lo stesso modulo che indexNew.js dichiara come Menu: qui serve anche sotto Node, per i test.
const Menu = require('./menu');

/// I20-1002: i filtri di pagina del volantino.
///
/// Ogni pagina ha un insieme di criteri che dicono QUALI REFERENZE ci vanno: questo file li
/// costruisce, li salva, li applica e li sposta da una pagina all'altra.
///
/// Funziona solo per il Volantino: visualizzaHomePageFiltri esce subito se il tipo di
/// lavorazione non e' 1, perche' nei PoP i filtri di pagina non esistono.
///
/// Lo stato non sta qui ma in Filtri.json, nella cartella di lavorazione, con una voce per
/// pagina: i criteri, se e' attiva, se e' bloccata.
const filtri = {

    /// I20-1043: la ricerca del campo di testo parte quando l'operatore smette di scrivere.
    /// Partiva a ogni tasto, e ogni giro costava circa 1,1 s a pannello bloccato (misurati
    /// durante I20-1043): scrivendo a velocita' normale i giri si accodavano, fino a sei insieme,
    /// e la lista si aggiornava secondi dopo.
    RITARDO_RICERCA_TESTO_MS: 300,

    /// Vero per un campo dei filtri dichiarato data con orario (isData e conOrario nei campiFiltro
    /// del cliente): il criterio chiede anche l'orario e confronta al minuto.
    campoConOrario(campoAssociato) {
        return campoAssociato != null && campoAssociato.conOrario === true;
    },

    /// Un valore di un campo data con orario come numero confrontabile al minuto (i secondi si
    /// perdono), o null se non e' una data. Senza orario vale la mezzanotte.
    minutoConfrontabile(valore) {
        const parti = Menu.separaDataOra(valore);
        if (!parti.data) {
            return null;
        }
        const [giorno, mese, anno] = parti.data.split('/').map((v) => parseInt(v, 10));
        const [ore, minuti] = (parti.orario || '00:00').split(':').map((v) => parseInt(v, 10));
        const minuto = Date.UTC(anno, mese - 1, giorno, ore, minuti);
        return Number.isNaN(minuto) ? null : minuto;
    },

    _ricercheTesto: new Map(),

    /// Rimanda esegui di RITARDO_RICERCA_TESTO_MS, annullando quella gia' in attesa per la
    /// stessa chiave (il campo). esegui riceve una funzione che dice se la ricerca e' ancora
    /// l'ultima chiesta per quel campo: se nel frattempo l'operatore ha scritto ancora, il
    /// risultato non va disegnato. orologio serve ai test; di norma sono setTimeout e clearTimeout.
    programmaRicercaTesto(chiave, esegui, orologio = null) {
        const tempo = orologio || { setTimeout: setTimeout, clearTimeout: clearTimeout };
        const ricerche = filtri._ricercheTesto;
        const precedente = ricerche.get(chiave);
        if (precedente != null && precedente.timer != null) {
            tempo.clearTimeout(precedente.timer);
        }

        const numero = (precedente != null ? precedente.numero : 0) + 1;
        const voce = { numero: numero, timer: null };
        voce.timer = tempo.setTimeout(function () {
            voce.timer = null;
            esegui(function () {
                const attuale = ricerche.get(chiave);
                return attuale != null && attuale.numero === numero;
            });
        }, filtri.RITARDO_RICERCA_TESTO_MS);
        ricerche.set(chiave, voce);
        return numero;
    },

    /// I20-1043: per quanto la lista degli impaginati si riusa nella ricerca, invece di chiederla
    /// al server a ogni ricerca.
    RIUSO_IMPAGINATI_MS: 10000,

    _impaginatiInMemoria: null,

    /// Vero se la lista in memoria e' dello stesso kit e ha meno di RIUSO_IMPAGINATI_MS.
    impaginatiRiusabili(inMemoria, kit, ora) {
        return inMemoria != null && inMemoria.kit === kit &&
            ora - inMemoria.quando >= 0 && ora - inMemoria.quando < filtri.RIUSO_IMPAGINATI_MS;
    },

    /// Gli impaginati per ricercaFiltro. Una lista non scaricata non si tiene: la ricerca
    /// dopo ci riprova. Come prima, in errore la ricerca prosegue con una lista vuota.
    async impaginatiPerRicerca(ora = Date.now()) {
        const kit = typeof idKitLavorazione !== "undefined" ? idKitLavorazione : null;
        if (filtri.impaginatiRiusabili(filtri._impaginatiInMemoria, kit, ora)) {
            return filtri._impaginatiInMemoria.lista;
        }

        const lista = await Utility.getListaCodiciImpaginati({ nullSeFallisce: true });
        if (lista == null) {
            filtri._impaginatiInMemoria = null;
            return [];
        }
        filtri._impaginatiInMemoria = { kit: kit, quando: ora, lista: lista };
        return lista;
    },

    /// I20-1031: le presenze impaginate di Menabo/getListaImpaginati raggruppate per pagina, una
    /// per box: { "5": [ { codiceGruppo, idRec, nomePagina }, ... ] }. Le voci senza pagina non
    /// appartengono a nessuna riga della griglia e si scartano.
    impaginatiPerPagina(lista) {
        const perPagina = {};
        (Array.isArray(lista) ? lista : []).forEach(elemento => {
            if (elemento == null || elemento.nomePagina == null || String(elemento.nomePagina) === "") {
                return;
            }
            const pagina = String(elemento.nomePagina);
            if (perPagina[pagina] == null) {
                perPagina[pagina] = [];
            }
            perPagina[pagina].push(elemento);
        });
        return perPagina;
    },

    /// I20-1031: la cella "Impaginate" di una pagina nella griglia del Menabo'. Il numero su fondo
    /// bianco, e cliccandolo l'elenco dei box; "Nessuna" su fondo grigio se non ce ne sono; "?"
    /// se Istanta non ha risposto (impaginatiPerPagina null), per non far passare per vuota una
    /// pagina che non si e' potuta controllare.
    cellaImpaginati(impaginatiPerPagina, nomePagina) {
        const stile = { height: '30px', width: '10%', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' };

        if (impaginatiPerPagina == null) {
            return $('<div></div>')
                .css(Object.assign({}, stile, { backgroundColor: 'lightgrey' }))
                .attr('title', 'Impaginati non disponibili: Istanta non ha risposto')
                .append($('<span></span>').text('?').css({ color: 'black' }));
        }

        const impaginati = impaginatiPerPagina[String(nomePagina)] || [];
        if (impaginati.length === 0) {
            return $('<div></div>')
                .css(Object.assign({}, stile, { backgroundColor: 'lightgrey' }))
                .append($('<span></span>').text('Nessuna').css({ color: 'black' }));
        }

        return $('<div></div>')
            .css(Object.assign({}, stile, { cursor: 'pointer', backgroundColor: 'white' }))
            .append($('<span></span>').text('' + impaginati.length).css({ color: 'black' }))
            .on('click', () => filtri.mostraImpaginatiPagina(nomePagina, impaginati));
    },

    //I20-1031: la barra di scorrimento orizzontale della griglia del Menabo'. E' la replica di quella
    //dei Nuovi del Report Integrita' (reportIntegrita/pannelli.js, I20-981) e di quella della lista
    //dei tracciati (indexNew.js, I20-1035): stessi pezzi, stessi stili, stessi conti di
    //barraScorrimento. In UXP la griglia non scorre in orizzontale in nessun modo nativo, cosi'
    //intestazione e righe si spostano con un margine negativo. Le differenze sono solo quelle della
    //griglia: si spostano #filtriIntestazioneGriglia e #filtriRigheGriglia insieme, e la barra
    //rinasce a ogni ridisegno, ma lo spostamento resta.
    PASSO_SCORRIMENTO_GRIGLIA: 160,

    //Le larghezze minime delle colonne in pixel, nell'ordine: Ordine, Pagina, Filtri, Griglia,
    //Limite, N. ref, Impaginate, Ref. Avanzate, Ref. Escluse, Data Conteggio. In collaudo, con le
    //sole proporzioni, le colonne erano di circa 50 px, i testi andavano a capo e le intestazioni
    //si sovrapponevano; ai primi minimi l'operatore ha chiesto 10 px in meno per colonna.
    MINIMI_COLONNE_GRIGLIA: [50, 50, 60, 80, 50, 110, 90, 110, 110, 120],

    /// Le larghezze delle colonne in pixel per la larghezza visibile data, con la regola della
    /// lista della Home: se ai loro minimi le colonne non ci stanno restano ai minimi, e la barra le
    /// fa scorrere; se ci stanno si allargano in proporzione fino a riempire lo spazio, e la barra
    /// non serve. L'ultima colonna prende i pixel che gli arrotondamenti lasciano, cosi' la somma e'
    /// esattamente lo spazio. Null se non c'e' una larghezza da cui partire (scheda nascosta).
    larghezzeColonneGriglia(visibile, minimi) {
        if (!(visibile > 0) || !Array.isArray(minimi) || minimi.length === 0) {
            return null;
        }

        const somma = minimi.reduce((totale, minimo) => totale + minimo, 0);
        if (somma >= visibile) {
            return minimi.slice();
        }

        const larghezze = minimi.map(minimo => Math.floor(minimo * visibile / somma));
        larghezze[larghezze.length - 1] += Math.floor(visibile) - larghezze.reduce((totale, larghezza) => totale + larghezza, 0);
        return larghezze;
    },

    /// I20-1031: al ridimensionamento del pannello, come onResizeTab1Tracciato per la lista della
    /// Home. Le larghezze si ricalcolano sullo spazio nuovo e la barra si rimette in accordo:
    /// senza, restava con i numeri vecchi e al primo clic spariva per sempre. La chiama
    /// onresizeWindow, prima di dare l'altezza alla griglia.
    aggiornaBarraGriglia() {
        const righe = document.getElementById("filtriRigheGriglia");
        if (righe == null) {
            return;
        }

        filtri._applicaLarghezzeGriglia(document.getElementById("filtriIntestazioneGriglia"), righe);
        filtri._scorriGriglia(filtri.statoBarraGriglia, filtri.statoBarraGriglia.spostamento || 0);
    },

    /// In UXP una larghezza in percentuale oltre il 100% non allarga la griglia, e le celle di una
    /// riga flex si restringono per starci: con la sola percentuale le colonne venivano strette
    /// come se fossero nove, e la barra non serviva mai. Come il Report Integrita', qui le
    /// larghezze si scrivono in pixel, su ogni cella, e le celle non si possono restringere.
    /// Intestazione e righe ricevono gli stessi pixel, cosi' le colonne restano allineate.
    _applicaLarghezzeGriglia(intestazione, righe) {
        if (righe == null || righe.parentNode == null) {
            return;
        }

        const larghezze = filtri.larghezzeColonneGriglia(righe.parentNode.clientWidth, filtri.MINIMI_COLONNE_GRIGLIA);
        if (larghezze == null) {
            return;
        }

        //La larghezza totale resta nello stato della barra: e' il contenuto da scorrere. Misurarla
        //subito dopo averla scritta non funziona, UXP restituisce ancora quella di prima (provato
        //in console: la barra restava nascosta con 930 px di colonne su 499 visibili). Il Report
        //Integrita' fa lo stesso con state.larghezzaTotale.
        filtri.statoBarraGriglia.larghezzaTotale = larghezze.reduce((somma, larghezza) => somma + larghezza, 0);
        const totale = filtri.statoBarraGriglia.larghezzaTotale + "px";
        //Con jQuery, come il resto della griglia: in UXP e' la strada gia' provata.
        const applicaAllaRiga = (riga) => {
            $(riga).css({ width: totale });
            $(riga).children().each((c, cella) => {
                if (c < larghezze.length) {
                    $(cella).css({ width: larghezze[c] + "px", minWidth: larghezze[c] + "px", maxWidth: larghezze[c] + "px", flexShrink: "0" });
                }
            });
        };

        $(righe).css({ width: totale });
        $(righe).children().each((r, riga) => applicaAllaRiga(riga));

        if (intestazione != null) {
            applicaAllaRiga(intestazione);
        }
    },
    statoBarraGriglia: { barra: null, traccia: null, cursore: null, spostamento: 0, trascinamento: null, larghezzaTotale: 0, altezzaMisurata: 0 },
    _trascinamentoBarraGrigliaAttivo: false,

    /// Costruisce la barra, come _crBarraScorrimentoNuovi: freccia, traccia con il cursore, freccia.
    /// Frecce e traccia con il click, il cursore con il trascinamento. Lo spostamento non si azzera:
    /// la griglia si ridisegna a ogni cambio di filtro, e l'operatore non deve ritrovarsi all'inizio.
    _crBarraScorrimentoGriglia(state) {
        const barra = document.createElement("div");
        barra.style.display = "flex";
        barra.style.alignItems = "center";
        barra.style.gap = "4px";
        barra.style.flexShrink = "0";
        barra.style.padding = "4px 0 0 0";
        barra.style.width = "97%";

        const indietro = filtri._crFrecciaScorrimentoGriglia("‹", "Sposta la tabella verso sinistra");
        const avanti = filtri._crFrecciaScorrimentoGriglia("›", "Sposta la tabella verso destra");

        const traccia = document.createElement("div");
        traccia.style.position = "relative";
        traccia.style.flex = "1 1 auto";
        traccia.style.height = "12px";
        traccia.style.minWidth = "0";
        traccia.style.backgroundColor = "#e6e6e6";
        traccia.style.borderRadius = "6px";
        traccia.style.cursor = "pointer";
        Tooltip.impostaTooltip(traccia, "Clicca o trascina per scorrere le colonne");

        const cursore = document.createElement("div");
        cursore.style.position = "absolute";
        cursore.style.top = "0";
        cursore.style.left = "0";
        cursore.style.height = "12px";
        cursore.style.width = "40px";
        cursore.style.backgroundColor = "#8a8a8a";
        cursore.style.borderRadius = "6px";
        cursore.style.cursor = "grab";

        traccia.appendChild(cursore);

        barra.appendChild(indietro);
        barra.appendChild(traccia);
        barra.appendChild(avanti);

        state.barra = barra;
        state.traccia = traccia;
        state.cursore = cursore;
        state.trascinamento = null;

        indietro.addEventListener("click", () => filtri._scorriGriglia(state, state.spostamento - filtri.PASSO_SCORRIMENTO_GRIGLIA));
        avanti.addEventListener("click", () => filtri._scorriGriglia(state, state.spostamento + filtri.PASSO_SCORRIMENTO_GRIGLIA));

        traccia.addEventListener("click", (evento) => {
            //Il clic sul cursore lo prende il cursore: qui arriva solo il clic sulla traccia.
            if (evento?.target === cursore) {
                return;
            }

            const misure = filtri._misureScorrimentoGriglia(state);
            const posizione = filtri._posizioneNellaTracciaGriglia(evento, traccia);

            filtri._scorriGriglia(state, barraScorrimento.spostamentoDaClic(
                posizione, misure.contenuto, misure.visibile, misure.traccia));
        });

        //Terzo strato: il trascinamento. Se questi eventi non arrivano, restano frecce e traccia.
        cursore.addEventListener("mousedown", (evento) => {
            const misure = filtri._misureScorrimentoGriglia(state);

            state.trascinamento = {
                partenzaX: evento?.clientX || 0,
                spostamentoIniziale: state.spostamento,
                misure: misure
            };

            cursore.style.cursor = "grabbing";
        });

        filtri._abilitaTrascinamentoBarraGriglia();

        return barra;
    },

    /// Il pulsante di una freccia, con il suo tooltip.
    _crFrecciaScorrimentoGriglia(simbolo, descrizione) {
        const freccia = document.createElement("button");
        freccia.type = "button";
        freccia.textContent = simbolo;
        freccia.style.height = "16px";
        freccia.style.minWidth = "18px";
        freccia.style.padding = "0";
        freccia.style.lineHeight = "1";
        freccia.style.cursor = "pointer";
        freccia.style.flexShrink = "0";
        Tooltip.impostaTooltip(freccia, descrizione);
        return freccia;
    },

    /// Il trascinamento si ascolta una volta sola sul documento: il mouse esce dal cursore
    /// quasi subito, e se ascoltassimo solo lui il movimento si perderebbe.
    _abilitaTrascinamentoBarraGriglia() {
        if (filtri._trascinamentoBarraGrigliaAttivo) {
            return;
        }

        filtri._trascinamentoBarraGrigliaAttivo = true;

        $(document).on("mousemove", function (evento) {
            const state = filtri.statoBarraGriglia;
            if (state == null || state.trascinamento == null) {
                return;
            }

            const misure = state.trascinamento.misure;
            const pixel = (evento?.clientX || 0) - state.trascinamento.partenzaX;

            filtri._scorriGriglia(state, barraScorrimento.spostamentoDaTrascinamento(
                state.trascinamento.spostamentoIniziale, pixel,
                misure.contenuto, misure.visibile, misure.traccia));
        });

        $(document).on("mouseup", function () {
            const state = filtri.statoBarraGriglia;
            if (state == null || state.trascinamento == null) {
                return;
            }

            state.trascinamento = null;
            if (state.cursore != null) {
                state.cursore.style.cursor = "grab";
            }
        });
    },

    /// Le misure si leggono adesso: il contenuto e' la larghezza delle righe (110%), il visibile
    /// quella dell'involucro che le taglia.
    _misureScorrimentoGriglia(state) {
        let contenuto = 0;
        let visibile = 0;
        let traccia = 0;

        try {
            const righe = document.getElementById("filtriRigheGriglia");
            //I20-1031: la larghezza calcolata delle colonne, come nel Report; la misura solo se manca.
            contenuto = state?.larghezzaTotale || righe?.scrollWidth || 0;
            visibile = righe?.parentNode?.clientWidth || 0;
            traccia = state?.traccia?.clientWidth || 0;
        }
        catch (err) {
            console.error("Misure della barra non disponibili:", err);
        }

        return {
            contenuto: contenuto,
            visibile: visibile,
            traccia: traccia
        };
    },

    /// Dove e' caduto il clic, in pixel dall'inizio della traccia.
    _posizioneNellaTracciaGriglia(evento, traccia) {
        try {
            const rettangolo = traccia.getBoundingClientRect();
            return (evento?.clientX || 0) - (rettangolo?.left || 0);
        }
        catch (err) {
            return 0;
        }
    },

    /// Sposta intestazione e righe insieme, dello stesso margine, e aggiorna il cursore.
    _scorriGriglia(state, spostamento) {
        const righe = document.getElementById("filtriRigheGriglia");
        const intestazione = document.getElementById("filtriIntestazioneGriglia");
        if (state == null || righe == null) {
            return;
        }

        const misure = filtri._misureScorrimentoGriglia(state);

        state.spostamento = barraScorrimento.limitaSpostamento(spostamento, misure.contenuto, misure.visibile);
        righe.style.marginLeft = "-" + state.spostamento + "px";
        if (intestazione != null) {
            intestazione.style.marginLeft = "-" + state.spostamento + "px";
        }

        filtri._aggiornaCursoreGriglia(state, misure);
    },

    /// L'altezza che la barra occupa sotto la griglia, zero se non c'e' o e' nascosta. La toglie
    /// adattaAltezzaGriglia dall'altezza di #filtriBodyGriglia: senza, griglia e barra insieme non
    /// starebbero in #contenitoreTab, che mostrerebbe una seconda barra verticale (I20-1181).
    ///
    /// I20-1181: la barra appena creata misura 0 anche se si vede. In quel caso vale l'ultima
    /// altezza misurata, e prima di ogni misura ALTEZZA_BARRA_GRIGLIA_PREVISTA: contarla 0 faceva
    /// sbordare la scheda.
    altezzaBarraGriglia() {
        const barra = filtri.statoBarraGriglia.barra;
        if (barra == null || barra.style.display === "none") {
            return 0;
        }

        try {
            const altezza = Math.ceil(barra.getBoundingClientRect().height || 0);
            if (altezza > 0) {
                filtri.statoBarraGriglia.altezzaMisurata = altezza;
                return altezza;
            }
        }
        catch (err) {
        }

        return filtri.statoBarraGriglia.altezzaMisurata || filtri.ALTEZZA_BARRA_GRIGLIA_PREVISTA;
    },

    /// I20-1181: l'altezza della barra misurata sul pannello (traccia di I20-1181), finche' non se
    /// ne misura una.
    ALTEZZA_BARRA_GRIGLIA_PREVISTA: 32,

    /// I20-1181: l'altezza con cui nasce la griglia a ogni ridisegno: quella che aveva prima, cosi'
    /// non lampeggia, e la prima volta il minimo di AltezzaScorrimento. Nasceva sempre di 400 px: su
    /// un pannello basso la scheda sbordava finche' adattaAltezzaGriglia non la ricalcolava, e
    /// #contenitoreTab mostrava la sua barra verticale. Crescendo fino allo spazio non sborda mai.
    altezzaInizialeGriglia(grigliaPrecedente) {
        const precedente = grigliaPrecedente != null && grigliaPrecedente.style != null ? parseFloat(grigliaPrecedente.style.height) : NaN;
        return (precedente > 0 ? Math.floor(precedente) : AltezzaScorrimento.MINIMO) + "px";
    },

    /// I20-1181: quante volte, al massimo, l'altezza si riprova dopo la prima, e ogni quanto.
    RIPROVE_ALTEZZA_GRIGLIA: 3,
    RITARDO_ALTEZZA_GRIGLIA_MS: 100,

    /// I20-1181: da' a #filtriBodyGriglia lo spazio che resta in #contenitoreTab dalla sua cima,
    /// meno la barra orizzontale, come onResizeTab1Tracciato fa con la lista della Home. Prima era
    /// l'altezza del contenitore meno costanti e misure prese altrove.
    ///
    /// La barra appena creata misura 0 (traccia sul pannello: griglia di 418 px, barra di 32 px
    /// misurata 0, contenuto di 516 px in un contenitore di 489): la griglia veniva alta quanto la
    /// barra in piu', e #contenitoreTab mostrava la sua barra verticale accanto a quella della
    /// griglia. Per questo l'altezza si riprova RIPROVE_ALTEZZA_GRIGLIA volte, a distanza di
    /// RITARDO_ALTEZZA_GRIGLIA_MS, mentre il pannello si assesta: nella traccia la barra aveva la
    /// sua altezza 300 ms dopo. orologio serve ai test; di norma e' setTimeout.
    adattaAltezzaGriglia(orologio = null, riprove = filtri.RIPROVE_ALTEZZA_GRIGLIA) {
        filtri.aggiornaBarraGriglia();

        const altezza = AltezzaScorrimento.fissaAltezza(document.getElementById("contenitoreTab"), document.getElementById("filtriBodyGriglia"),
            { margine: AltezzaScorrimento.MARGINE + filtri.altezzaBarraGriglia() });

        //Senza misure (scheda nascosta) non c'e' niente da riprovare: la riapertura ricalcola.
        if (altezza != null && riprove > 0) {
            const tempo = orologio || { setTimeout: setTimeout };
            tempo.setTimeout(() => filtri.adattaAltezzaGriglia(orologio, riprove - 1), filtri.RITARDO_ALTEZZA_GRIGLIA_MS);
        }
        return altezza;
    },

    /// Mostra o nasconde la barra e mette il cursore dove dice lo spostamento.
    _aggiornaCursoreGriglia(state, misure) {
        if (state == null || state.cursore == null) {
            return;
        }

        const m = misure || filtri._misureScorrimentoGriglia(state);
        const serve = barraScorrimento.serveLaBarra(m.contenuto, m.visibile);

        if (state.barra != null) {
            //Se le colonne ci stanno tutte, la barra non ha niente da fare e sparisce.
            //Finche' le misure non sono disponibili la si lascia, altrimenti lampeggerebbe.
            state.barra.style.display = (m.visibile > 0 && !serve) ? "none" : "flex";
        }

        const geometria = barraScorrimento.geometriaCursore(
            state.spostamento, m.contenuto, m.visibile, m.traccia);

        state.cursore.style.width = geometria.larghezza + "px";
        state.cursore.style.left = geometria.sinistra + "px";
    },

    /// I20-1031: l'elenco dei box impaginati di una pagina, in un popup: il codice gruppo e
    /// l'idRec, perche' lo stesso codice puo' stare in pagina con due presenze diverse.
    mostraImpaginatiPagina(nomePagina, impaginati) {
        const elenco = $('<div></div>').css({ width: '100%', color: 'black', fontSize: '13px' });
        impaginati.forEach(elemento => {
            const testo = elemento.codiceGruppo + (elemento.idRec != null ? " (idRec " + elemento.idRec + ")" : "") + (elemento.derivato ? " - derivato" : "");
            elenco.append($('<div></div>').text(testo).css({ padding: '2px 0', borderBottom: '1px solid #ddd' }));
        });

        Modali.popup("Box impaginati a pagina " + nomePagina + ": " + impaginati.length, elenco);
    },
    paginaFiltro:0,

    /// La schermata dei filtri. Se Filtri.json non c'e' lo crea con la struttura vuota.
    /// TASK-d8441296: il disegno sta in _disegnaHomePageFiltri. Qui "Lettura filtri in corso..." si toglie
    /// sempre: un errore va nel riquadro dei messaggi e nel log della lavorazione, invece di lasciare il
    /// pannello fermo sulla scritta con l'errore solo nella console.
    async visualizzaHomePageFiltri(){
        if(ficoProcess.getTipoLavorazioneCorrente() != 1){
            return;
        }
        try {
            await filtri._disegnaHomePageFiltri();
        }
        catch (e) {
            console.error("Code FLT-31 Menabo' dei filtri non letto:", e);
            messaggioUtente("Code FLT-31 Menabo' dei filtri non letto: " + e, "error");
        }
        finally {
            hideLoading();
        }
    },

    /// Il disegno della schermata dei filtri; lo chiama solo visualizzaHomePageFiltri, che toglie la
    /// scritta di caricamento e riporta l'errore.
    async _disegnaHomePageFiltri(){
        showLoading("Lettura filtri in corso...");
        await Utility.sleep(10);
        //}

    //    setTimeout(function () {
    //     if (!fineFlag)
    //         {
                
    //         }, 10);
            
        let me1 = filtri;
        const pagine = docInLavorazione.pages.everyItem().getElements();
        //controlliamo che il file Filtri.json esista, se non esiste lo creiamo con la struttura
        //{
        //     "source": [
        //         {
        //             "pagina": 0,
        //             "filtri": [],
        //             "active": true,
        //             "blocco": false,
        //             "limite": 0,
        //         }
        //     ]
        // }

        //TASK-11da31cc: prima i filtri seguono le pagine aggiunte, anche se aggiunte a Plugin chiuso.
        //TASK-d8441296: anche eliminate o spostate; per una pagina eliminata con filtri si chiede.
        await filtri.allineaAllePagineDelDocumento();

        var ObjFiltri = readFile(filtri.getNomeFileFiltriJson());


        if (!ObjFiltri) {
            ObjFiltri = {
                source: []
            };
            //creiamo l'oggetto con le pagine
            for (let i = 0; i < pagine.length; i++) {
                ObjFiltri.source.push({
                    pagina: pagine[i].name,
                    filtri: [],
                    active: true,
                    blocco: false,
                    limite: 0,
                });
            }
            //scriviamo il file
            //fs.writeFileSync(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));
        }

        
        for (let i = 0; i < pagine.length; i++) {
            //controlliamo se la pagina è già presente in ObjFiltri.source, se non lo è la aggiungiamo
            if (!ObjFiltri.source.some(item => item.pagina === pagine[i].name)) {
                ObjFiltri.source.push({
                    pagina: pagine[i].name,
                    filtri: [],
                    active: true,
                    blocco: false,
                    limite: 0,
                });
            }
        }

        //ordiniamo per pagina
        ObjFiltri.source.sort((a, b) => a.pagina - b.pagina);
        //scriviamo il file
        Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));
        

        // svuotiamo filtriBody
        let scrollTop = $('#filtriBodyGriglia').length ? $('#filtriBodyGriglia').scrollTop() : 0;
        const altezzaIniziale = filtri.altezzaInizialeGriglia(document.getElementById("filtriBodyGriglia"));
        $('#filtriBody').empty();
        // adesso in pagina creeremo un header con i seguenti campi
        // Ordine, Pagina, Filtri, Griglia, Limite, N. ref (10%), Impaginate (10%), Ref. Avanzate (13%), Ref. Escluse (13%), Data Conteggio (14%).
        // I20-1031: con la colonna Impaginate le larghezze sommano a 110: le colonne restano larghe come
        // prima, e la griglia scorre in orizzontale con la barra disegnata qui sotto.
        //Ogni header corrisponderà ad una colonna della tabella
        //I20-1031: l'intestazione e' larga quanto le colonne (110%) e sta in un involucro che la taglia
        //alla larghezza di prima; scorre insieme alle righe, spostata dello stesso margine.
        const intestazioneVisibile = $('<div></div>').css({ marginRight: '5px', width: '97%', overflow: 'hidden' });
        const headerRow = $('<div></div>').attr('id', 'filtriIntestazioneGriglia').css({backgroundColor: 'blue', display: 'flex', width: '110%'});
        const headers = [
            { text: 'Ordine', width: '10%' },
            { text: 'Pagina', width: '10%' },
            { text: 'Filtri', width: '10%' },
            { text: 'Griglia', width: '10%' },
            { text: 'Limite', width: '10%' },
            { text: 'N. ref', width: '10%' },
            { text: 'Impaginate', width: '10%' },
            { text: 'Ref. Avanzate', width: '13%' },
            { text: 'Ref. Escluse', width: '13%' },
            { text: 'Data Conteggio', width: '14%' }
        ];

        headers.forEach((header, index) => {
            const bgColor = index % 2 === 0 ? 'white' : 'lightgray';
            headerRow.append(
            $('<div></div>')
                .addClass('col-1')
                .text(header.text)
                .css({ height: '30px', width: header.width, backgroundColor: bgColor, fontWeight: 'bold', textAlign: 'center', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', })
            );
        });

        intestazioneVisibile.append(headerRow);
        $('#filtriBody').append(intestazioneVisibile);

        //facciamo ora un div che ci farà da body, tale body deve prevedere lo scroll verticale
        const bodyDiv = $('<div></div>').attr('id', 'filtriBodyGriglia').css({
            height: altezzaIniziale,
            overflowY: 'auto',
            display: 'block',
            margin: '0 px',
            padding: '0 px',
        });
        $('#filtriBody').append(bodyDiv);

        //I20-1031: le righe stanno in un involucro largo quanto le colonne, dentro uno che lo taglia. Si
        //sposta solo quello interno: #filtriBodyGriglia resta fermo, e con lui la sua barra verticale.
        const righeVisibili = $('<div></div>').css({ marginRight: '5px', width: '99%', overflow: 'hidden' });
        const righeGriglia = $('<div></div>').attr('id', 'filtriRigheGriglia').css({ width: '110%' });
        righeVisibili.append(righeGriglia);
        bodyDiv.append(righeVisibili);

        //La barra orizzontale, sotto la griglia: #filtriBody si svuota a ogni ridisegno, e la barra con lui.
        $('#filtriBody').append(filtri._crBarraScorrimentoGriglia(filtri.statoBarraGriglia));


        //Al body adesso creiamo le varie righe, avremo una riga per ogni pagina del documento
        let lastElement = null;
        const listaRefConteggio = readFile(Utility.percorsoConteggio());
        const listaEscluse = readFile(Utility.percorsoRefEscluse());
        //I20-1031: i box impaginati di ogni pagina secondo Istanta, chiesti una volta per ridisegno.
        //null se la chiamata non riesce: la colonna dira' "?" invece di un "Nessuna" che non e' vero.
        //TASK-22d7fad2: derivati compresi: sono box della pagina come gli altri.
        const listaImpaginati = await Utility.getListaCodiciImpaginati({ nullSeFallisce: true, conDerivati: true });
        const impaginatiPerPagina = listaImpaginati != null ? filtri.impaginatiPerPagina(listaImpaginati) : null;
        let ultimaDataConteggio = null;
        //compiliamo l'ultima data di conteggio prendendo la data più recente tra quelle presenti in listaRefConteggio
        if (listaRefConteggio && Array.isArray(listaRefConteggio)) {
            listaRefConteggio.forEach(item => {
                if (item.data && (!ultimaDataConteggio || new Date(item.data) > new Date(ultimaDataConteggio))) {
                    ultimaDataConteggio = item.data;
                }
            });
        }

        var incrementalOrder = 1;
        //cerchiamo nei filtri l'elemento con ordine massimo e != 999, il valore di incrementalOrder sarà tale valore + 1
        ObjFiltri.source.forEach(item => {
            if (item.ordine != null && item.ordine != 999 && item.ordine >= incrementalOrder) {
                incrementalOrder = item.ordine + 1;
            }
        });

        var daSalvare = false;
        let lastFiltroAcive = false;
        for (let i = 0; i < pagine.length; i++) {
            const row = $('<div></div>').css({ display: 'flex', backgroundColor: 'blue', height: '32px', width: '100%' });
            //TASK-11da31cc: il nome della pagina com'e' adesso, per i clic: la pagina di InDesign lo cambia se se ne aggiungono prima.
            const nomePagina = pagine[i].name;
            // adesso creiamo le colonne della riga con i loro contenuti
            var paginaFiltri = ObjFiltri.source.find(item => item.pagina === pagine[i].name);
            //inseriamo una colonna con una piccola textarea (deve bastare per numeri fino a 2 cifre) per modificare l'ordine in cui verranno eseguiti i filtri
            //questo campo verrà compilato con il valore di paginaFiltri.ordine se c'è altrimenti resta vuoto
            //il box è vuoto e disabilitato e nascosto in ogni caso in cui il filtro non abbia filtri o blocco attivo
            row.append(
                $('<div></div>')
                    .css({ height: '30px', width: '10%', backgroundColor: 'white', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                    .append(
                        $('<input></input>')
                            .attr('type', 'text')
                            .attr('pagina', pagine[i].name)
                            .addClass('inputOrdineFiltro')
                            .attr('value', (paginaFiltri.ordine != null && paginaFiltri.ordine != 999 ? paginaFiltri.ordine : 
                                (paginaFiltri.filtri.length == 0 || paginaFiltri.blocco ? '999' : incrementalOrder)
                            ))
                            .css({ width: '40px', textAlign: 'center', color: 'lightblue' })
                            .val(paginaFiltri.ordine != null && paginaFiltri.ordine != 999 ? paginaFiltri.ordine : 
                                (paginaFiltri.filtri.length == 0 || paginaFiltri.blocco ? '999' : incrementalOrder)
                            )
                            .on('blur', function (){
                                var newOrdine = parseInt($(this).val());
                                var pagina = $(this).attr('pagina');
                                ObjFiltri = readFile(filtri.getNomeFileFiltriJson());
                                paginaFiltri = ObjFiltri.source.find(item => item.pagina === pagina);
                                
                                //gli ordini devono essere univoci e contigui a partire da 1 quindi facciamo alcuni controlli
                                //se l'ordine è già assegnato ad un altro filtro quel filtro scorre
                                //per farlo dobbiamo scorrere tutti i filtri dal primo e appena troviamo un buco nella numerazione decrementiamo di 1 tutti i filtri successivi
                                //poi aumentiamo di 1 tutti i filtri con ordine >= newOrdine ed assegnamo newOrdine a questo filtro
                                //se invece l'ordine è minore di 1 o non valido mandiamo un alert con errore e resettiamo il valore al precedente
                                //se invece il numero è maggiore del numero di ordine massimo + 1 lo portiamo a tale valore e poi controlliamo tutti i filtri da 1 e se troviamo buchi decrementiamo di 1 tutti i filtri successivi
                                if (isNaN(newOrdine) || newOrdine < 1) {
                                    Modali.popup("Errore", "Valore di ordine non valido. Deve essere un numero intero maggiore di 0.");
                                    //resetto al precedente, lo possiamo leggere dal suo attr value
                                    $(this).val(
                                        paginaFiltri.ordine != null && paginaFiltri.ordine != 999 ? paginaFiltri.ordine : $(this).attr('value')
                                    );
                                    return;
                                }
                                
                                //cerchiamo e aggiorniamo la pagina filtri corrispondente a questa pagina
                                if (!paginaFiltri) {
                                    Modali.popup("Errore", "Pagina non trovata nei filtri.");
                                    return;
                                }
                                //controlliamo il valore di partenza e di arrivo, e spostiamo di 1 tutti gli elementi che si trovano in quel range tranne l'elemento corrente
                                //se il valore di partenza è minore di quello di arrivo, decrementiamo di 1 tutti gli ordini tra partenza+1 e arrivo
                                //se il valore di partenza è maggiore di quello di arrivo, incrementiamo di 1 tutti gli ordini tra arrivo e partenza-1
                                
                                //leggiamo dal value il valore di partenza
                                var currentOrdine = paginaFiltri.ordine != null && paginaFiltri.ordine != 999 ? paginaFiltri.ordine : parseInt($(this).attr('value'));
                                if (newOrdine > currentOrdine) {
                                    //decrementiamo di 1 tutti gli ordini tra currentOrdine+1 e newOrdine
                                    ObjFiltri.source.forEach(item => {
                                        if (item.pagina !== paginaFiltri.pagina && item.ordine != null && item.ordine > currentOrdine && item.ordine != 999 && item.ordine <= newOrdine) {
                                            item.ordine--;
                                        }
                                    });
                                } else if (newOrdine < currentOrdine) {
                                    //incrementiamo di 1 tutti gli ordini tra newOrdine e currentOrdine-1
                                    ObjFiltri.source.forEach(item => {
                                        if (item.pagina !== paginaFiltri.pagina && item.ordine != null && item.ordine >= newOrdine && item.ordine != 999 && item.ordine < currentOrdine) {
                                            item.ordine++;
                                        }
                                    });
                                }

                                //è possibile che newOrdine sia maggiore del massimo ordine + 1, in questo caso lo portiamo a tale valore
                                let maxOrdine = 0;
                                ObjFiltri.source.forEach(item => {
                                    if (item.ordine != null && item.ordine != 999 && item.ordine > maxOrdine) {
                                        maxOrdine = item.ordine;
                                    }
                                });

                                if (newOrdine > maxOrdine + 1) {
                                    newOrdine = maxOrdine + 1;
                                }
                                //assegniamo il nuovo ordine a questo filtro
                                paginaFiltri.ordine = newOrdine;

                                //scriviamo il file Filtri.json
                                Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));

                                //aggiorniamo solo tutti i box di ordine
                                var boxOrdine = $('#filtriBody').find('div').find('input');
                                boxOrdine.each(function(){
                                    var pagName = $(this).attr('pagina');
                                    var pagFiltro = ObjFiltri.source.find(item => item.pagina === pagName);
                                    $(this).val(
                                        pagFiltro.ordine != null && pagFiltro.ordine != 999 ? pagFiltro.ordine : ''
                                    );
                                })
                            })
                    )
            );

            //disabilitiamo il box se non ci sono filtri o blocco   
            if (paginaFiltri.filtri.length == 0 || paginaFiltri.blocco) {
                row.find('input').hide();
            }

            //se l'ordine è null dobbiamo salvarlo nel file per inizializzarlo, mettiamo incremental order se ci sono filtri e non ci sonon blocchi, altrimenti mettiamo 999
            if (paginaFiltri.ordine == null) {
                paginaFiltri.ordine = (paginaFiltri.filtri.length == 0 || paginaFiltri.blocco ? 999 : incrementalOrder);
                //scriviamo il file Filtri.json
                daSalvare = true;
            }

            //INCREMENTIAMO incrementalOrder se l'ordine della pagina è stato settato a tale valore
            if (paginaFiltri.ordine === incrementalOrder) {
                incrementalOrder++;
            }

            // Nella prima colonna mettiamo un pulsante tondo con il numero della pagina, il pulsante avrà un evento onclick che per ora lasciamo vuoto
            row.append(
                $('<div></div>')
                    .css({ height: '30px', width: '10%', backgroundColor: 'white', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                    .append(
                        $('<button></button>')
                            .text(pagine[i].name)
                            .css({ borderRadius: '50%', width: '30px', height: '30px' })
                            .on('click', () => {
                                scrollTop = $('#filtriBodyGriglia').length ? $('#filtriBodyGriglia').scrollTop() : 0;
                                //TASK-11da31cc: il numero scritto sul pulsante, non quello che la pagina ha adesso:
                                //aggiunta una pagina prima, la pagina di InDesign dietro il pulsante "15" si chiama "16".
                                me1.apriFiltriPagina(nomePagina, scrollTop);
                            })
                    )
            );
            
            // Nella seconda colonna disegneremo:
            // Se c'è un filtro alla a questa pagina: mettiamo FiltroVerde.png
            // Se c'è un blocco a questa pagina: mettiamo PaginaBloccata.png
            // Se non c'è nulla e l'ultimo elemento aggiunto è un filtro, disegniamo una barra verticale che va da cima a fondo del div di colore verde
            //tali informazioni le recuperiamo da ObjFiltri

            if (paginaFiltri.blocco) {
                lastElement = "blocco";
                row.append(
                    $('<div></div>')
                        .css({ height: '30px', width: '10%', backgroundColor: 'lightgray', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        .append(
                            $('<img>')
                                .attr('src', 'images/PaginaBloccata.png')
                                .css({ width: '30px', height: '30px' })
                        )
                );
            } else if (paginaFiltri.filtri.length > 0) {
                lastFiltroAcive = paginaFiltri.active;
                lastElement = "filtro";
                row.append(
                    $('<div></div>')
                        .css({ cursor:'pointer', height: '30px', width: '10%', backgroundColor: (paginaFiltri.active ? 'white' : 'lightgray'), textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        .append(
                            $('<img>')
                                .attr('src', 'images/FiltroVerde.png')
                                .css({ width: '30px', height: '30px' })
                        )
                        //aggiungiamo un evento onclick che setta active del filtro a false
                        .on('click', () => {
                            //dobbiamo rileggere il file e aggiornare pagina filtri
                            ObjFiltri = readFile(filtri.getNomeFileFiltriJson());
                            paginaFiltri = ObjFiltri.source.find(item => item.pagina === nomePagina);
                            //mostriamo il dialog dei filtri
                            paginaFiltri.active = !paginaFiltri.active;
                            //scriviamo il file Filtri.json
                            Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));

                            //aggiorniamo la visualizzazione della home page filtri
                            me1.visualizzaHomePageFiltri();             
                        })
                );
            } else if (lastElement === "filtro") {
                row.append(
                    $('<div></div>')
                        .css({ height: '30px', width: '10%', backgroundColor: lastFiltroAcive ? 'white' : 'lightgray', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        .append(
                            $('<div></div>')
                                .css({ width: '5px', height: '100%', backgroundColor: '#089951' }) // Changed to lime green
                        )
                );
            } else{
                row.append(
                    $('<div></div>')
                        .css({ height: '30px', width: '10%', backgroundColor: 'lightgrey', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        //scriviamo libera
                        .append(
                            $('<span></span>')
                                .text('Libera')
                                .css({ color: 'gray', fontStyle: 'italic' })
                        )
                );
            }

            //nella terza colonna avviamo un processo async che andrà a cercare in pagina corrispondente la griglia nel livello 'Griglia', per trovarla guarda
            // se la label inizia con griglia_ e se l'oggetto è visibile. Se la trova fa lo split della label e prende il secondo elemento, che sarà il nome della griglia
            // Mentre il processo è in corso, scriviamo "In corso...", quando finisce scriviamo il nome della griglia
            const grigliaCol = $('<div></div>').css({ 
                height: '30px', 
                width: '10%', 
                backgroundColor: 'lightgrey', 
                textAlign: 'center', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
            });

            grigliaCol.append(
                $('<span></span>')
                    .text('In corso...')
                    .css({ color: 'black' })
            );

            // Add onclick event to navigate to the page and select the grid
            grigliaCol.on('click', async () => {
                try {
                    let griglia = await Utility.getGrigliaFromPage(pagine[i].name);
                    if (griglia) {
                        docInLavorazione.pages.item(i).select(); // Navigate to the page
                        griglia.select(); // Select the grid
                    }
                } catch (error) {
                    console.error("Errore durante la selezione della griglia:", error);
                    alert('Errore durante la selezione della griglia.');
                }
            });

            row.append(grigliaCol);

            (async () => {
                try {
                    let griglia = await Utility.getGrigliaFromPage(pagine[i].name);
                    //la griglia tornata è l'oggetto indesign, se non è null il nome della griglia è lo split della label dell'oggetto [1]
                    if (griglia && griglia.label && griglia.label.startsWith('griglia_')) {
                        const grigliaName = griglia.label.split('_')[1];
                        grigliaCol.empty();
                        grigliaCol.append(
                            $('<span></span>')
                                .text(grigliaName)
                                .css({ color: 'black' })
                        );
                        //cambiamo il colore di sfondo della colonna in bianco
                        grigliaCol.css({ backgroundColor: 'white', cursor: 'pointer'});
                    }
                    else {
                        grigliaCol.empty();
                        grigliaCol.append(
                            $('<span></span>')
                                .text('Nessuna griglia')
                                .css({ color: 'gray' })
                        );
                    }
                } catch (error) {
                    console.error("Errore nel recupero della griglia:", error);
                    grigliaCol.empty();
                    grigliaCol.append(
                        $('<span></span>')
                            .text('Errore')
                            .css({ color: 'red' })
                    );
                    grigliaCol.css({ backgroundColor: 'lightcoral' });

                }
            }
            )();

            //nella quarta colonna mettiamo il limite, se non c'è limite scriviamo 0
            row.append(
                $('<div></div>')
                    .css({ height: '30px', width: '10%', backgroundColor: (paginaFiltri.limite != "" && paginaFiltri.limite != "Ill." ? 'white' : 'lightgrey'), textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                    .append(
                        $('<span></span>')
                            .text(paginaFiltri.limite)
                            .css({ color: 'black' })
                    )
            );

            //nella quinta colonna mettiamo il numero di riferimenti conteggiati, se non ci sono riferimenti scriviamo 0
            let nRefConteggiate = 0;
            var paginaRefAvanzate = (listaRefConteggio!=null)?(listaRefConteggio.find(item => item.Pag === pagine[i].name)):null;
            if (paginaRefAvanzate && paginaRefAvanzate.listaImpaginate) {
                listaImpaginate = JSON.parse(paginaRefAvanzate.listaImpaginate);
                nRefConteggiate = listaImpaginate.length;
                row.append(
                    $('<div></div>')
                        .css({ height: '30px', width: '10%', backgroundColor: 'white', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        .append(
                            $('<span></span>')
                                .text(''+nRefConteggiate || 0)
                                .css({ color: 'black' })
                        )
                );
            }
            else{
                row.append(
                    $('<div></div>')
                        .css({ height: '30px', width: '10%', backgroundColor: 'lightgrey', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        .append(
                            $('<span></span>')
                                .text('Nessun conteggio')
                                .css({ color: 'black' })
                        )
                );
            }

            //I20-1031: i box impaginati della pagina secondo Istanta, accanto alle conteggiate. Servono
            //a confrontare il dato con quello che si vede in pagina: un box cancellato a mano resta
            //contato qui, uno da ricollegare pure.
            row.append(filtri.cellaImpaginati(impaginatiPerPagina, pagine[i].name));


            //nella sesta colonna mettiamo il numero di riferimenti avanzati, se non ci sono riferimenti scriviamo 0. Per leggere i riferimenti avanzati, dobbiamo leggere il file listaRefConteggio.json
            //Nella struttura cerchiamo l'elemento con Pag = i+1, leggiamo listaAvanzate e la deserializziamo, poi prendiamo la length dell'array
            let nRefAvanzate = 0;
            var paginaRefAvanzate = (listaRefConteggio!=null)?(listaRefConteggio.find(item => item.Pag === pagine[i].name)):null;
            if (paginaRefAvanzate && paginaRefAvanzate.listaAvanzate) {
                refAvanzate = JSON.parse(paginaRefAvanzate.listaAvanzate);
                nRefAvanzate = refAvanzate.length;
                row.append(
                    $('<div></div>')
                        .css({ cursor:'pointer', height: '30px', width: '13%', backgroundColor: 'white', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        .append(
                            $('<span></span>')
                                .text(''+nRefAvanzate || 0)
                                .css({ color: 'black' })
                        )
                        //facciamo un evento onclick
                        .on('click', () => {
                            $("#menuRefAvanzate").show();
                            grigliaJs.mostraElementiAvanzati(i+1);
                            //simuliamo un click su #menuRefAvanzate
                            $('#menuRefAvanzate').trigger('click');
                        })
                );
            }
            else{
                row.append(
                    $('<div></div>')
                        .css({ height: '30px', width: '13%', backgroundColor: 'lightgrey', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        .append(
                            $('<span></span>')
                                .text('Nessun conteggio')
                                .css({ color: 'black' })
                        )
                );
            }

            //nella settima colonna mettiamo il numero di riferimenti escluse, se non ci sono riferimenti scriviamo 0. Per leggere i riferimenti escluse, dobbiamo leggere il file listaEscluse.json
            let nRefEscluse = 0;
            var paginaRefEscluse = listaEscluse!=null?(listaEscluse.find(item => item.Pag === pagine[i].name)):null;
            if (paginaRefEscluse && paginaRefEscluse.listaEscluse.length > 0) {
                refEscluse = paginaRefEscluse.listaEscluse;
                nRefEscluse = refEscluse.length;
                row.append(
                    $('<div></div>')
                        .css({ cursor:'pointer', height: '30px', width: '13%', backgroundColor: 'lightcoral', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        .append(
                            $('<span></span>')
                                .text('' + nRefEscluse || 0)
                                .css({ color: 'black' })
                        )
                        //facciamo un evento onclick
                        .on('click', () => {
                            $("#menuRefAvanzate").show();
                            grigliaJs.mostraElementiAvanzati(pagine[i].name);
                            //simuliamo un click su #menuRefAvanzate
                            $('#menuRefAvanzate').trigger('click');
                        })
                );
            }
            else{
                row.append(
                    $('<div></div>')
                        .css({ height: '30px', width: '13%', backgroundColor: 'lightgrey', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        .append(
                            $('<span></span>')
                                .text('Nessun escluso')
                                .css({ color: 'black' })
                        )
                );
            }

            let dataConteggio = null;
            //nell'ultima colonna mettiamo la data di conteggio, se non c'è data scriviamo "Nessun conteggio". Leggiamo da data in listaRefConteggio, se non c'è data scriviamo "Nessun conteggio"
            if (paginaRefAvanzate && paginaRefAvanzate.data) {
                dataConteggio = paginaRefAvanzate.data;
                row.append(
                    $('<div></div>')
                        .css({ 
                            height: '30px', 
                            width: '14%', 
                            backgroundColor: dataConteggio === ultimaDataConteggio ? 'white' : 'lightyellow', 
                            textAlign: 'center', 
                            display: 'flex', 
                            alignItems: 'center', 
                            justifyContent: 'center' 
                        })
                        .append(
                            $('<span></span>')
                                .text(dataConteggio)
                                .css({ color: 'black' })
                        )
                );
            } else {
                row.append(
                    $('<div></div>')
                        .css({ height: '30px', width: '14%', backgroundColor: 'lightgrey', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' })
                        .append(
                            $('<span></span>')
                                .text('Nessun conteggio')
                                .css({ color: 'black' })
                        )
                );
            }


            righeGriglia.append(row);
        }

        if(daSalvare){
            Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));
        }

        onresizeWindow();
        $('#filtriBodyGriglia').scrollTop(scrollTop); // Ripristina lo scroll verticale
        //I20-1031: le colonne in pixel, larghe quanto prima, e la griglia che supera lo spazio. Poi,
        //come nel Report Integrita' dopo il ridisegno, la griglia torna dove dice lo spostamento e
        //il cursore si rimette in accordo.
        filtri._applicaLarghezzeGriglia(document.getElementById("filtriIntestazioneGriglia"), document.getElementById("filtriRigheGriglia"));
        filtri._scorriGriglia(filtri.statoBarraGriglia, filtri.statoBarraGriglia.spostamento || 0);
        
        hideLoading();
        fineFlag=true;
    },

    async apriFiltriPagina(pagina, scrollTop = 0) {
        let me = this;
        //TASK-d8441296: le pagine possono essere cambiate da quando la griglia e' stata disegnata (per
        //esempio una pagina spostata a Plugin chiuso): se i filtri si spostano, il numero del pulsante
        //indicherebbe un'altra pagina. Si ridisegna il Menabo' e l'operatore riapre la pagina.
        const allineamento = await filtri.allineaAllePagineDelDocumento();
        if (filtri.pagineRinumerate(allineamento)) {
            messaggioUtente("Le pagine del documento sono cambiate: il Menabo' si e' aggiornato. Riapri i filtri della pagina.", "warning", false, 8);
            await filtri.visualizzaHomePageFiltri();
            return;
        }
        //apriamo il modal dialogFiltri
        //CREIAMO un pulsante Opzioni avanzate
        // let advancedOptions = $('<sp-action-button name="advancedOptionFiltro">Opzioni avanzate</sp-action-button>');
        // advancedOptions.on('click', function () {
        //     //mostriamo il dialog avanzato
        //     $('#advancedOptionsFiltro').toggle();
        //     //se le opzioni sono visibili mettiamo l'altezza di lockicon e bodyFiltri al 70% della finestra, altrimenti al 100% lockicon e al 90% bodyFiltri
        //     if ($('#advancedOptionsFiltro').is(':visible')) {
        //         $('#lockIcon').css('height', '70%');
        //         $('#bodyFiltri').css('height', '60%');
        //     } else {
        //         $('#lockIcon').css('height', '100%');
        //         $('#bodyFiltri').css('height', '90%');
        //     }
        // });

        scrollObj = {
            scrollTop: scrollTop,
            scrollIdContainer: 'filtriBodyGriglia'
        }

        Modali.apriModal('dialogFiltri', 'Filtri Pagina ' + pagina, true, ["pulsanteAdvancedOptionFiltro"], true, scrollObj);
        //impostiamo i data della pagina
        $('#dialogFiltri').data('pagina', pagina);

        //Un oggetto filtro è così composto:
        // {
        //     "limite": 0,
        //     "ordine": 0,
        //     "criteri": [
        //         {
        //             "chiave": "testo",
        //             "operatore": "testo",
        //             "valore": "testo",
        //         }
        //      ]

        //intanto leggiamo il file Filtri.json e cerchiamo la pagina corrispondente, poi leggiamo i filtri
        //per ogni filtro trovato creiamo a schermo nel bodyFiltri i vari elementi che compongono il filtro (tranne l'ordine), i filtri verrano ordinati per ordine crescente di ordine

        //controlliamo se dobbiamo usare il nome del file


        const ObjFiltri = readFile(filtri.getNomeFileFiltriJson());
        if (!ObjFiltri || !ObjFiltri.source) {
            Modali.popup ('Errore','Nessun filtro trovato per la pagina ' + pagina);
            return;
        }
        const paginaFiltri = ObjFiltri.source.find(item => item.pagina === pagina);
        if (!paginaFiltri) {
            Modali.popup ('Errore','Nessun filtro trovato per la pagina ' + pagina);
            return;
        }

        //I20-1187: il corpo della finestra appena aperta, non il primo #bodyFiltri del documento. Chiusa la
        //finestra, quello e' il modello nascosto di index.html: i filtri ancora da caricare finivano li' e
        //salvaFiltri li riprendeva a ogni Conferma, anche dopo che l'operatore li aveva tolti.
        const corpoFiltri = me.corpoFiltriAperto();

        if( paginaFiltri.blocco ){
            corpoFiltri.hide();
            $('#buttonsFiltri').hide();
            $('#lockIcon').show();
        }

        //svuotiamo il bodyFiltri
        corpoFiltri.empty();
        //ordiniamo i filtri per ordine crescente
        paginaFiltri.filtri.sort((a, b) => a.ordine - b.ordine);
        //per ogni filtro creiamo un div, la prima riga del div conterrà il limite con un campo di testo per modificarlo

        

        // paginaFiltri.filtri.forEach(async (filtro, index) => {
        //     await Utility.sleep(5000);
        //     me.addNewFiltro(filtro);
        // });

        this.paginaFiltro = pagina;

        for (let i = 0; i < paginaFiltri.filtri.length; i++) {
            const filtro = paginaFiltri.filtri[i];
            await Utility.sleep(1);
            //I20-1187: chiusa o riaperta la finestra mentre i filtri si caricano, quelli che restano non
            //hanno piu' dove andare.
            if (!me.corpoFiltriAncoraAperto(corpoFiltri)) {
                return;
            }
            await me.addNewFiltro(filtro, corpoFiltri);
        }
    },

    /// I20-1187: il #bodyFiltri della finestra dei filtri aperta. apriModal ci mette una copia di
    /// #dialogFiltri, e il modello resta in index.html: un $('#bodyFiltri') globale prende il modello
    /// quando la finestra e' chiusa, e '#bodyFiltri .filtro' prende i filtri di tutti e due.
    corpoFiltriAperto() {
        return $('#overlayModal').find('#bodyFiltri').first();
    },

    /// I20-1187: vero se corpoFiltri e' ancora il corpo della finestra aperta.
    corpoFiltriAncoraAperto(corpoFiltri) {
        return corpoFiltri != null && corpoFiltri.length > 0 && corpoFiltri[0] === this.corpoFiltriAperto()[0];
    },

    /// Costruisce il riquadro di un filtro, vuoto o riempito con uno gia' salvato.
    async addNewFiltro(filtro = null, alternativeBody = null, hideButtonsForTracciato = false, hideNarrow = false) {
        let me = this;
        //creiamo ed appendiamo un nuovo filtro al bodyFiltri
        const newFiltroDiv = $('<div></div>').addClass('filtro').css({ margin: '5px', padding: '5px', border: '1px solid #ccc', borderRadius: '5px' });
        //prima riga con il limite
        if (!hideButtonsForTracciato) {
            newFiltroDiv.append(
                $('<div></div>').addClass('headerFiltro')
                    .css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' })
                    .append(
                        //I20-1312: come per i criteri, un filtro compilato ha Copia filtro (da incollare in
                        //un'altra pagina) e uno non compilato Incolla filtro. Prima l'icona duplicava il
                        //filtro, e intanto confermava tutta la pagina. Icona e suggerimento li rimette a
                        //posto aggiornaComandiFiltro a ogni ricerca del filtro.
                        $('<img>')
                            .attr('src', filtro == null ? 'images/paste.png' : 'images/copy.png')
                            .attr('title', filtro == null ? 'Incolla filtro' : 'Copia filtro')
                            .addClass('copia-filtro')
                            .css({ width: '15px', height: '15px', marginRight: '10px', cursor: 'pointer' })
                            .on('click', async function () {
                                if (filtri.filtroCompilato(filtri.criteriDelFiltro(newFiltroDiv))) {
                                    me.copiaFiltro(newFiltroDiv);
                                }
                                else {
                                    await me.incollaFiltroAlPosto(newFiltroDiv);
                                }
                            })
                    )
                    .append(
                        //I20-1312: Duplica filtro, a parte e solo sui filtri compilati: la copia va subito
                        //sotto e si salva con Conferma.
                        $('<img>')
                            .attr('src', 'images/duplicate.png')
                            .attr('title', 'Duplica filtro')
                            .addClass('duplica-filtro')
                            .css({ width: '15px', height: '15px', marginRight: '10px', cursor: 'pointer', display: filtro == null ? 'none' : 'block' })
                            .on('click', async function () {
                                await me.duplicaFiltro(newFiltroDiv);
                            })
                    )
                    .append(
                        $('<img>')
                            .attr('src', filtro == null ? 'images/unlocked.png' : 'images/locked.png')
                            .css({ width: '15px', height: '15px', marginRight: '10px', cursor: 'pointer' })
                            .on('click', function () {
                                //se cliccato cerchiamo tutti i select e tutte le textarea e, se sono disabilitati, li abilitiamo oppure viceversa
                                //poi modifichiamo l'src di questa immagine in locked.png o unlocked.png a seconda dello stato
                                const isDisabled = $(this).closest('.headerFiltro').find('input').prop('disabled');
                                $(this).closest('.headerFiltro').find('input').prop('disabled', !isDisabled);
                                $(this).closest('.headerFiltro').find('sp-picker').prop('disabled', !isDisabled);
                                $(this).attr('src', isDisabled ? 'images/unlocked.png' : 'images/locked.png');
                            })
                    )
                    .append(
                        $('<label></label>')
                            .text('Limite:')
                            .css({ marginRight: '10px' })
                    )
                    .append(
                        $('<input ' + (filtro == null ? '' : 'disabled') + '></input>')
                            .attr('type', 'number')
                            .val(filtro == null ? 0 : filtro.limite)
                            .css({ width: '80px', marginRight: '10px', color: 'lightblue' }))
                    //aggiungiamo un pulsante di + che fa addCriterio(newFiltroDiv)
                    .append(
                        $('<button></button>')
                            .text('+')
                            .css({
                                backgroundColor: 'lightgreen',
                                color: 'black',
                                border: 'none',
                                padding: '5px',
                                borderRadius: '50%',
                                width: '30px',
                                height: '30px',
                                textAlign: 'center',
                                lineHeight: '20px'
                            })
                            .on('click', function () {
                                // Aggiunge un nuovo criterio al filtro
                                filtri.addCriterio(newFiltroDiv);
                            })
                            .on('contextmenu', async function (e) {
                                await filtri.apriMenuTemplateFiltri(e, newFiltroDiv, false);
                            })
                    )
                    .append(
                        $('<button></button>')
                            .html('&#x25B2;') // Freccia su
                            .css({
                                backgroundColor: 'lightblue',
                                color: 'black',
                                border: 'none',
                                padding: '5px',
                                borderRadius: '50%',
                                width: '30px',
                                height: '30px',
                                textAlign: 'center',
                                lineHeight: '20px',
                                marginRight: '5px'
                            })
                            .on('click', function () {
                                // Logica per spostare il filtro su
                                //I20-1187: solo i filtri della finestra, non quelli del modello nascosto.
                                const allFilters = newFiltroDiv.parent().children('.filtro');
                                const index = allFilters.index(newFiltroDiv);
                                if (index > 0) {
                                    newFiltroDiv.insertBefore(allFilters.eq(index - 1));
                                }
                            })
                    )
                    .append(
                        $('<button></button>')
                            .html('&#x25BC;') // Freccia giù
                            .css({
                                backgroundColor: 'lightblue',
                                color: 'black',
                                border: 'none',
                                padding: '5px',
                                borderRadius: '50%',
                                width: '30px',
                                height: '30px',
                                textAlign: 'center',
                                lineHeight: '20px'
                            })
                            .on('click', function () {
                                // Logica per spostare il filtro giù
                                //I20-1187: solo i filtri della finestra, non quelli del modello nascosto.
                                const allFilters = newFiltroDiv.parent().children('.filtro');
                                const index = allFilters.index(newFiltroDiv);
                                if (index < allFilters.length - 1) {
                                    newFiltroDiv.insertAfter(allFilters.eq(index + 1));
                                }
                            })
                    )
                    .append(
                        $('<button></button>')
                            .html('&times;') // X di chiusura
                            .css({
                                backgroundColor: 'red',
                                color: 'white',
                                border: 'none',
                                padding: '5px',
                                borderRadius: '50%',
                                width: '30px',
                                height: '30px',
                                textAlign: 'center',
                                lineHeight: '20px',
                                fontSize: '16px'
                            })
                            .on('click', function () {
                                newFiltroDiv.remove(); // Rimuove il div del filtro dalla UI
                                //$(this).closest('.filtro').remove(); // Rimuove il div del filtro dalla UI
                            })
                    )
            );
        }
        else{
            newFiltroDiv.append(
                $('<div></div>').addClass('headerFiltro')
                    .css({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' })
                    .append(
                        $('<button></button>')
                            .text('+')
                            .css({
                                backgroundColor: 'lightgreen',
                                color: 'black',
                                border: 'none',
                                padding: '5px',
                                borderRadius: '50%',
                                width: '30px',
                                height: '30px',
                                textAlign: 'center',
                                lineHeight: '20px'
                            })
                            .on('click', function () {
                                // Aggiunge un nuovo criterio al filtro
                                filtri.addCriterio(newFiltroDiv, null, hideButtonsForTracciato);
                            })
                            .on('contextmenu', async function (e) {
                                await filtri.apriMenuTemplateFiltri(e, newFiltroDiv, hideButtonsForTracciato);
                            })
                    )
                    //adesso inseriamo una tendina con 3 valori Vedi tutto, impaginati, da impaginare
                    //        <sp-picker id="kitPromoCmb" name="kitPromoCmb">
                    //<sp-menu slot="options">
                    .append(
                        //$('<select></select>')
                        $('<sp-picker></sp-picker>')
                            .addClass('filtro-visualizzazione')
                            .css({ width: '200px', marginLeft: '10px' })
                            .append(
                                $('<sp-menu slot="options" style="white-space:nowrap;"></sp-menu>')
                                .append(
                                    //$('<option selected></option>').text('Vedi tutto').val('all')
                                    $('<sp-menu-item selected></sp-menu-item>').text('Vedi tutto').val('all'))
                                .append(
                                    //$('<option></option>').text('Impaginati').val('impaginati')
                                    $('<sp-menu-item></sp-menu-item>').text('Impaginati').val('impaginati')
                                )
                                .append(
                                    //$('<option></option>').text('Da impaginare').val('da_impaginare')
                                    $('<sp-menu-item></sp-menu-item>').text('Da impaginare').val('da_impaginare')
                                )
                                .append(
                                    //I20-1141: le referenze il cui box ha segnalazioni di impaginazione.
                                    $('<sp-menu-item></sp-menu-item>').text('Con segnalazioni').val('con_segnalazioni')
                                )
                                .append(
                                    //Le referenze che l'esportazione esclude perche' fuori volantino, dalla loro
                                    //sezione della lista del kit: solo per le agenzie che lo dichiarano.
                                    pluginMiddleware.getFuoriVolantinoInTracciato().abilitato
                                        ? $('<sp-menu-item></sp-menu-item>').text('Fuori vol').val(FuoriVolantino.VISUALIZZAZIONE)
                                        : $()
                                )
                                .on('change', function () {
                                    //togliamo selected ad ogni opzione
                                    //$(this).find('option').prop('selected', false);
                                    //$(this).find('option[value="' + $(this).val() + '"]').prop('selected', true);
                                    $(this).find('sp-menu-item').prop('selected', false);
                                    $(this).find('sp-menu-item[value="' + $(this).val() + '"]').prop('selected', true);


                                    const selectedValue = $(this).val();
                                    //impostiamo selected all'opzione selezionata

                                    //Fuori vol non e' un filtro: i criteri impostati prima si tolgono, per non
                                    //restringere la lista senza che l'operatore lo veda. Quelli messi dopo valgono.
                                    if (selectedValue === FuoriVolantino.VISUALIZZAZIONE) {
                                        newFiltroDiv.find('.criterio').remove();
                                    }

                                    //mandiamo la ricerca per il filtro
                                    me.ricercaFiltro(newFiltroDiv).then((resRicerca) => {
                                        aggiornaTracciatoPostRicerca(resRicerca);
                                    });
                                })
                        )
                    )

            );
        }


        newFiltroDiv.append(
            $('<div></div>')
                .addClass('filtro-narrow')
                .css({ color: 'red', width: '100%', backgroundColor: "white", padding: '3px', color: "black", marginTop: "5px", display: hideNarrow ? 'none' : 'block' })
                .text('Spiegazione filtro')
        );
        
        const filtroInfoDiv = $('<div></div>')
            .addClass('filtro-info')
            .css({ marginTop: '10px', marginLeft: '10px' });

        const infoRow = $('<div></div>')
            .addClass('filtro-info-row')
            .css({ display: 'flex', justifyContent: 'space-between', alignItems: 'center',  width: '100%' });



        infoRow.append(
            $('<div></div>')
            .addClass('filtro-info-label-trovati')
            .css({ color: !hideButtonsForTracciato ? '#f15a5a' : '#f3a2a2', width: '40%', alignItems: 'center', display: 'flex' })
            .text('Elementi da impaginare:')
        );

        infoRow.append(
            $('<div></div>')
            .addClass('filtro-info-label-impaginati')
            .css({ color: !hideButtonsForTracciato ? '#539853' : '#aae6aa', width: '40%', alignItems: 'center', display: 'flex'})
            .text('Elementi già impaginati trovati:')
        );

        infoRow.append(
            $('<div></div>')
            .addClass('filtro-info-tot')
            .css({ color: !hideButtonsForTracciato ? '#514f4f' : '#d2cbcb', width: '20%', alignItems: 'center', display: 'flex' })
            .text('Tutti gli elementi:')
        );

        filtroInfoDiv.append(infoRow);

        newFiltroDiv.append(filtroInfoDiv);

        //I20-1312: i prodotti che il filtro trova non stanno piu' sotto i conteggi (I20-1216), ma nei
        //riquadri delle icone (i) di Elementi non impaginati e impaginati (contenutoProdottiFiltro).

        //IST-451: chi apre il tracciato su una referenza puo' chiedere anche la vista, per esempio
        //Fuori vol per una referenza fuori volantino. Prima dei criteri e della ricerca, che la leggono.
        if (filtro != null && filtro.visualizzazione != null) {
            Menu.setPickerValue(newFiltroDiv.find('.filtro-visualizzazione'), filtro.visualizzazione, false);
        }

        if(filtro == null){
            this.addCriterio(newFiltroDiv, null, hideButtonsForTracciato);
        }
        else{
            
            filtro.criteri.forEach(criterio => {
                me.addCriterio(newFiltroDiv, criterio, hideButtonsForTracciato);
            });

        }

        this.refreshNarrow(newFiltroDiv);


        if(alternativeBody != null){
            alternativeBody.append(newFiltroDiv);
        }
        else{
            //Aggiungiamo il nuovo filtro al bodyFiltri della finestra aperta (I20-1187)
            this.corpoFiltriAperto().append(newFiltroDiv);
        }

        //mandiamo la ricerca per il filtro
        var resRicerca = await me.ricercaFiltro(newFiltroDiv);
        if(hideButtonsForTracciato){
            aggiornaTracciatoPostRicerca(resRicerca);
            onResizeTab1Tracciato();
        }

        if (!hideNarrow){
            newFiltroDiv.find("sp-picker").each(function(){
                Menu.setPickerWidthHack($(this));
            })
        }

        //I20-1312: Duplica filtro sposta il riquadro nuovo subito sotto l'originale.
        return newFiltroDiv;
    },

    /// Aggiunge una condizione a un filtro. E' lunga perche' ogni tipo di campo ha il suo modo
    /// di chiedere il valore: tendina, testo libero, data, intervallo.
    addCriterio(body, criterio = null, isTracciato = false) {
        let me = this;

        const isCampoData = (campoAssociato) => {
            if (!campoAssociato || campoAssociato.tendina) {
                return false;
            }

            if (campoAssociato.isData === true || campoAssociato.isDate === true || campoAssociato.date === true || campoAssociato.data === true) {
                return true;
            }

            const candidateValues = [
                campoAssociato.tipo,
                campoAssociato.tipoCampo,
                campoAssociato.tipoValori,
                campoAssociato.fieldType,
                campoAssociato.inputType,
                campoAssociato.formato,
                campoAssociato.format
            ].filter(v => v != null);

            return candidateValues.some((v) => {
                const normalized = String(v).trim().toLowerCase();
                return normalized === 'data'
                    || normalized === 'date'
                    || normalized === 'datetime'
                    || normalized === 'dataora';
            });
        };

        const toItalianDate = (value) => {
            if (value == null) {
                return '';
            }

            const normalized = String(value).trim();
            if (normalized === '') {
                return '';
            }

            const isoMatch = normalized.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
            if (isoMatch) {
                return isoMatch[3] + '/' + isoMatch[2] + '/' + isoMatch[1];
            }

            const enMatch = normalized.match(/^(\d{4})\/(\d{2})\/(\d{2})$/);
            if (enMatch) {
                return enMatch[3] + '/' + enMatch[2] + '/' + enMatch[1];
            }

            const itMatch = normalized.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
            if (itMatch) {
                return itMatch[1] + '/' + itMatch[2] + '/' + itMatch[3];
            }

            return normalized;
        };

        const ensureDatePicker = (criterioContainer, conOrario = false) => {
            let dateContainer = criterioContainer.find('.filtro-valore-data');
            //Cambiando chiave fra una data e una data con orario il campo si rifa' nella variante giusta.
            if (dateContainer.length && (dateContainer.attr('data-con-orario') === '1') !== conOrario) {
                dateContainer.remove();
                dateContainer = criterioContainer.find('.filtro-valore-data');
            }
            if (dateContainer.length) {
                if (dateContainer.find('date-menu-picker').length > 0) {
                    Menu.registerDateMenuPicker(dateContainer.get(0));
                }
                return dateContainer;
            }

            const datePickerId = 'filtro-date-' + Date.now() + '-' + Math.floor(Math.random() * 100000);
            dateContainer = $('<div></div>')
                .addClass('filtro-valore-data')
                .attr('data-con-orario', conOrario ? '1' : '0')
                .css({ width: (isTracciato ? '200px' : '30%'), maxWidth: '100%', minWidth: '0', marginRight: '10px', display: 'none' });

            const placeholder = $('<date-menu-picker></date-menu-picker>')
                .attr('id', datePickerId)
                .attr('label', '');
            if (conOrario) {
                placeholder.attr('con-orario', '');
            }

            dateContainer.append(placeholder);
            criterioContainer.find('.filtro-valore-hidden').before(dateContainer);

            Menu.registerDateMenuPicker(dateContainer.get(0));
            if (dateContainer.find('date-menu-picker').length > 0) {
                Menu.registerDateMenuPicker(criterioContainer.get(0));
            }

            const wrapper = dateContainer.find('#' + datePickerId);
            wrapper.find('sp-label').css({ display: 'none' });
            wrapper.css({ width: '100%', minWidth: '0' });

            wrapper.off('change.filtroDate').on('change.filtroDate', async function () {
                const valoreInput = $(this).closest('.criterio').find('.filtro-valore-hidden');
                const pickedDate = $(this).prop('value') || (conOrario ? '' : $(this).find('input').val()) || '';
                //Con l'orario il valore e' gia' "GG/MM/AAAA OO:MM", come lo da' il campo.
                valoreInput.val(conOrario ? pickedDate : toItalianDate(pickedDate));

                let filtro = $(this).closest('.filtro');
                var resRicerca = await me.ricercaFiltro(filtro);
                if (isTracciato) {
                    aggiornaTracciatoPostRicerca(resRicerca);
                }
            });

            return dateContainer;
        };

        const setDatePickerValue = (criterioContainer, value, conOrario = false) => {
            const dateContainer = ensureDatePicker(criterioContainer, conOrario);
            const wrapper = dateContainer.children().first();
            const safeValue = value == null ? '' : String(value);

            if (conOrario) {
                //Data e orario dal valore salvato; senza valore la data e' vuota e l'orario quello di partenza.
                const nodo = wrapper.get(0);
                if (nodo && typeof nodo.impostaValore === 'function') {
                    nodo.impostaValore(safeValue);
                }
                criterioContainer.find('.filtro-valore-hidden').val(nodo ? nodo.value : '');
                return;
            }
            const safeItalianValue = toItalianDate(safeValue);

            const input = wrapper.find('input');
            if (input.length) {
                input.val(safeItalianValue);
            }

            criterioContainer.find('.filtro-valore-hidden').val(safeItalianValue);
        };

        const showDatePickerForCampo = (criterioContainer, value = '', conOrario = false) => {
            const dateContainer = ensureDatePicker(criterioContainer, conOrario);

            criterioContainer.find('.filtro-valore-tendina').css({ display: 'none' });
            criterioContainer.find('.filtro-valore-hidden').css({ display: 'none' });
            dateContainer.css({ display: 'block' });

            setDatePickerValue(criterioContainer, value, conOrario);
        };

        const hideDatePicker = (criterioContainer) => {
            criterioContainer.find('.filtro-valore-data').css({ display: 'none' });
        };

        //Chiave, operatore e valore sulla stessa riga
        var criterioHtml = null;
        body.find('.filtro-narrow').before(
            criterioHtml = $('<div></div>')
                .addClass('criterio')
                .css({ display: 'flex', alignItems: 'center', marginTop: '5px', backgroundColor: isTracciato ? 'rgba(255,255,255,0.06)' : '', padding: '3px', borderRadius: '10px' })
                .append(
                    $('<label></label>')
                        //TASK-939e580f: solo uno stacco di 10px: in InDesign si prendeva lo spazio libero della riga.
                        .css({ marginRight: '10px', flexGrow: '0', flexShrink: '0' })
                )
                // .append(
                //     //inseriamo un'immagine "unlocked.png"
                //     $('<img>')
                //         .attr('src', criterio == null ? 'images/unlocked.png' : 'images/locked.png')
                //         .css({ width: '15px', height: '15px', marginRight: '10px', cursor: 'pointer' })
                //         .on('click', function () {
                //             //se cliccato cerchiamo tutti i select e tutte le textarea e, se sono disabilitati, li abilitiamo oppure viceversa
                //             //poi modifichiamo l'src di questa immagine in locked.png o unlocked.png a seconda dello stato
                //             const isDisabled = $(this).closest('.criterio').find('select, textarea').prop('disabled');
                //             $(this).closest('.criterio').find('select, textarea').prop('disabled', !isDisabled);
                //             $(this).closest('.criterio').find('sp-picker').prop('disabled', !isDisabled);
                //             $(this).attr('src', isDisabled ? 'images/unlocked.png' : 'images/locked.png');
                //         })
                // )
                //mettiamo un icona per copiare/incollare il filtro, se il criterio è appena stato creato di base c'è l'icona di incolla, appena qualcosa viene modificato diventa copia
                .append(
                    $('<img></img>')
                        .addClass('criterio-copy-icon')
                        .attr('src', criterio == null ? 'images/paste.png' : 'images/copy.png')
                        .css({ width: '20px', height: '20px', marginRight: '10px', cursor: 'pointer', backgroundColor: 'white', padding:'3px', borderRadius:'5px' })
                        .attr('title', criterio == null ? 'Incolla criterio filtro' : 'Copia criterio filtro')
                        .on('click', async function () {
                            const isPaste = $(this).attr('src').includes('paste.png');
                            if (isPaste) {
                                //I20-1118: l'incolla passa dalla stessa strada dei criteri salvati (applicaCriterio):
                                //chiave, operatore e valore dai campi nascosti della copia, poi la ricerca. Prima faceva
                                //scattare il cambio della chiave, che svuotava il valore e lanciava la ricerca quando il
                                //valore non c'era ancora, e non la rifaceva: la tendina restava su "Seleziona valore",
                                //la descrizione senza valore e i conteggi a zero.
                                const criterioCopia = JSON.parse(localStorage.getItem('criterioCopia'));
                                if (criterioCopia) {
                                    applicaCriterio({
                                        chiave: criterioCopia.chiaveHidden || criterioCopia.chiave,
                                        operatore: criterioCopia.operatore,
                                        valore: criterioCopia.valore
                                    });

                                    // Cambia icona in copia
                                    $(this).attr('src', 'images/copy.png');
                                    $(this).attr('title', 'Copia criterio filtro');

                                    var resRicerca = await me.ricercaFiltro(criterioHtml.closest('.filtro'));
                                    if (isTracciato) {
                                        aggiornaTracciatoPostRicerca(resRicerca);
                                    }
                                } else {
                                    Modali.popup('Errore', 'Nessun criterio copiato trovato.');
                                }
                            } else {
                                // Copia il criterio includendo chiave hidden e valore tendina
                                try{
                                    var $hidden = criterioHtml.find('.filtro-chiave-hidden');
                                    var isHidden = $hidden.css('display') === 'none';
                                    // Copia il criterio includendo chiave hidden e valore tendina
                                    var chiave = !isHidden ? '' : criterioHtml.find('.filtro-chiave').val();
                                    var chiaveHidden = criterioHtml.find('.filtro-chiave-hidden').val();
                                    var operatore = criterioHtml.find('.filtro-operatore').val();
                                    var valoreHidden = criterioHtml.find('.filtro-valore-hidden').val();
                                    var valoreTendina = criterioHtml.find('.filtro-valore-tendina').val();
                                    const criterioDaCopiare = {
                                        chiave: chiave,
                                        chiaveHidden: chiaveHidden,
                                        operatore: operatore,
                                        valore: valoreHidden,
                                        valoreTendina: valoreTendina
                                    };
                                    console.log('Criterio copiato:', criterioDaCopiare);
                                    localStorage.setItem('criterioCopia', JSON.stringify(criterioDaCopiare));
                                }
                                catch(e){
                                    console.error('Errore durante la copia del criterio:', e);
                                }
                            }
                        })
                )
                .append(
                    //$('<select '+ (criterio == null ? '' : 'disabled' ) +'></select>')
                    $('<sp-picker maxWidth="300px" minWidth="200px"></sp-picker>')
                        .addClass('filtro-chiave')
                        .css({ width: '200px', marginRight: '10px', fontSize:'10px' })
                        .attr('title', 'Scegli il parametro di ricerca') // Tooltip aggiunto
                        .on('change', async function (e) {
                            const criterioCorrente = $(this).closest('.criterio');
                            const valoreInput = criterioCorrente.find('.filtro-valore-hidden');
                            const chiaveHidden = criterioCorrente.find('.filtro-chiave-hidden');
                            const pickerRawValue = String($(this).val() || '').trim();
                            const campiFiltro = pluginMiddleware.getCampo("campiFiltro") || [];

                            let selectedValue = pickerRawValue;
                            if (selectedValue !== '' && selectedValue !== 'Impagina tutto' && selectedValue !== 'Valore Libero') {
                                const campoByLabel = campiFiltro.find(c => c.nomeCampoVisualizzato === selectedValue);
                                if (campoByLabel != null) {
                                    selectedValue = campoByLabel.campoAssociato;
                                }
                            }

                            //I20-1118: un cambio che non cambia la chiave non svuota il criterio. UXP manda il
                            //cambio anche quando la voce la sceglie il codice (l'incolla, con applicaCriterio), un
                            //attimo dopo: arrivava qui e cancellava il valore appena incollato.
                            const chiaveAttuale = String(chiaveHidden.val() || '').trim();
                            if (selectedValue !== '' && selectedValue === chiaveAttuale) {
                                return;
                            }

                            if (selectedValue === 'Valore Libero') {
                                valoreInput.val('');
                                chiaveHidden.val('');
                                //nascondiamo la tendina e mostriamo il campo di testo
                                $(this).css({ display: 'none' });
                                valoreInput.css({ display: 'block' });
                                chiaveHidden.css({ display: 'block' });
                                criterioCorrente.find('.filtro-operatore').css({ display: 'block' });


                                //nascondiamo la tendina e mostriamo il campo di testo
                                criterioCorrente.find('.filtro-valore-tendina').css({ display: 'none' });
                                hideDatePicker(criterioCorrente);
                            } else if (selectedValue === 'Impagina tutto') {
                                //facciamo sparire i campi tendina del val e dell'operatore
                                //nei campi hidden della chiave scriviamo "Referenza.Codice" e nel campo valore hidden scriviamo "999999999999999999999999999999999999999999999999999"
                                //l'operatore lo impostiamo a "!="

                                //nascondiamo il filtro-valore-tendina e il filtro-operatore
                                criterioCorrente.find('.filtro-valore-tendina').css({ display: 'none' });
                                criterioCorrente.find('.filtro-operatore').css({ display: 'none' });
                                hideDatePicker(criterioCorrente);

                                valoreInput.val('999999999999999999999999999999999999999999999999999');
                                chiaveHidden.val('Referenza.Codice');

                                //impostiamo il filtro-operatore                                
                                Menu.setPickerValue(criterioCorrente.find('.filtro-operatore'), "!=", false);

                            } else {
                                // Popola il campo 
                                valoreInput.val('');
                                chiaveHidden.val(selectedValue);
                                // valore in base alla chiave selezionata
                                const campoAssociato = campiFiltro.find(c => c.campoAssociato === selectedValue);
                                criterioCorrente.find('.filtro-operatore').css({ display: 'block' });

                                if (campoAssociato != null && isCampoData(campoAssociato)) {
                                    showDatePickerForCampo(criterioCorrente, '', filtri.campoConOrario(campoAssociato));
                                }
                                else if (campoAssociato != null && campoAssociato.tendina) {
                                    // mostriamo la tendina e nascondiamo il campo di testo
                                    criterioCorrente.find('.filtro-valore-tendina').css({ display: 'block' });
                                    valoreInput.css({ display: 'none' });
                                    hideDatePicker(criterioCorrente);

                                    // cerchiamo il .filtro-valore, svuotiamo le option della tendina e le popoliamo con i valori trovati in trovaValoriPerTendinaValueDelFiltro
                                    const valoriTrovati = filtri.trovaValoriPerTendinaValueDelFiltro(campoAssociato.campoAssociato, campoAssociato.scope);
                                    const filtroValoreSelect = criterioCorrente.find('.filtro-valore-tendina').find("sp-menu");
                                    filtroValoreSelect.empty();
                                    filtroValoreSelect.append(
                                        //$('<option></option>').text('Seleziona Valore').val('')
                                        $('<sp-menu-item selected></sp-menu-item>').text('Seleziona Valore').val('').css({ fontSize:'10px' })
                                    );
                                    filtroValoreSelect.append(
                                        $('<sp-menu-item></sp-menu-item>').text('Valore Libero').val('Valore Libero').css({ fontSize:'10px' })
                                    );
                                    valoriTrovati.forEach(valore => {
                                        filtroValoreSelect.append(
                                            $('<sp-menu-item></sp-menu-item>').text(valore.toString()===""?"[VUOTO]":valore.toString()).val(valore.toString()).css({ fontSize:'10px' })
                                        );
                                    });
                                }
                                else{
                                    //nascondiamo la tendina e mostriamo il campo di testo
                                    criterioCorrente.find('.filtro-valore-tendina').css({ display: 'none' });
                                    valoreInput.css({ display: 'block' });
                                    hideDatePicker(criterioCorrente);
                                }


                            }
                            let filtro = $(this).closest('.filtro');
                            var resRicerca = await me.ricercaFiltro(filtro);
                            if(isTracciato){
                                aggiornaTracciatoPostRicerca(resRicerca);
                            }

                            //cambiamo l'icona in copia
                            $(this).closest('.criterio').find('.criterio-copy-icon').attr('src', 'images/copy.png');
                            $(this).closest('.criterio').find('.criterio-copy-icon').attr('title', 'Copia criterio filtro'); // Aggiorna tooltip

                        })
                        .on('wheel', function (e) {
                            console.log('wheel');
                            console.log(e);
                            if (document.activeElement === this) {
                                e.preventDefault();
                            }
                        })
                        .append(
                            $('<sp-menu slot="options" style="white-space:nowrap;"></sp-menu>')
                            
                            // Solo se isTracciato è false aggiungi "Impagina tutto"
                            .append(
                                $('<sp-menu-item selected></sp-menu-item>').text('Seleziona valore').val('').css({ fontSize:'10px' })
                            )
                            .append(
                                !isTracciato
                                    ? $('<sp-menu-item></sp-menu-item>').text('Impagina tutto').val('Impagina tutto').css({ fontSize:'10px' })
                                    : ""
                            )
                            .append(
                                pluginMiddleware.getCampo("campiFiltro").map(campo =>
                                    
                                    $('<sp-menu-item></sp-menu-item>')
                                        .text(campo.nomeCampoVisualizzato)
                                        .val(campo.campoAssociato)
                                        .css({ fontSize:'10px' })
                                )
                            )
                            .append(
                                //$('<option selected></option>').text('Valore Libero').val('Valore Libero')
                                $('<sp-menu-item></sp-menu-item>').text('Valore Libero').val('Valore Libero').css({ fontSize:'10px' })
                            )

                        )                        

                )
                //appendiamo un hidden che conterrà il val della chiave selezionata
                .append(
                    $('<textarea></textarea>')
                        .addClass('filtro-chiave-hidden')
                        .attr('title', 'Scrivi il parametro di ricerca') // Tooltip aggiunto
                        .val('')
                        //TASK-939e580f: nel tracciato divide lo spazio libero con il valore, fino a 200px; a pannello stretto
                        //si restringe (fino a 60px) invece di spingere la riga fuori dal riquadro.
                        .css({ width: (isTracciato?'200px':'30%'), height:'30px', marginRight: '10px', caretColor: 'black', display: 'none' , color: 'lightblue', flexGrow: (isTracciato ? '1' : '0'), flexShrink: '1', minWidth: '60px', maxWidth: (isTracciato ? '200px' : '') }) // Nascondiamo la textarea
                        .on('change', async function () {
                            let filtro = $(this).closest('.filtro');
                            var resRicerca = await me.ricercaFiltro(filtro);
                            if(isTracciato){
                                aggiornaTracciatoPostRicerca(resRicerca);
                            }
                        })
                )
                .append(
                    $('<label></label>')
                        //TASK-939e580f: solo uno stacco di 10px: in InDesign si prendeva lo spazio libero della riga.
                        .css({ marginRight: '10px', flexGrow: '0', flexShrink: '0' })
                )
                .append(
                    //$('<select '+ (criterio == null ? '' : 'disabled' ) +'></select>')
                    $('<sp-picker maxWidth="100px" minWidth="100px"></sp-picker>')
                        .addClass('filtro-operatore')
                        //TASK-939e580f: non si restringe, se no resta la sola freccina senza il simbolo.
                        .css({ width: '100px', marginRight: '10px', flexShrink: '0' })
                        .attr('title', 'Scegli l\'operatore per definire il tipo di confronto') // Tooltip aggiunto
                        .on('change', async function (e) {
                            //let val = e.target.selectedOptions[0]._properties.values().next().value;
                            //criterioHtml.find('.filtro-operatore').val(val);

                            let filtro = $(this).closest('.filtro');
                            var resRicerca = await me.ricercaFiltro(filtro);
                            if(isTracciato){
                                aggiornaTracciatoPostRicerca(resRicerca);
                            }
                        })
                        .on('wheel', function (e) {
                            if (document.activeElement === this) {
                                e.preventDefault();
                            }
                        })
                        .append(
                            $('<sp-menu slot="options" style="white-space:nowrap;"></sp-menu>') 
                            .append(
                                $('<sp-menu-item selected></sp-menu-item>').text('=').val('=').css({ fontSize:'10px' })
                            )
                            .append(
                                $('<sp-menu-item></sp-menu-item>').text('NO =').val('!=').css({ fontSize:'10px' })
                            )
                            .append(
                                $('<sp-menu-item></sp-menu-item>').text('IN').val('IN').css({ fontSize:'10px' })
                            )
                            .append(
                                $('<sp-menu-item></sp-menu-item>').text('NO IN').val('!IN').css({ fontSize:'10px' })
                            )
                            .append(
                                $('<sp-menu-item></sp-menu-item>').text('>').val('>').css({ fontSize:'10px' })
                            )
                            .append(
                                $('<sp-menu-item></sp-menu-item>').text('>=').val('>=').css({ fontSize:'10px' })
                            )
                            .append(
                                $('<sp-menu-item></sp-menu-item>').text('<').val('<').css({ fontSize:'10px' })
                            )
                            .append(
                                $('<sp-menu-item></sp-menu-item>').text('<=').val('<=').css({ fontSize:'10px' })
                            )
                        )
                       
                        

                )
                .append(
                    $('<label></label>')
                        //TASK-939e580f: solo uno stacco di 10px: in InDesign si prendeva lo spazio libero della riga.
                        .css({ marginRight: '10px', flexGrow: '0', flexShrink: '0' })
                )
                .append(
                    //$('<select '+ (criterio == null ? '' : 'disabled' ) +'></select>')
                    $('<sp-picker maxWidth="300px" minWidth="200px"></sp-picker>')
                        .addClass('filtro-valore-tendina')
                        //I20-1241: nel Menabo' la tendina prende lo spazio libero della riga, cosi' allargando
                        //il pannello un valore lungo si legge, e con lei il suo menu, largo quanto la tendina.
                        //I 200px restano la base: a pannello stretto non c'e' spazio libero e la riga resta
                        //com'era, compreso l'allargamento al passaggio del mouse di setPickerWidthHack.
                        .css({ width: '200px', flexGrow: (isTracciato ? '0' : '1'), marginRight: '10px', fontSize:'10px' })
                        .attr('title', 'Scegli il valore cercato') // Tooltip aggiunto
                        .on('change', async function (e) {
                            //console.log(e.target.selectedOptions[0]._properties);
                            //let val = e.target.selectedOptions[0]._properties.values().next().value;
                            //criterioHtml.find('.filtro-valore-tendina').val(val);

                            
                            const selectedValue = $(this).val();
                            const valoreInput = $(this).closest('.criterio').find('.filtro-valore-hidden');
                            if (selectedValue === 'Valore Libero') {
                                valoreInput.val('');
                                //nascondiamo la tendina e mostriamo il campo di testo
                                $(this).css({ display: 'none' });
                                valoreInput.css({ display: 'block' });
                                $(this).closest('.criterio').find('.filtro-operatore').css({ display: 'block' });
                                
                            }
                            
                            $(this).closest('.criterio').find('.filtro-valore-hidden').val(selectedValue);
                            var resRicerca = await me.ricercaFiltro($(this).closest('.filtro'));
                            if(isTracciato){
                                aggiornaTracciatoPostRicerca(resRicerca);
                            }
                            
                        })
                        .on('wheel', function (e) {
                            if (document.activeElement === this) {
                                e.preventDefault();
                            }
                        })
                        .append($('<sp-menu slot="options" style="white-space:nowrap;"></sp-menu>'))
                )
                .append(
                    $('<textarea></textarea>')
                        .addClass('filtro-valore-hidden')
                        .attr('title', 'Scrivi il valore da cercare') // Tooltip aggiunto
                        .val('')
                        //I20-1241: come la tendina, nel Menabo' il valore libero prende lo spazio libero della riga.
                        //TASK-939e580f: nel tracciato, come la chiave scritta a mano, prende lo spazio libero fino a 200px e a
                        //pannello stretto si restringe fino a 60px. Nel Menabo' resta senza massimo (I20-1241).
                        .css({ width: (isTracciato?'200px':'30%'), flexGrow: '1', height:'30px', marginRight: '10px' ,display: 'none', color: 'lightblue', flexShrink: '1', minWidth: '60px', maxWidth: (isTracciato ? '200px' : '') }) // Nascondiamo il campo di testo
                        .on('keyup', function () {
                            let campo = this;
                            let filtro = $(this).closest('.filtro');
                            //I20-1043: si cerca quando l'operatore smette di scrivere, e il risultato
                            //di una ricerca superata non si disegna.
                            me.programmaRicercaTesto(campo, async function (eAncoraValida) {
                                var resRicerca = await me.ricercaFiltro(filtro);
                                if(isTracciato && eAncoraValida()){
                                    await aggiornaTracciatoPostRicerca(resRicerca);
                                }
                            });
                        })
                )
                .append(
                    $('<button></button>')
                        .html('&times;') // X di chiusura
                        .css({
                            backgroundColor: 'red',
                            color: 'white',
                            border: 'none',
                            padding: '5px',
                            borderRadius: '50%',
                            width: '20px',
                            height: '20px',
                            textAlign: 'center',
                            lineHeight: '15px',
                            fontSize: '12px',
                            //TASK-939e580f: la X del criterio resta sempre visibile.
                            flexShrink: '0'
                        })
                        .on('click', async function () {
                            let filtro = $(this).closest('.filtro');
                            $(this).closest('.criterio').remove(); // Rimuove il criterio dalla UI

                            var resRicerca = await me.ricercaFiltro(filtro);
                            if(isTracciato){
                                aggiornaTracciatoPostRicerca(resRicerca);
                                onResizeTab1Tracciato();
                            }
                        })
                )
        );

        //I20-1118: popola il criterio con chiave, operatore e valore. La usano i criteri salvati, alla
        //creazione, e l'incolla di un criterio copiato: le due strade mostrano il criterio allo stesso modo.
        const applicaCriterio = (criterio) => {
            //popoliamo i campi con i valori del criterio
            criterioHtml.find('.filtro-chiave-hidden').val(criterio.chiave);
            //criterioHtml.find('.filtro-valore-hidden').text(criterio.chiave);

            let filtroOperatore = criterioHtml.find('.filtro-operatore');
            Menu.setPickerValue(filtroOperatore, criterio.operatore, false);
            let filtroChiave = criterioHtml.find('.filtro-chiave');
            let filtroValore = criterioHtml.find('.filtro-valore-tendina');

            const campoAssociato = pluginMiddleware.getCampo("campiFiltro").find(c => c.campoAssociato === criterio.chiave);
            let impaginaTutto = false;
            if(criterio.chiave == 'Referenza.Codice' && criterio.operatore == '!=' && criterio.valore == '999999999999999999999999999999999999999999999999999')
            {
                impaginaTutto = true;
            }
            if (campoAssociato != null || impaginaTutto) {
                //criterioHtml.find('.filtro-chiave').val(impaginaTutto ? "Impagina tutto" : criterio.chiave);
                Menu.setPickerValue(filtroChiave, impaginaTutto ? "Impagina tutto" : criterio.chiave, false);
                if(impaginaTutto) {
                    //nascondiamo la tendina e mostriamo il campo di testo
                    criterioHtml.find('.filtro-valore-tendina').css({ display: 'none' });
                    criterioHtml.find('.filtro-valore-hidden').css({ display: 'none' });
                    criterioHtml.find('.filtro-valore-hidden').val(criterio.valore);
                    criterioHtml.find('.filtro-operatore').css({ display: 'none' });
                }
                else if (campoAssociato.tendina) {
                    // mostriamo la tendina e nascondiamo il campo di testo
                    criterioHtml.find('.filtro-valore-tendina').css({ display: 'block' });
                    criterioHtml.find('.filtro-valore-hidden').css({ display: 'none' });

                    // cerchiamo il .filtro-valore, svuotiamo le option della tendina e le popoliamo con i valori trovati in trovaValoriPerTendinaValueDelFiltro
                    const valoriTrovati = filtri.trovaValoriPerTendinaValueDelFiltro(campoAssociato.campoAssociato);
                    //const filtroValoreSelect = criterioHtml.find('.filtro-valore-tendina');
                    const filtroValoreSelect = criterioHtml.find('.filtro-valore-tendina').find("sp-menu");
                    filtroValoreSelect.empty();
                    filtroValoreSelect.append(
                        //$('<option></option>').text('Seleziona Valore').val('')
                        $('<sp-menu-item></sp-menu-item>').text('Seleziona Valore').val('')
                    );
                    filtroValoreSelect.append(
                        $('<sp-menu-item></sp-menu-item>').text('Valore Libero').val('Valore Libero')
                    );
                    valoriTrovati.forEach(valore => {
                        filtroValoreSelect.append(
                            $('<sp-menu-item></sp-menu-item>').text(valore).val(valore)
                        );
                    });
                    if (criterio.valore != null && criterio.valore !== '') {
                        //controlliamo se il valore è presente nella tendina
                        //if (filtroValoreSelect.find(`option[value="${criterio.valore}"]`).length) {
                        if (filtroValoreSelect.find(`sp-menu-item[value="${criterio.valore}"]`).length) {
                            //criterioHtml.closest('.criterio').find('.filtro-valore-tendina').val(criterio.valore);
                            Menu.setPickerValue(filtroValore, criterio.valore, false);
                        }
                        else{
                            criterioHtml.closest('.criterio').find('.filtro-valore-tendina').css({ display: 'none' });
                            criterioHtml.closest('.criterio').find('.filtro-valore-hidden').css({ display: 'block' });
                            criterioHtml.closest('.criterio').find('.filtro-valore-hidden').val(criterio.valore);
                        }
                        // criterioHtml.find('.filtro-valore-tendina option').each(function () {
                        //     if ($(this).val() === criterio.valore) {
                        //       $(this).prop('selected', true);
                        //     } else {
                        //       $(this).prop('selected', false);
                        //     }
                        //   });
                    }
                    criterioHtml.closest('.criterio').find('.filtro-valore-hidden').val(criterio.valore);
                    hideDatePicker(criterioHtml.closest('.criterio'));
                }
                else if (isCampoData(campoAssociato)) {
                    showDatePickerForCampo(criterioHtml.closest('.criterio'), criterio.valore, filtri.campoConOrario(campoAssociato));
                }
                else {
                    //nascondiamo la tendina e mostriamo il campo di testo
                    criterioHtml.closest('.criterio').find('.filtro-valore-tendina').css({ display: 'none' });
                    criterioHtml.closest('.criterio').find('.filtro-valore-hidden').css({ display: 'block' });
                    criterioHtml.closest('.criterio').find('.filtro-valore-hidden').val(criterio.valore);
                    hideDatePicker(criterioHtml.closest('.criterio'));
                }
            }
            else {
                //nascondiamo la tendina e mostriamo il campo di testo
                criterioHtml.closest('.criterio').find('.filtro-valore-tendina').css({ display: 'none' });
                criterioHtml.closest('.criterio').find('.filtro-valore-hidden').css({ display: 'block' });
                criterioHtml.closest('.criterio').find('.filtro-valore-hidden').val(criterio.valore);
                hideDatePicker(criterioHtml.closest('.criterio'));


                criterioHtml.closest('.criterio').find('.filtro-chiave').css({ display: 'none' });
                criterioHtml.closest('.criterio').find('.filtro-chiave-hidden').css({ display: 'block' });
                criterioHtml.closest('.criterio').find('.filtro-chiave-hidden').val(criterio.chiave);
                
            }

        };

        if(criterio != null){
            //se criterio non è null, significa che stiamo modificando un criterio esistente
            applicaCriterio(criterio);
        }

        // Stato finale UI criterio: se la chiave e' di tipo data, il date picker deve restare visibile.
        const chiaveFinale = criterioHtml.find('.filtro-chiave-hidden').val();
        const campoFinale = pluginMiddleware.getCampo("campiFiltro").find(c => c.campoAssociato === chiaveFinale);
        if (isCampoData(campoFinale)) {
            showDatePickerForCampo(criterioHtml, criterioHtml.find('.filtro-valore-hidden').val(), filtri.campoConOrario(campoFinale));
        }


        if (!isTracciato){
            criterioHtml.find("sp-picker").each(function(){
                Menu.setPickerWidthHack($(this));
            });
        }

        if(isTracciato){
            onResizeTab1Tracciato();
        }

        this.refreshNarrow(body);
    },

    creaPickerTemplateFiltro(templates, onTemplateSelected) {
        const picker = $("<sp-picker></sp-picker>")
            .attr("maxwidth", "300px")
            .attr("minwidth", "200px")
            .addClass("filtro-template-picker")
            .css({
                fontSize: "10px",
                width: "220px"
            })
            .attr("title", "Scegli template filtro");

        const menu = $("<sp-menu></sp-menu>")
            .attr("slot", "options")
            .css({
                whiteSpace: "nowrap"
            });

        menu.append(
            $("<sp-menu-item></sp-menu-item>")
                .attr("selected", "")
                .attr("value", "")
                .css({ fontSize: "10px" })
                .text("Seleziona template")
        );

        for (let i = 0; i < templates.length; i++) {
            menu.append(
                $("<sp-menu-item></sp-menu-item>")
                    .attr("value", i.toString())
                    .css({ fontSize: "10px" })
                    .text(templates[i].nomeTemplate)
            );
        }

        picker.append(menu);

        picker.on("change", function () {
            const selectedValue = $(this).val();

            if (selectedValue === "" || selectedValue == null)
                return;

            const selectedIndex = parseInt(selectedValue);
            const template = templates[selectedIndex];

            if (template == null)
                return;

            Menu.chiudiFloatingMenu();

            if (onTemplateSelected != null)
                onTemplateSelected(template);
        });

        return picker;
    },

    async applicaTemplateFiltro(bodyFiltro, template, isTracciato = false) {
        if (template == null || template.criteri == null || template.criteri.length === 0)
            return;

        for (let i = 0; i < template.criteri.length; i++) {
            this.addCriterio(bodyFiltro, template.criteri[i], isTracciato);
        }

        this.refreshNarrow(bodyFiltro);

        const resRicerca = await this.ricercaFiltro(bodyFiltro);

        if (isTracciato) {
            aggiornaTracciatoPostRicerca(resRicerca);
            onResizeTab1Tracciato();
        }
    },

    async apriMenuTemplateFiltri(e, bodyFiltro, isTracciato = false) {
        e.preventDefault();
        e.stopPropagation();

        try {
            const templates = await pluginMiddleware.getTemplateFiltri();

            if (templates == null || templates.length === 0) {
                messaggioUtente("Nessun template filtro disponibile", "warning");
                return;
            }

            const picker = this.creaPickerTemplateFiltro(
                templates,
                async (template) => {
                    await this.applicaTemplateFiltro(bodyFiltro, template, isTracciato);
                }
            );

            Menu.creaFloatingMenu({
                x: e.clientX,
                y: e.clientY,
                content: picker,
                className: "floating-menu-template-filtri"
            });

            Menu.setPickerWidthHack(picker);
        }
        catch (err) {
            console.error(err);
            messaggioUtente("Errore durante il caricamento dei template filtro", "error");
        }
    },

    /// I20-1012: l'operatore di un criterio detto in parole, per la frase che riassume il filtro:
    /// "IN" diventa "contiente", ">=" "e' maggiore o uguale di". Un operatore sconosciuto
    /// torna com'e'. Stava in utility.js, ma la usa solo refreshNarrow.
    getLetturaFacilitataDellaParola(parola)
    {
        if (parola=="IN")
        {
            return "contiente";
        }
        else if (parola=="!IN")
        {
            return "non contiente";
        }
        else if (parola=="=")
        {
            return "è uguale a";
        }
        else if (parola=="!=")
        {
            return "è diverso da";
        }
        else if (parola=="<")
        {
            return "è minore di";
        }
        else if (parola=="<=")
        {
            return "è minore o uguale di";
        }
        else if (parola==">")
        {
            return "è maggiore di";
        }
        else if (parola==">=")
        {
            return "è maggiore o uguale di";
        }

        return parola;
    },

    /// Il restringimento progressivo: quali valori restano possibili dati i criteri gia' scelti.
    refreshNarrow(filtroDiv)
    {
        const isCampoData = (campoAssociato) => {
            if (!campoAssociato || campoAssociato.tendina) {
                return false;
            }

            if (campoAssociato.isData === true || campoAssociato.isDate === true || campoAssociato.date === true || campoAssociato.data === true) {
                return true;
            }

            const candidateValues = [
                campoAssociato.tipo,
                campoAssociato.tipoCampo,
                campoAssociato.tipoValori,
                campoAssociato.fieldType,
                campoAssociato.inputType,
                campoAssociato.formato,
                campoAssociato.format
            ].filter(v => v != null);

            return candidateValues.some((v) => {
                const normalized = String(v).trim().toLowerCase();
                return normalized === 'data'
                    || normalized === 'date'
                    || normalized === 'datetime'
                    || normalized === 'dataora';
            });
        };

        const toItalianDate = (value) => {
            if (value == null) {
                return '';
            }

            const normalized = String(value).trim();
            if (normalized === '') {
                return '';
            }

            const enMatch = normalized.match(/^(\d{4})\/(\d{2})\/(\d{2})$/);
            if (enMatch) {
                return enMatch[3] + '/' + enMatch[2] + '/' + enMatch[1];
            }

            return normalized;
        };

        let narrazione="";

        let count=0;
        filtroDiv.find('.criterio').each(function () {
            let chiave = $(this).find('.filtro-chiave-hidden').val();
            let operatore = $(this).find('.filtro-operatore').val();
            let valoreTendina = $(this).find('.filtro-valore-hidden').val();
            const campoAssociato = pluginMiddleware.getCampo("campiFiltro").find(c => c.campoAssociato === chiave);
            const valoreVisualizzato = isCampoData(campoAssociato) ? toItalianDate(valoreTendina) : valoreTendina;

            if (count>0)
                narrazione += " +  ";
            // Aggiungiamo il criterio solo se la chiave è selezionata
            if (chiave!="")
            {
                if (operatore == "IN" || operatore == "!IN")
                {
                    narrazione += "<b>"+ (valoreVisualizzato==""?"<VUOTO>":valoreVisualizzato)  + " " + filtri.getLetturaFacilitataDellaParola(operatore) + " " + chiave + "</b>";
                }
                else
                {
                    narrazione +=  "<b>"+ chiave + " " + filtri.getLetturaFacilitataDellaParola(operatore) + " " + (valoreVisualizzato==""?"<VUOTO>":valoreVisualizzato) + "</b>";
                }

                count++;
            }

        });

        filtroDiv.find(".filtro-narrow").html(narrazione);
    },

    /// Guarda nel tracciato quali valori esistono davvero per quel campo, cosi' la tendina
    /// propone solo cose che si possono trovare.
    trovaValoriPerTendinaValueDelFiltro(chiave, scope = null){
        let listaTracciato = readFile(Utility.percorsoListaKit(idKitLavorazione));
        if(listaTracciato == null){
            messaggioUtente("Code FLT-01 Lista non scaricata, si consiglia di scaricarla dalla schermata home per accedere alle informazioni delle corrispondenze filtro", "warning");
            return [];
        }
        //nel file scaricato troveremo la chiave records (lista), noi dobbiamo controllore in ogni lista il suo recordInTracciato e cercare la chiave (stringa)
        //usando [chiave]. Poi compon iamo un hash con tutti i risultati trovati e lo stampiamo in un array
        let valoriTrovati = new Set();
        listaTracciato.records.forEach(record => {
            if (record.recordInTracciato) {
                if (scope != null) {
                    //percorriamo lo scope per cercare al suo termine la chiave, lo scope è una stringa ad esempio "rev.prova"
                    //inoltre può presentare la dicitura "rev.prova||" in quel caso facciamo uno spli per || e ogni risultato è uno scope da provare in ordine finchè non troviamo il primo valido
                    //un risultato di split di "" indica che lo scope è null
                    let possibleScopes = scope.split('||');
                    let trovato = false;
                    for (let posScope of possibleScopes) {
                        let currentRecord = record.recordInTracciato;
                        let parts = posScope.split('.');
                        for (let part of parts) {
                            if (part != "") {
                                if (currentRecord[part] !== undefined) {
                                    currentRecord = currentRecord[part];
                                } else {
                                    currentRecord = null;
                                    break;
                                }
                            }
                        }

                        for (let part of chiave.split('||')) {
                            if (part != "") {
                                if (currentRecord && currentRecord[part] !== undefined) {

                                    //se il valore è un array, lo aggiungiamo tutto, altrimenti lo aggiungiamo come stringa
                                    if (Array.isArray(currentRecord[part])) {
                                        currentRecord[part].forEach(valore => {
                                            valoriTrovati.add(valore);
                                        });
                                    } else {
                                        valoriTrovati.add(currentRecord[part]);
                                    }
                                    trovato = true;
                                }
                                else if (posScope == possibleScopes[possibleScopes.length - 1]) {
                                    valoriTrovati.add("");
                                }
                            }
                        }

                        if (trovato) {
                            break; // usciamo dal ciclo for non appena troviamo un valore valido
                        }

                    }
                }
                else {
                    for (let part of chiave.split('||')) {
                        if (part != "") {
                            if (record.recordInTracciato[part] != undefined) {
                                //se il valore è un array, lo aggiungiamo tutto, altrimenti lo aggiungiamo come stringa
                                if (Array.isArray(record.recordInTracciato[part])) {
                                    record.recordInTracciato[part].forEach(valore => {
                                        valoriTrovati.add(valore);
                                    });
                                } else {
                                    valoriTrovati.add(record.recordInTracciato[part]);
                                }
                            }
                            else {
                                valoriTrovati.add("");
                            }
                        }
                    }
                }

            }
        });

        let valoriTrovatiArray = Array.from(valoriTrovati);
        if (chiave === "etichetteVisual") {
            valoriTrovati = pluginMiddleware.applicaSchemaDiOrdinamentoConPesi(
                valoriTrovatiArray,
                "",
                "etichetteRef"
            );
        }
        else {
            //I20-1198: se il plugin di agenzia dichiara uno schema di ordinamento col nome del campo (per
            //Edro21 «sigla_reparto», l'ordine merceologico dei reparti) i valori escono in quell'ordine, e
            //quelli che lo schema non elenca restano in fondo nell'ordine della lista. Senza schema non
            //cambia niente: prima la tendina aveva solo l'ordine in cui i valori comparivano nella lista.
            valoriTrovatiArray = pluginMiddleware.applicaSchemaDiOrdinamentoConPesi(valoriTrovatiArray, "", chiave) || valoriTrovatiArray;
        }
        //convertiamo il set in un array e lo ritorniamo
        return valoriTrovatiArray;
    },

    /// Scrive i filtri in Filtri.json, nella cartella di lavorazione.
    salvaFiltri(){
        let pagina = $('#dialogFiltri').data('pagina');

        let me = this;

        //I20-1216: i filtri della finestra li legge leggiFiltriFinestra, la stessa lettura di Copia filtri.
        const filtri_arr = this.leggiFiltriFinestra();

        // Leggiamo il file Filtri.json

        const ObjFiltri = readFile(filtri.getNomeFileFiltriJson());
        if (!ObjFiltri || !ObjFiltri.source) {
            // Se il file non esiste, creiamo una nuova struttura
            ObjFiltri = { source: [] };
        }
        // Troviamo la pagina esistente o creiamo una nuova
        let paginaFiltri = ObjFiltri.source.find(item => item.pagina === pagina);
        //calcoliamo il limite della pagina, è pari alla somma dei limiti di tutti i filtri
        let limiteTotale = "";
        let count = 0;
        filtri_arr.forEach(filtro => {
            if (filtro.limite === 0) {
                if( count > 0){
                    limiteTotale += " + ";
                }
                limiteTotale += "Ill.";
            }
            else{
                if( count > 0){
                    limiteTotale += " + ";
                }
                limiteTotale += filtro.limite;
            }
            count++;
        });
        if (!paginaFiltri) {
            paginaFiltri = { pagina: pagina, filtri: [], active:true, limite: limiteTotale, blocco: false };
            ObjFiltri.source.push(paginaFiltri);
        }
        else {
            paginaFiltri.limite = limiteTotale; // Aggiorniamo il limite della pagina
        }
        // Aggiorniamo i filtri della pagina
        paginaFiltri.filtri = filtri_arr;

        //se l'ordine corrente è 999 e ci sono filtri allora aggiorniamo l'ordine al massimo ordine +1
        if (paginaFiltri.ordine === 999 && !paginaFiltri.blocco && filtri_arr.length > 0) {
            const ordiniValidi = ObjFiltri.source
                .map(item => item.ordine)
                .filter(ordine => typeof ordine === 'number' && ordine !== 999);
            let maxOrdine = ordiniValidi.length ? Math.max(...ordiniValidi) : 0;

            paginaFiltri.ordine = maxOrdine + 1;
        }

        if (filtri.length === 0) {
            let ordineCorrente = paginaFiltri.ordine;
            ObjFiltri.source.forEach(item => {
                if (item.pagina != pagina && item.ordine != 999 && item.ordine > ordineCorrente) {
                    item.ordine--;
                }
            });
            paginaFiltri.ordine = 999;
        }
        // Salviamo il file Filtri.json
        Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));    

        this.visualizzaHomePageFiltri();

        Modali.chiudiModal();
    },

    /// I20-1216: i filtri mostrati nella finestra aperta, come li salva la Conferma: per ognuno il
    /// limite e i criteri con la chiave scelta, nell'ordine in cui si vedono. Un filtro senza criteri
    /// resta fuori, ma conta per l'ordine, come prima.
    /// I20-1187: solo quelli della finestra aperta. '#bodyFiltri .filtro' prendeva anche i filtri rimasti
    /// nel modello nascosto di index.html, e un filtro tolto tornava a ogni Conferma.
    leggiFiltriFinestra() {
        const filtri_arr = [];
        let ordine = 0;
        this.corpoFiltriAperto().children('.filtro').each(function () {
            ordine++;
            //I20-1312: la lettura di un filtro e' in leggiFiltro, la stessa di Copia e Duplica filtro.
            const filtro = filtri.leggiFiltro($(this), ordine);

            // Aggiungiamo il filtro solo se ha criteri
            if (filtro != null) {
                filtri_arr.push(filtro);
            }
        });

        return filtri_arr;
    },

    /// I20-1312: un filtro della finestra, letto come lo salva la Conferma: il limite e i criteri con
    /// la chiave scelta. Un filtro senza criteri da' null.
    leggiFiltro(filtroDiv, ordine = 1) {
        let limite = filtroDiv.find('input[type="number"]').val();
        let criteri = [];
        filtroDiv.find('.criterio').each(function () {
            let chiave = $(this).find('.filtro-chiave-hidden').val();
            let operatore = $(this).find('.filtro-operatore').val();
            let valoreTendina = $(this).find('.filtro-valore-hidden').val();

            // Aggiungiamo il criterio solo se la chiave è selezionata
            //I20-1227: la stessa regola che decide se sotto il filtro si vedono i prodotti.
            if (filtri.criterioCompilato(chiave, operatore)) {
                criteri.push({
                    chiave: chiave,
                    operatore: operatore,
                    valore: valoreTendina
                });
            }
        });

        if (criteri.length === 0) {
            return null;
        }
        return {
            limite: parseInt(limite),
            ordine: ordine, // Ordine da gestire in futuro
            criteri: criteri
        };
    },

    /// TASK-0c931089: la regola (per documento se controlloNomeFileFiltri) e' in Utility.percorsoFiltri,
    /// la stessa del conteggio e delle referenze escluse.
    getNomeFileFiltriJson(){
        return Utility.percorsoFiltri();
    },

    /// TASK-11da31cc: i filtri si salvano per numero di pagina. Con una pagina aggiunta, per esempio dal
    /// pannello Pagine di InDesign, le pagine dopo cambiano numero: i loro filtri le seguono.
    /// TASK-d8441296: anche con pagine eliminate o spostate (decisione dell'operatore del 17/12, al posto
    /// di quella del 10/12 per cui restavano sul loro numero). Per una pagina eliminata: senza filtri si
    /// toglie e basta; con filtri si chiede conferma; con filtri "pilota", che valgono anche per le
    /// pagine seguenti (la pagina dopo non ha filtri ne' blocco), si chiede e, confermando, i filtri
    /// passano alla pagina dopo. Senza conferma i filtri restano sul loro numero.
    /// Per capire cosa e' cambiato, il file tiene in pagineDocumenti, per ogni documento, gli id delle
    /// sue pagine nell'ordine dell'ultimo allineamento.

    /// Il numero di una voce dopo l'inserimento di pagine: inserite sono i numeri che le pagine nuove
    /// hanno nel documento. Ogni pagina inserita prima o al posto della voce la sposta avanti di uno.
    numeroDopoInserimento(numero, inserite) {
        let nuovo = numero;
        (inserite || []).slice().sort((a, b) => a - b).forEach(function (inserita) {
            if (inserita <= nuovo) {
                nuovo++;
            }
        });
        return nuovo;
    },

    /// Allinea i filtri alle pagine del documento. pagine: [{ id, name }] nell'ordine del documento;
    /// documento: il suo nome. Restituisce { objFiltri, cambiato, inserite, spostate, messaggio }: cambiato
    /// se il file va riscritto, spostate quante voci hanno cambiato numero. Pura.
    /// TASK-d8441296: eliminaFiltri e' la decisione dell'operatore per le pagine eliminate che avevano
    /// filtri (true elimina, o passa alla pagina dopo i filtri pilota; false lascia tutto sul suo numero).
    /// Se servirebbe e manca (null), l'esito ha daConfermare ed eliminateConFiltri ([{ numero, pilota }])
    /// e non cambia niente, nemmeno il registro. Nell'esito anche eliminati: le voci con filtri tolte.
    allineaFiltriAllePagine(objFiltri, documento, pagine, eliminaFiltri = null) {
        const obj = objFiltri != null && typeof objFiltri === "object" ? objFiltri : { source: [] };
        if (!Array.isArray(obj.source)) {
            obj.source = [];
        }
        const elenco = (pagine || []).filter(p => p != null);
        const ids = elenco.map(p => p.id);
        const chiave = String(documento == null ? "" : documento);
        const registro = obj.pagineDocumenti != null && typeof obj.pagineDocumenti === "object" ? obj.pagineDocumenti : {};
        const prima = Array.isArray(registro[chiave]) ? registro[chiave] : null;
        const esito = { objFiltri: obj, cambiato: false, inserite: [], spostate: 0, eliminati: 0, messaggio: null, daConfermare: false, eliminateConFiltri: [] };

        if (prima != null && prima.length === ids.length && prima.every((id, i) => id === ids[i])) {
            return esito;
        }

        //Solo pagine aggiunte: tutte quelle di prima ci sono ancora, e ce ne sono di nuove.
        const diPrima = new Set(prima || []);
        const tutteCiSono = prima != null && prima.every(id => ids.indexOf(id) >= 0);
        const numerico = /^\d+$/;
        if (tutteCiSono && ids.length > prima.length && elenco.every(p => numerico.test(String(p.name)))) {
            const inserite = elenco.filter(p => !diPrima.has(p.id)).map(p => parseInt(p.name, 10));
            const me = this;
            obj.source.forEach(function (voce) {
                if (voce == null || !numerico.test(String(voce.pagina))) {
                    return;
                }
                const numero = parseInt(voce.pagina, 10);
                const nuovo = me.numeroDopoInserimento(numero, inserite);
                if (nuovo !== numero) {
                    voce.pagina = typeof voce.pagina === "number" ? nuovo : String(nuovo);
                    esito.spostate++;
                }
            });
            esito.inserite = inserite.sort((a, b) => a - b);
            if (esito.spostate > 0) {
                esito.messaggio = inserite.length === 1
                    ? "Pagina aggiunta in " + inserite[0] + ": i filtri dalla pagina " + inserite[0] + " in poi sono scalati di una pagina."
                    : "Pagine aggiunte (" + esito.inserite.join(", ") + "): i filtri sono scalati con le loro pagine.";
            }
        }
        else if (prima != null) {
            //TASK-d8441296: pagine eliminate o spostate. I numeri vanno per posizione: la prima pagina ha il
            //numero base, le altre seguono senza buchi. Se i nomi non sono cosi' (sezioni con numerazione
            //propria) non si sposta niente, come prima.
            const base = elenco.length > 0 && numerico.test(String(elenco[0].name)) ? parseInt(elenco[0].name, 10) : null;
            const posizionali = base != null && elenco.every((p, i) => String(p.name) === String(base + i));
            const diAdesso = new Set(ids);
            const nessunaNuova = ids.every(id => diPrima.has(id));
            if (posizionali && nessunaNuova && ids.length < prima.length) {
                const pianoEliminazione = this._pianoEliminazione(obj, prima, diAdesso, base);
                if (pianoEliminazione.length > 0 && eliminaFiltri == null) {
                    esito.daConfermare = true;
                    esito.eliminateConFiltri = pianoEliminazione.map(e => ({ numero: e.numero, pilota: e.pilota }));
                    return esito;
                }
                if (pianoEliminazione.length === 0 || eliminaFiltri === true) {
                    this._applicaEliminazione(obj, prima, ids, diAdesso, base, pianoEliminazione, esito);
                }
            }
            else if (posizionali && nessunaNuova && tutteCiSono && ids.length === prima.length) {
                this._applicaSpostamento(obj, prima, ids, base, esito);
            }
            else if (posizionali && !(tutteCiSono && ids.length > prima.length)) {
                esito.messaggio = "Le pagine del documento sono cambiate in piu' modi insieme: i filtri restano sui loro numeri di pagina. Controllali nel Menabo'.";
            }
        }

        registro[chiave] = ids;
        obj.pagineDocumenti = registro;
        esito.cambiato = true;
        return esito;
    },

    /// TASK-d8441296: la voce del file per un numero di pagina, o null.
    _voceDellaPagina(obj, numero) {
        return obj.source.find(v => v != null && /^\d+$/.test(String(v.pagina)) && parseInt(v.pagina, 10) === numero) || null;
    },

    /// TASK-d8441296: una voce con filtri suoi.
    _voceConFiltri(voce) {
        return voce != null && Array.isArray(voce.filtri) && voce.filtri.length > 0;
    },

    /// TASK-d8441296: una pagina su cui continuano i filtri di quella prima: senza filtri suoi e senza blocco
    /// (nella griglia del Menabo' e' la barra verde).
    _paginaLibera(voce) {
        return voce == null || (!this._voceConFiltri(voce) && !voce.blocco);
    },

    /// TASK-d8441296: le pagine eliminate che avevano filtri, nella numerazione di prima: [{ numero, pilota,
    /// verso }]. Pilota: la prima pagina rimasta dopo esiste ed e' libera, e libere sono anche le pagine
    /// eliminate in mezzo; verso e' il numero che quella pagina ha adesso.
    _pianoEliminazione(obj, prima, diAdesso, base) {
        const piano = [];
        prima.forEach((id, i) => {
            if (diAdesso.has(id) || !this._voceConFiltri(this._voceDellaPagina(obj, base + i))) {
                return;
            }
            let j = i + 1;
            let inMezzoLibere = true;
            while (j < prima.length && !diAdesso.has(prima[j])) {
                if (!this._paginaLibera(this._voceDellaPagina(obj, base + j))) {
                    inMezzoLibere = false;
                }
                j++;
            }
            const pilota = j < prima.length && inMezzoLibere && this._paginaLibera(this._voceDellaPagina(obj, base + j));
            piano.push({ numero: base + i, pilota: pilota, idDopo: pilota ? prima[j] : null });
        });
        return piano;
    },

    /// TASK-d8441296: applica le pagine eliminate. Le voci delle pagine rimaste vanno al loro numero nuovo,
    /// quelle oltre la fine scalano di quante pagine sono state eliminate; le voci delle pagine eliminate si
    /// tolgono, tranne quelle pilota, che prendono il posto della voce (libera) della pagina dopo.
    _applicaEliminazione(obj, prima, ids, diAdesso, base, piano, esito) {
        const numerico = /^\d+$/;
        const eliminate = prima.filter(id => !diAdesso.has(id)).length;
        const numeroDi = (id) => base + ids.indexOf(id);
        const piloti = new Map();
        const nuove = [];
        obj.source.forEach(voce => {
            if (voce == null || !numerico.test(String(voce.pagina))) {
                nuove.push(voce);
                return;
            }
            const numero = parseInt(voce.pagina, 10);
            const i = numero - base;
            let nuovo = numero;
            if (i >= 0 && i < prima.length) {
                if (!diAdesso.has(prima[i])) {
                    const eliminata = piano.find(e => e.numero === numero);
                    if (eliminata != null && eliminata.pilota) {
                        const verso = numeroDi(eliminata.idDopo);
                        piloti.set(verso, voce);
                        voce.pagina = typeof voce.pagina === "number" ? verso : String(verso);
                        esito.spostate++;
                        nuove.push(voce);
                    }
                    else if (eliminata != null) {
                        esito.eliminati++;
                    }
                    return;
                }
                nuovo = numeroDi(prima[i]);
            }
            else if (i >= prima.length) {
                nuovo = numero - eliminate;
            }
            if (nuovo !== numero) {
                voce.pagina = typeof voce.pagina === "number" ? nuovo : String(nuovo);
                esito.spostate++;
            }
            nuove.push(voce);
        });
        //La voce libera della pagina dopo lascia il posto ai filtri pilota.
        obj.source = nuove.filter(voce => {
            if (voce == null || !numerico.test(String(voce.pagina))) {
                return true;
            }
            const pilota = piloti.get(parseInt(voce.pagina, 10));
            return pilota == null || pilota === voce;
        });
        const numeri = prima.map((id, i) => diAdesso.has(id) ? null : base + i).filter(n => n != null);
        if (esito.spostate > 0 || esito.eliminati > 0) {
            const parti = [(numeri.length === 1 ? "Pagina " + numeri[0] + " eliminata" : "Pagine eliminate (" + numeri.join(", ") + ")") + ": i filtri delle pagine seguenti sono scalati indietro."];
            const conFiltri = piano.filter(e => !e.pilota).map(e => e.numero);
            const conPiloti = piano.filter(e => e.pilota).map(e => e.numero);
            if (conFiltri.length > 0) {
                parti.push("Eliminati i filtri " + (conFiltri.length === 1 ? "della pagina " : "delle pagine ") + conFiltri.join(", ") + ".");
            }
            if (conPiloti.length > 0) {
                parti.push("I filtri " + (conPiloti.length === 1 ? "della pagina " : "delle pagine ") + conPiloti.join(", ") + " sono passati alla pagina dopo.");
            }
            esito.messaggio = parti.join(" ");
        }
    },

    /// TASK-d8441296: pagine spostate, stesse pagine in un altro ordine: ogni voce segue la sua pagina.
    /// Le voci oltre la fine restano dove sono.
    _applicaSpostamento(obj, prima, ids, base, esito) {
        const numerico = /^\d+$/;
        obj.source.forEach(voce => {
            if (voce == null || !numerico.test(String(voce.pagina))) {
                return;
            }
            const numero = parseInt(voce.pagina, 10);
            const i = numero - base;
            if (i < 0 || i >= prima.length) {
                return;
            }
            const nuovo = base + ids.indexOf(prima[i]);
            if (nuovo !== numero) {
                voce.pagina = typeof voce.pagina === "number" ? nuovo : String(nuovo);
                esito.spostate++;
            }
        });
        if (esito.spostate > 0) {
            esito.messaggio = "Pagine spostate: i filtri hanno seguito le loro pagine.";
        }
    },

    /// TASK-d8441296: l'esito di un allineamento ha cambiato i numeri dei filtri.
    pagineRinumerate(esito) {
        return esito != null && (esito.spostate > 0 || esito.eliminati > 0);
    },

    /// TASK-d8441296: la domanda per le pagine eliminate che avevano filtri ([{ numero, pilota }]).
    domandaEliminazione(eliminate) {
        const numeri = eliminate.map(e => e.numero);
        const conFiltri = eliminate.filter(e => !e.pilota).map(e => e.numero);
        const piloti = eliminate.filter(e => e.pilota).map(e => e.numero);
        const parti = [numeri.length === 1
            ? "Hai eliminato la pagina " + numeri[0] + ", che aveva dei filtri."
            : "Hai eliminato le pagine " + numeri.join(", ") + ", che avevano dei filtri."];
        if (conFiltri.length > 0) {
            parti.push("Con Conferma i filtri " + (conFiltri.length === 1 ? "della pagina " : "delle pagine ") + conFiltri.join(", ") + " si eliminano.");
        }
        if (piloti.length > 0) {
            parti.push("I filtri " + (piloti.length === 1 ? "della pagina " : "delle pagine ") + piloti.join(", ") + " valevano anche per le pagine seguenti: con Conferma passano alla pagina dopo.");
        }
        parti.push("I filtri delle pagine seguenti scalano indietro. Con Annulla tutti i filtri restano sui loro numeri di pagina.");
        return parti.join(" ");
    },

    /// TASK-d8441296: c'e' gia' una domanda aperta sulle pagine eliminate: un altro allineamento aspetta.
    decisioneEliminazioneInCorso: false,

    /// Allinea il file dei filtri alle pagine del documento in lavorazione e lo riscrive se serve.
    /// Restituisce l'esito di allineaFiltriAllePagine, o null se non c'e' niente da allineare.
    /// TASK-d8441296: asincrona: per pagine eliminate con filtri chiede conferma e riallinea con la risposta.
    /// Se nel frattempo il documento in lavorazione e' cambiato non scrive niente: si chiedera' tornandoci.
    async allineaAllePagineDelDocumento() {
        if (filtri.decisioneEliminazioneInCorso) {
            return null;
        }
        try {
            if (typeof docInLavorazione === "undefined" || docInLavorazione == null || !docInLavorazione.isValid) {
                return null;
            }
            const leggi = () => ({
                objFiltri: readFile(filtri.getNomeFileFiltriJson()),
                pagine: docInLavorazione.pages.everyItem().getElements().map(p => ({ id: p.id, name: p.name }))
            });
            let lettura = leggi();
            if (!lettura.objFiltri) {
                return null;
            }
            let esito = filtri.allineaFiltriAllePagine(lettura.objFiltri, docInLavorazione.name, lettura.pagine);
            if (esito.daConfermare) {
                const documento = docInLavorazione;
                let conferma = false;
                filtri.decisioneEliminazioneInCorso = true;
                try {
                    conferma = await Modali.confirm(filtri.domandaEliminazione(esito.eliminateConFiltri));
                }
                finally {
                    filtri.decisioneEliminazioneInCorso = false;
                }
                if (docInLavorazione !== documento || docInLavorazione == null || !docInLavorazione.isValid) {
                    return null;
                }
                lettura = leggi();
                if (!lettura.objFiltri) {
                    return null;
                }
                esito = filtri.allineaFiltriAllePagine(lettura.objFiltri, docInLavorazione.name, lettura.pagine, conferma === true);
            }
            if (esito.cambiato) {
                Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(esito.objFiltri));
            }
            if (esito.messaggio) {
                messaggioUtente(esito.messaggio, "info", false, 8);
            }
            return esito;
        }
        catch (e) {
            console.error("Code FLT-30 Filtri non allineati alle pagine del documento: " + e);
            return null;
        }
    },

    /// TASK-11da31cc: le pagine del documento sono cambiate (InddEvents.EVENT_PAGES_CHANGED). I filtri si
    /// allineano; se sono scalati, la finestra dei filtri di una pagina aperta indicherebbe un'altra
    /// pagina e si chiude. Poi la griglia del Menabo' si ridisegna: i suoi pulsanti erano quelli di prima.
    /// TASK-d8441296: si ridisegna solo se il Menabo' e' aperto. Chiuso, basta il file allineato: la griglia
    /// si disegna quando l'operatore lo apre, senza "Lettura filtri in corso..." sopra un'altra schermata.
    async dopoCambioPagine() {
        const esito = await filtri.allineaAllePagineDelDocumento();
        if (filtri.pagineRinumerate(esito) && filtri.corpoFiltriAperto().length > 0) {
            Modali.chiudiModal();
            messaggioUtente("La finestra dei filtri di pagina si e' chiusa: con le pagine cambiate i numeri dei filtri sono cambiati. Le modifiche non confermate non sono state salvate.", "warning", false, 8);
        }
        if (filtri.menaboAperto()) {
            await filtri.visualizzaHomePageFiltri();
        }
    },

    /// TASK-d8441296: il Menabo' dei filtri e' la scheda in vista. openTab mostra la scheda chiesta e il
    /// suo contenitore e nasconde tutte le altre con il loro.
    menaboAperto() {
        if (typeof document === "undefined") {
            return false;
        }
        const scheda = document.getElementById("filtriTab");
        return scheda != null && scheda.style.display !== "none"
            && scheda.parentNode != null && scheda.parentNode.style != null && scheda.parentNode.style.display !== "none";
    },

    /// I20-1216: dove Copia filtri mette i filtri della pagina. Il localStorage del Plugin resta anche
    /// cambiando documento, come la copia del criterio ('criterioCopia'): cosi' i filtri si incollano
    /// anche nella lavorazione di un'altra promo.
    CHIAVE_COPIA_FILTRI: 'filtriCopia',

    /// I20-1216: quello che Copia filtri salva, dai filtri letti dalla finestra: limite, ordine e
    /// criteri di ognuno, e la pagina da cui vengono, solo come informazione.
    confezionaCopiaFiltri(filtriLetti, pagina = null) {
        return {
            pagina: pagina != null ? String(pagina) : null,
            filtri: (filtriLetti || []).map(filtro => ({
                limite: filtro.limite,
                ordine: filtro.ordine,
                criteri: (filtro.criteri || []).map(criterio => ({
                    chiave: criterio.chiave,
                    operatore: criterio.operatore,
                    valore: criterio.valore
                }))
            }))
        };
    },

    /// I20-1216: i filtri da incollare, dal testo che Copia filtri ha salvato, nell'ordine in cui erano
    /// nella finestra. Un testo assente o rovinato da' un elenco vuoto, e restano fuori i criteri senza
    /// chiave o senza operatore e i filtri che restano senza criteri, come fa la Conferma. Un limite
    /// che non e' un numero diventa 0.
    filtriDaIncollare(testo) {
        if (testo == null || testo === '') {
            return [];
        }
        let copia;
        try {
            copia = JSON.parse(testo);
        }
        catch (e) {
            return [];
        }
        if (copia == null || !Array.isArray(copia.filtri)) {
            return [];
        }
        const filtriValidi = [];
        copia.filtri.forEach((filtro, posizione) => {
            if (filtro == null || !Array.isArray(filtro.criteri)) {
                return;
            }
            const criteri = filtro.criteri
                .filter(c => c != null && c.chiave != null && String(c.chiave) !== '' && c.operatore != null)
                .map(c => ({ chiave: c.chiave, operatore: c.operatore, valore: c.valore != null ? c.valore : '' }));
            if (criteri.length === 0) {
                return;
            }
            const limite = parseInt(filtro.limite);
            filtriValidi.push({
                limite: isNaN(limite) ? 0 : limite,
                ordine: typeof filtro.ordine === 'number' ? filtro.ordine : posizione + 1,
                criteri: criteri
            });
        });
        return filtriValidi.sort((a, b) => a.ordine - b.ordine);
    },

    /// I20-1216: Copia filtri. Tutti i filtri della finestra, letti come li salva la Conferma, vanno
    /// nel localStorage del Plugin e prendono il posto di quelli copiati prima.
    copiaFiltri() {
        const letti = this.leggiFiltriFinestra();
        if (letti.length === 0) {
            Modali.popup('Errore', 'Nessun filtro da copiare: i filtri della pagina non hanno criteri.');
            return;
        }
        filtri.scriviCopiaFiltri(letti);
    },

    /// I20-1216: mette i filtri letti fra quelli copiati, al posto dei precedenti, per Incolla filtri.
    /// I20-1312: la usano Copia filtri e Copia filtro.
    scriviCopiaFiltri(letti) {
        try {
            localStorage.setItem(filtri.CHIAVE_COPIA_FILTRI, JSON.stringify(filtri.confezionaCopiaFiltri(letti, $('#dialogFiltri').data('pagina'))));
        }
        catch (e) {
            console.error('Errore durante la copia dei filtri:', e);
            Modali.popup('Errore', 'Copia dei filtri non riuscita: ' + e.message);
            return false;
        }
        messaggioUtente(letti.length == 1 ? 'Copiato 1 filtro' : 'Copiati ' + letti.length + ' filtri', 'success');
        return true;
    },

    /// I20-1312: Copia filtro, l'icona nella testata di un filtro. Solo quel filtro va fra quelli
    /// copiati, da incollare con Incolla filtri in qualunque pagina; la finestra non cambia e non si
    /// salva niente. Un filtro senza criteri lascia la copia di prima.
    copiaFiltro(filtroDiv) {
        const letto = filtri.leggiFiltro(filtroDiv);
        if (letto == null) {
            Modali.popup('Errore', 'Nessun criterio da copiare: il filtro non ha una chiave scelta.');
            return;
        }
        filtri.scriviCopiaFiltri([letto]);
    },

    /// I20-1312: Duplica filtro. Il filtro, letto come lo salva la Conferma, si rifa' dalla strada dei
    /// filtri salvati (addNewFiltro, con ricerca e conteggi) e va subito sotto l'originale. Non salva:
    /// la copia resta da confermare con Conferma. Prima si clonava il riquadro e si confermava tutta la
    /// pagina.
    async duplicaFiltro(filtroDiv) {
        const letto = filtri.leggiFiltro(filtroDiv);
        if (letto == null) {
            Modali.popup('Errore', 'Nessun criterio da duplicare: il filtro non ha una chiave scelta.');
            return;
        }
        const corpoFiltri = this.corpoFiltriAperto();
        if (!this.corpoFiltriAncoraAperto(corpoFiltri)) {
            return;
        }
        const nuovo = await this.addNewFiltro(letto, corpoFiltri);
        //Come in incollaFiltri: chiusa la finestra durante la ricerca, non c'e' piu' niente da spostare.
        if (nuovo != null && this.corpoFiltriAncoraAperto(corpoFiltri) && filtroDiv.parent()[0] === corpoFiltri[0]) {
            nuovo.insertAfter(filtroDiv);
        }
    },

    /// I20-1312: Incolla filtro, l'icona di un filtro non compilato (come l'incolla di un criterio
    /// nuovo). Al posto di quel filtro vanno i filtri copiati, con Copia filtro o con Copia filtri, nel
    /// loro ordine e dalla strada dei filtri salvati (addNewFiltro); poi il filtro vuoto si toglie. Non
    /// salva: si salva con Conferma. Senza filtri copiati avvisa e il filtro resta.
    async incollaFiltroAlPosto(filtroDiv) {
        const daIncollare = filtri.filtriDaIncollare(filtri.testoFiltriCopiati());
        if (daIncollare.length === 0) {
            Modali.popup('Errore', 'Nessun filtro copiato da incollare.');
            return;
        }
        const corpoFiltri = this.corpoFiltriAperto();
        for (const filtro of daIncollare) {
            //Come in incollaFiltri (I20-1187): chiusa la finestra, i filtri che restano non hanno piu'
            //dove andare.
            if (!this.corpoFiltriAncoraAperto(corpoFiltri) || filtroDiv.parent()[0] !== corpoFiltri[0]) {
                return;
            }
            const nuovo = await this.addNewFiltro(filtro, corpoFiltri);
            if (nuovo != null && this.corpoFiltriAncoraAperto(corpoFiltri) && filtroDiv.parent()[0] === corpoFiltri[0]) {
                nuovo.insertBefore(filtroDiv);
            }
        }
        if (this.corpoFiltriAncoraAperto(corpoFiltri) && filtroDiv.parent()[0] === corpoFiltri[0]) {
            filtroDiv.remove();
        }
    },

    /// I20-1312: i comandi nella testata di un filtro del Menabo', secondo la regola della Conferma:
    /// compilato, Copia filtro e Duplica filtro; non compilato, Incolla filtro. La chiama ricercaFiltro,
    /// che parte a ogni cambio dei criteri. I filtri del tracciato non hanno questi comandi.
    aggiornaComandiFiltro(filtro) {
        const compilato = filtri.filtroCompilato(filtri.criteriDelFiltro(filtro));
        filtro.find('.copia-filtro')
            .attr('src', compilato ? 'images/copy.png' : 'images/paste.png')
            .attr('title', compilato ? 'Copia filtro' : 'Incolla filtro');
        filtro.find('.duplica-filtro').css('display', compilato ? 'block' : 'none');
    },

    /// I20-1216: il testo dei filtri copiati, dal localStorage del Plugin; null se non si legge.
    testoFiltriCopiati() {
        try {
            return localStorage.getItem(filtri.CHIAVE_COPIA_FILTRI);
        }
        catch (e) {
            return null;
        }
    },

    /// I20-1216: Incolla filtri. I filtri copiati si aggiungono in coda a quelli della finestra, dalla
    /// stessa strada dei filtri salvati (addNewFiltro), che rifa' la ricerca sulla lista di questa
    /// lavorazione. Non salva: i filtri restano da confermare con Conferma.
    async incollaFiltri() {
        const daIncollare = filtri.filtriDaIncollare(filtri.testoFiltriCopiati());
        if (daIncollare.length === 0) {
            Modali.popup('Errore', 'Nessun filtro copiato da incollare.');
            return;
        }
        const corpoFiltri = this.corpoFiltriAperto();
        for (const filtro of daIncollare) {
            await Utility.sleep(1);
            //Come in apriFiltriPagina (I20-1187): chiusa la finestra, i filtri che restano non hanno
            //piu' dove andare.
            if (!this.corpoFiltriAncoraAperto(corpoFiltri)) {
                return;
            }
            await this.addNewFiltro(filtro, corpoFiltri);
        }
    },

    /// I20-1227: un criterio e' compilato quando ha la chiave scelta (e un operatore): e' la regola con
    /// cui la Conferma decide quali criteri salvare.
    criterioCompilato(chiave, operatore) {
        return chiave != null && String(chiave) !== '' && operatore != null;
    },

    /// I20-1227: un filtro e' compilato quando almeno un suo criterio lo e'. Un filtro appena aggiunto,
    /// senza chiave, trova tutta la lista: sotto non deve elencarla. criteri: [{ chiave, operatore }].
    filtroCompilato(criteri) {
        return Array.isArray(criteri) && criteri.some(c => c != null && filtri.criterioCompilato(c.chiave, c.operatore));
    },

    /// I20-1227: chiave e operatore dei criteri di un filtro della finestra, letti come li legge la Conferma.
    criteriDelFiltro(filtro) {
        const criteri = [];
        filtro.find('.criterio').each(function () {
            criteri.push({ chiave: $(this).find('.filtro-chiave-hidden').val(), operatore: $(this).find('.filtro-operatore').val() });
        });
        return criteri;
    },

    /// I20-1227: lo stile di una riga di prodotto: una riga sola, i puntini se non entra.
    STILE_RIGA_PRODOTTO_FILTRO: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' },

    /// I20-1227: la riga di un prodotto, con il testo intero nel suggerimento. I20-1312: nei riquadri
    /// delle icone (i) dei conteggi.
    rigaProdottoFiltro(riga) {
        const testo = filtri.testoProdottoFiltro(riga);
        return $('<div></div>').addClass('filtro-prodotto').css(filtri.STILE_RIGA_PRODOTTO_FILTRO).attr('title', testo).text(testo);
    },

    /// I20-1216: i prodotti che un filtro trova, impaginati e non, nell'ordine della lista della
    /// lavorazione: per ognuno il codice, la descrizione (quella del gruppo per un gruppo, come nei
    /// popup dei conteggi) e, se e' impaginato, la pagina.
    righeProdottiFiltro(nonImpaginati, impaginati) {
        const righe = [];
        const aggiungi = (record, impaginato) => {
            const r = (record && record.recordInTracciato) || {};
            const codice = r["Scatto.CodiceGruppo"] != null ? r["Scatto.CodiceGruppo"] : r["Referenza.Codice"];
            const conDescrizione = (r["Referenza.Codice"] == r["Scatto.CodiceGruppo"] || r.descrizione_gruppo == null) ? r : r.descrizione_gruppo;
            const descrizione = [conDescrizione["Descrizioni.Descrizione1"], conDescrizione["Descrizioni.Descrizione2"]]
                .filter(d => d != null && String(d).trim() !== '')
                .map(d => String(d).trim())
                .join(' ');
            righe.push({
                posizione: typeof record.index === 'number' ? record.index : Number.MAX_SAFE_INTEGER,
                codice: codice != null ? String(codice) : '',
                descrizione: descrizione,
                impaginato: impaginato,
                pagina: impaginato && record.paginaImpaginazione != null ? String(record.paginaImpaginazione) : null
            });
        };
        (nonImpaginati || []).forEach(record => aggiungi(record, false));
        (impaginati || []).forEach(record => aggiungi(record, true));
        righe.sort((a, b) => a.posizione - b.posizione);
        return righe.map(riga => ({ codice: riga.codice, descrizione: riga.descrizione, impaginato: riga.impaginato, pagina: riga.pagina }));
    },

    /// I20-1216: il testo della riga di un prodotto: "codice: descrizione", e la pagina se e'
    /// impaginato.
    testoProdottoFiltro(riga) {
        let testo = riga.codice + (riga.descrizione ? ': ' + riga.descrizione : '');
        if (riga.impaginato) {
            testo += riga.pagina ? ' (pag. ' + riga.pagina + ')' : ' (impaginato)';
        }
        return testo;
    },

    /// I20-1312: i prodotti di un gruppo della ricerca, impaginati o non impaginati, dalle righe di
    /// righeProdottiFiltro: restano nell'ordine della lista della lavorazione.
    righeDelGruppo(righe, impaginati) {
        return (righe || []).filter(riga => riga.impaginato === impaginati);
    },

    /// I20-1312: il contenuto del riquadro di un'icona (i) dei conteggi: tutti i prodotti del gruppo,
    /// ognuno con l'icona che copia il codice e la riga dell'elenco che stava sotto il filtro
    /// (rigaProdottoFiltro: una riga sola, i puntini, il testo intero nel suggerimento). Senza prodotti
    /// "Nessun prodotto".
    contenutoProdottiFiltro(righe) {
        const contenuto = $('<div></div>').addClass('filtro-prodotti-riquadro');
        if (righe.length === 0) {
            contenuto.append($('<div></div>').css({ color: '#777' }).text('Nessun prodotto'));
            return contenuto;
        }
        righe.forEach(riga => {
            const copia = $('<img src="images/copyToClipBoard.png" style="height: 14px; margin-right: 5px; cursor: pointer; flex: 0 0 auto;" />')
                .attr('title', 'Copia il codice')
                .on('click', function () {
                    const icona = $(this);
                    navigator.clipboard.writeText(riga.codice).then(() => {
                        icona.attr('src', 'images/check.png');
                        setTimeout(() => {
                            icona.attr('src', 'images/copyToClipBoard.png');
                        }, 1000);
                    });
                });
            //La riga stringe accanto all'icona: senza minWidth i puntini non scattano dentro un flex.
            const testo = filtri.rigaProdottoFiltro(riga).css({ flex: '1 1 auto', minWidth: '0' });
            contenuto.append(
                $('<div></div>').addClass('filtro-prodotto-riga').css({ display: 'flex', alignItems: 'center', marginBottom: '5px' }).append(copia, testo)
            );
        });
        return contenuto;
    },

    /// I20-1312: l'icona (i) accanto a un conteggio: al click apre il riquadro con i prodotti del gruppo.
    /// Prima ognuno dei due conteggi costruiva il suo riquadro, con righe diverse dall'elenco.
    iconaProdottiFiltro(titolo, righe) {
        return $('<button></button>')
            .html('&#9432;') // Icona di info
            .css({
                color: 'black',
                border: 'none',
                margin: '0 px',
                marginLeft: '5px',
                marginRight: '5px',
                borderRadius: '50%',
                width: '20px',
                height: '20px',
                fontSize: '12px'
            })
            .on('click', function () {
                Modali.popup(titolo, filtri.contenutoProdottiFiltro(righe), "lg");
            });
    },

    /// Congela una pagina perche' non venga toccata dagli spostamenti di filtri.
    bloccaSblocca(){
        let pagina = $('#dialogFiltri').data('pagina');
        //leggiamo il file Filtri.json

        const ObjFiltri = readFile(filtri.getNomeFileFiltriJson());
        if (!ObjFiltri || !ObjFiltri.source) {
            Modali.popup ('Errore','Nessun filtro trovato per la pagina ' + pagina);
            return;
        }
        //cerchiamo la pagina corrispondente
        const paginaFiltri = ObjFiltri.source.find(item => item.pagina === pagina);
        if (!paginaFiltri) {
            Modali.popup ('Errore','Nessun filtro trovato per la pagina ' + pagina);
            return;
        }
        //se la pagina è bloccata, la sblocchiamo, altrimenti la blocchiamo
        paginaFiltri.blocco = !paginaFiltri.blocco;
        //dobbiamo aggiornare il valore dell'ordine
        //se la pagina è stata bloccata l'ordine diventa 999
        //se la pagina è stata sblocccata e c'è almeno un filtro a quella pagina allora l'ordine diventa uguale all'ordine massimo+1
        if (paginaFiltri.blocco) {
            //se l'ordine attuale è diverso da 999 troviamo tutti gli elementi con ordine maggiore di questo e li decrementiamo di 1
            if (paginaFiltri.ordine != 999) {
                let ordineCorrente = paginaFiltri.ordine;
                ObjFiltri.source.forEach(item => {
                    if (item.pagina != pagina && item.ordine != 999 && item.ordine > ordineCorrente) {
                        item.ordine--;
                    }
                });
            }
            paginaFiltri.ordine = 999;
        } else {
            if (paginaFiltri.filtri.length > 0) {
                const ordiniValidi = ObjFiltri.source
                    .map(item => item.ordine)
                    .filter(ordine => typeof ordine === 'number' && ordine !== 999);

                const maxOrdine = ordiniValidi.length ? Math.max(...ordiniValidi) : 0;
                paginaFiltri.ordine = maxOrdine + 1;
            }
        }


        //salviamo il file Filtri.json
        Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));
        
        //se abbiamo appena bloccato la pagina nascondiamo bodyFiltri e mostriamo lockIcon oppure viceversa
        if (paginaFiltri.blocco) {
            $('#bodyFiltri').hide();
            $('#buttonsFiltri').hide();
            $('#lockIcon').show();
        } else {
            $('#bodyFiltri').show();
            $('#buttonsFiltri').show();
            $('#lockIcon').hide();
        }


        this.visualizzaHomePageFiltri();
    },

    /// Applica i criteri di un filtro e restituisce le referenze che li soddisfano.
    /// E' il cuore del file.
    ///
    /// Dentro, isCampoData decide se un campo e' una data provando DIECI nomi diversi: quattro
    /// flag booleani (isData, isDate, date, data) e sei campi di tipo (tipo, tipoCampo,
    /// tipoValori, fieldType, inputType, formato, format), confrontati con data, date, datetime
    /// e dataora. Non e' codice difensivo: e' la fotografia di un formato che nel tempo e' stato
    /// scritto in modi diversi, e che nessuno ha potuto normalizzare perche' non si sa quale
    /// variante usi ancora qualche cliente. Chi tocca quel punto senza saperlo rompe i filtri
    /// data di qualcuno.
    async ricercaFiltro(filtro){
        try{
            //I20-1312: Copia/Duplica sui filtri compilati, Incolla su quelli che non lo sono.
            filtri.aggiornaComandiFiltro(filtro);

            const isCampoData = (campoAssociato) => {
                if (!campoAssociato || campoAssociato.tendina) {
                    return false;
                }

                if (campoAssociato.isData === true || campoAssociato.isDate === true || campoAssociato.date === true || campoAssociato.data === true) {
                    return true;
                }

                const candidateValues = [
                    campoAssociato.tipo,
                    campoAssociato.tipoCampo,
                    campoAssociato.tipoValori,
                    campoAssociato.fieldType,
                    campoAssociato.inputType,
                    campoAssociato.formato,
                    campoAssociato.format
                ].filter(v => v != null);

                return candidateValues.some((v) => {
                    const normalized = String(v).trim().toLowerCase();
                    return normalized === 'data'
                        || normalized === 'date'
                        || normalized === 'datetime'
                        || normalized === 'dataora';
                });
            };

            const toItalianDateString = (value) => {
                if (value == null) {
                    return null;
                }

                const raw = String(value).trim();
                if (raw === '') {
                    return null;
                }

                const slashDmy = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[T\s].*)?$/);
                if (slashDmy) {
                    return slashDmy[1] + '/' + slashDmy[2] + '/' + slashDmy[3];
                }

                const slashYmd = raw.match(/^(\d{4})\/(\d{2})\/(\d{2})(?:[T\s].*)?$/);
                if (slashYmd) {
                    return slashYmd[3] + '/' + slashYmd[2] + '/' + slashYmd[1];
                }

                const isoPrefix = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
                if (isoPrefix) {
                    return isoPrefix[3] + '/' + isoPrefix[2] + '/' + isoPrefix[1];
                }

                // Fallback solo su timestamp ISO-like per evitare ambiguita locale su dd/mm/yyyy.
                const parsed = new Date(raw);
                if (!Number.isNaN(parsed.getTime())) {
                    const day = String(parsed.getDate()).padStart(2, '0');
                    const month = String(parsed.getMonth() + 1).padStart(2, '0');
                    const year = String(parsed.getFullYear());
                    return day + '/' + month + '/' + year;
                }

                return null;
            };

            const parseItalianComparable = (value) => {
                const itDate = toItalianDateString(value);
                if (itDate == null) {
                    return null;
                }

                const parts = itDate.split('/');
                if (parts.length !== 3) {
                    return null;
                }

                const day = parseInt(parts[0], 10);
                const month = parseInt(parts[1], 10);
                const year = parseInt(parts[2], 10);
                if (Number.isNaN(day) || Number.isNaN(month) || Number.isNaN(year)) {
                    return null;
                }

                return Date.UTC(year, month - 1, day);
            };

            let listImpaginati = await filtri.impaginatiPerRicerca();
            //cerchiamo nel file listaKit + idKitLavorazione + ".json" i record che soddisfano tutti i criteri del filtro
    
            let listaTracciato = readFile(Utility.percorsoListaKit(idKitLavorazione));

            if(listaTracciato == null){
                messaggioUtente("Code FLT-00 Lista non scaricata", "error");
                return;
            }

            //Fuori vol: i criteri valgono sulla sezione dei fuori volantino della stessa lista, e
            //nessuno di loro e' impaginato.
            if (filtro.find('.filtro-visualizzazione').val() === FuoriVolantino.VISUALIZZAZIONE) {
                const fuori = FuoriVolantino.sezione(listaTracciato);
                if (fuori == null) {
                    messaggioUtente("Code FLT-03 La lista e' stata scaricata prima della sezione dei fuori volantino: riscaricala dalla Home", "warning");
                }
                listaTracciato = { records: fuori || [] };
                listImpaginati = [];
            }
    
            //prendiamo i criteri del filtro
            let criteri = filtro.find('.criterio');
            let risultati = [];
            let risultatiImpaginati = [];
            //per ogni record della listaTracciato, controlliamo se soddisfa tutti i criteri
            let criteriValidati = false;
            let campiFiltro = pluginMiddleware.getCampo("campiFiltro") !== null ? pluginMiddleware.getCampo("campiFiltro") : [];
    
            listaTracciato.records.forEach(record => {
                //se è un gruppo e lo statoSelezione è != 1 si salta il record
                if (record.recordInTracciato["Referenza.Codice"] != record.recordInTracciato["Scatto.CodiceGruppo"] && record.recordInTracciato["StatoSelezione"] != 1) {
                    return; // Salta il record se non è selezionato
                }

                if (record.recordInTracciato["Scatto.CodiceGruppo"] == "4058997,4059044,4208186") {
                    console.log("stop");
                }
    
                //se il codice appare in listaImpaginati, lo aggiungiamo ai risultatiImpaginati
    
    
                let soddisfaTutti = true;
                let criteriValidi = 0;
                criteri.each(function () {
                    let chiaveObj = $(this).find('.filtro-chiave-hidden').val();
                    let operatore = $(this).find('.filtro-operatore').val();
                    let valore = $(this).find('.filtro-valore-hidden').val();
                    if(chiaveObj == ""){
                        criteriValidi++;
                    }

                    //cerchiamo in campiFiltro un campo con chiaveObj uguale a campiFiltro.campoAssociato
                    let campoAssociato = campiFiltro.find(c => c.campoAssociato === chiaveObj);
                    const campoData = isCampoData(campoAssociato);
                    //Un campo data con orario si confronta al minuto, gli altri campi data al giorno.
                    const confrontaData = campoData && filtri.campoConOrario(campoAssociato)
                        ? (v) => filtri.minutoConfrontabile(v)
                        : parseItalianComparable;
                    let scope = record.recordInTracciato; 
                    if(campoAssociato != null && campoAssociato.scope){
                        let scopes = campoAssociato.scope.split('||');
                        //cerchiamo il primo scope che è definito
                        for (let sc of scopes) {
                            let currentScope = scope;
                            let validScope = true;
                            if (currentScope[sc] !== undefined) {
                                currentScope = currentScope[sc];
                            } else {
                                validScope = false;
                            }
                            if (validScope) {
                                scope = currentScope;
                                break;
                            }
                        }
                    }
    
                    let chiavi = chiaveObj.split('||').map(k => k.trim());
                    for (let chiave of chiavi) {
                        var chiaveSoddisfatta = false;
                        if (chiave != null && chiave !== '' && operatore != null && operatore != "") {
                            criteriValidi++;
                            //operatore = operatore[0]; // Prendiamo il primo carattere dell'operatore
                            // Controlliamo se il record soddisfa il criterio
                            if (scope && scope[chiave] !== undefined) {
                                var valParsed = valore.toString().split("||");
                                let recordValore = scope[chiave];
                                for (let i = 0; i < valParsed.length; i++) {
                                    valore = valParsed[i].trim();
                                    if (Array.isArray(recordValore)) {
                                        if (operatore == '='){
                                            operatore = 'IN';
                                        }
                                        else if (operatore == '!='){
                                            operatore = '!IN';
                                        }

                                        let foundInArray = false;
                                        if (campoData) {
                                            const valoreData = confrontaData(valore);
                                            if (valoreData != null) {
                                                foundInArray = recordValore.some(v => confrontaData(v) === valoreData);
                                            }
                                        }
                                        else {
                                            foundInArray = recordValore.some(v => v.toString().toLowerCase() === valore.toLowerCase());
                                        }

                                        // Se il valore è un array, controlliamo se contiene il valore cercato (case insensitive)
                                        if (operatore === 'IN' && !foundInArray) {
                                            if (i == valParsed.length - 1) {
                                                //se è l'ultima chiave de controllare
                                                if (chiave == chiavi[chiavi.length - 1]) {
                                                    soddisfaTutti = false;
                                                }
                                            }
                                        } else if (operatore === '!IN' && foundInArray) {
                                            if (i == valParsed.length - 1) {
                                                if (chiave == chiavi[chiavi.length - 1]) {
                                                    soddisfaTutti = false;
                                                }
                                            }
                                        }
                                        else {
                                            chiaveSoddisfatta = true;
                                            break;
                                        }
                                    } else {
                                        // Altrimenti, confrontiamo direttamente (case insensitive per stringhe)
                                        if (campoData) {
                                            const recordDateValue = confrontaData(recordValore);
                                            const filterDateValue = confrontaData(valore);

                                            if (recordDateValue != null && filterDateValue != null) {
                                                recordValore = recordDateValue;
                                                valore = filterDateValue;
                                            }
                                        }

                                        if (typeof recordValore === 'string' /*&& typeof valore === 'string'*/) {
                                            recordValore = recordValore.toLowerCase();
                                            valore = valore.toLowerCase();
                                        }
                                        else if (typeof recordValore === 'number' /*tipo_valore == "number"*/) {
                                            valore = parseFloat(String(valore).toLowerCase());
                                        }
                                        else if (typeof recordValore === 'boolean') {
                                            recordValore = recordValore.toString().toLowerCase();
                                            valore = String(valore).toLowerCase();
                                        }
    
                                        var exitCiclo = false;
    
                                        switch (operatore) {
                                            case '=':
                                                if (recordValore !== valore) {
                                                    if (i == valParsed.length - 1) {
                                                        if (chiave == chiavi[chiavi.length - 1]) {
                                                            soddisfaTutti = false;
                                                        }
                                                    }
                                                }
                                                else {
                                                    chiaveSoddisfatta = true;
                                                    exitCiclo = true;
                                                }
                                                break;
                                            case '!=':
                                                if (recordValore === valore) {
                                                    if (i == valParsed.length - 1) {
                                                        if (chiave == chiavi[chiavi.length - 1]) {
                                                            soddisfaTutti = false;
                                                        }
                                                    }
                                                }
                                                else {
                                                    chiaveSoddisfatta = true;
                                                    exitCiclo = true;
                                                }
                                                break;
                                            case '>':
                                                if (isNaN(recordValore) || isNaN(valore) || recordValore <= valore) {
                                                    if (i == valParsed.length - 1) {
                                                        if (chiave == chiavi[chiavi.length - 1]) {
                                                            soddisfaTutti = false;
                                                        }
                                                    }
                                                }
                                                else {
                                                    chiaveSoddisfatta = true;
                                                    exitCiclo = true;
                                                }
                                                break;
                                            case '>=':
                                                if (isNaN(recordValore) || isNaN(valore) || recordValore < valore) {
                                                    if (i == valParsed.length - 1) {
                                                        if (chiave == chiavi[chiavi.length - 1]) {
                                                            soddisfaTutti = false;
                                                        }
                                                    }
                                                }
                                                else {
                                                    chiaveSoddisfatta = true;
                                                    exitCiclo = true;
                                                }
                                                break;
                                            case '<':
                                                if (isNaN(recordValore) || isNaN(valore) || recordValore >= valore) {
                                                    if (i == valParsed.length - 1) {
                                                        if (chiave == chiavi[chiavi.length - 1]) {
                                                            soddisfaTutti = false;
                                                        }
                                                    }
                                                }
                                                else {
                                                    chiaveSoddisfatta = true;
                                                    exitCiclo = true;
                                                }
                                                break;
                                            case '<=':
                                                if (isNaN(recordValore) || isNaN(valore) || recordValore > valore) {
                                                    if (i == valParsed.length - 1) {
                                                        if (chiave == chiavi[chiavi.length - 1]) {
                                                            soddisfaTutti = false;
                                                        }
                                                    }
                                                }
                                                else {
                                                    chiaveSoddisfatta = true;
                                                    exitCiclo = true;
                                                }
                                                break;
                                            case 'IN':
                                                if (!recordValore.includes(valore)) {
                                                    if (i == valParsed.length - 1) {
                                                        if (chiave == chiavi[chiavi.length - 1]) {
                                                            soddisfaTutti = false;
                                                        }
                                                    }
                                                }
                                                else {
                                                    chiaveSoddisfatta = true;
                                                    exitCiclo = true;
                                                }
                                                break;
                                            case '!IN':
                                                if (recordValore.includes(valore)) {
                                                    if (i == valParsed.length - 1) {
                                                        if (chiave == chiavi[chiavi.length - 1]) {
                                                            soddisfaTutti = false;
                                                        }
                                                    }
                                                }
                                                else {
                                                    chiaveSoddisfatta = true;
                                                    exitCiclo = true;
                                                }
                                                break;
                                        }
    
                                        if (exitCiclo) {
                                            //se siamo qui vuol dire che un criterio di || è stato soddisfatto
                                            break;
                                        }
                                    }
                                }
    
                                if(chiaveSoddisfatta){
                                    break;
                                }
                            } else {
                                soddisfaTutti = false; // Se la chiave non esiste nel record, non soddisfa il criterio
                            }
                        }
                    }
                });
    
                if(criteriValidi > 0){
                    criteriValidati = true;
                }
    
                // Se il record soddisfa tutti i criteri, lo aggiungiamo ai risultati
                if (soddisfaTutti) {
                    
                    //al record aggiungiamo una chiave index con il suo indice nella listaTracciato
                    record.index = listaTracciato.records.indexOf(record);
    
                    if (listImpaginati.some(item => item.idRec === record.recordInTracciato.idRec)) {
                        //record aggiunge la chiave della pagina di impaginazione
                        record.paginaImpaginazione = listImpaginati.find(item => item.idRec === record.recordInTracciato.idRec).nomePagina;
                        risultatiImpaginati.push(record);
                    }
                    else{
                        risultati.push(record);
                    }
                }
            });
    
            //I20-1312: i prodotti che il filtro trova stanno nei riquadri delle icone (i), divisi come i
            //conteggi e con le righe dell'elenco che prima stava sotto il filtro (I20-1216): codice,
            //descrizione (del gruppo per un gruppo) e, per gli impaginati, la pagina.
            const righeProdotti = filtri.righeProdottiFiltro(risultati, risultatiImpaginati);
            filtro.find('.filtro-info-label-trovati').text('Elementi non impaginati: ' + risultati.length);
            filtro.find('.filtro-info-label-trovati').prepend(
                filtri.iconaProdottiFiltro('Elementi non impaginati', filtri.righeDelGruppo(righeProdotti, false))
            );

            filtro.find('.filtro-info-label-impaginati').text('Elementi impaginati: ' + risultatiImpaginati.length);
            filtro.find('.filtro-info-label-impaginati').prepend(
                filtri.iconaProdottiFiltro('Elementi impaginati', filtri.righeDelGruppo(righeProdotti, true))
            );

            // Aggiungi il totale degli elementi trovati
            const totaleElementi = risultati.length + risultatiImpaginati.length;
            filtro.find('.filtro-info-tot').text('Elementi totali: ' + totaleElementi);
    
    
            //scorriamo la lista completa e per ogni elemento controlliamo se è impaginato, se lo è aggiungiamo il nome pagina al record
    
            var listaCompleta = [];
            listaTracciato.records.forEach(record => {
                //se è un gruppo e lo statoSelezione è != 1 si salta il record
                if (record.recordInTracciato["Referenza.Codice"] != record.recordInTracciato["Scatto.CodiceGruppo"] && record.recordInTracciato["StatoSelezione"] != 1) {
                    return; // Salta il record se non è selezionato
                }
    
                //al record aggiungiamo una chiave index con il suo indice nella listaTracciato
                record.index = listaTracciato.records.indexOf(record);
    
                if (listImpaginati.some(item => item.idRec === record.recordInTracciato.idRec)) {
                    //record aggiunge la chiave della pagina di impaginazione
                    record.paginaImpaginazione = listImpaginati.find(item => item.idRec === record.recordInTracciato.idRec).nomePagina;
                }
                listaCompleta.push(record);
            });
    
            var listaCompletaImpaginati = [];
            listaCompleta.forEach(record => {
                // Aggiungi il record alla lista degli impaginati solo se il loro codice gruppo non appare in listImpaginati
                if (listImpaginati.some(item => item.idRec === record.recordInTracciato.idRec)) {
                    listaCompletaImpaginati.push(record);
                }
            });
    
            var listaCompletaNonImpaginati = [];
            listaCompleta.forEach(record => {
                // Aggiungi il record alla lista dei non impaginati solo se il loro codice gruppo appare in listImpaginati
                if (!listImpaginati.some(item => item.idRec === record.recordInTracciato.idRec)) {
                    listaCompletaNonImpaginati.push(record);
                }
            });
    
            var objRes ={
                impaginati: risultatiImpaginati,
                nonImpaginati: risultati,
                criteriValidati: criteriValidati,
                listaCompleta: listaCompleta,
                listaCompletaImpaginati: listaCompletaImpaginati,
                listaCompletaNonImpaginati: listaCompletaNonImpaginati,
            }
    
            this.refreshNarrow(filtro);
            return objRes;
        }
        catch(error){
            console.error("Errore durante la ricerca del filtro:", error);
            messaggioUtente("Code FLT-02 Errore generico durante la ricerca del filtro: "+error.message, "error");

        }

    },

    /// Sposta i filtri avanti o indietro fra le pagine, potendosi fermare alla prima bloccata
    /// o alla prima senza filtri.
    async scorriFiltri(scorriAvanti = true, pagina = null, scorriFinoAPaginaBloccata = null, scorriFinoAPaginaConFiltroVuoto = null, paginaFineScorrimento = null) {

        if(pagina == null){
            pagina = $('#dialogFiltri').data('pagina');
        }

        if (scorriFinoAPaginaBloccata == null) {
            scorriFinoAPaginaBloccata = $('#fermaAPaginaBloccata').is(':checked');
        }

        if(scorriFinoAPaginaConFiltroVuoto == null){
            scorriFinoAPaginaConFiltroVuoto = $('#fermaAPaginaVuota').is(':checked');
        }

        //leggiamo il file Filtri.json
        const ObjFiltri = readFile(filtri.getNomeFileFiltriJson());
        if (!ObjFiltri || !ObjFiltri.source) {
            Modali.popup ('Errore','Nessun filtro trovato per la pagina ' + pagina);
            return;
        }

        //cerchiamo la pagina corrispondente
        const paginaFiltri = ObjFiltri.source.find(item => item.pagina === pagina);
        let nomePagina = paginaFiltri.pagina;
        if (!paginaFiltri) {
            Modali.popup ('Errore','Nessun filtro trovato per la pagina corrente' + pagina);
            return;
        }

        //se scorriamo avanti iniziamo a far aumentare di uno il nome della pagina fino a una di queste condizioni
        // - la pagina successiva non esiste (ad esempio sono alla 43 e non esiste la 44)
        // - la pagina corrente è bloccata e scorriFinoAPaginaBloccata è true
        // - la pagina corrente ha un filtro vuoto e scorriFinoAPaginaConFiltroVuoto è true
        
        if (scorriAvanti) {
            //ad esempio se siamo a pagina 1 e le pagine sono 1-2-3-4-7-8-9, scorrendo avanti la 1 otteniamo 2-3-4-5-7-8-9
            
            //prendiamo tutte le pagine del filtro a partire da quella corrente fino a una delle condizioni sopra
            let pagineFiltri = [paginaFiltri.pagina]
            let paginaSuccessiva = parseInt(paginaFiltri.pagina) + 1;
            while (true) {
                let paginaSuccessivaFiltri = ObjFiltri.source.find(item => item.pagina === paginaSuccessiva.toString());
                if (!paginaSuccessivaFiltri || 
                    (paginaSuccessivaFiltri.blocco && scorriFinoAPaginaBloccata) || 
                    (paginaSuccessivaFiltri.filtri.length === 0 && scorriFinoAPaginaConFiltroVuoto) ||
                    (paginaFineScorrimento && paginaSuccessivaFiltri.pagina === paginaFineScorrimento)) {
                    if (paginaSuccessivaFiltri) {
                        //rimuoviamola
                        ObjFiltri.source = ObjFiltri.source.filter(item => item.pagina !== paginaSuccessivaFiltri.pagina);
                    }
                    break; // Esci dal ciclo se non esiste la pagina o se è bloccata o se ha un filtro vuoto
                }
                pagineFiltri.push(paginaSuccessivaFiltri.pagina);
                paginaSuccessiva = parseInt(paginaSuccessivaFiltri.pagina) + 1;
            }

            //ordiniamole in ordine descrescente
            pagineFiltri.sort((a, b) => parseInt(b) - parseInt(a));

            //per ogni paginaFiltri aumentiamo il nome della pagina
            pagineFiltri.forEach(pagina => {
                let paginaFiltriObj = ObjFiltri.source.find(item => item.pagina === pagina);
                if (paginaFiltriObj) {
                    paginaFiltriObj.pagina = (parseInt(pagina) + 1).toString();
                }
            });

            //salviamo il file Filtri.json
            Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));
            nomePagina = (parseInt(nomePagina) + 1).toString();
        } else {
            //se scorriamo indietro iniziamo a far diminuire di uno il nome della pagina fino a una di queste condizioni
            // - la pagina precedente non esiste (ad esempio sono alla 1 e non esiste la 0)
            // - la pagina corrente è bloccata e scorriFinoAPaginaBloccata è true
            // - la pagina corrente ha un filtro vuoto e scorriFinoAPaginaConFiltroVuoto è true
            
            let pagineFiltri = [paginaFiltri.pagina]
            let paginaPrecedente = parseInt(paginaFiltri.pagina) - 1;
            while (true) {
                let paginaPrecedenteFiltri = ObjFiltri.source.find(item => item.pagina === paginaPrecedente.toString());
                if (!paginaPrecedenteFiltri || 
                    (paginaPrecedenteFiltri.blocco && scorriFinoAPaginaBloccata) || 
                    (paginaPrecedenteFiltri.filtri.length === 0 && scorriFinoAPaginaConFiltroVuoto) ||
                    (paginaFineScorrimento && paginaPrecedenteFiltri.pagina === paginaFineScorrimento)) {
                    if (paginaPrecedenteFiltri) {
                        //rimuoviamola
                        ObjFiltri.source = ObjFiltri.source.filter(item => item.pagina !== paginaPrecedenteFiltri.pagina);
                    }
                    break; // Esci dal ciclo se non esiste la pagina o se è bloccata o se ha un filtro vuoto
                }
                pagineFiltri.push(paginaPrecedenteFiltri.pagina);
                paginaPrecedente = parseInt(paginaPrecedenteFiltri.pagina) - 1;
            }

            //controlliamo se pagina 1 è tra pagineFiltri, se c'è apriamo un confirm  che avvisa che se si procede il filtro a pagina 1 verrà eliminato e sostituito
            if (pagineFiltri.includes("1")) {
                let conferma = await Modali.confirm("Sei sicuro di voler procedere? Il filtro a pagina 1 verrà eliminato e sostituito.");
                if (!conferma) {
                    return false; // Se l'utente non conferma, non facciamo nulla
                }
                else{
                    //rimuoviamo il filtro a pagina 1
                    pagineFiltri = pagineFiltri.filter(p => p !== "1");
                    ObjFiltri.source = ObjFiltri.source.filter(item => item.pagina !== "1");
                }
            }

            //ordiniamole in ordine crescente
            pagineFiltri.sort((a, b) => parseInt(a) - parseInt(b));

            //per ogni paginaFiltri diminuiamo il nome della pagina
            pagineFiltri.forEach(p => {
                let paginaFiltri = ObjFiltri.source.find(item => item.pagina === p);
                if (paginaFiltri) {
                    paginaFiltri.pagina = (parseInt(p) - 1).toString();
                }
            });

            //salviamo il file Filtri.json
            Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));
            nomePagina = (parseInt(nomePagina) - 1).toString();
        }

        //aggiorniamo il nome del modale e i data con il nuovo numero di pagina
        $('#dialogFiltri').data('pagina', nomePagina);
        $('#modalTitle').text('Filtri Pagina ' + nomePagina);

        //aggiorniamo la visualizzazione dei filtri
        this.visualizzaHomePageFiltri();
        return true;
    },

    async scambiaFiltri(modalita){
        //le modalità sono:
        // 0 - manda e scorri
        // 1 - scambia

        try{
            let pagina = $('#dialogFiltri').data('pagina');
            let paginaInvio = $('#paginaInvioFiltro').val();
    
            //recuperiamo i filtri della pagina corrente
            let ObjFiltri = readFile(filtri.getNomeFileFiltriJson());
            if (!ObjFiltri || !ObjFiltri.source) {
                Modali.popup ('Errore','Nessun filtro trovato per la pagina ' + pagina);
                return;
            }
            //cerchiamo la pagina corrispondente
            let paginaFiltri = ObjFiltri.source.find(item => item.pagina === pagina);
            if (!paginaFiltri) {
                Modali.popup ('Errore','Nessun filtro trovato per la pagina corrente' + pagina);
                return;
            }
    
            //controlliamo se la pagina di invio è valida
            if (paginaInvio == null || paginaInvio === '' || isNaN(paginaInvio) || parseInt(paginaInvio) < 1) {
                Modali.popup ('Errore','Inserire un numero di pagina valido per l\'invio del filtro');
                return;
            } 
    
            //cerchiamo la pagina di invio
            let paginaInvioFiltri = ObjFiltri.source.find(item => item.pagina === paginaInvio.toString());
            if (!paginaInvioFiltri) {
                Modali.popup ('Errore','Pagina di invio non trovata' + paginaInvio);
                return;
            }
    
            if(modalita == 0){
                //controlliamo se ci stiamo muovendo avanti o indietro
                let paginaCorrente = parseInt(pagina);
                let paginaInvioCorrente = parseInt(paginaInvio);
                let direzioneAvanti = paginaInvioCorrente < paginaCorrente;
                let res = await this.scorriFiltri(direzioneAvanti, paginaInvio, false, false, pagina)
                if(res == false){
                    return;
                }
                ObjFiltri = readFile(filtri.getNomeFileFiltriJson());
                //infine scriviamo il filtro della pagina corrente nella pagina di invio
                paginaInvioFiltri = ObjFiltri.source.find(item => item.pagina === paginaInvio);
                paginaInvioFiltri.filtri = paginaFiltri.filtri;
                paginaInvioFiltri.blocco = paginaFiltri.blocco;
                paginaInvioFiltri.limite = paginaFiltri.limite;
                //salviamo il file Filtri.json
                Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));
                //cambiamo il nome e i data del modale
                $('#dialogFiltri').data('pagina', paginaInvio);
                $('#modalTitle').text('Filtri Pagina ' + paginaInvio);
            }
            else if (modalita == 1){
                //scambiamo i filtri tra la pagina corrente e la pagina di invio
                let filtriCorrenti = paginaFiltri.filtri;
                let filtriInvio = paginaInvioFiltri.filtri;
    
                //aggiorniamo i filtri della pagina corrente con quelli della pagina di invio
                paginaFiltri.filtri = filtriInvio;
                //aggiorniamo i filtri della pagina di invio con quelli della pagina corrente
                paginaInvioFiltri.filtri = filtriCorrenti;
    
                //scambiamo anche i loro valori di pagina bloccata
                let paginaBloccataCorrente = paginaFiltri.blocco;
                let paginaBloccataInvio = paginaInvioFiltri.blocco;
    
                paginaFiltri.blocco = paginaBloccataInvio;
                paginaInvioFiltri.blocco = paginaBloccataCorrente;
    
                //scambiamo anche i limiti delle pagine
                let limiteCorrente = paginaFiltri.limite;
                let limiteInvio = paginaInvioFiltri.limite;
    
                paginaFiltri.limite = limiteInvio;
                paginaInvioFiltri.limite = limiteCorrente;
    
                //salviamo il file Filtri.json
                Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));
    
                //cambiamo il nome e i data del modale
                $('#dialogFiltri').data('pagina', paginaInvio);
                $('#modalTitle').text('Filtri Pagina ' + paginaInvio);
    
            }

            //aggiorniamo la visualizzazione dei filtri
            this.visualizzaHomePageFiltri();

        }
        catch (error) {
            console.error("Errore durante lo scambio dei filtri:", error);
            Modali.popup ('Errore','Si è verificato un errore durante lo scambio dei filtri: ' + error.message);
        }
    },

    async duplicaFiltri()
    {
        let pagina = $('#dialogFiltri').data('pagina');
        let paginaInvio = $('#paginaInvioFiltro').val();

        if (pagina==paginaInvio){
            Modali.popup ('Errore','Non si puo duplicare il filtro di una pagina su se stessa');
            return;
        }
        
        //recuperiamo i filtri della pagina corrente
        let ObjFiltri = readFile(filtri.getNomeFileFiltriJson());
        if (!ObjFiltri || !ObjFiltri.source) {
            Modali.popup ('Errore','Nessun filtro trovato per la pagina ' + pagina);
            return;
        }
        //cerchiamo la pagina corrispondente
        let paginaFiltri = ObjFiltri.source.find(item => item.pagina === pagina);
        if (!paginaFiltri) {
            Modali.popup ('Errore','Nessun filtro trovato per la pagina corrente' + pagina);
            return;
        }

        //cerchiamo la pagina di invio
        let paginaInvioFiltri = ObjFiltri.source.find(item => item.pagina === paginaInvio.toString());
        if (!paginaInvioFiltri) {
            Modali.popup ('Errore','Pagina di invio non trovata' + paginaInvio);
            return;
        }

        

        //aggiorniamo i filtri della pagina di invio con quelli della pagina corrente
        paginaInvioFiltri.filtri = paginaFiltri.filtri;
        //aggiorniamo il valore di pagina bloccata della pagina di invio con quello della pagina corrente
        paginaInvioFiltri.blocco = paginaFiltri.blocco;

        //aggiorniamo anche i limiti delle pagine
        paginaInvioFiltri.limite = paginaFiltri.limite;

        //salviamo il file Filtri.json
        Utility.scriviFileDiLavoro(filtri.getNomeFileFiltriJson(), JSON.stringify(ObjFiltri));

        this.visualizzaHomePageFiltri();

        Modali.chiudiModal();


    }
};

module.exports = filtri;