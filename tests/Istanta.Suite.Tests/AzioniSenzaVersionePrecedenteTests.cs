using System.IO;
using System.Text.Json;
using IstantaLib;
using Newtonsoft.Json;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-1287: il plugin di agenzia dichiara se, dopo un'azione sul box dalla scheda ref o dalla selezione
/// multipla, il box di prima si cancella invece di andare da parte sul livello cloneVecchioImpaginato
/// (azioniSenzaVersionePrecedente). Assente vale false, come prima; Edro21, Coopfi e Famila lo accendono.
/// </summary>
public class AzioniSenzaVersionePrecedenteTests
{
    private static string Json(string cliente) =>
        File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/" + cliente + "/SourceCustomPlugin.json")).TrimStart('﻿');

    [Fact]
    public void Senza_la_chiave_le_azioni_tengono_la_versione_precedente()
    {
        Assert.False(new AgenziaCustomPlugin().azioniSenzaVersionePrecedente);
        Assert.False(JsonConvert.DeserializeObject<AgenziaCustomPlugin>("{}")!.azioniSenzaVersionePrecedente);
    }

    [Theory]
    [InlineData("Edro21")]
    [InlineData("Coopfi")]
    [InlineData("Famila")]
    public void I_plugin_di_agenzia_dichiarano_le_azioni_senza_versione_precedente(string cliente)
    {
        Assert.True(JsonConvert.DeserializeObject<AgenziaCustomPlugin>(Json(cliente))!.azioniSenzaVersionePrecedente);

        //La chiave c'e' davvero nel JSON, cosi' si vede nella pagina Agenzia Plugin.
        using var documento = JsonDocument.Parse(Json(cliente));
        Assert.True(documento.RootElement.GetProperty("azioniSenzaVersionePrecedente").GetBoolean());
    }

    [Fact]
    public void Al_Plugin_l_opzione_arriva_con_il_suo_nome()
    {
        //Come la serializza CustomPlugin/getCustomPlugin (System.Text.Json, nomi camelCase).
        var testo = System.Text.Json.JsonSerializer.Serialize(new AgenziaCustomPlugin { azioniSenzaVersionePrecedente = true },
            new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
        Assert.Contains("\"azioniSenzaVersionePrecedente\":true", testo);
    }
}
