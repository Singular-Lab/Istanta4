import type { SorgentiDati, VolantinoLetto } from './catalogoDatiApi';
import { urlFotoOlimpo } from './urlOlimpo';

/**
 * Dati d'esempio per le chiavi di prova (spec fidelity/api-per-gdo): inventati, fissi, senza nessun legame con
 * i dati veri di una GDO. Le sorgenti d'esempio hanno la stessa forma di quelle vere e passano dalla stessa
 * pipeline (traduzione nella forma comune, campi, calcolati, errori, limiti), così chi integra prova tutto
 * senza toccare niente di reale.
 */

/** L'EAN d'esempio: è nei volantini d'esempio, una volta come primo prodotto del box e una no. */
export const EAN_DI_PROVA = '8000000000017';

/** Un EAN d'esempio che sta sempre in un box con un altro prodotto davanti. */
const EAN_SECONDO_DI_PROVA = '8000000000024';

const VOLANTINI: readonly VolantinoLetto[] = [
  { id: 'prova-kit-1', titolo: 'Estate (esempio) - Superstore', idPromo: 'prova-promo-1', nomePromo: 'Estate (esempio)', statoPromo: 'ARCHIVIATA', validitaDal: '2026-06-01', validitaAl: '2026-06-30', idArea: 'prova-area-1', area: 'Area Nord (esempio)', idCanale: 'prova-canale-1', canale: 'Superstore (esempio)' },
  { id: 'prova-kit-2', titolo: 'Autunno (esempio) - Superstore', idPromo: 'prova-promo-2', nomePromo: 'Autunno (esempio)', statoPromo: 'VALIDA', validitaDal: '2026-10-01', validitaAl: '2026-10-31', idArea: 'prova-area-1', area: 'Area Nord (esempio)', idCanale: 'prova-canale-1', canale: 'Superstore (esempio)' },
  { id: 'prova-kit-3', titolo: 'Inverno (esempio) - Convenienza', idPromo: 'prova-promo-3', nomePromo: 'Inverno (esempio)', statoPromo: 'PIANIFICATA', validitaDal: '2026-12-01', validitaAl: '2026-12-31', idArea: 'prova-area-2', area: 'Area Sud (esempio)', idCanale: 'prova-canale-2', canale: 'Convenienza (esempio)' },
];

const CODICI_INIZIATIVA: Readonly<Record<string, string>> = { 'Estate (esempio)': 'ES00', 'Autunno (esempio)': 'ES01', 'Inverno (esempio)': 'ES02' };

/** La miniatura d'esempio: un WebP grigio di 4 pixel per lato, uguale per ogni foto. */
const MINIATURA_DI_PROVA = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoEAAQAAsBMJaQAA3AA/vAnAAA=';

/** Il ritaglio d'esempio: un JPEG grigio di 6 per 4 pixel, uguale per ogni box. */
const RITAGLIO_DI_PROVA = 'data:image/jpeg;base64,/9j/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAEAAYDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAv/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ALkAhf/Z';

/** Il PDF d'esempio di ogni volantino: finto, non porta a nessun PDF vero. */
const PDF_DI_PROVA: Readonly<Record<string, string>> = { 'prova-kit-1': 'prova-pdf-1', 'prova-kit-2': 'prova-pdf-2', 'prova-kit-3': 'prova-pdf-3' };

/** Le foto d'esempio, per EAN: finte, non portano a nessuna foto vera. L'EAN secondo ha la sua solo qui. */
const FOTO_DI_PROVA: Readonly<Record<string, string>> = { [EAN_DI_PROVA]: 'prova-foto-1', [EAN_SECONDO_DI_PROVA]: 'prova-foto-3' };

const fotoDiProva = (guid: string | null) => (guid ? urlFotoOlimpo(guid, { performante: true }) : null);

/**
 * I campi dell'installazione d'esempio di ogni prodotto, per codice: inventati, con nomi come quelli veri (anche
 * non in snake_case), perché le righe d'esempio abbiano i campi dell'installazione come quelle vere.
 */
const DATI_DI_PROVA: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  'ES-1': {
    codice_referenza: 'ES-1', ean_referenza: EAN_DI_PROVA, descrizione_uno: 'Pasta di semola (esempio)', descrizione_due: 'Marca Uno', descrizione_quattro: '500 g', reparto: 10,
    sezione: 'DISPENSA (ESEMPIO)', sez_data: 'Dal 1 al 14 giugno (esempio)', combinazioneAssegnata: 'ESEMPIO_SCONTO', mastro: 'A-Esempio', ruolo: 'star', boll_ruolo: 'boll_STAR',
    descrizione_peso: 0.5, descrizione_unita_misura: 'Kg', prezzo_offerta_kgl: 1.78, prezzo_anziche_kgl: 2.38, sconto_effettivo: 25.21, sconto_MM: 0,
  },
  'ES-2': { codice_referenza: 'ES-2', ean_referenza: '8000000000031', descrizione_uno: 'Olio extravergine (esempio)', descrizione_due: 'Marca Due', descrizione_quattro: '1 l', reparto: 10, sezione: 'DISPENSA (ESEMPIO)', combinazioneAssegnata: 'ESEMPIO_FIDELITY' },
  'ES-3': { codice_referenza: 'ES-3', ean_referenza: EAN_SECONDO_DI_PROVA, descrizione_uno: 'Olio di semi (esempio)', descrizione_due: 'Marca Due', descrizione_quattro: '1 l', reparto: 10, prezzo: 3.49, sezione: 'DISPENSA (ESEMPIO)', combinazioneAssegnata: 'ESEMPIO_FIDELITY' },
};

