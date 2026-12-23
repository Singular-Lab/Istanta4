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
/// IST-623: nel menabò avanzato di Coop il bordo fra una referenza allargata e la vicina alle stesse
/// righe si trascina a scatti di un quarto di casella, e la vicina si allarga o si stringe di altrettanto.
/// Caselle e posti non cambiano; nessuna delle due va sotto mezza casella. Il bordo si salva solo per
/// Coop, in un file per piano e non nel database (timone-bordi/&lt;id&gt;.json, qui in una cartella
/// temporanea), rende cambiate tutte e due le referenze e arriva al Plugin nei rettangoli degli scambi. Con lui
/// arrivano annulla e rifai un passo, che stanno tutti nel browser (controllati sul sorgente di timone.js).
/// </summary>
public class TimoneBordoSpostatoTests
{
    // ------------------------------------------------------------------ la regola dei bordi

    private static readonly Griglia G3x3 = GriglieFormato.Trova("3x3")!;
    private static readonly Griglia G4x4 = GriglieFormato.Trova("4x4")!;

    private static ServizioTimone.VoceConBordi V(long id, int posizione, int colonne = 1, int righe = 1,
                                                 decimal sinistro = 0m, decimal destro = 0m,
                                                 decimal sopra = 0m, decimal sotto = 0m) =>
        new(id, posizione, colonne, righe, sinistro, destro, sopra, sotto);

    private static ServizioTimone.BordiDellaVoce B(decimal sinistro = 0m, decimal destro = 0m,
                                                   decimal sopra = 0m, decimal sotto = 0m) =>
        new(sinistro, destro, sopra, sotto);

    [Fact]
    public void Il_succo_allargato_e_la_cheesecake_a_meta_riga_ciascuno()
    {
        // ultima riga della 3x3: il succo sulle caselle 7 e 8, la cheesecake nella 9
        var sp = ServizioTimone.Spostamenti(G3x3, new[] { V(1, 7, colonne: 2, destro: -0.5m), V(2, 9) });
        Assert.Equal(new ServizioTimone.SpostamentoBordi(0m, -0.5m), sp[1]);
        Assert.Equal(new ServizioTimone.SpostamentoBordi(-0.5m, 0m), sp[2]);
    }

    [Fact]
    public void Nessuno_sotto_mezza_casella()
    {
        // la cheesecake resterebbe larga un quarto: il bordo torna sulla casella
        var troppo = ServizioTimone.BordiValidi(G3x3, new[] { V(1, 7, colonne: 2, destro: 0.75m), V(2, 9) });
        Assert.Equal(B(), troppo[1]);
        // mezza casella si', per tutte e due le parti
        Assert.Equal(B(destro: 0.5m), ServizioTimone.BordiValidi(G3x3, new[] { V(1, 7, colonne: 2, destro: 0.5m), V(2, 9) })[1]);
        Assert.Equal(B(destro: -1.5m), ServizioTimone.BordiValidi(G3x3, new[] { V(1, 7, colonne: 2, destro: -1.5m), V(2, 9) })[1]);
        Assert.Equal(B(), ServizioTimone.BordiValidi(G3x3, new[] { V(1, 7, colonne: 2, destro: -1.75m), V(2, 9) })[1]);
    }

    [Fact]
    public void Solo_una_referenza_allargata_sposta_il_bordo()
    {
        var validi = ServizioTimone.BordiValidi(G3x3, new[] { V(1, 8), V(2, 9, sinistro: -0.5m) });
        Assert.Equal(B(), validi[2]);
    }

    [Fact]
    public void Senza_una_vicina_alle_stesse_righe_il_bordo_torna_sulla_casella()
    {
        // allargata sulle righe 2 e 3, accanto una referenza alta una riga sola
        var righeDiverse = ServizioTimone.BordiValidi(G3x3, new[] { V(1, 4, colonne: 2, righe: 2, destro: -0.5m), V(2, 6) });
        Assert.Equal(B(), righeDiverse[1]);
        // accanto non c'e' nessuno
        var sola = ServizioTimone.BordiValidi(G3x3, new[] { V(1, 7, colonne: 2, destro: -0.5m) });
        Assert.Equal(B(), sola[1]);
        // al bordo della griglia non c'e' una vicina
        var bordoPagina = ServizioTimone.BordiValidi(G3x3, new[] { V(1, 8, colonne: 2, destro: -0.5m), V(2, 7) });
        Assert.Equal(B(), bordoPagina[1]);
    }

