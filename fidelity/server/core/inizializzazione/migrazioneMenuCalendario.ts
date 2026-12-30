import { randomUUID } from 'node:crypto';
import { QueryTypes, Transaction } from 'sequelize';
import { aggiungiVoceCalendario, aggiungiVocePianificazione, aggiungiVoceSitoWeb } from '../../../lib/accessi/menuCalendario';
import { SCRIPT_DATI, TABELLA_SCRIPT_DATI } from '../db/migrazioni/scriptDati';
import { sequelize } from '../db/SequelizeConnector';
import { log } from '../logger';
import { chiaveMenu, menuDb, type MenuInTransazione, nomeMenu, type RigaMenu } from './migrazioneMenuMateriali';

/** L'esecuzione della migrazione nel registro degli script di dati: c'è già, o si scrive ora. */
export type RegistroMigrazioneCalendario = {
  eseguita(): Promise<boolean>;
  registra(esito: EsitoMigrazioneMenuCalendario): Promise<void>;
};

export type FonteMenuCalendario = {
  inTransazione<T>(lavoro: (menu: MenuInTransazione, registro: RegistroMigrazioneCalendario) => Promise<T>): Promise<T>;
};

export type EsitoMigrazioneMenuCalendario = {
  /** gia-eseguita e senza-menu non cambiano nulla e non si registrano. */
  stato: 'gia-eseguita' | 'senza-menu' | 'eseguita';
  /** Menu cambiati. */
  menu: number;
  aggiornate: number;
  inserite: number;
};

/** Una voce da aggiungere una volta sola ai menu salvati, accanto a una vicina (lib/accessi/menuCalendario.ts). */
interface VoceDaMigrare {
  script: { nome: string; ripetibile: boolean };
  /** Nome del lock di PostgreSQL che mette in fila due avvii contemporanei. */
  lock: string;
  aggiungi: (voci: readonly RigaMenu[], nuovoId: () => string) => { aggiornate: RigaMenu[]; inserite: RigaMenu[] };
  /** Per il log: "Calendario promo aggiunta dopo Storico volantini". */
  descrizione: string;
}

const registroDb = (script: VoceDaMigrare['script'], transaction: Transaction): RegistroMigrazioneCalendario => ({
  eseguita: async () => {
    const righe = await sequelize.query<{ nome: string }>(
      `SELECT nome FROM public.${TABELLA_SCRIPT_DATI} WHERE nome = :nome`,
      { type: QueryTypes.SELECT, replacements: { nome: script.nome }, transaction }
    );
    return righe.length > 0;
  },
  registra: async (esito) => {
    await sequelize.query(
      `INSERT INTO public.${TABELLA_SCRIPT_DATI} (nome, ripetibile, ultima_esecuzione, esecuzioni, esito)
       VALUES (:nome, :ripetibile, now(), 1, CAST(:esito AS JSONB))`,
      { replacements: { nome: script.nome, ripetibile: script.ripetibile, esito: JSON.stringify(esito) }, transaction }
    );
  },
});

const fonteDb = ({ script, lock }: VoceDaMigrare): FonteMenuCalendario => ({
  inTransazione: (lavoro) => sequelize.transaction(async (transaction) => {
    // Due avvii contemporanei non aggiungono due volte la voce: il secondo trova la migrazione registrata.
    await sequelize.query(`SELECT pg_advisory_xact_lock(hashtext(:lock))`, { replacements: { lock }, transaction });
    return lavoro(menuDb(transaction), registroDb(script, transaction));
  }),
});

/**
 * Una volta sola: l'esecuzione si scrive nel registro degli script di dati, nella stessa
 * transazione delle voci, così un amministratore che poi toglie la voce non se la ritrova al
 * riavvio. Un database ancora senza menu (installazione nuova, prima del seed) non la registra:
 * la migrazione si farà all'avvio dopo il seed.
 */
