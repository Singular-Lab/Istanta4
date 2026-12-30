import { createHash, createHmac } from 'node:crypto';
import { CIFRE_IMPRONTA } from '../../../../lib/sitoWeb/percorsi';
import { riquadroInPagina } from '../../../../lib/sitoWeb/riquadro';
import type { ChiaviOfferte, OffertaPubblica, PosizioneOfferta, UnitaPrezzo } from '../../../../lib/sitoWeb/tipi';
import type { LetturaReferenza } from '../../agenzia_lib/lettura-referenza';
import type { SitoWebAgenzia } from '../../agenzia_lib/types';
import { boxDelKit, type BoxKit } from '../../utils/analisiKit';
import { boxInsight, eanDi } from '../../utils/insightVolantino';
import {
  datoDellaRiga,
  DESCRIZIONE_ASSENTE,
  leggiReferenza,
  numeroStampato,
  testoStampato,
  type ReferenzaStampata,
  type RigaReferenza,
} from '../../utils/referenzaStampata';
import { nomeRepartoLeggibile } from '../../utils/repartiGdo';
import { giornoDiRoma } from '../../utils/visibilitaWebpliant';
import { repartoConfigurato, type ContestoConfig } from '../InsightConfrontiService';

/**
 * Le offerte del sito dalle referenze del kit: solo cio' che e' stampato nel box. Parte dalla lettura
 * comune degli insight (leggiReferenza, boxDelKit, boxInsight), che per chi lavora ricava i valori mancanti
 * dai dati; qui un valore ricavato sarebbe un prezzo che il volantino non promette, e resta fuori.
 *
 * Funzioni pure: niente database. Codici, EAN e chiavi escono solo in `chiavi` e in `controlli`.
 */

/** Da aumentare a ogni cambio di questa lettura: i volantini sul sito compaiono in "Dati nuovi". */
export const VERSIONE_OFFERTE_WEB = 1;

export interface FonteOfferte {
  /** Le referenze del kit, in qualunque ordine. */
  righe: readonly RigaReferenza[];
  /** Il kit viene dallo storico. */
  storico: boolean;
  /** Le pagine del PDF; 0 se il file non lo dice. */
  pagine: number;
  /** Le date della promozione, giorni di Roma. */
  periodo: { dal: string | null; al: string | null };
  lettura: LetturaReferenza;
  /** Reparti della GDO, dalla configurazione degli insight. */
  contesto: ContestoConfig;
  agenzia?: SitoWebAgenzia;
}

type OffertaDelBox = Omit<OffertaPubblica, 'id' | 'posizioni' | 'haRitaglio'>;

/** Un box letto per il sito. */
export interface BoxWeb {
  offerta: OffertaDelBox;
  /** Null se la pagina manca o non e' nel PDF. */
  posizione: PosizioneOfferta | null;
  /** Le chiavi dei prodotti, la principale per prima; vuoto per un box senza codice ne' testi. */
  chiavi: string[];
  /** Quello che serve al semaforo (controlliDelKit.ts). */
  controlli: {
    prezzoIlleggibile: boolean;
    /** Il prezzo stampato e' quello di un pezzo: ha senso confrontarlo con barrato e sconto. */
    confrontabile: boolean;
    scontiStampati: number[];
    ean: string[];
  };
}

export interface OfferteLette {
  box: BoxWeb[];
  offerte: OffertaPubblica[];
  chiavi: ChiaviOfferte;
  proporzioni: number[];
}

/** Il segreto degli id pubblici, uguale in tutti i worker: dall'id non si risale al codice del prodotto. */
export function segretoOfferte(): string {
  if (!process.env.SESSION_SECRET) throw new Error('SESSION_SECRET obbligatorio per gli id delle offerte');
  return createHmac('sha256', process.env.SESSION_SECRET).update('sito-offerte').digest('hex');
}

