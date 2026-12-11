using IstantaLib;

namespace Istanta.Utility
{
    /// TASK-141f1746: campi delle regole del CssFramework che non vengono dal record.
    ///
    /// - "statiTransizione": gli stati di transizione accesi dell'agenzia (SourceCustomPlugin), una
    ///   lista: con l'operatore IN la regola vale se lo stato e' acceso, con !IN se e' spento.
    /// - "box.codice": nella scelta del box (IdentificaCodiceBox), il box scelto dai livelli
    ///   precedenti, o il box di default se nessun livello ha ancora scelto. Serve a un livello che
    ///   sostituisce solo certi box (Edro21: BOX101 al posto di BOX1, BOX6, BOX12 e BOX41). Fuori
    ///   dalla scelta del box non ha valore e la regola non vale.
    public static class CampiSpecialiCssFramework
    {
        public const string StatiTransizione = "statiTransizione";
        public const string CodiceBox = "box.codice";

        public static bool Riconosce(string? campo)
        {
            return campo == StatiTransizione || campo == CodiceBox;
        }

        /// Il valore del campo speciale; null quando non ne ha uno (la regola allora non vale).
        public static object? Valore(string campo, string? codiceBoxInValutazione, Func<IReadOnlyList<string>> statiAttivi)
        {
            if (campo == StatiTransizione)
            {
                return new List<string>(statiAttivi() ?? Array.Empty<string>());
            }
            if (campo == CodiceBox)
            {
                return string.IsNullOrEmpty(codiceBoxInValutazione) ? null : codiceBoxInValutazione;
            }
            return null;
        }

        /// Il box gia' scelto quando si valuta un livello: quello dei livelli precedenti o, se nessuno
        /// ha ancora scelto, il default del CssFramework (il box che il record avrebbe comunque).
        public static string CodiceBoxCorrente(string? codiceScelto, string? defaultBox)
        {
            return string.IsNullOrEmpty(codiceScelto) ? (defaultBox ?? "") : codiceScelto;
        }
    }
}
