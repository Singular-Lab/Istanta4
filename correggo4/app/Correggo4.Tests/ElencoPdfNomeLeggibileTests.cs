using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// IST-675: nell'elenco «PDF caricati per canale» della colonna Promo attive il nome del volantino
/// (senza il nome della promo) si legge almeno fino a sette caratteri, «TDM_A-», anche con la casella
/// TIMONE e il numero delle correzioni nella stessa riga. Caratteri e spazi della riga sono un po' piu'
/// piccoli e, se manca spazio, si accorcia «v2 · 32p», non il nome. La schermata si disegna nel browser:
/// si controlla il codice della pagina, come in ElencoPdfApreVolantinoTests.
/// </summary>
public class ElencoPdfNomeLeggibileTests
{
    private static string Home() =>
        File.ReadAllText(Path.Combine(RadiceApplicazione(), "Views", "Volantini", "Index.cshtml")).Replace("\r\n", "\n");

    [Fact]
    public void Il_nome_tiene_almeno_sette_caratteri_ed_e_piu_piccolo()
    {
        string html = Home();
        Assert.Contains(".pdf .nm{flex:1 0 0;min-width:7ch;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:550;font-size:12px}", html);
        // non piu' il nome che poteva sparire del tutto
        Assert.DoesNotContain(".pdf .nm{flex:1;min-width:0;", html);
    }

    [Fact]
    public void Quando_manca_spazio_si_accorcia_versione_e_pagine()
    {
        string html = Home();
        Assert.Contains(".pdf .mt{flex:0 1 auto;min-width:0;font-size:10.5px;color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}", html);
    }

    [Fact]
    public void La_riga_ha_spazi_piu_stretti_e_la_casella_TIMONE_piu_compatta()
    {
        string html = Home();
        Assert.Contains("display:flex;align-items:center;gap:5px;width:100%;border:0;background:none;cursor:pointer;text-align:left;", html);
        Assert.Contains(".pdf .st.tim{background:#7a1e2d;color:#fff;letter-spacing:.2px;padding-inline:5px;font-size:9.5px;", html);
        // il lampeggio resta
        Assert.Contains("animation:timLampeggia 1.25s ease-in-out infinite}", html);
    }

    [Fact]
    public void Il_titolo_intero_resta_nel_suggerimento_della_riga()
    {
        Assert.Contains("data-id=\"${v.id}\" title=\"Apri ${esc(v.titolo)}\">", Home());
    }

    // Come ElencoPdfApreVolantinoTests: la cartella del progetto risalendo da quella dei test.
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
