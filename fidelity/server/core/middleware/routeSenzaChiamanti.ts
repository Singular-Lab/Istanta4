/**
 * Route senza chiamanti noti, marcate con il middleware routeDeprecata (T8, 2026-10-29).
 *
 * L'inventario delle route (frontend, plugin, Istanta, IdP, documentazione pubblica, infrastruttura)
 * non ha trovato nessuno che le chiami. Prima di toglierle si osserva per 30 giorni se qualcuno
 * le usa davvero: ogni chiamata autenticata incrementa api_route_senza_chiamanti_total{method,route}
 * e scrive un avviso nel log (al massimo uno ogni 15 minuti per route).
 *
 * Dopo il {@link RIMUOVIBILI_DAL}: le route con contatore a zero si rimuovono (route, gestore, metodi
 * del servizio usati solo da lei e la voce qui sotto); quelle chiamate vanno capite prima di decidere.
 * Una route marcata dopo il primo inventario ha la sua data (`marcataIl`) e si toglie 30 giorni dopo
 * quella ({@link rimuovibileDal}).
 *
 * Non marcare le route chiamate da altri sistemi anche se l'inventario non ne trova traccia
 * (Istanta, plugin /api/external/*, /api/auth/ephemeral/*, IdP, display, /health, /metrics): il
 * loro nome e' un contratto. Il censimento in __tests__/routeSenzaChiamanti.test.ts
 * confronta questo elenco con le route che montano davvero il middleware.
 */

export type MetodoHttp = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RouteSenzaChiamanti {
  metodo: MetodoHttp;
  /** Pattern completo, come lo registra Express: base del controller + percorso della route. */
  percorso: string;
  motivo: string;
  /** Per le route marcate dopo il primo inventario: da quando si osserva (YYYY-MM-DD). */
  marcataIl?: string;
}

export const MARCATE_IL = '2026-10-29';
export const RIMUOVIBILI_DAL = '2026-11-28';

/** Una route marcata dopo il primo inventario si osserva anche lei per 30 giorni. */
const GIORNI_DI_OSSERVAZIONE = 30;

const LEGACY = 'Nessun chiamante nel frontend, nel plugin, nei sistemi esterni o nella documentazione pubblica (inventario T8)';
const INDIRETTA = 'L\'unico chiamante (hook o loader del frontend mai usato) e\' stato rimosso in T8';

