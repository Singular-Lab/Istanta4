using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-622: nel menabò avanzato la griglia di una pagina si appoggia sul riquadro di tutti i box che la
/// pagina aveva nell'impaginato, dovunque siano finite le loro referenze. Prima il riquadro si calcolava
/// dalle sole referenze nate sulla pagina e ancora in pagina: mandandone tante in sospeso la griglia si
/// rimpiccioliva. Il disegno e la preview DOPO del report stanno nel browser e si controllano sul sorgente
/// di timone.js, come gli altri test del timone; gli scambi per il Plugin sono in TimoneScambiPluginTests.
/// </summary>
public class TimoneRiquadroFermoTests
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
    public void I_box_dell_impaginato_sono_tutte_le_voci_nate_sulla_pagina_qualunque_sia_il_loro_stato()
    {
        string f = Funzione(Timone(), "function boxDellImpaginato(");
        Assert.Contains("return v.paginaOrigine === numero && Number(v.w) > 0 && Number(v.h) > 0;", f);
        // nessun filtro sullo stato o sulla pagina in cui stanno adesso
        Assert.DoesNotContain("v.stato", f);
        Assert.DoesNotContain("idPagina", f);
        Assert.DoesNotContain("posizione", f);
    }

    [Fact]
    public void Il_menabo_disegna_la_griglia_sul_riquadro_dei_box_dell_impaginato()
    {
        string f = Funzione(Timone(), "function disegna()");
        Assert.Contains("var r = riquadro(boxDellImpaginato(piano, pagina.numero), pagina);", f);
        Assert.DoesNotContain("riquadro(nativi", f);
    }

    [Fact]
    public void Il_riquadro_parte_dai_box_e_arriva_ai_margini_destro_e_basso_della_pagina()
    {
        // la stessa regola di ServizioTimone.RiquadroNellaPagina (TimoneGrigliaNellaPaginaTests)
        string f = Funzione(Timone(), "function riquadro(voci, pagina)");
        int ritaglio = f.IndexOf("x2 = Math.min(pl, x2); y2 = Math.min(ph, y2);", StringComparison.Ordinal);
        int margini = f.IndexOf("x2 = Math.max(x2, pl * 0.96);", StringComparison.Ordinal);
        Assert.True(ritaglio >= 0 && margini > ritaglio, "prima il ritaglio ai bordi, poi i margini");
        Assert.Contains("y2 = Math.max(y2, ph * 0.94);", f);
        // l'inizio resta quello dei box: la testata della pagina resta fuori
        Assert.DoesNotContain("x1 = Math.min(x1, pl", f);
        Assert.DoesNotContain("y1 = Math.min(y1, ph", f);
    }

    [Fact]
    public void La_preview_del_report_usa_lo_stesso_riquadro()
    {
        string s = Timone();
        Assert.Contains("var r = conGriglia ? riquadro(boxDellImpaginato(p, numero), pagina) : null;", s);
        Assert.DoesNotContain("riquadro(nativi", s);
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
