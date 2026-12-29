using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-669: nel report del timone, sotto la preview PRIMA/DOPO di ogni pagina (a schermo con VEDI
/// PREVIEW e nel PDF), l'elenco dei prodotti della pagina: codice e descrizione, una riga per
/// referenza nell'ordine delle caselle. In un gruppo il primario, che tiene la casella, ha il codice
/// normale e viene per primo; i secondari lo seguono col codice in blu, anche nella casella DOPO.
/// La preview si disegna nel browser: si controlla il sorgente di timone.js, come negli altri test
/// del timone.
/// </summary>
public class TimoneProdottiPaginaTests
{
    [Fact]
    public void Sotto_la_preview_c_e_l_elenco_dei_prodotti_della_pagina()
    {
        string ante = Funzione(Timone(), "function rpAnteprima(p, numero)");
        // l'elenco segue il riquadro PRIMA/DOPO, nella stessa preview: a schermo e nel PDF
        int dopo = ante.IndexOf("'</small></div><div class=\"pg\" style=\"' + forma + '\">' + nuova.join('') + '</div></div></div>' +", StringComparison.Ordinal);
        Assert.True(dopo >= 0, "la preview chiude ancora il riquadro DOPO");
        Assert.Contains("rpProdottiPagina(prodotti, conGriglia);", ante.Substring(dopo));
        // una voce per casella, col primario davanti ai secondari
        Assert.Contains("var secondari = gruppo.filter(function (x) { return x !== v; });", ante);
        Assert.Contains("prodotti.push({ posizione: Number(v.posizione) || 0, voci: [v].concat(secondari) });", ante);
    }

    [Fact]
    public void Una_riga_per_referenza_con_codice_e_descrizione_nell_ordine_delle_caselle()
    {
        string f = Funzione(Timone(), "function rpProdottiPagina(prodotti, perPosizione)");
        Assert.Contains("if (!prodotti.length) return '';", f);
        Assert.Contains("prodotti.slice().sort(function (a, b) { return a.posizione - b.posizione; })", f);
        Assert.Contains("'<div class=\"rp_prodotti\"><div class=\"tit\">PRODOTTI DELLA PAGINA</div>'", f);
        Assert.Contains("rpEsc(x.codice) + '</span>' + rpEsc(descrizione || '') + '</div>'", f);
    }

    [Fact]
    public void La_descrizione_e_quella_della_scheda_e_l_etichetta_del_box_vale_solo_per_il_primario()
    {
        string f = Funzione(Timone(), "function rpProdottiPagina(prodotti, perPosizione)");
        Assert.Contains("(rpInfoRef(x.codice, x) || {}).descrizione || (i === 0 ? rpPulisci(x.etichetta) : '')", f);
    }

    [Fact]
    public void Nel_gruppo_il_primario_ha_il_codice_normale_e_i_secondari_in_blu()
    {
        string js = Timone();
        string f = Funzione(js, "function rpProdottiPagina(prodotti, perPosizione)");
        Assert.Contains("'<div class=\"rp_prod\"><span class=\"cod' + (i > 0 ? ' sec' : '') + '\">'", f);
        Assert.Contains("#tim_report .rp_ante .cs .cod .sec, #tim_report .rp_prodotti .cod.sec { color: #1f5fd0; }", js);
    }

    [Fact]
    public void Nella_casella_DOPO_i_secondari_sono_in_blu()
    {
        string ante = Funzione(Timone(), "function rpAnteprima(p, numero)");
        Assert.Contains("'<span class=\"cod\">' + rpEsc(v.codice) + secondari.map(function (x) {", ante);
        Assert.Contains("return ', <span class=\"sec\">' + rpEsc(x.codice) + '</span>';", ante);
        // non piu' tutti i codici uguali separati da virgola
        Assert.DoesNotContain("gruppo.map(function (x) { return x.codice; }).join(', ')", ante);
    }

    [Fact]
    public void La_pagina_tolta_non_ha_l_elenco()
    {
        string ante = Funzione(Timone(), "function rpAnteprima(p, numero)");
        int tolta = ante.IndexOf("if (p.gestionePagine === true && pagina.attiva === false)", StringComparison.Ordinal);
        int fine = ante.IndexOf("Pagina tolta dal volantino</div></div></div></div>';", tolta, StringComparison.Ordinal);
        Assert.True(tolta >= 0 && fine > tolta, "la pagina tolta ha ancora la sua preview");
        Assert.DoesNotContain("rpProdottiPagina", ante.Substring(tolta, fine - tolta));
    }

    [Fact]
    public void In_stampa_l_elenco_tiene_i_colori_e_le_righe_non_si_spezzano()
    {
        string js = Timone();
        Assert.Contains("#tim_report .rp_ante .cs, #tim_report .rp_ante .tit, #tim_report .rp_corr, #tim_report .rp_prodotti,", js);
        Assert.Contains("#tim_report .rp_prod { break-inside: avoid; page-break-inside: avoid; padding: 1px 0; }", js);
        Assert.Contains("#tim_report .rp_prodotti .righe { columns: 2;", js);
    }

    // ------------------------------------------------------------------ il sorgente

    private static string Timone() =>
        File.ReadAllText(Path.Combine(RadiceApplicazione(), "wwwroot", "js", "timone.js")).Replace("\r\n", "\n");

    private static string Funzione(string sorgente, string firma, string chiusura = "\n    }\n")
    {
        int inizio = sorgente.IndexOf(firma, StringComparison.Ordinal);
        Assert.True(inizio >= 0, $"«{firma}» non trovata in timone.js: il test va aggiornato");
        int fine = sorgente.IndexOf(chiusura, inizio, StringComparison.Ordinal);
        Assert.True(fine > inizio, $"fine di «{firma}» non trovata");
        return sorgente.Substring(inizio, fine - inizio);
    }

    private static string RadiceApplicazione()
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
        {
            string candidata = Path.Combine(d.FullName, "Correggo4");
            if (File.Exists(Path.Combine(candidata, "Correggo4.csproj")))
                return candidata;
        }
        throw new DirectoryNotFoundException("cartella di Correggo4 non trovata");
    }
}
