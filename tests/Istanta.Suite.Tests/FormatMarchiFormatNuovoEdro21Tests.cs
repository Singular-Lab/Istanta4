using AgenziaLib;
using Istanta.Models;
using Newtonsoft.Json;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-1308: i format dei marchi (Artisti della Qualita', Buono del Paese, Scelte di Benessere) nei box
/// del format nuovo di Edro21. Le declinazioni _bdp e _sdb non ci sono piu': il server sceglie il format
/// dalla ref e da' solo i loghi (logo del marchio e margherita 2027, niente sfondo); stile della base,
/// margine_base tolto e posizione dei loghi stanno nel SourceFrameworkCss, con la condizione del logo del
/// marchio presente nel box (regole stiliOggetto e rimozioni, plugin/cssFramework/stiliERimozioni.js).
/// </summary>
public class FormatMarchiFormatNuovoEdro21Tests
{
    private static readonly string[] BoxNuovi = { "BOX101", "BOX104", "BOX107", "BOX114", "BOX115", "BOX130" };

    private static Dictionary<string, object> Ref(string codiceBox, string distintivita = "", string sezione = "", string? artQual = null)
    {
        var r = new Dictionary<string, object>
        {
            ["codiceBox"] = codiceBox,
            ["distintivita"] = distintivita,
            ["sezione"] = sezione,
        };
        if (artQual != null)
        {
            r["art_qual"] = artQual;
        }
        return r;
    }

    // --- il format della ref ---

    [Theory]
    [InlineData("TIPICO", "BDP")]
    [InlineData("tipico", "BDP")]
    [InlineData("TIPICO_BRAND", "BDP")]
    [InlineData("TIPICO_Sapori&Dintorni", "BDP")]
    [InlineData("BENESSERE", "SDB")]
    [InlineData("Benessere", "SDB")]
    public void Nei_box_nuovi_la_distintivita_sceglie_il_format(string distintivita, string atteso)
    {
        foreach (var box in BoxNuovi)
        {
            Assert.Equal(atteso, Edro21.FormatMarchio.Format(Ref(box, distintivita)));
        }
    }

    [Fact]
    public void Artisti_della_qualita_vince_su_buono_del_paese_e_buono_del_paese_su_benessere()
    {
        Assert.Equal("ADQ", Edro21.FormatMarchio.Format(Ref("BOX101", "TIPICO", artQual: "true")));
        Assert.Equal("ADQ", Edro21.FormatMarchio.Format(Ref("BOX101", "BENESSERE", artQual: "Azienda Agricola")));
        Assert.Equal("BDP", Edro21.FormatMarchio.Format(Ref("BOX101", "TIPICO_BENESSERE")));
    }

    [Theory]
    [InlineData("BENESSERE", "SCELTE DI BENESSERE")]
    [InlineData("benessere", "Focus Scelte di Benessere")]
    [InlineData("TIPICO", "BUONO DEL PAESE")]
    [InlineData("TIPICO_BRAND", "Il Buono del Paese")]
    public void Nella_sezione_del_marchio_la_ref_resta_un_focus_senza_format(string distintivita, string sezione)
    {
        Assert.Null(Edro21.FormatMarchio.Format(Ref("BOX101", distintivita, sezione)));
    }

    [Theory]
    [InlineData("CONVENIENZA")]
    [InlineData("")]
    [InlineData("TIPICITA")]
    public void Senza_marchio_nessun_format(string distintivita)
    {
        Assert.Null(Edro21.FormatMarchio.Format(Ref("BOX101", distintivita, artQual: "")));
    }

    [Theory]
    [InlineData("BOX1")]
    [InlineData("BOX6")]
    [InlineData("BOX41")]
    [InlineData("BOX4")]
    [InlineData("")]
    public void Fuori_dai_box_nuovi_nessun_format(string box)
    {
        Assert.Null(Edro21.FormatMarchio.Format(Ref(box, "TIPICO", artQual: "true")));
    }

    // --- i loghi ---

    [Fact]
    public void Buono_del_paese_ha_il_suo_logo_e_la_margherita_2027()
    {
        var loghi = new Dictionary<string, string> { ["conad"] = "conad_saporidintorni" };

        Edro21.FormatMarchio.ApplicaAiLoghi(Ref("BOX101", "TIPICO"), loghi);

        Assert.Equal("Logo_BDP", loghi["bdp"]);
        Assert.Equal("27_Margherita_BDP", loghi["27_Margherita_BDP"]);
        Assert.Equal("conad_saporidintorni", loghi["conad"]);
        Assert.False(loghi.ContainsKey("sfondo"));
    }

    [Fact]
    public void Scelte_di_benessere_ha_il_suo_logo_e_la_margherita_2027()
    {
        var loghi = new Dictionary<string, string>();

        Edro21.FormatMarchio.ApplicaAiLoghi(Ref("BOX104", "BENESSERE"), loghi);

        Assert.Equal(new Dictionary<string, string> { ["sdb"] = "Logo_SDB", ["27_Margherita_SDB"] = "27_Margherita_SDB" }, loghi);
    }

    [Fact]
    public void Artisti_della_qualita_prende_la_margherita_2027_al_posto_di_quella_vecchia()
    {
        // I loghi come li lascia il ramo di art_qual di getLoghiEBolliNew.
        var loghi = new Dictionary<string, string> { ["Logo_ADQnaz"] = "Logo_ADQnaz", ["Margherita_ADQnaz"] = "Margherita_ADQnaz" };

        Edro21.FormatMarchio.ApplicaAiLoghi(Ref("BOX101", "TIPICO", artQual: "true"), loghi);

        Assert.Equal(new Dictionary<string, string> { ["Logo_ADQnaz"] = "Logo_ADQnaz", ["27_Margherita_ADQnaz"] = "27_Margherita_ADQnaz" }, loghi);
    }

    [Fact]
    public void Nella_sezione_del_marchio_il_box_nuovo_non_ha_loghi_del_marchio()
    {
        var loghi = new Dictionary<string, string> { ["conad"] = "conad_cpq" };

        Edro21.FormatMarchio.ApplicaAiLoghi(Ref("BOX101", "BENESSERE", "SCELTE DI BENESSERE"), loghi);

        Assert.Equal(new Dictionary<string, string> { ["conad"] = "conad_cpq" }, loghi);
    }

    [Fact]
    public void Nei_box_nuovi_gli_sfondi_dei_marchi_non_si_importano_anche_con_la_declinazione_vecchia()
    {
        // Una ref del BOX101 con la combinazione TP_FID_sdb, come nei kit esportati prima che lo stato
        // nuovoFormat togliesse le declinazioni: il format vecchio le darebbe sfondo_sdb e Logo_SDB.
        var record = Ref("BOX101", "BENESSERE", "TANTE ALTRE OFFERTE");
        record["combinazioneAssegnata"] = "TP_FID_sdb";
        var loghi = new Dictionary<string, string> { ["sdb"] = "Logo_SDB", ["conad"] = "conad_vn" };

        Edro21.FormatMarchio.ApplicaAiLoghi(record, loghi);

        Assert.Equal(new Dictionary<string, string> { ["sdb"] = "Logo_SDB", ["conad"] = "conad_vn", ["27_Margherita_SDB"] = "27_Margherita_SDB" }, loghi);
        Assert.False(Edro21.FormatMarchio.SfondoAmmesso(record, "sfondo_sdb"));
        Assert.False(Edro21.FormatMarchio.SfondoAmmesso(record, "sfondo_bdp"));
        // Nei box vecchi gli sfondi dei marchi restano.
        Assert.True(Edro21.FormatMarchio.SfondoAmmesso(Ref("BOX6", "BENESSERE"), "sfondo_sdb"));
    }

    [Theory]
    [InlineData("BENESSERE", "TANTE ALTRE OFFERTE", "")]
    [InlineData("TIPICO", "", "")]
    [InlineData("CONVENIENZA", "", "true")]
    public void Con_un_format_del_marchio_nessuno_sfondo_neanche_verso_natura(string distintivita, string sezione, string artQual)
    {
        // La ref 4023076 (Conad Verso Natura, BENESSERE) prendeva sfondo_vn insieme al format SDB. Il
        // cliente (2026-12-09): niente sfondo anche con Artisti della Qualita'.
        Assert.False(Edro21.FormatMarchio.SfondoAmmesso(Ref("BOX101", distintivita, sezione, artQual: artQual), "sfondo_vn"));
    }

    [Fact]
    public void Senza_format_del_marchio_lo_sfondo_verso_natura_resta()
    {
        Assert.True(Edro21.FormatMarchio.SfondoAmmesso(Ref("BOX101", "CONVENIENZA"), "sfondo_vn"));
        // Nella sezione dedicata la ref e' un focus, senza format: lo sfondo VersoNatura resta.
        Assert.True(Edro21.FormatMarchio.SfondoAmmesso(Ref("BOX101", "BENESSERE", "SCELTE DI BENESSERE"), "sfondo_vn"));
        // Nei box vecchi resta sempre.
        Assert.True(Edro21.FormatMarchio.SfondoAmmesso(Ref("BOX1", "BENESSERE"), "sfondo_vn"));
    }

    [Fact]
    public void I_box_vecchi_tengono_i_loghi_di_prima()
    {
        var loghi = new Dictionary<string, string> { ["bdp"] = "Logo_BDP", ["Logo_ADQnaz"] = "Logo_ADQnaz", ["Margherita_ADQnaz"] = "Margherita_ADQnaz" };
        var prima = new Dictionary<string, string>(loghi);

        Edro21.FormatMarchio.ApplicaAiLoghi(Ref("BOX6", "TIPICO", artQual: "true"), loghi);

        Assert.Equal(prima, loghi);
    }

    // --- il CssFramework ---

    [Fact]
    public void Il_modello_del_CssFramework_legge_e_conserva_stili_di_oggetto_e_rimozioni()
    {
        const string json = "{\"nomiBox\":[\"BOX101\"],"
            + "\"stiliOggetto\":[{\"nomeGruppo\":\"base_SDB\",\"elementi\":[\"base\"],\"stile\":\"base_A-P_SDB\","
            + "\"listSetCondizioni\":[{\"setCondizioni\":[{\"elementiDaTrovare\":[\"*Logo_SDB*\"]}]}]}],"
            + "\"rimozioni\":[{\"nomeGruppo\":\"margine\",\"elementi\":[\"margine_base\"]}]}";

        var box = JsonConvert.DeserializeObject<modificheCssBox>(json);
        var riletto = JsonConvert.DeserializeObject<modificheCssBox>(JsonConvert.SerializeObject(box));

        foreach (var b in new[] { box!, riletto! })
        {
            var stile = Assert.Single(b.stiliOggetto);
            Assert.Equal("base_SDB", stile.nomeGruppo);
            Assert.Equal(new[] { "base" }, stile.elementi);
            Assert.Equal("base_A-P_SDB", stile.stile);
            Assert.Equal(new[] { "*Logo_SDB*" }, Assert.Single(Assert.Single(stile.listSetCondizioni).setCondizioni).elementiDaTrovare);
            var rimozione = Assert.Single(b.rimozioni);
            Assert.Equal(new[] { "margine_base" }, rimozione.elementi);
        }
    }

    [Fact]
    public void Un_box_senza_le_regole_nuove_non_ne_ha()
    {
        var box = JsonConvert.DeserializeObject<modificheCssBox>("{\"nomiBox\":[\"BOX1\"]}");

        Assert.Empty(box!.stiliOggetto);
        Assert.Empty(box.rimozioni);
    }

    [Fact]
    public void Nel_volantino_di_Edro21_i_box_nuovi_cambiano_la_base_con_il_logo_del_marchio()
    {
        var percorso = DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceFrameworkCss.json");
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(File.ReadAllText(percorso));

        var volantino = root!.dbRidimensionamentiAllineamenti.modificheCssPerKit
            .Where(m => m.kit.kitTipoLavorazioniValide.Contains(1))
            .ToList();
        Assert.Equal(2, volantino.Count);

        foreach (var kit in volantino)
        {
            foreach (var codice in BoxNuovi)
            {
                var voce = kit.operazioniPerBox.Single(op => op.nomiBox.SequenceEqual(new[] { codice }));
                var stili = voce.stiliOggetto.ToDictionary(s => s.stile, s => s.listSetCondizioni.Single().setCondizioni.Single().elementiDaTrovare.Single());
                Assert.Equal(new Dictionary<string, string>
                {
                    ["base_A-P_ADQnaz"] = "*Logo_ADQnaz*",
                    ["base_A-P_BDP"] = "*Logo_BDP*",
                    ["base_A-P_SDB"] = "*Logo_SDB*",
                }, stili);
                Assert.All(voce.stiliOggetto, s => Assert.Equal(new[] { "base" }, s.elementi));

                var rimozione = Assert.Single(voce.rimozioni);
                Assert.Equal(new[] { "margine_base" }, rimozione.elementi);
                Assert.Equal(new[] { "*Logo_ADQnaz*", "*Logo_BDP*", "*Logo_SDB*" },
                    rimozione.listSetCondizioni.Select(l => l.setCondizioni.Single().elementiDaTrovare.Single()));
            }
        }

        // I box vecchi e le voci di default non le hanno.
        Assert.All(volantino.SelectMany(k => k.operazioniPerBox).Where(op => !op.nomiBox.Any(BoxNuovi.Contains)),
            op => { Assert.Empty(op.stiliOggetto); Assert.Empty(op.rimozioni); });
    }
}
