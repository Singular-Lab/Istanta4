using DocumentFormat.OpenXml.Spreadsheet;
using DocumentFormat.OpenXml.Vml.Spreadsheet;
using Istanta.Models;
using Istanta.Utility;
using IstantaLib;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Conventions;
using Microsoft.Extensions.Options;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using SMBLibrary.Authentication.NTLM;
using System.Configuration;
using System.Net;

namespace Istanta.Controllers
{
    public class SchedaArticoloController : Controller
    {
        private readonly ILogger<MeccanicheController> _logger;
        private readonly edro21_dbContext ctx;
        private readonly string path_external_source = "";
        private readonly string olympusServerUrl;
        private readonly IDbContextFactory<edro21_dbContext> _dbContextFactory;
        private readonly string[] ext_post_lavorazione;
        private readonly IDbContextFactory<Istanta.Models_2.Edro21_DbContext2> _dbContextFactory2;

        public SchedaArticoloController(ILogger<MeccanicheController> logger, IConfiguration configuration, IOptions<PathExternal> external_lib, IOptions<FicoConfig> olConfig, IDbContextFactory<edro21_dbContext> dbContextFactory, IOptions<SyncOptions> sync_options, IDbContextFactory<Istanta.Models_2.Edro21_DbContext2> dbContextFactory2)
        {
            this._dbContextFactory = dbContextFactory;
            this._dbContextFactory2 = dbContextFactory2;
            this.ctx = this._dbContextFactory.CreateDbContext();
            //this.ctx = new edro21_dbContext(configuration.GetConnectionString("IstandaConnectionDb")!);
            _logger = logger;
            path_external_source = external_lib.Value.pathSource;
            ViewData["jsGuid"] = Guid.NewGuid().ToString();
            olympusServerUrl = olConfig.Value.olympusServerUrl;
            ext_post_lavorazione = sync_options.Value.extPostLavorazione!;

        }

        public IActionResult Index()
        {
            return View();
        }

        [HttpGet]

        public async Task<IActionResult> Index(string id, string codice)
        {

            if (id!= null && id!= "")
            {
                Int64 id_art = 0;
                Int64.TryParse(id, out id_art);

                if (id_art <= 0)
                    NotFound();

                var _item = await this.ctx.Articolis.Include(i => i.ArticoliFotos).Include(i2 => i2.ArticoliDescrizionis).Where(a => a.Id == id_art).FirstOrDefaultAsync();
                if (_item == null)
                {
                    NotFound();
                }
                ViewBag.Item = _item!;
            }
            else if (codice!=null && codice!="")
            {

                var _item = await this.ctx.Articolis.Include(i => i.ArticoliFotos).Include(i2 => i2.ArticoliDescrizionis).Where(a => a.Codice==codice).FirstOrDefaultAsync();
                if (_item == null)
                {
                    NotFound();
                }
                ViewBag.Item = _item!;
            }
            ViewBag.ipOlympus = olympusServerUrl;
            ViewBag.extPostProduzione = ext_post_lavorazione;

            //La sezione delle foto e' la stessa che il revisore apre in una finestra (GestioneFoto).
            if (ViewBag.Item is Articoli articolo)
            {
                var sezione = NuovaGestioneFoto(articolo.Codice ?? "", false);
                sezione.Foto = articolo.ArticoliFotos?.ToList() ?? new List<ArticoliFoto>();
                sezione.Extra = FotoExtraDiPiuArticoli.DiUnArticolo(articolo.ArticoliFotos);
                ConNonASistema(sezione);
                ViewBag.GestioneFoto = sezione;
            }

            return View();
        }

