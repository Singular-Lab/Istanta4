using System.Text.Json;
using Correggo4.Auth;
using Correggo4.Data;
using Correggo4.Models;
using Correggo4.Servizi;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-617: nel menabò avanzato di Coop le pagine si aggiungono (per gli elementi provvisori), si
/// tolgono e si spostano (per far tornare gli specchi). Si salvano con il SALVA del menabò, e salvate
/// dopo l'ultimo FATTO sono lavoro per l'Agenzia, da riportare a mano. Per gli altri clienti niente
/// cambia: il server non registra modifiche alle pagine.
/// ServizioTimone diretto sul database in memoria, con le transazioni ignorate, come TimoneChiScriveTests.
/// </summary>
public class TimonePagineMenaboTests
{
    private const string Promo = "0617_26_B";

    private static Correggo4Context Contesto(string nomeDb) =>
        new(new DbContextOptionsBuilder<Correggo4Context>()
            .UseInMemoryDatabase(nomeDb)
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);

    private static ServizioTimone Coop(Correggo4Context ctx) => new(ctx) { GestionePagine = true };
    private static ServizioTimone AltroCliente(Correggo4Context ctx) => new(ctx);

    private sealed record Prova(string Db, int IdVol, ServizioTimone.Chi Agenzia, ServizioTimone.Chi Marketing);

    /// <summary>Agenzia, Marketing e un volantino di due pagine 210x287: 8001 in pagina 1, 8002 in pagina 2.</summary>
    private static async Task<Prova> ProvaAsync()
    {
        string db = "correggo4-timone-pagine-" + Guid.NewGuid().ToString("N");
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
        VolantiniPagine Pagina(short n) => new()
        {
            IdVol = vol.Id, IdVersione = versione.Id, Numero = n, Versione = 1, Larghezza = 210, Altezza = 287,
            Path = $"pag{n}_v1", PathFisico = $"{Promo}/Volantino/pag{n}_v1", DataVersione = DateTime.UtcNow
        };
        var p1 = Pagina(1);
        var p2 = Pagina(2);
        ctx.VolantiniPagines.AddRange(p1, p2);
        await ctx.SaveChangesAsync();
        ctx.VolantiniPagineElementis.AddRange(
            new VolantiniPagineElementi
            {
                IdPagina = p1.Id, LabelInd = "box1", Basecode = "8001", Contenuto = "",
                Larghezza = 100, Altezza = 100, PosizioneX = 10, PosizioneY = 10
            },
            new VolantiniPagineElementi
            {
                IdPagina = p2.Id, LabelInd = "box2", Basecode = "8002", Contenuto = "",
                Larghezza = 100, Altezza = 100, PosizioneX = 10, PosizioneY = 10
            });
        await ctx.SaveChangesAsync();

        var prova = new Prova(db, vol.Id,
            new ServizioTimone.Chi(agenzia.Id, agenzia.Ruolo, null, "Agenzia Prova"),
            new ServizioTimone.Chi(marketing.Id, marketing.Ruolo, marketing.TipoUtenteFico, "Marketing Prova"));
        // la finestra del Marketing aperta: il piano si fotografa dall'impaginato
        var e = await new ServizioTimone(ctx).SalvaFinestraAsync(prova.Agenzia, Promo,
            DateTime.UtcNow.AddMinutes(-5), DateTime.UtcNow.AddHours(1));
        Assert.True(e.Ok, e.Messaggio);
        return prova;
    }

    private static async Task ChiudiFinestraAsync(Prova p)
    {
        using var ctx = Contesto(p.Db);
        var e = await new ServizioTimone(ctx).ChiudiFinestraAsync(p.Agenzia, Promo);
        Assert.True(e.Ok, e.Messaggio);
    }

    private sealed record Stato(VolantiniTimone Piano, List<VolantiniTimonePagine> Pagine, List<VolantiniTimoneVoci> Voci)
    {
        public VolantiniTimonePagine Pagina(short numero) => Pagine.Single(x => x.Numero == numero);
        public VolantiniTimoneVoci Voce(string codice) => Voci.Single(x => x.Codice == codice);
    }

    private static async Task<Stato> StatoAsync(Prova p)
    {
        using var ctx = Contesto(p.Db);
        var piano = await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
        return new Stato(piano,
            await ctx.TimonePagine.AsNoTracking().Where(x => x.IdTimone == piano.Id).ToListAsync(),
            await ctx.TimoneVoci.AsNoTracking().Where(x => x.IdTimone == piano.Id).ToListAsync());
    }

