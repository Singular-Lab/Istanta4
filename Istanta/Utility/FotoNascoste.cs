using Istanta.Models;

namespace Istanta.Utility
{
    /// I20-1288: le foto del prodotto che la Scheda articolo (Views/Shared/_GestioneFoto.cshtml) non
    /// mostra, ne' come primaria selezionata ne' fra le altre foto non selezionate: il jpg accanto alla
    /// primaria psd, le versioni piu' vecchie di uno stesso nome, le copie registrate per altre aree e
    /// canali. La scheda le scrive sotto la primaria come "nome.ext (nascosta)", perche' l'operatore
    /// sappia che in archivio ci sono.
    ///
    /// Nascosto e' cio' che la vista davvero non mostra: le si passano la primaria e le altre foto che
    /// ha calcolato, cosi' la regola resta quella della vista.
    public static class FotoNascoste
    {
        public const string Dicitura = "(nascosta)";

        /// I nomi completi di estensione delle foto nascoste, dalla piu' recente. Ogni nome una volta
        /// sola, senza distinguere le maiuscole; un nome gia' visibile, come primaria o fra le altre
        /// foto, non si ripete. Senza primaria la scheda non mostra foto del prodotto: nessuna riga.
        public static List<string> Nomi(IEnumerable<ArticoliFoto>? fotoArticolo, ArticoliFoto? primaria, IEnumerable<ArticoliFoto?>? altre)
        {
            var nomi = new List<string>();
            if (primaria == null)
            {
                return nomi;
            }

            var visibili = new List<ArticoliFoto> { primaria };
            visibili.AddRange((altre ?? Enumerable.Empty<ArticoliFoto?>()).OfType<ArticoliFoto>());
            var idVisibili = new HashSet<int>(visibili.Select(f => f.Id));
            var nomiVisti = new HashSet<string>(visibili.Select(f => (f.NomeReale ?? "").Trim()), StringComparer.OrdinalIgnoreCase);

            foreach (var foto in (fotoArticolo ?? Enumerable.Empty<ArticoliFoto>())
                .Where(EliminazioneFoto.EFotoDelProdotto)
                .Where(f => !idVisibili.Contains(f.Id))
                .OrderByDescending(f => f.DataModifica))
            {
                string nome = (foto.NomeReale ?? "").Trim();
                if (nome == "" || !nomiVisti.Add(nome))
                {
                    continue;
                }
                nomi.Add(nome);
            }

            return nomi;
        }

        /// La riga della scheda: "474050_1_T5.jpg (nascosta)".
        public static string Riga(string nome) => nome + " " + Dicitura;
    }
}