/** Sta negli indirizzi delle immagini al posto dell'id del PDF. */
export const improntaDelPdf = (idPdf: string): string => createHash('sha256').update(idPdf).digest('hex').slice(0, CIFRE_IMPRONTA);

// ─── Campi stampati ─────────────────────────────────────────────────

interface CampoStampato {
  /** L'etichetta minuscola, senza il prefisso "X_" (come in referenzaStampata.ts). */
  etichetta: string;
  paragrafo: string;
  contenuto: string;
  testo: string;
  /** Il campo com'e' nella riga. */
  originale: Record<string, unknown>;
}

const normale = (etichetta: string): string => etichetta.trim().toLowerCase().replace(/^x_/, '');

const campiDi = (riga: RigaReferenza): CampoStampato[] =>
  (Array.isArray(riga.compiled_fields) ? riga.compiled_fields as unknown[] : []).flatMap((voce) => {
    if (!voce || typeof voce !== 'object') return [];
    const originale = voce as Record<string, unknown>;
    const contenuto = String(originale.content ?? '');
    return [{
      etichetta: normale(String(originale.labelName ?? originale.label_name ?? '')),
      paragrafo: String(originale.paragraphName ?? originale.paragraph_name ?? ''),
      contenuto,
      testo: testoStampato(contenuto),
      originale,
    }];
  });

// ─── Descrizione ────────────────────────────────────────────────────

const STILE = /<([^<>/]+)>([\s\S]*?)<\/\1>/g;
/** Gli stili che leggiReferenza riconosce. "al kg" (alkg) e' l'unita' del prezzo. */
const STILE_USCITO = /^DES_descr_(nome|marca|tipo|gr|alkg)[a-z0-9_]*$/i;
/** Il prezzo al kg che lo storico scrive nella descrizione: esce gia' come prezzoAlKg. */
const STILE_PREZZO = /^(CPREZ_|EURO )/i;

const righeStampate = (contenuto: string): string[] =>
  contenuto.split(/<br\s*\/?>|\r\n|\r|\n|\u2028|\u2029/i).map(testoStampato).filter(riga => /[\p{L}\d]/u.test(riga));

/**
 * La descrizione pronta per leggiReferenza e le condizioni che contiene. Alcuni box scrivono gli stili con un
 * prefisso ("A.DES_descr_nome_SC", "27_DES_descr_tipo"): senza riportarli al nome comune tutta la descrizione
 * diventerebbe il nome. Il testo con lo stile "$Hidden" nel box non si vede.
 */
function descrizioneDelBox(contenuto: string, stiliCondizioni?: RegExp): { contenuto: string; condizioni: string[] } {
  const condizioni: string[] = [];
  const pulito = contenuto
    .replace(/<(\/?)[^<>]*?(DES_descr_[^<>]*)>/gi, '<$1$2>')
    .replace(STILE, (intero, stile: string, testo: string) => {
      if (/\$Hidden/i.test(stile)) return '';
      if (!stiliCondizioni || stile.search(stiliCondizioni) < 0) return intero;
      condizioni.push(...righeStampate(testo));
      return '';
    });
  if (!/<DES_descr_(nome|marca|tipo|gr)/i.test(pulito)) return { contenuto: pulito, condizioni };

  const resto = pulito.replace(STILE, (_intero, stile: string, testo: string) =>
    (STILE_USCITO.test(stile) || STILE_PREZZO.test(stile) ? '\n' : testo));
  // "al kg" e "al kg € 9,90" sono l'unita' e il prezzo al kg
  condizioni.push(...righeStampate(resto).filter(riga => !/^al (kg|litro|l|pezzo)[\s€\d.,]*$/i.test(riga)));
  return { contenuto: pulito, condizioni };
}

// ─── Una riga ───────────────────────────────────────────────────────

