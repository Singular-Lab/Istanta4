import { DataTypes, Model, Optional } from 'sequelize';
import type { BlocchiFissi } from '../../../lib/sitoWeb/regia/tipi';
import type { DatiLegali, StileConLogo } from '../../../lib/sitoWeb/tipi';
import { sequelize } from '../db/SequelizeConnector';

/**
 * Il sito web delle offerte di una GDO (migrazione 0033): attivazione, dati legali, stile e
 * composizione della pagina. Una riga per GDO, eliminata con la GDO. Senza riga, o senza data di
 * avvio, il sito non e' configurato e tutto resta come prima (services/sitoWeb/interruttore.ts).
 */

export interface SitoWebGdoAttributes {
  id_gdo: string;
  /** Chi segue il sito per il cliente. */
  referente: string | null;
  /** Giorno di Roma (AAAA-MM-GG) da cui il sito mostra le offerte; null: sito non configurato. */
  data_avvio: string | null;
  /** L'indirizzo pubblico confermato, https e senza barra finale (URL.origin): l'unico usato per QR, canonical e sitemap. */
  url_pubblico: string | null;
  /** L'insegna; null: i valori iniziali della libreria agenzia. Si legge con stileCompleto. */
  stile: StileConLogo | null;
  /** Ragione sociale, privacy e gli altri dati legali. */
  legale: DatiLegali | null;
  /** I blocchi di tutte le promozioni in lavorazione; null: nessuna bozza. */
  composizione_bozza: BlocchiFissi | null;
  /** Quelli pubblicati; null: i predefiniti. Una riga vecchia puo' avere un altro formato: si legge con leggiBlocchiFissi. */
  composizione: BlocchiFissi | null;
  /** Sale a ogni salvataggio: chi salva con una versione vecchia riceve un conflitto. */
  versione: number;
  aggiornato_il: Date;
  /** Null se l'utente non c'e' piu'. */
  aggiornato_da: string | null;
}

type SitoWebGdoCreation = Optional<SitoWebGdoAttributes, Exclude<keyof SitoWebGdoAttributes, 'id_gdo'>>;

class SitoWebGdo extends Model<SitoWebGdoAttributes, SitoWebGdoCreation> implements SitoWebGdoAttributes {
  declare id_gdo: string;
  declare referente: string | null;
  declare data_avvio: string | null;
  declare url_pubblico: string | null;
  declare stile: StileConLogo | null;
  declare legale: DatiLegali | null;
  declare composizione_bozza: BlocchiFissi | null;
  declare composizione: BlocchiFissi | null;
  declare versione: number;
  declare aggiornato_il: Date;
  declare aggiornato_da: string | null;
}

const SitoWebGdoDefine = sequelize.define<SitoWebGdo>('sito_web_gdo', {
  id_gdo: {
    type: DataTypes.UUID,
    allowNull: false,
    primaryKey: true,
    references: { model: 'gdo', key: 'id_gdo' },
    onDelete: 'CASCADE',
  },
  referente: { type: DataTypes.TEXT, allowNull: true },
  data_avvio: { type: DataTypes.DATEONLY, allowNull: true },
  url_pubblico: { type: DataTypes.TEXT, allowNull: true },
  stile: { type: DataTypes.JSONB, allowNull: true },
  legale: { type: DataTypes.JSONB, allowNull: true },
  composizione_bozza: { type: DataTypes.JSONB, allowNull: true },
  composizione: { type: DataTypes.JSONB, allowNull: true },
  versione: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  aggiornato_il: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  aggiornato_da: {
    type: DataTypes.UUID,
    allowNull: true,
    references: { model: 'utenti', key: 'id_utenti' },
    onDelete: 'SET NULL',
  },
}, {
  tableName: 'sito_web_gdo',
  freezeTableName: true,
  timestamps: false,
});

export {
  SitoWebGdoDefine as SitoWebGdo,
};
