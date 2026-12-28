import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../db/SequelizeConnector';

/**
 * Kit maschera (TASK-2a519749, migrazione 0032; regole in lib/areeCanali/maschera.ts): il kit di un
 * design su un canale o un'area proxy. Non e' un runtime e non riceve mai materiale: e' il puntatore
 * che Istanta conosce come lavorazione e che smista il materiale sui figli, i runtime reali (uno per
 * combinazione canale x area scelta all'avvio). Il pilota e' il figlio su cui Istanta lavora.
 *
 * Uno per promo e design. Il pilota e i figli non si cancellano finche' il kit c'e' (RESTRICT);
 * eliminato il kit se ne vanno i legami con i figli (CASCADE).
 */

/** Un tipo di export del kit maschera, nella forma di runtime_kit.tipi_di_export_in_kit. */
export interface TipoDiExportKitMaschera {
  tipo_di_export_guid_id: string;
  filtro?: unknown[] | null;
  use_webhook?: boolean;
  webhook_events?: string;
}

export interface KitMascheraAttributes {
  id: string;
  id_promo: string;
  id_design: string;
  /** Canale del design: la maschera, o il canale normale se la maschera e' solo sull'area. */
  id_canale: string;
  /** Area del design: la maschera, o l'area normale se la maschera e' solo sul canale. */
  id_area: string;
  id_raccoglitore: string;
  id_formato: string;
  /** I canali scelti all'avvio, nell'ordine dei membri in FP. */
  canali_scelti: string[];
  /** Le aree scelte all'avvio, nell'ordine dei membri in FP. */
  aree_scelte: string[];
  /** Il runtime figlio su cui Istanta lavora. */
  id_pilota: string;
  titolo: string | null;
  tipi_di_export_in_kit: TipoDiExportKitMaschera[] | null;
  createdat: Date;
  updatedat: Date;
}

type KitMascheraCreation = Optional<KitMascheraAttributes, 'titolo' | 'tipi_di_export_in_kit' | 'createdat' | 'updatedat'>;

class KitMaschera extends Model<KitMascheraAttributes, KitMascheraCreation> implements KitMascheraAttributes {
  declare id: string;
  declare id_promo: string;
  declare id_design: string;
  declare id_canale: string;
  declare id_area: string;
  declare id_raccoglitore: string;
  declare id_formato: string;
  declare canali_scelti: string[];
  declare aree_scelte: string[];
  declare id_pilota: string;
  declare titolo: string | null;
  declare tipi_di_export_in_kit: TipoDiExportKitMaschera[] | null;
  declare createdat: Date;
  declare updatedat: Date;
}

const KitMascheraDefine = sequelize.define<KitMaschera>('kit_maschera', {
  id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
  // Stessi tipi di runtime_kit
  id_promo: { type: DataTypes.STRING(255), allowNull: false },
  id_design: { type: DataTypes.UUID, allowNull: false },
  id_canale: { type: DataTypes.UUID, allowNull: false },
  id_area: { type: DataTypes.UUID, allowNull: false },
  id_raccoglitore: { type: DataTypes.UUID, allowNull: false },
  id_formato: { type: DataTypes.UUID, allowNull: false },
  canali_scelti: { type: DataTypes.ARRAY(DataTypes.UUID), allowNull: false },
  aree_scelte: { type: DataTypes.ARRAY(DataTypes.UUID), allowNull: false },
  id_pilota: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'runtime_kit', key: 'id' },
    onDelete: 'RESTRICT',
  },
  titolo: { type: DataTypes.TEXT, allowNull: true },
  tipi_di_export_in_kit: { type: DataTypes.JSONB, allowNull: true },
  createdat: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  updatedat: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  tableName: 'kit_maschera',
  freezeTableName: true,
  timestamps: false,
  indexes: [
    { name: 'kit_maschera_id_promo_id_design', unique: true, fields: ['id_promo', 'id_design'] },
  ],
});

export interface KitMascheraFigliAttributes {
  id_kit_maschera: string;
  id_runtime: string;
}

class KitMascheraFigli extends Model<KitMascheraFigliAttributes> implements KitMascheraFigliAttributes {
  declare id_kit_maschera: string;
  declare id_runtime: string;
}

const KitMascheraFigliDefine = sequelize.define<KitMascheraFigli>('kit_maschera_figli', {
  id_kit_maschera: {
    type: DataTypes.UUID,
    allowNull: false,
    primaryKey: true,
    references: { model: 'kit_maschera', key: 'id' },
    onDelete: 'CASCADE',
  },
  id_runtime: {
    type: DataTypes.UUID,
    allowNull: false,
    primaryKey: true,
    references: { model: 'runtime_kit', key: 'id' },
    onDelete: 'RESTRICT',
  },
}, {
  tableName: 'kit_maschera_figli',
  freezeTableName: true,
  timestamps: false,
  indexes: [
    // Un runtime e' figlio di un solo kit maschera
    { name: 'kit_maschera_figli_id_runtime', unique: true, fields: ['id_runtime'] },
  ],
});

export {
  KitMascheraDefine as KitMaschera,
  KitMascheraFigliDefine as KitMascheraFigli,
};
