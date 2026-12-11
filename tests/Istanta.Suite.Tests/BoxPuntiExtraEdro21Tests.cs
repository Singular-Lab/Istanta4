using System.Text.RegularExpressions;
using AgenziaLib;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-1290: nel volantino MiPremio di Edro21 il box dei punti extra (BOX30) usciva con i segnaposto
/// del modello ("00 xxx", "00 PUNTI EXTRA", prezzi a 0,00) e la descrizione sulla fascia dei punti.
/// L'export del volantino non aveva un ramo per il BOX30 e compilava la sola descrizione; il
/// CssFramework gli applicava le regole di default, che impilano prezzi e descrizione dal fondo del
/// box, dove sta la fascia Range_Punti_1.
/// </summary>
public class BoxPuntiExtraEdro21Tests
{
    private static string RamoBox30()
    {
        var sorgente = File.ReadAllText(DllAgenziaLibTests.TrovaFile("AgenziaLib/Edro21.cs")).Replace("\r", "");
        var inizio = sorgente.IndexOf("else if (codiceBox == BoxPuntiExtraEdro21.CodiceBox)", StringComparison.Ordinal);
        Assert.True(inizio > 0, "il ramo BOX30 di esportaVolantino non c'e'");
        var fine = sorgente.IndexOf("#endregion", inizio, StringComparison.Ordinal);
        return sorgente.Substring(inizio, fine - inizio);
    }

