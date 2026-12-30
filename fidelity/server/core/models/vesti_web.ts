import { DataTypes, Model, Optional } from 'sequelize';
import type { ElementiPagina, LetturaVeste, StatoVeste } from '../../../lib/sitoWeb/veste/tipi';
import { sequelize } from '../db/SequelizeConnector';

/**
 * La veste letta dal PDF di un volantino (migrazione 0034): titolo, colori e capitoli, solo cio' che ha
 * letto la macchina. Una riga per kit e PDF: dopo una riesportazione quella di prima vale finche' la nuova
 * non e' pronta. Eliminato il kit se ne vanno anche le sue letture.
 */

export interface VesteWebAttributes {
  id_runtime_kit: string;
  /** La stessa impronta di ContenutoEdizione.improntaPdf. */
  impronta_pdf: string;
  id_gdo: string;
  stato: StatoVeste;
  /** Null finche' non e' letta. */
  lettura: LetturaVeste | null;
  /** Gli elementi della prima pagina, per scegliere a mano il titolo senza richiederli a Olimpo. */
  copertina: ElementiPagina | null;
  /** Le impronte delle immagini usate dalla lettura: le altre si possono togliere. */
  immagini: string[];
  versione_lettore: number;
  tentativi: number;
  /** Quando un processo l'ha presa: scaduta la presa, un altro la riprende. */
  presa_il: Date | null;
  /** Dopo un tentativo non riuscito, da quando riprovare. */
  riprova_dal: Date | null;
  /** Perche' non si legge, per l'operatore. */
  motivo: string | null;
  letta_il: Date | null;
}

type VesteWebCreation = Optional<
  VesteWebAttributes,
  'stato' | 'lettura' | 'copertina' | 'immagini' | 'versione_lettore' | 'tentativi' | 'presa_il' | 'riprova_dal' | 'motivo' | 'letta_il'
>;

class VesteWeb extends Model<VesteWebAttributes, VesteWebCreation> implements VesteWebAttributes {
  declare id_runtime_kit: string;
  declare impronta_pdf: string;
  declare id_gdo: string;
  declare stato: StatoVeste;
  declare lettura: LetturaVeste | null;
  declare copertina: ElementiPagina | null;
  declare immagini: string[];
  declare versione_lettore: number;
  declare tentativi: number;
  declare presa_il: Date | null;
  declare riprova_dal: Date | null;
  declare motivo: string | null;
  declare letta_il: Date | null;
}

const VesteWebDefine = sequelize.define<VesteWeb>('vesti_web', {
  id_runtime_kit: {
    type: DataTypes.UUID,
    allowNull: false,
    primaryKey: true,
    references: { model: 'runtime_kit', key: 'id' },
    onDelete: 'CASCADE',
  },
  impronta_pdf: { type: DataTypes.TEXT, allowNull: false, primaryKey: true },
  id_gdo: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'gdo', key: 'id_gdo' },
    onDelete: 'CASCADE',
  },
  stato: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'da-leggere' },
  lettura: { type: DataTypes.JSONB, allowNull: true },
  copertina: { type: DataTypes.JSONB, allowNull: true },
  immagini: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
  versione_lettore: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  tentativi: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  presa_il: { type: DataTypes.DATE, allowNull: true },
  riprova_dal: { type: DataTypes.DATE, allowNull: true },
  motivo: { type: DataTypes.TEXT, allowNull: true },
  letta_il: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'vesti_web',
  freezeTableName: true,
  timestamps: false,
});

export {
  VesteWebDefine as VesteWeb,
};
