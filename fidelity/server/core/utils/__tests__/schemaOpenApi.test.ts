/* eslint-disable @typescript-eslint/no-explicit-any -- si naviga un documento JSON (lo schema) di forma libera */
import { describe, expect, it } from 'vitest';
import { DATI_API_CONADCNO } from '../../agenzia_lib/conadcno/dati-api';
import { catalogoDi } from '../catalogoDatiApi';
import { CODICI_ERRORE_API } from '../erroriApi';
import { FUNZIONI_CALCOLATE } from '../campiCalcolatiApi';
import { costruisciSchemaOpenApi } from '../schemaOpenApi';
import { creaFonte, datiDiProva } from './catalogoDiProva';

// Schema OpenAPI dei dati, generato dal catalogo dell'installazione.

type Doc = ReturnType<typeof costruisciSchemaOpenApi>;
const catalogo = catalogoDi(datiDiProva(creaFonte()));
const doc: Doc = costruisciSchemaOpenApi('https://fidelity.test/', catalogo);
const percorsi = (d: Doc) => d.paths as Record<string, any>;
const rigaDi = (codice: string, d: Doc = doc) => percorsi(d)[`/api/v1/q/${codice}`].get.responses[200].content['application/json'].schema.properties.dati.items;

describe('costruisciSchemaOpenApi', () => {
  it('ha la versione, il server senza barra finale e l\'autenticazione x-api-key', () => {
    expect(doc.openapi).toBe('3.0.3');
    expect(doc.servers).toEqual([{ url: 'https://fidelity.test' }]);
    expect(doc.components.securitySchemes.ApiKey).toEqual({ type: 'apiKey', in: 'header', name: 'x-api-key' });
  });

  it('ogni dato del catalogo ha GET e POST sotto /api/v1/q/<dato>, con i suoi parametri, e nient\'altro', () => {
    expect(Object.keys(doc.paths)).toEqual(catalogo.map(d => `/api/v1/q/${d.codice}`));
    for (const dato of catalogo) {
      const percorso = percorsi(doc)[`/api/v1/q/${dato.codice}`];
      const nomi = percorso.get.parameters.map((p: { name: string }) => p.name);
      for (const p of dato.parametri) expect(nomi).toContain(p.nome);
      expect(nomi).toEqual(expect.arrayContaining(['campi', 'pagina', 'cursore', 'righe_per_pagina', 'ordina_per', 'ordine']));
      expect(percorso.post.requestBody.content['application/json'].schema.properties.incorpora.items.properties.dato.enum).toEqual(catalogo.map(d => d.codice));
    }
  });

  it('con il catalogo vuoto non ci sono percorsi, ma restano le parti comuni', () => {
    const vuoto = costruisciSchemaOpenApi('https://fidelity.test', []);
    expect(vuoto.paths).toEqual({});
    expect(vuoto.components.schemas.Errore).toBeDefined();
  });

  it('i parametri obbligatori lo sono nello schema; un dato con validità ha le date e non il periodo', () => {
    const p = percorsi(doc)['/api/v1/q/dettagli'].get.parameters.find((x: { name: string }) => x.name === 'id_elemento');
    expect(p.required).toBe(true);
    const parametri = percorsi(doc)['/api/v1/q/elementi'].get.parameters as { name: string; description: string }[];
    expect(parametri.map(x => x.name)).not.toContain('periodo');
    expect(parametri.find(x => x.name === 'valida_dal')?.description).toMatch(/almeno una fra valida_dal e valida_al/);
  });

  it('le righe hanno i campi del catalogo nella loro struttura annidata, con i loro tipi', () => {
    const riga = rigaDi('elementi');
    expect(riga.properties.gruppo).toMatchObject({ type: 'object', nullable: true });
    expect(riga.properties.gruppo.properties.nome).toMatchObject({ type: 'string' });
    expect(riga.properties.periodo.properties.dal).toMatchObject({ type: 'string', format: 'date' });
    expect(riga.properties.anteprima).toMatchObject({ type: 'string', format: 'uri' });
    expect(riga.properties).not.toHaveProperty('gruppo_nome');
    expect(rigaDi('dettagli').properties.pagina).toMatchObject({ type: 'number' });
  });

  it('gli elenchi hanno le loro voci, gli oggetti descritti i loro campi, e i campi a richiesta lo dicono', () => {
    const riga = rigaDi('elementi');
    expect(riga.properties.foto).toMatchObject({ type: 'array', items: { type: 'string', format: 'uri' } });
    expect(riga.properties.allegati.items.properties.indirizzo).toMatchObject({ type: 'string', format: 'uri' });
    expect(rigaDi('dettagli').properties.nota.description).toMatch(/solo se indicato in campi/);
    expect(riga.properties.riepilogo).toMatchObject({ type: 'object', nullable: true });
    expect(riga.properties.riepilogo.properties.quota.description).toBe('Quota. Una quota di prova.');
    expect(riga.properties.riepilogo.properties.voci.items.properties.logo).toMatchObject({ type: 'string', format: 'uri' });
  });

  it('la storia di una referenza di Conad CNO ha l\'EAN obbligatorio, le date facoltative, il ritaglio del box e la foto spiegati', () => {
    const conad = costruisciSchemaOpenApi('https://fidelity.test', catalogoDi(DATI_API_CONADCNO));
    expect(Object.keys(conad.paths)).toEqual(['/api/v1/q/storia_referenza']);
    const parametri = percorsi(conad)['/api/v1/q/storia_referenza'].get.parameters as { name: string; required?: boolean }[];
    expect(parametri.filter(p => ['ean', 'dal', 'al'].includes(p.name)).map(p => [p.name, p.required === true])).toEqual([['ean', true], ['dal', false], ['al', false]]);
    const riga = rigaDi('storia_referenza', conad);
    expect(riga.properties.immagine).toMatchObject({ type: 'string', format: 'uri' });
    expect(riga.properties.immagine.description).toMatch(/box ritagliato dalla pagina del volantino.*senza l'abbondanza.*1200 pixel/s);
    expect(riga.properties.immagine_base64.description).toMatch(/240 pixel.*data:image\/jpeg;base64/s);
    expect(riga.properties.foto_referenza).toMatchObject({ type: 'string', format: 'uri' });
    expect(riga.properties.foto_referenza.description).toMatch(/foto della referenza con l'EAN/i);
    expect(riga.properties.foto_referenza_base64.description).toMatch(/240 pixel.*data:image\/webp;base64/s);
    expect(riga.properties.prezzo_referenza).toMatchObject({ type: 'number' });
    expect(riga.properties.prezzo_referenza.description).toMatch(/se la referenza non ha un prezzo suo, il prezzo del box/);
    expect(riga.properties).not.toHaveProperty('immagine_pagina');
    expect(riga.properties).not.toHaveProperty('ritaglio');
    expect(riga.properties.promozione.properties.valida_dal).toMatchObject({ type: 'string', format: 'date' });
    // I campi dell'installazione non sono proprietà descritte: escono al primo livello, e la riga lo spiega
    expect(riga.properties).not.toHaveProperty('dati_installazione');
    expect(riga.additionalProperties).toBe(true);
    expect(riga.description).toMatch(/campi dell'installazione, al primo livello con il nome in snake_case/);
    expect(rigaDi('dettagli').description).not.toMatch(/installazione/);
  });

  it('interfaccia è descritta solo per i dati che hanno la pagina dimostrativa, con la risposta HTML', () => {
    const conadcno = costruisciSchemaOpenApi('https://fidelity.test', catalogoDi(DATI_API_CONADCNO));
    const storia = percorsi(conadcno)['/api/v1/q/storia_referenza'];
    const parametro = storia.get.parameters.find((p: { name: string }) => p.name === 'interfaccia');
    expect(parametro).toMatchObject({ in: 'query', required: false, schema: { type: 'boolean', default: false } });
    expect(storia.post.requestBody.content['application/json'].schema.properties.interfaccia).toMatchObject({ type: 'boolean' });
    expect(Object.keys(storia.get.responses[200].content)).toEqual(['application/json', 'text/html']);

    // I dati senza pagina dimostrativa non la descrivono
    for (const dato of catalogo) {
      const percorso = percorsi(doc)[`/api/v1/q/${dato.codice}`];
      expect(percorso.get.parameters.map((p: { name: string }) => p.name)).not.toContain('interfaccia');
      expect(percorso.post.requestBody.content['application/json'].schema.properties).not.toHaveProperty('interfaccia');
      expect(Object.keys(percorso.get.responses[200].content)).toEqual(['application/json']);
    }
  });

  it('i campi calcolati spiegano ogni funzione: argomenti, cosa calcola e quando vale null', () => {
    const calcolato = doc.components.schemas.CampoCalcolato as any;
    expect(calcolato.description).toMatch(/null quando non si può calcolare/);
    const funzione = calcolato.properties.funzione;
    expect(funzione.enum).toEqual(FUNZIONI_CALCOLATE.map(f => f.nome));
    for (const f of FUNZIONI_CALCOLATE) expect(funzione.description).toContain(`${f.nome} (${f.argomenti[0].nome}`);
    expect(funzione.description).toContain('Vale null se manca uno dei due prezzi');
  });

  it('non descrive più nessun download di file', () => {
    expect(Object.keys(percorsi(doc)).some(p => p.includes('download'))).toBe(false);
    expect(JSON.stringify(doc)).not.toContain('octet-stream');
  });

  it('descrive gli errori con i codici stabili e le intestazioni di risposta', () => {
    expect(doc.components.schemas.Errore.properties.errore.properties.codice.enum).toEqual([...CODICI_ERRORE_API]);
    const risposte = percorsi(doc)['/api/v1/q/elementi'].get.responses;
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
