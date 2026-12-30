using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using AgenziaLib.Tipi;
using IstantaLib;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace AgenziaLib
{
    /// <summary>
    /// Famila e Famila Market (Etruria Retail), dalla "Guida volantino Etruria Retail".
    ///
    /// La divisione dei compiti:
    /// - l'importazione interpreta la lista e scrive sul record i campi d'appoggio (FamilaRegole): la
    ///   nota che vale per il canale, i testi normalizzati, i controlli a parola intera, la linea, i
    ///   punti da scalare, la data del weekend;
    /// - le etichette ref (SourceEtichetteRef) leggono quei campi con gli operatori dell'engine, e il
    ///   CssFramework assegna il box nell'ordine della guida; "Cambia meccanica in" del Plugin scrive
    ///   meccanica_forzata e il secondo livello la fa vincere;
    /// - l'esportazione compone i testi del box che il record ha davvero (codiceBox), senza
    ///   ricalcolarlo.
    /// </summary>
    public class Famila : IAgenzia
    {
        public string importaTracciato(List<Dictionary<string, object>> tracciato, Dictionary<string, string> formRequest, List<FicoContextField> context, List<FicoContextField> contextPromo, string pathACPV, string pathOrdinamentoLista, string pathMeccaniche, string pathTraduttoreAC)
        {
            ImportResult impResult = new ImportResult();
            string errors = "";
            List<Tracciato> result = new List<Tracciato>();

            try
            {
                // Aree e canali: area unica (FAMILA), un canale per insegna. La colonna "canale" porta
                // il nome del canale come nell'ACPV.
                DbACPV areeDB = JObject.Parse(File.ReadAllText(pathACPV)).ToObject<DbACPV>();
                string label = formRequest != null && formRequest.ContainsKey("idLabel") ? formRequest["idLabel"] : "";

                Area areaFamila = areeDB.aree.FirstOrDefault();
                if (areaFamila == null)
                    throw new Exception("Area Famila non trovata nel DB ACPV");

                for (int i = 0; i < tracciato.Count; i++)
                {
                    Dictionary<string, object> dictObj = tracciato[i];

                    string valCanale = Campo(dictObj, "canale");
                    Canale cItem = areeDB.canali.FirstOrDefault(c => c.nome == valCanale)
                                   ?? areeDB.canali.FirstOrDefault(c => string.Equals(c.sigla, valCanale, StringComparison.OrdinalIgnoreCase));
                    if (cItem == null)
                        continue; // canale non riconosciuto -> record saltato

                    PreparaRecord(dictObj, cItem.sigla, label);

                    Tracciato tracciato_item = result.FirstOrDefault(t => t.Canale == cItem.sigla && t.Area == areaFamila.sigla);
                    if (tracciato_item == null)
                    {
                        tracciato_item = new Tracciato();
                        tracciato_item.Area = areaFamila.sigla;
                        tracciato_item.Canale = cItem.sigla;
                        tracciato_item.guidArea = areaFamila.guidID;
                        tracciato_item.guidCanale = cItem.guidID;
                        tracciato_item.NomeEsportazione = cItem.sigla + areaFamila.sigla;

                        if (DateTime.TryParse(Campo(dictObj, FamilaRegole.ColInizioPromo), out DateTime da))
                            tracciato_item.DataDa = da;
                        if (DateTime.TryParse(Campo(dictObj, "fine_promo"), out DateTime a))
                            tracciato_item.DataA = a;

                        result.Add(tracciato_item);
                    }

                    tracciato_item.Records.Add(dictObj);
                }

                for (int i = 0; i < result.Count; i++)
                {
                    Tracciato tItem = result[i];

                    FicoRuntimeKit kit = new FicoRuntimeKit();
                    kit.context = (contextPromo ?? new List<FicoContextField>()).Concat(context ?? new List<FicoContextField>())
                                              .GroupBy(g => g.nome_field)
                                              .Select(g => g.Last())
                                              .ToList();
                    kit.guidArea = tItem.guidArea;
                    kit.guidCanale = tItem.guidCanale;

                    string siglaAreaKit = areeDB.aree.FirstOrDefault(a => a.guidID == tItem.guidArea)?.sigla ?? "";
                    tItem.Records = elaboraTracciatiRecords_do(tItem.Records, kit, siglaAreaKit, false);
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine("Import Famila error (liv1): " + ex.ToString());
                errors += ex.Message;
            }

            // Lo stato in volantino core: fuori le referenze "SS" e quelle con la nota "fuori volantino"
            // che vale per il loro canale.
            foreach (Tracciato tLista in result)
            {
                foreach (Dictionary<string, object> rec in tLista.Records ?? new List<Dictionary<string, object>>())
                {
                    rec[GLOBAL_VARIABLES_FICO.keyInVolantino] = RegolaPrecedenteInVolantino(rec);
                }
            }

            impResult.liste = result;
            impResult.errors = errors;
            return JsonConvert.SerializeObject(impResult);
        }

        /// <summary>
        /// I campi d'appoggio di un record della lista, per il suo canale e per la lista importata
        /// (label). Tutti i campi letti dalle etichette ref si scrivono sempre, anche vuoti: una regola
        /// su un campo che manca salta l'intero insieme di regole.
        /// </summary>
        internal static void PreparaRecord(Dictionary<string, object> rec, string siglaCanale, string label)
        {
            // Codice referenza = Codice della lista + "-" + Diff.: la stessa referenza con due varianti
            // resta due righe. Il Codice da solo serve al raggruppamento.
            string codice = Campo(rec, GLOBAL_VARIABLES_FICO.keyRefCodice);
            string variante = Campo(rec, FamilaRegole.ColVariante);
            if (variante == "") variante = Campo(rec, "diff");
            if (!rec.ContainsKey(FamilaRegole.CampoCodiceOfferta))
            {
                rec[FamilaRegole.CampoCodiceOfferta] = codice;
                if (variante != "")
                    rec[GLOBAL_VARIABLES_FICO.keyRefCodice] = codice + "-" + variante;
            }

            // La colonna "Ds. Gruppo" dell'addestramento si chiama descrizione_gruppo, che per il core e'
            // il contenitore delle descrizioni di gruppo: si sposta in ds_gruppo.
            if (rec.TryGetValue(GLOBAL_VARIABLES_FICO.keyDescrizioneGruppo, out object dsGruppo) && !(dsGruppo is Dictionary<string, object>) && !(dsGruppo is JObject))
            {
                rec[FamilaRegole.CampoDsGruppoMerceologico] = dsGruppo?.ToString() ?? "";
                rec.Remove(GLOBAL_VARIABLES_FICO.keyDescrizioneGruppo);
            }

            string descrizione = Campo(rec, "Descrizioni.Descrizione1");
            string nota = Campo(rec, FamilaRegole.ColNote);
            string notaCanale = FamilaRegole.NotaValePerCanale(nota, siglaCanale) ? FamilaRegole.Normalizza(nota) : "";
            string azionePubblico = Campo(rec, FamilaRegole.ColAzionePubblico);

            if (!rec.ContainsKey(FamilaRegole.CampoDescrizioneLista))
                rec[FamilaRegole.CampoDescrizioneLista] = descrizione;
            rec[FamilaRegole.CampoCanaleSigla] = siglaCanale ?? "";
            rec[FamilaRegole.CampoListaLabel] = label ?? "";
            rec[FamilaRegole.CampoSprint] = string.Equals(label, FamilaRegole.LabelSprint, StringComparison.OrdinalIgnoreCase) ? "x" : "";
            rec[FamilaRegole.CampoNotaCanale] = notaCanale;
            rec[FamilaRegole.CampoDesPromo2] = FamilaRegole.Normalizza(Campo(rec, FamilaRegole.ColDesPromo2));
            rec[FamilaRegole.CampoSelexDescrizione] = FamilaRegole.DescrizioneSelex(descrizione) ? "x" : "";
            rec[FamilaRegole.CampoSaperDescrizione] = FamilaRegole.DescrizioneSaperDiSapori(descrizione) ? "x" : "";
            rec[FamilaRegole.CampoConSconto] = FamilaRegole.ConSconto(azionePubblico) ? "x" : "";
            rec[FamilaRegole.CampoBancoTaglio] = FamilaRegole.BancoTaglio(Campo(rec, FamilaRegole.ColUnitaVendita), Campo(rec, FamilaRegole.ColDsArea)) ? "x" : "";

            // BOX_LINEA: nome e percentuale dalla nota; la percentuale, se la nota non ce l'ha, e'
            // quella di Azione Pubblico.
            bool linea = FamilaRegole.NotaLinea(notaCanale);
            rec[FamilaRegole.CampoLineaNota] = linea ? "x" : "";
            if (linea)
            {
                if (!rec.ContainsKey(FamilaRegole.CampoLineaNome))
                    rec[FamilaRegole.CampoLineaNome] = FamilaRegole.NomeLinea(nota);
                if (!rec.ContainsKey(FamilaRegole.CampoLineaPercentuale))
                {
                    int? perc = FamilaRegole.PercentualeIntera(nota) ?? FamilaRegole.PercentualeIntera(azionePubblico);
                    rec[FamilaRegole.CampoLineaPercentuale] = perc?.ToString(CultureInfo.InvariantCulture) ?? "";
                }
            }

            // BOX_PUNTI: "scalando 100 punti €6.99".
            var punti = FamilaRegole.PuntiDaScalare(notaCanale);
            if (punti != null && !rec.ContainsKey(FamilaRegole.CampoPuntiScalare))
            {
                rec[FamilaRegole.CampoPuntiScalare] = punti.Value.punti;
                rec[FamilaRegole.CampoPrezzoPunti] = FamilaRegole.Prezzo(punti.Value.prezzo);
            }

            // BOX_WEEKEND: "DAL <giorno> <mese>" dalla data d'inizio.
            if (!rec.ContainsKey(FamilaRegole.CampoDataWeekend))
                rec[FamilaRegole.CampoDataWeekend] = FamilaRegole.DataWeekend(Campo(rec, FamilaRegole.ColInizioPromo));

            // Il formato proposto dal Peso, nella quarta descrizione se e' vuota: lo convalida l'operatore.
            string grammatura = FamilaRegole.GrammaturaProposta(
                rec.TryGetValue(GLOBAL_VARIABLES.keyDescrPeso, out object peso) ? peso : null,
                Campo(rec, GLOBAL_VARIABLES.keyDescrUm), Campo(rec, FamilaRegole.ColUnitaVendita), Campo(rec, FamilaRegole.ColArea));
            rec[FamilaRegole.CampoGrammaturaProposta] = grammatura;
            if (grammatura != "" && Campo(rec, "Descrizioni.Descrizione4") == "")
                rec["Descrizioni.Descrizione4"] = grammatura;
        }

        // ================================================================
        // Raggruppamento: stesso Codice della lista (senza Diff.) e stesso Pubblico Offerta. Le
        // varianti dello stesso prodotto allo stesso prezzo fanno un gruppo; il raggruppamento e' gia'
        // ristretto alla lista di un canale.
        // ================================================================
        private List<Dictionary<string, object>> elaboraTracciatiRecords_do(List<Dictionary<string, object>> records, FicoRuntimeKit kit, string siglaAreaKit = "", bool suggerimentoAIPerDescrizioneGruppo = false)
        {
            var gruppi = records.GroupBy(r => new
            {
                codice = CodiceOfferta(r),
                prezzoPromo = FamilaRegole.Numero(r.TryGetValue(FamilaRegole.ColPrezzoPromo, out object p) ? p : null) ?? 0m
            });

            foreach (var g in gruppi)
            {
                List<Dictionary<string, object>> membri = g.ToList();

                // codice_gruppo = codici referenza del gruppo, ordinati e uniti.
                string codiceGruppo = string.Join(",", membri
                    .Select(m => Campo(m, GLOBAL_VARIABLES_FICO.keyRefCodice))
                    .OrderBy(c => c, StringComparer.Ordinal));

                foreach (var m in membri)
                {
                    if (!m.ContainsKey(GLOBAL_VARIABLES_FICO.keyCodiceGruppo))
                    {
                        m[GLOBAL_VARIABLES_FICO.keyCodiceGruppo] = codiceGruppo;
                        m[GLOBAL_VARIABLES_FICO.keySottoGruppo] = codiceGruppo;
                    }
                    else
                    {
                        // Codice gruppo gia' deciso: il sotto gruppo lo eredita.
                        m[GLOBAL_VARIABLES_FICO.keySottoGruppo] = m[GLOBAL_VARIABLES_FICO.keyCodiceGruppo];
                    }
                }
            }

            return records;
        }

        /// Il Codice della lista senza Diff.: il campo dell'importazione o, per le liste importate
        /// prima, il codice referenza fino all'ultimo "-".
        private static string CodiceOfferta(Dictionary<string, object> rec)
        {
            string codice = Campo(rec, FamilaRegole.CampoCodiceOfferta);
            if (codice != "") return codice;
            string refCodice = Campo(rec, GLOBAL_VARIABLES_FICO.keyRefCodice);
            int i = refCodice.LastIndexOf('-');
            return i > 0 ? refCodice.Substring(0, i) : refCodice;
        }

        // ================================================================
        // Helper — lettura difensiva di un campo del record ("" se manca o e' null).
        // ================================================================
        private static string Campo(Dictionary<string, object> recItem, string chiave)
        {
            return (recItem != null && recItem.ContainsKey(chiave) && recItem[chiave] != null)
                ? recItem[chiave].ToString().Trim()
                : "";
        }

        // ================================================================
        // Helper — aggiunta di un logo/bollo alla lista del record: sigla assente nel DB -> niente,
        // sempre un Clone(), niente doppioni.
        // ================================================================
        private static bool AggiungiLogo(List<LogoBollo> lista, DbLoghiBolli db, string sigla)
        {
            if (lista == null || db == null || string.IsNullOrWhiteSpace(sigla))
                return false;

            if (lista.Any(l => string.Equals(l.sigla, sigla, StringComparison.OrdinalIgnoreCase)))
                return false;

            LogoBollo lb = db.source.FirstOrDefault(x => string.Equals(x.sigla, sigla, StringComparison.OrdinalIgnoreCase));
            if (lb == null)
                return false;

            lista.Add((LogoBollo)lb.Clone());
            return true;
        }

        // ================================================================
        // Helper — lettura di una descrizione (1..4): annidata in "descrizione_gruppo" per i record di
        // gruppo, piatta altrimenti. Non fa Trim(): gli spazi iniziali separano i pezzi.
        // ================================================================
        private static string LeggiDescrizione(Dictionary<string, object> recItem, int n)
        {
            string chiave = $"Descrizioni.Descrizione{n}";

            if (recItem.ContainsKey(GLOBAL_VARIABLES_FICO.keyDescrizioneGruppo) && recItem[GLOBAL_VARIABLES_FICO.keyDescrizioneGruppo] is Dictionary<string, object> dg)
                return (dg.ContainsKey(chiave) && dg[chiave] != null) ? dg[chiave].ToString() : "";

            return (recItem.ContainsKey(chiave) && recItem[chiave] != null) ? recItem[chiave].ToString() : "";
        }

        public TracciatoResultKit esportaVolantino(List<FicoContextField> promoContext, List<FicoContextField> tracciatoContext, List<ArticoloInKit> tracciato, FicoRuntimeKit kit, string pathNamingConvention, string pathACPV, string pathTipiDiExport, string pathOrdinamentoLista, string pathMeccaniche, string pathLoghiBolli, string pathMappaStili, FicoCombinazioneKitReadMode readMode)
        {
            CultureInfo culture = new CultureInfo("it-IT");
            CultureInfo.CurrentCulture = culture;

            TracciatoResultKit result = new TracciatoResultKit();
            TracciatoKit tracciato_da_esportare = new TracciatoKit();
            result.liste = new List<TracciatoKit>() { tracciato_da_esportare };
            result.liste[0].Records = new List<ArticoloInKit>();
            result.liste[0].errors = "";

            int counter = 0;

            try
            {
                DbACPV areeDB = JObject.Parse(File.ReadAllText(pathACPV)).ToObject<DbACPV>();
                DbLoghiBolli loghibolliDB = JObject.Parse(File.ReadAllText(pathLoghiBolli)).ToObject<DbLoghiBolli>();
                DbTipoDiExport tipiExportDB = JObject.Parse(File.ReadAllText(pathTipiDiExport)).ToObject<DbTipoDiExport>();
                FicoNamingConvention ncDB = JObject.Parse(File.ReadAllText(pathNamingConvention)).ToObject<FicoNamingConvention>();

                // Gli stili stanno tutti nella radice del documento: nessun prefisso di gruppo.

                // Nomi file di export: il nome si decodifica record per record (contiene il codice).
                List<TipoDiExport> tipiExportDelKit = new List<TipoDiExport>();
                foreach (TipoDiExportInKit tItemInKit in kit.tipiDiExportInKit)
                {
                    TipoDiExport tItem = tipiExportDB.source.FirstOrDefault(w => w.guidID == tItemInKit.tipoDiExportGuidID);
                    if (tItem != null)
                        tipiExportDelKit.Add(tItem);
                }

                CompiledFieldInterpreter interprete = new CompiledFieldInterpreter();

                string curr_group_processed = null;
                List<FotoElementoGruppo> _cacheFotoSecondarie = new List<FotoElementoGruppo>();

                for (int i = 0; i < tracciato.Count; i++)
                {
                    ArticoloInKit artInKit = tracciato[i];
                    Dictionary<string, object> recItem = artInKit.recordInTracciato;

                    // Esclusione dei fuori volantino: il campo core, o la regola precedente (tipo_offerta
                    // "SS", nota "fuori volantino") per le liste importate prima del campo.
                    if (!StatoVolantino.InVolantino(recItem, RegolaPrecedenteInVolantino))
                    {
                        // Il "Fuori vol" del Plugin li prende da qui: sono esattamente gli esclusi.
                        result.esclusiFuoriVolantino.Add(artInKit);
                        continue;
                    }

                    // Il box e' quello che l'impaginazione ha gia' assegnato (etichette ref + livelli del
                    // CssFramework, o la meccanica forzata dall'operatore): qui non si ricalcola.
                    string codiceBox = Campo(recItem, GLOBAL_VARIABLES_FICO.codiceBox);
                    if (codiceBox == "") codiceBox = "BOX_STD";

                    // Loghi e bolli, nell'ordine della pila della guida.
                    List<LogoBollo> _bolliloghi = new List<LogoBollo>();
                    string descrizioneLista = Campo(recItem, FamilaRegole.CampoDescrizioneLista);
                    if (descrizioneLista == "") descrizioneLista = LeggiDescrizione(recItem, 1);
                    string notaCanale = recItem.ContainsKey(FamilaRegole.CampoNotaCanale)
                        ? Campo(recItem, FamilaRegole.CampoNotaCanale)
                        : Campo(recItem, FamilaRegole.ColNote);
                    foreach (string sigla in FamilaRegole.Loghi(descrizioneLista, notaCanale, Campo(recItem, FamilaRegole.ColArea), codiceBox))
                        AggiungiLogo(_bolliloghi, loghibolliDB, sigla);
                    recItem[GLOBAL_VARIABLES.keyFotoExtraAuto] = _bolliloghi;

                    // Foto secondarie: escono solo nei gruppi di due referenze.
                    string codiceGruppoRec = Campo(recItem, GLOBAL_VARIABLES_FICO.keyCodiceGruppo);
                    if (codiceGruppoRec != curr_group_processed)
                    {
                        List<Dictionary<string, object>> membriGruppo = tracciato
                            .Where(t => Campo(t.recordInTracciato, GLOBAL_VARIABLES_FICO.keyCodiceGruppo) == codiceGruppoRec)
                            .Select(t => t.recordInTracciato)
                            .ToList();

                        _cacheFotoSecondarie = (membriGruppo.Count == 2)
                            ? RefsHelper.getFotoSecondarieDelGruppo(membriGruppo)
                            : new List<FotoElementoGruppo>();

                        curr_group_processed = codiceGruppoRec;
                    }
                    recItem[GLOBAL_VARIABLES_FICO.keyMembriGruppoFoto] = new List<FotoElementoGruppo>(_cacheFotoSecondarie);

                    // Testi del box.
                    CompilaCampi(interprete, recItem, codiceBox);
                    var fields = interprete.getFields();
                    recItem["compiledFields"] = fields.compiledFields;
                    recItem["deletedFields"] = fields.deletedFields;
                    interprete.clearInterpreter();

                    // Nomi file di export per questo record (il Plug-in li legge da Kit.Names).
                    List<IstantaLib.ArticoloInKitExportName> _names = new List<IstantaLib.ArticoloInKitExportName>();
                    foreach (TipoDiExport tItem in tipiExportDelKit)
                    {
                        IstantaLib.ArticoloInKitExportName codifica = new IstantaLib.ArticoloInKitExportName();
                        codifica.guidIdTipoExport = tItem.guidID;
                        codifica.nomeFile = NamingConventionUtility.Decode(tItem, promoContext, tracciatoContext,
                                                kit, areeDB, ncDB, null, recItem, this, null);
                        _names.Add(codifica);
                    }
                    recItem[GLOBAL_VARIABLES_FICO.keyFicoNames] = _names;

                    counter++;
                    result.liste[0].Records.Add(tracciato[i]);
                }

                if (counter <= 0)
                {
                    result.errors += "Nessun articolo della lista corrisponde ai requisiti di esportazione.";
                    result.errorCode = ErrorCodesFico.ListaAzzerataInEsportazione;
                }
            }
            catch (Exception ex)
            {
                result.errors = ex.ToString();
                Console.WriteLine("Export Famila error (liv1): " + ex.ToString());
            }

            return result;
        }

        // ================================================================
        // Testi dei box, per meccanica, dalla guida (capitoli 4 e 5).
        // ================================================================

        private static readonly HashSet<string> MeccanicheEtruria = new HashSet<string>
        {
            "BOX_ETRURIA_ESCLUSIVI", "BOX_ETRURIA_ESCLUSIVI_EVID", "BOX_ETRURIA_FRESCHISSIMI"
        };

        /// Le meccaniche con l'etichetta "OFFERTA" quando non c'e' sconto.
        private static readonly HashSet<string> MeccanicheOfferta = new HashSet<string>
        {
            "BOX_STD", "BOX_SELEX", "BOX_SELEX_SAPER", "BOX_CONVENIENZA", "BOX_EVIDENZA_FRESCHISSIMI"
        };

        /// Le meccaniche in cui uno sconto in Azione Pubblico da' bollino e prezzo precedente.
        private static readonly HashSet<string> MeccanicheConBollino = new HashSet<string>
        {
            "BOX_STD", "BOX_FID", "BOX_SELEX", "BOX_SELEX_SAPER", "BOX_LINEA", "BOX_CONVENIENZA",
            "BOX_EVIDENZA_FRESCHISSIMI", "BOX_ETRURIA_ESCLUSIVI", "BOX_EXTRA_RISPARMIO",
            "BOX_SOTTOCOSTO", "BOX_WEEKEND"
        };

        /// Il suffisso degli stili della meccanica (tabelle degli stili della guida).
        internal static string SuffissoStili(string codiceBox)
        {
            switch (codiceBox)
            {
                case "BOX_FID":
                case "BOX_PUNTI": return "_FID";
                case "BOX_CONVENIENZA": return "_CONVENIENZA";
                case "BOX_EVIDENZA_FRESCHISSIMI": return "_EVIDENZA";
                case "BOX_ETRURIA_ESCLUSIVI": return "_ETRURIA";
                case "BOX_ETRURIA_ESCLUSIVI_EVID": return "_ETRURIA_EVID";
                case "BOX_ETRURIA_FRESCHISSIMI": return "_ETRURIA_FRESC";
                case "BOX_EXTRA_RISPARMIO": return "_ER";
                case "BOX_SOTTOCOSTO": return "_SC";
                case "BOX_WEEKEND": return "_WEEKEND";
                case "BOX_JOLLY": return "_JOLLY";
                case "BOX_SPRINT": return "_SPRINT";
                default: return "";
            }
        }

        private static string Euro(decimal valore, bool etruria) =>
            etruria ? FamilaRegole.Prezzo(valore) + "€" : "€ " + FamilaRegole.Prezzo(valore);

        private static string Car(string stile, string testo) => $"<{stile}>{testo}</{stile}>";

        private static decimal? NumeroCampo(Dictionary<string, object> rec, string chiave) =>
            FamilaRegole.Numero(rec.TryGetValue(chiave, out object v) ? v : null);

        /// <summary>
        /// I campi compilati del record per il suo box. Ogni etichetta che la meccanica non usa, o che
        /// resterebbe senza dato, si toglie: un pezzo vuoto toglie tutta la sua etichetta.
        /// </summary>
        internal static void CompilaCampi(CompiledFieldInterpreter interprete, Dictionary<string, object> rec, string codiceBox)
        {
            string suf = SuffissoStili(codiceBox);
            bool etruria = MeccanicheEtruria.Contains(codiceBox);
            bool senzaPrezzo = codiceBox == "BOX_JOLLY" || codiceBox == "BOX_SPRINT";
            bool fid = codiceBox == "BOX_FID" || codiceBox == "BOX_PUNTI";
            bool bancoTaglio = FamilaRegole.BancoTaglio(Campo(rec, FamilaRegole.ColUnitaVendita), Campo(rec, FamilaRegole.ColDsArea));
            decimal divisore = bancoTaglio ? 10m : 1m;

            decimal? promo = NumeroCampo(rec, FamilaRegole.ColPrezzoPromo);
            decimal? continuo = NumeroCampo(rec, FamilaRegole.ColPrezzoContinuo);
            int? sconto = FamilaRegole.PercentualeIntera(Campo(rec, FamilaRegole.ColAzionePubblico));
            if (codiceBox == "BOX_LINEA")
            {
                int? percLinea = FamilaRegole.Numero(Campo(rec, FamilaRegole.CampoLineaPercentuale)) is decimal pl ? (int?)(int)pl : null;
                sconto = sconto ?? percLinea;
            }

            // Stili.
            string stilePrezzoPromo = "PREZZO_PROMO" + suf;
            string stileContinuo = "PREZZO_CONTINUO" + suf;
            string stileKgl = fid ? "PREZZO_PROMO_KGL" : "PREZZO_PROMO_KGL" + suf;
            string stileSconto;
            switch (codiceBox)
            {
                case "BOX_CONVENIENZA": stileSconto = "SCONTO_CONVENIENZA"; break;
                case "BOX_EVIDENZA_FRESCHISSIMI": stileSconto = "SCONTO_EVIDENZA"; break;
                case "BOX_SOTTOCOSTO": stileSconto = "SCONTO_SC"; break;
                case "BOX_WEEKEND": stileSconto = "SCONTO_WEEKEND"; break;
                case "BOX_EXTRA_RISPARMIO": stileSconto = "SCONTO_ER"; break;
                default: stileSconto = "SCONTO"; break;
            }
            string sufDescr = fid ? "" : suf;

            // Nelle meccaniche con il prezzo barrato il prezzo precedente sta nel gruppo
            // gruppo_prezzo_continuo, e l'etichetta che si toglie e' quella.
            bool barrato = codiceBox == "BOX_WEEKEND" || codiceBox == "BOX_EXTRA_RISPARMIO";
            string etichettaContinuo = barrato ? "gruppo_prezzo_continuo" : "prezzo_continuo";
            string etichettaSconto = codiceBox == "BOX_SOTTOCOSTO" ? "txt_sconto" : "box_sconto";

            // ----- Prezzo promo -----
            if (senzaPrezzo || promo == null)
            {
                interprete.removeCompiledField("prezzo_promo");
                if (senzaPrezzo) interprete.removeCompiledField("gruppo_prezzo");
            }
            else
            {
                interprete.assignCompiledField("prezzo_promo", stilePrezzoPromo, Euro(promo.Value / divisore, etruria));
            }

            // ----- Bollino e prezzo precedente: vanno sempre insieme -----
            bool conBollino = !senzaPrezzo && promo != null && sconto != null && MeccanicheConBollino.Contains(codiceBox);
            bool continuoValido = continuo != null && continuo.Value > 0 && continuo.Value != promo;
            if (conBollino && continuoValido)
            {
                string segno = (codiceBox == "BOX_SOTTOCOSTO" || barrato) ? "-" : "";
                interprete.assignCompiledField("txt_sconto", stileSconto, segno + sconto.Value + "%");

                decimal precedente = continuo.Value / divisore;
                string testoContinuo = barrato
                    ? Euro(precedente, false)
                    : etruria ? "anzichè " + Euro(precedente, true) : "invece di " + Euro(precedente, false);
                interprete.assignCompiledField("prezzo_continuo", "", Car(stileContinuo, testoContinuo));
            }
            else
            {
                interprete.removeCompiledField(etichettaSconto);
                interprete.removeCompiledField("txt_sconto");
                interprete.removeCompiledField(etichettaContinuo);
                interprete.removeCompiledField("prezzo_continuo");
            }
            bool scontoUscito = conBollino && continuoValido;

            // ----- OFFERTA / RISERVATO + carta -----
            if (!(MeccanicheOfferta.Contains(codiceBox) && !scontoUscito))
                interprete.removeCompiledField("offerta");
            if (!fid)
            {
                interprete.removeCompiledField("riservato");
                interprete.removeCompiledField("carta");
            }

            // ----- Prezzo al kg / lt -----
            string kgl = senzaPrezzo ? "" : TestoKgl(rec, promo, bancoTaglio);
            if (kgl == "")
                interprete.removeCompiledField("prezzo_promo_kgl");
            else
                interprete.assignCompiledField("prezzo_promo_kgl", "", Car(stileKgl, kgl));

            // ----- Descrizione: titolo, brand, tipo e formato, il formato sull'ultima riga -----
            string descrizione = ComponiDescrizione(rec, sufDescr);
            if (codiceBox == "BOX_ETRURIA_FRESCHISSIMI" && bancoTaglio)
                descrizione += Car("DESCRIZIONE_ETTO_ETRURIA_FRESC", "\nPrezzo all'etto");
            interprete.assignCompiledField("descrizione", "", descrizione);

            // ----- Pezzi propri della meccanica -----
            switch (codiceBox)
            {
                case "BOX_LINEA":
                    {
                        string nome = Campo(rec, FamilaRegole.CampoLineaNome);
                        if (sconto == null)
                        {
                            interprete.removeCompiledField("testo_linea");
                        }
                        else
                        {
                            string testo = (nome != "" ? Car("DESCRIZIONE_LINEA", nome) + "\n" : "")
                                           + Car("SCONTO_LINEA", "Sconto " + sconto.Value + "% alla cassa");
                            interprete.assignCompiledField("testo_linea", "", testo);
                        }
                        interprete.assignCompiledField("esempio", "DESCRIZIONE_ESEMPIO", "Un Esempio:");
                        break;
                    }
                case "BOX_SOTTOCOSTO":
                    {
                        string pezzi = Campo(rec, FamilaRegole.CampoPezziDisponibili);
                        if (pezzi == "")
                            interprete.removeCompiledField("pezzi_disponibili");
                        else
                            interprete.assignCompiledField("pezzi_disponibili", "N_PEZZI_SC", "n°pezzi* " + pezzi);
                        if (scontoUscito)
                            interprete.removeCompiledField("scritta_sottocosto");
                        else
                            interprete.assignCompiledField("scritta_sottocosto", "SOTTOCOSTO", "SOTTO COSTO");
                        break;
                    }
                case "BOX_WEEKEND":
                    {
                        string data = Campo(rec, FamilaRegole.CampoDataWeekend);
                        if (data == "")
                            interprete.removeCompiledField("data");
                        else
                            interprete.assignCompiledField("data", "DATA_WEEKEND", data);
                        interprete.assignCompiledField("testata_scritta", "TESTATA_WEEKEND", "PROMO WEEKEND");
                        break;
                    }
                case "BOX_PUNTI":
                    {
                        string punti = Campo(rec, FamilaRegole.CampoPuntiScalare);
                        decimal? prezzoPunti = NumeroCampo(rec, FamilaRegole.CampoPrezzoPunti);
                        if (punti == "" || prezzoPunti == null)
                        {
                            foreach (string l in new[] { "oppure", "prezzo_punti", "txt_punti", "scritta_punti" })
                                interprete.removeCompiledField(l);
                        }
                        else
                        {
                            interprete.assignCompiledField("prezzo_punti", "PREZZO_PUNTI", Euro(prezzoPunti.Value, false));
                            interprete.assignCompiledField("txt_punti", "PUNTI", punti);
                        }
                        break;
                    }
                case "BOX_JOLLY":
                    {
                        string punti = Campo(rec, FamilaRegole.ColPuntiJolly);
                        if (punti == "")
                            interprete.removeCompiledField("txt_punti_jolly");
                        else
                            interprete.assignCompiledField("txt_punti_jolly", "PUNTI_JOLLY", "+" + punti);
                        break;
                    }
                case "BOX_SPRINT":
                    {
                        string punti = Campo(rec, FamilaRegole.ColPuntiJolly);
                        if (punti == "")
                        {
                            interprete.removeCompiledField("txt_punti_sprint");
                        }
                        else
                        {
                            interprete.assignCompiledField("txt_punti_sprint", "PUNTI_SPRINT", punti);
                            bool uno = FamilaRegole.Numero(punti) == 1m;
                            interprete.assignCompiledField("bollino", "BOLLINO_SPRINT", uno ? "PUNTO" : "PUNTI");
                        }
                        break;
                    }
                case "BOX_ETRURIA_FRESCHISSIMI":
                    {
                        string da = Campo(rec, FamilaRegole.CampoConsigliatoDa);
                        if (da == "") da = Campo(rec, "Descrizioni.Extra");
                        string negozio = Campo(rec, FamilaRegole.CampoConsigliatoNegozio);
                        if (da == "")
                        {
                            interprete.removeCompiledField("testata");
                            interprete.removeCompiledField("testata_scritta");
                            interprete.removeCompiledField("testata_negozio");
                        }
                        else
                        {
                            interprete.assignCompiledField("testata_scritta", "TESTATA_ETRURIA", "Consigliato da " + da);
                            if (negozio == "")
                                interprete.removeCompiledField("testata_negozio");
                            else
                                interprete.assignCompiledField("testata_negozio", "TESTATA_NEGOZIO_ETRURIA", negozio);
                        }
                        TestoDescrittivo(interprete, rec, "TESTO_ETRURIA_FRESC");
                        break;
                    }
                case "BOX_ETRURIA_ESCLUSIVI":
                    TestoDescrittivo(interprete, rec, "TESTO_ETRURIA");
                    break;
                case "BOX_ETRURIA_ESCLUSIVI_EVID":
                    TestoDescrittivo(interprete, rec, "TESTO_ETRURIA_EVID");
                    break;
                case "BOX_2x1":
                    interprete.assignCompiledField("prezzo_info_pezzi", "", Car("INFO_PEZZI_NUMERO", "2") + Car("INFO_PEZZI", " PEZZI"));
                    break;
            }
        }

        private static void TestoDescrittivo(CompiledFieldInterpreter interprete, Dictionary<string, object> rec, string stile)
        {
            string testo = Campo(rec, FamilaRegole.CampoTestoDescrittivo);
            if (testo == "")
                interprete.removeCompiledField("testo_descrittivo");
            else
                interprete.assignCompiledField("testo_descrittivo", stile, testo);
        }

        /// <summary>
        /// La riga del prezzo al kg o al litro. Vuota (l'etichetta si toglie) per i prodotti a pezzo
        /// (Contenuto PZ), per la cura casa e persona (aree 44 e 46), e quando il prezzo non c'e' e non si
        /// puo' ricavare: mai "€ 0,00".
        /// - Um RP PZ e Contenuto KG o LT: "al kg € PKgLt" / "al lt € PKgLt"; senza PKgLt si ricava da
        ///   Pubblico Offerta / Peso; con Contenuto GR o ML (errore di lista) PKgLt / 1000.
        /// - Um RP KG al banco taglio: "Prezzo all'etto" e "al kg € …"; fuori dal banco solo "al kg".
        /// </summary>
        internal static string TestoKgl(Dictionary<string, object> rec, decimal? promo, bool bancoTaglio)
        {
            string area = Campo(rec, FamilaRegole.ColArea);
            if (area == "44" || area == "46") return "";

            string contenuto = Campo(rec, GLOBAL_VARIABLES.keyDescrUm).ToUpperInvariant();
            string unitaVendita = Campo(rec, FamilaRegole.ColUnitaVendita).ToUpperInvariant();
            decimal? kgl = NumeroCampo(rec, FamilaRegole.ColPrezzoKgl);
            if (kgl != null && kgl.Value <= 0) kgl = null;

            if (unitaVendita == "KG")
            {
                if (!bancoTaglio) return "al kg";
                decimal? alKg = kgl ?? promo;
                return alKg == null || alKg.Value <= 0 ? "Prezzo all'etto" : "Prezzo all'etto\nal kg " + Euro(alKg.Value, false);
            }

            string unita;
            switch (contenuto)
            {
                case "KG": unita = "kg"; break;
                case "LT": unita = "lt"; break;
                case "GR": unita = "kg"; if (kgl != null) kgl = kgl / 1000m; break;
                case "ML": unita = "lt"; if (kgl != null) kgl = kgl / 1000m; break;
                default: return "";
            }

            if (kgl == null && promo != null && (contenuto == "KG" || contenuto == "LT"))
            {
                decimal? peso = NumeroCampo(rec, GLOBAL_VARIABLES.keyDescrPeso);
                if (peso != null && peso.Value > 0) kgl = promo.Value / peso.Value;
            }

            if (kgl == null || Math.Round(kgl.Value, 2, MidpointRounding.AwayFromZero) <= 0) return "";
            return "al " + unita + " " + Euro(kgl.Value, false);
        }

        /// Le quattro descrizioni con i loro stili di carattere; il formato (Descrizione4) va a capo.
        private static string ComponiDescrizione(Dictionary<string, object> rec, string suffisso)
        {
            string[] stili = { "DESCRIZIONE_TITOLO", "DESCRIZIONE_BRAND", "DESCRIZIONE_TIPO", "DESCRIZIONE_GRAMMATURA" };
            var sb = new StringBuilder();
            for (int n = 1; n <= 4; n++)
            {
                string d = LeggiDescrizione(rec, n).Replace("<br>", "\n").Replace("$br", "\n");
                if (d.Trim() == "") continue;
                if (sb.Length > 0)
                {
                    if (n == 4)
                        d = "\n" + d.TrimStart();
                    else if (!d.StartsWith(" ") && !d.StartsWith("\n"))
                        d = " " + d;
                }
                sb.Append(Car(stili[n - 1] + suffisso, d));
            }
            return sb.ToString();
        }

        public TracciatoResultKit esportaPoP(List<FicoContextField> promoContext, List<FicoContextField> tracciatoContext, List<ArticoloInKit> tracciato, FicoRuntimeKit kit, string pathNamingConvention, string pathACPV, string pathTipiDiExport, string pathOrdinamentoLista, string pathMeccaniche, string pathLoghiBolli, string pathFormati, string pathMappaStili, FicoCombinazioneKitReadMode readMode)
        {
            throw new NotImplementedException();
        }

        public string getAlterazioniTracciatoFromIndd(List<Dictionary<string, object>> gruppo, Dictionary<string, object> articoloIndd)
        {
            throw new NotImplementedException();
        }

        public string eseguiAutoSelezioneGruppo(List<Dictionary<string, object>> gruppo, List<Dictionary<string, object>> ghost)
        {
            // ============================================================
            // Selezione primaria/secondaria del gruppo per il menabò.
            //   REGOLA FAMILA: la PRIMARIA è il PRIMO articolo del gruppo che
            //   ha una FOTO ESISTENTE (dato vero già presente sul record,
            //   letto da keyHasFoto). Così non si elegge come rappresentante
            //   una referenza senza foto, che a valle farebbe scattare il
            //   fallback "no_imag.png" dell'impaginazione.
            //   Fallback: se NESSUN articolo del gruppo ha foto, la primaria
            //   resta il primo elemento (il gruppo deve comunque avere un
            //   rappresentante).
            // ============================================================
            var pilota = gruppo.FirstOrDefault(HaFoto) ?? gruppo.FirstOrDefault();

            if (pilota != null)
            {
                if (gruppo.Count == 2)
                {
                    // La secondaria è l'ALTRO elemento del gruppo: ora che il
                    // pilota può non essere gruppo[0], va individuato per differenza
                    // così non si marca due volte lo stesso record.
                    var secondario = ReferenceEquals(gruppo[0], pilota) ? gruppo[1] : gruppo[0];
                    secondario[GLOBAL_VARIABLES.keyXMLSelezione] = (Byte)TipoSelezioneMenabo.Secondaria;
                }

                pilota[GLOBAL_VARIABLES.keyXMLSelezione] = (Byte)TipoSelezioneMenabo.Primaria;
            }


            string result = JsonConvert.SerializeObject(gruppo);

            return result;
        }

        // ================================================================
        // Helper — la referenza ha una foto esistente?
        //   Il dato vero (foto presente sì/no) arriva già sul record da
        //   importaTracciato ed è veicolato da GLOBAL_VARIABLES.keyHasFoto.
        //   Lettura difensiva: chiave assente / null / non booleana -> false.
        // ================================================================
        private static bool HaFoto(Dictionary<string, object> rec)
        {
            string val = (rec.ContainsKey(GLOBAL_VARIABLES.keyHasFoto) && rec[GLOBAL_VARIABLES.keyHasFoto] != null)
                ? rec[GLOBAL_VARIABLES.keyHasFoto].ToString()
                : "false";
            return Boolean.TryParse(val, out bool b) && b;
        }

        public List<List<Dictionary<string, object>>> eseguiAutoSelezioneGruppoMassiva(List<List<Dictionary<string, object>>> gruppo, List<Dictionary<string, object>> ghost)
        {
            //Console.WriteLine(".eseguiAutoSelezioneGruppoMassiva 2 " + gruppo.Count);
            int inx = 0;
            foreach (var gruppoSingolo in gruppo)
            {
                try
                {
                    string resGruppo = eseguiAutoSelezioneGruppo(gruppoSingolo, ghost);
                    List<Dictionary<string, object>> resultExtDict = JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(resGruppo);
                    foreach (var el in resultExtDict)
                    {
                        var refSingola = gruppoSingolo.FirstOrDefault(g => g[GLOBAL_VARIABLES_FICO.keyRefCodice].ToString() == el[GLOBAL_VARIABLES_FICO.keyRefCodice].ToString());
                        if (el.ContainsKey(GLOBAL_VARIABLES.keyXMLSelezione))
                        {
                            refSingola[GLOBAL_VARIABLES.keyXMLSelezione] = Byte.Parse(el[GLOBAL_VARIABLES.keyXMLSelezione].ToString());
                        }
                        else
                        {
                            refSingola[GLOBAL_VARIABLES.keyXMLSelezione] = (Byte)TipoSelezioneMenabo.None;
                        }
                    }
                }
                    catch (Exception ex)
                    {
                    Console.WriteLine("AgLib eseguiAutoSelezioneGruppoMassiva # INDEX " + inx + " -> " + ex.ToString());
                }

            inx++;

            }

            return gruppo;
        }

        public AnalisiConfrontoResponse confrontaListe(AnalisiConfrontoTracciatoDetails primario, AnalisiConfrontoTracciatoDetails secondario, bool controlloVersione, Dictionary<string, string> reqParams)
        {
            throw new NotImplementedException();
        }

        public string confrontaListatoVolantino(List<Dictionary<string, object>> primario, Dictionary<string, string> reqParams)
        {
            throw new NotImplementedException();
        }

        public string ordinaLista(List<Dictionary<string, object>> listRecs, string pathOrdinamentoLista)
        {
            return JsonConvert.SerializeObject(listRecs);
        }

        public AnalisiPorpagazioneResult analizzaPropagazionePerCambioMeta(AnalisiPorpagazione analisiAzione, List<CambioMetaRecordTracciatoAzione> azione)
        {
            throw new NotImplementedException();
        }

        public AnalisiPorpagazioneResult analizzaPropagazionePerModificaCampiOfferta(AnalisiPorpagazione analisiAzione, RevisioneCampiOffertaFromIndd azione)
        {
            throw new NotImplementedException();
        }

        public AnalisiPorpagazioneResult analizzaPropagazionePerRevisione(AnalisiPorpagazione analisiAzione, RevisioneDescrizione azione)
        {
            throw new NotImplementedException();
        }

        public List<q_records_per_getListaRevisione> specificaInOutVol(List<q_records_per_getListaRevisione> tracciatoSingoli, List<q_records_per_getListaRevisione> listaOrigine)
        {
            // Il campo core, o tipo_offerta per le liste importate prima del campo. Una referenza
            // senza il suo record nella lista d'origine resta in volantino, come prima.
            return StatoVolantino.CalcolaInVolRevisione(
                tracciatoSingoli,
                listaOrigine,
                r => StatoVolantino.InVolantino(r, RegolaPrecedenteInVolantino),
                inVolSeManca: true);
        }

        /// Lo stato in volantino da tipo_offerta: fuori le referenze "SS", uguale esatto come
        /// esportaVolantino prima del campo core; ora decide il campo all'importazione e vale per
        /// le liste importate prima.
        internal static bool InVolantinoDaTipoOfferta(object tipoOfferta)
        {
            return (tipoOfferta?.ToString() ?? "") != "SS";
        }

        /// La regola precedente al campo core, sul record: tipo_offerta, se c'e', e la nota
        /// "fuori volantino" (guida, regola 0). La nota vale se e' quella del canale (note_canale,
        /// scritta dall'importazione); per le liste importate prima si legge la nota della lista.
        internal static bool RegolaPrecedenteInVolantino(IDictionary<string, object> record)
        {
            if (!InVolantinoDaTipoOfferta(record.TryGetValue("tipo_offerta", out object tipoOfferta) ? tipoOfferta : null))
                return false;
            string nota = record.TryGetValue(FamilaRegole.CampoNotaCanale, out object notaCanale)
                ? notaCanale?.ToString()
                : (record.TryGetValue(FamilaRegole.ColNote, out object notaLista) ? notaLista?.ToString() : null);
            return !FamilaRegole.NotaFuoriVolantino(nota);
        }

        public List<colonnaReportImportazione> getColonneReportImportaziones()
        {
            throw new NotImplementedException();
        }

        public string callbackNamingConventionDynamicField(string campo, Dictionary<string, object> rec, List<FicoCombinazioniKitDeclinazioneProprieta> propsDeclinazione)
        {
           return "";
        }

        public List<Dictionary<string, object>> elaboraTracciatiRecords(List<Dictionary<string, object>> records, FicoRuntimeKit kit, string pathACPV)
        {
            // Wrapper pubblico (punto d'ingresso dall'esterno, con solo il path ACPV):
            // carica l'ACPV, ricava la sigla dell'area del kit (per guidID) e delega
            // il raggruppamento a elaboraTracciatiRecords_do.
            DbACPV areeDB = JObject.Parse(File.ReadAllText(pathACPV)).ToObject<DbACPV>();
            Area aItem = areeDB.aree.FirstOrDefault(a => a.guidID == kit.guidArea);
            string siglaAreaKit = aItem?.sigla ?? "";
            return elaboraTracciatiRecords_do(records, kit, siglaAreaKit);
        }

        public Dictionary<string, object> elaboraRecordDaClonare(Dictionary<string, object> origin, Dictionary<string, object> chiaviEliminate, SampleKitDiDestinazioneClone sample, string codiceBox, string pathOrdinamentoLista)
        {
            throw new NotImplementedException();
        }

        public List<CambioStrutturale> GetCambioStrutturalePath()
        {
            // Coopfi ha un catalogo di 379 righe di regole SUE. Per Famila non esistono ancora:
            // restituisco una lista vuota invece di lanciare, cosi il plugin riceve "nessuna regola"
            // invece di un errore silenzioso.
            return new List<CambioStrutturale>();
        }

        public string MetaPerRevisione(List<Dictionary<string, object>> recordsGruppo, int idPromo, int idTracciato, string siglaTracciato)
        {
            return null;   // come Coopfi: Famila non usa il meta di revisione
        }

        public EsitoFirmaGarantita CheckFirmaGarantita(List<Dictionary<string, object>> recordsGruppo, string meta)
        {
            throw new NotImplementedException();
        }

        public string GetMetaPerRevisioneDaGruppiMultipli(WrapperPerGetGarante wrap)
        {
            return null;   // come Coopfi
        }

        public string GetMetaPerRevisioneDaGruppiMultipliBatch(WrapperBatchPerGetGarante batch)
        {
            return null;   // come Coopfi
        }

        public List<Dictionary<string, object>> FiltraRecordsPerConteggioRevisione(List<Dictionary<string, object>> records, string utente, string pathCustomPlugin)
        {
            return records;   // come Coopfi: nessun filtro specifico per Famila
        }

        public string CheckFirmaPluginGarantitaBatch(WrapperBatchCheckFirmaPlugin batch)
        {
            return null;   // come Coopfi
        }
    }
}