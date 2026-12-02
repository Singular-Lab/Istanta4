using IstantaLib;
using Newtonsoft.Json.Linq;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;

namespace AgenziaLib
{
    /// <summary>
    /// TASK-141f1746: il nuovo format grafico di Edro21, il BOX101, che prende il posto di BOX1, BOX6,
    /// BOX12 e BOX41 quando lo stato di transizione "nuovoFormat" e' acceso (il CssFramework lo
    /// assegna fuori dal Lazio, fuori dai CAT Evento e mai nel PoP).
    ///
    /// Il BOX101 legge i suoi stili dalla chiave "nuovoFormat" di SourceMappaStili.json, accanto alla
    /// mappa principale "stileList" che resta per tutti gli altri box. Nella mappa nuova:
    /// - uno stile: il campo si compila con quello stile;
    /// - "xxx": per quella meccanica l'etichetta non esiste e il campo si toglie, con il suo gruppo;
    /// - nessuna riga: il campo si compila senza stile e resta lo stile del box.
    /// La meccanica si cerca senza le declinazioni che nel format nuovo non esistono piu' (_evento,
    /// _sdb, _bdp, _SC...), e le 50al50 restano PERCENTO_MM_ALL / PERCENTO_FID_ALL.
    /// </summary>
    public static class NuovoFormatEdro21
    {
        public const string CodiceBox = "BOX101";
        public const string VersioneMappa = "nuovoFormat";
        public const string NonPrevisto = "xxx";

        /// Gli stili scritti nel codice per i box vecchi (getStileKg, getStileEsempio, la dicitura
        /// TakeAway), nella versione del format nuovo.
        public const string StileDescrAlKg = "27_DES_descr_alkg";
        public const string StileDescrEsempio = "27_DES_descr_es";
        public const string StileTakeAway = "27_dicitura_TakeAway";

        /// Le declinazioni della meccanica che il format nuovo non ha: si tolgono dalla chiave.
        public static readonly IReadOnlyList<string> SuffissiTolti = Array.AsReadOnly(new[]
        {
            "_evento", "_BFist", "_INT", "_RIL", "_123", "_mercato", "_ricorrenza", "_sapori", "_regionale",
            "_bdp", "_sdb", "_inostriori", "_territorio", "_parafarmacia", "_focus", "_LOC", "_minicoll",
            "_bonus", "_ofaconf", "_SC"
        });

        /// Le etichette di prezzo del BOX101: il gruppo che le contiene (null se stanno da sole) e i
        /// campi della mappa da cui possono venire, in ordine: vale il primo che per la meccanica ha
        /// uno stile.
        public static readonly IReadOnlyList<(string etichetta, string gruppo, string[] campi)> Etichette = Array.AsReadOnly(new[]
        {
            ("prezzo_offerta", "prezzo_offerta_gruppo", new[] { "prezzo_offerta", "prezzo_offerta_KgL", "prezzo_offerta_etto" }),
            ("prezzo_offerta_EURprima", "gruppo_prezzo_secondario", new[] { "prezzo_offerta_EURprima", "prezzo_offerta_KgL_EURprima", "prezzo_offerta_etto_EURprima" }),
            ("campo_offerta", (string)null, new[] { "campo_offerta", "campo_offerta_ofalkg", "campo_offerta_etto" }),
            ("campo_offerta_KgL_sconto", (string)null, new[] { "campo_offerta_KgL_sconto", "campo_offerta_KgL", "campo_offerta_conf_sconto", "campo_offerta_conf", "stringa_etto" }),
            ("sconto", "gruppo_sconto", new[] { "sconto_norm", "sconto_fid" }),
            ("sconto_effettivo_grande", "gruppo_sconto_effettivo", new[] { "sconto_effettivo_grande" }),
            ("PezzConf_NM", "gruppo_pezzi_conf", new[] { "PezzConf_NM" }),
            ("M_MM", (string)null, new[] { "M_MM" }),
        });

