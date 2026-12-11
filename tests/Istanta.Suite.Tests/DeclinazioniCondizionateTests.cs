using Istanta.Controllers;
using Istanta.Models;
using Istanta.Models_2;
using Istanta.Utility;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-ce622978: una declinazione delle meccaniche (SourceDeclinazioneMeccaniche) puo' avere
/// condizioni: con le sue etichette vere si assegna solo se almeno una condizione e' vera. Edro21 le
/// usa per le declinazioni che il format nuovo non ha (_mercato, _evento, _bdp, ...): valgono con lo
/// stato nuovoFormat spento, oppure nel Lazio, oppure nei CAT Evento, che restano nel format vecchio.
/// Con lo stato acceso, altrove, la combinazione esce senza: TP_FID_KgL invece di TP_FID_KgL_mercato.
/// </summary>
public class DeclinazioniCondizionateTests : IDisposable
{
    /* ---- la valutazione delle condizioni ---- */

    private static CondizioneDeclinazione C(string campo, string operatore, string valore) =>
        new CondizioneDeclinazione { campo = campo, operatore = operatore, valore = valore };

    private static Func<string, (bool, object?)> Campi(Dictionary<string, object?> valori) =>
        campo => valori.TryGetValue(campo, out var v) ? (true, v) : (false, null);

    [Fact]
    public void Senza_condizioni_la_declinazione_vale_sempre()
    {
        Assert.True(CondizioniDeclinazione.Vale(null, _ => (false, null)));
        Assert.True(CondizioniDeclinazione.Vale(new List<CondizioneDeclinazione>(), _ => (false, null)));
    }

    [Fact]
    public void Basta_una_condizione_vera()
    {
        var condizioni = new List<CondizioneDeclinazione> { C("area", "==", "LA"), C("materiale", "==", "EV") };

        Assert.True(CondizioniDeclinazione.Vale(condizioni, Campi(new() { ["area"] = "EM", ["materiale"] = "EV" })));
        Assert.True(CondizioniDeclinazione.Vale(condizioni, Campi(new() { ["area"] = "la", ["materiale"] = "VOL" })));
        Assert.False(CondizioniDeclinazione.Vale(condizioni, Campi(new() { ["area"] = "EM", ["materiale"] = "VOL" })));
    }

    [Fact]
    public void Un_campo_che_il_record_non_ha_rende_falsa_la_sua_condizione()
    {
        var condizioni = new List<CondizioneDeclinazione> { C("area", "!=", "LA") };

        Assert.False(CondizioniDeclinazione.Vale(condizioni, Campi(new())));
    }

    [Theory]
    [InlineData("IN", true)]
    [InlineData("!IN", false)]
    public void IN_e_NOT_IN_su_una_lista_cercano_un_elemento_uguale(string operatore, bool atteso)
    {
        var stati = new List<string> { "nuovoFormat", "altro" };

        Assert.Equal(atteso, CondizioniDeclinazione.Vera(stati, operatore, "NUOVOFORMAT"));
        Assert.Equal(!atteso, CondizioniDeclinazione.Vera(new List<string>(), operatore, "nuovoFormat"));
    }

    [Fact]
    public void Un_operatore_sconosciuto_non_e_mai_vero()
    {
        Assert.False(CondizioniDeclinazione.Vera("LA", "C==", "LA"));
    }

