using AgenziaLib;
using IstantaLib;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// IST-596: nel volantino di Edro21 un logo del prodotto esce nel box di un gruppo solo se e' comune a
/// tutte le ref del gruppo in volantino, qualunque sia la loro selezione. "SALAME MILANO, MORTADELLA
/// BOLOGNA IGP" dava l'IGP al box perche' i loghi si calcolano sulla descrizione del gruppo. I loghi del
/// box (sfondi, bolli di lavoro, Visto in TV), quelli del formato e il catalogo locale restano come prima.
/// Le esportazioni girano davvero (Edro21.esportaVolantino con la configurazione del cliente), su
/// descrizioni e codici di prova.
/// </summary>
public class LoghiComuniAlGruppoEdro21Tests
{
    private sealed class Ref
    {
        public string Codice = "";
        public int Stato = 2;
        public bool InVolantino = true;
        public string Desc1 = "Prodotto prova";
        public string Brand = "Marca prova";
        public string Gusto = "gusto prova";
        public string NoteCategory = "";
        public string Territorialita = "";
    }

    private sealed class Uscita
    {
        public string Errori = "";
        public Dictionary<string, List<string>> Loghi = new();
        public Dictionary<string, Dictionary<string, object>> Record = new();

        public List<string> DelBox => Loghi[CodicePrimaria];
    }

    /// Esporta un gruppo: la prima ref e' la primaria (StatoSelezione 1), le altre come indicato.
    /// gruppo, se dato, e' la descrizione del gruppo (descrizione 1, brand, gusto).
    private static Uscita Esporta(Action<EsportazioneEdro21BoxVecchiTests.Caso>? imposta, (string Desc1, string Brand, string Gusto)? gruppo, params Ref[] refs)
    {
        var caso = new EsportazioneEdro21BoxVecchiTests.Caso { Id = "IST-596" };
        imposta?.Invoke(caso);
        var contesto = EsportazioneEdro21BoxVecchiTests.ContestoPromo(caso);
        string codiceGruppo = string.Join(",", refs.Select(r => r.Codice));

        var tracciato = new List<ArticoloInKit>();
        for (int i = 0; i < refs.Length; i++)
        {
            var r = refs[i];
            var articolo = EsportazioneEdro21BoxVecchiTests.Record(caso, i + 1, r.Codice, codiceGruppo, caso.PrezzoOfferta, contesto);
            var rec = articolo.recordInTracciato;
            rec["StatoSelezione"] = i == 0 ? 1 : r.Stato;
            rec["Referenza.InVolantino"] = r.InVolantino;
            rec["Descrizioni.Descrizione1"] = r.Desc1;
            rec["Descrizioni.Descrizione2"] = r.Brand;
            rec["Descrizioni.Descrizione3"] = r.Gusto;
            rec["Descrizioni.Descrizione1Tracciato"] = r.Desc1;
            rec["Descrizioni.Descrizione2Tracciato"] = r.Brand;
            rec["Descrizioni.Descrizione3Tracciato"] = r.Gusto;
            rec["note_category"] = r.NoteCategory;
            rec["territorialita"] = r.Territorialita;
            if (gruppo != null)
            {
                rec["descrizione_gruppo"] = new Dictionary<string, object>
                {
                    ["Descrizioni.Descrizione1"] = gruppo.Value.Desc1,
                    ["Descrizioni.Descrizione2"] = gruppo.Value.Brand,
                    ["Descrizioni.Descrizione3"] = gruppo.Value.Gusto,
                    ["Descrizioni.Descrizione4"] = caso.Descrizione4,
                };
            }
            tracciato.Add(articolo);
        }

        string F(string nome) => DllAgenziaLibTests.TrovaFile(EsportazioneEdro21BoxVecchiTests.CartellaCliente + nome);
        var risultato = new Edro21().esportaVolantino(
            contesto, new List<FicoContextField>(), tracciato, EsportazioneEdro21BoxVecchiTests.Kit(caso, contesto),
            F("SourceNamingConvention.json"), F("SourceACPV.json"), F("SourceTipiDiExport.json"),
            F("SourceOrdinamentoLista.json"), F("SourceMeccaniche.json"), F("SourceLoghiBolli.json"),
            F("SourceMappaStili.json"), FicoCombinazioneKitReadMode.Advanced);

        var uscita = new Uscita { Errori = (risultato.errors ?? "") + string.Concat(risultato.liste.Select(l => l.errors ?? "")) };
        foreach (var articolo in risultato.liste.SelectMany(l => l.Records))
        {
            var rec = articolo.recordInTracciato;
            string codice = rec["Referenza.Codice"].ToString()!;
            uscita.Record[codice] = rec;
            uscita.Loghi[codice] = rec.TryGetValue("Foto.ExtraAuto", out var loghi) && loghi is List<LogoBollo> lista
                ? lista.Select(l => l.sigla ?? "").ToList()
                : new List<string>();
        }
        Assert.True(uscita.Errori == "", "l'esportazione ha dato errori: " + uscita.Errori);
        return uscita;
    }

