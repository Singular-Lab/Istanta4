/* mappaStiliVisual.js
   I20-1296: la scheda Visual della pagina Mappa stili, modificabile.

   Mostra una versione della mappa (una chiave di SourceMappaStili.json: un elenco di righe
   meccanica, nome_campo, stile) raggruppata per meccanica, in sezioni chiuse. Si modificano campo
   e stile delle righe, si aggiungono e tolgono righe, si crea, rinomina, duplica ed elimina
   (I20-1300) una meccanica; si
   cerca un testo negli stili (o nei campi o nelle meccaniche) e lo si sostituisce in una riga o in
   tutte quelle trovate. Nessuna modifica scrive il file: si salva solo con Salva, dopo il riepilogo,
   con lo stesso endpoint della scheda Source (solo la versione scelta).

   Le modifiche si fanno su una copia delle righe: le righe lette restano come sono, per sapere cosa
   e' cambiato e per salvare identico quello che non e' stato toccato. L'ordine delle righe nel file
   conta (AgenziaLib usa la prima riga con la stessa meccanica e lo stesso campo): resta quello di
   prima, e una riga nuova va dopo l'ultima riga della sua meccanica.

   Uso:  const v = new MappaStiliVisual('visualBody', { versione: 'stileList', dopoSalvataggio: fn });
         v.ricomincia(dati[versione]); v.disegna();                                              */

class MappaStiliVisual {

    constructor(containerId, opzioni) {
        this.containerId = containerId;
        this.opzioni = opzioni || {};
        this.versione = this.opzioni.versione || "stileList";
        //Per i test e per la pagina: conferme e domande passano da qui.
        this.conferma = this.opzioni.conferma || function (testo) { return window.confirm(testo); };
        this.chiedi = this.opzioni.chiedi || function (testo, predefinito) { return window.prompt(testo, predefinito); };
        this.ricomincia([]);
    }

    /* ---------- utilita' ---------- */

    static esc(v) {
        return String(v === null || v === undefined ? "" : v)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;")
            .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    static numero(n) {
        return Number(n).toLocaleString("it-IT");
    }

    static plurale(n, uno, tanti) {
        return MappaStiliVisual.numero(n) + " " + (n === 1 ? uno : tanti);
    }

    static regexDelTesto(testo, maiuscole) {
        return new RegExp(String(testo).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), maiuscole ? "g" : "gi");
    }

    /// I campi di una riga che la vista modifica e che decidono cosa e' cambiato.
    static get CAMPI() { return ["meccanica", "nome_campo", "stile"]; }

    static get DOVE() {
        return { stile: "Stile", nome_campo: "Campo", meccanica: "Meccanica" };
    }

    /* ---------- stato ---------- */

    /// Riparte dalle righe lette dal file: nessuna modifica.
    ricomincia(righe) {
        this.originali = Array.isArray(righe) ? righe : [];
        this.prossimoId = 1;
        this.voci = [];
        this.perId = new Map();
        const me = this;
        this.originali.forEach(function (r, i) {
            me.aggiungiVoce(Object.assign({}, r), i);
        });
        this.rinomine = [];
        //I20-1300: le meccaniche eliminate, con quante righe del file avevano, per il riepilogo.
        this.eliminate = [];
        this.aperti = new Set();
        this.criteri = { testo: "", dove: "stile", maiuscole: false, intero: false };
        this.mostrati = MappaStiliVisual.RISULTATI_PER_VOLTA;
        this.riepilogoAperto = false;
        this.errori = [];
        this.messaggio = null;
        this.indicizza();
    }

    static get RISULTATI_PER_VOLTA() { return 200; }

    aggiungiVoce(riga, origine, posizione) {
        const voce = { id: this.prossimoId++, origine: origine, riga: riga, tolta: false };
        if (posizione === undefined || posizione >= this.voci.length) {
            this.voci.push(voce);
        } else {
            this.voci.splice(posizione, 0, voce);
        }
        this.perId.set(voce.id, voce);
        return voce;
    }

    /// Le righe di ogni meccanica, nell'ordine del file, senza quelle tolte.
    indicizza() {
        const gruppi = new Map();
        this.voci.forEach(function (v) {
            if (v.tolta) { return; }
            const m = v.riga.meccanica;
            if (!gruppi.has(m)) { gruppi.set(m, []); }
            gruppi.get(m).push(v);
        });
        this.gruppi = gruppi;
    }

    meccaniche() {
        return Array.from(this.gruppi.keys()).sort(function (a, b) {
            return String(a).localeCompare(String(b));
        });
    }

    voceCambiata(v) {
        if (v.origine === null || v.origine < 0) { return false; }
        const o = this.originali[v.origine] || {};
        return MappaStiliVisual.CAMPI.some(function (c) { return v.riga[c] !== o[c]; });
    }

    /* ---------- modifiche ---------- */

    imposta(id, campo, valore) {
        const v = this.perId.get(Number(id));
        if (!v || MappaStiliVisual.CAMPI.indexOf(campo) < 0) { return; }
        v.riga[campo] = valore;
        if (campo === "meccanica") { this.indicizza(); }
    }

