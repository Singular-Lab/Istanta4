import { isDeepStrictEqual } from 'node:util';
import { QueryTypes, type Transaction } from 'sequelize';
import { MEMBRI_MINIMI_PROXY } from '../../../lib/areeCanali/proxy';
import { STATO_LAVORAZIONE_KIT_RUNTIME, STATO_PROMO } from '../../../lib/enums';
import { leggiBlocchiFissi } from '../../../lib/sitoWeb/regia/blocchi';
import { type ContenutoRegia, type Regia, REGIA_VUOTA, type RegiaAperta, type VersioniRegia } from '../../../lib/sitoWeb/regia/tipi';
import { problemaContenutoRegia } from '../../../lib/sitoWeb/regia/validatori';
import { sequelize } from '../db/SequelizeConnector';
import type { ChiaveRegia, RegiePubblicate } from '../interfaces/IRegiaService';
import { log } from '../logger';
import { RegiaWeb } from '../models/regie_web';
import { SitoWebGdo } from '../models/sito_web_gdo';
import { versioneSuperata } from '../services/sitoWeb/richiesteDelSito';
import { FUSO_WEBPLIANT } from '../utils/visibilitaWebpliant';
import { EdizioniWebRepository, type KitPerIlSito } from './EdizioniWebRepository';
import { pdfDeiKit } from './InsightVolantinoRepository';
import { KIT_VALIDI, PDF_VOLANTINO, SOSTITUZIONI_FISSE } from './PuntiVenditaVolantinoRepository';
import { salvaRigaSito } from './SitoWebRepository';

/**
 * La regia dei volantini nel database: una riga di regie_web per promozione, insegna e formato, e i blocchi
 * di tutte le promozioni in sito_web_gdo, accanto a impostazioni e stile. Le due righe si salvano insieme, e
 * solo quella che cambia sale di versione: chi lavora su un'altra promozione non riceve un conflitto. Le
 * regole (cosa si salva, cosa si conferma) stanno in RegiaService.
 */

/** Le due righe lette insieme. */
export type StatoRegia = Pick<RegiaAperta, 'versioni' | 'pubblicata' | 'bozza'>;
type Contenuti = Omit<StatoRegia, 'versioni'>;

/** Un kit volantino della linea del tempo. */
export interface VolantinoInRegia extends Pick<KitPerIlSito, 'idKit' | 'idPromo' | 'idCanale' | 'idArea' | 'idFormato' | 'insegna' | 'area' | 'formato' | 'dal' | 'al'> {
  promo: string;
  ritirato: boolean;
  /** Il guid del PDF in Olimpo; null senza PDF. */
  idPdf: string | null;
}

export interface RegiaInElenco {
  pubblicata: Regia;
  modificata: boolean;
}

/** Un blocco e la regia in cui sta, come si leggono. */
export interface RegiaConBlocco {
  idBlocco: string;
  promo: string;
  insegna: string;
  formato: string | null;
}

export interface IRegiaWebRepository {
  leggi(idGdo: string, chiave: ChiaveRegia): Promise<StatoRegia>;
  /**
   * In una transazione, con le due righe bloccate: `cambia` riceve lo stato e dice cosa diventa. Lancia un
   * conflitto, senza scrivere niente, se una delle due versioni e' superata. La prima volta crea la riga.
   */
  scrivi(
    idGdo: string,
    chiave: ChiaveRegia,
    versioni: VersioniRegia,
    idUtente: string,
    cambia: (stato: StatoRegia, transaction: Transaction) => Promise<Partial<Contenuti>>
  ): Promise<void>;
  /**
   * I kit volantino della GDO, anche non pubblicati: quelli delle promozioni che `oggi` non sono finite, e
   * quelli finiti da `finiteDal` che hanno avuto un'edizione o, con `maiSulSito`, tutti. In ordine di inizio,
   * promozione, insegna e area.
   */
  volantini(idGdo: string, oggi: string, finiteDal: string, maiSulSito?: boolean): Promise<VolantinoInRegia[]>;
  /** L'ultimo giorno del volantino con PDF che finisce piu' tardi; null se non ce ne sono. */
  fineUltimoVolantino(idGdo: string): Promise<string | null>;
  /** Quelli di una regia, di qualsiasi data. */
  volantiniDellaRegia(idGdo: string, chiave: ChiaveRegia): Promise<VolantinoInRegia[]>;
  /**
   * Un'altra regia che ha uno di questi blocchi fra i suoi, pubblicati o in bozza; null se non ce ne sono. Contano
   * solo le promozioni non finite e con un volantino: dalle altre nessuno potrebbe piu' rimediare.
   */
  altraConBlocco(idGdo: string, chiave: ChiaveRegia, idBlocchi: readonly string[], oggi: string, transaction: Transaction): Promise<RegiaConBlocco | null>;
  /** Per chiaveDellaRegia; una regia mai salvata non compare. */
  inElenco(idGdo: string, idPromo: readonly string[]): Promise<Map<string, RegiaInElenco>>;
}

