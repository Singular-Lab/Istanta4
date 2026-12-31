using DocumentFormat.OpenXml.Office.CustomUI;
using DocumentFormat.OpenXml.Spreadsheet;
using DocumentFormat.OpenXml.Wordprocessing;
using Istanta.Antlr;
using Istanta.Handlers;
using Istanta.Models;
using Istanta.Models_2;
using Istanta.Utility;
using IstantaLib;
using LinqKit;
using Microsoft.AspNetCore.JsonPatch.Operations;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Security.Policy;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks.Dataflow;
using static System.Net.WebRequestMethods;

namespace Istanta.Controllers
{
    public class SyncFotoController : Controller
    {

        private readonly ILogger<SyncFotoController> _logger;
        private readonly edro21_dbContext ctx;
        private readonly Edro21_DbContext2 ctx2;
        private readonly IConfiguration _config;
        private readonly string path_external_source = "";
        private readonly string extract_sync_path;
        private readonly string[] ext_pre_lavorazione;
        private readonly string[] ext_post_lavorazione;
        private readonly string connstring;
        private readonly string olympusServerUrl;
        private readonly HttpClient httpClient;
        private readonly IOptions<SyncOptions> _syncOptions;
        private FicoProcessController? ficoController;
        private readonly IMemoryCache? _cache;
        private readonly IOptions<PathExternal> _external_lib;
        private readonly IOptions<FicoConfig> _olConfig;
        private readonly IOptions<PathOperationExport> _exportPath;
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IDbContextFactory<edro21_dbContext> _dbContextFactory;

        private readonly IDbContextFactory<Edro21_DbContext2> _dbContextFactory2;
        public SyncFotoController(ILogger<SyncFotoController> logger, IConfiguration configuration, IOptions<PathOperationExport> option_export, IOptions<PathExternal> external_lib, IOptions<SyncOptions> sync_options, IOptions<FicoConfig> olConfig, IHttpClientFactory httpClientFactory,  IMemoryCache memoryCache, IOptions<AntlrOptions> antlr_options, IDbContextFactory<edro21_dbContext> dbContextFactory, IDbContextFactory<Edro21_DbContext2> dbContextFactory2)
        {
            this._dbContextFactory2 = dbContextFactory2;
            this._dbContextFactory = dbContextFactory;
            this.ctx = this._dbContextFactory.CreateDbContext();
            //this.ctx = new edro21_dbContext(configuration.GetConnectionString("IstandaConnectionDb")!);
            this.ctx2 = this._dbContextFactory2.CreateDbContext();
            _logger = logger;
            _config = configuration;
            path_external_source = external_lib.Value.pathSource;

            extract_sync_path = sync_options.Value.extractPath;
            ext_pre_lavorazione = sync_options.Value.extPreLavorazione!;
            ext_post_lavorazione = sync_options.Value.extPostLavorazione!;

            connstring = configuration.GetConnectionString("IstandaConnectionDb")!;
            olympusServerUrl = olConfig.Value.olympusServerUrl;

            httpClient = httpClientFactory.CreateClient();
            this._syncOptions = sync_options;

            if (memoryCache != null)
                this._cache = memoryCache;

            this._external_lib = external_lib;
            this._exportPath = option_export;
            this._olConfig = olConfig;
            this._httpClientFactory = httpClientFactory;


            ViewData["jsGuid"] = Guid.NewGuid().ToString();
        }

        public IActionResult Index()
        {
            this.Bind();

            return View();
        }

        public IActionResult LoghiBolli()
        {
            ViewBag.ipOlympus = this.olympusServerUrl;
            return View();
        }

        public IActionResult Registro()
        {
            return View();
        }


        private void Bind()
        {
            List<PromoTracciati> tuttiITracciati = new List<PromoTracciati>();
            List<Promo> tutteLePromo = new List<Promo>();
            //foreach (Promo pItem in this.ctx2.Promos.Include(i => i.PromoTracciatis).Include(i2 => i2.PromoImportazionis).Where(p => p.DataScadenza.HasValue && p.DataScadenza.Value >= DateTime.Now))
            foreach (Promo pItem in this.ctx2.Promos.Where(p => p.DataScadenza.HasValue && p.DataScadenza.Value >= DateTime.Now))
            {
                //tuttiITracciati.AddRange(pItem.PromoTracciatis.ToList());
                tutteLePromo.Add(pItem);
            }

            //ViewBag.TracciatiAperti = tuttiITracciati;
            ViewBag.PromoAperte = tutteLePromo;
            ViewBag.ipUploadGate = this._syncOptions.Value.ipUploadGate;
            ViewBag.ipOlympus = this.olympusServerUrl;
        }

        //Funzione che riceve uno zip e lo salva su disco
        [HttpPost]
        [Route("SyncFoto/UploadFileZip")]
        [DisableRequestSizeLimit]
        [RequestFormLimits(MultipartBodyLengthLimit = long.MaxValue)]
        public async Task<IActionResult> UploadFileZip([FromForm] InputFotoSync fileObj)
        {
            ScanResult result = new ScanResult();

            LogAssistent logAss=new LogAssistent();

            try
            {

                Stream str = fileObj.file!.OpenReadStream();
                byte[] arrBytes = new byte[str.Length];
                str.ReadExactly(arrBytes, 0, (int)str.Length);

                string filename = DateTime.Now.ToString("dd_MM_yyyy_HH_mm_ss") + "_" + Guid.NewGuid();
                //TASK-10858197: la cartella delle estrazioni si crea se manca: prima il salvataggio falliva e la
                //pagina, che non guardava l'errore, lanciava comunque la scansione di un pacchetto inesistente.
                Directory.CreateDirectory(extract_sync_path);
                string pathToExtract = Path.Combine(extract_sync_path, filename + ".zip");

                using (var stream = new FileStream(pathToExtract, FileMode.Create))
                {
                    stream.Write(arrBytes,0,arrBytes.Length);//.CopyToAsync(stream);
                }

                result.filename = filename;


            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "UploadFileZip: pacchetto non salvato");
                result.error = "Non è stato possibile salvare il pacchetto sul server";
            }


            return Json(result);
        }
        
        //[RequestSizeLimit(long.MaxValue)]
        //[RequestFormLimits(MultipartBodyLengthLimit = long.MaxValue)]
        [HttpPut]//[HttpPost]
        ///[Route("SyncFoto/ScanPacchettoFoto/{idFiltroTracciato}/{packageName}/{workDir}")]
        [Route("SyncFoto/ScanPacchettoFoto")]
        public async Task<IActionResult> ScanPacchettoFoto(ScanFileRequest req)//Int32 idFiltroTracciato,string packageName, string workDir)//([FromForm] IFormFile fileZip, Int32 idFiltroTracciato)
        {
            SyncFileOperation result = new SyncFileOperation();
            result.guidid = Guid.NewGuid().ToString();
            // Volutamente NON atteso: il client riceve subito il guid e poi interroga lo stato.
            // Senza questo ContinueWith, un'eccezione dentro il lavoro in background sparirebbe.
            _ = ScanPacchettoFoto_do(req, result.guidid).ContinueWith(t =>
            {
                _logger.LogError(t.Exception, "ScanPacchettoFoto_do fallita, guid {Guid}", result.guidid);
                //TASK-10858197: senza risultato su disco la pagina restava in attesa per sempre (404).
                RegistraScansioneNonRiuscita(result.guidid, "La scansione del pacchetto non è riuscita");
            }, TaskContinuationOptions.OnlyOnFaulted);

            return Ok(result);
        }

        private async Task ScanPacchettoFoto_do(ScanFileRequest req, string guidid)
        {

            SyncFileOperation result = new SyncFileOperation();
            result.guidid = guidid;

            string debugString_filename = "";
            result.originDir = req.originDir;

            LogAssistent logAss = new LogAssistent();

            //Creo pattern delle queryIndexRules
            AntlrPattern patt = new AntlrPattern();
            List<int> lista_indici_a_sistema = new List<int>();
            if (this._syncOptions.Value.delimitersIndexRules != null && this._syncOptions.Value.delimitersIndexRules.Count() > 0)
            {
                lista_indici_a_sistema = this._syncOptions.Value.delimitersIndexRules.GroupBy(g => g.indice).Select(s => s.Key).ToList();

                patt.livelli = new List<AntlrPatternLevels>();

                AntlrPatternLevels level = new AntlrPatternLevels();
                level.patterns = new List<AntlrPatternLevelsNode>();
                level.nome = "IndexRules";
                _syncOptions.Value.delimitersIndexRules?.ForEach(delimRule =>
                {
                    AntlrPatternLevelsNode node = new AntlrPatternLevelsNode()
                    {
                        condizione = delimRule.rule,
                        valore = delimRule.output
                    };
                    level.patterns.Add(node);
                });
                patt.livelli.Add(level);
            }

            AntlrController antlrController = new AntlrController(patt);
            //Creo pattern delle queryIndexRules

            try
            {

                List<SyncFile> scan_result = new List<SyncFile>();

                //TASK-10858197: il risultato si scrive in questa cartella, nel finally: deve esserci.
                Directory.CreateDirectory(extract_sync_path);

                //string staticFolderTest = packageName;// "";
                List<SyncFile> fileProcessatiDict = new List<SyncFile>();

                logAss.WriteLine($"Richiesta scansione foto");

                //if (staticFolderTest == "")
                //{
                //    result.jobName = DateTime.Now.ToString("dd_MM_yyyy_HH_mm_ss");
                //    string pathToExtract = Path.Combine(extract_sync_path, result.jobName);
                //    Directory.CreateDirectory(pathToExtract);
                if (req.workDir == "0")
                {
                    foreach (string zipFilePkgName in req.packagesName!)
                    {

                        logAss.WriteLine($"Pacchetto {zipFilePkgName}");

                        try
                        {
                            string zipFilePath = System.IO.Path.Combine(extract_sync_path, zipFilePkgName + ".zip");
                            string pathToExtract = System.IO.Path.Combine(extract_sync_path, zipFilePkgName);
                            logAss.WriteLine($"Estrazione {zipFilePath} in {pathToExtract}");

                            Directory.CreateDirectory(pathToExtract);


                            using (Stream strZip = new FileStream(zipFilePath, FileMode.Open))
                            {
                                using (ZipArchive archive = new ZipArchive(strZip))
                                {
                                    foreach (ZipArchiveEntry entry in archive.Entries)
                                    {
                                        try
                                        {
                                            string fsName = Path.Combine(pathToExtract, entry.FullName);

                                            if (!Directory.Exists(fsName))
                                            {
                                                //Estraggo dallo zip poichè ancora non è stata estratta
                                                await entry.ExtractToFileAsync(fsName);
                                            }

                                            string onlyName = Path.GetFileName(fsName);


                                            SyncFile fs = new SyncFile()
                                            {
                                                filename = onlyName,
                                                queryFilename = "",// (onlyName.IndexOf('_') > 0) ? onlyName.Substring(1, onlyName.IndexOf('_') - 1) : "",
                                                md5 = Crypto.GetMD5HashFromPath(fsName),
                                                stato = StatoSyncFile.Scanned,
                                                id = 0,
                                                zipDirOrigin = zipFilePkgName
                                            };

                                            fileProcessatiDict.Add(fs);
                                        }
                                        catch (Exception exSilenzioso)
                                        {
                                            _logger.LogWarning(exSilenzioso, "eccezione ingoiata in SyncFotoController.cs riga ~282");
                                        }
                                    }
                                }
                            }
                        }
                        catch (Exception ex)
                        {
                            logAss.WriteLine("Errore estrazione del pacchetto: " + ex.ToString());
                            result.error += "Errore estrazione del pacchetto: " + ex.ToString() + "\n";
                        }

                    }
                }
                else
                {

                    //result.jobName = req.workDir;

                    foreach (string zipFilePkgName in req.packagesName!)
                    {
                        //string path = Path.Combine(extract_sync_path, req.workDir);
                        string path = Path.Combine(extract_sync_path, zipFilePkgName);
                        foreach (string entry in Directory.GetFiles(path))
                        {

                            string onlyName = Path.GetFileNameWithoutExtension(entry);
                            string fullname = Path.GetFileName(entry);
                            SyncFile fs = new SyncFile()
                            {
                                filename = fullname,
                                queryFilename = onlyName,//(onlyName.IndexOf('_') > 0) ? onlyName.Substring(1, onlyName.IndexOf('_') - 1) : "",
                                md5 = Crypto.GetMD5HashFromPath(entry),
                                stato = StatoSyncFile.Scanned,
                                id = 0,
                                zipDirOrigin = zipFilePkgName
                            };

                            fileProcessatiDict.Add(fs);

                        }
                    }
                }


                List<string> filtro_nomeFoto_tracciato = new List<string>();
                List<string> filtro_codici_tracciato = new List<string>();
                List<string> filtro_ean_tracciato = new List<string>();
                //var filtro_codici_tracciato = new List<dynamic>();
                if (req.idFiltroTracciato > 0)
                {
                    List<string> codiciDaTracciato = this.ctx2.PromoTracciatiRecords.Where(ptr => ptr.IdTracciato == req.idFiltroTracciato).Select(s => s.Codice).ToList()!;

                    var filtro_art_tracciato = this.ctx.Articolis.Where(art2 => codiciDaTracciato.Contains(art2.Codice)).Select(
                        s => new
                        {
                            id = s.Id,
                            codice = s.Codice,
                            ean = s.Ean != null ? s.Ean : "<null>"
                        }
                    ).ToList();

                    filtro_codici_tracciato = filtro_art_tracciato.Select(s => s.codice).ToList();
                    filtro_ean_tracciato = filtro_art_tracciato.Select(s => s.ean).ToList();

                    List<Int64> inx_filtro_ids = filtro_art_tracciato.Select(s => s.id).ToList();
                    //this.ctx2.PromoTracciatiRecords.Where(ptr => ptr.IdTracciato == idFiltroTracciato).Select(s => s.Codice).ToList();
                    filtro_nomeFoto_tracciato = this.ctx.ArticoliFotos.Include(i => i.IdArticoloNavigation).Where(af => inx_filtro_ids.Contains(af.IdArticolo)).Select(s => s.NomeReale).ToList();// filtro_codici_tracciato.Contains(af.IdArticoloNavigation.Codice)).Select(s => s.NomeReale).ToList();
                }

                var isFiltroTraccaitoMatched = (string nome_reale, Articoli? artArchivio, string codiceNuovo) =>
                {
                    bool testNomeFoto = filtro_nomeFoto_tracciato.Contains(nome_reale);
                    if (artArchivio != null)
                    {
                        bool testCod1 = filtro_codici_tracciato.Contains(artArchivio.Codice);
                        bool testEan1 = filtro_ean_tracciato.Contains(artArchivio.Ean!);
                    }
                    else
                    {
                        bool testCod2 = filtro_codici_tracciato.Contains(codiceNuovo);
                        bool testEan2 = filtro_ean_tracciato.Contains(codiceNuovo);
                    }

                    return (req.idFiltroTracciato == 0 ||
                     (
                         filtro_nomeFoto_tracciato.Contains(nome_reale) ||

                         (
                             artArchivio != null &&
                             (
                                filtro_codici_tracciato.Contains(artArchivio.Codice) ||
                                filtro_ean_tracciato.Contains(artArchivio.Ean!)
                             )
                         )

                         ||

                         (
                             artArchivio == null &&
                             (
                                filtro_codici_tracciato.Contains(codiceNuovo) ||
                                filtro_ean_tracciato.Contains(codiceNuovo)
                             )

                         )

                     ));
                };


                foreach (SyncFile file in fileProcessatiDict)
                {
                    //Escludo dal nome, l'estensione del file
                    debugString_filename = file.filename;

                    string name = "";

                    try
                    {

                        name = file.filename.Substring(0, file.filename.LastIndexOf("."));
                        if (file.queryFilename != null && file.queryFilename != "")
                        {
                            name = file.queryFilename;
                        }
                    }
                    catch (Exception ex)
                    {
                        logAss.WriteLine("Errore di elaborazione file " + file.filename + ":" + ex.ToString());
                    }

                    if (name == "")
                        continue;

                    //Console.WriteLine("Cerco il la foto per CODICE: " + name);

                    if (this._syncOptions.Value.delimitersQuery!.Count() > 0)
                    {
                        foreach (string delimiter in this._syncOptions.Value.delimitersQuery!)
                        {
                            //Console.WriteLine("Splitto per: " + delimiter);

                            string[] p_name = name.Split(delimiter, StringSplitOptions.RemoveEmptyEntries);
                            if (p_name.Length > 0)
                            {
                                //Di defualt prendiamo il primo elemento del nome splittato
                                name = p_name[0];
                                //Ma controlliamo se esistono delle regole specifiche per indici diversi e accodiamo tutti i loro output a questo risultato consolidato
                                if (this._syncOptions.Value.delimitersIndexRules != null && this._syncOptions.Value.delimitersIndexRules.Count() > 0)
                                {

                                    foreach (int indice in lista_indici_a_sistema.OrderBy(o => o))
                                    {
                                        if (p_name.Length > indice)
                                        {
                                            string outputRule = antlrController.ParseInputByPattern(new Dictionary<string, object>()
                                            {
                                                { "indice", indice },
                                                { "val" , p_name[indice]}
                                            });

                                            if (outputRule != "")
                                            {
                                                name += outputRule;
                                            }

                                        }
                                    }

                                }
                            }
                        }
                    }

                    //Console.WriteLine("Dopo analisi delimiter il nome cercato è: " + name);

                    //Controllo per ogni file se c'è corrispondenza in archivio e quindi possibilità di aggancio



                    Articoli? artArchivio = null;

                    string nome_reale = file.filename;
                    var _candidatiConQuestoNome = await this.ctx.ArticoliFotos.Include(ii => ii.IdArticoloNavigation).Where(f => f.NomeReale == nome_reale).ToListAsync();
                    ArticoliFoto? afItemSearch = null;

                    if (_candidatiConQuestoNome.Count > 0)
                    {
                        if (_candidatiConQuestoNome.Count == 1)
                            afItemSearch = _candidatiConQuestoNome.FirstOrDefault();
                        else
                        {

                            //Dato che sono >1 allora cerco tra i candidati quello che corrisponde anche al codice articolo specifico
                            afItemSearch = _candidatiConQuestoNome.Where(c => c.IdArticoloNavigation.Codice == name).FirstOrDefault();

                        }
                    }

                    //if (file.queryFilename != null && file.queryFilename != "")
                    //{
                    //    //Il nome del file non è quello che ho preso da sync ma devo partire dal primo "_" che trovo
                    //    nome_reale = file.filename.Substring(file.filename.IndexOf("_") + 1);
                    //}

                    //Qui serve un controllo che puo sembrare ridondante MA che per un errore commesso nel dato di Edro21 è necessario fare
                    //a cuasa di una NON gestione del vv2 e vv3 alcune foto che si chiameranno sempre in un determinato modo potrebbero essere andate all'articolo sbagliato e ormai rimanerci
                    if (afItemSearch != null)
                    {
                        //Riprova del codice
                        if (afItemSearch.IdArticoloNavigation.Codice != name)
                        {
                            afItemSearch = null;
                        }
                    }

                    if (afItemSearch == null)
                    {
                        //Se non trovo la foto con il suo nome originale allora la cerco per MD5, ma solo fra
                        //le foto dell'articolo indicato dal nome. Prima si cercava in tutto l'archivio: se la
                        //prima riga con quell'MD5 era di un altro articolo, la foto risultava nuova anche se
                        //l'articolo l'aveva gia', e il sync la registrava un'altra volta (TASK-56428659).
                        Articoli? artDelNome = await this.ctx.Articolis.Where(art => art.Codice == name).FirstOrDefaultAsync();
                        if (artDelNome != null)
                        {
                            var fotoDelNome = await this.ctx.ArticoliFotos.Include(i => i.IdArticoloNavigation)
                                .Where(f => f.IdArticolo == artDelNome.Id).ToListAsync();
                            afItemSearch = RegistroFotoArticolo.ConMd5(fotoDelNome, file.md5);
                        }
                    }


                    //Definizione dell'esistenza della ref in archivio
                    if (afItemSearch == null)
                    {
                        //Per nome foto non è stato trovato niente
                        //Allora cerco per codice
                        artArchivio = await this.ctx.Articolis.Where(art => art.Codice == name).FirstOrDefaultAsync();
                        if (artArchivio == null)
                        {
                            //Se non trovo l'articolo, allora cerco per EAN
                            artArchivio = await this.ctx.Articolis.Where(f => f.Ean == name).FirstOrDefaultAsync();
                        }

                    }
                    else
                    {
                        artArchivio = await this.ctx.Articolis.Include(i => i.ArticoliFotos).Where(a => a.Id == afItemSearch.IdArticolo).FirstOrDefaultAsync();
                    }


                    bool esitoFiltroTracciato = isFiltroTraccaitoMatched(nome_reale, artArchivio, "notDefined");

                    if (esitoFiltroTracciato)
                    {
                        //Definizione dello stato e collocazione della foto
                        if (afItemSearch != null)
                        {
                            //var artOfAfItem = await this.ctx.Articolis.FindAsync(afItemSearch.IdArticolo);

                            //Controllo hash per capire se è da aggiornare oppure no
                            if (afItemSearch.Hash == file.md5)
                            {
                                //Il file esiste già ed è identico a quello messo in sync
                                file.stato = StatoSyncFile.AlreadyExist;
                                file.details = "Foto già esistente. Articolo: " + artArchivio!.Codice;

                            }
                            else
                            {
                                //Il file verrà sovrascritto
                                file.stato = StatoSyncFile.SyncableAsOverwrite;
                                file.details = "La foto è cambiata. Articolo: " + artArchivio!.Codice;
                            }

                            file.id = afItemSearch.Id;
                            file.idArticolo = afItemSearch.IdArticolo;
                            file.guidid = afItemSearch.GuidId;
                        }
                        else if (artArchivio != null)
                        {
                            //afItemSearch = artArchivio.ArticoliFotos.Where(f => f.NomeReale == nome_reale).FirstOrDefault();
                            //if (afItemSearch == null)
                            //{
                            file.stato = StatoSyncFile.SyncableAsNew;
                            file.idArticolo = artArchivio.Id;
                            file.details = "Nuova foto per articolo: " + artArchivio.Codice;
                            //}
                            //else
                            //{
                            //    file.details = (afItemSearch.Hash == file.md5) ? "La foto esiste già" : "La foto è cambiata";
                            //    file.guidid = afItemSearch.GuidId;
                            //    //Controllo hash per capire se è da aggiornare oppure no
                            //    if (afItemSearch.Hash == file.md5)
                            //    {
                            //        //Il file esiste già ed è identico a quello messo in sync
                            //        file.stato = StatoSyncFile.AlreadyExist;
                            //        file.details = "File già esistente. Articolo:" + artArchivio.Codice;
                            //    }
                            //    else
                            //    {

                            //        file.id = afItemSearch.Id;
                            //        file.idArticolo = afItemSearch.IdArticolo;
                            //        file.stato = StatoSyncFile.SyncableAsOverwrite;
                            //        file.details = "Sovrascrittura di: " + artArchivio.Codice;
                            //    }                                
                            //}
                        }
                        else
                        {
                            //Controlliamo dunque se si tratta di una foto ambientata/logo/bollino in base alle regole SE specificate
                            bool foundSolution = false;

                            if (this._syncOptions.Value.fotoAmbientateKeyWordsToSearch != null)
                            {
                                string[] faKeys = this._syncOptions.Value.fotoAmbientateKeyWordsToSearch;
                                if (faKeys.Length > 0)
                                {
                                    foreach (string k in faKeys)
                                    {
                                        if (nome_reale.Contains(k))
                                        {
                                            string codPotenziale = nome_reale.Substring(0, nome_reale.IndexOf(k));
                                            Articoli? artPot = this.ctx.Articolis.Where(a => a.Codice == codPotenziale).FirstOrDefault();
                                            if (artPot != null)
                                            {
                                                file.stato = StatoSyncFile.SyncableAsNew;
                                                file.details = $"Nuova Foto ambientata per codice {artPot!.Codice}";
                                                file.tipo = TipoFoto.Ambientata;
                                                file.idArticolo = artPot.Id;
                                                foundSolution = true;
                                                break;
                                            }
                                        }
                                    }
                                }
                            }

                            if (this._syncOptions.Value.loghiKeyWordsToSearch != null)
                            {

                                string[] loghiKeys = this._syncOptions.Value.loghiKeyWordsToSearch;
                                if (loghiKeys.Length > 0 && !foundSolution)
                                {
                                    foreach (string k in loghiKeys)
                                    {
                                        if (nome_reale.Contains(k))
                                        {
                                            string codPotenziale = nome_reale.Substring(0, nome_reale.IndexOf(k));
                                            Articoli? artPot = this.ctx.Articolis.Where(a => a.Codice == codPotenziale).FirstOrDefault();
                                            if (artPot != null)
                                            {
                                                file.stato = StatoSyncFile.SyncableAsNew;
                                                file.details = $"Nuovo Logo per codice {artPot.Codice}";
                                                file.tipo = TipoFoto.Logo;
                                                file.idArticolo = artPot.Id;
                                                foundSolution = true;
                                                break;
                                            }
                                        }
                                    }
                                }
                            }

                            if (this._syncOptions.Value.bolliniKeyWordsToSearch != null)
                            {
                                string[] bolliniKeys = this._syncOptions.Value.bolliniKeyWordsToSearch;
                                if (bolliniKeys.Length > 0 && !foundSolution)
                                {
                                    foreach (string k in bolliniKeys)
                                    {
                                        if (nome_reale.Contains(k))
                                        {
                                            string codPotenziale = nome_reale.Substring(0, nome_reale.IndexOf(k));
                                            Articoli? artPot = this.ctx.Articolis.Where(a => a.Codice == codPotenziale).FirstOrDefault();
                                            if (artPot != null)
                                            {
                                                file.stato = StatoSyncFile.SyncableAsNew;
                                                file.details = $"Nuovo Bollino per codice {artPot.Codice}";
                                                file.tipo = TipoFoto.Bollino;
                                                file.idArticolo = artPot.Id;
                                                foundSolution = true;
                                                break;
                                            }
                                        }
                                    }
                                }
                            }

                            if (!foundSolution)
                            {
                                //Possiamo ufficialmente dire che non ha trovato alcuna corrispondenza
                                file.stato = StatoSyncFile.NoMatch;
                                file.details = "Nessuna corrispondenza";
                                if (_candidatiConQuestoNome.Count > 1)
                                {
                                    file.details = $"Piu di una corrispondeza del nome {nome_reale} ({_candidatiConQuestoNome.Count})";
                                }

                            }
                        }
                    }
                    else
                    {
                        file.stato = StatoSyncFile.NotInTracciato;
                        if (artArchivio != null)
                        {
                            file.details = artArchivio.Codice + " non presente in tracciato";
                        }
                    }

                    //TASK-2c8e7046: grezzo o post prodotta, e se il grezzo e' da post produrre. Le estensioni sono
                    //quelle di EstensioniPostProduzione (.psd se l'installazione non ne configura), le stesse del sync:
                    //prima la scansione usava la sola configurazione, vuota per Edro21, e un jpg cambiato accanto al
                    //suo psd non risultava mai da post produrre. Le foto dell'articolo si leggono qui: artArchivio puo'
                    //essere stato caricato senza le sue foto.
                    file.daPostProdurre = false;
                    if (artArchivio != null && (file.stato == StatoSyncFile.AlreadyExist || file.stato == StatoSyncFile.SyncableAsOverwrite || file.stato == StatoSyncFile.SyncableAsNew))
                    {
                        List<ArticoliFoto> fotoDellArticolo = await this.ctx.ArticoliFotos.Where(f => f.IdArticolo == artArchivio.Id).ToListAsync();
                        EsitoScansionePostProduzione esitoPP = EsitoPostProduzione(file.filename, file.stato, file.tipo, afItemSearch,
                            fotoDellArticolo, artArchivio.Codice, EstensioniPostProduzione(ext_post_lavorazione));
                        file.stato = esitoPP.Stato;
                        if (esitoPP.Dettagli != null)
                        {
                            file.details = esitoPP.Dettagli;
                        }
                        file.daPostProdurre = esitoPP.DaPostProdurre;
                    }


                    scan_result.Add(file);
             

                }

                result.files = scan_result;
                result.isScan = true;                

            }
            catch (Exception ex)
            {
                logAss.WriteLine(ex.ToString());

                result.error = ex.ToString();
            }
            finally
            {
                //A prescindere salvo il risultato in un file JSON per poterlo recuperare poi nella fase di SYNC
                //TASK-10858197: se nemmeno questo riesce, lo dice il registro delle scansioni non riuscite.
                try
                {
                    string jsonFilePath = System.IO.Path.Combine(extract_sync_path, guidid + ".json");
                    System.IO.File.WriteAllText(jsonFilePath, JsonConvert.SerializeObject(result));
                }
                catch (Exception exScrittura)
                {
                    _logger.LogError(exScrittura, "ScanPacchettoFoto: risultato non salvato, guid {Guid}", guidid);
                    RegistraScansioneNonRiuscita(guidid, "Non è stato possibile salvare il risultato della scansione");
                }
            }
            

        }

