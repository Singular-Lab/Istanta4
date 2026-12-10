using Istanta.Models;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-141f1746: SourceMappaStili.json puo' avere piu' mappe, una per chiave, e la versione e' il
/// nome della chiave: "stileList" e' la principale, che tutte le agenzie leggono, "nuovoFormat" quella
/// del BOX101 di Edro21. La pagina Mappa stili di Istanta mostra e modifica una versione alla volta,
/// e salvarne una non tocca le altre.
/// </summary>
public class MappaStiliVersioniTests
{
    private const string Riga = "{\"meccanica\":\"TP_MM\",\"nome_campo\":\"prezzo_offerta\",\"stile\":\"S\"}";

    [Theory]
    [InlineData("stileList", true)]
    [InlineData("nuovoFormat", true)]
    [InlineData("nuovo_Format2", true)]
    [InlineData("", false)]
    [InlineData(null, false)]
    [InlineData("../x", false)]
    [InlineData("a/b", false)]
    [InlineData("a.b", false)]
    [InlineData("a b", false)]
    public void Nome_della_versione(string? nome, bool valido)
    {
        Assert.Equal(valido, DbMappaStili.NomeVersioneValido(nome));
    }

    [Fact]
    public void Le_versioni_sono_le_chiavi_con_righe_di_stili_la_principale_per_prima()
    {
        var file = "{\"nuovoFormat\":[" + Riga + "],\"altro\":5,\"sbagliata\":[{\"x\":1}],\"stileList\":[" + Riga + "],\"vuota\":[]}";

        Assert.Equal(new[] { "stileList", "nuovoFormat", "vuota" }, DbMappaStili.Versioni(file));
        Assert.Empty(DbMappaStili.Versioni(""));
    }

    [Fact]
    public void Sostituire_una_versione_lascia_le_altre_come_sono()
    {
        var file = "{\"stileList\":[" + Riga + "],\"nuovoFormat\":[" + Riga + "],\"altro\":{\"a\":1}}";
        var nuove = "[{\"meccanica\":\"TP_FID\",\"nome_campo\":\"sconto_fid\",\"stile\":\"27_SCONTO_grande\"}]";

        var risultato = JObject.Parse(DbMappaStili.SostituisciVersione(file, "nuovoFormat", nuove));
        var prima = JObject.Parse(file);

        Assert.True(JToken.DeepEquals(prima["stileList"], risultato["stileList"]));
        Assert.True(JToken.DeepEquals(prima["altro"], risultato["altro"]));
        Assert.True(JToken.DeepEquals(JToken.Parse(nuove), risultato["nuovoFormat"]));
    }

    [Fact]
    public void Una_versione_nuova_si_aggiunge()
    {
        var risultato = JObject.Parse(DbMappaStili.SostituisciVersione("{\"stileList\":[" + Riga + "]}", "box7", "[" + Riga + "]"));

        Assert.Equal(new[] { "stileList", "box7" }, risultato.Properties().Select(p => p.Name));
    }

    [Theory]
    [InlineData("../stileList", "[]")]
    [InlineData("", "[]")]
    [InlineData("nuovoFormat", "{\"stileList\":[]}")]
    [InlineData("nuovoFormat", "[{\"meccanica\":\"TP_MM\"}]")]
    [InlineData("nuovoFormat", "[5]")]
    public void Nome_o_righe_non_validi_non_si_salvano(string versione, string righe)
    {
        Assert.ThrowsAny<ArgumentException>(() => DbMappaStili.SostituisciVersione("{\"stileList\":[" + Riga + "]}", versione, righe));
    }

