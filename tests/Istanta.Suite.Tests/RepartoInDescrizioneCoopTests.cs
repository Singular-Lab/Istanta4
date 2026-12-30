using AgenziaLib;
using IstantaLib;
using Newtonsoft.Json;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// IST-678: nel volantino Coop delle aree A e A- la descrizione dei freschissimi, e dei freschi di SALUMI E
/// FORMAGGI e GASTRONOMIA E PROD. GASTRONOM., termina con la riga "Reparto x" nello stile DESCRIZIONE_REPARTO,
/// dopo la descrizione tipo e prima del max pezzi. Mai nelle aree B e B1, mai per i temi che contengono
/// FRES/FRESCHIS o SUPERPREZZI OF. Le azioni sul box la forzano (force_reparto = "x"), la tolgono ("no") o
/// tornano alla regola (""). Il PoP non cambia.
/// </summary>
public class RepartoInDescrizioneCoopTests
{
    private static string Sorgente() =>
        File.ReadAllText(DllAgenziaLibTests.TrovaFile("AgenziaLib/Coopfi.cs")).Replace("\r", "");

    private static AgenziaCustomPlugin Configurazione() =>
        JsonConvert.DeserializeObject<AgenziaCustomPlugin>(
            File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Coopfi/SourceCustomPlugin.json")).TrimStart('\uFEFF'))!;

    private static string Riga(string area, string settore, string reparto, string tema = "JOLLY", string forzatura = "") =>
        Coopfi.RigaDelRepartoInDescrizione(area, settore, reparto, tema, forzatura);

    /* ---- la traduzione del reparto ---- */

    [Theory]
    [InlineData("ORTOFRUTTA", "Reparto Ortofrutta")]
    [InlineData("CARNI BIANCHE", "Reparto Macelleria")]
    [InlineData("CARNI ROSSE", "Reparto Macelleria")]
    [InlineData("ELABORATI", "Reparto Macelleria")]
    [InlineData("PANE", "Reparto Forneria")]
    [InlineData("PASTICCERIA", "Reparto Forneria")]
    [InlineData("SALUMI E FORMAGGI", "Reparto Gastronomia")]
    [InlineData("GASTRONOMIA E PROD. GASTRONOM.", "Reparto Gastronomia")]
    [InlineData("PESCE", "Reparto Pescheria")]
    public void I_freschissimi_in_area_A_hanno_il_reparto_tradotto(string reparto, string atteso)
    {
        Assert.Equal(atteso, Riga("A", "FRESCHISSIMI", reparto));
        Assert.Equal(atteso, Riga("A-", "FRESCHISSIMI", reparto));
    }

    [Fact]
    public void Il_reparto_si_confronta_senza_maiuscole_e_spazi_ai_bordi()
    {
        Assert.Equal("Reparto Ortofrutta", Riga("A", " Freschissimi ", " ortofrutta "));
    }

    [Fact]
    public void Un_reparto_senza_traduzione_non_ha_la_riga_neanche_forzato()
    {
        Assert.Equal("", Riga("A", "FRESCHISSIMI", "LATTICINI"));
        Assert.Equal("", Riga("A", "FRESCHISSIMI", "DROGHERIA", forzatura: "x"));
        Assert.Equal("", Riga("A", "FRESCHISSIMI", ""));
    }

    /* ---- la regola ---- */

    [Theory]
    [InlineData("SALUMI E FORMAGGI", "Reparto Gastronomia")]
    [InlineData("GASTRONOMIA E PROD. GASTRONOM.", "Reparto Gastronomia")]
    public void I_freschi_di_salumi_e_formaggi_e_gastronomia_hanno_la_riga(string reparto, string atteso)
    {
        Assert.Equal(atteso, Riga("A", "FRESCHI", reparto));
        Assert.Equal(atteso, Riga("A-", "FRESCHI", reparto));
    }

    [Fact]
    public void Gli_altri_freschi_e_gli_altri_settori_non_hanno_la_riga()
    {
        Assert.Equal("", Riga("A", "FRESCHI", "ORTOFRUTTA"));
        Assert.Equal("", Riga("A", "FRESCHI", "PANE"));
        Assert.Equal("", Riga("A", "DROGHERIA", "SALUMI E FORMAGGI"));
        Assert.Equal("", Riga("A", "", "ORTOFRUTTA"));
    }

    [Theory]
    [InlineData("FRES/FRESCHIS+CONV.TAV")]
    [InlineData("fres/freschis")]
    [InlineData("SUPERPREZZI OF")]
    [InlineData("superprezzi of natale")]
    public void I_temi_esclusi_non_hanno_la_riga(string tema)
    {
        Assert.Equal("", Riga("A", "FRESCHISSIMI", "ORTOFRUTTA", tema));
        Assert.Equal("", Riga("A-", "FRESCHI", "SALUMI E FORMAGGI", tema));
    }

    [Theory]
    [InlineData("B")]
    [InlineData("B1")]
    [InlineData("")]
    [InlineData(null)]
    public void Fuori_dalle_aree_A_e_A_meno_la_riga_non_c_e_mai(string? area)
    {
        Assert.Equal("", Riga(area!, "FRESCHISSIMI", "ORTOFRUTTA"));
        Assert.Equal("", Riga(area!, "FRESCHISSIMI", "ORTOFRUTTA", forzatura: "x"));
    }

    /* ---- le forzature ---- */

    [Fact]
    public void La_forzatura_scrive_la_riga_anche_fuori_dalla_regola()
    {
        Assert.Equal("Reparto Forneria", Riga("A", "FRESCHISSIMI", "PANE", "FRES/FRESCHIS", "x"));
        Assert.Equal("Reparto Ortofrutta", Riga("A-", "FRESCHI", "ORTOFRUTTA", forzatura: "X"));
    }

    [Fact]
    public void La_rimozione_toglie_la_riga_anche_dentro_la_regola()
    {
        Assert.Equal("", Riga("A", "FRESCHISSIMI", "ORTOFRUTTA", forzatura: "no"));
        Assert.Equal("", Riga("A-", "FRESCHI", "SALUMI E FORMAGGI", forzatura: " NO "));
    }

    [Fact]
    public void Senza_forzatura_vale_la_regola()
    {
        Assert.Equal("Reparto Macelleria", Riga("A", "FRESCHISSIMI", "CARNI ROSSE", forzatura: null!));
        Assert.Equal("Reparto Macelleria", Riga("A", "FRESCHISSIMI", "CARNI ROSSE", forzatura: ""));
    }

    /* ---- dove sta nella descrizione ---- */

    [Fact]
    public void Nel_volantino_la_riga_sta_dopo_la_descrizione_tipo_e_prima_del_max_pezzi()
    {
        string coop = Sorgente();
        string volantino = coop.Substring(coop.IndexOf("public TracciatoResultKit esportaVolantino(", StringComparison.Ordinal));

        int tipo = volantino.IndexOf("descrizione += $\"<{stileDescr3}>{Descrizione3}</{stileDescr3}>\";", StringComparison.Ordinal);
        int reparto = volantino.IndexOf("descrizione += $\"<DESCRIZIONE_REPARTO>\\n{rigaReparto}</DESCRIZIONE_REPARTO>\";", StringComparison.Ordinal);
        int maxPezzi = volantino.IndexOf("if (specialDescr_max_pezzi_accodato_a_descrizione != \"\")", tipo, StringComparison.Ordinal);
        Assert.True(tipo > 0 && reparto > tipo && maxPezzi > reparto, $"tipo {tipo}, reparto {reparto}, max pezzi {maxPezzi}");
        Assert.Contains("RigaDelRepartoInDescrizione(siglaAreaKit, settore, reparto, recItem[\"tema\"]?.ToString(),", volantino);
    }

    [Fact]
    public void Il_PoP_non_ha_la_riga_del_reparto()
    {
        string coop = Sorgente();
        int inizio = coop.IndexOf("public TracciatoResultKit esportaPoP(", StringComparison.Ordinal);
        int fine = coop.IndexOf("public TracciatoResultKit esportaVolantino(", StringComparison.Ordinal);
        string pop = coop.Substring(inizio, fine - inizio);
        Assert.DoesNotContain("DESCRIZIONE_REPARTO", pop);
        Assert.DoesNotContain("RigaDelRepartoInDescrizione", pop);
    }

    /* ---- le azioni sul box ---- */

    private static readonly (string titolo, string valore)[] AzioniDelReparto =
    {
        ("Forza reparto in descrizione", "x"),
        ("Togli reparto dalla descrizione", "no"),
        ("Rimuovi forzatura reparto", ""),
    };

    [Fact]
    public void Le_azioni_del_reparto_scrivono_force_reparto_solo_in_A_e_A_meno()
    {
        var azioni = Configurazione().cambiStrutturali;
        foreach (var (titolo, valore) in AzioniDelReparto)
        {
            var azione = Assert.Single(azioni, a => a.Titolo == titolo);
            var istruzione = Assert.Single(azione.Istruzioni);
            Assert.Equal(Coopfi.keyForzaRepartoInDescrizione, istruzione.Field);
            Assert.Equal(valore, istruzione.Valore);
            Assert.Equal(new[] { "A", "A-" }, azione.Aree);
            Assert.True(azione.Locked, titolo);
        }
        Assert.Equal(azioni.Count, azioni.Select(a => a.Id).Distinct().Count());
    }

    [Fact]
    public void Forza_compare_senza_la_riga_nel_box_e_Togli_con_la_riga()
    {
        var azioni = Configurazione().cambiStrutturali;
        var forza = Assert.Single(Assert.Single(azioni, a => a.Titolo == "Forza reparto in descrizione").Condizione).Regole.Single();
        var togli = Assert.Single(Assert.Single(azioni, a => a.Titolo == "Togli reparto dalla descrizione").Condizione).Regole.Single();

        Assert.True(forza.isBox);
        Assert.Equal(("descrizione", OperatoreCondizione.NotContains, "Reparto "), (forza.Campo, forza.Operatore, forza.Value));
        Assert.True(togli.isBox);
        Assert.Equal(("descrizione", OperatoreCondizione.Contains, "Reparto "), (togli.Campo, togli.Operatore, togli.Value));

        var rimuovi = Assert.Single(Assert.Single(azioni, a => a.Titolo == "Rimuovi forzatura reparto").Condizione).Regole;
        Assert.Equal(new[] { OperatoreCondizione.Exist, OperatoreCondizione.NotEquals }, rimuovi.Select(r => r.Operatore));
        Assert.All(rimuovi, r => Assert.Equal(Coopfi.keyForzaRepartoInDescrizione, r.Campo));
    }

    [Fact]
    public void La_riserva_in_codice_ha_le_stesse_azioni_del_JSON()
    {
        var json = Configurazione().cambiStrutturali;
        var riserva = new Coopfi().GetCambioStrutturalePath();
        foreach (var (titolo, _) in AzioniDelReparto)
        {
            var a = json.Single(x => x.Titolo == titolo);
            var b = Assert.Single(riserva, x => x.Titolo == titolo);
            Assert.Equal(a.Aree, b.Aree);
            Assert.Equal(a.Istruzioni.Select(i => (i.Field, i.Valore)), b.Istruzioni.Select(i => (i.Field, i.Valore)));
            Assert.Equal(
                a.Condizione.Select(c => c.Regole.Select(r => (r.isBox, r.Campo, r.Operatore, r.Value)).ToList()).ToList(),
                b.Condizione.Select(c => c.Regole.Select(r => (r.isBox, r.Campo, r.Operatore, r.Value)).ToList()).ToList());
        }
        //Le azioni nuove stanno in coda: "Metti fuori volantino" tiene il suo posto.
        Assert.Equal("Metti fuori volantino", riserva[riserva.Count - 4].Titolo);
    }

    /* ---- la scheda ref ---- */

    [Fact]
    public void La_scheda_ref_conosce_la_riga_del_reparto_in_sola_lettura()
    {
        var conf = Configurazione();
        Assert.Contains("DESCRIZIONE_REPARTO", conf.schemasNotEditable);

        var conReparto = conf.schemiDescrizioni.Where(s => s.schema.Contains("START$DESCRIZIONE_REPARTO")).ToList();
        //Una copia per ogni schema che non e' dei superprezzi, dopo il tipo e prima del max pezzi.
        int senzaSp = conf.schemiDescrizioni.Count(s => !s.schema.Any(x => x.EndsWith("_SP")) && !s.schema.Contains("START$DESCRIZIONE_REPARTO"));
        Assert.Equal(senzaSp, conReparto.Count);
        foreach (var s in conReparto)
        {
            var elenco = s.schema.ToList();
            int reparto = elenco.IndexOf("START$DESCRIZIONE_REPARTO");
            Assert.StartsWith("START$DESCRIZIONE_TIPO", elenco[reparto - 1]);
            int maxPezzi = elenco.IndexOf("START$MAX_PEZZI");
            Assert.True(maxPezzi < 0 || maxPezzi > reparto);
        }
        //Le copie vengono dopo gli schemi di prima, che restano per i box senza la riga.
        int primaCopia = conf.schemiDescrizioni.FindIndex(s => s.schema.Contains("START$DESCRIZIONE_REPARTO"));
        Assert.All(conf.schemiDescrizioni.Skip(primaCopia), s => Assert.Contains("START$DESCRIZIONE_REPARTO", s.schema));
    }
}
