using Istanta.Utility;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// IST-658: la politica dei contenuti delle pagine di Istanta. La pagina Archivio apre la Scheda
/// articolo in una finestra, dentro un riquadro: solo l'Archivio puo' mostrare pagine di Istanta e
/// solo la Scheda articolo si lascia mostrare, e solo da Istanta. Tutte le altre pagine hanno la
/// politica di sempre, che non lascia incorniciare niente.
/// </summary>
public class PoliticaContenutiTests
{
    private const string Nonce = "abc123";
    private const string Olimpo = "http://olimpo.esempio";

    /// La politica com'era scritta in Program.cs prima della IST-658.
    private const string PoliticaDiSempre =
        "default-src 'self'; " +
        "connect-src 'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.datatables.net https://unpkg.com; " +
        "script-src 'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.datatables.net https://unpkg.com 'nonce-abc123' blob:; " +
        "style-src 'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://cdn.datatables.net https://unpkg.com 'unsafe-inline'; " +
        "font-src 'self' https://cdnjs.cloudflare.com data:; " +
        "img-src 'self' http://olimpo.esempio data:; " +
        "object-src 'none'; " +
        "base-uri 'self'; " +
        "frame-ancestors 'none';" +
        "frame-src 'none';" +
        "media-src 'none';" +
        "manifest-src 'self';";

    [Theory]
    [InlineData("/Tracciati")]
    [InlineData("/Revisore")]
    [InlineData("/")]
    [InlineData("")]
    [InlineData(null)]
    [InlineData("/SchedaArticoloVecchia")]
    [InlineData("/ArchivioLoghi")]
    public void Le_altre_pagine_hanno_la_politica_di_sempre(string? percorso)
    {
        Assert.Equal(PoliticaDiSempre, PoliticaContenuti.Intestazione(percorso, Nonce, Olimpo));
    }

    [Theory]
    [InlineData("/SchedaArticolo")]
    [InlineData("/SchedaArticolo/Index")]
    [InlineData("/schedaarticolo")]
    public void La_Scheda_articolo_si_lascia_mostrare_solo_da_Istanta(string percorso)
    {
        string politica = PoliticaContenuti.Intestazione(percorso, Nonce, Olimpo);

        Assert.Contains("frame-ancestors 'self';", politica);
        Assert.Contains("frame-src 'none';", politica);
        Assert.Equal(PoliticaDiSempre.Replace("frame-ancestors 'none';", "frame-ancestors 'self';"), politica);
    }

    [Theory]
    [InlineData("/Archivio")]
    [InlineData("/Archivio/Index")]
    public void La_pagina_Archivio_puo_mostrare_pagine_di_Istanta_ma_non_si_lascia_mostrare(string percorso)
    {
        string politica = PoliticaContenuti.Intestazione(percorso, Nonce, Olimpo);

        Assert.Contains("frame-src 'self';", politica);
        Assert.Contains("frame-ancestors 'none';", politica);
        Assert.Equal(PoliticaDiSempre.Replace("frame-src 'none';", "frame-src 'self';"), politica);
    }

    [Fact]
    public void Nessuna_pagina_permette_a_siti_esterni_di_incorniciarla()
    {
        foreach (var percorso in new[] { "/SchedaArticolo", "/Archivio", "/Tracciati" })
        {
            string politica = PoliticaContenuti.Intestazione(percorso, Nonce, Olimpo);
            Assert.DoesNotContain("frame-ancestors *", politica);
            Assert.Matches("frame-ancestors '(self|none)';", politica);
            Assert.Matches("frame-src '(self|none)';", politica);
        }
    }

    [Theory]
    [InlineData("1", true)]
    [InlineData("0", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    [InlineData("si", false)]
    public void La_Scheda_si_disegna_senza_menu_solo_con_finestra_1(string? valore, bool attesa)
    {
        Assert.Equal(attesa, PoliticaContenuti.InFinestra(valore));
    }
}
