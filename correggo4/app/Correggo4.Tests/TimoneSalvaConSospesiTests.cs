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
/// IST-619: il SALVA del menabò avanzato riesce sempre, anche con elementi in sospeso. Prima il
/// server rispondeva 409 «elementi_in_sospeso» e non salvava niente; adesso le referenze in sospeso
/// restano in sospeso nel piano salvato, e il browser, a salvataggio riuscito, avvisa «Hai dei
/// prodotti in sospeso!» senza fermare niente.
/// Il server si prova con ServizioTimone sul database in memoria, come in TimoneChiScriveTests;
/// l'avviso sta nel browser e si controlla sul sorgente di timone.js, come negli altri test del timone.
/// </summary>
public class TimoneSalvaConSospesiTests
{
    private const string Promo = "0619_26_B";

    private static Correggo4Context Contesto(string nomeDb) =>
        new(new DbContextOptionsBuilder<Correggo4Context>()
            .UseInMemoryDatabase(nomeDb)
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);

    private sealed record Prova(string Db, int IdVol, ServizioTimone.Chi Agenzia, ServizioTimone.Chi Marketing);

    /// <summary>Agenzia, Marketing e un volantino con una pagina e due box affiancati, 8001 e 8002.</summary>
    private static async Task<Prova> ProvaAsync()
    {
        string db = "correggo4-timone-sospesi-" + Guid.NewGuid().ToString("N");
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
            Titolo = "Volantino", Classificazione = Promo, Status = 1, Margini = "0,0,0,0",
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

    private static async Task ChiudiFinestraAsync(Prova p)
    {
        using var ctx = Contesto(p.Db);
        var e = await new ServizioTimone(ctx).ChiudiFinestraAsync(p.Agenzia, Promo);
        Assert.True(e.Ok, e.Messaggio);
    }

    /// <summary>
    /// Salva il piano con 8001 nella casella 1 e 8002 nella casella 2 della griglia 2x3, oppure,
    /// con «sospesaLaSeconda», con 8002 negli elementi in sospeso.
    /// </summary>
    private static async Task<ServizioTimone.Esito> SalvaAsync(Prova p, ServizioTimone.Chi chi, bool sospesaLaSeconda)
    {
        using var ctx = Contesto(p.Db);
        var piano = await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
        var pagine = await ctx.TimonePagine.AsNoTracking().Where(x => x.IdTimone == piano.Id).ToListAsync();
        var voci = await ctx.TimoneVoci.AsNoTracking().Where(v => v.IdTimone == piano.Id)
            .OrderBy(v => v.Codice).ToListAsync();
        Assert.Equal(new[] { "8001", "8002" }, voci.Select(v => v.Codice).ToArray());
        long idPagina = pagine.Single().Id;
        var salvate = new List<ServizioTimone.VoceSalvata>
        {
            new(voci[0].Id, idPagina, 1, ServizioTimone.VoceInPagina, null),
            sospesaLaSeconda
                ? new(voci[1].Id, null, null, ServizioTimone.VoceInSospeso, null)
                : new(voci[1].Id, idPagina, 2, ServizioTimone.VoceInPagina, null)
        };
        return await new ServizioTimone(ctx).SalvaAsync(chi, p.IdVol, piano.Revisione,
            pagine.Select(x => new ServizioTimone.PaginaSalvata(x.Id, "2x3", null, null, null)).ToList(), salvate);
    }

    /// <summary>Lo stato salvato di ogni referenza, per codice.</summary>
    private static async Task<Dictionary<string, short>> StatiSalvatiAsync(Prova p)
    {
        using var ctx = Contesto(p.Db);
        var piano = await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
        return await ctx.TimoneVoci.AsNoTracking().Where(v => v.IdTimone == piano.Id)
            .ToDictionaryAsync(v => v.Codice, v => v.Stato);
    }

    /// <summary>Quante referenze in sospeso dichiara il piano che il browser riceve riaprendo il timone.</summary>
    private static async Task<int> SospeseNelPianoAsync(Prova p, ServizioTimone.Chi chi)
    {
        using var ctx = Contesto(p.Db);
        var e = await new ServizioTimone(ctx).PianoAsync(chi, p.IdVol);
        Assert.True(e.Ok, e.Messaggio);
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(e.Dati));
        return doc.RootElement.GetProperty("quanteSospese").GetInt32();
    }

