import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PERMESSI } from '../../../../lib/accessi/catalogo';
import { TIPO_UTENTI } from '../../../../lib/enums';

vi.mock('../../db/SequelizeConnector', () => ({ sequelize: {} }));
vi.mock('../../logger', () => ({ log: { info: vi.fn() } }));

import { log } from '../../logger';
import {
  type EsitoMigrazioneMenuCalendario,
  type FonteMenuCalendario,
  migraMenuCalendario,
  migraMenuPianificazione,
  migraMenuSitoWeb,
} from '../migrazioneMenuCalendario';
import type { MenuInTransazione, RigaMenu } from '../migrazioneMenuMateriali';

// Spec calendario-volantini, "Voce Calendario volantini nei menu esistenti" (la voce si chiama
// Calendario promo): una volta sola, dopo Storico volantini o, in mancanza, dopo Volantini
// storico; i menu senza volantini non cambiano.

const CATEGORY = { tipo_utente: TIPO_UTENTI.CATEGORY, id_ruolo_utente_gdo: null, ruolo_gdo: null };
const MARKETING = { tipo_utente: TIPO_UTENTI.MARKETING, id_ruolo_utente_gdo: null, ruolo_gdo: null };
const AGENZIA = { tipo_utente: TIPO_UTENTI.AGENZIA, id_ruolo_utente_gdo: null, ruolo_gdo: null };

const riga = (
  id: string,
  menu: Pick<RigaMenu, 'tipo_utente' | 'id_ruolo_utente_gdo' | 'ruolo_gdo'>,
  titolo: string,
  pathname: string | null,
  ordinamento: number
): RigaMenu => ({
  id_menu_item: id,
  ...menu,
  id_parent: null,
  tipo: pathname ? 'item' : 'separator',
  titolo,
  icona: pathname ? 'Circle' : null,
  pathname,
  codice_permesso: null,
  disabilitato: false,
  start_page: false,
  ordinamento,
});

const menuSalvati = (): RigaMenu[] => [
  riga('cat-attivi', CATEGORY, 'Volantini attivi', '/volantini/attivi', 0),
  riga('cat-storico', CATEGORY, 'Il mio storico', '/storico-volantini', 1),
  riga('cat-report', CATEGORY, 'Report tracciati', '/report/tracciati', 2),
  riga('mkt-attivi', MARKETING, 'Volantini attivi', '/volantini/attivi', 0),
  riga('mkt-prossimi', MARKETING, 'Volantini prossimi', '/volantini/prossimi', 1),
  riga('mkt-storico', MARKETING, 'Volantini storico', '/volantini/storico', 2),
  // Agenzia senza volantini: non cambia
  riga('ag-nuova', AGENZIA, 'Nuova promozione', '/promozioni/nuova', 0),
];

const creaFonte = (righe: RigaMenu[], registrata = false) => {
  let tabella = new Map(righe.map(r => [r.id_menu_item, { ...r }]));
  const registro = { esiti: registrata ? [{} as EsitoMigrazioneMenuCalendario] : [] as EsitoMigrazioneMenuCalendario[] };
  const menu: MenuInTransazione = {
    leggiVoci: async () => Array.from(tabella.values(), r => ({ ...r })),
    aggiornaVoce: vi.fn(async (voce: RigaMenu) => { tabella.set(voce.id_menu_item, { ...voce }); }),
    inserisciVoce: vi.fn(async (voce: RigaMenu) => {
      if (tabella.has(voce.id_menu_item)) throw new Error(`id duplicato: ${voce.id_menu_item}`);
      tabella.set(voce.id_menu_item, { ...voce });
    }),
    eliminaVoce: vi.fn(async (idMenuItem: string) => { tabella.delete(idMenuItem); }),
    incrementaVersione: vi.fn(async () => { }),
  };
  // Una transazione finta: se il lavoro fallisce, tabella e registro tornano com'erano.
  const fonte: FonteMenuCalendario = {
    inTransazione: async (lavoro) => {
      const copia = new Map(tabella);
      const esiti = [...registro.esiti];
      try {
        return await lavoro(menu, {
          eseguita: async () => registro.esiti.length > 0,
          registra: async (esito) => { registro.esiti.push(esito); },
        });
      } catch (errore) {
        tabella = copia;
        registro.esiti = esiti;
        throw errore;
      }
    },
  };
  return { fonte, menu, registro, tabella: () => tabella };
};

