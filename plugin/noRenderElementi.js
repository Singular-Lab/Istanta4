//Logica dell'opzione noRender sugli elementi di un box.
//Modulo CommonJS come gli altri del Plugin: si carica con require('./noRenderElementi'),
//non con un tag script. I consumatori sono schedaRef, confronti e indexNew.
//Qui dentro non si tocca InDesign: si ragiona solo su label, meta e liste, cosi' il
//comportamento e' verificabile con il test runner di Node come gli altri moduli puri.
//
//Un elemento del box e' identificato da tipo + chiave logica (sigla per loghi e foto extra,
//nome del campo per campi ed etichette, codice referenza per le foto). La label InDesign non
//serve da identificativo: incorpora il codice della ref e viene ricostruita a ogni impaginazione.
var NoRenderElementi = (function () {

    //Deve restare allineato a TipoElementoBox di Istanta.Models.
    var TIPO = {
        campo: 1,
        logo: 2,
        fotoExtra: 3,
        etichetta: 4,
        foto: 5,
        altro: 99
    };

    //Le foto primarie/secondarie stanno nella stessa struttura degli altri elementi, con il
    //codice referenza per chiave: un solo salvataggio e una sola applicazione in impaginazione.
    var TIPO_FOTO = TIPO.foto;

    //tipo_N nelle label rimanda a TipoFoto di IstantaLib: 3 e' il logo.
    var TIPO_FOTO_LOGO = 3;

    /// Testo ripulito, per confrontare label che arrivano con spazi di troppo.
    function pulisci(valore) {
        return valore == null ? "" : String(valore);
    }

    /// Ricava tipo e chiave logica dalla label InDesign di un elemento del box.
    function classificaLabel(label, nomeFotoPrimaria, nomeFotoSecondaria) {
        var testo = pulisci(label);
        if (testo === "") {
            return null;
        }

        var primaria = pulisci(nomeFotoPrimaria) || "immagine";
        var secondaria = pulisci(nomeFotoSecondaria) || "foto_secondaria";

        if (testo.indexOf(primaria + "$") === 0 || testo.indexOf(secondaria + "$") === 0) {
            return { tipo: TIPO_FOTO, chiave: testo.split("$")[1] || "" };
        }

        if (testo.indexOf("foto_extra$") === 0 || testo.indexOf("simbolo$") === 0 || testo.indexOf("sfondo$") === 0) {
            var parti = testo.split("$");
            var sigla = parti[1] || "";
            var tipoFoto = parseInt(pulisci(parti[2]).replace("tipo_", ""), 10);
            return { tipo: tipoFoto === TIPO_FOTO_LOGO ? TIPO.logo : TIPO.fotoExtra, chiave: sigla };
        }

        if (testo.indexOf("etichetta_") === 0) {
            return { tipo: TIPO.etichetta, chiave: testo.substring("etichetta_".length) };
        }

        //Caso generico: il campo si identifica con la parte di label prima del $,
        //come fa Utility.parseLabel. Qui la label arriva grezza, cosi' i prefissi noti
        //sopra restano riconoscibili: parseLabel troncherebbe simbolo$sigla$tipo_2 a simbolo.
        return { tipo: TIPO.campo, chiave: testo.split("$")[0] };
    }

    /// I20-1070: il tipo_N della label di una foto extra (foto_extra$<sigla>$tipo_<n>): e' il
    /// TipoFoto di IstantaLib, 3 per i loghi. 0 se la label non lo porta.
    function tipoFotoDellaLabel(label) {
        var parti = pulisci(label).split("$");
        var n = parseInt(pulisci(parti[2]).replace("tipo_", ""), 10);
        return isNaN(n) ? 0 : n;
    }

    /// Nome mostrato nel modal: per i loghi nome e sigla, per le immagini il nome della foto.
    function descriviElemento(elemento) {
        if (elemento == null) {
            return "";
        }

        var nome = pulisci(elemento.nome);
        var chiave = pulisci(elemento.chiave);

        if (elemento.tipo === TIPO.logo || elemento.tipo === TIPO.fotoExtra) {
            //La sigla di un extra si mostra sempre: e' il nome con cui l'operatore lo riconosce
            //nel documento e nelle segnalazioni. Il nome esteso la accompagna quando c'e'.
            if (nome !== "" && chiave !== "" && nome !== chiave) {
                return nome + " (" + chiave + ")";
            }
            return chiave !== "" ? chiave : nome;
        }

        //Foto, campi ed etichette: il nome quando c'e', altrimenti la chiave.
        return nome !== "" ? nome : chiave;
    }

    /// Due descrizioni indicano lo stesso elemento del box: si confronta tipo piu' chiave logica,
    /// mai la label, che incorpora il codice della ref e cambia a ogni impaginazione.
    function stessoElemento(a, b) {
        return a != null && b != null && a.tipo === b.tipo && pulisci(a.chiave) === pulisci(b.chiave);
    }

    /// Lista del modal: gli elementi presenti nel box piu' quelli marcati nei meta che dal
    /// documento sono spariti. Senza questa unione un elemento cancellato dai livelli non
    /// sarebbe piu' togglabile dal Plugin.
    function componiLista(elementiVivi, elementiMarcati) {
        var vivi = elementiVivi || [];
        var marcati = elementiMarcati || [];
        var lista = [];

        for (var i = 0; i < vivi.length; i++) {
            var vivo = vivi[i];
            if (vivo == null) {
                continue;
            }
            var marcato = null;
            for (var m = 0; m < marcati.length; m++) {
                if (stessoElemento(vivo, marcati[m])) {
                    marcato = marcati[m];
                    break;
                }
            }
            lista.push({
                tipo: vivo.tipo,
                chiave: pulisci(vivo.chiave),
                nome: pulisci(vivo.nome) !== "" ? pulisci(vivo.nome) : (marcato != null ? pulisci(marcato.nome) : ""),
                guidId: pulisci(vivo.guidId) !== "" ? pulisci(vivo.guidId) : (marcato != null ? pulisci(marcato.guidId) : ""),
                presente: true,
                noRender: marcato != null || vivo.noRender === true
            });
        }

        for (var k = 0; k < marcati.length; k++) {
            var marcatoSolo = marcati[k];
            if (marcatoSolo == null) {
                continue;
            }
            var giaInLista = false;
            for (var j = 0; j < lista.length; j++) {
                if (stessoElemento(lista[j], marcatoSolo)) {
                    giaInLista = true;
                    break;
                }
            }
            if (!giaInLista) {
                lista.push({
                    tipo: marcatoSolo.tipo,
                    chiave: pulisci(marcatoSolo.chiave),
                    nome: pulisci(marcatoSolo.nome),
                    guidId: pulisci(marcatoSolo.guidId),
                    presente: false,
                    noRender: true
                });
            }
        }

        return lista;
    }

    /// Payload per il server: solo gli elementi effettivamente in noRender, foto comprese,
    /// senza flag ne' stato di presenza. Se non ce n'e' nessuno l'elenco e' vuoto, e il server
    /// in quel caso toglie del tutto la chiave dai meta.
    function elementiDaSalvare(lista) {
        var risultato = [];
        var elementi = lista || [];
        for (var i = 0; i < elementi.length; i++) {
            var elemento = elementi[i];
            if (elemento == null || elemento.noRender !== true) {
                continue;
            }
            risultato.push({
                tipo: elemento.tipo,
                chiave: pulisci(elemento.chiave),
                nome: pulisci(elemento.nome)
            });
        }
        return risultato;
    }

    /// Elenco usato dalle segnalazioni: agli elementi del box unisce le foto in noRender,
    /// che vivono in membriGruppoFoto. Le foto sono indicizzate per nome file perche' e' cosi'
    /// che compaiono nei report di confronto.
    function elencoPerSegnalazioni(elementiNoRender, membriGruppoFoto) {
        var elenco = (elementiNoRender || []).slice();
        var membri = membriGruppoFoto || [];

        //Nei meta la foto ha per chiave il codice referenza, nei report il nome del file:
        //si aggiunge la voce tradotta, altrimenti la segnalazione non riconosce l'immagine.
        for (var i = 0; i < elenco.length; i++) {
            if (elenco[i] == null || elenco[i].tipo !== TIPO_FOTO) {
                continue;
            }
            var membro = membri.find(m => m != null && m.codRef == elenco[i].chiave);
            if (membro != null && pulisci(membro.nomeFoto) !== "") {
                elenco.push({ tipo: TIPO_FOTO, chiave: pulisci(membro.nomeFoto), nome: pulisci(membro.nomeFoto) });
            }
        }

        return elenco;
    }

    /// Dati di una foto extra a partire dalla sigla. Gli extra del box stanno in due
    /// collezioni del record: Foto.Extra, gestita dall'operatore, e Foto.ExtraAuto, piazzata
    /// dall'automatismo del cliente. Vanno cercate entrambe, altrimenti gli extra automatici
    /// restano senza nome e senza guid, quindi senza miniatura.
    function datiExtraDiSigla(sigla, fotoExtra, fotoExtraAuto) {
        var siglaCercata = pulisci(sigla);
        if (siglaCercata === "") {
            return null;
        }

        var collezioni = [fotoExtra || [], fotoExtraAuto || []];
        for (var c = 0; c < collezioni.length; c++) {
            for (var i = 0; i < collezioni[c].length; i++) {
                var voce = collezioni[c][i];
                if (voce != null && pulisci(voce.sigla) === siglaCercata) {
                    return {
                        nome: pulisci(voce.nome),
                        sigla: siglaCercata,
                        guidId: pulisci(voce.guidId)
                    };
                }
            }
        }

        return null;
    }

    /// Miniatura dell'elemento, quando ne ha una: immagini e loghi hanno un guid in archivio,
    /// campi ed etichette no. L'indirizzo di base e' quello di Olimpo, che il Plugin conosce.
    function urlMiniatura(elemento, indirizzoBase, larghezza) {
        if (elemento == null) {
            return "";
        }

        var haMiniatura = elemento.tipo === TIPO_FOTO || elemento.tipo === TIPO.logo || elemento.tipo === TIPO.fotoExtra;
        var guid = pulisci(elemento.guidId);

        if (!haMiniatura || guid === "" || pulisci(indirizzoBase) === "") {
            return "";
        }

        var larghezzaRichiesta = parseInt(larghezza, 10);
        if (isNaN(larghezzaRichiesta) || larghezzaRichiesta <= 0) {
            larghezzaRichiesta = 50;
        }

        return pulisci(indirizzoBase) + "getThumbNailOnDemand?width=" + larghezzaRichiesta + "&guidId=" + encodeURIComponent(guid);
    }

    /// Porta in cima gli elementi in noRender, conservando l'ordine relativo dentro i due
    /// gruppi. Si usa solo quando la lista si costruisce, cioe' all'apertura del modal: durante
    /// l'uso una riga appena nascosta deve restare dov'e', non saltare via da sotto il cursore.
    /// La partizione e' esplicita per non dipendere dalla stabilita' di sort.
    function conNascostiInCima(lista) {
        var elementi = lista || [];
        var nascosti = [];
        var visibili = [];

        for (var i = 0; i < elementi.length; i++) {
            if (elementi[i] != null && elementi[i].noRender === true) {
                nascosti.push(elementi[i]);
            }
            else {
                visibili.push(elementi[i]);
            }
        }

        return nascosti.concat(visibili);
    }

    /// Dati di una riga del modal: descrizione e i due indirizzi della miniatura, piccola
    /// per la riga e grande per l'ingrandimento. Stanno qui, e non nel disegno della lista,
    /// perche' ogni riga deve portarsi i propri: un indirizzo condiviso fra le righe mostrava
    /// sempre l'ultima immagine.
    function datiRiga(elemento, indirizzoBase) {
        var marcato = elemento != null && elemento.noRender === true;

        return {
            descrizione: descriviElemento(elemento),
            urlMiniatura: urlMiniatura(elemento, indirizzoBase, 50),
            urlIngrandita: urlMiniatura(elemento, indirizzoBase, 300),
            presente: elemento != null && elemento.presente !== false,
            noRender: marcato,
            //Lo stato deve leggersi dalla riga: chi apre il modal deve sapere cosa e' gia'
            //nascosto senza andare a controllare il box in InDesign.
            barrato: marcato,
            etichettaStato: marcato ? "NON RENDERIZZATO" : "",
            testoBottone: marcato ? "Ripristina" : "Nascondi"
        };
    }

    /// Riepilogo in testa all'elenco: quanti elementi del box sono nascosti.
    function riepilogo(lista) {
        var elementi = lista || [];
        var marcati = 0;

        for (var i = 0; i < elementi.length; i++) {
            if (elementi[i] != null && elementi[i].noRender === true) {
                marcati++;
            }
        }

        if (marcati === 0) {
            return "Nessun elemento nascosto: " + elementi.length + " element" + (elementi.length === 1 ? "o" : "i") + " nel box.";
        }

        return marcati + " element" + (marcati === 1 ? "o" : "i") + " su " + elementi.length + " non renderizzat" + (marcati === 1 ? "o" : "i") + ".";
    }

    /// Se un elemento e' fra quelli marcati in noRender. E' la domanda che fa l'impaginazione,
    /// una volta per ogni elemento del box.
    function inNoRender(elementiMarcati, tipo, chiave) {
        var marcati = elementiMarcati || [];
        for (var i = 0; i < marcati.length; i++) {
            if (stessoElemento(marcati[i], { tipo: tipo, chiave: chiave })) {
                return true;
            }
        }
        return false;
    }

    /// TASK-4af966a1: gli elementi che l'agenzia vuole nel box ma non visibili (noRenderAgenzia del record,
    /// un elenco di etichette come "base" nel catalogo locale di Edro21), nella forma di quelli marcati
    /// dall'operatore. Restano un elenco a parte: le scelte dell'operatore si salvano nei meta e passano
    /// al PoP, questi no.
    function elementiDellAgenzia(etichette) {
        return (Array.isArray(etichette) ? etichette : [])
            .filter(e => typeof e === "string" && e.trim() !== "")
            .map(e => ({ tipo: TIPO.campo, chiave: e.trim(), nome: e.trim() }));
    }

    /// Un elemento assente dal box non e' un difetto se l'operatore lo ha messo in noRender e
    /// poi lo ha cancellato dai livelli: quella mancanza e' voluta e non va segnalata affatto.
    function daSegnalareComeMancante(elementiMarcati, tipo, chiave) {
        return !inNoRender(elementiMarcati, tipo, chiave);
    }

    /// Il caso opposto: l'elemento e' in noRender ma nel documento qualcuno lo ha rimesso
    /// visibile. Qui la segnalazione serve, perche' il documento non rispetta piu' la scelta.
    function daSegnalareComeRiattivato(elementiMarcati, tipo, chiave, visibile) {
        return visibile === true && inNoRender(elementiMarcati, tipo, chiave);
    }

    /// Testo della segnalazione per un elemento disattivato tornato visibile.
    function segnalazioneElementoRiattivato(descrizione) {
        return "elemento disattivato ma presente nel box: " + pulisci(descrizione);
    }

    /// Stato di rendering delle sole foto del box, per chiave. Serve a confrontare com'era
    /// il box quando il modal si e' aperto con com'e' dopo il salvataggio.
    function statoDelleFoto(lista) {
        var stato = {};
        var elementi = lista || [];

        for (var i = 0; i < elementi.length; i++) {
            var elemento = elementi[i];
            if (elemento == null || elemento.tipo !== TIPO_FOTO || elemento.chiave == null) {
                continue;
            }
            stato[elemento.chiave] = elemento.noRender === true;
        }

        return stato;
    }

    /// I20-1105: la fotografia del noRender di tutti gli elementi della schermata, per tipo e
    /// chiave. Si prende all'apertura e dopo ogni salvataggio riuscito: confrontandola con la
    /// lista di adesso si sa se ci sono modifiche non salvate.
    function statoDiRendering(lista) {
        var stato = {};
        var elementi = lista || [];

        for (var i = 0; i < elementi.length; i++) {
            var elemento = elementi[i];
            if (elemento == null || elemento.chiave == null) {
                continue;
            }
            stato[elemento.tipo + "|" + elemento.chiave] = elemento.noRender === true;
        }

        return stato;
    }

    /// I20-1105: quanti elementi hanno un noRender diverso dalla fotografia salvata. Un elemento
    /// cambiato e poi rimesso com'era non conta: non c'e' niente da perdere.
    function modificheNonSalvate(lista, statoSalvato) {
        var adesso = statoDiRendering(lista);
        var salvato = statoSalvato || {};
        var diverse = 0;

        for (var chiave in adesso) {
            if (!Object.prototype.hasOwnProperty.call(adesso, chiave)) {
                continue;
            }
            //Un elemento che la fotografia non conosce conta come visibile: e' cosi' che si salva.
            var prima = Object.prototype.hasOwnProperty.call(salvato, chiave) ? salvato[chiave] : false;
            if (adesso[chiave] !== prima) {
                diverse++;
            }
        }

        return diverse;
    }

    /// Quante foto restano da mostrare nel box.
    function fotoAncoraVisibili(lista) {
        var stato = statoDelleFoto(lista);
        var visibili = 0;

        for (var chiave in stato) {
            if (Object.prototype.hasOwnProperty.call(stato, chiave) && stato[chiave] === false) {
                visibili++;
            }
        }

        return visibili;
    }

    /// Almeno una foto ha cambiato stato fra l'apertura del modal e il salvataggio. Le foto
    /// sparite dal box non contano: se non c'e' piu', non c'e' niente da reimpaginare.
    function fotoCambiate(prima, dopo) {
        var statoPrima = prima || {};
        var statoDopo = dopo || {};

        for (var chiave in statoDopo) {
            if (!Object.prototype.hasOwnProperty.call(statoDopo, chiave)) {
                continue;
            }
            if (statoPrima[chiave] !== statoDopo[chiave]) {
                return true;
            }
        }

        return false;
    }

    /// I20-978: dopo il salvataggio si propone il fix foto solo quando serve davvero, cioe'
    /// quando una foto ha cambiato stato e nel box ne resta almeno una da mostrare. Se sono
    /// cambiati solo loghi o campi il fix foto non c'entra, e se non resta nessuna foto
    /// visibile non c'e' niente da sistemare.
    function proporreFixFoto(statoPrima, listaDopo) {
        return fotoCambiate(statoPrima, statoDelleFoto(listaDopo)) && fotoAncoraVisibili(listaDopo) > 0;
    }

    /// I20-1073: l'elemento noRender di un'assenza segnalata dalla preanalisi (tipo "mancante": un
    /// campo, un'etichetta o una foto del gruppo che nel box non c'e'), da mettere in noRender o da
    /// togliere. Campi ed etichette hanno gia' tipo e chiave; la foto arriva col nome del file, e in
    /// noRender si salva col codice della referenza: lo si trova fra i membri del gruppo. null se non
    /// e' un'assenza o se la foto non e' di nessun membro.
    function elementoDaAssenza(assenza, membriGruppoFoto) {
        if (assenza == null || assenza.tipo !== "mancante" || pulisci(assenza.chiave) === "") {
            return null;
        }
        if (assenza.tipoElemento === TIPO_FOTO) {
            var membro = (membriGruppoFoto || []).find(m => m != null && pulisci(m.nomeFoto) === pulisci(assenza.chiave));
            if (membro == null || pulisci(membro.codRef) === "") {
                return null;
            }
            return { tipo: TIPO_FOTO, chiave: pulisci(membro.codRef), nome: pulisci(membro.nomeFoto) };
        }
        if (assenza.tipoElemento !== TIPO.campo && assenza.tipoElemento !== TIPO.etichetta) {
            return null;
        }
        return { tipo: assenza.tipoElemento, chiave: pulisci(assenza.chiave), nome: pulisci(assenza.label) };
    }

    /// I20-1073: la lista noRender da salvare con elemento in piu', o in meno. Il server sostituisce
    /// la lista intera, quindi si parte sempre da quella che c'e' e si cambia un elemento solo.
    function conElemento(elementiMarcati, elemento) {
        var lista = senzaElemento(elementiMarcati, elemento);
        if (elemento != null) {
            lista.push({ tipo: elemento.tipo, chiave: pulisci(elemento.chiave), nome: pulisci(elemento.nome) });
        }
        return lista;
    }

    function senzaElemento(elementiMarcati, elemento) {
        return (elementiMarcati || [])
            .filter(e => e != null && !stessoElemento(e, elemento))
            .map(e => ({ tipo: e.tipo, chiave: pulisci(e.chiave), nome: pulisci(e.nome) }));
    }

    /// Contenitori del noRender: il contenitore che l'agenzia dichiara per un campo
    /// (contenitoriNoRender del SourceCustomPlugin; per Coop txt_sconto sta nel gruppo box_sconto),
    /// o "" se non ne ha.
    function contenitoreDi(chiave, contenitori) {
        if (contenitori == null || typeof contenitori !== "object") {
            return "";
        }
        var valore = contenitori[pulisci(chiave)];
        return typeof valore === "string" ? valore : "";
    }

    /// La lista noRender con, per ogni campo marcato, anche il suo contenitore: nascondere il testo
    /// di uno sconto lasciando il gruppo che lo disegna darebbe uno sconto senza numero. Vale anche
    /// per i meta salvati prima, con il solo campo. Senza contenitori la lista resta quella.
    function conContenitori(elementiMarcati, contenitori) {
        var lista = (elementiMarcati || []).filter(e => e != null);
        var aggiunti = [];
        lista.forEach(function (elemento) {
            if (elemento.tipo !== TIPO.campo) {
                return;
            }
            var contenitore = contenitoreDi(elemento.chiave, contenitori);
            if (contenitore === "" || inNoRender(lista, TIPO.campo, contenitore) || inNoRender(aggiunti, TIPO.campo, contenitore)) {
                return;
            }
            aggiunti.push({ tipo: TIPO.campo, chiave: contenitore, nome: contenitore });
        });
        return aggiunti.length > 0 ? lista.concat(aggiunti) : lista;
    }

    /// Il contenitore di un campo assente quando manca anche lui: l'operatore ha tolto il gruppo
    /// intero, e l'assenza da segnalare (e da mettere in noRender) e' quella del contenitore.
    /// elemento e' il campo classificato (tipo e chiave); presenteNelBox(etichetta) dice se il box ha
    /// un elemento con quella label. "" se il campo non ha contenitore o se il contenitore c'e':
    /// allora manca davvero solo il campo.
    function contenitoreAssente(elemento, contenitori, presenteNelBox) {
        if (elemento == null || elemento.tipo !== TIPO.campo) {
            return "";
        }
        var contenitore = contenitoreDi(elemento.chiave, contenitori);
        if (contenitore === "" || (typeof presenteNelBox === "function" && presenteNelBox(contenitore))) {
            return "";
        }
        return contenitore;
    }

    /* ---- I20-1063: la schermata noRender per piu' box selezionati ---- */

    var RUOLO_FOTO = { primaria: "primaria", secondarie: "secondarie" };
    var STATO_RIGA = { visibile: "visibile", nascosto: "nascosto", misto: "misto" };

    /// La chiave con cui lo stesso elemento si riconosce in piu' box. Campi, etichette, loghi e
    /// foto extra per tipo e chiave (nome del campo o sigla, cioe' l'etichetta senza la parte dopo
    /// il $). Le foto hanno per chiave il codice referenza, che cambia da box a box: si riconoscono
    /// per ruolo. La primaria e' quella col codice del primario del box (la sua label e'
    /// nomeFotoPrimaria$<codice del primario>), le altre sono secondarie.
    function chiaveFraBox(elemento, codicePrimario) {
        if (elemento == null) {
            return "";
        }
        if (elemento.tipo === TIPO_FOTO) {
            var ruolo = pulisci(elemento.chiave) === pulisci(codicePrimario) ? RUOLO_FOTO.primaria : RUOLO_FOTO.secondarie;
            return TIPO_FOTO + ":" + ruolo;
        }
        return elemento.tipo + ":" + pulisci(elemento.chiave);
    }

    /// Le righe della schermata per piu' box. listePerBox ha, per ogni box nell'ordine della
    /// selezione, { lista, codicePrimario }: la lista come la compone componiLista. Una riga per
    /// chiave fra box, con i box che hanno l'elemento e quelli in cui e' nascosto o visibile, e lo
    /// stato: visibile, nascosto, o misto se e' nascosto in alcuni box e visibile in altri (per le
    /// foto secondarie anche dentro lo stesso box). Prima le righe presenti in tutti i box, poi per
    /// numero di box decrescente; a parita' nell'ordine in cui compaiono.
    function righePerPiuBox(listePerBox) {
        var boxes = listePerBox || [];
        var righe = [];
        var aggiungi = function (elenco, indice) {
            if (elenco.indexOf(indice) < 0) {
                elenco.push(indice);
            }
        };

        boxes.forEach(function (b, indiceBox) {
            ((b && b.lista) || []).forEach(function (elemento) {
                if (elemento == null) {
                    return;
                }
                var chiave = chiaveFraBox(elemento, b.codicePrimario);
                var riga = righe.find(function (r) { return r.chiaveFraBox === chiave; });
                if (riga == null) {
                    var foto = elemento.tipo === TIPO_FOTO;
                    riga = {
                        chiaveFraBox: chiave,
                        tipo: elemento.tipo,
                        chiave: foto ? "" : pulisci(elemento.chiave),
                        nome: foto ? (chiave === TIPO_FOTO + ":" + RUOLO_FOTO.primaria ? "Foto primaria" : "Foto secondarie") : pulisci(elemento.nome),
                        //Una foto per ruolo non ha una miniatura sola: ogni box ha la sua.
                        guidId: foto ? "" : pulisci(elemento.guidId),
                        box: [],
                        nascostoIn: [],
                        visibileIn: [],
                        ordine: righe.length
                    };
                    righe.push(riga);
                }
                if (riga.guidId === "" && riga.tipo !== TIPO_FOTO && pulisci(elemento.guidId) !== "") {
                    riga.guidId = pulisci(elemento.guidId);
                }
                aggiungi(riga.box, indiceBox);
                aggiungi(elemento.noRender === true ? riga.nascostoIn : riga.visibileIn, indiceBox);
            });
        });

        righe.forEach(function (r) {
            r.totaleBox = boxes.length;
            r.inTuttiIBox = r.box.length === boxes.length;
            r.stato = r.nascostoIn.length === 0 ? STATO_RIGA.visibile : (r.visibileIn.length === 0 ? STATO_RIGA.nascosto : STATO_RIGA.misto);
        });

        return righe.sort(function (a, b) {
            return (b.box.length - a.box.length) || (a.ordine - b.ordine);
        });
    }

    /// Applica una scelta a tutti i box che hanno l'elemento della riga: per le foto a tutte le foto
    /// di quel ruolo. Gli altri box non cambiano.
    function applicaAPiuBox(listePerBox, chiave, noRender) {
        (listePerBox || []).forEach(function (b) {
            ((b && b.lista) || []).forEach(function (elemento) {
                if (elemento != null && chiaveFraBox(elemento, b.codicePrimario) === chiave) {
                    elemento.noRender = noRender === true;
                }
            });
        });
    }

    /// Dati di una riga per piu' box: descrizione, in quanti box c'e' se non in tutti, lo stato e
    /// i pulsanti. Una riga mista ha i due pulsanti, per nascondere o ripristinare in tutti.
    function datiRigaPiuBox(riga, indirizzoBase) {
        var stato = riga != null ? riga.stato : STATO_RIGA.visibile;
        var pulsanti = stato === STATO_RIGA.visibile ? [{ testo: "Nascondi", noRender: true }]
            : stato === STATO_RIGA.nascosto ? [{ testo: "Ripristina", noRender: false }]
                : [{ testo: "Nascondi in tutti", noRender: true }, { testo: "Ripristina in tutti", noRender: false }];

        return {
            descrizione: descriviElemento(riga),
            presenza: riga != null && !riga.inTuttiIBox ? "in " + riga.box.length + " box su " + riga.totaleBox : "",
            urlMiniatura: urlMiniatura(riga, indirizzoBase, 50),
            urlIngrandita: urlMiniatura(riga, indirizzoBase, 300),
            stato: stato,
            barrato: stato === STATO_RIGA.nascosto,
            etichettaStato: stato === STATO_RIGA.nascosto ? "NON RENDERIZZATO" : (stato === STATO_RIGA.misto ? "MISTO" : ""),
            pulsanti: pulsanti
        };
    }

    /// Il riepilogo in testa all'elenco per piu' box.
    function riepilogoPiuBox(righe, quantiBox) {
        var elenco = righe || [];
        var nascoste = elenco.filter(function (r) { return r.stato === STATO_RIGA.nascosto; }).length;
        var miste = elenco.filter(function (r) { return r.stato === STATO_RIGA.misto; }).length;
        return quantiBox + " box, " + elenco.length + " element" + (elenco.length === 1 ? "o" : "i") +
            ": " + nascoste + " non renderizzat" + (nascoste === 1 ? "o" : "i") + ", " + miste + " mist" + (miste === 1 ? "o" : "i") + ".";
    }

    return {
        TIPO: TIPO,
        TIPO_FOTO: TIPO_FOTO,
        RUOLO_FOTO: RUOLO_FOTO,
        STATO_RIGA: STATO_RIGA,
        chiaveFraBox: chiaveFraBox,
        righePerPiuBox: righePerPiuBox,
        applicaAPiuBox: applicaAPiuBox,
        datiRigaPiuBox: datiRigaPiuBox,
        riepilogoPiuBox: riepilogoPiuBox,
        classificaLabel: classificaLabel,
        tipoFotoDellaLabel: tipoFotoDellaLabel,
        descriviElemento: descriviElemento,
        componiLista: componiLista,
        elementiDaSalvare: elementiDaSalvare,
        datiExtraDiSigla: datiExtraDiSigla,
        conNascostiInCima: conNascostiInCima,
        datiRiga: datiRiga,
        riepilogo: riepilogo,
        urlMiniatura: urlMiniatura,
        elencoPerSegnalazioni: elencoPerSegnalazioni,
        inNoRender: inNoRender,
        elementiDellAgenzia: elementiDellAgenzia,
        daSegnalareComeMancante: daSegnalareComeMancante,
        daSegnalareComeRiattivato: daSegnalareComeRiattivato,
        segnalazioneElementoRiattivato: segnalazioneElementoRiattivato,
        statoDelleFoto: statoDelleFoto,
        statoDiRendering: statoDiRendering,
        modificheNonSalvate: modificheNonSalvate,
        fotoAncoraVisibili: fotoAncoraVisibili,
        fotoCambiate: fotoCambiate,
        proporreFixFoto: proporreFixFoto,
        elementoDaAssenza: elementoDaAssenza,
        conElemento: conElemento,
        senzaElemento: senzaElemento,
        contenitoreDi: contenitoreDi,
        conContenitori: conContenitori,
        contenitoreAssente: contenitoreAssente
    };
})();

module.exports = NoRenderElementi;
