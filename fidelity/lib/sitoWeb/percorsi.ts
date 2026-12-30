import { urlOlimpo } from '../olimpo/url';

/**
 * I percorsi del sito web delle offerte, da comporre e da rileggere. Li usano il server, il sito, le
 * pagine interne e i test: nessuno scrive a mano un percorso del sito.
 *
 * Pubblici (GET e HEAD, fuori da /api):
 * - /offerte                                                   scelta di insegna e area
 * - /offerte/<insegna>/<area>                                  indirizzo stabile, quello del QR
 * - /offerte/<insegna>/<area>/<nome>-<8 cifre dell'id del kit> un volantino: contano solo le 8 cifre,
 *                                                              il nome si legge e può cambiare
 * - /offerte/negozio/<8 cifre>-<nome>                         le offerte di un punto vendita: contano solo le
 *                                                              8 cifre, insegna e area possono cambiare
 * - /offerte/negozio/<8 cifre>-<nome>/<nome>-<8 cifre>         un volantino visto da quel punto vendita
 * - /offerte/privacy
 * - /offerte/immagini/<id kit>/<impronta pdf>/<pagina>/<resa>
 * - /offerte/immagini/<id kit>/<impronta pdf>/ritaglio/<offerta>/<misura>
 * - /offerte/immagini/<id kit>/<impronta pdf>/veste/<impronta immagine>   titolo, testata o scena
 * - /offerte/immagini/composizione/<id>                        logo o firma dell'insegna
 * - /offerte/immagini/composizione/<id>/<id kit>               l'immagine di un blocco, nella pagina di quel volantino
 * - /offerte/immagini/negozio/<8 cifre>/...                    le stesse di un volantino e dei suoi blocchi, viste da un
 *                                                              punto vendita: solo se la pagina ha contenuti riservati
 *
 * API interne (controller, senza /api: lo aggiunge ServerCall). Fra parentesi il permesso; dove ce n'è
 * più d'uno ne basta uno. Un kit, un indirizzo o un'immagine di un'altra GDO rispondono 404.
 *
 * EdizioneWebController, base /api/edizioni-web
 * - GET  /edizioni-web/kit/:idKit             (kit_runtime.visualizza, webpliant.cura_sito) -> StatoSitoKit
 * - GET  /edizioni-web/kit/:idKit/confronto   (kit_runtime.visualizza, webpliant.cura_sito) -> ConfrontoKit
 * - GET  /edizioni-web/kit/:idKit/anteprima   (kit_runtime.visualizza) -> DatiPagina, anche per un kit non pubblicato
 * - GET  /edizioni-web/kit/:idKit/immagini/:improntaPdf/:pagina/:resa
 *   GET  /edizioni-web/kit/:idKit/immagini/:improntaPdf/ritaglio/:offerta/:misura
 *                                             (kit_runtime.visualizza, webpliant.cura_sito) -> immagine, per le anteprime
 *                                             e i ritocchi: l'impronta è quella dell'ultima edizione o dei dati vivi, altrimenti 404
 *   GET  /edizioni-web/kit/:idKit/immagini/:improntaPdf/veste/:impronta   (gli stessi) -> immagine della veste, solo della GDO
 * - POST /edizioni-web/kit/:idKit/aggiorna    (kit_runtime.pubblica) RichiestaAggiornamento -> EsitoKit;
 *                                             409 se i dati sono cambiati, 422 se il kit non può andare sul sito
 * - POST /edizioni-web/aggiorna               (kit_runtime.pubblica) RichiestaAggiornamentoKit -> EsitoKit[], sempre 200
 *
 * SitoWebController, base /api/sito-web. Le scritture con `versione` rispondono 409 se è superata.
 * - GET   /sito-web/impostazioni              (webpliant.cura_sito, impostazioni.modifica_generali) -> ImpostazioniSito
 * - PUT   /sito-web/impostazioni              (impostazioni.modifica_generali) ImpostazioniDaSalvare -> ImpostazioniSito
 * - PUT   /sito-web/stile                     (impostazioni.modifica_generali) StileDaSalvare -> ImpostazioniSito
 * - POST  /sito-web/immagini                  (webpliant.cura_sito, impostazioni.modifica_generali) multipart, campo CAMPO_IMMAGINE -> ImmagineCaricata
 * - GET   /sito-web/indirizzi                 (webpliant.visualizza, webpliant.configura, webpliant.cura_sito, impostazioni.modifica_generali) -> IndirizziSito
 * - PUT   /sito-web/indirizzi/:idIndirizzo    (impostazioni.modifica_generali) PercorsoDaSalvare -> IndirizziSito
 * - GET   /sito-web/volantini                 (webpliant.cura_sito) -> VolantinoInElenco[]
 * - PATCH /sito-web/volantini/:idKit          (webpliant.cura_sito) ModificaVolantino -> VolantinoInElenco
 * - GET   /sito-web/volantini/:idKit/ritocchi (webpliant.cura_sito) -> RitocchiVolantino
 * - PUT   /sito-web/volantini/:idKit/ritocchi (webpliant.cura_sito) ModificaRitocchi -> RitocchiVolantino
 * - GET   /sito-web/negozi                  (webpliant.cura_sito, impostazioni.modifica_generali) -> NegozioWeb[]
 *
 * RegiaController, base /api/regia-web, tutte con webpliant.cura_sito. :idKit è un kit qualsiasi fra le aree
 * della regia: dice la promozione, l'insegna, il formato e l'area da mostrare. I tipi stanno in regia/tipi.ts.
 * - GET   /regia-web                          -> PromoInRegia[], la linea del tempo
 * - GET   /regia-web/kit/:idKit               -> RegiaAperta
 * - PUT   /regia-web/kit/:idKit/bozza         RegiaDaSalvare -> RegiaAperta
 * - POST  /regia-web/kit/:idKit/pubblica      VersioniDaPubblicare -> RegiaAperta: la bozza va sul sito e conferma
 *                                             le grafiche usate; i blocchi di tutte le promozioni solo con `fissi`
 * - POST  /regia-web/kit/:idKit/ripristina    VersioniDaPubblicare -> RegiaAperta, la bozza torna come la pubblicata;
 *                                             quella dei blocchi di tutte le promozioni solo con `fissi`. Un blocco
 *                                             spostato fra una promozione e tutte: 422 se non si decide tutto insieme
 * - POST  /regia-web/kit/:idKit/prova         RichiestaAnteprimaRegia -> AnteprimaRegia, non salva niente
 * - GET   /regia-web/kit/:idKit/elementi      -> ElementiCopertina
 * - POST  /regia-web/kit/:idKit/grafica       GraficaDaCreare -> GraficaConosciuta
 * - POST  /regia-web/kit/:idKit/rileggi       -> RegiaAperta, la veste torna da leggere
 *
 * Le scritture non usano segmenti che realtime/classificazione.ts considera letture: avvisano sempre
 * le altre pagine aperte. Solo regia-web/.../prova è fra le letture: parte a ogni modifica.
 */

