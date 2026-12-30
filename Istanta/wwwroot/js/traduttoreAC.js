/* traduttoreAC.js
   TASK-65cf0dd0: la sezione del traduttore aree/canali (SourceTraduttoreAC.json) nella pagina
   Aree/Canali, sotto la tabella delle combinazioni. All'importazione di un tracciato il traduttore
   porta area e canale scritti dal cliente nelle sigle di Istanta (oggi lo usa Edro21, ma e' del core).

   - Visual: le righe in una tabella, una colonna per ogni campo che compare nelle righe;
   - Source: il JSON nell'editor di sempre (sourceEditor.js), salvato con ACPV/salvaTraduttoreAC;
   - file mancante: un avviso e il pulsante che lo crea vuoto (ACPV/creaTraduttoreAC).

   Uso:  new SezioneTraduttoreAC('visualACPVDopoCombinazioni').monta();   */

class SezioneTraduttoreAC {

    constructor(contenitoreId) {
        this.contenitoreId = contenitoreId;
        this.editor = null;
    }

    /* ---------- parti pure, provate in tests/istanta-web/traduttoreAC.test.js ---------- */

    static esc(v) {
        return String(v === null || v === undefined ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    static url() {
        const rnd = Math.floor(Math.random() * 999999);
        return '/' + getWebAppRootFolder() + 'external_source' + exPathCustom
             + '/SourceTraduttoreAC.json?v1.' + rnd;
    }

    /** I campi delle righe, nell'ordine in cui compaiono per la prima volta. */
    static colonne(righe) {
        const viste = [];
        (righe || []).forEach(function (r) {
            if (r && typeof r === 'object' && !Array.isArray(r)) {
                Object.keys(r).forEach(function (k) {
                    if (viste.indexOf(k) < 0) { viste.push(k); }
                });
            }
        });
        return viste;
    }

    static valore(v) {
        if (v === null || v === undefined) { return ''; }
        return typeof v === 'object' ? JSON.stringify(v) : String(v);
    }

    static htmlVisual(righe) {
        const E = SezioneTraduttoreAC.esc;
        if (!Array.isArray(righe)) {
            return '<div class="alert alert-warning" role="alert">Il traduttore non è un elenco di righe: '
                 + 'correggilo dalla scheda <strong>Source</strong>.</div>';
        }
        if (righe.length === 0) {
            return '<p class="text-muted fst-italic mb-0">Il traduttore non ha ancora righe: '
                 + 'aggiungile dalla scheda <strong>Source</strong>.</p>';
        }
        const col = SezioneTraduttoreAC.colonne(righe);
        let h = '<p class="text-muted mb-2" style="font-size:.85rem;">' + righe.length
              + (righe.length === 1 ? ' riga' : ' righe') + '</p>'
              + '<div class="table-responsive" style="max-height:420px; overflow-y:auto;">'
              + '<table class="table table-sm table-striped align-middle mb-0"><thead><tr>';
        col.forEach(function (c) { h += '<th>' + E(c) + '</th>'; });
        h += '</tr></thead><tbody>';
        righe.forEach(function (r) {
            h += '<tr>';
            col.forEach(function (c) {
                h += '<td>' + E(SezioneTraduttoreAC.valore(r && r[c])) + '</td>';
            });
            h += '</tr>';
        });
        return h + '</tbody></table></div>';
    }

    static htmlMancante() {
        return '<div class="alert alert-warning" role="alert">'
             + '<strong>Il traduttore aree/canali non è presente</strong> per questo cliente: '
             + 'il file <code>SourceTraduttoreAC.json</code> non esiste nella sua cartella.<br>'
             + '<small>Crealo vuoto per compilarlo dalla scheda Source.</small>'
             + '<div class="mt-2"><button type="button" class="btn btn-primary btn-sm" data-traduttore="crea">'
             + 'Crea il file</button></div></div>';
    }

    static htmlSezione() {
        return '<div class="border rounded p-3 mt-3 mb-4">'
             + '<h5 class="mb-1">Traduttore aree/canali <small class="text-muted fw-normal" style="font-size:.8rem;">SourceTraduttoreAC.json</small></h5>'
             + '<p class="text-muted mb-2" style="font-size:.85rem;">All\'importazione di un tracciato traduce l\'area e il canale '
             + 'scritti dal cliente nelle sigle di area e canale di Istanta.</p>'
             + '<div data-traduttore="corpo"></div></div>';
    }

    static htmlViste() {
        return '<div class="btn-group btn-group-sm mb-2">'
             + '<a href="#" class="btn btn-outline-primary active" data-traduttore="menuVisual">Visual</a>'
             + '<a href="#" class="btn btn-outline-primary" data-traduttore="menuSource">Source</a></div>'
             + '<div data-traduttore="esito"></div>'
             + '<div data-traduttore="visual"></div>'
             + '<div id="traduttoreACSource" data-traduttore="source" style="display:none;">'
             + '<div class="mb-2" style="text-align:right;"><button type="button" class="btn btn-primary btn-sm" data-traduttore="salva">Salva</button></div>'
             + '<div id="editorTraduttoreAC" style="height:420px;"></div></div>';
    }

    static htmlEsito(esito) {
        if (esito && esito.esito) {
            return '<div class="alert alert-success py-2" role="alert">Traduttore salvato: vale dalla prossima importazione.</div>';
        }
        const motivo = esito && esito.error && esito.error !== 'unknown' ? esito.error : 'il server non ha risposto.';
        return '<div class="alert alert-warning py-2" role="alert"><strong>Non salvato</strong>: '
             + SezioneTraduttoreAC.esc(motivo) + '</div>';
    }

    /* ---------- montaggio nella pagina ---------- */

    parte(nome) {
        return $('#' + this.contenitoreId).find('[data-traduttore="' + nome + '"]');
    }

    monta() {
        const me = this;
        const c = $('#' + me.contenitoreId);
        if (c.length === 0) { return; }
        c.html(SezioneTraduttoreAC.htmlSezione());
        me.parte('corpo').html('<div class="text-muted py-2">Caricamento…</div>');

        $.ajax({ dataType: 'json', url: SezioneTraduttoreAC.url() })
            .done(function (righe) { me.mostraViste(righe); })
            .fail(function (xhr) {
                if (xhr && xhr.status === 404) {
                    me.parte('corpo').html(SezioneTraduttoreAC.htmlMancante());
                    me.parte('crea').on('click', function () { me.crea(); });
                } else {
                    me.parte('corpo').html('<div class="alert alert-warning" role="alert">'
                        + 'Il traduttore aree/canali non si legge (' + SezioneTraduttoreAC.esc(xhr ? xhr.status : '?')
                        + '): se il JSON è rovinato va corretto sul server.</div>');
                }
            });
    }

    mostraViste(righe) {
        const me = this;
        me.parte('corpo').html(SezioneTraduttoreAC.htmlViste());
        me.parte('visual').html(SezioneTraduttoreAC.htmlVisual(righe));
        me.parte('menuVisual').on('click', function (e) { e.preventDefault(); me.vista('visual'); });
        me.parte('menuSource').on('click', function (e) { e.preventDefault(); me.vista('source'); });
        me.parte('salva').on('click', function () { me.salva(); });
    }

    vista(quale) {
        const source = quale === 'source';
        this.parte('visual').toggle(!source);
        this.parte('source').toggle(source);
        this.parte('menuVisual').toggleClass('active', !source);
        this.parte('menuSource').toggleClass('active', source);
        if (source && this.editor === null) {
            this.editor = new ExternalSourceEditor({
                editorId: 'editorTraduttoreAC',
                contenitoreAvvisi: 'traduttoreACSource',
                azioneSalva: 'salvaTraduttoreAC'
            });
            this.editor.init('SourceTraduttoreAC');
        }
    }

    crea() {
        const me = this;
        Call.doWithLargePayload('ACPV', 'creaTraduttoreAC', 'PUT', {}, me, function (res) {
            if (res && res.esito) {
                me.editor = null;
                me.monta();
            } else {
                alert((res && res.error && res.error !== 'unknown') ? res.error : 'Non è stato possibile creare il file.');
            }
        });
    }

    salva() {
        const me = this;
        if (me.editor === null) { return; }
        me.editor.save('ACPV', function (esito) {
            me.parte('esito').html(SezioneTraduttoreAC.htmlEsito(esito));
            if (esito && esito.esito) {
                $.ajax({ dataType: 'json', url: SezioneTraduttoreAC.url() })
                    .done(function (righe) { me.parte('visual').html(SezioneTraduttoreAC.htmlVisual(righe)); });
            }
        });
    }
}

//Per i test sotto Node; nel browser module non c'e' e non cambia niente.
if (typeof module !== 'undefined' && module.exports) {
    module.exports = SezioneTraduttoreAC;
}
