using Istanta.Models;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Primitives;

namespace Istanta.MiddleWare
{
    /// <summary>
    /// TASK-bd956007: i file di wwwroot che non devono uscire senza login. UseStaticFiles viene prima della
    /// sessione e di LoginMiddleWare, quindi serviva a chiunque external_source (regole e configurazione del
    /// cliente), exported_files (zip delle foto, CSV dei confronti) e il resto di wwwroot.
    ///
    /// - external_source, imported_files, exported_files, _exported_files: solo con una sessione Istanta; senza,
    ///   400 {login:false, error:"no_login"} come LoginMiddleWare.
    /// - ficoContexts, external_lib: li legge solo il server da disco, via HTTP non esistono per nessuno.
    /// - tutto il resto (css, js, lib, immagini della pagina di login...) come prima.
    ///
    /// La cartella si decide sul percorso risolto come lo risolve il file system: il file provider fisico toglie
    /// gli slash iniziali, e su Windows prende "\\" come separatore (Kestrel decodifica %5C ma risolve ".." solo
    /// con "/"), ignora punti e spazi finali e le maiuscole. "//external_source/...", "/External_Source./..." e
    /// "/css/..\\external_source/..." raggiungono lo stesso file. La sessione si apre solo nel ramo dei percorsi
    /// protetti: css e js non toccano Redis. Lo UseStaticFiles principale ricontrolla il percorso fisico del
    /// file trovato (FileSenzaCartelleProtette), cosi' una variante sfuggita alla regola non lo serve comunque.
    /// </summary>
    public static class ProtezioneFileStatici
    {
        public enum Accesso { Pubblico, ConSessione, Negato }

        public static readonly string[] CartelleConSessione = { "external_source", "imported_files", "exported_files", "_exported_files" };
        public static readonly string[] CartelleSoloServer = { "ficoContexts", "external_lib" };

        /// <summary>Come si serve un percorso di wwwroot, dalla sua prima cartella dopo aver risolto "." e "..".
        /// Negato se sale sopra wwwroot, se ha un segmento fatto solo di punti e spazi (Windows lo risolve a
        /// modo suo) o se la prima cartella ha un "~" (nome corto 8.3 di Windows, per esempio EXTERN~1).</summary>
        public static Accesso AccessoDi(string? percorso)
        {
            var segmenti = new List<string>();
            foreach (string segmento in (percorso ?? "").Replace('\\', '/').Split('/'))
            {
                if (segmento.Length == 0 || segmento == ".")
                {
                    continue;
                }
                if (segmento == "..")
                {
                    if (segmenti.Count == 0)
                    {
                        return Accesso.Negato;
                    }
                    segmenti.RemoveAt(segmenti.Count - 1);
                    continue;
                }
                string pulito = segmento.TrimEnd('.', ' ');
                if (pulito.Length == 0)
                {
                    return Accesso.Negato;
                }
                segmenti.Add(pulito);
            }
            if (segmenti.Count == 0)
            {
                return Accesso.Pubblico;
            }

            string primo = segmenti[0];
            if (primo.Contains('~') || CartelleSoloServer.Contains(primo, StringComparer.OrdinalIgnoreCase))
            {
                return Accesso.Negato;
            }
            return CartelleConSessione.Contains(primo, StringComparer.OrdinalIgnoreCase) ? Accesso.ConSessione : Accesso.Pubblico;
        }

        /// <summary>I file statici di Istanta, al posto di app.UseStaticFiles(): prima il ramo dei percorsi
        /// protetti, che non torna alla pipeline principale, poi i file pubblici.</summary>
        /// TASK-214d1ddc: cartelleEsterne dice dove stanno davvero exported_files e imported_files
        /// (path_to_export, path_to_import). In Docker sono /data/exported_files/ e /data/imported_files/,
        /// fuori da wwwroot: prima /exported_files/ si cercava solo in wwwroot e ogni file rispondeva 404,
        /// anche lo zip con il link firmato. Una cartella dentro wwwroot la serve gia' wwwroot.
        public static void Configura(IApplicationBuilder app, IFileProvider wwwroot, string cartellaWwwroot,
            IReadOnlyDictionary<string, string?>? cartelleEsterne = null)
        {
            app.MapWhen(context => AccessoDi(context.Request.Path.Value) != Accesso.Pubblico, ramo =>
            {
                ramo.Use(NegaFileSoloServer);
                ramo.UseSession();
                ramo.Use(ControllaSessione);
                foreach (var cartella in cartelleEsterne ?? new Dictionary<string, string?>())
                {
                    string? fuori = CartellaFuoriDaWwwroot(cartella.Value, cartellaWwwroot);
                    if (fuori == null || !CartelleConSessione.Contains(cartella.Key, StringComparer.OrdinalIgnoreCase))
                    {
                        continue;
                    }
                    ramo.UseStaticFiles(new StaticFileOptions
                    {
                        RequestPath = "/" + cartella.Key,
                        FileProvider = new PhysicalFileProvider(fuori),
                        OnPrepareResponse = file => file.Context.Response.Headers.CacheControl = "no-store, private"
                    });
                }
                ramo.UseStaticFiles(new StaticFileOptions
                {
                    FileProvider = wwwroot,
                    OnPrepareResponse = file => file.Context.Response.Headers.CacheControl = "no-store, private"
                });
            });
            app.UseStaticFiles(new StaticFileOptions { FileProvider = new FileSenzaCartelleProtette(wwwroot, cartellaWwwroot) });
        }

