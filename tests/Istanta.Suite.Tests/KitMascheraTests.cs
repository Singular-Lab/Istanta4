using Istanta.Models;
using Istanta.Models_2;
using Istanta.Utility;
using IstantaLib;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// TASK-2a519749: i kit maschera (design su canale e/o area proxy) lato Istanta. Un canale o un'area
/// proxy arrivano da Fidelity con i membri in "proxy"; un kit di un design maschera porta "maschera".
/// Tutto il nuovo si attiva solo li': per le voci e i kit normali JSON, ricerche e indirizzi restano
/// quelli di prima.
/// </summary>
public class KitMascheraTests
{
    private const string Promo = "aaaaaaaa-0000-0000-0000-000000000001";
    private const string Design = "dddddddd-0000-0000-0000-000000000001";
    private const string KitMascheraId = "kkkkkkkk-0000-0000-0000-000000000001";
    private const string CanaleProxy = "c0000000-0000-0000-0000-0000000000ff";
    private const string CanaleSS = "c0000000-0000-0000-0000-000000000001";
    private const string CanaleCN = "c0000000-0000-0000-0000-000000000002";
    private const string CanaleCY = "c0000000-0000-0000-0000-000000000003";
    private const string AreaLA = "a0000000-0000-0000-0000-000000000001";
    private const string RuntimeSS = "r0000000-0000-0000-0000-000000000001";
    private const string RuntimeCN = "r0000000-0000-0000-0000-000000000002";
    private const string RuntimeCY = "r0000000-0000-0000-0000-000000000003";

    private static List<Canale> Canali() => new()
    {
        new Canale { guidID = CanaleProxy, sigla = "PRX", nome = "Proxy", proxy = new List<string> { CanaleSS, CanaleCN, CanaleCY } },
        new Canale { guidID = CanaleSS, sigla = "SS", nome = "Superstore" },
        new Canale { guidID = CanaleCN, sigla = "CN", nome = "Coop" },
        new Canale { guidID = CanaleCY, sigla = "CY", nome = "City" }
    };

    private static List<Area> Aree() => new()
    {
        new Area { guidID = AreaLA, sigla = "LA", nome = "Lazio" }
    };

    private static FicoRuntimeKit KitNonAvviato() => new()
    {
        guidId = Design,
        guidIdDesign = Design,
        guidCanale = CanaleProxy,
        guidArea = AreaLA,
        guidFormato = "f1",
        guidIdRaccoglitore = "racc1",
        titolo = "Volantino maschera",
        maschera = new FicoMascheraKit
        {
            guidIdKitMaschera = null,
            guidCanaleMaschera = CanaleProxy,
            guidAreaMaschera = AreaLA,
            titolo = "Volantino maschera",
            canali = new List<string> { CanaleSS, CanaleCN, CanaleCY },
            aree = new List<string> { AreaLA },
            combinazioni = new List<FicoMascheraCombinazione>
            {
                new() { guidCanale = CanaleSS, guidArea = AreaLA, disponibile = true },
                new() { guidCanale = CanaleCN, guidArea = AreaLA, disponibile = true },
                new() { guidCanale = CanaleCY, guidArea = AreaLA, disponibile = false }
            }
        }
    };

    private static FicoRuntimeKit KitAvviato(string pilota = RuntimeSS, string canalePilota = CanaleSS)
    {
        var kit = KitNonAvviato();
        kit.guidId = pilota;
        kit.guidCanale = canalePilota;
        kit.maschera!.guidIdKitMaschera = KitMascheraId;
        kit.maschera.scelta = new FicoSelezioneMaschera { canali = new List<string> { CanaleSS, CanaleCN }, aree = new List<string> { AreaLA } };
        kit.maschera.pilota = new FicoMascheraFiglio { guidIdRuntime = pilota, guidCanale = canalePilota, guidArea = AreaLA };
        kit.maschera.figli = new List<FicoMascheraFiglio>
        {
            new() { guidIdRuntime = RuntimeSS, guidCanale = CanaleSS, guidArea = AreaLA },
            new() { guidIdRuntime = RuntimeCN, guidCanale = CanaleCN, guidArea = AreaLA }
        };
        kit.maschera.tipiDiExportInKit = new List<TipoDiExportInKit> { new() { tipoDiExportGuidID = "te1" } };
        return kit;
    }