// ─── Segmenti e nomi ────────────────────────────────────────────────

export const RADICE_SITO = '/offerte';
export const PERCORSO_PRIVACY = `${RADICE_SITO}/privacy`;
const SEGMENTO_NEGOZIO = 'negozio';

/** Nomi che un'insegna non può avere nell'indirizzo: sono già percorsi del sito. */
export const NOMI_RISERVATI: readonly string[] = ['immagini', 'privacy', SEGMENTO_NEGOZIO];

export const LUNGHEZZA_MASSIMA_SEGMENTO = 60;

/**
 * Un nome scritto per un indirizzo: "Città & Spesa" diventa "citta-e-spesa". Nomi diversi possono dare
 * lo stesso segmento ("A-" e "A"), e un nome di soli simboli il testo vuoto.
 */
export const segmentoDaNome = (nome: string): string =>
  nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' e ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .slice(0, LUNGHEZZA_MASSIMA_SEGMENTO)
    .replace(/-$/, '');

/**
 * Il percorso di partenza di un'insegna e un'area, come sta in indirizzi_web ("superstore/lazio"): sempre
 * valido, ma non sempre unico. Se è già di un'altra combinazione il server aggiunge "-2", "-3"...
 */
export const percorsoDaNomi = (insegna: string, area: string): string => {
  const primo = segmentoDaNome(insegna) || 'insegna';
  const secondo = segmentoDaNome(area) || 'area';
  return `${NOMI_RISERVATI.indexOf(primo) === -1 ? primo : `insegna-${primo}`}/${secondo}`;
};

const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

const CON_ELISIONE = { dal: "dall'", al: "all'", il: "l'" } as const;