    /// Una riga vuota dopo l'ultima riga della meccanica (in fondo, se la meccanica e' nuova).
    aggiungiRiga(meccanica) {
        let dopo = -1;
        this.voci.forEach(function (v, i) {
            if (v.riga.meccanica === meccanica) { dopo = i; }
        });
        const voce = this.aggiungiVoce({ meccanica: meccanica, nome_campo: "", stile: "" }, -1,
            dopo < 0 ? undefined : dopo + 1);
        this.indicizza();
        return voce;
    }

    rimuovi(id) {
        const v = this.perId.get(Number(id));
        if (!v) { return; }
        if (v.origine >= 0) {
            v.tolta = true;
        } else {
            this.voci.splice(this.voci.indexOf(v), 1);
            this.perId.delete(v.id);
        }
        this.indicizza();
    }

    /// Il motivo per cui un nome di meccanica non va bene, o null.
    nomeNonValido(nome) {
        const n = String(nome === null || nome === undefined ? "" : nome).trim();
        if (n === "") { return "Il nome della meccanica è vuoto."; }
        if (this.gruppi.has(n)) { return "La meccanica " + n + " esiste già."; }
        return null;
    }

    nuovaMeccanica(nome) {
        const errore = this.nomeNonValido(nome);
        if (errore) { return errore; }
        const n = String(nome).trim();
        this.aggiungiRiga(n);
        this.aperti.add(n);
        return null;
    }

    rinomina(da, a) {
        if (!this.gruppi.has(da)) { return "La meccanica " + da + " non c'è."; }
        const errore = this.nomeNonValido(a);
        if (errore) { return errore; }
        const n = String(a).trim();
        this.voci.forEach(function (v) {
            if (!v.tolta && v.riga.meccanica === da) { v.riga.meccanica = n; }
        });
        this.rinomine.push({ da: da, a: n });
        if (this.aperti.delete(da)) { this.aperti.add(n); }
        this.indicizza();
        return null;
    }

    /// Le righe della meccanica copiate sotto il nome nuovo, subito dopo l'ultima riga dell'originale.
    duplica(da, a) {
        const righe = this.gruppi.get(da);
        if (!righe) { return "La meccanica " + da + " non c'è."; }
        const errore = this.nomeNonValido(a);
        if (errore) { return errore; }
        const n = String(a).trim();
        let posizione = this.voci.indexOf(righe[righe.length - 1]) + 1;
        const me = this;
        righe.forEach(function (v) {
            me.aggiungiVoce(Object.assign({}, v.riga, { meccanica: n }), -1, posizione++);
        });
        this.indicizza();
        return null;
    }

    /// I20-1300: toglie tutte le righe della meccanica, come Rimuovi su ognuna. Le righe del file restano
    /// fra le tolte (contano nel riepilogo e Annulla modifiche le rimette), quelle aggiunte e mai salvate
    /// spariscono. Restituisce un errore, o null.
    eliminaMeccanica(m) {
        const righe = this.gruppi.get(m);
        if (!righe) { return "La meccanica " + m + " non c'è."; }
        const me = this;
        let dalFile = 0;
        righe.slice().forEach(function (v) {
            if (v.origine >= 0) { dalFile++; }
            me.rimuovi(v.id);
        });
        if (dalFile > 0) { this.eliminate.push({ meccanica: m, righe: dalFile }); }
        this.aperti.delete(m);
        return null;
    }

    /// La domanda prima di eliminare una meccanica: dice quante righe toglie e che il file non si salva.
    domandaEliminaMeccanica(m) {
        const n = (this.gruppi.get(m) || []).length;
        return "Eliminare la meccanica " + m + " con " + MappaStiliVisual.plurale(n, "riga", "righe") + "?\n\n"
             + "Il file non viene salvato: per scrivere le modifiche premi Salva.";
    }

    /* ---------- ricerca e sostituzione ---------- */

    corrisponde(valore, criteri) {
        const c = criteri || this.criteri;
        if (!c.testo) { return false; }
        const a = c.maiuscole ? String(valore) : String(valore).toLowerCase();
        const b = c.maiuscole ? String(c.testo) : String(c.testo).toLowerCase();
        return c.intero ? a === b : a.indexOf(b) >= 0;
    }

    /// Le righe trovate, ordinate per meccanica e poi come nel file.
    cerca(criteri) {
        const c = criteri || this.criteri;
        if (!c.testo) { return []; }
        const me = this;
        const trovate = [];
        this.meccaniche().forEach(function (m) {
            me.gruppi.get(m).forEach(function (v) {
                if (me.corrisponde(v.riga[c.dove], c)) { trovate.push(v); }
            });
        });
        return trovate;
    }

    /// Il valore con il testo trovato sostituito: tutto il valore con "Solo valore intero", altrimenti
    /// ogni punto in cui compare il testo cercato.
    sostituito(valore, criteri, nuovo) {
        const c = criteri || this.criteri;
        if (c.intero) { return String(nuovo); }
        return String(valore).replace(MappaStiliVisual.regexDelTesto(c.testo, c.maiuscole), function () {
            return String(nuovo);
        });
    }

