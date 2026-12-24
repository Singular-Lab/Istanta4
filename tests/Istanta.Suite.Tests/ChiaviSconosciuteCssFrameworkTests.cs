using System.Reflection;
using Istanta.Models;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-8cd7119b: Istanta legge e riscrive il SourceFrameworkCss attraverso il suo modello C#, quando lo
/// consegna al Plugin, quando l'editor lo salva e quando si riordinano i livelli. Una chiave che il
/// modello non conosce non deve perdersi in nessuno di questi passaggi: altrimenti un JSON piu' nuovo
/// del server perde le sue regole, e dal file sparisce al primo salvataggio.
/// </summary>
public class ChiaviSconosciuteCssFrameworkTests
{
    /// Chiavi sconosciute alla radice, in un livello, in una definizione, in una voce di box, in una
    /// condizione annidata, in un'ancora e in una variante del fix foto. I valori sono di tipo diverso.
    private const string Json = "{\"defaultBox\":\"BOX1\",\"chiaveRadice\":{\"a\":1},"
        + "\"livelli\":[{\"id\":1,\"ordine\":1,\"chiaveLivello\":\"x\",\"definizioni\":[{\"chiaveDefinizione\":[1,2]}]},{\"id\":2,\"ordine\":2}],"
        + "\"dbRidimensionamentiAllineamenti\":{\"chiaveDb\":true,\"modificheCssPerKit\":[{\"operazioniPerBox\":[{\"nomiBox\":[\"BOX1\"],"
        + "\"chiaveVoce\":[{\"testo\":\"t\"}],"
        + "\"allineamenti\":[{\"nomeGruppo\":\"g\",\"followAnchor\":[{\"nomiGruppiSeguiti\":[\"a\"],\"chiaveAncora\":2.5}],"
        + "\"listSetCondizioni\":[{\"setCondizioni\":[{\"elementiDaTrovare\":[\"base\"],\"chiaveCondizione\":[\"X\"]}]}]}]}]}],"
        + "\"fixFoto\":{\"sequenza\":[{\"tipo\":\"simulazioni\",\"varianti\":[{\"nome\":\"v\",\"passi\":[],\"chiaveVariante\":null}]}]}}}";

    private static readonly (string percorso, string valore)[] Attese =
    {
        ("chiaveRadice", "{\"a\":1}"),
        ("livelli[0].chiaveLivello", "\"x\""),
        ("livelli[0].definizioni[0].chiaveDefinizione", "[1,2]"),
        ("dbRidimensionamentiAllineamenti.chiaveDb", "true"),
        ("dbRidimensionamentiAllineamenti.modificheCssPerKit[0].operazioniPerBox[0].chiaveVoce", "[{\"testo\":\"t\"}]"),
        ("dbRidimensionamentiAllineamenti.modificheCssPerKit[0].operazioniPerBox[0].allineamenti[0].followAnchor[0].chiaveAncora", "2.5"),
        ("dbRidimensionamentiAllineamenti.modificheCssPerKit[0].operazioniPerBox[0].allineamenti[0].listSetCondizioni[0].setCondizioni[0].chiaveCondizione", "[\"X\"]"),
        ("dbRidimensionamentiAllineamenti.fixFoto.sequenza[0].varianti[0].chiaveVariante", "null"),
    };

    private static void ContieneLeChiavi(JObject risultato)
    {
        foreach (var (percorso, valore) in Attese)
        {
            var trovata = risultato.SelectToken(percorso);
            Assert.True(trovata != null, "manca " + percorso);
            Assert.Equal(valore, trovata!.ToString(Formatting.None));
        }
    }

    [Fact]
    public void Ogni_classe_del_modello_del_CssFramework_conserva_le_chiavi_sconosciute()
    {
        // Proprieta' e campi pubblici, come li serializza Newtonsoft. Una classe nuova senza la base fa
        // fallire il test col suo nome: e' la chiave che avrebbe perso.
        var visti = new HashSet<Type>();
        void Visita(Type t)
        {
            if (t.IsGenericType) { foreach (var a in t.GetGenericArguments()) Visita(a); return; }
            if (t.IsArray) { Visita(t.GetElementType()!); return; }
            var sottostante = Nullable.GetUnderlyingType(t);
            if (sottostante != null) { Visita(sottostante); return; }
            if (!t.IsClass || t == typeof(string) || t.Namespace == null || !t.Namespace.StartsWith("Istanta")) return;
            if (!visti.Add(t)) return;
            foreach (var p in t.GetProperties(BindingFlags.Public | BindingFlags.Instance)) Visita(p.PropertyType);
            foreach (var f in t.GetFields(BindingFlags.Public | BindingFlags.Instance)) Visita(f.FieldType);
        }
        Visita(typeof(DbFrameworkCss));

        Assert.True(visti.Count > 40, "la visita del modello si e' fermata presto: " + visti.Count);
        var senza = visti.Where(t => !typeof(ConChiaviSconosciute).IsAssignableFrom(t)).Select(t => t.Name).OrderBy(n => n).ToList();
        Assert.Empty(senza);
    }

