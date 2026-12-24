using System.Collections.Generic;
using System.IO;
using System.Linq;
using Istanta.Models_2;
using Istanta.Utility;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// IST-578: dopo il caricamento di una foto dalla pagina Archivio, lo scaricamento dalla riga di Foto P/S
/// del Plugin mandava ancora il file di prima. Il nome lo prende SyncFoto/getFotosAsContractNew dalla
/// lista del kit in cache, e il caricamento dall'Archivio non la invalidava. Ora le liste dei tracciati
/// che contengono la referenza si invalidano, con lo stesso metodo delle operazioni di SyncFoto.
/// </summary>
public class CacheKitFotoArchivioTests
{
    private static string Sorgente(string relativo) =>
        File.ReadAllText(DllAgenziaLibTests.TrovaFile(relativo)).Replace("\r", "");

    //Tracciati che nessun altro test usa: la generazione e' del processo.
    private static IQueryable<PromoTracciatiRecord> Records() => new List<PromoTracciatiRecord>
    {
        new() { IdTracciato = 990601, Codice = "5338883" },
        new() { IdTracciato = 990602, Codice = "5338883" },
        new() { IdTracciato = 990602, Codice = "474050" },
        new() { IdTracciato = 990603, Codice = "474050" },
        new() { IdTracciato = 990604, Codice = null },
    }.AsQueryable();

    [Fact]
    public void I_tracciati_con_il_codice_cambiano_chiave_gli_altri_no()
    {
        string conIlCodice = GenerazioniCacheKit.Chiave(new[] { 990601, 990602 });
        string altro = GenerazioniCacheKit.Chiave(new[] { 990603 });

        var invalidati = GenerazioniCacheKit.InvalidaDeiCodici(Records(), new[] { " 5338883 " });

        Assert.Equal(new[] { 990601, 990602 }, invalidati.OrderBy(x => x));
        Assert.NotEqual(conIlCodice, GenerazioniCacheKit.Chiave(new[] { 990601, 990602 }));
        Assert.Equal(altro, GenerazioniCacheKit.Chiave(new[] { 990603 }));
    }

    [Fact]
    public void Codici_vuoti_non_invalidano_nulla()
    {
        string prima = GenerazioniCacheKit.Chiave(new[] { 990604 });

        Assert.Empty(GenerazioniCacheKit.InvalidaDeiCodici(Records(), new string?[] { "", "  ", null }));
        Assert.Empty(GenerazioniCacheKit.InvalidaDeiCodici(Records(), new string?[0]));
        Assert.Empty(GenerazioniCacheKit.InvalidaDeiCodici(Records(), new[] { "codice-assente" }));
        Assert.Equal(prima, GenerazioniCacheKit.Chiave(new[] { 990604 }));
    }

    [Fact]
    public void Il_caricamento_dall_Archivio_invalida_la_lista_del_kit_dopo_il_salvataggio()
    {
        var archivio = Sorgente("Istanta/Controllers/ArchivioController.cs");
        int inizio = archivio.IndexOf("public async Task<IActionResult> caricaFotoManuale(");
        Assert.True(inizio > 0, "caricaFotoManuale c'e'");
        int salvataggio = archivio.IndexOf("await this.ctx.SaveChangesAsync();", inizio);
        int invalidazione = archivio.IndexOf("InvalidaKitDelCodice(dato.codice!);", inizio);
        int risposta = archivio.IndexOf("return Ok(new", inizio);

        Assert.True(salvataggio > 0 && invalidazione > salvataggio && invalidazione < risposta,
            "l'invalidazione segue il salvataggio della foto e precede la risposta");
        Assert.Contains("Istanta.Utility.GenerazioniCacheKit.InvalidaDeiCodici(ctx2.PromoTracciatiRecords, new[] { codice });", archivio);
    }

    /// Le operazioni della Scheda articolo che cambiano la foto in uso, la sua area/canale o tolgono una
    /// foto invalidano dopo il loro salvataggio, nel ramo che salva.
    [Theory]
    [InlineData("public async Task<IActionResult> DeleteFoto(", "await this.ctx.SaveChangesAsync();")]
    [InlineData("public async Task<IActionResult> AggiornaPrimario(", "ctx.SaveChanges();")]
    [InlineData("public async Task<IActionResult> AggiornaDestinazioneFoto(", "ctx.SaveChanges();")]
    public void Le_operazioni_della_Scheda_articolo_invalidano_la_lista_del_kit_dopo_il_salvataggio(string firma, string salvataggio)
    {
        var scheda = Sorgente("Istanta/Controllers/SchedaArticoloController.cs");
        int inizio = scheda.IndexOf(firma);
        Assert.True(inizio > 0, firma + " c'e'");
        int salvato = scheda.IndexOf(salvataggio, inizio);
        int invalidazione = scheda.IndexOf("InvalidaKitDelCodice(codice);", inizio);
        int prossimaAzione = scheda.IndexOf("public async Task<IActionResult>", inizio + firma.Length);
        if (prossimaAzione < 0) prossimaAzione = scheda.Length;

        Assert.True(salvato > 0 && salvato < prossimaAzione, "l'azione salva");
        Assert.True(invalidazione > salvato && invalidazione < prossimaAzione, "l'invalidazione segue il salvataggio nella stessa azione");
        //Subito dopo il salvataggio, nello stesso ramo: non dopo una return.
        Assert.Equal(salvataggio + "\n" + new string(' ', scheda.LastIndexOf('\n', salvato) < 0 ? 0 : salvato - scheda.LastIndexOf('\n', salvato) - 1) + "InvalidaKitDelCodice(codice);",
            scheda.Substring(salvato, invalidazione - salvato + "InvalidaKitDelCodice(codice);".Length));
        Assert.Contains("GenerazioniCacheKit.InvalidaDeiCodici(ctx2.PromoTracciatiRecords, new[] { codice });", scheda);
    }

    [Fact]
    public void SyncFoto_invalida_con_lo_stesso_metodo()
    {
        var sync = Sorgente("Istanta/Controllers/SyncFotoController.cs");
        Assert.Contains("GenerazioniCacheKit.InvalidaDeiCodici(this.ctx2.PromoTracciatiRecords, codici);", sync);
    }
}
