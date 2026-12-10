import { CODICI_ERRORE_API } from './erroriApi';
import type { CampoCatalogo, DatoApi, TipoCampo } from './catalogoDatiApi';
import { FUNZIONI_CALCOLATE } from './campiCalcolatiApi';
import { MAX_INCORPORAZIONI, MAX_RIGHE_CON_INCORPORA } from './incorporaDatiApi';
import { MAX_RIGHE_PER_PAGINA } from './apiQuery';
import { PREFISSO_API, VERSIONE_API } from './limitiApi';

/**
 * Schema OpenAPI 3 dei dati delle API (spec fidelity/api-per-gdo), generato dal catalogo: indirizzi, parametri
 * tipizzati, campi, dati collegati, errori e autenticazione. Serve a dare i dati a chi genera un SDK o una
 * documentazione. Modulo puro, senza database.
 */

const TIPO_JSON: Record<TipoCampo, { type: string; format?: string }> = {
  testo: { type: 'string' },
  numero: { type: 'number' },
  booleano: { type: 'boolean' },
  data: { type: 'string', format: 'date' },
  oggetto: { type: 'object' },
  url: { type: 'string', format: 'uri' },
  elenco: { type: 'array' },
};

const parametroOpenApi = (p: DatoApi['parametri'][number]) => ({
  name: p.nome,
  in: 'query' as const,
  required: p.obbligatorio === true,
  description: p.descrizione,
  schema:
    p.tipo === 'intero' ? { type: 'integer' }
    : p.tipo === 'booleano' ? { type: 'boolean' }
    : p.tipo === 'elenco' ? { type: 'array', items: { type: 'string' } }
    : p.tipo === 'data' ? { type: 'string', description: 'AAAA-MM-GG oppure oggi, inizio_mese, fine_mese... con scostamento (+7g, -1m, +2s, +1a)' }
    : p.tipo === 'filtri' ? { type: 'string', description: 'JSON: gruppi di condizioni {field, operator, value}' }
    : { type: 'string', ...(p.valori ? { enum: [...p.valori] } : {}), ...(typeof p.predefinito === 'string' ? { default: p.predefinito } : {}) },
});

type SchemaJson = Record<string, unknown> & { properties?: Record<string, SchemaJson> };

const schemaCampo = (c: CampoCatalogo): SchemaJson => {
  const etichetta = c.calcolo ? `${c.etichetta}. ${c.calcolo}` : c.etichetta;
  const description = c.suRichiesta ? `${etichetta}. Esce solo se indicato in campi.` : etichetta;
  if (c.tipo === 'elenco') {
    const items = typeof c.voci === 'string' ? { ...TIPO_JSON[c.voci] } : Array.isArray(c.voci) ? oggettoDa(c.voci as readonly CampoCatalogo[]) : {};
    return { type: 'array', description, items };
  }
  // Un oggetto con i suoi campi descritti: esce intero, null quando manca
  if (c.tipo === 'oggetto' && Array.isArray(c.voci)) return { ...oggettoDa(c.voci as readonly CampoCatalogo[]), description, nullable: true };
  return { ...TIPO_JSON[c.tipo], description, nullable: true };
};

/** Un oggetto annidato dai percorsi dei campi: promozione.nome diventa la proprietà nome dell'oggetto promozione. */
const oggettoDa = (campi: readonly CampoCatalogo[]): SchemaJson => {
  const radice: SchemaJson = { type: 'object', properties: {} };
  for (const c of campi) {
    const segmenti = c.campo.split('.');
    let nodo = radice;
    for (const segmento of segmenti.slice(0, -1)) {
      nodo.properties![segmento] ??= { type: 'object', nullable: true, properties: {} };
      nodo = nodo.properties![segmento];
    }
    nodo.properties![segmenti[segmenti.length - 1]] = schemaCampo(c);
  }
  return radice;
};

const RIGA = 'I campi dipendono da `campi`: senza, escono tutti quelli elencati qui tranne quelli a richiesta. Un campo con `come` esce piatto con quel nome.';
const RIGA_CON_LIBERI = ' Dopo questi escono anche i campi dell\'installazione, al primo livello con il nome in snake_case e il valore come lo scrive l\'installazione; '
  + 'uno con lo stesso nome di un campo elencato qui non esce. Un campo dell\'installazione si chiede per nome; uno che la riga non ha vale null.';

