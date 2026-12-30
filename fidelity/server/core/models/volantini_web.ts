import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../db/SequelizeConnector';

/**
 * Le scelte dell'operatore su un volantino del sito delle offerte (migrazione 0033): ritirato, nome sul
 * sito, in evidenza. Una riga per kit, solo se c'e' una scelta: senza riga il volantino e' visibile
 * con i valori automatici. Eliminato il kit se ne va anche la riga.
 */

export interface VolantinoWebAttributes {
  id_runtime_kit: string;
  /** Quando e' stato tolto dal sito; null: non e' ritirato. */
  ritirato_il: Date | null;
  ritirato_da: string | null;
  motivo_ritiro: string | null;
  nome_sito: string | null;
  in_evidenza: boolean;
}

type VolantinoWebCreation = Optional<VolantinoWebAttributes, Exclude<keyof VolantinoWebAttributes, 'id_runtime_kit'>>;

class VolantinoWeb extends Model<VolantinoWebAttributes, VolantinoWebCreation> implements VolantinoWebAttributes {
  declare id_runtime_kit: string;
  declare ritirato_il: Date | null;
  declare ritirato_da: string | null;
  declare motivo_ritiro: string | null;
  declare nome_sito: string | null;
  declare in_evidenza: boolean;
}

const VolantinoWebDefine = sequelize.define<VolantinoWeb>('volantini_web', {
  id_runtime_kit: {
    type: DataTypes.UUID,
    allowNull: false,
    primaryKey: true,
    references: { model: 'runtime_kit', key: 'id' },
    onDelete: 'CASCADE',
  },
  ritirato_il: { type: DataTypes.DATE, allowNull: true },
  ritirato_da: {
    type: DataTypes.UUID,
    allowNull: true,
    references: { model: 'utenti', key: 'id_utenti' },
    onDelete: 'SET NULL',
  },
  motivo_ritiro: { type: DataTypes.TEXT, allowNull: true },
  nome_sito: { type: DataTypes.TEXT, allowNull: true },
  in_evidenza: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'volantini_web',
  freezeTableName: true,
  timestamps: false,
});

export {
  VolantinoWebDefine as VolantinoWeb,
};