    [Fact]
    public void Il_Plugin_riceve_le_chiavi_che_il_server_non_conosce()
    {
        var modello = JsonConvert.DeserializeObject<DbFrameworkCss>(Json)!;

        ContieneLeChiavi(JObject.Parse(JsonConvert.SerializeObject(modello)));
        // getDbAllineamentiSource serve la sola sezione degli allineamenti.
        var servito = JObject.Parse(JsonConvert.SerializeObject(modello.dbRidimensionamentiAllineamenti));
        Assert.Equal("true", servito["chiaveDb"]!.ToString(Formatting.None));
        Assert.Equal("[\"X\"]", servito.SelectToken("modificheCssPerKit[0].operazioniPerBox[0].allineamenti[0].listSetCondizioni[0].setCondizioni[0].chiaveCondizione")!.ToString(Formatting.None));
    }

    [Fact]
    public void Il_salvataggio_dall_editor_e_il_riordino_dei_livelli_riscrivono_le_chiavi_sconosciute()
    {
        var cartella = Directory.CreateTempSubdirectory("chiavi-sconosciute-").FullName + Path.DirectorySeparatorChar;
        try
        {
            var db = new DbFrameworkCss();
            db.SetExternalPath(cartella);
            var esito = db.SetJsonSource(Json);
            Assert.True(esito.Esito, esito.error);
            var file = Path.Combine(cartella, DbFrameworkCss.dbSourceName);
            ContieneLeChiavi(JObject.Parse(File.ReadAllText(file)));

            var riordino = new ExternalSourceClass(cartella).editOrdineLivello(1, 2);
            Assert.True(riordino.Esito, riordino.error);
            var dopo = JObject.Parse(File.ReadAllText(file));
            Assert.Equal(2, dopo.SelectToken("livelli[?(@.id == 1)].ordine")!.Value<int>());
            ContieneLeChiavi(dopo);
        }
        finally
        {
            Directory.Delete(cartella, true);
        }
    }

    [Fact]
    public void Senza_chiavi_sconosciute_il_modello_scrive_come_prima()
    {
        var modello = JsonConvert.DeserializeObject<DbFrameworkCss>("{\"defaultBox\":\"BOX1\",\"livelli\":[{\"id\":1,\"ordine\":1}]}")!;
        var scritto = JObject.Parse(JsonConvert.SerializeObject(modello));

        Assert.Null(modello.chiaviSconosciute);
        Assert.DoesNotContain(scritto.DescendantsAndSelf().OfType<JProperty>(), p => p.Name == "chiaviSconosciute");
    }

    [Fact]
    public void Il_CssFramework_di_ogni_cliente_passa_dal_modello_senza_perdere_niente()
    {
        // Le configurazioni vere: ogni chiave del file deve uscire dal modello. Quelle conosciute col loro
        // valore come prima; ora anche quelle che il modello non dichiara.
        foreach (var cliente in new[] { "Edro21", "Coopfi", "Famila", "Pac", "Trea", "vergine" })
        {
            var percorso = DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/" + cliente + "/SourceFrameworkCss.json");
            var originale = JObject.Parse(File.ReadAllText(percorso));
            var riscritto = JObject.Parse(JsonConvert.SerializeObject(JsonConvert.DeserializeObject<DbFrameworkCss>(originale.ToString())));

            var mancanti = originale.DescendantsAndSelf().OfType<JProperty>()
                .Select(p => p.Path)
                .Where(percorsoChiave => riscritto.SelectToken(percorsoChiave) == null)
                .Take(5)
                .ToList();
            Assert.True(mancanti.Count == 0, cliente + ": chiavi perse " + string.Join(", ", mancanti));
        }
    }

    /// TASK-c228b38b: l'elenco degli elementi di un'ancora statica passa dal modello; un'ancora che non
    /// ce l'ha resta senza, cosi' il primo salvataggio dall'editor non lo scrive in tutte le ancore.
    [Fact]
    public void L_elenco_degli_elementi_di_un_ancora_statica_si_conserva_e_non_si_aggiunge()
    {
        const string json = "{\"dbRidimensionamentiAllineamenti\":{\"modificheCssPerKit\":[{\"operazioniPerBox\":[{\"nomiBox\":[\"BOX101\"],"
            + "\"allineamenti\":[{\"nomeGruppo\":\"Campi_DX\",\"staticAnchor\":["
            + "{\"xAnchor\":null,\"yAnchor\":{\"distance\":\"2.801%\",\"applyToSingleLevels\":false,\"allineaAlLato\":1,\"allineaLato\":1},\"listSetCondizioni\":null},"
            + "{\"elementi\":[\"LBL_Titolari\",\"descr*\"],\"xAnchor\":{\"distance\":\"0\",\"applyToSingleLevels\":true,\"allineaAlLato\":1,\"allineaLato\":1},\"yAnchor\":null,\"listSetCondizioni\":null}]}]}]}]}}";

        var modello = JsonConvert.DeserializeObject<DbFrameworkCss>(json)!;
        var scritto = JObject.Parse(JsonConvert.SerializeObject(modello, Formatting.None));
        var ancore = (JArray)scritto.SelectToken("dbRidimensionamentiAllineamenti.modificheCssPerKit[0].operazioniPerBox[0].allineamenti[0].staticAnchor")!;

        Assert.Null(ancore[0]["elementi"]);
        Assert.Equal(new[] { "LBL_Titolari", "descr*" }, ancore[1]["elementi"]!.Values<string>());
        Assert.Equal("2.801%", ancore[0]["yAnchor"]!["distance"]!.Value<string>());
    }

