import { NotFoundError } from '../../../lib/errors';
import type { SorgentiDati } from './catalogoDatiApi';

/**
 * Dati d'esempio per le chiavi di prova (spec fidelity/api-per-gdo): inventati, fissi, senza nessun legame con
 * i dati veri di una GDO. Le sorgenti d'esempio hanno la stessa forma di quelle vere e passano dalla stessa
 * pipeline (traduzione nella forma comune, campi, calcolati, dati collegati, errori, limiti), così chi integra
 * prova tutto senza toccare niente di reale.
 */

const AREE = [{ id: 'prova-area-1', nome: 'Area Nord (esempio)' }, { id: 'prova-area-2', nome: 'Area Sud (esempio)' }];
const CANALI = [{ id: 'prova-canale-1', nome: 'Superstore (esempio)' }, { id: 'prova-canale-2', nome: 'Convenienza (esempio)' }];

const PROMOZIONI = [
  { id: 'prova-promo-1', nome: 'Autunno (esempio)', validitaDal: '2026-10-01', validitaAl: '2026-10-31', codiceIniziativa: 'ES01', periodo: 'attivi', stato: 'VALIDA' },
  { id: 'prova-promo-2', nome: 'Inverno (esempio)', validitaDal: '2026-12-01', validitaAl: '2026-12-31', codiceIniziativa: 'ES02', periodo: 'prossimi', stato: 'PIANIFICATA' },
  { id: 'prova-promo-3', nome: 'Estate (esempio)', validitaDal: '2026-06-01', validitaAl: '2026-06-30', codiceIniziativa: 'ES00', periodo: 'storico', stato: 'ARCHIVIATA' },
];

const fileDelKit = (n: number) => ({ id: `prova-file-${n}`, nome: `volantino-${n}.pdf`, tipoExport: 'VOL', mime: 'application/pdf', pagine: 4, anteprima: `/olimpo/materiali/getThumbnailMaterialePdfs?id=prova-${n}` });

const KIT = PROMOZIONI.flatMap((p, i) => [
  { id: `prova-kit-${i * 2 + 1}`, titolo: `${p.nome} - ${CANALI[0].nome}`, promo: p, area: AREE[0], canale: CANALI[0], numeroFile: 1, copertina: fileDelKit(i * 2 + 1) },
  { id: `prova-kit-${i * 2 + 2}`, titolo: `${p.nome} - ${CANALI[1].nome}`, promo: p, area: AREE[1], canale: CANALI[1], numeroFile: 1, copertina: fileDelKit(i * 2 + 2) },
]);

/** La promozione come la dà la consultazione: senza periodo e stato, che qui servono solo a filtrare, e senza il codice (lo dà la libreria). */
const promoConsultazione = ({ periodo: _p, stato: _s, codiceIniziativa: _c, ...promo }: (typeof PROMOZIONI)[number]) => promo;

const corrisponde = (valore: unknown, voluto: unknown): boolean => typeof voluto !== 'string' || voluto === '' || String(valore ?? '') === voluto;
const contiene = (testi: unknown[], cerca: unknown): boolean =>
  typeof cerca !== 'string' || cerca === '' || testi.some(t => String(t ?? '').toLowerCase().includes(cerca.toLowerCase()));

/** Come il filtro SQL delle sorgenti vere: la validità della promozione tocca almeno un giorno dell'intervallo. */
const nellIntervallo = (p: (typeof PROMOZIONI)[number], dal: unknown, al: unknown): boolean =>
  (typeof dal !== 'string' || p.validitaAl >= dal) && (typeof al !== 'string' || p.validitaDal <= al);

const kitFiltrati = (f: Record<string, unknown>) =>
  KIT.filter(k => k.promo.periodo === (f.periodo ?? 'attivi') && corrisponde(k.promo.id, f.idPromo) && corrisponde(k.area.id, f.idArea) && corrisponde(k.canale.id, f.idCanale)
    && contiene([k.titolo, k.promo.nome], f.cerca) && nellIntervallo(k.promo, f.validaDal, f.validaAl))
    .map(k => ({ ...k, promo: promoConsultazione(k.promo) }));

