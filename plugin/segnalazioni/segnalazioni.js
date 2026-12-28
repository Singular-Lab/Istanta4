/*
 * I20-1029: le segnalazioni di impaginazione nel documento. Ogni box ne ha al piu' un bollino:
 * vuoto, colorato con la gravita' peggiore, con tutte le segnalazioni nell'etichetta (il formato
 * sta in etichetta.js, qui accanto).
 *
 * Il documento e' il registro: le segnalazioni sopravvivono alla chiusura del Plugin e di
 * InDesign, viaggiano con il file, e si rileggono da qualunque flusso le abbia prodotte.
 *
 * Non richiede InDesign: lavora sugli oggetti che riceve, e disegna il bollino con
 * Utility.addBollinoCustom, globale di indexNew come per gli altri moduli. Cosi' si carica sotto
 * Node e si prova con oggetti finti.
 */

const etichettaSegnalazioni = require('./etichetta');

//In alto a sinistra, dove il bollino stava gia' prima del I20-1029.
const POSIZIONE_BOLLINO = 0;

//Gli elementi di una collezione di InDesign (length e item(i)) o di un array, come array.
function elenco(collezione) {
    if (collezione == null) {
        return [];
    }
    if (Array.isArray(collezione)) {
        return collezione;
    }
    const elementi = [];
    const quanti = collezione.length || 0;
    for (let i = 0; i < quanti; i++) {
        elementi.push(typeof collezione.item === "function" ? collezione.item(i) : collezione[i]);
    }
    return elementi;
}

