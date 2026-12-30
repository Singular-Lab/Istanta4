using System.Text.RegularExpressions;
using Istanta.Controllers;
using Istanta.Models;
using IstantaLib;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-2c8e7046: il sync del pacchetto foto con un grezzo (jpg) e la sua post produzione (psd).
///
/// Il caso di produzione (Edro21, articolo 4467): in archivio 3387484_1_T5.jpg e 3387484_1_T5.psd.
/// Configurata l'estensione .psd, il sync del jpg gia' presente e non selezionato lo mandava a Olimpo con
/// l'id della riga del psd: la riga del psd diventava il jpg, e la riga vera del jpg, con lo stesso guid,
/// veniva cancellata come copia. Il psd spariva dall'archivio.
///
/// Le regole: il sync non riscrive la riga di un'altra foto e non cancella righe; un grezzo invariato
/// lascia in uso la sua post produzione (il jpg e' solo la firma); un grezzo nuovo o cambiato prende la
/// precedenza ed e' da post produrre; la scansione usa le stesse estensioni del sync (.psd se non configurate).
/// </summary>
public class SyncFotoPostProduzioneTests
{
    private static readonly string[] Psd = SyncFotoController.EstensioniPostProduzione(Array.Empty<string>());

    private static ArticoliFoto Riga(int id, string nome, string hash, DateTime modifica, long idArticolo = 4467, byte tipo = 1) =>
        new ArticoliFoto { Id = id, IdArticolo = idArticolo, NomeReale = nome, PathFoto = nome, Hash = hash, DataModifica = modifica, Tipo = tipo, Attiva = true };

    private static ArticoliFoto Jpg(DateTime modifica) => Riga(11657, "3387484_1_T5.jpg", "482D77818A341D2BC66BE61DB3A74B27", modifica);
    private static ArticoliFoto PsdRiga(DateTime modifica) => Riga(25948, "3387484_1_T5.psd", "8A968F11E073C79F33288D9E883CE607", modifica);

    private static readonly DateTime Prima = new DateTime(2026, 3, 31, 17, 56, 14);
    private static readonly DateTime Dopo = new DateTime(2026, 12, 29, 17, 2, 48);

    private static SyncFile File(string nome, StatoSyncFile stato, long id, bool daPostProdurre, long idArticolo = 4467) =>
        new SyncFile { filename = nome, stato = stato, idArticolo = idArticolo, id = id, tipo = TipoFoto.Foto, md5 = "h-" + nome, zipDirOrigin = "pacchetto", daPostProdurre = daPostProdurre };

    /* ---- la riga che la registrazione puo' riscrivere ---- */

    [Fact]
    public void La_riga_del_psd_non_si_riscrive_con_il_jpg()
    {
        //Il caso di produzione: jpg con l'id della riga del psd.
        Assert.False(SyncFotoController.RigaDaAggiornare(PsdRiga(Prima), "3387484_1_T5.jpg", "482D77818A341D2BC66BE61DB3A74B27", 4467));
    }

    [Fact]
    public void La_riga_dello_stesso_file_si_riscrive_anche_con_maiuscole_diverse_o_contenuto_nuovo()
    {
        Assert.True(SyncFotoController.RigaDaAggiornare(Jpg(Prima), "3387484_1_T5.JPG", "contenuto-nuovo", 4467));
    }

    [Fact]
    public void Una_riga_con_lo_stesso_contenuto_si_riscrive_anche_con_un_altro_nome()
    {
        //La scansione trova la foto anche per MD5 fra le foto dell'articolo: e' la stessa immagine.
        Assert.True(SyncFotoController.RigaDaAggiornare(Jpg(Prima), "3387484_1_T5_bis.jpg", "482d77818a341d2bc66be61db3a74b27", 4467));
    }

    [Fact]
    public void La_riga_di_un_altro_articolo_o_mancante_non_si_riscrive()
    {
        Assert.False(SyncFotoController.RigaDaAggiornare(Jpg(Prima), "3387484_1_T5.jpg", "482D77818A341D2BC66BE61DB3A74B27", 9999));
        Assert.False(SyncFotoController.RigaDaAggiornare(null, "3387484_1_T5.jpg", "482D77818A341D2BC66BE61DB3A74B27", 4467));
    }

    /* ---- il sync non cancella e non reindirizza ---- */

    private static string Sorgente() =>
        System.IO.File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Controllers/SyncFotoController.cs")).Replace("\r", "");

    private static string Tra(string testo, string da, string a)
    {
        int inizio = testo.IndexOf(da, StringComparison.Ordinal);
        Assert.True(inizio >= 0, da);
        int fine = testo.IndexOf(a, inizio, StringComparison.Ordinal);
        Assert.True(fine > inizio, a);
        return testo.Substring(inizio, fine - inizio);
    }

