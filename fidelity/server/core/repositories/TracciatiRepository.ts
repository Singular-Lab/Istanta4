import { col, fn, Op, type FindAttributeOptions, type WhereOptions } from 'sequelize';
import type { TracciatiAttributes } from '../../../lib/types';
import { Tracciati } from '../models/tracciati';
import { BaseRepository } from './BaseRepository';
import type { IBaseRepository, PaginatedResult } from './IBaseRepository';

type TracciatiInstance = InstanceType<typeof Tracciati>;

/** Alias della dimensione in byte del file, calcolata dal database quando il file non si legge. */
export const COLONNA_DIMENSIONE_FILE = 'filesize_tracciati';

/**
 * Tutte le colonne tranne il file (bytea): al suo posto octet_length, cosi' la dimensione resta
 * quella di sempre senza trasferire il contenuto dal database.
 */
const COLONNE_SENZA_FILE: FindAttributeOptions = {
  exclude: ['blobfile_tracciati'],
  include: [[fn('octet_length', col('blobfile_tracciati')), COLONNA_DIMENSIONE_FILE]],
};

export interface LetturaTracciati {
  /**
   * false: il file resta nel database e ogni riga porta solo la sua dimensione in
   * COLONNA_DIMENSIONE_FILE (dimensioneFileLetta). Senza opzioni il file si legge, come sempre.
   */
  conFile?: boolean;
}

const opzioniLettura = (lettura?: LetturaTracciati) => (lettura?.conFile === false ? { attributes: COLONNE_SENZA_FILE } : {});

/**
 * Dimensione in byte del file di un tracciato letto con conFile false; undefined se la riga non
 * la porta (letta col file) o il file e' nullo. Funziona anche con una riga semplice (raw).
 */
export function dimensioneFileLetta(tracciato: object): number | undefined {
  const riga = tracciato as { get?: (colonna: string) => unknown } & Record<string, unknown>;
  const valore = typeof riga.get === 'function' ? riga.get(COLONNA_DIMENSIONE_FILE) : riga[COLONNA_DIMENSIONE_FILE];
  if (valore === null || valore === undefined) return undefined;
  return typeof valore === 'number' ? valore : Number(valore);
}

export interface TracciatiFilters {
  promoId?: string;
  stato?: string;
  filename?: string;
}

export interface TracciatiPaginationParams {
  page: number;
  pageSize: number;
  filters?: TracciatiFilters;
  sortBy?: 'createdat' | 'filename_tracciati';
  sortDirection?: 'asc' | 'desc';
}

export interface ITracciatiRepository extends IBaseRepository<TracciatiInstance, string> {
  /** Tutti i tracciati; con conFile false senza il file, ma con la sua dimensione. */
  findAll(lettura?: LetturaTracciati): Promise<TracciatiInstance[]>;
  findByIds(ids: string[]): Promise<TracciatiInstance[]>
  /** I tracciati della promo; con conFile false senza il file, ma con la sua dimensione. */
  findByPromoId(promoId: string, lettura?: LetturaTracciati): Promise<TracciatiInstance[]>;
  findByStato(stato: string): Promise<TracciatiInstance[]>;
  findByFilename(filename: string): Promise<TracciatiInstance[]>;
  findPaginatedWithFilters(params: TracciatiPaginationParams): Promise<PaginatedResult<TracciatiInstance>>;
  countByPromoId(promoId: string): Promise<number>;
  deleteByPromoId(promoId: string): Promise<number>;
  findLatestByPromoId(promoId: string): Promise<TracciatiInstance | null>;
  findByDateRange(dataInizio: Date, dataFine: Date): Promise<TracciatiInstance[]>;
  findByUpdateDateRange(dataInizio: Date, dataFine: Date): Promise<TracciatiInstance[]>;
  search(query: string): Promise<TracciatiInstance[]>;
}

