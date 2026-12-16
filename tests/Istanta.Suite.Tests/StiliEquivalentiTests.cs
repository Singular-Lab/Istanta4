using System.IO;
using System.Linq;
using IstantaLib;
using Newtonsoft.Json;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-35df25ed: gli stili equivalenti del plugin di agenzia (stiliEquivalenti), con cui la scheda ref
/// del Plugin tratta gli stili della descrizione del BOX101 di Edro21 (27_DES_descr_nome...) come quelli
/// che nominano gli schemi (DES_descr_nome...). Qui il dato: si legge, non si perde al salvataggio della
/// configurazione, e per Edro21 copre ogni stile degli schemi delle descrizioni.
/// </summary>
public class StiliEquivalentiTests
{
    private static AgenziaCustomPlugin Edro21() =>
        JsonConvert.DeserializeObject<AgenziaCustomPlugin>(File.ReadAllText(
            DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json")))!;

    [Fact]
    public void Un_source_senza_il_campo_si_legge_con_la_lista_vuota()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>("{\"nomeLibreriaIndd\":\"libreria\"}");

        Assert.NotNull(agenzia);
        Assert.Empty(agenzia!.stiliEquivalenti);
    }

    [Fact]
    public void La_voce_si_legge_e_sopravvive_al_salvataggio()
    {
        const string json = "{\"stiliEquivalenti\":[{\"stile\":\"DES_descr_nome\",\"equivalenti\":[\"27_DES_descr_nome\"]}]}";

        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(json);
        var voce = Assert.Single(agenzia!.stiliEquivalenti);
        Assert.Equal("DES_descr_nome", voce.stile);
        Assert.Equal(new[] { "27_DES_descr_nome" }, voce.equivalenti);

        var riletto = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(JsonConvert.SerializeObject(agenzia));
        var voceRiletta = Assert.Single(riletto!.stiliEquivalenti);
        Assert.Equal("DES_descr_nome", voceRiletta.stile);
        Assert.Equal(new[] { "27_DES_descr_nome" }, voceRiletta.equivalenti);
    }

    [Fact]
    public void In_Edro21_ogni_stile_degli_schemi_ha_il_suo_27()
    {
        var agenzia = Edro21();
        var equivalenti = agenzia.stiliEquivalenti.ToDictionary(v => v.stile, v => v.equivalenti[0]);
        // TASK-36599cf9: la seconda colonna e' il canale Benessity, che per il reparto usa lo stesso stile.
        Assert.All(agenzia.stiliEquivalenti, v => Assert.Equal(v.stile.StartsWith("DES_") ? v.stile + "_BY" : "27_DIC_Rep", Assert.Single(v.equivalenti.Skip(1))));

        // Gli stili degli schemi, senza regola e senza cartella: "START$A.DES_descr_nome" -> DES_descr_nome.
        var stiliDegliSchemi = agenzia.schemiDescrizioni.SelectMany(s => s.schema)
            .Select(e => e.Substring(e.IndexOf('$') + 1))
            .Select(e => e.Contains('.') ? e.Split('.')[1] : e)
            .Distinct()
            .ToList();

        Assert.NotEmpty(stiliDegliSchemi);
        Assert.All(stiliDegliSchemi, s => Assert.True(equivalenti.ContainsKey(s), s));
        Assert.All(equivalenti.Values, e => Assert.StartsWith("27_", e));
        Assert.Equal("27_DES_descr_nome", equivalenti["DES_descr_nome"]);
        Assert.Equal("27_DES_descr_gr", equivalenti["DES_descr_gr"]);
        Assert.Equal("27_DIC_Rep", equivalenti["DICITURA_Rep"]);
    }

    [Fact]
    public void Nella_mappa_vecchia_di_Edro21_la_marca_ha_il_suo_stile()
    {
        // TASK-35df25ed: DES_desco_marca (PUNTI_KgL_mercato) era un errore di battitura: lo stile non esiste.
        var testo = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceMappaStili.json"));

        Assert.DoesNotContain("DES_desco_marca", testo);
        Assert.Contains("{\"meccanica\":\"PUNTI_KgL_mercato\",\"nome_campo\":\"descr_marca\",\"stile\":\"DES_descr_marca\"}", testo);
    }
}