    sostituisci(id, nuovo, criteri) {
        const c = criteri || this.criteri;
        const v = this.perId.get(Number(id));
        if (!v || v.tolta || !this.corrisponde(v.riga[c.dove], c)) { return false; }
        v.riga[c.dove] = this.sostituito(v.riga[c.dove], c, nuovo);
        if (c.dove === "meccanica") { this.indicizza(); }
        return true;
    }

    /// Sostituisce in tutte le righe trovate; restituisce quante sono cambiate.
    sostituisciTutti(nuovo, criteri) {
        const c = criteri || this.criteri;
        const me = this;
        let n = 0;
        this.cerca(c).forEach(function (v) {
            if (me.sostituisci(v.id, nuovo, c)) { n++; }
        });
        return n;
    }

    /// Sostituisci tutti come lo preme l'operatore: prima chiede conferma dicendo quante righe cambiano,
    /// poi sostituisce solo nella copia (il file si scrive con Salva). Restituisce quante righe sono
    /// cambiate, o null se non c'era niente da sostituire o l'operatore non ha confermato.
    sostituisciTuttiConConferma(nuovo, criteri) {
        const c = criteri || this.criteri;
        const trovate = this.cerca(c);
        if (trovate.length === 0) { return null; }
        const nMecc = new Set(trovate.map(function (v) { return v.riga.meccanica; })).size;
        const domanda = "Sostituire «" + c.testo + "» con «" + nuovo + "» in "
            + MappaStiliVisual.plurale(trovate.length, "riga", "righe") + " di "
            + MappaStiliVisual.plurale(nMecc, "meccanica", "meccaniche") + "?\n\n"
            + "Il file non viene salvato: per scrivere le modifiche premi Salva.";
        if (!this.conferma(domanda)) { return null; }
        return this.sostituisciTutti(nuovo, c);
    }

    /* ---------- salvataggio ---------- */

    /// Le righe da scrivere: quelle lette, nell'ordine di prima, con le modifiche; i valori toccati
    /// senza spazi ai bordi (AgenziaLib confronta il testo esatto).
    righeDaSalvare() {
        const me = this;
        return this.voci.filter(function (v) { return !v.tolta; }).map(function (v) {
            if (v.origine >= 0 && !me.voceCambiata(v)) { return me.originali[v.origine]; }
            const r = Object.assign({}, v.riga);
            MappaStiliVisual.CAMPI.forEach(function (c) { r[c] = String(r[c] === null || r[c] === undefined ? "" : r[c]).trim(); });
            return r;
        });
    }

    /// Per ogni meccanica quante righe sono cambiate, aggiunte e tolte; le tolte contano sotto la
    /// meccanica che avevano nel file.
    riepilogo() {
        const per = new Map();
        const me = this;
        function conta(m, tipo) {
            if (!per.has(m)) { per.set(m, { meccanica: m, cambiate: 0, aggiunte: 0, tolte: 0 }); }
            per.get(m)[tipo]++;
        }
        this.voci.forEach(function (v) {
            if (v.tolta) { conta(me.originali[v.origine].meccanica, "tolte"); }
            else if (v.origine < 0) { conta(v.riga.meccanica, "aggiunte"); }
            else if (me.voceCambiata(v)) { conta(v.riga.meccanica, "cambiate"); }
        });
        return Array.from(per.values()).sort(function (a, b) {
            return String(a.meccanica).localeCompare(String(b.meccanica));
        });
    }

    numeroModifiche() {
        let n = 0;
        const me = this;
        this.voci.forEach(function (v) {
            if (v.tolta || v.origine < 0 || me.voceCambiata(v)) { n++; }
        });
        return n;
    }

    /// Le meccaniche con almeno una riga cambiata, aggiunta o tolta (le tolte sotto il nome che avevano).
    meccanicheModificate() {
        const s = new Set();
        const me = this;
        this.voci.forEach(function (v) {
            if (v.tolta) { s.add(me.originali[v.origine].meccanica); }
            else if (v.origine < 0 || me.voceCambiata(v)) { s.add(v.riga.meccanica); }
        });
        return s;
    }

    /// Gli errori che impediscono il salvataggio, una voce per meccanica.
    valida() {
        const nomi = { nome_campo: "campo", stile: "stile" };
        const errori = [];
        const me = this;
        this.meccaniche().forEach(function (m) {
            const mancanti = { nome_campo: 0, stile: 0 };
            me.gruppi.get(m).forEach(function (v) {
                Object.keys(mancanti).forEach(function (c) {
                    if (String(v.riga[c] === null || v.riga[c] === undefined ? "" : v.riga[c]).trim() === "") { mancanti[c]++; }
                });
            });
            const parti = Object.keys(mancanti).filter(function (c) { return mancanti[c] > 0; }).map(function (c) {
                return MappaStiliVisual.plurale(mancanti[c], "riga", "righe") + " senza " + nomi[c];
            });
            const senzaNome = String(m === null || m === undefined ? "" : m).trim() === "";
            if (senzaNome) { parti.unshift("meccanica senza nome"); }
            if (parti.length > 0) {
                errori.push({ meccanica: m, testo: (senzaNome ? "Righe" : "Meccanica " + m) + ": " + parti.join(", ") });
            }
        });
        return errori;
    }

    /* ---------- HTML ---------- */