        [HttpGet]
        [Route("SyncFoto/ScanPacchettoFotoCheck/{guidid}")]
        public async Task<IActionResult> ScanPacchettoFotoCheck(string guidid)
        {
            string jsonFilePath = System.IO.Path.Combine(extract_sync_path, guidid+".json");
            if (System.IO.File.Exists(jsonFilePath))
            {
                SyncFileOperation result = JsonConvert.DeserializeObject<SyncFileOperation>(System.IO.File.ReadAllText(jsonFilePath))!;
                return Ok(result);
            }

            //TASK-10858197: una scansione morta senza risultato risponde con il suo errore; il 404 resta
            //soltanto per quella ancora in corso.
            string? errore = ScansioneNonRiuscita(guidid);
            if (errore != null)
            {
                return Ok(new SyncFileOperation { guidid = guidid, error = errore, files = new List<SyncFile>() });
            }
            return NotFound();

        }

        [HttpGet]//[HttpPost]
        [Route("SyncFoto/ScanPacchettoFotoByFotoUri/{idPromo}/{idTracciato}")]
        public async Task<IActionResult> ScanPacchettoFotoByFotoUri(int idPromo, int idTracciato)
        {
            SyncFileOperation result = new SyncFileOperation();

            LogAssistent logAss = new LogAssistent();

            try
            {
                List<PromoTracciati> tracciati = new List<PromoTracciati>();

                if (idPromo>0)
                {
                    tracciati = this.ctx2.PromoTracciatis.Where(p => p.IdPromo == idPromo).ToList();

                }
                else if (idTracciato>0)
                {
                    tracciati = this.ctx2.PromoTracciatis.Where(p => p.Id == idTracciato).ToList();
                }


                //A questo unto estraiamo le singole foto da goni tracciato, evitando duplicati

                //List<SyncFile> fileProcessatiDict = new List<SyncFile>();
                //List<SyncFile> scan_result = new List<SyncFile>();
                List<string> codesCache = new List<string>();
                List<Dictionary<string, object>> urisFoto = new List<Dictionary<string,object>>();
                foreach (PromoTracciati tr in tracciati)
                {
                    //Prendo le foto del tracciato
                    List<PromoTracciatiRecord> records = await this.ctx2.PromoTracciatiRecords.Where(r => r.IdTracciato == tr.Id).ToListAsync();

                    foreach (PromoTracciatiRecord rec in records)
                    {
                        var objRec = Utility.Main.getJsonObject(rec.Dato!)!;
                        string cod = objRec[GLOBAL_VARIABLES_FICO.keyRefCodice].ToString()!;
                        if (!codesCache.Contains(cod))
                        {
                            if (objRec.ContainsKey(GLOBAL_VARIABLES_FICO.keyFotoUri))
                            {
                                urisFoto.Add(objRec);
                                codesCache.Add(cod);
                            }
                        }

                    }
                }

                string newGuid = Guid.NewGuid().ToString();
                Directory.CreateDirectory($"{this.extract_sync_path}{System.IO.Path.DirectorySeparatorChar}{newGuid}");
                //Adesso scarichiamo tutti gli uri nella cartella di fotogate
                foreach (var rec in urisFoto)
                {
                    //Scarica foto da http uri e salva immagine su disco

                    string uri = rec[GLOBAL_VARIABLES_FICO.keyFotoUri].ToString()!;
                    //uri = "https://google.com";
                    try
                    {
                        string filename = rec[GLOBAL_VARIABLES_FICO.keyRefCodice].ToString() + ".jpg";//Attenzioe, l'estensione andrebbe fatta specificare come standard nell'app config

                        string pathEstrazione = $"{this.extract_sync_path}{System.IO.Path.DirectorySeparatorChar}{newGuid}";
                        string path = Path.Combine(pathEstrazione, filename);

                        using (var client = new HttpClient())
                        {
                            //client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0");
                            var response = await client.GetAsync(uri);
                            if (response.IsSuccessStatusCode)
                            {
                                var fileBytes = await response.Content.ReadAsByteArrayAsync();
                                System.IO.File.WriteAllBytes(path, fileBytes);
                            }
                        }


                            
                    }
                    catch (Exception ex)
                    {
                        logAss.WriteLine($"Error downloading {uri}: {ex.Message}");
                    }
                    
                }

                ScanFileRequest scanRequest = new ScanFileRequest();
                scanRequest.packagesName = new string[] { newGuid };
                scanRequest.workDir = "-1";
                var promise = await ScanPacchettoFoto(scanRequest);
                var okResult = promise as OkObjectResult;
                result = (okResult!.Value as SyncFileOperation)!;


                return Ok(result);

            }
            catch (Exception ex)
            {
                logAss.WriteLine(ex.ToString());
                result.error = ex.ToString();
            }

            return Ok(result);
        }

        /// Codice dell'errore con cui downloadPacchettoFoto risponde 410: la pagina lo traduce nel
        /// messaggio di pacchetto scaduto (syncfoto.js, messaggioDownloadNonRiuscito).
        public const string CodicePacchettoScaduto = "pacchetto_scaduto";

        /// Vero quando almeno uno dei file richiesti non c'e' piu' nella cartella delle estrazioni,
        /// cioe' quando la pulizia notturna ha gia' eliminato il pacchetto da cui proveniva.
        /// Il percorso e' costruito come lo costruisce downloadPacchettoFoto.
        public static bool PacchettoScaduto(string cartellaEstrazioni, IEnumerable<SyncFile>? files)
        {
            if (files == null)
            {
                return false;
            }

            return files.Any(sf => !System.IO.File.Exists(
                Path.Combine(cartellaEstrazioni + System.IO.Path.DirectorySeparatorChar + sf.zipDirOrigin, sf.filename)));
        }

        /// TASK-d0d86502: lo zip del pacchetto da scaricare, nella cartella delle estrazioni, con le sole
        /// foto richieste. Il nome dipende dalla cartella locale dell'operatore e dal filtro, quindi uno
        /// zip con lo stesso nome puo' essere rimasto da un download precedente non concluso: prima si
        /// elimina, poi si crea da zero. Aperto in aggiunta, riceveva le foto nuove sopra le vecchie e il
        /// pacchetto filtrato ne conteneva piu' di quelle mostrate. Se la creazione non riesce, lo zip
        /// parziale si elimina e l'errore risale.
        public static string CreaZipDelPacchetto(string cartellaEstrazioni, string nomeZip, IEnumerable<SyncFile> files)
        {
            string path = Path.Combine(cartellaEstrazioni, nomeZip);
            System.IO.File.Delete(path);

            try
            {
                using (ZipArchive archive = ZipFile.Open(path, ZipArchiveMode.Create))
                {
                    foreach (SyncFile sf in files)
                    {
                        string entry = Path.Combine(cartellaEstrazioni + System.IO.Path.DirectorySeparatorChar + sf.zipDirOrigin, sf.filename);
                        archive.CreateEntryFromFile(entry, Path.GetFileName(entry));
                    }
                }
            }
            catch
            {
                System.IO.File.Delete(path);
                throw;
            }

            return path;
        }

        [DisableRequestSizeLimit]
        [HttpPut]
        [Route("SyncFoto/downloadPacchettoFoto")]
        //public async Task<IActionResult> downloadPacchettoFoto([FromBody] SyncFileDownloadRequest request)
        public async Task<IActionResult> downloadPacchettoFoto( SyncFileDownloadRequest request)
        {

            string zipName = request.dirOperatore;
            string path = "";


            try
            {

                string statoMatched = "";
                //var stati =  request.files!.GroupBy(g => g.daPostProdurre).Select(s => s.Key).ToList();
                //if (stati.Count==1 && stati.FirstOrDefault())
                //{

                switch (request.tipoFiltro)
                {
                    case 5:
                         statoMatched = "_DA_POST_PRODURRE";
                        break;
                    case 0:
                        statoMatched = "_TUTTE";
                        break;
                    case 1:
                        statoMatched = "_NUOVE";
                        break;
                    case 2:
                        statoMatched = "_CAMBIATE";
                        break;
                    case 3:
                        statoMatched = "_INALTERATE";
                        break;
                    case 4:
                        statoMatched = "_NON_CORRISPONDENTI";
                        break;
                    default:
                         statoMatched = "";
                        break;
                }


                //}

                // La pulizia notturna elimina i pacchetti dopo il periodo di conservazione: se manca
                // anche un solo file il pacchetto e' scaduto, e si dice questo invece di creare uno
                // zip incompleto.
                if (PacchettoScaduto(this.extract_sync_path, request.files))
                {
                    return StatusCode(StatusCodes.Status410Gone, new { error = CodicePacchettoScaduto });
                }

                zipName += $"{statoMatched}.zip";
                path = CreaZipDelPacchetto(this.extract_sync_path, zipName, request.files!);


                

            }
            catch(Exception ex)
            {
                return BadRequest(ex.ToString());
            }   

            await Task.Delay(1000);

            System.IO.FileInfo fInfo = new FileInfo(path);
            string destPath = Path.Combine(this._exportPath.Value.path, fInfo.Name);
            System.IO.File.Move(path, destPath, true);

            //TASK-f7eb1dd8: il link porta la firma, cosi' si apre anche senza login (per chi scarica
            //le foto da post produrre). Senza il servizio resta il link nudo, solo con la sessione.
            var linkFirmati = HttpContext.RequestServices.GetService<Istanta.Utility.LinkFirmatoPacchetti>();
            var result = new
            {
                fileName = fInfo.Name,
                url = linkFirmati != null
                    ? linkFirmati.Url(HttpContext.Request.PathBase, fInfo.Name)
                    : $"{HttpContext.Request.PathBase}/exported_files/{fInfo.Name}"
            };
            return Ok(result);


            //var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
            //var fileName = Path.GetFileName(path);




            ////var result = new FileContentResult(content, "application/zip")
            //return File(stream, "application/zip", fileName, enableRangeProcessing: true);
        }
        
        [HttpPut]
        [Route("SyncFoto/SyncPacchettoFoto/{overwriteOption}")]
        public async Task<IActionResult> SyncPacchettoFoto(SyncFileOperation op, bool overwriteOption)
        {
            SyncFileOperation result = new SyncFileOperation();
            
            try
            {
                //List<SyncFile> scan_result = op.files;

                //result.jobName = op.jobName;
                result.files = op.files;

                string pathToRead = extract_sync_path;//Path.Combine(extract_sync_path,op.jobName);

               string guidID = Guid.NewGuid().ToString();

                string upload_file = $"upload_{guidID}.zip";

                var tempFile = Path.Combine(pathToRead, upload_file);
                List<FileOlympoSync> olympoJson = new List<FileOlympoSync>();

              
                using (var zipFile = System.IO.File.Create(tempFile))
                {
                    using (var zipArchive = new ZipArchive(zipFile, ZipArchiveMode.Create))
                    {
                        //Call massiva verso Olympus
                        foreach (SyncFile syF in result.files!)
                        {
                            bool noGuidId= (syF.guidid == null || syF.guidid == "");

                            if (syF.stato == StatoSyncFile.Syncable /*||  noGuidId*/ || (syF.stato == StatoSyncFile.SyncableAsOverwrite  && overwriteOption) || syF.stato == StatoSyncFile.SyncableAsNew)
                            {
                                //Faccio passare solo quelli con lo stato adeguato
                                string pathFile = Path.Combine(extract_sync_path, syF.zipDirOrigin);

                                var filepath = Path.Combine(pathFile, syF.filename);
                                zipArchive.CreateEntryFromFile(filepath, syF.filename);

                                olympoJson.Add(new FileOlympoSync()
                                {
                                    Id = "0",
                                    FileHash = syF.md5,
                                    FileName = syF.filename,
                                    IdRef=syF.id.ToString(),
                                    Size=0
                                });


                            }
                            else if (syF.stato==StatoSyncFile.AlreadyExistButNotSelected)
                            {
                                if (overwriteOption)
                                {
                                    //TASK-2c8e7046: il file va con l'id della SUA riga. Prima, per un grezzo con la post
                                    //produzione omonima, partiva con l'id della riga del psd: la registrazione scriveva nome,
                                    //guid e hash del jpg sulla riga del psd, e il psd spariva dall'archivio. Quale foto
                                    //resta in uso lo decide ConsolidaSelezione (FotoCheDevonoPrevalere): un grezzo invariato
                                    //lascia in uso la sua post produzione.
                                    string pathFile = Path.Combine(extract_sync_path, syF.zipDirOrigin);
                                    var filepath = Path.Combine(pathFile, syF.filename);

                                    //var filepath = Path.Combine(pathToRead, syF.filename);
                                    zipArchive.CreateEntryFromFile(filepath, syF.filename);

                                    olympoJson.Add(new FileOlympoSync()
                                    {
                                        Id = "0",
                                        FileHash = syF.md5,
                                        FileName = syF.filename,
                                        IdRef = syF.id.ToString(),
                                        Size = 0
                                    });


                                    //this.ctx.SaveChanges();

                                    //registraAttivitaDiSyncFoto(0, fotoIstanta.IdArticoloNavigation.Codice, "SyncPacchettoFoto_overwrite", tipoOperazione.syncPacchettoFoto);
                                }
                            }
                            else
                            {
                                syF.filename.ToString();
                            }
                        }

                    }
                }
                
                if (olympoJson.Count == 0)
                    return Ok(result);


                //using var httpClient = new HttpClient();
                string uri = olympusServerUrl+"/foto/uploadPacchettoFoto";


                //msg.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);

                // Lo zip parte dal disco in streaming: caricarlo intero con ReadAllBytes (centinaia di MB
                // di foto) saturava la memoria e i GC fermavano tutte le richieste finche' il sync non finiva.
                // Il form chiude lo stream appena Olimpo risponde, prima di cancellare il file temporaneo.
                HttpResponseMessage response;
                using (var form = PacchettoFotoPerOlimpo(
                           new FileStream(tempFile, FileMode.Open, FileAccess.Read, FileShare.Read, 81920,
                                          FileOptions.Asynchronous | FileOptions.SequentialScan),
                           Path.GetFileName(tempFile), JsonConvert.SerializeObject(olympoJson)))
                {
                    response = await httpClient.PostAsync(uri, form);
                }

                //result.error="Olympus response " + response.IsSuccessStatusCode;

                if (response.IsSuccessStatusCode)
                {
                    var responseBody = await response.Content.ReadAsStringAsync();
                    var dataOlympo = JsonConvert.DeserializeObject<FileOlympoOperazioneMassiva>(responseBody);

                    //Qui ciclo i dati per poter fare l'update dei dati su Istanta (in teoria perchè in pratica aimè li ho gia fatti MA non andrebbe bene
                    //e assegnare il guidID di olympus
                    List<ShortSyncFile> _listRegistro = new List<ShortSyncFile>();
                    //I20-1212: piu' foto dello stesso articolo nel pacchetto (un jpg e un psd) si registrano tutte,
                    //in un ordine definito e con date di modifica crescenti: in uscita va la piu' recente, e prima
                    //era l'ultima dello zip. Ora le post prodotte vanno per ultime, le altre nell'ordine dello zip.
                    DateTime inizioRegistrazione = DateTime.Now;
                    int posizioneRegistrazione = 0;
                    foreach(FileOlympoSync f in OrdineDiRegistrazione(dataOlympo!.lista!, EstensioniPostProduzione(ext_post_lavorazione)))
                    {
                        DateTime orarioRegistrazione = OrarioDiRegistrazione(inizioRegistrazione, posizioneRegistrazione++);
                        //result.error += " -> Olympus file " + f.FileName + "  ID " + f.Id + " ID REF " + f.IdRef;

                        if (f.Id != "")
                        {
                            try
                            {
                                //Olympus ha elaborato bene
                                Int64 idRef = Int64.Parse(f.IdRef!);
                                ArticoliFoto? fotoIstanta = null;

                                SyncFile? syncDetail = result.files.Where(fs => fs.filename == f.FileName).FirstOrDefault();
                                syncDetail!.guidid= f.Id;

                                if (syncDetail != null)
                                {
                                    if (idRef > 0)
                                    {

                                        fotoIstanta = this.ctx.ArticoliFotos.Include(inc=>inc.IdArticoloNavigation).Where(s => s.Id == idRef).FirstOrDefault();

                                        //TASK-2c8e7046: si riscrive solo la riga di questo file (stesso articolo, stesso nome o
                                        //stesso contenuto), mai quella di un'altra foto: la riga del psd riscritta con il jpg
                                        //faceva sparire il psd. Una riga che non corrisponde resta com'e' e il file non risulta
                                        //sincronizzato.
                                        if (!RigaDaAggiornare(fotoIstanta, f.FileName, syncDetail.md5, syncDetail.idArticolo))
                                        {
                                            _logger.LogError("SyncPacchettoFoto: la riga {IdRef} non corrisponde al file {File}, non aggiornata", idRef, f.FileName);
                                            syncDetail.details = $"Foto non registrata: la riga {idRef} dell'archivio non corrisponde a {f.FileName}";
                                            continue;
                                        }

                                        fotoIstanta!.GuidId = f.Id!;
                                        fotoIstanta.PathFoto= f.FileName!;
                                        fotoIstanta.NomeReale = f.FileName!;
                                        fotoIstanta.DataModifica = orarioRegistrazione;
                                        fotoIstanta.Hash = f.FileHash;
                                        fotoIstanta.Attiva = true;
                                        fotoIstanta.StatoSelezione = (Byte)StatoSelezioneFoto.Primaria;

                                        //TASK-2c8e7046: il sync non cancella righe dell'archivio. Qui si toglievano le altre
                                        //righe dell'articolo con lo stesso guid come copie: Olimpo deduplica per MD5, e
                                        //insieme alla riga sbagliata ha cancellato una foto vera. Un doppione si sistema a
                                        //mano, una foto cancellata no.
                                        this.ctx.SaveChanges();

                                        //registraAttivitaDiSyncFoto(0, fotoIstanta.IdArticoloNavigation.Codice + " ID: "  + idRef, "SyncPacchettoFoto_fotoChanged", tipoOperazione.syncPacchettoFoto);
                                    }
                                    else
                                    {


                                        fotoIstanta = new ArticoliFoto();
                                        fotoIstanta.Attiva = true;
                                        fotoIstanta.PathFoto = f.FileName!;
                                        fotoIstanta.NomeReale = f.FileName!;
                                        fotoIstanta.DataInserimento = orarioRegistrazione;
                                        fotoIstanta.DataModifica = orarioRegistrazione;
                                        fotoIstanta.StatoSelezione = (Byte)StatoSelezioneFoto.Primaria;
                                        fotoIstanta.IdArticolo = syncDetail.idArticolo;
                                        fotoIstanta.Hash = f.FileHash;
                                        fotoIstanta.GuidId = f.Id!;
                                        fotoIstanta.Tipo = (Byte)syncDetail.tipo;

                                        //Olimpo deduplica per MD5 e a un file gia' noto restituisce il guid esistente:
                                        //se l'articolo ha gia' quel guid nell'ambito generale si aggiorna quella riga.
                                        var fotoStessoGuid = this.ctx.ArticoliFotos.Where(s => s.IdArticolo == syncDetail.idArticolo && s.GuidId == f.Id).ToList();
                                        var giaRegistrata = RegistroFotoArticolo.GiaRegistrata(fotoStessoGuid, f.Id, fotoIstanta.Area, fotoIstanta.Canale);
                                        if (giaRegistrata != null)
                                        {
                                            fotoIstanta = RegistroFotoArticolo.Riusa(giaRegistrata, fotoIstanta);
                                        }
                                        else
                                        {
                                            this.ctx.ArticoliFotos.Add(fotoIstanta);
                                        }
                                        this.ctx.SaveChanges();

                                        //result.error += " -> Registrata la foto " + fotoIstanta.Id;
                                        syncDetail.id = fotoIstanta.Id;

                                        //registraAttivitaDiSyncFoto(0, "new", "SyncPacchettoFoto_new", tipoOperazione.syncPacchettoFoto);

                                        //}
                                    }


                                    _listRegistro.Add(new ShortSyncFile() { 
                                        filename= syncDetail.filename,
                                        zipOriginDir = syncDetail.zipDirOrigin,
                                        stato = syncDetail.stato,
                                        daPostProdurre= syncDetail.daPostProdurre,
                                    } );

                                    if (fotoIstanta != null && fotoIstanta.Id>0)
                                    {
                                        //Flaggo questa foto come sincronizzata ufficialemente
                                        result.files.Where(fs => fs.filename == f.FileName).FirstOrDefault()!.stato = StatoSyncFile.Synced;

                                        //Elimino il file dal filesystem
                                        var filepath = Path.Combine(pathToRead, f.FileName!);
                                        if (System.IO.File.Exists(filepath))
                                        {
                                            System.IO.File.Delete(filepath);
                                        }   
                                    }


                                }


                            }catch(Exception ex)
                            {
                                //result.error += " -> Errore salvataggio foto " + ex.ToString();
                                //ex.ToString();
                                throw new Exception("Errore salvataggio foto " + ex.ToString());
                            }
                        }
                        else
                        {
                            //Olymps ha avuto un problema
                            //Da capire come gestirlo
                            "?".ToString();
                        }
                    }

                    //TASK-bf5029a5: con il primo invio la pagina manda le foto da post produrre che non partono.
                    StringResult esitoReg = registraAttivitaMassivaDiSyncFoto(new RevisioneSyncFoto{ dir=op.originDir, fileSynced = _listRegistro, totalFilesScanned = op.totalFilesScanned,
                        fermeDaPostProdurre = FermeDaPostProdurre(op.fermeDaPostProdurre, op.files) });
                    Int32 id_att;
                    Int32.TryParse(esitoReg.Esito, out id_att);
                    if (id_att<=0)
                        throw new Exception("Errore registrazione attività di sync foto: " + esitoReg.error);

                    ////Console.WriteLine(responseBody);
                    if (dataOlympo.error!="" && dataOlympo.error!=null)
                    {
                        throw new Exception("Olympo error gestito: " + dataOlympo.error);
                    }

                    //Registro attività
                    result.id_attivita = id_att;
                }
                else
                {
                    ////Console.WriteLine("Error: " + response.StatusCode);
                    throw new Exception("Olympo error " + response.StatusCode);
                }

                //result.error += " FINE";

                result.isScan = false;

                DateTime dtStart = DateTime.Now;
                while (true)
                {
                    try
                    {
                        System.IO.File.Delete(tempFile);
                        break;
                    }
                    catch
                    {
                        if (DateTime.Now.Subtract(dtStart).TotalSeconds > 30)
                        {

                            throw new Exception("Errore eliminazione file temporaneo. Timeout!");
                        }

                        await Task.Delay(1000);
                    }
                }

                return Ok(result);

            }
            catch (Exception ex)
            {
                result.error = ex.Message;
            }

            return Ok(result);
        }

