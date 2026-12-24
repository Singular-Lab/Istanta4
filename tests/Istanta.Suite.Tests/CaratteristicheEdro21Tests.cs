using AgenziaLib;
using IstantaLib;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;
using Caso = Istanta.Suite.Tests.EsportazioneEdro21BoxVecchiTests.Caso;

namespace Istanta.Suite.Tests;

/// <summary>
/// IST-614: le caratteristiche del prodotto nella descrizione di Edro21. Il campo Caratteristiche del revisore
/// (Extra della descrizione) esce in fondo alla descrizione, su una riga nuova dopo l'esempio o la grammatura,
/// solo se la mappa stili ha uno stile per descr_caratteristiche nella meccanica del box, nel format nuovo come
/// nel vecchio. Vale il campo del gruppo; la referenza singola vale come gruppo di una sola referenza.
/// </summary>
public class CaratteristicheEdro21Tests
{
    private const string Testo = "integratori alimentari studiati per supportare l'organismo";
    private const string StileBY = "DES_descr_caratteristiche_BY";

    private static string Source(string nome) => File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/" + nome));

    /// La descrizione della referenza 900001 (la primaria, o la singola).
    private static string Descrizione(Caso caso)
    {
        var uscita = EsportazioneEdro21BoxVecchiTests.Esegui(caso);
        Assert.Equal("", uscita["errors"]!.ToString());
        var record = ((JArray)uscita["records"]!).OfType<JObject>()
            .First(r => r["Referenza.Codice"]?.ToString() == "900001");
        return record["compiledFields"]!.Single(c => c["labelName"]!.ToString() == "descrizione")["content"]!.ToString();
    }

    private static Caso Benessity(string combinazione = "TP_MM", Action<Caso>? prepara = null)
    {
        var caso = new Caso { Id = combinazione, Box = Edro21.BoxBenessity.Codice, Combinazione = combinazione, Canale = "BY", Area = "TO" };
        prepara?.Invoke(caso);
        return caso;
    }

    /// Gruppo di due referenze con lo stesso prezzo, primaria con la nota che chiede l'esempio.
    private static void GruppoConEsempio(Caso c)
    {
        c.PrezzoSecondoMembro = c.PrezzoOfferta;
        c.NotaEsempio = "Necessario esempio";
        c.DescrizioneEsempio = "longevity salute articolare\nconf. da 60 capsule";
    }

    [Fact]
    public void Nel_gruppo_le_caratteristiche_seguono_l_esempio_su_una_riga_nuova()
    {
        var descrizione = Descrizione(Benessity(prepara: c => { GruppoConEsempio(c); c.CaratteristicheGruppo = Testo; }));

        Assert.EndsWith("<" + StileBY + ">\n" + Testo + "</" + StileBY + ">", descrizione);
        Assert.True(descrizione.IndexOf("DES_descr_es_BY", StringComparison.Ordinal) >= 0);
        Assert.True(descrizione.IndexOf("DES_descr_es_BY", StringComparison.Ordinal) < descrizione.IndexOf(StileBY, StringComparison.Ordinal));
    }

    [Fact]
    public void Nella_referenza_singola_le_caratteristiche_seguono_la_grammatura()
    {
        var descrizione = Descrizione(Benessity(prepara: c => { c.Descrizione4 = "5 ml"; c.Caratteristiche = Testo; }));

        Assert.EndsWith("<DES_descr_gr_BY>5 ml</DES_descr_gr_BY><" + StileBY + ">\n" + Testo + "</" + StileBY + ">", descrizione);
    }

    [Fact]
    public void Le_caratteristiche_della_sola_referenza_di_un_gruppo_non_escono()
    {
        var descrizione = Descrizione(Benessity(prepara: c => { GruppoConEsempio(c); c.Caratteristiche = Testo; c.CaratteristicheGruppo = ""; }));

        Assert.DoesNotContain(StileBY, descrizione);
        Assert.DoesNotContain(Testo, descrizione);
    }

