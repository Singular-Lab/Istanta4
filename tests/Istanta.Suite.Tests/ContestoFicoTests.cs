using Istanta.Controllers;
using Istanta.Models;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-c8f3bc15: il context con cui Fidelity apre Istanta dall'hub (/LoginController/oauth/landed).
/// Un context che non si legge deve dire perche', invece di sparire dietro un 400 no_login: su
/// un'installazione nuova fico:secretKey era vuota e il guasto veniva cercato in Olimpo.
/// </summary>
public class ContestoFicoTests
{
    private const string Segreto = "segreto-di-prova-della-suite";
    private const string ChiavePubblica = "eb7a82f4-0000-4000-8000-000000000001";

    // Lo stesso JSON che prepara Fidelity in HubController.getFicoContext
    private static string ContextDiFidelity(string segreto, string json) => Crypto.EncryptString(json, segreto);

    private static string ContextValido(string segreto) =>
        ContextDiFidelity(segreto, $"{{\"publicKey\":\"{ChiavePubblica}\",\"codicePosizione\":\"\",\"route\":\"SyncFoto\"}}");

    [Fact]
    public void ContextCifratoConLoStessoSegretoSiLegge()
    {
        string? errore = LoginController.LeggiContextFico(ContextValido(Segreto), Segreto, out FicoAuthUrlMetaData? meta);

        Assert.Null(errore);
        Assert.NotNull(meta);
        Assert.Equal(ChiavePubblica, meta!.publicKey);
        Assert.Equal("SyncFoto", meta.route);
    }

    [Fact]
    public void SegretoDiversoDaFidelityNonEUnNoLogin()
    {
        string? errore = LoginController.LeggiContextFico(ContextValido(Segreto), "un-altro-segreto", out FicoAuthUrlMetaData? meta);

        Assert.Null(meta);
        Assert.NotNull(errore);
        Assert.StartsWith(LoginController.ErroreContextNonLeggibile, errore);
        Assert.Contains("FICO_SECRET", errore);
        Assert.DoesNotContain("no_login", errore);
        Assert.DoesNotContain("un-altro-segreto", errore);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void SegretoNonConfigurato(string? segreto)
    {
        string? errore = LoginController.LeggiContextFico(ContextValido(Segreto), segreto, out FicoAuthUrlMetaData? meta);

        Assert.Null(meta);
        Assert.NotNull(errore);
        Assert.StartsWith(LoginController.ErroreContextNonLeggibile, errore);
        Assert.Contains("non configurata", errore);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void ContextAssente(string? context)
    {
        string? errore = LoginController.LeggiContextFico(context, Segreto, out FicoAuthUrlMetaData? meta);

        Assert.Null(meta);
        Assert.NotNull(errore);
        Assert.Contains("manca il parametro context", errore);
    }

    [Fact]
    public void ContextNonBase64()
    {
        string? errore = LoginController.LeggiContextFico("!!!non-e-un-context!!!", Segreto, out FicoAuthUrlMetaData? meta);

        Assert.Null(meta);
        Assert.NotNull(errore);
        Assert.StartsWith(LoginController.ErroreContextNonLeggibile, errore);
    }

    [Fact]
    public void ContextSenzaChiavePubblica()
    {
        string context = ContextDiFidelity(Segreto, "{\"codicePosizione\":\"\",\"route\":\"\"}");

        string? errore = LoginController.LeggiContextFico(context, Segreto, out FicoAuthUrlMetaData? meta);

        Assert.Null(meta);
        Assert.NotNull(errore);
        Assert.Contains("chiave pubblica", errore);
    }
}
