using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Istanta.Models_2;
using IstantaLib;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Istanta.Models
{
    /// <summary>I20-1106 (Lotto 2): un record del report della pulizia, come lo vede la pagina.</summary>
    public class RigaReportPulizia
    {
        public long id { get; set; }
        public string codice { get; set; } = string.Empty;
        public string codiceGruppo { get; set; } = string.Empty;
        public string descrizione { get; set; } = string.Empty;
        public string label { get; set; } = string.Empty;
        public byte versione { get; set; }
        public string tracciato { get; set; } = string.Empty;
        public string canale { get; set; } = string.Empty;
        public string area { get; set; } = string.Empty;
        public byte modalitaInserimento { get; set; }
        /// <summary>Importato a mano (modalita_inserimento 2): nel report viene prima degli altri.</summary>
        public bool manuale { get; set; }
        /// <summary>Impaginato, nel menabo' o in un gruppo impaginato: si vede, non si elimina.</summary>
        public bool impaginato { get; set; }
        public string motivoImpaginato { get; set; } = string.Empty;
        /// <summary>Le lavorazioni in cui e' impaginato, descritte con tipo (PoP o Volantino), formato e titolo.</summary>
        public List<string> lavorazioni { get; set; } = new List<string>();
        /// <summary>Il tipo di record delle regole del cliente che lo ha riconosciuto.</summary>
        public string tipo { get; set; } = string.Empty;
        /// <summary>I valori dei campi che le regole guardano, per far vedere perche' il record e' qui.</summary>
        public Dictionary<string, string> valoriRegole { get; set; } = new Dictionary<string, string>();
    }

    public class ContatoriPulizia
    {
        public int manuali { get; set; }
        public int daLista { get; set; }
        public int impaginati { get; set; }
        public int tutti { get; set; }
    }

    public class ReportPulizia
    {
        public bool esito { get; set; }
        public string error { get; set; } = string.Empty;
        public string nomeLista { get; set; } = string.Empty;
        public string label { get; set; } = string.Empty;
        public List<string> tipi { get; set; } = new List<string>();
        /// <summary>Quanti codici distinti ha la lista scelta: il confronto si fa contro questi.</summary>
        public int codiciInLista { get; set; }
        public List<RigaReportPulizia> righe { get; set; } = new List<RigaReportPulizia>();
        public ContatoriPulizia contatori { get; set; } = new ContatoriPulizia();
    }

    /// <summary>Un record della promo con cio' che serve a valutarlo: il Dato gia' letto, le etichette che Istanta gli assegna, il tracciato.</summary>
    public class RecordDaValutare
    {
        public PromoTracciatiRecord record { get; set; } = null!;
        public Dictionary<string, object>? dato { get; set; }
        public List<string> etichette { get; set; } = new List<string>();
        public string tracciato { get; set; } = string.Empty;
        /// <summary>La chiave del canale e dell'area del tracciato (PuliziaListe.ChiaveCanale/ChiaveArea): guid se c'e', altrimenti nome.</summary>
        public string? chiaveCanale { get; set; }
        public string? chiaveArea { get; set; }
        public string canale { get; set; } = string.Empty;
        public string area { get; set; } = string.Empty;
    }

    /// <summary>
    /// I codici della lista scelta, per sezione (canale e area) e tutti insieme. Un record si
    /// confronta con la sezione del suo canale e della sua area, che e' il tracciato che
    /// l'importazione crea per quella combinazione; se la lista non ha quella sezione, con l'intera
    /// lista: cosi' una lista che non copre una combinazione non fa segnalare tutti i suoi record.
    /// </summary>
    public class CodiciLista
    {
        public HashSet<string> tutti { get; } = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        public Dictionary<string, HashSet<string>> perCombinazione { get; } = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);

        public CodiciLista()
        {
        }

        /// <summary>Una lista senza sezioni: tutti i codici valgono per ogni canale e area.</summary>
        public CodiciLista(IEnumerable<string?> codici)
        {
            foreach (var codice in codici)
            {
                Aggiungi(null, null, codice);
            }
        }

        public static string Chiave(string? guidCanale, string? guidArea)
        {
            return (guidCanale ?? string.Empty).Trim() + "|" + (guidArea ?? string.Empty).Trim();
        }

        public void Aggiungi(string? guidCanale, string? guidArea, string? codice)
        {
            string pulito = PuliziaListe.NormalizzaCodice(codice);
            if (pulito.Length == 0)
            {
                return;
            }
            tutti.Add(pulito);
            if (guidCanale == null && guidArea == null)
            {
                return;
            }
            string chiave = Chiave(guidCanale, guidArea);
            if (!perCombinazione.TryGetValue(chiave, out var sezione))
            {
                sezione = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                perCombinazione[chiave] = sezione;
            }
            sezione.Add(pulito);
        }

        public bool HaSezione(string? guidCanale, string? guidArea)
        {
            return perCombinazione.ContainsKey(Chiave(guidCanale, guidArea));
        }

        public bool InLista(string? guidCanale, string? guidArea, string? codice)
        {
            string pulito = PuliziaListe.NormalizzaCodice(codice);
            if (perCombinazione.TryGetValue(Chiave(guidCanale, guidArea), out var sezione))
            {
                return sezione.Contains(pulito);
            }
            return tutti.Contains(pulito);
        }
    }

    public class PianoEliminazione
    {
        public List<long> daEliminare { get; } = new List<long>();
        public List<SegnalazioneRipristino> saltati { get; } = new List<SegnalazioneRipristino>();
    }

    /// <summary>Perche' un record non si puo' eliminare: il motivo per l'avviso e le lavorazioni in cui sta.</summary>
    public class Impaginazione
    {
        public string motivo { get; set; } = string.Empty;
        public List<string> lavorazioni { get; set; } = new List<string>();
    }

    public class EliminazionePuliziaRisposta
    {
        public bool esito { get; set; }
        public string error { get; set; } = string.Empty;
        public int eliminati { get; set; }
        public List<SegnalazioneRipristino> saltati { get; set; } = new List<SegnalazioneRipristino>();
        public int idBackup { get; set; }
    }

    /// <summary>
    /// I20-1106 (Lotto 2): la pulizia delle liste, senza database. Il controller legge record,
    /// lista, lavorazioni e regole e li passa qui; qui si decide quali record vanno nel report,
    /// come si ordinano e quali si possono eliminare. Le regole dei tipi di record usano il formato
    /// e gli operatori delle etichette (MenaboController.Etichettatura), riportati qui per i soli
    /// campi del record: un campo mancante vale "", come la'.
    /// </summary>
    public static class PuliziaListe
    {
        public const string ORIGINE_BACKUP = "Pulizia liste";

        /// <summary>I primi due sono prefissi: seguono le lavorazioni, descritte da DescriviLavorazione.</summary>
        public const string MOTIVO_IMPAGINATO = "impaginato in";
        public const string MOTIVO_SECONDARIA_IMPAGINATA = "in un gruppo impaginato in";
        public const string MOTIVO_NEL_MENABO = "presente nel menabo'";
        public const string MOTIVO_NON_TROVATO = "non e' fra i record della promo";

        public const string PREFISSO_RECORD = "recordInTracciato.";

        /// <summary>L'origine del backup fatto prima di eliminare: dice che e' una pulizia e di quale lista.</summary>
        public static string OrigineBackup(string? nomeLista, string? label)
        {
            string lista = string.IsNullOrWhiteSpace(nomeLista) ? "lista" : nomeLista.Trim();
            return string.IsNullOrWhiteSpace(label)
                ? ORIGINE_BACKUP + ": " + lista
                : ORIGINE_BACKUP + ": " + lista + " (" + label.Trim() + ")";
        }

        /* ===== il Dato del record ===== */

        /// <summary>Il Dato del record letto come dizionario; niente se non e' json.</summary>
        public static Dictionary<string, object>? LeggiDato(string? dato)
        {
            if (string.IsNullOrWhiteSpace(dato))
            {
                return null;
            }
            try
            {
                return JsonConvert.DeserializeObject<Dictionary<string, object>>(dato);
            }
            catch
            {
                return null;
            }
        }

        /// <summary>
        /// Una copia del Dato senza le chiavi che Etichettatura aggiunge con Add: se ci fossero
        /// gia', l'etichettatura si fermerebbe su un'eccezione.
        /// </summary>
        public static Dictionary<string, object> DatoPerEtichettatura(Dictionary<string, object>? dato)
        {
            var copia = dato == null ? new Dictionary<string, object>() : new Dictionary<string, object>(dato);
            copia.Remove(GLOBAL_VARIABLES.allEtichette);
            copia.Remove(GLOBAL_VARIABLES.etichetteVisual);
            return copia;
        }

        /// <summary>
        /// Il valore di un campo del record come testo. Il campo puo' avere il prefisso
        /// "recordInTracciato." delle etichette; "Context.Promo" e "Context.Tracciato" seguiti dal
        /// nome del field leggono il contesto, in qualunque forma sia stato salvato. Un campo che
        /// non c'e' vale "".
        /// </summary>
        public static string ValoreDelCampo(Dictionary<string, object>? dato, string? campo)
        {
            if (dato == null || string.IsNullOrWhiteSpace(campo))
            {
                return string.Empty;
            }

            string chiave = NomeCampo(campo);

            foreach (string contesto in new[] { GLOBAL_VARIABLES_FICO.keyContextPromo, GLOBAL_VARIABLES_FICO.keyContextTracciato })
            {
                if (chiave.StartsWith(contesto, StringComparison.Ordinal) && chiave.Length > contesto.Length)
                {
                    string nomeField = chiave.Substring(contesto.Length).TrimStart('.');
                    return dato.TryGetValue(contesto, out var voci) ? ValoreDelContesto(voci, nomeField) : string.Empty;
                }
            }

            return dato.TryGetValue(chiave, out var valore) ? Testo(valore) : string.Empty;
        }

        /// <summary>Il campo senza il prefisso delle etichette: e' il nome con cui si mostra.</summary>
        public static string NomeCampo(string campo)
        {
            string chiave = campo.Trim();
            if (chiave.StartsWith(PREFISSO_RECORD, StringComparison.OrdinalIgnoreCase))
            {
                chiave = chiave.Substring(PREFISSO_RECORD.Length);
            }
            return chiave;
        }

        private static string ValoreDelContesto(object? voci, string nomeField)
        {
            if (voci is not IEnumerable<object> elenco)
            {
                return string.Empty;
            }

            foreach (var voce in elenco)
            {
                string? nome = null;
                string? valore = null;
                switch (voce)
                {
                    case FicoContextField f:
                        nome = f.nome_field;
                        valore = f.user_value;
                        break;
                    case IDictionary<string, object> d:
                        nome = d.TryGetValue("nome_field", out var n) ? Testo(n) : null;
                        valore = d.TryGetValue("user_value", out var u) ? Testo(u) : null;
                        break;
                    case JObject jo:
                        nome = jo["nome_field"]?.ToString();
                        valore = jo["user_value"]?.ToString();
                        break;
                }
                if (nome != null && string.Equals(nome, nomeField, StringComparison.OrdinalIgnoreCase))
                {
                    return valore ?? string.Empty;
                }
            }
            return string.Empty;
        }

        private static string Testo(object? valore)
        {
            switch (valore)
            {
                case null: return string.Empty;
                case JValue jv: return Testo(jv.Value);
                case JToken jt: return jt.ToString(Formatting.None);
                case IFormattable f: return f.ToString(null, CultureInfo.InvariantCulture);
                default: return valore.ToString() ?? string.Empty;
            }
        }

        /* ===== le regole ===== */

        /// <summary>
        /// Una regola delle etichette su un valore. Gli operatori sono quelli di Etichettatura:
        /// IN, !IN, ==, !=, &gt;, &lt;, &gt;=, &lt;=, con il prefisso S (senza spazi) e/o C
        /// (maiuscole contano). Senza C il confronto ignora le maiuscole; == e != confrontano come
        /// numeri quando entrambi i lati lo sono; i confronti d'ordine valgono solo fra numeri.
        /// INIZIA (CominciaCon) non ha prefissi.
        /// Un operatore sconosciuto non e' mai soddisfatto.
        /// </summary>
        public static bool RegolaSoddisfatta(string? valore, RegolaComparazioneEtichetta regola)
        {
            if (regola.Operatore == CominciaCon.Operatore)
            {
                return CominciaCon.Vera(valore, regola.Value);
            }

            string v = (valore ?? string.Empty).Replace(",", ".");
            string atteso = (regola.Value ?? string.Empty).Replace(",", ".");
            string op = (regola.Operatore ?? string.Empty).Trim();

            bool senzaSpazi = op.StartsWith("S", StringComparison.Ordinal);
            if (senzaSpazi)
            {
                op = op.Substring(1);
            }
            bool conMaiuscole = op.StartsWith("C", StringComparison.Ordinal);
            if (conMaiuscole)
            {
                op = op.Substring(1);
            }

            if (senzaSpazi)
            {
                v = v.Replace(" ", string.Empty);
                atteso = atteso.Replace(" ", string.Empty);
            }
            if (!conMaiuscole)
            {
                v = v.ToLowerInvariant();
                atteso = atteso.ToLowerInvariant();
            }

            switch (op)
            {
                case "IN": return v.Contains(atteso, StringComparison.Ordinal);
                case "!IN": return !v.Contains(atteso, StringComparison.Ordinal);
                case "==": return Uguali(v, atteso);
                case "!=": return !Uguali(v, atteso);
                case ">": return Numeri(v, atteso, out var a1, out var b1) && a1 > b1;
                case "<": return Numeri(v, atteso, out var a2, out var b2) && a2 < b2;
                case ">=": return Numeri(v, atteso, out var a3, out var b3) && a3 >= b3;
                case "<=": return Numeri(v, atteso, out var a4, out var b4) && a4 <= b4;
                default: return false;
            }
        }

        private static bool Uguali(string v, string atteso)
        {
            return Numeri(v, atteso, out var a, out var b) ? a == b : v == atteso;
        }

        private static bool Numeri(string v, string atteso, out double a, out double b)
        {
            //TASK-13e871a5: NumberStyles.Any con la cultura invariante leggeva "0,25" come 25.
            bool primo = NumeroDiRegola.TryLeggi(v, out a);
            bool secondo = NumeroDiRegola.TryLeggi(atteso, out b);
            return primo && secondo;
        }

        /// <summary>
        /// Un record corrisponde a un tipo se almeno un set di regole sui campi e' tutto vero e,
        /// se il tipo ha regole sulle etichette, anche almeno un loro set. Un tipo senza regole non
        /// riconosce nessun record: con un tipo vuoto il report prenderebbe tutto.
        /// </summary>
        public static bool TipoCorrisponde(TipoRecordPulizia tipo, Dictionary<string, object>? dato, ICollection<string>? etichette)
        {
            var setCampi = (tipo.Regole ?? new List<List<RegolaComparazioneEtichetta>>()).Where(s => s != null && s.Count > 0).ToList();
            var setEtichette = (tipo.RegoleEtichette ?? new List<List<RegolaComparazionePerEtichetta>>()).Where(s => s != null && s.Count > 0).ToList();

            if (setCampi.Count == 0 && setEtichette.Count == 0)
            {
                return false;
            }

            if (setCampi.Count > 0 && !setCampi.Any(set => set.All(r => RegolaSoddisfatta(ValoreDelCampo(dato, r.campo), r))))
            {
                return false;
            }

            if (setEtichette.Count > 0 && !setEtichette.Any(set => set.All(r => HaEtichetta(etichette, r.nomeEtichetta) == r.presente)))
            {
                return false;
            }

            return true;
        }

        private static bool HaEtichetta(ICollection<string>? etichette, string? nome)
        {
            return etichette != null && nome != null && etichette.Any(e => string.Equals(e, nome, StringComparison.OrdinalIgnoreCase));
        }

        public static TipoRecordPulizia? PrimoTipoCorrispondente(IEnumerable<TipoRecordPulizia> tipi, Dictionary<string, object>? dato, ICollection<string>? etichette)
        {
            return tipi.FirstOrDefault(t => TipoCorrisponde(t, dato, etichette));
        }

        /// <summary>I campi che le regole guardano, nell'ordine in cui compaiono, una volta sola.</summary>
        public static List<string> CampiDelleRegole(IEnumerable<TipoRecordPulizia> tipi)
        {
            var campi = new List<string>();
            foreach (var tipo in tipi)
            {
                foreach (var set in tipo.Regole ?? new List<List<RegolaComparazioneEtichetta>>())
                {
                    foreach (var regola in set ?? new List<RegolaComparazioneEtichetta>())
                    {
                        if (string.IsNullOrWhiteSpace(regola.campo))
                        {
                            continue;
                        }
                        string nome = NomeCampo(regola.campo);
                        if (!campi.Contains(nome))
                        {
                            campi.Add(nome);
                        }
                    }
                }
            }
            return campi;
        }

        /* ===== la lista e i record ===== */

        public static string NormalizzaCodice(string? codice)
        {
            return (codice ?? string.Empty).Trim();
        }

        /// <summary>I codici della lista scelta, confrontabili senza badare a spazi e maiuscole.</summary>
        public static HashSet<string> InsiemeCodici(IEnumerable<string?> codici)
        {
            var insieme = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var codice in codici)
            {
                string pulito = NormalizzaCodice(codice);
                if (pulito.Length > 0)
                {
                    insieme.Add(pulito);
                }
            }
            return insieme;
        }

        /// <summary>
        /// I codici Referenza.Codice di cio' che leggiDatoExcel restituisce: una voce per sezione
        /// della lista, con guidCanale, guidArea e i suoi Records.
        /// </summary>
        public static CodiciLista CodiciPerCombinazione(IEnumerable<Dictionary<string, object>>? liste)
        {
            var codici = new CodiciLista();
            foreach (var lista in liste ?? Enumerable.Empty<Dictionary<string, object>>())
            {
                // La chiave della sezione: il guid se c'e', altrimenti il nome, come per i tracciati.
                string? chiaveCanale = ChiaveDellaSezione(lista, GLOBAL_VARIABLES.keyCanaleGuid, GLOBAL_VARIABLES.keyCanale);
                string? chiaveArea = ChiaveDellaSezione(lista, GLOBAL_VARIABLES.keyAreaGuid, GLOBAL_VARIABLES.keyArea);
                if (!lista.TryGetValue("Records", out var records) || records == null)
                {
                    continue;
                }
                IEnumerable<object>? elenco = records as IEnumerable<object>;
                foreach (var record in elenco ?? Enumerable.Empty<object>())
                {
                    string? codice = record switch
                    {
                        JObject jo => jo[GLOBAL_VARIABLES_FICO.keyRefCodice]?.ToString(),
                        IDictionary<string, object> d => d.TryGetValue(GLOBAL_VARIABLES_FICO.keyRefCodice, out var v) ? Testo(v) : null,
                        _ => null
                    };
                    codici.Aggiungi(chiaveCanale, chiaveArea, codice);
                }
            }
            return codici;
        }

        private static string? ChiaveDellaSezione(Dictionary<string, object> lista, string chiaveGuid, string chiaveNome)
        {
            string guid = lista.TryGetValue(chiaveGuid, out var g) ? Testo(g).Trim() : string.Empty;
            if (guid.Length > 0)
            {
                return guid;
            }
            string nome = lista.TryGetValue(chiaveNome, out var n) ? Testo(n).Trim() : string.Empty;
            return nome.Length > 0 ? nome : null;
        }

        /// <summary>Tutti i codici della lista, senza sezioni.</summary>
        public static HashSet<string> CodiciDellaLista(IEnumerable<Dictionary<string, object>>? liste)
        {
            return CodiciPerCombinazione(liste).tutti;
        }

        /// <summary>
        /// La chiave con cui si riconosce il canale di un tracciato: il guid se c'e', altrimenti il
        /// nome. L'importazione scrive sempre i nomi e i guid solo quando la lista li porta
        /// (OperationsController.importaVolantino): sui dati senza guid la tendina, il filtro e le
        /// sezioni della lista si riconoscono dal nome.
        /// </summary>
        public static string ChiaveCanale(PromoTracciati? tracciato)
        {
            return Chiave(tracciato?.guidCanale, () => tracciato?.Canale);
        }

        public static string ChiaveArea(PromoTracciati? tracciato)
        {
            return Chiave(tracciato?.guidArea, () => tracciato?.Area);
        }

        private static string Chiave(string? guid, Func<string?> nome)
        {
            if (!string.IsNullOrWhiteSpace(guid))
            {
                return guid.Trim();
            }
            try
            {
                return (nome() ?? string.Empty).Trim();
            }
            catch
            {
                // Il nome si risolve dall'ACPV, che potrebbe non essere caricato.
                return string.Empty;
            }
        }

        /// <summary>I record dei tracciati del canale e/o dell'area scelti, per chiave; un filtro vuoto non filtra.</summary>
        public static List<PromoTracciatiRecord> FiltraPerCanaleArea(IEnumerable<PromoTracciatiRecord> records, string? canale, string? area)
        {
            bool perCanale = !string.IsNullOrWhiteSpace(canale);
            bool perArea = !string.IsNullOrWhiteSpace(area);
            return records
                .Where(r =>
                    (!perCanale || string.Equals(ChiaveCanale(r.IdTracciatoNavigation), canale!.Trim(), StringComparison.OrdinalIgnoreCase)) &&
                    (!perArea || string.Equals(ChiaveArea(r.IdTracciatoNavigation), area!.Trim(), StringComparison.OrdinalIgnoreCase)))
                .ToList();
        }

        public static bool Manuale(PromoTracciatiRecord r)
        {
            return r.ModalitaInserimento == (byte)ModalitaInserimento.Manuale;
        }

        /// <summary>
        /// Come una lavorazione si presenta nell'avviso: il tipo (PoP o Volantino) e il codice del
        /// formato del kit, poi il titolo. Senza formato resta "lavorazione N", senza titolo resta
        /// la sola testa.
        /// </summary>
        public static string DescriviLavorazione(TipoLavorazione? tipo, string? codiceFormato, string? titolo, int idLavorazione)
        {
            string nome = string.IsNullOrWhiteSpace(titolo) ? string.Empty : titolo.Trim();
            string testa;
            if (tipo == null)
            {
                testa = "lavorazione " + idLavorazione;
            }
            else
            {
                testa = tipo == TipoLavorazione.PoP ? "PoP" : "Volantino";
                if (!string.IsNullOrWhiteSpace(codiceFormato))
                {
                    testa += " " + codiceFormato.Trim();
                }
            }
            return nome.Length == 0 ? testa : testa + " · " + nome;
        }

        /// <summary>
        /// Quali record non si possono eliminare, con il motivo e le lavorazioni: quelli a cui una
        /// riga di lavorazione della promo e' legata, quelli il cui codice sta nel codice gruppo di
        /// una riga di lavorazione con la stessa label del suo primario (le secondarie non hanno una
        /// riga propria), e quelli riferiti dal menabo'. Il database rifiuterebbe comunque i primi e
        /// gli ultimi; le secondarie le rifiuta la lavorazione, che resterebbe con un gruppo a meta'.
        /// Le lavorazioni arrivano gia' descritte (DescriviLavorazione), per id; una che manca si
        /// presenta come "lavorazione N". Chi e' primario in una lavorazione ed e' anche secondario
        /// in un'altra conta come primario.
        /// </summary>
        public static Dictionary<long, Impaginazione> Impaginati(
            IEnumerable<PromoTracciatiRecord> records,
            IEnumerable<PromoLavorazioniRecord> righeLavorazioni,
            IDictionary<long, string?> labelDeiPrimari,
            IEnumerable<long> idNelMenabo,
            IDictionary<int, string> lavorazioni)
        {
            var elenco = records.ToList();
            var perId = elenco.ToDictionary(r => r.Id);
            var perCodice = elenco
                .Where(r => !string.IsNullOrWhiteSpace(r.Codice))
                .GroupBy(r => NormalizzaCodice(r.Codice), StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.ToList(), StringComparer.OrdinalIgnoreCase);
            var comePrimario = new Dictionary<long, List<string>>();
            var comeSecondaria = new Dictionary<long, List<string>>();

            foreach (var riga in righeLavorazioni)
            {
                string lavorazione = lavorazioni.TryGetValue(riga.IdLavorazione, out var descrizione) && !string.IsNullOrWhiteSpace(descrizione)
                    ? descrizione
                    : "lavorazione " + riga.IdLavorazione;

                if (perId.ContainsKey(riga.IdRecordTracciato))
                {
                    Aggiungi(comePrimario, riga.IdRecordTracciato, lavorazione);
                }

                labelDeiPrimari.TryGetValue(riga.IdRecordTracciato, out var labelPrimario);
                foreach (string codice in (riga.CodiceGruppo ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                {
                    if (!perCodice.TryGetValue(codice, out var stessoCodice))
                    {
                        continue;
                    }
                    foreach (var r in stessoCodice)
                    {
                        if (r.Id == riga.IdRecordTracciato)
                        {
                            continue;
                        }
                        if (labelPrimario != null && !string.Equals(r.Label, labelPrimario, StringComparison.OrdinalIgnoreCase))
                        {
                            continue;
                        }
                        Aggiungi(comeSecondaria, r.Id, lavorazione);
                    }
                }
            }

            var motivi = new Dictionary<long, Impaginazione>();
            foreach (var r in elenco)
            {
                if (comePrimario.TryGetValue(r.Id, out var primario))
                {
                    motivi[r.Id] = new Impaginazione { motivo = MOTIVO_IMPAGINATO + " " + string.Join("; ", primario), lavorazioni = primario };
                }
                else if (comeSecondaria.TryGetValue(r.Id, out var secondaria))
                {
                    motivi[r.Id] = new Impaginazione { motivo = MOTIVO_SECONDARIA_IMPAGINATA + " " + string.Join("; ", secondaria), lavorazioni = secondaria };
                }
            }

            foreach (long id in idNelMenabo)
            {
                if (perId.ContainsKey(id))
                {
                    motivi.TryAdd(id, new Impaginazione { motivo = MOTIVO_NEL_MENABO });
                }
            }

            return motivi;
        }

        private static void Aggiungi(Dictionary<long, List<string>> mappa, long id, string lavorazione)
        {
            if (!mappa.TryGetValue(id, out var elenco))
            {
                elenco = new List<string>();
                mappa[id] = elenco;
            }
            if (!elenco.Contains(lavorazione))
            {
                elenco.Add(lavorazione);
            }
        }

        /* ===== il report ===== */

        /// <summary>
        /// Entrano i record che un tipo riconosce e il cui codice non sta nella lista scelta.
        /// Manuali prima, poi per codice, poi dalla versione piu' alta.
        /// </summary>
        public static ReportPulizia ComponiReport(
            string? nomeLista,
            string? label,
            IList<TipoRecordPulizia> tipi,
            IEnumerable<RecordDaValutare> records,
            CodiciLista codici,
            IDictionary<long, Impaginazione> impaginati)
        {
            var report = new ReportPulizia
            {
                nomeLista = nomeLista ?? string.Empty,
                label = label ?? string.Empty,
                tipi = tipi.Select(t => t.Nome ?? string.Empty).ToList(),
                codiciInLista = codici.tutti.Count
            };
            var campi = CampiDelleRegole(tipi);

            foreach (var r in records)
            {
                var tipo = PrimoTipoCorrispondente(tipi, r.dato, r.etichette);
                if (tipo == null)
                {
                    continue;
                }
                if (codici.InLista(r.chiaveCanale, r.chiaveArea, r.record.Codice))
                {
                    continue;
                }

                bool bloccato = impaginati.TryGetValue(r.record.Id, out var impaginazione);
                report.righe.Add(new RigaReportPulizia
                {
                    id = r.record.Id,
                    codice = r.record.Codice ?? string.Empty,
                    codiceGruppo = r.record.CodiceGruppo ?? string.Empty,
                    descrizione = Descrizione(r.dato),
                    label = r.record.Label ?? string.Empty,
                    versione = r.record.Versione,
                    tracciato = r.tracciato ?? string.Empty,
                    canale = r.canale ?? string.Empty,
                    area = r.area ?? string.Empty,
                    modalitaInserimento = r.record.ModalitaInserimento,
                    manuale = Manuale(r.record),
                    impaginato = bloccato,
                    motivoImpaginato = bloccato ? impaginazione!.motivo : string.Empty,
                    lavorazioni = bloccato ? impaginazione!.lavorazioni.ToList() : new List<string>(),
                    tipo = tipo.Nome ?? string.Empty,
                    valoriRegole = campi.ToDictionary(c => c, c => ValoreDelCampo(r.dato, c))
                });
            }

            report.righe = report.righe
                .OrderByDescending(x => x.manuale)
                .ThenBy(x => x.codice, StringComparer.Ordinal)
                .ThenByDescending(x => x.versione)
                .ToList();
            report.contatori = Conta(report.righe);
            report.esito = true;
            return report;
        }

        private static string Descrizione(Dictionary<string, object>? dato)
        {
            foreach (string chiave in new[] { GLOBAL_VARIABLES_FICO.keyDescrizione1, "descrizione", "Descrizione" })
            {
                string valore = ValoreDelCampo(dato, chiave);
                if (valore.Length > 0)
                {
                    return valore;
                }
            }
            return string.Empty;
        }

        public static ContatoriPulizia Conta(IEnumerable<RigaReportPulizia> righe)
        {
            var elenco = righe.ToList();
            return new ContatoriPulizia
            {
                manuali = elenco.Count(r => r.manuale),
                daLista = elenco.Count(r => !r.manuale),
                impaginati = elenco.Count(r => r.impaginato),
                tutti = elenco.Count
            };
        }

        /* ===== l'eliminazione ===== */

        /// <summary>
        /// Degli id chiesti, quali si eliminano e quali no: gli impaginati restano con il motivo,
        /// e un id che non e' della promo non si tocca. Ricalcolato sul server al momento
        /// dell'eliminazione, non sul report che l'operatore ha davanti.
        /// </summary>
        public static PianoEliminazione PianificaEliminazione(IEnumerable<long> idRichiesti, IEnumerable<PromoTracciatiRecord> recordDellaPromo, IDictionary<long, Impaginazione> impaginati)
        {
            var piano = new PianoEliminazione();
            var perId = recordDellaPromo.ToDictionary(r => r.Id);

            foreach (long id in idRichiesti.Distinct())
            {
                if (!perId.TryGetValue(id, out var record))
                {
                    piano.saltati.Add(new SegnalazioneRipristino { id = id, codice = string.Empty, motivo = MOTIVO_NON_TROVATO });
                    continue;
                }
                if (impaginati.TryGetValue(id, out var impaginazione))
                {
                    piano.saltati.Add(new SegnalazioneRipristino { id = id, codice = record.Codice ?? string.Empty, motivo = impaginazione.motivo });
                    continue;
                }
                piano.daEliminare.Add(id);
            }

            return piano;
        }
    }
}
