import { FlyerInsights, FlyerInsightsConfig } from "@/types/flyerInsights";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TIPO_ATTIVITA } from "../../lib/enums";
import { ServerCall } from "../../lib/server_call";
import type { AuthProviderAdminDTO, AvvisoManutenzione, Config, DESIGN_KIT, DimensioneVisibilitaPromo, FileItemKit, FormatiAttributes, Funzionalita, KitLeggibileAttivita, HubNewsAdminDTO, HubServiceDTO, MenaboLayoutSalvato, MenaboRisultato, PuntiVenditaAttributes, RaccoglitoreKit, RegoleMenabo, ReportOptionDTO, Ricette, SaveMenaboLayoutRequest, TimelinePromoItem, TipiDiExportAttributes, TracciatoQueryResult } from "../../lib/types";
import type { AuditLogPaginatedResponse, AuditLogSummary } from "../../lib/auditTypes";
import type { AvanzamentoProduzione } from "../../lib/produzione/avanzamento";
import type { AreaResponseDTO, CanaleResponseDTO, CombinazioneCanaleAreaResponseDTO, DisplayContextResponseDTO, DispositivoPuntoVenditaResponseDTO, FormatiResponseDTO, GDOResponseDTO, PromoResponseDTO, PuntoVenditaResponseDTO, RuoloUtenteGDOResponseDTO, TipiDiExportResponseDTO, VolantinoAttivoDTO } from "../../server/core/dto";
import type { PuntoVenditaConsultazione } from "../../lib/puntiVendita/consultazione";
import type { PaginaVolantiniStoria, RettificaVolantinoPuntoVendita, StoriaPuntoVendita, TipoRettificaVolantino } from "../../lib/puntiVendita/storia";
import type { CorrezionePosizione, EsitoCollegamento, EsitoScollegamento, EsitoVerifica, PaginaCollegamentiManuali, PaginaRigheNonAbbinate, PaginaVerificaCollegamenti, PosizioneRiga, QualitaPuntiVendita, ReteInsegne, RichiestaCambioCollegamento, RichiestaCollegamento, TipoCollegamento, VolantiniRigaNonAbbinata } from "../../lib/puntiVendita/analisi";
import type { AnalisiPuntoVendita, DettaglioReferenzaPv, DettaglioVolantinoPv, PeriodoAnalisi } from "../../lib/puntiVendita/analisi";





export const HUB_QUERY_KEYS = {
  services: ['hubServices'] as const,
  news: ['hubNews'] as const,
  servicesAdmin: ['hubServicesAdmin'] as const,
  newsAdmin: ['hubNewsAdmin'] as const,
};

export const useFetchAree = () => {
  return useQuery({
    queryKey: ['fetchAree'],
    queryFn: () => ServerCall.get<AreaResponseDTO[]>("/all_aree"),
    staleTime: 1000 * 60 * 30, // 30 minutes
  });
};

export const useFetchAreeCanaliECombinazioni = () => {
  return useQuery({
    queryKey: ['fetchAreeCanaliECombinazioni'],
    queryFn: () => ServerCall.get<{
      aree: AreaResponseDTO[];
      canali: CanaleResponseDTO[];
      combinazioni: CombinazioneCanaleAreaResponseDTO[];
    }>("/get_all_aree_canali_combinazioni"),
  });
};


export const useFetchCanali = () => {
  return useQuery<CanaleResponseDTO[]>({
    queryKey: ['fetchCanali'],
    queryFn: () => ServerCall.get<CanaleResponseDTO[]>("/all_canali"),
  });
};

/** Dimensioni che il cliente puo scegliere come visibili nella promo; vuoto = nessuna scelta. */
export const useFetchVisibilitaOpzioni = () => {
  return useQuery<DimensioneVisibilitaPromo[]>({
    queryKey: ['visibilitaOpzioni'],
    queryFn: () => ServerCall.get<DimensioneVisibilitaPromo[]>("/promo/visibilita-opzioni"),
    staleTime: Infinity,
  });
};


export const useFetchConfig = () => {
  return useQuery({
    queryKey: ['config'],
    queryFn: () => ServerCall.get<Config>('/get_config'),
  });
};


export const useFetchFlyerInsightsConfig = () => {
  return useQuery({
    queryKey: ['flyerInsightsConfig'],
    queryFn: () => ServerCall.get<FlyerInsightsConfig>('/getFlyerInsightsConfig'),
    staleTime: Infinity,
  });
};



export const useFetchFlyerInsights = (guidIdKitRuntime: string | undefined) => {
  return useQuery({
    queryKey: ['flyerInsights', guidIdKitRuntime],
    queryFn: () => ServerCall.get<FlyerInsights>(`/flyer-insights/${guidIdKitRuntime}`),
    enabled: !!guidIdKitRuntime,
    staleTime: 1000 * 60 * 5,
  });
};


export const useFetchFieldOptions = () => {
  return useQuery({
    queryKey: ["fieldOptions"],
    queryFn: () => ServerCall.get<{
      expected_input: string,
      expected_output: string,
    }[]>("/get_field_options_filtri"),
  });
};

export const useGetCampiDaRaggruppamento = (campo_scelto: string, idWorkspace: string) => {
  return useQuery({
    // I valori dipendono dal workspace: senza id_workspace nella chiave un altro workspace riceverebbe i suoi
    queryKey: ['campiDaRaggruppamento', idWorkspace, campo_scelto],
    queryFn: () => ServerCall.put<string[]>(`/getCampiDaRaggruppamento`, {
      campoScelto: campo_scelto,
      id: idWorkspace
    }),
    enabled: !!campo_scelto && !!idWorkspace,
  });
}