    [Fact]
    public void Il_bordo_va_a_scatti_di_un_quarto()
    {
        Assert.Equal(0.25m, ServizioTimone.ArrotondaBordo(0.3m));
        Assert.Equal(-0.5m, ServizioTimone.ArrotondaBordo(-0.45m));
        Assert.Equal(0m, ServizioTimone.ArrotondaBordo(null));
        Assert.Equal(0m, ServizioTimone.ArrotondaBordo(40m));
    }

    [Fact]
    public void Un_bordo_condiviso_scritto_da_tutte_e_due_vale_quello_di_sinistra()
    {
        var validi = ServizioTimone.BordiValidi(G4x4, new[]
        {
            V(1, 1, colonne: 2, destro: 0.25m), V(2, 3, colonne: 2, sinistro: -0.25m)
        });
        Assert.Equal(B(destro: 0.25m), validi[1]);
        Assert.Equal(B(), validi[2]);
    }

    [Fact]
    public void In_verticale_si_sposta_il_bordo_di_una_referenza_alta_due_righe()
    {
        // prima colonna della 3x3: la referenza sulle righe 1 e 2, la vicina sotto nella riga 3
        var sp = ServizioTimone.Spostamenti(G3x3, new[] { V(1, 1, righe: 2, sotto: -0.5m), V(2, 7) });
        Assert.Equal(new ServizioTimone.SpostamentoBordi(0m, 0m, 0m, -0.5m), sp[1]);
        Assert.Equal(new ServizioTimone.SpostamentoBordi(0m, 0m, -0.5m, 0m), sp[2]);
        // e verso l'alto, dalla referenza sulle righe 2 e 3 alla vicina sopra
        var su = ServizioTimone.BordiValidi(G3x3, new[] { V(1, 4, righe: 2, sopra: 0.25m), V(2, 1) });
        Assert.Equal(B(sopra: 0.25m), su[1]);
    }

    [Fact]
    public void Larga_due_e_alta_una_in_verticale_resta_ferma()
    {
        var validi = ServizioTimone.BordiValidi(G3x3, new[] { V(1, 1, colonne: 2, sotto: -0.5m), V(2, 4, colonne: 2) });
        Assert.Equal(B(), validi[1]);
    }

    [Fact]
    public void In_verticale_serve_una_vicina_alle_stesse_colonne_e_mezza_casella_almeno()
    {
        // sotto c'e' una referenza larga due: colonne diverse
        Assert.Equal(B(), ServizioTimone.BordiValidi(G3x3, new[] { V(1, 1, righe: 2, sotto: -0.5m), V(2, 7, colonne: 2) })[1]);
        // la vicina sotto resterebbe alta un quarto
        Assert.Equal(B(), ServizioTimone.BordiValidi(G3x3, new[] { V(1, 1, righe: 2, sotto: 0.75m), V(2, 7) })[1]);
        // una 2x2 sposta il bordo laterale e quello sotto, ognuno verso la sua vicina
        var g = ServizioTimone.BordiValidi(G3x3, new[]
        {
            V(1, 1, colonne: 2, righe: 2, destro: -0.5m, sotto: -0.5m), V(2, 3, righe: 2), V(3, 7, colonne: 2)
        });
        Assert.Equal(B(destro: -0.5m, sotto: -0.5m), g[1]);
    }

    [Fact]
    public void La_casella_della_pagina_ridisegnata_segue_il_bordo_anche_in_verticale()
    {
        // riquadro 0..200 x 0..300 in una 4x4: una casella e' alta 75
        var box = new List<ServizioTimone.Rettangolo> { new(0m, 0m, 200m, 300m) };
        var r = ServizioTimone.CasellaNellaPagina(G4x4, 1, 1, 2, box, 0m, null, 0m, 0m, 0m, -0.5m);
        Assert.Equal(0m, r!.Y1);
        Assert.Equal(112.5m, r.Y2);
        var sotto = ServizioTimone.CasellaNellaPagina(G4x4, 9, 1, 1, box, 0m, null, 0m, 0m, -0.5m, 0m);
        Assert.Equal(112.5m, sotto!.Y1);
        Assert.Equal(225m, sotto.Y2);
    }

