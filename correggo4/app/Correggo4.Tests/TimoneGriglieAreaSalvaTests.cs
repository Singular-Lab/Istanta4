using System.Text.Json;
using Correggo4.Auth;
using Correggo4.Data;
using Correggo4.Models;
using Correggo4.Servizi;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-673: il SALVA del menabò avanzato accetta solo le griglie dell'area del volantino (qui l'area
/// A, dal titolo «…_TDM_A»), tranne quella che la pagina aveva gia': una pagina salvata prima delle
/// griglie per area la tiene finche' non se ne sceglie un'altra. Il piano che arriva al browser ha le
/// griglie dell'area da scegliere e tutte quelle a sistema per disegnare.
/// Si prova ServizioTimone sul database in memoria, come in TimoneSalvaConSospesiTests.
/// </summary>
public class TimoneGriglieAreaSalvaTests
{
    private const string Promo = "0673_26_A";

    private static Correggo4Context Contesto(string nomeDb) =>
        new(new DbContextOptionsBuilder<Correggo4Context>()
            .UseInMemoryDatabase(nomeDb)
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);

    private sealed record Prova(string Db, int IdVol, ServizioTimone.Chi Agenzia, ServizioTimone.Chi Marketing);

    /// <summary>Agenzia, Marketing e un volantino con una pagina e due box affiancati, 8001 e 8002.</summary>
    private static async Task<Prova> ProvaAsync()
    {
        string db = "correggo4-timone-griglie-area-" + Guid.NewGuid().ToString("N");
        using var ctx = Contesto(db);
        var agenzia = new Utenti
        {
            Nome = "Agenzia", Cognome = "Prova", Email = "agenzia@prova.local", Username = "agenzia-prova",
            Ruolo = Ruoli.CodiceAgenzia, Attivo = true, DataInserimento = DateTime.UtcNow
        };
        var marketing = new Utenti
        {
            Nome = "Marketing", Cognome = "Prova", Email = "marketing@prova.local", Username = "marketing-prova",
            Ruolo = Ruoli.CodiceGdo, TipoUtenteFico = ServizioTimone.TipoFicoMarketing, Attivo = true,
            DataInserimento = DateTime.UtcNow
        };
        ctx.Utentis.AddRange(agenzia, marketing);

        var oggi = DateTime.UtcNow.Date;
        var vol = new Volantini
        {
            Titolo = Promo + "_TDM_A", Classificazione = Promo, Status = 1, Margini = "0,0,0,0",
            DataValiditaInizio = oggi.AddDays(-2), DataValiditaFine = oggi.AddDays(12), DataScadenza = oggi.AddDays(6)
        };
        ctx.Volantinis.Add(vol);
        await ctx.SaveChangesAsync();

        var versione = new VolantiniVersioni { IdVol = vol.Id, Versione = 1, DataPubblicazione = DateTime.UtcNow };
        ctx.VolantiniVersionis.Add(versione);
        await ctx.SaveChangesAsync();
        var pagina = new VolantiniPagine
        {
            IdVol = vol.Id, IdVersione = versione.Id, Numero = 1, Versione = 1,
            Path = "pag1_v1", PathFisico = $"{Promo}/Volantino/pag1_v1", DataVersione = DateTime.UtcNow
        };
        ctx.VolantiniPagines.Add(pagina);
        await ctx.SaveChangesAsync();
        ctx.VolantiniPagineElementis.AddRange(
            new VolantiniPagineElementi
            {
                IdPagina = pagina.Id, LabelInd = "box1", Basecode = "8001", Contenuto = "",
                Larghezza = 100, Altezza = 100, PosizioneX = 0, PosizioneY = 0
            },
            new VolantiniPagineElementi
            {
                IdPagina = pagina.Id, LabelInd = "box2", Basecode = "8002", Contenuto = "",
                Larghezza = 100, Altezza = 100, PosizioneX = 100, PosizioneY = 0
            });
        await ctx.SaveChangesAsync();

        return new Prova(db, vol.Id,
            new ServizioTimone.Chi(agenzia.Id, agenzia.Ruolo, null, "Agenzia Prova"),
            new ServizioTimone.Chi(marketing.Id, marketing.Ruolo, marketing.TipoUtenteFico, "Marketing Prova"));
    }

