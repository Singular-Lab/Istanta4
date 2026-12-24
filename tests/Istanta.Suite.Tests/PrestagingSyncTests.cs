using Istanta.Models;
using Istanta.Utility;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-115c02c7: le descrizioni cambiate in produzione per il pre-staging, e il JWT che protegge la
/// chiamata. La selezione si prova su dati in memoria: e' la stessa espressione che EF traduce.
/// </summary>
public class PrestagingSyncTests
{
    private const string Chiave = "chiave-di-prova-lunga-almeno-32-byte!!";
    private static readonly DateTime Adesso = new(2027, 1, 10, 12, 0, 0);

    private static PrestagingSyncOpzioni Opzioni(string? chiave = Chiave) => new() { ChiaveFirma = chiave };

    private static ArticoliDescrizioni Descr(long id, DateTime data, long? idArticolo = 1, string? gruppo = null, string? d1 = "x") => new()
    {
        Id = id,
        IdArticolo = idArticolo,
        CodiceGruppo = gruppo,
        Descrizione1 = d1,
        DataUltimaRicezione = data
    };

    private static List<long> Ids(IEnumerable<ArticoliDescrizioni> righe) => righe.Select(r => r.Id).ToList();

    // ---------------------------------------------------------------- selezione

    [Fact]
    public void Restituisce_le_descrizioni_dalla_data_inviata_in_poi_dalla_piu_vecchia()
    {
        var righe = new List<ArticoliDescrizioni>
        {
            Descr(1, Adesso.AddHours(-3)),
            Descr(9, Adesso.AddHours(-1)),
            Descr(5, Adesso.AddHours(-2)),
        }.AsQueryable();

        var esito = PrestagingSyncDescrizioni.Filtra(righe, Adesso.AddHours(-2.5), Adesso, 5);

        Assert.Equal(new List<long> { 5, 9 }, Ids(esito));
    }

    [Fact]
    public void Un_id_basso_modificato_di_recente_esce_comunque()
    {
        // Il punto di ripresa e' la sola data: l'id non conta.
        var dal = Adesso.AddMinutes(-10);
        var righe = new List<ArticoliDescrizioni>
        {
            Descr(9000, dal.AddMinutes(-1)),
            Descr(12, dal.AddMinutes(5)),
        }.AsQueryable();

        Assert.Equal(new List<long> { 12 }, Ids(PrestagingSyncDescrizioni.Filtra(righe, dal, Adesso, 5)));
    }

    [Fact]
    public void Le_righe_con_la_data_inviata_tornano_tutte()
    {
        // >=: le righe con l'ultima data ricevuta tornano una seconda volta, nessuna si perde.
        var dal = Adesso.AddMinutes(-10);
        var righe = new List<ArticoliDescrizioni>
        {
            Descr(3, dal),
            Descr(1, dal),
            Descr(2, dal.AddTicks(-10)),
        }.AsQueryable();

        Assert.Equal(new List<long> { 1, 3 }, Ids(PrestagingSyncDescrizioni.Filtra(righe, dal, Adesso, 5)));
    }

    [Fact]
    public void Le_modifiche_degli_ultimi_secondi_arrivano_al_giro_dopo()
    {
        var righe = new List<ArticoliDescrizioni>
        {
            Descr(1, Adesso.AddSeconds(-6)),
            Descr(2, Adesso.AddSeconds(-5)),
            Descr(3, Adesso.AddSeconds(-2)),
        }.AsQueryable();

        Assert.Equal(new List<long> { 1, 2 }, Ids(PrestagingSyncDescrizioni.Filtra(righe, Adesso.AddHours(-1), Adesso, 5)));
        // Al giro dopo, passato il margine, arriva anche la terza.
        Assert.Equal(new List<long> { 1, 2, 3 }, Ids(PrestagingSyncDescrizioni.Filtra(righe, Adesso.AddHours(-1), Adesso.AddSeconds(10), 5)));
    }

    [Fact]
    public void Una_descrizione_individuale_porta_il_codice_dell_articolo()
    {
        var d = Descr(1, new DateTime(2027, 1, 10, 8, 30, 15).AddTicks(1234560), idArticolo: 7, d1: "Caffè \"L'OR\"");
        d.Area = "TO"; d.Canale = "SS"; d.Descrizione2 = "brand"; d.Peso = 0.25m; d.Approvata = true;

        var e = PrestagingSyncDescrizioni.Converti(d, "A1");

        Assert.Equal("A1", e.codiceArticolo);
        Assert.Null(e.codiceGruppo);
        Assert.Equal("TO", e.area);
        Assert.Equal("SS", e.canale);
        Assert.Equal("Caffè \"L'OR\"", e.descrizione1);
        Assert.Equal("brand", e.descrizione2);
        Assert.Equal(0.25m, e.peso);
        Assert.True(e.approvata);
        Assert.Equal("2027-01-10T08:30:15.123456", e.dataModifica);
    }

