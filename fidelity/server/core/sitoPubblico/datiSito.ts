import {
  baseImmaginiAnteprima,
  baseImmaginiSito,
  cifreKit,
  nomeDelVolantino,
  paginaAnteprimaKit,
  percorsoFoto,
  percorsoImmagineBlocco,
  percorsoImmagineCaricata,
  percorsoImmaginePagina,
  percorsoIndirizzo,
  percorsoNegozio,
  percorsoVolantino,
  percorsoVolantinoNegozio,
  type PercorsoSito,
} from '../../../lib/sitoWeb/percorsi';
import { validitaOfferta } from '../../../lib/sitoWeb/offerte';
import { leggiBlocchiFissi } from '../../../lib/sitoWeb/regia/blocchi';
import { regiaDellArea } from '../../../lib/sitoWeb/regia/regia';
import type { AnteprimaRegia, BlocchiFissi, ContenutoRegia, Regia } from '../../../lib/sitoWeb/regia/tipi';
import { applicaRitocchi } from '../../../lib/sitoWeb/ritocchi';
import { stileCompleto } from '../../../lib/sitoWeb/stile';
import {
  type CorniceSito,
  type DatiPagina,
  type ImmagineCaricata,
  type IndirizzoPubblico,
  type NegozioPubblico,
  type SchedaVolantino,
  STILE_PREDEFINITO,
  type StileConLogo,
} from '../../../lib/sitoWeb/tipi';
import type { IAgenziaLib } from '../agenzia_lib/types';
import { getService, TYPES } from '../di';
import type { KitLetto } from '../interfaces/IEdizioneWebService';
import type { NegozioDelSito } from '../interfaces/IRegiaService';
import type { PaginaDelKit, PaginaInProva } from '../interfaces/ISitoWebService';
import { log } from '../logger';
import { GDO } from '../models/gdo';
import { SitoWebGdo, type SitoWebGdoAttributes } from '../models/sito_web_gdo';
import { VolantinoWeb } from '../models/volantini_web';
import { negoziDelSito, negozioNelVolantino } from '../repositories/NegoziWebRepository';
import { regiePubblicate } from '../repositories/RegiaWebRepository';
import {
  contenutoEdizione,
  haAvutoEdizioni,
  indirizziDelSito,
  type IndirizzoDelSito,
  ritocchiDeiVolantini,
  trovaIndirizzo,
  vesteDelVolantino,
  volantiniDelSito,
  type VolantinoDelSito,
} from '../repositories/SitoPubblicoRepository';
import { graficheDellaGdo } from '../repositories/VesteWebRepository';
import { comeDopoPubblica } from '../services/sitoWeb/testate';
import { giornoDiRoma } from '../utils/visibilitaWebpliant';
import {
  type Allestito, allestisci, giornoDelVolantino, immaginiDeiBlocchi, immaginiDellaVeste, type Indirizzi, offertePerVisitatore, senzaSezioni,
  type Visita, type Visitatore, type VolantinoPronto,
} from './allestimento';
import { scegliVolantino } from './sceltaVolantino';

/**
 * I dati delle pagine del sito delle offerte, per il sito e per le anteprime interne. Al browser va solo
 * DatiPagina: le chiavi dei prodotti, il guid del PDF e quelli delle immagini caricate restano qui, e con loro
 * cio' che la regia nasconde, rimanda a un altro giorno o riserva a un altro punto vendita.
 */

/** Il sito di una GDO, letto una volta per richiesta. */
export interface SitoLetto {
  idGdo: string;
  /** Senza la bozza dei blocchi, che non serve a nessuna lettura da fuori. */
  riga: Omit<SitoWebGdoAttributes, 'composizione_bozza'> | null;
  nomeGdo: string;
}

const SUL_SITO: Indirizzi = {
  anteprima: false,
  // Il guid dell'immagine in Olimpo non esce
  srcInsegna: ({ id }) => percorsoImmagineCaricata(id),
  srcBlocco: ({ id }, idKit, idPuntoVendita) => percorsoImmagineBlocco(id, idKit, idPuntoVendita),
  baseImmagini: baseImmaginiSito,
};

const LATO_ANTEPRIMA = 640;
const IN_ANTEPRIMA: Indirizzi = {
  anteprima: true,
  srcInsegna: ({ guid }) => percorsoFoto(guid, LATO_ANTEPRIMA),
  srcBlocco: ({ guid }) => percorsoFoto(guid, LATO_ANTEPRIMA),
  baseImmagini: baseImmaginiAnteprima,
};

