using System.Text.RegularExpressions;
using Istanta.Models;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-56428659: articoli_foto si riempiva di righe con lo stesso guid_id. Olimpo deduplica per
/// MD5 e a un file gia' noto restituisce il guid esistente; SyncPacchettoFoto e gli upload lo
/// registravano comunque come foto nuova, e la scansione cercava l'MD5 in tutto l'archivio.
/// Regola: mai due righe con lo stesso guid sullo stesso articolo e nello stesso ambito di area e
/// canale. Fra articoli diversi e fra ambiti diversi lo stesso guid e' ammesso.
/// </summary>
public class RegistroFotoArticoloTests
{
    private static ArticoliFoto Foto(int id, long idArticolo, string guid, string? area = null, string? canale = null, string? hash = null) => new()
    {
        Id = id,
        IdArticolo = idArticolo,
        GuidId = guid,
        Area = area,
        Canale = canale,
        Hash = hash,
        NomeReale = "foto.jpg",
        PathFoto = "foto.jpg",
        DataModifica = DateTime.Now.AddDays(-id),
    };

    [Fact]
    public void Lo_stesso_guid_nello_stesso_ambito_e_gia_registrato()
    {
        var foto = new[] { Foto(1, 10, "G") };

        Assert.Same(foto[0], RegistroFotoArticolo.GiaRegistrata(foto, "G", null, null));
    }

    [Fact]
    public void Area_e_canale_null_o_vuoti_sono_lo_stesso_ambito_generale()
    {
        var foto = new[] { Foto(1, 10, "G", area: "", canale: null) };

        Assert.NotNull(RegistroFotoArticolo.GiaRegistrata(foto, "g", null, ""));
        Assert.NotNull(RegistroFotoArticolo.GiaRegistrata(foto, "G", "  ", null));
    }

    [Fact]
    public void Un_ambito_diverso_dello_stesso_articolo_non_e_un_duplicato()
    {
        var foto = new[] { Foto(1, 10, "G") };

        Assert.Null(RegistroFotoArticolo.GiaRegistrata(foto, "G", "TOSCANA", null));
        Assert.Null(RegistroFotoArticolo.GiaRegistrata(foto, "G", null, "IPER"));
    }

    [Fact]
    public void Un_guid_diverso_o_assente_non_e_un_duplicato()
    {
        var foto = new[] { Foto(1, 10, "G"), Foto(2, 10, "") };

        Assert.Null(RegistroFotoArticolo.GiaRegistrata(foto, "H", null, null));
        // Il segnaposto dell'import non ha guid: non e' mai un duplicato.
        Assert.Null(RegistroFotoArticolo.GiaRegistrata(foto, "", null, null));
    }

    [Fact]
    public void La_riga_esclusa_non_conta()
    {
        var foto = new[] { Foto(1, 10, "G", "TOSCANA") };

        Assert.Null(RegistroFotoArticolo.GiaRegistrata(foto, "G", "TOSCANA", null, foto[0]));
    }

    [Fact]
    public void Riusa_aggiorna_lo_stato_ma_non_nome_ne_ambito()
    {
        var esistente = Foto(1, 10, "G", "TOSCANA", hash: "vecchio");
        esistente.Attiva = false;
        esistente.StatoSelezione = 0;
        var nuova = Foto(0, 10, "G", "TOSCANA", hash: "nuovo");
        nuova.NomeReale = "altro_nome.jpg";
        nuova.Attiva = true;
        nuova.StatoSelezione = 1;

        var risultato = RegistroFotoArticolo.Riusa(esistente, nuova);

        Assert.Same(esistente, risultato);
        Assert.True(risultato.Attiva);
        Assert.Equal((byte)1, risultato.StatoSelezione);
        Assert.Equal("nuovo", risultato.Hash);
        Assert.Equal("foto.jpg", risultato.NomeReale);
        Assert.Equal("TOSCANA", risultato.Area);
    }

    [Fact]
    public void CopieDi_trova_solo_le_righe_dello_stesso_articolo_guid_e_ambito()
    {
        var tenuta = Foto(1, 10, "G");
        var fotoDellArticolo = new[]
        {
            tenuta,
            Foto(2, 10, "G"),            // copia
            Foto(3, 10, "g", area: ""), // copia: guid senza maiuscole, ambito generale
            Foto(4, 10, "G", "TOSCANA"), // altro ambito
            Foto(5, 10, "H"),            // altro guid
            Foto(6, 20, "G"),            // altro articolo
        };

        var copie = RegistroFotoArticolo.CopieDi(fotoDellArticolo, tenuta).Select(f => f.Id).ToList();

        Assert.Equal(new[] { 2, 3 }, copie);
    }

