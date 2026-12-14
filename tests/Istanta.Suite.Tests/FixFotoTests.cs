using Istanta.Models;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-9bf94d47: la configurazione del fix foto viaggia nel SourceFrameworkCss, nella sezione
/// fixFoto generale (con le scelte per box in perBox) e nelle voci dei kit. Il modello non deve
/// perderla: il Plugin la riceve da scaricaAllineamenti, che serializza il modello, e l'editor la
/// salva passando dal modello.
/// </summary>
public class FixFotoTests
{
    [Fact]
    public void Una_voce_senza_fix_foto_lo_legge_assente()
    {
        var box = JsonConvert.DeserializeObject<modificheCssBox>("{\"nomiBox\":[\"BOX1\"]}");
        var radice = JsonConvert.DeserializeObject<DbRidimensionamentiAllineamenti>("{\"modificheCssPerKit\":[]}");

        Assert.Null(box!.fixFoto);
        Assert.Null(radice!.fixFoto);
    }

    [Fact]
    public void La_sezione_generale_si_legge_con_perBox_distanziamento_e_dati_dell_agenzia()
    {
        const string json = "{\"modificheCssPerKit\":[],\"fixFoto\":{\"lavorazioni\":[1,2],"
            + "\"distanziamento\":[{\"foto\":2,\"percDistFoto\":[{\"percDistanceXFoto\":[0.5],\"percDistanceYFoto\":[-0.25],"
            + "\"startRangeRatioCondition\":0,\"endRangeRatioCondition\":null}]}],"
            + "\"eccezioniIgnorati\":[\"*LOGO_filiera*\"],\"marginiFoto\":[1,1],"
            + "\"agenzia\":{\"descrizioneAllineataA\":[\"prezzo_offerta\"]},"
            + "\"perBox\":[{\"nomiBox\":[\"BOX40\"],\"modo\":\"nessuno\"},"
            + "{\"nomiBox\":[\"BOX7\"],\"agenzia\":{\"gruppoDescrizione\":\"gruppo_descrizione_BIS\",\"spostaDescrizioneSenzaGruppo\":false}}]}}";

        var fix = JsonConvert.DeserializeObject<DbRidimensionamentiAllineamenti>(json)!.fixFoto!;

        Assert.Equal(new List<int> { 1, 2 }, fix.lavorazioni);
        Assert.Null(fix.modo);
        var intervallo = fix.distanziamento!.Single().percDistFoto.Single();
        Assert.Equal(0.5, intervallo.percDistanceXFoto.Single());
        Assert.Null(intervallo.endRangeRatioCondition);
        Assert.Equal("*LOGO_filiera*", fix.eccezioniIgnorati!.Single());
        Assert.Equal(new List<double> { 1, 1 }, fix.marginiFoto);
        Assert.Equal("prezzo_offerta", fix.agenzia!["descrizioneAllineataA"]![0]!.Value<string>());
        Assert.Equal("nessuno", fix.perBox!.Single(p => p.nomiBox.Contains("BOX40")).modo);
        Assert.False(fix.perBox!.Single(p => p.nomiBox.Contains("BOX7")).agenzia!["spostaDescrizioneSenzaGruppo"]!.Value<bool>());
    }

    [Fact]
    public void Un_salvataggio_non_perde_la_configurazione_ne_i_dati_dell_agenzia()
    {
        var originale = new DbRidimensionamentiAllineamenti
        {
            fixFoto = new FixFotoGeneraleObj
            {
                marginiBox = new List<double> { 0, 0, 0, 0 },
                marginiElementi = new List<MargineElementoFixFotoObj> { new() { label = "descrizione", padding = new List<double> { 1, 2, 3, 4 } } },
                agenzia = JObject.Parse("{\"elementiSottoDescrizione\":[\"PIEDE_Titolari*\"]}"),
                perBox = new List<FixFotoPerBoxObj> { new() { nomiBox = new List<string> { "BOX14", "BOX41" }, modo = "semplice" } }
            }
        };
        originale.modificheCssPerKit.Add(new dbModifiche
        {
            operazioniPerBox = new List<modificheCssBox> { new() { nomiBox = new List<string>(), fixFoto = new FixFotoObj { lavorazioni = new List<int> { 1 } } } }
        });

        var riletto = JsonConvert.DeserializeObject<DbRidimensionamentiAllineamenti>(JsonConvert.SerializeObject(originale))!;

        Assert.Equal(new List<double> { 0, 0, 0, 0 }, riletto.fixFoto!.marginiBox);
        Assert.Equal(new List<double> { 1, 2, 3, 4 }, riletto.fixFoto.marginiElementi!.Single().padding);
        Assert.Equal("PIEDE_Titolari*", riletto.fixFoto.agenzia!["elementiSottoDescrizione"]![0]!.Value<string>());
        Assert.Equal("semplice", riletto.fixFoto.perBox!.Single().modo);
        Assert.Equal(new List<int> { 1 }, riletto.modificheCssPerKit.Single().operazioniPerBox.Single().fixFoto!.lavorazioni);
    }