    [Fact]
    public void Salvare_una_versione_scrive_solo_quella_nel_file()
    {
        var cartella = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "mappaStili-" + Guid.NewGuid().ToString("N")));
        try
        {
            var percorso = Path.Combine(cartella.FullName, "SourceMappaStili.json");
            var file = "{\"stileList\":[" + Riga + "],\"nuovoFormat\":[" + Riga + "]}";
            File.WriteAllText(percorso, file);

            var db = new DbMappaStili { freeSource = "{\"vecchio\":true}" };
            db.SetExternalPath(cartella.FullName + Path.DirectorySeparatorChar);

            var esito = db.SetVersione("nuovoFormat", "[]");
            Assert.True(esito.Esito, esito.error);

            var scritto = JObject.Parse(File.ReadAllText(percorso));
            Assert.True(JToken.DeepEquals(JObject.Parse(file)["stileList"], scritto["stileList"]));
            Assert.Empty((JArray)scritto["nuovoFormat"]!);
            // Si parte dal file su disco, non dalla copia in memoria, e la copia si aggiorna.
            Assert.Null(scritto["vecchio"]);
            Assert.True(JToken.DeepEquals(scritto, JObject.Parse(db.freeSource)));

            var rifiutato = db.SetVersione("a/b", "[]");
            Assert.False(rifiutato.Esito);
            Assert.True(JToken.DeepEquals(scritto, JObject.Parse(File.ReadAllText(percorso))));
        }
        finally
        {
            cartella.Delete(true);
        }
    }

    // --- TASK-4d2589bb: versioni aggiunte ed eliminate ---

    [Fact]
    public void Una_versione_aggiunta_nasce_vuota_e_le_altre_chiavi_restano()
    {
        var file = "{\"stileList\":[" + Riga + "],\"altro\":{\"a\":1}}";

        var risultato = JObject.Parse(DbMappaStili.AggiungiVersione(file, "nuovoFormat"));
        var prima = JObject.Parse(file);

        Assert.Equal(new[] { "stileList", "altro", "nuovoFormat" }, risultato.Properties().Select(p => p.Name));
        Assert.Empty((JArray)risultato["nuovoFormat"]!);
        Assert.True(JToken.DeepEquals(prima["stileList"], risultato["stileList"]));
        Assert.True(JToken.DeepEquals(prima["altro"], risultato["altro"]));
        Assert.Equal(new[] { "stileList", "nuovoFormat" }, DbMappaStili.Versioni(risultato.ToString()));
    }

    [Theory]
    [InlineData("nuovoFormat", "c'e' gia'")]
    [InlineData("altro", "c'e' gia'")]
    [InlineData("nuovo-format", "non valido")]
    [InlineData("", "non valido")]
    public void Non_si_aggiunge_una_versione_con_un_nome_presente_o_non_valido(string nome, string motivo)
    {
        var file = "{\"stileList\":[" + Riga + "],\"nuovoFormat\":[],\"altro\":5}";

        var errore = Assert.ThrowsAny<ArgumentException>(() => DbMappaStili.AggiungiVersione(file, nome));
        Assert.Contains(motivo, errore.Message);
    }

    [Fact]
    public void Una_versione_vuota_si_elimina_e_le_altre_restano()
    {
        var file = "{\"stileList\":[" + Riga + "],\"prova\":[],\"nuovoFormat\":[" + Riga + "]}";

        var risultato = JObject.Parse(DbMappaStili.EliminaVersione(file, "prova"));
        var prima = JObject.Parse(file);

        Assert.Null(risultato.Property("prova"));
        Assert.True(JToken.DeepEquals(prima["stileList"], risultato["stileList"]));
        Assert.True(JToken.DeepEquals(prima["nuovoFormat"], risultato["nuovoFormat"]));
    }

    [Theory]
    [InlineData("nuovoFormat", "ha 1 riga: si puo' eliminare solo una versione vuota")]
    [InlineData("due", "ha 2 righe: si puo' eliminare solo una versione vuota")]
    [InlineData("stileList", "La versione principale stileList non si puo' eliminare")]
    [InlineData("vuotaPrincipale", "non c'e' nel file")]
    [InlineData("altro", "non c'e' nel file")]
    [InlineData("../prova", "non c'e' nel file")]
    public void Non_si_elimina_una_versione_con_righe_la_principale_o_una_che_non_c_e(string versione, string motivo)
    {
        var file = "{\"stileList\":[],\"nuovoFormat\":[" + Riga + "],\"due\":[" + Riga + "," + Riga + "],\"altro\":5,\"prova\":[]}";

        var errore = Assert.ThrowsAny<ArgumentException>(() => DbMappaStili.EliminaVersione(file, versione));
        Assert.Contains(motivo, errore.Message);
    }

    [Fact]
    public void Aggiungere_ed_eliminare_lavorano_sul_file_su_disco()
    {
        var cartella = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "mappaStili-" + Guid.NewGuid().ToString("N")));
        try
        {
            var percorso = Path.Combine(cartella.FullName, "SourceMappaStili.json");
            var file = "{\"stileList\":[" + Riga + "]}";
            File.WriteAllText(percorso, file);

            var db = new DbMappaStili { freeSource = "{\"vecchio\":true}" };
            db.SetExternalPath(cartella.FullName + Path.DirectorySeparatorChar);

            var aggiunta = db.AddVersione("nuovoFormat");
            Assert.True(aggiunta.Esito, aggiunta.error);
            Assert.Equal(new[] { "stileList", "nuovoFormat" }, DbMappaStili.Versioni(File.ReadAllText(percorso)));

            // Con una riga non si elimina, e il file resta com'e'.
            Assert.True(db.SetVersione("nuovoFormat", "[" + Riga + "]").Esito);
            var conRiga = File.ReadAllText(percorso);
            var rifiutata = db.RemoveVersione("nuovoFormat");
            Assert.False(rifiutata.Esito);
            Assert.Contains("ha 1 riga", rifiutata.error);
            Assert.Equal(conRiga, File.ReadAllText(percorso));

            // Svuotata e salvata, si elimina.
            Assert.True(db.SetVersione("nuovoFormat", "[]").Esito);
            var eliminata = db.RemoveVersione("nuovoFormat");
            Assert.True(eliminata.Esito, eliminata.error);
            var scritto = JObject.Parse(File.ReadAllText(percorso));
            Assert.Null(scritto.Property("nuovoFormat"));
            Assert.True(JToken.DeepEquals(JObject.Parse(file)["stileList"], scritto["stileList"]));

            Assert.False(db.RemoveVersione("stileList").Esito);
            Assert.NotNull(JObject.Parse(File.ReadAllText(percorso)).Property("stileList"));
        }
        finally
        {
            cartella.Delete(true);
        }
    }

    [Fact]
    public void Il_controller_e_la_pagina_aggiungono_ed_eliminano_le_versioni()
    {
        var controller = Testo("Istanta/Controllers/FrameworkCssController.cs");
        Assert.Contains("[Route(\"MappaStili/aggiungiVersione\")]", controller);
        Assert.Contains("SingletonConfiguration.DBMappaStili!.AddVersione(request.versione)", controller);
        Assert.Contains("[Route(\"MappaStili/eliminaVersione\")]", controller);
        Assert.Contains("SingletonConfiguration.DBMappaStili!.RemoveVersione(request.versione)", controller);

        var pagina = Testo("Istanta/Views/FrameworkCss/MappaStili.cshtml");
        Assert.Contains("id=\"btnNuovaVersione\"", pagina);
        Assert.Contains("id=\"btnEliminaVersione\"", pagina);
        Assert.Contains("MappaStiliVisual.controllaNuovaVersione(nome, Object.keys(dati || {}))", pagina);
        Assert.Contains("MappaStiliVisual.controllaEliminaVersione(versioneMappa, (dati || {})[versioneMappa])", pagina);
        Assert.Contains("cambiaVersione(\"aggiungiVersione\", versione,", pagina);
        Assert.Contains("cambiaVersione(\"eliminaVersione\", versioneMappa,", pagina);
        // Il rifiuto di Istanta arriva all'operatore.
        Assert.Contains("esitoVersione((esito && esito.error) || \"Operazione non riuscita.\", true);", pagina);
    }

    [Fact]
    public void Il_file_di_Edro21_ha_la_principale_e_il_nuovo_format()
    {
        var file = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceMappaStili.json"));

        Assert.Equal(new[] { "stileList", "nuovoFormat" }, DbMappaStili.Versioni(file));
    }

    // --- la pagina ---

    private static string Testo(string relativo) => File.ReadAllText(DllAgenziaLibTests.TrovaFile(relativo)).Replace("\r", "");

    [Fact]
    public void Il_salvataggio_con_la_versione_scrive_solo_quella()
    {
        var controller = Testo("Istanta/Controllers/FrameworkCssController.cs");

        Assert.Contains("string.IsNullOrEmpty(request.versione)", controller);
        Assert.Contains("SingletonConfiguration.DBMappaStili!.SetVersione(request.versione, request.jsoncode)", controller);
    }

    [Fact]
    public void La_pagina_sceglie_la_versione_e_la_passa_al_salvataggio()
    {
        var pagina = Testo("Istanta/Views/FrameworkCss/MappaStili.cshtml");

        Assert.Contains("id=\"selVersione\"", pagina);
        // I20-1296: il Visual modificabile riceve la versione e la passa al suo salvataggio.
        Assert.Contains("new MappaStiliVisual(\"visualBody\", {", pagina);
        Assert.Contains("versione: versioneMappa,", pagina);
        Assert.Contains("exSourceEditor.impostaValore(JSON.stringify(dati[versioneMappa] || []));", pagina);
        Assert.Contains("}, { versione: versioneMappa });", pagina);
        // Script cambiati: la versione nell'indirizzo cambia, cosi' il browser non tiene quelli vecchi.
        Assert.Contains("~/js/sourceEditor.js?v=4", pagina);
        Assert.Contains("~/js/visualSource.js?v=4", pagina);
        // TASK-4d2589bb: mappaStiliVisual.js ha i controlli delle versioni aggiunte ed eliminate.
        Assert.Contains("~/js/mappaStiliVisual.js?v=2", pagina);

        Assert.Contains("Object.assign({ jsoncode: minifiedJson, origin: this.sourceUri }, extra || {})", Testo("Istanta/wwwroot/js/sourceEditor.js"));
        var visual = Testo("Istanta/wwwroot/js/mappaStiliVisual.js");
        Assert.Contains("this.versione = this.opzioni.versione || \"stileList\";", visual);
        Assert.Contains("Call.doWithLargePayload(\"MappaStili\", \"salvaSourceJsonCode\", \"PUT\", { jsoncode: testo, versione: this.versione }", visual);
    }
}