    /* ---- aree e canali proxy ---- */

    [Fact]
    public void Canale_e_area_senza_proxy_hanno_il_JSON_di_prima()
    {
        Assert.Equal("{\"nome\":\"Superstore\",\"sigla\":\"SS\",\"guidID\":\"g\"}",
            JsonConvert.SerializeObject(new Canale { nome = "Superstore", sigla = "SS", guidID = "g" }));
        Assert.Equal("{\"nome\":\"Lazio\",\"sigla\":\"LA\",\"guidID\":\"g\"}",
            JsonConvert.SerializeObject(new Area { nome = "Lazio", sigla = "LA", guidID = "g" }));
    }

    [Fact]
    public void Canale_e_area_proxy_portano_i_membri_nell_ordine_di_Fidelity()
    {
        var canale = JsonConvert.DeserializeObject<Canale>("{\"guidID\":\"p\",\"sigla\":\"PRX\",\"nome\":\"Proxy\",\"proxy\":[\"b\",\"a\"]}")!;
        var area = JsonConvert.DeserializeObject<Area>("{\"guidID\":\"p\",\"sigla\":\"PRX\",\"nome\":\"Proxy\",\"proxy\":[\"y\",\"x\"]}")!;

        Assert.Equal(new[] { "b", "a" }, canale.proxy);
        Assert.Equal(new[] { "y", "x" }, area.proxy);
        Assert.Contains("\"proxy\":[\"b\",\"a\"]", JsonConvert.SerializeObject(canale));
        Assert.True(KitMaschera.EMaschera(canale));
        Assert.True(KitMaschera.EMaschera(area));
    }

    [Fact]
    public void Il_proxy_si_copia_solo_se_arriva_e_null_non_cancella()
    {
        var salvato = new Canale { guidID = "p", sigla = "PRX", proxy = new List<string> { "a", "b" } };
        KitMaschera.CopiaProxy(new Canale { guidID = "p", sigla = "PRX" }, salvato);
        Assert.Equal(new[] { "a", "b" }, salvato.proxy);

        KitMaschera.CopiaProxy(new Canale { guidID = "p", proxy = new List<string> { "c" } }, salvato);
        Assert.Equal(new[] { "c" }, salvato.proxy);

        var areaNormale = new Area { guidID = "x", sigla = "LA" };
        KitMaschera.CopiaProxy(new Area { guidID = "x", sigla = "LA" }, areaNormale);
        Assert.Null(areaNormale.proxy);
        Assert.DoesNotContain("proxy", JsonConvert.SerializeObject(areaNormale));

        var areaProxy = new Area { guidID = "y", proxy = new List<string> { "m" } };
        KitMaschera.CopiaProxy(new Area { guidID = "y" }, areaProxy);
        Assert.Equal(new[] { "m" }, areaProxy.proxy);
    }

    [Fact]
    public void Le_maschere_restano_fuori_dalle_fonti_dati_dei_form()
    {
        var canali = Canali();
        canali.Add(new Canale { guidID = "vuoto", sigla = "VU", proxy = new List<string>() });

        Assert.Equal(new[] { "SS", "CN", "CY", "VU" }, KitMaschera.SenzaMaschere(canali).Select(c => c.sigla));
        Assert.Equal(new[] { "LA" }, KitMaschera.SenzaMaschere(Aree()).Select(a => a.sigla));
        Assert.Empty(KitMaschera.SenzaMaschere((IEnumerable<Area>?)null));
        Assert.False(KitMaschera.EMaschera((Canale?)null));
    }

    [Fact]
    public void Le_fonti_dati_canale_e_area_dei_form_usano_SenzaMaschere()
    {
        var controller = Sorgenti.Leggi("Istanta/Controllers/FicoProcessController.cs");

        Assert.Equal(2, Conta(controller, "KitMaschera.SenzaMaschere(SingletonConfiguration.DBACPV!.aree)"));
        Assert.Equal(2, Conta(controller, "KitMaschera.SenzaMaschere(SingletonConfiguration.DBACPV!.canali)"));
    }