    [Fact]
    public void Scansione_sync_anteprima_e_consolidazione_non_cancellano_foto()
    {
        string sorgente = Sorgente();
        string[] flusso =
        {
            Tra(sorgente, "public async Task<IActionResult> ScanPacchettoFoto(", "public async Task<IActionResult> ScanPacchettoFotoCheck("),
            Tra(sorgente, "public async Task<IActionResult> SyncPacchettoFoto(", "public static string[] EstensioniPostProduzione("),
            Tra(sorgente, "public async Task<IActionResult> AnteprimaSync(", "public async Task<IActionResult> ConsolidaSelezione("),
            Tra(sorgente, "public async Task<IActionResult> ConsolidaSelezione(", "return Ok(new { consolidate = consolidate });")
        };

        foreach (string parte in flusso)
        {
            Assert.DoesNotMatch(new Regex(@"ArticoliFotos!?\.Remove(Range)?\("), parte);
            Assert.DoesNotContain("TogliCopie(", parte);
            Assert.DoesNotContain("RimuoviDuplicatiRiassorbiti(", parte);
        }
    }

    [Fact]
    public void Il_grezzo_gia_presente_parte_con_l_id_della_sua_riga()
    {
        string giaPresente = Tra(Sorgente(), "else if (syF.stato==StatoSyncFile.AlreadyExistButNotSelected)", "if (olympoJson.Count == 0)");

        Assert.Contains("IdRef = syF.id.ToString(),", giaPresente);
        Assert.DoesNotContain("afPP", giaPresente);
    }

    [Fact]
    public void La_registrazione_controlla_la_riga_prima_di_riscriverla()
    {
        string registrazione = Tra(Sorgente(), "fotoIstanta = this.ctx.ArticoliFotos.Include(inc=>inc.IdArticoloNavigation).Where(s => s.Id == idRef).FirstOrDefault();", "fotoIstanta.PathFoto= f.FileName!;");

        Assert.Contains("if (!RigaDaAggiornare(fotoIstanta, f.FileName, syncDetail.md5, syncDetail.idArticolo))", registrazione);
    }

    /* ---- la foto che resta in uso a sync finito ---- */

    private static string[] Prevalenti(IEnumerable<SyncFile> files, IEnumerable<ArticoliFoto>? archivio) =>
        SyncFotoController.FotoCheDevonoPrevalere(files, Psd, archivio).Select(f => f.filename).ToArray();

    [Fact]
    public void Un_grezzo_invariato_sincronizzato_da_solo_lascia_in_uso_il_suo_psd()
    {
        //Il caso di produzione, con la correzione: il jpg parte con il suo id e il psd torna in uso.
        var files = new[] { File("3387484_1_T5.jpg", StatoSyncFile.Synced, 11657, daPostProdurre: false) };
        var archivio = new[] { PsdRiga(Prima) };

        var prevalenti = SyncFotoController.FotoCheDevonoPrevalere(files, Psd, archivio);

        var inUso = Assert.Single(prevalenti);
        Assert.Equal("3387484_1_T5.psd", inUso.filename);
        Assert.Equal(25948, inUso.id);
        Assert.Equal(4467, inUso.idArticolo);
    }

    [Fact]
    public void Un_grezzo_cambiato_prende_la_precedenza_sul_suo_psd()
    {
        var files = new[] { File("3387484_1_T5.jpg", StatoSyncFile.Synced, 11657, daPostProdurre: true) };

        Assert.Equal(new[] { "3387484_1_T5.jpg" }, Prevalenti(files, new[] { PsdRiga(Prima) }));
    }

    [Fact]
    public void Psd_e_jpg_nuovo_nello_stesso_pacchetto_resta_il_psd_come_prima()
    {
        var files = new[]
        {
            File("6149843_1_T5.psd", StatoSyncFile.AlreadyExist, 8, daPostProdurre: false, idArticolo: 1),
            File("6149843_1_T5.jpg", StatoSyncFile.Synced, 9, daPostProdurre: true, idArticolo: 1)
        };

        Assert.Equal(new[] { "6149843_1_T5.psd" }, Prevalenti(files, Array.Empty<ArticoliFoto>()));
    }

    [Fact]
    public void Il_psd_di_un_altro_nome_di_un_altro_articolo_o_di_un_area_non_conta()
    {
        var files = new[] { File("3387484_1_T5.jpg", StatoSyncFile.Synced, 11657, daPostProdurre: false) };
        var psdDiArea = PsdRiga(Prima);
        psdDiArea.Area = "NORD";
        var archivio = new[]
        {
            Riga(1, "3387484_1_AD.psd", "x", Prima),
            Riga(2, "3387484_1_T5.psd", "y", Prima, idArticolo: 9999),
            psdDiArea
        };

        Assert.Equal(new[] { "3387484_1_T5.jpg" }, Prevalenti(files, archivio));
    }

    [Fact]
    public void Il_psd_omonimo_si_trova_senza_distinguere_le_maiuscole()
    {
        var files = new[] { File("3387484_1_T5.jpg", StatoSyncFile.Synced, 11657, daPostProdurre: false) };

        Assert.Equal(new[] { "3387484_1_T5.PSD" }, Prevalenti(files, new[] { Riga(25948, "3387484_1_T5.PSD", "y", Prima) }));
    }