export const useFetchRicetteWorkspaceSettings = () => {
  return useQuery({
    queryKey: ['ricette'],
    queryFn: async (): Promise<Ricette[]> => {
      const result = await ServerCall.get<{ data: Ricette[] }>('/get_all_ricette_by_promozioni_in_corso_and_pubblicate');
      return result.data;
    }
  });
};

export const useFetchAddestramenti = () => {
  return useQuery({
    queryKey: ["get_addestramenti_da_istanta"],
    queryFn: () => ServerCall.get<{
      id: string;
      titolo: string;
      fields: {
        idCampo: number;
        idAddestramento: number;
        nomeColonnaOriginale: string;
        indice: number;
        nomeColonna: string;
        nomeVisualizzato: string;
      }[];
    }[]>("/get_addestramenti_da_istanta"),
  });
}

export const useFetchDatiPerCreazioneKitsDesign = () => {
  return useQuery({
    queryKey: ["datiPerCreazioneFormati"],
    queryFn: () => ServerCall.get<{
      tipiExport: TipiDiExportAttributes[];
      formati: FormatiAttributes[];
      canali: CanaleResponseDTO[];
      aree: AreaResponseDTO[];
      puntiVendita: PuntoVenditaResponseDTO[];
    }>("/get_info_creazione_combinazioni_design"),
  });
};

export const useFetchCombinazioneById = (idCombinazione: string) => {
  return useQuery({
    // Chiave distinta da useFetchCombinazioneDesignById: stesso id, risposte di forma diversa
    queryKey: ['raccoglitoreKit', idCombinazione],
    queryFn: () => ServerCall.get<RaccoglitoreKit>(`/getRaccoglitoreKitById/${idCombinazione}`),
    enabled: !!idCombinazione,
  });
};
export const useFetchDeclinazioniById = (idCombinazione: string) => {
  return useQuery({
    queryKey: ['declinazioni', idCombinazione],
    queryFn: () => ServerCall.get<{
      id: number;
      nome: string;
      codice: string;
      descrizione: string;
    }[]>('/getAllDeclinazioniKitDaIstanta'),
    enabled: !!idCombinazione,
  });
};

export const useFetchAllDeclinazioni = () => {
  return useQuery({
    queryKey: ['declinazioni'],
    queryFn: () => ServerCall.get<any>('/getAllDeclinazioniKitDaIstanta'),
  });
};

export const useFetchKitDesign = () => {
  return useQuery({
    queryKey: ['kitDesign'],
    queryFn: async () => {
      const response = await ServerCall.get<DESIGN_KIT[]>('/get_all_kit_design');
      console.log(response);
      return response;
    }
  });
}

export const useFetchFiltroContestoById = (idCombinazione: string) => {
  return useQuery({
    queryKey: ["getFiltroContestoById", idCombinazione],
    queryFn: () => ServerCall.get<any[]>(`/getFiltroContestoDaIstanta`),
    enabled: idCombinazione !== "",
  });
};
export const useFetchFiltroByIdRaccoglitore = (idCombinazione: string) => {
  return useQuery({
    queryKey: ["getFiltroById", idCombinazione],
    queryFn: () => ServerCall.get<any[]>(`/getFiltroById/${idCombinazione}`),
    enabled: idCombinazione !== "",
  });
};

export const useFetchDatiNamingConventionFromIstanta = () => {
  return useQuery({
    queryKey: ["datiNamingConvention"],
    queryFn: () => ServerCall.get<{ id: string, nome: string, descrizione: string, nomeVisual: string }[]>("/get_all_naming_convention_from_istanta"),
  });
};

export const useFetchNamingConventions = () => {
  return useQuery({
    queryKey: ["namingConventions"],
    queryFn: () => ServerCall.get<any[]>("/get_all_naming_conventions"),
  });
};

export const useFetchAllUtentiPaginated = (page: number, limit: number, filters?: {
  tipoUtente?: string;
  stato?: string;
  sesso?: string;
  haRuoloGDO?: boolean;
  haPuntoVendita?: boolean;
  isAttivo?: boolean;
  isAdmin?: boolean;
  searchTerm?: string;
}) => {
  return useQuery({
    queryKey: ["get_all_utenti_paginated", page, limit, filters],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: limit.toString()
      });

      if (filters?.tipoUtente) {
        params.append('tipoUtente', filters.tipoUtente);
      }
      if (filters?.stato) {
        params.append('stato', filters.stato);
      }
      if (filters?.sesso) {
        params.append('sesso', filters.sesso);
      }
      if (filters?.haRuoloGDO !== undefined) {
        params.append('haRuoloGDO', filters.haRuoloGDO.toString());
      }
      if (filters?.haPuntoVendita !== undefined) {
        params.append('haPuntoVendita', filters.haPuntoVendita.toString());
      }
      if (filters?.isAttivo !== undefined) {
        params.append('isAttivo', filters.isAttivo.toString());
      }
      if (filters?.isAdmin !== undefined) {
        params.append('isAdmin', filters.isAdmin.toString());
      }
      if (filters?.searchTerm) {
        params.append('searchTerm', filters.searchTerm);
      }

      const response = await ServerCall.get<any>(`/get_all_utenti_paginated?${params.toString()}`);
      return response;
    }
  });
};

export const useFetchAllRuoliGDO = () => {
  return useQuery({
    queryKey: ["get_all_ruoli_gdo"],
    queryFn: async () => {
      const response = await ServerCall.get<RuoloUtenteGDOResponseDTO[]>("/get_all_ruoli_gdo");
      return response;
    }
  });
};

export const useFetchHubServicesAdmin = (enabled = true) => {
  return useQuery({
    queryKey: HUB_QUERY_KEYS.servicesAdmin,
    queryFn: () => ServerCall.get<Record<string, HubServiceDTO[]>>('/hub-services/admin'),
    enabled,
  });
};