export class TracciatiRepository
  extends BaseRepository<TracciatiInstance, TracciatiAttributes, string>
  implements ITracciatiRepository {

  constructor() {
    super(Tracciati, 'id_tracciati');
  }

  async findAll(lettura?: LetturaTracciati): Promise<TracciatiInstance[]> {
    if (lettura?.conFile !== false) return super.findAll();
    return this.findWhere({}, opzioniLettura(lettura));
  }

  async findByIds(ids: string[]): Promise<TracciatiInstance[]> {
    if (!ids.length) return [];

    return this.model.findAll({
      where: {
        id_tracciati: {
          [Op.in]: ids
        }
      } as WhereOptions<TracciatiAttributes>
    });
  }

  async findByPromoId(promoId: string, lettura?: LetturaTracciati): Promise<TracciatiInstance[]> {
    return this.findWhere({ id_promo_tracciati: promoId } as WhereOptions<TracciatiAttributes>, opzioniLettura(lettura));
  }

  async findByStato(stato: string): Promise<TracciatiInstance[]> {
    return this.findWhere({ stato_tracciati: stato } as WhereOptions<TracciatiAttributes>);
  }

  async findByFilename(filename: string): Promise<TracciatiInstance[]> {
    return this.model.findAll({
      where: {
        filename_tracciati: { [Op.iLike]: `%${filename}%` }
      } as WhereOptions<TracciatiAttributes>
    });
  }

  async findPaginatedWithFilters(params: TracciatiPaginationParams): Promise<PaginatedResult<TracciatiInstance>> {
    const {
      page,
      pageSize,
      filters,
      sortBy = 'createdat',
      sortDirection = 'desc'
    } = params;

    const whereConditions: any[] = [];

    if (filters) {
      if (filters.promoId) whereConditions.push({ id_promo_tracciati: filters.promoId });
      if (filters.stato) whereConditions.push({ stato_tracciati: filters.stato });
      if (filters.filename) {
        whereConditions.push({ filename_tracciati: { [Op.iLike]: `%${filters.filename}%` } });
      }
    }

    const where = whereConditions.length > 0 ? { [Op.and]: whereConditions } : {};
    const offset = (page - 1) * pageSize;

    const { rows, count } = await this.model.findAndCountAll({
      where,
      order: [[sortBy, sortDirection.toUpperCase() as 'ASC' | 'DESC']],
      limit: pageSize,
      offset,
      attributes: { exclude: ['blobfile_tracciati'] } // Exclude blob for performance
    });

    return {
      data: rows,
      total: count,
      page,
      pageSize,
      totalPages: Math.ceil(count / pageSize)
    };
  }

  async countByPromoId(promoId: string): Promise<number> {
    return this.countWhere({ id_promo_tracciati: promoId } as WhereOptions<TracciatiAttributes>);
  }

  async deleteByPromoId(promoId: string): Promise<number> {
    return this.model.destroy({
      where: { id_promo_tracciati: promoId } as WhereOptions<TracciatiAttributes>
    });
  }

  async findLatestByPromoId(promoId: string): Promise<TracciatiInstance | null> {
    return this.model.findOne({
      where: { id_promo_tracciati: promoId } as WhereOptions<TracciatiAttributes>,
      order: [['createdat', 'DESC']]
    });
  }

  async findByDateRange(dataInizio: Date, dataFine: Date): Promise<TracciatiInstance[]> {
    return this.model.findAll({
      where: {
        createdat: { [Op.between]: [dataInizio, dataFine] }
      } as WhereOptions<TracciatiAttributes>
    });
  }

  async findByUpdateDateRange(dataInizio: Date, dataFine: Date): Promise<TracciatiInstance[]> {
    return this.model.findAll({
      where: {
        updatedat: { [Op.between]: [dataInizio, dataFine] }
      } as WhereOptions<TracciatiAttributes>
    });
  }

  async search(query: string): Promise<TracciatiInstance[]> {
    return this.model.findAll({
      where: {
        [Op.or]: [
          { filename_tracciati: { [Op.iLike]: `%${query}%` } },
          { id_promo_tracciati: { [Op.iLike]: `%${query}%` } }
        ]
      } as WhereOptions<TracciatiAttributes>
    });
  }
}
