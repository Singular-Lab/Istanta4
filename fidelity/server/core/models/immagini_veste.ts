import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../db/SequelizeConnector';

/**
 * Le immagini ricavate dal PDF per la veste del sito (migrazione 0034): titoli, testate e scene, WebP con
 * trasparenza. Il sito mostra questa copia: non cambia se domani cambia il lettore. La stessa immagine sta
 * una volta sola per GDO, con l'impronta del suo contenuto.
 */

export interface ImmagineVesteAttributes {
  id_gdo: string;
  /** 16 cifre esadecimali. */
  impronta: string;
  contenuto: Buffer;
  larghezza: number;
  altezza: number;
  creata_il: Date;
}

type ImmagineVesteCreation = Optional<ImmagineVesteAttributes, 'creata_il'>;

class ImmagineDellaVeste extends Model<ImmagineVesteAttributes, ImmagineVesteCreation> implements ImmagineVesteAttributes {
  declare id_gdo: string;
  declare impronta: string;
  declare contenuto: Buffer;
  declare larghezza: number;
  declare altezza: number;
  declare creata_il: Date;
}

const ImmagineDellaVesteDefine = sequelize.define<ImmagineDellaVeste>('immagini_veste', {
  id_gdo: {
    type: DataTypes.UUID,
    allowNull: false,
    primaryKey: true,
    references: { model: 'gdo', key: 'id_gdo' },
    onDelete: 'CASCADE',
  },
  impronta: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
  contenuto: { type: DataTypes.BLOB, allowNull: false },
  larghezza: { type: DataTypes.INTEGER, allowNull: false },
  altezza: { type: DataTypes.INTEGER, allowNull: false },
  creata_il: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  tableName: 'immagini_veste',
  freezeTableName: true,
  timestamps: false,
});

export {
  ImmagineDellaVesteDefine as ImmagineDellaVeste,
};