    private static List<JObject> KitDelVolantino()
    {
        var css = JObject.Parse(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceFrameworkCss.json")));
        return css["dbRidimensionamentiAllineamenti"]!["modificheCssPerKit"]!
            .Cast<JObject>()
            .Where(k => k["kit"]!["kitTipoLavorazioniValide"]!.Values<int>().Contains(1))
            .ToList();
    }

    private static JObject? VoceDelBox(JObject kit, string box)
    {
        return kit["operazioniPerBox"]!.Cast<JObject>()
            .FirstOrDefault(op => op["nomiBox"]!.Values<string>().Contains(box));
    }

    /* ---- i campi (AgenziaLib) ---- */

    [Theory]
    [InlineData("BOX30")]
    [InlineData("box30")]
    [InlineData(" BOX30 ")]
    public void Il_box_dei_punti_extra_si_riconosce(string codiceBox)
    {
        Assert.True(BoxPuntiExtraEdro21.EBoxPuntiExtra(codiceBox));
    }

    [Theory]
    [InlineData("BOX14")]
    [InlineData("BOX3")]
    [InlineData("BOX300")]
    [InlineData("")]
    [InlineData(null)]
    public void Gli_altri_box_no(string? codiceBox)
    {
        Assert.False(BoxPuntiExtraEdro21.EBoxPuntiExtra(codiceBox));
    }

    [Fact]
    public void Il_ramo_BOX30_compila_la_fascia_dei_punti_e_i_prezzi_del_modello()
    {
        var ramo = RamoBox30();
        foreach (var campo in BoxPuntiExtraEdro21.CampiCompilati)
        {
            Assert.Contains("assignCompiledField(\"" + campo + "\"", ramo);
        }
        // La quantita' con la sua unita' ("1 conf.") e il numero dei punti del tracciato.
        Assert.Matches(new Regex(@"assignCompiledField\(""range1"", paragraphName, range1,"), ramo);
        Assert.Matches(new Regex(@"assignCompiledField\(""punti1"", paragraphName, recItem\[""punti_1""\]\.ToString\(\),"), ramo);
        // Il prezzo offerta solo se c'e', come negli altri box.
        Assert.Matches(new Regex(@"if \(prezzoOfferta != null && prezzoOfferta != """"\)\s*\{[^}]*assignCompiledField\(""prezzo_offerta"""), ramo);
    }

    [Fact]
    public void Il_ramo_BOX30_non_fornisce_i_campi_che_il_modello_non_ha()
    {
        var ramo = RamoBox30();
        foreach (var campo in BoxPuntiExtraEdro21.CampiAssenti)
        {
            Assert.DoesNotContain("assignCompiledField(\"" + campo + "\"", ramo);
        }
        Assert.Empty(BoxPuntiExtraEdro21.CampiCompilati.Intersect(BoxPuntiExtraEdro21.CampiAssenti));
    }

    /* ---- la disposizione (SourceFrameworkCss di Edro21) ---- */

    [Fact]
    public void Nei_kit_del_volantino_il_BOX30_ha_le_sue_regole()
    {
        var kit = KitDelVolantino();
        Assert.NotEmpty(kit);
        foreach (var k in kit.Where(k => VoceDelBox(k, "BOX14") != null))
        {
            var voce = VoceDelBox(k, "BOX30");
            Assert.NotNull(voce);
            var gruppi = voce!["allineamenti"]!.Select(a => (string)a["nomeGruppo"]!).ToList();
            // Stessi nomi delle regole di default: per il BOX30 le sostituiscono.
            Assert.Equal(new[] { "Campi_DX", "descrizioneInBasso" }, gruppi);
        }
    }

    [Fact]
    public void Prezzi_e_descrizione_finiscono_sopra_la_fascia_dei_punti()
    {
        foreach (var k in KitDelVolantino().Where(k => VoceDelBox(k, "BOX14") != null))
        {
            var voce = VoceDelBox(k, "BOX30")!;
            foreach (var gruppo in voce["allineamenti"]!.Cast<JObject>())
            {
                var follow = gruppo["followAnchor"]!.Cast<JObject>().ToList();
                var sopraLaFascia = follow.Single(f => f["nomiGruppiSeguiti"]!.Values<string>().SequenceEqual(new[] { "Range_Punti_1" }));
                // Nessun aggancio al fondo del box: la descrizione di default lo usa quando manca il piede.
                Assert.DoesNotContain(follow, f => f["nomiGruppiSeguiti"]!.Values<string>().Contains("base*"));
                // Il fondo del gruppo (lato 1) sul lato alto della fascia (lato 0).
                Assert.Equal(0, (int)sopraLaFascia["yAnchor"]!["allineaAlLato"]!);
                Assert.Equal(1, (int)sopraLaFascia["yAnchor"]!["allineaLato"]!);
                // Nessun aggancio verticale fisso al fondo del box.
                foreach (var ancora in gruppo["staticAnchor"]!.Cast<JObject>())
                {
                    Assert.Equal(JTokenType.Null, ancora["yAnchor"]!.Type);
                }
            }
        }
    }

    [Fact]
    public void Le_regole_del_BOX30_partono_da_quelle_di_default_del_kit()
    {
        foreach (var k in KitDelVolantino().Where(k => VoceDelBox(k, "BOX14") != null))
        {
            var predefinita = VoceDelBox(k, "") ?? k["operazioniPerBox"]!.Cast<JObject>().First(op => !op["nomiBox"]!.Any());
            var voce = VoceDelBox(k, "BOX30")!;
            foreach (var nome in new[] { "Campi_DX", "descrizioneInBasso" })
            {
                var base30 = voce["allineamenti"]!.Cast<JObject>().Single(a => (string)a["nomeGruppo"]! == nome);
                var baseDefault = predefinita["allineamenti"]!.Cast<JObject>().First(a => (string)a["nomeGruppo"]! == nome);
                // Stessi elementi e stessi livelli: cambia solo l'aggancio in verticale.
                Assert.True(JToken.DeepEquals(baseDefault["gruppoEtichette"], base30["gruppoEtichette"]), nome);
                Assert.True(JToken.DeepEquals(baseDefault["ordinamentoLivelli"], base30["ordinamentoLivelli"]), nome);
            }
            // La descrizione resta a sinistra dei prezzi e sopra il piede, come nel default: cambia solo
            // l'ultimo aggancio, che senza piede segue la fascia invece del fondo del box.
            var descr = voce["allineamenti"]!.Cast<JObject>().Single(a => (string)a["nomeGruppo"]! == "descrizioneInBasso");
            var descrDefault = predefinita["allineamenti"]!.Cast<JObject>().First(a => (string)a["nomeGruppo"]! == "descrizioneInBasso");
            var ancore = descr["followAnchor"]!.Cast<JObject>().ToList();
            var ancoreDefault = descrDefault["followAnchor"]!.Cast<JObject>().ToList();
            Assert.Equal(ancoreDefault.Count, ancore.Count);
            Assert.True(JToken.DeepEquals(ancoreDefault[0], ancore[0]));
            Assert.True(JToken.DeepEquals(ancoreDefault[1], ancore[1]));
            Assert.True(JToken.DeepEquals(ancoreDefault[2]["listSetCondizioni"], ancore[2]["listSetCondizioni"]));
            Assert.True((bool)descr["bloccoUnico"]!);
        }
    }
}