    html() {
        return '<div id="msvBarra">' + this.htmlBarra() + "</div>"
             + '<div id="msvAvvisi">' + this.htmlAvvisi() + "</div>"
             + '<div id="msvRiepilogo">' + this.htmlRiepilogo() + "</div>"
             + '<div id="msvRisultati">' + this.htmlRisultati() + "</div>"
             + '<div id="msvElenco">' + this.htmlElenco() + "</div>"
             + this.htmlSuggerimenti();
    }

    htmlConteggi() {
        const campi = new Set(), stili = new Set();
        let righe = 0;
        this.gruppi.forEach(function (vv) {
            vv.forEach(function (v) { righe++; campi.add(v.riga.nome_campo); stili.add(v.riga.stile); });
        });
        return MappaStiliVisual.plurale(righe, "riga", "righe") + " · "
             + MappaStiliVisual.plurale(this.gruppi.size, "meccanica", "meccaniche") + " · "
             + MappaStiliVisual.plurale(campi.size, "campo", "campi") + " · "
             + MappaStiliVisual.plurale(stili.size, "stile", "stili");
    }

    htmlStatoModifiche() {
        const n = this.numeroModifiche();
        return n === 0 ? "Nessuna modifica" : MappaStiliVisual.plurale(n, "modifica non salvata", "modifiche non salvate");
    }

    htmlBarra() {
        const E = MappaStiliVisual.esc;
        const c = this.criteri;
        const n = this.numeroModifiche();
        let dove = "";
        Object.keys(MappaStiliVisual.DOVE).forEach(function (k) {
            dove += '<option value="' + k + '"' + (c.dove === k ? " selected" : "") + ">"
                  + MappaStiliVisual.DOVE[k] + "</option>";
        });
        return '<div class="d-flex flex-wrap align-items-center gap-3 mb-3">'
             + '<span class="text-muted small" id="msvConteggi">' + this.htmlConteggi() + "</span>"
             + '<span class="ms-auto small" id="msvStato">' + this.htmlStatoModifiche() + "</span>"
             + '<button type="button" class="btn btn-sm btn-outline-secondary msvAzione" data-azione="annullaModifiche" id="msvAnnulla"' + (n === 0 ? " disabled" : "") + ">Annulla modifiche</button>"
             + '<button type="button" class="btn btn-sm btn-primary msvAzione" data-azione="salva" id="msvSalva"' + (n === 0 ? " disabled" : "") + ">Salva</button>"
             + "</div>"
             + '<div class="border rounded p-2 mb-3 bg-light">'
             + '<div class="row g-2 align-items-end">'
             + '<div class="col-md-4"><label class="form-label small mb-1" for="msvCerca">Cerca</label>'
             + '<input type="search" class="form-control form-control-sm" id="msvCerca" value="' + E(c.testo) + '" placeholder="Testo da cercare"></div>'
             + '<div class="col-md-2"><label class="form-label small mb-1" for="msvDove">in</label>'
             + '<select class="form-select form-select-sm" id="msvDove">' + dove + "</select></div>"
             + '<div class="col-md-4"><label class="form-label small mb-1" for="msvSostituto">Sostituisci con</label>'
             + '<input type="text" class="form-control form-control-sm" id="msvSostituto" placeholder="Testo nuovo"></div>'
             + '<div class="col-md-2"><button type="button" class="btn btn-sm btn-outline-primary w-100 msvAzione" data-azione="sostituisciTutti" id="msvSostituisciTutti" disabled>Sostituisci tutti</button></div>'
             + "</div>"
             + '<div class="d-flex flex-wrap gap-3 mt-2 small">'
             + '<div class="form-check mb-0"><input class="form-check-input" type="checkbox" id="msvMaiuscole"' + (c.maiuscole ? " checked" : "") + '><label class="form-check-label" for="msvMaiuscole">Maiuscole/minuscole</label></div>'
             + '<div class="form-check mb-0"><input class="form-check-input" type="checkbox" id="msvIntero"' + (c.intero ? " checked" : "") + '><label class="form-check-label" for="msvIntero">Solo valore intero</label></div>'
             + '<span class="text-muted">Le sostituzioni non salvano il file: per scriverle premi Salva.</span>'
             + "</div></div>"
             + '<div class="d-flex flex-wrap gap-2 mb-2">'
             + '<input type="search" class="form-control form-control-sm" style="max-width:320px;" id="msvFiltro" placeholder="Filtra le meccaniche per nome">'
             + '<button type="button" class="btn btn-sm btn-outline-primary msvAzione" data-azione="nuovaMeccanica">Nuova meccanica</button>'
             + "</div>";
    }

    htmlAvvisi() {
        const E = MappaStiliVisual.esc;
        let h = "";
        if (this.errori.length > 0) {
            h += '<div class="alert alert-danger py-2" role="alert"><strong>Non salvato</strong>: correggi prima queste meccaniche.<ul class="mb-0">';
            this.errori.slice(0, 20).forEach(function (e) { h += "<li>" + E(e.testo) + "</li>"; });
            if (this.errori.length > 20) { h += "<li>… e altre " + (this.errori.length - 20) + "</li>"; }
            h += "</ul></div>";
        }
        if (this.messaggio) {
            h += '<div class="alert alert-' + (this.messaggio.tipo || "info") + ' py-2" role="alert">' + E(this.messaggio.testo) + "</div>";
        }
        return h;
    }

