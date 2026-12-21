/// I20-1297: una tendina con i gruppi che aprono un sottomenu di lato, come nei menu del Mac.
///
/// Le tendine di UXP (sp-picker) non hanno sottomenu: questa e' fatta a mano. Il pulsante mostra il
/// testo e la freccia; premendolo si apre l'elenco con Menu.creaFloatingMenu, che gia' lo mette sopra
/// tutto, rimette a riposo i campi nativi di UXP (che starebbero sopra) e si chiude con un clic fuori.
/// Il sottomenu sta dentro lo stesso riquadro, con le sue coordinate: creaFloatingMenu ne tiene aperto
/// uno solo, e un secondo chiuderebbe il primo.
///
/// Le misure non si leggono dal DOM, che in UXP sbaglia (vedi tooltip/posizione.js): larghezza e
/// altezza delle voci le fissiamo noi, e dove aprire elenco e sottomenu lo calcola posizione.js dal
/// solo rettangolo del pulsante o della voce. Se il sottomenu non sta ne' a destra ne' a sinistra (un
/// pannello stretto), si apre al posto dell'elenco, con "‹ Indietro" in cima.
///
/// Le voci sono dati (cambiStrutturali.vociDellaTendina): { tipo: "azione", valore, etichetta,
/// spuntata }, { tipo: "gruppo", etichetta, voci } e { tipo: "separatore" }. Alla scelta di
/// un'azione la tendina si chiude e chiama onScelta(voce). Solo mouse: Esc, il clic fuori e lo
/// scorrimento chiudono.
///
/// Non fa require('indesign'): si carica sotto Node, e i test ne chiamano le parti che decidono.
const posizione = require('../tooltip/posizione');
const Menu = require('../menu');
const CampiARiposo = require('../campiARiposo');

