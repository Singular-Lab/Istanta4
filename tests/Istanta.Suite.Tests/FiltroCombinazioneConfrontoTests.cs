using System.Collections.Generic;
using System.IO;
using System.Linq;
using Istanta.Utility;
using IstantaLib;
using Newtonsoft.Json;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-1302: il filtro combinazioni della pagina Confronti. Una promo puo' avere piu' tracciati con lo
/// stesso canale e area, distinti dal contesto del tracciato (il tema MC): la tendina li deve mostrare
/// come voci diverse, e scegliendone una il confronto deve usare solo quel tracciato.
/// </summary>
public class FiltroCombinazioneConfrontoTests
{
    private const string Canale = "c-cn";
    private const string Area = "a-sa";

    private static string Contesto(params (string nome, string valore)[] campi) =>
        JsonConvert.SerializeObject(campi.Select(c => new FicoContextField { nome_field = c.nome, user_value = c.valore }).ToList());

    private static string Sorgente(string relativo) =>
        File.ReadAllText(DllAgenziaLibTests.TrovaFile(relativo)).Replace("\r", "");

    /* ---- il valore della voce ---- */

    [Fact]
    public void Un_tracciato_senza_contesto_tiene_il_valore_di_prima()
    {
        Assert.Equal("c-cn_a-sa", FiltroCombinazioneConfronto.Chiave(Canale, Area, (string?)null));
        Assert.Equal("c-cn_a-sa", FiltroCombinazioneConfronto.Chiave(Canale, Area, ""));
        Assert.Equal("c-cn_a-sa", FiltroCombinazioneConfronto.Chiave(Canale, Area, "[]"));
        Assert.Equal("c-cn_a-sa", FiltroCombinazioneConfronto.Chiave(Canale, Area, "{rotto"));
    }

    [Fact]
    public void Il_tema_MC_e_nessun_tema_danno_valori_diversi()
    {
        string senza = FiltroCombinazioneConfronto.Chiave(Canale, Area, (string?)null);
        string mc = FiltroCombinazioneConfronto.Chiave(Canale, Area, Contesto(("tema", "MC")));
        string ric = FiltroCombinazioneConfronto.Chiave(Canale, Area, Contesto(("tema", "RIC")));

        Assert.Equal("c-cn_a-sa_tema=MC", mc);
        Assert.NotEqual(senza, mc);
        Assert.NotEqual(mc, ric);
    }

    [Fact]
    public void L_ordine_dei_campi_e_i_campi_vuoti_non_cambiano_il_valore()
    {
        string a = FiltroCombinazioneConfronto.Chiave(Canale, Area, Contesto(("tema", "MC"), ("reparto", "FRESCO")));
        string b = FiltroCombinazioneConfronto.Chiave(Canale, Area, Contesto(("reparto", "FRESCO"), ("note", " "), ("tema", "MC")));

        Assert.Equal(a, b);
        Assert.Equal("c-cn_a-sa", FiltroCombinazioneConfronto.Chiave(Canale, Area, Contesto(("tema", ""))));
    }

    [Fact]
    public void La_stessa_combinazione_con_lo_stesso_tema_ha_lo_stesso_valore_su_due_promo()
    {
        //La pagina propone sull'altra promo la combinazione scelta sulla prima: funziona se il valore
        //dipende solo da canale, area e contesto, non dal tracciato.
        var promo1 = FiltroCombinazioneConfronto.Voce(Canale, Area, "CN", "SA", Contesto(("tema", "MC")));
        var promo2 = FiltroCombinazioneConfronto.Voce(Canale, Area, "CN", "SA", Contesto(("tema", "MC")));

        Assert.Equal(promo1["id"], promo2["id"]);
    }

    /* ---- il filtro del confronto ---- */