    private const string CodicePrimaria = "900001";

    private static Ref Primaria(Action<Ref>? imposta = null) => Nuova(CodicePrimaria, imposta);
    private static Ref Seconda(Action<Ref>? imposta = null) => Nuova("900002", imposta);

    private static Ref Nuova(string codice, Action<Ref>? imposta)
    {
        var r = new Ref { Codice = codice };
        imposta?.Invoke(r);
        return r;
    }

    private static readonly (string, string, string) SalameMortadella = ("SALAME MILANO, MORTADELLA BOLOGNA IGP", "Marca prova", "gusto prova");

    // ------------------------------------------------------------------ DOP e IGP

    [Fact]
    public void IGP_di_una_sola_referenza_il_box_del_gruppo_non_lo_riceve()
    {
        var uscita = Esporta(null, SalameMortadella,
            Primaria(r => r.Desc1 = "Mortadella Bologna IGP"),
            Seconda(r => r.Desc1 = "Salame Milano"));

        Assert.DoesNotContain("igp", uscita.DelBox);
        Assert.DoesNotContain("igp", uscita.Loghi["900002"]);
    }

    [Fact]
    public void Una_referenza_non_selezionata_che_non_lo_conferma_toglie_l_IGP()
    {
        var uscita = Esporta(null, SalameMortadella,
            Primaria(r => r.Desc1 = "Mortadella Bologna IGP"),
            Seconda(r => { r.Desc1 = "Salame Milano"; r.Stato = 3; }));

        Assert.DoesNotContain("igp", uscita.DelBox);
    }

    [Fact]
    public void IGP_di_tutte_le_referenze_il_box_lo_riceve()
    {
        var uscita = Esporta(null, ("MORTADELLA BOLOGNA IGP", "Marca prova", "gusto prova"),
            Primaria(r => r.Desc1 = "Mortadella Bologna IGP"),
            Seconda(r => r.Desc1 = "Mortadella Bologna IGP pistacchio"));

        Assert.Contains("igp", uscita.DelBox);
    }

    [Fact]
    public void IGP_nel_gusto_di_una_referenza_vale_come_conferma()
    {
        var uscita = Esporta(null, ("MORTADELLA BOLOGNA IGP", "Marca prova", "gusto prova"),
            Primaria(r => r.Desc1 = "Mortadella Bologna IGP"),
            Seconda(r => { r.Desc1 = "Mortadella Bologna"; r.Gusto = "classica IGP"; }));

        Assert.Contains("igp", uscita.DelBox);
    }

    [Fact]
    public void Referenze_IGP_ma_descrizione_del_gruppo_senza_IGP_il_box_non_lo_riceve()
    {
        var uscita = Esporta(null, ("MORTADELLE BOLOGNA", "Marca prova", "gusto prova"),
            Primaria(r => r.Desc1 = "Mortadella Bologna IGP"),
            Seconda(r => r.Desc1 = "Mortadella Bologna IGP pistacchio"));

        Assert.DoesNotContain("igp", uscita.DelBox);
    }

