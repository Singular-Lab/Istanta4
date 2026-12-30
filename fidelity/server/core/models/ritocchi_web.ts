import { DataTypes, Model, Optional } from 'sequelize';
import type { TipoRitocco } from '../../../lib/sitoWeb/tipi';
import { sequelize } from '../db/SequelizeConnector';

/**
 * I ritocchi di un volantino sul sito delle offerte (migrazione 0033): in evidenza, nascondi, nota
 * breve. Valgono subito, senza una nuova edizione, per tutte le offerte del kit con quella chiave di
 * prodotto; mai prezzi o sconti. Eliminato il kit se ne vanno anche i suoi ritocchi.
 */

export interface RitoccoWebAttributes {
  id_runtime_kit: string;
  /** La chiave stabile del prodotto (chiaveProdotto in utils/referenzaStampata.ts). */
  chiave_prodotto: string;
  tipo: TipoRitocco;
  /** Il testo della nota o il posto fra le offerte in evidenza; null per nascondi. */
  valore: string | null;
  creato_il: Date;
  /** Null se l'utente non c'e' piu'. */
  creato_da: string | null;
}

type RitoccoWebCreation = Optional<RitoccoWebAttributes, 'valore' | 'creato_il' | 'creato_da'>;

class RitoccoWeb extends Model<RitoccoWebAttributes, RitoccoWebCreation> implements RitoccoWebAttributes {
  declare id_runtime_kit: string;
  declare chiave_prodotto: string;
  declare tipo: TipoRitocco;
  declare valore: string | null;
  declare creato_il: Date;
  declare creato_da: string | null;
}

const RitoccoWebDefine = sequelize.define<RitoccoWeb>('ritocchi_web', {
  id_runtime_kit: {
    type: DataTypes.UUID,
    allowNull: false,
    primaryKey: true,
    references: { model: 'runtime_kit', key: 'id' },
    onDelete: 'CASCADE',
  },
  chiave_prodotto: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
  tipo: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
  valore: { type: DataTypes.TEXT, allowNull: true },
  creato_il: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  creato_da: {
    type: DataTypes.UUID,
    allowNull: true,
    references: { model: 'utenti', key: 'id_utenti' },
    onDelete: 'SET NULL',
  },
}, {
  tableName: 'ritocchi_web',
  freezeTableName: true,
  timestamps: false,
});

export {
  RitoccoWebDefine as RitoccoWeb,
};