    [Fact]
    public void L_anteprima_dice_che_resta_in_uso_il_psd_come_fara_il_sync()
    {
        var foto = new List<FotoInAnteprima>
        {
            new FotoInAnteprima { filename = "3387484_1_T5.jpg", stato = StatoSyncFile.AlreadyExistButNotSelected, id = 11657, idArticolo = 4467, sincronizza = true, daPostProdurre = false }
        };

        var esiti = SyncFotoController.EsitiDopoSync(foto, Psd, new[] { PsdRiga(Prima) });

        Assert.Equal(new[] { "Non selezionata: in uso 3387484_1_T5.psd" }, esiti);
    }

    [Fact]
    public void L_anteprima_di_un_grezzo_cambiato_dice_che_diventera_selezionato()
    {
        var foto = new List<FotoInAnteprima>
        {
            new FotoInAnteprima { filename = "3387484_1_T5.jpg", stato = StatoSyncFile.SyncableAsOverwrite, id = 11657, idArticolo = 4467, sincronizza = true, daPostProdurre = true }
        };

        Assert.Equal(new[] { "Diverrà selezionata" }, SyncFotoController.EsitiDopoSync(foto, Psd, new[] { PsdRiga(Prima) }));
    }

    /* ---- la scansione ---- */

    private static SyncFotoController.EsitoScansionePostProduzione Scansione(string nome, StatoSyncFile stato, ArticoliFoto? trovata, IEnumerable<ArticoliFoto> foto, string[]? estensioni = null) =>
        SyncFotoController.EsitoPostProduzione(nome, stato, TipoFoto.Foto, trovata, foto, "3387484", estensioni ?? Psd);

    [Fact]
    public void Un_grezzo_cambiato_accanto_al_psd_e_da_post_produrre_anche_senza_estensioni_configurate()
    {
        var jpg = Jpg(Prima.AddDays(-300));
        var esito = Scansione("3387484_1_T5.jpg", StatoSyncFile.SyncableAsOverwrite, jpg, new[] { jpg, PsdRiga(Prima) });

        Assert.True(esito.DaPostProdurre);
        Assert.Equal(StatoSyncFile.SyncableAsOverwrite, esito.Stato);
        Assert.Contains("la post produzione 3387484_1_T5.psd va rifatta", esito.Dettagli);
    }

    [Fact]
    public void Un_grezzo_nuovo_senza_psd_e_da_post_produrre()
    {
        var esito = Scansione("6149843_1_T5.jpg", StatoSyncFile.SyncableAsNew, null, Array.Empty<ArticoliFoto>());

        Assert.True(esito.DaPostProdurre);
        Assert.Null(esito.Dettagli);
    }

    [Fact]
    public void Un_grezzo_invariato_con_il_psd_non_in_uso_non_e_da_post_produrre_e_dice_cosa_succedera()
    {
        //Il jpg e' piu' recente del psd: e' lui in uso.
        var jpg = Jpg(Dopo);
        var esito = Scansione("3387484_1_T5.jpg", StatoSyncFile.AlreadyExist, jpg, new[] { jpg, PsdRiga(Prima) });

        Assert.False(esito.DaPostProdurre);
        Assert.Equal(StatoSyncFile.AlreadyExistButNotSelected, esito.Stato);
        Assert.Contains("torna in uso 3387484_1_T5.psd", esito.Dettagli);
        Assert.DoesNotContain("seleziona automaticamente", esito.Dettagli);
    }

    [Fact]
    public void Un_grezzo_invariato_con_il_psd_in_uso_non_cambia_niente()
    {
        var jpg = Jpg(Prima.AddDays(-300));
        var esito = Scansione("3387484_1_T5.jpg", StatoSyncFile.AlreadyExist, jpg, new[] { jpg, PsdRiga(Prima) });

        Assert.False(esito.DaPostProdurre);
        Assert.Equal(StatoSyncFile.AlreadyExist, esito.Stato);
    }

    [Fact]
    public void Un_psd_anche_maiuscolo_o_configurato_senza_punto_non_e_da_post_produrre()
    {
        var esito = Scansione("3387484_1_T5.PSD", StatoSyncFile.SyncableAsNew, null, Array.Empty<ArticoliFoto>(),
            SyncFotoController.EstensioniPostProduzione(new[] { "psd" }));

        Assert.False(esito.DaPostProdurre);
    }

    [Fact]
    public void Con_il_tif_configurato_il_psd_e_un_grezzo()
    {
        string[] tif = SyncFotoController.EstensioniPostProduzione(new[] { ".tif" });

        Assert.True(Scansione("3387484_1_T5.psd", StatoSyncFile.SyncableAsNew, null, Array.Empty<ArticoliFoto>(), tif).DaPostProdurre);
        Assert.False(Scansione("3387484_1_T5.tif", StatoSyncFile.SyncableAsNew, null, Array.Empty<ArticoliFoto>(), tif).DaPostProdurre);
    }

    [Fact]
    public void Un_logo_non_e_mai_da_post_produrre()
    {
        var esito = SyncFotoController.EsitoPostProduzione("3387484_logo.ai", StatoSyncFile.SyncableAsNew, TipoFoto.Logo, null, Array.Empty<ArticoliFoto>(), "3387484", Psd);

        Assert.False(esito.DaPostProdurre);
    }
}
