import { FindOptions, Op } from 'sequelize';
import { Funzionalita } from '../../../lib/types';
import config from '../config';
import { Config as ConfigModel } from '../models/config';
import { GDO } from '../models/gdo';

/**
 * La tabella config ha una riga per GDO (colonna id_gdo_config). Le letture qui sotto scelgono
 * sempre la stessa riga: un findOne() senza filtro, con piu' righe, restituirebbe una riga
 * qualsiasi e il WebPliant pubblico potrebbe leggere la configurazione di un'altra GDO.
 */

// A parita' di GDO vale la riga piu' vecchia
const ORDINE: FindOptions['order'] = [['createdAt', 'ASC'], ['id', 'ASC']];

let gdoClienteInCache: string | null = null;

// La GDO piu' vecchia, quando la configurazione non dice qual e' quella del cliente
const ORDINE_GDO: FindOptions['order'] = [['createdat', 'ASC'], ['id_gdo', 'ASC']];

/**
 * La GDO del cliente: quella gia' presente, qualunque siano il suo nome e il suo codice. CLIENT_ID sceglie
 * la libreria agenzia e non serve a cercare la GDO. Con piu' GDO vale quella collegata alla configurazione
 * piu' vecchia; se nessuna lo e', la GDO piu' vecchia. null solo se non c'e' nessuna GDO.
 */
export const trovaGdoCliente = async (): Promise<{ id_gdo: string; nome_gdo: string } | null> => {
  const attributes = ['id_gdo', 'nome_gdo'];
  const prime = await GDO.findAll({ attributes, order: ORDINE_GDO, limit: 2, raw: true });
  if (prime.length < 2) return prime[0] ?? null;

  const collegata = await ConfigModel.findOne({
    attributes: ['id_gdo_config'],
    where: { id_gdo_config: { [Op.ne]: null } },
    order: ORDINE,
    raw: true,
  });
  const dellaConfig = collegata?.id_gdo_config
    ? await GDO.findOne({ attributes, where: { id_gdo: collegata.id_gdo_config }, raw: true })
    : null;
  return dellaConfig ?? prime[0];
};

/** id della GDO del cliente, null se CLIENT_ID e' vuoto o 'default', oppure se non c'e' ancora nessuna GDO. */
export const idGdoCliente = async (clientId: string = config.CLIENT_ID): Promise<string | null> => {
  const cliente = (clientId ?? '').trim().toLowerCase();
  if (!cliente || cliente === 'default') return null;
  if (gdoClienteInCache && clientId === config.CLIENT_ID) return gdoClienteInCache;

  const id = (await trovaGdoCliente())?.id_gdo ?? null;
  // Solo un esito trovato va in cache: la GDO puo' nascere dopo (inizializzazione)
  if (id && clientId === config.CLIENT_ID) gdoClienteInCache = id;
  return id;
};

/** Per i test: dimentica la GDO del cliente messa in cache. */
export const dimenticaGdoCliente = (): void => {
  gdoClienteInCache = null;
};

/** Configurazione di una GDO: la sua riga piu' vecchia, null se non ne ha. */
export const trovaConfigDiGdo = async (idGdo: string, opzioni: FindOptions = {}): Promise<any> =>
  ConfigModel.findOne({ ...opzioni, where: { id_gdo_config: idGdo }, order: ORDINE });

/**
 * Configurazione dell'installazione: quella della GDO del cliente, altrimenti la riga senza GDO,
 * altrimenti la piu' vecchia. Con una sola riga e' sempre quella, come prima del collegamento.
 */
export const trovaConfigInstallazione = async (opzioni: FindOptions = {}): Promise<any> => {
  const idGdo = await idGdoCliente();
  if (idGdo) {
    const delCliente = await trovaConfigDiGdo(idGdo, opzioni);
    if (delCliente) return delCliente;
  }
  const senzaGdo = await ConfigModel.findOne({ ...opzioni, where: { id_gdo_config: null }, order: ORDINE });
  if (senzaGdo) return senzaGdo;
  return ConfigModel.findOne({ ...opzioni, order: ORDINE });
};

/** Configurazione di una GDO, con ripiego su quella dell'installazione se la GDO non ne ha una. */
export const trovaConfigPerGdo = async (idGdo: string | null | undefined, opzioni: FindOptions = {}): Promise<any> => {
  if (idGdo) {
    const propria = await trovaConfigDiGdo(idGdo, opzioni);
    if (propria) return propria;
  }
  return trovaConfigInstallazione(opzioni);
};

/** Funzionalita' di una riga config: una funzione mai attivata e' spenta. */
export const funzionalitaDa = (riga: { funzionalita?: Partial<Funzionalita> | null } | null | undefined): Funzionalita => ({
  momenti: riga?.funzionalita?.momenti === true,
  menabo: riga?.funzionalita?.menabo === true,
});

/** La riga config come la restituiscono le letture qui sopra (istanza o oggetto con raw). */
type RigaConfig = ReturnType<typeof trovaConfigInstallazione>;

/**
 * La riga config che WebPliant legge, per le Impostazioni GDO: sempre quella dell'installazione,
 * qualunque sia la GDO. WebPliant, l'import dei file (mapping dei campi) e la consultazione leggono
 * solo quella (trovaConfigInstallazione): un'altra riga, come quella che il salvataggio delle
 * funzionalita' crea per una GDO con webpliant vuoto, nasconderebbe i dati veri e raccoglierebbe
 * salvataggi che nessuno legge. Per GDO restano soltanto le funzionalita' (trovaConfigPerGdo).
 */
export const trovaConfigWebpliantDiGdo = async (_idGdo: string | null | undefined, opzioni: FindOptions = {}): RigaConfig =>
  trovaConfigInstallazione(opzioni);

/** La riga config da scrivere per le Impostazioni GDO: la stessa che WebPliant legge; null se non ce n'e' nessuna. */
export const trovaOCreaConfigWebpliantDiGdo = async (_idGdo: string | null | undefined): RigaConfig =>
  trovaConfigInstallazione();