    [Fact]
    public void La_scansione_cerca_l_md5_solo_fra_le_foto_dell_articolo()
    {
        // Lo stesso file su un altro articolo non deve far risultare la foto come nuova:
        // si cerca fra le foto dell'articolo, senza badare alle maiuscole dell'hash.
        var fotoDellArticolo = new[] { Foto(1, 10, "G", hash: "ABCDEF"), Foto(2, 10, "H", hash: "123") };

        Assert.Same(fotoDellArticolo[0], RegistroFotoArticolo.ConMd5(fotoDellArticolo, "abcdef"));
        Assert.Null(RegistroFotoArticolo.ConMd5(fotoDellArticolo, "zzz"));
        Assert.Null(RegistroFotoArticolo.ConMd5(fotoDellArticolo, ""));
    }

    [Fact]
    public void SyncFoto_non_cerca_piu_l_md5_in_tutto_l_archivio_e_registra_passando_dalla_regola()
    {
        string sorgente = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Controllers/SyncFotoController.cs"));

        Assert.DoesNotContain("this.ctx.ArticoliFotos.Where(f => f.Hash == file.md5).FirstOrDefaultAsync()", sorgente);
        Assert.Contains("RegistroFotoArticolo.ConMd5(fotoDelNome, file.md5)", sorgente);

        // Le foto di updateFotoFromIndd e della propagazione passano da RegistraFoto; resta una sola
        // Add diretta su articolo.ArticoliFotos, quella di linkLogoBollo, preceduta dal suo controllo.
        Assert.True(Regex.Matches(sorgente, @"RegistraFoto\(articolo, nuovaFoto\)").Count >= 4);
        Assert.Single(Regex.Matches(sorgente, @"articolo\.ArticoliFotos\.Add\(nuovaFoto\)"));
        Assert.Contains("RegistroFotoArticolo.GiaRegistrata(articolo!.ArticoliFotos!, guidId, null, null)", sorgente);

        // SyncPacchettoFoto: prima di aggiungere guarda se l'articolo ha gia' quel guid.
        Assert.Contains("RegistroFotoArticolo.GiaRegistrata(fotoStessoGuid, f.Id, fotoIstanta.Area, fotoIstanta.Canale)", sorgente);
    }

    [Fact]
    public void Archivio_e_Correggo_registrano_passando_dalla_regola()
    {
        string archivio = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Controllers/ArchivioController.cs"));
        string fico = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Controllers/FicoProcessController.cs"));

        Assert.Contains("RegistroFotoArticolo.GiaRegistrata(articolo.ArticoliFotos!, guidOlympo, areaVal, canaleVal)", archivio);
        // La correzione da Correggo cerca il guid fra le foto dell'articolo, non in tutto l'archivio.
        Assert.DoesNotContain("this.ctx.ArticoliFotos.FirstOrDefault(f => f.GuidId == foto.guidid)", fico);
        Assert.Contains("RegistroFotoArticolo.GiaRegistrata(artItem!.ArticoliFotos!, foto.guidid, null, null)", fico);
    }
    /* ---- I20-1307: la foto in uso e' la piu' recente fra le attive ---- */

    private static ArticoliFoto FotoDelProdotto(int id, bool? attiva, int giorniFa, byte? stato = null, byte? tipo = 1) => new()
    {
        Id = id,
        IdArticolo = 10,
        GuidId = "G" + id,
        NomeReale = "foto" + id + ".psd",
        PathFoto = "foto" + id + ".psd",
        Attiva = attiva,
        StatoSelezione = stato,
        Tipo = tipo,
        DataModifica = new DateTime(2026, 12, 9).AddDays(-giorniFa),
    };

    [Fact]
    public void La_foto_in_uso_e_la_piu_recente_fra_le_attive_anche_se_una_disattiva_e_piu_recente()
    {
        //La foto salvata in archivio senza uso: disattiva, non selezionata, la piu' recente.
        var archiviata = FotoDelProdotto(1, false, 0, stato: 0);
        var inUso = FotoDelProdotto(2, true, 5, stato: 1);
        var vecchia = FotoDelProdotto(3, true, 30, stato: 1);

        Assert.Same(inUso, RegistroFotoArticolo.FotoInUso(new[] { archiviata, vecchia, inUso }));
    }

    [Fact]
    public void Lo_stato_di_selezione_non_conta_per_la_foto_in_uso()
    {
        //Spenta ma con lo stato primaria, come restano le foto spente da un caricamento.
        var spenta = FotoDelProdotto(1, false, 0, stato: 1);
        var importata = FotoDelProdotto(2, true, 3, stato: 2);

        Assert.Same(importata, RegistroFotoArticolo.FotoInUso(new[] { spenta, importata }));
    }

    [Fact]
    public void Le_foto_extra_e_un_articolo_senza_foto_attive_non_hanno_foto_in_uso()
    {
        var logo = FotoDelProdotto(1, true, 0, tipo: 3);
        var spenta = FotoDelProdotto(2, false, 1);

        Assert.Null(RegistroFotoArticolo.FotoInUso(new[] { logo, spenta }));
        Assert.Null(RegistroFotoArticolo.FotoInUso(null));
        //Una foto senza tipo e' una foto del prodotto.
        var senzaTipo = FotoDelProdotto(3, true, 2, tipo: null);
        Assert.Same(senzaTipo, RegistroFotoArticolo.FotoInUso(new[] { logo, spenta, senzaTipo }));
    }

