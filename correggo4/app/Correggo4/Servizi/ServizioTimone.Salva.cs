using System.Text.Json;
using Correggo4.Models;
using Microsoft.EntityFrameworkCore;

namespace Correggo4.Servizi;

/// <summary>
/// Il salvataggio del piano (j256): la bozza e il SALVA.
///
/// COME FUNZIONA, ed e' il punto piu' importante di tutto il timone (specifica 10bis):
/// quello che il Marketing fa nel timone - cambiare griglia, spostare, raggruppare - resta
/// **nel browser**. Sul server non si scrive niente finche' non si preme SALVA. Il motivo e'
/// che il Marketing PROVA: sposta, guarda, rimette a posto. Se ogni gesto scrivesse in banca
/// dati, «annulla» diventerebbe una cronologia da gestire e due persone sullo stesso volantino
/// si pesterebbero i piedi a ogni mossa. La regola e' semplice: **quello che vedi e' tuo finche'
/// non premi SALVA**.
///
/// SALVA manda tutto in una volta e questo e' **l'unico punto in cui il server controlla le
/// regole**. Se una sola non torna, non si salva niente e la risposta dice quale voce e perche'.
///
/// La REVISIONE evita che due persone si sovrascrivano: il browser ha caricato la revisione 7 e
/// ha lavorato dieci minuti; se nel frattempo qualcun altro ha salvato la 8, il salvataggio viene
/// rifiutato con 409 timone_cambiato e non si perde il lavoro dell'altro.
/// </summary>
public sealed partial class ServizioTimone
{
    /// <summary>
    /// Una pagina come la manda il browser al salvataggio.
    /// IST-617: una pagina aggiunta nel menabò avanzato e non ancora salvata arriva con un Id
    /// negativo, provvisorio, con Aggiunta = true e il Numero scelto dal browser (dopo l'ultima
    /// pagina): le voci e le caselle bloccate la indicano con lo stesso Id negativo.
    /// </summary>
    public sealed record PaginaSalvata(long Id, string? Griglia, short? Ordine, bool? Attiva, bool? Bloccata,
                                       short? Numero = null, bool? Aggiunta = null);

    /// <summary>
    /// Una voce come la manda il browser al salvataggio. Colonne e Righe dicono quante caselle
    /// occupa (j274): se non arrivano, vale una sola casella, com'era prima.
    /// ModificaGruppo (I20-1186) e' la correzione del gruppo fatta dalla «Modifica referenza»:
    /// se non arriva la voce tiene quella salvata (un browser vecchio non la cancella), se arriva
    /// null la si toglie.
    /// BordoSinistro, BordoDestro, BordoSopra e BordoSotto (IST-623, solo Coop) sono i bordi spostati di
    /// una referenza allargata, in caselle: se non arrivano la voce tiene quelli salvati.
    /// </summary>
    public sealed record VoceSalvata(long Id, long? IdPagina, short? Posizione, short Stato,
                                     long? IdGruppo, short? Colonne = null, short? Righe = null,
                                     JsonElement ModificaGruppo = default,
                                     decimal? BordoSinistro = null, decimal? BordoDestro = null,
                                     decimal? BordoSopra = null, decimal? BordoSotto = null);

    /// <summary>
    /// Una casella bloccata come la manda il browser (j279): niente altro che la pagina e la
    /// casella. Il blocco prende una casella sola, per decisione di Michele (28/09).
    /// </summary>
    public sealed record BloccoSalvato(long IdPagina, short Posizione);

