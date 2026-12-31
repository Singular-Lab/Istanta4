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

    // TASK-cd0bf96d: TIPICO_BRAND fa il Buono del Paese solo nel Lazio, cioe' con la sigla LA dell'area
    // della lavorazione (non il meta area della riga); TIPICO e gli altri TIPICO_ in ogni area.

    [Theory]
    [InlineData("LA")]
    [InlineData("la")]
    [InlineData(" LA ")]
    public void TIPICO_BRAND_nel_Lazio_e_buono_del_paese(string area)
    {
        foreach (var box in BoxNuovi)
        {
            Assert.Equal("BDP", Edro21.FormatMarchio.Format(Ref(box, "TIPICO_BRAND"), area));
            Assert.Equal("BDP", Edro21.FormatMarchio.Format(Ref(box, "tipico_brand"), area));
        }
    }

    [Theory]
    [InlineData("EM")]
    [InlineData("TO")]
    [InlineData("SCLA")]
    [InlineData("")]
    [InlineData(null)]
    public void TIPICO_BRAND_fuori_dal_Lazio_non_ha_format(string? area)
    {
        foreach (var box in BoxNuovi)
        {
            Assert.Null(Edro21.FormatMarchio.Format(Ref(box, "TIPICO_BRAND"), area));
            Assert.Null(Edro21.FormatMarchio.Format(Ref(box, " Tipico_Brand "), area));
        }
    }

    [Fact]
    public void TIPICO_BRAND_non_guarda_il_meta_area_della_riga()
    {
        var riga = Ref("BOX101", "TIPICO_BRAND");
        riga["area"] = "SCLA";
        Assert.Null(Edro21.FormatMarchio.Format(riga, "EM"));
        riga["area"] = "Lazio";
        Assert.Equal("BDP", Edro21.FormatMarchio.Format(riga, "LA"));
    }

    [Theory]
    [InlineData("EM")]
    [InlineData("LA")]
    [InlineData(null)]
    public void TIPICO_e_gli_altri_TIPICO__restano_buono_del_paese_in_ogni_area(string? area)
    {
        Assert.Equal("BDP", Edro21.FormatMarchio.Format(Ref("BOX101", "TIPICO"), area));
        Assert.Equal("BDP", Edro21.FormatMarchio.Format(Ref("BOX101", "TIPICO_Sapori&Dintorni"), area));
    }

    [Fact]
    public void TIPICO_BRAND_fuori_dal_Lazio_non_riceve_logo_ne_margherita_BDP()
    {
        var loghi = new Dictionary<string, string> { ["conad"] = "conad_saporidintorni", ["bdp"] = "Logo_BDP" };

        Edro21.FormatMarchio.ApplicaAiLoghi(Ref("BOX101", "TIPICO_BRAND"), loghi, "EM");

        Assert.Equal(new Dictionary<string, string> { ["conad"] = "conad_saporidintorni" }, loghi);
    }

    [Fact]
    public void TIPICO_BRAND_nel_Lazio_riceve_logo_e_margherita_BDP()
    {
        var loghi = new Dictionary<string, string> { ["conad"] = "conad_saporidintorni" };

        Edro21.FormatMarchio.ApplicaAiLoghi(Ref("BOX101", "TIPICO_BRAND"), loghi, "LA");

        Assert.Equal("Logo_BDP", loghi["bdp"]);
        Assert.Equal("27_Margherita_BDP", loghi["27_Margherita_BDP"]);
    }

    [Fact]
    public void L_esportazione_del_volantino_passa_ai_loghi_l_area_della_lavorazione()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !Directory.Exists(Path.Combine(dir.FullName, "AgenziaLib")))
        {
            dir = dir.Parent;
        }
        Assert.NotNull(dir);
        var sorgente = File.ReadAllText(Path.Combine(dir!.FullName, "AgenziaLib", "Edro21.cs"));
        Assert.Contains("var siglaAreaLavorazione = acpvDB?.aree?.Find(f => f.guidID == kit.guidArea)?.sigla;", sorgente);
        Assert.Contains("getLoghiEBolliNew(recItem, descrizioni_articolo, gItem, 1, promoContext, kit, tipoExport, myGroup, siglaAreaLavorazione: siglaAreaLavorazione, catalogoLocale: catalogoLocale)", sorgente);
        Assert.Contains("FormatMarchio.ApplicaAiLoghi(oItem, loghi_e_bolli, siglaAreaLavorazione)", sorgente);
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
    public void Nei_box_nuovi_nessuno_sfondo_neanche_verso_natura_senza_marchio()
    {
        // TASK-108182e8: il format Verso Natura non esiste piu' nei box nuovi (cliente, 2026-12-10).
        foreach (var box in BoxNuovi)
        {
            Assert.False(Edro21.FormatMarchio.SfondoAmmesso(Ref(box, "CONVENIENZA"), "sfondo_vn"));
            Assert.False(Edro21.FormatMarchio.SfondoAmmesso(Ref(box, "BENESSERE", "SCELTE DI BENESSERE"), "sfondo_vn"));
        }
        // Nei box vecchi resta sempre.
        Assert.True(Edro21.FormatMarchio.SfondoAmmesso(Ref("BOX1", "BENESSERE"), "sfondo_vn"));
        Assert.True(Edro21.FormatMarchio.SfondoAmmesso(Ref("BOX6", "CONVENIENZA"), "sfondo_vn"));
    }

    // --- TASK-108182e8: il format B&F nel corpo del volantino ---

    private static Dictionary<string, object> RefBeF(string codiceBox, object etichette, string distintivita = "")
    {
        var r = Ref(codiceBox, distintivita);
        r["allEtichette"] = etichette;
        return r;
    }

    [Fact]
    public void Il_format_BeF_vuole_richiamo_BeF_e_non_istituzionale_nei_box_nuovi()
    {
        foreach (var box in BoxNuovi)
        {
            Assert.True(Edro21.FormatMarchio.FormatBassiFissi(RefBeF(box, new List<string> { "FOOD", "RICHIAMO B&F" })));
        }
        // Senza maiuscole, e anche dal JArray con cui il record puo' arrivare.
        Assert.True(Edro21.FormatMarchio.FormatBassiFissi(RefBeF("BOX101", new Newtonsoft.Json.Linq.JArray("richiamo b&f"))));
        // Il B&F istituzionale non e' il format nel corpo.
        Assert.False(Edro21.FormatMarchio.FormatBassiFissi(RefBeF("BOX101", new List<string> { "RICHIAMO B&F", "ISTITUZIONALE" })));
        // Un focus B&F (IS BASSI E FISSI dal tema) senza il ruolo non ha il format.
        Assert.False(Edro21.FormatMarchio.FormatBassiFissi(RefBeF("BOX101", new List<string> { "IS BASSI E FISSI", "TIPO TEMA FOCUS" })));
        // Box vecchi e record senza etichette.
        Assert.False(Edro21.FormatMarchio.FormatBassiFissi(RefBeF("BOX41", new List<string> { "RICHIAMO B&F" })));
        Assert.False(Edro21.FormatMarchio.FormatBassiFissi(Ref("BOX101")));
    }

    [Fact]
    public void Il_format_BeF_ha_il_logo_Bassi_e_Fissi()
    {
        var loghi = new Dictionary<string, string> { ["prodotto_conad"] = "conad_logo" };

        Edro21.FormatMarchio.ApplicaAiLoghi(RefBeF("BOX101", new List<string> { "RICHIAMO B&F" }), loghi);

        Assert.Equal(new Dictionary<string, string> { ["prodotto_conad"] = "conad_logo", ["logo_BassieFissi"] = "logo_BassieFissi" }, loghi);
    }

    [Theory]
    [InlineData("TIPICO", "bdp", "Logo_BDP", "27_Margherita_BDP")]
    [InlineData("BENESSERE", "sdb", "Logo_SDB", "27_Margherita_SDB")]
    public void Il_format_BeF_vince_sul_marchio_che_resta_senza_margherita(string distintivita, string chiave, string logo, string margherita)
    {
        var loghi = new Dictionary<string, string>();

        Edro21.FormatMarchio.ApplicaAiLoghi(RefBeF("BOX101", new List<string> { "RICHIAMO B&F" }, distintivita), loghi);

        Assert.Equal("logo_BassieFissi", loghi["logo_BassieFissi"]);
        Assert.Equal(logo, loghi[chiave]);
        Assert.DoesNotContain(margherita, loghi.Values);
    }

    [Fact]
    public void Il_focus_BeF_tiene_il_logo_e_il_marchio_la_sua_margherita()
    {
        // Il logo del focus lo mette getLoghiEBolliNew; senza RICHIAMO B&F il marchio resta un format.
        var loghi = new Dictionary<string, string> { ["logo_BassieFissi"] = "logo_BassieFissi" };

        Edro21.FormatMarchio.ApplicaAiLoghi(RefBeF("BOX101", new List<string> { "IS BASSI E FISSI" }, "TIPICO"), loghi);

        Assert.Equal(new Dictionary<string, string>
        {
            ["logo_BassieFissi"] = "logo_BassieFissi",
            ["bdp"] = "Logo_BDP",
            ["27_Margherita_BDP"] = "27_Margherita_BDP",
        }, loghi);
    }

    [Fact]
    public void La_source_di_Edro21_ha_l_etichetta_RICHIAMO_BeF_sul_ruolo()
    {
        var percorso = DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceEtichetteRef.json");
        var etichetta = Newtonsoft.Json.Linq.JObject.Parse(File.ReadAllText(percorso))["source"]!
            .Single(e => (string?)e["Etichetta"] == Edro21.FormatMarchio.EtichettaRichiamoBeF);
        var regola = etichetta["Regole"]!.Single().Single();

        Assert.Equal("recordInTracciato.ruolo", (string?)regola["campo"]);
        Assert.Equal("SIN", (string?)regola["Operatore"]);
        Assert.Equal("richiamo b&f", (string?)regola["Value"]);
    }

    [Fact]
    public void Nel_volantino_di_Edro21_i_box_nuovi_hanno_il_format_BeF_e_il_Parmigiano()
    {
        var percorso = DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceFrameworkCss.json");
        var root = Newtonsoft.Json.Linq.JObject.Parse(File.ReadAllText(percorso));
        var volantino = root["dbRidimensionamentiAllineamenti"]!["modificheCssPerKit"]!
            .Where(k => k["kit"]!["kitTipoLavorazioniValide"]!.Values<int>().Contains(1)
                && !k["kit"]!["canaliValidi"]!.Values<string>().Contains("BY")).ToList();
        Assert.Equal(2, volantino.Count);

        foreach (var kit in volantino)
        {
            foreach (var codice in BoxNuovi)
            {
                var voce = kit["operazioniPerBox"]!.Single(op => op["nomiBox"]!.Values<string>().SequenceEqual(new[] { codice }));

                // Lo stile B&F con le etichette della ref: RICHIAMO B&F si', ISTITUZIONALE no.
                var bef = voce["stiliOggetto"]!.Single(s => (string?)s["stile"] == "base_A-P_B&F");
                var condizione = bef["listSetCondizioni"]!.Single()["setCondizioni"]!.Single();
                Assert.Equal(new[] { "RICHIAMO B&F" }, condizione["etichetteReferenzaDaTrovare"]!.Values<string>());
                Assert.Equal(new[] { "ISTITUZIONALE" }, condizione["etichetteReferenzaDaNonTrovare"]!.Values<string>());
                // Le stesse etichette tolgono margine_base.
                Assert.Contains(voce["rimozioni"]!.Single()["listSetCondizioni"]!,
                    l => l["setCondizioni"]!.Single()["etichetteReferenzaDaTrovare"]?.Values<string>().SequenceEqual(new[] { "RICHIAMO B&F" }) == true);

                // Il logo B&F in alto a sinistra come la margherita, se non c'e' la margherita di un marchio.
                var allineamenti = voce["allineamenti"]!.ToList();
                var logo = allineamenti.Single(a => (string?)a["nomeGruppo"] == "Logo_BassieFissi");
                // IST-681: a filo dell'angolo, senza rientrare per la traccia della base.
                Assert.False((bool)logo["evitaTracciaAllineamento"]!["evitaTracciaBase"]!);
                var ancora = logo["staticAnchor"]!.Single();
                Assert.Equal("0", (string?)ancora["xAnchor"]!["distance"]);
                Assert.Equal("0", (string?)ancora["yAnchor"]!["distance"]);
                var condLogo = logo["listSetCondizioni"]!.Single()["setCondizioni"]!.Single();
                Assert.Equal(new[] { "*logo_BassieFissi*" }, condLogo["elementiDaTrovare"]!.Values<string>());
                Assert.Equal(new[] { "*27_Margherita_*" }, condLogo["elementiDaNonTrovare"]!.Values<string>());
                Assert.True(allineamenti.IndexOf(logo) > allineamenti.FindIndex(a => (string?)a["nomeGruppo"] == "Margherita_marchio"));

                // Gli altri loghi di sinistra sotto il logo B&F: la variante dei loghi di sinistra senza il logo B&F.
                foreach (var nome in new[] { "Loghi_SX", "Loghi_SX_FIX_IGP_DOP" })
                {
                    var variante = allineamenti.Single(a => (string?)a["nomeGruppo"] == nome
                        && a["listSetCondizioni"]!.All(l => l["setCondizioni"]!.All(s => s["elementiDaTrovare"]!.Values<string>().Contains("*logo_BassieFissi*"))));
                    Assert.DoesNotContain("*logo_BassieFissi*", variante["gruppoEtichette"]!.Values<string>());
                    var segue = variante["followAnchor"]!.Single();
                    Assert.Equal(new[] { "foto_extra*logo_BassieFissi*" }, segue["nomiGruppiSeguiti"]!.Values<string>());
                    Assert.Equal(-1.0, (double)segue["yAnchor"]!["distance"]!);
                    Assert.True(allineamenti.IndexOf(variante) > allineamenti.IndexOf(logo));
                }
            }

            // Parmigiano: la sovrastruttura vale anche nei box nuovi, tranne i prezzi allineati al payoff.
            var parm = kit["sovrastrutture"]!.Single(s => (string?)s["nome"] == "Parmigiano Reggiano");
            Assert.All(parm["listSetCondizioni"]!.SelectMany(l => l["setCondizioni"]!), s => Assert.Empty(s["boxCondition"]!));
            var payoff = parm["operazioni"]!["allineamenti"]!.Single(a => (string?)a["nomeGruppo"] == "Parmigiano_Prezzi_Payoff");
            Assert.All(payoff["listSetCondizioni"]!.SelectMany(l => l["setCondizioni"]!),
                s => Assert.Equal(BoxNuovi.OrderBy(b => b), s["boxCondition"]!.Single()["boxInvalidi"]!.Values<string>().OrderBy(b => b)));
        }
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
            .Where(m => m.kit.kitTipoLavorazioniValide.Contains(1) && !m.kit.canaliValidi.Contains("BY"))
            .ToList();
        Assert.Equal(2, volantino.Count);

        foreach (var kit in volantino)
        {
            foreach (var codice in BoxNuovi)
            {
                var voce = kit.operazioniPerBox.Single(op => op.nomiBox.SequenceEqual(new[] { codice }));
                //TASK-108182e8: il marchio vale con il suo logo E la margherita 2027 (con il format B&F il logo
                //del marchio resta senza margherita); lo stile B&F guarda le etichette della ref.
                var stili = voce.stiliOggetto.ToDictionary(s => s.stile, s => string.Join(",", s.listSetCondizioni.Single().setCondizioni.Single().elementiDaTrovare));
                Assert.Equal(new Dictionary<string, string>
                {
                    ["base_A-P_ADQnaz"] = "*Logo_ADQnaz*,*27_Margherita_*",
                    ["base_A-P_BDP"] = "*Logo_BDP*,*27_Margherita_*",
                    ["base_A-P_SDB"] = "*Logo_SDB*,*27_Margherita_*",
                    ["base_A-P_B&F"] = "",
                }, stili);
                Assert.All(voce.stiliOggetto, s => Assert.Equal(new[] { "base" }, s.elementi));

                var rimozione = Assert.Single(voce.rimozioni);
                Assert.Equal(new[] { "margine_base" }, rimozione.elementi);
                //Gli ultimi due guardano le etichette della ref: il format B&F e il catalogo locale.
                Assert.Equal(new[] { "*Logo_ADQnaz*,*27_Margherita_*", "*Logo_BDP*,*27_Margherita_*", "*Logo_SDB*,*27_Margherita_*", "", "" },
                    rimozione.listSetCondizioni.Select(l => string.Join(",", l.setCondizioni.Single().elementiDaTrovare)));
            }
        }

        // I box vecchi e le voci di default non le hanno.
        Assert.All(volantino.SelectMany(k => k.operazioniPerBox).Where(op => !op.nomiBox.Any(BoxNuovi.Contains)),
            op => { Assert.Empty(op.stiliOggetto); Assert.Empty(op.rimozioni); });
    }
}
