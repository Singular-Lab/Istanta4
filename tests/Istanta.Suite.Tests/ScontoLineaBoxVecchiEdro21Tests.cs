using System;
using System.Collections.Generic;
using System.Linq;
using AgenziaLib;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// IST-635, secondo giro (risposte del cliente del 2026-12-24): lo sconto linea mostra sempre e solo lo
/// sconto grande. Nei box del format vecchio restava un prezzo: quello al kg con l'euro davanti
/// (prezzo_offerta_EURprima) nel BOX1 e nel BOX12 del canale SC e nei Bassi e Fissi (BOX40, BOX41) di ogni
/// canale con le meccaniche _ofalkg, e i prezzi all'etto nel BOX6 del boxetto. Ora, a campi finiti,
/// esportaVolantino toglie ogni prezzo (ScontoLineaEdro21.CampiDaTogliere). Nel Benessity il RUOLO
/// "sconto linea" toglie anche l'esempio, come la forzatura. I PoP restano come prima.
///
/// I casi usano le combinazioni nei box dove le regole del CssFramework di Edro21 le mandano: il boxetto nel
/// BOX6, _sdb e _bdp nel BOX12, l'etichetta IS BASSI E FISSI nel BOX40 e nel BOX41.
/// </summary>
public class ScontoLineaBoxVecchiEdro21Tests
{
    private static List<JObject> Records(JObject uscita)
    {
        Assert.Equal("", uscita["errors"]!.ToString());
        var records = ((JArray)uscita["records"]!).OfType<JObject>().ToList();
        Assert.NotEmpty(records);
        return records;
    }

    private static Dictionary<string, string> Compilati(JObject record) => ((JArray?)record["compiledFields"] ?? new JArray())
        .OfType<JObject>().ToDictionary(c => c["labelName"]!.ToString(), c => c["content"]?.ToString() ?? "");

    private static string[] Prezzi(JObject record) => Compilati(record).Keys.Where(ScontoLineaEdro21.EPrezzo).ToArray();

    private static EsportazioneEdro21BoxVecchiTests.Caso Caso(string box, string combinazione, string canale, string modo, string materiale = "")
    {
        var caso = new EsportazioneEdro21BoxVecchiTests.Caso
        {
            Id = combinazione, Box = box, Combinazione = combinazione, Canale = canale, Materiale = materiale,
            ScontoFID = combinazione.Contains("FID") ? 42 : 0, ScontoMM = combinazione.Contains("FID") ? 0 : 42
        };
        if (box == "BOX40" || box == "BOX41")
        {
            caso.Etichette = new[] { "IS BASSI E FISSI" };
        }
        if (modo == "forzato")
        {
            caso.ScontoLineaForzato = true;
        }
        else if (modo == "curaPersona")
        {
            //Il numero del reparto viene dal segmento, come in produzione; i prezzi diversi fanno lo sconto linea.
            caso.Reparto = "9";
            caso.Segmento = EsportazioneEdro21BoxVecchiTests.SegmentoPersona;
            caso.PrezzoSecondoMembro = "1,99";
        }
        return caso;
    }