    /// <summary>
    /// Scrive tutto il piano in un colpo solo. Lo puo' fare chi in questo momento ha il timone:
    /// il Marketing a finestra aperta, l'Agenzia a finestra chiusa.
    ///
    /// LE CASELLE BLOCCATE (j279) seguono una regola diversa dalle voci: se <c>blocchi</c> arriva
    /// null, quelle gia' salvate restano dove sono (cosi' un browser vecchio che non le conosce
    /// non le cancella per sbaglio); se arriva una lista - anche vuota - quella lista SOSTITUISCE
    /// tutte le caselle bloccate del piano.
    /// </summary>
    public async Task<Esito> SalvaAsync(Chi chi, int idVolantino, int? revisione,
                                        List<PaginaSalvata>? pagine, List<VoceSalvata>? voci,
                                        List<BloccoSalvato>? blocchi = null)
    {
        var vol = await ctx.Volantinis.AsNoTracking().FirstOrDefaultAsync(v => v.Id == idVolantino);
        if (vol == null) return Esito.No(404, "volantino_non_trovato", "Questo volantino non esiste.");

        var no = await PuoScrivereAsync(chi, vol.Classificazione);
        if (no != null) return no;

        short versione = await ctx.VolantiniPagines.Where(p => p.IdVol == idVolantino)
            .MaxAsync(p => (short?)p.Versione) ?? 0;
        var piano = await ctx.Timoni.FirstOrDefaultAsync(t => t.IdVol == idVolantino && t.Versione == versione);
        if (piano == null)
            return Esito.No(404, "piano_non_trovato", "Il timone di questo volantino non e' ancora stato aperto.");

        if (revisione == null || revisione.Value != piano.Revisione)
            return Esito.No(409, "timone_cambiato",
                "Qualcun altro ha salvato il timone mentre stavi lavorando. Ricarica il piano e rifai le tue modifiche: " +
                "cosi' non si cancella il lavoro dell'altro.");

        var righePagine = await ctx.TimonePagine.Where(p => p.IdTimone == piano.Id).ToListAsync();
        var righeVoci = await ctx.TimoneVoci.Where(v => v.IdTimone == piano.Id).ToListAsync();
        var righeBlocchi = await ctx.TimoneBlocchi.Where(b => b.IdTimone == piano.Id).ToListAsync();
        var perIdPagina = righePagine.ToDictionary(p => p.Id);
        var perIdVoce = righeVoci.ToDictionary(v => v.Id);
        // IST-623: i bordi salvati non stanno nel database ma nel file del piano (ServizioTimone.Bordi)
        var bordiSalvati = GestionePagine ? LeggiBordi(piano.Id, piano.Revisione)
                                          : new Dictionary<long, BordiDellaVoce>();
        BordiDellaVoce BordiSalvati(long id) => bordiSalvati.TryGetValue(id, out var b) ? b : default;

        // ---------------------------------------------------------------- le pagine
        var grigliaDi = new Dictionary<long, Griglia?>();
        foreach (var p in righePagine) grigliaDi[p.Id] = GriglieFormato.Trova(p.Griglia);
        // IST-673: le griglie che si possono scegliere dipendono dall'area del volantino
        string? area = GriglieFormato.AreaDelVolantino(vol.Titolo, vol.Classificazione);

        /* IST-617: le pagine aggiunte nel menabò avanzato, solo dove la gestione delle pagine e'
           accesa (Coop). Arrivano con un id negativo: fino alla scrittura stanno nel dizionario con
           quello, cosi' le regole qui sotto le trattano come le altre. Nel database una pagina
           aggiunta e' riconoscibile dal numero, che non e' fra le pagine del volantino: il piano ha
           una riga per ogni pagina della versione, quindi basta che non sia gia' nel piano. */
        var nuove = new Dictionary<long, VolantiniTimonePagine>();
        foreach (var p in (pagine ?? new List<PaginaSalvata>()).Where(x => x.Id < 0))
        {
            if (!GestionePagine)
                return Esito.No(403, "pagine_non_gestite",
                    "In questo Correggo4 le pagine del menabò avanzato non si aggiungono.");
            if (p.Aggiunta != true || nuove.ContainsKey(p.Id))
                return Esito.No(400, "pagina_non_valida", $"La pagina {p.Id} non e' una pagina aggiunta valida.");
            short numero = p.Numero ?? 0;
            if (numero < 1 || righePagine.Any(r => r.Numero == numero) || nuove.Values.Any(n => n.Numero == numero))
                return Esito.No(400, "pagina_non_valida",
                    $"La pagina aggiunta non ha un numero valido ({numero}): ricarica il menabò e rifai la modifica.");
            var nuova = new VolantiniTimonePagine
            {
                IdTimone = piano.Id,
                Numero = numero,
                Attiva = p.Attiva ?? true,
                Ordine = p.Ordine ?? 999,
                Bloccata = false
            };
            nuove[p.Id] = nuova;
            perIdPagina[p.Id] = nuova;
            grigliaDi[p.Id] = null;
        }

        // IST-617: tolta o no, e in che ordine, dopo il salvataggio. Senza la gestione delle pagine
        // resta quello salvato, qualunque cosa mandi il browser.
        var mandataPer = (pagine ?? new List<PaginaSalvata>()).GroupBy(x => x.Id).ToDictionary(g => g.Key, g => g.Last());
        bool AttivaDopo(long id) =>
            GestionePagine && mandataPer.TryGetValue(id, out var m) && m.Attiva != null ? m.Attiva.Value : perIdPagina[id].Attiva;
        short OrdineDopo(long id) =>
            GestionePagine && mandataPer.TryGetValue(id, out var m) && m.Ordine != null ? m.Ordine.Value : perIdPagina[id].Ordine;
        if (GestionePagine)
        {
            var attive = perIdPagina.Keys.Where(AttivaDopo).ToList();
            if (attive.Any(id => OrdineDopo(id) < 1)
                || attive.Select(OrdineDopo).Distinct().Count() != attive.Count)
                return Esito.No(400, "ordine_non_valido",
                    "L'ordine delle pagine non torna: ricarica il menabò e rifai la modifica.");
        }

        foreach (var p in pagine ?? new List<PaginaSalvata>())
        {
            if (!perIdPagina.TryGetValue(p.Id, out var riga))
                return Esito.No(404, "pagina_non_trovata", $"La pagina {p.Id} non e' in questo piano.");

            if (string.IsNullOrWhiteSpace(p.Griglia))
            {
                grigliaDi[p.Id] = null;
            }
            else
            {
                var g = GriglieFormato.Trova(p.Griglia);
                /* IST-673: una griglia fuori dall'elenco dell'area si accetta solo se la pagina ce l'aveva
                   gia' (piani salvati prima delle griglie per area): resta finche' non se ne sceglie un'altra. */
                bool giaSua = g != null && perIdPagina.TryGetValue(p.Id, out var salvata)
                              && string.Equals(salvata.Griglia?.Trim(), g.Nome, StringComparison.OrdinalIgnoreCase);
                if (g == null || (!GriglieFormato.Ammessa(g.Nome, area) && !giaSua))
                    return Esito.No(400, "griglia_non_ammessa",
                        $"«{p.Griglia}» non e' una delle griglie di questo volantino ({string.Join(", ", GriglieFormato.Ammesse(area).Select(x => x.Nome))}).");
                grigliaDi[p.Id] = g;
            }
        }

        // ---------------------------------------------------------------- le voci
        var nuovoStato = new Dictionary<long, VoceSalvata>();
        var nuovaModifica = new Dictionary<long, string?>();
        foreach (var v in voci ?? new List<VoceSalvata>())
        {
            if (!perIdVoce.TryGetValue(v.Id, out var rigaVoce))
                return Esito.No(404, "voce_non_trovata", $"La referenza {v.Id} non e' in questo piano.");
            // I20-1186: la correzione del gruppo, controllata e nei suoi limiti
            if (v.ModificaGruppo.ValueKind != JsonValueKind.Undefined)
            {
                var noModifica = LeggiModificaGruppo(v.ModificaGruppo, rigaVoce.Codice, out var json);
                if (noModifica != null) return noModifica;
                nuovaModifica[v.Id] = json;
            }
            if (v.Stato is not (VoceInPagina or VoceFuoriVolantino or VoceEliminata or VoceInSospeso))
                return Esito.No(400, "stato_non_valido", $"Stato {v.Stato} sconosciuto per la referenza {v.Id}.");
            if (v.Stato == VoceInPagina)
            {
                if (v.IdPagina == null || !perIdPagina.ContainsKey(v.IdPagina.Value))
                    return Esito.No(400, "posizione_non_valida",
                        $"La referenza {v.Id} risulta in pagina ma senza una pagina valida.");
            }
            nuovoStato[v.Id] = v;
        }

        // lo stato finale di ogni voce: quelle che il browser non ha mandato restano come sono
        var finale = new List<(VolantiniTimoneVoci Riga, long? IdPagina, short? Posizione, short Stato,
                               long? IdGruppo, short Colonne, short Righe, BordiDellaVoce Bordi)>();
        // IST-623: i bordi spostati arrivano solo dove si possono spostare (Coop); altrove nessuno
        decimal BordoMandato(decimal? mandato, decimal? salvato) =>
            GestionePagine ? ArrotondaBordo(mandato ?? salvato) : 0m;
        foreach (var riga in righeVoci)
        {
            if (nuovoStato.TryGetValue(riga.Id, out var v))
            {
                short col = v.Colonne is > 0 ? v.Colonne.Value : (short)1;
                short rig = v.Righe is > 0 ? v.Righe.Value : (short)1;
                // fuori dalla pagina l'ingombro non vuol dire niente: torna a una casella sola
                if (v.Stato != VoceInPagina) { col = 1; rig = 1; }
                finale.Add((riga, v.Stato == VoceInPagina ? v.IdPagina : null,
                            v.Stato == VoceInPagina ? v.Posizione : null, v.Stato, v.IdGruppo, col, rig,
                            new BordiDellaVoce(BordoMandato(v.BordoSinistro, BordiSalvati(riga.Id).Sinistro),
                                               BordoMandato(v.BordoDestro, BordiSalvati(riga.Id).Destro),
                                               BordoMandato(v.BordoSopra, BordiSalvati(riga.Id).Sopra),
                                               BordoMandato(v.BordoSotto, BordiSalvati(riga.Id).Sotto))));
            }
            else
            {
                finale.Add((riga, riga.IdPaginaTimone, riga.Posizione, riga.Stato, riga.IdGruppo,
                            riga.Colonne < 1 ? (short)1 : riga.Colonne,
                            riga.Righe < 1 ? (short)1 : riga.Righe,
                            GestionePagine ? BordiSalvati(riga.Id) : default));
            }
        }
        var modificaDi = finale.ToDictionary(f => f.Riga.Id,
            f => nuovaModifica.TryGetValue(f.Riga.Id, out var m) ? m : f.Riga.ModificaGruppo);

        // ------------------------------------------------------- le caselle bloccate (j279)
        // Se il browser non le manda, restano quelle salvate. Se le manda, la sua lista e' la
        // verita': si sostituiscono tutte.
        var bloccateFinali = new Dictionary<long, List<short>>();
        if (blocchi == null)
        {
            foreach (var b in righeBlocchi)
            {
                if (!bloccateFinali.TryGetValue(b.IdPaginaTimone, out var l) || l == null)
                {
                    l = new List<short>();
                    bloccateFinali[b.IdPaginaTimone] = l;
                }
                l.Add(b.Posizione);
            }
        }
        else
        {
            foreach (var b in blocchi)
            {
                if (!perIdPagina.TryGetValue(b.IdPagina, out var rigaPag))
                    return Esito.No(404, "pagina_non_trovata",
                        $"La pagina {b.IdPagina} della casella bloccata non e' in questo piano.");
                if (b.Posizione < 1)
                    return Esito.No(400, "blocco_non_valido",
                        $"In pagina {rigaPag.Numero} una casella bloccata non ha un numero valido.");
                if (!bloccateFinali.TryGetValue(b.IdPagina, out var l) || l == null)
                {
                    l = new List<short>();
                    bloccateFinali[b.IdPagina] = l;
                }
                if (l.Contains(b.Posizione))
                    return Esito.No(400, "blocco_doppio",
                        $"In pagina {rigaPag.Numero} la casella {b.Posizione} risulta bloccata due volte.");
                l.Add(b.Posizione);
            }
        }

        // IST-617: una pagina tolta non tiene referenze (il menabò le manda negli elementi sospesi)
        // e perde le sue caselle bloccate, che senza la pagina non vogliono dire niente.
        foreach (var f in finale.Where(f => f.Stato == VoceInPagina && f.IdPagina != null && !AttivaDopo(f.IdPagina.Value)))
            return Esito.No(409, "pagina_tolta_con_referenze",
                $"La pagina {perIdPagina[f.IdPagina!.Value].Numero} e' stata tolta ma ha ancora la referenza «{f.Riga.Codice}»: " +
                "rimettila in un'altra pagina prima di salvare.");
        bool riscriviBlocchi = blocchi != null;
        foreach (var idTolta in bloccateFinali.Keys.Where(id => !AttivaDopo(id)).ToList())
        {
            bloccateFinali.Remove(idTolta);
            riscriviBlocchi = true;
        }

        /* ------------------------------------------------------------ i GRUPPI (j290)
           Un gruppo occupa UNA casella: la tiene il capogruppo e gli altri gli stanno dietro con
           la Posizione a null. Qui si fa rispettare l'invariante, perche' tutto il conto delle
           caselle che viene dopo si fida di questo: chi non ha una casella non occupa niente.
           Michele, 29/09, sul perche' i gruppi esistono: «se volessero mettere un singolo e
           unirlo con altre referenze per prendere meno spazio in volantino». Meno spazio vuol
           dire esattamente una casella per tutto il gruppo. */
        foreach (var gr in finale.Where(f => f.Stato == VoceInPagina && f.IdGruppo != null)
                                 .GroupBy(f => f.IdGruppo!.Value))
        {
            var capi = gr.Where(f => f.Posizione != null && f.Posizione >= 1).ToList();
            var nomi = string.Join(", ", gr.Select(f => "«" + f.Riga.Codice + "»"));
            if (capi.Count == 0)
                return Esito.No(400, "gruppo_senza_capo",
                    $"Il gruppo di {nomi} non ha nessuna casella: una delle referenze del gruppo " +
                    "deve tenere la casella, le altre le stanno dietro.");
            if (capi.Count > 1)
                return Esito.No(400, "gruppo_con_due_capi",
                    $"Il gruppo di {nomi} occupa {capi.Count} caselle: un gruppo ne occupa una sola. " +
                    "Se le referenze devono stare in caselle diverse, prima va sciolto.");
        }

        // una referenza in pagina che NON e' in un gruppo la sua casella deve averla
        foreach (var f in finale.Where(f => f.Stato == VoceInPagina && f.IdGruppo == null))
            if (f.Posizione == null || f.Posizione < 1)
                return Esito.No(400, "posizione_non_valida",
                    $"La referenza «{f.Riga.Codice}» risulta in pagina ma senza una casella.");

        // ---------------------------------------------------------------- le regole
        // Da j274 una referenza non occupa piu' una casella ma un RETTANGOLO: la posizione e'
        // la casella in alto a sinistra, colonne e righe dicono quanto e' grande. Quindi non
        // basta piu' controllare che due referenze non abbiano la stessa posizione: bisogna
        // controllare che i rettangoli non si accavallino e che nessuno esca dalla griglia.
        // j279: si controllano anche le pagine che hanno SOLO caselle bloccate e nessuna referenza,
        // sennò (senza referenze) un blocco fuori griglia passerebbe liscio.
        var idPagineDaControllare = finale.Where(f => f.Stato == VoceInPagina && f.IdPagina != null)
            .Select(f => f.IdPagina!.Value).Concat(bloccateFinali.Keys).Distinct().ToList();

        foreach (var idPag in idPagineDaControllare)
        {
            var g = grigliaDi.TryGetValue(idPag, out var gg) ? gg : null;
            short numero = perIdPagina[idPag].Numero;
            /* j290: chi sta dietro a un capogruppo non ha una casella e non occupa niente, quindi
               nel conto delle caselle non entra. Il gruppo pesa per uno: quello del capogruppo. */
            var dentro = finale.Where(f => f.Stato == VoceInPagina && f.IdPagina == idPag
                                           && f.Posizione != null).ToList();
            var bloccate = bloccateFinali.TryGetValue(idPag, out var bb) ? bb : new List<short>();

            if (g == null)
            {
                // una casella bloccata e' una casella: senza griglia le caselle non esistono
                if (bloccate.Count > 0)
                    return Esito.No(400, "blocco_senza_griglia",
                        $"In pagina {numero} c'e' una casella bloccata, ma la pagina non ha una griglia.");

                // senza griglia non ci sono caselle da occupare: si accetta solo l'ingombro minimo
                var viste = new HashSet<short>();
                foreach (var f in dentro)
                {
                    if (f.Colonne != 1 || f.Righe != 1)
                        return Esito.No(400, "ingombro_senza_griglia",
                            $"In pagina {numero} la referenza «{f.Riga.Codice}» e' allargata, ma la pagina non ha una griglia.");
                    if (f.Posizione == null || f.Posizione < 1)
                        return Esito.No(400, "posizione_non_valida",
                            $"In pagina {numero} la referenza «{f.Riga.Codice}» non ha una casella.");
                    if (!viste.Add(f.Posizione.Value))
                        return Esito.No(400, "posizione_non_valida",
                            $"In pagina {numero} due referenze finirebbero nella stessa casella ({f.Posizione}).");
                }
                continue;
            }

            foreach (var pos in bloccate)
                if (pos > g.Posti)
                    return Esito.No(400, "blocco_fuori_griglia",
                        $"In pagina {numero} risulta bloccata la casella {pos}, ma la {g.Nome} ne ha {g.Posti}.");

            // j279: le caselle bloccate contano come occupate. Una 2x3 con una casella bloccata
            // tiene cinque referenze, non sei.
            int quanteCaselle = dentro.Sum(f => f.Colonne * f.Righe) + bloccate.Count;
            if (quanteCaselle > g.Posti)
                return Esito.No(409, "pagina_piena",
                    $"In pagina {numero} servono {quanteCaselle} caselle" +
                    (bloccate.Count > 0 ? $" (di cui {bloccate.Count} bloccate)" : "") +
                    $" e nella {g.Nome} ce ne sono {g.Posti}.");

            // la mappa delle caselle prese: 0 = libera, -1 = bloccata, altrimenti l'id di chi la occupa
            var prese = new long[g.Posti];
            foreach (var pos in bloccate) prese[pos - 1] = -1;

            foreach (var f in dentro)
            {
                if (f.Posizione == null || f.Posizione < 1)
                    return Esito.No(400, "posizione_non_valida",
                        $"In pagina {numero} la referenza «{f.Riga.Codice}» non ha una casella.");
                if (f.Posizione > g.Posti)
                    return Esito.No(400, "posizione_non_valida",
                        $"In pagina {numero} la referenza «{f.Riga.Codice}» finirebbe nella casella {f.Posizione}, " +
                        $"ma la {g.Nome} ne ha {g.Posti}.");

                int i = f.Posizione.Value - 1;
                int riga0 = i / g.Colonne, col0 = i % g.Colonne;

                if (col0 + f.Colonne > g.Colonne)
                    return Esito.No(400, "ingombro_fuori_griglia",
                        $"In pagina {numero} la referenza «{f.Riga.Codice}» e' larga {f.Colonne} caselle " +
                        $"ma dalla casella {f.Posizione} ne restano {g.Colonne - col0} fino al bordo.");
                if (riga0 + f.Righe > g.Righe)
                    return Esito.No(400, "ingombro_fuori_griglia",
                        $"In pagina {numero} la referenza «{f.Riga.Codice}» e' alta {f.Righe} caselle " +
                        $"ma dalla casella {f.Posizione} ne restano {g.Righe - riga0} fino in fondo.");

                for (int r = riga0; r < riga0 + f.Righe; r++)
                    for (int c = col0; c < col0 + f.Colonne; c++)
                    {
                        int k = r * g.Colonne + c;
                        if (prese[k] == -1)
                            return Esito.No(400, "blocco_occupato",
                                $"In pagina {numero} «{f.Riga.Codice}» finirebbe sulla casella {k + 1}, " +
                                "che e' bloccata.");
                        if (prese[k] != 0)
                            return Esito.No(400, "caselle_accavallate",
                                $"In pagina {numero} «{f.Riga.Codice}» si accavalla su un'altra referenza " +
                                $"nella casella {k + 1}.");
                        prese[k] = f.Riga.Id;
                    }
            }
        }

        // un gruppo non puo' stare a cavallo di due pagine
        foreach (var gr in finale.Where(f => f.IdGruppo != null && f.Stato == VoceInPagina)
                                 .GroupBy(f => f.IdGruppo!.Value))
        {
            if (gr.Select(f => f.IdPagina).Distinct().Count() > 1)
                return Esito.No(409, "gruppo_pagine_diverse",
                    "Un gruppo non puo' stare metà su una pagina e metà su un'altra: prima vanno rimesse insieme.");
        }

        /* I20-1186: la correzione di un gruppo sta sul capogruppo, cioe' su chi tiene la casella.
           Se il capogruppo e' cambiato (stacca, unisci) la correzione lo segue; se ce ne sono due
           vince quella del capogruppo, poi quella della voce piu' vecchia, come fa il browser.
           Un gruppo sciolto, o che non viene piu' da due box, la perde. */
        var modificaFinale = finale.ToDictionary(f => f.Riga.Id, f => (string?)null);
        foreach (var gr in finale.Where(f => f.Stato == VoceInPagina && f.IdGruppo != null)
                                 .GroupBy(f => f.IdGruppo!.Value))
        {
            var ordinate = gr.OrderBy(f => f.Posizione == null ? 1 : 0).ThenBy(f => f.Riga.Id).ToList();
            if (ordinate.Where(f => f.Riga.IdElemento != null).Select(f => f.Riga.IdElemento).Distinct().Count() < 2)
                continue;
            modificaFinale[ordinate[0].Riga.Id] = ordinate.Select(f => modificaDi[f.Riga.Id]).FirstOrDefault(m => m != null);
        }

        /* IST-619: gli elementi in sospeso NON bloccano piu' il salvataggio. Prima (specifica 6.7)
           il server rispondeva 409 «elementi_in_sospeso» e non scriveva niente, e chi lavorava
           perdeva le modifiche finche' non aveva sistemato l'ultima referenza. Il cliente ha chiesto
           di salvare sempre: le voci in sospeso restano in sospeso nel piano salvato, e il browser,
           a salvataggio riuscito, avvisa che ci sono prodotti da sistemare (timone.js, salva()).
           Chi legge il piano le sa gia' trattare: il Report Correggo prende solo quelle in pagina,
           il report e il pacchetto esportato le segnalano. Se la finestra del Marketing si chiude
           con elementi in sospeso, l'Agenzia sente il cliente per sapere dove vanno. */

        /* IST-623: i bordi spostati. Non si rifiuta niente: un bordo che non vale piu' (la referenza si
           e' spostata, la vicina se n'e' andata, la pagina ha cambiato griglia) torna sulla casella,
           come fa il menabo' (bordiValidi in timone.js). E una referenza il cui bordo si e' mosso - anche
           la vicina, che non ha niente di scritto - e' cambiata: il Report Correggo la deve portare. */
        var bordiFinali = new Dictionary<long, BordiDellaVoce>();
        var spostamentoDopo = new Dictionary<long, SpostamentoBordi>();
        foreach (var gr in finale.Where(f => f.Stato == VoceInPagina && f.IdPagina != null && f.Posizione != null)
                                 .GroupBy(f => f.IdPagina!.Value))
        {
            var g = grigliaDi.TryGetValue(gr.Key, out var gg) ? gg : null;
            var conBordi = gr.Select(f => new VoceConBordi(f.Riga.Id, f.Posizione!.Value, f.Colonne, f.Righe,
                                                           f.Bordi.Sinistro, f.Bordi.Destro,
                                                           f.Bordi.Sopra, f.Bordi.Sotto)).ToList();
            foreach (var b in BordiValidi(g, conBordi)) bordiFinali[b.Key] = b.Value;
            foreach (var s in Spostamenti(g, conBordi)) spostamentoDopo[s.Key] = s.Value;
        }
        var spostamentoPrima = new Dictionary<long, SpostamentoBordi>();
        foreach (var gr in righeVoci.Where(r => r.Stato == VoceInPagina && r.IdPaginaTimone != null && r.Posizione != null
                                                && perIdPagina.ContainsKey(r.IdPaginaTimone.Value))
                                    .GroupBy(r => r.IdPaginaTimone!.Value))
        {
            var g = GriglieFormato.Trova(perIdPagina[gr.Key].Griglia);
            var conBordi = gr.Select(r => new VoceConBordi(r.Id, r.Posizione!.Value, Math.Max((short)1, r.Colonne),
                                                           Math.Max((short)1, r.Righe), BordiSalvati(r.Id).Sinistro,
                                                           BordiSalvati(r.Id).Destro, BordiSalvati(r.Id).Sopra,
                                                           BordiSalvati(r.Id).Sotto)).ToList();
            foreach (var s in Spostamenti(g, conBordi)) spostamentoPrima[s.Key] = s.Value;
        }
        var nessunoSpostamento = new SpostamentoBordi(0m, 0m);

        // ---------------------------------------------------------------- si scrive, tutto insieme
        var adesso = DateTime.UtcNow;
        Action? mettiBordi = null;
        using var trans = await ctx.Database.BeginTransactionAsync();
        try
        {
            foreach (var p in righePagine)
            {
                var g = grigliaDi.TryGetValue(p.Id, out var gg) ? gg : null;
                p.Griglia = g?.Nome;
                p.Capienza = (short)(g?.Posti ?? 0);
                var mandata = (pagine ?? new List<PaginaSalvata>()).FirstOrDefault(x => x.Id == p.Id);
                if (mandata != null)
                {
                    if (mandata.Bloccata != null) p.Bloccata = mandata.Bloccata.Value;
                }
                // IST-617: ordine e pagina tolta cambiano solo con la gestione delle pagine (Coop).
                // Prima di lei nessun pulsante li cambiava: senza, restano quelli salvati.
                short ordine = OrdineDopo(p.Id);
                bool attiva = AttivaDopo(p.Id);
                p.Ordine = ordine;
                p.Attiva = attiva;
            }

            // IST-617: le pagine aggiunte si scrivono prima delle voci, che ne vogliono l'id vero
            foreach (var coppia in nuove)
            {
                var g = grigliaDi.TryGetValue(coppia.Key, out var gg) ? gg : null;
                coppia.Value.Griglia = g?.Nome;
                coppia.Value.Capienza = (short)(g?.Posti ?? 0);
                ctx.TimonePagine.Add(coppia.Value);
            }
            if (nuove.Count > 0) await ctx.SaveChangesAsync();
            long? Vero(long? id) => id is < 0 && nuove.TryGetValue(id.Value, out var n) ? n.Id : id;

            foreach (var f in finale)
            {
                string? modifica = modificaFinale[f.Riga.Id];
                // IST-623: il bordo della referenza (suo o della vicina) si e' mosso?
                bool bordiMossi = (spostamentoPrima.TryGetValue(f.Riga.Id, out var sp1) ? sp1 : nessunoSpostamento)
                                  != (spostamentoDopo.TryGetValue(f.Riga.Id, out var sp2) ? sp2 : nessunoSpostamento);
                bool cambiata = f.Riga.IdPaginaTimone != f.IdPagina || f.Riga.Posizione != f.Posizione
                                || f.Riga.Stato != f.Stato || f.Riga.IdGruppo != f.IdGruppo
                                || f.Riga.Colonne != f.Colonne || f.Riga.Righe != f.Righe
                                || f.Riga.ModificaGruppo != modifica
                                || (bordiFinali.TryGetValue(f.Riga.Id, out var bf) ? bf : default) != BordiSalvati(f.Riga.Id)
                                || bordiMossi;
                // I20-1186: una correzione del gruppo nuova o cambiata accende il «da sistemare»
                f.Riga.ModificaGruppo = modifica;
                f.Riga.IdPaginaTimone = Vero(f.IdPagina);
                f.Riga.Posizione = f.Posizione;
                f.Riga.Stato = f.Stato;
                f.Riga.IdGruppo = f.IdGruppo;
                f.Riga.Colonne = f.Colonne;
                f.Riga.Righe = f.Righe;
                if (cambiata) { f.Riga.DataModifica = adesso; f.Riga.IdAutore = chi.Id; }
            }

            // j279: le caselle bloccate si riscrivono tutte solo se il browser le ha mandate.
            // Si buttano e si rifanno: sono due numeri, non c'e' niente da conservare, e cosi'
            // non restano in giro blocchi di pagine che nel frattempo hanno cambiato griglia.
            if (riscriviBlocchi)
            {
                ctx.TimoneBlocchi.RemoveRange(righeBlocchi);
                foreach (var coppia in bloccateFinali)
                    foreach (var pos in coppia.Value)
                        ctx.TimoneBlocchi.Add(new VolantiniTimoneBlocchi
                        {
                            IdTimone = piano.Id,
                            IdPaginaTimone = Vero(coppia.Key)!.Value,
                            Posizione = pos,
                            DataModifica = adesso,
                            IdAutore = chi.Id
                        });
            }

            piano.Revisione += 1;
            piano.DataModifica = adesso;
            piano.DataSalvataggio = adesso;
            piano.IdUltimoSalvataggio = chi.Id;

            /* IST-623: il file dei bordi si prepara prima del commit e va al suo posto dopo. Se non si
               riesce a scriverlo il salvataggio si ferma qui e il database resta com'era. */
            if (GestionePagine)
            {
                try { mettiBordi = PreparaBordi(piano.Id, piano.Revisione, bordiFinali); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                {
                    await trans.RollbackAsync();
                    return Esito.No(500, "bordi_non_salvati",
                        "Non riesco a salvare i bordi spostati, e il menabo' non e' stato salvato: riprova. " +
                        "Se si ripete, avvisa l'assistenza (cartella timone-bordi non scrivibile).");
                }
            }

            await ctx.SaveChangesAsync();
            await trans.CommitAsync();
        }
        catch
        {
            await trans.RollbackAsync();
            throw;
        }

        try { mettiBordi?.Invoke(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }

        return await PianoAsync(chi, idVolantino);
    }

    /// <summary>
    /// Rimette il piano com'era all'inizio: butta via tutto e rifa' la fotografia dal volantino
    /// impaginato. E' il bottone «rimetti com'era all'inizio», quello nascosto, e chiede conferma
    /// nell'interfaccia perche' qui si perde davvero il lavoro fatto.
    ///
    /// Attenzione: questo tocca il server subito, non e' una modifica della bozza. La differenza
    /// con ANNULLA e' tutta qui - ANNULLA ricarica l'ultimo salvataggio e non scrive niente,
    /// questo cancella anche i salvataggi e riparte dall'impaginato.
    /// </summary>
    public async Task<Esito> RimettiComeEraAsync(Chi chi, int idVolantino)
    {
        var vol = await ctx.Volantinis.AsNoTracking().FirstOrDefaultAsync(v => v.Id == idVolantino);
        if (vol == null) return Esito.No(404, "volantino_non_trovato", "Questo volantino non esiste.");

        var no = await PuoScrivereAsync(chi, vol.Classificazione);
        if (no != null) return no;

        short versione = await ctx.VolantiniPagines.Where(p => p.IdVol == idVolantino)
            .MaxAsync(p => (short?)p.Versione) ?? 0;
        if (versione == 0) return Esito.No(409, "volantino_senza_pagine", "Questo volantino non ha ancora pagine.");

        var piano = await ctx.Timoni.FirstOrDefaultAsync(t => t.IdVol == idVolantino && t.Versione == versione);
        if (piano == null)
            return Esito.No(404, "piano_non_trovato", "Il timone di questo volantino non e' ancora stato aperto.");

        long idVecchio = piano.Id;
        using var trans = await ctx.Database.BeginTransactionAsync();
        try
        {
            // j279: prima i blocchi, che pendono dalle pagine
            await ctx.TimoneBlocchi.Where(b => b.IdTimone == piano.Id).ExecuteDeleteAsync();
            await ctx.TimoneVoci.Where(v => v.IdTimone == piano.Id).ExecuteDeleteAsync();
            await ctx.TimonePagine.Where(p => p.IdTimone == piano.Id).ExecuteDeleteAsync();
            ctx.Timoni.Remove(piano);
            await ctx.SaveChangesAsync();

            await FotografaAsync(chi.Id, idVolantino, versione);
            await trans.CommitAsync();
        }
        catch
        {
            await trans.RollbackAsync();
            throw;
        }
        // IST-623: il piano rifatto ha un id nuovo, i bordi del vecchio non servono piu'
        CancellaBordi(idVecchio);

        return await PianoAsync(chi, idVolantino);
    }
}
