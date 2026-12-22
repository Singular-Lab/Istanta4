using System.Text.Json;
using Correggo4.Auth;
using Correggo4.Data;
using Correggo4.Models;
using Correggo4.Servizi;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-624: nel menabò avanzato la scheda di ogni casella, e la preview DOPO del report, mostrano gli
/// sconti stampati nel box accanto al prezzo: uno, oppure due nei box a doppio sconto (NON SOCI e SOCI).
/// Gli sconti arrivano come il prezzo, dai campi figli del box: txt_sconto e txt_sconto_SOCI_DOPPIA.
/// Il server si prova con ServizioTimone sul database in memoria; la scheda e la preview stanno nel
/// browser e si controllano sul sorgente di timone.js, come negli altri test del timone.
/// </summary>
public class TimoneScontiTests
{
    // ------------------------------------------------------------------ la regola (ScontiDelBox)

    private static string[] Testi(params (string Label, string Contenuto)[] campi) =>
        ServizioTimone.ScontiDelBox(campi).Select(s => (s.Etichetta == null ? "" : s.Etichetta + " ") + s.Testo).ToArray();

    [Fact]
    public void Un_solo_sconto_si_mostra_senza_etichetta()
    {
        Assert.Equal(new[] { "-20%" }, Testi(("txt_sconto", "-20%")));
    }

    [Fact]
    public void Nel_doppio_sconto_si_mostrano_NON_SOCI_e_SOCI()
    {
        Assert.Equal(new[] { "NON SOCI -30%", "SOCI -50%" },
            Testi(("txt_sconto_SOCI_DOPPIA", "-50%"), ("txt_sconto", "-30%")));
        // il tracciato lo scrive in minuscolo
        Assert.Equal(new[] { "NON SOCI -30%", "SOCI -50%" },
            Testi(("txt_sconto", "-30%"), ("txt_sconto_soci_doppia", "-50%")));
    }

    [Fact]
    public void Solo_lo_sconto_soci_si_mostra_come_SOCI()
    {
        Assert.Equal(new[] { "SOCI -50%" }, Testi(("txt_sconto_SOCI_DOPPIA", "-50%")));
    }

    [Fact]
    public void Senza_sconto_o_con_campi_vuoti_non_si_mostra_niente()
    {
        Assert.Empty(Testi());
        Assert.Empty(Testi(("txt_sconto", "  "), ("prezzo_promo", "€ 1,83")));
    }

    [Fact]
    public void Gli_a_capo_dello_sconto_stampato_diventano_spazi()
    {
        Assert.Equal(new[] { "SCONTO 20%" }, Testi(("txt_sconto", "SCONTO\r\n 20%")));
    }

    // ------------------------------------------------------------------ il piano (PianoAsync)

    private const string Promo = "0624_26_B";

    private static Correggo4Context Contesto(string nomeDb) =>
        new(new DbContextOptionsBuilder<Correggo4Context>()
            .UseInMemoryDatabase(nomeDb)
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);