    [Fact]
    public void Scegliendo_il_tema_MC_si_prende_solo_il_tracciato_con_tema_MC()
    {
        string filtro = FiltroCombinazioneConfronto.Chiave(Canale, Area, Contesto(("tema", "MC")));

        Assert.True(FiltroCombinazioneConfronto.Corrisponde(filtro, Canale, Area, Contesto(("tema", "MC"))));
        Assert.False(FiltroCombinazioneConfronto.Corrisponde(filtro, Canale, Area, (string?)null));
        Assert.False(FiltroCombinazioneConfronto.Corrisponde(filtro, Canale, "a-to", Contesto(("tema", "MC"))));
    }

    [Fact]
    public void Scegliendo_la_combinazione_senza_tema_si_lascia_fuori_quella_con_tema()
    {
        string filtro = FiltroCombinazioneConfronto.Chiave(Canale, Area, (string?)null);

        Assert.True(FiltroCombinazioneConfronto.Corrisponde(filtro, Canale, Area, "[]"));
        Assert.False(FiltroCombinazioneConfronto.Corrisponde(filtro, Canale, Area, Contesto(("tema", "MC"))));
    }

    [Fact]
    public void Il_contesto_di_un_importazione_si_confronta_come_quello_di_un_tracciato()
    {
        string filtro = FiltroCombinazioneConfronto.Chiave(Canale, Area, Contesto(("tema", "MC")));
        var contestoImportazione = new List<FicoContextField> { new FicoContextField { nome_field = "tema", user_value = "MC" } };

        Assert.True(FiltroCombinazioneConfronto.Corrisponde(filtro, Canale, Area, contestoImportazione));
        Assert.False(FiltroCombinazioneConfronto.Corrisponde(filtro, Canale, Area, new List<FicoContextField>()));
    }

    [Fact]
    public void Tutte_le_combinazioni_prende_ogni_tracciato()
    {
        Assert.True(FiltroCombinazioneConfronto.Corrisponde(FiltroCombinazioneConfronto.Tutte, Canale, Area, Contesto(("tema", "MC"))));
        Assert.True(FiltroCombinazioneConfronto.Corrisponde(FiltroCombinazioneConfronto.Tutte, "x", "y", (string?)null));
    }

    /* ---- le voci della tendina ---- */

    [Fact]
    public void La_tendina_ha_una_voce_per_contesto_e_nessun_doppione()
    {
        var voci = FiltroCombinazioneConfronto.VociDistinte(new[]
        {
            FiltroCombinazioneConfronto.Voce(Canale, Area, "CN", "SA", null),
            FiltroCombinazioneConfronto.Voce(Canale, Area, "CN", "SA", Contesto(("tema", "MC"))),
            FiltroCombinazioneConfronto.Voce(Canale, Area, "CN", "SA", Contesto(("tema", "MC"))),
            FiltroCombinazioneConfronto.Voce("c-ss", "a-to", "SS", "TO", null),
        });

        Assert.Equal(new[] { "CN_SA", "CN_SA", "SS_TO" }, voci.Select(v => v["titolo"]));
        Assert.Equal(3, voci.Select(v => v["id"]).Distinct().Count());
        Assert.Equal("", voci[0]["contesto"]);
        Assert.Contains("MC", voci[1]["contesto"]);
    }

    /* ---- dove si usa ---- */

    [Fact]
    public void Il_controller_dei_confronti_usa_il_filtro_con_il_contesto()
    {
        string controller = Sorgente("Istanta/Controllers/ConfrontiController.cs");

        //Le voci della tendina, per la promo master e per quella di confronto.
        Assert.Equal(2, controller.Split("FiltroCombinazioneConfronto.Voce(").Length - 1);
        //I tre filtri del confronto: promo master, promo di confronto, importazione in attesa.
        Assert.Equal(3, controller.Split("FiltroCombinazioneConfronto.Corrisponde(").Length - 1);
        //Nessun filtro rimasto sui soli guid di canale e area.
        Assert.DoesNotContain("filtroCombinazioneMaster.Split('_')", controller);
        Assert.DoesNotContain("filtroCombinazioneSlave.Split('_')", controller);
    }
}