    [Fact]
    public void DOP_e_IGP_mescolati_il_box_non_riceve_ne_l_uno_ne_l_altro()
    {
        var uscita = Esporta(null, ("PROSCIUTTO DOP", "Marca prova", "gusto prova"),
            Primaria(r => r.Desc1 = "Prosciutto Parma DOP"),
            Seconda(r => r.Desc1 = "Speck Alto Adige IGP"));

        Assert.DoesNotContain("dop", uscita.DelBox);
        Assert.DoesNotContain("igp", uscita.DelBox);
    }

    [Fact]
    public void Una_referenza_fuori_volantino_non_conta()
    {
        var uscita = Esporta(null, ("MORTADELLA BOLOGNA IGP", "Marca prova", "gusto prova"),
            Primaria(r => r.Desc1 = "Mortadella Bologna IGP"),
            Seconda(r => r.Desc1 = "Mortadella Bologna IGP pistacchio"),
            Nuova("900003", r => { r.Desc1 = "Salame Milano"; r.InVolantino = false; }));

        Assert.Contains("igp", uscita.DelBox);
        Assert.False(uscita.Record.ContainsKey("900003"));
    }

    [Fact]
    public void Una_referenza_singola_resta_come_prima()
    {
        var uscita = Esporta(null, null, Primaria(r => r.Desc1 = "Mortadella Bologna IGP"));

        Assert.Contains("igp", uscita.DelBox);
    }

    // ---------------------------------------------------------------- linee CONAD

    [Fact]
    public void Linee_CONAD_diverse_il_box_non_riceve_la_linea()
    {
        var uscita = Esporta(null, ("Pasta di semola", "CONAD PERCORSO QUALITÀ", "gusto prova"),
            Primaria(r => r.Brand = "CONAD PERCORSO QUALITÀ"),
            Seconda(r => r.Brand = "CONAD"));

        Assert.DoesNotContain("conad_cpq", uscita.DelBox);
    }

    [Fact]
    public void Il_logo_CONAD_generico_resta_con_una_referenza_di_linea()
    {
        var uscita = Esporta(null, ("Pasta di semola", "CONAD", "gusto prova"),
            Primaria(r => r.Brand = "CONAD"),
            Seconda(r => r.Brand = "CONAD PERCORSO QUALITÀ"));

        Assert.Contains("conad_logo", uscita.DelBox);
    }

    [Fact]
    public void L_attributo_italiano_di_una_sola_referenza_sparisce_anche_dal_record()
    {
        var uscita = Esporta(null, ("Pasta di semola prodotto italiano", "CONAD", "gusto prova"),
            Primaria(r => { r.Brand = "CONAD"; r.Desc1 = "Pasta di semola prodotto italiano"; }),
            Seconda(r => r.Brand = "CONAD"));

        Assert.DoesNotContain("logo_attributo_it", uscita.DelBox);
        Assert.False(uscita.Record[CodicePrimaria].ContainsKey("logo_attributo_it"));
    }

    [Fact]
    public void L_attributo_italiano_comune_resta_con_il_testo_del_gruppo()
    {
        var uscita = Esporta(null, ("Pasta di semola prodotto italiano", "CONAD", "gusto prova"),
            Primaria(r => { r.Brand = "CONAD"; r.Desc1 = "Pasta di semola prodotto italiano"; }),
            Seconda(r => { r.Brand = "CONAD"; r.Desc1 = "Pasta 100% grano italiano"; }));

        Assert.Contains("logo_attributo_it", uscita.DelBox);
        Assert.Equal("prodotto<br>italiano", uscita.Record[CodicePrimaria]["logo_attributo_it"]);
    }

    // ------------------------------------------------- nota category e territorialita'

    [Fact]
    public void Friend_of_the_Sea_nella_nota_di_una_sola_referenza_non_esce()
    {
        var uscita = Esporta(null, ("Tonno pinne gialle", "Marca prova", "gusto prova"),
            Primaria(r => r.NoteCategory = "friend of the sea"),
            Seconda());

        Assert.DoesNotContain("Logo_Friend-of-the-Sea", uscita.DelBox);
    }

