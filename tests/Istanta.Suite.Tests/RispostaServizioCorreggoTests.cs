using Istanta.Controllers;
using Istanta.Models;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-d0adc1d8: all'export verso Correggo Fidelity restituisce a Istanta la risposta del servizio Correggo,
/// in "rispostaServizio" se l'invio e' riuscito e in "details.rispostaServizio" dell'errore se e' fallito.
/// Istanta la passa al Plugin cosi' com'e', qualunque forma abbia; senza, il risultato resta quello di prima.
/// </summary>
public class RispostaServizioCorreggoTests
{
    [Fact]
    public void Invio_riuscito_la_risposta_di_Correggo4_passa_intera()
    {
        const string corpo = "{\"success\":true,\"rispostaServizio\":{\"result\":\"ok\",\"errorDetails\":\"\",\"error_detail\":\"\"}}";

        JToken? risposta = FicoProcessController.RispostaServizioDaFidelity(corpo, true);

        Assert.True(JToken.DeepEquals(JObject.Parse("{\"result\":\"ok\",\"errorDetails\":\"\",\"error_detail\":\"\"}"), risposta));
    }

    [Fact]
    public void Un_servizio_con_un_formato_diverso_passa_con_i_suoi_campi()
    {
        const string corpo = "{\"success\":true,\"rispostaServizio\":{\"stato\":\"accettato\",\"volantino\":{\"id\":7,\"pagine\":12},\"avvisi\":[\"pagina 4 senza box\"]}}";

        JToken? risposta = FicoProcessController.RispostaServizioDaFidelity(corpo, true);

        Assert.Equal("accettato", (string?)risposta!["stato"]);
        Assert.Equal(7, (int)risposta["volantino"]!["id"]!);
        Assert.Equal("pagina 4 senza box", (string?)risposta["avvisi"]![0]);
    }

    [Fact]
    public void Invio_fallito_la_risposta_si_prende_dai_details_dell_errore()
    {
        const string corpo = "{\"name\":\"ExternalApiError\",\"message\":\"Correggo: volantino bloccato\",\"httpStatus\":502," +
                             "\"details\":{\"service\":\"CORREGGO\",\"endpoint\":\"/UploadVolFromFP.ashx\",\"statusCode\":200," +
                             "\"rispostaServizio\":{\"result\":\"error\",\"errorDetails\":\"volantino bloccato\",\"error_detail\":\"volantino bloccato\"}}}";

        JToken? risposta = FicoProcessController.RispostaServizioDaFidelity(corpo, false);

        Assert.Equal("volantino bloccato", (string?)risposta!["errorDetails"]);
    }

    [Fact]
    public void Una_risposta_di_solo_testo_passa_come_testo()
    {
        const string corpo = "{\"message\":\"Correggo: Servizio in manutenzione\",\"details\":{\"rispostaServizio\":\"Servizio in manutenzione fino alle 18\"}}";

        JToken? risposta = FicoProcessController.RispostaServizioDaFidelity(corpo, false);

        Assert.Equal(JTokenType.String, risposta!.Type);
        Assert.Equal("Servizio in manutenzione fino alle 18", (string?)risposta);
    }

    [Theory]
    [InlineData("{\"success\":true}", true)]                                   // altri tipi di export, o Fidelity di prima
    [InlineData("{\"success\":true,\"rispostaServizio\":null}", true)]
    [InlineData("", true)]
    [InlineData(null, true)]
    [InlineData("Internal Server Error", false)]                               // corpo non JSON
    [InlineData("[1,2]", true)]                                                // JSON ma non un oggetto
    [InlineData("{\"message\":\"Si e' verificato un errore imprevisto\"}", false)]
    [InlineData("{\"message\":\"x\",\"details\":\"testo\"}", false)]           // details che non e' un oggetto
    [InlineData("{\"rispostaServizio\":{\"result\":\"ok\"}}", false)]         // con l'errore conta solo details
    public void Senza_risposta_del_servizio_resta_null(string? corpo, bool riuscita)
    {
        Assert.Null(FicoProcessController.RispostaServizioDaFidelity(corpo, riuscita));
    }

    [Fact]
    public void Senza_risposta_il_risultato_per_il_Plugin_e_quello_di_prima()
    {
        string json = JsonConvert.SerializeObject(new FicoExportLavorazioneResult { esito = true });

        Assert.Equal("{\"esito\":true,\"error\":null}", json);
    }

    [Fact]
    public void Con_la_risposta_il_Plugin_la_riceve_come_oggetto_JSON()
    {
        var result = new FicoExportLavorazioneResult
        {
            esito = true,
            rispostaServizio = JObject.Parse("{\"result\":\"ok\",\"volantino\":{\"id\":42}}")
        };

        JObject perIlPlugin = JObject.Parse(JsonConvert.SerializeObject(result));

        Assert.Equal(JTokenType.Object, perIlPlugin["rispostaServizio"]!.Type);
        Assert.Equal(42, (int)perIlPlugin["rispostaServizio"]!["volantino"]!["id"]!);
    }
}
