/*
 * TASK-2a519749: i kit maschera, cioe' i kit di design su un canale o un'area proxy.
 *
 * Una maschera e' un canale (o un'area) di Fidelity che raggruppa altri canali (o aree), i suoi membri: in
 * ACPV/getCanali e ACPV/getAree arriva con proxy, i guid dei membri nell'ordine di Fidelity. Le voci normali
 * non hanno proxy, e per loro niente di questo modulo entra in gioco.
 *
 * Il kit maschera (il "puntatore") non e' un kit runtime e non riceve mai materiale: all'avvio l'operatore
 * sceglie i membri di ogni asse maschera e il pilota, e Fidelity crea un runtime per ogni combinazione
 * canale x area scelta (i figli). La lavorazione del Plugin e' quella del pilota: il Meta ha al primo livello
 * canale e area reali del pilota, e in piu' l'oggetto maschera:
 *   { guidIdKitMaschera, guidCanaleMaschera, guidAreaMaschera, titolo, canali, aree,
 *     combinazioni: [{ guidCanale, guidArea, disponibile }],
 *     scelta?: { canali, aree }, pilota?: { guidIdRuntime, guidCanale, guidArea }, figli?, tipiDiExportInKit? }
 * Un asse che non e' maschera ha un solo membro, il canale (o l'area) del design.
 *
 * Qui sta tutto cio' che si decide senza InDesign e senza DOM:
 *   - le maschere da aggiungere alle tendine della ricerca kit;
 *   - lo stato della finestra di avvio (membri spuntati, pilota per asse), le sue mosse e la validazione;
 *   - il corpo di POST FicoProcess/iniziaLavorazioneMaschera e il testo di un rifiuto;
 *   - la propagazione dell'export (pilota o tutti i figli) e i campi da aggiungere all'invio e allo svuotamento,
 *     solo per le lavorazioni maschera: per le altre l'export resta identico.
 *
 * Modulo puro, senza dipendenze da InDesign o UXP: lo usano ficoProcess e indexNew, e si prova sotto Node.
 */

const EsportazioneCorreggo = require("./esportazioneCorreggo");