/** Un prodotto d'esempio; senza un prezzo suo vale quello del box, come per i dati veri. */
const prodotto = (nome: string, marca: string | null, formato: string, codice: string, ean: string, foto: string | null, prezzo: number | null = null) =>
  ({ chiave: `c-${codice}`, nome, marca, formato, gusto: null, codice, ean: [ean], prezzo, settore: null, segmento: null, tema: null, ruolo: null, foto: fotoDiProva(foto) });

/**
 * I box d'esempio di un volantino: la pasta con l'EAN d'esempio e la sua foto, e un box doppio con l'altro EAN
 * dietro, una variante senza foto sua nel box e con un prezzo suo.
 */
const boxDelVolantino = (idKit: string, n: number) => [
  {
    id: `${idKit}-box-1`, codiceBox: 'ES1', pagina: 1, geometria: { x: 0.05, y: 0.1, w: 0.4, h: 0.3 }, spazio: 12,
    nome: 'Pasta di semola (esempio)', marca: 'Marca Uno', formato: '500 g',
    prezzo: [0.99, 0.89, 0.79][n] ?? 0.89, barrato: 1.19, sconto: [16.81, 25.21, 33.61][n] ?? 25.21,
    prezzoAlKg: '€ 1,78 al kg', punti: null, sottocosto: n === 2, meccanica: 'sconto',
    reparto: { codice: '10', descrizione: 'Alimentari (esempio)' }, linea: null,
    dettaglioProdotti: [prodotto('Pasta di semola (esempio)', 'Marca Uno', '500 g', 'ES-1', EAN_DI_PROVA, 'prova-foto-1')],
  },
  {
    id: `${idKit}-box-2`, codiceBox: 'ES2', pagina: 2, geometria: { x: 0.5, y: 0.1, w: 0.4, h: 0.3 }, spazio: 12,
    nome: 'Olio extravergine (esempio)', marca: 'Marca Due', formato: '1 l',
    prezzo: 5.99, barrato: 7.49, sconto: 20.03, prezzoAlKg: null, punti: null, sottocosto: false, meccanica: 'fidelity',
    reparto: { codice: '10', descrizione: 'Alimentari (esempio)' }, linea: { sigla: 'linea_esempio', nome: 'Linea Uno (esempio)' },
    dettaglioProdotti: [
      prodotto('Olio extravergine (esempio)', 'Marca Due', '1 l', 'ES-2', '8000000000031', 'prova-foto-2'),
      prodotto('Olio di semi (esempio)', 'Marca Due', '1 l', 'ES-3', EAN_SECONDO_DI_PROVA, null, 3.49),
    ],
  },
];

/** Le sorgenti d'esempio: stessa forma di quelle vere. */
export const SORGENTI_PROVA: SorgentiDati = {
  volantini: {
    // Come le vere: il filtro largo, poi il dato confronta l'EAN esatto nei box
    conEan: async (_idGdo, ean, { dal, al }) => ([EAN_DI_PROVA, EAN_SECONDO_DI_PROVA].includes(ean)
      ? VOLANTINI.filter(v => (dal === null || (v.validitaAl ?? '9999-12-31') >= dal) && (al === null || (v.validitaDal ?? '0000-01-01') <= al))
      : []),
    fotoDellEan: async (_idGdo, ean) => FOTO_DI_PROVA[ean] ?? null,
    pdf: async idVolantini => new Map(idVolantini.flatMap(id => (PDF_DI_PROVA[id] ? [[id.toLowerCase(), { idOlimpo: PDF_DI_PROVA[id], pagine: 4 }] as const] : []))),
  },
  insight: {
    // Come le vere: per ogni volantino d'esempio solo i box con l'EAN, con i campi del prodotto che lo ha; un volantino senza non compare
    boxConEan: async (idKit, ean) => new Map(VOLANTINI.flatMap((v, n) => {
      if (!idKit.includes(v.id)) return [];
      const box = boxDelVolantino(v.id, n).flatMap(singolo => {
        const conEan = singolo.dettaglioProdotti.find(p => p.ean.includes(ean));
        return conEan ? [{ ...singolo, datiDellEan: DATI_DI_PROVA[conEan.codice] ?? null }] : [];
      });
      return box.length > 0 ? [[v.id.toLowerCase(), box] as const] : [];
    })),
  },
  immagini: { miniatura: async () => MINIATURA_DI_PROVA, ritaglio: async () => RITAGLIO_DI_PROVA },
  codiceIniziativa: nome => CODICI_INIZIATIVA[nome] ?? null,
};
