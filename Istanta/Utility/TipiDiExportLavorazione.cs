using Istanta.Models;
using Istanta.Models_2;
using IstantaLib;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Istanta.Utility
{
    /// TASK-4a7463f3: i tipi di export di una lavorazione gia' avviata.
    ///
    /// All'avvio del kit i tipi di export finiscono nel Meta della lavorazione, e da li' li leggono la
    /// lista del kit (processaKit), l'export e il Plugin. Fidelity li puo' cambiare dopo: qui il Meta
    /// prende quelli nuovi e tutto il resto rimane com'era, compresi i campi che Istanta non conosce.
    ///
    /// Vale per i kit normali e per i kit maschera, che portano i tipi anche dentro maschera.
    public static class TipiDiExportLavorazione
    {
        public const string ERRORE_LAVORAZIONE_NON_TROVATA = "lavorazione_non_trovata";
        public const string ERRORE_META_SENZA_TIPI = "lavorazione_senza_tipi_di_export";

        private const string CampoTipi = "tipiDiExportInKit";
        private const string CampoMaschera = "maschera";

        /// Il motivo per cui la richiesta di Fidelity non si puo' applicare; null se va bene.
        public static string? Errore(FicoAggiornaTipiDiExportRequest? richiesta)
        {
            if (string.IsNullOrWhiteSpace(richiesta?.guidIdLavorazione))
                return "aggiornaTipiDiExport: manca la lavorazione";
            if (richiesta.tipiDiExportInKit == null || richiesta.tipiDiExportInKit.Count == 0)
                return "aggiornaTipiDiExport: serve almeno un tipo di export";
            if (richiesta.tipiDiExportInKit.Any(t => string.IsNullOrWhiteSpace(t?.tipoDiExportGuidID)))
                return "aggiornaTipiDiExport: un tipo di export non ha il suo identificativo";
            return null;
        }

        /// Scrive i tipi nel Meta di ogni riga. Le righe possono essere piu' d'una: downloadKitRuntimeFromFP
        /// ne aggiunge una con lo stesso GuidId. Un Meta che non si legge ferma tutto prima di cambiare
        /// qualcosa, cosi' chi chiama non salva a meta'.
        public static void Aggiorna(IReadOnlyCollection<PromoLavorazioni> righe, IReadOnlyCollection<TipoDiExportInKit> tipi)
        {
            var nuovi = righe.Select(riga => (riga, meta: ConTipi(riga.Meta, tipi))).ToList();
            foreach (var (riga, meta) in nuovi)
                riga.Meta = meta;
        }

        /// Il Meta con i tipi dati al posto dei suoi.
        public static string ConTipi(string? meta, IEnumerable<TipoDiExportInKit> tipi)
        {
            JObject kit = Leggi(meta) ?? throw new InvalidOperationException("aggiornaTipiDiExport: i dati della lavorazione non si leggono");
            JArray elenco = JArray.FromObject(tipi);
            kit[CampoTipi] = elenco;
            if (kit[CampoMaschera] is JObject maschera)
                maschera[CampoTipi] = elenco.DeepClone();
            return kit.ToString(Formatting.None);
        }

        /// I tipi di export attuali della lavorazione, per il Plugin. Senza lavorazione, o con un Meta da
        /// cui non si leggono, l'esito e' falso e il Plugin tiene quelli che ha.
        public static FicoTipiDiExportLavorazioneResult Componi(PromoLavorazioni? riga)
        {
            var result = new FicoTipiDiExportLavorazioneResult();
            if (riga == null)
            {
                result.error = ERRORE_LAVORAZIONE_NON_TROVATA;
                return result;
            }

            List<TipoDiExportInKit>? tipi = KitMaschera.KitDalMeta(riga.Meta)?.tipiDiExportInKit;
            if (tipi == null)
            {
                result.error = ERRORE_META_SENZA_TIPI;
                return result;
            }

            result.tipiDiExportInKit = tipi;
            result.esito = true;
            return result;
        }

        /// Il Meta come oggetto JSON; null se manca o non si legge. Le date restano il testo che erano.
        private static JObject? Leggi(string? meta)
        {
            if (string.IsNullOrWhiteSpace(meta))
                return null;
            try
            {
                using var lettore = new JsonTextReader(new StringReader(meta))
                {
                    DateParseHandling = DateParseHandling.None,
                    FloatParseHandling = FloatParseHandling.Decimal
                };
                return JToken.ReadFrom(lettore) as JObject;
            }
            catch (JsonException)
            {
                return null;
            }
        }
    }
}
