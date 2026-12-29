using System.Reflection;
using Correggo4.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// TASK-d127ca4e: il 29/12 (Coop) il report completo di un volantino di 40 pagine pesava 28.577.077
/// byte, oltre i 26 MB della rotta del PDF: la lettura del corpo si fermava con un'eccezione e il
/// browser riceveva la pagina d'errore generica, «errore 500» senza un perche'. Ora il corpo dichiarato
/// troppo grande si rifiuta prima di leggerlo con 413 e la busta di sempre, e ogni errore imprevisto
/// della rotta finisce nel log e arriva al browser col suo motivo.
/// </summary>
public class TimonePdfErroriTests
{
    private static object? Campo(ObjectResult r, string nome) =>
        r.Value!.GetType().GetProperty(nome)!.GetValue(r.Value);

    [Fact]
    public void Il_corpo_oltre_26_MB_si_rifiuta_con_413_e_il_motivo()
    {
        var r = TimonePdfController.RispostaPerCorpo(28_577_077);

        Assert.NotNull(r);
        Assert.Equal(413, r!.StatusCode);
        Assert.Equal(false, Campo(r, "ok"));
        Assert.Equal("html_troppo_grande", Campo(r, "codice"));
        Assert.Contains("«Salva come PDF»", (string)Campo(r, "messaggio")!);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(0L)]
    [InlineData(5_000_000L)]
    [InlineData(26L * 1024 * 1024)]
    public void Fino_a_26_MB_o_senza_lunghezza_si_va_avanti(long? lunghezza)
    {
        Assert.Null(TimonePdfController.RispostaPerCorpo(lunghezza));
    }

    [Fact]
    public void La_lettura_oltre_il_limite_resta_un_413_troppo_grande()
    {
        var r = TimonePdfController.RispostaPerErrore(
            new BadHttpRequestException("Request body too large.", StatusCodes.Status413PayloadTooLarge));

        Assert.Equal(413, r.StatusCode);
        Assert.Equal("html_troppo_grande", Campo(r, "codice"));
    }

    [Fact]
    public void Un_errore_imprevisto_arriva_col_suo_motivo()
    {
        var r = TimonePdfController.RispostaPerErrore(new UnauthorizedAccessException("cartella temporanea negata"));

        Assert.Equal(500, r.StatusCode);
        Assert.Equal("errore_imprevisto", Campo(r, "codice"));
        string messaggio = (string)Campo(r, "messaggio")!;
        Assert.Contains("UnauthorizedAccessException: cartella temporanea negata", messaggio);
        Assert.Contains("«Salva come PDF»", messaggio);
    }

    [Fact]
    public void La_rotta_del_PDF_ha_i_due_filtri_e_il_limite_di_26_MB()
    {
        var metodo = typeof(TimonePdfController).GetMethod(nameof(TimonePdfController.Pdf))!;
        Assert.NotNull(metodo.GetCustomAttribute<TimonePdfController.CorpoTroppoGrandeInChiaroAttribute>());
        Assert.NotNull(metodo.GetCustomAttribute<TimonePdfController.ErroriDelPdfInChiaroAttribute>());
        Assert.Equal(26L * 1024 * 1024, TimonePdfController.MassimoCorpo);
    }

    [Fact]
    public void Il_filtro_del_corpo_risponde_prima_della_lettura()
    {
        var http = new DefaultHttpContext();
        http.Request.ContentLength = 28_577_077;
        var contesto = new ResourceExecutingContext(
            new ActionContext(http, new RouteData(), new ActionDescriptor()),
            new List<IFilterMetadata>(), new List<IValueProviderFactory>());

        new TimonePdfController.CorpoTroppoGrandeInChiaroAttribute().OnResourceExecuting(contesto);

        var r = Assert.IsType<ObjectResult>(contesto.Result);
        Assert.Equal(413, r.StatusCode);
    }

    [Fact]
    public void Il_filtro_degli_errori_scrive_nel_log_e_risponde_col_motivo()
    {
        var registro = new RegistroFinto();
        var servizi = new ServiceCollection()
            .AddSingleton<ILogger<TimonePdfController>>(registro)
            .BuildServiceProvider();
        var http = new DefaultHttpContext { RequestServices = servizi };
        var contesto = new ExceptionContext(
            new ActionContext(http, new RouteData(), new ActionDescriptor()), new List<IFilterMetadata>())
        {
            Exception = new InvalidOperationException("motore non avviabile")
        };

        new TimonePdfController.ErroriDelPdfInChiaroAttribute().OnException(contesto);

        Assert.True(contesto.ExceptionHandled);
        var r = Assert.IsType<ObjectResult>(contesto.Result);
        Assert.Equal(500, r.StatusCode);
        var voce = Assert.Single(registro.Voci);
        Assert.Equal(LogLevel.Error, voce.Livello);
        Assert.IsType<InvalidOperationException>(voce.Errore);
    }

    private sealed class RegistroFinto : ILogger<TimonePdfController>
    {
        public readonly List<(LogLevel Livello, Exception? Errore)> Voci = new();
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
                                Func<TState, Exception?, string> formatter) => Voci.Add((logLevel, exception));
    }
}
