using System.Text;
using AgenziaLib;
using IstantaLib;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-ce622978: test di non regressione ("golden master") dell'esportazione volantino di Edro21
/// per i box del format vecchio (BOX1, BOX4, BOX6, BOX7, BOX12, BOX14, BOX40, BOX41), da tenere
/// fermo prima di ristrutturare esportaVolantino per separare il BOX101 del format nuovo.
///
/// Il test esegue davvero Edro21.esportaVolantino con i file di configurazione del cliente in
/// Istanta/wwwroot/external_source/Edro21/, su record d'ingresso inventati (descrizioni, codici e
/// prezzi di prova, nessun dato reale), e confronta record per record i campi compilati, quelli
/// cancellati e alcuni campi del record che l'esportazione scrive (meccanica tradotta, prezzi
/// riscritti, loghi automatici...) con il riferimento salvato in Dati/EsportazioneEdro21BoxVecchi.json.
///
/// Se una modifica cambia di proposito l'uscita, il riferimento si rigenera con la variabile
/// d'ambiente AGGIORNA_RIFERIMENTO_EDRO21=1 (spenta per default) e il diff del JSON va rivisto:
/// ogni differenza e' un cambiamento di cio' che arriva al Plugin.
/// </summary>
public class EsportazioneEdro21BoxVecchiTests
{
    private const string VariabileRigenerazione = "AGGIORNA_RIFERIMENTO_EDRO21";
    private const string FileRiferimento = "tests/Istanta.Suite.Tests/Dati/EsportazioneEdro21BoxVecchi.json";
    internal const string CartellaCliente = "Istanta/wwwroot/external_source/Edro21/";

    // Guid di configurazione presi da SourceACPV.json di Edro21.
    private static readonly Dictionary<string, string> GuidAree = new()
    {
        ["TO"] = "6dac0acd-d1d0-475c-b38b-95e07ca1df43",
        ["LA"] = "1247eeb5-abd4-424a-a67d-69dc0d3b012f",
        ["LI"] = "bb9be227-b641-46ed-a8a7-61032f8a9484",
    };

    private static readonly Dictionary<string, string> GuidCanali = new()
    {
        ["SS"] = "7df83bbc-7492-46b1-8203-6cd16edfcc9c",
        ["SC"] = "9107632e-df35-4a85-8b2a-ffc6dfae64b1",
        ["CY"] = "6fd0ba40-291b-475b-b47a-0727e99cb3c2",
        ["BY"] = "d8b17421-dd51-4ad5-9bbf-593c9dea0ae6",
    };

    // Segmenti presenti in SourceOrdinamentoLista.json di Edro21 (configurazione, non articoli).
    private const string SegmentoFreschissimiFood = "2419001001"; // reparto 24, food
    private const string SegmentoPesce = "3101001001";            // reparto 31, food: dicitura di reparto
    internal const string SegmentoPersona = "0901001001";          // reparto 9, non food
    private const string SegmentoDispensa = "0103010001";         // reparto 1, food

    // I campi del record, oltre a compiledFields e deletedFields, che l'esportazione scrive e che il
    // riferimento conserva.
    private static readonly string[] CampiDelRecordOsservati =
    {
        "meccanica_tradotta", "mastro", "NoXml", SceltaDiBenessereEdro21.CampoCombinazioneGrafica,
        "prezzo_offerta", "prezzo_offerta_kgl", "prezzo_anziche", "prezzo_anziche_kgl",
        "prezzo_offerta_um_com", "prezzo_anziche_um_com", "tipo_tema", "note_category",
        "numero_reparto", "numero_settore", "sigla_reparto", "logo_attributo_it", "provenienzaEsempio",
        EsempioEdro21.ChiaveSenzaTesto,
    };

    /// <summary>Un caso della matrice: un'esportazione con uno o due record dello stesso gruppo.</summary>
    internal sealed class Caso
    {
        public string Id = "";
        public string Box = "BOX1";
        public string Combinazione = "TP_MM";
        public string? MeccanicaOrigine;
        public string Canale = "SS";
        public string Area = "TO";
        public string Materiale = "";
        public string TemaContesto = "";
        public string Tema = "";
        public string TipoTema = "MECCANICA BASE";
        public string Ruolo = "BASE";
        public object? ScontoLineaForzato;
        public string Sezione = "SEZ. PROVA";
        public string Distintivita = "";
        public string NoteCategory = "";
        public string Territorialita = "";
        public string Segmento = SegmentoFreschissimiFood;
        public string Reparto = "24";
        public double Peso = 0.5;
        public string Um = "Kg";
        public string UnitaFatt = "Pezzo";
        public string PrezzoOfferta = "1,39";
        public string PrezzoAnziche = "2,39";
        public string PrezzoOffertaKgl = "2,78";
        public string PrezzoAnzicheKgl = "4,78";
        public string PrezzoOffertaUmCom = "0,28";
        public string PrezzoAnzicheUmCom = "0,48";
        public string UmCom = "hg";
        public int ScontoMM = 42;
        public int ScontoFID = 0;
        public double ScontoAgenzia = 41.84;
        public string N_MM = "";
        public string M_MM = "";
        public string N_FID = "";
        public string M_FID = "";
        public int Punti1 = 0;
        public int Punti2 = 0;
        public string Range1 = "0";
        public string Range2 = "0";
        public string TipoPunti = "";
        public string NotaEsempio = "";
        public string? DescrizioneEsempio;
        public string[] Etichette = Array.Empty<string>();
        public string Descrizione4 = "500 g";
        public string? Descrizione1;
        public string Descrizione3 = "gusto prova";
        /// <summary>Se valorizzato, nel gruppo c'e' un secondo record con questo prezzo offerta.</summary>
        public string? PrezzoSecondoMembro;
        /// <summary>IST-614: il campo Caratteristiche nell'Extra della descrizione della referenza.</summary>
        public string? Caratteristiche;
        /// <summary>IST-614: se valorizzato, le referenze del gruppo hanno la descrizione di gruppo, con questo
        /// campo Caratteristiche e la stessa nota esempio.</summary>
        public string? CaratteristicheGruppo;