export const chiaveDellaRegia = ({ idPromo, idCanale, idFormato }: ChiaveRegia): string => `${idPromo}/${idCanale}/${idFormato}`;

const comeRiga = (idGdo: string, { idPromo, idCanale, idFormato }: ChiaveRegia) =>
  ({ id_gdo: idGdo, id_promo: idPromo, id_canale: idCanale, id_formato: idFormato });

/** Una riga rovinata non deve fermare le pagine interne: vale come una regia mai salvata. */
function regiaLeggibile(salvata: Regia | null, { idPromo, idCanale, idFormato }: ChiaveRegia): Regia | null {
  if (salvata === null) return null;
  const problema = problemaContenutoRegia({ regia: salvata, fissi: { formato: 2, blocchi: [] } });
  if (problema === null) return salvata;
  log.warn('Sito web: regia salvata non leggibile, ignorata', { idPromo, idCanale, idFormato, problema });
  return null;
}

async function leggiStato(idGdo: string, chiave: ChiaveRegia, transaction?: Transaction): Promise<StatoRegia> {
  const conBlocco = transaction && { transaction, lock: transaction.LOCK.UPDATE };
  // Prima la riga del sito, uguale per tutte le regie: due salvataggi insieme si aspettano sempre in quest'ordine
  const sito = await SitoWebGdo.findByPk(idGdo, { attributes: ['versione', 'composizione', 'composizione_bozza'], raw: true, ...conBlocco });
  const riga = await RegiaWeb.findOne({ where: comeRiga(idGdo, chiave), raw: true, ...conBlocco });

  const pubblicata: ContenutoRegia = { regia: regiaLeggibile(riga?.pubblicata ?? null, chiave) ?? REGIA_VUOTA, fissi: leggiBlocchiFissi(sito?.composizione ?? null) };
  const bozza: ContenutoRegia = {
    regia: regiaLeggibile(riga?.bozza ?? null, chiave) ?? pubblicata.regia,
    fissi: sito?.composizione_bozza ? leggiBlocchiFissi(sito.composizione_bozza) : pubblicata.fissi,
  };
  return {
    versioni: { regia: riga?.versione ?? 0, sito: sito?.versione ?? 0 },
    pubblicata,
    bozza: isDeepStrictEqual(bozza, pubblicata) ? null : bozza,
  };
}

/** Quello che sta in una delle due righe: una bozza uguale alla pubblicata non e' una modifica. */
interface Parte<T> {
  pubblicata: T;
  bozza: T | null;
}

const parte = <K extends keyof ContenutoRegia>({ pubblicata, bozza }: Contenuti, campo: K): Parte<ContenutoRegia[K]> => ({
  pubblicata: pubblicata[campo],
  bozza: bozza && !isDeepStrictEqual(bozza[campo], pubblicata[campo]) ? bozza[campo] : null,
});

/** Solo cio' che cambia; null se non cambia niente. */
function cambiamenti<T>(prima: Parte<T>, dopo: Parte<T>): Partial<Parte<T>> | null {
  const valori: Partial<Parte<T>> = {
    ...(!isDeepStrictEqual(prima.pubblicata, dopo.pubblicata) && { pubblicata: dopo.pubblicata }),
    ...(!isDeepStrictEqual(prima.bozza, dopo.bozza) && { bozza: dopo.bozza }),
  };
  return Object.keys(valori).length > 0 ? valori : null;
}

/** False se un altro ha appena creato la riga. */
async function salvaRigaRegia(
  idGdo: string, chiave: ChiaveRegia, versione: number, valori: Partial<Parte<Regia>>, idUtente: string, transaction: Transaction
): Promise<boolean> {
  const where = comeRiga(idGdo, chiave);
  if (versione === 0) {
    const [, creata] = await RegiaWeb.findOrCreate({ where, defaults: { ...where, ...valori, aggiornato_da: idUtente }, transaction });
    return creata;
  }
  const [righe] = await RegiaWeb.update(
    { ...valori, versione: versione + 1, aggiornato_il: new Date(), aggiornato_da: idUtente },
    { where: { ...where, versione }, transaction }
  );
  return righe === 1;
}

async function righeDellePromozioni(idGdo: string, idPromo: readonly string[]): Promise<Array<ChiaveRegia & { pubblicata: Regia | null; modificata: boolean }>> {
  if (idPromo.length === 0) return [];
  return sequelize.query(
    `SELECT r.id_promo AS "idPromo", r.id_canale::text AS "idCanale", r.id_formato::text AS "idFormato", r.pubblicata, r.bozza IS NOT NULL AS modificata
     FROM regie_web r
     WHERE r.id_gdo = :idGdo AND r.id_promo IN (:idPromo)`,
    { replacements: { idGdo, idPromo: [...new Set(idPromo)] }, type: QueryTypes.SELECT }
  );
}

