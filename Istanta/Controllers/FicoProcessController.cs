using Antlr4.Runtime.Tree;
using DocumentFormat.OpenXml.Bibliography;
using DocumentFormat.OpenXml.Drawing;
using DocumentFormat.OpenXml.Drawing.Charts;
using DocumentFormat.OpenXml.InkML;
using DocumentFormat.OpenXml.Office2016.Drawing.Command;
using DocumentFormat.OpenXml.Office2016.Excel;
using DocumentFormat.OpenXml.Presentation;
using DocumentFormat.OpenXml.Vml.Office;
using DocumentFormat.OpenXml.Wordprocessing;
using Istanta.MiddleWare;
using Istanta.Models;
using Istanta.Models_2;
using Istanta.Utility;
using Istanta.Views.SyncFoto;
using Istanta.Views.Tracciati;
using IstantaLib;
using LinqKit;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion.Internal;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Microsoft.Identity.Client;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using System.Buffers.Text;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection.Metadata;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json.Nodes;
using System.Xml;

namespace Istanta.Controllers
{
    class PreparazioneListaResult
    {
        public List<ArticoloInKit> records = new List<ArticoloInKit>();
        //public List<ArticoloInRevisione> records=new List<ArticoloInRevisione>();

        public List<Articoli> archivio_refs = new List<Articoli>();
        public List<ArticoliDescrizioni> archivio_descr_gruppo = new List<ArticoliDescrizioni>();
        public TipoLavorazione tipoLavorazione { get; set; }
        public string? error;
        //I20-1069: in error il messaggio breve, qui la traccia completa.
        public string? dettaglio;
        //I20-1069: l'eccezione da cui viene error, per chi la rilancia senza perderne tipo e riga.
        public Exception? eccezione;
        //I20-1069: i record che non si sono completati (descrizioni, foto, firma), uno per riga:
        //la lista arriva lo stesso, e il Plugin li mostra come avviso.
        public List<string> avvisi = new List<string>();
        //I record che l'esportazione dell'agenzia ha escluso perche' fuori volantino.
        public List<ArticoloInKit> fuoriVolantino = new List<ArticoloInKit>();
    }

    class LoghiBolliPerCorreggo
    {
        public List<LogoBollo> list { get; set; } = new List<LogoBollo>();
        public string error { get; set; } = "";
    }


    public class FicoProcessController : Controller
    {
        private readonly edro21_dbContext ctx;
        private Edro21_DbContext2 ctx2;
        private readonly string extarnalSourcePath;
        private readonly string extarnalLibPath;
        private ExternalSourceClass exClass;
        private readonly string olUrl;
        private readonly string fpUrl;
        private readonly OlympusUserPolicyRequest[] olympusUserPolycy;
        private readonly string secretKey;
        private readonly string contextsPath;
        private readonly string? pathToImport;
        private readonly string connString;
        private readonly HttpClient httpClient;
        private readonly IOptions<PathExternal> optionExternalLib;
        private readonly IMemoryCache _cache;
        private readonly IOptions<FicoConfig> ficoConf;
        //private readonly IOptions<SyncOptions> syncOptions;
        private readonly IConfiguration config;
        private readonly IHttpClientFactory httpClientFactory;
        private readonly IDbContextFactory<edro21_dbContext> _dbContextFactory;
        private readonly IOptions<AuthADOptions> _authAD_options;
        private readonly IOptions<PathOperationImport> _option_import;

        private HttpContext? httpContextInRent = null;
        public HttpContext HttpContextInRent
        {
            set { httpContextInRent = value; }
        }
        private readonly IDbContextFactory<Edro21_DbContext2> _dbContextFactory2;
        public FicoProcessController(IConfiguration configuration, IOptions<PathExternal> external_lib, IOptions<FicoConfig> ficoConf, IOptions<PathOperationImport>? option_import, IHttpClientFactory httpClientFactory, IMemoryCache? memoryCache, IDbContextFactory<edro21_dbContext> dbContextFactory, IOptions<AuthADOptions> authAD_options, IDbContextFactory<Edro21_DbContext2> dbContextFactory2 = null)
        {
            this._dbContextFactory2 = dbContextFactory2;
            connString = configuration.GetConnectionString("IstandaConnectionDb")!;
            this._dbContextFactory = dbContextFactory;
            this.ctx = this._dbContextFactory.CreateDbContext();//new edro21_dbContext(connString);
            this.ctx2 = this._dbContextFactory2.CreateDbContext();

            this.config = configuration;

            this.extarnalSourcePath = external_lib.Value.pathSource;
            this.extarnalLibPath = external_lib.Value.pathLib;
            this.optionExternalLib = external_lib;
            this._authAD_options = authAD_options;
            this._option_import = option_import;

            exClass = new ExternalSourceClass(this.extarnalSourcePath);
            olUrl = ficoConf.Value.olympusServerUrl;
            fpUrl = ficoConf.Value.fpServerUrl;
            olympusUserPolycy = ficoConf.Value.userDataPolicy!;
            secretKey = ficoConf.Value.secretKey;
            contextsPath = ficoConf.Value.contextsPath;
            if (option_import != null)
                pathToImport = option_import.Value.path;

            this.httpClientFactory = httpClientFactory;
            httpClient = httpClientFactory.CreateClient();

            this._cache = memoryCache!;
            this.ficoConf = ficoConf;
            //this.syncOptions = syncOptions;

        }
        public IActionResult Index()
        {
            return View();
        }

        public List<int> getTracciatiFromIdkitLavorazione(int idKitLavorazione)
        {
            try
            {
                var promoLavorazione = this.ctx2.PromoLavorazionis.Where(f => f.Id == idKitLavorazione).FirstOrDefault();
                if (promoLavorazione == null)
                {
                    throw new Exception("Promo lavorazione non trovata");
                }

                var promo = this.ctx2.Promos.Where(f => f.guidID == promoLavorazione.GuidPromo).FirstOrDefault();
                if (promo == null)
                {
                    throw new Exception("Promo non trovata");
                }

                var tracciati = this.ctx2.PromoTracciatis
    .Include(t => t.IdPromoNavigation)
    .Where(t => t.IdPromo == promo.Id
             && t.guidCanale == promoLavorazione.GuidCanale
             && t.guidArea == promoLavorazione.GuidArea).Select(s => s.Id).ToList();

                //var tracciato = promo.PromoTracciatis.Where(f => f.guidCanale == promoLavorazione.GuidCanale && f.guidArea == promoLavorazione.GuidArea).FirstOrDefault();

                return tracciati;
            }
            catch (Exception ex)
            {
                ex.ToString();
                return new List<int>();
            }

        }


        private async Task<FICOAccessLevel> getAccesslevel()
        {
            string session = SessionIstantaObject.GetSession(HttpContext != null ? HttpContext! : httpContextInRent!);

            if (session != "no session")
            {
                Int16 id_utente = Convert.ToInt16(session);
                var utente = await this.ctx.Utentis.FindAsync(id_utente);
                //if (utente!.Stato == (Byte)statoUtente.FicoGuestAttivo || utente.Stato == (Byte)statoUtente.FicoGuestDisttivo)
                //{
                //    return FICOAccessLevel.guestFico;
                //}
                //else
                //{
                return FICOAccessLevel.adminLocal;
                //}
            }
            else
            {
                return FICOAccessLevel.noSession;
            }
        }


        #region Source & Context Forms 

