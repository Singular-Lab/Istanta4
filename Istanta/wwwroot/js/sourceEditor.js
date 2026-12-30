class ExternalSourceEditor {

    //TASK-65cf0dd0: opzioni, facoltative, per un secondo editor nella stessa pagina (la sezione del
    //traduttore aree/canali): editorId e' il contenitore dell'editor, contenitoreAvvisi dove va l'avviso
    //del file mancante, azioneSalva la chiamata del controller. Senza, tutto resta come prima.
    constructor(opzioni = null) {
        this.opzioni = Object.assign({ editorId: 'editor', contenitoreAvvisi: 'contentSource', azioneSalva: 'salvaSourceJsonCode' }, opzioni || {});
        this.editorInstance = null;
        this.editorContainer = null;
        this.sourceUri = null;
        this.initialized = false;
        //I20-1269: un testo da mostrare al posto del file (lo schema generato dalla sezione Excel)
        this.valoreIniziale = null;

        require.config({ paths: { vs: 'https://unpkg.com/monaco-editor@latest/min/vs' } });

    }

    init(sourceUri) {

        showLoading();

        if (this.initialized) {
            console.warn("ExternalSourceEditor already initialized");
            return;
        }

        this.initialized = true;

        this.sourceUri = sourceUri;//
        this.editorContainer = document.getElementById(this.opzioni.editorId);

        this.editorContainer.style.display = 'block';
        let me = this;  

        let rndVersion = Math.floor(Math.random() * 999999);
        $.getJSON('/' + getWebAppRootFolder() + 'external_source' + exPathCustom + '/' + this.sourceUri + '.json?v1.' + rndVersion, function (data) {

            let val = me.valoreIniziale != null ? me.valoreIniziale : JSON.stringify(data);
            console.log(val);
            require(['vs/editor/editor.main'], function () {
                me.editorInstance = monaco.editor.create(me.editorContainer, {
                    value: val,
                    language: 'json',
                    theme: 'vs-dark',
                    autoIndent: true
                });

                console.log("Editor creato");
                console.log(me.editorInstance);
                console.log(me.editorInstance.getValue());

                setInterval(function () {
                    me.editorInstance.getAction("editor.action.formatDocument").run();
                    hideLoading();
                }, 1000);

            });


        }).fail(function (jqxhr, textStatus, error) {
            $("#" + me.opzioni.contenitoreAvvisi).append('<div class="alert alert-warning" role="alert"><strong>Attenzione</strong>: Nessuna file ' + me.sourceUri + ' trovato</div>');
            console.error('Errore nel caricamento del file:', textStatus, error);
            hideLoading();
            // qui puoi gestire il caso in cui il file non esista o dia errore
        });

        
    }

    //I20-1269: mette nell'editor un testo che non viene dal file, senza salvarlo: se l'editor c'e' gia'
    //lo sostituisce, altrimenti init lo usera' al posto del file. Si salva, come sempre, con save.
    impostaValore(testo) {
        this.valoreIniziale = testo;
        if (this.editorInstance != null) {
            this.editorInstance.setValue(testo);
        }
    }

    //I20-1136: alTermine, facoltativo, riceve l'esito del salvataggio ({ esito, error }) per chi lo
    //deve mostrare o ricaricare la pagina. Senza, tutto resta come prima: l'esito va in console.
    //TASK-141f1746: extra, facoltativo, aggiunge campi alla richiesta (la Mappa stili passa la versione).
    save(scope, alTermine = null, extra = null)
    {
        const model = this.editorInstance.getModel();
        let markers = monaco.editor.getModelMarkers({ resource: model.uri });

        if (markers.length == 0)
        {
            showLoading();

            let rawValue = this.editorInstance.getValue();
            let jsonObject = JSON.parse(rawValue); // verifica validità
            let minifiedJson = JSON.stringify(jsonObject); // minifica


            //Valido
            //si puo procedere con il salvataggio

            Call.doWithLargePayload(scope, this.opzioni.azioneSalva, "PUT", Object.assign({ jsoncode: minifiedJson, origin: this.sourceUri }, extra || {}), this,
                function (result, sender) {
                    if (result.esito) {
                        console.log("Salvataggio effettuato con successo");
                    }
                    else
                    {
                        console.error(result);
                    }

                    hideLoading();

                    if (typeof alTermine === "function") {
                        alTermine(result);
                    }
                }
            );
            //
        }
        else
        {
            //I20-1136: con errori nell'editor non si salva, e chi aspetta l'esito lo deve sapere.
            if (typeof alTermine === "function") {
                alTermine({ esito: false, error: "Il sorgente contiene errori: correggili prima di salvare." });
            }
        }

    }

}