interface RigaLetta {
  riga: RigaReferenza;
  campi: CampoStampato[];
  /** Come la leggono gli insight: chiavi, meccanica, reparto, foto. */
  letta: ReferenzaStampata;
  /** Solo cio' che e' stampato; la stessa di `letta` quando la riga non ha campi stampati. */
  stampata: ReferenzaStampata;
  scontoStampato: number | null;
  condizioni: string[];
}

function leggiRiga(riga: RigaReferenza, fonte: FonteOfferte): RigaLetta {
  const { storico, lettura } = fonte;
  const campi = campiDi(riga);
  const letta = leggiReferenza(riga, { storico, lettura });
  if (!campi.some(campo => campo.testo !== '')) return { riga, campi, letta, stampata: letta, scontoStampato: null, condizioni: [] };

  const condizioni: string[] = [];
  const compilati = campi.map((campo) => {
    if (campo.etichetta !== 'descrizione' && !/<[^<>]*DES_descr_/i.test(campo.contenuto)) return campo.originale;
    const descrizione = descrizioneDelBox(campo.contenuto, fonte.agenzia?.stiliCondizioni);
    condizioni.push(...descrizione.condizioni);
    return { ...campo.originale, content: descrizione.contenuto };
  });
  // Senza i dati della referenza restano i soli valori del box
  const soloStampa: RigaReferenza = { ...riga, compiled_fields: compilati, data_fields: {}, group_elements: [] };
  const senzaPrezzi: LetturaReferenza = { ...lettura, etichettePrezzo: [], etichetteBarrato: [], etichetteBarratoTesto: [] };
  return {
    riga,
    campi,
    letta,
    stampata: leggiReferenza(soloStampa, { storico, lettura }),
    // Senza prezzi non c'e' uno sconto da calcolare: resta quello scritto nel box
    scontoStampato: leggiReferenza(soloStampa, { storico, lettura: senzaPrezzi }).sconto,
    condizioni: [...new Set(condizioni)],
  };
}

const meccaniche = (riga: RigaReferenza): string => `${riga.meccanica ?? ''} ${datoDellaRiga(riga, 'meccanica') ?? ''}`;

/** Il segnale della carta, anche quando la lettura comune da' un'altra meccanica (sottocosto, punti, N x M). */
const conCarta = ({ riga, campi, letta }: RigaLetta): boolean =>
  letta.meccanica === 'fidelity'
  || /fid/i.test(meccaniche(riga))
  || (numeroStampato(datoDellaRiga(riga, 'sconto_fid')) ?? 0) > 0
  || campi.some(campo => campo.testo !== '' && /fidelity|(^|_)fid(_|$)/i.test(campo.paragrafo));

function campoDelPrezzo({ campi }: RigaLetta, lettura: LetturaReferenza): CampoStampato | undefined {
  const etichette = new Set(lettura.etichettePrezzo.map(normale));
  return campi.find(campo => etichette.has(campo.etichetta) && campo.testo !== '' && !lettura.stileSconto.test(campo.paragrafo));
}

function unitaDelPrezzo(letta: RigaLetta, lettura: LetturaReferenza): UnitaPrezzo {
  const { riga, campi, stampata } = letta;
  const stile = campoDelPrezzo(letta, lettura)?.paragrafo ?? '';
  const stampato = (testo: RegExp) => campi.some(campo => testo.test(campo.testo));
  if (stampata.prezzoAllEtto || /_boxetto/i.test(`${meccaniche(riga)} ${stile}`) || stampato(/^all.etto$/i)) return 'etto';
  const alKg = /_ofalkg/i.test(meccaniche(riga)) || /KgL|ofalkg/i.test(stile) || stampato(/^al kg$/i)
    || /\bal kg\b/i.test(stampata.formato ?? '') || campi.some(campo => /DES_descr_alkg/i.test(campo.contenuto));
  return alKg ? 'kg' : 'pezzo';
}

/** Nel riquadro del prezzo al kg alcuni box scrivono "per 100 g € 4,78", che la lettura comune non riconosce. */
const PREZZO_PER_100 = /^per 100 ?(g|ml)\b.*\d/i;

