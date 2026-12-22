using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-626: nell'editor del volantino un pulsante passa da una pagina alla volta alle pagine affiancate
/// (la copertina da sola, poi 2|3, 4|5), per tutti i clienti. Si parte da una pagina sola e la scelta la
/// ricorda il browser; passando alle affiancate il pannello delle pagine si chiude e si riapre sopra
/// l'impaginato. Con due fogli «la pagina di adesso» è quella su cui si preme il mouse. Nel menabò
/// avanzato le coppie seguono l'ordine del piano, le frecce vanno di coppia in coppia, la barra parla
/// dell'ultima pagina cliccata e una referenza si trascina sull'altra pagina della coppia. Tutto sta nel
/// browser: si controllano Views/Volantini/Dettaglio.cshtml e wwwroot/js/timone.js.
/// </summary>
public class TimonePagineAffiancateTests
{
    private static string Leggi(params string[] percorso) =>
        File.ReadAllText(Path.Combine(new[] { RadiceApplicazione() }.Concat(percorso).ToArray())).Replace("\r\n", "\n");

    private static string Editor() => Leggi("Views", "Volantini", "Dettaglio.cshtml");
    private static string Timone() => Leggi("wwwroot", "js", "timone.js");

    private static string Funzione(string sorgente, string firma, string chiusura = "\n    }\n")
    {
        int inizio = sorgente.IndexOf(firma, StringComparison.Ordinal);
        Assert.True(inizio >= 0, $"«{firma}» non trovata: il test va aggiornato");
        int fine = sorgente.IndexOf(chiusura, inizio, StringComparison.Ordinal);
        Assert.True(fine > inizio, $"fine di «{firma}» non trovata");
        return sorgente.Substring(inizio, fine - inizio);
    }

    [Fact]
    public void L_editor_ha_il_pulsante_accanto_allo_zoom_e_parte_da_una_pagina_sola()
    {
        string v = Editor();
        int fit = v.IndexOf("id=\"zoomFit\"", StringComparison.Ordinal);
        int bottone = v.IndexOf("id=\"vistaAffiancata\"", StringComparison.Ordinal);
        Assert.True(fit >= 0 && bottone > fit, "il pulsante sta nella zona dello zoom, dopo «adatta»");
        Assert.Contains("<div class=\"vista_pagine_did\" id=\"vistaAffiancataDid\">singola</div>", v);
        // la scelta la ricorda il browser, e si accende solo se era stata scelta
        Assert.Contains("var CHIAVE_AFFIANCATE = 'c4_pagine_affiancate';", v);
        Assert.Contains("if (daUtente) { try { localStorage.setItem(CHIAVE_AFFIANCATE, si ? '1' : '0'); } catch (e) { } }", v);
        Assert.Contains("if (ricordata === '1') impostaAffiancate(true, false);", v);
    }

    [Fact]
    public void La_copertina_sta_da_sola_e_poi_le_pagine_vanno_a_coppie()
    {
        string v = Editor();
        string coppia = Funzione(v, "function coppiaDi(n) {");
        Assert.Contains("if (i <= 0) return [String(n)];", coppia);
        Assert.Contains("var s = (i % 2 === 1) ? i : i - 1;", coppia);
        Assert.Contains("return o.slice(s, s + 2);", coppia);

        string vai = Funzione(v, "function vaiAPagina(n) {");
        Assert.Contains("var mostrate = affiancate() ? coppiaDi(n) : [String(n)];", vai);
        Assert.Contains("f.style.display = mostrate.indexOf(f.dataset.numero) >= 0 ? 'inline-block' : 'none';", vai);
        Assert.Contains("c.classList.toggle('pag_coppia',", vai);
    }

    [Fact]
    public void Passando_alle_affiancate_il_pannello_delle_pagine_si_chiude()
    {
        string v = Editor();
        string imposta = Funzione(v, "function impostaAffiancate(si, daUtente) {");
        int chiudi = imposta.IndexOf("if (si) mostraPannello(false);", StringComparison.Ordinal);
        int vai = imposta.IndexOf("vaiAPagina(paginaDiAdesso());", StringComparison.Ordinal);
        int avviso = imposta.IndexOf("new CustomEvent('c4:pagine-affiancate'", StringComparison.Ordinal);
        Assert.True(chiudi >= 0 && vai > chiudi && avviso > vai,
            "si chiude il pannello, si mostrano le pagine e poi lo si dice al menabò");
        // il pannello resta quello di sempre: posizione fissa, sopra l'impaginato
        Assert.Contains("position: fixed; right: 10px; top: 90px; width: clamp(180px, 30vw, 300px); height: 85%;", v);
    }

    [Fact]
    public void Con_due_pagine_la_pagina_di_adesso_e_quella_cliccata()
    {
        string v = Editor();
        Assert.Contains("document.getElementById('area').addEventListener('mousedown', function (ev) {\n        if (!affiancate()) return;", v);
        Assert.Contains("if (f && f.dataset.numero) segnaPaginaCorrente(f.dataset.numero);\n    }, true);", v);
        string segna = Funzione(v, "function segnaPaginaCorrente(n) {");
        Assert.Contains("c.classList.toggle('pag_selected', c.dataset.pagina === n);", segna);
        // paginaInAttesa continua a guardare la miniatura scelta, che adesso segue il clic
        string attesa = Funzione(v, "function paginaInAttesa() {");
        Assert.Contains(".pannello_pagine .cella.pag_selected", attesa);
    }

