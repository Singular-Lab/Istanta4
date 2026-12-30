using AgenziaLib;
using Istanta.Controllers;
using Istanta.Models;
using Istanta.Models_2;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-483301c2: le meccaniche di Famila e Famila Market dalla "Guida volantino Etruria Retail". Le
/// regole raffinate (parola intera, nota per insegna, linea, punti) le applica AgenziaLib
/// all'importazione (FamilaRegole, Famila.PreparaRecord); il box lo sceglie Istanta con le etichette
/// ref e i livelli del CssFramework veri di Famila, nell'ordine della guida.
/// Dati di prova inventati: nessun dato della lista reale.
/// </summary>
public class FamilaMeccanicheTests : IDisposable
{
    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "famila-meccaniche-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_cartella))
        {
            Directory.Delete(_cartella, true);
        }
    }

    /* ---- le regole sul testo ---- */

    [Theory]
    [InlineData("BISCOTTI BIO 300GR", "BIO", true)]
    [InlineData("BIOSCOTTO MULINO 250G", "BIO", false)]
    [InlineData("PASTA 500G.SELEX", "SELEX", true)]
    [InlineData("YOGURT SELEXIA", "SELEX", false)]
    [InlineData("Caffè Qualità", "CAFFE QUALITA", true)]
    [InlineData("", "BIO", false)]
    public void La_parola_intera_non_si_trova_dentro_un_altra_parola(string testo, string parola, bool atteso)
    {
        Assert.Equal(atteso, FamilaRegole.ContieneParola(testo, parola));
    }

    [Theory]
    [InlineData("PASSATA SELEX 700G", true)]
    [InlineData("OLIO EVO 1LT SELE", true)]
    [InlineData("TONNO 3X80G SEL", true)]
    [InlineData("BISCOTTI SLX", true)]
    [InlineData("FARINA TIPO 1 N.C", true)]
    [InlineData("PANE SELEZIONE", false)]
    [InlineData("SELEZIONE ORO 200G", false)]
    public void Riconosce_la_descrizione_Selex(string descrizione, bool atteso)
    {
        Assert.Equal(atteso, FamilaRegole.DescrizioneSelex(descrizione));
    }

    [Theory]
    [InlineData("PECORINO SAPER DI SAPORI", true)]
    [InlineData("SALAME S.SAPO 200G", true)]
    [InlineData("PROSCIUTTO S.S", true)]
    [InlineData("MORTADELLA SDS", true)]
    [InlineData("LATTOS.SAPOR 1LT", false)]
    public void Riconosce_la_descrizione_Saper_di_Sapori(string descrizione, bool atteso)
    {
        Assert.Equal(atteso, FamilaRegole.DescrizioneSaperDiSapori(descrizione));
    }

    [Theory]
    [InlineData("solo store", "FAMS", true)]
    [InlineData("solo store", "FAMM", false)]
    [InlineData("mkt in evidenza", "FAMM", true)]
    [InlineData("mkt in evidenza", "FAMS", false)]
    [InlineData("rosse: bomba salumi", "FAMS", true)]
    [InlineData("rosse: bomba salumi", "FAMM", true)]
    [InlineData("rosse: bomba salumi", "AeOU", false)]
    [InlineData("famila mkt bomba salumi", "FAMM", true)]
    [InlineData("famila mkt bomba salumi", "FAMS", false)]
    [InlineData("a&o express in evidenza", "FAMS", false)]
    [InlineData("a&o express in evidenza", "AeOF", true)]
    [InlineData("bomba salumi", "FAMS", true)]
    [InlineData("bomba salumi", "BFS", true)]
    [InlineData("RADIO FAMILA", "AeOU", true)]
    [InlineData("", "FAMS", true)]
    public void La_nota_vale_per_le_insegne_che_nomina_o_per_tutte(string nota, string canale, bool atteso)
    {
        Assert.Equal(atteso, FamilaRegole.NotaValePerCanale(nota, canale));
    }

    [Theory]
    [InlineData("sc.25% alle casse linea vitalis.mettere come esempio", true)]
    [InlineData("mettere esempio linea dash", true)]
    [InlineData("30% - mulino bianco", true)]
    [InlineData("Novità una foto esempio", false)]
    [InlineData("bomba salumi", false)]
    public void Riconosce_la_nota_della_linea(string nota, bool atteso)
    {
        Assert.Equal(atteso, FamilaRegole.NotaLinea(nota));
    }

    [Fact]
    public void Ricava_il_nome_della_linea_e_i_punti_da_scalare_dalla_nota()
    {
        Assert.Equal("Linea Vitalis", FamilaRegole.NomeLinea("sc.25% alle casse linea vitalis.mettere come esempio"));
        Assert.Equal("Linea Mulino Bianco", FamilaRegole.NomeLinea("30% - mulino bianco"));
        Assert.Equal("", FamilaRegole.NomeLinea("bomba salumi"));

        var punti = FamilaRegole.PuntiDaScalare("scalando 100 punti €6.99");
        Assert.NotNull(punti);
        Assert.Equal("100", punti!.Value.punti);
        Assert.Equal(6.99m, punti.Value.prezzo);
        Assert.Null(FamilaRegole.PuntiDaScalare("scalando punti"));
    }

    [Theory]
    [InlineData("30%", 30)]
    [InlineData("33,5%", 33)]
    [InlineData("-20%", 20)]
    [InlineData("25", 25)]
    [InlineData("PN", null)]
    [InlineData("TP", null)]
    [InlineData("0%", null)]
    [InlineData("", null)]
    public void Lo_sconto_e_la_percentuale_di_Azione_Pubblico_TP_e_PN_non_sono_sconti(string azione, int? atteso)
    {
        Assert.Equal(atteso, FamilaRegole.PercentualeIntera(azione));
        Assert.Equal(atteso != null, FamilaRegole.ConSconto(azione));
    }

    [Theory]
    [InlineData("0,5", "KG", "PZ", "40", "gr 500")]
    [InlineData("1.5", "KG", "PZ", "40", "kg 1,5")]
    [InlineData("0,33", "LT", "PZ", "42", "cl 33")]
    [InlineData("0,75", "LT", "PZ", "44", "ml 750")]
    [InlineData("2", "LT", "PZ", "42", "lt 2")]
    [InlineData("1", "PZ", "PZ", "40", "")]
    [InlineData("0,5", "KG", "KG", "40", "")]
    [InlineData("", "KG", "PZ", "40", "")]
    public void Propone_il_formato_da_Peso_e_Contenuto(string peso, string contenuto, string umRp, string area, string atteso)
    {
        Assert.Equal(atteso, FamilaRegole.GrammaturaProposta(peso, contenuto, umRp, area));
    }

    [Fact]
    public void La_data_del_weekend_e_DAL_giorno_mese()
    {
        Assert.Equal("DAL 3 DICEMBRE", FamilaRegole.DataWeekend("03/12/2026"));
        Assert.Equal("DAL 14 MARZO", FamilaRegole.DataWeekend("2026-03-14"));
        Assert.Equal("", FamilaRegole.DataWeekend(""));
    }

    /* ---- il box, scelto da Istanta con le etichette e i livelli veri di Famila ---- */

    private static string Source(string nome) => File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Famila/" + nome));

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

    /// Una riga della lista, preparata dall'importazione di Famila per il canale e la lista indicati.
    internal static Dictionary<string, object> Riga(string descrizione = "PASTA DI SEMOLA 500G", string tipoOfferta = "PN",
        string note = "", string desPromo2 = "", string azione = "PN", string canale = "FAMS", string label = "main",
        Dictionary<string, object>? extra = null)
    {
        var rec = new Dictionary<string, object>
        {
            ["Referenza.Codice"] = "100200",
            ["codice_variante"] = "1",
            ["Descrizioni.Descrizione1"] = descrizione,
            ["Descrizioni.Peso"] = "0,5",
            ["Descrizioni.Um"] = "KG",
            ["tipo_offerta"] = tipoOfferta,
            ["note"] = note,
            ["Descrizione_depliant"] = desPromo2,
            ["txt_sconto"] = azione,
            ["prezzo_promo"] = "1,99",
            ["prezzo_continuo"] = "2,49",
            ["prezzo_promo_kgl"] = "3,98",
            ["unita_vendita"] = "PZ",
            ["codice_area"] = "40",
            ["descrizione_area"] = "DROGHERIA ALIMENTARE",
            ["inizio_promo"] = "03/12/2026",
            ["fine_promo"] = "13/12/2026",
            ["combinazioneAssegnata"] = "4x4"
        };
        foreach (var kv in extra ?? new Dictionary<string, object>())
        {
            rec[kv.Key] = kv.Value;
        }
        Famila.PreparaRecord(rec, canale, label);
        return rec;
    }

    private string Box(Dictionary<string, object> rec)
    {
        var controller = Controller();
        var item = new ArticoloInRevisione
        {
            recordInTracciato = rec,
            allEtichette = new List<string>(),
            etichetteVisual = new List<string>()
        };
        // Si rilegge a ogni chiamata: la valutazione riscrive i Value delle regole.
        var regole = JObject.Parse(Source("SourceFrameworkCss.json")).ToObject<DbFrameworkCss>();
        return controller.IdentificaCodiceBox(controller.Etichettatura(item), regole);
    }

    public static IEnumerable<object[]> CasiMeccanica() => new[]
    {
        new object[] { "regola 1: FT", Riga(tipoOfferta: "FT", desPromo2: "S/COSTO"), "BOX_JOLLY" },
        new object[] { "regola 2: lista sprint", Riga(label: "sprint", desPromo2: "S/COSTO"), "BOX_SPRINT" },
        new object[] { "regola 3: S/COSTO", Riga(desPromo2: "S/COSTO", note: "testimonial"), "BOX_SOTTOCOSTO" },
        new object[] { "regola 4: testimonial", Riga(note: "Testimonial: Mario", tipoOfferta: "FN"), "BOX_ETRURIA_ESCLUSIVI" },
        new object[] { "regola 4: speciale", Riga(note: "speciale per sapori di etruria"), "BOX_ETRURIA_ESCLUSIVI" },
        new object[] { "regola 5: freschissimi", Riga(note: "Sapori di Etruria Toscana"), "BOX_ETRURIA_FRESCHISSIMI" },
        new object[] { "regola 7: bomba", Riga(note: "bomba salumi"), "BOX_EVIDENZA_FRESCHISSIMI" },
        new object[] { "regola 8: linea", Riga(note: "sc.25% alle casse linea vitalis.mettere come esempio"), "BOX_LINEA" },
        new object[] { "regola 9: punti", Riga(note: "scalando 100 punti €6.99"), "BOX_PUNTI" },
        new object[] { "regola 10: weekend", Riga(desPromo2: "PROMO WEEK END"), "BOX_WEEKEND" },
        new object[] { "regola 11: selex", Riga(descrizione: "PASSATA SELEX 700G", tipoOfferta: "FN"), "BOX_SELEX" },
        new object[] { "regola 11: selex in ortofrutta no", Riga(descrizione: "INSALATA SELEX", desPromo2: "ORTOFRUTTA"), "BOX_STD" },
        new object[] { "regola 11: selex in carni a Famila no", Riga(descrizione: "HAMBURGER SELEX", desPromo2: "CARNI"), "BOX_STD" },
        new object[] { "regola 11: selex mixology no", Riga(descrizione: "TONICA SELEX", note: "mixology"), "BOX_STD" },
        new object[] { "regola 12: saper di sapori", Riga(descrizione: "PECORINO S.SAPO"), "BOX_SELEX_SAPER" },
        new object[] { "regola 13: FN", Riga(tipoOfferta: "FN"), "BOX_FID" },
        new object[] { "regola 14: il resto", Riga(), "BOX_STD" },
        new object[] { "nota di un'altra insegna", Riga(note: "solo market bomba salumi", canale: "FAMS"), "BOX_STD" },
        new object[] { "nota dell'insegna", Riga(note: "solo market bomba salumi", canale: "FAMM"), "BOX_EVIDENZA_FRESCHISSIMI" },
    };

    [Theory]
    [MemberData(nameof(CasiMeccanica))]
    public void La_meccanica_e_la_prima_regola_vera_della_guida(string caso, Dictionary<string, object> rec, string atteso)
    {
        Assert.True(atteso == Box(rec), caso + ": " + Box(rec));
    }

    [Theory]
    [InlineData("BOX_CONVENIENZA")]
    [InlineData("BOX_2x1")]
    [InlineData("BOX_EXTRA_RISPARMIO")]
    [InlineData("BOX_ETRURIA_ESCLUSIVI_EVID")]
    [InlineData("BOX_STD")]
    public void La_meccanica_forzata_vince_sulle_regole(string forzata)
    {
        var rec = Riga(tipoOfferta: "FN", desPromo2: "S/COSTO");
        rec[FamilaRegole.CampoMeccanicaForzata] = forzata;
        Assert.Equal(forzata, Box(rec));

        // Tolta la meccanica forzata, tornano le regole.
        rec[FamilaRegole.CampoMeccanicaForzata] = "";
        Assert.Equal("BOX_SOTTOCOSTO", Box(rec));
    }
}
