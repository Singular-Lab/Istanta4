import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../db/SequelizeConnector';

/**
 * Gli indirizzi stabili del sito delle offerte (migrazione 0033): /offerte/<insegna>/<area>, quelli dei
 * QR stampati. Una combinazione insegna e area ha un solo indirizzo principale; quando cambia, il
 * vecchio resta come riga non principale e rimanda al nuovo.
 */

export interface IndirizzoWebAttributes {
  id: string;
  id_gdo: string;
  id_canale: string;
  id_area: string;
  /** "<insegna>/<area>", minuscole, cifre e trattini: cio' che segue /offerte/. */
  percorso: string;
  principale: boolean;
}

type IndirizzoWebCreation = Optional<IndirizzoWebAttributes, 'id' | 'principale'>;

class IndirizzoWeb extends Model<IndirizzoWebAttributes, IndirizzoWebCreation> implements IndirizzoWebAttributes {
  declare id: string;
  declare id_gdo: string;
  declare id_canale: string;
  declare id_area: string;
  declare percorso: string;
  declare principale: boolean;
}

const IndirizzoWebDefine = sequelize.define<IndirizzoWeb>('indirizzi_web', {
  id: {
    type: DataTypes.UUID,
    defaultValue: sequelize.fn('uuid_generate_v4'),
    primaryKey: true,
  },
  id_gdo: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'gdo', key: 'id_gdo' },
    onDelete: 'CASCADE',
  },
  id_canale: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'canali', key: 'id_canali' },
    onDelete: 'CASCADE',
  },
  id_area: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'aree', key: 'id_aree' },
    onDelete: 'CASCADE',
  },
  percorso: { type: DataTypes.TEXT, allowNull: false },
  principale: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'indirizzi_web',
  freezeTableName: true,
  timestamps: false,
  indexes: [
    { name: 'indirizzi_web_id_gdo_percorso', unique: true, fields: ['id_gdo', 'percorso'] },
    { name: 'indirizzi_web_principale', unique: true, fields: ['id_gdo', 'id_canale', 'id_area'], where: { principale: true } },
  ],
});

export {
  IndirizzoWebDefine as IndirizzoWeb,
};
