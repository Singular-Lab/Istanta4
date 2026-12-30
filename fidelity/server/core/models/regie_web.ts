import { DataTypes, Model, Optional } from 'sequelize';
import type { Regia } from '../../../lib/sitoWeb/regia/tipi';
import { sequelize } from '../db/SequelizeConnector';

/**
 * Le scelte della GDO sopra la veste di un volantino (migrazione 0034): una riga per promozione, insegna e
 * formato, valida per tutte le aree, con le eccezioni per area dentro la regia. Promozione, canale e formato
 * senza chiave esterna: eliminarli resta possibile come prima. Se ne va solo con la GDO.
 */

export interface RegiaWebAttributes {
  id_gdo: string;
  id_promo: string;
  id_canale: string;
  id_formato: string;
  /** Null: nessuna modifica rispetto alla pubblicata. */
  bozza: Regia | null;
  /** Null: mai pubblicata, il volantino e' come lo legge la macchina. */
  pubblicata: Regia | null;
  /** Sale a ogni salvataggio: chi salva con una versione vecchia riceve un conflitto. */
  versione: number;
  aggiornato_il: Date;
  /** Null se l'utente non c'e' piu'. */
  aggiornato_da: string | null;
}

type RegiaWebCreation = Optional<RegiaWebAttributes, 'bozza' | 'pubblicata' | 'versione' | 'aggiornato_il' | 'aggiornato_da'>;

class RegiaWeb extends Model<RegiaWebAttributes, RegiaWebCreation> implements RegiaWebAttributes {
  declare id_gdo: string;
  declare id_promo: string;
  declare id_canale: string;
  declare id_formato: string;
  declare bozza: Regia | null;
  declare pubblicata: Regia | null;
  declare versione: number;
  declare aggiornato_il: Date;
  declare aggiornato_da: string | null;
}

const RegiaWebDefine = sequelize.define<RegiaWeb>('regie_web', {
  id_gdo: {
    type: DataTypes.UUID,
    allowNull: false,
    primaryKey: true,
    references: { model: 'gdo', key: 'id_gdo' },
    onDelete: 'CASCADE',
  },
  // Stesso tipo di runtime_kit.id_promo
  id_promo: { type: DataTypes.STRING(255), allowNull: false, primaryKey: true },
  id_canale: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
  id_formato: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
  bozza: { type: DataTypes.JSONB, allowNull: true },
  pubblicata: { type: DataTypes.JSONB, allowNull: true },
  versione: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  aggiornato_il: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  aggiornato_da: {
    type: DataTypes.UUID,
    allowNull: true,
    references: { model: 'utenti', key: 'id_utenti' },
    onDelete: 'SET NULL',
  },
}, {
  tableName: 'regie_web',
  freezeTableName: true,
  timestamps: false,
});

export {
  RegiaWebDefine as RegiaWeb,
};
