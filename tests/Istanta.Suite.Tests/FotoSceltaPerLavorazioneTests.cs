using Istanta.Controllers;
using Istanta.Models;
using IstantaLib;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-6fb580d3: la foto del prodotto caricata solo per una lavorazione vive nel meta della
/// lavorazione, con nome, GUID e impronta, e non nell'archivio dell'articolo. Prima TASK-60aaf10d
/// la registrava in articoli_foto spenta: era indistinguibile da una foto archiviata senza
/// selezionarla, la foto del tracciato di Edro21 (che guarda anche le spente) la dava alle altre
/// lavorazioni, e lo scaricamento per codici scaricava la foto attiva. Caso reale: 474050_1_T5.psd
/// con tre righe omonime, la scheda ref mostrava quella del 27/11 e nella cartella Links arrivava
/// quella di aprile.
/// </summary>
public class FotoSceltaPerLavorazioneTests
{
    private static ArticoliFoto Foto(int id, string nome, string guid, string hash, bool attiva, int giorniFa = 0, byte? tipo = (byte)TipoFoto.Foto) => new()
    {
        Id = id,
        IdArticolo = 1,
        NomeReale = nome,
        PathFoto = nome,
        GuidId = guid,
        Hash = hash,
        Attiva = attiva,
        StatoSelezione = attiva ? (byte)StatoSelezioneFoto.Primaria : (byte)StatoSelezioneFoto.NonSelezionata,
        Tipo = tipo,
        DataModifica = DateTime.Now.AddDays(-giorniFa)
    };

    /* ---- il nome di un file nuovo caricato solo per la lavorazione ---- */

    [Fact]
    public void Un_nome_gia_in_archivio_si_riconosce_senza_distinguere_le_maiuscole()
    {
        var archivio = new List<ArticoliFoto> { Foto(1, "474050_1_T5.psd", "g1", "h1", true) };

        Assert.True(RegistroFotoArticolo.NomeGiaInArchivio(archivio, "474050_1_t5.PSD"));
    }

    [Fact]
    public void Un_nome_con_un_altra_estensione_non_e_in_archivio()
    {
        var archivio = new List<ArticoliFoto> { Foto(1, "474050_1_T5.psd", "g1", "h1", true) };

        Assert.False(RegistroFotoArticolo.NomeGiaInArchivio(archivio, "474050_1_T5.jpg"));
        Assert.False(RegistroFotoArticolo.NomeGiaInArchivio(archivio, "474050_nuova.psd"));
    }

    [Fact]
    public void Una_foto_extra_omonima_o_una_foto_spenta_contano_come_dovuto()
    {
        var conLogo = new List<ArticoliFoto> { Foto(1, "474050_1_T5.psd", "g1", "h1", true, tipo: (byte)TipoFoto.Logo) };
        var conSpenta = new List<ArticoliFoto> { Foto(1, "474050_1_T5.psd", "g1", "h1", false) };

        //Le foto extra vanno nella cartella Loghi: non si scontrano con la foto del prodotto.
        Assert.False(RegistroFotoArticolo.NomeGiaInArchivio(conLogo, "474050_1_T5.psd"));
        //Una foto spenta e' comunque nell'archivio: si sceglie dalle proposte.
        Assert.True(RegistroFotoArticolo.NomeGiaInArchivio(conSpenta, "474050_1_T5.psd"));
    }

    [Fact]
    public void Senza_nome_o_senza_archivio_non_si_blocca()
    {
        Assert.False(RegistroFotoArticolo.NomeGiaInArchivio(null, "a.psd"));
        Assert.False(RegistroFotoArticolo.NomeGiaInArchivio(new List<ArticoliFoto>(), "a.psd"));
        Assert.False(RegistroFotoArticolo.NomeGiaInArchivio(new List<ArticoliFoto> { Foto(1, "a.psd", "g", "h", true) }, ""));
    }

    /* ---- TASK-dc0c0350: la rinomina automatica, nome_soloLavorazione_N ---- */

    private static readonly List<(string? nome, string? hash)> NessunaCaricata = new();