    /// <summary>
    /// I dati che stavano nel custom.js di Edro21 arrivano al Plugin come li scrive il file.
    /// </summary>
    [Fact]
    public void Il_CssFramework_di_Edro21_porta_i_dati_del_fix_foto_dal_modello_al_Plugin()
    {
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(File.ReadAllText(TrovaSorgente("Edro21")))!;

        //Come lo serve scaricaAllineamenti: il modello serializzato.
        var servito = JObject.Parse(JsonConvert.SerializeObject(root.dbRidimensionamentiAllineamenti));
        var fix = servito["fixFoto"]!;

        Assert.Contains("*LOGO_filiera*", fix["eccezioniIgnorati"]!.Values<string>());
        Assert.Equal(new[] { 1.0, 1.0 }, fix["marginiFoto"]!.Values<double>());
        //I20-1240: il fix che stava nel custom.js di Edro21 e' la sequenza del CssFramework.
        var inBasso = fix["sequenza"]![0]!["varianti"]![1]!;
        Assert.Equal("descrizioneInBasso", inBasso["passi"]![0]!["fase"]!.Value<string>());
        Assert.Equal("descrizione", inBasso["scartaSe"]!["rientroInGriglia"]![0]!.Value<string>());
        Assert.Equal(JTokenType.Null, fix["distanziamento"]!.Last!["percDistFoto"]!.Last!["endRangeRatioCondition"]!.Type);
        var perBox = fix["perBox"]!.Children().ToList();
        Assert.Equal("nessuno", perBox.Single(p => p["nomiBox"]!.Values<string>().Contains("BOX40"))["modo"]!.Value<string>());
        Assert.Equal("semplice", perBox.Single(p => p["nomiBox"]!.Values<string>().Contains("BOX41"))["modo"]!.Value<string>());
        Assert.Equal("gruppo_descrizione_BIS", perBox.Single(p => p["nomiBox"]!.Values<string>().Contains("BOX7"))["sequenza"]![0]!["varianti"]![1]!
            ["listSetCondizioni"]![0]!["setCondizioni"]![0]!["elementiDaTrovare"]![0]!.Value<string>());
    }

