using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-669: nel report del timone, sotto la preview PRIMA/DOPO di ogni pagina (a schermo con VEDI
/// PREVIEW e nel PDF), l'elenco dei prodotti della pagina: codice e descrizione, una riga per
/// referenza nell'ordine delle caselle. In un gruppo il primario, che tiene la casella, ha il codice
/// normale e viene per primo; i secondari lo seguono col codice in blu, anche nella casella DOPO.
/// IST-674: nella casella DOPO al massimo tre codici, poi «…»; un numerino (il numero della casella,
/// senza griglia l'ordine nell'elenco) sulla casella e accanto alle sue righe nell'elenco, che riporta
/// tutti i codici. Revisione: l'elenco ha una riga per casella; un gruppo sta su una riga sola, coi
/// codici separati da virgola (carattere ridotto oltre sei codici, minimo 7 px) e la descrizione del
/// gruppo in fondo.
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
        Assert.Contains("prodotti.push({ posizione: Number(v.posizione) || 0, numero: numCasella, voci: [v].concat(secondari) });", ante);
    }

    [Fact]
    public void Una_riga_per_casella_nell_ordine_delle_caselle()
    {
        string f = Funzione(Timone(), "function rpProdottiPagina(prodotti, perPosizione)");
        Assert.Contains("if (!prodotti.length) return '';", f);
        Assert.Contains("prodotti.slice().sort(function (a, b) { return a.posizione - b.posizione; })", f);
        Assert.Contains("'<div class=\"rp_prodotti\"><div class=\"tit\">PRODOTTI DELLA PAGINA</div>'", f);
        // IST-674: si scorre per casella, non per referenza
        Assert.Contains("ordinati.forEach(function (c) {", f);
        Assert.DoesNotContain("c.voci.forEach(", f);
    }

    [Fact]
    public void La_casella_con_una_referenza_ha_codice_e_descrizione_della_scheda()
    {
        string f = Funzione(Timone(), "function rpProdottiPagina(prodotti, perPosizione)");
        Assert.Contains("if (c.voci.length === 1) {", f);
        Assert.Contains("(rpInfoRef(primario.codice, primario) || {}).descrizione || rpPulisci(primario.etichetta);", f);
        Assert.Contains("'<span class=\"cod\">' + rpEsc(primario.codice) + '</span>' +", f);
    }

    [Fact]
    public void Il_gruppo_sta_su_una_riga_coi_codici_separati_da_virgola()
    {
        string js = Timone();
        string f = Funzione(js, "function rpProdottiPagina(prodotti, perPosizione)");
        Assert.Contains("'<span class=\"codici\" style=\"font-size:' + rpFontCodici(c.voci.length) + 'px\">'", f);
        Assert.Contains("return '<span class=\"cod' + (i > 0 ? ' sec' : '') + '\">' + rpEsc(x.codice) + '</span>';", f);
        Assert.Contains("}).join(', ') + '</span>' + rpEsc(rpDescrizioneGruppo(primario) || '') + '</div>'", f);
        // i codici in fila non si staccano col margine del codice singolo
        Assert.Contains("#tim_report .rp_prodotti .codici .cod { margin-right: 0; }", js);
    }

    [Fact]
    public void In_fondo_al_gruppo_la_descrizione_del_box_o_quella_della_scheda_del_primario()
    {
        string f = Funzione(Timone(), "function rpDescrizioneGruppo(primario)");
        Assert.Contains("var etichetta = rpPulisci(primario.etichetta);", f);
        // il server, senza descrizione, mette nell'etichetta il codice: allora vale la scheda
        Assert.Contains("if (etichetta && etichetta !== String(primario.codice || '').trim()) return etichetta;", f);
        Assert.Contains("return (rpInfoRef(primario.codice, primario) || {}).descrizione || etichetta;", f);
    }

    [Fact]
    public void Oltre_sei_codici_il_carattere_scende_fino_a_sette_pixel()
    {
        string js = Timone();
        Assert.Contains("var RP_CODICI_PER_RIGA = 6, RP_CODICI_FONT = 10, RP_CODICI_FONT_MIN = 7;", js);
        string f = Funzione(js, "function rpFontCodici(quanti)");
        Assert.Contains("if (quanti <= RP_CODICI_PER_RIGA) return RP_CODICI_FONT;", f);
        Assert.Contains("return Math.max(RP_CODICI_FONT_MIN, Math.floor(RP_CODICI_FONT * RP_CODICI_PER_RIGA / quanti * 10) / 10);", f);
    }

    [Fact]
    public void Nel_gruppo_il_primario_ha_il_codice_normale_e_i_secondari_in_blu()
    {
        string js = Timone();
        string f = Funzione(js, "function rpProdottiPagina(prodotti, perPosizione)");
        Assert.Contains("'<span class=\"cod' + (i > 0 ? ' sec' : '') + '\">'", f);
        Assert.Contains("#tim_report .rp_ante .cs .cod .sec, #tim_report .rp_prodotti .cod.sec { color: #1f5fd0; }", js);
    }

    [Fact]
    public void Nella_casella_DOPO_i_secondari_sono_in_blu()
    {
        string ante = Funzione(Timone(), "function rpAnteprima(p, numero)");
        Assert.Contains("'<span class=\"cod\">' + rpEsc(v.codice) + visibili.map(function (x) {", ante);
        Assert.Contains("return ', <span class=\"sec\">' + rpEsc(x.codice) + '</span>';", ante);
        // non piu' tutti i codici uguali separati da virgola
        Assert.DoesNotContain("gruppo.map(function (x) { return x.codice; }).join(', ')", ante);
    }

    [Fact]
    public void Nella_casella_DOPO_al_massimo_tre_codici_poi_i_puntini()
    {
        string js = Timone();
        string ante = Funzione(js, "function rpAnteprima(p, numero)");
        Assert.Contains("var RP_MAX_CODICI_CASELLA = 3;", js);
        // il primario e i primi due secondari; i puntini solo se ne resta fuori qualcuno
        Assert.Contains("var visibili = secondari.slice(0, RP_MAX_CODICI_CASELLA - 1);", ante);
        Assert.Contains("(secondari.length > visibili.length ? ', &hellip;' : '') + '</span>'", ante);
        // la casella non scrive piu' tutti i secondari
        Assert.DoesNotContain("rpEsc(v.codice) + secondari.map(", ante);
    }

    [Fact]
    public void L_elenco_riporta_tutti_i_codici_del_gruppo()
    {
        string ante = Funzione(Timone(), "function rpAnteprima(p, numero)");
        string f = Funzione(Timone(), "function rpProdottiPagina(prodotti, perPosizione)");
        // nella voce dell'elenco va tutto il gruppo, non solo i codici visibili nella casella
        Assert.Contains("voci: [v].concat(secondari)", ante);
        Assert.DoesNotContain("voci: [v].concat(visibili)", ante);
        Assert.Contains("c.voci.map(function (x, i) {", f);
        Assert.DoesNotContain("RP_MAX_CODICI_CASELLA", f);
    }

    [Fact]
    public void Il_numerino_e_il_numero_della_casella_o_senza_griglia_l_ordine_nell_elenco()
    {
        string ante = Funzione(Timone(), "function rpAnteprima(p, numero)");
        Assert.Contains("var numCasella = conGriglia ? (Number(v.posizione) || 0) : prodotti.length + 1;", ante);
        Assert.Contains("'<span class=\"num\">' + numCasella + '</span>' +", ante);
    }

    [Fact]
    public void Ogni_riga_dell_elenco_ha_il_numerino_della_sua_casella()
    {
        string js = Timone();
        string f = Funzione(js, "function rpProdottiPagina(prodotti, perPosizione)");
        // il numerino e' della casella: davanti alla riga, sia della referenza sola sia del gruppo
        Assert.Contains("var numero = '<div class=\"rp_prod\"><span class=\"num\">' + c.numero + '</span>';", f);
        Assert.Contains("righe.push(numero + '<span class=\"cod\">'", f);
        Assert.Contains("righe.push(numero + '<span class=\"codici\"", f);
        Assert.Contains("#tim_report .rp_ante .cs .num, #tim_report .rp_prodotti .num {", js);
        Assert.Contains("#tim_report .rp_ante .cs .num { position: absolute; top: 1px; left: 1px;", js);
    }

    [Fact]
    public void Le_caselle_tenute_per_la_grafica_non_hanno_il_numerino()
    {
        string ante = Funzione(Timone(), "function rpAnteprima(p, numero)");
        int blo = ante.IndexOf("'<div class=\"cs blo\"", StringComparison.Ordinal);
        Assert.True(blo >= 0, "la casella tenuta per la grafica c'e' ancora");
        int fine = ante.IndexOf("</div>');", blo, StringComparison.Ordinal);
        Assert.DoesNotContain("class=\"num\"", ante.Substring(blo, fine - blo));
    }

    [Fact]
    public void In_stampa_il_numerino_tiene_i_colori()
    {
        Assert.Contains("#tim_report .rp_corr .rp_esito, #tim_report .rp_ante .cs .num, #tim_report .rp_prodotti .num {", Timone());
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
