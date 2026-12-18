using Istanta.Models;
using Newtonsoft.Json;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// Momento di esecuzione delle regole e scelta dello spazio delle foto.
/// Entrambe viaggiano nel SourceFrameworkCss del cliente: vanno lette dai file gia' in
/// esercizio, che non le hanno, senza cambiare il comportamento di quelli.
/// </summary>
public class RegoleMomentoESpazioFotoTests
{
    [Fact]
    public void Le_regole_gia_scritte_non_hanno_fase_e_valgono_come_prima()
    {
        // Forma dei file gia' in esercizio: nessuna regola dichiara un momento.
        const string json = "{\"nomiBox\":[\"BOX41\"],\"allineamenti\":[{\"nomeGruppo\":\"descr_All\"}],"
            + "\"ridimensionamenti\":[{\"nomeGruppo\":\"base\"}],"
            + "\"postRidimensionamenti\":[{\"nomeGruppo\":\"boxetto\"}]}";

        var box = JsonConvert.DeserializeObject<modificheCssBox>(json);

        Assert.Equal("", box!.allineamenti.Single().fase);
        Assert.Equal("", box.ridimensionamenti.Single().fase);
        Assert.Equal("", box.postRidimensionamenti.Single().fase);
    }

    [Fact]
    public void Una_regola_puo_chiedere_di_essere_eseguita_dopo_la_sistemazione_delle_foto()
    {
        const string json = "{\"nomiBox\":[\"BOX41\"],\"allineamenti\":[{\"nomeGruppo\":\"ombre_alle_foto\","
            + "\"fase\":\"dopoFixFoto\"}]}";

        var box = JsonConvert.DeserializeObject<modificheCssBox>(json);

        Assert.Equal("dopoFixFoto", box!.allineamenti.Single().fase);
    }

    [Fact]
    public void Un_box_senza_scelta_dello_spazio_foto_usa_il_criterio_di_sempre()
    {
        const string json = "{\"nomiBox\":[\"BOX1\"]}";

        var box = JsonConvert.DeserializeObject<modificheCssBox>(json);

        // Null significa area massima: nessun file esistente cambia comportamento.
        Assert.Null(box!.sceltaSpazioFoto);
    }

    [Fact]
    public void La_scelta_centrata_si_legge_con_la_sua_tolleranza()
    {
        const string json = "{\"nomiBox\":[\"BOX41\"],\"sceltaSpazioFoto\":{\"modo\":\"centrato\","
            + "\"tolleranzaArea\":0.7,\"asseCentratura\":\"x\"}}";

        var box = JsonConvert.DeserializeObject<modificheCssBox>(json);

        Assert.Equal("centrato", box!.sceltaSpazioFoto!.modo);
        Assert.Equal(0.7, box.sceltaSpazioFoto.tolleranzaArea);
        Assert.Equal("x", box.sceltaSpazioFoto.asseCentratura);
    }

    [Fact]
    public void Un_salvataggio_non_perde_ne_la_fase_ne_la_scelta_dello_spazio()
    {
        var originale = new modificheCssBox
        {
            nomiBox = new List<string> { "BOX41" },
            allineamenti = new List<Allineamento>
            {
                new() { nomeGruppo = "ombre_alle_foto", fase = "dopoFixFoto" }
            },
            sceltaSpazioFoto = new SceltaSpazioFotoObj
            {
                modo = "centrato",
                tolleranzaArea = 0.55,
                asseCentratura = "x"
            }
        };

        var riletto = JsonConvert.DeserializeObject<modificheCssBox>(JsonConvert.SerializeObject(originale));

        Assert.Equal("dopoFixFoto", riletto!.allineamenti.Single().fase);
        Assert.Equal(0.55, riletto.sceltaSpazioFoto!.tolleranzaArea);
        Assert.Equal("x", riletto.sceltaSpazioFoto.asseCentratura);
    }