    /// <summary>
    /// I20-1240: le regole delle fasi della sequenza di Edro21 arrivano al Plugin intere: la fase, il
    /// blocco unico, gli agganci ai prezzi sul testo e al piede, l'evita traccia.
    /// </summary>
    [Fact]
    public void Le_regole_della_descrizione_in_basso_di_Edro21_arrivano_intere()
    {
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(File.ReadAllText(TrovaSorgente("Edro21")))!;
        var servito = JObject.Parse(JsonConvert.SerializeObject(root.dbRidimensionamentiAllineamenti));

        // I20-1308: nei box del format nuovo i prezzi sono ancorati dentro rect_prezzi, e la descrizione
        // segue la sua cornice (la stessa che decide lo scarto della variante), non il testo.
        var formatNuovo = new[] { "BOX101", "BOX104", "BOX107", "BOX114", "BOX115", "BOX130" };
        var regole = servito["modificheCssPerKit"]!.Children()
            .SelectMany(k => k["operazioniPerBox"]!.Children())
            .SelectMany(v => v["allineamenti"]!.Children()
                .Select(a => (regola: a, nuovo: v["nomiBox"]!.Values<string>().Any(b => formatNuovo.Contains(b)), box104: v["nomiBox"]!.Values<string>().Contains("BOX104"),
                    box114: v["nomiBox"]!.Values<string>().Contains("BOX114"))))
            .Where(a => a.regola["nomeGruppo"]!.Value<string>() == "descrizioneInBasso")
            .ToList();

        Assert.NotEmpty(regole);
        //TASK-12cf863c: il BOX114 non ha piu' la regola, inerte in modo semplice (2 voci in meno).
        Assert.Equal(10, regole.Count(r => r.nuovo));
        Assert.DoesNotContain(regole, r => r.box114);
        foreach (var (regola, nuovo, box104, box114) in regole)
        {
            Assert.Equal("descrizioneInBasso", regola["fase"]!.Value<string>());
            Assert.True(regola["bloccoUnico"]!.Value<bool>());
            // TASK-2c3a4901: nel BOX114 la traccia della base (base_MC) resta ma nessuna regola la evita.
            Assert.Equal(!box114, regola["evitaTracciaAllineamento"]!["evitaTracciaBase"]!.Value<bool>());
            var ancore = regola["followAnchor"]!.Children().ToList();
            // TASK-15145953: nel BOX104 prima un'ancora sul testo di LBL_quantitativi, poi quella su rect_prezzi.
            if (box104)
            {
                Assert.Equal(4, ancore.Count);
                Assert.Equal(new[] { "LBL_quantitativi" }, ancore[0]["nomiGruppiSeguiti"]!.Values<string>());
                Assert.True(ancore[0]["useTextBounds"]!.Value<bool>());
                Assert.Equal(0, ancore[1]["xAnchor"]!["soloVerso"]!.Value<int>());
                ancore.RemoveAt(0);
            }
            Assert.Equal(3, ancore.Count);
            Assert.Equal(!nuovo, ancore[0]["useTextBounds"]!.Value<bool>());
            if (nuovo)
            {
                Assert.Equal(new[] { "rect_prezzi" }, ancore[0]["nomiGruppiSeguiti"]!.Values<string>());
            }
            Assert.Equal(0, ancore[0]["xAnchor"]!["allineaAlLato"]!.Value<int>());
            Assert.Equal(1, ancore[0]["xAnchor"]!["allineaLato"]!.Value<int>());
            Assert.Equal("PIEDE_Titolari*", ancore[1]["nomiGruppiSeguiti"]![0]!.Value<string>());
            Assert.Equal("PIEDE_Titolari*", ancore[2]["listSetCondizioni"]![0]!["setCondizioni"]![0]!["elementiDaNonTrovare"]![0]!.Value<string>());
        }
    }

    [Theory]
    [InlineData("Coopfi")]
    [InlineData("Famila")]
    public void Coop_e_Famila_fanno_il_fix_in_volantino_e_PoP(string cliente)
    {
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(File.ReadAllText(TrovaSorgente(cliente)))!;

        var fix = root.dbRidimensionamentiAllineamenti.fixFoto!;

        Assert.Equal(new List<int> { 1, 2 }, fix.lavorazioni);
        Assert.Equal(new List<string> { "sconto", "txt_sconto", "sconto_base", "sfondo" }, fix.elementiIgnorati);
        Assert.Equal(3, fix.distanziamento!.Count);
    }

    /// <summary>
    /// TASK-99de57d1: le regole condizionali del fix foto, il modo a tutto box e i fit 4 e 5 arrivano
    /// al Plugin come li scrive il file.
    /// </summary>
    [Fact]
    public void Le_regole_condizionali_e_l_adattamento_dell_immagine_non_si_perdono()
    {
        const string json = "{\"modificheCssPerKit\":[],\"fixFoto\":{\"perBox\":[{\"nomiBox\":[\"BOX_STD\"],"
            + "\"condizionali\":[{\"quando\":{\"etichette\":[\"FRESCHISSIMI\"],\"lavorazioni\":[1],"
            + "\"campi\":[{\"campo\":\"codice_settore\",\"contiene\":\"58\"}]},"
            + "\"modo\":\"aTuttoBox\",\"adattamentoImmagine\":\"larghezza\"}]}]}}";

        var letto = JsonConvert.DeserializeObject<DbRidimensionamentiAllineamenti>(json)!;
        var riletto = JsonConvert.DeserializeObject<DbRidimensionamentiAllineamenti>(JsonConvert.SerializeObject(letto))!;

        var regola = riletto.fixFoto!.perBox!.Single().condizionali!.Single();
        Assert.Equal(new List<string> { "FRESCHISSIMI" }, regola.quando.etichette);
        Assert.Equal(new List<int> { 1 }, regola.quando.lavorazioni);
        Assert.Equal("58", regola.quando.campi!.Single().contiene);
        Assert.Equal("aTuttoBox", regola.modo);
        Assert.Equal("larghezza", regola.adattamentoImmagine);
    }

