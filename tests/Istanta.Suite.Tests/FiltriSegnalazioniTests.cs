using IstantaLib;
using Newtonsoft.Json;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-1211: i filtri della schermata delle segnalazioni del Plugin, dichiarati nel SourceCustomPlugin
/// del cliente. Il modello deve leggerli e non perderli al salvataggio, altrimenti il server li scarta
/// in silenzio e il Plugin non mostra nessun filtro. Senza filtri, nessuno. Edro21: "Solo foto".
/// </summary>
public class FiltriSegnalazioniTests
{
    [Fact]
    public void Un_source_senza_filtri_si_legge_con_la_lista_vuota()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>("{\"nomeFotoPrimaria\":\"immagine\"}");

        Assert.NotNull(agenzia);
        Assert.Empty(agenzia!.filtriSegnalazioni);
        Assert.Empty(agenzia.segnalazioniEscluse);
    }

    /// I20-1264: le segnalazioni escluse dal cliente si leggono e non si perdono al salvataggio.
    [Fact]
    public void Le_segnalazioni_escluse_sopravvivono_al_salvataggio()
    {
        const string json = "{\"segnalazioniEscluse\":[{\"codice\":\"CSF-008\",\"testoContiene\":\"foto_extra$\"},{\"codice\":\"CSF-013\"}]}";

        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(json);
        var riletto = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(JsonConvert.SerializeObject(agenzia));

        Assert.Equal(new[] { "CSF-008", "CSF-013" }, riletto!.segnalazioniEscluse.Select(c => c.codice));
        Assert.Equal("foto_extra$", riletto.segnalazioniEscluse[0].testoContiene);
        Assert.Equal("", riletto.segnalazioniEscluse[1].testoContiene);
    }

    /// I20-1264: Coopfi non vuole nel bollino le CSF-008 e CSF-013 di loghi (foto_extra$) e bolli
    /// (simbolo$); Edro21 non esclude niente.
    [Fact]
    public void Coopfi_esclude_le_segnalazioni_di_loghi_e_bolli()
    {
        var coopfi = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Coopfi/SourceCustomPlugin.json")));
        var edro21 = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json")));

        Assert.Equal(
            new[] { "CSF-008|foto_extra$", "CSF-008|simbolo$", "CSF-013|foto_extra$", "CSF-013|simbolo$" },
            coopfi!.segnalazioniEscluse.Select(c => c.codice + "|" + c.testoContiene));
        Assert.Empty(edro21!.segnalazioniEscluse);
    }

    [Fact]
    public void I_filtri_si_leggono_e_sopravvivono_al_salvataggio()
    {
        const string json = "{\"filtriSegnalazioni\":[{\"nome\":\"Loghi\",\"condizioni\":[{\"codice\":\"CSF-013\",\"testoContiene\":\"foto_extra\"},{\"codice\":\"PSD-01\"}]}]}";

        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(json);
        var riletto = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(JsonConvert.SerializeObject(agenzia));

        var filtro = Assert.Single(riletto!.filtriSegnalazioni);
        Assert.Equal("Loghi", filtro.nome);
        Assert.Equal(2, filtro.condizioni.Count);
        Assert.Equal("CSF-013", filtro.condizioni[0].codice);
        Assert.Equal("foto_extra", filtro.condizioni[0].testoContiene);
        Assert.Equal("PSD-01", filtro.condizioni[1].codice);
        Assert.Equal("", filtro.condizioni[1].testoContiene);
    }

    [Fact]
    public void Edro21_ha_il_filtro_Solo_foto()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json")));

        var filtro = Assert.Single(agenzia!.filtriSegnalazioni, f => f.nome == "Solo foto");
        Assert.Equal(new[] { "PSD-01", "CSF-12", "CSF-27", "CSF-19", "CSF-013", "CSF-013", "CSF-008", "FNF-01" }, filtro.condizioni.Select(c => c.codice));
        // CSF-013 e CSF-008 solo quando nominano una foto. I20-1276: la CSF-013 anche quando nomina una
        // foto del prodotto (immagine$..., foto_secondaria$...): la descrizione che tocca la foto.
        Assert.Equal(new[] { "foto", "immagine" }, filtro.condizioni.Where(c => c.codice == "CSF-013").Select(c => c.testoContiene));
        Assert.Equal("foto", filtro.condizioni.Single(c => c.codice == "CSF-008").testoContiene);
        // I20-1263: la foto non trovata, sempre.
        Assert.Equal("", filtro.condizioni.Single(c => c.codice == "FNF-01").testoContiene);
    }

    /// I20-1248: il filtro delle note category, dopo Solo foto.
    [Fact]
    public void Edro21_ha_il_filtro_Note_category()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json")));

        // TASK-4ea3000e: e quello delle note per impaginato, dopo Note category.
        Assert.Equal(new[] { "Solo foto", "Note category", "Note per impaginato" }, agenzia!.filtriSegnalazioni.Select(f => f.nome));
        var condizione = Assert.Single(agenzia.filtriSegnalazioni[1].condizioni);
        Assert.Equal("NCT-01", condizione.codice);
        Assert.Equal("", condizione.testoContiene);

        var note = Assert.Single(agenzia.filtriSegnalazioni[2].condizioni);
        Assert.Equal("NIM-01", note.codice);
        Assert.Equal("", note.testoContiene);
    }
}
