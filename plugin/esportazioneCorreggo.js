/*
 * TASK-0dd7fb81: le opzioni dell'esportazione verso Correggo, che l'agenzia accende per cliente nelle
 * Impostazioni (chiave settings del SourceCustomPlugin, sezione esportazioneCorreggo):
 *   - intervalloPagine: il campo Pagine della scheda Esporta, "1-4", "3,7,9" o "1-4,7". PDF, pagine e box
 *     inviati sono solo quelli delle pagine indicate; vuoto, tutto il documento come prima;
 *   - promoAlias: il campo Alias della promo. Compilato, il pacchetto porta "promo": { "promoAlias": ... },
 *     che Istanta rimette nella promo composta dal database; serve a un Correggo esterno alla suite, Correggo4
 *     lo ignora. Vuoto, il pacchetto e' quello di prima.
 *   - pagineNascoste + simboloCensura (I20-1316): con la prima accesa e nella seconda la sigla di un logo
 *     dell'archivio Loghi/Bolli, il campo Pagine nascoste, primo della scheda Esporta. Le pagine indicate vanno
 *     nel PDF e nei dati delle pagine coperte dal simbolo (fondo bianco a pagina intera, simbolo ingrandito in
 *     proporzione e centrato), ma senza i loro box: in Correggo non si tocca nessuna loro referenza. La sigla
 *     sta solo nelle Impostazioni; vuoto il campo, l'export e' quello di prima.
 *   - livelloBollini (IST-462): il nome del livello del documento con i bollini (un cerchio e un testo) che
 *     danno a ogni box il suo alias in Correggo. All'export ogni bollino si lega al box che copre di piu'
 *     (assegnaBollini) e il suo testo viaggia nel box come "Correggo.Alias" dentro itemRefStringfied. Un
 *     bollino che non copre nessun box, che copre due box allo stesso modo o senza testo, e un box con piu'
 *     bollini fermano l'export prima di svuotare. IST-607: lo fermano anche due bollini con lo stesso testo su box
 *     con DNA diverso; un bollino che esce in parte dal suo box no, si segnala (FIP-31) e nel Report Integrita'.
 *     Voce assente o vuota: niente bollini. Correggo.Alias c'e'
 *     sempre nei box esportati verso Correggo, "" senza bollino (TASK-f458dc76, aliasDelBox).
 *   - soloPdf (IST-611): acceso, l'export manda il PDF con la lista dei box vuota: nessun dato delle referenze.
 *     Pagine, alias e pagine nascoste valgono come prima; i controlli sui box (primaria, bollini) non servono.
 *     Con la voce dichiarata, la scheda Esporta la mostra anche come casella fra le opzioni Correggo: e' la
 *     stessa impostazione, e cambiarla la salva su Istanta come dalla schermata Impostazioni (casellaSoloPdf).
 * Valgono solo per il tipo di export Correggo: con gli altri i campi non compaiono e non contano. Il tipo di export
 * Correggo si riconosce dal titolo, non dal codice (TASK-7761b5e1, eCorreggo).
 *
 * Modulo puro, senza dipendenze: l'intervallo lo legge confronti.pagineDellIntervallo, lo stesso dello
 * svuotamento, che il chiamante passa. Usato da ficoProcess e dalla schermata Impostazioni.
 */

