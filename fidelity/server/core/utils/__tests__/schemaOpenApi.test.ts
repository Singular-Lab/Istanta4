/* eslint-disable @typescript-eslint/no-explicit-any -- si naviga un documento JSON (lo schema) di forma libera */
import { describe, expect, it } from 'vitest';
import { CATALOGO_DATI_API } from '../catalogoDatiApi';
import { CODICI_ERRORE_API } from '../erroriApi';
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

  it('i parametri obbligatori lo sono nello schema e il periodo ha i suoi valori', () => {
    const p = (doc.paths as Record<string, any>)['/api/v1/q/insight_volantino'].get.parameters.find((x: { name: string }) => x.name === 'idKit');
    expect(p.required).toBe(true);
    const periodo = (doc.paths as Record<string, any>)['/api/v1/q/volantini'].get.parameters.find((x: { name: string }) => x.name === 'periodo');
    expect(periodo.schema.enum).toEqual(['attivi', 'prossimi', 'storico']);
  });

  it('le righe hanno i campi del catalogo con i nomi in uscita e i loro tipi', () => {
    const riga = (doc.paths as Record<string, any>)['/api/v1/q/volantini'].get.responses[200].content['application/json'].schema.properties.dati.items;
    expect(riga.properties.promo_nome).toMatchObject({ type: 'string' });
    expect(riga.properties.numeroFile).toMatchObject({ type: 'number' });
    expect(riga.properties.copertina_anteprima).toMatchObject({ type: 'string', format: 'uri' });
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
