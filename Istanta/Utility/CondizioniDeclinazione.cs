using System.Collections;

namespace Istanta.Utility
{
    /// TASK-ce622978: una condizione su una declinazione delle meccaniche (SourceDeclinazioneMeccaniche):
    /// un campo del record letto come nelle regole del CssFramework, con il suo operatore e il valore.
    public class CondizioneDeclinazione
    {
        public string campo { get; set; } = "";
        /// "==", "!=" (senza distinguere le maiuscole), "IN", "!IN" (contiene / non contiene: in una
        /// lista un elemento uguale, in un testo una parte).
        public string operatore { get; set; } = "==";
        public string valore { get; set; } = "";
    }

    /// TASK-ce622978: le condizioni di una declinazione delle meccaniche. Una declinazione con le sue
    /// etichette vere si assegna solo se almeno una delle sue condizioni e' vera; senza condizioni si
    /// assegna come sempre. Edro21: _mercato e le altre declinazioni del format vecchio valgono se lo
    /// stato nuovoFormat e' spento, oppure nel Lazio, oppure nei CAT Evento.
    public static class CondizioniDeclinazione
    {
        /// Vero se non ci sono condizioni o se almeno una e' vera. leggi restituisce il valore del campo,
        /// o trovato = false se il record non ce l'ha: allora quella condizione e' falsa.
        public static bool Vale(IReadOnlyList<CondizioneDeclinazione>? condizioni, Func<string, (bool trovato, object? valore)> leggi)
        {
            if (condizioni == null || condizioni.Count == 0)
            {
                return true;
            }
            foreach (var condizione in condizioni)
            {
                if (condizione == null || string.IsNullOrWhiteSpace(condizione.campo))
                {
                    continue;
                }
                var (trovato, valore) = leggi(condizione.campo);
                if (trovato && Vera(valore, condizione.operatore, condizione.valore ?? ""))
                {
                    return true;
                }
            }
            return false;
        }

        /// Una condizione sul valore gia' letto. Un operatore sconosciuto non e' mai vero.
        public static bool Vera(object? dato, string? operatore, string valore)
        {
            switch ((operatore ?? "").Trim().ToUpperInvariant())
            {
                case "==":
                    return Uguale(dato, valore);
                case "!=":
                    return !Uguale(dato, valore);
                case "IN":
                    return Contiene(dato, valore);
                case "!IN":
                    return !Contiene(dato, valore);
                default:
                    return false;
            }
        }

        private static bool Uguale(object? dato, string valore)
        {
            return string.Equals((dato?.ToString() ?? "").Trim(), valore.Trim(), StringComparison.OrdinalIgnoreCase);
        }

        private static bool Contiene(object? dato, string valore)
        {
            if (dato is IEnumerable elenco && dato is not string)
            {
                foreach (var elemento in elenco)
                {
                    if (Uguale(elemento, valore))
                    {
                        return true;
                    }
                }
                return false;
            }
            return (dato?.ToString() ?? "").IndexOf(valore.Trim(), StringComparison.OrdinalIgnoreCase) >= 0;
        }
    }
}