    [Fact]
    public void Salvando_canali_e_aree_il_proxy_si_copia_con_CopiaProxy()
    {
        var controller = Sorgenti.Leggi("Istanta/Controllers/AreeController.cs");

        Assert.Contains("KitMaschera.CopiaProxy(obj, cn);", controller);
        Assert.Contains("KitMaschera.CopiaProxy(obj, ar);", controller);
    }

    /* ---- il kit con la maschera ---- */

    [Fact]
    public void Un_kit_normale_ha_il_JSON_di_prima()
    {
        var kit = new FicoRuntimeKit { guidId = "r", guidCanale = CanaleSS, guidArea = AreaLA, titolo = "t" };
        var json = JObject.Parse(JsonConvert.SerializeObject(kit));

        Assert.Null(json["maschera"]);
        Assert.Equal(new[] { "guidId", "guidIdDesign", "guidArea", "guidCanale", "guidPV", "guidFormato", "idPromo", "tipiDiExportInKit",
            "quantitaCopie", "titolo", "guidIdRaccoglitore", "context", "filtroContesto", "filtro", "declinazioni", "records", "files" },
            json.Properties().Select(p => p.Name));
        Assert.False(KitMaschera.EKitMaschera(kit));
    }

    [Fact]
    public void Un_kit_maschera_non_avviato_non_ha_scelta_pilota_figli_ne_tipi_di_export()
    {
        var maschera = (JObject)JObject.Parse(JsonConvert.SerializeObject(KitNonAvviato()))["maschera"]!;

        Assert.Equal(JTokenType.Null, maschera["guidIdKitMaschera"]!.Type);
        Assert.Null(maschera["scelta"]);
        Assert.Null(maschera["pilota"]);
        Assert.Null(maschera["figli"]);
        Assert.Null(maschera["tipiDiExportInKit"]);
        Assert.Equal(3, ((JArray)maschera["combinazioni"]!).Count);
    }

    [Fact]
    public void Il_kit_maschera_avviato_di_Fidelity_si_legge()
    {
        const string daFidelity = "{\"guidId\":\"" + RuntimeSS + "\",\"guidCanale\":\"" + CanaleSS + "\",\"guidArea\":\"" + AreaLA + "\","
            + "\"maschera\":{\"guidIdKitMaschera\":\"" + KitMascheraId + "\",\"guidCanaleMaschera\":\"" + CanaleProxy + "\",\"guidAreaMaschera\":\"" + AreaLA + "\","
            + "\"titolo\":\"Volantino maschera\",\"canali\":[\"" + CanaleSS + "\",\"" + CanaleCN + "\"],\"aree\":[\"" + AreaLA + "\"],"
            + "\"combinazioni\":[{\"guidCanale\":\"" + CanaleSS + "\",\"guidArea\":\"" + AreaLA + "\",\"disponibile\":true}],"
            + "\"scelta\":{\"canali\":[\"" + CanaleSS + "\"],\"aree\":[\"" + AreaLA + "\"]},"
            + "\"pilota\":{\"guidIdRuntime\":\"" + RuntimeSS + "\",\"guidCanale\":\"" + CanaleSS + "\",\"guidArea\":\"" + AreaLA + "\"},"
            + "\"figli\":[{\"guidIdRuntime\":\"" + RuntimeSS + "\",\"guidCanale\":\"" + CanaleSS + "\",\"guidArea\":\"" + AreaLA + "\"}],"
            + "\"tipiDiExportInKit\":[{\"tipoDiExportGuidID\":\"te1\"}]}}";

        var kit = JsonConvert.DeserializeObject<FicoRuntimeKit>(daFidelity)!;

        Assert.True(KitMaschera.EAvviato(kit));
        Assert.Equal(RuntimeSS, kit.maschera!.pilota!.guidIdRuntime);
        Assert.True(kit.maschera.combinazioni[0].disponibile);
        Assert.Equal("te1", kit.maschera.tipiDiExportInKit![0].tipoDiExportGuidID);
        //La scelta non porta i campi del pilota.
        Assert.DoesNotContain("pilotaCanale", JsonConvert.SerializeObject(kit.maschera.scelta));
    }

    /* ---- la lavorazione ---- */