const migraVoce = async (voce: VoceDaMigrare, fonte: FonteMenuCalendario, nuovoId: () => string): Promise<EsitoMigrazioneMenuCalendario> => {
  const { esito, righe } = await fonte.inTransazione(async (menu, registro) => {
    const esito: EsitoMigrazioneMenuCalendario = { stato: 'gia-eseguita', menu: 0, aggiornate: 0, inserite: 0 };
    const righe: string[] = [];
    if (await registro.eseguita()) return { esito, righe };

    const voci = await menu.leggiVoci();
    if (voci.length === 0) return { esito: { ...esito, stato: 'senza-menu' as const }, righe };

    const perMenu = new Map<string, RigaMenu[]>();
    for (const riga of voci) {
      const chiave = chiaveMenu(riga);
      perMenu.set(chiave, [...(perMenu.get(chiave) ?? []), riga]);
    }

    esito.stato = 'eseguita';
    for (const vociDelMenu of perMenu.values()) {
      const { aggiornate, inserite } = voce.aggiungi(vociDelMenu, nuovoId);
      if (inserite.length === 0) continue;
      for (const riga of aggiornate) await menu.aggiornaVoce(riga);
      for (const riga of inserite) await menu.inserisciVoce(riga);
      esito.menu++;
      esito.aggiornate += aggiornate.length;
      esito.inserite += inserite.length;
      righe.push(`  ${nomeMenu(vociDelMenu[0])}: voce aggiunta, ${aggiornate.length} voci scese di un posto`);
    }
    if (esito.menu > 0) await menu.incrementaVersione();
    await registro.registra(esito);
    return { esito, righe };
  });

  if (esito.stato === 'eseguita') {
    log.info(`Menu: voce ${voce.descrizione} in ${esito.menu} menu${righe.length ? `\n${righe.join('\n')}` : ''}`);
  }
  return esito;
};

const CALENDARIO: VoceDaMigrare = {
  script: SCRIPT_DATI.menuCalendario,
  lock: 'migrazione_menu_calendario',
  aggiungi: aggiungiVoceCalendario,
  descrizione: 'Calendario promo aggiunta dopo Storico volantini',
};

const PIANIFICAZIONE: VoceDaMigrare = {
  script: SCRIPT_DATI.menuPianificazione,
  lock: 'migrazione_menu_pianificazione',
  aggiungi: aggiungiVocePianificazione,
  descrizione: 'Pianificazione promo aggiunta dopo Avanzamento produzione',
};

const SITO_WEB: VoceDaMigrare = {
  script: SCRIPT_DATI.menuSitoWeb,
  lock: 'migrazione_menu_sito_web',
  aggiungi: aggiungiVoceSitoWeb,
  descrizione: 'Sito web aggiunta dopo Aree e Canali o una voce WebPliant',
};

/**
 * Aggiunge la voce 'Calendario promo' subito dopo 'Storico volantini' o, in mancanza, dopo
 * 'Volantini storico' in ogni menu salvato che ha una delle due voci, Superadmin compreso.
 */
export const migraMenuCalendario = (fonte: FonteMenuCalendario = fonteDb(CALENDARIO), nuovoId: () => string = () => randomUUID()) =>
  migraVoce(CALENDARIO, fonte, nuovoId);

/**
 * Aggiunge la voce 'Pianificazione promo' subito dopo 'Avanzamento produzione' in ogni menu
 * salvato che ha quella voce, Superadmin compreso.
 */
export const migraMenuPianificazione = (fonte: FonteMenuCalendario = fonteDb(PIANIFICAZIONE), nuovoId: () => string = () => randomUUID()) =>
  migraVoce(PIANIFICAZIONE, fonte, nuovoId);

/**
 * Aggiunge la voce 'Sito web' subito dopo 'Aree e Canali' o, in mancanza, dopo una voce WebPliant in
 * ogni menu salvato che ne ha una, Superadmin compreso. Non concede il permesso della pagina.
 */
export const migraMenuSitoWeb = (fonte: FonteMenuCalendario = fonteDb(SITO_WEB), nuovoId: () => string = () => randomUUID()) =>
  migraVoce(SITO_WEB, fonte, nuovoId);