    /// <summary>
    /// I20-1240: lo spareggio sul vuoto deve arrivare al Plugin. Senza la proprieta' nel modello
    /// spariva passando da Istanta, e il Plugin sceglieva fra le due disposizioni come prima.
    /// </summary>
    [Fact]
    public void Lo_spareggio_sul_vuoto_non_si_perde_passando_dal_modello()
    {
        const string json = "{\"nomiBox\":[],\"sceltaSpazioFoto\":{\"modo\":\"centrato\","
            + "\"tolleranzaArea\":0.7,\"asseCentratura\":\"xy\",\"spareggio\":\"vuotoMinore\"}}";

        var box = JsonConvert.DeserializeObject<modificheCssBox>(json);
        var riletto = JsonConvert.DeserializeObject<modificheCssBox>(JsonConvert.SerializeObject(box));

        Assert.Equal("vuotoMinore", riletto!.sceltaSpazioFoto!.spareggio);
        Assert.Null(JsonConvert.DeserializeObject<modificheCssBox>("{\"nomiBox\":[],\"sceltaSpazioFoto\":{\"modo\":\"centrato\"}}")!.sceltaSpazioFoto!.spareggio);
    }

    /// <summary>
    /// Nel BOX41 di Edro21 le foto stanno dentro le parentesi: se la regola non arrivasse
    /// al Plugin, una foto continuerebbe a finire di lato per guadagnare qualche millimetro.
    /// </summary>
    [Fact]
    public void Il_box41_di_Edro21_chiede_le_foto_il_piu_al_centro_possibile()
    {
        var percorso = TrovaSorgenteEdro21();
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(File.ReadAllText(percorso));

        var boxConRegola = root!.dbRidimensionamentiAllineamenti.modificheCssPerKit
            .SelectMany(m => m.operazioniPerBox)
            .Where(op => op.nomiBox.Contains("BOX41"))
            .ToList();

        Assert.NotEmpty(boxConRegola);

        foreach (var box in boxConRegola)
        {
            Assert.NotNull(box.sceltaSpazioFoto);
            Assert.Equal("centrato", box.sceltaSpazioFoto!.modo);
            Assert.Equal("x", box.sceltaSpazioFoto.asseCentratura);
            Assert.InRange(box.sceltaSpazioFoto.tolleranzaArea, 0.01, 1.0);
        }
    }

    /// <summary>
    /// I20-1025: nel Volantino di Edro21 anche gli altri box centrano le foto, accettando un po'
    /// di grandezza in meno: a ogni reimpaginazione la foto cambiava dimensione e posizione per
    /// pochi millimetri d'area. La regola sta una volta sola nella voce di default del kit
    /// (nomiBox vuoto), che il Plugin usa per i box senza una regola loro; il BOX41 tiene la sua,
    /// centrata solo in orizzontale. Il PoP non passa dal fix foto di Edro21 e resta com'era.
    /// </summary>
    [Fact]
    public void Gli_altri_box_del_volantino_di_Edro21_centrano_le_foto_dalla_voce_di_default()
    {
        var percorso = TrovaSorgenteEdro21();
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(File.ReadAllText(percorso));
        var kits = root!.dbRidimensionamentiAllineamenti.modificheCssPerKit;

        var volantino = kits.Where(m => m.kit.kitTipoLavorazioniValide.Contains(1) && !m.kit.canaliValidi.Contains("BY")).ToList();
        Assert.NotEmpty(volantino);

        foreach (var kit in volantino)
        {
            var predefinita = kit.operazioniPerBox.Single(op => op.nomiBox.Count == 0);
            Assert.NotNull(predefinita.sceltaSpazioFoto);
            Assert.Equal("centrato", predefinita.sceltaSpazioFoto!.modo);
            Assert.Equal("xy", predefinita.sceltaSpazioFoto.asseCentratura);
            Assert.Equal(0.7, predefinita.sceltaSpazioFoto.tolleranzaArea);

            //Gli altri box non hanno una regola loro: prendono quella di default.
            var altriBox = kit.operazioniPerBox.Where(op => op.nomiBox.Count > 0 && !op.nomiBox.Contains("BOX41"));
            Assert.All(altriBox, box => Assert.Null(box.sceltaSpazioFoto));
        }

        var pop = kits.Where(m => !m.kit.kitTipoLavorazioniValide.Contains(1)).SelectMany(m => m.operazioniPerBox);
        Assert.All(pop, box => Assert.Null(box.sceltaSpazioFoto));
    }

