using Istanta.Controllers;
using IstantaLib;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-0dd7fb81: all'export verso Correggo il Plugin puo' mandare nel pacchetto l'alias della promo,
/// "promo": { "promoAlias": "..." }. Istanta compone la promo dal database e ci rimette l'alias, senza
/// cambiare nient'altro della promo master; senza alias il JSON resta quello di prima.
/// </summary>
public class PromoAliasCorreggoTests
{
    private static Correggo_Promo PromoMaster() =>
        new("Promo Dicembre", new DateTime(2026, 12, 1), new DateTime(2026, 12, 15), new DateTime(2026, 11, 20), "ctx", "SUP", "NORD")
        {
            classificatore = "Promo Dicembre",
            dataInizio = new DateTime(2026, 12, 1),
            dataFine = new DateTime(2026, 12, 15),
            dataScadenza = new DateTime(2026, 11, 20),
            guidIdKitRuntime = "11111111-1111-1111-1111-111111111111",
            guidIdPromo = "22222222-2222-2222-2222-222222222222",
            idLavorazioneIstanta = 42
        };

    private static PacchettoCorreggoPerFP DalPlugin(string meta) =>
        JsonConvert.DeserializeObject<PacchettoCorreggoPerFP>(meta)!;

    [Fact]
    public void L_alias_mandato_dal_Plugin_si_legge()
    {
        var pack = DalPlugin("{\"lista\":[],\"pagine\":[],\"promo\":{\"promoAlias\":\"  Natale Speciale \"}}");

        Assert.Equal("Natale Speciale", FicoProcessController.AliasDellaPromo(pack));
    }

    [Theory]
    [InlineData("{\"lista\":[],\"pagine\":[]}")]                                   // il meta di oggi, senza promo
    [InlineData("{\"lista\":[],\"pagine\":[],\"promo\":{}}")]
    [InlineData("{\"lista\":[],\"pagine\":[],\"promo\":{\"promoAlias\":null}}")]
    [InlineData("{\"lista\":[],\"pagine\":[],\"promo\":{\"promoAlias\":\"   \"}}")]
    public void Senza_alias_vale_null(string meta)
    {
        Assert.Null(FicoProcessController.AliasDellaPromo(DalPlugin(meta)));
    }

    [Fact]
    public void Con_l_alias_la_promo_master_non_cambia()
    {
        var senza = JObject.Parse(JsonConvert.SerializeObject(PromoMaster()));
        var promo = PromoMaster();
        promo.promoAlias = "Natale Speciale";
        var con = JObject.Parse(JsonConvert.SerializeObject(promo));

        Assert.Equal("Natale Speciale", (string?)con["promoAlias"]);
        con.Remove("promoAlias");
        Assert.True(JToken.DeepEquals(senza, con), "con l'alias e' cambiato un campo della promo master");
        Assert.Equal("Promo Dicembre_SUP_NORD", (string?)con["titolo"]);
    }

    [Fact]
    public void Senza_alias_il_JSON_resta_quello_di_prima()
    {
        string json = JsonConvert.SerializeObject(new PacchettoCorreggoPerFP { promo = PromoMaster() });

        Assert.DoesNotContain("promoAlias", json);
    }
}
