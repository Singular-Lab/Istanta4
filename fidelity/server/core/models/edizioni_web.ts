import { DataTypes, Model, Optional } from 'sequelize';
import type { ContenutoEdizione, OrigineEdizione } from '../../../lib/sitoWeb/tipi';
import { sequelize } from '../db/SequelizeConnector';
import type { PrivatoEdizione } from '../interfaces/IEdizioneWebService';

/**
 * Le edizioni del sito delle offerte (migrazione 0033): la copia congelata di un volantino che il sito
 * mostra al posto dei dati vivi. Sola aggiunta: ogni aggiornamento e' una versione nuova, online c'e'
 * l'ultima. Kit, promozione, canale e area sono solo identificativi, senza chiave esterna: eliminato il
 * kit resta lo storico di cio' che era online. Se ne vanno solo con la GDO.
 */

export interface EdizioneWebAttributes {
  id: string;
  id_runtime_kit: string;
  /** Da 1, progressiva per kit. */
  versione: number;
  id_gdo: string;
  id_promo: string;
  id_canale: string;
  id_area: string;
  origine: OrigineEdizione;
  /** Cio' che il sito puo' mostrare, con il numero di formato. */
  contenuto: ContenutoEdizione;
  /** Cio' che non esce mai dal server: id del PDF, chiavi dei prodotti, controlli. */
  privato: PrivatoEdizione;
  /** Impronta dei dati vivi da cui e' nata: se quella di oggi e' diversa ci sono dati nuovi. */
  impronta: string;
  creata_il: Date;
  /** Null se l'utente non c'e' piu'. */
  creata_da: string | null;
}

type EdizioneWebCreation = Optional<EdizioneWebAttributes, 'id' | 'creata_il' | 'creata_da'>;

class EdizioneWeb extends Model<EdizioneWebAttributes, EdizioneWebCreation> implements EdizioneWebAttributes {
  declare id: string;
  declare id_runtime_kit: string;
  declare versione: number;
  declare id_gdo: string;
  declare id_promo: string;
  declare id_canale: string;
  declare id_area: string;
  declare origine: OrigineEdizione;
  declare contenuto: ContenutoEdizione;
  declare privato: PrivatoEdizione;
  declare impronta: string;
  declare creata_il: Date;
  declare creata_da: string | null;
}

const EdizioneWebDefine = sequelize.define<EdizioneWeb>('edizioni_web', {
  id: {
    type: DataTypes.UUID,
    defaultValue: sequelize.fn('uuid_generate_v4'),
    primaryKey: true,
  },
  id_runtime_kit: { type: DataTypes.UUID, allowNull: false },
  versione: { type: DataTypes.INTEGER, allowNull: false },
  id_gdo: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'gdo', key: 'id_gdo' },
    onDelete: 'CASCADE',
  },
  // Stesso tipo di runtime_kit.id_promo
  id_promo: { type: DataTypes.STRING(255), allowNull: false },
  id_canale: { type: DataTypes.UUID, allowNull: false },
  id_area: { type: DataTypes.UUID, allowNull: false },
  origine: { type: DataTypes.TEXT, allowNull: false },
  contenuto: { type: DataTypes.JSONB, allowNull: false },
  privato: { type: DataTypes.JSONB, allowNull: false },
  impronta: { type: DataTypes.TEXT, allowNull: false },
  creata_il: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  creata_da: {
    type: DataTypes.UUID,
    allowNull: true,
    references: { model: 'utenti', key: 'id_utenti' },
    onDelete: 'SET NULL',
  },
}, {
  tableName: 'edizioni_web',
  freezeTableName: true,
  timestamps: false,
  indexes: [
    { name: 'edizioni_web_id_runtime_kit_versione', unique: true, fields: ['id_runtime_kit', 'versione'] },
    // I volantini di un'insegna e area: pagina pubblica e vecchio indirizzo
    { name: 'edizioni_web_id_gdo_id_canale_id_area', fields: ['id_gdo', 'id_canale', 'id_area'] },
  ],
});

export {
  EdizioneWebDefine as EdizioneWeb,
};