    [Fact]
    public void La_casella_della_pagina_ridisegnata_segue_il_bordo()
    {
        // riquadro 0..200 x 0..300 in una 4x4: una casella e' larga 50
        var box = new List<ServizioTimone.Rettangolo> { new(0m, 0m, 200m, 300m) };
        var r = ServizioTimone.CasellaNellaPagina(G4x4, 1, 3, 1, box, 0m, null, 0m, -1m);
        Assert.NotNull(r);
        Assert.Equal(0m, r!.X1);
        Assert.Equal(100m, r.X2);
        var vicina = ServizioTimone.CasellaNellaPagina(G4x4, 4, 1, 1, box, 0m, null, -1m, 0m);
        Assert.Equal(100m, vicina!.X1);
        Assert.Equal(200m, vicina.X2);
    }

    // ------------------------------------------------------------------ il salvataggio e il Plugin

    private const string Promo = "0623_26_B";

    private static Correggo4Context Contesto(string nomeDb) =>
        new(new DbContextOptionsBuilder<Correggo4Context>()
            .UseInMemoryDatabase(nomeDb)
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);

    private sealed record Prova(string Db, string Cartella, int IdVol, ServizioTimone.Chi Agenzia, ServizioTimone.Chi Marketing);

    /// <summary>Il servizio con la cartella dei bordi della prova; Coop = gestione delle pagine accesa.</summary>
    private static ServizioTimone Servizio(Correggo4Context ctx, Prova p, bool coop) =>
        new(ctx) { GestionePagine = coop, CartellaBordi = p.Cartella };

    private static async Task<VolantiniTimone> PianoDbAsync(Prova p)
    {
        using var ctx = Contesto(p.Db);
        return await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
    }

    private static async Task<string> FileBordiAsync(Prova p) =>
        Path.Combine(p.Cartella, (await PianoDbAsync(p)).Id + ".json");

    /// <summary>Un volantino di una pagina 210x287 con tre box in una riga: 8001, 8002 e 8003, larghi 60.</summary>
    private static async Task<Prova> ProvaAsync()
    {
        string db = "correggo4-timone-bordi-" + Guid.NewGuid().ToString("N");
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
            IdVol = vol.Id, IdVersione = versione.Id, Numero = 1, Versione = 1, Larghezza = 210, Altezza = 287,
            Path = "pag1_v1", PathFisico = $"{Promo}/Volantino/pag1_v1", DataVersione = DateTime.UtcNow
        };
        ctx.VolantiniPagines.Add(pagina);
        await ctx.SaveChangesAsync();
        VolantiniPagineElementi Box(string codice, decimal x) => new()
        {
            IdPagina = pagina.Id, LabelInd = "box" + codice, Basecode = codice, Contenuto = "",
            Larghezza = 60, Altezza = 80, PosizioneX = x, PosizioneY = 10
        };
        ctx.VolantiniPagineElementis.AddRange(Box("8001", 0), Box("8002", 70), Box("8003", 140));
        await ctx.SaveChangesAsync();

