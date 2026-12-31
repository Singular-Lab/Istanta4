using IstantaLib;

namespace Istanta.Models
{
    /// <summary>
    /// La regola di unicita' delle foto di un articolo: mai due righe di articoli_foto con lo
    /// stesso guid_id sullo stesso articolo e nello stesso ambito di area e canale.
    ///
    /// Lo stesso guid puo' invece comparire su articoli diversi (Olimpo deduplica per MD5 e
    /// restituisce lo stesso guid a file identici), come puntatore a un logo/bollo e su ambiti
    /// diversi dello stesso articolo. Le righe di articoli diversi restano indipendenti: se cambia
    /// la foto di A, quella di B non la segue.
    ///
    /// Prima SyncPacchettoFoto e gli upload inserivano una riga nuova con il guid restituito da
    /// Olimpo senza guardare se l'articolo l'aveva gia', e articoli_foto si riempiva di copie.
    /// Tutti i punti che registrano una foto passano da qui.
    /// </summary>
    public static class RegistroFotoArticolo
    {
        /// <summary>Area e canale come ambito: null e stringa vuota sono lo stesso ambito generale.</summary>
        public static bool StessoAmbito(string? area1, string? canale1, string? area2, string? canale2)
        {
            return string.Equals(Normalizza(area1), Normalizza(area2), StringComparison.OrdinalIgnoreCase)
                && string.Equals(Normalizza(canale1), Normalizza(canale2), StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// La foto dell'articolo gia' registrata con questo guid in questo ambito, oppure null.
        /// Una foto senza guid (il segnaposto dell'import, in attesa di sync) non e' mai un duplicato.
        /// </summary>
        public static ArticoliFoto? GiaRegistrata(IEnumerable<ArticoliFoto> fotoDellArticolo, string? guidId, string? area, string? canale, ArticoliFoto? esclusa = null)
        {
            if (string.IsNullOrWhiteSpace(guidId))
            {
                return null;
            }

            return fotoDellArticolo
                .Where(f => !ReferenceEquals(f, esclusa))
                .Where(f => esclusa == null || esclusa.Id == 0 || f.Id != esclusa.Id)
                .FirstOrDefault(f => string.Equals(f.GuidId, guidId, StringComparison.OrdinalIgnoreCase)
                                  && StessoAmbito(f.Area, f.Canale, area, canale));
        }

        /// <summary>
        /// Le altre foto dell'articolo con lo stesso guid e lo stesso ambito di quella tenuta:
        /// sono copie della stessa immagine nello stesso posto, e vanno tolte.
        /// </summary>
        public static List<ArticoliFoto> CopieDi(IEnumerable<ArticoliFoto> fotoDellArticolo, ArticoliFoto tenuta)
        {
            if (string.IsNullOrWhiteSpace(tenuta.GuidId))
            {
                return new List<ArticoliFoto>();
            }

            return fotoDellArticolo
                .Where(f => !ReferenceEquals(f, tenuta))
                .Where(f => tenuta.Id == 0 || f.Id != tenuta.Id)
                .Where(f => f.IdArticolo == tenuta.IdArticolo)
                .Where(f => string.Equals(f.GuidId, tenuta.GuidId, StringComparison.OrdinalIgnoreCase)
                         && StessoAmbito(f.Area, f.Canale, tenuta.Area, tenuta.Canale))
                .ToList();
        }

        /// <summary>
        /// Al posto di una riga nuova si aggiorna quella gia' registrata, con lo stato che la nuova
        /// avrebbe avuto. Nome e ambito restano quelli della riga esistente.
        /// </summary>
        /// <summary>
        /// TASK-60aaf10d: la foto extra caricata dal Plugin solo per una lavorazione. Si registra
        /// spenta e non selezionata; se l'articolo ha gia' la stessa immagine nello stesso ambito si
        /// usa quella riga cosi' com'e'.
        ///
        /// TASK-6fb580d3: non vale piu' per la foto del prodotto, che non entra nell'archivio
        /// dell'articolo: vive solo nel meta della lavorazione (vedi FotoSceltaPerLavorazione). Una
        /// riga spenta era indistinguibile da una foto archiviata senza selezionarla, e la scelta
        /// della foto del tracciato di Edro21, che guarda anche le spente, la dava alle altre
        /// lavorazioni.
        /// </summary>
        public static ArticoliFoto PerLaSolaLavorazione(ICollection<ArticoliFoto> fotoDellArticolo, ArticoliFoto nuova)
        {
            var esistente = GiaRegistrata(fotoDellArticolo, nuova.GuidId, nuova.Area, nuova.Canale);
            if (esistente != null)
            {
                return esistente;
            }

            nuova.Attiva = false;
            nuova.StatoSelezione = (byte)StatoSelezioneFoto.NonSelezionata;
            fotoDellArticolo.Add(nuova);
            return nuova;
        }

        /// <summary>
        /// TASK-6fb580d3: se fra le foto del prodotto dell'articolo, di qualunque ambito, ce n'e' gia'
        /// una con questo nome completo di estensione, senza distinguere le maiuscole. Un file nuovo
        /// caricato solo per una lavorazione non puo' averlo: nella cartella Links i due file si
        /// sovrascriverebbero. TASK-dc0c0350: invece di rifiutarlo lo si rinomina, vedi
        /// NomePerLaSolaLavorazione.
        /// </summary>
        public static bool NomeGiaInArchivio(IEnumerable<ArticoliFoto>? fotoDellArticolo, string? nomeFile)
        {
            if (fotoDellArticolo == null || string.IsNullOrWhiteSpace(nomeFile))
            {
                return false;
            }

            string nome = nomeFile.Trim();
            return fotoDellArticolo.Any(f => f != null
                && (!f.Tipo.HasValue || f.Tipo == (byte)TipoFoto.Foto)
                && string.Equals((f.NomeReale ?? "").Trim(), nome, StringComparison.OrdinalIgnoreCase));
        }

        /// <summary>
        /// I20-1307: la foto del prodotto in uso dell'articolo, quella che le impaginazioni scelgono:
        /// fra le foto del prodotto attive, la piu' recente per data di modifica. Null se nessuna e'
        /// attiva. Lo stato di selezione (stato_selezione) non conta: e' deprecato, e una foto salvata in
        /// archivio senza uso (attiva = false) non e' in uso anche se e' la piu' recente.
        /// </summary>
        public static ArticoliFoto? FotoInUso(IEnumerable<ArticoliFoto>? fotoDellArticolo)
        {
            return (fotoDellArticolo ?? Enumerable.Empty<ArticoliFoto>())
                .Where(f => f != null && (!f.Tipo.HasValue || f.Tipo == (byte)TipoFoto.Foto) && f.Attiva == true)
                .OrderByDescending(f => f.DataModifica)
                .FirstOrDefault();
        }

        /// <summary>
        /// TASK-78558a49: la data di modifica di una foto del prodotto caricata dalla Scheda articolo con
        /// «Non metterla come primaria». La foto resta attiva, e fra le attive e' in uso la piu' recente
        /// (FotoInUso): con un secondo prima della piu' recente delle altre foto del prodotto attive la
        /// foto in uso resta quella di prima, e «Seleziona», che porta la data ad adesso, la mette in uso.
        /// Senza altre foto attive e' adesso: la foto e' l'unica e diventa quella in uso. dataDaTenere e'
        /// la data di una riga che l'articolo aveva gia' ed era in uso: resta in uso, con la sua data.
        /// </summary>
        public static DateTime DataModificaNonPrimaria(IEnumerable<ArticoliFoto>? fotoDellArticolo, ArticoliFoto? registrata, DateTime? dataDaTenere, DateTime adesso)
        {
            if (dataDaTenere.HasValue)
            {
                return dataDaTenere.Value;
            }

            DateTime? piuRecente = (fotoDellArticolo ?? Enumerable.Empty<ArticoliFoto>())
                .Where(f => f != null && !ReferenceEquals(f, registrata)
                    && (!f.Tipo.HasValue || f.Tipo == (byte)TipoFoto.Foto) && f.Attiva == true && f.DataModifica.HasValue)
                .Select(f => f.DataModifica)
                .Max();

            return piuRecente.HasValue ? piuRecente.Value.AddSeconds(-1) : adesso;
        }

        /// <summary>TASK-dc0c0350: la parte che la rinomina aggiunge al nome, prima del numero.</summary>
        public const string SuffissoSoloLavorazione = "_soloLavorazione_";

        private static readonly System.Text.RegularExpressions.Regex SuffissoConNumero =
            new System.Text.RegularExpressions.Regex("_soloLavorazione_[0-9]+$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        /// <summary>
        /// TASK-dc0c0350: il nome con cui conservare una foto del prodotto caricata solo per una
        /// lavorazione. Nella cartella Links i file si chiamano col loro nome, quindi due file
        /// diversi con lo stesso nome si sovrascriverebbero: in stampa uscirebbe la foto sbagliata.
        ///
        /// Il nome resta quello del file se e' libero: non c'e' nell'archivio dell'articolo e non lo
        /// usa un'altra foto caricata solo per una lavorazione con un contenuto diverso (giaCaricate,
        /// nome e impronta dai meta). Altrimenti diventa nome_soloLavorazione_N.ext, con N il piu'
        /// piccolo da 1 che da' un nome libero. Un file identico a una foto gia' caricata cosi' ne
        /// riprende il nome: due file identici con lo stesso nome non fanno danni. Un nome che ha gia'
        /// il suffisso si rinumera, senza aggiungerne un altro.
        ///
        /// I20-1307: con sempre il nome si rinomina anche se e' libero, tranne quando ha gia' il
        /// suffisso col numero. E' «Aggiorna Istanta con la foto del box»: la copia per la lavorazione
        /// deve avere un nome suo, cosi' nessuna foto dell'archivio caricata dopo con quel nome la
        /// sovrascrive nella cartella Links.
        /// </summary>
        public static string NomePerLaSolaLavorazione(IEnumerable<ArticoliFoto>? fotoDellArticolo, IEnumerable<(string? nome, string? hash)>? giaCaricate, string nomeFile, string? md5, bool sempre = false)
        {
            string nome = (nomeFile ?? "").Trim();
            if (nome == "")
            {
                return nome;
            }

            List<ArticoliFoto> archivio = (fotoDellArticolo ?? Enumerable.Empty<ArticoliFoto>()).Where(f => f != null).ToList();
            List<(string nome, string? hash)> caricate = (giaCaricate ?? Enumerable.Empty<(string? nome, string? hash)>())
                .Where(c => !string.IsNullOrWhiteSpace(c.nome))
                .Select(c => (c.nome!.Trim(), c.hash))
                .ToList();

            bool stessaImpronta(string? hash) => !string.IsNullOrWhiteSpace(hash) && !string.IsNullOrWhiteSpace(md5)
                && string.Equals(hash.Trim(), md5.Trim(), StringComparison.OrdinalIgnoreCase);
            bool occupato(string candidato) => NomeGiaInArchivio(archivio, candidato)
                || caricate.Any(c => string.Equals(c.nome, candidato, StringComparison.OrdinalIgnoreCase) && !stessaImpronta(c.hash));

            string estensione = Path.GetExtension(nome);
            bool haGiaIlSuffisso = SuffissoConNumero.IsMatch(nome.Substring(0, nome.Length - estensione.Length));
            if (!occupato(nome) && (!sempre || haGiaIlSuffisso))
            {
                return nome;
            }

            string radice = SuffissoConNumero.Replace(nome.Substring(0, nome.Length - estensione.Length), "");
            string prefisso = radice + SuffissoSoloLavorazione;

            //Lo stesso file gia' rinominato per un'altra lavorazione.
            var identica = caricate.FirstOrDefault(c => stessaImpronta(c.hash)
                && c.nome.StartsWith(prefisso, StringComparison.OrdinalIgnoreCase)
                && string.Equals(Path.GetExtension(c.nome), estensione, StringComparison.OrdinalIgnoreCase)
                && SuffissoConNumero.IsMatch(c.nome.Substring(0, c.nome.Length - estensione.Length))
                && !NomeGiaInArchivio(archivio, c.nome));
            if (identica.nome != null)
            {
                return identica.nome;
            }

            for (int numero = 1; ; numero++)
            {
                string candidato = prefisso + numero + estensione;
                if (!occupato(candidato))
                {
                    return candidato;
                }
            }
        }

        public static ArticoliFoto Riusa(ArticoliFoto esistente, ArticoliFoto nuova)
        {
            esistente.Attiva = nuova.Attiva;
            esistente.StatoSelezione = nuova.StatoSelezione;
            esistente.Hash = nuova.Hash ?? esistente.Hash;
            esistente.Tipo = nuova.Tipo ?? esistente.Tipo;
            esistente.DataModifica = DateTime.Now;
            return esistente;
        }

        /// <summary>
        /// La foto dell'articolo con questo MD5, per la scansione del sync. Si cerca solo fra le
        /// foto dell'articolo: cercarla in tutto l'archivio restituiva a caso la riga di un altro
        /// articolo con la stessa immagine, la foto risultava nuova e veniva registrata di nuovo.
        /// </summary>
        public static ArticoliFoto? ConMd5(IEnumerable<ArticoliFoto> fotoDellArticolo, string? md5)
        {
            if (string.IsNullOrWhiteSpace(md5))
            {
                return null;
            }

            return fotoDellArticolo
                .Where(f => string.Equals(f.Hash, md5, StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(f => f.DataModifica)
                .FirstOrDefault();
        }

        private static string Normalizza(string? valore)
        {
            return string.IsNullOrWhiteSpace(valore) ? "" : valore.Trim();
        }
    }
}
