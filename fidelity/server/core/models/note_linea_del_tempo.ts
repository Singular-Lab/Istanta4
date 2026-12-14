import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../db/SequelizeConnector';

/**
 * Note sulla linea del tempo (spec note-linea-del-tempo, contratto in lib/note/note.ts): le note che
 * gli operatori scrivono su un giorno o su una promozione nelle pagine Calendario promo e
 * Pianificazione promo, condivise dalla GDO. Esattamente uno fra `giorno` e `id_promo` (vincolo CHECK
 * della migrazione 0031); eliminata la promozione o la GDO se ne vanno anche le note, eliminato
 * l'autore la nota resta senza autore.
 */

export interface NotaLineaDelTempoAttributes {
  id_nota: string;
  id_gdo: string;
  /** La promozione della nota; null per una nota su un giorno. */
  id_promo: string | null;
  /** Il giorno della nota (AAAA-MM-GG); null per una nota su una promozione. */
  giorno: string | null;
  testo: string;
  /** L'autore; null se l'utente non c'e' piu'. */
  id_utente: string | null;
  creata_il: Date;
  /** L'ultima modifica del testo; null se non e' mai stata modificata. */
  modificata_il: Date | null;
}

type NotaLineaDelTempoCreation = Optional<NotaLineaDelTempoAttributes, 'id_nota' | 'id_promo' | 'giorno' | 'creata_il' | 'modificata_il'>;

class NotaLineaDelTempo extends Model<NotaLineaDelTempoAttributes, NotaLineaDelTempoCreation> implements NotaLineaDelTempoAttributes {
  declare id_nota: string;
  declare id_gdo: string;
  declare id_promo: string | null;
  declare giorno: string | null;
  declare testo: string;
  declare id_utente: string | null;
  declare creata_il: Date;
  declare modificata_il: Date | null;
}

const NotaLineaDelTempoDefine = sequelize.define<NotaLineaDelTempo>('note_linea_del_tempo', {
  id_nota: {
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
  id_promo: {
    type: DataTypes.STRING(255),
    allowNull: true,
    references: { model: 'promo', key: 'id_promo' },
    onDelete: 'CASCADE',
  },
  giorno: { type: DataTypes.DATEONLY, allowNull: true },
  testo: { type: DataTypes.TEXT, allowNull: false },
  id_utente: {
    type: DataTypes.UUID,
    allowNull: true,
    references: { model: 'utenti', key: 'id_utenti' },
    onDelete: 'SET NULL',
  },
  creata_il: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  modificata_il: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'note_linea_del_tempo',
  freezeTableName: true,
  timestamps: false,
  indexes: [
    { name: 'note_linea_del_tempo_id_gdo_giorno', fields: ['id_gdo', 'giorno'] },
    { name: 'note_linea_del_tempo_id_promo', fields: ['id_promo'] },
  ],
});

export {
  NotaLineaDelTempoDefine as NotaLineaDelTempo,
};
