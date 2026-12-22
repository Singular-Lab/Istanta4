using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-620: nel menabò avanzato una referenza negli elementi in sospeso, fuori volantino o fra le
/// eliminate si trascina su una casella di una pagina. Sulla casella vuota ci va e basta; sulla casella
/// piena prende quella e le altre scalano (se la pagina è piena la griglia cresce, come con «rimettila in
/// pagina»); su una pagina senza griglia arriva in casella 1. Mai su una casella bloccata né su una
/// pagina tolta; trascinata su un altro pannello passa a quello; in sola lettura non si trascina. Tutto
/// sta nel browser: si controlla sul sorgente di timone.js, come gli altri test del timone.
/// </summary>
public class TimoneTrascinaDaiPannelliTests
{
    private static string Timone() =>
        File.ReadAllText(Path.Combine(RadiceApplicazione(), "wwwroot", "js", "timone.js")).Replace("\r\n", "\n");

    private static string Funzione(string sorgente, string firma, string chiusura = "\n    }\n")
    {
        int inizio = sorgente.IndexOf(firma, StringComparison.Ordinal);
        Assert.True(inizio >= 0, $"«{firma}» non trovata in timone.js: il test va aggiornato");
        int fine = sorgente.IndexOf(chiusura, inizio, StringComparison.Ordinal);
        Assert.True(fine > inizio, $"fine di «{firma}» non trovata");
        return sorgente.Substring(inizio, fine - inizio);
    }

    [Fact]
    public void Le_righe_dei_pannelli_si_trascinano_solo_se_si_puo_scrivere()
    {
        string pannelli = Funzione(Timone(), "function disegnaPannelli(");
        Assert.Contains("if (puo) corpo.querySelectorAll('.voce').forEach(function (r) {", pannelli);
        Assert.Contains("r.draggable = true;", pannelli);
        Assert.Contains("r.classList.add('mobile');", pannelli);
        // il pulsante «rimettila in pagina» resta
        Assert.Contains("rimettila in pagina</button>", pannelli);
    }

    [Fact]
    public void Il_trascinamento_parte_dalla_riga_del_pannello_e_si_spegne_alla_fine()
    {
        string s = Timone();
        string inizio = Funzione(s, "document.addEventListener('dragstart', function (e) {", "\n    });\n");
        int riga = inizio.IndexOf("e.target.closest('.tim_pan .voce.mobile')", StringComparison.Ordinal);
        int casella = inizio.IndexOf("e.target.closest('.tim_casella')", StringComparison.Ordinal);
        Assert.True(riga >= 0 && casella > riga, "la riga del pannello si riconosce prima della casella");
        Assert.Contains("if (!aperto || !piano || piano.puoScrivere !== true) return;", inizio);
        Assert.Contains("trascinata = vr;", inizio);

        string fine = Funzione(s, "document.addEventListener('dragend', function () {", "\n    });\n");
        Assert.Contains(".tim_pan .voce.sipiglia", fine);
    }

    [Fact]
    public void Dal_pannello_si_mira_a_qualunque_pagina_ma_non_a_caselle_bloccate_ne_a_pagine_tolte()
    {
        string f = Funzione(Timone(), "function bersaglioDi(");
        int pannelli = f.IndexOf("e.target.closest('.tim_pan')", StringComparison.Ordinal);
        int dalPannello = f.IndexOf("if (trascinata.stato !== 0) {", StringComparison.Ordinal);
        int stessaPagina = f.IndexOf("pagina.id !== trascinata.idPagina", StringComparison.Ordinal);
        Assert.True(pannelli >= 0 && dalPannello > pannelli && stessaPagina > dalPannello,
            "un altro pannello vale ancora; la regola della stessa pagina resta per chi parte da una pagina");

        Assert.Contains("e.target.closest('.tim_bloccata')) return null;", f);
        Assert.Contains("if (!pp || pp.attiva === false) return null;", f);
        Assert.Contains("if (!kp || bloccoIn(pp.id, kp)) return null;", f);
        Assert.Contains("tipo: 'dalPannello', pos: vp.posizione, piena: true", f);
        Assert.Contains("tipo: 'dalPannello', pos: kp, piena: false", f);
        // il foglio intero vale solo per una pagina senza griglia
        Assert.Contains("if (pp.griglia) return null;", f);
        Assert.Contains("return { dove: fp, tipo: 'dalPannello', pos: 0, piena: false, pagina: pp };", f);
    }