export const leggiSito = async (idGdo: string): Promise<SitoLetto> => {
  const [riga, gdo] = await Promise.all([
    SitoWebGdo.findByPk(idGdo, { attributes: { exclude: ['composizione_bozza'] }, raw: true }),
    GDO.findByPk(idGdo, { attributes: ['nome_gdo'], raw: true }),
  ]);
  return { idGdo, riga, nomeGdo: gdo?.nome_gdo ?? '' };
};

const stileDi = ({ riga }: SitoLetto): StileConLogo =>
  stileCompleto(riga?.stile, getService<IAgenziaLib>(TYPES.AgenziaLib).sitoWeb?.stile ?? STILE_PREDEFINITO);

const fissiDi = ({ riga }: SitoLetto): BlocchiFissi => leggiBlocchiFissi(riga?.composizione ?? null);

/** Testata e pie' di pagina, uguali in ogni pagina. */
function comune(sito: SitoLetto, { anteprima, srcInsegna }: Indirizzi): { cornice: CorniceSito; anteprima: boolean } {
  const { logo, firma, ...stile } = stileDi(sito);
  const { legale } = sito.riga ?? {};
  return {
    cornice: {
      nomeGdo: sito.nomeGdo, stile, logo: logo && srcInsegna(logo), firma: firma && srcInsegna(firma),
      ragioneSociale: legale?.ragioneSociale ?? '', note: legale?.note ?? '',
    },
    anteprima,
  };
}

const comeIndirizzo = ({ insegna, area, percorso }: IndirizzoDelSito): IndirizzoPubblico => ({ insegna, area, href: percorsoIndirizzo(percorso) });

const comeNegozio = ({ nome, indirizzo }: NegozioDelSito, href: string): NegozioPubblico => ({ nome, indirizzo, href });

// ─── Volantini pronti ───────────────────────────────────────────────

/** Un volantino con il suo contenuto. `versioneVeste` assente: la lettura del PDF non si prende dalla memoria. */
type DaPreparare = Pick<VolantinoPronto, 'idKit' | 'idCanale' | 'idArea' | 'nome' | 'href' | 'dal' | 'al' | 'letto' | 'regia'> & { versioneVeste?: string | null };

/** Gli id delle grafiche citate. Con dati scritti male nessuno: se ne accorge, e lo dice, l'allestimento. */
function graficheCitate({ letta, regia, idArea }: Pick<VolantinoPronto, 'letta' | 'regia' | 'idArea'>): string[] {
  try {
    const { titolo } = regiaDellArea(regia, idArea);
    const lette = letta ? [letta.lettura.titolo?.grafica, ...letta.lettura.capitoli.map(({ testata }) => testata?.grafica)] : [];
    return [...lette, titolo?.tipo === 'grafica' && titolo.grafica].filter(id => typeof id === 'string');
  } catch {
    return [];
  }
}

/** Ritocchi, veste e grafiche di piu' volantini insieme, con una query per ognuna. */
async function prepara(idGdo: string, volantini: readonly DaPreparare[]): Promise<VolantinoPronto[]> {
  const [ritocchi, ...lette] = await Promise.all([
    ritocchiDeiVolantini(volantini.map(({ idKit }) => idKit)),
    ...volantini.map(({ idKit, letto, versioneVeste }) =>
      vesteDelVolantino(idKit, letto.contenuto.improntaPdf, versioneVeste).catch((errore: unknown) => {
        log.error('Sito delle offerte: veste non letta, resta l\'aspetto dell\'insegna', errore, { idKit });
        return null;
      })),
  ]);
  const grafiche = await graficheDellaGdo(idGdo, [...new Set(volantini.flatMap((volantino, i) => graficheCitate({ ...volantino, letta: lette[i] })))]);
  return volantini.map(({ versioneVeste: _versione, ...volantino }, i) => {
    const { contenuto, privato } = volantino.letto;
    return { ...volantino, letta: lette[i], grafiche, offerte: applicaRitocchi(contenuto.offerte, privato.chiavi, ritocchi.get(volantino.idKit) ?? []).offerte };
  });
}