        string cartella = Path.Combine(Path.GetTempPath(), "correggo4-test-bordi", Guid.NewGuid().ToString("N"));
        var prova = new Prova(db, cartella, vol.Id,
            new ServizioTimone.Chi(agenzia.Id, agenzia.Ruolo, null, "Agenzia Prova"),
            new ServizioTimone.Chi(marketing.Id, marketing.Ruolo, marketing.TipoUtenteFico, "Marketing Prova"));
        var e = await new ServizioTimone(ctx).SalvaFinestraAsync(prova.Agenzia, Promo,
            DateTime.UtcNow.AddMinutes(-5), DateTime.UtcNow.AddHours(1));
        Assert.True(e.Ok, e.Messaggio);
        return prova;
    }

    private static async Task<(VolantiniTimonePagine Pagina, List<VolantiniTimoneVoci> Voci)> StatoAsync(Prova p)
    {
        using var ctx = Contesto(p.Db);
        var piano = await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
        return (await ctx.TimonePagine.AsNoTracking().SingleAsync(x => x.IdTimone == piano.Id),
                await ctx.TimoneVoci.AsNoTracking().Where(x => x.IdTimone == piano.Id).ToListAsync());
    }

    /// <summary>
    /// Il Marketing allarga 8001 sulle caselle 1 e 2 della 3x3, manda 8002 in sospeso e porta il bordo
    /// destro di 8001 a <paramref name="bordo"/> verso 8003, che resta nella casella 3.
    /// </summary>
    private static async Task<ServizioTimone.Esito> SalvaBordoAsync(Prova p, bool coop, decimal bordo)
    {
        var (pagina, voci) = await StatoAsync(p);
        VolantiniTimoneVoci Voce(string c) => voci.Single(v => v.Codice == c);
        using var ctx = Contesto(p.Db);
        var piano = await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
        return await Servizio(ctx, p, coop).SalvaAsync(p.Marketing, p.IdVol, piano.Revisione,
            new List<ServizioTimone.PaginaSalvata> { new(pagina.Id, "3x3", null, null, null) },
            new List<ServizioTimone.VoceSalvata>
            {
                new(Voce("8001").Id, pagina.Id, 1, 0, null, 2, 1, default, 0m, bordo),
                new(Voce("8002").Id, null, null, ServizioTimone.VoceInSospeso, null),
                new(Voce("8003").Id, pagina.Id, 3, 0, null, 1, 1, default, 0m, 0m)
            });
    }

    private static async Task<JsonElement> PianoAsync(Prova p, bool coop)
    {
        using var ctx = Contesto(p.Db);
        var e = await Servizio(ctx, p, coop).PianoAsync(p.Marketing, p.IdVol);
        Assert.True(e.Ok, e.Messaggio);
        return JsonDocument.Parse(JsonSerializer.Serialize(e.Dati)).RootElement.Clone();
    }

    private static decimal BordoDi(JsonElement piano, string codice, string campo) => piano.GetProperty("voci")
        .EnumerateArray().Single(v => v.GetProperty("codice").GetString() == codice).GetProperty(campo).GetDecimal();

    [Fact]
    public async Task Coop_salva_il_bordo_nel_file_e_anche_la_vicina_risulta_cambiata()
    {
        var p = await ProvaAsync();
        var prima = (await StatoAsync(p)).Voci.Single(v => v.Codice == "8003").DataModifica;

        var e = await SalvaBordoAsync(p, coop: true, bordo: -0.5m);
        Assert.True(e.Ok, e.Messaggio);

        // il bordo sta nel file del piano, scritto con la revisione appena salvata
        string file = await FileBordiAsync(p);
        Assert.True(File.Exists(file), "il file dei bordi c'e'");
        Assert.False(File.Exists(file + ".tmp"), "il file provvisorio e' andato al suo posto");
        var scritto = JsonDocument.Parse(File.ReadAllText(file)).RootElement;
        Assert.Equal((await PianoDbAsync(p)).Revisione, scritto.GetProperty("revisione").GetInt32());
        var piano = await PianoAsync(p, coop: true);
        Assert.Equal(-0.5m, BordoDi(piano, "8001", "bordoDestro"));
        Assert.Equal(0m, BordoDi(piano, "8003", "bordoSinistro"));

        // la cheesecake non si e' mossa di casella, ma il suo bordo si': il Report Correggo la deve portare
        var cheesecake = (await StatoAsync(p)).Voci.Single(v => v.Codice == "8003");
        Assert.NotNull(cheesecake.DataModifica);
        Assert.NotEqual(prima, cheesecake.DataModifica);
    }

    [Fact]
    public async Task Coop_salva_anche_il_bordo_sotto()
    {
        var p = await ProvaAsync();
        var (pagina, voci) = await StatoAsync(p);
        VolantiniTimoneVoci Voce(string c) => voci.Single(v => v.Codice == c);
        ServizioTimone.Esito e;
        using (var ctx = Contesto(p.Db))
        {
            var piano = await ctx.Timoni.AsNoTracking().SingleAsync(t => t.IdVol == p.IdVol);
            // 8001 alta due righe nella prima colonna, 8003 sotto di lei, 8002 in sospeso
            e = await Servizio(ctx, p, coop: true).SalvaAsync(p.Marketing, p.IdVol, piano.Revisione,
                new List<ServizioTimone.PaginaSalvata> { new(pagina.Id, "3x3", null, null, null) },
                new List<ServizioTimone.VoceSalvata>
                {
                    new(Voce("8001").Id, pagina.Id, 1, 0, null, 1, 2, default, 0m, 0m, 0m, -0.5m),
                    new(Voce("8002").Id, null, null, ServizioTimone.VoceInSospeso, null),
                    new(Voce("8003").Id, pagina.Id, 7, 0, null, 1, 1, default, 0m, 0m, 0m, 0m)
                });
        }
        Assert.True(e.Ok, e.Messaggio);
        var dopo = await PianoAsync(p, coop: true);
        Assert.Equal(-0.5m, BordoDi(dopo, "8001", "bordoSotto"));
        Assert.Equal(0m, BordoDi(dopo, "8003", "bordoSopra"));
        Assert.NotNull((await StatoAsync(p)).Voci.Single(v => v.Codice == "8003").DataModifica);
    }

    [Fact]
    public async Task Un_bordo_oltre_la_mezza_casella_non_si_salva()
    {
        var p = await ProvaAsync();
        var e = await SalvaBordoAsync(p, coop: true, bordo: 0.75m);
        Assert.True(e.Ok, e.Messaggio);
        Assert.False(File.Exists(await FileBordiAsync(p)), "senza bordi validi il file non c'e'");
        Assert.Equal(0m, BordoDi(await PianoAsync(p, coop: true), "8001", "bordoDestro"));
    }

    [Fact]
    public async Task Rimesso_il_bordo_sulla_casella_il_file_si_cancella()
    {
        var p = await ProvaAsync();
        Assert.True((await SalvaBordoAsync(p, coop: true, bordo: -0.5m)).Ok);
        Assert.True(File.Exists(await FileBordiAsync(p)));
        Assert.True((await SalvaBordoAsync(p, coop: true, bordo: 0m)).Ok);
        Assert.False(File.Exists(await FileBordiAsync(p)));
    }

    [Fact]
    public async Task Per_gli_altri_clienti_il_bordo_non_si_salva()
    {
        var p = await ProvaAsync();
        var e = await SalvaBordoAsync(p, coop: false, bordo: -0.5m);
        Assert.True(e.Ok, e.Messaggio);
        Assert.False(Directory.Exists(p.Cartella) && Directory.EnumerateFiles(p.Cartella).Any(),
            "per gli altri clienti non si scrive nessun file");
        Assert.Equal(0m, BordoDi(await PianoAsync(p, coop: false), "8001", "bordoDestro"));
    }

    [Fact]
    public async Task Il_piano_al_browser_porta_i_bordi_solo_per_Coop()
    {
        var p = await ProvaAsync();
        Assert.True((await SalvaBordoAsync(p, coop: true, bordo: -0.5m)).Ok);

        var coop = await PianoAsync(p, coop: true);
        Assert.True(coop.GetProperty("bordiSpostabili").GetBoolean());
        Assert.Equal(-0.5m, BordoDi(coop, "8001", "bordoDestro"));
        var altro = await PianoAsync(p, coop: false);
        Assert.False(altro.GetProperty("bordiSpostabili").GetBoolean());
        Assert.Equal(0m, BordoDi(altro, "8001", "bordoDestro"));
    }

    [Fact]
    public async Task Un_file_rovinato_o_di_un_altro_salvataggio_rimette_i_bordi_sulle_caselle()
    {
        var p = await ProvaAsync();
        Assert.True((await SalvaBordoAsync(p, coop: true, bordo: -0.5m)).Ok);
        string file = await FileBordiAsync(p);
        string giusto = File.ReadAllText(file);

        // di un'altra revisione: e' rimasto da un salvataggio che non e' andato a buon fine
        File.WriteAllText(file, giusto.Replace($"\"revisione\": {(await PianoDbAsync(p)).Revisione}", "\"revisione\": 999"));
        Assert.Equal(0m, BordoDi(await PianoAsync(p, coop: true), "8001", "bordoDestro"));

        // rovinato: non si legge, e il menabo' si apre lo stesso
        File.WriteAllText(file, "{ non e' json");
        Assert.Equal(0m, BordoDi(await PianoAsync(p, coop: true), "8001", "bordoDestro"));

        // scritto prima del bordo verticale, senza sopra e sotto: si legge lo stesso
        File.WriteAllText(file, System.Text.RegularExpressions.Regex.Replace(giusto, @",\s*""(sopra|sotto)"":\s*[-0-9.]+", ""));
        Assert.DoesNotContain("sopra", File.ReadAllText(file));
        Assert.Equal(-0.5m, BordoDi(await PianoAsync(p, coop: true), "8001", "bordoDestro"));

        // senza cartella (servizio creato a mano): nessun bordo, nessun errore
        using var ctx = Contesto(p.Db);
        var e = await new ServizioTimone(ctx) { GestionePagine = true }.PianoAsync(p.Marketing, p.IdVol);
        Assert.True(e.Ok, e.Messaggio);
    }

    [Fact]
    public void La_cartella_dei_bordi_sta_sotto_quella_dei_volantini()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Storage:VolantiniPath"] = "/volantini" })
            .Build();
        Assert.Equal(Path.Combine("/volantini", "timone-bordi"), ServizioTimone.CartellaBordiDa(config));
        Assert.Equal(Path.Combine("/volantini", "timone-bordi"), new ServizioTimone(Contesto("bordi-cartella"), config).CartellaBordi);
    }

    [Fact]
    public async Task Al_Plugin_arrivano_le_due_referenze_a_meta_riga()
    {
        var p = await ProvaAsync();
        Assert.True((await SalvaBordoAsync(p, coop: true, bordo: -0.5m)).Ok);
        using (var ctx = Contesto(p.Db))
            Assert.True((await new ServizioTimone(ctx).ChiudiFinestraAsync(p.Agenzia, Promo)).Ok);

        ScambiTimone? scambi;
        using (var ctx = Contesto(p.Db))
            scambi = await Servizio(ctx, p, coop: false).ScambiPerPluginAsync(p.IdVol);
        Assert.NotNull(scambi);

        /* Pagina come nell'impaginato (tre box in una riga, griglia 3x3). Il riquadro va da 0 al margine
           destro, 201.6: una casella e' larga 67.2, mezza 33.6. 8001 prende i box 1 e 2 (0..130) col
           bordo destro indietro di mezza casella; 8003 il box 3 (140..200) col bordo sinistro indietro
           di altrettanto. Lo spazio fra i due box resta quello dell'impaginato. */
        var succo = scambi!.Scambi.Single(s => s.Codice == "8001");
        var cheesecake = scambi.Scambi.Single(s => s.Codice == "8003");
        Assert.Null(succo.DaSistemareAMano);
        Assert.Null(cheesecake.DaSistemareAMano);
        Assert.Equal(new[] { 10m, 0m, 90m, 96.4m }, succo.BoundsDestinazione);
        Assert.Equal(new[] { 10m, 106.4m, 90m, 200m }, cheesecake.BoundsDestinazione);
    }

    [Fact]
    public void Il_database_non_cambia()
    {
        // l'utente non vuole toccare il database: niente colonne nuove sulle voci del timone
        Assert.Null(typeof(VolantiniTimoneVoci).GetProperty("BordoSinistro"));
        Assert.Null(typeof(VolantiniTimoneVoci).GetProperty("BordoDestro"));
        Assert.Empty(Directory.GetFiles(Path.Combine(RadiceApplicazione(), "Migrations"), "*Bordi*"));
    }

    // ------------------------------------------------------------------ il menabò nel browser

    private static string Timone() =>
        File.ReadAllText(Path.Combine(RadiceApplicazione(), "wwwroot", "js", "timone.js")).Replace("\r\n", "\n");

    private static string Funzione(string sorgente, string firma, string chiusura = "\n    }\n")
    {
        int inizio = sorgente.IndexOf(firma, StringComparison.Ordinal);
        Assert.True(inizio >= 0, $"«{firma}» non trovata in timone.js: il test va aggiornato");
        int fine = sorgente.IndexOf(chiusura, inizio, StringComparison.Ordinal);
        Assert.True(fine > inizio, $"fine di «{firma}» non trovata");
        return sorgente.Substring(inizio, fine - inizio);
    }

    [Fact]
    public void Il_menabo_usa_la_stessa_regola_del_server()
    {
        string s = Timone();
        Assert.Contains("var PASSO_BORDO = 0.25, LARGHEZZA_MINIMA_BORDO = 0.5;", s);
        string inRiga = Funzione(s, "function bordiInRiga(", "\n}\n");
        Assert.Contains("if ((v.colonne || 1) < 2) return;", inRiga);
        Assert.Contains("< LARGHEZZA_MINIMA_BORDO", inRiga);
        // il verticale e' la stessa regola sulla griglia girata, come in ServizioTimone.Bordi
        string validi = Funzione(s, "function bordiValidi(", "\n}\n");
        Assert.Contains("bordiTrasposti(pagina, voci)", validi);
        string trasposti = Funzione(s, "function bordiTrasposti(", "\n}\n");
        Assert.Contains("colonne: v.righe || 1, righe: v.colonne || 1", trasposti);
        Assert.Contains("bordoSinistro: v.bordoSopra, bordoDestro: v.bordoSotto", trasposti);
        // le caselle e la preview DOPO si disegnano con i bordi
        Assert.Contains("rettangoloConBordi(rettangoloDi(r, pagina, v.posizione, v.colonne, v.righe), r, pagina, bordiPagina[v.id])", Funzione(s, "function disegna() {"));
        Assert.Contains("var bordiPagina = conGriglia ? spostamentiBordi(pagina, dentro) : {};", Funzione(s, "function rpAnteprima("));
    }

    [Fact]
    public void Il_bordo_si_trascina_solo_per_Coop_e_per_chi_puo_scrivere()
    {
        string f = Funzione(Timone(), "function disegnaManiglieBordo(");
        Assert.Contains("if (!bordiSpostabili() || piano.puoScrivere !== true) return;", f);
        // laterali solo sulle larghe almeno 2, sopra e sotto solo sulle alte almeno 2
        Assert.Contains("if (((l.asse === 'x' ? v.colonne : v.righe) || 1) < 2) return;", f);
        Assert.Contains("{ asse: 'y', lato: 1, nome: 'sotto', campo: 'bordoSotto', campoVicina: 'bordoSopra' }", Timone());
        Assert.Contains("piano.bordiSpostabili === true", Funzione(Timone(), "function bordiSpostabili() {"));
    }

    [Fact]
    public void Il_bordo_segue_il_mouse_dentro_i_limiti_e_si_aggancia_al_rilascio()
    {
        string s = Timone();
        // i limiti si calcolano alla pressione: l'ultimo quarto che la regola tiene, nei due versi
        int giu = s.IndexOf("document.addEventListener('pointerdown'", StringComparison.Ordinal);
        Assert.True(giu >= 0);
        string pressione = s.Substring(giu, s.IndexOf("function provaBordo(", giu, StringComparison.Ordinal) - giu);
        Assert.Contains("provaBordo(bordoInCorso, bordoInCorso.minimo - PASSO_BORDO)", pressione);
        Assert.Contains("provaBordo(bordoInCorso, bordoInCorso.massimo + PASSO_BORDO)", pressione);
        // mentre si trascina niente scatti: il valore del mouse, fermato ai limiti
        int inizio = s.IndexOf("document.addEventListener('pointermove'", StringComparison.Ordinal);
        Assert.True(inizio >= 0, "il trascinamento del bordo segue il mouse");
        string f = s.Substring(inizio, s.IndexOf("function fineBordo(", inizio, StringComparison.Ordinal) - inizio);
        Assert.Contains("grezzo = Math.max(b.minimo, Math.min(b.massimo, grezzo));", f);
        Assert.Contains("s1[x.id === b.voce.id ? b.chiave : b.opposta] = grezzo;", f);
        // al rilascio si aggancia al quarto ed entra nella bozza come le altre modifiche
        string fine = Funzione(s, "function fineBordo(");
        Assert.Contains("b.valore = arrotondaBordo(b.grezzo);", fine);
        Assert.Contains("segnaModifica();", fine);
        Assert.Contains("b.vicina[b.campoVicina] = 0;", fine);
    }

    [Fact]
    public void Il_bordo_torna_sulla_casella_quando_la_referenza_si_sposta_o_cambia_misura()
    {
        string s = Timone();
        string segna = Funzione(s, "function segnaModifica() {");
        Assert.True(segna.IndexOf("sistemaBordi(fotoCorrente);", StringComparison.Ordinal)
                    < segna.IndexOf("fotoCorrente = piano ? JSON.stringify(piano) : null;", StringComparison.Ordinal),
            "il bordo si sistema prima della fotografia della bozza");
        string sistema = Funzione(s, "function sistemaBordi(");
        Assert.Contains("o.idPagina !== v.idPagina || o.posizione !== v.posizione", sistema);
        Assert.Contains("(o.colonne || 1) !== (v.colonne || 1) || (o.righe || 1) !== (v.righe || 1)", sistema);
        Assert.Contains("gv !== pg.griglia", sistema);
        Assert.Contains("bordiValidi(p, dentro)", sistema);
        Assert.Contains("v.bordoSopra = 0; v.bordoSotto = 0;", sistema);
        Assert.Contains("v.bordoSopra = b[v.id].su; v.bordoSotto = b[v.id].giu;", sistema);
    }

    [Fact]
    public void Il_salvataggio_manda_i_bordi()
    {
        string f = Funzione(Timone(), "function salva() {");
        Assert.Contains("bordoSinistro: Number(v.bordoSinistro) || 0, bordoDestro: Number(v.bordoDestro) || 0", f);
        Assert.Contains("bordoSopra: Number(v.bordoSopra) || 0, bordoSotto: Number(v.bordoSotto) || 0", f);
    }

    [Fact]
    public void Il_report_segna_il_bordo_spostato()
    {
        string s = Timone();
        Assert.Contains("bor: ['lar', 'BORDO SPOSTATO'],", s);
        Assert.Contains("if (v.stato === 0 && sb && (sb.x1 || sb.x2 || sb.y1 || sb.y2)) r.tipi.push('bor');", Funzione(s, "function rpConfronta(", "\n}\n"));
    }

    [Fact]
    public void Annulla_e_rifai_stanno_nella_barra_solo_per_Coop()
    {
        string s = Timone();
        int annullaPasso = s.IndexOf("id=\"tim_indietro\"", StringComparison.Ordinal);
        int rifai = s.IndexOf("id=\"tim_avanti\"", StringComparison.Ordinal);
        int tutte = s.IndexOf("id=\"tim_annulla\"", StringComparison.Ordinal);
        Assert.True(annullaPasso >= 0 && rifai > annullaPasso && tutte > rifai,
            "Annulla e Rifai stanno prima di ANNULLA LE MODIFICHE");
        string bozza = Funzione(s, "function aggiornaBozza() {");
        Assert.Contains("var passi = puo && piano.bordiSpostabili === true;", bozza);
        Assert.Contains("bIndietro.disabled = storia.length === 0;", bozza);
        Assert.Contains("bAvanti.disabled = futuro.length === 0;", bozza);
    }

    [Fact]
    public void Annulla_rimette_la_bozza_di_prima_e_rifai_quella_annullata()
    {
        string s = Timone();
        string indietro = Funzione(s, "function annullaPasso() {");
        Assert.Contains("futuro.push(fotoCorrente);", indietro);
        Assert.Contains("modifiche = Math.max(0, modifiche - 1);", indietro);
        Assert.Contains("rimettiFoto(storia.pop());", indietro);
        string avanti = Funzione(s, "function rifaiPasso() {");
        Assert.Contains("storia.push(fotoCorrente);", avanti);
        Assert.Contains("rimettiFoto(futuro.pop());", avanti);
        // una modifica nuova butta via le annullate
        Assert.Contains("futuro = [];", Funzione(s, "function segnaModifica() {"));
        // niente server: si rimette la fotografia e si ridisegna
        string rimetti = Funzione(s, "function rimettiFoto(");
        Assert.Contains("piano = JSON.parse(foto);", rimetti);
        Assert.DoesNotContain("manda(", rimetti);
    }

    [Fact]
    public void Salva_annulla_le_modifiche_e_la_riapertura_svuotano_la_storia()
    {
        string f = Funzione(Timone(), "function rifaiBozza() {");
        Assert.Contains("storia = [];", f);
        Assert.Contains("futuro = [];", f);
    }

    [Fact]
    public void Ctrl_Z_non_scatta_mentre_si_scrive_in_un_campo()
    {
        string s = Timone();
        int inizio = s.IndexOf("document.addEventListener('keydown', function (e) {\n        if (!aperto || !piano || piano.puoScrivere !== true || !bordiSpostabili()) return;", StringComparison.Ordinal);
        Assert.True(inizio >= 0, "Ctrl+Z vale solo a menabò aperto, per chi scrive, per Coop");
        string f = s.Substring(inizio, 700);
        Assert.Contains("/^(INPUT|TEXTAREA|SELECT)$/", f);
        Assert.Contains("if (e.shiftKey) rifaiPasso(); else annullaPasso();", f);
    }

    // ------------------------------------------------------------------ l'allargamento

    [Fact]
    public void Allargando_si_usano_prima_le_caselle_libere_accanto()
    {
        string f = Funzione(Timone(), "function allarga(v, dcol, drig) {");
        int accanto = f.IndexOf("var crescendo = col >= (v.colonne || 1) && rig >= (v.righe || 1);", StringComparison.Ordinal);
        int griglie = f.IndexOf("var candidate = ", StringComparison.Ordinal);
        Assert.True(accanto >= 0 && griglie > accanto, "le caselle accanto si provano prima di cercare un'altra griglia");
        // ferma dov'e', poi indietro di quanto cresce (a sinistra o in alto), nella griglia di adesso
        Assert.Contains("[[0, 0], [col - (v.colonne || 1), rig - (v.righe || 1)]].some(", f);
        Assert.Contains("provaSistemare({ id: v.id, posizione: r * g.colonne + c + 1 }, col, rig, g, g, dentro, bl)", f);
        // e senza muovere nessun altro
        Assert.Contains("return x.id === v.id || !x.posizione || e.posizioni[x.id] === x.posizione;", f);
        Assert.Contains("for (var k = 0; !accanto && k < candidate.length; k++) {", f);
    }

    [Fact]
    public void Allargando_le_altre_referenze_non_scalano_indietro()
    {
        string f = Funzione(Timone(), "function allarga(v, dcol, drig) {");
        Assert.Contains("var scalate = crescendo ? 0 : chiudiIBuchi(pagina);", f);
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
