using System;

namespace Istanta.Models
{
    /// <summary>
    /// TASK-4af966a1: l'operatore "Comincia con" delle regole delle etichette. Serve dove "Contiene" prende
    /// troppo: la Specifica materiale Catalogo "LOC..." di un catalogo locale non e' "BLOCCO".
    /// </summary>
    public static class CominciaCon
    {
        /// <summary>Il valore di Operatore nei JSON e nella tendina della pagina Etichette (etichette.js).</summary>
        public const string Operatore = "INIZIA";

        /// <summary>
        /// Se il valore comincia con il testo atteso, senza distinguere le maiuscole e senza contare gli spazi
        /// attorno. Un testo atteso vuoto non dice niente: la regola e' falsa.
        /// </summary>
        public static bool Vera(object? valore, string? atteso)
        {
            var inizio = (atteso ?? "").Trim();
            return inizio != ""
                && (valore?.ToString() ?? "").Trim().StartsWith(inizio, StringComparison.OrdinalIgnoreCase);
        }
    }
}
