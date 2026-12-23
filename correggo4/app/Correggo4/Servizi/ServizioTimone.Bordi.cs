using System.Text.Json;

namespace Correggo4.Servizi;

/// <summary>
/// IST-623: IL BORDO SPOSTATO FRA DUE REFERENZE AFFIANCATE (solo Coop).
///
/// Aurora (Marketing Coop) voleva due prodotti a meta' riga ciascuno in una riga da tre caselle: con
/// le caselle intere si arriva a 1+1, e il buco che resta i Category corrono a riempirlo, oppure a 2+1.
/// Da qui, su una referenza ALLARGATA ad almeno due caselle in larghezza, il bordo verso una referenza
/// che le sta accanto alle stesse righe si trascina a scatti di un quarto di casella: la vicina si
/// allarga o si stringe di altrettanto. Le caselle occupate, la numerazione e i posti non cambiano: il
/// bordo e' un aggiustamento disegnato sopra le caselle, e i conti di posizioni e posti restano quelli.
///
/// Il bordo si scrive sulla referenza allargata (sinistro e destro, in caselle, positivo = verso destra)
/// e vale solo finche' la regola tiene: referenza allargata, vicina che comincia e finisce
/// alle stesse righe, nessuna delle due piu' stretta di mezza casella.
///
/// IN VERTICALE (secondo giro di IST-623) vale la stessa regola girata: su una referenza ALTA almeno due
/// righe il bordo sopra o sotto si sposta verso la vicina che comincia e finisce alle stesse colonne
/// (sopra e sotto, positivo = verso il basso). Una referenza larga due e alta una sposta solo i bordi
/// laterali. Il codice e' uno solo: il verticale e' l'orizzontale sulla griglia trasposta. Quando la regola non tiene piu'
/// (la referenza si sposta, cambia misura, la vicina se ne va, la pagina cambia griglia) il bordo torna
/// sulla casella. E' LA STESSA REGOLA di bordiValidi in wwwroot/js/timone.js: se cambia la', va cambiata
/// anche qui, altrimenti il menabo' mostra una cosa e il Report Correggo ne manda un'altra.
///
/// NIENTE DATABASE: i bordi non stanno nelle tabelle del timone (l'utente non vuole cambiare lo schema)
/// ma in un file JSON per piano, timone-bordi/&lt;id del piano&gt;.json nella cartella dei volantini
/// (Storage:VolantiniPath). Il file porta la revisione del piano con cui e' stato scritto: se non
/// coincide con quella del database, o se manca o non si legge, i bordi tornano tutti sulle caselle e
/// il resto del menabo' va avanti come prima.
/// </summary>
public sealed partial class ServizioTimone
{
    /// <summary>IST-623: il bordo si muove a scatti di un quarto di casella.</summary>
    public const decimal PassoBordo = 0.25m;

    /// <summary>IST-623: nessuna delle due referenze diventa piu' stretta di mezza casella.</summary>
    public const decimal LarghezzaMinimaBordo = 0.5m;

    /// <summary>IST-623: una referenza in casella di una pagina, con i bordi che porta scritti.</summary>
    public sealed record VoceConBordi(long Id, int Posizione, int Colonne, int Righe,
                                      decimal BordoSinistro, decimal BordoDestro,
                                      decimal BordoSopra = 0m, decimal BordoSotto = 0m);

    /// <summary>IST-623: i quattro bordi scritti su una referenza, in caselle.</summary>
    public readonly record struct BordiDellaVoce(decimal Sinistro, decimal Destro, decimal Sopra = 0m, decimal Sotto = 0m)
    {
        public bool Nessuno => Sinistro == 0m && Destro == 0m && Sopra == 0m && Sotto == 0m;
    }

    /// <summary>
    /// IST-623: di quanto si spostano, in caselle, il bordo sinistro (X1), il bordo destro (X2), quello
    /// sopra (Y1) e quello sotto (Y2) di ogni referenza della pagina, compresa la vicina che segue il
    /// bordo di una referenza allargata.
    /// </summary>
    public sealed record SpostamentoBordi(decimal X1, decimal X2, decimal Y1 = 0m, decimal Y2 = 0m);

