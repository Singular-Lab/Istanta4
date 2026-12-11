using Correggo4.Auth;
using Correggo4.Data;
using Correggo4.Models;
using Correggo4.Servizi;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// I20-1291: una nota di correzione la modificava e la eliminava solo chi l'aveva scritta. Ora il
/// Marketing modifica ed elimina anche le note non accettate dei Category e degli altri Marketing,
/// e l'autore resta chi l'ha scritta; per Category e Agenzia non cambia niente, e una nota accettata
/// non si tocca.
/// </summary>
public class EliminazioneNoteMarketingTests
{
    private const string Promo = "0S24_26_B";

    private static WebApplicationFactory<Program> App(FabbricaCorreggo fabbrica)
    {
        string nomeDb = "correggo4-elimina-note-" + Guid.NewGuid().ToString("N");
        return fabbrica.WithWebHostBuilder(b => b.ConfigureTestServices(s =>
        {
            s.RemoveAll<DbContextOptions<Correggo4Context>>();
            s.RemoveAll<IDbContextOptionsConfiguration<Correggo4Context>>();
            s.AddDbContext<Correggo4Context>(o => o.UseInMemoryDatabase(nomeDb));
        }));
    }

    private static async Task<T> ConContestoAsync<T>(WebApplicationFactory<Program> app, Func<Correggo4Context, Task<T>> fai)
    {
        using var scope = app.Services.CreateScope();
        return await fai(scope.ServiceProvider.GetRequiredService<Correggo4Context>());
    }

    /// <summary>Un volantino aperto con una pagina; la finestra dei Category e' aperta.</summary>
    private static Task<int> PaginaAsync(WebApplicationFactory<Program> app, bool bloccato = false) =>
        ConContestoAsync(app, async ctx =>
        {
            var oggi = DateTime.UtcNow.Date;
            var vol = new Volantini
            {
                Titolo = Promo + "_TDM_B", Classificazione = Promo, Status = 1, Margini = "0,0,0,0",
                DataValiditaInizio = oggi.AddDays(-2), DataValiditaFine = oggi.AddDays(12), DataScadenza = oggi.AddDays(6),
                IdAutoreBlocco = bloccato ? (short)1 : null, DataScadenzaBlocco = bloccato ? DateTime.UtcNow.AddHours(1) : null
            };
            ctx.Volantinis.Add(vol);
            await ctx.SaveChangesAsync();
            var versione = new VolantiniVersioni { IdVol = vol.Id, Versione = 1, DataPubblicazione = DateTime.UtcNow };
            ctx.VolantiniVersionis.Add(versione);
            await ctx.SaveChangesAsync();
            var pagina = new VolantiniPagine
            {
                IdVol = vol.Id, IdVersione = versione.Id, Numero = 1, Versione = 1,
                Path = "pag1_v1", PathFisico = $"{Promo}/{vol.Titolo}/pag1_v1", DataVersione = DateTime.UtcNow
            };
            ctx.VolantiniPagines.Add(pagina);
            ctx.VolantiniFinestreCategories.Add(new VolantiniFinestreCategory
            {
                Classificazione = Promo, DataInizio = DateTime.UtcNow.AddDays(-1), DataFine = DateTime.UtcNow.AddDays(1),
                DataModifica = DateTime.UtcNow
            });
            await ctx.SaveChangesAsync();
            return pagina.Id;
        });

    private static Task<ServizioCorrezioni.Utente> UtenteAsync(WebApplicationFactory<Program> app, string nome, short ruolo, short? tipoFico) =>
        ConContestoAsync(app, async ctx =>
        {
            var u = new Utenti
            {
                Nome = nome, Cognome = "Prova", Email = $"{nome.ToLowerInvariant()}@prova.local",
                Username = $"{nome.ToLowerInvariant()}-prova", Ruolo = ruolo, TipoUtenteFico = tipoFico,
                Attivo = true, DataInserimento = DateTime.UtcNow
            };
            ctx.Utentis.Add(u);
            await ctx.SaveChangesAsync();
            return new ServizioCorrezioni.Utente(u.Id, u.Ruolo, u.TipoUtenteFico, nome + " Prova");
        });

