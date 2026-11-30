import type { SorgentiDati } from './catalogoDatiApi';

/**
 * Dati d'esempio per le chiavi di prova (spec fidelity/api-per-gdo): inventati, fissi, senza nessun legame con
 * i dati veri di una GDO. Passano dalla stessa pipeline dei dati veri (campi, calcolati, dati collegati, errori,
 * limiti), così chi integra prova tutto senza toccare niente di reale.
 */

const AREE = [{ id: 'prova-area-1', nome: 'Area Nord (esempio)' }, { id: 'prova-area-2', nome: 'Area Sud (esempio)' }];
const CANALI = [{ id: 'prova-canale-1', nome: 'Superstore (esempio)' }, { id: 'prova-canale-2', nome: 'Convenienza (esempio)' }];

const PROMOZIONI = [
  { id: 'prova-promo-1', nome: 'Autunno (esempio)', validitaDal: '2026-10-01', validitaAl: '2026-10-31', codiceIniziativa: 'ES01', periodo: 'attivi' },
  { id: 'prova-promo-2', nome: 'Inverno (esempio)', validitaDal: '2026-12-01', validitaAl: '2026-12-31', codiceIniziativa: 'ES02', periodo: 'prossimi' },
  { id: 'prova-promo-3', nome: 'Estate (esempio)', validitaDal: '2026-06-01', validitaAl: '2026-06-30', codiceIniziativa: 'ES00', periodo: 'storico' },
];

const copertina = (n: number) => ({ id: `prova-file-${n}`, nome: `copertina-${n}`, tipoExport: 'VOL', mime: 'application/pdf', pagine: 16, anteprima: `/olimpo/materiali/getThumbnailMaterialePdfs?id=prova-${n}` });

const KIT = PROMOZIONI.flatMap((p, i) => [
  { id: `prova-kit-${i * 2 + 1}`, titolo: `${p.nome} - ${CANALI[0].nome}`, promo: p, area: AREE[0], canale: CANALI[0], numeroFile: 2, copertina: copertina(i * 2 + 1) },
  { id: `prova-kit-${i * 2 + 2}`, titolo: `${p.nome} - ${CANALI[1].nome}`, promo: p, area: AREE[1], canale: CANALI[1], numeroFile: 1, copertina: copertina(i * 2 + 2) },
]);

const corrisponde = (valore: unknown, voluto: unknown): boolean => typeof voluto !== 'string' || voluto === '' || String(valore ?? '') === voluto;
const contiene = (testi: unknown[], cerca: unknown): boolean =>
  typeof cerca !== 'string' || cerca === '' || testi.some(t => String(t ?? '').toLowerCase().includes(cerca.toLowerCase()));

const kitFiltrati = (f: Record<string, unknown>) =>
  KIT.filter(k => k.promo.periodo === (f.periodo ?? 'attivi') && corrisponde(k.promo.id, f.idPromo) && corrisponde(k.area.id, f.idArea) && corrisponde(k.canale.id, f.idCanale) && contiene([k.titolo, k.promo.nome], f.cerca))
    // La promo esce com'è nei dati veri: senza il periodo, che qui serve solo a filtrare
    .map(({ promo: { periodo: _p, ...promo }, ...resto }) => ({ ...resto, promo }));

const PUNTI_VENDITA = [
  { id: 'prova-pv-1', nome: 'Punto vendita Rosa (esempio)', ragioneSociale: 'Esempio Uno Srl', indirizzo: 'Via Esempio 1', cap: '00100', citta: 'Roma', provincia: 'RM', regione: 'Lazio', telefono: '000 000001', canale: { id: CANALI[0].id, nome: CANALI[0].nome, codice: 'SS' }, area: { id: AREE[1].id, nome: AREE[1].nome, codice: 'S' }, meta: {}, coordinate: { lat: 41.9, lon: 12.5 } },
  { id: 'prova-pv-2', nome: 'Punto vendita Verde (esempio)', ragioneSociale: 'Esempio Due Srl', indirizzo: 'Via Esempio 2', cap: '20100', citta: 'Milano', provincia: 'MI', regione: 'Lombardia', telefono: '000 000002', canale: { id: CANALI[1].id, nome: CANALI[1].nome, codice: 'CV' }, area: { id: AREE[0].id, nome: AREE[0].nome, codice: 'N' }, meta: {}, coordinate: { lat: 45.46, lon: 9.19 } },
  { id: 'prova-pv-3', nome: 'Punto vendita Blu (esempio)', ragioneSociale: 'Esempio Tre Srl', indirizzo: 'Via Esempio 3', cap: '10100', citta: 'Torino', provincia: 'TO', regione: 'Piemonte', telefono: null, canale: { id: CANALI[0].id, nome: CANALI[0].nome, codice: 'SS' }, area: { id: AREE[0].id, nome: AREE[0].nome, codice: 'N' }, meta: {}, coordinate: null },
];

