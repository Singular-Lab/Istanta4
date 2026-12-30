using System.Text.Json;
using Istanta.MiddleWare;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Session;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Xunit;
using static Istanta.MiddleWare.ProtezioneFileStatici;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-bd956007: i JSON di external_source, gli import e gli export uscivano senza login, perche'
/// UseStaticFiles viene prima della sessione. Qui la regola sui percorsi, il provider che nasconde le
/// cartelle protette allo UseStaticFiles principale e la pipeline vera, con una wwwroot temporanea.
/// </summary>
public class ProtezioneFileStaticiTests : IDisposable
{
    private readonly string _wwwroot;
    /// TASK-214d1ddc: la cartella dei dati fuori da wwwroot, come /data in Docker.
    private readonly string _dati;

    public ProtezioneFileStaticiTests()
    {
        _wwwroot = Path.Combine(Path.GetTempPath(), "istanta-wwwroot-" + Guid.NewGuid().ToString("N"));
        Scrivi("css/site.css", "body{}");
        Scrivi("external_source/Cliente/SourceEtichette.json", "{\"regole\":[]}");
        Scrivi("exported_files/confronto.csv", "a;b");
        Scrivi("exported_files/" + Zip, "zip");
        Scrivi("imported_files/import.xlsx", "x");
        Scrivi("ficoContexts/Cliente/nuovaLavorazione.json", "{}");
        Scrivi("external_lib/AgenziaLib.dll", "dll");

        _dati = Path.Combine(Path.GetTempPath(), "istanta-dati-" + Guid.NewGuid().ToString("N"));
        ScriviIn(_dati, "exported_files/" + Zip, "zip esterno");
        ScriviIn(_dati, "exported_files/confronto.csv", "csv esterno");
        ScriviIn(_dati, "exported_files/sotto/vuoto.txt", "");
        ScriviIn(_dati, "imported_files/lista.xlsx", "xlsx esterno");
        ScriviIn(_dati, "segreto.txt", "segreto");
    }

    public void Dispose()
    {
        Directory.Delete(_wwwroot, recursive: true);
        Directory.Delete(_dati, recursive: true);
    }

    // --- la regola sui percorsi ---

    [Theory]
    [InlineData("/external_source/Cliente/SourceEtichette.json")]
    [InlineData("/exported_files/confronto.csv")]
    [InlineData("/_exported_files/vecchio.csv")]
    [InlineData("/imported_files/import.xlsx")]
    [InlineData("/External_Source/Cliente/SourceEtichette.json")]
    [InlineData("//external_source/Cliente/SourceEtichette.json")]
    [InlineData("///exported_files/confronto.csv")]
    [InlineData("\\external_source\\Cliente\\SourceEtichette.json")]
    [InlineData("/external_source./Cliente/SourceEtichette.json")]
    [InlineData("/external_source /Cliente/SourceEtichette.json")]
    [InlineData("/external_source")]
    [InlineData("external_source/Cliente/SourceEtichette.json")]
    [InlineData("/css/..\\external_source/Cliente/SourceEtichette.json")]
    [InlineData("/css/../external_source/Cliente/SourceEtichette.json")]
    [InlineData("/./external_source/Cliente/SourceEtichette.json")]
    public void Le_cartelle_dei_clienti_vogliono_la_sessione_in_ogni_forma_del_percorso(string percorso)
    {
        Assert.Equal(Accesso.ConSessione, AccessoDi(percorso));
    }

    [Theory]
    [InlineData("/ficoContexts/Cliente/nuovaLavorazione.json")]
    [InlineData("/FICOCONTEXTS/Cliente/nuovaLavorazione.json")]
    [InlineData("/external_lib/AgenziaLib.dll")]
    [InlineData("//External_Lib./AgenziaLib.dll")]
    [InlineData("/EXTERN~1/Cliente/SourceEtichette.json")]
    [InlineData("/css/..\\ficoContexts/Cliente/nuovaLavorazione.json")]
    [InlineData("/../wwwroot/css/site.css")]
    [InlineData("/css/..\\..\\appsettings.json")]
    [InlineData("/.../external_source/Cliente/SourceEtichette.json")]
    [InlineData("/css/.. /external_source/Cliente/SourceEtichette.json")]
    public void Le_cartelle_del_solo_server_e_i_nomi_corti_sono_negati(string percorso)
    {
        Assert.Equal(Accesso.Negato, AccessoDi(percorso));
    }