const menuDi = (tabella: Map<string, RigaMenu>, chi: { tipo_utente: string; id_ruolo_utente_gdo: string | null }) =>
  Array.from(tabella.values())
    .filter(r => r.tipo_utente === chi.tipo_utente && r.id_ruolo_utente_gdo === chi.id_ruolo_utente_gdo)
    .sort((a, b) => a.ordinamento - b.ordinamento)
    .map(r => [r.titolo, r.pathname, r.ordinamento]);

let progressivo: number;
const nuovoId = () => `calendario-${++progressivo}`;

beforeEach(() => {
  progressivo = 0;
  vi.mocked(log.info).mockClear();
});

describe('voce Calendario promo nei menu salvati, all\'avvio', () => {
  it('la aggiunge dopo Storico volantini o dopo Volantini storico, alza la versione e registra l\'esecuzione', async () => {
    const { fonte, menu, registro, tabella } = creaFonte(menuSalvati());

    const esito = await migraMenuCalendario(fonte, nuovoId);

    expect(menuDi(tabella(), CATEGORY)).toEqual([
      ['Volantini attivi', '/volantini/attivi', 0],
      ['Il mio storico', '/storico-volantini', 1],
      ['Calendario promo', '/calendario-promo', 2],
      ['Report tracciati', '/report/tracciati', 3],
    ]);
    expect(menuDi(tabella(), MARKETING)).toEqual([
      ['Volantini attivi', '/volantini/attivi', 0],
      ['Volantini prossimi', '/volantini/prossimi', 1],
      ['Volantini storico', '/volantini/storico', 2],
      ['Calendario promo', '/calendario-promo', 3],
    ]);
    expect(menuDi(tabella(), AGENZIA)).toEqual([['Nuova promozione', '/promozioni/nuova', 0]]);
    expect(tabella().get('calendario-1')).toMatchObject({
      ...CATEGORY,
      codice_permesso: PERMESSI.VOLANTINI.VISUALIZZA,
      icona: 'CalendarRange',
      start_page: false,
    });
    expect(esito).toEqual({ stato: 'eseguita', menu: 2, aggiornate: 1, inserite: 2 });
    expect(registro.esiti).toEqual([esito]);
    expect(menu.incrementaVersione).toHaveBeenCalledTimes(1);
    expect(log.info).toHaveBeenCalledWith(expect.stringContaining('in 2 menu'));
  });

  it('una volta sola: registrata, non rimette la voce che l\'amministratore ha tolto', async () => {
    const { fonte, tabella } = creaFonte(menuSalvati());
    await migraMenuCalendario(fonte, nuovoId);
    tabella().delete('calendario-1');

    const esito = await migraMenuCalendario(fonte, nuovoId);

    expect(esito.stato).toBe('gia-eseguita');
    expect(menuDi(tabella(), CATEGORY).map(([titolo]) => titolo)).not.toContain('Calendario promo');
  });

  it('un database senza menu (installazione nuova, prima del seed) non la registra: la farà l\'avvio dopo il seed', async () => {
    const { fonte, menu, registro } = creaFonte([]);

    expect(await migraMenuCalendario(fonte, nuovoId)).toMatchObject({ stato: 'senza-menu' });
    expect(registro.esiti).toEqual([]);
    expect(menu.incrementaVersione).not.toHaveBeenCalled();
    expect(log.info).not.toHaveBeenCalled();
  });

  it('se nessun menu ha i volantini si registra lo stesso, senza alzare la versione', async () => {
    const { fonte, menu, registro } = creaFonte([riga('ag-nuova', AGENZIA, 'Nuova promozione', '/promozioni/nuova', 0)]);

    const esito = await migraMenuCalendario(fonte, nuovoId);

    expect(esito).toEqual({ stato: 'eseguita', menu: 0, aggiornate: 0, inserite: 0 });
    expect(registro.esiti).toHaveLength(1);
    expect(menu.incrementaVersione).not.toHaveBeenCalled();
  });

  it('se una scrittura fallisce nessun menu cambia e non resta registrata', async () => {
    const { fonte, menu, registro, tabella } = creaFonte(menuSalvati());
    vi.mocked(menu.inserisciVoce).mockRejectedValueOnce(new Error('scrittura fallita'));

    await expect(migraMenuCalendario(fonte, nuovoId)).rejects.toThrow('scrittura fallita');

    expect(menuDi(tabella(), CATEGORY).map(([titolo]) => titolo)).not.toContain('Calendario promo');
    expect(registro.esiti).toEqual([]);
  });
});

