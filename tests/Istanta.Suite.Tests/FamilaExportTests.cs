using AgenziaLib;
using IstantaLib;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-483301c2: importazione ed esportazione di Famila dalla "Guida volantino Etruria Retail". I testi
/// del box (prezzi, sconto, prezzo al kg, descrizione, pezzi propri della meccanica) per il box che il
/// record ha gia', i loghi nell'ordine della pila, il fuori volantino, il codice con la variante e il
/// raggruppamento. Aree e canali sono simulati con dati inventati in una cartella temporanea.
/// </summary>
public class FamilaExportTests : IDisposable
{
    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "famila-export-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_cartella))
        {
            Directory.Delete(_cartella, true);
        }
    }

    private static Dictionary<string, object> Riga(string tipoOfferta = "PN", string azione = "PN", string note = "",
        Dictionary<string, object>? extra = null) =>
        FamilaMeccanicheTests.Riga(tipoOfferta: tipoOfferta, azione: azione, note: note, extra: extra);

    private static (Dictionary<string, CompiledField> campi, List<string> tolti) Compila(Dictionary<string, object> rec, string box)
    {
        var interprete = new CompiledFieldInterpreter();
        Famila.CompilaCampi(interprete, rec, box);
        var fields = interprete.getFields();
        return (fields.compiledFields.ToDictionary(c => c.labelName), fields.deletedFields);
    }

    /* ---- prezzi e sconto ---- */

    [Fact]
    public void Senza_sconto_esce_OFFERTA_e_niente_bollino_ne_prezzo_precedente()
    {
        var (campi, tolti) = Compila(Riga(), "BOX_STD");

        Assert.Equal("€ 1,99", campi["prezzo_promo"].content);
        Assert.Equal("PREZZO_PROMO", campi["prezzo_promo"].paragraphName);
        Assert.Equal("<PREZZO_PROMO_KGL>al kg € 3,98</PREZZO_PROMO_KGL>", campi["prezzo_promo_kgl"].content);
        Assert.DoesNotContain("offerta", tolti);
        Assert.Contains("box_sconto", tolti);
        Assert.Contains("prezzo_continuo", tolti);
        Assert.Contains("riservato", tolti);
        Assert.Contains("carta", tolti);
    }

    [Fact]
    public void Con_lo_sconto_escono_bollino_e_invece_di_e_non_OFFERTA()
    {
        var (campi, tolti) = Compila(Riga(azione: "30%"), "BOX_STD");

        Assert.Equal("30%", campi["txt_sconto"].content);
        Assert.Equal("SCONTO", campi["txt_sconto"].paragraphName);
        Assert.Equal("<PREZZO_CONTINUO>invece di € 2,49</PREZZO_CONTINUO>", campi["prezzo_continuo"].content);
        Assert.Contains("offerta", tolti);
        Assert.DoesNotContain("box_sconto", tolti);
    }

    [Theory]
    [InlineData("1,99")]
    [InlineData("")]
    [InlineData("0")]
    public void Senza_un_prezzo_precedente_diverso_dal_promo_bollino_e_invece_di_non_escono(string continuo)
    {
        var (campi, tolti) = Compila(Riga(azione: "30%", extra: new() { ["prezzo_continuo"] = continuo }), "BOX_STD");

        Assert.False(campi.ContainsKey("txt_sconto"));
        Assert.False(campi.ContainsKey("prezzo_continuo"));
        Assert.Contains("box_sconto", tolti);
        Assert.DoesNotContain("offerta", tolti);
    }

    [Theory]
    [InlineData("TP")]
    [InlineData("PN")]
    public void TP_vale_come_senza_sconto(string azione)
    {
        var (campi, _) = Compila(Riga(azione: azione), "BOX_STD");
        Assert.False(campi.ContainsKey("txt_sconto"));
    }

    [Fact]
    public void FID_ha_RISERVATO_e_carta_e_gli_stili_FID_il_prezzo_al_kg_resta_base()
    {
        var (campi, tolti) = Compila(Riga(tipoOfferta: "FN", azione: "20%"), "BOX_FID");

        Assert.Equal("PREZZO_PROMO_FID", campi["prezzo_promo"].paragraphName);
        Assert.Equal("<PREZZO_CONTINUO_FID>invece di € 2,49</PREZZO_CONTINUO_FID>", campi["prezzo_continuo"].content);
        Assert.StartsWith("<PREZZO_PROMO_KGL>", campi["prezzo_promo_kgl"].content);
        Assert.DoesNotContain("riservato", tolti);
        Assert.DoesNotContain("carta", tolti);
        Assert.Contains("offerta", tolti);
    }

    [Fact]
    public void PUNTI_ha_RISERVATO_e_carta_senza_bollino_e_i_punti_da_scalare()
    {
        var (campi, tolti) = Compila(Riga(azione: "30%", note: "scalando 100 punti €6.99"), "BOX_PUNTI");

        Assert.False(campi.ContainsKey("txt_sconto"));
        Assert.DoesNotContain("riservato", tolti);
        Assert.Equal("€ 6,99", campi["prezzo_punti"].content);
        Assert.Equal("100", campi["txt_punti"].content);
        Assert.Equal("PREZZO_PROMO_FID", campi["prezzo_promo"].paragraphName);
    }

    [Fact]
    public void SOTTOCOSTO_ha_lo_sconto_col_meno_altrimenti_la_scritta_SOTTO_COSTO()
    {
        var (conSconto, toltiConSconto) = Compila(Riga(azione: "30%"), "BOX_SOTTOCOSTO");
        Assert.Equal("-30%", conSconto["txt_sconto"].content);
        Assert.Equal("SCONTO_SC", conSconto["txt_sconto"].paragraphName);
        Assert.Contains("scritta_sottocosto", toltiConSconto);

        var (senza, toltiSenza) = Compila(Riga(extra: new() { ["pezzi_disponibili"] = "500" }), "BOX_SOTTOCOSTO");
        Assert.Equal("SOTTO COSTO", senza["scritta_sottocosto"].content);
        Assert.Equal("n°pezzi* 500", senza["pezzi_disponibili"].content);
        Assert.Contains("txt_sconto", toltiSenza);
    }

    [Fact]
    public void WEEKEND_ha_la_data_e_il_prezzo_barrato_senza_invece_di()
    {
        var (campi, _) = Compila(Riga(azione: "20%"), "BOX_WEEKEND");
        Assert.Equal("-20%", campi["txt_sconto"].content);
        Assert.Equal("SCONTO_WEEKEND", campi["txt_sconto"].paragraphName);
        Assert.Equal("<PREZZO_CONTINUO_WEEKEND>€ 2,49</PREZZO_CONTINUO_WEEKEND>", campi["prezzo_continuo"].content);
        Assert.Equal("DAL 3 DICEMBRE", campi["data"].content);
        Assert.Equal("PROMO WEEKEND", campi["testata_scritta"].content);

        var (_, tolti) = Compila(Riga(), "BOX_WEEKEND");
        Assert.Contains("gruppo_prezzo_continuo", tolti);
    }

    [Fact]
    public void ETRURIA_scrive_il_prezzo_con_l_euro_dopo_e_anziche()
    {
        var (campi, _) = Compila(Riga(azione: "30%"), "BOX_ETRURIA_ESCLUSIVI");
        Assert.Equal("1,99€", campi["prezzo_promo"].content);
        Assert.Equal("PREZZO_PROMO_ETRURIA", campi["prezzo_promo"].paragraphName);
        Assert.Equal("<PREZZO_CONTINUO_ETRURIA>anzichè 2,49€</PREZZO_CONTINUO_ETRURIA>", campi["prezzo_continuo"].content);
        Assert.StartsWith("<DESCRIZIONE_TITOLO_ETRURIA>", campi["descrizione"].content);

        // Evidenza e Freschissimi non hanno il bollino.
        var (evid, tolti) = Compila(Riga(azione: "30%"), "BOX_ETRURIA_ESCLUSIVI_EVID");
        Assert.False(evid.ContainsKey("txt_sconto"));
        Assert.Contains("box_sconto", tolti);
    }

    [Fact]
    public void FRESCHISSIMI_senza_consigliato_toglie_la_testata()
    {
        var (_, tolti) = Compila(Riga(), "BOX_ETRURIA_FRESCHISSIMI");
        Assert.Contains("testata", tolti);
        Assert.Contains("testata_scritta", tolti);
        Assert.Contains("testata_negozio", tolti);

        var (campi, _) = Compila(Riga(extra: new() { ["consigliato_da"] = "Persona di prova", ["consigliato_negozio"] = "Negozio di prova" }), "BOX_ETRURIA_FRESCHISSIMI");
        Assert.Equal("Consigliato da Persona di prova", campi["testata_scritta"].content);
        Assert.Equal("Negozio di prova", campi["testata_negozio"].content);
    }

    [Fact]
    public void JOLLY_e_SPRINT_non_hanno_prezzo_ma_i_punti()
    {
        var (jolly, toltiJolly) = Compila(Riga(tipoOfferta: "FT", extra: new() { ["N_Punti"] = "50" }), "BOX_JOLLY");
        Assert.Equal("+50", jolly["txt_punti_jolly"].content);
        Assert.Contains("prezzo_promo", toltiJolly);
        Assert.Contains("prezzo_promo_kgl", toltiJolly);
        Assert.False(jolly.ContainsKey("prezzo_promo"));

        var (sprint, _) = Compila(Riga(extra: new() { ["N_Punti"] = "1" }), "BOX_SPRINT");
        Assert.Equal("1", sprint["txt_punti_sprint"].content);
        Assert.Equal("PUNTO", sprint["bollino"].content);
        var (sprint5, _) = Compila(Riga(extra: new() { ["N_Punti"] = "5" }), "BOX_SPRINT");
        Assert.Equal("PUNTI", sprint5["bollino"].content);
    }

    [Fact]
    public void LINEA_scrive_nome_e_sconto_alla_cassa()
    {
        var (campi, _) = Compila(Riga(note: "sc.25% alle casse linea vitalis.mettere come esempio"), "BOX_LINEA");
        Assert.Equal("<DESCRIZIONE_LINEA>Linea Vitalis</DESCRIZIONE_LINEA>\n<SCONTO_LINEA>Sconto 25% alla cassa</SCONTO_LINEA>", campi["testo_linea"].content);
        Assert.Equal("Un Esempio:", campi["esempio"].content);
    }

    /* ---- prezzo al kg / lt ---- */

    public static IEnumerable<object[]> CasiKgl() => new[]
    {
        new object[] { "PZ e KG", new Dictionary<string, object>(), "al kg € 3,98" },
        new object[] { "LT", new Dictionary<string, object> { ["Descrizioni.Um"] = "LT" }, "al lt € 3,98" },
        new object[] { "senza PKgLt: promo / peso", new Dictionary<string, object> { ["prezzo_promo_kgl"] = "" }, "al kg € 3,98" },
        new object[] { "GR: PKgLt / 1000", new Dictionary<string, object> { ["Descrizioni.Um"] = "GR", ["prezzo_promo_kgl"] = "3980" }, "al kg € 3,98" },
        new object[] { "Contenuto PZ", new Dictionary<string, object> { ["Descrizioni.Um"] = "PZ" }, "" },
        new object[] { "cura persona", new Dictionary<string, object> { ["codice_area"] = "46" }, "" },
        new object[] { "a peso fuori dal banco", new Dictionary<string, object> { ["unita_vendita"] = "KG" }, "al kg" },
        new object[] { "banco taglio", new Dictionary<string, object> { ["unita_vendita"] = "KG", ["descrizione_area"] = "S.L. BANCO TAGLIO", ["prezzo_promo_kgl"] = "19,90" }, "Prezzo all'etto\nal kg € 19,90" },
        new object[] { "mai zero", new Dictionary<string, object> { ["prezzo_promo_kgl"] = "0", ["Descrizioni.Peso"] = "" }, "" },
    };

    [Theory]
    [MemberData(nameof(CasiKgl))]
    public void Il_prezzo_al_kg_segue_unita_di_vendita_e_contenuto(string caso, Dictionary<string, object> extra, string atteso)
    {
        var rec = Riga(extra: extra);
        bool banco = FamilaRegole.BancoTaglio(rec["unita_vendita"].ToString(), rec["descrizione_area"].ToString());
        Assert.True(atteso == Famila.TestoKgl(rec, FamilaRegole.Numero(rec["prezzo_promo"]), banco), caso);

        var (_, tolti) = Compila(rec, "BOX_STD");
        Assert.Equal(atteso == "", tolti.Contains("prezzo_promo_kgl"));
    }

    [Fact]
    public void Al_banco_taglio_il_prezzo_grande_e_il_precedente_sono_all_etto()
    {
        var rec = Riga(azione: "20%", extra: new()
        {
            ["unita_vendita"] = "KG",
            ["descrizione_area"] = "S.L. BANCO TAGLIO",
            ["prezzo_promo"] = "19,90",
            ["prezzo_continuo"] = "24,90",
            ["prezzo_promo_kgl"] = "19,90"
        });
        var (campi, _) = Compila(rec, "BOX_STD");
        Assert.Equal("€ 1,99", campi["prezzo_promo"].content);
        Assert.Equal("<PREZZO_CONTINUO>invece di € 2,49</PREZZO_CONTINUO>", campi["prezzo_continuo"].content);
    }

    /* ---- descrizione ---- */

    [Fact]
    public void La_descrizione_ha_quattro_parti_e_il_formato_sull_ultima_riga()
    {
        var rec = Riga(extra: new()
        {
            ["Descrizioni.Descrizione1"] = "SPAGHETTI",
            ["Descrizioni.Descrizione2"] = "MARCA PROVA",
            ["Descrizioni.Descrizione3"] = "n.5",
            ["Descrizioni.Descrizione4"] = "gr 500"
        });
        var (campi, _) = Compila(rec, "BOX_STD");
        Assert.Equal("<DESCRIZIONE_TITOLO>SPAGHETTI</DESCRIZIONE_TITOLO><DESCRIZIONE_BRAND> MARCA PROVA</DESCRIZIONE_BRAND>"
                     + "<DESCRIZIONE_TIPO> n.5</DESCRIZIONE_TIPO><DESCRIZIONE_GRAMMATURA>\ngr 500</DESCRIZIONE_GRAMMATURA>",
            campi["descrizione"].content);

        var (conv, _) = Compila(rec, "BOX_CONVENIENZA");
        Assert.StartsWith("<DESCRIZIONE_TITOLO_CONVENIENZA>", conv["descrizione"].content);
        var (fid, _) = Compila(rec, "BOX_FID");
        Assert.StartsWith("<DESCRIZIONE_TITOLO>", fid["descrizione"].content);
    }

    /* ---- loghi ---- */

    [Theory]
    [InlineData("BISCOTTI BIO SELEX S/G", "", "40", "BOX_STD", "Logo_Selex,Logo_SenzaGlutine,Logo_Bio")]
    [InlineData("BISCOTTI BIO SELEX S/G", "", "40", "BOX_SELEX", "Logo_SenzaGlutine,Logo_Bio")]
    [InlineData("BIOSCOTTO 250G", "", "40", "BOX_STD", "")]
    [InlineData("PISELLI 450G", "", "50", "BOX_STD", "Logo_Surgelati")]
    [InlineData("PARM.REGGIANO 30M DOP", "", "52", "BOX_STD", "Bollo_30mesi_parmigiano,Logo_Dop,Sfondo_parmigiano_Or")]
    [InlineData("PARMIGIANA DI MELANZANE", "", "40", "BOX_STD", "")]
    [InlineData("PECORINO SDE", "", "52", "BOX_STD", "Logo_Etruria")]
    [InlineData("PECORINO SDE", "", "52", "BOX_ETRURIA_FRESCHISSIMI", "")]
    [InlineData("BIRRA 0.0 33CL", "novità", "42", "BOX_STD", "Bollo_0Alcol_verde,Bollo_Novita")]
    public void I_loghi_seguono_la_descrizione_nell_ordine_della_pila(string descrizione, string nota, string area, string box, string attesi)
    {
        Assert.Equal(attesi, string.Join(",", FamilaRegole.Loghi(descrizione, FamilaRegole.Normalizza(nota), area, box)));
    }

    /* ---- fuori volantino ---- */

    [Theory]
    [InlineData("SS", "", true, false)]
    [InlineData("PN", "prodotto fuori volantino", true, false)]
    [InlineData("PN", "", true, true)]
    [InlineData("FN", "bomba salumi", true, true)]
    [InlineData("PN", "Fuori Volantino", false, false)]
    public void Fuori_volantino_con_SS_o_con_la_nota_del_canale(string tipoOfferta, string nota, bool notaCanale, bool atteso)
    {
        var rec = new Dictionary<string, object> { ["tipo_offerta"] = tipoOfferta };
        rec[notaCanale ? "note_canale" : "note"] = nota;
        Assert.Equal(atteso, Famila.RegolaPrecedenteInVolantino(rec));
    }

    /* ---- importazione ---- */

    private string Acpv()
    {
        Directory.CreateDirectory(_cartella);
        string percorso = Path.Combine(_cartella, "SourceACPV.json");
        File.WriteAllText(percorso, new JObject
        {
            ["aree"] = new JArray(new JObject { ["nome"] = "Area di prova", ["sigla"] = "FAMILA", ["guidID"] = "area-prova" }),
            ["canali"] = new JArray(
                new JObject { ["nome"] = "Canale prova uno", ["sigla"] = "FAMS", ["guidID"] = "canale-prova-1" },
                new JObject { ["nome"] = "Canale prova due", ["sigla"] = "FAMM", ["guidID"] = "canale-prova-2" }),
            ["combinazioni"] = new JArray()
        }.ToString());
        return percorso;
    }

    private static Dictionary<string, object> RigaLista(string canale, string codice, string variante, string prezzo,
        string tipoOfferta = "PN", string note = "") => new()
    {
        ["canale"] = canale,
        ["Referenza.Codice"] = codice,
        ["codice_variante"] = variante,
        ["Descrizioni.Descrizione1"] = "PRODOTTO DI PROVA",
        ["Descrizioni.Peso"] = "0,25",
        ["Descrizioni.Um"] = "KG",
        ["unita_vendita"] = "PZ",
        ["codice_area"] = "40",
        ["tipo_offerta"] = tipoOfferta,
        ["note"] = note,
        ["txt_sconto"] = "PN",
        ["prezzo_promo"] = prezzo,
        ["inizio_promo"] = "03/12/2026",
        ["fine_promo"] = "13/12/2026",
        ["descrizione_gruppo"] = "GRUPPO DI PROVA"
    };

    [Fact]
    public void L_importazione_compone_codice_e_variante_raggruppa_e_decide_il_fuori_volantino()
    {
        var lista = new List<Dictionary<string, object>>
        {
            RigaLista("Canale prova uno", "C1", "1", "1,99"),
            RigaLista("Canale prova uno", "C1", "2", "1,99"),
            RigaLista("Canale prova uno", "C1", "3", "2,49"),
            RigaLista("Canale prova uno", "C2", "1", "1,99", tipoOfferta: "SS"),
            RigaLista("Canale prova uno", "C3", "1", "1,99", note: "fuori volantino solo market"),
            RigaLista("Canale prova due", "C3", "1", "1,99", note: "fuori volantino solo market"),
            RigaLista("Canale sconosciuto", "C4", "1", "1,99"),
        };

        string json = new Famila().importaTracciato(lista, new Dictionary<string, string> { ["idLabel"] = "main" },
            new List<FicoContextField>(), new List<FicoContextField>(), Acpv(), "", "", "");
        var risultato = JObject.Parse(json);
        Assert.Equal("", risultato["errors"]!.ToString());

        var liste = (JArray)risultato["liste"]!;
        Assert.Equal(2, liste.Count);
        var uno = liste.Single(l => l["Canale"]!.ToString() == "FAMS");
        Assert.Equal("FAMSFAMILA", uno["NomeEsportazione"]!.ToString());
        var record = uno["Records"]!.ToDictionary(r => r["Referenza.Codice"]!.ToString());

        // Codice + variante; la stessa referenza a prezzi diversi fa gruppi diversi.
        Assert.Equal(new[] { "C1-1", "C1-2", "C1-3", "C2-1", "C3-1" }, record.Keys.OrderBy(k => k).ToArray());
        Assert.Equal("C1-1,C1-2", record["C1-1"]["Scatto.CodiceGruppo"]!.ToString());
        Assert.Equal("C1-1,C1-2", record["C1-2"]["Scatto.CodiceGruppo"]!.ToString());
        Assert.Equal("C1-3", record["C1-3"]["Scatto.CodiceGruppo"]!.ToString());

        // Fuori volantino: SS, e la nota "fuori volantino" solo nel canale che nomina.
        Assert.False((bool)record["C2-1"]["Referenza.InVolantino"]!);
        Assert.True((bool)record["C3-1"]["Referenza.InVolantino"]!);
        Assert.True((bool)record["C1-1"]["Referenza.InVolantino"]!);
        var due = liste.Single(l => l["Canale"]!.ToString() == "FAMM")["Records"]!.Single();
        Assert.False((bool)due["Referenza.InVolantino"]!);

        // I campi d'appoggio: la colonna Ds. Gruppo spostata, il formato proposto.
        Assert.Equal("GRUPPO DI PROVA", record["C1-1"]["ds_gruppo"]!.ToString());
        Assert.Null(record["C1-1"]["descrizione_gruppo"]);
        Assert.Equal("gr 250", record["C1-1"]["Descrizioni.Descrizione4"]!.ToString());
        Assert.Equal("C1", record["C1-1"]["codice_offerta"]!.ToString());
        Assert.Equal("FAMS", record["C1-1"]["canale_sigla"]!.ToString());
        Assert.Equal("", record["C1-1"]["note_canale"]!.ToString());
    }

    /* ---- esportazione ---- */

    private static string Source(string nome) => DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/Famila/" + nome);

    [Fact]
    public void L_esportazione_usa_il_box_del_record_mette_i_loghi_e_lascia_fuori_i_fuori_volantino()
    {
        var selex = Riga(extra: new() { ["Descrizioni.Descrizione1"] = "PASSATA BIO SELEX", ["codiceBox"] = "BOX_SELEX", ["Scatto.CodiceGruppo"] = "A" });
        selex["descrizione_lista"] = "PASSATA BIO SELEX";
        var fuori = Riga(tipoOfferta: "SS", extra: new() { ["codiceBox"] = "BOX_STD", ["Scatto.CodiceGruppo"] = "B" });
        var articoli = new List<ArticoloInKit>
        {
            new() { IdRec = 1, recordInTracciato = selex },
            new() { IdRec = 2, recordInTracciato = fuori }
        };

        var risultato = new Famila().esportaVolantino(new List<FicoContextField>(), new List<FicoContextField>(), articoli,
            new FicoRuntimeKit { tipiDiExportInKit = new List<TipoDiExportInKit>() },
            Source("SourceNamingConvention.json"), Acpv(), Source("SourceTipiDiExport.json"), "", "",
            Source("SourceLoghiBolli.json"), "", default);

        Assert.True(string.IsNullOrEmpty(risultato.errors), risultato.errors);
        Assert.Equal(1, Assert.Single(risultato.liste).Records.Single().IdRec);
        Assert.Equal(2, Assert.Single(risultato.esclusiFuoriVolantino).IdRec);

        // Il box resta quello del record; il logo Selex no (e' nel modello del box Selex), il Bio si'.
        Assert.Equal("BOX_SELEX", selex["codiceBox"]);
        var loghi = ((List<LogoBollo>)selex[AgenziaLib.Tipi.GLOBAL_VARIABLES.keyFotoExtraAuto]).Select(l => l.sigla).ToList();
        Assert.Contains("Logo_Bio", loghi);
        Assert.DoesNotContain("Logo_Selex", loghi);
        var campi = (List<CompiledField>)selex["compiledFields"];
        Assert.Equal("€ 1,99", campi.Single(c => c.labelName == "prezzo_promo").content);
    }
}