    [Fact]
    public void Friend_of_the_Sea_nella_nota_di_tutte_le_referenze_esce()
    {
        var uscita = Esporta(null, ("Tonno pinne gialle", "Marca prova", "gusto prova"),
            Primaria(r => r.NoteCategory = "friend of the sea"),
            Seconda(r => r.NoteCategory = "Friend of the Sea"));

        Assert.Contains("Logo_Friend-of-the-Sea", uscita.DelBox);
    }

    [Fact]
    public void Territorialita_diverse_il_box_non_riceve_il_logo()
    {
        var uscita = Esporta(null, ("Formaggio prova", "Marca prova", "gusto prova"),
            Primaria(r => r.Territorialita = "territorio_TO"),
            Seconda());

        Assert.DoesNotContain("TERRITORIO_TO VOL", uscita.DelBox);
    }

    [Fact]
    public void Territorialita_uguale_su_tutte_il_box_riceve_il_logo()
    {
        var uscita = Esporta(null, ("Formaggio prova", "Marca prova", "gusto prova"),
            Primaria(r => r.Territorialita = "territorio_TO"),
            Seconda(r => r.Territorialita = "territorio_TO"));

        Assert.Contains("TERRITORIO_TO VOL", uscita.DelBox);
    }

    // ------------------------------------------------------- loghi che non cambiano

    [Fact]
    public void I_loghi_del_box_restano_come_prima()
    {
        var uscita = Esporta(c => { c.Ruolo = "PRIMA PAGINA"; c.Tema = "visto in tv"; },
            ("Pasta di semola", "CONAD PERCORSO QUALITÀ", "gusto prova"),
            Primaria(r => r.Brand = "CONAD PERCORSO QUALITÀ"),
            Seconda(r => r.Brand = "CONAD"));

        Assert.Contains("PRIMA_PAGINA", uscita.DelBox);
        Assert.Contains("Logo_VistoinTV", uscita.DelBox);
        Assert.DoesNotContain("conad_cpq", uscita.DelBox);
    }

    [Fact]
    public void Il_catalogo_locale_resta_come_prima()
    {
        var uscita = Esporta(c => c.Etichette = new[] { "CAT LOC" }, ("Formaggio prova", "Marca prova", "gusto prova"),
            Primaria(r => r.Territorialita = "territorio_TO"),
            Seconda(r => r.Territorialita = "territorio_LA"));

        Assert.Contains("TERRITORIO_TO LOC", uscita.DelBox);
    }

    private static readonly (string, string, string) Parmigiano24Mesi = ("Parmigiano Reggiano DOP", "Marca prova", "stagionatura 24 mesi");

    [Fact]
    public void Stagionature_diverse_il_box_non_riceve_il_bollo_dei_mesi()
    {
        var uscita = Esporta(null, Parmigiano24Mesi,
            Primaria(r => { r.Desc1 = "Parmigiano Reggiano DOP"; r.Gusto = "stagionatura 24 mesi"; }),
            Seconda(r => { r.Desc1 = "Parmigiano Reggiano DOP"; r.Gusto = "stagionatura 36 mesi"; }));

        Assert.DoesNotContain("Parmigiano_24M", uscita.DelBox);
    }

    [Fact]
    public void Il_catalogo_Evento_resta_come_prima()
    {
        var uscita = Esporta(c => c.Etichette = new[] { "CAT EV" }, Parmigiano24Mesi,
            Primaria(r => { r.Desc1 = "Parmigiano Reggiano DOP"; r.Gusto = "stagionatura 24 mesi"; }),
            Seconda(r => { r.Desc1 = "Parmigiano Reggiano DOP"; r.Gusto = "stagionatura 36 mesi"; }));

        Assert.Contains("Parmigiano_24M", uscita.DelBox);
    }

    // ------------------------------------------------------------------ Chianina

