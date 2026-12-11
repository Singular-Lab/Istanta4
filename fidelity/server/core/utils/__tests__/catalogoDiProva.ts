import { vi } from 'vitest';
import { NotFoundError } from '../../../../lib/errors';
import { CAMPO, conCampiLiberi, oggetto, testo, type DatoApi } from '../catalogoDatiApi';

/**
 * Un catalogo di prova per i test del meccanismo comune delle API (campi, calcolati, ordine, cursore,
 * dati collegati, validità, OpenAPI): i dati veri li dichiara la libreria agenzia di ogni installazione,
 * questi sono neutri e scritti solo per i test. Le letture passano da una fonte finta, così i test contano
 * le letture e cambiano le righe.
 *
 * - elementi: con validità (periodo.dal / periodo.al), un riferimento, url, elenchi, i campi dell'installazione
 *   al primo livello (da `installazione`, che non esce), un oggetto con i campi descritti; si collega a dettagli e scheda;
 * - dettagli: le righe di un elemento (parametro obbligatorio id_elemento);
 * - scheda: al più una riga per elemento (rigaUnica);
 * - eventi: con validità e un parametro obbligatorio;
 * - costosi: un campo che si calcola solo per le righe della pagina restituita (dopoLaPagina).
 */

type Riga = Record<string, unknown>;

export const ELEMENTI: readonly Riga[] = [
  {
    id: 'e1', codice: 'Primo', periodo: { dal: '2026-11-01', al: null }, gruppo: { id: 'g1', nome: 'Gruppo uno' },
    anteprima: '/olimpo/materiali/getThumbnailMaterialePdfs?id=d9d9', foto: ['/olimpo/foto/a', 'https://altro.test/b.jpg'],
    allegati: [{ nome: 'a', indirizzo: '/olimpo/a' }], installazione: { codicePdv: '29', codice: 'non esce: è del dato' },
    riepilogo: { quota: 12.5, voci: [{ codice: 'x', logo: '/olimpo/logo' }] }, segreto: 'non esce',
  },
  {
    id: 'e2', codice: 'Secondo', periodo: { dal: '2026-12-01', al: '2026-12-31' }, gruppo: null,
    anteprima: null, foto: [], allegati: [], installazione: null, riepilogo: null, segreto: 'non esce',
  },
];

export const DETTAGLI: Readonly<Record<string, readonly Riga[]>> = {
  e1: [{ id: 'e1-d1', pagina: 1, posizione: { x: 0.1, y: 0.2 }, nota: 'n1' }, { id: 'e1-d2', pagina: 2, posizione: { x: 0.5, y: 0.5 }, nota: 'n2' }],
  e2: [{ id: 'e2-d1', pagina: 1, posizione: { x: 0, y: 0 }, nota: null }, { id: 'e2-d2', pagina: 2, posizione: null, nota: null }],
};

export const EVENTI: readonly Riga[] = [
  { id: 'v1', luogo: 'l1', valida_dal: '2026-06-01', valida_al: '2026-06-30' },
  { id: 'v2', luogo: 'l1', valida_dal: '2026-10-01', valida_al: '2026-10-31' },
  { id: 'v3', luogo: 'l2', valida_dal: '2026-12-01', valida_al: '2026-12-31' },
];

/** Le letture del catalogo di prova, finte: si contano e si cambiano dai test. */
export const creaFonte = () => ({
  elementi: vi.fn(async (_idGdo: string, _cerca: string | null): Promise<readonly Riga[]> => ELEMENTI),
  dettagli: vi.fn(async (_idGdo: string, idElemento: string): Promise<readonly Riga[]> => {
    const righe = DETTAGLI[idElemento];
    if (!righe) throw new NotFoundError({ message: 'Elemento non disponibile', entityType: 'Elemento', entityId: idElemento });
    return righe;
  }),
  eventi: vi.fn(async (_idGdo: string, luogo: string): Promise<readonly Riga[]> => EVENTI.filter(e => e.luogo === luogo)),
  immagine: vi.fn(async (id: string): Promise<string | null> => `data:image/jpeg;base64,${Buffer.from(id).toString('base64')}`),
});

export type FonteDiProva = ReturnType<typeof creaFonte>;

