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
 *     bollini fermano l'export prima di svuotare. Voce assente o vuota: niente bollini. Correggo.Alias c'e'
 *     sempre nei box esportati verso Correggo, "" senza bollino (TASK-f458dc76, aliasDelBox).
 * Valgono solo per il tipo di export CORREGGO: con gli altri i campi non compaiono e non contano.
 *
 * Modulo puro, senza dipendenze: l'intervallo lo legge confronti.pagineDellIntervallo, lo stesso dello
 * svuotamento, che il chiamante passa. Usato da ficoProcess e dalla schermata Impostazioni.
 */

const EsportazioneCorreggo = {

    CODICE_EXPORT: "CORREGGO",
    SEZIONE: "esportazioneCorreggo",
    TIPO_VOCE: "opzioneExportCorreggo",
    INTERVALLO_PAGINE: "intervalloPagine",
    PROMO_ALIAS: "promoAlias",
    PAGINE_NASCOSTE: "pagineNascoste",
    SIMBOLO_CENSURA: "simboloCensura",
    LIVELLO_BOLLINI: "livelloBollini",

    /// IST-462: la chiave di itemRefStringfied con il testo del bollino del box, accanto a "Correggo.Box".
    CHIAVE_ALIAS: "Correggo.Alias",

    /// Le voci che questa versione del Plugin sa usare.
    VOCI: ["intervalloPagine", "promoAlias", "pagineNascoste", "simboloCensura", "livelloBollini"],

    /// I20-1316: le voci il cui valore e' un testo, non acceso/spento: la schermata Impostazioni le mostra in un
    /// campo di testo. simboloCensura e' la sigla del logo dell'archivio Loghi/Bolli che copre le pagine nascoste.
    /// IST-462: livelloBollini e' il nome del livello dei bollini.
    VOCI_TESTO: ["simboloCensura", "livelloBollini"],

    /// I20-1316: il nome del livello temporaneo, in cima a tutti, su cui l'export copre le pagine nascoste. Si
    /// cancella appena fatto il PDF; se ne resta uno (InDesign interrotto a meta'), all'export dopo si ricrea pulito.
    LIVELLO_CENSURA: "CENSURA_CORREGGO",

    /// Quali campi mostrare nella scheda Esporta: solo per l'export CORREGGO, e solo quelli con la voce
    /// accesa. valoreDi(idSezione, idVoce) e' pluginMiddleware.valoreImpostazione: una voce assente vale spenta.
    opzioniVisibili(codiceExport, valoreDi) {
        const correggo = codiceExport === this.CODICE_EXPORT && typeof valoreDi === "function";
        return {
            intervalloPagine: correggo && valoreDi(this.SEZIONE, this.INTERVALLO_PAGINE) === true,
            promoAlias: correggo && valoreDi(this.SEZIONE, this.PROMO_ALIAS) === true
        };
    },

    /// I20-1316: la sigla del simbolo di censura se il campo Pagine nascoste va mostrato, altrimenti null. Serve
    /// l'export CORREGGO, la voce pagineNascoste accesa e la voce simboloCensura compilata: senza sigla il Plugin
    /// non saprebbe con cosa coprire le pagine, e il campo non compare.
    simboloDiCensura(codiceExport, valoreDi) {
        if (codiceExport !== this.CODICE_EXPORT || typeof valoreDi !== "function"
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
    livelloDeiBollini(codiceExport, valoreDi) {
        if (codiceExport !== this.CODICE_EXPORT || typeof valoreDi !== "function") {
            return null;
        }
        const nome = valoreDi(this.SEZIONE, this.LIVELLO_BOLLINI);
        const testo = typeof nome === "string" ? nome.trim() : "";
        return testo === "" ? null : testo;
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
    /// bollini da bolliniDaElementi; box [{ id, pagina, nome, bounds }], i box con DNA. Errori:
    ///   - un bollino senza testo;
    ///   - un bollino che non copre nessun box;
    ///   - un bollino che copre due box allo stesso modo (aree uguali arrotondate al centesimo);
    ///   - un box con piu' di un bollino.
    /// Restituisce { perBox: { idBox: testo }, errori: [testo per l'operatore] }: con errori l'export non parte.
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
            legati.get(scelto).push(bollino.testo);
        }
        const perBox = {};
        for (const [scelto, testi] of legati) {
            if (testi.length > 1) {
                errori.push("Pag. " + scelto.pagina + ": il box " + scelto.nome + " ha piu' bollini (" + testi.join(", ") + ")");
                continue;
            }
            perBox[scelto.id] = testi[0];
        }
        return { perBox: perBox, errori: errori };
    },

    /// TASK-f458dc76: l'alias che il box porta a Correggo, sempre presente. Il testo del bollino legato al box
    /// (aliasDeiBox da assegnaBollini().perBox, per id del box), "" se il box non ha bollino o se i bollini
    /// non si leggono. Correggo4 tratta "" come nessun alias e tiene il codice del box.
    aliasDelBox(aliasDeiBox, idBox) {
        const alias = aliasDeiBox == null ? null : aliasDeiBox[idBox];
        return alias == null ? "" : String(alias);
    }
};

module.exports = EsportazioneCorreggo;
