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
using CatalogoLocale = AgenziaLib.Edro21.CatalogoLocale;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-4af966a1: il catalogo locale (CAT LOC) di Edro21. Lo riconosce l'etichetta CAT LOC, da Tematica CAT
/// e Specifica materiale Catalogo che comincia con LOC; l'esportazione gli da' i loghi nella variante LOC, la
/// dicitura di reparto e la base non visibile nei box del format nuovo.
/// </summary>
public class CatLocEdro21Tests : IDisposable
{
    private const string Etichetta = "CAT LOC";

    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "cat-loc-" + Guid.NewGuid().ToString("N"));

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

    private static ArticoloInRevisione Referenza(params (string nome, string? valore)[] contesto) => new ArticoloInRevisione
    {
        promo = new Promo
        {
            NomePromo = "Promo prova",
            Context = new JArray(contesto.Select(c => (object)new JObject { ["nome_field"] = c.nome, ["user_value"] = c.valore }).ToArray()).ToString()
        },
        recordInTracciato = new Dictionary<string, object>
        {
            ["Referenza.Codice"] = "1234567",
            ["reparto"] = "25",
            ["settore"] = "2501" // etichetta SF (GA): dice se le altre etichette del record sopravvivono
        },
        allEtichette = new List<string>(),
        etichetteVisual = new List<string>()
    };

    /// Le etichette per lista e per singolo record.
    private List<List<string>> Etichette(params (string nome, string? valore)[] contesto)
    {
        var controller = Controller();
        return new List<List<string>>
        {
            controller.Etichettatura(new List<ArticoloInRevisione> { Referenza(contesto) }).Single().allEtichette,
            controller.Etichettatura(Referenza(contesto)).allEtichette
        };
    }

    [Theory]
    [InlineData("LOC")]
    [InlineData("loc")]
    [InlineData("LOC_GENNAIO")]
    [InlineData(" LOC_PRIMAVERA ")]
    public void Tematica_CAT_e_specifica_che_comincia_con_LOC_sono_il_catalogo_locale(string specifica)
    {
        foreach (var etichette in Etichette(("tema", "MZ"), ("mz_name", specifica)))
        {
            Assert.Contains(Etichetta, etichette);
            Assert.Contains("SF (GA)", etichette);
        }
    }

    [Theory]
    [InlineData("MZ", "EV_COLAZIONE")]
    [InlineData("MZ", "EV_LOCALI")]
    [InlineData("MZ", "RIC_ESTATE")]
    [InlineData("MZ", "BLOCCO")]
    [InlineData("MZ", "")]
    [InlineData("VOL", "LOC")]
    [InlineData("LOC", "LOC")]
    public void Gli_altri_cataloghi_e_gli_altri_materiali_no(string tema, string specifica)
    {
        foreach (var etichette in Etichette(("tema", tema), ("mz_name", specifica)))
        {
            Assert.DoesNotContain(Etichetta, etichette);
        }
    }

    [Fact]
    public void Senza_specifica_il_record_tiene_le_altre_etichette()
    {
        foreach (var etichette in Etichette(("tema", "MZ"), ("mz_name", null)).Concat(Etichette(("tema", "MZ"))))
        {
            Assert.DoesNotContain(Etichetta, etichette);
            Assert.Contains("SF (GA)", etichette);
        }
    }

    /* ---- i loghi della territorialita' ---- */

    [Theory]
    [InlineData("inostriori_TO", "21", true, "INOSTRIORI_TO LOC")]
    [InlineData("inostriori_TO", "31", true, "INOSTRIORI_TO_PESCE LOC")]
    [InlineData("inostriori_PI", "31", true, "INOSTRIORI_PI LOC")]
    [InlineData("inostriori_AO", "31", true, "INOSTRIORI_AOSTA LOC")]
    [InlineData("inostriori_SP", "21", true, "INOSTRIORI_generico LOC")]
    [InlineData("inostriori_SP", "31", true, "INOSTRIORI_generico_PESCE LOC")]
    [InlineData("territorio_LA", "31", true, "TERRITORIO_LA LOC")]
    [InlineData("territorio_SP", "21", true, "TERRITORIO_generico LOC")]
    [InlineData("inostriori_TO", "31", false, "INOSTRIORI_TO VOL")]
    [InlineData("inostriori_SP", "21", false, "INOSTRIORI_generico VOL")]
    [InlineData("territorio_AO", "21", false, "TERRITORIO_AOSTA VOL")]
    public void Sigla_del_logo_della_territorialita(string territorialita, string reparto, bool catalogoLocale, string sigla)
    {
        Assert.Equal(sigla, CatalogoLocale.LogoTerritorialita(territorialita, reparto, catalogoLocale));
    }

    [Fact]
    public void Ogni_sigla_prodotta_e_nell_archivio_dei_loghi()
    {
        var archivio = JObject.Parse(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceLoghiBolli.json")))
            .Descendants().OfType<JProperty>().Where(p => p.Name == "sigla").Select(p => p.Value.ToString()).ToHashSet();

        var mancanti = new List<string>();
        foreach (var tipo in new[] { "inostriori", "territorio" })
        foreach (var area in new[] { "TO", "LA", "LI", "EM", "SA", "PI", "AO", "SP" })
        foreach (var reparto in new[] { "21", "31" })
        foreach (var catalogoLocale in new[] { true, false })
        {
            var sigla = CatalogoLocale.LogoTerritorialita(tipo + "_" + area, reparto, catalogoLocale);
            if (!archivio.Contains(sigla)) mancanti.Add(sigla);
        }

        // Il volantino ligure non ha un logo I nostri ori: non esiste, e non esce niente.
        Assert.Equal(new[] { "INOSTRIORI_LI VOL" }, mancanti.Distinct());
    }

    [Fact]
    public void Restano_i_loghi_della_territorialita_e_i_bolli_di_lavoro()
    {
        var loghi = new Dictionary<string, string>
        {
            ["inostriori"] = "INOSTRIORI_TO LOC", ["sfondo"] = "SFONDO", ["PRIMA_PAGINA"] = "PRIMA_PAGINA",
            ["Logo_BDP"] = "Logo_BDP", ["surgelato"] = "surgelato"
        };

        CatalogoLocale.TieniILoghiAmmessi(loghi, "BASE");

        Assert.Equal(new[] { "PRIMA_PAGINA", "inostriori", "sfondo" }, loghi.Keys.OrderBy(k => k, StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("RICHIAMO B&F", true)]
    [InlineData("b&f", true)]
    [InlineData("BASE", false)]
    [InlineData(null, false)]
    public void La_margherita_bassi_e_fissi_la_decide_il_ruolo(string? ruolo, bool attesa)
    {
        // Messa da una sezione o da un tema, nel catalogo non vale: conta solo il ruolo.
        var loghi = new Dictionary<string, string> { [Edro21.FormatMarchio.LogoBassiFissi] = Edro21.FormatMarchio.LogoBassiFissi };
        CatalogoLocale.TieniILoghiAmmessi(loghi, ruolo!);
        Assert.Equal(attesa, loghi.ContainsKey(Edro21.FormatMarchio.LogoBassiFissi));
    }

    /* ---- l'esportazione vera del volantino ---- */

    private static JObject Esporta(string box, bool catalogoLocale, Action<Caso>? prepara = null)
    {
        var caso = new Caso { Id = box, Box = box, Segmento = "2501001001", Reparto = "25", Territorialita = "inostriori_TO" };
        if (catalogoLocale) caso.Etichette = new[] { Etichetta };
        prepara?.Invoke(caso);
        var uscita = EsportazioneEdro21BoxVecchiTests.Esegui(caso);
        Assert.Equal("", uscita["errors"]!.ToString());
        var record = (JObject)Assert.Single((JArray)uscita["records"]!);
        Assert.Null(record["NoXml"]);
        return record;
    }

    private static string[] Loghi(JObject record) => record["loghiAutomatici"]!.Select(l => l.ToString()).ToArray();

    private static string Descrizione(JObject record) => string.Concat(record["compiledFields"]!
        .Where(f => f["labelName"]!.ToString() == "descrizione").Select(f => f["content"]!.ToString()));

    [Theory]
    [InlineData("BOX101")]
    [InlineData("BOX107")]
    [InlineData("BOX115")]
    public void Nei_box_nuovi_la_base_non_si_vede(string box)
    {
        Assert.Equal(new[] { "base" }, Esporta(box, true)["noRenderAgenzia"]!.Select(v => v.ToString()));
        Assert.Null(Esporta(box, false)["noRenderAgenzia"]);
    }

    [Theory]
    [InlineData("BOX5")]
    [InlineData("BOX8")]
    [InlineData("BOX40")]
    public void Nei_box_vecchi_la_base_resta_e_i_loghi_sono_quelli_del_catalogo_locale(string box)
    {
        var record = Esporta(box, true);
        Assert.Null(record["noRenderAgenzia"]);
        Assert.Contains("INOSTRIORI_TO LOC", Loghi(record));
    }

    [Fact]
    public void I_loghi_del_catalogo_locale_e_quelli_del_volantino()
    {
        Assert.Contains("INOSTRIORI_TO LOC", Loghi(Esporta("BOX101", true)));
        Assert.Contains("INOSTRIORI_TO VOL", Loghi(Esporta("BOX101", false)));
        Assert.Contains(Edro21.FormatMarchio.LogoBassiFissi, Loghi(Esporta("BOX101", true, c => c.Ruolo = "RICHIAMO B&F")));
    }

    [Theory]
    [InlineData("BOX101")]
    [InlineData("BOX5")]
    public void La_dicitura_di_reparto_esce_sempre_con_il_testo_del_volantino(string box)
    {
        Assert.Contains("Reparto Gastronomia", Descrizione(Esporta(box, true)));
        // Nel volantino la gastronomia la mostra solo su richiesta.
        Assert.DoesNotContain("Reparto Gastronomia", Descrizione(Esporta(box, false)));
    }

    [Fact]
    public void Un_reparto_senza_dicitura_ha_la_descrizione_del_volantino()
    {
        static void Dispensa(Caso c) { c.Segmento = "0103010001"; c.Reparto = "1"; }
        Assert.Equal(Descrizione(Esporta("BOX101", false, Dispensa)), Descrizione(Esporta("BOX101", true, Dispensa)));
    }
}