    /// <summary>Salva come farebbe il browser: le pagine e le voci date, il resto com'è.</summary>
    private static async Task<ServizioTimone.Esito> SalvaAsync(Prova p, ServizioTimone.Chi chi, bool coop,
        List<ServizioTimone.PaginaSalvata> pagine, List<ServizioTimone.VoceSalvata> voci,
        List<ServizioTimone.BloccoSalvato>? blocchi = null)
    {
        using var ctx = Contesto(p.Db);
        var piano = await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
        var servizio = coop ? Coop(ctx) : AltroCliente(ctx);
        return await servizio.SalvaAsync(chi, p.IdVol, piano.Revisione, pagine, voci, blocchi);
    }

    private static ServizioTimone.PaginaSalvata Pagina(VolantiniTimonePagine x, short ordine, bool attiva = true,
                                                       string? griglia = null) =>
        new(x.Id, griglia, ordine, attiva, null, x.Numero, false);

    private static ServizioTimone.VoceSalvata Voce(VolantiniTimoneVoci v, long? idPagina, short? posizione, short stato = 0) =>
        new(v.Id, idPagina, posizione, stato, null);

    private static async Task<ScambiTimone?> ScambiAsync(Prova p)
    {
        using var ctx = Contesto(p.Db);
        return await new ServizioTimone(ctx).ScambiPerPluginAsync(p.IdVol);
    }

    private static async Task<JsonElement> PianoAsync(Prova p, ServizioTimone.Chi chi, bool coop)
    {
        using var ctx = Contesto(p.Db);
        var e = await (coop ? Coop(ctx) : AltroCliente(ctx)).PianoAsync(chi, p.IdVol);
        Assert.True(e.Ok, e.Messaggio);
        return JsonDocument.Parse(JsonSerializer.Serialize(e.Dati)).RootElement.Clone();
    }

    [Fact]
    public async Task Una_pagina_aggiunta_con_una_referenza_si_salva_dopo_quella_scelta()
    {
        var p = await ProvaAsync();
        var s = await StatoAsync(p);
        var pag1 = s.Pagina(1);
        var pag2 = s.Pagina(2);

        // pagina nuova dopo la 1, con 8001: nel volantino nuovo la 2 diventa la terza
        var e = await SalvaAsync(p, p.Marketing, coop: true,
            new List<ServizioTimone.PaginaSalvata>
            {
                Pagina(pag1, 1), Pagina(pag2, 3),
                new(-1, "1x3", 2, true, null, 3, true)
            },
            new List<ServizioTimone.VoceSalvata> { Voce(s.Voce("8001"), -1, 1) });
        Assert.True(e.Ok, e.Messaggio);

        var dopo = await StatoAsync(p);
        var nuova = dopo.Pagina(3);
        Assert.True(nuova.Attiva);
        Assert.Equal(2, nuova.Ordine);
        Assert.Equal("1x3", nuova.Griglia);
        Assert.Equal(nuova.Id, dopo.Voce("8001").IdPaginaTimone);
        Assert.Equal(3, dopo.Pagina(2).Ordine);

        // al browser: la pagina aggiunta (il suo numero non è fra le pagine del volantino), con la
        // misura delle pagine del volantino
        var piano = await PianoAsync(p, p.Marketing, coop: true);
        Assert.True(piano.GetProperty("gestionePagine").GetBoolean());
        var inUscita = piano.GetProperty("pagine").EnumerateArray().Single(x => x.GetProperty("numero").GetInt32() == 3);
        Assert.True(inUscita.GetProperty("aggiunta").GetBoolean());
        Assert.False(piano.GetProperty("pagine").EnumerateArray()
            .Single(x => x.GetProperty("numero").GetInt32() == 1).GetProperty("aggiunta").GetBoolean());
        Assert.Equal(210m, inUscita.GetProperty("larghezza").GetDecimal());
        Assert.Equal(287m, inUscita.GetProperty("altezza").GetDecimal());
    }

    [Fact]
    public async Task La_referenza_in_una_pagina_aggiunta_arriva_al_Plugin_da_sistemare_a_mano()
    {
        var p = await ProvaAsync();
        var s = await StatoAsync(p);
        Assert.True((await SalvaAsync(p, p.Marketing, coop: true,
            new List<ServizioTimone.PaginaSalvata>
            {
                Pagina(s.Pagina(1), 1), Pagina(s.Pagina(2), 3),
                new(-1, "1x3", 2, true, null, 3, true)
            },
            new List<ServizioTimone.VoceSalvata> { Voce(s.Voce("8001"), -1, 1) })).Ok);
        await ChiudiFinestraAsync(p);

        var scambi = await ScambiAsync(p);
        Assert.NotNull(scambi);
        var riga = scambi!.Scambi.Single(x => x.Codice == "8001");
        Assert.Contains("pagina aggiunta nel menabò (dopo la pagina 1)", riga.DaSistemareAMano);
        Assert.True(scambi.AltreModifiche >= 1);
    }

