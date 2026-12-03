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
    CLASSE: "tendina-gruppi",
    //I colori del menu, sul tema scuro del pannello; l'evidenza e' il blu delle voci dei menu del Mac.
    COLORI: {
        fondo: "#2b2b2b", bordo: "#4a4a4a", linea: "#454545",
        testo: "#e8e8e8", spento: "#7d7d7d", evidenza: "#2f6fd6", testoEvidenza: "#ffffff"
    },
    _campiNascosti: [],
    _sospesi: false,

    _riquadro: null,
    _timerChiusura: null,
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

        const evidenzia = (elemento, acceso) => {
            $(elemento).css({ background: acceso ? me.COLORI.evidenza : "", color: acceso ? me.COLORI.testoEvidenza : ($(elemento).hasClass("tnd-spenta") ? me.COLORI.spento : me.COLORI.testo) });
        };
        const chiudiSottomenu = () => {
            sottomenu.css("display", "none");
            sottomenuAperto = false;
            vociSottomenu = [];
            if (gruppoAperto != null) {
                evidenzia(gruppoAperto, false);
                gruppoAperto = null;
            }
        };
        const disegnaElenco = (nuove) => {
            chiudiSottomenu();
            vociElenco = nuove;
            elenco.html(me.htmlDelleVoci(nuove));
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
            evidenzia(elementoVoce, true);
        };

        const chiudiSottomenuTraPoco = () => {
            clearTimeout(me._timerChiusura);
            me._timerChiusura = setTimeout(chiudiSottomenu, me.RITARDO_CHIUSURA);
        };

        const scegli = (voce) => {
            me.chiudi();
            if (typeof onScelta === "function") {
                onScelta(voce);
            }
        };

        //Elenco: un gruppo apre il suo sottomenu al passaggio del mouse e al clic; un'azione si evidenzia
        //e fa chiudere, poco dopo, il sottomenu aperto. Sottomenu: tiene aperto se stesso e il suo gruppo.
        riquadro.on("mouseenter", ".tnd-voce", function () {
            const nelSottomenu = $(this).closest(".tnd-sottomenu").length > 0;
            const v = (nelSottomenu ? vociSottomenu : vociElenco)[Number($(this).attr("data-indice"))];
            if (v == null) {
                return;
            }
            if (nelSottomenu) {
                clearTimeout(me._timerChiusura);
            } else if (v.tipo === "gruppo") {
                apriSottomenu(this, v);
                return;
            } else {
                chiudiSottomenuTraPoco();
            }
            if (!$(this).hasClass("tnd-spenta")) {
                evidenzia(this, true);
            }
        });
        riquadro.on("mouseleave", ".tnd-voce", function () {
            if (this !== gruppoAperto) {
                evidenzia(this, false);
            }
        });
        riquadro.on("mouseenter", ".tnd-sottomenu", function () {
            clearTimeout(me._timerChiusura);
        });
        riquadro.on("click", ".tnd-voce", function (evento) {
            evento.stopPropagation();
            const nelSottomenu = $(this).closest(".tnd-sottomenu").length > 0;
            const v = (nelSottomenu ? vociSottomenu : vociElenco)[Number($(this).attr("data-indice"))];
            if (v == null || v.disattivata === true) {
                return;
            }
            if (v.tipo === "gruppo") {
                apriSottomenu(this, v);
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