const Tendina = {
    LARGHEZZA: 230,
    ALTEZZA_VOCE: 24,
    ALTEZZA_SEPARATORE: 9,
    //Lo spazio sopra e sotto le voci dentro il riquadro.
    MARGINE: 4,
    //Quanto aspettare prima di chiudere il sottomenu quando il mouse passa su un'altra voce: andando
    //in diagonale verso il sottomenu si attraversano le voci sotto il gruppo.
    RITARDO_CHIUSURA: 250,
    //TASK-04185086: quanto il mouse deve fermarsi su un gruppo perche' il sottomenu si apra, come nei
    //menu del Mac. Passandoci sopra senza fermarsi, scorrendo su e giu', il sottomenu non si ridisegna;
    //il clic lo apre subito.
    RITARDO_APERTURA: 100,
    CLASSE: "tendina-gruppi",
    //I colori del menu, sul tema scuro del pannello; l'evidenza e' il blu delle voci dei menu del Mac.
    COLORI: {
        fondo: "#2b2b2b", bordo: "#4a4a4a", linea: "#454545",
        testo: "#e8e8e8", spento: "#7d7d7d", evidenza: "#2f6fd6", testoEvidenza: "#ffffff",
        //TASK-04185086: il gruppo il cui sottomenu si sta guardando, grigio chiaro sul fondo scuro: dice di
        //chi e' il sottomenu senza sembrare una seconda voce scelta.
        percorso: "#5e5e5e"
    },
    _campiNascosti: [],
    _sospesi: false,

    _riquadro: null,
    _timerChiusura: null,
    _apertura: null,
    _chiusuraAgganciata: null,

    /* ---------- parti senza DOM ---------- */

    /// L'altezza che le voci occupano nel riquadro, margini compresi.
    altezzaDelleVoci(voci) {
        let altezza = this.MARGINE * 2;
        (Array.isArray(voci) ? voci : []).forEach(v => {
            altezza += v != null && v.tipo === "separatore" ? this.ALTEZZA_SEPARATORE : this.ALTEZZA_VOCE;
        });
        return altezza;
    },

    /// Le voci del sottomenu aperto al posto dell'elenco: "‹ Indietro", una linea e le voci del gruppo.
    vociAlPostoDellElenco(gruppo) {
        return [{ tipo: "indietro", etichetta: "‹ Indietro" }, { tipo: "separatore" }].concat(gruppo?.voci || []);
    },

    /// TASK-04185086: le voci evidenziate della tendina, decise qui e non dagli eventi di uscita di ogni
    /// voce: in UXP, con il mouse veloce, molti non arrivano, e le voci da cui si era passati restavano blu.
    /// Nell'elenco e' accesa (blu) al piu' la voce sotto il mouse; nel sottomenu lo stesso, e il gruppo che
    /// l'ha aperto e' "percorso" (grigio chiaro) mentre il mouse e' nel sottomenu o fuori dalla tendina.
    /// dipingi(elemento, stato) scrive i colori, con stato "acceso", "percorso" o null; un elemento si
    /// ridipinge solo se il suo stato cambia.
    nuoveEvidenze(dipingi) {
        //elemento -> { stato, nelSottomenu }
        const dipinti = new Map();
        let gruppoAperto = null;
        const imposta = (desiderati) => {
            Array.from(dipinti.keys()).forEach(el => {
                if (!desiderati.has(el)) {
                    dipinti.delete(el);
                    dipingi(el, null);
                }
            });
            desiderati.forEach((voluto, el) => {
                const ora = dipinti.get(el);
                if (ora == null || ora.stato !== voluto.stato) {
                    dipinti.set(el, voluto);
                    dipingi(el, voluto.stato);
                }
            });
        };
        const conPercorso = () => {
            const d = new Map();
            if (gruppoAperto != null) {
                d.set(gruppoAperto, { stato: "percorso", nelSottomenu: false });
            }
            return d;
        };
        return {
            /// Il mouse su una voce dell'elenco (null: una voce spenta). Il gruppo aperto, se e' un altro,
            /// si spegne subito, anche se il sottomenu resta aperto ancora un poco.
            nellElenco(voce) {
                const d = new Map();
                if (voce != null) {
                    d.set(voce, { stato: "acceso", nelSottomenu: false });
                }
                imposta(d);
            },
            /// Il mouse nel sottomenu, su una voce o no (null): nell'elenco resta solo il gruppo, grigio.
            nelSottomenu(voce) {
                const d = conPercorso();
                if (voce != null) {
                    d.set(voce, { stato: "acceso", nelSottomenu: true });
                }
                imposta(d);
            },
            /// Il mouse esce dalla tendina: resta, grigio, solo il gruppo del sottomenu aperto.
            fuori() {
                imposta(conPercorso());
            },
            /// Si e' aperto il sottomenu di quel gruppo: le voci del sottomenu di prima non ci sono piu'.
            sottomenuAperto(gruppo) {
                this._dimentica(true);
                gruppoAperto = gruppo;
            },
            /// Il sottomenu si e' chiuso: le sue voci si dimenticano, e il gruppo, se era grigio, si spegne.
            sottomenuChiuso() {
                this._dimentica(true);
                const g = gruppoAperto;
                gruppoAperto = null;
                if (g != null && dipinti.has(g) && dipinti.get(g).stato === "percorso") {
                    dipinti.delete(g);
                    dipingi(g, null);
                }
            },
            /// L'elenco si e' ridisegnato: nessuna delle voci di prima c'e' piu'.
            elencoRidisegnato() {
                dipinti.clear();
                gruppoAperto = null;
            },
            /// Lo stato di un elemento, per i test: "acceso", "percorso" o null.
            statoDi(elemento) {
                return dipinti.has(elemento) ? dipinti.get(elemento).stato : null;
            },
            _dimentica(soloSottomenu) {
                Array.from(dipinti.entries()).forEach(([el, v]) => {
                    if (!soloSottomenu || v.nelSottomenu) {
                        dipinti.delete(el);
                    }
                });
            }
        };
    },

    /// TASK-04185086: l'apertura del sottomenu al passaggio del mouse, dopo ritardo millisecondi; un'altra
    /// voce prima del tempo la annulla. timer: { imposta, annulla }, setTimeout e clearTimeout se manca
    /// (i test ne passano uno finto).
    nuovaApertura(apri, ritardo, timer) {
        const imposta = timer?.imposta || ((f, ms) => setTimeout(f, ms));
        const annullaTimer = timer?.annulla || ((t) => clearTimeout(t));
        let attesa = null;
        return {
            pianifica(elemento, gruppo) {
                this.annulla();
                attesa = imposta(() => { attesa = null; apri(elemento, gruppo); }, ritardo);
            },
            subito(elemento, gruppo) {
                this.annulla();
                apri(elemento, gruppo);
            },
            annulla() {
                if (attesa != null) {
                    annullaTimer(attesa);
                    attesa = null;
                }
            }
        };
    },

    /// TASK-04185086: la voce sotto il mouse, risalendo dall'elemento dell'evento fino al riquadro, e se
    /// sta nel sottomenu. { voce: null } fuori dalle voci (margini, separatori). Si legge solo className,
    /// una stringa: niente jQuery a ogni passaggio del mouse.
    voceDa(nodo, radice) {
        const haClasse = (n, classe) => typeof n.className === "string" && (" " + n.className + " ").indexOf(" " + classe + " ") >= 0;
        let voce = null;
        let nelSottomenu = false;
        for (let n = nodo; n != null && n !== radice; n = n.parentNode) {
            if (voce == null && haClasse(n, "tnd-voce")) {
                voce = n;
            }
            if (haClasse(n, "tnd-sottomenu")) {
                nelSottomenu = true;
                break;
            }
        }
        return { voce: voce, nelSottomenu: nelSottomenu };
    },

    /// L'HTML delle voci. Ogni voce porta il suo indice (data-indice) nell'elenco che si disegna.
    htmlDelleVoci(voci) {
        const esc = (t) => String(t == null ? "" : t)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        const altezza = this.ALTEZZA_VOCE + "px";
        let h = "";
        (Array.isArray(voci) ? voci : []).forEach((v, i) => {
            if (v == null) {
                return;
            }
            if (v.tipo === "separatore") {
                h += '<div class="tnd-separatore" style="height:' + this.ALTEZZA_SEPARATORE + 'px; display:flex; align-items:center; padding:0 10px;">'
                   + '<div style="height:1px; width:100%; background:' + this.COLORI.linea + ';"></div></div>';
                return;
            }
            const gruppo = v.tipo === "gruppo";
            const spenta = v.disattivata === true;
            h += '<div class="tnd-voce' + (gruppo ? " tnd-gruppo" : "") + (spenta ? " tnd-spenta" : "") + '" data-indice="' + i + '"'
               + ' style="position:relative; height:' + altezza + '; line-height:' + altezza + '; margin:0 4px; padding:0 22px 0 22px;'
               + ' border-radius:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; cursor:default;'
               + ' color:' + (spenta ? this.COLORI.spento : this.COLORI.testo) + ';">'
               + '<span style="position:absolute; left:7px;">' + (v.spuntata === true ? "✓" : "") + '</span>'
               + esc(v.etichetta)
               + (gruppo ? '<span style="position:absolute; right:8px;">›</span>' : "")
               + '</div>';
        });
        return h;
    },

    /* ---------- pulsante ---------- */

    /// Il pulsante della tendina, da mettere dove stava lo sp-picker. opzioni: { id, testo, voci,
    /// onScelta(voce), limiti } (limiti: { sopra: [selettori], sotto: [selettori] }, gli elementi fissi
    /// del pannello che elenco e sottomenu non devono coprire, come le barre in fondo).
    crea(opzioni) {
        const me = this;
        const testo = opzioni?.testo || "Seleziona un'azione";
        const pulsante = $('<div class="tnd-pulsante"></div>')
            .attr("id", opzioni?.id || null)
            .css({
                display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px",
                minWidth: "160px", height: "26px", padding: "0 8px", boxSizing: "border-box",
                border: "1px solid #6e6e6e", borderRadius: "4px", background: "#1e1e1e", color: "#e8e8e8",
                fontSize: "12px", cursor: "default"
            })
            .append($("<span></span>").text(testo))
            .append($("<span></span>").text("▾"));
        //Il clic fuori di creaFloatingMenu ascolta mousedown: sul pulsante chiuderebbe la tendina, e il
        //clic subito dopo la riaprirebbe. Qui il pulsante apre e chiude da se'.
        pulsante.on("mousedown", function (evento) {
            evento.stopPropagation();
        });
        pulsante.on("click", function (evento) {
            evento.preventDefault();
            evento.stopPropagation();
            if (me._riquadro != null) {
                me.chiudi();
                return;
            }
            me.apri(this, opzioni?.voci || [], opzioni?.onScelta, opzioni?.limiti || null);
        });
        return pulsante;
    },

    /// Il RESET che sta accanto alla tendina a gruppi nella scheda ref: il rosa di sempre, piu' pulito
    /// (senza bordo nero, angoli arrotondati, alto come la tendina). Il clic lo collega chi lo usa.
    creaPulsanteReset() {
        const rosa = "#f58ab2";
        const rosaScuro = "#ee6fa0";
        return $('<div class="tnd-reset"></div>')
            .text("\u21BA Reset")
            .css({
                display: "flex", alignItems: "center", height: "26px", padding: "0 12px", marginLeft: "8px",
                boxSizing: "border-box", borderRadius: "4px", background: rosa, color: "#3b0f22",
                fontSize: "12px", fontWeight: "600", cursor: "pointer", whiteSpace: "nowrap"
            })
            .on("mouseenter", function () { $(this).css("background", rosaScuro); })
            .on("mouseleave", function () { $(this).css("background", rosa); });
    },

    /* ---------- elenco e sottomenu ---------- */

    apri(pulsante, voci, onScelta, limiti) {
        const me = this;
        this.chiudi();

        const spazio = this._spazioConcesso(limiti);
        //Sotto il pulsante se ci sta tutto, altrimenti dalla parte con piu' spazio.
        const ancora = posizione.ancoraggioElenco(pulsante.getBoundingClientRect(), spazio, this.LARGHEZZA, this.altezzaDelleVoci(voci));
        const larghezza = Math.min(this.LARGHEZZA, ancora.maxWidth);
        const stileRiquadro = {
            boxSizing: "border-box", padding: this.MARGINE + "px 0", fontSize: "12px",
            background: this.COLORI.fondo, color: this.COLORI.testo,
            border: "1px solid " + this.COLORI.bordo, borderRadius: "8px", boxShadow: "0 6px 18px rgba(0,0,0,0.5)"
        };

        const elenco = $('<div class="tnd-elenco"></div>').css({ overflowY: "auto", maxHeight: ancora.maxHeight - (this.MARGINE * 2) + "px" });
        const sottomenu = $('<div class="tnd-sottomenu"></div>').css(Object.assign({
            position: "fixed", display: "none", zIndex: 1000000, width: larghezza + "px", overflowY: "auto"
        }, stileRiquadro));
        const contenuto = $("<div></div>").append(elenco).append(sottomenu);

        //I campi di testo nativi starebbero sopra la tendina. Finche' e' aperta i campi a riposo non si
        //riaccendono al passaggio del mouse (che in UXP li raggiunge anche attraverso la tendina), e quelli
        //sempre nativi (i valori dei pannelli delle azioni) non si vedono.
        this._nascondiCampiNativi();

        const riquadro = Menu.creaFloatingMenu({ x: 0, y: 0, content: contenuto, className: this.CLASSE, onClose: () => me._dopoChiusura() });
        //creaFloatingMenu lo fa bianco e lo mette in x, y: qui va nel tema del pannello e dove dice posizione.js.
        riquadro.css(Object.assign({
            left: ancora.left != null ? ancora.left + "px" : "auto",
            right: ancora.right != null ? ancora.right + "px" : "auto",
            top: ancora.top + "px", bottom: "auto", width: larghezza + "px"
        }, stileRiquadro));
        this._riquadro = riquadro;
        CampiARiposo.sospendi();
        this._sospesi = true;

        //Le voci disegnate nell'elenco e nel sottomenu stanno qui, non sull'elemento: in UXP jQuery.data
        //non si rilegge (lo appoggia a una proprieta' dell'elemento che il DOM di UXP non conserva).
        let vociElenco = [];
        let vociSottomenu = [];
        let gruppoAperto = null;
        //Se il sottomenu e' aperto: si tiene qui, perche' in UXP leggere lo stile con jQuery (css("display"),
        //hide, show) passa da getComputedStyle, che sugli elementi creati da jQuery va in errore.
        let sottomenuAperto = false;

        const spenta = (elemento) => typeof elemento.className === "string" && elemento.className.indexOf("tnd-spenta") >= 0;
        //TASK-04185086: i colori si scrivono sullo stile dell'elemento, senza jQuery: e' il lavoro di ogni
        //passaggio del mouse.
        const dipingi = (elemento, stato) => {
            elemento.style.background = stato === "acceso" ? me.COLORI.evidenza : (stato === "percorso" ? me.COLORI.percorso : "");
            elemento.style.color = stato === "acceso" ? me.COLORI.testoEvidenza : (spenta(elemento) ? me.COLORI.spento : me.COLORI.testo);
        };
        const evidenze = me.nuoveEvidenze(dipingi);
        const chiudiSottomenu = () => {
            sottomenu.css("display", "none");
            sottomenuAperto = false;
            vociSottomenu = [];
            gruppoAperto = null;
            evidenze.sottomenuChiuso();
        };
        const disegnaElenco = (nuove) => {
            if (me._apertura != null) {
                me._apertura.annulla();
            }
            chiudiSottomenu();
            vociElenco = nuove;
            elenco.html(me.htmlDelleVoci(nuove));
            evidenze.elencoRidisegnato();
        };
        disegnaElenco(voci);

        const apriSottomenu = (elementoVoce, gruppo) => {
            clearTimeout(me._timerChiusura);
            if (gruppoAperto === elementoVoce && sottomenuAperto) {
                return;
            }
            const vociGruppo = gruppo.voci || [];
            const dove = posizione.ancoraggioSottomenu(elementoVoce.getBoundingClientRect(), me._spazioConcesso(limiti), larghezza, me.altezzaDelleVoci(vociGruppo));
            if (dove == null) {
                //Pannello stretto: il gruppo si apre al posto dell'elenco.
                disegnaElenco(me.vociAlPostoDellElenco(gruppo));
                return;
            }
            chiudiSottomenu();
            vociSottomenu = vociGruppo;
            sottomenu.html(me.htmlDelleVoci(vociGruppo)).css({
                left: dove.left + "px", top: dove.top + "px", maxHeight: dove.maxHeight + "px", display: "block"
            });
            sottomenuAperto = true;
            gruppoAperto = elementoVoce;
            evidenze.sottomenuAperto(elementoVoce);
            //Si apre col mouse fermo sul gruppo o col clic: il gruppo e' la voce sotto il mouse.
            evidenze.nellElenco(elementoVoce);
        };

        const chiudiSottomenuTraPoco = () => {
            clearTimeout(me._timerChiusura);
            me._timerChiusura = setTimeout(chiudiSottomenu, me.RITARDO_CHIUSURA);
        };
        this._apertura = this.nuovaApertura(apriSottomenu, this.RITARDO_APERTURA);

        const scegli = (voce) => {
            me.chiudi();
            if (typeof onScelta === "function") {
                onScelta(voce);
            }
        };

        //Elenco: un gruppo si evidenzia e, se il mouse ci si ferma, apre il suo sottomenu (al clic subito);
        //un'azione si evidenzia e fa chiudere, poco dopo, il sottomenu aperto. Sottomenu: tiene aperto se
        //stesso e il suo gruppo.
        //TASK-04185086: un solo ascoltatore nativo sul riquadro invece dei mouseenter/mouseleave delegati
        //di jQuery su ogni voce: meno lavoro a ogni passaggio, e l'evidenza non dipende dalle uscite.
        const radice = riquadro[0];
        radice.addEventListener("mouseover", function (evento) {
            const sotto = me.voceDa(evento.target, radice);
            if (sotto.nelSottomenu) {
                clearTimeout(me._timerChiusura);
                me._apertura.annulla();
                //Sul margine del sottomenu: nell'elenco resta solo il gruppo, grigio.
                if (sotto.voce == null) {
                    evidenze.nelSottomenu(null);
                }
            }
            if (sotto.voce == null) {
                return;
            }
            const v = (sotto.nelSottomenu ? vociSottomenu : vociElenco)[Number(sotto.voce.getAttribute("data-indice"))];
            if (v == null) {
                return;
            }
            const voceAccesa = spenta(sotto.voce) ? null : sotto.voce;
            if (sotto.nelSottomenu) {
                evidenze.nelSottomenu(voceAccesa);
                return;
            }
            evidenze.nellElenco(voceAccesa);
            if (v.tipo === "gruppo") {
                if (sotto.voce === gruppoAperto && sottomenuAperto) {
                    clearTimeout(me._timerChiusura);
                    me._apertura.annulla();
                } else {
                    me._apertura.pianifica(sotto.voce, v);
                }
            } else {
                me._apertura.annulla();
                chiudiSottomenuTraPoco();
            }
        });
        //Uscendo dalla tendina si spegne tutto, tranne il gruppo del sottomenu aperto, grigio.
        radice.addEventListener("mouseleave", function () {
            me._apertura.annulla();
            evidenze.fuori();
        });
        riquadro.on("click", ".tnd-voce", function (evento) {
            evento.stopPropagation();
            const nelSottomenu = $(this).closest(".tnd-sottomenu").length > 0;
            const v = (nelSottomenu ? vociSottomenu : vociElenco)[Number($(this).attr("data-indice"))];
            if (v == null || v.disattivata === true) {
                return;
            }
            if (v.tipo === "gruppo") {
                me._apertura.subito(this, v);
            } else if (v.tipo === "indietro") {
                disegnaElenco(voci);
            } else if (v.tipo === "azione") {
                scegli(v);
            }
        });

        //Esc e lo scorrimento del pannello chiudono: lo scorrimento non arriva fino al documento, si
        //ascolta in cattura.
        const chiudiConEsc = (evento) => { if (evento.key === "Escape") { me.chiudi(); } };
        const chiudiScorrendo = (evento) => {
            if (evento.target && me._riquadro && me._riquadro[0] && me._riquadro[0].contains && me._riquadro[0].contains(evento.target)) {
                return;
            }
            me.chiudi();
        };
        document.addEventListener("keydown", chiudiConEsc, true);
        document.addEventListener("scroll", chiudiScorrendo, true);
        this._chiusuraAgganciata = () => {
            document.removeEventListener("keydown", chiudiConEsc, true);
            document.removeEventListener("scroll", chiudiScorrendo, true);
        };
    },

    /// Chiude la tendina, se e' aperta.
    chiudi() {
        if (this._riquadro == null) {
            return;
        }
        Menu.chiudiFloatingMenu();
        this._dopoChiusura();
    },

    _dopoChiusura() {
        clearTimeout(this._timerChiusura);
        if (this._apertura != null) {
            this._apertura.annulla();
            this._apertura = null;
        }
        if (typeof this._chiusuraAgganciata === "function") {
            this._chiusuraAgganciata();
        }
        this._chiusuraAgganciata = null;
        this._riquadro = null;
        this._rimettiCampiNativi();
        if (this._sospesi) {
            this._sospesi = false;
            CampiARiposo.riprendi();
        }
    },

    /// I campi sempre nativi visibili, spenti con visibility (non cambia l'impaginazione) e ricordati
    /// con la visibility che avevano, per rimetterli alla chiusura.
    _nascondiCampiNativi() {
        this._rimettiCampiNativi();
        const nascosti = [];
        $("[" + CampiARiposo.ATTRIBUTO_SEMPRE_NATIVO + "]").each(function () {
            if (this.style != null && this.style.visibility !== "hidden") {
                nascosti.push({ elemento: this, visibility: this.style.visibility || "" });
                this.style.visibility = "hidden";
            }
        });
        this._campiNascosti = nascosti;
    },

    _rimettiCampiNativi() {
        (this._campiNascosti || []).forEach(c => { c.elemento.style.visibility = c.visibility; });
        this._campiNascosti = [];
    },

    /// Lo spazio in cui elenco e sottomenu devono stare, nella forma che leggono le funzioni di
    /// posizione.js: { width, top, height } con height il bordo basso. In alto dal fondo degli elementi
    /// limiti.sopra, in basso fino alla cima del piu' alto degli elementi limiti.sotto; si contano solo
    /// quelli che si vedono. Sono elementi fissi del pannello (testata, barre in fondo): il loro
    /// rettangolo e' affidabile, a differenza di quello di un contenitore che scorre.
    _spazioConcesso(limiti) {
        const pannello = this._dimensioniPannello();
        const spazio = { width: pannello.width, top: 0, height: pannello.height };
        const rettangoli = (selettori) => (Array.isArray(selettori) ? selettori : [])
            .map(sel => typeof document !== "undefined" ? document.querySelector(sel) : null)
            .filter(el => el != null && typeof el.getBoundingClientRect === "function")
            .map(el => el.getBoundingClientRect())
            .filter(r => r != null && r.height > 0);
        rettangoli(limiti?.sopra).forEach(r => { spazio.top = Math.max(spazio.top, r.bottom); });
        const sotto = rettangoli(limiti?.sotto);
        if (sotto.length > 0) {
            spazio.height = Math.min.apply(null, sotto.map(r => r.top));
        }
        return spazio;
    },

    /// Le misure del pannello, dalla stessa fonte dei tooltip.
    _dimensioniPannello() {
        const wrapper = typeof document !== "undefined" ? document.getElementById("wrapper") : null;
        if (wrapper != null && wrapper.clientWidth > 0 && wrapper.clientHeight > 0) {
            return { width: wrapper.clientWidth, height: wrapper.clientHeight };
        }
        if (typeof window !== "undefined" && window.innerWidth > 0 && window.innerHeight > 0) {
            return { width: window.innerWidth, height: window.innerHeight };
        }
        return { width: 800, height: 600 };
    }
};

module.exports = Tendina;
