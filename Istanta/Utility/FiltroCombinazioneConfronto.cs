using IstantaLib;
using Newtonsoft.Json;

namespace Istanta.Utility
{
    /// I20-1302: il filtro combinazioni della pagina Confronti.
    ///
    /// Una promo puo' avere piu' tracciati con lo stesso canale e area, distinti dal contesto del
    /// tracciato (per esempio il tema MC): l'importazione ne crea uno nuovo quando il contesto non
    /// coincide (I20-1119). Il filtro li riconosceva solo da canale e area: nella tendina comparivano
    /// due voci uguali, e qualunque si scegliesse il confronto prendeva tutti e due i tracciati.
    ///
    /// Il valore di una voce e' il guid del canale e quello dell'area, come prima, seguiti dai campi
    /// compilati del contesto, ordinati per nome: "guidCanale_guidArea_tema=MC". Un tracciato senza
    /// contesto tiene il valore di prima. La stessa combinazione con lo stesso contesto da' lo stesso
    /// valore anche su una promo diversa, e la pagina puo' proporla sull'altra promo come faceva.
    ///
    /// I campi vuoti non contano, come nel nome del tracciato che la pagina mostra
    /// (ordinamentoTracciati.campiDelContesto): due tracciati che si chiamano allo stesso modo sono
    /// una voce sola.
    public static class FiltroCombinazioneConfronto
    {
        /// Il valore della voce "Tutte le combinazioni": nessun filtro.
        public const string Tutte = "0";

        /// I campi compilati di un contesto salvato come JSON (PromoTracciati.Context). Un contesto
        /// assente, vuoto o illeggibile non ha campi.
        public static List<FicoContextField> CampiCompilati(string? contesto)
        {
            if (string.IsNullOrWhiteSpace(contesto))
            {
                return new List<FicoContextField>();
            }

            List<FicoContextField>? campi;
            try
            {
                campi = JsonConvert.DeserializeObject<List<FicoContextField>>(contesto);
            }
            catch (JsonException)
            {
                return new List<FicoContextField>();
            }

            return CampiCompilati(campi);
        }

        /// I campi con un nome e un valore non vuoto.
        public static List<FicoContextField> CampiCompilati(IEnumerable<FicoContextField>? contesto)
        {
            if (contesto == null)
            {
                return new List<FicoContextField>();
            }

            return contesto
                .Where(c => c != null && !string.IsNullOrWhiteSpace(c.nome_field) && !string.IsNullOrWhiteSpace(c.user_value))
                .ToList();
        }

        /// Il valore della voce di un tracciato.
        public static string Chiave(string? guidCanale, string? guidArea, IEnumerable<FicoContextField>? contesto)
        {
            string chiave = $"{guidCanale}_{guidArea}";

            List<string> campi = CampiCompilati(contesto)
                .Select(c => c.nome_field.Trim() + "=" + c.user_value.Trim())
                .OrderBy(c => c, StringComparer.Ordinal)
                .ToList();

            return campi.Count == 0 ? chiave : chiave + "_" + string.Join("|", campi);
        }

        public static string Chiave(string? guidCanale, string? guidArea, string? contesto)
        {
            return Chiave(guidCanale, guidArea, CampiCompilati(contesto));
        }

        /// Se un tracciato rientra nella voce scelta: stesso canale, stessa area e stesso contesto.
        /// Con "Tutte le combinazioni" rientra sempre.
        public static bool Corrisponde(string? filtro, string? guidCanale, string? guidArea, IEnumerable<FicoContextField>? contesto)
        {
            if (string.IsNullOrEmpty(filtro) || filtro == Tutte)
            {
                return true;
            }
            return filtro == Chiave(guidCanale, guidArea, contesto);
        }

        public static bool Corrisponde(string? filtro, string? guidCanale, string? guidArea, string? contesto)
        {
            return Corrisponde(filtro, guidCanale, guidArea, CampiCompilati(contesto));
        }

        /// La voce della tendina per un tracciato: il valore, il titolo "Canale_Area" e il contesto,
        /// che la pagina aggiunge al titolo ("CN_SA · tema: MC").
        public static Dictionary<string, string> Voce(string? guidCanale, string? guidArea, string? canale, string? area, string? contesto)
        {
            return new Dictionary<string, string>
            {
                { "id", Chiave(guidCanale, guidArea, contesto) },
                { "titolo", $"{canale}_{area}" },
                { "contesto", contesto ?? "" }
            };
        }

        /// Le voci una volta sola, nell'ordine dei tracciati: due tracciati con lo stesso canale, area
        /// e contesto sono la stessa scelta.
        public static List<Dictionary<string, string>> VociDistinte(IEnumerable<Dictionary<string, string>> voci)
        {
            var visti = new HashSet<string>(StringComparer.Ordinal);
            var risultato = new List<Dictionary<string, string>>();
            foreach (var voce in voci)
            {
                if (visti.Add(voce["id"]))
                {
                    risultato.Add(voce);
                }
            }
            return risultato;
        }
    }
}