/** Un PDF d'esempio di una pagina, uguale per ogni file di prova. */
const PDF_DI_PROVA = Buffer.from([
  '%PDF-1.4',
  '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
  '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
  '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
  '4 0 obj << /Length 52 >> stream',
  'BT /F1 24 Tf 72 760 Td (Volantino (esempio)) Tj ET',
  'endstream endobj',
  '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  'trailer << /Root 1 0 R >>',
  '%%EOF',
].join('\n'), 'latin1');

const kitDiProva = (id: string) => {
  const kit = KIT.find(k => k.id === id);
  if (!kit) throw new NotFoundError({ message: 'Volantino non disponibile', entityType: 'KitRuntime', entityId: id });
  return kit;
};

const PUNTI_VENDITA = [
  { id: 'prova-pv-1', nome: 'Punto vendita Rosa (esempio)', ragioneSociale: 'Esempio Uno Srl', indirizzo: 'Via Esempio 1', cap: '00100', citta: 'Roma', provincia: 'RM', regione: 'Lazio', telefono: '000 000001', canale: { id: CANALI[0].id, nome: CANALI[0].nome, codice: 'SS' }, area: { id: AREE[1].id, nome: AREE[1].nome, codice: 'S' }, meta: { codice_negozio: 'ES-001' }, coordinate: { lat: 41.9, lon: 12.5 } },
  { id: 'prova-pv-2', nome: 'Punto vendita Verde (esempio)', ragioneSociale: 'Esempio Due Srl', indirizzo: 'Via Esempio 2', cap: '20100', citta: 'Milano', provincia: 'MI', regione: 'Lombardia', telefono: '000 000002', canale: { id: CANALI[1].id, nome: CANALI[1].nome, codice: 'CV' }, area: { id: AREE[0].id, nome: AREE[0].nome, codice: 'N' }, meta: { codice_negozio: 'ES-002' }, coordinate: { lat: 45.46, lon: 9.19 } },
  { id: 'prova-pv-3', nome: 'Punto vendita Blu (esempio)', ragioneSociale: 'Esempio Tre Srl', indirizzo: 'Via Esempio 3', cap: '10100', citta: 'Torino', provincia: 'TO', regione: 'Piemonte', telefono: null, canale: { id: CANALI[0].id, nome: CANALI[0].nome, codice: 'SS' }, area: { id: AREE[0].id, nome: AREE[0].nome, codice: 'N' }, meta: {}, coordinate: null },
];

const PRODOTTI = [
  { nome: 'Pasta di semola (esempio)', marca: 'Marca Uno', formato: '500 g', prezzo: 0.89, barrato: 1.19, sconto: 25.21, meccanica: 'sconto', reparto: { codice: '10', descrizione: 'Alimentari (esempio)' } },
  { nome: 'Olio extravergine (esempio)', marca: 'Marca Due', formato: '1 l', prezzo: 5.99, barrato: 7.49, sconto: 20.03, meccanica: 'sconto', reparto: { codice: '10', descrizione: 'Alimentari (esempio)' } },
  { nome: 'Detersivo piatti (esempio)', marca: 'Marca Tre', formato: '750 ml', prezzo: 1.49, barrato: null, sconto: null, meccanica: 'fidelity', reparto: { codice: '20', descrizione: 'Casa (esempio)' } },
  { nome: 'Biscotti frollini (esempio)', marca: null, formato: '800 g', prezzo: 2.29, barrato: 2.99, sconto: 23.41, meccanica: 'sconto', reparto: null, sottocosto: true },
];

/** La linea del distributore d'esempio: la porta il primo prodotto. */
const LINEA_DI_PROVA = { sigla: 'linea_esempio', nome: 'Linea Uno (esempio)' };

