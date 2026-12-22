using System.Text.RegularExpressions;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-618: nel menabò avanzato i loghi della scheda della casella si vedevano troppo piccoli. Il 21/11
/// erano passati da 17 a 30 pixel, ma in un quadrato sopra l'angolo della foto: un logo largo come
/// «Origine Italia» diventava una striscia di 30x10, coperta in parte dalla foto. Adesso stanno in una
/// fila in basso a sinistra della colonna della foto, alti 38 pixel nelle caselle piene, 29 nelle strette e
/// 22 nelle minime, e larghi secondo le loro proporzioni; un logo piu' largo del doppio della sua altezza
/// (la bandiera di «Origine Italia») e' piu' basso: 26, 20 e 16. Il logo largo si riconosce dalla forma,
/// non dalla sigla. La miniatura si chiede a 200 pixel. Tutto sta nel CSS e nel disegno della scheda in
/// wwwroot/js/timone.js.
/// </summary>
public class TimoneLoghiCasellaTests
{
    private static string Timone() =>
        File.ReadAllText(Path.Combine(RadiceApplicazione(), "wwwroot", "js", "timone.js")).Replace("\r\n", "\n");

    /// <summary>Il blocco di dichiarazioni CSS del selettore dato, esattamente quello.</summary>
    private static string Regola(string sorgente, string selettore)
    {
        var m = Regex.Matches(sorgente, "(?m)^" + Regex.Escape(selettore) + @" \{([^}]*)\}");
        Assert.True(m.Count == 1, $"«{selettore}» deve comparire una volta sola come regola, trovate {m.Count}");
        return Regex.Replace(m[0].Groups[1].Value, @"\s+", " ");
    }

    [Fact]
    public void Il_logo_ha_un_altezza_e_la_larghezza_delle_sue_proporzioni_non_un_quadrato()
    {
        string img = Regola(Timone(), ".tim_casella .sk .bolli img");
        Assert.Contains("height: 100%;", img);
        Assert.Contains("width: auto;", img);
        Assert.Contains("object-fit: contain;", img);
        // con tre loghi larghi la fila si stringe dentro la colonna, senza deformarli
        Assert.Contains("min-width: 0;", img);
        Assert.Contains("max-width: 100%;", img);
        Assert.DoesNotContain("width: 30px", img);
        Assert.DoesNotContain("height: 30px", img);
    }

    [Fact]
    public void I_loghi_stanno_in_fila_sotto_la_foto_e_non_sopra()
    {
        string t = Timone();
        string bolli = Regola(t, ".tim_casella .sk .bolli");
        Assert.DoesNotContain("position: absolute", bolli);
        Assert.Contains("display: flex;", bolli);
        Assert.Contains("width: 100%;", bolli);
        // in basso a sinistra: la fila parte da sinistra e la foto si centra nello spazio sopra
        Assert.Contains("justify-content: flex-start;", bolli);
        Assert.Contains("object-position: left bottom;", Regola(t, ".tim_casella .sk .bolli img"));
        Assert.Contains("margin: auto 0;", Regola(t, ".tim_casella .sk .foto > img"));
        // la colonna della foto e' una pila: foto sopra, loghi sotto
        string colonna = Regola(t, ".tim_casella .sk .foto");
        Assert.Contains("flex-direction: column;", colonna);
        // e nel disegno della scheda la fila dei loghi si aggiunge dopo la foto
        int foto = t.IndexOf("im.setAttribute('src', miniaturaDi(f.guidFoto, 220));", StringComparison.Ordinal);
        int loghi = t.IndexOf("bo.className = 'bolli';", StringComparison.Ordinal);
        Assert.True(foto >= 0 && loghi > foto, "la fila dei loghi va dopo la foto nella colonna");
    }

    [Fact]
    public void Le_altezze_sono_38_nelle_piene_29_nelle_strette_e_22_nelle_minime()
    {
        string t = Timone();
        Assert.Contains("height: 38px;", Regola(t, ".tim_casella .sk .bolli"));
        Assert.Contains("height: 29px;", Regola(t, ".tim_casella.stretta .sk .bolli"));
        Assert.Contains("height: 22px;", Regola(t, ".tim_casella.minima .sk .bolli"));
    }

    [Fact]
    public void Il_logo_molto_largo_e_piu_basso_26_20_e_16()
    {
        string t = Timone();
        Assert.Contains("height: 26px;", Regola(t, ".tim_casella .sk .bolli img.largo"));
        Assert.Contains("height: 20px;", Regola(t, ".tim_casella.stretta .sk .bolli img.largo"));
        Assert.Contains("height: 16px;", Regola(t, ".tim_casella.minima .sk .bolli img.largo"));
    }

    [Fact]
    public void Il_logo_largo_si_riconosce_dalla_forma_e_non_dalla_sigla()
    {
        string t = Timone();
        int load = t.IndexOf("li.addEventListener('load', function () {", StringComparison.Ordinal);
        int src = t.IndexOf("li.setAttribute('src', miniaturaDi(l.guidId, 200));", StringComparison.Ordinal);
        Assert.True(load >= 0 && src > load, "il «load» si aggancia prima del src, se no un logo gia' in cache non lo vede");
        Assert.Contains("if (this.naturalHeight > 0 && this.naturalWidth > 2 * this.naturalHeight) this.classList.add('largo');", t);
        // nessuna sigla di un cliente nel menabò avanzato
        Assert.DoesNotContain("OrigineItalia", t);
        Assert.DoesNotContain("ProdottoinItalia", t);
    }

    [Fact]
    public void La_regola_della_foto_non_rimpicciolisce_i_loghi()
    {
        string t = Timone();
        // «.foto img» prenderebbe anche le img dentro .bolli (max-height 84% della colonna): solo la foto
        Assert.DoesNotMatch(@"(?m)^\.tim_casella(\.\w+)? \.sk \.foto img \{", t);
        string foto = Regola(t, ".tim_casella .sk .foto > img");
        Assert.Contains("max-height: 84%;", foto);
        Assert.Contains("min-height: 0;", foto);
        Assert.Contains("max-height: 100%;", Regola(t, ".tim_casella.minima .sk .foto > img"));
    }

    [Fact]
    public void La_miniatura_del_logo_si_chiede_a_200_pixel_e_restano_al_massimo_tre_loghi()
    {
        string t = Timone();
        Assert.Contains("li.setAttribute('src', miniaturaDi(l.guidId, 200));", t);
        Assert.DoesNotContain("miniaturaDi(l.guidId, 60)", t);
        Assert.Contains("loghi.slice(0, 3).forEach(function (l) {", t);
    }

    private static string RadiceApplicazione()
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
        {
            string candidata = Path.Combine(d.FullName, "Correggo4");
            if (File.Exists(Path.Combine(candidata, "Correggo4.csproj")))
                return candidata;
        }
        throw new DirectoryNotFoundException("Cartella del progetto Correggo4 non trovata sopra " + AppContext.BaseDirectory);
    }
}