    [Fact]
    public void Il_rilascio_dal_pannello_rimette_in_pagina()
    {
        string s = Timone();
        string rilascio = Funzione(s, "document.addEventListener('drop', function (e) {", "\n    });\n");
        int dal = rilascio.IndexOf("if (b.tipo === 'dalPannello') { rimettiDaPannello(v, b); return; }", StringComparison.Ordinal);
        int pan = rilascio.IndexOf("if (b.tipo === 'pannello') mandaA(v, b.stato);", StringComparison.Ordinal);
        Assert.True(dal >= 0 && pan > dal, "il rilascio in pagina dal pannello si gestisce a parte");
    }

    [Fact]
    public void Sulla_casella_vuota_ci_va_e_basta_sulla_piena_le_altre_scalano()
    {
        string f = Funzione(Timone(), "function rimettiDaPannello(");
        // senza griglia, o sul foglio: come «rimettila in pagina», in casella 1
        Assert.Contains("if (!g || !b.pos) { spostaInPagina(v, dest); return; }", f);
        // casella vuota e libera: ci va senza far scalare nessuno, col gruppo
        Assert.Contains("if (ciStaLibero(g, conBlocchi(dentro, dest.id), v.id, b.pos, 1, 1)) {", f);
        Assert.Contains("v.posizione = b.pos;", f);
        Assert.Contains("seguiIlCapo(v);", f);
        Assert.Contains("segnaModifica();", f);
        // casella piena: la strada di «rimettila in pagina», ma dalla casella scelta
        Assert.Contains("spostaInPagina(v, dest, b.pos);", f);
    }

    [Fact]
    public void Spostando_in_pagina_si_parte_dalla_casella_voluta_e_la_si_ricalcola_se_la_griglia_cresce()
    {
        string f = Funzione(Timone(), "function spostaInPagina(");
        Assert.Contains("function spostaInPagina(v, dest, voluta) {", f);
        Assert.Contains("voluta = voluta || 1;", f);

        int rifai = f.IndexOf("rifaiPosizioni(conBlocchi(dentro, dest.id), g, nuova);", StringComparison.Ordinal);
        int ricalcolo = f.IndexOf(
            "voluta = Math.floor((voluta - 1) / g.colonne) * nuova.colonne + ((voluta - 1) % g.colonne) + 1;",
            StringComparison.Ordinal);
        int nuovaG = f.IndexOf("g = nuova;", StringComparison.Ordinal);
        Assert.True(rifai >= 0 && ricalcolo > rifai && nuovaG > ricalcolo,
            "la casella voluta si ricalcola con le colonne della griglia di prima");

        Assert.Contains("var casella = voluta;", f);
        Assert.Contains("if (g && (allargate || bloccoIn(dest.id, voluta))) {", f);
        Assert.Contains("if (!infilaIn(dentro, bl, g, voluta)) casella = buco || 1;", f);
        Assert.Contains("(casella !== voluta", f);
    }

    [Fact]
    public void Chi_chiama_senza_casella_arriva_ancora_in_casella_1()
    {
        string s = Timone();
        // «rimettila in pagina» e «sposta a pagina» passano da apriPagine senza casella
        string pagine = Funzione(s, "function apriPagine(");
        Assert.Contains("spostaInPagina(v, dest);", pagine);
        Assert.DoesNotContain("spostaInPagina(v, dest, ", pagine);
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