const prezzoPer100 = ({ campi }: RigaLetta, { etichettaPrezzoAlKg }: LetturaReferenza): string | null =>
  campi.find(({ originale, testo }) =>
    etichettaPrezzoAlKg?.test(String(originale.labelName ?? originale.label_name ?? '')) && PREZZO_PER_100.test(testo))?.testo ?? null;

/** GG/MM/AAAA come lo scrive Istanta, anche con l'ora, o ISO; quello che non e' una data vale come assente. */
function giornoDi(valore: string | null): string | null {
  const italiana = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s.*)?$/.exec(valore ?? '');
  const iso = italiana
    ? `${italiana[3]}-${italiana[2].padStart(2, '0')}-${italiana[1].padStart(2, '0')}`
    // Con il fuso e' un istante: vale il suo giorno a Roma
    : /T.*(Z|[+-]\d\d:?\d\d)$/.test(valore ?? '') && !Number.isNaN(Date.parse(valore ?? ''))
      ? giornoDiRoma(new Date(valore ?? ''))
      : (valore ?? '').slice(0, 10);
  const istante = /^\d{4}-\d\d-\d\d$/.test(iso) ? Date.parse(`${iso}T00:00:00Z`) : Number.NaN;
  // Il 31/02 diventerebbe un giorno di marzo
  return !Number.isNaN(istante) && new Date(istante).toISOString().startsWith(iso) ? iso : null;
}

// ─── Un box ─────────────────────────────────────────────────────────

/** Una chiave ricavata dall'id della riga cambia a ogni riesportazione: non riconosce il prodotto. */
const riconosceIlProdotto = (chiave: string): boolean =>
  !chiave.startsWith('d-') || !Buffer.from(chiave.slice(2), 'base64url').toString('utf8').startsWith('#');

/** La chiave del prodotto; vuota se viene dall'id della riga. */
const chiaveStabile = ({ letta }: RigaLetta): string => (riconosceIlProdotto(letta.chiave) ? letta.chiave : '');

const numero = (valore: unknown): number => (valore === null || valore === undefined || valore === '' ? Number.NaN : Number(valore));

function riquadroDi(righe: readonly RigaLetta[]): PosizioneOfferta['riquadro'] {
  for (const { riga } of righe) {
    const riquadro = riquadroInPagina({
      x: numero(riga.x), y: numero(riga.y), w: numero(riga.w), h: numero(riga.h),
      larghezzaPagina: numero(riga.w_page), altezzaPagina: numero(riga.h_page),
    });
    if (riquadro) return riquadro;
  }
  return null;
}

/** Il primo valore presente fra le righe del box. */
const primo = <T>(righe: readonly RigaLetta[], valore: (letta: RigaLetta) => T | null): T | null => {
  for (const letta of righe) {
    const trovato = valore(letta);
    if (trovato !== null) return trovato;
  }
  return null;
};

function scontiStampati({ campi }: RigaLetta, lettura: LetturaReferenza): number[] {
  const etichette = new Set(lettura.etichetteSconto.map(normale));
  const sconti = campi
    .filter(campo => etichette.has(campo.etichetta) || lettura.stileSconto.test(campo.paragrafo))
    .map(campo => numeroStampato(campo.testo))
    .filter((sconto): sconto is number => sconto !== null && sconto > 0 && sconto < 100);
  return [...new Set(sconti)];
}

/** Il nome del reparto per il pubblico: un numero o una sigla non dicono niente a chi fa la spesa. */
function nomeReparto(reparto: { descrizione: string; marketing?: boolean } | null): string | null {
  if (!reparto) return null;
  if (reparto.marketing) return reparto.descrizione;
  return /\p{L}{4,}/u.test(reparto.descrizione) && !/^Reparto \d+$/i.test(reparto.descrizione)
    ? nomeRepartoLeggibile(reparto.descrizione)
    : null;
}