    /* ---- l'assegnazione della meccanica (MenaboController, declinazioni di Edro21) ---- */

    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "task-ce622978-" + Guid.NewGuid().ToString("N"));

    public DeclinazioniCondizionateTests()
    {
        Directory.CreateDirectory(_cartella);
    }

    public void Dispose()
    {
        Directory.Delete(_cartella, true);
    }

    private sealed class FabbricaSenzaConnessione<T> : IDbContextFactory<T> where T : DbContext
    {
        private readonly Func<T> _crea;
        public FabbricaSenzaConnessione(Func<T> crea) => _crea = crea;
        public T CreateDbContext() => _crea();
    }

    /// Il controller vero, con contesti che non aprono mai una connessione e l'external source in una
    /// cartella temporanea, dove c'e' solo il SourceCustomPlugin con gli stati della prova.
    private MenaboController Controller(params string[] stati)
    {
        File.WriteAllText(Path.Combine(_cartella, DbCustomPlugin.dbSourceName),
            JsonConvert.SerializeObject(new { statiTransizione = stati }));

        return new MenaboController(
            null,
            new ConfigurationBuilder().Build(),
            Options.Create(new PathExternal { pathSource = _cartella + Path.DirectorySeparatorChar, pathLib = _cartella + Path.DirectorySeparatorChar }),
            null,
            null,
            null,
            null,
            Options.Create(new FicoConfig()),
            new FabbricaSenzaConnessione<edro21_dbContext>(() => new edro21_dbContext(
                new DbContextOptionsBuilder<edro21_dbContext>().UseNpgsql("Host=localhost;Database=nessuno").Options)),
            new FabbricaSenzaConnessione<Edro21_DbContext2>(() => new Edro21_DbContext2(
                new DbContextOptionsBuilder<Edro21_DbContext2>().UseNpgsql("Host=localhost;Database=nessuno").Options)));
    }

    private static DbDeclinazioneMeccaniche DeclinazioniEdro21() =>
        JObject.Parse(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceDeclinazioneMeccaniche.json")))
            .ToObject<DbDeclinazioneMeccaniche>()!;

    /// Una referenza TP_FID al kg del reparto mercato, nell'area e nel materiale dati.
    private static ArticoloInRevisione Referenza(string area, string materiale, params string[] altreEtichette) => new ArticoloInRevisione
    {
        recordInTracciato = new Dictionary<string, object> { ["Referenza.Codice"] = "A1" },
        allEtichette = new List<string> { "TP_FID", "FLAG MECCANICA UNITA", "MERCATO" }.Concat(altreEtichette).ToList(),
        promoTracciati = new PromoTracciati { Area = area },
        promo = new Promo { Context = JsonConvert.SerializeObject(new[] { new { nome_field = "materiale", user_value = materiale } }) },
    };

    private string Combinazione(ArticoloInRevisione referenza, params string[] stati) =>
        Controller(stati).IdentificaMeccanicaRecord(referenza, DeclinazioniEdro21()).meccanicaAssegnata;

    [Fact]
    public void Con_il_format_nuovo_spento_la_combinazione_e_quella_di_sempre()
    {
        Assert.Equal("TP_FID_KgL_mercato", Combinazione(Referenza("EM", "VOL"), "nuovoFormat [x]"));
        Assert.Equal("TP_FID_KgL_mercato", Combinazione(Referenza("EM", "VOL")));
    }

    [Fact]
    public void Con_il_format_nuovo_acceso_mercato_si_salta()
    {
        Assert.Equal("TP_FID_KgL", Combinazione(Referenza("EM", "VOL"), "nuovoFormat"));
    }

    [Theory]
    [InlineData("LA", "VOL")]
    [InlineData("EM", "EV")]
    public void Nel_Lazio_e_nei_CAT_Evento_mercato_resta_anche_col_format_nuovo(string area, string materiale)
    {
        Assert.Equal("TP_FID_KgL_mercato", Combinazione(Referenza(area, materiale), "nuovoFormat"));
    }

    [Fact]
    public void Una_declinazione_di_livello_segue_la_stessa_regola()
    {
        var spento = Combinazione(Referenza("EM", "VOL", "TIPO TEMA EVENTO"), "nuovoFormat [x]");
        var acceso = Combinazione(Referenza("EM", "VOL", "TIPO TEMA EVENTO"), "nuovoFormat");

        Assert.Contains("_evento", spento);
        Assert.DoesNotContain("_evento", acceso);
        Assert.Contains("_evento", Combinazione(Referenza("LA", "VOL", "TIPO TEMA EVENTO"), "nuovoFormat"));
    }

    /// TASK-fd0583fd: una referenza PUNTI di una mini collection (etichetta MC) o di un tema bonus.
    private static ArticoloInRevisione ReferenzaPunti(string etichettaContesto) => new ArticoloInRevisione
    {
        recordInTracciato = new Dictionary<string, object> { ["Referenza.Codice"] = "A2" },
        allEtichette = new List<string> { "PUNTI", etichettaContesto },
        promoTracciati = new PromoTracciati { Area = "EM" },
        promo = new Promo { Context = JsonConvert.SerializeObject(new[] { new { nome_field = "materiale", user_value = "VOL" } }) },
    };

    [Theory]
    [InlineData("MC", "PUNTI_minicoll")]
    [InlineData("TIPO TEMA BONUS", "PUNTI_bonus")]
    public void Minicoll_e_bonus_restano_anche_col_format_nuovo(string etichetta, string attesa)
    {
        // TASK-fd0583fd: il BOX114 e il BOX130 del format nuovo si scelgono dalla declinazione, e la mappa
        // nuovoFormat ha le righe PUNTI_*_minicoll e PUNTI_*_bonus.
        Assert.Equal(attesa, Combinazione(ReferenzaPunti(etichetta), "nuovoFormat"));
        Assert.Equal(attesa, Combinazione(ReferenzaPunti(etichetta), "nuovoFormat [x]"));
    }

    /// TASK-fd0583fd, lotto 2: una referenza 2xTP del tracciato (etichetta 2XTP_MM o 2XTP_FD).
    private static ArticoloInRevisione Referenza2xTP(params string[] etichette) => new ArticoloInRevisione
    {
        recordInTracciato = new Dictionary<string, object> { ["Referenza.Codice"] = "A3" },
        allEtichette = etichette.ToList(),
        promoTracciati = new PromoTracciati { Area = "EM" },
        promo = new Promo { Context = JsonConvert.SerializeObject(new[] { new { nome_field = "materiale", user_value = "VOL" } }) },
    };

    [Theory]
    [InlineData("nuovoFormat")]
    [InlineData("nuovoFormat [x]")]
    public void La_2xTP_FD_e_una_meccanica_fidelity(string stato)
    {
        // TASK-fd0583fd, lotto 2: come la TP_FID, 2xTP al livello 1 e FID al livello 1.5, come nella
        // mappa stili del cliente; la 2xTP MM resta com'era.
        Assert.Equal("2xTP_FID", Combinazione(Referenza2xTP("2XTP_FD"), stato));
        Assert.Equal("2xTP_FID_KgL", Combinazione(Referenza2xTP("2XTP_FD", "FLAG MECCANICA UNITA"), stato));
        Assert.Equal("2xTP_MM", Combinazione(Referenza2xTP("2XTP_MM"), stato));
        Assert.Equal("2xTP_MM_KgL", Combinazione(Referenza2xTP("2XTP_MM", "FLAG MECCANICA UNITA"), stato));
    }

    /* ---- la configurazione di Edro21 ---- */

    // TASK-fd0583fd: minicoll e bonus non ci sono piu': il format nuovo ha box propri (BOX114, BOX130).
    private static readonly string[] DelFormatVecchio =
        { "evento", "123", "sapori", "regionale", "bdp", "sdb", "parafarmacia", "ricorrenze" };

    private static readonly string[] AvanzateDelFormatVecchio = { "focus", "bdp", "sdb", "inostriori", "territorio", "mercato" };

    private static void CondizioniDelFormatVecchio(List<CondizioneDeclinazione>? condizioni, string nome)
    {
        Assert.True(condizioni != null, nome + " senza condizioni");
        Assert.Equal(
            new[] { ("statiTransizione", "!IN", "nuovoFormat"), ("promoTracciati.Area", "==", "LA"), ("promo.Context.materiale", "==", "EV") },
            condizioni!.Select(c => (c.campo, c.operatore, c.valore)).ToArray());
    }

    [Fact]
    public void In_Edro21_hanno_le_condizioni_solo_le_declinazioni_che_il_format_nuovo_non_ha()
    {
        var db = DeclinazioniEdro21();

        foreach (var d in db.source)
        {
            if (DelFormatVecchio.Contains(d.Nome)) CondizioniDelFormatVecchio(d.condizioni, d.Nome);
            else Assert.Null(d.condizioni);
        }
        foreach (var d in db.meccanicheAvanzate)
        {
            if (AvanzateDelFormatVecchio.Contains(d.Nome)) CondizioniDelFormatVecchio(d.condizioni, d.Nome);
            else Assert.Null(d.condizioni);
        }
        Assert.Equal(DelFormatVecchio.Length, db.source.Count(d => d.condizioni != null));
        Assert.Equal(AvanzateDelFormatVecchio.Length, db.meccanicheAvanzate.Count(d => d.condizioni != null));
    }

    [Fact]
    public void Una_declinazione_senza_condizioni_si_salva_senza_il_campo()
    {
        var json = JsonConvert.SerializeObject(new DeclinazioneMeccanica { Id = 1, Nome = "TP" });

        Assert.DoesNotContain("condizioni", json);
    }
}
