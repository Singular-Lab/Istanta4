namespace Correggo4.Models.Vista;

/// <summary>Un pezzo di descrizione con la sua fascia colorata.</summary>
public sealed record PezzoDescrizione(string Tag, string Testo);

public sealed class CampoReferenza
{
    public string Etichetta { get; set; } = "";
    public string Valore { get; set; } = "";
}

public sealed class NotaSuBox
{
    public long Id { get; set; }
    public string Descrizione { get; set; } = "";
    public string Autore { get; set; } = "";
    public DateTime Data { get; set; }
    public short Stato { get; set; }
    public double Posx { get; set; }
    public double Posy { get; set; }
}

public sealed class BoxReferenza
{
    public long Id { get; set; }
    public string NomeBox { get; set; } = "";      // BOX_STD
    public string Basecode { get; set; } = "";
    public string? Gruppo { get; set; }

    // IST-462: il testo del bollino del box (Correggo.Alias nel contenuto), null senza bollino.
    public string? Alias { get; set; }

    /// <summary>
    /// IST-462: cosa si legge passando il mouse sul box: il bollino se c'e', altrimenti il codice del box
    /// (e, se un box non avesse codice, il suo nome): un'etichetta c'e' sempre.
    /// </summary>
    public string Etichetta =>
        !string.IsNullOrWhiteSpace(Alias) ? Alias
        : !string.IsNullOrWhiteSpace(Basecode) ? Basecode
        : NomeBox;

    // Geometria nelle unita' della pagina
    public decimal X { get; set; }
    public decimal Y { get; set; }
    public decimal Larghezza { get; set; }
    public decimal Altezza { get; set; }

    public List<PezzoDescrizione> Descrizione { get; set; } = new();
    public string? GuidFoto { get; set; }
    public List<CampoReferenza> Campi { get; set; } = new();     // dai figli
    public List<CampoReferenza> Tracciato { get; set; } = new(); // da itemRefStringfied
    public List<string> Azioni { get; set; } = new();
    public List<NotaSuBox> Note { get; set; } = new();

    // Edit avanzato (j200): le azioni con le istruzioni, la descrizione coi tag delle fasce e la
    // posizione degli elementi figli (x, y, larghezza, altezza) per colorarli nel ritaglio.
    public List<Correggo4.Servizi.AzioneReferenza> Schema { get; set; } = new();
    public string DescrizioneGrezza { get; set; } = "";
    public Dictionary<string, double[]> Figli { get; set; } = new();

    // I20-1257: un box derivato e' una seconda impaginazione dello stesso record. Si correggono
    // solo le note (e l'OK); IdOriginale e' il box originale nel volantino, null se non c'e'.
    public bool Derivato { get; set; }
    public long? IdOriginale { get; set; }
}

public sealed class PaginaCorrezione
{
    public int Id { get; set; }
    public short Numero { get; set; }
    public string UrlImmagine { get; set; } = "";
    public string UrlMiniatura { get; set; } = "";
    public decimal Larghezza { get; set; }
    public decimal Altezza { get; set; }
    public List<BoxReferenza> Box { get; set; } = new();
    public int Correzioni => Box.Sum(b => b.Note.Count);
}

public sealed class VolantinoInCorrezione
{
    public int Id { get; set; }
    public string Titolo { get; set; } = "";
    public string Classificazione { get; set; } = "";
    public short Versione { get; set; }
    public DateTime ValiditaInizio { get; set; }
    public DateTime ValiditaFine { get; set; }
    public DateTime Scadenza { get; set; }
    public List<PaginaCorrezione> Pagine { get; set; } = new();
    public int TotaleCorrezioni => Pagine.Sum(p => p.Correzioni);
    public string UrlFoto { get; set; } = "";

    /// <summary>
    /// I20-1156: la testata della finestra del prodotto, "promo – canale/area" (il codice del
    /// prodotto lo aggiunge la pagina). Vedi VolantiniController.TestaProdotto.
    /// </summary>
    public string TestaProdotto { get; set; } = "";

    /// <summary>
    /// I20-1254: volantino delle aree B o B1: la finestra del prodotto ricalcola lo sconto CoopFi per
    /// difetto al multiplo di 5, come lo stampa l'esportazione. Vedi VolantiniController.ScontoAlMultiploDi5.
    /// </summary>
    public bool ScontoAlMultiploDi5 { get; set; }

    /// <summary>Aperto dallo storico (?v=): niente scritture (j213). UltimaVersione per l'avviso.</summary>
    public bool SolaLettura { get; set; }
    public short UltimaVersione { get; set; }

    /// <summary>Note, timbri e OK visto per l'editor (ServizioCorrezioni.CaricaAsync).</summary>
    public StatoCorrezioni Correzioni { get; set; } = new();
}
