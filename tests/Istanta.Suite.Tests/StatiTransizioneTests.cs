using Istanta.Utility;
using IstantaLib;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-141f1746: gli stati di transizione di un'agenzia (SourceCustomPlugin, statiTransizione) sono
/// gli interruttori con cui si passa a un comportamento nuovo senza un rilascio. Uno stato e' acceso
/// se e' nella lista, "[x]" accanto lo spegne, uno stato assente e' spento. Il CssFramework li legge
/// con il campo "statiTransizione" e sceglie un box anche in base al box gia' scelto dai livelli
/// precedenti ("box.codice"): cosi' Edro21 manda nel BOX101 solo cio' che andrebbe in BOX1, BOX6,
/// BOX12 e BOX41, e solo con lo stato "nuovoFormat" acceso.
/// </summary>
public class StatiTransizioneTests
{
    [Theory]
    [InlineData("nuovoFormat", "nuovoFormat", true)]
    [InlineData("  nuovoFormat  ", "nuovoFormat", true)]
    [InlineData("nuovoFormat [x]", "nuovoFormat", false)]
    [InlineData("nuovoFormat[X]", "nuovoFormat", false)]
    [InlineData("[x] nuovoFormat", "nuovoFormat", false)]
    [InlineData("[x]", "", false)]
    [InlineData("", "", false)]
    [InlineData(null, "", false)]
    public void Interpreta_nome_e_stato_di_una_voce(string? voce, string nome, bool attivo)
    {
        Assert.Equal((nome, attivo), StatiTransizione.Interpreta(voce));
    }

    [Fact]
    public void Attivi_sono_solo_gli_stati_senza_x_senza_doppioni()
    {
        var attivi = StatiTransizione.Attivi(new[] { "nuovoFormat", "vecchio [x]", "NUOVOFORMAT", "", null, "box7" });

        Assert.Equal(new[] { "nuovoFormat", "box7" }, attivi);
    }