        /// La sezione delle foto della Scheda articolo per una referenza o per un gruppo, da aprire in
        /// una finestra del revisore. Una referenza ha le foto del prodotto e le sue foto extra; un
        /// gruppo, che non ha una scheda articolo, solo le foto extra comuni a tutte le sue referenze.
        [HttpGet]
        [Route("SchedaArticolo/GestioneFoto")]
        public async Task<IActionResult> GestioneFoto(string codice)
        {
            var codici = FotoExtraDiPiuArticoli.Codici(codice);
            var sezione = NuovaGestioneFoto(string.Join(",", codici), true);
            sezione.Gruppo = codici.Count > 1;
            sezione.Referenze = codici.Count;

            if (codici.Count == 0)
            {
                sezione.Errore = "Nessun codice indicato.";
                return PartialView("_GestioneFoto", sezione);
            }

            var articoli = await this.ctx.Articolis.Include(a => a.ArticoliFotos)
                .Where(a => codici.Contains(a.Codice!))
                .ToListAsync();

            //Nell'ordine del codice: la prima referenza da' l'ordine delle foto extra del gruppo.
            var inOrdine = codici.Select(c => articoli.FirstOrDefault(a => a.Codice == c)).ToList();
            sezione.CodiciSenzaArticolo = codici.Where((c, i) => inOrdine[i] == null).ToList();

            if (!sezione.Gruppo)
            {
                if (inOrdine[0] == null)
                {
                    sezione.Errore = "La referenza " + codici[0] + " non e' in archivio.";
                    return PartialView("_GestioneFoto", sezione);
                }

                sezione.Foto = inOrdine[0]!.ArticoliFotos?.ToList() ?? new List<ArticoliFoto>();
                sezione.Extra = FotoExtraDiPiuArticoli.DiUnArticolo(inOrdine[0]!.ArticoliFotos);
                ConNonASistema(sezione);
                return PartialView("_GestioneFoto", sezione);
            }

            //Una referenza che non c'e' non ha foto extra: una foto che manca a lei non e' comune.
            //La sezione lo dice, e caricando o collegando le si scrive solo dove l'articolo c'e'.
            sezione.Extra = FotoExtraDiPiuArticoli.ComuniAlGruppo(
                inOrdine.Select(a => (IEnumerable<ArticoliFoto>?)a?.ArticoliFotos).ToList());
            //Le altre, presenti solo su alcune referenze: si estendono a tutte o si eliminano.
            sezione.ExtraParziali = FotoExtraDiPiuArticoli.ParzialiAlGruppo(
                codici.Select((c, i) => (c, (IEnumerable<ArticoliFoto>?)inOrdine[i]?.ArticoliFotos)).ToList());
            ConNonASistema(sezione);

            return PartialView("_GestioneFoto", sezione);
        }

        /// Segna i collegamenti a un logo che l'archivio Loghi/Bolli non ha piu', come fa il Plugin.
        private static void ConNonASistema(GestioneFoto sezione)
        {
            sezione.NonASistema = CollegamentiNonASistema.Guid(
                sezione.Extra.Concat(sezione.ExtraParziali.Select(p => p.Foto)),
                guid => SyncFotoController.getLogoBolloByGuidId(guid)?.esito == true);
        }

        private GestioneFoto NuovaGestioneFoto(string codice, bool inFinestra)
        {
            var sezione = new GestioneFoto
            {
                Codice = codice,
                InFinestra = inFinestra,
                OlimpoIp = olympusServerUrl,
                ExtPostProduzione = ext_post_lavorazione ?? Array.Empty<string>(),
                Referenze = 1,
            };
            destinazioniFoto(sezione);
            return sezione;
        }

        /// I20-985: dove si puo' mandare una foto caricata dalla scheda.
        ///
        /// Aree, canali e coppie ammesse sono quelli di Settings, voce Aree e Canali: la stessa
        /// sorgente ACPV che disegna quella pagina, dove la matrice dice quali coppie sono
        /// attive. Qui non se ne inventano altre, altrimenti la scheda offrirebbe destinazioni
        /// che nel resto del sistema non esistono. Si mandano le sigle perche' e' la sigla che
        /// il server scrive nella foto, come fa il Plugin.
        private void destinazioniFoto(GestioneFoto sezione)
        {
            var aree = new List<Area>();
            var canali = new List<Canale>();
            var combinazioni = new List<CombinazioneAreaCanale>();

            try
            {
                var acpv = SingletonConfiguration.DBACPV;

                if (acpv != null)
                {
                    aree = acpv.aree.Where(a => !string.IsNullOrWhiteSpace(a.sigla)).ToList();
                    canali = acpv.canali.Where(c => !string.IsNullOrWhiteSpace(c.sigla)).ToList();
                    //Solo le coppie attive: quelle spente in tabella sono state tolte apposta.
                    combinazioni = acpv.combinazioni.Where(c => c.enabled).ToList();
                }
            }
            catch (Exception ex)
            {
                //Una scheda articolo che non si apre sarebbe peggio di un menu senza voci.
                _logger.LogError(ex, "Aree e canali non leggibili per la scheda articolo");
            }

            sezione.Aree = aree;
            sezione.Canali = canali;
            sezione.Combinazioni = combinazioni;
        }