/** I box degli insight di un volantino d'esempio: due per pagina. */
const boxDelKit = (idKit: string) => PRODOTTI.map((p, i) => ({
  id: `${idKit}-ref-${i + 1}`, codiceBox: `ES${i + 1}`, pagina: Math.floor(i / 2) + 1,
  geometria: { x: i % 2 === 0 ? 0.05 : 0.5, y: 0.1, w: 0.4, h: 0.3 }, spazio: 12.123456,
  nome: p.nome, marca: p.marca, formato: p.formato, prezzo: p.prezzo, barrato: p.barrato, sconto: p.sconto,
  prezzoAlKg: null, punti: null, sottocosto: p.sottocosto === true, meccanica: p.meccanica, reparto: p.reparto, linea: i === 0 ? LINEA_DI_PROVA : null,
  foto: [`/olimpo/foto/getThumbNailOnDemand?guidId=prova-foto-${i + 1}`],
  idReferenze: [`${idKit}-ref-${i + 1}`],
  dettaglioProdotti: [{ nome: p.nome, marca: p.marca, formato: p.formato, gusto: null, codice: `ES-${i + 1}`, ean: [`000000000000${i + 1}`] }],
}));

const gruppoDiProva = (chiave: string, etichetta: string, referenze: number) => ({ chiave, etichetta, referenze, spazio: 24.25, quotaReferenze: referenze * 25, quotaSpazio: referenze * 25 });

