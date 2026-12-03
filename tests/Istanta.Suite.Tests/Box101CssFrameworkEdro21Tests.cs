using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-141f1746, secondo ciclo: il BOX101 di Edro21 ha una voce sua nei due kit del volantino del
/// CssFramework. Senza, prendeva le regole di default del kit, pensate per i box vecchi: Campi_DX e
/// lo spostamento lineare muovevano gli oggetti ancorati dentro rect_prezzi e il box usciva
/// scomposto. Ora nessuna regola tocca gli ancorati, e Campi_DX impila dal basso verso l'alto con
/// rect_prezzi al primo livello, come ancora in basso; descrizioneInBasso per il BOX101 non sposta
/// niente. Le voci degli altri box e quelle di default restano come prima.
/// </summary>
public class Box101CssFrameworkEdro21Tests
{
    private static readonly string[] Ancorati =
    {
        "prezzo_offerta_gruppo", "gruppo_sconto", "gruppo_sconto_effettivo", "gruppo_pezzi_conf", "gruppo_prezzo_secondario",
        "campo_offerta", "M_MM", "sy_euro", "prezzo_offerta", "sy_etto", "sy_etto_sconto", "prezzo_offerta_EURprima",
        "sy_-", "sconto", "sy_%", "sconto_effettivo_grande", "rect_sconto_effettivo", "PezzConf_NM", "rect_pezzi_conf",
    };

