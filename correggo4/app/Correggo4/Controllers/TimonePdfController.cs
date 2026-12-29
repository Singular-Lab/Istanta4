using System.Security.Claims;
using System.Text;
using Correggo4.Servizi;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Correggo4.Controllers;

/// <summary>
/// LA ROTTA CHE SCARICA IL REPORT IN PDF (j315).
///
/// Michele, 29/09: «quando faccio esporta pdf deve andare direttamente nei download.. fine non
/// devi fare nient'altro».
///
/// Sta in un file suo e non dentro TimoneController per due motivi: e' l'unica rotta del timone
/// che NON risponde con la busta { ok, codice, messaggio, dati } - risponde con un file, che e'
/// proprio il punto - e cosi' il controller del timone non si tocca.
///
/// COME FUNZIONA, tutto in fila: il browser disegna il report (e' lui che ha il piano e le foto),
/// ci mette dentro le immagini come data:, e manda l'HTML qui. Qui si controlla chi chiede, si
/// passa l'HTML al motore di stampa (Servizi/ServizioPdf.cs) e si rimanda il PDF come ALLEGATO:
/// e' quello che fa scendere il file nei Download senza aprire nessuna finestra.
///
/// PERCHE' L'HTML LO MANDA IL BROWSER e non lo rifa' il server: il report e' disegnato da
/// wwwroot/js/timone.js. Se lo rifacesse anche il server, da domani ci sarebbero due report che si
/// allontanano a ogni ritocco. Cosi' invece quello che si scarica e' esattamente quello che si
/// vede a schermo, sempre, per costruzione.
/// </summary>
[Authorize]
[ApiController]
[Route("Timone")]
[AutoValidateAntiforgeryToken]
public sealed class TimonePdfController : ControllerBase
{
    private readonly ServizioTimone servizio;

    public TimonePdfController(ServizioTimone servizio) => this.servizio = servizio;

    /// <summary>Il foglio da mettere nel PDF e come si deve chiamare il file.</summary>
    public sealed record Richiesta(string? Html, string? Nome);

    /// <summary>I20-1191: chi puo' scaricare il PDF del report: l'Agenzia e il Marketing, non il Category.</summary>
    public static bool PuoScaricare(ServizioTimone.Chi chi) => chi.Agenzia || chi.Marketing;

    /// <summary>Il corpo piu' grande che la rotta del PDF accetta: l'HTML del report con le immagini dentro.</summary>
    public const long MassimoCorpo = 26 * 1024 * 1024;

    public const string MessaggioTroppoGrande =
        "Il report e' troppo grande per essere spedito al server. Usa STAMPA e scegli «Salva come PDF».";

    [HttpPost("{idVol:int}/Pdf")]
    [RequestSizeLimit(MassimoCorpo)]
    [CorpoTroppoGrandeInChiaro]
    [ErroriDelPdfInChiaro]
    public async Task<IActionResult> Pdf(int idVol, [FromBody] Richiesta? corpo)
    {
        if (!short.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out short idUtente))
            return StatusCode(401, new { ok = false, codice = "non_autenticato",
                                         messaggio = "Sessione scaduta: rientra." });

        var chi = await servizio.ChiAsync(idUtente);
        if (chi == null)
            return StatusCode(401, new { ok = false, codice = "non_autenticato",
                                         messaggio = "Utente non attivo." });

        // Il report delle modifiche era solo dell'Agenzia (j312). Da I20-1191 lo scarica anche il
        // Marketing, col pulsante REPORT COMPLETO dell'editor. La rotta lo controlla comunque: un
        // pulsante nascosto non e' una serratura.
        if (!PuoScaricare(chi))
            return StatusCode(403, new { ok = false, codice = "non_autorizzato",
                                         messaggio = "Il report del menabò avanzato lo scaricano l'Agenzia e il Marketing." });

        // Si riusa il controllo che c'e' gia': PianoAsync risponde 404 se il volantino non
        // esiste e 403 se chi chiede non c'entra niente col timone. NON garantisce che un piano
        // sia stato aperto - per un volantino senza timone risponde «esiste: false» e va bene
        // cosi' - ma il pulsante, in quel caso, non c'e' nemmeno (vedi carica() in timone.js).
        var piano = await servizio.PianoAsync(chi, idVol);
        if (!piano.Ok)
            return StatusCode(piano.Http, new { ok = false, codice = piano.Codice,
                                                messaggio = piano.Messaggio });

        var esito = await ServizioPdf.DaHtmlAsync(corpo?.Html, HttpContext.RequestAborted);
        if (!esito.Ok)
            return StatusCode(esito.Codice == "html_troppo_grande" ? 413 : 500,
                              new { ok = false, codice = esito.Codice, messaggio = esito.Messaggio });