/** Volantini del sito, con il contenuto della loro edizione e la regia pubblicata. */
async function preparaDelSito(idGdo: string, volantini: readonly VolantinoDelSito[], hrefDi: (nome: string, idKit: string) => string): Promise<VolantinoPronto[]> {
  const [letti, regie] = await Promise.all([
    Promise.all(volantini.map(({ idEdizione }) => contenutoEdizione(idEdizione))),
    regiePubblicate(idGdo, volantini),
  ]);
  return prepara(idGdo, volantini.map(({ idKit, idCanale, idArea, nomeSito, dal, al, versioneVeste }, i) => {
    const nome = nomeDelVolantino(nomeSito, dal, al);
    return { idKit, idCanale, idArea, nome, href: hrefDi(nome, idKit), dal, al, letto: letti[i], regia: regie[i], versioneVeste };
  }));
}

// ─── La pagina di un volantino ──────────────────────────────────────

/** Da dove si entra: l'insegna e l'area, o un loro punto vendita. */
interface Entrata {
  indirizzo: IndirizzoPubblico;
  negozio: NegozioDelSito | null;
  hrefVolantino: (nome: string, idKit: string) => string;
  hrefNegozio: (negozio: NegozioDelSito) => string;
}

const comeScheda = ({ nome, href, dal, al }: VolantinoPronto, { offerte, baseImmagini, conLettura, veste: { titolo, fondo } }: Allestito): SchedaVolantino => ({
  nome, href, dal, al, offerte: offerte.length,
  copertina: percorsoImmaginePagina(baseImmagini, 1, 'miniatura'),
  veste: conLettura ? { titolo, fondo } : null,
});

/** I prodotti che un volantino offre oggi a questo visitatore: niente se non e' in corso. */
function prodottiDiOggi({ dal, al, letto }: VolantinoPronto, { offerte }: Allestito, oggi: string): ReadonlySet<string> {
  if (oggi < dal || oggi > al) return new Set();
  return new Set(offerte.filter(offerta => validitaOfferta(offerta, oggi) === 'valida').flatMap(({ id }) => letto.privato.chiavi[id] ?? []));
}

async function paginaVolantino(
  sito: SitoLetto, { indirizzo, negozio, hrefNegozio }: Entrata, volantino: VolantinoPronto, altri: readonly VolantinoPronto[], visita: Visita
): Promise<AnteprimaRegia> {
  const { idKit, idCanale, idArea, nome, href, dal, al, letto: { contenuto: { proporzioni }, privato } } = volantino;
  const allestito = allestisci(volantino, visita);
  const [negozi, nelVolantino] = await Promise.all([
    allestito.sezioni.some(({ tipo }) => tipo === 'punti-vendita') ? negoziDelSito(sito.idGdo, { idCanale, idArea }) : [],
    negozio === null || negozioNelVolantino(negozio.id, idKit),
  ]);
  const { veste, sezioni, voci, orfani, offerte, ultimiGiorni, baseImmagini } = negozi.length > 0 ? allestito : senzaSezioni(allestito, 'punti-vendita');

  const { oggi } = visita;
  const altriAllestiti = altri.map(altro => ({ altro, allestitoSuo: allestisci(altro, visita) }));
  const altriDiOggi = altriAllestiti.map(({ altro, allestitoSuo }) => ({ nome: altro.nome, href: altro.href, prodotti: prodottiDiOggi(altro, allestitoSuo, oggi) }));
  return {
    pagina: {
      ...comune(sito, visita.indirizzi),
      tipo: 'volantino',
      indirizzo,
      negozio: negozio && { ...comeNegozio(negozio, hrefNegozio(negozio)), nelVolantino },
      negozi: negozi.map(altroNegozio => comeNegozio(altroNegozio, hrefNegozio(altroNegozio))),
      veste,
      volantino: { nome, href, dal, al, proporzioni, baseImmagini },
      oggi,
      giorno: giornoDelVolantino(oggi, volantino),
      offerte: offerte.map((offerta) => {
        const [chiave] = privato.chiavi[offerta.id] ?? [];
        const ultimoGiorno = ultimiGiorni.get(offerta.id);
        return {
          ...offerta,
          ...(ultimoGiorno !== undefined && { ultimoGiorno }),
          ancheIn: chiave === undefined ? [] : altriDiOggi.filter(({ prodotti }) => prodotti.has(chiave)).map(altro => ({ nome: altro.nome, href: altro.href })),
        };
      }),
      sezioni,
      altri: altriAllestiti.map(({ altro, allestitoSuo }) => comeScheda(altro, allestitoSuo)),
    },
    voci,
    orfani,
  };
}

// ─── Un'insegna e un'area ───────────────────────────────────────────

const visibile = ({ visibileDal }: VolantinoDelSito, oggi: string): boolean => visibileDal <= oggi;

