using Istanta.Models;
using Istanta.Utility;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Istanta.Controllers
{
    /// <summary>
    /// TASK-115c02c7: le descrizioni cambiate in produzione, per il pre-staging.
    ///
    /// Quando Istanta va in produzione il pre-staging smette di modificare le descrizioni e ogni pochi
    /// minuti scarica da qui quelle cambiate: GET /api/prestaging/descrizioni?dal=&lt;data&gt; con
    /// Authorization: Bearer &lt;jwt&gt;. Il JWT lo firma il pre-staging con la chiave condivisa
    /// (PrestagingSync:ChiaveFirma, HS256) e porta iss, aud ed exp.
    ///
    /// Controller a parte: non passa dalla sessione Istanta ne' dalla verifica tramite Fico
    /// (LoginMiddleWare lascia passare /api/prestaging/), l'unico controllo e' il JWT.
    /// Regole della selezione in PrestagingSyncDescrizioni.
    /// </summary>
    [Route("api/prestaging")]
    public class PrestagingSyncController : Controller
    {
        private readonly IDbContextFactory<edro21_dbContext> _dbContextFactory;
        private readonly PrestagingSyncOpzioni _opzioni;

        public PrestagingSyncController(IDbContextFactory<edro21_dbContext> dbContextFactory, IOptions<PrestagingSyncOpzioni> opzioni)
        {
            _dbContextFactory = dbContextFactory;
            _opzioni = opzioni.Value;
        }

        [HttpGet("descrizioni")]
        public async Task<IActionResult> Descrizioni([FromQuery] string? dal)
        {
            // Senza chiave configurata la chiamata non esiste.
            if (!_opzioni.Configurata)
                return NotFound();

            if (!await PrestagingSyncDescrizioni.TokenValidoAsync(Request.Headers.Authorization.ToString(), _opzioni))
                return Unauthorized(new { error = "token_non_valido" });

            if (!PrestagingSyncDescrizioni.ProvaLeggiDal(dal, out DateTime dataDal))
                return BadRequest(new
                {
                    error = "dal_non_valido",
                    message = "Indicare dal come data senza fuso orario, per esempio 2027-01-10T08:00:00.000000: la dataModifica piu' recente ricevuta."
                });

            await using var ctx = await _dbContextFactory.CreateDbContextAsync(HttpContext.RequestAborted);
            var righe = await PrestagingSyncDescrizioni
                .Filtra(ctx.ArticoliDescrizionis.AsNoTracking(), dataDal, DateTime.Now, _opzioni.MargineSecondi)
                .Select(d => new { d, codice = d.IdArticolo != null ? d.IdArticoloNavigation.Codice : null })
                .ToListAsync(HttpContext.RequestAborted);

            var elementi = righe.Select(r => PrestagingSyncDescrizioni.Converti(r.d, r.codice)).ToList();
            return Ok(new { elementi });
        }
    }
}
