using Istanta.Utility;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-f7eb1dd8: lo zip di un pacchetto foto si apre senza login solo con il suo link firmato, per
/// quel file e fino alla scadenza, che e' il periodo di conservazione dei pacchetti.
/// </summary>
public class LinkFirmatoPacchettiTests : IDisposable
{
    private const string Zip = "LP2702_LAZIO_20-01-27_MERCATO_jpg_NUOVE.zip";
    private static readonly DateTime Adesso = new DateTime(2026, 12, 30, 9, 0, 0, DateTimeKind.Utc);
    private static readonly byte[] Chiave = Enumerable.Range(1, 32).Select(i => (byte)i).ToArray();

    private readonly string _cartella = Path.Combine(Path.GetTempPath(), "istanta-chiave-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_cartella))
        {
            Directory.Delete(_cartella, true);
        }
    }

    private static LinkFirmatoPacchetti Link(DateTime adesso, int mesi = 1) => new(Chiave, mesi, () => adesso);

    [Fact]
    public void La_firma_vale_per_il_suo_file_fino_alla_scadenza()
    {
        string firma = Link(Adesso).Firma(Zip);

        Assert.True(Link(Adesso).Valida(Zip, firma));
        Assert.True(Link(Adesso.AddDays(30)).Valida(Zip, firma));
    }

    [Fact]
    public void Dopo_il_periodo_di_conservazione_la_firma_e_scaduta()
    {
        string firma = Link(Adesso, mesi: 1).Firma(Zip);

        Assert.False(Link(Adesso.AddMonths(1).AddSeconds(1)).Valida(Zip, firma));
    }

    [Fact]
    public void La_firma_di_un_pacchetto_non_apre_un_altro_file()
    {
        string firma = Link(Adesso).Firma(Zip);

        Assert.False(Link(Adesso).Valida("LP2702_LAZIO_20-01-27_MERCATO_jpg_TUTTE.zip", firma));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("abc")]
    [InlineData("1999999999.")]
    [InlineData(".abc")]
    [InlineData("-1.abc")]
    public void Una_firma_assente_o_malformata_non_vale(string? firma)
    {
        Assert.False(Link(Adesso).Valida(Zip, firma));
    }

    [Fact]
    public void Una_firma_alterata_o_con_la_scadenza_allungata_non_vale()
    {
        string firma = Link(Adesso).Firma(Zip);
        string[] parti = firma.Split('.');
        string allungata = (long.Parse(parti[0]) + 86400 * 365) + "." + parti[1];
        string alterata = parti[0] + "." + (parti[1][0] == 'A' ? 'B' : 'A') + parti[1][1..];

        Assert.False(Link(Adesso).Valida(Zip, allungata));
        Assert.False(Link(Adesso).Valida(Zip, alterata));
    }

    [Fact]
    public void Una_chiave_diversa_non_riconosce_la_firma()
    {
        string firma = Link(Adesso).Firma(Zip);
        var altra = new LinkFirmatoPacchetti(Enumerable.Repeat((byte)7, 32).ToArray(), 1, () => Adesso);

        Assert.False(altra.Valida(Zip, firma));
    }

    [Fact]
    public void Senza_sessione_si_apre_solo_uno_zip_direttamente_in_exported_files()
    {
        var link = Link(Adesso);

        Assert.True(link.ConsenteSenzaSessione("/exported_files/" + Zip, link.Firma(Zip)));
    }

    [Theory]
    [InlineData("/exported_files/confronto.csv", "confronto.csv")]
    [InlineData("/external_source/Edro21/SourceCustomPlugin.json", "SourceCustomPlugin.json")]
    [InlineData("/external_source/" + Zip, Zip)]
    [InlineData("/_exported_files/" + Zip, Zip)]
    [InlineData("/Exported_Files/" + Zip, Zip)]
    [InlineData("//exported_files/" + Zip, Zip)]
    [InlineData("/exported_files/../external_source/" + Zip, Zip)]
    [InlineData("/exported_files/sotto/" + Zip, Zip)]
    [InlineData("/exported_files/..\\external_source\\" + Zip, Zip)]
    [InlineData("/exported_files/" + Zip + ".", Zip + ".")]
    [InlineData("/exported_files/" + Zip + " ", Zip + " ")]
    [InlineData("/exported_files/.chiave.zip", ".chiave.zip")]
    [InlineData("/exported_files/", "")]
    public void Ogni_altro_percorso_resta_alla_regola_della_sessione_anche_con_una_firma_valida(string percorso, string firmato)
    {
        var link = Link(Adesso);

        Assert.False(link.ConsenteSenzaSessione(percorso, link.Firma(firmato)));
    }

    [Fact]
    public void L_url_porta_il_nome_e_la_firma()
    {
        var link = Link(Adesso);

        string url = link.Url("/istanta", "pacchetto con spazi.zip");

        Assert.StartsWith("/istanta/exported_files/pacchetto%20con%20spazi.zip?t=", url);
        string firma = url[(url.IndexOf("?t=") + 3)..];
        Assert.True(link.Valida("pacchetto con spazi.zip", firma));
        Assert.DoesNotContain("+", firma);
        Assert.DoesNotContain("/", firma);
        Assert.DoesNotContain("=", firma);
    }

    [Fact]
    public void La_chiave_si_crea_una_volta_e_resta_dopo_un_riavvio()
    {
        string firma = LinkFirmatoPacchetti.DaCartella(_cartella, 1, () => Adesso).Firma(Zip);

        Assert.True(File.Exists(Path.Combine(_cartella, LinkFirmatoPacchetti.NomeFileChiave)));
        // Un'altra istanza, come dopo un riavvio, legge la stessa chiave.
        Assert.True(LinkFirmatoPacchetti.DaCartella(_cartella, 1, () => Adesso).Valida(Zip, firma));
    }

    [Fact]
    public void Senza_cartella_configurata_la_chiave_resta_in_memoria()
    {
        var link = LinkFirmatoPacchetti.DaCartella("", 1, () => Adesso);

        Assert.True(link.Valida(Zip, link.Firma(Zip)));
    }
}