    [Fact]
    public void Una_descrizione_di_gruppo_porta_il_codice_gruppo_e_nessun_codice_articolo()
    {
        var e = PrestagingSyncDescrizioni.Converti(Descr(1, Adesso, idArticolo: null, gruppo: "G1"), null);

        Assert.Null(e.codiceArticolo);
        Assert.Equal("G1", e.codiceGruppo);
    }

    [Fact]
    public void La_data_restituita_si_rimanda_come_dal_senza_perdere_precisione()
    {
        var data = new DateTime(2027, 1, 10, 8, 30, 15).AddTicks(1234560);
        string restituita = PrestagingSyncDescrizioni.Converti(Descr(1, data), "A1").dataModifica;

        Assert.True(PrestagingSyncDescrizioni.ProvaLeggiDal(restituita, out var dal));
        Assert.Equal(data, dal);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("ieri")]
    [InlineData("2027-01-10T08:00:00Z")]
    [InlineData("2027-01-10T08:00:00+01:00")]
    public void Dal_mancante_non_valido_o_con_fuso_orario_si_rifiuta(string? dal)
    {
        Assert.False(PrestagingSyncDescrizioni.ProvaLeggiDal(dal, out _));
    }

    // ---------------------------------------------------------------- JWT

    private static string Token(string chiave = Chiave, string emittente = "prestaging", string destinatario = "istanta",
                                DateTime? scadenza = null, DateTime? emesso = null)
    {
        var descr = new SecurityTokenDescriptor
        {
            Issuer = emittente,
            Audience = destinatario,
            IssuedAt = emesso ?? DateTime.UtcNow,
            NotBefore = emesso ?? DateTime.UtcNow,
            Expires = scadenza ?? DateTime.UtcNow.AddMinutes(5),
            SigningCredentials = new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(chiave)), SecurityAlgorithms.HmacSha256)
        };
        return new JsonWebTokenHandler().CreateToken(descr);
    }

    [Fact]
    public async Task Un_token_firmato_con_la_chiave_e_non_scaduto_passa()
    {
        Assert.True(await PrestagingSyncDescrizioni.TokenValidoAsync("Bearer " + Token(), Opzioni()));
    }

    [Fact]
    public async Task Senza_token_si_rifiuta()
    {
        Assert.False(await PrestagingSyncDescrizioni.TokenValidoAsync(null, Opzioni()));
        Assert.False(await PrestagingSyncDescrizioni.TokenValidoAsync("", Opzioni()));
        Assert.False(await PrestagingSyncDescrizioni.TokenValidoAsync("Bearer ", Opzioni()));
        Assert.False(await PrestagingSyncDescrizioni.TokenValidoAsync("Bearer non-un-jwt", Opzioni()));
    }

    [Fact]
    public async Task Un_token_firmato_con_un_altra_chiave_si_rifiuta()
    {
        string altro = Token(chiave: "un-altra-chiave-lunga-almeno-32-byte!!");
        Assert.False(await PrestagingSyncDescrizioni.TokenValidoAsync("Bearer " + altro, Opzioni()));
    }

    [Fact]
    public async Task Un_token_scaduto_si_rifiuta()
    {
        string scaduto = Token(emesso: DateTime.UtcNow.AddHours(-2), scadenza: DateTime.UtcNow.AddHours(-1));
        Assert.False(await PrestagingSyncDescrizioni.TokenValidoAsync("Bearer " + scaduto, Opzioni()));
    }

    [Fact]
    public async Task Emittente_o_destinatario_diversi_si_rifiutano()
    {
        Assert.False(await PrestagingSyncDescrizioni.TokenValidoAsync("Bearer " + Token(emittente: "altro"), Opzioni()));
        Assert.False(await PrestagingSyncDescrizioni.TokenValidoAsync("Bearer " + Token(destinatario: "altro"), Opzioni()));
    }

    [Fact]
    public async Task Senza_chiave_configurata_nessun_token_passa()
    {
        Assert.False(Opzioni(null).Configurata);
        Assert.False(Opzioni("corta").Configurata);
        Assert.False(await PrestagingSyncDescrizioni.TokenValidoAsync("Bearer " + Token(), Opzioni(null)));
    }
}
