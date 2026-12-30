import { PERCORSO_CALENDARIO_PROMO } from '../consultazione/calendarioPromo';
import { PERCORSO_PIANIFICAZIONE_PROMO } from '../pianificazione/pianificazione';
import { PERCORSO_AVANZAMENTO_PRODUZIONE } from '../produzione/avanzamento';
import { PAGINA_SITO_WEB } from '../sitoWeb/percorsi';
import type { EsitoConversioneMenu, VoceMenuConvertibile } from './menuMateriali';
import { normalizzaPercorso, paginaPer, voceDiMenuPer } from './pagine';

/**
 * Le pagine della linea del tempo entrano nei menu salvati accanto a una voce che c'è già:
 * Calendario promo subito dopo "Storico volantini" o, nei menu che non l'hanno, subito dopo
 * "Volantini storico" (spec calendario-volantini); Pianificazione promo subito dopo "Avanzamento
 * produzione" (spec avanzamento-produzione). La voce nuova sta sotto lo stesso padre e nella stessa
 * area della vicina, con titolo, icona e permesso del catalogo e il suo stato attivo/disattivo; le
 * voci che seguono scendono di un posto. Un menu senza la vicina, o che ha già la voce, non cambia.
 * Con la stessa regola entra Sito web: dopo "Aree e Canali", che è della sua area, o dopo una voce
 * WebPliant. Sta anche nei menu dei ruoli senza il suo permesso: il server la mostra solo a chi ce l'ha.
 * La regola vale per il menu predefinito del Superadmin e per la migrazione dei menu salvati, che la
 * applica una volta sola.
 */

export const PERCORSO_STORICO_VOLANTINI = '/storico-volantini';
export const PERCORSO_VOLANTINI_STORICO = '/volantini/storico';

const conPercorso = (voce: VoceMenuConvertibile, percorso: string): boolean =>
  !!voce.pathname && normalizzaPercorso(voce.pathname) === percorso;

const primaCon = <V extends VoceMenuConvertibile>(voci: readonly V[], percorso: string): V | undefined =>
  voci.filter(voce => conPercorso(voce, percorso)).sort((a, b) => a.ordinamento - b.ordinamento)[0];

/** La voce della pagina `percorso` subito dopo la prima delle `vicine` presente nel menu. */
const aggiungiVoceDopo = <V extends VoceMenuConvertibile>(
  menu: readonly V[],
  nuovoId: () => string,
  percorso: string,
  titolo: string,
  vicine: readonly string[]
): EsitoConversioneMenu<V> => {
  const voci = menu.map(voce => ({ ...voce }));
  const vicina = vicine.map(percorsoVicina => primaCon(voci, percorsoVicina)).find(voce => voce !== undefined);
  if (!vicina || voci.some(voce => conPercorso(voce, percorso))) {
    return { voci, aggiornate: [], inserite: [] };
  }

  const padre = vicina.id_parent ?? null;
  const posizione = vicina.ordinamento + 1;
  const aggiornate: V[] = [];
  for (const voce of voci) {
    if ((voce.id_parent ?? null) !== padre || voce.ordinamento < posizione) continue;
    voce.ordinamento += 1;
    aggiornate.push(voce);
  }

  const catalogo = voceDiMenuPer(percorso);
  const nuova: V = {
    ...vicina,
    id_menu_item: nuovoId(),
    titolo: catalogo?.titolo ?? titolo,
    icona: catalogo?.icona ?? null,
    pathname: percorso,
    codice_permesso: paginaPer(percorso)?.permesso ?? null,
    disabilitato: vicina.disabilitato ?? false,
    start_page: false,
    ordinamento: posizione,
  };
  voci.splice(voci.indexOf(vicina) + 1, 0, nuova);
  return { voci, aggiornate, inserite: [nuova] };
};

export const aggiungiVoceCalendario = <V extends VoceMenuConvertibile>(menu: readonly V[], nuovoId: () => string): EsitoConversioneMenu<V> =>
  aggiungiVoceDopo(menu, nuovoId, PERCORSO_CALENDARIO_PROMO, 'Calendario promo', [PERCORSO_STORICO_VOLANTINI, PERCORSO_VOLANTINI_STORICO]);

export const aggiungiVocePianificazione = <V extends VoceMenuConvertibile>(menu: readonly V[], nuovoId: () => string): EsitoConversioneMenu<V> =>
  aggiungiVoceDopo(menu, nuovoId, PERCORSO_PIANIFICAZIONE_PROMO, 'Pianificazione promo', [PERCORSO_AVANZAMENTO_PRODUZIONE]);

export const aggiungiVoceSitoWeb = <V extends VoceMenuConvertibile>(menu: readonly V[], nuovoId: () => string): EsitoConversioneMenu<V> =>
  aggiungiVoceDopo(menu, nuovoId, PAGINA_SITO_WEB, 'Sito web', ['/gestione-interna/aree-e-canali', '/webliant/webpliant-disponibili', '/webliant/workspace']);