// Spec avanzamento-produzione, "Voce Pianificazione promo nei menu esistenti": una volta sola,
// subito dopo Avanzamento produzione; registrata a parte dal Calendario promo.
describe('voce Pianificazione promo nei menu salvati, all\'avvio', () => {
  const menuProduzione = (): RigaMenu[] => [
    ...menuSalvati(),
    riga('ag-avanzamento', AGENZIA, 'Avanzamento produzione', '/avanzamento-produzione', 1),
    riga('ag-in-corso', AGENZIA, 'Promozioni in corso', '/promozioni/in-corso', 2),
  ];

  it('la aggiunge dopo Avanzamento produzione nei soli menu che lo hanno e registra l\'esecuzione', async () => {
    const { fonte, registro, tabella } = creaFonte(menuProduzione());

    const esito = await migraMenuPianificazione(fonte, nuovoId);

    expect(menuDi(tabella(), AGENZIA)).toEqual([
      ['Nuova promozione', '/promozioni/nuova', 0],
      ['Avanzamento produzione', '/avanzamento-produzione', 1],
      ['Pianificazione promo', '/pianificazione-promo', 2],
      ['Promozioni in corso', '/promozioni/in-corso', 3],
    ]);
    expect(menuDi(tabella(), CATEGORY).map(([titolo]) => titolo)).not.toContain('Pianificazione promo');
    expect(tabella().get('calendario-1')).toMatchObject({ codice_permesso: PERMESSI.KIT_RUNTIME.VISUALIZZA, icona: 'ChartGantt' });
    expect(esito).toEqual({ stato: 'eseguita', menu: 1, aggiornate: 1, inserite: 1 });
    expect(registro.esiti).toEqual([esito]);
    expect(log.info).toHaveBeenCalledWith(expect.stringContaining('Pianificazione promo'));

    tabella().delete('calendario-1');
    expect((await migraMenuPianificazione(fonte, nuovoId)).stato).toBe('gia-eseguita');
    expect(menuDi(tabella(), AGENZIA).map(([titolo]) => titolo)).not.toContain('Pianificazione promo');
  });
});

describe('voce Sito web nei menu salvati, all\'avvio', () => {
  it('la aggiunge una volta sola accanto ad Aree e Canali o a WebPliant, e lascia gli altri menu come sono', async () => {
    const { fonte, registro, tabella } = creaFonte([
      ...menuSalvati(),
      riga('ag-aree', AGENZIA, 'Aree e Canali', '/gestione-interna/aree-e-canali', 1),
      riga('ag-utenti', AGENZIA, 'Gestione Utenti', '/gestione-interna/gestione-utenti', 2),
      riga('mkt-webpliant', MARKETING, 'Webpliant disponibili', '/webliant/webpliant-disponibili', 3),
    ]);

    const esito = await migraMenuSitoWeb(fonte, nuovoId);

    expect(menuDi(tabella(), AGENZIA).slice(1)).toEqual([
      ['Aree e Canali', '/gestione-interna/aree-e-canali', 1],
      ['Sito web', '/sito-web', 2],
      ['Gestione Utenti', '/gestione-interna/gestione-utenti', 3],
    ]);
    expect(menuDi(tabella(), MARKETING).at(-1)).toEqual(['Sito web', '/sito-web', 4]);
    expect(menuDi(tabella(), CATEGORY).map(([titolo]) => titolo)).not.toContain('Sito web');
    expect(esito).toEqual({ stato: 'eseguita', menu: 2, aggiornate: 1, inserite: 2 });
    expect(registro.esiti).toEqual([esito]);

    for (const id of ['calendario-1', 'calendario-2']) tabella().delete(id);
    expect((await migraMenuSitoWeb(fonte, nuovoId)).stato).toBe('gia-eseguita');
    expect(menuDi(tabella(), AGENZIA).map(([titolo]) => titolo)).not.toContain('Sito web');
  });
});