        /// <summary>
        /// I20-1212: le estensioni dei file post prodotti, per l'ordine di registrazione del sync: quelle
        /// configurate (sync_options.extPostLavorazione), qualunque siano, con il punto davanti; .psd se
        /// l'installazione non ne configura nessuna. Le indicazioni della scansione restano sulla sola
        /// configurazione.
        /// </summary>
        public static string[] EstensioniPostProduzione(IEnumerable<string>? configurate)
        {
            string[] estensioni = (configurate ?? Enumerable.Empty<string>())
                .Where(e => !string.IsNullOrWhiteSpace(e))
                .Select(e => e.Trim())
                .Select(e => e.StartsWith(".") ? e : "." + e)
                .ToArray();
            return estensioni.Length > 0 ? estensioni : new[] { ".psd" };
        }

        /// <summary>
        /// I20-1212: in che ordine il sync registra le foto restituite da Olimpo. Olimpo le restituisce
        /// nell'ordine dello zip, e la registrazione da' a ciascuna la data di modifica del momento: in
        /// uscita andava l'ultima dello zip, il jpg o il psd a seconda di come era fatto il pacchetto.
        /// Qui le post prodotte (estensione fra quelle date, senza distinguere le maiuscole) vanno per
        /// ultime, cioe' piu' recenti; per il resto vale l'ordine dello zip.
        /// </summary>
        public static List<FileOlympoSync> OrdineDiRegistrazione(IEnumerable<FileOlympoSync> foto, IEnumerable<string> estensioniPostProduzione)
        {
            if (foto == null)
            {
                throw new ArgumentNullException(nameof(foto));
            }
            string[] post = (estensioniPostProduzione ?? Enumerable.Empty<string>()).ToArray();
            bool postProdotta(FileOlympoSync f) => post.Any(e => string.Equals(Path.GetExtension(f.FileName ?? ""), e, StringComparison.OrdinalIgnoreCase));

            //OrderBy e' stabile: a parita' di tipo resta l'ordine dello zip.
            return foto.Where(f => f != null).OrderBy(f => postProdotta(f) ? 1 : 0).ToList();
        }

        /// <summary>
        /// I20-1212: per ogni articolo di cui il sync ha registrato almeno una foto (Synced), la foto del
        /// pacchetto che deve restare in uscita: fra quelle che sono nell'archivio (registrate ora, gia'
        /// selezionate, gia' presenti non selezionate, o cambiate e non risincronizzate) la post prodotta
        /// (estensione fra quelle date), altrimenti l'ultima nello zip. Le foto arrivano nell'ordine dello
        /// zip, tutte quelle della scansione: la pagina le sincronizza a blocchi di 20 e solo quelle
        /// selezionabili, e nessun blocco vede l'articolo intero. Gli articoli senza foto registrate non ci sono.
        /// TASK-2c8e7046: con fotoInArchivio (le foto degli articoli coinvolti), se vince un grezzo invariato
        /// (daPostProdurre falso: la sua post produzione e' ancora buona) e l'articolo ha in archivio la post
        /// produzione omonima, resta in uso quella, anche se non e' nel pacchetto: il grezzo e' solo la firma.
        /// Un grezzo nuovo o cambiato (daPostProdurre vero) vince: la post produzione va rifatta.
        /// </summary>
        public static List<SyncFile> FotoCheDevonoPrevalere(IEnumerable<SyncFile> files, IEnumerable<string> estensioniPostProduzione, IEnumerable<ArticoliFoto>? fotoInArchivio = null)
        {
            string[] post = (estensioniPostProduzione ?? Enumerable.Empty<string>()).ToArray();
            bool postProdotta(SyncFile f) => FotoPostProdotta(f.filename, post);
            List<ArticoliFoto> archivio = (fotoInArchivio ?? Enumerable.Empty<ArticoliFoto>()).Where(a => a != null).ToList();
            bool inArchivio(SyncFile f) => f.id > 0 && (f.stato == StatoSyncFile.Synced || f.stato == StatoSyncFile.AlreadyExist
                || f.stato == StatoSyncFile.AlreadyExistButNotSelected || f.stato == StatoSyncFile.SyncableAsOverwrite);

            var risultato = new List<SyncFile>();
            var fotoDegliArticoli = (files ?? Enumerable.Empty<SyncFile>())
                .Where(f => f != null && f.idArticolo > 0 && f.tipo == TipoFoto.Foto)
                .GroupBy(f => f.idArticolo);
            foreach (var articolo in fotoDegliArticoli)
            {
                if (!articolo.Any(f => f.stato == StatoSyncFile.Synced))
                {
                    continue;
                }
                List<SyncFile> candidate = articolo.Where(inArchivio).ToList();
                if (candidate.Count == 0)
                {
                    continue;
                }
                SyncFile vince = candidate.LastOrDefault(postProdotta) ?? candidate.Last();
                if (!postProdotta(vince) && !vince.daPostProdurre)
                {
                    ArticoliFoto? postProduzione = PostProduzioneDi(vince.filename, archivio.Where(a => a.IdArticolo == articolo.Key), post);
                    if (postProduzione != null)
                    {
                        vince = new SyncFile
                        {
                            id = postProduzione.Id,
                            idArticolo = articolo.Key,
                            filename = postProduzione.NomeReale ?? "",
                            tipo = TipoFoto.Foto,
                            stato = StatoSyncFile.AlreadyExist
                        };
                    }
                }
                risultato.Add(vince);
            }
            return risultato;
        }

        /// <summary>TASK-2c8e7046: se il nome ha un'estensione di post produzione, senza distinguere le maiuscole.</summary>
        public static bool FotoPostProdotta(string? nomeFile, IEnumerable<string> estensioniPostProduzione)
        {
            string estensione = Path.GetExtension(nomeFile ?? "");
            return estensione != "" && (estensioniPostProduzione ?? Enumerable.Empty<string>())
                .Any(e => string.Equals(estensione, e, StringComparison.OrdinalIgnoreCase));
        }

