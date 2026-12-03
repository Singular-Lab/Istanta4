using System.Buffers.Binary;
using System.Text;
using Correggo4.Ingestione;
using Xunit;

namespace Correggo4.Tests;

/// <summary>
/// TASK-0dd7fb81: il pacchetto puo' avere nella promo l'alias promoAlias, scritto dall'operatore nel Plugin
/// per un Correggo esterno a questa suite. Correggo4 lo ignora: il volantino resta quello della promo master.
/// </summary>
public class PromoAliasIgnoratoTests
{
    private static byte[] Pack(string json)
    {
        byte[] intestazione = Encoding.UTF8.GetBytes(json);
        byte[] pdf = Encoding.ASCII.GetBytes("%PDF-finto");
        var pack = new byte[4 + intestazione.Length + 4 + pdf.Length];
        BinaryPrimitives.WriteInt32BigEndian(pack.AsSpan(0, 4), intestazione.Length);
        intestazione.CopyTo(pack, 4);
        BinaryPrimitives.WriteInt32BigEndian(pack.AsSpan(4 + intestazione.Length, 4), pdf.Length);
        pdf.CopyTo(pack, 8 + intestazione.Length);
        return pack;
    }

    private static string Json(string? alias) =>
        "{\"promo\":{\"titolo\":\"Promo Dicembre_SUP_NORD\",\"classificatore\":\"Promo Dicembre\"," +
        "\"guidIdPromo\":\"22222222-2222-2222-2222-222222222222\",\"idLavorazioneIstanta\":42" +
        (alias == null ? "" : ",\"promoAlias\":\"" + alias + "\"") +
        "},\"pagine\":[],\"lista\":[]}";

    [Fact]
    public void Con_l_alias_il_pacchetto_e_quello_della_promo_master()
    {
        var con = LettorePack.Leggi(Pack(Json("Natale Speciale")), "7_volantino.pack").Pacchetto.promo!;
        var senza = LettorePack.Leggi(Pack(Json(null)), "7_volantino.pack").Pacchetto.promo!;

        Assert.Equal("Promo Dicembre_SUP_NORD", con.titolo);
        Assert.Equal("Promo Dicembre", con.classificatore);
        Assert.Equal(senza.titolo, con.titolo);
        Assert.Equal(senza.classificatore, con.classificatore);
        Assert.Equal(senza.guidIdPromo, con.guidIdPromo);
        Assert.Equal(senza.idLavorazioneIstanta, con.idLavorazioneIstanta);
    }
}
