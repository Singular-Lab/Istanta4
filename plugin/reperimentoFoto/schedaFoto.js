/// I20-1015: la parte foto della scheda della referenza - quale foto va su questa referenza,
/// proporla dalla cartella, mostrarne l'anteprima, sostituirla, gestire primarie, secondarie,
/// extra ed extra auto.
///
/// Non e' un modulo a se': schedaRef.js lo mescola nel proprio oggetto con Object.assign, e ogni
/// this qui dentro e' schedaRef. Per questo questi membri leggono la referenza aperta e i dati
/// della scheda (this.refSelected, this.schedeRefDati...) e la scheda chiama loro, come quando
/// stavano insieme in schedaRef.js. Da fuori si chiamano ancora schedaRef.X.
///
/// Fa parte del concetto reperimentoFoto: procurarsi la foto giusta. Le operazioni su disco e
/// server stanno in reperimentoFoto.js (ReperimentoFoto, globale dichiarata da indexNew), lo
/// scaricamento in scaricamento.js (la globale scaricamentoFoto). Da non confondere con
/// sistemazioneFoto, che decide DOVE la foto sta dentro il box.
///
/// Si carica sotto Node come schedaRef: i test schedaRef-* lo provano attraverso la scheda.

const XMLHttpRequestClient = require('../XMLHttpRequestClient');
const DataCaricamentoFoto = require('./dataCaricamento');
const NoRenderElementi = require('../noRenderElementi');
//TASK-22d7fad2: lo slot dell'idRec nel DNA e l'Id della riga di un box derivato.
const DnaBox = require('../dnaBox');
const FotoExtraGruppo = require('./fotoExtraGruppo');
//IST-631: il bollino del box, per ricalcolare le segnalazioni sul nome delle foto dopo un cambio foto.
const Segnalazioni = require('../segnalazioni/segnalazioni');
const etichettaSegnalazioni = require('../segnalazioni/etichetta');