const PRODOTTI = [
  { descrizione: 'Pasta di semola 500 g (esempio)', dataFields: { prezzo: '0,89', barrato: '1,19', marca: 'Marca Uno', reparto: 'Alimentari' } },
  { descrizione: 'Olio extravergine 1 l (esempio)', dataFields: { prezzo: '5,99', barrato: '7,49', marca: 'Marca Due', reparto: 'Alimentari' } },
  { descrizione: 'Detersivo piatti 750 ml (esempio)', dataFields: { prezzo: '1,49', barrato: '', marca: 'Marca Tre', reparto: 'Casa' } },
  { descrizione: 'Biscotti frollini 800 g (esempio)', dataFields: { prezzo: '2,29', barrato: '2,99', marca: 'Marca Quattro', reparto: 'Alimentari' } },
];

/** Le sorgenti d'esempio: stessa forma di quelle vere. */
export const SORGENTI_PROVA: SorgentiDati = {
  consultazione: {
    getVolantini: async filtri => {
      const kit = kitFiltrati(filtri);
      return { kit, totale: kit.length };
    },
    getPromozioniVolantini: async filtri => {
      const promozioni = PROMOZIONI
        .filter(p => p.periodo === (filtri.periodo ?? 'attivi') && corrisponde(p.id, filtri.idPromo) && contiene([p.nome], filtri.cerca) && (typeof filtri.anno !== 'number' || p.validitaDal.startsWith(String(filtri.anno))))
        .map(({ periodo: _p, ...promo }) => {
          const kit = KIT.filter(k => k.promo.id === promo.id);
          return { promo, copertina: kit[0]?.copertina ?? null, numeroKit: kit.length, kit: kit.map(k => ({ id: k.id, titolo: k.titolo, area: k.area, canale: k.canale, numeroFile: k.numeroFile, numeroPuntiVendita: 2, copertina: k.copertina })), numeroPuntiVendita: 2 };
        });
      return { promozioni, totale: promozioni.length };
    },
  },
  puntiVendita: {
    elenca: async () => PUNTI_VENDITA,
    volantiniAttivi: async (_idGdo, idPuntoVendita) =>
      PUNTI_VENDITA.some(p => p.id === idPuntoVendita)
        ? KIT.filter(k => k.promo.periodo === 'attivi').map(k => ({
          id_kit: k.id, titolo_kit: k.titolo, promo: { id: k.promo.id, nome: k.promo.nome, validita_dal: k.promo.validitaDal, validita_al: k.promo.validitaAl },
          files: [{ id: `${k.id}-f1`, nome: 'volantino.pdf', url: `/consultazione/file/${k.id}-f1`, url_download: `/consultazione/file/${k.id}-f1?scarica=1`, nome_download: 'volantino.pdf' }],
        }))
        : [],
  },
  insight: {
    getFlyerInsights: async idKit => ({
      guidIdKitRuntime: idKit, totaleReferenze: PRODOTTI.length, totalePagine: 4,
      contesto: { titolo: `Volantino ${idKit} (esempio)`, nomePromo: 'Autunno (esempio)', validitaDal: '2026-10-01', validitaAl: '2026-10-31' },
      referenze: PRODOTTI.map((p, i) => ({ id: `${idKit}-ref-${i + 1}`, descrizione: p.descrizione, prezzo: p.dataFields.prezzo, reparto: p.dataFields.reparto, posizione: { pag: Math.floor(i / 2) + 1, x: 10, y: 10, w: 200, h: 150, wPage: 600, hPage: 800, percIngombro: 6.2, aspectRatio: 1.33 } })),
    }),
    edizionePrecedente: async idKit => (idKit === 'prova-kit-1'
      ? { edizione: { idKit: 'prova-kit-5', titolo: 'Estate (esempio)', idPromo: 'prova-promo-3', nomePromo: 'Estate (esempio)', area: AREE[0].nome, canale: CANALI[0].nome, validitaDal: '2026-06-01', validitaAl: '2026-06-30', storico: true }, sintesi: { referenze: { attuale: 4, precedente: 3, differenza: 1 }, scontoMedio: { attuale: 22.5, precedente: 18, differenza: 4.5 } }, prodottiEntrati: [], prodottiUsciti: [] }
      : null),
  },
  esterne: {
    getRefs: async () => ({
      risposta: PROMOZIONI.filter(p => p.periodo === 'attivi').map(p => ({
        id_promo: p.id, nome_promo: p.nome, validita_dal: p.validitaDal, validita_al: p.validitaAl,
        kit: KIT.filter(k => k.promo.id === p.id).map(k => ({ id_kit: k.id, id_template: 'prova-template-1', referenze: PRODOTTI })),
      })),
    }),
    getFiles: async () => ({ files: KIT.map(k => ({ id: `${k.id}-f1`, nome: `${k.titolo}.pdf`, tipo_export: 'VOL' })) }),
  },
};
