using AgenziaLib;
using IstantaLib;
using Xunit;
using DbACPVAgenzia = AgenziaLib.Tipi.DbACPV;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-2a519749: i nomi dei file di un kit maschera (NamingConventionUtility.Decode). La libreria del
/// cliente sceglie la strada (IAgenzia.StradaNomiMaschera, di default Pilota): Pilota come oggi, con
/// canale e area del pilota; Maschera con le sigle della maschera e il titolo del kit maschera; Composta
/// con le sigle dei membri scelti una accanto all'altra. Un kit normale ha i nomi di sempre.
/// Esempio: canale proxy PRX = SS + CN + CY, area LA, pilota SS/LA.
/// </summary>
public class NomiKitMascheraTests
{
    private const string CanaleProxy = "c-prx";
    private const string CanaleSS = "c-ss";
    private const string CanaleCN = "c-cn";
    private const string CanaleCY = "c-cy";
    private const string AreaLA = "a-la";

    /// Famila con la strada scelta dal test: ridefinisce solo StradaNomiMaschera.
    private class FamilaConStrada : Famila, IAgenzia
    {
        private readonly StradaNomiMaschera strada;
        public FamilaConStrada(StradaNomiMaschera strada) { this.strada = strada; }
        StradaNomiMaschera IAgenzia.StradaNomiMaschera(FicoRuntimeKit kit, TipoDiExport tipo) => strada;
    }

    private static readonly TipoDiExport Pdf = new() { guidID = "te1", codice = "PDF", titolo = "PDF", guidIdNamingConvention = "nc1" };

    /// Regola: canale + area + "_" + titolo del kit.
    private static FicoNamingConvention Regola() => new()
    {
        components = new List<FicoNamingConventionComponent>
        {
            new() { Id = "c1", Nome = "Tracciato.GuidCanale" },
            new() { Id = "c2", Nome = "Tracciato.GuidArea" },
            new() { Id = "c3", Nome = "Kit.titolo" }
        },
        combinazioni = new List<FicoNamingConventionCombinazione>
        {
            new() { guidId = "nc1", combinazione = new List<string> { "c1", "c2", "_", "c3" } }
        }
    };

    private static DbACPVAgenzia Acpv() => new()
    {
        canali = new List<Canale>
        {
            new() { guidID = CanaleProxy, sigla = "PRX", proxy = new List<string> { CanaleSS, CanaleCN, CanaleCY } },
            new() { guidID = CanaleSS, sigla = "SS" },
            new() { guidID = CanaleCN, sigla = "CN" },
            new() { guidID = CanaleCY, sigla = "CY" }
        },
        aree = new List<Area> { new() { guidID = AreaLA, sigla = "LA" } },
        combinazioni = new()
    };

    /// Il contesto del tracciato del pilota: canale SS, area LA.
    private static List<FicoContextField> ContestoPilota() => new()
    {
        new() { nome_field = "GuidCanale", user_value = CanaleSS },
        new() { nome_field = "GuidArea", user_value = AreaLA }
    };

    private static FicoRuntimeKit KitNormale() => new()
    {
        guidId = "r-ss", guidCanale = CanaleSS, guidArea = AreaLA, titolo = "Dicembre SS/LA"
    };

    private static FicoRuntimeKit KitConMaschera(bool conScelta = true)
    {
        var kit = KitNormale();
        kit.titolo = "Dicembre PRX/LA";
        kit.maschera = new FicoMascheraKit
        {
            guidIdKitMaschera = "km1",
            guidCanaleMaschera = CanaleProxy,
            guidAreaMaschera = AreaLA,
            titolo = "Volantino maschera",
            canali = new List<string> { CanaleSS, CanaleCN, CanaleCY },
            aree = new List<string> { AreaLA },
            scelta = conScelta ? new FicoSelezioneMaschera { canali = new List<string> { CanaleSS, CanaleCY }, aree = new List<string> { AreaLA } } : null,
            pilota = new FicoMascheraFiglio { guidIdRuntime = "r-ss", guidCanale = CanaleSS, guidArea = AreaLA }
        };
        return kit;
    }

