namespace Istanta.Utility
{
    /// La politica dei contenuti (Content-Security-Policy) delle pagine di Istanta: da dove si
    /// caricano script, stili e immagini, e chi puo' mostrare una pagina dentro un'altra.
    ///
    /// IST-658: nessuna pagina si lascia mostrare dentro un'altra e nessuna ne mostra, tranne una
    /// coppia. La pagina Archivio apre la Scheda articolo in una finestra sopra di se', dentro un
    /// riquadro: solo lei puo' mostrare pagine di Istanta (frame-src 'self'), e solo la Scheda
    /// articolo si lascia mostrare, e solo da pagine di Istanta (frame-ancestors 'self'). Un sito
    /// esterno non puo' comunque incorniciare nessuna pagina. Il resto della politica e' quello di
    /// sempre, prima scritto in Program.cs.
    public static class PoliticaContenuti
    {
        /// Il parametro dell'indirizzo con cui la Scheda articolo si disegna senza il menu di
        /// Istanta, dentro la finestra della pagina Archivio: ?finestra=1.
        public const string ParametroFinestra = "finestra";

        private const string PaginaArchivio = "/Archivio";
        private const string PaginaSchedaArticolo = "/SchedaArticolo";

        /// Il valore dell'intestazione Content-Security-Policy per la pagina richiesta.
        /// nonce e' quello degli script della risposta, olympusUrl l'indirizzo di Olimpo da cui
        /// arrivano le immagini.
        public static string Intestazione(string? percorso, string nonce, string olympusUrl)
        {
            string frameAncestors = SiLasciaMostrareInFinestra(percorso) ? "'self'" : "'none'";
            string frameSrc = MostraPagineInFinestra(percorso) ? "'self'" : "'none'";

            return
                "default-src 'self'; " +
                "connect-src 'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.datatables.net https://unpkg.com; " +
                "script-src 'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.datatables.net https://unpkg.com 'nonce-" + nonce + "' blob:; " +
                "style-src 'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.datatables.net https://unpkg.com 'unsafe-inline'; " +
                "font-src 'self' https://cdnjs.cloudflare.com data:; " +
                "img-src 'self' " + olympusUrl + " data:; " +
                "object-src 'none'; " +
                "base-uri 'self'; " +
                "frame-ancestors " + frameAncestors + ";" +
                "frame-src " + frameSrc + ";" +
                "media-src 'none';" +
                "manifest-src 'self';";
        }

        /// La Scheda articolo, la sola pagina che si lascia mostrare dentro un'altra di Istanta.
        public static bool SiLasciaMostrareInFinestra(string? percorso)
        {
            return EPagina(percorso, PaginaSchedaArticolo);
        }

        /// La pagina Archivio, la sola che mostra pagine di Istanta dentro di se'.
        public static bool MostraPagineInFinestra(string? percorso)
        {
            return EPagina(percorso, PaginaArchivio);
        }

        /// La Scheda articolo richiesta per la finestra dell'Archivio: si disegna senza menu.
        public static bool InFinestra(string? valoreParametro)
        {
            return valoreParametro == "1";
        }

        /// La pagina stessa o una sua azione (/SchedaArticolo, /SchedaArticolo/Index), senza
        /// distinguere le maiuscole come fa il routing; non un'altra pagina che comincia allo
        /// stesso modo (/SchedaArticoloVecchia).
        private static bool EPagina(string? percorso, string pagina)
        {
            if (string.IsNullOrEmpty(percorso))
            {
                return false;
            }
            return percorso.Equals(pagina, StringComparison.OrdinalIgnoreCase)
                || percorso.StartsWith(pagina + "/", StringComparison.OrdinalIgnoreCase);
        }
    }
}