    [Theory]
    [InlineData("/css/site.css")]
    [InlineData("/js/etichette.js")]
    [InlineData("/lib/jquery/jquery.min.js")]
    [InlineData("/img/logo.png")]
    [InlineData("/")]
    [InlineData("")]
    [InlineData(null)]
    [InlineData("/css/external_source/finto.css")]
    [InlineData("/external_sources/x.json")]
    [InlineData("/external_source/../css/site.css")]
    public void Il_resto_di_wwwroot_resta_pubblico(string? percorso)
    {
        Assert.Equal(Accesso.Pubblico, AccessoDi(percorso));
    }

    // --- il provider dello UseStaticFiles principale ---

    [Fact]
    public void Il_provider_principale_non_trova_i_file_protetti()
    {
        var provider = new FileSenzaCartelleProtette(new PhysicalFileProvider(_wwwroot), _wwwroot);

        Assert.True(provider.GetFileInfo("/css/site.css").Exists);
        Assert.False(provider.GetFileInfo("/external_source/Cliente/SourceEtichette.json").Exists);
        Assert.False(provider.GetFileInfo("//external_source/Cliente/SourceEtichette.json").Exists);
        Assert.False(provider.GetFileInfo("/external_lib/AgenziaLib.dll").Exists);
        Assert.False(provider.GetDirectoryContents("/exported_files").Exists);
        Assert.True(provider.GetDirectoryContents("/css").Exists);
    }

    [Fact]
    public void Il_provider_principale_ricontrolla_dove_il_file_system_ha_risolto_il_percorso()
    {
        //come Windows con "/css/..\\external_source/...": il percorso sembra di css, il file e' in external_source
        var deviato = new ProviderDeviato(new PhysicalFileProvider(_wwwroot), "external_source/Cliente/SourceEtichette.json");
        var provider = new FileSenzaCartelleProtette(deviato, _wwwroot);

        Assert.True(deviato.GetFileInfo("/css/qualunque.json").Exists);
        Assert.False(provider.GetFileInfo("/css/qualunque.json").Exists);
    }

