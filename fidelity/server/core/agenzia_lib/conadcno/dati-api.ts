import { periodoConsultazioneDellaPromo } from "../../../../lib/consultazione/periodi.js";
import { nomeVolantino } from "../../../../lib/insightVolantino/nome.js";
import { richiesta } from "../../utils/apiQuery.js";
import {
  CAMPO,
  MAX_RIGHE_LETTE,
  arrotonda,
  campiPromozione,
  campiRiferimento,
  conCampiLiberi,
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
  type PdfLetto,
  type SorgentiDati,
  type VolantinoLetto,
} from "../../utils/catalogoDatiApi.js";
import { ANCORE_DATA } from "../../utils/dateDinamicheApi.js";
import { EAN_DI_PROVA } from "../../utils/datiProvaApi.js";
import { ErroreApi } from "../../utils/erroriApi.js";
import { inParallelo } from "../../utils/incorporaDatiApi.js";
import { eanDi } from "../../utils/insightVolantino.js";
import { urlRitaglio, type RichiestaRitaglio } from "../../utils/ritaglioBox.js";
import { guidDaRiferimentoOlimpo, urlFotoOlimpo } from "../../utils/urlOlimpo.js";
import { paginaStoriaReferenza } from "./interfacciaStoriaReferenza.js";

/**
 * I dati delle API che solo Conad CNO ha (spec fidelity/api-per-gdo, "Storia di una referenza per EAN"):
 * li dichiara la sua libreria agenzia, e un'altra installazione non li vede.
 *
 * storia_referenza: dato un EAN, ogni box dei volantini pubblicati della GDO che lo contiene, dal più
 * vecchio, con il box com'era stampato, il box ritagliato dalla pagina del PDF del volantino (l'indirizzo e,
 * piccolo, in base64: lo ritaglia Olimpo, senza l'abbondanza della pagina) e, in alternativa, la foto della
 * referenza con quell'EAN (l'indirizzo e, piccola, in base64). I box sono quelli degli insight del volantino
 * (stessa lettura delle referenze), letti solo dalle
 * righe dei box con l'EAN e per tutti i volantini insieme: niente insight completi, niente cache. Ogni riga ha
 * anche tutti i campi originali dell'installazione della referenza con l'EAN, al primo livello dopo i suoi, con
 * il nome in snake_case (conCampiLiberi); a parità di nome vince il campo del dato. La prova della pagina Dati
 * API mostra anche la pagina dimostrativa della storia (interfacciaStoriaReferenza.ts).
 */

/** Gli EAN hanno da 8 a 14 cifre (EAN-8, UPC-A, EAN-13, GTIN-14). */
const EAN_VALIDO = /^\d{8,14}$/;

/**
 * Il guid Olimpo della foto, per la miniatura da fare dopo l'impaginazione, e il ritaglio del box da chiedere a
 * Olimpo: stanno nella riga letta, ma non escono mai (non sono campi del catalogo).
 */
const GUID_FOTO = Symbol("guid della foto");
const RITAGLIO = Symbol("ritaglio del box");

type RigaStoria = Record<string, unknown> & { [GUID_FOTO]?: string; [RITAGLIO]?: RichiestaRitaglio };

/**
 * La riga con la foto della referenza: l'indirizzo, relativo al proxy di Fidelity (il catalogo lo completa con
 * l'origine), e il guid per la miniatura. La foto arriva come indirizzo degli insight o come guid; un'immagine
 * che non è di Olimpo resta com'è, e la miniatura non c'è.
 */
const conFoto = (riga: RigaStoria, foto: string): RigaStoria =>
  ({ ...riga, foto_referenza: urlFotoOlimpo(foto, { performante: true }), [GUID_FOTO]: guidDaRiferimentoOlimpo(foto) });

const proporzioneValida = (v: number | null): v is number => v !== null && Number.isFinite(v) && v > 0.2 && v < 5;

/**
 * Il ritaglio del box: il PDF del volantino in Olimpo, la pagina se il PDF ce l'ha (o se non dice quante pagine
 * ha) e il riquadro del box tagliato al bordo della pagina rifilata, come lo disegna il lettore del volantino
 * (riquadroBox). La proporzione della pagina rifilata fa togliere a Olimpo l'abbondanza; senza, vale l'immagine
 * intera. Null senza PDF, senza pagina o senza un riquadro utilizzabile.
 */