    /// <summary>Arrotonda al quarto di casella; fuori misura (oltre dieci caselle) vale zero.</summary>
    public static decimal ArrotondaBordo(decimal? valore)
    {
        decimal v = valore ?? 0m;
        if (v > 10m || v < -10m) return 0m;
        return Math.Round(v / PassoBordo, MidpointRounding.AwayFromZero) * PassoBordo;
    }

    /// <summary>
    /// IST-623: i bordi che valgono, voce per voce, su una pagina con la griglia <paramref name="griglia"/>:
    /// i laterali (BordiInRiga) e quelli sopra e sotto, con la stessa regola sulla griglia trasposta.
    /// </summary>
    public static Dictionary<long, BordiDellaVoce> BordiValidi(Griglia? griglia, IReadOnlyList<VoceConBordi> voci)
    {
        var oriz = BordiInRiga(griglia, voci);
        var vert = BordiInRiga(Trasposta(griglia), Trasposte(griglia, voci));
        return voci.ToDictionary(v => v.Id,
            v => new BordiDellaVoce(oriz[v.Id].Sinistro, oriz[v.Id].Destro, vert[v.Id].Sinistro, vert[v.Id].Destro));
    }

    /// <summary>
    /// IST-623: lo spostamento dei quattro bordi di ogni referenza, dai bordi validi: la referenza
    /// allargata sposta il suo bordo, la vicina segue con il bordo che hanno in comune.
    /// </summary>
    public static Dictionary<long, SpostamentoBordi> Spostamenti(Griglia? griglia, IReadOnlyList<VoceConBordi> voci)
    {
        var oriz = SpostamentiInRiga(griglia, voci);
        var vert = SpostamentiInRiga(Trasposta(griglia), Trasposte(griglia, voci));
        return voci.ToDictionary(v => v.Id,
            v => new SpostamentoBordi(oriz[v.Id].X1, oriz[v.Id].X2, vert[v.Id].X1, vert[v.Id].X2));
    }

    /// <summary>IST-623: la griglia girata, righe al posto delle colonne.</summary>
    private static Griglia? Trasposta(Griglia? g) => g == null ? null : new Griglia(g.Nome, g.Colonne, g.Righe);

    /// <summary>
    /// IST-623: le voci sulla griglia girata: la casella (riga r, colonna c) diventa (riga c, colonna r),
    /// larghezza e altezza si scambiano, il bordo sopra fa da sinistro e quello sotto da destro.
    /// </summary>
    private static List<VoceConBordi> Trasposte(Griglia? g, IReadOnlyList<VoceConBordi> voci) =>
        voci.Select(v =>
        {
            if (g == null || v.Posizione < 1 || v.Posizione > g.Posti)
                return new VoceConBordi(v.Id, 0, v.Righe, v.Colonne, v.BordoSopra, v.BordoSotto);
            int i = v.Posizione - 1, c0 = i % g.Colonne, r0 = i / g.Colonne;
            return new VoceConBordi(v.Id, c0 * g.Righe + r0 + 1, v.Righe, v.Colonne, v.BordoSopra, v.BordoSotto);
        }).ToList();

