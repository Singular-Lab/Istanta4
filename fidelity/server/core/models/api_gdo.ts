import { DataTypes, Model, Optional } from 'sequelize';
import { sequelize } from '../db/SequelizeConnector';

/**
 * API per GDO (spec fidelity/api-per-gdo): ogni GDO ha le sue chiavi per chiamare i dati del catalogo
 * (endpoint /api/v1/q/<dato>, la chiave dice di quale GDO). Di una chiamata non si salva niente.
 */

export interface CampoApiDato {
  /** Campo della sorgente, anche annidato ("dataFields.prezzo"). */
  campo: string;
  /** Nome con cui compare nella risposta. Vuoto = stesso nome del campo. */
  come?: string;
}

export interface ApiGdoChiaveAttributes {
  id_chiave: string;
  id_gdo: string;
  etichetta: string;
  /** sha256 della chiave: la chiave in chiaro si vede solo alla generazione. */
  impronta: string;
  /** Primi caratteri della chiave, per riconoscerla nell'elenco. */
  prefisso: string;
  creata_il: Date;
  revocata_il: Date | null;
  ultimo_uso: Date | null;
  /** Dopo questa data la chiave non vale piu'. */
  scade_il: Date;
  /** Codici dei dati che la chiave puo' leggere; vuoto = tutti. */
  dati_ammessi: string[];
  /** Indirizzi IP da cui la chiave puo' chiamare; vuoto = qualsiasi. */
  ip_ammessi: string[];
  /** Richieste al minuto della chiave; null = il valore di partenza (utils/limitiApi.ts). */
  limite_minuto: number | null;
  /** Chiave di prova: risponde con dati d'esempio, mai con dati veri. */
  prova: boolean;
}

type ApiGdoChiaveCreation = Optional<ApiGdoChiaveAttributes, 'id_chiave' | 'creata_il' | 'revocata_il' | 'ultimo_uso' | 'dati_ammessi' | 'ip_ammessi' | 'limite_minuto' | 'prova'>;

class ApiGdoChiave extends Model<ApiGdoChiaveAttributes, ApiGdoChiaveCreation> implements ApiGdoChiaveAttributes {
  declare id_chiave: string;
  declare id_gdo: string;
  declare etichetta: string;
  declare impronta: string;
  declare prefisso: string;
  declare creata_il: Date;
  declare revocata_il: Date | null;
  declare ultimo_uso: Date | null;
  declare scade_il: Date;
  declare dati_ammessi: string[];
  declare ip_ammessi: string[];
  declare limite_minuto: number | null;
  declare prova: boolean;
}

const ApiGdoChiaveDefine = sequelize.define<ApiGdoChiave>('api_gdo_chiavi', {
  id_chiave: {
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
  etichetta: { type: DataTypes.STRING(120), allowNull: false },
  impronta: { type: DataTypes.STRING(64), allowNull: false },
  prefisso: { type: DataTypes.STRING(12), allowNull: false },
  creata_il: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  revocata_il: { type: DataTypes.DATE, allowNull: true },
  ultimo_uso: { type: DataTypes.DATE, allowNull: true },
  scade_il: { type: DataTypes.DATE, allowNull: false },
  dati_ammessi: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
  ip_ammessi: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
  limite_minuto: { type: DataTypes.INTEGER, allowNull: true },
  prova: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'api_gdo_chiavi',
  freezeTableName: true,
  timestamps: false,
  indexes: [{ unique: true, fields: ['impronta'] }],
});

export interface FiltroApiDato {
  field: string;
  operator: 'equals' | 'not_equals' | 'greater_than' | 'less_than' | 'contains' | 'not_contains' | 'in' | 'not_in';
  value: string;
  priority?: number;
}

export {
  ApiGdoChiaveDefine as ApiGdoChiave,
};
