using System.Text.RegularExpressions;
using AgenziaLib;
using IstantaLib;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-141f1746: il BOX101 di Edro21 (nuovo format) legge i suoi stili dalla chiave "nuovoFormat" di
/// SourceMappaStili.json. Nella mappa nuova uno stile compila il campo, "xxx" vuol dire che per quella
/// meccanica l'etichetta non esiste (si toglie, con il suo gruppo), e una riga che manca lascia lo
/// stile del box. La meccanica si cerca senza le declinazioni che il format nuovo non ha. Gli altri
/// box restano sulla mappa principale, come prima.
/// </summary>
public class NuovoFormatEdro21Tests
{
    private static readonly Lazy<string> FileMappa = new(() =>
        File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceMappaStili.json")));

    private static List<Stili> MappaNuova() => NuovoFormatEdro21.LeggiVersione(FileMappa.Value, NuovoFormatEdro21.VersioneMappa);

    private static Stili Riga(string meccanica, string campo, string stile) => new() { meccanica = meccanica, nome_campo = campo, stile = stile };

    // --- chiave della meccanica ---

    [Theory]
    [InlineData("TP_MM", "TP_MM")]
    [InlineData("TP_MM_evento", "TP_MM")]
    [InlineData("TP_MM_evento_SC", "TP_MM")]
    [InlineData("TP_MM_KgL_sdb", "TP_MM_KgL")]
    [InlineData("PERCENTO_MM_ALL_boxetto_bdp", "PERCENTO_MM_ALL_boxetto")]
    [InlineData("TP_FID_KgL_ofalkg_LOC", "TP_FID_KgL_ofalkg")]
    [InlineData("PERCENTO_FID_focus", "PERCENTO_FID")]
    [InlineData("TP_MM_123_mercato_ricorrenza_sapori_regionale", "TP_MM")]
    [InlineData("TP_FID_inostriori_territorio_parafarmacia", "TP_FID")]
    [InlineData("TP_MM_minicoll_bonus_ofaconf", "TP_MM")]
    [InlineData("TP_MM_BFist", "TP_MM")]
    [InlineData("TP_MM_INT", "TP_MM")]
    [InlineData("TP_MM_RIL", "TP_MM")]
    [InlineData("50al50Norm", "PERCENTO_MM_ALL")]
    [InlineData("50al50Norm_KgL_SC", "PERCENTO_MM_ALL_KgL")]
    [InlineData("50al50Fid_KgL", "PERCENTO_FID_ALL_KgL")]
    [InlineData("PERCENTO_FID_ALL_KgL", "PERCENTO_FID_ALL_KgL")]
    [InlineData("TP_MM_SCONTO", "TP_MM_SCONTO")]
    [InlineData("NM_MM", "NM_MM")]
    [InlineData("", "")]
    [InlineData(null, "")]
    public void La_chiave_perde_le_declinazioni_del_format_vecchio(string? combinazione, string attesa)
    {
        Assert.Equal(attesa, NuovoFormatEdro21.ChiaveMeccanica(combinazione!));
    }

    // --- mappa ---

    [Fact]
    public void Stile_xxx_e_riga_mancante()
    {
        var mappa = new List<Stili> { Riga("TP_MM", "prezzo_offerta", "27_PREZ_PrezzoOfferta"), Riga("TP_MM", "sconto_norm", " XXX ") };

        Assert.Equal("27_PREZ_PrezzoOfferta", NuovoFormatEdro21.Stile(mappa, "TP_MM", "prezzo_offerta"));
        Assert.Equal(NuovoFormatEdro21.NonPrevisto, NuovoFormatEdro21.Stile(mappa, "TP_MM", "sconto_norm"));
        Assert.Equal("", NuovoFormatEdro21.Stile(mappa, "TP_MM", "M_MM"));
        Assert.Equal("", NuovoFormatEdro21.Stile(mappa, "NM_MM", "prezzo_offerta"));
    }

    [Fact]
    public void La_versione_si_legge_dalla_sua_chiave()
    {
        const string json = "{\"stileList\":[{\"meccanica\":\"A\",\"nome_campo\":\"b\",\"stile\":\"c\"}],\"nuovoFormat\":[{\"meccanica\":\"TP_MM\",\"nome_campo\":\"prezzo_offerta\",\"stile\":\"27_X\"}]}";

        var riga = Assert.Single(NuovoFormatEdro21.LeggiVersione(json, "nuovoFormat"));
        Assert.Equal("27_X", riga.stile);
        Assert.Empty(NuovoFormatEdro21.LeggiVersione(json, "altra"));
        Assert.Empty(NuovoFormatEdro21.LeggiVersione("{\"nuovoFormat\":5}", "nuovoFormat"));
        Assert.Empty(NuovoFormatEdro21.LeggiVersione("", "nuovoFormat"));
    }

    [Fact]
    public void La_mappa_nuova_di_Edro21_e_quella_del_cliente()
    {
        var mappa = MappaNuova();

        Assert.Equal(837, mappa.Count);
        Assert.Equal(20, mappa.Select(r => r.meccanica).Distinct().Count());
        Assert.All(mappa, r => Assert.True(r.stile.StartsWith("27_") || r.stile == "xxx" || r.stile == "ERR_Errore" || r.stile == "AGE_Agenzia", r.stile));
        Assert.Equal("27_PREZ_PrezzoOfferta", NuovoFormatEdro21.Stile(mappa, "TP_MM", "prezzo_offerta"));
        Assert.Equal("27_PREZ_PrezzoOfferta_EURprima_boxetto", NuovoFormatEdro21.Stile(mappa, "PERCENTO_MM_ALL_boxetto", "prezzo_offerta_etto_EURprima"));
        Assert.Equal("27_SCONTO_grande", NuovoFormatEdro21.Stile(mappa, "PERCENTO_FID_ALL", "sconto_fid"));
        Assert.Equal(NuovoFormatEdro21.NonPrevisto, NuovoFormatEdro21.Stile(mappa, "TP_MM", "prezzo_offerta_EURprima"));
    }

    [Fact]
    public void La_mappa_principale_resta_quella_di_prima()
    {
        var principale = JObject.Parse(FileMappa.Value).ToObject<MappaStili>()!;

        Assert.True(principale.stileList.Count > 60000);
        Assert.DoesNotContain(principale.stileList, r => r.stile.StartsWith("27_"));
    }

    // --- scelta delle etichette ---

    private static Func<string, string> Valori(Dictionary<string, string> v) => c => v.TryGetValue(c, out var x) ? x : "";

    [Fact]
    public void Vale_il_primo_campo_con_uno_stile()
    {
        var mappa = new List<Stili>
        {
            Riga("TP_MM_KgL_ofalkg", "prezzo_offerta", "xxx"),
            Riga("TP_MM_KgL_ofalkg", "prezzo_offerta_KgL", "27_PREZ_PrezzoOfferta"),
            Riga("TP_MM_KgL_ofalkg", "prezzo_offerta_etto", "xxx"),
        };
        var scelta = NuovoFormatEdro21.Scegli(mappa, "TP_MM_KgL_ofalkg", new[] { "prezzo_offerta", "prezzo_offerta_KgL", "prezzo_offerta_etto" },
            Valori(new() { ["prezzo_offerta"] = "2,49", ["prezzo_offerta_KgL"] = "9,96" }));

        Assert.Equal((NuovoFormatEdro21.Esito.Compila, "prezzo_offerta_KgL", "27_PREZ_PrezzoOfferta", "9,96"), scelta);
    }

    [Fact]
    public void Tutte_xxx_o_senza_valore_si_toglie()
    {
        var mappa = new List<Stili> { Riga("TP_MM", "sconto_norm", "xxx"), Riga("TP_MM", "sconto_fid", "xxx"), Riga("TP_FID", "prezzo_offerta_EURprima", "27_E") };

        Assert.Equal(NuovoFormatEdro21.Esito.Togli, NuovoFormatEdro21.Scegli(mappa, "TP_MM", new[] { "sconto_norm", "sconto_fid" }, Valori(new() { ["sconto_norm"] = "30" })).esito);
        Assert.Equal(NuovoFormatEdro21.Esito.Togli, NuovoFormatEdro21.Scegli(mappa, "TP_FID", new[] { "prezzo_offerta_EURprima" }, Valori(new() { ["prezzo_offerta_EURprima"] = "  " })).esito);
    }

    [Fact]
    public void Senza_righe_resta_lo_stile_del_box_se_c_e_un_valore()
    {
        var mappa = new List<Stili> { Riga("TP_MM", "M_MM", "xxx") };

        Assert.Equal((NuovoFormatEdro21.Esito.StileDelBox, "M_MM", "", "3 pezzi € 1,00"),
            NuovoFormatEdro21.Scegli(mappa, "NM_MM", new[] { "M_MM" }, Valori(new() { ["M_MM"] = "3 pezzi € 1,00" })));
        Assert.Equal(NuovoFormatEdro21.Esito.Togli, NuovoFormatEdro21.Scegli(mappa, "NM_MM", new[] { "PezzConf_NM" }, Valori(new())).esito);
    }

    // --- passo finale sul BOX101 ---

    private static Dictionary<string, CompiledField> Compilati(CompiledFieldInterpreter interprete)
    {
        interprete.finalizeFields();
        return interprete.getFields().compiledFields.ToDictionary(f => f.labelName);
    }

    [Fact]
    public void TP_MM_prezzo_e_al_kg_il_resto_si_toglie()
    {
        var interprete = new CompiledFieldInterpreter();
        interprete.assignCompiledField("sconto_norm", "SCONTO_Normale", "30");
        interprete.assignCompiledField("prezzo_offerta_etto", "PREZ_NoSconto_boxetto", "0,99");
        interprete.assignCompiledField("tipoS_norm", "xxx", "%");
        interprete.assignCompiledField("descrizione", "", "<27_DES_descr_nome>PASTA</27_DES_descr_nome>");
        interprete.removeCompiledField("prezzo_offerta_gruppo");

        NuovoFormatEdro21.Applica(interprete, MappaNuova(), "TP_MM_evento", new Dictionary<string, string>
        {
            ["prezzo_offerta"] = "1,99",
            ["prezzo_offerta_EURprima"] = "€ 1,99",
            ["campo_offerta"] = "€ 2,50",
            ["campo_offerta_KgL"] = "al kg € 3,98",
            ["campo_offerta_KgL_sconto"] = "al kg da € 5,00 a € 3,98",
            ["sconto_effettivo_grande"] = "-20%",
        }, c => new[] { "veicolato_" + c });

        var campi = Compilati(interprete);
        Assert.Equal(new[] { "campo_offerta_KgL_sconto", "descrizione", "prezzo_offerta" }, campi.Keys.OrderBy(k => k));
        Assert.Equal(("27_PREZ_PrezzoOfferta", "1,99"), (campi["prezzo_offerta"].paragraphName, campi["prezzo_offerta"].content));
        Assert.Equal(("27_PREZ_Campo_alKgL", "al kg € 3,98"), (campi["campo_offerta_KgL_sconto"].paragraphName, campi["campo_offerta_KgL_sconto"].content));
        Assert.Equal(new[] { "veicolato_campo_offerta_KgL" }, campi["campo_offerta_KgL_sconto"].veicolatoDa);

        var cancellati = interprete.getFields().deletedFields;
        Assert.DoesNotContain("prezzo_offerta_gruppo", cancellati);
        foreach (var tolto in new[] { "prezzo_offerta_EURprima", "gruppo_prezzo_secondario", "campo_offerta", "sconto", "gruppo_sconto",
                     "sconto_effettivo_grande", "gruppo_sconto_effettivo", "PezzConf_NM", "gruppo_pezzi_conf", "M_MM", "sy_etto", "sy_etto_sconto",
                     "sconto_norm", "prezzo_offerta_etto", "tipoS_norm", "rect_etto", "LBL_Carte" })
        {
            Assert.Contains(tolto, cancellati);
        }
    }

    [Fact]
    public void Percentuale_etto_del_boxetto()
    {
        var interprete = new CompiledFieldInterpreter();

        NuovoFormatEdro21.Applica(interprete, MappaNuova(), "PERCENTO_MM_ALL_boxetto_bdp", new Dictionary<string, string>
        {
            ["prezzo_offerta"] = "1,49",
            ["prezzo_offerta_etto"] = "0,75",
            ["prezzo_offerta_etto_EURprima"] = "€ 0,75",
            ["campo_offerta_etto"] = "€ 1,00",
            ["stringa_etto"] = "all'etto da € 1,00 a € 0,75",
            ["sconto_norm"] = "25",
        }, c => null!);

        var campi = Compilati(interprete);
        Assert.Equal("27_PREZ_PrezzoOfferta_EURprima_boxetto", campi["prezzo_offerta_EURprima"].paragraphName);
        Assert.Equal("€ 0,75", campi["prezzo_offerta_EURprima"].content);
        Assert.Equal(("27_PREZ_PrezzoBase_barrato", "€ 1,00"), (campi["campo_offerta"].paragraphName, campi["campo_offerta"].content));
        Assert.Equal(("27_PREZ_Campo_alKgL_Descr2_boxetto", "all'etto da € 1,00 a € 0,75"), (campi["campo_offerta_KgL_sconto"].paragraphName, campi["campo_offerta_KgL_sconto"].content));
        Assert.Equal(("27_SCONTO_grande", "25"), (campi["sconto"].paragraphName, campi["sconto"].content));
        Assert.False(campi.ContainsKey("prezzo_offerta"));

        var cancellati = interprete.getFields().deletedFields;
        Assert.Contains("prezzo_offerta_gruppo", cancellati);
        Assert.Contains("sy_etto", cancellati);
        Assert.DoesNotContain("sy_etto_sconto", cancellati);
    }

    [Fact]
    public void Meccanica_senza_righe_lascia_lo_stile_del_box()
    {
        var interprete = new CompiledFieldInterpreter();
        interprete.assignCompiledField("M_MM", "PREZ_Campo_M_MM", "3 pezzi € 1,00");

        NuovoFormatEdro21.Applica(interprete, MappaNuova(), "NM_MM_KgL", new Dictionary<string, string>
        {
            ["prezzo_offerta"] = "2,00",
            ["PezzConf_NM"] = "3 pezzi",
            ["M_MM"] = "3 pezzi € 1,00",
        }, c => null!);

        var campi = Compilati(interprete);
        Assert.Equal(("", "2,00"), (campi["prezzo_offerta"].paragraphName, campi["prezzo_offerta"].content));
        Assert.Equal(("", "3 pezzi"), (campi["PezzConf_NM"].paragraphName, campi["PezzConf_NM"].content));
        Assert.Equal(("", "3 pezzi € 1,00"), (campi["M_MM"].paragraphName, campi["M_MM"].content));
        Assert.DoesNotContain("gruppo_pezzi_conf", interprete.getFields().deletedFields);
    }

    // --- GetStileForField e stili scritti nel codice ---

    private static MappaStili MappaConVersione()
    {
        var mappa = new MappaStili
        {
            stileList = new List<Stili>
            {
                Riga("TP_MM", "prezzo_offerta", "PREZ_NoSconto"),
                Riga("TP_MM_SC", "prezzo_offerta", "PREZ_NoSconto_SC"),
            }
        };
        NuovoFormatEdro21.Associa(mappa, new List<Stili>
        {
            Riga("TP_MM", "prezzo_offerta", "27_PREZ_PrezzoOfferta"),
            Riga("TP_MM", "sconto_norm", "xxx"),
        });
        return mappa;
    }

    [Fact]
    public void Il_BOX101_legge_la_mappa_nuova_senza_SC_A_e_ripieghi()
    {
        var edro = new Edro21();
        var mappa = MappaConVersione();

        Assert.Equal("27_PREZ_PrezzoOfferta", edro.GetStileForField(mappa, "TP_MM_evento", "prezzo_offerta", "BOX101", "SC"));
        Assert.Equal("27_PREZ_PrezzoOfferta", edro.GetStileForField(mappa, "TP_MM_sdb", "prezzo_offerta", "BOX101", "SS"));
        Assert.Equal("xxx", edro.GetStileForField(mappa, "TP_MM", "sconto_norm", "BOX101", "SS"));
        Assert.Equal("", edro.GetStileForField(mappa, "TP_MM_KgL", "prezzo_offerta", "BOX101", "SS"));
    }

    [Fact]
    public void Gli_altri_box_restano_sulla_mappa_principale()
    {
        var edro = new Edro21();
        var mappa = MappaConVersione();

        Assert.Equal("PREZ_NoSconto", edro.GetStileForField(mappa, "TP_MM", "prezzo_offerta", "BOX1", "SS"));
        Assert.Equal("A.PREZ_NoSconto_SC", edro.GetStileForField(mappa, "TP_MM", "prezzo_offerta", "BOX6", "SC"));
        Assert.Equal("null", edro.GetStileForField(mappa, "NM_MM", "M_MM", "BOX7", "SS"));
    }

    [Fact]
    public void Una_mappa_senza_versione_associata_non_ha_righe_nuove()
    {
        var mappa = new MappaStili { stileList = new List<Stili>() };

        Assert.Empty(NuovoFormatEdro21.MappaDi(mappa));
        Assert.Equal("", new Edro21().GetStileForField(mappa, "TP_MM", "prezzo_offerta", "BOX101", "SS"));
    }

    [Fact]
    public void L_esempio_del_BOX101_ha_lo_stile_nuovo()
    {
        var record = new Dictionary<string, object>();

        Assert.Equal("27_DES_descr_es", Edro21.getStileEsempio(record, "SC", "BOX101"));
        Assert.Equal("DES_descr_es_MC", Edro21.getStileEsempio(record, "SS", "BOX14"));
        Assert.Equal("A.DES_descr_es_SC", Edro21.getStileEsempio(record, "SC", "BOX1"));
        Assert.Equal("DES_descr_es", Edro21.getStileEsempio(record, "SS", "BOX1"));
    }

    // --- l'esportazione del volantino ---

    private static string Sorgente() => File.ReadAllText(DllAgenziaLibTests.TrovaFile("AgenziaLib/Edro21.cs")).Replace("\r", "");

    [Fact]
    public void L_esportazione_lega_la_mappa_nuova_e_la_applica_prima_della_regola_al_pezzo()
    {
        var sorgente = Sorgente();

        Assert.Contains("NuovoFormatEdro21.Associa(mappaStili, SourceInCache(pathMappaStili,", sorgente);

        var applica = sorgente.IndexOf("NuovoFormatEdro21.Applica(interprete, NuovoFormatEdro21.MappaDi(mappaStili), combinazioneAssegnata + suffix_plus,", StringComparison.Ordinal);
        var alPezzo = sorgente.IndexOf("if (Descrizione4.Trim().ToLower() == \"al pezzo\")", StringComparison.Ordinal);
        var finalize = sorgente.IndexOf("interprete.finalizeFields();", StringComparison.Ordinal);
        Assert.True(applica > 0, "manca il passo finale del BOX101");
        Assert.True(applica < alPezzo && alPezzo < finalize);
    }

    [Fact]
    public void Nel_BOX101_la_descrizione_non_prende_la_stringa_dell_etto_e_usa_gli_stili_nuovi()
    {
        var sorgente = Sorgente();

        Assert.Matches(new Regex(@"var no_str_etto = [^;]*;\s*//[^\n]*\n\s*//[^\n]*\n\s*if \(NuovoFormatEdro21\.E\(codiceBox\)\)\s*\{\s*no_str_etto = true;"), sorgente);
        Assert.Contains("NuovoFormatEdro21.E(codiceBox) ? NuovoFormatEdro21.StileDescrAlKg : getStileKg(recItem, canale)", sorgente);
        Assert.Contains("NuovoFormatEdro21.E(codiceBox) ? NuovoFormatEdro21.StileTakeAway : getStileTakeAway(recItem, canale)", sorgente);
    }
}