function leggiBox(box: BoxKit, righe: readonly RigaLetta[], reparto: string | null, pagine: number, fonte: FonteOfferte): BoxWeb {
  const { lettura, agenzia } = fonte;
  const principale = righe.find(({ letta }) => riconosceIlProdotto(letta.chiave)) ?? righe[0];
  // Prezzo, barrato e sconto dalla stessa riga, come negli insight
  const conPrezzo = righe.find(({ stampata }) => stampata.prezzo !== null) ?? principale;
  const { prezzo, barrato } = conPrezzo.stampata;
  const testi = principale.stampata.nome === DESCRIZIONE_ASSENTE ? principale.letta : principale.stampata;

  const incerta = primo(righe, ({ riga }) => agenzia?.meccanicaIncerta?.(riga) ?? null)
    ?? (box.meccanica === 'nxm' ? { etichetta: null } : null);
  const prezzoIlleggibile = incerta === null && prezzo === null && campoDelPrezzo(conPrezzo, lettura) !== undefined;
  const sconto = conPrezzo.scontoStampato;
  // Senza prezzo, un barrato o una percentuale da soli non dicono quanto si paga
  const prezzoIncerto = incerta !== null || prezzoIlleggibile || (prezzo === null && (barrato !== null || sconto !== null));

  const punti = primo(righe, ({ stampata }) => stampata.punti);
  const prezziDelBox = new Set(box.prodotti.map(prodotto => prodotto.prezzo));
  const chiavi = [principale.letta.chiave, ...box.prodotti.map(prodotto => prodotto.chiave)].filter(riconosceIlProdotto);
  const pagina = box.pagina !== null && box.pagina <= pagine ? box.pagina : null;
  const dal = primo(righe, ({ riga }) => giornoDi(datoDellaRiga(riga, 'data_da')));
  const al = primo(righe, ({ riga }) => giornoDi(datoDellaRiga(riga, 'data_a')));
  const dateValide = dal === null || al === null || dal <= al;

  return {
    offerta: {
      nome: testi.nome === DESCRIZIONE_ASSENTE ? 'Prodotto in offerta' : testi.nome,
      marca: testi.marca,
      tipo: testi.tipo,
      // "al kg" da solo e' l'unita' del prezzo
      formato: /^al kg$/i.test(testi.formato ?? '') ? null : testi.formato,
      condizioni: principale.condizioni,
      prezzo: prezzoIncerto ? null : prezzo,
      prezzoIncerto,
      barrato: prezzoIncerto ? null : barrato,
      unita: unitaDelPrezzo(conPrezzo, lettura),
      prezzoAlKg: conPrezzo.stampata.prezzoAlKg ?? prezzoPer100(conPrezzo, lettura),
      sconto,
      punti,
      sottocosto: righe.some(({ letta }) => letta.sottocosto),
      conCarta: righe.some(conCarta),
      etichettaMeccanica: incerta?.etichetta ?? null,
      reparto,
      dal: dateValide ? dal : null,
      al: dateValide ? al : null,
      foto: [...new Set(righe.flatMap(({ letta }) => letta.foto))],
    },
    posizione: pagina === null ? null : { pagina, riquadro: riquadroDi(righe) },
    chiavi: [...new Set(chiavi)],
    controlli: {
      prezzoIlleggibile,
      confrontabile: !prezzoIncerto && punti === null && box.meccanica !== 'punti'
        && prezziDelBox.size <= 1 && !/50al50/i.test(meccaniche(conPrezzo.riga)),
      scontiStampati: scontiStampati(conPrezzo, lettura),
      ean: box.prodotti.flatMap(prodotto => eanDi(prodotto.ean)),
    },
  };
}

// ─── Il volantino ───────────────────────────────────────────────────

const confronta = <T extends string | number>(a: T, b: T): number => (a < b ? -1 : a > b ? 1 : 0);

