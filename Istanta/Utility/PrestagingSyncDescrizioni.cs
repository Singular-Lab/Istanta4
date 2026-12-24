using Istanta.Models;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using System.Globalization;
using System.Text;

namespace Istanta.Utility
{
    /// <summary>
    /// Configurazione della chiamata delle descrizioni per il pre-staging (sezione "PrestagingSync").
    /// La chiave va messa nella configurazione dell'installazione (in produzione istanta.env,
    /// PrestagingSync__ChiaveFirma), mai nel repository. Senza chiave la chiamata non esiste.
    /// </summary>
    public class PrestagingSyncOpzioni
    {
        /// <summary>Lunghezza minima della chiave HS256: 32 byte.</summary>
        public const int LunghezzaMinimaChiave = 32;

        /// <summary>Chiave condivisa con cui il pre-staging firma i suoi JWT (HS256).</summary>
        public string? ChiaveFirma { get; set; }

        /// <summary>Claim iss atteso nel token.</summary>
        public string Emittente { get; set; } = "prestaging";

        /// <summary>Claim aud atteso nel token.</summary>
        public string Destinatario { get; set; } = "istanta";

        /// <summary>
        /// Le descrizioni modificate negli ultimi secondi restano fuori e arrivano al giro dopo:
        /// data_ultima_ricezione si assegna prima del salvataggio, e una riga con quella data potrebbe
        /// non essere ancora scritta nel database mentre si legge.
        /// </summary>
        public int MargineSecondi { get; set; } = 5;

        public bool Configurata =>
            !string.IsNullOrEmpty(ChiaveFirma) && Encoding.UTF8.GetByteCount(ChiaveFirma) >= LunghezzaMinimaChiave;
    }

    /// <summary>Una descrizione come la riceve il pre-staging.</summary>
    public class DescrizionePrestaging
    {
        public string? codiceArticolo { get; set; }
        public string? codiceGruppo { get; set; }
        public string? area { get; set; }
        public string? canale { get; set; }
        public string? custom { get; set; }
        public string? descrizione1 { get; set; }
        public string? descrizione2 { get; set; }
        public string? descrizione3 { get; set; }
        public string? descrizione4 { get; set; }
        public string? descrizioneIndd { get; set; }
        public string? extra { get; set; }
        public decimal? peso { get; set; }
        public string? um { get; set; }
        public bool approvata { get; set; }
        public bool attiva { get; set; }

        /// <summary>
        /// data_ultima_ricezione, senza fuso orario e al microsecondo (yyyy-MM-ddTHH:mm:ss.ffffff):
        /// il pre-staging rimanda la piu' recente come "dal" della chiamata successiva.
        /// </summary>
        public string dataModifica { get; set; } = "";
    }

    /// <summary>
    /// Pre-staging: le descrizioni cambiate in produzione da una certa data in poi.
    ///
    /// Il pre-staging manda la data piu' recente ricevuta l'ultima volta e riceve, in una sola risposta,
    /// tutte le descrizioni con data_ultima_ricezione maggiore o uguale, dalla piu' vecchia alla piu'
    /// recente. Le righe con quella data tornano una seconda volta: il pre-staging le aggiorna, non le
    /// duplica. Nessuna paginazione: a regime sono poche decine di righe per giro.
    ///
    /// Le descrizioni eliminate (Revisore, "elimina revisione") non compaiono: imperfezione accettata.
    /// </summary>
    public static class PrestagingSyncDescrizioni
    {
        public const string FormatoData = "yyyy-MM-dd'T'HH:mm:ss.ffffff";