    htmlRiepilogo() {
        if (!this.riepilogoAperto) { return ""; }
        const E = MappaStiliVisual.esc;
        const righe = this.riepilogo();
        let h = '<div class="border border-primary rounded p-3 mb-3">'
              + '<h6 class="mb-2">Riepilogo delle modifiche alla versione ' + E(this.versione) + "</h6>";
        if (this.rinomine.length > 0) {
            h += '<ul class="small mb-2">';
            this.rinomine.forEach(function (r) {
                h += "<li>Meccanica <code>" + E(r.da) + "</code> rinominata in <code>" + E(r.a) + "</code></li>";
            });
            h += "</ul>";
        }
        if (this.eliminate.length > 0) {
            h += '<ul class="small mb-2 text-danger">';
            this.eliminate.forEach(function (e) {
                h += "<li>Meccanica <code>" + E(e.meccanica) + "</code> eliminata ("
                   + MappaStiliVisual.plurale(e.righe, "riga", "righe") + ")</li>";
            });
            h += "</ul>";
        }
        h += '<div class="table-responsive" style="max-height:50vh; overflow:auto;">'
           + '<table class="table table-sm mb-2"><thead><tr><th>Meccanica</th><th class="text-end">Cambiate</th>'
           + '<th class="text-end">Aggiunte</th><th class="text-end">Tolte</th></tr></thead><tbody>';
        righe.forEach(function (r) {
            h += "<tr><td><code>" + E(r.meccanica) + "</code></td>"
               + '<td class="text-end">' + (r.cambiate || "") + "</td>"
               + '<td class="text-end">' + (r.aggiunte || "") + "</td>"
               + '<td class="text-end">' + (r.tolte || "") + "</td></tr>";
        });
        h += "</tbody></table></div>"
           + '<div class="d-flex gap-2">'
           + '<button type="button" class="btn btn-sm btn-primary msvAzione" data-azione="confermaSalva">Conferma e salva</button>'
           + '<button type="button" class="btn btn-sm btn-outline-secondary msvAzione" data-azione="chiudiRiepilogo">Torna alle modifiche</button>'
           + "</div></div>";
        return h;
    }

    /// Il valore con i punti trovati evidenziati.
    evidenzia(valore) {
        const E = MappaStiliVisual.esc;
        const c = this.criteri;
        if (!this.corrisponde(valore, c)) { return E(valore); }
        if (c.intero) { return "<mark>" + E(valore) + "</mark>"; }
        const re = MappaStiliVisual.regexDelTesto(c.testo, c.maiuscole);
        let h = "", ultimo = 0, m;
        const s = String(valore);
        while ((m = re.exec(s)) !== null) {
            h += E(s.substring(ultimo, m.index)) + "<mark>" + E(m[0]) + "</mark>";
            ultimo = m.index + m[0].length;
            if (m[0].length === 0) { re.lastIndex++; }
        }
        return h + E(s.substring(ultimo));
    }

    htmlRisultati() {
        const c = this.criteri;
        if (!c.testo) { return ""; }
        const E = MappaStiliVisual.esc;
        const me = this;
        const trovate = this.cerca();
        const nMecc = new Set(trovate.map(function (v) { return v.riga.meccanica; })).size;
        let h = '<div class="border rounded p-2 mb-3">'
              + '<div class="small mb-2" id="msvNumeroTrovate"><strong>' + MappaStiliVisual.plurale(trovate.length, "riga trovata", "righe trovate")
              + "</strong> in " + MappaStiliVisual.plurale(nMecc, "meccanica", "meccaniche")
              + " cercando «" + E(c.testo) + "» in " + MappaStiliVisual.DOVE[c.dove].toLowerCase() + "</div>";
        if (trovate.length > 0) {
            h += '<div class="table-responsive" style="max-height:50vh; overflow:auto;">'
               + '<table class="table table-sm table-striped mb-0"><thead><tr><th>Meccanica</th><th>Campo</th><th>Stile</th><th></th></tr></thead><tbody>';
            trovate.slice(0, this.mostrati).forEach(function (v) {
                const cella = function (campo) {
                    return "<code>" + (campo === c.dove ? me.evidenzia(v.riga[campo]) : E(v.riga[campo])) + "</code>";
                };
                h += '<tr data-id="' + v.id + '"><td>' + cella("meccanica") + "</td><td>" + cella("nome_campo") + "</td><td>" + cella("stile") + "</td>"
                   + '<td class="text-end"><button type="button" class="btn btn-sm btn-outline-primary py-0 msvAzione" data-azione="sostituisci" data-id="' + v.id + '">Sostituisci</button></td></tr>';
            });
            h += "</tbody></table></div>";
            if (trovate.length > this.mostrati) {
                h += '<button type="button" class="btn btn-sm btn-link msvAzione" data-azione="mostraAltri">Mostra altre righe ('
                   + MappaStiliVisual.numero(trovate.length - this.mostrati) + " non mostrate)</button>";
            }
        }
        return h + "</div>";
    }

