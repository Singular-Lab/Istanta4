using AgenziaLib;
using Istanta.Models;
using IstantaLib;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-483301c2: la configurazione di Famila per le meccaniche della "Guida volantino Etruria Retail".
/// Etichette ref, livelli del CssFramework, azioni del Plugin e librerie devono parlare delle stesse
/// meccaniche e degli stessi campi che AgenziaLib scrive e legge.
/// </summary>
public class FamilaConfigurazioneTests
{
    private static string Testo(string nome) =>
        File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Famila/" + nome)).TrimStart('﻿');

    private static JObject Json(string nome) => JObject.Parse(Testo(nome));

    /// L'ordine delle regole della guida (capitolo 3): la prima vera vince.
    private static readonly string[] OrdineGuida =
    {
        "BOX_JOLLY", "BOX_SPRINT", "BOX_SOTTOCOSTO", "BOX_ETRURIA_ESCLUSIVI", "BOX_ETRURIA_FRESCHISSIMI",
        "BOX_EVIDENZA_FRESCHISSIMI", "BOX_LINEA", "BOX_PUNTI", "BOX_WEEKEND", "BOX_SELEX", "BOX_SELEX_SAPER", "BOX_FID"
    };

    private static JArray Livello(int ordine) =>
        (JArray)Json("SourceFrameworkCss.json")["livelli"]!.Single(l => (int)l["ordine"]! == ordine)["definizioni"]!;

    [Fact]
    public void Il_primo_livello_assegna_le_meccaniche_nell_ordine_della_guida_dalle_etichette_ref()
    {
        var etichette = Json("SourceEtichetteRef.json")["source"]!.Select(e => e["Etichetta"]!.ToString()).ToHashSet();
        var definizioni = Livello(1).OrderBy(d => (int)d["ordine"]!).ToList();

        Assert.Equal(OrdineGuida, definizioni.Select(d => d["result"]!.ToString()).ToArray());
        foreach (var d in definizioni)
        {
            var regola = d["regole"]!.Single()["regole"]!.Single();
            Assert.Equal("allEtichette.allEtichette", regola["campo"]!.ToString());
            Assert.Equal("IN", regola["Operatore"]!.ToString());
            Assert.Contains(regola["Value"]!.ToString(), etichette);
        }
        Assert.Equal("BOX_STD", Json("SourceFrameworkCss.json")["defaultBox"]!.ToString());
    }

    [Fact]
    public void Ogni_meccanica_si_puo_forzare_e_il_secondo_livello_la_fa_vincere()
    {
        var forzate = Livello(2).ToDictionary(
            d => d["result"]!.ToString(),
            d => d["regole"]!.Single()["regole"]!.Single());
        Assert.Equal(FamilaRegole.Meccaniche.OrderBy(m => m), forzate.Keys.OrderBy(m => m));
        foreach (var (box, regola) in forzate)
        {
            Assert.Equal("recordInTracciato." + FamilaRegole.CampoMeccanicaForzata, regola["campo"]!.ToString());
            Assert.Equal("==", regola["Operatore"]!.ToString());
            Assert.Equal(box, regola["Value"]!.ToString());
        }

        var azioni = Json("SourceCustomPlugin.json")["cambiStrutturali"]!;
        foreach (var box in FamilaRegole.Meccaniche)
        {
            var azione = Assert.Single(azioni, a => a["Istruzioni"]!.Any(i =>
                i["Field"]!.ToString() == FamilaRegole.CampoMeccanicaForzata && i["Valore"]?.ToString() == box));
            Assert.StartsWith("Cambia meccanica in ", azione["Titolo"]!.ToString());
        }
        Assert.Single(azioni, a => a["Istruzioni"]!.Any(i =>
            i["Field"]!.ToString() == FamilaRegole.CampoMeccanicaForzata && i["Valore"]?.ToString() == ""));
    }