const giornoDelMese = (preposizione: keyof typeof CON_ELISIONE, giorno: number): string =>
  giorno === 8 || giorno === 11 ? `${CON_ELISIONE[preposizione]}${giorno}` : `${preposizione} ${giorno}`;

/** Un giorno (AAAA-MM-GG) dentro una frase: "dal 19 gennaio", "all'8 marzo", "l'11 gennaio". */
export const testoGiorno = (preposizione: 'dal' | 'al' | 'il', iso: string): string => {
  const [, mese, giorno] = iso.split('-').map(Number);
  return `${giornoDelMese(preposizione, giorno)} ${MESI[mese - 1]}`;
};

/** Un periodo dentro una frase: "dal 5 al 18 gennaio", "dal 28 dicembre all'11 gennaio", "il 5 gennaio". */
export const testoPeriodo = (dal: string, al: string): string => {
  if (dal === al) return testoGiorno('il', dal);
  const stessoMese = dal.slice(0, 7) === al.slice(0, 7);
  const inizio = stessoMese ? giornoDelMese('dal', Number(dal.slice(8))) : testoGiorno('dal', dal);
  return `${inizio} ${testoGiorno('al', al)}`;
};

/** Il nome con cui il volantino si vede sul sito: quello scelto, altrimenti il periodo della promozione. */
export const nomeDelVolantino = (nomeSito: string | null, dal: string, al: string): string => {
  const periodo = testoPeriodo(dal, al);
  return nomeSito?.trim() || `${periodo.charAt(0).toUpperCase()}${periodo.slice(1)}`;
};

// ─── Immagini ───────────────────────────────────────────────────────

/** Le tre rese di una pagina: miniatura, 150 dpi e 300 dpi (o 150 finché Olimpo non è pronto, come dice X-Olimpo-Dpi). */
export const RESE_PAGINA = ['miniatura', 'normale', 'alta'] as const;
export type ResaPagina = (typeof RESE_PAGINA)[number];

/** Le due misure del ritaglio di un box: per l'elenco e per la scheda aperta. */
export const MISURE_RITAGLIO = ['piccolo', 'grande'] as const;
export type MisuraRitaglio = (typeof MISURE_RITAGLIO)[number];

/** I lati delle foto dei prodotti, in pixel: pochi e fissi, perché Olimpo conserva su disco ogni misura chiesta. */
export type LatoFoto = 320 | 640;

/** Cifre esadecimali dell'impronta del PDF e dell'id pubblico di un'offerta. */
export const CIFRE_IMPRONTA = 16;