/** Le sorgenti d'esempio: stessa forma di quelle vere. */
export const SORGENTI_PROVA: SorgentiDati = {
  consultazione: {
    getVolantini: async filtri => {
      const kit = kitFiltrati(filtri);
      return { kit, totale: kit.length };
    },
    getPromozioniVolantini: async filtri => {
      const promozioni = PROMOZIONI
        .filter(p => p.periodo === (filtri.periodo ?? 'attivi') && corrisponde(p.id, filtri.idPromo) && contiene([p.nome], filtri.cerca) && nellIntervallo(p, filtri.validaDal, filtri.validaAl))
        // Come le vere: tutti i volantini della promozione nel numero, solo quelli che corrispondono ai filtri nei kit
        .map(p => ({ promo: promoConsultazione(p), numeroKit: KIT.filter(k => k.promo.id === p.id).length, kit: kitFiltrati({ ...filtri, idPromo: p.id }), numeroPuntiVendita: 2 }))
        .filter(p => p.kit.length > 0);
      return { promozioni, totale: promozioni.length };
    },
    getVolantino: async idVolantino => {
      const kit = kitDiProva(idVolantino);
      return { id: kit.id, titolo: kit.titolo, promo: promoConsultazione(kit.promo), area: kit.area, canale: kit.canale, file: [kit.copertina] };
    },
    scaricaFile: async idFile => {
      const file = KIT.find(k => k.copertina.id === idFile)?.copertina;
      if (!file) throw new NotFoundError({ message: 'File non disponibile', entityType: 'FileRuntime', entityId: idFile });
      return { nome: file.nome, mime: file.mime, contenuto: PDF_DI_PROVA };
    },
  },
  puntiVendita: {
    elenca: async () => PUNTI_VENDITA,
    // Ogni punto vendita d'esempio ha i volantini d'esempio di ogni periodo nell'intervallo, così nessuno resta vuoto
    volantiniNellIntervallo: async (_idGdo, idPuntoVendita, { dal, al }) => {
      if (!PUNTI_VENDITA.some(p => p.id === idPuntoVendita)) throw new NotFoundError({ message: 'Punto vendita non trovato', entityType: 'PuntoVendita', entityId: idPuntoVendita });
      return KIT.filter(k => nellIntervallo(k.promo, dal, al)).map(k => ({
        id_kit: k.id, titolo_kit: k.titolo,
        promo: { id: k.promo.id, nome: k.promo.nome, stato: k.promo.stato, validita_dal: k.promo.validitaDal, validita_al: k.promo.validitaAl },
        files: [],
      }));
    },
  },
  insight: {
    getFlyerInsights: async idKit => {
      kitDiProva(idKit);
      return {
        guidIdKitRuntime: idKit, totaleReferenze: PRODOTTI.length, totalePagine: 2,
        box: boxDelKit(idKit),
        sintesi: { referenze: 4, box: 4, pagine: 2, scontoMedio: 22.88, boxConSconto: 3, quotaFidelity: 25, sottocosto: 1, marche: 3, copertura: { prezzo: 100, marca: 75, reparto: 75, geometria: 100 } },
        lineeDistributore: {
          quotaSpazio: 25, quotaBox: 25, box: 1,
          linee: [{ ...LINEA_DI_PROVA, colore: null, logo: '/olimpo/foto/getThumbNailOnDemand?guidId=prova-logo-1', box: 1, referenze: 1, quotaSpazio: 25, scontoMedio: 25.21 }],
          bolli: [{ sigla: 'bollo_esempio', nome: 'Bollo (esempio)', logo: null, box: 1 }],
        },
        menabo: { pagine: [{ pagina: 1, sezione: 'ES-ESEMPIO_uno', nome: 'Esempio uno' }, { pagina: 2, sezione: 'ES-ESEMPIO_uno', nome: 'Esempio uno' }] },
        spazio: {
          perReparto: [gruppoDiProva('10', 'Alimentari (esempio)', 2), gruppoDiProva('20', 'Casa (esempio)', 1), gruppoDiProva('', 'Reparto non indicato', 1)],
          perMeccanica: [gruppoDiProva('sconto', 'Sconto', 3), gruppoDiProva('fidelity', 'Prezzo Fidelity', 1)],
          perMarca: [gruppoDiProva('MARCA UNO', 'Marca Uno', 1), gruppoDiProva('MARCA DUE', 'Marca Due', 1), gruppoDiProva('', 'Marca non indicata', 1)],
        },
        prezziSconti: {
          perReparto: [{ chiave: '10', etichetta: 'Alimentari (esempio)', box: 2, scontoMedio: 22.62 }],
          perMeccanica: [{ chiave: 'sconto', etichetta: 'Sconto', box: 3, scontoMedio: 22.88 }],
        },
        marche: { elenco: [{ chiave: 'MARCA UNO', nome: 'Marca Uno', box: 1, scontoMedio: 25.21 }] },
      };
    },
    edizionePrecedente: async idKit => (kitDiProva(idKit).id === 'prova-kit-1'
      ? {
        edizione: { idKit: 'prova-kit-5', titolo: 'Estate (esempio)', idPromo: 'prova-promo-3', nomePromo: 'Estate (esempio)', area: AREE[0].nome, canale: CANALI[0].nome, validitaDal: '2026-06-01', validitaAl: '2026-06-30', storico: true },
        sintesi: { referenze: { attuale: 4, precedente: 3, differenza: 1 }, box: { attuale: 4, precedente: 3, differenza: 1 }, scontoMedio: { attuale: 22.5, precedente: 18, differenza: 4.5 } },
        spazioPerReparto: [{ chiave: '10', etichetta: 'Alimentari (esempio)', attuale: 50, precedente: 40 }],
        prodottiEntrati: [{ chiave: 'es-1', nome: 'Pasta di semola (esempio)', marca: 'Marca Uno', prezzo: 0.89, sconto: 25.21 }],
        prodottiUsciti: [],
      }
      : null),
    datiInstallazione: async idKit => new Map(boxDelKit(kitDiProva(idKit).id).map((b, i) => [b.id, { campo_esempio: `valore ${i + 1} (esempio)` }] as const)),
  },
  codiceIniziativa: nome => PROMOZIONI.find(p => p.nome === nome)?.codiceIniziativa ?? null,
};