        /// Le etichette dei box vecchi che il BOX101 non ha: i campi con quel nome non si mandano.
        public static readonly IReadOnlyList<string> EtichetteSoloBoxVecchi = Array.AsReadOnly(new[]
        {
            "sconto_norm", "sconto_fid", "prezzo_offerta_etto", "campo_offerta_etto", "prezzo_offerta_etto_EURprima",
            "prezzo_offerta_KgL", "prezzo_offerta_KgL_EURprima", "campo_offerta_KgL", "campo_offerta_conf",
            "campo_offerta_conf_sconto", "campo_offerta_ofalkg", "stringa_etto", "rect_etto", "LBL_Carte",
            "margherita_BeF", "parentesi_BeF", "sy_ombra"
        });

        public enum Esito { Compila, StileDelBox, Togli }

        public static bool E(string codiceBox)
        {
            return string.Equals((codiceBox ?? "").Trim(), CodiceBox, StringComparison.OrdinalIgnoreCase);
        }

        /// La meccanica con cui si cerca nella mappa del format nuovo.
        public static string ChiaveMeccanica(string combinazione)
        {
            var chiave = (combinazione ?? "").Trim();

            if (chiave.StartsWith("50al50Norm", StringComparison.OrdinalIgnoreCase))
            {
                chiave = "PERCENTO_MM_ALL" + chiave.Substring("50al50Norm".Length);
            }
            else if (chiave.StartsWith("50al50Fid", StringComparison.OrdinalIgnoreCase))
            {
                chiave = "PERCENTO_FID_ALL" + chiave.Substring("50al50Fid".Length);
            }

            foreach (var suffisso in SuffissiTolti)
            {
                chiave = Regex.Replace(chiave, Regex.Escape(suffisso) + "(?=_|$)", "", RegexOptions.IgnoreCase);
            }
            return chiave;
        }

        /// Le righe di una versione della mappa dal testo di SourceMappaStili.json: vuota se la chiave
        /// manca o non e' un elenco.
        public static List<Stili> LeggiVersione(string json, string versione)
        {
            if (string.IsNullOrWhiteSpace(json) || string.IsNullOrWhiteSpace(versione))
            {
                return new List<Stili>();
            }
            if (JObject.Parse(json)[versione] is not JArray righe)
            {
                return new List<Stili>();
            }
            return righe.ToObject<List<Stili>>() ?? new List<Stili>();
        }

        // La mappa del format nuovo accompagna la mappa principale gia' letta (l'oggetto in cache), cosi'
        // GetStileForField la trova senza un parametro in piu' e senza stato condiviso fra le chiamate.
        private static readonly ConditionalWeakTable<MappaStili, IReadOnlyList<Stili>> versioni = new ConditionalWeakTable<MappaStili, IReadOnlyList<Stili>>();

        public static void Associa(MappaStili principale, IReadOnlyList<Stili> nuovoFormat)
        {
            if (principale != null)
            {
                versioni.AddOrUpdate(principale, nuovoFormat ?? new List<Stili>());
            }
        }

        public static IReadOnlyList<Stili> MappaDi(MappaStili principale)
        {
            return principale != null && versioni.TryGetValue(principale, out var mappa) ? mappa : Array.Empty<Stili>();
        }

        /// Lo stile di un campo: quello della mappa, NonPrevisto se per la meccanica il campo non esiste,
        /// "" se la mappa non ha la riga (il Plugin lascia lo stile del box).
        public static string Stile(IReadOnlyList<Stili> mappa, string chiave, string campo)
        {
            var riga = mappa?.FirstOrDefault(r => r.meccanica == chiave && r.nome_campo == campo);
            if (riga == null)
            {
                return "";
            }
            var stile = (riga.stile ?? "").Trim();
            return ENonPrevisto(stile) ? NonPrevisto : stile;
        }

        public static bool ENonPrevisto(string stile)
        {
            return string.Equals((stile ?? "").Trim(), NonPrevisto, StringComparison.OrdinalIgnoreCase);
        }