export const METODI_ACCESSO_QUERY_KEY = ['authProvidersAdmin'] as const;

/** Tutti i metodi di accesso, compresi i disattivati: solo per la gestione del Superadmin. */
export const useFetchAuthProvidersAdmin = (enabled = true) => {
  return useQuery({
    queryKey: METODI_ACCESSO_QUERY_KEY,
    queryFn: () => ServerCall.get<AuthProviderAdminDTO[]>('/auth-providers/admin'),
    enabled,
  });
};

export const useFetchHubNewsAdmin = (enabled = true) => {
  return useQuery({
    queryKey: HUB_QUERY_KEYS.newsAdmin,
    queryFn: () => ServerCall.get<HubNewsAdminDTO[]>('/hub-news/admin'),
    enabled,
  });
};

export const useFetchAllGDO = () => {
  return useQuery({
    queryKey: ["get_all_gdo"],
    queryFn: async () => {
      const response = await ServerCall.get<GDOResponseDTO[]>("/get_all_gdo");
      return response;
    }
  });
};


export const useFetchAllAccount = () => {
  return useQuery({
    queryKey: ["get_all_account"],
    queryFn: () => ServerCall.get<{
      id: string;
      email: string;
      tipo: string;
      nome: string;
      cognome: string;
      photo: string;
    }[]>("/get_all_account"),
  });
}

export const useFetchAllCombinazioniDesign = (guidIdTemplate: string) => {
  return useQuery({
    queryKey: ['combinazioni', guidIdTemplate],
    queryFn: async () => {
      const response = await ServerCall.put<DESIGN_KIT[]>('/getAllCombinazioniDesignByIdTemplate', { guidIdTemplate });
      console.log(response);
      return response;
    },
    enabled: !!guidIdTemplate,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
  });
};

export const useFetchTemplateCombinazioni = () => {
  return useQuery({
    queryKey: ['templateCombinazioni'],
    queryFn: () => ServerCall.get<{
      guidId: string;
      titolo: string;
      filtro: any[];
      declinazioni: any[];
      tipiDiExportInKit: any[];
      quantita: number;
      quantitaKit: number;
      codiceFormato: string;
      tipo: string;
    }[]>('/get_all_template_combinazioni_design'),
    refetchOnWindowFocus: true,
    refetchOnMount: true,
  });
};

export const useFetchFormati = () => {
  return useQuery({
    queryKey: ["tipiFormati"],
    queryFn: () => ServerCall.get<FormatiResponseDTO[]>("/get_all_formati"),
  });
};

export const useFetchTipiExport = () => {
  return useQuery({
    queryKey: ["tipiExport"],
    queryFn: () => ServerCall.get<TipiDiExportResponseDTO[]>("/get_all_tipi_export"),
  });
};
export const useFetchTipiExportPOP = () => {
  return useQuery({
    // Sotto-chiave di ["tipiExport"]: endpoint diverso, ma invalidare ["tipiExport"] aggiorna entrambi
    queryKey: ["tipiExport", "POP"],
    queryFn: () => ServerCall.get<TipiDiExportResponseDTO[]>("/get_all_tipi_export_POP"),
  });
};

export const useFetchFilesMetadataFields = () => {
  return useQuery({
    queryKey: ["filesMetadataFields"],
    queryFn: async (): Promise<string[]> => {
      const response = await ServerCall.get<{ success: boolean; data: string[]; timestamp: string; }>("/external/files/metadata-fields");
      return response.data;
    }
  });
};

export const useFetchRefsFieldValues = (field: string, template_id?: string[], enabled: boolean = true) => {
  return useQuery({
    queryKey: ["refsFieldValues", field, template_id],
    queryFn: async (): Promise<string[]> => {
      const response = await ServerCall.post<{ success: boolean; data: { field: string; values: string[] }; timestamp: string; }>("/external/refs/field-values", {
        field,
        template_id
      });
      return response.data.values;
    },
    enabled: enabled && !!field // Solo se field è definito e enabled è true
  });
};

export const useFetchFilesFieldValues = (field: string, enabled: boolean = true) => {
  return useQuery({
    queryKey: ["filesFieldValues", field],
    queryFn: async (): Promise<string[]> => {
      const response = await ServerCall.post<{ success: boolean; data: { field: string; values: string[] }; timestamp: string; }>("/external/files/field-values", {
        field
      });
      return response.data.values;
    },
    enabled: enabled && !!field // Solo se field è definito e enabled è true
  });
};

export const useFetchLavorazioni = () => {
  return useQuery({
    queryKey: ["lavorazioni"],
    queryFn: async () => {
      const result = await ServerCall.get<PromoResponseDTO[]>("/promo");
      return result;
    },
    staleTime: 1000 * 60 * 5,
  });
};

export const useFetchLavorazioniInCorso = () => {
  return useQuery({
    queryKey: ["lavorazioniInCorso"],
    queryFn: async () => {
      const result = await ServerCall.get<PromoResponseDTO[]>("/promo/in-corso");
      return result;
    },
    staleTime: 1000 * 60 * 5,
  });
};

export const useFetchStoricoLavorazioni = () => {
  return useQuery({
    queryKey: ["storicoLavorazioni"],
    queryFn: async () => {
      const result = await ServerCall.get<PromoResponseDTO[]>("/promo/storico");
      return result;
    },
    staleTime: 1000 * 60 * 5,
  });
};