    [Fact]
    public async Task Una_pagina_solo_spostata_rende_il_volantino_da_sistemare_dopo_la_finestra()
    {
        var p = await ProvaAsync();
        var s = await StatoAsync(p);
        // la 2 prima della 1, nessuna referenza toccata
        var e = await SalvaAsync(p, p.Marketing, coop: true,
            new List<ServizioTimone.PaginaSalvata> { Pagina(s.Pagina(1), 2), Pagina(s.Pagina(2), 1) },
            new List<ServizioTimone.VoceSalvata>());
        Assert.True(e.Ok, e.Messaggio);
        var dopo = await StatoAsync(p);
        Assert.Equal(2, dopo.Pagina(1).Ordine);
        Assert.Equal(1, dopo.Pagina(2).Ordine);
        Assert.All(dopo.Voci, v => Assert.Null(v.DataModifica));

        await ChiudiFinestraAsync(p);
        var scambi = await ScambiAsync(p);
        Assert.NotNull(scambi);
        Assert.Empty(scambi!.Scambi);
        // due pagine scambiate: una sola è spostata, l'altra resta al suo posto rispetto all'altra
        Assert.Equal(1, scambi.AltreModifiche);
        using var ctx = Contesto(p.Db);
        Assert.Contains(p.IdVol, await new ServizioTimone(ctx).VolantiniDaSistemareAsync(p.Agenzia, p.IdVol));
    }

    [Fact]
    public async Task Dopo_il_FATTO_le_pagine_gia_spostate_non_contano_piu()
    {
        var p = await ProvaAsync();
        var s = await StatoAsync(p);
        Assert.True((await SalvaAsync(p, p.Marketing, coop: true,
            new List<ServizioTimone.PaginaSalvata> { Pagina(s.Pagina(1), 2), Pagina(s.Pagina(2), 1) },
            new List<ServizioTimone.VoceSalvata>())).Ok);
        await ChiudiFinestraAsync(p);
        await Task.Delay(20);
        using (var ctx = Contesto(p.Db))
            Assert.True((await new ServizioTimone(ctx).SistematoAsync(p.Agenzia, p.IdVol)).Ok);

        Assert.Null(await ScambiAsync(p));
        using var ctx2 = Contesto(p.Db);
        Assert.Empty(await new ServizioTimone(ctx2).VolantiniDaSistemareAsync(p.Agenzia, p.IdVol));
    }

    /// <summary>
    /// Il limite voluto (nessuna colonna nuova nel database): non si sa QUANDO una pagina è cambiata.
    /// Dopo il FATTO, un salvataggio nuovo del Marketing fa tornare a contare le pagine diverse
    /// dall'impaginato, anche se l'Agenzia le aveva già sistemate.
    /// </summary>
    [Fact]
    public async Task Dopo_il_FATTO_un_salvataggio_nuovo_fa_tornare_le_pagine()
    {
        var p = await ProvaAsync();
        var s = await StatoAsync(p);
        var scambiate = new List<ServizioTimone.PaginaSalvata> { Pagina(s.Pagina(1), 2), Pagina(s.Pagina(2), 1) };
        Assert.True((await SalvaAsync(p, p.Marketing, coop: true, scambiate, new List<ServizioTimone.VoceSalvata>())).Ok);
        await ChiudiFinestraAsync(p);
        await Task.Delay(20);
        using (var ctx = Contesto(p.Db))
            Assert.True((await new ServizioTimone(ctx).SistematoAsync(p.Agenzia, p.IdVol)).Ok);
        Assert.Null(await ScambiAsync(p));

        // la finestra si riapre, il Marketing risalva senza toccare le pagine, la finestra si richiude
        await Task.Delay(20);
        using (var ctx = Contesto(p.Db))
            Assert.True((await new ServizioTimone(ctx).SalvaFinestraAsync(p.Agenzia, Promo,
                DateTime.UtcNow.AddMinutes(-5), DateTime.UtcNow.AddHours(1))).Ok);
        Assert.True((await SalvaAsync(p, p.Marketing, coop: true, scambiate, new List<ServizioTimone.VoceSalvata>())).Ok);
        await ChiudiFinestraAsync(p);
        var scambi = await ScambiAsync(p);
        Assert.NotNull(scambi);
        Assert.Equal(1, scambi!.AltreModifiche);
    }

