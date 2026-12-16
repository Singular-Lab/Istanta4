using AgenziaLib;
using Istanta.Controllers;
using Istanta.Models;
using Istanta.Models_2;
using IstantaLib;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;
using Caso = Istanta.Suite.Tests.EsportazioneEdro21BoxVecchiTests.Caso;

namespace Istanta.Suite.Tests;

/// <summary>
/// IST-598: le meccaniche 2xTP (prendi 2 paghi 1) nel format precedente di Edro21, volantino Lazio e
/// catalogo Evento, escono nel BOX15: prezzo, pezzi, titolari della carta con le sole fidelity e
/// descrizione. B&F, mini collection, bonus, PoP e format nuovo restano dov'erano.
/// </summary>
public class Box15Edro21Tests : IDisposable
{
    private const string Evento = "CAT EV";

    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "box15-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_cartella))
        {
            Directory.Delete(_cartella, true);
        }
    }

    private static string Source(string nome) => File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/" + nome));

    private static MappaStili Mappa() => JsonConvert.DeserializeObject<MappaStili>(Source("SourceMappaStili.json"))!;

    private sealed class FabbricaSenzaConnessione<T> : IDbContextFactory<T> where T : DbContext
    {
        private readonly Func<T> _crea;
        public FabbricaSenzaConnessione(Func<T> crea) => _crea = crea;
        public T CreateDbContext() => _crea();
    }

    private MenaboController Controller(bool nuovoFormat)
    {
        Directory.CreateDirectory(_cartella);
        File.WriteAllText(Path.Combine(_cartella, "SourceEtichetteRef.json"), Source("SourceEtichetteRef.json"));
        var plugin = JObject.Parse(Source("SourceCustomPlugin.json"));
        plugin["statiTransizione"] = nuovoFormat ? new JArray("nuovoFormat") : new JArray();
        File.WriteAllText(Path.Combine(_cartella, "SourceCustomPlugin.json"), plugin.ToString());
        return new MenaboController(
            null,
            new ConfigurationBuilder().Build(),
            Options.Create(new PathExternal { pathSource = _cartella + Path.DirectorySeparatorChar, pathLib = _cartella + Path.DirectorySeparatorChar }),
            null,
            null,
            null,
            null,
            Options.Create(new FicoConfig()),
            new FabbricaSenzaConnessione<edro21_dbContext>(() => new edro21_dbContext(
                new DbContextOptionsBuilder<edro21_dbContext>().UseNpgsql("Host=localhost;Database=nessuno").Options)),
            new FabbricaSenzaConnessione<Edro21_DbContext2>(() => new Edro21_DbContext2(
                new DbContextOptionsBuilder<Edro21_DbContext2>().UseNpgsql("Host=localhost;Database=nessuno").Options)));
    }

    /* ---- il box ---- */

    private string Box(string combinazione, string area, string canale = "SS", bool nuovoFormat = true, bool evento = false, string ruolo = "BASE", bool pop = false)
    {
        var controller = Controller(nuovoFormat);
        var item = controller.Etichettatura(new ArticoloInRevisione
        {
            promo = new Promo
            {
                NomePromo = "Promo prova",
                Context = new JArray(
                    new JObject { ["nome_field"] = "tema", ["user_value"] = evento ? "MZ" : "VOL" },
                    new JObject { ["nome_field"] = "mz_name", ["user_value"] = evento ? "EV_COLAZIONE" : "" }).ToString()
            },
            promoTracciati = new PromoTracciati { Canale = canale, Area = area },
            recordInTracciato = new Dictionary<string, object>
            {
                ["Referenza.Codice"] = "1234567",
                ["reparto"] = "25",
                ["settore"] = "2501",
                ["ruolo"] = ruolo,
                ["distintivita"] = "",
                ["sezione"] = "",
                ["combinazioneAssegnata"] = combinazione
            },
            allEtichette = new List<string>(),
            etichetteVisual = new List<string>()
        });
        if (pop) item.allEtichette!.Add("TIPO_LAVORAZIONE_POP");
        // Si rilegge a ogni chiamata: la valutazione riscrive i Value delle regole.
        return controller.IdentificaCodiceBox(item, JObject.Parse(Source("SourceFrameworkCss.json")).ToObject<DbFrameworkCss>());
    }

    public static TheoryData<string> Meccaniche() => new()
    {
        "2xTP_MM", "2xTP_MM_KgL", "2xTP_FID", "2xTP_FID_KgL", "2xTP_MM_mercato", "2xTP_MM_sdb", "2xTP_FID_bdp", "2xTP_FID_KgL_sapori",
        "2xTP_MM_inostriori", "2xTP_MM_territorio", "2xTP_MM_boxetto", "2xTP_MM_focus", "2xTP_MM_123", "2xTP_FID_ofalkg"
    };

    [Theory]
    [MemberData(nameof(Meccaniche))]
    public void Le_2xTP_del_format_precedente_vanno_nel_BOX15(string combinazione)
    {
        Assert.Equal("BOX15", Box(combinazione, "LA"));
        Assert.Equal("BOX15", Box(combinazione, "LA", nuovoFormat: false));
        Assert.Equal("BOX15", Box(combinazione, "TO", nuovoFormat: false));
        Assert.Equal("BOX15", Box(combinazione, "TO", "SC", evento: true));
        Assert.Equal("BOX15", Box(combinazione, "TO", "SS", evento: true));

        Assert.Equal("BOX115", Box(combinazione, "TO"));
        Assert.Equal("BOX1_PoP", Box(combinazione.Replace("_boxetto", ""), "LA", pop: true));
    }

    [Theory]
    [InlineData("2xTP_MM", "RICHIAMO B&F", "BOX41")]
    [InlineData("2xTP_MM_minicoll", "BASE", "BOX14")]
    [InlineData("2xTP_MM_bonus", "BASE", "BOX30")]
    [InlineData("TP_MM", "BASE", "BOX1")]
    [InlineData("TP_FID_boxetto", "BASE", "BOX6")]
    [InlineData("TP_MM_bdp", "BASE", "BOX12")]
    [InlineData("NM_MM", "BASE", "BOX7")]
    public void Il_resto_tiene_il_suo_box(string combinazione, string ruolo, string atteso)
    {
        Assert.Equal(atteso, Box(combinazione, "LA", nuovoFormat: false, ruolo: ruolo));
        Assert.Equal(atteso, Box(combinazione, "TO", "SC", evento: true, ruolo: ruolo));
    }

    /* ---- campi e stili ---- */

    private static JObject Esporta(string combinazione, bool evento, Action<Caso>? prepara = null)
    {
        var caso = new Caso
        {
            Id = combinazione, Box = "BOX15", Combinazione = combinazione, MeccanicaOrigine = combinazione.Contains("_FID") ? "2xTP FD" : "2xTP MM",
            Canale = "SS", Area = evento ? "TO" : "LA", N_MM = combinazione.Contains("_FID") ? "" : "2", N_FID = combinazione.Contains("_FID") ? "2" : ""
        };
        if (evento)
        {
            caso.Etichette = new[] { Evento };
            caso.Materiale = "EV";
        }
        prepara?.Invoke(caso);
        var uscita = EsportazioneEdro21BoxVecchiTests.Esegui(caso);
        Assert.Equal("", uscita["errors"]!.ToString());
        return (JObject)Assert.Single((JArray)uscita["records"]!);
    }

    private static Dictionary<string, (string stile, string testo)> Campi(JObject record) => record["compiledFields"]!
        .ToDictionary(c => c["labelName"]!.ToString(), c => (c["paragraphName"]!.ToString(), c["content"]!.ToString()));

    private static string[] Cancellati(JObject record) => record["deletedFields"]!.Select(c => c.ToString()).ToArray();

    [Theory]
    [MemberData(nameof(Meccaniche))]
    public void Il_BOX15_ha_solo_prezzo_pezzi_e_descrizione(string combinazione)
    {
        foreach (var evento in new[] { false, true })
        {
            var record = Esporta(combinazione, evento);
            var campi = Campi(record);

            Assert.Equal((evento ? "A.PREZ_Fidelity_SC" : "PREZ_Sconto", "1,39"), campi["prezzo_offerta"]);
            Assert.Equal((evento ? "A.PREZ_PezzConf_NM_2xTP_SC" : "PREZ_PezzConf_NM_2xTP", "2 pezzi"), campi["PezzConf_NM"]);
            Assert.Contains(evento ? "DES_descr_tipo_SC" : "DES_descr_tipo", campi["descrizione"].testo);
            Assert.Empty(campi.Keys.Intersect(BoxDuePezziEdro21.CampiAssenti));
            Assert.DoesNotContain(campi.Values, c => c.stile is "xxx" or "null" || c.testo.Contains("<xxx>") || c.testo.Contains("<null>"));

            var cancellati = Cancellati(record);
            Assert.DoesNotContain("prezzo_offerta_gruppo", cancellati);
            Assert.DoesNotContain("PezzConf_NM", cancellati);
            Assert.Equal(!combinazione.Contains("_FID"), cancellati.Contains("LBL_Titolari"));
        }
    }

    [Fact]
    public void I_pezzi_seguono_la_grammatura_come_nel_format_nuovo()
    {
        Assert.Equal("2 conf.", Campi(Esporta("2xTP_MM", false, c => c.Descrizione4 = "2 conf. x 100 g"))["PezzConf_NM"].testo);
    }

    /* ---- la mappa stili ---- */

    [Fact]
    public void La_mappa_ha_le_righe_delle_2xTP()
    {
        var righe = Mappa().stileList.Where(r => r.meccanica.StartsWith("2xTP")).ToList();
        Assert.Equal(new[] { "2xTP_FID", "2xTP_FID_KgL", "2xTP_FID_KgL_SC", "2xTP_FID_SC", "2xTP_MM", "2xTP_MM_KgL", "2xTP_MM_KgL_SC", "2xTP_MM_SC" },
            righe.Select(r => r.meccanica).Distinct().OrderBy(m => m, StringComparer.Ordinal));
        Assert.All(righe.GroupBy(r => r.meccanica), g => Assert.Equal((39, 39), (g.Count(), g.Select(r => r.nome_campo).Distinct().Count())));
        // Nessuno spazio dentro la meccanica.
        Assert.DoesNotContain(righe, r => r.meccanica.Contains(' '));
    }

    [Fact]
    public void Fuori_dal_BOX15_gli_stili_sono_quelli_di_prima()
    {
        var mappa = Mappa();
        var prima = new MappaStili { stileList = mappa.stileList.Where(r => !r.meccanica.StartsWith("2xTP")).ToList() };
        var agenzia = new Edro21();
        foreach (var combinazione in new[] { "2xTP_MM", "2xTP_MM_KgL", "2xTP_FID", "2xTP_FID_KgL_mercato", "2xTP_MM_boxetto_evento" })
        foreach (var campo in new[] { "prezzo_offerta", "PezzConf_NM", "descrizione", "descr_nome", "campo_offerta_KgL" })
        foreach (var canale in new[] { "SS", "SC" })
        foreach (var (box, tipo) in new[] { ("BOX41", 1), ("BOX14", 1), ("BOX1_PoP", 2), ("BOX15", 2) })
        {
            Assert.Equal(agenzia.GetStileForField(prima, combinazione, campo, box, canale, tipo),
                agenzia.GetStileForField(mappa, combinazione, campo, box, canale, tipo));
        }
    }
}