    [Fact]
    public void Le_azioni_scrivono_i_campi_che_l_esportazione_legge_e_sono_bloccate_e_confrontate()
    {
        var plugin = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(Testo("SourceCustomPlugin.json"))!;
        Assert.All(plugin.cambiStrutturali, a => Assert.True(a.Locked && a.Confronto, a.Titolo));

        var campi = plugin.cambiStrutturali.SelectMany(a => a.Istruzioni).Select(i => i.Field).ToHashSet();
        Assert.Equal(new[]
        {
            "N_Punti", "Referenza$InVolantino", FamilaRegole.CampoConsigliatoDa, FamilaRegole.CampoConsigliatoNegozio,
            FamilaRegole.CampoDataWeekend, FamilaRegole.CampoMeccanicaForzata, FamilaRegole.CampoPezziDisponibili,
            FamilaRegole.CampoPrezzoPunti, "prezzo_continuo", "prezzo_promo", "prezzo_promo_kgl",
            FamilaRegole.CampoPuntiScalare, FamilaRegole.CampoTestoDescrittivo, "txt_sconto"
        }.OrderBy(c => c, StringComparer.Ordinal), campi.OrderBy(c => c, StringComparer.Ordinal));

        // Le condizioni sul box nominano solo meccaniche di Famila.
        var boxNelleCondizioni = plugin.cambiStrutturali
            .SelectMany(a => a.Condizione ?? new List<BloccoRegole>())
            .SelectMany(b => b.Regole)
            .Where(r => !r.isBox && r.Campo == "codiceBox")
            .Select(r => r.Value?.ToString() ?? "");
        Assert.All(boxNelleCondizioni, b => Assert.Contains(b, FamilaRegole.Meccaniche));
    }

    [Fact]
    public void Le_librerie_sono_una_per_insegna()
    {
        var librerie = Json("SourceCustomPlugin.json")["regoleLibrerie"]!
            .ToDictionary(r => r["canale"]!.Single().ToString(), r => r["nomeLibreria"]!.Single().ToString());
        Assert.Equal("Libreria_Famila$", librerie["FAMS"]);
        Assert.Equal("Libreria_FamilaMarket$", librerie["FAMM"]);
    }

    [Fact]
    public void La_lista_sprint_ha_la_sua_label()
    {
        var codici = Json("SourceLabels.json")["source"]!.Select(l => l["Codice"]!.ToString()).ToList();
        Assert.Equal(new[] { "main", FamilaRegole.LabelSprint, "freschissimi" }, codici);
    }

    private static List<JToken> VociVolantino() => Json("SourceFrameworkCss.json")["dbRidimensionamentiAllineamenti"]!["modificheCssPerKit"]!
        .Single(k => k["kit"]!["kitTipoLavorazioniValide"]!.Select(v => (int)v).SequenceEqual(new[] { 1 }))["operazioniPerBox"]!
        .ToList();

    [Fact]
    public void Il_CssFramework_ha_la_pila_dei_prezzi_e_dei_loghi_e_si_legge_nel_modello()
    {
        Assert.NotNull(JObject.Parse(Testo("SourceFrameworkCss.json")).ToObject<DbFrameworkCss>());

        var voci = VociVolantino();
        JToken Voce(string box) => voci.Single(v => box == "" ? !v["nomiBox"]!.Any() : v["nomiBox"]!.Any(n => n.ToString() == box));
        int LatoPrezzi(string box) => (int)Voce(box)["allineamenti"]!.Single(a => a["nomeGruppo"]!.ToString() == "Pila_Prezzi")
            ["staticAnchor"]![0]!["xAnchor"]!["allineaAlLato"]!;

        // In basso a sinistra; a destra in Extra Risparmio; al centro nella famiglia Etruria.
        Assert.Equal(0, LatoPrezzi(""));
        Assert.Equal(1, LatoPrezzi("BOX_EXTRA_RISPARMIO"));
        Assert.Equal(2, LatoPrezzi("BOX_ETRURIA_FRESCHISSIMI"));

        // Ogni logo che l'esportazione puo' mettere ha la sua misura, in ogni voce.
        string[] descrizioni = { "PARM.REGGIANO 30M 24M DOP IGP ITA SELEX S/G VEGAN ZYMIL BIO SDE 0.0 S.SAPO" };
        var sigle = FamilaRegole.Loghi(descrizioni[0], "novita radio", "50", "BOX_STD")
            .Where(s => !s.StartsWith("Sfondo")).Append("Bollo_Convenienza").ToList();
        Assert.True(sigle.Count >= 17, string.Join(",", sigle));
        foreach (var voce in voci)
        {
            var misure = voce["postRidimensionamenti"]!.SelectMany(p => p["gruppoEtichette"]!).Select(g => g.ToString()).ToList();
            foreach (var sigla in sigle)
            {
                Assert.Contains("*" + sigla + "*", misure);
            }
        }
    }

    [Fact]
    public void Fix_foto_e_kit_PoP_restano_quelli_di_prima()
    {
        var db = Json("SourceFrameworkCss.json")["dbRidimensionamentiAllineamenti"]!;
        Assert.Equal(new[] { "sconto", "txt_sconto", "sconto_base", "sfondo" }, db["fixFoto"]!["elementiIgnorati"]!.Select(e => e.ToString()));
        Assert.Single(db["modificheCssPerKit"]!, k => k["kit"]!["kitTipoLavorazioniValide"]!.Select(v => (int)v).SequenceEqual(new[] { 2 }));
    }
}
