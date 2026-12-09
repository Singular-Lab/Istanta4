import { Op } from 'sequelize';
import { validate as isUuid } from 'uuid';
import { TIPO_ATTIVITA } from '../../../lib/enums';
import { nomeKit } from '../../../lib/produzione/nomeKit';
import type { KitLeggibileAttivita } from '../../../lib/types';
import { Area } from '../models/aree';
import { Canale } from '../models/canali';
import { Formati } from '../models/formati';
import { Promo } from '../models/promo';

/**
 * Il kit di un'attivita' (notifica) con il suo nome leggibile e la sua promozione (spec
 * interfaccia-operatore, "Nome leggibile del kit di lavorazione"). I nomi si leggono dagli id che
 * l'attivita' ha salvato: valgono anche per le notifiche registrate prima, e sono quelli attuali.
 */

interface RiferimentiKit {
  idPromo?: unknown;
  idFormato?: unknown;
  idCanale?: unknown;
  idArea?: unknown;
}

/** Gli id del kit nel meta dell'attivita', che ogni tipo salva a modo suo; null per le altre attivita'. */
export function riferimentiKit(tipo: string, meta: unknown): RiferimentiKit | null {
  if (!meta || typeof meta !== 'object') return null;
  const campi = meta as Record<string, unknown>;
  switch (tipo) {
    case TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_AUTOMATICO:
      return { idPromo: campi.idPromo, idFormato: campi.guidIdFormato, idCanale: campi.guidIdCanale, idArea: campi.guidIdArea };
    case TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_MANUALE:
      // Piu' kit in una volta: solo la promozione
      return { idPromo: campi.idPromo };
    case TIPO_ATTIVITA.UPLOAD_FILE_MANUALE:
      // Il meta e' il kit runtime intero
      return { idPromo: campi.idPromo, idFormato: campi.guidFormato, idCanale: campi.guidCanale, idArea: campi.guidArea };
    default:
      return null;
  }
}

/** Le letture dei nomi per id, una per tabella; nei test si sostituiscono. */
export interface LettureNomiKit {
  promo(ids: string[]): Promise<Map<string, string>>;
  formati(ids: string[]): Promise<Map<string, string>>;
  canali(ids: string[]): Promise<Map<string, string>>;
  aree(ids: string[]): Promise<Map<string, string>>;
}

const perId = <T>(righe: unknown, id: keyof T, nome: (riga: T) => string | undefined): Map<string, string> =>
  new Map((righe as T[]).flatMap(riga => {
    const valore = nome(riga);
    return valore ? [[String(riga[id]), valore] as [string, string]] : [];
  }));

export const lettureNomiKitDaDatabase: LettureNomiKit = {
  promo: async ids => perId<{ id_promo: string; nome_promo?: string }>(
    await Promo.findAll({ where: { id_promo: { [Op.in]: ids } }, attributes: ['id_promo', 'nome_promo'], raw: true }),
    'id_promo', riga => riga.nome_promo),
  formati: async ids => perId<{ id_formati: string; nome_formati?: string; codice_formati?: string }>(
    await Formati.findAll({ where: { id_formati: { [Op.in]: ids } }, attributes: ['id_formati', 'nome_formati', 'codice_formati'], raw: true }),
    'id_formati', riga => riga.nome_formati || riga.codice_formati),
  canali: async ids => perId<{ id_canali: string; nome_canali?: string }>(
    await Canale.findAll({ where: { id_canali: { [Op.in]: ids } }, attributes: ['id_canali', 'nome_canali'], raw: true }),
    'id_canali', riga => riga.nome_canali),
  aree: async ids => perId<{ id_aree: string; nome_aree?: string }>(
    await Area.findAll({ where: { id_aree: { [Op.in]: ids } }, attributes: ['id_aree', 'nome_aree'], raw: true }),
    'id_aree', riga => riga.nome_aree),
};

/** Solo id veri: un valore vuoto o non UUID farebbe fallire la lettura su PostgreSQL. */
const idValido = (valore: unknown): string | null => (typeof valore === 'string' && isUuid(valore) ? valore : null);

const NESSUN_NOME = new Map<string, string>();
const leggi = (ids: Set<string>, lettura: (ids: string[]) => Promise<Map<string, string>>) =>
  ids.size > 0 ? lettura([...ids]) : Promise.resolve(NESSUN_NOME);

/**
 * Il kit leggibile di ogni attivita', nello stesso ordine; null per le attivita' che non riguardano
 * un kit. Una sola lettura per tabella, qualunque sia il numero di attivita'.
 */
export async function kitLeggibiliDelleAttivita(
  attivita: ReadonlyArray<{ tipo: string; meta: unknown }>,
  letture: LettureNomiKit = lettureNomiKitDaDatabase,
): Promise<Array<KitLeggibileAttivita | null>> {
  const riferimenti = attivita.map(voce => riferimentiKit(voce.tipo, voce.meta));
  const ids = { promo: new Set<string>(), formati: new Set<string>(), canali: new Set<string>(), aree: new Set<string>() };
  for (const rif of riferimenti) {
    if (!rif) continue;
    const aggiungi = (insieme: Set<string>, valore: unknown) => { const id = idValido(valore); if (id) insieme.add(id); };
    aggiungi(ids.promo, rif.idPromo);
    aggiungi(ids.formati, rif.idFormato);
    aggiungi(ids.canali, rif.idCanale);
    aggiungi(ids.aree, rif.idArea);
  }
  if (riferimenti.every(rif => rif === null)) return riferimenti.map(() => null);

  const [promo, formati, canali, aree] = await Promise.all([
    leggi(ids.promo, letture.promo),
    leggi(ids.formati, letture.formati),
    leggi(ids.canali, letture.canali),
    leggi(ids.aree, letture.aree),
  ]);
  const nomeDi = (mappa: Map<string, string>, valore: unknown) => {
    const id = idValido(valore);
    return id ? mappa.get(id) ?? null : null;
  };
  return riferimenti.map(rif => rif && {
    nome: nomeKit({ formato: nomeDi(formati, rif.idFormato), insegna: nomeDi(canali, rif.idCanale), area: nomeDi(aree, rif.idArea) }),
    promo: nomeDi(promo, rif.idPromo),
  });
}
