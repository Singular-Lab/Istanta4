using Istanta.Controllers;
using Istanta.Models;
using IstantaLib;
using Newtonsoft.Json;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-bf5029a5: un grezzo da post produrre che nel sync non parte (gia' in uscita, gia' in archivio con la
/// sovrascrittura spenta, non scelto) non finiva nel registro: chiusa la pagina, l'operatore non sapeva piu'
/// quante foto doveva post produrre. Ora va nel registro, contato con le sincronizzate, e nel report un
/// grezzo gia' in uscita dice "Resta in uscita (grezzo da post produrre)" invece di "Nessuna modifica".
/// </summary>
public class SyncFotoRegistroPostProduzioneTests
{
    private static FotoInAnteprima Foto(string nome, StatoSyncFile stato, bool sincronizza, bool daPostProdurre, long id = 0, long idArticolo = 7441712) =>
        new FotoInAnteprima { filename = nome, stato = stato, sincronizza = sincronizza, daPostProdurre = daPostProdurre, id = id, idArticolo = idArticolo, tipo = TipoFoto.Foto };

    private static SyncFile File(string nome, StatoSyncFile stato, bool daPostProdurre) =>
        new SyncFile { filename = nome, stato = stato, daPostProdurre = daPostProdurre, zipDirOrigin = "zip1", tipo = TipoFoto.Foto };

    [Fact]
    public void Grezzo_gia_in_uscita_da_post_produrre_resta_in_uscita()
    {
        //Il caso segnalato: 7441712_1_AD.jpg grigio, gia' selezionato, nessun'altra foto dell'articolo nel pacchetto.
        var esiti = SyncFotoController.EsitiDopoSync(new[]
        {
            Foto("7441712_1_AD.jpg", StatoSyncFile.AlreadyExist, false, true, id: 10)
        }, new[] { ".psd" });

        Assert.Equal(new[] { "Resta in uscita (grezzo da post produrre)" }, esiti);
    }

    [Fact]
    public void Grezzo_gia_in_uscita_resta_in_uscita_anche_con_altre_foto_dell_articolo_che_non_vincono()
    {
        var esiti = SyncFotoController.EsitiDopoSync(new[]
        {
            Foto("7441712_1_AD.jpg", StatoSyncFile.AlreadyExist, false, true, id: 10),
            Foto("7441712_2_AD.jpg", StatoSyncFile.AlreadyExistButNotSelected, false, false, id: 11)
        }, new[] { ".psd" });

        Assert.Equal("Resta in uscita (grezzo da post produrre)", esiti[0]);
    }

    [Fact]
    public void Una_foto_gia_in_uscita_non_da_post_produrre_resta_Nessuna_modifica()
    {
        //Caso negativo: un grezzo identico accanto al suo psd, o una post prodotta, non e' da post produrre.
        var esiti = SyncFotoController.EsitiDopoSync(new[]
        {
            Foto("3387484_1_T5.psd", StatoSyncFile.AlreadyExist, false, false, id: 20, idArticolo: 3387484)
        }, new[] { ".psd" });

        Assert.Equal(new[] { "Nessuna modifica" }, esiti);
    }

    [Fact]
    public void Grezzo_in_uscita_scavalcato_da_una_foto_nuova_non_e_piu_selezionato()
    {
        //Se un'altra foto dell'articolo parte e prende il posto del grezzo, l'esito resta quello di prima.
        var esiti = SyncFotoController.EsitiDopoSync(new[]
        {
            Foto("7441712_1_AD.jpg", StatoSyncFile.AlreadyExist, false, true, id: 10),
            Foto("7441712_1_AD.psd", StatoSyncFile.SyncableAsNew, true, false)
        }, new[] { ".psd" });

        Assert.Equal(new[] { "Non più selezionata", "Diverrà selezionata" }, esiti);
    }

    [Fact]
    public void Il_registro_prende_le_ferme_da_post_produrre_dei_tre_casi()
    {
        var ferme = new[]
        {
            File("7441712_1_AD.jpg", StatoSyncFile.AlreadyExist, true),                //grigia, gia' in uscita
            File("5000001_1_AD.jpg", StatoSyncFile.AlreadyExistButNotSelected, true),  //arancione, sovrascrittura spenta
            File("5000002_1_AD.jpg", StatoSyncFile.SyncableAsNew, true),               //nuova non scelta
        };

        var voci = SyncFotoController.FermeDaPostProdurre(ferme, inviate: new[] { File("9000000_1_AD.psd", StatoSyncFile.SyncableAsNew, false) });

        Assert.Equal(new[] { "7441712_1_AD.jpg", "5000001_1_AD.jpg", "5000002_1_AD.jpg" }, voci.Select(v => v.filename));
        Assert.All(voci, v => Assert.True(v.daPostProdurre));
        Assert.Equal(StatoSyncFile.AlreadyExist, voci[0].stato);
        Assert.Equal("zip1", voci[0].zipOriginDir);
    }

    [Fact]
    public void Il_registro_esclude_le_ferme_non_da_post_produrre_i_doppioni_e_le_inviate()
    {
        var ferme = new[]
        {
            File("NOMATCH_1.jpg", StatoSyncFile.NoMatch, false),
            File("7441712_1_AD.jpg", StatoSyncFile.AlreadyExist, true),
            File("7441712_1_ad.JPG", StatoSyncFile.AlreadyExist, true),
            File("6000000_1_AD.jpg", StatoSyncFile.SyncableAsNew, true),
        };

        var voci = SyncFotoController.FermeDaPostProdurre(ferme, inviate: new[] { File("6000000_1_AD.jpg", StatoSyncFile.SyncableAsNew, true) });

        Assert.Equal(new[] { "7441712_1_AD.jpg" }, voci.Select(v => v.filename));
    }

    [Fact]
    public void Senza_ferme_o_con_un_elenco_illeggibile_il_registro_resta_quello_delle_sincronizzate()
    {
        Assert.Empty(SyncFotoController.FermeDaPostProdurre((string?)null, null));
        Assert.Empty(SyncFotoController.FermeDaPostProdurre("", null));
        Assert.Empty(SyncFotoController.FermeDaPostProdurre("non è json", null));
    }

    [Fact]
    public void Le_ferme_arrivano_dalla_pagina_in_JSON_come_le_manda_syncfoto_js()
    {
        //I campi che manda SyncFoto.fermeDaPostProdurre: filename, zipDirOrigin, stato, daPostProdurre.
        string json = "[{\"filename\":\"7441712_1_AD.jpg\",\"zipDirOrigin\":\"zip1\",\"stato\":8,\"daPostProdurre\":true}]";

        var voci = SyncFotoController.FermeDaPostProdurre(json, null);

        var voce = Assert.Single(voci);
        Assert.Equal("7441712_1_AD.jpg", voce.filename);
        Assert.Equal(StatoSyncFile.AlreadyExist, voce.stato);
        Assert.Equal("zip1", voce.zipOriginDir);
    }

    [Fact]
    public void Il_registro_salva_le_ferme_accanto_alle_sincronizzate_e_le_rilegge()
    {
        var rev = new RevisioneSyncFoto
        {
            dir = "Links",
            totalFilesScanned = 2,
            fileSynced = new List<ShortSyncFile> { new ShortSyncFile { filename = "9000000_1_AD.psd", stato = StatoSyncFile.SyncableAsNew } },
            fermeDaPostProdurre = SyncFotoController.FermeDaPostProdurre(new[] { File("7441712_1_AD.jpg", StatoSyncFile.AlreadyExist, true) }, null)
        };

        var riletto = JsonConvert.DeserializeObject<RevisioneSyncFoto>(JsonConvert.SerializeObject(rev))!;

        Assert.Single(riletto.fileSynced!);
        Assert.Equal("7441712_1_AD.jpg", Assert.Single(riletto.fermeDaPostProdurre!).filename);
        //Un registro scritto prima non ha le ferme.
        Assert.Null(JsonConvert.DeserializeObject<RevisioneSyncFoto>("{\"dir\":\"Links\",\"fileSynced\":[]}")!.fermeDaPostProdurre);
    }
}