    [Fact]
    public void Chianina_conta_solo_le_referenze_in_volantino()
    {
        var uscita = Esporta(c => { c.Reparto = "29"; c.Segmento = "2901001001"; },
            ("Fiorentina di Chianina", "CONAD SAPORI&DINTORNI", "gusto prova"),
            Primaria(r => { r.Desc1 = "Fiorentina di Chianina"; r.Brand = "CONAD SAPORI&DINTORNI"; }),
            Seconda(r => { r.Desc1 = "Hamburger di Chianina"; r.Brand = "CONAD SAPORI&DINTORNI"; }),
            Nuova("900003", r => { r.Desc1 = "Hamburger di scottona"; r.Brand = "CONAD"; r.InVolantino = false; }));

        Assert.Contains("LOGO_Carne_Chianina", uscita.DelBox);
    }

    // -------------------------------------------------------- regole di conferma

    private static LoghiComuniAlGruppoEdro21.Referenza Referenza(string desc1 = "", string brand = "", string gusto = "", long reparto = 24, Dictionary<string, string>? loghi = null) =>
        new() { Desc1 = desc1, Brand = brand, Gusto = gusto, Reparto = reparto, Loghi = loghi ?? new Dictionary<string, string>() };

    [Theory]
    [InlineData("tipo_logo", "igp", "Mortadella IGP", "", "", 24, true)]
    [InlineData("tipo_logo", "igp", "Mortadella", "", "classica igp", 24, true)]
    [InlineData("tipo_logo", "igp", "Salame Milano", "", "", 24, false)]
    [InlineData("tipo_logo", "igp", "Vino IGP", "", "", 3, false)]
    [InlineData("tipo_logo", "dop", "Grana Padano DOP", "", "", 24, true)]
    [InlineData("tipo_logo", "dop", "Grana", "", "stagionato dop", 24, true)]
    [InlineData("tipo_logo", "dop", "Prodotto doppio", "", "", 24, false)]
    [InlineData("prodotto_conad", "conad_logo", "", "CONAD Percorso Qualità", "", 24, true)]
    [InlineData("prodotto_conad", "conad_logo", "", "Marca prova", "", 24, false)]
    [InlineData("prodotto_conad", "conad_cpq", "", "CONAD Percorso Qualità", "", 24, true)]
    [InlineData("prodotto_conad", "conad_cpq", "", "CONAD", "", 24, false)]
    [InlineData("prodotto_conad", "conad_saporidintorni", "", "CONAD Sapori&Dintorni Percorso Qualità", "", 24, true)]
    [InlineData("prodotto_conad", "conad_saporidintorniPQ", "", "CONAD Sapori&Dintorni", "", 24, false)]
    [InlineData("Logo_Friend-of-the-Sea", "Logo_Friend-of-the-Sea", "Friend of the sea", "", "", 31, false)]
    public void Conferma_di_una_referenza(string chiave, string valore, string desc1, string brand, string gusto, long reparto, bool attesa)
    {
        Assert.Equal(attesa, LoghiComuniAlGruppoEdro21.Conferma(chiave, valore, Referenza(desc1, brand, gusto, reparto)));
    }

    [Fact]
    public void Lo_stesso_logo_con_lo_stesso_valore_conferma_sempre()
    {
        var loghi = new Dictionary<string, string> { ["inostriori"] = "INOSTRIORI_TO VOL" };
        Assert.True(LoghiComuniAlGruppoEdro21.Conferma("inostriori", "INOSTRIORI_TO VOL", Referenza(loghi: loghi)));
        Assert.False(LoghiComuniAlGruppoEdro21.Conferma("inostriori", "INOSTRIORI_LA VOL", Referenza(loghi: loghi)));
    }

    [Fact]
    public void L_attributo_italiano_si_conferma_con_qualunque_testo()
    {
        var loghi = new Dictionary<string, string> { ["logo_attributo_it"] = "grano<br>italiano" };
        Assert.True(LoghiComuniAlGruppoEdro21.Conferma("logo_attributo_it", "prodotto<br>italiano", Referenza(loghi: loghi)));
        Assert.False(LoghiComuniAlGruppoEdro21.Conferma("logo_attributo_it", "prodotto<br>italiano", Referenza()));
    }

