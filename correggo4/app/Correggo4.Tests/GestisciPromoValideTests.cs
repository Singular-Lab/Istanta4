using Correggo4.Data;
using Correggo4.Models;
using Correggo4.Servizi;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-651: la tendina di Gestisci promo elenca solo le promo valide, con la regola della home
/// (I20-1243): almeno un volantino in esercizio con la fine validita' da oggi in poi, comprese le
/// promo che devono ancora cominciare. Una promo scaduta chiesta con ?promo= non si apre.
/// Le scadute restano in «Consulta tutti i volantini», che qui non cambia.
///
/// Correggo4 vero con il database in memoria (FabbricaCorreggo): niente PostgreSQL, niente dati veri.
/// </summary>
public class GestisciPromoValideTests
{
    private static readonly DateTime Oggi = DateTime.UtcNow.Date;

    private static async Task VolantinoAsync(FabbricaCorreggo app, string promo, string titolo,
        DateTime inizio, DateTime fine, short status = 1)
    {
        using var scope = app.Services.CreateScope();
        var ctx = scope.ServiceProvider.GetRequiredService<Correggo4Context>();
        ctx.Volantinis.Add(new Volantini
        {
            Titolo = titolo, Classificazione = promo, Status = status, Margini = "0,0,0,0",
            DataValiditaInizio = inizio, DataValiditaFine = fine, DataScadenza = inizio.AddDays(-1)
        });
        await ctx.SaveChangesAsync();
    }

    private static async Task<GestionePromoVista> CaricaAsync(FabbricaCorreggo app, string? promo = null)
    {
        using var scope = app.Services.CreateScope();
        var g = await scope.ServiceProvider.GetRequiredService<ServizioPromo>().CaricaAsync(promo);
        return new GestionePromoVista(g.Promo, g.Scelta, g.Volantini.Select(v => v.Titolo).ToList());
    }

    private sealed record GestionePromoVista(List<string> Promo, string? Scelta, List<string> Volantini);

    [Fact]
    public async Task La_promo_scaduta_non_e_nella_tendina_e_quella_valida_si()
    {
        using var app = new FabbricaCorreggo();
        await VolantinoAsync(app, "0S24_26_B", "0S24_26_B_TDM_B", Oggi.AddDays(-15), Oggi.AddDays(-1));
        await VolantinoAsync(app, "0S3_27_A", "0S3_27_A_TDM_A", Oggi.AddDays(-3), Oggi.AddDays(7));

        var vista = await CaricaAsync(app);

        Assert.Equal(new[] { "0S3_27_A" }, vista.Promo);
    }

    [Fact]
    public async Task La_promo_che_finisce_oggi_e_ancora_nella_tendina()
    {
        using var app = new FabbricaCorreggo();
        await VolantinoAsync(app, "0S2_27_B", "0S2_27_B_TDM_B", Oggi.AddDays(-10), Oggi);

        Assert.Equal(new[] { "0S2_27_B" }, (await CaricaAsync(app)).Promo);
    }

    [Fact]
    public async Task La_promo_che_deve_ancora_cominciare_e_nella_tendina()
    {
        using var app = new FabbricaCorreggo();
        await VolantinoAsync(app, "0S5_27_B", "0S5_27_B_TDM_B", Oggi.AddDays(10), Oggi.AddDays(24));
        await VolantinoAsync(app, "0S3_27_A", "0S3_27_A_TDM_A", Oggi.AddDays(-3), Oggi.AddDays(7));

        // l'ordine resta quello di prima: dalla promo che comincia piu' tardi
        Assert.Equal(new[] { "0S5_27_B", "0S3_27_A" }, (await CaricaAsync(app)).Promo);
    }

    [Fact]
    public async Task Basta_un_volantino_valido_e_la_promo_mostra_anche_quello_scaduto()
    {
        using var app = new FabbricaCorreggo();
        await VolantinoAsync(app, "0S1_27_B", "0S1_27_B_TDM_B", Oggi.AddDays(-15), Oggi.AddDays(-1));
        await VolantinoAsync(app, "0S1_27_B", "0S1_27_B_UFI_B1", Oggi.AddDays(-15), Oggi.AddDays(1));

        var vista = await CaricaAsync(app, "0S1_27_B");

        Assert.Equal(new[] { "0S1_27_B" }, vista.Promo);
        Assert.Equal("0S1_27_B", vista.Scelta);
        Assert.Equal(new[] { "0S1_27_B_TDM_B", "0S1_27_B_UFI_B1" }, vista.Volantini);
    }

    [Fact]
    public async Task La_promo_scaduta_chiesta_con_l_indirizzo_non_si_apre()
    {
        using var app = new FabbricaCorreggo();
        await VolantinoAsync(app, "0S24_26_B", "0S24_26_B_TDM_B", Oggi.AddDays(-15), Oggi.AddDays(-1));
        await VolantinoAsync(app, "0S3_27_A", "0S3_27_A_TDM_A", Oggi.AddDays(-3), Oggi.AddDays(7));

        var vista = await CaricaAsync(app, "0S24_26_B");

        Assert.Null(vista.Scelta);
        Assert.Empty(vista.Volantini);
        Assert.Equal(new[] { "0S3_27_A" }, vista.Promo);
    }

    [Fact]
    public async Task Il_volantino_fuori_esercizio_non_rende_valida_la_promo()
    {
        using var app = new FabbricaCorreggo();
        // status 0 = volantino tolto dall'esercizio: non conta, come prima
        await VolantinoAsync(app, "Prova", "Prova_TDM_B", Oggi.AddDays(-3), Oggi.AddDays(7), status: 0);

        Assert.Empty((await CaricaAsync(app)).Promo);
    }
}