    /// <summary>
    /// IST-460: la condizione sulle aree della lavorazione arriva al Plugin e si conserva nel salvataggio;
    /// senza aree resta null, come prima.
    /// </summary>
    [Fact]
    public void La_condizione_sulle_aree_non_si_perde()
    {
        const string json = "{\"modificheCssPerKit\":[],\"fixFoto\":{\"perBox\":[{\"nomiBox\":[\"BOX_STD\"],"
            + "\"condizionali\":[{\"quando\":{\"etichette\":[\"FRESCHISSIMI\"],\"lavorazioni\":[1],\"aree\":[\"B\",\"B1\"]},"
            + "\"modo\":\"aTuttoBox\"},{\"quando\":{\"etichette\":[\"JOLLY\"]},\"modo\":\"semplice\"}]}]}}";

        var letto = JsonConvert.DeserializeObject<DbRidimensionamentiAllineamenti>(json)!;
        var riletto = JsonConvert.DeserializeObject<DbRidimensionamentiAllineamenti>(JsonConvert.SerializeObject(letto))!;

        var regole = riletto.fixFoto!.perBox!.Single().condizionali!;
        Assert.Equal(new List<string> { "B", "B1" }, regole[0].quando.aree);
        Assert.Null(regole[1].quando.aree);
    }

    /// <summary>
    /// IST-460: nel CssFramework di Coop la foto a tutto box dei FRESCHISSIMI vale solo per le aree B e B1.
    /// </summary>
    [Fact]
    public void Coop_la_foto_a_tutto_box_dei_freschissimi_vale_solo_in_B_e_B1()
    {
        string testo = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Coopfi/SourceFrameworkCss.json"));
        var regole = JsonConvert.DeserializeObject<DbFrameworkCss>(testo)!.dbRidimensionamentiAllineamenti;

        var regola = regole.fixFoto!.perBox!.Single(p => p.nomiBox.Contains("BOX_STD")).condizionali!.Single(r => r.modo == "aTuttoBox");
        Assert.Equal(new List<string> { "FRESCHISSIMI" }, regola.quando.etichette);
        Assert.Equal(new List<string> { "B", "B1" }, regola.quando.aree);
    }

    [Fact]
    public void I_fit_4_e_5_sono_la_larghezza_e_l_altezza()
    {
        var fit = JsonConvert.DeserializeObject<FitClass>("{\"nomiElementi\":[\"immagine*\"],\"fit\":[4,5]}")!;

        Assert.Equal(new List<FitOperation> { FitOperation.FILL_WIDTH_CENTERED, FitOperation.FILL_HEIGHT_CENTERED }, fit.fit);
        Assert.Contains("[4,5]", JsonConvert.SerializeObject(fit));
    }

    [Fact]
    public void Coop_mette_a_tutto_box_il_BOX_STD_FRESCHISSIMI_del_volantino()
    {
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(File.ReadAllText(TrovaSorgente("Coopfi")))!;

        var servito = JObject.Parse(JsonConvert.SerializeObject(root.dbRidimensionamentiAllineamenti));
        var regola = servito["fixFoto"]!["perBox"]!.Children()
            .Single(p => p["nomiBox"]!.Values<string>().Contains("BOX_STD"))["condizionali"]!.Single();

        Assert.Equal(new[] { "FRESCHISSIMI" }, regola["quando"]!["etichette"]!.Values<string>());
        Assert.Equal(new[] { 1 }, regola["quando"]!["lavorazioni"]!.Values<int>());
        Assert.Equal("aTuttoBox", regola["modo"]!.Value<string>());
        Assert.Equal("larghezza", regola["adattamentoImmagine"]!.Value<string>());
    }

