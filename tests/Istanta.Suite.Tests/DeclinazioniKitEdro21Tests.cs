using AgenziaLib;
using IstantaLib;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-266dc867: nel PoP di Edro21 il baffo prende _SeD o _FID dalle declinazioni del kit (isSed,
/// isFidelity). Ogni chiave si legge dalla declinazione in cui si trova: prima isFidelity si leggeva da
/// quella SeD, e un kit con la sola declinazione Fidelity faceva cadere l'esportazione.
/// </summary>
public class DeclinazioniKitEdro21Tests
{
    private static FicoCombinazioniKitDeclinazione Declinazione(string chiave, string? valore) => new FicoCombinazioniKitDeclinazione
    {
        titolo = chiave,
        proprieta = new List<FicoCombinazioniKitDeclinazioneProprieta>
        {
            new FicoCombinazioniKitDeclinazioneProprieta { idChiave = 1, chiaveCompilata = chiave, valore = valore! }
        }
    };

    [Fact]
    public void Con_la_sola_declinazione_Fidelity_vale_Fidelity_senza_errori()
    {
        var declinazioni = new List<FicoCombinazioniKitDeclinazione> { Declinazione(DeclinazioniKitEdro21.ChiaveFidelity, "True") };

        Assert.True(DeclinazioniKitEdro21.Vale(declinazioni, DeclinazioniKitEdro21.ChiaveFidelity));
        Assert.False(DeclinazioniKitEdro21.Vale(declinazioni, DeclinazioniKitEdro21.ChiaveSed));
    }

    [Fact]
    public void Con_tutte_e_due_ognuna_legge_il_suo_valore()
    {
        var declinazioni = new List<FicoCombinazioniKitDeclinazione>
        {
            Declinazione(DeclinazioniKitEdro21.ChiaveSed, "false"),
            Declinazione(DeclinazioniKitEdro21.ChiaveFidelity, "true")
        };

        Assert.False(DeclinazioniKitEdro21.Vale(declinazioni, DeclinazioniKitEdro21.ChiaveSed));
        Assert.True(DeclinazioniKitEdro21.Vale(declinazioni, DeclinazioniKitEdro21.ChiaveFidelity));
    }

    // La configurazione di oggi (SourceDeclinazioniKit di Edro21) ha il solo codice "tipo": il baffo resta _P o _A.
    [Fact]
    public void Senza_le_chiavi_non_vale_niente()
    {
        Assert.False(DeclinazioniKitEdro21.Vale(null!, DeclinazioniKitEdro21.ChiaveFidelity));
        Assert.False(DeclinazioniKitEdro21.Vale(new List<FicoCombinazioniKitDeclinazione>(), DeclinazioniKitEdro21.ChiaveSed));
        Assert.False(DeclinazioniKitEdro21.Vale(new List<FicoCombinazioniKitDeclinazione> { Declinazione("tipo", "true") }, DeclinazioniKitEdro21.ChiaveFidelity));
        Assert.False(DeclinazioniKitEdro21.Vale(new List<FicoCombinazioniKitDeclinazione> { new FicoCombinazioniKitDeclinazione { titolo = "vuota", proprieta = null! } }, DeclinazioniKitEdro21.ChiaveSed));
        Assert.False(DeclinazioniKitEdro21.Vale(new List<FicoCombinazioniKitDeclinazione> { Declinazione(DeclinazioniKitEdro21.ChiaveFidelity, null) }, DeclinazioniKitEdro21.ChiaveFidelity));
    }
}