        /// Cosa fare di un'etichetta: il primo campo con uno stile per la meccanica la compila, se ha
        /// un valore; se la mappa ha righe ma sono tutte "xxx", l'etichetta si toglie; se non ne ha
        /// nessuna, la compila il primo campo con un valore, con lo stile del box.
        public static (Esito esito, string campo, string stile, string valore) Scegli(IReadOnlyList<Stili> mappa, string chiave, IEnumerable<string> campi, Func<string, string> valore)
        {
            var elenco = (campi ?? Enumerable.Empty<string>()).ToList();
            Func<string, string> leggi = c => (valore?.Invoke(c) ?? "").Trim() == "" ? "" : valore(c);
            var conRighe = false;

            foreach (var campo in elenco)
            {
                var stile = Stile(mappa, chiave, campo);
                if (stile == "")
                {
                    continue;
                }
                conRighe = true;
                if (ENonPrevisto(stile))
                {
                    continue;
                }
                var testo = leggi(campo);
                return testo == "" ? (Esito.Togli, campo, stile, "") : (Esito.Compila, campo, stile, testo);
            }

            if (conRighe)
            {
                return (Esito.Togli, null, NonPrevisto, "");
            }

            var conValore = elenco.FirstOrDefault(c => leggi(c) != "");
            return conValore == null ? (Esito.Togli, null, "", "") : (Esito.StileDelBox, conValore, "", leggi(conValore));
        }

        /// Alla fine della composizione dei campi di un record nel BOX101: le etichette di prezzo
        /// secondo la mappa del format nuovo, via i campi dei box vecchi e quelli che per la meccanica
        /// non esistono. I valori sono quelli calcolati dall'esportazione, per nome di campo della mappa.
        internal static void Applica(CompiledFieldInterpreter interprete, IReadOnlyList<Stili> mappa, string combinazione,
            IReadOnlyDictionary<string, string> valori, Func<string, IEnumerable<string>> veicolatura)
        {
            var chiave = ChiaveMeccanica(combinazione);
            Func<string, string> valore = c => valori != null && valori.TryGetValue(c, out var v) ? v ?? "" : "";

            // Prima tutte le scelte, poi le scritture: alcune etichette sono anche nomi di campo.
            var scelte = Etichette.Select(e => (e.etichetta, e.gruppo, scelta: Scegli(mappa, chiave, e.campi, valore))).ToList();

            foreach (var etichetta in interprete.etichetteCompilate())
            {
                if (ENonPrevisto(interprete.campoCompilato(etichetta)?.paragraphName))
                {
                    interprete.removeCompiledField(etichetta);
                }
            }
            foreach (var etichetta in EtichetteSoloBoxVecchi)
            {
                interprete.removeCompiledField(etichetta);
            }

            foreach (var (etichetta, gruppo, scelta) in scelte)
            {
                if (scelta.esito == Esito.Togli)
                {
                    interprete.removeCompiledField(etichetta);
                    if (gruppo != null)
                    {
                        interprete.removeCompiledField(gruppo);
                    }
                    continue;
                }

                interprete.assignCompiledField(etichetta, scelta.stile, scelta.valore, veicolatura?.Invoke(scelta.campo));
                interprete.restoreCompiledField(etichetta);
                if (gruppo != null)
                {
                    interprete.restoreCompiledField(gruppo);
                }
            }

            // Il simbolo dell'etto accompagna il prezzo all'etto (conformazione Etto) e il prezzo di
            // prima all'etto (Percentuale etto); negli altri casi non c'e'.
            Simbolo(interprete, "sy_etto", scelte.First(s => s.etichetta == "prezzo_offerta").scelta, "prezzo_offerta_etto");
            Simbolo(interprete, "sy_etto_sconto", scelte.First(s => s.etichetta == "prezzo_offerta_EURprima").scelta, "prezzo_offerta_etto_EURprima");
        }

        private static void Simbolo(CompiledFieldInterpreter interprete, string simbolo, (Esito esito, string campo, string stile, string valore) scelta, string campoEtto)
        {
            if (scelta.esito != Esito.Togli && scelta.campo == campoEtto)
            {
                interprete.restoreCompiledField(simbolo);
            }
            else
            {
                interprete.removeCompiledField(simbolo);
            }
        }
    }
}