/** Le righe di un dato: i campi del catalogo nella loro struttura annidata, con i loro tipi; poi quelli dell'installazione, se il dato ne ha. */
const rigaOpenApi = (dato: DatoApi) => ({
  ...oggettoDa(dato.campi),
  description: dato.campiLiberi ? `${RIGA}${RIGA_CON_LIBERI}` : RIGA,
  additionalProperties: true,
});

const COMUNI = {
  Errore: {
    type: 'object',
    required: ['success', 'errore'],
    properties: {
      success: { type: 'boolean', enum: [false] },
      errore: {
        type: 'object',
        required: ['codice', 'messaggio', 'richiesta_id'],
        properties: {
          codice: { type: 'string', enum: [...CODICI_ERRORE_API] },
          messaggio: { type: 'string' },
          parametro: { type: 'string' },
          richiesta_id: { type: 'string' },
        },
      },
    },
  },
  CampoCalcolato: {
    type: 'object',
    description: 'Un campo nuovo di ogni riga, con il nome `come`, calcolato a ogni chiamata da campi della riga ({ campo }) o da valori fissi ({ valore }); null quando non si può calcolare.',
    required: ['come', 'funzione', 'argomenti'],
    properties: {
      come: { type: 'string' },
      funzione: {
        type: 'string',
        enum: FUNZIONI_CALCOLATE.map(f => f.nome),
        description: FUNZIONI_CALCOLATE.map(f => `${f.nome} (${f.argomenti.map(a => a.nome).join(', ')}${f.maxArgomenti === null ? ', ...' : ''}): ${f.descrizione} Vale null se ${f.nullo}.`).join('\n'),
      },
      argomenti: { type: 'array', items: { oneOf: [{ type: 'object', required: ['campo'], properties: { campo: { type: 'string' } } }, { type: 'object', required: ['valore'], properties: { valore: { oneOf: [{ type: 'string' }, { type: 'number' }] } } }] } },
    },
  },
};

/** La pagina dimostrativa: per i dati che ne hanno una, al posto del JSON con interfaccia=true. */
const DESCRIZIONE_INTERFACCIA = 'Con true la risposta riuscita è una pagina HTML dimostrativa delle stesse righe, autonoma e senza script, al posto del JSON. Senza, o con false, la risposta è il JSON.';

const risposte = (dato: DatoApi) => ({
  200: {
    description: dato.interfaccia ? 'Righe del dato, impaginate; con interfaccia=true la pagina HTML dimostrativa delle stesse righe' : 'Righe del dato, impaginate',
    headers: {
      ETag: { schema: { type: 'string' }, description: 'Cambia solo se cambia il contenuto: si può rimandare in If-None-Match' },
      'X-Request-Id': { schema: { type: 'string' } },
      'X-Fidelity-Api-Version': { schema: { type: 'string' } },
    },
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            dato: { type: 'string', enum: [dato.codice] },
            pagina: { type: 'integer' },
            righe_per_pagina: { type: 'integer' },
            totale: { type: 'integer' },
            totale_pagine: { type: 'integer' },
            prossimo_cursore: { type: 'string', nullable: true },
            dati: { type: 'array', items: rigaOpenApi(dato) },
            aggiornato_il: { type: 'string', format: 'date-time' },
            timestamp: { type: 'string', format: 'date-time' },
          },
        },
      },
      ...(dato.interfaccia ? { 'text/html': { schema: { type: 'string', description: 'La pagina dimostrativa, chiesta con interfaccia=true' } } } : {}),
    },
  },
  304: { description: 'Il contenuto non è cambiato (If-None-Match)' },
  400: { description: 'Richiesta non valida', content: { 'application/json': { schema: { $ref: '#/components/schemas/Errore' } } } },
  401: { description: 'Chiave mancante, non valida o scaduta', content: { 'application/json': { schema: { $ref: '#/components/schemas/Errore' } } } },
  403: { description: 'Dato o indirizzo IP non ammessi per questa chiave', content: { 'application/json': { schema: { $ref: '#/components/schemas/Errore' } } } },
  404: { description: 'Dato fuori catalogo', content: { 'application/json': { schema: { $ref: '#/components/schemas/Errore' } } } },
  422: { description: 'La chiamata supera il budget di lavoro', content: { 'application/json': { schema: { $ref: '#/components/schemas/Errore' } } } },
  429: { description: 'Limite di richieste raggiunto', headers: { 'Retry-After': { schema: { type: 'integer' } } }, content: { 'application/json': { schema: { $ref: '#/components/schemas/Errore' } } } },
});

