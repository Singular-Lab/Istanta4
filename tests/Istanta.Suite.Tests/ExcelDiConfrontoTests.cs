using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Istanta.Utility;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-e3add491: l'Excel caricato nella pagina Confronti soltanto per il confronto. Si legge come
/// un'importazione dell'etichetta scelta, ma in Istanta non resta niente: il file sta in una cartella
/// temporanea che si cancella a fine confronto, e non si registrano importazioni ne' attivita'.
/// </summary>
public class ExcelDiConfrontoTests
{
    private static string Sorgente(string relativo) =>
        File.ReadAllText(DllAgenziaLibTests.TrovaFile(relativo)).Replace("\r", "");

    /// Una cartella di prova tutta sua, al posto della temporanea di sistema.
    private static string CartellaDiProva() =>
        Path.Combine(Path.GetTempPath(), "istanta_test_confronti_" + Guid.NewGuid().ToString("N"));

    private static MemoryStream Contenuto() => new MemoryStream(Encoding.UTF8.GetBytes("non un vero excel"));

    /* ---- cosa si accetta ---- */

    [Theory]
    [InlineData("A2625_SC.xlsx")]
    [InlineData("VECCHIA.XLS")]
    public void Un_excel_con_addestramento_ed_etichetta_si_accetta(string nome)
    {
        Assert.Null(ExcelDiConfronto.MotivoRifiuto(nome, 100, 7, "main"));
    }

    [Theory]
    [InlineData("lista.csv", 100, 7, "main", "Formato")]
    [InlineData("lista", 100, 7, "main", "Formato")]
    [InlineData("lista.xlsx", 0, 7, "main", "Nessun file")]
    [InlineData(null, 100, 7, "main", "Nessun file")]
    [InlineData("lista.xlsx", 100, 0, "main", "addestramento")]
    [InlineData("lista.xlsx", 100, 7, " ", "etichetta")]
    [InlineData("lista.xlsx", 100, 7, null, "etichetta")]
    public void Formato_diverso_file_vuoto_o_scelte_mancanti_si_rifiutano(string? nome, long lunghezza, int idAddestramento, string? idLabel, string motivo)
    {
        Assert.Contains(motivo, ExcelDiConfronto.MotivoRifiuto(nome, lunghezza, idAddestramento, idLabel));
    }

    /* ---- il file temporaneo ---- */

    [Fact]
    public async Task Il_file_sta_in_una_cartella_sua_e_alla_fine_non_resta_niente()
    {
        string baseDir = CartellaDiProva();
        try
        {
            string cartella;
            string percorso;
            using (var excel = await ExcelDiConfronto.SalvaAsync(baseDir, "A2625_SC.xlsx", Contenuto(), 7, " main "))
            {
                cartella = excel.Cartella;
                percorso = excel.PercorsoFile;
                Assert.True(File.Exists(percorso));
                Assert.Equal("non un vero excel", File.ReadAllText(percorso));
                Assert.Equal(Path.Combine(baseDir, ExcelDiConfronto.NomeCartellaBase), Path.GetDirectoryName(cartella));
                Assert.Equal("main", excel.IdLabel);
            }

            Assert.False(File.Exists(percorso));
            Assert.False(Directory.Exists(cartella));
            Assert.Empty(Directory.GetFileSystemEntries(Path.Combine(baseDir, ExcelDiConfronto.NomeCartellaBase)));
        }
        finally
        {
            if (Directory.Exists(baseDir))
                Directory.Delete(baseDir, true);
        }
    }

    [Fact]
    public async Task Anche_se_il_confronto_va_in_errore_il_file_si_cancella()
    {
        string baseDir = CartellaDiProva();
        string? cartella = null;
        try
        {
            await Assert.ThrowsAsync<InvalidOperationException>(async () =>
            {
                using var excel = await ExcelDiConfronto.SalvaAsync(baseDir, "lista.xlsx", Contenuto(), 7, "main");
                cartella = excel.Cartella;
                throw new InvalidOperationException("LIB ERROR#colonna mancante#");
            });

            Assert.NotNull(cartella);
            Assert.False(Directory.Exists(cartella));
        }
        finally
        {
            if (Directory.Exists(baseDir))
                Directory.Delete(baseDir, true);
        }
    }

