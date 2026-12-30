using Correggo4.Servizi;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-673: nel menabò avanzato le griglie fra cui si sceglie dipendono dall'area del volantino,
/// perche' l'Agenzia possa applicarle nell'impaginato: B e B1 1x2, 1x3, 2x2, 2x3, 3x3, 4x3; A- 2x2,
/// 2x3, 3x3, 4x3; A 2x3, 2x4, 3x3, 3x4, 4x4, 5x4, 6x4. Senza area restano le sette di prima. L'area
/// e' quella in fondo al titolo del volantino, altrimenti l'ultimo pezzo del nome della promo
/// («Ameno» e' A-). Una griglia salvata fuori dall'elenco si disegna ancora (Trova cerca fra tutte).
/// </summary>
public class TimoneGriglieAreaTests
{
    private static string[] Nomi(string? area) => GriglieFormato.Ammesse(area).Select(g => g.Nome).ToArray();

    [Theory]
    [InlineData("B")]
    [InlineData("B1")]
    public void Aree_B_e_B1(string area) =>
        Assert.Equal(new[] { "1x2", "1x3", "2x2", "2x3", "3x3", "4x3" }, Nomi(area));

    [Theory]
    [InlineData("A-")]
    [InlineData("Ameno")]
    [InlineData("AMENO")]
    public void Area_A_meno_scritta_nei_due_modi(string area) =>
        Assert.Equal(new[] { "2x2", "2x3", "3x3", "4x3" }, Nomi(area));

    [Fact]
    public void Area_A() =>
        Assert.Equal(new[] { "2x3", "2x4", "3x3", "3x4", "4x4", "5x4", "6x4" }, Nomi("A"));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("TOS")]
    public void Senza_area_restano_le_sette_griglie_di_prima(string? area) =>
        Assert.Equal(new[] { "1x3", "2x3", "2x4", "3x3", "3x4", "4x4", "5x4" }, Nomi(area));

    [Theory]
    [InlineData("1x2", 1, 2)]
    [InlineData("2x2", 2, 2)]
    [InlineData("4x3", 4, 3)]
    [InlineData("6x4", 6, 4)]
    public void Le_griglie_nuove_hanno_prima_le_colonne_poi_le_righe(string nome, int colonne, int righe)
    {
        var g = GriglieFormato.Trova(nome);
        Assert.NotNull(g);
        Assert.Equal(colonne, g!.Colonne);
        Assert.Equal(righe, g.Righe);
        Assert.Equal(colonne * righe, g.Posti);
    }

    [Fact]
    public void Ogni_elenco_va_dalla_piu_piccola_alla_piu_grande()
    {
        foreach (var area in new[] { null, "B", "A-", "A" })
        {
            var posti = GriglieFormato.Ammesse(area).Select(g => g.Posti).ToList();
            Assert.Equal(posti.OrderBy(x => x).ToList(), posti);
        }
    }

    [Theory]
    [InlineData("0S24_26_B_TDM_B1", "0S24_26_B", "B1")]   // il titolo vince sulla promo
    [InlineData("0S24_26_B_TDM_B", "0S24_26_B", "B")]
    [InlineData("0S2_27_Ameno_TDM_A-", "0S2_27_Ameno", "A-")]
    [InlineData("0S2_27_Ameno_TDM_Ameno", "0S2_27_Ameno", "A-")]
    [InlineData("0S2_27_Ameno_TDM", "0S2_27_Ameno", "A-")]  // il titolo non dice l'area: la promo
    [InlineData("0S9_27_A_TDM_A", "0S9_27_A", "A")]
    public void L_area_dal_titolo_o_dal_nome_della_promo(string titolo, string promo, string attesa) =>
        Assert.Equal(attesa, GriglieFormato.AreaDelVolantino(titolo, promo));

    [Theory]
    [InlineData("SCFI_14_09_26", "Speciale Freschi Settembre")]
    [InlineData("AP142026 - Demo_FAM-FI_TOS", "AP142026 - Demo")]
    [InlineData("Volantino", "0612_26")]
    public void Senza_un_area_che_abbia_le_sue_griglie_niente_area(string titolo, string promo) =>
        Assert.Null(GriglieFormato.AreaDelVolantino(titolo, promo));

    [Fact]
    public void La_piu_piccola_che_basta_segue_l_area()
    {
        Assert.Equal("1x2", GriglieFormato.PiuPiccolaCheBasta(1, "B")?.Nome);
        Assert.Equal("2x2", GriglieFormato.PiuPiccolaCheBasta(1, "A-")?.Nome);
        Assert.Equal("2x3", GriglieFormato.PiuPiccolaCheBasta(1, "A")?.Nome);
        Assert.Equal("3x3", GriglieFormato.PiuPiccolaCheBasta(7, "A-")?.Nome);
        Assert.Equal("4x3", GriglieFormato.PiuPiccolaCheBasta(10, "B")?.Nome);
        Assert.Equal("6x4", GriglieFormato.PiuPiccolaCheBasta(21, "A")?.Nome);
        Assert.Null(GriglieFormato.PiuPiccolaCheBasta(13, "A-"));
        // senza area, come prima
        Assert.Equal("1x3", GriglieFormato.PiuPiccolaCheBasta(1)?.Nome);
    }

    [Fact]
    public void Una_griglia_fuori_dall_area_si_trova_ancora_ma_non_si_sceglie()
    {
        Assert.NotNull(GriglieFormato.Trova("1x3"));
        Assert.False(GriglieFormato.Ammessa("1x3", "A"));
        Assert.True(GriglieFormato.Ammessa("1x3", "B"));
        Assert.False(GriglieFormato.Ammessa("6x4", null));
        Assert.Null(GriglieFormato.Trova("7x7"));
    }

    [Fact]
    public void La_griglia_di_partenza_si_cerca_fra_quelle_dell_area()
    {
        // quattro box, due per riga su due righe
        var quattro = Enumerable.Range(0, 4).Select(i => ((decimal)(i % 2 * 110), (decimal)(i / 2 * 110), 100m, 100m)).ToList();
        Assert.Equal("2x2", ServizioTimone.GrigliaDiPartenza(quattro, "B")?.Nome);
        Assert.Equal("2x2", ServizioTimone.GrigliaDiPartenza(quattro, "A-")?.Nome);
        // nell'area A la 2x2 non c'e': la piu' piccola con due colonne in cui ci stanno
        Assert.Equal("2x3", ServizioTimone.GrigliaDiPartenza(quattro, "A")?.Nome);
        // senza area come prima
        Assert.Equal("2x3", ServizioTimone.GrigliaDiPartenza(quattro)?.Nome);
    }
}
