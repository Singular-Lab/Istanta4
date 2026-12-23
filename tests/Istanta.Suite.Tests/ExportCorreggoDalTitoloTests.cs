using Istanta.Controllers;
using IstantaLib;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-7761b5e1: all'esportazione Istanta riconosce l'export Correggo dal titolo del tipo di export,
/// senza spazi ai lati e in minuscolo uguale a "correggo", e non dal codice: il codice e' il nome della
/// joboption di InDesign e si puo' cambiare senza spostare l'export sulla strada normale.
/// </summary>
public class ExportCorreggoDalTitoloTests
{
    private static TipoDiExport Tipo(string? titolo, string codice) =>
        new() { guidID = "11111111-1111-1111-1111-111111111111", titolo = titolo!, codice = codice };

    [Theory]
    [InlineData("Correggo")]
    [InlineData("CORREGGO")]
    [InlineData("correggo")]
    [InlineData("  Correggo ")]
    public void Il_titolo_Correggo_e_l_export_Correggo_qualunque_sia_il_codice(string titolo)
    {
        Assert.True(FicoProcessController.EExportCorreggo(Tipo(titolo, "Qualita_CorreggoWEB")));
    }

    [Fact]
    public void Il_codice_CORREGGO_con_un_altro_titolo_non_e_l_export_Correggo()
    {
        Assert.False(FicoProcessController.EExportCorreggo(Tipo("Stampa web", "CORREGGO")));
    }

    [Theory]
    [InlineData("Qualita_CorreggoWEB")]   // uguale, non "contiene"
    [InlineData("Correggo WEB")]
    [InlineData("")]
    [InlineData(null)]
    public void Un_titolo_diverso_o_vuoto_non_e_l_export_Correggo(string? titolo)
    {
        Assert.False(FicoProcessController.EExportCorreggo(Tipo(titolo, "CORREGGO")));
    }

    [Fact]
    public void Senza_tipo_di_export_non_e_l_export_Correggo()
    {
        Assert.False(FicoProcessController.EExportCorreggo(null));
    }
}