    /// <summary>
    /// I20-1180: i testi da tenere lontani da un elemento. I file gia' in esercizio non li hanno.
    /// </summary>
    [Fact]
    public void Un_box_senza_testi_da_tenere_lontani_non_ne_ha()
    {
        var box = JsonConvert.DeserializeObject<modificheCssBox>("{\"nomiBox\":[\"BOX1\"]}");

        Assert.Empty(box!.evitaElementiTesto);
    }

    [Fact]
    public void I_testi_da_tenere_lontani_si_leggono_e_un_salvataggio_non_li_perde()
    {
        const string json = "{\"nomiBox\":[],\"evitaElementiTesto\":[{\"testi\":[\"descrizione\"],"
            + "\"elementi\":[\"quantitativi\"],\"margine\":1}]}";

        var box = JsonConvert.DeserializeObject<modificheCssBox>(json);
        var riletto = JsonConvert.DeserializeObject<modificheCssBox>(JsonConvert.SerializeObject(box));

        foreach (var letto in new[] { box!, riletto! })
        {
            var regola = letto.evitaElementiTesto.Single();
            Assert.Equal(new[] { "descrizione" }, regola.testi);
            Assert.Equal(new[] { "quantitativi" }, regola.elementi);
            Assert.Equal(1.0, regola.margine);
        }
    }

    /// <summary>
    /// I20-1180: nel Volantino di Edro21 la descrizione si stacca dal tag quantitativi in tutti e due
    /// i kit, dalla voce di default: se la regola si perdesse passando da Istanta, il tag tornerebbe
    /// a coprire la descrizione del BOX4.
    /// </summary>
    [Fact]
    public void Nel_volantino_di_Edro21_la_descrizione_si_stacca_dal_tag_quantitativi()
    {
        var percorso = TrovaSorgenteEdro21();
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(File.ReadAllText(percorso));

        var volantino = root!.dbRidimensionamentiAllineamenti.modificheCssPerKit
            .Where(m => m.kit.kitTipoLavorazioniValide.Contains(1) && !m.kit.canaliValidi.Contains("BY"))
            .ToList();

        Assert.Equal(2, volantino.Count);
        foreach (var kit in volantino)
        {
            var predefinita = kit.operazioniPerBox.Single(op => op.nomiBox.Count == 0);
            var regola = predefinita.evitaElementiTesto.Single();
            Assert.Equal(new[] { "descrizione" }, regola.testi);
            Assert.Equal(new[] { "quantitativi" }, regola.elementi);
            Assert.Equal(1.0, regola.margine);
        }
    }

    /// <summary>
    /// I20-1204: gli elementi da posizionare a mano. I file gia' in esercizio non li hanno.
    /// </summary>
    [Fact]
    public void Un_box_senza_elementi_da_posizionare_non_ne_ha()
    {
        var box = JsonConvert.DeserializeObject<modificheCssBox>("{\"nomiBox\":[\"BOX1\"]}");

        Assert.Empty(box!.elementiDaPosizionare);
    }

    [Fact]
    public void Gli_elementi_da_posizionare_si_leggono_e_un_salvataggio_non_li_perde()
    {
        const string json = "{\"nomiBox\":[],\"elementiDaPosizionare\":[\"*logo_attributo_it*\"]}";

        var box = JsonConvert.DeserializeObject<modificheCssBox>(json);
        var riletto = JsonConvert.DeserializeObject<modificheCssBox>(JsonConvert.SerializeObject(box));

        foreach (var letto in new[] { box!, riletto! })
        {
            Assert.Equal(new[] { "*logo_attributo_it*" }, letto.elementiDaPosizionare);
        }
    }