        return File(esito.Dati, "application/pdf", NomeFile(corpo?.Nome));
    }

    /// <summary>
    /// TASK-d127ca4e: un corpo piu' grande del limite si rifiuta PRIMA di leggerlo, con la busta di
    /// sempre e 413. Prima la lettura si fermava a 26 MB con un'eccezione, e il browser riceveva la
    /// pagina d'errore generica: «Il server non ha fatto il PDF (errore 500)», senza un perche'
    /// (29/12, Coop, volantino 145 di 40 pagine: 28.577.077 byte). Null = si va avanti.
    /// </summary>
    public static ObjectResult? RispostaPerCorpo(long? lunghezza) =>
        lunghezza > MassimoCorpo
            ? new ObjectResult(new { ok = false, codice = "html_troppo_grande", messaggio = MessaggioTroppoGrande }) { StatusCode = 413 }
            : null;

    /// <summary>
    /// TASK-d127ca4e: un errore che la rotta non si aspettava - la lettura del corpo che supera il
    /// limite senza averlo dichiarato, il motore che non si riesce ad avviare, la cartella temporanea
    /// che non si puo' scrivere - risponde con la busta di sempre e il motivo, invece della pagina
    /// d'errore generica. Il corpo oltre il limite resta un 413 «troppo grande».
    /// </summary>
    public static ObjectResult RispostaPerErrore(Exception e)
    {
        if (e is BadHttpRequestException b && b.StatusCode == StatusCodes.Status413PayloadTooLarge)
            return new ObjectResult(new { ok = false, codice = "html_troppo_grande", messaggio = MessaggioTroppoGrande }) { StatusCode = 413 };
        return new ObjectResult(new
        {
            ok = false,
            codice = "errore_imprevisto",
            messaggio = "Il server non ha potuto fare il PDF (" + e.GetType().Name + ": " + e.Message +
                        "). Usa STAMPA e scegli «Salva come PDF»."
        }) { StatusCode = 500 };
    }

    /// <summary>Rifiuta il corpo dichiarato troppo grande prima che si legga (vedi RispostaPerCorpo).</summary>
    [AttributeUsage(AttributeTargets.Method)]
    public sealed class CorpoTroppoGrandeInChiaroAttribute : Attribute, IResourceFilter
    {
        public void OnResourceExecuting(ResourceExecutingContext context)
        {
            var risposta = RispostaPerCorpo(context.HttpContext.Request.ContentLength);
            if (risposta != null) context.Result = risposta;
        }

        public void OnResourceExecuted(ResourceExecutedContext context) { }
    }

    /// <summary>
    /// Gli errori imprevisti della rotta, anche quelli della lettura del corpo: nel log con lo stack,
    /// e al browser il motivo (vedi RispostaPerErrore).
    /// </summary>
    [AttributeUsage(AttributeTargets.Method)]
    public sealed class ErroriDelPdfInChiaroAttribute : Attribute, IExceptionFilter
    {
        public void OnException(ExceptionContext context)
        {
            var log = context.HttpContext.RequestServices.GetService<ILogger<TimonePdfController>>();
            log?.LogError(context.Exception, "Report del timone in PDF non fatto: {Percorso}", context.HttpContext.Request.Path);
            context.Result = RispostaPerErrore(context.Exception);
            context.ExceptionHandled = true;
        }
    }

    /// <summary>
    /// Il nome del file come lo propone il browser. Arriva dal browser (lo costruisce timone.js:
    /// «Report timone - volantino - v1 - 29-09-2026»), ma non si fida: si tengono solo caratteri
    /// buoni per un nome di file. Senza questa pulizia un titolo con uno slash dentro spezzerebbe
    /// l'intestazione Content-Disposition.
    /// </summary>
    private static string NomeFile(string? proposto)
    {
        string n = (proposto ?? "").Trim();
        var buono = new StringBuilder(n.Length);
        foreach (char c in n)
        {
            if (char.IsControl(c)) continue;
            if (c == '/' || c == '\\' || c == ':' || c == '*' || c == '?' || c == '"' ||
                c == '<' || c == '>' || c == '|') { buono.Append(' '); continue; }
            buono.Append(c);
        }
        n = buono.ToString().Trim();
        while (n.Contains("  ")) n = n.Replace("  ", " ");
        if (n.Length == 0) n = "Report timone";
        if (n.Length > 120) n = n.Substring(0, 120).Trim();
        return n.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) ? n : n + ".pdf";
    }
}
