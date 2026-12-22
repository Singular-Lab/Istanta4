using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-625: nell'editor del volantino l'icona dello storico correzioni del prodotto (notificaoff.png) stava in
/// basso a sinistra del box e copriva la descrizione. È stata tolta: lo storico si guarda da REPORT CORREZIONI
/// con TOTALE, che resta. Si controlla Views/Volantini/Dettaglio.cshtml.
/// </summary>
public class IconaStoricoTests
{
    private static string Editor() =>
        File.ReadAllText(Path.Combine(RadiceApplicazione(), "Views", "Volantini", "Dettaglio.cshtml")).Replace("\r\n", "\n");

    [Fact]
    public void L_editor_non_disegna_piu_l_icona_dello_storico_sui_prodotti()
    {
        string v = Editor();
        Assert.DoesNotContain("notificaoff.png", v);
        Assert.DoesNotContain(".ico_storico", v);
        Assert.DoesNotContain("'ico_storico'", v);
        Assert.DoesNotContain("disegnaStorico", v);
        Assert.DoesNotContain("Storico correzioni del prodotto", v);
    }

    [Fact]
    public void Il_report_correzioni_con_TOTALE_resta()
    {
        string v = Editor();
        Assert.Contains("<label><input type=\"checkbox\" id=\"rTotale\"> TOTALE</label>", v);
        Assert.Contains("document.getElementById('tReport').addEventListener('click', function () {", v);
        Assert.Contains("if (repVelo.classList.contains('visibile')) chiudiReport(); else apriReport(null);", v);
        Assert.Contains("repTot.addEventListener('change', caricaReport);", v);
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