    [Fact]
    public void Un_campo_di_soli_spazi_non_esce()
    {
        var descrizione = Descrizione(Benessity(prepara: c => c.Caratteristiche = "  \n "));

        Assert.DoesNotContain(StileBY, descrizione);
    }

    [Fact]
    public void Senza_lo_stile_in_mappa_la_descrizione_resta_com_era()
    {
        // OA_BY non ha la riga descr_caratteristiche nella mappa del format nuovo.
        Assert.Equal(Descrizione(Benessity("OA")), Descrizione(Benessity("OA", c => c.Caratteristiche = Testo)));
        // Box del format vecchio nel canale SS: la mappa non ha la riga.
        Assert.Equal(Descrizione(new Caso { Id = "SS" }), Descrizione(new Caso { Id = "SS", Caratteristiche = Testo }));
    }

    [Fact]
    public void Nel_format_vecchio_vale_solo_la_riga_esatta_della_mappa()
    {
        var righe = new List<Stili>
        {
            new() { meccanica = "TP_MM", nome_campo = "descr_caratteristiche", stile = "DES_descr_caratteristiche" },
            new() { meccanica = "TP_MM_SC", nome_campo = "descr_caratteristiche", stile = "DES_descr_caratteristiche_SC" },
            new() { meccanica = "OA", nome_campo = "descr_caratteristiche", stile = "xxx" },
            new() { meccanica = "TP_FID", nome_campo = "descr_nome", stile = "DES_descr_nome" },
        };

        Assert.Equal("DES_descr_caratteristiche", CaratteristicheEdro21.StileFormatVecchio(righe, "TP_MM", "SS"));
        Assert.Equal("A.DES_descr_caratteristiche_SC", CaratteristicheEdro21.StileFormatVecchio(righe, "TP_MM", "SC"));
        Assert.Equal("", CaratteristicheEdro21.StileFormatVecchio(righe, "OA", "SS"));
        Assert.Equal("", CaratteristicheEdro21.StileFormatVecchio(righe, "TP_FID", "SS"));
        Assert.Equal("", CaratteristicheEdro21.StileFormatVecchio(null, "TP_MM", "SS"));
    }

    [Fact]
    public void Il_testo_viene_dal_gruppo_o_dalla_referenza_singola()
    {
        var gruppo = new JObject { ["caratteristiche"] = new JObject { ["type"] = "stringa", ["content"] = "del gruppo" } };
        var referenza = JsonConvert.SerializeObject(new { caratteristiche = new { type = "stringa", content = "della referenza" } });

        Assert.Equal("del gruppo", CaratteristicheEdro21.Testo(gruppo, referenza, singola: false));
        Assert.Equal("della referenza", CaratteristicheEdro21.Testo(gruppo, referenza, singola: true));
        Assert.Equal("", CaratteristicheEdro21.Testo(null, referenza, singola: false));
        Assert.Equal("", CaratteristicheEdro21.Testo(null, "non json", singola: true));
    }

    [Fact]
    public void La_mappa_ha_lo_stile_nelle_meccaniche_BY_con_prezzi_e_in_nessun_altra()
    {
        var mappa = JObject.Parse(Source("SourceMappaStili.json"));
        var righe = mappa["nuovoFormat"]!.Concat(mappa["stileList"]!)
            .Where(r => r["nome_campo"]?.ToString() == CaratteristicheEdro21.CampoMappa).ToList();

        Assert.Equal(25, righe.Count);
        Assert.All(righe, r =>
        {
            Assert.EndsWith("_BY", r["meccanica"]!.ToString());
            Assert.Equal(StileBY, r["stile"]!.ToString());
        });
        Assert.Contains(righe, r => r["meccanica"]!.ToString() == "TP_MM_BY");
        Assert.DoesNotContain(righe, r => r["meccanica"]!.ToString() == "OA_BY");
    }

    [Fact]
    public void Nella_scheda_ref_del_Plugin_le_caratteristiche_non_si_modificano()
    {
        var plugin = JObject.Parse(Source("SourceCustomPlugin.json"));
        Assert.Contains("DES_descr_caratteristiche", plugin["schemasNotEditable"]!.Select(s => s.ToString()));
    }
}