    /// <summary>
    /// IST-623: i bordi laterali che valgono, voce per voce (BordoSinistro, BordoDestro), su una pagina con la
    /// griglia <paramref name="griglia"/>. Un bordo vale solo su una referenza larga almeno due caselle,
    /// verso una vicina che comincia e finisce alle sue stesse righe, e se nessuna delle referenze
    /// coinvolte diventa piu' stretta di mezza casella. Se un bordo condiviso e' scritto da tutte e due
    /// le parti, vale quello della referenza piu' a sinistra. Tutto il resto torna a zero.
    /// </summary>
    private static Dictionary<long, (decimal Sinistro, decimal Destro)> BordiInRiga(
        Griglia? griglia, IReadOnlyList<VoceConBordi> voci)
    {
        var validi = voci.ToDictionary(v => v.Id, _ => (Sinistro: 0m, Destro: 0m));
        if (griglia == null || griglia.Colonne < 2) return validi;
        int col = griglia.Colonne;

        var ordinate = voci.Where(v => v.Posizione >= 1 && v.Posizione <= griglia.Posti)
                           .OrderBy(v => v.Posizione).ThenBy(v => v.Id).ToList();
        foreach (var v in ordinate)
        {
            if (v.Colonne < 2) continue;
            decimal sin = ArrotondaBordo(v.BordoSinistro), des = ArrotondaBordo(v.BordoDestro);
            if (sin != 0m)
            {
                var n = Vicina(col, ordinate, v, -1);
                if (n != null && validi[n.Id].Destro == 0m) validi[v.Id] = (sin, validi[v.Id].Destro);
            }
            if (des != 0m)
            {
                var n = Vicina(col, ordinate, v, +1);
                if (n != null && validi[n.Id].Sinistro == 0m) validi[v.Id] = (validi[v.Id].Sinistro, des);
            }
        }

        // Mezza casella almeno, per tutti: un bordo che stringe troppo qualcuno torna sulla casella.
        // Si ripete finche' non cambia piu' niente, perche' togliere un bordo cambia le larghezze.
        for (int giro = 0; giro < voci.Count + 1; giro++)
        {
            var sp = SpostamentiDa(col, ordinate, validi);
            var stretta = ordinate.FirstOrDefault(v => v.Colonne - sp[v.Id].X1 + sp[v.Id].X2 < LarghezzaMinimaBordo);
            if (stretta == null) break;
            // via i bordi che toccano la referenza troppo stretta, sui due lati
            var sinistra = Vicina(col, ordinate, stretta, -1);
            var destra = Vicina(col, ordinate, stretta, +1);
            validi[stretta.Id] = (0m, 0m);
            if (sinistra != null) validi[sinistra.Id] = (validi[sinistra.Id].Sinistro, 0m);
            if (destra != null) validi[destra.Id] = (0m, validi[destra.Id].Destro);
        }
        return validi;
    }

    /// <summary>IST-623: lo spostamento dei due bordi laterali di ogni referenza (X1, X2).</summary>
    private static Dictionary<long, SpostamentoBordi> SpostamentiInRiga(
        Griglia? griglia, IReadOnlyList<VoceConBordi> voci)
    {
        if (griglia == null || griglia.Colonne < 2)
            return voci.ToDictionary(v => v.Id, _ => new SpostamentoBordi(0m, 0m));
        var ordinate = voci.Where(v => v.Posizione >= 1 && v.Posizione <= griglia.Posti)
                           .OrderBy(v => v.Posizione).ThenBy(v => v.Id).ToList();
        var sp = SpostamentiDa(griglia.Colonne, ordinate, BordiInRiga(griglia, voci));
        foreach (var v in voci) sp.TryAdd(v.Id, new SpostamentoBordi(0m, 0m));
        return sp;
    }

    private static Dictionary<long, SpostamentoBordi> SpostamentiDa(
        int col, IReadOnlyList<VoceConBordi> ordinate, Dictionary<long, (decimal Sinistro, decimal Destro)> validi)
    {
        var x1 = ordinate.ToDictionary(v => v.Id, _ => 0m);
        var x2 = ordinate.ToDictionary(v => v.Id, _ => 0m);
        foreach (var v in ordinate)
        {
            var (sin, des) = validi.TryGetValue(v.Id, out var b) ? b : (0m, 0m);
            if (sin != 0m && Vicina(col, ordinate, v, -1) is { } n1) { x1[v.Id] = sin; x2[n1.Id] = sin; }
            if (des != 0m && Vicina(col, ordinate, v, +1) is { } n2) { x2[v.Id] = des; x1[n2.Id] = des; }
        }
        return ordinate.ToDictionary(v => v.Id, v => new SpostamentoBordi(x1[v.Id], x2[v.Id]));
    }

    /// <summary>
    /// IST-623: la referenza che sta subito a sinistra (lato -1) o a destra (lato +1) di
    /// <paramref name="v"/>, se comincia e finisce alle sue stesse righe. Null se non c'e'.
    /// </summary>
    private static VoceConBordi? Vicina(int col, IReadOnlyList<VoceConBordi> voci, VoceConBordi v, int lato)
    {
        int c0 = (v.Posizione - 1) % col, r0 = (v.Posizione - 1) / col;
        int c = lato > 0 ? c0 + v.Colonne : c0 - 1;
        if (c < 0 || c >= col) return null;
        return voci.FirstOrDefault(x => x.Id != v.Id
            && (x.Posizione - 1) / col == r0 && x.Righe == v.Righe
            && (lato > 0 ? (x.Posizione - 1) % col == c
                         : (x.Posizione - 1) % col + x.Colonne - 1 == c));
    }

    // ------------------------------------------------------------------ il file dei bordi

