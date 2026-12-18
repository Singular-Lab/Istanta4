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
/// IST-609: il logo surgelati di Edro21. Esce soltanto sulle referenze del reparto 21 del volantino, nel box
/// del canale Benessity (BOX1_BY) o in un catalogo ricettario (CAT RIC: Tematica CAT e Specifica materiale
/// che comincia con RIC_); negli altri volantini, nei CAT LOC e CAT EV e nel PoP no. Il Plugin lo tratta come
/// il logo attributo italiano: e' fra gli elementi da posizionare a mano dei kit del volantino.
/// </summary>
public class LogoSurgelatiEdro21Tests : IDisposable
{
    private const string Logo = Edro21.LogoSurgelatiEdro21.Sigla;
    private const string SegmentoSurgelati = "2101001001"; // reparto 21

    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "logo-surgelati-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_cartella))
        {
            Directory.Delete(_cartella, true);
        }
    }

    private static string Source(string nome) => File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/" + nome));

    /* ---- l'esportazione ---- */

    /// I loghi di Edro21 con il logo surgelati, che nell'archivio lo carica l'operatore: il test non dipende
    /// da quel caricamento.
    private string LoghiBolliConIlLogo()
    {
        Directory.CreateDirectory(_cartella);
        var loghi = JObject.Parse(Source("SourceLoghiBolli.json"));
        var elenco = (JArray)loghi["source"]!;
        if (!elenco.Any(l => l["sigla"]!.ToString() == Logo))
        {
            elenco.Add(new JObject
            {
                ["id"] = Guid.NewGuid().ToString(),
                ["nome"] = Logo + ".psd",
                ["guidId"] = Guid.NewGuid().ToString(),
                ["sigla"] = Logo,
                ["dataModifica"] = "18/12/2026 10:00:00",
                ["tipo"] = 3,
                ["escluso"] = false
            });
        }
        var percorso = Path.Combine(_cartella, "SourceLoghiBolli.json");
        File.WriteAllText(percorso, loghi.ToString());
        return percorso;
    }

    private string[] Loghi(Action<Caso> prepara, bool pop = false)
    {
        var caso = new Caso { Id = "surgelati", Box = "BOX1", Combinazione = "TP_MM", Canale = "SS", Area = "TO", Segmento = SegmentoSurgelati, Reparto = "21", Territorialita = "inostriori_TO" };
        prepara(caso);
        var uscita = EsportazioneEdro21BoxVecchiTests.Esegui(caso, pop, LoghiBolliConIlLogo());
        Assert.Equal("", uscita["errors"]!.ToString());
        var record = (JObject)Assert.Single((JArray)uscita["records"]!);
        return record["loghiAutomatici"]!.Select(l => l.ToString()).ToArray();
    }

    private static void Benessity(Caso c)
    {
        c.Box = Edro21.BoxBenessity.Codice;
        c.Canale = "BY";
    }

    [Fact]
    public void Nel_Benessity_il_surgelato_ha_solo_il_logo_surgelati()
    {
        Assert.Equal(new[] { Logo }, Loghi(Benessity));
    }

    [Fact]
    public void Nel_Benessity_gli_altri_reparti_restano_senza_loghi()
    {
        Assert.Empty(Loghi(c => { Benessity(c); c.Reparto = "24"; c.Segmento = "2419001001"; }));
    }

    [Fact]
    public void Nel_CAT_RIC_il_surgelato_ha_il_logo_insieme_agli_altri()
    {
        var volantino = Loghi(c => { });
        var catalogo = Loghi(c => c.Etichette = new[] { Edro21.CatalogoRicettario.Etichetta });

        Assert.Contains(Logo, catalogo);
        Assert.NotEmpty(volantino);
        Assert.Equal(volantino.Append(Logo).OrderBy(l => l), catalogo.OrderBy(l => l));
    }

    [Fact]
    public void Nel_CAT_RIC_gli_altri_reparti_non_hanno_il_logo()
    {
        Assert.DoesNotContain(Logo, Loghi(c => { c.Etichette = new[] { Edro21.CatalogoRicettario.Etichetta }; c.Reparto = "24"; c.Segmento = "2419001001"; }));
    }

    [Theory]
    [InlineData("SS", "")]
    [InlineData("SC", "")]
    [InlineData("SS", "CAT LOC")]
    [InlineData("SS", "CAT EV")]
    public void Fuori_dal_Benessity_e_dal_CAT_RIC_il_surgelato_non_ha_il_logo(string canale, string etichetta)
    {
        Assert.DoesNotContain(Logo, Loghi(c =>
        {
            c.Canale = canale;
            if (etichetta != "") c.Etichette = new[] { etichetta };
        }));
    }

    [Fact]
    public void Nel_PoP_il_surgelato_non_ha_il_logo()
    {
        Assert.DoesNotContain(Logo, Loghi(c => { c.Box = "BOX1_PoP"; c.Canale = "SC"; c.Etichette = new[] { Edro21.CatalogoRicettario.Etichetta }; }, pop: true));
    }

    [Fact]
    public void Nel_box_di_un_gruppo_il_logo_e_un_logo_del_prodotto()
    {
        Assert.Contains(Edro21.LogoSurgelatiEdro21.Chiave, LoghiComuniAlGruppoEdro21.LoghiDelProdotto);
    }

    [Fact]
    public void Il_Benessity_tiene_il_logo_surgelati_fra_i_timbri()
    {
        var timbro = Edro21.CatalogoLocale.TimbriDiLavorazione.First();
        var loghi = new Dictionary<string, string> { ["Logo_ADQnaz"] = "x", [timbro] = "y", [Edro21.LogoSurgelatiEdro21.Chiave] = Logo };
        Edro21.BoxBenessity.TieniSoloITimbri(loghi);
        Assert.Equal(new[] { timbro, Edro21.LogoSurgelatiEdro21.Chiave }.OrderBy(k => k), loghi.Keys.OrderBy(k => k));
    }

    /* ---- l'etichetta CAT RIC ---- */

    private sealed class FabbricaSenzaConnessione<T> : IDbContextFactory<T> where T : DbContext
    {
        private readonly Func<T> _crea;
        public FabbricaSenzaConnessione(Func<T> crea) => _crea = crea;
        public T CreateDbContext() => _crea();
    }

    private MenaboController Controller()
    {
        Directory.CreateDirectory(_cartella);
        File.WriteAllText(Path.Combine(_cartella, "SourceEtichetteRef.json"), Source("SourceEtichetteRef.json"));
        File.WriteAllText(Path.Combine(_cartella, "SourceCustomPlugin.json"), Source("SourceCustomPlugin.json"));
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

    private static ArticoloInRevisione Referenza(string tema, string? specifica) => new ArticoloInRevisione
    {
        promo = new Promo
        {
            NomePromo = "Promo prova",
            Context = new JArray(
                new JObject { ["nome_field"] = "tema", ["user_value"] = tema },
                new JObject { ["nome_field"] = "mz_name", ["user_value"] = specifica }).ToString()
        },
        promoTracciati = new PromoTracciati { Canale = "SS", Area = "TO" },
        recordInTracciato = new Dictionary<string, object>
        {
            ["Referenza.Codice"] = "1234567",
            ["reparto"] = "21",
            ["settore"] = "2101",
            ["ruolo"] = "BASE",
            ["distintivita"] = "",
            ["sezione"] = "",
            ["combinazioneAssegnata"] = "TP_MM"
        },
        allEtichette = new List<string>(),
        etichetteVisual = new List<string>()
    };

    [Theory]
    [InlineData("MZ", "RIC_INVERNO", true)]
    [InlineData("MZ", "ric_natale", true)]
    [InlineData("MZ", "LOC", false)]
    [InlineData("MZ", "EV_COLAZIONE", false)]
    [InlineData("MZ", "RICETTE", false)]
    [InlineData("MZ", "", false)]
    [InlineData("MZ", null, false)]
    [InlineData("VOL", "RIC_INVERNO", false)]
    public void Riconosce_il_catalogo_ricettario(string tema, string? specifica, bool atteso)
    {
        var controller = Controller();
        foreach (var etichette in new[]
        {
            controller.Etichettatura(new List<ArticoloInRevisione> { Referenza(tema, specifica) }).Single().allEtichette,
            controller.Etichettatura(Referenza(tema, specifica)).allEtichette
        })
        {
            Assert.Equal(atteso, etichette.Contains(Edro21.CatalogoRicettario.Etichetta));
        }
    }

    /* ---- il Plugin: da posizionare a mano ---- */

    [Fact]
    public void Il_logo_e_da_posizionare_a_mano_nei_kit_del_volantino_e_nel_Benessity()
    {
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(Source("SourceFrameworkCss.json"))!;
        var etichetta = "*" + Logo + "*";
        foreach (var canali in new[] { new[] { "SC" }, new[] { "SS", "CN", "CY" } })
        {
            var kit = Assert.Single(root.dbRidimensionamentiAllineamenti.modificheCssPerKit,
                k => k.kit.canaliValidi.SequenceEqual(canali) && k.kit.kitTipoLavorazioniValide.SequenceEqual(new[] { 1 }));
            var predefinita = Assert.Single(kit.operazioniPerBox, v => v.nomiBox.Count == 0);
            Assert.Equal(new[] { "*logo_attributo_it*", etichetta }, predefinita.elementiDaPosizionare);
        }
        var benessity = Assert.Single(root.dbRidimensionamentiAllineamenti.modificheCssPerKit, k => k.kit.canaliValidi.Contains("BY"));
        Assert.Equal(new[] { etichetta }, Assert.Single(benessity.operazioniPerBox).elementiDaPosizionare);
        var pop = Assert.Single(root.dbRidimensionamentiAllineamenti.modificheCssPerKit, k => k.kit.kitTipoLavorazioniValide.SequenceEqual(new[] { 2 }));
        Assert.All(pop.operazioniPerBox, v => Assert.Empty(v.elementiDaPosizionare));
    }
}
