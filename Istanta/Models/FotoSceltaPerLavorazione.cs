using IstantaLib;

namespace Istanta.Models
{
    /// <summary>
    /// TASK-6fb580d3: la foto del prodotto scelta per una sola lavorazione.
    ///
    /// La scelta vive nel meta della lavorazione (RevisioneFotoFromIndd) con nome, GUID di Olimpo e
    /// impronta del contenuto, e non nell'archivio dell'articolo: una foto caricata solo per la
    /// lavorazione non ha una riga in articoli_foto. Prima il meta portava solo nome e GUID, e per
    /// avere l'impronta si cercava la riga per nome: per questo TASK-60aaf10d registrava la foto
    /// nuova nell'archivio, spenta.
    ///
    /// Una foto dell'archivio scelta solo per la lavorazione, e i meta scritti prima di questa
    /// regola, non hanno l'impronta nel meta: la si prende dalla riga dell'archivio con lo stesso
    /// GUID, o con lo stesso nome se il meta non ha nemmeno il GUID.
    /// </summary>
    public static class FotoSceltaPerLavorazione
    {
        /// <summary>La foto da dare al Plugin: nome del file, GUID e impronta.</summary>
        public sealed class Foto
        {
            public string Nome { get; init; } = "";
            public string GuidId { get; init; } = "";
            public string Hash { get; init; } = "";
        }

        /// <summary>
        /// La foto della scelta, oppure null se la scelta non si puo' applicare. Le foto
        /// dell'articolo si leggono solo se il meta non basta.
        /// </summary>
        public static Foto? Risolvi(RevisioneFotoFromIndd? scelta, Func<IEnumerable<ArticoliFoto>>? fotoDellArticolo)
        {
            if (scelta == null)
            {
                return null;
            }

            bool haGuid = !string.IsNullOrWhiteSpace(scelta.guidId);
            bool haNome = !string.IsNullOrWhiteSpace(scelta.nomeFoto);

            if (haGuid && haNome && !string.IsNullOrWhiteSpace(scelta.hash))
            {
                return new Foto { Nome = scelta.nomeFoto!, GuidId = scelta.guidId, Hash = scelta.hash! };
            }

            List<ArticoliFoto> archivio = (fotoDellArticolo?.Invoke() ?? Enumerable.Empty<ArticoliFoto>())
                .Where(f => f != null && (!f.Tipo.HasValue || f.Tipo == (byte)TipoFoto.Foto))
                .ToList();

            ArticoliFoto? riga = haGuid
                ? PiuAutorevole(archivio.Where(f => string.Equals(f.GuidId, scelta.guidId, StringComparison.OrdinalIgnoreCase)))
                : haNome
                    ? PiuAutorevole(archivio.Where(f => string.Equals(f.NomeReale, scelta.nomeFoto, StringComparison.OrdinalIgnoreCase)))
                    : null;

            if (riga != null)
            {
                //Il file nella cartella Links ha il nome del meta: Olimpo da' lo stesso GUID ai file
                //identici, e la riga dell'archivio puo' chiamarsi diversamente.
                return new Foto
                {
                    Nome = haNome ? scelta.nomeFoto! : riga.NomeReale,
                    GuidId = riga.GuidId,
                    Hash = riga.Hash ?? ""
                };
            }

            //Un meta scritto prima di questa regola per una foto caricata solo per la lavorazione,
            //la cui riga d'archivio e' stata tolta: nome e GUID bastano a scaricarla.
            if (haGuid && haNome)
            {
                return new Foto { Nome = scelta.nomeFoto!, GuidId = scelta.guidId, Hash = "" };
            }

            return null;
        }

        private static ArticoliFoto? PiuAutorevole(IEnumerable<ArticoliFoto> righe)
        {
            return righe
                .OrderByDescending(f => f.Attiva == true)
                .ThenByDescending(f => f.DataModifica.HasValue)
                .ThenByDescending(f => f.DataModifica)
                .ThenByDescending(f => f.Id)
                .FirstOrDefault();
        }
    }
}