    [Fact]
    public void Prima_dell_avvio_la_riga_ha_l_id_del_design_e_i_guid_della_maschera()
    {
        var kit = KitNonAvviato();
        var ora = new DateTime(2026, 12, 28, 10, 0, 0);

        PromoLavorazioni riga = KitMaschera.NuovaRiga(kit, Promo, 0, ora);

        Assert.Equal(Design, riga.GuidId);
        Assert.Equal(CanaleProxy, riga.GuidCanale);
        Assert.Equal(AreaLA, riga.GuidArea);
        Assert.Equal("racc1", riga.GuidRaccoglitore);
        Assert.Equal("f1", riga.GuidFormato);
        Assert.Equal(Promo, riga.GuidPromo);
        Assert.Equal(0, riga.Id);
        Assert.Equal(ora, riga.RegisterDate);
        Assert.Equal((byte)FICOPromoLavorazioneStato.InLavorazione, riga.Stato);
        Assert.NotNull(KitMaschera.KitDalMeta(riga.Meta)!.maschera);
    }

    [Fact]
    public void Dopo_l_avvio_la_riga_ha_l_id_del_kit_maschera_e_canale_e_area_del_pilota()
    {
        PromoLavorazioni riga = KitMaschera.NuovaRiga(KitAvviato(), Promo, 7, DateTime.Now);

        Assert.Equal(KitMascheraId, riga.GuidId);
        Assert.Equal(CanaleSS, riga.GuidCanale);
        Assert.Equal(AreaLA, riga.GuidArea);
        Assert.Equal(7, riga.IdAutore);
        Assert.Equal(RuntimeSS, KitMaschera.KitDalMeta(riga.Meta)!.maschera!.pilota!.guidIdRuntime);
    }

    [Fact]
    public void Il_titolo_porta_le_sigle_della_maschera_ed_e_null_safe()
    {
        var maschera = KitAvviato().maschera;

        Assert.Equal("Dicembre PRX/LA", KitMaschera.Titolo("Dicembre", "", Canali(), Aree(), maschera));
        Assert.Equal("Dicembre PRX/LA SUP", KitMaschera.Titolo("Dicembre", "SUP", Canali(), Aree(), maschera));
        Assert.Equal("Dicembre /", KitMaschera.Titolo("Dicembre", null, null, null, maschera));
        Assert.Equal(" /LA", KitMaschera.Titolo(null, null, new List<Canale>(), Aree(), maschera));
        Assert.Equal("Dicembre /", KitMaschera.Titolo("Dicembre", null, Canali(), Aree(), null));
    }

    [Fact]
    public void Il_cambio_pilota_aggiorna_canale_area_e_Meta_e_tiene_il_titolo()
    {
        var riga = KitMaschera.NuovaRiga(KitAvviato(), Promo, 1, DateTime.Now);
        var vecchio = KitMaschera.KitDalMeta(riga.Meta)!;
        vecchio.titolo = "Dicembre PRX/LA";
        riga.Meta = JsonConvert.SerializeObject(vecchio);

        var nuovo = KitAvviato(RuntimeCN, CanaleCN);
        nuovo.titolo = "titolo di Fidelity";
        KitMaschera.AggiornaPilota(riga, nuovo);

        Assert.Equal(KitMascheraId, riga.GuidId);
        Assert.Equal(CanaleCN, riga.GuidCanale);
        Assert.Equal(AreaLA, riga.GuidArea);
        var meta = KitMaschera.KitDalMeta(riga.Meta)!;
        Assert.Equal(RuntimeCN, meta.guidId);
        Assert.Equal(RuntimeCN, meta.maschera!.pilota!.guidIdRuntime);
        Assert.Equal("Dicembre PRX/LA", meta.titolo);
    }

    [Fact]
    public void Il_cambio_pilota_senza_kit_maschera_avviato_si_rifiuta()
    {
        var riga = KitMaschera.NuovaRiga(KitAvviato(), Promo, 1, DateTime.Now);
        string metaPrima = riga.Meta!;

        Assert.Throws<ArgumentException>(() => KitMaschera.AggiornaPilota(riga, null));
        Assert.Throws<ArgumentException>(() => KitMaschera.AggiornaPilota(riga, new FicoRuntimeKit { guidId = "r" }));
        Assert.Equal(metaPrima, riga.Meta);
    }