    /// TASK-15145953: soloVerso delle ancore di follow e stringiTesti dell'evita traccia passano dal modello,
    /// lo 0 compreso; dove mancano restano assenti, cosi' un salvataggio dall'editor non li scrive ovunque.
    [Fact]
    public void Verso_delle_ancore_di_follow_e_stringimento_dei_testi_si_conservano_e_non_si_aggiungono()
    {
        const string json = "{\"dbRidimensionamentiAllineamenti\":{\"modificheCssPerKit\":[{\"operazioniPerBox\":[{\"nomiBox\":[\"BOX104\"],"
            + "\"allineamenti\":[{\"nomeGruppo\":\"descrizioneInBasso\",\"followAnchor\":["
            + "{\"nomiGruppiSeguiti\":[\"LBL_quantitativi\"],\"xAnchor\":{\"distance\":-0.5,\"allineaAlLato\":0,\"allineaLato\":1},\"yAnchor\":null},"
            + "{\"nomiGruppiSeguiti\":[\"rect_prezzi\"],\"xAnchor\":{\"distance\":-1,\"allineaAlLato\":0,\"allineaLato\":1,\"soloVerso\":0},\"yAnchor\":null}],"
            + "\"evitaTracciaAllineamento\":{\"evitaTracciaBase\":true,\"useTextBounds\":false,\"distance\":0,\"stringiTesti\":true}},"
            + "{\"nomeGruppo\":\"Campi_DX\",\"evitaTracciaAllineamento\":{\"evitaTracciaBase\":true,\"useTextBounds\":true,\"distance\":0}}]}]}]}}";

        var modello = JsonConvert.DeserializeObject<DbFrameworkCss>(json)!;
        var scritto = JObject.Parse(JsonConvert.SerializeObject(modello, Formatting.None));
        var regole = (JArray)scritto.SelectToken("dbRidimensionamentiAllineamenti.modificheCssPerKit[0].operazioniPerBox[0].allineamenti")!;
        var ancore = (JArray)regole[0]!["followAnchor"]!;

        Assert.Null(ancore[0]["xAnchor"]!["soloVerso"]);
        Assert.Equal(0, ancore[1]["xAnchor"]!["soloVerso"]!.Value<int>());
        Assert.True(regole[0]!["evitaTracciaAllineamento"]!["stringiTesti"]!.Value<bool>());
        Assert.Null(regole[1]!["evitaTracciaAllineamento"]!["stringiTesti"]);
    }

    /// IST-641: gli elementi esclusi dal controllo degli angoli arrotondati passano dal modello; dove
    /// mancano restano assenti.
    [Fact]
    public void Esclusi_dagli_angoli_dell_evita_traccia_si_conservano_e_non_si_aggiungono()
    {
        const string json = "{\"dbRidimensionamentiAllineamenti\":{\"modificheCssPerKit\":[{\"operazioniPerBox\":[{\"nomiBox\":[\"BOX101\"],"
            + "\"allineamenti\":[{\"nomeGruppo\":\"Logo_BassieFissi\","
            + "\"evitaTracciaAllineamento\":{\"evitaTracciaBase\":true,\"useTextBounds\":true,\"distance\":0,\"esclusiDagliAngoli\":[\"*logo_BassieFissi*\"]}},"
            + "{\"nomeGruppo\":\"Loghi_DX\",\"evitaTracciaAllineamento\":{\"evitaTracciaBase\":true,\"useTextBounds\":true,\"distance\":1}}]}]}]}}";

        var modello = JsonConvert.DeserializeObject<DbFrameworkCss>(json)!;
        var scritto = JObject.Parse(JsonConvert.SerializeObject(modello, Formatting.None));
        var regole = (JArray)scritto.SelectToken("dbRidimensionamentiAllineamenti.modificheCssPerKit[0].operazioniPerBox[0].allineamenti")!;

        Assert.Equal(new[] { "*logo_BassieFissi*" }, regole[0]!["evitaTracciaAllineamento"]!["esclusiDagliAngoli"]!.Values<string>());
        Assert.Null(regole[1]!["evitaTracciaAllineamento"]!["esclusiDagliAngoli"]);
    }
}