const ELIMINATI = { promoEliminata: STATO_PROMO.ELIMINATA, kitEliminato: STATO_LAVORAZIONE_KIT_RUNTIME.ELIMINATO };

/** I kit volantino attivi della GDO che rispettano la condizione, su `k` (il kit) e `p` (la promozione). */
async function volantiniCon(idGdo: string, condizione: string, valori: Record<string, string>): Promise<VolantinoInRegia[]> {
  const candidati = await sequelize.query<{ idKit: string; promo: string; ritirato: boolean }>(
    `SELECT k.id::text AS "idKit", p.nome_promo AS promo, v.ritirato_il IS NOT NULL AS ritirato
     FROM runtime_kit k
     JOIN promo p ON p.id_promo = k.id_promo AND p.stato::text <> :promoEliminata
     JOIN aree a ON a.id_aree = k.id_area AND a.id_gdo_aree = :idGdo
     JOIN canali c ON c.id_canali = k.id_canale AND c.id_gdo_canali = :idGdo
     LEFT JOIN formati fo ON fo.id_formati = k.id_formato
     LEFT JOIN volantini_web v ON v.id_runtime_kit = k.id
     WHERE k.stato_lavorazione::text <> :kitEliminato AND k.stato::text = 'ATTIVO'
       AND ${condizione}
     ORDER BY p.validita_dal, p.nome_promo, p.id_promo, c.nome_canali, c.id_canali, fo.nome_formati, k.id_formato, a.nome_aree, k.id`,
    { replacements: { ...valori, ...ELIMINATI, idGdo, fuso: FUSO_WEBPLIANT }, type: QueryTypes.SELECT }
  );
  const ids = candidati.map(({ idKit }) => idKit);
  const [kit, pdf] = await Promise.all([new EdizioniWebRepository().kit(ids), pdfDeiKit(ids)]);
  const perId = new Map(kit.map(singolo => [singolo.idKit, singolo]));
  return candidati.flatMap(({ idKit, promo, ritirato }) => {
    const singolo = perId.get(idKit);
    if (!singolo?.conVolantino || singolo.proxy) return [];
    const { idPromo, idCanale, idArea, idFormato, insegna, area, formato, dal, al } = singolo;
    return [{ idKit, idPromo, idCanale, idArea, idFormato, insegna, area, formato, dal, al, promo, ritirato, idPdf: pdf.get(idKit)?.idOlimpoCloud ?? null }];
  });
}

export class RegiaWebRepository implements IRegiaWebRepository {
  leggi(idGdo: string, chiave: ChiaveRegia): Promise<StatoRegia> {
    return leggiStato(idGdo, chiave);
  }

  async scrivi(
    idGdo: string,
    chiave: ChiaveRegia,
    versioni: VersioniRegia,
    idUtente: string,
    cambia: (stato: StatoRegia, transaction: Transaction) => Promise<Partial<Contenuti>>
  ): Promise<void> {
    await sequelize.transaction(async transaction => {
      const prima = await leggiStato(idGdo, chiave, transaction);
      if (prima.versioni.regia !== versioni.regia || prima.versioni.sito !== versioni.sito) throw versioneSuperata();
      const dopo = { ...prima, ...(await cambia(prima, transaction)) };

      const fissi = cambiamenti(parte(prima, 'fissi'), parte(dopo, 'fissi'));
      if (fissi) {
        const valori = {
          ...(fissi.pubblicata !== undefined && { composizione: fissi.pubblicata }),
          ...(fissi.bozza !== undefined && { composizione_bozza: fissi.bozza }),
        };
        if (!(await salvaRigaSito(idGdo, versioni.sito, valori, idUtente, transaction))) throw versioneSuperata();
      }
      const regia = cambiamenti(parte(prima, 'regia'), parte(dopo, 'regia'));
      if (regia && !(await salvaRigaRegia(idGdo, chiave, versioni.regia, regia, idUtente, transaction))) throw versioneSuperata();
    });
  }

  volantini(idGdo: string, oggi: string, finiteDal: string, maiSulSito = false): Promise<VolantinoInRegia[]> {
    const finiti = `(p.validita_al AT TIME ZONE :fuso)::date >= CAST(:finiteDal AS date)`;
    return volantiniCon(
      idGdo,
      maiSulSito ? finiti : `${finiti}
         AND ((p.validita_al AT TIME ZONE :fuso)::date >= CAST(:oggi AS date)
           OR EXISTS (SELECT 1 FROM edizioni_web e WHERE e.id_runtime_kit = k.id))`,
      { oggi, finiteDal }
    );
  }

