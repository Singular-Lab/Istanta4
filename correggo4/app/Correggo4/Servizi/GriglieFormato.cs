namespace Correggo4.Servizi;

/// <summary>Una griglia: il nome com'e' scritto a sistema, e quanto e' grande.</summary>
public sealed record Griglia(string Nome, int Righe, int Colonne)
{
    /// <summary>Quante referenze ci stanno dentro.</summary>
    public int Posti => Righe * Colonne;
}

/// <summary>
/// Le griglie ammesse per una pagina del TIMONE (j254).
///
/// IL VERSO, che e' la cosa da non sbagliare: nel nome il PRIMO numero sono le COLONNE e il
/// secondo le RIGHE. Quindi "2x3" e' 2 colonne e 3 righe, e "1x3" e' una striscia verticale -
/// una colonna sola alta tre - non una banda orizzontale.
///
/// GIRATO IL 28/09 (j261). Prima era il contrario, righe per colonne: lo avevo capito male io.
/// Michele l'ha visto a schermo e l'ha detto chiaro: "nella 2x3 mi stai facendo 3 colonne e 2
/// righe, io voglio 3 righe e 2 colonne". Quindi comanda quello che si vede sulla pagina: primo
/// numero = colonne. Il numero dei posti non cambia (e' sempre il prodotto dei due), quindi non
/// c'e' niente da sistemare nei piani gia' salvati: cambia solo come si dispongono le caselle.
///
/// Le caselle si contano da 1, per righe, da sinistra a destra: in una 3x4 (3 colonne, 4 righe)
/// la casella 4 e' la prima della seconda riga.
///
/// CORREZIONE DEL 28/09, importante per chi legge la specifica: nel documento
/// claude/timone-specifica.md (paragrafi 6.3 e 11) c'e' scritto che le griglie ammesse si
/// leggono dal SourceFormati.json del cliente (campo dettagliGriglie) e che Correggo4 le chiede
/// a Istanta con GET /FicoProcess/getFormati. NON E' COSI': Michele ha chiarito che si era
/// sbagliato lui a dare quell'informazione, le griglie non stanno su Istanta. Di conseguenza non
/// serve nemmeno sapere che formato ha un volantino (il giro volantini.guid_kit_runtime ->
/// kit.guidFormato, la tabella formati vuota): la lista non dipende dal formato. Il documento va
/// corretto, il dettaglio sta in claude/timone-griglie.md.
/// </summary>
public static class GriglieFormato
{
    /// <summary>Tutte le griglie che ci sono a sistema, dalla piu' piccola alla piu' grande.</summary>
    /// (nome, righe, colonne): nel NOME il primo numero sono le colonne, qui dentro le righe
    /// vengono prima perche' e' l'ordine naturale per disegnare. Da qui la sensazione di
    /// "numeri girati": e' voluta, e questa tabella e' l'unico posto dove succede.
    /// IST-673: 1x2, 2x2, 4x3 e 6x4 sono arrivate con le griglie per area; a parita' di posti
    /// (3x4 e 4x3) viene prima quella che c'era gia'.
    public static readonly IReadOnlyList<Griglia> Tutte = new List<Griglia>
    {
        new("1x2", 2, 1),   //  1 colonna  x 2 righe =  2 posti   (IST-673)
        new("1x3", 3, 1),   //  1 colonna  x 3 righe =  3 posti
        new("2x2", 2, 2),   //  2 colonne  x 2 righe =  4         (IST-673)
        new("2x3", 3, 2),   //  2 colonne  x 3 righe =  6
        new("2x4", 4, 2),   //  2 colonne  x 4 righe =  8
        new("3x3", 3, 3),   //  3 colonne  x 3 righe =  9
        new("3x4", 4, 3),   //  3 colonne  x 4 righe = 12
        new("4x3", 3, 4),   //  4 colonne  x 3 righe = 12         (IST-673)
        new("4x4", 4, 4),   //  4 colonne  x 4 righe = 16
        new("5x4", 4, 5),   //  5 colonne  x 4 righe = 20
        new("6x4", 4, 6)    //  6 colonne  x 4 righe = 24         (IST-673)
    };

    /// <summary>
    /// IST-673: le griglie che l'Agenzia puo' applicare nell'impaginato, per area del volantino
    /// (elenco della issue, 30/12: «sennò si rischia che mettano griglie che io poi non posso
    /// applicare nell'impaginato»). Le chiavi sono le aree gia' normalizzate (NormalizzaArea).
    /// </summary>
    private static readonly IReadOnlyDictionary<string, string[]> PerArea = new Dictionary<string, string[]>
    {
        ["B"]  = new[] { "1x2", "1x3", "2x2", "2x3", "3x3", "4x3" },
        ["B1"] = new[] { "1x2", "1x3", "2x2", "2x3", "3x3", "4x3" },
        ["A-"] = new[] { "2x2", "2x3", "3x3", "4x3" },
        ["A"]  = new[] { "2x3", "2x4", "3x3", "3x4", "4x4", "5x4", "6x4" }
    };

