using Istanta.Controllers;
using Istanta.Models;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-c4b9a77a: dalla Scheda articolo una foto con lo stesso nome della foto in uso falliva con
/// "fuori_sync". Ora la pagina chiede prima a Istanta (SyncFoto/fotoOmonima) se l'archivio ha gia' una
/// foto con quel nome, con la stessa ricerca che il caricamento usa per sostituirla, e se c'e' domanda se
/// sostituirla.
/// </summary>
public class FotoOmonimaSchedaArticoloTests
{
    private static ArticoliFoto Foto(int id, string nome, string? area = null, string? canale = null, bool attiva = true, int giorniFa = 0) =>
        new ArticoliFoto { Id = id, NomeReale = nome, GuidId = "g" + id, Area = area, Canale = canale, Attiva = attiva, DataModifica = new DateTime(2026, 12, 10).AddDays(-giorniFa) };

    [Fact]
    public void L_omonima_si_trova_senza_badare_alle_maiuscole()
    {
        var foto = new[] { Foto(1, "12345.psd"), Foto(2, "altra.psd") };

        Assert.Equal(1, SyncFotoController.FotoOmonimaDaSostituire(foto, "12345.PSD", null, null)!.Id);
        Assert.Null(SyncFotoController.FotoOmonimaDaSostituire(foto, "67890.psd", null, null));
        Assert.Null(SyncFotoController.FotoOmonimaDaSostituire(Array.Empty<ArticoliFoto>(), "12345.psd", null, null));
    }

    [Fact]
    public void Dalla_Scheda_articolo_conta_la_foto_generica_come_nel_caricamento()
    {
        // Il caricamento dalla Scheda articolo non porta l'area del tracciato: sostituisce solo la generica.
        var soloDiArea = new[] { Foto(1, "12345.psd", "NORD", "GDO") };
        Assert.Null(SyncFotoController.FotoOmonimaDaSostituire(soloDiArea, "12345.psd", null, null));

        var conGenerica = new[] { Foto(1, "12345.psd", "NORD", "GDO"), Foto(2, "12345.psd") };
        Assert.Equal(2, SyncFotoController.FotoOmonimaDaSostituire(conGenerica, "12345.psd", null, null)!.Id);
        // Dal Plugin, con l'area del tracciato, vince la piu' specifica.
        Assert.Equal(1, SyncFotoController.FotoOmonimaDaSostituire(conGenerica, "12345.psd", "NORD", "GDO")!.Id);
    }

    [Fact]
    public void Fra_due_omonime_dello_stesso_ambito_vince_la_piu_recente()
    {
        var foto = new[] { Foto(1, "12345.psd", giorniFa: 5), Foto(2, "12345.psd", giorniFa: 1) };
        Assert.Equal(2, SyncFotoController.FotoOmonimaDaSostituire(foto, "12345.psd", null, null)!.Id);
    }

    [Fact]
    public void La_foto_in_uso_e_la_piu_recente_fra_le_attive()
    {
        var inUso = Foto(1, "12345.psd", giorniFa: 2);
        var vecchia = Foto(2, "vecchia.psd", giorniFa: 9);
        var spenta = Foto(3, "spenta.psd", attiva: false, giorniFa: 0);
        var foto = new[] { inUso, vecchia, spenta };

        Assert.True(SyncFotoController.EFotoInUso(foto, inUso));
        Assert.False(SyncFotoController.EFotoInUso(foto, vecchia));
        Assert.False(SyncFotoController.EFotoInUso(foto, spenta));
        Assert.False(SyncFotoController.EFotoInUso(foto, null));
    }

    private static string Testo(string relativo) => File.ReadAllText(DllAgenziaLibTests.TrovaFile(relativo)).Replace("\r", "");

    [Fact]
    public void Il_caricamento_e_il_controllo_usano_la_stessa_ricerca()
    {
        var controller = Testo("Istanta/Controllers/SyncFotoController.cs");

        Assert.Contains("var artFoto = FotoOmonimaDaSostituire(articolo.ArticoliFotos!, _file.nomeFile, _file.tracciatoArea, _file.tracciatoCanale);", controller);
        Assert.Contains("if (EFotoInUso(articolo.ArticoliFotos, artFoto))", controller);
        Assert.Contains("[Route(\"SyncFoto/fotoOmonima\")]", controller);
        Assert.Contains("var omonima = articolo == null ? null : FotoOmonimaDaSostituire(articolo.ArticoliFotos!, nomeFile, null, null);", controller);
        // Il controllo nato per il Plugin resta: la Scheda articolo non ci arriva piu', perche' chiede prima.
        Assert.Contains("throw new Exception(\"fuori_sync\");", controller);
    }
}