  async fineUltimoVolantino(idGdo: string): Promise<string | null> {
    const [ultimo] = await sequelize.query<{ al: string }>(
      `SELECT to_char(p.validita_al AT TIME ZONE :fuso, 'YYYY-MM-DD') AS al
       FROM runtime_kit k
       JOIN promo p ON p.id_promo = k.id_promo
       JOIN aree a ON a.id_aree = k.id_area AND a.id_gdo_aree = :idGdo AND cardinality(a.membri_aree) < :membriProxy
       JOIN canali c ON c.id_canali = k.id_canale AND c.id_gdo_canali = :idGdo AND cardinality(c.membri_canali) < :membriProxy
       ${PDF_VOLANTINO}
       WHERE ${KIT_VALIDI} AND k.stato::text = 'ATTIVO' AND p.validita_al IS NOT NULL AND vol.id IS NOT NULL
       ORDER BY p.validita_al DESC
       LIMIT 1`,
      { replacements: { ...SOSTITUZIONI_FISSE, idGdo, membriProxy: MEMBRI_MINIMI_PROXY }, type: QueryTypes.SELECT }
    );
    return ultimo?.al ?? null;
  }

  volantiniDellaRegia(idGdo: string, { idPromo, idCanale, idFormato }: ChiaveRegia): Promise<VolantinoInRegia[]> {
    return volantiniCon(idGdo, 'k.id_promo::text = :idPromo AND k.id_canale = :idCanale AND k.id_formato = :idFormato', { idPromo, idCanale, idFormato });
  }

  async altraConBlocco(
    idGdo: string, { idPromo, idCanale, idFormato }: ChiaveRegia, idBlocchi: readonly string[], oggi: string, transaction: Transaction
  ): Promise<RegiaConBlocco | null> {
    if (idBlocchi.length === 0) return null;
    const conBlocco = (colonna: string): string => `jsonb_path_exists(${colonna}, '$.blocchi[*] ? (@.id == $id)', jsonb_build_object('id', cercato.id))`;
    const [trovata] = await sequelize.query<RegiaConBlocco>(
      `SELECT cercato.id AS "idBlocco", p.nome_promo AS promo, COALESCE(NULLIF(c.nome_canali, ''), c.codice_canali) AS insegna, fo.nome_formati AS formato
       FROM unnest(ARRAY[:idBlocchi]::text[]) AS cercato(id)
       JOIN regie_web r ON r.id_gdo = :idGdo AND (r.id_promo, r.id_canale::text, r.id_formato::text) <> (:idPromo, :idCanale, :idFormato)
         AND (${conBlocco('r.pubblicata')} OR ${conBlocco('r.bozza')})
       JOIN promo p ON p.id_promo::text = r.id_promo AND p.stato::text <> :promoEliminata AND (p.validita_al AT TIME ZONE :fuso)::date >= CAST(:oggi AS date)
       JOIN canali c ON c.id_canali = r.id_canale
       LEFT JOIN formati fo ON fo.id_formati = r.id_formato
       WHERE EXISTS (
         SELECT 1 FROM runtime_kit k
         WHERE k.id_promo = p.id_promo AND k.id_canale = r.id_canale AND k.id_formato = r.id_formato
           AND k.stato_lavorazione::text <> :kitEliminato AND k.stato::text = 'ATTIVO'
       )
       ORDER BY p.nome_promo, insegna, formato, cercato.id
       LIMIT 1`,
      {
        replacements: { idGdo, idPromo, idCanale, idFormato, idBlocchi, oggi, ...ELIMINATI, fuso: FUSO_WEBPLIANT },
        type: QueryTypes.SELECT, transaction,
      }
    );
    return trovata ?? null;
  }

  async inElenco(idGdo: string, idPromo: readonly string[]): Promise<Map<string, RegiaInElenco>> {
    return new Map((await righeDellePromozioni(idGdo, idPromo)).map(({ pubblicata, modificata, ...chiave }) =>
      [chiaveDellaRegia(chiave), { pubblicata: regiaLeggibile(pubblicata, chiave) ?? REGIA_VUOTA, modificata }]));
  }
}

/**
 * Una riga rovinata esce com'e', mai come REGIA_VUOTA: mostrerebbe le offerte che nascondeva o riservava. Il
 * sito non riesce ad applicarla e lascia la copertina e il volantino da sfogliare.
 */
export const regiePubblicate: RegiePubblicate = async (idGdo, chiavi) => {
  const righe = await righeDellePromozioni(idGdo, chiavi.map(({ idPromo }) => idPromo));
  const regie = new Map(righe.map(riga => [chiaveDellaRegia(riga), riga.pubblicata]));
  return chiavi.map(chiave => regie.get(chiaveDellaRegia(chiave)) ?? REGIA_VUOTA);
};