const ritaglioDelBox = (
  pdf: PdfLetto | undefined,
  pagina: number | null,
  geometria: { x: number | null; y: number | null; w: number | null; h: number | null } | null,
  proporzione: number | null
): RichiestaRitaglio | null => {
  if (!pdf || pagina === null || pagina < 1 || (pdf.pagine > 0 && pagina > pdf.pagine) || !geometria) return null;
  const { x, y, w, h } = geometria;
  if (x === null || y === null || w === null || h === null || ![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(1, x + w);
  const y1 = Math.min(1, y + h);
  if (x1 <= x0 || y1 <= y0) return null;
  // Un lato già dentro la pagina resta com'è: sottrarre di nuovo l'origine aggiungerebbe errori di arrotondamento
  return {
    idPdf: pdf.idOlimpo,
    pagina,
    riquadro: { x: x0, y: y0, w: x0 === x && x1 === x + w ? w : x1 - x0, h: y0 === y && y1 === y + h ? h : y1 - y0 },
    proporzione: proporzioneValida(proporzione) ? proporzione : null,
  };
};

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
const righeDelVolantino = (s: SorgentiDati, v: VolantinoLetto, boxDelVolantino: readonly unknown[], ean: string, pdf: PdfLetto | undefined): RigaStoria[] => {
  const volantino = { id: v.id, codice: testo(v.titolo), nome: nomeVolantino({ insegna: v.canale, area: v.area, promo: v.nomePromo }) };
  const promo = promozione(s, { id: v.idPromo, nome: v.nomePromo, dal: v.validitaDal, al: v.validitaAl });
  const periodo = periodoConsultazioneDellaPromo(v.statoPromo) ?? null;

  return boxDelVolantino.flatMap((voce): RigaStoria[] => {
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
    const prezzo = numero(box.prezzo);
    const riga: RigaStoria = {
      id: testo(box.id),
      ean,
      pilota: indice === 0,
      codice_referenza: testo(referenza.codice),
      nome: testo(referenza.nome),
      marca: testo(referenza.marca),
      formato: testo(referenza.formato),
      gusto: testo(referenza.gusto),
      // Il prezzo della singola referenza: quello dei suoi dati; senza uno suo, quello del box
      prezzo_referenza: numero(referenza.prezzo) ?? prezzo,
      periodo,
      promozione: promo,
      volantino,
      area: riferimento(v.idArea, v.area),
      canale: riferimento(v.idCanale, v.canale),
      pagina,
      codice_box: testo(box.codiceBox),
      prodotti_nel_box: prodotti.length,
      prezzo,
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
      immagine: null,
      immagine_base64: null,
      foto_referenza: null,
      foto_referenza_base64: null,
    };
    // Il box ritagliato dalla pagina del PDF di questo volantino: l'indirizzo subito, il base64 dopo la pagina
    const ritaglio = ritaglioDelBox(pdf, pagina, geometria, numero(box.proporzionePagina));
    if (ritaglio) {
      riga.immagine = urlRitaglio(ritaglio);
      riga[RITAGLIO] = ritaglio;
    }
    // Tutti i campi della referenza con l'EAN, della pilota o del suo elemento del gruppo, al primo livello
    const completa = conCampiLiberi(riga, oggetto(box.datiDellEan));
    // La foto della referenza con l'EAN in questo box; mai quella di un altro prodotto del box
    const foto = testo(referenza.foto);
    return [foto ? conFoto(completa, foto) : completa];
  }).sort((a, b) => ((a.pagina as number | null) ?? Number.MAX_SAFE_INTEGER) - ((b.pagina as number | null) ?? Number.MAX_SAFE_INTEGER));
};

const STORIA_REFERENZA: DatoApi = {
  codice: "storia_referenza",
  titolo: "Storia di una referenza",
  descrizione: "Dato un EAN, ogni prodotto (box) dei volantini pubblicati che lo contiene, attivi, prossimi o dello storico, dalla promozione che inizia prima: "
    + "promozione, volantino, pagina, la referenza con l'EAN e il suo prezzo, il box com'era stampato (prezzi, sconto, meccanica), il box ritagliato dalla pagina del volantino (l'indirizzo e, piccolo, in base64), "
    + "in alternativa la foto della referenza (l'indirizzo e, piccola, in base64) "
    + "e, dopo questi, tutti i campi della referenza dell'installazione, con il nome in snake_case (combinazioneAssegnata diventa combinazione_assegnata) "
    + "e il valore come lo scrive l'installazione; un campo con lo stesso nome di uno di questi (prezzo, meccanica, reparto...) non esce, esce quello del dato. "
    + "Un campo dell'installazione si chiede con il suo nome, per esempio campi=nome,sezione; un nome che la referenza non ha vale null. "
    + `Con una chiave di prova risponde l'EAN d'esempio ${EAN_DI_PROVA}.`,
  parametri: [
    { nome: "ean", tipo: "testo", titolo: "EAN", obbligatorio: true, descrizione: "L'EAN della referenza, da 8 a 14 cifre. Vale anche quando è un prodotto del box diverso dal primo." },
    {
      nome: "dal", tipo: "data", titolo: "Dal",
      descrizione: `Facoltativo: solo i volantini la cui promozione è valida da questo giorno in poi. Una data AAAA-MM-GG o un'espressione (${ANCORE_DATA.join(", ")}, con scostamento come -90g, -1a).`,
    },
    { nome: "al", tipo: "data", titolo: "Al", descrizione: "Facoltativo: solo i volantini la cui promozione è valida fino a questo giorno. Stesse forme di dal." },
  ],
  campiLiberi: true,
  campi: [
    CAMPO.testo("id", "Identificativo del box nel volantino"),
    CAMPO.testo("ean", "EAN richiesto"),
    CAMPO.booleano("pilota", "L'EAN è del primo prodotto del box", { calcolo: "Vale true se la referenza con l'EAN è il prodotto pilota del box, false se è un altro prodotto dello stesso box." }),
    CAMPO.testo("codice_referenza", "Codice della referenza"),
    CAMPO.testo("nome", "Nome della referenza"), CAMPO.testo("marca", "Marca"), CAMPO.testo("formato", "Formato"), CAMPO.testo("gusto", "Gusto o variante"),
    CAMPO.numero("prezzo_referenza", "Prezzo della referenza in euro", { calcolo: "Il prezzo nei dati della referenza con l'EAN, che può essere diverso da quello stampato nel box (per esempio per una variante raggruppata); se la referenza non ha un prezzo suo, il prezzo del box." }),
    CAMPO.testo("periodo", "Periodo (attivi, prossimi, storico)"),
    ...campiPromozione("promozione."),
    CAMPO.testo("volantino.id", "Volantino (id)"), CAMPO.testo("volantino.codice", "Codice del volantino"),
    CAMPO.testo("volantino.nome", "Nome del volantino", { calcolo: "Insegna e area (\"Superstore Liguria\"); senza nessuna delle due, il nome della promozione." }),
    ...campiRiferimento("area", "Area"), ...campiRiferimento("canale", "Canale"),
    CAMPO.numero("pagina", "Pagina"), CAMPO.testo("codice_box", "Codice del box"),
    CAMPO.numero("prodotti_nel_box", "Prodotti nel box"),
    CAMPO.numero("prezzo", "Prezzo in euro", { calcolo: "Il prezzo stampato nel box; se il box stampa solo il prezzo barrato e lo sconto, quello che ne risulta, arrotondato al centesimo." }),
    CAMPO.numero("prezzo_barrato", "Prezzo barrato in euro"),
    CAMPO.numero("sconto_percentuale", "Sconto in %", { calcolo: "Lo sconto stampato nel box; se manca, quello fra prezzo e prezzo barrato, o quello dei dati della referenza." }),
    CAMPO.testo("prezzo_al_kg", "Prezzo al kg o al litro, come stampato"), CAMPO.testo("punti", "Punti o bollini, come stampati"),
    CAMPO.booleano("sottocosto", "Sottocosto"), CAMPO.testo("meccanica", "Meccanica (sconto, fidelity, punti...)"),
    CAMPO.testo("reparto.codice", "Reparto (codice)"), CAMPO.testo("reparto.nome", "Reparto (il nome per il marketing, se impostato)"),
    CAMPO.testo("linea.codice", "Private Label (codice)"), CAMPO.testo("linea.nome", "Private Label"),
    CAMPO.numero("spazio_percentuale", "Spazio occupato sulla pagina in %", { calcolo: "Larghezza per altezza del riquadro del box, in % della pagina." }),
    CAMPO.numero("posizione.x", "Posizione: x da 0 a 1"), CAMPO.numero("posizione.y", "Posizione: y da 0 a 1"),
    CAMPO.numero("posizione.larghezza", "Larghezza da 0 a 1"), CAMPO.numero("posizione.altezza", "Altezza da 0 a 1"),
    CAMPO.url("immagine", "Il box ritagliato dalla pagina del volantino", {
      calcolo: "Il box com'è stampato, tagliato da Olimpo dalla pagina del PDF del volantino con la posizione del box sulla pagina rifilata, senza l'abbondanza; la parte del box che esce dalla pagina resta fuori. Un'immagine JPEG con il lato più lungo al più di 1200 pixel. Null se il volantino non ha il PDF, se la pagina del box non è nel PDF o se il box non ha una posizione.",
    }),
    CAMPO.testo("immagine_base64", "Lo stesso ritaglio, piccolo, in base64", {
      calcolo: "Il ritaglio di immagine con il lato più lungo al più di 240 pixel, come data:image/jpeg;base64,... Null se immagine è null o Olimpo non restituisce il ritaglio. Si calcola solo per le righe della pagina restituita, e non si può usare per ordinare.",
      dopoLaPagina: true,
    }),
    CAMPO.url("foto_referenza", "Foto della referenza con l'EAN", {
      calcolo: "La foto della referenza con l'EAN in quel volantino (la prima della sua riga); se lì non ne ha una sua, per esempio perché è una variante raggruppata nel box di un altro prodotto, la foto dello stesso EAN dal volantino più recente della GDO che ce l'ha. Mai la foto di un altro prodotto del box. Null se l'EAN non ha una foto in nessun volantino.",
    }),
    CAMPO.testo("foto_referenza_base64", "La stessa foto, piccola, in base64", {
      calcolo: "La foto di foto_referenza ridotta da Olimpo con il lato più lungo al più di 240 pixel, come data:image/webp;base64,... (il tipo è quello della foto web di Olimpo). Null se foto_referenza è null o la foto non si può leggere. Si calcola solo per le righe della pagina restituita, e non si può usare per ordinare.",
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
    // I box con l'EAN e i PDF di tutti i volantini, ognuno in una lettura sola
    const ids = volantini.map(v => v.id);
    const [box, pdf] = volantini.length > 0
      ? await Promise.all([s.insight.boxConEan(ids, ean, { idGdo }), s.volantini.pdf(ids)])
      : [new Map(), new Map()];
    oltreIlTempo(opzioni, "Questo EAN è in troppi volantini per una chiamata sola: restringi con dal e al", "dal");
    const righe = volantini
      .flatMap(v => righeDelVolantino(s, v, box.get(v.id.toLowerCase()) ?? [], ean, pdf.get(v.id.toLowerCase())))
      .slice(0, MAX_RIGHE_LETTE);
    // Dove nel suo box la referenza non ha una foto sua, quella dello stesso EAN da un altro volantino: una lettura sola
    if (!righe.some(r => r.foto_referenza === null)) return righe;
    const altrove = await s.volantini.fotoDellEan(idGdo, ean);
    return altrove ? righe.map(r => (r.foto_referenza === null ? conFoto(r, altrove) : r)) : righe;
  },
  completaPagina: async (s, righe, _idGdo, opzioni) => {
    const conRitaglio = opzioni.chiesto("immagine_base64");
    const conFotoPiccola = opzioni.chiesto("foto_referenza_base64");
    if (!conRitaglio && !conFotoPiccola) return righe;
    // Lo stesso ritaglio o la stessa foto in più righe della pagina si chiedono a Olimpo una volta sola
    const ritagli = new Map<string, Promise<string | null>>();
    const miniature = new Map<string, Promise<string | null>>();
    return inParallelo(righe.map(r => async () => {
      const riga = r as RigaStoria;
      const ritaglio = conRitaglio ? riga[RITAGLIO] : undefined;
      const guid = conFotoPiccola ? riga[GUID_FOTO] : undefined;
      if (!ritaglio && !guid) return riga;
      oltreIlTempo(opzioni, "Le immagini di questa pagina richiedono troppo tempo: riduci righe_per_pagina", "righe_per_pagina");
      const chiave = ritaglio ? JSON.stringify(ritaglio) : "";
      if (ritaglio && !ritagli.has(chiave)) ritagli.set(chiave, s.immagini.ritaglio(ritaglio));
      if (guid && !miniature.has(guid)) miniature.set(guid, s.immagini.miniatura(guid));
      const [immagine, foto] = await Promise.all([ritaglio ? ritagli.get(chiave) : undefined, guid ? miniature.get(guid) : undefined]);
      return {
        ...riga,
        ...(ritaglio ? { immagine_base64: immagine ?? null } : {}),
        ...(guid ? { foto_referenza_base64: foto ?? null } : {}),
      };
    }));
  },
  interfaccia: paginaStoriaReferenza,
};

/** I dati delle API di Conad CNO. */
export const DATI_API_CONADCNO: readonly DatoApi[] = [STORIA_REFERENZA];
