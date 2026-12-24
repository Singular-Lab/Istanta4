using Istanta.Utility;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-4ea3000e: nella vista Sottogruppi del revisore il Salva delle note per impaginato (e di ogni
/// campo del dato del tracciato) partiva con il codice del sottogruppo, che il server cercava fra i
/// codici gruppo: nessun record, salvataggio fallito, bordo rosso che restava. Il sottogruppo sta nel
/// dato del record, alla voce Scatto.CodiceSottogruppo.
/// </summary>
public class CampoDatoTracciatoSottogruppoTests
{
    private const string Gruppo = "103902,15862,539753";
    private const string Sottogruppo = "15862,539753";

    private static string Dato(string? sottogruppo)
        => sottogruppo == null
            ? "{\"Referenza.Codice\":\"15862\"}"
            : "{\"Referenza.Codice\":\"15862\",\"Scatto.CodiceSottogruppo\":\"" + sottogruppo + "\"}";

    [Fact]
    public void Nella_vista_Sottogruppi_si_scrive_il_record_del_sottogruppo()
    {
        Assert.True(RevisioneSottogruppi.RecordDelCampoSalvato("15862", Gruppo, Dato(Sottogruppo), Sottogruppo, true));
    }

    [Fact]
    public void Un_record_dello_stesso_gruppo_in_un_altro_sottogruppo_non_si_scrive()
    {
        Assert.False(RevisioneSottogruppi.RecordDelCampoSalvato("103902", Gruppo, Dato("103902,15862"), Sottogruppo, true));
        Assert.False(RevisioneSottogruppi.RecordDelCampoSalvato("103902", Gruppo, Dato(null), Sottogruppo, true));
    }

    [Fact]
    public void Nella_vista_Sottogruppi_il_codice_del_gruppo_scrive_tutto_il_gruppo()
    {
        Assert.True(RevisioneSottogruppi.RecordDelCampoSalvato("103902", Gruppo, Dato("103902,15862"), Gruppo, true));
        Assert.True(RevisioneSottogruppi.RecordDelCampoSalvato("15862", Gruppo, Dato(Sottogruppo), Gruppo, true));
    }

    [Fact]
    public void Fuori_dalla_vista_Sottogruppi_conta_solo_il_codice_gruppo()
    {
        Assert.False(RevisioneSottogruppi.RecordDelCampoSalvato("15862", Gruppo, Dato(Sottogruppo), Sottogruppo, false));
        Assert.True(RevisioneSottogruppi.RecordDelCampoSalvato("15862", Gruppo, Dato(Sottogruppo), Gruppo, false));
    }

    [Fact]
    public void Una_referenza_singola_vale_per_il_suo_codice()
    {
        Assert.True(RevisioneSottogruppi.RecordDelCampoSalvato("15862", Gruppo, Dato(Sottogruppo), "15862", true));
        Assert.False(RevisioneSottogruppi.RecordDelCampoSalvato("539753", Gruppo, Dato(Sottogruppo), "15862", true));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("non e' json")]
    [InlineData("{\"Scatto.CodiceSottogruppo\":null}")]
    public void Un_dato_vuoto_o_illeggibile_non_lancia_e_non_porta_sottogruppo(string? dato)
    {
        Assert.Null(RevisioneSottogruppi.SottogruppoNelDato(dato));
        Assert.False(RevisioneSottogruppi.RecordDelCampoSalvato("15862", Gruppo, dato, Sottogruppo, true));
    }
}