    [Theory]
    //Prezzo al kg con l'euro davanti nel canale SC: la domanda A al cliente.
    [InlineData("BOX1", "PERCENTO_MM_ALL_KgL_ofalkg", "SC", "forzato", "")]
    [InlineData("BOX1", "PERCENTO_FID_ALL_KgL_ofalkg", "SC", "curaPersona", "")]
    [InlineData("BOX1", "PERCENTO_MM_ALL_KgL_focus_ofalkg", "SC", "forzato", "")]
    [InlineData("BOX12", "PERCENTO_FID_ALL_KgL_bdp_ofalkg", "SC", "curaPersona", "")]
    [InlineData("BOX12", "PERCENTO_MM_ALL_KgL_sdb_ofalkg", "SC", "forzato", "")]
    //Bassi e Fissi, in ogni canale.
    [InlineData("BOX41", "PERCENTO_MM_ALL_KgL_ofalkg", "SS", "forzato", "")]
    [InlineData("BOX41", "PERCENTO_FID_ALL_KgL_ofalkg", "CY", "curaPersona", "")]
    [InlineData("BOX40", "PERCENTO_FID_ALL_KgL_mercato_ofalkg", "SC", "forzato", "")]
    [InlineData("BOX40", "PERCENTO_MM_ALL_KgL_ofalkg", "SS", "curaPersona", "")]
    //Boxetto: i prezzi all'etto, solo con la forzatura (la cura persona non ha il boxetto).
    [InlineData("BOX6", "PERCENTO_MM_ALL_boxetto", "SS", "forzato", "")]
    [InlineData("BOX6", "PERCENTO_MM_ALL_boxetto", "SC", "forzato", "")]
    [InlineData("BOX6", "PERCENTO_MM_ALL_evento_boxetto", "CY", "forzato", "")]
    [InlineData("BOX6", "PERCENTO_MM_ALL_bdp_boxetto", "SS", "forzato", "INT")]
    //I casi che erano gia' giusti restano giusti.
    [InlineData("BOX1", "PERCENTO_MM_ALL_KgL_ofalkg", "SS", "forzato", "")]
    [InlineData("BOX1", "PERCENTO_FID_ALL", "SS", "curaPersona", "")]
    public void Nei_box_vecchi_lo_sconto_linea_porta_solo_lo_sconto(string box, string combinazione, string canale, string modo, string materiale)
    {
        var records = Records(EsportazioneEdro21BoxVecchiTests.Esegui(Caso(box, combinazione, canale, modo, materiale)));
        Assert.All(records, r =>
        {
            Assert.Empty(Prezzi(r));
            var compilati = Compilati(r);
            Assert.Contains("descrizione", compilati.Keys);
            //Nei Bassi e Fissi lo sconto delle meccaniche ALL non e' un campo del box nemmeno senza sconto linea.
            if (box != "BOX40" && box != "BOX41")
            {
                Assert.True(compilati.ContainsKey("sconto_norm") || compilati.ContainsKey("sconto_fid") || compilati.ContainsKey("sconto"),
                    "lo sconto resta: " + string.Join(", ", compilati.Keys));
            }
        });
    }

    [Theory]
    [InlineData("BOX1", "PERCENTO_MM_ALL_KgL_ofalkg", "SC", "prezzo_offerta_EURprima")]
    [InlineData("BOX41", "PERCENTO_FID_ALL_KgL_ofalkg", "SS", "prezzo_offerta_EURprima")]
    [InlineData("BOX6", "PERCENTO_MM_ALL_boxetto", "SS", "campo_offerta_etto")]
    public void Senza_sconto_linea_i_prezzi_restano(string box, string combinazione, string canale, string prezzo)
    {
        var records = Records(EsportazioneEdro21BoxVecchiTests.Esegui(Caso(box, combinazione, canale, "nessuno")));
        Assert.All(records, r => Assert.Contains(prezzo, Compilati(r).Keys));
    }

    [Fact]
    public void Il_prezzo_al_kg_con_l_euro_davanti_resta_fuori_dallo_sconto_linea()
    {
        var records = Records(EsportazioneEdro21BoxVecchiTests.Esegui(Caso("BOX1", "PERCENTO_MM_ALL_KgL_ofalkg", "SC", "nessuno")));
        Assert.Equal("€ 2,78", Compilati(records[0])["prezzo_offerta_EURprima"]);
    }

    private static string Descrizione(JObject record) => Compilati(record).TryGetValue("descrizione", out var d) ? d : "";

    private static EsportazioneEdro21BoxVecchiTests.Caso CasoBenessityConEsempio(string ruolo, bool forzato = false)
    {
        var caso = new EsportazioneEdro21BoxVecchiTests.Caso
        {
            Id = "BY-esempio", Box = "BOX1_BY", Combinazione = "PERCENTO_MM_ALL", Canale = "BY", Ruolo = ruolo,
            ScontoMM = 42, NotaEsempio = "esempio", DescrizioneEsempio = "es. gusto prova", PrezzoSecondoMembro = "1,39"
        };
        if (forzato)
        {
            caso.ScontoLineaForzato = true;
        }
        return caso;
    }

