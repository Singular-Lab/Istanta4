using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Istanta.Models;
using Istanta.Utility;
using IstantaLib;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-1288: la Scheda articolo scrive sotto la primaria una riga "nome.ext (nascosta)" per ogni foto del
/// prodotto che non mostra, ne' come primaria ne' fra le altre foto non selezionate. Una riga per nome,
/// sempre visibile e fuori dal numero del pulsante "Altre foto non selezionate".
/// </summary>
public class FotoNascosteTests
{
    private static readonly DateTime Oggi = new DateTime(2026, 11, 30, 10, 0, 0);
    private static int prossimoId = 1;

    private static ArticoliFoto Foto(string nome, int giorniFa, TipoFoto? tipo = TipoFoto.Foto, string? area = null) => new ArticoliFoto
    {
        Id = prossimoId++,
        IdArticolo = 474050,
        NomeReale = nome,
        GuidId = Guid.NewGuid().ToString(),
        PathFoto = nome,
        Tipo = tipo.HasValue ? (byte)tipo.Value : null,
        Area = area,
        DataInserimento = Oggi.AddDays(-giorniFa),
        DataModifica = Oggi.AddDays(-giorniFa),
    };

    [Fact]
    public void Il_jpg_accanto_alla_primaria_psd_e_nascosto()
    {
        var primaria = Foto("474050_1_T5.psd", 0);
        var jpg = Foto("474050_1_T5.jpg", 3);

        var nomi = FotoNascoste.Nomi(new[] { primaria, jpg }, primaria, new List<ArticoliFoto?>());

        Assert.Equal(new[] { "474050_1_T5.jpg" }, nomi);
        Assert.Equal("474050_1_T5.jpg (nascosta)", FotoNascoste.Riga(nomi[0]));
    }

    [Fact]
    public void La_versione_piu_vecchia_di_un_altra_foto_e_nascosta_e_quella_mostrata_no()
    {
        var primaria = Foto("474050_1_T5.psd", 0);
        var psd = Foto("474050_2_T5.psd", 2);
        var tif = Foto("474050_2_T5.tif", 5);

        var nomi = FotoNascoste.Nomi(new[] { primaria, psd, tif }, primaria, new List<ArticoliFoto?> { psd });

        Assert.Equal(new[] { "474050_2_T5.tif" }, nomi);
    }

    [Fact]
    public void La_stessa_foto_per_un_altra_area_non_si_ripete()
    {
        var primaria = Foto("474050_1_T5.psd", 0);
        var perAreaB = Foto("474050_1_T5.psd", 4, area: "B");
        var maiuscole = Foto("474050_1_T5.PSD", 6, area: "B1");

        Assert.Empty(FotoNascoste.Nomi(new[] { primaria, perAreaB, maiuscole }, primaria, new List<ArticoliFoto?>()));
    }

    [Fact]
    public void Due_record_con_lo_stesso_nome_danno_una_riga_sola_dalla_piu_recente()
    {
        var primaria = Foto("474050_1_T5.psd", 0);
        var jpgVecchio = Foto("474050_1_T5.jpg", 9, area: "A");
        var png = Foto("474050_1_T5.png", 1);
        var jpgRecente = Foto("474050_1_T5.jpg", 2);

        var nomi = FotoNascoste.Nomi(new[] { primaria, jpgVecchio, png, jpgRecente }, primaria, new List<ArticoliFoto?>());

        Assert.Equal(new[] { "474050_1_T5.png", "474050_1_T5.jpg" }, nomi);
    }

    [Fact]
    public void Loghi_bollini_e_foto_extra_non_sono_foto_nascoste()
    {
        var primaria = Foto("474050_1_T5.psd", 0);
        var tutte = new[]
        {
            primaria,
            Foto("Logo_FiorFiore.ai", 1, TipoFoto.Logo),
            Foto("bollino.ai", 1, TipoFoto.Bollino),
            Foto("ambientata.jpg", 1, TipoFoto.Ambientata),
        };

        Assert.Empty(FotoNascoste.Nomi(tutte, primaria, new List<ArticoliFoto?>()));
    }

    [Fact]
    public void Una_foto_senza_tipo_conta_come_foto_del_prodotto()
    {
        //Come per la primaria della scheda (EliminazioneFoto.EFotoDelProdotto); fra le altre foto non compare.
        var primaria = Foto("474050_1_T5.psd", 0);
        var senzaTipo = Foto("474050_vecchia.jpg", 30, tipo: null);

        Assert.Equal(new[] { "474050_vecchia.jpg" }, FotoNascoste.Nomi(new[] { primaria, senzaTipo }, primaria, new List<ArticoliFoto?>()));
    }

    [Fact]
    public void Senza_primaria_nessuna_riga()
    {
        Assert.Empty(FotoNascoste.Nomi(new[] { Foto("x.jpg", 1) }, null, null));
        Assert.Empty(FotoNascoste.Nomi(null, null, null));
    }

    [Fact]
    public void La_vista_scrive_le_righe_sotto_la_primaria_fuori_dalla_tendina_e_dal_conteggio()
    {
        string vista = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Views/Shared/_GestioneFoto.cshtml")).Replace("\r", "");

        Assert.Contains("var fotoNascoste = Istanta.Utility.FotoNascoste.Nomi(Model.Foto, fotoPrimaria, altreFotoArticolo);", vista);
        int righe = vista.IndexOf("@Istanta.Utility.FotoNascoste.Riga(nomeNascosta)", StringComparison.Ordinal);
        int primaria = vista.IndexOf("<h6 class=\"mt-2\">Primaria selezionata</h6>", StringComparison.Ordinal);
        int tendina = vista.IndexOf("<div class=\"collapse mt-2\" id=\"altreFotoArticolo\">", StringComparison.Ordinal);
        Assert.True(primaria > 0 && righe > primaria, "le righe stanno sotto la primaria");
        Assert.True(tendina > righe, "le righe stanno fuori dalla tendina delle altre foto");
        //Il pulsante conta solo le foto che si possono selezionare.
        Assert.Contains("Altre foto non selezionate (@altreFotoArticolo.Count)", vista);
        //Le righe non dipendono dalla presenza delle altre foto.
        Assert.True(vista.IndexOf("@if (fotoNascoste.Count > 0)", StringComparison.Ordinal) < vista.IndexOf("@if (altreFotoArticolo.Count > 0)", StringComparison.Ordinal));
    }
}
