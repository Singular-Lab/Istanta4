using AgenziaLib;
using Istanta.Models;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-65cf0dd0: il traduttore aree/canali (SourceTraduttoreAC.json) si vede e si modifica dalla
/// pagina Aree/Canali. Il salvataggio accetta solo un elenco JSON di oggetti e altrimenti non tocca il
/// file; il pulsante del file mancante lo crea vuoto e non sovrascrive mai un file che c'e' gia'.
/// </summary>
public class TraduttoreAreeCanaliTests : IDisposable
{
    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "TraduttoreAreeCanaliTests_" + Guid.NewGuid().ToString("N"));

    public TraduttoreAreeCanaliTests()
    {
        Directory.CreateDirectory(_cartella);
    }

    public void Dispose()
    {
        try { Directory.Delete(_cartella, true); } catch { }
    }

    private string File_ => Path.Combine(_cartella, "SourceTraduttoreAC.json");

    private const string Riga = "{\"AreaInput\":\"Toscana\",\"CanaleInput\":\"Iper\",\"AreaOutput\":\"TO\",\"CanaleOutput\":\"SC\",\"GruppoSiti\":\"9999\"}";

    [Theory]
    [InlineData("[]")]
    [InlineData("[" + Riga + "]")]
    [InlineData("[{\"campoNuovo\":1}]")]
    public void Un_elenco_di_oggetti_e_valido(string json)
    {
        Assert.Null(TraduttoreAreeCanali.Valida(json));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("{\"source\":[]}")]
    [InlineData("[1,2]")]
    [InlineData("[" + Riga + ",\"testo\"]")]
    [InlineData("[{\"AreaInput\":")]
    [InlineData("non e' json")]
    public void Un_contenuto_che_non_e_un_elenco_di_oggetti_e_rifiutato(string json)
    {
        Assert.False(string.IsNullOrEmpty(TraduttoreAreeCanali.Valida(json)));
    }

    [Fact]
    public void Il_messaggio_nomina_la_riga_che_non_e_un_oggetto()
    {
        Assert.Contains("riga 2", TraduttoreAreeCanali.Valida("[" + Riga + ",3]"));
    }

    [Fact]
    public void Crea_scrive_un_elenco_vuoto_se_il_file_manca()
    {
        var esito = TraduttoreAreeCanali.Crea(_cartella);

        Assert.True(esito.Esito);
        Assert.Equal("[]", File.ReadAllText(File_));
    }

    [Fact]
    public void Crea_non_sovrascrive_un_traduttore_che_esiste()
    {
        File.WriteAllText(File_, "[" + Riga + "]");

        var esito = TraduttoreAreeCanali.Crea(_cartella);

        Assert.False(esito.Esito);
        Assert.False(string.IsNullOrEmpty(esito.error));
        Assert.Equal("[" + Riga + "]", File.ReadAllText(File_));
    }

    [Fact]
    public void Salva_sostituisce_il_file_e_Edro21_legge_la_riga_nuova()
    {
        File.WriteAllText(File_, "[]");

        var esito = TraduttoreAreeCanali.Salva(_cartella, "[" + Riga + "]");

        Assert.True(esito.Esito);
        // Edro21 lo legge cosi' in importaTracciato.
        var righe = JArray.Parse(File.ReadAllText(File_)).ToObject<List<Edro21AreaCanale>>()!;
        Assert.Equal("SC", Edro21AreaCanale.Cerca(righe, "Toscana", "Iper")!.CanaleOutput);
    }

    [Fact]
    public void Salva_con_un_contenuto_non_valido_lascia_il_file_com_era()
    {
        File.WriteAllText(File_, "[" + Riga + "]");

        var esito = TraduttoreAreeCanali.Salva(_cartella, "{\"source\":[]}");

        Assert.False(esito.Esito);
        Assert.False(string.IsNullOrEmpty(esito.error));
        Assert.Equal("[" + Riga + "]", File.ReadAllText(File_));
    }

    [Fact]
    public void Salva_non_crea_il_file_con_un_contenuto_non_valido()
    {
        TraduttoreAreeCanali.Salva(_cartella, "[1]");

        Assert.False(File.Exists(File_));
    }

    [Theory]
    [InlineData("Edro21")]
    [InlineData("Coopfi")]
    [InlineData("Famila")]
    [InlineData("Pac")]
    [InlineData("Trea")]
    [InlineData("vergine")]
    public void I_traduttori_dei_clienti_nel_repository_sono_validi(string cliente)
    {
        var testo = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/" + cliente + "/SourceTraduttoreAC.json"));

        Assert.Null(TraduttoreAreeCanali.Valida(testo.TrimStart('\uFEFF')));
    }
}
