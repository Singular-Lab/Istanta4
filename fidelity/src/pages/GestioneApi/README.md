# Gestione API - moduli condivisi

Questa cartella non contiene pagine: raccoglie i moduli usati dalle pagine in `src/pages/Api/`
(Statistiche API, Dati API, Prova delle API) e da Gestione punto vendita.

Le API esterne del plugin (`/api/external`: referenze, file, Filter Template, chiave `x-api-key`)
non hanno più pagine nell'interfaccia: i servizi restano attivi nel backend.

```
src/pages/GestioneApi/
├── constants.ts                 # Operatori dei filtri, tema e opzioni di Monaco Editor
├── types.ts                     # Statistiche API, condizioni di filtro, props del visualizzatore JSON
├── StatistichePdfDocument.tsx   # PDF delle statistiche
├── components/
│   ├── statistics/              # Tabella attività ed export delle Statistiche API
│   └── test-api/
│       └── MonacoJsonViewer.tsx # Visualizzatore JSON (costruttore della chiamata in Dati API)
├── hooks/
│   ├── useStatistics.tsx        # Lettura delle statistiche aggregate
│   └── useStatisticsExport.tsx  # Export CSV/Excel/PDF delle statistiche
└── utils/
    ├── chartHelpers.ts          # Grafici delle statistiche
    ├── exportHelpers.ts         # Export delle statistiche
    ├── filterHelpers.ts         # Condizioni di filtro (Gestione punto vendita)
    └── statistiche.ts           # Calcoli sulle statistiche
```
