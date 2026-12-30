import { DataTypes, Model, Optional } from 'sequelize';
import type { RuoloGrafica } from '../../../lib/sitoWeb/veste/tipi';
import { sequelize } from '../db/SequelizeConnector';

/**
 * La memoria delle grafiche di una GDO (migrazione 0034): titoli, riquadri di servizio e testate dei
 * capitoli, riconosciuti dalle loro sagome. Una conferma vale cosi' per le altre aree della promozione, e
 * di nuovo quando la stessa grafica torna.
 */

export interface GraficaWebAttributes {
  id: string;
  id_gdo: string;
  ruolo: RuoloGrafica;
  /** Le sagome, senza ripetizioni (ElementoPagina.segno). */
  segni: string[];
  /** Che cosa c'e' scritto: obbligatorio per confermare un titolo. */
  testo: string | null;
  /** L'impronta in immagini_veste. */
  impronta_immagine: string | null;
  creata_il: Date;
  /** Null: proposta, non si applica da sola. */
  confermata_il: Date | null;
  /** Null se l'utente non c'e' piu'. */
  confermata_da: string | null;
}

type GraficaWebCreation = Optional<GraficaWebAttributes, 'id' | 'testo' | 'impronta_immagine' | 'creata_il' | 'confermata_il' | 'confermata_da'>;

class GraficaWeb extends Model<GraficaWebAttributes, GraficaWebCreation> implements GraficaWebAttributes {
  declare id: string;
  declare id_gdo: string;
  declare ruolo: RuoloGrafica;
  declare segni: string[];
  declare testo: string | null;
  declare impronta_immagine: string | null;
  declare creata_il: Date;
  declare confermata_il: Date | null;
  declare confermata_da: string | null;
}

const GraficaWebDefine = sequelize.define<GraficaWeb>('grafiche_web', {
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
  ruolo: { type: DataTypes.TEXT, allowNull: false },
  segni: { type: DataTypes.JSONB, allowNull: false },
  testo: { type: DataTypes.TEXT, allowNull: true },
  impronta_immagine: { type: DataTypes.TEXT, allowNull: true },
  creata_il: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  confermata_il: { type: DataTypes.DATE, allowNull: true },
  confermata_da: {
    type: DataTypes.UUID,
    allowNull: true,
    references: { model: 'utenti', key: 'id_utenti' },
    onDelete: 'SET NULL',
  },
}, {
  tableName: 'grafiche_web',
  freezeTableName: true,
  timestamps: false,
  indexes: [{ name: 'grafiche_web_id_gdo_ruolo', fields: ['id_gdo', 'ruolo'] }],
});

export {
  GraficaWebDefine as GraficaWeb,
};