const schedaFoto = {
    /// Le foto che la schermata Cambia foto propone, dopo le regole del cliente
    /// (pluginMiddleware.getRegoleEsclusioneCambioFoto). Una foto con una delle estensioni di una
    /// regola si toglie se un'altra foto dell'elenco ha lo stesso nome, senza estensione e senza
    /// guardare le maiuscole, in una delle estensioni di seEsisteEstensione (con la lista vuota,
    /// sempre). La selezionata ({ id, nome }: la foto impostata per la referenza) resta se la regola
    /// lo vuole. Senza regole l'elenco e' quello di prima.
    fotoProponibiliNelCambioFoto(fotoList, regole, selezionata) {
        const elenco = Array.isArray(fotoList) ? fotoList : [];
        const valide = Array.isArray(regole) ? regole : [];
        if (valide.length === 0) {
            return elenco;
        }

        const parti = (nome) => {
            const testo = nome == null ? "" : String(nome);
            const punto = testo.lastIndexOf(".");
            return punto <= 0
                ? { base: testo.toLowerCase(), estensione: "" }
                : { base: testo.substring(0, punto).toLowerCase(), estensione: testo.substring(punto + 1).toLowerCase() };
        };
        const eSelezionata = (foto) => selezionata != null && (
            (selezionata.id != null && foto.Id != null && String(foto.Id) === String(selezionata.id)) ||
            (selezionata.nome != null && selezionata.nome !== "" && foto.Nome === selezionata.nome));

        return elenco.filter(foto => {
            if (foto == null) {
                return false;
            }
            const questa = parti(foto.Nome);
            return !valide.some(regola => {
                if (!regola.estensioni.includes(questa.estensione)) {
                    return false;
                }
                if (regola.mantieniSelezionata !== false && eSelezionata(foto)) {
                    return false;
                }
                if (regola.seEsisteEstensione.length === 0) {
                    return true;
                }
                return elenco.some(altra => {
                    if (altra == null || altra === foto) {
                        return false;
                    }
                    const gemella = parti(altra.Nome);
                    return gemella.base === questa.base && regola.seEsisteEstensione.includes(gemella.estensione);
                });
            });
        });
    },

    /// I20-1202: le caselle P e S della scheda Foto P/S dopo un clic. stati e' { codice: stato } con
    /// 1 = P, 2 = S, 3 = nessuna; casella e' "P" o "S". La stessa foto non e' mai P e S insieme, e
    /// il gruppo ha al piu' una P: spuntando P, la foto che era P diventa S. Togliere una spunta
    /// lascia la foto senza P e senza S. Restituisce gli stati nuovi, senza toccare quelli ricevuti;
    /// un codice che non c'e' non cambia niente. Prima le due caselle erano indipendenti e gli
    /// errori arrivavano solo con Applica.
    selezionePsDopoClic(stati, codice, casella, spuntata) {
        const nuovi = Object.assign({}, stati || {});
        const chiave = codice == null ? "" : String(codice);
        if (!Object.prototype.hasOwnProperty.call(nuovi, chiave)) {
            return nuovi;
        }
        if (!spuntata) {
            if ((casella === "P" && nuovi[chiave] === 1) || (casella === "S" && nuovi[chiave] === 2)) {
                nuovi[chiave] = 3;
            }
            return nuovi;
        }
        if (casella === "P") {
            Object.keys(nuovi).forEach(altro => {
                if (altro !== chiave && nuovi[altro] === 1) {
                    nuovi[altro] = 2;
                }
            });
            nuovi[chiave] = 1;
        }
        else if (casella === "S") {
            nuovi[chiave] = 2;
        }
        return nuovi;
    },

    /// I20-1205: la domanda prima di lasciare la scheda Foto P/S con spunte non applicate.
    TESTO_MODIFICHE_FOTO_PS: "Modifiche non applicate, sei sicuro/a di voler uscire dalla schermata?",

    /// I20-1205: quante foto hanno nelle caselle uno stato diverso da quello salvato. salvati e adesso
    /// sono { codice: stato } con 1 = P, 2 = S, 3 = nessuna; un codice che il salvato non conosce
    /// conta come nessuna. Una casella cambiata e poi rimessa com'era non conta: non c'e' niente da
    /// perdere.
    modificheFotoPsNonApplicate(salvati, adesso) {
        const prima = salvati || {};
        const dopo = adesso || {};
        return Object.keys(dopo).filter(codice => {
            const salvato = Object.prototype.hasOwnProperty.call(prima, codice) ? prima[codice] : 3;
            return dopo[codice] !== salvato;
        }).length;
    },

    /// I20-1205: lo stato P/S di un record della scheda, nella forma di selezionePsDopoClic.
    statoFotoPsDelRecord(record) {
        const stato = record != null ? Number(record.StatoSelezione) : 3;
        return stato === 1 || stato === 2 ? stato : 3;
    },

    /// TASK-60aaf10d: la foto che la lista indica per la referenza (Foto.NomeDaTracciato), da mandare
    /// al server con una scelta solo per la lavorazione: se una lista nuova ne indica un'altra, la
    /// scelta decade. Vuota quando il record non c'e' o la lista non indica foto.
    nomeFotoDellaLista(element) {
        const valore = element != null && element.recordInTracciato != null ? element.recordInTracciato["Foto.NomeDaTracciato"] : null;
        return valore == null ? "" : String(valore).trim();
    },

    /// TASK-60aaf10d: cosa dice la schermata Cambia foto sulla foto della lista, dal record della
    /// referenza (Foto.Origine e Foto.NomeDaTracciato, scritti dal server) e dalla configurazione del
    /// cliente (pluginMiddleware.getFotoDaTracciato). Restituisce { soloLavorazione, avviso }:
    /// - foto della lista: si cambia solo per questa lavorazione, se il cliente lo vuole;
    /// - foto scelta per la lavorazione mentre la lista ne indica una: stesso limite, e l'avviso
    ///   dice quale foto indica la lista (con una lista che ne indica un'altra la scelta decade);
    /// - altrimenti (nessuna foto nella lista, o non trovata in archivio): tutti gli ambiti.
    /// TASK-22d7fad2: per quali ambiti si puo' cambiare la foto dal box aperto. Da un derivato solo
    /// per questa lavorazione, perche' il resto cambierebbe l'originale; altrimenti come dice la lista.
    /// TASK-22d7fad2: l'ambito con cui parte il cambio foto, dal valore della tendina. Quando il
    /// cambio vale solo per la lavorazione (box derivato, foto della lista) e' quello, qualunque
    /// cosa mostri la tendina: una tendina senza selezione valeva "globale", e la foto cambiava
    /// per l'articolo.
    ambitoScelto(valoreTendina, soloLavorazione) {
        if (soloLavorazione === true) {
            return "solo_lavorazione";
        }
        return valoreTendina == null || valoreTendina === "" ? "globale" : String(valoreTendina);
    },

    ambitoDelCambioFoto(record, config, idLavRec) {
        if (DnaBox.idValido(idLavRec) > 0) {
            return { soloLavorazione: true, avviso: "Box derivato: la foto si cambia solo per questa lavorazione." };
        }
        return this.cambioFotoDallaLista(record, config);
    },

    cambioFotoDallaLista(record, config) {
        const nessuno = { soloLavorazione: false, avviso: null };
        if (record == null || config == null || config.cambioSoloPerLavorazione !== true) {
            return nessuno;
        }
        const origine = record["Foto.Origine"];
        const nomeLista = record["Foto.NomeDaTracciato"] == null ? "" : String(record["Foto.NomeDaTracciato"]).trim();
        if (nomeLista === "") {
            return nessuno;
        }
        if (origine === "tracciato") {
            return { soloLavorazione: true, avviso: "Foto della lista (" + nomeLista + "): si può cambiare solo per questa lavorazione." };
        }
        if (origine === "lavorazione") {
            return { soloLavorazione: true, avviso: "Foto scelta solo per questa lavorazione. La lista indica " + nomeLista + "." };
        }
        return nessuno;
    },

    /// Il cambio foto: l'elenco delle foto disponibili, l'anteprima, la
    /// scelta, lo scaricamento. 1.066 righe, ed e' il capofila delle 28 che vanno nel js nuovo.
    async openModalCambiaFoto(codice) {
        let me = this;
        var box = this.refSelected.item;

        if (box == null || box.isValid == null || !box.isValid) {
            await Modali.popup(
                "Nessun elemento selezionato",
                "Per cambiare foto è necessario selezionare un elemento in pagina."
            );
            return;
        }

        showLoading("Scaricamento dati...");
        await Utility.sleep(10);

        try {
            ReperimentoFoto.getFotoData(codice, async (objResult) => {
                try {
                    objResult.result = JSON.parse(objResult.result);
                }
                catch (e) {
                    messaggioUtente("Code SRF-48 Errore durante il parsing del risultato: " + e, "error");
                    hideLoading();
                    return;
                }

                console.log(objResult);

                var areaObj = ficoProcess.getAreaLavorazioneCorrente();
                if (areaObj == null) {
                    messaggioUtente("Code SRF-49 Area di lavorazione non trovata", "error");
                    hideLoading();
                    return;
                }
                var area = areaObj.sigla;

                var canaleObj = ficoProcess.getCanaleLavorazioneCorrente();
                if (canaleObj == null) {
                    messaggioUtente("Code SRF-50 Canale di lavorazione non trovato", "error");
                    hideLoading();
                    return;
                }
                var canale = canaleObj.sigla;

                await Modali.apriModal('dialogCambiaFoto', 'Cambia foto', true, [], true);

                const $footer = $('#footerCambiaFoto');
                $footer.empty();
                $footer.html(`
    <div style="
        display:flex;
        justify-content:flex-end;
        align-items:center;
        height:100%;
        width:100%;
        padding:10px;
        box-sizing:border-box;
    ">
        <button type="button" id="btnConfermaCambiaFoto" disabled>Conferma</button>
    </div>
`);

                const $body = $('#bodyCambiaFoto');
                $body.empty();

                let fotoList = Array.isArray(objResult.result) ? objResult.result : [];

                var schedaRef = me.schedeRefDati;
                var elementoCercato = schedaRef.find(f => f.recordInTracciato["Referenza.Codice"] == codice);
                var fotoAttuale = null;

                if (elementoCercato != null && elementoCercato.recordInTracciato != null) {
                    fotoAttuale = elementoCercato.recordInTracciato["Foto.Id"] || null;
                }

                //I20-980: il nome del file impaginato, per aprire il dialogo di scelta gia'
                //sulla foto che si sta sostituendo.
                var nomeFotoImpaginata = elementoCercato != null && elementoCercato.recordInTracciato != null
                    ? elementoCercato.recordInTracciato["Foto.Nome"]
                    : null;
                var hashFotoImpaginata = elementoCercato != null && elementoCercato.recordInTracciato != null
                    ? elementoCercato.recordInTracciato["Foto.Hash"]
                    : null;

                //Le regole del cliente tolgono alcune foto dalle proposte (Edro21: un jpg o png che ha
                //lo stesso nome in psd); la foto impostata per la referenza resta.
                fotoList = me.fotoProponibiliNelCambioFoto(fotoList, pluginMiddleware.getRegoleEsclusioneCambioFoto(), { id: fotoAttuale, nome: nomeFotoImpaginata });

                //TASK-6fb580d3: con un meta, la foto in uso e' quella del meta e va in cima.
                const fotoDelMeta = me.fotoDelMetaNelCambioFoto(elementoCercato != null ? elementoCercato.recordInTracciato : null);

                //TASK-60aaf10d: la foto della lista (Edro21) si cambia solo per questa lavorazione.
                const fotoDallaLista = me.ambitoDelCambioFoto(
                    elementoCercato != null ? elementoCercato.recordInTracciato : null,
                    pluginMiddleware.getFotoDaTracciato(),
                    me.idLavRecDelBoxAperto());

                const state = {
                    selectedUploadFile: null,
                    selectedUploadPreviewUrl: null,
                    selectedRemotePhoto: null,
                    currentActivePhoto: null
                };

                if (fotoAttuale != null) {
                    state.currentActivePhoto = fotoList.find(x =>
                        x.Attiva !== false && x.Id === fotoAttuale
                    ) || null;
                }

                function getScopeLabel(value) {
                    switch (value) {
                        case 'globale':
                            return 'Globale';
                        case 'canale_area':
                            return canale + ' ' + area;
                        case 'canale':
                            return canale;
                        case 'area':
                            return area;
                        case 'solo_lavorazione':
                            return 'Solo lavorazione';
                        default:
                            return 'Globale';
                    }
                }

                function getScopeOptionsHtml() {
                    if (fotoDallaLista.soloLavorazione) {
                        return `<option value="solo_lavorazione">Solo lavorazione</option>`;
                    }
                    return `
                    <option value="globale">Globale</option>
                    <option value="canale_area">${canale} ${area}</option>
                    <option value="canale">${canale}</option>
                    <option value="area">${area}</option>
                    <option value="solo_lavorazione">Solo lavorazione</option>
                `;
                }

                function getPhotoScopeValue(item) {
                    const hasArea = item.Area != null && item.Area !== '';
                    const hasCanale = item.Canale != null && item.Canale !== '';

                    if (!hasArea && !hasCanale) {
                        return 'globale';
                    }
                    if (hasArea && hasCanale) {
                        return 'canale_area';
                    }
                    if (hasCanale) {
                        return 'canale';
                    }
                    if (hasArea) {
                        return 'area';
                    }
                    return 'globale';
                }

                function getPhotoScopeText(item) {
                    const hasArea = item.Area != null && item.Area !== '';
                    const hasCanale = item.Canale != null && item.Canale !== '';

                    if (!hasArea && !hasCanale) {
                        return 'Globale';
                    }
                    if (hasArea && hasCanale) {
                        return item.Canale + ' ' + item.Area;
                    }
                    if (hasCanale) {
                        return item.Canale;
                    }
                    if (hasArea) {
                        return item.Area;
                    }
                    return '';
                }

                function isSelectableForCurrentContext(item) {
                    const areaOk = (item.Area == null || item.Area === '' || item.Area === area);
                    const canaleOk = (item.Canale == null || item.Canale === '' || item.Canale === canale);
                    return areaOk && canaleOk;
                }

                function getFotoHash(item) {
                    if (item == null) {
                        return '';
                    }

                    return item.Hash || item.hash || item.FileHash || item.fileHash || '';
                }

                function samePhotoName(itemA, itemB) {
                    if (itemA == null || itemB == null) {
                        return false;
                    }

                    const nomeA = itemA.Nome != null ? String(itemA.Nome) : '';
                    const nomeB = itemB.Nome != null ? String(itemB.Nome) : '';

                    return nomeA !== '' &&
                        nomeA === nomeB;
                }

                function hasSamePhotoInCurrentContext(item) {
                    return fotoList.some(x =>
                        x != null &&
                        isSelectableForCurrentContext(x) &&
                        samePhotoName(x, item)
                    );
                }

                function createObjectUrlFromFd(fd) {
                    const fileName = fd.nomeFile || '';
                    const lowerName = fileName.toLowerCase();

                    let mimeType = 'application/octet-stream';
                    if (lowerName.endsWith('.png')) mimeType = 'image/png';
                    else if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) mimeType = 'image/jpeg';
                    else if (lowerName.endsWith('.webp')) mimeType = 'image/webp';
                    else if (lowerName.endsWith('.gif')) mimeType = 'image/gif';
                    else if (lowerName.endsWith('.psd')) mimeType = 'image/vnd.adobe.photoshop';

                    const blob = new Blob([fd.file], { type: mimeType });
                    return URL.createObjectURL(blob);
                }

                function resetState() {
                    if (state.selectedUploadPreviewUrl) {
                        try {
                            URL.revokeObjectURL(state.selectedUploadPreviewUrl);
                        }
                        catch (e) {
                            console.log(e);
                        }
                    }

                    state.selectedUploadFile = null;
                    state.selectedUploadPreviewUrl = null;
                    state.selectedRemotePhoto = null;
                }

                function getScopeSelection() {
                    const selectEl = $('#selectScopeCambiaFoto')[0];
                    let value = 'globale';

                    if (selectEl != null && selectEl.selectedIndex != null && selectEl.selectedIndex >= 0) {
                        value = selectEl.options[selectEl.selectedIndex].value;
                    }
                    value = me.ambitoScelto(value, fotoDallaLista.soloLavorazione);

                    return {
                        value: value,
                        area: (value === 'area' || value === 'canale_area') ? area : null,
                        canale: (value === 'canale' || value === 'canale_area') ? canale : null,
                        validaSoloPerLavorazione: value === 'solo_lavorazione'
                    };
                }

                function updateConfirmButtonState() {
                    const enabled = state.selectedUploadFile != null || state.selectedRemotePhoto != null;
                    $('#btnConfermaCambiaFoto').prop('disabled', !enabled);
                }

                function renderBaseLayout() {
                    $body.html(`
        <div id="cambiaFotoWrapper" style="
            display:flex;
            flex-direction:column;
            height:100%;
            max-height:100%;
        ">
            <div id="cambiaFotoTopBar" style="
                flex:0 0 auto;
                padding:0 0 10px 0;
                background:#fff;
                border-bottom:1px solid #ccc;
                margin-bottom:10px;
            ">
                <select id="selectScopeCambiaFoto" style="width:100%; box-sizing:border-box;">
                    ${getScopeOptionsHtml()}
                </select>
                ${fotoDallaLista.avviso ? `<div id="avvisoFotoDallaLista" style="margin-top:6px; font-size:11px; color:#555;"></div>` : ''}
            </div>

            <div id="cambiaFotoScrollArea" style="
                flex:1 1 auto;
                overflow-y:auto;
                overflow-x:hidden;
                padding-right:4px;
            ">
                <div id="sectionUploadFoto" style="
                    border:1px solid #ccc;
                    padding:10px;
                    margin-bottom:12px;
                ">
                    <div style="
                        display:flex;
                        align-items:center;
                        justify-content:center;
                        gap:8px;
                        margin-bottom:10px;
                    ">
                        <button type="button" id="btnCaricaFoto">Carica foto</button>
                        <button type="button" id="btnResetFotoScelta" style="display:none;">X</button>
                    </div>

                    <div id="previewUploadFoto" style="
                        display:none;
                        text-align:center;
                    ">
                        <div style="
                            display:inline-flex;
                            align-items:center;
                            justify-content:center;
                            min-width:90px;
                            min-height:90px;
                            padding:8px;
                            border:1px solid #ddd;
                            background:#f8f8f8;
                        ">
                            <img id="imgPreviewUploadFoto" src="" style="max-width:120px; max-height:120px;">
                            <div id="txtAnteprimaNonDisponibile" style="display:none; color:#777; font-size:11px; text-align:center;"></div>
                        </div>
                        <div id="txtNomeUploadFoto" style="margin-top:6px; font-size:11px; word-break:break-word;"></div>
                    </div>
                </div>

                <div id="separatorOppure" style="
                    text-align:center;
                    margin:10px 0 14px 0;
                    font-weight:bold;
                ">Oppure</div>

                <div id="sectionFotoAttualeWrapper" style="
                    margin-bottom:12px;
                    display:none;
                ">
                    <div style="
                        margin-bottom:8px;
                        font-weight:bold;
                    ">Foto attuale</div>
                    <div id="sectionFotoAttuale"></div>
                </div>

                <div id="sectionFotoEsistenti"></div>

                <div id="sectionFotoDisattivateWrapper" style="
                    margin-top:12px;
                    display:none;
                ">
                    <div style="
                        margin-bottom:8px;
                        font-weight:bold;
                    ">Elementi disattivati</div>
                    <div id="sectionFotoDisattivate"></div>
                </div>

                <div id="sectionAltreFotoWrapper" style="
                    margin-top:12px;
                    display:none;
                ">
                    <button type="button" id="btnToggleAltreFoto">Altre foto</button>
                    <div id="sectionAltreFoto" style="
                        display:none;
                        margin-top:10px;
                    "></div>
                </div>
            </div>
        </div>
    `);

                    setScopeSelection('globale');
                }

                function setScopeSelection(value) {
                    const selectEl = $('#selectScopeCambiaFoto')[0];
                    if (selectEl == null) {
                        return;
                    }

                    //TASK-22d7fad2: se il valore non e' fra le voci (la tendina ha la sola "Solo
                    //lavorazione") si sceglie la prima: deselezionarle tutte lasciava la tendina vuota.
                    let trovata = false;
                    for (let i = 0; i < selectEl.options.length; i++) {
                        selectEl.options[i].selected = (selectEl.options[i].value === value);
                        trovata = trovata || selectEl.options[i].value === value;
                    }
                    if (!trovata && selectEl.options.length > 0) {
                        selectEl.options[0].selected = true;
                        selectEl.selectedIndex = 0;
                    }
                }
                
                function buildPhotoGrid($container, list, options) {
                    $container.empty();

                    options = options || {};

                    const isOtherSection = options.isOtherSection === true;
                    const isDisabledSection = options.isDisabledSection === true;

                    if (!Array.isArray(list) || list.length === 0) {
                        if (isOtherSection || isDisabledSection) {
                            return;
                        }
                        $container.html('<div>Nessuna foto disponibile</div>');
                        return;
                    }

                    for (let i = 0; i < list.length; i += 2) {
                        const $row = $(`
            <div style="
                display:flex;
                width:100%;
                margin-bottom:10px;
            "></div>
        `);

                        var isFromMeta = elementoCercato != null && elementoCercato.recordInTracciato != null
                            ? Boolean(elementoCercato.recordInTracciato["Foto.IsMeta"])
                            : false;
                        for (let j = i; j < i + 2 && j < list.length; j++) {
                            const item = list[j];
                            const selectable = isDisabledSection
                                ? true
                                : (isOtherSection ? !hasSamePhotoInCurrentContext(item) : isSelectableForCurrentContext(item));
                            const thumbUrl = olimpoIp + 'getThumbNailOnDemand?width=80&guidId=' + encodeURIComponent(item.GuidId);
                            const scopeText = getPhotoScopeText(item);
                            const contextText = getPhotoContextText(item);
                            //I20-971: data di caricamento della foto. Quando manca o non e'
                            //plausibile il badge non viene disegnato affatto.
                            const dataCaricamento = DataCaricamentoFoto.dataDaMostrare(item);
                            const dataBadgeHtml = dataCaricamento === '' ? '' : `
                                <div style="
                                    margin-top:4px;
                                    font-size:10px;
                                    color:#333;
                                    background:#e8e8e8;
                                    border:1px solid #ccc;
                                    border-radius:10px;
                                    padding:1px 8px;
                                " title="Data di caricamento della foto">${dataCaricamento}</div>
                            `;
                            const isActive = item.Attiva !== false;
                            const isDisabledItem = item.Attiva === false;


                            const isCurrentActivePhoto =
                                state.currentActivePhoto != null &&
                                state.currentActivePhoto.Id === item.Id;

                            let backgroundStyle = '#f8f8f8';
                            let opacityStyle = '1';
                            let cursorStyle = 'pointer';
                            let borderStyle = '1px solid #ccc';
                            let currentBadgeHtml = '';
                            let boxShadowStyle = 'none';

                            if (isCurrentActivePhoto && !isFromMeta) {
                                boxShadowStyle = 'inset 0 0 0 2px #f0a500';
                                currentBadgeHtml = `
                                <div style="
                                    position:absolute;
                                    top:6px;
                                    left:6px;
                                    font-size:10px;
                                    background:#f0a500;
                                    color:#000;
                                    padding:2px 6px;
                                    border-radius:10px;
                                    z-index:2;
                                ">Attuale</div>
                            `;
                            }

                            if (isOtherSection && !selectable) {
                                backgroundStyle = '#ebebeb';
                                opacityStyle = '0.65';
                                cursorStyle = 'default';
                            }

                            if (isDisabledSection || isDisabledItem) {
                                backgroundStyle = '#f3f0e8';
                                opacityStyle = selectable ? '1' : '0.65';
                                cursorStyle = selectable ? 'pointer' : 'default';
                            }

                            const clickClass = selectable ? 'foto-cambiabile' : 'foto-non-selezionabile';
                            const actionSymbol = isActive ? '⊘' : '✕';

                            const $cell = $(`
                <div style="
                    width:50%;
                    box-sizing:border-box;
                    padding:6px;
                ">
                    <div class="foto-item ${clickClass}" style="
                        position:relative;
                        display:flex;
                        flex-direction:column;
                        align-items:center;
                        justify-content:center;
                        padding:8px;
                        min-height:150px;
                        border:${borderStyle};
                        box-shadow:${boxShadowStyle};
                        background:${backgroundStyle};
                        opacity:${opacityStyle};
                        cursor:${cursorStyle};
                    ">
                    ${currentBadgeHtml}
                        <div class="foto-item-action" style="  
                            position:absolute;
                            top:6px;
                            right:6px;
                            width:18px;
                            height:18px;
                            border-radius:50%;
                            border:1px solid #999;
                            display:none;
                            align-items:center;
                            justify-content:center;
                            font-size:10px;
                            line-height:10px;
                            background:#fff;
                            z-index:2;
                        ">${actionSymbol}</div>

                        <div class="foto-item-bg" style="
                            display:flex;
                            align-items:center;
                            justify-content:center;
                            width:100%;
                            min-height:90px;
                            padding:6px;
                            box-sizing:border-box;
                            border-radius:4px;
                        ">
                            <img src="${thumbUrl}" style="
                                max-width:80px;
                                max-height:80px;
                                margin-bottom:0;
                            ">
                        </div>

                        <div style="
                            margin-top:6px;
                            font-size:11px;
                            text-align:center;
                            word-break:break-word;
                            width:100%;
                        ">${item.Nome}</div>

                        ${dataBadgeHtml}

                        <div style="
                            margin-top:4px;
                            font-size:10px;
                            text-align:center;
                            width:100%;
                        ">${contextText}</div>


                    </div>
                </div>
            `);

                            $cell.find('.foto-item').data('fotoData', {
                                Id: item.Id,
                                GuidId: item.GuidId,
                                Nome: item.Nome,
                                Area: item.Area,
                                Canale: item.Canale,
                                Attiva: item.Attiva,
                                scopeValue: getPhotoScopeValue(item),
                                thumbUrl: thumbUrl
                            });

                            $row.append($cell);
                        }

                        if (i + 1 >= list.length) {
                            $row.append(`
                <div style="
                    width:50%;
                    box-sizing:border-box;
                    padding:6px;
                "></div>
            `);
                        }

                        $container.append($row);
                    }
                }

                function renderPhotoSections() {
                    //I20-971: dentro ogni gruppo le foto vanno dalla piu' nuova alla piu' vecchia.
                    let fotoAttiveCompatibili = DataCaricamentoFoto.ordinaDallaPiuNuova(fotoList.filter(x =>
                        x.Attiva !== false && isSelectableForCurrentContext(x)
                    ));

                    let fotoDisattivateCompatibili = DataCaricamentoFoto.ordinaDallaPiuNuova(fotoList.filter(x =>
                        x.Attiva === false && isSelectableForCurrentContext(x)
                    ));

                    let fotoAltre = DataCaricamentoFoto.ordinaDallaPiuNuova(fotoList.filter(x =>
                        !isSelectableForCurrentContext(x)
                    ));

                    //TASK-6fb580d3: la foto del meta sta in cima, con la sua X; la stessa foto
                    //d'archivio, se il meta e' una foto dell'articolo, esce dalle liste.
                    if (fotoDelMeta != null) {
                        fotoAttiveCompatibili = fotoAttiveCompatibili.filter(x => !fotoDelMeta.eLaStessaDi(x));
                        fotoDisattivateCompatibili = fotoDisattivateCompatibili.filter(x => !fotoDelMeta.eLaStessaDi(x));
                        fotoAltre = fotoAltre.filter(x => !fotoDelMeta.eLaStessaDi(x));
                        $('#sectionFotoAttualeWrapper').show();
                        buildMetaCard($('#sectionFotoAttuale'));
                        renderListeSottoLaFotoAttuale(fotoAttiveCompatibili, fotoDisattivateCompatibili, fotoAltre);
                        return;
                    }

                    //La foto in uso si mostra per prima, sopra a tutte le sezioni. Esce dal suo
                    //gruppo per non comparire due volte, ma conserva le opzioni di quel gruppo,
                    //cosi' selezionabilita' e resa restano quelle di prima.
                    const idAttuale = state.currentActivePhoto != null ? state.currentActivePhoto.Id : null;
                    let fotoAttuale = null;
                    let opzioniAttuale = { isOtherSection: false, isDisabledSection: false };

                    const daAttive = DataCaricamentoFoto.estraiAttuale(fotoAttiveCompatibili, idAttuale);
                    if (daAttive.attuale != null) {
                        fotoAttuale = daAttive.attuale;
                        fotoAttiveCompatibili = daAttive.resto;
                    }
                    else {
                        const daDisattivate = DataCaricamentoFoto.estraiAttuale(fotoDisattivateCompatibili, idAttuale);
                        if (daDisattivate.attuale != null) {
                            fotoAttuale = daDisattivate.attuale;
                            fotoDisattivateCompatibili = daDisattivate.resto;
                            opzioniAttuale = { isOtherSection: false, isDisabledSection: true };
                        }
                        else {
                            const daAltre = DataCaricamentoFoto.estraiAttuale(fotoAltre, idAttuale);
                            if (daAltre.attuale != null) {
                                fotoAttuale = daAltre.attuale;
                                fotoAltre = daAltre.resto;
                                opzioniAttuale = { isOtherSection: true, isDisabledSection: false };
                            }
                        }
                    }

                    if (fotoAttuale != null) {
                        $('#sectionFotoAttualeWrapper').show();
                        buildPhotoGrid($('#sectionFotoAttuale'), [fotoAttuale], opzioniAttuale);
                    }
                    else {
                        $('#sectionFotoAttualeWrapper').hide();
                        $('#sectionFotoAttuale').empty();
                    }

                    renderListeSottoLaFotoAttuale(fotoAttiveCompatibili, fotoDisattivateCompatibili, fotoAltre);
                }

                //TASK-6fb580d3: la scheda della foto del meta. Non si sceglie (e' gia' in uso):
                //ha l'etichetta From_Meta con la X, che toglie il meta e chiude il dialogo.
                function buildMetaCard($container) {
                    $container.empty();
                    const thumbUrl = olimpoIp + 'getThumbNailOnDemand?width=80&guidId=' + encodeURIComponent(fotoDelMeta.GuidId);
                    const $cell = $(`
                <div style="display:flex; width:100%; margin-bottom:10px;">
                    <div style="width:50%; box-sizing:border-box; padding:6px;">
                        <div class="foto-item foto-del-meta" style="
                            position:relative;
                            display:flex;
                            flex-direction:column;
                            align-items:center;
                            justify-content:center;
                            padding:8px;
                            min-height:150px;
                            border:1px solid #ccc;
                            box-shadow:inset 0 0 0 2px #d9534f;
                            background:#f8f8f8;
                        ">
                            <div class="posto-etichetta-meta" style="position:absolute; top:6px; left:6px; z-index:2;"></div>
                            <div class="foto-item-bg" style="
                                display:flex;
                                align-items:center;
                                justify-content:center;
                                width:100%;
                                min-height:90px;
                                padding:6px;
                                box-sizing:border-box;
                                border-radius:4px;
                            ">
                                <img src="${thumbUrl}" style="max-width:80px; max-height:80px;">
                            </div>
                            <div class="nome-foto-del-meta" style="
                                margin-top:6px;
                                font-size:11px;
                                text-align:center;
                                word-break:break-word;
                                width:100%;
                            "></div>
                            <div style="margin-top:4px; font-size:10px; text-align:center; width:100%;">Solo lavorazione</div>
                        </div>
                    </div>
                    <div style="width:50%; box-sizing:border-box; padding:6px;"></div>
                </div>
            `);
                    $cell.find('.nome-foto-del-meta').text(fotoDelMeta.Nome);
                    $cell.find('.posto-etichetta-meta').append(me.etichettaFromMeta(true, async function () {
                        const tolto = await me.chiediDiTogliereIlMeta(codice);
                        if (tolto) {
                            Modali.closeAllModal();
                        }
                    }));
                    $container.append($cell);
                }

                function renderListeSottoLaFotoAttuale(fotoAttiveCompatibili, fotoDisattivateCompatibili, fotoAltre) {
                    buildPhotoGrid($('#sectionFotoEsistenti'), fotoAttiveCompatibili, {
                        isOtherSection: false,
                        isDisabledSection: false
                    });

                    buildPhotoGrid($('#sectionFotoDisattivate'), fotoDisattivateCompatibili, {
                        isOtherSection: false,
                        isDisabledSection: true
                    });

                    if (fotoDisattivateCompatibili.length > 0) {
                        $('#sectionFotoDisattivateWrapper').show();
                    } else {
                        $('#sectionFotoDisattivateWrapper').hide();
                        $('#sectionFotoDisattivate').empty();
                    }

                    if (fotoAltre.length > 0) {
                        $('#sectionAltreFotoWrapper').show();
                        buildPhotoGrid($('#sectionAltreFoto'), fotoAltre, {
                            isOtherSection: true,
                            isDisabledSection: false
                        });
                    } else {
                        $('#sectionAltreFotoWrapper').hide();
                        $('#sectionAltreFoto').empty();
                    }
                }

                function getPhotoContextText(item) {
                    const hasArea = item.Area != null && item.Area !== '';
                    const hasCanale = item.Canale != null && item.Canale !== '';

                    if (!hasArea && !hasCanale) {
                        return 'Globale';
                    }
                    if (hasArea && hasCanale) {
                        return item.Canale + ' ' + item.Area;
                    }
                    if (hasCanale) {
                        return item.Canale;
                    }
                    if (hasArea) {
                        return item.Area;
                    }
                    return 'Globale';
                }

                function buildScopeFromSelection() {
                    const value = me.ambitoScelto($('#selectScopeCambiaFoto').val(), fotoDallaLista.soloLavorazione);

                    return {
                        value: value,
                        area: (value === 'area' || value === 'canale_area') ? area : null,
                        canale: (value === 'canale' || value === 'canale_area') ? canale : null,
                        validaSoloPerLavorazione: value === 'solo_lavorazione'
                    };
                }

                function getPhotoSpecificityRank(areaValue, canaleValue) {
                    const hasArea = areaValue != null && areaValue !== '';
                    const hasCanale = canaleValue != null && canaleValue !== '';

                    if (hasArea && hasCanale) return 3;
                    if (hasArea) return 2;
                    if (hasCanale) return 1;
                    return 0;
                }

                function getPhotoSpecificityText(areaValue, canaleValue) {
                    const hasArea = areaValue != null && areaValue !== '';
                    const hasCanale = canaleValue != null && canaleValue !== '';

                    if (hasArea && hasCanale) return (canaleValue + ' ' + areaValue);
                    if (hasArea) return areaValue;
                    if (hasCanale) return canaleValue;
                    return 'Globale';
                }

                function getPhotosThatWillBeDisabled(targetScope) {
                    const targetRank = getPhotoSpecificityRank(targetScope.area, targetScope.canale);
                    const currentRank = state.currentActivePhoto != null
                        ? getPhotoSpecificityRank(state.currentActivePhoto.Area, state.currentActivePhoto.Canale)
                        : null;

                    if (currentRank == null || targetRank >= currentRank) {
                        return [];
                    }

                    return fotoList.filter(item => {
                        if (item.Attiva === false) {
                            return false;
                        }

                        // Escludiamo tutto ciò che appartiene ad altri contesti
                        if (!isSelectableForCurrentContext(item)) {
                            return false;
                        }

                        const itemRank = getPhotoSpecificityRank(item.Area, item.Canale);
                        if (itemRank <= targetRank) {
                            return false;
                        }

                        // Se stiamo scegliendo una foto esistente, quella scelta non va inclusa
                        if (state.selectedRemotePhoto != null && item.Id === state.selectedRemotePhoto.Id) {
                            return false;
                        }

                        return true;
                    });
                }

                function buildDisableWarningConfirmContent(list) {
                    const $root = $(`
        <div style="
            display:flex;
            flex-direction:column;
            width:100%;
            height:100%;
            overflow:hidden;
        "></div>
    `);

                    const $text = $(`
        <div style="margin-bottom:10px;">
            <div style="font-weight:bold; margin-bottom:8px;">
                La foto che verrà impostata è di un grado più basso rispetto a quella attualmente attiva, se procedete le seguenti foto saranno disattivate:
            </div>
        </div>
    `);

                    const $list = $(`
        <div style="
            display:flex;
            flex-direction:column;
            gap:8px;
            max-height:240px;
            overflow:auto;
            border:1px solid #ccc;
            padding:8px;
            box-sizing:border-box;
            width:100%;
        "></div>
    `);

                    const $preview = $(`
        <div id="confirmFotoPreviewLarge" style="
            display:none;
            position:fixed;
            top:50%;
            left:50%;
            transform:translate(-50%, -50%);
            background:#fff;
            border:1px solid #999;
            padding:10px;
            z-index:99999;
            box-shadow:0 2px 10px rgba(0,0,0,0.35);
            pointer-events:none;
        ">
            <img src="" style="max-width:300px; max-height:300px; display:block;">
        </div>
    `);

                    for (let i = 0; i < list.length; i++) {
                        const item = list[i];
                        const thumbUrl = olimpoIp + 'getThumbNailOnDemand?width=60&guidId=' + encodeURIComponent(item.GuidId);
                        const bigUrl = olimpoIp + 'getThumbNailOnDemand?width=300&guidId=' + encodeURIComponent(item.GuidId);
                        const contextText = getPhotoSpecificityText(item.Area, item.Canale);

                        const $row = $(`
                            <div style="
                                display:flex;
                                align-items:center;
                                gap:10px;
                                width:100%;
                            ">
                                <img src="${thumbUrl}" style="
                                    width:40px;
                                    height:auto;
                                    border:1px solid #ccc;
                                    background:#f8f8f8;
                                    padding:2px;
                                    box-sizing:border-box;
                                    cursor:pointer;
                                ">
                                <div style="display:flex; flex-direction:column; min-width:0;">
                                    <div style="font-size:12px; word-break:break-word;">${item.Nome}</div>
                                    <div style="font-size:10px; opacity:0.8;">${contextText}</div>
                                </div>
                            </div>
                        `);

                        $row.find('img').on('mouseenter', function () {
                            $preview.find('img').attr('src', bigUrl);
                            $preview.css('display', 'block');
                        });

                        $row.find('img').on('mouseleave', function () {
                            $preview.css('display', 'none');
                            $preview.find('img').attr('src', '');
                        });

                        $list.append($row);
                    }

                    $root.append($text);
                    $root.append($list);
                    $root.append($preview);

                    return $root;
                }

                function resetInterface() {
                    resetState();
                    renderBaseLayout();
                    if (fotoDallaLista.avviso) {
                        $('#avvisoFotoDallaLista').text(fotoDallaLista.avviso);
                    }
                    renderPhotoSections();
                    bindUiEvents();
                    updateConfirmButtonState();
                }

                function bindUiEvents() {
                    $('#btnConfermaCambiaFoto').off('click').on('click', async function () {
                        if (state.selectedUploadFile == null && state.selectedRemotePhoto == null) {
                            return;
                        }

                        const scope = getScopeSelection();

                        const fotosToDisable = getPhotosThatWillBeDisabled(scope);
                        if (fotosToDisable.length > 0) {
                            const confirmContent = buildDisableWarningConfirmContent(fotosToDisable);
                            const res = await Modali.confirm(confirmContent);

                            if (!res) {
                                return;
                            }
                        }


                        try {
                            showLoading("Aggiornamento foto...");
                            await Utility.sleep(10);

                            if (state.selectedRemotePhoto != null) {
                                const esito = await me.updateImmagineEsistente(
                                    codice,
                                    scope.area,
                                    scope.canale,
                                    scope.validaSoloPerLavorazione,
                                    state.selectedRemotePhoto.Id,
                                    fotoList
                                );

                                hideLoading();

                                if (esito) {
                                    Modali.closeAllModal();
                                }

                                return;
                            }

                            if (state.selectedUploadFile != null) {
                                await me.updateImmagine(
                                    codice,
                                    1,
                                    scope.area,
                                    scope.canale,
                                    state.selectedUploadFile,
                                    scope.validaSoloPerLavorazione,
                                    fotoList
                                );

                                hideLoading();
                                Modali.closeAllModal();
                                return;
                            }

                            hideLoading();
                        }
                        catch (e) {
                            console.log(e);
                            hideLoading();
                            await Modali.popup(
                                "Errore",
                                "Si è verificato un errore durante l'aggiornamento della foto."
                            );
                        }
                    });

                    $('#btnCaricaFoto').off('click').on('click', async function () {
                        try {
                            //I20-980: prima di mandare l'operatore a cercare, si guarda se nella
                            //cartella Links c'e' gia' il file che sta cercando e glielo si propone.
                            var fd = await me.fotoDaProporreDallaCartella(
                                codice,
                                { nome: nomeFotoImpaginata, hash: hashFotoImpaginata },
                                fotoList.map(function (foto) {
                                    return { nome: foto != null ? foto.Nome : null, hash: getFotoHash(foto) };
                                }));

                            if (fd == null) {
                                //Niente da proporre, oppure l'operatore ha detto di no: si sfoglia,
                                //partendo dalla foto attuale nella cartella della lavorazione.
                                fd = await selectFile(
                                    me.percorsoDiPartenzaPerFoto(percorsoLinks, nomeFotoImpaginata));
                            }
                            if (fd == null) {
                                return;
                            }

                            const lowerName = (fd.nomeFile || '').toLowerCase();
                            const validExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.psd'];
                            const isValidImage = validExtensions.some(ext => lowerName.endsWith(ext));

                            if (!isValidImage || fd.file == null) {
                                await Modali.popup(
                                    "File non valido",
                                    "Seleziona un file immagine valido."
                                );
                                return;
                            }

                            if (state.selectedUploadPreviewUrl) {
                                try {
                                    URL.revokeObjectURL(state.selectedUploadPreviewUrl);
                                }
                                catch (e) {
                                    console.log(e);
                                }
                            }

                            const previewUrl = createObjectUrlFromFd(fd);

                            state.selectedUploadFile = fd;
                            state.selectedUploadPreviewUrl = previewUrl;
                            state.selectedRemotePhoto = null;

                            setScopeSelection('globale');
                            updateConfirmButtonState();

                            me.mostraAnteprimaCaricamento(fd.nomeFile, previewUrl, fd.file);
                            $('#txtNomeUploadFoto').text(fd.nomeFile || '');
                            $('#previewUploadFoto').show();
                            $('#btnResetFotoScelta').show();

                            $('#sectionFotoAttualeWrapper').hide();
                            $('#sectionFotoEsistenti').hide();
                            $('#sectionFotoDisattivateWrapper').hide();
                            $('#sectionAltreFotoWrapper').hide();
                            $('#separatorOppure').hide();

                            $('.foto-item').css('border', '1px solid #ccc');
                            $('.foto-item-bg').css('background', 'transparent');
                        }
                        catch (e) {
                            console.log(e);
                            await Modali.popup(
                                "Errore",
                                "Errore durante il caricamento della foto."
                            );
                        }
                    });

                    $('#btnResetFotoScelta').off('click').on('click', function () {
                        resetInterface();
                    });

                    $('#btnToggleAltreFoto').off('click').on('click', function () {
                        const $section = $('#sectionAltreFoto');
                        const $scrollArea = $('#cambiaFotoScrollArea');
                        const isHidden = $section.css('display') === 'none';

                        if (isHidden) {
                            $section.css('display', 'block');
                            $(this).text('Nascondi altre foto');

                            // piccolo scroll verso il basso per far percepire che è comparso qualcosa
                            setTimeout(function () {
                                const currentScroll = $scrollArea.scrollTop();
                                $scrollArea.scrollTop(currentScroll + 80);
                            }, 30);
                        }
                        else {
                            $section.css('display', 'none');
                            $(this).text('Altre foto');
                        }
                    });

                    $('.foto-cambiabile').off('click').on('click', function () {
                        state.selectedUploadFile = null;
                        if (state.selectedUploadPreviewUrl) {
                            try {
                                URL.revokeObjectURL(state.selectedUploadPreviewUrl);
                            }
                            catch (e) {
                                console.log(e);
                            }
                        }
                        state.selectedUploadPreviewUrl = null;

                        $('#previewUploadFoto').hide();
                        $('#imgPreviewUploadFoto').attr('src', '').show();
                        $('#txtAnteprimaNonDisponibile').hide().text('');
                        $('#txtNomeUploadFoto').text('');
                        $('#btnResetFotoScelta').hide();

                        //La sezione della foto attuale torna visibile solo se ha una scheda:
                        //senza foto in uso non deve comparire un riquadro vuoto.
                        if ($('#sectionFotoAttuale .foto-item').length > 0) {
                            $('#sectionFotoAttualeWrapper').show();
                        }
                        $('#sectionFotoEsistenti').show();
                        $('#sectionFotoDisattivateWrapper').show();
                        if ($('#sectionAltreFoto .foto-item').length > 0) {
                            $('#sectionAltreFotoWrapper').show();
                        }
                        $('#separatorOppure').show();

                        $('.foto-item').css('border', '1px solid #ccc');
                        $('.foto-item-bg').css('background', 'transparent');

                        $(this).css('border', '1px solid #5b9dff');
                        $(this).find('.foto-item-bg').css('background', '#dcecff');

                        const fotoData = $(this).data('fotoData');
                        state.selectedRemotePhoto = fotoData;

                        setScopeSelection(fotoData.scopeValue);
                        updateConfirmButtonState();
                    });
                }

                resetInterface();

                hideLoading();
            });
        }
        catch (e) {
            hideLoading();
        }
    },

    /// I20-1132: dopo che updateFoto ha rigruppato il box, la scheda e la selezione di InDesign
    /// seguono il gruppo nuovo, e il ciclo di controllo lo accetta come selezione corrente: cosi' il
    /// riscaricamento della scheda e la reimpaginazione lavorano sul box che c'e', e al rilascio
    /// del ciclo non parte una riapertura della scheda. Con un box non valido non fa niente.
    seguiBoxRicostruito(box) {
        if (box == null || !box.isValid) {
            return false;
        }
        if (this.refSelected != null) {
            this.refSelected.item = box;
        }
        Utility.selezionaBox(box);
        if (typeof indesignEvents !== "undefined" && indesignEvents != null && typeof indesignEvents.accettaSelezione === "function") {
            indesignEvents.accettaSelezione([box.id]);
        }
        return true;
    },

    /// IST-631: se le segnalazioni sono disattivate per la lavorazione (SchermataSegnalazioni.disattivate).
    /// La schermata si chiede qui, quando serve: si carica con mezzo Plugin.
    segnalazioniDisattivate() {
        return require('../segnalazioni/schermata').disattivate();
    },

    /// IST-631: dopo un cambio foto da Foto P/S (Carica foto, foto dell'archivio, Applica) ricalcola nel
    /// bollino le segnalazioni personalizzate sul nome delle foto (Edro21: PSD-01), come l'impaginazione:
    /// sul nome della foto di ogni referenza primaria o secondaria della scheda. Quella della foto di prima
    /// sparisce, quella della foto nuova compare, le altre segnalazioni restano. Si usano i nomi del dato e
    /// non i file in pagina: una foto non trovata mostra il segnaposto, che non e' la foto da controllare.
    /// Con le segnalazioni disattivate, o senza regole sul nome della foto, il box non si tocca. Se il
    /// bollino si ridisegna il box si rigruppa: la scheda e la selezione seguono il box nuovo, che si
    /// restituisce. Non lancia: la foto e' gia' impaginata.
    /// L3: opzioni.soloTogliere (porta su Istanta, dove la foto in pagina non e' stata appena impaginata
    /// dal Plugin): restano solo le voci sul nome della foto che il bollino ha gia', nessuna si aggiunge.
    /// Ogni cambio foto passa di qui: le differenze del box si rifaranno tornando sulla schermata di edit.
    /// L4: per tutti i clienti, anche senza regole sul nome della foto, esce dal bollino la FNF-01 della
    /// foto che ora e' in pagina (Segnalazioni.togliVociFotoNonPiuVere); Foto P/S non la scrive mai.
    aggiornaSegnalazioniFotoDelBox(box, opzioni = null) {
        try {
            this.segnaDifferenzeDaRifare();
            if (box == null || !box.isValid || this.segnalazioniDisattivate()) {
                return box;
            }
            const codici = pluginMiddleware.getSegnalazioniPersonalizzate()
                .filter(r => r.campo === "nomeFoto" && r.codice !== "")
                .map(r => r.codice);
            let esito = { box: box, cambiate: false };
            if (codici.length > 0) {
                const vociFoto = [];
                (this.schedeRefDati || []).forEach(scheda => {
                    const record = scheda != null ? scheda.recordInTracciato : null;
                    if (record == null || (record.StatoSelezione != 1 && record.StatoSelezione != 2)) {
                        return;
                    }
                    pluginMiddleware.segnalazioniPersonalizzate("nomeFoto", record["Foto.Nome"]).forEach(s => {
                        vociFoto.push(etichettaSegnalazioni.daSegnalazione({ msg: s.testo, typeMessage: s.gravita }));
                    });
                });
                const daTenere = opzioni != null && opzioni.soloTogliere === true
                    ? Segnalazioni.vociGiaNelBollino(Segnalazioni.leggiDalBox(box), vociFoto)
                    : vociFoto;
                esito = Segnalazioni.aggiornaVociFoto(box, codici, daTenere);
            }
            const dopoPersonalizzate = esito.box != null ? esito.box : box;
            const schermata = require('../segnalazioni/schermata');
            const esitoNonTrovate = Segnalazioni.togliVociFotoNonPiuVere(dopoPersonalizzate, etichetta => schermata.eFotoDelBox(etichetta), true);
            const aggiornato = esitoNonTrovate.box != null ? esitoNonTrovate.box : dopoPersonalizzate;
            //Il box si segue solo se il bollino l'ha rigruppato; l'elenco della scheda si rilegge ogni
            //volta che le voci cambiano, anche quando sparisce l'ultima e il box resta lo stesso.
            if (aggiornato !== box) {
                this.seguiBoxRicostruito(aggiornato);
            }
            if (esito.cambiate || esitoNonTrovate.cambiate) {
                this.rileggiSegnalazioniDellaScheda(aggiornato);
            }
            return aggiornato;
        }
        catch (e) {
            console.error("Code SRF-181 Segnalazioni sulle foto del box non aggiornate dopo il cambio foto: " + e);
            return box;
        }
    },

    /// IST-631: dopo che il ricalcolo ha riscritto il bollino, la scheda fa quello che fa dopo "Risolvi":
    /// rilegge le voci dal box (l'elenco "Segnalazioni di impaginazione" le tiene in memoria, lette
    /// all'apertura della scheda), aggiorna il segnalino accanto al codice e riallinea l'icona della pagina.
    /// Non lancia: il bollino e' gia' giusto, al peggio l'elenco si riallinea riaprendo la scheda.
    /// L3: anche il Report Integrita', se e' aperto, rilegge le voci del box (vociDelBoxCambiate, senza
    /// server); chiuso le rilegge dai bollini quando si riapre.
    rileggiSegnalazioniDellaScheda(box) {
        try {
            this.leggiVociBollino(box);
            this.aggiornaPulsanteSegnalazioni();
            if (box != null && box.isValid && box.parentPage != null) {
                require('../segnalazioni/schermata').controllaPagine([box.parentPage.name]);
            }
            if (box != null && box.isValid && typeof ReportIntegrita !== "undefined" && ReportIntegrita != null
                && typeof ReportIntegrita.vociDelBoxCambiate === "function") {
                ReportIntegrita.vociDelBoxCambiate(box);
            }
        }
        catch (e) {
            console.error("Code SRF-183 Segnalazioni della scheda non rilette dopo il cambio foto: " + e);
        }
    },

    /// I20-1205: gli stati P/S che le caselle della scheda mostrano adesso, { codice: stato }. Vuoto
    /// se la scheda non ha caselle (gruppo di una referenza sola).
    statiFotoPsDelleCaselle() {
        var stati = {};
        $("#cambiaPS").find("input.primary-check, input.secondary-check").each(function () {
            var cod = String($(this).attr('codice'));
            if (stati[cod] == null) {
                stati[cod] = 3;
            }
            if ($(this).prop('checked') && stati[cod] !== 1) {
                stati[cod] = $(this).hasClass('primary-check') ? 1 : 2;
            }
        });
        return stati;
    },

    /// I20-1205: rimette le caselle sugli stati dati; i codici che non ci sono si saltano.
    impostaCaselleFotoPs(stati) {
        $("#cambiaPS").find("input.primary-check, input.secondary-check").each(function () {
            var stato = stati[String($(this).attr('codice'))];
            if (stato != null) {
                $(this).prop('checked', $(this).hasClass('primary-check') ? stato === 1 : stato === 2);
            }
        });
    },

    /// I20-1205: le spunte non applicate della scheda Foto P/S del gruppo, da rimettere dopo un
    /// ridisegno (Cambia foto, foto da impaginare o da scaricare), o null se non ce ne sono o se la
    /// scheda mostrava un altro gruppo.
    fotoPsInSospeso(codiceGruppo) {
        if (this.fotoPsMostrate == null || this.fotoPsMostrate.codiceGruppo !== codiceGruppo) {
            return null;
        }
        var adesso = this.statiFotoPsDelleCaselle();
        return this.modificheFotoPsNonApplicate(this.fotoPsMostrate.salvati, adesso) > 0 ? adesso : null;
    },

    /// I20-1205: la domanda da fare prima di lasciare la scheda Foto P/S, o null se la scheda non e'
    /// aperta o non ha spunte non applicate. La chiedono il menu' del pannello (jsIndexControls) e
    /// il ciclo della selezione (indesignEvents).
    avvisoModificheFotoPs() {
        if (this.fotoPsMostrate == null || $("#Tab6").css("display") == "none") {
            return null;
        }
        var diverse = this.modificheFotoPsNonApplicate(this.fotoPsMostrate.salvati, this.statiFotoPsDelleCaselle());
        return diverse > 0 ? this.TESTO_MODIFICHE_FOTO_PS : null;
    },

    /// I20-1205: l'operatore esce senza applicare: le caselle tornano come sono salvate, cosi'
    /// riaprendo la scheda le spunte abbandonate non ricompaiono.
    scartaModificheFotoPs() {
        if (this.fotoPsMostrate != null) {
            this.impostaCaselleFotoPs(this.fotoPsMostrate.salvati);
        }
    },

    /// I20-1205: un cambio di selezione in InDesign mentre la scheda Foto P/S ha spunte non applicate.
    /// Lo chiama il ciclo della selezione prima di interpretarla; true vuol dire "questo giro e'
    /// mio, non andare avanti". Il box torna selezionato e si chiede all'operatore: restando, le
    /// spunte sono intatte; uscendo, si scartano e la selezione torna dove aveva cliccato. Se il box
    /// non si puo' riselezionare (per esempio un altro documento davanti) la selezione si lascia
    /// andare, come prima.
    async trattieniSelezionePerFotoPs() {
        var avviso = this.avvisoModificheFotoPs();
        var box = this.refSelected != null ? this.refSelected.item : null;
        if (avviso == null || box == null || !box.isValid) {
            return false;
        }
        var nuovaSelezione = [];
        try {
            nuovaSelezione = Array.from(app.selection);
        }
        catch (e) {
            nuovaSelezione = [];
        }
        if (!this.riselezionaBox(box)) {
            return false;
        }
        indesignEvents.setBusy(true);
        indesignEvents.accettaSelezione([box.id]);
        try {
            var esci = await Modali.confirm(avviso);
            if (!esci) {
                return true;
            }
            this.scartaModificheFotoPs();
            try {
                app.selection = nuovaSelezione.length > 0 ? nuovaSelezione : null;
            }
            catch (e) {
                console.error("Code SRF-150 La selezione non si e' potuta rimettere dove l'operatore aveva cliccato: " + e);
            }
            return true;
        }
        finally {
            indesignEvents.setBusy(false);
        }
    },

    /// I20-1205: dopo un salvataggio che cambia le foto mostrate nel box, propone il Fix Foto con la
    /// domanda data. Se la configurazione del cliente non ha una disposizione per le foto visibili
    /// del box, non lo propone e dice di sistemarle a mano: il fix uscirebbe senza fare niente.
    /// true se il fix e' stato applicato.
    async proponiFixFoto(box, domanda) {
        var avviso = SistemazioneFoto.avvisoFotoAMano(box);
        if (avviso != null) {
            //Modali.popup non ritorna mai: non si aspetta.
            Modali.popup("Foto da sistemare a mano", avviso);
            return false;
        }
        var procedi = await Modali.confirm(domanda);
        if (!procedi) {
            return false;
        }
        //il fix foto automatico posiziona tutte le foto primarie e secondarie al posto giusto in base alla meccanica
        //TASK-99de57d1: con la referenza del box, come il Fix foto manuale: un BOX_STD FRESCHISSIMI
        //di Coop torna a tutto box invece di cercare lo spazio libero.
        var referenza = await referenzaDelBox(box);
        //L4: fuori dall'impaginazione le CSF-12/19/27 che il fix non produce piu' escono dal bollino
        //(conVociDelFixFoto di indexNew), e la scheda, la schermata e il report lo sanno.
        if (typeof conVociDelFixFoto === "function") {
            var esitoFix = conVociDelFixFoto(box, function () {
                return SistemazioneFoto.sistemaFotoDelBox(box, referenza);
            });
            if (esitoFix != null && esitoFix.cambiate) {
                if (esitoFix.box !== box) {
                    this.seguiBoxRicostruito(esitoFix.box);
                }
                this.rileggiSegnalazioniDellaScheda(esitoFix.box);
            }
        }
        else {
            SistemazioneFoto.sistemaFotoDelBox(box, referenza);
        }
        //L3: le foto si sono spostate, e le differenze (CSF-013 compresi) si rifanno sulla schermata di edit.
        this.segnaDifferenzeDaRifare();
        messaggioUtente("Fix Foto automatico applicato", "success", false, 3);
        return true;
    },

    /// L3: dopo un'operazione sulle foto che cambia il dato sul server (Applica P/S, porta su Istanta,
    /// Estendi ed Elimina di un'extra parziale) il Report Integrita' ricontrolla la riga del box, come
    /// dopo il Salva della scheda (avvisaReportDeiBoxRifatti, "scheda"). Il box e' quello che la scheda
    /// segue adesso: il bollino o il fix possono averlo rigruppato.
    async avvisaReportDelBoxDellaScheda(box) {
        const seguito = this.refSelected != null && this.refSelected.item != null ? this.refSelected.item : box;
        if (seguito == null || !seguito.isValid) {
            return 0;
        }
        return await this.avvisaReportDeiBoxRifatti([seguito], "scheda");
    },

    /// L3: dopo Estendi o Elimina di un'extra parziale la sua FEX-01 esce dal bollino; se le voci sono
    /// cambiate la scheda le rilegge, e con lei la schermata delle segnalazioni e il report aperto.
    /// Restituisce il box, che il bollino puo' aver rigruppato.
    togliSegnalazioneParzialeDallaScheda(box, guidId) {
        const vociPrima = box != null && box.isValid ? Segnalazioni.leggiDalBox(box) : [];
        const dopo = FotoExtraGruppo.togliSegnalazioneParziale(box, guidId);
        this.refSelected.item = dopo;
        try {
            if (dopo != null && dopo.isValid && !Segnalazioni.stesseVoci(vociPrima, Segnalazioni.leggiDalBox(dopo))) {
                this.rileggiSegnalazioniDellaScheda(dopo);
            }
        }
        catch (e) {
            console.error("Code SRF-209 Scheda non riletta dopo la segnalazione della foto extra tolta: " + e);
        }
        return dopo;
    },

    /// I20-1230: impagina nel box la foto di una referenza dopo Applica di Foto P/S. Il pacchetto foto
    /// porta solo primarie e secondarie: la foto di una referenza appena resa primaria o secondaria
    /// puo' non essere nei Links. Allora si scarica da sola (assicuraFotoNeiLinks, come Cambia foto) e
    /// si impagina con un secondo tentativo, se InDesign non vede ancora il file. Con la foto gia' nei
    /// Links, o per una referenza non selezionata, e' l'impaginazione di prima.
    async impaginaFotoPs(objItem, box, imgRectangle, noRender) {
        var stato = objItem.StatoSelezione;
        var codice = objItem["Referenza.Codice"];
        var nomeFoto = stato != 3 ? objItem["Foto.Nome"] : null;
        if (nomeFoto == null || nomeFoto === "" || ReperimentoFoto.fotoPresenteNeiLinks(nomeFoto)) {
            return FotoPlacer.updateFoto(nomeFoto, box, imgRectangle, codice, stato, noRender);
        }

        var scaricata = false;
        showLoading("Scaricamento della foto " + nomeFoto + "...");
        try {
            scaricata = await ReperimentoFoto.assicuraFotoNeiLinks(nomeFoto, objItem["Foto.guidid"]);
        }
        finally {
            hideLoading();
        }
        if (!scaricata) {
            messaggioUtente("Code SRF-153 Edit P/S: la foto " + nomeFoto + " della referenza " + codice + " non si e' potuta scaricare, scaricarla dal pulsante di Foto P/S", "warning");
        }
        return await ReperimentoFoto.impaginaFotoAppenaDisponibile(nomeFoto, box, imgRectangle, codice, stato, noRender);
    },

    /// IST-631: un pulsante di una riga di errore di Foto P/S impagina la foto del dato nel box (nel
    /// riquadro della referenza, o dove la trova updateFoto se nel box non c'e'), la mette dietro la
    /// primaria se non e' la primaria stessa e ricalcola le segnalazioni sul nome delle foto: la PSD-01
    /// di un jpg sostituito dal psd non deve restare nel bollino. Restituisce il box, che il ricalcolo
    /// puo' aver rifatto.
    impaginaFotoDallaRiga(nomeFoto, box, fotoRectangle, codice, fotoPrimaria) {
        let result = FotoPlacer.updateFoto(nomeFoto, box, fotoRectangle, codice);
        if (result != null && result.box != null) {
            box = result.box;
        }
        let fotoImpaginata = result != null ? result.fotoRectangle : null;
        if (fotoPrimaria != null && fotoImpaginata != null && fotoImpaginata.id != fotoPrimaria.rectangle.id) {
            fotoImpaginata.sendToBack(fotoPrimaria.rectangle);
        }
        return this.aggiornaSegnalazioniFotoDelBox(box);
    },

    /// IST-631: il pulsante di download di una riga di errore di Foto P/S. Scaricava e ridisegnava
    /// soltanto, e la riga diventava "ricollegarla" o "impaginare": un secondo clic per una foto
    /// appena scaricata. Ora, se lo scaricamento la porta nei Links, la foto si impagina da sola, con
    /// il secondo tentativo se InDesign non vede ancora il file, e le segnalazioni si ricalcolano.
    /// Se il file non e' arrivato il box non cambia e la riga resta quella di download.
    scaricaEImpaginaDallaRiga(nomeFoto, box, fotoRectangle, codice, fotoPrimaria) {
        let me = this;
        return ReperimentoFoto.avviaSyncPacchettoFoto(2, async function () {
            try {
                if (nomeFoto != null && nomeFoto !== "" && ReperimentoFoto.fotoPresenteNeiLinks(nomeFoto)) {
                    let result = await ReperimentoFoto.impaginaFotoAppenaDisponibile(nomeFoto, box, fotoRectangle, codice);
                    if (result != null && result.box != null) {
                        box = result.box;
                    }
                    let fotoImpaginata = result != null ? result.fotoRectangle : null;
                    if (fotoPrimaria != null && fotoImpaginata != null && fotoImpaginata.id != fotoPrimaria.rectangle.id) {
                        fotoImpaginata.sendToBack(fotoPrimaria.rectangle);
                    }
                    box = me.aggiornaSegnalazioniFotoDelBox(box);
                }
            }
            catch (e) {
                console.error("Code SRF-182 Foto " + nomeFoto + " scaricata ma non impaginata dalla riga di Foto P/S: " + e);
                messaggioUtente("Code SRF-182 Foto " + nomeFoto + " scaricata ma non impaginata, impaginarla dal pulsante della riga", "warning");
            }
            me.EditFotoPrimarieSecondarie(box);
        }, [codice]);
    },

    /// I20-1230: la riga di Foto P/S per una foto nel box con il collegamento rotto. Se nei Links c'e'
    /// un file con quel nome - un documento arrivato da un'altra postazione punta alle sue cartelle -
    /// il box va ricollegato a quel file; altrimenti la foto si scarica, come prima.
    rigaFotoCollegamentoRotto(nomeFoto) {
        if (nomeFoto != null && nomeFoto !== "" && ReperimentoFoto.fotoPresenteNeiLinks(nomeFoto)) {
            return {
                azione: "ricollega",
                testo: "Errore: la foto è nella cartella Links ma il box non la trova, ricollegarla attraverso il pulsante adiacente"
            };
        }
        return {
            azione: "scarica",
            testo: "Errore: la foto non è presente nella cartella, scaricare l'immagine attraverso il pulsante adiacente"
        };
    },

    /// La schermata di primarie e secondarie.
    async EditFotoPrimarieSecondarie(box) {
        var messageDelivered = false;
        var schedaRef = this.schedeRefDati;
        if (schedaRef == null || schedaRef.length < 1) {
            return;
        }
        var codice_gruppo = schedaRef[0].recordInTracciato["Scatto.CodiceGruppo"];
        let me = this;
        //L'opzione di rendering non sta sul record del box ma sulle sue foto primarie/secondarie,
        //che il server consegna dentro membriGruppoFoto del primario.
        var primarioDelGruppo = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
        var membriGruppoFoto = (primarioDelGruppo != null && primarioDelGruppo.recordInTracciato.membriGruppoFoto != null)
            ? primarioDelGruppo.recordInTracciato.membriGruppoFoto
            : [];
        var noRenderDiCodice = function (cod) {
            var membro = membriGruppoFoto.find(m => m.codRef == cod);
            return membro != null && membro.noRender === true;
        };
        //I20-1205: le spunte non applicate sopravvivono al ridisegno della scheda (Cambia foto, foto
        //da impaginare o da scaricare): si leggono prima di svuotarla e si rimettono dopo.
        var spunteInSospeso = me.fotoPsInSospeso(codice_gruppo);
        me.resetFotoPS();
        var listFotoImpaginate = [];
        var listRectangles = [];
        for (var i = 0; i < box.allPageItems.length; i++) {
            var item = box.allPageItems[i];
            if (item.label.startsWith(pluginMiddleware.getCampo("nomeFotoPrimaria") !== null ? pluginMiddleware.getCampo("nomeFotoPrimaria") : "foto") || item.label.startsWith(pluginMiddleware.getCampo("nomeFotoSecondaria") !== null ? pluginMiddleware.getCampo("nomeFotoSecondaria") : "foto")) {
                var statoSelezione = 0;
                if (item.label.startsWith(pluginMiddleware.getCampo("nomeFotoPrimaria") !== null ? pluginMiddleware.getCampo("nomeFotoPrimaria") : "foto")){
                    statoSelezione = 1;
                }
                else if (item.label.startsWith(pluginMiddleware.getCampo("nomeFotoSecondaria") !== null ? pluginMiddleware.getCampo("nomeFotoSecondaria") : "foto")){
                    statoSelezione = 2;
                }

                if (item.graphics.length > 0 && item.graphics.item(0).itemLink != null) {
                    //calcoliamo l'hash dell'immagine
                    var res = await ReperimentoFoto.getLinkHash(item);
                    listFotoImpaginate.push({ rectangle: item, imgName: item.graphics.item(0).itemLink.name, statoSelezione: statoSelezione, hash: res.hash, missing: res.missing, mismatch: res.mismatch });
                }
                listRectangles.push(item);
            }
        }
        //chiediamo al custom se ci sono campiExtra da mostrare in schermata editPrimarieSecondarie
        let campiExtra = pluginMiddleware.getCampo("campiExtraEditPrimarieSecondarie") !== null ? pluginMiddleware.getCampo("campiExtraEditPrimarieSecondarie") : [];
        let fotoPrimaria = listFotoImpaginate.find(f => f.statoSelezione == 1);
        for (var obj = 0; obj < schedaRef.length; obj++) {
            var objItem = schedaRef[obj].recordInTracciato;
            var row = $('<div class="row align-items-center imageRow" style="margin-bottom:10px"></div>'); // Crea una nuova riga
            var iconCol = $('<div class="col-1 d-flex align-items-center"></div>');

            var fotoFound = listFotoImpaginate.find(f => f.imgName == objItem["Foto.Nome"]);
            //se la foto è presente (stesso nome) ma diversa da quella attesa
            var fotoInMismatch = fotoFound != null && fotoFound.mismatch ? true : false;
            var fotoNellaCartellaIsMissing = fotoFound != null && fotoFound.missing ? true : false;
            var nomeFoto = fotoFound != null ? fotoFound.imgName : "";

            //var imgSrc = objItem["Foto.Nome"] != "" ? 'images/immaginePresente.png' : 'images/immagineNonPresente.png';
            var imgSrc = objItem["Foto.Nome"] != "" ? olimpoIp + "getThumbNailOnDemand?width=50&guidId=" + objItem["Foto.guidid"] : 'images/immagineNonPresente.png';

            var color = "";
            if (objItem.StatoSelezione != 3) {
                color = objItem.StatoSelezione == 1 ? "blue" : "orange";
            }
            var img = $('<img>', { src: imgSrc, style: "width:50px;" + (color != "" ? "background-color:" + color + ";" : ""), 'data-codice': objItem['Referenza.Codice'] });
            // img.on('click', function () {
            //     var codice = $(this).attr('data-codice');
            //     me.updateImmagine(codice); 
            // });

            var checkboxCol = $('<div class="col-3"></div>'); // Crea la colonna per i checkbox
            var checkBoxCol_r1 = $('<div class="row" style="margin-bottom:10px;"></div>'); // Crea la riga 1 per i checkbox
            var checkBoxCol_r2 = $('<div class="row"></div>'); // Crea la riga 2 per i checkbox
            var checkBoxCol_r2_c = $('<div class="col"></div>'); // Crea la riga 2 per i checkbox
            checkboxCol.append(checkBoxCol_r1);
            checkBoxCol_r2.append(checkBoxCol_r2_c);
            checkboxCol.append(checkBoxCol_r2);

            var textCol = $('<div class="col-8" ></div>'); // Crea la colonna per il testo

            if (objItem["Scatto.CodiceGruppo"].split(",").length > 1) {
                var checkbox1 = $('<input class="primary-check" codice="' + objItem["Referenza.Codice"] + '" type="checkbox"' + (objItem["StatoSelezione"] == 1 ? ' checked ' : ' ') + 'style="vertical-align: middle;">'); // Crea il primo checkbox
                var label1 = $('<label for="checkbox1">P:</label>'); // Crea l'etichetta per il primo checkbox
                var checkbox2 = $('<input class="secondary-check" codice="' + objItem["Referenza.Codice"] + '" type="checkbox" ' + (objItem["StatoSelezione"] == 2 ? ' checked ' : ' ') + ' style="vertical-align: middle;">'); // Crea il secondo checkbox
                var label2 = $('<label for="checkbox2">S:</label>'); // Crea l'etichetta per il secondo checkbox
                //I20-968: l'opzione di rendering non si imposta piu' da qui, ma dal modal noRender.
                var text = $('<span>(' + objItem['Referenza.Codice'] + ') ' + objItem["Descrizioni.Descrizione1"] + '</span>'); // Crea il testo

                // Imposta lo stile
                label1.css({ "font-size": "12px", "color": "lightblue" });
                checkbox1.css("background-color", "blue");
                label2.css({ "font-size": "12px", "color": "yellow", "margin-left": "5px" });
                checkbox2.css("background-color", "yellow");

                text.css({ "font-size": "12px", "color": "white" });

                //checkboxCol.append(label1, checkbox1, label2, checkbox2); // Aggiunge i checkbox alla colonna dei checkbox
                checkBoxCol_r2_c.append(label1, checkbox1, label2, checkbox2, text); // Aggiunge i checkbox alla colonna dei checkbox

                //textCol.append(text); // Aggiunge il testo alla colonna del testo
            }
            else {
                var text = $('<span>(' + objItem['Referenza.Codice'] + ') ' + objItem["Descrizioni.Descrizione1"] + '</span>'); // Crea il testo
                text.css({ "font-size": "12px", "color": "white" });
                //textCol.append(text); // Aggiunge il testo alla colonna del testo
                checkBoxCol_r2_c.append(text)
            }

            //se objItem["Foto.IsMeta"] è true allora mettiamo una piccola icona di metatag con scritto From_Meta
            if (objItem["Foto.IsMeta"]) {
                //TASK-6fb580d3: l'etichetta ha la sua X per togliere il meta, la stessa di Cambia foto.
                //Il codice si legge adesso: objItem e' una var del ciclo, e al clic valeva l'ultima
                //referenza, cosi' si toglieva il meta di un'altra foto del gruppo.
                const codiceDelMeta = objItem["Referenza.Codice"];
                //Un contenitore a blocco, come il div di prima: l'etichetta sta sopra la foto, non accanto.
                const postoEtichetta = $('<div style="display:flex; margin-bottom:2px;"></div>');
                postoEtichetta.append(me.etichettaFromMeta(false, function () {
                    me.chiediDiTogliereIlMeta(codiceDelMeta);
                }));
                iconCol.append(postoEtichetta);
            }
            var btnAttachFoto = $('<button id="btnAttachFoto" data-codice="' + objItem["Referenza.Codice"] + '">Cambia foto</button>'); // Crea il secondo checkbox
            checkBoxCol_r1.append(btnAttachFoto);

            btnAttachFoto.on('click', function () {
                var codice = $(this).attr('data-codice');
                //var validaSoloPerLavorazione = $(this).siblings('.mod-check').is(':checked');
                //me.updateImmagine(codice, 1, validaSoloPerLavorazione);
                me.openModalCambiaFoto(codice)
            });

            row.append(iconCol, checkboxCol, textCol); // Aggiunge le colonne alla riga
            $("#cambiaPS").append(row); // Aggiunge la riga a #cambiaPS

            var rowNomeFoto = $('<div class="row align-items-center" style="margin-bottom:10px"></div>'); // Crea una nuova riga
            var fotoName = objItem["Foto.Nome"] != null ? objItem["Foto.Nome"] : "";
            var textNomeFoto = $('<span>Nome foto: ' + (fotoName !== "" ? fotoName : "nessuna foto") + '</span>');
            textNomeFoto.css({ "font-size": "12px", "color": "white" });

            // icona copia
            var copyIcon = $('<img src="images/copyToClipBoard.png" data-msg="' + fotoName + '" style="width:16px; margin-left:8px; cursor:pointer;" title="Copia nome">');

            copyIcon.on('click', function () {
                let textToCopy = $(this).attr("data-msg");
                navigator.clipboard.writeText(textToCopy).then(() => {
                    $(this).attr("src", "images/check.png");
                    setTimeout(() => {
                        $(this).attr("src", "images/copyToClipBoard.png");
                    }, 1000);
                });
            });

            rowNomeFoto.append(textNomeFoto, copyIcon); // Aggiunge il testo e l'icona alla riga
            textNomeFoto.css({ "font-size": "12px", "color": "white" });
            rowNomeFoto.append(textNomeFoto); // Aggiunge il testo alla riga
            $("#cambiaPS").append(rowNomeFoto); // Aggiunge la riga a #cambiaPS

            //se campiExtra è diverso da null e da [] allora creiamo una nuova riga per ogni campo extra
            //campi extra è un array di oggetti con chiave label e key, label è il testo da mostrare e key è la chiave da cui prendere il valore in objItem
            if (campiExtra != null && campiExtra.length > 0) {
                campiExtra.forEach(campo => {
                    var rowCampoExtra = $('<div class="row align-items-center" style="margin-bottom:10px"></div>'); // Crea una nuova riga
                    var valueCampo = objItem[campo.keyInRecordInTracciato] != null ? objItem[campo.keyInRecordInTracciato] : "";
                    var textCampoExtra = $('<span>' + campo.label + ': ' + (valueCampo !== "" ? valueCampo : "nessun dato") + '</span>');
                    textCampoExtra.css({ "font-size": "12px", "color": "white" });
                    rowCampoExtra.append(textCampoExtra); // Aggiunge il testo alla riga
                    $("#cambiaPS").append(rowCampoExtra); // Aggiunge la riga a #cambiaPS
                });
            }

            var hashMatch = (fotoFound != null && fotoFound.hash != null ? fotoFound.hash.toUpperCase() : null) == (objItem["Foto.Hash"] != null ? objItem["Foto.Hash"].toUpperCase() : null);

            //creiamo una nuova row
            if ((fotoFound == null || fotoInMismatch || fotoNellaCartellaIsMissing || !hashMatch) && objItem.StatoSelezione != 3 && objItem["Foto.Nome"] != "") {
                var rowSyncErrorFoto = $('<div class="row align-items-center" style="margin-bottom:10px"></div>');

                var imgSync = null;
                var errorText = null;
                //I20-1304: la foto che l'operatore ha messo nel box al posto di quella del dato, da
                //poter portare su Istanta invece di reimpaginare o riscaricare.
                var nomeFotoDelBoxDaPortare = null;
                //controlliamo se la foto è presente nella cartella di lavorazione
                //TASK-6fb580d3: codice, fotoNomeDato e fotoRectangle sono let. Con var erano condivise
                //da tutte le righe del ciclo, e i pulsanti di download e di ricollegamento, letti al
                //clic, agivano sempre sull'ultima referenza del gruppo (6101647 scaricava 6102211).
                if (fotoFound == null) {
                    let codice = objItem["Referenza.Codice"];
                    let fotoNomeDato = objItem["Foto.Nome"];
                    nomeFotoDelBoxDaPortare = me.fotoDelBoxAlPostoDelDato(listFotoImpaginate, codice, fotoNomeDato);
                    try {

                        //la foto non è impaginata
                        var fileBuffer = fs.readFileSync(/*pathLavorazione +*/ percorsoLinks + fotoNomeDato);
                        imgSync = $('<img>', { src: "images/impaginazione.png", style: "width:30px; cursor:pointer;", 'data-codice': objItem["Foto.guidid"] });
                        errorText = $('<span>Errore: la foto non risulta impaginata, impaginare attraverso il pulsante adiacente</span>');
                        errorText.css({ "font-size": "14px", "color": "yellow" });

                        imgSync.on('click', function () {
                            box = me.impaginaFotoDallaRiga(fotoNomeDato, box, null, codice, fotoPrimaria);
                            me.EditFotoPrimarieSecondarie(box);
                        });

                    }
                    catch {
                        imgSync = $('<img>', { src: "images/download.png", style: "width:30px; cursor:pointer;", 'data-codice': objItem["Foto.guidid"] });
                        errorText = $('<span>Errore: la foto non è stata trovata nei Links, scaricare l\'immagine attraverso il pulsante adiacente</span>');
                        errorText.css({ "font-size": "14px", "color": "yellow" });
                        imgSync.on('click', function () {
                            me.scaricaEImpaginaDallaRiga(fotoNomeDato, box, null, codice, fotoPrimaria);
                        });
                    }
                }
                else{
    
                    if (fotoNellaCartellaIsMissing) {
                        let codice = objItem["Referenza.Codice"];
                        let fotoNomeDato = objItem["Foto.Nome"];
                        let fotoRectangle = fotoFound.rectangle;
                        //I20-1230: con il file gia' nei Links il box va solo ricollegato, scaricarlo non basta.
                        var rigaRotto = me.rigaFotoCollegamentoRotto(fotoNomeDato);
                        imgSync = $('<img>', { src: rigaRotto.azione == "ricollega" ? "images/impaginazione.png" : "images/download.png", style: "width:30px; cursor:pointer;", 'data-codice': objItem["Foto.guidid"] });
                        errorText = $('<span></span>').text(rigaRotto.testo);
                        errorText.css({ "font-size": "14px", "color": "yellow" });
                        if (rigaRotto.azione == "ricollega") {
                            imgSync.on('click', function () {
                                box = me.impaginaFotoDallaRiga(fotoNomeDato, box, fotoRectangle, codice, fotoPrimaria);
                                me.EditFotoPrimarieSecondarie(box);
                            });
                        }
                        else {
                            imgSync.on('click', function () {
                                me.scaricaEImpaginaDallaRiga(fotoNomeDato, box, fotoRectangle, codice, fotoPrimaria);
                            });
                        }
                    }
                    else if (fotoInMismatch || !hashMatch) {
                        let codice = objItem["Referenza.Codice"];
                        let fotoNomeDato = objItem["Foto.Nome"];
                        let fotoRectangle = fotoFound.rectangle;
                        try {
                            //confrontiamo gli hash
                            if(hashMatch){
                                //la foto impaginata è sbagliata, in cartella c'è quella giusta
                                imgSync = $('<img>', { src: "images/impaginazione.png", style: "width:30px; cursor:pointer;", 'data-codice': objItem["Foto.guidid"] });
                                errorText = $('<span>Errore: la foto impaginata è da ricollegare, aggiornare l\'immagine</span>');
                                errorText.css({ "font-size": "14px", "color": "yellow" });
    
                                imgSync.on('click', function () {
                                    box = me.impaginaFotoDallaRiga(fotoNomeDato, box, fotoRectangle, codice, fotoPrimaria);
                                    me.EditFotoPrimarieSecondarie(box);
                                });
                            }
                            else{
                                imgSync = $('<img>', { src: "images/download.png", style: "width:30px; cursor:pointer;", 'data-codice': objItem["Foto.guidid"] });
                                //I20-1225: la dicitura chiesta dall'operatore.
                                errorText = $('<span>Mancata corrispondenza fra foto in Links e server. Riscaricare e sostituire da archivio.</span>');
                                nomeFotoDelBoxDaPortare = fotoFound.imgName;
                                errorText.css({ "font-size": "14px", "color": "yellow" });
                                imgSync.on('click', function () {
                                    me.scaricaEImpaginaDallaRiga(fotoNomeDato, box, fotoRectangle, codice, fotoPrimaria);
                                });
                            }
                        }
                        catch {
                            console.error("Foto in mismatch ma non trovata nei links");
                            messaggioUtente("Code SRF-33 La foto associata a questo elemento è diversa da quella presente nei links, ma non è stata trovata nella cartella dei links, contattare l'assistenza", "error");
                        }
                    }
                    
                }


                var iconSyncCol = $('<div class="col-1 d-flex align-items-center"></div>');
                if (imgSync != null) {
                    iconSyncCol.append(imgSync);
                    rowSyncErrorFoto.append(iconSyncCol);
                }
                var textSyncErrorCol = $('<div class="col-11"></div>');
                //facciamo la colonna con scritto l'errore
                if (errorText != null) {
                    textSyncErrorCol.append(errorText);
                    if (nomeFotoDelBoxDaPortare != null) {
                        textSyncErrorCol.append($('<div></div>').append(me.pulsanteFotoDelBoxSuIstanta(nomeFotoDelBoxDaPortare)));
                    }
                    rowSyncErrorFoto.append(textSyncErrorCol);
                }

                if (rowSyncErrorFoto.children().length > 0) {
                    $("#cambiaPS").append(rowSyncErrorFoto);
                }
            }

            iconCol.append(img);

            if (obj < schedaRef.length - 1) {
                $("#cambiaPS").append('<hr>');
            }
        }

        //I20-1205: gli stati salvati, per accorgersi delle spunte non applicate quando si lascia la scheda.
        var statiSalvati = {};
        schedaRef.forEach(f => {
            statiSalvati[String(f.recordInTracciato["Referenza.Codice"])] = me.statoFotoPsDelRecord(f.recordInTracciato);
        });
        me.fotoPsMostrate = { codiceGruppo: codice_gruppo, salvati: statiSalvati };

        if (objItem["Scatto.CodiceGruppo"].split(",").length > 1) {
            if (spunteInSospeso != null) {
                me.impostaCaselleFotoPs(spunteInSospeso);
            }

            //I20-1202: a ogni clic le caselle P e S di tutto il gruppo si riallineano alla regola
            //(una foto non e' P e S insieme, una sola P: la vecchia diventa S).
            $("#cambiaPS").find("input.primary-check, input.secondary-check").on('change', function () {
                var cliccata = this;
                var caselle = $("#cambiaPS").find("input.primary-check, input.secondary-check");
                //Gli stati di prima del clic: la casella cliccata ha gia' la spunta nuova, si conta la vecchia.
                var stati = {};
                caselle.each(function () {
                    var cod = String($(this).attr('codice'));
                    var spuntataPrima = this === cliccata ? !$(this).prop('checked') : $(this).prop('checked');
                    if (stati[cod] == null) {
                        stati[cod] = 3;
                    }
                    if (spuntataPrima) {
                        stati[cod] = $(this).hasClass('primary-check') ? 1 : (stati[cod] === 1 ? 1 : 2);
                    }
                });
                var nuovi = me.selezionePsDopoClic(stati, $(cliccata).attr('codice'),
                    $(cliccata).hasClass('primary-check') ? "P" : "S", $(cliccata).prop('checked'));
                caselle.each(function () {
                    var stato = nuovi[String($(this).attr('codice'))];
                    $(this).prop('checked', $(this).hasClass('primary-check') ? stato === 1 : stato === 2);
                });
            });

            var confermaButton = $('<sp-action-button id="confermaButton" style="color:lightgreen; margin-right:10px;">Applica</sp-action-button>');
            confermaButton.on('click', function () {
                //Solo i checkbox di selezione: quello di rendering non concorre a primaria/secondaria
                var checkboxes = $("#cambiaPS").find("input.primary-check:checked, input.secondary-check:checked");
                var checkboxesArray = Array.from(checkboxes);
                var listaSingoli = checkboxesArray.map(function (checkbox) {
                    var statoSelezione = $(checkbox).hasClass('primary-check') ? 1 : 2;
                    var cod = $(checkbox).attr('codice');
                    var row = $(checkbox).closest('.imageRow');
                    var imgSrc = row.find('img').attr('src');
                    var hasFoto = imgSrc && imgSrc.trim() !== "" ? true : false;
                    return {
                        Codice: cod,
                        StatoSelezione: statoSelezione,
                        HasFoto: hasFoto
                    };
                });

                //ora aggiungiamo alla lista tutti i checkbox non selezionati e mettiamo lo stato selezione a 3
                var checkboxesNotSelected = $("#cambiaPS").find("input.primary-check:not(:checked), input.secondary-check:not(:checked)");
                var checkboxesNotSelectedArray = Array.from(checkboxesNotSelected);
                var listaSingoliNotSelected = checkboxesNotSelectedArray.map(function (checkbox) {
                    var cod = $(checkbox).attr('codice');
                    var row = $(checkbox).closest('.row');
                    var imgSrc = row.find('img').attr('src');
                    var hasFoto = imgSrc && imgSrc.trim() !== "" ? true : false;
                    return {
                        Codice: cod,
                        StatoSelezione: 3,
                        HasFoto: hasFoto
                    };
                });

                //scorriamo la listaSingoliNotSelected e cerchiamo se c'è un altro elemento con lo stesso codice in listaSingoliNotSelected, se non c'è lo rimuoviamo
                for (var i = listaSingoliNotSelected.length - 1; i >= 0; i--) {
                    if (listaSingoli.filter(f => f.Codice == listaSingoliNotSelected[i].Codice).length == 1) { //vuol dire che è un primario o un secondario
                        //rimuoviamo l'elemento
                        listaSingoliNotSelected.splice(i, 1);
                    }
                }

                //adesso avremo una lista di elementi duplicati, quindi dobbiamo rimuovere il duplicato
                listaSingoliNotSelected = listaSingoliNotSelected.filter((v, i, a) => a.findIndex(t => (t.Codice === v.Codice)) === i);

                listaSingoli = listaSingoli.concat(listaSingoliNotSelected);

                // Controllo per codici duplicati
                var hasDuplicates = listaSingoli.some(function (item, index, array) {
                    return array.filter(function (x) { return x.Codice == item.Codice; }).length > 1;
                });
                if (hasDuplicates) {
                    messaggioUtente("Code SRF-34 Edit P/S: Un codice è stato impostato sia come primario che secondario, correggere prima di procedere", "error");
                    return;
                }

                // Controllo per almeno un primario
                var hasPrimary = listaSingoli.some(function (item) {
                    return item.StatoSelezione == 1;
                });
                if (!hasPrimary) {
                    //I20-1202: una finestra da chiudere, non solo la riga dei messaggi. Modali.popup non
                    //ritorna mai: non si aspetta.
                    messaggioUtente("Code SRF-35 Edit P/S: Nessun primario selezionato, impossibile procedere", "error");
                    Modali.popup("Foto primaria mancante", "Imposta una foto P prima di applicare: il gruppo deve avere una foto primaria. (Code SRF-35)");
                    return;
                }

                // Controllo per più di un primario
                var primaryCount = listaSingoli.filter(function (item) {
                    return item.StatoSelezione == 1;
                }).length;
                if (primaryCount > 1) {
                    messaggioUtente("Code SRF-36 Edit P/S: C'è più di un primario selezionato, correggere prima di procedere", "error");
                    return;
                }

                // Controllo per foto mancante
                var missingFoto = listaSingoli.find(function (item) {
                    return (item.HasFoto == false && item.StatoSelezione != 3);
                });
                if (missingFoto) {
                    messaggioUtente("Code SRF-37 Edit P/S: Nessuna foto per l'elemento " + missingFoto.Codice, "error");
                    return;
                }

                //Vanno letti adesso, sul dato ancora vecchio: fra poco sara' quello nuovo.
                var codiceBoxPrecedente = me.codiceBoxDellaScheda(schedaRef);
                var avvisoCambioPrimario = me.avvisoCambioPrimario(schedaRef, listaSingoli);

                //creiamo un oggetto da mandare al server, composto da una lista di elementi con codice e stato selezione
                //scorriamo la listaRef e confrontiamo lo stato selezione con quello dell'elemento con lo stesso codice in listaSingoli, se non corrisponde creiamo un nuovo elemento da mettere in lista da mandare al server

                var objToSend = {
                    idLavorazione: idKitLavorazione,
                    CodiceGruppo: codice_gruppo,
                    ps: []
                };



                for (var i = 0; i < schedaRef.length; i++) {
                    var objItem = schedaRef[i].recordInTracciato;
                    var cod = objItem["Referenza.Codice"];
                    var item = listaSingoli.find(function (element) {
                        return element.Codice == cod;
                    });
                    if (item == null) {
                        messaggioUtente("Edit P/S: Errore durante il salvataggio delle modifiche: Elemento non trovato", "error");
                        return;
                    }

                    //if (item.StatoSelezione != objItem.StatoSelezione) {
                        //I20-977: il noRender non viaggia piu' di qui. Vive nella sua struttura,
                        //e mandarlo dentro ps lo riscriverebbe nel posto da cui la migrazione dei
                        //meta storici lo ripesca, resuscitando una foto appena riattivata.
                        objToSend.ps.push({
                            codRef: cod,
                            stato: item.StatoSelezione
                        });
                    //}
                }

                //facciamo il formData dell'objectToSend
                var formData = new FormData();
                var idRec = 0;
                //TASK-22d7fad2: di un box derivato si salvano le sue primarie e secondarie.
                var idLavRec = 0;
                try {
                    var dna = Utility.getDnaOfBox(box);
                    if (dna != null && dna.idRec != null && dna.idRec !== "" && !isNaN(parseInt(dna.idRec))) {
                        idRec = parseInt(dna.idRec);
                    }
                    idLavRec = DnaBox.idLavRecDi(dna);
                }
                catch (e) {
                    console.warn("Impossibile recuperare idRec dal box durante Edit P/S", e);
                }
                formData.append("idLavorazione", idKitLavorazione);
                formData.append("CodiceGruppo", codice_gruppo);
                formData.append("idRec", idRec);
                formData.append("idLavRec", idLavRec);
                formData.append("ps", JSON.stringify(objToSend.ps));

                const xhr = new XMLHttpRequestClient();
                xhr.onload = async (objResult2, parsed) => {
                    //I20-1132: tutto il salvataggio con il ciclo di controllo della selezione sospeso.
                    //Sostituendo le foto, updateFoto rigruppa il box: il gruppo di prima sparisce e il ciclo
                    //vedeva "nessuna ref selezionata", invalidava la scheda e il riscaricamento (SRF-47) non
                    //partiva: niente confronto, niente proposta di reimpaginazione.
                    indesignEvents.setBusy(true);
                    try {
                        if (!parsed) {
                            try {
                                objResult2 = JSON.parse(objResult2);
                            }
                            catch (e) {
                                messaggioUtente("Code SRF-38 Edit P/S: Errore generico durante il salvataggio delle modifiche: " + e, "error");
                                return;
                            }
                        }
                        console.log("Risposta");
                        if (!objResult2.esito) {
                            //I20-1069: error e' il messaggio breve; la traccia completa del server sta in dettaglio.
                            if (objResult2.dettaglio) {
                                console.error("Dettaglio dell'errore del server:", objResult2.dettaglio);
                            }
                            messaggioUtente("Code SRF-39 Edit P/S: Errore durante il salvataggio delle modifiche: " + objResult2.error, "error");
                            return;
                        }
                        //I20-1069: la conferma solo con le primarie e secondarie registrate. Prima stava in
                        //onreadystatechange e compariva per ogni risposta 200, anche con il salvataggio fallito.
                        messaggioUtente("Edit P/S: Richiesta completata con successo", "success", false, 5);
                        //I20-1205: le spunte appena registrate sono quelle salvate, anche se il box
                        //viene rifatto e la scheda non si ridisegna da qui.
                        me.fotoPsMostrate = { codiceGruppo: codice_gruppo, salvati: me.statiFotoPsDelleCaselle() };

                        try {
                            //aggiorniamo il dato in schedaRef
                            var primaria = null;
                            var secondarie = [];
                            for (var i = 0; i < schedaRef.length; i++) {
                                var objItem = schedaRef[i].recordInTracciato;
                                var cod = objItem["Referenza.Codice"];
                                var item = listaSingoli.find(function (element) {
                                    return element.Codice == cod;
                                });

                                if (item != null && objToSend.ps.find(f => f.codRef == cod) != null) {
                                    //cerchiamo in listfotoimpaginate l'elemento con l'immagine uguale a objItem["Foto.Nome"]
                                    objItem.StatoSelezione = item.StatoSelezione;
                                    //La scelta sul rendering si legge dove vive davvero, non dal
                                    //payload P/S, che non la porta piu'.
                                    var noRenderSalvato = noRenderDiCodice(cod);
                                    //teniamo allineato il dato locale: la schermata viene ridisegnata da qui
                                    var membroLocale = membriGruppoFoto.find(m => m.codRef == cod);
                                    if (membroLocale != null) {
                                        membroLocale.noRender = noRenderSalvato;
                                    }
                                    var fotoFound = listFotoImpaginate.find(f => f.imgName == objItem["Foto.Nome"])
                                    let imgRectangle = fotoFound != null ? fotoFound.rectangle : null;
                                    //I20-1230: una foto che non e' nei Links si scarica e si impagina da sola.
                                    let result = await me.impaginaFotoPs(objItem, box, imgRectangle, noRenderSalvato);
                                    box = result.box;
                                    imgRectangle = result.fotoRectangle;
                                    if(objItem.StatoSelezione == 1){
                                        primaria = imgRectangle;
                                    }
                                    else if(objItem.StatoSelezione == 2){
                                        secondarie.push(imgRectangle);
                                    }
                                }
                            }

                            if(secondarie.length > 0){
                                //guardiamo qual'è la secondaria che appare prima in gerarchia del box
                                var firstSecondaria = null;
                                for (var i = 0; i < box.allPageItems.length; i++) {
                                    var item = box.allPageItems[i];
                                    //se l'item ha lo stesso id di uno degli imgRectangle delle secondarie allora è la firstSecondaria
                                    if (secondarie.find(s => s != null && s.id == item.id) != null) {
                                        firstSecondaria = item;
                                        break;
                                    }
                                }
    
                                primaria.bringToFront(firstSecondaria);
                            }

                        }
                        catch (ex) {
                            console.error(ex);
                        }

                        //I20-1132: la scheda e la selezione seguono il box ricostruito dalle foto.
                        me.seguiBoxRicostruito(box);

                        //La scheda sul server puo' essere cambiata insieme alle primarie e secondarie:
                        //la si riscarica sempre, ed e' dal dato fresco che si capisce se il box in
                        //pagina e' ancora allineato. Prima si riscaricava solo su richiesta di agenzia.
                        showLoading("Aggiornamento della scheda in corso...");
                        var schedaRicaricata = await me.ricaricaDatiScheda(codice_gruppo, idRec, idLavRec);
                        hideLoading();

                        if (avvisoCambioPrimario !== "") {
                            messaggioUtente(avvisoCambioPrimario, "warning", false, 15);
                        }

                        if (schedaRicaricata) {
                            var esitoAllineamento = await me.allineaBoxDopoSalvataggioPS(box, codiceBoxPrecedente);
                            if (esitoAllineamento !== me.ESITI_ALLINEAMENTO_BOX.nessuno) {
                                //Il box e' stato rifatto: il fix foto e il refresh della lista
                                //lavorerebbero su un box che non c'e' piu'.
                                return;
                            }
                        }

                        //IST-631: la PSD-01 della foto di prima non vale piu', e la foto nuova puo' averne una.
                        box = me.aggiornaSegnalazioniFotoDelBox(box);

                        //Il fix foto viene dopo: una reimpaginazione rifa' il box e butterebbe via
                        //il fix appena applicato, oltre a chiedere due conferme per un lavoro solo.
                        //I20-1205: con piu' foto di quante il fix ne sa disporre, invece della domanda
                        //la finestra che dice di sistemarle a mano.
                        await me.proponiFixFoto(box, "Modifiche salvate. Applicare il Fix Foto automatico?");
                        //L4: il fix puo' aver riscritto il bollino, che rigruppa il box: si va avanti con
                        //quello che la scheda segue.
                        if (me.refSelected != null && me.refSelected.item != null && me.refSelected.item.isValid) {
                            box = me.refSelected.item;
                        }

                        //L3: le primarie e secondarie sono cambiate sul server: il Report Integrita'
                        //ricontrolla la riga del box con il dato nuovo, come dopo il Salva della scheda.
                        await me.avvisaReportDelBoxDellaScheda(box);


                        //Questa funzione fa un refresh della schermata lista PRIMARIE/SECONDARIE
                        await me.EditFotoPrimarieSecondarie(box);  //serve, non è un loop
                    }
                    finally {
                        indesignEvents.setBusy(false);
                    }
                };

                xhr.onreadystatechange = function () {
                };

                //I20-1069: prima non diceva niente, e restava "Richiesta inviata".
                xhr.onerror = function (motivo) {
                    messaggioUtente("Code SRF-124 Edit P/S: richiesta non riuscita: " + XMLHttpRequestClient.testoErrore(motivo), "error");
                };

                xhr.send("Menabo/modificaPrimarieSecondarie" + "/" + 0, formData, "PUT");
                messaggioUtente("Edit P/S: Richiesta inviata", "success", true, 0, true);

            });
            $("#pulsantiExtra").append(confermaButton);
            if ($("#Tab6").css("display") == "none") {
                confermaButton.css("display", "none");
            }
        }
    },

    /// I20-1072: la decisione per questa lavorazione presa su una foto extra, o null. tipoFoto e' il
    /// tipo della foto (3 = logo): nel meta il tipo di elemento e' Logo per 3, FotoExtra per il resto.
    decisioneExtraDellaFoto(decisioni, sigla, tipoFoto) {
        if (!Array.isArray(decisioni) || sigla == null || String(sigla) === "") {
            return null;
        }
        var tipoElemento = tipoFoto == 3 ? NoRenderElementi.TIPO.logo : NoRenderElementi.TIPO.fotoExtra;
        return decisioni.find(v => v != null && String(v.sigla) === String(sigla) && v.tipo == tipoElemento) || null;
    },

    /// I20-1082: il pezzo che dice "solo volantino" accanto a una decisione, o "". 1 e'
    /// AmbitoDecisioneLavorazione.SoloVolantino (schedaRef.AMBITO_DECISIONE).
    testoAmbitoDecisione(voce) {
        return voce != null && voce.ambito === 1 ? " (solo volantino)" : "";
    },

    /// I20-1072: l'etichetta corta della decisione, accanto al nome della foto.
    etichettaDecisioneExtra(voce) {
        if (voce == null) {
            return "";
        }
        //I20-1082: e, se vale solo per il volantino, lo dice.
        var ambito = this.testoAmbitoDecisione(voce);
        if (voce.azione === 1) {
            return "immagine del box per questa lavorazione" + ambito;
        }
        if (voce.azione === 2) {
            return "solo per questa lavorazione" + ambito;
        }
        if (voce.azione === 3) {
            return "esclusa per questa lavorazione" + ambito;
        }
        return "decisa per questa lavorazione" + ambito;
    },

    /// I20-1072: l'etichetta della decisione come elemento della riga.
    segnoDecisioneExtra(voce) {
        var segno = $('<span class="decisioneExtraLavorazione"></span>').text(this.etichettaDecisioneExtra(voce));
        segno.css({ "font-size": "11px", "color": "#8be28b", "font-style": "italic", "margin-left": "8px" });
        return segno;
    },

    /// I20-1072: il Togli di una riga della scheda foto extra: toglie la decisione (la scheda si
    /// riscarica, come dalla finestra delle differenze), ridisegna il pannello e aggiorna
    /// segnalazioni e segnalino.
    pulsanteTogliDecisioneExtra(voce, box) {
        var me = this;
        var togli = $('<button class="togliDecisioneExtra" style="color:lightgreen">Togli</button>');
        Tooltip.impostaTooltip(togli[0], "Toglie la decisione presa per questa lavorazione: la foto torna come la vuole il dato");
        togli.on('click', async function () {
            togli.prop("disabled", true);
            try {
                await me.togliExtraLavorazione(voce, async function () {
                    me.FotoExtraPanel(box);
                    me.memorizzaSegnalazioni(await me.differenzeDatiNelBox(box, me.schedeRefDati));
                    me.aggiornaPulsanteSegnalazioni();
                });
            }
            finally {
                togli.prop("disabled", false);
            }
        });
        return togli;
    },

    /* ---------- I20-1082: le decisioni per la lavorazione dalla scheda foto extra ---------- */

    /// Il tipo di elemento del meta per un tipo di foto: 3 e' un logo, il resto una foto extra.
    tipoElementoDellaFoto(tipoFoto) {
        return parseInt(tipoFoto) == 3 ? NoRenderElementi.TIPO.logo : NoRenderElementi.TIPO.fotoExtra;
    },

    /// La richiesta per escludere una foto extra solo per questa lavorazione: la stessa decisione di
    /// "escludiLavorazione" della finestra delle differenze. Null senza una chiave.
    richiestaEscludiSoloQui(elemento, tipoFoto) {
        var chiave = this.chiaveExtra(elemento);
        if (chiave === "") {
            return null;
        }
        return {
            rimuovi: false,
            voce: { tipo: this.tipoElementoDellaFoto(tipoFoto), sigla: chiave, azione: this.AZIONE_EXTRA.escludi, nome: null, nomeServer: elemento.nome || null, tipoFoto: parseInt(tipoFoto) || 0 }
        };
    },

    /// La richiesta per tenere un file solo per questa lavorazione (Link o Carica): la stessa
    /// decisione di "tieniLavorazione". La chiave e' il nome del file, come nella label del box.
    /// guidId e' il file caricato su Olimpo (Carica), che la sync loghi porta agli altri operatori;
    /// un logo dell'archivio (Link) non ne ha bisogno, arriva con l'archivio.
    richiestaAggiungiSoloQui(nomeFile, tipoFoto, guidId = null) {
        if (nomeFile == null || String(nomeFile) === "") {
            return null;
        }
        return {
            rimuovi: false,
            voce: { tipo: this.tipoElementoDellaFoto(tipoFoto), sigla: String(nomeFile), azione: this.AZIONE_EXTRA.aggiungi, nome: String(nomeFile), nomeServer: null, tipoFoto: parseInt(tipoFoto) || 0, guidId: guidId || null }
        };
    },

    /// Carica su Olimpo il file aggiunto solo per questa lavorazione, perche' la sync loghi lo porti
    /// anche agli altri operatori. Restituisce il suo GUID; null se non e' riuscito, e allora la
    /// decisione non si registra: gli altri riceverebbero una decisione senza il file.
    async caricaFileSoloPerLavorazione(fd) {
        const formData = new FormData();
        formData.append("nomeFile", fd.nomeFile);
        formData.append("file", fd.file);
        try {
            const esito = await this.richiestaFotoExtra("SyncFoto/CaricaExtraSoloLavorazione", formData, "POST", true, true);
            return esito.guidId || null;
        }
        catch (e) {
            messaggioUtente("Code SRF-166 " + fd.nomeFile + " non caricato su Istanta, la decisione non è stata registrata: " + e.message, "error", false, 8);
            return null;
        }
    },

    AMBITO_AZIONE_EXTRA: { tutte: "tutte", lavorazione: "lavorazione" },

    /// TASK-22d7fad2: cosa si dice in cima alle foto extra di un box derivato.
    TESTO_FOTO_EXTRA_DERIVATO: "Box derivato: le foto extra si aggiungono e si escludono solo per questa lavorazione. Quelle dell'articolo non si eliminano da qui.",

    /// Link e Aggiungi chiedono prima per chi valgono: per tutte le lavorazioni (l'anagrafica
    /// dell'articolo, come sempre) o solo per questa. Null se l'operatore annulla.
    /// TASK-22d7fad2: da un derivato la domanda resta, con la sola scelta "Solo per questa
    /// lavorazione": cosi' si vede su cosa si sta agendo, e l'articolo dell'originale non cambia.
    async sceltaAmbitoAzioneExtra() {
        if (this.idLavRecDelBoxAperto() > 0) {
            var soloQui = await Modali.confirmCustom("Per quali lavorazioni vale?",
                "Solo per questa lavorazione", this.AMBITO_AZIONE_EXTRA.lavorazione);
            return soloQui != null && soloQui.result ? soloQui.hiddenVal : null;
        }
        var risposta = await Modali.confirmCustom("Per quali lavorazioni vale?",
            "Per tutte le lavorazioni", this.AMBITO_AZIONE_EXTRA.tutte,
            "Solo per questa lavorazione", this.AMBITO_AZIONE_EXTRA.lavorazione);
        return risposta != null && risposta.result ? risposta.hiddenVal : null;
    },

    /// Registra una decisione presa dalla scheda foto extra: il server la mette nel meta della
    /// lavorazione; solo dopo si cambia il box (sulBox), si riflette nei record in memoria, si
    /// ridisegna il pannello e si rifanno segnalazioni e segnalino. Torna true se e' andata.
    async registraDecisioneExtraDallaScheda(richiesta, box, sulBox = null) {
        if (richiesta == null) {
            messaggioUtente("Code SRF-112 Foto extra senza una chiave: la decisione per questa lavorazione non si puo' registrare", "error", false, 5);
            return false;
        }
        //I20-1082: per Coop, prima per chi vale: solo il volantino o anche i POP.
        var ambito = await this.chiediAmbitoDecisione();
        if (ambito == null) {
            return false;
        }
        richiesta.voce.ambito = ambito;
        var registrata = await this.salvaExtraLavorazione(richiesta);
        if (!registrata) {
            return false;
        }
        if (typeof sulBox === "function") {
            var boxNuovo = sulBox();
            if (boxNuovo != null) {
                box = boxNuovo;
            }
        }
        this.applicaExtraLavorazioneAiRecord(this.schedeRefDati, richiesta.voce);
        messaggioUtente("Foto extra " + richiesta.voce.sigla + ": decisione registrata per questa lavorazione", "success", false, 5);
        this.FotoExtraPanel(box);
        this.memorizzaSegnalazioni(await this.differenzeDatiNelBox(box, this.schedeRefDati));
        this.aggiornaPulsanteSegnalazioni();
        return true;
    },

    /// Il pulsante "Escludi solo qui" di una riga: esclude la foto solo per questa lavorazione e la
    /// toglie dal box. Escludi/Includi e la casella restano quelli dell'articolo.
    pulsanteEscludiSoloQui(elemento, tipoFoto, box) {
        var me = this;
        var pulsante = $('<button class="escludiSoloQui" style="color:orange">Escludi solo qui</button>');
        Tooltip.impostaTooltip(pulsante[0], "Esclude la foto solo per questa lavorazione: nelle altre resta come la vuole il dato");
        pulsante.on('click', async function () {
            pulsante.prop("disabled", true);
            try {
                var richiesta = me.richiestaEscludiSoloQui(elemento, tipoFoto);
                await me.registraDecisioneExtraDallaScheda(richiesta, box, function () {
                    var chiave = richiesta.voce.sigla;
                    for (var i = 0; i < box.allPageItems.length; i++) {
                        if (box.allPageItems[i].label == "foto_extra$" + chiave + "$tipo_" + parseInt(tipoFoto)) {
                            box.allPageItems[i].remove();
                            break;
                        }
                    }
                    return null;
                });
            }
            finally {
                pulsante.prop("disabled", false);
            }
        });
        return pulsante;
    },

    /// "Aggiungi" solo per questa lavorazione: il file scelto va su Olimpo, nella cartella Loghi e nel
    /// box, e si registra come decisione della lavorazione con il suo GUID. All'anagrafica non arriva niente.
    async caricaExtraSoloPerLavorazione(tipo, box) {
        var me = this;
        var tipoFoto = parseInt(tipo);
        var fd = await selectFile();
        if (fd == null) {
            return false;
        }
        for (var i = 0; i < box.allPageItems.length; i++) {
            if (box.allPageItems[i].label == "foto_extra$" + fd.nomeFile + "$tipo_" + tipoFoto) {
                messaggioUtente("Code SRF-67 L'immagine è già presente nel box", "warning", false, 5);
                return false;
            }
        }
        var guidId = await this.caricaFileSoloPerLavorazione(fd);
        if (guidId == null) {
            return false;
        }
        try {
            await ReperimentoFoto.scriviFileInCartella(fd.file, percorsoLoghi, fd.nomeFile);
        }
        catch (e) {
            messaggioUtente("Code SRF-113 Non sono riuscito a scrivere " + fd.nomeFile + " nella cartella Loghi: " + e, "error", false, 6);
            return false;
        }
        var primario = (this.schedeRefDati || []).find(f => f.recordInTracciato.StatoSelezione == 1);
        return await this.registraDecisioneExtraDallaScheda(this.richiestaAggiungiSoloQui(fd.nomeFile, tipoFoto, guidId), box, function () {
            return me.impaginaFotoExtra(fd.nomeFile, tipoFoto, box, pathLavorazione, primario != null ? primario.recordInTracciato : null, fd.nomeFile);
        });
    },

    FotoExtraPanel(box) {
        let me = this;
        var schedaRef = this.schedeRefDati;
        me.resetFotoExtra();

        //troviamo il primario in schedaRef
        var primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
        if (primario == null) {
            messaggioUtente("Code SRF-47 Nessun elemento primario trovato", "error");
            return;
        }
        //I20-1072: le foto extra decise per questa lavorazione (I20-1070), dal record.
        var decisioni = Array.isArray(primario.recordInTracciato.extraLavorazione) ? primario.recordInTracciato.extraLavorazione : [];
        //Il box di un gruppo mostra le foto extra comuni a tutte le referenze, ricalcolate dai record in
        //memoria (le operazioni di questa schermata li aggiornano); le altre stanno nella sezione delle
        //parziali, da estendere o eliminare. Una referenza impaginata da sola mostra le sue.
        var datoDelBox = primario.sottogruppo || primario.recordInTracciato;
        var extraDelGruppo = FotoExtraGruppo.eDiGruppo(datoDelBox) ? FotoExtraGruppo.comuniEParziali(schedaRef) : null;
        if (extraDelGruppo != null) {
            FotoExtraGruppo.scriviInMemoria(schedaRef, extraDelGruppo);
        }
        var extra = extraDelGruppo != null ? extraDelGruppo.comuni : primario.recordInTracciato["Foto.Extra"];
        //TASK-22d7fad2: da un derivato le foto extra dell'articolo non si attivano, non si disattivano e
        //non si eliminano: cambierebbe l'originale. Si escludono solo per questa lavorazione, e quelle
        //aggiunte solo qui si tolgono con il Togli della loro decisione.
        var soloMeta = me.idLavRecDelBoxAperto() > 0;
        if (soloMeta) {
            $("#FotoExtra").append($('<div id="avvisoFotoExtraDerivato" style="padding: 4px 0 8px 0; font-size: 12px; color: #ffd24d;"></div>').text(me.TESTO_FOTO_EXTRA_DERIVATO));
        }
        if (extra != null) {
            for (var $i = 0; $i < this.tipiFotoExtra.length; $i++) {
                var elemento = this.tipiFotoExtra[$i];
                var panel = $('<div class="panel fotoExtraPanel"></div>');
                panel.attr("val", elemento.val);
                var titolo = $('<h3>' + elemento.nome + '</h3>');
                //aggiungiamo lo stile al titolo per far apparire il testo bianco
                titolo.css({ "color": "white" });
                panel.append(titolo);
                $("#FotoExtra").append(panel);
            }

            //adesso riempiamo i panel con i valori di extra.nome_reale che hanno la chiave extra.tipo uguale al val del panel
            for (var $i = 0; $i < extra.length; $i++) {
                //troviamo l'elemento id in ogni elemento di objResult e salviamoli in una unica stringa separata da virgole
                // var idsFoto = "";
                // for (var j = 0; j < schedaRef.length; j++) {
                //     if (schedaRef[j].recordInTracciato["Foto.Extra"].find(f => f.Tipo == extra[$i].Tipo && f.NomeReale == extra[$i].NomeReale) != null) {
                //         idsFoto += schedaRef[j].recordInTracciato["Foto.Extra"].find(f => f.Tipo == extra[$i].Tipo && f.NomeReale == extra[$i].NomeReale).Id;
                //         break;
                //     }
                // }
                //idsFoto = idsFoto.slice(0, -1);

                var elemento = extra[$i];
                //troviamo il panel corrispondente a elemento.tipo cercandolo tramite la classe fotoExtraPanel e l'attr val uguale a elemento.tipo
                var panel = $("#FotoExtra").find(".fotoExtraPanel[val='" + elemento.tipo + "']");
                //creiamo una riga con dentro elemento.nome_reale e l'appendiamo al panel, mettiamo anche un attr alla riga chiamato idFoto e contentente elemento.id
                var row = $('<div class="row align-items-center" nomeFoto="' + elemento.nome + '" idFoto="' + elemento.guidId + '" sigla="' + elemento.sigla + '" style="margin-bottom:10px"></div>');
                var text = $('<span>' + elemento.nome/*nomeReale*/ + '</span>');
                text.css({ "font-size": "12px", "color": "white" });

                //creiamo un checkbox da mettere prima del testo basato sul valore di elemento.attiva
                var checkbox = $('<input type="checkbox" class="checkboxExtra" ' + (elemento.attiva ? "checked" : "") + '>');
                //I20-1072: con una decisione per questa lavorazione la casella resta ferma: attivare o
                //disattivare vale per l'articolo, e prima va tolta la decisione.
                var decisioneManuale = me.decisioneExtraDellaFoto(decisioni, me.chiaveExtra(elemento), elemento.tipo);
                if (decisioneManuale != null) {
                    checkbox.prop("disabled", true);
                    Tooltip.impostaTooltip(checkbox[0], "Decisa per questa lavorazione: togli la decisione per cambiarla");
                }
                checkbox.on('change', function () {
                    var sigla = $(this).parent().attr("sigla");
                    if (sigla == "")
                        sigla = null;
                    //passiamo ad attivaDisattivaFotoExtra l'id, il val del panel, il nome della foto e il box corrispondente alla current selection
                    me.attivaDisattivaFotoExtra($(this).parent().attr("idFoto"), $(this).closest(".fotoExtraPanel").attr("val"), $(this).parent().attr("nomeFoto"), box, $(this).is(":checked"), sigla);
                });
                if (!soloMeta) {
                    row.append(checkbox);
                }
                row.append(text);
                //prima del nome inseriamo un pulsante con scritto elimina che al click chiama la funzione eliminaFotoExtra passando l'id dell'elemento
                var button = $('<button id="eliminaFotoExtra" style="color:red; width:25px; height:25px;"><img src="images/icon_small_cestino.png" alt="Elimina" style="width:14px;height:14px;"></button>');
                button.on('click', function () {
                    var sigla = $(this).parent().attr("sigla");
                    if (sigla == "")
                        sigla = null;
                    //passiamo ad eliminaFoto l'id, il val del panel, il nome della foto e il box corrispondente alla current selection
                    me.eliminaFotoExtra($(this).parent().attr("idFoto"), $(this).closest(".fotoExtraPanel").attr("val"), $(this).parent().attr("nomeFoto"), me.refSelected.item, sigla);
                });
                if (!soloMeta) {
                    row.append(button);
                }

                //inseriamo un secondo pulsante con icona impaginazione.png che al click chiama la funzione impaginaFotoExtra passando il nome della foto, il tipo, il box e il path di lavorazione
                var impaginaButton = $('<button id="impaginaFotoExtra" style="color:lightgreen; width:25px; height:25px;"><img src="images/impaginaRef.png" alt="Impagina" style="width:14px;height:14px;"></button>');
                impaginaButton.on('click', function () {
                    var sigla = $(this).parent().attr("sigla");
                    if (sigla == "")
                        sigla = null;
                    box = me.impaginaFotoExtra($(this).parent().attr("nomeFoto"), $(this).closest(".fotoExtraPanel").attr("val"), me.refSelected.item, pathLavorazione, primario.recordInTracciato, sigla);
                });
                row.append(impaginaButton);

                if (decisioneManuale != null) {
                    row.append(me.segnoDecisioneExtra(decisioneManuale));
                    row.append(me.pulsanteTogliDecisioneExtra(decisioneManuale, box));
                }
                //I20-1082: senza decisione, anche da qui si esclude solo per questa lavorazione.
                else if (elemento.attiva) {
                    row.append(me.pulsanteEscludiSoloQui(elemento, elemento.tipo, box));
                }

                //centriamo verticalmente il testo
                row.css("display", "flex");
                row.css("align-items", "center");
                panel.append(row);
            }

            //per ogni panel a cui non è stato aggiunto nessun elemento aggiungiamo una riga con scritto, nessun elemento
            var panels = $("#FotoExtra").find(".fotoExtraPanel");
            for (var $i = 0; $i < panels.length; $i++) {
                var panel = $(panels[$i]);
                if (panel.children().length == 1) {
                    var row = $('<div class="row align-items-center" style="margin-bottom:10px"></div>');
                    var text = $('<span>Nessun elemento</span>');
                    text.css({ "font-size": "12px", "color": "white" });
                    row.append(text);
                    panel.append(row);
                }
            }
            //adesso che tutti i panel sono pieni aggiungiamo un pulsante finale per ogni panel con scritto Aggiungi + nome del panel 
            var panels = $("#FotoExtra").find(".fotoExtraPanel");
            for (var $i = 0; $i < panels.length; $i++) {
                var panel = $(panels[$i]);
                var button = $('<button id="aggiungiButton" style="color:lightgreen">Aggiungi ' + this.tipiFotoExtra.find(f => f.val == panel.attr("val")).nome + '</button>');
                //al button aggiungiamo un attr tipo con il valore del panel
                button.attr("tipo", panel.attr("val"));
                button.on('click', async function () {
                    var tipoPanel = $(this).attr("tipo");
                    //I20-1082: prima per chi vale; solo per questa lavorazione non tocca l'anagrafica.
                    var ambito = await me.sceltaAmbitoAzioneExtra();
                    if (ambito == null) {
                        return;
                    }
                    if (ambito === me.AMBITO_AZIONE_EXTRA.lavorazione) {
                        await me.caricaExtraSoloPerLavorazione(tipoPanel, me.refSelected.item);
                        return;
                    }
                    //chiamiamo la funzione updateImmagine passando il codice gruppo dell'elemento selezionato e il tipo
                    me.updateImmagine(primario.recordInTracciato["Scatto.CodiceGruppo"], tipoPanel, null, null);
                });
                panel.append(button);
                var buttonLink = $('<button id="linkButton" style="color:lightgreen">Link ' + this.tipiFotoExtra.find(f => f.val == panel.attr("val")).nome + ' con immagine a sistema</button>');
                buttonLink.attr("tipo", panel.attr("val"));
                buttonLink.on('click', async function () {
                    var tipoPanel = $(this).attr("tipo");
                    //I20-1082: prima per chi vale.
                    var ambito = await me.sceltaAmbitoAzioneExtra();
                    if (ambito == null) {
                        return;
                    }
                    me.linkLogoBollo(tipoPanel, ambito === me.AMBITO_AZIONE_EXTRA.lavorazione);
                });
                panel.append(buttonLink);
                
                //e per ogni panel tranne l'ultimo mettiamo una linea divisoria che lo separi da quello sotto
                if ($i < panels.length - 1) {
                    panel.append('<hr>');
                }
            }
        }

        if (extraDelGruppo != null && extraDelGruppo.parziali.length > 0) {
            $("#FotoExtra").append(me.pannelloExtraParziali(extraDelGruppo.parziali, box));
        }

        //I collegamenti a un logo che non e' piu' nell'archivio Loghi/Bolli: non sono nel box, si eliminano.
        var nonASistema = FotoExtraGruppo.nonASistemaDelBox(schedaRef);
        if (nonASistema.length > 0) {
            $("#FotoExtra").append(me.pannelloNonASistema(nonASistema, box));
        }

        //si crea un nuovo divisorio e un nuovo panel per gli elementi extra auto
        $("#FotoExtra").append('<hr>');
        var panelExtraAuto = $('<div class="panel fotoExtraPanel"></div>');
        panelExtraAuto.attr("val", "extraAuto");
        var titoloExtraAuto = $('<h3>Extra Auto</h3>');
        titoloExtraAuto.css({ "color": "white" });
        panelExtraAuto.append(titoloExtraAuto);
        $("#FotoExtra").append(panelExtraAuto);

        //mettiamo un margine in fondo al panel
        panelExtraAuto.css("margin-bottom", "10px");
        $("#FotoExtra").append('<hr>');
        var fotoExtraAuto = primario.recordInTracciato["Foto.ExtraAuto"];

        if (fotoExtraAuto != null) {
            //foto extra auto è una lista di oggetti composti da una stringa NomeFoto e un bool Escluso, per ogni oggetto si crea una nuova riga con il nome della foto e un pulsante, il pulsante avrà scritto escludi se Escluso è false e includi se è true
            for (var $i = 0; $i < fotoExtraAuto.length; $i++) {
                var elemento = fotoExtraAuto[$i];
                var row = $('<div class="row align-items-center" sigla="' + elemento.sigla + '" nomeFoto="' + elemento.nome + '" escluso="' + elemento.escluso + '" tipo="' + elemento.tipo + '" style="margin-bottom:10px"></div>');
                var text = $('<span>' + elemento.nome + '</span>');
                text.css({ "font-size": "12px", "color": "white" });
                //I20-1072: una foto decisa per questa lavorazione si segna, e al posto di Escludi/Includi
                //(che valgono per l'articolo, e su di lei non hanno senso) ha il Togli della decisione.
                var decisione = me.decisioneExtraDellaFoto(decisioni, elemento.sigla, elemento.tipo);
                var button;
                if (decisione != null) {
                    button = me.pulsanteTogliDecisioneExtra(decisione, box);
                }
                else {
                    button = $('<button id="aggiungiButton" style="color:lightgreen">' + (elemento.escluso ? "Includi" : "Escludi") + '</button>');

                    button.on('click', function () {
                        //passiamo ad escludiFotoExtraAuto l'id, il val del panel, il nome della foto e il box corrispondente alla current selection
                        me.escludiIncludiFotoExtraAuto($(this).parent().attr("nomeFoto"), $(this).parent().attr("escluso"), box, $(this).parent(), $(this).parent().attr("tipo"), $(this).parent().attr("sigla"));
                    });
                }
                //TASK-22d7fad2: Escludi e Includi valgono per l'articolo: da un derivato resta solo
                //"Escludi solo qui", sotto. Il Togli di una decisione di questa lavorazione resta.
                if (decisione != null || !(me.idLavRecDelBoxAperto() > 0)) {
                    row.append(button);
                }
                //I20-1082: un'extra auto inclusa si puo' escludere anche solo per questa lavorazione.
                if (decisione == null && !elemento.escluso) {
                    row.append(me.pulsanteEscludiSoloQui(elemento, elemento.tipo, box));
                }
                row.append(text);
                if (decisione != null) {
                    row.append(me.segnoDecisioneExtra(decisione));
                }
                row.css("display", "flex");
                row.css("align-items", "center");
                panelExtraAuto.append(row);
            }

            //se non ci sono elementi extra auto mettiamo una riga con scritto nessun elemento
            if (fotoExtraAuto.length == 0) {
                var row = $('<div class="row align-items-center" style="margin-bottom:10px"></div>');
                var text = $('<span>Nessun elemento</span>');
                text.css({ "font-size": "12px", "color": "white" });
                row.append(text);
                panelExtraAuto.append(row);
            }
        }
    },

    /// I20-980: il nome di un file diviso in radice ed estensione, quest'ultima in minuscolo.,

    async updateImmagine(codice, tipo = 1, area = null, canale = null, fd = null, validaSoloPerLavorazione = false, fotoList = []) {
        try {
            //schedeRefDati = this.schedeRefDati;
            var box = this.refSelected.item;
            let me = this;
            console.log(codice);
            if(fd == null){
                fd = await selectFile();
            }
            if (fd == null) {
                return;
            }

            //hiddenVal 0 è non specificato, 1 è sovrascrivi, 2 è mantieni
            var res = { result: true, hiddenVal: 0 };
            var nomeFotoAttuale = "";
            var FotoImpaginata = null;
            var nomeFotoOld = "";
            var canaleDiInvio = ficoProcess.getCanaleLavorazioneCorrente();
            var tracciatoCanale = canaleDiInvio.sigla;
            var areaDiInvio = ficoProcess.getAreaLavorazioneCorrente();
            var tracciatoArea = areaDiInvio.sigla;

            let element = null;

            if (this.schedeRefDati != null && !codice.includes(",")) { //se il codice è un gruppo stiamo passando una foto extra e non c'è bisogno di questo passaggio
                //troviamo l'elemento in datiRefInEsame con lo stesso codice
                element = this.schedeRefDati.find(f => f.recordInTracciato["Referenza.Codice"] == codice);
                if (tipo == 1) {
                    nomeFotoOld = element.recordInTracciato["Foto.Nome"];
                }
                else {
                    var extraGiaPresente = element.recordInTracciato["Foto.Extra"].find(f => f.tipo == tipo && f.NomeReale == fd.nomeFile);
                    if (extraGiaPresente != null) {
                        nomeFotoOld = fd.nomeFile;
                    }
                }
                if (element == null) {
                    messaggioUtente("Code SRF-65 Errore, dissincronia tra la referenza selezionata e quella che si sta provando a modificare", "error");
                    return;
                }
                nomeFotoAttuale = element.recordInTracciato["Foto.Nome"];

                for (var i = 0; i < box.allPageItems.length; i++) {
                    var item = box.allPageItems[i];
                    if (item.label.startsWith((pluginMiddleware.getCampo("nomeFotoPrimaria") !== null ? pluginMiddleware.getCampo("nomeFotoPrimaria") : "foto") ) || item.label.startsWith( (pluginMiddleware.getCampo("nomeFotoSecondaria") !== null ? pluginMiddleware.getCampo("nomeFotoSecondaria") : "foto") )) {
                        if (item.graphics.item(0).itemLink.name == nomeFotoAttuale) {
                            FotoImpaginata = item;
                            break;
                        }
                    }
                }

                if (!validaSoloPerLavorazione) {
                    res = await me.richiediMetodoUploadDaRiscontri(
                        fd.nomeFile,
                        fotoList,
                        tracciatoArea,
                        tracciatoCanale,
                        nomeFotoAttuale
                    );

                    if (res.result == false) {
                        return;
                    }
                }
            }
            else {
                var primario = this.schedeRefDati.find(f => f.recordInTracciato["StatoSelezione"] == 1);
                if (primario == null) {
                    messaggioUtente("Code SRF-66 Nessun elemento primario trovato", "error");
                    return;
                }
                //se siamo qua è per forza per una foto extra poichè le foto vengono aggiornate solo ai singoli
                var extraGiaPresente = primario.recordInTracciato["Foto.Extra"].find(f => f.tipo == tipo && f.NomeReale == fd.nomeFile);
                if (extraGiaPresente != null) {
                    nomeFotoOld = fd.nomeFile;
                }
            }

            var obj = {
                "nomeFile": fd.nomeFile,
                "file": fd.file,
                "codice": codice,
                "tipo": tipo
            };
            for (var i = 0; i < box.allPageItems.length; i++) {
                var item = box.allPageItems[i];
                if (item.label == 'foto_extra$' + fd.nomeFile + '$tipo_' + tipo) {
                    messaggioUtente("Code SRF-67 L'immagine è già presente nel box", "warning", false, 5);
                    return;
                }
            }

            var formData = new FormData();
            formData.append("nomeFile", fd.nomeFile);
            formData.append("file", fd.file);
            formData.append("codice", codice);
            formData.append("tipo", obj.tipo);
            formData.append("area", area);
            formData.append("canale", canale);
            formData.append("tracciatoCanale", tracciatoCanale);
            formData.append("tracciatoArea", tracciatoArea);
            formData.append("idLavorazione", idKitLavorazione);
            if (validaSoloPerLavorazione) {
                formData.append("uploadMethod", 3);
            }
            else {
                formData.append("uploadMethod", res.hiddenVal);
            }
            formData.append("nomeFileOld", nomeFotoOld);
            formData.append("idRec", element != null ? element.idRec : 0);
            formData.append("idLavRec", me.idLavRecDelBoxAperto());
            //TASK-60aaf10d: la foto che la lista indica, per legarvi la scelta solo per la lavorazione.
            formData.append("nomeFotoTracciato", me.nomeFotoDellaLista(element));
            console.log(obj);
            messaggioUtente("Code SRF-68: Richiesta inviata", "success", true, 3, true);
            showLoading("Caricamento immagine in corso...");
            indesignEvents.setBusy(true);
            var xhr = new XMLHttpRequestClient();
            xhr.onload = async (data, parsed) => {
                try {
                    if (data.error != null && data.error != "") {
                        messaggioUtente("Code SRF-69: " + data.error, "error");
                    }
                    if (data.esito == false) {
                        return;
                    }
                    console.log("Success");
                    console.log(data);
                    //inserisco nella cartella links la foto

                    //I20-967: l'impaginazione deve partire a scrittura conclusa, altrimenti il file non e'
                    //ancora nella cartella e viene impaginato il segnaposto di foto non trovata.
                    //Il file va scritto col nome deciso dal server: con uploadMethod "mantieni" il server
                    //rinomina la foto, e copiarla col nome locale lascerebbe in cartella la vecchia omonima.
                    var copiaRiuscita = false;
                    try {
                        await ReperimentoFoto.scriviFileInCartella(fd.file, /*pathLavorazione +*/ (obj.tipo != 1 ? percorsoLoghi : percorsoLinks), data.nomeReale);
                        copiaRiuscita = true;
                        console.log("fine copia");
                    }
                    catch (e) {
                        console.log("Copia della foto nella cartella fallita: " + e);
                    }

                    if (!copiaRiuscita && obj.tipo == 1) {
                        //La copia locale non e' riuscita: recuperiamo comunque il file dal server prima di impaginare.
                        await ReperimentoFoto.assicuraFotoNeiLinks(data.nomeReale, data.guidId);
                    }

                    if (obj.tipo != 1) {
                        //cerchiamo se l'immagine è già presente nel box, se lo è non eseguiamo l'impaginazione
                        let rebindData = { nome: data.nomeReale, tipo: data.tipo, guidId: data.guidId, attiva: true };
                        if (element != null) {
                            element.recordInTracciato["Foto.Extra"].push(rebindData);
                        }
                        else {
                            me.schedeRefDati.forEach(obj => {
                                obj.recordInTracciato["Foto.Extra"].push(rebindData);
                            });
                        }
                        
                        box = me.impaginaFotoExtra(data.nomeReale, obj.tipo, box, pathLavorazione, element != null ? element.recordInTracciato : null, null);
                    }
                    else {

                        //box = me.placeFoto(obj.nomeFile, box, FotoImpaginata, codice);
                        //agiorniamo il nome della foto in element
                        if (element != null) {
                            if(element.recordInTracciato.StatoSelezione!=3){
                                //I20-967: si impagina il nome deciso dal server, non quello del file locale:
                                //quando il server rinomina, il nome locale punta alla vecchia foto omonima
                                //rimasta in cartella e sulla pagina resterebbe l'immagine precedente.
                                let result = await ReperimentoFoto.impaginaFotoAppenaDisponibile(data.nomeReale, box, FotoImpaginata, codice, element.recordInTracciato.StatoSelezione);
                                box = result.box;
                                FotoImpaginata = result.fotoRectangle;
                            }
                            element.recordInTracciato["Foto.Nome"] = data.nomeReale;
                            element.recordInTracciato["Foto.guidid"] = data.guidId;
                            element.recordInTracciato["Foto.Id"] = data.id;
                            element.recordInTracciato["Foto.Hash"] = data.Hash || data.hash;
                            element.recordInTracciato["Foto.IsMeta"] = validaSoloPerLavorazione;
                            //TASK-60aaf10d: da dove viene ora la foto, come la scriverebbe il server.
                            element.recordInTracciato["Foto.Origine"] = validaSoloPerLavorazione ? "lavorazione" : "archivio";
                        }
                        //IST-631: le segnalazioni sul nome delle foto, con la foto appena caricata.
                        box = me.aggiornaSegnalazioniFotoDelBox(box);
                        await me.EditFotoPrimarieSecondarie(box);

                    }
                }
                catch (e) {
                    console.log(e);
                    messaggioUtente("Code SRF-70: Errore generico durante l'upload dell'immagine: " + e, "error");
                }
                finally {
                    hideLoading();
                    indesignEvents.setBusy(false);
                }
            }
            xhr.onreadystatechange = function () { }
            xhr.onerror = function () {
                console.error("Errore di rete durante l'upload dell'immagine");
                messaggioUtente("Code SRF-70.5: Errore di rete durante l'upload dell'immagine", "error");
                hideLoading();
                indesignEvents.setBusy(false);
            }
            xhr.sendFiles("SyncFoto/updateFotoFromIndd" + "/" + 0, formData);
        }
        catch (e) {
            console.error(e);
            messaggioUtente("Code SRF-71: Errore generico durante l'upload dell'immagine: " + e, "error");
            hideLoading();
            indesignEvents.setBusy(false);
        }
    },

    async updateImmagineEsistente(codice, area, canale, validaSoloPerLavorazione, id, fotoList = []) {
        try {
            

            var canaleDiInvio = ficoProcess.getCanaleLavorazioneCorrente();
            if (canaleDiInvio == null) {
                messaggioUtente("Code SRF-72 Canale di lavorazione corrente non trovato", "error");
                return false;
            }

            var tracciatoCanale = canaleDiInvio.sigla;

            var areaDiInvio = ficoProcess.getAreaLavorazioneCorrente();
            if (areaDiInvio == null) {
                messaggioUtente("Code SRF-73 Area di lavorazione corrente non trovata", "error");
                return false;
            }

            var tracciatoArea = areaDiInvio.sigla;


            var box = this.refSelected.item;
            let me = this;
            console.log(codice);

            var nomeFotoAttuale = "";
            var FotoImpaginata = null;
            const fotoSelezionata = Array.isArray(fotoList)
                ? fotoList.find(item => item != null && item.Id != null && id != null && String(item.Id) === String(id))
                : null;
            const propaga = fotoSelezionata != null && !me.fotoInContestoLavorazione(fotoSelezionata, tracciatoArea, tracciatoCanale);

            let element = null;

            if (this.schedeRefDati != null && !codice.includes(",")) { //se il codice è un gruppo stiamo passando una foto extra e non c'è bisogno di questo passaggio
                //troviamo l'elemento in datiRefInEsame con lo stesso codice
                element = this.schedeRefDati.find(f => f.recordInTracciato["Referenza.Codice"] == codice);
                
                nomeFotoOld = element.recordInTracciato["Foto.Nome"];
                

                if (element == null) {
                    messaggioUtente("Code SRF-74: Errore, dissincronia tra la referenza selezionata e quella che si sta provando a modificare", "error");
                    return;
                }
                nomeFotoAttuale = element.recordInTracciato["Foto.Nome"];

                for (var i = 0; i < box.allPageItems.length; i++) {
                    var item = box.allPageItems[i];
                    if (item.label.startsWith((pluginMiddleware.getCampo("nomeFotoPrimaria") !== null ? pluginMiddleware.getCampo("nomeFotoPrimaria") : "foto")) || item.label.startsWith((pluginMiddleware.getCampo("nomeFotoSecondaria") !== null ? pluginMiddleware.getCampo("nomeFotoSecondaria") : "foto"))) {
                        if (item.graphics.item(0).itemLink.name == nomeFotoAttuale) {
                            FotoImpaginata = item;
                            break;
                        }
                    }
                }
            }

            var formData = new FormData();
            formData.append("Codice", codice != null ? codice : "");
            formData.append("scopeArea", area != null ? area : "");
            formData.append("scopeCanale", canale != null ? canale : "");
            formData.append("tracciatoArea", tracciatoArea != null ? tracciatoArea : "");
            formData.append("tracciatoCanale", tracciatoCanale != null ? tracciatoCanale : "");
            formData.append("Id", id != null ? id : "");
            formData.append("validaSoloPerLavorazione", validaSoloPerLavorazione ? "true" : "false");
            //TASK-60aaf10d: la foto che la lista indica, per legarvi la scelta solo per la lavorazione.
            formData.append("nomeFotoTracciato", this.nomeFotoDellaLista(element));
            formData.append("idLavorazione", idKitLavorazione);
            formData.append("propaga", propaga ? "true" : "false");
            //I20-1088: il record del box, perche' il meta della foto vada nella riga di questa impaginazione.
            formData.append("idRec", me.idRecDelBoxAperto());
            formData.append("idLavRec", me.idLavRecDelBoxAperto());


            return await new Promise((resolve) => {
                var xhr = new XMLHttpRequestClient();

                xhr.onload = async (objResult, parsed) => {
                    try {
                        if (!parsed) {
                            try {
                                objResult = JSON.parse(objResult);
                            } catch (e) {
                                messaggioUtente("Code SRF-75: Errore durante il parsing della risposta: " + e, "error");
                                resolve(false);
                                return;
                            }
                        }

                        if (objResult != null && !objResult.esito) {
                            messaggioUtente("Code SRF-76: Errore durante l'aggiornamento della foto esistente: " + objResult.error, "error");
                        }

                        if (box == null || !box.isValid) {
                            messaggioUtente("Code SRF-77: Box non trovato o non valido", "error");
                            resolve(false);
                            return;
                        }

                        //box = me.placeFoto(objResult.nomeReale, box, FotoImpaginata, codice);
                        //agiorniamo il nome della foto in element
                        if (element != null) {
                            //TASK-dc0c0350: la foto scelta e' gia' nel riquadro della referenza, identica: si
                            //aggiorna solo Istanta, l'impaginato non cambia di un millimetro.
                            const impronta = objResult.Hash || objResult.hash || (fotoSelezionata != null ? (fotoSelezionata.Hash || fotoSelezionata.hash) : null);
                            const giaNelBox = element.recordInTracciato.StatoSelezione != 3
                                && await me.fotoDellArchivioGiaNelBox(box, codice, objResult.nomeReale, impronta);
                            if (giaNelBox) {
                                console.log("TASK-dc0c0350 " + objResult.nomeReale + " e' gia' nel box di " + codice + ", identica: il box non si tocca");
                            }
                            else if (element.recordInTracciato.StatoSelezione != 3) {
                                //I20-967: la foto scelta dall'archivio puo' non essere nei Links. La scarichiamo
                                //qui, prima di impaginarla, cosi' all'operatore non resta nessun passaggio manuale.
                                await ReperimentoFoto.assicuraFotoNeiLinks(objResult.nomeReale, objResult.guidId);

                                let result = await ReperimentoFoto.impaginaFotoAppenaDisponibile(objResult.nomeReale, box, FotoImpaginata, codice);
                                box = result.box;
                                FotoImpaginata = result.fotoRectangle;
                            }
                            element.recordInTracciato["Foto.Nome"] = objResult.nomeReale;
                            element.recordInTracciato["Foto.guidid"] = objResult.guidId;
                            element.recordInTracciato["Foto.Id"] = objResult.id;
                            element.recordInTracciato["Foto.Hash"] = objResult.Hash || objResult.hash;

                            element.recordInTracciato["Foto.IsMeta"] = validaSoloPerLavorazione;
                            //TASK-60aaf10d: da dove viene ora la foto, come la scriverebbe il server.
                            element.recordInTracciato["Foto.Origine"] = validaSoloPerLavorazione ? "lavorazione" : "archivio";
                        }
                        //IST-631: le segnalazioni sul nome delle foto, con la foto scelta dall'archivio.
                        box = me.aggiornaSegnalazioniFotoDelBox(box);
                        await me.EditFotoPrimarieSecondarie(box);


                        resolve(true);
                    } catch (e) {
                        console.error(e);
                        resolve(false);
                    }
                };

                xhr.onerror = function (e) {
                    console.error(e);
                    messaggioUtente("Code SRF-78: Errore di rete durante l'aggiornamento della foto esistente", "error");
                    resolve(false);
                };
                

                xhr.send("SyncFoto/updateImmagineEsistente/"+0, formData, "PUT");
            });
        } catch (e) {
            console.error(e);
            messaggioUtente("Code SRF-79: Errore generico durante la preparazione dell'aggiornamento della foto esistente", "error");
            return false;
        }
    },

    /// TASK-dc0c0350: il riquadro foto (primaria o secondaria) della referenza codice collegato a un file
    /// chiamato nomeFoto, senza distinguere le maiuscole. Il codice del riquadro viene dalla label, come
    /// in codiceDelRiquadroFoto. Restituisce { item, link } oppure null.
    riquadroDellaReferenzaConFoto(box, codice, nomeFoto) {
        const nome = nomeFoto == null ? "" : String(nomeFoto).trim().toLowerCase();
        if (box == null || box.allPageItems == null || nome === "" || codice == null) {
            return null;
        }
        const campo = n => (typeof pluginMiddleware !== "undefined" && pluginMiddleware != null && typeof pluginMiddleware.getCampo === "function" && pluginMiddleware.getCampo(n) != null) ? pluginMiddleware.getCampo(n) : "foto";
        const prefissi = [campo("nomeFotoPrimaria"), campo("nomeFotoSecondaria")];
        const codici = (Array.isArray(this.schedeRefDati) ? this.schedeRefDati : [])
            .filter(r => r != null && r.recordInTracciato != null)
            .map(r => r.recordInTracciato["Referenza.Codice"]);
        for (let i = 0; i < box.allPageItems.length; i++) {
            const item = box.allPageItems[i];
            try {
                const label = item != null && item.label != null ? String(item.label) : "";
                if (!prefissi.some(p => label.startsWith(p)) || item.graphics == null || item.graphics.length < 1) {
                    continue;
                }
                const link = item.graphics.item(0).itemLink;
                if (link == null || link.name == null || String(link.name).trim().toLowerCase() !== nome) {
                    continue;
                }
                if (this.codiceDelRiquadroFoto(label, codici) === String(codice)) {
                    return { item: item, link: link };
                }
            }
            catch (e) {
                //Un elemento senza grafica o senza collegamento non e' il riquadro cercato.
            }
        }
        return null;
    },

    /// TASK-dc0c0350: se nel box c'e' gia' il riquadro della referenza con la foto nomeFoto e il suo
    /// file ha l'impronta della foto scelta (hash). Senza impronta, senza file o con un'impronta diversa
    /// e' falso: allora la foto si impagina come prima.
    async fotoDellArchivioGiaNelBox(box, codice, nomeFoto, hash) {
        const impronta = hash == null ? "" : String(hash).trim().toUpperCase();
        if (impronta === "") {
            return false;
        }
        const riquadro = this.riquadroDellaReferenzaConFoto(box, codice, nomeFoto);
        if (riquadro == null) {
            return false;
        }
        try {
            if (String(riquadro.link.status) === "LINK_MISSING") {
                return false;
            }
            const uxp = require("uxp");
            const entry = await uxp.storage.localFileSystem.getEntryWithUrl(this.urlDiPercorso(String(riquadro.link.filePath)));
            const contenuto = await entry.read({ format: uxp.storage.formats.binary });
            return String(scaricamentoFoto.md5ArrayBuffer(new Uint8Array(contenuto))).trim().toUpperCase() === impronta;
        }
        catch (e) {
            console.log("TASK-dc0c0350 File del riquadro di " + nomeFoto + " non letto: " + e);
            return false;
        }
    },

    async linkLogoBollo(tipo, soloPerLavorazione = false) {
        let me = this;
        var box = this.refSelected.item;

        if (box == null || box.isValid == null || !box.isValid) {
            await Modali.popup(
                "Nessun elemento selezionato",
                "Per collegare un logo bollo è necessario selezionare un elemento in pagina."
            );
            return;
        }
        showLoading("Scaricamento dati...");
        await Utility.sleep(10);

        getLoghiBolliData((objResult) => {
            hideLoading();

            Modali.apriModal('dialogLinkLogoBollo', 'Seleziona immagine', true, [], true);

            const $body = $('#bodyLinkLogoBollo');
            $body.empty();

            if (!Array.isArray(objResult) || objResult.length === 0) {
                $body.html('<div>Nessuna immagine disponibile</div>');
                return;
            }

            //rimuoviamo da objResult tutti gli elementi con il tipo diverso da quello passato come parametro
            objResult = objResult.filter(item => item.tipo == tipo);

            for (let i = 0; i < objResult.length; i += 2) {


                const $row = $(`
                <div style="
                    display:flex;
                    width:100%;
                    margin-bottom:10px;
                "></div>
            `);

                for (let j = i; j < i + 2 && j < objResult.length; j++) {
                    const item = objResult[j];
                    const thumbUrl = olimpoIp + 'getThumbNailOnDemand?width=60&guidId=' + encodeURIComponent(item.id);

                    const $cell = $(`
                    <div class="row-link-logo-bollo" style="
                        width:50%;
                        display:flex;
                        flex-direction:column;
                        align-items:center;
                        justify-content:center;
                        padding:6px;
                        box-sizing:border-box;
                        margin-bottom:5px;
                    ">
                        <img src="${thumbUrl}" style="width:60px; height:auto; margin-bottom:6px;">
                        <button type="button" class="btn-link-logo-bollo">Aggiungi</button>
                    </div>
                `);

                    $cell.data('logoBollo', {
                        id: item.id,
                        fileHash: item.fileHash,
                        fileName: item.fileName,
                        idRef: item.idRef,
                        size: item.size,
                    });

                    $row.append($cell);
                }

                if (i + 1 >= objResult.length) {
                    $row.append(`
                    <div style="
                        width:50%;
                        box-sizing:border-box;
                    "></div>
                `);
                }

                $body.append($row);
            }

            $(document).off('click', '.btn-link-logo-bollo').on('click', '.btn-link-logo-bollo', async function () {
                const $cell = $(this).closest('.row-link-logo-bollo');
                const logoData = $cell.data('logoBollo');

                if (logoData == null) {
                    return;
                }

                const res = await Modali.confirm(`Confermi il collegamento del logo "${logoData.fileName}"?`);
                if (!res) {
                    return;
                }

                var schedaRef = me.schedeRefDati;

                var primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
                if (primario == null) {
                    await Modali.popup(
                        "Nessun elemento primario trovato",
                        "Non è stato possibile trovare un elemento primario selezionato."
                    );
                    Modali.closeAllModal();
                    return;
                }

                try {
                    const folder = await fs2.getEntryWithUrl("file://" + /*pathLavorazione +*/ percorsoLoghi);
                    const entries = await folder.getEntries();

                    let fileEntry = null;

                    for (const entry of entries) {
                        if (!entry.isFile) {
                            continue;
                        }

                        if (entry.name === logoData.fileName) {
                            fileEntry = entry;
                            break;
                        }
                    }

                    if (fileEntry == null) {
                        await Modali.popup(
                            "Logo non disponibile",
                            `Il logo "${logoData.fileName}" non è stato scaricato. Effettua una syncFoto e riprova.`
                        );
                        Modali.closeAllModal();
                        return;
                    }

                    const data = await fileEntry.read({ format: uxp.storage.formats.binary });
                    const byteArray = new Uint8Array(data);
                    const localMd5 = scaricamentoFoto.md5ArrayBuffer(byteArray);

                    if (localMd5 !== logoData.fileHash) {
                        await Modali.popup(
                            "Logo non aggiornato",
                            `Il logo "${logoData.fileName}" non è aggiornato. Effettua una syncFoto e riprova.`
                        );
                        Modali.closeAllModal();
                        return;
                    }

                    // QUI POI PROSEGUIRÀ LA LOGICA SUCCESSIVA
                    console.log("Logo trovato e aggiornato:", logoData);

                    //I20-1082: solo per questa lavorazione il logo non si collega all'anagrafica: si
                    //registra come decisione della lavorazione e si mette nel box.
                    if (soloPerLavorazione) {
                        Modali.closeAllModal();
                        await me.registraDecisioneExtraDallaScheda(me.richiestaAggiungiSoloQui(logoData.fileName, tipo), box, function () {
                            return me.impaginaFotoExtra(logoData.fileName, parseInt(tipo), box, pathLavorazione, primario.recordInTracciato, logoData.fileName);
                        });
                        return;
                    }

                    var xhr = new XMLHttpRequestClient();
                    xhr.onload = async (objResult, parsed) => {
                        console.log(objResult);
                        if (!parsed) {
                            try {
                                objResult = JSON.parse(objResult);
                            }
                            catch (e) {
                                messaggioUtente("Code SRF-51 Errore durante il parsing della risposta:" + e, "error");
                                return;
                            }
                        }

                        if (objResult.esito != null && !objResult.esito) {
                            messaggioUtente("Code SRF-52 Errore durante il collegamento del logo: " + objResult.error, "error");
                            return;
                        }


                        if (box == null || box.isValid == null || !box.isValid) {
                            messaggioUtente("Code SRF-53 Box selezionato non valido, l'elemento è stato correttamente linkato ma non verrà impaginato", "error");
                            return;
                        }

                        let rebindData = { nome: objResult.nomeReale, tipo: objResult.tipo, guidId: objResult.guidId, attiva: true, puntatore: false, sigla: objResult.pathFoto };
                        me.schedeRefDati.forEach(obj => {
                            obj.recordInTracciato["Foto.Extra"].push(rebindData);
                        });

                        //dobbiamo impaginare il logo 
                        me.impaginaFotoExtra(objResult.nomeReale, parseInt(objResult.tipo), me.refSelected.item, pathLavorazione, primario.recordInTracciato, objResult.pathFoto);


                    }

                    xhr.onreadystatechange = function () {
                        console.log(xhr);
                    };

                    xhr.onerror = function () {
                        console.log("error");
                    };

                    xhr.onNoConnection = async function () {
                    }


                    var formData = new FormData();


                    formData.append("guidId", logoData.id); //quello va letto dall'elemento della lista che abbiamo scaricato prima
                    formData.append("nomeReale", logoData.fileName) //quello va letto dall'elemento della lista che abbiamo scaricato prima
                    formData.append("fileHash", logoData.fileHash) //quello va letto dall'elemento della lista che abbiamo scaricato prima
                    //Su tutte le referenze del gruppo: un logo che sta solo sulla primaria non esce sul gruppo, e
                    //cambiando la primaria spariva dal box.
                    formData.append("codiceReferenza", primario.recordInTracciato["Scatto.CodiceGruppo"]);
                    //TASK-22d7fad2: Istanta rifiuta da un derivato cio' che cambia l'articolo.
                    formData.append("idLavRec", me.idLavRecDelBoxAperto());

                    xhr.send("SyncFoto/linkLogoBollo/", formData, "PUT");

                } catch (ex) {
                    console.error(ex);
                    await Modali.popup(
                        "Errore",
                        "Si è verificato un errore durante il controllo del logo."
                    );
                    Modali.closeAllModal();
                }
            });
        });
    },

    /* ---- le foto extra presenti solo su alcune referenze del gruppo ---- */

    /// La sezione delle foto extra presenti solo su alcune referenze del gruppo: non escono sul box, e
    /// ognuna dice su quante referenze sta, con Elimina (da tutte quelle che la hanno) ed Estendi (a
    /// quelle a cui manca).
    pannelloExtraParziali(parziali, box) {
        const me = this;
        const panel = $('<div class="panel fotoExtraPanel fotoExtraParziali"></div>');
        panel.append($('<h3>Presenti solo su alcune referenze</h3>').css({ "color": "white" }));
        panel.append($('<div></div>').text("Non escono sul gruppo finche' non sono su tutte le referenze.")
            .css({ "font-size": "11px", "color": "#ccc", "margin-bottom": "6px" }));

        parziali.forEach(function (parziale) {
            const riga = $('<div class="row rigaExtraParziale"></div>')
                .attr("idFoto", parziale.guidId)
                .css({ "display": "flex", "align-items": "center", "gap": "6px", "margin-bottom": "10px" });
            riga.append($('<span></span>').text(parziale.nome).css({ "font-size": "12px", "color": "white" }));
            riga.append($('<span class="conteggioParziale"></span>').text(parziale.presenti + "/" + parziale.totale)
                .css({ "font-size": "11px", "color": "#ffcc66", "font-weight": "bold" }));

            const elimina = $('<button type="button" class="eliminaExtraParziale">Elimina</button>').css({ "color": "red" });
            Tooltip.impostaTooltip(elimina[0], "La toglie da tutte le referenze del gruppo che la hanno");
            elimina.on('click', function () { me.eliminaFotoExtraParziale(parziale, box); });

            //TASK-22d7fad2: Elimina ed Estendi cambiano le referenze dell'articolo: non da un derivato.
            if (me.idLavRecDelBoxAperto() > 0) {
                panel.append(riga);
                return;
            }
            riga.append(elimina);

            const estendi = $('<button type="button" class="estendiExtraParziale">Estendi</button>').css({ "color": "lightgreen" });
            Tooltip.impostaTooltip(estendi[0], "La aggiunge alle referenze del gruppo a cui manca: " + (parziale.codiciSenza || []).join(", "));
            estendi.on('click', function () { me.estendiFotoExtra(parziale, box); });
            riga.append(estendi);

            panel.append(riga);
        });
        return panel;
    },

    /// Estendi: la foto extra si aggiunge alle referenze del gruppo a cui manca, va nel box e, se
    /// l'operatore vuole, si rifa' il fix della referenza. La segnalazione FEX-01 si toglie.
    async estendiFotoExtra(parziale, box) {
        const me = this;
        const primario = (me.schedeRefDati || []).find(f => f.recordInTracciato.StatoSelezione == 1);
        if (primario == null) {
            messaggioUtente("Code SRF-160 Estendi: nessun elemento primario trovato", "error");
            return;
        }

        const formData = new FormData();
        formData.append("guidId", parziale.guidId);
        formData.append("codice", primario.recordInTracciato["Scatto.CodiceGruppo"]);
        formData.append("idLavRec", me.idLavRecDelBoxAperto());
        try {
            showLoading("Estendo " + parziale.nome);
            await me.richiestaFotoExtra("SyncFoto/EstendiFotoExtra/0", formData, "PUT", false, true);
        }
        catch (e) {
            hideLoading();
            messaggioUtente("Code SRF-161 Estendi: " + parziale.nome + " non estesa: " + e.message, "error");
            return;
        }
        hideLoading();

        FotoExtraGruppo.estendiInMemoria(me.schedeRefDati, parziale);
        box = me.togliSegnalazioneParzialeDallaScheda(box, parziale.guidId);
        me.segnaDifferenzeDaRifare();
        messaggioUtente(parziale.nome + " estesa a tutte le referenze del gruppo", "success", false, 5);

        if (parziale.attiva === false) {
            //Disattivata resta fuori dal box anche sul gruppo: niente da impaginare ne' da sistemare.
            await me.avvisaReportDelBoxDellaScheda(box);
            me.FotoExtraPanel(box);
            return;
        }

        const sigla = parziale.sigla != null && parziale.sigla !== "" ? parziale.sigla : null;
        const boxConExtra = me.impaginaFotoExtra(parziale.nome, parseInt(parziale.tipo), box, pathLavorazione, primario.recordInTracciato, sigla);
        if (boxConExtra != null) {
            box = boxConExtra;
        }

        if (await Modali.confirm(parziale.nome + " e' nel box. Eseguire il fix della referenza?")) {
            await fixRefImpaginata(true);
        }
        await me.avvisaReportDelBoxDellaScheda(box);
        me.FotoExtraPanel(me.refSelected.item);
    },

    /// I collegamenti a un logo che l'archivio Loghi/Bolli non ha piu': senza immagine, con Elimina.
    pannelloNonASistema(nonASistema, box) {
        const me = this;
        const panel = $('<div class="panel fotoExtraPanel fotoExtraNonASistema"></div>');
        panel.append($('<h3>Non più a sistema</h3>').css({ "color": "white" }));
        panel.append($('<div></div>').text("Collegati a un logo che non è più nell'archivio Loghi/Bolli: non escono nel box.")
            .css({ "font-size": "11px", "color": "#ccc", "margin-bottom": "6px" }));

        nonASistema.forEach(function (voce) {
            const riga = $('<div class="row rigaNonASistema"></div>')
                .attr("idFoto", voce.guidId)
                .css({ "display": "flex", "align-items": "center", "gap": "6px", "margin-bottom": "10px" });
            riga.append($('<span></span>').text(voce.nome || voce.guidId).css({ "font-size": "12px", "color": "#aaa" }));
            riga.append($('<span></span>').text("non più a sistema").css({ "font-size": "11px", "color": "#ff9966" }));

            const elimina = $('<button type="button" class="eliminaNonASistema">Elimina</button>').css({ "color": "red" });
            Tooltip.impostaTooltip(elimina[0], "Toglie il collegamento dalle referenze che lo hanno: " + (voce.codici || []).join(", "));
            elimina.on('click', function () { me.eliminaNonASistema(voce, box); });
            //TASK-22d7fad2: toglie il collegamento dalle referenze dell'articolo: non da un derivato.
            if (!(me.idLavRecDelBoxAperto() > 0)) {
                riga.append(elimina);
            }

            panel.append(riga);
        });
        return panel;
    },

    /// Elimina di un collegamento non piu' a sistema: si toglie dalle referenze del box che lo hanno.
    async eliminaNonASistema(voce, box) {
        const me = this;
        const primario = (me.schedeRefDati || []).find(f => f.recordInTracciato.StatoSelezione == 1);
        if (primario == null) {
            messaggioUtente("Code SRF-164 Elimina: nessun elemento primario trovato", "error");
            return;
        }

        const formData = new FormData();
        formData.append("nomeFile", voce.nome || "");
        formData.append("codice", primario.recordInTracciato["Scatto.CodiceGruppo"]);
        formData.append("tipo", voce.tipo);
        formData.append("idLavorazione", idKitLavorazione);
        formData.append("guidId", voce.guidId);
        formData.append("idRec", me.idRecDelBoxAperto());
        formData.append("idLavRec", me.idLavRecDelBoxAperto());
        try {
            await me.richiestaFotoExtra("SyncFoto/RimuoviFoto/0", formData, "PUT", false, true);
        }
        catch (e) {
            messaggioUtente("Code SRF-165 Elimina: collegamento " + (voce.nome || voce.guidId) + " non eliminato: " + e.message, "error");
            return;
        }

        FotoExtraGruppo.togliNonASistemaInMemoria(me.schedeRefDati, voce.guidId);
        messaggioUtente("Collegamento " + (voce.nome || voce.guidId) + " eliminato", "success", false, 5);
        me.FotoExtraPanel(box);
    },

    /// Elimina di una foto extra parziale: si toglie da tutte le referenze del gruppo che la hanno.
    async eliminaFotoExtraParziale(parziale, box) {
        const me = this;
        const primario = (me.schedeRefDati || []).find(f => f.recordInTracciato.StatoSelezione == 1);
        if (primario == null) {
            messaggioUtente("Code SRF-162 Elimina: nessun elemento primario trovato", "error");
            return;
        }
        if (!(await Modali.confirm("Eliminare " + parziale.nome + " dalle referenze del gruppo che la hanno (" + parziale.presenti + "/" + parziale.totale + ")?"))) {
            return;
        }

        const formData = new FormData();
        formData.append("nomeFile", parziale.nome);
        formData.append("codice", primario.recordInTracciato["Scatto.CodiceGruppo"]);
        formData.append("tipo", parziale.tipo);
        formData.append("idLavorazione", idKitLavorazione);
        formData.append("guidId", parziale.guidId);
        formData.append("idRec", me.idRecDelBoxAperto());
        formData.append("idLavRec", me.idLavRecDelBoxAperto());
        try {
            await me.richiestaFotoExtra("SyncFoto/RimuoviFoto/0", formData, "PUT", false, true);
        }
        catch (e) {
            messaggioUtente("Code SRF-163 Elimina: " + parziale.nome + " non eliminata: " + e.message, "error");
            return;
        }

        FotoExtraGruppo.togliInMemoria(me.schedeRefDati, parziale.guidId);
        box = me.togliSegnalazioneParzialeDallaScheda(box, parziale.guidId);
        me.segnaDifferenzeDaRifare();
        messaggioUtente(parziale.nome + " eliminata dal gruppo", "success", false, 5);
        await me.avvisaReportDelBoxDellaScheda(box);
        me.FotoExtraPanel(box);
    },

    impaginaFotoExtra(fotoExtraNome, FotoExtraTipo, box, pathLavorazione, objItem, sigla = null) {
        try{
            if (sigla == null) {
                sigla = fotoExtraNome;
            }
            var nuovoElImpaginato = null;
            if (customAgenzia.impaginazioneFotoExtraCustom != null) {
                nuovoElImpaginato = customAgenzia.impaginazioneFotoExtraCustom(fotoExtraNome, FotoExtraTipo, box, pathLavorazione, objItem, sigla)
            }
            var path = /*pathLavorazione +*/ percorsoLoghi + fotoExtraNome;
            var myPage = box.parentPage;
            var doc = docInLavorazione;
    
            if (nuovoElImpaginato == null) {
    
                nuovoElImpaginato = myPage.rectangles.add(doc.layers.itemByName("InPagina"), LocationOptions.UNKNOWN, box, { geometricBounds: box.geometricBounds })
                nuovoElImpaginato.label = "foto_extra$" + sigla + "$tipo_" + FotoExtraTipo;
                nuovoElImpaginato.place(path);
                nuovoElImpaginato.fit(FitOptions.FRAME_TO_CONTENT);
                nuovoElImpaginato.fillColor = "None";
    
            }
    
    
    
            var oldGroup = box;
            var oldLabel = oldGroup.label;
            var oldItems = oldGroup.pageItems.everyItem().getElements();
            oldGroup.ungroup();
    
            var newItems = oldItems.concat(nuovoElImpaginato);
            var masterGroup = myPage.groups.add(newItems);
            masterGroup.label = oldLabel;
            nuovoElImpaginato.bringToFront();
            //I20-1063: nella selezione multipla il box rifatto lo tiene chi chiama
            //(fotoExtraPiuBox.impaginaExtraNelBox), che alla fine riseleziona tutti i box: qui non
            //c'e' una scheda di un box da ripuntare ne' da ridisegnare.
            if (this.inSelezioneMultipla) {
                return masterGroup;
            }
            app.selection = [masterGroup];
            this.refSelected.item = masterGroup;
            //L3: un elemento in piu' nel box: le differenze si rifanno sulla schermata di edit.
            this.segnaDifferenzeDaRifare();
    
            this.FotoExtraPanel(masterGroup);
            return masterGroup;
        }
        catch(ex){
            //diciamo che sigla non è stato trovata nella cartella loghi
            console.error(ex);
            messaggioUtente("Code SRF-40 Foto extra "+ fotoExtraNome + " non trovata in " + /*pathLavorazione +*/ percorsoLoghi, "error");
            return false;
        }

    },

    /// L'indirizzo dell'attiva/disattiva di un'extra. Il codice gruppo del box dice su quali
    /// referenze cambiarla: tutte quelle del box, e non altri articoli che hanno lo stesso logo
    /// (stesso GUID), che il server senza codice poteva cambiare al posto di queste.
    indirizzoAttivaFotoExtra(guidId, attiva, records) {
        const record = (records || []).find(r => r && r.recordInTracciato && r.recordInTracciato.StatoSelezione == 1)
            || (records || []).find(r => r && r.recordInTracciato);
        const codice = record ? (record.recordInTracciato["Scatto.CodiceGruppo"] || record.recordInTracciato["Referenza.Codice"] || "") : "";
        //TASK-22d7fad2: da un derivato la richiesta lo dice, e Istanta la rifiuta.
        const idLavRec = typeof this.idLavRecDelBoxAperto === "function" ? this.idLavRecDelBoxAperto() : 0;
        return "SyncFoto/attivaDisattivaFotoExtra/" + guidId + "/" + attiva + "?codice=" + encodeURIComponent(codice) + (idLavRec > 0 ? "&idLavRec=" + idLavRec : "");
    },

    attivaDisattivaFotoExtra(guidId, tipo, nomeFoto, box, attiva, sigla = null) {
        let me = this;

        var xhr = new XMLHttpRequestClient();
        xhr.onload = (objResult, parsed) => {
            try {
                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    }
                    catch (e) {
                        messaggioUtente("Code SRF-41 Errore durante il parsing della risposta: " + e, "error");
                        return;
                    }
                }
                console.log(objResult);
                //mi dovrebbe tornare un oggetto con due parametri, esito, error
                if (!objResult.esito) {
                    messaggioUtente("Code SRF-42 Errore durante il salvataggio delle modifiche: " + objResult.error, "error");
                    return;
                }

                if (objResult.error != null && objResult.error != "") {
                    messaggioUtente("Code SRF-43 Operazione terminata con successo ma è stato registrato l'errore: " + objResult.error, "warning");
                }

                let schedaRef = this.schedeRefDati;
                //troviamo il primario
                var primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
                if (attiva) {
                    if (schedaRef != null) {
                        for (var i = 0; i < schedaRef.length; i++) {
                            var element = schedaRef[i];
                            var fotoExtraDaAttivare = element.recordInTracciato["Foto.Extra"].find(f => f.guidId == guidId);
                            if (fotoExtraDaAttivare != null) {
                                fotoExtraDaAttivare.attiva = true;
                            }
                        }
                    }
                    //cerchiamo nel box se c'è già una foto con lo stesso nomeFoto e tipo
                    var fotoExtraPresente = null;
                    for (var $box = 0; $box < box.allPageItems.length; $box++) {
                        var item = box.allPageItems[$box];
                        if (item.label.startsWith("foto_extra$" + (sigla == null ? nomeFoto : sigla) + "$tipo_" + tipo)) {
                            fotoExtraPresente = item;
                            break;
                        }
                    }

                    if (fotoExtraPresente == null) {
                        box = this.impaginaFotoExtra(nomeFoto, tipo, box, pathLavorazione, primario.recordInTracciato, sigla);
                    }
                }
                else {
                    let schedaRef = this.schedeRefDati;
                    //troviamo il primario

                    if (schedaRef != null) {
                        for (var i = 0; i < schedaRef.length; i++) {
                            var element = schedaRef[i];
                            var fotoExtraDaDisattivare = element.recordInTracciato["Foto.Extra"].find(f => f.guidId == guidId);
                            if (fotoExtraDaDisattivare != null) {
                                fotoExtraDaDisattivare.attiva = false;
                            }
                        }
                    }

                    me.eliminaFotoNelBox(nomeFoto, tipo, box, sigla);
                }

            }
            catch (e) {
                messaggioUtente("Code SRF-44 Errore generico: " + e, "error");
            }
        };

        xhr.onreadystatechange = function () {
            if (xhr.readyState == 4) {
                if (xhr.status == 200) {
                    messaggioUtente("Code SRF-45 Richiesta completata con successo", "success", false, 1);
                } else {
                }
            }
        };

        xhr.onerror = function () {
            messaggioUtente("Code SRF-46 Errore di rete", "error");
        }
        xhr.send(me.indirizzoAttivaFotoExtra(guidId, attiva, me.schedeRefDati), null, "GET");


    },

    /// Cosa dire quando Escludi o Includi di un'extra automatica e' fatto nel box ma Istanta non l'ha salvato.
    testoSceltaNonSalvata(escludi, motivo) {
        return (escludi ? "Esclusa" : "Inclusa") + " solo nel box: su Istanta non è salvata, alla prossima impaginazione torna com'era (" + motivo + ")";
    },

    escludiIncludiFotoExtraAuto(nomeFoto, attualmenteEscluso, box, row, tipo, sigla) {
        var schedaRef = this.schedeRefDati;
        let me = this;
        var primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);
        //attualmenteEscluso è un booleano ma arriva come stringa per cui va fatto prima un cast
        attualmenteEscluso = attualmenteEscluso == "true" ? true : false;
        //se l'esito è positivo cerchiamo nel box un elemento con label uguale a foto_extra$nomeFoto e lo rimuoviamo
        
        if (attualmenteEscluso) {
            
            var box = me.impaginaFotoExtra(nomeFoto, parseInt(tipo), box, pathLavorazione, primario.recordInTracciato, sigla);
            if (box == null) {
                return;
            }
        }
        else {
            for (var i = 0; i < box.allPageItems.length; i++) {
                var el = box.allPageItems[i];
                if (el.label == "foto_extra$" + sigla + "$tipo_" + tipo) {
                    boundsElementToRemove = el.geometricBounds;
                    el.remove();
                    me.segnaDifferenzeDaRifare();
                    break;
                }
            }
        }
        //Il box e' gia' cambiato: la schermata lo segue anche se il server non salva, e l'operatore sa
        //che la scelta vale solo nel box.
        var allineaAlBox = function () {
            var fotoExtra = (primario.recordInTracciato["Foto.ExtraAuto"] || []).find(f => f.sigla == sigla && f.tipo == tipo);
            if (fotoExtra != null) {
                fotoExtra.escluso = !attualmenteEscluso;
            }
            me.FotoExtraPanel(box);
        };
        var nonSalvata = function (motivo) {
            allineaAlBox();
            messaggioUtente(me.testoSceltaNonSalvata(!attualmenteEscluso, motivo), "warning", false, 8);
        };
        var xhr = new XMLHttpRequestClient();
        xhr.onload = (objResult, parsed) => {
            try {
                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    }
                    catch (e) {
                        nonSalvata("Code SRF-54 risposta non leggibile: " + e);
                        return;
                    }
                }
                console.log(objResult);
                //mi dovrebbe tornare un oggetto con due parametri, esito, error
                if (!objResult.esito) {
                    nonSalvata("Code SRF-55 " + objResult.error);
                    return;
                }

                if (objResult.error != null && objResult.error != "") {
                    messaggioUtente("Code SRF-56 Operazione terminata con successo ma è stato registrato l'errore: " + objResult.error, "warning");
                }
                //modifichiamo il colore del bottone in tomato e la scritta in escluso
                // var button = row.find("button");
                // console.log(button);
                // console.log(button.attr("id"));
                // console.log(row.attr("escluso"));
                // console.log(button.text());
                // button.text(!attualmenteEscluso ? "Includi" : "Escludi");
                // console.log(button.text());
                // row.attr("escluso", !attualmenteEscluso);
                // console.log(row.attr("escluso"));

                //cerchiamo nel primario la foto extra auto con nome uguale a nomeFoto e tipo uguale a tipo e aggiorniamo il suo stato di esclusione
                allineaAlBox();


            }
            catch (e) {
                nonSalvata("Code SRF-57 " + e);
            }
        };

        xhr.onreadystatechange = function () {
            if (xhr.readyState == 4) {
                if (xhr.status == 200) {
                    messaggioUtente("Code SRF-58 Richiesta completata con successo", "success", false, 5);
                } else {
                }
            }
        };

        xhr.onerror = function () {
            nonSalvata("Code SRF-59 errore di rete");
        }
        //recuperiamo il codice gruppo dell'elemento
        var CodiceGruppo = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1).recordInTracciato["Scatto.CodiceGruppo"];
        var formData = new FormData();
        formData.append("codiceGruppo", CodiceGruppo);
        formData.append("nomeFoto", nomeFoto);
        formData.append("idLavRec", me.idLavRecDelBoxAperto());
        xhr.send("SyncFoto/escludiIncludiFotoExtraAuto/" + !attualmenteEscluso, formData, "PUT");
        messaggioUtente("Code SRF-60 Richiesta inviata", "success", true, 3, true);
    },

    resetFotoPS() {
        $("#cambiaPS").empty();
        $("#pulsantiExtra").empty();

    },

    resetFotoExtra() {
        $("#FotoExtra").empty();
        $("#pulsantiExtra").empty();

    },

    /// TASK-6fb580d3: l'etichetta della foto scelta solo per questa lavorazione, con una piccola X
    /// che toglie il meta. La stessa in Foto P/S (sfondo scuro) e in Cambia foto (sfondo chiaro).
    /// Il clic sulla X non arriva alla scheda che la contiene, che in Cambia foto sceglierebbe la foto.
    etichettaFromMeta(sfondoChiaro, togliIlMeta) {
        const etichetta = $(`<div class="etichetta-from-meta" title="Foto scelta solo per questa lavorazione" style="
            display:inline-flex;
            align-items:center;
            height:18px;
            padding:0 3px 0 7px;
            border-radius:9px;
            border:1px solid #d9534f;
            background:${sfondoChiaro ? '#fbe9e8' : 'rgba(217, 83, 79, 0.25)'};
            color:${sfondoChiaro ? '#a33a36' : '#fff'};
            font-size:10px;
            white-space:nowrap;
        "><span>From_Meta</span><div class="etichetta-from-meta-x" title="Togli la foto della lavorazione" style="
            display:flex;
            align-items:center;
            justify-content:center;
            width:12px;
            height:12px;
            margin-left:5px;
            border-radius:50%;
            background:#d9534f;
            color:#fff;
            font-size:8px;
            line-height:8px;
            cursor:pointer;
        ">✕</div></div>`);
        etichetta.find('.etichetta-from-meta-x').on('click', function (e) {
            e.stopPropagation();
            togliIlMeta();
        });
        return etichetta;
    },

    /// TASK-6fb580d3: chiede conferma e toglie il meta della referenza; torna true se l'ha tolto.
    async chiediDiTogliereIlMeta(codice) {
        const conferma = await Modali.confirm("Rimuovere la foto associata a questa lavorazione? Sarà ripristinata la foto da archivio.");
        if (!conferma) {
            return false;
        }
        await this.eliminaMetaFoto(codice, 1);
        return true;
    },

    /// TASK-6fb580d3: la foto del meta da mostrare in Cambia foto, o null se la referenza non ne ha.
    /// Il meta non e' nell'archivio dell'articolo (a meno che non sia una sua foto scelta solo per la
    /// lavorazione): la scheda si costruisce dal record, e la foto d'archivio con lo stesso GUID
    /// esce dalle liste per non comparire due volte.
    fotoDelMetaNelCambioFoto(recordInTracciato) {
        if (recordInTracciato == null || !recordInTracciato["Foto.IsMeta"]) {
            return null;
        }
        const nome = recordInTracciato["Foto.Nome"] != null ? String(recordInTracciato["Foto.Nome"]) : "";
        if (nome === "") {
            return null;
        }
        const guid = recordInTracciato["Foto.guidid"] != null ? String(recordInTracciato["Foto.guidid"]) : "";
        return {
            Nome: nome,
            GuidId: guid,
            eLaStessaDi: function (foto) {
                return foto != null && guid !== "" && String(foto.GuidId || "") === guid;
            }
        };
    },

    async eliminaMetaFoto(codice, tipo = 1) {
        try {
            var box = this.refSelected.item;
            let me = this;
            console.log(codice);

            var nomeFotoAttuale = "";
            var FotoImpaginata = null;

            let element = null;

            if (this.schedeRefDati != null && !codice.includes(",")) { //se il codice è un gruppo stiamo passando una foto extra e non c'è bisogno di questo passaggio
                //troviamo l'elemento in datiRefInEsame con lo stesso codice
                element = this.schedeRefDati.find(f => f.recordInTracciato["Referenza.Codice"] == codice);
                if (tipo == 1) {
                    nomeFotoOld = element.recordInTracciato["Foto.Nome"];
                }

                if (element == null) {
                    messaggioUtente("Code SRF-80: Errore, dissincronia tra la referenza selezionata e quella che si sta provando a modificare", "error");
                    return;
                }
                nomeFotoAttuale = element.recordInTracciato["Foto.Nome"];

                for (var i = 0; i < box.allPageItems.length; i++) {
                    var item = box.allPageItems[i];
                    if (item.label.startsWith((pluginMiddleware.getCampo("nomeFotoPrimaria") !== null ? pluginMiddleware.getCampo("nomeFotoPrimaria") : "foto")) || item.label.startsWith((pluginMiddleware.getCampo("nomeFotoSecondaria") !== null ? pluginMiddleware.getCampo("nomeFotoSecondaria") : "foto"))) {
                        if (item.graphics.item(0).itemLink.name == nomeFotoAttuale) {
                            FotoImpaginata = item;
                            break;
                        }
                    }
                }
            }

            // var formData = new FormData();

            // formData.append("codice", codice);
            // formData.append("tipo", tipo);
            // formData.append("idLavorazione", idKitLavorazione);
            // formData.append("idRec", element != null ? element.idRec : 0);
            var idRec = element != null ? element.idRec : 0;
            messaggioUtente("RimuoviMetaFoto: Richiesta inviata", "success", true, 3, true);
            var xhr = new XMLHttpRequestClient();
            xhr.onload = async (data, parsed) => {
                try {
                    if (data.error != null && data.error != "") {
                        messaggioUtente("Code SRF-83: " + data.error, "error");
                    }
                    if (data.esito == false) {
                        return;
                    }
                    console.log("Success");
                    console.log(data);

                    if (tipo != 1) {

                        //DA DEFINIRE
                    }
                    else {

                        //box = me.placeFoto(data.nomeReale, box, FotoImpaginata, codice);
                        let result = FotoPlacer.updateFoto(data.nomeReale, box, FotoImpaginata, codice);
                        box = result.box;
                        FotoImpaginata = result.fotoRectangle;
                        //agiorniamo il nome della foto in element
                        if (element != null) {
                            element.recordInTracciato["Foto.Nome"] = data.nomeReale;
                            element.recordInTracciato["Foto.guidid"] = data.guidId;
                            element.recordInTracciato["Foto.Id"] = data.id;
                            element.recordInTracciato["Foto.IsMeta"] = false;
                            element.recordInTracciato["Foto.Hash"] = data.hash;
                        }
                        //L3: la foto in pagina e' cambiata, come negli altri cambi foto di Foto P/S (IST-631).
                        box = me.aggiornaSegnalazioniFotoDelBox(box);
                        await me.EditFotoPrimarieSecondarie(box);
                    }
                }
                catch (e) {
                    console.log(e);
                    messaggioUtente("Code SRF-81: Errore generico durante l'upload dell'immagine: " + e, "error");
                }
            }
            xhr.onreadystatechange = function () { }
            xhr.onerror = function () { }
            xhr.send("SyncFoto/RimuoviFotoDaMeta" + "/" + codice + "/" + tipo + "/" + idKitLavorazione + "/" + idRec + "/" + 0 + "?idLavRec=" + me.idLavRecDelBoxAperto(), null, "GET");
        }
        catch (e) {
            console.log(e);
            messaggioUtente("Code SRF-82: Errore generico durante l'upload dell'immagine: " + e, "error");
        }
    },

    eliminaFotoExtra(idFoto, tipo, nomeFoto, box, sigla = null) {
        //mandiamo la richiesta con xhr
        let me = this;
        let schedaRef = this.schedeRefDati;
        //troviamo il primario
        var primario = schedaRef.find(f => f.recordInTracciato.StatoSelezione == 1);

        var formData = new FormData();
        formData.append("nomeFile", nomeFoto);
        formData.append("codice", primario.recordInTracciato["Scatto.CodiceGruppo"]);
        formData.append("tipo", tipo);
        formData.append("idLavorazione", idKitLavorazione);
        formData.append("guidId", idFoto);
        //I20-1088: il record del box, perche' il meta vada tolto dalla riga di questa impaginazione.
        formData.append("idRec", me.idRecDelBoxAperto());
        formData.append("idLavRec", me.idLavRecDelBoxAperto());

        var xhr = new XMLHttpRequestClient();
        xhr.onload = (objResult, parsed) => {
            try {
                if (!parsed) {
                    try {
                        objResult = JSON.parse(objResult);
                    }
                    catch (e) {
                        messaggioUtente("Code SRF-84: Errore durante il parsing della risposta: " + e, "error");
                        return;
                    }
                }
                console.log(objResult);
                //mi dovrebbe tornare un oggetto con due parametri, esito, error
                if (!objResult.esito) {
                    messaggioUtente("Code SRF-85: Errore durante il salvataggio delle modifiche: " + objResult.error, "error");
                    return;
                }

                if (objResult.error != null && objResult.error != "") {
                    messaggioUtente("Code SRF-86: Operazione terminata con successo ma è stato registrato l'errore: " + objResult.error, "warning");
                }

                let schedaRef = this.schedeRefDati;
                //troviamo il primario

                if (schedaRef != null) {
                    for (var i = 0; i < schedaRef.length; i++) {
                        var element = schedaRef[i];
                        var fotoExtraToRemove = element.recordInTracciato["Foto.Extra"].find(f => f.guidId == idFoto);
                        if (fotoExtraToRemove != null) {
                            element.recordInTracciato["Foto.Extra"].splice(element.recordInTracciato["Foto.Extra"].indexOf(fotoExtraToRemove), 1);
                        }
                    }
                }
                //var altriBollini = [];
                me.eliminaFotoNelBox(nomeFoto, tipo, box, sigla);

                //me.FotoExtraPanel();

            }
            catch (e) {
                messaggioUtente("Code SRF-87: Errore generico durante l'eliminazione della foto extra: " + e, "error");
            }
        };

        xhr.onreadystatechange = function () {
            if (xhr.readyState == 4) {
                if (xhr.status == 200) {
                    messaggioUtente("Code SRF-88: Richiesta completata con successo", "success", false, 5);
                } else {
                    //messaggioUtente("eliminaFotoExtra: Errore durante la richiesta: " + xhr.status, "error");
                }
            }
        };

        xhr.onerror = function () {
            //messaggioUtente("eliminaFotoExtra: Errore di rete", "error");
        }

        xhr.send("SyncFoto/RimuoviFoto/" + 0, formData, "PUT");
        messaggioUtente("eliminaFotoExtra: Richiesta inviata", "success", true, 3, true);

    },

    eliminaFotoNelBox(nomeFoto, tipo, box, sigla = null) {

        if (sigla != null) {
            nomeFoto = sigla;
        }

        for (var i = 0; i < box.allPageItems.length; i++) {
            if (box.allPageItems[i].label == "foto_extra$" + nomeFoto + "$tipo_" + tipo) {
                box.allPageItems[i].remove();
                //L3: un elemento in meno nel box: le differenze si rifanno sulla schermata di edit.
                this.segnaDifferenzeDaRifare();
            }
        }

        this.FotoExtraPanel(box);
    },

    /// Fra i candidati vince sempre il psd, e a parita' di formato il piu' recente.
    scegliCandidatoFoto(fileInCartella, codiceReferenza) {
        var me = this;
        var candidati = this.candidatiPerReferenza(fileInCartella, codiceReferenza);

        if (candidati.length === 0) {
            return null;
        }

        var ordinati = candidati.slice().sort(function (a, b) {
            var psdA = me.partiDelNomeFile(a.nome).estensione === "psd";
            var psdB = me.partiDelNomeFile(b.nome).estensione === "psd";

            if (psdA !== psdB) {
                return psdA ? -1 : 1;
            }

            return (b.modificato || 0) - (a.modificato || 0);
        });

        return ordinati[0];
    },

    /// Perche' proporre il candidato invece di aprire subito lo sfoglia, oppure null se non
    /// c'e' motivo. I tre casi sono quelli chiesti dall'operatore, valutati in quest'ordine.
    ///
    /// hashLocale va calcolato solo quando il nome del candidato coincide con quello della
    /// foto del box: leggere un psd da centinaia di megabyte a ogni clic, per gli altri due
    /// casi che si decidono sui soli nomi, sarebbe un costo inutile.,

    /// Perche' proporre il candidato invece di aprire subito lo sfoglia, oppure null se non
    /// c'e' motivo. I tre casi sono quelli chiesti dall'operatore, valutati in quest'ordine.
    ///
    /// hashLocale va calcolato solo quando il nome del candidato coincide con quello della
    /// foto del box: leggere un psd da centinaia di megabyte a ogni clic, per gli altri due
    /// casi che si decidono sui soli nomi, sarebbe un costo inutile.
    motivoPropostaFoto(candidato, fotoDelBox, fotoDelServer, hashLocale) {
        if (candidato == null || typeof candidato.nome !== "string" || candidato.nome === "") {
            return null;
        }

        var elencoServer = Array.isArray(fotoDelServer) ? fotoDelServer : [];
        var nomeBox = fotoDelBox != null && fotoDelBox.nome != null ? String(fotoDelBox.nome) : "";
        var maiuscolo = function (testo) { return testo != null ? String(testo).toUpperCase() : ""; };

        //Uno: stesso nome, ma il file in cartella non e' piu' quello impaginato.
        if (nomeBox !== "" && candidato.nome === nomeBox && hashLocale != null && hashLocale !== "") {
            var hashBox = fotoDelBox.hash;
            if (hashBox != null && hashBox !== "" && maiuscolo(hashBox) !== maiuscolo(hashLocale)) {
                return "hashDiverso";
            }
        }

        //Due: il server non conosce questa foto, o il box non ne ha nessuna, ma in cartella c'e'.
        var conosciutaDalServer = nomeBox !== "" && elencoServer.some(function (foto) {
            return foto != null && String(foto.nome) === nomeBox;
        });

        if (nomeBox === "" || !conosciutaDalServer) {
            return "nonSulServer";
        }

        //Tre: in cartella c'e' il psd, sul server no.
        //
        //A fermare la proposta e' solo il psd della stessa foto, non un psd qualsiasi: un altro
        //scatto della stessa referenza salvato in psd non c'entra nulla con quello che
        //l'operatore sta sostituendo, e bloccherebbe la proposta proprio quando serve.
        if (this.partiDelNomeFile(candidato.nome).estensione === "psd") {
            var radiceBox = this.partiDelNomeFile(nomeBox).base.toUpperCase();
            //I20-1015: dentro la callback this non e' la scheda. In schedaRef.js si usava il nome
            //del modulo, che in questo file non c'e'.
            var me = this;
            var psdGiaSulServer = elencoServer.some(function (foto) {
                if (foto == null) {
                    return false;
                }
                var parti = me.partiDelNomeFile(foto.nome);
                return parti.estensione === "psd" && parti.base.toUpperCase() === radiceBox;
            });

            if (!psdGiaSulServer) {
                return "psdSoloInCartella";
            }
        }

        return null;
    },

    /// I20-980: il file della cartella Links che potrebbe essere la foto cercata, proposto
    /// all'operatore prima di aprire lo sfoglia.
    ///
    /// Torna lo stesso oggetto che tornerebbe la scelta dal dialogo, cosi' chi lo riceve non
    /// distingue fra una foto confermata qui e una scelta a mano. Torna null quando non c'e'
    /// niente da proporre, quando l'operatore risponde di no, e ogni volta che qualcosa va
    /// storto: in tutti quei casi si apre lo sfoglia, che e' la strada di sempre.,

    /// I20-980: il file della cartella Links che potrebbe essere la foto cercata, proposto
    /// all'operatore prima di aprire lo sfoglia.
    ///
    /// Torna lo stesso oggetto che tornerebbe la scelta dal dialogo, cosi' chi lo riceve non
    /// distingue fra una foto confermata qui e una scelta a mano. Torna null quando non c'e'
    /// niente da proporre, quando l'operatore risponde di no, e ogni volta che qualcosa va
    /// storto: in tutti quei casi si apre lo sfoglia, che e' la strada di sempre.
    async fotoDaProporreDallaCartella(codiceReferenza, fotoDelBox, fotoDelServer) {
        try {
            var urlCartella = this.urlDiPercorso(percorsoLinks);
            if (urlCartella == null) {
                return null;
            }

            var cartella = await fs2.getEntryWithUrl(urlCartella);
            var voci = await cartella.getEntries();
            var fileInCartella = [];

            for (var i = 0; i < voci.length; i++) {
                var voce = voci[i];
                if (!voce.isFile) {
                    continue;
                }

                var quando = 0;
                var quanto = 0;
                try {
                    var dati = await voce.getMetadata();
                    quando = dati != null && dati.dateModified != null ? new Date(dati.dateModified).getTime() : 0;
                    quanto = dati != null && dati.size != null ? dati.size : 0;
                }
                catch (e) {
                    //Senza metadati il file resta candidato, semplicemente non vince per data.
                }

                fileInCartella.push({ nome: voce.name, modificato: quando, dimensione: quanto, voce: voce });
            }

            var candidato = this.scegliCandidatoFoto(fileInCartella, codiceReferenza);
            if (candidato == null) {
                return null;
            }

            var nomeBox = fotoDelBox != null && fotoDelBox.nome != null ? String(fotoDelBox.nome) : "";
            var contenuto = null;
            var hashLocale = null;

            //Il file si legge solo quando serve l'hash, cioe' quando il nome coincide: negli
            //altri casi la decisione si prende sui soli nomi e un psd grosso non va letto.
            if (candidato.nome === nomeBox) {
                contenuto = await candidato.voce.read({ format: uxp.storage.formats.binary });
                hashLocale = scaricamentoFoto.md5ArrayBuffer(new Uint8Array(contenuto));
            }

            var motivo = this.motivoPropostaFoto(candidato, fotoDelBox, fotoDelServer, hashLocale);
            if (motivo == null) {
                return null;
            }

            if (contenuto == null) {
                contenuto = await candidato.voce.read({ format: uxp.storage.formats.binary });
            }

            var conferma = await Modali.confirm(
                this.riquadroPropostaFoto(candidato, contenuto, motivo));

            if (!conferma) {
                return null;
            }

            return {
                nomeFile: candidato.nome,
                file: contenuto,
                filePath: candidato.voce.nativePath
            };
        }
        catch (e) {
            //Nessun intoppo qui deve impedire di caricare una foto a mano.
            console.log("Proposta della foto dalla cartella non riuscita: " + e);
            return null;
        }
    },

    /// Il contenuto del riquadro di proposta: la domanda, cosa si e' trovato e perche'.
    ///
    /// L'anteprima si mostra solo per i formati che il pannello sa disegnare. Un psd non lo
    /// sa disegnare, e proprio il psd e' il formato a cui diamo la precedenza: in quel caso
    /// si mostrano nome, dimensione e data, che sono cio' che serve per riconoscerlo.,

    /// Il contenuto del riquadro di proposta: la domanda, cosa si e' trovato e perche'.
    ///
    /// L'anteprima si mostra solo per i formati che il pannello sa disegnare. Un psd non lo
    /// sa disegnare, e proprio il psd e' il formato a cui diamo la precedenza: in quel caso
    /// si mostrano nome, dimensione e data, che sono cio' che serve per riconoscerlo.
    riquadroPropostaFoto(candidato, contenuto, motivo) {
        var spiegazioni = {
            hashDiverso: "Nella cartella di lavorazione c'e' un file con lo stesso nome, ma diverso da quello impaginato.",
            nonSulServer: "Questa foto non risulta su Istanta, ma nella cartella di lavorazione c'e'.",
            psdSoloInCartella: "Nella cartella di lavorazione c'e' il psd, su Istanta no."
        };

        var tipo = this.tipoAnteprimaDi(candidato.nome);

        var riquadro = $('<div style="display:flex; flex-direction:column; align-items:center; gap:8px; text-align:center;"></div>');
        riquadro.append($('<h3 style="margin:0;">E\' questa la foto che stai cercando?</h3>'));
        riquadro.append($('<div style="font-size:11px;"></div>').text(spiegazioni[motivo] || ""));

        //Un psd non si disegna, ma la miniatura che si porta dentro si': e' una JPEG.
        var daMostrare = contenuto;
        if (tipo == null && this.partiDelNomeFile(candidato.nome).estensione === "psd") {
            var miniatura = this.anteprimaDaPsd(contenuto);
            if (miniatura != null) {
                daMostrare = miniatura;
                tipo = "image/jpeg";
            }
        }

        var immagine = null;
        if (tipo != null) {
            try {
                var url = URL.createObjectURL(new Blob([daMostrare], { type: tipo }));
                immagine = $('<img style="max-width:180px; max-height:180px; border:1px solid #ddd;">').attr("src", url);
            }
            catch (e) {
                console.log("Anteprima non costruita: " + e);
            }
        }

        //Un riquadro vuoto sembrerebbe un guasto: meglio dire perche' non c'e' l'immagine.
        riquadro.append(immagine != null ? immagine : $('<div style="min-width:120px; min-height:80px; display:flex; align-items:center; justify-content:center; padding:10px; border:1px dashed #bbb; background:#f8f8f8; color:#777; font-size:11px;"></div>')
            .text(this.testoAnteprimaNonDisponibile(candidato.nome)));

        var descrizione = candidato.nome;
        if (candidato.dimensione) {
            descrizione += "  " + Math.round(candidato.dimensione / 1024) + " KB";
        }
        if (candidato.modificato) {
            descrizione += "  " + new Date(candidato.modificato).toLocaleString();
        }
        riquadro.append($('<div style="font-size:11px; font-weight:bold; word-break:break-all;"></div>').text(descrizione));

        return riquadro;
    },

    /// I20-980: da dove deve aprirsi il dialogo quando si carica una foto nuova.
    ///
    /// Si punta al file della foto attuale dentro la cartella Links della lavorazione, cosi'
    /// chi sostituisce una foto non deve piu' cercarla a mano. Senza il nome si punta alla
    /// sola cartella, e senza cartella non si punta a niente: il dialogo si apre come prima.
    ///
    /// Il separatore si deduce dal percorso ricevuto, perche' su Windows arriva con le barre
    /// rovesciate e su Mac con quelle dritte, e quello di troppo in fondo va tolto.,

    /// I20-980: da dove deve aprirsi il dialogo quando si carica una foto nuova.
    ///
    /// Si punta al file della foto attuale dentro la cartella Links della lavorazione, cosi'
    /// chi sostituisce una foto non deve piu' cercarla a mano. Senza il nome si punta alla
    /// sola cartella, e senza cartella non si punta a niente: il dialogo si apre come prima.
    ///
    /// Il separatore si deduce dal percorso ricevuto, perche' su Windows arriva con le barre
    /// rovesciate e su Mac con quelle dritte, e quello di troppo in fondo va tolto.
    percorsoDiPartenzaPerFoto(cartellaLinks, nomeFoto) {
        var cartella = typeof cartellaLinks === "string" ? cartellaLinks.trim() : "";
        if (cartella === "") {
            return null;
        }

        var separatore = cartella.indexOf("\\") >= 0 ? "\\" : "/";
        var base = cartella.replace(/[\\/]+$/, "");
        if (base === "") {
            base = separatore;
        }

        var nome = typeof nomeFoto === "string" ? nomeFoto.trim() : "";
        if (nome === "") {
            return base;
        }

        return base === separatore ? base + nome : base + separatore + nome;
    },

    /// Lo stesso percorso in forma di URL, che e' quello che il file system di UXP accetta.
    /// Un percorso di Windows diventa file:///C:/..., uno di Mac file:///Utenti/...,

    stessoNomeFoto(nomeA, nomeB) {
        if (nomeA == null || nomeB == null) {
            return false;
        }

        return String(nomeA) === String(nomeB);
    },

    fotoInContestoLavorazione(item, area, canale) {
        if (item == null) {
            return false;
        }

        const itemArea = item.Area != null ? item.Area : "";
        const itemCanale = item.Canale != null ? item.Canale : "";
        const areaCorrente = area != null ? area : "";
        const canaleCorrente = canale != null ? canale : "";

        const areaOk = itemArea === "" || itemArea === areaCorrente;
        const canaleOk = itemCanale === "" || itemCanale === canaleCorrente;

        return areaOk && canaleOk;
    },

    getContestoFotoText(item) {
        if (item == null) {
            return "Globale";
        }

        const hasArea = item.Area != null && item.Area !== "";
        const hasCanale = item.Canale != null && item.Canale !== "";

        if (!hasArea && !hasCanale) {
            return "Globale";
        }
        if (hasArea && hasCanale) {
            return item.Canale + " " + item.Area;
        }
        if (hasCanale) {
            return item.Canale;
        }
        if (hasArea) {
            return item.Area;
        }

        return "Globale";
    },

    getRiscontriFotoConNome(nomeFoto, fotoList, area, canale, nomeFotoAttuale) {
        const lista = Array.isArray(fotoList) ? fotoList : [];
        const riscontri = lista.filter(item => item != null && this.stessoNomeFoto(item.Nome, nomeFoto));

        if (
            this.stessoNomeFoto(nomeFoto, nomeFotoAttuale) &&
            !riscontri.some(item => this.fotoInContestoLavorazione(item, area, canale))
        ) {
            riscontri.push({
                Nome: nomeFotoAttuale,
                Area: area,
                Canale: canale,
                Attiva: true
            });
        }

        return riscontri;
    },

    buildMessaggioRiscontriFoto(nomeFoto, riscontri, area, canale) {
        const me = this;
        const contesti = [];
        const includeContestoAttuale = riscontri.some(item => me.fotoInContestoLavorazione(item, area, canale));

        riscontri.forEach(function (item) {
            const contesto = me.getContestoFotoText(item);
            if (!contesti.includes(contesto)) {
                contesti.push(contesto);
            }
        });

        const contestiText = contesti.length > 0 ? contesti.join(", ") : "Globale";
        const prefisso = includeContestoAttuale ? "Nelle lavorazioni" : "Anche nelle lavorazioni";

        return "" +
            "<div style='display:flex; flex-direction:column; gap:10px; width:100%; color:#111; font-size:14px; line-height:1.35;'>" +
            "  <div>Un'immagine con il nome <b>" + me.escapeHtml(nomeFoto) + "</b> è già presente.</div>" +
            "  <div>" + prefisso + ": <b>" + me.escapeHtml(contestiText) + "</b> verrà sostituita l'immagine se si procede alla sostituzione.</div>" +
            "  <div>Scegli se sostituire l'immagine esistente o mantenere entrambe.</div>" +
            "</div>";
    },

    /// Guid della foto di una ref del box, per la miniatura del modal noRender.
    guidFotoDiRef(codRef) {
        var schedaRef = this.schedeRefDati || [];
        var voce = schedaRef.find(f => f.recordInTracciato["Referenza.Codice"] == codRef);
        return voce != null && voce.recordInTracciato["Foto.guidid"] ? voce.recordInTracciato["Foto.guidid"] : "";
    },

    /// I20-978: nascondere o rimettere una foto cambia quante ne restano da mostrare, e la
    /// loro disposizione nel box va rifatta. Si propone, non si esegue d'ufficio: il fix foto
    /// muove gli elementi, e chi sta lavorando deve poter dire di no.
    async proponiFixFotoSeServe() {
        var box = this.refSelected != null ? this.refSelected.item : null;

        if (box == null || !NoRenderElementi.proporreFixFoto(this.statoFotoAllApertura, this.elementiNoRenderDelBox)) {
            return;
        }

        //Quello appena salvato diventa il nuovo punto di partenza: se l'operatore rifiuta e
        //poi risalva senza toccare le foto, non gli si ripropone la stessa cosa.
        this.statoFotoAllApertura = NoRenderElementi.statoDelleFoto(this.elementiNoRenderDelBox);

        try {
            //I20-1205: le foto ancora visibili si contano dal documento, dove il noRender e' gia' applicato.
            await this.proponiFixFoto(box, "Le foto mostrate nel box sono cambiate. Applicare il Fix Foto automatico?");
        }
        catch (ex) {
            console.error(ex);
            messaggioUtente("Code SRF-55 Fix Foto non applicato: " + ex, "error");
        }
    },

    /// Riporta sui record in memoria quanto appena salvato. La reimpaginazione impagina a
    /// partire da schedeRefDati, che non viene ricaricata dal server: senza questo passaggio
    /// un elemento appena messo in noRender tornerebbe visibile alla prima reimpaginazione.,

    tipiFotoExtra: [{ val: 2, nome: "Bollini" }, { val: 3, nome: "Loghi" }, { val: 4, nome: "Foto ambientate" }, { val: 5, nome: "Sfondo" }],

    //I20-978: com'erano le foto quando il modal si e' aperto, per sapere al salvataggio se
    //qualcosa e' cambiato e vale la pena proporre il fix foto.
    statoFotoAllApertura: null,
    //I20-980: indirizzo della miniatura estratta da un psd, da liberare alla scelta successiva.,

    /// I20-980: il nome di un file diviso in radice ed estensione, quest'ultima in minuscolo.
    partiDelNomeFile(nome) {
        var testo = typeof nome === "string" ? nome.trim() : "";
        var punto = testo.lastIndexOf(".");

        if (punto <= 0) {
            return { base: testo, estensione: "" };
        }

        return { base: testo.substring(0, punto), estensione: testo.substring(punto + 1).toLowerCase() };
    },

    /// I20-980: il tipo con cui il pannello sa disegnare questo file, oppure null se non lo sa
    /// disegnare affatto. Un psd e' il caso che capita: il webview non lo rende, e i psd sono
    /// proprio i file a cui diamo la precedenza.,

    /// I file della cartella che possono essere la foto di questa referenza: il nome comincia
    /// con il suo codice, seguito da un separatore.
    ///
    /// Il separatore non e' un dettaglio: senza, il codice 6119227 pescherebbe anche
    /// 61192271_1.psd, che e' un altro articolo, e proporremmo la foto sbagliata.
    candidatiPerReferenza(fileInCartella, codiceReferenza) {
        var codice = codiceReferenza != null ? String(codiceReferenza).trim() : "";
        var elenco = Array.isArray(fileInCartella) ? fileInCartella : [];

        if (codice === "") {
            return [];
        }

        return elenco.filter(function (file) {
            if (file == null || typeof file.nome !== "string" || file.nome.indexOf(codice) !== 0) {
                return false;
            }

            var seguito = file.nome.charAt(codice.length);
            //Fine del nome, estensione o separatore: tutto tranne un'altra cifra.
            return seguito === "" || !/[0-9]/.test(seguito);
        });
    },

    /// Fra i candidati vince sempre il psd, e a parita' di formato il piu' recente.,

    async richiediMetodoUploadDaRiscontri(nomeFoto, fotoList, area, canale, nomeFotoAttuale) {
        const riscontri = this.getRiscontriFotoConNome(nomeFoto, fotoList, area, canale, nomeFotoAttuale);

        if (riscontri.length === 0) {
            return {
                result: true,
                hiddenVal: 0
            };
        }

        var loadingText = $("#loadingPanel").find("h1").text();
        hideLoading();
        const messageHtml = this.buildMessaggioRiscontriFoto(nomeFoto, riscontri, area, canale);
        const res = await this.scegliSostituisciOMantieni(messageHtml);
        showLoading(loadingText);

        return res;
    },

    /// Lo stesso percorso in forma di URL, che e' quello che il file system di UXP accetta.
    /// Un percorso di Windows diventa file:///C:/..., uno di Mac file:///Utenti/...
    urlDiPercorso(percorso) {
        if (typeof percorso !== "string" || percorso.trim() === "") {
            return null;
        }

        var pulito = percorso.trim().replace(/\\/g, "/");
        if (pulito.indexOf("file:") === 0) {
            return pulito;
        }

        return pulito.charAt(0) === "/" ? "file://" + pulito : "file:///" + pulito;
    },

    /// La cartella che contiene il percorso, per ripiegarci quando il file non c'e' piu'.,

    /// I20-980: il tipo con cui il pannello sa disegnare questo file, oppure null se non lo sa
    /// disegnare affatto. Un psd e' il caso che capita: il webview non lo rende, e i psd sono
    /// proprio i file a cui diamo la precedenza.
    tipoAnteprimaDi(nome) {
        var mostrabili = {
            jpg: "image/jpeg",
            jpeg: "image/jpeg",
            png: "image/png",
            webp: "image/webp",
            gif: "image/gif"
        };

        var estensione = this.partiDelNomeFile(nome).estensione;
        return mostrabili[estensione] != null ? mostrabili[estensione] : null;
    },

    /// I20-980: la miniatura che un psd si porta dentro, in byte JPEG, oppure null.
    ///
    /// Il pannello non sa disegnare un psd, ma Photoshop dentro al file ci salva gia' una
    /// piccola JPEG della composizione finale, e quella si puo' mostrare.
    ///
    /// Struttura del file: firma 8BPS, intestazione di 26 byte, blocco del colore (lunghezza
    /// piu' dati), blocco delle risorse (lunghezza piu' voci). Ogni voce comincia con 8BIM,
    /// ha un identificativo, un nome in stile Pascal portato a lunghezza pari e i dati, anche
    /// quelli portati a lunghezza pari. La risorsa 1036 e' la miniatura: 28 byte che la
    /// descrivono e poi la JPEG vera.
    ///
    /// Si legge solo la 1036 e non la 1033, che e' la miniatura delle versioni antiche con
    /// rosso e blu invertiti: mostrarla darebbe una foto dai colori sbagliati.
    ///
    /// La miniatura c'e' se il file e' stato salvato con l'anteprima. Quando manca si torna
    /// null e resta il riquadro che lo dice.,

    /// I20-980: la miniatura che un psd si porta dentro, in byte JPEG, oppure null.
    ///
    /// Il pannello non sa disegnare un psd, ma Photoshop dentro al file ci salva gia' una
    /// piccola JPEG della composizione finale, e quella si puo' mostrare.
    ///
    /// Struttura del file: firma 8BPS, intestazione di 26 byte, blocco del colore (lunghezza
    /// piu' dati), blocco delle risorse (lunghezza piu' voci). Ogni voce comincia con 8BIM,
    /// ha un identificativo, un nome in stile Pascal portato a lunghezza pari e i dati, anche
    /// quelli portati a lunghezza pari. La risorsa 1036 e' la miniatura: 28 byte che la
    /// descrivono e poi la JPEG vera.
    ///
    /// Si legge solo la 1036 e non la 1033, che e' la miniatura delle versioni antiche con
    /// rosso e blu invertiti: mostrarla darebbe una foto dai colori sbagliati.
    ///
    /// La miniatura c'e' se il file e' stato salvato con l'anteprima. Quando manca si torna
    /// null e resta il riquadro che lo dice.
    anteprimaDaPsd(byte) {
        try {
            var dati = byte instanceof Uint8Array ? byte : new Uint8Array(byte);

            //Firma 8BPS.
            if (dati.length < 30 || dati[0] !== 0x38 || dati[1] !== 0x42 || dati[2] !== 0x50 || dati[3] !== 0x53) {
                return null;
            }

            var leggi32 = function (posizione) {
                return (dati[posizione] * 16777216) + (dati[posizione + 1] * 65536) +
                    (dati[posizione + 2] * 256) + dati[posizione + 3];
            };
            var leggi16 = function (posizione) {
                return (dati[posizione] * 256) + dati[posizione + 1];
            };

            var posizione = 26;
            posizione += 4 + leggi32(posizione);

            var fineRisorse = posizione + 4 + leggi32(posizione);
            posizione += 4;

            while (posizione + 12 <= fineRisorse && posizione + 12 <= dati.length) {
                //8BIM: fuori sincrono non si prosegue a tentoni.
                if (dati[posizione] !== 0x38 || dati[posizione + 1] !== 0x42 ||
                    dati[posizione + 2] !== 0x49 || dati[posizione + 3] !== 0x4D) {
                    return null;
                }

                var identificativo = leggi16(posizione + 4);

                var posizioneNome = posizione + 6;
                var saltoNome = 1 + dati[posizioneNome];
                if (saltoNome % 2 !== 0) {
                    saltoNome++;
                }

                var posizioneDimensione = posizioneNome + saltoNome;
                var dimensione = leggi32(posizioneDimensione);
                var posizioneDati = posizioneDimensione + 4;

                if (identificativo === 1036) {
                    if (dimensione <= 28 || posizioneDati + dimensione > dati.length) {
                        return null;
                    }
                    return dati.slice(posizioneDati + 28, posizioneDati + dimensione);
                }

                posizione = posizioneDati + dimensione + (dimensione % 2);
            }

            return null;
        }
        catch (e) {
            console.log("Miniatura del psd non leggibile: " + e);
            return null;
        }
    },

    /// Cosa scrivere al posto dell'immagine quando non si puo' mostrare.,

    /// Cosa scrivere al posto dell'immagine quando non si puo' mostrare.
    testoAnteprimaNonDisponibile(nome) {
        var estensione = this.partiDelNomeFile(nome).estensione;
        return estensione === ""
            ? "Anteprima non disponibile"
            : "Anteprima non disponibile per i file " + estensione.toUpperCase();
    },

    /// I20-980: mostra l'anteprima del file scelto, oppure dice perche' non c'e'. Un riquadro
    /// vuoto, o peggio un'immagine rotta, sembrerebbe un guasto del Plugin.,

    /// I20-980: mostra l'anteprima del file scelto, oppure dice perche' non c'e'. Un riquadro
    /// vuoto, o peggio un'immagine rotta, sembrerebbe un guasto del Plugin.
    mostraAnteprimaCaricamento(nomeFile, url, contenuto) {
        //L'indirizzo della miniatura estratta dal psd si butta a ogni scelta nuova: e' roba
        //che vive in memoria finche' qualcuno non la libera.
        if (this.urlAnteprimaPsd) {
            try { URL.revokeObjectURL(this.urlAnteprimaPsd); } catch (e) { }
            this.urlAnteprimaPsd = null;
        }

        var daMostrare = this.tipoAnteprimaDi(nomeFile) != null ? url : null;

        if (daMostrare == null && contenuto != null &&
            this.partiDelNomeFile(nomeFile).estensione === "psd") {
            var miniatura = this.anteprimaDaPsd(contenuto);
            if (miniatura != null) {
                try {
                    this.urlAnteprimaPsd = URL.createObjectURL(new Blob([miniatura], { type: "image/jpeg" }));
                    daMostrare = this.urlAnteprimaPsd;
                }
                catch (e) {
                    console.log("Miniatura del psd non mostrabile: " + e);
                }
            }
        }

        if (daMostrare) {
            $('#imgPreviewUploadFoto').attr('src', daMostrare).show();
            $('#txtAnteprimaNonDisponibile').hide().text('');
            return;
        }

        $('#imgPreviewUploadFoto').attr('src', '').hide();
        $('#txtAnteprimaNonDisponibile').text(this.testoAnteprimaNonDisponibile(nomeFile)).show();
    },

    /// I file della cartella che possono essere la foto di questa referenza: il nome comincia
    /// con il suo codice, seguito da un separatore.
    ///
    /// Il separatore non e' un dettaglio: senza, il codice 6119227 pescherebbe anche
    /// 61192271_1.psd, che e' un altro articolo, e proporremmo la foto sbagliata.,

    /* ---------- I20-1304: la foto P/S del box portata su Istanta ---------- */

    /// Le differenze di una foto primaria o secondaria che l'operatore ha cambiato nel box: lo stesso
    /// nome con un file diverso, o una foto del box che il dato non ha. Il box e' giusto, e' il dato di
    /// Istanta che va aggiornato. Le diciture sono quelle della preanalisi (confronti.js).
    FOTO_DEL_BOX_DA_PORTARE: ["foto non corrispondente nel box:", "foto in più nel box:",
        "è stata caricata una nuova versione di questa foto sul server:"],

    /// Testi dell'azione, per la finestra delle differenze e per Foto P/S.
    TESTI_FOTO_DEL_BOX: {
        pulsante: "Aggiorna Istanta con la foto del box",
        suggerimento: "Il box non cambia: la foto che sta nel box diventa quella di Istanta, solo per questa lavorazione o per tutte",
        domanda: "Aggiorno la foto di Istanta con quella del box solo per questa lavorazione o per tutte?",
        domandaPerTutte: "Aggiorno la foto di Istanta con quella del box per tutte?",
        domandaSoloLavorazione: "Aggiorno la foto di Istanta con quella del box solo per questa lavorazione?",
        fotoDellArchivio: "È la foto dell'archivio della referenza: si sceglie, senza caricarla di nuovo.",
        //TASK-dc0c0350: Istanta rinomina da solo la foto solo per la lavorazione.
        //I20-1307: dal box sempre, anche con un nome libero, se non si salva in archivio.
        rinominaSoloLavorazione: "Solo per questa lavorazione, senza «Salva in archivio», la foto del box si chiamerà {nome}_soloLavorazione_ con un numero, e il riquadro si ricollega a quel file.",
        soloLavorazione: "Solo per questa lavorazione",
        perTutte: "Per tutte",
        //I20-1307: la casella, che vale con «Solo per questa lavorazione».
        salvaInArchivio: "Salva in archivio: con «Solo per questa lavorazione» la foto entra anche nell'archivio di Istanta, ma non diventa quella in uso e le prossime impaginazioni non la useranno.",
        archivioNoDerivato: "Da un box derivato la foto non si salva in archivio.",
        //I20-1307: la foto va in archivio e c'e' gia' una foto con lo stesso nome e un contenuto diverso.
        domandaOmonima: "Nell'archivio c'è già una foto chiamata {nome} con un contenuto diverso: la sovrascrivo o la mantengo?",
        spiegaSovrascrivi: "Sovrascrivi: il file dell'archivio diventa quello del box, anche per le lavorazioni che usano questa foto. Il box resta com'è.",
        spiegaMantieni: "Mantieni: la foto dell'archivio resta com'è e quella del box entra come {radice}_ con un numero; il riquadro si ricollega a quel file, senza spostarsi né cambiare.",
        sovrascrivi: "Sovrascrivi",
        mantieni: "Mantieni"
    },

    /// Se la differenza si risolve portando su Istanta la foto del box. Non il segnaposto della foto
    /// non trovata: non e' una foto da caricare.
    portaFotoDelBoxSuIstanta(diff) {
        if (diff == null || diff.difference == null || diff.label == null || String(diff.label).trim() === "") {
            return false;
        }
        const testo = String(diff.difference);
        if (!this.FOTO_DEL_BOX_DA_PORTARE.some(inizio => testo.startsWith(inizio))) {
            return false;
        }
        const segnaposto = typeof pluginMiddleware !== "undefined" && pluginMiddleware != null
            && typeof pluginMiddleware.eSegnapostoFoto === "function" && pluginMiddleware.eSegnapostoFoto(String(diff.label));
        return !segnaposto;
    },

    /// Se una referenza della scheda e' fra quelle che il box mostra: primaria (1) o secondaria (2).
    /// Le altre del gruppo (3) non vanno nel box, e la loro foto non e' attesa.
    referenzaSelezionata(element) {
        const stato = element != null && element.recordInTracciato != null ? Number(element.recordInTracciato.StatoSelezione) : NaN;
        return stato === 1 || stato === 2;
    },

    /// La referenza della scheda a cui appartiene un riquadro foto, dalla sua label, o null.
    referenzaDelRiquadroFoto(label, schedeRefDati) {
        const schede = Array.isArray(schedeRefDati) ? schedeRefDati.filter(r => r != null && r.recordInTracciato != null) : [];
        const codice = this.codiceDelRiquadroFoto(label, schede.map(r => r.recordInTracciato["Referenza.Codice"]));
        return codice != null ? (schede.find(r => String(r.recordInTracciato["Referenza.Codice"]) === codice) || null) : null;
    },

    /// Nella finestra delle differenze: l'azione si offre solo se la foto sta nel riquadro di una
    /// referenza selezionata. Una foto in piu' nel riquadro di una referenza non selezionata non e' una
    /// foto da aggiornare ma una selezione da correggere, e per quella c'e' «Vai a Foto P/S».
    offreFotoDelBoxSuIstanta(diff) {
        if (!this.portaFotoDelBoxSuIstanta(diff)) {
            return false;
        }
        try {
            const riquadro = this.riquadroDellaFotoCollegata(String(diff.label));
            return riquadro != null && this.referenzaSelezionata(this.referenzaDelRiquadroFoto(riquadro.label, this.schedeRefDati));
        }
        catch (e) {
            return false;
        }
    },

    /// La referenza di un riquadro foto, dalla sua label (immagine$<codice>... o foto_secondaria$<codice>...),
    /// fra i codici della scheda. Una scheda di una sola referenza la da' anche se la label non la porta.
    /// Null se non si capisce.
    codiceDelRiquadroFoto(label, codiciDellaScheda) {
        const codici = (Array.isArray(codiciDellaScheda) ? codiciDellaScheda : []).map(c => String(c));
        const parti = label == null ? [] : String(label).split("$");
        const dallaLabel = parti.length > 1 ? String(parti[1]).trim() : "";
        if (dallaLabel !== "" && codici.includes(dallaLabel)) {
            return dallaLabel;
        }
        return codici.length === 1 ? codici[0] : null;
    },

    /// Se una foto con quel nome c'e' gia' nell'archivio della referenza, senza distinguere le
    /// maiuscole come fa Istanta (RegistroFotoArticolo.NomeGiaInArchivio).
    nomeGiaInArchivio(nomeFile, fotoInArchivio) {
        const nome = nomeFile == null ? "" : String(nomeFile).trim().toLowerCase();
        if (nome === "") {
            return false;
        }
        return (Array.isArray(fotoInArchivio) ? fotoInArchivio : []).some(f => {
            const altro = f != null ? (f.Nome != null ? f.Nome : f.NomeReale) : null;
            return altro != null && String(altro).trim().toLowerCase() === nome;
        });
    },

    /// La foto dell'archivio uguale al file del box: stesso nome, senza distinguere le maiuscole,
    /// e stessa impronta md5. Vuol dire che l'agenzia ha messo nel box una foto dell'archivio cosi'
    /// com'e': non c'e' niente da caricare, basta sceglierla. Null se non c'e'.
    /// I20-1307: contano solo nome e impronta, non se la foto e' attiva. Una foto salvata in archivio
    /// senza uso e' disattiva: scartarla faceva dire «contenuto diverso» a un file identico.
    fotoDellArchivioUgualeAlBox(nomeFile, hashDelBox, fotoInArchivio) {
        const nome = nomeFile == null ? "" : String(nomeFile).trim().toLowerCase();
        const hash = hashDelBox == null ? "" : String(hashDelBox).trim().toUpperCase();
        if (nome === "" || hash === "") {
            return null;
        }
        return (Array.isArray(fotoInArchivio) ? fotoInArchivio : []).find(f => {
            if (f == null) {
                return false;
            }
            const altro = f.Nome != null ? f.Nome : f.NomeReale;
            const impronta = f.Hash || f.hash || f.FileHash || f.fileHash;
            return altro != null && String(altro).trim().toLowerCase() === nome
                && impronta != null && String(impronta).trim().toUpperCase() === hash;
        }) || null;
    },

    /// Quali risposte si possono dare. Solo per questa lavorazione si puo' sempre: con il nome di una
    /// foto dell'archivio Istanta rinomina la foto in nome_soloLavorazione_N (TASK-dc0c0350). Da un box
    /// derivato, o quando il cliente cambia solo per la lavorazione la foto della lista
    /// (ambitoDelCambioFoto), non si cambia per tutte.
    /// Restituisce { soloLavorazione, perTutte, motivi }: motivi spiega le risposte che mancano.
    sceltePerFotoDelBox(ambito) {
        const motivi = [];
        const soloLavorazione = true;
        let perTutte = true;
        if (ambito != null && ambito.soloLavorazione === true) {
            perTutte = false;
            motivi.push(ambito.avviso != null && ambito.avviso !== "" ? String(ambito.avviso) : "La foto si cambia solo per questa lavorazione.");
        }
        return { soloLavorazione: soloLavorazione, perTutte: perTutte, motivi: motivi };
    },

    /// Il titolo del dialogo: chiede solo le risposte che offre.
    domandaFotoDelBox(scelte) {
        const testi = this.TESTI_FOTO_DEL_BOX;
        if (scelte.soloLavorazione && scelte.perTutte) {
            return testi.domanda;
        }
        return scelte.perTutte ? testi.domandaPerTutte : testi.domandaSoloLavorazione;
    },

    /// I campi della richiesta a SyncFoto/updateImmagineEsistente per la foto dell'archivio messa nel
    /// box, come quelli di Cambia foto quando si sceglie una foto dall'elenco (updateImmagineEsistente),
    /// con l'ambito Globale.
    campiFotoEsistenteDelBox(p) {
        return {
            Codice: p.codice,
            scopeArea: "",
            scopeCanale: "",
            tracciatoArea: p.tracciatoArea,
            tracciatoCanale: p.tracciatoCanale,
            Id: p.id,
            validaSoloPerLavorazione: p.soloLavorazione === true ? "true" : "false",
            nomeFotoTracciato: p.nomeFotoTracciato == null ? "" : p.nomeFotoTracciato,
            idLavorazione: p.idLavorazione,
            propaga: p.propaga === true ? "true" : "false",
            idRec: p.idRec != null ? p.idRec : 0,
            idLavRec: p.idLavRec != null ? p.idLavRec : 0
        };
    },

    /// I campi della richiesta a SyncFoto/updateFotoFromIndd, come quelli di Cambia foto (updateImmagine),
    /// senza il file. Per tutte e' l'ambito Globale: con una foto omonima in archivio la si sostituisce
    /// (uploadMethod 1), altrimenti nasce una foto nuova (0); solo per la lavorazione e' 3.
    /// I20-1307: solo per la lavorazione senza «Salva in archivio» (metodo 3) Istanta la rinomina
    /// sempre con _soloLavorazione_. Con «Salva in archivio» la foto va in archivio senza diventare
    /// quella in uso (salvaInArchivioSenzaUso), come per tutte nel resto; con un'omonima, p.omonima dice
    /// se sovrascriverla (1) o mantenerla (2, la foto del box prende un nome nuovo).
    campiFotoDelBoxSuIstanta(p) {
        const salvaInArchivio = p.soloLavorazione === true && p.salvaInArchivio === true;
        const soloLavorazione = p.soloLavorazione === true && !salvaInArchivio;
        return {
            nomeFile: p.nomeFile,
            codice: p.codice,
            tipo: 1,
            area: null,
            canale: null,
            tracciatoCanale: p.tracciatoCanale,
            tracciatoArea: p.tracciatoArea,
            idLavorazione: p.idLavorazione,
            uploadMethod: soloLavorazione ? 3 : (p.nomeInArchivio === true ? (p.omonima === "mantieni" ? 2 : 1) : 0),
            nomeFileOld: p.nomeFileOld == null ? "" : p.nomeFileOld,
            idRec: p.idRec != null ? p.idRec : 0,
            idLavRec: p.idLavRec != null ? p.idLavRec : 0,
            nomeFotoTracciato: p.nomeFotoTracciato == null ? "" : p.nomeFotoTracciato,
            rinominaSoloLavorazioneSempre: soloLavorazione ? "true" : "false",
            salvaInArchivioSenzaUso: salvaInArchivio ? "true" : "false"
        };
    },

    /// I20-1307: se la foto del box va nell'archivio (per tutte, o con «Salva in archivio») e
    /// l'archivio ha gia' una foto con quel nome e un altro contenuto, si chiede se sovrascriverla o
    /// mantenerla. Restituisce "sovrascrivi", "mantieni", oppure null se l'operatore annulla.
    async chiediOmonimaInArchivio(nomeFile) {
        const testi = this.TESTI_FOTO_DEL_BOX;
        const estensione = nomeFile.lastIndexOf(".") > 0 ? nomeFile.substring(nomeFile.lastIndexOf(".")) : "";
        const domanda = $('<div></div>');
        domanda.append($('<h3 style="margin-top:0;"></h3>').text(testi.domandaOmonima.replace("{nome}", nomeFile)));
        domanda.append($('<p></p>').text(testi.spiegaSovrascrivi));
        domanda.append($('<p></p>').text(testi.spiegaMantieni.replace("{radice}", nomeFile.substring(0, nomeFile.length - estensione.length))));
        const risposta = await Modali.confirmCustom(domanda, testi.sovrascrivi, "sovrascrivi", testi.mantieni, "mantieni");
        if (risposta == null || risposta.result !== true) {
            return null;
        }
        return risposta.hiddenVal === "mantieni" ? "mantieni" : "sovrascrivi";
    },

    /// I20-1307: una richiesta dell'azione al server, con il file (sendFiles) o senza (PUT). Restituisce
    /// la risposta, oppure null dopo aver avvisato l'operatore con codiceErrore.
    richiestaFotoDelBox(servizio, formData, conFile, codiceErrore) {
        return new Promise(resolve => {
            const xhr = new XMLHttpRequestClient();
            xhr.onload = async (data, parsed) => {
                if (typeof data === "string" && parsed !== true) {
                    try {
                        data = JSON.parse(data);
                    }
                    catch (e) {
                        data = { error: data };
                    }
                }
                if (data == null || (data.error != null && data.error != "")) {
                    messaggioUtente("Code " + codiceErrore + " Foto non aggiornata su Istanta: " + (data != null ? data.error : ""), "error");
                    resolve(null);
                    return;
                }
                resolve(data.esito == false ? null : data);
            };
            xhr.onreadystatechange = function () { };
            xhr.onerror = function () {
                messaggioUtente("Code SRF-176 Errore di rete: foto non aggiornata su Istanta", "error");
                resolve(null);
            };
            if (conFile) {
                xhr.sendFiles(servizio, formData);
            }
            else {
                xhr.send(servizio, formData, "PUT");
            }
        });
    },

    /// Le foto dell'archivio della referenza (SchedaArticolo/getAllFotoByCodice), o null se non si
    /// leggono: getFotoData con un errore di rete non richiama, per questo l'attesa ha un limite.
    fotoInArchivioDellaReferenza(codice) {
        return new Promise(resolve => {
            let finito = false;
            const fine = valore => {
                if (!finito) {
                    finito = true;
                    resolve(valore);
                }
            };
            setTimeout(() => fine(null), 20000);
            try {
                ReperimentoFoto.getFotoData(codice, objResult => {
                    try {
                        const lista = objResult != null ? JSON.parse(objResult.result) : null;
                        fine(Array.isArray(lista) ? lista : null);
                    }
                    catch (e) {
                        fine(null);
                    }
                });
            }
            catch (e) {
                fine(null);
            }
        });
    },

    /// TASK-dc0c0350: ricollega il riquadro al file in percorso, identico per contenuto a quello di
    /// prima: il riquadro resta dov'e' e com'e'. Come ricollegaAllImmagineDelServer, relink vuole l'URL
    /// file://. Vero se ricollegato.
    ricollegaRiquadroAlFile(link, percorso) {
        try {
            link.relink(this.urlDiPercorso(percorso));
            link.update();
            return true;
        }
        catch (e) {
            console.error("Code SRF-179 Ricollegamento del riquadro a " + percorso + " non riuscito: " + e);
            return false;
        }
    },

    /// «Aggiorna Istanta con la foto del box»: il file collegato al riquadro del box va su Istanta per la
    /// referenza del riquadro, solo per questa lavorazione o per tutte, come risponde l'operatore. Il
    /// box non si reimpagina: se il collegamento era da aggiornare (il file nei Links sostituito) lo si
    /// aggiorna, cosi' il box mostra il file caricato. Se Istanta rinomina la foto solo per la
    /// lavorazione (nome_soloLavorazione_N, TASK-dc0c0350) il file si scrive nei Links col nome nuovo e
    /// il riquadro si ricollega a quello. I20-1307: solo per la lavorazione la casella «Salva in
    /// archivio» mette la foto anche in archivio, non in uso, e poi la sceglie per la lavorazione; con
    /// un'omonima diversa in archivio si chiede se sovrascriverla o mantenerla (nome nuovo, riquadro
    /// ricollegato). Poi la scheda si riscarica, e le
    /// differenze della foto non ci sono piu', anche per le secondarie. nomeFile e' il nome della foto
    /// nel box (la label della differenza). Vero se la foto e' stata caricata.
    async aggiornaIstantaConFotoDelBox(nomeFile, dopoAzione = null) {
        const me = this;
        const riquadro = me.riquadroDellaFotoCollegata(nomeFile);
        if (riquadro == null) {
            messaggioUtente("Code SRF-170 Nel box non c'e' un riquadro con la foto " + nomeFile, "warning", false, 6);
            return false;
        }
        const link = riquadro.graphics.item(0).itemLink;
        if (link.status.toString() == "LINK_MISSING") {
            messaggioUtente("Code SRF-171 La foto " + nomeFile + " ha il collegamento rotto: ricollegala prima di portarla su Istanta", "warning", false, 6);
            return false;
        }
        const schedaRef = Array.isArray(me.schedeRefDati) ? me.schedeRefDati : [];
        const element = me.referenzaDelRiquadroFoto(riquadro.label, schedaRef);
        if (element == null) {
            messaggioUtente("Code SRF-172 Non si capisce a quale referenza appartiene la foto " + nomeFile, "warning", false, 6);
            return false;
        }
        const codice = String(element.recordInTracciato["Referenza.Codice"]);
        if (!me.referenzaSelezionata(element)) {
            messaggioUtente("Code SRF-178 La foto " + nomeFile + " sta nel riquadro di " + codice + ", che non e' fra le referenze selezionate del box: correggi la selezione da Foto P/S", "warning", false, 8);
            return false;
        }

        //Il file del box si legge subito: la sua impronta dice se e' una foto dell'archivio cosi' com'e'.
        let contenuto;
        try {
            const entry = await require("uxp").storage.localFileSystem.getEntryWithUrl("file://" + link.filePath);
            contenuto = await entry.read({ format: require("uxp").storage.formats.binary });
        }
        catch (e) {
            messaggioUtente("Code SRF-174 File della foto " + nomeFile + " non letto: " + (e && e.message ? e.message : e), "error");
            return false;
        }

        showLoading("Controllo dell'archivio della referenza...");
        let fotoInArchivio;
        try {
            fotoInArchivio = await me.fotoInArchivioDellaReferenza(codice);
        }
        finally {
            hideLoading();
        }
        if (fotoInArchivio == null) {
            messaggioUtente("Code SRF-173 Archivio della referenza " + codice + " non letto: riprova", "error");
            return false;
        }
        const nomeInArchivio = me.nomeGiaInArchivio(nomeFile, fotoInArchivio);
        const fotoUguale = nomeInArchivio
            ? me.fotoDellArchivioUgualeAlBox(nomeFile, scaricamentoFoto.md5ArrayBuffer(new Uint8Array(contenuto)), fotoInArchivio)
            : null;
        const ambito = me.ambitoDelCambioFoto(element.recordInTracciato,
            typeof pluginMiddleware !== "undefined" && pluginMiddleware != null ? pluginMiddleware.getFotoDaTracciato() : null,
            me.idLavRecDelBoxAperto());
        const scelte = me.sceltePerFotoDelBox(ambito);
        const testi = me.TESTI_FOTO_DEL_BOX;
        if (!scelte.soloLavorazione && !scelte.perTutte) {
            await Modali.popup(testi.pulsante, "La foto " + nomeFile + " non si può portare su Istanta da qui.<br>" + scelte.motivi.join("<br>"));
            return false;
        }

        const domanda = $('<div></div>');
        domanda.append($('<h3 style="margin-top:0;"></h3>').text(me.domandaFotoDelBox(scelte)));
        domanda.append($('<p></p>').text("Foto del box: " + nomeFile + " (referenza " + codice + "). Il box resta com'è."));
        if (fotoUguale != null) {
            domanda.append($('<p></p>').text(testi.fotoDellArchivio));
        }
        else if (scelte.soloLavorazione) {
            const estensione = nomeFile.lastIndexOf(".") > 0 ? nomeFile.substring(nomeFile.lastIndexOf(".")) : "";
            domanda.append($('<p></p>').text(testi.rinominaSoloLavorazione.replace("{nome}", nomeFile.substring(0, nomeFile.length - estensione.length))));
        }
        scelte.motivi.forEach(m => domanda.append($('<p style="color:#b35c00;"></p>').text(m)));
        //I20-1307: «Salva in archivio», per la foto che l'archivio non ha cosi' com'e'. Non da un box
        //derivato: Istanta rifiuta di caricarne le foto in archivio.
        const derivato = Number(me.idLavRecDelBoxAperto()) > 0;
        //In UXP il riferimento tenuto all'input non ne riflette la spunta (prop("checked") resta
        //undefined, vedi boxDerivati.js), e alla risposta la finestra e' gia' tolta: la spunta si
        //registra dall'evento change, mentre l'operatore la cambia.
        let spuntaSalvaInArchivio = false;
        if (fotoUguale == null && scelte.soloLavorazione) {
            if (derivato) {
                domanda.append($('<p style="color:#b35c00;"></p>').text(testi.archivioNoDerivato));
            }
            else {
                const casella = $('<input type="checkbox" style="vertical-align: middle; margin: 0 6px 0 0;">');
                casella.on("change", function (evento) {
                    const elemento = evento != null && evento.target != null ? evento.target : this;
                    spuntaSalvaInArchivio = elemento != null && elemento.checked === true;
                });
                const riga = $('<label style="display: block; margin-top: 8px;"></label>');
                riga.append(casella);
                riga.append($('<span></span>').text(testi.salvaInArchivio));
                domanda.append(riga);
            }
        }
        const risposta = scelte.soloLavorazione && scelte.perTutte
            ? await Modali.confirmCustom(domanda, testi.soloLavorazione, "lavorazione", testi.perTutte, "tutte")
            : await Modali.confirmCustom(domanda, scelte.soloLavorazione ? testi.soloLavorazione : testi.perTutte, scelte.soloLavorazione ? "lavorazione" : "tutte");
        if (risposta == null || risposta.result !== true) {
            return false;
        }
        const soloLavorazione = risposta.hiddenVal === "lavorazione";
        const salvaInArchivio = soloLavorazione && spuntaSalvaInArchivio === true;
        //I20-1307: la foto va in archivio con un'omonima diversa: sovrascriverla o mantenerla.
        let omonima = null;
        if (fotoUguale == null && nomeInArchivio && (!soloLavorazione || salvaInArchivio)) {
            omonima = await me.chiediOmonimaInArchivio(nomeFile);
            if (omonima == null) {
                return false;
            }
        }
        const tracciatoCanale = ficoProcess.getCanaleLavorazioneCorrente().sigla;
        const tracciatoArea = ficoProcess.getAreaLavorazioneCorrente().sigla;

        let campi;
        let servizio;
        if (fotoUguale != null) {
            //La foto c'e' gia': la si sceglie come fa Cambia foto con una foto dell'elenco.
            campi = me.campiFotoEsistenteDelBox({
                codice: codice,
                id: fotoUguale.Id,
                soloLavorazione: soloLavorazione,
                propaga: !me.fotoInContestoLavorazione(fotoUguale, tracciatoArea, tracciatoCanale),
                tracciatoCanale: tracciatoCanale,
                tracciatoArea: tracciatoArea,
                idLavorazione: idKitLavorazione,
                idRec: me.idRecDelBoxAperto(),
                idLavRec: me.idLavRecDelBoxAperto(),
                nomeFotoTracciato: me.nomeFotoDellaLista(element)
            });
            servizio = "SyncFoto/updateImmagineEsistente/0";
        }
        else {
            campi = me.campiFotoDelBoxSuIstanta({
                nomeFile: nomeFile,
                codice: codice,
                soloLavorazione: soloLavorazione,
                salvaInArchivio: salvaInArchivio,
                omonima: omonima,
                nomeInArchivio: nomeInArchivio,
                nomeFileOld: element.recordInTracciato["Foto.Nome"],
                tracciatoCanale: tracciatoCanale,
                tracciatoArea: tracciatoArea,
                idLavorazione: idKitLavorazione,
                idRec: element.idRec,
                idLavRec: me.idLavRecDelBoxAperto(),
                nomeFotoTracciato: me.nomeFotoDellaLista(element)
            });
            servizio = "SyncFoto/updateFotoFromIndd/0";
        }
        const formData = new FormData();
        Object.keys(campi).forEach(k => formData.append(k, campi[k]));
        if (fotoUguale == null) {
            formData.append("file", contenuto);
        }

        showLoading("Aggiornamento della foto su Istanta...");
        indesignEvents.setBusy(true);
        let schedaRiscaricata = false;
        let caricata = null;
        try {
            caricata = await me.richiestaFotoDelBox(servizio, formData, fotoUguale == null, "SRF-175");
            if (caricata == null) {
                return false;
            }
            //I20-1307: con «Salva in archivio» la foto e' in archivio, non in uso: per questa lavorazione
            //la si sceglie come fa Cambia foto con una foto dell'elenco.
            if (salvaInArchivio) {
                const idArchiviata = caricata.id != null ? caricata.id : caricata.Id;
                const scelta = new FormData();
                const campiScelta = me.campiFotoEsistenteDelBox({
                    codice: codice,
                    id: idArchiviata,
                    soloLavorazione: true,
                    propaga: false,
                    tracciatoCanale: tracciatoCanale,
                    tracciatoArea: tracciatoArea,
                    idLavorazione: idKitLavorazione,
                    idRec: me.idRecDelBoxAperto(),
                    idLavRec: me.idLavRecDelBoxAperto(),
                    nomeFotoTracciato: me.nomeFotoDellaLista(element)
                });
                Object.keys(campiScelta).forEach(k => scelta.append(k, campiScelta[k]));
                const sceltaFatta = idArchiviata != null
                    ? await me.richiestaFotoDelBox("SyncFoto/updateImmagineEsistente/0", scelta, false, "SRF-180")
                    : null;
                if (sceltaFatta == null) {
                    messaggioUtente("Code SRF-180 La foto " + (caricata.nomeReale || nomeFile) + " è nell'archivio di Istanta, ma non è stata impostata per questa lavorazione: sceglila da Cambia foto", "warning", false, 10);
                    return false;
                }
            }

            //La cartella Links deve avere il file che Istanta ora conosce, anche se il box lo prende
            //da un'altra cartella.
            const nomeReale = caricata.nomeReale || nomeFile;
            //TASK-dc0c0350: Istanta ha rinominato la foto solo per la lavorazione (nome_soloLavorazione_N).
            //I20-1307: o l'ha mantenuta accanto all'omonima dell'archivio con un nome nuovo (nome_N).
            const rinominata = nomeReale !== nomeFile;
            let copiata = false;
            if (rinominata || me.cartellaDiPercorso(String(link.filePath)) !== me.cartellaDiPercorso(percorsoLinks + nomeReale)) {
                try {
                    await ReperimentoFoto.scriviFileInCartella(contenuto, percorsoLinks, nomeReale);
                    copiata = true;
                }
                catch (e) {
                    console.log("I20-1304 Copia della foto del box nei Links non riuscita: " + e);
                }
            }
            if (rinominata) {
                //Il riquadro resta dov'e' e com'e': cambia solo il file a cui punta, quello col nome nuovo.
                if (!copiata || !me.ricollegaRiquadroAlFile(link, percorsoLinks + nomeReale)) {
                    messaggioUtente("Code SRF-179 Foto aggiornata su Istanta come " + nomeReale + ", ma il riquadro non si e' ricollegato: ricollegalo a " + nomeReale + " nella cartella Links", "warning", false, 8);
                }
            }
            else if (link.status.toString() == "LINK_OUT_OF_DATE") {
                link.update();
            }
            const codiceGruppo = schedaRef.length > 0 ? schedaRef[0].recordInTracciato["Scatto.CodiceGruppo"] : codice;
            schedaRiscaricata = await me.ricaricaDatiScheda(codiceGruppo, me.idRecDelBoxAperto(), me.idLavRecDelBoxAperto());
            if (!schedaRiscaricata) {
                messaggioUtente("Code SRF-177 Foto aggiornata su Istanta, ma la scheda non si e' riscaricata: riaprila per vedere il dato aggiornato", "warning", false, 6);
            }
            else {
                //L3: il nome della foto nel dato e' cambiato. La foto in pagina pero' non l'ha appena
                //impaginata il Plugin: la PSD-01 si toglie se non vale piu', ma non se ne aggiungono.
                me.aggiornaSegnalazioniFotoDelBox(me.refSelected != null ? me.refSelected.item : null, { soloTogliere: true });
            }
        }
        finally {
            hideLoading();
            indesignEvents.setBusy(false);
        }
        if (schedaRiscaricata) {
            //L3: il dato sul server e' cambiato: il Report Integrita' ricontrolla la riga del box.
            await me.avvisaReportDelBoxDellaScheda(null);
        }
        console.log("I20-1304 Foto del box " + nomeFile + " portata su Istanta per " + codice + (soloLavorazione ? ", solo per questa lavorazione" : ", per tutte")
            + (salvaInArchivio ? ", salvata in archivio" : "") + (omonima != null ? ", omonima: " + omonima : "")
            + (caricata.nomeReale && caricata.nomeReale !== nomeFile ? " come " + caricata.nomeReale : "")
            + (fotoUguale != null ? " (scelta la foto dell'archivio " + fotoUguale.Id + ")" : " (uploadMethod " + campi.uploadMethod + ")"));
        messaggioUtente("Foto " + nomeFile + " aggiornata su Istanta " + (soloLavorazione ? "per questa lavorazione" : "per tutte")
            + (salvaInArchivio ? " e salvata in archivio" : ""), "success", false, 5);
        if (typeof dopoAzione === "function") {
            await dopoAzione();
        }
        return true;
    },

    /// Il pulsante dell'azione per una riga di Foto P/S: porta su Istanta la foto nomeFile del box e
    /// ridisegna Foto P/S.
    pulsanteFotoDelBoxSuIstanta(nomeFile) {
        const me = this;
        const pulsante = $('<button type="button" class="fotoDelBoxSuIstanta"></button>').text(me.TESTI_FOTO_DEL_BOX.pulsante);
        pulsante.attr("title", me.TESTI_FOTO_DEL_BOX.suggerimento);
        pulsante.css({ "margin-top": "4px", "font-size": "12px" });
        pulsante.on("click", async function () {
            pulsante.prop("disabled", true);
            try {
                await me.aggiornaIstantaConFotoDelBox(nomeFile, async function () {
                    if (me.refSelected != null && me.refSelected.item != null && me.refSelected.item.isValid) {
                        await me.EditFotoPrimarieSecondarie(me.refSelected.item);
                    }
                });
            }
            finally {
                pulsante.prop("disabled", false);
            }
        });
        return pulsante;
    },

    /// In Foto P/S, la foto che il box ha per la referenza codice al posto di quella del dato: il
    /// riquadro con quel codice nella label e un altro file, con il collegamento non rotto. Null se non c'e'.
    fotoDelBoxAlPostoDelDato(listFotoImpaginate, codice, nomeDato) {
        const trovata = (Array.isArray(listFotoImpaginate) ? listFotoImpaginate : []).find(f => f != null && f.rectangle != null
            && !f.missing && f.imgName != null && f.imgName != nomeDato
            && String(String(f.rectangle.label).split("$")[1] || "").trim() === String(codice));
        return trovata != null ? trovata.imgName : null;
    },
};

module.exports = schedaFoto;
