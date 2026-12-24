using IstantaLib;
using Newtonsoft.Json;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-1200: le segnalazioni di impaginazione decise dal cliente. Il meccanismo e' del Plugin
/// (pluginMiddleware), le regole stanno nel SourceCustomPlugin del cliente: il modello deve leggerle e
/// non perderle al salvataggio, altrimenti il server le scarta in silenzio. Senza regole, nessuna
/// segnalazione. Edro21 segnala le foto il cui nome non contiene ".psd".
/// </summary>
public class SegnalazioniPersonalizzateTests
{
    [Fact]
    public void Un_source_senza_segnalazioni_si_legge_con_la_lista_vuota()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>("{\"nomeFotoPrimaria\":\"immagine\"}");

        Assert.NotNull(agenzia);
        Assert.Empty(agenzia!.segnalazioniPersonalizzate);
    }

    [Fact]
    public void Le_segnalazioni_si_leggono_e_sopravvivono_al_salvataggio()
    {
        const string json = "{\"segnalazioniPersonalizzate\":[{\"campo\":\"nomeFoto\",\"deveContenere\":\".tif\",\"gravita\":\"error\",\"codice\":\"TIF-01\",\"testo\":\"{valore} non e' un tif\"}]}";

        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(json);
        var riletto = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(JsonConvert.SerializeObject(agenzia));

        var regola = Assert.Single(riletto!.segnalazioniPersonalizzate);
        Assert.Equal("nomeFoto", regola.campo);
        Assert.Equal(".tif", regola.deveContenere);
        Assert.Equal("error", regola.gravita);
        Assert.Equal("TIF-01", regola.codice);
        Assert.Equal("{valore} non e' un tif", regola.testo);
    }

    [Fact]
    public void Una_segnalazione_senza_gravita_e_un_warning()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>("{\"segnalazioniPersonalizzate\":[{\"campo\":\"nomeFoto\",\"deveContenere\":\".psd\",\"testo\":\"x\"}]}");

        var regola = Assert.Single(agenzia!.segnalazioniPersonalizzate);
        Assert.Equal("warning", regola.gravita);
        Assert.Equal("", regola.codice);
    }

    [Fact]
    public void Edro21_segnala_le_foto_che_non_sono_psd()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(File.ReadAllText(TrovaSorgenteEdro21()));

        var regola = Assert.Single(agenzia!.segnalazioniPersonalizzate, r => r.campo == "nomeFoto");
        Assert.Equal(".psd", regola.deveContenere);
        Assert.Equal("warning", regola.gravita);
        Assert.Equal("PSD-01", regola.codice);
        Assert.Contains("{valore}", regola.testo);
        Assert.Equal("", regola.quando);
    }

    /// I20-1248: Edro21 segnala la note category compilata del primario, con il suo valore, come avviso.
    [Fact]
    public void Edro21_segnala_la_note_category_compilata()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(File.ReadAllText(TrovaSorgenteEdro21()));

        var regola = Assert.Single(agenzia!.segnalazioniPersonalizzate, r => r.campo == "note_category");
        Assert.Equal("compilato", regola.quando);
        Assert.Equal("warning", regola.gravita);
        Assert.Equal("NCT-01", regola.codice);
        Assert.Equal("Ci sono note category: {valore}", regola.testo);
        //PSD-01, NCT-01, ESM-01 (TASK-026b7179) e NIM-01 (TASK-4ea3000e).
        Assert.Equal(4, agenzia.segnalazioniPersonalizzate.Count);
    }

    /// TASK-026b7179: Edro21 segnala, come avviso, l'esempio che la nota chiede ma che nel revisore non
    /// e' scritto: AgenziaLib scrive la nota in esempio_senza_testo del primario e la regola la riporta.
    [Fact]
    public void Edro21_segnala_l_esempio_richiesto_senza_testo()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(File.ReadAllText(TrovaSorgenteEdro21()));

        var regola = Assert.Single(agenzia!.segnalazioniPersonalizzate, r => r.campo == AgenziaLib.EsempioEdro21.ChiaveSenzaTesto);
        Assert.Equal("compilato", regola.quando);
        Assert.Equal("warning", regola.gravita);
        Assert.Equal("ESM-01", regola.codice);
        Assert.Equal("Esempio richiesto (nota: {valore}), ma nel revisore il testo dell'esempio è vuoto", regola.testo);
    }

    /// TASK-4ea3000e: Edro21 segnala, come avviso, le note per impaginato compilate nel revisore
    /// (noteImpaginato nel dato del tracciato del primario), con il loro valore.
    [Fact]
    public void Edro21_segnala_le_note_per_impaginato_compilate()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(File.ReadAllText(TrovaSorgenteEdro21()));

        var regola = Assert.Single(agenzia!.segnalazioniPersonalizzate, r => r.campo == "noteImpaginato");
        Assert.Equal("compilato", regola.quando);
        Assert.Equal("warning", regola.gravita);
        Assert.Equal("NIM-01", regola.codice);
        Assert.Equal("Ci sono note per impaginato: {valore}", regola.testo);
    }

    [Fact]
    public void Quando_si_legge_e_sopravvive_al_salvataggio_e_senza_vale_come_prima()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>("{\"segnalazioniPersonalizzate\":[{\"campo\":\"note_category\",\"quando\":\"compilato\",\"testo\":\"x\"},{\"campo\":\"nomeFoto\",\"deveContenere\":\".psd\",\"testo\":\"y\"}]}");
        var riletto = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(JsonConvert.SerializeObject(agenzia));

        Assert.Equal(new[] { "compilato", "" }, riletto!.segnalazioniPersonalizzate.Select(r => r.quando));
    }

    private static string TrovaSorgenteEdro21()
    {
        const string relativo = "Istanta/wwwroot/external_source/Edro21/SourceCustomPlugin.json";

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

        throw new FileNotFoundException("SourceCustomPlugin.json di Edro21 non trovato risalendo da " + AppContext.BaseDirectory);
    }
}