    [Fact]
    public async Task Un_percorso_nel_nome_del_file_non_porta_fuori_dalla_cartella()
    {
        string baseDir = CartellaDiProva();
        try
        {
            using var excel = await ExcelDiConfronto.SalvaAsync(baseDir, "..\\..\\altro/lista.xlsx", Contenuto(), 7, "main");
            Assert.Equal("lista.xlsx", excel.NomeFile);
            Assert.Equal(excel.Cartella, Path.GetDirectoryName(excel.PercorsoFile));
        }
        finally
        {
            if (Directory.Exists(baseDir))
                Directory.Delete(baseDir, true);
        }
    }

    [Fact]
    public async Task Due_confronti_insieme_hanno_cartelle_diverse()
    {
        string baseDir = CartellaDiProva();
        try
        {
            using var primo = await ExcelDiConfronto.SalvaAsync(baseDir, "lista.xlsx", Contenuto(), 7, "main");
            using var secondo = await ExcelDiConfronto.SalvaAsync(baseDir, "lista.xlsx", Contenuto(), 7, "main");
            Assert.NotEqual(primo.Cartella, secondo.Cartella);
        }
        finally
        {
            if (Directory.Exists(baseDir))
                Directory.Delete(baseDir, true);
        }
    }

    /* ---- come la lettura lo vede ---- */

    [Fact]
    public async Task La_lettura_riceve_promo_addestramento_etichetta_e_nessuna_importazione_salvata()
    {
        string baseDir = CartellaDiProva();
        try
        {
            using var excel = await ExcelDiConfronto.SalvaAsync(baseDir, "A2625_SC.xlsx", Contenuto(), 7, "main");

            var pacchetto = excel.Pacchetto(12);
            Assert.Equal(12, pacchetto.idPromo);
            Assert.Equal(0, pacchetto.idImportazione);
            Assert.Equal("A2625_SC.xlsx", pacchetto.filename);
            Assert.Equal("7", pacchetto.getFieldByKey("idAddestramento"));
            Assert.Equal("main", pacchetto.getFieldByKey("idLabel"));

            var importazione = excel.ImportazioneInMemoria(12);
            Assert.Equal(0, importazione.Id);
            Assert.Equal(12, importazione.IdPromo);
            Assert.Null(importazione.IdAttivita);

            Assert.Empty(excel.Contesto());
        }
        finally
        {
            if (Directory.Exists(baseDir))
                Directory.Delete(baseDir, true);
        }
    }

    /* ---- il controller, sul sorgente ---- */

    private static string Corpo(string sorgente, string intestazione, string fine)
    {
        int inizio = sorgente.IndexOf(intestazione, StringComparison.Ordinal);
        Assert.True(inizio > 0, intestazione + " non trovata");
        int termine = sorgente.IndexOf(fine, inizio, StringComparison.Ordinal);
        Assert.True(termine > inizio, fine + " non trovata");
        return sorgente.Substring(inizio, termine - inizio);
    }

    [Fact]
    public void Il_confronto_con_l_excel_non_scrive_nel_database_e_cancella_sempre_il_file()
    {
        string controller = Sorgente("Istanta/Controllers/ConfrontiController.cs");
        string conExcel = Corpo(controller, "public async Task<IActionResult> ConfrontaConExcel(", "private async Task<ResponseConfronto2> eseguiConfronto(");
        string confronto = Corpo(controller, "private async Task<ResponseConfronto2> eseguiConfronto(", "public ImportResult leggiDatoExcel(");

        foreach (string corpo in new[] { conExcel, confronto })
        {
            Assert.DoesNotMatch(new Regex(@"SaveChanges"), corpo);
            Assert.DoesNotMatch(new Regex(@"ctx2?\.Add\("), corpo);
            Assert.DoesNotMatch(new Regex(@"\.Add\(pImp\)"), corpo);
        }
        //Il file si tiene con using: si cancella anche quando il confronto lancia.
        Assert.Matches(new Regex(@"using \(var excel = await ExcelDiConfronto\.SalvaAsync\(System\.IO\.Path\.GetTempPath\(\), req\.file\.FileName, stream, req\.idAddestramento, req\.idLabel!\)\)\s*\{\s*result = await eseguiConfronto\(req, excel\);\s*\}"), conExcel);
        //Senza importazione scelta: il termine di confronto e' il file.
        Assert.Contains("req.idImportazioneSlave = 0;", conExcel);
        //Le scelte si controllano prima di scrivere il file.
        Assert.True(conExcel.IndexOf("ExcelDiConfronto.MotivoRifiuto(", StringComparison.Ordinal) < conExcel.IndexOf("ExcelDiConfronto.SalvaAsync(", StringComparison.Ordinal));
    }

    /* ---- il confronto non riuscito si spiega ---- */

