using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-141f1746, secondo ciclo: il BOX101 di Edro21 ha una voce sua nei due kit del volantino del
/// CssFramework. Senza, prendeva le regole di default del kit, pensate per i box vecchi: Campi_DX e
/// lo spostamento lineare muovevano gli oggetti ancorati dentro rect_prezzi e il box usciva
/// scomposto. Ora nessuna regola tocca gli ancorati, e Campi_DX impila dal basso verso l'alto con
/// rect_prezzi al primo livello, come ancora in basso; descrizioneInBasso (I20-1308) porta la
/// descrizione a sinistra di rect_prezzi, solo nella sua fase. Le voci degli altri box e quelle di
/// default restano come prima.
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

    private static bool DelVolantino(JToken kit) => kit["kit"]!["kitTipoLavorazioniValide"]!.Values<int>().SequenceEqual(new[] { 1 }) && !DelBenessity(kit);

    /// TASK-36599cf9: il kit del canale Benessity (BY) ha un box solo, il BOX1_BY: lo prova BenessityEdro21Tests.
    private static bool DelBenessity(JToken kit) => kit["kit"]!["canaliValidi"]!.Values<string>().Contains("BY");

    private static JToken? Voce(JToken kit, string box) =>
        kit["operazioniPerBox"]!.FirstOrDefault(o => o["nomiBox"]!.Values<string>().Contains(box));

    private static List<string> Etichette(JToken t) => t["gruppoEtichette"]!.Values<string>().ToList()!;

    /// TASK-c228b38b: le ancore statiche di Campi_DX nei box del format nuovo. Prima quella di sempre, solo
    /// in basso e senza elenco: un Plugin che non conosce l'elenco si ferma li' e fa quello che faceva.
    /// Poi l'ancora X a distanza 0 dal lato destro, per singolo livello, con tutti gli elementi della
    /// regola tranne rect_prezzi, che resta dove lo mette la sua regola, e LBL_Titolari, che ha una terza
    /// ancora a 4 mm (5,993%) dal lato destro. Restituisce la prima.
    private static JToken AncoraInBassoEdElementiADestra(JToken campiDx, string distanzaTitolari = "5.993%")
    {
        var ancore = campiDx["staticAnchor"]!.ToList();
        // TASK-a3a77904: LBL_Titolari ha un'ancora sua, a 4 mm dal lato destro sulla meccanica base (5,993%),
        // DOPO quella degli altri campi di destra: l'evita traccia misura a parte solo la prima ancora con
        // elenco, e cosi' descrizione e riga al kg non finiscono nel blocco di rect_prezzi.
        var titolari = Etichette(campiDx).Contains("LBL_Titolari");
        Assert.Equal(titolari ? 3 : 2, ancore.Count);
        Assert.Null(ancore[0]["elementi"]);
        Assert.Equal(JTokenType.Null, ancore[0]["xAnchor"]!.Type);
        Assert.Equal(1, ancore[0]["yAnchor"]!["allineaAlLato"]!.Value<int>());

        Assert.Equal(Etichette(campiDx).Where(e => e != "rect_prezzi" && e != "LBL_Titolari"), ancore[1]["elementi"]!.Values<string>());
        Assert.Equal(JTokenType.Null, ancore[1]["yAnchor"]!.Type);
        Assert.Equal("0", ancore[1]["xAnchor"]!["distance"]!.Value<string>());
        Assert.True(ancore[1]["xAnchor"]!["applyToSingleLevels"]!.Value<bool>());
        Assert.Equal(1, ancore[1]["xAnchor"]!["allineaAlLato"]!.Value<int>());
        Assert.Equal(1, ancore[1]["xAnchor"]!["allineaLato"]!.Value<int>());
        if (titolari)
        {
            Assert.Equal(new[] { "LBL_Titolari" }, ancore[2]["elementi"]!.Values<string>());
            Assert.Equal(JTokenType.Null, ancore[2]["yAnchor"]!.Type);
            Assert.Equal(distanzaTitolari, ancore[2]["xAnchor"]!["distance"]!.Value<string>());
            Assert.True(ancore[2]["xAnchor"]!["applyToSingleLevels"]!.Value<bool>());
            Assert.Equal(1, ancore[2]["xAnchor"]!["allineaAlLato"]!.Value<int>());
            Assert.Equal(1, ancore[2]["xAnchor"]!["allineaLato"]!.Value<int>());
        }
        return ancore[0];
    }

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

            // TASK-33f53eb5: in basso, alla distanza di rect_prezzi nella meccanica base (1,961 mm su 70).
            // TASK-c228b38b: poi i campi tranne rect_prezzi col bordo destro sul lato destro del box.
            var ancora = AncoraInBassoEdElementiADestra(campiDx);
            Assert.Equal(1, ancora["yAnchor"]!["allineaAlLato"]!.Value<int>());
            Assert.Equal(1, ancora["yAnchor"]!["allineaLato"]!.Value<int>());
            Assert.Equal("2.801%", ancora["yAnchor"]!["distance"]!.Value<string>());

            // TASK-33f53eb5: rect_prezzi da solo, a destra, PRIMA di Campi_DX (TASK-fd0583fd, lotto 2: a 2 mm
            // su 66,75 come i box nuovi, prima era 2,246 mm): ogni allineamento riparte dalle posizioni del modello, e dopo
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
            Assert.Equal("2.996%", ancoraRect["xAnchor"]!["distance"]!.Value<string>());

            // I20-1308: descrizioneInBasso porta la descrizione in basso, 1 mm a sinistra di rect_prezzi. Gira
            // solo nella sua fase, che la sequenza del fix foto dei box nuovi prova sempre (TASK-15145953),
            // insieme alla riga al kg, in blocco.
            var inBasso = allineamenti.Single(a => a["nomeGruppo"]!.Value<string>() == "descrizioneInBasso");
            Assert.Equal(new[] { "campo_offerta_KgL_sconto", "descrizione" }, Etichette(inBasso));
            Assert.Equal("descrizioneInBasso", inBasso["fase"]!.Value<string>());
            var aSinistra = inBasso["followAnchor"]![0]!;
            Assert.Equal(new[] { "rect_prezzi" }, aSinistra["nomiGruppiSeguiti"]!.Values<string>());
            Assert.Equal(-1.0, aSinistra["xAnchor"]!["distance"]!.Value<double>());
            Assert.Equal(0, aSinistra["xAnchor"]!["allineaAlLato"]!.Value<int>());
            Assert.Equal(1, aSinistra["xAnchor"]!["allineaLato"]!.Value<int>());

            // Nessun allineamento del BOX101 sposta un ancorato.
            Assert.DoesNotContain(allineamenti.SelectMany(Etichette), e => Ancorati.Contains(e));
        }
    }

    /// TASK-fd0583fd, lotto 2: i box sottocosto, BIS e 2xTP del format nuovo, misurati sui modelli della
    /// pagina mastro A-Meccaniche (66,75 x 70 mm): livelli di Campi_DX dal basso, con lo spazio dal
    /// precedente dove gli elementi si sovrappongono o si staccano, e ancora in basso.
    public static IEnumerable<object?[]> BoxNuovi() => new[]
    {
        new object?[] { "BOX104", new[] { "LBL_quantitativi", "rect_prezzi", "sottocosto", "campo_offerta_KgL_sconto", "descrizione" }, new double?[] { null, 1.3, -2.55, null, null }, "4.286%", "2.996%", null },
        new object?[] { "BOX107", new[] { "rect_prezzi", "BIS", "LBL_Titolari", "campo_offerta_KgL_sconto", "descrizione" }, new double?[] { null, -2.8, null, null, null }, "2.801%", "2.996%", null },
        new object?[] { "BOX115", new[] { "rect_prezzi", "LBL_Titolari", "descrizione" }, new double?[] { null, -2.24, null }, "2.801%", "2.996%", null },
        // Lotto 3: i box a punti (53,4 x 57,1 e 53,1 x 61,9), rect_prezzi a 1,11 mm da destra come nei
        // modelli, e le righe dei punti in basso a sinistra.
        new object?[] { "BOX114", new[] { "rect_prezzi", "LBL_Titolari", "campo_offerta_KgL_sconto", "descrizione" }, new double?[] { null, -2.61, null, null }, "0.981%", "2.079%", "0%" },
        new object?[] { "BOX130", new[] { "rect_prezzi", "campo_offerta_KgL_sconto", "descrizione" }, new double?[] { null, 1.28, null }, "1.615%", "2.090%", "1.615%" },
    };

    [Theory]
    [MemberData(nameof(BoxNuovi))]
    public void I_box_nuovi_hanno_la_loro_voce_come_il_BOX101(string box, string[] livelliAttesi, double?[] spaziAttesi, string dalFondo, string dalLatoDestro, string? puntiDalFondo)
    {
        var kit = Kit();
        Assert.All(kit.Where(k => !DelVolantino(k)), k => Assert.Null(Voce(k, box)));

        foreach (var k in kit.Where(DelVolantino))
        {
            var voce = Voce(k, box);
            Assert.NotNull(voce);
            Assert.Equal(new[] { box }, voce!["nomiBox"]!.Values<string>());

            // Nessun ridimensionamento sposta gli elementi del box, compresi quelli propri dei box nuovi.
            var ridimensionamenti = voce["ridimensionamenti"]!;
            foreach (var etichetta in Ancorati.Concat(new[] { "rect_prezzi", "descrizione", "campo_offerta_KgL_sconto", "sottocosto", "LBL_quantitativi", "BIS" }))
            {
                var regola = ridimensionamenti.First(r => Etichette(r).Contains(etichetta));
                Assert.Equal(JTokenType.Null, regola["ridimensionamento"]!["x"]!.Type);
                Assert.Equal(JTokenType.Null, regola["ridimensionamento"]!["y"]!.Type);
            }

            var allineamenti = voce["allineamenti"]!;
            var nomi = allineamenti.Select(a => a["nomeGruppo"]!.Value<string>()).ToList();
            // I20-1308: dopo descrizioneInBasso i gruppi dei loghi del format del marchio (ADQ/BDP/SDB).
            // TASK-108182e8: con il logo Bassi e Fissi dopo la margherita, e le varianti dei loghi di sinistra
            // sotto il logo B&F dopo quelle del marchio.
            var loghi = new[] { "Margherita_marchio", "Logo_BassieFissi", "Loghi_SX", "Loghi_SX", "Loghi_SX_FIX_IGP_DOP", "Loghi_SX_FIX_IGP_DOP", "Loghi_DX" };
            // TASK-12cf863c: nel BOX114 descrizionePunti (descrizione in alto a sinistra nelle mini collection a soli
            // punti) dopo Campi_DX, e niente descrizioneInBasso, inerte nel Fix Foto semplice del box.
            Assert.Equal((puntiDalFondo == null
                ? new[] { "rect_prezzi", "Campi_DX", "descrizioneInBasso" }
                : box == "BOX114"
                    ? new[] { "rect_prezzi", "Campi_DX", "descrizionePunti", "Righe_Punti" }
                    : new[] { "rect_prezzi", "Campi_DX", "Righe_Punti", "descrizioneInBasso" }).Concat(loghi), nomi);

            // rect_prezzi a 2 mm dal lato destro, come nel BOX101.
            var ancoraRect = Assert.Single(allineamenti[0]!["staticAnchor"]!);
            Assert.Equal(dalLatoDestro, ancoraRect["xAnchor"]!["distance"]!.Value<string>());
            Assert.Equal(JTokenType.Null, ancoraRect["yAnchor"]!.Type);

            var campiDx = allineamenti[1]!;
            Assert.Equal(livelliAttesi, Etichette(campiDx));
            Assert.Equal(2, campiDx["letturaLivelli"]!.Value<int>());
            var livelli = campiDx["ordinamentoLivelli"]!.OrderBy(l => l["livello"]!.Value<int>()).ToList();
            Assert.Equal(livelliAttesi, livelli.Select(l => Assert.Single(l["elementi"]!).Value<string>()));
            Assert.Equal(spaziAttesi, livelli.Select(l => l["spazioDalPrecedente"]?.Value<double?>()));
            // TASK-a1c54e12: nel BOX114 LBL_Titolari a 2 mm sulla sua meccanica base (53,4 mm), negli altri 4 mm su 66,75.
            var ancora = AncoraInBassoEdElementiADestra(campiDx, box == "BOX114" ? "3.745%" : "5.993%");
            Assert.Equal(dalFondo, ancora["yAnchor"]!["distance"]!.Value<string>());

            // TASK-15145953: nei box a punti la regola resta ma non gira (fix foto semplice); negli altri la
            // descrizione si sposta con la riga al kg.
            if (box != "BOX114")
            {
                Assert.Equal(puntiDalFondo == null ? new[] { "campo_offerta_KgL_sconto", "descrizione" } : new[] { "descrizione" },
                    Etichette(allineamenti.Single(a => a["nomeGruppo"]!.Value<string>() == "descrizioneInBasso")));
            }

            // TASK-fd0583fd, lotto 3: le righe dei punti dal basso, la seconda sotto la prima, ancorate al
            // fondo e lasciate in orizzontale dove sono nel modello: con una riga sola la prima scende.
            if (puntiDalFondo != null)
            {
                var punti = allineamenti.Single(a => a["nomeGruppo"]!.Value<string>() == "Righe_Punti");
                Assert.Equal(2, punti["letturaLivelli"]!.Value<int>());
                Assert.Equal(new[] { "Range_Punti_2", "Range_Punti_1" },
                    punti["ordinamentoLivelli"]!.OrderBy(l => l["livello"]!.Value<int>()).Select(l => Assert.Single(l["elementi"]!).Value<string>()));
                Assert.All(punti["ordinamentoLivelli"]!, l => Assert.Null(l["spazioDalPrecedente"]?.Value<double?>()));
                var ancoraPunti = Assert.Single(punti["staticAnchor"]!);
                Assert.Equal(JTokenType.Null, ancoraPunti["xAnchor"]!.Type);
                Assert.Equal(puntiDalFondo, ancoraPunti["yAnchor"]!["distance"]!.Value<string>());
                foreach (var etichetta in new[] { "Range_Punti_1", "Range_Punti_2", "range1", "punti1", "tipo_punti1", "range2", "punti2", "tipo_punti2" })
                {
                    var regola = ridimensionamenti.First(r => Etichette(r).Contains(etichetta));
                    Assert.Equal(JTokenType.Null, regola["ridimensionamento"]!["x"]!.Type);
                }
            }
            // Nessun allineamento sposta un ancorato di rect_prezzi (nel BOX115 anche l'asterisco).
            Assert.DoesNotContain(allineamenti.SelectMany(Etichette), e => Ancorati.Contains(e) || e == "asterisco");
        }
    }

    [Fact]
    public void Le_voci_degli_altri_box_e_di_default_non_nominano_il_BOX101()
    {
        foreach (var kit in Kit().Where(k => !DelBenessity(k)))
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