    [Fact]
    public void AggiornaPilota_e_iniziaLavorazioneMaschera_cercano_la_lavorazione_per_id_del_kit_maschera()
    {
        var controller = Sorgenti.Leggi("Istanta/Controllers/FicoProcessController.cs");

        Assert.Contains("[Route(\"FicoProcess/aggiornaPilota\")]", controller);
        Assert.Contains("[Route(\"FicoProcess/iniziaLavorazioneMaschera\")]", controller);
        Assert.True(Conta(controller, "this.ctx2.PromoLavorazionis.FirstOrDefault(w => w.GuidId == guidIdKitMaschera)") >= 3);
    }

    [Fact]
    public void I_kit_normali_si_cercano_ancora_per_promo_raccoglitore_canale_area_e_formato()
    {
        var controller = Sorgenti.Leggi("Istanta/Controllers/FicoProcessController.cs").Replace("\r", "");
        const string ricerca = "w.GuidPromo == guidPromo &&\n                                    w.GuidRaccoglitore == kit.guidIdRaccoglitore &&\n                                    w.GuidCanale == kit.guidCanale &&\n                                    w.GuidArea == kit.guidArea &&\n                                    w.GuidFormato == kit.guidFormato";

        //getCombinazioniByPromo e il GET iniziaLavorazione, come prima.
        Assert.Equal(2, Conta(controller, ricerca));
        Assert.Contains("[Route(\"FicoProcess/iniziaLavorazione/{guidPromo}/{guidId}\")]\n        public async Task<IActionResult> iniziaLavorazione(string guidPromo, string guidId)", controller);
    }

    /* ---- avvio ---- */

    [Fact]
    public void La_richiesta_di_avvio_porta_la_selezione_a_Fidelity()
    {
        var req = KitMaschera.RichiestaAvvio(new FicoIniziaLavorazioneMascheraRequest
        {
            guidPromo = Promo,
            idDesign = Design,
            canali = new List<string> { CanaleSS, CanaleCN },
            aree = new List<string> { AreaLA },
            pilotaCanale = CanaleSS,
            pilotaArea = AreaLA
        });
        var json = JObject.Parse(JsonConvert.SerializeObject(req));

        Assert.Equal(Design, (string?)json["id"]);
        Assert.Equal(Promo, (string?)json["idPromo"]);
        Assert.False((bool)json["lettura"]!);
        Assert.Equal(new[] { CanaleSS, CanaleCN }, json["selezioneMaschera"]!["canali"]!.ToObject<string[]>());
        Assert.Equal(CanaleSS, (string?)json["selezioneMaschera"]!["pilotaCanale"]);
        Assert.Equal(AreaLA, (string?)json["selezioneMaschera"]!["pilotaArea"]);
    }

    [Fact]
    public void Le_altre_richieste_a_Fidelity_non_hanno_selezioneMaschera()
    {
        var json = JsonConvert.SerializeObject(new FicoCombinazioneKitRequest { id = "x", idPromo = Promo, lettura = false });

        Assert.DoesNotContain("selezioneMaschera", json);
    }

    [Fact]
    public void La_risposta_al_Plugin_senza_rifiuti_ha_la_forma_di_prima()
    {
        var json = JObject.Parse(JsonConvert.SerializeObject(new FicoCombinazioneKitLocaleResult { esito = true, records = new List<PromoLavorazioni>() }));

        Assert.Equal(new[] { "records", "error", "esito" }, json.Properties().Select(p => p.Name));
    }

    [Fact]
    public void Le_combinazioni_mancanti_di_Fidelity_arrivano_al_Plugin()
    {
        var result = new FicoCombinazioneKitLocaleResult();
        KitMaschera.LeggiRifiuto("{\"esito\":false,\"error\":\"Combinazioni non disponibili\",\"combinazioniMancanti\":[{\"guidCanale\":\"" + CanaleCY + "\",\"guidArea\":\"" + AreaLA + "\"}]}", result);

        Assert.False(result.esito);
        Assert.Equal("Combinazioni non disponibili", result.error);
        Assert.Equal(CanaleCY, Assert.Single(result.combinazioniMancanti!).guidCanale);
        Assert.Null(result.conflitti);
        Assert.Null(result.sceltaEsistente);
        Assert.DoesNotContain("conflitti", JsonConvert.SerializeObject(result));
    }