/**
 * Quello che si vede oggi da un'entrata, o un suo volantino: null se quel volantino oggi non si vede. Senza
 * volantini da mostrare dice quando arriva il prossimo.
 */
async function paginaDaEntrata(sito: SitoLetto, dove: Pick<IndirizzoDelSito, 'idCanale' | 'idArea'>, entrata: Entrata, cifre?: string): Promise<DatiPagina | null> {
  const oggi = giornoDiRoma(new Date());
  const volantini = await volantiniDelSito(sito.idGdo, oggi, { idCanale: dove.idCanale, idArea: dove.idArea });
  const pronti = await preparaDelSito(sito.idGdo, volantini.filter(volantino => visibile(volantino, oggi)), entrata.hrefVolantino);

  const offerteDi = new Map(pronti.map(({ idKit, letto }) => [idKit, letto.contenuto.offerte.length]));
  const { principale, altri, prossimoDal } = scegliVolantino(volantini.map(volantino => ({ ...volantino, offerte: offerteDi.get(volantino.idKit) ?? 0 })), oggi);
  const inOrdine = [principale, ...altri].flatMap(idKit => pronti.filter(volantino => volantino.idKit === idKit));
  const scelto = cifre === undefined ? inOrdine[0] : inOrdine.find(({ idKit }) => cifreKit(idKit) === cifre);
  if (scelto) {
    const visita = { oggi, idPuntoVendita: entrata.negozio?.id ?? null, fissi: fissiDi(sito), stile: stileDi(sito), indirizzi: SUL_SITO };
    return (await paginaVolantino(sito, entrata, scelto, inOrdine.filter(altro => altro !== scelto), visita)).pagina;
  }
  return cifre === undefined ? { ...comune(sito, SUL_SITO), tipo: 'nessuna-offerta', indirizzo: entrata.indirizzo, prossimoDal } : null;
}

const hrefNegozio = ({ id, nome }: NegozioDelSito): string => percorsoNegozio(id, nome);

// ─── Il sito pubblico ───────────────────────────────────────────────

/** Un indirizzo del sito, o un suo volantino. Con `rimando` la pagina sta altrove; null se non esiste. */
export async function paginaPubblica(sito: SitoLetto, percorso: string, cifre?: string): Promise<DatiPagina | { rimando: string } | null> {
  const indirizzo = await trovaIndirizzo(sito.idGdo, { percorso });
  if (!indirizzo) return null;
  const pagina = await paginaDaEntrata(sito, indirizzo, {
    indirizzo: comeIndirizzo(indirizzo), negozio: null, hrefVolantino: (nome, idKit) => percorsoVolantino(indirizzo.percorso, nome, idKit), hrefNegozio,
  }, cifre);
  const stabile = percorsoIndirizzo(indirizzo.percorso);
  if (!pagina) {
    // Finito o ritirato: chi ha il collegamento trova le offerte di oggi
    return await haAvutoEdizioni(sito.idGdo, indirizzo.idCanale, indirizzo.idArea, cifre) ? { rimando: stabile } : null;
  }
  if (indirizzo.percorso === percorso) return pagina;
  return { rimando: cifre !== undefined && pagina.tipo === 'volantino' ? pagina.volantino.href : stabile };
}

/**
 * La pagina di un punto vendita, o un volantino visto da li'. Contano le cifre: un nome vecchio o sbagliato
 * rimanda a quello giusto, e cifre di nessuno o di piu' di uno non esistono. `percorso` e' quello chiesto.
 */
export async function paginaDelNegozio(
  sito: SitoLetto, percorso: string, { cifreNegozio, cifreKit: cifre }: Pick<Extract<PercorsoSito, { tipo: 'negozio' }>, 'cifreNegozio' | 'cifreKit'>
): Promise<DatiPagina | { rimando: string } | null> {
  const [negozio, omonimo] = await negoziDelSito(sito.idGdo, { cifre: cifreNegozio });
  const indirizzo = negozio && !omonimo ? await trovaIndirizzo(sito.idGdo, { idCanale: negozio.idCanale, idArea: negozio.idArea }) : null;
  if (!negozio || !indirizzo) return null;

  const href = hrefNegozio(negozio);
  const pagina = await paginaDaEntrata(sito, indirizzo, {
    indirizzo: comeIndirizzo(indirizzo), negozio, hrefVolantino: (nome, idKit) => percorsoVolantinoNegozio(href, nome, idKit), hrefNegozio,
  }, cifre ?? undefined);
  if (!pagina) return await haAvutoEdizioni(sito.idGdo, indirizzo.idCanale, indirizzo.idArea, cifre ?? undefined) ? { rimando: href } : null;
  if (percorso === href || percorso.startsWith(`${href}/`)) return pagina;
  return { rimando: cifre !== null && pagina.tipo === 'volantino' ? pagina.volantino.href : href };
}

