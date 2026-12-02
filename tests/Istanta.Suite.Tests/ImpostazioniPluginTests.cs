using Istanta.Models;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-1293: la chiave settings del SourceCustomPlugin, che il Plugin mostra nella schermata Impostazioni.
///
/// E' JSON libero: l'agenzia vi aggiunge sezioni e voci nuove senza che Istanta le conosca. Qui si fissa
/// che Istanta la legge, la consegna al Plugin e la risalva identica, anche con tipi e campi inventati, e
/// che la sua assenza resta assenza.
/// </summary>
public class ImpostazioniPluginTests : IDisposable
{
    private readonly string cartella;

    private const string SETTINGS = "{\"sezioni\":[" +
        "{\"id\":\"sincronizzazioni\",\"titolo\":\"Sincronizzazioni\",\"voci\":[" +
            "{\"id\":\"filtri\",\"tipo\":\"sincronizzazione\",\"etichetta\":\"Filtri del menabò\",\"valore\":false,\"modificabile\":true}]}," +
        "{\"id\":\"futura\",\"titolo\":\"Sezione futura\",\"ordine\":3,\"voci\":[" +
            "{\"id\":\"colore\",\"tipo\":\"scelta\",\"opzioni\":[\"rosso\",\"blu\"],\"valore\":\"blu\",\"soglia\":1.5,\"extra\":{\"a\":[1,2]}}]}" +
        "]}";

    public ImpostazioniPluginTests()
    {
        this.cartella = Path.Combine(Path.GetTempPath(), "istanta-impostazioni-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(this.cartella);
    }

    public void Dispose()
    {
        try { Directory.Delete(this.cartella, true); } catch { /* la pulizia non deve far fallire il test */ }
    }

    private DbCustomPlugin Carica(string contenuto)
    {
        File.WriteAllText(Path.Combine(this.cartella, DbCustomPlugin.dbSourceName), contenuto);
        return DbCustomPlugin.Load(this.cartella);
    }

    [Fact]
    public void Le_impostazioni_si_leggono_intere_anche_con_voci_sconosciute()
    {
        var db = Carica("{\"settings\":" + SETTINGS + "}");

        Assert.True(JToken.DeepEquals(JObject.Parse(SETTINGS), db.DB.settings));
    }

    [Fact]
    public void Il_Plugin_riceve_le_impostazioni_come_sono_nel_file()
    {
        var db = Carica("{\"settings\":" + SETTINGS + "}");

        //getCustomPlugin consegna DB con il serializzatore Newtonsoft (AddNewtonsoftJson).
        var consegnato = JObject.Parse(JsonConvert.SerializeObject(db.DB));

        Assert.True(JToken.DeepEquals(JObject.Parse(SETTINGS), consegnato["settings"]));
    }

    [Fact]
    public void Salvare_la_configurazione_non_perde_le_impostazioni()
    {
        var db = Carica("{\"settings\":" + SETTINGS + "}");

        db.SaveChanges();
        var riletto = DbCustomPlugin.Load(this.cartella);

        Assert.True(JToken.DeepEquals(JObject.Parse(SETTINGS), riletto.DB.settings));
    }

    [Fact]
    public void Il_salvataggio_dalla_pagina_Agenzia_Plugin_conserva_le_impostazioni()
    {
        var db = Carica("{}");

        var esito = db.SetJsonSource("{\"settings\":" + SETTINGS + "}");
        var riletto = DbCustomPlugin.Load(this.cartella);

        Assert.True(esito.Esito, esito.error);
        Assert.True(JToken.DeepEquals(JObject.Parse(SETTINGS), riletto.DB.settings));
    }

    /* ---- il valore cambiato dal Plugin (CustomPlugin/salvaImpostazione) ---- */

    [Fact]
    public void Una_voce_modificabile_cambiata_dal_Plugin_si_salva_nel_file_e_il_resto_resta_com_era()
    {
        Carica("{\"controlloNomeFileFiltri\":true,\"settings\":" + SETTINGS + "}");

        var esito = DbCustomPlugin.Load(this.cartella).SetValoreImpostazione("sincronizzazioni", "filtri", new JValue(true));
        var riletto = DbCustomPlugin.Load(this.cartella);

        Assert.True(esito.Esito, esito.error);
        var atteso = JObject.Parse(SETTINGS);
        atteso["sezioni"]![0]!["voci"]![0]!["valore"] = true;
        Assert.True(JToken.DeepEquals(atteso, riletto.DB.settings));
        Assert.True(riletto.DB.controlloNomeFileFiltri);
    }

    [Fact]
    public void Una_voce_non_modificabile_non_si_cambia()
    {
        var conVoceBloccata = SETTINGS.Replace("\"valore\":false,\"modificabile\":true", "\"valore\":false,\"modificabile\":false");
        Carica("{\"settings\":" + conVoceBloccata + "}");

        var esito = DbCustomPlugin.Load(this.cartella).SetValoreImpostazione("sincronizzazioni", "filtri", new JValue(true));

        Assert.False(esito.Esito);
        Assert.Contains("non modificabile", esito.error);
        Assert.True(JToken.DeepEquals(JObject.Parse(conVoceBloccata), DbCustomPlugin.Load(this.cartella).DB.settings));
    }

    [Fact]
    public void Una_voce_senza_modificabile_non_si_cambia()
    {
        //La voce "colore" della sezione futura non dichiara modificabile.
        Carica("{\"settings\":" + SETTINGS + "}");

        var esito = DbCustomPlugin.Load(this.cartella).SetValoreImpostazione("futura", "colore", new JValue("rosso"));

        Assert.False(esito.Esito);
        Assert.True(JToken.DeepEquals(JObject.Parse(SETTINGS), DbCustomPlugin.Load(this.cartella).DB.settings));
    }

    [Theory]
    [InlineData("sincronizzazioni", "inventata")]
    [InlineData("inventata", "filtri")]
    public void Una_voce_che_non_c_e_non_si_cambia(string sezione, string voce)
    {
        Carica("{\"settings\":" + SETTINGS + "}");

        var esito = DbCustomPlugin.Load(this.cartella).SetValoreImpostazione(sezione, voce, new JValue(true));

        Assert.False(esito.Esito);
        Assert.Contains("non trovata", esito.error);
        Assert.True(JToken.DeepEquals(JObject.Parse(SETTINGS), DbCustomPlugin.Load(this.cartella).DB.settings));
    }

    [Fact]
    public void Senza_impostazioni_il_salvataggio_dal_Plugin_e_rifiutato()
    {
        Carica("{\"controlloNomeFileFiltri\":true}");

        var esito = DbCustomPlugin.Load(this.cartella).SetValoreImpostazione("sincronizzazioni", "filtri", new JValue(true));

        Assert.False(esito.Esito);
        Assert.Null(DbCustomPlugin.Load(this.cartella).DB.settings);
    }

    [Fact]
    public void Senza_impostazioni_la_chiave_resta_assente()
    {
        var db = Carica("{\"controlloNomeFileFiltri\":true}");

        Assert.Null(db.DB.settings);
    }
}
