/* agenziaPluginVisual.js
   I20-1295: la scheda Visual della pagina Plugin Agenzia (SourceCustomPlugin.json del cliente).

   Mostra tutte le chiavi di AgenziaCustomPlugin (IstantaLib/FicoTypes.cs), una pagina per area, con
   un nome leggibile e una spiegazione, anche quelle che il file non ha. Niente JSON: per quello c'e'
   la scheda Source. Le chiavi semplici hanno il loro controllo; quelle complesse hanno uno schema
   (SCHEMI, piu' sotto) che dice com'e' fatta la struttura, e un solo disegnatore lo trasforma in form:
   elenchi di elementi che si aggiungono, tolgono e spostano, tabelle, condizioni scritte come campo,
   operatore e valore, dizionari, proprieta' libere. La chiave settings (le Impostazioni del Plugin,
   I20-1293) ha un editor suo.

   Come parametriConfronto.js legge il file statico che legge la scheda Source e salva con l'endpoint
   che esiste gia', CustomPlugin/salvaSourceJsonCode. Del file cambia solo le chiavi toccate, e dentro
   una struttura conserva i campi che lo schema non conosce. Istanta poi lo riscrive dal suo modello,
   coi default delle chiavi mancanti, come per un salvataggio dalla Source.

   Una chiave nuova del modello va aggiunta al CATALOGO, e se e' una struttura le serve uno schema: il
   test tests/istanta-web/agenziaPluginVisual confronta il catalogo con la classe e gli schemi con i
   file veri dei clienti. */

class AgenziaPluginVisual {

    /// opzioni.dopoSalvataggio(testo): chiamata a salvataggio riuscito, col file come Istanta l'ha
    /// riscritto. Serve a tenere allineata la scheda Source, che il file lo ha gia' letto.
    constructor(containerId, opzioni) {
        this.containerId = containerId;
        this.opzioni = opzioni || {};
        this.radice = null;        // l'intero SourceCustomPlugin.json come letto
        this.modifiche = {};       // chiave -> valore nuovo, solo per le chiavi toccate
        this.sezioni = [];         // le sezioni di settings in modifica
        this.impostazioniToccate = false;
        this.aperti = {};          // percorso di un elemento -> la sua scheda e' aperta
        this.sporco = false;
        this.collegata = false;
        this.paginaCorrente = AgenziaPluginVisual.AREE[0].id;  // l'area mostrata
        this.ultimiErrori = null;  // gli errori dell'ultimo Salva, finche' la pagina non si ridisegna
        this.ultimoEsito = null;
    }

    /* ================= utilita' ================= */

    static voceDelCatalogo(chiave) {
        return AgenziaPluginVisual.CATALOGO.find(function (v) { return v.chiave === chiave; }) || null;
    }

    /// Le chiavi del file che il catalogo, e quindi il modello di Istanta, non conosce. Il salvataggio
    /// di Istanta non le conserva.
    static chiaviSconosciute(radice) {
        if (radice == null || typeof radice !== "object") {
            return [];
        }
        return Object.keys(radice).filter(function (k) { return AgenziaPluginVisual.voceDelCatalogo(k) == null; });
    }

    static copia(valore) {
        return valore === undefined ? undefined : JSON.parse(JSON.stringify(valore));
    }

    static oggettoSemplice(v) {
        return v != null && typeof v === "object" && !Array.isArray(v);
    }

    /// Una lista di nomi dal testo, uno per riga: senza spazi ai bordi e senza righe vuote.
    static listaDaTesto(testo) {
        return String(testo == null ? "" : testo).split(/\r?\n/)
            .map(function (r) { return r.trim(); })
            .filter(function (r) { return r !== ""; });
    }

    static testoDaLista(lista) {
        return Array.isArray(lista) ? lista.map(function (v) { return v == null ? "" : String(v); }).join("\n") : "";
    }