export const useFetchKitRuntimeFilesPaginated = (params: {
  id: string;
  page?: number;
  pageSize?: number;
  search?: string;
  searchProperty?: string;
}) => {
  return useQuery({
    queryKey: ['kitRuntimeFilesPaginated', params.id, params.page, params.pageSize, params.search, params.searchProperty],
    queryFn: async () => {
      const queryParams = new URLSearchParams();
      queryParams.append('id', params.id);
      if (params.page) queryParams.append('page', params.page.toString());
      if (params.pageSize) queryParams.append('pageSize', params.pageSize.toString());
      if (params.search) queryParams.append('search', params.search);
      if (params.searchProperty) queryParams.append('searchProperty', params.searchProperty);

      const response = await ServerCall.get<{
        files: FileItemKit[];
        totalItems: number;
        currentPage: number;
        totalPages: number;
        pageSize: number;
        stats: {
          totalFiles: number;
          inRevisionCount: number;
          filesWithMetaCount: number;
          duplicateCount: number;
        };
      }>(`/getKitRunTimeFilesPaginated?${queryParams.toString()}`);
      return response;
    },
    enabled: !!params.id,
    staleTime: 1000 * 60 * 2,
  });
};

export const useFetchCombinazioneDesignById = (id: string) => {
  return useQuery({
    queryKey: ['combinazioneDesign', id],
    queryFn: async () => {
      const result = await ServerCall.get<DESIGN_KIT>(
        `/getCombinazioneDesignById/${id}`
      );
      return result;
    },
    enabled: !!id,
  });
};

export const useFetchAllCombinazioneForGDO = () => {
  return useQuery({
    queryKey: ["combinazioniDisponibili"],
    queryFn: () => ServerCall.get<{
      id: string;
      sigla_combinazione: string;
      stato_combinazione: string;
      id_canale: string;
      id_area?: string;
      nome_canale?: string;
      nome_area?: string;
      codice_canale?: string;
      codice_area?: string;
    }[]>("/all_combinazion_for_gdo"),
  });
};

export const useFetchPuntiVenditaFromIdGDO = () => {
  return useQuery({
    queryKey: ["dataPuntiVendita"],
    queryFn: () => ServerCall.get<PuntoVenditaResponseDTO[]>("/getAllPVFromIdGDO"),
  });
};

/**
 * Punti vendita di una GDO, per il modulo di un nuovo utente. Superadmin e Agenzia ricevono quelli
 * della GDO indicata; per gli altri il server risponde con la GDO della sessione.
 */
export const useFetchPuntiVenditaDellaGdo = (idGdo: string, enabled = true) => {
  return useQuery({
    queryKey: ["dataPuntiVendita", "gdo", idGdo],
    queryFn: () => ServerCall.get<PuntoVenditaResponseDTO[]>(
      idGdo ? `/getAllPV?IdGDO=${encodeURIComponent(idGdo)}` : "/getAllPV"
    ),
    enabled,
  });
};

export const useFetchVolantiniAttiviPuntoVendita = (idPv: string) => {
  return useQuery({
    queryKey: ["volantiniAttiviPuntoVendita", idPv],
    queryFn: () => ServerCall.get<VolantinoAttivoDTO[]>(`/punti-vendita/${idPv}/volantini-attivi`),
    enabled: !!idPv,
  });
};

/* Consultazione dei punti vendita (contratti in lib/puntiVendita). */

export const useFetchPuntiVenditaConsultazione = () =>
  useQuery({
    queryKey: ["puntiVendita", "consultazione"],
    queryFn: () => ServerCall.get<PuntoVenditaConsultazione[]>("/punti-vendita"),
  });

/** Punti vendita per insegna oggi e nei volantini di ogni anno, per le infografiche dell'elenco. */
export const useFetchReteInsegne = () =>
  useQuery({
    queryKey: ["puntiVendita", "rete", "insegne"],
    queryFn: () => ServerCall.get<ReteInsegne>("/punti-vendita/rete/insegne"),
  });

/* Gestione dei punti vendita: "gdo.gestisci_punti_vendita" */

/** Problemi dei dati dell'anagrafica (coordinate, codici, righe da revisionare, storia, dispositivi). */
export const useFetchQualitaPuntiVendita = () =>
  useQuery({
    queryKey: ["puntiVendita", "gestione", "qualita"],
    queryFn: () => ServerCall.get<QualitaPuntiVendita>("/punti-vendita/gestione/qualita"),
  });

/** Righe delle liste dei volantini che non corrispondono a nessun punto vendita, paginate dal server. */
export const useFetchRigheNonAbbinate = (pagina: number, dimensione: number) =>
  useQuery({
    queryKey: ["puntiVendita", "gestione", "righe-non-abbinate", pagina, dimensione],
    queryFn: () =>
      ServerCall.get<PaginaRigheNonAbbinate>(
        `/punti-vendita/gestione/righe-non-abbinate?${new URLSearchParams({ pagina: String(pagina), dimensione: String(dimensione) })}`
      ),
    // Cambiando pagina restano le righe precedenti finché arrivano le nuove
    placeholderData: (precedenti) => precedenti,
  });

/** I volantini in cui compare una riga non abbinata, dal più recente: si chiedono solo quando servono. */
export const useFetchVolantiniRigaNonAbbinata = (chiave: string | null) =>
  useQuery({
    queryKey: ["puntiVendita", "gestione", "righe-non-abbinate", "volantini", chiave],
    queryFn: () =>
      ServerCall.get<VolantiniRigaNonAbbinata>(
        `/punti-vendita/gestione/righe-non-abbinate/volantini?${new URLSearchParams({ chiave: chiave ?? "" })}`
      ),
    enabled: chiave !== null,
  });

/** Le righe collegate a mano, le schede di quei PV e i conteggi della gestione vanno riletti. */
const invalidaDopoCollegamento = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: ["puntiVendita", "gestione"] });
  queryClient.invalidateQueries({ queryKey: ["puntiVendita", "storia"] });
  queryClient.invalidateQueries({ queryKey: ["puntiVendita", "consultazione"] });
  queryClient.invalidateQueries({ queryKey: ["puntiVendita", "rete"] });
};