const EsportazioneCorreggo = {

    /// TASK-7761b5e1: l'export Correggo si riconosce dal titolo del tipo di export, senza spazi ai lati e in
    /// minuscolo uguale a questo, non dal codice: il codice e' il nome della joboption e si puo' cambiare.
    TITOLO_EXPORT: "correggo",
    SEZIONE: "esportazioneCorreggo",
    TIPO_VOCE: "opzioneExportCorreggo",
    INTERVALLO_PAGINE: "intervalloPagine",
    PROMO_ALIAS: "promoAlias",
    PAGINE_NASCOSTE: "pagineNascoste",
    SIMBOLO_CENSURA: "simboloCensura",
    LIVELLO_BOLLINI: "livelloBollini",
    SOLO_PDF: "soloPdf",

    /// IST-462: la chiave di itemRefStringfied con il testo del bollino del box, accanto a "Correggo.Box".
    CHIAVE_ALIAS: "Correggo.Alias",

    /// Le voci che questa versione del Plugin sa usare.
    /// TASK-fa294d39: la propagazione dei kit maschera non e' una voce: la decide la casella "Esporta solo pilota"
    /// della scheda Esporta (kitProxy.js).
    /// IST-611: soloPdf, acceso/spento.
    VOCI: ["intervalloPagine", "promoAlias", "pagineNascoste", "simboloCensura", "livelloBollini", "soloPdf"],

    /// I20-1316: le voci il cui valore e' un testo, non acceso/spento: la schermata Impostazioni le mostra in un
    /// campo di testo. simboloCensura e' la sigla del logo dell'archivio Loghi/Bolli che copre le pagine nascoste.
    /// IST-462: livelloBollini e' il nome del livello dei bollini.
    VOCI_TESTO: ["simboloCensura", "livelloBollini"],

    /// I20-1316: il nome del livello temporaneo, in cima a tutti, su cui l'export copre le pagine nascoste. Si
    /// cancella appena fatto il PDF; se ne resta uno (InDesign interrotto a meta'), all'export dopo si ricrea pulito.
    LIVELLO_CENSURA: "CENSURA_CORREGGO",

    /// TASK-7761b5e1: vero se il titolo e' quello dell'export Correggo. Uguale, non "contiene"; vuoto o mancante: no.
    eCorreggo(titoloExport) {
        return String(titoloExport == null ? "" : titoloExport).trim().toLowerCase() === this.TITOLO_EXPORT;
    },

    /// Quali campi mostrare nella scheda Esporta: solo per l'export CORREGGO, e solo quelli con la voce
    /// accesa. valoreDi(idSezione, idVoce) e' pluginMiddleware.valoreImpostazione: una voce assente vale spenta.
    opzioniVisibili(titoloExport, valoreDi) {
        const correggo = this.eCorreggo(titoloExport) && typeof valoreDi === "function";
        return {
            intervalloPagine: correggo && valoreDi(this.SEZIONE, this.INTERVALLO_PAGINE) === true,
            promoAlias: correggo && valoreDi(this.SEZIONE, this.PROMO_ALIAS) === true
        };
    },

    /// I20-1316: la sigla del simbolo di censura se il campo Pagine nascoste va mostrato, altrimenti null. Serve
    /// l'export CORREGGO, la voce pagineNascoste accesa e la voce simboloCensura compilata: senza sigla il Plugin
    /// non saprebbe con cosa coprire le pagine, e il campo non compare.
    simboloDiCensura(titoloExport, valoreDi) {
        if (!this.eCorreggo(titoloExport) || typeof valoreDi !== "function"
            || valoreDi(this.SEZIONE, this.PAGINE_NASCOSTE) !== true) {
            return null;
        }
        const sigla = valoreDi(this.SEZIONE, this.SIMBOLO_CENSURA);
        const testo = typeof sigla === "string" ? sigla.trim() : "";
        return testo === "" ? null : testo;
    },

    /// I20-1316: le pagine da coprire, dal testo del campo Pagine nascoste, con le stesse regole del campo Pagine.
    /// Testo vuoto: { pagine: [], errore: null }, cioe' nessuna. Un testo che non e' un intervallo, o una pagina
    /// che il documento non ha, danno l'errore da mostrare all'operatore.
    pagineDaNascondere(testo, nomiPagine, pagineDellIntervallo) {
        const letto = this.pagineDaEsportare(testo, nomiPagine, pagineDellIntervallo);
        return { pagine: letto.errore == null && letto.pagine != null ? letto.pagine : [], errore: letto.errore };
    },

    /// I20-1316: se una pagina, per nome, e' nascosta: va nel PDF coperta, ma senza i suoi box.
    nascondePagina(pagineNascoste, nomePagina) {
        return pagineNascoste != null && pagineNascoste.indexOf(String(nomePagina)) >= 0;
    },

    /// I20-1316: le pagine da coprire nel documento: le nascoste fra quelle che si esportano. Una pagina nascosta
    /// fuori dal campo Pagine non va nel PDF, e non c'e' niente da coprire.
    pagineDaCoprire(pagineNascoste, pagineScelte) {
        return (pagineNascoste || []).filter(nome => this.includePagina(pagineScelte, nome));
    },

    /// I20-1316: il logo del simbolo dalla risposta di Istanta a LoghiBolli/getBySigla, o l'errore da mostrare
    /// all'operatore: { nome, guidId, errore }. Istanta risponde { esito, error, item }, con not_found nell'errore
    /// quando l'archivio Loghi/Bolli non ha quella sigla. Pura.
    logoDelSimbolo(risposta, sigla) {
        const nonTrovato = { nome: null, guidId: null };
        if (risposta == null || typeof risposta !== "object") {
            return Object.assign(nonTrovato, { errore: "Istanta non ha risposto alla richiesta del simbolo di censura «" + sigla + "»" });
        }
        if (risposta.esito !== true) {
            const errore = risposta.error == null ? "" : String(risposta.error);
            if (errore.indexOf("not_found") >= 0) {
                return Object.assign(nonTrovato, { errore: "il simbolo di censura «" + sigla + "» non e' nell'archivio Loghi/Bolli di Istanta: controlla la sigla nelle Impostazioni, sezione Esportazione Correggo" });
            }
            return Object.assign(nonTrovato, { errore: "Istanta non ha restituito il simbolo di censura «" + sigla + "»: " + errore.split("\n")[0] });
        }
        const logo = risposta.item || {};
        if (!logo.nome || !logo.guidId) {
            return Object.assign(nonTrovato, { errore: "il simbolo di censura «" + sigla + "» dell'archivio Loghi/Bolli non ha un file" });
        }
        return { nome: String(logo.nome), guidId: String(logo.guidId), errore: null };
    },

    /// I20-1316: come piazzare il simbolo su una pagina di bounds [y1, x1, y2, x2] (quelli di InDesign), dato il
    /// suo ingombro { larghezza, altezza }: il fattore che lo ingrandisce (o rimpicciolisce) in proporzione finche'
    /// tocca il primo lato della pagina, e l'angolo in alto a sinistra { x, y } che lo centra. Pura.
    simboloCentrato(boundsPagina, ingombro) {
        const larghezzaPagina = boundsPagina[3] - boundsPagina[1];
        const altezzaPagina = boundsPagina[2] - boundsPagina[0];
        const fattore = ingombro != null && ingombro.larghezza > 0 && ingombro.altezza > 0
            ? Math.min(larghezzaPagina / ingombro.larghezza, altezzaPagina / ingombro.altezza)
            : 1;
        const larghezza = (ingombro != null ? ingombro.larghezza : 0) * fattore;
        const altezza = (ingombro != null ? ingombro.altezza : 0) * fattore;
        return {
            fattore: fattore,
            x: boundsPagina[1] + (larghezzaPagina - larghezza) / 2,
            y: boundsPagina[0] + (altezzaPagina - altezza) / 2
        };
    },

    /// Le pagine da esportare, dal testo del campo Pagine e dai nomi delle pagine del documento, nell'ordine
    /// del documento. Testo vuoto: { pagine: null, errore: null }, cioe' tutte. Un testo che non e' un
    /// intervallo, o una pagina che il documento non ha, danno l'errore da mostrare all'operatore.
    /// pagineDellIntervallo e' confronti.pagineDellIntervallo: { pagine: [numeri], errore }.
    pagineDaEsportare(testo, nomiPagine, pagineDellIntervallo) {
        const intero = testo == null ? "" : String(testo).trim();
        if (intero === "") {
            return { pagine: null, errore: null };
        }
        const letto = pagineDellIntervallo(intero);
        if (letto.errore != null) {
            return { pagine: null, errore: letto.errore };
        }
        const nomi = (nomiPagine || []).map(n => String(n));
        const mancanti = letto.pagine.filter(n => nomi.indexOf(String(n)) < 0);
        if (mancanti.length > 0) {
            return { pagine: null, errore: "il documento non ha " + (mancanti.length == 1 ? "la pagina " : "le pagine ") + mancanti.join(", ") };
        }
        const richieste = letto.pagine.map(n => String(n));
        return { pagine: nomi.filter(n => richieste.indexOf(n) >= 0), errore: null };
    },

    /// Se una pagina, per nome, va esportata: con pagine null (campo vuoto) tutte.
    includePagina(pagine, nomePagina) {
        return pagine == null || pagine.indexOf(String(nomePagina)) >= 0;
    },

    /// Il pageRange del PDF di InDesign: i nomi delle pagine separati da virgola, "" per tutto il documento.
    pageRange(pagine) {
        return pagine == null ? "" : pagine.join(",");
    },

    /// La sezione promo del pacchetto: { promoAlias } con l'alias senza spazi ai lati, null senza alias.
    promoDelPacchetto(alias) {
        const testo = alias == null ? "" : String(alias).trim();
        return testo === "" ? null : { promoAlias: testo };
    },

    /// IST-462: il nome del livello dei bollini, se l'export e' CORREGGO e la voce livelloBollini e' compilata;
    /// altrimenti null, e i bollini non si cercano.
    livelloDeiBollini(titoloExport, valoreDi) {
        if (!this.eCorreggo(titoloExport) || typeof valoreDi !== "function") {
            return null;
        }
        const nome = valoreDi(this.SEZIONE, this.LIVELLO_BOLLINI);
        const testo = typeof nome === "string" ? nome.trim() : "";
        return testo === "" ? null : testo;
    },

    /// IST-611: vero se l'export e' CORREGGO e la voce soloPdf e' accesa: si pubblica il PDF con la lista dei box
    /// vuota. Voce assente, spenta o non booleana, o un altro tipo di export: falso, e l'export e' quello di prima.
    soloPdf(titoloExport, valoreDi) {
        return this.eCorreggo(titoloExport) && typeof valoreDi === "function"
            && valoreDi(this.SEZIONE, this.SOLO_PDF) === true;
    },

    /// IST-611: se la casella "Pubblica solo il PDF" della scheda Esporta va mostrata: export CORREGGO e voce soloPdf
    /// dichiarata nelle Impostazioni, accesa o spenta. La casella e' la voce stessa: ne riporta il valore e cambiarla
    /// la salva su Istanta. Voce assente (o non acceso/spento) o un altro tipo di export: niente casella.
    casellaSoloPdf(titoloExport, valoreDi) {
        if (!this.eCorreggo(titoloExport) || typeof valoreDi !== "function") {
            return false;
        }
        const valore = valoreDi(this.SEZIONE, this.SOLO_PDF);
        return valore === true || valore === false;
    },

    /// IST-462: il testo di un bollino, senza spazi ai lati e con a capo e spazi ripetuti ridotti a uno.
    testoDelBollino(testo) {
        return testo == null ? "" : String(testo).replace(/\s+/g, " ").trim();
    },

    /// IST-462: i bollini dagli oggetti del livello dei bollini, pagina per pagina. Ogni elemento e'
    /// { id, pagina, tipo, testo, bounds }, con tipo "gruppo" (cerchio e testo raggruppati), "testo" (una cornice
    /// di testo) o "forma" (un cerchio o un'altra forma senza testo) e bounds [y1, x1, y2, x2] di InDesign.
    /// Un gruppo o un testo sono un bollino; se il loro centro cade dentro una forma della stessa pagina, il
    /// bollino occupa anche quella (cerchio e testo non raggruppati). Una forma che non contiene nessun testo e'
    /// un bollino senza testo. Restituisce [{ id, pagina, testo, bounds }], con tipoInDesign se l'elemento lo porta. Pura.
    bolliniDaElementi(elementi) {
        const tutti = (elementi || []).filter(e => e != null && Array.isArray(e.bounds) && e.bounds.length === 4);
        const forme = tutti.filter(e => e.tipo === "forma");
        const usate = new Set();
        const bollini = [];
        for (const elemento of tutti.filter(e => e.tipo !== "forma")) {
            const centroY = (elemento.bounds[0] + elemento.bounds[2]) / 2;
            const centroX = (elemento.bounds[1] + elemento.bounds[3]) / 2;
            const contenitori = forme.filter(f => String(f.pagina) === String(elemento.pagina)
                && centroY >= f.bounds[0] && centroY <= f.bounds[2] && centroX >= f.bounds[1] && centroX <= f.bounds[3]);
            //La forma piu' piccola che lo contiene: e' il suo cerchio, non un fondo piu' grande.
            contenitori.sort((a, b) => this.area(a.bounds) - this.area(b.bounds));
            let bounds = elemento.bounds.slice();
            if (contenitori.length > 0) {
                const forma = contenitori[0];
                usate.add(forma);
                bounds = [Math.min(bounds[0], forma.bounds[0]), Math.min(bounds[1], forma.bounds[1]),
                    Math.max(bounds[2], forma.bounds[2]), Math.max(bounds[3], forma.bounds[3])];
            }
            bollini.push(this.conTipo({ id: elemento.id, pagina: String(elemento.pagina), testo: this.testoDelBollino(elemento.testo), bounds: bounds }, elemento));
        }
        for (const forma of forme.filter(f => !usate.has(f))) {
            bollini.push(this.conTipo({ id: forma.id, pagina: String(forma.pagina), testo: "", bounds: forma.bounds.slice() }, forma));
        }
        return bollini;
    },

    /// Il bollino con il tipo InDesign dell'oggetto letto (tipoInDesign), se l'elemento lo porta.
    conTipo(bollino, elemento) {
        if (elemento.tipoInDesign != null && elemento.tipoInDesign !== "") {
            bollino.tipoInDesign = String(elemento.tipoInDesign);
        }
        return bollino;
    },

    /// L'area di bounds [y1, x1, y2, x2]; 0 se sono rovesciati o vuoti.
    area(bounds) {
        return Math.max(0, bounds[2] - bounds[0]) * Math.max(0, bounds[3] - bounds[1]);
    },

    /// L'area comune di due bounds [y1, x1, y2, x2], 0 se non si toccano.
    areaComune(a, b) {
        return this.area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);
    },

    /// IST-462: il magnetismo. Ogni bollino si lega al box della sua pagina di cui copre l'area piu' grande.
    /// bollini da bolliniDaElementi; box [{ id, pagina, nome, dna, bounds }], i box con DNA (dna e' il codice
    /// gruppo, o il codice; senza, vale nome). Errori:
    ///   - un bollino senza testo;
    ///   - un bollino che non copre nessun box;
    ///   - un bollino che copre due box allo stesso modo (aree uguali arrotondate al centesimo);
    ///   - un box con piu' di un bollino;
    ///   - IST-607: due bollini con lo stesso testo su box con DNA diverso, anche su pagine diverse. Con lo
    ///     stesso DNA e' lo stesso prodotto ripetuto, e va bene.
    /// IST-607: sbordano sono i bollini legati al loro box che ne escono in parte (bollinoDentroAlBox): non fermano
    /// l'export, si segnalano all'operatore e nel Report Integrita'.
    /// Restituisce { perBox: { idBox: testo }, errori: [testo per l'operatore], sbordano: [{ idBox, pagina, testo,
    /// box }] }: con errori l'export non parte.
    assegnaBollini(bollini, box) {
        const errori = [];
        const legati = new Map();
        const tuttiBox = box || [];
        for (const bollino of bollini || []) {
            const nome = bollino.testo === "" ? "senza testo" : "«" + bollino.testo + "»";
            if (bollino.testo === "") {
                //Il tipo letto in InDesign dice cosa ha trovato il Plugin, se il bollino il testo ce l'ha.
                errori.push("Pag. " + bollino.pagina + ": c'e' un bollino senza testo"
                    + (bollino.tipoInDesign ? " (" + bollino.tipoInDesign + ")" : ""));
                continue;
            }
            const coperti = tuttiBox
                .filter(b => String(b.pagina) === String(bollino.pagina))
                .map(b => ({ box: b, area: this.areaComune(bollino.bounds, b.bounds) }))
                .filter(c => c.area > 0)
                .sort((a, b) => b.area - a.area);
            if (coperti.length === 0) {
                errori.push("Pag. " + bollino.pagina + ": il bollino " + nome + " non copre nessun box");
                continue;
            }
            //Pareggio: le due aree piu' grandi uguali arrotondate al centesimo di punto quadrato.
            if (coperti.length > 1 && Math.round(coperti[0].area * 100) === Math.round(coperti[1].area * 100)) {
                errori.push("Pag. " + bollino.pagina + ": il bollino " + nome + " copre allo stesso modo i box "
                    + coperti[0].box.nome + " e " + coperti[1].box.nome + ", spostalo sul suo box");
                continue;
            }
            const scelto = coperti[0].box;
            if (!legati.has(scelto)) {
                legati.set(scelto, []);
            }
            legati.get(scelto).push(bollino);
        }
        const perBox = {};
        const sbordano = [];
        const perTesto = new Map();
        for (const [scelto, suoi] of legati) {
            if (suoi.length > 1) {
                errori.push("Pag. " + scelto.pagina + ": il box " + scelto.nome + " ha piu' bollini (" + suoi.map(b => b.testo).join(", ") + ")");
                continue;
            }
            const bollino = suoi[0];
            perBox[scelto.id] = bollino.testo;
            if (!this.bollinoDentroAlBox(bollino.bounds, scelto.bounds)) {
                sbordano.push({ idBox: scelto.id, pagina: String(scelto.pagina), testo: bollino.testo, box: scelto.nome });
            }
            if (!perTesto.has(bollino.testo)) {
                perTesto.set(bollino.testo, []);
            }
            perTesto.get(bollino.testo).push(scelto);
        }
        for (const [testo, boxDelTesto] of perTesto) {
            const dna = new Set(boxDelTesto.map(b => String(b.dna != null && b.dna !== "" ? b.dna : b.nome)));
            if (dna.size > 1) {
                errori.push("Il bollino «" + testo + "» e' su prodotti diversi: "
                    + boxDelTesto.map(b => "pag. " + b.pagina + " box " + b.nome).join(", ") + ", ogni prodotto vuole il suo");
            }
        }
        return { perBox: perBox, errori: errori, sbordano: sbordano };
    },

    /// IST-607: vero se il bollino [y1, x1, y2, x2] sta tutto dentro il box, al centesimo di punto come i pareggi.
    bollinoDentroAlBox(bollino, box) {
        const c = v => Math.round(v * 100);
        return c(bollino[0]) >= c(box[0]) && c(bollino[1]) >= c(box[1]) && c(bollino[2]) <= c(box[2]) && c(bollino[3]) <= c(box[3]);
    },

    /// IST-607: l'origine della riga che il Report Integrita' aggiunge al box il cui bollino sborda: come i meta, non
    /// chiede il Fix, perche' il bollino si sposta a mano.
    ORIGINE_BOLLINO: "bollino",

    /// IST-607: i bollini che sbordano, uno per riga, per l'avviso dell'export.
    avvisoBolliniCheSbordano(sbordano) {
        return (sbordano || []).map(s => "Pag. " + s.pagina + ": il bollino «" + s.testo + "» esce in parte dal box " + s.box).join(" · ");
    },

    /// IST-607: la riga del Report Integrita' per il box idBox, se il suo bollino sborda (sbordano da assegnaBollini);
    /// null altrimenti.
    differenzaBollinoCheSborda(sbordano, idBox) {
        const sborda = (sbordano || []).find(s => String(s.idBox) === String(idBox));
        if (sborda == null) {
            return null;
        }
        return {
            label: "Bollino Correggo",
            difference: "il bollino «" + sborda.testo + "» esce in parte dal box: spostalo tutto dentro prima di esportare verso Correggo",
            origine: this.ORIGINE_BOLLINO
        };
    },

    /// TASK-f458dc76: l'alias che il box porta a Correggo, sempre presente. Il testo del bollino legato al box
    /// (aliasDeiBox da assegnaBollini().perBox, per id del box), "" se il box non ha bollino o se i bollini
    /// non si leggono. Correggo4 tratta "" come nessun alias e tiene il codice del box.
    aliasDelBox(aliasDeiBox, idBox) {
        const alias = aliasDeiBox == null ? null : aliasDeiBox[idBox];
        return alias == null ? "" : String(alias);
    },

    /// TASK-d0adc1d8: i campi in cui un servizio Correggo scrive il motivo di un rifiuto, nell'ordine in cui si
    /// cercano. Correggo4 usa errorDetails (ed error_detail, il nome del vecchio handler).
    CAMPI_DEL_MOTIVO: ["errorDetails", "error_detail", "error", "errore", "message"],

    /// TASK-d0adc1d8: la fine dell'export verso Correggo, dalla risposta di Istanta a FicoProcess/esportaMateriale
    /// ({ esito, error, rispostaServizio }). rispostaServizio e' la risposta del servizio Correggo (Correggo4 o un
    /// altro) che Fidelity e Istanta passano cosi' com'e', riuscito o no l'invio; manca con un Istanta o un
    /// Fidelity di prima. Restituisce:
    ///   - risposta: la risposta intera in forma leggibile (rispostaLeggibile), per la console di Utility e il
    ///     file di log; null se non c'e';
    ///   - testo e stile del messaggio finale: riuscito, quello di sempre; fallito, il motivo del servizio
    ///     (CAMPI_DEL_MOTIVO, o il testo se la risposta e' un testo, o la risposta intera se non ne dice uno);
    ///     senza risposta del servizio, l'errore di Istanta come prima;
    ///   - versione e link, solo a invio riuscito: un Correggo esterno risponde { result: true, versione, link }.
    ///     versione e' un intero (il PDF si rinomina con _vN), link un testo non vuoto (il popup di esportazione
    ///     riuscita lo mostra); null se mancano o non sono di quel tipo, come con Correggo4.
    /// E' il punto in cui leggere altri dettagli della risposta da mostrare a fine export.
    esitoDellInvio(objResult) {
        const esito = objResult != null && objResult.esito === true;
        const servizio = objResult == null ? null : objResult.rispostaServizio;
        const risposta = EsportazioneCorreggo.rispostaLeggibile(servizio);

        if (esito) {
            const dettagli = servizio != null && typeof servizio === "object" ? servizio : {};
            const versione = Number.isInteger(dettagli.versione) ? dettagli.versione : null;
            const link = typeof dettagli.link === "string" && dettagli.link.trim() !== "" ? dettagli.link.trim() : null;
            return {
                risposta: risposta,
                testo: "Code FIP-14 Pubblicazione correggo avvenuta!",
                stile: "success",
                versione: versione,
                link: link,
            };
        }

        let motivo = null;
        if (typeof servizio === "string") {
            motivo = servizio.trim() !== "" ? servizio : null;
        }
        else if (servizio != null && typeof servizio === "object") {
            const campo = EsportazioneCorreggo.CAMPI_DEL_MOTIVO.find(c => typeof servizio[c] === "string" && servizio[c].trim() !== "");
            motivo = campo != null ? servizio[campo] : risposta;
        }
        if (motivo == null) {
            motivo = objResult == null ? null : objResult.error;
        }
        return { risposta: risposta, testo: "Code FIP-14 Errore: " + motivo, stile: "error", versione: null, link: null };
    },

    /// IST-611: quanti caratteri al massimo per riga dell'indirizzo nel popup di esportazione riuscita. In UXP un
    /// testo senza spazi non va a capo da solo: l'indirizzo lo spezza linkDelPopup.
    LARGHEZZA_RIGA_LINK: 40,

    /// IST-611: come mostrare nel popup di esportazione riuscita il link di un Correggo esterno. Puo' essere il solo
    /// indirizzo, oppure un messaggio con righe separate da <br> e l'indirizzo (http:// o https://, anche con spazi e
    /// backslash di un percorso Windows) in fondo a una riga. Restituisce:
    ///   - righeMessaggio: il messaggio per intero, una riga per ogni <br>, senza i <br> e con gli spazi ripetuti
    ///     ridotti a uno; la riga con l'indirizzo ha il testo che lo precede su una riga e l'indirizzo spezzato come
    ///     righeIndirizzo (in UXP un testo senza spazi non va a capo da solo e uscirebbe dal popup);
    ///   - indirizzo: l'indirizzo per intero, o null se il messaggio non ne ha uno;
    ///   - righeIndirizzo: l'indirizzo spezzato in righe di al massimo LARGHEZZA_RIGA_LINK caratteri, tagliate di
    ///     preferenza dopo / o \; rimesse insieme danno l'indirizzo esatto. Vuoto senza indirizzo;
    ///   - TASK-70aa4679: indirizzi: tutti gli indirizzi del messaggio, nell'ordine, ognuno { indirizzo, righe } con le
    ///     righe come righeIndirizzo. Un indirizzo va dall'http alla fine della riga o all'http seguente, cosi' gli
    ///     spazi di un percorso Windows restano dentro. Il popup li mostra sotto "Link utili:", ognuno col suo
    ///     "Copia". indirizzo e righeIndirizzo sono quelli del primo;
    ///   - daCopiare: cosa copia "Copia tutto" (TASK-70aa4679): il messaggio intero, una riga per ogni <br>, senza i
    ///     <br>, con gli spazi ripetuti del testo ridotti a uno e ogni indirizzo intero com'e' arrivato.
    /// Pura.
    linkDelPopup(testo, larghezza = this.LARGHEZZA_RIGA_LINK) {
        const pezzi = String(testo == null ? "" : testo).split(/<br\s*\/?>/i).map(r => r.trim()).filter(r => r !== "");
        const righeMessaggio = [];
        const righeTesto = [];
        const indirizzi = [];
        for (const pezzo of pezzi) {
            const inizi = [];
            const cerca = /https?:\/\//ig;
            let trovato;
            while ((trovato = cerca.exec(pezzo)) !== null) {
                inizi.push(trovato.index);
            }
            if (inizi.length === 0) {
                const riga = pezzo.replace(/\s+/g, " ");
                righeMessaggio.push(riga);
                righeTesto.push(riga);
                continue;
            }
            const prima = pezzo.substring(0, inizi[0]).replace(/\s+/g, " ").trim();
            if (prima !== "") {
                righeMessaggio.push(prima);
            }
            const diQuestaRiga = [];
            inizi.forEach((inizio, i) => {
                const indirizzo = pezzo.substring(inizio, i + 1 < inizi.length ? inizi[i + 1] : pezzo.length).trim();
                const righe = this.spezzaIndirizzo(indirizzo, larghezza);
                indirizzi.push({ indirizzo: indirizzo, righe: righe });
                diQuestaRiga.push(indirizzo);
                righe.forEach(r => righeMessaggio.push(r));
            });
            righeTesto.push((prima !== "" ? prima + " " : "") + diQuestaRiga.join(" "));
        }
        return {
            righeMessaggio: righeMessaggio,
            indirizzi: indirizzi,
            indirizzo: indirizzi.length > 0 ? indirizzi[0].indirizzo : null,
            righeIndirizzo: indirizzi.length > 0 ? indirizzi[0].righe : [],
            daCopiare: righeTesto.join("\n")
        };
    },

    /// IST-611: l'indirizzo in righe di al massimo larghezza caratteri. Ogni riga finisce di preferenza dopo l'ultima
    /// / o \ che cade nella seconda meta' della riga; se non ce n'e', a larghezza caratteri. Pura.
    spezzaIndirizzo(indirizzo, larghezza = this.LARGHEZZA_RIGA_LINK) {
        const max = Number.isInteger(larghezza) && larghezza > 1 ? larghezza : this.LARGHEZZA_RIGA_LINK;
        const righe = [];
        let resto = String(indirizzo == null ? "" : indirizzo);
        while (resto.length > max) {
            const pezzo = resto.substring(0, max);
            const separatore = Math.max(pezzo.lastIndexOf("/"), pezzo.lastIndexOf("\\"));
            const taglio = separatore >= Math.floor(max / 2) ? separatore + 1 : max;
            righe.push(resto.substring(0, taglio));
            resto = resto.substring(taglio);
        }
        if (resto !== "") {
            righe.push(resto);
        }
        return righe;
    },

    /// TASK-d0adc1d8: la risposta del servizio Correggo da leggere in console, al posto del JSON grezzo: i campi uno
    /// dopo l'altro, "nome: valore" separati da " · ", tutti, anche quelli vuoti ("nome:"). Un campo che contiene un
    /// oggetto o un elenco resta in JSON; una risposta di solo testo resta com'e'. null senza risposta.
    rispostaLeggibile(servizio) {
        if (servizio == null) {
            return null;
        }
        if (typeof servizio !== "object" || Array.isArray(servizio)) {
            return typeof servizio === "string" ? servizio : JSON.stringify(servizio);
        }
        return Object.keys(servizio).map(function (nome) {
            const valore = servizio[nome];
            const testo = valore == null ? "" : (typeof valore === "object" ? JSON.stringify(valore) : String(valore));
            return testo === "" ? nome + ":" : nome + ": " + testo;
        }).join(" · ");
    },

    /// TASK-d0adc1d8: il nome del PDF esportato con la versione che Correggo ha restituito: "nome.pdf" con 3 diventa
    /// "nome_v3.pdf". Un _vN gia' in fondo al nome si sostituisce, non si accoda: dopo un export ripetuto il nome
    /// porta la versione nuova. L'estensione resta com'e', maiuscole comprese.
    nomeConVersione(nomeFile, versione) {
        const nome = String(nomeFile);
        const punto = nome.lastIndexOf(".");
        const estensione = punto > 0 ? nome.slice(punto) : "";
        const base = (punto > 0 ? nome.slice(0, punto) : nome).replace(/_v\d+$/, "");
        return base + "_v" + versione + estensione;
    }
};

module.exports = EsportazioneCorreggo;
