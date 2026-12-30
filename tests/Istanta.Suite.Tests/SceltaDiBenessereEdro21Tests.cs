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
/// I20-1053: in Edro21 una ref con distintivita' BENESSERE nella sezione SCELTE DI BENESSERE ha la
/// meccanica sdb, ma deve uscire col box normale. La combinazione assegnata resta quella; cambiano
/// la meccanica su cui si decide la grafica (AgenziaLib) e il box scelto da SourceFrameworkCss.
/// IST-594: lo stesso per le ref tipiche (TIPICO, TIPICO_*) con meccanica bdp nella sezione BUONO DEL
/// PAESE, nei box del format vecchio: box normale a base bianca, senza testata ne' logo BDP.
/// </summary>
public class SceltaDiBenessereEdro21Tests : IDisposable
{
    private static Dictionary<string, object> Record(string combinazione, string? distintivita, string? sezione)
    {
        var r = new Dictionary<string, object>
        {
            ["Referenza.Codice"] = "A1",
            ["combinazioneAssegnata"] = combinazione
        };
        if (distintivita != null)
        {
            r["distintivita"] = distintivita;
        }
        if (sezione != null)
        {
            r["sezione"] = sezione;
        }
        return r;
    }

    /* ---- la meccanica grafica (AgenziaLib) ---- */

    [Theory]
    [InlineData("TP_MM_sdb", "BENESSERE", "SCELTE DI BENESSERE", "TP_MM")]
    [InlineData("TP_MM_sdb", "benessere", "Scelte di Benessere", "TP_MM")]
    [InlineData("MM_sdb_KgL", "BENESSERE", "FOCUS SCELTE DI BENESSERE", "MM_KgL")]
    public void Una_ref_benessere_nella_sezione_scelte_di_benessere_perde_sdb_nella_grafica(
        string combinazione, string distintivita, string sezione, string attesa)
    {
        var record = Record(combinazione, distintivita, sezione);

        Assert.True(SceltaDiBenessereEdro21.BoxNormaleInSezioneSdb(record));
        Assert.Equal(attesa, SceltaDiBenessereEdro21.MeccanicaGrafica(record));
        // La combinazione assegnata non si tocca: etichette, revisione e confronti la leggono ancora.
        Assert.Equal(combinazione, record["combinazioneAssegnata"]);
    }

    [Theory]
    [InlineData("TP_MM_sdb", "BENESSERE", "BENESSERE")]
    [InlineData("TP_MM_sdb", "BENESSERE", "FRUTTA E VERDURA")]
    [InlineData("TP_MM_sdb", "TIPICO", "SCELTE DI BENESSERE")]
    [InlineData("TP_MM_sdb", "", "SCELTE DI BENESSERE")]
    [InlineData("TP_MM_sdb", null, "SCELTE DI BENESSERE")]
    [InlineData("TP_MM_sdb", "BENESSERE", null)]
    [InlineData("TP_MM", "BENESSERE", "SCELTE DI BENESSERE")]
    [InlineData("TP_MM_bdp", "BENESSERE", "SCELTE DI BENESSERE")]
    public void Negli_altri_casi_la_grafica_segue_la_combinazione_assegnata(string combinazione, string? distintivita, string? sezione)
    {
        var record = Record(combinazione, distintivita, sezione);

        Assert.False(SceltaDiBenessereEdro21.BoxNormaleInSezioneSdb(record));
        Assert.Equal(combinazione, SceltaDiBenessereEdro21.MeccanicaGrafica(record));
    }

    [Fact]
    public void Un_record_nullo_o_senza_combinazione_non_fa_saltare_nulla()
    {
        Assert.False(SceltaDiBenessereEdro21.BoxNormaleInSezioneSdb(null!));
        Assert.Equal("", SceltaDiBenessereEdro21.MeccanicaGrafica(null!));
        Assert.Equal("", SceltaDiBenessereEdro21.MeccanicaGrafica(new Dictionary<string, object>()));
    }