    [Fact]
    public void I_file_fuori_da_wwwroot_del_provider_restano_serviti()
    {
        //in sviluppo WebRootFileProvider serve anche gli static web assets, come Istanta.styles.css in obj
        string altrove = Path.Combine(Path.GetTempPath(), "istanta-assets-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(altrove);
        try
        {
            File.WriteAllText(Path.Combine(altrove, "Istanta.styles.css"), "a{}");
            var provider = new FileSenzaCartelleProtette(new ProviderDeviato(new PhysicalFileProvider(altrove), "Istanta.styles.css"), _wwwroot);

            Assert.True(provider.GetFileInfo("/Istanta.styles.css").Exists);
        }
        finally
        {
            Directory.Delete(altrove, recursive: true);
        }
    }

    // --- la pipeline ---

    [Theory]
    [InlineData("/external_source/Cliente/SourceEtichette.json")]
    [InlineData("//external_source/Cliente/SourceEtichette.json")]
    [InlineData("/exported_files/confronto.csv")]
    [InlineData("/imported_files/import.xlsx")]
    public async Task Senza_sessione_i_file_dei_clienti_non_escono(string percorso)
    {
        var risposta = await Richiedi(percorso, conSessione: false);

        Assert.Equal(StatusCodes.Status400BadRequest, risposta.Stato);
        using var json = JsonDocument.Parse(risposta.Corpo);
        Assert.False(json.RootElement.GetProperty("login").GetBoolean());
        Assert.Equal("no_login", json.RootElement.GetProperty("error").GetString());
    }

    [Fact]
    public async Task Con_la_sessione_il_file_esce_senza_cache_condivisa()
    {
        var risposta = await Richiedi("/external_source/Cliente/SourceEtichette.json", conSessione: true);

        Assert.Equal(StatusCodes.Status200OK, risposta.Stato);
        Assert.Equal("{\"regole\":[]}", risposta.Corpo);
        Assert.Equal("no-store, private", risposta.CacheControl);
    }

    [Theory]
    [InlineData("/ficoContexts/Cliente/nuovaLavorazione.json")]
    [InlineData("/external_lib/AgenziaLib.dll")]
    public async Task I_file_del_solo_server_non_escono_neanche_con_la_sessione(string percorso)
    {
        var risposta = await Richiedi(percorso, conSessione: true);

        Assert.Equal(StatusCodes.Status404NotFound, risposta.Stato);
        Assert.Equal("", risposta.Corpo);
        Assert.Equal(0, risposta.SessioniAperte);
    }

    [Fact]
    public async Task I_file_pubblici_escono_senza_aprire_la_sessione()
    {
        var risposta = await Richiedi("/css/site.css", conSessione: true);

        Assert.Equal(StatusCodes.Status200OK, risposta.Stato);
        Assert.Equal("body{}", risposta.Corpo);
        Assert.Null(risposta.CacheControl);
        Assert.Equal(0, risposta.SessioniAperte);
    }

    [Fact]
    public async Task Un_percorso_pubblico_inesistente_prosegue_nella_pipeline()
    {
        var risposta = await Richiedi("/Home/Index", conSessione: false);

        Assert.Equal(StatoDelResto, risposta.Stato);
    }

    // --- TASK-f7eb1dd8: lo zip del pacchetto foto con il link firmato ---

    [Fact]
    public async Task Lo_zip_del_pacchetto_con_il_link_firmato_esce_senza_sessione()
    {
        var risposta = await Richiedi("/exported_files/" + Zip, conSessione: false, firma: Link.Firma(Zip));

        Assert.Equal(StatusCodes.Status200OK, risposta.Stato);
        Assert.Equal("zip", risposta.Corpo);
        Assert.Equal("no-store, private", risposta.CacheControl);
    }

    [Fact]
    public async Task Lo_zip_del_pacchetto_senza_firma_vuole_ancora_la_sessione()
    {
        Assert.Equal(StatusCodes.Status400BadRequest, (await Richiedi("/exported_files/" + Zip, conSessione: false)).Stato);
        Assert.Equal(StatusCodes.Status200OK, (await Richiedi("/exported_files/" + Zip, conSessione: true)).Stato);
    }

    [Fact]
    public async Task La_firma_di_un_pacchetto_non_apre_gli_altri_file_protetti()
    {
        var csv = await Richiedi("/exported_files/confronto.csv", conSessione: false, firma: Link.Firma("confronto.csv"));
        var config = await Richiedi("/external_source/Cliente/SourceEtichette.json", conSessione: false, firma: Link.Firma("SourceEtichette.json"));
        var altroZip = await Richiedi("/exported_files/" + Zip, conSessione: false, firma: Link.Firma("altro.zip"));

        Assert.Equal(StatusCodes.Status400BadRequest, csv.Stato);
        Assert.Equal(StatusCodes.Status400BadRequest, config.Stato);
        Assert.Equal(StatusCodes.Status400BadRequest, altroZip.Stato);
        Assert.DoesNotContain("regole", config.Corpo);
    }

    // --- TASK-214d1ddc: esportazioni e importazioni fuori da wwwroot, come in Docker (/data/...) ---

    [Fact]
    public async Task Lo_zip_nella_cartella_esterna_esce_con_il_link_firmato()
    {
        var risposta = await RichiediConCartelleEsterne("/exported_files/" + Zip, conSessione: false, firma: Link.Firma(Zip));

        Assert.Equal(StatusCodes.Status200OK, risposta.Stato);
        Assert.Equal("zip esterno", risposta.Corpo);
        Assert.Equal("no-store, private", risposta.CacheControl);
    }

    [Fact]
    public async Task Senza_firma_ne_sessione_la_cartella_esterna_resta_chiusa()
    {
        var zip = await RichiediConCartelleEsterne("/exported_files/" + Zip, conSessione: false);
        var csv = await RichiediConCartelleEsterne("/exported_files/confronto.csv", conSessione: false, firma: Link.Firma("confronto.csv"));
        var import = await RichiediConCartelleEsterne("/imported_files/lista.xlsx", conSessione: false);

        Assert.Equal(StatusCodes.Status400BadRequest, zip.Stato);
        Assert.Equal(StatusCodes.Status400BadRequest, csv.Stato);
        Assert.Equal(StatusCodes.Status400BadRequest, import.Stato);
        Assert.DoesNotContain("esterno", zip.Corpo + csv.Corpo + import.Corpo);
    }

    [Fact]
    public async Task Con_la_sessione_escono_i_file_delle_cartelle_esterne()
    {
        var csv = await RichiediConCartelleEsterne("/exported_files/confronto.csv", conSessione: true);
        var import = await RichiediConCartelleEsterne("/imported_files/lista.xlsx", conSessione: true);

        Assert.Equal(StatusCodes.Status200OK, csv.Stato);
        Assert.Equal("csv esterno", csv.Corpo);
        Assert.Equal(StatusCodes.Status200OK, import.Stato);
        Assert.Equal("xlsx esterno", import.Corpo);
    }

    [Theory]
    [InlineData("/exported_files/../segreto.txt")]
    [InlineData("/exported_files/..%2Fsegreto.txt")]
    [InlineData("/exported_files/sotto/../../segreto.txt")]
    public async Task Dalla_cartella_esterna_non_si_esce_neanche_con_la_sessione(string percorso)
    {
        var risposta = await RichiediConCartelleEsterne(percorso, conSessione: true);

        Assert.NotEqual(StatusCodes.Status200OK, risposta.Stato);
        Assert.DoesNotContain("segreto", risposta.Corpo);
    }

    [Fact]
    public void Una_cartella_dentro_wwwroot_o_inesistente_non_si_aggiunge()
    {
        Assert.Null(CartellaFuoriDaWwwroot(Path.Combine(_wwwroot, "exported_files"), _wwwroot));
        Assert.Null(CartellaFuoriDaWwwroot(Path.Combine(_wwwroot, "exported_files") + Path.DirectorySeparatorChar, _wwwroot));
        Assert.Null(CartellaFuoriDaWwwroot(Path.Combine(_dati, "non_esiste"), _wwwroot));
        Assert.Null(CartellaFuoriDaWwwroot("", _wwwroot));
        Assert.Equal(Path.GetFullPath(Path.Combine(_dati, "exported_files")),
            CartellaFuoriDaWwwroot(Path.Combine(_dati, "exported_files"), _wwwroot));
    }

    [Fact]
    public async Task Con_le_esportazioni_dentro_wwwroot_resta_tutto_come_prima()
    {
        var risposta = await Richiedi("/exported_files/" + Zip, conSessione: false, firma: Link.Firma(Zip),
            cartelleEsterne: new Dictionary<string, string?> { ["exported_files"] = Path.Combine(_wwwroot, "exported_files") });

        Assert.Equal(StatusCodes.Status200OK, risposta.Stato);
        Assert.Equal("zip", risposta.Corpo);
    }

    private Task<Risposta> RichiediConCartelleEsterne(string percorso, bool conSessione, string? firma = null)
    {
        return Richiedi(percorso, conSessione, firma, new Dictionary<string, string?>
        {
            ["exported_files"] = Path.Combine(_dati, "exported_files"),
            ["imported_files"] = Path.Combine(_dati, "imported_files")
        });
    }

    // --- supporto ---

    private const string Zip = "LP2702_LAZIO_20-01-27_MERCATO_jpg_NUOVE.zip";

    private static readonly Istanta.Utility.LinkFirmatoPacchetti Link =
        new(Enumerable.Range(1, 32).Select(i => (byte)i).ToArray(), 1);

    /// <summary>Il codice con cui risponde il resto della pipeline (al posto di MVC e LoginMiddleWare).</summary>
    private const int StatoDelResto = 299;

    private sealed record Risposta(int Stato, string Corpo, string? CacheControl, int SessioniAperte);

    private async Task<Risposta> Richiedi(string percorso, bool conSessione, string? firma = null,
        IReadOnlyDictionary<string, string?>? cartelleEsterne = null)
    {
        var store = new StoreFinto(conSessione);
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDataProtection();
        services.AddDistributedMemoryCache();
        services.AddSingleton<ISessionStore>(store);
        services.AddSession();
        services.AddSingleton(Link);
        var provider = new PhysicalFileProvider(_wwwroot);
        services.AddSingleton<IWebHostEnvironment>(new AmbienteFinto { WebRootFileProvider = provider });
        using var serviceProvider = services.BuildServiceProvider();

        var app = new ApplicationBuilder(serviceProvider);
        ProtezioneFileStatici.Configura(app, provider, _wwwroot, cartelleEsterne);
        app.Run(context =>
        {
            context.Response.StatusCode = StatoDelResto;
            return Task.CompletedTask;
        });
        var pipeline = app.Build();

        var context = new DefaultHttpContext { RequestServices = serviceProvider };
        context.Request.Method = "GET";
        context.Request.Path = new PathString(percorso);
        if (firma != null)
        {
            context.Request.QueryString = QueryString.Create(Istanta.Utility.LinkFirmatoPacchetti.ParametroFirma, firma);
        }
        var corpo = new MemoryStream();
        context.Response.Body = corpo;

        await pipeline(context);

        return new Risposta(
            context.Response.StatusCode,
            System.Text.Encoding.UTF8.GetString(corpo.ToArray()),
            context.Response.Headers.CacheControl.ToString() is { Length: > 0 } cache ? cache : null,
            store.Aperte);
    }

    private static void ScriviIn(string radice, string relativo, string contenuto)
    {
        string percorso = Path.Combine(radice, relativo);
        Directory.CreateDirectory(Path.GetDirectoryName(percorso)!);
        File.WriteAllText(percorso, contenuto);
    }

    private void Scrivi(string relativo, string contenuto)
    {
        string percorso = Path.Combine(_wwwroot, relativo);
        Directory.CreateDirectory(Path.GetDirectoryName(percorso)!);
        File.WriteAllText(percorso, contenuto);
    }

    /// <summary>Lo store di sessione: con l'utente loggato restituisce una sessione con "id", e conta le aperture.</summary>
    private sealed class StoreFinto(bool loggato) : ISessionStore
    {
        public int Aperte { get; private set; }

        public ISession Create(string sessionKey, TimeSpan idleTimeout, TimeSpan ioTimeout, Func<bool> tryEstablishSession, bool isNewSessionKey)
        {
            Aperte++;
            return new SessioneFinta(loggato ? new Dictionary<string, byte[]> { ["id"] = "42"u8.ToArray() } : []);
        }
    }

    private sealed class SessioneFinta(Dictionary<string, byte[]> valori) : ISession
    {
        public bool IsAvailable => true;
        public string Id => "sessione-di-prova";
        public IEnumerable<string> Keys => valori.Keys;
        public Task LoadAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task CommitAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
        public bool TryGetValue(string key, out byte[] value) => valori.TryGetValue(key, out value!);
        public void Set(string key, byte[] value) => valori[key] = value;
        public void Remove(string key) => valori.Remove(key);
        public void Clear() => valori.Clear();
    }

    /// <summary>Un provider che risolve ogni percorso nello stesso file, come fa il file system con un percorso
    /// che la regola legge in un modo e il disco in un altro.</summary>
    private sealed class ProviderDeviato(IFileProvider interno, string destinazione) : IFileProvider
    {
        public IFileInfo GetFileInfo(string subpath) => interno.GetFileInfo(destinazione);
        public IDirectoryContents GetDirectoryContents(string subpath) => interno.GetDirectoryContents(subpath);
        public Microsoft.Extensions.Primitives.IChangeToken Watch(string filter) => interno.Watch(filter);
    }

    private sealed class AmbienteFinto : IWebHostEnvironment
    {
        public string WebRootPath { get; set; } = "";
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
        public string ApplicationName { get; set; } = "Istanta";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
        public string ContentRootPath { get; set; } = "";
        public string EnvironmentName { get; set; } = "Test";
    }
}