        [HttpGet]
        [Route("FicoProcess/getFormContext/{type}")]
        public async Task<IActionResult> getFormContext(Byte type)
        {
            FicoContextResult bRes = new FicoContextResult();

            FICOContexts tipoContesto = (FICOContexts)Enum.Parse(typeof(FICOContexts), type.ToString());
            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {

                //La chiamata arriva da circuito FICO.
                //Esego l'azione

                try
                {
                    //Genero codice random
                    Random rnd = new Random(9999999);

                    string pathFile = contextsPath + tipoContesto.ToString() + ".json";
                    if (tipoContesto == FICOContexts.nuovaLavorazione)
                        pathFile = $"{this.extarnalSourcePath}/ficoContext/{tipoContesto.ToString()}.json";

                    if (!System.IO.File.Exists(pathFile))
                    {
                        bRes.error = $"{pathFile} - File non trovato!";
                        bRes.esito = false;
                        return BadRequest(bRes);
                    }

                    bRes.content = System.IO.File.ReadAllText(pathFile);
                    bRes.esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }


            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        [HttpGet]
        [Route("FicoProcess/getSchemasContext")]
        public async Task<IActionResult> getSchemasContext()
        {
            FicoContextSchemeResult bRes = new FicoContextSchemeResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {


                //La chiamata arriva da circuito FICO.
                //Esego l'azione

                try
                {

                    bRes.schemi = new List<FicoContextScheme>();



                    //Aggiungo il contesto di Promo
                    OkObjectResult iaction_ctxPromo = (OkObjectResult)await getFormContext((Byte)FICOContexts.nuovaLavorazione);
                    FicoContextResult ctxPromo = (FicoContextResult)iaction_ctxPromo.Value!;
                    List<FicoContextSchemeField> jAr = JsonConvert.DeserializeObject<List<FicoContextSchemeField>>(ctxPromo.content)!;

                    bRes.schemi.Add(new FicoContextScheme() { titolo = "Promo", ficoContextFields = jAr });

                    //Aggiungo il contesto di Tracciato
                    OkObjectResult iaction_ctxTracciato = (OkObjectResult)await getFormContext((Byte)FICOContexts.importInLavorazione);
                    FicoContextResult ctxTracciato = (FicoContextResult)iaction_ctxTracciato.Value!;
                    List<FicoContextSchemeField> jAr2 = JsonConvert.DeserializeObject<List<FicoContextSchemeField>>(ctxTracciato.content)!;

                    bRes.schemi.Add(new FicoContextScheme() { titolo = "Tracciato", ficoContextFields = jAr2.Where(f => f.nome_field != "idAddestramento" && f.nome_field != "idLabel").ToList() });
                    bRes.esito = true;

                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }


            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        [HttpGet]
        [Route("FicoProcess/getSourceFields/{guidId}")]
        public async Task<IActionResult> getSourceFields_deprecata(string guidId)
        {
            FicoDataSourceResult bRes = new FicoDataSourceResult();


            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                //La chiamata arriva da circuito FICO.
                //Esego l'azione
                try
                {
                    string sourceListStr = await System.IO.File.ReadAllTextAsync(contextsPath + "sourceImportInLavorazione.json");
                    List<FicoDataSourcePacket> sourceList = JsonConvert.DeserializeObject<List<FicoDataSourcePacket>>(sourceListStr)!;
                    foreach (FicoDataSourcePacket source in sourceList)
                    {
                        if (source.idField == "idLabel")
                        {
                            ExternalSourceClass exClass2 = new ExternalSourceClass(this.extarnalSourcePath);
                            DbLabels db = exClass2.getLabels();
                            source.content = db.source.Select(s => new FicoDataSourceItem { titolo = s.Nome, valore = s.Codice.ToString() }).ToList();

                            List<int> tracciati = await this.ctx2.PromoTracciatis.Include(i => i.IdPromoNavigation).Where(p => p.IdPromoNavigation.guidID == guidId).Select(s => s.Id).ToListAsync();
                            var etichetteCaricate = await this.ctx2.PromoTracciatiRecords.Where(tr => tracciati.Contains(tr.IdTracciato)).GroupBy(g => g.Label).Select(s => s.Key).ToListAsync();



                            List<FicoDataSourceItem> etichetteNonPresenti = etichetteCaricate
                            .Where(etichetta => !source.content!.Any(a => a.valore == etichetta))
                            .Select(etichetta => new FicoDataSourceItem() { titolo = etichetta, valore = etichetta }).ToList();

                            if (etichetteNonPresenti.Count > 0)
                                source.content!.AddRange(etichetteNonPresenti);

                            source.content.Add(new FicoDataSourceItem() { titolo = "Scegli label personalizzata", valore = "lblpers" });


                        }
                        else if (source.idField == "idAddestramento")
                        {
                            source.content = await this.ctx2.AddestramentoExcels.Select(s => new FicoDataSourceItem()
                            {
                                valore = s.Id.ToString(),
                                titolo = s.Titolo
                            }).ToListAsync();


                        }
                        else if (source.idField == "guidIdArea")
                        {
                            //TASK-2a519749: le aree maschera (proxy) non si scelgono da qui.
                            source.content = KitMaschera.SenzaMaschere(SingletonConfiguration.DBACPV!.aree).Select(s => new FicoDataSourceItem()
                            {
                                titolo = s.sigla,
                                valore = s.guidID
                            }).ToList();
                        }
                        else if (source.idField == "guidIdCanale")
                        {
                            //TASK-2a519749: i canali maschera (proxy) non si scelgono da qui.
                            source.content = KitMaschera.SenzaMaschere(SingletonConfiguration.DBACPV!.canali).Select(s => new FicoDataSourceItem()
                            {
                                titolo = s.sigla,
                                valore = s.guidID
                            }).ToList();
                        }
                        else
                        {
                            //Prendo direttamente la definizione di content specificato nel json
                        }

                        bRes.list.Add(source);

                    }

                    bRes.esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }
            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }
        [HttpGet]
        [Route("FicoProcess/getSourceFields/{guidId}/{scope}")]
        public async Task<IActionResult> getSourceFields(string guidId, string scope)
        {
            FicoDataSourceResult bRes = new FicoDataSourceResult();


            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                //La chiamata arriva da circuito FICO.
                //Esego l'azione
                try
                {
                    string sourceListStr = await System.IO.File.ReadAllTextAsync(contextsPath + "source" + scope + ".json");
                    List<FicoDataSourcePacket> sourceList = JsonConvert.DeserializeObject<List<FicoDataSourcePacket>>(sourceListStr)!;
                    foreach (FicoDataSourcePacket source in sourceList)
                    {
                        if (source.binding == "labels")
                        {
                            ExternalSourceClass exClass2 = new ExternalSourceClass(this.extarnalSourcePath);
                            DbLabels db = exClass2.getLabels();
                            source.content = db.source.Select(s => new FicoDataSourceItem { titolo = s.Nome, valore = s.Codice.ToString() }).ToList();

                            List<int> tracciati = await this.ctx2.PromoTracciatis.Include(i => i.IdPromoNavigation).Where(p => p.IdPromoNavigation.guidID == guidId).Select(s => s.Id).ToListAsync();
                            var etichetteCaricate = await this.ctx2.PromoTracciatiRecords.Where(tr => tracciati.Contains(tr.IdTracciato)).GroupBy(g => g.Label).Select(s => s.Key).ToListAsync();



                            List<FicoDataSourceItem> etichetteNonPresenti = etichetteCaricate
                            .Where(etichetta => !source.content!.Any(a => a.valore == etichetta))
                            .Select(etichetta => new FicoDataSourceItem() { titolo = etichetta, valore = etichetta }).ToList();

                            if (etichetteNonPresenti.Count > 0)
                                source.content!.AddRange(etichetteNonPresenti);

                            source.content.Add(new FicoDataSourceItem() { titolo = "Scegli label personalizzata", valore = "lblpers" });


                        }
                        else if (source.binding == "addestramenti")
                        {
                            source.content = await this.ctx2.AddestramentoExcels.Select(s => new FicoDataSourceItem()
                            {
                                valore = s.Id.ToString(),
                                titolo = s.Titolo
                            }).ToListAsync();


                        }
                        else if (source.binding == "aree")
                        {
                            //TASK-2a519749: le aree maschera (proxy) non si scelgono da qui.
                            source.content = KitMaschera.SenzaMaschere(SingletonConfiguration.DBACPV!.aree).Select(s => new FicoDataSourceItem()
                            {
                                titolo = s.sigla,
                                valore = s.guidID
                            }).ToList();
                        }
                        else if (source.binding == "canali")
                        {
                            //TASK-2a519749: i canali maschera (proxy) non si scelgono da qui.
                            source.content = KitMaschera.SenzaMaschere(SingletonConfiguration.DBACPV!.canali).Select(s => new FicoDataSourceItem()
                            {
                                titolo = s.sigla,
                                valore = s.guidID
                            }).ToList();
                        }
                        else
                        {
                            //Prendo direttamente la definizione di content specificato nel json
                        }

                        bRes.list.Add(source);

                    }

                    bRes.esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }
            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        #endregion

        #region Promo process

        [HttpGet]
        [Route("FicoProcess/getCombinazioniLavorazioneByPromo/{guidId}")]
        public async Task<IActionResult> getCombinazioniLavorazioneByPromo(string guidId)
        {
            FicoCombinazioniLavorazioneResponse bRes = new FicoCombinazioniLavorazioneResponse();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {


                //La chiamata arriva da circuito FICO.
                //Esego l'azione
                try
                {
                    Promo? pItem = this.ctx2.Promos.Include(in1 => in1.PromoTracciatis).FirstOrDefault(p => p.guidID == guidId);
                    if (pItem == null)
                    {
                        throw new Exception($"Promo non trovata con la guid {guidId}");
                    }

                    bRes.lista = new List<FicoCombinazioniLavorazione>();

                    foreach (var tItem in pItem.PromoTracciatis)
                    {
                        string guidArea = tItem.guidArea!;
                        string guidCanale = tItem.guidCanale!;
                        string tracciatoContext = tItem.Context!;

                        List<FicoContextField> _listaContext = new List<FicoContextField>();

                        if (tracciatoContext != null)
                        {
                            _listaContext = JsonConvert.DeserializeObject<List<FicoContextField>>(tracciatoContext)!;
                        }


                        bRes.lista.Add(new FicoCombinazioniLavorazione()
                        {
                            guidIdArea = guidArea,
                            guidIdCanale = guidCanale,
                            tracciatoContext = _listaContext
                        });

                        bRes.esito = true;

                    }


                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                }


            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        [HttpGet]
        [Route("FicoProcess/getLabels")]
        public async Task<IActionResult> getLabels()
        {
            // La classe di risposta e' cambiata da quando questo metodo era stato
            // commentato: oggi FicoDataSourceResult contiene una lista di packet,
            // mentre il chiamante si aspetta content/esito in cima. Il packet li ha.
            FicoDataSourcePacket bRes = new FicoDataSourcePacket();

            bRes.idField = "idLabel";
            bRes.visible = true;


            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {


                //La chiamata arriva da circuito FICO.
                //Esego l'azione
                try
                {
                    ExternalSourceClass exClass = new ExternalSourceClass(this.extarnalSourcePath);
                    DbLabels db = exClass.getLabels();                      
                    bRes.content = db.source.Select(s => new FicoDataSourceItem { titolo = s.Nome, valore = s.Codice.ToString() }).ToList();
                    bRes.esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }




            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        [HttpGet]
        [Route("FicoProcess/getAddestramenti/{all}")]
        public async Task<IActionResult> getAddestramenti(bool all)
        {
            FicoSchemaAddestramentoResult bRes_forKit = new FicoSchemaAddestramentoResult();
            FicoDataSourceResult bRes = new FicoDataSourceResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {

                try
                {

                    //if (all)
                    //{
                    bRes_forKit = new FicoSchemaAddestramentoResult();
                    bRes_forKit.content = new List<FicoSchemaAddestramento>();

                    List<AddestramentoExcel> lista_addestr = this.ctx2.AddestramentoExcels.Include(inc => inc.SchemaCampiExcels).ToList();

                    foreach (AddestramentoExcel addestr in lista_addestr)
                    {
                        bRes_forKit.content.Add(new FicoSchemaAddestramento()
                        {
                            Id = addestr.Id,
                            Nome = addestr.Titolo,
                            fields = addestr.SchemaCampiExcels.Select(s => new FicoSchemaAddestramentoField()
                            {
                                IdCampo = s.Id,
                                IdAddestramento = s.IdAddestramento,
                                NomeColonnaOriginale = s.NomeColonnaOriginale,
                                NomeColonna = s.NomeColonna,
                                NomeVisualizzato = s.NomeVisualizzato,
                                Indice = s.Indice
                            }).ToList()
                        });
                    }

                    FICOContexts tipoContesto = (FICOContexts)Enum.Parse(typeof(FICOContexts), FICOContexts.nuovaLavorazione.ToString());
                    string contentNuovaLavContext = System.IO.File.ReadAllText(contextsPath + tipoContesto.ToString() + ".json");
                    List<FicoContextField> _fcf_NuovaLav = JsonConvert.DeserializeObject<List<FicoContextField>>(contentNuovaLavContext)!;

                    tipoContesto = (FICOContexts)Enum.Parse(typeof(FICOContexts), FICOContexts.importInLavorazione.ToString());
                    string contentImpTracContext = System.IO.File.ReadAllText(contextsPath + tipoContesto.ToString() + ".json");
                    List<FicoContextField> _fcf_ImpTrac = JsonConvert.DeserializeObject<List<FicoContextField>>(contentImpTracContext)!;


                    //Aggiungo a tutti gli addestramenti trovati forzatamente il campo allEtichette per permettere la query anche sulle etichette
                    foreach (FicoSchemaAddestramento addestr in bRes_forKit.content)
                    {
                        addestr.fields.Add(new FicoSchemaAddestramentoField()
                        {
                            IdCampo = 0,
                            IdAddestramento = (int)addestr.Id,
                            NomeColonnaOriginale = "allEtichette",
                            NomeColonna = "allEtichette",
                            NomeVisualizzato = "Etichette",
                            Indice = 0
                        });

                        foreach (FicoContextField fcf in _fcf_NuovaLav)
                        {

                            addestr.fields.Add(new FicoSchemaAddestramentoField()
                            {
                                IdCampo = 0,
                                IdAddestramento = (int)addestr.Id,
                                NomeColonnaOriginale = $"Context.Promo.{fcf.nome_field}",
                                NomeColonna = $"Context.Promo.{fcf.nome_field}",
                                NomeVisualizzato = $"{fcf.nome_field} di Contesto promo",
                                Indice = 0
                            });

                        }
                        foreach (FicoContextField fcf in _fcf_ImpTrac)
                        {
                            addestr.fields.Add(new FicoSchemaAddestramentoField()
                            {
                                IdCampo = 0,
                                IdAddestramento = (int)addestr.Id,
                                NomeColonnaOriginale = $"Context.Tracciato.{fcf.nome_field}",
                                NomeColonna = $"Context.Tracciato.{fcf.nome_field}",
                                NomeVisualizzato = $"{fcf.nome_field} di Contesto tracciato",
                                Indice = 0
                            });

                        }

                    }


                    bRes_forKit.esito = true;

                    return Ok(bRes_forKit);


                    //}
                    //else
                    //{
                    //    bRes.content = new List<FicoDataSourceItem>();
                    //    bRes.content = this.ctx2.AddestramentoExcels.Select(s => new FicoDataSourceItem()
                    //    {
                    //        valore = s.Id.ToString(),
                    //        titolo = s.Titolo
                    //    }).ToList();
                    //    bRes.esito = true;

                    //    return Ok(bRes);
                    //}

                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }

            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }

        }

        [HttpGet]
        [Route("FicoProcess/getFormati")]
        public async Task<IActionResult> getFormati()
        {
            FicoFormatoResult bRes = new FicoFormatoResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {

                    bRes.content = SingletonConfiguration.DBFORMATI!.source;
                    bRes.esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }

            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        [HttpPut]
        [Route("FicoProcess/salvaFormato")]
        public async Task<IActionResult> salvaFormato([FromBody] Formato obj)
        {
            BoolResult bRes = new BoolResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {


                try
                {
                    bRes.Esito = salvaFormatoAction(obj);
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return BadRequest(bRes);
                }

            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        [HttpPut]
        [Route("FicoProcess/eliminaFormato/{idFormato}")]
        public async Task<IActionResult> eliminaFormato(string idFormato)
        {
            BoolResult bRes = new BoolResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {

                try
                {
                    bRes.Esito = eliminaFormatoAction(idFormato);
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return BadRequest(bRes);
                }
            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        private bool salvaFormatoAction(Formato obj)
        {
            DbFormati? db = SingletonConfiguration.DBFORMATI;// exClass.getFormati();
            db!.SetExternalPath(this.extarnalSourcePath);
            Formato? fItem = db.source.Where(f => f.guidID == obj.guidID).FirstOrDefault();
            if (fItem != null)
            {

                fItem.descrizione = obj.descrizione;
                fItem.codice = obj.codice;
                fItem.titolo = obj.titolo;
                fItem.tipo = obj.tipo;
            }
            else
            {
                db.source.Add(obj);
            }

            db.SaveChanges();

            return true;
        }

        private bool eliminaFormatoAction(string idFormato)
        {
            DbFormati? db = SingletonConfiguration.DBFORMATI;// exClass.getFormati();
            db!.SetExternalPath(this.extarnalSourcePath);
            Formato? fItem = db.source.Where(f => f.guidID == idFormato).FirstOrDefault();
            if (fItem != null)
            {
                if (this.ctx2.PromoLavorazionis.Where(p => p.GuidFormato == idFormato).Count() > 0)
                    throw new Exception("Impossibile eliminare il formato, esistono lavorazioni che lo utilizzano");

                db.source.Remove(fItem);
            }
            else
            {
                throw new Exception("Formato non trovato");
            }

            db.SaveChanges();

            return true;
        }


        [HttpPut]
        [Route("FicoProcess/inizioNuovaLavorazione")]
        public async Task<IActionResult> inizioNuovaLavorazione([FromBody] FICOInizioLavorazioneObject obj)
        {
            BoolResult bRes = new BoolResult();


            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {


                //La chiamata arriva da circuito FICO.
                //Esego l'azione

                try
                {
                    Promo p = new Promo();
                    p.guidID = obj.guid_id;
                    p.DataScadenza = DateTime.Parse(obj.dataScadenza!);
                    p.ValiditaDal = DateTime.Parse(obj.validitaDal!);
                    p.ValiditaAl = DateTime.Parse(obj.validitaAl!);
                    p.NomePromo = obj.nomePromo!;
                    p.Stato = (Byte)StatoPromo.Aperta;
                    p.Context = JsonConvert.SerializeObject(obj.context);

                    p.DataRegistrazione = DateTime.Now;

                    this.ctx2.Promos.Add(p);
                    this.ctx2.SaveChanges();

                    bRes.Esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return BadRequest(bRes);
                }


            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);


        }

        [HttpPut]
        [Route("FicoProcess/aggiornaPromo")]
        public async Task<IActionResult> aggiornaPromo([FromBody] FICOInizioLavorazioneObject obj)
        {
            BoolResult bRes = new BoolResult();


            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {


                //La chiamata arriva da circuito FICO.
                //Esego l'azione

                try
                {

                    Promo? p = this.ctx2.Promos.FirstOrDefault(p => p.guidID == obj.guid_id);

                    if (p == null)
                        throw new Exception("promo_not_found");


                    p.DataScadenza = DateTime.Parse(obj.dataScadenza!);
                    p.ValiditaDal = DateTime.Parse(obj.validitaDal!);
                    p.ValiditaAl = DateTime.Parse(obj.validitaAl!);
                    p.NomePromo = obj.nomePromo!;
                    if (obj.context == null)
                        obj.context = new List<FicoContextField>();

                    string ctx_serialized = JsonConvert.SerializeObject(obj.context);
                    bool ctxCambiato = (p.Context != ctx_serialized);
                    p.Context = ctx_serialized;

                    if (ctxCambiato)
                    {
                        //Dobbiamo aggiornare tutti i ctx promo di tutti i record tracciato di tutti i tracciati
                        foreach (PromoTracciatiRecord ptr in this.ctx2.PromoTracciatiRecords
                            .Include(i2 => i2.IdTracciatoNavigation)
                            .ThenInclude(i3 => i3.IdPromoNavigation)
                            .Where(r => r.IdTracciatoNavigation.IdPromoNavigation.guidID == obj.guid_id))
                        {
                            var objMeta = Utility.Main.getJsonObject(ptr.Dato);
                            objMeta[GLOBAL_VARIABLES.keyContextPromo] = JsonConvert.DeserializeObject<List<FicoContextField>>(ctx_serialized)!;
                            ptr.Dato = JsonConvert.SerializeObject(objMeta);
                        }
                        await this.ctx2.SaveChangesAsync();

                    }


                    this.ctx2.SaveChanges();

                    bRes.Esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return Ok(bRes);
                }


            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);


        }

        [HttpDelete]
        [Route("FicoProcess/eliminaPromo/{guidPromo}/{eliminazioneTotale}")]
        public async Task<IActionResult> eliminaPromo(string guidPromo, bool eliminazioneTotale)
        {
            BoolResult bRes = new BoolResult();


            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {


                //La chiamata arriva da circuito FICO.
                //Esego l'azione

                try
                {

                    Promo? p = this.ctx2.Promos.FirstOrDefault(p => p.guidID == guidPromo);

                    if (p == null)
                        throw new Exception("promo_not_found");


                    if (eliminazioneTotale)
                    {
                        if (this.ctx2.PromoImportazionis.Count(c => c.IdPromo == p.Id) > 0)
                            throw new Exception("importazioni_esistenti_per_questa_promo");

                        if (this.ctx2.PromoTracciatis.Count(c => c.IdPromo == p.Id) > 0)
                            throw new Exception("tracciati_esistenti_per_questa_promo");

                        if (this.ctx2.PromoLavorazionis.Count(c => c.GuidPromo == p.guidID) > 0)
                            throw new Exception("lavorazioni_esistenti_per_questa_promo");

                        this.ctx2.Promos.Remove(p);
                    }
                    else
                    {
                        p.Stato = (Byte)StatoPromo.Eliminata;
                    }

                    this.ctx2.SaveChanges();

                    bRes.Esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return Ok(bRes);
                }


            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        [HttpGet]
        [Route("FicoProcess/restore/{guidPromo}")]
        public async Task<IActionResult> restorePromo(string guidPromo)
        {
            BoolResult bRes = new BoolResult();


            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {


                //La chiamata arriva da circuito FICO.
                //Esego l'azione

                try
                {

                    Promo? p = this.ctx2.Promos.FirstOrDefault(p => p.guidID == guidPromo);

                    if (p == null)
                        throw new Exception("promo_not_found");


                    p.Stato = (Byte)StatoPromo.Aperta;


                    this.ctx2.SaveChanges();

                    bRes.Esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return Ok(bRes);
                }


            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);


        }

        [HttpPost]
        [Route("FicoProcess/uploadTracciato")]
        public async Task<IActionResult> Upload([FromForm] FicoInputImportInLavorazione request)
        {

            BoolResult result = new BoolResult();


            try
            {

                if (request.fileContent != null && request.fileContent.Length > 0)//_f != String.Empty)
                {
                    //Il file è presente                   
                    try
                    {
                        string file_xls = pathToImport + request.fileName;

                        System.IO.FileInfo fi = new FileInfo(file_xls);
                        if (fi.Extension.ToLower() != ".xls" && fi.Extension.ToLower() != ".xlsx")
                        {
                            result.errorCode = ErrorCodes.FormatoIncorretto;
                            result.error = "Formato del file non corretto";
                            return Ok(result);
                        }

                        using (FileStream fs = new FileStream(file_xls, FileMode.Create))
                        {
                            await request.fileContent.CopyToAsync(fs);
                        }

                        Promo? pItem = this.ctx2.Promos.Where(p => p.guidID == request.idPromo).FirstOrDefault();
                        if (pItem == null)
                            throw new Exception("Promo non trovata GUID: " + request.idPromo);

                        //Creo l'importazione
                        PromoImportazioni pImp = new PromoImportazioni();
                        pImp.DataCaricamento = DateTime.Now;
                        pImp.ParamsRequest = request.context;
                        pImp.IdPromo = pItem.Id;
                        pImp.NomeFile = request.fileName!;
                        pImp.guidID = request.guid_id;


                        InputFormTracciato pkg = new InputFormTracciato();
                        pkg.fields = new Dictionary<string, string>();
                        pkg.idPromo = pItem.Id;
                        pkg.filename = request.fileName;

                        JArray oContext = JArray.Parse(request.context!);
                        List<FicoContextField>? context = oContext.ToObject<List<FicoContextField>>();//JsonConvert.DeserializeObject<List<Edro21AreaCanale>>(oTrad.ToString());

                        foreach (FicoContextField _p in context!)
                        {
                            pkg.fields[_p.nome_field] = _p.user_value;
                        }

                        int idAdstr;
                        Int32.TryParse(pkg.getFieldByKey("idAddestramento"), out idAdstr);
                        pImp.IdAddestramento = idAdstr;


                        //Queste chiavi, nonostante siano transitate per necessità, dalprocesso di Upload,
                        //Vanno poi eliminate dopo essere state scrupolosamente conservate, perchè non consentono successivamente l'univocità di contesto quando verranno incrociati con i contesti di KIT

                        string sourceListStr = await System.IO.File.ReadAllTextAsync(contextsPath + "sourceImportInLavorazione.json");
                        List<string> sourceList = JsonConvert.DeserializeObject<List<FicoDataSourcePacket>>(sourceListStr)!.Select(s => s.idField).ToList(); ;

                        context.RemoveAll(r => sourceList.Contains(r.nome_field));



                        this.ctx2.Add(pImp);
                        this.ctx2.SaveChanges();


                        pkg.idImportazione = pImp.Id;


                        //request.file = new string[]{ };
                        OperationRequest op = new OperationRequest();
                        //if ((Byte)request.cmbTipoTracciato == (Byte)TipoImportazione.Vol)
                        op.Command = OperationCommand.ImportazioneVol;
                        //else
                        //op.Command = OperationCommand.ImportazionePoP;

                        //request.files = new string[]{ };//Azzero i files per non far pesare troppo l'oggetto inutilmente quando verrà salvato su db
                        request.fileContent = null;//Azzero i files per non far pesare troppo l'oggetto inutilmente quando verrà salvato su db


                        op.Packet = pkg;
                        op.context = context;

                        op.RichiestaAutorizzazioneUtenteIstantanea = true;

                        //Registro l'operazione, Ottengo così l'ID e preparo la cartella per l'elaborazione
                        OperationsController op_ctrl = new OperationsController(connString, pathToImport!, "", this.extarnalLibPath, this.extarnalSourcePath, this.ficoConf.Value.nomeCliente, this._dbContextFactory, dbContextFactory2: this._dbContextFactory2);
                        var actionResult = await op_ctrl.Add(op);

                        try
                        {
                            OkObjectResult res = (OkObjectResult)actionResult;
                            if (res.Value is Attivitum)
                            {
                                Attivitum obj = (Attivitum)res.Value!;

                                Console.WriteLine($"Attività creata ID : {obj.Id}");

                                pImp.IdAttivita = obj.Id;
                                this.ctx2.SaveChanges();



                                string op_folder = pathToImport + obj.Id.ToString() + System.IO.Path.DirectorySeparatorChar;
                                Directory.CreateDirectory(op_folder);
                                System.IO.File.Move(file_xls, op_folder + request.fileName);

                            }
                            else if (res.Value is BoolResult)
                            {
                                Console.WriteLine($"Operazione creata con errore {result.error}");
                                throw new Exception("Operazione annullata : " + result.error);
                                //BoolResult obj = (BoolResult)res.Value!;
                                //result = obj;
                            }
                            else
                            {

                            }


                        }
                        catch (Exception ex)
                        {
                            result.errorCode = ErrorCodes.Generic;
                            result.error = ex.ToString();
                            result.Esito = false;
                            return Ok(result);
                        }

                        result.Esito = true;

                    }
                    catch (Exception ex)
                    {
                        result.errorCode = ErrorCodes.Generic;
                        result.error = ex.ToString();
                        result.Esito = false;
                        return Ok(result);
                    }


                }
                else
                {
                    result.errorCode = ErrorCodes.FileNotFound;
                    result.error = "File excel non presente";
                    result.Esito = false;
                    return Ok(result);
                }
            }
            catch (Exception exErr)
            {
                return Ok(exErr.ToString());
            }

            return Ok(result);
        }

        [HttpGet]
        [Route("FicoProcess/getStatoImportazione/{guidID}")]
        public async Task<IActionResult> getStatoImportazione(string guidID)
        {
            FicoStatoImportazioneResult bRes = new FicoStatoImportazioneResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {

                //La chiamata arriva da circuito FICO.
                //Esego l'azione

                try
                {
                    PromoImportazioni? impItem = await this.ctx2.PromoImportazionis.Where(p => p.guidID == guidID).FirstOrDefaultAsync();
                    if (impItem != null)
                    {
                        if (impItem.IdAttivita.HasValue)
                        {
                            //Leggo lo stato dell'attività legata a questa importazione
                            Attivitum? attItem = await this.ctx.Attivita.Where(p => p.Id == impItem.IdAttivita.Value).FirstOrDefaultAsync();

                            bRes.stato = (OperationStauts)attItem!.Stato;
                            if (bRes.stato == OperationStauts.TerminataConErrori)
                            {
                                //Leggiamo gli errori
                                this.ctx.AttivitaLogs.Where(p => p.IdAttivita == attItem.Id).ToList().ForEach(p =>
                                {
                                    bRes.error += p.Note + "\n";
                                });
                            }

                            bRes.esito = true;
                        }
                        else
                        {
                            throw new Exception("Nessuna attività si è innescata con l'importazione Guid: " + guidID);
                        }
                    }
                    else
                    {
                        throw new Exception("Importazione non trovata Guid: " + guidID);
                    }
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }


            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        /// Fidelity scarta l'importazione di un tracciato prima di eliminarlo (spec
        /// ciclo-promozione-importazione, "Eliminazione di un tracciato non importato"). Si scarta solo
        /// un'importazione in attesa di conferma o soltanto esaminata (ScartoImportazioneFico): altrimenti
        /// scartata=false con lo stato attuale, e Fidelity non elimina il tracciato.
        [HttpPost]
        [Route("FicoProcess/scartaImportazione/{guidID}")]
        public async Task<IActionResult> scartaImportazione(string guidID)
        {
            FicoScartoImportazioneResult bRes = new FicoScartoImportazioneResult();

            FICOAccessLevel acLevel = await getAccesslevel();
            if (acLevel == FICOAccessLevel.noSession)
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }

            try
            {
                PromoImportazioni? impItem = await this.ctx2.PromoImportazionis.Where(p => p.guidID == guidID).FirstOrDefaultAsync();
                if (impItem == null)
                {
                    throw new Exception("Importazione non trovata Guid: " + guidID);
                }
                if (!impItem.IdAttivita.HasValue)
                {
                    throw new Exception("Nessuna attività si è innescata con l'importazione Guid: " + guidID);
                }

                long idAttivita = impItem.IdAttivita.Value;
                byte[] scartabili = ScartoImportazioneFico.StatiScartabili;
                byte statoScartata = (byte)OperationStauts.Scartata;
                // Un solo UPDATE condizionato sullo stato: se nello stesso momento l'operatore conferma
                // l'importazione, una sola delle due richieste cambia l'attivita'
                await this.ctx.Attivita
                    .Where(a => a.Id == idAttivita && scartabili.Contains(a.Stato))
                    .ExecuteUpdateAsync(s => s.SetProperty(a => a.Stato, statoScartata));

                byte stato = await this.ctx.Attivita.Where(a => a.Id == idAttivita).Select(a => a.Stato).FirstAsync();
                bRes.stato = (OperationStauts)stato;
                bRes.scartata = ScartoImportazioneFico.Scartata(stato);
                bRes.esito = true;
            }
            catch (Exception ex)
            {
                bRes.error = ex.Message;
                bRes.esito = false;
                return BadRequest(bRes);
            }

            return Ok(bRes);
        }


        #endregion

        #region Tipi di Export

        [HttpGet]
        [Route("FicoProcess/getTipiDiExport")]
        public async Task<IActionResult> getTipiDiExport()
        {
            FicoTipiDiExportResult bRes = new FicoTipiDiExportResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {
                    bRes.content = SingletonConfiguration.DBTipiDiExport!.source;
                    bRes.esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }
            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        [HttpPut]
        [Route("FicoProcess/salvaTipoDiExport")]
        public async Task<IActionResult> salvaTipoDiExport([FromBody] TipoDiExport obj)
        {
            BoolResult bRes = new BoolResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {

                //La chiamata arriva da circuito FICO.
                //Esego l'azione

                try
                {
                    bRes.Esito = salvaTipoDiExportAction(obj);
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return BadRequest(bRes);
                }
            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        [HttpPut]
        [Route("FicoProcess/eliminaTipoDiExport/{guidId}")]
        public async Task<IActionResult> eliminaTipoDiExport(string guidId)
        {
            BoolResult bRes = new BoolResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {
                    eliminaTipoDiExportAction(guidId);
                    bRes.Esito = true;
                    return Ok(bRes);
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return BadRequest(bRes);
                }
            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }


        private bool salvaTipoDiExportAction(TipoDiExport obj)
        {
            DbTipoDiExport? dbTE = SingletonConfiguration.DBTipiDiExport;
            TipoDiExport? fItem = dbTE!.source.Where(f => f.guidID == obj.guidID).FirstOrDefault();
            if (fItem != null)
            {
                fItem.codice = obj.codice;
                fItem.titolo = obj.titolo;
                fItem.modalita = obj.modalita;
                fItem.guidIdNamingConvention = obj.guidIdNamingConvention;
                fItem.filtro = obj.filtro;
            }
            else
            {
                dbTE.source.Add(obj);
            }

            dbTE.SaveChanges();

            return true;
        }

        private bool eliminaTipoDiExportAction(string guidId)
        {
            DbTipoDiExport? db = SingletonConfiguration.DBTipiDiExport;// exClass.getFormati();
            db!.SetExternalPath(this.extarnalSourcePath);
            TipoDiExport? fItem = db!.source.Where(f => f.guidID == guidId).FirstOrDefault();
            if (fItem != null)
            {
                db.source.Remove(fItem);
            }
            else
            {
                throw new Exception("Tipo di export non trovato");
            }


            db.SaveChanges();

            return true;
        }

        #endregion

        #region NamingConvention
        [HttpGet]
        [Route("FicoProcess/getAllNamingConventionComponents")]
        public async Task<IActionResult> getAllNamingConventionComponents(string guid)
        {
            FicoNamingConventionResult bRes = new FicoNamingConventionResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {

                //if (acLevel == FICOAccessLevel.guestFico)
                //{
                try
                {
                    bRes.content = SingletonConfiguration.DBNamingConvention!.components;// jArr.ToObject<List<FicoNamingConventionField>>();
                    bRes.esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.ToString();
                    bRes.esito = false;
                    return BadRequest(bRes);
                }
                //}
            }

            return Ok(bRes);
        }

        [HttpPut]
        [Route("FicoProcess/salvaNamingConvention")]
        public async Task<IActionResult> salvaNamingConvention([FromBody] FicoNamingConventionCombinazione obj)
        {
            BoolResult bRes = new BoolResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            Console.WriteLine(">> salvaNamingConvention");
            if (acLevel != FICOAccessLevel.noSession)
            {
                Console.WriteLine($">> {acLevel}");

                try
                {
                    Console.WriteLine($">> salvo...");
                    Console.WriteLine($">> " + JsonConvert.SerializeObject(obj));
                    bRes.Esito = salvaNamingConventionAction(obj);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($">> " + ex.ToString());
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return BadRequest(bRes);
                }

            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        [HttpPut]
        [Route("FicoProcess/eliminaNamingConvention/{guidId}")]
        public async Task<IActionResult> eliminaNamingConvention(string guidId)
        {
            BoolResult bRes = new BoolResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {

                try
                {
                    eliminaNamingConventionAction(guidId);
                    bRes.Esito = true;
                    return Ok(bRes);
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return BadRequest(bRes);
                }

            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }

        private bool eliminaNamingConventionAction(string guidId)
        {
            DbNamingConvention? db = SingletonConfiguration.DBNamingConvention;
            FicoNamingConventionCombinazione? fItem = db!.combinazioni.Where(f => f.guidId == guidId).FirstOrDefault();
            if (fItem != null)
            {
                //Controllo se è impiegato in qualche tipo di export
                if (SingletonConfiguration.DBTipiDiExport!.source.Where(te => te.guidIdNamingConvention == guidId).Count() > 0)
                    throw new Exception("impiegata_in_tipo_export");

                db.combinazioni.Remove(fItem);
            }
            else
            {
                throw new Exception("Naming convention non trovata");
            }


            db.SaveChanges();

            return true;
        }

        private bool salvaNamingConventionAction(FicoNamingConventionCombinazione obj)
        {
            DbNamingConvention? db = SingletonConfiguration.DBNamingConvention;
            FicoNamingConventionCombinazione? ncItem = db!.combinazioni.Where(f => f.guidId == obj.guidId).FirstOrDefault();
            if (ncItem != null)
            {
                ncItem.combinazione = obj.combinazione;
            }
            else
            {
                db.combinazioni.Add(obj);
            }

            db.SaveChanges();

            return true;
        }

        #endregion

        #region Matrice di produzione

        [HttpGet]
        [Route("FicoProcess/getSchemaAddestramentoById/{id}")]
        public async Task<IActionResult> getSchemaAddestramentoById(int id)
        {
            FicoSchemaAddestramentoFieldResult bRes = new FicoSchemaAddestramentoFieldResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {
                    AddestramentoExcel? addestr = this.ctx2.AddestramentoExcels.Include(i1 => i1.SchemaCampiExcels).FirstOrDefault(f => f.Id == id);
                    if (addestr == null)
                    {
                        bRes.error = "Addestramento non trovato";
                        bRes.esito = false;
                        return NotFound(bRes);
                    }



                    bRes.content = addestr.SchemaCampiExcels.Select(s => new FicoSchemaAddestramentoField()
                    {
                        IdCampo = s.Id,
                        IdAddestramento = s.IdAddestramento,
                        NomeColonnaOriginale = s.NomeColonnaOriginale,
                        NomeColonna = s.NomeColonna,
                        NomeVisualizzato = s.NomeVisualizzato,
                        Indice = s.Indice
                    }).ToList();
                    bRes.esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }
            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }


        [HttpGet]
        [Route("FicoProcess/getAllDeclinazioniKit")]
        public async Task<IActionResult> getAllDeclinazioniKit(string guid)
        {
            FicoDeclinazioneKitResult bRes = new FicoDeclinazioneKitResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {

                //if (acLevel == FICOAccessLevel.guestFico)
                //{
                try
                {
                    //JArray jArr = JsonConvert.DeserializeObject<JArray>(System.IO.File.ReadAllText(extarnalSourcePath + "\\SourceDeclinazioniKit.json"));
                    bRes.content = SingletonConfiguration.DbDeclinazioniKit!.source; // jArr.ToObject<List<FicoDeclinazioneKit>>();
                    bRes.esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.ToString();
                    bRes.esito = false;
                    return BadRequest(bRes);
                }
                //}
            }

            return Ok(bRes);
        }

        //Chiamata effettuata da InDsign per cercare i KIT in base al filtro
        [HttpGet]
        [Route("FicoProcess/getCombinazioniByPromo/{guidPromo}/{guidFormato}/{guidCanale}/{guidArea}")]
        public async Task<IActionResult> getCombinazioniByPromo(string guidPromo, string guidFormato, string guidCanale, string guidArea)
        {
            FicoCombinazioneKitLocaleResult result = new FicoCombinazioneKitLocaleResult();
            result.esito = false;

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {
                    //La chiamata è fatta localmente
                    Int16 session = Int16.Parse(SessionIstantaObject.GetSession(HttpContext != null ? HttpContext! : httpContextInRent!));
                    Utenti? me = this.ctx.Utentis.Where(w => w.Id == session).FirstOrDefault();
                    FICOLoginResponse loginFico = await FICOMiddleware.login(olUrl, me!, secretKey, olympusUserPolycy, this.ctx, httpClient);
                    if (loginFico.esito)
                    {
                        result.records = new List<PromoLavorazioni>();

                        string? contextPromo = this.ctx2.Promos.Where(p => p.guidID == guidPromo).Select(s => s.Context).FirstOrDefault();
                        List<FicoContextField> listContext = JsonConvert.DeserializeObject<List<FicoContextField>>(contextPromo!)!;

                        Console.WriteLine($"Richiesta combinazioni con context promo: {contextPromo}");
                        FicoCombinazioneKitRequest req = new FicoCombinazioneKitRequest() { idPromo = guidPromo, idFormato = guidFormato != "0" ? guidFormato : "", idCanale = guidCanale != "0" ? guidCanale : "", idArea = guidArea != "0" ? guidArea : "", promoContext = listContext, lettura = true };

                        //Se la combinazione è già inclusa nella chiamata (E DEVE ESSERE INCLUSA), allora evito di recuperarla
                        var contentParam = new StringContent(JsonConvert.SerializeObject(req), Encoding.UTF8, "application/json");

                        //FicoCombinazioniKitResponse resultFP = await doActionGetCombinazioniOnFP(loginFico.publicKey, "getKitByPromo", contentParam);

                        FicoRuntimeKitResponse resultFP = new FicoRuntimeKitResponse();

                        httpClient.DefaultRequestHeaders.Clear();
                        httpClient.DefaultRequestHeaders.Add("Authorization", "Bearer " + loginFico.publicKey);
                        //HttpClient hCli = new HttpClient();
                        //hCli.DefaultRequestHeaders.Add("Authorization", "Bearer " + pubKey);

                        string url = $"{fpUrl}/getKitByPromo";
                        var response = await httpClient.PutAsync(url, contentParam);
                        //var response = await hCli.PutAsync(url, content);

                        if (response.IsSuccessStatusCode)
                        {

                            var contentResponse = await response.Content.ReadAsStringAsync();
                            resultFP = JsonConvert.DeserializeObject<FicoRuntimeKitResponse>(contentResponse)!;


                        }
                        else
                        {
                            result.esito = false;
                            result.error = await response.Content.ReadAsStringAsync();
                        }


                        //FP risponde con una lista di kit che vanno spediti ciascuno alla routine di esportazione VOL o POP (questo a seconda del formato)
                        if (resultFP.esito)
                        {
                            if (resultFP.content.Count <= 0)
                            {
                                throw new Exception("Nessuna combinazione trovata su FP");
                            }

                            foreach (FicoRuntimeKit kit in resultFP.content)
                            {
                                //TASK-2a519749: un kit di un design maschera si riconosce dalla maschera e ha la sua
                                //lavorazione (una sola riga). I kit normali proseguono qui sotto come prima.
                                if (KitMaschera.EKitMaschera(kit))
                                {
                                    result.records.Add(lavorazioneKitMaschera(kit, guidPromo));
                                    continue;
                                }

                                //Controllo se esiste già
                                PromoLavorazioni? plItem = this.ctx2.PromoLavorazionis.FirstOrDefault(w =>
                                    w.GuidPromo == guidPromo &&
                                    w.GuidRaccoglitore == kit.guidIdRaccoglitore &&
                                    w.GuidCanale == kit.guidCanale &&
                                    w.GuidArea == kit.guidArea &&
                                    w.GuidFormato == kit.guidFormato
                                );

                                Promo? prItem = this.ctx2.Promos.FirstOrDefault(pr => pr.guidID == guidPromo);
                                string ctxtStr = prItem!.ToStringContext();
                                string newTitolo = $"{prItem.NomePromo} {SingletonConfiguration.DBACPV!.canali.FirstOrDefault(c => c.guidID == kit.guidCanale)!.sigla}/{SingletonConfiguration.DBACPV.aree.FirstOrDefault(c => c.guidID == kit.guidArea)!.sigla}{(ctxtStr == "" ? " " + ctxtStr : "")}";
                                kit.titolo = newTitolo;

                                if (plItem == null)
                                {
                                    plItem = new PromoLavorazioni();
                                    plItem.GuidId = kit.guidId;
                                    plItem.GuidRaccoglitore = kit.guidIdRaccoglitore;
                                    plItem.GuidPromo = guidPromo;
                                    plItem.GuidArea = kit.guidArea;
                                    plItem.GuidCanale = kit.guidCanale;
                                    plItem.GuidFormato = kit.guidFormato;

                                    plItem.RegisterDate = DateTime.Now;
                                    plItem.Stato = (Byte)FICOPromoLavorazioneStato.InLavorazione;



                                    plItem.Meta = JsonConvert.SerializeObject(kit);
                                }
                                else
                                {
                                    kit.titolo = newTitolo;
                                    plItem.Meta = JsonConvert.SerializeObject(kit);
                                }

                                result.records.Add(plItem);


                            }

                            result.esito = true;

                            return Ok(result);

                        }
                        else
                        {
                            result.error = "FP error: " + resultFP.error;
                            return Ok(result);
                        }

                    }
                    else
                    {
                        result.error = "Login fico Failed: " + loginFico.error;
                    }

                }
                catch (Exception ex)
                {
                    result.error = ex.ToString();
                }

            }
            else
            {
                result.error = "No session";
            }

            return Ok(result);
        }

        /// <summary>
        /// TASK-2a519749: la lavorazione di un kit maschera letto da Fidelity. Avviato: la riga con GuidId
        /// l'id del kit maschera (se Istanta non l'ha ancora, una nuova non salvata con canale/area del
        /// pilota: la salva iniziaLavorazioneMaschera). Non avviato: una nuova riga non salvata con l'id
        /// del design e i guid della maschera. Il titolo porta le sigle della maschera.
        /// </summary>
        private PromoLavorazioni lavorazioneKitMaschera(FicoRuntimeKit kit, string guidPromo)
        {
            Promo? prItem = this.ctx2.Promos.FirstOrDefault(pr => pr.guidID == guidPromo);
            kit.titolo = KitMaschera.Titolo(prItem?.NomePromo, prItem?.ToStringContext(), SingletonConfiguration.DBACPV?.canali, SingletonConfiguration.DBACPV?.aree, kit.maschera);

            PromoLavorazioni? plItem = null;
            if (KitMaschera.EAvviato(kit))
            {
                string guidIdKitMaschera = kit.maschera!.guidIdKitMaschera;
                plItem = this.ctx2.PromoLavorazionis.FirstOrDefault(w => w.GuidId == guidIdKitMaschera);
            }

            if (plItem == null)
            {
                plItem = KitMaschera.NuovaRiga(kit, guidPromo, 0, DateTime.Now);
            }
            else
            {
                KitMaschera.AggiornaRiga(plItem, kit);
            }
            return plItem;
        }

        /// <summary>
        /// TASK-2a519749: l'avvio di un kit maschera dal Plugin, con i membri scelti e il pilota. Fidelity
        /// crea il kit maschera e i figli; Istanta crea (o riusa) la lavorazione con GuidId l'id del kit
        /// maschera e canale/area del pilota. Risponde sempre 200: i rifiuti di Fidelity arrivano in error,
        /// con combinazioniMancanti, conflitti o sceltaEsistente quando ci sono.
        /// Il GET iniziaLavorazione dei kit normali resta quello di prima.
        /// </summary>
        [HttpPost]
        [Route("FicoProcess/iniziaLavorazioneMaschera")]
        public async Task<IActionResult> iniziaLavorazioneMaschera([FromBody] FicoIniziaLavorazioneMascheraRequest richiesta)
        {
            FicoCombinazioneKitLocaleResult result = new FicoCombinazioneKitLocaleResult();
            result.esito = false;

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {
                    if (richiesta == null || string.IsNullOrEmpty(richiesta.guidPromo) || string.IsNullOrEmpty(richiesta.idDesign))
                    {
                        result.error = "Richiesta di avvio del kit maschera incompleta: servono guidPromo e idDesign";
                        return Ok(result);
                    }

                    Int16 session = Int16.Parse(SessionIstantaObject.GetSession(HttpContext != null ? HttpContext! : httpContextInRent!));
                    Utenti? me = this.ctx.Utentis.Where(w => w.Id == session).FirstOrDefault();
                    FICOLoginResponse loginFico = await FICOMiddleware.login(olUrl, me!, secretKey, olympusUserPolycy, this.ctx, httpClient);
                    if (loginFico.esito)
                    {
                        result.records = new List<PromoLavorazioni>();

                        FicoCombinazioneKitRequest req = KitMaschera.RichiestaAvvio(richiesta);
                        var contentParam = new StringContent(JsonConvert.SerializeObject(req), Encoding.UTF8, "application/json");

                        httpClient.DefaultRequestHeaders.Clear();
                        httpClient.DefaultRequestHeaders.Add("Authorization", "Bearer " + loginFico.publicKey);

                        string url = $"{fpUrl}/getKitByPromo";
                        var response = await httpClient.PutAsync(url, contentParam);
                        string corpo = await response.Content.ReadAsStringAsync();

                        if (!response.IsSuccessStatusCode)
                        {
                            KitMaschera.LeggiRifiuto(corpo, result);
                            return Ok(result);
                        }

                        FicoRuntimeKitResponse? resultFP = JsonConvert.DeserializeObject<FicoRuntimeKitResponse>(corpo);
                        if (resultFP == null || !resultFP.esito)
                        {
                            KitMaschera.LeggiRifiuto(corpo, result);
                            return Ok(result);
                        }

                        FicoRuntimeKit? kit = resultFP.content?.FirstOrDefault();
                        if (kit == null || !KitMaschera.EAvviato(kit))
                        {
                            result.error = "Fidelity non ha restituito il kit maschera avviato";
                            return Ok(result);
                        }

                        Promo? prItem = this.ctx2.Promos.FirstOrDefault(pr => pr.guidID == richiesta.guidPromo);
                        kit.titolo = KitMaschera.Titolo(prItem?.NomePromo, prItem?.ToStringContext(), SingletonConfiguration.DBACPV?.canali, SingletonConfiguration.DBACPV?.aree, kit.maschera);

                        string guidIdKitMaschera = kit.maschera!.guidIdKitMaschera;
                        PromoLavorazioni? plItem = this.ctx2.PromoLavorazionis.FirstOrDefault(w => w.GuidId == guidIdKitMaschera);
                        if (plItem == null)
                        {
                            plItem = KitMaschera.NuovaRiga(kit, richiesta.guidPromo, session, DateTime.Now);
                            this.ctx2.PromoLavorazionis.Add(plItem);
                        }
                        else
                        {
                            KitMaschera.AggiornaRiga(plItem, kit);
                        }
                        this.ctx2.SaveChanges();

                        result.records.Add(plItem);
                        result.esito = true;
                    }
                    else
                    {
                        result.error = "Login fico Failed: " + loginFico.error;
                    }
                }
                catch (Exception ex)
                {
                    result.error = ex.ToString();
                }
            }
            else
            {
                result.error = "No session";
            }

            return Ok(result);
        }

        /// <summary>
        /// TASK-2a519749: Fidelity ha cambiato il pilota di un kit maschera e lo comunica prima di salvarlo.
        /// La lavorazione con GuidId l'id del kit maschera prende canale/area del nuovo pilota e il suo
        /// kit come Meta; se Istanta non ha la lavorazione risponde esito true senza fare nulla.
        /// </summary>
        [HttpPost]
        [Route("FicoProcess/aggiornaPilota")]
        public async Task<IActionResult> aggiornaPilota([FromBody] FicoAggiornaPilotaRequest richiesta)
        {
            BoolResult bRes = new BoolResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {
                    string? guidIdKitMaschera = richiesta?.guidIdKitMaschera;
                    PromoLavorazioni? plItem = string.IsNullOrEmpty(guidIdKitMaschera)
                        ? null
                        : this.ctx2.PromoLavorazionis.FirstOrDefault(w => w.GuidId == guidIdKitMaschera);

                    if (plItem != null)
                    {
                        KitMaschera.AggiornaPilota(plItem, richiesta!.kit);
                        this.ctx2.SaveChanges();
                    }
                    bRes.Esito = true;
                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.Esito = false;
                    return BadRequest(bRes);
                }
            }
            else
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }

            return Ok(bRes);
        }

        /// <summary>
        /// TASK-4a7463f3: Fidelity ha cambiato i tipi di export di un kit avviato, normale o maschera, e lo
        /// comunica prima di salvarli. Cambiano solo i tipi nel Meta delle righe con quel GuidId; se Istanta
        /// non ha la lavorazione risponde esito true senza fare nulla.
        /// </summary>
        [HttpPost]
        [Route("FicoProcess/aggiornaTipiDiExport")]
        public async Task<IActionResult> aggiornaTipiDiExport([FromBody] FicoAggiornaTipiDiExportRequest richiesta)
        {
            BoolResult bRes = new BoolResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel == FICOAccessLevel.noSession)
            {
                bRes.error = "no_login";
                bRes.Esito = false;
                return Unauthorized(bRes);
            }

            string? errore = TipiDiExportLavorazione.Errore(richiesta);
            if (errore != null)
            {
                bRes.error = errore;
                bRes.Esito = false;
                return BadRequest(bRes);
            }

            try
            {
                List<PromoLavorazioni> righe = this.ctx2.PromoLavorazionis.Where(w => w.GuidId == richiesta.guidIdLavorazione).ToList();
                if (righe.Count > 0)
                {
                    TipiDiExportLavorazione.Aggiorna(righe, richiesta.tipiDiExportInKit!);
                    this.ctx2.SaveChanges();
                }
                bRes.Esito = true;
            }
            catch (Exception ex)
            {
                bRes.error = ex.Message;
                bRes.Esito = false;
                return BadRequest(bRes);
            }

            return Ok(bRes);
        }

        /// <summary>
        /// TASK-4a7463f3: i tipi di export attuali di una lavorazione. Il Plugin li rilegge quando
        /// l'operatore lo chiede, perche' i suoi sono la copia di quando la lavorazione e' iniziata.
        /// </summary>
        [HttpGet]
        [Route("FicoProcess/getTipiDiExportLavorazione/{idLavorazione}")]
        public async Task<IActionResult> getTipiDiExportLavorazione(int idLavorazione)
        {
            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel == FICOAccessLevel.noSession)
            {
                return Unauthorized(new FicoTipiDiExportLavorazioneResult() { error = "no_login" });
            }

            try
            {
                return Ok(TipiDiExportLavorazione.Componi(this.ctx2.PromoLavorazionis.FirstOrDefault(p => p.Id == idLavorazione)));
            }
            catch (Exception ex)
            {
                Console.WriteLine("Errore in getTipiDiExportLavorazione: " + ex.ToString());
                return Ok(new FicoTipiDiExportLavorazioneResult() { error = ex.Message });
            }
        }

        //Questa chiamata avviene da plugin indd per dichiarare inizizata la lavorazione di un kit
        [HttpGet]
        [Route("FicoProcess/iniziaLavorazione/{guidPromo}/{guidId}")]
        public async Task<IActionResult> iniziaLavorazione(string guidPromo, string guidId)
        {
            FicoCombinazioneKitLocaleResult result = new FicoCombinazioneKitLocaleResult();
            result.esito = false;


            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {
                    //La chiamata è fatta localmente
                    Int16 session = Int16.Parse(SessionIstantaObject.GetSession(HttpContext != null ? HttpContext! : httpContextInRent!));
                    Utenti? me = this.ctx.Utentis.Where(w => w.Id == session).FirstOrDefault();
                    FICOLoginResponse loginFico = await FICOMiddleware.login(olUrl, me!, secretKey, olympusUserPolycy, this.ctx, httpClient);
                    if (loginFico.esito)
                    {
                        result.records = new List<PromoLavorazioni>();

                        FicoCombinazioneKitRequest req = new FicoCombinazioneKitRequest() { id = guidId, idPromo = guidPromo, lettura = false };

                        //Se la combinazione è già inclusa nella chiamata (E DEVE ESSERE INCLUSA), allora evito di recuperarla
                        var contentParam = new StringContent(JsonConvert.SerializeObject(req), Encoding.UTF8, "application/json");


                        //FicoCombinazioniKitResponse resultFP = await doActionGetCombinazioniOnFP(loginFico.publicKey, "getKitByPromo", contentParam);

                        FicoRuntimeKitResponse resultFP = new FicoRuntimeKitResponse();

                        httpClient.DefaultRequestHeaders.Clear();
                        httpClient.DefaultRequestHeaders.Add("Authorization", "Bearer " + loginFico.publicKey);
                        //HttpClient hCli = new HttpClient();
                        //hCli.DefaultRequestHeaders.Add("Authorization", "Bearer " + pubKey);

                        string url = $"{fpUrl}/getKitByPromo";
                        var response = await httpClient.PutAsync(url, contentParam);
                        //var response = await hCli.PutAsync(url, content);

                        if (response.IsSuccessStatusCode)
                        {

                            var contentResponse = await response.Content.ReadAsStringAsync();
                            resultFP = JsonConvert.DeserializeObject<FicoRuntimeKitResponse>(contentResponse)!;


                        }
                        else
                        {
                            result.esito = false;
                            result.error = await response.Content.ReadAsStringAsync();
                        }


                        //FP risponde con una lista di kit che vanno spediti ciascuno alla routine di esportazione VOL o POP (questo a seconda del formato)
                        if (resultFP.esito)
                        {


                            FicoRuntimeKit? kit = resultFP.content.FirstOrDefault();
                            if (kit != null)
                            {

                                //Controllo se esiste già
                                PromoLavorazioni? plItem = this.ctx2.PromoLavorazionis.FirstOrDefault(w =>
                                    w.GuidPromo == guidPromo &&
                                    w.GuidRaccoglitore == kit.guidIdRaccoglitore &&
                                    w.GuidCanale == kit.guidCanale &&
                                    w.GuidArea == kit.guidArea &&
                                    w.GuidFormato == kit.guidFormato
                                );

                                if (plItem == null)
                                {
                                    plItem = new PromoLavorazioni();
                                    plItem.GuidId = kit.guidId;
                                    plItem.GuidRaccoglitore = kit.guidIdRaccoglitore;
                                    plItem.GuidPromo = guidPromo;
                                    plItem.GuidArea = kit.guidArea;
                                    plItem.GuidCanale = kit.guidCanale;
                                    plItem.GuidFormato = kit.guidFormato;
                                    plItem.IdAutore = session;

                                    plItem.RegisterDate = DateTime.Now;
                                    plItem.Stato = (Byte)FICOPromoLavorazioneStato.InLavorazione;

                                    Promo? prItem = this.ctx2.Promos.FirstOrDefault(pr => pr.guidID == guidPromo);
                                    //Da cambiare e codificare per l'operatività di istanta. Ovvero -> NOME PROMO - CANALE - AREA - {eventuale codifica contesto}
                                    string ctxtStr = prItem!.ToStringContext();
                                    string newTitolo = $"{prItem.NomePromo} {SingletonConfiguration.DBACPV!.canali.FirstOrDefault(c => c.guidID == kit.guidCanale)!.sigla}/{SingletonConfiguration.DBACPV.aree.FirstOrDefault(c => c.guidID == kit.guidArea)!.sigla}{(ctxtStr != "" ? " " + ctxtStr : "")}";

                                    kit.titolo = newTitolo;
                                    plItem.Meta = JsonConvert.SerializeObject(kit);

                                    this.ctx2.PromoLavorazionis.Add(plItem);
                                    this.ctx2.SaveChanges();
                                }


                                result.records.Add(plItem);


                            }
                            result.esito = true;

                            //this.ctx2.SaveChanges();

                            return Ok(result);

                        }
                        else
                        {
                            return BadRequest();
                        }

                    }
                }
                catch (Exception ex)
                {
                    result.error = ex.ToString();
                }

            }

            return Ok(result);
        }

        /// I20-1069: l'avviso per l'operatore sui record della lista che non si sono completati. Il
        /// Plugin ne mostra circa 200 caratteri: i primi tre per esteso, gli altri contati; l'elenco
        /// intero sta nel log di Istanta.
        public static string AvvisoRecordNonCompletati(IReadOnlyCollection<string> avvisi)
        {
            const int mostrati = 3;
            string elenco = string.Join("; ", avvisi.Take(mostrati));
            string altri = avvisi.Count > mostrati ? $"; e altri {avvisi.Count - mostrati} (elenco completo nel log di Istanta)" : "";
            return $"{avvisi.Count} record della lista non completati (senza descrizioni, foto o firma): {elenco}{altri}";
        }

        /// I20-1069: la riga d'avviso di un record che impacchettaInfoRecord non ha completato: quale
        /// record, di quale gruppo, e perche'.
        public static string AvvisoRecordNonCompletato(object? idRec, string? codice, string? codiceGruppo, Exception ex)
        {
            string gruppo = !string.IsNullOrEmpty(codiceGruppo) && codiceGruppo != codice ? $" gruppo {codiceGruppo}" : "";
            return $"ref {codice}{gruppo} (record {idRec}): {DescrizioneErrori.Motivo(ex)}";
        }

        //Chiamata effettuata da diverse parti per effettuare il processo di un kit
        [HttpGet]
        [Route("FicoProcess/processaKit/{id}/{mode}/{noCache}")]//{guidId}/{guidRaccoglitore}/{guidPromo}/{guidArea}/{guidCanale}/{guidFormato}")]
        public async Task<IActionResult> processaKit(int id, FicoCombinazioneKitReadMode mode, bool noCache = false, string guidIdTipiDiExport = ""/*, bool confronto = false*/)//string guidId, string guidRaccoglitore, string guidPromo, string guidArea, string guidCanale, string guidFormato)
        {
            string error_report = "";

            ArticoloInRevisioneKitResult result = new ArticoloInRevisioneKitResult();


            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                //Console.WriteLine($"Step 1");

                //La chiamata è fatta localmente
                Int16 session = Int16.Parse(SessionIstantaObject.GetSession(HttpContext != null ? HttpContext! : httpContextInRent!));
                Utenti? me = this.ctx.Utentis.Where(w => w.Id == session).FirstOrDefault();
                //FICOLoginResponse loginFico = await FICOMiddleware.login(olUrl, me, secretKey, olympusUserPolycy, this.ctx, httpClient);
                if (/*loginFico.esito*/ true)
                {
                    try
                    {
                        //Console.WriteLine($"Step 2 go to {id}");

                        List<Articoli> archivio_refs = new List<Articoli>();
                        List<ArticoliDescrizioni> archivio_descr_gruppo = new List<ArticoliDescrizioni>();

                        IstantaLib.Utility.Logger.Log($"Processo Lavorazione {id}");

                        PromoLavorazioni? plItem = this.ctx2.PromoLavorazionis.FirstOrDefault(pl => pl.Id == id);

                        //Console.WriteLine($"Step 2_1 go to {plItem.GuidPromo}");

                        //FicoCombinazioneKitRequest req = new FicoCombinazioneKitRequest() {
                        //    idPromo  = guidPromo!="0"?guidPromo:"" ,
                        //    id = guidId!="0"?guidId:"",
                        //    idRaccoglitore  = guidRaccoglitore!="0"?guidRaccoglitore:"" ,
                        //    idArea  = guidArea!="0"?guidArea:"" ,
                        //    idCanale  = guidCanale!="0"?guidCanale:"",
                        //    idFormato = guidFormato!="0"?guidFormato:"",
                        //};

                        ////Prima la cerco localmente
                        ////Se la trovo deserializzo i meta e ricostruisco l'intero filtro e quindi posso fare subito PROCESSA KIT
                        ////Questo puo accadere durante una lavorazione volantino che richiede ripetute chiamate di impaginazione
                        //List<PromoLavorazioni> lavorazioniInLocale = this.ctx2.PromoLavorazionis.Where(w =>
                        //w.GuidPromo == guidPromo &&
                        //w.GuidRaccoglitore == guidRaccoglitore &&
                        //w.GuidCanale == guidCanale &&
                        //w.GuidArea == guidArea).ToList();

                        //I20-1069: lavorazione, promo e kit mancanti davano un NullReferenceException senza dati.
                        if (plItem == null)
                            throw new ErroreIstanta("lettura della lavorazione", $"la lavorazione {id} non esiste.");

                        IstantaLib.Utility.Logger.Log($"Guid promo {plItem.GuidPromo}");

                        Promo? promo = this.ctx2.Promos.Where(w => w.guidID == plItem.GuidPromo).FirstOrDefault();
                        if (promo == null)
                            throw new ErroreIstanta("lettura della promo", $"la promo {plItem.GuidPromo} della lavorazione {id} non esiste.");

                        //Console.WriteLine($"Step 2_2");

                        List<FicoContextField> promoContext = (promo.Context == null ? null : JsonConvert.DeserializeObject<List<FicoContextField>>(promo.Context))
                            ?? throw new ErroreIstanta("lettura della promo", $"la promo {plItem.GuidPromo} della lavorazione {id} non ha il contesto.");

                        FicoCombinazioniKitResponse resultFP = new FicoCombinazioniKitResponse();


                        //Console.WriteLine($"Step 3");

                        //FicoCombinazioneKit kit = JsonConvert.DeserializeObject<FicoCombinazioneKit>(plItem.Meta);
                        FicoRuntimeKit? kit = (string.IsNullOrWhiteSpace(plItem.Meta) ? null : JsonConvert.DeserializeObject<FicoRuntimeKit>(plItem.Meta))
                            ?? throw new ErroreIstanta("lettura della lavorazione", $"la lavorazione {id} non ha il Meta del kit, o non si legge.");

                        if (guidIdTipiDiExport != "")
                        {
                            kit!.tipiDiExportInKit = kit.tipiDiExportInKit.Where(f => f.tipoDiExportGuidID == guidIdTipiDiExport).ToList();

                            if (kit.tipiDiExportInKit.Count > 1)
                            {
                                throw new Exception("guidIdTipiDiExport: " + guidIdTipiDiExport + " associato a più tipi di export");
                            }
                            else if (kit.tipiDiExportInKit.Count == 0)
                            {
                                throw new Exception("guidIdTipiDiExport: " + guidIdTipiDiExport + " non associato a nessun tipo di export");

                            }
                        }
                        var CombsETracciati = this.ctx2.PromoTracciatis.Where(w =>
                                w.IdPromo == promo.Id &&
                                (w.guidCanale == kit!.guidCanale || kit.guidCanale == null) &&
                                (w.guidArea == kit.guidArea || kit.guidArea == null) &&
                                (w.guidPV == kit.guidPV || kit.guidPV == null)
                            ).ToList();


                        IstantaLib.Utility.Logger.Log($"Tracciati trovati {CombsETracciati.Count}");

                        //Calcolo dei punteggi per KIT in base al filtro contesto
                        var punteggioTracciati = CombsETracciati.Select(s => new
                        {
                            IdTracciato = s.Id,
                            Context = JsonConvert.DeserializeObject<List<FicoContextField>>(s.Context!)
                        });

                        //I20-1251: la frase per l'operatore, senza chiamata ne' passo; la lavorazione la scrive il log del catch.
                        if (punteggioTracciati.Count() <= 0)
                            throw ErroreIstanta.PromoSenzaTracciati(plItem.GuidPromo);

                        //Console.WriteLine($"Step 4");

                        Dictionary<int, int> scores = new Dictionary<int, int>();

                        foreach (var tItemScore in punteggioTracciati)
                        {
                            if (kit!.filtroContesto != null && kit.filtroContesto.Count > 0)
                            {
                                Console.WriteLine($"Check filtro contesto kit: {JsonConvert.SerializeObject(kit!.filtroContesto)}");
                                if (checkFiltroContesto(promoContext, tItemScore.Context!, kit.filtroContesto))
                                {
                                    //tItemScore.Punteggio += 1;
                                    IstantaLib.Utility.Logger.Log($"Punteggio Tracciato {tItemScore.IdTracciato}:1");
                                    scores.Add(tItemScore.IdTracciato, 1);
                                }
                                else
                                {
                                    //tItemScore.Punteggio -= 1;
                                    IstantaLib.Utility.Logger.Log($"Punteggio Tracciato {tItemScore.IdTracciato}:-1");
                                    scores.Add(tItemScore.IdTracciato, -1);
                                }
                            }
                            else
                            {
                                if (promoContext.Count + tItemScore.Context!.Count == 0)
                                {
                                    //Il punteggio rimane a 0
                                    IstantaLib.Utility.Logger.Log($"Punteggio Tracciato {tItemScore.IdTracciato}:0 b");
                                    scores.Add(tItemScore.IdTracciato, 0);
                                }
                                else
                                {
                                    IstantaLib.Utility.Logger.Log($"Punteggio Tracciato {tItemScore.IdTracciato}:-1 b");
                                    scores.Add(tItemScore.IdTracciato, -1);
                                }
                            }

                        }

                        //adesso andiamo a vedere la classifica
                        int maxVal = scores.Max(m => m.Value);
                        if (maxVal < 0)
                        {
                            IstantaLib.Utility.Logger.Log($"Nessun vincitore");
                            throw new ErroreIstanta("scelta dei tracciati", $"nessun tracciato della promo {plItem.GuidPromo} corrisponde al filtro di contesto del kit della lavorazione {id}.");
                            //Nessun vincitore
                            ////si passa oltre
                            //Console.WriteLine("Nessun vincitore!");
                        }
                        else
                        {
                            int[] idsTrVincitori = scores.Where(s => s.Value == maxVal).Select(s => s.Key).ToArray();

                            //Console.WriteLine("Punteggio vincitori: " + idsTrVincitori.Count());

                            kit!.records = new List<ArticoloInKit>();
                            try
                            {
                                //Con la generazione dei dati di ogni tracciato: un cambio dei record la alza
                                //e la lista preparata prima non si usa piu'.
                                string kitCacheId = $"{GenerazioniCacheKit.Chiave(idsTrVincitori)}${kit.guidIdRaccoglitore}${mode}";
                                if (!this._cache.TryGetValue(kitCacheId, out PreparazioneListaResult? kitResult) || noCache/* || confronto*/)
                                {
                                    /*PreparazioneListaResult*/
                                    IstantaLib.Utility.Logger.Log($"Processo kit");

                                    kitResult = await processaKitDo(kit, CombsETracciati.Where(tr => idsTrVincitori.Contains(tr.Id)).ToList(), promo, archivio_refs, archivio_descr_gruppo, id, mode/*, confronto*/);
                                    //Console.WriteLine("Kit processato: " + kitResult.records.Count + " , " + kitResult.error);
                                    //if (confronto)
                                    //{
                                    //    //se il processo è di confronto non possiamo impostare la cache poichè sarebbe falsata
                                    //    this._cache.Remove(kitCacheId);
                                    //}
                                    //else
                                    //{
                                        this._cache.Set(kitCacheId, kitResult, new MemoryCacheEntryOptions().SetSlidingExpiration(TimeSpan.FromMinutes(60)));
                                    //}
                                }

                                result.tipoLavorazione = kitResult!.tipoLavorazione;

                                if (kitResult.error != null && kitResult.error != "")
                                {
                                    //I20-1069: kitResult.error e' gia' il messaggio breve; la traccia sta in dettaglio.
                                    result.error = kitResult.error;
                                    result.dettaglio = kitResult.dettaglio;
                                    error_report += $"{result.error}\n";
                                    this._cache.Remove(kitCacheId);
                                }
                                else
                                {
                                    //Qui decido adesso cosa far vedere
                                    //kitResult.records //QUI HO TUTTO

                                    result.records.AddRange(kitResult.records);
                                    result.fuoriVolantino.AddRange(kitResult.fuoriVolantino);

                                    //I20-1069: i record che non si sono completati arrivano con la lista, e il Plugin lo dice.
                                    if (kitResult.avvisi.Count > 0)
                                    {
                                        result.warn = AvvisoRecordNonCompletati(kitResult.avvisi);
                                    }

                                    result.esito = true;
                                }

                            }
                            catch (Exception exProKit)
                            {
                                Console.WriteLine($"Errore in processaKit (lavorazione {id}): " + exProKit.ToString());
                                error_report += DescrizioneErrori.Breve("processaKit", exProKit) + "\n";
                                result.dettaglio = DescrizioneErrori.Dettaglio(exProKit);
                            }
                        }


                        result.error = error_report.TrimEnd('\n');

                        //Console.WriteLine($"Step error report {error_report}");

                        if (result.error.Length > 0)
                        {
                            return Ok(result);
                        }

                        return Ok(result);
                    }
                    catch (Exception ex)
                    {
                        //I20-1069: messaggio breve per chi chiama, traccia completa nel log e in dettaglio.
                        Console.WriteLine($"Errore in processaKit (lavorazione {id}): " + ex.ToString());

                        result.error = DescrizioneErrori.Breve("processaKit", ex);
                        result.dettaglio = DescrizioneErrori.Dettaglio(ex);
                        //I20-1251: il Plugin riconosce dal codice gli errori da mostrare cosi' come sono.
                        result.errorCode = (int)DescrizioneErrori.Codice(ex);
                        result.esito = false;
                        return Ok(result);
                    }
                }

            }

            result.error = "noLogin";
            return Ok(result);
        }

        public List<PromoTracciati> getTracciatiDelKit(Promo promo, FicoRuntimeKit kit)
        {
            var CombsETracciati = this.ctx2.PromoTracciatis.Where(w =>
                                w.IdPromo == promo.Id &&
                                (w.guidCanale == kit!.guidCanale || kit.guidCanale == null) &&
                                (w.guidArea == kit.guidArea || kit.guidArea == null) &&
                                (w.guidPV == kit.guidPV || kit.guidPV == null)
                            ).ToList();


            IstantaLib.Utility.Logger.Log($"Tracciati trovati {CombsETracciati.Count}");
            List<FicoContextField> promoContext = JsonConvert.DeserializeObject<List<FicoContextField>>(promo!.Context!)!;

            //Calcolo dei punteggi per KIT in base al filtro contesto
            var punteggioTracciati = CombsETracciati.Select(s => new
            {
                IdTracciato = s.Id,
                Context = JsonConvert.DeserializeObject<List<FicoContextField>>(s.Context!)
            });

            if (punteggioTracciati.Count() <= 0)
                throw new Exception("no tracciati found");

            //Console.WriteLine($"Step 4");

            Dictionary<int, int> scores = new Dictionary<int, int>();

            foreach (var tItemScore in punteggioTracciati)
            {
                if (kit!.filtroContesto != null && kit.filtroContesto.Count > 0)
                {
                    //Console.WriteLine($"Check filtro contesto kit: {JsonConvert.SerializeObject(kit!.filtroContesto)}");
                    if (checkFiltroContesto(promoContext, tItemScore.Context!, kit.filtroContesto))
                    {
                        //tItemScore.Punteggio += 1;
                        //IstantaLib.Utility.Logger.Log($"Punteggio Tracciato {tItemScore.IdTracciato}:1");
                        scores.Add(tItemScore.IdTracciato, 1);
                    }
                    else
                    {
                        //tItemScore.Punteggio -= 1;
                        //IstantaLib.Utility.Logger.Log($"Punteggio Tracciato {tItemScore.IdTracciato}:-1");
                        scores.Add(tItemScore.IdTracciato, -1);
                    }
                }
                else
                {
                    if (promoContext.Count + tItemScore.Context!.Count == 0)
                    {
                        //Il punteggio rimane a 0
                        //IstantaLib.Utility.Logger.Log($"Punteggio Tracciato {tItemScore.IdTracciato}:0 b");
                        scores.Add(tItemScore.IdTracciato, 0);
                    }
                    else
                    {
                        //IstantaLib.Utility.Logger.Log($"Punteggio Tracciato {tItemScore.IdTracciato}:-1 b");
                        scores.Add(tItemScore.IdTracciato, -1);
                    }
                }

            }

            int maxVal = scores.Max(m => m.Value);
            int[] idsTrVincitori = scores.Where(s => s.Value == maxVal).Select(s => s.Key).ToArray();
            return CombsETracciati.Where(tr => idsTrVincitori.Contains(tr.Id)).ToList();

        }

        [HttpGet]
        [Route("FicoProcess/svuotaMaterialeKitFP/{idKit}/{guidIdTipoExport}")]
        public async Task<IActionResult> svuotaMaterialeKitFP(int idKit, string guidIdTipoExport, [FromQuery] string? propagazione = null, [FromQuery] string? guidPilotaAtteso = null)
        {
            BoolResult result = new BoolResult();

            try
            {
                FICOAccessLevel acLevel = await getAccesslevel();

                if (acLevel != FICOAccessLevel.noSession)
                {
                    try
                    {
                        Int64 sw1 = 0;
                        Int64 sw2 = 0;

                        Stopwatch sw = new Stopwatch();

                        sw.Start();

                        //La chiamata è fatta localmente
                        Int16 session = Int16.Parse(SessionIstantaObject.GetSession(HttpContext != null ? HttpContext! : httpContextInRent!));
                        Utenti? me = this.ctx.Utentis.Where(w => w.Id == session).FirstOrDefault();
                        FICOLoginResponse loginFico = await FICOMiddleware.login(olUrl, me!, secretKey, olympusUserPolycy, this.ctx, httpClient);
                        if (loginFico.esito)
                        {

                            sw.Stop();
                            sw1 = sw.ElapsedMilliseconds;


                            sw.Start();



                            httpClient.DefaultRequestHeaders.Clear();
                            httpClient.DefaultRequestHeaders.Add("Authorization", "Bearer " + loginFico.publicKey);

                            sw.Stop();
                            sw2 = sw.ElapsedMilliseconds;

                            sw.Start();

                            string? guidId = this.ctx2.PromoLavorazionis.FirstOrDefault(pl => pl.Id == idKit)!.GuidId;

                            //TASK-2a519749: per le lavorazioni maschera il Plugin aggiunge propagazione e guidPilotaAtteso;
                            //si inoltrano solo se presenti, altrimenti l'indirizzo resta quello di prima.
                            string url = $"{fpUrl}/clearAllFilesKitRuntime/{guidId}/{guidIdTipoExport}" + KitMaschera.QueryPropagazione(propagazione, guidPilotaAtteso);
                            var response = await httpClient.DeleteAsync(url);
                            //var response = await hCli.PutAsync(url, content);

                            if (response.IsSuccessStatusCode)
                            {
                                result.Esito = true;
                            }
                            else
                            {
                                string fpError = await response.Content.ReadAsStringAsync();
                                result.error = "FP error: " + fpError;
                            }

                            sw.Stop();
                            sw2 = sw.ElapsedMilliseconds;
                        }
                    }
                    catch (Exception exProKit2)
                    {
                        result.error = "IS error: " + exProKit2.ToString();
                    }
                }


            }
            catch (Exception exProKit)
            {
                result.error = exProKit.ToString();
            }

            return Ok(result);
        }

        /// <summary>
        /// Istanta4 - manda a Correggo4 una copia del materiale destinato a Correggo,
        /// nella stessa forma in cui parte verso fidelity-promotion: il PDF e il meta
        /// gia' completo della sezione promo.
        /// Attiva solo se in configurazione esiste "correggo4:url"; se manca, non fa nulla.
        /// Volutamente non propaga eccezioni: al massimo non arriva la copia.
        /// </summary>
        private async Task inviaCopiaACorreggo4(string metaJson, byte[] pdf, string nomeFile, string guidKitRuntime)
        {
            string? urlCorreggo4 = config["correggo4:url"];
            if (string.IsNullOrWhiteSpace(urlCorreggo4))
                return;

            try
            {
                var hc = httpClientFactory.CreateClient();
                hc.Timeout = TimeSpan.FromSeconds(30);

                using var copia = new MultipartFormDataContent();
                var contenutoPdf = new ByteArrayContent(pdf);
                contenutoPdf.Headers.ContentType = MediaTypeHeaderValue.Parse("application/pdf");
                copia.Add(contenutoPdf, "file", nomeFile);
                copia.Add(new StringContent(metaJson, Encoding.UTF8, "application/json"), "meta");
                copia.Add(new StringContent(nomeFile ?? ""), "nomeFile");
                copia.Add(new StringContent(guidKitRuntime ?? ""), "guidKitRuntime");

                var esito = await hc.PostAsync(urlCorreggo4, copia);
                string risposta = await esito.Content.ReadAsStringAsync();
                Console.WriteLine($"[Correggo4] copia inviata a {urlCorreggo4}: {(int)esito.StatusCode} -> {risposta}");
            }
            catch (Exception exCopia)
            {
                Console.WriteLine("[Correggo4] copia non riuscita (ignorata): " + exCopia.Message);
            }
        }

        /// <summary>
        /// TASK-0dd7fb81: l'alias della promo che il Plugin manda nel pacchetto per Correggo
        /// ("promo": { "promoAlias": "..." }), senza gli spazi ai lati; null se manca o e' vuoto.
        /// Istanta lo rimette nella promo che compone dal database, senza toccare nient'altro.
        /// </summary>
        public static string? AliasDellaPromo(PacchettoCorreggoPerFP? pack)
        {
            string? alias = pack?.promo?.promoAlias?.Trim();
            return string.IsNullOrEmpty(alias) ? null : alias;
        }

        /// <summary>
        /// TASK-7761b5e1: l'export Correggo si riconosce dal titolo del tipo di export, senza spazi ai lati e
        /// in minuscolo uguale a "correggo", non dal codice: il codice e' il nome della joboption di InDesign
        /// e si puo' cambiare. Titolo mancante o vuoto: non e' Correggo.
        /// </summary>
        public static bool EExportCorreggo(TipoDiExport? tipoExport)
        {
            return (tipoExport?.titolo ?? "").Trim().ToLowerInvariant() == "correggo";
        }

        /// <summary>
        /// TASK-d0adc1d8: la risposta del servizio Correggo dentro la risposta di Fidelity a invioMaterialeAdFP:
        /// in "rispostaServizio" quando l'invio e' riuscito, in "details.rispostaServizio" dell'errore quando
        /// e' fallito. Restituita cosi' com'e', qualunque forma abbia; null se Fidelity non la manda
        /// (altri tipi di export) o se il corpo non e' un oggetto JSON.
        /// </summary>
        public static JToken? RispostaServizioDaFidelity(string? corpo, bool riuscita)
        {
            if (string.IsNullOrWhiteSpace(corpo))
                return null;

            JObject? risposta;
            try
            {
                risposta = JToken.Parse(corpo) as JObject;
            }
            catch (JsonReaderException)
            {
                return null;
            }
            if (risposta == null)
                return null;

            JToken? servizio = riuscita
                ? risposta["rispostaServizio"]
                : (risposta["details"] as JObject)?["rispostaServizio"];
            return servizio == null || servizio.Type == JTokenType.Null ? null : servizio;
        }

        [HttpPost]
        [Route("FicoProcess/esportaMateriale")]
        public async Task<IActionResult> esportaMateriale([FromForm] FicoExportLavorazione request)
        {
            FicoExportLavorazioneResult result = new FicoExportLavorazioneResult();

            try
            {

                FICOAccessLevel acLevel = await getAccesslevel();

                if (acLevel != FICOAccessLevel.noSession)
                {
                    try
                    {
                        Int64 sw1 = 0;
                        Int64 sw2 = 0;

                        Stopwatch sw = new Stopwatch();

                        sw.Start();

                        //La chiamata è fatta localmente
                        Int16 session = Int16.Parse(SessionIstantaObject.GetSession(HttpContext != null ? HttpContext! : httpContextInRent!));
                        Utenti? me = this.ctx.Utentis.Where(w => w.Id == session).FirstOrDefault();
                        FICOLoginResponse loginFico = await FICOMiddleware.login(olUrl, me!, secretKey, olympusUserPolycy, this.ctx, httpClient);
                        if (loginFico.esito)
                        {

                            sw.Stop();
                            sw1 = sw.ElapsedMilliseconds;


                            sw.Start();

                            //Invio a FP
                            var form = new MultipartFormDataContent();

                            Stream str = request.file!.OpenReadStream();
                            byte[] arrBytes = new byte[str.Length];
                            str.ReadExactly(arrBytes, 0, (int)str.Length);


                            var fileContent = new ByteArrayContent(arrBytes);
                            fileContent.Headers.ContentType = MediaTypeHeaderValue.Parse("multipart/form-data");



                            form.Add(fileContent, "file", request.nomeFile!);

                            form.Add(new StringContent(request.nomeFile!), "nomeFile");
                            form.Add(new StringContent(request.guidKitRuntime!), "guidKitRuntime");
                            form.Add(new StringContent(request.tipoExport!), "tipoExport");
                            //TASK-2a519749: propagazione e guidPilotaAtteso (solo lavorazioni maschera) si inoltrano solo se valorizzati.
                            foreach (var campoPropagazione in KitMaschera.CampiPropagazione(request.propagazione, request.guidPilotaAtteso))
                            {
                                form.Add(new StringContent(campoPropagazione.Value), campoPropagazione.Key);
                            }
                            //TASK-2a519749: le copie per Correggo4 di una lavorazione maschera, una per destinatario: partono
                            //solo dopo l'esito positivo di Fidelity (che rifiuta se il pilota e' cambiato).
                            List<(string guidKitRuntime, string meta)> copieCorreggo4Maschera = new List<(string guidKitRuntime, string meta)>();
                            Console.WriteLine($"[EXPMAT] 1 ingresso: tipoExport={request.tipoExport} nomeFile=[{request.nomeFile}] guidKit={request.guidKitRuntime} metaNull={(request.meta == null)} metaLen={(request.meta == null ? -1 : request.meta.Length)} fileBytes={arrBytes.Length}");

                            //Console.WriteLine($"Meta da inviare per file: {request.nomeFile!}");
                            if (request.meta != null)
                            {

                                //Se si tratta di un export CORREGGO devo intervenire da CORE per mettere i dettagli della promo
                                TipoDiExport? tipoExportObj = SingletonConfiguration.DBTipiDiExport!.source.FirstOrDefault(te => te.guidID == request.tipoExport);
                                Console.WriteLine($"[EXPMAT] 2 tipoExportObj={(tipoExportObj == null ? "NULL" : tipoExportObj.codice + " titolo=[" + tipoExportObj.titolo + "]")} (ramo {(EExportCorreggo(tipoExportObj) ? "CORREGGO" : "STANDARD")})");
                                //Console.WriteLine($"META: {request.meta} Tipo di EXP: {tipoExportObj!.codice}");
                                if (EExportCorreggo(tipoExportObj))
                                {
                                    try
                                    {
                                        PacchettoCorreggoPerFP? pack = JsonConvert.DeserializeObject<PacchettoCorreggoPerFP>(request.meta);
                                        //TASK-0dd7fb81: l'unica cosa che il Plugin mette in promo e' l'alias; la promo vera la compone Istanta qui sotto.
                                        string? promoAlias = AliasDellaPromo(pack);
                                        if (pack != null) pack.promo = null;

                                        PromoLavorazioni? plItem = await this.ctx2.PromoLavorazionis.FirstOrDefaultAsync(g => g.GuidId == request.guidKitRuntime);
                                        Promo? pItem = await this.ctx2.Promos.FirstOrDefaultAsync(p => p.guidID == plItem!.GuidPromo);
                                        if (pItem != null)
                                        {
                                            Area? aItem = SingletonConfiguration.DBACPV!.aree.FirstOrDefault(a => a.guidID == plItem!.GuidArea);
                                            Canale? cItem = SingletonConfiguration.DBACPV.canali.FirstOrDefault(c => c.guidID == plItem!.GuidCanale);
                                            Correggo_Promo corrPromo = new Correggo_Promo(
                                                pItem.NomePromo,
                                                pItem.ValiditaDal!.Value,
                                                pItem.ValiditaAl!.Value,
                                                pItem.DataScadenza.Value,
                                                pItem.Context,
                                                cItem.sigla,
                                                aItem.sigla);

                                            //corrPromo.titolo = $"{cItem!.sigla}_{aItem!.sigla}_{pItem!.ValiditaDal!.Value.ToString("dd/MM/yy")}";
                                            corrPromo.classificatore = pItem.NomePromo;
                                            corrPromo.dataInizio = pItem.ValiditaDal.Value;
                                            corrPromo.dataFine = pItem!.ValiditaAl!.Value;
                                            corrPromo.dataScadenza = pItem!.DataScadenza!.Value;
                                            corrPromo.guidIdKitRuntime = plItem!.GuidId;
                                            corrPromo.guidIdPromo = plItem.GuidPromo;
                                            corrPromo.idLavorazioneIstanta = plItem.Id;
                                            corrPromo.promoAlias = promoAlias;

                                            pack!.promo = corrPromo;
                                        }
                                        string serializedContent = JsonConvert.SerializeObject(pack);
                                        form.Add(new StringContent(serializedContent, Encoding.UTF8, "application/json"), "meta");

                                        // Istanta4 - copia in parallelo verso Correggo4.
                                        // Si attiva solo se in appsettings esiste "correggo4:url".
                                        // Non puo' influenzare la pubblicazione vera: e' un
                                        // osservatore, non un anello della catena.
                                        //TASK-2a519749: una lavorazione maschera ha il guid del kit maschera, che non riceve mai
                                        //materiale: a Correggo4 va una copia per destinatario (pilota o figli dal Meta).
                                        FicoRuntimeKit? kitLavorazione = KitMaschera.KitDalMeta(plItem?.Meta);
                                        if (KitMaschera.EKitMaschera(kitLavorazione))
                                        {
                                            copieCorreggo4Maschera = KitMaschera.CopieCorreggo4(serializedContent, kitLavorazione, request.propagazione, SingletonConfiguration.DBACPV?.canali, SingletonConfiguration.DBACPV?.aree);
                                        }
                                        else
                                        {
                                            await inviaCopiaACorreggo4(serializedContent, arrBytes, request.nomeFile!, request.guidKitRuntime!);
                                        }
                                    }
                                    catch (Exception ex2)
                                    {
                                        throw new Exception($"Errore di parse meta :{ex2.ToString()}");
                                    }
                                }
                                else
                                {
                                    ArticoloInRevisioneKitResult kitResult = new ArticoloInRevisioneKitResult();
                                    kitResult.esito = true;
                                    kitResult.records = JsonConvert.DeserializeObject<List<ArticoloInKit>>(request.meta);

                                    httpClient.DefaultRequestHeaders.Clear();
                                    httpClient.DefaultRequestHeaders.Add("Authorization", "Bearer " + loginFico.publicKey);

                                    sw.Stop();
                                    sw2 = sw.ElapsedMilliseconds;

                                    sw.Start();

                                    string _df_Url = $"{fpUrl}/richiediConfigMapDatafields";

                                    Console.WriteLine($"Richiedo config fields {_df_Url}");

                                    var response_df = await httpClient.GetAsync(_df_Url);
                                    string _df_corpo = await response_df.Content.ReadAsStringAsync();
                                    Console.WriteLine($"[EXPMAT] 3 richiediConfigMapDatafields -> HTTP {(int)response_df.StatusCode} {response_df.StatusCode} | corpo: {(_df_corpo.Length > 900 ? _df_corpo.Substring(0, 900) + " ...[troncato]" : _df_corpo)}");
                                    if (response_df.IsSuccessStatusCode)
                                    {
                                        var contentResponse = await response_df.Content.ReadAsStringAsync();
                                        Console.WriteLine($"Risposta: {contentResponse}");
                                        List<string> dataFieldsRequest = JsonConvert.DeserializeObject<List<string>>(contentResponse)!;

                                        var resKitFp = componiInformazioniPerKitRuntimeFromFP(kitResult, dataFieldsRequest);
                                        if (!resKitFp.esito)
                                        {
                                            throw new Exception("FP componiInformazioniPerKitRuntimeFromFP error: " + resKitFp.errors + " -> " + (dataFieldsRequest != null ? String.Join(',', dataFieldsRequest) : " NO DF"));

                                        }
                                        //form.Add(new StringContent(request.meta, Encoding.UTF8, "application/json"), "meta");
                                        form.Add(new StringContent(JsonConvert.SerializeObject(resKitFp.results), Encoding.UTF8, "application/json"), "meta");
                                        Console.WriteLine($"[EXPMAT] 5 meta aggiunto al form (ramo standard), lunghezza {JsonConvert.SerializeObject(resKitFp.results).Length}");
                                    }
                                    else
                                    {
                                        string fpError = await response_df.Content.ReadAsStringAsync();
                                        result.error = "FP richiediConfigMapDatafields error: " + fpError;
                                        Console.WriteLine($"[EXPMAT] 4 ATTENZIONE configMap FALLITA: il campo meta NON verra aggiunto al form. {result.error}");
                                    }


                                }

                                //Dictionary<string, string> dictMeta = JsonConvert.DeserializeObject<Dictionary<string, string>>(request.meta)
                            }


                            httpClient.DefaultRequestHeaders.Clear();
                            httpClient.DefaultRequestHeaders.Add("Authorization", "Bearer " + loginFico.publicKey);

                            sw.Stop();
                            sw2 = sw.ElapsedMilliseconds;

                            sw.Start();

                            string url = $"{fpUrl}/invioMaterialeAdFP";
                            Console.WriteLine($"[EXPMAT] 6 campi nel form verso FP: {string.Join(", ", form.Select(c => (c.Headers.ContentDisposition == null || c.Headers.ContentDisposition.Name == null) ? "?" : c.Headers.ContentDisposition.Name.Trim(Convert.ToChar(34))))}");
                            if (!string.IsNullOrEmpty(result.error)) { Console.WriteLine($"[EXPMAT] 6b un errore era GIA presente prima dell'invio: {result.error}"); }
                            var response = await httpClient.PostAsync(url, form);
                            //var response = await hCli.PutAsync(url, content);

                            //TASK-d0adc1d8: con l'export Correggo Fidelity restituisce anche la risposta del servizio
                            //Correggo, sia riuscito sia fallito: passa al Plugin invariata, in rispostaServizio.
                            if (response.IsSuccessStatusCode)
                            {
                                result.esito = true;
                                result.rispostaServizio = RispostaServizioDaFidelity(await response.Content.ReadAsStringAsync(), true);

                                //TASK-2a519749: vuota per tutte le lavorazioni normali.
                                foreach (var copia in copieCorreggo4Maschera)
                                {
                                    await inviaCopiaACorreggo4(copia.meta, arrBytes, request.nomeFile!, copia.guidKitRuntime);
                                }
                            }
                            else
                            {
                                string fpError = await response.Content.ReadAsStringAsync();
                                result.error = "FP error: " + fpError;
                                result.rispostaServizio = RispostaServizioDaFidelity(fpError, false);
                            }

                            sw.Stop();
                            //sw2 = sw.ElapsedMilliseconds;
                        }
                    }
                    catch (Exception exProKit2)
                    {
                        Console.WriteLine($"Step error {exProKit2.ToString()}");
                        result.error = "IS error: " + exProKit2.ToString();
                    }
                }


            }
            catch (Exception exProKit)
            {
                result.error = exProKit.ToString();
            }

            return Ok(result);
        }


        private async Task<PreparazioneListaResult> processaKitDo(FicoRuntimeKit kit, List<PromoTracciati> tracciati, Promo pItem, List<Articoli> archivio_refs, List<ArticoliDescrizioni> archivio_descr_gruppo, int idLavorazione, FicoCombinazioneKitReadMode mode = FicoCombinazioneKitReadMode.Classic/*, bool confronto = false*/)
        {
            string keyCodiceRef = Enum.GetName(AddestramentoRuoli.Referenza) + "." + GLOBAL_VARIABLES.keyRefCodice;
            string keyFotoExtraAuto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoExtraAuto;

            PreparazioneListaResult resultGlobale = new PreparazioneListaResult();
            try
            {
                resultGlobale.records = new List<ArticoloInKit>();

                List<FicoContextField> promoContext = (pItem.Context == null ? new List<FicoContextField>() : JsonConvert.DeserializeObject<List<FicoContextField>>(pItem.Context))!;

                //I20-1069: un formato assente da SourceFormati.json dava un NullReferenceException qui sotto.
                Formato objFormato = Formati.Trova(kit.guidFormato, $"kit della lavorazione {idLavorazione}");
                resultGlobale.tipoLavorazione = objFormato.tipo;
                //IstantaController icItem = new IstantaController(this.connString, this.extarnalLibPath, this.extarnalSourcePath);
                string error_report = "";


                //I20-1103: le righe dei volantini della stessa promo, area e canale, da cui il POP eredita i
                //meta. Si leggono una volta sola, al primo tracciato che le chiede.
                List<MetaDelVolantino>? volantinoDellaPromo = null;

                foreach (PromoTracciati tracciato in tracciati)
                {

                    Stopwatch swat = new Stopwatch();
                    swat.Start();

                    List<FicoContextField> tracciatoContext = (tracciato.Context == null ? new List<FicoContextField>() : JsonConvert.DeserializeObject<List<FicoContextField>>(tracciato.Context))!;

                    IstantaLib.Utility.Logger.Log($"Impacchetto tracciato");

                    PreparazioneListaResult resultPreparazione = await impacchettaTracciato(pItem, tracciato, archivio_refs, archivio_descr_gruppo, mode, objFormato.tipo, kit.declinazioni, objFormato);

                    if (resultPreparazione.error != null && resultPreparazione.error != "")
                    {
                        //I20-1069: prima la traccia diventava il messaggio di una nuova eccezione, e il
                        //Plugin la riceveva avvolta due o tre volte. Ora si dice il passo, con l'originale dentro.
                        if (resultPreparazione.eccezione != null)
                        {
                            throw new ErroreIstanta($"impacchettamento del tracciato {tracciato.Id}", DescrizioneErrori.Motivo(resultPreparazione.eccezione), resultPreparazione.eccezione);
                        }
                        throw new ErroreIstanta($"impacchettamento del tracciato {tracciato.Id}", resultPreparazione.error);
                    }

                    resultGlobale.avvisi.AddRange(resultPreparazione.avvisi);

                    //I20-1069: qui c'era un residuo di debug (la ricerca del codice 881763) che lanciava
                    //KeyNotFoundException su qualunque record senza codice.

                    //Adesso è il momento di selezionare in base al FILTRO del kit
                    List<ArticoloInKit> recordsFiltrati = new List<ArticoloInKit>();
                    if (kit.filtro.Count == 0)
                        recordsFiltrati = resultPreparazione.records;

                    else
                    {
                        foreach (var itemPreparato in resultPreparazione.records)
                        {
                            if (checkFiltro(itemPreparato.recordInTracciato, kit.filtro))
                            {
                                recordsFiltrati.Add(itemPreparato);
                            }
                        }
                    }

                    //aggiorno la cache
                    archivio_descr_gruppo = resultPreparazione.archivio_descr_gruppo;
                    archivio_refs = resultPreparazione.archivio_refs;


                    //Aggiungo al contesto la sigla tracciato area/canale/pv
                    if (tracciatoContext.Count(tc => tc.nome_field == GLOBAL_VARIABLES_FICO.keyCanaleContext) == 0)
                        tracciatoContext.Add(new FicoContextField() { nome_field = GLOBAL_VARIABLES_FICO.keyCanaleContext, user_value = tracciato.guidCanale });
                    if (tracciatoContext.Count(tc => tc.nome_field == GLOBAL_VARIABLES_FICO.keyAreaContext) == 0)
                        tracciatoContext.Add(new FicoContextField() { nome_field = GLOBAL_VARIABLES_FICO.keyAreaContext, user_value = tracciato.guidArea });
                    if (tracciatoContext.Count(tc => tc.nome_field == GLOBAL_VARIABLES_FICO.keyPVContext) == 0 && tracciato.guidPV != null && tracciato.guidPV != "")
                        tracciatoContext.Add(new FicoContextField() { nome_field = GLOBAL_VARIABLES_FICO.keyPVContext, user_value = tracciato.guidPV });


                    swat.Stop();

                    swat.ToString();

                    swat = new Stopwatch();
                    swat.Start();

                    //Dictionary<string, object> objParams = new Dictionary<string, object>();
                    //objParams.Add("promoContext", promoContext);
                    //objParams.Add("tracciatoContext", tracciatoContext);
                    //objParams.Add("tracciato", recordsFiltrati);
                    //objParams.Add("kit", kit);
                    //objParams.Add("readMode", mode);
                    if (mode != FicoCombinazioneKitReadMode.OnlyMeta)
                    {
                        string agenziaFunc = "";

                        if (objFormato.tipo == TipoLavorazione.PoP)
                        {
                            agenziaFunc = "esportaPoP";

                        }
                        else if (objFormato.tipo == TipoLavorazione.Volantino)
                        {
                            agenziaFunc = "esportaVolantino";
                        }

                        Dictionary<string, bool> noRenderPerRef = new Dictionary<string, bool>();
                        Dictionary<string, List<RevisioneNoRenderFromIndd>> noRenderElementiPerGruppo = new Dictionary<string, List<RevisioneNoRenderFromIndd>>();
                        Dictionary<string, List<RevisioneExtraLavorazioneFromIndd>> extraLavorazionePerGruppo = new Dictionary<string, List<RevisioneExtraLavorazioneFromIndd>>();
                        Dictionary<string, List<TestoDalBox>> testiDalBoxPerGruppo = new Dictionary<string, List<TestoDalBox>>();
                        Dictionary<string, PromoLavorazioniRecord> righeDeiTesti = new Dictionary<string, PromoLavorazioniRecord>();

                        //I20-1103: il POP eredita i meta dal volantino della stessa promo, area e canale.
                        List<MetaDelVolantino>? volantinoDelPop = null;
                        if (mode == FicoCombinazioneKitReadMode.Advanced && objFormato.tipo == TipoLavorazione.PoP)
                            volantinoDelPop = volantinoDellaPromo ??= metaDeiVolantiniDellaPromo(idLavorazione);

                        if (mode == FicoCombinazioneKitReadMode.Advanced)
                        {
                            var listeModificate = updateDatiFromMetaPromoLavorazioni(recordsFiltrati, idLavorazione, kit/*, confronto*/, noRenderPerRef, noRenderElementiPerGruppo, extraLavorazionePerGruppo, testiDalBoxPerGruppo, righeDeiTesti, volantinoDelPop);
                            recordsFiltrati = listeModificate;
                        }

                        IstantaLib.Utility.Logger.Log($"Espoorto con  logiche di agenzia");

                        TracciatoResultKit resultAgenzia = esportaConLogicheDiAgenzia(kit, promoContext, tracciatoContext, recordsFiltrati, mode, agenziaFunc);

                        //Gli esclusi perche' fuori volantino, come li ha esclusi l'esportazione.
                        resultGlobale.fuoriVolantino.AddRange(resultAgenzia.esclusiFuoriVolantino);

                        if (resultAgenzia.errors != "" && !TuttoFuoriVolantino(resultAgenzia, recordsFiltrati.Count))
                        {
                            //I20-1069: si dice quale passo e quale tracciato; il testo intero di AgenziaLib va nel log e in dettaglio.
                            Console.WriteLine($"Errore di {agenziaFunc} (lavorazione {idLavorazione}, tracciato {tracciato.Id}): " + resultAgenzia.errors);
                            error_report += $"processaKit, esportazione di agenzia ({agenziaFunc}) del tracciato {tracciato.Id}: {DescrizioneErrori.PrimaRiga(resultAgenzia.errors)}\n";
                            resultGlobale.dettaglio = (resultGlobale.dettaglio != null ? resultGlobale.dettaglio + "\n" : "") + resultAgenzia.errors;
                        }
                        else
                        {
                            //I20-1103: i meta che le impaginazioni del POP ereditano dal volantino, legati ai
                            //record come sono dopo l'export, prima di applicare noRender, foto extra e testi.
                            //I20-1082: il POP non decide: le foto extra le ha solo dal volantino.
                            HashSet<string>? testiEreditati = null;
                            Dictionary<string, List<TestoDalBox>>? descrizioniDeiCartelli = null;
                            if (volantinoDelPop != null)
                            {
                                var recordsDelPop = resultAgenzia.liste.SelectMany(l => l.Records).ToList();
                                var metaDelPop = metaDelVolantinoPerIlPop(recordsDelPop, volantinoDelPop);
                                //La descrizione di un gruppo del volantino va al solo cartello di gruppo.
                                descrizioniDeiCartelli = descrizioneDelGruppoAlSoloCartello(recordsDelPop, metaDelPop);
                                testiEreditati = sostituisciConIMetaDelVolantino(metaDelPop, noRenderPerRef, noRenderElementiPerGruppo, extraLavorazionePerGruppo, testiDalBoxPerGruppo, righeDeiTesti);
                            }

                            foreach (var itemLista in resultAgenzia.liste)
                            {
                                //membriGruppoFoto esiste solo dopo l'export di agenzia: e' qui che
                                //l'opzione di rendering letta dai meta puo' essere applicata alle foto.
                                applicaNoRenderAiMembriGruppoFoto(itemLista.Records, noRenderPerRef);
                                applicaNoRenderAgliElementiDelBox(itemLista.Records, noRenderElementiPerGruppo);
                                resultGlobale.records.AddRange(itemLista.Records);
                            }

                            foreach (var itemLista in resultGlobale.records)
                            {
                                if (itemLista.recordInTracciato.ContainsKey(keyFotoExtraAuto) && (itemLista.recordInTracciato[keyFotoExtraAuto] as List<LogoBollo>)!.Count > 0)
                                {
                                    string codRef = RecordTracciato.Richiesto(itemLista.recordInTracciato, keyCodiceRef, "foto escluse", $"il record {itemLista.IdRec}").ToString()!;

                                    //I20-1069: una ref che non e' fra gli Articoli non ha foto escluse; prima dava NullReferenceException.
                                    var fotoEscluse = this.ctx.Articolis.Include(f => f.FotoEscluses).Where(f => f.Codice == codRef).FirstOrDefault()?.FotoEscluses;
                                    if (fotoEscluse != null && fotoEscluse.Count > 0)
                                    {

                                        foreach (var logoBollo in (itemLista.recordInTracciato[keyFotoExtraAuto] as List<LogoBollo>)!)
                                        {

                                            if (fotoEscluse.Any(f => f.NomeReale == logoBollo.nome))
                                            {
                                                Console.WriteLine($"FicoProcess 2802 - Escludo foto {logoBollo.nome} per codice ref {codRef}");
                                                logoBollo.escluso = true;
                                            }
                                        }
                                    }
                                }
                            }

                            //I20-1070: le foto extra decise dall'operatore per questa lavorazione.
                            applicaExtraDellaLavorazione(resultGlobale.records, extraLavorazionePerGruppo);
                            //Le foto extra del gruppo valgono dove il record e' il gruppo: nel PoP il cartello di gruppo.
                            if (resultGlobale.tipoLavorazione == TipoLavorazione.PoP)
                                FotoExtraDiPiuArticoli.SoloSulCartelloDiGruppo(resultGlobale.records.Select(r => (IDictionary<string, object>?)r.recordInTracciato));
                            //I20-1077: i testi del box scelti dall'operatore, nei campi compilati.
                            //I20-1088: con il loro stato; quelli che il server compone ormai da se'
                            //si tolgono qui, scaricando la lista.
                            var testiAllineati = applicaTestiDalBox(resultGlobale.records, testiDalBoxPerGruppo, versioniDeiRecordConTesti(resultGlobale.records, testiDalBoxPerGruppo));
                            applicaDescrizioniAiCartelliDiGruppo(resultGlobale.records, descrizioniDeiCartelli);
                            //I20-1103: quelli ereditati dal volantino nel POP si applicano e basta, e non hanno
                            //una riga di questa lavorazione da cui toglierli.
                            togliStatoDeiTestiEreditati(resultGlobale.records, testiEreditati);
                            togliTestiDalBoxAllineati(testiAllineati, righeDeiTesti);
                        }

                        if (resultGlobale.tipoLavorazione == TipoLavorazione.PoP)
                        {
                            //Filtro i tipi di export
                            foreach (TipoDiExportInKit expInKit in kit.tipiDiExportInKit)
                            {
                                if (expInKit.filtro != null && expInKit.filtro.Count > 0)
                                {
                                    List<ArticoloInKit> recordsFiltratiExport = new List<ArticoloInKit>();
                                    foreach (var itemLista in resultGlobale.records)
                                    {
                                        List<ArticoloInKitExportName> _artExpNames = (RecordTracciato.Richiesto(itemLista.recordInTracciato, GLOBAL_VARIABLES_FICO.keyFicoNames, "filtro dei tipi di export", $"il record {itemLista.IdRec}") as List<ArticoloInKitExportName>)!;

                                        ArticoloInKitExportName? expArtInKit = _artExpNames.FirstOrDefault(n => n.guidIdTipoExport == expInKit.tipoDiExportGuidID);

                                        if (expArtInKit != null)
                                        {
                                            if (!checkFiltro(itemLista.recordInTracciato, expInKit.filtro))
                                            {
                                                //Devo togliere quel tipoDiExport da questa prestazione
                                                _artExpNames.Remove(expArtInKit);
                                            }
                                        }

                                        if (itemLista.sottogruppo != null)
                                        {
                                            List<ArticoloInKitExportName> _artExpNamesSott = (RecordTracciato.Richiesto(itemLista.recordInTracciato, GLOBAL_VARIABLES_FICO.keyFicoNames, "filtro dei tipi di export", $"il record {itemLista.IdRec}") as List<ArticoloInKitExportName>)!;

                                            ArticoloInKitExportName? expArtInKitSott = _artExpNamesSott.FirstOrDefault(n => n.guidIdTipoExport == expInKit.tipoDiExportGuidID);

                                            if (expArtInKit != null)
                                            {
                                                if (!checkFiltro(itemLista.sottogruppo, expInKit.filtro))
                                                {
                                                    //Devo togliere quel tipoDiExport da questa prestazione
                                                    _artExpNamesSott.Remove(expArtInKitSott!);
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                    }
                    else
                    {
                        resultGlobale.records.AddRange(recordsFiltrati);
                    }


                    swat.Stop();

                    swat.ToString();

                }

                resultGlobale.archivio_descr_gruppo = archivio_descr_gruppo;
                resultGlobale.archivio_refs = archivio_refs;
                resultGlobale.error = error_report.TrimEnd('\n');

                return resultGlobale;
            }
            catch (Exception ex)
            {
                //I20-1069: messaggio breve con passo e motivo, traccia in dettaglio. Prima tutta la traccia
                //finiva in error, e processaKit la passava cosi' al Plugin.
                Console.WriteLine($"Errore in processaKit (lavorazione {idLavorazione}): " + ex.ToString());
                resultGlobale.error = DescrizioneErrori.Breve("processaKit", ex);
                resultGlobale.dettaglio = DescrizioneErrori.Dettaglio(ex);
                resultGlobale.eccezione = ex;
                return resultGlobale;
            }
        }

        /// I gruppi con referenze in volantino e fuori volantino insieme, nella stessa label: un gruppo
        /// e' tutto dentro o tutto fuori, e questo e' un dato corrotto da segnalare. La chiave e'
        /// label|codice gruppo, la stessa che il Plugin compone per le sue righe.
        public static List<string> GruppiMisti(IEnumerable<ArticoloInKit> inVolantino, IEnumerable<ArticoloInKit> fuoriVolantino)
        {
            static string Chiave(ArticoloInKit a) =>
                (a.label ?? "") + "|" + (a.recordInTracciato != null && a.recordInTracciato.TryGetValue(GLOBAL_VARIABLES_FICO.keyCodiceGruppo, out object? codice) ? codice?.ToString() ?? "" : "");

            var dentro = new HashSet<string>(inVolantino.Select(Chiave));
            return fuoriVolantino
                .Select(Chiave)
                .Where(k => k.Contains(',') && dentro.Contains(k))
                .Distinct()
                .ToList();
        }

        /// La lista azzerata perche' tutti i record sono fuori volantino non e' un errore: la lista
        /// arriva vuota con i suoi fuori volantino, che dal Plugin si possono rimettere in volantino.
        public static bool TuttoFuoriVolantino(TracciatoResultKit resultAgenzia, int recordsEsportati) =>
            resultAgenzia.errorCode == ErrorCodesFico.ListaAzzerataInEsportazione
            && recordsEsportati > 0
            && resultAgenzia.esclusiFuoriVolantino.Count == recordsEsportati;

        private List<Dictionary<string, object>> GetRecordsFirmaPluginPerRec(
    ArticoloInRevisione rec,
    List<ArticoloInRevisione> tRecordsJson,
    string keyCodice,
    string keyCodiceGruppo)
        {
            if (rec == null || rec.recordInTracciato == null)
            {
                return new List<Dictionary<string, object>>();
            }

            string codice = rec.recordInTracciato.ContainsKey(keyCodice)
                ? rec.recordInTracciato[keyCodice]?.ToString() ?? ""
                : "";

            string codiceGruppo = rec.recordInTracciato.ContainsKey(keyCodiceGruppo)
                ? rec.recordInTracciato[keyCodiceGruppo]?.ToString() ?? ""
                : "";

            if (string.IsNullOrWhiteSpace(codiceGruppo) || codiceGruppo == codice)
            {
                return new List<Dictionary<string, object>>
        {
            rec.recordInTracciato
        };
            }

            return tRecordsJson
                .Where(x =>
                    x.recordInTracciato != null &&
                    x.recordInTracciato.ContainsKey(keyCodiceGruppo) &&
                    string.Equals(
                        x.recordInTracciato[keyCodiceGruppo]?.ToString(),
                        codiceGruppo,
                        StringComparison.OrdinalIgnoreCase
                    ))
                .Select(x => x.recordInTracciato!)
                .ToList();
        }

        private async Task<PreparazioneListaResult> impacchettaTracciato(Promo pItem, PromoTracciati tItem, List<Articoli> archivio_refs, List<ArticoliDescrizioni> archivio_descr_gruppo, FicoCombinazioneKitReadMode mode, TipoLavorazione tipoLavorazione, List<FicoCombinazioniKitDeclinazione> declinazioni, Formato formato)
        {
            PreparazioneListaResult result = new PreparazioneListaResult();
            result.error = "";

            Stopwatch part1 = new Stopwatch();
            Stopwatch part2 = new Stopwatch();
            Stopwatch part3 = new Stopwatch();

            try
            {
                string descr1Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr1;
                string descr2Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr2;
                string descr3Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr3;
                string descr4Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr4;
                string descrInddKey = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrIndd;
                string propCodScatto = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
                string propCodSottoGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceSottogruppo;
                string keyFirmaRevisione = GLOBAL_VARIABLES.keyFirmaRevisione;


                string k_codgruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
                string k_cod = Enum.GetName(AddestramentoRuoli.Referenza) + "." + GLOBAL_VARIABLES.keyRefCodice;


                MenaboController menaboController = new MenaboController(null, this.config, optionExternalLib, null, null, null, null, this.ficoConf, this._dbContextFactory, dbContextFactory2: this._dbContextFactory2);



                if (declinazioni != null)
                {
                    //Compilo i campi declinazione
                    //e aggiorno il source
                    foreach (FicoCombinazioniKitDeclinazione decItem in declinazioni)
                    {
                        foreach (FicoCombinazioniKitDeclinazioneProprieta decProp in decItem.proprieta)
                        {
                            try
                            {
                                decProp.chiaveCompilata = SingletonConfiguration.DbDeclinazioniKit!.source.FirstOrDefault(d => d.Id == decProp.idChiave)!.Codice;
                            }
                            catch (Exception exSilenzioso)
                            {
                                Console.WriteLine($"[catch muto] FicoProcessController.cs riga ~2966: {exSilenzioso.Message}");
                            }
                        }
                    }

                    //SingletonConfiguration.DbDeclinazioniKit!.SaveChanges();
                }



                //Scarico tutti i dati json di tutti gli articoli in tracciato
                //Ricreo il contesto perchè l'autoselezione ha salvato nuove info
                this.ctx2 = this._dbContextFactory2.CreateDbContext();

                var tRecordsDb = this.ctx2.PromoTracciatiRecords
    .Include(r => r.IdTracciatoNavigation)
    .Where(t => t.IdTracciato == tItem.Id)
    .ToList();

                //            var tRecordsJson = tRecordsDb
                //.Select(t => new ArticoloInRevisione
                //{
                //    idRec = t.Id,
                //    label = t.Label,
                //    Versione = t.Versione,
                //    recordInTracciato = Utility.Main.getJsonObject(t.Dato!),
                //    promo = pItem,
                //    promoTracciati = tItem,
                //    formato = formato
                //})
                //.ToList();

                var tRecordsJson = tRecordsDb
                    .Select(t =>
                    {
                        //I20-1069: un Dato vuoto dava un NullReferenceException senza dire quale record.
                        var recordInTracciato = Utility.Main.getJsonObject(t.Dato!)
                            ?? throw new ErroreIstanta("lettura del tracciato", $"il Dato del record {t.Id} del tracciato {tItem.Id} non si legge.");

                        recordInTracciato[GLOBAL_VARIABLES.keyRefIdRec] = t.Id;
                        //Le date del record (registrazione, modifica, modifica strutturale), per i filtri del Plugin.
                        DateRecordTracciato.AggiungiAlDato(recordInTracciato, t.DataRegistrazione, t.DataModifica, t.DataModificaStrutturale);

                        return new ArticoloInRevisione
                        {
                            idRec = t.Id,
                            label = t.Label,
                            Versione = t.Versione,
                            recordInTracciato = recordInTracciato,
                            promo = pItem,
                            promoTracciati = tItem,
                            formato = formato
                        };
                    })
                    .ToList();

                //var tRecordsJson = this.ctx2.PromoTracciatiRecords.Where(t => t.IdTracciato == tItem.Id)
                //.Select(t => new ArticoloInRevisione
                //{
                //    //statoSelezione = t.SelezioneMenabo,
                //    idRec = t.Id,
                //    label = t.Label,
                //    Versione = t.Versione,
                //    recordInTracciato = Utility.Main.getJsonObject(t.Dato!),
                //    promo = pItem,
                //    promoTracciati = tItem,
                //    formato = formato
                //}).ToList();

                if (mode != FicoCombinazioneKitReadMode.OnlyMeta)
                {
                    //Da capire bene cosa si intende per CLASSIC e ADVANCED adesso
                    if (mode != FicoCombinazioneKitReadMode.Host)
                    {
                        IstantaController icItem = new IstantaController(this.connString, this.extarnalLibPath, this.extarnalSourcePath, this._dbContextFactory);

                        part1.Start();


                        var dbArticoliDescr = this.ctx.ArticoliDescrizionis;
                        var dbArticoliFoto = this.ctx.ArticoliFotos;


                        var lastVersTraccaitoByLabel = tRecordsJson.GroupBy(g => new { g.label, g.Versione }).Select(s => new
                        {
                            label = s.Key.label,
                            Versione = s.Key.Versione
                        }).ToList();

                        //Console.WriteLine("Impacchettamento info records");

                        //Creare collezione DECLINAZIONI da accodare
                        List<ArticoloInRevisione> recDeclinati = new List<ArticoloInRevisione>();

                        var hashFirmaTracciatoGruppi = new Dictionary<string, string>();

                        foreach (var rec in tRecordsJson)
                        {
                            rec.hasFoto = 0;
                            rec.isObsoleto = (lastVersTraccaitoByLabel.Where(lv => lv.label == rec.label).Max(num => num.Versione) == rec.Versione) ? false : true;



                            //I20-1069: un campo mancante dice di quale record e di quale tracciato.
                            string diQualeRecord = $"il record {rec.idRec} del tracciato {tItem.Id}";
                            string? _cod = RecordTracciato.Richiesto(rec.recordInTracciato, k_cod, "lettura del tracciato", diQualeRecord).ToString();
                            string? _codGruppo = RecordTracciato.Richiesto(rec.recordInTracciato, k_codgruppo, "lettura del tracciato", diQualeRecord).ToString();

                            //Controllo se è già stato scaricato nel processo massivo di preparazione tracciati
                            //if (_cod == "6050479")
                            //{
                            //    Debug.WriteLine("");
                            //}
                            //if (_cod != _codGruppo)
                            //{
                            //    string hash = "";

                            //    if (!hashFirmaTracciatoGruppi.ContainsKey(_codGruppo))
                            //    {
                            //        var itemGruppo = tRecordsJson!.Where(t => t.recordInTracciato[Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo].ToString() == _codGruppo).ToList()!;
                            //        var _membriGruppo = itemGruppo.Select(s => s.recordInTracciato).ToList();
                            //        hash = Utility.Main.getFirmaTracciatoGruppo(_membriGruppo);
                            //        hashFirmaTracciatoGruppi[_codGruppo] = hash;
                            //    }
                            //    else
                            //    {
                            //        hash = hashFirmaTracciatoGruppi[_codGruppo];
                            //    }

                            //    rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Tracciato) + "." + GLOBAL_VARIABLES.keyTracciatoFirma] = hash;
                            //}

                            if (_cod != _codGruppo)
                            {
                                if (!hashFirmaTracciatoGruppi.TryGetValue(_codGruppo, out var hash))
                                {
                                    var recordsGruppo = tRecordsDb
                                        .Where(r => r.CodiceGruppo == _codGruppo)
                                        .ToList();

                                    hash = Utility.Main.getFirmaTracciatoGruppoDaRecords(
                                        recordsGruppo,
                                        _codGruppo,
                                        false
                                    );

                                    hashFirmaTracciatoGruppi[_codGruppo] = hash;
                                }

                                rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Tracciato) + "." + GLOBAL_VARIABLES.keyTracciatoFirma] = hash;
                            }

                            if (archivio_refs.Where(a => a.Codice == _cod).Count() <= 0)
                            {
                                //Lo scarico dal contesto per potercelo avere sempre a disposizione in locale
                                var _art = this.ctx.Articolis.Where(a => a.Codice == _cod).Select(s => new { Id = s.Id, Codice = s.Codice }).FirstOrDefault();
                                if (_art != null)
                                {
                                    //Se o trovo recupero tutte le sue descrizioni e la foto
                                    Articoli art = new Articoli();

                                    art.Id = _art.Id;
                                    art.Codice = _art.Codice;
                                    List<ArticoliDescrizioni> descrList = dbArticoliDescr.Where(d => d.IdArticolo == _art.Id).ToList();

                                    if (descrList.Count > 0)
                                    {
                                        art.ArticoliDescrizionis = descrList;
                                    }

                                    List<ArticoliFoto> foto = dbArticoliFoto.Where(d => d.IdArticolo == _art.Id && d.Tipo == (Byte)TipoFoto.Foto && d.Attiva == true).OrderByDescending(o => o.DataModifica).ToList();
                                    List<ArticoliFoto> fotoExtra = dbArticoliFoto.Where(d => d.IdArticolo == _art.Id && d.Tipo != (Byte)TipoFoto.Foto).ToList();
                                    if (foto != null && foto.Count > 0)
                                    {
                                        foreach (var item in foto)
                                        {
                                            art.ArticoliFotos!.Add(item);
                                        }

                                    }
                                    if (fotoExtra != null && fotoExtra.Count > 0)
                                    {
                                        art.ArticoliFotos = (art.ArticoliFotos ?? Enumerable.Empty<ArticoliFoto>())
                                            .Concat(fotoExtra)
                                            .ToList();
                                    }


                                    archivio_refs.Add(art);
                                }

                            }

                            List<ArticoliDescrizioni> lista_descrGruppo = new List<ArticoliDescrizioni>();// archivio_descr_gruppo.Where(g => g.CodiceGruppo == _codGruppo).OrderByDescending(o => o.DataUltimaRicezione).ToList();

                            if (tipoLavorazione == TipoLavorazione.PoP)
                            {
                                if (rec.recordInTracciato.ContainsKey(propCodSottoGruppo))
                                {
                                    string? _codSottoGruppo = rec.recordInTracciato[propCodSottoGruppo].ToString();
                                    if (_codSottoGruppo != "")
                                        _codGruppo = _codSottoGruppo;
                                }
                            }

                            if (archivio_descr_gruppo.Count(c => c.CodiceGruppo == _codGruppo) <= 0)
                            {
                                //Scarico tutte le revisioni di questo gruppo per avercelo sempre a disposizione in locale
                                lista_descrGruppo = dbArticoliDescr.Where(g => g.CodiceGruppo == _codGruppo).OrderByDescending(o => o.DataUltimaRicezione).ToList();

                                if (lista_descrGruppo.Count > 0)
                                {
                                    archivio_descr_gruppo.AddRange(lista_descrGruppo);
                                }

                            }

                            //Preparazione del singolo
                            Articoli? artItem = archivio_refs.Where(a => a.Codice == _cod).FirstOrDefault();
                            //Articoli? artItem =            .Where(a => a.Codice == rec.recordInTracciato[k_cod].ToString()).FirstOrDefault();

                            //Console.WriteLine("Impacchetto record " + artItem.Codice);

                            try
                            {
                                ArticoloInRevisione revResult = impacchettaInfoRecord(rec, artItem!, tRecordsJson, tItem, archivio_descr_gruppo, tipoLavorazione);
                                rec.recordInTracciato = revResult.recordInTracciato;
                                rec.recordRevisionato = revResult.recordRevisionato;
                                rec.hasFoto = revResult.hasFoto;


                                if (revResult.recordRevisionato != null)
                                {
                                    rec.recordInTracciato![keyFirmaRevisione] = revResult.recordRevisionato.FirmaTracciato != null ? 
                                        revResult.recordRevisionato.FirmaTracciato : 
                                        ((_codGruppo != _cod) ? GLOBAL_VARIABLES.keyFirmaFiduciaria : "");
                                }
                                else
                                {
                                    rec.recordInTracciato![keyFirmaRevisione] = "";
                                }

                            }
                            catch (Exception ex)
                            {
                                //I20-1069: prima l'errore si ignorava e il break lasciava senza descrizioni,
                                //foto e firma tutti i record successivi del tracciato, senza dirlo. Ora resta
                                //incompleto solo questo record, come prima con la firma vuota, gli altri si
                                //completano, e l'avviso arriva al Plugin con la lista.
                                string avviso = AvvisoRecordNonCompletato(rec.idRec, _cod, _codGruppo, ex);
                                Console.WriteLine($"Record non completato nel tracciato {tItem.Id}: {avviso}\n{ex}");
                                result.avvisi.Add(avviso);
                                rec.recordInTracciato![keyFirmaRevisione] = "";
                            }
                            //Duplico il record per ogni declinazione
                            //Lo faccio qui MA ovviamente è da valutare a chi livello è bene che entri
                            //Prima lo duplichiamo e più sforzo di computazione c'è
                            //A rigor di logica le declinazioni cambiano solo nella parte che va da etichettatura in poi
                            //Quindi per ora lasciamolo qui
                            if (tipoLavorazione == TipoLavorazione.PoP && declinazioni != null && declinazioni.Count > 0)
                            {
                                foreach (FicoCombinazioniKitDeclinazione dec in declinazioni)
                                {
                                    if (checkFiltro(rec.recordInTracciato, dec.filtri))
                                    {
                                        if (!rec.recordInTracciato.ContainsKey(GLOBAL_VARIABLES_FICO.keyKitDeclinazioni))
                                            rec.recordInTracciato[GLOBAL_VARIABLES_FICO.keyKitDeclinazioni] = new List<FicoDeclinazioneKitRuntime>();

                                        (rec.recordInTracciato[GLOBAL_VARIABLES_FICO.keyKitDeclinazioni] as List<FicoDeclinazioneKitRuntime>).Add(new FicoDeclinazioneKitRuntime()
                                        {
                                            Nome = dec.titolo,
                                            Proprieta = dec.proprieta
                                        });
                                    }
                                }
                            }

                        }

                        var batchFirmaPlugin = new WrapperBatchCheckFirmaPlugin();
                        var recordsPerFirmaPlugin = new Dictionary<string, ArticoloInRevisione>();

                        foreach (var rec in tRecordsJson)
                        {
                            if (rec == null || rec.recordInTracciato == null)
                            {
                                continue;
                            }

                            if (rec.recordRevisionato == null)
                            {
                                continue;
                            }

                            string meta = rec.recordRevisionato.Meta ?? "";
                            string firmaRevisione = "";

                            if (rec.recordInTracciato.ContainsKey(keyFirmaRevisione) &&
                                rec.recordInTracciato[keyFirmaRevisione] != null)
                            {
                                firmaRevisione = rec.recordInTracciato[keyFirmaRevisione].ToString() ?? "";
                            }

                            // Serve sia il meta sia una firma revisione.
                            if (string.IsNullOrWhiteSpace(meta) || string.IsNullOrWhiteSpace(firmaRevisione))
                            {
                                continue;
                            }

                            string key = rec.idRec.HasValue
                                ? rec.idRec.Value.ToString()
                                : Guid.NewGuid().ToString();

                            recordsPerFirmaPlugin[key] = rec;

                            batchFirmaPlugin.items.Add(new WrapperItemCheckFirmaPlugin
                            {
                                key = key,
                                meta = meta,

                                // Plugin: il garante è il record che stiamo leggendo.
                                // Per un singolo è una lista da 1.
                                recordsGruppo = GetRecordsFirmaPluginPerRec(
                                    rec,
                                    tRecordsJson,
                                    k_cod,
                                    k_codgruppo
                                )
                            });
                        }

                        if (batchFirmaPlugin.items.Count > 0)
                        {
                            Dictionary<string, object> passFirmaPlugin = new Dictionary<string, object>();
                            passFirmaPlugin["batch"] = batchFirmaPlugin;

                            string resultJsonFirmaPlugin = icItem.execLibFunction(
                                $"AgenziaLib.{this.ficoConf.Value.nomeCliente}.CheckFirmaPluginGarantitaBatch",
                                passFirmaPlugin
                            ) as string;

                            var resultFirmaPlugin = !string.IsNullOrWhiteSpace(resultJsonFirmaPlugin)
                                ? JsonConvert.DeserializeObject<RitornoBatchCheckFirmaPlugin>(resultJsonFirmaPlugin)
                                : null;

                            if (resultFirmaPlugin != null && resultFirmaPlugin.items != null)
                            {
                                foreach (var item in resultFirmaPlugin.items)
                                {
                                    if (item == null || string.IsNullOrWhiteSpace(item.key))
                                    {
                                        continue;
                                    }

                                    if (!item.firmaGarantita)
                                    {
                                        continue;
                                    }

                                    if (!recordsPerFirmaPlugin.TryGetValue(item.key, out var rec))
                                    {
                                        continue;
                                    }

                                    rec.recordInTracciato["FirmaPluginGarantita"] =
                                        item.siglaTracciatoFirmaGarantita ?? "";
                                }
                            }
                        }

                        //Fare AddRange delle DECLINAZIONI
                        if (recDeclinati.Count > 0)
                            tRecordsJson.AddRange(recDeclinati);


                        part1.Stop();
                        part1.ToString();

                        part2.Start();

                        ////Console.WriteLine("Preparazione etichettatura");
                        //Attuo l'etichettatura
                        tRecordsJson = menaboController.Etichettatura(tRecordsJson);

                        part2.Stop();

                        part2.ToString();

                        part3.Start();
                        ////Console.WriteLine("Etichettatura records");
                        tRecordsJson = etichettaRecords(tRecordsJson, menaboController);

                        part3.Stop();

                        part3.ToString();


                    }
                    else
                    {
                        //Sono HOST, per la NAMING CONVENTION potrebbero servire info vitali ad AgenziaLib per tirarmi fuori il nome file?
                        //Qui è tutto da scoprire, altrimenti così com'è adesso rimane come OnlyMeta
                    }



                    //Eseguo selezione di primarie e secondarie
                    var selezioneAutomaticaResult = await Utility.Selezionatore.selezioneAutomaticaRefInMenabo(tRecordsJson, ctx2, ficoConf.Value.nomeCliente, this.extarnalLibPath, true);//Deve essere passsato come parametro
                    if (selezioneAutomaticaResult is BoolResult)
                    {
                        var okResult = selezioneAutomaticaResult as BoolResult;
                        if (okResult.Esito == false)
                        {
                            //I20-1069: di okResult.error, spesso un ex.ToString() di AgenziaLib, si dice la prima riga; il resto va nel log.
                            Console.WriteLine($"Selezione automatica non riuscita nel tracciato {tItem.Id}: {okResult.error}");
                            throw new ErroreIstanta("selezione automatica di primarie e secondarie", $"tracciato {tItem.Id}: {DescrizioneErrori.PrimaRiga(okResult.error)}");
                        }
                    }


                }

                //tracciatiSingoliDict = menaboController.ordinaRecordsTracciato(tRecordsJson.Select(s=>s.recordInTracciato).ToList());

                //Le foto extra di ogni gruppo: comuni a tutte le referenze (le impagina il box del gruppo) e
                //parziali. Prima dell'esportazione dell'agenzia, che copia le comuni sui cartelli singoli
                //uguali al gruppo; Foto.Extra di ogni referenza resta la sua.
                foreach (var gruppoDiFoto in tRecordsJson.Where(f => !f.isObsoleto)
                    .GroupBy(f => (f.label ?? "") + "|" + (f.recordInTracciato.TryGetValue(GLOBAL_VARIABLES_FICO.keyCodiceGruppo, out var cg) ? cg?.ToString() : "")))
                {
                    FotoExtraDiPiuArticoli.AssegnaExtraDelGruppo(gruppoDiFoto.Select(f => (IDictionary<string, object>)f.recordInTracciato).ToList());
                }

                result = new PreparazioneListaResult()
                {
                    records = tRecordsJson.Where(f => !f.isObsoleto).Select(s => new ArticoloInKit()
                    {
                        IdRec = s.idRec!.Value,
                        recordInTracciato = s.recordInTracciato,
                        allEtichette = s.allEtichette,
                        etichetteVisual = s.etichetteVisual,
                        label = s.label
                    }).ToList(),
                    archivio_descr_gruppo = archivio_descr_gruppo,
                    archivio_refs = archivio_refs,
                    //I20-1069: gli avvisi dei record non completati, raccolti qui sopra nel risultato di prima.
                    avvisi = result.avvisi
                };
            }
            catch (Exception ex)
            {
                //I20-1069: chi chiama rilancia l'eccezione dentro il suo passo, senza perderne tipo e riga.
                Console.WriteLine($"Errore nell'impacchettamento del tracciato {tItem.Id}: " + ex.ToString());
                result.error = DescrizioneErrori.Motivo(ex);
                result.dettaglio = DescrizioneErrori.Dettaglio(ex);
                result.eccezione = ex;
            }

            return result;
        }

        public ArticoloInRevisione impacchettaInfoRecord(ArticoloInRevisione rec, Articoli artItem, List<ArticoloInRevisione> tRecordsJson, PromoTracciati tItem, List<ArticoliDescrizioni> archivio_descr_gruppo, TipoLavorazione tipoLavorazione, DatiRegionali? richiestaDatiReg = null)
        {
            string descr1Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr1;
            string descr2Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr2;
            string descr3Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr3;
            string descr4Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr4;
            string descrInddKey = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrIndd;
            //string propCodScatto = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
            string k_codgruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
            string propCodSottoGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceSottogruppo;

            string keyDescrizioneRegionale = GLOBAL_VARIABLES.keyDescrizioneRegionale;
            string keyDescrizioneCanale = GLOBAL_VARIABLES.keyDescrizioneCanale;
            string keyDescrizioneCustom = GLOBAL_VARIABLES.keyDescrizioneCustom;



            string k_cod = Enum.GetName(AddestramentoRuoli.Referenza) + "." + GLOBAL_VARIABLES.keyRefCodice;

            //I20-1069: un campo mancante dice di quale record.
            string? _cod = RecordTracciato.Richiesto(rec.recordInTracciato, k_cod, "lettura del record", $"il record {rec.idRec}").ToString();

            if (_cod == "2617525")
                "break".ToString();

            if (artItem != null)
            {
                ////Console.WriteLine("---> Step 1 descr");
                //Scrittura della revisione singola
                if (artItem.ArticoliDescrizionis!.Count > 0)
                {
                    rec = getDescrizione(artItem.ArticoliDescrizionis.OrderByDescending(o => o.DataUltimaRicezione).ToList(), rec, null, richiestaDatiReg!, tItem);
                }

                //Scrittura della foto

                string _key_foto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoNome;
                string keyGuidFoto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoGuidId;
                string keyIdFoto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyId;


                ////Console.WriteLine("---> Step 2 foto");
                //Metto la chiave della FOTO del prodotto

                //Controlliamo prima se il dato d addestramento espone il campo foto selezionata da lista
                //I20-999: la selezione da tracciato, quando c'e', comanda. Ma se la foto che nomina
                //non si trova in archivio non si spegne la scelta: prima si azzeravano nome, guid e
                //id, e la ref usciva senza immagine anche avendone una buona. Ora si segna che la
                //selezione da tracciato e' stata messa da parte e si torna alla scelta normale, la
                //stessa che gira quando la chiave non c'e' affatto.
                //TASK-60aaf10d: l'agenzia puo' dire in quali campi il tracciato porta la foto e come
                //sceglierla (Edro21: nome_foto, senza estensione, psd preferito). Senza configurazione
                //vale la regola di I20-999 sulla sola Foto.SelezioneDaTracciato.
                AgenziaCustomPlugin_FotoDaTracciato? configFotoDaTracciato = SingletonConfiguration.DbPluginAgenzia?.DB?.fotoDaTracciato;
                string keyHashFoto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoHash;
                bool selezioneDaTracciatoDichiarata = Utility.FotoDaTracciato.LeggiNome(rec.recordInTracciato, configFotoDaTracciato, out string? nomeFotoSelezionata);
                bool fotoDaTracciatoTrovata = false;

                if (selezioneDaTracciatoDichiarata)
                {
                    //A prescindere da come andrà la foto è quella indicata da tracciato e per chiave dichiarata MI FIDO del tracciato
                    ArticoliFoto? artFotoSelezionatoDaLista;

                    if (configFotoDaTracciato != null)
                    {
                        //TASK-60aaf10d: stesso nome, non un "contiene": una versione nuova arrivata da IS2
                        //con un altro nome non scavalca la foto della lista.
                        artFotoSelezionatoDaLista = Utility.FotoDaTracciato.Scegli(
                            //Tutte le foto dell'articolo, anche quelle spente: nel kit artItem porta
                            //solo le attive, e la foto della lista vale anche se non e' l'attiva.
                            this.ctx.ArticoliFotos.Where(f => f.IdArticolo == artItem.Id).ToList(),
                            nomeFotoSelezionata, configFotoDaTracciato.estensioniPreferite);
                    }
                    else
                    {
                        //Il nome si normalizza in un punto solo, che regge anche i valori inutilizzabili:
                        //prima un nome vuoto faceva sollevare un'eccezione a FileInfo invece di
                        //comportarsi come una foto che non si trova.
                        string? nomeSenzaEstensione = Utility.FotoDaTracciato.NomeDaCercare(nomeFotoSelezionata);

                        artFotoSelezionatoDaLista = nomeSenzaEstensione == null
                            ? null
                            : this.ctx.ArticoliFotos.Where(f => f.IdArticolo == artItem.Id && f.NomeReale.Contains(nomeSenzaEstensione))/* NULL-ORDER 7/9/2026: su PostgreSQL i NULL vengono PRIMA in ORDER BY DESC, su SQL Server dopo. Senza HasValue una foto con data_modifica vuota risulterebbe "la piu recente" e finirebbe nel volantino al posto di quella giusta. Vedi migrazione-mssql-postgres.md §12. */ .OrderByDescending(o => o.DataModifica.HasValue).ThenByDescending(o => o.DataModifica).FirstOrDefault();
                    }

                    if (artFotoSelezionatoDaLista != null)
                    {
                        fotoDaTracciatoTrovata = true;
                        rec.recordInTracciato[_key_foto] = artFotoSelezionatoDaLista.NomeReale;
                        rec.recordInTracciato[keyGuidFoto] = artFotoSelezionatoDaLista.GuidId;
                        rec.recordInTracciato[keyIdFoto] = artFotoSelezionatoDaLista.Id;
                        //TASK-60aaf10d: l'impronta e' quella della foto scelta. Prima restava quella
                        //lasciata dal dato, e il Plugin segnalava "non corrispondente" la foto giusta.
                        rec.recordInTracciato[keyHashFoto] = artFotoSelezionatoDaLista.Hash ?? "";
                        rec.hasFoto = 1;
                    }
                }

                //TASK-eada749a: l'agenzia puo' escludere il ripiego (fotoDaTracciato.nonUsareFallback):
                //la foto della lista non c'e' in archivio e la referenza esce senza foto.
                bool ripiegoConsentito = Utility.FotoDaTracciato.RipiegoConsentito(configFotoDaTracciato, selezioneDaTracciatoDichiarata, fotoDaTracciatoTrovata);

                if (!fotoDaTracciatoTrovata && ripiegoConsentito)
                {
                    rec = getFoto(artItem.ArticoliFotos!.Where(f => !f.Tipo.HasValue || f.Tipo == (Byte)TipoFoto.Foto).OrderByDescending(o => o.DataModifica).ToList(), rec, richiestaDatiReg, tItem);
                }
                else if (!ripiegoConsentito)
                {
                    rec.recordInTracciato[_key_foto] = "";
                    rec.recordInTracciato[keyGuidFoto] = "";
                    rec.recordInTracciato[keyHashFoto] = "";
                    rec.recordInTracciato[keyIdFoto] = 0;
                    rec.hasFoto = 0;
                }

                //Viaggia sempre, anche a false: chi la legge non deve distinguere "non disattivata"
                //da "chiave assente". Senza ripiego la selezione non e' messa da parte: comanda la
                //lista, anche se la foto che indica non c'e'.
                rec.recordInTracciato[GLOBAL_VARIABLES_FICO.keyFotoSelezioneDaTracciatoDisabled] =
                    ripiegoConsentito && Utility.FotoDaTracciato.SelezioneDisattivata(selezioneDaTracciatoDichiarata, fotoDaTracciatoTrovata);

                //TASK-60aaf10d: il Plugin sa da dove viene la foto e quale indica la lista, per dirlo
                //all'operatore, limitare il cambio alla lavorazione e legarvi la scelta. I meta della
                //lavorazione, applicati dopo, la portano a "lavorazione".
                //TASK-eada749a: anche la referenza rimasta senza foto perche' il ripiego e' escluso e'
                //"della lista": il cambio vale solo per la lavorazione, gli altri ambiti non avrebbero
                //effetto.
                rec.recordInTracciato[Utility.FotoDaTracciato.ChiaveOrigine] = fotoDaTracciatoTrovata || !ripiegoConsentito
                    ? Utility.FotoDaTracciato.OrigineTracciato
                    : Utility.FotoDaTracciato.OrigineArchivio;
                rec.recordInTracciato[Utility.FotoDaTracciato.ChiaveNomeDaTracciato] = Utility.FotoDaTracciato.NomeBase(nomeFotoSelezionata) ?? "";
                    //ArticoliFoto? af = artItem.ArticoliFotos!.Where(f => !f.Tipo.HasValue || f.Tipo == (Byte)TipoFoto.Foto).OrderByDescending(o => o.DataModifica).FirstOrDefault();
                    //if (af != null)
                    //{
                    //    //ATTENZIONE: controlliamo che qui non incida sul db realmente
                    //    rec.recordInTracciato[_key_foto] = af.NomeReale;
                    //    rec.recordInTracciato[keyGuidFoto] = af.GuidId;
                    //    rec.hasFoto = 1;
                    //}
                    //else
                    //{
                    //    //In ottica di Olympus io posso anche mettere un NOFOTO.psd vero da Photoshop, non mi serve di nasconderlo dietro ad un <codart>.psd fittizio
                    //    //Ad ognimodo è un haking che preferirei fare lato InDesign rinominandolo da li come foto con codice come nome
                    //    rec.recordInTracciato[_key_foto] = "";//artItem.Codice + ".psd";
                    //    rec.recordInTracciato[keyGuidFoto] = "";
                    //}

                //Metto tutte le altre foto NON del prodotto
                var fotoExtra = artItem.ArticoliFotos!.Where(f => f.Tipo.HasValue && f.Tipo != (Byte)TipoFoto.Foto).OrderByDescending(o => o.DataModifica).Select(s => new LogoBollo_ExtraNoAuto
                {
                    id = s.Id,
                    nome = s.NomeReale,
                    area = s.Area,
                    canale = s.Canale,
                    guidId = s.GuidId,
                    tipo = s.Tipo!.Value,
                    //I20-1062: Attiva vuoto nel database dava un InvalidOperationException senza dire quale foto.
                    attiva = s.Attiva ?? throw new ErroreIstanta("foto dell'articolo", $"la foto {s.NomeReale} (id {s.Id}) dell'articolo {artItem.Codice} ha Attiva vuoto nel database."),
                    statoSelezione = (s.StatoSelezione.HasValue ? s.StatoSelezione.Value : (Byte)StatoSelezioneFoto.NonSelezionata),
                    puntatore = s.Puntatore
                }).ToList();

                if (tItem != null)
                {
                    var tItemCanale = tItem.Canale;
                    var tItemArea = tItem.Area;
                    fotoExtra.RemoveAll(f => f.canale != null && f.canale != tItemCanale);
                    fotoExtra.RemoveAll(f => f.area != null && f.area != tItemArea);
                }


                //I collegamenti a un logo che non e' piu' nell'archivio Loghi/Bolli non vanno nel box,
                //ma il Plugin li mostra come "non piu' a sistema", da eliminare.
                var nonASistema = new List<LogoBollo_ExtraNoAuto>();
                fotoExtra.RemoveAll(foto =>
                {
                    if (!foto.puntatore)
                        return false;

                    var logoBolloResult = SyncFotoController.getLogoBolloByGuidId(foto.guidId);

                    if (logoBolloResult == null || !logoBolloResult.esito)
                    {
                        nonASistema.Add(foto);
                        return true; // rimuovi
                    }

                    foto.sigla = logoBolloResult.item.sigla;
                    foto.nome = logoBolloResult.item.nome;

                    return false;
                });

                rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoExtra] = fotoExtra;
                rec.recordInTracciato[FotoExtraDiPiuArticoli.ChiaveExtraNonASistema] = nonASistema;

            }
            else
            {
                //Se non trovo il singolo, non ha ragion di esistere il resto
                //continue;
                //"continue".ToString();
            }


            //Controllo se è parte di un gruppo
            //Per procedere anche con le selezioni

            string? _codGruppo = RecordTracciato.Richiesto(rec.recordInTracciato, k_codgruppo, "lettura del record", $"il record {rec.idRec} (ref {_cod})").ToString();


            if (_cod != _codGruppo)
            {
                rec.isGruppo = true;

                //Preparazione del gruppo
                ////Console.WriteLine("---> Step 3 gruppo");

                //Se siamo in lavorazione PoP prima devo controllare se la ref ha un sottogruppo
                List<ArticoloInRevisione>? itemsGruppo = null;

                string? _codSottoGruppo = "";
                if (rec.recordInTracciato.ContainsKey(propCodSottoGruppo))
                    _codSottoGruppo = rec.recordInTracciato[propCodSottoGruppo].ToString();

                if (tipoLavorazione == TipoLavorazione.PoP && _codSottoGruppo != "")
                {
                    itemsGruppo = tRecordsJson.Where(r => r.recordInTracciato!.ContainsKey(propCodSottoGruppo) && r.recordInTracciato[propCodSottoGruppo].ToString() == _codSottoGruppo).ToList();
                    _codGruppo = _codSottoGruppo;

                }
                else
                {
                    itemsGruppo = tRecordsJson.Where(r => r.recordInTracciato![k_codgruppo].ToString() == _codGruppo).ToList();
                }

                List<ArticoliDescrizioni> lista_descrGruppo = archivio_descr_gruppo.Where(g => g.CodiceGruppo == _codGruppo).OrderByDescending(o => o.DataUltimaRicezione).ToList();

                //Dictionary<string, object> dictDescrGruppo = null;

                ////Console.WriteLine("---> Step 4 descr gruppo " + _codGruppo);
                if (tipoLavorazione == TipoLavorazione.PoP && _codSottoGruppo == "")
                {
                    //Se siamo in PoP e il cod gruppo di questa ref NON è specificato, signifcia che tale ref vuole essere trattata come singolo anche se 
                    //appartenente ad un gruppo.
                    //Per questa ragione NON deve essere soggetta a controllo di revisione gruppo
                }
                else
                {
                    if (lista_descrGruppo.Count > 0)
                    {
                        rec = getDescrizione(lista_descrGruppo, rec, itemsGruppo, richiestaDatiReg, tItem);
                    }
                    else
                    {
                        //Esce come gruppo e di sicuro se sono qui NON è stato revisionato
                        rec.recordRevisionato = null;
                    }
                }

            }
            else
            {
                //E' un singolo prodotto, è per forza primario
                rec.recordInTracciato[GLOBAL_VARIABLES.keyXMLSelezione] = (Byte)TipoSelezioneMenabo.Primaria;
            }

            //if (!rec.recordInTracciato.ContainsKey(GLOBAL_VARIABLES_FICO.keyVersioneTracciato))
            //{
            //    rec.recordInTracciato[GLOBAL_VARIABLES_FICO.keyVersioneTracciato] = rec.Versione;
            //    rec.recordInTracciato[GLOBAL_VARIABLES_FICO.keyXlsxTracciato] = tItem.IdImportazioneNavigation != null ? tItem.IdImportazioneNavigation.NomeFile : "";
            //}
            rec.recordInTracciato[GLOBAL_VARIABLES_FICO.keyLabel] = rec.label;

            return rec;


        }

        public ArticoloInRevisione getDescrizione(List<ArticoliDescrizioni> artDescrList, ArticoloInRevisione rec, List<ArticoloInRevisione>? itemsGruppo, DatiRegionali? richiestaDescrReg = null, PromoTracciati? tItem = null)
        {
            ////Console.WriteLine("### -> getDesccrizioen step1");

            ////Console.WriteLine("### -> getDesccrizioen step2");

            string keyDescrizioneRegionale = GLOBAL_VARIABLES.keyDescrizioneRegionale;
            string keyDescrizioneCanale = GLOBAL_VARIABLES.keyDescrizioneCanale;
            string keyDescrizioneCustom = GLOBAL_VARIABLES.keyDescrizioneCustom;
            string descr1Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr1;
            string descr2Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr2;
            string descr3Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr3;
            string descr4Key = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr4;
            string descrInddKey = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrIndd;
            string k_codgruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
            string propCodSottoGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceSottogruppo;

            ArticoliDescrizioni naz = null;

            if (artDescrList != null && artDescrList.Count > 0)
            {
                naz = artDescrList.Find(f => f.Area == null && f.Canale == null && f.Custom != null);
                if (naz == null)
                {
                    naz = artDescrList.Find(f => f.Area == null && f.Canale == null && f.Custom == null);
                }
                rec.recordRevisionato = naz;
            }

            //I20-993: l'elenco delle varianti esistenti viaggia sempre, anche vuoto, cosi' il
            //Plugin non deve distinguere "nessuna variante" da "chiave assente". Quale si
            //applichi lo decide lui: conosce area e canale della lavorazione, il server no.
            rec.recordInTracciato![GLOBAL_VARIABLES.keyVariantiDescrizione] =
                Utility.SpecificitaDescrizione.Elenco(artDescrList);

            ////Console.WriteLine("### -> getDesccrizioen step3");

            ArticoliDescrizioni? artDescr;
            if (richiestaDescrReg != null)
            {
                artDescr = artDescrList!.Where(g => (g.Area == richiestaDescrReg.area || g.Area == null && richiestaDescrReg.area == null) && (g.Canale == richiestaDescrReg.canale || g.Canale == null && richiestaDescrReg.canale == null) && (g.Custom == richiestaDescrReg.custom || g.Custom == null && richiestaDescrReg.custom == null)).OrderByDescending(o => o.DataUltimaRicezione).FirstOrDefault();
                if (artDescr != null && richiestaDescrReg.area != null)
                {
                    rec.recordInTracciato![keyDescrizioneRegionale] = true;
                }
                else
                {
                    rec.recordInTracciato![keyDescrizioneRegionale] = false;
                }

                if (artDescr != null && richiestaDescrReg.canale != null)
                {
                    rec.recordInTracciato[keyDescrizioneCanale] = true;
                }
                else
                {
                    rec.recordInTracciato[keyDescrizioneCanale] = false;
                }

                if (artDescr != null && richiestaDescrReg.custom != null)
                {
                    rec.recordInTracciato[keyDescrizioneCustom] = true;
                }
                else
                {
                    rec.recordInTracciato[keyDescrizioneCustom] = false;
                }

                if (artDescr != null)
                {
                    rec.recordRevisionato = artDescr;
                }
            }
            else
            {
                ////Console.WriteLine("### -> getDesccrizioen step3_1");

                List<ArticoliDescrizioni> descrListPerCustom = new List<ArticoliDescrizioni>();
                //si prova una ricerca annidata a partire dal tracciato
                descrListPerCustom = artDescrList!.Where(g => g.Area == tItem!.Area && g.Canale == tItem.Canale && g.Custom != null).OrderByDescending(o => o.DataUltimaRicezione).ToList();
                if (descrListPerCustom.Count > 0)
                {
                    artDescr = descrListPerCustom[0];
                }
                else
                {
                    descrListPerCustom = artDescrList!.Where(g => g.Area == tItem!.Area && g.Canale == tItem.Canale && g.Custom == null).OrderByDescending(o => o.DataUltimaRicezione).ToList();

                    if (descrListPerCustom.Count > 0)
                    {
                        artDescr = descrListPerCustom[0];
                    }
                    else
                    {
                        artDescr = null;
                    }
                }

                ////Console.WriteLine("### -> getDesccrizioen step3_2");
                if (artDescr == null)
                {
                    //se siamo qui non esiste una corrispondenza per area/canale della descrizione
                    //proviamo solo per area poichè noi abbiamo deciso che avrà la precedenza sul solo canale
                    ////Console.WriteLine("### -> getDesccrizioen step3_3");
                    descrListPerCustom = artDescrList!.Where(g => g.Area == tItem!.Area && g.Canale == null && g.Custom != null).OrderByDescending(o => o.DataUltimaRicezione).ToList();
                    if (descrListPerCustom.Count > 0)
                    {
                        artDescr = descrListPerCustom[0];
                    }
                    else
                    {
                        descrListPerCustom = artDescrList!.Where(g => g.Area == tItem!.Area && g.Canale == null && g.Custom == null).OrderByDescending(o => o.DataUltimaRicezione).ToList();

                        if (descrListPerCustom.Count > 0)
                        {
                            artDescr = descrListPerCustom[0];
                        }
                        else
                        {
                            artDescr = null;
                        }
                    }
                    //artDescr = artItem.ArticoliDescrizionis.Where(g => g.Area == tItem.Area).OrderByDescending(o => o.DataUltimaRicezione).FirstOrDefault();
                    ////Console.WriteLine("### -> getDesccrizioen step3_4");
                    if (artDescr == null)
                    {
                        //proviamo a cercarla solo per canale
                        descrListPerCustom = artDescrList!.Where(g => g.Canale == tItem!.Canale && g.Area == null && g.Custom != null).OrderByDescending(o => o.DataUltimaRicezione).ToList();
                        if (descrListPerCustom.Count > 0)
                        {
                            artDescr = descrListPerCustom[0];
                        }
                        else
                        {
                            descrListPerCustom = artDescrList!.Where(g => g.Canale == tItem!.Canale && g.Area == null && g.Custom == null).OrderByDescending(o => o.DataUltimaRicezione).ToList();

                            if (descrListPerCustom.Count > 0)
                            {
                                artDescr = descrListPerCustom[0];
                            }
                            else
                            {
                                artDescr = null;
                            }
                        }

                        //artDescr = artItem.ArticoliDescrizionis.Where(g => g.Canale == tItem.Canale).OrderByDescending(o => o.DataUltimaRicezione).FirstOrDefault();
                        ////Console.WriteLine("### -> getDesccrizioen step3_5");
                        if (artDescr == null)
                        {
                            //usiamo la nazionale già impostata (Se esiste davvero)
                            artDescr = naz;// rec.recordRevisionato;
                            //artDescr = artItem.ArticoliDescrizionis.Where(g => g.Canale == null && g.Area == null).OrderByDescending(o => o.DataUltimaRicezione).FirstOrDefault();
                            rec.recordInTracciato![keyDescrizioneRegionale] = false;
                            rec.recordInTracciato[keyDescrizioneCanale] = false;
                            rec.recordInTracciato[keyDescrizioneCustom] = false;
                        }
                        else
                        {
                            rec.recordInTracciato![keyDescrizioneRegionale] = false;
                            rec.recordInTracciato[keyDescrizioneCanale] = true;
                            rec.recordInTracciato[keyDescrizioneCustom] = false;

                        }
                    }
                    else
                    {
                        rec.recordRevisionato = artDescr;
                        rec.recordInTracciato![keyDescrizioneRegionale] = true;
                        rec.recordInTracciato[keyDescrizioneCanale] = false;
                        rec.recordInTracciato[keyDescrizioneCustom] = false;

                    }
                }
                else
                {
                    rec.recordRevisionato = artDescr;
                    rec.recordInTracciato![keyDescrizioneRegionale] = true;
                    rec.recordInTracciato[keyDescrizioneCanale] = true;
                    rec.recordInTracciato[keyDescrizioneCustom] = false;

                }
            }



            //Salvo le descrizioni nelle chiavi relative Tracciato
            rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr1Tracciato] = rec.recordInTracciato.ContainsKey(descr1Key) ? rec.recordInTracciato[descr1Key] : "";
            rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr2Tracciato] = rec.recordInTracciato.ContainsKey(descr2Key) ? rec.recordInTracciato[descr2Key] : "";
            rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr3Tracciato] = rec.recordInTracciato.ContainsKey(descr3Key) ? rec.recordInTracciato[descr3Key] : "";
            rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescr4Tracciato] = rec.recordInTracciato.ContainsKey(descr4Key) ? rec.recordInTracciato[descr4Key] : "";

            if (artDescr != null)
            {
                if (itemsGruppo == null || itemsGruppo.Count == 0)
                {

                    rec.recordInTracciato[descr1Key] = artDescr.Descrizione1!;
                    rec.recordInTracciato[descr2Key] = artDescr.Descrizione2!;
                    rec.recordInTracciato[descr3Key] = artDescr.Descrizione3!;
                    rec.recordInTracciato[descr4Key] = artDescr.Descrizione4!;

                    ////Console.WriteLine(rec.recordInTracciato[k_cod].ToString() + " . " +  descr2Key + " -> " + artDescr.Descrizione2);

                    if (artDescr.DescrizioneIndd != null)
                        rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrIndd] = artDescr.DescrizioneIndd;
                    if (artDescr.Peso != null)
                        rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrPeso] = artDescr.Peso.Value;
                    if (artDescr.Um != null)
                        rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrUm] = artDescr.Um;
                    if (artDescr.Extra != null)
                        rec.recordInTracciato[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrExtra] = JsonConvert.DeserializeObject<JObject>(artDescr.Extra)!;
                }
                else
                {
                    Dictionary<string, object> dictDescrGruppo = new Dictionary<string, object>();
                    dictDescrGruppo[descr1Key] = artDescr.Descrizione1!;
                    dictDescrGruppo[descr2Key] = artDescr.Descrizione2!;
                    dictDescrGruppo[descr3Key] = artDescr.Descrizione3!;
                    dictDescrGruppo[descr4Key] = artDescr.Descrizione4!;

                    ////Console.WriteLine(rec.recordInTracciato[k_cod].ToString() + " . " +  descr2Key + " -> " + artDescr.Descrizione2);

                    if (artDescr.DescrizioneIndd != null)
                        dictDescrGruppo[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrIndd] = artDescr.DescrizioneIndd;
                    if (artDescr.Peso != null)
                        dictDescrGruppo[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrPeso] = artDescr.Peso.Value;
                    if (artDescr.Um != null)
                        dictDescrGruppo[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrUm] = artDescr.Um;
                    if (artDescr.Extra != null)
                        dictDescrGruppo[Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrExtra] = JsonConvert.DeserializeObject<JObject>(artDescr.Extra)!;
                    rec.recordInTracciato[GLOBAL_VARIABLES.keyXMLDescrizioneGruppo] = dictDescrGruppo;
                }

            }

            if (itemsGruppo != null)
            {

                foreach (var itemGruppo in itemsGruppo)
                {
                    Dictionary<string, object>? itemGruppoData = itemGruppo.recordInTracciato;

                    if (artDescr != null)
                    {
                        //Quando esce una descrizione di gruppo, propago le info PESO e UM su tutte le ref del gruppo
                        string kUmGruppo = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrUmGruppo;
                        string kPesoGruppo = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrPesoGruppo;
                        string kPeso = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrPeso;
                        string kUm = Enum.GetName(AddestramentoRuoli.Descrizioni) + "." + GLOBAL_VARIABLES.keyDescrUm;
                        if (rec.recordInTracciato.ContainsKey(kPeso))
                            itemGruppoData![kPesoGruppo] = rec.recordInTracciato[kPeso];
                        if (rec.recordInTracciato.ContainsKey(kUm))
                            itemGruppoData![kUmGruppo] = rec.recordInTracciato[kUm];
                    }

                    //Console.WriteLine($"Imposto lo stato selezione di elemento del gruppo {itemGruppo.recordInTracciato[k_codgruppo].ToString()} a -> {itemGruppo.statoSelezione}");
                    //itemGruppoData[GLOBAL_VARIABLES.keyXMLSelezione] = itemGruppo.statoSelezione;
                }
            }


            return rec;
        }

        public ArticoloInRevisione getFoto(List<ArticoliFoto> artFotoList, ArticoloInRevisione rec, DatiRegionali? richiestaFotoReg = null, PromoTracciati? tItem = null)
        {

            string keyFotoRegionale = GLOBAL_VARIABLES.keyFotoRegionale;
            string keyFotoCanale = GLOBAL_VARIABLES.keyFotoCanale;
            string _key_foto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoNome;
            string keyGuidFoto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoGuidId;
            string keyHash = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoHash;
            string keyIdFoto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyId;

            ArticoliFoto? naz = null;

            if (artFotoList != null && artFotoList.Count > 0)
            {
                naz = artFotoList.Find(f => f.Area == null && f.Canale == null && f.Attiva == true);
                if (naz != null)
                {
                    rec.recordInTracciato[_key_foto] = naz.NomeReale;
                    rec.recordInTracciato[keyGuidFoto] = naz.GuidId;
                    rec.recordInTracciato[keyHash] = naz.Hash;
                    rec.recordInTracciato[keyIdFoto] = naz.Id;
                    rec.hasFoto = 1;
                }
                else
                {
                    rec.recordInTracciato[_key_foto] = "";
                    rec.recordInTracciato[keyGuidFoto] = "";
                    rec.recordInTracciato[keyHash] = "";
                    rec.recordInTracciato[keyIdFoto] = 0;
                    return rec;
                }
            }
            else
            {
                rec.recordInTracciato[_key_foto] = "";
                rec.recordInTracciato[keyGuidFoto] = "";
                rec.recordInTracciato[keyHash] = "";
                rec.recordInTracciato[keyIdFoto] = 0;
                return rec;
            }

            ////Console.WriteLine("### -> getDesccrizioen step3");

            ArticoliFoto? artFoto = null;
            if (richiestaFotoReg != null)
            {
                artFoto = artFotoList!.Where(g => (g.Area == richiestaFotoReg.area || g.Area == null && richiestaFotoReg.area == null) && (g.Canale == richiestaFotoReg.canale || g.Canale == null && richiestaFotoReg.canale == null)).OrderByDescending(o => o.DataModifica).FirstOrDefault();
                if (artFoto != null && richiestaFotoReg.area != null)
                {
                    rec.recordInTracciato![keyFotoRegionale] = true;
                }
                else
                {
                    rec.recordInTracciato![keyFotoRegionale] = false;
                }

                if (artFoto != null && richiestaFotoReg.canale != null)
                {
                    rec.recordInTracciato[keyFotoCanale] = true;
                }
                else
                {
                    rec.recordInTracciato[keyFotoCanale] = false;
                }

                if (artFoto != null)
                {
                    rec.recordInTracciato[_key_foto] = artFoto.NomeReale;
                    rec.recordInTracciato[keyGuidFoto] = artFoto.GuidId;
                    rec.recordInTracciato[keyHash] = artFoto.Hash;
                    rec.hasFoto = 1;
                }
            }
            else
            {

                List<ArticoliFoto> fotoListPerCustom = new List<ArticoliFoto>();
                //si prova una ricerca annidata a partire dal tracciato
                fotoListPerCustom = artFotoList!.Where(g => g.Area == tItem!.Area && g.Canale == tItem.Canale && g.Attiva == true).OrderByDescending(o => o.DataModifica).ToList();
                if (fotoListPerCustom.Count > 0)
                {
                    artFoto = fotoListPerCustom[0];
                }


                if (artFoto == null)
                {
                    //se siamo qui non esiste una corrispondenza per area/canale della foto
                    //proviamo solo per area poichè noi abbiamo deciso che avrà la precedenza sul solo canale
                    fotoListPerCustom = artFotoList!.Where(g => g.Area == tItem!.Area && g.Canale == null && g.Attiva == true).OrderByDescending(o => o.DataModifica).ToList();
                    if (fotoListPerCustom.Count > 0)
                    {
                        artFoto = fotoListPerCustom[0];
                    }

                    if (artFoto == null)
                    {
                        //proviamo a cercarla solo per canale
                        fotoListPerCustom = artFotoList!.Where(g => g.Canale == tItem!.Canale && g.Area == null && g.Attiva == true).OrderByDescending(o => o.DataModifica).ToList();
                        if (fotoListPerCustom.Count > 0)
                        {
                            artFoto = fotoListPerCustom[0];
                        }

                        if (artFoto == null)
                        {
                            //usiamo la nazionale già impostata (Se esiste davvero)
                            artFoto = naz;
                            rec.recordInTracciato[_key_foto] = artFoto.NomeReale;
                            rec.recordInTracciato[keyGuidFoto] = artFoto.GuidId;
                            rec.recordInTracciato[keyHash] = artFoto.Hash;
                            rec.hasFoto = 1;
                            rec.recordInTracciato[keyIdFoto] = artFoto.Id;

                            rec.recordInTracciato![keyFotoRegionale] = false;
                            rec.recordInTracciato[keyFotoCanale] = false;
                        }
                        else
                        {
                            rec.recordInTracciato[_key_foto] = artFoto.NomeReale;
                            rec.recordInTracciato[keyGuidFoto] = artFoto.GuidId;
                            rec.recordInTracciato[keyHash] = artFoto.Hash;
                            rec.hasFoto = 1;
                            rec.recordInTracciato[keyIdFoto] = artFoto.Id;

                            rec.recordInTracciato![keyFotoRegionale] = false;
                            rec.recordInTracciato[keyFotoCanale] = true;

                        }
                    }
                    else
                    {
                        rec.recordInTracciato[_key_foto] = artFoto.NomeReale;
                        rec.recordInTracciato[keyGuidFoto] = artFoto.GuidId;
                        rec.recordInTracciato[keyHash] = artFoto.Hash;
                        rec.hasFoto = 1;
                        rec.recordInTracciato[keyIdFoto] = artFoto.Id;

                        rec.recordInTracciato![keyFotoRegionale] = true;
                        rec.recordInTracciato[keyFotoCanale] = false;

                    }
                }
                else
                {
                    rec.recordInTracciato[_key_foto] = artFoto.NomeReale;
                    rec.recordInTracciato[keyGuidFoto] = artFoto.GuidId;
                    rec.recordInTracciato[keyHash] = artFoto.Hash;
                    rec.hasFoto = 1;
                    rec.recordInTracciato[keyIdFoto] = artFoto.Id;

                    rec.recordInTracciato![keyFotoRegionale] = true;
                    rec.recordInTracciato[keyFotoCanale] = true;
                }
            }

            return rec;
        }


        public List<ArticoloInRevisione> etichettaRecords(List<ArticoloInRevisione> tRecordsJson, MenaboController menaboController)
        {

            //Console.WriteLine("Inizio etichettatura records");

            DbDeclinazioneMeccaniche dbMeccs = exClass.getDeclinazioneMeccaniche();
            DbFrameworkCss dbFCss = exClass.getFrameworkCss();

            string error = "";
            int count = 0;

            //Adesso per ogni record definisco meccaniche dato e visual
            for (int i = 0; i < tRecordsJson.Count; i++)
            {
                try
                {
                    var item = tRecordsJson[i];

                    //if (item.isGruppo)
                    //{
                    //    continue;
                    //}

                    Stopwatch part_sub1 = new Stopwatch();
                    Stopwatch part_sub2 = new Stopwatch();

                    part_sub1.Start();
                    //Identifico meccanica
                    var recordPostMecc = menaboController.IdentificaMeccanicaRecord(item, dbMeccs);
                    item.recordInTracciato!.Add(GLOBAL_VARIABLES.combinazioneMeccanica, recordPostMecc.meccanicheValide);
                    item.recordInTracciato.Add(GLOBAL_VARIABLES.combinazioneAssegnata, recordPostMecc.meccanicaAssegnata);
                    item.recordInTracciato.Add(GLOBAL_VARIABLES.meccanicaInvalidata, recordPostMecc.meccanicaInvalidata);

                    part_sub1.Stop();
                    part_sub1.ToString();
                    part_sub2.Start();
                    //Identifico meccanica VISUAL
                    var codiceBox = menaboController.IdentificaCodiceBox(item, dbFCss);
                    item.recordInTracciato.Add(GLOBAL_VARIABLES_FICO.codiceBox, codiceBox);
                    part_sub2.Stop();

                    "res".ToString();
                    count++;
                }
                catch (Exception ex)
                {
                    error = ex.ToString();
                    continue;
                }
            }

            //Console.WriteLine("Fine etichettatura records. ("+count+") - Errori? " + error);

            return tRecordsJson;


        }

        //public TracciatoResultKit esportaConLogicheDiAgenzia(FicoCombinazioneKit kit, List<FicoContextField> promoContext, List<FicoContextField> tracciatoContext, List<ArticoloInKit> recordsFiltrati, FicoCombinazioneKitReadMode mode, string agenziaFunc)
        public TracciatoResultKit esportaConLogicheDiAgenzia(FicoRuntimeKit kit, List<FicoContextField> promoContext, List<FicoContextField> tracciatoContext, List<ArticoloInKit> recordsFiltrati, FicoCombinazioneKitReadMode mode, string agenziaFunc)
        {
            IstantaController icItem = new IstantaController(this.connString, this.extarnalLibPath, this.extarnalSourcePath, this._dbContextFactory);


            Dictionary<string, object> objParams = new Dictionary<string, object>();
            objParams.Add("promoContext", promoContext);
            objParams.Add("tracciatoContext", tracciatoContext);
            objParams.Add("tracciato", recordsFiltrati);
            objParams.Add("kit", kit);
            objParams.Add("readMode", mode);

            TracciatoResultKit result = new TracciatoResultKit();


            //I20-1062: il risultato non e' mai piu' null. Se il formato non e' ne' PoP ne' Volantino
            //agenziaFunc e' vuoto, e se il cliente non ha il metodo execLibFunction restituisce "":
            //in tutti e due i casi il cast dava null e il chiamante si rompeva su result.errors con
            //un NullReferenceException. Ora errors dice quale metodo, di quale cliente.
            string metodo = $"AgenziaLib.{this.ficoConf.Value.nomeCliente}.{agenziaFunc}";
            try
            {
                if (string.IsNullOrEmpty(agenziaFunc))
                {
                    result.errors = $"nessuna esportazione di agenzia per il formato {kit.guidFormato}: non e' ne' PoP ne' Volantino.";
                }
                else
                {
                    result = icItem.execLibFunction(metodo, objParams) as TracciatoResultKit
                        ?? new TracciatoResultKit() { errors = $"{metodo} non esiste in AgenziaLib.dll, o non restituisce un TracciatoResultKit." };
                }
            }
            catch (Exception ex)
            {
                //Le eccezioni della dll arrivano dentro una TargetInvocationException: il messaggio
                //utile e' in quella interna. La traccia completa resta nel log.
                Console.WriteLine($"Errore in {metodo}: " + ex.ToString());
                Exception radice = DescrizioneErrori.Radice(ex);
                string? punto = DescrizioneErrori.PuntoNelCodice(radice);
                result = new TracciatoResultKit() { errors = $"{metodo}: {radice.GetType().Name}" + (punto != null ? $" in {punto}" : "") + $" - {radice.Message}" };
            }

            return result;
        }

        /// <summary>
        /// Chiave della mappa noRender: l'opzione appartiene alla singola foto primaria/secondaria
        /// di un box, quindi va qualificata dal codice gruppo oltre che dal codice referenza.
        /// </summary>
        private static string chiaveNoRenderFoto(string? codiceGruppo, string? codRef)
        {
            return (codiceGruppo ?? "") + "|" + (codRef ?? "");
        }

        /// <summary>
        /// I20-1088: la chiave con cui i meta letti dalla riga della lavorazione si ritrovano sui record
        /// dopo l'export di agenzia. I meta sono dell'impaginazione, non del codice gruppo: lo stesso
        /// gruppo impaginato due volte (idRec diversi) ha meta distinti. Un record senza idRec resta
        /// sul solo codice gruppo.
        /// </summary>
        public static string chiaveDellImpaginazione(string? codiceGruppo, long idRec)
        {
            return idRec > 0 ? (codiceGruppo ?? "") + "#" + idRec : (codiceGruppo ?? "");
        }

        /// <summary>
        /// I20-1089: annota nel record una primaria/secondaria ("selezione") o una foto ("foto") che un
        /// meta cambia, con il valore del dato e quello del meta: il Plugin le mostra fra i meta del box.
        /// Se il meta non cambia niente non si annota; la stessa referenza annotata di nuovo sostituisce
        /// la voce di prima.
        /// </summary>
        public static void annotaSostituzioneFoto(Dictionary<string, object>? record, string tipo, string? codRef, object? originale, object? modificato, bool ereditata)
        {
            if (record == null)
                return;
            var prima = originale?.ToString();
            var dopo = modificato?.ToString();
            if (prima == dopo)
                return;

            var sostituzioni = record.TryGetValue(GLOBAL_VARIABLES.keyMetaFoto, out var valore) && valore is List<SostituzioneFotoDaMeta> lista
                ? lista
                : new List<SostituzioneFotoDaMeta>();
            sostituzioni.RemoveAll(st => st.tipo == tipo && st.codRef == codRef);
            sostituzioni.Add(new SostituzioneFotoDaMeta { tipo = tipo, codRef = codRef, originale = prima, modificato = dopo, ereditata = ereditata });
            record[GLOBAL_VARIABLES.keyMetaFoto] = sostituzioni;
        }

        /// <summary>
        /// TASK-60aaf10d: mette nel record la foto scelta in un meta, della lavorazione o ereditata da
        /// una passata. Prima i due punti ripetevano lo stesso codice e cambiavano nome e guid ma non
        /// l'impronta: il Plugin confrontava il box con l'hash della foto di prima e segnalava "non
        /// corrispondente" la foto scelta. Per l'agenzia in cui comanda il tracciato la scelta vale
        /// solo finche' la lista indica la foto che indicava quando e' stata fatta.
        /// </summary>
        private void applicaFotoDaMeta(Dictionary<string, object> record, RevisioneFotoFromIndd fotoScelta, bool ereditata)
        {
            string keyNome = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoNome;
            string keyGuid = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoGuidId;
            string keyHash = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoHash;
            string keyIsMeta = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoIsMeta;

            record.TryGetValue(Utility.FotoDaTracciato.ChiaveNomeDaTracciato, out var nomeDellaListaOggi);
            if (!Utility.FotoDaTracciato.SceltaDaApplicare(SingletonConfiguration.DbPluginAgenzia?.DB?.fotoDaTracciato, fotoScelta.nomeFotoTracciato, nomeDellaListaOggi?.ToString()))
            {
                //L'ultima lista comanda: indica un'altra foto, la scelta non vale piu'.
                record[keyIsMeta] = false;
                return;
            }

            //TASK-6fb580d3: la foto caricata solo per la lavorazione non e' nell'archivio
            //dell'articolo e il meta la porta tutta; l'archivio si legge solo per i meta senza
            //impronta, cercando la riga per GUID. Prima si cercava sempre per nome, e con piu'
            //foto omonime si prendeva una riga qualunque.
            var fotoDelMeta = FotoSceltaPerLavorazione.Risolvi(fotoScelta, () => this.ctx.ArticoliFotos
                .Include(f => f.IdArticoloNavigation)
                .Where(f => f.IdArticoloNavigation.Codice == fotoScelta.codRef)
                .ToList());
            if (fotoDelMeta == null)
            {
                record[keyIsMeta] = false;
                return;
            }

            record.TryGetValue(keyNome, out var fotoDelDato);
            annotaSostituzioneFoto(record, "foto", fotoScelta.codRef, fotoDelDato, fotoDelMeta.Nome, ereditata);
            record[keyGuid] = fotoDelMeta.GuidId;
            record[keyNome] = fotoDelMeta.Nome;
            record[keyHash] = fotoDelMeta.Hash;
            record[keyIsMeta] = true;
            if (!ereditata)
            {
                record[Utility.FotoDaTracciato.ChiaveOrigine] = Utility.FotoDaTracciato.OrigineLavorazione;
            }
        }

        /// <summary>
        /// Riporta l'opzione noRender letta dai meta della lavorazione sulle voci foto del box.
        /// noRender non e' un dato del record: vive solo dentro membriGruppoFoto, cioe' sulle
        /// primarie/secondarie contenute nel box, mai sul record contenitore.
        /// </summary>
        public static void applicaNoRenderAiMembriGruppoFoto(List<ArticoloInKit>? records, Dictionary<string, bool>? noRenderPerRef)
        {
            if (records == null || noRenderPerRef == null || noRenderPerRef.Count == 0)
                return;

            var keyCodGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;

            foreach (var record in records)
            {
                if (record?.recordInTracciato == null)
                    continue;

                if (!record.recordInTracciato.TryGetValue(GLOBAL_VARIABLES.keyMembriGruppoFoto, out var membriObj))
                    continue;

                if (membriObj is not List<FotoElementoGruppo> membri)
                    continue;

                record.recordInTracciato.TryGetValue(keyCodGruppo, out var codGruppoObj);
                var codGruppo = codGruppoObj?.ToString();

                foreach (var membro in membri)
                {
                    if (noRenderPerRef.TryGetValue(chiaveNoRenderFoto(chiaveDellImpaginazione(codGruppo, record.IdRec), membro.codRef), out var noRender))
                    {
                        membro.noRender = noRender;
                    }
                }
            }
        }

        /// <summary>
        /// Le foto stanno nella stessa struttura degli altri elementi, con il codice referenza
        /// per chiave: da li' si ricava la mappa che alimenta membriGruppoFoto.
        /// </summary>
        private static void raccogliNoRenderDelleFoto(string? codiceGruppo, List<RevisioneNoRenderFromIndd>? elementi, Dictionary<string, bool>? noRenderPerRef)
        {
            if (elementi == null || noRenderPerRef == null)
                return;

            foreach (var elemento in elementi.Where(e => e.tipo == TipoElementoBox.Foto && !string.IsNullOrEmpty(e.chiave)))
            {
                noRenderPerRef[chiaveNoRenderFoto(codiceGruppo, elemento.chiave)] = true;
            }
        }

        /// <summary>
        /// Riporta sul box gli elementi messi in noRender dall'operatore: campi, loghi, foto extra.
        /// A differenza delle foto primarie/secondarie, che viaggiano dentro membriGruppoFoto,
        /// questi elementi non hanno un contenitore proprio nel record: li consegniamo al Plugin
        /// sotto la chiave noRenderElementi del record del box.
        /// </summary>
        public static void applicaNoRenderAgliElementiDelBox(List<ArticoloInKit>? records, Dictionary<string, List<RevisioneNoRenderFromIndd>>? elementiPerGruppo)
        {
            if (records == null || elementiPerGruppo == null || elementiPerGruppo.Count == 0)
                return;

            var keyCodGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;

            foreach (var record in records)
            {
                if (record?.recordInTracciato == null)
                    continue;

                record.recordInTracciato.TryGetValue(keyCodGruppo, out var codGruppoObj);
                var codGruppo = codGruppoObj?.ToString();
                if (codGruppo == null)
                    continue;

                if (elementiPerGruppo.TryGetValue(chiaveDellImpaginazione(codGruppo, record.IdRec), out var elementi) && elementi.Count > 0)
                {
                    record.recordInTracciato[GLOBAL_VARIABLES.keyNoRenderElementi] = elementi;
                }
            }
        }

        /// <summary>
        /// I20-1077: mette nei campi compilati dei record (e del loro sottogruppo) i testi del box
        /// scelti dall'operatore per questa lavorazione (MetaPromoLavorazioni.applicaTestiDalBoxAiCampi).
        /// Si chiama dopo l'export di agenzia, che e' quando i campi compilati esistono.
        /// I20-1088: i testi sono dell'impaginazione (chiaveDellImpaginazione). Accanto ai campi, sotto
        /// testiDalBox, lo stato di ogni meta con la versione attuale del record (versioni, per idRec),
        /// da cui il Plugin capisce se segnalarlo. I meta che il server compone gia' non si
        /// restituiscono: tornano, per chiave, i campi da togliere dalla riga della lavorazione.
        /// </summary>
        public static Dictionary<string, HashSet<string>> applicaTestiDalBox(List<ArticoloInKit>? records, Dictionary<string, List<TestoDalBox>>? perGruppo, Dictionary<long, byte>? versioni = null)
        {
            var allineati = new Dictionary<string, HashSet<string>>();
            if (records == null || perGruppo == null || perGruppo.Count == 0)
                return allineati;

            var keyCodGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;

            foreach (var record in records)
            {
                if (record?.recordInTracciato == null)
                    continue;

                record.recordInTracciato.TryGetValue(keyCodGruppo, out var codGruppoObj);
                var codGruppo = codGruppoObj?.ToString();
                if (codGruppo == null)
                    continue;
                var chiave = chiaveDellImpaginazione(codGruppo, record.IdRec);
                if (!perGruppo.TryGetValue(chiave, out var testi) || testi == null || testi.Count == 0)
                    continue;

                byte? versioneAttuale = null;
                if (versioni != null && versioni.TryGetValue(record.IdRec, out var versione))
                    versioneAttuale = versione;

                var stati = applicaTestiDalBoxAiCampiDi(record.recordInTracciato, testi, versioneAttuale);
                if (record.sottogruppo != null)
                    stati.AddRange(applicaTestiDalBoxAiCampiDi(record.sottogruppo, testi, versioneAttuale));

                //Un meta e' superato solo se il server compone il suo testo dovunque il campo c'e'.
                foreach (var label in stati.Where(st => st.allineato).Select(st => st.label!).Distinct(StringComparer.OrdinalIgnoreCase))
                {
                    if (stati.Any(st => !st.allineato && string.Equals(st.label, label, StringComparison.OrdinalIgnoreCase)))
                        continue;
                    if (!allineati.TryGetValue(chiave, out var labels))
                        allineati[chiave] = labels = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    labels.Add(label);
                }
            }
            return allineati;
        }

        //I campi compilati di un record possono arrivare come lista, come JArray o come testo:
        //si portano a lista, si rimettono nel record e si cambiano li'. Lo stato dei meta non
        //superati va nel record, sotto testiDalBox.
        private static List<StatoTestoDalBox> applicaTestiDalBoxAiCampiDi(Dictionary<string, object> dati, List<TestoDalBox> testi, byte? versioneAttuale)
        {
            if (!dati.TryGetValue(GLOBAL_VARIABLES.keyCompiledFields, out var valore) || valore == null)
                return new List<StatoTestoDalBox>();

            List<CompiledField>? campi = valore as List<CompiledField>;
            if (campi == null)
            {
                if (valore is JArray elenco)
                    campi = elenco.ToObject<List<CompiledField>>();
                else if (valore is string testo)
                    campi = JsonConvert.DeserializeObject<List<CompiledField>>(testo);
                if (campi == null)
                    return new List<StatoTestoDalBox>();
                dati[GLOBAL_VARIABLES.keyCompiledFields] = campi;
            }

            var stati = MetaPromoLavorazioni.applicaTestiDalBoxAiCampi(campi, testi, versioneAttuale);
            var daSegnalare = stati.Where(st => !st.allineato).ToList();
            if (daSegnalare.Count > 0)
                dati[GLOBAL_VARIABLES.keyTestiDalBox] = daSegnalare;
            else
                dati.Remove(GLOBAL_VARIABLES.keyTestiDalBox);
            return stati;
        }

        /// <summary>
        /// I20-1088: la versione attuale dei record del tracciato, per idRec. Si legge solo per i
        /// record dei gruppi con meta di testo: senza, nessuna query.
        /// </summary>
        public Dictionary<long, byte> versioniDeiRecordConTesti(List<ArticoloInKit>? records, Dictionary<string, List<TestoDalBox>>? perGruppo)
        {
            if (records == null || perGruppo == null || perGruppo.Count == 0)
                return new Dictionary<long, byte>();

            var keyCodGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
            var ids = records
                .Where(r => r?.recordInTracciato != null && r.IdRec > 0)
                .Where(r => r.recordInTracciato.TryGetValue(keyCodGruppo, out var cg) && perGruppo.ContainsKey(chiaveDellImpaginazione(cg?.ToString(), r.IdRec)))
                .Select(r => r.IdRec)
                .Distinct()
                .ToList();
            if (ids.Count == 0)
                return new Dictionary<long, byte>();

            return this.ctx2.PromoTracciatiRecords.AsNoTracking()
                .Where(r => ids.Contains(r.Id))
                .Select(r => new { r.Id, r.Versione })
                .ToList()
                .ToDictionary(r => r.Id, r => r.Versione);
        }

        /// <summary>
        /// I20-1088: toglie dalle righe della lavorazione i meta dei testi che il server compone ormai
        /// da se': si fa scaricando la lista, una sola scrittura e solo se c'e' qualcosa da togliere.
        /// </summary>
        public void togliTestiDalBoxAllineati(Dictionary<string, HashSet<string>>? allineati, Dictionary<string, PromoLavorazioniRecord>? righe)
        {
            if (allineati == null || allineati.Count == 0 || righe == null)
                return;

            bool cambiato = false;
            foreach (var voce in allineati)
            {
                if (!righe.TryGetValue(voce.Key, out var riga) || riga?.Meta == null)
                    continue;
                var meta = MetaPromoLavorazioni.leggi(riga.Meta);
                if (meta == null || MetaPromoLavorazioni.togliTestiDalBox(meta, voce.Value) == 0)
                    continue;
                riga.Meta = JsonConvert.SerializeObject(meta);
                cambiato = true;
                IstantaLib.Utility.Logger.Log($"I20-1088 meta dei testi superati tolti da {voce.Key}: {string.Join(", ", voce.Value)}");
            }
            if (cambiato)
                this.ctx2.SaveChanges();
        }

        /// <summary>
        /// I20-1070: applica ai record le foto extra decise dall'operatore per questa lavorazione.
        /// Si chiama dopo l'export di agenzia, che e' quando Foto.ExtraAuto esiste. Sovrascrivi
        /// cambia il nome della foto con quella sigla; Aggiungi mette in Foto.ExtraAuto una voce che
        /// il dato non ha; Escludi la segna esclusa (ExtraAuto) o non attiva (Extra). Le decisioni
        /// restano nel record sotto extraLavorazione, cosi' il Plugin le mostra e le puo' togliere.
        /// </summary>
        public static void applicaExtraDellaLavorazione(List<ArticoloInKit>? records, Dictionary<string, List<RevisioneExtraLavorazioneFromIndd>>? perGruppo)
        {
            if (records == null || perGruppo == null || perGruppo.Count == 0)
                return;

            var keyCodGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
            var keyExtraAuto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoExtraAuto;
            var keyExtra = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoExtra;

            foreach (var record in records)
            {
                if (record?.recordInTracciato == null)
                    continue;

                record.recordInTracciato.TryGetValue(keyCodGruppo, out var codGruppoObj);
                var codGruppo = codGruppoObj?.ToString();
                if (codGruppo == null || !perGruppo.TryGetValue(chiaveDellImpaginazione(codGruppo, record.IdRec), out var voci) || voci == null || voci.Count == 0)
                    continue;

                var automatiche = listaTipizzata<LogoBollo>(record.recordInTracciato, keyExtraAuto);
                var manuali = listaTipizzata<LogoBollo_ExtraNoAuto>(record.recordInTracciato, keyExtra);
                //Le foto extra del gruppo sono quelle che il box del gruppo impagina: una decisione su
                //un'extra vale anche li'. Solo i record di un gruppo le hanno.
                if (record.recordInTracciato.ContainsKey(FotoExtraDiPiuArticoli.ChiaveExtraGruppo))
                    manuali = manuali.Concat(listaTipizzata<LogoBollo_ExtraNoAuto>(record.recordInTracciato, FotoExtraDiPiuArticoli.ChiaveExtraGruppo)).ToList();

                foreach (var voce in voci)
                {
                    if (string.IsNullOrWhiteSpace(voce.sigla))
                        continue;

                    switch (voce.azione)
                    {
                        case AzioneExtraLavorazione.Sovrascrivi:
                            if (string.IsNullOrWhiteSpace(voce.nome))
                                break;
                            foreach (var logo in automatiche.Where(l => l.sigla == voce.sigla))
                                logo.nome = voce.nome;
                            foreach (var extra in manuali.Where(e => stessaExtraManuale(e, voce.sigla)))
                                extra.nome = voce.nome;
                            break;

                        case AzioneExtraLavorazione.Aggiungi:
                            if (string.IsNullOrWhiteSpace(voce.nome) || automatiche.Any(l => l.sigla == voce.sigla))
                                break;
                            automatiche.Add(new LogoBollo
                            {
                                id = "",
                                nome = voce.nome,
                                guidId = voce.guidId ?? "",
                                sigla = voce.sigla,
                                dataModifica = "",
                                tipo = voce.tipoFoto > 0 ? (TipoFoto)voce.tipoFoto : (voce.tipo == TipoElementoBox.Logo ? TipoFoto.Logo : TipoFoto.Foto),
                                escluso = false
                            });
                            record.recordInTracciato[keyExtraAuto] = automatiche;
                            break;

                        case AzioneExtraLavorazione.Escludi:
                            foreach (var logo in automatiche.Where(l => l.sigla == voce.sigla))
                                logo.escluso = true;
                            foreach (var extra in manuali.Where(e => stessaExtraManuale(e, voce.sigla)))
                                extra.attiva = false;
                            break;
                    }
                }

                record.recordInTracciato[GLOBAL_VARIABLES.keyExtraLavorazione] = voci;
            }
        }

        /// <summary>
        /// I20-1082: la foto extra manuale di una decisione. La chiave e' la sigla; le extra caricate a
        /// mano non ne hanno, e per loro la chiave e' il nome del file, come nella label del box.
        /// </summary>
        public static bool stessaExtraManuale(LogoBollo_ExtraNoAuto? extra, string? chiave)
        {
            if (extra == null || string.IsNullOrWhiteSpace(chiave))
                return false;
            if (!string.IsNullOrWhiteSpace(extra.sigla))
                return extra.sigla == chiave;
            return extra.nome == chiave;
        }

        /// <summary>
        /// I20-1082, I20-1103: una riga di una lavorazione volantino con i suoi meta, come la legge un
        /// POP della stessa promo, area e canale. Meta e' null se la riga non ne ha.
        /// </summary>
        public class MetaDelVolantino
        {
            public int IdLavorazione { get; set; }
            public string? Codice { get; set; }
            public string? CodiceGruppo { get; set; }
            public long IdRecordTracciato { get; set; }
            public RevisioneMetaPromoLavorazioni? Meta { get; set; }
        }

        private static IEnumerable<string> codiciDelGruppo(string? codiceGruppo) =>
            (codiceGruppo ?? "").Split(',').Select(c => c.Trim()).Where(c => c != "");

        /// <summary>
        /// I20-1103: il corrispettivo nel volantino di un'impaginazione del POP, o null se il volantino
        /// della promo non ha la referenza. Il codice gruppo del POP puo' essere diverso da quello del
        /// volantino (sottogruppi): le righe si legano per codice della referenza, che deve stare fra i
        /// codici del gruppo del volantino. Le righe arrivano dal volantino piu' recente: vale il primo
        /// volantino che ha la referenza, e in quello la riga dello stesso record (lo stesso gruppo
        /// impaginato due volte), altrimenti la piu' recente. La riga vale anche senza meta: il POP
        /// allora non eredita niente.
        /// </summary>
        public static MetaDelVolantino? corrispettivoNelVolantino(IEnumerable<string>? codici, IEnumerable<long>? idRec, List<MetaDelVolantino>? volantino)
        {
            if (codici == null || volantino == null || volantino.Count == 0)
                return null;
            var cercati = new HashSet<string>(codici.Where(c => !string.IsNullOrWhiteSpace(c)).Select(c => c.Trim()));
            if (cercati.Count == 0)
                return null;

            var candidati = volantino
                .Where(v => v != null && codiciDelGruppo(v.CodiceGruppo).Append(v.Codice?.Trim() ?? "").Any(c => cercati.Contains(c)))
                .ToList();
            if (candidati.Count == 0)
                return null;

            var delVolantino = candidati.Where(v => v.IdLavorazione == candidati[0].IdLavorazione).ToList();
            var records = new HashSet<long>(idRec ?? Enumerable.Empty<long>());
            return delVolantino.FirstOrDefault(v => records.Contains(v.IdRecordTracciato)) ?? delVolantino[0];
        }

        /// <summary>
        /// I20-1103: i meta che il POP eredita dal corrispettivo: tutti, tranne le decisioni sulle foto
        /// extra prese solo per il volantino (I20-1082). Mai null; vuoto se il corrispettivo non ha meta.
        /// </summary>
        public static RevisioneMetaPromoLavorazioni metaPerIlPop(RevisioneMetaPromoLavorazioni? meta)
        {
            if (meta == null)
                return new RevisioneMetaPromoLavorazioni();
            var perTutto = meta.extraLavorazione?.Where(v => v != null && v.ambito == AmbitoDecisioneLavorazione.Tutto).ToList();
            return new RevisioneMetaPromoLavorazioni
            {
                campiOfferta = meta.campiOfferta,
                foto = meta.foto,
                ps = meta.ps,
                noRender = meta.noRender,
                extraLavorazione = perTutto != null && perTutto.Count > 0 ? perTutto : null,
                testiDalBox = meta.testiDalBox
            };
        }

        /// <summary>
        /// I20-1082, I20-1103: i meta che le impaginazioni del POP ereditano dal volantino, per chiave
        /// dell'impaginazione (chiaveDellImpaginazione) dei record come sono dopo l'export di agenzia.
        /// Una chiave c'e' quando il corrispettivo esiste, anche se i suoi meta sono vuoti: i meta del
        /// corrispettivo prendono il posto di quelli del POP.
        /// </summary>
        public static Dictionary<string, RevisioneMetaPromoLavorazioni> metaDelVolantinoPerIlPop(List<ArticoloInKit>? recordsPop, List<MetaDelVolantino>? volantino)
        {
            var perChiave = new Dictionary<string, RevisioneMetaPromoLavorazioni>();
            if (recordsPop == null || volantino == null || volantino.Count == 0)
                return perChiave;

            var keyCodGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
            var keyRefCodice = Enum.GetName(AddestramentoRuoli.Referenza) + "." + GLOBAL_VARIABLES.keyRefCodice;

            foreach (var record in recordsPop)
            {
                if (record?.recordInTracciato == null)
                    continue;
                record.recordInTracciato.TryGetValue(keyCodGruppo, out var codGruppoObj);
                var codGruppo = codGruppoObj?.ToString();
                if (string.IsNullOrWhiteSpace(codGruppo))
                    continue;
                var chiave = chiaveDellImpaginazione(codGruppo, record.IdRec);
                if (perChiave.ContainsKey(chiave))
                    continue;

                var codici = codiciDelGruppo(codGruppo).ToList();
                if (record.recordInTracciato.TryGetValue(keyRefCodice, out var codiceObj) && !string.IsNullOrWhiteSpace(codiceObj?.ToString()))
                    codici.Add(codiceObj!.ToString()!.Trim());

                var corrispettivo = corrispettivoNelVolantino(codici, new[] { record.IdRec }, volantino);
                if (corrispettivo != null)
                    perChiave[chiave] = metaPerIlPop(corrispettivo.Meta);
            }
            return perChiave;
        }

        /// <summary>
        /// I20-1103: mette i meta ereditati dal volantino al posto di quelli del POP, per ogni
        /// impaginazione che ha il corrispettivo: foto extra, noRender, testi. Le foto extra il POP le
        /// ha solo dal volantino (I20-1082), anche senza corrispettivo. I testi ereditati tornano fra
        /// le chiavi da applicare soltanto: nel POP non si segnalano e dal volantino non si tolgono.
        /// Primarie/secondarie e foto si applicano prima dell'export (updateDatiFromMetaPromoLavorazioni).
        /// </summary>
        public static HashSet<string> sostituisciConIMetaDelVolantino(Dictionary<string, RevisioneMetaPromoLavorazioni>? perChiave,
            Dictionary<string, bool>? noRenderPerRef, Dictionary<string, List<RevisioneNoRenderFromIndd>>? noRenderElementiPerGruppo,
            Dictionary<string, List<RevisioneExtraLavorazioneFromIndd>>? extraLavorazionePerGruppo, Dictionary<string, List<TestoDalBox>>? testiDalBoxPerGruppo,
            Dictionary<string, PromoLavorazioniRecord>? righeDeiTesti = null)
        {
            var testiEreditati = new HashSet<string>();
            extraLavorazionePerGruppo?.Clear();
            if (perChiave == null)
                return testiEreditati;

            foreach (var voce in perChiave)
            {
                var chiave = voce.Key;
                var meta = voce.Value;

                noRenderElementiPerGruppo?.Remove(chiave);
                if (noRenderPerRef != null)
                {
                    foreach (var foto in noRenderPerRef.Keys.Where(k => k.StartsWith(chiaveNoRenderFoto(chiave, ""), StringComparison.Ordinal)).ToList())
                        noRenderPerRef.Remove(foto);
                }
                if (meta.noRender != null && meta.noRender.Count > 0)
                {
                    if (noRenderElementiPerGruppo != null)
                        noRenderElementiPerGruppo[chiave] = meta.noRender;
                    raccogliNoRenderDelleFoto(chiave, meta.noRender, noRenderPerRef);
                }

                if (meta.extraLavorazione != null && meta.extraLavorazione.Count > 0 && extraLavorazionePerGruppo != null)
                    extraLavorazionePerGruppo[chiave] = meta.extraLavorazione;

                testiDalBoxPerGruppo?.Remove(chiave);
                righeDeiTesti?.Remove(chiave);
                if (meta.testiDalBox != null && meta.testiDalBox.Count > 0 && testiDalBoxPerGruppo != null)
                {
                    testiDalBoxPerGruppo[chiave] = meta.testiDalBox;
                    testiEreditati.Add(chiave);
                }
            }
            return testiEreditati;
        }

        /// <summary>
        /// I20-1103: nel POP i testi ereditati dal volantino stanno nei campi compilati e basta: il record
        /// (e il suo sottogruppo) non ne riporta lo stato sotto testiDalBox, cosi' il Plugin non li
        /// segnala da verificare. Si verificano e si risolvono nel volantino.
        /// </summary>
        /// <summary>
        /// Il meta della descrizione che un gruppo del volantino passa al POP vale solo per il cartello di
        /// gruppo (il sottogruppo), non per i cartelli singoli delle sue referenze, che hanno la propria
        /// descrizione. Toglie la descrizione dai testi ereditati dai singoli di un gruppo (codice gruppo
        /// con piu' codici), con liste nuove, senza toccare quelle condivise con le altre righe del
        /// volantino, e restituisce, per chiave dell'impaginazione, quella da dare al cartello di gruppo
        /// del record che lo porta. Le referenze singole tengono la descrizione: sono il proprio cartello.
        /// Le linee da 10 in su e i gruppi "vari" non hanno cartello di gruppo: per loro non passa.
        /// </summary>
        public static Dictionary<string, List<TestoDalBox>> descrizioneDelGruppoAlSoloCartello(List<ArticoloInKit>? recordsPop, Dictionary<string, RevisioneMetaPromoLavorazioni>? perChiave)
        {
            var perIlCartello = new Dictionary<string, List<TestoDalBox>>();
            if (recordsPop == null || perChiave == null || perChiave.Count == 0)
                return perIlCartello;

            var keyCodGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
            static bool eDescrizione(TestoDalBox? testo) =>
                testo != null && string.Equals((testo.label ?? "").Split('$')[0], "descrizione", StringComparison.OrdinalIgnoreCase);

            foreach (var record in recordsPop)
            {
                if (record?.recordInTracciato == null)
                    continue;
                record.recordInTracciato.TryGetValue(keyCodGruppo, out var codGruppoObj);
                var codGruppo = codGruppoObj?.ToString();
                if (string.IsNullOrWhiteSpace(codGruppo) || codiciDelGruppo(codGruppo).Count() < 2)
                    continue;
                var chiave = chiaveDellImpaginazione(codGruppo, record.IdRec);
                if (!perChiave.TryGetValue(chiave, out var meta) || meta?.testiDalBox == null)
                    continue;

                var descrizione = meta.testiDalBox.Where(eDescrizione).ToList();
                if (descrizione.Count == 0)
                    continue;
                var altri = meta.testiDalBox.Where(t => !eDescrizione(t)).ToList();
                meta.testiDalBox = altri.Count > 0 ? altri : null;
                if (record.sottogruppo != null)
                    perIlCartello[chiave] = descrizione;
            }
            return perIlCartello;
        }

        /// <summary>
        /// La descrizione ereditata da un gruppo del volantino, nel solo cartello di gruppo (il sottogruppo)
        /// del record che lo porta (descrizioneDelGruppoAlSoloCartello). Come gli altri testi ereditati si
        /// applica e basta: il cartello non ne riporta lo stato.
        /// </summary>
        public static void applicaDescrizioniAiCartelliDiGruppo(List<ArticoloInKit>? records, Dictionary<string, List<TestoDalBox>>? perIlCartello)
        {
            if (records == null || perIlCartello == null || perIlCartello.Count == 0)
                return;

            var keyCodGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
            foreach (var record in records)
            {
                if (record?.recordInTracciato == null || record.sottogruppo == null)
                    continue;
                record.recordInTracciato.TryGetValue(keyCodGruppo, out var codGruppoObj);
                if (!perIlCartello.TryGetValue(chiaveDellImpaginazione(codGruppoObj?.ToString(), record.IdRec), out var testi) || testi == null || testi.Count == 0)
                    continue;
                applicaTestiDalBoxAiCampiDi(record.sottogruppo, testi, null);
                record.sottogruppo.Remove(GLOBAL_VARIABLES.keyTestiDalBox);
            }
        }

        public static void togliStatoDeiTestiEreditati(List<ArticoloInKit>? records, ISet<string>? testiEreditati)
        {
            if (records == null || testiEreditati == null || testiEreditati.Count == 0)
                return;

            var keyCodGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
            foreach (var record in records)
            {
                if (record?.recordInTracciato == null)
                    continue;
                record.recordInTracciato.TryGetValue(keyCodGruppo, out var codGruppoObj);
                if (!testiEreditati.Contains(chiaveDellImpaginazione(codGruppoObj?.ToString(), record.IdRec)))
                    continue;
                record.recordInTracciato.Remove(GLOBAL_VARIABLES.keyTestiDalBox);
                record.sottogruppo?.Remove(GLOBAL_VARIABLES.keyTestiDalBox);
            }
        }

        /// <summary>
        /// I20-1082, I20-1103: le righe delle lavorazioni volantino con la stessa promo, area e canale
        /// di questa, dal volantino piu' recente e in ognuno dalla riga piu' recente, comprese quelle
        /// senza meta. Vuoto se la lavorazione non si trova o non ha promo.
        /// </summary>
        public List<MetaDelVolantino> metaDeiVolantiniDellaPromo(int idLavorazione)
        {
            var lavorazione = this.ctx2.PromoLavorazionis.FirstOrDefault(l => l.Id == idLavorazione);
            if (lavorazione == null || string.IsNullOrWhiteSpace(lavorazione.GuidPromo))
                return new List<MetaDelVolantino>();

            var volantini = this.ctx2.PromoLavorazionis
                .Where(l => l.Id != idLavorazione && l.GuidPromo == lavorazione.GuidPromo && l.GuidArea == lavorazione.GuidArea && l.GuidCanale == lavorazione.GuidCanale)
                .ToList()
                .Where(l => Formati.CercaTipo(!string.IsNullOrWhiteSpace(l.GuidFormato) ? l.GuidFormato : Utility.Main.getFicoRuntimeKit(l.Meta)?.guidFormato) == TipoLavorazione.Volantino)
                .OrderByDescending(l => l.RegisterDate)
                .Select(l => l.Id)
                .ToList();
            if (volantini.Count == 0)
                return new List<MetaDelVolantino>();

            return this.ctx2.PromoLavorazioniRecords.AsNoTracking()
                .Where(r => volantini.Contains(r.IdLavorazione))
                .ToList()
                .OrderBy(r => volantini.IndexOf(r.IdLavorazione))
                .ThenByDescending(r => r.RegisterDate)
                .Select(r => new MetaDelVolantino
                {
                    IdLavorazione = r.IdLavorazione,
                    Codice = r.Codice,
                    CodiceGruppo = r.CodiceGruppo,
                    IdRecordTracciato = r.IdRecordTracciato,
                    Meta = r.Meta != null ? MetaPromoLavorazioni.leggi(r.Meta) : null
                })
                .ToList();
        }

        /// <summary>
        /// La lista sotto una chiave del record, com'e' dopo l'export di agenzia (tipizzata) o come
        /// torna da una cache (JArray o testo JSON): in questi due casi la si riscrive tipizzata, cosi'
        /// le modifiche restano. Senza chiave, una lista vuota non legata al record.
        /// </summary>
        private static List<T> listaTipizzata<T>(Dictionary<string, object> record, string chiave)
        {
            if (!record.TryGetValue(chiave, out var valore) || valore == null)
                return new List<T>();
            if (valore is List<T> lista)
                return lista;

            List<T>? letta = null;
            if (valore is JArray array)
                letta = array.ToObject<List<T>>();
            else if (valore is string testo && testo.TrimStart().StartsWith("["))
                letta = JsonConvert.DeserializeObject<List<T>>(testo);

            if (letta == null)
                return new List<T>();
            record[chiave] = letta;
            return letta;
        }

        public List<ArticoloInKit> updateDatiFromMetaPromoLavorazioni(List<ArticoloInKit> artInkit, int idLavorazione, FicoRuntimeKit kit/*, bool confronto = false*/, Dictionary<string, bool>? noRenderPerRef = null, Dictionary<string, List<RevisioneNoRenderFromIndd>>? noRenderElementiPerGruppo = null, Dictionary<string, List<RevisioneExtraLavorazioneFromIndd>>? extraLavorazionePerGruppo = null, Dictionary<string, List<TestoDalBox>>? testiDalBoxPerGruppo = null, Dictionary<string, PromoLavorazioniRecord>? righeDeiTesti = null, List<MetaDelVolantino>? volantinoDelPop = null, PromoLavorazioniRecord? rigaDelBox = null)
        {
            var keyCodGruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
            var keyRefCodice = Enum.GetName(AddestramentoRuoli.Referenza) + "." + GLOBAL_VARIABLES.keyRefCodice;
            var keyStatoSelezione = GLOBAL_VARIABLES.keyXMLSelezione;
            string keyFotoGuid = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoGuidId;
            string keyFotoNome = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoNome;

            var kitGrouped = artInkit
                .GroupBy(f => new
                {
                    CodiceGruppo = RecordTracciato.Richiesto(f.recordInTracciato, keyCodGruppo, "dati dalle lavorazioni passate", $"il record {f.IdRec}").ToString(),
                    Label = f.label
                });

            foreach (var group in kitGrouped)
            {
                bool _debug = (group.Key.CodiceGruppo == "3150596,3150599,3150600,4831132,4831135");

                //I20-1088: la riga di questa impaginazione, non la prima del codice gruppo: lo stesso
                //gruppo impaginato due volte ha meta distinti.
                //TASK-bb04f9aa: anche le righe disattivate di questa lavorazione. Un box tolto dalla pagina
                //conserva i meta, e il gruppo non impaginato li ritrova: cosi' reimpaginandolo nasce com'era.
                //TASK-22d7fad2: mai i box derivati, che hanno meta propri: quelli valgono solo per la
                //scheda chiesta con il loro Id, che arriva qui in rigaDelBox.
                var righeDelGruppo = ctx2.PromoLavorazioniRecords.IgnoreQueryFilters().Where(f => f.CodiceGruppo! == group.Key.CodiceGruppo && idLavorazione == f.IdLavorazione && f.DerivatoDi == null).ToList();
                var promoLavorazione = RecordDellaLavorazione.PerLaLetturaConDisattivate(righeDelGruppo, group.Select(i => i.IdRec));
                if (rigaDelBox != null && string.Equals(rigaDelBox.CodiceGruppo, group.Key.CodiceGruppo, StringComparison.OrdinalIgnoreCase) && group.Any(i => i.IdRec == rigaDelBox.IdRecordTracciato))
                    promoLavorazione = rigaDelBox;
                var chiaviDelGruppo = group.Select(i => chiaveDellImpaginazione(group.Key.CodiceGruppo, i.IdRec)).Distinct().ToList();
                if (_debug)
                    Console.WriteLine($"Promo lavorazione di {idLavorazione} = {(promoLavorazione != null)}");
                RevisioneMetaPromoLavorazioni storeField = new RevisioneMetaPromoLavorazioni();
                //I20-1077: i testi del box valgono solo dal meta di questa lavorazione, non dal passato.
                bool metaDiQuestaLavorazione = promoLavorazione != null && promoLavorazione.Meta != null;
                //I20-1103: nel POP i meta vengono dal corrispettivo nel volantino della stessa promo, area
                //e canale, se c'e', anche vuoti: non dai meta del POP ne' dal passato.
                var corrispettivo = volantinoDelPop != null
                    ? corrispettivoNelVolantino(codiciDelGruppo(group.Key.CodiceGruppo).Concat(group.Select(i => i.recordInTracciato.TryGetValue(keyRefCodice, out var c) ? c?.ToString() ?? "" : "")), group.Select(i => i.IdRec), volantinoDelPop)
                    : null;
                if (corrispettivo != null)
                {
                    //Qui le primarie/secondarie e le foto, che decidono l'export di agenzia. noRender, foto
                    //extra e testi si legano dopo l'export (sostituisciConIMetaDelVolantino).
                    var ereditati = metaPerIlPop(corrispettivo.Meta);
                    //TASK-0ba7d005: P/S senza primaria non si ereditano, la foto si'.
                    storeField = new RevisioneMetaPromoLavorazioni { ps = MetaPromoLavorazioni.selezioniDaEreditare(ereditati.ps), foto = ereditati.foto };
                    metaDiQuestaLavorazione = false;
                }
                else if (promoLavorazione != null && promoLavorazione.Meta != null)
                {
                    //storeField = JsonConvert.DeserializeObject<List<RevisioneCampiOffertaFromIndd>>(plrItem.Meta);
                    storeField = MetaPromoLavorazioni.leggi(promoLavorazione.Meta)!;
                }
                else
                {
                    if (_debug)
                        Console.WriteLine($"Promo a cercare nel passato");

                    //Cerco il passato di questo codice
                    int giorniNelPassato = 365;
                    List<PromoLavorazioniRecord> _listPassato = ctx2.PromoLavorazioniRecords
                        .Include(i2 => i2.IdPromoLavorazioniNavigation).Include(i3 => i3.IdPromoTracciatiRecordNavigation)
                        .Where(f => f.IdLavorazione != idLavorazione && f.CodiceGruppo == group.Key.CodiceGruppo && f.RegisterDate >= DateTime.Now.AddDays(-giorniNelPassato)).OrderByDescending(f => f.RegisterDate).ToList();

                    //Prima cerco canale/area specifico MA lo cerco solo nei tipi di lavorazione VOL, solo li posso aver alterato i meta
                    //PromoLavorazioniRecord? plrInAC = _listPassato.OrderByDescending(o => o.RegisterDate).FirstOrDefault(p =>
                    //p.IdPromoLavorazioniNavigation.GuidArea == kit.guidArea && p.IdPromoLavorazioniNavigation.GuidCanale == kit.guidCanale &&
                    //SingletonConfiguration.DBFORMATI.source.FirstOrDefault(f => f.guidID == Utility.Main.getFicoRuntimeKit(p.IdPromoLavorazioniNavigation!.Meta).guidFormato).tipo == TipoLavorazione.Volantino);
                    
                    
                    //I20-1062: una lavorazione passata il cui formato non e' piu' in SourceFormati.json non
                    //si puo' dire Volantino, e si salta: prima dava NullReferenceException e fermava la scheda.
                    List<PromoLavorazioniRecord?> plrInACList = _listPassato.OrderByDescending(o => o.RegisterDate).Where(p =>
                    p.IdPromoLavorazioniNavigation != null &&
                    p.IdPromoLavorazioniNavigation.GuidArea == kit.guidArea && p.IdPromoLavorazioniNavigation.GuidCanale == kit.guidCanale &&
                    Formati.CercaTipo(Utility.Main.getFicoRuntimeKit(p.IdPromoLavorazioniNavigation.Meta)?.guidFormato) == TipoLavorazione.Volantino).ToList();


                    if (plrInACList.Count > 0)
                    {
                        var promoLavorazioneId = plrInACList[0].IdLavorazione;

                        var plrValidi = plrInACList.Where(f => f.IdLavorazione == promoLavorazioneId).ToList();
                        var plrInAC = plrValidi[0];
                        if (plrValidi.Count > 1)
                        {
                            //controlliamo la label
                            var labelCercata = group.Key.Label;

                            foreach (var plr in plrValidi)
                            {
                                if(plr.IdPromoTracciatiRecordNavigation.Label == labelCercata)
                                {
                                    plrInAC = plr;
                                    break;
                                }
                            }
                        }


                        if (plrInAC != null)
                        {
                            if (plrInAC.Meta != null)
                            {
                                if (_debug)
                                    Console.WriteLine($"Trovata roba");

                                //Prendo la foto e anche per le P/S da questo
                                RevisioneMetaPromoLavorazioni recPassato = MetaPromoLavorazioni.leggi(plrInAC.Meta)!;
                                //I20-1103: il noRender non si eredita dal passato: vale nella lavorazione
                                //in cui e' stato messo, e nei POP che lo prendono dal loro volantino.
                                //TASK-0ba7d005: P/S senza primaria non si ereditano: resta la selezione automatica.
                                var psDelPassato = MetaPromoLavorazioni.selezioniDaEreditare(recPassato.ps);
                                if (psDelPassato == null && recPassato.ps != null && recPassato.ps.Count > 0)
                                    Console.WriteLine($"P/S del gruppo {group.Key.CodiceGruppo} non ereditate dalla lavorazione {plrInAC.IdLavorazione}: non indicano una primaria.");
                                foreach (var item in group)
                                {
                                    if (psDelPassato != null && psDelPassato.Count > 0)
                                    {
                                        var psItem = psDelPassato.FirstOrDefault(f => f.codRef == item.recordInTracciato[keyRefCodice].ToString());
                                        if (psItem != null)
                                        {
                                            item.recordInTracciato.TryGetValue(keyStatoSelezione, out var statoDelDato);
                                            annotaSostituzioneFoto(item.recordInTracciato, "selezione", psItem.codRef, statoDelDato, (int)psItem.stato, true);
                                            item.recordInTracciato[keyStatoSelezione] = (int)psItem.stato;
                                        }
                                    }

                                    //TASK-60aaf10d: l'agenzia per cui comanda il tracciato non eredita la foto
                                    //dal passato (Edro21); le primarie/secondarie si', come prima.
                                    var fotoScelta = !Utility.FotoDaTracciato.FotoEreditabile(SingletonConfiguration.DbPluginAgenzia?.DB?.fotoDaTracciato)
                                        ? null
                                        : recPassato.foto?.FirstOrDefault(f => f.codRef == item.recordInTracciato[keyRefCodice].ToString() && f.tipo == TipoFoto.Foto);
                                    if (fotoScelta != null)
                                    {
                                        applicaFotoDaMeta(item.recordInTracciato, fotoScelta, true);
                                    }

                                    //Accorpare foto extra ereditate dalla lavorazione precedente

                                }
                            }
                        }



                    }
                    //else
                    //{
                    //    //Prendo in considerazione i P/S  della prima alterazione che vedo nel passato
                    //    PromoLavorazioniRecord? primodelpassato = _listPassato.FirstOrDefault();
                    //    if (primodelpassato != null)
                    //    {
                    //        if (primodelpassato.Meta != null)
                    //        {
                    //            RevisioneMetaPromoLavorazioni? recPassato = JsonConvert.DeserializeObject<RevisioneMetaPromoLavorazioni>(primodelpassato.Meta);
                    //            foreach (var item in group)
                    //            {
                    //                if (recPassato!.ps != null && recPassato.ps.Count > 0)
                    //                {
                    //                    var psItem = recPassato.ps.FirstOrDefault(f => f.codRef == item.recordInTracciato[keyRefCodice].ToString());
                    //                    if (psItem != null)
                    //                    {
                    //                        item.recordInTracciato[keyStatoSelezione] = (int)psItem.stato;
                    //                    }
                    //                }
                    //            }
                    //        }
                    //    }
                    //}
                }

                if (storeField.noRender != null && storeField.noRender.Count > 0)
                {
                    foreach (var chiave in chiaviDelGruppo)
                    {
                        if (noRenderElementiPerGruppo != null)
                        {
                            noRenderElementiPerGruppo[chiave] = storeField.noRender;
                        }
                        raccogliNoRenderDelleFoto(chiave, storeField.noRender, noRenderPerRef);
                    }
                }

                //I20-1070: le foto extra decise per questa lavorazione. Solo dal meta di questa
                //lavorazione, non dal passato: un file del box di allora potrebbe non stare nella
                //cartella Loghi di adesso.
                if (storeField.extraLavorazione != null && storeField.extraLavorazione.Count > 0 && extraLavorazionePerGruppo != null)
                {
                    foreach (var chiave in chiaviDelGruppo)
                        extraLavorazionePerGruppo[chiave] = storeField.extraLavorazione;
                }

                //I20-1077: i campi di testo per cui l'operatore ha scelto il testo del box.
                if (metaDiQuestaLavorazione && storeField.testiDalBox != null && storeField.testiDalBox.Count > 0 && testiDalBoxPerGruppo != null)
                {
                    foreach (var chiave in chiaviDelGruppo)
                    {
                        testiDalBoxPerGruppo[chiave] = storeField.testiDalBox;
                        if (righeDeiTesti != null)
                            righeDeiTesti[chiave] = promoLavorazione!;
                    }
                }

                foreach (var item in group)
                {
                    if (storeField.ps != null)
                    {
                        var fieldGiaEsistente = storeField.ps!.FirstOrDefault(s => s.codRef == item.recordInTracciato[keyRefCodice].ToString());
                        if (fieldGiaEsistente != null)
                        {
                            //I20-1089: il cambio si annota, per mostrarlo fra i meta del box.
                            item.recordInTracciato.TryGetValue(keyStatoSelezione, out var statoDelDato);
                            annotaSostituzioneFoto(item.recordInTracciato, "selezione", fieldGiaEsistente.codRef, statoDelDato, (int)fieldGiaEsistente.stato, false);
                            item.recordInTracciato[keyStatoSelezione] = (int)fieldGiaEsistente.stato;
                        }
                    }
                    if (storeField.foto != null)
                    {
                        var fotoScelta = storeField.foto!.FirstOrDefault(f => f.codRef == item.recordInTracciato[keyRefCodice].ToString() && f.tipo == TipoFoto.Foto);
                        if (fotoScelta != null)
                        {
                            applicaFotoDaMeta(item.recordInTracciato, fotoScelta, false);
                        }
                    }
                }

            }
            return artInkit;
        }

        [HttpPut]
        [Route("FicoProcess/downloadKitRuntimeFromFP")]
        public async Task<IActionResult> downloadKitRuntimeFromFP([FromBody] FicoRuntimeFromFPRequest req)
        {
            ArticoloInRevisioneKitResult result = new ArticoloInRevisioneKitResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            PromoLavorazioni pl = new PromoLavorazioni();
            var kit = req.kit;
            //if (acLevel == FICOAccessLevel.guestFico)
            //{
            pl.GuidFormato = kit.guidFormato;
            pl.GuidCanale = kit.guidCanale;
            pl.GuidArea = kit.guidArea;
            pl.GuidId = kit.guidId;
            pl.GuidRaccoglitore = kit.guidIdRaccoglitore;
            pl.GuidPromo = kit.idPromo;
            pl.Meta = JsonConvert.SerializeObject(kit);
            pl.RegisterDate = DateTime.Now;
            pl.Stato = (byte)FicoCombinazioniKitStato.ATTIVO;
            pl.IdAutore = short.Parse(SessionIstantaObject.GetSession(HttpContext));

            this.ctx2.PromoLavorazionis.Add(pl);
            this.ctx2.SaveChanges();

            var idLavorazione = pl.Id;
            if (idLavorazione == 0)
            {
                result.error = "Lavorazione non specificata";
                return Ok(result);
            }
            try
            {

                Stopwatch sw = new Stopwatch();
                sw.Start();

                //PromoLavorazioni plItem = this.ctx2.PromoLavorazionis.FirstOrDefault(p => p.Id == idLavorazione);
                HttpContextInRent = HttpContext;
                //Console.WriteLine($"Scarico kit {idLavorazione}");
                var tipoDiExp = SingletonConfiguration.DBTipiDiExport!.source.Find(f => f.codice == "WEB");
                if (tipoDiExp == null)
                {
                    result.error = "Lavorazione non specifica kit WEB";
                    return Ok(result);
                }
                var promise = await processaKit(idLavorazione, FicoCombinazioneKitReadMode.Advanced, true, tipoDiExp.guidID);
                var okResult = promise as OkObjectResult;
                result = (okResult!.Value as ArticoloInRevisioneKitResult)!;

                if (!result.esito)
                {
                    throw new Exception(result.error);
                }

                var resKitFp = componiInformazioniPerKitRuntimeFromFP(result, req.dataFieldsRequest);


                sw.Stop();
                sw.ToString();
                //return Ok(processKitResult);
                return Ok(resKitFp);

            }
            catch (Exception ex)
            {

                //Console.WriteLine($"Scarico kit error {ex.ToString()}");

                result.error = ex.ToString();
                ex.ToString();
            }
            //}

            return Ok(result);
        }

        public downloadFromFPResult componiInformazioniPerKitRuntimeFromFP(ArticoloInRevisioneKitResult kit, List<string> dataFields)
        {
            downloadFromFPResult res = new downloadFromFPResult();
            res.esito = true;
            try
            {

                string keyXMLSelezione = GLOBAL_VARIABLES.keyXMLSelezione;
                var key_codice_gruppo = Enum.GetName(AddestramentoRuoli.Scatto) + "." + GLOBAL_VARIABLES.keyScattoCodiceGruppo;
                //string keyMembriGruppoFoto = GLOBAL_VARIABLES.keyMembriGruppoFoto;
                string keyFotoGuidId = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoGuidId;
                string keyNomeFoto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoNome;
                string keyFotoExtra = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoExtra;
                string keyFotoExtraAuto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoExtraAuto;
                string key_codiceRef = Enum.GetName(AddestramentoRuoli.Referenza) + "." + GLOBAL_VARIABLES.keyRefCodice;
                var groupedRecords = kit.records.GroupBy(f => f.recordInTracciato[key_codice_gruppo]);

                string viewPag = "View.pag";
                string viewX = "View.x";
                string viewY = "View.y";
                string viewW = "View.w";
                string viewH = "View.h";
                string viewWPage = "View.wPag";
                string viewHPage = "View.hPag";
                string viewAR = "View.aspectRatio";
                string viewPERC = "View.percIngombro";


                List<Dictionary<string, object>> listaPrimarieSingoli = new List<Dictionary<string, object>>();
                foreach (var item in groupedRecords)
                {
                    List<string> foto = new List<string>();
                    string cod = item.FirstOrDefault().recordInTracciato[GLOBAL_VARIABLES_FICO.keyCodiceGruppo].ToString();
                    Dictionary<string, object>? primario = kit.records.Where(f => Convert.ToByte(f.recordInTracciato[keyXMLSelezione]) == (Byte)TipoSelezioneMenabo.Primaria && cod == f.recordInTracciato[key_codice_gruppo].ToString()).Select(f => f.recordInTracciato).FirstOrDefault();

                    if (primario == null)
                    {
                        Console.WriteLine($"Non è stato trovato il primario del gruppo: {cod}");
                        continue;
                        //if (item.Count() == 1)
                        //    primario = item.First().recordInTracciato;
                        //else
                        //{
                        //    Console.WriteLine("componiInformazioniPerKitRuntimeFromFP primario non trovato -> step3_error");
                        //    throw new Exception("Primario non trovato");
                        //}
                    }


                    foto.Add(primario[keyFotoGuidId].ToString()!);
                    var secondari = kit.records.Where(f => Convert.ToByte(f.recordInTracciato[keyXMLSelezione]) == (Byte)TipoSelezioneMenabo.Secondaria && f.recordInTracciato[key_codice_gruppo].ToString() == cod).ToList();
                    List<FotoElementoGruppo> membriGruppoFoto = new List<FotoElementoGruppo>();
                    foreach (var singolo in secondari)
                    {
                        foto.Add(singolo.recordInTracciato[keyFotoGuidId].ToString()!);
                    }

                    primario["foto"] = foto;
                    listaPrimarieSingoli.Add(primario);
                }

                try
                {
                    foreach (var item in listaPrimarieSingoli)
                    {

                        recordResultFromFP record = new recordResultFromFP();

                        if (!item.ContainsKey("compiledFields"))
                        {
                            Console.WriteLine($"{item[key_codiceRef].ToString()} NON ha compiledFileds");
                            continue;
                        }

                        var compFields = item["compiledFields"];

                        var _nTets = compFields.GetType().Name;
                        if (compFields is string)
                        {
                            //Deve ancora essere deserializzato
                            record.compiledFields = JsonConvert.DeserializeObject<List<CompiledField>>(compFields.ToString()!)!;
                        }
                        else if (compFields is JArray)
                        {
                            record.compiledFields = (compFields as JArray).ToObject<List<CompiledField>>();
                        }
                        else
                            record.compiledFields = (item["compiledFields"] as List<CompiledField>)!;


                        var delFields = item["deletedFields"];
                        if (delFields is string)
                        {
                            //Deve ancora essere deserializzato
                            record.deletedFields = JsonConvert.DeserializeObject<List<string>>(delFields.ToString()!)!;
                        }
                        else if (delFields is JArray)
                        {
                            record.deletedFields = (delFields as JArray).ToObject<List<string>>();
                        }
                        else
                            record.deletedFields = (item["deletedFields"] as List<string>)!;


                        record.foto = (item["foto"] as List<string>)!;
                        record.meccanica = item[GLOBAL_VARIABLES.combinazioneAssegnata].ToString()!;
                        record.codiceBox = item[GLOBAL_VARIABLES_FICO.codiceBox].ToString()!;


                        if (item.ContainsKey(viewY))
                        {
                            record.y = NumeroDiRegola.ComeDecimale(item[viewY]);
                        }
                        if (item.ContainsKey(viewX))
                        {
                            record.x = NumeroDiRegola.ComeDecimale(item[viewX]);
                        }
                        if (item.ContainsKey(viewW))
                        {
                            record.w = NumeroDiRegola.ComeDecimale(item[viewW]);
                        }
                        if (item.ContainsKey(viewH))
                        {
                            record.h = NumeroDiRegola.ComeDecimale(item[viewH]);
                        }
                        if (item.ContainsKey(viewWPage))
                        {
                            record.wPage = NumeroDiRegola.ComeDecimale(item[viewWPage]);
                        }
                        if (item.ContainsKey(viewHPage))
                        {
                            record.hPage = NumeroDiRegola.ComeDecimale(item[viewHPage]);
                        }
                        if (item.ContainsKey(viewAR))
                        {
                            record.aspectRatio = NumeroDiRegola.ComeDecimale(item[viewAR]);
                        }
                        if (item.ContainsKey(viewPERC))
                        {
                            record.percIngombro = NumeroDiRegola.ComeDecimale(item[viewPERC]);
                        }
                        if (item.ContainsKey(viewPag))
                        {
                            record.pag = Convert.ToInt16(item[viewPag]);
                        }


                        var fotoExtra = item[keyFotoExtra] as List<LogoBollo_ExtraNoAuto>;
                        if (fotoExtra == null)
                        {
                            //Manca di deserializzare
                            if (item[keyFotoExtra] is string)
                            {
                                fotoExtra = JsonConvert.DeserializeObject<List<LogoBollo_ExtraNoAuto>>(item[keyFotoExtra].ToString()!);
                            }
                            else if (item[keyFotoExtra] is JArray)
                            {
                                fotoExtra = (item[keyFotoExtra] as JArray).ToObject<List<LogoBollo_ExtraNoAuto>>();
                            }
                        }

                        if (fotoExtra != null)
                        {
                            foreach (var foto in fotoExtra!)
                            {
                                fotoExtraForFP f = new fotoExtraForFP();
                                f.tipo = (TipoFoto)foto.tipo;
                                f.attiva = foto.attiva;
                                f.guidId = foto.guidId;
                                f.sigla = "";
                                record.fotoExtra.Add(f);
                            }
                        }

                        var fotoExtraAuto = item[keyFotoExtraAuto] as List<LogoBollo>;
                        if (fotoExtraAuto == null)
                        {
                            //Manca di deserializzare
                            if (item[keyFotoExtraAuto] is string)
                            {
                                fotoExtraAuto = JsonConvert.DeserializeObject<List<LogoBollo>>(item[keyFotoExtraAuto].ToString()!);
                            }
                            else if (item[keyFotoExtraAuto] is JArray)
                            {
                                fotoExtraAuto = (item[keyFotoExtraAuto] as JArray).ToObject<List<LogoBollo>>();
                            }
                        }

                        if (fotoExtraAuto != null)
                        {
                            foreach (var foto in fotoExtraAuto!)
                            {
                                fotoExtraForFP f = new fotoExtraForFP();
                                f.tipo = (TipoFoto)foto.tipo;
                                f.attiva = true;
                                f.guidId = foto.guidId;
                                f.sigla = foto.sigla;
                                record.fotoExtra.Add(f);

                            }
                        }

                        foreach (var chiave in dataFields)
                        {
                            try
                            {
                                if (item.ContainsKey(chiave))
                                {
                                    record.dataFields.Add(chiave, item[chiave]);
                                }
                                else if (chiave == "descrizione")
                                {
                                    record.dataFields.Add(chiave, $"{item[GLOBAL_VARIABLES_FICO.keyDescrizione1]}\n{item[GLOBAL_VARIABLES_FICO.keyDescrizione2]}\n{item[GLOBAL_VARIABLES_FICO.keyDescrizione3]}\n{item[GLOBAL_VARIABLES_FICO.keyDescrizione4]}");
                                }
                            }
                            catch (Exception ex)
                            {
                                Console.WriteLine($"Errore chiave {chiave} -> {ex.ToString()}");
                            }
                        }

                        bool isGruppo = item[key_codiceRef].ToString() != item[key_codice_gruppo].ToString();
                        if (isGruppo)
                        {

                            string? codGruppo = item[key_codice_gruppo].ToString();
                            List<Dictionary<string, object>> groupElementsAllInfo = kit.records.Where(f => f.recordInTracciato[key_codice_gruppo].ToString() == codGruppo).Select(f => f.recordInTracciato).ToList();
                            foreach (Dictionary<string, object> itemInGruppo in groupElementsAllInfo)
                            {
                                Dictionary<string, object> itemGruppoInWebpliant = new Dictionary<string, object>();
                                foreach (var chiave in dataFields)
                                {
                                    if (itemInGruppo.ContainsKey(chiave))
                                    {
                                        itemGruppoInWebpliant[chiave] = itemInGruppo[chiave];
                                    }
                                }
                                record.groupElements.Add(itemGruppoInWebpliant);
                            }


                        }

                        Console.WriteLine($"Aggiungo cod al dataset {record.dataFields[GLOBAL_VARIABLES_FICO.keyRefCodice]}");
                        res.results.Add(record);
                    }
                }
                catch (Exception ex1)
                {
                    Console.WriteLine($"Errore durante composizione informazioni per kit runtime from FP -> {ex1.ToString()}");
                    res.esito = false;
                    res.errors.Add(ex1.ToString());
                }


            }
            catch (Exception ex)
            {
                res.esito = false;
                res.errors.Add(ex.ToString());
            }

            return res;
        }

        public bool checkFiltro(Dictionary<string, object> rec, List<FicoCombinazioniKitFiltro> filtro)
        {

            if (filtro.Count == 0)
            {
                return true;
            }

            foreach (FicoCombinazioniKitFiltro f in filtro)
            {
                //Esecuzione BLOCCO che prevede OPERATORE OR

                bool esitoCondizioni = true;
                foreach (FicoCombinazioniKitFiltroCondizione cond in f.condizioni)
                {
                    /*
                     <option value="=" >Uguale</option>
                    <option value="!=">Diverso da</option>
                    <option value=">">Maggiore di</option>
                    <option value="<">Minore di</option>
                    <option value="Contain">Contiene</option>
                    <option value="NoContain">Non contiene</option>*/

                    //Esecuzione CONDIZIONE che prevede OPERATORE AND
                    cond.operatore = cond.operatore.ToLower();
                    if (rec.ContainsKey(cond.nome_field))
                    {
                        var objVal = rec[cond.nome_field];
                        if (cond.nome_field == GLOBAL_VARIABLES.allEtichette)
                        {
                            Console.WriteLine($"### Filtro su allEtichette che contiene {cond.valore.ToLower()}");
                            try
                            {
                                //L'unica cosa che ad ora posso ricevere come chiave strana è allEtichette che è un array di stringhe
                                List<string> arrVal = (List<string>)objVal;
                                if (cond.operatore == "Contain")
                                {
                                    //Esecuzione CONDIZIONE che prevede OPERATORE contiene
                                    if (!arrVal.Contains(cond.valore.ToLower()))
                                    {
                                        esitoCondizioni = false;
                                        break;
                                    }

                                }
                                else if (cond.operatore == "NoContain")
                                {
                                    //Esecuzione CONDIZIONE che prevede OPERATORE non contiente
                                    if (arrVal.Contains(cond.valore.ToLower()))
                                    {
                                        esitoCondizioni = false;
                                        break;
                                    }

                                }
                            }
                            catch (Exception ex)
                            {
                                Console.WriteLine($"### Filtro su allEtichette errore {ex.ToString()}");
                            }
                        }
                        else
                        {
                            string? val = objVal.ToString()!.ToLower();
                            Console.WriteLine($"### Filtro su {val} {cond.operatore} {cond.valore.ToLower()}");
                            if (cond.operatore == "=")
                            {
                                //Esecuzione CONDIZIONE che prevede OPERATORE uguale a

                                if (val!.ToLower() != cond.valore.ToLower())
                                {
                                    esitoCondizioni = false;
                                    break;
                                }
                            }
                            else if (cond.operatore == "!=")
                            {
                                //Esecuzione CONDIZIONE che prevede OPERATORE diverso da
                                if (val!.ToLower() == cond.valore.ToLower())
                                {
                                    esitoCondizioni = false;
                                    break;
                                }

                            }
                            else if (cond.operatore == "Contain")
                            {
                                //Esecuzione CONDIZIONE che prevede OPERATORE contiene
                                if (!val!.ToLower().Contains(cond.valore.ToLower()))
                                {
                                    esitoCondizioni = false;
                                    break;
                                }

                            }
                            else if (cond.operatore == "NoContain")
                            {
                                //Esecuzione CONDIZIONE che prevede OPERATORE non contiente
                                if (val!.ToLower().Contains(cond.valore.ToLower()))
                                {
                                    esitoCondizioni = false;
                                    break;
                                }

                            }
                            else
                            {
                                //Valore numerico probabilmente
                                double valNum;
                                if (NumeroDiRegola.TryLeggi(val, out valNum))
                                {
                                    double valConfronto;
                                    if (NumeroDiRegola.TryLeggi(cond.valore, out valConfronto))
                                    {
                                        if (cond.operatore == ">")
                                        {
                                            //Esecuzione CONDIZIONE che prevede OPERATORE maggiore di
                                            if (valNum <= valConfronto)
                                            {
                                                esitoCondizioni = false;
                                                break;
                                            }
                                        }
                                        else if (cond.operatore == "<")
                                        {
                                            //Esecuzione CONDIZIONE che prevede OPERATORE minore di
                                            if (valNum >= valConfronto)
                                            {
                                                esitoCondizioni = false;
                                                break;
                                            }

                                        }

                                    }
                                    else
                                    {
                                        //Valore di confronto non numerico
                                        esitoCondizioni = false;
                                        break;
                                    }
                                }
                                else
                                {
                                    //Doveva esserci un valore numerico ma ha trovato vuoto, null o un campo diverso da numerico
                                    esitoCondizioni = false;
                                    break;

                                }

                            }
                        }
                    }
                    else if (cond.nome_field.StartsWith("Context."))
                    {
                        string[] _p = cond.nome_field.Split('.');
                        string scope = $"{_p[0]}.{_p[1]}";
                        string fieldname = _p[2];
                        if (rec.ContainsKey(scope))
                        {
                            List<FicoContextField> contextFields = (rec[scope] as JArray).ToObject<List<FicoContextField>>();
                            var contextField = contextFields.FirstOrDefault(c => c.nome_field == fieldname);
                            if (contextField != null)
                            {
                                if (cond.operatore == "=")
                                {
                                    //Esecuzione CONDIZIONE che prevede OPERATORE uguale a

                                    if (contextField.user_value!.ToLower() != cond.valore.ToLower())
                                    {
                                        esitoCondizioni = false;
                                        break;
                                    }
                                }
                                else if (cond.operatore == "!=")
                                {
                                    //Esecuzione CONDIZIONE che prevede OPERATORE diverso da
                                    if (contextField.user_value!.ToLower() == cond.valore.ToLower())
                                    {
                                        esitoCondizioni = false;
                                        break;
                                    }

                                }
                                else if (cond.operatore == "Contain")
                                {
                                    //Esecuzione CONDIZIONE che prevede OPERATORE contiene
                                    if (!contextField.user_value!.ToLower().Contains(cond.valore.ToLower()))
                                    {
                                        esitoCondizioni = false;
                                        break;
                                    }

                                }
                                else if (cond.operatore == "NoContain")
                                {
                                    //Esecuzione CONDIZIONE che prevede OPERATORE non contiente
                                    if (contextField.user_value!.ToLower().Contains(cond.valore.ToLower()))
                                    {
                                        esitoCondizioni = false;
                                        break;
                                    }

                                }
                            }
                            else
                            {
                                //Qui l'unica condizoine che MI FA RIMANERE VIVO è che il valore sia VUOTO
                                if (
                                    cond.valore == "" && cond.operatore != "=" ||
                                    cond.valore != "" && cond.operatore == "="
                                    )
                                {
                                    esitoCondizioni = false;
                                    break;
                                }
                            }

                        }
                        else
                        {
                            esitoCondizioni = false;
                            break;
                        }
                    }
                    else
                    {
                        esitoCondizioni = false;
                        break;
                    }
                }

                if (esitoCondizioni) // mi basta che un blocco sia vero per convalidare il filtro
                    return true;
            }


            return false;
        }

        private bool checkFiltroContesto(List<FicoContextField> promoContext, List<FicoContextField> tracciatoContext, List<FicoCombinazioniKitFiltro> filtroContext)
        {
            if (filtroContext.Count == 0)
            {
                return true;
            }

            foreach (FicoCombinazioniKitFiltro f in filtroContext)
            {
                //Esecuzione BLOCCO che prevede OPERATORE OR

                bool esitoCondizioni = true;
                foreach (FicoCombinazioniKitFiltroCondizione cond in f.condizioni)
                {
                    string scope = cond.nome_field.Split('.')[0];

                    List<FicoContextField>? scopeContext = null;
                    if (scope == "Promo")
                    {
                        scopeContext = promoContext;
                    }
                    else if (scope == "Tracciato")
                    {
                        scopeContext = tracciatoContext;
                    }

                    if (scopeContext != null)
                    {
                        string fieldname = cond.nome_field.Split('.')[1];

                        cond.operatore = cond.operatore.ToLower();

                        if (scopeContext.Count(sc => sc.nome_field == fieldname) > 0)
                        {
                            string val = scopeContext.FirstOrDefault(sc => sc.nome_field == fieldname)!.user_value;

                            if (cond.operatore == "=")
                            {
                                //Esecuzione CONDIZIONE che prevede OPERATORE uguale a

                                if (val.ToLower() != cond.valore.ToLower())
                                {
                                    esitoCondizioni = false;
                                    break;
                                }
                            }
                            else if (cond.operatore == "!=")
                            {
                                //Esecuzione CONDIZIONE che prevede OPERATORE diverso da
                                if (val.ToLower() == cond.valore.ToLower())
                                {
                                    esitoCondizioni = false;
                                    break;
                                }

                            }
                            else if (cond.operatore == "Contain")
                            {
                                //Esecuzione CONDIZIONE che prevede OPERATORE contiene
                                if (!val.ToLower().Contains(cond.valore.ToLower()))
                                {
                                    esitoCondizioni = false;
                                    break;
                                }

                            }
                            else if (cond.operatore == "NoContain")
                            {
                                //Esecuzione CONDIZIONE che prevede OPERATORE non contiente
                                if (val.ToLower().Contains(cond.valore.ToLower()))
                                {
                                    esitoCondizioni = false;
                                    break;
                                }

                            }
                            else
                            {
                                //Valore numerico probabilmente
                                double valNum;
                                if (NumeroDiRegola.TryLeggi(val, out valNum))
                                {
                                    double valConfronto;
                                    if (NumeroDiRegola.TryLeggi(cond.valore, out valConfronto))
                                    {
                                        if (cond.operatore == ">")
                                        {
                                            //Esecuzione CONDIZIONE che prevede OPERATORE maggiore di
                                            if (valNum <= valConfronto)
                                            {
                                                esitoCondizioni = false;
                                                break;
                                            }
                                        }
                                        else if (cond.operatore == "<")
                                        {
                                            //Esecuzione CONDIZIONE che prevede OPERATORE minore di
                                            if (valNum >= valConfronto)
                                            {
                                                esitoCondizioni = false;
                                                break;
                                            }

                                        }

                                    }
                                    else
                                    {
                                        //Valore di confronto non numerico
                                        esitoCondizioni = false;
                                        break;
                                    }
                                }
                                else
                                {
                                    //Doveva esserci un valore numerico ma ha trovato vuoto, null o un campo diverso da numerico
                                    esitoCondizioni = false;
                                    break;

                                }

                            }
                        }
                        else
                        {
                            esitoCondizioni = false;
                            break;
                        }
                    }
                    else
                    {
                        esitoCondizioni = false;
                        break;
                    }
                }

                if (f.condizioni.Count == 0)
                {
                    //Sto cercando esplicitamente che non ci siano condizioni
                    //Devo quindi assicurarmi che la promo o il tracciato context del record siano vuoti come la richiesta
                    if (promoContext.Count == 0 && tracciatoContext.Count == 0)
                    {
                        esitoCondizioni = true;
                    }

                }

                if (esitoCondizioni) // mi basta che un blocco sia vero per convalidare il filtro
                    return true;
            }


            return false;
        }

        #endregion

        #region Loghi/BolliSfondi

        [HttpGet]
        [Route("FicoProcess/getLoghiBolli")]
        public async Task<IActionResult> getLoghiBolli()
        {
            FicoLoghiBolliResult bRes = new FicoLoghiBolliResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {

                    bRes.content = SingletonConfiguration.DBLOGHIBOLLI!.source;
                    bRes.esito = true;

                }
                catch (Exception ex)
                {
                    bRes.error = ex.Message;
                    bRes.esito = false;
                    return BadRequest(bRes);
                }
            }
            else
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }


            return Ok(bRes);
        }
        #endregion

        #region Ordinamento merceologico

        // Espone a Fidelity l'ordinamento merceologico del cliente (SourceOrdinamentoLista.json),
        // lo stesso che Ordinamento.ordinaRecordsTracciato applica ai record del tracciato.
        [HttpGet]
        [Route("FicoProcess/getOrdinamentoMerceologico")]
        public async Task<IActionResult> getOrdinamentoMerceologico()
        {
            FicoOrdinamentoMerceologicoResult bRes = new FicoOrdinamentoMerceologicoResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel == FICOAccessLevel.noSession)
            {
                bRes.error = "no_login";
                bRes.esito = false;
                return Unauthorized(bRes);
            }

            try
            {
                bRes = CostruisciOrdinamentoMerceologico(exClass.getClassificazioneUniversale());
            }
            catch (Exception ex)
            {
                bRes.error = ex.Message;
                bRes.esito = false;
                return BadRequest(bRes);
            }

            return Ok(bRes);
        }

        // Solo l'ordinamento universale si puo' applicare fuori da Istanta: quello non universale
        // e' delegato a AgenziaLib.<cliente>.ordinaLista, quindi in quel caso non si espongono voci.
        public static FicoOrdinamentoMerceologicoResult CostruisciOrdinamentoMerceologico(JsonDbClassificazioneUniversale? db)
        {
            FicoOrdinamentoMerceologicoResult res = new FicoOrdinamentoMerceologicoResult();
            res.esito = true;

            if (db == null || !db.universale || db.bindings == null)
            {
                return res;
            }

            res.universale = true;
            res.campi.area = db.bindings.area?.campoMeta ?? "";
            res.campi.settore = db.bindings.settore?.campoMeta ?? "";
            res.campi.reparto = db.bindings.reparto?.campoMeta ?? "";
            res.campi.categoria = db.bindings.categoria?.campoMeta ?? "";
            res.voci = (db.lista ?? new List<ClassificazioneUniversale>())
                .Where(v => v != null && v.orderIndex >= 0)
                .OrderBy(v => v.orderIndex)
                .Select(v => new OrdinamentoMerceologicoVoce
                {
                    area = v.area ?? "",
                    settore = v.settore ?? "",
                    reparto = v.reparto ?? "",
                    categoria = v.categoria ?? "",
                    orderIndex = v.orderIndex,
                })
                .ToList();

            return res;
        }
        #endregion

        #region Landing URL Auth
        [HttpPut]
        [Route("FicoProcess/getAuthUrlSchedaPromoLavorazioneToFP")]
        public async Task<IActionResult> getAuthUrlSchedaPromoLavorazioneToFP(FicoRequestSchedaPromoLavorazioneInFP req)
        {
            FicoAuthUrl urlRes = new FicoAuthUrl();

            try
            {

                Int16 session = Int16.Parse(SessionIstantaObject.GetSession(HttpContext));
                if (session > 0)
                {
                    Utenti? me = this.ctx.Utentis.Where(w => w.Id == session).FirstOrDefault();
                    FICOLoginResponse loginFico = await FICOMiddleware.login(olUrl, me!, secretKey, olympusUserPolycy, this.ctx, httpClient);
                    if (loginFico.esito)
                    {

                        //Preparazione
                        FicoAuthUrl ficoUrl = new FicoAuthUrl();


                        FicoAuthUrlMetaData ficoUrlMeta = new FicoAuthUrlMetaData();
                        ficoUrlMeta.queryParams["guidId"] = req.guidIdPromo;
                        ficoUrlMeta.publicKey = loginFico.publicKey!;
                        ficoUrlMeta.route = "/lavorazioni-in-corso/dettagli";

                        string jsonMessage = JsonConvert.SerializeObject(ficoUrlMeta);
                        string cryptedMessage = Crypto.EncryptString(jsonMessage, secretKey);



                        urlRes.url = fpUrl.Replace("/api", "") + "/auth/" + cryptedMessage;


                        urlRes.esito = true;
                    }
                    else
                    {
                        urlRes.error = loginFico.error!;
                    }
                }
                else
                {
                    urlRes.error = "no session";
                    urlRes.esito = false;
                }


            }
            catch (Exception ex)
            {
                urlRes.error = ex.ToString();
            }

            return Ok(urlRes);


        }

        [HttpGet]
        [Route("FicoProcess/getAuthUrlAD/{dest}")]
        public async Task<IActionResult> getAuthUrlAD(string dest)
        {
            FicoAuthUrl urlRes = new FicoAuthUrl();

            if (dest != "fp" && dest != "correggo")
            {
                urlRes.error = "dest_not_valid";
                return Ok(urlRes);
            }

            try
            {
                Int16 session = Int16.Parse(SessionIstantaObject.GetSession(HttpContext));
                if (session > 0)
                {
                    Utenti? me = this.ctx.Utentis.Where(w => w.Id == session).FirstOrDefault();
                    if (/*me.Ruolo == (Byte)ruoloUtente.GDO &&*/ _authAD_options.Value != null && _authAD_options.Value.Provider == "EntraID")
                    {
                        FICOLoginResponse loginFico = await FICOMiddleware.login(olUrl, me!, secretKey, olympusUserPolycy, this.ctx, httpClient);
                        if (loginFico.esito)
                        {
                            me.ADToken = Guid.NewGuid().ToString();
                            me.ADTokenExpiration = DateTime.Now.AddMinutes(5);

                            //Preparazione
                            FicoAuthADUrlMetaData ficoUrlMeta = new FicoAuthADUrlMetaData();
                            ficoUrlMeta.queryParams["email"] = me.Email;
                            ficoUrlMeta.queryParams["policyGroups"] = me.PolicyGroups;
                            ficoUrlMeta.tenantId = _authAD_options.Value.TenantId;
                            ficoUrlMeta.tokenAD = me.ADToken;

                            string jsonMessage = JsonConvert.SerializeObject(ficoUrlMeta);
                            string cryptedMessage = Crypto.EncryptString(jsonMessage, secretKey);
                            if (dest == "fp")
                            {
                                urlRes.url = fpUrl.Replace("/api", "") + "/auth-ad/" + cryptedMessage;
                                Console.WriteLine(urlRes.url);
                            }
                            else if (dest == "correggo")
                            {
                                urlRes.url = ficoConf.Value.correggoServerUrl + "/authAD.ashx?k=" + cryptedMessage;
                            }

                            await this.ctx.SaveChangesAsync();
                            urlRes.esito = true;
                        }
                        else
                        {
                            urlRes.error = loginFico.error!;
                        }
                    }
                    else
                    {
                        if (dest == "fp")
                        {
                            urlRes.url = ficoConf.Value.fpServerUrl.Replace("/api", "/login");
                        }
                        else if (dest == "correggo")
                        {
                            urlRes.url = ficoConf.Value.correggoServerUrl;
                        }
                        urlRes.esito = true;
                    }
                }
                else
                {
                    urlRes.error = "no session";
                    urlRes.esito = false;
                }


            }
            catch (Exception ex)
            {
                urlRes.error = ex.ToString();
            }

            return Ok(urlRes);


        }

        [HttpGet]
        [Route("FicoProcess/Auth/{authUrl}")]
        public async Task<IActionResult> Auth(string authUrl)
        {
            //Da implementare
            return Ok();
        }

        [HttpGet]
        [Route("FicoProcess/AuthLanded")]
        public async Task<IActionResult> AuthLanded()
        {
            //Questa chiamata serve solo per permettere al servizio di registrare l'atterraggoi, è paragonabile al ping pong 
            //ma in uqesto caso passando per il middleware una volta arrivato qui è già assodato che la sessione è stata già registrata
            BoolResult bRes = new BoolResult();
            bRes.Esito = true;

            return Ok(bRes);
        }

        [HttpGet]
        [Route("FicoProcess/AuthADLanded")]
        public async Task<IActionResult> AuthADLanded()
        {
            //Questa chiamata serve solo per permettere al servizio di registrare l'atterraggoi, è paragonabile al ping pong 
            //ma in uqesto caso passando per il middleware una volta arrivato qui è già assodato che la sessione è stata già registrata

            //LEggo il Bearer
            Request.Headers.TryGetValue("ADToken", out var token);
            BoolResult bRes = new BoolResult();
            if (token != "")
            {
                Utenti user = this.ctx.Utentis.FirstOrDefault(f => f.ADToken == token.ToString());
                if (user != null)
                {
                    if (user.ADTokenExpiration < DateTime.Now)
                    {
                        bRes.Esito = false;
                        bRes.error = "token_expired";
                    }
                    else
                    {
                        //Cambio il tken così nessun altro lo puo utilizzare
                        user.ADToken = Guid.NewGuid().ToString();
                        await this.ctx.SaveChangesAsync();

                        bRes.Esito = true;
                    }
                }
                else
                {
                    bRes.Esito = false;
                    bRes.error = "user_not_found";
                }

            }
            else
            {
                bRes.Esito = false;
                bRes.error = "no_token";

            }


            return Ok(bRes);
        }


        #endregion

        #region Correggo

        //Chaiamta che recupera la sched ref di una ref impaginata
        //Chiede guidId di lavorazione e codice gruppo della ref

        [HttpPut]
        [Route("FicoProcess/getSchedaRef")]
        public async Task<IActionResult> getSchedaRef([FromBody] SchedaRefRequestFromCorreggo request)
        {
            ArticoloInRevisioneKitResult result = new ArticoloInRevisioneKitResult();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {
                    //if (acLevel == FICOAccessLevel.guestFico)
                    //{
                    PromoLavorazioni? plItem = await this.ctx2.PromoLavorazionis.FirstOrDefaultAsync(pl => pl.GuidId == request.guidIdLavorazione);
                    if (plItem != null)
                    {
                        MenaboController menaboController = new MenaboController(null, this.config, optionExternalLib, null, this.httpClientFactory, null, null, this.ficoConf, this._dbContextFactory, dbContextFactory2: this._dbContextFactory2);
                        //I20-1257: per un box derivato la scheda ha i meta del derivato
                        var resultFromMenabo = await menaboController.getSchedaRef(request.codiceGruppo!, plItem.Id, request.idRec, false, FicoCombinazioneKitReadMode.Advanced, request.idLavRec);
                        if (resultFromMenabo is OkObjectResult && (resultFromMenabo as OkObjectResult)!.Value is ArticoloInRevisioneKitResult)
                        {
                            result = ((resultFromMenabo as OkObjectResult)!.Value as ArticoloInRevisioneKitResult)!;
                            if (!result.esito)
                            {
                                throw new Exception("Esito negativo dell'operazione: " + result.error);
                            }
                        }
                        else
                        {
                            throw new Exception("Operazione fallita");

                        }
                    }
                    else
                    {
                        throw new Exception($"GuidId {request.guidIdLavorazione} non trvato!");
                    }
                    //}
                }
                catch (Exception ex)
                {
                    result.error = ex.Message;
                    result.esito = false;
                    return Ok(result);
                }
            }
            else
            {
                result.error = "no_login";
                result.esito = false;
                return Unauthorized(result);
            }


            return Ok(result);
        }

        [HttpGet]
        [Route("FicoProcess/getAllFotoByCodice/{codice}")]
        public async Task<IActionResult> getAllFotoDByCodice(string codice)
        {
            AllFotoRequestByCorreggo_Response result = new AllFotoRequestByCorreggo_Response();



            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {

                    Articoli? artItem = await this.ctx.Articolis.Include(i => i.ArticoliFotos).FirstOrDefaultAsync(a => a.Codice == codice);

                    if (artItem != null)
                    {
                        var obj = artItem.ArticoliFotos!.Where(f => f.Tipo == (Byte)TipoFoto.Foto).OrderByDescending(ord => ord.DataModifica).Select(s => new
                        {
                            GuidId = s.GuidId,
                            Nome = s.NomeReale,
                        });

                        result.result = JsonConvert.SerializeObject(obj);
                    }
                    else
                    {
                        throw new Exception($"{codice} non trovato");
                    }

                }
                catch (Exception ex)
                {
                    result.error = ex.Message;
                    return BadRequest(result);
                }
            }
            else
            {
                result.error = "no_login";
                return Unauthorized(result);
            }


            return Ok(result);
        }

        #region I20-1221 Report Correggo del Plugin
        /// I20-1221: le correzioni aperte in Correggo4 sul volantino della lavorazione, per il Report
        /// Correggo del Plugin. Istanta chiede a Olimpo il passaporto dell'operatore e chiama Correggo4
        /// con quello: le legge solo l'Agenzia.
        [HttpGet]
        [Route("FicoProcess/correzioniCorreggo/{idLavorazione}")]
        public async Task<IActionResult> correzioniCorreggo(int idLavorazione)
        {
            var (cliente, bearer, errore) = await ClienteCorreggo4PerOperatoreAsync();
            if (errore != null) return errore;
            return Ok(await cliente!.CorrezioniAsync(idLavorazione, bearer!));
        }

        /// I20-1221: chiude in Correggo4 le correzioni che il Plugin ha approvato e applicato.
        /// Le rifiutate e quelle senza scelta il Plugin non le manda: restano aperte.
        [HttpPut]
        [Route("FicoProcess/correzioniCorreggo/{idLavorazione}/chiudi")]
        public async Task<IActionResult> chiudiCorrezioniCorreggo(int idLavorazione, [FromBody] RichiestaChiusuraCorrezioniCorreggo richiesta)
        {
            var (cliente, bearer, errore) = await ClienteCorreggo4PerOperatoreAsync();
            if (errore != null) return errore;
            return Ok(await cliente!.ChiudiAsync(idLavorazione, richiesta?.approvate, bearer!));
        }

        private async Task<(ClienteCorreggo4? Cliente, string? Bearer, IActionResult? Errore)> ClienteCorreggo4PerOperatoreAsync()
        {
            if (!Int16.TryParse(SessionIstantaObject.GetSession(HttpContext), out Int16 idUtente) || idUtente <= 0)
                return (null, null, Unauthorized(RispostaCorreggo4.No("no_login", "no_login")));

            Utenti? me = await this.ctx.Utentis.FirstOrDefaultAsync(u => u.Id == idUtente);
            if (me == null)
                return (null, null, Unauthorized(RispostaCorreggo4.No("no_login", "utente_non_trovato")));

            //Il client condiviso del controller lo usa FICOMiddleware con i suoi header: per Correggo4 uno nuovo.
            FICOLoginResponse passaporto = await FICOMiddleware.login(olUrl, me, secretKey, olympusUserPolycy, this.ctx, httpClient);
            if (!passaporto.esito || string.IsNullOrWhiteSpace(passaporto.publicKey))
                return (null, null, Ok(RispostaCorreggo4.No("olimpo_rifiuta",
                    "Olimpo non ha concesso il passaporto per Correggo4" + (string.IsNullOrWhiteSpace(passaporto.error) ? "." : ": " + passaporto.error))));

            return (new ClienteCorreggo4(httpClientFactory.CreateClient(), ficoConf.Value.correggoServerUrl), passaporto.publicKey, null);
        }
        #endregion

        //Conferma foto e selezioni p/s
        [HttpPut]
        [Route("FicoProcess/correggiFotoESelezioniFromCorreggo")]
        public async Task<IActionResult> correggiFotoESelezioniFromCorreggo([FromBody] ModificaFotoESelezioneCorreggoRequest request)
        {
            ModificaFotoESelezioneCorreggoResponse result = new ModificaFotoESelezioneCorreggoResponse();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {
                    //I20-1257: un box derivato non si corregge da Correggo: si corregge il box originale
                    RecordDellaLavorazione.RifiutaSulDerivato(request.idLavRec, "La correzione di Correggo");

                    PromoLavorazioni? plItem = await this.ctx2.PromoLavorazionis.FirstOrDefaultAsync(pl => pl.GuidId == request.guidIdLavorazione);
                    if (plItem != null)
                    {
                        PromoLavorazioniRecord? plrItem = null;
                        if (request.idRec == 0)
                        {
                            plrItem = await this.ctx2.PromoLavorazioniRecords.FirstOrDefaultAsync(plr => plr.CodiceGruppo == request.codice);
                        }
                        else
                        {
                            plrItem = await this.ctx2.PromoLavorazioniRecords.FirstOrDefaultAsync(plr => plr.IdRecordTracciato == request.idRec && plr.CodiceGruppo == request.codice);
                        }
                        if (plrItem != null)
                        {
                            ArticoloInRevisioneKitResult? resultScheda = null;

                            MenaboController menaboController = new MenaboController(null, this.config, optionExternalLib, null, this.httpClientFactory, null, null, this.ficoConf, this._dbContextFactory, dbContextFactory2: this._dbContextFactory2);
                            var resultFromMenabo = await menaboController.getSchedaRef(request.codice!, plItem.Id, request.idRec, false, FicoCombinazioneKitReadMode.Advanced);
                            if (resultFromMenabo is OkObjectResult && (resultFromMenabo as OkObjectResult)!.Value is ArticoloInRevisioneKitResult)
                            {
                                resultScheda = (resultFromMenabo as OkObjectResult)!.Value as ArticoloInRevisioneKitResult;
                                if (!resultScheda!.esito)
                                {
                                    throw new Exception("Esito negativo della lettura scheda: " + result.error);
                                }
                            }
                            else
                            {
                                throw new Exception("Operazione fallita di lettura scheda");

                            }

                            //Controllo che la foto sia stata caricata
                            foreach (var foto in request.foto!)
                            {
                                var artItem = await this.ctx.Articolis.Include(inc => inc.ArticoliFotos).FirstOrDefaultAsync(f => f.Codice == foto.codice);

                                if (foto.stato != StatoSelezioneFotoCorreggo.ExtraEntrante && foto.stato != StatoSelezioneFotoCorreggo.ExtraUscente)
                                {
                                    ArticoloInKit? artInKit = resultScheda.records.Where(s => s.recordInTracciato[GLOBAL_VARIABLES_FICO.keyRefCodice].ToString() == foto.codice).FirstOrDefault();

                                    string kFoto = Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoGuidId;
                                    string? guididFoto = artInKit!.recordInTracciato.ContainsKey(kFoto)?artInKit!.recordInTracciato[Enum.GetName(AddestramentoRuoli.Foto) + "." + GLOBAL_VARIABLES.keyFotoGuidId].ToString():"";

                                    //Controllo se la sua foto attuale coincide al guidid, altrimenti devo cambiarla
                                    if (guididFoto != foto.guidid)
                                    {
                                        //TASK-56428659: la foto si cerca fra quelle di questo articolo. Cercandola in tutto
                                        //l'archivio si riattivava la riga di un altro articolo con lo stesso guid, e
                                        //questo restava senza la foto indicata da Correggo.
                                        ArticoliFoto? fotoItemIndicata = RegistroFotoArticolo.GiaRegistrata(artItem!.ArticoliFotos!, foto.guidid, null, null)
                                            ?? artItem.ArticoliFotos!.FirstOrDefault(f => !string.IsNullOrWhiteSpace(foto.guidid) && string.Equals(f.GuidId, foto.guidid, StringComparison.OrdinalIgnoreCase));
                                        if (fotoItemIndicata != null)
                                        {
                                            //Cambio solo la data
                                            fotoItemIndicata.StatoSelezione = (byte)StatoSelezioneFoto.Primaria;
                                            fotoItemIndicata.DataModifica = DateTime.Now;
                                            fotoItemIndicata.Attiva = true;
                                        }
                                        else
                                        {
                                            //Altrimenti la genero
                                            ArticoliFoto nuovaFoto = new ArticoliFoto();
                                            nuovaFoto.IdArticolo = artItem!.Id;
                                            nuovaFoto.NomeReale = foto.nomeFile!;
                                            nuovaFoto.PathFoto = foto.nomeFile!;
                                            nuovaFoto.StatoSelezione = (byte)StatoSelezioneFoto.Primaria;
                                            nuovaFoto.Attiva = true;
                                            nuovaFoto.Hash = foto.md5;
                                            nuovaFoto.DataInserimento = DateTime.Now;
                                            nuovaFoto.DataModifica = DateTime.Now;
                                            nuovaFoto.GuidId = foto.guidid!;
                                            nuovaFoto.Tipo = (Byte)TipoFoto.Foto;

                                            this.ctx.ArticoliFotos.Add(nuovaFoto);

                                        }



                                        ////Registro operazione
                                        ////Al momento commentiamola per non rischiare!
                                        //Register register = new Register(this.connString);
                                        //var session = SessionIstantaObject.GetSession(HttpContext);


                                        //var nuovaOperazione = new RegistroOperazioni();
                                        //nuovaOperazione.Autore = int.Parse(session);
                                        //nuovaOperazione.TipoOperazione = (byte)tipoOperazione.updateFoto;// tipoOperazione.updateFoto;
                                        //nuovaOperazione.CodiceAssociato = foto.codice;
                                        //nuovaOperazione.Url = "FicoProcess/correggiFotoESelezioniFromCorreggo";
                                        //nuovaOperazione.FormData = JsonConvert.SerializeObject(new RevisioneFotoFromIndd() { codRef = foto.codice, nomeFoto = foto.nomeFile, tipo = TipoFoto.Foto, guidId = foto.guidid });
                                        //nuovaOperazione.idPromoLavorazioniRecord = plrItem.Id;


                                        //int idAttivita = (int)register.addOperazione(nuovaOperazione, true, session, DateTime.Now);
                                        //if (idAttivita == 0)
                                        //{
                                        //    throw new Exception("Errore generico durante la registrazione dell'operazione di update foto");
                                        //}

                                        this.ctx.SaveChanges();

                                    }
                                }

                                //Quin andrebbe implementata la funzione di agggiungere al reord di lavorazione le alterazioni p/s ed eventuali logi entranti o uscenti quali sno
                            }

                            //Controllo che le selezioni siano state caricate
                            //if (request.selezioni != null && request.selezioni.Count > 0)
                            //{
                            //plrItem.Meta = JsonConvert.SerializeObject(request.selezioni);
                            //}

                            //this.ctx2.PromoLavorazioniRecords.Update(plrItem);
                            await this.ctx2.SaveChangesAsync();
                        }
                        else
                        {
                            throw new Exception($"Codice gruppo {request.codice} non trovato");
                        }
                    }
                    else
                    {
                        throw new Exception($"Lavorazione {request.guidIdLavorazione} non trovata");
                    }

                    result.esito = true;

                }
                catch (Exception ex)
                {
                    result.error = ex.Message;
                    result.esito = false;
                    return BadRequest(result);
                }
            }
            else
            {
                result.error = "no_login";
                result.esito = false;
                return Unauthorized(result);
            }


            return Ok(result);
        }

        [HttpGet]
        [Route("FicoProcess/getAllFotoExtra/{filter}")]
        public async Task<IActionResult> getAllFotoExtra(Byte filter)
        {

            //Filter
            //0:All
            //1: Solo loghi
            //2: Solo bolli
            //3: Solo loghi e bolli
            LoghiBolliPerCorreggo result = new LoghiBolliPerCorreggo();

            FICOAccessLevel acLevel = await getAccesslevel();

            if (acLevel != FICOAccessLevel.noSession)
            {
                try
                {


                    DbLoghiBolli? objLoghiBolli = Utility.SingletonConfiguration.DBLOGHIBOLLI;

                    var tipoMask = new Dictionary<TipoFoto, byte>();
                    if (filter == 1)
                    {
                        tipoMask[TipoFoto.Logo] = 1;
                    }
                    else if (filter == 2)
                    {
                        tipoMask[TipoFoto.Bollino] = 2;
                    }
                    else if (filter == 3)
                    {
                        tipoMask[TipoFoto.Logo] = 1;
                        tipoMask[TipoFoto.Bollino] = 2;
                    }

                    // Usare filter per cambiare la query
                    result.list = objLoghiBolli.source
                        .Where(lb => filter == 0 || (tipoMask.TryGetValue(lb.tipo, out var bit) && (filter & bit) != 0))
                        .ToList();

                }
                catch (Exception ex)
                {
                    result.error = ex.Message;
                    return BadRequest(result);
                }
            }
            else
            {
                result.error = "no_login";
                return Unauthorized(result);
            }

            return Ok(result);
        }

        #endregion

        #region Momenti FP
        [HttpPost("FicoProcess/analisiMomento")]
        public async Task<IActionResult> analisiMomento([FromBody] AnalisiMomentoRequest request)
        {

            AnalisiMomentoResponse result = new AnalisiMomentoResponse();

            try
            {

                FICOAccessLevel acLevel = await getAccesslevel();

                if (acLevel != FICOAccessLevel.noSession)
                {

                    if (request == null)
                    {
                        result.errors = "Request is null";
                        return BadRequest(result);
                    }

                    if (request.snapshot)
                    {
                        //Recupero di tutti i tracciati della promo e dei records meta
                        var pItem = this.ctx2.Promos.Include(i1 => i1.PromoTracciatis).Where(p => p.guidID == request.guidPromo).FirstOrDefault();
                        if (pItem == null)
                        {
                            result.errors = $"Promo con guid {request.guidPromo} non trovata";
                            return BadRequest(result);
                        }

                        foreach (PromoTracciati trItem in pItem.PromoTracciatis)
                        {
                            var _recs = this.ctx2.PromoTracciatiRecords.Where(p => p.IdTracciato == trItem.Id).ToList();
                            var LabVer = _recs.GroupBy(g => new
                            {
                                Label = g.Label,
                                Version = g.Versione
                            }).ToList();

                            //Prendere ultima verisone er ogni label
                            List<PromoTracciatiRecord> _records = new List<PromoTracciatiRecord>();
                            foreach (var _it in LabVer.OrderByDescending(o => o.Key.Version))
                            {
                                if (_records.Count(c => c.Label == _it.Key.Label) <= 0)
                                {
                                    _records.AddRange(_it.ToList());
                                }
                            }

                            AnalisiMomentoTracciatoDetails trDetails = new AnalisiMomentoTracciatoDetails();
                            trDetails.guidArea = trItem.guidArea;
                            trDetails.guidCanale = trItem.guidCanale;
                            trDetails.context = trItem.Context;
                            trDetails.records = _records.Select(s => Utility.Main.getJsonObject(s.Dato)).ToList();
                            result.tracciati.Add(trDetails);

                        }
                    }
                    else
                    {
                        foreach (string guidid in request.listeCaricate)
                        {
                            PromoImportazioni? pImp = this.ctx2.PromoImportazionis.Where(imp => imp.guidID== guidid).FirstOrDefault();

                            if (pImp == null)
                            {
                                result.errors += $"\nImportazione con guid {guidid} non trovata";
                                return BadRequest(result);
                            }

                            Attivitum aItem = this.ctx.Attivita.FirstOrDefault(a => a.Id == pImp.IdAttivita);
                            if (aItem==null)
                            {
                                result.errors += $"\nAttività {pImp.IdAttivita} non trovata";
                                return BadRequest(result);
                            }

                            OperationRequest opReq = JsonConvert.DeserializeObject<OperationRequest>(aItem.Contract)!;
                            string? strpkg = opReq!.Packet.ToString();
                            InputFormTracciato packet = JsonConvert.DeserializeObject<InputFormTracciato>(strpkg!)!;
                            string idLabel = packet.getFieldByKey("idLabel");
                            List<FicoContextField> context = opReq!.context;
                            string path_attivita = pathToImport + pImp.IdAttivita + System.IO.Path.DirectorySeparatorChar;
                            string source = path_attivita + packet!.filename;

                            int idAdstr;
                            Int32.TryParse(packet.getFieldByKey("idAddestramento"), out idAdstr);

                            ConfrontiController cc = new ConfrontiController(null, config, this._option_import, null, this.optionExternalLib, this.ficoConf, this._dbContextFactory, dbContextFactory2: this._dbContextFactory2);
                            ImportResult? parsingRes = cc.leggiDatoExcel(pImp!, source, idLabel, packet, context, idAdstr);

                            if (parsingRes!.errors != "")
                            {
                                result.errors +=$"\nLIB ERROR#{parsingRes.errors}#";
                                return BadRequest(result);
                            }

                            List<PromoTracciati> _promo_tracciati_esistenti = this.ctx2.PromoTracciatis.Where(p => p.IdPromo == pImp!.IdPromo).ToList();


                            foreach (Dictionary<string, object> lista in parsingRes.liste!)
                            {
                                string areaKeyGuid = GLOBAL_VARIABLES.keyAreaGuid;
                                string canaleKeyGuid = GLOBAL_VARIABLES.keyCanaleGuid;

                                //Controllo se esiste il tracciato                                
                                string guidCanale = lista[canaleKeyGuid].ToString();
                                string guidArea = lista[areaKeyGuid].ToString();
                                string ctx = JsonConvert.SerializeObject(context);

                                AnalisiMomentoTracciatoDetails trDetails = result.tracciati.FirstOrDefault(
                                    t=>t.guidArea==guidArea && t.guidCanale==guidCanale && t.context==ctx);

                                var _recs = lista["Records"];
                                var recs = (_recs as JArray)!.ToObject<List<Dictionary<string, object>>>();

                                if (trDetails == null)
                                {
                                    trDetails = new AnalisiMomentoTracciatoDetails();
                                    trDetails.guidArea = guidArea;
                                    trDetails.guidCanale = guidCanale;
                                    trDetails.context = ctx;


                                    trDetails.records = recs;
                                    result.tracciati.Add(trDetails);
                                }
                                else
                                {
                                    trDetails.records.AddRange(recs);
                                }

                            }
                        }
                    }
                }
                else
                {
                    result.errors = $"Sessione utente non valida";
                    return Unauthorized(result);
                }


                result.esito = true;

            }
            catch(Exception ex)
            {
                result.errors = ex.ToString(); 
                return BadRequest(result);
            }

            return Ok(result);
        }

        [HttpPost("FicoProcess/analisiConfronto")]
        public async Task<IActionResult> analisiConfronto()
        {
            AnalisiConfrontoResponse result = new AnalisiConfrontoResponse();
            try
            {
                using var ms = new MemoryStream();
                await Request.Body.CopyToAsync(ms);

                byte[] data = ms.ToArray();

                //Leggi i bytes e converti il json contenuto al suo interno in un oggetto
                string source = System.Text.ASCIIEncoding.UTF8.GetString(data);
                AnalisiConfrontoRequest req = JsonConvert.DeserializeObject<AnalisiConfrontoRequest>(source);

                IstantaController icCtrl = new IstantaController("", this.extarnalLibPath, this.extarnalSourcePath, this._dbContextFactory);
                Dictionary<string, object> _pass = new Dictionary<string, object>();
                _pass["primario"] = req.primario;
                _pass["secondario"] = req.secondario;
                _pass["controlloVersione"] = false;//deprecato           
                _pass["reqParams"] = new Dictionary<string, string>();
                result = icCtrl.execLibFunction($"AgenziaLib.{this.ficoConf.Value.nomeCliente!}.confrontaListe", _pass) as AnalisiConfrontoResponse;

                result.esito = true;
            }
            catch(Exception ex)
            {
                result.esito = false;
                result.errors = ex.ToString();
                return BadRequest(result);
            }

            return Ok(result);
        }

        #endregion

    }
}