export const ROUTE_SENZA_CHIAMANTI: readonly RouteSenzaChiamanti[] = [
  // ─── Legacy: nessun chiamante trovato ───────────────────────────────────────
  { metodo: 'PUT', percorso: '/api/mark_as_unread', motivo: LEGACY },
  { metodo: 'POST', percorso: '/api/saveConfig', motivo: LEGACY },
  { metodo: 'POST', percorso: '/api/saveDashBoardConfig', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getDashBoardConfig', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getPluginRegistry', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getAllKitDesignNoManuale', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/display-contexts/:id', motivo: LEGACY },
  { metodo: 'POST', percorso: '/api/auth/ephemeral/revoke', motivo: LEGACY },
  { metodo: 'PUT', percorso: '/api/get_all_files_documentale', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getProprietaMetaFilesRuntime', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getContenutoDigitali', motivo: LEGACY },
  { metodo: 'POST', percorso: '/api/downloadPromoZip', motivo: LEGACY },
  { metodo: 'PUT', percorso: '/api/genera_ricetta_corta', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/get_all_ricette', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getGDOById/:id', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getGDOByUtenteId', motivo: LEGACY },
  { metodo: 'PUT', percorso: '/api/salvaGestionePagineSingular', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getCombinazioniDaIstanta/:id', motivo: LEGACY },
  { metodo: 'PUT', percorso: '/api/avvioRevisioneKitManuale', motivo: LEGACY },
  { metodo: 'PUT', percorso: '/api/riportaInLavorazione', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/get_all_kit_runtime_by_promo/:idPromo', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/log/list', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/log/audit', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/log/history', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/log/view/:filename', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/log/stats', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/log/search', motivo: LEGACY },
  { metodo: 'DELETE', percorso: '/api/log/clear/:filename', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/log/latest', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/promo/dashboard', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/promo/nome/:nomePromo', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getAllPVFromIdGDO_paginated', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/dispositivo/:id', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/resolveImmaginiGruppo', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getReferenzaById', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getDatiPerWebPliantDisponibili', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/getTipoExportById/:id', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/tracciati', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/tracciati/confronto/contesto', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/tracciati/confronto/reports', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/tracciati/confronto/reports/:id', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/check-user', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/prendiIVolantiniCaricatiDaDB', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/tuttiIWorkspaceDaGDO', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/webhooks/:webhookId', motivo: LEGACY },
  { metodo: 'POST', percorso: '/api/webhooks/scatena-evento', motivo: LEGACY },
  { metodo: 'GET', percorso: '/api/whatsapp/campaigns/:bulkId/status', motivo: LEGACY },

  // ─── Morte indirettamente: chiamate solo da codice del frontend rimosso in T8 ─
  { metodo: 'GET', percorso: '/api/getGestionePagineSingular', motivo: `${INDIRETTA}: funzioneCaricamentoGestionePagineSingular` },
  { metodo: 'GET', percorso: '/api/display-contexts/gdo/:id_gdo', motivo: `${INDIRETTA}: useFetchDisplayContextsByGDO` },
  { metodo: 'GET', percorso: '/api/external/filter-templates/by-endpoint-type/:endpointType', motivo: `${INDIRETTA}: useFetchFilterTemplates (solo sessione, non e' un'API del plugin)` },
  { metodo: 'POST', percorso: '/api/external/filter-templates/validate-slug', motivo: `${INDIRETTA}: useValidateFilterTemplateSlug (solo sessione, non e' un'API del plugin)` },
  { metodo: 'GET', percorso: '/api/get_kit_runtime_by_promo/:idPromo', motivo: `${INDIRETTA}: useFetchKitRuntimeByPromo` },
  { metodo: 'GET', percorso: '/api/promo/filtered', motivo: `${INDIRETTA}: useFetchPromoFiltered` },
  { metodo: 'POST', percorso: '/api/scoreboard/multi-promo', motivo: `${INDIRETTA}: useCalcolaMultiPromoScoreboard` },
  { metodo: 'POST', percorso: '/api/scoreboard/query', motivo: `${INDIRETTA}: useCalcolaQueryScoreboard` },
  { metodo: 'GET', percorso: '/api/get_all_utenti', motivo: `${INDIRETTA}: useFetchAllUtenti` },

  // ─── Rimasta senza chiamanti: risposta 501, unione tolta dal frontend in T8 ─────
  { metodo: 'POST', percorso: '/api/mergeFiles', motivo: 'Risponde 501 (unione non implementata) e il confronto/unione dei file e\' stato tolto dal frontend in T8; il permesso file.merge resta nel catalogo' },

  // ─── Sostituita: lo stato delle lavorazioni e' passato ad Avanzamento produzione (L12) ─
  {
    metodo: 'GET',
    percorso: '/api/dashboard/volantini-in-lavorazione',
    motivo: 'La sezione "Volantini in lavorazione" della panoramica (Dashboard3, anche nella scheda Superadmin) e\' stata tolta: lo stato dei kit si segue in Avanzamento produzione (GET /api/produzione/avanzamento)',
    marcataIl: '2026-11-05',
  },
  // ─── Pagine di Visualizzazione passate alle API di consultazione (L3, /api/consultazione) ───
  {
    metodo: 'GET',
    percorso: '/api/dashboard/volantini-in-corso',
    motivo: 'Panoramica (anche nella scheda Superadmin) e dashboard Category leggono GET /api/consultazione/volantini?periodo=attivi',
    marcataIl: '2026-11-05',
  },
  {
    metodo: 'GET',
    percorso: '/api/dashboard/volantini-pubblicati-in-lavorazione',
    motivo: 'La sezione "Prossimi volantini" della panoramica legge GET /api/consultazione/volantini?periodo=prossimi',
    marcataIl: '2026-11-05',
  },
  {
    metodo: 'GET',
    percorso: '/api/dashboard/storico-volantini',
    motivo: 'Panoramica e Storico volantini leggono GET /api/consultazione/volantini?periodo=storico',
    marcataIl: '2026-11-05',
  },
  {
    metodo: 'GET',
    percorso: '/api/getAllFiles',
    motivo: 'Il dettaglio del volantino legge GET /api/consultazione/volantini/:idKit e scarica da GET /api/consultazione/file/:idFile',
    marcataIl: '2026-11-05',
  },
  {
    metodo: 'PUT',
    percorso: '/api/get_all_contenuti_digitali',
    motivo: 'Contenuti digitali legge GET /api/consultazione/contenuti-digitali e /contenuti-digitali/opzioni',
    marcataIl: '2026-11-05',
  },
  // ─── Viste Volantini e POP passate alle API di consultazione (L6): solo materiali pubblicati ───
  ...([
    ['GET', '/api/materiali/volantini', 'GET /api/consultazione/volantini'],
    ['GET', '/api/materiali/volantini/promozioni', 'GET /api/consultazione/volantini/promozioni'],
    ['GET', '/api/materiali/pop/promozioni', 'GET /api/consultazione/pop/promozioni'],
    ['GET', '/api/materiali/pop/promozioni/:idPromo/formati', 'GET /api/consultazione/pop/promozioni/:idPromo'],
    ['GET', '/api/materiali/pop/promozioni/:idPromo/file', 'GET /api/consultazione/pop/promozioni/:idPromo/file'],
    ['GET', '/api/materiali/pop/promozioni/:idPromo/file/opzioni', 'GET /api/consultazione/pop/promozioni/:idPromo/file/opzioni'],
    ['POST', '/api/materiali/pop/promozioni/:idPromo/zip/verifica', 'POST /api/consultazione/pop/promozioni/:idPromo/zip/verifica'],
    ['GET', '/api/materiali/pop/promozioni/:idPromo/zip', 'GET /api/consultazione/pop/promozioni/:idPromo/zip'],
    ['POST', '/api/materiali/pop/promozioni/:idPromo/zip', 'POST /api/consultazione/pop/promozioni/:idPromo/zip'],
  ] as const).map(([metodo, percorso, sostituta]): RouteSenzaChiamanti => ({
    metodo,
    percorso,
    motivo: `Le viste Volantini e POP leggono ${sostituta}`,
    marcataIl: '2026-11-06',
  })),
  // ─── Editor dei workspace WebPliant dismesso: i workspace si consultano e basta ───
  ...([
    ['GET', '/api/getIdsWorkspace'],
    ['PUT', '/api/getDataValiditaPerCarosello'],
    ['GET', '/api/get_field_options_filtri'],
    ['PUT', '/api/getCampiDaRaggruppamento'],
  ] as const).map(([metodo, percorso]): RouteSenzaChiamanti => ({
    metodo,
    percorso,
    motivo: 'La chiamava solo l\'editor dei workspace WebPliant, che non si apre piu\': i workspace sono in sola lettura',
    marcataIl: '2026-12-31',
  })),
];

/** Da quando la route si osserva: la sua data, o quella del primo inventario. */
export function marcataIl(route: Pick<RouteSenzaChiamanti, 'marcataIl'>): string {
  return route.marcataIl ?? MARCATE_IL;
}

/** Da quando la route si può togliere, se nessuno l'ha chiamata: 30 giorni dopo la marcatura. */
export function rimuovibileDal(route: Pick<RouteSenzaChiamanti, 'marcataIl'>): string {
  if (!route.marcataIl) return RIMUOVIBILI_DAL;
  const giorno = new Date(`${route.marcataIl}T00:00:00Z`);
  giorno.setUTCDate(giorno.getUTCDate() + GIORNI_DI_OSSERVAZIONE);
  return giorno.toISOString().slice(0, 10);
}

/** Chiave "METODO /pattern", la stessa che usa il middleware. */
export function chiaveRoute(metodo: string, percorso: string): string {
  return `${metodo.toUpperCase()} ${percorso}`;
}
