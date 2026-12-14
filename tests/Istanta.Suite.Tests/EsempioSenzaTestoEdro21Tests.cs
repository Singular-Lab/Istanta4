using AgenziaLib;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-026b7179: l'avviso ESM-01 di Edro21. La nota esempio del gruppo chiede l'esempio con la regola
/// che nel revisore la colora di rosso (contiene "esempio" e non contiene "non"); se il testo
/// dell'esempio e' vuoto, il primario del gruppo porta la nota in esempio_senza_testo e il Plugin ne fa
/// l'avviso. Niente avviso per le referenze singole, per le secondarie e per i box che per regola
/// escono senza esempio (sconto linea forzato fuori da EXTRA, takeaway).
/// </summary>
public class EsempioSenzaTestoEdro21Tests
{
    [Theory]
    //Le note che il revisore colora di rosso.
    [InlineData("gemelli<br>esempio", true)]
    [InlineData("raggruppa<br>esempio", true)]
    [InlineData("gemelli<br>presente esempio", true)]
    [InlineData("raggruppa<br>esempio<br>errore:<br>indicati più es.", true)]
    [InlineData("GEMELLI<BR>ESEMPIO", true)]
    //Con "non" la nota resta nera: esempio non necessario, o l'errore sugli esempi non indicati.
    [InlineData("EVIDENZIATO ESEMPIO MA NON NECESSARIO", false)]
    [InlineData("raggruppa<br>esempio<br>errore:<br>non indicati foto e/o es.", false)]
    [InlineData("gemelli<br>errore:<br>non indicati foto e/o es.", false)]
    //Senza "esempio" non c'e' niente da chiedere.
    [InlineData("gemelli", false)]
    [InlineData("raggruppa", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void La_nota_chiede_l_esempio_come_nel_revisore(string? nota, bool atteso)
    {
        Assert.Equal(atteso, EsempioEdro21.NotaChiedeEsempio(nota));
    }

    [Fact]
    public void Il_primario_del_gruppo_senza_testo_porta_la_nota_con_i_br_come_spazi()
    {
        Assert.Equal("gemelli esempio", EsempioEdro21.SenzaTesto("gemelli<br>esempio", "", true, true, false));
        Assert.Equal("raggruppa esempio errore: indicati più es.",
            EsempioEdro21.SenzaTesto("raggruppa<br>esempio<br>errore:<br>indicati più es.", null, true, true, false));
        //Un testo di soli spazi e' vuoto come nel revisore.
        Assert.Equal("gemelli esempio", EsempioEdro21.SenzaTesto("gemelli<BR/>esempio", "  \n", true, true, false));
    }

    [Fact]
    public void Con_il_testo_dell_esempio_compilato_non_c_e_avviso()
    {
        Assert.Null(EsempioEdro21.SenzaTesto("gemelli<br>esempio", "Prodotto prova 250 g", true, true, false));
    }

    [Fact]
    public void Una_nota_che_non_chiede_l_esempio_non_da_avviso()
    {
        Assert.Null(EsempioEdro21.SenzaTesto("EVIDENZIATO ESEMPIO MA NON NECESSARIO", "", true, true, false));
        Assert.Null(EsempioEdro21.SenzaTesto("raggruppa<br>esempio<br>errore:<br>non indicati foto e/o es.", "", true, true, false));
        Assert.Null(EsempioEdro21.SenzaTesto("gemelli", "", true, true, false));
    }

    [Fact]
    public void Referenza_singola_e_secondaria_non_danno_avviso()
    {
        Assert.Null(EsempioEdro21.SenzaTesto("gemelli<br>esempio", "", false, true, false));
        Assert.Null(EsempioEdro21.SenzaTesto("gemelli<br>esempio", "", true, false, false));
    }

    [Fact]
    public void Il_box_che_per_regola_esce_senza_esempio_non_da_avviso()
    {
        //Sconto linea forzato fuori da EXTRA, o takeaway: esportaVolantino passa esempioEscluso.
        Assert.True(ScontoLineaEdro21.EsempioEscluso(true, "FR"));
        Assert.Null(EsempioEdro21.SenzaTesto("gemelli<br>esempio", "", true, true, true));
        //Forzato in EXTRA l'esempio resta, e con lui l'avviso.
        Assert.False(ScontoLineaEdro21.EsempioEscluso(true, "EX"));
        Assert.Equal("gemelli esempio", EsempioEdro21.SenzaTesto("gemelli<br>esempio", "", true, true, ScontoLineaEdro21.EsempioEscluso(true, "EX")));
    }
}
