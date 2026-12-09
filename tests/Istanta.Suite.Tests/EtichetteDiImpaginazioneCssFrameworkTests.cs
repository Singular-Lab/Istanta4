using Istanta.Models;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-85ee9339: le chiavi delle etichette di impaginazione passano dal modello C# due volte: quando
/// scaricaAllineamenti serve il CssFramework al Plugin e quando l'editor lo salva su disco. Una chiave
/// che il modello non conosce si perde, nel secondo caso cancellata dal file. Le chiavi assenti non si
/// devono scrivere, cosi' le configurazioni che non le usano restano identiche.
/// </summary>
public class EtichetteDiImpaginazioneCssFrameworkTests
{
    private const string Json = "{\"modificheCssPerKit\":[{\"operazioniPerBox\":[{\"nomiBox\":[],"
        + "\"segnalazioniCondizionali\":[{\"testo\":\"Code FMT-01: descrizione spostata\",\"gravita\":\"warning\","
        + "\"listSetCondizioni\":[{\"setCondizioni\":[{\"etichetteImpaginazioneDaTrovare\":[\"Descr_Spostata_BSX\"],"
        + "\"etichetteImpaginazioneDaNonTrovare\":[\"Altra\"],\"etichetteReferenzaDaTrovare\":[\"FRESCHISSIMI\"],"
        + "\"etichetteReferenzaDaNonTrovare\":[\"BIO\"]}]}]}]}]}],"
        + "\"fixFoto\":{\"sequenza\":[{\"tipo\":\"simulazioni\",\"varianti\":["
        + "{\"nome\":\"testiALato\",\"passi\":[]},"
        + "{\"nome\":\"descrizioneInBasso\",\"passi\":[{\"tipo\":\"fase\",\"fase\":\"descrizioneInBasso\"}],\"attivaEtichette\":[\"Descr_Spostata_BSX\"]}]}]}}";

    private static JObject Servito(string json) =>
        JObject.Parse(JsonConvert.SerializeObject(JsonConvert.DeserializeObject<DbRidimensionamentiAllineamenti>(json)));

    [Fact]
    public void Le_chiavi_delle_etichette_arrivano_al_Plugin_intere()
    {
        var servito = Servito(Json);

        var voce = servito["modificheCssPerKit"]![0]!["operazioniPerBox"]![0]!;
        var regola = voce["segnalazioniCondizionali"]![0]!;
        Assert.Equal("Code FMT-01: descrizione spostata", regola["testo"]!.Value<string>());
        Assert.Equal("warning", regola["gravita"]!.Value<string>());
        var condizione = regola["listSetCondizioni"]![0]!["setCondizioni"]![0]!;
        Assert.Equal(new[] { "Descr_Spostata_BSX" }, condizione["etichetteImpaginazioneDaTrovare"]!.Values<string>());
        Assert.Equal(new[] { "Altra" }, condizione["etichetteImpaginazioneDaNonTrovare"]!.Values<string>());
        Assert.Equal(new[] { "FRESCHISSIMI" }, condizione["etichetteReferenzaDaTrovare"]!.Values<string>());
        Assert.Equal(new[] { "BIO" }, condizione["etichetteReferenzaDaNonTrovare"]!.Values<string>());

        var varianti = servito["fixFoto"]!["sequenza"]![0]!["varianti"]!;
        Assert.Equal(new[] { "Descr_Spostata_BSX" }, varianti[1]!["attivaEtichette"]!.Values<string>());
    }

    [Fact]
    public void Senza_le_chiavi_nuove_la_configurazione_resta_com_era()
    {
        var servito = Servito("{\"modificheCssPerKit\":[{\"operazioniPerBox\":[{\"nomiBox\":[\"BOX1\"],\"allineamenti\":[{\"nomeGruppo\":\"g\","
            + "\"listSetCondizioni\":[{\"setCondizioni\":[{\"elementiDaTrovare\":[\"base\"]}]}]}]}]}],"
            + "\"fixFoto\":{\"sequenza\":[{\"tipo\":\"simulazioni\",\"varianti\":[{\"nome\":\"a\",\"passi\":[]}]}]}}");

        var voce = (JObject)servito["modificheCssPerKit"]![0]!["operazioniPerBox"]![0]!;
        Assert.Null(voce["segnalazioniCondizionali"]);
        var condizione = (JObject)voce["allineamenti"]![0]!["listSetCondizioni"]![0]!["setCondizioni"]![0]!;
        foreach (var chiave in new[] { "etichetteImpaginazioneDaTrovare", "etichetteImpaginazioneDaNonTrovare", "etichetteReferenzaDaTrovare", "etichetteReferenzaDaNonTrovare" })
        {
            Assert.Null(condizione[chiave]);
        }
        Assert.Null(((JObject)servito["fixFoto"]!["sequenza"]![0]!["varianti"]![0]!)["attivaEtichette"]);
    }

    [Fact]
    public void Il_salvataggio_dall_editor_conserva_le_chiavi_delle_etichette()
    {
        var cartella = Directory.CreateTempSubdirectory("etichette-impaginazione-").FullName;
        try
        {
            var db = new DbFrameworkCss();
            db.SetExternalPath(cartella + Path.DirectorySeparatorChar);
            var esito = db.SetJsonSource("{\"defaultBox\":\"BOX1\",\"livelli\":[],\"dbRidimensionamentiAllineamenti\":" + Json + "}");
            Assert.True(esito.Esito, esito.error);

            var compatto = File.ReadAllText(Directory.GetFiles(cartella).Single()).Replace(" ", "").Replace("\r", "").Replace("\n", "");
            Assert.Contains("\"attivaEtichette\":[\"Descr_Spostata_BSX\"]", compatto);
            Assert.Contains("\"etichetteReferenzaDaNonTrovare\":[\"BIO\"]", compatto);
            Assert.Contains("\"segnalazioniCondizionali\"", compatto);
        }
        finally
        {
            Directory.Delete(cartella, true);
        }
    }
}