    htmlElenco() {
        const E = MappaStiliVisual.esc;
        const me = this;
        const meccaniche = this.meccaniche();
        if (meccaniche.length === 0) {
            return '<div class="alert alert-secondary" role="alert">La versione ' + E(this.versione)
                 + " non ha ancora righe. Aggiungi una meccanica con «Nuova meccanica».</div>";
        }
        const modificate = this.meccanicheModificate();
        let h = "";
        meccaniche.forEach(function (m) {
            const aperta = me.aperti.has(m);
            const n = me.gruppi.get(m).length;
            h += '<details class="msvMeccanica border rounded px-2 py-1 mb-1" data-meccanica="' + E(m) + '"' + (aperta ? " open" : "") + ">"
               + '<summary><code class="me-2">' + E(m) + "</code>"
               + '<span class="text-muted small">' + MappaStiliVisual.plurale(n, "riga", "righe") + "</span>"
               + '<span class="msvSegnoModifica text-primary small ms-2">' + (modificate.has(m) ? "(modificata)" : "") + "</span>"
               + "</summary>"
               + '<div class="msvCorpo" data-meccanica="' + E(m) + '">' + (aperta ? me.htmlCorpo(m) : "") + "</div>"
               + "</details>";
        });
        return h;
    }

    htmlCorpo(m) {
        const E = MappaStiliVisual.esc;
        const me = this;
        let h = '<div class="d-flex flex-wrap gap-2 my-2">'
              + '<button type="button" class="btn btn-sm btn-outline-secondary msvAzione" data-azione="rinomina" data-meccanica="' + E(m) + '">Rinomina</button>'
              + '<button type="button" class="btn btn-sm btn-outline-secondary msvAzione" data-azione="duplica" data-meccanica="' + E(m) + '">Duplica meccanica</button>'
              + '<button type="button" class="btn btn-sm btn-outline-danger msvAzione" data-azione="eliminaMeccanica" data-meccanica="' + E(m) + '">Elimina meccanica</button>'
              + "</div>"
              + '<table class="table table-sm mb-2"><thead><tr><th style="width:45%;">Campo</th><th>Stile</th><th></th></tr></thead><tbody>';
        (this.gruppi.get(m) || []).forEach(function (v) {
            const nuova = v.origine < 0, cambiata = me.voceCambiata(v);
            h += '<tr data-id="' + v.id + '"' + (nuova || cambiata ? ' class="table-info"' : "") + ">"
               + '<td><input type="text" class="form-control form-control-sm msvCampo" list="msvCampi" data-id="' + v.id + '" data-campo="nome_campo" value="' + E(v.riga.nome_campo) + '" aria-label="Campo"></td>'
               + '<td><input type="text" class="form-control form-control-sm msvCampo" list="msvStili" data-id="' + v.id + '" data-campo="stile" value="' + E(v.riga.stile) + '" aria-label="Stile"></td>'
               + '<td class="text-end"><button type="button" class="btn btn-sm btn-outline-danger msvAzione" data-azione="rimuovi" data-id="' + v.id + '">Rimuovi</button></td>'
               + "</tr>";
        });
        return h + "</tbody></table>"
             + '<button type="button" class="btn btn-sm btn-outline-primary mb-2 msvAzione" data-azione="aggiungiRiga" data-meccanica="' + E(m) + '">Aggiungi riga</button>';
    }

    /// I campi e gli stili gia' presenti, suggeriti mentre si scrive.
    htmlSuggerimenti() {
        const E = MappaStiliVisual.esc;
        const campi = new Set(), stili = new Set();
        this.originali.forEach(function (r) { campi.add(r.nome_campo); stili.add(r.stile); });
        const opzioni = function (s) {
            return Array.from(s).sort().map(function (x) { return '<option value="' + E(x) + '">'; }).join("");
        };
        return '<datalist id="msvCampi">' + opzioni(campi) + '</datalist><datalist id="msvStili">' + opzioni(stili) + "</datalist>";
    }

    /* ---------- pagina ---------- */

    disegna() {
        const box = document.getElementById(this.containerId);
        if (!box) { return; }
        const scroll = window.scrollY;
        box.innerHTML = this.html();
        this.collega();
        this.aggiornaRisultati();
        window.scrollTo(0, scroll);
    }

    /// Ridisegna l'elenco, il riepilogo, i risultati e i contatori; la barra di ricerca resta com'e'.
    ridisegna() {
        const scroll = window.scrollY;
        $("#msvElenco").html(this.htmlElenco());
        this.aggiornaParti();
        window.scrollTo(0, scroll);
    }

    aggiornaParti() {
        const n = this.numeroModifiche();
        $("#msvConteggi").html(this.htmlConteggi());
        $("#msvStato").text(this.htmlStatoModifiche());
        $("#msvSalva, #msvAnnulla").prop("disabled", n === 0);
        $("#msvAvvisi").html(this.htmlAvvisi());
        $("#msvRiepilogo").html(this.htmlRiepilogo());
        this.aggiornaRisultati();
    }

    aggiornaRisultati() {
        $("#msvRisultati").html(this.htmlRisultati());
        const trovate = this.criteri.testo ? this.cerca().length : 0;
        $("#msvSostituisciTutti").prop("disabled", trovate === 0)
            .text(trovate > 0 ? "Sostituisci tutti (" + MappaStiliVisual.numero(trovate) + ")" : "Sostituisci tutti");
    }

