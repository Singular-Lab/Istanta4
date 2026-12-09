using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using Istanta.Models;
using Istanta.Models_2;
using IstantaLib;

namespace Istanta.Utility
{
    /// TASK-e3add491: l'Excel che l'operatore carica nella pagina Confronti soltanto per confrontarlo (spec
    /// confronto-con-excel-caricato). Si legge con la stessa lettura delle importazioni, ma niente resta in
    /// Istanta: nessuna importazione, attivita', tracciato o articolo, e il file sta in una cartella
    /// temporanea sua che Dispose cancella, anche quando il confronto non riesce.
    ///
    /// La lettura vuole quello che un'importazione si porta dietro: addestramento ed etichetta li sceglie
    /// l'operatore, la promo e' quella di confronto. Il contesto del tracciato resta vuoto.
    public sealed class ExcelDiConfronto : IDisposable
    {
        /// La cartella, sotto la temporanea di sistema, che tiene le cartelle dei confronti in corso.
        public const string NomeCartellaBase = "istanta_confronti";

        public string Cartella { get; }
        public string PercorsoFile { get; }
        public string NomeFile { get; }
        public int IdAddestramento { get; }
        public string IdLabel { get; }

        private ExcelDiConfronto(string cartella, string nomeFile, int idAddestramento, string idLabel)
        {
            Cartella = cartella;
            NomeFile = nomeFile;
            PercorsoFile = Path.Combine(cartella, nomeFile);
            IdAddestramento = idAddestramento;
            IdLabel = idLabel;
        }

        /// Perche' il file non si puo' confrontare, null se si puo'. Come il caricamento dei tracciati:
        /// solo .xls e .xlsx, e senza addestramento o etichetta la lettura non sa cosa leggere.
        public static string? MotivoRifiuto(string? nomeFile, long lunghezza, int idAddestramento, string? idLabel)
        {
            if (string.IsNullOrWhiteSpace(nomeFile) || lunghezza <= 0)
                return "Nessun file Excel caricato";

            string estensione = Path.GetExtension(nomeFile).ToLowerInvariant();
            if (estensione != ".xls" && estensione != ".xlsx")
                return "Formato del file non corretto: servono .xls o .xlsx";

            if (idAddestramento <= 0)
                return "Scegli l'addestramento con cui leggere l'Excel";

            if (string.IsNullOrWhiteSpace(idLabel))
                return "Scegli l'etichetta con cui leggere l'Excel";

            return null;
        }

        /// Scrive il file in una cartella nuova sotto cartellaBase (di solito la temporanea di sistema).
        /// Del nome tiene solo la parte finale: un percorso nel nome non porta fuori dalla cartella.
        public static async Task<ExcelDiConfronto> SalvaAsync(string cartellaBase, string nomeFile, Stream contenuto, int idAddestramento, string idLabel)
        {
            string cartella = Path.Combine(cartellaBase, NomeCartellaBase, Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(cartella);

            string nome = Path.GetFileName(nomeFile.Replace('\\', '/'));
            var excel = new ExcelDiConfronto(cartella, nome, idAddestramento, idLabel.Trim());
            try
            {
                using (var fs = new FileStream(excel.PercorsoFile, FileMode.CreateNew))
                {
                    await contenuto.CopyToAsync(fs);
                }
            }
            catch
            {
                excel.Dispose();
                throw;
            }
            return excel;
        }

        /// Il pacchetto che la lettura delle importazioni si aspetta, con i soli campi scelti dall'operatore.
        public InputFormTracciato Pacchetto(int idPromo)
        {
            return new InputFormTracciato
            {
                idPromo = idPromo,
                idImportazione = 0,
                filename = NomeFile,
                fields = new Dictionary<string, string>
                {
                    ["idAddestramento"] = IdAddestramento.ToString(),
                    ["idLabel"] = IdLabel
                }
            };
        }

        /// L'importazione che la lettura vuole per sapere la promo: resta in memoria, non si aggiunge al
        /// contesto del database e non ha id.
        public PromoImportazioni ImportazioneInMemoria(int idPromo)
        {
            return new PromoImportazioni
            {
                Id = 0,
                IdPromo = idPromo,
                IdAddestramento = IdAddestramento,
                NomeFile = NomeFile,
                DataCaricamento = DateTime.Now
            };
        }

        /// Il contesto del tracciato: vuoto, l'operatore sceglie solo addestramento ed etichetta.
        public List<FicoContextField> Contesto()
        {
            return new List<FicoContextField>();
        }

        public void Dispose()
        {
            try
            {
                if (Directory.Exists(Cartella))
                    Directory.Delete(Cartella, true);
            }
            catch (Exception ex)
            {
                //Il confronto e' gia' fatto: la cartella rimasta si dice in console, senza far fallire niente.
                Console.WriteLine($"TASK-e3add491 Cartella dell'Excel di confronto non cancellata ({Cartella}): {ex.Message}");
            }
        }
    }
}
