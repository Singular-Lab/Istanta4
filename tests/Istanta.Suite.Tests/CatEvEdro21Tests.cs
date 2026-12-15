using AgenziaLib;
using Istanta.Controllers;
using Istanta.Models;
using Istanta.Models_2;
using IstantaLib;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;
using Caso = Istanta.Suite.Tests.EsportazioneEdro21BoxVecchiTests.Caso;
using CatalogoEvento = AgenziaLib.Edro21.CatalogoEvento;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-ca393f2c: il catalogo Evento (CAT EV) di Edro21. Lo riconosce l'etichetta CAT EV, da Tematica CAT e
/// Specifica materiale Catalogo che comincia con EV_; esce nei box del format precedente con gli stili di
/// Spazio Conad in ogni canale, con i soli loghi Parmigiano e la margherita B&F, e con la base non visibile.
/// </summary>
public class CatEvEdro21Tests : IDisposable
{
    private const string Etichetta = "CAT EV";

    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "cat-ev-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_cartella))
        {
            Directory.Delete(_cartella, true);
        }
    }

    private static string Source(string nome) => File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/" + nome));

    private sealed class FabbricaSenzaConnessione<T> : IDbContextFactory<T> where T : DbContext
    {
        private readonly Func<T> _crea;
        public FabbricaSenzaConnessione(Func<T> crea) => _crea = crea;
        public T CreateDbContext() => _crea();
    }

    /// Il controller vero sui source di Edro21, con lo stato nuovoFormat acceso o spento.
    private MenaboController Controller(bool nuovoFormat = true)
    {
        Directory.CreateDirectory(_cartella);
        File.WriteAllText(Path.Combine(_cartella, "SourceEtichetteRef.json"), Source("SourceEtichetteRef.json"));
        var plugin = JObject.Parse(Source("SourceCustomPlugin.json"));
        plugin["statiTransizione"] = nuovoFormat ? new JArray("nuovoFormat") : new JArray();
        File.WriteAllText(Path.Combine(_cartella, "SourceCustomPlugin.json"), plugin.ToString());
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

    private static ArticoloInRevisione Referenza(string tema, string? specifica, string combinazione = "TP_MM", string ruolo = "BASE", string canale = "SS", string area = "TO") => new ArticoloInRevisione
    {
        promo = new Promo
        {
            NomePromo = "Promo prova",
            Context = new JArray(
                new JObject { ["nome_field"] = "tema", ["user_value"] = tema },
                new JObject { ["nome_field"] = "mz_name", ["user_value"] = specifica }).ToString()
        },
        promoTracciati = new PromoTracciati { Canale = canale, Area = area },
        recordInTracciato = new Dictionary<string, object>
        {
            ["Referenza.Codice"] = "1234567",
            ["reparto"] = "25",
            ["settore"] = "2501",
            ["ruolo"] = ruolo,
            ["distintivita"] = "",
            ["sezione"] = "",
            ["combinazioneAssegnata"] = combinazione
        },
        allEtichette = new List<string>(),
        etichetteVisual = new List<string>()
    };

    /* ---- l'etichetta ---- */

    [Theory]
    [InlineData("MZ", "EV_COLAZIONE", true)]
    [InlineData("MZ", "ev_locali", true)]
    [InlineData("MZ", "LOC", false)]
    [InlineData("MZ", "RIC_ESTATE", false)]
    [InlineData("MZ", "EVENTO", false)]
    [InlineData("MZ", "PROVA EV_X", false)]
    [InlineData("MZ", "", false)]
    [InlineData("MZ", null, false)]
    [InlineData("VOL", "EV_COLAZIONE", false)]
    public void Riconosce_il_catalogo_Evento(string tema, string? specifica, bool atteso)
    {
        var controller = Controller();
        foreach (var etichette in new[]
        {
            controller.Etichettatura(new List<ArticoloInRevisione> { Referenza(tema, specifica) }).Single().allEtichette,
            controller.Etichettatura(Referenza(tema, specifica)).allEtichette
        })
        {
            Assert.Equal(atteso, etichette.Contains(Etichetta));
            Assert.Contains("SF (GA)", etichette);
        }
    }

    /* ---- il box, scelto da Istanta con le regole vere ---- */

    private string Box(ArticoloInRevisione item, bool nuovoFormat)
    {
        var controller = Controller(nuovoFormat);
        // Si rilegge a ogni chiamata: la valutazione riscrive i Value delle regole.
        var regole = JObject.Parse(Source("SourceFrameworkCss.json")).ToObject<DbFrameworkCss>();
        return controller.IdentificaCodiceBox(controller.Etichettatura(item), regole);
    }

    [Theory]
    [InlineData("TP_MM", "BASE", "BOX1", "BOX101")]
    [InlineData("TP_MM_boxetto", "BASE", "BOX6", "BOX101")]
    [InlineData("NM_MM", "BASE", "BOX7", "BOX107")]
    [InlineData("TP_MM", "RICHIAMO B&F", "BOX41", "BOX101")]
    public void Il_catalogo_Evento_resta_nei_box_del_format_precedente(string combinazione, string ruolo, string vecchio, string nuovo)
    {
        foreach (var canale in new[] { "SC", "SS", "CN", "CY" })
        foreach (var nuovoFormat in new[] { true, false })
        {
            Assert.Equal(vecchio, Box(Referenza("MZ", "EV_COLAZIONE", combinazione, ruolo, canale), nuovoFormat));
        }
        Assert.Equal(vecchio, Box(Referenza("MZ", "EV_COLAZIONE", combinazione, ruolo, "SS", "LA"), true));

        // Il volantino e il catalogo locale non cambiano.
        Assert.Equal(nuovo, Box(Referenza("VOL", "", combinazione, ruolo), true));
        Assert.Equal(nuovo, Box(Referenza("MZ", "LOC", combinazione, ruolo, "SS", "LA"), true));
        Assert.Equal(vecchio, Box(Referenza("VOL", "", combinazione, ruolo), false));
    }

    [Theory]
    [InlineData("50al50Norm")]
    [InlineData("50al50Fid_KgL")]
    [InlineData("50sulSecondo")]
    public void Il_catalogo_Evento_non_usa_i_box_senza_grafica_di_Spazio_Conad(string combinazione)
    {
        // Con gli stili di SC il server non compila i prezzi di BOX3 e BOX8.
        foreach (var canale in new[] { "SC", "SS", "CN", "CY" })
        {
            Assert.Equal("BOX1", Box(Referenza("MZ", "EV_COLAZIONE", combinazione, canale: canale), true));
            Assert.Equal("BOX1", Box(Referenza("MZ", "EV_COLAZIONE", combinazione, canale: canale), false));
        }
        // Il volantino non cambia.
        Assert.Equal(combinazione == "50sulSecondo" ? "BOX8" : "BOX3", Box(Referenza("VOL", "", combinazione, canale: "SC"), false));
    }

    [Theory]
    [InlineData("TP_MM", "SEZ. PROVA")]
    [InlineData("TP_MM", "B&F RICHIAMO VOLANTINO")]
    [InlineData("TP_MM", "BASSI E FISSI")]
    [InlineData("TP_MM_focus", "SEZ. PROVA")]
    public void I_bassi_e_fissi_del_catalogo_Evento_vanno_nel_BOX41(string combinazione, string sezione)
    {
        ArticoloInRevisione Bef(string tema, string specifica)
        {
            var item = Referenza(tema, specifica, combinazione, "RICHIAMO B&F");
            item.recordInTracciato["sezione"] = sezione;
            return item;
        }
        Assert.Equal("BOX41", Box(Bef("MZ", "EV_COLAZIONE"), true));
        Assert.Equal("BOX41", Box(Bef("MZ", "EV_COLAZIONE"), false));
        // Il volantino istituzionale resta nel BOX40.
        if (sezione != "SEZ. PROVA") Assert.Equal("BOX40", Box(Bef("VOL", ""), false));
    }

    [Fact]
    public void La_mini_collection_B_e_F_del_catalogo_Evento_resta_nel_suo_box()
    {
        Assert.Equal("BOX14", Box(Referenza("MZ", "EV_COLAZIONE", "PUNTI_minicoll", "RICHIAMO B&F"), true));
    }

    [Fact]
    public void Nessuna_regola_porta_ai_box_evento_mai_mappati()
    {
        var risultati = JObject.Parse(Source("SourceFrameworkCss.json"))["livelli"]!.SelectMany(l => l["definizioni"]!).Select(d => d["result"]!.ToString()).ToList();
        Assert.DoesNotContain("BOX9", risultati);
        Assert.DoesNotContain("BOX10", risultati);
    }

    /* ---- i loghi ---- */

    private static Dictionary<string, string> Filtra(string box, string? ruolo, params string[] chiavi)
    {
        var loghi = chiavi.ToDictionary(k => k, k => k);
        CatalogoEvento.TieniILoghiAmmessi(loghi, new Dictionary<string, object> { ["codiceBox"] = box, ["ruolo"] = ruolo! });
        return loghi;
    }

    [Fact]
    public void Restano_i_loghi_del_Parmigiano_e_i_timbri_di_lavorazione()
    {
        var loghi = Filtra("BOX1", "BASE", "sfondo", "inostriori", "territorio", "Logo_BDP", "parmigiano_payoff", "parmigiano_caratteristiche",
            "parmigiano_testo_verticale", "parmigiano_testo_orizzontale", "parmigiano_mesi", "VEDETTE", "surgelato");
        Assert.Equal(new[] { "VEDETTE", "parmigiano_caratteristiche", "parmigiano_mesi", "parmigiano_payoff", "parmigiano_testo_orizzontale",
            "parmigiano_testo_verticale" }, loghi.Keys.OrderBy(k => k, StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("BOX14", "RICHIAMO B&F", true)]
    [InlineData("BOX14", "b&f", true)]
    [InlineData("BOX41", "RICHIAMO B&F", false)]
    [InlineData("BOX1", "BASE", false)]
    [InlineData("BOX1", null, false)]
    public void La_margherita_esce_una_volta_sola(string box, string? ruolo, bool logo)
    {
        // Nel BOX41 c'e' quella del modello. Messa da un tema o da una sezione, nel catalogo non vale.
        Assert.Equal(logo, Filtra(box, ruolo, Edro21.FormatMarchio.LogoBassiFissi).ContainsKey(Edro21.FormatMarchio.LogoBassiFissi));
    }

    /* ---- l'esportazione vera del volantino ---- */

    private static JObject Esporta(string box, string canale, bool catalogoEvento, Action<Caso>? prepara = null)
    {
        var caso = new Caso { Id = box, Box = box, Canale = canale, Territorialita = "inostriori_TO" };
        if (catalogoEvento) caso.Etichette = new[] { Etichetta };
        prepara?.Invoke(caso);
        var uscita = EsportazioneEdro21BoxVecchiTests.Esegui(caso);
        Assert.Equal("", uscita["errors"]!.ToString());
        var record = (JObject)Assert.Single((JArray)uscita["records"]!);
        Assert.Null(record["NoXml"]);
        return record;
    }

    private static string[] Loghi(JObject record) => record["loghiAutomatici"]!.Select(l => l.ToString()).ToArray();

    [Theory]
    [InlineData("BOX1", "TP_MM")]
    [InlineData("BOX1", "TP_FID")]
    [InlineData("BOX6", "TP_MM_KgL")]
    [InlineData("BOX41", "TP_MM")]
    public void I_campi_hanno_gli_stili_di_Spazio_Conad_in_ogni_canale(string box, string combinazione)
    {
        var sc = Esporta(box, "SC", false, c => c.Combinazione = combinazione)["compiledFields"]!;
        foreach (var canale in new[] { "SS", "CY" })
        {
            Assert.Equal(sc.ToString(), Esporta(box, canale, true, c => c.Combinazione = combinazione)["compiledFields"]!.ToString());
        }
        Assert.False(JToken.DeepEquals(sc, Esporta(box, "SS", false, c => c.Combinazione = combinazione)["compiledFields"]));
    }

    [Theory]
    [InlineData("BOX1")]
    [InlineData("BOX6")]
    [InlineData("BOX41")]
    public void La_base_non_si_vede_e_i_loghi_del_volantino_non_escono(string box)
    {
        var record = Esporta(box, "SS", true);
        Assert.Equal(new[] { "base", "base_inostriori_territorio" }, record["noRenderAgenzia"]!.Select(v => v.ToString()));
        Assert.DoesNotContain(Loghi(record), l => l.StartsWith("INOSTRIORI"));

        var volantino = Esporta(box, "SS", false);
        Assert.Null(volantino["noRenderAgenzia"]);
        Assert.Contains("INOSTRIORI_TO VOL", Loghi(volantino));
    }

    private static string[] Campi(JObject record, string chiave = "compiledFields") =>
        (record[chiave] as JArray ?? new JArray()).Select(c => c is JObject o ? o["labelName"]!.ToString() : c.ToString()).ToArray();

    [Theory]
    [InlineData("BOX1", "TP_MM", "prezzo_offerta")]
    [InlineData("BOX1", "50al50Norm", "prezzo_offerta")]
    [InlineData("BOX1", "50al50Fid", "prezzo_offerta")]
    [InlineData("BOX1", "50sulSecondo", "prezzo_offerta")]
    [InlineData("BOX4", "TP_MM", "prezzo_offerta")]
    [InlineData("BOX6", "TP_MM_boxetto", "prezzo_offerta_etto")]
    [InlineData("BOX7", "NM_MM", "prezzo_offerta")]
    [InlineData("BOX12", "TP_MM_bdp", "prezzo_offerta")]
    [InlineData("BOX41", "TP_MM", "prezzo_offerta")]
    public void Ogni_box_del_catalogo_Evento_ha_il_suo_prezzo(string box, string combinazione, string prezzo)
    {
        foreach (var canale in new[] { "SC", "SS", "CY" })
        {
            var record = Esporta(box, canale, true, c =>
            {
                c.Combinazione = combinazione;
                if (combinazione == "NM_MM") { c.N_MM = "2"; c.M_MM = "1"; c.ScontoMM = 50; }
            });
            var campo = record["compiledFields"]!.SingleOrDefault(f => f["labelName"]!.ToString() == prezzo);
            Assert.True(campo != null, $"{box} {combinazione} {canale}: {string.Join(", ", Campi(record))}");
            Assert.NotEqual("", campo!["content"]!.ToString());
            Assert.DoesNotContain(prezzo, Campi(record, "deletedFields"));
        }
    }

    [Theory]
    [InlineData("focus", "SEZ. PROVA")]
    [InlineData("attivita di reparto", "SEZ. PROVA")]
    [InlineData("MECCANICA BASE", "B&F RICHIAMO VOLANTINO")]
    public void La_margherita_del_BOX41_resta_con_ogni_tema_e_sezione(string tipoTema, string sezione)
    {
        void Prepara(Caso c) { c.TipoTema = tipoTema; c.Sezione = sezione; c.Ruolo = "RICHIAMO B&F"; }
        var cancellati = Campi(Esporta("BOX41", "SS", true, Prepara), "deletedFields");
        Assert.DoesNotContain("margherita_BeF", cancellati);
        Assert.DoesNotContain("parentesi_BeF", cancellati);
        Assert.DoesNotContain("immagine*", cancellati);
        // Una sola: il logo non si aggiunge a quella del modello.
        Assert.DoesNotContain(Loghi(Esporta("BOX41", "SS", true, Prepara)), l => l == Edro21.FormatMarchio.LogoBassiFissi);
        // Nel volantino si toglie come prima.
        Assert.Contains("margherita_BeF", Campi(Esporta("BOX41", "SS", false, Prepara), "deletedFields"));
    }

    [Fact]
    public void Il_Parmigiano_tiene_i_loghi_anche_nel_richiamo_del_volantino()
    {
        void Prepara(Caso c, string sezione)
        {
            c.Ruolo = "RICHIAMO B&F"; c.Sezione = sezione; c.Descrizione1 = "Parmigiano Reggiano"; c.Descrizione3 = "stagionatura 24 mesi";
        }
        var altrove = Loghi(Esporta("BOX41", "SS", true, c => Prepara(c, "SEZ. PROVA")));
        Assert.NotEmpty(altrove);
        Assert.Equal(altrove, Loghi(Esporta("BOX41", "SS", true, c => Prepara(c, "B&F RICHIAMO VOLANTINO"))));
        // Nel volantino quella sezione resta senza loghi.
        Assert.Empty(Loghi(Esporta("BOX41", "SS", false, c => Prepara(c, "B&F RICHIAMO VOLANTINO"))));
    }

    [Theory]
    [InlineData("TP_FID")]
    [InlineData("PERCENTO_MM_ALL")]
    [InlineData("PERCENTO_FID_ALL_KgL")]
    public void Il_prezzo_barrato_del_BOX41_e_quello_del_BOX1(string combinazione)
    {
        JToken? Barrato(string box, bool catalogoEvento) => Esporta(box, "SC", catalogoEvento, c => c.Combinazione = combinazione)["compiledFields"]!
            .SingleOrDefault(f => f["labelName"]!.ToString() == "campo_offerta");
        var atteso = Barrato("BOX1", true);
        Assert.NotNull(atteso);
        Assert.Equal(atteso!.ToString(), Barrato("BOX41", true)!.ToString());
        // Il volantino resta com'era.
        Assert.Equal("campo_offerta", Barrato("BOX41", false)!["content"]!.ToString());
    }

    [Theory]
    [InlineData("TO", true)]
    [InlineData("LA", true)]
    [InlineData("TO", false)]
    [InlineData("LA", false)]
    public void La_parafarmacia_del_catalogo_Evento_e_una_referenza_normale(string area, bool nuovoFormat)
    {
        string Meccanica(string tema, string specifica)
        {
            var controller = Controller(nuovoFormat);
            var item = Referenza(tema, specifica, "", canale: "SS", area: area);
            item.recordInTracciato["tipo_tema"] = "PARAFARMACIA";
            item.recordInTracciato["meccanica"] = "TP FID";
            item.recordInTracciato.Remove("combinazioneAssegnata");
            var etichettato = controller.Etichettatura(item);
            Assert.Contains("TIPO TEMA PARAFARMACIA", etichettato.allEtichette!);
            return controller.IdentificaMeccanicaRecord(etichettato, JsonConvert.DeserializeObject<DbDeclinazioneMeccaniche>(Source("SourceDeclinazioneMeccaniche.json"))).meccanicaAssegnata;
        }
        Assert.DoesNotContain("parafarmacia", Meccanica("MZ", "EV_COLAZIONE"));
        Assert.Equal(area == "LA" || !nuovoFormat, Meccanica("VOL", "").Contains("parafarmacia"));
    }

    /* ---- la configurazione del Plugin ---- */

    [Fact]
    public void La_configurazione_del_Plugin_si_conserva_passando_dal_modello()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(Source("SourceCustomPlugin.json"))!;
        var riscritta = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(JsonConvert.SerializeObject(agenzia))!;

        var canale = Assert.Single(riscritta.canaliGrafica);
        Assert.Equal((Etichetta, "SC"), (canale.etichetta, canale.canale));
        var regola = Assert.Single(riscritta.regoleLibrerie, r => r.etichette.Contains(Etichetta));
        Assert.Equal(new[] { "Griglie_IS2_EDRO_CAT_EV" }, regola.nomeLibreria);
        // Chi non conosce ancora le etichette deve almeno fermarsi alla Tematica CAT.
        Assert.All(riscritta.regoleLibrerie.Where(r => r.etichette.Count > 0), r =>
        {
            var contesto = Assert.Single(r.context);
            Assert.Equal(("tema", "MZ"), (contesto.nome_field, contesto.user_value?.ToString()));
        });
        Assert.Equal(riscritta.regoleLibrerie.Count, riscritta.regoleLibrerie.Select(r => r.ordine).Distinct().Count());
    }

    [Fact]
    public void Senza_le_chiavi_nuove_la_configurazione_vale_come_prima()
    {
        var agenzia = JsonConvert.DeserializeObject<AgenziaCustomPlugin>("{\"regoleLibrerie\":[{\"ordine\":1}]}")!;
        Assert.Empty(agenzia.canaliGrafica);
        Assert.Empty(Assert.Single(agenzia.regoleLibrerie).etichette);
    }
}
