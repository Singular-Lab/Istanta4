#nullable enable
using Newtonsoft.Json.Linq;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace IstantaLib
{
    /// TASK-141f1746: gli stati di transizione di un'agenzia, cioe' gli interruttori con cui si passa
    /// da un comportamento a un altro senza un rilascio (Edro21: "nuovoFormat", il BOX101 al posto di
    /// BOX1, BOX6, BOX12 e BOX41).
    ///
    /// Stanno nel SourceCustomPlugin dell'agenzia, chiave statiTransizione: una lista di parole chiave.
    /// Uno stato e' attivo se c'e' nella lista; "[x]" accanto al nome, prima o dopo, lo spegne senza
    /// doverlo cancellare. Uno stato che non c'e' e' spento. Il CssFramework (campo "statiTransizione"
    /// delle regole) e le agenzie, in importazione e in esportazione, leggono gli stati attivi da qui.
    public static class StatiTransizione
    {
        public const string Chiave = "statiTransizione";
        public const string Spento = "[x]";

        private static readonly CacheFilePerPercorso<IReadOnlyList<string>> cache = new();

        /// Il nome di una voce della lista e se lo stato e' acceso. Voce vuota: nome vuoto, spento.
        public static (string nome, bool attivo) Interpreta(string? voce)
        {
            var testo = (voce ?? "").Trim();
            var attivo = true;

            if (testo.StartsWith(Spento, StringComparison.OrdinalIgnoreCase))
            {
                testo = testo.Substring(Spento.Length).Trim();
                attivo = false;
            }
            if (testo.EndsWith(Spento, StringComparison.OrdinalIgnoreCase))
            {
                testo = testo.Substring(0, testo.Length - Spento.Length).Trim();
                attivo = false;
            }

            return (testo, attivo && testo != "");
        }

        /// Gli stati accesi di una lista, senza doppioni (il confronto non distingue le maiuscole).
        public static IReadOnlyList<string> Attivi(IEnumerable<string?>? voci)
        {
            if (voci == null)
            {
                return Array.Empty<string>();
            }

            return voci
                .Select(Interpreta)
                .Where(v => v.attivo)
                .Select(v => v.nome)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
        }

        /// Gli stati accesi dal testo del SourceCustomPlugin. Senza la chiave, o se non e' una lista,
        /// nessuno stato e' acceso.
        public static IReadOnlyList<string> AttiviDalJson(string? json)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                return Array.Empty<string>();
            }

            if (JObject.Parse(json)[Chiave] is not JArray lista)
            {
                return Array.Empty<string>();
            }

            return Attivi(lista.Select(v => v.Type == JTokenType.String ? v.Value<string>() : null));
        }

        /// Gli stati accesi dal file SourceCustomPlugin.json, letto una volta e tenuto finche' il file
        /// non cambia. Senza file, o con un file illeggibile, nessuno stato e' acceso: il comportamento
        /// resta quello di sempre.
        public static IReadOnlyList<string> AttiviDalFile(string? percorso)
        {
            if (string.IsNullOrWhiteSpace(percorso))
            {
                return Array.Empty<string>();
            }

            return cache.Ottieni(percorso, p =>
            {
                try
                {
                    return File.Exists(p) ? AttiviDalJson(File.ReadAllText(p)) : Array.Empty<string>();
                }
                catch (Exception ex)
                {
                    Utility.Logger.Log("StatiTransizione: " + p + " illeggibile, nessuno stato attivo. " + ex.Message);
                    return Array.Empty<string>();
                }
            });
        }

        /// Se lo stato e' fra gli attivi (senza distinguere le maiuscole).
        public static bool Attivo(IEnumerable<string>? attivi, string? stato)
        {
            var nome = Interpreta(stato).nome;
            return nome != "" && attivi != null && attivi.Any(a => string.Equals(a, nome, StringComparison.OrdinalIgnoreCase));
        }
    }
}