    [Fact]
    public void La_Scheda_articolo_mostra_come_primaria_la_foto_in_uso()
    {
        string vista = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Views/Shared/_GestioneFoto.cshtml")).Replace("\r", "");

        Assert.Contains("var fotoPrimaria = Istanta.Models.RegistroFotoArticolo.FotoInUso(Model.Foto)\n        ?? Model.Foto.Where(", vista);
    }

    // ---- TASK-78558a49: «Non metterla come primaria» dalla Scheda articolo ----

    [Fact]
    public void La_foto_non_primaria_e_un_secondo_piu_vecchia_della_piu_recente_attiva_e_la_primaria_resta()
    {
        var inUso = FotoDelProdotto(1, true, 0);
        var vecchia = FotoDelProdotto(2, true, 5);
        //Una spenta piu' recente e un logo piu' recente non contano: non possono essere in uso.
        var spenta = FotoDelProdotto(3, false, -2);
        var logo = FotoDelProdotto(4, true, -3, tipo: 3);
        var nuova = FotoDelProdotto(5, true, 0);
        var adesso = new DateTime(2026, 12, 31, 11, 0, 0);
        var foto = new List<ArticoliFoto> { inUso, vecchia, spenta, logo, nuova };

        nuova.DataModifica = RegistroFotoArticolo.DataModificaNonPrimaria(foto, nuova, null, adesso);

        Assert.Equal(inUso.DataModifica!.Value.AddSeconds(-1), nuova.DataModifica);
        Assert.Same(inUso, RegistroFotoArticolo.FotoInUso(foto));
    }

    [Fact]
    public void Con_Seleziona_la_foto_non_primaria_diventa_quella_in_uso()
    {
        var inUso = FotoDelProdotto(1, true, 0);
        var nuova = FotoDelProdotto(2, true, 0);
        var foto = new List<ArticoliFoto> { inUso, nuova };
        nuova.DataModifica = RegistroFotoArticolo.DataModificaNonPrimaria(foto, nuova, null, DateTime.Now);
        Assert.Same(inUso, RegistroFotoArticolo.FotoInUso(foto));

        //SchedaArticolo/AggiornaPrimario porta la data ad adesso, e basta.
        nuova.DataModifica = DateTime.Now;

        Assert.Same(nuova, RegistroFotoArticolo.FotoInUso(foto));
    }

    [Fact]
    public void Senza_altre_foto_attive_la_foto_non_primaria_diventa_quella_in_uso()
    {
        var spenta = FotoDelProdotto(1, false, 0);
        var nuova = FotoDelProdotto(2, true, 3);
        var adesso = new DateTime(2026, 12, 31, 11, 0, 0);
        var foto = new List<ArticoliFoto> { spenta, nuova };

        nuova.DataModifica = RegistroFotoArticolo.DataModificaNonPrimaria(foto, nuova, null, adesso);

        Assert.Equal(adesso, nuova.DataModifica);
        Assert.Same(nuova, RegistroFotoArticolo.FotoInUso(foto));
        Assert.Equal(adesso, RegistroFotoArticolo.DataModificaNonPrimaria(null, null, null, adesso));
    }

    [Fact]
    public void La_riga_gia_in_uso_ricaricata_come_non_primaria_tiene_la_sua_data()
    {
        var inUso = FotoDelProdotto(1, true, 0);
        var altra = FotoDelProdotto(2, true, 4);
        var foto = new List<ArticoliFoto> { inUso, altra };
        var data = inUso.DataModifica;

        Assert.Equal(data, RegistroFotoArticolo.DataModificaNonPrimaria(foto, inUso, data, DateTime.Now));
    }

    [Fact]
    public void Il_caricamento_con_non_primaria_registra_la_data_e_lascia_l_omonima_com_era()
    {
        string controller = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Controllers/SyncFotoController.cs")).Replace("\r", "");
        string vista = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Views/Shared/_GestioneFoto.cshtml")).Replace("\r", "");

        Assert.Contains("bool nonPrimaria = _file.nonPrimaria && !soloArchivio && _file.tipo == TipoFoto.Foto && _file.uploadMethod != FileInddUploadMethod.RelativoAllaLavorazione;", controller);
        //Le due nascite di una foto con un nome nuovo.
        Assert.Equal(2, Regex.Matches(controller, Regex.Escape("result = nonPrimaria ? RegistraFotoNonPrimaria(articolo, nuovaFoto) : RegistraFoto(articolo, nuovaFoto);")).Count);
        Assert.Contains("registrata.DataModifica = RegistroFotoArticolo.DataModificaNonPrimaria(articolo.ArticoliFotos, registrata, dataDaTenere, DateTime.Now);", controller);
        //L'omonima sostituita: ne' la data ne' lo stato cambiano, come con «Salva in archivio».
        Assert.Equal(2, Regex.Matches(controller, Regex.Escape("if (!soloArchivio && !nonPrimaria)")).Count);
        Assert.Contains("id=\"nonPrimariaNuovaFotoArticolo\"", vista);
        Assert.Contains(">Non metterla come primaria</label>", vista);
    }
}
