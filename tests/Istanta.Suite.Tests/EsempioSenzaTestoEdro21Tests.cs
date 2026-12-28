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

    /// IST-657: le referenze del reparto EXTRA non hanno le descrizioni revisionate: niente avviso.
    [Theory]
    [InlineData("EX", true)]
    [InlineData(" ex ", true)]
    [InlineData("LS", false)]
    [InlineData("CP", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Il_reparto_EXTRA_si_riconosce_dalla_sigla(string? sigla, bool atteso)
    {
        Assert.Equal(atteso, EsempioEdro21.RepartoExtra(sigla));
    }

    private static EsportazioneEdro21BoxVecchiTests.Caso GruppoSenzaTesto(string reparto) => new()
    {
        Id = "esempio-senza-testo-" + reparto, Box = "BOX1", Combinazione = "TP_MM", NotaEsempio = "gemelli<br>esempio",
        PrezzoSecondoMembro = "1,39", Reparto = reparto
    };

    private static List<string?> AvvisiDelGruppo(EsportazioneEdro21BoxVecchiTests.Caso caso)
    {
        var uscita = EsportazioneEdro21BoxVecchiTests.Esegui(caso);
        Assert.Equal("", uscita["errors"]!.ToString());
        var records = ((Newtonsoft.Json.Linq.JArray)uscita["records"]!).OfType<Newtonsoft.Json.Linq.JObject>().ToList();
        Assert.NotEmpty(records);
        return records.Select(r => r[EsempioEdro21.ChiaveSenzaTesto]?.ToString()).ToList();
    }

    [Fact]
    public void Nell_esportazione_il_gruppo_EXTRA_esce_senza_avviso()
    {
        //Un reparto fuori dall'elenco delle sigle prende EX, come le ref EXTRA in produzione.
        var caso = GruppoSenzaTesto("99");
        var uscita = EsportazioneEdro21BoxVecchiTests.Esegui(caso);
        var records = ((Newtonsoft.Json.Linq.JArray)uscita["records"]!).OfType<Newtonsoft.Json.Linq.JObject>().ToList();
        Assert.All(records, r => Assert.Equal("EX", r[AgenziaLib.Tipi.GLOBAL_VARIABLES.keySiglaReparto]?.ToString()));

        Assert.All(AvvisiDelGruppo(caso), Assert.Null);
    }

    [Fact]
    public void Nell_esportazione_lo_stesso_gruppo_di_un_altro_reparto_porta_l_avviso()
    {
        Assert.Contains("gemelli esempio", AvvisiDelGruppo(GruppoSenzaTesto("24")));
    }

    /// IST-662: un gruppo della cura persona con meccanica ALL e nota esempio senza testo. Con i prezzi
    /// offerta diversi esce a sconto linea da regola, senza esempio nella descrizione: niente avviso.
    private static EsportazioneEdro21BoxVecchiTests.Caso CuraPersonaSenzaTesto(string prezzoSecondoMembro) => new()
    {
        Id = "esempio-senza-testo-cura-persona-" + prezzoSecondoMembro, Box = "BOX1", Combinazione = "PERCENTO_MM_ALL",
        Segmento = EsportazioneEdro21BoxVecchiTests.SegmentoPersona, Reparto = "09", ScontoMM = 30,
        NotaEsempio = "raggruppa<br>esempio", PrezzoSecondoMembro = prezzoSecondoMembro
    };

    [Fact]
    public void Nell_esportazione_lo_sconto_linea_da_regola_esce_senza_avviso()
    {
        Assert.All(AvvisiDelGruppo(CuraPersonaSenzaTesto("1,99")), Assert.Null);
    }

    [Fact]
    public void Nell_esportazione_la_cura_persona_con_lo_stesso_prezzo_porta_l_avviso()
    {
        Assert.Contains("raggruppa esempio", AvvisiDelGruppo(CuraPersonaSenzaTesto("1,39")));
    }
}