/** I collegamenti fatti a mano fra righe dei volantini e punti vendita, dal più recente. */
export const useFetchCollegamentiManuali = (pagina: number, dimensione: number, abilitata = true) =>
  useQuery({
    queryKey: ["puntiVendita", "gestione", "collegamenti-manuali", pagina, dimensione],
    queryFn: () =>
      ServerCall.get<PaginaCollegamentiManuali>(
        `/punti-vendita/gestione/collegamenti-manuali?${new URLSearchParams({ pagina: String(pagina), dimensione: String(dimensione) })}`
      ),
    placeholderData: (precedenti) => precedenti,
    enabled: abilitata,
  });

/** Collega le righe di un gruppo non abbinato a un punto vendita della GDO. */
export const useCollegaRigaNonAbbinata = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (richiesta: RichiestaCollegamento) =>
      ServerCall.post<EsitoCollegamento>("/punti-vendita/gestione/righe-non-abbinate/collega", richiesta),
    onSuccess: () => invalidaDopoCollegamento(queryClient),
  });
};

/** Annulla un collegamento fatto a mano: le sue righe tornano all'abbinamento automatico. */
export const useScollegaCollegamentoManuale = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (idCollegamento: string) =>
      ServerCall.delete<EsitoScollegamento>(`/punti-vendita/gestione/collegamenti-manuali/${encodeURIComponent(idCollegamento)}`),
    onSuccess: () => invalidaDopoCollegamento(queryClient),
  });
};

/** La verifica dei collegamenti fra righe dei volantini e punti vendita, filtrata per esito e tipo. */
export const useFetchVerificaCollegamenti = (filtri: { esito: EsitoVerifica | null; tipo: TipoCollegamento | null; pagina: number; dimensione: number }) =>
  useQuery({
    queryKey: ["puntiVendita", "gestione", "verifica-collegamenti", filtri.esito, filtri.tipo, filtri.pagina, filtri.dimensione],
    queryFn: () => {
      const parametri = new URLSearchParams({ pagina: String(filtri.pagina), dimensione: String(filtri.dimensione) });
      if (filtri.esito) parametri.set("esito", filtri.esito);
      if (filtri.tipo) parametri.set("tipo", filtri.tipo);
      return ServerCall.get<PaginaVerificaCollegamenti>(`/punti-vendita/gestione/verifica-collegamenti?${parametri}`);
    },
    placeholderData: (precedenti) => precedenti,
  });

/** Cambia il punto vendita di un gruppo di righe collegato: diventa un collegamento fatto a mano. */
export const useCambiaCollegamento = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (richiesta: RichiestaCambioCollegamento) =>
      ServerCall.put<EsitoCollegamento>("/punti-vendita/gestione/collegamenti/cambia", richiesta),
    onSuccess: () => invalidaDopoCollegamento(queryClient),
  });
};

/** La posizione di una riga stampata corretta a mano, con le coordinate di Google Maps. */
export const useCorreggiPosizioneRiga = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (correzione: CorrezionePosizione) => ServerCall.put<PosizioneRiga>("/punti-vendita/gestione/posizioni-righe", correzione),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["puntiVendita", "gestione"] }),
  });
};

/**
 * Il punto vendita della gestione: parte da quello del loader e si rilegge dopo una modifica
 * (la chiave sta sotto "dataPuntiVendita", che l'elenco invalida a ogni salvataggio).
 */
export const useFetchPuntoVenditaGestione = (iniziale: PuntoVenditaResponseDTO) =>
  useQuery({
    queryKey: ["dataPuntiVendita", "gestione", iniziale.id],
    queryFn: () => ServerCall.get<PuntoVenditaResponseDTO>(`/get_pv_by_id?idPv=${encodeURIComponent(iniziale.id)}`),
    initialData: iniziale,
    staleTime: 60_000,
  });

export const useFetchPuntoVenditaConsultazione = (idPv: string) =>
  useQuery({
    queryKey: ["puntiVendita", "consultazione", idPv],
    queryFn: () => ServerCall.get<PuntoVenditaConsultazione>(`/punti-vendita/${encodeURIComponent(idPv)}`),
    enabled: !!idPv,
  });

export const useFetchStoriaPuntoVendita = (idPv: string) =>
  useQuery({
    queryKey: ["puntiVendita", "storia", idPv],
    queryFn: () => ServerCall.get<StoriaPuntoVendita>(`/punti-vendita/${encodeURIComponent(idPv)}/storia`),
    enabled: !!idPv,
  });

export const useFetchRettificheVolantini = (idPv: string) =>
  useQuery({
    queryKey: ["puntiVendita", "rettifiche-volantini", idPv],
    queryFn: () => ServerCall.get<RettificaVolantinoPuntoVendita[]>(`/punti-vendita/${encodeURIComponent(idPv)}/storia/rettifiche-volantini`),
    enabled: !!idPv,
  });

export const useSalvaRettificaVolantino = (idPv: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ idKit, rettifica }: { idKit: string; rettifica: TipoRettificaVolantino | null }) =>
      ServerCall.put<{ rettifica: TipoRettificaVolantino | null }>(
        `/punti-vendita/${encodeURIComponent(idPv)}/storia/volantini/${encodeURIComponent(idKit)}/rettifica`,
        { rettifica },
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["puntiVendita"] }),
        queryClient.invalidateQueries({ queryKey: ["volantiniAttiviPuntoVendita", idPv] }),
      ]);
    },
  });
};

