using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace AgenziaLib
{
    /// <summary>
    /// Le regole di Famila (Etruria Retail) che interpretano il dato della lista: tutte pure, senza
    /// file ne' InDesign, cosi' i test le provano una per una.
    ///
    /// Qui stanno solo i controlli che gli operatori delle etichette e dei livelli del CssFramework non
    /// sanno esprimere: la parola intera ("BIO" si', "BIOSCOTTO" no), il "termina con", la nota che vale
    /// solo per alcune insegne, la percentuale nella nota, il formato da Peso e Contenuto. L'importazione
    /// li scrive sul record come campi d'appoggio; la scelta della meccanica la fanno le etichette ref
    /// (SourceEtichetteRef) e i livelli del CssFramework, nell'ordine della guida.
    /// Fonte: "Guida volantino Etruria Retail" del 28/12/2026.
    /// </summary>
    public static class FamilaRegole
    {
        // ================================================================
        // Campi d'appoggio scritti dall'importazione sul record
        // ================================================================
        public const string CampoCodiceOfferta = "codice_offerta";           // Codice della lista, senza Diff.
        public const string CampoDescrizioneLista = "descrizione_lista";     // colonna Descrizione com'era in lista
        public const string CampoNotaCanale = "note_canale";                 // la nota, se vale per il canale del record
        public const string CampoDesPromo2 = "des_promo_2";                  // seconda Des. Promo, normalizzata
        public const string CampoCanaleSigla = "canale_sigla";               // sigla del canale (FAMS, FAMM, ...)
        public const string CampoSelexDescrizione = "selex_descrizione";     // "x": la Descrizione e' Selex
        public const string CampoSaperDescrizione = "saper_descrizione";     // "x": la Descrizione e' Saper di Sapori
        public const string CampoLineaNota = "linea_nota";                   // "x": la nota chiede BOX_LINEA
        public const string CampoLineaNome = "linea_nome";                   // "Linea …" da stampare
        public const string CampoLineaPercentuale = "linea_percentuale";     // percentuale di "Sconto …% alla cassa"
        public const string CampoConSconto = "con_sconto";                   // "x": Azione Pubblico ha una %
        public const string CampoBancoTaglio = "banco_taglio";               // "x": Um RP KG al banco taglio
        public const string CampoSprint = "is_sprint";                       // "x": la lista e' la lista sprint
        public const string CampoListaLabel = "lista_label";                 // la label della lista importata
        public const string CampoPuntiScalare = "punti_scalare";             // BOX_PUNTI: punti da scalare
        public const string CampoPrezzoPunti = "prezzo_punti";               // BOX_PUNTI: prezzo con i punti
        public const string CampoDataWeekend = "data_weekend";               // BOX_WEEKEND: data "DAL …"
        public const string CampoGrammaturaProposta = "grammatura_proposta"; // formato ricavato da Peso e Contenuto
        public const string CampoDsGruppoMerceologico = "ds_gruppo";         // "Ds. Gruppo" della lista

        // Campi scritti dalle azioni del Plugin (SourceCustomPlugin).
        public const string CampoMeccanicaForzata = "meccanica_forzata";     // "Cambia meccanica in": vince sulle regole
        public const string CampoPezziDisponibili = "pezzi_disponibili";     // BOX_SOTTOCOSTO, a mano
        public const string CampoConsigliatoDa = "consigliato_da";           // BOX_ETRURIA_FRESCHISSIMI, a mano
        public const string CampoConsigliatoNegozio = "consigliato_negozio"; // BOX_ETRURIA_FRESCHISSIMI, a mano
        public const string CampoTestoDescrittivo = "testo_descrittivo";     // meccaniche ETRURIA, a mano

        // Colonne della lista, come le chiama l'addestramento di Famila.
        public const string ColTipoOfferta = "tipo_offerta";
        public const string ColAzionePubblico = "txt_sconto";
        public const string ColPrezzoPromo = "prezzo_promo";
        public const string ColPrezzoContinuo = "prezzo_continuo";
        public const string ColPrezzoKgl = "prezzo_promo_kgl";
        public const string ColUnitaVendita = "unita_vendita";   // Um RP
        public const string ColArea = "codice_area";             // reparto: 40..60
        public const string ColDsArea = "descrizione_area";
        public const string ColNote = "note";
        public const string ColDesPromo2 = "Descrizione_depliant"; // Des. Promo, seconda colonna
        public const string ColPuntiJolly = "N_Punti";             // P Jolly (e i punti della lista sprint)
        public const string ColInizioPromo = "inizio_promo";
        public const string ColVariante = "codice_variante";       // Diff.

        public const string LabelSprint = "sprint";

        /// Le 17 meccaniche di Famila e Famila Market, nell'ordine della guida.
        public static readonly string[] Meccaniche =
        {
            "BOX_STD", "BOX_FID", "BOX_SELEX", "BOX_SELEX_SAPER", "BOX_LINEA", "BOX_2x1",
            "BOX_CONVENIENZA", "BOX_EVIDENZA_FRESCHISSIMI", "BOX_ETRURIA_FRESCHISSIMI",
            "BOX_ETRURIA_ESCLUSIVI", "BOX_ETRURIA_ESCLUSIVI_EVID", "BOX_EXTRA_RISPARMIO",
            "BOX_SOTTOCOSTO", "BOX_WEEKEND", "BOX_PUNTI", "BOX_JOLLY", "BOX_SPRINT"
        };

        private static readonly CultureInfo It = new CultureInfo("it-IT");

        // ================================================================
        // Testo
        // ================================================================

        /// Minuscolo, senza accenti, a capo e spazi multipli ridotti a uno spazio. Come la guida confronta
        /// i testi: "maiuscole e minuscole non contano, gli accenti si ignorano".
        public static string Normalizza(string testo)
        {
            if (string.IsNullOrEmpty(testo)) return "";
            string t = testo.Replace("<br>", " ").Replace("$br", " ").Normalize(NormalizationForm.FormD);
            var sb = new StringBuilder(t.Length);
            foreach (char c in t)
            {
                if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
                sb.Append(char.IsWhiteSpace(c) ? ' ' : char.ToLowerInvariant(c));
            }
            return Regex.Replace(sb.ToString(), " {2,}", " ").Trim();
        }

        /// "parola": il testo compare come parola intera, non dentro un'altra parola. Il confine e'
        /// qualunque carattere che non sia lettera o cifra: "100GR.SELEX" contiene la parola SELEX,
        /// "LATTOS.SAPOR" non contiene la parola S.SAPO.
        public static bool ContieneParola(string testo, string parola)
        {
            string t = Normalizza(testo);
            string p = Normalizza(parola);
            if (t == "" || p == "") return false;
            int da = 0;
            while (true)
            {
                int i = t.IndexOf(p, da, StringComparison.Ordinal);
                if (i < 0) return false;
                bool primaOk = i == 0 || !char.IsLetterOrDigit(t[i - 1]);
                int fine = i + p.Length;
                bool dopoOk = fine >= t.Length || !char.IsLetterOrDigit(t[fine]);
                if (primaOk && dopoOk) return true;
                da = i + 1;
            }
        }

        /// "contiene": il testo compare in qualsiasi punto, senza maiuscole e accenti.
        public static bool Contiene(string testo, string cosa)
        {
            string c = Normalizza(cosa);
            return c != "" && Normalizza(testo).Contains(c);
        }

        /// "termina con", sul testo senza spazi finali.
        public static bool TerminaCon(string testo, params string[] finali)
        {
            string t = Normalizza(testo);
            return t != "" && finali.Any(f => f != "" && t.EndsWith(Normalizza(f), StringComparison.Ordinal));
        }

        // ================================================================
        // Nota per insegna
        // ================================================================

        private static readonly string[] FamigliaFamila = { "FAMS", "FAMM" };
        private static readonly string[] FamigliaAeO = { "AeOF", "AeOU" };

        /// Se la nota vale per il canale. 66 note distinte nominano le insegne: "store", "st" = Famila;
        /// "market", "mk", "mkt" = Famila Market; "famila", "rosse" = tutti e due i Famila;
        /// "attrazione", "attr", "att" = A&O Firenze; "urbano", "urbani", "urb" = A&O Urbano;
        /// "a&o", "express", "verdi" = tutti e due gli A&O; "bottega" = Bottega. Se c'e' la parola piu'
        /// precisa vale quella ("famila mkt" e' solo Famila Market). Una nota che non nomina insegne
        /// vale per tutti. "RADIO FAMILA" e' un'iniziativa, non un'insegna.
        public static bool NotaValePerCanale(string nota, string siglaCanale)
        {
            var canali = CanaliDellaNota(nota);
            return canali == null || canali.Contains(siglaCanale ?? "", StringComparer.OrdinalIgnoreCase);
        }

        /// I canali nominati dalla nota; null se la nota non nomina insegne (vale per tutti).
        public static HashSet<string> CanaliDellaNota(string nota)
        {
            string t = Normalizza(nota).Replace("radio famila", " ");
            if (t.Trim() == "") return null;

            bool P(params string[] parole) => parole.Any(p => ContieneParola(t, p));
            bool aeo = Regex.IsMatch(t, @"(?<![a-z0-9])a\s*&\s*o(?![a-z0-9])") || P("express", "verdi");

            var precisi = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (P("store", "st")) precisi.Add("FAMS");
            if (P("market", "mk", "mkt")) precisi.Add("FAMM");
            if (P("attrazione", "attr", "att")) precisi.Add("AeOF");
            if (P("urbano", "urbani", "urb")) precisi.Add("AeOU");
            if (P("bottega")) precisi.Add("BFS");

            var canali = new HashSet<string>(precisi, StringComparer.OrdinalIgnoreCase);
            if (P("famila", "rosse") && !FamigliaFamila.Any(precisi.Contains))
                foreach (var c in FamigliaFamila) canali.Add(c);
            if (aeo && !FamigliaAeO.Any(precisi.Contains))
                foreach (var c in FamigliaAeO) canali.Add(c);

            return canali.Count == 0 ? null : canali;
        }

        // ================================================================
        // Regole della lista per le meccaniche (i campi d'appoggio)
        // ================================================================

        /// Regola 11 (prima parte): Descrizione con la parola "SELEX", oppure che termina con "SELE",
        /// "SEL", "SLX" o "N.C" (linea Selex Natura Chiama). Le esclusioni per sotto-listino e nota
        /// stanno nell'etichetta ref SELEX.
        public static bool DescrizioneSelex(string descrizione) =>
            ContieneParola(descrizione, "SELEX") || TerminaCon(descrizione, "SELE", "SEL", "SLX", "N.C");

        /// Regola 12: Descrizione con "SAPER DI SAPORI" o la parola "S.SAPO", oppure che termina con
        /// "S.S", "S.S." o "SDS".
        public static bool DescrizioneSaperDiSapori(string descrizione) =>
            Contiene(descrizione, "SAPER DI SAPORI") || ContieneParola(descrizione, "S.SAPO")
            || TerminaCon(descrizione, "S.S", "S.S.", "SDS");

        private static readonly Regex Percentuale = new Regex(@"(\d+(?:[.,]\d+)?)\s*%", RegexOptions.Compiled);
        private static readonly Regex PercentualeTrattino = new Regex(@"\d+(?:[.,]\d+)?\s*%\s*-", RegexOptions.Compiled);

        /// Regola 8, BOX_LINEA: la nota contiene "esempio" e una percentuale, oppure "esempio" e la
        /// parola "linea" (la percentuale e' in Azione Pubblico), oppure una percentuale seguita da un
        /// trattino ("30% -"). Il solo "esempio" non basta ("Novita' una foto esempio").
        public static bool NotaLinea(string nota)
        {
            string t = Normalizza(nota);
            if (t == "") return false;
            bool esempio = t.Contains("esempio");
            return (esempio && (Percentuale.IsMatch(t) || ContieneParola(t, "linea"))) || PercentualeTrattino.IsMatch(t);
        }

        /// La prima percentuale di un testo, come numero intero per difetto ("30%" -> 30, "33,5%" -> 33).
        /// Un testo che e' solo un numero vale come percentuale: e' come l'operatore scrive lo sconto
        /// con l'azione del Plugin ("30"). Null se non c'e', o se e' zero.
        public static int? PercentualeIntera(string testo)
        {
            if (string.IsNullOrWhiteSpace(testo)) return null;
            var m = Percentuale.Match(testo);
            string numero = m.Success ? m.Groups[1].Value : testo.Trim().TrimStart('-').Trim();
            if (!m.Success && !Regex.IsMatch(numero, @"^\d+(?:[.,]\d+)?$")) return null;
            if (!NumeriSenzaCultura.TryLeggiDecimale(numero, out decimal d)) return null;
            int intero = (int)Math.Floor(d);
            return intero > 0 ? (int?)intero : null;
        }

        /// Il nome della linea dalla nota: quello che viene dopo la parola "linea", fino al primo punto,
        /// virgola o "mettere"; senza "linea", quello dopo "% -". Esempio: "sc.25% alle casse linea
        /// vitalis.mettere come esempio" -> "Linea Vitalis". Il nome va ricontrollato: in lista e'
        /// spesso abbreviato (si corregge con l'azione del Plugin).
        public static string NomeLinea(string nota)
        {
            if (string.IsNullOrWhiteSpace(nota)) return "";
            string resto = null;
            var mLinea = Regex.Match(nota, @"(?<![\p{L}\p{N}])linea(?![\p{L}\p{N}])\s*(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
            if (mLinea.Success)
            {
                resto = mLinea.Groups[1].Value;
            }
            else
            {
                var mTrattino = Regex.Match(nota, @"\d+(?:[.,]\d+)?\s*%\s*-\s*(.*)$", RegexOptions.Singleline);
                if (mTrattino.Success) resto = mTrattino.Groups[1].Value;
            }
            if (string.IsNullOrWhiteSpace(resto)) return "";

            resto = Regex.Split(resto, @"[.,;]|\bmettere\b|\besempio\b", RegexOptions.IgnoreCase)[0].Trim();
            if (resto == "") return "";
            return "Linea " + It.TextInfo.ToTitleCase(resto.ToLower(It));
        }

        private static readonly Regex Scalando = new Regex(
            @"scalando\s*(\d+)\s*punti\s*(?:€|euro|eur|e)?\s*(\d+(?:[.,]\d+)?)", RegexOptions.IgnoreCase | RegexOptions.Compiled);

        /// BOX_PUNTI: punti e prezzo dalla nota "scalando 100 punti €6.99". Null se la nota non li ha.
        public static (string punti, decimal prezzo)? PuntiDaScalare(string nota)
        {
            if (string.IsNullOrEmpty(nota)) return null;
            var m = Scalando.Match(nota);
            if (!m.Success) return null;
            if (!NumeriSenzaCultura.TryLeggiDecimale(m.Groups[2].Value, out decimal prezzo)) return null;
            return (m.Groups[1].Value, prezzo);
        }

        /// Azione Pubblico con una percentuale: e' lo sconto. "PN" e "TP" valgono senza sconto.
        public static bool ConSconto(string azionePubblico) => PercentualeIntera(azionePubblico) != null;

        /// Banco taglio: Um RP = "KG" e Ds. Area "S.L. BANCO TAGLIO". Il prezzo si stampa all'etto.
        public static bool BancoTaglio(string unitaVendita, string dsArea) =>
            string.Equals((unitaVendita ?? "").Trim(), "KG", StringComparison.OrdinalIgnoreCase)
            && Contiene(dsArea, "banco taglio");

        /// Il formato da Peso e Contenuto, quando basta la colonna Peso (circa 7 casi su 10):
        /// KG sotto 1 -> "gr", da 1 -> "kg"; LT sotto 1 -> "ml" per cura casa e persona (aree 44 e 46),
        /// "cl" per il resto (le bevande), da 1 -> "lt". Vuoto per PZ, per i prodotti a peso (Um RP KG) e senza Peso: li completa
        /// l'agenzia, e la proposta la convalida comunque l'operatore.
        public static string GrammaturaProposta(object peso, string contenuto, string unitaVendita, string codiceArea)
        {
            if (string.Equals((unitaVendita ?? "").Trim(), "KG", StringComparison.OrdinalIgnoreCase)) return "";
            decimal? p = Numero(peso);
            if (p == null || p <= 0) return "";
            string c = (contenuto ?? "").Trim().ToUpperInvariant();
            decimal v = p.Value;
            switch (c)
            {
                case "KG": return v < 1 ? "gr " + Quantita(v * 1000) : "kg " + Quantita(v);
                case "LT":
                    if (v >= 1) return "lt " + Quantita(v);
                    string area = (codiceArea ?? "").Trim();
                    return area == "44" || area == "46" ? "ml " + Quantita(v * 1000) : "cl " + Quantita(v * 100);
                default: return "";
            }
        }

        private static string Quantita(decimal v) => Math.Round(v, 3).ToString("0.###", It);

        // ================================================================
        // Numeri e prezzi
        // ================================================================

        /// Un numero dal record, in qualunque forma arrivi (stringa con virgola o punto, numero, JValue).
        public static decimal? Numero(object valore) =>
            NumeriSenzaCultura.TryLeggiDecimale(valore, out decimal r) ? (decimal?)r : null;

        /// Prezzo stampato: arrotondato al centesimo (da 0,005 in su verso l'alto), con la virgola.
        public static string Prezzo(decimal valore) =>
            Math.Round(valore, 2, MidpointRounding.AwayFromZero).ToString("0.00", It);

        /// La data di BOX_WEEKEND, "DAL 3 DICEMBRE". Una data che non si legge esce com'e' scritta.
        public static string DataWeekend(string data)
        {
            if (string.IsNullOrWhiteSpace(data)) return "";
            string[] formati = { "dd/MM/yyyy", "d/M/yyyy", "dd/MM/yyyy HH:mm:ss", "yyyy-MM-dd", "yyyy-MM-ddTHH:mm:ss", "yyyy-MM-dd HH:mm:ss" };
            if (DateTime.TryParseExact(data.Trim(), formati, CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime d)
                || DateTime.TryParse(data.Trim(), It, DateTimeStyles.None, out d))
                return "DAL " + d.Day + " " + d.ToString("MMMM", It).ToUpper(It);
            return data.Trim();
        }

        // ================================================================
        // Loghi e bolli
        // ================================================================

        /// Le sigle dei loghi del prodotto, nell'ordine della pila della guida (il primo va in basso a
        /// destra, sopra la descrizione). I pezzi che la meccanica ha gia' nel modello non si aggiungono:
        /// logo Selex in BOX_SELEX, Saper di Sapori in BOX_SELEX_SAPER, logo Etruria in
        /// BOX_ETRURIA_FRESCHISSIMI, Bollo_Convenienza (il timbro) in BOX_CONVENIENZA.
        /// "descrizione" e' la colonna Descrizione della lista, "nota" la nota che vale per il canale.
        public static List<string> Loghi(string descrizione, string nota, string codiceArea, string codiceBox)
        {
            var loghi = new List<string>();
            string d = descrizione ?? "";
            string n = nota ?? "";
            bool parmigiano = Contiene(d, "PARM") && !Contiene(d, "PARMIGIANA");

            if (Contiene(n, "100% ita") || ContieneParola(d, "ITA")) loghi.Add("Logo_Ita");                         // proposta
            if ((codiceArea ?? "").Trim() == "50") loghi.Add("Logo_Surgelati");
            if (parmigiano && (ContieneParola(d, "30M") || Contiene(d, "30 MESI") || Contiene(d, "30MESI"))) loghi.Add("Bollo_30mesi_parmigiano");
            if (parmigiano && (ContieneParola(d, "24M") || Contiene(d, "24 MESI") || Contiene(d, "24MESI"))) loghi.Add("Bollo_24mesi_parmigiano");
            if (Contiene(d, "0.0") || Contiene(d, "ZERO ALCOL") || Contiene(d, "ANALCOL") || Contiene(d, "ALCOHOL FREE")) loghi.Add("Bollo_0Alcol_verde"); // proposta
            if (ContieneParola(d, "DOP") || Contiene(d, "D.O.P")) loghi.Add("Logo_Dop");
            if (ContieneParola(d, "IGP") || Contiene(d, "I.G.P")) loghi.Add("Logo_Igp");
            if (ContieneParola(d, "SELEX") && codiceBox != "BOX_SELEX") loghi.Add("Logo_Selex");
            if (Contiene(d, "S/G") || Contiene(d, "S/GLUT") || Contiene(d, "SENZA GLUT") || Contiene(d, "S.GLUTINE") || Contiene(n, "senza glutine")) loghi.Add("Logo_SenzaGlutine");
            if (Contiene(d, "VEGAN")) loghi.Add("Logo_Vegano");                                                     // proposta
            if (Contiene(d, "LATTOS") || Contiene(d, "S/LATT") || Contiene(d, "DELATT") || Contiene(d, "ZYMIL")) loghi.Add("Bollo_SenzaLattosio"); // proposta
            if (DescrizioneSaperDiSapori(d) && codiceBox != "BOX_SELEX_SAPER") loghi.Add("Bollo_SaperDiSapori");
            if ((ContieneParola(d, "SDE") || Contiene(d, "S.D.E") || Contiene(d, "SAP.ETRURIA") || Contiene(d, "SAPOR.ETRURI")
                 || Contiene(d, "SAPORI DI ETRURIA") || Contiene(n, "sapori di etruria") || ContieneParola(n, "sde"))
                && codiceBox != "BOX_ETRURIA_FRESCHISSIMI") loghi.Add("Logo_Etruria");
            if (ContieneParola(d, "BIO") || Contiene(d, "BIOLOGIC")) loghi.Add("Logo_Bio");

            // Fuori dalla pila: si posano sulla foto, sopra la descrizione.
            if (Contiene(n, "novit")) loghi.Add("Bollo_Novita");
            if (Contiene(n, "radio")) loghi.Add("Bollo_Radio");
            // Lo sfondo del Parmigiano Reggiano: la Descrizione inizia con "PARM" e non contiene
            // "PARMIGIANA" ne' "CEST".
            if (Normalizza(d).StartsWith("parm", StringComparison.Ordinal) && !Contiene(d, "PARMIGIANA") && !Contiene(d, "CEST"))
                loghi.Add("Sfondo_parmigiano_Or");

            return loghi;
        }

        /// Se la nota toglie il prodotto dal volantino: "fuori volantino".
        public static bool NotaFuoriVolantino(string nota) => Contiene(nota, "fuori volantino");
    }
}