    private static async Task ApriFinestraAsync(Prova p)
    {
        using var ctx = Contesto(p.Db);
        var e = await new ServizioTimone(ctx).SalvaFinestraAsync(p.Agenzia, Promo,
            DateTime.UtcNow.AddMinutes(-5), DateTime.UtcNow.AddHours(1));
        Assert.True(e.Ok, e.Messaggio);
    }

    /// <summary>Salva il piano con 8001 nella casella 1 e 8002 nella casella 2, con la griglia data.</summary>
    private static async Task<ServizioTimone.Esito> SalvaAsync(Prova p, ServizioTimone.Chi chi, string griglia)
    {
        using var ctx = Contesto(p.Db);
        var piano = await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
        var pagine = await ctx.TimonePagine.AsNoTracking().Where(x => x.IdTimone == piano.Id).ToListAsync();
        var voci = await ctx.TimoneVoci.AsNoTracking().Where(v => v.IdTimone == piano.Id)
            .OrderBy(v => v.Codice).ToListAsync();
        long idPagina = pagine.Single().Id;
        var salvate = new List<ServizioTimone.VoceSalvata>
        {
            new(voci[0].Id, idPagina, 1, ServizioTimone.VoceInPagina, null),
            new(voci[1].Id, idPagina, 2, ServizioTimone.VoceInPagina, null)
        };
        return await new ServizioTimone(ctx).SalvaAsync(chi, p.IdVol, piano.Revisione,
            pagine.Select(x => new ServizioTimone.PaginaSalvata(x.Id, griglia, null, null, null)).ToList(), salvate);
    }

    /// <summary>La griglia salvata della pagina, scritta direttamente: un piano salvato prima di IST-673.</summary>
    private static async Task GrigliaGiaSalvataAsync(Prova p, string griglia)
    {
        using var ctx = Contesto(p.Db);
        var piano = await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
        var pagina = await ctx.TimonePagine.SingleAsync(x => x.IdTimone == piano.Id);
        pagina.Griglia = griglia;
        await ctx.SaveChangesAsync();
    }

    private static async Task<string?> GrigliaSalvataAsync(Prova p)
    {
        using var ctx = Contesto(p.Db);
        var piano = await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
        return (await ctx.TimonePagine.AsNoTracking().SingleAsync(x => x.IdTimone == piano.Id)).Griglia;
    }

    [Fact]
    public async Task Una_griglia_dell_area_si_salva()
    {
        var p = await ProvaAsync();
        await ApriFinestraAsync(p);

        var esito = await SalvaAsync(p, p.Marketing, "6x4");

        Assert.True(esito.Ok, esito.Messaggio);
        Assert.Equal("6x4", await GrigliaSalvataAsync(p));
    }

    [Fact]
    public async Task Una_griglia_fuori_dall_area_appena_scelta_si_rifiuta()
    {
        var p = await ProvaAsync();
        await ApriFinestraAsync(p);

        var esito = await SalvaAsync(p, p.Marketing, "1x3");

        Assert.False(esito.Ok);
        Assert.Equal("griglia_non_ammessa", esito.Codice);
        Assert.Contains("2x3, 2x4, 3x3, 3x4, 4x4, 5x4, 6x4", esito.Messaggio);
        Assert.NotEqual("1x3", await GrigliaSalvataAsync(p));
    }