/** Volantini della storia del punto vendita, dal più recente, paginati dal server. */
export const useFetchVolantiniStoriaPuntoVendita = (idPv: string, pagina: number, dimensione: number) =>
  useQuery({
    queryKey: ["puntiVendita", "storia", idPv, "volantini", pagina, dimensione],
    queryFn: () =>
      ServerCall.get<PaginaVolantiniStoria>(
        `/punti-vendita/${encodeURIComponent(idPv)}/storia/volantini?${new URLSearchParams({ pagina: String(pagina), dimensione: String(dimensione) })}`
      ),
    enabled: !!idPv,
    // Cambiando pagina restano i volantini precedenti finché arrivano i nuovi, mai quelli di un altro punto vendita
    placeholderData: (precedenti, queryPrecedente) => (queryPrecedente?.queryKey[2] === idPv ? precedenti : undefined),
  });

/** Numeri, timeline dei volantini e infografiche della scheda del punto vendita. */
export const useFetchAnalisiPuntoVendita = (idPv: string, periodo: PeriodoAnalisi | null = null) =>
  useQuery({
    queryKey: ["puntiVendita", "analisi", idPv, periodo?.dal ?? null, periodo?.al ?? null],
    queryFn: () => {
      const parametri = new URLSearchParams();
      if (periodo?.dal) parametri.set("dal", periodo.dal);
      if (periodo?.al) parametri.set("al", periodo.al);
      const query = parametri.toString();
      return ServerCall.get<AnalisiPuntoVendita>(`/punti-vendita/${encodeURIComponent(idPv)}/analisi${query ? `?${query}` : ""}`);
    },
    enabled: !!idPv,
    // Cambiando periodo la scheda resta com'era finché arrivano i numeri nuovi; un altro PV parte da zero
    placeholderData: (precedenti, queryPrecedente) => (queryPrecedente?.queryKey[2] === idPv ? precedenti : undefined),
  });

/** Un volantino della storia del punto vendita: pagine, box, numeri e riga stampata del punto vendita. */
export const useFetchVolantinoPuntoVendita = (idPv: string, idKit: string) =>
  useQuery({
    queryKey: ["puntiVendita", "volantino", idPv, idKit],
    queryFn: () =>
      ServerCall.get<DettaglioVolantinoPv>(`/punti-vendita/${encodeURIComponent(idPv)}/volantini/${encodeURIComponent(idKit)}`),
    enabled: !!idPv && !!idKit,
  });

/** Una referenza nei volantini del punto vendita, per la chiave di ProdottoRicorrente o ReferenzaSintesi. */
export const useFetchReferenzaPuntoVendita = (idPv: string, chiave: string) =>
  useQuery({
    queryKey: ["puntiVendita", "referenza", idPv, chiave],
    queryFn: () =>
      ServerCall.get<DettaglioReferenzaPv>(`/punti-vendita/${encodeURIComponent(idPv)}/referenze/${encodeURIComponent(chiave)}`),
    enabled: !!idPv && !!chiave,
  });

export const useFetchPromoPerTimeline = (idArea: string, idCanale: string) => {
  return useQuery({
    // Area e canale nella chiave: cambiandoli la timeline si ricarica invece di mostrare la precedente
    queryKey: ['promoPerTimeline', idArea, idCanale],
    queryFn: () => ServerCall.get<TimelinePromoItem[]>(`/getAllPromoForTimeline?idArea=${idArea}&idCanale=${idCanale}`),
    enabled: !!idArea && !!idCanale,
  });
}

export const useFetchAllRicette = () => {
  const size: number = 1000
  return useQuery({
    queryKey: ['ricette', size],
    queryFn: async () => {
      const response = await ServerCall.get<{ data: any[] }>("/get_all_ricette_by_promozioni_in_corso_and_pubblicate");
      return response.data;
    }
  });
};

export const useFetchAllPuntiVendita = (idGDO: string) => {
  return useQuery({
    queryKey: ['puntiVendita', idGDO],
    queryFn: () => ServerCall.get<PuntiVenditaAttributes[]>(`/getAllPV?IdGDO=${idGDO}`),
    enabled: !!idGDO,
  });
};

/* ---------- Avanzamento produzione (contratto in lib/produzione/avanzamento.ts) ---------- */

// I dati della lavorazione cambiano spesso: più freschi del predefinito di 5 minuti
export const STALE_PRODUZIONE = 60 * 1000;

/**
 * Promo in corso della GDO con lo stato dei loro kit (pagina Avanzamento produzione). Si aggiorna
 * da sola ogni minuto finché la pagina è aperta: è il tempo per cui il server tiene i kit non avviati.
 */
export const useFetchAvanzamentoProduzione = () =>
  useQuery({
    queryKey: ['produzione', 'avanzamento'],
    queryFn: () => ServerCall.get<AvanzamentoProduzione>('/produzione/avanzamento'),
    staleTime: STALE_PRODUZIONE,
    refetchInterval: STALE_PRODUZIONE,
  });

/**
 * Tipo per la risposta delle attività con nuovi campi categoria e priorità
 */
export interface AttivitaResponse {
  id: string;
  data_creazione: Date;
  assegnato_a_id: string;
  nome_assegnato: string;
  cognome_assegnato: string;
  tipo: TIPO_ATTIVITA;
  meta: any;
  categoria?: string;
  priorita?: string;
  photo: string;
  is_read: boolean;
  photo_privacy: string;
  expires_at?: Date;
  /** Per le attività su un kit: nome leggibile del kit e promozione, letti dal server. */
  kit_leggibile?: KitLeggibileAttivita;
}

/**
 * Opzioni per il fetch delle attività
 */
export interface FetchAttivitaOptions {
  limit?: number;
  offset?: number;
  categoria?: string;
  soloNonLette?: boolean;
}

/**
 * Risposta del conteggio notifiche non lette
 */
export interface AttivitaCountResponse {
  totale: number;
  per_categoria: Record<string, number>;
}

/**
 * Hook per recuperare le attività/notifiche dell'utente
 * Supporta:
 * - Cutoff temporale (utente vede solo notifiche create dopo la sua registrazione)
 * - Filtro per categoria
 * - Filtro solo non lette
 */
