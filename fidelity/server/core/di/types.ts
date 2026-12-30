/**
 * IoC Container Type Symbols
 *
 * Defines unique symbols for dependency injection bindings.
 * Each symbol represents a service, repository, or infrastructure component
 * that can be resolved from the container.
 */

export const TYPES = {
  // ============================================
  // INFRASTRUCTURE
  // ============================================
  Database: Symbol.for('Database'),
  Logger: Symbol.for('Logger'),

  // ============================================
  // SERVICES
  // ============================================
  UserService: Symbol.for('UserService'),
  GdoService: Symbol.for('GdoService'),
  PromoService: Symbol.for('PromoService'),
  ImpostazioniService: Symbol.for('ImpostazioniService'),
  WhatsAppService: Symbol.for('WhatsAppService'),
  WebhookService: Symbol.for('WebhookService'),
  IstantaService: Symbol.for('IstantaService'),
  AreaService: Symbol.for('AreaService'),
  CanaleService: Symbol.for('CanaleService'),
  ConfigService: Symbol.for('ConfigService'),
  OrdiniStampaService: Symbol.for('OrdiniStampaService'),
  TraduzioneService: Symbol.for('TraduzioneService'),
  TracciatoService: Symbol.for('TracciatoService'),
  GPTService: Symbol.for('GPTService'),
  LogService: Symbol.for('LogService'),
  AttivitaService: Symbol.for('AttivitaService'),
  PuntoVenditaService: Symbol.for('PuntoVenditaService'),
  CombinazioneAreeCanaliService: Symbol.for('CombinazioneAreeCanaliService'),
  ExternalApiService: Symbol.for('ExternalApiService'),
  StatisticheApiService: Symbol.for('StatisticheApiService'),
  DashboardService: Symbol.for('DashboardService'),
  FilterTemplateService: Symbol.for('FilterTemplateService'),
  ApiGdoService: Symbol.for('ApiGdoService'),
  BadgeService: Symbol.for('BadgeService'),
  ServiceFacade: Symbol.for('ServiceFacade'),
  DisplayContextService: Symbol.for('DisplayContextService'),

  // Decomposed from ImpostazioniService
  FormatoService: Symbol.for('FormatoService'),
  TipoExportService: Symbol.for('TipoExportService'),
  NamingConventionService: Symbol.for('NamingConventionService'),
  ContrattoTipografiaService: Symbol.for('ContrattoTipografiaService'),
  KitRuntimeService: Symbol.for('KitRuntimeService'),
  DesignKitService: Symbol.for('DesignKitService'),
  RaccoglitoreKitService: Symbol.for('RaccoglitoreKitService'),

  // Decomposed from PromoService
  ReferenzeService: Symbol.for('ReferenzeService'),
  WebPliantService: Symbol.for('WebPliantService'),
  FileManagementService: Symbol.for('FileManagementService'),
  VolantinoService: Symbol.for('VolantinoService'),

  // Viste Volantini e POP (ex Materiali)
  MaterialiService: Symbol.for('MaterialiService'),

  // Pagina Avanzamento produzione
  AvanzamentoProduzioneService: Symbol.for('AvanzamentoProduzioneService'),
  ConsultazioneService: Symbol.for('ConsultazioneService'),

  // Consultazione dei punti vendita (pagine /punti-vendita)
  ConsultazionePuntiVenditaService: Symbol.for('ConsultazionePuntiVenditaService'),

  // Ricerca veloce della barra in alto (GET /api/ricerca-veloce)
  RicercaVeloceService: Symbol.for('RicercaVeloceService'),

  // Storia dei punti vendita dalle liste dei volantini
  StoriaPuntoVenditaService: Symbol.for('StoriaPuntoVenditaService'),

  // Pagine del punto vendita sulla timeline dei volantini (scheda, volantino, referenza, rete, qualita')
  AnalisiPuntoVenditaService: Symbol.for('AnalisiPuntoVenditaService'),

  // Confronti degli insight del volantino (edizione precedente, varianti, viaggio del prodotto)
  InsightConfrontiService: Symbol.for('InsightConfrontiService'),

  // Report PDF del volantino (dati e sezioni; il PDF lo disegna il browser)
  ReportVolantinoService: Symbol.for('ReportVolantinoService'),

  // Impostazioni GDO (reparti per il marketing, configurazione degli insight, sito web)
  ImpostazioniGdoService: Symbol.for('ImpostazioniGdoService'),

  // Note sulla linea del tempo (Calendario promo, Pianificazione promo)
  NoteLineaDelTempoService: Symbol.for('NoteLineaDelTempoService'),

  // Sito web delle offerte: edizioni dei volantini, e gestione dalla pagina Sito web
  EdizioneWebService: Symbol.for('EdizioneWebService'),
  SitoWebService: Symbol.for('SitoWebService'),
  VesteService: Symbol.for('VesteService'),
  RegiaService: Symbol.for('RegiaService'),

  // Catalogo dei loghi e bolli di Istanta (linee del distributore negli insight)
  CatalogoLoghiService: Symbol.for('CatalogoLoghiService'),

  // Permessi
  PermessiService: Symbol.for('PermessiService'),

  // Menu
  MenuService: Symbol.for('MenuService'),

  // Plugin Analytics
  PluginAnalyticsRepository: Symbol.for('PluginAnalyticsRepository'),

  // Audit Log
  AuditLogService: Symbol.for('AuditLogService'),
  AuditLogRepository: Symbol.for('AuditLogRepository'),

  // ============================================
  // REPOSITORIES (for future Repository Pattern)
  // ============================================
  UserRepository: Symbol.for('UserRepository'),
  GdoRepository: Symbol.for('GdoRepository'),
  PromoRepository: Symbol.for('PromoRepository'),
  PuntoVenditaRepository: Symbol.for('PuntoVenditaRepository'),
  AreaRepository: Symbol.for('AreaRepository'),
  CanaleRepository: Symbol.for('CanaleRepository'),
  OrdiniStampaRepository: Symbol.for('OrdiniStampaRepository'),
  AttivitaRepository: Symbol.for('AttivitaRepository'),
  ReferenzeRepository: Symbol.for('ReferenzeRepository'),
  RuntimeKitRepository: Symbol.for('RuntimeKitRepository'),
  DesignKitRepository: Symbol.for('DesignKitRepository'),
  FormatiRepository: Symbol.for('FormatiRepository'),
  CombinazioneCanaleAreaRepository: Symbol.for('CombinazioneCanaleAreaRepository'),
  WebhookRepository: Symbol.for('WebhookRepository'),
  TracciatiRepository: Symbol.for('TracciatiRepository'),
  TracciatiReportRepository: Symbol.for('TracciatiReportRepository'),
  TracciatiMomentoRepository: Symbol.for('TracciatiMomentoRepository'),
  TracciatiSchemaRepository: Symbol.for('TracciatiSchemaRepository'),
  UtentiGdoRepository: Symbol.for('UtentiGdoRepository'),
  RuoloUtenteGdoRepository: Symbol.for('RuoloUtenteGdoRepository'),
  FilesRuntimeRepository: Symbol.for('FilesRuntimeRepository'),
  RaccoglitoreKitRepository: Symbol.for('RaccoglitoreKitRepository'),
  FilterTemplateRepository: Symbol.for('FilterTemplateRepository'),
  TipiDiExportRepository: Symbol.for('TipiDiExportRepository'),
  RicetteRepository: Symbol.for('RicetteRepository'),
  StatisticheApiRepository: Symbol.for('StatisticheApiRepository'),
  ContrattoTipografiaRepository: Symbol.for('ContrattoTipografiaRepository'),
  NamingConventionRepository: Symbol.for('NamingConventionRepository'),
  OrdiniStampaInviiRepository: Symbol.for('OrdiniStampaInviiRepository'),
  TentativoWebhookRepository: Symbol.for('TentativoWebhookRepository'),
  ReferenzeGruppoRepository: Symbol.for('ReferenzeGruppoRepository'),
  ApprofondimentoVinoRepository: Symbol.for('ApprofondimentoVinoRepository'),
  ContenutiAggiuntiviReferenzaRepository: Symbol.for('ContenutiAggiuntiviReferenzaRepository'),
  PermessiRepository: Symbol.for('PermessiRepository'),
  MenuItemRepository: Symbol.for('MenuItemRepository'),
  MaterialiRepository: Symbol.for('MaterialiRepository'),
  AvanzamentoProduzioneRepository: Symbol.for('AvanzamentoProduzioneRepository'),
  ConsultazioneRepository: Symbol.for('ConsultazioneRepository'),
  ConsultazionePuntiVenditaRepository: Symbol.for('ConsultazionePuntiVenditaRepository'),
  PuntiVenditaVolantinoRepository: Symbol.for('PuntiVenditaVolantinoRepository'),
  AnalisiPuntiVenditaRepository: Symbol.for('AnalisiPuntiVenditaRepository'),
  InsightConfrontiRepository: Symbol.for('InsightConfrontiRepository'),
  ImpostazioniGdoRepository: Symbol.for('ImpostazioniGdoRepository'),
  ConfigWebpliantGdoRepository: Symbol.for('ConfigWebpliantGdoRepository'),
  NoteLineaDelTempoRepository: Symbol.for('NoteLineaDelTempoRepository'),

  // Agenzia Lib — logiche custom per cliente
  AgenziaLib: Symbol.for('AgenziaLib'),

  // Hub - Auth Providers & Services
  AuthProviderService: Symbol.for('AuthProviderService'),
  AuthProviderRepository: Symbol.for('AuthProviderRepository'),
  OidcService: Symbol.for('OidcService'),
  SamlService: Symbol.for('SamlService'),
  HubServiceService: Symbol.for('HubServiceService'),
  HubServiceRepository: Symbol.for('HubServiceRepository'),
  HubNewsService: Symbol.for('HubNewsService'),
  HubNewsRepository: Symbol.for('HubNewsRepository'),
} as const;

export type ServiceTypes = typeof TYPES;
