using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Correggo4.Auth;
using Correggo4.Data;
using Correggo4.Ingestione;
using Correggo4.Models;
using Correggo4.Models.Vista;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-462: Edro21 mette sul volantino dei bollini, su un livello a parte; all'export il Plugin lega ogni
/// bollino al box che copre di piu' e ne manda il testo nel box, come "Correggo.Alias" dentro
/// itemRefStringfied. In Correggo4 l'alias non e' una colonna: e' il valore con cui si compila label_ind
/// (null senza bollino, e label_ind resta il codice come sempre), e resta nel contenuto del box, da cui
/// l'editor lo legge per mostrarlo passando il mouse. Senza bollino il passaggio del mouse mostra il
/// codice intero, come prima. Il codice resta comunque in basecode, e i gemelli fra volantini si trovano
/// ancora da li'.
///
/// Correggo4 vero con il database in memoria e un'autenticazione di prova che legge l'utente da un
/// header: niente credenziali nel codice.
/// </summary>
public class BolliniBoxTests
{
    private const string Schema = "Prova";
    private const string HeaderUtente = "X-Utente-Prova";
    private const string Promo = "0S24_26_B";
    private const string Titolo = "0S24_26_B_TDM_B";
    private const string CodiceConBollino = "8001234567890";
    private const string CodiceSenzaBollino = "8009876543210";

    // ------------------------------------------------------------------ allestimento