    /// <summary>Una pagina aggiunta in fondo, vuota: il suo posto e il suo numero coincidono, ma resta lavoro.</summary>
    [Fact]
    public async Task Una_pagina_aggiunta_in_fondo_e_vuota_e_lavoro_per_l_Agenzia()
    {
        var p = await ProvaAsync();
        var s = await StatoAsync(p);
        Assert.True((await SalvaAsync(p, p.Marketing, coop: true,
            new List<ServizioTimone.PaginaSalvata>
            {
                Pagina(s.Pagina(1), 1), Pagina(s.Pagina(2), 2),
                new(-1, null, 3, true, null, 3, true)
            },
            new List<ServizioTimone.VoceSalvata>())).Ok);
        await ChiudiFinestraAsync(p);

        var scambi = await ScambiAsync(p);
        Assert.NotNull(scambi);
        Assert.Equal(1, scambi!.AltreModifiche);
        using var ctx = Contesto(p.Db);
        Assert.Contains(p.IdVol, await new ServizioTimone(ctx).VolantiniDaSistemareAsync(p.Agenzia, p.IdVol));
    }

    [Fact]
    public async Task Una_pagina_tolta_non_tiene_referenze_e_perde_le_caselle_bloccate()
    {
        var p = await ProvaAsync();
        var s = await StatoAsync(p);
        // prima una casella bloccata in pagina 1
        Assert.True((await SalvaAsync(p, p.Marketing, coop: true,
            new List<ServizioTimone.PaginaSalvata> { Pagina(s.Pagina(1), 1, griglia: "2x3"), Pagina(s.Pagina(2), 2) },
            new List<ServizioTimone.VoceSalvata> { Voce(s.Voce("8001"), s.Pagina(1).Id, 1) },
            new List<ServizioTimone.BloccoSalvato> { new(s.Pagina(1).Id, 2) })).Ok);

        // tolta con la referenza ancora dentro: rifiutato
        var conReferenza = await SalvaAsync(p, p.Marketing, coop: true,
            new List<ServizioTimone.PaginaSalvata> { Pagina(s.Pagina(1), 999, attiva: false, griglia: "2x3"), Pagina(s.Pagina(2), 1) },
            new List<ServizioTimone.VoceSalvata>());
        Assert.False(conReferenza.Ok);
        Assert.Equal("pagina_tolta_con_referenze", conReferenza.Codice);

        // con la referenza spostata in pagina 2 si salva, e la casella bloccata se ne va con la pagina
        var spostata = await SalvaAsync(p, p.Marketing, coop: true,
            new List<ServizioTimone.PaginaSalvata> { Pagina(s.Pagina(1), 999, attiva: false, griglia: "2x3"), Pagina(s.Pagina(2), 1, griglia: "2x3") },
            new List<ServizioTimone.VoceSalvata> { Voce(s.Voce("8001"), s.Pagina(2).Id, 2) });
        Assert.True(spostata.Ok, spostata.Messaggio);
        var dopo = await StatoAsync(p);
        Assert.False(dopo.Pagina(1).Attiva);
        using var ctx = Contesto(p.Db);
        Assert.Empty(await ctx.TimoneBlocchi.Where(b => b.IdTimone == dopo.Piano.Id).ToListAsync());
    }

    [Fact]
    public async Task Due_pagine_attive_con_lo_stesso_posto_non_si_salvano()
    {
        var p = await ProvaAsync();
        var s = await StatoAsync(p);
        var e = await SalvaAsync(p, p.Marketing, coop: true,
            new List<ServizioTimone.PaginaSalvata> { Pagina(s.Pagina(1), 1), Pagina(s.Pagina(2), 1) },
            new List<ServizioTimone.VoceSalvata>());
        Assert.False(e.Ok);
        Assert.Equal("ordine_non_valido", e.Codice);
    }