    [Fact]
    public void Un_nome_libero_resta_com_e()
    {
        var archivio = new List<ArticoliFoto> { Foto(1, "474050_1_T5.psd", "g1", "h1", true) };

        Assert.Equal("474050_nuova.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(archivio, NessunaCaricata, "474050_nuova.psd", "MD5NUOVO"));
        //Un'altra estensione non e' lo stesso nome.
        Assert.Equal("474050_1_T5.jpg", RegistroFotoArticolo.NomePerLaSolaLavorazione(archivio, NessunaCaricata, "474050_1_T5.jpg", "MD5NUOVO"));
    }

    [Fact]
    public void Con_il_nome_di_una_foto_dell_archivio_si_rinomina_col_numero_1_e_la_stessa_estensione()
    {
        var archivio = new List<ArticoliFoto> { Foto(1, "474050_1_T5.psd", "g1", "h1", true) };

        Assert.Equal("474050_1_t5_soloLavorazione_1.PSD", RegistroFotoArticolo.NomePerLaSolaLavorazione(archivio, NessunaCaricata, "474050_1_t5.PSD", "MD5NUOVO"));
        Assert.Equal("474050_1_T5_soloLavorazione_1.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(archivio, NessunaCaricata, "474050_1_T5.psd", "MD5NUOVO"));
    }

    [Fact]
    public void Un_numero_gia_usato_da_un_altra_lavorazione_con_un_file_diverso_si_salta()
    {
        var archivio = new List<ArticoliFoto> { Foto(1, "474050_1_T5.psd", "g1", "h1", true) };
        var caricate = new List<(string? nome, string? hash)> { ("474050_1_T5_soloLavorazione_1.psd", "MD5ALTRO") };

        Assert.Equal("474050_1_T5_soloLavorazione_2.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(archivio, caricate, "474050_1_T5.psd", "MD5NUOVO"));
    }

    [Fact]
    public void Un_numero_che_c_e_nell_archivio_si_salta()
    {
        var archivio = new List<ArticoliFoto> { Foto(1, "474050_1_T5.psd", "g1", "h1", true), Foto(2, "474050_1_T5_SOLOLAVORAZIONE_1.psd", "g2", "h2", false) };

        Assert.Equal("474050_1_T5_soloLavorazione_2.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(archivio, NessunaCaricata, "474050_1_T5.psd", "MD5NUOVO"));
    }

    [Fact]
    public void Lo_stesso_file_gia_caricato_per_un_altra_lavorazione_ne_riprende_il_nome()
    {
        var archivio = new List<ArticoliFoto> { Foto(1, "474050_1_T5.psd", "g1", "h1", true) };
        var caricate = new List<(string? nome, string? hash)> { ("474050_1_T5_soloLavorazione_1.psd", "md5altro"), ("474050_1_T5_soloLavorazione_2.psd", "MD5NUOVO") };

        Assert.Equal("474050_1_T5_soloLavorazione_2.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(archivio, caricate, "474050_1_T5.psd", "md5nuovo"));
    }

    [Fact]
    public void Un_nome_libero_dall_archivio_ma_usato_da_un_altra_lavorazione_con_un_file_diverso_si_rinomina()
    {
        //Due lavorazioni con la cartella Links in comune: due nuova.psd diversi si sovrascriverebbero.
        var caricate = new List<(string? nome, string? hash)> { ("474050_nuova.psd", "MD5ALTRO") };

        Assert.Equal("474050_nuova_soloLavorazione_1.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(new List<ArticoliFoto>(), caricate, "474050_nuova.psd", "MD5NUOVO"));
        //Lo stesso file con lo stesso nome non da' fastidio: resta com'e'.
        Assert.Equal("474050_nuova.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(new List<ArticoliFoto>(), caricate, "474050_nuova.psd", "md5altro"));
    }

    [Fact]
    public void Un_nome_che_ha_gia_il_suffisso_si_rinumera_senza_raddoppiarlo()
    {
        var caricate = new List<(string? nome, string? hash)> { ("474050_1_T5_soloLavorazione_1.psd", "MD5ALTRO") };

        Assert.Equal("474050_1_T5_soloLavorazione_2.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(new List<ArticoliFoto>(), caricate, "474050_1_T5_soloLavorazione_1.psd", "MD5NUOVO"));
    }

    [Fact]
    public void Senza_impronta_un_nome_occupato_non_si_riprende()
    {
        var caricate = new List<(string? nome, string? hash)> { ("474050_nuova.psd", "MD5ALTRO") };

        Assert.Equal("474050_nuova_soloLavorazione_1.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(null, caricate, "474050_nuova.psd", null));
        Assert.Equal("a.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(null, null, "a.psd", null));
    }

    /* ---- la foto del meta ---- */

    [Fact]
    public void Un_meta_con_l_impronta_basta_a_se_stesso_e_non_legge_l_archivio()
    {
        var scelta = new RevisioneFotoFromIndd { codRef = "474050", nomeFoto = "474050_nuova.psd", guidId = "gNuova", hash = "HNUOVA", tipo = TipoFoto.Foto };

        var foto = FotoSceltaPerLavorazione.Risolvi(scelta, () => throw new InvalidOperationException("l'archivio non si legge"));

        Assert.NotNull(foto);
        Assert.Equal("474050_nuova.psd", foto!.Nome);
        Assert.Equal("gNuova", foto.GuidId);
        Assert.Equal("HNUOVA", foto.Hash);
    }

    [Fact]
    public void Un_meta_senza_impronta_la_prende_dalla_riga_con_lo_stesso_guid_non_da_un_omonima()
    {
        //Le tre righe del caso 474050: stesso nome, GUID diversi.
        var archivio = new List<ArticoliFoto>
        {
            Foto(39045, "474050_1_T5.psd", "g-aprile", "743A", true, 235),
            Foto(62966, "474050_1_T5.psd", "g-25nov", "E970", false, 5),
            Foto(63088, "474050_1_T5.psd", "g-27nov", "355C", false, 3)
        };
        var scelta = new RevisioneFotoFromIndd { codRef = "474050", nomeFoto = "474050_1_T5.psd", guidId = "g-27nov", tipo = TipoFoto.Foto };

        var foto = FotoSceltaPerLavorazione.Risolvi(scelta, () => archivio);

        Assert.Equal("g-27nov", foto!.GuidId);
        Assert.Equal("355C", foto.Hash);
        Assert.Equal("474050_1_T5.psd", foto.Nome);
    }

    [Fact]
    public void Una_foto_dell_archivio_scelta_per_la_lavorazione_ha_l_impronta_della_sua_riga()
    {
        var archivio = new List<ArticoliFoto>
        {
            Foto(1, "123_1_AD.psd", "gAD", "HAD", true),
            Foto(2, "123_1_T5.psd", "gT5", "HT5", false)
        };
        var scelta = new RevisioneFotoFromIndd { codRef = "123", nomeFoto = "123_1_T5.psd", guidId = "gT5", tipo = TipoFoto.Foto };

        var foto = FotoSceltaPerLavorazione.Risolvi(scelta, () => archivio);

        Assert.Equal("123_1_T5.psd", foto!.Nome);
        Assert.Equal("HT5", foto.Hash);
    }

    [Fact]
    public void Un_meta_vecchio_senza_guid_si_risolve_per_nome()
    {
        var archivio = new List<ArticoliFoto> { Foto(1, "123_1_T5.psd", "gT5", "HT5", false) };
        var scelta = new RevisioneFotoFromIndd { codRef = "123", nomeFoto = "123_1_T5.psd", tipo = TipoFoto.Foto };

        var foto = FotoSceltaPerLavorazione.Risolvi(scelta, () => archivio);

        Assert.Equal("gT5", foto!.GuidId);
        Assert.Equal("HT5", foto.Hash);
    }

    [Fact]
    public void Un_meta_vecchio_la_cui_riga_e_stata_tolta_vale_con_nome_e_guid()
    {
        var scelta = new RevisioneFotoFromIndd { codRef = "474050", nomeFoto = "474050_1_T5.psd", guidId = "g-27nov", tipo = TipoFoto.Foto };

        var foto = FotoSceltaPerLavorazione.Risolvi(scelta, () => new List<ArticoliFoto>());

        Assert.Equal("g-27nov", foto!.GuidId);
        Assert.Equal("474050_1_T5.psd", foto.Nome);
        Assert.Equal("", foto.Hash);
    }

    [Fact]
    public void Un_meta_senza_guid_ne_riga_non_si_applica()
    {
        var scelta = new RevisioneFotoFromIndd { codRef = "123", nomeFoto = "sparita.psd", tipo = TipoFoto.Foto };

        Assert.Null(FotoSceltaPerLavorazione.Risolvi(scelta, () => new List<ArticoliFoto>()));
        Assert.Null(FotoSceltaPerLavorazione.Risolvi(null, () => new List<ArticoliFoto>()));
        Assert.Null(FotoSceltaPerLavorazione.Risolvi(new RevisioneFotoFromIndd { codRef = "123" }, () => new List<ArticoliFoto>()));
    }

    /* ---- la foto da scaricare, nel pacchetto e per codici ---- */

    [Fact]
    public void Senza_foto_del_kit_si_scarica_la_foto_attiva()
    {
        var attiva = Foto(1, "123_1_AD.psd", "gAD", "HAD", true);

        var foto = SyncFotoController.FotoDaScaricare(attiva, new[] { attiva }, null, null);

        Assert.Equal("gAD", foto!.Id);
        Assert.Equal("123_1_AD.psd", foto.FileName);
        Assert.Equal("1", foto.IdRef);
    }

    [Fact]
    public void La_foto_del_kit_uguale_all_attiva_resta_l_attiva()
    {
        var attiva = Foto(1, "123_1_AD.psd", "gAD", "HAD", true);

        var foto = SyncFotoController.FotoDaScaricare(attiva, new[] { attiva }, "gAD", "123_1_AD.psd");

        Assert.Equal("gAD", foto!.Id);
        Assert.Equal("1", foto.IdRef);
    }

    [Fact]
    public void Il_caso_474050_scarica_la_foto_che_la_scheda_ref_mostra()
    {
        var aprile = Foto(39045, "474050_1_T5.psd", "g-aprile", "743A", true, 235);
        var archivio = new[] { aprile, Foto(62966, "474050_1_T5.psd", "g-25nov", "E970", false, 5), Foto(63088, "474050_1_T5.psd", "g-27nov", "355C", false, 3) };

        var foto = SyncFotoController.FotoDaScaricare(aprile, archivio, "g-27nov", "474050_1_T5.psd");

        Assert.Equal("g-27nov", foto!.Id);
        Assert.Equal("63088", foto.IdRef);
    }

    [Fact]
    public void La_foto_caricata_solo_per_la_lavorazione_si_scarica_con_guid_e_nome_del_kit()
    {
        var attiva = Foto(1, "123_1_AD.psd", "gAD", "HAD", true);

        var foto = SyncFotoController.FotoDaScaricare(attiva, new[] { attiva }, "gNuova", "123_nuova.psd");

        Assert.Equal("gNuova", foto!.Id);
        Assert.Equal("123_nuova.psd", foto.FileName);
        Assert.Equal("0", foto.IdRef);
    }

    [Fact]
    public void La_foto_del_kit_vale_anche_senza_una_foto_attiva()
    {
        var foto = SyncFotoController.FotoDaScaricare(null, new List<ArticoliFoto>(), "gNuova", "123_nuova.psd");

        Assert.Equal("gNuova", foto!.Id);
    }

    [Fact]
    public void Senza_nessuna_foto_non_si_scarica_niente()
    {
        Assert.Null(SyncFotoController.FotoDaScaricare(null, new List<ArticoliFoto>(), null, null));
        Assert.Null(SyncFotoController.FotoDaScaricare(null, new List<ArticoliFoto>(), "gNuova", ""));
    }

    /* ---- il caricamento ---- */

    [Fact]
    public void Il_nome_si_decide_prima_di_caricare_il_file_su_Olimpo_e_la_foto_non_entra_in_archivio()
    {
        string sorgente = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Controllers/SyncFotoController.cs")).Replace("\r", "");
        string upload = Tra(sorgente, "public async Task<IActionResult> updateFotoFromIndd(", "public static List<ArticoliFoto> FotoDaSpegnereAlCaricamento(");

        //TASK-dc0c0350: niente piu' rifiuto, il nome si calcola prima del caricamento su Olimpo, dopo l'impronta.
        int impronta = upload.IndexOf("md5 = Crypto.GetMD5HashFromFile(arrBytes);", StringComparison.Ordinal);
        int nome = upload.IndexOf("RegistroFotoArticolo.NomePerLaSolaLavorazione(", StringComparison.Ordinal);
        //Il caricamento vero e' la PostAsync: l'indirizzo /foto/uploadFoto si prepara prima dell'impronta.
        int olimpo = upload.IndexOf("await httpClient.PostAsync(uri, form);", StringComparison.Ordinal);
        Assert.True(impronta >= 0 && impronta < nome && nome < olimpo, "il nome si decide dopo l'impronta e prima del caricamento su Olimpo");
        Assert.DoesNotContain("MessaggioNomeGiaInArchivio", upload);
        //Olimpo, la foto e il meta prendono il nome deciso.
        Assert.Contains("FileName = nomeDelFile,", upload);
        Assert.Contains("form.Add(fileContent, \"file\", nomeDelFile);", upload);
        Assert.Contains("NomeReale = nomeDelFile,", upload);

        //Il ramo della foto del prodotto solo per la lavorazione non registra righe nell'archivio.
        string ramo = Tra(upload, "if (fotoSoloDelMeta)\n                        {", "else if (_file.uploadMethod == FileInddUploadMethod.RelativoAllaLavorazione)");
        Assert.DoesNotContain("PerLaSolaLavorazione", ramo);
        Assert.DoesNotContain("RegistraFoto(", ramo);
        Assert.DoesNotContain("ArticoliFotos", ramo);

        //Il meta porta l'impronta.
        Assert.Contains("hash = fotoSoloDelMeta ? md5 : null", upload);
    }

    /* ---- I20-1307: rinomina obbligatoria dal box ---- */

    [Fact]
    public void Dal_box_un_nome_libero_si_rinomina_comunque_col_numero_1()
    {
        var archivio = new List<ArticoliFoto> { Foto(1, "474050_1_T5.psd", "g1", "h1", true) };

        Assert.Equal("474050_nuova_soloLavorazione_1.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(archivio, NessunaCaricata, "474050_nuova.psd", "MD5NUOVO", sempre: true));
        //Senza la richiesta il nome libero resta com'e', come prima.
        Assert.Equal("474050_nuova.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(archivio, NessunaCaricata, "474050_nuova.psd", "MD5NUOVO"));
    }

    [Fact]
    public void Dal_box_un_nome_che_ha_gia_il_suffisso_resta_se_libero()
    {
        Assert.Equal("474050_1_T5_soloLavorazione_1.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(new List<ArticoliFoto>(), NessunaCaricata, "474050_1_T5_soloLavorazione_1.psd", "MD5NUOVO", sempre: true));
    }

    [Fact]
    public void Dal_box_lo_stesso_file_gia_rinominato_per_un_altra_lavorazione_ne_riprende_il_nome()
    {
        var caricate = new List<(string? nome, string? hash)> { ("474050_nuova_soloLavorazione_1.psd", "MD5ALTRO"), ("474050_nuova_soloLavorazione_2.psd", "MD5NUOVO") };

        Assert.Equal("474050_nuova_soloLavorazione_2.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(new List<ArticoliFoto>(), caricate, "474050_nuova.psd", "md5nuovo", sempre: true));
        //Un file diverso salta i numeri gia' usati.
        Assert.Equal("474050_nuova_soloLavorazione_3.psd", RegistroFotoArticolo.NomePerLaSolaLavorazione(new List<ArticoliFoto>(), caricate, "474050_nuova.psd", "MD5TERZO", sempre: true));
    }

    [Fact]
    public void Il_caricamento_passa_la_rinomina_obbligatoria_chiesta_dal_Plugin()
    {
        string upload = SorgenteDelCaricamento();

        Assert.Contains("RegistroFotoArticolo.NomePerLaSolaLavorazione(fotoDegliArticoli, FotoGiaCaricateSoloPerLavorazione(codiciList), _file.nomeFile!, md5, _file.rinominaSoloLavorazioneSempre);", upload);
    }

    /* ---- I20-1307: «Salva in archivio» dal Plugin ---- */

    [Fact]
    public void Salva_in_archivio_vale_solo_per_la_foto_del_prodotto_e_non_per_il_metodo_della_lavorazione()
    {
        string upload = SorgenteDelCaricamento();

        Assert.Contains("bool soloArchivio = _file.salvaInArchivioSenzaUso && _file.tipo == TipoFoto.Foto && _file.uploadMethod != FileInddUploadMethod.RelativoAllaLavorazione;", upload);
        //Non spegne le altre e, mantenuta e rinominata, nasce disattiva (selezioneNuovaFoto).
        //TASK-78558a49: anche «Non metterla come primaria» non spegne le altre.
        Assert.Contains("var nascita = Utility.Main.selezioneNuovaFoto(_file.archiviaSenzaSelezionare || soloArchivio || nonPrimaria);", upload);
        var (stato, attiva, spegne) = Istanta.Utility.Main.selezioneNuovaFoto(true);
        Assert.Equal((byte)StatoSelezioneFoto.NonSelezionata, stato);
        Assert.False(attiva);
        Assert.False(spegne);
    }

    [Fact]
    public void Salva_in_archivio_con_un_nome_nuovo_la_foto_nasce_disattiva_e_non_selezionata()
    {
        string archivio = Tra(SorgenteDelCaricamento(), "if (artFoto != null && _file.uploadMethod == FileInddUploadMethod.Sovrascrivi)", "this.ctx.SaveChanges();");

        //I due rami del nome nuovo (articolo con foto e senza) nascono come dice selezioneNuovaFoto.
        Assert.Equal(2, Occorrenze(archivio, "nuovaFoto.StatoSelezione = Utility.Main.selezioneNuovaFoto(soloArchivio).statoSelezione;"));
        Assert.Equal(2, Occorrenze(archivio, "nuovaFoto.Attiva = Utility.Main.selezioneNuovaFoto(soloArchivio).attiva;"));
        Assert.DoesNotContain("nuovaFoto.Attiva = true;", archivio);
        //Senza «Salva in archivio» resta come prima: primaria e attiva.
        var (stato, attiva, _) = Istanta.Utility.Main.selezioneNuovaFoto(false);
        Assert.Equal((byte)StatoSelezioneFoto.Primaria, stato);
        Assert.True(attiva);
    }

    [Fact]
    public void Salva_in_archivio_sovrascrivendo_cambia_il_file_e_lascia_la_foto_in_uso_o_no_come_prima()
    {
        string sovrascrivi = Tra(SorgenteDelCaricamento(), "if (artFoto != null && _file.uploadMethod == FileInddUploadMethod.Sovrascrivi)", "else if (_file.uploadMethod == FileInddUploadMethod.Mantieni)");

        //La data decide la foto in uso fra le attive: con «Salva in archivio» non si tocca
        //(TASK-78558a49: e nemmeno con «Non metterla come primaria»).
        Assert.Contains("if (!soloArchivio && !nonPrimaria)\n                                        {\n                                            foto.DataModifica = DateTime.Now;", sovrascrivi);
        Assert.Contains("foto.Hash = md5;", sovrascrivi);
        Assert.Contains("foto.GuidId = guidOlympo;", sovrascrivi);
        //Stato, selezione e ambito cambiano solo senza «Salva in archivio».
        string inUso = Tra(sovrascrivi, "if (!soloArchivio && !nonPrimaria)\n                                    {\n                                        artFoto.Attiva = true;", "TogliCopie(");
        Assert.Contains("artFoto.StatoSelezione = (byte)StatoSelezioneFoto.Primaria;", inUso);
        Assert.Contains("RimuoviDuplicatiRiassorbiti(", inUso);
    }

    [Fact]
    public void Salva_in_archivio_non_toglie_la_scelta_della_lavorazione()
    {
        string upload = SorgenteDelCaricamento();

        Assert.Contains("if (!soloArchivio)\n                            {\n                                await this.RimuoviFotoDaMeta(_file.codice, _file.tipo, _file.idLavorazione, _file.idRec, id_operazione);", upload);
    }

    [Fact]
    public void La_pagina_Archivio_non_chiede_Salva_in_archivio_e_resta_come_prima()
    {
        string archivioWeb = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/js/archivio.js"));

        Assert.DoesNotContain("salvaInArchivioSenzaUso", archivioWeb);
    }

    private static string SorgenteDelCaricamento()
    {
        string sorgente = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Controllers/SyncFotoController.cs")).Replace("\r", "");
        return Tra(sorgente, "public async Task<IActionResult> updateFotoFromIndd(", "public static List<ArticoliFoto> FotoDaSpegnereAlCaricamento(");
    }

    private static int Occorrenze(string testo, string cercato)
    {
        int n = 0;
        for (int i = testo.IndexOf(cercato, StringComparison.Ordinal); i >= 0; i = testo.IndexOf(cercato, i + cercato.Length, StringComparison.Ordinal))
        {
            n++;
        }
        return n;
    }

    private static string Tra(string testo, string inizio, string fine)
    {
        int da = testo.IndexOf(inizio, StringComparison.Ordinal);
        Assert.True(da >= 0, inizio);
        int a = testo.IndexOf(fine, da, StringComparison.Ordinal);
        Assert.True(a > da, fine);
        return testo.Substring(da, a - da);
    }
}
