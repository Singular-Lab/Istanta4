using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Istanta.Utility
{
    /// TASK-f7eb1dd8: il link firmato dello zip di un pacchetto foto preparato dal sync.
    ///
    /// Da TASK-bd956007 exported_files esce solo con la sessione Istanta, e il link dello zip aperto
    /// direttamente (per scaricare le foto da post produrre) rispondeva 400 no_login. Il link firmato
    /// riapre quel solo file a chi ha il link, senza riaprire la cartella: la firma vale per un nome di
    /// file e scade dopo il periodo di conservazione dei pacchetti.
    ///
    /// La firma e' "scadenza.hmac": scadenza in secondi unix, hmac = HMAC-SHA256 di "nome|scadenza" con
    /// una chiave casuale tenuta in un file della cartella delle estrazioni, che e' su storage persistente
    /// e fuori da wwwroot: i link restano validi dopo un riavvio o una ricreazione del container.
    public class LinkFirmatoPacchetti
    {
        /// Il file con la chiave, nella cartella delle estrazioni. La pulizia notturna lo salta.
        public const string NomeFileChiave = ".chiave-link-pacchetti";
        /// Il parametro dell'URL con la firma.
        public const string ParametroFirma = "t";

        private const string Cartella = "/exported_files/";

        private readonly byte[] _chiave;
        private readonly int _mesiValidita;
        private readonly Func<DateTime> _adessoUtc;

        public LinkFirmatoPacchetti(byte[] chiave, int mesiValidita, Func<DateTime>? adessoUtc = null)
        {
            if (chiave == null || chiave.Length < 32)
            {
                throw new ArgumentException("La chiave dei link firmati deve avere almeno 32 byte.", nameof(chiave));
            }
            _chiave = chiave;
            _mesiValidita = mesiValidita < 1 ? 1 : mesiValidita;
            _adessoUtc = adessoUtc ?? (() => DateTime.UtcNow);
        }

        /// La chiave della cartella, creata al primo uso. Senza cartella configurata la chiave vive solo
        /// in memoria: i link valgono fino al riavvio.
        public static LinkFirmatoPacchetti DaCartella(string? cartella, int mesiValidita, Func<DateTime>? adessoUtc = null)
        {
            return new LinkFirmatoPacchetti(LeggiOCreaChiave(cartella), mesiValidita, adessoUtc);
        }

        public static byte[] LeggiOCreaChiave(string? cartella)
        {
            if (string.IsNullOrWhiteSpace(cartella))
            {
                return RandomNumberGenerator.GetBytes(32);
            }

            Directory.CreateDirectory(cartella);
            string percorso = Path.Combine(cartella, NomeFileChiave);

            if (!File.Exists(percorso))
            {
                try
                {
                    //CreateNew: se due processi partono insieme, uno scrive e l'altro legge la sua chiave.
                    using var file = new FileStream(percorso, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                    byte[] nuova = RandomNumberGenerator.GetBytes(32);
                    byte[] testo = Encoding.ASCII.GetBytes(Convert.ToBase64String(nuova));
                    file.Write(testo, 0, testo.Length);
                    return nuova;
                }
                catch (IOException) when (File.Exists(percorso))
                {
                }
            }

            byte[] letta = Convert.FromBase64String(File.ReadAllText(percorso).Trim());
            if (letta.Length < 32)
            {
                throw new InvalidOperationException($"La chiave dei link firmati in {percorso} non e' valida.");
            }
            return letta;
        }

        /// La firma per il file, valida per il periodo di conservazione da adesso.
        public string Firma(string nomeFile)
        {
            long scadenza = new DateTimeOffset(_adessoUtc().AddMonths(_mesiValidita)).ToUnixTimeSeconds();
            return scadenza.ToString(CultureInfo.InvariantCulture) + "." + Hmac(nomeFile, scadenza);
        }

        /// L'URL dello zip con la firma, come lo usano la pagina e chi riceve il link.
        public string Url(string? pathBase, string nomeFile)
        {
            return $"{pathBase}{Cartella}{Uri.EscapeDataString(nomeFile)}?{ParametroFirma}={Firma(nomeFile)}";
        }

        /// Se la firma vale per il file e non e' scaduta.
        public bool Valida(string? nomeFile, string? firma)
        {
            if (string.IsNullOrEmpty(nomeFile) || string.IsNullOrEmpty(firma))
            {
                return false;
            }

            int punto = firma.IndexOf('.');
            if (punto <= 0 || punto == firma.Length - 1
                || !long.TryParse(firma.AsSpan(0, punto), NumberStyles.None, CultureInfo.InvariantCulture, out long scadenza))
            {
                return false;
            }

            if (DateTimeOffset.FromUnixTimeSeconds(Math.Min(scadenza, 253402300799)).UtcDateTime <= _adessoUtc())
            {
                return false;
            }

            byte[] attesa = Encoding.ASCII.GetBytes(Hmac(nomeFile, scadenza));
            byte[] ricevuta = Encoding.ASCII.GetBytes(firma.Substring(punto + 1));
            return CryptographicOperations.FixedTimeEquals(attesa, ricevuta);
        }

        /// Se la richiesta puo' avere il file senza sessione: solo uno zip direttamente in exported_files,
        /// chiesto con il percorso scritto esattamente cosi', e con la firma valida per quel nome.
        /// Qualunque altra forma del percorso resta alla regola della sessione.
        public bool ConsenteSenzaSessione(string? percorso, string? firma)
        {
            if (percorso == null || !percorso.StartsWith(Cartella, StringComparison.Ordinal))
            {
                return false;
            }

            string nome = percorso.Substring(Cartella.Length);
            if (nome.Length == 0
                || nome.IndexOfAny(new[] { '/', '\\', ':', '~' }) >= 0
                || nome.StartsWith('.')
                || nome != nome.Trim().TrimEnd('.')
                || !nome.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            return Valida(nome, firma);
        }

        private string Hmac(string nomeFile, long scadenza)
        {
            byte[] dati = Encoding.UTF8.GetBytes(nomeFile + "|" + scadenza.ToString(CultureInfo.InvariantCulture));
            return Convert.ToBase64String(HMACSHA256.HashData(_chiave, dati))
                .TrimEnd('=').Replace('+', '-').Replace('/', '_');
        }
    }
}