    [Fact]
    public async Task Per_gli_altri_clienti_le_pagine_non_cambiano()
    {
        var p = await ProvaAsync();
        var s = await StatoAsync(p);

        // una pagina aggiunta: rifiutata
        var aggiunta = await SalvaAsync(p, p.Marketing, coop: false,
            new List<ServizioTimone.PaginaSalvata>
            {
                Pagina(s.Pagina(1), 1), Pagina(s.Pagina(2), 3),
                new(-1, "1x3", 2, true, null, 3, true)
            },
            new List<ServizioTimone.VoceSalvata>());
        Assert.False(aggiunta.Ok);
        Assert.Equal("pagine_non_gestite", aggiunta.Codice);

        // ordine e pagina tolta: il salvataggio riesce ma le pagine restano come sono
        var e = await SalvaAsync(p, p.Marketing, coop: false,
            new List<ServizioTimone.PaginaSalvata> { Pagina(s.Pagina(1), 2, attiva: false), Pagina(s.Pagina(2), 1) },
            new List<ServizioTimone.VoceSalvata>());
        Assert.True(e.Ok, e.Messaggio);
        var dopo = await StatoAsync(p);
        Assert.True(dopo.Pagina(1).Attiva);
        Assert.Equal(1, dopo.Pagina(1).Ordine);
        Assert.Equal(2, dopo.Pagina(2).Ordine);

        Assert.False((await PianoAsync(p, p.Marketing, coop: false)).GetProperty("gestionePagine").GetBoolean());
    }

    [Fact]
    public void Le_pagine_cambiate_si_contano_come_nel_report()
    {
        var vere = new HashSet<short> { 1, 2, 3, 4 };
        (short, short, bool) P(short numero, short ordine, bool attiva = true) => (numero, ordine, attiva);

        // come l'impaginato
        Assert.Equal(0, ServizioTimone.PagineCambiate(new[] { P(1, 1), P(2, 2), P(3, 3), P(4, 4) }, vere));
        // la 2 tolta: le altre scalano, non sono spostate
        Assert.Equal(1, ServizioTimone.PagineCambiate(new[] { P(1, 1), P(2, 999, false), P(3, 2), P(4, 3) }, vere));
        // una pagina aggiunta dopo la 1: le altre scalano
        Assert.Equal(1, ServizioTimone.PagineCambiate(new[] { P(1, 1), P(5, 2), P(2, 3), P(3, 4), P(4, 5) }, vere));
        // la 4 portata dopo la 1: spostata solo lei
        Assert.Equal(1, ServizioTimone.PagineCambiate(new[] { P(1, 1), P(4, 2), P(2, 3), P(3, 4) }, vere));
        // una pagina aggiunta e poi tolta: non c'è più niente da fare
        Assert.Equal(0, ServizioTimone.PagineCambiate(new[] { P(1, 1), P(2, 2), P(3, 3), P(4, 4), P(5, 999, false) }, vere));
    }

    [Theory]
    [InlineData("CoopFi", true)]
    [InlineData(" coopfi ", true)]
    [InlineData("Conad", false)]
    [InlineData(null, false)]
    public void La_gestione_delle_pagine_si_accende_solo_per_Coop(string? nomeGdo, bool accesa)
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Fico:NomeGdo"] = nomeGdo })
            .Build();
        using var ctx = Contesto("correggo4-timone-pagine-config-" + Guid.NewGuid().ToString("N"));
        Assert.Equal(accesa, new ServizioTimone(ctx, config).GestionePagine);
    }
}

/// <summary>
/// IST-617: la parte del browser. Il menabò avanzato sta in wwwroot/js/timone.js: si controlla il
/// sorgente, come negli altri test del timone.
/// </summary>
public class TimonePagineMenaboBrowserTests
{
    private static string Timone() =>
        File.ReadAllText(Path.Combine(RadiceApplicazione(), "wwwroot", "js", "timone.js")).Replace("\r\n", "\n");

    private static string Funzione(string sorgente, string firma)
    {
        int inizio = sorgente.IndexOf(firma, StringComparison.Ordinal);
        Assert.True(inizio >= 0, $"«{firma}» non trovata in timone.js: il test va aggiornato");
        int fine = sorgente.IndexOf("\n    }\n", inizio, StringComparison.Ordinal);
        int fineGlobale = sorgente.IndexOf("\n}\n", inizio, StringComparison.Ordinal);
        if (fine < 0 || (fineGlobale >= 0 && fineGlobale < fine)) fine = fineGlobale;
        Assert.True(fine > inizio, $"fine di «{firma}» non trovata");
        return sorgente.Substring(inizio, fine - inizio);
    }

