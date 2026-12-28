using Istanta.Models;
using Istanta.Models_2;
using IstantaLib;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Istanta.Utility
{
    /// TASK-2a519749: le regole di Istanta per i kit maschera (design su canale e/o area proxy).
    ///
    /// Un kit maschera e' un puntatore di Fidelity (kit_maschera) che non riceve mai materiale: indica
    /// i figli, i runtime reali uno per combinazione canale x area scelta, e fra loro il pilota. In
    /// Istanta la lavorazione di un kit maschera e' una sola riga di PromoLavorazioni, con GuidId l'id
    /// del kit maschera e canale/area del pilota; prima dell'avvio la riga (non salvata) porta l'id del
    /// design e i guid della maschera.
    ///
    /// Tutto qui si attiva solo se c'e' una maschera (proxy non vuoto, maschera non null nel kit): per
    /// aree, canali e kit normali nessun metodo cambia niente.
    public static class KitMaschera
    {
        /// Il valore di "propagazione" che manda il materiale al solo pilota.
        public const string PropagazionePilota = "pilota";

        /// Il valore di "propagazione" che manda il materiale a tutti i figli vivi.
        public const string PropagazioneTutti = "tutti";

        #region aree e canali proxy

        /// Se la voce (canale o area) e' una maschera: ha almeno un membro.
        public static bool EVoceMaschera(List<string>? proxy) => proxy != null && proxy.Count > 0;

        public static bool EMaschera(Canale? canale) => EVoceMaschera(canale?.proxy);

        public static bool EMaschera(Area? area) => EVoceMaschera(area?.proxy);

        /// I canali senza le maschere: le fonti dati dei campi canale dei form le escludono.
        public static IEnumerable<Canale> SenzaMaschere(IEnumerable<Canale>? canali) =>
            (canali ?? Enumerable.Empty<Canale>()).Where(c => c != null && !EMaschera(c));

        /// Le aree senza le maschere: le fonti dati dei campi area dei form le escludono.
        public static IEnumerable<Area> SenzaMaschere(IEnumerable<Area>? aree) =>
            (aree ?? Enumerable.Empty<Area>()).Where(a => a != null && !EMaschera(a));

        /// Il proxy arrivato da Fidelity si copia solo se c'e': un salvataggio senza proxy (le voci
        /// normali, o un Fidelity che non lo manda) non cancella quello gia' salvato.
        public static void CopiaProxy(Canale arrivato, Canale salvato)
        {
            if (arrivato?.proxy != null && salvato != null)
                salvato.proxy = arrivato.proxy;
        }

        public static void CopiaProxy(Area arrivata, Area salvata)
        {
            if (arrivata?.proxy != null && salvata != null)
                salvata.proxy = arrivata.proxy;
        }

        #endregion

        #region la lavorazione del kit maschera

        /// Se il kit arriva da un design maschera.
        public static bool EKitMaschera(FicoRuntimeKit? kit) => kit?.maschera != null;

        /// Se il kit maschera e' gia' avviato in Fidelity (ha l'id del kit_maschera).
        public static bool EAvviato(FicoRuntimeKit? kit) => !string.IsNullOrEmpty(kit?.maschera?.guidIdKitMaschera);

        /// Il GuidId della lavorazione: l'id del kit maschera se avviato, altrimenti quello del design.
        public static string? GuidLavorazione(FicoRuntimeKit kit) =>
            EAvviato(kit) ? kit.maschera!.guidIdKitMaschera : kit.guidId;

        /// Il canale della lavorazione: quello del pilota se avviato, altrimenti quello della maschera.
        public static string? CanaleLavorazione(FicoRuntimeKit kit) =>
            EAvviato(kit)
                ? (kit.maschera!.pilota?.guidCanale ?? kit.guidCanale)
                : (kit.maschera?.guidCanaleMaschera ?? kit.guidCanale);

        /// L'area della lavorazione: quella del pilota se avviato, altrimenti quella della maschera.
        public static string? AreaLavorazione(FicoRuntimeKit kit) =>
            EAvviato(kit)
                ? (kit.maschera!.pilota?.guidArea ?? kit.guidArea)
                : (kit.maschera?.guidAreaMaschera ?? kit.guidArea);

        /// Il titolo della lavorazione con le sigle della MASCHERA (non del pilota):
        /// "{NomePromo} {siglaCanaleMaschera}/{siglaAreaMaschera}{ contesto}". Una sigla che non si
        /// trova resta vuota invece di far cadere la lettura.
        public static string Titolo(string? nomePromo, string? contesto, IEnumerable<Canale>? canali, IEnumerable<Area>? aree, FicoMascheraKit? maschera)
        {
            string siglaCanale = Sigla(canali, maschera?.guidCanaleMaschera) ?? "";
            string siglaArea = Sigla(aree, maschera?.guidAreaMaschera) ?? "";
            return $"{nomePromo ?? ""} {siglaCanale}/{siglaArea}{(string.IsNullOrEmpty(contesto) ? "" : " " + contesto)}";
        }

        /// La sigla ACPV di un canale; null se il guid manca o non c'e' fra i canali.
        public static string? Sigla(IEnumerable<Canale>? canali, string? guid) =>
            string.IsNullOrEmpty(guid) ? null : canali?.FirstOrDefault(c => c != null && c.guidID == guid)?.sigla;

        /// La sigla ACPV di un'area; null se il guid manca o non c'e' fra le aree.
        public static string? Sigla(IEnumerable<Area>? aree, string? guid) =>
            string.IsNullOrEmpty(guid) ? null : aree?.FirstOrDefault(a => a != null && a.guidID == guid)?.sigla;

        /// La riga di PromoLavorazioni di un kit maschera, non salvata: chi la vuole salvare la aggiunge
        /// al contesto. Il kit (con il titolo gia' scritto) diventa il Meta.
        public static PromoLavorazioni NuovaRiga(FicoRuntimeKit kit, string? guidPromo, short idAutore, DateTime ora)
        {
            return new PromoLavorazioni
            {
                GuidId = GuidLavorazione(kit),
                GuidRaccoglitore = kit.guidIdRaccoglitore,
                GuidPromo = guidPromo,
                GuidCanale = CanaleLavorazione(kit),
                GuidArea = AreaLavorazione(kit),
                GuidFormato = kit.guidFormato,
                IdAutore = idAutore,
                RegisterDate = ora,
                Stato = (byte)FICOPromoLavorazioneStato.InLavorazione,
                Meta = JsonConvert.SerializeObject(kit)
            };
        }

        /// Riallinea una riga esistente al kit: canale e area del pilota e Meta.
        public static void AggiornaRiga(PromoLavorazioni riga, FicoRuntimeKit kit)
        {
            riga.GuidCanale = CanaleLavorazione(kit);
            riga.GuidArea = AreaLavorazione(kit);
            riga.Meta = JsonConvert.SerializeObject(kit);
        }

        /// Il cambio del pilota deciso in Fidelity: la riga prende canale e area del nuovo pilota e il
        /// suo kit come Meta. Il titolo della lavorazione resta quello scritto da Istanta (sigle della
        /// maschera, che non cambiano col pilota).
        public static void AggiornaPilota(PromoLavorazioni riga, FicoRuntimeKit? kit)
        {
            if (!EAvviato(kit))
                throw new ArgumentException("aggiornaPilota: il kit del nuovo pilota non ha un kit maschera avviato");

            string? titoloAttuale = KitDalMeta(riga.Meta)?.titolo;
            if (!string.IsNullOrEmpty(titoloAttuale))
                kit!.titolo = titoloAttuale;
            AggiornaRiga(riga, kit!);
        }

        /// Il kit salvato nel Meta della lavorazione; null se il Meta manca o non si legge.
        public static FicoRuntimeKit? KitDalMeta(string? meta)
        {
            if (string.IsNullOrWhiteSpace(meta))
                return null;
            try
            {
                return JsonConvert.DeserializeObject<FicoRuntimeKit>(meta);
            }
            catch (JsonException)
            {
                return null;
            }
        }

        #endregion

        #region avvio

        /// La richiesta a Fidelity (PUT getKitByPromo) per avviare il kit maschera.
        public static FicoCombinazioneKitRequest RichiestaAvvio(FicoIniziaLavorazioneMascheraRequest richiesta)
        {
            return new FicoCombinazioneKitRequest
            {
                id = richiesta.idDesign,
                idPromo = richiesta.guidPromo,
                lettura = false,
                selezioneMaschera = new FicoSelezioneMaschera
                {
                    canali = richiesta.canali ?? new List<string>(),
                    aree = richiesta.aree ?? new List<string>(),
                    pilotaCanale = richiesta.pilotaCanale,
                    pilotaArea = richiesta.pilotaArea
                }
            };
        }

        /// Il rifiuto di Fidelity all'avvio (400/409 o altro) nella risposta al Plugin: il messaggio di
        /// Fidelity in error e, se ci sono, combinazioniMancanti, conflitti e sceltaEsistente. Un corpo
        /// che non e' JSON finisce intero in error.
        public static void LeggiRifiuto(string? corpo, FicoCombinazioneKitLocaleResult result)
        {
            result.esito = false;
            JObject? risposta = null;
            try
            {
                risposta = string.IsNullOrWhiteSpace(corpo) ? null : JToken.Parse(corpo) as JObject;
            }
            catch (JsonReaderException)
            {
                risposta = null;
            }

            if (risposta == null)
            {
                result.error = string.IsNullOrWhiteSpace(corpo) ? "Fidelity non ha avviato il kit maschera" : corpo;
                return;
            }

            JToken? errore = risposta["error"];
            result.error = errore != null && errore.Type == JTokenType.String && !string.IsNullOrWhiteSpace((string?)errore)
                ? (string?)errore
                : "Fidelity non ha avviato il kit maschera";
            result.combinazioniMancanti = Leggi<List<FicoMascheraCoppia>>(risposta["combinazioniMancanti"]);
            result.conflitti = Leggi<List<FicoMascheraConflitto>>(risposta["conflitti"]);
            result.sceltaEsistente = Leggi<FicoSelezioneMaschera>(risposta["sceltaEsistente"]);
        }

        private static T? Leggi<T>(JToken? token) where T : class
        {
            if (token == null || token.Type == JTokenType.Null)
                return null;
            try
            {
                return token.ToObject<T>();
            }
            catch (Exception)
            {
                return null;
            }
        }

        #endregion

        #region export

        /// I campi della propagazione da inoltrare a Fidelity (invioMaterialeAdFP): solo quelli
        /// valorizzati. Per le lavorazioni normali il Plugin non li manda e non si aggiunge niente.
        public static List<KeyValuePair<string, string>> CampiPropagazione(string? propagazione, string? guidPilotaAtteso)
        {
            var campi = new List<KeyValuePair<string, string>>();
            if (!string.IsNullOrWhiteSpace(propagazione))
                campi.Add(new KeyValuePair<string, string>("propagazione", propagazione));
            if (!string.IsNullOrWhiteSpace(guidPilotaAtteso))
                campi.Add(new KeyValuePair<string, string>("guidPilotaAtteso", guidPilotaAtteso));
            return campi;
        }

        /// La query string della propagazione per clearAllFilesKitRuntime: vuota se non c'e' nessun
        /// campo, cosi' l'indirizzo delle lavorazioni normali resta quello di prima.
        public static string QueryPropagazione(string? propagazione, string? guidPilotaAtteso)
        {
            var campi = CampiPropagazione(propagazione, guidPilotaAtteso);
            if (campi.Count == 0)
                return "";
            return "?" + string.Join("&", campi.Select(c => c.Key + "=" + Uri.EscapeDataString(c.Value)));
        }

        /// I figli a cui va il materiale di una lavorazione maschera: "pilota" -> il pilota; "tutti" o
        /// assente -> tutti i figli vivi (pilota compreso). Mai il kit maschera. Vuota per un kit normale.
        public static List<FicoMascheraFiglio> Destinatari(FicoRuntimeKit? kit, string? propagazione)
        {
            FicoMascheraKit? maschera = kit?.maschera;
            if (maschera == null)
                return new List<FicoMascheraFiglio>();

            bool soloPilota = string.Equals((propagazione ?? "").Trim(), PropagazionePilota, StringComparison.OrdinalIgnoreCase);
            List<FicoMascheraFiglio> destinatari = soloPilota || maschera.figli == null || maschera.figli.Count == 0
                ? (maschera.pilota != null ? new List<FicoMascheraFiglio> { maschera.pilota } : new List<FicoMascheraFiglio>())
                : maschera.figli.ToList();

            return destinatari
                .Where(d => d != null && !string.IsNullOrEmpty(d.guidIdRuntime))
                .GroupBy(d => d.guidIdRuntime)
                .Select(g => g.First())
                .ToList();
        }

        /// Il meta Correggo di un destinatario: promo.guidIdKitRuntime e' il suo runtime e il titolo
        /// promo_canale_area porta le sue sigle. Il resto del pacchetto resta com'e'.
        public static string MetaCorreggoPerDestinatario(string metaJson, FicoMascheraFiglio destinatario, string? siglaCanale, string? siglaArea)
        {
            JObject? pack = JsonConvert.DeserializeObject<JObject>(metaJson, new JsonSerializerSettings { DateParseHandling = DateParseHandling.None });
            if (pack == null)
                return metaJson;

            if (pack["promo"] is JObject promo)
            {
                promo["guidIdKitRuntime"] = destinatario.guidIdRuntime;
                //Come Correggo_Promo.titolo: {nome promo}_{canale}_{area}; il nome promo e' il classificatore.
                string classificatore = promo["classificatore"]?.Type == JTokenType.String ? (string?)promo["classificatore"] ?? "" : "";
                promo["titolo"] = $"{classificatore}_{siglaCanale ?? ""}_{siglaArea ?? ""}";
            }
            return pack.ToString(Formatting.None);
        }

        /// Le copie per Correggo4 di una lavorazione maschera: una per destinatario, ciascuna con il suo
        /// guid runtime e le sue sigle; mai il guid del kit maschera. Vuota per un kit normale.
        public static List<(string guidKitRuntime, string meta)> CopieCorreggo4(string metaJson, FicoRuntimeKit? kitLavorazione, string? propagazione, IEnumerable<Canale>? canali, IEnumerable<Area>? aree)
        {
            var copie = new List<(string guidKitRuntime, string meta)>();
            foreach (FicoMascheraFiglio destinatario in Destinatari(kitLavorazione, propagazione))
            {
                string? siglaCanale = Sigla(canali, destinatario.guidCanale);
                string? siglaArea = Sigla(aree, destinatario.guidArea);
                copie.Add((destinatario.guidIdRuntime, MetaCorreggoPerDestinatario(metaJson, destinatario, siglaCanale, siglaArea)));
            }
            return copie;
        }

        #endregion
    }
}
