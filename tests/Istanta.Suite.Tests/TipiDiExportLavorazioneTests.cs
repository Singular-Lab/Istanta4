using Istanta.Models;
using Istanta.Models_2;
using Istanta.Utility;
using IstantaLib;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-4a7463f3: i tipi di export di una lavorazione gia' avviata. Fidelity li cambia con POST
/// FicoProcess/aggiornaTipiDiExport e il Plugin li rilegge con GET
/// FicoProcess/getTipiDiExportLavorazione. Nel Meta cambiano solo loro: il resto rimane com'era, anche
/// cio' che Istanta non conosce.
/// </summary>
public class TipiDiExportLavorazioneTests
{
    private const string Vol = "11111111-1111-4111-8111-111111111111";
    private const string Web = "22222222-2222-4222-8222-222222222222";
    private const string Pop = "33333333-3333-4333-8333-333333333333";

    private const string MetaNormale =
        "{\"guidId\":\"rt-1\",\"titolo\":\"SS TO VOL\",\"inizioLavorazione\":\"2026-12-30T09:15:00.000Z\",\"sconto\":12.50," +
        "\"campoSconosciuto\":{\"a\":[1,2]},\"tipiDiExportInKit\":[{\"tipoDiExportGuidID\":\"" + Vol + "\",\"filtro\":[]}]}";

    private const string MetaMaschera =
        "{\"guidId\":\"rt-cn\",\"titolo\":\"RIL\",\"tipiDiExportInKit\":[{\"tipoDiExportGuidID\":\"" + Vol + "\",\"filtro\":[]}]," +
        "\"maschera\":{\"guidIdKitMaschera\":\"km-1\",\"pilota\":{\"guidIdRuntime\":\"rt-cn\"}," +
        "\"tipiDiExportInKit\":[{\"tipoDiExportGuidID\":\"" + Vol + "\",\"filtro\":[]}]}}";

    private static List<TipoDiExportInKit> Tipi(params string[] guid) =>
        guid.Select(g => new TipoDiExportInKit { tipoDiExportGuidID = g, filtro = new List<FicoCombinazioniKitFiltro>() }).ToList();

    private static List<string?> Guid(JToken? tipi) =>
        ((JArray)tipi!).Select(t => (string?)t["tipoDiExportGuidID"]).ToList();

    /// Le date restano testo: JObject.Parse le trasformerebbe, e il confronto non vedrebbe la differenza.
    private static JObject Leggi(string? meta) =>
        JsonConvert.DeserializeObject<JObject>(meta!, new JsonSerializerSettings { DateParseHandling = DateParseHandling.None })!;

    /* ---- il Meta ---- */

    [Fact]
    public void Cambiano_solo_i_tipi_e_il_resto_del_Meta_rimane_com_era()
    {
        var prima = Leggi(MetaNormale);

        var dopo = Leggi(TipiDiExportLavorazione.ConTipi(MetaNormale, Tipi(Vol, Pop)));

        Assert.Equal(new[] { Vol, Pop }, Guid(dopo["tipiDiExportInKit"]));
        prima.Remove("tipiDiExportInKit");
        dopo.Remove("tipiDiExportInKit");
        Assert.True(JToken.DeepEquals(prima, dopo));
        Assert.Equal("2026-12-30T09:15:00.000Z", (string?)dopo["inizioLavorazione"]);
    }

    [Fact]
    public void Un_kit_maschera_li_prende_anche_dentro_maschera()
    {
        var dopo = Leggi(TipiDiExportLavorazione.ConTipi(MetaMaschera, Tipi(Web)));

        Assert.Equal(new[] { Web }, Guid(dopo["tipiDiExportInKit"]));
        Assert.Equal(new[] { Web }, Guid(dopo["maschera"]!["tipiDiExportInKit"]));
        Assert.Equal("km-1", (string?)dopo["maschera"]!["guidIdKitMaschera"]);
        Assert.Equal("rt-cn", (string?)dopo["maschera"]!["pilota"]!["guidIdRuntime"]);
    }

    [Fact]
    public void Un_kit_normale_non_guadagna_una_maschera()
    {
        Assert.Null(Leggi(TipiDiExportLavorazione.ConTipi(MetaNormale, Tipi(Web)))["maschera"]);
    }

    [Fact]
    public void Il_Meta_aggiornato_si_rilegge_come_kit()
    {
        var kit = KitMaschera.KitDalMeta(TipiDiExportLavorazione.ConTipi(MetaNormale, Tipi(Web, Pop)));

        Assert.Equal("SS TO VOL", kit!.titolo);
        Assert.Equal(new[] { Web, Pop }, kit.tipiDiExportInKit.Select(t => t.tipoDiExportGuidID));
    }

    /* ---- le righe ---- */

