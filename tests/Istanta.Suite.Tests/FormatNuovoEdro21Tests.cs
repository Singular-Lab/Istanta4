using AgenziaLib;
using IstantaLib;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-141f1746, TASK-ce622978: il BOX101 di Edro21 (nuovo format) legge i suoi stili dalla chiave
/// "nuovoFormat" di SourceMappaStili.json. Nella mappa nuova uno stile compila il campo, "xxx" vuol
/// dire che per quella meccanica l'etichetta non esiste (si toglie, con il suo gruppo), e una riga che
/// manca lascia lo stile del box. La meccanica si cerca senza le declinazioni che il format nuovo non
/// ha. Dal TASK-ce622978 il BOX101 ha una strada sua nell'esportazione (funzioni della classe Edro21,
/// regione "Format nuovo"): non passa dalla dichiarazione dei box ne' da parseMeccanica, e il codice
/// dei box vecchi non lo nomina piu'. La descrizione e' comune e prende gli stili da chi la compone.
/// </summary>
public class FormatNuovoEdro21Tests
{
    private static readonly Lazy<string> FileMappa = new(() =>
        File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Edro21/SourceMappaStili.json")));

    private static Edro21.MappaFormatNuovo MappaNuova() =>
        new(Edro21.LeggiVersioneMappaFormatNuovo(FileMappa.Value, Edro21.VersioneMappaFormatNuovo));

    private static Edro21.MappaFormatNuovo Mappa(params Stili[] righe) => new(righe);

    private static Stili Riga(string meccanica, string campo, string stile) => new() { meccanica = meccanica, nome_campo = campo, stile = stile };

    // --- chiave della meccanica ---

    [Theory]
    [InlineData("TP_MM", "TP_MM")]
    [InlineData("TP_MM_evento", "TP_MM")]
    [InlineData("TP_MM_evento_SC", "TP_MM")]
    [InlineData("TP_MM_KgL_sdb", "TP_MM_KgL")]
    [InlineData("PERCENTO_MM_ALL_boxetto_bdp", "PERCENTO_MM_ALL_boxetto")]
    [InlineData("TP_FID_KgL_ofalkg_LOC", "TP_FID_KgL_ofalkg")]
    [InlineData("PERCENTO_FID_focus", "PERCENTO_FID")]
    [InlineData("TP_MM_123_mercato_ricorrenza_sapori_regionale", "TP_MM")]
    [InlineData("TP_FID_inostriori_territorio_parafarmacia", "TP_FID")]
    [InlineData("TP_MM_minicoll_bonus_ofaconf", "TP_MM")]
    [InlineData("TP_FID_KgL_mercato", "TP_FID_KgL")]
    [InlineData("TP_MM_BFist", "TP_MM")]
    [InlineData("TP_MM_INT", "TP_MM")]
    [InlineData("TP_MM_RIL", "TP_MM")]
    [InlineData("TP_MM_Evento", "TP_MM")]
    [InlineData("50al50Norm", "PERCENTO_MM_ALL")]
    [InlineData("50al50Norm_KgL_SC", "PERCENTO_MM_ALL_KgL")]
    [InlineData("50al50Fid_KgL", "PERCENTO_FID_ALL_KgL")]
    [InlineData("PERCENTO_FID_ALL_KgL", "PERCENTO_FID_ALL_KgL")]
    [InlineData("TP_MM_SCONTO", "TP_MM_SCONTO")]
    [InlineData("TP_MM_eventoX", "TP_MM_eventoX")]
    [InlineData("NM_MM", "NM_MM")]
    [InlineData("", "")]
    [InlineData(null, "")]
    public void La_chiave_perde_le_declinazioni_del_format_vecchio(string? combinazione, string attesa)
    {
        Assert.Equal(attesa, Edro21.ChiaveMeccanicaFormatNuovo(combinazione!));
    }

    // --- mappa ---

    [Fact]
    public void Stile_xxx_e_riga_mancante()
    {
        var mappa = Mappa(Riga("TP_MM", "prezzo_offerta", "27_PREZ_PrezzoOfferta"), Riga("TP_MM", "sconto_norm", " XXX "));

        Assert.Equal("27_PREZ_PrezzoOfferta", Edro21.StileFormatNuovo(mappa, "TP_MM", "prezzo_offerta"));
        Assert.Equal(Edro21.NonPrevistoFormatNuovo, Edro21.StileFormatNuovo(mappa, "TP_MM", "sconto_norm"));
        Assert.Equal("", Edro21.StileFormatNuovo(mappa, "TP_MM", "M_MM"));
        Assert.Equal("", Edro21.StileFormatNuovo(mappa, "NM_MM", "prezzo_offerta"));
        Assert.Equal("", Edro21.StileFormatNuovo(Edro21.MappaFormatNuovo.Vuota, "TP_MM", "prezzo_offerta"));
    }

    [Fact]
    public void A_parita_di_meccanica_e_campo_vale_la_prima_riga()
    {
        var mappa = Mappa(Riga("TP_MM", "prezzo_offerta", "27_A"), Riga("TP_MM", "prezzo_offerta", "27_B"));

        Assert.Equal("27_A", Edro21.StileFormatNuovo(mappa, "TP_MM", "prezzo_offerta"));
    }

    [Fact]
    public void La_versione_si_legge_dalla_sua_chiave()
    {
        const string json = "{\"stileList\":[{\"meccanica\":\"A\",\"nome_campo\":\"b\",\"stile\":\"c\"}],\"nuovoFormat\":[{\"meccanica\":\"TP_MM\",\"nome_campo\":\"prezzo_offerta\",\"stile\":\"27_X\"}]}";

        var riga = Assert.Single(Edro21.LeggiVersioneMappaFormatNuovo(json, "nuovoFormat"));
        Assert.Equal("27_X", riga.stile);
        Assert.Empty(Edro21.LeggiVersioneMappaFormatNuovo(json, "altra"));
        Assert.Empty(Edro21.LeggiVersioneMappaFormatNuovo("{\"nuovoFormat\":5}", "nuovoFormat"));
        Assert.Empty(Edro21.LeggiVersioneMappaFormatNuovo("", "nuovoFormat"));
    }

    [Fact]
    public void La_mappa_nuova_di_Edro21_e_quella_del_cliente()
    {
        // TASK-36599cf9: le righe _BY sono del canale Benessity (BenessityEdro21Tests).
        var righe = Edro21.LeggiVersioneMappaFormatNuovo(FileMappa.Value, Edro21.VersioneMappaFormatNuovo)
            .Where(r => !r.meccanica.EndsWith("_BY")).ToList();
        var mappa = MappaNuova();
        Assert.Equal(75 + 33, mappa.Meccaniche);

        // TASK-68a4eb0e: la versione 5 del cliente (le correzioni della 3 sono sue), ripulita dai
        // tabulatori doppi delle PUNTI_PERCENTO e con 2xTP_FD_KgL senza lo spazio nel nome. Le righe
        // errore/agenzia delle PUNTI restano come le ha scritte il cliente: il BOX101 non le compila.
        Assert.Equal(2948, righe.Count);
        Assert.Equal(75, righe.Select(r => r.meccanica).Distinct().Count());
        Assert.All(righe, r => Assert.True(r.stile.StartsWith("27_") || r.stile == "xxx"
            || (r.nome_campo, r.stile) is ("errore", "ERR_Errore") or ("agenzia", "AGE_Agenzia"), r.meccanica + " " + r.nome_campo + " " + r.stile));
        Assert.All(righe, r => Assert.True(!r.meccanica.Contains(' ') && !r.meccanica.StartsWith("2x_"), r.meccanica));
        Assert.All(righe, r => Assert.True(r.nome_campo.Trim() == r.nome_campo && r.nome_campo != "" && r.stile.Trim() == r.stile, r.meccanica));
        Assert.Equal("27_Campo_punti1_MC", Edro21.StileFormatNuovo(mappa, "PUNTI_minicoll", "punti1"));
        Assert.Equal("27_Campo_range1_bonus", Edro21.StileFormatNuovo(mappa, "PUNTI_PERCENTO_bonus", "range1"));
        // TASK-68a4eb0e, ciclo 2: nella versione 5 dieci PUNTI_MULTI avevano TipoPunti1 sul tipo_punti2,
        // errore confermato: la seconda riga dei punti ha sempre lo stile TipoPunti2.
        var tipiPunti2 = righe.Where(r => r.nome_campo == "tipo_punti2" && r.stile != Edro21.NonPrevistoFormatNuovo).ToList();
        Assert.Equal(12, tipiPunti2.Count);
        Assert.All(tipiPunti2, r => Assert.StartsWith("27_Campo_TipoPunti2_", r.stile));
        Assert.Equal("27_Campo_TipoPunti2_MC", Edro21.StileFormatNuovo(mappa, "PUNTI_MULTI_TP_KgL_minicoll", "tipo_punti2"));
        Assert.Equal("27_Campo_TipoPunti2_bonus", Edro21.StileFormatNuovo(mappa, "PUNTI_MULTI_PERCENTO_bonus", "tipo_punti2"));
        // TASK-68a4eb0e, ciclo 3: anche range2 a xxx nelle PUNTI_MULTI_TP era un errore. Ogni PUNTI_MULTI
        // ha la seconda riga dei punti intera: range2, punti2 e tipo_punti2 con il loro stile.
        foreach (var multi in righe.Where(r => r.meccanica.StartsWith("PUNTI_MULTI")).Select(r => r.meccanica).Distinct())
        {
            var contesto = multi.EndsWith("_minicoll") ? "MC" : "bonus";
            foreach (var campo in new[] { "range2", "punti2" })
            {
                Assert.Equal("27_Campo_" + campo + "_" + contesto, Edro21.StileFormatNuovo(mappa, multi, campo));
            }
            Assert.Equal("27_Campo_TipoPunti2_" + contesto, Edro21.StileFormatNuovo(mappa, multi, "tipo_punti2"));
        }
        Assert.Equal(Edro21.NonPrevistoFormatNuovo, Edro21.StileFormatNuovo(mappa, "TP_MM", "campo_offerta_KgL"));
        Assert.Equal("27_PREZ_Campo_alKgL", Edro21.StileFormatNuovo(mappa, "TP_MM_KgL", "campo_offerta_KgL"));
        Assert.Equal("27_PREZ_PrezzoOfferta", Edro21.StileFormatNuovo(mappa, "TP_MM", "prezzo_offerta"));
        Assert.Equal("27_PREZ_PrezzoOfferta_EURprima_boxetto", Edro21.StileFormatNuovo(mappa, "PERCENTO_MM_ALL_boxetto", "prezzo_offerta_etto_EURprima"));
        Assert.Equal("27_SCONTO_grande", Edro21.StileFormatNuovo(mappa, "PERCENTO_FID_ALL", "sconto_fid"));
        Assert.Equal(Edro21.NonPrevistoFormatNuovo, Edro21.StileFormatNuovo(mappa, "TP_MM", "prezzo_offerta_EURprima"));
        Assert.Equal("27_PREZ_PezzConf_NM", Edro21.StileFormatNuovo(mappa, "NM_MM", "PezzConf_NM"));
        Assert.Equal("27_PREZ_PezzConf_NM", Edro21.StileFormatNuovo(mappa, "2xTP_FID_KgL", "PezzConf_NM"));
        // TASK-fd0583fd, lotto 2: la 2xTP FD e' fidelity, le sue righe sono 2xTP_FID (anche nella mappa del cliente).
        Assert.DoesNotContain(righe, r => r.meccanica.StartsWith("2xTP_FD"));
        Assert.Equal(39, righe.Count(r => r.meccanica == "2xTP_FID"));
        Assert.Equal(39, righe.Count(r => r.meccanica == "2xTP_FID_KgL"));
        Assert.Equal("27_PREZ_PrezzoOfferta", Edro21.StileFormatNuovo(mappa, "2xTP_MM", "prezzo_offerta"));
        Assert.Equal(Edro21.NonPrevistoFormatNuovo, Edro21.StileFormatNuovo(mappa, "PERCENTO_MM_boxetto", "sconto_norm"));
        Assert.Equal("27_DES_Descrizione", Edro21.StileFormatNuovo(mappa, "PERCENTO_MM_boxetto", "descrizione"));
    }

    [Fact]
    public void La_mappa_principale_resta_quella_di_prima()
    {
        var principale = JObject.Parse(FileMappa.Value).ToObject<MappaStili>()!;

        Assert.True(principale.stileList.Count > 60000);
        Assert.DoesNotContain(principale.stileList, r => r.stile.StartsWith("27_"));
    }

    // --- scelta delle etichette ---

    private static Func<string, string> Valori(Dictionary<string, string> v) => c => v.TryGetValue(c, out var x) ? x : "";

    [Fact]
    public void Vale_il_primo_campo_con_uno_stile()
    {
        var mappa = Mappa(
            Riga("TP_MM_KgL_ofalkg", "prezzo_offerta", "xxx"),
            Riga("TP_MM_KgL_ofalkg", "prezzo_offerta_KgL", "27_PREZ_PrezzoOfferta"),
            Riga("TP_MM_KgL_ofalkg", "prezzo_offerta_etto", "xxx"));
        var scelta = Edro21.ScegliFormatNuovo(mappa, "TP_MM_KgL_ofalkg", new[] { "prezzo_offerta", "prezzo_offerta_KgL", "prezzo_offerta_etto" },
            Valori(new() { ["prezzo_offerta"] = "2,49", ["prezzo_offerta_KgL"] = "9,96" }));

        Assert.Equal((Edro21.EsitoFormatNuovo.Compila, "prezzo_offerta_KgL", "27_PREZ_PrezzoOfferta", "9,96"), scelta);
    }

    [Fact]
    public void Tutte_xxx_o_senza_valore_si_toglie()
    {
        var mappa = Mappa(Riga("TP_MM", "sconto_norm", "xxx"), Riga("TP_MM", "sconto_fid", "xxx"), Riga("TP_FID", "prezzo_offerta_EURprima", "27_E"));

        Assert.Equal(Edro21.EsitoFormatNuovo.Togli, Edro21.ScegliFormatNuovo(mappa, "TP_MM", new[] { "sconto_norm", "sconto_fid" }, Valori(new() { ["sconto_norm"] = "30" })).esito);
        Assert.Equal(Edro21.EsitoFormatNuovo.Togli, Edro21.ScegliFormatNuovo(mappa, "TP_FID", new[] { "prezzo_offerta_EURprima" }, Valori(new() { ["prezzo_offerta_EURprima"] = "  " })).esito);
    }

    [Fact]
    public void Senza_righe_resta_lo_stile_del_box_se_c_e_un_valore()
    {
        var mappa = Mappa(Riga("TP_MM", "M_MM", "xxx"));

        Assert.Equal((Edro21.EsitoFormatNuovo.StileDelBox, "M_MM", "", "3 pezzi € 1,00"),
            Edro21.ScegliFormatNuovo(mappa, "NM_MM", new[] { "M_MM" }, Valori(new() { ["M_MM"] = "3 pezzi € 1,00" })));
        Assert.Equal(Edro21.EsitoFormatNuovo.Togli, Edro21.ScegliFormatNuovo(mappa, "NM_MM", new[] { "PezzConf_NM" }, Valori(new())).esito);
    }

    // --- la strada del BOX101 ---

    private static (Dictionary<string, CompiledField> campi, List<string> cancellati) Compila(string meccanica, Edro21.ValoriFormatNuovo valori)
    {
        var interprete = new CompiledFieldInterpreter();
        Edro21.CompilaRecordFormatNuovo(interprete, MappaNuova(), meccanica, valori, meccanica);
        interprete.finalizeFields();
        var risultato = interprete.getFields();
        return (risultato.compiledFields.ToDictionary(f => f.labelName), risultato.deletedFields.ToList());
    }

    [Fact]
    public void TP_MM_prezzo_e_al_kg_il_resto_si_toglie()
    {
        // TASK-68a4eb0e: dalla versione 5 il prezzo al kg esce solo nelle meccaniche KgL.
        var (campi, cancellati) = Compila("TP_MM_KgL_evento", new Edro21.ValoriFormatNuovo
        {
            prezzo_offerta = "1,99",
            prezzo_offerta_EURprima = "€ 1,99",
            campo_offerta = "€ 2,50",
            campo_offerta_KgL = "al kg € 3,98",
            campo_offerta_KgL_sconto = "al kg da € 5,00 a € 3,98",
            sconto_effettivo_grande = "-20%",
        });

        Assert.Equal(new[] { "campo_offerta_KgL_sconto", "prezzo_offerta" }, campi.Keys.OrderBy(k => k));
        Assert.Equal(("27_PREZ_PrezzoOfferta", "1,99"), (campi["prezzo_offerta"].paragraphName, campi["prezzo_offerta"].content));
        Assert.Equal(("27_PREZ_Campo_alKgL", "al kg € 3,98"), (campi["campo_offerta_KgL_sconto"].paragraphName, campi["campo_offerta_KgL_sconto"].content));
        Assert.Equal(VeicolatureEdro21.PrezzoAlKg, campi["campo_offerta_KgL_sconto"].veicolatoDa);
        Assert.Equal(VeicolatureEdro21.PrezzoOfferta, campi["prezzo_offerta"].veicolatoDa);

        Assert.DoesNotContain("prezzo_offerta_gruppo", cancellati);
        foreach (var tolto in new[] { "prezzo_offerta_EURprima", "gruppo_prezzo_secondario", "campo_offerta", "sconto", "gruppo_sconto",
                     "sconto_effettivo_grande", "gruppo_sconto_effettivo", "PezzConf_NM", "gruppo_pezzi_conf", "M_MM", "sy_etto", "sy_etto_sconto",
                     "LBL_Reparto", "LBL_Titolari" })
        {
            Assert.Contains(tolto, cancellati);
        }
    }

    [Fact]
    public void Percentuale_etto_del_boxetto()
    {
        var (campi, cancellati) = Compila("PERCENTO_MM_ALL_boxetto_bdp", new Edro21.ValoriFormatNuovo
        {
            prezzo_offerta = "1,49",
            prezzo_offerta_etto = "0,75",
            prezzo_offerta_etto_EURprima = "€ 0,75",
            campo_offerta_etto = "€ 1,00",
            stringa_etto = "all'etto da € 1,00 a € 0,75",
            sconto_norm = "25",
        });

        Assert.Equal("27_PREZ_PrezzoOfferta_EURprima_boxetto", campi["prezzo_offerta_EURprima"].paragraphName);
        Assert.Equal("€ 0,75", campi["prezzo_offerta_EURprima"].content);
        Assert.Equal(("27_PREZ_PrezzoBase_barrato", "€ 1,00"), (campi["campo_offerta"].paragraphName, campi["campo_offerta"].content));
        Assert.Equal(("27_PREZ_Campo_alKgL_Descr2_boxetto", "all'etto da € 1,00 a € 0,75"), (campi["campo_offerta_KgL_sconto"].paragraphName, campi["campo_offerta_KgL_sconto"].content));
        Assert.Equal(("27_SCONTO_grande", "25"), (campi["sconto"].paragraphName, campi["sconto"].content));
        Assert.False(campi.ContainsKey("prezzo_offerta"));

        Assert.Contains("prezzo_offerta_gruppo", cancellati);
        Assert.Contains("sy_etto", cancellati);
        Assert.DoesNotContain("sy_etto_sconto", cancellati);
    }

    [Fact]
    public void Nel_boxetto_TP_MM_la_stringa_dell_etto_e_il_prezzo_al_kg_come_nei_box_vecchi()
    {
        var mappa = Mappa(Riga("TP_MM_boxetto", "stringa_etto", "27_S"));
        var interprete = new CompiledFieldInterpreter();

        Edro21.CompilaRecordFormatNuovo(interprete, mappa, "TP_MM_boxetto", new Edro21.ValoriFormatNuovo
        {
            stringa_etto = "all'etto € 0,40",
            campo_offerta_KgL = "al kg € 3,98",
        }, "TP_MM_boxetto");
        interprete.finalizeFields();

        var campo = interprete.getFields().compiledFields.Single(f => f.labelName == "campo_offerta_KgL_sconto");
        Assert.Equal(("27_S", "al kg € 3,98"), (campo.paragraphName, campo.content));
    }

    [Fact]
    public void Le_meccaniche_a_pezzi_prendono_gli_stili_della_mappa()
    {
        // TASK-e7dad63c: dalla versione 3 la mappa ha le righe delle meccaniche a pezzi (grafica E).
        var (campi, cancellati) = Compila("NM_MM_KgL", new Edro21.ValoriFormatNuovo
        {
            prezzo_offerta = "2,00",
            campo_offerta_KgL_sconto = "al kg da € 5,00 a € 4,00",
            PezzConf_NM = "3 pezzi",
            M_MM_str = "3 pezzi € 1,00",
            M_FID_str = "2 pezzi € 1,50",
        });

        Assert.Equal(("27_PREZ_PrezzoOfferta", "2,00"), (campi["prezzo_offerta"].paragraphName, campi["prezzo_offerta"].content));
        Assert.Equal(("27_PREZ_Campo_alKgL_da-a", "al kg da € 5,00 a € 4,00"), (campi["campo_offerta_KgL_sconto"].paragraphName, campi["campo_offerta_KgL_sconto"].content));
        Assert.Equal(("27_PREZ_PezzConf_NM", "3 pezzi"), (campi["PezzConf_NM"].paragraphName, campi["PezzConf_NM"].content));
        Assert.Equal(("27_PREZ_Campo_M_MM", "3 pezzi € 1,00"), (campi["M_MM"].paragraphName, campi["M_MM"].content));
        Assert.Equal(VeicolatureEdro21.PezziMMConPrezzo, campi["M_MM"].veicolatoDa);
        Assert.DoesNotContain("gruppo_pezzi_conf", cancellati);
    }

    [Fact]
    public void Una_meccanica_a_pezzi_fidelity_usa_il_testo_fidelity()
    {
        var (campi, _) = Compila("NM_FID", new Edro21.ValoriFormatNuovo { prezzo_offerta = "2,00", M_MM_str = "3 pezzi", M_FID_str = "2 pezzi fid" });

        Assert.Equal("2 pezzi fid", campi["M_MM"].content);
        Assert.Equal(VeicolatureEdro21.PezziFIDConPrezzo, campi["M_MM"].veicolatoDa);
    }

    [Fact]
    public void Fuori_dalle_meccaniche_a_pezzi_M_MM_si_toglie()
    {
        var (campi, cancellati) = Compila("TP_MM", new Edro21.ValoriFormatNuovo { prezzo_offerta = "2,00", M_MM_str = "3 pezzi" });

        Assert.False(campi.ContainsKey("M_MM"));
        Assert.Contains("M_MM", cancellati);
    }

    // --- le grafiche della mappa del cliente (TASK-e7dad63c, versione 3) ---

    private static readonly string[] EtichettePrezzo = Edro21.EtichettePrezzoFormatNuovo.Select(e => e.etichetta).ToArray();

    /// Tutti i prezzi che l'esportazione puo' calcolare, valorizzati: cosi' si vede quali la mappa
    /// lascia uscire.
    private static Edro21.ValoriFormatNuovo ValoriPieni() => new()
    {
        prezzo_offerta = "1,99",
        prezzo_offerta_KgL = "3,98",
        prezzo_offerta_etto = "0,40",
        prezzo_offerta_EURprima = "€ 1,99",
        prezzo_offerta_KgL_EURprima = "€ 3,98",
        prezzo_offerta_etto_EURprima = "€ 0,40",
        campo_offerta = "€ 2,50",
        campo_offerta_ofalkg = "€ 5,00",
        campo_offerta_etto = "€ 0,50",
        campo_offerta_KgL_sconto = "al kg da € 5,00 a € 3,98",
        campo_offerta_KgL = "al kg € 3,98",
        campo_offerta_conf_sconto = "a conf. da € 2,50 a € 1,99",
        campo_offerta_conf = "a conf. € 1,99",
        stringa_etto = "all'etto € 0,40",
        sconto_norm = "20",
        sconto_fid = "20",
        sconto_effettivo_grande = "-20%",
    };

    [Fact]
    public void TP_FID_prezzo_grande_barrato_e_sconto_effettivo_senza_EURprima()
    {
        var (campi, cancellati) = Compila("TP_FID_KgL_mercato", ValoriPieni());

        Assert.Equal(new[] { "campo_offerta", "campo_offerta_KgL_sconto", "prezzo_offerta", "sconto_effettivo_grande" }, campi.Keys.OrderBy(k => k));
        Assert.Equal(("27_PREZ_PrezzoOfferta", "1,99"), (campi["prezzo_offerta"].paragraphName, campi["prezzo_offerta"].content));
        Assert.Equal(("27_PREZ_PrezzoBase_barrato", "€ 2,50"), (campi["campo_offerta"].paragraphName, campi["campo_offerta"].content));
        Assert.Equal("27_PREZ_Campo_alKgL_da-a", campi["campo_offerta_KgL_sconto"].paragraphName);
        Assert.Equal("27_Sconto_effettivo_grande", campi["sconto_effettivo_grande"].paragraphName);
        Assert.Contains("prezzo_offerta_EURprima", cancellati);
        Assert.Contains("gruppo_prezzo_secondario", cancellati);
    }

    [Theory]
    [InlineData("PERCENTO_MM", "sconto_norm")]
    [InlineData("PERCENTO_MM_KgL_evento", "sconto_norm")]
    [InlineData("PERCENTO_FID_KgL", "sconto_fid")]
    public void Le_percentuali_non_ALL_mostrano_solo_la_percentuale(string meccanica, string campoSconto)
    {
        var valori = ValoriPieni();
        if (campoSconto == "sconto_norm")
        {
            valori.sconto_fid = "";
        }
        else
        {
            valori.sconto_norm = "";
        }

        var (campi, cancellati) = Compila(meccanica, valori);

        Assert.Equal("sconto", Assert.Single(campi.Keys));
        Assert.Equal(("27_SCONTO_grande", "20"), (campi["sconto"].paragraphName, campi["sconto"].content));
        foreach (var tolto in new[] { "prezzo_offerta_gruppo", "gruppo_prezzo_secondario", "campo_offerta", "campo_offerta_KgL_sconto" })
        {
            Assert.Contains(tolto, cancellati);
        }
    }

    [Fact]
    public void TP_MM_KgL_ofalkg_sotto_il_prezzo_va_il_prezzo_a_confezione()
    {
        var (campi, _) = Compila("TP_MM_KgL_ofalkg", ValoriPieni());

        Assert.Equal(("27_PREZ_PrezzoOfferta", "3,98"), (campi["prezzo_offerta"].paragraphName, campi["prezzo_offerta"].content));
        Assert.Equal(("27_PREZ_Campo_aconf", "a conf. € 1,99"), (campi["campo_offerta_KgL_sconto"].paragraphName, campi["campo_offerta_KgL_sconto"].content));
    }

    [Theory]
    [InlineData("VAL_MM")]
    [InlineData("VAL_FID_KgL")]
    [InlineData("OA")]
    [InlineData("ALTRO_KgL")]
    [InlineData("VEDERE_NOTE")]
    [InlineData("VUOTA_KgL")]
    [InlineData("PERCENTO_MM_boxetto")]
    public void Le_meccaniche_con_la_sola_descrizione_non_mostrano_prezzi(string meccanica)
    {
        var (campi, cancellati) = Compila(meccanica, ValoriPieni());

        Assert.Empty(campi.Keys.Intersect(EtichettePrezzo));
        foreach (var tolto in new[] { "prezzo_offerta", "prezzo_offerta_EURprima", "campo_offerta", "campo_offerta_KgL_sconto", "sconto", "sconto_effettivo_grande" })
        {
            Assert.Contains(tolto, cancellati);
        }
    }

    [Fact]
    public void Il_boxetto_PERCENTO_MM_ALL_resta_la_percentuale_all_etto()
    {
        var (campi, _) = Compila("PERCENTO_MM_ALL_boxetto", ValoriPieni());

        Assert.Equal(new[] { "campo_offerta", "campo_offerta_KgL_sconto", "prezzo_offerta_EURprima", "sconto" }, campi.Keys.OrderBy(k => k));
        Assert.Equal("27_PREZ_PrezzoOfferta_EURprima_boxetto", campi["prezzo_offerta_EURprima"].paragraphName);
    }

    [Fact]
    public void Le_2xTP_mostrano_il_prezzo_e_senza_pezzi_niente_bollino()
    {
        var (campi, cancellati) = Compila("2xTP_FID_KgL", ValoriPieni());

        Assert.Equal("prezzo_offerta", Assert.Single(campi.Keys));
        Assert.Equal("27_PREZ_PrezzoOfferta", campi["prezzo_offerta"].paragraphName);
        Assert.Contains("PezzConf_NM", cancellati);
        Assert.Contains("gruppo_pezzi_conf", cancellati);
    }

    [Theory]
    [InlineData("TP_MM", "TP_MM_KgL", "27_PREZ_Campo_alKgL")]
    [InlineData("TP_FID", "TP_FID_KgL", "27_PREZ_Campo_alKgL_da-a")]
    [InlineData("PERCENTO_MM_ALL", "PERCENTO_MM_ALL_KgL", "27_PREZ_Campo_alKgL_da-a")]
    [InlineData("PERCENTO_FID_ALL", "PERCENTO_FID_ALL_KgL", "27_PREZ_Campo_alKgL_da-a")]
    [InlineData("PERCENTO_0-50-100_MM_ALL", "PERCENTO_0-50-100_MM_ALL_KgL", "27_PREZ_Campo_alKgL_da-a")]
    [InlineData("PERCENTO_0-50-100_FID_ALL", "PERCENTO_0-50-100_FID_ALL_KgL", "27_PREZ_Campo_alKgL_da-a")]
    [InlineData("sottocosto", "sottocosto_KgL", "27_PREZ_Campo_alKgL_da-a")]
    public void Il_prezzo_al_kg_esce_solo_nelle_meccaniche_KgL(string senzaKgL, string conKgL, string stileAlKg)
    {
        // TASK-68a4eb0e: nella versione 5 il cliente ha messo xxx alle righe al kg delle meccaniche
        // senza KgL, dove gli stili al kg non si applicano.
        var (campiSenza, cancellatiSenza) = Compila(senzaKgL, ValoriPieni());
        Assert.False(campiSenza.ContainsKey("campo_offerta_KgL_sconto"), senzaKgL);
        Assert.Contains("campo_offerta_KgL_sconto", cancellatiSenza);

        var (campiCon, _) = Compila(conKgL, ValoriPieni());
        Assert.Equal(stileAlKg, campiCon["campo_offerta_KgL_sconto"].paragraphName);
    }

    [Theory]
    [InlineData("PUNTI_minicoll")]
    [InlineData("PUNTI_TP_bonus")]
    public void Le_righe_PUNTI_della_mappa_non_cambiano_il_BOX101(string meccanica)
    {
        // TASK-68a4eb0e: le PUNTI minicoll e bonus della versione 5 sono per i box nuovi. Nel BOX101 la
        // meccanica si cerca senza _minicoll e _bonus, e la mappa non ha le PUNTI senza: i prezzi
        // escono senza stile, come prima.
        var chiave = Edro21.ChiaveMeccanicaFormatNuovo(meccanica);
        Assert.False(chiave.Contains("minicoll") || chiave.Contains("bonus"), chiave);
        Assert.Equal("", Edro21.StileFormatNuovo(MappaNuova(), chiave, "prezzo_offerta"));

        var (campi, _) = Compila(meccanica, new Edro21.ValoriFormatNuovo { prezzo_offerta = "1,00" });
        Assert.Equal(("", "1,00"), (campi["prezzo_offerta"].paragraphName ?? "", campi["prezzo_offerta"].content));
    }

    [Theory]
    [InlineData("TP_MM", true)]
    [InlineData("PERCENTO_MM_ALL", true)]
    [InlineData("ALTRO_FID", true)]
    [InlineData("OA_FID", true)]
    [InlineData("VEDERE_NOTE_FID", true)]
    [InlineData("TP_FID", false)]
    [InlineData("PERCENTO_FID_ALL_KgL", false)]
    [InlineData("PUNTI_TP", false)]
    public void LBL_Titolari_segue_le_regole_dei_box_vecchi_e_LBL_Reparto_si_toglie_sempre(string meccanica, bool tolto)
    {
        var (_, cancellati) = Compila(meccanica, new Edro21.ValoriFormatNuovo { prezzo_offerta = "1,00" });

        Assert.Equal(tolto, cancellati.Contains("LBL_Titolari"));
        Assert.Contains("LBL_Reparto", cancellati);
    }

    // --- gli stili della descrizione ---

    [Fact]
    public void Nel_format_nuovo_la_descrizione_prende_la_mappa_nuova_e_con_xxx_lo_stile_del_box()
    {
        var mappa = Mappa(Riga("TP_MM", "descr_nome", "27_DES_descr_nome"), Riga("TP_MM", "descr_marca", "xxx"));
        var stili = Edro21.StiliDescrizioneFormatNuovo(mappa, "TP_MM_mercato");

        Assert.Equal("27_DES_descr_nome", stili.Campo("descr_nome"));
        Assert.Equal("", stili.Campo("descr_marca"));
        Assert.Equal("", stili.Campo("descr_gr"));
        Assert.Equal("27_DES_descr_es", stili.Esempio());
        Assert.Equal("27_DES_descr_alkg", stili.AlKg());
        Assert.Equal("27_dicitura_TakeAway", stili.TakeAway());
        Assert.True(stili.SenzaStringaEtto);
    }

    [Fact]
    public void Gli_stili_dei_box_vecchi_non_cambiano()
    {
        var record = new Dictionary<string, object>();

        Assert.Equal("DES_descr_es_MC", Edro21.getStileEsempio(record, "SS", "BOX14"));
        Assert.Equal("A.DES_descr_es_SC", Edro21.getStileEsempio(record, "SC", "BOX1"));
        Assert.Equal("DES_descr_es", Edro21.getStileEsempio(record, "SS", "BOX1"));

        var mappa = new MappaStili
        {
            stileList = new List<Stili> { Riga("TP_MM", "prezzo_offerta", "PREZ_NoSconto"), Riga("TP_MM_SC", "prezzo_offerta", "PREZ_NoSconto_SC") }
        };
        var edro = new Edro21();
        Assert.Equal("PREZ_NoSconto", edro.GetStileForField(mappa, "TP_MM", "prezzo_offerta", "BOX1", "SS"));
        Assert.Equal("A.PREZ_NoSconto_SC", edro.GetStileForField(mappa, "TP_MM", "prezzo_offerta", "BOX6", "SC"));
        Assert.Equal("null", edro.GetStileForField(mappa, "NM_MM", "M_MM", "BOX7", "SS"));
    }

    // --- l'esportazione del volantino ---

    private static string Sorgente() => File.ReadAllText(DllAgenziaLibTests.TrovaFile("AgenziaLib/Edro21.cs")).Replace("\r", "");

    /// Il codice di Edro21.cs fuori dalla regione del format nuovo, senza i commenti.
    private static string CodiceVecchio()
    {
        const string fineRegione = "#endregion Format nuovo (BOX101)";
        var sorgente = Sorgente();
        var inizio = sorgente.IndexOf("#region Format nuovo (BOX101)", StringComparison.Ordinal);
        var fine = sorgente.IndexOf(fineRegione, StringComparison.Ordinal);
        Assert.True(inizio > 0 && fine > inizio, "manca la regione del format nuovo");
        var fuori = sorgente.Substring(0, inizio) + sorgente.Substring(fine + fineRegione.Length);
        return string.Join("\n", fuori.Split('\n').Select(r => r.TrimStart().StartsWith("//") ? "" : r));
    }

    [Fact]
    public void Il_format_nuovo_ha_una_strada_sua_prima_della_dichiarazione_dei_box()
    {
        var sorgente = Sorgente();
        var inizio = sorgente.IndexOf("public TracciatoResultKit esportaVolantino(", StringComparison.Ordinal);
        var corpo = sorgente.Substring(inizio, sorgente.IndexOf("public TracciatoResultKit esportaPoP(", StringComparison.Ordinal) - inizio);

        var biforcazione = corpo.IndexOf("if (EFormatNuovo(codiceBox))", StringComparison.Ordinal);
        var strada = corpo.IndexOf("CompilaRecordFormatNuovo(interprete, mappaFormatNuovo,", StringComparison.Ordinal);
        var dichiarazione = corpo.IndexOf("#region dichiarazione box", StringComparison.Ordinal);
        var parse = corpo.IndexOf("#endregion parseMeccanica\n                        }", StringComparison.Ordinal);
        var descrizione = corpo.IndexOf("#region descrizione", StringComparison.Ordinal);
        var alPezzo = corpo.IndexOf("if (Descrizione4.Trim().ToLower() == \"al pezzo\")", StringComparison.Ordinal);
        var finalize = corpo.IndexOf("interprete.finalizeFields();", StringComparison.Ordinal);

        Assert.True(biforcazione > 0 && biforcazione < strada && strada < dichiarazione, "il BOX101 deve lasciare il ciclo prima della dichiarazione dei box");
        Assert.True(dichiarazione < parse && parse < descrizione, "il ramo dei box vecchi deve chiudersi dopo parseMeccanica");
        Assert.True(descrizione < alPezzo && alPezzo < finalize);
        Assert.Contains("var mappaFormatNuovo = LeggiMappaFormatNuovo(pathMappaStili);", corpo);
    }

    [Fact]
    public void La_descrizione_chiede_gli_stili_a_chi_la_compone()
    {
        var sorgente = Sorgente();
        var inizio = sorgente.IndexOf("#region descrizione", StringComparison.Ordinal);
        var descrizione = sorgente.Substring(inizio, sorgente.IndexOf("#endregion descrizione", inizio, StringComparison.Ordinal) - inizio);
        var codice = string.Join("\n", descrizione.Split('\n').Select(r => r.Contains("//") ? r.Substring(0, r.IndexOf("//", StringComparison.Ordinal)) : r));

        Assert.DoesNotContain("GetStileForField(", codice);
        Assert.DoesNotContain("getStileEsempio(", codice);
        Assert.DoesNotContain("getStileKg(", codice);
        Assert.DoesNotContain("getStileTakeAway(", codice);
        Assert.Contains("stiliDescrizione.Esempio()", codice);
        Assert.Contains("stiliDescrizione.AlKg()", codice);
        Assert.Contains("stiliDescrizione.TakeAway()", codice);
        Assert.Contains("if (stiliDescrizione.SenzaStringaEtto)", codice);
        Assert.Equal(7, System.Text.RegularExpressions.Regex.Matches(codice, @"stiliDescrizione\.Campo\(").Count);
    }

    [Fact]
    public void Il_codice_dei_box_vecchi_non_nomina_il_BOX101()
    {
        var vecchio = CodiceVecchio();

        Assert.DoesNotContain("BOX101", vecchio);
        Assert.DoesNotContain("NuovoFormatEdro21", vecchio);
        // Fuori dalla regione il format nuovo compare solo nella biforcazione del ciclo dei record.
        Assert.Equal(1, System.Text.RegularExpressions.Regex.Matches(vecchio, @"EFormatNuovo\(").Count);
        Assert.False(File.Exists(Path.Combine(Path.GetDirectoryName(DllAgenziaLibTests.TrovaFile("AgenziaLib/Edro21.cs"))!, "NuovoFormatEdro21.cs")));
    }

    // --- TASK-fd0583fd: i box speciali del format nuovo (BOX104, BOX107, BOX114, BOX115, BOX130) ---

    private static (Dictionary<string, CompiledField> campi, List<string> cancellati) CompilaNelBox(string codiceBox, string meccanica, Edro21.ValoriFormatNuovo valori)
    {
        var interprete = new CompiledFieldInterpreter();
        Edro21.CompilaRecordFormatNuovo(interprete, MappaNuova(), meccanica, valori, meccanica, codiceBox);
        interprete.finalizeFields();
        var risultato = interprete.getFields();
        return (risultato.compiledFields.ToDictionary(f => f.labelName), risultato.deletedFields.ToList());
    }

    /// I prezzi pieni piu' le due righe dei punti.
    private static Edro21.ValoriFormatNuovo ValoriConPunti(bool dueRighe)
    {
        var v = ValoriPieni();
        v.PezzConf_NM = "2 pezzi";
        v.M_MM_str = "1 pezzo € 1,00";
        v.range1 = "1 conf.";
        v.punti1 = "10";
        v.tipo_punti1 = "punti";
        if (dueRighe)
        {
            v.range2 = "2 conf.";
            v.punti2 = "25";
            v.tipo_punti2 = "punti";
        }
        return v;
    }

    [Theory]
    [InlineData("BOX101", true)]
    [InlineData("BOX104", true)]
    [InlineData("BOX107", true)]
    [InlineData(" box114 ", true)]
    [InlineData("BOX115", true)]
    [InlineData("BOX130", true)]
    [InlineData("BOX4", false)]
    [InlineData("BOX7", false)]
    [InlineData("BOX14", false)]
    [InlineData("BOX30", false)]
    [InlineData("BOX1", false)]
    [InlineData("BOX1010", false)]
    [InlineData(null, false)]
    public void I_box_del_format_nuovo(string? codiceBox, bool formatNuovo)
    {
        Assert.Equal(formatNuovo, Edro21.EFormatNuovo(codiceBox!));
    }

    [Theory]
    [InlineData("PUNTI_TP_KgL_minicoll_SC", "BOX114", "PUNTI_TP_KgL_minicoll")]
    [InlineData("PUNTI_MULTI_bonus_evento", "BOX130", "PUNTI_MULTI_bonus")]
    [InlineData("PUNTI_KgL_bonus_ofalkg", "BOX130", "PUNTI_KgL_bonus")]
    [InlineData("VEDERE_NOTE_minicoll", "BOX114", "VEDERE_NOTE")]
    [InlineData("PUNTI_TP_KgL_minicoll", "BOX101", "PUNTI_TP_KgL")]
    [InlineData("PUNTI_TP_KgL_minicoll", "BOX130", "PUNTI_TP_KgL")]
    [InlineData("sottocosto_KgL_sdb", "BOX104", "sottocosto_KgL")]
    public void Il_BOX114_e_il_BOX130_cercano_la_meccanica_con_la_loro_declinazione(string combinazione, string codiceBox, string chiave)
    {
        Assert.Equal(chiave, Edro21.ChiaveFormatNuovo(MappaNuova(), combinazione, codiceBox));
    }

    [Fact]
    public void Senza_il_box_la_chiave_e_quella_di_prima()
    {
        Assert.Equal("PUNTI_TP_KgL", Edro21.ChiaveMeccanicaFormatNuovo("PUNTI_TP_KgL_minicoll_SC"));
        Assert.Equal("PUNTI_TP_KgL_minicoll", Edro21.ChiaveMeccanicaFormatNuovo("PUNTI_TP_KgL_minicoll_SC", "_minicoll"));
        Assert.Equal(Edro21.ChiaveMeccanicaFormatNuovo("TP_MM_evento"), Edro21.ChiaveFormatNuovo(MappaNuova(), "TP_MM_evento", null));
    }

    [Fact]
    public void BOX114_mini_collection_con_due_righe_di_punti_e_senza_prezzi()
    {
        var (campi, cancellati) = CompilaNelBox("BOX114", "PUNTI_MULTI_minicoll", ValoriConPunti(dueRighe: true));

        Assert.Equal(("27_Campo_range1_MC", "1 conf."), (campi["range1"].paragraphName, campi["range1"].content));
        Assert.Equal(("27_Campo_punti1_MC", "10"), (campi["punti1"].paragraphName, campi["punti1"].content));
        Assert.Equal("27_Campo_TipoPunti1_MC", campi["tipo_punti1"].paragraphName);
        Assert.Equal(("27_Campo_range2_MC", "2 conf."), (campi["range2"].paragraphName, campi["range2"].content));
        Assert.Equal(("27_Campo_punti2_MC", "25"), (campi["punti2"].paragraphName, campi["punti2"].content));
        Assert.Equal("27_Campo_TipoPunti2_MC", campi["tipo_punti2"].paragraphName);
        Assert.Equal(VeicolatureEdro21.Punti1, campi["punti1"].veicolatoDa);
        Assert.DoesNotContain("Range_Punti_1", cancellati);
        Assert.DoesNotContain("Range_Punti_2", cancellati);

        // PUNTI_MULTI: nessun prezzo.
        Assert.Empty(campi.Keys.Intersect(EtichettePrezzo));
        foreach (var tolto in new[] { "prezzo_offerta", "prezzo_offerta_gruppo", "campo_offerta", "campo_offerta_KgL_sconto", "sconto", "PezzConf_NM", "M_MM" })
        {
            Assert.Contains(tolto, cancellati);
        }
        // TASK-12cf863c: nella mini collection a soli punti del BOX114 i titolari si tolgono.
        Assert.Contains("LBL_Titolari", cancellati);
    }

    // TASK-12cf863c: nel BOX114 le meccaniche a soli punti (anche con il prezzo al kg) perdono LBL_Titolari, anche
    // con le declinazioni del format vecchio in coda; quelle con il prezzo lo tengono, e cosi' il BOX14 vecchio.
    [Theory]
    [InlineData("PUNTI_minicoll", "BOX114", true)]
    [InlineData("PUNTI_KgL_minicoll", "BOX114", true)]
    [InlineData("PUNTI_MULTI_minicoll", "BOX114", true)]
    [InlineData("PUNTI_MULTI_KgL_minicoll_SC", "BOX114", true)]
    [InlineData("PUNTI_TP_KgL_minicoll", "BOX114", false)]
    [InlineData("PUNTI_PERCENTO_minicoll", "BOX114", false)]
    [InlineData("PUNTI_MULTI_TP_minicoll", "BOX114", false)]
    [InlineData("PUNTI_minicoll", "BOX14", false)]
    [InlineData("PUNTI_bonus", "BOX130", false)]
    public void Mini_collection_a_soli_punti_nel_BOX114(string meccanica, string codiceBox, bool soliPunti)
    {
        Assert.Equal(soliPunti, Edro21.MiniCollectionASoliPunti(meccanica, codiceBox));
    }

    [Fact]
    public void BOX114_titolari_tolti_solo_nelle_meccaniche_a_soli_punti()
    {
        var (_, puntiKgL) = CompilaNelBox("BOX114", "PUNTI_KgL_minicoll", ValoriConPunti(dueRighe: false));
        Assert.Contains("LBL_Titolari", puntiKgL);

        var (_, conPrezzo) = CompilaNelBox("BOX114", "PUNTI_TP_KgL_minicoll", ValoriConPunti(dueRighe: false));
        Assert.DoesNotContain("LBL_Titolari", conPrezzo);
    }

    [Fact]
    public void BOX114_con_un_solo_punteggio_toglie_la_seconda_fascia()
    {
        var (campi, cancellati) = CompilaNelBox("BOX114", "PUNTI_minicoll", ValoriConPunti(dueRighe: true));

        Assert.True(campi.ContainsKey("punti1"));
        // PUNTI_minicoll ha xxx sulla seconda riga: si toglie con la sua fascia, anche se il dato c'e'.
        Assert.False(campi.ContainsKey("punti2"));
        Assert.Contains("Range_Punti_2", cancellati);

        var (_, senzaDato) = CompilaNelBox("BOX114", "PUNTI_MULTI_minicoll", ValoriConPunti(dueRighe: false));
        Assert.Contains("Range_Punti_2", senzaDato);
    }

    [Fact]
    public void BOX114_PUNTI_TP_ha_prezzo_e_punti()
    {
        var (campi, _) = CompilaNelBox("BOX114", "PUNTI_TP_KgL_minicoll", ValoriConPunti(dueRighe: false));

        Assert.Equal("27_PREZ_PrezzoOfferta", campi["prezzo_offerta"].paragraphName);
        Assert.Equal("27_PREZ_Campo_alKgL_da-a", campi["campo_offerta_KgL_sconto"].paragraphName);
        Assert.Equal("27_Campo_punti1_MC", campi["punti1"].paragraphName);
    }

    [Fact]
    public void BOX130_punti_bonus_senza_tipo_punti_e_senza_titolari()
    {
        var (campi, cancellati) = CompilaNelBox("BOX130", "PUNTI_TP_KgL_bonus", ValoriConPunti(dueRighe: true));

        Assert.Equal(("27_Campo_range1_bonus", "1 conf."), (campi["range1"].paragraphName, campi["range1"].content));
        Assert.Equal(("27_Campo_punti1_bonus", "10"), (campi["punti1"].paragraphName, campi["punti1"].content));
        Assert.Equal("27_PREZ_PrezzoOfferta", campi["prezzo_offerta"].paragraphName);
        // La scritta PUNTI EXTRA e' grafica: tipo_punti1 e tipo_punti2 non si forniscono.
        Assert.False(campi.ContainsKey("tipo_punti1"));
        Assert.False(campi.ContainsKey("tipo_punti2"));
        // PUNTI_TP_KgL_bonus ha un solo punteggio: la seconda fascia, colorata, si toglie.
        Assert.Contains("Range_Punti_2", cancellati);
        Assert.Contains("LBL_Titolari", cancellati);
        Assert.Contains("PezzConf_NM", cancellati);
    }

    [Fact]
    public void BOX130_MULTI_tiene_le_due_fasce()
    {
        var (campi, cancellati) = CompilaNelBox("BOX130", "PUNTI_MULTI_bonus", ValoriConPunti(dueRighe: true));

        Assert.Equal("27_Campo_range2_bonus", campi["range2"].paragraphName);
        Assert.Equal("27_Campo_punti2_bonus", campi["punti2"].paragraphName);
        Assert.DoesNotContain("Range_Punti_2", cancellati);
    }

    [Fact]
    public void BOX107_BIS_senza_sconto_effettivo_e_barrato()
    {
        var (campi, cancellati) = CompilaNelBox("BOX107", "NM_MM_KgL", ValoriConPunti(dueRighe: false));

        Assert.Equal("27_PREZ_PrezzoOfferta", campi["prezzo_offerta"].paragraphName);
        Assert.Equal("27_PREZ_PezzConf_NM", campi["PezzConf_NM"].paragraphName);
        Assert.Equal("27_PREZ_Campo_M_MM", campi["M_MM"].paragraphName);
        foreach (var assente in new[] { "sconto_effettivo_grande", "campo_offerta", "sconto", "prezzo_offerta_EURprima" })
        {
            Assert.False(campi.ContainsKey(assente), assente);
        }
        // Nessuna riga dei punti fuori dal BOX114 e dal BOX130.
        Assert.False(campi.ContainsKey("range1"));
        Assert.DoesNotContain("Range_Punti_1", cancellati);
    }

    [Theory]
    [InlineData("2xTP_FID_KgL", false)]
    [InlineData("2xTP_MM", true)]
    public void BOX115_2xTP_senza_riga_al_kg_e_titolari_solo_fidelity(string meccanica, bool senzaTitolari)
    {
        var (campi, cancellati) = CompilaNelBox("BOX115", meccanica, ValoriConPunti(dueRighe: false));

        // Il prezzo grande e' il prezzo offerta del tracciato, quello dei due pezzi.
        Assert.Equal("1,99", campi["prezzo_offerta"].content);
        Assert.Equal("27_PREZ_PrezzoOfferta", campi["prezzo_offerta"].paragraphName);
        Assert.False(campi.ContainsKey("campo_offerta_KgL_sconto"));
        Assert.Contains("campo_offerta_KgL_sconto", cancellati);
        // TASK-fd0583fd, lotto 2: la 2xTP FD e' 2xTP_FID e tiene i titolari della carta, come le altre
        // meccaniche fidelity; la 2xTP MM li toglie.
        Assert.Equal(senzaTitolari, cancellati.Contains("LBL_Titolari"));
        // Il bollino dei pezzi c'e', con il suo stile.
        Assert.Equal("2 pezzi", campi["PezzConf_NM"].content);
        Assert.Equal("27_PREZ_PezzConf_NM", campi["PezzConf_NM"].paragraphName);
        Assert.DoesNotContain("gruppo_pezzi_conf", cancellati);
    }

    [Theory]
    [InlineData("2xTP_MM", 2, 3, "", "2 pezzi")]
    [InlineData("2xTP_MM_KgL", 2, 0, "500 g", "2 pezzi")]
    [InlineData("2xTP_MM", 2, 0, "conf. 6 x 125 g", "2 conf.")]
    [InlineData("2xTP_FID", 0, 2, "", "2 pezzi")]
    [InlineData("2xTP_FID_KgL", 4, 2, "CONF. da 2", "2 conf.")]
    [InlineData("2xTP_MM", 1, 0, "", "1 pezzo")]
    public void Il_bollino_delle_2xTP_segue_la_regola_del_BIS(string meccanica, int nMM, int nFID, string grammatura, string atteso)
    {
        // TASK-fd0583fd, lotto 2: N_MM, o N_FID con le fidelity, e "conf." se la grammatura lo dice.
        Assert.True(Edro21.EMeccanica2xTP(meccanica));
        Assert.Equal(atteso, Edro21.PezziDelle2xTP(meccanica, nMM, nFID, grammatura));
    }

    [Theory]
    [InlineData("NM_MM")]
    [InlineData("TP_MM")]
    [InlineData("TP_FID_KgL")]
    [InlineData("")]
    [InlineData(null)]
    public void Fuori_dalle_2xTP_il_bollino_non_cambia(string? meccanica)
    {
        Assert.False(Edro21.EMeccanica2xTP(meccanica));
        Assert.Equal("", Edro21.PezziDelle2xTP(meccanica, 2, 2, ""));
    }

    [Fact]
    public void La_veicolatura_del_bollino_delle_2xTP_e_quella_del_BIS()
    {
        Assert.Equal(new[] { Edro21Context.Meta.keyCombinazioneAssegnata, Edro21Context.Meta.N_MM, Edro21Context.Meta.DescrizioniDescrizione4 },
            VeicolatureEdro21.PezziMeccanicaBis("2xTP_MM"));
        Assert.Equal(new[] { Edro21Context.Meta.keyCombinazioneAssegnata, Edro21Context.Meta.N_FID, Edro21Context.Meta.DescrizioniDescrizione4 },
            VeicolatureEdro21.PezziMeccanicaBis("2xTP_FID_KgL"));
        Assert.Equal(new[] { Edro21Context.Meta.keyCombinazioneAssegnata }, VeicolatureEdro21.PezziMeccanicaBis("TP_MM"));
    }

    [Theory]
    [InlineData("BOX114", "PUNTI_minicoll")]
    [InlineData("BOX114", "PUNTI_MULTI_KgL_minicoll")]
    [InlineData("BOX130", "PUNTI_bonus")]
    [InlineData("BOX130", "PUNTI_MULTI_bonus")]
    public void Senza_prezzo_rect_prezzi_si_toglie(string box, string meccanica)
    {
        // TASK-fd0583fd, lotto 3: le PUNTI a soli punti non compilano nessun campo del prezzo: rect_prezzi
        // si toglie, e la descrizione scende in basso a destra al suo posto. La mappa nuova non ha la PUNTI
        // semplice: le PUNTI esistono solo come minicoll e bonus.
        var (campi, cancellati) = CompilaNelBox(box, meccanica, ValoriConPunti(dueRighe: true));

        Assert.Contains("rect_prezzi", cancellati);
        Assert.DoesNotContain(campi.Keys, k => Edro21.EtichetteInRectPrezzi.Contains(k));
    }

    [Theory]
    [InlineData("BOX114", "PUNTI_TP_minicoll")]
    [InlineData("BOX114", "PUNTI_MULTI_PERCENTO_KgL_minicoll")]
    [InlineData("BOX130", "PUNTI_PERCENTO_bonus")]
    [InlineData("BOX130", "PUNTI_MULTI_TP_bonus")]
    [InlineData("BOX101", "TP_MM")]
    [InlineData("BOX115", "2xTP_MM")]
    public void Con_un_campo_del_prezzo_rect_prezzi_resta(string box, string meccanica)
    {
        var (campi, cancellati) = CompilaNelBox(box, meccanica, ValoriConPunti(dueRighe: true));

        Assert.DoesNotContain("rect_prezzi", cancellati);
        Assert.Contains(campi.Keys, k => Edro21.EtichetteInRectPrezzi.Contains(k));
    }

    [Fact]
    public void BOX104_sottocosto_senza_titolari_e_senza_sconto()
    {
        var (campi, cancellati) = CompilaNelBox("BOX104", "sottocosto_KgL", ValoriConPunti(dueRighe: false));

        Assert.Equal("27_PREZ_PrezzoOfferta", campi["prezzo_offerta"].paragraphName);
        Assert.Equal("27_PREZ_PrezzoBase_barrato", campi["campo_offerta"].paragraphName);
        Assert.Equal("27_Sconto_effettivo_grande", campi["sconto_effettivo_grande"].paragraphName);
        foreach (var tolto in new[] { "LBL_Titolari", "sconto", "gruppo_sconto", "prezzo_offerta_EURprima", "gruppo_prezzo_secondario", "PezzConf_NM", "M_MM" })
        {
            Assert.Contains(tolto, cancellati);
        }
        // SOTTOCOSTO e i pezzi disponibili restano quelli del modello: non si compilano e non si tolgono.
        Assert.False(campi.ContainsKey("quantitativi") || campi.ContainsKey("sottocosto"));
        Assert.DoesNotContain("quantitativi", cancellati);
        Assert.DoesNotContain("sottocosto", cancellati);
    }

    [Fact]
    public void Il_BOX101_compone_come_prima()
    {
        // Lo stesso record, senza box e con il BOX101: stessi campi compilati e cancellati, nessun punto.
        var senza = Compila("PUNTI_TP_KgL_minicoll", ValoriConPunti(dueRighe: true));
        var box101 = CompilaNelBox("BOX101", "PUNTI_TP_KgL_minicoll", ValoriConPunti(dueRighe: true));

        Assert.Equal(senza.campi.Keys.OrderBy(k => k), box101.campi.Keys.OrderBy(k => k));
        Assert.Equal(senza.cancellati.OrderBy(k => k), box101.cancellati.OrderBy(k => k));
        Assert.False(box101.campi.ContainsKey("punti1"));
    }

    [Fact]
    public void La_descrizione_del_BOX114_cerca_con_minicoll()
    {
        var stili = Edro21.StiliDescrizioneFormatNuovo(MappaNuova(), "PUNTI_minicoll", "BOX114");

        Assert.Equal("27_DES_descr_nome", stili.Campo("descr_nome"));
    }
}