const Segnalazioni = {

    POSIZIONE_BOLLINO: POSIZIONE_BOLLINO,

    /// I bollini di segnalazioni dentro un box (di norma uno solo).
    /// I20-1056: l'elenco si legge una volta: in UXP ogni lettura di allPageItems lo rifa'
    /// interrogando InDesign, e nella condizione del ciclo lo si rifaceva a ogni giro.
    bolliniDelBox(box) {
        const elementi = box != null ? box.allPageItems : null;
        if (elementi == null) {
            return [];
        }
        const trovati = [];
        for (let i = 0; i < elementi.length; i++) {
            const elemento = elementi[i];
            if (elemento != null && etichettaSegnalazioni.eDiSegnalazioni(elemento.label)) {
                trovati.push(elemento);
            }
        }
        return trovati;
    },

    /// Lotto 4: la voce di un bollino di prima del I20-1029, o null se l'ovale non lo e'. Il
    /// bollino vecchio e' un ovale senza etichetta con dentro un riquadro di testo; il colore
    /// dice la gravita'. Un ovale che non si legge non e' un bollino.
    _voceBollinoVecchio(ovale) {
        try {
            if (ovale == null || ovale.label || ovale.textFrames == null || !(ovale.textFrames.length > 0)) {
                return null;
            }
            const riquadro = ovale.textFrames.item(0);
            //La storia intera: il riquadro ne mostra solo la parte che ci sta.
            const testo = riquadro.parentStory != null ? riquadro.parentStory.contents : riquadro.contents;
            const colore = ovale.fillColor != null ? ovale.fillColor.name : null;
            return etichettaSegnalazioni.daBollinoVecchio(testo, colore);
        }
        catch (e) {
            return null;
        }
    },

    /// Lotto 4: i bollini vecchi di un box, con la loro voce. Solo gli ovali figli diretti del
    /// gruppo, dove addBollinoCustom li metteva: gli ovali della grafica stanno dentro il box.
    bolliniVecchiDelBox(box) {
        const trovati = [];
        elenco(box != null ? box.ovals : null).forEach(ovale => {
            const voce = Segnalazioni._voceBollinoVecchio(ovale);
            if (voce != null) {
                trovati.push({ ovale: ovale, voce: voce });
            }
        });
        return trovati;
    },

    /// Le segnalazioni di un box: quelle del bollino e, dal lotto 4, quelle dei bollini vecchi,
    /// senza doppioni. Una lista vuota se non ne ha.
    leggiDalBox(box) {
        const voci = [];
        Segnalazioni.bolliniDelBox(box).forEach(bollino => {
            (etichettaSegnalazioni.leggi(bollino.label) || []).forEach(voce => voci.push(voce));
        });
        Segnalazioni.bolliniVecchiDelBox(box).forEach(vecchio => voci.push(vecchio.voce));
        return etichettaSegnalazioni.senzaDoppioni(voci);
    },

    /// Toglie dal box il suo bollino di segnalazioni, se c'e', e dal lotto 4 anche i bollini
    /// vecchi. Serve prima di rifare un box: le segnalazioni vecchie non valgono piu', e il
    /// bollino nuovo non deve sommarsi al vecchio.
    togliDalBox(box) {
        //I20-1043: ogni scrittura dei bollini passa da qui (applicaAlBox, i due Risolvi, il box
        //rifatto): il riepilogo del tracciato non vale piu'.
        Segnalazioni.invalidaRiepilogoTracciato();
        Segnalazioni.bolliniDelBox(box).concat(Segnalazioni.bolliniVecchiDelBox(box).map(vecchio => vecchio.ovale)).forEach(bollino => {
            try {
                bollino.remove();
            }
            catch (e) {
                console.warn("Bollino di segnalazioni non rimosso:", e);
            }
        });
        return box;
    },

    /// Scrive le segnalazioni del box nel suo bollino: toglie quello che c'era e ne disegna uno
    /// vuoto, del colore della gravita' peggiore, con tutte le voci nell'etichetta. Senza voci non
    /// tocca niente: impaginaBox chiude le segnalazioni due volte, e la seconda arriva vuota.
    /// Restituisce il box, che addBollinoCustom regruppa: va usato quello restituito.
    applicaAlBox(box, voci) {
        if (box == null || !Array.isArray(voci) || voci.length === 0) {
            return box;
        }

        Segnalazioni.togliDalBox(box);

        const colore = etichettaSegnalazioni.colore(etichettaSegnalazioni.gravitaPeggiore(voci));
        const risultato = Utility.addBollinoCustom(box, "", colore, null, POSIZIONE_BOLLINO, null, false, etichettaSegnalazioni.scrivi(voci));
        return risultato != null ? risultato : box;
    },

    /// IST-631: le voci del bollino dopo un cambio foto: quelle con uno dei codici delle segnalazioni sul
    /// nome della foto (codiciFoto, per Edro21 PSD-01) si tolgono e al loro posto vanno quelle ricalcolate
    /// sulle foto di adesso (vociFoto); le altre restano com'erano. cambiate e' false quando le voci sono
    /// le stesse di prima, in qualunque ordine: allora il bollino non si riscrive.
    vociConFotoAggiornate(voci, codiciFoto, vociFoto) {
        const attuali = (Array.isArray(voci) ? voci : []).filter(v => v != null);
        const codici = (Array.isArray(codiciFoto) ? codiciFoto : []).filter(c => typeof c === "string" && c !== "");
        const ricalcolate = (Array.isArray(vociFoto) ? vociFoto : []).filter(v => v != null && codici.indexOf(v.c) >= 0);
        const nuove = etichettaSegnalazioni.senzaDoppioni(attuali.filter(v => codici.indexOf(v.c) < 0).concat(ricalcolate));
        return { voci: nuove, cambiate: !Segnalazioni.stesseVoci(attuali, nuove) };
    },

    /// IST-664: se due elenchi di voci del bollino sono le stesse segnalazioni, in qualunque ordine e
    /// senza contare i doppioni: stessa gravita', stesso codice, stesso testo.
    stesseVoci(a, b) {
        const chiavi = elenco => etichettaSegnalazioni.senzaDoppioni((Array.isArray(elenco) ? elenco : []).filter(v => v != null))
            .map(v => JSON.stringify([v.g, v.c || null, v.t || ""])).sort();
        const prima = chiavi(a);
        const dopo = chiavi(b);
        return prima.length === dopo.length && prima.every((chiave, i) => chiave === dopo[i]);
    },

    /// L3: delle voci ricalcolate (vociCandidate) solo quelle che il bollino ha gia' (vociBollino):
    /// stessa gravita', stesso codice, stesso testo. Fuori dall'impaginazione le segnalazioni si tolgono
    /// soltanto, e una voce nuova non entra.
    vociGiaNelBollino(vociBollino, vociCandidate) {
        const presenti = (Array.isArray(vociBollino) ? vociBollino : []).filter(v => v != null);
        return (Array.isArray(vociCandidate) ? vociCandidate : [])
            .filter(v => v != null && presenti.some(p => Segnalazioni.stesseVoci([p], [v])));
    },

    /// L4: toglie dal bollino del box le voci con uno dei codici dati che non sono fra quelle ancora vere
    /// (vociAncoraVere); le altre voci restano. Fuori dall'impaginazione le segnalazioni si tolgono
    /// soltanto: una voce ancora vera che il bollino non ha non entra. Come aggiornaVociFoto restituisce
    /// { box, cambiate }, e il box va preso da quello restituito.
    togliVociNonPiuVere(box, codici, vociAncoraVere) {
        const daTenere = Segnalazioni.vociGiaNelBollino(Segnalazioni.leggiDalBox(box), vociAncoraVere);
        return Segnalazioni.aggiornaVociFoto(box, codici, daTenere);
    },

    /// L4: il codice degli stili di carattere che mancano nel documento (testoTag.js).
    CODICE_STILI_MANCANTI: "TTG-01",

    /// L4: di una voce TTG-01 il campo (la prima parte dell'etichetta del riquadro) e gli stili mancanti
    /// che nomina, oppure null. Il campo e' "" se la voce non lo dice.
    stiliMancantiDellaVoce(voce) {
        if (voce == null || voce.c !== Segnalazioni.CODICE_STILI_MANCANTI) {
            return null;
        }
        const trovato = /^Code TTG-01 Stili di carattere non trovati nel documento: (.*?)(?: \(campo ([^()]*)\))?$/.exec(String(voce.t || ""));
        if (trovato == null) {
            return null;
        }
        return { campo: trovato[2] || "", stili: trovato[1].split(", ").filter(s => s !== "") };
    },

    /// L4: il codice della foto non trovata (FotoPlacer.segnalazioneFotoNonTrovata).
    CODICE_FOTO_NON_TROVATA: "FNF-01",

    /// L4: la foto che una voce FNF-01 dice non trovata, o null.
    fotoDellaVoceNonTrovata(voce) {
        if (voce == null || voce.c !== Segnalazioni.CODICE_FOTO_NON_TROVATA) {
            return null;
        }
        const trovato = /^Code FNF-01 Foto (.+?) non trovata/.exec(String(voce.t || ""));
        return trovato != null ? trovato[1] : null;
    },

    /// L4: i nomi dei file collegati ai riquadri delle foto primarie e secondarie del box. eFotoDelBox
    /// dice dall'etichetta se un riquadro e' una foto del box (SchermataSegnalazioni.eFotoDelBox). Un
    /// riquadro foto senza immagine o senza collegamento da' "": e' una foto che manca. Non lancia: un
    /// riquadro che non si legge si salta.
    nomiFotoInPagina(box, eFotoDelBox) {
        const nomi = [];
        if (box == null || typeof eFotoDelBox !== "function") {
            return nomi;
        }
        elenco(box.allPageItems).forEach(elemento => {
            try {
                if (elemento == null || !eFotoDelBox(elemento.label)) {
                    return;
                }
                const grafiche = elenco(elemento.graphics);
                const link = grafiche.length > 0 && grafiche[0] != null ? grafiche[0].itemLink : null;
                nomi.push(link != null && typeof link.name === "string" ? link.name : "");
            }
            catch (e) {
                //Il riquadro che non si legge non dice niente sulle foto del box.
            }
        });
        return nomi;
    },

    /// L4: delle voci sul nome delle foto del bollino (FNF-01 e i codiciPersonalizzati, per Edro21 la
    /// PSD-01) quelle ancora vere con le foto che il box ha in pagina (nomiInPagina):
    /// - la FNF-01 di una foto resta se nessun riquadro del box e' collegato a quella foto e il box ha
    ///   ancora un riquadro foto con il segnaposto (eSegnaposto: nome => bool) o senza immagine; senza
    ///   eSegnaposto ogni riquadro puo' esserlo, e la voce resta;
    /// - una personalizzata resta se la produce (valutaNome: nome => voci) una foto in pagina o una foto
    ///   ancora non trovata, che il dato del box vuole anche se in pagina c'e' il segnaposto.
    /// I nomi si confrontano senza le maiuscole.
    vociFotoAncoraVere(voci, codiciPersonalizzati, nomiInPagina, valutaNome, eSegnaposto = null) {
        const attuali = (Array.isArray(voci) ? voci : []).filter(v => v != null);
        const minuscolo = n => String(n == null ? "" : n).toLowerCase();
        const nomiDelBox = (Array.isArray(nomiInPagina) ? nomiInPagina : []).filter(n => typeof n === "string");
        const inPagina = nomiDelBox.filter(n => n !== "").map(minuscolo);
        const fotoMancanti = nomiDelBox.some(n => n === "" || typeof eSegnaposto !== "function" || eSegnaposto(n));
        const nonTrovateVere = attuali.filter(v => {
            const foto = Segnalazioni.fotoDellaVoceNonTrovata(v);
            return foto != null && fotoMancanti && inPagina.indexOf(minuscolo(foto)) < 0;
        });
        const codici = (Array.isArray(codiciPersonalizzati) ? codiciPersonalizzati : []).filter(c => typeof c === "string" && c !== "");
        if (codici.length === 0 || typeof valutaNome !== "function") {
            return nonTrovateVere;
        }
        const nomi = nomiDelBox.filter(n => n !== "").concat(nonTrovateVere.map(v => Segnalazioni.fotoDellaVoceNonTrovata(v)));
        const prodotte = [];
        nomi.forEach(nome => {
            (valutaNome(nome) || []).forEach(v => { if (v != null && codici.indexOf(v.c) >= 0) prodotte.push(v); });
        });
        return nonTrovateVere.concat(attuali.filter(v => codici.indexOf(v.c) >= 0 && prodotte.some(p => Segnalazioni.stesseVoci([p], [v]))));
    },

    /// L4: dopo un'operazione che ripiazza le foto del box fuori dall'impaginazione (ricollega foto
    /// massivo, "Aggiorna" delle foto cambiate, cambio foto della scheda) toglie dal bollino la FNF-01 e
    /// le personalizzate sul nome delle foto (pluginMiddleware; Edro21: PSD-01) che con le foto in pagina
    /// non valgono piu' (vociFotoAncoraVere). Non ne aggiunge. eFotoDelBox: SchermataSegnalazioni.eFotoDelBox.
    /// soloFotoNonTrovate: solo la FNF-01, per il cambio foto della scheda, dove le personalizzate le
    /// ricalcola gia' il dato (IST-631). Restituisce { box, cambiate }; non lancia: in caso di errore il
    /// box resta com'e'.
    togliVociFotoNonPiuVere(box, eFotoDelBox, soloFotoNonTrovate = false) {
        try {
            if (box == null || !box.isValid) {
                return { box: box, cambiate: false };
            }
            const middleware = typeof pluginMiddleware !== "undefined" ? pluginMiddleware : null;
            const regole = !soloFotoNonTrovate && middleware != null && typeof middleware.getSegnalazioniPersonalizzate === "function"
                ? middleware.getSegnalazioniPersonalizzate() : [];
            const codiciPersonalizzati = (regole || []).filter(r => r != null && r.campo === "nomeFoto" && typeof r.codice === "string" && r.codice !== "").map(r => r.codice);
            const valutaNome = nome => middleware != null && typeof middleware.segnalazioniPersonalizzate === "function"
                ? middleware.segnalazioniPersonalizzate("nomeFoto", nome).map(s => etichettaSegnalazioni.daSegnalazione({ msg: s.testo, typeMessage: s.gravita }))
                : [];
            const eSegnaposto = middleware != null && typeof middleware.eSegnapostoFoto === "function"
                ? nome => middleware.eSegnapostoFoto(nome) : null;
            const ancoraVere = Segnalazioni.vociFotoAncoraVere(Segnalazioni.leggiDalBox(box), codiciPersonalizzati,
                Segnalazioni.nomiFotoInPagina(box, eFotoDelBox), valutaNome, eSegnaposto);
            return Segnalazioni.togliVociNonPiuVere(box, [Segnalazioni.CODICE_FOTO_NON_TROVATA].concat(codiciPersonalizzati), ancoraVere);
        }
        catch (e) {
            console.error("Code SGN-26 Segnalazioni sulle foto del box non ricontrollate: " + e);
            return { box: box, cambiate: false };
        }
    },

    /// IST-661: i codici delle segnalazioni personalizzate sui campi del record (le regole tranne quelle
    /// su nomeFoto, che ricalcola il cambio foto) che sul record di adesso non scattano piu'. valuta e'
    /// pluginMiddleware.segnalazioniPersonalizzate: (campo, valore) => [{ testo, gravita }]. Si guarda
    /// solo il codice, non il testo: serve a togliere dal bollino, mai ad aggiungere, perche' le
    /// segnalazioni nascono soltanto all'impaginazione. Una regola senza codice non si ritrova nel
    /// bollino e non conta. Senza record nessuno: senza il dato non si toglie niente.
    codiciPersonalizzatiSpenti(regole, record, valuta) {
        if (record == null || typeof valuta !== "function") {
            return [];
        }
        const sulRecord = (Array.isArray(regole) ? regole : [])
            .filter(r => r != null && typeof r.campo === "string" && r.campo !== "" && r.campo !== "nomeFoto"
                && typeof r.codice === "string" && r.codice !== "");
        const accesi = new Set();
        [...new Set(sulRecord.map(r => r.campo))].forEach(campo => {
            (valuta(campo, record[campo]) || []).forEach(s => {
                const codice = etichettaSegnalazioni.codice(s != null ? s.testo : null);
                if (codice != null) {
                    accesi.add(codice);
                }
            });
        });
        return [...new Set(sulRecord.map(r => r.codice))].filter(codice => !accesi.has(codice));
    },

    /// IST-631: scrive nel bollino del box le segnalazioni sul nome delle foto ricalcolate dopo un cambio
    /// foto (vociConFotoAggiornate). Se non cambia niente il box non si tocca; se non resta nessuna voce
    /// il bollino sparisce; altrimenti si ridisegna, e il box va preso da quello restituito.
    /// IST-661: con vociFoto vuoto toglie soltanto le voci dei codici dati (codiciPersonalizzatiSpenti).
    /// Restituisce { box, cambiate }: tolto l'ultimo bollino il box e' lo stesso, ma le voci sono cambiate,
    /// e chi le mostra (l'elenco della scheda ref) le deve rileggere.
    aggiornaVociFoto(box, codiciFoto, vociFoto) {
        const esito = Segnalazioni.vociConFotoAggiornate(Segnalazioni.leggiDalBox(box), codiciFoto, vociFoto);
        if (!esito.cambiate) {
            return { box: box, cambiate: false };
        }
        if (esito.voci.length === 0) {
            return { box: Segnalazioni.togliDalBox(box), cambiate: true };
        }
        return { box: Segnalazioni.applicaAlBox(box, esito.voci), cambiate: true };
    },

    /// Lotto 2, "Risolvi": toglie dal box la segnalazione in posizione indice, nell'ordine in cui
    /// leggiDalBox le restituisce. Se ne restano, il bollino si ridisegna con quelle e con il
    /// colore della gravita' che resta; se non ne resta nessuna, il bollino sparisce.
    /// Un box con bollini vecchi passa cosi' al formato nuovo (lotto 4): applicaAlBox li toglie
    /// tutti e le voci rimaste, anche quelle vecchie, finiscono nell'unico bollino nuovo.
    /// Restituisce il box: ridisegnare il bollino lo regruppa.
    risolviVoce(box, indice) {
        const voci = Segnalazioni.leggiDalBox(box);
        if (!(indice >= 0 && indice < voci.length)) {
            return box;
        }

        Segnalazioni._allaRisoluzione(box, [voci[indice]]);
        const restanti = etichettaSegnalazioni.senzaVoce(voci, indice);
        if (restanti.length === 0) {
            return Segnalazioni.togliDalBox(box);
        }
        return Segnalazioni.applicaAlBox(box, restanti);
    },

    /// Lotto 2, "Risolvi tutte": il box resta senza segnalazioni e senza bollino.
    risolviTutte(box) {
        Segnalazioni._allaRisoluzione(box, null);
        return Segnalazioni.togliDalBox(box);
    },

    /// I20-1204: risolvere una CSF-30 vuol dire che l'elemento da posizionare a mano e' a posto, e
    /// torna al 100% di opacita' (CssFramework.elementiPosizionati). voci null: tutte quelle del box.
    /// Senza CssFramework (sotto Node) non fa niente, e un errore non ferma la risoluzione.
    _allaRisoluzione(box, voci) {
        try {
            if (typeof CssFramework === "undefined" || CssFramework == null || typeof CssFramework.elementiPosizionati !== "function") {
                return;
            }
            CssFramework.elementiPosizionati(box, voci != null ? voci : Segnalazioni.leggiDalBox(box));
        }
        catch (e) {
            console.warn("Code SGN-16 Elementi da posizionare non riportati al 100%:", e);
        }
    },

    /// I20-1126: nasconde (visibili false) o mostra i bollini di segnalazioni del documento, nuovi
    /// e vecchi, senza toglierli: con le segnalazioni disattivate non si vedono nelle pagine, e
    /// riattivandole ricompaiono. Un bollino sta sia nel suo box sia, con allPageItems, nel gruppo
    /// che lo contiene: si conta una volta. Restituisce quanti bollini ha toccato.
    mostraBolliniDelDocumento(documento, visibili) {
        const toccati = new Set();
        Segnalazioni.leggiDocumento(documento).forEach(lettura => {
            Segnalazioni.bolliniDelBox(lettura.box)
                .concat(Segnalazioni.bolliniVecchiDelBox(lettura.box).map(vecchio => vecchio.ovale))
                .forEach(bollino => {
                    if (toccati.has(bollino)) {
                        return;
                    }
                    try {
                        bollino.visible = visibili === true;
                        toccati.add(bollino);
                    }
                    catch (e) {
                        console.warn("Code SGN-14 Bollino di segnalazioni non " + (visibili === true ? "mostrato" : "nascosto") + ":", e);
                    }
                });
        });
        return toccati.size;
    },

    /// Tutte le segnalazioni del documento, una voce per bollino: la pagina, il box che lo
    /// contiene e le segnalazioni. La usa la schermata delle segnalazioni (schermata.js).
    ///
    /// Una voce per box: dal lotto 4 le segnalazioni del bollino e quelle dei bollini vecchi
    /// stanno insieme, senza doppioni.
    ///
    /// Lettura mirata: il bollino e' sempre un ovale figlio diretto del gruppo del box
    /// (addBollinoCustom lo raggruppa cosi'), quindi si guardano solo gli ovali dei gruppi delle
    /// pagine, e un livello sotto per i box finiti dentro un altro gruppo. Scorrere tutti gli
    /// elementi del documento e leggere l'etichetta di ognuno costava 6339 ms su un volantino,
    /// contro 90 ms cosi', con gli stessi bollini (misurato in console durante il lotto 2).
    leggiDocumento(documento) {
        const risultato = [];
        if (documento == null || documento.pages == null) {
            return risultato;
        }

        elenco(documento.pages).forEach(pagina => {
            if (pagina == null) {
                return;
            }
            elenco(pagina.groups).forEach(gruppo => Segnalazioni._bolliniNelGruppo(gruppo, pagina.name, 1, risultato));
        });
        return risultato;
    },

    /// I20-1056: come leggiDocumento, ma solo per le pagine con quei nomi. Dopo un'impaginazione
    /// la schermata guarda solo le pagine impaginate: e' piu' veloce e mostra solo quello che
    /// riguarda il giro appena fatto. L'ordine e' quello delle pagine nel documento, non quello
    /// dei nomi ricevuti. Senza nomi non si legge niente.
    leggiPagine(documento, nomiPagine) {
        const risultato = [];
        const nomi = new Set((Array.isArray(nomiPagine) ? nomiPagine : []).map(nome => String(nome)));
        if (documento == null || documento.pages == null || nomi.size === 0) {
            return risultato;
        }

        elenco(documento.pages).forEach(pagina => {
            if (pagina == null || !nomi.has(String(pagina.name))) {
                return;
            }
            elenco(pagina.groups).forEach(gruppo => Segnalazioni._bolliniNelGruppo(gruppo, pagina.name, 1, risultato));
        });
        return risultato;
    },

    /// Lotto 3: le segnalazioni per referenza, per colorare il badge di pagina del tracciato.
    /// Dalle letture di leggiDocumento: { idRec: { gravita, segnalazioni, errori } }, con la
    /// gravita' peggiore e i conteggi di tutti i box della referenza (di norma uno). Il box si
    /// riconosce dal DNA (dnaDelBox, di norma Utility.getDnaOfBox); un box senza DNA leggibile,
    /// per esempio finito dentro un altro gruppo, non entra nella mappa.
    riepilogoPerRecord(lette, dnaDelBox) {
        const leggiDna = typeof dnaDelBox === "function" ? dnaDelBox : (box) => Utility.getDnaOfBox(box);
        const vociPerRecord = {};
        (Array.isArray(lette) ? lette : []).forEach(lettura => {
            let dna = null;
            try {
                dna = leggiDna(lettura.box);
            }
            catch (e) {
                dna = null;
            }
            const idRec = Segnalazioni.chiaveRecord(dna != null ? dna.idRec : null);
            if (idRec == null) {
                return;
            }
            vociPerRecord[idRec] = (vociPerRecord[idRec] || []).concat(Array.isArray(lettura.voci) ? lettura.voci : []);
        });

        const riepilogo = {};
        Object.keys(vociPerRecord).forEach(idRec => {
            const voci = vociPerRecord[idRec];
            if (voci.length === 0) {
                return;
            }
            riepilogo[idRec] = {
                gravita: etichettaSegnalazioni.gravitaPeggiore(voci),
                segnalazioni: voci.length,
                errori: voci.filter(voce => etichettaSegnalazioni.gravita(voce.g) === "error").length
            };
        });
        return riepilogo;
    },

    /// La chiave di una referenza nella mappa di riepilogoPerRecord: l'idRec come numero
    /// scritto in testo, perche' il DNA lo ha in testo e il tracciato in numero. null se non
    /// e' un idRec.
    /// I20-1043: per quanto il riepilogo del tracciato si riusa senza rileggere il documento.
    /// La lettura costa 300-400 ms a pannello bloccato (misurati durante I20-1043), e la ricerca
    /// del tracciato la chiedeva a ogni tasto.
    RIUSO_RIEPILOGO_MS: 10000,

    _riepilogoInMemoria: null,

    /// Il riepilogo di riepilogoPerRecord per il documento, riusato se e' dello stesso documento
    /// e ha meno di RIUSO_RIEPILOGO_MS. Chi cambia i bollini lo invalida (togliDalBox); il tempo
    /// copre quello che cambia fuori dal Plugin, come un box cancellato a mano.
    riepilogoTracciato(documento, ora = Date.now(), dnaDelBox) {
        const chiave = Segnalazioni._chiaveDocumento(documento);
        const inMemoria = Segnalazioni._riepilogoInMemoria;
        if (inMemoria != null && chiave != null && inMemoria.chiave === chiave &&
            ora - inMemoria.quando >= 0 && ora - inMemoria.quando < Segnalazioni.RIUSO_RIEPILOGO_MS) {
            return inMemoria.valore;
        }

        const valore = Segnalazioni.riepilogoPerRecord(Segnalazioni.leggiDocumento(documento), dnaDelBox);
        Segnalazioni._riepilogoInMemoria = chiave != null ? { chiave: chiave, quando: ora, valore: valore } : null;
        return valore;
    },

    invalidaRiepilogoTracciato() {
        Segnalazioni._riepilogoInMemoria = null;
    },

    //L'id del documento, o il documento stesso se non si legge: due letture di
    //app.activeDocument possono dare due oggetti diversi per lo stesso documento.
    _chiaveDocumento(documento) {
        if (documento == null) {
            return null;
        }
        try {
            return documento.id != null ? "id:" + documento.id : documento;
        }
        catch (e) {
            return documento;
        }
    },

    chiaveRecord(idRec) {
        const numero = parseInt(idRec);
        return isNaN(numero) ? null : String(numero);
    },

    /// TASK-22d7fad2: la chiave di un box: quella del suo record e, per un box derivato, anche il
    /// suo idLavRec (idRec*idLavRec, come nel DNA), perche' originale e derivato hanno lo stesso
    /// record ma segnalazioni proprie. null se l'idRec non e' un numero.
    chiaveBox(idRec, idLavRec) {
        const chiave = Segnalazioni.chiaveRecord(idRec);
        const derivato = parseInt(idLavRec);
        return chiave != null && derivato > 0 ? chiave + "*" + derivato : chiave;
    },

    /// I20-1141: i record del tracciato il cui box ha segnalazioni, per la voce "Con segnalazioni"
    /// della tendina. riepilogo e' quello di riepilogoTracciato (per idRec, solo i box con voci),
    /// idRecDi(record) l'idRec del record. L'ordine resta quello ricevuto.
    recordConSegnalazioni(records, riepilogo, idRecDi) {
        if (!Array.isArray(records) || riepilogo == null || typeof idRecDi !== "function") {
            return [];
        }
        return records.filter(record => {
            let chiave = null;
            try {
                chiave = Segnalazioni.chiaveRecord(idRecDi(record));
            }
            catch (e) {
                chiave = null;
            }
            return chiave != null && riepilogo[chiave] != null;
        });
    },

    /// I bollini fra gli ovali di un gruppo e, per livelliSotto livelli, dei suoi gruppi.
    _bolliniNelGruppo(gruppo, nomePagina, livelliSotto, risultato) {
        if (gruppo == null) {
            return;
        }
        //Prima le voci del bollino, poi quelle dei bollini vecchi: lo stesso ordine di
        //leggiDalBox, perche' "Risolvi" toglie la voce per posizione.
        let haBollino = false;
        let nuove = [];
        const vecchie = [];
        elenco(gruppo.ovals).forEach(ovale => {
            const dalBollino = ovale != null ? etichettaSegnalazioni.leggi(ovale.label) : null;
            if (dalBollino != null) {
                haBollino = true;
                nuove = nuove.concat(dalBollino);
                return;
            }
            const vecchia = Segnalazioni._voceBollinoVecchio(ovale);
            if (vecchia != null) {
                haBollino = true;
                vecchie.push(vecchia);
            }
        });
        if (haBollino) {
            const lettura = { pagina: nomePagina, box: gruppo, voci: etichettaSegnalazioni.senzaDoppioni(nuove.concat(vecchie)) };
            //IST-629: il gruppo viene da collezione.item(i), che per InDesign e' "il gruppo in posizione i":
            //eliminato il box, lo stesso riferimento passa al gruppo dopo, valido. L'id letto adesso dice
            //poi se il riferimento parla ancora dello stesso box (SchermataSegnalazioni.pagineDeiBoxSpariti).
            let idBox = null;
            try {
                idBox = gruppo.id;
            }
            catch (e) {
                idBox = null;
            }
            if (idBox != null) {
                lettura.idBox = idBox;
            }
            risultato.push(lettura);
        }
        if (livelliSotto > 0) {
            elenco(gruppo.groups).forEach(interno => Segnalazioni._bolliniNelGruppo(interno, nomePagina, livelliSotto - 1, risultato));
        }
    }
};

module.exports = Segnalazioni;
