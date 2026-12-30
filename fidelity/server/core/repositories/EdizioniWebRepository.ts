import { createHash } from 'node:crypto';
import { QueryTypes, type Transaction } from 'sequelize';
import { MEMBRI_MINIMI_PROXY } from '../../../lib/areeCanali/proxy';
import { STATO_LAVORAZIONE_KIT_RUNTIME } from '../../../lib/enums';
import type { PdfVolantino } from '../../../lib/insightVolantino/tipi';
import { isUuid } from '../../../lib/sitoWeb/percorsi';
import { sequelize } from '../db/SequelizeConnector';
import type { EdizioneDelKit, EdizioneLetta } from '../interfaces/IEdizioneWebService';
import { EdizioneWeb, type EdizioneWebAttributes } from '../models/edizioni_web';
import { VolantinoWeb, type VolantinoWebAttributes } from '../models/volantini_web';
import { VERSIONE_OFFERTE_WEB } from '../services/sitoWeb/offerteWeb';
import type { RigaReferenza } from '../utils/referenzaStampata';
import { referenzeDelKit } from './CorrezioneVolantinoRepository';
import { pdfDeiKit, versioniRigheDeiKit } from './InsightVolantinoRepository';
import { PDF_VOLANTINO, SOSTITUZIONI_FISSE } from './PuntiVenditaVolantinoRepository';

/**
 * Le edizioni web nel database: i dati vivi di un kit da cui nascono e le versioni salvate. Le regole
 * (quale kit va sul sito, cosa si salva) stanno in EdizioneWebService. Gli id dei kit sono in minuscolo.
 */

/** Un kit con quello che decide se e come va sul sito. */
export interface KitPerIlSito {
  idKit: string;
  titolo: string;
  formato: string | null;
  insegna: string;
  area: string;
  idPromo: string;
  idCanale: string;
  idArea: string;
  idFormato: string;
  /** Mai la GDO della promozione: per il sito conta di chi sono l'area e il canale. */
  gdoArea: string;
  gdoCanale: string;
  /** Giorni di Roma. */
  dal: string;
  al: string;
  storico: boolean;
  pubblicato: boolean;
  attivo: boolean;
  promoEliminata: boolean;
  proxy: boolean;
  /** Il kit prevede l'export del volantino, o ha gia' il suo PDF. */
  conVolantino: boolean;
}

export type NuovaEdizione = Omit<EdizioneWebAttributes, 'id' | 'versione' | 'creata_il'>;

export interface IEdizioniWebRepository {
  /** Un kit che non esiste non compare. */
  kit(idKit: readonly string[]): Promise<KitPerIlSito[]>;
  /** Gli altri kit dello stesso kit maschera. */
  altriDelKitMaschera(idKit: string): Promise<string[]>;
  /** Il lavoro in una transazione sua, un'edizione alla volta per kit. Non blocca le tabelle dei kit. */
  conBlocco<T>(idKit: string, lavoro: (transaction: Transaction) => Promise<T>): Promise<T>;
  /** L'impronta dei dati di adesso di ogni kit: referenze, PDF e versione della lettura. */
  improntaDeiKit(idKit: readonly string[], transaction?: Transaction): Promise<Map<string, string>>;
  righe(idKit: string, transaction?: Transaction): Promise<RigaReferenza[]>;
  pdf(idKit: string, transaction?: Transaction): Promise<PdfVolantino | null>;
  /** Salva la versione successiva del kit: solo dentro conBlocco. */
  salva(edizione: NuovaEdizione, transaction: Transaction): Promise<void>;
  /** L'ultima edizione di ogni kit, senza il contenuto. */
  ultime(idKit: readonly string[]): Promise<Map<string, NonNullable<EdizioneDelKit['edizione']>>>;
  ultima(idKit: string): Promise<EdizioneLetta | null>;
  /** Le scelte dell'operatore sul volantino; null se non ne ha fatte. */
  scelte(idKit: string): Promise<Pick<VolantinoWebAttributes, 'ritirato_il' | 'nome_sito'> | null>;
}

const giorno = (colonna: string): string => `to_char(${colonna} AT TIME ZONE :fuso, 'YYYY-MM-DD')`;

