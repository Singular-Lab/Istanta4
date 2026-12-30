using Correggo4.Auth;
using Correggo4.Controllers;
using Correggo4.Servizi;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// I20-1191: accanto a MENABÒ AVANZATO, nell'editor, il pulsante REPORT COMPLETO scarica il report del
/// menabò in PDF senza aprirlo (pagine modificate, correzioni dell'editor, preview di tutte le pagine in
/// coda). Lo vedono Agenzia e Marketing; se il server non ha il motore dei PDF si apre la stampa del
/// browser. Il pulsante e il report stanno nel browser: si controlla il sorgente; la rotta del PDF, che
/// prima era solo dell'Agenzia, si controlla nella sua regola.
/// </summary>
public class ReportCompletoTests
{
    private static string Leggi(params string[] percorso) =>
        File.ReadAllText(Path.Combine(new[] { RadiceApplicazione() }.Concat(percorso).ToArray())).Replace("\r\n", "\n");

    private static string Timone() => Leggi("wwwroot", "js", "timone.js");

    private static string Funzione(string sorgente, string firma)
    {
        int inizio = sorgente.IndexOf(firma, StringComparison.Ordinal);
        Assert.True(inizio >= 0, $"«{firma}» non trovata in timone.js: il test va aggiornato");
        int fine = sorgente.IndexOf("\n    }\n", inizio, StringComparison.Ordinal);
        return sorgente.Substring(inizio, fine - inizio);
    }

    [Fact]
    public void Il_pulsante_sta_accanto_a_menabo_avanzato_e_parte_nascosto()
    {
        string vista = Leggi("Views", "Volantini", "Dettaglio.cshtml");
        int menabo = vista.IndexOf(">MENABÒ AVANZATO</button>", StringComparison.Ordinal);
        int report = vista.IndexOf("<button type=\"button\" class=\"nascosto\" id=\"tReportCompleto\"", StringComparison.Ordinal);
        Assert.True(menabo > 0 && report > menabo, "REPORT COMPLETO va subito dopo MENABÒ AVANZATO");
        Assert.True(vista.IndexOf("<span class=\"utente\">", StringComparison.Ordinal) > report);
    }

    [Fact]
    public void Compare_solo_se_il_piano_c_e()
    {
        Assert.Contains("if (j && j.ok && j.dati && j.dati.esiste === true && bReportCompleto) bReportCompleto.classList.remove('nascosto');",
                        Timone());
    }

    [Fact]
    public void Ha_solo_il_contorno_bianco_e_il_blu_pieno_resta_a_menabo_avanzato()
    {
        // I20-1194: col blu pieno di MENABÒ AVANZATO era troppo in vista
        string js = Timone();
        Assert.Contains("#tReportCompleto { background: transparent; box-shadow: none; }", js);
        Assert.Contains("#tReportCompleto:hover { background: rgba(255,255,255,.18); }", js);
        Assert.Contains("border: 2px solid #fff;", js);
        Assert.Contains("#tTimone:hover { background: #2a72ee; }", js);
        Assert.DoesNotContain("#tReportCompleto:hover { background: #2a72ee; }", js);
        Assert.DoesNotContain("#tTimone:hover, #tReportCompleto:hover", js);
    }

    [Fact]
    public void Fa_il_report_del_piano_salvato_con_schede_e_correzioni_e_lo_manda_in_PDF()
    {
        string js = Timone();
        string rc = Funzione(js, "function reportCompleto()");
        Assert.Contains("chiedi(C4_BASE + 'Timone/' + ID_VOL + '/Piano')", rc);
        Assert.Contains("chiediSchedaBox(k, pronto);", rc);
        Assert.Contains("chiediCorrezioni(p, pronto);", rc);
        Assert.Contains("mandaPdf(p, aspetta, stampaInRiquadro);", rc);
        // lo stesso report di ESPORTA PDF: preview in coda e correzioni
        string manda = Funzione(js, "function mandaPdf(p, aspetta, ripiego)");
        Assert.Contains("anteprima: function (n) { return rpAnteprima(p, n); },", manda);
        Assert.Contains("correzioni: oc.correzioni,", manda);
    }

    /// TASK-d127ca4e: senza motore REPORT COMPLETO va diritto alla stampa del browser; per ogni altro
    /// motivo (il 29/12 il report troppo pesante) prima dice il motivo e offre APRI LA STAMPA. Non
    /// quando la richiesta e' stata interrotta. ESPORTA PDF non ha ripiego: il report aperto ha STAMPA.
    [Fact]
    public void Se_il_server_non_fa_il_PDF_si_dice_il_motivo_e_si_offre_la_stampa()
    {
        string js = Timone();
        string manda = Funzione(js, "function mandaPdf(p, aspetta, ripiego)");
        Assert.Contains("if (ripiego && documento && !(e && e.codice === 'annullato')) {", manda);
        Assert.Contains("if (e && e.codice === 'motore_mancante') { ripiego(documento); return; }", manda);
        Assert.Contains("messaggio('Report completo', motivo + ' Puoi salvarlo dalla stampa del browser scegliendo «Salva come PDF».',", manda);
        Assert.Contains("'APRI LA STAMPA', function () { ripiego(documento); });", manda);
        Assert.Contains("messaggio('Esporta PDF', motivo + ' Puoi sempre usare STAMPA e scegliere «Salva come PDF».');", manda);
        // il rimando a STAMPA che arriva dal server non si ripete due volte
        Assert.Contains(".replace(/\\s*Usa STAMPA e scegli «Salva come PDF»\\.?\\s*$/, '');", manda);
        Assert.Contains("mandaPdf(p, aspetta, null);", Funzione(js, "function esportaPdf()"));
        string stampa = Funzione(js, "function stampaInRiquadro(documento)");
        Assert.Contains("document.createElement('iframe')", stampa);
        Assert.Contains("f.contentWindow.print();", stampa);
        Assert.DoesNotContain("window.open", stampa);
    }

