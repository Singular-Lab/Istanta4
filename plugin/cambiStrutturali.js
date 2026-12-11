/// I20-1002: quali cambi strutturali si applicano a una referenza.
///
/// Il server manda un elenco di strutture, ognuna con una condizione e delle istruzioni. Questo
/// modulo scorre l'elenco, verifica le condizioni contro il record della referenza e contro i
/// campi presenti nel box, e restituisce le azioni applicabili. Lo usano schedaRef.js nella
/// schermata di edit e ficoProcess.js.
///
/// cambiStrutturaliDB e' cache e stato insieme, e lo riempiono in due: questo modulo quando lo
/// trova vuoto, e pluginMiddleware.js dalla risposta di inizializzazione.

const cambiStrutturali = {
    cambiStrutturaliDB: [],

    /// I20-1049: a chi si applica un'azione in un gruppo. "tutto" e' tutto il gruppo, "primario"
    /// il solo primario: gli stessi valori della tendina della scheda ref, nel suo ordine.
    OPZIONI_GRUPPO: ["tutto", "primario"],

    /// Scarica l'elenco delle strutture da Menabo/getCambioStrutturale e lo memorizza.
    async getCambioStrutturale() {
        return new Promise((resolve, reject) => {
            var xhr = new XMLHttpRequestClient();

            xhr.onload = (objResult, parsed) => {
                try {
                    if (!parsed) {
                        try {
                            objResult = JSON.parse(objResult);
                        } catch (e) {
                            messaggioUtente("Code CST-001: Errore durante il parsing della risposta di lettura schemi di cambio strutturale: " + objResult, "error");
                            reject(e);
                            return;
                        }
                    }

                    console.log(objResult);
                    this.cambiStrutturaliDB = objResult;
                    resolve(objResult);
                }
                catch (e) {
                    messaggioUtente("Code CST-002: Errore generico durante la lettura degli schemi di cambio strutturale: " + e, "error");
                    reject(e);
                }
            };

            xhr.onreadystatechange = function () {
                if (xhr.readyState == 4) {
                    if (xhr.status != 200) {
                        hideLoading();
                        indesignEvents.setBusy(false);
                        reject(new Error("Code CST-004: Errore HTTP lettura degli schemi di cambio strutturale: " + xhr.status));
                    }
                }
            };

            xhr.onerror = function () {
                messaggioUtente("Code CST-003: Errore di rete lettura degli schemi di cambio strutturale", "error");
                hideLoading();
                indesignEvents.setBusy(false);
                reject(new Error("Code CST-003: Errore di rete lettura degli schemi di cambio strutturale"));
            };

            xhr.send("Menabo/getCambioStrutturale", null, "GET");
        });
    },

    /// Le azioni applicabili a questa referenza in questo box, numerate da 1.
    /// Se l'elenco non e' ancora stato caricato lo chiede al server.
    /// I20-1157: siglaArea e' l'area della lavorazione corrente; un'azione che dichiara le sue
    /// aree passa solo se e' una di quelle (vedi _areaAmmessa).
    async getCambioStrutturalePath(itemRef, box, siglaArea) {
        let strutture = this.cambiStrutturaliDB || [];
     

        if (!strutture || strutture.length === 0) {
            try {
                strutture = await this.getCambioStrutturale();
            } catch (e) {
                messaggioUtente("Code CST-005: Impossibile recuperare i cambi strutturali", "error");
                return [];
            }
        }

        const record = itemRef?.recordInTracciato || {};
        const result = [];
        let progressiveId = 1;
        let dbItems = Utility.getAllFieldsInGroup(box);


        for (const struttura of strutture) {
            if (this._areaAmmessa(struttura, siglaArea) && this._matchCambioStrutturale(record, struttura.condizione, dbItems)) {
                result.push(this._mapCambioStrutturaleToLegacy(struttura, record, progressiveId));
                progressiveId++;
            }
        }

        return result;
    },

    /// I20-1157: se l'azione vale nell'area della lavorazione. Una struttura che non dichiara
    /// aree vale ovunque, come prima. Con aree dichiarate serve che l'area corrente sia una di
    /// quelle, senza badare a maiuscole e spazi; un'area che non si conosce non basta, perche'
    /// l'azione e' stata ristretta apposta (Coop Firenze: "Forza sconto piccolo" solo in A e A-).
    _areaAmmessa(struttura, siglaArea) {
        const dichiarate = struttura?.aree ?? struttura?.Aree;
        const aree = Array.isArray(dichiarate)
            ? dichiarate.map(a => String(a ?? "").trim().toLowerCase()).filter(a => a !== "")
            : [];
        if (aree.length === 0) {
            return true;
        }
        const corrente = String(siglaArea ?? "").trim().toLowerCase();
        return corrente !== "" && aree.includes(corrente);
    },

    /// Se almeno una delle condizioni e' soddisfatta. Le condizioni sono in OR fra loro, le
    /// regole dentro una condizione sono in AND. Una condizione senza regole vale sempre.
    _matchCambioStrutturale(record, condizioneRoot, dbItems) {
        if (!condizioneRoot || !Array.isArray(condizioneRoot) || condizioneRoot.length === 0) {
            return true;
        }
        for (var i = 0; i < condizioneRoot.length; i++) {
            var condizione = condizioneRoot[i];
            if (!condizione || !Array.isArray(condizione.regole) || condizione.regole.length === 0) {
                return true;
            }

            //condizione è già un insieme di regole unite da &&
            if (this.checkCondizione(record, condizione, dbItems)) {
                return true;
            }
        }

        return false;
    },

    /// Tutte le regole della condizione, piu' le eventuali regole annidate.
    checkCondizione(record, condizione, dbItems) {
        for (const regola of condizione.regole) {
            if (!this._matchRegola(record, regola, dbItems)) {
                return false;
            }
        }

        if(condizione.regoleAnnidate && Array.isArray(condizione.regoleAnnidate) && condizione.regoleAnnidate.length > 0) {
            return this._matchCambioStrutturale(record, condizione.regoleAnnidate, dbItems);
        }

        return true;
    },

    /// Una singola regola. Con isBox il valore si legge dal campo presente nel box - e solo da
    /// una casella di testo, le altre non hanno un contenuto da confrontare - altrimenti dal
    /// record. Gli operatori sono numeri che arrivano dal server: 0 Equals, 1 NotEquals,
    /// 2 Contains, 3 NotContains, 4 In, 5 NotIn, 6 Exist, 7 NotExist.
    _matchRegola(record, regola, dbItems) {
        const isBox = regola.isBox ?? regola.IsBox ?? false;
        //se isBox è true, cerchiamo il campo tra dbItems (che rappresentano i campi presenti nella box) invece che direttamente nel record
        var valoreCampo = null;
        var campo = null;
        var operatore = Number(regola.operatore ?? regola.Operatore);
        var expectedValue = regola.value ?? regola.Value;    
        if (isBox) {
            var obj = dbItems.find(item => Utility.parseLabel(item.label) === regola.campo);
            //se item è un TextFrame allora prendiamo il suo contenuto testuale per la valutazione della regola
            //I20-1002: la maiuscola conta. constructorName vale "TextFrame", come ovunque nel Plugin,
            //e qui c'era scritto "textFrame": il confronto non era mai vero, valoreCampo restava null
            //e _equals, _contains e _in tornano tutti false su null. Le regole isBox sul contenuto di
            //un campo fallivano sempre; reggevano solo Exist e NotExist, che guardano la presenza.
            if(obj && obj.item.constructorName === "TextFrame") {
                valoreCampo = obj.item.contents;
            }
            campo = obj != null;
        }
        else {
            valoreCampo = this._getNestedValue(record, regola.campo);
            //I20-1002: la presenza si legge con la stessa funzione del valore. Prima era una
            //lettura diretta, quindi su un campo annidato il valore si trovava ed Exist diceva
            //che non c'era.
            campo = this._getNestedValue(record, regola.campo) != null;

            //se il valoreCampo è di tipo boolean e expetedValue è un stringa "true" o "false"
            if ((operatore == 0 || operatore == 1) && typeof valoreCampo === "boolean" && typeof expectedValue === "string") {
                if (expectedValue.toLowerCase() !== "true" && expectedValue.toLowerCase() !== "false") {
                    messaggioUtente(`Code CST-006: Valore atteso per il campo ${regola.campo} non valido: ${expectedValue}. Deve essere "true" o "false".`, "error");
                    return false;
                }
                expectedValue = expectedValue.toLowerCase() === "true";
            }
        }
        
        switch (operatore) {
            case 0: // OperatoreCondizione.Equals
                return this._equals(valoreCampo, expectedValue);

            case 1: // OperatoreCondizione.NotEquals
                return !this._equals(valoreCampo, expectedValue);

            case 2: // OperatoreCondizione.Contains
                return this._contains(valoreCampo, expectedValue);

            case 3: // OperatoreCondizione.NotContains
                return !this._contains(valoreCampo, expectedValue);

            case 4: // OperatoreCondizione.In
                return this._in(valoreCampo, expectedValue);

            case 5: // OperatoreCondizione.NotIn
                return !this._in(valoreCampo, expectedValue);

            case 6: // OperatoreCondizione.Exist
                return campo;

            case 7: // OperatoreCondizione.NotExist
                return !campo;
            default:
                return false;
        }
    },

    /// Il valore di un campo del record, anche annidato: "Scatto.CodiceGruppo" scende di un
    /// livello. Prima prova la chiave letterale, perche' un campo puo' contenere il punto nel
    /// nome, e solo se non c'e' spezza il percorso.
    ///
    /// I20-1002: il corpo che scendeva era commentato e restava la sola lettura diretta, quindi
    /// il nome mentiva e una regola su un campo annidato non trovava niente. Nessun cliente ne
    /// usa oggi - verificato su Coopfi, Edro21 e Famila - percio' rimetterlo in funzione non
    /// cambia il comportamento di nessuno, e toglie una trappola per chi scrivera' la prossima
    /// regola.
    ///
    /// DA UNIFICARE (vedi il task di divisione dei file): pluginMiddleware.getValueByPath fa
    /// esattamente questo, con lo stesso ordine dei due tentativi. Sono due copie della stessa
    /// funzione. Non si uniscono oggi perche' pluginMiddleware.js e utility.js richiedono
    /// InDesign e sotto Node non si caricano: importarli da qui farebbe perdere il test di
    /// questo modulo. Serve un modulo puro che entrambi possano importare.
    _getNestedValue(obj, path) {
        if (!obj || !path) {
            return undefined;
        }

        if (obj[path] !== undefined) {
            return obj[path];
        }

        const parts = String(path).split(".");
        let current = obj;

        for (const part of parts) {
            if (current == null) {
                return undefined;
            }
            current = current[part];
        }

        return current;
    },

    /// I tre confronti - _equals, _contains, _in - non distinguono maiuscole da minuscole e
    /// sono tutti falsi su un valore assente. E' il motivo per cui una regola sbagliata non da'
    /// errore: risponde "no" come se la condizione non fosse soddisfatta.
    _equals(currentValue, expectedValue) {
        if (currentValue == null) return false;
        return String(currentValue).toLowerCase() === String(expectedValue).toLowerCase();
    },

    _contains(currentValue, expectedValue) {
        if (currentValue == null) return false;
        return String(currentValue).toLowerCase().indexOf(String(expectedValue).toLowerCase()) >= 0;
    },

    _in(currentValue, expectedValue) {
        if (currentValue == null) return false;

        if (Array.isArray(currentValue)) {
            return currentValue.some(x => String(x).toLowerCase() === String(expectedValue).toLowerCase());
        }

        return String(currentValue).toLowerCase().indexOf(String(expectedValue).toLowerCase()) >= 0;
    },

    /// Traduce una struttura del server nella forma che si aspetta la schermata di edit.
    _mapCambioStrutturaleToLegacy(struttura, record, id) {
        return {
            id: id,
            titolo: struttura.titolo,
            istruzioni: (struttura.istruzioni || []).map(istr => ({
                field: istr.field,
                valore: this._resolveIstruzioneValue(istr, record),
                primary: Boolean(istr.primary)
            })),
            campiInddCoinvolti: (struttura.campiInddCoinvolti || []).map(campo => ({
                label: Utility.parseLabel(campo.label),
                item: campo.item ?? null
            })),
            labelELementCorreggo: struttura.labelElementCorreggo ?? null,
            opzioniValide: this._opzioniValide(struttura),
            //I20-1278: da dove parte la tendina "confronto" dell'azione.
            confronto: this.confrontoDiBase(struttura),
            //I20-1247: l'Id della configurazione (id qui sopra e' solo la posizione): il server ci
            //legge se i campi dell'azione restano bloccati alla reimportazione.
            idConfig: struttura.id ?? struttura.Id ?? null,
            //I20-1297: il gruppo della tendina a gruppi, la voce corta nel sottomenu e se l'azione
            //resta fuori dall'export per Correggo.
            gruppo: this._testoOppureNull(struttura.gruppo ?? struttura.Gruppo),
            voceNelGruppo: this._testoOppureNull(struttura.voceNelGruppo ?? struttura.VoceNelGruppo),
            esclusaDaCorreggo: (struttura.esclusaDaCorreggo ?? struttura.EsclusaDaCorreggo) === true
        };
    },

    _testoOppureNull(valore) {
        const testo = valore == null ? "" : String(valore).trim();
        return testo === "" ? null : testo;
    },

    /// I20-1297: le azioni da esportare per Correggo: tutte tranne quelle dichiarate EsclusaDaCorreggo,
    /// cosi' la tendina "Seleziona un'azione" di Correggo resta quella di prima.
    azioniPerCorreggo(azioni) {
        return (Array.isArray(azioni) ? azioni : []).filter(a => a != null && a.esclusaDaCorreggo !== true);
    },

    /// I20-1297: i gruppi della tendina delle azioni (AgenziaCustomPlugin.gruppiAzioni), letti sia nella
    /// forma del server (nome, titolo...) sia in quella del file (Nome, Titolo...). Restano solo quelli
    /// con un nome; un nome ripetuto vale una volta, la prima.
    gruppiValidi(gruppi) {
        const elenco = [];
        const visti = new Set();
        (Array.isArray(gruppi) ? gruppi : []).forEach(g => {
            if (g == null || typeof g !== "object") {
                return;
            }
            const nome = this._testoOppureNull(g.nome ?? g.Nome);
            if (nome == null || visti.has(nome.toLowerCase())) {
                return;
            }
            visti.add(nome.toLowerCase());
            elenco.push({
                nome: nome,
                titolo: this._testoOppureNull(g.titolo ?? g.Titolo) || nome,
                inAlto: (g.inAlto ?? g.InAlto) === true,
                titoloAlternativo: this._testoOppureNull(g.titoloAlternativo ?? g.TitoloAlternativo),
                condizioneTitolo: this._blocchiNormalizzati(g.condizioneTitolo ?? g.CondizioneTitolo),
                campoSpunta: this._testoOppureNull(g.campoSpunta ?? g.CampoSpunta)
            });
        });
        return elenco;
    },

    /// I blocchi di regole nella forma che legge _matchCambioStrutturale (regole, campo, operatore...),
    /// anche se arrivano con le maiuscole del file.
    _blocchiNormalizzati(blocchi) {
        return (Array.isArray(blocchi) ? blocchi : []).filter(b => b != null).map(b => ({
            id: b.id ?? b.Id,
            regole: (b.regole ?? b.Regole ?? []).filter(r => r != null).map(r => ({
                isBox: (r.isBox ?? r.IsBox) === true,
                campo: r.campo ?? r.Campo,
                operatore: r.operatore ?? r.Operatore,
                value: r.value ?? r.Value
            })),
            regoleAnnidate: this._blocchiNormalizzati(b.regoleAnnidate ?? b.RegoleAnnidate)
        }));
    },

    /// I20-1297: il valore fisso che l'azione scrive, se ne scrive uno solo e fisso (le diciture
    /// "a conf.", "al kg"...); null per le azioni che chiedono il valore o ne scrivono piu' d'uno.
    valoreFisso(azione) {
        const istruzioni = Array.isArray(azione?.istruzioni) ? azione.istruzioni : [];
        if (istruzioni.length !== 1 || typeof istruzioni[0].valore !== "string") {
            return null;
        }
        return istruzioni[0].valore;
    },

    /// I20-1297: il testo di una casella di testo del box, dall'etichetta; null se il box non la ha.
    /// E' la stessa lettura delle regole isBox.
    testoDelCampoNelBox(dbItems, etichetta) {
        const campo = (Array.isArray(dbItems) ? dbItems : []).find(item => item != null && Utility.parseLabel(item.label) === etichetta);
        if (campo == null || campo.item == null || campo.item.constructorName !== "TextFrame") {
            return null;
        }
        return campo.item.contents == null ? "" : String(campo.item.contents);
    },

    /// I20-1297: le voci della tendina a gruppi della scheda ref, dalle azioni che il box ammette (gia'
    /// filtrate) e dai gruppi del plugin di agenzia. null se non ci sono gruppi: la tendina resta quella
    /// di sempre.
    ///
    /// Ogni voce e' { tipo: "azione", valore, etichetta, spuntata, titoloPannello }, { tipo: "gruppo",
    /// nome, etichetta, voci } o { tipo: "separatore" }. In cima i gruppi InAlto, nell'ordine dichiarato,
    /// poi una linea; dopo, azioni senza gruppo e gruppi nell'ordine delle azioni (un gruppo sta al posto
    /// della sua prima azione). Un gruppo senza azioni non compare. Nel sottomenu un'azione si chiama con
    /// la sua voce corta; nel pannello con il titolo del gruppo davanti.
    ///
    /// opzioni.condizioneVale(blocchi) dice se vale la CondizioneTitolo di un gruppo per il box;
    /// opzioni.testoDelCampo(etichetta) da' il testo di un campo del box, per la spunta.
    vociDellaTendina(azioni, gruppi, opzioni) {
        const elenco = this.gruppiValidi(gruppi);
        if (elenco.length === 0) {
            return null;
        }
        const condizioneVale = typeof opzioni?.condizioneVale === "function" ? opzioni.condizioneVale : () => true;
        const testoDelCampo = typeof opzioni?.testoDelCampo === "function" ? opzioni.testoDelCampo : () => null;

        const perNome = new Map(elenco.map(g => [g.nome.toLowerCase(), g]));
        const vociDeiGruppi = new Map();
        const inAlto = [];
        const resto = [];

        (Array.isArray(azioni) ? azioni : []).forEach(a => {
            if (a == null) {
                return;
            }
            const gruppo = a.gruppo != null ? perNome.get(String(a.gruppo).trim().toLowerCase()) : null;
            if (gruppo == null) {
                resto.push({ tipo: "azione", valore: String(a.id), etichetta: a.titolo, spuntata: false, titoloPannello: a.titolo });
                return;
            }

            let voceGruppo = vociDeiGruppi.get(gruppo.nome);
            if (voceGruppo == null) {
                const titoloVale = gruppo.condizioneTitolo.length === 0 || condizioneVale(gruppo.condizioneTitolo);
                voceGruppo = {
                    tipo: "gruppo",
                    nome: gruppo.nome,
                    etichetta: titoloVale ? gruppo.titolo : (gruppo.titoloAlternativo || gruppo.titolo),
                    voci: []
                };
                vociDeiGruppi.set(gruppo.nome, voceGruppo);
                (gruppo.inAlto ? inAlto : resto).push(voceGruppo);
            }

            const etichetta = a.voceNelGruppo || a.titolo;
            const fisso = this.valoreFisso(a);
            const testo = gruppo.campoSpunta != null && fisso != null && fisso.trim() !== "" ? testoDelCampo(gruppo.campoSpunta) : null;
            voceGruppo.voci.push({
                tipo: "azione",
                valore: String(a.id),
                etichetta: etichetta,
                spuntata: testo != null && testo.trim().toLowerCase() === fisso.trim().toLowerCase(),
                titoloPannello: voceGruppo.etichetta + " \u203A " + etichetta
            });
        });

        inAlto.sort((x, y) => elenco.findIndex(g => g.nome === x.nome) - elenco.findIndex(g => g.nome === y.nome));
        return inAlto.length > 0 && resto.length > 0 ? inAlto.concat([{ tipo: "separatore" }], resto) : inAlto.concat(resto);
    },

    /// I20-1247: gli Id della configurazione delle azioni scelte, separati da virgola, per
    /// azioni[0].idAzioni di Menabo/setCambioStrutturale. Il blocco dei campi lo decide il server
    /// dalla configurazione: il Plugin manda solo quali azioni sono, mai il blocco.
    idAzioni(azioni) {
        const ids = (Array.isArray(azioni) ? azioni : [])
            .map(a => a?.idConfig)
            .filter(id => id != null && String(id) !== "")
            .map(id => String(id));
        return [...new Set(ids)].join(",");
    },

    /// I20-1049: le opzioni valide di una struttura del server, nell'ordine della tendina. Una
    /// struttura che non le dichiara, o ne dichiara solo di sconosciute, le ammette tutte: e' il
    /// comportamento di prima, e resta quello dei clienti che non le configurano.
    _opzioniValide(struttura) {
        const dichiarate = struttura?.opzioniValide ?? struttura?.OpzioniValide;
        const nomi = Array.isArray(dichiarate) ? dichiarate.map(o => String(o).trim().toLowerCase()) : [];
        const valide = this.OPZIONI_GRUPPO.filter(o => nomi.includes(o));
        return valide.length > 0 ? valide : this.OPZIONI_GRUPPO.slice();
    },

    /// I20-1049: le opzioni valide per tutte le azioni scelte insieme, perche' al salvataggio
    /// l'opzione e' una sola. Senza azioni non ce n'e' nessuna, e la tendina non si mostra; con
    /// una sola si applica quella senza chiederla; vuota se due azioni non ne hanno in comune.
    opzioniComuni(azioni) {
        if (!Array.isArray(azioni) || azioni.length === 0) {
            return [];
        }
        return this.OPZIONI_GRUPPO.filter(o =>
            azioni.every(a => (Array.isArray(a?.opzioniValide) ? a.opzioniValide : this.OPZIONI_GRUPPO).includes(o)));
    },

    /// Se l'azione si puo' fare in un box che ha queste etichette, gia' passate da
    /// Utility.parseLabel. Un'azione che dichiara i campi InDesign coinvolti vuole almeno uno di
    /// quei campi nel box; una che non ne dichiara si puo' fare sempre.
    azioneConCampiNelBox(azione, etichetteDelBox) {
        const campi = azione?.campiInddCoinvolti;
        if (!Array.isArray(campi) || campi.length === 0) {
            return true;
        }
        const etichette = Array.isArray(etichetteDelBox) ? etichetteDelBox : [];
        return campi.some(c => etichette.includes(Utility.parseLabel(c.label)));
    },

    /// I20-1063: le azioni sul box di una selezione multipla.
    ///
    /// azioniPerBox ha, per ogni box selezionato nell'ordine della selezione, le azioni che quel box
    /// ammette. La stessa azione si riconosce dal titolo: l'id e' solo la posizione nell'elenco di
    /// un box, e i valori delle istruzioni possono dipendere dal record. Per ogni titolo, nell'ordine
    /// in cui compare la prima volta, si restituisce l'azione di ciascun box (null dove manca),
    /// comune se tutti i box la ammettono, e le opzioni gruppo/primario valide per tutti i box che
    /// la hanno.
    azioniDellaSelezione(azioniPerBox) {
        const elenco = Array.isArray(azioniPerBox) ? azioniPerBox : [];
        const titoli = [];

        elenco.forEach(azioni => (Array.isArray(azioni) ? azioni : []).forEach(a => {
            if (a != null && a.titolo != null && !titoli.includes(a.titolo)) {
                titoli.push(a.titolo);
            }
        }));

        return titoli.map(titolo => {
            const perBox = elenco.map(azioni => (Array.isArray(azioni) ? azioni : []).find(a => a != null && a.titolo === titolo) || null);
            const presenti = perBox.filter(a => a != null);
            return {
                titolo: titolo,
                azioniPerBox: perBox,
                comune: elenco.length > 0 && presenti.length === elenco.length,
                opzioniValide: this.opzioniComuni(presenti)
            };
        });
    },

    /// Il valore di un'istruzione secondo la sua operazione: 0 Set scrive il valore,
    /// 1 AppendText lo accoda a quello che c'e', 2 RemoveText lo toglie e ripulisce i bordi.
    _resolveIstruzioneValue(istruzione, record) {
        const operazione = Number(istruzione.operazione);

        switch (operazione) {
            case 0: { // TipoOperazione.Set
                return istruzione.valore;
            }

            case 1: { // TipoOperazione.AppendText
                const currentValue = this._getNestedValue(record, istruzione.field) ?? "";
                return String(currentValue) + String(istruzione.valore ?? "");
            }

            case 2: { // TipoOperazione.RemoveText
                //I20-1055: senza distinguere maiuscole e minuscole, come le condizioni. La lista
                //scrive BENESSERE, la regola toglie "benessere": l'azione compariva ma non aveva
                //effetto.
                const currentValue = this._getNestedValue(record, istruzione.field) ?? "";
                const daTogliere = String(istruzione.valore ?? "");
                if (daTogliere === "") {
                    return String(currentValue).trim();
                }
                const testo = new RegExp(daTogliere.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
                return String(currentValue).replace(testo, "").trim();
            }

            default:
                return istruzione.valore;
        }
    },

    /// I20-1278: il parametro "confronto" che sta sotto i parametri di ogni azione sul box, nella
    /// scheda ref e nella selezione multipla. Non e' un campo del record: non va a Istanta. true = il
    /// box rifatto si confronta con quello di prima, come sempre; false = senza confronto.
    PARAMETRO_CONFRONTO: "confronto",
    VALORI_CONFRONTO: ["true", "false"],

    /// I20-1278: il valore di partenza della tendina "confronto" di un'azione: il campo Confronto che
    /// l'azione dichiara nel plugin di agenzia, "true" se non lo dichiara o non si legge.
    confrontoDiBase(struttura) {
        const dichiarato = struttura?.confronto ?? struttura?.Confronto;
        return String(dichiarato == null ? "" : dichiarato).trim().toLowerCase() === "false" ? "false" : "true";
    },

    /// I20-1278: se il confronto va saltato, dai valori delle tendine "confronto" delle azioni
    /// aggiunte: basta un false. Un valore che non si legge vale true, cioe' il confronto si fa.
    confrontoDaSaltare(valori) {
        return (valori || []).some(v => String(v == null ? "" : v).trim().toLowerCase() === "false");
    },
}

module.exports = cambiStrutturali;