    [Fact]
    public async Task Il_Marketing_salva_anche_con_un_elemento_in_sospeso_che_resta_in_sospeso()
    {
        var p = await ProvaAsync();
        await ApriFinestraAsync(p);

        var esito = await SalvaAsync(p, p.Marketing, sospesaLaSeconda: true);

        Assert.True(esito.Ok, esito.Messaggio);
        Assert.NotEqual("elementi_in_sospeso", esito.Codice);
        var stati = await StatiSalvatiAsync(p);
        Assert.Equal(ServizioTimone.VoceInPagina, stati["8001"]);
        Assert.Equal(ServizioTimone.VoceInSospeso, stati["8002"]);
        // riaprendo il timone la referenza e' ancora negli elementi in sospeso
        Assert.Equal(1, await SospeseNelPianoAsync(p, p.Marketing));
    }

    [Fact]
    public async Task A_finestra_chiusa_l_Agenzia_ritrova_il_sospeso_e_salva_anche_lei()
    {
        var p = await ProvaAsync();
        await ApriFinestraAsync(p);
        Assert.True((await SalvaAsync(p, p.Marketing, sospesaLaSeconda: true)).Ok);
        await ChiudiFinestraAsync(p);

        // l'Agenzia apre il menabò avanzato e trova il prodotto lasciato in sospeso dal Marketing
        Assert.Equal(1, await SospeseNelPianoAsync(p, p.Agenzia));

        var esito = await SalvaAsync(p, p.Agenzia, sospesaLaSeconda: true);
        Assert.True(esito.Ok, esito.Messaggio);
        Assert.Equal(ServizioTimone.VoceInSospeso, (await StatiSalvatiAsync(p))["8002"]);
    }

    [Fact]
    public async Task Senza_elementi_in_sospeso_si_salva_come_prima()
    {
        var p = await ProvaAsync();
        await ApriFinestraAsync(p);

        var esito = await SalvaAsync(p, p.Marketing, sospesaLaSeconda: false);

        Assert.True(esito.Ok, esito.Messaggio);
        Assert.All((await StatiSalvatiAsync(p)).Values, s => Assert.Equal(ServizioTimone.VoceInPagina, s));
        Assert.Equal(0, await SospeseNelPianoAsync(p, p.Marketing));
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
    public void Dopo_un_SALVA_riuscito_compare_l_avviso_dei_prodotti_in_sospeso()
    {
        string salva = Funzione(Timone(), "function salva(");
        int riuscito = salva.IndexOf("salvato = JSON.stringify(r.dati);", StringComparison.Ordinal);
        int avviso = salva.IndexOf("avvisaSospesi();", StringComparison.Ordinal);
        Assert.True(riuscito >= 0, "il ramo del salvataggio riuscito c'e' ancora");
        Assert.True(avviso > riuscito, "l'avviso si da' solo dopo che il piano e' stato salvato");
        // il ramo del rifiuto non lo chiama: li' non si e' salvato niente
        Assert.DoesNotContain("avvisaSospesi", salva.Substring(0, riuscito));
    }

    [Fact]
    public void L_avviso_compare_solo_con_referenze_in_sospeso_e_non_ferma_niente()
    {
        string sorgente = Timone();
        string avvisa = Funzione(sorgente, "function avvisaSospesi(");
        Assert.Contains("if (n === 0) return;", avvisa);
        Assert.Contains("Hai dei prodotti in sospeso!", avvisa);
        Assert.Contains("rimetterlo in pagina", avvisa);
        Assert.Contains("fuori volantino", avvisa);
        Assert.Contains("eliminarlo", avvisa);
        // un solo bottone, che chiude: non e' una domanda e non annulla il salvataggio
        Assert.Contains("b.addEventListener('click', togliAvvisoSospesi);", avvisa);
        Assert.DoesNotContain("rifaiBozza", avvisa);

        string quante = Funzione(sorgente, "function quanteSospese(");
        Assert.Contains("v.stato === 3", quante);

        // ha un elemento suo: tim_messaggio lo toglie ogni ridisegno (pulisci)
        Assert.Contains("d.id = 'tim_avviso_sospesi';", avvisa);
        Assert.Contains("\n#tim_avviso_sospesi {", sorgente);
        // chiudendo il timone se ne va
        Assert.Contains("togliAvvisoSospesi();", Funzione(sorgente, "function chiudiDavvero("));
    }

    [Fact]
    public void Nessun_avviso_dice_piu_che_in_sospeso_non_si_salva()
    {
        string sorgente = Timone();
        Assert.DoesNotContain("vanno sistemati prima di poter salvare", sorgente);
        Assert.DoesNotContain("il timone non si puo\\' salvare", sorgente);
        // IST-617: togliendo una pagina le sue referenze vanno in sospeso, ma il SALVA non le aspetta
        Assert.DoesNotContain("prima di salvare va rimessa", sorgente);
        Assert.DoesNotContain("prima di salvare vanno rimesse", sorgente);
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
