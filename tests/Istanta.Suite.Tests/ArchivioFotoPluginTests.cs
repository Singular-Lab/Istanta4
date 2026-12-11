using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-1304: l'archivio delle foto di una referenza che il Plugin legge (SchedaArticolo/getAllFotoByCodice)
/// porta l'impronta di ogni foto. Con «Aggiorna Istanta con la foto del box» il Plugin confronta l'impronta
/// del file del box con quelle dell'archivio: se coincide, la foto c'e' gia' e si sceglie, per la
/// lavorazione o per tutte, senza caricarla. Senza l'impronta nella risposta il confronto non trova mai
/// la foto e resta solo «Per tutte». Il controller legge il database: si controlla il sorgente, come in
/// DateFotoTests.
/// </summary>
public class ArchivioFotoPluginTests
{
    [Fact]
    public void L_archivio_letto_dal_Plugin_porta_l_impronta_di_ogni_foto()
    {
        var controller = Sorgente("Istanta/Controllers/SchedaArticoloController.cs").Replace("\r", "");
        var inizio = controller.IndexOf("[Route(\"SchedaArticolo/getAllFotoByCodice/{codice}\")]", StringComparison.Ordinal);
        Assert.True(inizio >= 0, "getAllFotoByCodice non trovato");
        var fine = controller.IndexOf("result.result = JsonConvert.SerializeObject(obj);", inizio, StringComparison.Ordinal);
        Assert.True(fine > inizio, "la risposta di getAllFotoByCodice non trovata");
        var proiezione = controller.Substring(inizio, fine - inizio);

        Assert.Contains("Hash = s.Hash,", proiezione);
        //Quello che il Plugin usava gia' resta.
        Assert.Contains("Id = s.Id,", proiezione);
        Assert.Contains("Nome = s.NomeReale,", proiezione);
        Assert.Contains("Attiva = s.Attiva,", proiezione);
    }

    private static string Sorgente(string relativo)
    {
        var cartella = new DirectoryInfo(AppContext.BaseDirectory);
        while (cartella != null)
        {
            var candidato = Path.Combine(cartella.FullName, relativo.Replace('/', Path.DirectorySeparatorChar));
            if (File.Exists(candidato))
            {
                return File.ReadAllText(candidato);
            }
            cartella = cartella.Parent;
        }
        throw new FileNotFoundException(relativo + " non trovato risalendo da " + AppContext.BaseDirectory);
    }
}