    /* ---- il box (SourceFrameworkCss di Edro21, valutato da Istanta) ---- */

    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "i20-1053-" + Guid.NewGuid().ToString("N"));

    public SceltaDiBenessereEdro21Tests()
    {
        Directory.CreateDirectory(_cartella);
    }

    public void Dispose()
    {
        Directory.Delete(_cartella, true);
    }

    private sealed class FabbricaSenzaConnessione<T> : IDbContextFactory<T> where T : DbContext
    {
        private readonly Func<T> _crea;
        public FabbricaSenzaConnessione(Func<T> crea) => _crea = crea;
        public T CreateDbContext() => _crea();
    }

    /// Il controller vero, con contesti che non aprono mai una connessione (come in
    /// ModifichePendentiTests) e l'external source in una cartella vuota: il FrameworkCss gli si passa.
    private MenaboController Controller()
    {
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

    private string CodiceBox(string combinazione, string? distintivita, string? sezione)
    {
        // Si rilegge a ogni chiamata: la valutazione riscrive i Value delle regole.
        var frameDB = JObject.Parse(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceFrameworkCss.json")))
            .ToObject<DbFrameworkCss>();
        var item = new ArticoloInRevisione
        {
            recordInTracciato = Record(combinazione, distintivita, sezione),
            allEtichette = new List<string>()
        };

        return Controller().IdentificaCodiceBox(item, frameDB);
    }

    [Fact]
    public void Il_caso_della_issue_esce_col_box_normale()
    {
        Assert.Equal("BOX1", CodiceBox("TP_MM_sdb", "BENESSERE", "SCELTE DI BENESSERE"));
        Assert.Equal("BOX1", CodiceBox("TP_MM_sdb", "Benessere", "scelte di benessere"));
    }

    [Theory]
    [InlineData("TP_MM_sdb", "BENESSERE", "BENESSERE")]
    [InlineData("TP_MM_sdb", "BENESSERE", "FRUTTA E VERDURA")]
    [InlineData("TP_MM_sdb", "TIPICO", "SCELTE DI BENESSERE")]
    [InlineData("TP_MM_sdb", "", "")]
    [InlineData("TP_MM_bdp", "BENESSERE", "SCELTE DI BENESSERE")]
    public void Gli_altri_sdb_e_i_bdp_restano_BOX12(string combinazione, string distintivita, string sezione)
    {
        Assert.Equal("BOX12", CodiceBox(combinazione, distintivita, sezione));
    }

    [Fact]
    public void Una_combinazione_senza_sdb_ne_bdp_non_cambia()
    {
        Assert.Equal("BOX1", CodiceBox("TP_MM", "BENESSERE", "SCELTE DI BENESSERE"));
    }

    /* ---- IST-594: le ref tipiche nella sezione Buono del Paese ---- */

    [Theory]
    [InlineData("TP_MM_bdp", "TIPICO", "BUONO DEL PAESE", "TP_MM")]
    [InlineData("TP_MM_bdp", "TIPICO_BRAND", "BUONO DEL PAESE", "TP_MM")]
    [InlineData("TP_MM_KgL_bdp", "tipico_sapori", "Il Buono del Paese", "TP_MM_KgL")]
    [InlineData("PERCENTO_MM_bdp", "Tipico", "FOCUS BUONO DEL PAESE", "PERCENTO_MM")]
    public void Una_ref_tipica_nella_sezione_buono_del_paese_perde_bdp_nella_grafica(
        string combinazione, string distintivita, string sezione, string attesa)
    {
        var record = Record(combinazione, distintivita, sezione);

        Assert.True(SceltaDiBenessereEdro21.BoxNormaleInSezioneBdp(record));
        Assert.False(SceltaDiBenessereEdro21.BoxNormaleInSezioneSdb(record));
        Assert.Equal(attesa, SceltaDiBenessereEdro21.MeccanicaGrafica(record));
        // Come per SDB, la combinazione assegnata resta quella.
        Assert.Equal(combinazione, record["combinazioneAssegnata"]);
    }

    [Theory]
    // Ref tipica in un'altra sezione: resta Buono del Paese.
    [InlineData("TP_MM_bdp", "TIPICO", "FRESCHISSIMI")]
    // Sezione Buono del Paese con una ref non tipica: resta Buono del Paese.
    [InlineData("TP_MM_bdp", "BENESSERE", "BUONO DEL PAESE")]
    [InlineData("TP_MM_bdp", "", "BUONO DEL PAESE")]
    [InlineData("TP_MM_bdp", null, "BUONO DEL PAESE")]
    [InlineData("TP_MM_bdp", "TIPICO", null)]
    // Senza meccanica bdp non c'e' niente da togliere.
    [InlineData("TP_MM", "TIPICO", "BUONO DEL PAESE")]
    // La sezione Scelte di Benessere non fa togliere bdp.
    [InlineData("TP_MM_bdp", "TIPICO", "SCELTE DI BENESSERE")]
    public void Negli_altri_casi_bdp_resta_nella_grafica(string combinazione, string? distintivita, string? sezione)
    {
        var record = Record(combinazione, distintivita, sezione);

        Assert.False(SceltaDiBenessereEdro21.BoxNormaleInSezioneBdp(record));
        Assert.Equal(combinazione, SceltaDiBenessereEdro21.MeccanicaGrafica(record));
    }

    [Fact]
    public void Un_record_nullo_non_e_un_box_normale_bdp()
    {
        Assert.False(SceltaDiBenessereEdro21.BoxNormaleInSezioneBdp(null!));
        Assert.False(SceltaDiBenessereEdro21.BoxNormaleInSezioneBdp(new Dictionary<string, object>()));
    }

    [Fact]
    public void Il_caso_del_commento_esce_col_box_normale()
    {
        Assert.Equal("BOX1", CodiceBox("TP_MM_bdp", "TIPICO", "BUONO DEL PAESE"));
        Assert.Equal("BOX1", CodiceBox("TP_MM_bdp", "TIPICO_BRAND", "buono del paese"));
        Assert.Equal("BOX1", CodiceBox("TP_MM_bdp", "Tipico_Sapori", "FOCUS BUONO DEL PAESE"));
    }

    [Theory]
    [InlineData("TP_MM_bdp", "TIPICO", "FRESCHISSIMI")]
    [InlineData("TP_MM_bdp", "BENESSERE", "BUONO DEL PAESE")]
    [InlineData("TP_MM_bdp", "", "")]
    public void Gli_altri_bdp_restano_BOX12(string combinazione, string distintivita, string sezione)
    {
        Assert.Equal("BOX12", CodiceBox(combinazione, distintivita, sezione));
    }

    [Fact]
    public void Il_ramo_bdp_di_getLoghiEBolliNew_legge_la_meccanica_grafica()
    {
        // Senza la meccanica grafica il box normale avrebbe ancora la testata (sfondo_bdp) e il logo BDP.
        var sorgente = File.ReadAllText(DllAgenziaLibTests.TrovaFile("AgenziaLib/Edro21.cs")).Replace("\r", "");
        var inizio = sorgente.IndexOf("protected Dictionary<string, string> getLoghiEBolliNew(", StringComparison.Ordinal);
        Assert.True(inizio > 0, "getLoghiEBolliNew non c'e' piu'");
        var corpo = sorgente.Substring(inizio);

        var ramo = corpo.IndexOf("SceltaDiBenessereEdro21.MeccanicaGrafica(oItem).ToLower().Contains(\"_bdp\")", StringComparison.Ordinal);
        Assert.True(ramo > 0, "il ramo bdp non legge la meccanica grafica");
        var sfondo = corpo.IndexOf("sfondo = \"sfondo_bdp\";", StringComparison.Ordinal);
        Assert.True(sfondo > ramo && sfondo - ramo < 400, "sfondo_bdp non sta nel ramo della meccanica grafica");
        Assert.DoesNotContain("oItem[key_combinazioneAssegnata].ToString().ToLower().Contains(\"_bdp\")", corpo);
    }

    /* ---- I20-1055: le azioni Forza e Rimuovi format SDB ---- */

    private static List<(string Campo, IstantaLib.OperatoreCondizione Operatore, string Value)> Regole(IstantaLib.CambioStrutturale azione)
        => azione.Condizione.Single().Regole.Select(r => (r.Campo, r.Operatore, r.Value)).ToList();

    [Theory]
    [InlineData("Forza format SDB")]
    [InlineData("Rimuovi format SDB")]
    public void Nella_sezione_Scelte_di_Benessere_le_azioni_SDB_non_si_offrono(string titolo)
    {
        // Le definizioni di riserva in AgenziaLib, che il Plugin usa se il SourceCustomPlugin non ne ha.
        var azione = new Edro21().GetCambioStrutturalePath().Single(a => a.Titolo == titolo);

        Assert.Contains(("sezione", IstantaLib.OperatoreCondizione.NotContains, "scelte di benessere"), Regole(azione));
    }

    [Theory]
    [InlineData("Forza format SDB")]
    [InlineData("Rimuovi format SDB")]
    public void La_riserva_in_AgenziaLib_e_il_SourceCustomPlugin_di_Edro21_hanno_le_stesse_condizioni(string titolo)
    {
        var json = JObject.Parse(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json")));
        var dalSource = json["cambiStrutturali"]!.ToObject<List<IstantaLib.CambioStrutturale>>()!.Single(a => a.Titolo == titolo);
        var dallaRiserva = new Edro21().GetCambioStrutturalePath().Single(a => a.Titolo == titolo);

        Assert.Equal(Regole(dallaRiserva), Regole(dalSource));
    }
}