    /// <summary>Le sette griglie di prima, per i volantini senza area o con un'area che non e' in PerArea.</summary>
    private static readonly string[] SenzaArea = { "1x3", "2x3", "2x4", "3x3", "3x4", "4x4", "5x4" };

    /// <summary>
    /// IST-673: l'area come la vogliono le griglie. «A-» si scrive anche «Ameno» (la promo
    /// 0S2_27_Ameno e' del canale A-): le due forme sono la stessa area. Maiuscole e spazi non contano.
    /// </summary>
    public static string? NormalizzaArea(string? area)
    {
        if (string.IsNullOrWhiteSpace(area)) return null;
        string a = area.Trim().Replace(" ", "").ToUpperInvariant();
        return a == "AMENO" ? "A-" : a;
    }

    /// <summary>
    /// IST-673: l'area del volantino per le griglie. Prima quella in fondo al titolo, come nella
    /// testata della finestra del prodotto (VolantiniController.CanaleArea); se il titolo non ne
    /// dice una che abbia le sue griglie, l'ultimo pezzo del nome della promo («0S2_27_Ameno» -> A-,
    /// «0S24_26_B» -> B). Null se nessuno dei due la dice: allora valgono le griglie di prima.
    /// </summary>
    public static string? AreaDelVolantino(string? titolo, string? classificazione)
    {
        var (_, area) = Controllers.VolantiniController.CanaleArea(titolo ?? "", classificazione ?? "");
        string? dalTitolo = NormalizzaArea(area);
        if (dalTitolo != null && PerArea.ContainsKey(dalTitolo)) return dalTitolo;

        string? ultimo = (classificazione ?? "").Split('_', StringSplitOptions.RemoveEmptyEntries).LastOrDefault();
        string? dallaPromo = NormalizzaArea(ultimo);
        return dallaPromo != null && PerArea.ContainsKey(dallaPromo) ? dallaPromo : null;
    }

    /// <summary>
    /// Le griglie che si possono scegliere per un volantino dell'area data, dalla piu' piccola.
    ///
    /// Michele (28/09) l'aveva detto: un giorno la lista andra' ristretta per area. Da IST-673
    /// (30/12) lo e': B e B1, A- e A hanno ciascuna le sue (PerArea); senza area, o con un'area
    /// che non e' fra quelle, restano le sette di prima. Tutto il resto del timone - la scelta
    /// della griglia, la pagina piena che cerca "la piu' piccola che basti", la griglia di
    /// partenza indovinata dall'impaginato - chiama di qui. L'area si ricava con AreaDelVolantino.
    /// </summary>
    public static IReadOnlyList<Griglia> Ammesse(string? area = null)
    {
        string? a = NormalizzaArea(area);
        string[] nomi = a != null && PerArea.TryGetValue(a, out var perArea) ? perArea : SenzaArea;
        return Tutte.Where(g => nomi.Contains(g.Nome)).ToList();
    }

    /// <summary>
    /// La griglia con quel nome, fra TUTTE quelle a sistema. IST-673: non solo fra le ammesse
    /// dell'area, perche' una pagina salvata prima con una griglia che oggi la sua area non offre
    /// deve continuare a disegnarsi; se una griglia si puo' ancora scegliere lo dice Ammesse.
    /// </summary>
    public static Griglia? Trova(string? nome) =>
        string.IsNullOrWhiteSpace(nome) ? null
        : Tutte.FirstOrDefault(g => string.Equals(g.Nome, nome.Trim(), StringComparison.OrdinalIgnoreCase));

    /// <summary>IST-673: se la griglia con quel nome si puo' scegliere per un volantino dell'area data.</summary>
    public static bool Ammessa(string? nome, string? area) =>
        !string.IsNullOrWhiteSpace(nome)
        && Ammesse(area).Any(g => string.Equals(g.Nome, nome.Trim(), StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// La piu' piccola griglia in cui ci stanno "quante" referenze, fra quelle dell'area. Serve alla
    /// regola della pagina piena (specifica 6.2): si sceglie la piu' piccola che basta, non la piu'
    /// grande. Null se non ne basta nessuna: allora la referenza va in sospeso.
    /// </summary>
    public static Griglia? PiuPiccolaCheBasta(int quante, string? area = null) =>
        Ammesse(area).Where(g => g.Posti >= quante).OrderBy(g => g.Posti).FirstOrDefault();

    /// <summary>
    /// Riga e colonna (da 1) della casella numero "posizione" in una griglia. Le caselle si
    /// contano per righe, da sinistra a destra.
    /// </summary>
    public static (int Riga, int Colonna) Casella(Griglia g, int posizione)
    {
        int i = posizione - 1;
        return (i / g.Colonne + 1, i % g.Colonne + 1);
    }
}