        [HttpGet]
        [Route("SchedaArticolo/getAllFotoByCodice/{codice}")]
        public async Task<IActionResult> getAllFotoDByCodice(string codice)
        {
            AllFotoRequestByCorreggo_Response result = new AllFotoRequestByCorreggo_Response();

            Articoli? artItem = await this.ctx.Articolis.Include(i => i.ArticoliFotos).FirstOrDefaultAsync(a => a.Codice == codice);

            if (artItem != null)
            {
                var obj = artItem.ArticoliFotos!.Where(f => f.Tipo == (Byte)TipoFoto.Foto).OrderByDescending(ord => ord.DataModifica).Select(s => new
                {
                    Id = s.Id,
                    GuidId = s.GuidId,
                    Nome = s.NomeReale,
                    Area = s.Area,
                    Canale = s.Canale,
                    Attiva = s.Attiva,
                    //I20-1304: l'impronta del file, perche' il Plugin riconosca una foto dell'archivio
                    //messa nel box cosi' com'e' e la scelga invece di caricarla di nuovo.
                    Hash = s.Hash,
                    //I20-971: la schermata di cambio foto mostra la data di caricamento su ogni
                    //foto. DataModifica viaggia perche' e' il criterio con cui l'elenco e' ordinato.
                    DataInserimento = s.DataInserimento,
                    DataModifica = s.DataModifica
                });

                result.result = JsonConvert.SerializeObject(obj);
            }
            else
            {
                throw new Exception($"{codice} non trovato");
            }

            return Ok(result);
        }



        [HttpPost]
        public async Task<IActionResult> Index(Articoli art)
        {
            var _item = await this.ctx.Articolis.Include(i=>i.ArticoliDescrizionis).Include(i2=>i2.ArticoliFotos).Where(a => a.Id == art.Id).FirstOrDefaultAsync();
            if (_item == null || _item.ArticoliDescrizionis!.Count<=0)
            {
                NotFound();
            }

            try
            {
                ViewBag.Item = _item!;

                if (art.Codice != _item!.Codice)
                {
                    //Si sta tentando di cambiare il codice
                    //Devo controllare se ne esiste già uno che ha quel codice
                    int countCheck = await this.ctx.Articolis.Where(a => a.Id != _item!.Id && a.Codice == art.Codice).CountAsync();
                    if (countCheck > 0)
                    {                        
                        throw new Exception("Articolo già esistente con il codice specificato");
                    }
                    else
                    {
                        _item!.Codice = art.Codice;
                    }
                }

                var descrtem = _item!.ArticoliDescrizionis!.FirstOrDefault()!;
                descrtem.Descrizione1 = art.Descrizione1 != null ? art.Descrizione1 : "";
                descrtem.Descrizione3 = art.Descrizione3 != null ? art.Descrizione3 : "";
                descrtem.Descrizione2 = art.Descrizione2 != null ? art.Descrizione2 : "";
                descrtem.Descrizione4 = art.Descrizione4 != null ? art.Descrizione4 : "";
                descrtem.DataUltimaRicezione = DateTime.Now;

                this.ctx.SaveChanges();
            }
            catch(Exception ex)
            {
                ex.ToString();
                ViewBag.error = ex.Message;
            }

            return View();
        }

