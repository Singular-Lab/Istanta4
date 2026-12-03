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

            // Stessa ancora del default: a destra e in basso.
            var ancora = Assert.Single(campiDx["staticAnchor"]!);
            Assert.Equal(1, ancora["xAnchor"]!["allineaAlLato"]!.Value<int>());
            Assert.Equal(1, ancora["yAnchor"]!["allineaAlLato"]!.Value<int>());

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
}