    [Fact]
    public void Se_la_lettura_dell_excel_non_riesce_il_confronto_si_ferma_con_l_errore_vero_e_lo_scrive_nel_log()
    {
        string controller = Sorgente("Istanta/Controllers/ConfrontiController.cs");
        string confronto = Corpo(controller, "private async Task<ResponseConfronto2> eseguiConfronto(", "public ImportResult leggiDatoExcel(");

        //Il catch della lettura: log, errore vero e uscita, prima di arrivare al confronto.
        var catchLettura = new Regex(@"catch \(Exception ex\)\s*\{\s*//[^\n]*\n\s*//[^\n]*\n\s*_logger\.LogError\(ex, ""Confronto: lettura dell'Excel[\s\S]*?result\.error = ex\.ToString\(\);\s*return result;\s*\}");
        Match m = catchLettura.Match(confronto);
        Assert.True(m.Success, "il catch della lettura non si ferma con l'errore");
        Assert.True(m.Index < confronto.IndexOf("organizzaConfronto =", StringComparison.Ordinal));
        Assert.DoesNotContain("//return Ok(result);", confronto);

        //Anche il catch finale scrive nel log.
        Assert.Matches(new Regex(@"_logger\.LogError\(ex, ""Confronto della promo \{IdPromoMaster\}[^;]*;\s*result\.error = ex\.ToString\(\);\s*\}\s*return result;"), confronto);
        string conExcel = Corpo(controller, "public async Task<IActionResult> ConfrontaConExcel(", "private async Task<ResponseConfronto2> eseguiConfronto(");
        Assert.Contains("_logger.LogError(ex, \"Confronto con l'Excel caricato", conExcel);
    }

    [Fact]
    public void Senza_referenze_il_confronto_su_se_stesso_dice_perche_invece_della_chiave_new()
    {
        string controller = Sorgente("Istanta/Controllers/ConfrontiController.cs");
        string confronto = Corpo(controller, "private async Task<ResponseConfronto2> eseguiConfronto(", "public ImportResult leggiDatoExcel(");

        int controllo = confronto.IndexOf("if (!listeDaConfrontare.ContainsKey(\"new\"))", StringComparison.Ordinal);
        int lettura = confronto.IndexOf("listeDaConfrontare[\"new\"]", StringComparison.Ordinal);
        Assert.True(controllo > 0, "manca il controllo della lista nuova");
        Assert.True(controllo < lettura);
        Assert.Matches(new Regex(@"if \(!listeDaConfrontare\.ContainsKey\(""new""\)\)\s*\{\s*result\.error = MotivoNessunaReferenza\(slaveDaExcel, idLabel\);\s*_logger\.LogWarning\([^;]*;\s*return result;\s*\}"), confronto);
    }

    [Fact]
    public void Il_motivo_senza_referenze_nomina_l_etichetta_dell_excel_o_il_filtro()
    {
        string conExcel = Istanta.Controllers.ConfrontiController.MotivoNessunaReferenza(true, "main");
        Assert.Contains("Excel", conExcel);
        Assert.Contains("etichetta main", conExcel);
        Assert.Contains("addestramento", conExcel);

        string senzaExcel = Istanta.Controllers.ConfrontiController.MotivoNessunaReferenza(false, "");
        Assert.DoesNotContain("Excel", senzaExcel);
        Assert.Contains("filtro combinazioni", senzaExcel);
    }

    [Fact]
    public void ConfrontaListe2_resta_il_confronto_di_prima()
    {
        string controller = Sorgente("Istanta/Controllers/ConfrontiController.cs");
        Assert.Matches(new Regex(@"public async Task<IActionResult> ConfrontaListe2\(InputForConfronto2 req\)\s*\{\s*return Ok\(await eseguiConfronto\(req, null\)\);\s*\}"), controller);

        string confronto = Corpo(controller, "private async Task<ResponseConfronto2> eseguiConfronto(", "public ImportResult leggiDatoExcel(");
        Assert.Contains("bool slaveDaExcel = req.idImportazioneSlave > 0 || excelCaricato != null;", confronto);
        //Il file caricato e l'importazione solo in memoria al posto di quelli dell'importazione scelta.
        Assert.Contains("string source = excelCaricato != null ? excelCaricato.PercorsoFile : path_attivita + packet!.filename;", confronto);
        Assert.Contains("? excelCaricato.ImportazioneInMemoria(req.IdPromoSlave)", confronto);
        Assert.Equal(0, Regex.Matches(confronto, @"req\.idImportazioneSlave\s*<=\s*0").Count);
    }
}