    leggiCriteri() {
        this.criteri = {
            testo: String($("#msvCerca").val() || ""),
            dove: String($("#msvDove").val() || "stile"),
            maiuscole: $("#msvMaiuscole").is(":checked"),
            intero: $("#msvIntero").is(":checked")
        };
        this.mostrati = MappaStiliVisual.RISULTATI_PER_VOLTA;
    }

    /// Dopo una modifica il riepilogo e gli errori di prima non valgono piu'.
    dopoModifica() {
        this.riepilogoAperto = false;
        this.errori = [];
        this.messaggio = null;
    }

    collega() {
        const me = this;
        const box = $("#" + this.containerId);
        box.off(".msv");

        box.on("input.msv", ".msvCampo", function () {
            me.imposta($(this).attr("data-id"), $(this).attr("data-campo"), $(this).val());
            me.dopoModifica();
            const m = $(this).closest(".msvCorpo").attr("data-meccanica");
            const voce = me.perId.get(Number($(this).attr("data-id")));
            $(this).closest("tr").toggleClass("table-info", !!voce && (voce.origine < 0 || me.voceCambiata(voce)));
            $(this).closest(".msvMeccanica").find("> summary .msvSegnoModifica").text(me.meccanicheModificate().has(m) ? "(modificata)" : "");
            me.aggiornaParti();
        });

        let attesa = null;
        box.on("input.msv change.msv", "#msvCerca, #msvDove, #msvMaiuscole, #msvIntero", function () {
            clearTimeout(attesa);
            attesa = setTimeout(function () { me.leggiCriteri(); me.aggiornaRisultati(); }, 200);
        });

        box.on("input.msv", "#msvFiltro", function () {
            const q = String($(this).val() || "").toLowerCase().trim();
            $("#msvElenco .msvMeccanica").each(function () {
                $(this).toggle(q === "" || String($(this).attr("data-meccanica")).toLowerCase().indexOf(q) >= 0);
            });
        });

        //Il corpo di una meccanica si disegna quando la si apre: le righe possono essere decine di migliaia.
        const elenco = document.getElementById("msvElenco");
        if (elenco) {
            elenco.addEventListener("toggle", function (ev) {
                const d = ev.target;
                if (!d || !d.classList || !d.classList.contains("msvMeccanica")) { return; }
                const m = d.getAttribute("data-meccanica");
                if (d.open) {
                    me.aperti.add(m);
                    const corpo = d.querySelector(".msvCorpo");
                    if (corpo && corpo.innerHTML === "") { corpo.innerHTML = me.htmlCorpo(m); }
                } else {
                    me.aperti.delete(m);
                }
            }, true);
        }

        box.on("click.msv", ".msvAzione", function () {
            me.azione($(this).attr("data-azione"), $(this).attr("data-id"), $(this).attr("data-meccanica"));
        });
    }

    azione(nome, id, meccanica) {
        const me = this;
        const avviso = function (testo, tipo) { me.messaggio = { testo: testo, tipo: tipo || "warning" }; };
        switch (nome) {
            case "aggiungiRiga": {
                const voce = this.aggiungiRiga(meccanica);
                this.aperti.add(meccanica);
                this.dopoModifica();
                this.ridisegna();
                $('.msvCampo[data-id="' + voce.id + '"][data-campo="nome_campo"]').trigger("focus");
                return;
            }
            case "rimuovi":
                this.rimuovi(id);
                this.dopoModifica();
                break;
            case "nuovaMeccanica": {
                const nome = this.chiedi("Nome della nuova meccanica:", "");
                if (nome === null || nome === undefined) { return; }
                this.dopoModifica();
                const errore = this.nuovaMeccanica(nome);
                if (errore) { avviso(errore); }
                break;
            }
            case "rinomina": {
                const nome = this.chiedi("Nuovo nome della meccanica " + meccanica + ":", meccanica);
                if (nome === null || nome === undefined || String(nome).trim() === meccanica) { return; }
                this.dopoModifica();
                const errore = this.rinomina(meccanica, nome);
                if (errore) { avviso(errore); }
                break;
            }
            case "duplica": {
                const nome = this.chiedi("Nome della copia della meccanica " + meccanica + ":", meccanica + "_copia");
                if (nome === null || nome === undefined) { return; }
                this.dopoModifica();
                const errore = this.duplica(meccanica, nome);
                if (errore) { avviso(errore); } else { this.aperti.add(String(nome).trim()); }
                break;
            }
            case "eliminaMeccanica": {
                if (!this.conferma(this.domandaEliminaMeccanica(meccanica))) { return; }
                this.dopoModifica();
                const errore = this.eliminaMeccanica(meccanica);
                if (errore) { avviso(errore); }
                else { avviso("Meccanica " + meccanica + " eliminata. Il file non è ancora salvato: premi Salva.", "info"); }
                break;
            }
            case "sostituisci": {
                this.leggiCriteri();
                const nuovo = String($("#msvSostituto").val() || "");
                this.dopoModifica();
                if (this.sostituisci(id, nuovo)) {
                    avviso("Riga sostituita. Il file non è ancora salvato: premi Salva.", "info");
                }
                break;
            }
            case "sostituisciTutti": {
                this.leggiCriteri();
                const n = this.sostituisciTuttiConConferma(String($("#msvSostituto").val() || ""));
                if (n === null) { return; }
                this.dopoModifica();
                avviso(MappaStiliVisual.plurale(n, "riga sostituita", "righe sostituite") + ". Il file non è ancora salvato: premi Salva.", "info");
                break;
            }
            case "mostraAltri":
                this.mostrati += MappaStiliVisual.RISULTATI_PER_VOLTA;
                this.aggiornaRisultati();
                return;
            case "annullaModifiche":
                if (!this.conferma("Annullare tutte le modifiche non salvate alla versione " + this.versione + "?")) { return; }
                {
                    const criteri = this.criteri;
                    this.ricomincia(this.originali);
                    this.criteri = criteri;
                }
                break;
            case "salva":
                this.errori = this.valida();
                this.messaggio = null;
                if (this.errori.length > 0) {
                    const me2 = this;
                    this.errori.forEach(function (e) { me2.aperti.add(e.meccanica); });
                    this.riepilogoAperto = false;
                } else {
                    this.riepilogoAperto = true;
                }
                this.ridisegna();
                document.getElementById(this.errori.length > 0 ? "msvAvvisi" : "msvRiepilogo").scrollIntoView({ block: "nearest" });
                return;
            case "chiudiRiepilogo":
                this.riepilogoAperto = false;
                this.aggiornaParti();
                return;
            case "confermaSalva":
                this.salva();
                return;
            default:
                return;
        }
        this.ridisegna();
    }