/** Pagina, dall'alto, da sinistra; a parita' il contenuto, mai gli id delle righe, che cambiano a ogni esportazione. */
const nellOrdineDelVolantino = (a: BoxWeb, b: BoxWeb): number =>
  confronta(a.posizione?.pagina ?? Infinity, b.posizione?.pagina ?? Infinity)
  || confronta(a.posizione?.riquadro?.y ?? Infinity, b.posizione?.riquadro?.y ?? Infinity)
  || confronta(a.posizione?.riquadro?.x ?? Infinity, b.posizione?.riquadro?.x ?? Infinity)
  || confronta(JSON.stringify([a.chiavi, a.offerta]), JSON.stringify([b.chiavi, b.offerta]));

/** Larghezza/altezza di ogni pagina: quella dei suoi box o, per le pagine senza box, del resto del volantino. */
function proporzioniDellePagine(righe: readonly RigaReferenza[], pagine: number): number[] {
  const perPagina = new Map<number, number>();
  for (const riga of righe) {
    const proporzione = numero(riga.w_page) / numero(riga.h_page);
    if (Number.isFinite(proporzione) && proporzione > 0 && !perPagina.has(numero(riga.pag))) {
      perPagina.set(numero(riga.pag), Math.round(proporzione * 10_000) / 10_000);
    }
  }
  // Senza nessuna misura, un foglio A4
  const comune = perPagina.values().next().value ?? 0.7071;
  return Array.from({ length: pagine }, (_, indice) => perPagina.get(indice + 1) ?? comune);
}

/**
 * Le date restano solo dove cambiano l'arco complessivo del kit: le altre offerte seguono la promozione. Se
 * tutto il kit vale meno della promozione le date restano ovunque, o un prezzo varrebbe anche dopo la sua fine.
 */
function togliDateComuni(box: readonly BoxWeb[], { dal, al }: FonteOfferte['periodo']): BoxWeb[] {
  // Un'offerta senza date sue vale per tutta la promozione, che entra cosi' nell'arco
  const inizio = box.map(({ offerta }) => offerta.dal ?? dal ?? '').sort()[0];
  const fine = box.map(({ offerta }) => offerta.al ?? al ?? '').sort().at(-1);
  const inizioComune = dal === null || (inizio ?? '') <= dal;
  const fineComune = al === null || (fine ?? '') >= al;
  return box.map(singolo => ({
    ...singolo,
    offerta: {
      ...singolo.offerta,
      dal: inizioComune && singolo.offerta.dal === inizio ? null : singolo.offerta.dal,
      al: fineComune && singolo.offerta.al === fine ? null : singolo.offerta.al,
    },
  }));
}

/** Quanti dati ha un'offerta: la copertina ripete il prodotto con una descrizione ridotta. */
const completezza = (offerta: OffertaDelBox): number =>
  Object.values(offerta).filter(valore => valore !== null && valore !== false && !(Array.isArray(valore) && valore.length === 0)).length;

/** Lo stesso prodotto allo stesso prezzo, con la stessa meccanica e le stesse date, e' un'offerta sola. */
const stessaOfferta = ({ chiavi, offerta }: BoxWeb): string =>
  JSON.stringify([
    chiavi[0], offerta.prezzo, offerta.prezzo === null ? offerta.sconto : null, offerta.unita,
    offerta.etichettaMeccanica, offerta.conCarta, offerta.dal, offerta.al,
  ]);

const misura = (valore: unknown): number => {
  const letta = numero(valore);
  return Number.isNaN(letta) ? Infinity : letta;
};

/**
 * Pagina e posizione, come referenzeDelKit; le righe di uno stesso box hanno la stessa posizione e fra loro
 * decide il contenuto, prima chi ha il prezzo. La prima e' il prodotto principale, da cui viene l'id
 * dell'offerta: ora e id delle righe cambiano a ogni esportazione, e l'id cambierebbe con loro.
 */