    /// <summary>
    /// Un volantino di una pagina con tre box: 8001 a doppio sconto, 8002 con uno sconto, 8003 senza.
    /// La finestra del Marketing si apre, e con lei il piano del timone. Torna il piano come lo riceve
    /// il browser del Marketing.
    /// </summary>
    private static async Task<JsonElement> PianoAsync()
    {
        string db = "correggo4-timone-sconti-" + Guid.NewGuid().ToString("N");
        ServizioTimone.Chi agenziaChi, marketingChi;
        int idVol;
        using (var ctx = Contesto(db))
        {
            var agenzia = new Utenti
            {
                Nome = "Agenzia", Cognome = "Prova", Email = "agenzia@prova.local", Username = "agenzia-prova",
                Ruolo = Ruoli.CodiceAgenzia, Attivo = true, DataInserimento = DateTime.UtcNow
            };
            var marketing = new Utenti
            {
                Nome = "Marketing", Cognome = "Prova", Email = "marketing@prova.local", Username = "marketing-prova",
                Ruolo = Ruoli.CodiceGdo, TipoUtenteFico = ServizioTimone.TipoFicoMarketing, Attivo = true,
                DataInserimento = DateTime.UtcNow
            };
            ctx.Utentis.AddRange(agenzia, marketing);

            var oggi = DateTime.UtcNow.Date;
            var vol = new Volantini
            {
                Titolo = "Volantino", Classificazione = Promo, Status = 1, Margini = "0,0,0,0",
                DataValiditaInizio = oggi.AddDays(-2), DataValiditaFine = oggi.AddDays(12), DataScadenza = oggi.AddDays(6)
            };
            ctx.Volantinis.Add(vol);
            await ctx.SaveChangesAsync();
            var versione = new VolantiniVersioni { IdVol = vol.Id, Versione = 1, DataPubblicazione = DateTime.UtcNow };
            ctx.VolantiniVersionis.Add(versione);
            await ctx.SaveChangesAsync();
            var pagina = new VolantiniPagine
            {
                IdVol = vol.Id, IdVersione = versione.Id, Numero = 1, Versione = 1,
                Path = "pag1_v1", PathFisico = $"{Promo}/Volantino/pag1_v1", DataVersione = DateTime.UtcNow
            };
            ctx.VolantiniPagines.Add(pagina);
            await ctx.SaveChangesAsync();

            async Task BoxAsync(string codice, decimal x, params (string Label, string Contenuto)[] campi)
            {
                var box = new VolantiniPagineElementi
                {
                    IdPagina = pagina.Id, LabelInd = "box" + codice, Basecode = codice, Contenuto = "",
                    Larghezza = 60, Altezza = 100, PosizioneX = x, PosizioneY = 0
                };
                ctx.VolantiniPagineElementis.Add(box);
                await ctx.SaveChangesAsync();
                foreach (var (label, contenuto) in campi)
                    ctx.VolantiniPagineElementis.Add(new VolantiniPagineElementi
                    {
                        IdPagina = pagina.Id, IdParent = box.Id, LabelInd = label, Basecode = codice + "_" + label,
                        Contenuto = contenuto
                    });
                await ctx.SaveChangesAsync();
            }

            await BoxAsync("8001", 0, ("prezzo_promo", "€ 10,74"), ("txt_sconto", "-30%"), ("txt_sconto_SOCI_DOPPIA", "-50%"));
            await BoxAsync("8002", 70, ("prezzo_promo", "€ 1,83"), ("txt_sconto", "-20%"));
            await BoxAsync("8003", 140, ("prezzo_promo", "€ 8,32"));

            agenziaChi = new ServizioTimone.Chi(agenzia.Id, agenzia.Ruolo, null, "Agenzia Prova");
            marketingChi = new ServizioTimone.Chi(marketing.Id, marketing.Ruolo, marketing.TipoUtenteFico, "Marketing Prova");
            idVol = vol.Id;
        }

        using (var ctx = Contesto(db))
        {
            var e = await new ServizioTimone(ctx).SalvaFinestraAsync(agenziaChi, Promo,
                DateTime.UtcNow.AddMinutes(-5), DateTime.UtcNow.AddHours(1));
            Assert.True(e.Ok, e.Messaggio);
        }
        using (var ctx = Contesto(db))
        {
            var e = await new ServizioTimone(ctx).PianoAsync(marketingChi, idVol);
            Assert.True(e.Ok, e.Messaggio);
            using var doc = JsonDocument.Parse(JsonSerializer.Serialize(e.Dati));
            return doc.RootElement.Clone();
        }
    }

    private static string[] ScontiDi(JsonElement piano, string codice)
    {
        var voce = piano.GetProperty("voci").EnumerateArray().Single(v => v.GetProperty("codice").GetString() == codice);
        return voce.GetProperty("sconti").EnumerateArray()
            .Select(s => (s.GetProperty("etichetta").ValueKind == JsonValueKind.Null ? "" : s.GetProperty("etichetta").GetString() + " ")
                         + s.GetProperty("testo").GetString())
            .ToArray();
    }

    [Fact]
    public async Task Il_piano_porta_gli_sconti_di_ogni_box()
    {
        var piano = await PianoAsync();

        Assert.Equal(new[] { "NON SOCI -30%", "SOCI -50%" }, ScontiDi(piano, "8001"));
        Assert.Equal(new[] { "-20%" }, ScontiDi(piano, "8002"));
        Assert.Empty(ScontiDi(piano, "8003"));
        // il prezzo resta quello di prima
        var voce = piano.GetProperty("voci").EnumerateArray().Single(v => v.GetProperty("codice").GetString() == "8003");
        Assert.Equal("€ 8,32", voce.GetProperty("prezzo").GetString());
    }

    // ------------------------------------------------------------------ il browser (timone.js)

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
    public void La_scheda_della_casella_mostra_gli_sconti_a_sinistra_del_prezzo()
    {
        string scheda = Funzione(Timone(), "function disegnaScheda(");
        int sconti = scheda.IndexOf("var sconti = rpSconti(v);", StringComparison.Ordinal);
        int prezzo = scheda.IndexOf("pz.className = 'pz';", StringComparison.Ordinal);
        Assert.True(sconti >= 0, "la scheda legge gli sconti del box");
        Assert.True(prezzo > sconti, "gli sconti vengono prima del prezzo, nella stessa riga");
        Assert.Contains("if (sconti.length) {", scheda);
    }

    [Fact]
    public void La_preview_del_report_mostra_gli_sconti_sotto_il_prezzo()
    {
        string sorgente = Timone();
        int pz = sorgente.IndexOf("(v.prezzo ? '<span class=\"pz\">' + rpEsc(v.prezzo) + '</span>' : '') +", StringComparison.Ordinal);
        Assert.True(pz >= 0, "la preview DOPO scrive ancora il prezzo");
        Assert.Contains("rpSconti(v).map(function (t) { return '<span class=\"sc\">' + rpEsc(t) + '</span>'; }).join('')",
            sorgente.Substring(pz, 400));
    }

    [Fact]
    public void Gli_sconti_si_scrivono_con_l_etichetta_se_ce_l_hanno()
    {
        string f = Funzione(Timone(), "function rpSconti(", "\n}\n");
        Assert.Contains("(s.etichetta ? s.etichetta + ' ' : '') + String(s.testo).trim()", f);
        // un box senza sconti non ne ha nessuno
        Assert.Contains("((v && v.sconti) || [])", f);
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
