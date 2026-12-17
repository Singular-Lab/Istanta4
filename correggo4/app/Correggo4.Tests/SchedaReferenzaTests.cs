using System.Text.Json;
using Correggo4.Servizi;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// I20-1152: nella finestra del prodotto la scheda della referenza ("Foto e primario/secondari")
/// mostrava tutti i campi del box impaginato con il loro nome tecnico (prezzo_promo,
/// prezzo_info_pack, n_bruciature...). Ora mostra, come il Correggo vecchio, Prezzo promo, Prezzo
/// continuo, Sconto e Peso.
/// TASK-a19347b7: sono i dati di quella referenza, dal suo record in Istanta, e non piu' quelli del
/// box: in un gruppo erano uguali su tutte le referenze, e senza prezzi nei box che non li stampano.
/// La scheda si disegna nel browser: per la pagina si controlla il codice, per i dati la lettura
/// della risposta di Istanta.
/// </summary>
public class SchedaReferenzaTests
{
    private static string Editor() =>
        File.ReadAllText(Path.Combine(RadiceApplicazione(), "Views", "Volantini", "Dettaglio.cshtml"));

    [Fact]
    public void La_scheda_mostra_i_quattro_dati_in_quest_ordine()
    {
        string html = Editor();

        int promo = html.IndexOf("{ etichetta: 'Prezzo promo', campo: 'prezzoPromo', prezzo: true }", StringComparison.Ordinal);
        int continuo = html.IndexOf("{ etichetta: 'Prezzo continuo', campo: 'prezzoContinuo', prezzo: true }", StringComparison.Ordinal);
        int sconto = html.IndexOf("{ etichetta: 'Sconto', campo: 'sconto' }", StringComparison.Ordinal);
        int peso = html.IndexOf("{ etichetta: 'Peso', campo: 'peso', unita: 'um' }", StringComparison.Ordinal);

        Assert.True(promo > 0 && continuo > promo && sconto > continuo && peso > sconto,
            "i quattro dati devono esserci, nell'ordine Prezzo promo, Prezzo continuo, Sconto, Peso");
    }

    [Fact]
    public void Ogni_scheda_mostra_i_dati_della_sua_referenza_e_se_manca_e_un_trattino()
    {
        string html = Editor();

        // la sintesi si calcola per ogni referenza (f), dentro il disegno di ogni scheda
        Assert.Contains("'</div>' + sintesiReferenza(f) +", html);
        Assert.Contains("return esc(d.etichetta) + ': ' + (v ? esc(v) : '&ndash;');", html);
        // e non piu' una volta sola per il box, con i suoi campi o il suo record
        Assert.DoesNotContain("sintesiReferenza(b)", html);
        Assert.DoesNotContain("cerca(b.campi, d.campi[i])", html);
    }

    [Fact]
    public void Non_mostra_piu_tutti_i_campi_del_box()
    {
        string html = Editor();

        Assert.DoesNotContain("var sintesi = b.campi.map(", html);
    }

    // ------------------------------------------------------------------ lettura della risposta di Istanta

    private static List<FotoIstanta> Referenze(string json)
    {
        using var d = JsonDocument.Parse(json);
        return ClienteFico.ReferenzeDellaScheda(d.RootElement);
    }

    private static string Record(string codice, string campi) =>
        "{\"recordInTracciato\":{\"Referenza.Codice\":\"" + codice + "\"" + (campi == "" ? "" : "," + campi) + "}}";

    [Fact]
    public void Due_referenze_dello_stesso_box_hanno_ciascuna_i_loro_prezzi_e_il_loro_peso()
    {
        var refs = Referenze("{\"esito\":true,\"records\":[" +
            Record("900001", "\"prezzo_promo\":\"1.72\",\"prezzo_continuo\":\"2.46\",\"txt_sconto\":\"30\",\"Descrizioni.Peso\":\"0.14\",\"Descrizioni.Um\":\"KG\"") + "," +
            Record("900002", "\"prezzo_promo\":1.86,\"prezzo_continuo\":2.66,\"txt_sconto\":30,\"Descrizioni.Peso\":\"0.15\",\"Descrizioni.Um\":\"KG\"") +
            "]}");

        Assert.Equal(2, refs.Count);
        Assert.Equal(("1.72", "2.46", "-30%", "0.14", "KG"), (refs[0].PrezzoPromo, refs[0].PrezzoContinuo, refs[0].Sconto, refs[0].Peso, refs[0].Um));
        Assert.Equal(("1.86", "2.66", "-30%", "0.15", "KG"), (refs[1].PrezzoPromo, refs[1].PrezzoContinuo, refs[1].Sconto, refs[1].Peso, refs[1].Um));
    }

    [Fact]
    public void Lo_sconto_Famila_viene_da_azione_pubblico()
    {
        var refs = Referenze("{\"records\":[" + Record("900003", "\"txt_sconto\":\"\",\"azione_pubblico\":\"3x2\"") + "]}");

        Assert.Equal("3x2", Assert.Single(refs).Sconto);
    }

    [Fact]
    public void Una_referenza_senza_dati_li_ha_vuoti()
    {
        var f = Assert.Single(Referenze("{\"records\":[" + Record("900004", "") + "]}"));

        Assert.Equal(("", "", "", "", ""), (f.PrezzoPromo, f.PrezzoContinuo, f.Sconto, f.Peso, f.Um));
    }

    [Theory]
    [InlineData("30", "-30%")]
    [InlineData("-30", "-30%")]
    [InlineData(" 12,5 ", "-12,5%")]
    [InlineData("12.50", "-12,5%")]
    [InlineData("0", "")]
    [InlineData("", "")]
    [InlineData("-16%", "-16%")]
    [InlineData("SCONTO 30%", "SCONTO 30%")]
    public void Lo_sconto_numerico_si_scrive_con_il_meno_e_la_percentuale(string valore, string atteso)
    {
        Assert.Equal(atteso, ClienteFico.ScontoScritto(valore));
    }

    // Come IndirizziNelleVisteTests: la cartella del progetto risalendo da quella dei test.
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