    private static Task<ServizioCorrezioni.Utente> CategoryAsync(WebApplicationFactory<Program> app, string nome) =>
        UtenteAsync(app, nome, Ruoli.CodiceGdo, ServizioCorrezioni.TipoFicoCategory);

    private static Task<ServizioCorrezioni.Utente> MarketingAsync(WebApplicationFactory<Program> app, string nome) =>
        UtenteAsync(app, nome, Ruoli.CodiceGdo, ServizioCorrezioni.TipoFicoMarketing);

    private static Task<ServizioCorrezioni.Utente> AgenziaAsync(WebApplicationFactory<Program> app, string nome) =>
        UtenteAsync(app, nome, Ruoli.CodiceAgenzia, null);

    /// <summary>Una nota fuori dai prodotti scritta da autore, nello stato dato.</summary>
    private static Task<long> NotaAsync(WebApplicationFactory<Program> app, int idPagina, ServizioCorrezioni.Utente autore,
                                        short stato = ServizioCorrezioni.StatoNonVerificata) =>
        ConContestoAsync(app, async ctx =>
        {
            var adesso = DateTime.UtcNow.AddMinutes(-10);
            var nota = new VolantiniPagineNote
            {
                IdPagina = idPagina, Tipo = ServizioCorrezioni.TipoNotaTestuale, Descrizione = "prezzo sbagliato",
                Posx = 10, Posy = 10, Stato = stato, IdAutore = autore.Id, DataInserimento = adesso, DataModifica = adesso
            };
            ctx.VolantiniPagineNotes.Add(nota);
            await ctx.SaveChangesAsync();
            return nota.Id;
        });

    private static Task<short> StatoNotaAsync(WebApplicationFactory<Program> app, long idNota) =>
        ConContestoAsync(app, async ctx => (await ctx.VolantiniPagineNotes.AsNoTracking().SingleAsync(n => n.Id == idNota)).Stato);

    private static async Task<EsitoCorrezione> EliminaAsync(WebApplicationFactory<Program> app, ServizioCorrezioni.Utente u, long idNota)
    {
        using var scope = app.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ServizioCorrezioni>().EliminaNotaAsync(u, idNota);
    }