    private static WebApplicationFactory<Program> App(FabbricaCorreggo fabbrica)
    {
        string nomeDb = "correggo4-bollini-" + Guid.NewGuid().ToString("N");
        return fabbrica.WithWebHostBuilder(b => b.ConfigureTestServices(s =>
        {
            s.RemoveAll<DbContextOptions<Correggo4Context>>();
            s.RemoveAll<IDbContextOptionsConfiguration<Correggo4Context>>();
            s.AddDbContext<Correggo4Context>(o => o.UseInMemoryDatabase(nomeDb)
                .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
            s.AddAuthentication(Schema).AddScheme<AuthenticationSchemeOptions, AutenticazioneDiProva>(Schema, _ => { });
            s.PostConfigure<AuthenticationOptions>(o =>
            {
                o.DefaultScheme = Schema;
                o.DefaultAuthenticateScheme = Schema;
                o.DefaultChallengeScheme = Schema;
                o.DefaultForbidScheme = Schema;
            });
        }));
    }

    /// <summary>L'utente e' quello dell'header, col ruolo letto dal database.</summary>
    private sealed class AutenticazioneDiProva(IOptionsMonitor<AuthenticationSchemeOptions> o, ILoggerFactory l, UrlEncoder e)
        : AuthenticationHandler<AuthenticationSchemeOptions>(o, l, e)
    {
        protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!short.TryParse(Request.Headers[HeaderUtente], out short id))
                return AuthenticateResult.NoResult();
            var ctx = Context.RequestServices.GetRequiredService<Correggo4Context>();
            var u = await ctx.Utentis.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
            if (u == null)
                return AuthenticateResult.Fail("utente di prova sconosciuto");
            var identita = new ClaimsIdentity(new[]
            {
                new Claim(ClaimTypes.NameIdentifier, u.Id.ToString()),
                new Claim(ClaimTypes.Name, $"{u.Nome} {u.Cognome}"),
                new Claim(ClaimTypes.Role, Ruoli.Nome(u.Ruolo))
            }, Schema);
            return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identita), Schema));
        }
    }

    private static async Task<T> ConContestoAsync<T>(WebApplicationFactory<Program> app, Func<Correggo4Context, Task<T>> fai)
    {
        using var scope = app.Services.CreateScope();
        return await fai(scope.ServiceProvider.GetRequiredService<Correggo4Context>());
    }

    private static Task<short> AgenziaAsync(WebApplicationFactory<Program> app) =>
        ConContestoAsync(app, async ctx =>
        {
            var u = new Utenti
            {
                Nome = "Agenzia", Cognome = "Prova", Email = "agenzia@prova.local",
                Username = "agenzia-prova", Ruolo = Ruoli.CodiceAgenzia, Attivo = true, DataInserimento = DateTime.UtcNow
            };
            ctx.Utentis.Add(u);
            await ctx.SaveChangesAsync();
            return u.Id;
        });

    /// <summary>
    /// Un box del pacchetto come lo manda il Plugin: il codice in Referenza.Codice e, se il box ha un
    /// bollino, il suo testo in Correggo.Alias. alias null: la chiave non c'e', come per un box senza bollino.
    /// </summary>
    private static CorreggoSchemaCampiDellaRef Box(string codice, string? alias, decimal sinistra)
    {
        var campi = new Dictionary<string, object>
        {
            ["Referenza.Codice"] = codice,
            ["Scatto.CodiceGruppo"] = codice,
            ["Correggo.Box"] = new { idRec = 5, idLavRec = 0, derivato = false }
        };
        if (alias != null) campi[InterpreteDna.ChiaveAliasBox] = alias;
        return new CorreggoSchemaCampiDellaRef
        {
            boxName = "BOX_STD",
            itemRefStringfied = JsonSerializer.Serialize(campi),
            pag = 1,
            bounds = new decimal[] { 10, sinistra, 60, sinistra + 50 },
            azioni = new List<CorreggoAzioneSullaRef>()
        };
    }

    private static async Task<EsitoImportazione> ImportaAsync(WebApplicationFactory<Program> app, short agenzia,
        params CorreggoSchemaCampiDellaRef[] box)
    {
        var pacchetto = new PacchettoCorreggoPerFP
        {
            promo = new CorreggoPromo
            {
                titolo = Titolo, classificatore = Promo,
                dataInizio = DateTime.UtcNow.Date, dataFine = DateTime.UtcNow.Date.AddDays(12), dataScadenza = DateTime.UtcNow.Date.AddDays(6)
            },
            pagine = new List<CorreggoPagina> { new() { numero = 1, bounds = new decimal[] { 0, 0, 100, 300 } } },
            lista = box.ToList()
        };
        using var scope = app.Services.CreateScope();
        var esito = await scope.ServiceProvider.GetRequiredService<ImportatorePack>()
            .ImportaAsync(new ContenutoPack(pacchetto, EstrattorePagineTests.PdfCmyk(true), agenzia));
        Assert.Null(esito.Errore);
        return esito;
    }

    /// <summary>I box della versione indicata, per codice.</summary>
    private static Task<Dictionary<string, VolantiniPagineElementi>> BoxDellaVersioneAsync(
        WebApplicationFactory<Program> app, int idVol, short versione) =>
        ConContestoAsync(app, async ctx =>
            (await (from e in ctx.VolantiniPagineElementis.AsNoTracking()
                    join p in ctx.VolantiniPagines on e.IdPagina equals p.Id
                    where p.IdVol == idVol && p.Versione == versione && e.IdParent == null
                    select e).ToListAsync())
            .ToDictionary(e => e.Basecode));

    // ------------------------------------------------------------------ lettura dell'alias

    private static Dictionary<string, JsonElement> Campi(string json) =>
        JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(json)!;

    [Fact]
    public void L_alias_e_il_testo_del_bollino_senza_spazi_ai_lati()
    {
        Assert.Equal("12", InterpreteDna.AliasDaTracciato(Campi("{\"Correggo.Alias\":\"  12 \"}")));
        Assert.Equal("A 3", InterpreteDna.AliasDaTracciato(Campi("{\"Correggo.Alias\":\"A 3\"}")));
    }

    [Theory]
    [InlineData("{\"Referenza.Codice\":\"8001234567890\"}")]   // box senza bollino: la chiave non c'e'
    [InlineData("{\"Correggo.Alias\":\"\"}")]
    [InlineData("{\"Correggo.Alias\":\"   \"}")]
    [InlineData("{\"Correggo.Alias\":null}")]
    [InlineData("{\"Correggo.Alias\":12}")]                    // non e' un testo
    public void Senza_un_testo_l_alias_e_null(string json)
    {
        Assert.Null(InterpreteDna.AliasDaTracciato(Campi(json)));
    }

    [Fact]
    public void Un_alias_troppo_lungo_si_taglia_alla_lunghezza_della_colonna()
    {
        string lungo = new('x', InterpreteDna.LunghezzaAlias + 20);
        var alias = InterpreteDna.AliasDaTracciato(Campi("{\"Correggo.Alias\":\"" + lungo + "\"}"));
        Assert.Equal(InterpreteDna.LunghezzaAlias, alias!.Length);
    }

    [Fact]
    public void Label_ind_e_l_alias_e_senza_alias_il_codice_come_sempre()
    {
        Assert.Equal("12", InterpreteDna.EtichettaDelBox("12", CodiceConBollino));
        Assert.Equal(CodiceConBollino, InterpreteDna.EtichettaDelBox(null, CodiceConBollino));
        Assert.Equal(CodiceConBollino, InterpreteDna.EtichettaDelBox("  ", CodiceConBollino));
        // il codice lungo si accorcia come prima
        string lungo = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123";
        Assert.Equal(InterpreteDna.EtichettaDaCodice(lungo), InterpreteDna.EtichettaDelBox(null, lungo));
    }

    [Fact]
    public void Passando_il_mouse_si_legge_il_bollino_o_altrimenti_sempre_un_codice()
    {
        Assert.Equal("12", new BoxReferenza { Alias = "12", Basecode = CodiceConBollino, NomeBox = "BOX_STD" }.Etichetta);
        Assert.Equal(CodiceSenzaBollino, new BoxReferenza { Alias = null, Basecode = CodiceSenzaBollino, NomeBox = "BOX_STD" }.Etichetta);
        Assert.Equal(CodiceSenzaBollino, new BoxReferenza { Alias = " ", Basecode = CodiceSenzaBollino, NomeBox = "BOX_STD" }.Etichetta);
        // un box senza codice mostra comunque qualcosa: il suo nome
        Assert.Equal("BOX_STD", new BoxReferenza { Alias = null, Basecode = "", NomeBox = "BOX_STD" }.Etichetta);
    }

    // ------------------------------------------------------------------ importazione

    [Fact]
    public void Il_modello_dei_box_non_ha_una_colonna_alias()
    {
        // IST-462: l'alias compila label_ind, non e' una colonna del database
        Assert.Null(typeof(VolantiniPagineElementi).GetProperty("Alias"));
    }

    [Fact]
    public async Task L_importazione_compila_label_ind_col_bollino_e_senza_bollino_col_codice()
    {
        using var fabbrica = new FabbricaCorreggo();
        using var app = App(fabbrica);
        short agenzia = await AgenziaAsync(app);

        var esito = await ImportaAsync(app, agenzia, Box(CodiceConBollino, " 12 ", 0), Box(CodiceSenzaBollino, null, 100));
        var box = await BoxDellaVersioneAsync(app, esito.IdVolantino, esito.Versione);

        Assert.Equal("12", box[CodiceConBollino].LabelInd);
        Assert.Equal(CodiceConBollino, box[CodiceConBollino].Basecode);
        // il bollino resta nel contenuto del box, da cui l'editor lo rilegge
        Assert.Contains(InterpreteDna.ChiaveAliasBox, box[CodiceConBollino].Contenuto);

        Assert.Equal(CodiceSenzaBollino, box[CodiceSenzaBollino].LabelInd);
        Assert.Equal(CodiceSenzaBollino, box[CodiceSenzaBollino].Basecode);
        Assert.DoesNotContain(InterpreteDna.ChiaveAliasBox, box[CodiceSenzaBollino].Contenuto);
    }

    [Fact]
    public async Task L_alias_vuoto_del_Plugin_lascia_label_ind_al_codice_del_box()
    {
        // TASK-f458dc76: il Plugin manda Correggo.Alias in ogni box, "" senza bollino
        using var fabbrica = new FabbricaCorreggo();
        using var app = App(fabbrica);
        short agenzia = await AgenziaAsync(app);

        var esito = await ImportaAsync(app, agenzia, Box(CodiceConBollino, "12", 0), Box(CodiceSenzaBollino, "", 100));
        var box = await BoxDellaVersioneAsync(app, esito.IdVolantino, esito.Versione);

        Assert.Equal("12", box[CodiceConBollino].LabelInd);
        Assert.Equal(CodiceSenzaBollino, box[CodiceSenzaBollino].LabelInd);
        Assert.Equal(CodiceSenzaBollino, box[CodiceSenzaBollino].Basecode);
    }

    [Fact]
    public async Task Nell_editor_il_mouse_mostra_il_bollino_e_senza_bollino_il_codice_del_box()
    {
        using var fabbrica = new FabbricaCorreggo();
        using var app = App(fabbrica);
        short agenzia = await AgenziaAsync(app);
        var esito = await ImportaAsync(app, agenzia, Box(CodiceConBollino, "12", 0), Box(CodiceSenzaBollino, null, 100));
        var box = await BoxDellaVersioneAsync(app, esito.IdVolantino, esito.Versione);
        var c = app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        c.DefaultRequestHeaders.Add(HeaderUtente, agenzia.ToString());

        var r = await c.GetAsync($"/Volantini/Dettaglio/{esito.IdVolantino}");
        Assert.Equal(System.Net.HttpStatusCode.OK, r.StatusCode);
        string html = await r.Content.ReadAsStringAsync();

        Assert.Contains($"data-box=\"{box[CodiceConBollino].Id}\" title=\"12\" data-derivato=\"0\"", html);
        Assert.Contains($"data-box=\"{box[CodiceSenzaBollino].Id}\" title=\"{CodiceSenzaBollino}\" data-derivato=\"0\"", html);
    }

    [Fact]
    public async Task La_versione_nuova_eredita_dal_box_con_lo_stesso_bollino()
    {
        using var fabbrica = new FabbricaCorreggo();
        using var app = App(fabbrica);
        short agenzia = await AgenziaAsync(app);

        // versione 1: il box col bollino 12 e uno senza bollino, con uno storico di correzioni
        var v1 = await ImportaAsync(app, agenzia, Box(CodiceConBollino, "12", 0), Box(CodiceSenzaBollino, null, 100));
        await ConContestoAsync(app, async ctx =>
        {
            foreach (var e in ctx.VolantiniPagineElementis.Where(e => e.IdParent == null))
                e.Contatore = 3;
            return await ctx.SaveChangesAsync();
        });

        // versione 2: stesso bollino sullo stesso prodotto; il secondo prodotto guadagna un bollino
        var v2 = await ImportaAsync(app, agenzia, Box(CodiceConBollino, "12", 0), Box(CodiceSenzaBollino, "13", 100));
        Assert.Equal(v1.IdVolantino, v2.IdVolantino);
        Assert.Equal(2, v2.Versione);
        var box = await BoxDellaVersioneAsync(app, v2.IdVolantino, v2.Versione);

        Assert.Equal(3, box[CodiceConBollino].Contatore);      // stesso bollino: e' lo stesso prodotto
        Assert.Equal(0, box[CodiceSenzaBollino].Contatore);    // prima senza bollino, ora col 13: prodotto nuovo
    }
}
