using System.IO.Compression;
using Istanta.Controllers;
using IstantaLib;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-d0d86502: il pacchetto scaricato da SyncFoto (report della scansione e registro) contiene le
/// sole foto richieste. Uno zip con lo stesso nome rimasto da un download precedente non concluso non
/// deve aggiungersi: con il filtro "Ancora da post produrre" si scaricavano 311 foto invece di 266.
/// </summary>
public class PacchettoFotoDownloadTests : IDisposable
{
    private const string Pacchetto = "22_12_2026_10_00_00_abc";
    private const string NomeZip = "FOTO_DA_POST_PRODURRE.zip";

    private readonly string cartella = Path.Combine(Path.GetTempPath(), "istanta-download-" + Guid.NewGuid().ToString("N"));

    public PacchettoFotoDownloadTests()
    {
        Directory.CreateDirectory(Path.Combine(cartella, Pacchetto));
        foreach (string nome in new[] { "1001.jpg", "1002.jpg", "1003.jpg", "1004.psd" })
        {
            File.WriteAllText(Path.Combine(cartella, Pacchetto, nome), nome);
        }
    }

    public void Dispose()
    {
        try { Directory.Delete(cartella, true); } catch (IOException) { }
    }

    private static SyncFile Foto(string nome) => new SyncFile { zipDirOrigin = Pacchetto, filename = nome };

    private static List<string> VociDi(string zip)
    {
        using var archivio = ZipFile.OpenRead(zip);
        return archivio.Entries.Select(e => e.FullName).OrderBy(n => n).ToList();
    }

    [Fact]
    public void Lo_zip_contiene_esattamente_le_foto_richieste()
    {
        string zip = SyncFotoController.CreaZipDelPacchetto(cartella, NomeZip,
            new[] { Foto("1001.jpg"), Foto("1002.jpg"), Foto("1003.jpg") });

        Assert.Equal(Path.Combine(cartella, NomeZip), zip);
        Assert.Equal(new[] { "1001.jpg", "1002.jpg", "1003.jpg" }, VociDi(zip));
    }

    [Fact]
    public void Uno_zip_rimasto_da_un_download_precedente_non_si_somma_al_nuovo()
    {
        // Il download precedente, con tutte le foto, si era fermato prima di spostare lo zip.
        SyncFotoController.CreaZipDelPacchetto(cartella, NomeZip,
            new[] { Foto("1001.jpg"), Foto("1002.jpg"), Foto("1003.jpg"), Foto("1004.psd") });

        string zip = SyncFotoController.CreaZipDelPacchetto(cartella, NomeZip,
            new[] { Foto("1001.jpg"), Foto("1002.jpg") });

        Assert.Equal(new[] { "1001.jpg", "1002.jpg" }, VociDi(zip));
    }

    [Fact]
    public void Se_la_creazione_non_riesce_non_resta_nessuno_zip()
    {
        Assert.ThrowsAny<IOException>(() => SyncFotoController.CreaZipDelPacchetto(cartella, NomeZip,
            new[] { Foto("1001.jpg"), Foto("manca.jpg"), Foto("1002.jpg") }));

        Assert.False(File.Exists(Path.Combine(cartella, NomeZip)));
    }
}