    static esc(v) {
        return String(v === null || v === undefined ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /// Il valore in un percorso ([chiave, indice, campo, ...]); undefined se manca un pezzo.
    static leggi(radice, percorso) {
        var v = radice;
        for (var i = 0; i < percorso.length; i++) {
            if (v == null || typeof v !== "object") {
                return undefined;
            }
            v = v[percorso[i]];
        }
        return v;
    }

    /// Scrive il valore nel percorso, creando gli oggetti e gli elenchi che mancano lungo la strada.
    static scrivi(radice, percorso, valore) {
        var v = radice;
        for (var i = 0; i < percorso.length - 1; i++) {
            if (v[percorso[i]] == null || typeof v[percorso[i]] !== "object") {
                v[percorso[i]] = typeof percorso[i + 1] === "number" ? [] : {};
            }
            v = v[percorso[i]];
        }
        v[percorso[percorso.length - 1]] = valore;
    }

    /* ================= gli schemi ================= */

    /// Lo schema di un punto della configurazione, dal percorso: [chiave] e' lo schema della chiave,
    /// poi un indice scende nell'elemento di un elenco o di una tabella, un nome nel campo di un
    /// oggetto o nel valore di un dizionario. null se il percorso non porta a uno schema.
    static schemaDelPercorso(percorso) {
        var voce = AgenziaPluginVisual.voceDelCatalogo(percorso[0]);
        var s = voce != null ? voce.schema : null;
        for (var i = 1; i < percorso.length && s != null; i++) {
            var passo = percorso[i];
            if (s.t === "elenco") {
                s = s.di;
            } else if (s.t === "tabella") {
                s = { t: "oggetto", campi: s.colonne };
            } else if (s.t === "condizioni") {
                s = AgenziaPluginVisual.S.blocco;
            } else if (s.t === "tupla" || s.t === "listaTesti" || s.t === "spunte") {
                s = { t: "testo" };
            } else if (s.t === "oggetto") {
                var campo = s.campi.find(function (c) { return c.k === passo; });
                s = campo ? campo.s : null;
            } else if (s.t === "dizionario") {
                s = s.valore;
            } else if (s.t === "proprieta") {
                s = { t: "libero" };
            } else {
                s = null;
            }
        }
        return s;
    }

    /// Il valore vuoto di uno schema, per un elemento nuovo o un oggetto da impostare.
    static vuoto(s) {
        switch (s.t) {
            case "testo": return "";
            case "numero": return 0;
            case "sino": return s.predefinito === undefined ? false : s.predefinito;
            case "scelta": return s.predefinito !== undefined ? s.predefinito : s.opzioni[0].v;
            case "tupla": return s.nomi.map(function () { return ""; });
            case "oggetto":
                var o = {};
                s.campi.forEach(function (c) { o[c.k] = AgenziaPluginVisual.vuoto(c.s); });
                return o;
            case "dizionario": case "proprieta": return {};
            default: return [];   // listaTesti, spunte, elenco, tabella, condizioni
        }
    }

    /// Un elemento nuovo per l'elenco: il vuoto dello schema, poi quello che l'elenco aggiunge
    /// (per esempio il primo Id libero delle azioni sul box).
    static nuovoElemento(sElenco, elenco) {
        var di = sElenco.t === "tabella" ? { t: "oggetto", campi: sElenco.colonne } : sElenco.di;
        var e = AgenziaPluginVisual.vuoto(di);
        if (typeof sElenco.nuovo === "function") {
            e = sElenco.nuovo(e, elenco || []);
        }
        return e;
    }

    static nuovaRegola() {
        return { isBox: false, Campo: "", Operatore: 0, Value: "" };
    }

    /// Un gruppo di condizioni nuovo, con una condizione vuota. Id: il primo libero fra i fratelli;
    /// Deepness: il livello di annidamento.
    static nuovoBlocco(fratelli, livello) {
        var id = 1;
        (fratelli || []).forEach(function (b) { if (b != null && typeof b.Id === "number" && b.Id >= id) { id = b.Id + 1; } });
        return { Id: id, Deepness: livello, Regole: [AgenziaPluginVisual.nuovaRegola()], RegoleAnnidate: [] };
    }

    /// Se il valore ha la forma che lo schema prevede, a questo livello (i figli si controllano
    /// quando si disegnano). Assente o nullo va sempre bene: si mostra vuoto.
    static conforme(s, v) {
        if (v === undefined || v === null) {
            return true;
        }
        switch (s.t) {
            case "testo": return typeof v === "string";
            case "numero": return typeof v === "number";
            case "sino": return typeof v === "boolean";
            case "scelta": return typeof v === "string" || typeof v === "number" || typeof v === "boolean";
            case "listaTesti": return Array.isArray(v) && v.every(function (x) { return x == null || typeof x === "string"; });
            case "spunte": return Array.isArray(v) && v.every(function (x) { return typeof x === "string" || typeof x === "number"; });
            case "tupla": return Array.isArray(v) && v.length <= s.nomi.length && v.every(function (x) { return x == null || typeof x === "string"; });
            case "oggetto": case "dizionario": case "proprieta": return AgenziaPluginVisual.oggettoSemplice(v);
            case "elenco": case "tabella": case "condizioni": return Array.isArray(v);
            case "libero": return v === null || ["string", "number", "boolean"].indexOf(typeof v) >= 0;
            default: return false;
        }
    }

    /// I punti in cui il valore non ha la forma prevista, su tutta la struttura: [percorso, ...].
    static nonConformi(s, v, percorso, trovati) {
        trovati = trovati || [];
        if (s == null) {
            return trovati;
        }
        if (!AgenziaPluginVisual.conforme(s, v)) {
            trovati.push(percorso);
            return trovati;
        }
        if (v == null) {
            return trovati;
        }
        if (s.t === "oggetto") {
            s.campi.forEach(function (c) { AgenziaPluginVisual.nonConformi(c.s, v[c.k], percorso.concat([c.k]), trovati); });
        } else if (s.t === "elenco" || s.t === "tabella" || s.t === "condizioni") {
            var di = s.t === "elenco" ? s.di : (s.t === "tabella" ? { t: "oggetto", campi: s.colonne } : AgenziaPluginVisual.S.blocco);
            v.forEach(function (e, i) {
                if (!AgenziaPluginVisual.oggettoSemplice(e) && di.t === "oggetto") {
                    trovati.push(percorso.concat([i]));
                } else {
                    AgenziaPluginVisual.nonConformi(di, e, percorso.concat([i]), trovati);
                }
            });
        } else if (s.t === "dizionario") {
            Object.keys(v).forEach(function (k) { AgenziaPluginVisual.nonConformi(s.valore, v[k], percorso.concat([k]), trovati); });
        }
        return trovati;
    }

    /// I problemi di una struttura, con un nome leggibile del punto: [messaggio, ...].
    static validaStruttura(s, v, dove, errori) {
        if (s == null || v == null || !AgenziaPluginVisual.conforme(s, v)) {
            return errori;
        }
        if (s.t === "numero") {
            if (typeof v !== "number" || !isFinite(v)) {
                errori.push(dove + ": serve un numero.");
            }
        } else if (s.t === "oggetto") {
            s.campi.forEach(function (c) {
                if (c.obbligatorio && String(v[c.k] == null ? "" : v[c.k]).trim() === "") {
                    errori.push(dove + ": manca " + c.nome.toLowerCase() + ".");
                } else if (c.s.t === "numero" && v[c.k] === null) {
                    //Un numero svuotato: Istanta non lo accetterebbe.
                    errori.push(dove + ": manca " + c.nome.toLowerCase() + ".");
                }
                AgenziaPluginVisual.validaStruttura(c.s, v[c.k], dove, errori);
            });
        } else if (s.t === "elenco" || s.t === "tabella" || s.t === "condizioni") {
            v.forEach(function (e, i) {
                if (!AgenziaPluginVisual.oggettoSemplice(e)) {
                    return;
                }
                var di, qui;
                if (s.t === "elenco") {
                    di = s.di;
                    qui = dove + " › " + AgenziaPluginVisual.titoloElemento(s, e, i);
                } else if (s.t === "tabella") {
                    di = { t: "oggetto", campi: s.colonne };
                    qui = dove + " › " + (s.nomeRiga || "riga") + " " + (i + 1);
                } else {
                    di = AgenziaPluginVisual.S.blocco;
                    qui = dove + " › gruppo di condizioni " + (i + 1);
                }
                AgenziaPluginVisual.validaStruttura(di, e, qui, errori);
            });
        } else if (s.t === "dizionario") {
            Object.keys(v).forEach(function (k) { AgenziaPluginVisual.validaStruttura(s.valore, v[k], dove + " › " + k, errori); });
        }
        return errori;
    }

    static titoloElemento(sElenco, e, i) {
        var t = "";
        try {
            t = typeof sElenco.titolo === "function" ? sElenco.titolo(e || {}, i) : "";
        } catch (err) {
            t = "";
        }
        t = String(t == null ? "" : t).trim();
        return t !== "" ? t : (sElenco.nomeElemento || "Elemento") + " " + (i + 1);
    }

    /* ================= le Impostazioni del Plugin (settings) ================= */

    /// Le sezioni di settings da modificare, copiate: modificarle non tocca il file letto.
    static sezioniDaSettings(settings) {
        if (settings == null || typeof settings !== "object" || !Array.isArray(settings.sezioni)) {
            return [];
        }
        return settings.sezioni
            .filter(function (s) { return s != null && typeof s === "object"; })
            .map(function (s) {
                var sezione = AgenziaPluginVisual.copia(s);
                sezione.voci = Array.isArray(s.voci)
                    ? s.voci.filter(function (v) { return v != null && typeof v === "object"; }).map(AgenziaPluginVisual.copia)
                    : [];
                return sezione;
            });
    }

    /// La chiave settings da salvare: quella letta, con le sezioni sostituite. Senza sezioni e' nulla,
    /// come per un cliente che non ne dichiara: il Plugin mostra che le sincronizzazioni non sono attive.
    static settingsDaSezioni(settingsLetto, sezioni) {
        if (!sezioni || sezioni.length === 0) {
            return null;
        }
        var settings = AgenziaPluginVisual.oggettoSemplice(settingsLetto) ? AgenziaPluginVisual.copia(settingsLetto) : {};
        settings.sezioni = sezioni.map(function (s) {
            var sezione = AgenziaPluginVisual.copia(s);
            sezione.id = String(s.id == null ? "" : s.id).trim();
            sezione.voci = (s.voci || []).map(function (v) {
                var voce = AgenziaPluginVisual.copia(v);
                voce.id = String(v.id == null ? "" : v.id).trim();
                return voce;
            });
            return sezione;
        });
        return settings;
    }

    /// I problemi delle sezioni: gli errori fermano il salvataggio, gli avvisi no.
    static validaImpostazioni(sezioni) {
        var errori = [];
        var avvisi = [];
        var idSezioni = {};

        (sezioni || []).forEach(function (s, i) {
            var idSezione = String(s.id == null ? "" : s.id).trim();
            var nomeSezione = idSezione !== "" ? "«" + idSezione + "»" : "n. " + (i + 1);
            if (idSezione === "") {
                errori.push({ sezione: i, voce: null, messaggio: "La sezione n. " + (i + 1) + " non ha l'identificativo." });
            } else if (idSezioni[idSezione] !== undefined) {
                errori.push({ sezione: i, voce: null, messaggio: "La sezione «" + idSezione + "» c'e' gia' (sezione n. " + (idSezioni[idSezione] + 1) + ")." });
            } else {
                idSezioni[idSezione] = i;
            }

            var idVoci = {};
            (s.voci || []).forEach(function (v, j) {
                var idVoce = String(v.id == null ? "" : v.id).trim();
                if (idVoce === "") {
                    errori.push({ sezione: i, voce: j, messaggio: "La voce n. " + (j + 1) + " della sezione " + nomeSezione + " non ha l'identificativo." });
                    return;
                }
                if (idVoci[idVoce] !== undefined) {
                    errori.push({ sezione: i, voce: j, messaggio: "La voce «" + idVoce + "» c'e' gia' nella sezione " + nomeSezione + "." });
                    return;
                }
                idVoci[idVoce] = j;

                if (v.tipo === "opzioneExportCorreggo") {
                    //TASK-0dd7fb81: le opzioni dell'export Correggo della scheda Esporta del Plugin.
                    if (AgenziaPluginVisual.VOCI_OPZIONI_EXPORT_CORREGGO_PLUGIN.indexOf(idVoce) < 0) {
                        avvisi.push({ sezione: i, voce: j, messaggio: "Il Plugin non gestisce l'opzione dell'export Correggo «" + idVoce + "»: mostrera' la voce disattivata." });
                    }
                } else if (v.tipo !== "sincronizzazione") {
                    avvisi.push({ sezione: i, voce: j, messaggio: "Il Plugin non gestisce il tipo «" + (v.tipo == null ? "" : v.tipo) + "»: mostrera' la voce «" + idVoce + "» disattivata." });
                } else if (AgenziaPluginVisual.VOCI_SINCRONIZZAZIONE_PLUGIN.indexOf(idVoce) < 0) {
                    avvisi.push({ sezione: i, voce: j, messaggio: "Il Plugin non gestisce la sincronizzazione «" + idVoce + "»: mostrera' la voce disattivata." });
                }
            });
        });

        return { errori: errori, avvisi: avvisi };
    }

    static nuovaVoce() {
        return { id: "", tipo: "sincronizzazione", etichetta: "", valore: false, modificabile: true };
    }

    static nuovaSezione() {
        return { id: "", titolo: "", voci: [] };
    }

    /* ================= validazione e salvataggio, senza pagina ================= */

    /// I problemi delle chiavi toccate: [{ chiave, messaggio }]. Vuoto vuol dire che si puo' salvare.
    static valida(modifiche) {
        var errori = [];
        Object.keys(modifiche || {}).forEach(function (chiave) {
            var voce = AgenziaPluginVisual.voceDelCatalogo(chiave);
            var valore = modifiche[chiave];
            if (voce == null) {
                return;
            }
            if (voce.tipo === "numero") {
                if (typeof valore !== "number" || !isFinite(valore) || Math.floor(valore) !== valore
                    || valore < voce.minimo || valore > voce.massimo) {
                    errori.push({ chiave: chiave, messaggio: "Serve un numero intero da " + voce.minimo + " a " + voce.massimo + "." });
                }
            } else if (voce.tipo === "struttura") {
                AgenziaPluginVisual.validaStruttura(voce.schema, valore, voce.nome, []).forEach(function (m) {
                    errori.push({ chiave: chiave, messaggio: m });
                });
            }
        });
        return errori;
    }

    /// Il file da salvare: quello letto, con sostituite solo le chiavi toccate.
    static radiceDaSalvare(radice, modifiche) {
        var copia = radice != null && typeof radice === "object" ? AgenziaPluginVisual.copia(radice) : {};
        Object.keys(modifiche || {}).forEach(function (chiave) {
            var voce = AgenziaPluginVisual.voceDelCatalogo(chiave);
            var valore = modifiche[chiave];
            if (voce != null && voce.tipo === "testo") {
                valore = String(valore == null ? "" : valore).trim();
            }
            copia[chiave] = AgenziaPluginVisual.copia(valore);
        });
        return copia;
    }

    /* ================= le pagine ================= */

    /// L'area di una chiave: quella del catalogo, "altre" per le chiavi che Istanta non conosce.
    static areaDellaChiave(chiave) {
        var voce = AgenziaPluginVisual.voceDelCatalogo(chiave);
        return voce != null ? voce.area : "altre";
    }

    /// La prima area, nell'ordine delle schede, con un errore; null se non ce ne sono.
    static primaAreaConErrori(erroriChiavi) {
        var aree = (erroriChiavi || []).map(function (e) { return AgenziaPluginVisual.areaDellaChiave(e.chiave); });
        var ordine = AgenziaPluginVisual.AREE.map(function (a) { return a.id; }).concat(["altre"]);
        return ordine.find(function (a) { return aree.indexOf(a) >= 0; }) || null;
    }

    /// Le pagine della scheda Visual: le aree, piu' «Altre chiavi» solo quando il file ne ha.
    pagine() {
        var elenco = AgenziaPluginVisual.AREE.slice();
        if (AgenziaPluginVisual.chiaviSconosciute(this.radice).length > 0) {
            elenco.push({ id: "altre", titolo: "Altre chiavi" });
        }
        return elenco;
    }

    /// La pagina da mostrare: quella scelta, se c'e' ancora; altrimenti la prima.
    paginaDaMostrare() {
        var me = this;
        var pagine = me.pagine();
        return pagine.some(function (p) { return p.id === me.paginaCorrente; }) ? me.paginaCorrente : pagine[0].id;
    }

    /// Le aree con modifiche non salvate: { area: true }.
    areeConModifiche() {
        var aree = {};
        Object.keys(this.modifiche).forEach(function (k) { aree[AgenziaPluginVisual.areaDellaChiave(k)] = true; });
        if (this.impostazioniToccate) {
            aree.impostazioni = true;
        }
        return aree;
    }

    /* ================= le modifiche, senza pagina ================= */

    /// Il valore che la pagina mostra per una chiave: quello toccato, altrimenti quello del file.
    valoreCorrente(chiave) {
        if (Object.prototype.hasOwnProperty.call(this.modifiche, chiave)) {
            return this.modifiche[chiave];
        }
        return this.radice != null ? this.radice[chiave] : undefined;
    }

    /// Prima di modificare una chiave se ne fa una copia: il file letto non si tocca.
    tocca(chiave) {
        if (!Object.prototype.hasOwnProperty.call(this.modifiche, chiave)) {
            this.modifiche[chiave] = AgenziaPluginVisual.copia(this.radice != null ? this.radice[chiave] : undefined);
        }
    }

    /// Scrive un valore in un punto di una chiave ([chiave, ...]).
    imposta(percorso, valore) {
        this.tocca(percorso[0]);
        if (percorso.length === 1) {
            this.modifiche[percorso[0]] = valore;
        } else {
            AgenziaPluginVisual.scrivi(this.modifiche, percorso, valore);
        }
    }

    /// Il valore di un controllo di una struttura, convertito secondo lo schema del suo punto.
    /// grezzo: il testo del campo, lo stato della casella o l'indice dell'opzione scelta.
    static valoreDalControllo(s, grezzo, attuale) {
        switch (s.t) {
            case "numero":
                var t = String(grezzo == null ? "" : grezzo).trim();
                return t === "" ? null : Number(t);
            case "sino": return grezzo === true;
            case "scelta": return s.opzioni[parseInt(grezzo, 10)].v;
            case "listaTesti": return AgenziaPluginVisual.listaDaTesto(grezzo);
            default: return grezzo == null ? "" : String(grezzo);
        }
    }

    /// Le azioni sui pezzi di una struttura. percorso: quello dell'elenco (aggiungi) o dell'elemento.
    azione(nome, percorso) {
        var chiave = percorso[0];
        this.tocca(chiave);
        var radice = this.modifiche;
        var valore = AgenziaPluginVisual.leggi(radice, percorso);
        var s = AgenziaPluginVisual.schemaDelPercorso(percorso);

        if (nome === "imposta") {
            this.imposta(percorso, AgenziaPluginVisual.vuoto(s));
        } else if (nome === "aggiungi") {
            var elenco = Array.isArray(valore) ? valore : [];
            if (!Array.isArray(valore)) {
                this.imposta(percorso, elenco);
            }
            var nuovo = s.t === "condizioni"
                ? AgenziaPluginVisual.nuovoBlocco(elenco, percorso.filter(function (p) { return p === "RegoleAnnidate"; }).length)
                : AgenziaPluginVisual.nuovoElemento(s, elenco);
            elenco.push(nuovo);
            this.aperti[JSON.stringify(percorso.concat([elenco.length - 1]))] = true;
        } else if (nome === "aggiungiRegola") {
            var regole = Array.isArray(valore) ? valore : [];
            if (!Array.isArray(valore)) {
                this.imposta(percorso, regole);
            }
            regole.push(AgenziaPluginVisual.nuovaRegola());
        } else if (nome === "rimuovi" || nome === "su" || nome === "giu") {
            var genitore = AgenziaPluginVisual.leggi(radice, percorso.slice(0, -1));
            var i = percorso[percorso.length - 1];
            if (!Array.isArray(genitore)) {
                return;
            }
            if (nome === "rimuovi") {
                genitore.splice(i, 1);
            } else {
                var j = nome === "su" ? i - 1 : i + 1;
                if (j < 0 || j >= genitore.length) {
                    return;
                }
                var tmp = genitore[i];
                genitore[i] = genitore[j];
                genitore[j] = tmp;
            }
            //Le schede aperte di quell'elenco non corrispondono piu' agli indici: si richiudono.
            var prefisso = JSON.stringify(percorso.slice(0, -1)).slice(0, -1);
            var me = this;
            Object.keys(me.aperti).forEach(function (k) { if (k.indexOf(prefisso) === 0) { delete me.aperti[k]; } });
        } else if (nome === "aggiungiVoce") {
            //Dizionario o proprieta': una riga nuova con un nome libero.
            var diz = AgenziaPluginVisual.oggettoSemplice(valore) ? valore : {};
            if (!AgenziaPluginVisual.oggettoSemplice(valore)) {
                this.imposta(percorso, diz);
            }
            var n = 1;
            while (Object.prototype.hasOwnProperty.call(diz, "nuovo" + n)) { n++; }
            diz["nuovo" + n] = s.t === "dizionario" ? AgenziaPluginVisual.vuoto(s.valore) : "";
        } else if (nome === "rimuoviVoce") {
            var dizionario = AgenziaPluginVisual.leggi(radice, percorso.slice(0, -1));
            if (AgenziaPluginVisual.oggettoSemplice(dizionario)) {
                delete dizionario[percorso[percorso.length - 1]];
            }
        }
    }

    /// Rinomina una voce di un dizionario mantenendo l'ordine. Restituisce un messaggio se non si puo'.
    rinominaVoce(percorsoDiz, vecchio, nuovo) {
        nuovo = String(nuovo == null ? "" : nuovo).trim();
        if (nuovo === vecchio) {
            return null;
        }
        if (nuovo === "") {
            return "Il nome non puo' essere vuoto.";
        }
        this.tocca(percorsoDiz[0]);
        var diz = AgenziaPluginVisual.leggi(this.modifiche, percorsoDiz);
        if (!AgenziaPluginVisual.oggettoSemplice(diz)) {
            return "Formato non previsto.";
        }
        if (Object.prototype.hasOwnProperty.call(diz, nuovo)) {
            return "Il nome «" + nuovo + "» c'e' gia'.";
        }
        var rifatto = {};
        Object.keys(diz).forEach(function (k) { rifatto[k === vecchio ? nuovo : k] = diz[k]; });
        Object.keys(diz).forEach(function (k) { delete diz[k]; });
        Object.assign(diz, rifatto);
        return null;
    }

    /// Cambia il tipo di una proprieta' libera, convertendo il valore.
    cambiaTipoProprieta(percorso, tipo) {
        var attuale = AgenziaPluginVisual.leggi(this.modifiche, percorso);
        if (attuale === undefined) {
            attuale = AgenziaPluginVisual.leggi(this.radice, percorso);
        }
        var nuovo;
        if (tipo === "numero") {
            nuovo = Number(attuale);
            if (!isFinite(nuovo)) { nuovo = 0; }
        } else if (tipo === "sino") {
            nuovo = attuale === true || attuale === "true" || attuale === 1;
        } else {
            nuovo = attuale == null ? "" : String(attuale);
        }
        this.imposta(percorso, nuovo);
    }

    /* ================= il disegno, senza pagina ================= */

    /// L'HTML della scheda Visual, con la sola pagina corrente. erroriChiavi ed esitoImpostazioni
    /// vengono dall'ultimo Salva.
    html(erroriChiavi, esitoImpostazioni) {
        var me = this;
        var E = AgenziaPluginVisual.esc;
        var erroriPerChiave = {};
        (erroriChiavi || []).forEach(function (e) {
            (erroriPerChiave[e.chiave] = erroriPerChiave[e.chiave] || []).push(e.messaggio);
        });

        var h = '<p class="text-muted" style="font-size:.9rem; max-width:900px;">'
            + 'La configurazione del Plugin per questo cliente. Ogni modifica si salva nello stesso file della scheda Source; '
            + 'le chiavi che non tocchi restano come sono. Il file in JSON si vede dalla scheda Source.</p>';

        //Una pagina per area: le schede in cima, sotto solo l'area scelta.
        var pagine = me.pagine();
        var corrente = me.paginaDaMostrare();
        var conModifiche = me.areeConModifiche();
        var conErrori = {};
        (erroriChiavi || []).forEach(function (e) { conErrori[AgenziaPluginVisual.areaDellaChiave(e.chiave)] = true; });

        h += '<ul class="nav nav-tabs mb-3" role="tablist">';
        pagine.forEach(function (p) {
            var attiva = p.id === corrente;
            h += '<li class="nav-item" role="presentation">'
                + '<a href="#" role="tab" class="nav-link apvPagina' + (attiva ? ' active' : '') + '" data-area="' + p.id + '"' + (attiva ? ' aria-current="page"' : '') + '>'
                + E(p.titolo)
                + '<span class="apvSegnoModifica ms-1 text-warning" title="Modifiche non salvate" style="display:' + (conModifiche[p.id] ? 'inline' : 'none') + ';">●</span>'
                + (conErrori[p.id] ? '<span class="apvSegnoErrore ms-1 text-danger" title="Da correggere">●</span>' : '')
                + '</a></li>';
        });
        h += '</ul>';

        AgenziaPluginVisual.AREE.filter(function (a) { return a.id === corrente; }).forEach(function (area) {
            h += '<section class="card mb-4" id="apvArea_' + area.id + '" data-area="' + area.id + '">'
                + '<div class="card-header"><strong>' + E(area.titolo) + '</strong></div>'
                + '<div class="card-body">';
            AgenziaPluginVisual.CATALOGO.filter(function (v) { return v.area === area.id; }).forEach(function (voce) {
                h += me.htmlVoce(voce, erroriPerChiave[voce.chiave] || [], esitoImpostazioni);
            });
            h += '</div></section>';
        });

        if (corrente === "altre") {
            h += '<section class="card mb-4" id="apvArea_altre" data-area="altre">'
                + '<div class="card-header"><strong>Altre chiavi</strong></div><div class="card-body">'
                + '<div class="alert alert-warning py-2" role="alert">Queste chiavi sono nel file ma Istanta non le conosce: '
                + 'il salvataggio, da qui o dalla scheda Source, non le conserva. Il loro contenuto si vede dalla scheda Source.</div><ul class="mb-0">';
            AgenziaPluginVisual.chiaviSconosciute(me.radice).forEach(function (k) {
                h += '<li data-chiave="' + E(k) + '"><code>' + E(k) + '</code></li>';
            });
            h += '</ul></div></section>';
        }

        h += '<div class="py-3 bg-white border-top" style="position:sticky; bottom:0; text-align:right;">'
            + '<span id="apvStato" class="me-3">' + (me.sporco ? '<span class="text-warning">Modifiche non salvate</span>' : '') + '</span>'
            + '<button type="button" class="btn btn-primary" id="apvSalva">Salva</button></div>';

        return h;
    }

    htmlVoce(voce, errori, esitoImpostazioni) {
        var E = AgenziaPluginVisual.esc;
        var chiave = voce.chiave;
        var valore = this.valoreCorrente(chiave);
        var invalido = errori.length > 0 ? ' is-invalid' : '';
        var h = '<div class="mb-4 apvVoce" data-chiave="' + chiave + '" data-tipo="' + voce.tipo + '" style="max-width:1100px;">';
        var etichetta = '<label class="form-label mb-0 fw-semibold" for="apv_' + chiave + '">' + E(voce.nome) + '</label> '
            + '<code class="text-muted" style="font-size:.75rem;">' + chiave + '</code>';
        var spiegazione = '<div class="form-text mt-0 mb-1">' + E(voce.spiegazione) + '</div>';

        if (voce.tipo === "struttura" || voce.tipo === "impostazioni") {
            //Le chiavi complesse stanno in una sezione chiusa, col riassunto nel titolo: si apre per
            //modificarle. Resta aperta finche' non la si chiude; con un errore si apre da sola.
            var aperta = this.aperti["sezione:" + chiave] === true || errori.length > 0;
            h += '<details class="apvSezioneChiave border rounded px-2 py-1" data-sezione-chiave="' + chiave + '"' + (aperta ? ' open' : '') + '>'
                + '<summary style="cursor:pointer;"><span class="fw-semibold">' + E(voce.nome) + '</span> '
                + '<code class="text-muted" style="font-size:.75rem;">' + chiave + '</code> '
                + '<span class="text-muted apvRiassunto">(' + E(this.riassuntoChiave(voce)) + ')</span>'
                + '<span class="form-text d-block mt-0 mb-1">' + E(voce.spiegazione) + '</span></summary>'
                + '<div class="pt-2 pb-1">'
                + (voce.tipo === "struttura" ? this.htmlNodo(voce.schema, valore, [chiave]) : this.htmlImpostazioni(esitoImpostazioni))
                + '</div></details>';
        } else if (voce.tipo === "interruttore") {
            h += '<div class="form-check form-switch">'
                + '<input class="form-check-input apvInterruttore" type="checkbox" role="switch" id="apv_' + chiave + '"' + (valore === true ? ' checked' : '') + '>'
                + etichetta + '</div>' + spiegazione;
        } else {
            h += etichetta + spiegazione;
            if (voce.tipo === "testo") {
                h += '<input type="text" class="form-control form-control-sm apvTesto' + invalido + '" id="apv_' + chiave + '" value="' + E(valore) + '">';
            } else if (voce.tipo === "numero") {
                h += '<input type="number" step="1" min="' + voce.minimo + '" max="' + voce.massimo + '" style="max-width:140px;" class="form-control form-control-sm apvNumero' + invalido + '" id="apv_' + chiave + '" value="' + E(valore) + '">';
            } else if (voce.tipo === "scelta") {
                var trovata = voce.opzioni.some(function (o) { return o.valore === valore; });
                h += '<select class="form-select form-select-sm apvScelta" style="max-width:240px;" id="apv_' + chiave + '">';
                if (!trovata) {
                    h += '<option value="" selected>' + (valore === undefined || valore === null ? 'Non impostato' : 'Valore attuale: ' + E(valore)) + '</option>';
                }
                voce.opzioni.forEach(function (o) {
                    h += '<option value="' + E(o.valore) + '"' + (o.valore === valore ? ' selected' : '') + '>' + E(o.testo) + '</option>';
                });
                h += '</select>';
            } else if (voce.tipo === "lista") {
                var righe = Array.isArray(valore) ? valore.length : 0;
                h += '<textarea class="form-control form-control-sm apvLista" id="apv_' + chiave + '" rows="' + Math.min(10, Math.max(2, righe + 1)) + '" placeholder="Uno per riga">'
                    + E(AgenziaPluginVisual.testoDaLista(valore)) + '</textarea>';
            }
        }

        h += '<div class="invalid-feedback apvErrore" style="display:' + (errori.length > 0 ? 'block' : 'none') + ';">'
            + errori.map(E).join('<br>') + '</div>';
        return h + '</div>';
    }

    /// Il riassunto di una chiave complessa per il titolo della sua sezione.
    riassuntoChiave(voce) {
        if (voce.tipo === "impostazioni") {
            if (this.impostazioniToccate) {
                return "modificato";
            }
            var n = this.sezioni.length;
            return n === 0 ? "nessuna sezione" : (n === 1 ? "1 sezione" : n + " sezioni");
        }
        if (Object.prototype.hasOwnProperty.call(this.modifiche, voce.chiave)) {
            return "modificato";
        }
        var v = this.valoreCorrente(voce.chiave);
        if (v === undefined || v === null) {
            return "non impostato";
        }
        if (!AgenziaPluginVisual.conforme(voce.schema, v)) {
            return "formato non previsto";
        }
        if (Array.isArray(v)) {
            return v.length === 0 ? "vuoto" : (v.length === 1 ? "1 elemento" : v.length + " elementi");
        }
        if (voce.schema.t === "dizionario" || voce.schema.t === "proprieta") {
            var k = Object.keys(v).length;
            return k === 0 ? "vuoto" : (k === 1 ? "1 riga" : k + " righe");
        }
        return "impostato";
    }

    static attributoPercorso(percorso) {
        return ' data-p="' + AgenziaPluginVisual.esc(JSON.stringify(percorso)) + '"';
    }

    static pulsante(azione, percorso, testo, stile, titolo) {
        return '<button type="button" class="btn btn-' + (stile || 'outline-secondary') + ' btn-sm apvAzione" data-azione="' + azione + '"'
            + AgenziaPluginVisual.attributoPercorso(percorso) + (titolo ? ' title="' + AgenziaPluginVisual.esc(titolo) + '"' : '') + '>' + testo + '</button>';
    }

    static nonPrevisto() {
        return '<div class="text-muted fst-italic small apvNonPrevisto">Formato non previsto: si modifica dalla scheda Source.</div>';
    }

    /// Il controllo semplice di un punto (testo, numero, sì/no, scelta, elenco di valori, spunte).
    htmlControllo(s, v, percorso) {
        var E = AgenziaPluginVisual.esc;
        var P = AgenziaPluginVisual.attributoPercorso(percorso);
        switch (s.t) {
            case "testo":
                return '<input type="text" class="form-control form-control-sm apvCampo"' + P + ' value="' + E(v) + '"' + (s.segnaposto ? ' placeholder="' + E(s.segnaposto) + '"' : '') + '>';
            case "numero":
                return '<input type="number" step="any" class="form-control form-control-sm apvCampo" style="max-width:140px;"' + P + ' value="' + E(v) + '">';
            case "sino":
                return '<input type="checkbox" class="form-check-input apvCampo"' + P + ((v == null ? s.predefinito === true : v === true) ? ' checked' : '') + '>';
            case "scelta":
                var attuale = v == null && s.predefinito !== undefined ? s.predefinito : v;
                var indice = s.opzioni.findIndex(function (o) { return o.v === attuale; });
                var h = '<select class="form-select form-select-sm apvCampo"' + P + '>';
                if (indice < 0) {
                    h += '<option value="" selected disabled>' + (attuale == null ? 'Non impostato' : 'Valore attuale: ' + E(attuale)) + '</option>';
                }
                s.opzioni.forEach(function (o, i) {
                    h += '<option value="' + i + '"' + (i === indice ? ' selected' : '') + '>' + E(o.testo) + '</option>';
                });
                return h + '</select>';
            case "listaTesti":
                var n = Array.isArray(v) ? v.length : 0;
                return '<textarea class="form-control form-control-sm apvCampo"' + P + ' rows="' + Math.min(8, Math.max(2, n + 1)) + '" placeholder="Uno per riga">'
                    + E(AgenziaPluginVisual.testoDaLista(v)) + '</textarea>';
            case "spunte":
                var scelti = Array.isArray(v) ? v : [];
                return s.opzioni.map(function (o, i) {
                    return '<label class="form-check form-check-inline mb-0"><input type="checkbox" class="form-check-input apvSpunta" data-i="' + i + '"' + P
                        + (scelti.indexOf(o.v) >= 0 ? ' checked' : '') + '> ' + E(o.testo) + '</label>';
                }).join('');
            case "tupla":
                var valori = Array.isArray(v) ? v : [];
                return s.nomi.map(function (nome, i) {
                    return '<div class="mb-1"><span class="small text-muted">' + E(nome) + '</span>'
                        + '<input type="text" class="form-control form-control-sm apvCampo"' + AgenziaPluginVisual.attributoPercorso(percorso.concat([i])) + ' value="' + E(valori[i]) + '"></div>';
                }).join('');
            default:
                return AgenziaPluginVisual.nonPrevisto();
        }
    }

    /// Un punto di una struttura, qualunque sia il suo schema.
    htmlNodo(s, v, percorso) {
        if (!AgenziaPluginVisual.conforme(s, v)) {
            return AgenziaPluginVisual.nonPrevisto();
        }
        switch (s.t) {
            case "oggetto": return this.htmlOggetto(s, v, percorso);
            case "elenco": return this.htmlElenco(s, v, percorso);
            case "tabella": return this.htmlTabella(s, v, percorso);
            case "condizioni": return this.htmlCondizioni(v, percorso);
            case "dizionario": return this.htmlDizionario(s, v, percorso);
            case "proprieta": return this.htmlProprieta(v, percorso);
            default: return this.htmlControllo(s, v, percorso);
        }
    }

    htmlOggetto(s, v, percorso) {
        var me = this;
        var E = AgenziaPluginVisual.esc;
        if (v == null) {
            return '<div class="text-muted small mb-1">Non impostato.</div>' + AgenziaPluginVisual.pulsante("imposta", percorso, "Imposta", "outline-primary");
        }
        var h = '<div class="row g-2">';
        s.campi.forEach(function (c) {
            var largo = ["elenco", "tabella", "condizioni", "dizionario", "proprieta", "listaTesti", "tupla"].indexOf(c.s.t) >= 0 || c.largo;
            var sino = c.s.t === "sino";
            h += '<div class="' + (largo ? 'col-12' : (sino ? 'col-md-6' : 'col-md-6')) + '">';
            if (sino) {
                h += '<div class="form-check">' + me.htmlControllo(c.s, v[c.k], percorso.concat([c.k]))
                    + ' <label class="form-check-label small">' + E(c.nome) + '</label></div>';
            } else {
                h += '<label class="form-label mb-0 small fw-semibold">' + E(c.nome) + '</label>'
                    + me.htmlNodo(c.s, v[c.k], percorso.concat([c.k]));
            }
            if (c.aiuto) {
                h += '<div class="form-text mt-0">' + E(c.aiuto) + '</div>';
            }
            h += '</div>';
        });
        return h + '</div>';
    }

    htmlElenco(s, v, percorso) {
        var me = this;
        var E = AgenziaPluginVisual.esc;
        var elenco = Array.isArray(v) ? v : [];
        var h = '';
        if (elenco.length === 0) {
            h += '<div class="text-muted small mb-1">Nessun elemento.</div>';
        }
        elenco.forEach(function (e, i) {
            var p = percorso.concat([i]);
            var chiaveAperta = JSON.stringify(p);
            var conforme = AgenziaPluginVisual.conforme(s.di, e) && e != null;
            h += '<details class="apvElemento border rounded mb-2"' + AgenziaPluginVisual.attributoPercorso(p) + (me.aperti[chiaveAperta] ? ' open' : '') + '>'
                + '<summary class="px-2 py-1 d-flex align-items-center" style="cursor:pointer;">'
                + '<span class="me-auto">' + E(conforme ? AgenziaPluginVisual.titoloElemento(s, e, i) : (s.nomeElemento || "Elemento") + " " + (i + 1)) + '</span>'
                + '<span class="btn-group">'
                + AgenziaPluginVisual.pulsante("su", p, "↑", "outline-secondary", "Sposta su")
                + AgenziaPluginVisual.pulsante("giu", p, "↓", "outline-secondary", "Sposta giù")
                + AgenziaPluginVisual.pulsante("rimuovi", p, "Rimuovi", "outline-danger")
                + '</span></summary><div class="px-2 pb-2 pt-1 border-top">'
                + (conforme ? me.htmlNodo(s.di, e, p) : AgenziaPluginVisual.nonPrevisto())
                + '</div></details>';
        });
        return h + AgenziaPluginVisual.pulsante("aggiungi", percorso, "+ Aggiungi " + (s.nomeElemento || "elemento").toLowerCase(), "outline-primary");
    }

    htmlTabella(s, v, percorso) {
        var me = this;
        var E = AgenziaPluginVisual.esc;
        var righe = Array.isArray(v) ? v : [];
        var h = '<table class="table table-sm align-middle mb-1"><thead><tr>';
        s.colonne.forEach(function (c) { h += '<th scope="col" class="small">' + E(c.nome) + '</th>'; });
        h += '<th scope="col" style="width:150px;"></th></tr></thead><tbody>';
        if (righe.length === 0) {
            h += '<tr><td colspan="' + (s.colonne.length + 1) + '" class="text-muted small">Nessuna riga.</td></tr>';
        }
        righe.forEach(function (r, i) {
            var p = percorso.concat([i]);
            h += '<tr' + AgenziaPluginVisual.attributoPercorso(p) + '>';
            if (!AgenziaPluginVisual.oggettoSemplice(r)) {
                h += '<td colspan="' + s.colonne.length + '">' + AgenziaPluginVisual.nonPrevisto() + '</td>';
            } else {
                s.colonne.forEach(function (c) {
                    h += '<td' + (c.s.t === "sino" ? ' class="text-center"' : '') + '>'
                        + (AgenziaPluginVisual.conforme(c.s, r[c.k]) ? me.htmlControllo(c.s, r[c.k], p.concat([c.k])) : AgenziaPluginVisual.nonPrevisto()) + '</td>';
                });
            }
            h += '<td style="text-align:right;"><span class="btn-group">'
                + AgenziaPluginVisual.pulsante("su", p, "↑", "outline-secondary", "Sposta su")
                + AgenziaPluginVisual.pulsante("giu", p, "↓", "outline-secondary", "Sposta giù")
                + AgenziaPluginVisual.pulsante("rimuovi", p, "Rimuovi", "outline-danger")
                + '</span></td></tr>';
        });
        h += '</tbody></table>';
        return h + AgenziaPluginVisual.pulsante("aggiungi", percorso, "+ Aggiungi riga", "outline-primary");
    }

    /// Le condizioni: "tutte devono essere vere", come le valuta il Plugin (pluginMiddleware.valutaBlocchiRegole).
    htmlCondizioni(v, percorso) {
        var blocchi = Array.isArray(v) ? v : [];
        var h = '<div class="apvCondizioni border-start border-3 ps-2">';
        if (blocchi.length === 0) {
            h += '<div class="text-muted small mb-1">Nessuna condizione: vale sempre.</div>';
        } else {
            h += '<div class="small text-muted mb-1">Tutte queste condizioni devono essere vere.</div>';
        }
        h += this.htmlBlocchi(blocchi, percorso);
        return h + AgenziaPluginVisual.pulsante("aggiungi", percorso, "+ Condizione", "outline-primary") + '</div>';
    }

    htmlBlocchi(blocchi, percorso) {
        var me = this;
        var E = AgenziaPluginVisual.esc;
        var h = '';
        blocchi.forEach(function (b, i) {
            var p = percorso.concat([i]);
            if (!AgenziaPluginVisual.oggettoSemplice(b) || !AgenziaPluginVisual.conforme({ t: "tabella" }, b.Regole) || !AgenziaPluginVisual.conforme({ t: "condizioni" }, b.RegoleAnnidate)) {
                h += AgenziaPluginVisual.nonPrevisto();
                return;
            }
            var annidato = percorso.indexOf("RegoleAnnidate") >= 0;
            h += '<div class="apvGruppo mb-1' + (annidato ? ' ms-4 border-start ps-2' : '') + '"' + AgenziaPluginVisual.attributoPercorso(p) + '>';
            (b.Regole || []).forEach(function (r, j) {
                var pr = p.concat(["Regole", j]);
                if (!AgenziaPluginVisual.oggettoSemplice(r)) {
                    h += AgenziaPluginVisual.nonPrevisto();
                    return;
                }
                var senzaValore = r.Operatore === 6 || r.Operatore === 7;
                h += '<div class="d-flex align-items-center gap-1 mb-1 apvRegola">'
                    + '<div style="flex:2;">' + me.htmlControllo({ t: "testo", segnaposto: "campo" }, r.Campo, pr.concat(["Campo"])) + '</div>'
                    + '<div style="flex:1.4;">' + me.htmlControllo(AgenziaPluginVisual.S.operatore, r.Operatore, pr.concat(["Operatore"])) + '</div>'
                    + '<div style="flex:2;">' + (senzaValore ? '' : me.htmlControllo({ t: "testo", segnaposto: (r.Operatore === 4 || r.Operatore === 5) ? "valori separati da ||" : "valore" }, r.Value, pr.concat(["Value"]))) + '</div>'
                    + '<label class="form-check mb-0 small text-nowrap" title="La condizione guarda il box invece del record">'
                    + me.htmlControllo({ t: "sino" }, r.isBox, pr.concat(["isBox"])) + ' sul box</label>'
                    + AgenziaPluginVisual.pulsante("rimuovi", pr, "×", "outline-danger", "Togli la condizione")
                    + '</div>';
            });
            if ((b.RegoleAnnidate || []).length > 0) {
                h += me.htmlBlocchi(b.RegoleAnnidate, p.concat(["RegoleAnnidate"]));
            }
            h += '<div class="mb-1">'
                + AgenziaPluginVisual.pulsante("aggiungiRegola", p.concat(["Regole"]), "+ Condizione qui", "link")
                + AgenziaPluginVisual.pulsante("aggiungi", p.concat(["RegoleAnnidate"]), "+ Gruppo annidato", "link")
                + (blocchi.length > 1 || annidato || (b.Regole || []).length === 0 ? AgenziaPluginVisual.pulsante("rimuovi", p, "Togli il gruppo", "link") : '')
                + '</div></div>';
        });
        return h;
    }

    htmlDizionario(s, v, percorso) {
        var me = this;
        var E = AgenziaPluginVisual.esc;
        var diz = AgenziaPluginVisual.oggettoSemplice(v) ? v : {};
        var chiavi = Object.keys(diz);
        var h = '<table class="table table-sm align-middle mb-1"><thead><tr><th scope="col" class="small">' + E(s.titoloChiave || "Nome") + '</th>'
            + '<th scope="col" class="small">' + E(s.titoloValore || "Valore") + '</th><th scope="col" style="width:100px;"></th></tr></thead><tbody>';
        if (chiavi.length === 0) {
            h += '<tr><td colspan="3" class="text-muted small">Nessuna riga.</td></tr>';
        }
        chiavi.forEach(function (k) {
            var p = percorso.concat([k]);
            h += '<tr><td style="width:35%;"><input type="text" class="form-control form-control-sm apvNomeVoce"' + AgenziaPluginVisual.attributoPercorso(percorso)
                + ' data-k="' + E(k) + '" value="' + E(k) + '"></td>'
                + '<td>' + (AgenziaPluginVisual.conforme(s.valore, diz[k]) ? me.htmlControllo(s.valore, diz[k], p) : AgenziaPluginVisual.nonPrevisto()) + '</td>'
                + '<td style="text-align:right;">' + AgenziaPluginVisual.pulsante("rimuoviVoce", p, "Rimuovi", "outline-danger") + '</td></tr>';
        });
        h += '</tbody></table>';
        return h + AgenziaPluginVisual.pulsante("aggiungiVoce", percorso, "+ Aggiungi riga", "outline-primary");
    }

    /// Proprieta' libere (le macro dell'impaginazione): nome, tipo e valore. Un valore composto non si
    /// modifica da qui.
    htmlProprieta(v, percorso) {
        var me = this;
        var E = AgenziaPluginVisual.esc;
        var diz = AgenziaPluginVisual.oggettoSemplice(v) ? v : {};
        var chiavi = Object.keys(diz);
        var h = '<table class="table table-sm align-middle mb-1"><thead><tr><th scope="col" class="small">Nome</th><th scope="col" class="small" style="width:130px;">Tipo</th>'
            + '<th scope="col" class="small">Valore</th><th scope="col" style="width:100px;"></th></tr></thead><tbody>';
        if (chiavi.length === 0) {
            h += '<tr><td colspan="4" class="text-muted small">Nessuna proprietà.</td></tr>';
        }
        chiavi.forEach(function (k) {
            var p = percorso.concat([k]);
            var x = diz[k];
            var tipo = typeof x === "number" ? "numero" : (typeof x === "boolean" ? "sino" : (x == null || typeof x === "string" ? "testo" : null));
            h += '<tr><td style="width:30%;"><input type="text" class="form-control form-control-sm apvNomeVoce"' + AgenziaPluginVisual.attributoPercorso(percorso)
                + ' data-k="' + E(k) + '" value="' + E(k) + '"></td>';
            if (tipo == null) {
                h += '<td></td><td>' + AgenziaPluginVisual.nonPrevisto() + '</td>';
            } else {
                h += '<td><select class="form-select form-select-sm apvTipoProprieta"' + AgenziaPluginVisual.attributoPercorso(p) + '>'
                    + [["testo", "Testo"], ["numero", "Numero"], ["sino", "Sì/no"]].map(function (o) {
                        return '<option value="' + o[0] + '"' + (o[0] === tipo ? ' selected' : '') + '>' + o[1] + '</option>';
                    }).join('') + '</select></td><td>' + me.htmlControllo({ t: tipo }, x, p) + '</td>';
            }
            h += '<td style="text-align:right;">' + AgenziaPluginVisual.pulsante("rimuoviVoce", p, "Rimuovi", "outline-danger") + '</td></tr>';
        });
        h += '</tbody></table>';
        return h + AgenziaPluginVisual.pulsante("aggiungiVoce", percorso, "+ Aggiungi proprietà", "outline-primary");
    }

    /// esito: gli errori dell'ultimo Salva. Gli errori si mostrano solo dopo un Salva (una voce appena
    /// aggiunta non ha ancora l'identificativo); gli avvisi sempre.
    htmlImpostazioni(esito) {
        var E = AgenziaPluginVisual.esc;
        var problemi = {
            errori: esito ? esito.errori : [],
            avvisi: AgenziaPluginVisual.validaImpostazioni(this.sezioni).avvisi
        };
        function messaggi(elenco, i, j) {
            return elenco.filter(function (p) { return p.sezione === i && p.voce === j; }).map(function (p) { return p.messaggio; });
        }

        var h = '<datalist id="apvVociPlugin">';
        AgenziaPluginVisual.VOCI_SINCRONIZZAZIONE_PLUGIN.concat(AgenziaPluginVisual.VOCI_OPZIONI_EXPORT_CORREGGO_PLUGIN)
            .forEach(function (v) { h += '<option value="' + v + '">'; });
        h += '</datalist><datalist id="apvTipiVoce"><option value="sincronizzazione"><option value="opzioneExportCorreggo"></datalist>';

        if (this.sezioni.length === 0) {
            h += '<div class="alert alert-secondary py-2 apvSenzaImpostazioni" role="alert">Nessuna impostazione: il Plugin mostra che le '
                + 'sincronizzazioni dei file di SingularData non sono attive e che ogni postazione salva i suoi file solo nella propria cartella.</div>';
        }

        this.sezioni.forEach(function (s, i) {
            var erroriSezione = messaggi(problemi.errori, i, null);
            h += '<div class="border rounded p-2 mb-3 apvSezione" data-sezione="' + i + '">'
                + '<div class="row g-2 align-items-end mb-2">'
                + '<div class="col-md-3"><label class="form-label mb-0 small">Identificativo</label>'
                + '<input type="text" class="form-control form-control-sm apvSezioneCampo' + (erroriSezione.length ? ' is-invalid' : '') + '" data-campo="id" value="' + E(s.id) + '"></div>'
                + '<div class="col-md-3"><label class="form-label mb-0 small">Titolo</label>'
                + '<input type="text" class="form-control form-control-sm apvSezioneCampo" data-campo="titolo" value="' + E(s.titolo) + '"></div>'
                + '<div class="col-md-4"><label class="form-label mb-0 small">Descrizione</label>'
                + '<input type="text" class="form-control form-control-sm apvSezioneCampo" data-campo="descrizione" value="' + E(s.descrizione) + '"></div>'
                + '<div class="col-md-2" style="text-align:right;"><button type="button" class="btn btn-outline-danger btn-sm apvSezioneRimuovi">Rimuovi sezione</button></div>'
                + '</div>';
            if (erroriSezione.length) {
                h += '<div class="text-danger small mb-2">' + erroriSezione.map(E).join('<br>') + '</div>';
            }

            h += '<table class="table table-sm align-middle mb-1"><thead><tr>'
                + '<th scope="col">Identificativo</th><th scope="col">Tipo</th><th scope="col">Etichetta</th><th scope="col">Descrizione</th>'
                + '<th scope="col" class="text-center">Acceso</th><th scope="col" class="text-center">Modificabile dal Plugin</th><th scope="col"></th>'
                + '</tr></thead><tbody>';
            if (s.voci.length === 0) {
                h += '<tr><td colspan="7" class="text-muted">Nessuna voce.</td></tr>';
            }
            s.voci.forEach(function (v, j) {
                var erroriVoce = messaggi(problemi.errori, i, j);
                var avvisiVoce = messaggi(problemi.avvisi, i, j);
                var booleano = v.valore === undefined || v.valore === null || typeof v.valore === "boolean";
                //I20-1316: la sigla del simbolo di censura e' un testo, da scrivere qui.
                var testo = v.tipo === "opzioneExportCorreggo" && AgenziaPluginVisual.VOCI_TESTO_EXPORT_CORREGGO_PLUGIN.indexOf(v.id) >= 0;
                //TASK-2a519749: la propagazione dei kit maschera non e' una sigla: il suo campo dice i valori ammessi.
                var propagazione = v.id === "propagazioneKitProxy";
                h += '<tr class="apvVoceImpostazione" data-voce="' + j + '">'
                    + '<td><input type="text" list="apvVociPlugin" class="form-control form-control-sm apvVoceCampo' + (erroriVoce.length ? ' is-invalid' : '') + '" data-campo="id" value="' + E(v.id) + '"></td>'
                    + '<td><input type="text" list="apvTipiVoce" class="form-control form-control-sm apvVoceCampo" data-campo="tipo" value="' + E(v.tipo) + '"></td>'
                    + '<td><input type="text" class="form-control form-control-sm apvVoceCampo" data-campo="etichetta" value="' + E(v.etichetta) + '"></td>'
                    + '<td><input type="text" class="form-control form-control-sm apvVoceCampo" data-campo="descrizione" value="' + E(v.descrizione) + '"></td>'
                    + '<td class="text-center">' + (testo
                        ? (propagazione
                            ? '<input type="text" class="form-control form-control-sm apvVoceCampo" data-campo="valore" placeholder="chiedi, pilota o tutti" title="A chi va l\'export Correggo di un kit maschera: chiedi (il Plugin lo chiede), pilota o tutti" value="' + E(typeof v.valore === "string" ? v.valore : "") + '">'
                            : '<input type="text" class="form-control form-control-sm apvVoceCampo" data-campo="valore" placeholder="Sigla del logo" title="La sigla del logo dell\'archivio Loghi e bolli che copre le pagine nascoste" value="' + E(typeof v.valore === "string" ? v.valore : "") + '">')
                        : booleano
                        ? '<input type="checkbox" class="form-check-input apvVoceSpunta" data-campo="valore"' + (v.valore === true ? ' checked' : '') + '>'
                        : '<span class="small text-muted" title="Valore non acceso/spento: si cambia dalla scheda Source">' + E(String(v.valore)) + '</span>')
                    + '</td>'
                    + '<td class="text-center"><input type="checkbox" class="form-check-input apvVoceSpunta" data-campo="modificabile"' + (v.modificabile === true ? ' checked' : '') + '></td>'
                    + '<td style="text-align:right;"><button type="button" class="btn btn-outline-danger btn-sm apvVoceRimuovi">Rimuovi</button></td>'
                    + '</tr>';
                if (erroriVoce.length || avvisiVoce.length) {
                    h += '<tr><td colspan="7" class="pt-0 border-0">'
                        + (erroriVoce.length ? '<div class="text-danger small">' + erroriVoce.map(E).join('<br>') + '</div>' : '')
                        + (avvisiVoce.length ? '<div class="text-warning small apvAvviso">' + avvisiVoce.map(E).join('<br>') + '</div>' : '')
                        + '</td></tr>';
                }
            });
            h += '</tbody></table><button type="button" class="btn btn-outline-primary btn-sm apvVoceAggiungi">+ Aggiungi voce</button></div>';
        });

        h += '<button type="button" class="btn btn-outline-primary btn-sm" id="apvSezioneAggiungi">+ Aggiungi sezione</button>';
        return h;
    }

    /* ================= la pagina ================= */

    carica(alTermine) {
        var me = this;
        var contenitore = $("#" + me.containerId);
        contenitore.html('<div class="text-muted py-4">Caricamento…</div>');
        me.collega();

        var rnd = Math.floor(Math.random() * 999999);
        var url = '/' + getWebAppRootFolder() + 'external_source' + exPathCustom + '/SourceCustomPlugin.json?v1.' + rnd;

        $.getJSON(url)
            .done(function (dati) {
                me.ricomincia(dati || {});
                me.disegna();
                if (typeof alTermine === "function") {
                    alTermine(JSON.stringify(me.radice));
                }
            })
            .fail(function () {
                me.ricomincia({});
                me.disegna();
                $("#apvStato").html('<span class="text-danger">Il file SourceCustomPlugin.json di questo cliente non si e\' potuto leggere.</span>');
            });
    }

    /// Riparte dal file letto, senza modifiche in corso.
    ricomincia(radice) {
        this.radice = radice;
        this.modifiche = {};
        this.sezioni = AgenziaPluginVisual.sezioniDaSettings(radice.settings);
        this.impostazioniToccate = false;
        this.sporco = false;
    }

    /// Ridisegna la pagina corrente. Gli errori passati restano finche' si cambia solo pagina (le
    /// schede li segnano); un altro ridisegno, per esempio aggiungendo una riga, li toglie.
    disegna(erroriChiavi, esitoImpostazioni) {
        this.ultimiErrori = erroriChiavi || null;
        this.ultimoEsito = esitoImpostazioni || null;
        var finestra = typeof window !== "undefined" ? window : null;
        var scorrimento = finestra ? finestra.scrollY : 0;
        $("#" + this.containerId).html(this.html(erroriChiavi, esitoImpostazioni));
        //Ridisegnando dopo un'aggiunta o uno spostamento la pagina resta dov'era.
        if (finestra && finestra.scrollTo) {
            finestra.scrollTo(0, scorrimento);
        }
    }

    /// Dopo un Salva non riuscito: si apre la prima area con errori.
    mostraErrori(esito) {
        var area = AgenziaPluginVisual.primaAreaConErrori(esito.errori);
        if (area != null) {
            this.paginaCorrente = area;
        }
    }

    segnaSporco(elemento) {
        this.sporco = true;
        if (elemento) {
            $(elemento).closest(".apvSezioneChiave").find("> summary .apvRiassunto").text("(modificato)");
        }
        $("#apvStato").html('<span class="text-warning">Modifiche non salvate</span>');
        //Si modifica sempre la pagina che si vede: il segno va sulla sua scheda.
        $("#" + this.containerId).find('.apvPagina[data-area="' + this.paginaDaMostrare() + '"] .apvSegnoModifica').css("display", "inline");
    }

    /// I gestori, una volta sola, sul contenitore: il contenuto si ridisegna, il contenitore resta.
    collega() {
        if (this.collegata) {
            return;
        }
        this.collegata = true;
        var me = this;
        var c = $("#" + me.containerId);
        function chiaveDi(el) { return $(el).closest(".apvVoce").attr("data-chiave"); }
        function indice(el, attributo) { return parseInt($(el).closest("[" + attributo + "]").attr(attributo), 10); }
        function percorsoDi(el) { return JSON.parse($(el).attr("data-p")); }

        /* ---- chiavi semplici ---- */
        c.on("change", ".apvInterruttore", function () {
            me.modifiche[chiaveDi(this)] = $(this).prop("checked");
            me.segnaSporco();
        });
        c.on("input", ".apvTesto", function () {
            me.modifiche[chiaveDi(this)] = $(this).val();
            me.segnaSporco();
        });
        c.on("input", ".apvNumero", function () {
            var t = String($(this).val()).trim();
            me.modifiche[chiaveDi(this)] = t === "" ? null : Number(t);
            me.segnaSporco();
        });
        c.on("change", ".apvScelta", function () {
            var chiave = chiaveDi(this);
            var voce = AgenziaPluginVisual.voceDelCatalogo(chiave);
            var scelto = $(this).val();
            var opzione = voce.opzioni.find(function (o) { return String(o.valore) === scelto; });
            if (opzione) {
                me.modifiche[chiave] = opzione.valore;
            } else {
                delete me.modifiche[chiave];
            }
            me.segnaSporco();
        });
        c.on("input", ".apvLista", function () {
            me.modifiche[chiaveDi(this)] = AgenziaPluginVisual.listaDaTesto($(this).val());
            me.segnaSporco();
        });

        /* ---- strutture ---- */
        c.on("input change", ".apvCampo", function (e) {
            var el = $(this);
            var percorso = percorsoDi(this);
            var s = AgenziaPluginVisual.schemaDelPercorso(percorso);
            if (s == null) {
                return;
            }
            var casella = el.is(":checkbox");
            var tendina = el.is("select");
            //Caselle e tendine si scrivono al change, i campi di testo mentre si scrive.
            if ((casella || tendina) !== (e.type === "change")) {
                return;
            }
            //Una proprieta' libera ha lo schema "libero": il tipo lo dice il controllo.
            if (s.t === "libero") {
                s = { t: casella ? "sino" : (el.attr("type") === "number" ? "numero" : "testo") };
            }
            var grezzo = casella ? el.prop("checked") : el.val();
            me.imposta(percorso, AgenziaPluginVisual.valoreDalControllo(s, grezzo));
            me.segnaSporco(this);
            //Cambiare l'operatore di una condizione puo' togliere o rimettere il valore.
            if (tendina && percorso[percorso.length - 1] === "Operatore") {
                me.disegna();
            }
        });
        c.on("change", ".apvSpunta", function () {
            var percorso = percorsoDi(this);
            var s = AgenziaPluginVisual.schemaDelPercorso(percorso);
            var attuali = AgenziaPluginVisual.leggi(me.modifiche, percorso);
            if (!Object.prototype.hasOwnProperty.call(me.modifiche, percorso[0])) {
                attuali = AgenziaPluginVisual.leggi(me.radice, percorso);
            }
            attuali = Array.isArray(attuali) ? attuali : [];
            var opzione = s.opzioni[parseInt($(this).attr("data-i"), 10)];
            var resto = attuali.filter(function (x) { return x !== opzione.v; });
            //L'ordine resta quello delle opzioni; i valori che le opzioni non hanno restano in fondo.
            var nuovi = s.opzioni.filter(function (o) { return o.v === opzione.v ? $(this).prop("checked") : resto.indexOf(o.v) >= 0; }, this).map(function (o) { return o.v; })
                .concat(resto.filter(function (x) { return !s.opzioni.some(function (o) { return o.v === x; }); }));
            me.imposta(percorso, nuovi);
            me.segnaSporco(this);
        });
        c.on("click", ".apvAzione", function (e) {
            //I pulsanti dentro il titolo di una scheda non devono aprirla o chiuderla.
            e.preventDefault();
            e.stopPropagation();
            me.azione($(this).attr("data-azione"), percorsoDi(this));
            me.sporco = true;
            me.disegna();
        });
        c.on("change", ".apvNomeVoce", function () {
            var errore = me.rinominaVoce(percorsoDi(this), $(this).attr("data-k"), $(this).val());
            if (errore) {
                $(this).val($(this).attr("data-k"));
                $("#apvStato").html('<span class="text-danger">' + AgenziaPluginVisual.esc(errore) + '</span>');
                return;
            }
            me.sporco = true;
            me.disegna();
        });
        c.on("change", ".apvTipoProprieta", function () {
            me.cambiaTipoProprieta(percorsoDi(this), $(this).val());
            me.sporco = true;
            me.disegna();
        });
        //Il toggle di details non risale: lo si prende in cattura.
        if (c[0] && c[0].addEventListener) {
            c[0].addEventListener("toggle", function (e) {
                if (e.target && e.target.classList && e.target.classList.contains("apvElemento")) {
                    me.aperti[e.target.getAttribute("data-p")] = e.target.open;
                } else if (e.target && e.target.classList && e.target.classList.contains("apvSezioneChiave")) {
                    me.aperti["sezione:" + e.target.getAttribute("data-sezione-chiave")] = e.target.open;
                }
            }, true);
        }

        /* ---- Impostazioni del Plugin ---- */
        function toccaImpostazioni(elemento) {
            me.impostazioniToccate = true;
            me.segnaSporco(elemento);
        }
        c.on("input", ".apvSezioneCampo", function () {
            var sezione = me.sezioni[indice(this, "data-sezione")];
            var campo = $(this).attr("data-campo");
            var valore = $(this).val();
            if (campo === "descrizione" && String(valore).trim() === "") {
                delete sezione.descrizione;
            } else {
                sezione[campo] = valore;
            }
            toccaImpostazioni(this);
        });
        c.on("input", ".apvVoceCampo", function () {
            var voce = me.sezioni[indice(this, "data-sezione")].voci[indice(this, "data-voce")];
            var campo = $(this).attr("data-campo");
            var valore = $(this).val();
            if (campo === "descrizione" && String(valore).trim() === "") {
                delete voce.descrizione;
            } else {
                voce[campo] = valore;
            }
            toccaImpostazioni(this);
        });
        c.on("change", ".apvVoceSpunta", function () {
            var voce = me.sezioni[indice(this, "data-sezione")].voci[indice(this, "data-voce")];
            voce[$(this).attr("data-campo")] = $(this).prop("checked");
            toccaImpostazioni(this);
        });
        c.on("click", ".apvVoceAggiungi", function () {
            me.sezioni[indice(this, "data-sezione")].voci.push(AgenziaPluginVisual.nuovaVoce());
            me.impostazioniToccate = true;
            me.sporco = true;
            me.disegna();
        });
        c.on("click", ".apvVoceRimuovi", function () {
            me.sezioni[indice(this, "data-sezione")].voci.splice(indice(this, "data-voce"), 1);
            me.impostazioniToccate = true;
            me.sporco = true;
            me.disegna();
        });
        c.on("click", "#apvSezioneAggiungi", function () {
            me.sezioni.push(AgenziaPluginVisual.nuovaSezione());
            me.impostazioniToccate = true;
            me.sporco = true;
            me.disegna();
        });
        c.on("click", ".apvSezioneRimuovi", function () {
            me.sezioni.splice(indice(this, "data-sezione"), 1);
            me.impostazioniToccate = true;
            me.sporco = true;
            me.disegna();
        });

        /* ---- pagine e Salva ---- */
        c.on("click", ".apvPagina", function (e) {
            e.preventDefault();
            me.paginaCorrente = $(this).attr("data-area");
            me.disegna(me.ultimiErrori, me.ultimoEsito);
        });
        c.on("click", "#apvSalva", function () {
            me.salva();
        });
    }

    /// Cosa salvare adesso: { errori, esitoImpostazioni, radice }. radice e' null se ci sono errori.
    daSalvare() {
        var errori = AgenziaPluginVisual.valida(this.modifiche);
        var esito = AgenziaPluginVisual.validaImpostazioni(this.sezioni);
        var modifiche = Object.assign({}, this.modifiche);
        if (this.impostazioniToccate) {
            if (esito.errori.length > 0) {
                errori.push({ chiave: "settings", messaggio: "Correggi le sezioni e le voci segnate." });
            }
            modifiche.settings = AgenziaPluginVisual.settingsDaSezioni(this.radice ? this.radice.settings : null, this.sezioni);
        }
        return {
            errori: errori,
            esitoImpostazioni: esito,
            radice: errori.length > 0 ? null : AgenziaPluginVisual.radiceDaSalvare(this.radice, modifiche)
        };
    }

    salva() {
        var me = this;
        var esito = me.daSalvare();
        if (esito.radice == null) {
            me.mostraErrori(esito);
            me.disegna(esito.errori, esito.esitoImpostazioni);
            var nomi = esito.errori.map(function (e) {
                var voce = AgenziaPluginVisual.voceDelCatalogo(e.chiave);
                return voce ? voce.nome : e.chiave;
            }).filter(function (n, i, tutti) { return tutti.indexOf(n) === i; });
            $("#apvStato").html('<span class="text-danger">Non e\' stato salvato niente: correggi '
                + AgenziaPluginVisual.esc(nomi.join(", ")) + '.</span>');
            return;
        }

        var json = JSON.stringify(esito.radice);
        $("#apvSalva").prop("disabled", true);
        $("#apvStato").html('<span class="text-muted">Salvataggio in corso…</span>');

        //Stessa chiamata della scheda Source: (controller, azione, metodo, dati, mittente, callback).
        Call.doWithLargePayload('CustomPlugin', 'salvaSourceJsonCode', 'PUT',
            { jsoncode: json, origin: 'SourceCustomPlugin' }, this,
            function (result) {
                if (result && result.esito) {
                    //Si rilegge il file: Istanta lo ha riscritto dal suo modello.
                    me.carica(function (testo) {
                        $("#apvStato").html('<span class="text-success">Salvato</span>');
                        if (typeof me.opzioni.dopoSalvataggio === "function") {
                            me.opzioni.dopoSalvataggio(testo);
                        }
                    });
                } else {
                    $("#apvStato").html('<span class="text-danger">Errore: '
                        + AgenziaPluginVisual.esc((result && result.error) || 'salvataggio non riuscito') + '</span>');
                    $("#apvSalva").prop("disabled", false);
                }
            });
    }
}

/// Le voci di sincronizzazione che il Plugin gestisce (Utility.VOCI_SINCRONIZZAZIONE in plugin/utility.js).
AgenziaPluginVisual.VOCI_SINCRONIZZAZIONE_PLUGIN = ["filtri", "allineamenti", "conteggio", "reportIntegrita"];

/// TASK-0dd7fb81: le opzioni dell'export Correggo che il Plugin gestisce (EsportazioneCorreggo.VOCI in
/// plugin/esportazioneCorreggo.js), voci di tipo opzioneExportCorreggo della sezione esportazioneCorreggo.
/// TASK-2a519749: anche propagazioneKitProxy, a chi va l'export Correggo di una lavorazione di un kit maschera.
AgenziaPluginVisual.VOCI_OPZIONI_EXPORT_CORREGGO_PLUGIN = ["intervalloPagine", "promoAlias", "pagineNascoste", "simboloCensura", "livelloBollini", "propagazioneKitProxy"];

/// I20-1316: le opzioni dell'export Correggo il cui valore e' un testo (EsportazioneCorreggo.VOCI_TESTO): la sigla
/// del logo che copre le pagine nascoste. Si scrive in un campo al posto della casella Acceso.
/// IST-462: anche livelloBollini, il nome del livello del documento con i bollini dei box.
/// TASK-2a519749: anche propagazioneKitProxy, "chiedi" | "pilota" | "tutti" (assente o sconosciuto: "chiedi").
AgenziaPluginVisual.VOCI_TESTO_EXPORT_CORREGGO_PLUGIN = ["simboloCensura", "livelloBollini", "propagazioneKitProxy"];

AgenziaPluginVisual.AREE = [
    { id: "filtri", titolo: "Filtri e tracciato" },
    { id: "impaginazione", titolo: "Impaginazione" },
    { id: "revisione", titolo: "Scheda ref e revisione" },
    { id: "foto", titolo: "Foto e loghi" },
    { id: "segnalazioni", titolo: "Segnalazioni e controlli" },
    { id: "confronto", titolo: "Confronto ed esportazione" },
    { id: "impostazioni", titolo: "Impostazioni del Plugin" }
];

/* ================= i mattoni degli schemi ================= */
/// t: testo, numero, sino, scelta (opzioni [{v, testo}], predefinito), listaTesti (uno per riga),
/// spunte (opzioni), tupla (nomi delle posizioni), oggetto (campi [{k, nome, s, aiuto, obbligatorio}]),
/// elenco (di, titolo(e, i), nomeElemento, nuovo(e, elenco)), tabella (colonne come i campi),
/// condizioni (List<BloccoRegole>), dizionario (valore, titoloChiave, titoloValore), proprieta.
(function () {
    var testo = { t: "testo" };
    var numero = { t: "numero" };
    var sino = { t: "sino" };
    var listaTesti = { t: "listaTesti" };
    var condizioni = { t: "condizioni" };
    function scelta(opzioni, predefinito) { return { t: "scelta", opzioni: opzioni, predefinito: predefinito }; }
    function campo(k, nome, s, altro) { return Object.assign({ k: k, nome: nome, s: s }, altro || {}); }
    function oggetto(campi) { return { t: "oggetto", campi: campi }; }
    function elenco(nomeElemento, campi, titolo, altro) {
        return Object.assign({ t: "elenco", di: oggetto(campi), nomeElemento: nomeElemento, titolo: titolo }, altro || {});
    }
    function tabella(colonne, altro) { return Object.assign({ t: "tabella", colonne: colonne }, altro || {}); }
    function unisci(lista, sep) { return Array.isArray(lista) ? lista.filter(function (x) { return x != null && x !== ""; }).join(sep || ", ") : ""; }
    function testoOpzione(opzioni, v) { var o = opzioni.find(function (x) { return x.v === v; }); return o ? o.testo : ""; }

    var OPERATORI = [
        { v: 0, testo: "è uguale a" }, { v: 1, testo: "è diverso da" }, { v: 2, testo: "contiene" }, { v: 3, testo: "non contiene" },
        { v: 4, testo: "è fra" }, { v: 5, testo: "non è fra" }, { v: 6, testo: "esiste" }, { v: 7, testo: "non esiste" }
    ];
    var OPERAZIONI = [
        { v: 0, testo: "Imposta" }, { v: 1, testo: "Aggiungi testo" }, { v: 2, testo: "Togli testo" },
        { v: 3, testo: "Aggiungi alla lista" }, { v: 4, testo: "Togli dalla lista" }
    ];
    var TIPI_LAVORAZIONE = [{ v: 1, testo: "Volantino" }, { v: 2, testo: "PoP" }];
    var FIT = [
        { v: null, testo: "Nessun adattamento" }, { v: 0, testo: "Cornice al contenuto" }, { v: 1, testo: "Contenuto alla cornice" },
        { v: 2, testo: "Proporzionale" }, { v: 3, testo: "Riempi proporzionale" }
    ];
    var DISATTIVAZIONE = [
        { v: "nessuno", testo: "Nessuno" }, { v: "plugin", testo: "Plugin" }, { v: "revisore", testo: "Revisore" }, { v: "entrambi", testo: "Entrambi" }
    ];
    var TIPI_UTENTE = [
        { v: 0, testo: "Tutti" }, { v: 1, testo: "Superadmin" }, { v: 2, testo: "Agenzia" }, { v: 3, testo: "Guest" }, { v: 4, testo: "GDO" },
        { v: 5, testo: "Punto vendita" }, { v: 6, testo: "Category" }, { v: 7, testo: "Marketing" }, { v: 8, testo: "IT" }
    ];
    var chiaveEtichetta = tabella([
        campo("label", "Etichetta", testo),
        campo("keyInRecordInTracciato", "Chiave nel record", testo, { obbligatorio: true })
    ]);
    var regoleUscita = oggetto([
        campo("contextKeys", "Chiavi di contesto", tabella([campo("alias", "Alias", testo), campo("key", "Chiave", testo), campo("source", "Origine", testo)])),
        campo("rules", "Regole", elenco("Regola", [
            campo("result", "Risultato", testo),
            campo("regole", "Vale quando", condizioni)
        ], function (e) { return e.result; })),
        campo("defaultValue", "Valore predefinito", testo, { aiuto: "Quando nessuna regola vale." })
    ]);

    AgenziaPluginVisual.S = {
        operatore: scelta(OPERATORI),
        blocco: oggetto([
            campo("Regole", "Condizioni", tabella([
                campo("Campo", "Campo", testo, { obbligatorio: true }),
                campo("Operatore", "Operatore", scelta(OPERATORI)),
                campo("Value", "Valore", testo),
                campo("isBox", "Sul box", sino)
            ], { nomeRiga: "condizione" })),
            campo("RegoleAnnidate", "Gruppi annidati", condizioni)
        ]),

        campiFiltro: tabella([
            campo("nomeCampoVisualizzato", "Nome mostrato", testo), campo("campoAssociato", "Campo del record", testo),
            campo("scope", "Ambito", testo), campo("tendina", "Tendina", sino), campo("isData", "Data", sino), campo("conOrario", "Con orario", sino)
        ]),
        templateFiltro: elenco("Modello", [
            campo("nomeTemplate", "Nome", testo),
            campo("criteri", "Criteri", tabella([campo("chiave", "Chiave", testo), campo("operatore", "Operatore", testo), campo("valore", "Valore", testo)]))
        ], function (e) { return e.nomeTemplate; }),
        colonneTracciato: tabella([
            campo("name", "Nome", testo), campo("chiaveDato", "Chiave del dato", testo),
            campo("percColonna", "Larghezza %", numero), campo("righeMassime", "Righe massime", numero)
        ]),
        chiaveEtichetta: chiaveEtichetta,
        schemiOrdinamentoConPesi: elenco("Schema", [
            campo("titolo", "Titolo", testo), campo("regex", "Espressione regolare", testo),
            campo("gerarchia", "Gerarchia dei campi", listaTesti)
        ], function (e) { return e.titolo; }),

        regoleLibrerie: elenco("Regola", [
            campo("ordine", "Ordine", numero), campo("nomeLibreria", "Librerie", listaTesti),
            campo("canale", "Canali", listaTesti, { aiuto: "Vuoto: tutti." }), campo("area", "Aree", listaTesti, { aiuto: "Vuoto: tutte." }),
            campo("etichette", "Etichette", listaTesti, { aiuto: "Basta una. Vuoto: tutte le lavorazioni." }),
            campo("nomePromo", "Nomi promo", listaTesti, { aiuto: "Vuoto: tutti." }), campo("formati", "Formati", listaTesti, { aiuto: "Vuoto: tutti." }),
            campo("tipoLavorazione", "Tipi di lavorazione", { t: "spunte", opzioni: TIPI_LAVORAZIONE }, { aiuto: "Nessuno: tutti." }),
            campo("context", "Contesto", tabella([campo("nome_field", "Campo di contesto", testo), campo("user_value", "Valore", testo)]))
        ], function (e) { return (e.ordine != null ? e.ordine + ". " : "") + unisci(e.nomeLibreria); }),
        canaliGrafica: tabella([campo("etichetta", "Etichetta", testo), campo("canale", "Canale della grafica", testo)]),
        cambiStrutturali: elenco("Azione", [
            campo("Titolo", "Titolo", testo), campo("Id", "Identificativo", numero),
            campo("Condizione", "Vale quando", condizioni),
            campo("Istruzioni", "Istruzioni", tabella([
                campo("Field", "Campo", testo), campo("Operazione", "Operazione", scelta(OPERAZIONI)),
                campo("Valore", "Valore", testo), campo("Primary", "Solo primario", sino)
            ])),
            campo("OpzioniValide", "A chi si applica in un gruppo", { t: "spunte", opzioni: [{ v: "tutto", testo: "Tutto il gruppo" }, { v: "primario", testo: "Solo il primario" }] }, { aiuto: "Nessuna: entrambe." }),
            campo("Aree", "Aree", listaTesti, { aiuto: "Vuoto: tutte." }),
            campo("Locked", "I campi scritti restano bloccati alla reimportazione", { t: "sino", predefinito: true }),
            campo("Confronto", "Rifà il box confrontandolo con quello di prima", sino),
            campo("LabelElementCorreggo", "Etichetta dell'elemento in Correggo", testo),
            campo("CampiInddCoinvolti", "Campi InDesign coinvolti", tabella([campo("Label", "Label", testo), campo("Item", "Item", testo)])),
            //I20-1297: la tendina a gruppi della scheda ref.
            campo("Gruppo", "Gruppo nella tendina", testo, { aiuto: "Il nome di uno dei Gruppi della tendina delle azioni. Vuoto: voce diretta." }),
            campo("VoceNelGruppo", "Voce nel sottomenu del gruppo", testo, { aiuto: "Vuota: il titolo. Il titolo resta quello della selezione multipla e di Correggo." }),
            campo("EsclusaDaCorreggo", "Esclusa dalla tendina di Correggo", sino)
        ], function (e) { return e.Titolo; }, {
            nuovo: function (e, elenco) {
                var id = 1;
                elenco.forEach(function (x) { if (x != null && typeof x.Id === "number" && x.Id >= id) { id = x.Id + 1; } });
                e.Id = id;
                e.Locked = true;
                e.Confronto = true;
                e.LabelElementCorreggo = null;
                return e;
            }
        }),
        campiSoggettiAOverflow: elenco("Campo", [
            campo("label", "Label", testo),
            campo("h", "Verso verticale", scelta([{ v: "", testo: "Nessuno" }, { v: "top", testo: "In alto" }, { v: "bottom", testo: "In basso" }])),
            campo("amountH", "Quanto in verticale", numero),
            campo("w", "Verso orizzontale", scelta([{ v: "", testo: "Nessuno" }, { v: "left", testo: "A sinistra" }, { v: "right", testo: "A destra" }])),
            campo("amountW", "Quanto in orizzontale", numero),
            campo("tipiLavorazione", "Tipi di lavorazione", { t: "spunte", opzioni: TIPI_LAVORAZIONE }, { aiuto: "Nessuno: tutti." })
        ], function (e) { return e.label; }, { nuovo: function (e) { e.amountH = 3; e.amountW = 3; return e; } }),
        infoExtraCommands: elenco("Info", [
            campo("text", "Testo", testo, { aiuto: "{chiave} diventa il valore del campo del record.", largo: true }),
            campo("regole", "Vale quando", condizioni)
        ], function (e) { return e.text; }),
        etichetteCommands: elenco("Comando", [
            campo("operazione", "Operazione", scelta(OPERAZIONI)), campo("etichette", "Etichette", listaTesti),
            campo("regole", "Vale quando", condizioni)
        ], function (e) { return testoOpzione(OPERAZIONI, e.operazione) + ": " + unisci(e.etichette); }),
        fitTypeLogos: elenco("Regola", [
            campo("tipoFit", "Adattamento", scelta(FIT)), campo("regole", "Vale quando", condizioni)
        ], function (e) { return testoOpzione(FIT, e.tipoFit === undefined ? null : e.tipoFit); }),
        requiresIngombriConteggio: elenco("Regola", [
            campo("result", "Risultato", { t: "tupla", nomi: ["Ingombro (testo della cella di conteggio)", "Stile di oggetto"] }),
            campo("regole", "Vale quando", condizioni)
        ], function (e) { return Array.isArray(e.result) ? unisci(e.result, " · ") : ""; }),
        regoleUscita: regoleUscita,
        //I20-1297: i gruppi della tendina delle azioni sul box della scheda ref.
        gruppiAzioni: elenco("Gruppo", [
            campo("Nome", "Nome", testo, { obbligatorio: true, aiuto: "Il nome che le azioni scrivono in Gruppo." }),
            campo("Titolo", "Titolo nella tendina", testo),
            campo("InAlto", "Fisso in cima alla tendina", sino),
            campo("TitoloAlternativo", "Titolo quando la condizione non vale", testo),
            campo("CondizioneTitolo", "Quando vale il titolo", condizioni),
            campo("CampoSpunta", "Campo del box per la spunta", testo, { aiuto: "L'azione il cui valore fisso e' il testo di questo campo ha la spunta. Vuoto: nessuna spunta." })
        ], function (e) { return e.Titolo || e.Nome; }),
        policyImpaginazioneMechanism: elenco("Regola", [
            campo("tipo_utente", "Tipo di utente", scelta(TIPI_UTENTE)), campo("idUtente", "Utente (0: tutti)", numero),
            campo("macro", "Macro", { t: "elenco", di: { t: "proprieta" }, nomeElemento: "Macro", titolo: function (m) { return m.azione; } })
        ], function (e) { return testoOpzione(TIPI_UTENTE, e.tipo_utente) + (e.idUtente ? " · utente " + e.idUtente : ""); }),
        regoleApplicazioneDNA: elenco("Derivazione", [
            campo("codiceBox", "Codici box", listaTesti), campo("meccanicaAssegnata", "Meccaniche", listaTesti),
            campo("campiDNA", "Campi del DNA", listaTesti)
        ], function (e) { return unisci(e.campiDNA); }),

        schemiDescrizioni: elenco("Schema", [
            campo("schema", "Campi dello schema, in ordine", listaTesti), campo("setRegole", "Vale quando", condizioni)
        ], function (e) { return unisci(e.schema, " + "); }),
        listaStiliUniversali: tabella([
            campo("nome", "Nome", testo), campo("rule", "Regola", testo), campo("fondamentale", "Descrizione fondamentale", testo)
        ]),
        stiliEquivalenti: elenco("Stile", [
            campo("stile", "Stile", testo), campo("equivalenti", "Equivalenti, uno per format", listaTesti)
        ], function (e) { return e.stile + (Array.isArray(e.equivalenti) && e.equivalenti.length ? " = " + unisci(e.equivalenti) : ""); }),
        grandezzeBox: oggetto([
            campo("bigBoxWidth", "Larghezza dei box grandi", numero), campo("bigBoxHeight", "Altezza dei box grandi", numero),
            campo("bigBoxPerRow", "Box grandi per riga", numero), campo("marginBetweenBigBox", "Margine fra i box grandi", numero),
            campo("smallBoxWidth", "Larghezza dei box piccoli", numero), campo("smallBoxHeight", "Altezza dei box piccoli", numero),
            campo("smallBoxPerRow", "Box piccoli per riga", numero), campo("marginBetweenSmallBox", "Margine fra i box piccoli", numero)
        ]),
        disattivazioneRefRules: elenco("Regola", [
            campo("disattivato", "Disattivata in", scelta(DISATTIVAZIONE)), campo("setRegole", "Vale quando", condizioni)
        ], function (e) { return "Disattivata in: " + testoOpzione(DISATTIVAZIONE, e.disattivato); }),
        avvisiCambioPrimario: elenco("Avviso", [
            campo("messaggio", "Messaggio", testo, { largo: true }), campo("setRegole", "Vale quando", condizioni)
        ], function (e) { return e.messaggio; }),
        descrizioniInSolaLettura: elenco("Regola", [
            campo("fondamentale", "Descrizione fondamentale", testo), campo("nota", "Nota", testo),
            campo("setRegole", "Vale quando", condizioni)
        ], function (e) { return e.fondamentale; }),

        regoleEsclusioneCambioFoto: elenco("Regola", [
            campo("estensioni", "Estensioni da togliere", listaTesti),
            campo("seEsisteEstensione", "Solo se esiste lo stesso nome in", listaTesti, { aiuto: "Vuoto: sempre." }),
            campo("mantieniSelezionata", "La foto impostata per la referenza resta", sino)
        ], function (e) { return unisci(e.estensioni); }, { nuovo: function (e) { e.mantieniSelezionata = true; return e; } }),
        fotoDaTracciato: oggetto([
            campo("campi", "Campi del tracciato con la foto", listaTesti), campo("estensioniPreferite", "Estensioni preferite", listaTesti),
            campo("cambioSoloPerLavorazione", "L'operatore la cambia solo per la lavorazione", sino),
            campo("ereditaFotoDalPassato", "Una lavorazione senza scelte eredita la foto di una passata", sino)
        ]),
        loghiConTesto: tabella([campo("sigla", "Sigla del logo", testo), campo("keyInRecordInTracciato", "Campo del record", testo)]),

        segnalazioniPersonalizzate: elenco("Segnalazione", [
            campo("codice", "Codice", testo), campo("gravita", "Gravità", scelta([{ v: "warning", testo: "Avviso" }, { v: "error", testo: "Errore" }])),
            campo("campo", "Campo", testo, { aiuto: "nomeFoto, o un campo del record del primario." }),
            campo("quando", "Quando", scelta([{ v: "", testo: "Il valore non contiene il testo richiesto" }, { v: "compilato", testo: "Il valore è compilato" }], "")),
            campo("deveContenere", "Deve contenere", testo),
            campo("testo", "Testo", testo, { aiuto: "{valore} diventa il valore del campo.", largo: true })
        ], function (e) { return [e.codice, e.testo].filter(Boolean).join(" · "); }, { nuovo: function (e) { e.gravita = "warning"; delete e.quando; return e; } }),
        filtriSegnalazioni: elenco("Filtro", [
            campo("nome", "Nome", testo),
            campo("condizioni", "Segnalazioni comprese", tabella([campo("codice", "Codice", testo), campo("testoContiene", "Il testo contiene", testo)]))
        ], function (e) { return e.nome; }),
        segnalazioniEscluse: tabella([campo("codice", "Codice", testo), campo("testoContiene", "Il testo contiene", testo)]),
        traduzioniLabelSegnalazioni: tabella([campo("label", "Label", testo), campo("traduzione", "Come si legge", testo)]),
        contenitoriNoRender: { t: "dizionario", valore: testo, titoloChiave: "Campo", titoloValore: "Gruppo del box" },
        campiDeiContenitori: { t: "dizionario", valore: listaTesti, titoloChiave: "Gruppo del box", titoloValore: "Campi" },

        fuoriVolantinoInTracciato: oggetto([
            campo("abilitato", "Attivo", sino),
            campo("regole", "Regole", elenco("Regola", [
                campo("titolo", "Titolo", testo), campo("condizione", "Fuori volantino quando", condizioni),
                campo("campi", "Campi da correggere per rimetterla in volantino", listaTesti)
            ], function (e) { return e.titolo; }))
        ]),
        correzioniCorreggo: oggetto([
            campo("abilitato", "Attivo", sino),
            campo("timbri", "Timbri", elenco("Timbro", [
                campo("simbolo", "Simbolo del timbro", testo), campo("idAzione", "Azione sul box (identificativo)", numero),
                campo("eliminaRef", "Elimina la referenza", sino),
                campo("valori", "Valori dei campi", { t: "dizionario", valore: testo, titoloChiave: "Campo", titoloValore: "Valore" })
            ], function (e) { return e.simbolo; }))
        ])
    };
})();

/// Ogni chiave di AgenziaCustomPlugin: area, nome, spiegazione e controllo. tipo: interruttore, testo,
/// numero (minimo, massimo), scelta (opzioni), lista (di nomi), struttura (schema), impostazioni (settings).
AgenziaPluginVisual.CATALOGO = (function () {
    var S = AgenziaPluginVisual.S;
    function struttura(chiave, area, nome, schema, spiegazione) {
        return { chiave: chiave, area: area, tipo: "struttura", nome: nome, schema: schema, spiegazione: spiegazione };
    }
    return [
        /* ---- Filtri e tracciato ---- */
        struttura("campiFiltro", "filtri", "Campi filtro", S.campiFiltro,
            "I campi che il Plugin offre come criteri dei filtri: nome mostrato, campo del record, ambito, tendina, data (con orario)."),
        struttura("templateFiltro", "filtri", "Modelli di filtro", S.templateFiltro,
            "Filtri gia' pronti, con nome e criteri."),
        { chiave: "controlloNomeFileFiltri", area: "filtri", tipo: "interruttore", nome: "Filtro dal nome del file",
            spiegazione: "Il Plugin cerca il filtro che corrisponde al nome del file della lavorazione aperta." },
        struttura("colonneTracciato", "filtri", "Colonne del tracciato", S.colonneTracciato,
            "Le colonne della lista del tracciato nel Plugin: nome, chiave del dato, larghezza in percentuale, righe massime (0: una sola)."),
        struttura("infoRapide", "filtri", "Info rapide", S.chiaveEtichetta,
            "Le chiavi del record che la scheda ref mostra subito premendo l'icona Info."),
        struttura("schemiOrdinamentoConPesi", "filtri", "Schemi di ordinamento con pesi", S.schemiOrdinamentoConPesi,
            "Ordinamenti della lista per gerarchia di campi, con titolo ed espressione regolare."),
        { chiave: "mostraEtichettaVeicolata", area: "filtri", tipo: "interruttore", nome: "Mostra etichetta veicolata",
            spiegazione: "Selezionando un campo di un box il Plugin offre «Mostra etichetta veicolata», con i campi del record da cui e' composto." },

        /* ---- Impaginazione ---- */
        { chiave: "nomeLibreriaIndd", area: "impaginazione", tipo: "testo", nome: "Libreria InDesign",
            spiegazione: "La libreria InDesign passata al Plugin al lancio dell'impaginazione. Vuoto: decidono le regole delle librerie." },
        struttura("regoleLibrerie", "impaginazione", "Regole delle librerie", S.regoleLibrerie,
            "Quale libreria InDesign usare per canale, area, etichette, contesto, nome promo, formato e tipo di lavorazione, in ordine."),
        struttura("canaliGrafica", "impaginazione", "Canale della grafica", S.canaliGrafica,
            "I volantini con un'etichetta che prendono la grafica (mastro, griglie, regole CSS, colori) di un altro canale. Vuoto: ogni lavorazione ha la grafica del suo canale."),
        struttura("cambiStrutturali", "impaginazione", "Azioni sul box (cambi strutturali)", S.cambiStrutturali,
            "Le azioni sul box offerte dal Plugin: quando valgono, cosa scrivono e su quali campi InDesign."),
        struttura("gruppiAzioni", "impaginazione", "Gruppi della tendina delle azioni", S.gruppiAzioni,
            "I gruppi che nella scheda ref di un box aprono di lato le azioni con quel Gruppo. Vuoto: la tendina di sempre, senza gruppi; la selezione multipla e Correggo non cambiano."),
        { chiave: "azioniSenzaVersionePrecedente", area: "impaginazione", tipo: "interruttore", nome: "Azioni senza versione precedente",
            spiegazione: "Dopo un'azione sul box dalla scheda ref o dalla selezione multipla, il box di prima si elimina invece di andare sul livello cloneVecchioImpaginato." },
        { chiave: "invalidareStileDiCarattere", area: "impaginazione", tipo: "interruttore", nome: "Stile di carattere Nessuno",
            spiegazione: "Durante l'impaginazione si imposta lo stile di carattere Nessuno sui testi." },
        { chiave: "defaultParagraphStyle", area: "impaginazione", tipo: "testo", nome: "Stile di paragrafo predefinito",
            spiegazione: "Lo stile di paragrafo applicato a tutti i campi testuali impaginati. Vuoto: nessuno." },
        { chiave: "defaultDirectionOverflow", area: "impaginazione", tipo: "scelta", nome: "Direzione dell'overflow",
            spiegazione: "Verso cui si allarga per primo un testo che non sta nel suo riquadro.",
            opzioni: [{ valore: 1, testo: "Verticale" }, { valore: 2, testo: "Orizzontale" }] },
        struttura("campiSoggettiAOverflow", "impaginazione", "Campi soggetti a overflow", S.campiSoggettiAOverflow,
            "Per label, verso e quantita' di cui il campo si puo' allargare, per tipo di lavorazione."),
        { chiave: "etichetteEsclusePerFixDescrizione", area: "impaginazione", tipo: "lista", nome: "Etichette escluse dal fix descrizione",
            spiegazione: "Le etichette del box che il fix della descrizione non tocca. Una per riga." },
        struttura("infoExtraCommands", "impaginazione", "Info extra", S.infoExtraCommands,
            "Testi informativi mostrati quando le condizioni valgono per il record."),
        struttura("etichetteCommands", "impaginazione", "Comandi sulle etichette", S.etichetteCommands,
            "Etichette da impostare o togliere sul box quando le condizioni valgono per il record."),
        struttura("fitTypeLogos", "impaginazione", "Adattamento dei loghi", S.fitTypeLogos,
            "Come adattare il logo al riquadro quando le condizioni valgono per il record."),
        struttura("requiresIngombriConteggio", "impaginazione", "Ingombri del conteggio", S.requiresIngombriConteggio,
            "Le referenze destinate a spazi con ingombri specifici: il testo della cella di conteggio e lo stile di oggetto."),
        struttura("suffissiLavorazioneRules", "impaginazione", "Suffissi della lavorazione", S.regoleUscita,
            "Il suffisso della lavorazione ricavato dalle chiavi di contesto, con un valore predefinito."),
        struttura("declinazioneMeccanicaRules", "impaginazione", "Declinazione della meccanica", S.regoleUscita,
            "La declinazione della meccanica ricavata dalle chiavi di contesto, con un valore predefinito."),
        struttura("policyImpaginazioneMechanism", "impaginazione", "Azioni automatiche dell'impaginazione", S.policyImpaginazioneMechanism,
            "Macro dell'impaginazione (per esempio il tracciato di ritaglio) per tipo di utente o per utente."),
        struttura("regoleApplicazioneDNA", "impaginazione", "Derivazioni del DNA", S.regoleApplicazioneDNA,
            "Per codici box e meccaniche, i campi del DNA del box da applicare."),

        /* ---- Scheda ref e revisione ---- */
        struttura("schemiDescrizioni", "revisione", "Schemi delle descrizioni", S.schemiDescrizioni,
            "Come si compongono le descrizioni in revisione, con le condizioni che scelgono lo schema."),
        struttura("listaStiliUniversali", "revisione", "Stili universali", S.listaStiliUniversali,
            "Gli stili della scheda di revisione: nome, regola e descrizione fondamentale collegata."),
        struttura("stiliEquivalenti", "revisione", "Stili equivalenti", S.stiliEquivalenti,
            "Gli stili di un altro format che valgono come quelli degli schemi delle descrizioni (per esempio 27_DES_descr_nome per DES_descr_nome)."),
        { chiave: "schemasNotEditable", area: "revisione", tipo: "lista", nome: "Stili non modificabili",
            spiegazione: "Gli stili della scheda di revisione che non si possono modificare. Uno per riga." },
        struttura("grandezzeBox", "revisione", "Grandezza dei box di revisione", S.grandezzeBox,
            "Larghezza, altezza, box per riga e margini dei box grandi e piccoli; 0 vuol dire automatico."),
        { chiave: "abilitaDescrizioniRegionali", area: "revisione", tipo: "interruttore", nome: "Descrizioni per area",
            spiegazione: "Le descrizioni si possono differenziare per area." },
        { chiave: "abilitaDescrizioniCanale", area: "revisione", tipo: "interruttore", nome: "Descrizioni per canale",
            spiegazione: "Le descrizioni si possono differenziare per canale." },
        { chiave: "listCampiNonEditabili", area: "revisione", tipo: "lista", nome: "Campi non modificabili nella clonazione",
            spiegazione: "I campi che non si modificano quando si clona un record da un tracciato. Uno per riga." },
        { chiave: "listaCampiEditabiliPrioritari", area: "revisione", tipo: "lista", nome: "Campi in evidenza nella clonazione",
            spiegazione: "I campi modificabili messi in evidenza quando si clona un record. Uno per riga." },
        struttura("disattivazioneRefRules", "revisione", "Disattivazione delle referenze", S.disattivazioneRefRules,
            "Dove una referenza e' disattivata (Plugin, revisore, entrambi o nessuno): vale la prima regola che corrisponde al record."),
        struttura("avvisiCambioPrimario", "revisione", "Avvisi al cambio del primario", S.avvisiCambioPrimario,
            "Gli avvisi mostrati nella scheda ref quando cambia il primario di un gruppo."),
        struttura("descrizioniInSolaLettura", "revisione", "Descrizioni in sola lettura", S.descrizioniInSolaLettura,
            "Le descrizioni fondamentali che la scheda ref mostra in sola lettura quando la regola vale, con la nota."),
        struttura("campiExtraEditPrimarieSecondarie", "revisione", "Campi extra in Foto P/S", S.chiaveEtichetta,
            "I campi del record che si modificano insieme a primarie e secondarie."),
        { chiave: "chiediAmbitoDecisioniLavorazione", area: "revisione", tipo: "interruttore", nome: "Chiedi l'ambito delle decisioni",
            spiegazione: "Le decisioni sulle foto extra prese per una lavorazione volantino chiedono se valgono anche per i POP della stessa promo, area e canale." },

        /* ---- Foto e loghi ---- */
        { chiave: "nomeFotoPrimaria", area: "foto", tipo: "testo", nome: "Label della foto primaria",
            spiegazione: "La label del box che riceve la foto primaria." },
        { chiave: "nomeFotoSecondaria", area: "foto", tipo: "testo", nome: "Label della foto secondaria",
            spiegazione: "La label del box che riceve la foto secondaria." },
        { chiave: "fotoNotFound", area: "foto", tipo: "testo", nome: "File «foto non trovata»",
            spiegazione: "Il file messo al posto di una foto che non si trova su disco." },
        { chiave: "nomeNoFoto", area: "foto", tipo: "testo", nome: "File «nessuna foto»",
            spiegazione: "Il file messo quando la referenza non ha nessuna foto." },
        { chiave: "elementiConnessiAlleFoto", area: "foto", tipo: "lista", nome: "Elementi connessi alle foto",
            spiegazione: "Le etichette (con * come jolly) che «Seleziona tutte le foto» prende insieme alle foto, per esempio sy_ombra*. Una per riga." },
        struttura("regoleEsclusioneCambioFoto", "foto", "Esclusioni da Cambia foto", S.regoleEsclusioneCambioFoto,
            "Le regole che tolgono alcune foto dalle proposte di Cambia foto."),
        struttura("fotoDaTracciato", "foto", "Foto indicata dal tracciato", S.fotoDaTracciato,
            "Come si usa la foto indicata dal tracciato, quando comanda su quella dell'archivio. Non impostato: vale solo l'archivio."),
        struttura("loghiConTesto", "foto", "Loghi con testo", S.loghiConTesto,
            "I loghi idms che portano un testo preso dal dato, con il campo del record da cui viene."),
        { chiave: "segnalaFotoCambiate", area: "foto", tipo: "interruttore", nome: "Segnala le foto cambiate",
            spiegazione: "Le segnalazioni del Plugin mostrano la sezione «Foto cambiate», con le foto il cui file e' stato sostituito dal sync." },

        /* ---- Segnalazioni e controlli ---- */
        { chiave: "ignoraVersioneMeta", area: "segnalazioni", tipo: "interruttore", nome: "Ignora la versione dei meta",
            spiegazione: "Il Plugin non segnala da verificare il meta di un testo registrato con un'altra versione del record. Il valore originale si controlla sempre." },
        struttura("segnalazioniPersonalizzate", "segnalazioni", "Segnalazioni personalizzate", S.segnalazioniPersonalizzate,
            "Le segnalazioni di impaginazione decise per il cliente, scritte nel bollino del box."),
        struttura("filtriSegnalazioni", "segnalazioni", "Filtri delle segnalazioni", S.filtriSegnalazioni,
            "I filtri della schermata delle segnalazioni del Plugin."),
        struttura("segnalazioniEscluse", "segnalazioni", "Segnalazioni escluse", S.segnalazioniEscluse,
            "Gli avvisi che non vanno nel bollino. Gli errori restano sempre."),
        struttura("traduzioniLabelSegnalazioni", "segnalazioni", "Traduzioni delle label", S.traduzioniLabelSegnalazioni,
            "Come si chiama ogni label del box nelle segnalazioni del Report Integrita' e nel csv; accanto resta la label originale."),
        struttura("contenitoriNoRender", "segnalazioni", "Contenitori del noRender", S.contenitoriNoRender,
            "Per un campo, il gruppo del box che si nasconde con lui quando e' in noRender (per esempio txt_sconto → box_sconto)."),
        struttura("campiDeiContenitori", "segnalazioni", "Campi dei contenitori", S.campiDeiContenitori,
            "Per ogni gruppo del box, i campi che contiene: quando il dato cancella il gruppo, i suoi campi non arrivano al Plugin."),

        /* ---- Confronto ed esportazione ---- */
        { chiave: "modeConfronto", area: "confronto", tipo: "numero", minimo: 0, massimo: 255, nome: "Modo del confronto",
            spiegazione: "La modalita' del confronto (1 o 2). Il significato dei valori non e' documentato." },
        { chiave: "listCampiConfrontoBypass", area: "confronto", tipo: "lista", nome: "Campi ignorati nel confronto",
            spiegazione: "I campi che il controllo delle differenze del confronto non considera. Uno per riga." },
        struttura("campiOsservatiConfronto", "confronto", "Campi osservati nei Confronti", S.chiaveEtichetta,
            "I campi che la sezione Confronti del Report Integrita' mostra quando cambiano, con l'etichetta che legge l'operatore."),
        struttura("fuoriVolantinoInTracciato", "confronto", "Fuori volantino nel tracciato", S.fuoriVolantinoInTracciato,
            "La voce «Fuori vol» del tracciato del Plugin e le regole che portano una referenza fuori volantino, con i campi da correggere."),
        struttura("correzioniCorreggo", "confronto", "Report Correggo", S.correzioniCorreggo,
            "Il Report Correggo del Plugin e cosa fa ogni timbro approvato: un'azione sul box, con i valori dei campi, o l'eliminazione della referenza."),
        { chiave: "metaAggiuntiviPerEsportazioneCorreggo", area: "confronto", tipo: "lista", nome: "Meta aggiuntivi per Correggo",
            spiegazione: "I meta in piu' inviati a Correggo con l'esportazione. Uno per riga." },

        /* ---- Impostazioni del Plugin ---- */
        { chiave: "settings", area: "impostazioni", tipo: "impostazioni", nome: "Impostazioni del Plugin",
            spiegazione: "Le sezioni e le voci della schermata Impostazioni del Plugin, nell'ordine in cui le mostra. Una voce accesa e modificabile si puo' cambiare anche dal Plugin." },
        //TASK-141f1746: l'interruttore dei passaggi di formato (nuovoFormat del BOX101 di Edro21).
        { chiave: "statiTransizione", area: "impostazioni", tipo: "lista", nome: "Stati di transizione",
            spiegazione: "Gli stati di transizione dell'agenzia, una parola chiave per riga (es. nuovoFormat). \"[x]\" prima o dopo il nome spegne lo stato senza cancellarlo; uno stato assente e' spento. Le regole del CssFramework e l'esportazione possono dipendere da uno stato acceso." }
    ];
})();

//In Node si esporta per i test (tests/istanta-web). Nella pagina module non esiste e questa riga
//non fa nulla.
if (typeof module !== "undefined" && module.exports) {
    module.exports = AgenziaPluginVisual;
}