export const useFetchAttivita = (options?: FetchAttivitaOptions) => {
  return useQuery({
    queryKey: ['attivita', options?.categoria, options?.soloNonLette],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (options?.limit) params.append('limit', options.limit.toString());
      if (options?.offset) params.append('offset', options.offset.toString());
      if (options?.categoria) params.append('categoria', options.categoria);
      if (options?.soloNonLette) params.append('soloNonLette', 'true');

      const queryString = params.toString();
      const url = queryString ? `/get_attivita?${queryString}` : '/get_attivita';

      const response = await ServerCall.get<AttivitaResponse[]>(url);
      return response;
    }
  });
}

/**
 * Hook per recuperare il conteggio delle notifiche non lette
 * Rispetta il cutoff temporale dell'utente
 */
export const useFetchAttivitaCount = () => {
  return useQuery({
    queryKey: ['attivita-count'],
    queryFn: async () => {
      const response = await ServerCall.get<AttivitaCountResponse>("/get_attivita_count");
      return response;
    },
    refetchInterval: 60000, // Ricarica ogni minuto
  });
}

export const useContestoPerNuovaLavorazione = () => {
  return useQuery({
    queryKey: ["contesto-per-nuova-promozione"],
    queryFn: async () => {
      const response = await ServerCall.get<any[]>("/promo/contesto");
      return response;
    },
    staleTime: 5 * 60 * 1000, // 5 minuti
  });
}

// Hook per le statistiche API aggregate
export const useFetchStatisticheApiAggregate = () => {
  return useQuery({
    queryKey: ['statistiche-api-aggregate'],
    queryFn: () => ServerCall.get<{
      totale_richieste: number;
      richieste_riuscite: number;
      richieste_fallite: number;
      tempo_medio_risposta_ms: number;
      richieste_oggi: number;
      crescita_settimanale_percentuale: number;
      endpoint_piu_utilizzati: Array<{
        endpoint: string;
        richieste: number;
        tempo_medio_ms: number;
      }>;
      attivita_recente: Array<{
        orario: string;
        endpoint: string;
        stato: 'success' | 'error';
        tempo_risposta_ms: number;
      }>;
      statistiche_per_endpoint: Array<{
        endpoint: string;
        metodo: string;
        totale_richieste: number;
        richieste_riuscite: number;
        richieste_fallite: number;
        tempo_medio_ms: number;
        tempo_minimo_ms: number;
        tempo_massimo_ms: number;
        ultima_richiesta: Date;
      }>;
      statistiche_per_ruolo: Array<{
        ruolo: string;
        totale_richieste: number;
        richieste_riuscite: number;
        richieste_fallite: number;
        tempo_medio_ms: number;
      }>;
      statistiche_temporali: {
        ultimo_giorno: {
          richieste_totali: number;
          richieste_riuscite: number;
          richieste_fallite: number;
          tempo_medio_ms: number;
        };
        ultima_settimana: {
          richieste_totali: number;
          richieste_riuscite: number;
          richieste_fallite: number;
          tempo_medio_ms: number;
        };
        ultimo_mese: {
          richieste_totali: number;
          richieste_riuscite: number;
          richieste_fallite: number;
          tempo_medio_ms: number;
        };
      };
    }>("/external/statistiche/aggregate"),
    refetchInterval: 30000, // Refresh ogni 30 secondi
    staleTime: 10000, // Considera i dati obsoleti dopo 10 secondi
  });
}

// Hook per le statistiche API dettagliate con filtri
export const useFetchStatisticheApiDettagli = (filtri?: {
  endpoint?: string;
  metodo?: string;
  codice_risposta?: number;
  ruolo_utente?: string;
  data_da?: Date;
  data_a?: Date;
  limite?: number;
  offset?: number;
  ordina_per?: 'timestamp_richiesta' | 'tempo_risposta_ms' | 'codice_risposta';
  direzione_ordine?: 'ASC' | 'DESC';
}) => {
  return useQuery({
    queryKey: ['statistiche-api-dettagli', filtri],
    queryFn: async () => {
      const params = new URLSearchParams();

      if (filtri?.endpoint) params.append('endpoint', filtri.endpoint);
      if (filtri?.metodo) params.append('metodo', filtri.metodo);
      if (filtri?.codice_risposta) params.append('codice_risposta', filtri.codice_risposta.toString());
      if (filtri?.ruolo_utente) params.append('ruolo_utente', filtri.ruolo_utente);
      if (filtri?.data_da) params.append('data_da', filtri.data_da.toISOString());
      if (filtri?.data_a) params.append('data_a', filtri.data_a.toISOString());
      if (filtri?.limite) params.append('limite', filtri.limite.toString());
      if (filtri?.offset) params.append('offset', filtri.offset.toString());
      if (filtri?.ordina_per) params.append('ordina_per', filtri.ordina_per);
      if (filtri?.direzione_ordine) params.append('direzione_ordine', filtri.direzione_ordine);

      const response = await ServerCall.get<{
        statistiche: Array<{
          id: string;
          endpoint: string;
          metodo: string;
          codice_risposta: number;
          tempo_risposta_ms: number;
          dimensione_risposta_bytes: number;
          ip_richiedente: string;
          user_agent?: string;
          ruolo_utente?: string;
          api_key_utilizzata?: string;
          parametri_richiesta?: string;
          timestamp_richiesta: string;
          timestamp_risposta: string;
          errore?: string;
          stack_trace?: string;
        }>;
        total_count: number;
        pagination: {
          page: number;
          page_size: number;
          total_pages: number;
        };
      }>(`/external/statistiche/dettagli?${params.toString()}`);
      return response;
    },
    enabled: !!filtri,
    staleTime: 10000,
  });
}