/** `catalogo`: i dati dell'installazione; vuoto, lo schema non ha percorsi. */
export const costruisciSchemaOpenApi = (origine: string, catalogo: readonly DatoApi[]) => {
  const paths: Record<string, unknown> = {};
  for (const dato of catalogo) {
    const parametri = [
      ...dato.parametri.map(parametroOpenApi),
      { name: 'campi', in: 'query', required: false, description: 'Percorsi dei campi da restituire, separati da virgola (promozione.nome, oppure promozione per l\'oggetto intero)', schema: { type: 'string' } },
      { name: 'pagina', in: 'query', required: false, schema: { type: 'integer', minimum: 1 } },
      { name: 'cursore', in: 'query', required: false, description: 'Cursore della pagina successiva (al posto di pagina)', schema: { type: 'string' } },
      { name: 'righe_per_pagina', in: 'query', required: false, schema: { type: 'integer', minimum: 1, maximum: MAX_RIGHE_PER_PAGINA } },
      { name: 'ordina_per', in: 'query', required: false, schema: { type: 'string' } },
      { name: 'ordine', in: 'query', required: false, schema: { type: 'string', enum: ['asc', 'desc'] } },
      ...(dato.interfaccia ? [{ name: 'interfaccia', in: 'query', required: false, description: DESCRIZIONE_INTERFACCIA, schema: { type: 'boolean', default: false } }] : []),
    ];
    const corpo = {
      type: 'object',
      properties: {
        parametri: { type: 'object', description: 'I parametri del dato, in alternativa all\'indirizzo' },
        campi: { type: 'array', description: 'Percorsi dei campi (promozione.nome) o di un oggetto intero (promozione); con come il campo esce piatto con quel nome.', items: { oneOf: [{ type: 'string' }, { type: 'object', required: ['campo'], properties: { campo: { type: 'string' }, come: { type: 'string' } } }] } },
        calcolati: { type: 'array', items: { $ref: '#/components/schemas/CampoCalcolato' } },
        ordina_per: { type: 'string' },
        ordine: { type: 'string', enum: ['asc', 'desc'] },
        pagina: { type: 'integer', minimum: 1 },
        cursore: { type: 'string' },
        righe_per_pagina: { type: 'integer', minimum: 1, maximum: MAX_RIGHE_PER_PAGINA },
        incorpora: {
          type: 'array',
          maxItems: MAX_INCORPORAZIONI,
          description: `Dati collegati, letti per ogni riga della pagina (con questi, righe_per_pagina arriva a ${MAX_RIGHE_CON_INCORPORA}). Nei parametri, {campo} prende un campo della riga.`,
          items: {
            type: 'object',
            required: ['dato'],
            properties: {
              dato: { type: 'string', enum: catalogo.map(d => d.codice) },
              come: { type: 'string' },
              parametri: { type: 'object', additionalProperties: true },
              campi: { type: 'array', items: { type: 'string' } },
              calcolati: { type: 'array', items: { $ref: '#/components/schemas/CampoCalcolato' } },
              ordina_per: { type: 'string' },
              ordine: { type: 'string', enum: ['asc', 'desc'] },
              uno: { type: 'boolean' },
            },
          },
        },
        ...(dato.interfaccia ? { interfaccia: { type: 'boolean', default: false, description: DESCRIZIONE_INTERFACCIA } } : {}),
      },
    };
    const base = { tags: [dato.titolo], security: [{ ApiKey: [] }], responses: risposte(dato) };
    paths[`${PREFISSO_API}/${dato.codice}`] = {
      get: { ...base, operationId: `leggi_${dato.codice}`, summary: dato.titolo, description: dato.descrizione, parameters: parametri },
      post: { ...base, operationId: `leggi_${dato.codice}_con_corpo`, summary: `${dato.titolo}, con corpo JSON`, description: `${dato.descrizione}\n\nUsa il corpo per rinominare i campi, aggiungere campi calcolati o dati collegati.`, requestBody: { required: false, content: { 'application/json': { schema: corpo } } } },
    };
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'API dei dati di Istanta Web Platform',
      version: `${VERSIONE_API}.0.0`,
      description: 'I dati di visualizzazione della GDO, chiamabili con la chiave della GDO. Chi chiama sceglie parametri, campi, campi calcolati, ordine e dati collegati nella richiesta; di una chiamata non si salva niente.',
    },
    servers: [{ url: origine.replace(/\/+$/, '') }],
    components: { securitySchemes: { ApiKey: { type: 'apiKey', in: 'header', name: 'x-api-key' } }, schemas: COMUNI },
    paths,
  };
};