    salva() {
        const me = this;
        this.errori = this.valida();
        if (this.errori.length > 0) { this.riepilogoAperto = false; this.ridisegna(); return; }
        const righe = this.righeDaSalvare();
        const testo = JSON.stringify(righe);
        if (typeof showLoading === "function") { showLoading(); }
        Call.doWithLargePayload("MappaStili", "salvaSourceJsonCode", "PUT", { jsoncode: testo, versione: this.versione }, this,
            function (esito) {
                if (typeof hideLoading === "function") { hideLoading(); }
                if (esito && esito.esito) {
                    const criteri = me.criteri, aperti = me.aperti;
                    me.ricomincia(righe);
                    me.criteri = criteri;
                    me.aperti = aperti;
                    me.messaggio = { testo: "Versione " + me.versione + " salvata.", tipo: "success" };
                    if (typeof me.opzioni.dopoSalvataggio === "function") { me.opzioni.dopoSalvataggio(testo); }
                } else {
                    me.riepilogoAperto = false;
                    me.messaggio = { testo: "Salvataggio non riuscito: " + ((esito && esito.error) || "errore sconosciuto"), tipo: "danger" };
                }
                me.ridisegna();
            },
            function (errore) {
                if (typeof hideLoading === "function") { hideLoading(); }
                me.riepilogoAperto = false;
                me.messaggio = { testo: "Salvataggio non riuscito: " + ((errore && (errore.message || errore.error)) || "errore di rete"), tipo: "danger" };
                me.ridisegna();
            });
    }
}

/// TASK-4d2589bb: le versioni del file, aggiunte ed eliminate dalla pagina Mappa stili. Sono controlli
/// della pagina, prima di chiamare Istanta, che rifa' gli stessi sul file su disco (DbMappaStili).
/// Restituiscono null se si puo' procedere, altrimenti il messaggio per l'operatore.
MappaStiliVisual.VERSIONE_PRINCIPALE = "stileList";

/// Il nome di una versione nuova: lettere, cifre e _, e che nel file non ci sia gia' una chiave cosi'.
/// chiavi: tutte le chiavi del file, non solo le versioni.
MappaStiliVisual.controllaNuovaVersione = function (nome, chiavi) {
    const testo = nome == null ? "" : String(nome).trim();
    if (testo === "") {
        return "Scrivi il nome della versione.";
    }
    if (!/^[A-Za-z0-9_]+$/.test(testo)) {
        return "Nome di versione non valido: " + testo + ". Sono ammessi lettere, cifre e _.";
    }
    if ((chiavi || []).indexOf(testo) >= 0) {
        return "La versione " + testo + " c'e' gia' nel file.";
    }
    return null;
};

/// Si elimina solo una versione vuota, senza nessuna riga: con anche una sola riga no, e la principale
/// stileList mai. righe: le righe della versione come sono nel file (undefined se non c'e').
MappaStiliVisual.controllaEliminaVersione = function (versione, righe) {
    if (versione === MappaStiliVisual.VERSIONE_PRINCIPALE) {
        return "La versione principale " + versione + " non si puo' eliminare.";
    }
    if (!Array.isArray(righe)) {
        return "La versione " + versione + " non c'e' nel file.";
    }
    if (righe.length > 0) {
        return "La versione " + versione + " ha " + MappaStiliVisual.plurale(righe.length, "riga", "righe")
            + ": si puo' eliminare solo una versione vuota. Togli tutte le righe, salva e riprova.";
    }
    return null;
};

//Per i test sotto Node; nel browser module non c'e' e non cambia niente.
if (typeof module !== "undefined" && module.exports) {
    module.exports = MappaStiliVisual;
}
