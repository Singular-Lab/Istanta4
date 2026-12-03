/* eslint-disable @typescript-eslint/no-explicit-any -- si naviga un documento JSON (lo schema) di forma libera */
import { describe, expect, it } from 'vitest';
import { CATALOGO_DATI_API } from '../catalogoDatiApi';
import { CODICI_ERRORE_API } from '../erroriApi';
import { FUNZIONI_CALCOLATE } from '../campiCalcolatiApi';
import { costruisciSchemaOpenApi } from '../schemaOpenApi';

// Schema OpenAPI dei dati, generato dal catalogo.

type Doc = ReturnType<typeof costruisciSchemaOpenApi>;
const doc: Doc = costruisciSchemaOpenApi('https://fidelity.test/');

describe('costruisciSchemaOpenApi', () => {
  it('ha la versione, il server senza barra finale e l\'autenticazione x-api-key', () => {
    expect(doc.openapi).toBe('3.0.3');
    expect(doc.servers).toEqual([{ url: 'https://fidelity.test' }]);
    expect(doc.components.securitySchemes.ApiKey).toEqual({ type: 'apiKey', in: 'header', name: 'x-api-key' });
  });

  it('ogni dato del catalogo ha GET e POST sotto /api/v1/q/<dato>, con i suoi parametri', () => {
    for (const dato of CATALOGO_DATI_API) {
      const percorso = (doc.paths as Record<string, any>)[`/api/v1/q/${dato.codice}`];
      expect(percorso, dato.codice).toBeDefined();
      const nomi = percorso.get.parameters.map((p: { name: string }) => p.name);
      for (const p of dato.parametri) expect(nomi).toContain(p.nome);
      expect(nomi).toEqual(expect.arrayContaining(['campi', 'pagina', 'cursore', 'righe_per_pagina', 'ordina_per', 'ordine']));
      expect(percorso.post.requestBody.content['application/json'].schema.properties).toHaveProperty('incorpora');
    }
  });

  it('i parametri obbligatori lo sono nello schema; i volantini hanno le date e non il periodo', () => {
    const p = (doc.paths as Record<string, any>)['/api/v1/q/prodotti_volantino'].get.parameters.find((x: { name: string }) => x.name === 'id_volantino');
    expect(p.required).toBe(true);
    const parametri = (doc.paths as Record<string, any>)['/api/v1/q/volantini'].get.parameters as { name: string; description: string }[];
    expect(parametri.map(x => x.name)).not.toContain('periodo');
    expect(parametri.find(x => x.name === 'valida_dal')?.description).toMatch(/almeno una fra valida_dal e valida_al/);
  });

  const rigaDi = (codice: string) => (doc.paths as Record<string, any>)[`/api/v1/q/${codice}`].get.responses[200].content['application/json'].schema.properties.dati.items;

  it('le righe hanno i campi del catalogo nella loro struttura annidata, con i loro tipi', () => {
    const riga = rigaDi('volantini');
    expect(riga.properties.promozione).toMatchObject({ type: 'object', nullable: true });
    expect(riga.properties.promozione.properties.nome).toMatchObject({ type: 'string' });
    expect(riga.properties.promozione.properties.valida_dal).toMatchObject({ type: 'string', format: 'date' });
    expect(riga.properties.numero_file).toMatchObject({ type: 'number' });
    expect(riga.properties.copertina.properties.anteprima).toMatchObject({ type: 'string', format: 'uri' });
    expect(riga.properties).not.toHaveProperty('promozione_nome');
  });

  it('gli elenchi hanno le loro voci e i campi a richiesta lo dicono', () => {
    const riga = rigaDi('prodotti_volantino');
    expect(riga.properties.foto).toMatchObject({ type: 'array', items: { type: 'string', format: 'uri' } });
    expect(riga.properties.referenze.items.properties.ean).toMatchObject({ type: 'array', items: { type: 'string' } });
    expect(riga.properties.dati_installazione.description).toMatch(/solo se indicato in campi/);
    expect(rigaDi('punti_vendita').properties.dati_installazione).toMatchObject({ type: 'object', additionalProperties: true });
  });

  it('la sintesi ha le Private Labels come oggetto nullable con linee e bolli, le pagine con sezione e reparti, e la spiegazione dei calcoli', () => {
    const riga = rigaDi('sintesi_volantino');
    expect(riga.properties.private_labels).toMatchObject({ type: 'object', nullable: true });
    expect(riga.properties.private_labels.properties.quota_spazio.description).toMatch(/spazio dei prodotti di tutte le linee/);
    expect(riga.properties.private_labels.properties.linee.items.properties.logo).toMatchObject({ type: 'string', format: 'uri' });
    expect(riga.properties.private_labels.properties.bolli.items.properties).toHaveProperty('prodotti');
    const pagina = riga.properties.elenco_pagine.items.properties;
    expect(Object.keys(pagina)).toEqual(['pagina', 'prodotti', 'referenze', 'spazio_occupato', 'sezione', 'reparti']);
    expect(pagina.sezione).toMatchObject({ type: 'object', nullable: true, properties: { nome: { type: 'string' }, valore: { type: 'string' } } });
    expect(riga.properties.menabo.items.properties.pagine).toMatchObject({ type: 'array', items: { type: 'number' } });
    expect(riga.properties.elenco_sottocosto.items.properties.id.description).toMatch(/prodotti_volantino/);
    expect(riga.properties.prodotti_per_pagina.description).toMatch(/^Prodotti per pagina\. Prodotti diviso pagine/);
  });

  it('i campi calcolati spiegano ogni funzione: argomenti, cosa calcola e quando vale null', () => {
    const calcolato = doc.components.schemas.CampoCalcolato as any;
    expect(calcolato.description).toMatch(/null quando non si può calcolare/);
    const funzione = calcolato.properties.funzione;
    expect(funzione.enum).toEqual(FUNZIONI_CALCOLATE.map(f => f.nome));
    for (const f of FUNZIONI_CALCOLATE) expect(funzione.description).toContain(`${f.nome} (${f.argomenti[0].nome}`);
    expect(funzione.description).toContain('Vale null se manca uno dei due prezzi');
  });

  it('descrive il download di un file del volantino, con la chiave e la risposta binaria', () => {
    const download = (doc.paths as Record<string, any>)['/api/v1/q/file_volantino/{id_file}/download'].get;
    expect(download.security).toEqual([{ ApiKey: [] }]);
    expect(download.parameters[0]).toMatchObject({ name: 'id_file', in: 'path', required: true });
    expect(download.responses[200].content['application/octet-stream'].schema).toEqual({ type: 'string', format: 'binary' });
    expect(Object.keys(download.responses)).toEqual(expect.arrayContaining(['200', '401', '403', '404', '429']));
    expect(rigaDi('file_volantino').properties.download).toMatchObject({ type: 'string', format: 'uri' });
  });

  it('descrive gli errori con i codici stabili e le intestazioni di risposta', () => {
    expect(doc.components.schemas.Errore.properties.errore.properties.codice.enum).toEqual([...CODICI_ERRORE_API]);
    const risposte = (doc.paths as Record<string, any>)['/api/v1/q/volantini'].get.responses;
    expect(Object.keys(risposte)).toEqual(expect.arrayContaining(['200', '304', '400', '401', '403', '404', '422', '429']));
    expect(risposte[429].headers['Retry-After']).toBeDefined();
    expect(risposte[200].headers.ETag).toBeDefined();
  });

  it('è JSON serializzabile e non contiene funzioni né segreti', () => {
    const testo = JSON.stringify(doc);
    expect(() => JSON.parse(testo)).not.toThrow();
    expect(testo).not.toMatch(/fid_[0-9a-f]{10}|FICO_SECRET|password/i);
  });
});
