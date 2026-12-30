using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Istanta.Models
{
    /// <summary>
    /// TASK-65cf0dd0: il traduttore aree/canali del cliente (SourceTraduttoreAC.json), che
    /// all'importazione di un tracciato traduce area e canale scritti dal cliente nelle sigle di
    /// Istanta. Oggi lo legge solo Edro21 (importaTracciato, dal disco a ogni importazione), ma e'
    /// del core: la pagina Aree/Canali lo mostra, lo salva e, se manca, lo crea vuoto.
    /// Il core non conosce i campi delle righe: controlla solo che sia un elenco di oggetti.
    /// </summary>
    public static class TraduttoreAreeCanali
    {
        public const string NomeFile = "SourceTraduttoreAC.json";

        public static string Percorso(string cartellaSource)
        {
            return Path.Combine(cartellaSource ?? "", NomeFile);
        }

        /// <summary>null se il testo e' un elenco JSON di oggetti, altrimenti il messaggio per l'operatore.</summary>
        public static string? Valida(string? json)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                return "Il traduttore è vuoto: scrivi un elenco JSON, anche vuoto ([]).";
            }
            JToken token;
            try
            {
                token = JToken.Parse(json);
            }
            catch (JsonException ex)
            {
                return "Il traduttore non è un JSON valido: " + ex.Message;
            }
            if (token.Type != JTokenType.Array)
            {
                return "Il traduttore deve essere un elenco JSON ([ ... ]), una riga per ogni traduzione.";
            }
            int posizione = ((JArray)token).Select((riga, i) => riga.Type == JTokenType.Object ? -1 : i + 1).FirstOrDefault(i => i > 0);
            if (posizione > 0)
            {
                return "La riga " + posizione + " del traduttore non è un oggetto JSON ({ ... }).";
            }
            return null;
        }

        /// <summary>Crea il file con un elenco vuoto; rifiuta se c'e' gia', per non perdere il contenuto.</summary>
        public static BoolResult Crea(string cartellaSource)
        {
            string percorso = Percorso(cartellaSource);
            if (File.Exists(percorso))
            {
                return new BoolResult { Esito = false, error = "Il traduttore aree/canali esiste già: ricarica la pagina per vederlo." };
            }
            try
            {
                File.WriteAllText(percorso, "[]");
                return new BoolResult { Esito = true };
            }
            catch (Exception ex)
            {
                return new BoolResult { Esito = false, error = "Non è stato possibile creare il traduttore aree/canali.", dettaglio = ex.ToString() };
            }
        }

        /// <summary>Sostituisce il file con il testo salvato; un testo non valido non tocca il file.</summary>
        public static BoolResult Salva(string cartellaSource, string? json)
        {
            string? errore = Valida(json);
            if (errore != null)
            {
                return new BoolResult { Esito = false, error = errore };
            }
            try
            {
                File.WriteAllText(Percorso(cartellaSource), json);
                return new BoolResult { Esito = true };
            }
            catch (Exception ex)
            {
                return new BoolResult { Esito = false, error = "Non è stato possibile salvare il traduttore aree/canali.", dettaglio = ex.ToString() };
            }
        }
    }
}