    [Fact]
    public void Nel_Benessity_il_RUOLO_sconto_linea_toglie_l_esempio()
    {
        var records = Records(EsportazioneEdro21BoxVecchiTests.Esegui(CasoBenessityConEsempio("SCONTO LINEA")));
        Assert.All(records, r => Assert.DoesNotContain("es. gusto prova", Descrizione(r)));
        Assert.All(records, r => Assert.Empty(Prezzi(r)));
    }

    [Fact]
    public void Nel_Benessity_senza_sconto_linea_l_esempio_resta()
    {
        var records = Records(EsportazioneEdro21BoxVecchiTests.Esegui(CasoBenessityConEsempio("BASE")));
        Assert.Contains(records, r => Descrizione(r).Contains("es. gusto prova"));
    }

    [Fact]
    public void Nel_Benessity_la_forzatura_toglie_l_esempio_come_prima()
    {
        var records = Records(EsportazioneEdro21BoxVecchiTests.Esegui(CasoBenessityConEsempio("BASE", forzato: true)));
        Assert.All(records, r => Assert.DoesNotContain("es. gusto prova", Descrizione(r)));
    }

    [Fact]
    public void Fuori_dal_Benessity_il_RUOLO_sconto_linea_non_toglie_l_esempio()
    {
        var caso = CasoBenessityConEsempio("SCONTO LINEA");
        caso.Box = "BOX1";
        caso.Canale = "SS";
        var records = Records(EsportazioneEdro21BoxVecchiTests.Esegui(caso));
        Assert.Contains(records, r => Descrizione(r).Contains("es. gusto prova"));
    }

    [Fact]
    public void I_cartelli_PoP_restano_come_prima()
    {
        //Il PoP non ha la regola: con la forzatura esce come senza.
        var forzato = EsportazioneEdro21BoxVecchiTests.Esegui(Caso("BOX1", "PERCENTO_MM_ALL_KgL_ofalkg", "SS", "forzato"), pop: true);
        var normale = EsportazioneEdro21BoxVecchiTests.Esegui(Caso("BOX1", "PERCENTO_MM_ALL_KgL_ofalkg", "SS", "nessuno"), pop: true);
        Assert.Equal(Records(normale).Select(r => string.Join("|", Prezzi(r))), Records(forzato).Select(r => string.Join("|", Prezzi(r))));
    }

    [Fact]
    public void CampiDaTogliere_prende_ogni_prezzo_e_lascia_il_resto()
    {
        var etichette = new[]
        {
            "sconto_norm", "sconto_fid", "descrizione", "PezzConf_NM", "M_MM", "sconto_effettivo_grande",
            "prezzo_offerta", "prezzo_offerta_EURprima", "prezzo_offerta_etto", "prezzo_offerta_etto_EURprima",
            "campo_offerta_etto", "campo_offerta_ofalkg", "stringa_etto", "prezzo_NOofferta_1pezzo_EURprima"
        };
        var daTogliere = ScontoLineaEdro21.CampiDaTogliere(etichette);
        Assert.Equal(new[]
        {
            "prezzo_offerta_gruppo", "campo_offerta", "campo_offerta_KgL_sconto",
            "prezzo_offerta", "prezzo_offerta_EURprima", "prezzo_offerta_etto", "prezzo_offerta_etto_EURprima",
            "campo_offerta_etto", "campo_offerta_ofalkg", "stringa_etto", "prezzo_NOofferta_1pezzo_EURprima"
        }, daTogliere);
        Assert.Equal(ScontoLineaEdro21.CampiSenzaPrezzi, ScontoLineaEdro21.CampiDaTogliere(null));
    }
}