        /// I20-1253: elimina una foto del prodotto dall'archivio dell'articolo, dalla Scheda articolo e
        /// dalla gestione delle foto del revisore. Prima la route c'era ma nessuna pagina la chiamava,
        /// toglieva qualunque foto, anche quella in uso, e rimandava alla scheda.
        ///
        /// Rifiuta le foto extra (hanno la loro eliminazione, SyncFoto/RimuoviFoto) e le foto in uso
        /// (EliminazioneFoto.InUso), anche quando la richiesta non passa dalla pagina. Toglie solo la
        /// riga dell'archivio: il file resta su Olimpo, e le lavorazioni che hanno quel GUID nei loro
        /// dati continuano a trovarlo.
        [HttpPost]
        [Route("SchedaArticolo/DeleteFoto/{id}")]
        public async Task<IActionResult> DeleteFoto(Int64 id, string? codice)
        {
            Articoli? articolo = await this.ctx.Articolis.Include(a => a.ArticoliFotos).Where(a => a.Codice == codice).FirstOrDefaultAsync();
            if (articolo == null)
            {
                return Ok(new { esito = false, error = "L'articolo " + codice + " non e' in archivio." });
            }

            var foto = articolo.ArticoliFotos!.FirstOrDefault(f => f.Id == id);
            if (foto == null)
            {
                return Ok(new { esito = false, error = "La foto " + id + " non e' fra quelle dell'articolo " + codice + "." });
            }
            if (!EliminazioneFoto.EFotoDelProdotto(foto))
            {
                return Ok(new { esito = false, error = "La foto " + foto.NomeReale + " non e' una foto del prodotto." });
            }
            if (EliminazioneFoto.InUso(foto, articolo.ArticoliFotos))
            {
                return Ok(new { esito = false, error = "La foto " + foto.NomeReale + " e' selezionata: non si puo' eliminare." });
            }

            this.ctx.ArticoliFotos.Remove(foto);
            await this.ctx.SaveChangesAsync();
            InvalidaKitDelCodice(codice);
            Console.WriteLine($"SchedaArticolo/DeleteFoto: eliminata la foto {foto.Id} ({foto.NomeReale}) dell'articolo {codice}");

            return Ok(new { esito = true, error = (string?)null });
        }


        [HttpPut]
        [Route("SchedaArticolo/AggiornaPrimario")]
        public async Task<IActionResult> AggiornaPrimario(string guidId, string codice)
        {

            Articoli? artItem = await this.ctx.Articolis.Include(f=>f.ArticoliFotos).Where(f => f.Codice == codice).FirstOrDefaultAsync();

            //Controllo che esista l'articolo
            if (artItem != null)
            {
                var el = artItem.ArticoliFotos!.First(f=>f.GuidId == guidId);
                el.DataModifica = DateTime.Now;
                ctx.SaveChanges();
                InvalidaKitDelCodice(codice);
            }

            return Ok();
        }

        /// I20-985: cambia solo dove vale una foto, senza toccare altro.
        ///
        /// Non si riusa SyncFoto/updateImmagineEsistente perche' quello, oltre alla
        /// destinazione, mette la foto in uso come primaria: su una foto dell'elenco vorrebbe
        /// dire promuoverla, mentre qui si sta solo dicendo dove vale. La foto si cerca per
        /// identificativo di riga e non per GuidId, perche' dello stesso file possono esistere
        /// piu' righe, una per destinazione, e per GuidId si finirebbe a cambiarne una a caso.
        [HttpPut]
        [Route("SchedaArticolo/AggiornaDestinazioneFoto")]
        public async Task<IActionResult> AggiornaDestinazioneFoto(long idFoto, string codice, string? area, string? canale)
        {
            Articoli? artItem = await this.ctx.Articolis.Include(f => f.ArticoliFotos).Where(f => f.Codice == codice).FirstOrDefaultAsync();

            if (artItem == null)
            {
                return NotFound("Articolo " + codice + " non trovato");
            }

            var foto = artItem.ArticoliFotos!.FirstOrDefault(f => f.Id == idFoto);

            if (foto == null)
            {
                return NotFound("Foto " + idFoto + " non trovata sull'articolo " + codice);
            }

            var destinazione = Utility.Main.destinazioneDellaFoto(area, canale);

            foto.Area = destinazione.area;
            foto.Canale = destinazione.canale;
            foto.DataModifica = DateTime.Now;
            ctx.SaveChanges();
            InvalidaKitDelCodice(codice);

            return Ok();
        }

        /// IST-578: una foto rimessa in uso, spostata di area/canale o eliminata cambia la foto che le
        /// lavorazioni con questa referenza scaricano: le liste del kit in cache dei tracciati che la
        /// contengono non valgono piu', come dopo le operazioni di SyncFoto e il caricamento
        /// dall'Archivio. Un errore qui non fa fallire l'operazione, che e' gia' salvata.
        private void InvalidaKitDelCodice(string? codice)
        {
            try
            {
                using var ctx2 = this._dbContextFactory2.CreateDbContext();
                GenerazioniCacheKit.InvalidaDeiCodici(ctx2.PromoTracciatiRecords, new[] { codice });
            }
            catch (Exception ex)
            {
                Console.WriteLine("SchedaArticolo: cache della lista del kit non invalidata per " + codice + " -> " + ex.Message);
            }
        }
    }
}