    [Fact]
    public void Stato_assente_o_spento_non_e_attivo()
    {
        var attivi = StatiTransizione.AttiviDalJson("{\"statiTransizione\":[\"nuovoFormat [x]\",\"box7\"]}");

        Assert.False(StatiTransizione.Attivo(attivi, "nuovoFormat"));
        Assert.False(StatiTransizione.Attivo(attivi, "inesistente"));
        Assert.True(StatiTransizione.Attivo(attivi, "BOX7"));
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"statiTransizione\":null}")]
    [InlineData("{\"statiTransizione\":\"nuovoFormat\"}")]
    [InlineData("")]
    [InlineData(null)]
    public void Senza_la_lista_nessuno_stato_e_attivo(string? json)
    {
        Assert.Empty(StatiTransizione.AttiviDalJson(json));
    }

    [Fact]
    public void Dal_file_mancante_nessuno_stato_e_attivo()
    {
        Assert.Empty(StatiTransizione.AttiviDalFile(Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"), "SourceCustomPlugin.json")));
        Assert.Empty(StatiTransizione.AttiviDalFile(""));
    }

    [Fact]
    public void Dal_file_si_leggono_gli_stati_e_si_rilegge_quando_cambia()
    {
        var cartella = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "statiTransizione-" + Guid.NewGuid().ToString("N")));
        try
        {
            var file = Path.Combine(cartella.FullName, "SourceCustomPlugin.json");
            File.WriteAllText(file, "{\"statiTransizione\":[\"nuovoFormat [x]\"]}");
            Assert.Empty(StatiTransizione.AttiviDalFile(file));

            File.WriteAllText(file, "{\"statiTransizione\":[\"nuovoFormat\"],\"altro\":true}");
            File.SetLastWriteTimeUtc(file, DateTime.UtcNow.AddMinutes(1));
            Assert.Equal(new[] { "nuovoFormat" }, StatiTransizione.AttiviDalFile(file));
        }
        finally
        {
            cartella.Delete(true);
        }
    }

    [Fact]
    public void Il_modello_del_SourceCustomPlugin_conserva_gli_stati()
    {
        var modello = Newtonsoft.Json.JsonConvert.DeserializeObject<AgenziaCustomPlugin>("{\"statiTransizione\":[\"nuovoFormat [x]\"]}")!;
        Assert.Equal(new[] { "nuovoFormat [x]" }, modello.statiTransizione);

        var riscritto = JObject.Parse(Newtonsoft.Json.JsonConvert.SerializeObject(modello));
        Assert.Equal("nuovoFormat [x]", riscritto["statiTransizione"]![0]!.Value<string>());

        Assert.Empty(Newtonsoft.Json.JsonConvert.DeserializeObject<AgenziaCustomPlugin>("{}")!.statiTransizione);
    }

    // --- campi speciali delle regole del CssFramework ---

    [Fact]
    public void Il_campo_statiTransizione_e_la_lista_degli_stati_accesi()
    {
        var valore = CampiSpecialiCssFramework.Valore("statiTransizione", null, () => new[] { "nuovoFormat" });

        var lista = Assert.IsType<List<string>>(valore);
        Assert.Equal(new[] { "nuovoFormat" }, lista);
        Assert.Empty(Assert.IsType<List<string>>(CampiSpecialiCssFramework.Valore("statiTransizione", null, () => Array.Empty<string>())));
    }

    [Fact]
    public void Il_campo_box_codice_ha_valore_solo_durante_la_scelta_del_box()
    {
        Assert.Equal("BOX6", CampiSpecialiCssFramework.Valore("box.codice", "BOX6", () => Array.Empty<string>()));
        Assert.Null(CampiSpecialiCssFramework.Valore("box.codice", null, () => Array.Empty<string>()));
        Assert.Null(CampiSpecialiCssFramework.Valore("box.codice", "", () => Array.Empty<string>()));
    }

    [Theory]
    [InlineData("", "BOX1", "BOX1")]
    [InlineData(null, "BOX1", "BOX1")]
    [InlineData("BOX12", "BOX1", "BOX12")]
    public void Il_box_corrente_e_quello_scelto_o_il_default(string? scelto, string defaultBox, string atteso)
    {
        Assert.Equal(atteso, CampiSpecialiCssFramework.CodiceBoxCorrente(scelto, defaultBox));
    }

    [Theory]
    [InlineData("statiTransizione", true)]
    [InlineData("box.codice", true)]
    [InlineData("recordInTracciato.combinazioneAssegnata", false)]
    [InlineData("promo.Context.materiale", false)]
    [InlineData(null, false)]
    public void Riconosce_solo_i_campi_speciali(string? campo, bool atteso)
    {
        Assert.Equal(atteso, CampiSpecialiCssFramework.Riconosce(campo));
    }

    [Fact]
    public void La_scelta_del_box_usa_i_campi_speciali()
    {
        var menabo = File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/Controllers/MenaboController.cs")).Replace("\r", "");

        var getPercorso = menabo.IndexOf("bool getPercorso(ArticoloInRevisione record, string campo, out object percorso)", StringComparison.Ordinal);
        Assert.True(getPercorso > 0);
        var primoRamo = menabo.IndexOf("if (campo.Contains(\"recordInTracciato\"))", getPercorso, StringComparison.Ordinal);
        Assert.Contains("CampiSpecialiCssFramework.Riconosce(campo)", menabo.Substring(getPercorso, primoRamo - getPercorso));

        var scelta = menabo.IndexOf("public string IdentificaCodiceBox(", StringComparison.Ordinal);
        var fine = menabo.IndexOf("private BoolResult leggiRegoleRicorsive(", scelta, StringComparison.Ordinal);
        var corpo = menabo.Substring(scelta, fine - scelta);
        Assert.Contains("this.codiceBoxInValutazione = CampiSpecialiCssFramework.CodiceBoxCorrente(codice, frameDB.defaultBox);", corpo);
        Assert.Matches(@"finally\s*\{\s*this\.codiceBoxInValutazione = null;\s*\}", corpo);
    }

    // --- configurazione di Edro21 ---

    private static JObject Source(string nome) =>
        JObject.Parse(File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/" + nome)));

    /// TASK-c228b38b: Marco ha acceso il format nuovo in produzione (commit be1feb9a, confermato il
    /// 2026-12-10): prima la voce era "nuovoFormat [x]", spenta.
    [Fact]
    public void Edro21_ha_lo_stato_nuovoFormat_acceso()
    {
        var plugin = Source("SourceCustomPlugin.json");
        var voci = plugin["statiTransizione"]!.Select(v => v.Value<string>()).ToList();

        Assert.Contains(voci, v => StatiTransizione.Interpreta(v).nome == "nuovoFormat");
        Assert.True(StatiTransizione.Attivo(StatiTransizione.AttiviDalJson(plugin.ToString()), "nuovoFormat"));
    }

    [Fact]
    public void Edro21_dichiara_i_gruppi_del_BOX101()
    {
        var contenitori = Source("SourceCustomPlugin.json")["campiDeiContenitori"]!;

        Assert.Equal(new[] { "prezzo_offerta_EURprima" }, contenitori["gruppo_prezzo_secondario"]!.Values<string>());
        Assert.Equal(new[] { "sconto" }, contenitori["gruppo_sconto"]!.Values<string>());
        Assert.Equal(new[] { "sconto_effettivo_grande" }, contenitori["gruppo_sconto_effettivo"]!.Values<string>());
        Assert.Equal(new[] { "PezzConf_NM" }, contenitori["gruppo_pezzi_conf"]!.Values<string>());
        // Quelli di prima restano.
        Assert.Equal(new[] { "prezzo_offerta", "sy_euro" }, contenitori["prezzo_offerta_gruppo"]!.Values<string>());
        Assert.Equal(new[] { "range2", "tipo_punti2", "punti2" }, contenitori["Range_Punti_2"]!.Values<string>());
    }

    [Fact]
    public void Edro21_sceglie_il_BOX101_solo_nell_ultimo_livello_e_al_posto_dei_quattro_box()
    {
        var livelli = Source("SourceFrameworkCss.json")["livelli"]!.OrderBy(l => l["ordine"]!.Value<int>()).ToList();
        var ultimo = livelli.Last();

        // Nessun altro livello sceglie il BOX101.
        Assert.DoesNotContain(livelli.Take(livelli.Count - 1).SelectMany(l => l["definizioni"]!), d => d["result"]!.Value<string>() == "BOX101");

        // TASK-fd0583fd: l'ultimo livello ha anche i box speciali del format nuovo; il BOX101 e' uno solo.
        // TASK-0daa6358: due gruppi in alternativa, fuori dal Lazio e catalogo locale del Lazio.
        var definizione = Assert.Single(ultimo["definizioni"]!, d => d["result"]!.Value<string>() == "BOX101");
        foreach (var set in GruppiFuoriLazioECatalogoLocale(definizione))
        {
            // In alternativa fra loro (regole annidate), uno per box, con il confronto esatto: BOX1 non deve
            // prendere BOX12 o BOX14.
            var boxSostituiti = set["regoleAnnidate"]!.Select(a =>
            {
                var r = Assert.Single(a["regole"]!);
                Assert.Equal("box.codice", r["campo"]!.Value<string>());
                Assert.Equal("C==", r["Operatore"]!.Value<string>());
                return r["Value"]!.Value<string>();
            }).OrderBy(b => b).ToList();
            Assert.Equal(new[] { "BOX1", "BOX12", "BOX41", "BOX6" }, boxSostituiti);
        }
    }

    private static List<(string? campo, string? op, string? valore)> Regole(JToken set) =>
        set["regole"]!.Select(r => (campo: r["campo"]!.Value<string>(), op: r["Operatore"]!.Value<string>(), valore: r["Value"]!.Value<string>())).ToList();

    /// Le condizioni di tutti i box del format nuovo: stato acceso, fuori dal PoP e dai CAT Evento.
    private static void CondizioniComuni(JToken set)
    {
        var regole = Regole(set);
        Assert.Contains(("statiTransizione", "IN", "nuovoFormat"), regole);
        Assert.Contains(("allEtichette.allEtichette", "!IN", "TIPO_LAVORAZIONE_POP"), regole);
        Assert.Contains(("allEtichette.allEtichette", "!IN", "CAT EV"), regole);
    }

    /// Le condizioni del format nuovo fuori dal Lazio.
    private static void CondizioniDelFormatNuovo(JToken set)
    {
        CondizioniComuni(set);
        var regole = Regole(set);
        Assert.Contains(("promoTracciati.Area", "!=", "LA"), regole);
        Assert.Contains(("promoTracciati.Area", "!IN", "lazio"), regole);
    }

    /// TASK-0daa6358: nel Lazio il format nuovo vale solo per il catalogo locale. TASK-4af966a1: lo dice
    /// l'etichetta CAT LOC (CatLocEdro21Tests). Non MZLOC, che vale anche per una sezione "localismo" di
    /// altri materiali.
    private static void CondizioniDelCatalogoLocale(JToken set)
    {
        CondizioniComuni(set);
        var regole = Regole(set);
        Assert.Contains(("allEtichette.allEtichette", "IN", "CAT LOC"), regole);
        Assert.DoesNotContain(regole, r => r.campo == "promo.Context.tema" || r.valore == "MZ");
        Assert.DoesNotContain(regole, r => r.campo == "promoTracciati.Area");
        Assert.DoesNotContain(regole, r => r.valore == "MZLOC");
    }

    /// TASK-0daa6358: i box del format nuovo che nel Lazio valgono solo per il catalogo locale hanno due
    /// gruppi di regole in alternativa, con le stesse regole proprie del box (2xTP, box sostituito).
    private static JToken[] GruppiFuoriLazioECatalogoLocale(JToken definizione)
    {
        var gruppi = definizione["regole"]!.ToArray();
        Assert.Equal(2, gruppi.Length);
        CondizioniDelFormatNuovo(gruppi[0]);
        CondizioniDelCatalogoLocale(gruppi[1]);

        static bool Comune(string? campo) => campo is "statiTransizione" or "allEtichette.allEtichette" or "promoTracciati.Area";
        Assert.Equal(Regole(gruppi[0]).Where(r => !Comune(r.campo)), Regole(gruppi[1]).Where(r => !Comune(r.campo)));
        Assert.True(JToken.DeepEquals(gruppi[0]["regoleAnnidate"], gruppi[1]["regoleAnnidate"]));
        return gruppi;
    }

    [Theory]
    [InlineData("BOX4", "BOX104")]
    [InlineData("BOX7", "BOX107")]
    public void Edro21_col_format_nuovo_sostituisce_i_box_speciali(string vecchio, string nuovo)
    {
        // TASK-fd0583fd: nell'ultimo livello, con le condizioni del BOX101, al posto del box gia' scelto.
        // TASK-0daa6358: nel Lazio solo per il catalogo locale.
        var livelli = Source("SourceFrameworkCss.json")["livelli"]!.OrderBy(l => l["ordine"]!.Value<int>()).ToList();
        Assert.DoesNotContain(livelli.Take(livelli.Count - 1).SelectMany(l => l["definizioni"]!), d => d["result"]!.Value<string>() == nuovo);

        var definizione = Assert.Single(livelli.Last()["definizioni"]!, d => d["result"]!.Value<string>() == nuovo);
        foreach (var set in GruppiFuoriLazioECatalogoLocale(definizione))
        {
            var annidata = Assert.Single(Assert.Single(set["regoleAnnidate"]!)["regole"]!);
            Assert.Equal(("box.codice", "C==", vecchio), (annidata["campo"]!.Value<string>(), annidata["Operatore"]!.Value<string>(), annidata["Value"]!.Value<string>()));
        }
    }

    [Theory]
    [InlineData("BOX14", "BOX114")]
    [InlineData("BOX30", "BOX130")]
    public void Edro21_col_format_nuovo_minicoll_e_MiPremio_anche_nel_Lazio(string vecchio, string nuovo)
    {
        // TASK-0daa6358: mini collection (BOX14) e MiPremio (BOX30) escono nei box nuovi anche nel Lazio;
        // restano fuori i CAT Evento e il PoP.
        var livelli = Source("SourceFrameworkCss.json")["livelli"]!.OrderBy(l => l["ordine"]!.Value<int>()).ToList();
        Assert.DoesNotContain(livelli.Take(livelli.Count - 1).SelectMany(l => l["definizioni"]!), d => d["result"]!.Value<string>() == nuovo);

        var definizione = Assert.Single(livelli.Last()["definizioni"]!, d => d["result"]!.Value<string>() == nuovo);
        var set = Assert.Single(definizione["regole"]!);
        CondizioniComuni(set);
        Assert.DoesNotContain(Regole(set), r => r.campo == "promoTracciati.Area");
        var annidata = Assert.Single(Assert.Single(set["regoleAnnidate"]!)["regole"]!);
        Assert.Equal(("box.codice", "C==", vecchio), (annidata["campo"]!.Value<string>(), annidata["Operatore"]!.Value<string>(), annidata["Value"]!.Value<string>()));
    }

    [Fact]
    public void Edro21_col_format_nuovo_le_2xTP_vanno_nel_BOX115_prima_del_BOX101()
    {
        // TASK-fd0583fd: nel livello vince la prima definizione in ordine: il BOX115 viene prima del BOX101.
        var ultimo = Source("SourceFrameworkCss.json")["livelli"]!.OrderBy(l => l["ordine"]!.Value<int>()).Last();
        var definizioni = ultimo["definizioni"]!.OrderBy(d => d["ordine"]!.Value<int>()).ToList();
        // TASK-36599cf9: prima di tutti il BOX1_BY, che prende l'intero canale Benessity.
        Assert.Equal("BOX1_BY", definizioni[0]["result"]!.Value<string>());
        Assert.Equal("BOX115", definizioni[1]["result"]!.Value<string>());
        Assert.Equal("BOX101", definizioni[2]["result"]!.Value<string>());

        foreach (var set in GruppiFuoriLazioECatalogoLocale(definizioni[1]))
        {
            Assert.Contains(set["regole"]!, r => r["campo"]!.Value<string>() == "recordInTracciato.combinazioneAssegnata"
                && r["Operatore"]!.Value<string>() == "CIN" && r["Value"]!.Value<string>() == "2xTP");
            Assert.Empty(set["regoleAnnidate"]!);
        }
        // Gli ordini sono tutti diversi: nessuna definizione dipende dall'ordine del file.
        Assert.Equal(definizioni.Count, definizioni.Select(d => d["ordine"]!.Value<int>()).Distinct().Count());
    }
}
