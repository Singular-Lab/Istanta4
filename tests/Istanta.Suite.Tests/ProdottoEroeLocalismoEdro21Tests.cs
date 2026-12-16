using AgenziaLib;
using Istanta.Controllers;
using Istanta.Models;
using Istanta.Models_2;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using Newtonsoft.Json.Linq;
using Xunit;
using Caso = Istanta.Suite.Tests.EsportazioneEdro21BoxVecchiTests.Caso;

namespace Istanta.Suite.Tests;

/// <summary>
/// IST-595: il prodotto eroe localismo (sezione PRODOTTO EROE LOCALISMO, tema PRODEROELOCAL) di Edro21 e' una
/// referenza come le altre: non prende l'etichetta MZLOC e nei box vecchi tiene la base e i campi della sua
/// meccanica. Il focus localismo (sezione FOCUS LOCALISMO, tema FLOCALISMO) resta com'era, senza base.
/// </summary>
public class ProdottoEroeLocalismoEdro21Tests : IDisposable
{
    private const string Etichetta = "MZLOC";

    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "eroe-localismo-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_cartella))
        {
            Directory.Delete(_cartella, true);
        }
    }

    /* ---- l'etichetta, con l'etichettatura vera del MenaboController ---- */

    private sealed class FabbricaSenzaConnessione<T> : IDbContextFactory<T> where T : DbContext
    {
        private readonly Func<T> _crea;
        public FabbricaSenzaConnessione(Func<T> crea) => _crea = crea;
        public T CreateDbContext() => _crea();
    }

    private MenaboController Controller()
    {
        Directory.CreateDirectory(_cartella);
        File.Copy(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceEtichetteRef.json"),
            Path.Combine(_cartella, "SourceEtichetteRef.json"), true);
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

    private static ArticoloInRevisione Referenza(string sezione, string tema) => new ArticoloInRevisione
    {
        promo = new Promo { NomePromo = "Promo prova", Context = "[]" },
        recordInTracciato = new Dictionary<string, object>
        {
            ["Referenza.Codice"] = "1234567",
            ["reparto"] = "25",
            ["settore"] = "2501", // etichetta SF (GA): dice se le altre etichette del record sopravvivono
            ["sezione"] = sezione,
            ["tema"] = tema
        },
        allEtichette = new List<string>(),
        etichetteVisual = new List<string>()
    };

    /// Le etichette per lista e per singolo record.
    private List<List<string>> Etichette(string sezione, string tema)
    {
        var controller = Controller();
        return new List<List<string>>
        {
            controller.Etichettatura(new List<ArticoloInRevisione> { Referenza(sezione, tema) }).Single().allEtichette,
            controller.Etichettatura(Referenza(sezione, tema)).allEtichette
        };
    }

    [Theory]
    [InlineData("PRODOTTO EROE LOCALISMO", "PRODEROELOCAL")]
    [InlineData("SEZ. PROVA", "TEMA PROVA")]
    public void Il_prodotto_eroe_localismo_non_e_un_localismo(string sezione, string tema)
    {
        foreach (var etichette in Etichette(sezione, tema))
        {
            Assert.DoesNotContain(Etichetta, etichette);
            Assert.DoesNotContain("LOC", etichette);
            Assert.Contains("SF (GA)", etichette);
        }
    }

    [Fact]
    public void Il_focus_localismo_resta_etichettato()
    {
        foreach (var etichette in Etichette("FOCUS LOCALISMO", "FLOCALISMO"))
        {
            Assert.Contains(Etichetta, etichette);
            Assert.Contains("SF (GA)", etichette);
        }
    }

    /* ---- il tema della riga ---- */

    [Theory]
    [InlineData("FLOCALISMO", true)]
    [InlineData("loc", true)]
    [InlineData("LOC Mensile", true)]
    [InlineData("PRODEROELOCAL", false)]
    [InlineData("proderoelocal", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Tema_del_localismo(string? tema, bool atteso)
    {
        Assert.Equal(atteso, Edro21.ETemaLocale(tema!));
    }

    /* ---- l'esportazione vera, volantino e PoP ---- */

    /// Le combinazioni del format vecchio che la regola del localismo toccava.
    public static IEnumerable<object[]> Meccaniche() =>
        from pop in new[] { false, true }
        from m in new[]
        {
            (box: "BOX6", combinazione: "TP_MM_mercato_boxetto"),
            (box: "BOX6", combinazione: "PERCENTO_MM_ALL"),
            (box: "BOX1", combinazione: "TP_MM"),
            (box: "BOX1", combinazione: "TP_FID_KgL_mercato"),
            (box: "BOX1", combinazione: "PERCENTO_MM_ALL"),
            (box: "BOX1", combinazione: "PERCENTO_FID_ALL_KgL"),
            (box: "BOX1", combinazione: "PERCENTO_MM_ALL_KgL"),
            (box: "BOX1", combinazione: "PERCENTO_FID_KgL"),
            (box: "BOX1", combinazione: "TP_MM_KgL_inostriori"),
        }
        from canale in new[] { "SS", "SC" }
        select new object[] { m.box, m.combinazione, canale, pop };

    private static JObject Esporta(string box, string combinazione, string canale, bool pop, string sezione, string tema, string[]? etichette = null, string materiale = "")
    {
        var fidelity = combinazione.Contains("FID");
        var uscita = EsportazioneEdro21BoxVecchiTests.Esegui(new Caso
        {
            Id = box,
            Box = box,
            Combinazione = combinazione,
            Canale = canale,
            Area = "LA",
            Territorialita = "inostriori_LA",
            ScontoMM = fidelity ? 0 : 30,
            ScontoFID = fidelity ? 30 : 0,
            Sezione = sezione,
            Tema = tema,
            Materiale = materiale,
            Etichette = etichette ?? Array.Empty<string>()
        }, pop);
        Assert.Equal("", uscita["errors"]!.ToString());
        var record = (JObject)Assert.Single((JArray)uscita["records"]!);
        Assert.Null(record["NoXml"]);
        return record;
    }

    /// I campi che l'esportazione toglie dal box: la base sta nel modello, e si perde solo da qui.
    private static string[] Tolti(JObject record) => record["deletedFields"]!.Select(c => c.ToString()).ToArray();

    [Theory]
    [MemberData(nameof(Meccaniche))]
    public void Il_prodotto_eroe_esce_come_una_referenza_comune(string box, string combinazione, string canale, bool pop)
    {
        var eroe = Esporta(box, combinazione, canale, pop, "PRODOTTO EROE LOCALISMO", "PRODEROELOCAL");
        var comune = Esporta(box, combinazione, canale, pop, "SEZ. PROVA", "TEMA PROVA");

        Assert.True(JToken.DeepEquals(comune, eroe), "comune: " + comune + "\neroe: " + eroe);
        Assert.DoesNotContain("base", Tolti(eroe));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Nel_materiale_MZ_conta_il_tema_della_riga(bool pop)
    {
        var eroe = Esporta("BOX1", "TP_MM", "SS", pop, "PRODOTTO EROE LOCALISMO", "PRODEROELOCAL", materiale: "MZ");
        var locale = Esporta("BOX1", "TP_MM", "SS", pop, "SEZ. PROVA", "LOC", materiale: "MZ");

        Assert.DoesNotContain("base", Tolti(eroe));
        Assert.Contains("base", Tolti(locale));
    }

    /// Il riferimento viene dal codice di prima di IST-595: i campi compilati e quelli tolti del focus
    /// localismo per ogni combinazione. Si rigenera con AGGIORNA_RIFERIMENTO_EDRO21=1, e il diff va rivisto.
    [Fact]
    public void Il_focus_localismo_esce_come_prima_e_senza_base()
    {
        var attuale = new JObject();
        foreach (var m in Meccaniche())
        {
            var (box, combinazione, canale, pop) = ((string)m[0], (string)m[1], (string)m[2], (bool)m[3]);
            var focus = Esporta(box, combinazione, canale, pop, "FOCUS LOCALISMO", "FLOCALISMO", new[] { Etichetta });
            Assert.Contains("base", Tolti(focus));
            attuale[$"{(pop ? "PoP" : "volantino")} {box} {combinazione} {canale}"] = new JObject
            {
                ["compilati"] = string.Join(", ", focus["compiledFields"]!.Select(f => f["labelName"])),
                ["tolti"] = string.Join(", ", Tolti(focus))
            };
        }

        if (Environment.GetEnvironmentVariable("AGGIORNA_RIFERIMENTO_EDRO21") == "1")
        {
            var cartella = Path.GetDirectoryName(DllAgenziaLibTests.TrovaFile("tests/Istanta.Suite.Tests/Istanta.Suite.Tests.csproj"))!;
            File.WriteAllText(Path.Combine(cartella, "Dati", "FocusLocalismoEdro21.json"), attuale.ToString().Replace("\r\n", "\n") + "\n");
            return;
        }

        var riferimento = JObject.Parse(File.ReadAllText(DllAgenziaLibTests.TrovaFile("tests/Istanta.Suite.Tests/Dati/FocusLocalismoEdro21.json")));
        Assert.Equal(riferimento.ToString(), attuale.ToString());
    }

    [Fact]
    public void Nel_volantino_il_prodotto_eroe_tiene_il_logo_i_nostri_ori()
    {
        var eroe = Esporta("BOX6", "TP_MM_mercato_boxetto", "SS", false, "PRODOTTO EROE LOCALISMO", "PRODEROELOCAL");

        Assert.Contains("INOSTRIORI_LA VOL", eroe["loghiAutomatici"]!.Select(l => l.ToString()));
    }
}