    /// <summary>
    /// IST-623: la cartella dei file dei bordi. Null = i bordi non si leggono e non si scrivono (i test
    /// e chi crea il servizio a mano senza dirgliela).
    /// </summary>
    public string? CartellaBordi { get; init; }

    /// <summary>IST-623: timone-bordi sotto Storage:VolantiniPath, con lo stesso default di Program.cs.</summary>
    public static string CartellaBordiDa(IConfiguration config) =>
        Path.Combine(config["Storage:VolantiniPath"] ?? "/srv/istanta4/correggo4/storage/volantini", "timone-bordi");

    private sealed class FileBordi
    {
        public int Revisione { get; set; }
        public Dictionary<string, BordiVoce> Voci { get; set; } = new();
    }

    private sealed class BordiVoce
    {
        public decimal Sinistro { get; set; }
        public decimal Destro { get; set; }
        // secondo giro: un file scritto prima non li ha, e valgono zero
        public decimal Sopra { get; set; }
        public decimal Sotto { get; set; }
    }

    private static readonly JsonSerializerOptions JsonBordi = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private string? PercorsoBordi(long idPiano) =>
        string.IsNullOrWhiteSpace(CartellaBordi) ? null : Path.Combine(CartellaBordi, $"{idPiano}.json");

    /// <summary>
    /// IST-623: i bordi scritti per il piano, per id della voce, gia' arrotondati al quarto. Vuoto se
    /// il file manca, non si legge o e' di un'altra revisione: allora tutto torna sulle caselle.
    /// </summary>
    internal Dictionary<long, BordiDellaVoce> LeggiBordi(long idPiano, int revisione)
    {
        var bordi = new Dictionary<long, BordiDellaVoce>();
        string? percorso = PercorsoBordi(idPiano);
        if (percorso == null || !File.Exists(percorso)) return bordi;
        try
        {
            var f = JsonSerializer.Deserialize<FileBordi>(File.ReadAllText(percorso), JsonBordi);
            if (f == null || f.Revisione != revisione) return bordi;
            foreach (var (chiave, b) in f.Voci)
            {
                if (!long.TryParse(chiave, out long id) || b == null) continue;
                var valore = new BordiDellaVoce(ArrotondaBordo(b.Sinistro), ArrotondaBordo(b.Destro),
                                                ArrotondaBordo(b.Sopra), ArrotondaBordo(b.Sotto));
                if (!valore.Nessuno) bordi[id] = valore;
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            bordi.Clear();
        }
        return bordi;
    }

    /// <summary>
    /// IST-623: prepara il file dei bordi del piano accanto a quello vero (.tmp) e restituisce il
    /// passo che lo mette al suo posto, da fare dopo il commit: cosi' un salvataggio che non va a
    /// buon fine non lascia bordi nuovi, e un file che non si riesce a scrivere ferma il salvataggio
    /// prima che tocchi il database. Senza bordi il file si cancella. Null = niente da fare.
    /// </summary>
    internal Action? PreparaBordi(long idPiano, int revisione, IReadOnlyDictionary<long, BordiDellaVoce> bordi)
    {
        string? percorso = PercorsoBordi(idPiano);
        if (percorso == null) return null;
        var voci = bordi.Where(b => !b.Value.Nessuno)
                        .ToDictionary(b => b.Key.ToString(System.Globalization.CultureInfo.InvariantCulture),
                                      b => new BordiVoce { Sinistro = b.Value.Sinistro, Destro = b.Value.Destro,
                                                           Sopra = b.Value.Sopra, Sotto = b.Value.Sotto });
        if (voci.Count == 0)
            return File.Exists(percorso) ? () => File.Delete(percorso) : null;
        Directory.CreateDirectory(Path.GetDirectoryName(percorso)!);
        string provvisorio = percorso + ".tmp";
        File.WriteAllText(provvisorio, JsonSerializer.Serialize(new FileBordi { Revisione = revisione, Voci = voci }, JsonBordi));
        return () => File.Move(provvisorio, percorso, overwrite: true);
    }

    /// <summary>IST-623: un piano rifatto da capo ha un id nuovo; il file di quello vecchio si butta.</summary>
    internal void CancellaBordi(long idPiano)
    {
        string? percorso = PercorsoBordi(idPiano);
        try { if (percorso != null && File.Exists(percorso)) File.Delete(percorso); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
