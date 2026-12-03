import { periodoConsultazioneDellaPromo } from "../../../../lib/consultazione/periodi.js";
import { nomeVolantino } from "../../../../lib/insightVolantino/nome.js";
import { richiesta } from "../../utils/apiQuery.js";
import {
  CAMPO,
  MAX_RIGHE_LETTE,
  arrotonda,
  campiPromozione,
  campiRiferimento,
  elenco,
  intero,
  numero,
  oggetto,
  percentuale,
  promozione,
  riferimento,
  testo,
  type DatoApi,
  type OpzioniLettura,
  type RichiestaRitaglio,
  type SorgentiDati,
  type VolantinoLetto,
} from "../../utils/catalogoDatiApi.js";
import { ANCORE_DATA } from "../../utils/dateDinamicheApi.js";
import { EAN_DI_PROVA } from "../../utils/datiProvaApi.js";
import { ErroreApi } from "../../utils/erroriApi.js";
import { inParallelo } from "../../utils/incorporaDatiApi.js";
import { eanDi } from "../../utils/insightVolantino.js";
import { urlOlimpo } from "../../utils/urlOlimpo.js";

/**
 * I dati delle API che solo Conad CNO ha (spec fidelity/api-per-gdo, "Storia di una referenza per EAN"):
 * li dichiara la sua libreria agenzia, e un'altra installazione non li vede.
 *
 * storia_referenza: dato un EAN, ogni box dei volantini pubblicati della GDO che lo contiene, dal più
 * vecchio, con il box com'era stampato, l'immagine della pagina e il box ritagliato da quella pagina.
 * I box sono quelli degli insight del volantino (la stessa lettura della pagina, con la sua cache).
 */

/** Gli EAN hanno da 8 a 14 cifre (EAN-8, UPC-A, EAN-13, GTIN-14). */
const EAN_VALIDO = /^\d{8,14}$/;

/** Il ritaglio da fare dopo l'impaginazione: sta nella riga letta, ma non esce mai (non è un campo del catalogo). */
const DA_RITAGLIARE = Symbol("ritaglio da fare");

type RigaStoria = Record<string, unknown> & { [DA_RITAGLIARE]?: RichiestaRitaglio };

const eanRichiesto = (valore: unknown): string => {
  const ean = typeof valore === "string" ? valore.trim() : "";
  if (!EAN_VALIDO.test(ean)) return richiesta("ean deve essere un EAN di 8-14 cifre", "PARAMETRO_NON_VALIDO", "ean");
  return ean;
};

const giornoOppureNull = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** Gli EAN di un prodotto del box: già divisi dagli insight, o un testo con più EAN uniti. */
const eanDelProdotto = (v: unknown): string[] =>
  Array.isArray(v) ? v.flatMap(e => eanDi(testo(e))) : eanDi(testo(v));

/** Dalla promozione che inizia prima; a parità per codice del volantino. Senza data in fondo. */
const piuVecchioPrima = (a: VolantinoLetto, b: VolantinoLetto): number => {
  const da = a.validitaDal ?? "9999-12-31";
  const db = b.validitaDal ?? "9999-12-31";
  if (da !== db) return da < db ? -1 : 1;
  return a.titolo.localeCompare(b.titolo, "it");
};

const oltreIlTempo = (opzioni: OpzioniLettura | undefined, messaggio: string, parametro: string): void => {
  if (opzioni?.scadenza !== undefined && Date.now() > opzioni.scadenza) throw new ErroreApi(422, "BUDGET_SUPERATO", messaggio, parametro);
};