    /// TASK-d127ca4e: le immagini piu' larghe di 1600 pixel entrano nel PDF ridotte a 1600, in JPEG
    /// 0,8 su fondo bianco; le piu' piccole restano come sono, e se qualcosa va storto resta l'originale.
    [Fact]
    public void Le_immagini_del_PDF_si_riducono_a_1600_pixel()
    {
        string js = Timone();
        Assert.Contains("var PDF_LARGHEZZA_MASSIMA = 1600;", js);
        Assert.Contains("var PDF_QUALITA_JPEG = 0.8;", js);
        string riduci = Funzione(js, "function riduciPerIlPdf(dataUrl)");
        Assert.Contains("if (!w || !h || w <= PDF_LARGHEZZA_MASSIMA) { risolvi(dataUrl); return; }", riduci);
        Assert.Contains("Math.round(h * PDF_LARGHEZZA_MASSIMA / w)", riduci);
        Assert.Contains("g.fillStyle = '#fff';", riduci);
        Assert.Contains("tela.toDataURL('image/jpeg', PDF_QUALITA_JPEG)", riduci);
        Assert.Contains("img.onerror = function () { risolvi(dataUrl); };", riduci);
        Assert.Contains("return dato ? riduciPerIlPdf(dato) : null;", Funzione(js, "function foteDentro(html)"));
    }

    /// TASK-d127ca4e: il report che il server rifiuterebbe per il peso non si spedisce; il messaggio
    /// dice quanto pesa e qual e' il massimo, e il massimo e' lo stesso della rotta.
    [Fact]
    public void Il_report_troppo_pesante_non_si_spedisce_e_si_dice_peso_e_massimo()
    {
        string js = Timone();
        string manda = Funzione(js, "function mandaPdf(p, aspetta, ripiego)");
        int pesa = manda.IndexOf("var peso = new Blob([corpo]).size;", StringComparison.Ordinal);
        int controllo = manda.IndexOf("if (peso > PDF_MASSIMO_BYTE) {", StringComparison.Ordinal);
        int invio = manda.IndexOf("return fetch(C4_BASE + 'Timone/' + ID_VOL + '/Pdf', {", StringComparison.Ordinal);
        Assert.True(pesa > 0 && controllo > pesa && invio > controllo, "il peso si controlla prima di spedire");
        Assert.Contains("'Il report è troppo pesante per essere trasformato in PDF dal server: pesa ' +", manda);
        Assert.Contains("megabyte(peso) + ' MB e il massimo è ' + megabyte(PDF_MASSIMO_BYTE) + ' MB.'", manda);
        Assert.Contains("body: corpo", manda);

        Assert.Contains("var PDF_MASSIMO_BYTE = 26 * 1024 * 1024;", js);
        Assert.Equal(26L * 1024 * 1024, TimonePdfController.MassimoCorpo);
        Assert.Contains("return (n / (1024 * 1024)).toFixed(1).replace(/\\.0$/, '').replace('.', ',');",
                        Funzione(js, "function megabyte(n)"));
    }

    /// TASK-d127ca4e: le schede dei box si chiedono al massimo 6 alla volta; le altre aspettano in
    /// fila e partono quando una torna, riuscita o no.
    [Fact]
    public void Le_schede_dei_box_si_chiedono_al_massimo_6_alla_volta()
    {
        string js = Timone();
        Assert.Contains("var SCHEDE_INSIEME = 6;", js);
        Assert.Contains("chiediSchedaInFila(C4_BASE + 'Correzioni/Edit/' + encodeURIComponent(k) + '/Scheda')",
                        Funzione(js, "function chiediSchedaBox(idElemento, poi)"));
        string prossima = Funzione(js, "function prossimaScheda()");
        Assert.Contains("if (schedeInViaggio >= SCHEDE_INSIEME || !schedeInFila.length) return;", prossima);
        Assert.Contains("chiedi(r.via).then(function (j) { libera(); r.risolvi(j); },", prossima);
        Assert.Contains("function (e) { libera(); r.rifiuta(e); });", prossima);
        // nessun'altra strada chiede la scheda senza passare dalla fila
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(js, @"'/Scheda'\)"));
    }

    [Theory]
    [InlineData("agenzia", true)]
    [InlineData("marketing", true)]
    [InlineData("category", false)]
    public void Il_PDF_lo_scaricano_Agenzia_e_Marketing(string chi, bool puo)
    {
        var utente = chi switch
        {
            "agenzia" => new ServizioTimone.Chi(1, Ruoli.CodiceAgenzia, null, "Agenzia"),
            "marketing" => new ServizioTimone.Chi(2, Ruoli.CodiceGdo, ServizioTimone.TipoFicoMarketing, "Marketing"),
            _ => new ServizioTimone.Chi(3, Ruoli.CodiceGdo, ServizioCorrezioni.TipoFicoCategory, "Category")
        };
        Assert.Equal(puo, TimonePdfController.PuoScaricare(utente));
    }

    private static string RadiceApplicazione()
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
        {
            string candidata = Path.Combine(d.FullName, "Correggo4");
            if (File.Exists(Path.Combine(candidata, "Correggo4.csproj")))
                return candidata;
        }
        throw new DirectoryNotFoundException("Cartella del progetto Correggo4 non trovata sopra " + AppContext.BaseDirectory);
    }
}