const nellOrdineDelKit = (a: RigaLetta, b: RigaLetta): number =>
  confronta(misura(a.riga.pag), misura(b.riga.pag))
  || confronta(misura(a.riga.y), misura(b.riga.y))
  || confronta(misura(a.riga.x), misura(b.riga.x))
  || confronta(Number(a.stampata.prezzo === null), Number(b.stampata.prezzo === null))
  || confronta(chiaveStabile(a), chiaveStabile(b))
  || confronta(JSON.stringify(a.campi), JSON.stringify(b.campi));

export function offerteWeb(fonte: FonteOfferte, segreto: string): OfferteLette {
  const righe = fonte.righe.map(riga => leggiRiga(riga, fonte)).sort(nellOrdineDelKit);
  const perId = new Map(righe.map(letta => [letta.riga.id, letta] as const));
  const boxLetti = boxDelKit(righe.map(({ letta }) => letta));
  const pagine = fonte.pagine || Math.max(0, ...boxLetti.map(box => box.pagina ?? 0));
  const { contesto } = fonte;
  const reparti = boxInsight(boxLetti, {
    totalePagine: pagine,
    anagraficaReparti: contesto.anagraficaReparti,
    marcheDistributore: [],
    repartoConfigurato: id => repartoConfigurato((perId.get(id) as RigaLetta).riga, contesto),
    urlFoto: guid => guid,
    risolviReparto: contesto.risolviReparto,
  }).map(({ reparto }) => nomeReparto(reparto));

  const box = togliDateComuni(
    boxLetti.map((singolo, indice) =>
      leggiBox(singolo, singolo.referenze.map(({ id }) => perId.get(id) as RigaLetta), reparti[indice], pagine, fonte)),
    fonte.periodo,
  ).sort(nellOrdineDelVolantino);

  // Senza prezzo e senza il box da mostrare la scheda non direbbe niente
  const gruppi = new Map<string, BoxWeb[]>();
  for (const singolo of box.filter(({ offerta, posizione }) => offerta.prezzo !== null || posizione?.riquadro)) {
    // Un box senza prodotto riconoscibile resta a se': il suo posto nella pagina e' l'unica cosa che lo distingue
    const gruppo = singolo.chiavi.length > 0 ? stessaOfferta(singolo) : JSON.stringify([singolo.posizione, gruppi.size]);
    gruppi.set(gruppo, [...(gruppi.get(gruppo) ?? []), singolo]);
  }

  const chiavi: ChiaviOfferte = {};
  const usi = new Map<string, number>();
  const offerte = [...gruppi.values()].map((gruppo): OffertaPubblica => {
    const migliore = gruppo.reduce((scelto, altro) => (completezza(altro.offerta) > completezza(scelto.offerta) ? altro : scelto));
    const posizioni = gruppo.flatMap(({ posizione }) => posizione ?? []);
    const identita = gruppo[0].chiavi[0] ?? JSON.stringify(gruppo[0].posizione);
    const base = createHmac('sha256', segreto).update(identita).digest('hex').slice(0, CIFRE_IMPRONTA);
    const uso = (usi.get(base) ?? 0) + 1;
    usi.set(base, uso);
    const id = uso === 1 ? base : `${base}-${uso}`;
    chiavi[id] = [...new Set(gruppo.flatMap(singolo => singolo.chiavi))];
    return {
      id,
      ...migliore.offerta,
      condizioni: [...new Set([migliore, ...gruppo].flatMap(({ offerta }) => offerta.condizioni))],
      foto: [...new Set([migliore, ...gruppo].flatMap(({ offerta }) => offerta.foto))],
      posizioni,
      haRitaglio: posizioni.some(({ riquadro }) => riquadro !== null),
    };
  });
  return { box, offerte, chiavi, proporzioni: proporzioniDellePagine(fonte.righe, pagine) };
}