    /// <summary>
    /// I20-1204: nel Volantino di Edro21 il logo attributo italiano e' da posizionare a mano in tutti
    /// e due i kit, dalla voce di default; il PoP non lo dichiara. Se la voce si perdesse passando da
    /// Istanta, il logo tornerebbe a uscire al 100% senza segnalazione.
    /// </summary>
    [Fact]
    public void Nel_volantino_di_Edro21_il_logo_attributo_italiano_e_da_posizionare_a_mano()
    {
        var percorso = TrovaSorgenteEdro21();
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(File.ReadAllText(percorso));
        var kit = root!.dbRidimensionamentiAllineamenti.modificheCssPerKit;

        var volantino = kit.Where(m => m.kit.kitTipoLavorazioniValide.Contains(1) && !m.kit.canaliValidi.Contains("BY")).ToList();
        Assert.Equal(2, volantino.Count);
        foreach (var k in volantino)
        {
            var predefinita = k.operazioniPerBox.Single(op => op.nomiBox.Count == 0);
            //IST-609: con il logo attributo italiano anche il logo surgelati.
            Assert.Equal(new[] { "*logo_attributo_it*", "*Logo_Surgelati*" }, predefinita.elementiDaPosizionare);
        }

        var pop = kit.Where(m => m.kit.kitTipoLavorazioniValide.Contains(2)).SelectMany(m => m.operazioniPerBox);
        Assert.All(pop, box => Assert.Empty(box.elementiDaPosizionare));
    }

    /// <summary>
    /// TASK-665b78e3: i caratteri a larghezza fissa. I file gia' in esercizio non li hanno.
    /// </summary>
    [Fact]
    public void Un_box_senza_spaziature_del_testo_non_ne_ha()
    {
        var box = JsonConvert.DeserializeObject<modificheCssBox>("{\"nomiBox\":[\"BOX1\"]}");

        Assert.Empty(box!.spaziatureTesto);
    }

    [Fact]
    public void Le_spaziature_del_testo_si_leggono_e_un_salvataggio_non_le_perde()
    {
        const string json = "{\"nomiBox\":[\"BOX101\"],\"spaziatureTesto\":[{\"campi\":[\"prezzo_offerta\"],"
            + "\"caratteri\":\",(\\\\d+)\",\"comeCarattere\":\"9\"}]}";

        var box = JsonConvert.DeserializeObject<modificheCssBox>(json);
        var riletto = JsonConvert.DeserializeObject<modificheCssBox>(JsonConvert.SerializeObject(box));

        foreach (var letto in new[] { box!, riletto! })
        {
            var regola = letto.spaziatureTesto.Single();
            Assert.Equal(new[] { "prezzo_offerta" }, regola.campi);
            Assert.Equal(",(\\d+)", regola.caratteri);
            Assert.Equal("9", regola.comeCarattere);
        }
    }

    /// <summary>
    /// TASK-665b78e3: nel volantino di Edro21 i centesimi del prezzo del BOX101 occupano lo spazio
    /// del 9 in tutti e due i kit: se la regola si perdesse passando da Istanta, la virgola tornerebbe
    /// a scivolare sopra sy_etto e i banner. Gli altri box non la hanno.
    /// </summary>
    [Fact]
    public void Nel_volantino_di_Edro21_i_centesimi_del_BOX101_hanno_la_larghezza_del_9()
    {
        var percorso = TrovaSorgenteEdro21();
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(File.ReadAllText(percorso));
        var kit = root!.dbRidimensionamentiAllineamenti.modificheCssPerKit;

        var volantino = kit.Where(m => m.kit.kitTipoLavorazioniValide.Contains(1) && !m.kit.canaliValidi.Contains("BY")).ToList();
        Assert.Equal(2, volantino.Count);
        // TASK-fd0583fd: anche i box speciali del format nuovo, con lo stesso rect_prezzi del BOX101.
        var formatNuovo = new[] { "BOX101", "BOX104", "BOX107", "BOX115", "BOX114", "BOX130" };
        foreach (var k in volantino)
        {
            foreach (var box in formatNuovo)
            {
                var voce = k.operazioniPerBox.Single(op => op.nomiBox.Contains(box));
                var regola = voce.spaziatureTesto.Single();
                Assert.Equal(new[] { "prezzo_offerta" }, regola.campi);
                Assert.Equal(",(\\d+)", regola.caratteri);
                Assert.Equal("9", regola.comeCarattere);
            }
        }

        var altri = kit.SelectMany(m => m.operazioniPerBox).Where(op => !op.nomiBox.Any(formatNuovo.Contains));
        Assert.All(altri, box => Assert.Empty(box.spaziatureTesto));
    }

    private static string TrovaSorgenteEdro21()
    {
        const string relativo = "Istanta/wwwroot/external_source/Edro21/SourceFrameworkCss.json";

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