const KitProxy = {

    /// La voce delle Impostazioni (sezione esportazioneCorreggo) con la propagazione dell'export Correggo.
    VOCE_PROPAGAZIONE: "propagazioneKitProxy",

    PROPAGAZIONE_CHIEDI: "chiedi",
    PROPAGAZIONE_PILOTA: "pilota",
    PROPAGAZIONE_TUTTI: "tutti",

    ASSE_CANALI: "canali",
    ASSE_AREE: "aree",

    /// Vero se la voce di ACPV (canale o area) e' una maschera: proxy con almeno un membro.
    eVoceMaschera(voce) {
        return voce != null && Array.isArray(voce.proxy) && voce.proxy.length > 0;
    },

    /// Vero se il Meta (gia' letto, non la stringa) e' quello di un kit maschera, avviato o no.
    eMaschera(meta) {
        return meta != null && typeof meta === "object" && meta.maschera != null && typeof meta.maschera === "object";
    },

    /// Il Meta di un elemento della ricerca kit o di una voce di lavorazione (details): meta e' la stringa JSON
    /// che Istanta salva nella PromoLavorazioni. null se manca o non si legge.
    metaDi(elemento) {
        if (elemento == null || elemento.meta == null) {
            return null;
        }
        if (typeof elemento.meta === "object") {
            return elemento.meta;
        }
        try {
            return JSON.parse(elemento.meta);
        }
        catch (e) {
            return null;
        }
    },

    /// I guid di canali e aree presenti nei tracciati della promo (promoTracciatis), senza ripetizioni.
    guidNeiTracciati(promoTracciatis) {
        const canali = [];
        const aree = [];
        for (const tracciato of promoTracciatis || []) {
            if (tracciato == null) {
                continue;
            }
            if (tracciato.guidCanale != null && canali.indexOf(tracciato.guidCanale) < 0) {
                canali.push(tracciato.guidCanale);
            }
            if (tracciato.guidArea != null && aree.indexOf(tracciato.guidArea) < 0) {
                aree.push(tracciato.guidArea);
            }
        }
        return { canali: canali, aree: aree };
    },

    /// Le maschere da aggiungere a una tendina della ricerca kit: le voci (sourceCanali o sourceAree) con proxy e
    /// almeno un membro fra i guid presenti nei tracciati, nell'ordine delle voci. Una maschera che fosse gia' fra
    /// i guid dei tracciati c'e' gia' come voce normale e non si ripete.
    vociMaschera(voci, guidPresenti) {
        const presenti = guidPresenti || [];
        return (voci || []).filter(voce => this.eVoceMaschera(voce)
            && presenti.indexOf(voce.guidID) < 0
            && voce.proxy.some(guid => presenti.indexOf(guid) >= 0));
    },

    /// Vero se l'asse e' una maschera: i suoi membri non sono il solo canale (o area) del design.
    eAsseMaschera(maschera, asse) {
        const membri = asse === this.ASSE_CANALI ? maschera.canali : maschera.aree;
        const delDesign = asse === this.ASSE_CANALI ? maschera.guidCanaleMaschera : maschera.guidAreaMaschera;
        return Array.isArray(membri) && !(membri.length === 1 && membri[0] === delDesign);
    },

    /// Vero se la combinazione canale x area e' disponibile in Fidelity (combinazione attiva). Una combinazione
    /// che non e' nell'elenco non e' disponibile.
    combinazioneDisponibile(maschera, guidCanale, guidArea) {
        return (maschera.combinazioni || []).some(c => c != null && c.guidCanale === guidCanale
            && c.guidArea === guidArea && c.disponibile === true);
    },

    /// Lo stato iniziale della finestra di avvio, dati la maschera del kit e i guid dei tracciati della promo
    /// ({ canali, aree }, da guidNeiTracciati):
    ///   - un membro e' selezionabile se e' nei tracciati e ha almeno una combinazione disponibile con un membro
    ///     dell'altro asse che sia nei tracciati. L'asse che non e' maschera ha il suo solo membro, sempre
    ///     selezionabile;
    ///   - i selezionabili sono tutti spuntati, gli altri no;
    ///   - il pilota di ogni asse e' il primo spuntato, nell'ordine di Fidelity (null se nessuno).
    /// { canali: [{ guid, selezionabile, spuntato }], aree: [...], pilotaCanale, pilotaArea }.
    statoIniziale(maschera, guidPresenti) {
        const presenti = guidPresenti || { canali: [], aree: [] };
        const canaleMaschera = this.eAsseMaschera(maschera, this.ASSE_CANALI);
        const areaMaschera = this.eAsseMaschera(maschera, this.ASSE_AREE);
        const canaleNeiTracciati = (guid) => !canaleMaschera || (presenti.canali || []).indexOf(guid) >= 0;
        const areaNeiTracciati = (guid) => !areaMaschera || (presenti.aree || []).indexOf(guid) >= 0;
        const canali = (maschera.canali || []).slice();
        const aree = (maschera.aree || []).slice();

        const membriCanali = canali.map(guid => {
            const selezionabile = canaleNeiTracciati(guid)
                && aree.some(area => areaNeiTracciati(area) && this.combinazioneDisponibile(maschera, guid, area));
            return { guid: guid, selezionabile: selezionabile, spuntato: selezionabile };
        });
        const membriAree = aree.map(guid => {
            const selezionabile = areaNeiTracciati(guid)
                && canali.some(canale => canaleNeiTracciati(canale) && this.combinazioneDisponibile(maschera, canale, guid));
            return { guid: guid, selezionabile: selezionabile, spuntato: selezionabile };
        });
        return {
            canali: membriCanali,
            aree: membriAree,
            pilotaCanale: this.primoSpuntato(membriCanali),
            pilotaArea: this.primoSpuntato(membriAree)
        };
    },

    /// Il guid del primo membro spuntato, null se nessuno.
    primoSpuntato(membri) {
        const primo = (membri || []).find(m => m.spuntato);
        return primo != null ? primo.guid : null;
    },

    /// Spunta o toglie un membro. Un membro non selezionabile non cambia. Se si toglie il pilota, il pilota passa
    /// al primo spuntato rimasto dello stesso asse; se l'asse non aveva pilota e ora ha uno spuntato, il pilota e'
    /// il primo. Restituisce uno stato nuovo.
    spunta(stato, asse, guid, spuntato) {
        const nuovo = this.copia(stato);
        const membri = nuovo[asse];
        const membro = (membri || []).find(m => m.guid === guid);
        if (membro == null || !membro.selezionabile) {
            return nuovo;
        }
        membro.spuntato = spuntato === true;
        const chiavePilota = asse === this.ASSE_CANALI ? "pilotaCanale" : "pilotaArea";
        const pilota = membri.find(m => m.guid === nuovo[chiavePilota]);
        if (pilota == null || !pilota.spuntato) {
            nuovo[chiavePilota] = this.primoSpuntato(membri);
        }
        return nuovo;
    },

    /// Sceglie il pilota di un asse: solo fra gli spuntati, altrimenti lo stato resta com'e'.
    scegliPilota(stato, asse, guid) {
        const nuovo = this.copia(stato);
        const membro = (nuovo[asse] || []).find(m => m.guid === guid);
        if (membro != null && membro.spuntato) {
            nuovo[asse === this.ASSE_CANALI ? "pilotaCanale" : "pilotaArea"] = guid;
        }
        return nuovo;
    },

    /// TASK-fa294d39: una casella o un radio della finestra di avvio, dall'evento change. In UXP il clic su un
    /// radio manda solo input e change, mai click (provato in console), e la finestra ascoltava click: il pallino
    /// si spostava a video ma il pilota restava il primo spuntato. acceso e' lo stato del controllo a video
    /// (this.checked):
    ///   - "spunta": il membro diventa spuntato o no come la casella, invece di invertire lo stato di prima;
    ///   - "pilota": un radio acceso sceglie il pilota (solo fra gli spuntati); un radio spento non cambia niente.
    /// Lo stesso evento ripetuto da' lo stesso stato. Restituisce uno stato nuovo.
    mossa(stato, azione, asse, guid, acceso) {
        if (azione === "spunta") {
            return this.spunta(stato, asse, guid, acceso === true);
        }
        if (azione === "pilota" && acceso === true) {
            return this.scegliPilota(stato, asse, guid);
        }
        return this.copia(stato);
    },

    copia(stato) {
        return {
            canali: (stato.canali || []).map(m => Object.assign({}, m)),
            aree: (stato.aree || []).map(m => Object.assign({}, m)),
            pilotaCanale: stato.pilotaCanale,
            pilotaArea: stato.pilotaArea
        };
    },

    /// I guid spuntati di un asse, nell'ordine di Fidelity.
    spuntati(stato, asse) {
        return (stato[asse] || []).filter(m => m.spuntato).map(m => m.guid);
    },

    /// La sigla di una voce di ACPV dal suo guid; il guid stesso se la voce non c'e'.
    siglaDi(voci, guid) {
        const voce = (voci || []).find(v => v != null && v.guidID === guid);
        return voce != null && voce.sigla != null && String(voce.sigla) !== "" ? String(voce.sigla) : String(guid);
    },

    /// "CY·TO": la sigla del canale e quella dell'area. sigle = { canale(guid), area(guid) }.
    etichettaCombinazione(sigle, guidCanale, guidArea) {
        return sigle.canale(guidCanale) + "·" + sigle.area(guidArea);
    },

    /// La validazione della scelta, prima di Avvia:
    ///   - almeno un membro spuntato per asse, e il pilota di ogni asse fra gli spuntati;
    ///   - ogni combinazione del prodotto canali x aree scelti disponibile in Fidelity.
    /// sigle = { canale(guid), area(guid) } per i messaggi. Restituisce { valida, errori: [testo],
    /// combinazioniMancanti: [{ guidCanale, guidArea, etichetta }], messaggio } (messaggio "" se valida).
    valida(stato, maschera, sigle) {
        const errori = [];
        const canali = this.spuntati(stato, this.ASSE_CANALI);
        const aree = this.spuntati(stato, this.ASSE_AREE);
        if (canali.length === 0) {
            errori.push("spunta almeno un canale");
        }
        else if (canali.indexOf(stato.pilotaCanale) < 0) {
            errori.push("scegli il canale pilota fra quelli spuntati");
        }
        if (aree.length === 0) {
            errori.push("spunta almeno un'area");
        }
        else if (aree.indexOf(stato.pilotaArea) < 0) {
            errori.push("scegli l'area pilota fra quelle spuntate");
        }
        const mancanti = [];
        for (const canale of canali) {
            for (const area of aree) {
                if (!this.combinazioneDisponibile(maschera, canale, area)) {
                    mancanti.push({ guidCanale: canale, guidArea: area, etichetta: this.etichettaCombinazione(sigle, canale, area) });
                }
            }
        }
        if (mancanti.length > 0) {
            errori.push(this.testoCombinazioniMancanti(mancanti.map(m => m.etichetta)));
        }
        return { valida: errori.length === 0, errori: errori, combinazioniMancanti: mancanti, messaggio: errori.join(" · ") };
    },

    /// "manca la combinazione CY·TO: togli un membro o rivedi le liste caricate" (al plurale con piu' combinazioni).
    testoCombinazioniMancanti(etichette) {
        return (etichette.length === 1 ? "manca la combinazione " : "mancano le combinazioni ") + etichette.join(", ")
            + ": togli un membro o rivedi le liste caricate";
    },

    /// Il corpo di POST FicoProcess/iniziaLavorazioneMaschera: i membri spuntati nell'ordine di Fidelity e il
    /// pilota di ogni asse. idDesign e' il guidId dell'elemento della ricerca (il design, non ancora avviato).
    payloadAvvio(guidPromo, idDesign, stato) {
        return {
            guidPromo: guidPromo,
            idDesign: idDesign,
            canali: this.spuntati(stato, this.ASSE_CANALI),
            aree: this.spuntati(stato, this.ASSE_AREE),
            pilotaCanale: stato.pilotaCanale,
            pilotaArea: stato.pilotaArea
        };
    },

    /// Il testo per l'operatore di un avvio rifiutato, dalla risposta di Istanta ({ esito:false, error,
    /// combinazioniMancanti?, conflitti?, sceltaEsistente? }). sigle = { canale(guid), area(guid) }.
    testoRifiutoAvvio(risposta, sigle) {
        const parti = [];
        const errore = risposta != null && risposta.error != null ? String(risposta.error).split("\n")[0].trim() : "";
        parti.push(errore !== "" ? errore : "Fidelity non ha avviato il kit maschera");
        if (risposta == null) {
            return parti[0];
        }
        const mancanti = Array.isArray(risposta.combinazioniMancanti) ? risposta.combinazioniMancanti : [];
        if (mancanti.length > 0) {
            parti.push(this.testoCombinazioniMancanti(mancanti.map(c => this.etichettaCombinazione(sigle, c.guidCanale, c.guidArea))));
        }
        const conflitti = Array.isArray(risposta.conflitti) ? risposta.conflitti : [];
        if (conflitti.length > 0) {
            parti.push("combinazioni gia' avviate come kit singoli: " + conflitti.map(c =>
                this.etichettaCombinazione(sigle, c.guidCanale, c.guidArea) + (c.titolo ? " (" + c.titolo + ")" : "")).join(", "));
        }
        const esistente = risposta.sceltaEsistente;
        if (esistente != null && typeof esistente === "object") {
            parti.push("il kit maschera e' gia' avviato con canali " + (esistente.canali || []).map(g => sigle.canale(g)).join(", ")
                + ", aree " + (esistente.aree || []).map(g => sigle.area(g)).join(", ")
                + " e pilota " + this.etichettaCombinazione(sigle, esistente.pilotaCanale, esistente.pilotaArea)
                + ": rifai la stessa scelta per continuarlo");
        }
        return parti.join(" · ");
    },

    /// La propagazione dell'export di una lavorazione maschera, dal titolo del tipo di export e dal valore della
    /// voce propagazioneKitProxy: per l'export Correggo "pilota" o "tutti" come dice la voce, "chiedi" se la voce
    /// manca o ha un altro valore; per tutti gli altri tipi di export "tutti", senza domande.
    propagazioneExport(titoloExport, valoreVoce) {
        if (!EsportazioneCorreggo.eCorreggo(titoloExport)) {
            return this.PROPAGAZIONE_TUTTI;
        }
        const valore = valoreVoce == null ? "" : String(valoreVoce).trim().toLowerCase();
        if (valore === this.PROPAGAZIONE_PILOTA || valore === this.PROPAGAZIONE_TUTTI) {
            return valore;
        }
        return this.PROPAGAZIONE_CHIEDI;
    },

    /// Vero se la scheda Esporta deve chiedere "Solo pilota" / "Propaga su tutti": lavorazione maschera, export
    /// Correggo e voce a "chiedi" (o assente).
    chiedePropagazione(meta, titoloExport, valoreVoce) {
        return this.eMaschera(meta) && this.propagazioneExport(titoloExport, valoreVoce) === this.PROPAGAZIONE_CHIEDI;
    },

    /// I campi da aggiungere all'invio (FicoProcess/esportaMateriale) e allo svuotamento: { propagazione,
    /// guidPilotaAtteso } per una lavorazione maschera, {} per tutte le altre. guidPilotaAtteso e' il runtime
    /// pilota letto dal Meta: se in Fidelity il pilota e' cambiato, Fidelity rifiuta. Una propagazione che non e'
    /// "pilota" o "tutti" non si manda.
    campiExport(meta, propagazione) {
        if (!this.eMaschera(meta)) {
            return {};
        }
        const campi = {};
        if (propagazione === this.PROPAGAZIONE_PILOTA || propagazione === this.PROPAGAZIONE_TUTTI) {
            campi.propagazione = propagazione;
        }
        const pilota = meta.maschera.pilota;
        if (pilota != null && pilota.guidIdRuntime != null && String(pilota.guidIdRuntime) !== "") {
            campi.guidPilotaAtteso = String(pilota.guidIdRuntime);
        }
        return campi;
    },

    /// La query string da accodare a FicoProcess/svuotaMaterialeKitFP: "" senza campi (lavorazioni normali).
    queryStringSvuotamento(campi) {
        const chiavi = Object.keys(campi || {}).filter(k => campi[k] != null && campi[k] !== "");
        if (chiavi.length === 0) {
            return "";
        }
        return "?" + chiavi.map(k => encodeURIComponent(k) + "=" + encodeURIComponent(campi[k])).join("&");
    },

    /// Divide i risultati della ricerca kit fra i kit normali e i kit maschera (Meta con maschera): l'avvio
    /// massivo lavora solo i primi, perche' un kit maschera chiede la scelta dei membri.
    separaMaschere(records) {
        const normali = [];
        const maschere = [];
        for (const record of records || []) {
            (this.eMaschera(this.metaDi(record)) ? maschere : normali).push(record);
        }
        return { normali: normali, maschere: maschere };
    },

    /// Il testo con l'HTML a rischio sostituito.
    escape(testo) {
        return String(testo == null ? "" : testo).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    },

    /// L'HTML dei membri della finestra di avvio: per ogni asse maschera un titolo e una riga per membro, con la
    /// casella (disattiva se il membro non e' selezionabile), la sigla e il radio Pilota (uno per asse, disattivo
    /// se il membro non e' spuntato). I controlli portano data-azione, data-asse e data-guid: il gestore legge
    /// quelli con attr e decide dallo stato, non dal DOM. sigle = { canale(guid), area(guid) }.
    htmlMembri(stato, maschera, sigle) {
        const assi = [
            { asse: this.ASSE_CANALI, titolo: "Canali", sigla: sigle.canale, pilota: stato.pilotaCanale },
            { asse: this.ASSE_AREE, titolo: "Aree", sigla: sigle.area, pilota: stato.pilotaArea }
        ].filter(a => this.eAsseMaschera(maschera, a.asse));
        return assi.map(a => {
            const righe = (stato[a.asse] || []).map(m => {
                const attributi = ' data-asse="' + a.asse + '" data-guid="' + this.escape(m.guid) + '"';
                return '<div class="kitProxyMembro" style="display: flex; align-items: center; margin: 4px 0;">'
                    + '<input type="checkbox" data-azione="spunta"' + attributi + (m.spuntato ? " checked" : "") + (m.selezionabile ? "" : " disabled") + '>'
                    + '<span style="width: 90px; margin-left: 6px;' + (m.selezionabile ? "" : " color: #999;") + '">' + this.escape(a.sigla(m.guid)) + '</span>'
                    + '<input type="radio" name="kitProxyPilota_' + a.asse + '" data-azione="pilota"' + attributi
                    + (m.spuntato && m.guid === a.pilota ? " checked" : "") + (m.spuntato ? "" : " disabled") + '>'
                    + '<span style="margin-left: 4px;' + (m.spuntato ? "" : " color: #999;") + '">Pilota</span>'
                    + (m.selezionabile ? "" : '<span style="margin-left: 8px; color: #999; font-size: 11px;">non disponibile nelle liste caricate</span>')
                    + '</div>';
            }).join("");
            return '<div class="kitProxyAsse" style="margin-bottom: 10px;"><h3>' + a.titolo + '</h3>' + righe + '</div>';
        }).join("");
    }
};

module.exports = KitProxy;