/** Le righe di un volantino: una per ogni box che ha un prodotto con l'EAN, nell'ordine delle pagine. */
const righeDelVolantino = (s: SorgentiDati, v: VolantinoLetto, insight: Record<string, unknown>, ean: string): RigaStoria[] => {
  const pdf = oggetto(insight.pdf);
  const idOlimpo = testo(pdf?.idOlimpoCloud);
  const paginePdf = intero(pdf?.pagine) ?? 0;
  const volantino = { id: v.id, codice: testo(v.titolo), nome: nomeVolantino({ insegna: v.canale, area: v.area, promo: v.nomePromo }) };
  const promo = promozione(s, { id: v.idPromo, nome: v.nomePromo, dal: v.validitaDal, al: v.validitaAl });
  const periodo = periodoConsultazioneDellaPromo(v.statoPromo) ?? null;

  return elenco(insight.box).flatMap((voce): RigaStoria[] => {
    const box = oggetto(voce) ?? {};
    const prodotti = elenco(box.dettaglioProdotti).map(p => oggetto(p) ?? {});
    const indice = prodotti.findIndex(p => eanDelProdotto(p.ean).includes(ean));
    if (indice < 0) return [];
    const referenza = prodotti[indice];
    const pagina = intero(box.pagina);
    const g = oggetto(box.geometria);
    const geometria = g ? { x: numero(g.x), y: numero(g.y), w: numero(g.w), h: numero(g.h) } : null;
    const reparto = oggetto(box.reparto);
    const linea = oggetto(box.linea);
    // La pagina c'è nel PDF quando il PDF non dice quante pagine ha, o ne ha abbastanza
    const conPagina = idOlimpo !== null && pagina !== null && pagina >= 1 && (paginePdf === 0 || pagina <= paginePdf);
    const riga: RigaStoria = {
      id: testo(box.id),
      ean,
      pilota: indice === 0,
      codice_referenza: testo(referenza.codice),
      nome: testo(referenza.nome),
      marca: testo(referenza.marca),
      formato: testo(referenza.formato),
      gusto: testo(referenza.gusto),
      periodo,
      promozione: promo,
      volantino,
      area: riferimento(v.idArea, v.area),
      canale: riferimento(v.idCanale, v.canale),
      pagina,
      codice_box: testo(box.codiceBox),
      prodotti_nel_box: prodotti.length,
      prezzo: numero(box.prezzo),
      prezzo_barrato: numero(box.barrato),
      sconto_percentuale: percentuale(box.sconto),
      prezzo_al_kg: testo(box.prezzoAlKg),
      punti: testo(box.punti),
      sottocosto: box.sottocosto === true,
      meccanica: testo(box.meccanica),
      reparto: reparto ? { codice: testo(reparto.codice), nome: testo(reparto.descrizione) } : null,
      linea: linea ? { codice: testo(linea.sigla), nome: testo(linea.nome) } : null,
      spazio_percentuale: percentuale(box.spazio),
      posizione: geometria
        ? { x: arrotonda(geometria.x, 4), y: arrotonda(geometria.y, 4), larghezza: arrotonda(geometria.w, 4), altezza: arrotonda(geometria.h, 4) }
        : null,
      immagine_pagina: conPagina ? urlOlimpo("/materiali/getThumbnailMaterialePdfs", { id: idOlimpo as string, page: pagina as number, dpi: 300 }) : null,
      ritaglio: null,
    };
    if (conPagina && geometria && [geometria.x, geometria.y, geometria.w, geometria.h].every(n => n !== null) && (geometria.w ?? 0) > 0 && (geometria.h ?? 0) > 0) {
      riga[DA_RITAGLIARE] = {
        idOlimpo: idOlimpo as string,
        pagina: pagina as number,
        geometria: { x: geometria.x as number, y: geometria.y as number, w: geometria.w as number, h: geometria.h as number },
      };
    }
    return [riga];
  }).sort((a, b) => ((a.pagina as number | null) ?? Number.MAX_SAFE_INTEGER) - ((b.pagina as number | null) ?? Number.MAX_SAFE_INTEGER));
};