/** La scelta dell'insegna e dell'area: solo gli indirizzi con un volantino visibile. */
export async function paginaScelta(sito: SitoLetto): Promise<DatiPagina> {
  const oggi = giornoDiRoma(new Date());
  const [indirizzi, volantini] = await Promise.all([indirizziDelSito(sito.idGdo), volantiniDelSito(sito.idGdo, oggi)]);
  const conVolantino = indirizzi.filter(({ idCanale, idArea }) =>
    volantini.some(volantino => volantino.idCanale === idCanale && volantino.idArea === idArea && visibile(volantino, oggi)));
  if (conVolantino.length > 0) return { ...comune(sito, SUL_SITO), tipo: 'scelta', indirizzi: conVolantino.map(comeIndirizzo) };
  return { ...comune(sito, SUL_SITO), tipo: 'nessuna-offerta', indirizzo: null, prossimoDal: volantini.map(({ dal }) => dal).sort()[0] ?? null };
}

export const paginaPrivacy = (sito: SitoLetto): DatiPagina =>
  ({ ...comune(sito, SUL_SITO), tipo: 'privacy', testo: sito.riga?.legale?.privacy ?? '' });

export const paginaInArrivo = (sito: SitoLetto, dal: string): DatiPagina => ({ ...comune(sito, SUL_SITO), tipo: 'in-arrivo', dal });

export const paginaNonTrovata = (sito: SitoLetto): DatiPagina => ({ ...comune(sito, SUL_SITO), tipo: 'non-trovata' });

// ─── Le immagini del sito pubblico ──────────────────────────────────

/**
 * Che cosa vede oggi un visitatore, per decidere delle immagini: tutto insieme e non una per una, perche' chi
 * chiama lo tiene in memoria (index.ts). Il risultato dipende solo dagli argomenti e da cio' che c'e' nel database.
 */

/** Il volantino di un'immagine; null se oggi non si vede. */
export const volantinoVisibile = async (idGdo: string, idKit: string, oggi: string): Promise<VolantinoDelSito | null> =>
  (await volantiniDelSito(idGdo, oggi, { idKit })).find(candidato => visibile(candidato, oggi)) ?? null;

/** Chi chiede un'immagine: il punto vendita e' quello dell'indirizzo, se e' dell'insegna e dell'area del volantino. */
async function visitatoreDi(idGdo: string, { idCanale, idArea }: VolantinoDelSito, oggi: string, cifreNegozio: string | undefined): Promise<Visitatore> {
  const [negozio, omonimo] = cifreNegozio === undefined ? [] : await negoziDelSito(idGdo, { cifre: cifreNegozio });
  const suo = negozio && !omonimo && negozio.idCanale === idCanale && negozio.idArea === idArea;
  return { oggi, idPuntoVendita: suo ? negozio.id : null };
}

/** Il volantino di un'immagine come lo compone la sua pagina, e chi lo guarda. */
async function comeNellaPagina(idGdo: string, volantino: VolantinoDelSito, oggi: string, cifreNegozio: string | undefined): Promise<[VolantinoPronto, Visitatore]> {
  const [[pronto], visitatore] = await Promise.all([preparaDelSito(idGdo, [volantino], () => ''), visitatoreDi(idGdo, volantino, oggi, cifreNegozio)]);
  return [pronto, visitatore];
}

/** Gli id delle offerte che questo visitatore puo' vedere: di una nascosta o riservata ad altri non esce nemmeno il box stampato. */
export async function offerteVisibili(idGdo: string, volantino: VolantinoDelSito, oggi: string, cifreNegozio?: string): Promise<ReadonlySet<string>> {
  const { idKit, idEdizione } = volantino;
  const [{ contenuto, privato }, ritocchi, [regia]] = await Promise.all([
    contenutoEdizione(idEdizione), ritocchiDeiVolantini([idKit]), regiePubblicate(idGdo, [volantino]),
  ]);
  const idDi = (offerte: readonly { id: string }[]): ReadonlySet<string> => new Set(offerte.map(({ id }) => id));
  // Quasi nessuna regia tocca i capitoli: allora non serve comporre la pagina. Una regia senza capitoli scritti e'
  // rovinata, e la pagina non mostra offerte
  if (regia.capitoli && Object.keys(regia.capitoli).length === 0) return idDi(applicaRitocchi(contenuto.offerte, privato.chiavi, ritocchi.get(idKit) ?? []).offerte);
  return idDi(offertePerVisitatore(...await comeNellaPagina(idGdo, volantino, oggi, cifreNegozio)));
}