/** Il catalogo di prova, da dare a catalogoDi come farebbe la libreria agenzia. */
export const datiDiProva = (fonte: FonteDiProva): DatoApi[] => [
  {
    codice: 'elementi',
    titolo: 'Elementi',
    descrizione: 'Elementi di prova, letti per date.',
    parametri: [{ nome: 'cerca', tipo: 'testo', titolo: 'Cerca', descrizione: 'Testo nel codice.' }],
    campiLiberi: true,
    validita: { dal: 'periodo.dal', al: 'periodo.al', chiave: 'id' },
    collegamenti: [
      { dato: 'dettagli', parametro: 'id_elemento', daCampo: 'id', titolo: 'Dettagli dell\'elemento' },
      { dato: 'scheda', parametro: 'id_elemento', daCampo: 'id', titolo: 'Scheda dell\'elemento' },
    ],
    campi: [
      CAMPO.testo('id', 'Identificativo'), CAMPO.testo('codice', 'Codice'),
      CAMPO.data('periodo.dal', 'Dal'), CAMPO.data('periodo.al', 'Al'),
      CAMPO.testo('gruppo.id', 'Gruppo (id)'), CAMPO.testo('gruppo.nome', 'Gruppo'),
      CAMPO.url('anteprima', 'Anteprima'),
      CAMPO.elenco('foto', 'Foto', { voci: 'url' }),
      CAMPO.elenco('allegati', 'Allegati', { voci: [CAMPO.testo('nome', 'Nome'), CAMPO.url('indirizzo', 'Indirizzo')] }),
      CAMPO.oggetto('riepilogo', 'Riepilogo', {
        calcolo: 'La quota e le voci dell\'elemento.',
        voci: [
          CAMPO.numero('quota', 'Quota', { calcolo: 'Una quota di prova.' }),
          CAMPO.elenco('voci', 'Voci', { voci: [CAMPO.testo('codice', 'Codice'), CAMPO.url('logo', 'Logo')] }),
        ],
      }),
    ],
    leggi: async (_s, p, idGdo) => {
      const cerca = testo(p.cerca);
      const righe = await fonte.elementi(idGdo, cerca);
      return righe
        .filter(r => !cerca || String(r.codice).toLowerCase().includes(cerca.toLowerCase()))
        .map(r => conCampiLiberi({ ...r }, oggetto(r.installazione)));
    },
  },
  {
    codice: 'dettagli',
    titolo: 'Dettagli',
    descrizione: 'Le righe di un elemento.',
    parametri: [{ nome: 'id_elemento', tipo: 'testo', titolo: 'Elemento', obbligatorio: true, descrizione: 'L\'elemento.' }],
    campiLiberi: false,
    campi: [
      CAMPO.testo('id', 'Identificativo'), CAMPO.numero('pagina', 'Pagina'),
      CAMPO.numero('posizione.x', 'x'), CAMPO.numero('posizione.y', 'y'),
      CAMPO.testo('nota', 'Nota', { suRichiesta: true }),
    ],
    leggi: async (_s, p, idGdo) => fonte.dettagli(idGdo, String(p.id_elemento)) as Promise<unknown[]>,
  },
  {
    codice: 'scheda',
    titolo: 'Scheda',
    descrizione: 'La scheda di un elemento: al più una riga.',
    parametri: [{ nome: 'id_elemento', tipo: 'testo', titolo: 'Elemento', obbligatorio: true, descrizione: 'L\'elemento.' }],
    campiLiberi: false,
    rigaUnica: true,
    campi: [CAMPO.testo('id', 'Identificativo'), CAMPO.numero('righe', 'Righe')],
    // Un elemento che non c'è non ha la scheda: nessuna riga, non un errore
    leggi: async (_s, p, idGdo) => {
      const righe = await fonte.dettagli(idGdo, String(p.id_elemento)).catch(() => []);
      return righe.length > 1 ? [{ id: p.id_elemento, righe: righe.length }] : [];
    },
  },
  {
    codice: 'eventi',
    titolo: 'Eventi',
    descrizione: 'Gli eventi di un luogo, letti per date.',
    parametri: [{ nome: 'luogo', tipo: 'testo', titolo: 'Luogo', obbligatorio: true, descrizione: 'Il luogo.' }],
    campiLiberi: false,
    validita: { dal: 'valida_dal', al: 'valida_al', chiave: 'id' },
    campi: [CAMPO.testo('id', 'Identificativo'), CAMPO.data('valida_dal', 'Dal'), CAMPO.data('valida_al', 'Al')],
    leggi: async (_s, p, idGdo) => fonte.eventi(idGdo, String(p.luogo)) as Promise<unknown[]>,
  },
  {
    codice: 'costosi',
    titolo: 'Costosi',
    descrizione: 'Righe con un campo che costa: si calcola solo per la pagina restituita.',
    parametri: [],
    campiLiberi: false,
    campi: [
      CAMPO.testo('id', 'Identificativo'),
      CAMPO.testo('immagine', 'Immagine', { dopoLaPagina: true, calcolo: 'Un\'immagine calcolata solo per la pagina restituita.' }),
    ],
    leggi: async () => ['c1', 'c2', 'c3'].map(id => ({ id, immagine: null })),
    completaPagina: async (_s, righe, _idGdo, opzioni) => {
      if (!opzioni.chiesto('immagine')) return righe;
      return Promise.all(righe.map(async r => ({ ...(r as Riga), immagine: await fonte.immagine(String((r as Riga).id)) })));
    },
  },
];