// ============================================
// Dispositivi Punto Vendita Hooks
// ============================================

export const useFetchDisplayContextsByPuntoVendita = (idPuntoVendita: string) => {
  return useQuery({
    queryKey: ['display-contexts-pv', idPuntoVendita],
    queryFn: () => ServerCall.get<DisplayContextResponseDTO[]>(
      `/display-contexts/pv/${idPuntoVendita}`
    ),
    enabled: !!idPuntoVendita,
  });
};

export const useFetchDispositiviPuntoVendita = (idPuntoVendita: string) => {
  return useQuery({
    queryKey: ['dispositivi-pv', idPuntoVendita],
    queryFn: () => ServerCall.get<DispositivoPuntoVenditaResponseDTO[]>(
      `/dispositivi?idPuntoVendita=${idPuntoVendita}`
    ),
    enabled: !!idPuntoVendita,
    refetchInterval: 30000, // Refresh ogni 30 secondi per status online/offline
  });
};

export const useFetchAvvisoManutenzione = () => {
  return useQuery({
    queryKey: ['avviso-manutenzione'],
    queryFn: () => ServerCall.get<AvvisoManutenzione | null>("/avviso-manutenzione"),
    staleTime: 0,
  });
};

export const useFetchRegoleMenabo = () =>
  useQuery({
    queryKey: ['regole-menabo'],
    queryFn: () => ServerCall.get<RegoleMenabo | null>("/regole-menabo"),
    staleTime: 1000 * 60 * 5,
  });

export const useSaveRegoleMenabo = () =>
  useMutation({
    mutationFn: (regole: RegoleMenabo) => ServerCall.post("/regole-menabo", regole),
  });

export const useDeleteRegoleMenabo = () =>
  useMutation({
    mutationFn: () => ServerCall.delete("/regole-menabo"),
  });

// Funzioni opzionali (momenti, menabò) della GDO operativa dell'utente
export const useFetchFunzionalita = () =>
  useQuery({
    queryKey: ['funzionalita'],
    queryFn: () => ServerCall.get<Funzionalita>("/funzionalita"),
    staleTime: 1000 * 60 * 5,
  });

export const useSaveFunzionalita = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (funzionalita: Funzionalita) => ServerCall.put<Funzionalita>("/funzionalita", funzionalita),
    onSuccess: (salvate) => queryClient.setQueryData(['funzionalita'], salvate),
  });
};

export const useFetchMenaboLayout = (idPromo: string | undefined) =>
  useQuery({
    queryKey: ['menabo-layout', idPromo],
    queryFn: () => ServerCall.get<MenaboLayoutSalvato | null>(`/promo/${idPromo}/menabo-layout`),
    enabled: !!idPromo,
    staleTime: 1000 * 60 * 5,
  });

export const useSaveMenaboLayout = (idPromo: string | undefined) =>
  useMutation({
    mutationFn: (payload: SaveMenaboLayoutRequest) =>
      ServerCall.put<MenaboLayoutSalvato>(`/promo/${idPromo}/menabo-layout`, payload),
  });

// ── Audit Log ──

export interface AuditLogFilters {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  eventType?: string;
  severity?: string;
  userId?: string;
  dateFrom?: string;
  dateTo?: string;
  result?: string;
  searchTerm?: string;
  resource?: string;
}

export const useFetchAuditLogs = (filters: AuditLogFilters) => {
  return useQuery({
    queryKey: ['audit-logs', filters],
    queryFn: async (): Promise<AuditLogPaginatedResponse> => {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== undefined && value !== '' && value !== null) {
          params.append(key, String(value));
        }
      });
      const result = await ServerCall.get<AuditLogPaginatedResponse>(
        `/audit-log?${params.toString()}`
      );
      return result;
    },
    staleTime: 1000 * 30, // 30 secondi
  });
};

export const useFetchAuditSummary = (dateFrom?: string, dateTo?: string) => {
  return useQuery({
    queryKey: ['audit-summary', dateFrom, dateTo],
    queryFn: async (): Promise<AuditLogSummary> => {
      const params = new URLSearchParams();
      if (dateFrom) params.append('dateFrom', dateFrom);
      if (dateTo) params.append('dateTo', dateTo);
      const qs = params.toString();
      const result = await ServerCall.get<AuditLogSummary>(
        `/audit-log/summary${qs ? `?${qs}` : ''}`
      );
      return result;
    },
    staleTime: 1000 * 30,
  });
};

export const useFetchAuditEventTypes = () => {
  return useQuery({
    queryKey: ['audit-event-types'],
    queryFn: () => ServerCall.get<{ value: string; label: string }[]>("/audit-log/event-types"),
    staleTime: Infinity,
  });
};

export const useFetchAuditSeverities = () => {
  return useQuery({
    queryKey: ['audit-severities'],
    queryFn: () => ServerCall.get<{ value: string; label: string }[]>("/audit-log/categories"),
    staleTime: Infinity,
  });
};

export const useFetchReportOptions = () =>
  useQuery<ReportOptionDTO[]>({
    queryKey: ['tracciati', 'report-options'],
    queryFn: () => ServerCall.get<ReportOptionDTO[]>('/scoreboard/report-options'),
    staleTime: 5 * 60 * 1000,
  });

export const useCalcolaQueryDaOpzione = () =>
  useMutation({
    mutationFn: (optionId: string) =>
      ServerCall.post<TracciatoQueryResult>('/scoreboard/opzione', { optionId }),
  });

export const useFetchDatoPerMenabo = (idPromo: string | undefined) =>
  useQuery({
    queryKey: ['datoPerMenabo', idPromo],
    queryFn: () => ServerCall.get<MenaboRisultato>(`/promo/menabo?idPromo=${idPromo}`),
    enabled: !!idPromo,
    staleTime: 1000 * 60 * 5,
  });