    [Fact]
    public async Task Il_Marketing_elimina_la_nota_di_un_Category()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app);
        var category = await CategoryAsync(app, "Carla");
        var marketing = await MarketingAsync(app, "Marco");
        long nota = await NotaAsync(app, pagina, category);

        var esito = await EliminaAsync(app, marketing, nota);

        Assert.True(esito.Ok, esito.Messaggio);
        Assert.Equal(ServizioCorrezioni.StatoEliminata, await StatoNotaAsync(app, nota));
    }

    [Fact]
    public async Task Il_Marketing_elimina_la_nota_di_un_altro_Marketing()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app);
        var marta = await MarketingAsync(app, "Marta");
        var marco = await MarketingAsync(app, "Marco");
        long nota = await NotaAsync(app, pagina, marta);

        var esito = await EliminaAsync(app, marco, nota);

        Assert.True(esito.Ok, esito.Messaggio);
        Assert.Equal(ServizioCorrezioni.StatoEliminata, await StatoNotaAsync(app, nota));
    }

    [Fact]
    public async Task L_autore_elimina_ancora_la_sua_nota()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app);
        var category = await CategoryAsync(app, "Carla");
        long nota = await NotaAsync(app, pagina, category);

        var esito = await EliminaAsync(app, category, nota);

        Assert.True(esito.Ok, esito.Messaggio);
        Assert.Equal(ServizioCorrezioni.StatoEliminata, await StatoNotaAsync(app, nota));
    }

    [Fact]
    public async Task Un_Category_non_elimina_la_nota_di_un_altro_Category_ne_quella_di_un_Marketing()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app);
        var carla = await CategoryAsync(app, "Carla");
        var carlo = await CategoryAsync(app, "Carlo");
        var marketing = await MarketingAsync(app, "Marco");
        long notaCategory = await NotaAsync(app, pagina, carla);
        long notaMarketing = await NotaAsync(app, pagina, marketing);

        foreach (long nota in new[] { notaCategory, notaMarketing })
        {
            var esito = await EliminaAsync(app, carlo, nota);
            Assert.False(esito.Ok);
            Assert.Equal("non_autore", esito.Codice);
            Assert.Equal("Puoi modificare o eliminare solo le correzioni che hai scritto tu.", esito.Messaggio);
            Assert.Equal(ServizioCorrezioni.StatoNonVerificata, await StatoNotaAsync(app, nota));
        }
    }

    [Fact]
    public async Task L_Agenzia_non_elimina_le_note()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app);
        var category = await CategoryAsync(app, "Carla");
        var agenzia = await AgenziaAsync(app, "Alba");
        long nota = await NotaAsync(app, pagina, category);

        var esito = await EliminaAsync(app, agenzia, nota);

        Assert.False(esito.Ok);
        Assert.Equal("non_autorizzato", esito.Codice);
        Assert.Equal(ServizioCorrezioni.StatoNonVerificata, await StatoNotaAsync(app, nota));
    }

    [Fact]
    public async Task Il_Marketing_non_elimina_una_nota_gia_accettata()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app);
        var category = await CategoryAsync(app, "Carla");
        var marketing = await MarketingAsync(app, "Marco");
        long nota = await NotaAsync(app, pagina, category, ServizioCorrezioni.StatoAccettata);

        var esito = await EliminaAsync(app, marketing, nota);

        Assert.False(esito.Ok);
        Assert.Equal("gia_accettata", esito.Codice);
        Assert.Equal(ServizioCorrezioni.StatoAccettata, await StatoNotaAsync(app, nota));
    }

    [Fact]
    public async Task Il_Marketing_non_elimina_con_il_volantino_bloccato()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app, bloccato: true);
        var category = await CategoryAsync(app, "Carla");
        var marketing = await MarketingAsync(app, "Marco");
        long nota = await NotaAsync(app, pagina, category);

        var esito = await EliminaAsync(app, marketing, nota);

        Assert.False(esito.Ok);
        Assert.Equal(ServizioCorrezioni.StatoNonVerificata, await StatoNotaAsync(app, nota));
    }

    private static async Task<EsitoCorrezione> ModificaAsync(WebApplicationFactory<Program> app, ServizioCorrezioni.Utente u, long idNota, string testo)
    {
        using var scope = app.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ServizioCorrezioni>().ModificaNotaAsync(u, idNota, testo);
    }

    private static Task<VolantiniPagineNote> LeggiNotaAsync(WebApplicationFactory<Program> app, long idNota) =>
        ConContestoAsync(app, ctx => ctx.VolantiniPagineNotes.AsNoTracking().SingleAsync(n => n.Id == idNota));

    [Fact]
    public async Task Il_Marketing_cambia_il_testo_della_nota_di_un_Category_e_l_autore_resta_il_Category()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app);
        var category = await CategoryAsync(app, "Carla");
        var marketing = await MarketingAsync(app, "Marco");
        long nota = await NotaAsync(app, pagina, category);

        var esito = await ModificaAsync(app, marketing, nota, "prezzo da 1,99");

        Assert.True(esito.Ok, esito.Messaggio);
        var salvata = await LeggiNotaAsync(app, nota);
        Assert.Equal("prezzo da 1,99", salvata.Descrizione);
        Assert.Equal(category.Id, salvata.IdAutore);
    }

    [Fact]
    public async Task Il_Marketing_cambia_il_testo_della_nota_di_un_altro_Marketing()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app);
        var marta = await MarketingAsync(app, "Marta");
        var marco = await MarketingAsync(app, "Marco");
        long nota = await NotaAsync(app, pagina, marta);

        var esito = await ModificaAsync(app, marco, nota, "togliere il bollino");

        Assert.True(esito.Ok, esito.Messaggio);
        var salvata = await LeggiNotaAsync(app, nota);
        Assert.Equal("togliere il bollino", salvata.Descrizione);
        Assert.Equal(marta.Id, salvata.IdAutore);
    }

    [Fact]
    public async Task Un_Category_non_cambia_il_testo_della_nota_di_un_altro()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app);
        var carla = await CategoryAsync(app, "Carla");
        var carlo = await CategoryAsync(app, "Carlo");
        var marketing = await MarketingAsync(app, "Marco");
        long notaCategory = await NotaAsync(app, pagina, carla);
        long notaMarketing = await NotaAsync(app, pagina, marketing);

        foreach (long nota in new[] { notaCategory, notaMarketing })
        {
            var esito = await ModificaAsync(app, carlo, nota, "altro testo");
            Assert.False(esito.Ok);
            Assert.Equal("non_autore", esito.Codice);
            Assert.Equal("prezzo sbagliato", (await LeggiNotaAsync(app, nota)).Descrizione);
        }
    }

    [Fact]
    public async Task Il_Marketing_non_cambia_il_testo_di_una_nota_gia_accettata()
    {
        using var fabbrica = new FabbricaCorreggo();
        var app = App(fabbrica);
        int pagina = await PaginaAsync(app);
        var category = await CategoryAsync(app, "Carla");
        var marketing = await MarketingAsync(app, "Marco");
        long nota = await NotaAsync(app, pagina, category, ServizioCorrezioni.StatoAccettata);

        var esito = await ModificaAsync(app, marketing, nota, "altro testo");

        Assert.False(esito.Ok);
        Assert.Equal("gia_accettata", esito.Codice);
        Assert.Equal("prezzo sbagliato", (await LeggiNotaAsync(app, nota)).Descrizione);
    }

    [Fact]
    public void Nell_editor_il_Marketing_corregge_le_note_di_Category_e_Marketing_come_le_sue()
    {
        string html = Editor();
        int inizio = html.IndexOf("    function popNota(id, ev) {", StringComparison.Ordinal);
        Assert.True(inizio >= 0, "manca popNota");
        string pop = html.Substring(inizio, html.IndexOf("\n    }\n", inizio, StringComparison.Ordinal) - inizio);

        // la regola: utente Marketing, autore Category o Marketing; poi come per le proprie note
        Assert.Contains("var delMarketing = stato.tipoUtente === 'Marketing' && (n.tipoAutore === 'Category' || n.tipoAutore === 'Marketing');", pop);
        Assert.Contains("var modificabile = (mia || delMarketing) && n.stato === 0 && scrivibile();", pop);
        // modificabile = testo, Elimina e Salva; altrimenti sola lettura senza bottoni
        Assert.Contains("var corpo = modificabile\n            ? '<textarea>' + esc(n.testo) + '</textarea>' + meta +", pop);
        Assert.Contains("data-azione=\"elimina\">Elimina</button>' +\n              '<button class=\"bottone primario\" data-azione=\"salva\">Salva</button></div>'\n" +
                        "            : '<div class=\"pc_testo\">' + esc(n.testo) + '</div>' + meta;", pop);
        // «La tua nota» solo a chi l'ha scritta
        Assert.Contains("(modificabile && mia ? 'La tua nota' : 'Nota')", pop);
    }

    private static string Editor() =>
        File.ReadAllText(Path.Combine(RadiceApplicazione(), "Views", "Volantini", "Dettaglio.cshtml")).Replace("\r\n", "\n");

    // Come IndirizziNelleVisteTests: la cartella del progetto risalendo da quella dei test.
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