const STORIA_REFERENZA: DatoApi = {
  codice: "storia_referenza",
  titolo: "Storia di una referenza",
  descrizione: "Dato un EAN, ogni prodotto (box) dei volantini pubblicati che lo contiene, attivi, prossimi o dello storico, dalla promozione che inizia prima: "
    + "promozione, volantino, pagina, il box com'era stampato (prezzi, sconto, meccanica), l'immagine della pagina e il box ritagliato da quella pagina, piccolo, in base64. "
    + `Con una chiave di prova risponde l'EAN d'esempio ${EAN_DI_PROVA}.`,
  parametri: [
    { nome: "ean", tipo: "testo", titolo: "EAN", obbligatorio: true, descrizione: "L'EAN della referenza, da 8 a 14 cifre. Vale anche quando è un prodotto del box diverso dal primo." },
    {
      nome: "dal", tipo: "data", titolo: "Dal",
      descrizione: `Facoltativo: solo i volantini la cui promozione è valida da questo giorno in poi. Una data AAAA-MM-GG o un'espressione (${ANCORE_DATA.join(", ")}, con scostamento come -90g, -1a).`,
    },
    { nome: "al", tipo: "data", titolo: "Al", descrizione: "Facoltativo: solo i volantini la cui promozione è valida fino a questo giorno. Stesse forme di dal." },
  ],
  campiLiberi: false,
  campi: [
    CAMPO.testo("id", "Identificativo del box nel volantino"),
    CAMPO.testo("ean", "EAN richiesto"),
    CAMPO.booleano("pilota", "L'EAN è del primo prodotto del box", { calcolo: "Vale true se la referenza con l'EAN è il prodotto pilota del box, false se è un altro prodotto dello stesso box." }),
    CAMPO.testo("codice_referenza", "Codice della referenza"),
    CAMPO.testo("nome", "Nome della referenza"), CAMPO.testo("marca", "Marca"), CAMPO.testo("formato", "Formato"), CAMPO.testo("gusto", "Gusto o variante"),
    CAMPO.testo("periodo", "Periodo (attivi, prossimi, storico)"),
    ...campiPromozione("promozione."),
    CAMPO.testo("volantino.id", "Volantino (id)"), CAMPO.testo("volantino.codice", "Codice del volantino"),
    CAMPO.testo("volantino.nome", "Nome del volantino", { calcolo: "Insegna e area (\"Superstore · Liguria\"); senza nessuna delle due, il nome della promozione." }),
    ...campiRiferimento("area", "Area"), ...campiRiferimento("canale", "Canale"),
    CAMPO.numero("pagina", "Pagina"), CAMPO.testo("codice_box", "Codice del box"),
    CAMPO.numero("prodotti_nel_box", "Prodotti nel box"),
    CAMPO.numero("prezzo", "Prezzo in euro", { calcolo: "Il prezzo stampato nel box; se il box stampa solo il prezzo barrato e lo sconto, quello che ne risulta, arrotondato al centesimo." }),
    CAMPO.numero("prezzo_barrato", "Prezzo barrato in euro"),
    CAMPO.numero("sconto_percentuale", "Sconto in %", { calcolo: "Lo sconto stampato nel box; se manca, quello fra prezzo e prezzo barrato, o quello dei dati della referenza." }),
    CAMPO.testo("prezzo_al_kg", "Prezzo al kg o al litro, come stampato"), CAMPO.testo("punti", "Punti o bollini, come stampati"),
    CAMPO.booleano("sottocosto", "Sottocosto"), CAMPO.testo("meccanica", "Meccanica (sconto, fidelity, punti…)"),
    CAMPO.testo("reparto.codice", "Reparto (codice)"), CAMPO.testo("reparto.nome", "Reparto (il nome per il marketing, se impostato)"),
    CAMPO.testo("linea.codice", "Private Label (codice)"), CAMPO.testo("linea.nome", "Private Label"),
    CAMPO.numero("spazio_percentuale", "Spazio occupato sulla pagina in %", { calcolo: "Larghezza per altezza del riquadro del box, in % della pagina." }),
    CAMPO.numero("posizione.x", "Posizione: x da 0 a 1"), CAMPO.numero("posizione.y", "Posizione: y da 0 a 1"),
    CAMPO.numero("posizione.larghezza", "Larghezza da 0 a 1"), CAMPO.numero("posizione.altezza", "Altezza da 0 a 1"),
    CAMPO.url("immagine_pagina", "Immagine della pagina del volantino", { calcolo: "La pagina del PDF del volantino in Olimpo, a 300 dpi; null se il volantino non ha il PDF." }),
    CAMPO.testo("ritaglio", "Il box ritagliato dalla pagina, in base64", {
      calcolo: "Un'immagine JPEG (data:image/jpeg;base64,...) con il lato più lungo al più di 240 pixel, tagliata dalla pagina con la posizione del box. Null se il volantino non ha il PDF, il box non ha la posizione o la pagina non si può leggere. Si calcola solo per le righe della pagina restituita, e non si può usare per ordinare.",
      dopoLaPagina: true,
    }),
  ],
  leggi: async (s, p, idGdo, opzioni) => {
    const ean = eanRichiesto(p.ean);
    const intervallo = { dal: giornoOppureNull(p.dal), al: giornoOppureNull(p.al) };
    if (intervallo.dal && intervallo.al && intervallo.dal > intervallo.al) {
      return richiesta(`dal (${intervallo.dal}) viene dopo al (${intervallo.al})`, "PARAMETRO_NON_VALIDO", "al");
    }
    const volantini = [...await s.volantini.conEan(idGdo, ean, intervallo)].sort(piuVecchioPrima);
    const perVolantino = await inParallelo(volantini.map(v => async () => {
      oltreIlTempo(opzioni, "Questo EAN è in troppi volantini per una chiamata sola: restringi con dal e al", "dal");
      return righeDelVolantino(s, v, await s.insight.getFlyerInsights(v.id, { idGdo }), ean);
    }));
    return perVolantino.flat().slice(0, MAX_RIGHE_LETTE);
  },
  completaPagina: async (s, righe, _idGdo, opzioni) => {
    if (!opzioni.chiesto("ritaglio")) return righe;
    return inParallelo(righe.map(r => async () => {
      const riga = r as RigaStoria;
      const daFare = riga[DA_RITAGLIARE];
      if (!daFare) return riga;
      oltreIlTempo(opzioni, "I ritagli di questa pagina richiedono troppo tempo: riduci righe_per_pagina", "righe_per_pagina");
      return { ...riga, ritaglio: await s.immagini.ritaglio(daFare) };
    }));
  },
};

/** I dati delle API di Conad CNO. */
export const DATI_API_CONADCNO: readonly DatoApi[] = [STORIA_REFERENZA];