    /// <summary>
    /// I20-1240: la sequenza del fix foto (passi fixFoto, fase e simulazioni con le varianti) passa
    /// dal modello senza perdere niente, come la riceve il Plugin da scaricaAllineamenti.
    /// </summary>
    [Fact]
    public void La_sequenza_del_fix_foto_arriva_al_Plugin_intera()
    {
        const string json = "{\"modificheCssPerKit\":[],\"fixFoto\":{\"sequenza\":["
            + "{\"tipo\":\"simulazioni\",\"varianti\":["
            + "{\"nome\":\"testiALato\",\"passi\":[]},"
            + "{\"nome\":\"testiInBasso\",\"passi\":[{\"tipo\":\"fase\",\"fase\":\"descrizioneInBasso\"}],"
            + "\"listSetCondizioni\":[{\"setCondizioni\":[{\"elementiDaNonTrovare\":[\"*LOGO_carneS_USOdiANTIBIOTICI*\"]}]}],"
            + "\"scartaSe\":{\"overflow\":[\"descrizione\"],\"sovrapposizioni\":[{\"elementi\":[\"descrizione\"],\"con\":[\"foto_extra*\"]}],\"fuoriBase\":[\"descrizione\"],\"rientroInGriglia\":[\"descrizione\"]}}]},"
            + "{\"tipo\":\"fase\",\"fase\":\"evitaTraccia\"},{\"tipo\":\"fixFoto\"}]}}";

        var modello = JsonConvert.DeserializeObject<DbRidimensionamentiAllineamenti>(json)!;
        var servito = JObject.Parse(JsonConvert.SerializeObject(modello))["fixFoto"]!["sequenza"]!;

        Assert.Equal(new[] { "simulazioni", "fase", "fixFoto" }, servito.Children().Select(p => p["tipo"]!.Value<string>()));
        Assert.Equal("evitaTraccia", servito[1]!["fase"]!.Value<string>());
        var inBasso = servito[0]!["varianti"]![1]!;
        Assert.Equal("testiInBasso", inBasso["nome"]!.Value<string>());
        Assert.Equal("descrizioneInBasso", inBasso["passi"]![0]!["fase"]!.Value<string>());
        Assert.Equal("*LOGO_carneS_USOdiANTIBIOTICI*", inBasso["listSetCondizioni"]![0]!["setCondizioni"]![0]!["elementiDaNonTrovare"]![0]!.Value<string>());
        Assert.Equal("descrizione", inBasso["scartaSe"]!["overflow"]![0]!.Value<string>());
        Assert.Equal("foto_extra*", inBasso["scartaSe"]!["sovrapposizioni"]![0]!["con"]![0]!.Value<string>());
        Assert.Equal("descrizione", inBasso["scartaSe"]!["fuoriBase"]![0]!.Value<string>());
        Assert.Equal("descrizione", inBasso["scartaSe"]!["rientroInGriglia"]![0]!.Value<string>());
        Assert.Empty(servito[0]!["varianti"]![0]!["passi"]!.Children());
    }

    [Fact]
    public void Senza_sequenza_il_fix_foto_resta_quello_di_sempre()
    {
        var fix = JsonConvert.DeserializeObject<DbRidimensionamentiAllineamenti>("{\"modificheCssPerKit\":[],\"fixFoto\":{\"modo\":\"automatico\"}}")!.fixFoto!;

        Assert.Null(fix.sequenza);
    }

    private static string TrovaSorgente(string cliente)
    {
        var relativo = $"Istanta/wwwroot/external_source/{cliente}/SourceFrameworkCss.json";

        var cartella = new DirectoryInfo(AppContext.BaseDirectory);
        while (cartella != null)
        {
            var candidato = Path.Combine(cartella.FullName, relativo.Replace('/', Path.DirectorySeparatorChar));
            if (File.Exists(candidato))
            {
                return candidato;
            }
            cartella = cartella.Parent;
        }

        throw new FileNotFoundException($"Sorgente non trovata risalendo da {AppContext.BaseDirectory}: {relativo}");
    }
}