    [Fact]
    public void Tutte_le_righe_con_lo_stesso_GuidId_prendono_i_tipi_nuovi()
    {
        var righe = new List<PromoLavorazioni> { new() { Id = 1, Meta = MetaNormale }, new() { Id = 2, Meta = MetaNormale } };

        TipiDiExportLavorazione.Aggiorna(righe, Tipi(Pop));

        Assert.All(righe, r => Assert.Equal(new[] { Pop }, Guid(Leggi(r.Meta)["tipiDiExportInKit"])));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("{ non e' JSON")]
    [InlineData("[1,2]")]
    public void Un_Meta_che_non_si_legge_ferma_tutto_senza_cambiare_le_altre_righe(string? illeggibile)
    {
        var righe = new List<PromoLavorazioni> { new() { Id = 1, Meta = MetaNormale }, new() { Id = 2, Meta = illeggibile } };

        Assert.Throws<InvalidOperationException>(() => TipiDiExportLavorazione.Aggiorna(righe, Tipi(Pop)));

        Assert.Equal(MetaNormale, righe[0].Meta);
        Assert.Equal(illeggibile, righe[1].Meta);
    }

    /* ---- la richiesta di Fidelity ---- */

    [Fact]
    public void La_richiesta_di_Fidelity_si_legge_dal_suo_JSON()
    {
        // La stessa forma che manda KitRuntimeController.cambiaTipiDiExport, compresi i campi che Istanta ignora
        var richiesta = JsonConvert.DeserializeObject<FicoAggiornaTipiDiExportRequest>(
            "{\"guidIdLavorazione\":\"rt-1\",\"tipiDiExportInKit\":[{\"tipo_di_export_guid_id\":\"" + Vol + "\"," +
            "\"tipoDiExportGuidID\":\"" + Vol + "\",\"filtro\":[],\"useWebhook\":true}]}");

        Assert.Null(TipiDiExportLavorazione.Errore(richiesta));
        Assert.Equal("rt-1", richiesta!.guidIdLavorazione);
        Assert.Equal(Vol, richiesta.tipiDiExportInKit!.Single().tipoDiExportGuidID);
    }

    [Fact]
    public void Una_richiesta_incompleta_si_rifiuta_con_il_motivo()
    {
        Assert.Contains("manca la lavorazione", TipiDiExportLavorazione.Errore(null));
        Assert.Contains("manca la lavorazione", TipiDiExportLavorazione.Errore(new() { guidIdLavorazione = " ", tipiDiExportInKit = Tipi(Vol) }));
        Assert.Contains("almeno un tipo", TipiDiExportLavorazione.Errore(new() { guidIdLavorazione = "rt-1" }));
        Assert.Contains("almeno un tipo", TipiDiExportLavorazione.Errore(new() { guidIdLavorazione = "rt-1", tipiDiExportInKit = Tipi() }));
        Assert.Contains("identificativo", TipiDiExportLavorazione.Errore(new() { guidIdLavorazione = "rt-1", tipiDiExportInKit = Tipi(Vol, "") }));
    }

    /* ---- la rilettura del Plugin ---- */

    [Fact]
    public void Il_Plugin_rilegge_i_tipi_attuali()
    {
        var riga = new PromoLavorazioni { Id = 7, Meta = TipiDiExportLavorazione.ConTipi(MetaMaschera, Tipi(Web, Pop)) };

        var result = TipiDiExportLavorazione.Componi(riga);

        Assert.True(result.esito);
        Assert.Equal(new[] { Web, Pop }, result.tipiDiExportInKit.Select(t => t.tipoDiExportGuidID));
    }

    [Fact]
    public void Senza_lavorazione_o_senza_tipi_l_esito_e_falso_e_l_elenco_vuoto()
    {
        var mancante = TipiDiExportLavorazione.Componi(null);
        var illeggibile = TipiDiExportLavorazione.Componi(new PromoLavorazioni { Id = 7, Meta = "{" });

        Assert.False(mancante.esito);
        Assert.Equal(TipiDiExportLavorazione.ERRORE_LAVORAZIONE_NON_TROVATA, mancante.error);
        Assert.False(illeggibile.esito);
        Assert.Equal(TipiDiExportLavorazione.ERRORE_META_SENZA_TIPI, illeggibile.error);
        Assert.Empty(mancante.tipiDiExportInKit);
        Assert.Empty(illeggibile.tipiDiExportInKit);
    }

    /* ---- le chiamate ---- */

    [Fact]
    public void Le_due_chiamate_ci_sono_e_chiedono_l_accesso()
    {
        var controller = Sorgenti.Leggi("Istanta/Controllers/FicoProcessController.cs").Replace("\r", "");

        foreach (var (verbo, percorso) in new[]
        {
            ("[HttpPost]", "FicoProcess/aggiornaTipiDiExport"),
            ("[HttpGet]", "FicoProcess/getTipiDiExportLavorazione/{idLavorazione}")
        })
        {
            var inizio = controller.IndexOf($"{verbo}\n        [Route(\"{percorso}\")]", StringComparison.Ordinal);
            Assert.True(inizio >= 0, percorso);
            var fine = controller.IndexOf("[Http", inizio + verbo.Length, StringComparison.Ordinal);
            var metodo = controller[inizio..fine];
            Assert.Contains("FICOAccessLevel.noSession", metodo);
            Assert.Contains("return Unauthorized(", metodo);
        }
    }
}