        /// <summary>
        /// Legge il parametro "dal". Si accetta solo una data senza fuso orario, come quella restituita in
        /// dataModifica: data_ultima_ricezione e' l'ora locale del server, una data con Z o con offset
        /// verrebbe convertita e sposterebbe il punto di ripresa.
        /// </summary>
        public static bool ProvaLeggiDal(string? testo, out DateTime dal)
        {
            dal = default;
            if (string.IsNullOrWhiteSpace(testo))
                return false;
            if (!DateTime.TryParse(testo.Trim(), CultureInfo.InvariantCulture, DateTimeStyles.None, out var letta))
                return false;
            if (letta.Kind != DateTimeKind.Unspecified)
                return false;
            dal = letta;
            return true;
        }

        /// <summary>
        /// Le descrizioni con data_ultima_ricezione &gt;= dal e non piu' recenti del margine, in ordine di
        /// modifica (a parita' di data, per id: solo per avere un ordine stabile).
        /// </summary>
        public static IQueryable<ArticoliDescrizioni> Filtra(
            IQueryable<ArticoliDescrizioni> descrizioni, DateTime dal, DateTime adesso, int margineSecondi)
        {
            DateTime limite = adesso.AddSeconds(-Math.Max(0, margineSecondi));
            return descrizioni
                .Where(d => d.DataUltimaRicezione >= dal && d.DataUltimaRicezione <= limite)
                .OrderBy(d => d.DataUltimaRicezione)
                .ThenBy(d => d.Id);
        }

        /// <summary>
        /// La descrizione come la riceve il pre-staging. codiceArticolo e' il codice dell'articolo per una
        /// descrizione individuale, null per una descrizione di gruppo (che porta codiceGruppo).
        /// </summary>
        public static DescrizionePrestaging Converti(ArticoliDescrizioni d, string? codiceArticolo)
        {
            return new DescrizionePrestaging
            {
                codiceArticolo = d.IdArticolo != null ? codiceArticolo : null,
                codiceGruppo = d.CodiceGruppo,
                area = d.Area,
                canale = d.Canale,
                custom = d.Custom,
                descrizione1 = d.Descrizione1,
                descrizione2 = d.Descrizione2,
                descrizione3 = d.Descrizione3,
                descrizione4 = d.Descrizione4,
                descrizioneIndd = d.DescrizioneIndd,
                extra = d.Extra,
                peso = d.Peso,
                um = d.Um,
                approvata = d.Approvata,
                attiva = d.Attiva,
                dataModifica = d.DataUltimaRicezione.ToString(FormatoData, CultureInfo.InvariantCulture)
            };
        }

        /// <summary>Parametri di validazione del JWT del pre-staging: firma HS256, emittente, destinatario, scadenza.</summary>
        public static TokenValidationParameters ParametriValidazione(PrestagingSyncOpzioni opzioni)
        {
            return new TokenValidationParameters
            {
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(opzioni.ChiaveFirma!)),
                ValidAlgorithms = new[] { SecurityAlgorithms.HmacSha256 },
                ValidateIssuer = true,
                ValidIssuer = opzioni.Emittente,
                ValidateAudience = true,
                ValidAudience = opzioni.Destinatario,
                ValidateLifetime = true,
                RequireExpirationTime = true,
                ClockSkew = TimeSpan.FromMinutes(1)
            };
        }

        /// <summary>
        /// Verifica l'header Authorization ("Bearer &lt;jwt&gt;"). Falso per header assente, token malformato,
        /// firma sbagliata, emittente o destinatario diversi, token scaduto o senza scadenza.
        /// </summary>
        public static async Task<bool> TokenValidoAsync(string? authorization, PrestagingSyncOpzioni opzioni)
        {
            if (!opzioni.Configurata || string.IsNullOrWhiteSpace(authorization))
                return false;
            const string prefisso = "Bearer ";
            if (!authorization.StartsWith(prefisso, StringComparison.OrdinalIgnoreCase))
                return false;
            string token = authorization.Substring(prefisso.Length).Trim();
            if (token.Length == 0)
                return false;

            var esito = await new JsonWebTokenHandler().ValidateTokenAsync(token, ParametriValidazione(opzioni));
            return esito.IsValid;
        }
    }
}