    [Fact]
    public async Task La_griglia_che_la_pagina_aveva_gia_resta_anche_se_fuori_dall_area()
    {
        var p = await ProvaAsync();
        await ApriFinestraAsync(p);
        await GrigliaGiaSalvataAsync(p, "1x3");

        var esito = await SalvaAsync(p, p.Marketing, "1x3");

        Assert.True(esito.Ok, esito.Messaggio);
        Assert.Equal("1x3", await GrigliaSalvataAsync(p));
    }

    [Fact]
    public async Task Il_piano_ha_le_griglie_dell_area_da_scegliere_e_tutte_per_disegnare()
    {
        var p = await ProvaAsync();
        await ApriFinestraAsync(p);

        using var ctx = Contesto(p.Db);
        var e = await new ServizioTimone(ctx).PianoAsync(p.Marketing, p.IdVol);
        Assert.True(e.Ok, e.Messaggio);
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(e.Dati));
        var ammesse = doc.RootElement.GetProperty("griglieAmmesse").EnumerateArray()
            .Select(g => g.GetProperty("nome").GetString()).ToArray();
        var tutte = doc.RootElement.GetProperty("griglieTutte").EnumerateArray()
            .Select(g => g.GetProperty("nome").GetString()).ToArray();
        Assert.Equal(new[] { "2x3", "2x4", "3x3", "3x4", "4x4", "5x4", "6x4" }, ammesse);
        Assert.Equal(GriglieFormato.Tutte.Select(g => g.Nome).ToArray(), tutte);
        Assert.Contains("1x3", tutte);
    }

    // ------------------------------------------------------------------ il browser (timone.js)

    private static string Timone() =>
        File.ReadAllText(Path.Combine(RadiceApplicazione(), "wwwroot", "js", "timone.js")).Replace("\r\n", "\n");

    private static string Funzione(string sorgente, string firma)
    {
        int inizio = sorgente.IndexOf(firma, StringComparison.Ordinal);
        Assert.True(inizio >= 0, $"«{firma}» non trovata in timone.js: il test va aggiornato");
        int fine = sorgente.IndexOf("\n    }\n", inizio, StringComparison.Ordinal);
        Assert.True(fine > inizio, $"fine di «{firma}» non trovata");
        return sorgente.Substring(inizio, fine - inizio);
    }

    [Fact]
    public void Nel_browser_la_griglia_di_una_pagina_si_cerca_fra_tutte()
    {
        string js = Timone();
        Assert.Contains("return grigliaPerNome(pagina.griglia);", Funzione(js, "function grigliaDi(pagina)"));
        Assert.Contains("(piano.griglieTutte || piano.griglieAmmesse || [])", Funzione(js, "function grigliaPerNome(nome)"));
        // la griglia di base (il pavimento) anche, nei due punti che la usano
        Assert.Equal(2, js.Split("var base = grigliaPerNome(pagina.grigliaBase);").Length - 1);
    }

    [Fact]
    public void Nel_browser_si_sceglie_solo_fra_le_griglie_dell_area()
    {
        string js = Timone();
        // la finestra della scelta, la piu' piccola che basta e la griglia indovinata dall'impaginato
        Assert.Contains("(piano.griglieAmmesse || []).forEach(function (g) {", js);
        Assert.Contains("return (piano.griglieAmmesse || []).filter(function (x) { return x.posti >= quante; })[0] || null;",
            Funzione(js, "function piuPiccolaCheBasta(quante)"));
        Assert.Contains("var amm = piano.griglieAmmesse || [];", Funzione(js, "function indovinaGriglia(perForma, quante)"));
        Assert.DoesNotContain("griglieTutte", Funzione(js, "function piuPiccolaCheBasta(quante)"));
    }

    private static string RadiceApplicazione()
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
        {
            string candidata = Path.Combine(d.FullName, "Correggo4");
            if (File.Exists(Path.Combine(candidata, "Correggo4.csproj")))
                return candidata;
        }
        throw new DirectoryNotFoundException("Cartella del progetto Correggo4 non trovata sopra " + AppContext.BaseDirectory);
    }
}