        /// <summary>
        /// TASK-2c8e7046: la post produzione di un grezzo fra le foto dell'articolo: la foto del prodotto
        /// dell'ambito generale con lo stesso nome senza estensione, senza distinguere le maiuscole, e
        /// un'estensione di post produzione; la piu' recente se ce n'e' piu' d'una. Null se non c'e'.
        /// </summary>
        public static ArticoliFoto? PostProduzioneDi(string? nomeGrezzo, IEnumerable<ArticoliFoto>? fotoDellArticolo, IEnumerable<string> estensioniPostProduzione)
        {
            string radice = Path.GetFileNameWithoutExtension((nomeGrezzo ?? "").Trim());
            if (radice == "")
            {
                return null;
            }
            string[] post = (estensioniPostProduzione ?? Enumerable.Empty<string>()).ToArray();
            return (fotoDellArticolo ?? Enumerable.Empty<ArticoliFoto>())
                .Where(f => f != null && (!f.Tipo.HasValue || f.Tipo == (byte)TipoFoto.Foto))
                .Where(f => string.IsNullOrWhiteSpace(f.Area) && string.IsNullOrWhiteSpace(f.Canale))
                .Where(f => FotoPostProdotta(f.NomeReale, post))
                .Where(f => string.Equals(Path.GetFileNameWithoutExtension((f.NomeReale ?? "").Trim()), radice, StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(f => f.DataModifica)
                .FirstOrDefault();
        }

        /// <summary>
        /// TASK-2c8e7046: se la registrazione di un file restituito da Olimpo puo' riscrivere questa riga
        /// dell'archivio: deve essere dell'articolo del file e avere il suo nome, senza distinguere le
        /// maiuscole, o il suo stesso contenuto. Una riga di un'altra foto (il psd per un jpg) non si tocca.
        /// </summary>
        public static bool RigaDaAggiornare(ArticoliFoto? riga, string? nomeFile, string? md5, long idArticolo)
        {
            if (riga == null)
            {
                return false;
            }
            if (idArticolo > 0 && riga.IdArticolo != idArticolo)
            {
                return false;
            }
            bool stessoNome = !string.IsNullOrWhiteSpace(nomeFile)
                && string.Equals((riga.NomeReale ?? "").Trim(), nomeFile.Trim(), StringComparison.OrdinalIgnoreCase);
            bool stessoContenuto = !string.IsNullOrWhiteSpace(md5) && !string.IsNullOrWhiteSpace(riga.Hash)
                && string.Equals(riga.Hash.Trim(), md5.Trim(), StringComparison.OrdinalIgnoreCase);
            return stessoNome || stessoContenuto;
        }

        /// <summary>TASK-2c8e7046: l'esito della scansione di una foto rispetto alla post produzione.</summary>
        public sealed record EsitoScansionePostProduzione(StatoSyncFile Stato, string? Dettagli, bool DaPostProdurre);

        /// <summary>
        /// TASK-2c8e7046: per una foto del prodotto trovata in archivio o nuova, se e' grezza o post prodotta e
        /// se e' da post produrre, con lo stato e il testo del report. Dettagli null lascia il testo della
        /// scansione. Un grezzo nuovo o cambiato e' sempre da post produrre, e se c'e' la sua post produzione
        /// il report dice che va rifatta. Un grezzo invariato con la sua post produzione non lo e': se la post
        /// produzione non e' in uso il grezzo e' "non selezionato", e sincronizzandolo torna in uso la post
        /// produzione (FotoCheDevonoPrevalere). Le foto extra (loghi, bollini...) non sono mai da post produrre.
        /// Pura: le foto dell'articolo arrivano gia' lette.
        /// </summary>
        public static EsitoScansionePostProduzione EsitoPostProduzione(string? nomeFile, StatoSyncFile stato, TipoFoto tipo,
            ArticoliFoto? fotoTrovata, IEnumerable<ArticoliFoto>? fotoDellArticolo, string? codiceArticolo, IEnumerable<string> estensioniPostProduzione)
        {
            string nome = nomeFile ?? "";
            string articolo = codiceArticolo ?? "";
            string[] post = (estensioniPostProduzione ?? Enumerable.Empty<string>()).ToArray();
            List<ArticoliFoto> foto = (fotoDellArticolo ?? Enumerable.Empty<ArticoliFoto>()).Where(f => f != null).ToList();
            bool nonInUso(ArticoliFoto f) => foto.Any(a => a.DataModifica > f.DataModifica);
            bool fotoDelProdotto = tipo == TipoFoto.Foto
                && (fotoTrovata == null || !fotoTrovata.Tipo.HasValue || fotoTrovata.Tipo == (byte)TipoFoto.Foto);
            bool grezza = fotoDelProdotto && !FotoPostProdotta(nome, post);

            if (stato == StatoSyncFile.AlreadyExist)
            {
                if (fotoTrovata == null)
                {
                    return new EsitoScansionePostProduzione(stato, null, false);
                }
                if (!grezza)
                {
                    return nonInUso(fotoTrovata)
                        ? new EsitoScansionePostProduzione(StatoSyncFile.AlreadyExistButNotSelected, $"Foto {nome} non selezionata. Articolo: {articolo}", false)
                        : new EsitoScansionePostProduzione(stato, $"Foto {nome} già selezionata. Articolo: {articolo}", false);
                }

                ArticoliFoto? postProduzione = PostProduzioneDi(nome, foto, post);
                if (postProduzione != null)
                {
                    return nonInUso(postProduzione)
                        ? new EsitoScansionePostProduzione(StatoSyncFile.AlreadyExistButNotSelected,
                            $"Grezzo {nome} invariato: la sua post produzione {postProduzione.NomeReale} non è in uso. Sincronizzando il grezzo torna in uso {postProduzione.NomeReale}. Articolo: {articolo}", false)
                        : new EsitoScansionePostProduzione(stato,
                            $"Grezzo {nome} invariato: in uso la sua post produzione {postProduzione.NomeReale}. Articolo: {articolo}", false);
                }

                return nonInUso(fotoTrovata)
                    ? new EsitoScansionePostProduzione(StatoSyncFile.AlreadyExistButNotSelected, $"Foto grezza (non ancora post prodotta) {nome} non selezionata. Articolo: {articolo}", true)
                    : new EsitoScansionePostProduzione(stato, $"Foto grezza (non ancora post prodotta) {nome} già selezionata. Articolo: {articolo}", true);
            }

            if (stato == StatoSyncFile.SyncableAsOverwrite || stato == StatoSyncFile.SyncableAsNew)
            {
                if (!grezza)
                {
                    return new EsitoScansionePostProduzione(stato, null, false);
                }
                ArticoliFoto? postProduzione = PostProduzioneDi(nome, foto, post);
                if (postProduzione != null)
                {
                    string cosa = stato == StatoSyncFile.SyncableAsNew ? "Nuovo grezzo" : "Grezzo cambiato";
                    return new EsitoScansionePostProduzione(stato,
                        $"{cosa} {nome}: la post produzione {postProduzione.NomeReale} va rifatta. Articolo: {articolo}", true);
                }
                return new EsitoScansionePostProduzione(stato, null, true);
            }

            return new EsitoScansionePostProduzione(stato, null, false);
        }

        /// <summary>
        /// I20-1212: la data di modifica della foto registrata alla posizione data: un microsecondo dopo
        /// la precedente (data_modifica e' un timestamp di PostgreSQL, al microsecondo), cosi' l'ordine
        /// di registrazione decide la foto in uscita senza dipendere dai tempi del server.
        /// </summary>
        public static DateTime OrarioDiRegistrazione(DateTime inizio, int posizione)
        {
            return inizio.AddTicks(posizione * 10L);
        }

        /// <summary>
        /// TASK-10858197: le scansioni morte senza scrivere il loro risultato, guid -> messaggio per la pagina.
        /// In memoria: servono solo alla pagina che sta aspettando, e una voce vecchia di un giorno si toglie.
        /// </summary>
        private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, (string messaggio, DateTime quando)> scansioniNonRiuscite = new();

        public static void RegistraScansioneNonRiuscita(string guidid, string messaggio)
        {
            DateTime adesso = DateTime.Now;
            foreach (var voce in scansioniNonRiuscite)
            {
                if (adesso - voce.Value.quando > TimeSpan.FromDays(1))
                {
                    scansioniNonRiuscite.TryRemove(voce.Key, out _);
                }
            }
            scansioniNonRiuscite[guidid] = (messaggio, adesso);
        }

        public static string? ScansioneNonRiuscita(string guidid)
        {
            return guidid != null && scansioniNonRiuscite.TryGetValue(guidid, out var voce) ? voce.messaggio : null;
        }

        /// <summary>
        /// TASK-10858197: l'esito che il sync avra' su ogni foto del report, con le scelte correnti della pagina
        /// (sincronizza: la riga partira'). Simula il sync - le foto che partono diventano registrate - e chiede
        /// a FotoCheDevonoPrevalere quale foto restera' in uscita per ogni articolo: la stessa regola di
        /// ConsolidaSelezione, cosi' l'anteprima non dice una cosa e il sync ne fa un'altra. Gli esiti sono
        /// nell'ordine delle foto. Pura: niente database.
        /// TASK-2c8e7046: con fotoInArchivio vale anche la regola del grezzo invariato, che lascia in uso la sua
        /// post produzione: le foto dell'articolo che partono non diventano selezionate e l'esito dice quale resta.
        /// </summary>
        public static List<string> EsitiDopoSync(IList<FotoInAnteprima> files, IEnumerable<string> estensioniPostProduzione, IEnumerable<ArticoliFoto>? fotoInArchivio = null)
        {
            var elenco = files ?? new List<FotoInAnteprima>();
            //Le foto nuove che partono non hanno ancora un id, e FotoCheDevonoPrevalere considera in archivio
            //solo le foto con un id: uno finto e diverso per ognuna, solo per la simulazione.
            var simulate = elenco.Select((f, i) => new SyncFile
            {
                filename = f?.filename ?? "",
                idArticolo = f?.idArticolo ?? 0,
                tipo = f?.tipo ?? TipoFoto.Foto,
                id = f == null ? 0 : (f.id > 0 ? f.id : (f.sincronizza ? long.MaxValue - i : 0)),
                stato = f == null ? StatoSyncFile.None : (f.sincronizza ? StatoSyncFile.Synced : f.stato),
                daPostProdurre = f?.daPostProdurre ?? false
            }).ToList();
            var prevalenti = FotoCheDevonoPrevalere(simulate, estensioniPostProduzione, fotoInArchivio);
            var articoliCoinvolti = prevalenti.Select(p => p.idArticolo).ToHashSet();
            //Le post produzioni in archivio che restano in uso al posto di un grezzo del pacchetto.
            var inUsoFuoriDalPacchetto = prevalenti
                .Where(p => !simulate.Any(s => ReferenceEquals(s, p)))
                .GroupBy(p => p.idArticolo)
                .ToDictionary(g => g.Key, g => g.First());

            bool nuova(StatoSyncFile s) => s == StatoSyncFile.Syncable || s == StatoSyncFile.SyncableAsNew;
            //TASK-bf5029a5: un grezzo gia' in uscita e da post produrre (la scansione lo segna AlreadyExist solo
            //quando e' in uso) resta in uscita: "Nessuna modifica" o "Resta selezionata" lo facevano sembrare a posto.
            bool grezzoInUscita(FotoInAnteprima f) => f.stato == StatoSyncFile.AlreadyExist && f.tipo == TipoFoto.Foto && f.daPostProdurre;
            var esiti = new List<string>();
            for (int i = 0; i < elenco.Count; i++)
            {
                FotoInAnteprima? f = elenco[i];
                if (f == null || f.idArticolo <= 0 || f.stato == StatoSyncFile.NoMatch || f.stato == StatoSyncFile.NotInTracciato)
                {
                    esiti.Add("Non sincronizzata");
                    continue;
                }
                if (prevalenti.Any(p => ReferenceEquals(p, simulate[i])))
                {
                    esiti.Add(grezzoInUscita(f) ? EsitoGrezzoInUscita
                        : f.stato == StatoSyncFile.AlreadyExist ? "Resta selezionata" : "Diverrà selezionata");
                    continue;
                }
                if (f.tipo == TipoFoto.Foto && (f.sincronizza || f.stato == StatoSyncFile.AlreadyExist)
                    && inUsoFuoriDalPacchetto.TryGetValue(f.idArticolo, out SyncFile? inUso))
                {
                    esiti.Add($"Non selezionata: in uso {inUso.filename}");
                    continue;
                }
                if (f.sincronizza)
                {
                    esiti.Add(nuova(f.stato) ? "Nuova, non selezionata"
                        : f.stato == StatoSyncFile.SyncableAsOverwrite ? "Aggiornata, non selezionata"
                        : "Non selezionata");
                    continue;
                }
                if (nuova(f.stato))
                {
                    esiti.Add("Non sincronizzata");
                    continue;
                }
                if (f.stato == StatoSyncFile.AlreadyExist && f.tipo == TipoFoto.Foto && articoliCoinvolti.Contains(f.idArticolo))
                {
                    esiti.Add("Non più selezionata");
                    continue;
                }
                esiti.Add(grezzoInUscita(f) ? EsitoGrezzoInUscita : "Nessuna modifica");
            }
            return esiti;
        }

        /// <summary>TASK-bf5029a5: l'esito di un grezzo gia' in uscita e da post produrre che resta in uscita.</summary>
        public const string EsitoGrezzoInUscita = "Resta in uscita (grezzo da post produrre)";

        /// <summary>
        /// TASK-bf5029a5: le foto del report da post produrre che non partono nel sync (gia' in uscita, gia' in
        /// archivio con la sovrascrittura spenta, non scelte), da scrivere nel registro accanto alle sincronizzate
        /// perche' l'operatore le ritrovi anche dopo aver chiuso la pagina. Solo quelle da post produrre, una per
        /// nome, e nessuna che parta in questo invio. Non vanno a Olimpo e non toccano l'archivio. Pura.
        /// </summary>
        public static List<ShortSyncFile> FermeDaPostProdurre(string? fermeJson, IEnumerable<SyncFile>? inviate)
        {
            List<SyncFile>? ferme = null;
            if (!string.IsNullOrWhiteSpace(fermeJson))
            {
                try
                {
                    ferme = JsonConvert.DeserializeObject<List<SyncFile>>(fermeJson);
                }
                catch (JsonException)
                {
                    //Un elenco illeggibile non deve far perdere il registro delle foto sincronizzate.
                    ferme = null;
                }
            }
            return FermeDaPostProdurre(ferme, inviate);
        }

        public static List<ShortSyncFile> FermeDaPostProdurre(IEnumerable<SyncFile>? ferme, IEnumerable<SyncFile>? inviate)
        {
            var nomiInviati = new HashSet<string>((inviate ?? Enumerable.Empty<SyncFile>())
                .Where(f => f != null && !string.IsNullOrWhiteSpace(f.filename))
                .Select(f => f.filename), StringComparer.OrdinalIgnoreCase);
            return (ferme ?? Enumerable.Empty<SyncFile>())
                .Where(f => f != null && f.daPostProdurre && !string.IsNullOrWhiteSpace(f.filename) && !nomiInviati.Contains(f.filename))
                .GroupBy(f => f.filename, StringComparer.OrdinalIgnoreCase)
                .Select(g => g.First())
                .Select(f => new ShortSyncFile
                {
                    filename = f.filename,
                    zipOriginDir = f.zipDirOrigin ?? "",
                    stato = f.stato,
                    daPostProdurre = true
                })
                .ToList();
        }

        /// <summary>
        /// TASK-10858197: l'anteprima del report: gli esiti di EsitiDopoSync, nell'ordine delle foto ricevute.
        /// Niente database e niente Olimpo: la pagina la chiede quando cambiano le scelte.
        /// TASK-c0dd1af9: l'elenco arriva in JSON nel corpo; come form, oltre le 1024 foto il binder delle
        /// liste (MaxModelBindingCollectionSize) falliva prima dell'azione.
        /// </summary>
        [HttpPut]
        [Route("SyncFoto/AnteprimaSync")]
        public async Task<IActionResult> AnteprimaSync([FromBody] AnteprimaSyncRequest req)
        {
            List<FotoInAnteprima> files = req?.files ?? new List<FotoInAnteprima>();
            //TASK-2c8e7046: le foto in archivio degli articoli, per la regola del grezzo invariato.
            List<ArticoliFoto> fotoInArchivio = await FotoInArchivioDegliArticoli(files.Where(f => f != null).Select(f => f.idArticolo));
            return Ok(new { esiti = EsitiDopoSync(files, EstensioniPostProduzione(ext_post_lavorazione), fotoInArchivio) });
        }

        /// <summary>
        /// TASK-2c8e7046: le foto del prodotto post prodotte degli articoli indicati, per FotoCheDevonoPrevalere:
        /// sola lettura, una query.
        /// </summary>
        private async Task<List<ArticoliFoto>> FotoInArchivioDegliArticoli(IEnumerable<long> idArticoli)
        {
            List<long> ids = (idArticoli ?? Enumerable.Empty<long>()).Where(id => id > 0).Distinct().ToList();
            if (ids.Count == 0)
            {
                return new List<ArticoliFoto>();
            }
            string[] post = EstensioniPostProduzione(ext_post_lavorazione);
            List<ArticoliFoto> foto = await this.ctx.ArticoliFotos.AsNoTracking().Where(f => ids.Contains(f.IdArticolo)).ToListAsync();
            return foto.Where(f => FotoPostProdotta(f.NomeReale, post)).ToList();
        }

        /// <summary>
        /// I20-1212: a sync finito la pagina manda l'elenco della scansione (nell'ordine dello zip, con lo
        /// stato dopo i blocchi) e per ogni articolo la foto che deve prevalere (FotoCheDevonoPrevalere)
        /// torna la foto in uscita: data di modifica adesso, attiva e primaria. Senza Olimpo e senza file:
        /// una query sulle righe coinvolte e un salvataggio. Una riga si tocca solo se e' dell'articolo indicato.
        /// TASK-c0dd1af9: l'elenco arriva in JSON nel corpo, come per AnteprimaSync: il pacchetto puo' superare
        /// le 1024 foto.
        /// </summary>
        [HttpPut]
        [Route("SyncFoto/ConsolidaSelezione")]
        public async Task<IActionResult> ConsolidaSelezione([FromBody] SyncFileOperation op)
        {
            try
            {
                List<SyncFile> files = op?.files ?? new List<SyncFile>();
                //TASK-2c8e7046: un grezzo invariato lascia in uso la sua post produzione in archivio.
                List<ArticoliFoto> fotoInArchivio = await FotoInArchivioDegliArticoli(files.Where(f => f != null).Select(f => f.idArticolo));
                List<SyncFile> prevalenti = FotoCheDevonoPrevalere(files, EstensioniPostProduzione(ext_post_lavorazione), fotoInArchivio);
                if (prevalenti.Count == 0)
                {
                    return Ok(new { consolidate = 0 });
                }

                List<Int64> ids = prevalenti.Select(p => p.id).ToList();
                List<ArticoliFoto> righe = await this.ctx.ArticoliFotos.Where(f => ids.Contains(f.Id)).ToListAsync();

                DateTime adesso = DateTime.Now;
                int consolidate = 0;
                foreach (SyncFile prevale in prevalenti)
                {
                    ArticoliFoto? riga = righe.FirstOrDefault(r => r.Id == prevale.id && r.IdArticolo == prevale.idArticolo);
                    if (riga == null)
                    {
                        continue;
                    }
                    riga.DataModifica = OrarioDiRegistrazione(adesso, consolidate);
                    riga.Attiva = true;
                    riga.StatoSelezione = (Byte)StatoSelezioneFoto.Primaria;
                    consolidate++;
                }
                await this.ctx.SaveChangesAsync();

                return Ok(new { consolidate = consolidate });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "ConsolidaSelezione non riuscita");
                return StatusCode(500, new { error = "Selezione delle foto in uscita non riuscita" });
            }
        }

        /// <summary>
        /// La richiesta di SyncPacchettoFoto verso {Olimpo}/foto/uploadPacchettoFoto: lo zip nel campo
        /// "file" e i metadati nel campo "json_meta_foto". Prende lo zip come stream, cosi' non passa
        /// mai intero dalla memoria; lo stream appartiene al form e si chiude con lui.
        /// Intestazioni e nomi dei campi sono quelli che Olimpo riceve da sempre.
        /// </summary>
        public static MultipartFormDataContent PacchettoFotoPerOlimpo(Stream zip, string nomeZip, string jsonMetaFoto)
        {
            var form = new MultipartFormDataContent();

            var fileContent = new StreamContent(zip);
            fileContent.Headers.ContentType = MediaTypeHeaderValue.Parse("multipart/form-data");
            form.Add(fileContent, "file", nomeZip);

            form.Add(new StringContent(jsonMetaFoto, Encoding.UTF8, "application/json"), "json_meta_foto");
            return form;
        }

        /// Le foto extra di una ref che la sincronizzazione del Plugin scarica nella cartella Loghi,
        /// da cui l'impaginazione le piazza. Solo quelle con un file proprio: un puntatore rimanda a
        /// un logo dell'archivio Loghi/Bolli, che arriva con getPacchettoLoghiBolliAsContract. Anche
        /// le disattivate: l'operatore le riattiva dal Plugin senza rifare la sincronizzazione.
        /// Tipo dice al Plugin che e' una foto extra; le foto del prodotto restano senza.
        public static List<FileOlympoSync> FotoExtraDaScaricare(IEnumerable<LogoBollo_ExtraNoAuto>? fotoExtra)
        {
            if (fotoExtra == null)
            {
                return new List<FileOlympoSync>();
            }

            return fotoExtra
                .Where(f => f != null && !f.puntatore && !string.IsNullOrEmpty(f.guidId) && f.tipo != (Byte)TipoFoto.Foto)
                .Select(f => new FileOlympoSync
                {
                    Id = f.guidId,
                    FileName = f.nome,
                    IdRef = f.id.ToString(),
                    Tipo = (TipoFoto)f.tipo
                }).ToList();
        }

        /// Le foto extra di una ref come le mette nel record FicoProcess.impacchettaInfoRecord: quelle
        /// che non sono foto del prodotto, tranne quelle riservate a un altro canale o a un'altra area.
        public static List<LogoBollo_ExtraNoAuto> FotoExtraDellaRef(IEnumerable<ArticoliFoto>? foto, string? area, string? canale)
        {
            if (foto == null)
            {
                return new List<LogoBollo_ExtraNoAuto>();
            }

            return foto
                .Where(f => f.Tipo.HasValue && f.Tipo != (Byte)TipoFoto.Foto)
                .Where(f => f.Canale == null || f.Canale == canale)
                .Where(f => f.Area == null || f.Area == area)
                .Select(f => new LogoBollo_ExtraNoAuto
                {
                    id = f.Id,
                    nome = f.NomeReale,
                    area = f.Area,
                    canale = f.Canale,
                    guidId = f.GuidId,
                    tipo = f.Tipo!.Value,
                    attiva = f.Attiva ?? false,
                    puntatore = f.Puntatore
                }).ToList();
        }

        /// Foto.Extra di un record del kit: una lista nel record appena costruito, un JArray o una
        /// stringa JSON quando il record e' passato da una serializzazione.
        public static List<LogoBollo_ExtraNoAuto>? LeggiFotoExtra(object? valore)
        {
            if (valore is List<LogoBollo_ExtraNoAuto> lista)
            {
                return lista;
            }
            if (valore is JArray array)
            {
                return array.ToObject<List<LogoBollo_ExtraNoAuto>>();
            }
            if (valore is string testo && testo != "")
            {
                return JsonConvert.DeserializeObject<List<LogoBollo_ExtraNoAuto>>(testo);
            }
            return null;
        }

        /// I20-1230: i record del kit di cui il pacchetto foto porta la foto del prodotto: le primarie e
        /// le secondarie dei gruppi. Le ref non selezionate (StatoSelezione 3) restano fuori, si
        /// scaricano da Foto P/S quando servono. Un record senza stato, o con uno stato che non si legge,
        /// resta dentro: meglio una foto in piu' che una che manca.
        public static List<ArticoloInKit> RecordConFotoNelPacchetto(IEnumerable<ArticoloInKit>? records)
        {
            if (records == null)
            {
                return new List<ArticoloInKit>();
            }

            return records.Where(r => r?.recordInTracciato != null && StatoConFotoNelPacchetto(r.recordInTracciato)).ToList();
        }

        private static bool StatoConFotoNelPacchetto(Dictionary<string, object> record)
        {
            if (!record.TryGetValue(GLOBAL_VARIABLES.keyXMLSelezione, out var valore) || valore == null)
            {
                return true;
            }

            if (!byte.TryParse(Convert.ToString(valore, System.Globalization.CultureInfo.InvariantCulture), out var stato))
            {
                return true;
            }

            return stato != (byte)TipoSelezioneMenabo.None;
        }

        /// Le foto extra da scaricare di tutti i record di un kit, quelle che l'impaginazione piazza
        /// dalla cartella Loghi. Le usano il pacchetto completo e la sync loghi della lavorazione.
        public static List<FileOlympoSync> FotoExtraDeiRecord(IEnumerable<ArticoloInKit>? records)
        {
            var richieste = new List<FileOlympoSync>();
            if (records == null)
            {
                return richieste;
            }

            string k_foto_extra = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoExtra;
            var soloPerLaLavorazione = new List<FileOlympoSync>();
            foreach (var record in records)
            {
                if (record?.recordInTracciato != null && record.recordInTracciato.TryGetValue(k_foto_extra, out var fotoExtra))
                {
                    richieste.AddRange(FotoExtraDaScaricare(LeggiFotoExtra(fotoExtra)));
                }
                if (record?.recordInTracciato != null && record.recordInTracciato.TryGetValue(GLOBAL_VARIABLES.keyExtraLavorazione, out var decisioni))
                {
                    soloPerLaLavorazione.AddRange(FileAggiuntiSoloPerLaLavorazione(decisioni));
                }
            }
            //La stessa decisione sta su ogni record del box: il suo file si chiede una volta.
            richieste.AddRange(soloPerLaLavorazione.GroupBy(r => (r.Id, r.FileName)).Select(g => g.First()));
            return richieste;
        }

        /// I file aggiunti dal Plugin solo per una lavorazione (decisione Aggiungi con il GUID di
        /// Olimpo): vanno nella cartella Loghi di chiunque apra la lavorazione, non solo di chi li ha
        /// aggiunti. Le decisioni senza GUID (un logo dell'archivio, o registrate prima) non ne hanno.
        public static List<FileOlympoSync> FileAggiuntiSoloPerLaLavorazione(object? decisioni)
        {
            List<RevisioneExtraLavorazioneFromIndd>? voci = null;
            try
            {
                voci = decisioni switch
                {
                    List<RevisioneExtraLavorazioneFromIndd> lista => lista,
                    JArray array => array.ToObject<List<RevisioneExtraLavorazioneFromIndd>>(),
                    string testo when testo != "" => JsonConvert.DeserializeObject<List<RevisioneExtraLavorazioneFromIndd>>(testo),
                    null => null,
                    _ => JsonConvert.DeserializeObject<List<RevisioneExtraLavorazioneFromIndd>>(JsonConvert.SerializeObject(decisioni)),
                };
            }
            catch (JsonException)
            {
                voci = null;
            }

            return (voci ?? new List<RevisioneExtraLavorazioneFromIndd>())
                .Where(v => v != null && v.azione == AzioneExtraLavorazione.Aggiungi && !string.IsNullOrEmpty(v.guidId) && !string.IsNullOrEmpty(v.nome))
                .Select(v => new FileOlympoSync
                {
                    Id = v.guidId,
                    FileName = v.nome,
                    IdRef = "0",
                    Tipo = v.tipoFoto > 0 ? (TipoFoto)v.tipoFoto : (v.tipo == TipoElementoBox.Logo ? TipoFoto.Logo : TipoFoto.Bollino)
                }).ToList();
        }

        /// Olimpo risponde con hash e dimensione ma il tipo non lo conosce: lo rimettiamo dalle
        /// richieste, per id e nome del file. Le foto del prodotto restano senza tipo.
        public static List<FileOlympoSync> ConTipoDelleRichieste(List<FileOlympoSync>? risposta, IEnumerable<FileOlympoSync> richieste)
        {
            if (risposta == null)
            {
                return new List<FileOlympoSync>();
            }

            var tipi = richieste
                .Where(r => r.Tipo != 0 && r.Id != null)
                .GroupBy(r => (r.Id!, r.FileName ?? ""))
                .ToDictionary(g => g.Key, g => g.First().Tipo);

            foreach (var voce in risposta)
            {
                if (voce.Id != null && tipi.TryGetValue((voce.Id, voce.FileName ?? ""), out var tipo))
                {
                    voce.Tipo = tipo;
                }
            }
            return risposta;
        }

        /// Attiva o disattiva una foto extra. Con codice (una referenza o un codice gruppo, in query)
        /// cambia solo le righe di quelle referenze: lo stesso logo collegato a piu' articoli ha lo
        /// stesso GUID, e senza codice si cambiava la prima riga trovata, anche di un altro articolo.
        /// Senza codice resta il comportamento di prima, per i Plugin non ancora aggiornati.
        [HttpGet]
        [Route("SyncFoto/attivaDisattivaFotoExtra/{guidId}/{attiva}")]
        public async Task<IActionResult> attivaDisattivaFotoExtra(string guidId, bool attiva, [FromQuery] string? codice = null, [FromQuery] long idLavRec = 0)
        {
            BoolResult result = new BoolResult();
            try
            {
                //TASK-22d7fad2: la foto extra e' dell'articolo: da un derivato si esclude solo per la lavorazione.
                RecordDellaLavorazione.RifiutaSulDerivato(idLavRec, "Attivare o disattivare una foto extra dell'articolo");
                var codici = FotoExtraDiPiuArticoli.Codici(codice);
                var righeDelGuid = this.ctx.ArticoliFotos.Include(f => f.IdArticoloNavigation)
                    .Where(f => f.GuidId == guidId && (codici.Count == 0 || codici.Contains(f.IdArticoloNavigation.Codice!)))
                    .ToList();
                var daCambiare = FotoExtraDiPiuArticoli.DaAttivare(righeDelGuid, f => f.IdArticoloNavigation?.Codice, codice);

                if(daCambiare.Count == 0)
                {
                    throw new Exception("Foto con guidId ("+guidId+")non trovata nel Database" + (codici.Count > 0 ? " per " + string.Join(",", codici) : ""));
                }

                if(daCambiare.Any(f => f.Tipo == (byte)TipoFoto.Foto))
                {
                    throw new Exception("L'operazione può essere effettuata solo per foto Extra");
                }

                foreach (var foto in daCambiare)
                {
                    foto.Attiva = attiva;
                }
                this.ctx.SaveChanges();
                InvalidaKitDeiCodici(daCambiare.Select(f => f.IdArticoloNavigation?.Codice ?? ""));
                result.Esito = true;
            }
            catch (Exception ex)
            {
                result.Esito = false;
                result.error = ex.Message;
            }

            return Ok(result);
        }


        [HttpGet]
        [Route("SyncFoto/scanSyncFromDb")]
        public async Task<IActionResult> scanSyncFromDb()
        {
            SyncResult result = new SyncResult();

            try
            {

                JObject? o1 = JObject.Parse(System.IO.File.ReadAllText(this.path_external_source + "SourceUnita.json"));
                DbUnita archiviDB = o1.ToObject<DbUnita>()!;
                List<DbUnitaItem> sync_folders = archiviDB.source.Where(s => s.syncFolder).ToList();
                DbUnitaItem web_folder = archiviDB!.source.Where(s => s.webFolder).FirstOrDefault()!;
                DbUnitaItem alta_folder = archiviDB!.source.Where(s => !s.webFolder && !s.syncFolder && !s.exportFolder).FirstOrDefault()!;

                if (web_folder == null)
                {
                    throw new Exception("Web folder not found");
                }
                if (alta_folder == null)
                {
                    throw new Exception("Alta folder not found");
                }

                string jsonRequest = Newtonsoft.Json.JsonConvert.SerializeObject(sync_folders);
                List<Dictionary<string, object>>? req = Newtonsoft.Json.JsonConvert.DeserializeObject<List<Dictionary<string, object>>>(jsonRequest);
                PhotoManager phManager = new PhotoManager(req);

                List<string> fotoDb = this.ctx.ArticoliFotos.Select(s => s.NomeReale).ToList();

                string opRes = phManager.scanSyncFotoFromDb(fotoDb);
                result = JsonConvert.DeserializeObject<SyncResult>(opRes)!;

            }
            catch (Exception ex)
            {
                result.error = ex.ToString();
            }

            return Ok(result);
        }

        List<ArticoliFoto> TrovaIstanzeStessaImmagine(
    Articoli articolo,
    string nomeReale,
    string? hash)
        {
            return articolo.ArticoliFotos!
                .Where(f =>
                    string.Equals(f.NomeReale, nomeReale, StringComparison.OrdinalIgnoreCase) &&
                    string.Equals(f.Hash, hash, StringComparison.OrdinalIgnoreCase)) 
                .ToList();
        }

        [Route("SyncFoto/updateFotoFromIndd/{id_operazione}")]
        public async Task<IActionResult> updateFotoFromIndd([FromForm] FileIndd _file, int id_operazione=0)
        {
            ArticoliFoto result = new ArticoliFoto();
            ArticoliFoto? fotoPerLaLavorazione = null;
            try
            {
                Stopwatch stopwatch = Stopwatch.StartNew();
                stopwatch.Start();
                Console.WriteLine($"1. updateFotoFromIndd {DateTime.Now}");

                _file.Normalize();
                //TASK-22d7fad2: da un derivato una foto nuova si carica solo per questa lavorazione.
                RecordDellaLavorazione.RifiutaSulDerivatoFuoriDaiMeta(_file.idLavRec, _file.uploadMethod == FileInddUploadMethod.RelativoAllaLavorazione, "Il caricamento di una foto in archivio");
                List<string> codiciList = new List<string>();
                codiciList.AddRange(_file.codice!.Split(","));
                string guidOlympo = "";
                //Che senso ha questo array?
                //Sto facendo upload foto e sarà per forza solo su singolo, non posso invaire una foto che vale per più codici REF
                string md5 = "";
                long idLavorazioneRec = 0;

                Console.WriteLine($"2. updateFotoFromIndd {stopwatch.ElapsedMilliseconds}");

                if (_file.idLavorazione != 0)
                {
                    //I20-1088: la riga dell'impaginazione del box, non la prima che contiene il codice.
                    PromoLavorazioniRecord? plrItem = RecordDellaLavorazione.Trova(this.ctx2, this.ctx2.PromoLavorazioniRecords.Include(i1 => i1.IdPromoTracciatiRecordNavigation).Where(plr => plr.IdLavorazione == _file.idLavorazione && plr.CodiceGruppo!.Contains(_file.codice)), _file.idRec, _file.codice, _file.idLavorazione, _file.idLavRec);

                    if (plrItem == null)
                        throw new Exception($"Nessun elemento trovato con ID Record Tracciato {_file.idRec} trovato, Codice {_file.codice} non disponibile");
                    idLavorazioneRec = plrItem.Id;
                }

                //TASK-6fb580d3: la foto del prodotto caricata solo per la lavorazione non entra
                //nell'archivio dell'articolo.
                bool fotoSoloDelMeta = _file.uploadMethod == FileInddUploadMethod.RelativoAllaLavorazione && _file.tipo == TipoFoto.Foto;
                //I20-1307: «Salva in archivio» dal Plugin. La foto entra in archivio disattiva e non
                //selezionata, qualunque sia il nome, e i meta della lavorazione non si toccano.
                bool soloArchivio = _file.salvaInArchivioSenzaUso && _file.tipo == TipoFoto.Foto && _file.uploadMethod != FileInddUploadMethod.RelativoAllaLavorazione;
                //TASK-78558a49: «Non metterla come primaria» dalla Scheda articolo. La foto nuova nasce attiva
                //ma piu' vecchia della foto in uso; un'omonima sostituita cambia il file e basta.
                bool nonPrimaria = _file.nonPrimaria && !soloArchivio && _file.tipo == TipoFoto.Foto && _file.uploadMethod != FileInddUploadMethod.RelativoAllaLavorazione;


                //Collegamento ad Olympus
                //using var httpClient = new HttpClient();
                string uri = olympusServerUrl + "/foto/uploadFoto";


                //msg.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);

                byte[] arrBytes = new byte[_file.file!.Length];
                _file.file.OpenReadStream().ReadExactly(arrBytes, 0, (int)_file.file.Length);

                md5 = Crypto.GetMD5HashFromFile(arrBytes);

                //TASK-dc0c0350: con il nome di una foto dell'archivio, o di un'altra foto caricata
                //solo per una lavorazione con un contenuto diverso, la foto si rinomina da sola in
                //nome_soloLavorazione_N: nella cartella Links non ci sono mai due file diversi con lo
                //stesso nome. Si decide prima di caricarla su Olimpo, che la conserva con quel nome.
                string nomeDelFile = _file.nomeFile!;
                if (fotoSoloDelMeta)
                {
                    var fotoDegliArticoli = this.ctx.ArticoliFotos.Include(f => f.IdArticoloNavigation).Where(f => codiciList.Contains(f.IdArticoloNavigation.Codice)).ToList();
                    nomeDelFile = RegistroFotoArticolo.NomePerLaSolaLavorazione(fotoDegliArticoli, FotoGiaCaricateSoloPerLavorazione(codiciList), _file.nomeFile!, md5, _file.rinominaSoloLavorazioneSempre);
                    if (nomeDelFile != _file.nomeFile)
                    {
                        Console.WriteLine($"updateFotoFromIndd: {_file.nomeFile} solo per la lavorazione rinominata in {nomeDelFile}");
                    }
                }

                var form = new MultipartFormDataContent();

                Console.WriteLine($"3. updateFotoFromIndd {stopwatch.ElapsedMilliseconds}");

                var fileContent = new ByteArrayContent(arrBytes);
                fileContent.Headers.ContentType = MediaTypeHeaderValue.Parse("multipart/form-data");

                FileOlympoSync olympoJson = new FileOlympoSync()
                {
                    Id = "0",
                    FileHash = md5,
                    FileName = nomeDelFile,
                    IdRef = "0",//articolo.Id.ToString(),
                    Size = 0
                };

                form.Add(fileContent, "file", nomeDelFile);
                //form.Add(new StringContent(md5), "hash");

                string jsString = JsonConvert.SerializeObject(olympoJson);
                var contentJson = new StringContent(jsString, Encoding.UTF8, "application/json");
                form.Add(contentJson, "json_meta_foto");


                var response = await httpClient.PostAsync(uri, form);           

                
                if (response.IsSuccessStatusCode)
                {
                    Console.WriteLine($"4. updateFotoFromIndd {stopwatch.ElapsedMilliseconds}");

                    var responseBody = await response.Content.ReadAsStringAsync();
                    var dataOlympo = JsonConvert.DeserializeObject<FileOlympoOperazioneSingola>(responseBody);
                    guidOlympo = dataOlympo!.record!.Id!;

                    ////Console.WriteLine(responseBody);
                }
                else
                {
                    ////Console.WriteLine("Error: " + response.StatusCode);
                    throw new Exception("Olympo error " + response.StatusCode);
                }



                if (guidOlympo != "")
                {
                    foreach (string codice in codiciList)
                    {


                        if (fotoSoloDelMeta)
                        {
                            //TASK-6fb580d3: nessuna riga in articoli_foto. Il Plugin riceve nome, GUID
                            //e impronta, e la scelta va nel meta della lavorazione con l'impronta.
                            result = new ArticoliFoto
                            {
                                NomeReale = nomeDelFile,
                                PathFoto = nomeDelFile,
                                GuidId = guidOlympo,
                                Hash = md5,
                                Tipo = (Byte)_file.tipo,
                                Area = _file.area,
                                Canale = _file.canale,
                                Attiva = false,
                                StatoSelezione = (byte)StatoSelezioneFoto.NonSelezionata,
                                DataInserimento = DateTime.Now,
                                DataModifica = DateTime.Now
                            };
                            if (codice == _file.codice)
                            {
                                fotoPerLaLavorazione = result;
                            }
                        }
                        else if (_file.uploadMethod == FileInddUploadMethod.RelativoAllaLavorazione)
                        {
                            Articoli? articolo = this.ctx.Articolis.Include(f => f.ArticoliFotos).Where(f => f.Codice == codice).FirstOrDefault();

                            ArticoliFoto nuovaFoto = new ArticoliFoto();
                            nuovaFoto.IdArticolo = articolo!.Id;
                            nuovaFoto.Area = _file.area!;
                            nuovaFoto.Canale = _file.canale!;
                            nuovaFoto.NomeReale = _file.nomeFile!;
                            nuovaFoto.PathFoto = _file.nomeFile!;
                            nuovaFoto.StatoSelezione = (byte)StatoSelezioneFoto.Primaria;
                            nuovaFoto.Attiva = true;
                            nuovaFoto.Hash = md5;//resSync["hash"].ToString();
                            nuovaFoto.DataInserimento = DateTime.Now;
                            nuovaFoto.DataModifica = DateTime.Now;
                            nuovaFoto.GuidId = guidOlympo;
                            nuovaFoto.Tipo = (Byte)_file.tipo;

                            //TASK-60aaf10d: la riga si salva, spenta: vedi RegistroFotoArticolo.PerLaSolaLavorazione.
                            result = RegistroFotoArticolo.PerLaSolaLavorazione(articolo.ArticoliFotos!, nuovaFoto);
                            if (codice == _file.codice)
                            {
                                fotoPerLaLavorazione = result;
                            }
                        }
                        else
                        {
                            Articoli? articolo = this.ctx.Articolis.Include(f => f.ArticoliFotos).Where(f => f.Codice == codice).FirstOrDefault();

                            if (articolo == null)
                            {
                                throw new Exception($"Articolo {codice} non trovato nel database");
                            }

                            if (articolo.ArticoliFotos!.Count > 0)
                            {
                                //TASK-c4b9a77a: la stessa ricerca che fotoOmonima fa per la Scheda articolo.
                                var artFoto = FotoOmonimaDaSostituire(articolo.ArticoliFotos!, _file.nomeFile, _file.tracciatoArea, _file.tracciatoCanale);

                                //I20-985: come nasce la foto caricata. Archiviarla e basta vuol
                                //dire anche non spegnere quella in uso: il caricamento disattiva
                                //le altre prima ancora di creare la nuova, e l'articolo
                                //resterebbe senza nessuna foto attiva.
                                var nascita = Utility.Main.selezioneNuovaFoto(_file.archiviaSenzaSelezionare || soloArchivio || nonPrimaria);

                                if (nascita.spegniLeAltre && _file.tracciatoArea != null && _file.tracciatoCanale != null)
                                {
                                    foreach (var item in FotoDaSpegnereAlCaricamento(articolo.ArticoliFotos, _file.tipo, _file.area, _file.canale, _file.tracciatoArea, _file.tracciatoCanale))
                                    {
                                        item.Attiva = false;
                                    }
                                }


                                if (artFoto != null && _file.uploadMethod == FileInddUploadMethod.Sovrascrivi)
                                {
                                    string oldNomeReale = artFoto.NomeReale;
                                    string? oldHash = artFoto.Hash;

                                    var istanzeDaSostituire = TrovaIstanzeStessaImmagine(
                                        articolo,
                                        oldNomeReale,
                                        oldHash
                                    );

                                    foreach (var foto in istanzeDaSostituire)
                                    {
                                        //I20-1307: «Salva in archivio» cambia il file e basta. La data
                                        //decide la foto in uso fra le attive: aggiornarla metterebbe in
                                        //uso una foto che non lo era.
                                        if (!soloArchivio && !nonPrimaria)
                                        {
                                            foto.DataModifica = DateTime.Now;
                                        }
                                        foto.Hash = md5;
                                        foto.GuidId = guidOlympo;
                                        foto.Tipo = (byte)_file.tipo;

                                        // Probabilmente corretto tenerlo uguale, ma lo esplicito.
                                        foto.NomeReale = _file.nomeFile!;
                                        foto.PathFoto = _file.nomeFile!;
                                    }

                                    //I20-1307: con «Salva in archivio» la foto resta in uso, o no, come
                                    //prima, e nel suo ambito. TASK-78558a49: anche con «Non metterla come primaria».
                                    if (!soloArchivio && !nonPrimaria)
                                    {
                                        artFoto.Attiva = true;
                                        artFoto.Area = _file.area!;
                                        artFoto.Canale = _file.canale!;
                                        artFoto.StatoSelezione = (byte)StatoSelezioneFoto.Primaria;

                                        RimuoviDuplicatiRiassorbiti(
                                            articolo,
                                            artFoto,
                                            _file.area,
                                            _file.canale
                                        );
                                    }

                                    TogliCopie(articolo, istanzeDaSostituire.Append(artFoto));

                                    result = artFoto;
                                }
                                else if (_file.uploadMethod == FileInddUploadMethod.Mantieni)
                                {
                                    string nomeFile = _file.nomeFile!;
                                    if (artFoto != null)
                                    {
                                        //Devo alterare il nome perchè esiste già ma l'utente non vuole sovrascriverlo
                                        string ext = Path.GetExtension(_file.nomeFile!);
                                        nomeFile = _file.nomeFile!.Replace(ext, "") + "_";
                                        int prog = 2;
                                        while (true)
                                        {
                                            string tryName = nomeFile + prog.ToString() + ext;
                                            if (articolo.ArticoliFotos.Count(f => f.NomeReale == tryName) <= 0)
                                            {
                                                nomeFile = tryName;
                                                break;
                                            }
                                            prog++;
                                        }
                                    }

                                    ArticoliFoto nuovaFoto = new ArticoliFoto();
                                    nuovaFoto.IdArticolo = articolo.Id;
                                    nuovaFoto.NomeReale = nomeFile;
                                    nuovaFoto.PathFoto = nomeFile;
                                    nuovaFoto.Area = _file.area!;
                                    nuovaFoto.Canale = _file.canale!;
                                    nuovaFoto.StatoSelezione = nascita.statoSelezione;
                                    nuovaFoto.Attiva = nascita.attiva;
                                    nuovaFoto.Hash = md5;//resSync["hash"].ToString();
                                    nuovaFoto.DataInserimento = DateTime.Now;
                                    nuovaFoto.DataModifica = DateTime.Now;
                                    nuovaFoto.Tipo = (Byte)_file.tipo;
                                    nuovaFoto.GuidId = guidOlympo;

                                    result = RegistraFoto(articolo, nuovaFoto);


                                }
                                else
                                {
                                    if (artFoto != null)
                                    {
                                        //Senza nessuna foto attiva il confronto non c'e': prima andava in errore e il caricamento non salvava niente.
                                        if (EFotoInUso(articolo.ArticoliFotos, artFoto))
                                        {
                                            //Il caso è singolare.
                                            //Questo denota un fuori sync tra indesign e Istanta.
                                            //Il plugin infatti non dovrebbe mai inviare un file con la foto attualmente selezionata per la ref.
                                            //Appuriamolo confrontando appunto il file aggiornato lato idd con quello inviato
                                            if (_file.nomeFile != _file.nomeFileOld)
                                            {
                                                //Si i file sono diversi, indd è fuori sync per cui dobbiamo intanto vedere se l'md5 di questo file è identico a quello su istanta
                                                if (md5 == artFoto.Hash)
                                                {
                                                    //Facciamo finta di niente e diciamo a Indesign che è tutto ok e puo cambiare la foto
                                                    result = artFoto;
                                                }
                                                else
                                                {
                                                    //InDesign deve ricevere il warning di fuori sync e deve decidere se sovrascirvere o mantenere
                                                    throw new Exception("fuori_sync");

                                                    //BoolResult bRes = new BoolResult()
                                                    //{
                                                    //    Esito = false,
                                                    //    error = "fuori_sync",
                                                    //};
                                                }
                                            }
                                        }
                                        else
                                        {
                                            string oldNomeReale = artFoto.NomeReale;
                                            string? oldHash = artFoto.Hash;

                                            var istanzeDaSostituire = TrovaIstanzeStessaImmagine(
                                                articolo,
                                                oldNomeReale,
                                                oldHash
                                            );

                                            foreach (var foto in istanzeDaSostituire)
                                            {
                                                foto.DataModifica = DateTime.Now;
                                                foto.Hash = md5;
                                                foto.GuidId = guidOlympo;
                                                foto.Tipo = (byte)_file.tipo;
                                                foto.NomeReale = _file.nomeFile!;
                                                foto.PathFoto = _file.nomeFile!;
                                            }

                                            artFoto.StatoSelezione = (byte)StatoSelezioneFoto.Primaria;
                                            artFoto.Attiva = true;
                                            artFoto.Area = _file.area!;
                                            artFoto.Canale = _file.canale!;

                                            TogliCopie(articolo, istanzeDaSostituire.Append(artFoto));

                                            result = artFoto;

                                            //artFoto.DataModifica = DateTime.Now;
                                            //artFoto.Hash = md5;
                                            //artFoto.GuidId = guidOlympo;
                                            //artFoto.StatoSelezione = (byte)StatoSelezioneFoto.Primaria;
                                            //artFoto.Attiva = true;
                                            //artFoto.Area = _file.area!;
                                            //artFoto.Canale = _file.canale!;



                                            //result = artFoto;
                                        }
                                    }
                                    else
                                    {
                                        ArticoliFoto nuovaFoto = new ArticoliFoto();
                                        nuovaFoto.IdArticolo = articolo.Id;
                                        nuovaFoto.NomeReale = _file.nomeFile!;
                                        nuovaFoto.PathFoto = _file.nomeFile!;
                                        nuovaFoto.Area = _file.area!;
                                        nuovaFoto.Canale = _file.canale!;
                                        //I20-1307: con «Salva in archivio» nasce disattiva e non selezionata.
                                        nuovaFoto.StatoSelezione = Utility.Main.selezioneNuovaFoto(soloArchivio).statoSelezione;
                                        nuovaFoto.Attiva = Utility.Main.selezioneNuovaFoto(soloArchivio).attiva;
                                        nuovaFoto.Hash = md5;//resSync["hash"].ToString();
                                        nuovaFoto.DataInserimento = DateTime.Now;
                                        nuovaFoto.DataModifica = DateTime.Now;
                                        nuovaFoto.Tipo = (Byte)_file.tipo;
                                        nuovaFoto.GuidId = guidOlympo;

                                        result = nonPrimaria ? RegistraFotoNonPrimaria(articolo, nuovaFoto) : RegistraFoto(articolo, nuovaFoto);
                                    }

                                }
                            }
                            else
                            {
                                ArticoliFoto nuovaFoto = new ArticoliFoto();
                                nuovaFoto.IdArticolo = articolo.Id;
                                nuovaFoto.NomeReale = _file.nomeFile!;
                                nuovaFoto.PathFoto = _file.nomeFile!;
                                nuovaFoto.Area = _file.area!;
                                nuovaFoto.Canale = _file.canale!;
                                //I20-1307: con «Salva in archivio» nasce disattiva e non selezionata.
                                nuovaFoto.StatoSelezione = Utility.Main.selezioneNuovaFoto(soloArchivio).statoSelezione;
                                nuovaFoto.Attiva = Utility.Main.selezioneNuovaFoto(soloArchivio).attiva;
                                nuovaFoto.Hash = md5;//resSync["hash"].ToString();
                                nuovaFoto.DataInserimento = DateTime.Now;
                                nuovaFoto.DataModifica = DateTime.Now;
                                nuovaFoto.GuidId = guidOlympo;
                                nuovaFoto.Tipo = (Byte)_file.tipo;

                                result = nonPrimaria ? RegistraFotoNonPrimaria(articolo, nuovaFoto) : RegistraFoto(articolo, nuovaFoto);
                            }

                            //await this.RimuoviFotoDaMeta(_file, id_operazione);
                            //I20-1307: con «Salva in archivio» la scelta della lavorazione la fa poi il
                            //Plugin; se non arriva, la lavorazione resta com'era.
                            if (!soloArchivio)
                            {
                                await this.RimuoviFotoDaMeta(_file.codice, _file.tipo, _file.idLavorazione, _file.idRec, id_operazione);
                            }

                        }

                    }
                    
                    this.ctx.SaveChanges();
                    InvalidaKitDeiCodici(codiciList);

                    Console.WriteLine($"5. updateFotoFromIndd {stopwatch.ElapsedMilliseconds}");

                    //TASK-60aaf10d: il meta punta alla riga davvero registrata (puo' essere quella che
                    //l'articolo aveva gia') e ricorda quale foto indicava la lista.
                    registraAttivitaDiSyncFoto(id_operazione, _file.codice, "updateFotoFromIndd", tipoOperazione.updateFoto, new RevisioneFotoFromIndd() { codRef = _file.codice, nomeFoto = fotoPerLaLavorazione?.NomeReale ?? _file.nomeFile, tipo = _file.tipo, guidId = fotoPerLaLavorazione?.GuidId ?? guidOlympo, nomeFotoTracciato = _file.nomeFotoTracciato, hash = fotoSoloDelMeta ? md5 : null }, (_file.uploadMethod == FileInddUploadMethod.RelativoAllaLavorazione ? idLavorazioneRec : 0));

                    stopwatch.Stop();
                    Console.WriteLine($"6. updateFotoFromIndd FINE OPERAZIONE {stopwatch.ElapsedMilliseconds}");
                }
                else
                {
                    throw new Exception("Errore nel caricamento della foto su Olympus");
                }
            }
            catch (Exception ex)
            {
                BoolResult bRes = new BoolResult();
                bRes.Esito = false;
                bRes.error = ex.Message;
                return Ok(bRes);
            }


            return Ok(result);
        }

        /// Le foto da spegnere quando se ne carica una per tutte le lavorazioni: le foto del prodotto
        /// attive piu' specifiche, per l'area e il canale della lavorazione, di quella caricata. Solo
        /// se si carica una foto del prodotto: una foto extra non compete con nessuna, e spegnere in
        /// base a lei toglieva all'articolo le foto del prodotto regionali o di canale.
        public static List<ArticoliFoto> FotoDaSpegnereAlCaricamento(IEnumerable<ArticoliFoto> foto, TipoFoto tipoCaricato, string? area, string? canale, string tracciatoArea, string tracciatoCanale)
        {
            if (tipoCaricato != TipoFoto.Foto)
            {
                return new List<ArticoliFoto>();
            }

            var targetRank = GetSpecificity(area!, canale!);
            return foto
                .Where(f => !f.Tipo.HasValue || f.Tipo == (Byte)TipoFoto.Foto)
                .Where(f => f.Attiva == true)
                .Where(f => IsCompatibleWithCurrentBranch(f, tracciatoArea, tracciatoCanale))
                .Where(f => GetSpecificity(f.Area, f.Canale) > targetRank)
                .ToList();
        }

        static int GetSpecificity(string area, string canale)
        {
            bool hasArea = !string.IsNullOrWhiteSpace(area);
            bool hasCanale = !string.IsNullOrWhiteSpace(canale);

            if (hasArea && hasCanale) return 3;
            if (hasArea) return 2;
            if (hasCanale) return 1;
            return 0;
        }

        /// TASK-c4b9a77a: la foto dell'archivio che un caricamento con quel nome sostituirebbe: stesso nome
        /// (maiuscole a parte), in un ambito compatibile con quello del tracciato, la piu' specifica e poi la
        /// piu' recente. null se non c'e'. La usano updateFotoFromIndd e fotoOmonima, cosi' la Scheda
        /// articolo chiede di sostituire esattamente quando il caricamento sostituirebbe.
        public static ArticoliFoto? FotoOmonimaDaSostituire(IEnumerable<ArticoliFoto> foto, string? nomeFile, string? tracciatoArea, string? tracciatoCanale)
        {
            return (foto ?? Enumerable.Empty<ArticoliFoto>())
                .Where(f => string.Equals(f.NomeReale, nomeFile, StringComparison.OrdinalIgnoreCase))
                .Where(f => IsCompatibleWithCurrentBranch(f, tracciatoArea!, tracciatoCanale!))
                .OrderByDescending(f => GetSpecificity(f.Area, f.Canale))
                .ThenByDescending(f => f.DataModifica)
                .FirstOrDefault();
        }

        /// TASK-c4b9a77a: la foto in uso dell'articolo e' la piu' recente fra le attive.
        public static bool EFotoInUso(IEnumerable<ArticoliFoto> foto, ArticoliFoto? artFoto)
        {
            //Senza nessuna foto attiva il confronto non c'e' (FirstOrDefault()?.Id), e non va in errore.
            return artFoto != null && (foto ?? Enumerable.Empty<ArticoliFoto>())
                .Where(f => f.Attiva == true).OrderByDescending(ord => ord.DataModifica).FirstOrDefault()?.Id == artFoto.Id;
        }

        /// TASK-c4b9a77a: prima di caricare una foto dalla Scheda articolo, se l'archivio di uno dei codici
        /// (una referenza o un codice gruppo) ha gia' una foto con quel nome che il caricamento
        /// sostituirebbe. La pagina allora chiede se sostituirla e carica con Sovrascrivi.
        [HttpGet]
        [Route("SyncFoto/fotoOmonima")]
        public IActionResult fotoOmonima([FromQuery] string? codice, [FromQuery] string? nomeFile)
        {
            var esito = new FotoOmonimaResult();
            try
            {
                if (string.IsNullOrWhiteSpace(codice) || string.IsNullOrWhiteSpace(nomeFile))
                {
                    throw new Exception("Codice o nome del file mancante");
                }
                foreach (var cod in codice.Split(",").Select(c => c.Trim()).Where(c => c != ""))
                {
                    var articolo = this.ctx.Articolis.Include(a => a.ArticoliFotos).Where(a => a.Codice == cod).FirstOrDefault();
                    var omonima = articolo == null ? null : FotoOmonimaDaSostituire(articolo.ArticoliFotos!, nomeFile, null, null);
                    if (omonima != null)
                    {
                        esito.omonima = true;
                        esito.nome = omonima.NomeReale;
                        esito.inUso = esito.inUso || EFotoInUso(articolo!.ArticoliFotos!, omonima);
                    }
                }
                esito.Esito = true;
            }
            catch (Exception ex)
            {
                esito.Esito = false;
                esito.error = ex.Message;
            }
            return Ok(esito);
        }

        public class FotoOmonimaResult : BoolResult
        {
            public bool omonima { get; set; }
            public bool inUso { get; set; }
            public string? nome { get; set; }
        }

        static bool IsCompatibleWithCurrentBranch(ArticoliFoto f, string tracciatoArea, string tracciatoCanale)
        {
            bool sameArea = string.IsNullOrWhiteSpace(f.Area) || f.Area == tracciatoArea;
            bool sameCanale = string.IsNullOrWhiteSpace(f.Canale) || f.Canale == tracciatoCanale;

            return sameArea && sameCanale;
        }

        [Route("SyncFoto/updateImmagineEsistente/{id_operazione}")]
        public async Task<IActionResult> updateImmagineEsistente([FromForm] UpdateImmagineEsistenteModel data, int id_operazione = 0)
        {
            fotoResult result = new fotoResult();
            try
            {
                data.Normalize();
                //TASK-22d7fad2: da un derivato la foto si cambia solo per questa lavorazione.
                RecordDellaLavorazione.RifiutaSulDerivatoFuoriDaiMeta(data.idLavRec, data.validaSoloPerLavorazione, "Il cambio della foto per le altre lavorazioni");
                long idLavorazioneRec = 0;

                if (data.idLavorazione != 0)
                {
                    //I20-1088: la riga dell'impaginazione del box, non la prima che contiene il codice.
                    PromoLavorazioniRecord? plrItem = RecordDellaLavorazione.Trova(this.ctx2, this.ctx2.PromoLavorazioniRecords.Include(i1 => i1.IdPromoTracciatiRecordNavigation).Where(plr => plr.IdLavorazione == data.idLavorazione && plr.CodiceGruppo!.Contains(data.Codice)), data.idRec, data.Codice, data.idLavorazione, data.idLavRec);

                    if (plrItem == null)
                        throw new Exception($"Nessun elemento trovato con Codice {data.Codice}");
                    idLavorazioneRec = plrItem.Id;
                }
                Articoli? articolo = this.ctx.Articolis.Include(f => f.ArticoliFotos).Where(f => f.Codice == data.Codice).FirstOrDefault();

                if (articolo == null)
                {
                    throw new Exception($"Articolo {data.Codice} non trovato nel database");
                }

                if (articolo.ArticoliFotos!.Count > 0)
                {

                    var fotoCercata = articolo.ArticoliFotos.Where(f => f.Id == data.id).FirstOrDefault();


                    if (fotoCercata == null)
                    {
                        throw new Exception("Foto non trovata sul database");
                    }

                    ArticoliFoto fotoTarget = null;

                    if (data.validaSoloPerLavorazione)
                    {

                    }
                    else
                    {

                        if (data.tracciatoArea != null && data.tracciatoCanale != null)
                        {
                            var targetRank = GetSpecificity(data.scopeArea, data.scopeCanale);

                            var artFotoSDaDisattivare = articolo.ArticoliFotos
                                .Where(f => f.Attiva == true)
                                .Where(f => IsCompatibleWithCurrentBranch(f, data.tracciatoArea, data.tracciatoCanale))
                                .Where(f => GetSpecificity(f.Area, f.Canale) > targetRank)
                                .ToList();

                            foreach (var item in artFotoSDaDisattivare)
                            {
                                item.Attiva = false;
                            }
                        }


                        if (data.propaga)
                        {
                            ArticoliFoto nuovaFoto = new ArticoliFoto();
                            nuovaFoto.IdArticolo = articolo.Id;
                            nuovaFoto.NomeReale = fotoCercata.NomeReale;
                            nuovaFoto.PathFoto = fotoCercata.NomeReale;
                            nuovaFoto.Area = data.scopeArea;
                            nuovaFoto.Canale = data.scopeCanale;
                            nuovaFoto.StatoSelezione = (byte)StatoSelezioneFoto.Primaria;
                            nuovaFoto.Attiva = true;
                            nuovaFoto.Hash = fotoCercata.Hash;//resSync["hash"].ToString();
                            nuovaFoto.DataInserimento = DateTime.Now;
                            nuovaFoto.DataModifica = DateTime.Now;
                            nuovaFoto.Tipo = fotoCercata.Tipo;
                            nuovaFoto.GuidId = fotoCercata.GuidId;

                            //Se l'ambito ha gia' questa foto si riattiva quella, non se ne crea un'altra.
                            fotoTarget = RegistraFoto(articolo, nuovaFoto);
                        }
                        else
                        {
                            //Spostare la foto in un ambito che ha gia' lo stesso guid creerebbe una copia:
                            //in quel caso si riattiva la foto che l'ambito ha gia' e questa resta dov'e'.
                            var giaNellAmbito = RegistroFotoArticolo.GiaRegistrata(articolo.ArticoliFotos, fotoCercata.GuidId, data.scopeArea, data.scopeCanale, fotoCercata);
                            fotoTarget = giaNellAmbito ?? fotoCercata;

                            fotoTarget.Attiva = true;
                            fotoTarget.DataModifica = DateTime.Now;
                            fotoTarget.Area = data.scopeArea;
                            fotoTarget.Canale = data.scopeCanale;
                            fotoTarget.StatoSelezione = (byte)StatoSelezioneFoto.Primaria;
                        }

                        RimuoviDuplicatiRiassorbiti(
                            articolo,
                            fotoTarget,
                            data.scopeArea,
                            data.scopeCanale
                        );

                        if (data.idLavorazione != 0)
                        {
                            //rimuovo il meta solo se arrivo da una lavorazione
                            var _file = new FileIndd();
                            _file.canale = data.scopeCanale;
                            _file.area = data.scopeArea;
                            _file.tracciatoCanale = data.tracciatoCanale;
                            _file.tracciatoArea = data.tracciatoArea;
                            _file.codice = data.Codice;
                            _file.idLavorazione = data.idLavorazione;
                            _file.idRec = 0; //non ci interessa
                            _file.tipo = TipoFoto.Foto;

                            await this.RimuoviFotoDaMeta(_file.codice, _file.tipo, _file.idLavorazione, _file.idRec, id_operazione);
                        }
                    }

                    result.nomeReale = fotoTarget != null ? fotoTarget.NomeReale : fotoCercata.NomeReale;
                    result.tipo = fotoTarget != null ? (TipoFoto)fotoTarget.Tipo : (TipoFoto)fotoCercata.Tipo;
                    result.guidId = fotoTarget != null ? fotoTarget.GuidId : fotoCercata.GuidId;
                    result.Id = fotoTarget != null ? fotoTarget.Id : fotoCercata.Id;
                    result.hash = fotoTarget != null ? fotoTarget.Hash : fotoCercata.Hash;

                    this.ctx.SaveChanges();
                    registraAttivitaDiSyncFoto(id_operazione, data.Codice, "updateImmagineEsistente", tipoOperazione.updateFoto, new RevisioneFotoFromIndd() { codRef = data.Codice, nomeFoto = fotoCercata.NomeReale, tipo = (TipoFoto)fotoCercata.Tipo, guidId = fotoCercata.GuidId, nomeFotoTracciato = data.nomeFotoTracciato }, (data.validaSoloPerLavorazione ? idLavorazioneRec : 0));
                    result.esito = true;
                }
            }
            catch (Exception ex)
            {
                fotoResult bRes = new fotoResult();
                bRes.esito = false;
                bRes.error = ex.Message;
                result.nomeReale = "";
                result.tipo = (TipoFoto)1;
                result.guidId = "";
                result.Id = 0;
                return Ok(bRes);
            }


            return Ok(result);
        }

        // TASK-56428659: la foto si registra sull'articolo solo se non c'e' gia' lo stesso guid nello
        // stesso ambito; altrimenti si aggiorna la riga che c'e'. Vedi RegistroFotoArticolo.
        /// Le liste del kit in cache dei tracciati che contengono queste referenze non valgono piu': una
        /// foto extra cambiata cambia le foto extra del gruppo e del box. Chi riscarica la lista la vede
        /// subito. Un errore qui non deve far fallire l'operazione, che e' gia' salvata.
        void InvalidaKitDeiCodici(IEnumerable<string> codici)
        {
            try
            {
                //IST-578: la stessa invalidazione serve al caricamento dalla pagina Archivio.
                GenerazioniCacheKit.InvalidaDeiCodici(this.ctx2.PromoTracciatiRecords, codici);
            }
            catch (Exception ex)
            {
                Console.WriteLine("Cache della lista del kit non invalidata per " + string.Join(",", codici) + ": " + ex.Message);
            }
        }

        /// "Aggiungi solo per questa lavorazione" dal Plugin: il file va su Olimpo, cosi' la sync loghi
        /// della lavorazione lo porta anche agli altri operatori, e nell'archivio dell'articolo non si
        /// scrive niente. Risponde con il GUID, che il Plugin mette nella decisione della lavorazione.
        [HttpPost]
        [Route("SyncFoto/CaricaExtraSoloLavorazione")]
        public async Task<IActionResult> CaricaExtraSoloLavorazione([FromForm] IFormFile? file, [FromForm] string? nomeFile)
        {
            var result = new EsitoCaricaExtraSoloLavorazione();
            try
            {
                if (file == null || file.Length == 0 || string.IsNullOrWhiteSpace(nomeFile))
                {
                    result.error = "file o nome del file mancante";
                    return Ok(result);
                }

                byte[] arrBytes = new byte[file.Length];
                file.OpenReadStream().ReadExactly(arrBytes, 0, (int)file.Length);
                string md5 = Crypto.GetMD5HashFromFile(arrBytes);

                using var form = new MultipartFormDataContent();
                var fileContent = new ByteArrayContent(arrBytes);
                fileContent.Headers.ContentType = MediaTypeHeaderValue.Parse("multipart/form-data");
                form.Add(fileContent, "file", nomeFile);
                var olympoJson = new FileOlympoSync { Id = "0", FileHash = md5, FileName = nomeFile, IdRef = "0", Size = 0 };
                form.Add(new StringContent(JsonConvert.SerializeObject(olympoJson), Encoding.UTF8, "application/json"), "json_meta_foto");

                var response = await httpClient.PostAsync(olympusServerUrl + "/foto/uploadFoto", form);
                if (!response.IsSuccessStatusCode)
                {
                    result.error = "Olimpo ha risposto " + (int)response.StatusCode;
                    return Ok(result);
                }

                var dataOlympo = JsonConvert.DeserializeObject<FileOlympoOperazioneSingola>(await response.Content.ReadAsStringAsync());
                result.guidId = dataOlympo?.record?.Id ?? "";
                result.nomeFile = nomeFile;
                result.Esito = result.guidId != "";
                if (!result.Esito)
                {
                    result.error = "Olimpo non ha restituito il GUID del file";
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine("Errore in CaricaExtraSoloLavorazione (" + nomeFile + "): " + ex);
                result.Esito = false;
                result.error = DescrizioneErrori.Breve("CaricaExtraSoloLavorazione", ex);
            }
            return Ok(result);
        }

        /// Estendi: una foto extra presente solo su alcune referenze di un gruppo si copia, con lo stesso
        /// GUID, su quelle a cui manca. La riga copiata e' quella di una referenza che la ha: file proprio o
        /// collegamento all'archivio Loghi/Bolli, attiva com'e'. Le referenze che la hanno gia' restano come
        /// sono. Risponde con i codici a cui e' stata aggiunta.
        [HttpPut]
        [Route("SyncFoto/EstendiFotoExtra/{id_operazione}")]
        public async Task<IActionResult> EstendiFotoExtra([FromForm] string guidId, [FromForm] string codice, int id_operazione = 0, [FromForm] long idLavRec = 0)
        {
            EsitoEstendiFotoExtra result = new EsitoEstendiFotoExtra();
            try
            {
                //TASK-22d7fad2: estendere cambia le referenze dell'articolo.
                RecordDellaLavorazione.RifiutaSulDerivato(idLavRec, "Estendere una foto extra alle altre referenze");
                var codici = FotoExtraDiPiuArticoli.Codici(codice);
                var articoli = this.ctx.Articolis.Include(a => a.ArticoliFotos).Where(a => codici.Contains(a.Codice!)).ToList();
                var sorgente = FotoExtraDiPiuArticoli.RigaDaEstendere(articoli.SelectMany(a => a.ArticoliFotos!), guidId);
                if (sorgente == null)
                {
                    throw new Exception("Foto extra " + guidId + " non trovata sulle referenze " + codice);
                }

                foreach (var articolo in articoli)
                {
                    if (RegistroFotoArticolo.GiaRegistrata(articolo.ArticoliFotos!, guidId, sorgente.Area, sorgente.Canale) != null)
                        continue;
                    RegistraFoto(articolo, FotoExtraDiPiuArticoli.CopiaPerEstendere(sorgente, articolo.Id, DateTime.Now));
                    result.estese.Add(articolo.Codice!);
                }

                this.ctx.SaveChanges();
                InvalidaKitDeiCodici(codici);

                if (result.estese.Count > 0)
                {
                    registraAttivitaDiSyncFoto(id_operazione, string.Join(",", result.estese), "EstendiFotoExtra", tipoOperazione.updateFoto,
                        new RevisioneFotoFromIndd() { codRef = string.Join(",", result.estese), nomeFoto = sorgente.NomeReale, guidId = guidId, tipo = (TipoFoto)(sorgente.Tipo ?? 0) });
                }

                result.Esito = true;
            }
            catch (Exception ex)
            {
                result.Esito = false;
                result.error = ex.Message;
            }

            return Ok(result);
        }

        ArticoliFoto RegistraFoto(Articoli articolo, ArticoliFoto nuova)
        {
            var esistente = RegistroFotoArticolo.GiaRegistrata(articolo.ArticoliFotos!, nuova.GuidId, nuova.Area, nuova.Canale);
            if (esistente != null)
            {
                return RegistroFotoArticolo.Riusa(esistente, nuova);
            }

            articolo.ArticoliFotos!.Add(nuova);
            return nuova;
        }

        /// TASK-78558a49: registra una foto del prodotto caricata con «Non metterla come primaria»: attiva,
        /// con la data di modifica di RegistroFotoArticolo.DataModificaNonPrimaria. Se l'articolo aveva gia'
        /// la riga (stesso GUID e ambito) ed era la foto in uso, resta in uso con la sua data.
        ArticoliFoto RegistraFotoNonPrimaria(Articoli articolo, ArticoliFoto nuova)
        {
            var riusata = RegistroFotoArticolo.GiaRegistrata(articolo.ArticoliFotos!, nuova.GuidId, nuova.Area, nuova.Canale);
            DateTime? dataDaTenere = riusata != null && ReferenceEquals(RegistroFotoArticolo.FotoInUso(articolo.ArticoliFotos), riusata)
                ? riusata.DataModifica
                : null;

            var registrata = RegistraFoto(articolo, nuova);
            registrata.DataModifica = RegistroFotoArticolo.DataModificaNonPrimaria(articolo.ArticoliFotos, registrata, dataDaTenere, DateTime.Now);
            return registrata;
        }

        // Dopo aver cambiato guid o ambito a una riga, le altre dell'articolo con lo stesso guid nello
        // stesso ambito sono copie: si tengono le righe toccate e si tolgono le altre.
        void TogliCopie(Articoli articolo, IEnumerable<ArticoliFoto> tenute)
        {
            var daTenere = tenute.ToList();
            var copie = daTenere
                .SelectMany(t => RegistroFotoArticolo.CopieDi(articolo.ArticoliFotos!, t))
                .Where(c => !daTenere.Contains(c))
                .Distinct()
                .ToList();

            foreach (var copia in copie)
            {
                articolo.ArticoliFotos!.Remove(copia);
                ctx.ArticoliFotos.Remove(copia);
            }
        }

        bool SameImage(ArticoliFoto a, ArticoliFoto b)
        {
            return string.Equals(a.NomeReale, b.NomeReale, StringComparison.OrdinalIgnoreCase)
                && string.Equals(a.Hash, b.Hash, StringComparison.OrdinalIgnoreCase);
        }

        bool IsAbsorbedByScope(ArticoliFoto candidate, string? targetArea, string? targetCanale)
        {
            bool targetHasArea = !string.IsNullOrWhiteSpace(targetArea);
            bool targetHasCanale = !string.IsNullOrWhiteSpace(targetCanale);

            bool areaCovered =
                !targetHasArea ||
                string.Equals(candidate.Area, targetArea, StringComparison.OrdinalIgnoreCase);

            bool canaleCovered =
                !targetHasCanale ||
                string.Equals(candidate.Canale, targetCanale, StringComparison.OrdinalIgnoreCase);

            return areaCovered && canaleCovered;
        }

        void RimuoviDuplicatiRiassorbiti(
            Articoli articolo,
            ArticoliFoto fotoTarget,
            string? targetArea,
            string? targetCanale)
        {
            int targetRank = GetSpecificity(targetArea, targetCanale);

            var duplicatiDaRimuovere = articolo.ArticoliFotos!
                .Where(f => !ReferenceEquals(f, fotoTarget))
                .Where(f => fotoTarget.Id == 0 || f.Id != fotoTarget.Id)
                .Where(f => SameImage(f, fotoTarget))
                .Where(f => GetSpecificity(f.Area, f.Canale) > targetRank)
                .Where(f => IsAbsorbedByScope(f, targetArea, targetCanale))
                .ToList();

            foreach (var dup in duplicatiDaRimuovere)
            {
                articolo.ArticoliFotos.Remove(dup);
                ctx.ArticoliFotos.Remove(dup);
            }
        }

        [HttpPut]
        [Route("SyncFoto/linkLogoBollo")]
        public async Task<IActionResult> linkLogoBollo(string guidId, string nomeReale, string fileHash, string codiceReferenza, TipoFoto tipo, int id_operazione = 0, long idLavRec = 0)
        {
            ArticoliFoto result = new ArticoliFoto();
            try
            {
                //TASK-22d7fad2: il collegamento vale per l'articolo: da un derivato si aggiunge solo per la lavorazione.
                RecordDellaLavorazione.RifiutaSulDerivato(idLavRec, "Collegare un logo o un bollo all'articolo");

                var logoBolloResult = getLogoBolloByGuidId(guidId);

                if (logoBolloResult == null || !logoBolloResult.esito)
                {
                    throw new Exception("Errore nel tentativo di effettuare il link al guidId: " + guidId + ". " + logoBolloResult.error);
                }

                //Un codice gruppo ("123,456") collega l'immagine su tutte le referenze del gruppo, come
                //fanno gia' caricamento ed eliminazione; una referenza che l'ha gia' resta com'e'.
                var codici = FotoExtraDiPiuArticoli.Codici(codiceReferenza);
                var articoli = this.ctx.Articolis.Include(f => f.ArticoliFotos).Where(f => codici.Contains(f.Codice!)).ToList();

                if (articoli.Count == 0)
                {
                    throw new Exception("Articolo " + codiceReferenza + " non trovato in archivio");
                }

                ArticoliFoto? primaCollegata = null;
                foreach (var articolo in articoli)
                {
                    // Il collegamento non ha area ne' canale: e' nell'ambito generale dell'articolo.
                    var logoGiaAssociato = RegistroFotoArticolo.GiaRegistrata(articolo!.ArticoliFotos!, guidId, null, null);

                    if(logoGiaAssociato != null)
                    {
                        continue;
                    }

                    ArticoliFoto nuovaFoto = new ArticoliFoto();
                    nuovaFoto.IdArticolo = articolo.Id;
                    nuovaFoto.NomeReale = nomeReale;
                    nuovaFoto.PathFoto = logoBolloResult.item.sigla;
                    nuovaFoto.StatoSelezione = (byte)StatoSelezioneFoto.Primaria;
                    nuovaFoto.Attiva = true;
                    nuovaFoto.Hash = fileHash;
                    nuovaFoto.DataInserimento = DateTime.Now;
                    nuovaFoto.DataModifica = DateTime.Now;
                    nuovaFoto.GuidId = guidId;
                    nuovaFoto.Tipo = (Byte)logoBolloResult.item.tipo;
                    nuovaFoto.Puntatore = true;

                    articolo.ArticoliFotos.Add(nuovaFoto);
                    primaCollegata ??= nuovaFoto;
                }

                if (primaCollegata == null)
                {
                    throw new Exception("Immagine già associata al prodotto");
                }

                this.ctx.SaveChanges();
                InvalidaKitDeiCodici(codici);
                result = primaCollegata;
            }
            catch (Exception ex)
            {
                BoolResult bRes = new BoolResult();
                bRes.Esito = false;
                bRes.error = ex.Message;
                return Ok(bRes);
            }


            return Ok(result);
        }


        [HttpGet]
        [Route("SyncFoto/RimuoviFotoDaMeta/{codice}/{tipo}/{idLavorazione}/{idRec}/{id_operazione}")]
        public async Task<IActionResult> RimuoviFotoDaMeta(string codice, TipoFoto tipo, Int32 idLavorazione, Int64 idRec, int id_operazione = 0, long idLavRec = 0)
        {
            fotoResult result = new fotoResult();
            try
            {
                long idLavorazioneRec = 0;

                if (idLavorazione != 0)
                {
                    //I20-1088: la riga dell'impaginazione del box, non la prima che contiene il codice.
                    PromoLavorazioniRecord? plrItem = RecordDellaLavorazione.Trova(this.ctx2, this.ctx2.PromoLavorazioniRecords.Include(i1 => i1.IdPromoTracciatiRecordNavigation).Where(plr => plr.IdLavorazione == idLavorazione && plr.CodiceGruppo!.Contains(codice)), idRec, codice, idLavorazione, idLavRec);

                    if (plrItem == null)
                        throw new Exception($"Nessun elemento trovato con ID Record Tracciato {idRec} trovato, Codice {codice} non disponibile");
                    idLavorazioneRec = plrItem.Id;

                    Articoli _art = this.ctx.Articolis.First(f => f.Codice == codice);

                    if (_art != null)
                    {
                        var foto = this.ctx.ArticoliFotos.Where(d => d.IdArticolo == _art.Id && d.Tipo == (Byte)TipoFoto.Foto)/* NULL-ORDER 7/9/2026: su PostgreSQL i NULL vengono PRIMA in ORDER BY DESC, su SQL Server dopo. Senza HasValue una foto con data_modifica vuota risulterebbe "la piu recente" e finirebbe nel volantino al posto di quella giusta. Vedi migrazione-mssql-postgres.md §12. */ .OrderByDescending(o => o.DataModifica.HasValue).ThenByDescending(o => o.DataModifica).FirstOrDefault();
                        if(foto != null)
                        {
                            result.nomeReale = foto!.NomeReale;
                            result.tipo = TipoFoto.Foto;
                            result.guidId = foto.GuidId;
                            result.Id = foto.Id;
                            result.hash = foto.Hash;
                        }

                    }
                    else
                    {
                        throw new Exception("Articolo non trovato");
                    }
                }

                if (idLavorazione == 0)
                {
                    throw new Exception($"Non è possibile eliminare il Meta di una foto senza la sua lavorazione");
                }



                //CHE SENSO HA QUESTA AZIONE??? Dici RIMUOVI MA POI NON FAI NIENTE!
                //Di sicuro questa è un funzione di recupero dati che POI (forse) PERMETTE DI FARE QUALCOSA A QUALCUNO ma QUESTO non PUO essere un RIMUOVI
                registraAttivitaDiRimozioneMeta(id_operazione, codice, "RimuoviFotoDaMeta", new RevisioneFotoFromIndd() { codRef = codice, tipo = tipo}, idLavorazioneRec);

                result.esito = true;

            }
            catch (Exception ex)
            {
                result.error = ex.ToString();
                result.esito = false;
                return Ok(result);
            }


            return Ok(result);
        }

        [HttpPut]
        [Route("SyncFoto/RimuoviFoto/{id_operazione}")]
        public async Task<IActionResult> RimuoviFoto([FromForm] FileIndd dato, int id_operazione)
        {
            BoolResult result = new BoolResult();
            List<int> idFotosInt = new List<int>();
            try
            {
                //TASK-22d7fad2: eliminare una foto la toglie all'articolo.
                RecordDellaLavorazione.RifiutaSulDerivato(dato.idLavRec, "Eliminare una foto dell'articolo");

                string[] cods =  dato.codice!.Split(',');

                foreach (string cod in cods)
                {
                    var foto = this.ctx.ArticoliFotos.Include(f => f.IdArticoloNavigation).Where(f => f.GuidId == dato.guidId && f.IdArticoloNavigation.Codice==cod).FirstOrDefault();
                    if (foto != null)
                    {
                        this.ctx.ArticoliFotos.Remove(foto);
                        result.Esito = true;
                        result.error += "";
                    }
                    else
                    {
                        result.Esito = true;
                        result.error += "Foto " + dato.guidId + " non presente sul database, ";
                    }
                }

                long promoLavorazioneRecId = 0;

                if(dato.tipo == TipoFoto.Foto)
                {
                    //I20-1088: la riga dell'impaginazione del box, non la prima del codice gruppo.
                    PromoLavorazioniRecord? plrItem = RecordDellaLavorazione.Trova(this.ctx2, this.ctx2.PromoLavorazioniRecords.Include(i1 => i1.IdPromoTracciatiRecordNavigation).Where(plr => plr.IdLavorazione == dato.idLavorazione && plr.CodiceGruppo == dato.codice), dato.idRec, dato.codice, dato.idLavorazione, dato.idLavRec);

                    if (plrItem == null)
                        throw new Exception($"Nessun elemento trovato, Codice {dato.codice} non disponibile");
                    else
                        promoLavorazioneRecId = plrItem.Id;
                }


                this.ctx.SaveChanges();
                InvalidaKitDeiCodici(cods);

                registraAttivitaDiSyncFoto(id_operazione, dato.codice /*foto.IdArticoloNavigation.Codice*/ , "RimuoviFoto", tipoOperazione.eliminaFotoExtra, new RevisioneFotoFromIndd() { codRef = dato.codice/* foto.IdArticoloNavigation.Codice*/, nomeFoto = dato.nomeFile/* foto.NomeReale*/, guidId= dato.guidId!/*foto.GuidId*/, tipo = (TipoFoto)dato.tipo/* foto.Tipo*/ }, promoLavorazioneRecId);

                return Ok(result);
            }
            catch (Exception ex)
            {
                result.Esito = false;
                result.error = ex.ToString();
                return Ok(result);
            }
        }

        [HttpPut]
        [Route("SyncFoto/escludiIncludiFotoExtraAuto/{escludi}")]
        public async Task<IActionResult> escludiIncludiFotoExtraAuto(string codiceGruppo, string nomeFoto, bool escludi, long idLavRec = 0)
        {
            BoolResult result = new BoolResult();
            //TASK-22d7fad2: escludere o includere un'extra automatica vale per l'articolo.
            try
            {
                RecordDellaLavorazione.RifiutaSulDerivato(idLavRec, "Escludere o includere una foto extra automatica per l'articolo");
            }
            catch (ErroreIstanta ex)
            {
                result.Esito = false;
                result.error = DescrizioneErrori.Breve("escludiIncludiFotoExtraAuto", ex);
                return Ok(result);
            }
            var codici = codiceGruppo.Split(",");
            //Una referenza del gruppo che non e' in archivio si salta: prima mandava in errore tutto il
            //gruppo e la scelta non si salvava su nessuna.
            var saltate = new List<string>();
            if (escludi)
            {
                try
                {
                    foreach (var codice in codici)
                    {
                        var articolo = this.ctx.Articolis.Include(f => f.FotoEscluses).Where(f => f.Codice == codice).FirstOrDefault();
                        if (articolo == null)
                        {
                            saltate.Add(codice);
                            continue;
                        }
                        if (articolo.FotoEscluses != null)
                        {
                            var fotoEsclusa = articolo.FotoEscluses.Where(f => f.NomeReale == nomeFoto).FirstOrDefault();
                            if (fotoEsclusa == null)
                            {
                                FotoEscluse nuovaFotoEsclusa = new FotoEscluse();
                                nuovaFotoEsclusa.IdArticolo = articolo.Id;
                                nuovaFotoEsclusa.DataInserimento = DateTime.Now;
                                nuovaFotoEsclusa.NomeReale = nomeFoto;
                                articolo.FotoEscluses.Add(nuovaFotoEsclusa);
                            }
                        }
                    }
                    this.ctx.SaveChanges();
                    InvalidaKitDeiCodici(FotoExtraDiPiuArticoli.Codici(codiceGruppo));
                }
                catch(Exception ex)
                {
                    result.Esito = false;
                    result.error = ex.ToString();
                    return Ok(result);
                }
            }
            else
            {
                try
                {
                    foreach (var codice in codici)
                    {
                        var articolo = this.ctx.Articolis.Include(f => f.FotoEscluses).Where(f => f.Codice == codice).FirstOrDefault();
                        if (articolo == null)
                        {
                            saltate.Add(codice);
                            continue;
                        }
                        if (articolo.FotoEscluses != null)
                        {
                            var fotoEsclusa = articolo.FotoEscluses.Where(f => f.NomeReale == nomeFoto).FirstOrDefault();
                            if (fotoEsclusa != null)
                            {
                                articolo.FotoEscluses.Remove(fotoEsclusa);
                                this.ctx.FotoEscluses.Remove(fotoEsclusa);
                            }
                        }
                    }
                    this.ctx.SaveChanges();
                    InvalidaKitDeiCodici(FotoExtraDiPiuArticoli.Codici(codiceGruppo));
                }
                catch (Exception ex)
                {
                    result.Esito = false;
                    result.error = ex.ToString();
                    return Ok(result);
                }
            }
            result.Esito = true;
            result.error = ReferenzeSaltate(saltate);
            return Ok(result);
        }

        /// Cosa dire al Plugin delle referenze saltate perche' non in archivio: niente se non ce ne sono.
        public static string? ReferenzeSaltate(IReadOnlyCollection<string> saltate)
        {
            return saltate.Count == 0 ? null : "referenze non in archivio, saltate: " + string.Join(", ", saltate);
        }

        [HttpGet]
        [Route("SyncFoto/caricamentoFotoMassivoOld/{elementiPagine}/{pagina}")]
        public async Task<IActionResult> caricamentoFotoMassivoOld(int elementiPagine, int pagina)
        {
            Stopwatch stopwatch = new Stopwatch();
            stopwatch.Start();
            int skip = (pagina - 1) * elementiPagine;

            var listaNomiFoto = this.ctx.ArticoliFotos
                .Select(f => new { f.Id, f.NomeReale }) // Seleziona sia l'ID che il Nome
                .ToList();

            var dictionarySupporto = listaNomiFoto
                .Skip(skip)
                .Take(elementiPagine)
                .ToDictionary(foto => foto.Id.ToString(), foto => foto.NomeReale);


            //using (var md5 = System.Security.Cryptography.MD5.Create())
            //{
            //    //var codici = element[key_codice_gruppo].ToString().Split(",");
            //    elementiGruppo = elementiGruppo.OrderBy(f => f[keyCodiceRef].ToString()).ToList();
            //    foreach (var elSingGruppo in elementiGruppo)
            //    {
            //        if (elSingGruppo.ContainsKey(_key_tracciato_firma))
            //        {
            //            firmaGruppo += elSingGruppo[_key_tracciato_firma].ToString();
            //        }
            //        else
            //        {
            //            throw new Exception("Elemento non trovato durante la ricerca dei membri del gruppo");
            //        }
            //    }
            //    byte[] bString = System.Text.ASCIIEncoding.UTF8.GetBytes(firmaGruppo);
            //    firmaGruppo = BitConverter.ToString(md5.ComputeHash(bString)).Replace("-", string.Empty);
            //}


            JObject o1 = JObject.Parse(System.IO.File.ReadAllText(this.path_external_source + "SourceUnita.json"));
            DbUnita? archiviDB = o1.ToObject<DbUnita>();

            DbUnitaItem alta_folder = archiviDB!.source.Where(s => !s.webFolder && !s.syncFolder && !s.exportFolder).FirstOrDefault()!;

            Dictionary<string, object> altaPathObject = new Dictionary<string, object>();
            string altapathJsonRString = "";
            altapathJsonRString = Newtonsoft.Json.JsonConvert.SerializeObject(alta_folder);
            altaPathObject = Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, object>>(altapathJsonRString)!;

            IstantaLib.PhotoManager ph = new IstantaLib.PhotoManager();

            var resSync = ph.generaPacchettoFoto(dictionarySupporto, altaPathObject);



            // Ottieni il tempo trascorso
            TimeSpan ts = stopwatch.Elapsed;
            return Ok(new { tempoTrascorso = ts.TotalMilliseconds });
        }

        /// TASK-dc0c0350: nome e impronta delle foto del prodotto gia' caricate solo per una
        /// lavorazione di questi codici, da tutte le lavorazioni. Non sono nell'archivio
        /// dell'articolo: le ricordano solo i meta (RevisioneFotoFromIndd con l'impronta), registrati
        /// da updateFotoFromIndd. I meta senza impronta sono scelte di foto dell'archivio, o
        /// caricamenti di prima di TASK-6fb580d3 che hanno la loro riga in archivio.
        private List<(string? nome, string? hash)> FotoGiaCaricateSoloPerLavorazione(List<string> codici)
        {
            var risultato = new List<(string? nome, string? hash)>();
            var registrate = this.ctx.RegistroOperazionis
                .Where(r => r.Url == "updateFotoFromIndd" && r.CodiceAssociato != null && codici.Contains(r.CodiceAssociato) && r.FormData != null)
                .Select(r => r.FormData)
                .ToList();
            foreach (var formData in registrate)
            {
                try
                {
                    var meta = JsonConvert.DeserializeObject<RevisioneFotoFromIndd>(formData!);
                    if (meta != null && meta.tipo == TipoFoto.Foto && !string.IsNullOrWhiteSpace(meta.hash) && !string.IsNullOrWhiteSpace(meta.nomeFoto))
                    {
                        risultato.Add((meta.nomeFoto, meta.hash));
                    }
                }
                catch (JsonException)
                {
                    //Un registro scritto in un altro formato non riguarda le foto solo per la lavorazione.
                }
            }
            return risultato;
        }

        /// TASK-6fb580d3: la foto del prodotto da scaricare per una referenza della lavorazione. Il kit
        /// (guid e nome della foto del record) dice qual e' la foto della referenza in questa
        /// lavorazione: quella del tracciato o quella scelta solo per la lavorazione. Se coincide con
        /// la foto attiva dell'articolo si usa quella; se e' un'altra foto dell'archivio si usa la sua
        /// riga; se non e' nell'archivio, perche' caricata solo per la lavorazione, bastano guid e nome
        /// del kit. Senza la foto del kit vale la foto attiva, come prima.
        public static FileOlympoSync? FotoDaScaricare(ArticoliFoto? attiva, IEnumerable<ArticoliFoto>? fotoDellArticolo, string? guidDelKit, string? nomeDelKit)
        {
            ArticoliFoto? scelta = attiva;

            if (!string.IsNullOrWhiteSpace(guidDelKit) && (attiva == null || !string.Equals(attiva.GuidId, guidDelKit, StringComparison.OrdinalIgnoreCase)))
            {
                scelta = (fotoDellArticolo ?? Enumerable.Empty<ArticoliFoto>())
                    .Where(f => f != null && string.Equals(f.GuidId, guidDelKit, StringComparison.OrdinalIgnoreCase))
                    .OrderByDescending(f => f.Attiva == true)
                    .FirstOrDefault();

                if (scelta == null)
                {
                    if (string.IsNullOrWhiteSpace(nomeDelKit))
                    {
                        return null;
                    }
                    return new FileOlympoSync { Id = guidDelKit, FileName = nomeDelKit, IdRef = "0" };
                }
            }

            if (scelta == null)
            {
                return null;
            }

            //Il file nella cartella Links ha il nome del kit, che puo' essere quello del meta.
            string nome = !string.IsNullOrWhiteSpace(guidDelKit) && !string.IsNullOrWhiteSpace(nomeDelKit) ? nomeDelKit : scelta.NomeReale;
            return new FileOlympoSync { Id = scelta.GuidId, FileName = nome, IdRef = scelta.Id.ToString() };
        }

        [HttpGet]
        [Route("SyncFoto/getPacchettoFotoTracciatoAsContract/{id_lavorazione}")]
        public async Task<IActionResult> getPacchettoFotoAsContract(int id_lavorazione)
        {

            try
            {

                if (ficoController == null)
                {
                    ficoController = new FicoProcessController(_config, this._external_lib, this._olConfig, null, this._httpClientFactory, _cache, this._dbContextFactory, null, dbContextFactory2: this._dbContextFactory2);
                }

                string k_cod = Enum.GetName(AddestramentoRuoli.Referenza) + "." + GLOBAL_VARIABLES.keyRefCodice;
                string k_guidid_foto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoGuidId;
                string k_nome_foto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoNome;

                LogAssistent las = new LogAssistent();
                las.WriteLine($"> getPacchettoFotoAsContract step1");
                ficoController.HttpContextInRent = HttpContext;
                var promise = await ficoController.processaKit(id_lavorazione, FicoCombinazioneKitReadMode.Advanced, true);
                las.WriteLine($"> getPacchettoFotoAsContract step2");
                var okResult = promise as OkObjectResult;
                ArticoloInRevisioneKitResult result = (okResult!.Value as ArticoloInRevisioneKitResult)!;

                //I20-1230: la foto del prodotto solo delle primarie e delle secondarie. Quelle delle ref non
                //selezionate dei gruppi si scaricano su richiesta da Foto P/S (getFotosAsContract).
                List<ArticoloInKit> recordConFoto = RecordConFotoNelPacchetto(result.records);

                //Scarico tutti i dati json di tutti gli articoli in tracciato
                List<string> tRecordsJson = recordConFoto.Select(s => s.recordInTracciato[k_cod].ToString()!).ToList();
                las.WriteLine($"> getPacchettoFotoAsContract step3 ({recordConFoto.Count} record con foto su {result.records.Count})");
                //Console.WriteLine($"Codici per ricerca foto {String.Join(',', tRecordsJson)}");

                //Qui devo prendere la descrizione revisionata dell'articolo singolo piazzato in menabo
                List<Articoli> artItems = this.ctx.Articolis
                .Include(s => s.ArticoliFotos)
                .Where(a => tRecordsJson.Contains(a.Codice))
                .ToList();

                las.WriteLine($"> getPacchettoFotoAsContract step4");

                ////Console.WriteLine($"Kit {result.records.Count} , {result.error}");
                ////Console.WriteLine($"Articoli trovati nel kit {artItems.Count}");



                List<FileOlympoSync> fotoRichieste = new List<FileOlympoSync>();
                //fotoRichieste.Add(new FileOlympoSync
                //{
                //    Id = "e592df39-12eb-4ffb-9f02-dddd49bfaf1a",
                //    FileName = "ciao.psd"
                //});
                foreach (var art in artItems)
                {
                    ArticoliFoto? af = art.ArticoliFotos!.Where(f => (!f.Tipo.HasValue || f.Tipo == (Byte)TipoFoto.Foto) && f.Attiva == true).OrderByDescending(o => o.DataModifica).FirstOrDefault();//.Where(af => af.StatoSelezione == (Byte)StatoSelezioneFoto.Primaria).OrderByDescending(o => o.DataModifica).ThenByDescending(o2 => o2.DataInserimento).FirstOrDefault();

                    var inTrackItem = recordConFoto.FirstOrDefault(t => t.recordInTracciato[k_cod].ToString() == art.Codice);
                    string? guidDelKit = inTrackItem != null && inTrackItem.recordInTracciato.TryGetValue(k_guidid_foto, out var g) ? g?.ToString() : null;
                    string? nomeDelKit = inTrackItem != null && inTrackItem.recordInTracciato.TryGetValue(k_nome_foto, out var n) ? n?.ToString() : null;

                    //TASK-6fb580d3: la foto scelta solo per la lavorazione non e' nell'archivio: prima
                    //la si cercava li' per guid e, non trovandola, la referenza restava senza foto.
                    var fotoDaScaricare = FotoDaScaricare(af, art.ArticoliFotos, guidDelKit, nomeDelKit);
                    if (fotoDaScaricare != null)
                    {
                        fotoRichieste.Add(fotoDaScaricare);
                    }
                    //Senza foto la referenza non ha niente da scaricare: lo gestisce il Plugin.
                }

                //Le foto extra dei record del kit, quelle che l'impaginazione piazza dalla cartella Loghi.
                fotoRichieste.AddRange(FotoExtraDeiRecord(result.records));

                List<FileOlympoSync> fotoNoValide = fotoRichieste.Where(f => f.Id == "").ToList();
                fotoRichieste = fotoRichieste.Where(f => f.Id != null && f.Id != "").ToList();
                //int skip = (pagina - 1) * elementiPagine;

                //var listaNomiFoto = this.ctx.ArticoliFotos
                //    .Select(f => new { f.Id, f.NomeReale, f.GuidId }) // Seleziona sia l'ID che il Nome
                //    .ToList();

                //var dictionarySupporto = listaNomiFoto
                //    .Skip(skip)
                //    .Take(elementiPagine).Select(s => new FileOlympoSync
                //    {
                //        Id = s.GuidId
                //    }).ToList();


                //Console.WriteLine($"Richiesta di FOTO ad OLYMPO {fotoRichieste.Count}");

                //var resSync = ph.generaPacchettoFoto(dictionarySupporto, altaPathObject);
                //using var httpClient = new HttpClient();
                string uri = olympusServerUrl + "/foto/getInfoMassivo";

                var content = new StringContent(JsonConvert.SerializeObject(fotoRichieste), Encoding.UTF8, "application/json");
                // Effettua la richiesta PUT
                HttpResponseMessage response = await httpClient.PutAsync(uri, content);

                if (response.IsSuccessStatusCode)
                {
                    var responseBody = await response.Content.ReadAsStringAsync();
                    var dataOlympo = JsonConvert.DeserializeObject<List<FileOlympoSync>>(responseBody);

                    //Console.WriteLine($"RRisposta di OLYMPO {dataOlympo.Count}");
                    return Ok(ConTipoDelleRichieste(dataOlympo, fotoRichieste));
                    ////Console.WriteLine(responseBody);
                }
                else
                {
                    ////Console.WriteLine("Error: " + response.StatusCode);
                    return Ok(response.StatusCode);
                }
            }
            catch(Exception ex)
            {
                BoolResult br=new BoolResult();
                br.Esito = false;            
                br.error = ex.ToString();
                return Ok(br);
            }

        }

        /// TASK-6fb580d3: guid e nome della foto del prodotto di ciascun codice nel kit della
        /// lavorazione, cioe' la foto che la scheda ref mostra. Usa il kit in cache quando c'e'. Se il
        /// kit non si legge restituisce un elenco vuoto, e si scarica la foto attiva come prima.
        async Task<Dictionary<string, (string? guid, string? nome)>> FotoDelKitPerCodice(int id_lavorazione, IEnumerable<string> codici)
        {
            var risultato = new Dictionary<string, (string? guid, string? nome)>();
            try
            {
                if (ficoController == null)
                {
                    ficoController = new FicoProcessController(_config, this._external_lib, this._olConfig, null, this._httpClientFactory, _cache, this._dbContextFactory, null, dbContextFactory2: this._dbContextFactory2);
                }
                ficoController.HttpContextInRent = HttpContext;

                string k_cod = Enum.GetName(AddestramentoRuoli.Referenza) + "." + GLOBAL_VARIABLES.keyRefCodice;
                string k_guid = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoGuidId;
                string k_nome = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoNome;
                var richiesti = new HashSet<string>(codici);

                var promise = await ficoController.processaKit(id_lavorazione, FicoCombinazioneKitReadMode.Advanced);
                var kit = (promise as OkObjectResult)?.Value as ArticoloInRevisioneKitResult;
                foreach (var record in kit?.records ?? new List<ArticoloInKit>())
                {
                    if (record?.recordInTracciato == null || !record.recordInTracciato.TryGetValue(k_cod, out var cod))
                        continue;
                    string codice = cod?.ToString() ?? "";
                    if (!richiesti.Contains(codice) || risultato.ContainsKey(codice))
                        continue;
                    record.recordInTracciato.TryGetValue(k_guid, out var guid);
                    record.recordInTracciato.TryGetValue(k_nome, out var nome);
                    risultato[codice] = (guid?.ToString(), nome?.ToString());
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"getFotosAsContract: kit {id_lavorazione} non leggibile, si scarica la foto attiva: {ex.Message}");
            }
            return risultato;
        }

        [HttpPut]
        [Route("SyncFoto/getFotosAsContractNew/{id_lavorazione}")]
        [Route("SyncFoto/getFotosAsContract/{id_lavorazione}")]

        public async Task<IActionResult> getFotosAsContractNew(int id_lavorazione, string codici)
        {

            FileOlympoOperazioneMassiva result = new FileOlympoOperazioneMassiva();
            string k_cod = Enum.GetName(AddestramentoRuoli.Referenza) + "." + GLOBAL_VARIABLES.keyRefCodice;

            //Scarico tutti i dati json di tutti gli articoli in tracciato

            var codiciList = codici.Split(",").ToList();

            Console.WriteLine($"getFotosAsContract {codiciList.Count} codici {String.Join(", ", codiciList)}");

            var lavorazione = this.ctx2.PromoLavorazionis.FirstOrDefault(f => f.Id == id_lavorazione);

            if(lavorazione == null)
            {
                result.error = "Lavorazione con id " + id_lavorazione + " non trovata";
                return Ok(result);
            }

            var guidCanale = lavorazione.GuidCanale;
            var guidArea = lavorazione.GuidArea;

            var tracciatoDaCuiEstrarreAreaECanale = this.ctx2.PromoTracciatis.FirstOrDefault(f => f.guidCanale == guidCanale && f.guidArea == guidArea);

            if(tracciatoDaCuiEstrarreAreaECanale == null)
            {
                result.error = "Nessun tracciato tracciato usando i guid area e canale della lavorazione con id " + id_lavorazione + " non trovata";
                return Ok(result);
            }

            var canale = tracciatoDaCuiEstrarreAreaECanale.Canale;
            var area = tracciatoDaCuiEstrarreAreaECanale.Area;

            //Qui devo prendere la descrizione revisionata dell'articolo singolo piazzato in menabo
            List<Articoli> artItems = this.ctx.Articolis
            .Include(s => s.ArticoliFotos)
            .Where(a => codiciList.Contains(a.Codice))
            .ToList();


            Console.WriteLine($"getFotosAsContract {artItems.Count}");

            //TASK-6fb580d3: la foto di ogni referenza in questa lavorazione, come la vede la scheda ref.
            var fotoDelKit = await FotoDelKitPerCodice(id_lavorazione, codiciList);

            List<FileOlympoSync> fotoRichieste = new List<FileOlympoSync>();
            foreach (var art in artItems)
            {
                List<ArticoliFoto> afList = art.ArticoliFotos!.Where(f => (!f.Tipo.HasValue ||
                f.Tipo == (Byte)TipoFoto.Foto) && f.Attiva == true)
                    .OrderByDescending(o => o.DataModifica).ToList();

                ArticoliFoto af = getFoto(afList, area, canale);

                //TASK-6fb580d3: prima si scaricava sempre la foto attiva, anche quando la lavorazione
                //ne usa un'altra (foto del tracciato o scelta solo per la lavorazione): la scheda ref
                //mostrava una foto e nella cartella Links arrivava l'altra.
                fotoDelKit.TryGetValue(art.Codice ?? "", out var delKit);
                var fotoDaScaricare = FotoDaScaricare(af, art.ArticoliFotos, delKit.guid, delKit.nome);

                if (fotoDaScaricare != null)
                {
                    fotoRichieste.Add(fotoDaScaricare);
                }
                else
                {
                    //ATTENZIONE: se si entra qui significa che questa ref NON ha foto, questo deve essre gesitto da plugin NON più con una foto fittizia fatta di cod.psd con un NOFOTO.
                }

                //Le foto extra della ref, per la cartella Loghi da cui l'impaginazione le piazza.
                fotoRichieste.AddRange(FotoExtraDaScaricare(FotoExtraDellaRef(art.ArticoliFotos, area, canale)));
            }

            fotoRichieste = fotoRichieste.Where(f => f.Id != null && f.Id != "").ToList();

            Console.WriteLine($"Richiesta di FOTO ad OLYMPO {fotoRichieste.Count}");
            string uri = olympusServerUrl + "/foto/getInfoMassivo";

            var content = new StringContent(JsonConvert.SerializeObject(fotoRichieste), Encoding.UTF8, "application/json");
            // Effettua la richiesta PUT
            HttpResponseMessage response = await httpClient.PutAsync(uri, content);

            if (response.IsSuccessStatusCode)
            {
                var responseBody = await response.Content.ReadAsStringAsync();
                var dataOlympo = JsonConvert.DeserializeObject<List<FileOlympoSync>>(responseBody);

                Console.WriteLine($"RRisposta di OLYMPO {dataOlympo.Count}");
                result.lista = ConTipoDelleRichieste(dataOlympo, fotoRichieste);
                return Ok(result);
            }
            else
            {
                Console.WriteLine("Error: " + response.StatusCode);
                result.error = "Error: " + response.StatusCode;
                return Ok(result);
            }

        }

        public ArticoliFoto getFoto(List<ArticoliFoto> artFotoList, string area, string canale)
        {

            string keyFotoRegionale = GLOBAL_VARIABLES.keyFotoRegionale;
            string keyFotoCanale = GLOBAL_VARIABLES.keyFotoCanale;
            string _key_foto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoNome;
            string keyGuidFoto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoGuidId;
            string keyHash = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoHash;
            string keyIdFoto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyId;

            ArticoliFoto? naz = null;

            if (artFotoList == null || artFotoList.Count == 0)
            {
                return null;

            }

            naz = artFotoList.Find(f => f.Area == null && f.Canale == null && f.Attiva == true);

            ArticoliFoto? artFoto = null;

            List<ArticoliFoto> fotoListPerCustom = new List<ArticoliFoto>();
            //si prova una ricerca annidata a partire dal tracciato
            fotoListPerCustom = artFotoList!.Where(g => g.Area == area && g.Canale == canale && g.Attiva == true).OrderByDescending(o => o.DataModifica).ToList();
            if (fotoListPerCustom.Count > 0)
            {
                artFoto = fotoListPerCustom[0];
            }


            if (artFoto == null)
            {
                //se siamo qui non esiste una corrispondenza per area/canale della foto
                //proviamo solo per area poichè noi abbiamo deciso che avrà la precedenza sul solo canale
                fotoListPerCustom = artFotoList!.Where(g => g.Area == area && g.Canale == null && g.Attiva == true).OrderByDescending(o => o.DataModifica).ToList();
                if (fotoListPerCustom.Count > 0)
                {
                    artFoto = fotoListPerCustom[0];
                }

                if (artFoto == null)
                {
                    //proviamo a cercarla solo per canale
                    fotoListPerCustom = artFotoList!.Where(g => g.Canale == canale && g.Area == null && g.Attiva == true).OrderByDescending(o => o.DataModifica).ToList();
                    if (fotoListPerCustom.Count > 0)
                    {
                        artFoto = fotoListPerCustom[0];
                    }

                    if (artFoto == null)
                    {
                        //usiamo la nazionale già impostata (Se esiste davvero)
                        artFoto = naz;
                    }

                }

            }

            return artFoto;
        }




        [HttpGet]
        [Route("SyncFoto/getPacchettoLoghiBolliAsContract")]
        //id_lavorazione, facoltativo: con la lavorazione aperta nel Plugin la sync loghi porta anche le
        //foto extra delle sue ref, che l'impaginazione piazza dalla cartella Loghi. Senza, come
        //nell'elenco dei loghi della scheda, resta il solo archivio Loghi/Bolli.
        public async Task<IActionResult> getPacchettoLoghiBolliAsContract(int id_lavorazione = 0)
        {

            if (ficoController == null)
            {
                ficoController = new FicoProcessController(_config, this._external_lib, this._olConfig, null,  this._httpClientFactory, _cache, this._dbContextFactory, null, dbContextFactory2: this._dbContextFactory2);
            }

            List<FileOlympoSync> fotoRichieste = new List<FileOlympoSync>();
            foreach (var logobollo in SingletonConfiguration.DBLOGHIBOLLI!.source)
            {

                fotoRichieste.Add(new FileOlympoSync
                {
                    Id = logobollo.guidId,
                    FileName = logobollo.nome,
                    IdRef = "0"
                });

            }

            if (id_lavorazione > 0)
            {
                fotoRichieste.AddRange(await FotoExtraDellaLavorazione(id_lavorazione));
            }

            //var resSync = ph.generaPacchettoFoto(dictionarySupporto, altaPathObject);
            //using var httpClient = new HttpClient();
            string uri = olympusServerUrl + "/foto/getInfoMassivo";

            var content = new StringContent(JsonConvert.SerializeObject(fotoRichieste), Encoding.UTF8, "application/json");
            // Effettua la richiesta PUT
            HttpResponseMessage response = await httpClient.PutAsync(uri, content);

            if (response.IsSuccessStatusCode)
            {
                var responseBody = await response.Content.ReadAsStringAsync();
                var dataOlympo = ConTipoDelleRichieste(JsonConvert.DeserializeObject<List<FileOlympoSync>>(responseBody), fotoRichieste);

                foreach (var item in dataOlympo)
                {
                    var logo = getLogoBolloByGuidId(item.Id);
                    if (logo.esito)
                    {
                        item.Tipo = logo.item.tipo;
                    }
                }
                
                return Ok(dataOlympo);
                ////Console.WriteLine(responseBody);
            }
            else
            {
                ////Console.WriteLine("Error: " + response.StatusCode);
                return Ok(response.StatusCode);
            }

        }

        /// Le foto extra delle ref di una lavorazione, per la sync loghi. Il kit si legge con la cache:
        /// la sync loghi parte a ogni impaginazione massiva, e di solito il Plugin il kit l'ha appena
        /// chiesto. Se non si legge, la sync loghi porta comunque l'archivio: niente foto extra.
        private async Task<List<FileOlympoSync>> FotoExtraDellaLavorazione(int id_lavorazione)
        {
            try
            {
                ficoController.HttpContextInRent = HttpContext;
                var promise = await ficoController.processaKit(id_lavorazione, FicoCombinazioneKitReadMode.Advanced);
                var kit = (promise as OkObjectResult)?.Value as ArticoloInRevisioneKitResult;
                return FotoExtraDeiRecord(kit?.records);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Foto extra della lavorazione {IdLavorazione} non lette per la sync loghi", id_lavorazione);
                return new List<FileOlympoSync>();
            }
        }

        [HttpGet]
        [Route("SyncFoto/getInfoFoto/{guid}")]
        //I20-967: l'endpoint risponde sempre 200 con { record, error }. Il Plugin lo interroga durante
        //il cambio foto e un 204 o un 400 gli farebbe mostrare un errore di comunicazione all'operatore,
        //mentre qui una foto non risolvibile e' un caso previsto: si ricade sul flusso manuale.
        //TASK-6fb580d3: nome, facoltativo, e' il nome del file per una foto che non e' nell'archivio
        //dell'articolo perche' caricata solo per la lavorazione: si chiede a Olimpo con quello.
        public async Task<IActionResult> getInfoFoto(string guid, [FromQuery] string? nome = null)
        {
            FileOlympoOperazioneSingola result = new FileOlympoOperazioneSingola();

            try
            {
                ArticoliFoto? afItem = this.ctx.ArticoliFotos.Where(f => f.GuidId == guid).FirstOrDefault();

                if (afItem == null && string.IsNullOrWhiteSpace(nome))
                {
                    result.error = $"Nessuna foto trovata con guid {guid}";
                    return Ok(result);
                }

                List<FileOlympoSync> fotoRichieste = new List<FileOlympoSync>();
                fotoRichieste.Add(afItem != null
                    ? new FileOlympoSync
                    {
                        Id = afItem.GuidId,
                        FileName = string.IsNullOrWhiteSpace(nome) ? afItem.NomeReale : nome,
                        IdRef = afItem.Id.ToString()
                    }
                    : new FileOlympoSync
                    {
                        Id = guid,
                        FileName = nome,
                        IdRef = "0"
                    });


                //var resSync = ph.generaPacchettoFoto(dictionarySupporto, altaPathObject);
                //using var httpClient = new HttpClient();
                string uri = olympusServerUrl + "/foto/getInfoMassivo";

                var content = new StringContent(JsonConvert.SerializeObject(fotoRichieste), Encoding.UTF8, "application/json");
                // Effettua la richiesta PUT
                HttpResponseMessage response = await httpClient.PutAsync(uri, content);

                if (response.IsSuccessStatusCode)
                {
                    var responseBody = await response.Content.ReadAsStringAsync();
                    var dataOlympo = JsonConvert.DeserializeObject<List<FileOlympoSync>>(responseBody);

                    result.record = dataOlympo != null ? dataOlympo.FirstOrDefault() : null;

                    if (result.record == null)
                    {
                        result.error = $"Olympo non ha restituito informazioni per la foto {guid}";
                    }

                    return Ok(result);
                }

                ////Console.WriteLine("Error: " + response.StatusCode);
                result.error = "Olympo error " + response.StatusCode;
                return Ok(result);
            }
            catch (Exception ex)
            {
                result.record = null;
                result.error = ex.Message;
                return Ok(result);
            }
        }

        #region Loghi/Bolli

        [HttpGet]
        [Route("LoghiBolli/get")]
        public async Task<IActionResult> getLoghiBolli()
        {
            DbLoghiBolli? objLoghiBolli = Utility.SingletonConfiguration.DBLOGHIBOLLI;
            var res = objLoghiBolli!.source.Where(lb => 
            lb.tipo == TipoFoto.Logo ||
            lb.tipo == TipoFoto.Bollino ||
            lb.tipo == TipoFoto.Sfondo
            ).ToList();
            return Ok(res);

        }

        /// I20-1136: il salvataggio della vista Source della pagina Loghi e bolli, come
        /// ACPV/salvaSourceJsonCode per Aree/Canali. L'archivio in memoria cambia subito, e con lui
        /// la sincronizzazione dei loghi del Plugin; un sorgente non valido non tocca niente.
        [HttpPut]
        [Route("LoghiBolli/salvaSourceJsonCode")]
        public IActionResult salvaSourceJsonCodeLoghiBolli([FromBody] SourceJsonRequest request)
        {
            BoolResult bRes = Utility.SingletonConfiguration.DBLOGHIBOLLI!.SetJsonSource(request.jsoncode);
            return Ok(bRes);
        }

        [HttpGet]
        [Route("LoghiBolli/getBySigla/{codice}")]
        public async Task<IActionResult> getLogoBolloBySigla(string codice)
        {
            LogoBolloOperationResult result = new LogoBolloOperationResult();
            try
            {
                DbLoghiBolli? objLoghiBolli = Utility.SingletonConfiguration.DBLOGHIBOLLI;
                LogoBollo lb = objLoghiBolli!.source.FirstOrDefault(l => l.sigla == codice)!;
                if (lb == null)
                    throw new Exception("not_found");

                result.item = lb;
                result.esito = true;
            }

            catch(Exception ex)
            {
                result.esito = false;
                result.error = ex.ToString();
            }

            return Ok(result);

        }

        public static LogoBolloOperationResult getLogoBolloByGuidId(string guidId)
        {
            LogoBolloOperationResult result = new LogoBolloOperationResult();
            try
            {
                DbLoghiBolli? objLoghiBolli = Utility.SingletonConfiguration.DBLOGHIBOLLI;
                LogoBollo lb = objLoghiBolli!.source.FirstOrDefault(l => l.guidId == guidId)!;
                if (lb == null)
                    throw new Exception("not_found");

                result.item = lb;
                result.esito = true;
            }

            catch (Exception ex)
            {
                result.esito = false;
                result.error = ex.ToString();
            }

            return result;

        }

        /// <summary>
        /// Controlla i campi obbligatori PRIMA di toccare Olimpo o il Source.
        /// Ritorna null se va tutto bene, altrimenti il messaggio da mostrare all'utente.
        /// Non solleva eccezioni: qui i problemi sono previsti, non eccezionali.
        /// Il controllo c'e' anche nel javascript, ma questo endpoint e' raggiungibile
        /// direttamente, quindi la validazione che conta e' questa.
        /// </summary>
        private string? validaLogoBollo(InputLogoBollo obj, bool fileObbligatorio)
        {
            if (string.IsNullOrWhiteSpace(obj.Sigla))
                return "La sigla e' obbligatoria.";

            // La tendina parte da "Seleziona tipo", che vale 0: senza questo controllo
            // un tipo fuori elenco arrivava in fondo al metodo senza che nessun ramo lo
            // gestisse, e la risposta era esito=true pur non avendo salvato niente.
            if (obj.Tipo != TipoFoto.Logo && obj.Tipo != TipoFoto.Bollino &&
                obj.Tipo != TipoFoto.Sfondo && obj.Tipo != TipoFoto.Artwork)
                return "Tipo non valido: scegliere Logo, Bollo o Sfondo.";

            if (obj.file == null)
                return fileObbligatorio ? "Nessuna immagine caricata." : null;

            if (obj.file.Length == 0)
                return $"Il file '{obj.file.FileName}' e' vuoto.";

            // Il FORMATO non si controlla: da qui si accetta qualunque tipo di file, e
            // se non va bene e' Olimpo a rifiutarlo. L'errore che torna da lui arriva
            // comunque all'utente, con il prefisso "Caricamento dell'immagine su Olimpo
            // non riuscito". Qui si ferma solo il file vuoto, che non e' una questione
            // di formato ma di caricamento andato storto.

            return null;
        }

        [HttpPost]
        [Route("LoghiBolli/salva")]
        [LimiteLoghiBolli]
        public async Task<IActionResult> salvaLogoBollo([FromForm] InputLogoBollo obj)
        {


            
            LogoBolloOperationResult result = new LogoBolloOperationResult();


            try
            {
                DbLoghiBolli objLoghiBolli = Utility.SingletonConfiguration.DBLOGHIBOLLI!;

                // Si valida prima di tutto: se qualcosa non va, l'utente deve saperlo
                // senza che sia gia' finito un file su Olimpo. Per un elemento nuovo il
                // file e' obbligatorio, per uno esistente e' facoltativo (si puo' voler
                // cambiare solo sigla o tipo).
                bool isNuovo = string.IsNullOrEmpty(obj.Id);
                string? erroreValidazione = validaLogoBollo(obj, isNuovo);
                if (erroreValidazione != null)
                {
                    result.error = erroreValidazione;
                    return Ok(result);
                }

                // Il file oltre il limite si ferma qui, prima di Olimpo e del Source, con il codice
                // che il client riconosce. Le richieste molto piu' grandi non arrivano nemmeno:
                // le respinge con 413 il filtro LimiteLoghiBolli.
                if (obj.file != null && LimiteLoghiBolli.Supera(obj.file.Length))
                {
                    return Ok(LimiteLoghiBolli.Rifiuto(LimiteLoghiBolli.Messaggio(obj.file.FileName, obj.file.Length)));
                }

                if (obj.Id != null && obj.Id != "")
                {
                    result.item = objLoghiBolli.source.FirstOrDefault(l => l.id == obj.Id)!;
                    if (result.item == null)
                    {
                        throw new Exception("logobollo not found");
                    }


                    if (obj.file!=null/* && result.item.Nome!= obj.file.FileName*/)
                    {
                        //Upoload su Olympo e cambio di guidid


                        StringResult resUpload = await uploadLogoBollo(obj);
                        if (!resUpload.boolEsito)
                        {
                            throw new Exception("Caricamento dell'immagine su Olimpo non riuscito: " + resUpload.error);
                        }
                        else
                        {
                            result.item.guidId = resUpload.Esito;
                            result.item.nome = obj.file.FileName;
                        }
                    }    

                    result.item.dataModifica = DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss");

                    result.item.tipo = obj.Tipo;
                    result.item.sigla = obj.Sigla;

                    Utility.SingletonConfiguration.SaveLoghiBolli();
                }
                else
                {
                    // (il file obbligatorio per il nuovo elemento lo verifica validaLogoBollo)
                    //E' nuovo
                    LogoBollo item = new LogoBollo();

                    StringResult resUpload = await uploadLogoBollo(obj);

                    if (obj.Tipo == TipoFoto.Bollino || obj.Tipo == TipoFoto.Logo || obj.Tipo == TipoFoto.Sfondo)
                    {
                        if (!resUpload.boolEsito)
                        {
                            throw new Exception("Caricamento dell'immagine su Olimpo non riuscito: " + resUpload.error);
                        }

                        item.guidId = resUpload.Esito;

                        item.id = Guid.NewGuid().ToString();
                        item.dataModifica = DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss");
                        item.nome = obj.file!.FileName;
                        item.tipo = obj.Tipo;
                        item.sigla = obj.Sigla;

                        result.item = item;

                        //Upoload su Olympo e set di guidid
                        //item.GuidId = Olympo result

                        objLoghiBolli.source.Add(item);
                        Utility.SingletonConfiguration.SaveLoghiBolli();
                    }
                    else if (obj.Tipo == TipoFoto.Artwork)
                    {
                        if (!resUpload.boolEsito)
                        {
                            throw new Exception("Caricamento dell'immagine su Olimpo non riuscito: " + resUpload.error);
                        }

                        item.guidId = resUpload.Esito;

                        result.item = item;
                    }
                    else
                    {
                        // Non dovrebbe accadere, perche' validaLogoBollo ammette solo i
                        // quattro tipi gestiti qui sopra. Prima questo ramo non c'era e un
                        // tipo fuori elenco usciva con esito=true senza aver salvato nulla.
                        throw new Exception($"Tipo non gestito: {obj.Tipo}.");
                    }

                }

                result.esito = true;
            }
            catch(Exception ex)
            {
                // Il dettaglio completo va nel log (la Console e' dirottata su Serilog),
                // all'utente il solo messaggio: prima in interfaccia arrivava lo stack
                // trace intero, illeggibile e inutile per chi sta caricando un logo.
                Console.WriteLine("Errore in LoghiBolli/salva: " + ex.ToString());
                result.error = ex.Message;
            }
            
            return Ok(result);

        }

        async private Task<StringResult> uploadLogoBollo(InputLogoBollo logobollo)
        {

            StringResult result = new StringResult();
            try
            {

                Stream str = logobollo.file!.OpenReadStream();
                byte[] arrBytes = new byte[str.Length];
                str.ReadExactly(arrBytes, 0, (int)str.Length);



                //using var httpClient = new HttpClient();
                string uri = olympusServerUrl + "/foto/uploadFoto";


                //msg.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);

                var form = new MultipartFormDataContent();

                var fileContent = new ByteArrayContent(arrBytes);
                fileContent.Headers.ContentType = MediaTypeHeaderValue.Parse("multipart/form-data");

                string filename = logobollo.file.FileName;

                if (logobollo.Tipo == TipoFoto.Artwork)
                {
                    filename = logobollo.Sigla + ".png";

                }

                form.Add(fileContent, "file", filename);

                FileOlympoSync olympoJson =  new FileOlympoSync()
                {
                    Id = "0",
                    FileHash = Crypto.GetMD5HashFromFile(arrBytes),
                    FileName = filename,
                    IdRef = "0",
                    Size = 0
                };

                string jsString = JsonConvert.SerializeObject(olympoJson);
                var contentJson = new StringContent(jsString, Encoding.UTF8, "application/json");
                form.Add(contentJson, "json_meta_foto");

                var response = await httpClient.PostAsync(uri, form);


                if (response.IsSuccessStatusCode)
                {
                    var responseBody = await response.Content.ReadAsStringAsync();
                    var dataOlympo = JsonConvert.DeserializeObject<FileOlympoOperazioneSingola>(responseBody)!;
                    if(dataOlympo.error!= null && dataOlympo.error!="")
                    {
                        throw new Exception(dataOlympo.error);
                    }

                    FileOlympoSync fileOlympo = dataOlympo.record!;
                    result.Esito = fileOlympo.Id;
                    result.boolEsito = true;
                }
                else
                {
                    throw new Exception("Error Olympo: " + response.StatusCode);
                }                

            }
            catch (Exception ex)
            {
                Console.WriteLine("Errore nel caricamento su Olimpo: " + ex.ToString());
                result.error = ex.Message;
            }

            return result;
        }

        [HttpGet]
        [Route("LoghiBolli/elimina/{id}")]
        public async Task<IActionResult> eliminaLogoBollo(string id)
        {

            BoolResult result = new BoolResult();

            try
            {
                DbLoghiBolli objLoghiBolli = Utility.SingletonConfiguration.DBLOGHIBOLLI!;


                LogoBollo logoToDel = objLoghiBolli.source.FirstOrDefault(l => l.id == id)!;
                if (logoToDel == null)
                {
                    throw new Exception("logobollo not found");
                }

                objLoghiBolli.source.Remove(logoToDel);

                Utility.SingletonConfiguration.DBLOGHIBOLLI.SaveChanges();


                result.Esito = true;
            }
            catch (Exception ex)
            {
                result.error = ex.ToString();
            }

            return Ok(result);

        }

        #endregion


        #region ricerca nel registro

        [HttpPost]
        [Route("SyncFoto/ricercaNelRegistro")]
        public async Task<IActionResult> ricercaNelRegistro([FromForm] RicercaRegitroRequest req)
        {
            RicercaRegistroSyncFotoResponse result = new RicercaRegistroSyncFotoResponse();
            try
            {

                DateTime? dtDa = req.dataDa;
                DateTime? dtA = req.dataA;

                if (!dtDa.HasValue || !dtA.HasValue)
                {
                    result.error = "Date not valid";
                    return BadRequest(result);
                }
                else
                {
                    double dayDiff = dtA.Value.Subtract(dtDa.Value).TotalDays;
                    if (dayDiff > 40)
                    {
                        result.error = "not_more_40";
                        return BadRequest(result);
                    }
                    else if (dayDiff < 0)
                    {
                        result.error = "a_maggiore_di_da";
                        return BadRequest(result);
                    }
                    else
                    {
                        result.list = await this.ctx.RegistroOperazionis
                            .Where(r => r.Data_Registrazione >= dtDa.Value && r.Data_Registrazione <= dtA.Value && r.TipoOperazione == (Byte)tipoOperazione.syncPacchettoFoto)
                            .OrderByDescending(o=>o.Data_Registrazione)
                            .Select(s => new RicercaRecordRegistroSyncFotoResponse()
                            {
                                DataRegistrazione=s.Data_Registrazione,
                                FormData=s.FormData!,
                                Stato=s.Stato,
                                Autore=s.Autore,
                                CodiceAssociativo=s.CodiceAssociato!,
                                TipoOperazione = s.TipoOperazione,
                                Url=s.Url!,
                                Meta=JsonConvert.DeserializeObject<RevisioneSyncFoto>(s.FormData!)!
                            }).ToListAsync();
                        //I20-1214: la cartella sta nel JSON registrato, quindi il Nome filtra qui, sulle sincronizzazioni dell'intervallo.
                        result.list = result.list.Where(r => req.CartellaCorrisponde(r.Meta?.dir)).ToList();
                    }
                }
                    
            }
            catch (Exception ex)
            {
                result.error = ex.ToString();
                return BadRequest(result);
            }

            return Ok(result);
        }

        #endregion

        private string registraAttivitaDiSyncFoto(int id_operazione, string codRef, string url, tipoOperazione tipo, RevisioneFotoFromIndd? upFotoRev=null, Int64 id_lavorazione_record=0)
        {
            Register register = new Register(connstring, this._dbContextFactory, dbContextFactory2: this._dbContextFactory2);
            var session = SessionIstantaObject.GetSession(HttpContext);

            if (id_operazione == 0)
            {
                var nuovaOperazione = new RegistroOperazioni();
                nuovaOperazione.Autore = int.Parse(session);
                nuovaOperazione.TipoOperazione = (byte)tipo;// tipoOperazione.updateFoto;
                nuovaOperazione.CodiceAssociato = codRef;
                nuovaOperazione.Url = url;
                if (upFotoRev != null)
                {
                    nuovaOperazione.FormData = JsonConvert.SerializeObject(upFotoRev);
                }
                if (id_lavorazione_record>0)
                {
                    nuovaOperazione.idPromoLavorazioniRecord = id_lavorazione_record;
                }

                int idAttivita = (int)register.addOperazione(nuovaOperazione, true, session, DateTime.Now);
                if (idAttivita == 0)
                {
                    return "Impossibile aggiungere l'operazione ai task del registro operazioni";
                }
            }
            else
            {
                register.updateOperazione(id_operazione, statoOperazioni.risolta, session);
            }

            return "ok";
        }

        private StringResult registraAttivitaMassivaDiSyncFoto(RevisioneSyncFoto rev)
        {
            StringResult res = new StringResult();

            Register register = new Register(connstring, this._dbContextFactory, dbContextFactory2: this._dbContextFactory2);
            var session = SessionIstantaObject.GetSession(HttpContext);


            var nuovaOperazione = new RegistroOperazioni();
            nuovaOperazione.Autore = int.Parse(session);
            nuovaOperazione.TipoOperazione = (Byte)tipoOperazione.syncPacchettoFoto;
            nuovaOperazione.CodiceAssociato = "syncMassivo";
            nuovaOperazione.Url = rev.dir;//Directory di sync sfogliata dal computer dell'operatore
            nuovaOperazione.FormData = JsonConvert.SerializeObject(rev);
            

            Int64 idAttivita = register.addOperazione(nuovaOperazione, true, session, DateTime.Now);
            if (idAttivita == 0)
            {
                res.error = "Impossibile aggiungere l'operazione ai task del registro operazioni";
                res.Esito = "0";
                res.boolEsito = false;
            }
            else
            {
                res.Esito = idAttivita.ToString();
                res.boolEsito = true;
            }

            return res;
        }

        private string registraAttivitaDiRimozioneMeta(int id_operazione, string codRef, string url, RevisioneFotoFromIndd? upFotoRev = null, Int64 id_lavorazione_record = 0)
        {
            Register register = new Register(connstring, this._dbContextFactory, dbContextFactory2: this._dbContextFactory2);
            var session = SessionIstantaObject.GetSession(HttpContext);

            if (id_operazione == 0)
            {
                var nuovaOperazione = new RegistroOperazioni();
                nuovaOperazione.Autore = int.Parse(session);
                nuovaOperazione.TipoOperazione = (byte)tipoOperazione.rimuoviMetaFoto;
                nuovaOperazione.CodiceAssociato = codRef;
                nuovaOperazione.Url = url;
                if (upFotoRev != null)
                {
                    nuovaOperazione.FormData = JsonConvert.SerializeObject(upFotoRev);
                }
                if (id_lavorazione_record > 0)
                {
                    nuovaOperazione.idPromoLavorazioniRecord = id_lavorazione_record;
                }

                int idAttivita = (int)register.addOperazione(nuovaOperazione, true, session, DateTime.Now);
                if (idAttivita == 0)
                {
                    return "Impossibile aggiungere l'operazione ai task del registro operazioni";
                }
            }
            else
            {
                register.updateOperazione(id_operazione, statoOperazioni.risolta, session);
            }

            return "ok";
        }


    }

}