/** Le impronte delle immagini della veste che la pagina di questo visitatore usa. */
export const immaginiVesteVisibili = async (idGdo: string, volantino: VolantinoDelSito, oggi: string, cifreNegozio?: string): Promise<ReadonlySet<string>> =>
  immaginiDellaVeste(...await comeNellaPagina(idGdo, volantino, oggi, cifreNegozio));

/** Le immagini caricate nei blocchi, solo quelle che la pagina di quel volantino oggi mostra a questo visitatore. */
export async function immaginiDeiBlocchiVisibili(idGdo: string, volantino: VolantinoDelSito, oggi: string, cifreNegozio?: string): Promise<ImmagineCaricata[]> {
  const [sito, [pronto, visitatore]] = await Promise.all([leggiSito(idGdo), comeNellaPagina(idGdo, volantino, oggi, cifreNegozio)]);
  return immaginiDeiBlocchi(pronto, visitatore, fissiDi(sito));
}

/** Il logo e la firma: sempre visibili, anche prima dell'apertura del sito. */
export async function immaginiDellInsegna(idGdo: string): Promise<ImmagineCaricata[]> {
  const riga = await SitoWebGdo.findByPk(idGdo, { attributes: ['stile'], raw: true });
  return [riga?.stile?.logo, riga?.stile?.firma].filter(immagine => !!immagine);
}

// ─── Le anteprime interne ───────────────────────────────────────────

/** Un kit dai suoi dati vivi, come lo mostrerebbe il sito. I collegamenti restano nell'anteprima: il kit puo' non essere sul sito. */
async function anteprima(
  sito: SitoLetto, kit: KitLetto, { regia, fissi, giorno, idPuntoVendita }: { regia: Regia; fissi: BlocchiFissi; giorno: string; idPuntoVendita: string | null },
  comeSaranno = (grafiche: VolantinoPronto['grafiche']): VolantinoPronto['grafiche'] => grafiche
): Promise<AnteprimaRegia> {
  const { idCanale, idArea, dal, al, contenuto: { insegna, area } } = kit;
  const idKit = kit.idKit.toLowerCase();
  const href = paginaAnteprimaKit(idKit);
  const [scelte, negozi] = await Promise.all([
    VolantinoWeb.findByPk(idKit, { attributes: ['nome_sito'], raw: true }),
    idPuntoVendita === null ? [] : negoziDelSito(sito.idGdo, { idCanale, idArea }),
  ]);
  const negozio = negozi.find(({ id }) => id === idPuntoVendita?.toLowerCase()) ?? null;
  const [volantino] = await prepara(sito.idGdo, [{
    idKit, idCanale, idArea, nome: nomeDelVolantino(scelte?.nome_sito ?? null, dal, al), href, dal, al, letto: kit, regia,
  }]);
  return paginaVolantino(
    sito,
    { indirizzo: { insegna, area, href }, negozio, hrefVolantino: () => href, hrefNegozio: ({ id }) => `${href}#${cifreKit(id)}` },
    { ...volantino, grafiche: comeSaranno(volantino.grafiche) },
    [],
    { oggi: giorno, idPuntoVendita: negozio?.id ?? null, fissi, stile: stileDi(sito), indirizzi: IN_ANTEPRIMA },
  );
}

export const paginaDelKit: PaginaDelKit = async (idGdo, kit) => {
  const [sito, [regia]] = await Promise.all([leggiSito(idGdo), regiePubblicate(idGdo, [kit])]);
  return (await anteprima(sito, kit, { regia, fissi: fissiDi(sito), giorno: giornoDiRoma(new Date()), idPuntoVendita: null })).pagina;
};

export const paginaInProva: PaginaInProva = async (idGdo, kit, prova: ContenutoRegia & { giorno: string; idPuntoVendita: string | null }) =>
  anteprima(await leggiSito(idGdo), kit, prova, grafiche => comeDopoPubblica(grafiche, prova.regia));