        public override string ToString() => Id;
    }

    private static string OrigineDi(string combinazione)
    {
        if (combinazione.StartsWith("PERCENTO_MM_ALL")) return "% MM ALL";
        if (combinazione.StartsWith("PERCENTO_FID_ALL")) return "% FID ALL";
        if (combinazione.StartsWith("PERCENTO_MM")) return "% MM";
        if (combinazione.StartsWith("PERCENTO_FID")) return "% FID";
        if (combinazione.StartsWith("NM_MM")) return "NM MM";
        if (combinazione.StartsWith("NM_FID")) return "NM FID";
        if (combinazione.StartsWith("TP_FID")) return "TP FID";
        if (combinazione.StartsWith("PUNTI_TP")) return "PUNTI + TP";
        if (combinazione.StartsWith("PUNTI_PERCENTO")) return "PUNTI + %";
        if (combinazione.StartsWith("PUNTI")) return "PUNTI";
        return "TP MM";
    }

    /// <summary>La matrice dei casi: box del format vecchio per meccaniche, canali e materiali.</summary>
    private static List<Caso> Casi()
    {
        var casi = new List<Caso>();
        void Aggiungi(string id, Action<Caso>? imposta = null)
        {
            var caso = new Caso { Id = id };
            imposta?.Invoke(caso);
            casi.Add(caso);
        }

        // --- BOX1 ---
        Aggiungi("BOX1-TP_MM-SS", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; });
        Aggiungi("BOX1-TP_MM-SC", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.Canale = "SC"; });
        Aggiungi("BOX1-TP_MM-CY-LA", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.Canale = "CY"; c.Area = "LA"; });
        Aggiungi("BOX1-TP_MM_KgL-SS", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM_KgL"; });
        Aggiungi("BOX1-TP_MM_KgL-SC", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM_KgL"; c.Canale = "SC"; });
        Aggiungi("BOX1-TP_FID-SS", c => { c.Box = "BOX1"; c.Combinazione = "TP_FID"; c.ScontoMM = 0; c.ScontoFID = 42; });
        Aggiungi("BOX1-TP_FID-SC", c => { c.Box = "BOX1"; c.Combinazione = "TP_FID"; c.Canale = "SC"; c.ScontoMM = 0; c.ScontoFID = 42; });
        Aggiungi("BOX1-TP_FID_KgL_mercato-SS", c => { c.Box = "BOX1"; c.Combinazione = "TP_FID_KgL_mercato"; c.ScontoMM = 0; c.ScontoFID = 30; });
        Aggiungi("BOX1-PERCENTO_MM_ALL-SS", c => { c.Box = "BOX1"; c.Combinazione = "PERCENTO_MM_ALL"; c.ScontoMM = 30; });
        Aggiungi("BOX1-PERCENTO_MM_ALL-SC", c => { c.Box = "BOX1"; c.Combinazione = "PERCENTO_MM_ALL"; c.Canale = "SC"; c.ScontoMM = 30; });
        Aggiungi("BOX1-PERCENTO_FID_ALL_KgL-SS", c => { c.Box = "BOX1"; c.Combinazione = "PERCENTO_FID_ALL_KgL"; c.ScontoMM = 0; c.ScontoFID = 25; });
        Aggiungi("BOX1-PERCENTO_FID_ALL_KgL-SC", c => { c.Box = "BOX1"; c.Combinazione = "PERCENTO_FID_ALL_KgL"; c.Canale = "SC"; c.ScontoMM = 0; c.ScontoFID = 25; });
        Aggiungi("BOX1-NM_MM-SS", c => { c.Box = "BOX1"; c.Combinazione = "NM_MM"; c.N_MM = "2"; c.M_MM = "1"; c.ScontoMM = 50; });
        Aggiungi("BOX1-NM_MM-SC", c => { c.Box = "BOX1"; c.Combinazione = "NM_MM"; c.Canale = "SC"; c.N_MM = "2"; c.M_MM = "1"; c.ScontoMM = 50; });
        Aggiungi("BOX1-TP_MM_boxetto-SS", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM_boxetto"; });
        Aggiungi("BOX1-TP_MM_boxetto-SC", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM_boxetto"; c.Canale = "SC"; });
        Aggiungi("BOX1-PERCENTO_MM_mercato_boxetto-SS", c => { c.Box = "BOX1"; c.Combinazione = "PERCENTO_MM_mercato_boxetto"; c.ScontoMM = 30; });
        Aggiungi("BOX1-PERCENTO_MM_mercato_boxetto-SC-origine", c =>
        {
            // Il ramo che confronta la meccanica d'origine con il nome della combinazione.
            c.Box = "BOX1"; c.Combinazione = "PERCENTO_MM_mercato_boxetto"; c.MeccanicaOrigine = "PERCENTO_MM_mercato_boxetto"; c.Canale = "SC"; c.ScontoMM = 30;
        });
        Aggiungi("BOX1-sottocosto_KgL-SS", c => { c.Box = "BOX1"; c.Combinazione = "sottocosto_KgL"; c.Etichette = new[] { "SEZ. SOTTOCOSTO" }; });
        Aggiungi("BOX1-TP_MM-SS-EV", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.Materiale = "EV"; });
        Aggiungi("BOX1-TP_MM-SC-EV", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.Canale = "SC"; c.Materiale = "EV"; });
        Aggiungi("BOX1-PERCENTO_MM_ALL-SS-EV", c => { c.Box = "BOX1"; c.Combinazione = "PERCENTO_MM_ALL"; c.Materiale = "EV"; c.ScontoMM = 30; });
        Aggiungi("BOX1-TP_MM_123-SS-tema123", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM_123"; c.Tema = "123"; c.TemaContesto = "123"; });
        Aggiungi("BOX1-TP_MM_KgL_ofalkg-SS-peso", c =>
        {
            c.Box = "BOX1"; c.Combinazione = "TP_MM_KgL_ofalkg"; c.UnitaFatt = "Peso"; c.Peso = 1;
            c.PrezzoOfferta = "8,90"; c.PrezzoAnziche = "12,90"; c.PrezzoOffertaKgl = "8,90"; c.PrezzoAnzicheKgl = "12,90"; c.Descrizione4 = "al kg";
        });
        Aggiungi("BOX1-TP_MM_KgL-SS-peso-etto", c =>
        {
            c.Box = "BOX1"; c.Combinazione = "TP_MM_KgL"; c.Peso = 0.08; c.PrezzoOffertaKgl = "17,38"; c.PrezzoAnzicheKgl = "29,88"; c.Descrizione4 = "80 g";
        });
        Aggiungi("BOX1-TP_MM-SS-LOCmensile", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.TemaContesto = "LOC Mensile"; c.Tema = "LOC"; });
        Aggiungi("BOX1-TP_MM-SS-MZLOC", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.Materiale = "MZ"; c.Tema = "LOC"; });
        Aggiungi("BOX1-TP_MM-SS-bassifissi", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.Materiale = "BASSI&FISSI"; c.TipoTema = "BASSI FISSI"; });
        Aggiungi("BOX1-TP_MM-SS-INT", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.Materiale = "INT"; });
        Aggiungi("BOX1-TP_MM-SS-pesce", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.Segmento = SegmentoPesce; c.Reparto = "31"; });
        Aggiungi("BOX1-TP_MM-SS-esempio", c =>
        {
            c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.NotaEsempio = "esempio"; c.DescrizioneEsempio = "Prodotto prova esempio 250 g"; c.PrezzoSecondoMembro = "1,39";
        });
        // TASK-026b7179: la nota chiede l'esempio ma il testo non c'e': il primario porta la nota in
        // esempio_senza_testo (avviso ESM-01 nel Plugin), il secondario no.
        Aggiungi("BOX1-TP_MM-SS-esempio-senza-testo", c =>
        {
            c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.NotaEsempio = "gemelli<br>esempio"; c.PrezzoSecondoMembro = "1,39";
        });
        Aggiungi("BOX1-PERCENTO_MM_ALL-SS-reparto9-prezzi-diversi", c =>
        {
            c.Box = "BOX1"; c.Combinazione = "PERCENTO_MM_ALL"; c.Segmento = SegmentoPersona; c.Reparto = "09"; c.ScontoMM = 30; c.PrezzoSecondoMembro = "1,99";
        });
        Aggiungi("BOX1-TP_MM_sdb-SS-benessere", c =>
        {
            c.Box = "BOX1"; c.Combinazione = "TP_MM_sdb"; c.Distintivita = "BENESSERE"; c.Sezione = "SCELTE DI BENESSERE";
        });
        Aggiungi("BOX1-TP_MM-SS-dispensa-alpezzo", c => { c.Box = "BOX1"; c.Combinazione = "TP_MM"; c.Segmento = SegmentoDispensa; c.Reparto = "01"; c.Descrizione4 = "al pezzo"; });

        // --- BOX6 ---
        Aggiungi("BOX6-TP_MM-SS", c => { c.Box = "BOX6"; c.Combinazione = "TP_MM"; });
        Aggiungi("BOX6-TP_MM-SC", c => { c.Box = "BOX6"; c.Combinazione = "TP_MM"; c.Canale = "SC"; });
        Aggiungi("BOX6-PERCENTO_MM_ALL-SS", c => { c.Box = "BOX6"; c.Combinazione = "PERCENTO_MM_ALL"; c.ScontoMM = 30; });
        Aggiungi("BOX6-TP_FID_KgL_mercato-SS", c => { c.Box = "BOX6"; c.Combinazione = "TP_FID_KgL_mercato"; c.ScontoMM = 0; c.ScontoFID = 30; });
        Aggiungi("BOX6-TP_FID_KgL_mercato-SC", c => { c.Box = "BOX6"; c.Combinazione = "TP_FID_KgL_mercato"; c.Canale = "SC"; c.ScontoMM = 0; c.ScontoFID = 30; });
        Aggiungi("BOX6-PERCENTO_FID_ALL_KgL-SC", c => { c.Box = "BOX6"; c.Combinazione = "PERCENTO_FID_ALL_KgL"; c.Canale = "SC"; c.ScontoMM = 0; c.ScontoFID = 25; });
        Aggiungi("BOX6-TP_MM-SS-EV", c => { c.Box = "BOX6"; c.Combinazione = "TP_MM"; c.Materiale = "EV"; });
        Aggiungi("BOX6-TP_MM_KgL-CY-LI", c => { c.Box = "BOX6"; c.Combinazione = "TP_MM_KgL"; c.Canale = "CY"; c.Area = "LI"; });

        // --- BOX7 ---
        Aggiungi("BOX7-NM_MM-SS", c => { c.Box = "BOX7"; c.Combinazione = "NM_MM"; c.N_MM = "2"; c.M_MM = "1"; c.ScontoMM = 50; });
        Aggiungi("BOX7-NM_MM-SC", c => { c.Box = "BOX7"; c.Combinazione = "NM_MM"; c.Canale = "SC"; c.N_MM = "2"; c.M_MM = "1"; c.ScontoMM = 50; });
        Aggiungi("BOX7-NM_MM-CY-LA", c => { c.Box = "BOX7"; c.Combinazione = "NM_MM"; c.Canale = "CY"; c.Area = "LA"; c.N_MM = "3"; c.M_MM = "2"; c.ScontoMM = 33; });
        Aggiungi("BOX7-NM_MM_KgL-SS", c => { c.Box = "BOX7"; c.Combinazione = "NM_MM_KgL"; c.N_MM = "2"; c.M_MM = "1"; c.ScontoMM = 50; });
        Aggiungi("BOX7-NM_MM-SS-EV", c => { c.Box = "BOX7"; c.Combinazione = "NM_MM"; c.Materiale = "EV"; c.N_MM = "2"; c.M_MM = "1"; c.ScontoMM = 50; });
        Aggiungi("BOX7-PERCENTO_MM_mercato_boxetto-SS", c => { c.Box = "BOX7"; c.Combinazione = "PERCENTO_MM_mercato_boxetto"; c.ScontoMM = 30; });

        // --- BOX12 ---
        Aggiungi("BOX12-TP_MM-SS", c => { c.Box = "BOX12"; c.Combinazione = "TP_MM"; });
        Aggiungi("BOX12-TP_MM-SC", c => { c.Box = "BOX12"; c.Combinazione = "TP_MM"; c.Canale = "SC"; });
        Aggiungi("BOX12-PERCENTO_FID_ALL_KgL-SS", c => { c.Box = "BOX12"; c.Combinazione = "PERCENTO_FID_ALL_KgL"; c.ScontoMM = 0; c.ScontoFID = 25; });
        Aggiungi("BOX12-TP_MM_boxetto-SS", c => { c.Box = "BOX12"; c.Combinazione = "TP_MM_boxetto"; });
        Aggiungi("BOX12-sottocosto_KgL-SC", c => { c.Box = "BOX12"; c.Combinazione = "sottocosto_KgL"; c.Canale = "SC"; c.Etichette = new[] { "SEZ. SOTTOCOSTO" }; });
        Aggiungi("BOX12-TP_MM-SC-EV", c => { c.Box = "BOX12"; c.Combinazione = "TP_MM"; c.Canale = "SC"; c.Materiale = "EV"; });

        // --- BOX40 ---
        Aggiungi("BOX40-TP_MM-SS", c => { c.Box = "BOX40"; c.Combinazione = "TP_MM"; });
        Aggiungi("BOX40-TP_MM-SC", c => { c.Box = "BOX40"; c.Combinazione = "TP_MM"; c.Canale = "SC"; });
        Aggiungi("BOX40-TP_MM-SS-richiamoBeF", c => { c.Box = "BOX40"; c.Combinazione = "TP_MM"; c.Sezione = "B&F RICHIAMO VOLANTINO"; });
        Aggiungi("BOX40-PERCENTO_MM_ALL-SC", c => { c.Box = "BOX40"; c.Combinazione = "PERCENTO_MM_ALL"; c.Canale = "SC"; c.ScontoMM = 30; });

        // --- BOX41 ---
        Aggiungi("BOX41-TP_MM-SS", c => { c.Box = "BOX41"; c.Combinazione = "TP_MM"; });
        Aggiungi("BOX41-TP_MM-SC", c => { c.Box = "BOX41"; c.Combinazione = "TP_MM"; c.Canale = "SC"; });
        Aggiungi("BOX41-TP_MM-SS-richiamoBeF", c => { c.Box = "BOX41"; c.Combinazione = "TP_MM"; c.Sezione = "B&F RICHIAMO VOLANTINO"; });
        Aggiungi("BOX41-TP_MM-SS-focus", c => { c.Box = "BOX41"; c.Combinazione = "TP_MM"; c.TipoTema = "focus"; });
        Aggiungi("BOX41-PERCENTO_FID_ALL_KgL-SS", c => { c.Box = "BOX41"; c.Combinazione = "PERCENTO_FID_ALL_KgL"; c.ScontoMM = 0; c.ScontoFID = 25; });
        Aggiungi("BOX41-TP_MM-SS-ruoloBeF", c => { c.Box = "BOX41"; c.Combinazione = "TP_MM"; c.Ruolo = "B&F"; });

        // --- BOX4 ---
        Aggiungi("BOX4-TP_MM-SS", c => { c.Box = "BOX4"; c.Combinazione = "TP_MM"; });
        Aggiungi("BOX4-TP_MM-SC", c => { c.Box = "BOX4"; c.Combinazione = "TP_MM"; c.Canale = "SC"; });
        Aggiungi("BOX4-sottocosto_KgL-SS", c => { c.Box = "BOX4"; c.Combinazione = "sottocosto_KgL"; c.Etichette = new[] { "SEZ. SOTTOCOSTO" }; });
        Aggiungi("BOX4-sottocosto_KgL-SC", c => { c.Box = "BOX4"; c.Combinazione = "sottocosto_KgL"; c.Canale = "SC"; c.Etichette = new[] { "SEZ. SOTTOCOSTO" }; });
        Aggiungi("BOX4-PERCENTO_MM_ALL-SS", c => { c.Box = "BOX4"; c.Combinazione = "PERCENTO_MM_ALL"; c.ScontoMM = 30; });

        // --- BOX14 ---
        Aggiungi("BOX14-PUNTI_minicoll-SS", c =>
        {
            c.Box = "BOX14"; c.Combinazione = "PUNTI_minicoll"; c.Tema = "minicoll"; c.TemaContesto = "minicoll"; c.ScontoMM = 0;
            c.Punti1 = 100; c.Punti2 = 200; c.Range1 = "1"; c.Range2 = "2"; c.TipoPunti = "PUNTI";
        });
        Aggiungi("BOX14-PUNTI_minicoll-SC", c =>
        {
            c.Box = "BOX14"; c.Combinazione = "PUNTI_minicoll"; c.Canale = "SC"; c.Tema = "minicoll"; c.TemaContesto = "minicoll"; c.ScontoMM = 0;
            c.Punti1 = 100; c.Punti2 = 200; c.Range1 = "1"; c.Range2 = "2"; c.TipoPunti = "PUNTI";
        });
        Aggiungi("BOX14-PUNTI_KgL_minicoll-SS", c =>
        {
            c.Box = "BOX14"; c.Combinazione = "PUNTI_KgL_minicoll"; c.Tema = "minicoll"; c.ScontoMM = 0;
            c.Punti1 = 150; c.Range1 = "1"; c.TipoPunti = "PUNTI";
        });
        Aggiungi("BOX14-PUNTI_TP_minicoll-SS", c =>
        {
            c.Box = "BOX14"; c.Combinazione = "PUNTI_TP_minicoll"; c.Tema = "minicoll"; c.Punti1 = 50; c.Range1 = "1"; c.TipoPunti = "PUNTI";
        });
        Aggiungi("BOX14-PUNTI_PERCENTO_minicoll-SC", c =>
        {
            c.Box = "BOX14"; c.Combinazione = "PUNTI_PERCENTO_minicoll"; c.Canale = "SC"; c.Tema = "minicoll"; c.Punti1 = 50; c.Range1 = "1"; c.TipoPunti = "PUNTI";
        });

        return casi;
    }

    internal static List<FicoContextField> ContestoPromo(Caso caso)
    {
        var contesto = new List<FicoContextField>();
        if (caso.Materiale != "")
            contesto.Add(new FicoContextField { nome_field = "materiale", user_value = caso.Materiale });
        if (caso.TemaContesto != "")
            contesto.Add(new FicoContextField { nome_field = "tema", user_value = caso.TemaContesto });
        return contesto;
    }

    internal static ArticoloInKit Record(Caso caso, int indice, string codiceReferenza, string codiceGruppo, string prezzoOfferta, List<FicoContextField> contesto)
    {
        var etichette = new List<string>(caso.Etichette);
        var descrizioniExtra = new JObject();
        if (caso.DescrizioneEsempio != null)
            descrizioniExtra["nota_esempio"] = new JObject { ["type"] = 0, ["content"] = caso.DescrizioneEsempio };
        if (caso.Caratteristiche != null)
            descrizioniExtra[CaratteristicheEdro21.Chiave] = new JObject { ["type"] = "stringa", ["content"] = caso.Caratteristiche };

        var r = new Dictionary<string, object>
        {
            ["Context.Promo"] = contesto,
            ["Context.Tracciato"] = new List<FicoContextField>(),
            ["Descrizioni.Descrizione1"] = caso.Descrizione1 ?? "Prodotto prova " + indice,
            ["Descrizioni.Descrizione2"] = "Marca prova",
            ["Descrizioni.Descrizione3"] = caso.Descrizione3,
            ["Descrizioni.Descrizione4"] = caso.Descrizione4,
            ["Descrizioni.Descrizione1Tracciato"] = "PRODOTTO PROVA " + indice,
            ["Descrizioni.Descrizione2Tracciato"] = "MARCA PROVA",
            ["Descrizioni.Descrizione3Tracciato"] = "GUSTO PROVA",
            ["Descrizioni.Descrizione4Tracciato"] = caso.Descrizione4.ToUpperInvariant(),
            ["Descrizioni.DescrizioneIndd"] = "",
            ["Descrizioni.Extra"] = descrizioniExtra,
            ["Descrizioni.Peso"] = caso.Peso,
            ["Descrizioni.Um"] = caso.Um,
            ["FirmaRevisione"] = "",
            ["Foto.Extra"] = new List<object>(),
            ["Foto.ExtraAuto"] = new List<object>(),
            ["Foto.ExtraNonASistema"] = new List<object>(),
            ["Foto.Hash"] = "hashprova" + codiceReferenza,
            ["Foto.Id"] = indice,
            ["Foto.Nome"] = "foto_prova_" + codiceReferenza + ".psd",
            ["Foto.NomeDaTracciato"] = "",
            ["Foto.Origine"] = "archivio",
            ["Foto.SelezioneDaTracciatoDisabled"] = false,
            ["Foto.guidid"] = "",
            ["IndiceOrdinamento"] = indice,
            ["Kit.Names"] = new List<object>(),
            ["M_FID"] = caso.M_FID,
            ["M_MM"] = caso.M_MM,
            ["N_FID"] = caso.N_FID,
            ["N_MM"] = caso.N_MM,
            ["Referenza.Codice"] = codiceReferenza,
            ["Referenza.Ean"] = "200000" + codiceReferenza,
            ["Referenza.InVolantino"] = true,
            ["Scatto.CodiceGruppo"] = codiceGruppo,
            ["StatoSelezione"] = 1,
            ["allEtichette"] = etichette,
            ["area"] = caso.Canale + caso.Area,
            ["areeIn"] = new List<string>(),
            ["areeOut"] = new List<string>(),
            ["codiceBox"] = caso.Box,
            ["codice_scatto"] = codiceGruppo,
            ["codice_vv"] = "1",
            ["combinazioneAssegnata"] = caso.Combinazione,
            ["combinazioneMeccanica"] = new List<object>(),
            ["data_a"] = "2026-01-14T00:00:00",
            ["data_da"] = "2026-01-02T00:00:00",
            ["descrizione_reparto"] = "REPARTO PROVA",
            ["descrizione_settore"] = "SETTORE PROVA",
            ["distintivita"] = caso.Distintivita,
            ["etichetteVisual"] = new List<string>(),
            ["flag_all"] = false,
            ["flag_fid"] = caso.ScontoFID > 0,
            ["food"] = true,
            ["id_gruppo"] = codiceGruppo,
            ["iniziativa"] = "INIZIATIVA PROVA",
            ["meccanica_origine"] = caso.MeccanicaOrigine ?? OrigineDi(caso.Combinazione),
            ["meccanica_invalidata"] = false,
            ["membriGruppoFoto"] = new List<object>(),
            ["nome_foto"] = "",
            ["nota_esempio"] = caso.NotaEsempio,
            ["note_category"] = caso.NoteCategory,
            ["numero_settore"] = 0,
            ["potenziale_esempio"] = "",
            ["prezzo_anziche"] = caso.PrezzoAnziche,
            ["prezzo_anziche_kgl"] = caso.PrezzoAnzicheKgl,
            ["prezzo_anziche_um_com"] = caso.PrezzoAnzicheUmCom,
            ["prezzo_base"] = 2.39,
            ["prezzo_offerta"] = prezzoOfferta,
            ["prezzo_offerta_kgl"] = caso.PrezzoOffertaKgl,
            ["prezzo_offerta_um_com"] = caso.PrezzoOffertaUmCom,
            ["punti_1"] = caso.Punti1,
            ["punti_2"] = caso.Punti2,
            ["range_1"] = caso.Range1,
            ["range_2"] = caso.Range2,
            ["referenza_pilota"] = "S",
            ["reparto"] = caso.Reparto,
            ["ruolo"] = caso.Ruolo,
            ["sconto_FID"] = caso.ScontoFID,
            ["sconto_MM"] = caso.ScontoMM,
            ["sconto_agenzia"] = caso.ScontoAgenzia,
            ["segmento"] = caso.Segmento,
            ["settore"] = caso.Segmento.Substring(0, 4),
            ["sezione"] = caso.Sezione,
            ["tema"] = caso.Tema,
            ["territorialita"] = caso.Territorialita,
            ["tipo_punti"] = caso.TipoPunti,
            ["tipo_riga"] = "ART",
            ["tipo_sconto_FID"] = caso.ScontoFID > 0 ? "%" : "",
            ["tipo_sconto_MM"] = caso.ScontoMM > 0 ? "%" : "",
            ["tipo_tema"] = caso.TipoTema,
            ["tipo_volantino"] = "V - Volantino",
            ["um_com"] = caso.UmCom,
            ["unita_fatt"] = caso.UnitaFatt,
            ["varianti_descrizione"] = new List<object>(),
        };
        if (caso.ScontoLineaForzato != null)
        {
            r[ScontoLineaEdro21.ChiaveForzato] = caso.ScontoLineaForzato;
        }
        if (caso.CaratteristicheGruppo != null && codiceReferenza != codiceGruppo)
        {
            var extraGruppo = new JObject { [CaratteristicheEdro21.Chiave] = new JObject { ["type"] = "stringa", ["content"] = caso.CaratteristicheGruppo } };
            if (caso.DescrizioneEsempio != null)
                extraGruppo["nota_esempio"] = new JObject { ["type"] = 0, ["content"] = caso.DescrizioneEsempio };
            r["descrizione_gruppo"] = new Dictionary<string, object>
            {
                ["Descrizioni.Descrizione1"] = r["Descrizioni.Descrizione1"],
                ["Descrizioni.Descrizione2"] = r["Descrizioni.Descrizione2"],
                ["Descrizioni.Descrizione3"] = r["Descrizioni.Descrizione3"],
                ["Descrizioni.Descrizione4"] = r["Descrizioni.Descrizione4"],
                ["Descrizioni.Extra"] = extraGruppo,
            };
        }

        return new ArticoloInKit
        {
            IdRec = indice,
            recordInTracciato = r,
            allEtichette = etichette,
            etichetteVisual = new List<string>(),
        };
    }

    internal static FicoRuntimeKit Kit(Caso caso, List<FicoContextField> contesto) => new()
    {
        guidId = "00000000-0000-0000-0000-000000000001",
        guidIdDesign = "",
        guidArea = GuidAree[caso.Area],
        guidCanale = GuidCanali[caso.Canale],
        guidPV = "",
        guidFormato = "148c3d8b-dcc2-42b4-b632-485a6d096261", // A4: lo legge solo il PoP
        idPromo = "1",
        tipiDiExportInKit = new List<TipoDiExportInKit>(),
        titolo = "Kit prova",
        guidIdRaccoglitore = "",
        context = contesto,
        filtroContesto = new List<FicoCombinazioniKitFiltro>(),
        filtro = new List<FicoCombinazioniKitFiltro>(),
        declinazioni = new List<FicoCombinazioniKitDeclinazione>(),
        files = new List<FileDesignInKit>(),
    };

    /// <summary>Esegue l'esportazione di un caso e ne restituisce l'uscita, record per record. IST-609: con
    /// loghiBolli si usa quel file dei loghi al posto di quello di Edro21.</summary>
    internal static JObject Esegui(Caso caso, bool pop = false, string? loghiBolli = null)
    {
        var contesto = ContestoPromo(caso);
        // Ogni caso e' un'esportazione a se': i codici possono ripetersi fra un caso e l'altro, e
        // restano gli stessi se la matrice cresce.
        const string codice = "900001";
        const string secondo = "900002";
        var tracciato = new List<ArticoloInKit>();
        if (caso.PrezzoSecondoMembro == null)
        {
            tracciato.Add(Record(caso, 1, codice, codice, caso.PrezzoOfferta, contesto));
        }
        else
        {
            // Gruppo di due referenze: la prima e' la primaria (StatoSelezione 1), la seconda una
            // secondaria (2), con il codice gruppo che le elenca tutte e due.
            string gruppo = codice + "," + secondo;
            tracciato.Add(Record(caso, 1, codice, gruppo, caso.PrezzoOfferta, contesto));
            var membro = Record(caso, 2, secondo, gruppo, caso.PrezzoSecondoMembro, contesto);
            membro.recordInTracciato["StatoSelezione"] = 2;
            tracciato.Add(membro);
        }

        string F(string nome) => DllAgenziaLibTests.TrovaFile(CartellaCliente + nome);
        var edro = new Edro21();
        var risultato = pop
            ? edro.esportaPoP(
                contesto, new List<FicoContextField>(), tracciato, Kit(caso, contesto),
                F("SourceNamingConvention.json"), F("SourceACPV.json"), F("SourceTipiDiExport.json"),
                F("SourceOrdinamentoLista.json"), F("SourceMeccaniche.json"), loghiBolli ?? F("SourceLoghiBolli.json"),
                F("SourceFormati.json"), F("SourceMappaStili.json"), FicoCombinazioneKitReadMode.Advanced)
            : edro.esportaVolantino(
                contesto, new List<FicoContextField>(), tracciato, Kit(caso, contesto),
                F("SourceNamingConvention.json"), F("SourceACPV.json"), F("SourceTipiDiExport.json"),
                F("SourceOrdinamentoLista.json"), F("SourceMeccaniche.json"), loghiBolli ?? F("SourceLoghiBolli.json"),
                F("SourceMappaStili.json"), FicoCombinazioneKitReadMode.Advanced);

        var uscita = new JObject
        {
            ["id"] = caso.Id,
            ["errors"] = (risultato.errors ?? "") + string.Concat(risultato.liste.Select(l => l.errors ?? "")),
        };
        var records = new JArray();
        foreach (var articolo in risultato.liste.SelectMany(l => l.Records).OrderBy(a => a.recordInTracciato["Referenza.Codice"].ToString(), StringComparer.Ordinal))
        {
            records.Add(Descrivi(articolo.recordInTracciato));
        }
        uscita["records"] = records;
        return uscita;
    }

    private static JObject Descrivi(Dictionary<string, object> rec)
    {
        var o = new JObject { ["Referenza.Codice"] = rec["Referenza.Codice"].ToString() };
        foreach (var campo in CampiDelRecordOsservati)
        {
            if (rec.TryGetValue(campo, out var valore) && valore != null)
                o[campo] = Convert.ToString(valore, System.Globalization.CultureInfo.InvariantCulture);
        }
        if (rec.TryGetValue("noRenderAgenzia", out var nascosti) && nascosti is List<string> etichetteNascoste)
            o["noRenderAgenzia"] = new JArray(etichetteNascoste.Select(n => (object)n).ToArray());
        if (rec.TryGetValue("Foto.ExtraAuto", out var loghi) && loghi is List<LogoBollo> lista)
            o["loghiAutomatici"] = new JArray(lista.Select(l => (object)(l.sigla ?? "")).ToArray());

        if (rec.TryGetValue("compiledFields", out var compilati) && compilati is List<CompiledField> campi)
        {
            var arr = new JArray();
            foreach (var c in campi.OrderBy(c => c.labelName, StringComparer.Ordinal))
            {
                var f = new JObject
                {
                    ["labelName"] = c.labelName,
                    ["paragraphName"] = c.paragraphName,
                    ["content"] = c.content,
                };
                if (c.veicolatoDa != null)
                    f["veicolatoDa"] = new JArray(c.veicolatoDa.Select(v => (object)v).ToArray());
                arr.Add(f);
            }
            o["compiledFields"] = arr;
        }
        if (rec.TryGetValue("deletedFields", out var cancellati) && cancellati is List<string> nomi)
            o["deletedFields"] = new JArray(nomi.OrderBy(n => n, StringComparer.Ordinal).Select(n => (object)n).ToArray());
        return o;
    }

    private static JArray Uscite() => new(Casi().Select(c => (object)Esegui(c)).ToArray());

    [Fact]
    public void I_casi_passano_tutti_dal_blocco_dei_campi_compilati()
    {
        foreach (JObject uscita in Uscite())
        {
            string id = uscita["id"]!.ToString();
            Assert.True(uscita["errors"]!.ToString() == "", $"{id}: l'esportazione ha dato errori: {uscita["errors"]}");
            foreach (JObject rec in (JArray)uscita["records"]!)
            {
                Assert.True(rec["NoXml"] == null, $"{id}, record {rec["Referenza.Codice"]}: NoXml");
                Assert.True(rec["compiledFields"] is JArray { Count: > 0 }, $"{id}, record {rec["Referenza.Codice"]}: nessun campo compilato");
            }
        }
    }

    [Fact]
    public void L_esportazione_dei_box_vecchi_resta_quella_del_riferimento()
    {
        var attuale = Uscite();

        if (Environment.GetEnvironmentVariable(VariabileRigenerazione) == "1")
        {
            string cartellaTest = Path.GetDirectoryName(DllAgenziaLibTests.TrovaFile("tests/Istanta.Suite.Tests/Istanta.Suite.Tests.csproj"))!;
            string destinazione = Path.Combine(cartellaTest, "Dati", "EsportazioneEdro21BoxVecchi.json");
            Directory.CreateDirectory(Path.GetDirectoryName(destinazione)!);
            string testo = attuale.ToString(Formatting.Indented).Replace("\r\n", "\n") + "\n";
            File.WriteAllText(destinazione, testo, new UTF8Encoding(false));
            return;
        }

        var riferimento = JArray.Parse(File.ReadAllText(DllAgenziaLibTests.TrovaFile(FileRiferimento)));
        var differenze = new List<string>();

        var perId = riferimento.Cast<JObject>().ToDictionary(o => o["id"]!.ToString());
        var idAttuali = attuale.Cast<JObject>().Select(o => o["id"]!.ToString()).ToList();
        foreach (var mancante in perId.Keys.Except(idAttuali))
            differenze.Add($"{mancante}: caso nel riferimento ma non piu' generato");

        foreach (JObject uscita in attuale)
        {
            string id = uscita["id"]!.ToString();
            if (!perId.TryGetValue(id, out var atteso))
            {
                differenze.Add($"{id}: caso nuovo, assente dal riferimento (rigenerarlo con {VariabileRigenerazione}=1)");
                continue;
            }
            Confronta(id, atteso, uscita, differenze);
        }

        Assert.True(differenze.Count == 0,
            $"L'esportazione dei box vecchi di Edro21 e' cambiata ({differenze.Count} differenze):\n" + string.Join("\n", differenze.Take(200)));
    }

    private static void Confronta(string id, JObject atteso, JObject attuale, List<string> differenze)
    {
        if (!JToken.DeepEquals(atteso["errors"], attuale["errors"]))
            differenze.Add($"{id}: errors '{atteso["errors"]}' -> '{attuale["errors"]}'");

        var recAttesi = ((JArray)atteso["records"]!).Cast<JObject>().ToDictionary(r => r["Referenza.Codice"]!.ToString());
        var recAttuali = ((JArray)attuale["records"]!).Cast<JObject>().ToDictionary(r => r["Referenza.Codice"]!.ToString());
        foreach (var codice in recAttesi.Keys.Union(recAttuali.Keys).OrderBy(k => k, StringComparer.Ordinal))
        {
            string dove = $"{id}, record {codice}";
            if (!recAttesi.TryGetValue(codice, out var ra)) { differenze.Add($"{dove}: record in piu'"); continue; }
            if (!recAttuali.TryGetValue(codice, out var rb)) { differenze.Add($"{dove}: record mancante"); continue; }

            foreach (var chiave in ra.Properties().Select(p => p.Name).Union(rb.Properties().Select(p => p.Name)))
            {
                if (chiave == "compiledFields")
                    ConfrontaCompilati(dove, ra[chiave] as JArray, rb[chiave] as JArray, differenze);
                else if (!JToken.DeepEquals(ra[chiave], rb[chiave]))
                    differenze.Add($"{dove}, {chiave}: {Breve(ra[chiave])} -> {Breve(rb[chiave])}");
            }
        }
    }

    private static void ConfrontaCompilati(string dove, JArray? attesi, JArray? attuali, List<string> differenze)
    {
        var a = (attesi ?? new JArray()).Cast<JObject>().ToDictionary(f => f["labelName"]!.ToString());
        var b = (attuali ?? new JArray()).Cast<JObject>().ToDictionary(f => f["labelName"]!.ToString());
        foreach (var label in a.Keys.Union(b.Keys).OrderBy(k => k, StringComparer.Ordinal))
        {
            if (!a.TryGetValue(label, out var fa)) { differenze.Add($"{dove}, campo compilato {label}: nuovo {Breve(b[label])}"); continue; }
            if (!b.TryGetValue(label, out var fb)) { differenze.Add($"{dove}, campo compilato {label}: non c'e' piu' (era {Breve(fa)})"); continue; }
            foreach (var proprieta in new[] { "paragraphName", "content", "veicolatoDa" })
            {
                if (!JToken.DeepEquals(fa[proprieta], fb[proprieta]))
                    differenze.Add($"{dove}, campo compilato {label}.{proprieta}: {Breve(fa[proprieta])} -> {Breve(fb[proprieta])}");
            }
        }
    }

    private static string Breve(JToken? t) => t == null ? "(assente)" : t.ToString(Formatting.None);
}