        /// <summary>TASK-214d1ddc: il percorso assoluto della cartella, se esiste e sta fuori da wwwroot;
        /// altrimenti null (non configurata, inesistente, o dentro wwwroot, che la serve gia').
        /// Un percorso relativo si legge dalla cartella dell'app, come lo leggono i controller.</summary>
        public static string? CartellaFuoriDaWwwroot(string? percorso, string cartellaWwwroot)
        {
            if (string.IsNullOrWhiteSpace(percorso))
            {
                return null;
            }
            string assoluto = Path.GetFullPath(percorso);
            if (!Directory.Exists(assoluto))
            {
                return null;
            }
            string relativo = Path.GetRelativePath(Path.GetFullPath(cartellaWwwroot), assoluto);
            bool dentro = !Path.IsPathRooted(relativo) && relativo != ".." && !relativo.StartsWith(".." + Path.DirectorySeparatorChar);
            return dentro ? null : assoluto;
        }

        /// <summary>ficoContexts ed external_lib: 404 prima di aprire la sessione.</summary>
        public static Task NegaFileSoloServer(HttpContext context, RequestDelegate next)
        {
            if (AccessoDi(context.Request.Path.Value) == Accesso.Negato)
            {
                context.Response.StatusCode = StatusCodes.Status404NotFound;
                return Task.CompletedTask;
            }
            return next(context);
        }

        /// <summary>Senza sessione Istanta il file non esce: 400 no_login, come LoginMiddleWare.
        /// TASK-f7eb1dd8: salvo lo zip di un pacchetto foto chiesto con il suo link firmato
        /// (LinkFirmatoPacchetti), che si apre anche senza login.</summary>
        public static async Task ControllaSessione(HttpContext context, RequestDelegate next)
        {
            var linkFirmati = context.RequestServices.GetService<Istanta.Utility.LinkFirmatoPacchetti>();
            if (linkFirmati != null && linkFirmati.ConsenteSenzaSessione(
                    context.Request.Path.Value, context.Request.Query[Istanta.Utility.LinkFirmatoPacchetti.ParametroFirma].ToString()))
            {
                await next(context);
                return;
            }

            await LoginMiddleWare.CaricaSessioneAsync(context);
            if (SessionIstantaObject.GetSession(context) == "no session")
            {
                context.Response.StatusCode = StatusCodes.Status400BadRequest;
                context.Response.ContentType = "application/json";
                await context.Response.WriteAsJsonAsync(new LoginResult() { login = false, error = "no_login" });
                return;
            }
            await next(context);
        }
    }

    /// <summary>TASK-bd956007: i file di wwwroot meno quelli delle cartelle protette, per lo UseStaticFiles
    /// principale. Li serve solo il ramo di ProtezioneFileStatici, dopo il controllo della sessione. Oltre al
    /// percorso richiesto ricontrolla quello fisico del file trovato, cioe' come l'ha risolto il file system.</summary>
    public class FileSenzaCartelleProtette : IFileProvider
    {
        private readonly IFileProvider _wwwroot;
        private readonly string _cartellaWwwroot;

        public FileSenzaCartelleProtette(IFileProvider wwwroot, string cartellaWwwroot)
        {
            _wwwroot = wwwroot;
            _cartellaWwwroot = Path.GetFullPath(cartellaWwwroot);
        }

        public IFileInfo GetFileInfo(string subpath)
        {
            if (Protetto(subpath))
            {
                return new NotFoundFileInfo(subpath);
            }
            IFileInfo file = _wwwroot.GetFileInfo(subpath);
            return file.Exists && ProtettoSuDisco(file.PhysicalPath) ? new NotFoundFileInfo(subpath) : file;
        }

        public IDirectoryContents GetDirectoryContents(string subpath)
        {
            return Protetto(subpath) ? NotFoundDirectoryContents.Singleton : _wwwroot.GetDirectoryContents(subpath);
        }

        public IChangeToken Watch(string filter)
        {
            return _wwwroot.Watch(filter);
        }

        private static bool Protetto(string subpath)
        {
            return ProtezioneFileStatici.AccessoDi(subpath) != ProtezioneFileStatici.Accesso.Pubblico;
        }

        /// <summary>Il file trovato sta in una cartella protetta di wwwroot. Quelli fuori da wwwroot (in sviluppo
        /// gli static web assets, come Istanta.styles.css in obj) non sono di queste cartelle.</summary>
        private bool ProtettoSuDisco(string? percorsoFisico)
        {
            if (percorsoFisico == null)
            {
                return false;
            }
            string relativo = Path.GetRelativePath(_cartellaWwwroot, percorsoFisico);
            if (Path.IsPathRooted(relativo) || relativo == ".." || relativo.StartsWith(".." + Path.DirectorySeparatorChar))
            {
                return false;
            }
            return Protetto(relativo);
        }
    }
}
