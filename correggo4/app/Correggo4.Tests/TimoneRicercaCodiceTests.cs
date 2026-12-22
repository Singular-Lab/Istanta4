using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-627: nella barra del menabò avanzato c'è un campo per cercare una referenza per codice. Invio
/// porta alla pagina della referenza ed evidenzia la sua casella (quella del gruppo, se è in un gruppo);
/// una referenza in sospeso, fuori volantino o eliminata si evidenzia nel suo pannello. Vale il codice
/// identico e, se non c'è, da 3 caratteri ogni codice che lo contiene; Invio di nuovo passa al
/// risultato successivo. Tutto sta nel browser: si controlla sul sorgente di timone.js, come gli altri
/// test del timone.
/// </summary>
public class TimoneRicercaCodiceTests
{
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

    [Fact]
    public void Il_campo_di_ricerca_sta_nella_barra_dopo_lo_zoom()
    {
        string s = Timone();
        int zoom = s.IndexOf("id=\"tim_zfit\"", StringComparison.Ordinal);
        int campo = s.IndexOf("<input type=\"text\" id=\"tim_cerca_cod\"", StringComparison.Ordinal);
        int stato = s.IndexOf("'<span class=\"stato\" id=\"tim_stato\"></span>'", StringComparison.Ordinal);
        Assert.True(zoom >= 0 && campo > zoom && stato > campo, "il campo sta fra lo zoom e lo stato della barra");
        Assert.Contains("placeholder=\"Cerca codice\"", s);
        Assert.Contains("id=\"tim_cerca_esito\"", s);
    }

    [Fact]
    public void Prima_il_codice_identico_poi_quelli_che_cominciano_cosi_da_tre_caratteri()
    {
        string f = Funzione(Timone(), "function risultatiDi(");
        int identico = f.IndexOf("normalizzaCodice(v.codice) === q", StringComparison.Ordinal);
        int parziale = f.IndexOf("if (!trovate.length && q.length >= 3)", StringComparison.Ordinal);
        Assert.True(identico >= 0, "si cerca il codice identico");
        Assert.True(parziale > identico, "i codici che cominciano col testo solo se l'identico non c'è, da 3 caratteri");
        // «628» trova 6283624, «624» no: conta l'inizio del codice, non le cifre in mezzo o in fondo
        Assert.Contains("normalizzaCodice(v.codice).indexOf(q) === 0", f);
        Assert.DoesNotContain("indexOf(q) >= 0", f);
    }

    [Fact]
    public void Una_referenza_di_un_gruppo_porta_alla_casella_del_gruppo()
    {
        string f = Funzione(Timone(), "function risultatiDi(");
        // in pagina: chi tiene la casella; nei pannelli: la riga del gruppo, il primo per numero
        Assert.Contains("var capo = capoDi(v), pag = paginaDellaVoce(capo);", f);
        Assert.Contains("var primo = gruppoDi(v)[0] || v;", f);
        // due codici dello stesso gruppo sono un risultato solo
        Assert.Contains("if (!r || visti[r.voce.id]) return;", f);
    }

    [Fact]
    public void Sospese_fuori_volantino_ed_eliminate_si_trovano_nel_loro_pannello()
    {
        string s = Timone();
        Assert.Contains("var NOMI_PANNELLO = { 3: 'negli elementi sospesi', 1: 'fuori volantino', 2: 'fra le referenze eliminate' };", s);
        string pannelli = Funzione(s, "function disegnaPannelli(");
        Assert.Contains("'<div class=\"voce' + (eCercata(v) ? ' cercata' : '') + '\" data-voce=\"' + v.id + '\">'", pannelli);
    }

    [Fact]
    public void La_casella_cercata_resta_evidenziata_ai_ridisegni_e_lampeggia_solo_appena_trovata()
    {
        string casella = Funzione(Timone(), "function disegnaCasella(");
        Assert.Contains("if (eCercata(v)) {", casella);
        Assert.Contains("c.classList.add('cercata');", casella);
        Assert.Contains("if (Date.now() < cercata.lampoFino) c.classList.add('lampo');", casella);
    }

    [Fact]
    public void Invio_di_nuovo_passa_al_risultato_successivo_e_un_codice_assente_lo_dice()
    {
        string f = Funzione(Timone(), "function cerca(");
        Assert.Contains("var i = testo === ultimaRicerca.testo ? (ultimaRicerca.indice + 1) % ris.length : 0;", f);
        Assert.Contains("' (' + (i + 1) + ' di ' + ris.length + ')'", f);
        Assert.Contains("scriviEsito('Codice non trovato', true);", f);
        // si cambia pagina solo per una referenza in pagina
        Assert.Contains("if (r.pagina && r.pagina.numero !== numeroPaginaVisibile() && vaiA(r.pagina.numero))", f);
    }

    [Fact]
    public void Escape_nel_campo_svuota_la_ricerca_senza_chiudere_il_menabo()
    {
        string s = Timone();
        int inizio = s.IndexOf("campoCerca.addEventListener('keydown'", StringComparison.Ordinal);
        Assert.True(inizio >= 0);
        string gestore = s.Substring(inizio, 600);
        Assert.Contains("if (e.key === 'Escape') {", gestore);
        Assert.Contains("e.stopPropagation();", gestore);
        Assert.Contains("azzeraRicerca();", gestore);
    }

    [Fact]
    public void Chiudendo_il_menabo_la_ricerca_si_azzera()
    {
        Assert.Contains("azzeraRicerca();", Funzione(Timone(), "function chiudiDavvero("));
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