export class EdizioniWebRepository implements IEdizioniWebRepository {
  async kit(idKit: readonly string[]): Promise<KitPerIlSito[]> {
    const ids = idKit.filter(isUuid);
    if (ids.length === 0) return [];
    return sequelize.query<KitPerIlSito>(
      `SELECT k.id::text AS "idKit", k.titolo, fo.nome_formati AS formato,
              COALESCE(NULLIF(c.nome_canali, ''), c.codice_canali) AS insegna,
              COALESCE(NULLIF(a.nome_aree, ''), a.codice_aree) AS area,
              k.id_promo::text AS "idPromo", k.id_canale::text AS "idCanale", k.id_area::text AS "idArea", k.id_formato::text AS "idFormato",
              a.id_gdo_aree::text AS "gdoArea", c.id_gdo_canali::text AS "gdoCanale",
              ${giorno('p.validita_dal')} AS dal, ${giorno('p.validita_al')} AS al,
              (jsonb_typeof(k.import_storico) = 'object') IS TRUE AS storico,
              k.stato_lavorazione::text = :pubblicato AS pubblicato, k.stato::text = 'ATTIVO' AS attivo,
              p.stato::text = :promoEliminata AS "promoEliminata",
              (cardinality(c.membri_canali) >= :membriProxy OR cardinality(a.membri_aree) >= :membriProxy) AS proxy,
              (vol.id IS NOT NULL OR EXISTS (
                SELECT 1 FROM tipi_export te
                WHERE te.codice_tipiexport = :codiceVolantino
                  AND k.tipi_di_export_in_kit @> jsonb_build_array(jsonb_build_object('tipo_di_export_guid_id', te.id_tipiexport::text))
              )) AS "conVolantino"
       FROM runtime_kit k
       JOIN promo p ON p.id_promo = k.id_promo
       JOIN canali c ON c.id_canali = k.id_canale
       JOIN aree a ON a.id_aree = k.id_area
       LEFT JOIN formati fo ON fo.id_formati = k.id_formato
       ${PDF_VOLANTINO}
       WHERE k.id IN (:ids)`,
      {
        replacements: { ...SOSTITUZIONI_FISSE, ids, membriProxy: MEMBRI_MINIMI_PROXY, pubblicato: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO },
        type: QueryTypes.SELECT,
      }
    );
  }

  async altriDelKitMaschera(idKit: string): Promise<string[]> {
    const righe = await sequelize.query<{ id: string }>(
      `SELECT altro.id_runtime::text AS id
       FROM kit_maschera_figli mio
       JOIN kit_maschera_figli altro ON altro.id_kit_maschera = mio.id_kit_maschera AND altro.id_runtime <> mio.id_runtime
       WHERE mio.id_runtime = :idKit
       ORDER BY altro.id_runtime`,
      { replacements: { idKit }, type: QueryTypes.SELECT }
    );
    return righe.map(({ id }) => id);
  }

  async conBlocco<T>(idKit: string, lavoro: (transaction: Transaction) => Promise<T>): Promise<T> {
    return sequelize.transaction(async transaction => {
      await sequelize.query("SET LOCAL lock_timeout = '5s'", { transaction });
      // Un blocco solo del sito, mai sulle righe del kit: chi lavora sul kit non aspetta il sito
      await sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:chiave))', {
        type: QueryTypes.SELECT, replacements: { chiave: `edizioni_web:${idKit.toLowerCase()}` }, transaction,
      });
      return lavoro(transaction);
    });
  }

  async improntaDeiKit(idKit: readonly string[], transaction?: Transaction): Promise<Map<string, string>> {
    const righe = await versioniRigheDeiKit(idKit, transaction);
    const pdf = await pdfDeiKit(idKit, transaction);
    return new Map([...righe].map(([id, versione]) => [
      id,
      createHash('sha256').update(JSON.stringify([VERSIONE_OFFERTE_WEB, versione, pdf.get(id)?.idOlimpoCloud ?? null])).digest('hex').slice(0, 32),
    ]));
  }

  righe(idKit: string, transaction?: Transaction): Promise<RigaReferenza[]> {
    return referenzeDelKit(idKit, transaction);
  }

  async pdf(idKit: string, transaction?: Transaction): Promise<PdfVolantino | null> {
    return (await pdfDeiKit([idKit], transaction)).get(idKit) ?? null;
  }

  async salva(edizione: NuovaEdizione, transaction: Transaction): Promise<void> {
    const ultima: number | null = await EdizioneWeb.max('versione', { where: { id_runtime_kit: edizione.id_runtime_kit }, transaction });
    await EdizioneWeb.create({ ...edizione, versione: (ultima ?? 0) + 1 }, { transaction });
  }

  async ultime(idKit: readonly string[]): Promise<Map<string, NonNullable<EdizioneDelKit['edizione']>>> {
    if (idKit.length === 0) return new Map();
    const righe = await sequelize.query<{ id: string; versione: number; impronta: string; creata_il: Date }>(
      `SELECT DISTINCT ON (id_runtime_kit) id_runtime_kit::text AS id, versione, impronta, creata_il
       FROM edizioni_web
       WHERE id_runtime_kit IN (:idKit)
       ORDER BY id_runtime_kit, versione DESC`,
      { replacements: { idKit }, type: QueryTypes.SELECT }
    );
    return new Map(righe.map(({ id, versione, impronta, creata_il }) => [id, { versione, impronta, creataIl: creata_il.toISOString() }]));
  }

  async ultima(idKit: string): Promise<EdizioneLetta | null> {
    const riga = await EdizioneWeb.findOne({
      attributes: ['versione', 'contenuto', 'privato'], where: { id_runtime_kit: idKit }, order: [['versione', 'DESC']], raw: true,
    });
    return riga && { idKit, versione: riga.versione, contenuto: riga.contenuto, privato: riga.privato };
  }

  async scelte(idKit: string): Promise<Pick<VolantinoWebAttributes, 'ritirato_il' | 'nome_sito'> | null> {
    return VolantinoWeb.findByPk(idKit, { attributes: ['ritirato_il', 'nome_sito'], raw: true });
  }
}