/** Cosa si chiede sotto la base delle immagini di un volantino. */
export type ImmagineVolantino =
  | { tipo: 'pagina'; improntaPdf: string; pagina: number; resa: ResaPagina }
  | { tipo: 'ritaglio'; improntaPdf: string; offerta: string; misura: MisuraRitaglio }
  | { tipo: 'veste'; improntaPdf: string; impronta: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMPRONTA = new RegExp(`^[0-9a-f]{${CIFRE_IMPRONTA}}$`);
/** L'id pubblico di un'offerta: 16 cifre, più "-2", "-3"... quando la stessa chiave ha un altro prezzo. */
const ID_OFFERTA = new RegExp(`^[0-9a-f]{${CIFRE_IMPRONTA}}(?:-\\d{1,3})?$`);
const PAGINA = /^[1-9]\d{0,3}$/;

export const isUuid = (valore: unknown): valore is string => typeof valore === 'string' && UUID.test(valore);
export const isIdOfferta = (valore: unknown): valore is string => typeof valore === 'string' && ID_OFFERTA.test(valore);

const RADICE_IMMAGINI = `${RADICE_SITO}/immagini`;

/** Con un punto vendita l'indirizzo lo dice: un contenuto riservato a lui risponde solo da lì. */
const radiceImmagini = (idPuntoVendita: string | null): string =>
  idPuntoVendita === null ? RADICE_IMMAGINI : `${RADICE_IMMAGINI}/${SEGMENTO_NEGOZIO}/${cifreKit(idPuntoVendita)}`;

/** La base delle immagini di un volantino sul sito: solo per i volantini visibili. */
export const baseImmaginiSito = (idKit: string, improntaPdf: string, idPuntoVendita: string | null = null): string =>
  `${radiceImmagini(idPuntoVendita)}/${idKit.toLowerCase()}/${improntaPdf}`;

/** Un'immagine di pagina; `base` è `baseImmagini` del volantino, sul sito e nelle anteprime. */
export const percorsoImmaginePagina = (base: string, pagina: number, resa: ResaPagina): string => `${base}/${pagina}/${resa}`;

/** Il box stampato di un'offerta, dalla sua prima posizione con un riquadro. */
export const percorsoRitaglio = (base: string, idOfferta: string, misura: MisuraRitaglio): string =>
  `${base}/ritaglio/${idOfferta}/${misura}`;

/** Un'immagine della veste (immagini_veste), sotto il volantino che la usa: tolto lui, smette anche lei. */
export const percorsoImmagineVeste = (base: string, impronta: string): string => `${base}/veste/${impronta}`;

/** Il logo o la firma, per id: il guid di Olimpo non esce. */
export const percorsoImmagineCaricata = (id: string): string => `${RADICE_IMMAGINI}/composizione/${id}`;

/** L'immagine di un blocco: il volantino della pagina dice se oggi si può vedere. */
export const percorsoImmagineBlocco = (id: string, idKit: string, idPuntoVendita: string | null = null): string =>
  `${radiceImmagini(idPuntoVendita)}/composizione/${id}/${idKit.toLowerCase()}`;

/** La foto di un prodotto, dal proxy pubblico di Olimpo. */
export const percorsoFoto = (guid: string, lato: LatoFoto): string =>
  urlOlimpo('/foto/getThumbNailOnDemand', { guidId: guid, width: lato, height: lato, performante: true });

/**
 * Le parti di un indirizzo dopo l'id del kit (impronta/pagina/resa, impronta/ritaglio/offerta/misura o impronta/veste/immagine):
 * l'immagine chiesta, o null se l'indirizzo non è valido. La usano la rotta pubblica e quella delle anteprime.
 */
export function leggiImmagineVolantino(parti: readonly string[]): ImmagineVolantino | null {
  const [improntaPdf, seconda, terza, quarta] = parti;
  if (!IMPRONTA.test(improntaPdf ?? '')) return null;
  if (parti.length === 4 && seconda === 'ritaglio' && isIdOfferta(terza)) {
    const misura = MISURE_RITAGLIO.find(voce => voce === quarta);
    return misura ? { tipo: 'ritaglio', improntaPdf, offerta: terza, misura } : null;
  }
  if (parti.length === 3 && seconda === 'veste') return IMPRONTA.test(terza) ? { tipo: 'veste', improntaPdf, impronta: terza } : null;
  if (parti.length === 3 && PAGINA.test(seconda)) {
    const resa = RESE_PAGINA.find(voce => voce === terza);
    return resa ? { tipo: 'pagina', improntaPdf, pagina: Number(seconda), resa } : null;
  }
  return null;
}

// ─── Percorsi pubblici ──────────────────────────────────────────────

/** Le cifre dell'id del kit in fondo all'indirizzo del suo volantino, e di un punto vendita in testa al suo. */
export const CIFRE_KIT = 8;
export const cifreKit = (idKit: string): string => idKit.slice(0, CIFRE_KIT).toLowerCase();

/** L'indirizzo stabile, dal percorso salvato in indirizzi_web ("superstore/lazio"). */
export const percorsoIndirizzo = (percorso: string): string => `${RADICE_SITO}/${percorso}`;

export const percorsoVolantino = (percorso: string, nome: string, idKit: string): string =>
  `${percorsoIndirizzo(percorso)}/${segmentoDaNome(nome) || 'volantino'}-${cifreKit(idKit)}`;

/** L'indirizzo di un punto vendita, quello del suo QR: insegna e area non ci sono, perché possono cambiare. */
export const percorsoNegozio = (idPuntoVendita: string, nome: string): string => {
  const segmento = segmentoDaNome(nome);
  return `${RADICE_SITO}/${SEGMENTO_NEGOZIO}/${cifreKit(idPuntoVendita)}${segmento ? `-${segmento}` : ''}`;
};

/** Un volantino visto da un punto vendita: `negozio` è percorsoNegozio. */
export const percorsoVolantinoNegozio = (negozio: string, nome: string, idKit: string): string =>
  `${negozio}/${segmentoDaNome(nome) || 'volantino'}-${cifreKit(idKit)}`;

/** Un indirizzo per chi sta fuori dal sito (QR, canonical, og, JSON-LD, sitemap): null senza l'indirizzo pubblico confermato. */
export const indirizzoAssoluto = (urlPubblico: string | null, percorso: string): string | null =>
  urlPubblico ? `${new URL(urlPubblico).origin}${percorso}` : null;

export type PercorsoSito =
  | { tipo: 'scelta' }
  | { tipo: 'privacy' }
  | { tipo: 'indirizzo'; percorso: string }
  | { tipo: 'volantino'; percorso: string; cifreKit: string }
  | { tipo: 'negozio'; cifreNegozio: string; cifreKit: string | null }
  /** `cifreNegozio`: quelle del punto vendita da cui si guarda, se l'indirizzo lo dice. */
  | { tipo: 'immagine'; idKit: string; immagine: ImmagineVolantino; cifreNegozio?: string }
  /** `idKit`: il volantino del blocco; senza, sono il logo o la firma. */
  | { tipo: 'immagine-caricata'; id: string; idKit?: string; cifreNegozio?: string };

const SEGMENTO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEGMENTO_VOLANTINO = /^(?:[a-z0-9-]+-)?([0-9a-f]{8})$/;
const SEGMENTO_DI_NEGOZIO = /^([0-9a-f]{8})(?:-[a-z0-9-]*)?$/;
const CIFRE_NEGOZIO = /^[0-9a-f]{8}$/;

/** Un percorso di indirizzi_web: due segmenti, il primo non riservato. */
export const isPercorsoIndirizzo = (valore: unknown): valore is string => {
  if (typeof valore !== 'string') return false;
  const parti = valore.split('/');
  return parti.length === 2 && parti.every(parte => SEGMENTO.test(parte)) && NOMI_RISERVATI.indexOf(parti[0]) === -1;
};

/**
 * Un percorso scritto nell'unico modo del sito: minuscolo, senza barre in fondo. Le barre si contano invece
 * di cercarle con /\/+$/: con migliaia di barre in mezzo quella ricerca fermerebbe tutto il server.
 */
export function percorsoUnico(percorso: string): string {
  let fine = percorso.length;
  while (fine > 0 && percorso[fine - 1] === '/') fine -= 1;
  return percorso.slice(0, fine).toLowerCase();
}

/**
 * Cosa chiede un percorso (senza query) del sito, o null se non è del sito o non è valido: sotto
 * RADICE_SITO un null è un 404 del sito. Maiuscole e barra finale non contano.
 */
export function leggiPercorsoSito(percorso: string): PercorsoSito | null {
  const pulito = percorsoUnico(percorso);
  if (pulito === RADICE_SITO) return { tipo: 'scelta' };
  if (pulito === PERCORSO_PRIVACY) return { tipo: 'privacy' };
  if (pulito.indexOf(`${RADICE_SITO}/`) !== 0) return null;

  const parti = pulito.slice(RADICE_SITO.length + 1).split('/');
  if (parti[0] === 'immagini') {
    const daNegozio = parti[1] === SEGMENTO_NEGOZIO;
    if (daNegozio && !CIFRE_NEGOZIO.test(parti[2] ?? '')) return null;
    const cifreNegozio = daNegozio ? parti[2] : undefined;
    const [id, ...resto] = parti.slice(daNegozio ? 3 : 1);
    if (id === 'composizione') {
      return resto.length > 0 && resto.length <= 2 && resto.every(isUuid)
        ? { tipo: 'immagine-caricata', id: resto[0], idKit: resto[1], cifreNegozio }
        : null;
    }
    const immagine = isUuid(id) ? leggiImmagineVolantino(resto) : null;
    return immagine ? { tipo: 'immagine', idKit: id, immagine, cifreNegozio } : null;
  }

  if (parti[0] === SEGMENTO_NEGOZIO) {
    const negozio = parti.length === 2 || parti.length === 3 ? SEGMENTO_DI_NEGOZIO.exec(parti[1]) : null;
    const volantino = negozio && parti.length === 3 ? SEGMENTO_VOLANTINO.exec(parti[2]) : null;
    return negozio && (parti.length === 2 || volantino) ? { tipo: 'negozio', cifreNegozio: negozio[1], cifreKit: volantino?.[1] ?? null } : null;
  }

  const indirizzo = parti.slice(0, 2).join('/');
  if (!isPercorsoIndirizzo(indirizzo)) return null;
  if (parti.length === 2) return { tipo: 'indirizzo', percorso: indirizzo };
  const cifre = parti.length === 3 ? SEGMENTO_VOLANTINO.exec(parti[2]) : null;
  return cifre ? { tipo: 'volantino', percorso: indirizzo, cifreKit: cifre[1] } : null;
}

// ─── API interne, relative all'indirizzo delle API ──────────────────

export const PERCORSO_API_EDIZIONI = '/edizioni-web';
export const PERCORSO_API_SITO = '/sito-web';
export const PERCORSO_API_REGIA = '/regia-web';

/** Il campo del file nel caricamento di un'immagine. */
export const CAMPO_IMMAGINE = 'immagine';

const kit = (idKit: string): string => `${PERCORSO_API_EDIZIONI}/kit/${encodeURIComponent(idKit)}`;
const volantino = (idKit: string): string => `${PERCORSO_API_SITO}/volantini/${encodeURIComponent(idKit)}`;
const regia = (idKit: string): string => `${PERCORSO_API_REGIA}/kit/${encodeURIComponent(idKit)}`;

export const apiEdizioni = {
  stato: kit,
  confronto: (idKit: string): string => `${kit(idKit)}/confronto`,
  anteprima: (idKit: string): string => `${kit(idKit)}/anteprima`,
  aggiorna: (idKit: string): string => `${kit(idKit)}/aggiorna`,
  aggiornaKit: `${PERCORSO_API_EDIZIONI}/aggiorna`,
} as const;

export const apiSito = {
  impostazioni: `${PERCORSO_API_SITO}/impostazioni`,
  stile: `${PERCORSO_API_SITO}/stile`,
  immagini: `${PERCORSO_API_SITO}/immagini`,
  indirizzi: `${PERCORSO_API_SITO}/indirizzi`,
  indirizzo: (idIndirizzo: string): string => `${PERCORSO_API_SITO}/indirizzi/${encodeURIComponent(idIndirizzo)}`,
  volantini: `${PERCORSO_API_SITO}/volantini`,
  volantino,
  ritocchi: (idKit: string): string => `${volantino(idKit)}/ritocchi`,
  negozi: `${PERCORSO_API_SITO}/negozi`,
} as const;

export const apiRegia = {
  elenco: PERCORSO_API_REGIA,
  regia,
  bozza: (idKit: string): string => `${regia(idKit)}/bozza`,
  pubblica: (idKit: string): string => `${regia(idKit)}/pubblica`,
  ripristina: (idKit: string): string => `${regia(idKit)}/ripristina`,
  prova: (idKit: string): string => `${regia(idKit)}/prova`,
  elementi: (idKit: string): string => `${regia(idKit)}/elementi`,
  grafica: (idKit: string): string => `${regia(idKit)}/grafica`,
  rileggi: (idKit: string): string => `${regia(idKit)}/rileggi`,
} as const;

/** La base delle immagini nelle anteprime: dalla sessione, anche per un kit che non è sul sito. */
export const baseImmaginiAnteprima = (idKit: string, improntaPdf: string): string => `/api${kit(idKit)}/immagini/${improntaPdf}`;

// ─── Pagine interne ─────────────────────────────────────────────────

export const PAGINA_SITO_WEB = '/sito-web';

/** Le schede della pagina Sito web, nel parametro ?scheda=. */
export const SCHEDE_SITO_WEB = ['regia', 'volantini', 'insegna', 'indirizzi', 'impostazioni'] as const;
export type SchedaSitoWeb = (typeof SCHEDE_SITO_WEB)[number];

export const paginaSitoWeb = (scheda: SchedaSitoWeb): string => `${PAGINA_SITO_WEB}?scheda=${scheda}`;
/** La regia aperta su un volantino. */
export const paginaRegia = (idKit: string): string => `${paginaSitoWeb('regia')}&volantino=${encodeURIComponent(idKit)}`;

/** L'anteprima di un kit a schermo intero (AnteprimaSito): quella della bozza sta dentro la regia. */
export const PAGINA_ANTEPRIMA_KIT = '/anteprima-sito/kit/:idKit';
export const paginaAnteprimaKit = (idKit: string): string => `/anteprima-sito/kit/${encodeURIComponent(idKit)}`;