    [Fact]
    public void Nel_menabo_le_coppie_seguono_l_ordine_del_piano()
    {
        string s = Timone();
        string ordine = Funzione(s, "function ordineVista() {");
        Assert.Contains("if (gestionePagine()) return pagineInOrdine();", ordine);

        string coppia = Funzione(s, "function coppiaVista(p) {");
        Assert.Contains("if (i === 0) return [o[0]];", coppia);
        Assert.Contains("var s = (i % 2 === 1) ? i : i - 1;", coppia);

        string vai = Funzione(s, "function vaiA(numero) {");
        Assert.Contains("if (aperto && piano && affiancate()) return mostraCoppia(Number(numero));", vai);

        string mostra = Funzione(s, "function mostraCoppia(numero) {");
        Assert.Contains("fogli[0].parentNode.insertBefore(fogli[0], fogli[1]);", mostra);
        Assert.Contains("numeroBarra = numero;", mostra);
    }

    [Fact]
    public void Le_frecce_vanno_di_coppia_in_coppia()
    {
        string s = Timone();
        string accanto = Funzione(s, "function vaiAccanto(passo) {");
        Assert.Contains("if (affiancate()) {", accanto);
        Assert.Contains("var dove = passo > 0 ? o[o.indexOf(cp[cp.length - 1]) + 1] : o[o.indexOf(cp[0]) - 1];", accanto);
        Assert.Contains("if (dove) vaiA(coppiaVista(dove)[0].numero);", accanto);

        string barra = Funzione(s, "function aggiornaBarra() {");
        Assert.Contains("? postoDi(cp[cp.length - 1]) >= quantePagine() : postoVisibile() >= quantePagine();", barra);
    }

    [Fact]
    public void La_barra_del_menabo_parla_dell_ultima_pagina_cliccata()
    {
        string s = Timone();
        string visibile = Funzione(s, "function numeroPaginaVisibile() {");
        int scelta = visibile.IndexOf(".pannello_pagine .cella.pag_selected", StringComparison.Ordinal);
        int segnata = visibile.IndexOf("if (numeroBarra !== null && nums.indexOf(numeroBarra) >= 0) return numeroBarra;", StringComparison.Ordinal);
        int sinistra = visibile.IndexOf("return nums.length ? nums[0] : 1;", StringComparison.Ordinal);
        Assert.True(scelta >= 0 && segnata > scelta && sinistra > segnata,
            "prima la miniatura scelta, poi la pagina segnata qui, poi quella di sinistra");

        string disegna = Funzione(s, "    function disegna() {");
        Assert.Contains("foglio.classList.toggle('tim_barra', fogli.length > 1 && numero === numBarra);", disegna);
        Assert.Contains("aggiornaBarra();", disegna);

        // al clic si aggiorna solo la barra: le caselle restano, e il trascinamento va avanti
        int clic = s.IndexOf("if (area0) area0.addEventListener('mousedown', function (e) {", StringComparison.Ordinal);
        Assert.True(clic >= 0, "il menabò ascolta il clic sui fogli");
        string dopo = s.Substring(clic, s.IndexOf("}, true);", clic, StringComparison.Ordinal) - clic);
        Assert.Contains("numeroBarra = n;", dopo);
        Assert.Contains("aggiornaBarra();", dopo);
        Assert.DoesNotContain("disegna();", dopo);
    }

    [Fact]
    public void Il_menabo_ha_il_suo_pulsante_e_segue_la_scelta_dell_editor()
    {
        string s = Timone();
        int adatta = s.IndexOf("id=\"tim_zfit\"", StringComparison.Ordinal);
        int bottone = s.IndexOf("id=\"tim_affianca\"", StringComparison.Ordinal);
        Assert.True(adatta >= 0 && bottone > adatta, "il pulsante sta nello zoom della barra, dopo «adatta»");
        Assert.Contains("var b = document.getElementById('vistaAffiancata');\n        if (b) b.click();", s);
        Assert.Contains("document.addEventListener('c4:pagine-affiancate', function (e) {", s);
        // passando alle affiancate si chiude anche il pannello delle pagine del menabò
        Assert.Contains("document.body.classList.add('tim_pp_chiuso');\n            mostraCoppia(n);", s);
    }

    [Fact]
    public void Una_referenza_si_trascina_sull_altra_pagina_della_coppia()
    {
        string s = Timone();
        string bersaglio = Funzione(s, "function bersaglioDi(");
        Assert.Contains("var altra = pagina.id !== trascinata.idPagina;", bersaglio);
        Assert.Contains("if (altra && (!affiancate() || pagina.attiva === false)) return null;", bersaglio);
        Assert.Contains("if (bloccoIn(pagina.id, k)) return null;", bersaglio);
        Assert.Contains("tipo: 'altraPagina', pos: v.posizione, piena: true", bersaglio);
        Assert.Contains("tipo: 'altraPagina', pos: k, piena: false", bersaglio);

        string rilascio = Funzione(s, "document.addEventListener('drop', function (e) {", "\n    });\n");
        Assert.Contains("if (b.tipo === 'altraPagina') { spostaSullAltraPagina(v, b); return; }", rilascio);

        string sposta = Funzione(s, "function spostaSullAltraPagina(v, b) {");
        Assert.Contains("if (ciStaLibero(g, conBlocchi(dentro, dest.id), v.id, b.pos, 1, 1)) {", sposta);
        Assert.Contains("seguiIlCapo(v);", sposta);
        Assert.Contains("chiudiIBuchi(daDove);", sposta);
        Assert.Contains("spostaInPagina(v, dest, b.pos || 1);", sposta);
    }

    private static string RadiceApplicazione()
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
        {
            string candidata = Path.Combine(d.FullName, "Correggo4");
            if (File.Exists(Path.Combine(candidata, "Correggo4.csproj")))
                return candidata;
        }
        throw new DirectoryNotFoundException("Cartella del progetto Correggo4 non trovata sopra " + AppContext.BaseDirectory);
    }
}