    [Fact]
    public void I_conflitti_e_la_scelta_esistente_di_Fidelity_arrivano_al_Plugin()
    {
        var conflitti = new FicoCombinazioneKitLocaleResult();
        KitMaschera.LeggiRifiuto("{\"esito\":false,\"error\":\"Combinazioni occupate\",\"conflitti\":[{\"guidCanale\":\"" + CanaleSS + "\",\"guidArea\":\"" + AreaLA + "\",\"titolo\":\"Kit SS/LA\"}]}", conflitti);
        Assert.Equal("Kit SS/LA", Assert.Single(conflitti.conflitti!).titolo);
        Assert.Equal("Combinazioni occupate", conflitti.error);

        var scelta = new FicoCombinazioneKitLocaleResult();
        KitMaschera.LeggiRifiuto("{\"esito\":false,\"error\":\"Gia' avviato\",\"sceltaEsistente\":{\"canali\":[\"" + CanaleSS + "\"],\"aree\":[\"" + AreaLA + "\"],\"pilotaCanale\":\"" + CanaleSS + "\",\"pilotaArea\":\"" + AreaLA + "\"}}", scelta);
        Assert.Equal(CanaleSS, scelta.sceltaEsistente!.pilotaCanale);
        Assert.Equal(new[] { CanaleSS }, scelta.sceltaEsistente.canali);
    }

    [Fact]
    public void Un_rifiuto_che_non_e_JSON_finisce_intero_in_error()
    {
        var result = new FicoCombinazioneKitLocaleResult();
        KitMaschera.LeggiRifiuto("Bad Gateway", result);

        Assert.False(result.esito);
        Assert.Equal("Bad Gateway", result.error);
        Assert.Null(result.combinazioniMancanti);
    }

    /* ---- export ---- */

    [Fact]
    public void Senza_propagazione_non_si_inoltra_niente()
    {
        Assert.Empty(KitMaschera.CampiPropagazione(null, null));
        Assert.Empty(KitMaschera.CampiPropagazione("", "  "));
        Assert.Equal("", KitMaschera.QueryPropagazione(null, null));
    }

    [Fact]
    public void Propagazione_e_pilota_atteso_si_inoltrano_solo_se_valorizzati()
    {
        Assert.Equal(new[] { new KeyValuePair<string, string>("propagazione", "pilota"), new KeyValuePair<string, string>("guidPilotaAtteso", RuntimeSS) },
            KitMaschera.CampiPropagazione("pilota", RuntimeSS));
        Assert.Equal(new[] { new KeyValuePair<string, string>("propagazione", "tutti") }, KitMaschera.CampiPropagazione("tutti", null));
        Assert.Equal("?propagazione=tutti&guidPilotaAtteso=" + RuntimeSS, KitMaschera.QueryPropagazione("tutti", RuntimeSS));
        Assert.Equal("?guidPilotaAtteso=a%26b", KitMaschera.QueryPropagazione(null, "a&b"));
    }

    [Fact]
    public void L_export_e_lo_svuotamento_inoltrano_la_propagazione_con_KitMaschera()
    {
        var controller = Sorgenti.Leggi("Istanta/Controllers/FicoProcessController.cs");

        Assert.Contains("KitMaschera.CampiPropagazione(request.propagazione, request.guidPilotaAtteso)", controller);
        Assert.Contains("$\"{fpUrl}/clearAllFilesKitRuntime/{guidId}/{guidIdTipoExport}\" + KitMaschera.QueryPropagazione(propagazione, guidPilotaAtteso)", controller);
        Assert.Contains("svuotaMaterialeKitFP(int idKit, string guidIdTipoExport, [FromQuery] string? propagazione = null, [FromQuery] string? guidPilotaAtteso = null)", controller);
    }

    [Fact]
    public void I_destinatari_sono_il_pilota_o_tutti_i_figli_e_mai_il_kit_maschera()
    {
        var kit = KitAvviato();

        Assert.Equal(new[] { RuntimeSS }, KitMaschera.Destinatari(kit, "pilota").Select(d => d.guidIdRuntime));
        Assert.Equal(new[] { RuntimeSS, RuntimeCN }, KitMaschera.Destinatari(kit, "tutti").Select(d => d.guidIdRuntime));
        Assert.Equal(new[] { RuntimeSS, RuntimeCN }, KitMaschera.Destinatari(kit, null).Select(d => d.guidIdRuntime));
        Assert.DoesNotContain(KitMascheraId, KitMaschera.Destinatari(kit, null).Select(d => d.guidIdRuntime));
        Assert.Empty(KitMaschera.Destinatari(new FicoRuntimeKit { guidId = "r" }, "tutti"));
        Assert.Empty(KitMaschera.Destinatari(null, null));
    }