    [Fact]
    public void Si_tolgono_solo_i_loghi_del_prodotto()
    {
        var box = new Dictionary<string, string>
        {
            ["tipo_logo"] = "igp",
            ["VEDETTE"] = "VEDETTE",
            ["Logo_ADQnaz"] = "Logo_ADQnaz",
            ["Margherita_ADQnaz"] = "Margherita_ADQnaz",
            ["sfondo"] = "sfondo_vn",
        };
        var tolte = LoghiComuniAlGruppoEdro21.TogliNonComuni(box, new[] { Referenza("Mortadella IGP"), Referenza("Salame") });

        Assert.Equal(new[] { "tipo_logo" }, tolte);
        Assert.Equal(new[] { "VEDETTE", "Logo_ADQnaz", "Margherita_ADQnaz", "sfondo" }, box.Keys);
    }

    [Fact]
    public void Ogni_linea_CONAD_ha_le_sue_parole()
    {
        // Le sigle che getLoghiEBolliNew assegna a prodotto_conad, conad_logo a parte.
        var sorgente = File.ReadAllText(DllAgenziaLibTests.TrovaFile("AgenziaLib/Edro21.cs"));
        var sigle = System.Text.RegularExpressions.Regex.Matches(sorgente, "prodotto_conad = \"(conad_[A-Za-z0-9_]+)\";")
            .Select(m => m.Groups[1].Value)
            .Where(s => s != "conad_logo")
            .Distinct()
            .Append(LogoArmomiaEdro21.Sigla);

        Assert.All(sigle, s => Assert.True(LoghiComuniAlGruppoEdro21.ParoleDellaLinea.ContainsKey(s), s + " senza parole di conferma"));
    }

    // ------------------------------------------------------------ ORI del Tirreno

    [Theory]
    [InlineData("Orata", "Marca prova", "", "ori del tirreno")]
    [InlineData("Orata", "CONAD ORI DEL TIRRENO", "", "")]
    [InlineData("Orata ORI del Tirreno", "Marca prova", "", "")]
    [InlineData("Orata", "Marca prova", "ori del tirreno", "")]
    public void ORI_del_Tirreno_nella_pescheria_esce(string desc1, string brand, string gusto, string nota)
    {
        Assert.True(LogoOriTirrenoEdro21.ConLogo(desc1, brand, gusto, nota, 31));
    }

    [Theory]
    [InlineData("Tonno all'olio", "CONAD ORI DEL TIRRENO", "", "")]
    [InlineData("Sugo ORI del Tirreno", "Marca prova", "", "")]
    [InlineData("Tonno", "Marca prova", "", "ori del tirreno")]
    public void ORI_del_Tirreno_fuori_dalla_pescheria_non_esce(string desc1, string brand, string gusto, string nota)
    {
        Assert.False(LogoOriTirrenoEdro21.ConLogo(desc1, brand, gusto, nota, 1));
    }

    [Fact]
    public void ORI_del_Tirreno_senza_la_scritta_non_esce()
    {
        Assert.False(LogoOriTirrenoEdro21.ConLogo("Orata", "Marca prova", "", "", 31));
    }

    [Fact]
    public void Il_calcolo_dei_loghi_usa_la_regola_dell_ORI_del_Tirreno()
    {
        // Nel volantino l'ORI del Tirreno non arriva al Plugin (la sigla "tirreno" non e' in
        // SourceLoghiBolli), quindi la regola si controlla nel sorgente: il ramo che assegna il logo
        // e' quello di LogoOriTirrenoEdro21, senza altro codice in mezzo.
        var sorgente = File.ReadAllText(DllAgenziaLibTests.TrovaFile("AgenziaLib/Edro21.cs")).Replace("\r", "");
        const string regola = "else if (LogoOriTirrenoEdro21.ConLogo(desc1, brand, gusto, nota_category, reparto))";
        var inizio = sorgente.IndexOf(regola, StringComparison.Ordinal);
        Assert.True(inizio > 0, "il logo ORI del Tirreno deve passare da LogoOriTirrenoEdro21");
        var ramo = sorgente.IndexOf("logo_ori = \"tirreno\";", inizio, StringComparison.Ordinal);
        Assert.True(ramo > 0);
        Assert.Equal("{", sorgente.Substring(inizio + regola.Length, ramo - inizio - regola.Length).Trim());
    }
}