    private static List<JToken> Kit() =>
        JObject.Parse(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceFrameworkCss.json")))
            ["dbRidimensionamentiAllineamenti"]!["modificheCssPerKit"]!.ToList();

    private static bool DelVolantino(JToken kit) => kit["kit"]!["kitTipoLavorazioniValide"]!.Values<int>().SequenceEqual(new[] { 1 });

    private static JToken? Voce(JToken kit, string box) =>
        kit["operazioniPerBox"]!.FirstOrDefault(o => o["nomiBox"]!.Values<string>().Contains(box));

    private static List<string> Etichette(JToken t) => t["gruppoEtichette"]!.Values<string>().ToList()!;

    [Fact]
    public void Il_BOX101_ha_una_voce_nei_due_kit_del_volantino_e_non_nel_PoP()
    {
        var kit = Kit();

        Assert.Equal(2, kit.Count(DelVolantino));
        Assert.All(kit.Where(DelVolantino), k => Assert.NotNull(Voce(k, "BOX101")));
        Assert.All(kit.Where(k => !DelVolantino(k)), k => Assert.Null(Voce(k, "BOX101")));
    }

    [Fact]
    public void Nessun_ridimensionamento_tocca_gli_ancorati_di_rect_prezzi()
    {
        foreach (var kit in Kit().Where(DelVolantino))
        {
            var ridimensionamenti = Voce(kit, "BOX101")!["ridimensionamenti"]!;

            foreach (var etichetta in Ancorati.Concat(new[] { "rect_prezzi", "descrizione", "campo_offerta_KgL_sconto" }))
            {
                var regola = ridimensionamenti.First(r => Etichette(r).Contains(etichetta));
                Assert.Equal(JTokenType.Null, regola["ridimensionamento"]!["x"]!.Type);
                Assert.Equal(JTokenType.Null, regola["ridimensionamento"]!["y"]!.Type);
            }

            var margine = ridimensionamenti.First(r => Etichette(r).Contains("margine_base"));
            Assert.Equal(0, margine["ridimensionamento"]!["x"]!.Value<int>());
            Assert.Equal(0, margine["ridimensionamento"]!["y"]!.Value<int>());
        }
    }

    [Fact]
    public void Campi_DX_impila_dal_basso_con_rect_prezzi_come_ancora()
    {
        foreach (var kit in Kit().Where(DelVolantino))
        {
            var allineamenti = Voce(kit, "BOX101")!["allineamenti"]!;
            var campiDx = allineamenti.Single(a => a["nomeGruppo"]!.Value<string>() == "Campi_DX");

            // TASK-e7dad63c: i titolari stanno subito sopra rect_prezzi, poi la riga sotto il prezzo.
            Assert.Equal(new[] { "rect_prezzi", "LBL_Titolari", "campo_offerta_KgL_sconto", "descrizione" }, Etichette(campiDx));
            // 2 = ogni livello sopra il precedente: il livello 1 sta in basso.
            Assert.Equal(2, campiDx["letturaLivelli"]!.Value<int>());
            var livelli = campiDx["ordinamentoLivelli"]!.OrderBy(l => l["livello"]!.Value<int>()).Select(l => Assert.Single(l["elementi"]!).Value<string>()).ToList();
            Assert.Equal(new[] { "rect_prezzi", "LBL_Titolari", "campo_offerta_KgL_sconto", "descrizione" }, livelli);
            Assert.NotEqual(true, campiDx["bloccoUnico"]?.Value<bool?>());
            // TASK-33f53eb5: LBL_Titolari si sovrappone di 2,2 mm a rect_prezzi; gli altri livelli usano lo
            // spazio unico, cosi' senza titolari la riga sotto il prezzo sta su rect_prezzi senza sovrapporsi.
            var spazi = campiDx["ordinamentoLivelli"]!.OrderBy(l => l["livello"]!.Value<int>()).Select(l => l["spazioDalPrecedente"]?.Value<double?>()).ToList();
            Assert.Equal(new double?[] { null, -2.2, null, null }, spazi);

            // TASK-33f53eb5: solo in basso, alla distanza di rect_prezzi nella meccanica base (1,961 mm su
            // 70); in orizzontale i campi restano dove li mette il ridimensionamento.
            var ancora = Assert.Single(campiDx["staticAnchor"]!);
            Assert.Equal(JTokenType.Null, ancora["xAnchor"]!.Type);
            Assert.Equal(1, ancora["yAnchor"]!["allineaAlLato"]!.Value<int>());
            Assert.Equal(1, ancora["yAnchor"]!["allineaLato"]!.Value<int>());
            Assert.Equal("2.801%", ancora["yAnchor"]!["distance"]!.Value<string>());

            // TASK-33f53eb5: rect_prezzi da solo, a destra alla distanza della meccanica base (2,246 mm su
            // 66,75), PRIMA di Campi_DX: ogni allineamento riparte dalle posizioni del modello, e dopo
            // Campi_DX lo riportava alla sua altezza originale, sopra i campi che Campi_DX gli aveva messo
            // sopra. Prima, Campi_DX lo impila e lo porta in fondo spostandolo solo in verticale.
            var nomi = allineamenti.Select(a => a["nomeGruppo"]!.Value<string>()).ToList();
            Assert.Equal(nomi.IndexOf("Campi_DX") - 1, nomi.IndexOf("rect_prezzi"));
            Assert.True(nomi.IndexOf("rect_prezzi") >= 0);
            var rect = allineamenti.Single(a => a["nomeGruppo"]!.Value<string>() == "rect_prezzi");
            Assert.Equal(new[] { "rect_prezzi" }, Etichette(rect));
            var ancoraRect = Assert.Single(rect["staticAnchor"]!);
            Assert.Equal(JTokenType.Null, ancoraRect["yAnchor"]!.Type);
            Assert.Equal(1, ancoraRect["xAnchor"]!["allineaAlLato"]!.Value<int>());
            Assert.Equal(1, ancoraRect["xAnchor"]!["allineaLato"]!.Value<int>());
            Assert.Equal("3.365%", ancoraRect["xAnchor"]!["distance"]!.Value<string>());

            // descrizioneInBasso resta la regola intera di default (I20-1240 la vuole cosi' ovunque), ma
            // senza elementi: per il BOX101 non sposta niente.
            var inBasso = allineamenti.Single(a => a["nomeGruppo"]!.Value<string>() == "descrizioneInBasso");
            Assert.Empty(inBasso["gruppoEtichette"]!);
            Assert.Equal("descrizioneInBasso", inBasso["fase"]!.Value<string>());

            // Nessun allineamento del BOX101 sposta un ancorato.
            Assert.DoesNotContain(allineamenti.SelectMany(Etichette), e => Ancorati.Contains(e));
        }
    }

    [Fact]
    public void Le_voci_degli_altri_box_e_di_default_non_nominano_il_BOX101()
    {
        foreach (var kit in Kit())
        {
            foreach (var voce in kit["operazioniPerBox"]!.Where(o => !o["nomiBox"]!.Values<string>().Contains("BOX101")))
            {
                Assert.DoesNotContain("BOX101", voce.ToString());
            }
            // La voce di default del kit c'e' ancora, con il suo Campi_DX.
            var predefinita = kit["operazioniPerBox"]!.Single(o => !o["nomiBox"]!.Any());
            if (DelVolantino(kit))
            {
                Assert.Contains(predefinita["allineamenti"]!, a => a["nomeGruppo"]!.Value<string>() == "Campi_DX" && Etichette(a).Contains("prezzo_offerta_gruppo"));
            }
        }
    }

    [Fact]
    public void Lo_spazio_dal_livello_precedente_si_legge_e_non_si_perde_al_salvataggio()
    {
        // TASK-33f53eb5: proprieta' del modello di Istanta, cosi' il salvataggio della pagina non la toglie.
        var livello = Newtonsoft.Json.JsonConvert.DeserializeObject<Istanta.Models.OrdinamentoLivello>(
            "{\"livello\":2,\"elementi\":[\"LBL_Titolari\"],\"spacing\":0.0,\"spazioDalPrecedente\":-2.2}")!;
        Assert.Equal(-2.2, livello.spazioDalPrecedente);

        var riletto = Newtonsoft.Json.JsonConvert.DeserializeObject<Istanta.Models.OrdinamentoLivello>(Newtonsoft.Json.JsonConvert.SerializeObject(livello))!;
        Assert.Equal(-2.2, riletto.spazioDalPrecedente);

        var senza = Newtonsoft.Json.JsonConvert.DeserializeObject<Istanta.Models.OrdinamentoLivello>("{\"livello\":1,\"elementi\":[\"rect_prezzi\"]}")!;
        Assert.Null(senza.spazioDalPrecedente);
    }
}