    [Fact]
    public void Le_copie_per_Correggo4_sono_una_per_destinatario_con_guid_e_sigle_sue()
    {
        var pack = new PacchettoCorreggoPerFP
        {
            lista = new List<Correggo_SchemaCampiDellaRef>(),
            pagine = new List<Correggo_Pagina>(),
            promo = new Correggo_Promo("Dicembre", new DateTime(2026, 12, 1), new DateTime(2026, 12, 15), new DateTime(2026, 11, 20), "ctx", "SS", "LA")
            {
                classificatore = "Dicembre",
                guidIdKitRuntime = KitMascheraId,
                guidIdPromo = Promo,
                idLavorazioneIstanta = 42,
                dataInizio = new DateTime(2026, 12, 1)
            }
        };
        string meta = JsonConvert.SerializeObject(pack);

        var copie = KitMaschera.CopieCorreggo4(meta, KitAvviato(), "tutti", Canali(), Aree());

        Assert.Equal(new[] { RuntimeSS, RuntimeCN }, copie.Select(c => c.guidKitRuntime));
        var seconda = JObject.Parse(copie[1].meta);
        Assert.Equal(RuntimeCN, (string?)seconda["promo"]!["guidIdKitRuntime"]);
        Assert.Equal("Dicembre_CN_LA", (string?)seconda["promo"]!["titolo"]);
        Assert.Equal(42, (int)seconda["promo"]!["idLavorazioneIstanta"]!);
        Assert.Equal((string?)JObject.Parse(meta)["promo"]!["dataInizio"], (string?)seconda["promo"]!["dataInizio"]);
        Assert.DoesNotContain(KitMascheraId, copie.Select(c => c.guidKitRuntime));

        Assert.Equal(new[] { RuntimeSS }, KitMaschera.CopieCorreggo4(meta, KitAvviato(), "pilota", Canali(), Aree()).Select(c => c.guidKitRuntime));
        Assert.Empty(KitMaschera.CopieCorreggo4(meta, new FicoRuntimeKit { guidId = "r" }, "tutti", Canali(), Aree()));
    }

    [Fact]
    public void Le_lavorazioni_normali_mandano_a_Correggo4_la_copia_di_prima()
    {
        var controller = Sorgenti.Leggi("Istanta/Controllers/FicoProcessController.cs");

        Assert.Contains("await inviaCopiaACorreggo4(serializedContent, arrBytes, request.nomeFile!, request.guidKitRuntime!);", controller);
        Assert.Contains("await inviaCopiaACorreggo4(copia.meta, arrBytes, request.nomeFile!, copia.guidKitRuntime);", controller);
    }

    [Fact]
    public void L_export_senza_i_campi_nuovi_si_legge_come_prima()
    {
        var export = new FicoExportLavorazione { guidKitRuntime = "r", tipoExport = "t" };

        Assert.Null(export.propagazione);
        Assert.Null(export.guidPilotaAtteso);
    }

    private static int Conta(string testo, string cercato)
    {
        int n = 0, i = 0;
        while ((i = testo.IndexOf(cercato, i, StringComparison.Ordinal)) >= 0)
        {
            n++;
            i += cercato.Length;
        }
        return n;
    }
}

/// TASK-2a519749: legge un file sorgente della suite risalendo dalla cartella dei test.
internal static class Sorgenti
{
    public static string Leggi(string relativo)
    {
        var cartella = new DirectoryInfo(AppContext.BaseDirectory);
        while (cartella != null)
        {
            var candidato = Path.Combine(cartella.FullName, relativo.Replace('/', Path.DirectorySeparatorChar));
            if (File.Exists(candidato))
                return File.ReadAllText(candidato);
            cartella = cartella.Parent;
        }
        throw new FileNotFoundException(relativo);
    }
}