    private static string Nome(FicoRuntimeKit kit, IAgenzia? agenzia) =>
        NamingConventionUtility.Decode(Pdf, new List<FicoContextField>(), ContestoPilota(), kit, Acpv(), Regola(), null, null, agenzia, null);

    [Fact]
    public void Di_default_la_strada_e_Pilota()
    {
        IAgenzia agenzia = new Famila();

        Assert.Equal(StradaNomiMaschera.Pilota, agenzia.StradaNomiMaschera(KitConMaschera(), Pdf));
    }

    [Fact]
    public void Un_kit_normale_ha_i_nomi_di_sempre_qualunque_strada()
    {
        Assert.Equal("SSLA_Dicembre_SS_LA.pdf", Nome(KitNormale(), null));
        Assert.Equal("SSLA_Dicembre_SS_LA.pdf", Nome(KitNormale(), new Famila()));
        Assert.Equal("SSLA_Dicembre_SS_LA.pdf", Nome(KitNormale(), new FamilaConStrada(StradaNomiMaschera.Maschera)));
        Assert.Equal("SSLA_Dicembre_SS_LA.pdf", Nome(KitNormale(), new FamilaConStrada(StradaNomiMaschera.Composta)));
    }

    [Fact]
    public void Con_la_strada_Pilota_il_kit_maschera_si_chiama_come_il_pilota()
    {
        Assert.Equal("SSLA_Dicembre_PRX_LA.pdf", Nome(KitConMaschera(), new Famila()));
        Assert.Equal("SSLA_Dicembre_PRX_LA.pdf", Nome(KitConMaschera(), new FamilaConStrada(StradaNomiMaschera.Pilota)));
        //Senza istanza dell'agenzia (alcune chiamate di Decode) resta Pilota.
        Assert.Equal("SSLA_Dicembre_PRX_LA.pdf", Nome(KitConMaschera(), null));
    }

    [Fact]
    public void Con_la_strada_Maschera_canale_area_e_titolo_sono_quelli_della_maschera()
    {
        Assert.Equal("PRXLA_Volantino_maschera.pdf", Nome(KitConMaschera(), new FamilaConStrada(StradaNomiMaschera.Maschera)));
    }

    [Fact]
    public void Con_la_strada_Composta_canale_e_area_sono_le_sigle_dei_membri_scelti()
    {
        //Membri scelti SS e CY, nell'ordine dato e senza separatore; il titolo resta quello del kit.
        Assert.Equal("SSCYLA_Dicembre_PRX_LA.pdf", Nome(KitConMaschera(), new FamilaConStrada(StradaNomiMaschera.Composta)));
    }

    [Fact]
    public void Composta_senza_scelta_resta_come_il_pilota()
    {
        Assert.Equal("SSLA_Dicembre_PRX_LA.pdf", Nome(KitConMaschera(conScelta: false), new FamilaConStrada(StradaNomiMaschera.Composta)));
    }

    [Fact]
    public void Le_sigle_della_maschera_valgono_solo_per_i_componenti_canale_e_area()
    {
        var acpv = Acpv();
        var kit = KitConMaschera();

        Assert.Equal("PRX", NamingConventionUtility.SiglaAsseMaschera(StradaNomiMaschera.Maschera, kit, acpv, "GuidCanale"));
        Assert.Equal("LA", NamingConventionUtility.SiglaAsseMaschera(StradaNomiMaschera.Maschera, kit, acpv, "GuidArea"));
        Assert.Equal("SSCY", NamingConventionUtility.SiglaAsseMaschera(StradaNomiMaschera.Composta, kit, acpv, "GuidCanale"));
        Assert.Null(NamingConventionUtility.SiglaAsseMaschera(StradaNomiMaschera.Maschera, kit, acpv, "Firma"));
        Assert.Null(NamingConventionUtility.SiglaAsseMaschera(StradaNomiMaschera.Pilota, kit, acpv, "GuidCanale"));
        Assert.Null(NamingConventionUtility.SiglaAsseMaschera(StradaNomiMaschera.Maschera, KitNormale(), acpv, "GuidCanale"));
        Assert.Null(NamingConventionUtility.SiglaAsseMaschera(StradaNomiMaschera.Maschera, kit, null!, "GuidCanale"));
    }
}