    private static string RadiceApplicazione()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "Correggo4", "Correggo4.csproj")))
            dir = dir.Parent;
        Assert.NotNull(dir);
        return Path.Combine(dir!.FullName, "Correggo4");
    }

    [Fact]
    public void Il_pannello_delle_pagine_si_accende_solo_con_la_gestione_delle_pagine()
    {
        string js = Timone();
        Assert.Contains("return !!(piano && piano.esiste === true && piano.gestionePagine === true);",
                        Funzione(js, "function gestionePagine()"));
        string pannello = Funzione(js, "function disegnaPannelloPagine()");
        Assert.Contains("var gp = aperto && gestionePagine();", pannello);
        Assert.Contains("document.body.classList.toggle('tim_gp', gp);", pannello);
        // il pannello dell'editor si nasconde solo a menabò aperto e con le pagine gestite
        Assert.Contains("body.tim_on.tim_gp .pannello_pagine, body.tim_on.tim_gp #riapriPagine { display: none !important; }", js);
    }

    [Fact]
    public void Aggiungere_togliere_e_spostare_lo_puo_solo_chi_scrive()
    {
        string js = Timone();
        string pannello = Funzione(js, "function disegnaPannelloPagine()");
        Assert.Contains("document.getElementById('tim_pp_agg').style.display = puo ? '' : 'none';", pannello);
        Assert.Contains("document.getElementById('tim_pp_tog').style.display = puo ? '' : 'none';", pannello);
        Assert.Contains("(puo ? ' draggable=\"true\"' : '')", pannello);
        foreach (var firma in new[] { "function aggiungiPagina()", "function togliPagina(p)", "function rimettiPagina(p)",
                                      "function spostaPagina(p, dest, primaDi)" })
            Assert.Contains("piano.puoScrivere !== true) return;", Funzione(js, firma));
    }

    [Fact]
    public void Togliendo_una_pagina_le_referenze_vanno_negli_elementi_sospesi()
    {
        string js = Timone();
        string togli = Funzione(js, "function togliPagina(p)");
        Assert.Contains("negli elementi sospesi", togli);
        Assert.Contains("domanda('Togliere la pagina ' + posto + '?'", togli);

        string davvero = Funzione(js, "function togliDavvero(p, posto, quante)");
        Assert.Contains("v.stato = 3;", davvero);
        Assert.Contains("v.idPagina = null;", davvero);
        Assert.Contains("piano.blocchi = (piano.blocchi || []).filter(function (b) { return b.idPagina !== p.id; });", davvero);
        // una pagina aggiunta mai salvata sparisce, una del volantino resta tolta
        Assert.Contains("if (p.aggiunta && p.id < 0) {", davvero);
        Assert.Contains("p.attiva = false;", davvero);
    }

    [Fact]
    public void La_pagina_aggiunta_va_al_server_con_l_id_provvisorio_e_il_suo_numero()
    {
        string js = Timone();
        string aggiungi = Funzione(js, "function aggiungiPagina()");
        Assert.Contains("id = Math.min(id, p.id - 1);", aggiungi);
        Assert.Contains("numero = Math.max(numero, p.numero + 1);", aggiungi);
        Assert.Contains("ordine.splice(i + 1, 0, nuova);", aggiungi);
        Assert.Contains("numero: p.numero, aggiunta: p.aggiunta === true };", Funzione(js, "function salva()"));
    }

    [Fact]
    public void Una_pagina_e_spostata_solo_se_esce_dall_ordine_di_prima()
    {
        string js = Timone();
        Assert.Contains("if (!piano || piano.gestionePagine !== true) return fuori;", Funzione(js, "function rpModifichePagine(piano)"));
        Assert.Contains("if (numeri[j] < n && lung[j] + 1 > lung[i])", Funzione(js, "function rpSequenzaPiuLunga(numeri)"));
        // per gli altri clienti le pagine restano per numero
        Assert.Contains("return tutte.slice().sort(function (a, b) { return a.numero - b.numero; });",
                        Funzione(js, "function rpPagineInOrdine(piano)"));
    }

    [Fact]
    public void Una_pagina_aggiunta_ha_il_suo_foglio_e_nel_report_non_ha_un_prima()
    {
        string js = Timone();
        string fogli = Funzione(js, "function sistemaFogliAggiunti()");
        Assert.Contains("f.className = 'foglio tim_aggiunta';", fogli);
        Assert.Contains("if (aperto) { vaiA(ultimaVera); return; }", fogli);
        Assert.Contains("Pagina aggiunta nel menab&ograve; avanzato: nell\\'impaginato non c\\'era", Funzione(js, "function rpAnteprima(p, numero)"));
    }
}
