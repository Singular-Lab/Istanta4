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

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-36599cf9: il canale Benessity (BY) di Edro21. Tutto il volantino esce nel BOX1_BY, con lo stato
/// nuovoFormat acceso o spento, con gli stili _BY e senza loghi automatici; l'area del tracciato vale anche
/// quando la contiene ("Toscana BY").
/// </summary>
public class BenessityEdro21Tests : IDisposable
{
    private const string Benessity = "Benessity";

    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "benessity-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_cartella))
        {
            Directory.Delete(_cartella, true);
        }
    }

    private static string Source(string nome) => File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/" + nome));

    /* ---- canale e area del tracciato ---- */

    private static string? Sigla(string area, string gruppoSiti)
    {
        var riga = Edro21AreaCanale.Cerca(JsonConvert.DeserializeObject<List<Edro21AreaCanale>>(Source("SourceTraduttoreAC.json"))!, area, gruppoSiti);
        return riga == null ? null : riga.CanaleOutput + riga.AreaOutput;
    }

    [Theory]
    [InlineData("Toscana")]
    [InlineData("Toscana BY")]
    [InlineData("TOSCANA BY")]
    public void L_area_vale_anche_se_e_contenuta_nel_testo(string area) => Assert.Equal("BYTO", Sigla(area, Benessity));

    [Theory]
    [InlineData("Lazio BY", Benessity)]
    [InlineData("", Benessity)]
    [InlineData("Toscana BY", "Benessity 2")]
    [InlineData("Toscana BY", "")]
    public void Senza_una_riga_prevista_l_importazione_non_ne_inventa(string area, string gruppoSiti) => Assert.Null(Sigla(area, gruppoSiti));

    [Fact]
    public void La_corrispondenza_esatta_viene_prima_e_due_aree_contenute_non_bastano()
    {
        var righe = new List<Edro21AreaCanale>
        {
            new() { AreaInput = "Emilia", CanaleInput = "X", AreaOutput = "EM", CanaleOutput = "SS" },
            new() { AreaInput = "Piemonte", CanaleInput = "X", AreaOutput = "PI", CanaleOutput = "SS" },
            new() { AreaInput = "Emilia Nord", CanaleInput = "X", AreaOutput = "NO", CanaleOutput = "SS" },
        };
        Assert.Equal("NO", Edro21AreaCanale.Cerca(righe, "Emilia Nord", "X").AreaOutput);
        Assert.Equal("PI", Edro21AreaCanale.Cerca(righe, "piemonte 2", "X").AreaOutput);
        Assert.Null(Edro21AreaCanale.Cerca(righe, "Emilia e Piemonte", "X"));
        Assert.Null(Edro21AreaCanale.Cerca(righe, "Emilia", "Y"));
        Assert.Null(Edro21AreaCanale.Cerca(null, "Emilia", "X"));
    }

    [Fact]
    public void Le_righe_gia_previste_restano_quelle_di_prima()
    {
        var righe = JsonConvert.DeserializeObject<List<Edro21AreaCanale>>(Source("SourceTraduttoreAC.json"))!;
        foreach (var riga in righe.Where(r => !r.AreaInput.StartsWith("IN$")))
        {
            var prima = righe.First(m => m.AreaEqualsTo(riga.AreaInput) && m.CanaleInput == riga.CanaleInput);
            Assert.Same(prima, Edro21AreaCanale.Cerca(righe, riga.AreaInput, riga.CanaleInput));
        }
    }

    [Fact]
    public void L_importazione_cerca_l_area_con_la_regola_provata_qui()
    {
        var sorgente = File.ReadAllText(DllAgenziaLibTests.TrovaFile("AgenziaLib/Edro21.cs"));
        Assert.Contains("canale_area_codificato = Edro21AreaCanale.Cerca(MappaturaCanaleArea, area_origine, gruppo_siti_stringa);", sorgente);
    }

    /* ---- il box ---- */

    private sealed class FabbricaSenzaConnessione<T> : IDbContextFactory<T> where T : DbContext
    {
        private readonly Func<T> _crea;
        public FabbricaSenzaConnessione(Func<T> crea) => _crea = crea;
        public T CreateDbContext() => _crea();
    }

    private MenaboController Controller(bool nuovoFormat)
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

    private string Box(string combinazione, string canale, bool nuovoFormat, string ruolo = "BASE", bool pop = false, bool evento = false)
    {
        var controller = Controller(nuovoFormat);
        var item = controller.Etichettatura(new ArticoloInRevisione
        {
            promo = new Promo
            {
                NomePromo = "Promo prova",
                Context = new JArray(
                    new JObject { ["nome_field"] = "tema", ["user_value"] = evento ? "MZ" : "VOL" },
                    new JObject { ["nome_field"] = "mz_name", ["user_value"] = evento ? "EV_COLAZIONE" : "" }).ToString()
            },
            promoTracciati = new PromoTracciati { Canale = canale, Area = "TO" },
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
        });
        if (pop) item.allEtichette!.Add("TIPO_LAVORAZIONE_POP");
        // Si rilegge a ogni chiamata: la valutazione riscrive i Value delle regole.
        return controller.IdentificaCodiceBox(item, JObject.Parse(Source("SourceFrameworkCss.json")).ToObject<DbFrameworkCss>());
    }

    [Theory]
    [InlineData("TP_MM", "BASE")]
    [InlineData("TP_FID_KgL_boxetto", "BASE")]
    [InlineData("TP_MM_bdp", "BASE")]
    [InlineData("PERCENTO_FID_ALL_KgL", "BASE")]
    [InlineData("2xTP_MM", "BASE")]
    [InlineData("NM_MM", "BASE")]
    [InlineData("PUNTI_minicoll", "BASE")]
    [InlineData("PUNTI_bonus", "BASE")]
    [InlineData("TP_MM", "RICHIAMO B&F")]
    public void Tutto_il_volantino_esce_nel_BOX1_BY(string combinazione, string ruolo)
    {
        Assert.Equal(Edro21.BoxBenessity.Codice, Box(combinazione, "BY", true, ruolo));
        Assert.Equal(Edro21.BoxBenessity.Codice, Box(combinazione, "BY", false, ruolo));
        Assert.NotEqual(Edro21.BoxBenessity.Codice, Box(combinazione, "SS", true, ruolo));
        Assert.NotEqual(Edro21.BoxBenessity.Codice, Box(combinazione, "SC", false, ruolo));
    }

    [Fact]
    public void Il_PoP_e_il_catalogo_Evento_tengono_i_loro_box()
    {
        Assert.Equal("BOX1_PoP", Box("TP_MM", "BY", true, pop: true));
        Assert.Equal(Box("TP_MM", "SS", true, evento: true), Box("TP_MM", "BY", true, evento: true));
    }

    /* ---- campi, stili e loghi ---- */

    private static bool Fidelity(string combinazione) => combinazione.Contains("_FID") || combinazione.StartsWith("50al50Fid");

    private static JObject Esporta(string combinazione, Action<Caso>? prepara = null)
    {
        var caso = new Caso { Id = combinazione, Box = Edro21.BoxBenessity.Codice, Combinazione = combinazione, Canale = "BY", Area = "TO" };
        if (Fidelity(combinazione))
        {
            caso.ScontoFID = caso.ScontoMM;
            caso.ScontoMM = 0;
        }
        prepara?.Invoke(caso);
        var uscita = EsportazioneEdro21BoxVecchiTests.Esegui(caso);
        Assert.Equal("", uscita["errors"]!.ToString());
        return (JObject)Assert.Single((JArray)uscita["records"]!);
    }

    private static Dictionary<string, string> Stili(JObject record) => record["compiledFields"]!
        .ToDictionary(c => c["labelName"]!.ToString(), c => c["paragraphName"]!.ToString());

    private static string[] Cancellati(JObject record) => record["deletedFields"]!.Select(c => c.ToString()).ToArray();

    private static readonly string[] Prezzi = { "prezzo_offerta", "campo_offerta", "campo_offerta_KgL_sconto", "sconto", "sconto_effettivo_grande" };

    [Theory]
    [InlineData("TP_MM", "prezzo_offerta=PREZ_PrezzoOfferta_BY")]
    [InlineData("TP_MM_KgL", "prezzo_offerta=PREZ_PrezzoOfferta_BY|campo_offerta_KgL_sconto=PREZ_Campo_alKgL_BY")]
    [InlineData("TP_FID_KgL", "prezzo_offerta=PREZ_PrezzoOfferta_BY|campo_offerta=PREZ_PrezzoBase_barrato_BY|campo_offerta_KgL_sconto=PREZ_Campo_alKgL_da-a_BY|sconto_effettivo_grande=Sconto_effettivo_grande_BY")]
    [InlineData("PERCENTO_MM_ALL", "prezzo_offerta=PREZ_PrezzoOfferta_BY|campo_offerta=PREZ_PrezzoBase_barrato_scontoGrande_BY|sconto=SCONTO_grande_BY")]
    [InlineData("PERCENTO_FID_ALL", "prezzo_offerta=PREZ_PrezzoOfferta_BY|campo_offerta=PREZ_PrezzoBase_barrato_scontoGrande_BY|sconto=SCONTO_grande_BY")]
    [InlineData("PERCENTO_MM", "sconto=SCONTO_grande_BY")]
    [InlineData("PERCENTO_FID", "sconto=SCONTO_grande_BY")]
    [InlineData("50al50Fid", "prezzo_offerta=PREZ_PrezzoOfferta_BY|campo_offerta=PREZ_PrezzoBase_barrato_scontoGrande_BY|sconto=SCONTO_grande_BY")]
    public void Ogni_meccanica_compila_i_suoi_campi_con_gli_stili_BY(string combinazione, string attesi)
    {
        var record = Esporta(combinazione);
        var stili = Stili(record);

        Assert.Equal(attesi.Split('|').OrderBy(x => x, StringComparer.Ordinal),
            stili.Where(s => Prezzi.Contains(s.Key)).Select(s => s.Key + "=" + s.Value).OrderBy(x => x, StringComparer.Ordinal));
        // Lo sconto MM e quello FID vanno nella casella sconto, come nel BOX101: i due nomi dei box vecchi non escono.
        Assert.DoesNotContain("sconto_norm", stili.Keys);
        Assert.DoesNotContain("sconto_fid", stili.Keys);

        var cancellati = Cancellati(record);
        Assert.DoesNotContain(Edro21.BoxBenessity.Fagiolo, cancellati);
        Assert.Equal(!Fidelity(combinazione), cancellati.Contains(Edro21.BoxBenessity.Titolari));
    }

    [Theory]
    [InlineData("PERCENTO_MM_ALL", "SCONTO LINEA", false)]
    [InlineData("PERCENTO_FID_ALL_KgL", "Base - sconto linea", false)]
    [InlineData("PERCENTO_FID_ALL", "BASE", true)]
    [InlineData("PERCENTO_MM_ALL_KgL", "", true)]
    [InlineData("PERCENTO_MM_ALL_boxetto", "SCONTO LINEA", false)]
    [InlineData("PERCENTO_FID_ALL_KgL_ofalkg", "SCONTO LINEA", false)]
    public void Lo_sconto_linea_porta_solo_lo_sconto_nel_fagiolo(string combinazione, string ruolo, bool forzato)
    {
        var record = Esporta(combinazione, c => { c.Ruolo = ruolo; if (forzato) c.ScontoLineaForzato = true; });
        Assert.Equal(new[] { "sconto=SCONTO_grande_BY" }, Stili(record).Where(s => Prezzi.Contains(s.Key)).Select(s => s.Key + "=" + s.Value));
        //IST-635: nessun campo di prezzo. Quello con l'euro davanti nel BY e' gia' xxx nella mappa stili.
        Assert.Empty(CampiDiPrezzo(record));

        var cancellati = Cancellati(record);
        Assert.Contains("prezzo_offerta_gruppo", cancellati);
        Assert.Contains("campo_offerta", cancellati);
        Assert.Contains("campo_offerta_KgL_sconto", cancellati);
        Assert.DoesNotContain("gruppo_sconto", cancellati);
        Assert.DoesNotContain(Edro21.BoxBenessity.Fagiolo, cancellati);
        Assert.Equal(!Fidelity(combinazione), cancellati.Contains(Edro21.BoxBenessity.Titolari));
    }

    [Theory]
    [InlineData("PERCENTO_MM_ALL_KgL", "9", "1,99", true)]
    [InlineData("PERCENTO_FID_ALL", "9", "1,99", true)]
    [InlineData("PERCENTO_MM_ALL_KgL", "9", "1,39", false)]
    [InlineData("PERCENTO_MM_ALL_KgL", "24", "1,99", false)]
    public void La_cura_persona_con_prezzi_diversi_esce_a_sconto_linea(string combinazione, string reparto, string prezzoSecondo, bool scontoLinea)
    {
        var caso = new Caso
        {
            Box = Edro21.BoxBenessity.Codice, Combinazione = combinazione, Canale = "BY", Reparto = reparto, PrezzoSecondoMembro = prezzoSecondo,
            ScontoFID = Fidelity(combinazione) ? 42 : 0, ScontoMM = Fidelity(combinazione) ? 0 : 42
        };
        var records = ((JArray)EsportazioneEdro21BoxVecchiTests.Esegui(caso)["records"]!).OfType<JObject>().ToList();
        Assert.Equal(2, records.Count);
        Assert.All(records, r =>
        {
            var campi = Stili(r).Keys.Where(Prezzi.Contains).ToArray();
            if (scontoLinea)
            {
                Assert.Equal(new[] { "sconto" }, campi);
            }
            else
            {
                Assert.Contains("prezzo_offerta", campi);
                Assert.Contains("campo_offerta", campi);
            }
        });
    }

    [Theory]
    [InlineData("TP_FID_KgL")]
    [InlineData("PERCENTO_MM")]
    public void Il_ruolo_sconto_linea_non_cambia_le_altre_meccaniche(string combinazione) =>
        Assert.Equal(Stili(Esporta(combinazione)), Stili(Esporta(combinazione, c => c.Ruolo = "SCONTO LINEA")));

    [Theory]
    [InlineData("BOX1")]
    [InlineData("BOX101")]
    public void Negli_altri_canali_il_ruolo_sconto_linea_non_toglie_i_prezzi(string box)
    {
        Dictionary<string, string> Campi(string ruolo) => Stili(Esporta("PERCENTO_MM_ALL", c => { c.Canale = "SS"; c.Box = box; c.Ruolo = ruolo; }));
        Assert.Contains("campo_offerta", Campi("SCONTO LINEA").Keys);
        Assert.Equal(Campi("BASE"), Campi("SCONTO LINEA"));
    }

    /// IST-635: i campi compilati che portano un prezzo (offerta, barrato, al kg, al litro, all'etto, con
    /// l'euro davanti). Lo sconto linea li toglie tutti.
    private static string[] CampiDiPrezzo(JObject record) => Stili(record).Keys
        .Where(k => k.StartsWith("prezzo_", StringComparison.Ordinal) || k.StartsWith("campo_offerta", StringComparison.Ordinal) || k == "stringa_etto")
        .ToArray();

    /// IST-635: le ref della cura persona del canale SS uscivano nel BOX101 col prezzo barrato accanto allo
    /// sconto grande: il format nuovo toglieva i prezzi solo nel Benessity. Ora come nei box vecchi: la
    /// forzatura e la cura persona con prezzi diversi in ogni canale, il RUOLO "sconto linea" solo nel BY.
    [Theory]
    //Cura persona con prezzi diversi: il caso della issue.
    [InlineData("BOX101", "PERCENTO_FID_ALL", "9", "1,99", false, "BASE", true)]
    [InlineData("BOX101", "PERCENTO_MM_ALL", "9", "1,99", false, "BASE", true)]
    //Forzatura, anche al kg e in un altro box del format nuovo.
    [InlineData("BOX101", "PERCENTO_MM_ALL", "24", null, true, "BASE", true)]
    [InlineData("BOX101", "PERCENTO_FID_ALL", "24", null, true, "BASE", true)]
    [InlineData("BOX101", "PERCENTO_MM_ALL_KgL", "24", null, true, "BASE", true)]
    [InlineData("BOX114", "PERCENTO_FID_ALL", "24", null, true, "BASE", true)]
    //Senza forzatura i prezzi restano: con prezzi uguali, o con prezzi diversi fuori dalla cura persona.
    [InlineData("BOX101", "PERCENTO_MM_ALL", "9", "1,39", false, "BASE", false)]
    [InlineData("BOX101", "PERCENTO_MM_ALL", "24", null, false, "BASE", false)]
    [InlineData("BOX101", "PERCENTO_MM_ALL", "24", "1,99", false, "BASE", false)]
    //Il RUOLO "sconto linea" fuori dal Benessity non toglie i prezzi, neanche nella cura persona.
    [InlineData("BOX101", "PERCENTO_MM_ALL", "24", null, false, "SCONTO LINEA", false)]
    [InlineData("BOX101", "PERCENTO_FID_ALL", "9", "1,39", false, "SCONTO LINEA", false)]
    //La forzatura senza una meccanica ALL non fa niente.
    [InlineData("BOX101", "TP_MM", "24", null, true, "BASE", false)]
    public void Nel_format_nuovo_la_cura_persona_e_la_forzatura_portano_solo_lo_sconto(string box, string combinazione, string reparto, string? prezzoSecondo, bool forzato, string ruolo, bool soloSconto)
    {
        var caso = new Caso
        {
            Id = combinazione, Box = box, Combinazione = combinazione, Canale = "SS", Area = "TO", Reparto = reparto, Ruolo = ruolo,
            ScontoFID = Fidelity(combinazione) ? 42 : 0, ScontoMM = Fidelity(combinazione) ? 0 : 42
        };
        if (prezzoSecondo != null) caso.PrezzoSecondoMembro = prezzoSecondo;
        //Il numero del reparto che decide lo sconto linea viene dal segmento, come in produzione.
        if (reparto == "9") caso.Segmento = EsportazioneEdro21BoxVecchiTests.SegmentoPersona;
        if (forzato) caso.ScontoLineaForzato = true;
        var uscita = EsportazioneEdro21BoxVecchiTests.Esegui(caso);
        Assert.Equal("", uscita["errors"]!.ToString());
        var records = ((JArray)uscita["records"]!).OfType<JObject>().ToList();
        Assert.NotEmpty(records);
        var meccanicaAll = ScontoLineaEdro21.MeccanicaAll(combinazione);
        Assert.All(records, r =>
        {
            if (soloSconto)
            {
                Assert.Contains("sconto", Stili(r).Keys);
                Assert.Empty(CampiDiPrezzo(r));
                Assert.Contains("campo_offerta", Cancellati(r));
            }
            else if (meccanicaAll)
            {
                //Nel BOX101 il prezzo delle meccaniche ALL e' quello con l'euro davanti.
                Assert.Contains("sconto", Stili(r).Keys);
                Assert.Contains("prezzo_offerta_EURprima", Stili(r).Keys);
                Assert.Contains("campo_offerta", Stili(r).Keys);
            }
            else
            {
                Assert.Contains("prezzo_offerta", Stili(r).Keys);
            }
        });
    }

    [Fact]
    public void Nella_descrizione_gli_stili_sono_BY()
    {
        var testo = Esporta("TP_MM")["compiledFields"]!.Single(c => c["labelName"]!.ToString() == "descrizione")["content"]!.ToString();
        Assert.Contains("DES_descr_nome_BY", testo);
        Assert.Contains("DES_descr_gr_BY", testo);
        Assert.DoesNotContain("27_DES", testo);

        var mappa = new Edro21.MappaFormatNuovo(Edro21.LeggiVersioneMappaFormatNuovo(Source("SourceMappaStili.json"), Edro21.VersioneMappaFormatNuovo));
        var stili = Edro21.StiliDescrizioneFormatNuovo(mappa, "TP_MM", "BOX1_BY");
        Assert.Equal("DES_descr_es_BY", stili.Esempio());
        Assert.Equal("DES_descr_alkg_BY", stili.AlKg());
    }

    [Theory]
    [InlineData("OA")]
    [InlineData("VUOTA")]
    public void Senza_prezzi_il_fagiolo_e_i_titolari_non_ci_sono(string combinazione)
    {
        var cancellati = Cancellati(Esporta(combinazione));
        Assert.Contains(Edro21.BoxBenessity.Fagiolo, cancellati);
        Assert.Contains(Edro21.BoxBenessity.Titolari, cancellati);
    }

    [Fact]
    public void Una_meccanica_boxetto_senza_le_sue_righe_usa_quella_senza_boxetto()
    {
        var mappa = new Edro21.MappaFormatNuovo(Edro21.LeggiVersioneMappaFormatNuovo(Source("SourceMappaStili.json"), Edro21.VersioneMappaFormatNuovo));
        Assert.Equal("TP_MM_boxetto_BY", Edro21.ChiaveFormatNuovo(mappa, "TP_MM_boxetto", "BOX1_BY"));
        Assert.Equal("TP_FID_BY", Edro21.ChiaveFormatNuovo(mappa, "TP_FID_boxetto", "BOX1_BY"));
        Assert.Equal("TP_FID_BY", Edro21.ChiaveFormatNuovo(mappa, "TP_FID_ofalkg", "BOX1_BY"));
        Assert.Equal("TP_MM", Edro21.ChiaveFormatNuovo(mappa, "TP_MM", "BOX101"));
    }

    [Fact]
    public void Nessun_logo_automatico_nel_Benessity()
    {
        string[] Loghi(string canale, string box) => Esporta("TP_MM", c => { c.Canale = canale; c.Box = box; c.Territorialita = "inostriori_TO"; })
            ["loghiAutomatici"]!.Select(l => l.ToString()).ToArray();
        Assert.NotEmpty(Loghi("SS", "BOX1"));
        Assert.Empty(Loghi("BY", "BOX1_BY"));

        var loghi = new Dictionary<string, string> { ["Logo_ADQnaz"] = "x", [Edro21.CatalogoLocale.TimbriDiLavorazione.First()] = "y" };
        Edro21.BoxBenessity.TieniSoloITimbri(loghi);
        Assert.Equal("y", Assert.Single(loghi).Value);
    }

    /* ---- la configurazione ---- */

    [Fact]
    public void Il_canale_ha_un_kit_suo_con_il_solo_BOX1_BY_anche_dopo_un_salvataggio()
    {
        var root = JsonConvert.DeserializeObject<DbFrameworkCss>(Source("SourceFrameworkCss.json"))!;
        string KitBY(DbFrameworkCss db) => JsonConvert.SerializeObject(db.dbRidimensionamentiAllineamenti.modificheCssPerKit.Single(k => k.kit.canaliValidi.Contains("BY")));
        Assert.Equal(KitBY(root), KitBY(JsonConvert.DeserializeObject<DbFrameworkCss>(JsonConvert.SerializeObject(root))!));
        foreach (var db in new[] { root, JsonConvert.DeserializeObject<DbFrameworkCss>(JsonConvert.SerializeObject(root))! })
        {
            var kit = Assert.Single(db.dbRidimensionamentiAllineamenti.modificheCssPerKit, k => k.kit.canaliValidi.Contains("BY"));
            Assert.Equal(new[] { "BY" }, kit.kit.canaliValidi);
            Assert.Equal(new[] { 1 }, kit.kit.kitTipoLavorazioniValide);
            var voce = Assert.Single(kit.operazioniPerBox);
            Assert.Equal(new[] { Edro21.BoxBenessity.Codice }, voce.nomiBox);
            // IST-686: con lo sconto effettivo i prezzi si impilano con contenuto_fagiolo_sconto_effettivo.
            Assert.Equal(new[] { "LBL_Carte", "fagiolo_BY", "contenuto_fagiolo", "contenuto_fagiolo_sconto_effettivo", "descrizione", "PosizionamentoBolli" }, voce.allineamenti.Select(a => a.nomeGruppo));
            var scala = Assert.Single(voce.postRidimensionamenti, p => p.nomeGruppo == "sconto_linea");
            Assert.Equal("180%", Assert.Single(scala.ridimensionamenti!).setScale);
        }
    }

    [Fact]
    public void SourceACPV_ha_il_canale_e_la_combinazione_con_la_Toscana()
    {
        var acpv = JObject.Parse(Source("SourceACPV.json"));
        var canale = Assert.Single(acpv["canali"]!, c => c["sigla"]!.ToString() == "BY")["guidID"]!.ToString();
        var area = Assert.Single(acpv["aree"]!, a => a["sigla"]!.ToString() == "TO")["guidID"]!.ToString();
        Assert.Equal("d8b17421-dd51-4ad5-9bbf-593c9dea0ae6", canale);
        Assert.Equal(area, Assert.Single(acpv["combinazioni"]!, c => c["guidIDCanale"]!.ToString() == canale)["guidIDArea"]!.ToString());
    }
}
