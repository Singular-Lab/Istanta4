import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PERMESSI } from '../../../../lib/accessi/catalogo';
import { TIPO_UTENTI } from '../../../../lib/enums';

// La fonte predefinita della migrazione: le query sui menu salvati e sul registro degli script di
// dati, dentro una transazione con il lock.
const { transazione, query, registrata } = vi.hoisted(() => ({
  transazione: { id: 'tx' },
  query: vi.fn(),
  registrata: { valore: false },
}));
vi.mock('../../db/SequelizeConnector', () => ({
  sequelize: {
    query,
    transaction: vi.fn(async (lavoro: (t: unknown) => Promise<unknown>) => lavoro(transazione)),
  },
}));
vi.mock('../../accessi/versionePermessi', () => ({ incrementaVersionePermessi: vi.fn() }));
vi.mock('../../logger', () => ({ log: { info: vi.fn() } }));

import { incrementaVersionePermessi } from '../../accessi/versionePermessi';
import { migraMenuCalendario, migraMenuPianificazione, migraMenuSitoWeb } from '../migrazioneMenuCalendario';
import type { RigaMenu } from '../migrazioneMenuMateriali';

const STORICO: RigaMenu = {
  id_menu_item: 'voce-storico',
  tipo_utente: TIPO_UTENTI.CATEGORY,
  ruolo_gdo: null,
  id_ruolo_utente_gdo: null,
  id_parent: null,
  tipo: 'item',
  titolo: 'Storico volantini',
  icona: 'History',
  pathname: '/storico-volantini',
  codice_permesso: null,
  disabilitato: false,
  start_page: true,
  ordinamento: 0,
};

const REPORT: RigaMenu = { ...STORICO, id_menu_item: 'voce-report', titolo: 'Report tracciati', pathname: '/report/tracciati', start_page: false, ordinamento: 1 };

const chiamate = (inizio: string) =>
  query.mock.calls.filter(([sql]) => String(sql).trim().startsWith(inizio));

describe('voce Calendario promo sul database', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    registrata.valore = false;
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.script_dati_eseguiti')) return registrata.valore ? [{ nome: 'menu-calendario-promo' }] : [];
      if (sql.includes('FROM menu_items')) return [STORICO, REPORT];
      return [];
    });
  });

  it('prende il lock, aggiunge la voce, alza la versione e registra l\'esecuzione nella stessa transazione', async () => {
    const esito = await migraMenuCalendario();

    expect(esito).toEqual({ stato: 'eseguita', menu: 1, aggiornate: 1, inserite: 1 });
    expect(query.mock.calls[0][0]).toContain('pg_advisory_xact_lock');
    for (const [, opzioni] of query.mock.calls) expect(opzioni.transaction).toBe(transazione);

    const [[, inserimento]] = chiamate('INSERT INTO menu_items');
    expect(inserimento.replacements).toMatchObject({
      tipo_utente: TIPO_UTENTI.CATEGORY,
      titolo: 'Calendario promo',
      icona: 'CalendarRange',
      pathname: '/calendario-promo',
      codice_permesso: PERMESSI.VOLANTINI.VISUALIZZA,
      start_page: false,
      ordinamento: 1,
    });
    // Senza generatore la voce riceve un uuid nuovo
    expect(inserimento.replacements.id_menu_item).toMatch(/^[0-9a-f-]{36}$/);
    const [[, spostamento]] = chiamate('UPDATE menu_items');
    expect(spostamento.replacements).toMatchObject({ id_menu_item: 'voce-report', ordinamento: 2 });
    expect(incrementaVersionePermessi).toHaveBeenCalledWith(transazione);

    const [[, registro]] = chiamate('INSERT INTO public.script_dati_eseguiti');
    expect(registro.replacements).toMatchObject({ nome: 'menu-calendario-promo', ripetibile: false });
    expect(JSON.parse(registro.replacements.esito)).toEqual(esito);
  });

  it('già registrata: non legge i menu e non scrive nulla', async () => {
    registrata.valore = true;

    expect(await migraMenuCalendario()).toMatchObject({ stato: 'gia-eseguita' });
    expect(chiamate('SELECT id_menu_item')).toHaveLength(0);
    expect(chiamate('INSERT')).toHaveLength(0);
    expect(chiamate('UPDATE')).toHaveLength(0);
  });
});

describe('voce Pianificazione promo sul database', () => {
  const AVANZAMENTO: RigaMenu = { ...STORICO, id_menu_item: 'voce-avanzamento', tipo_utente: TIPO_UTENTI.AGENZIA, titolo: 'Avanzamento produzione', pathname: '/avanzamento-produzione', start_page: false };

  beforeEach(() => {
    vi.clearAllMocks();
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.script_dati_eseguiti')) return [];
      if (sql.includes('FROM menu_items')) return [AVANZAMENTO];
      return [];
    });
  });

  it('ha un lock e una voce nel registro suoi, distinti da quelli del Calendario promo', async () => {
    expect(await migraMenuPianificazione()).toEqual({ stato: 'eseguita', menu: 1, aggiornate: 0, inserite: 1 });

    expect(query.mock.calls[0][1].replacements).toEqual({ lock: 'migrazione_menu_pianificazione' });
    const [[, inserimento]] = chiamate('INSERT INTO menu_items');
    expect(inserimento.replacements).toMatchObject({ titolo: 'Pianificazione promo', pathname: '/pianificazione-promo', codice_permesso: PERMESSI.KIT_RUNTIME.VISUALIZZA, ordinamento: 1 });
    const [[, registro]] = chiamate('INSERT INTO public.script_dati_eseguiti');
    expect(registro.replacements).toMatchObject({ nome: 'menu-pianificazione-promo', ripetibile: false });
  });
});

describe('voce Sito web sul database', () => {
  it('ha un lock e una voce nel registro suoi, e scrive nel menu il permesso di curare il sito', async () => {
    vi.clearAllMocks();
    query.mockImplementation(async (sql: string) => (sql.includes('FROM menu_items')
      ? [{ ...STORICO, id_menu_item: 'voce-aree', titolo: 'Aree e Canali', pathname: '/gestione-interna/aree-e-canali' }]
      : []));

    expect(await migraMenuSitoWeb()).toEqual({ stato: 'eseguita', menu: 1, aggiornate: 0, inserite: 1 });

    expect(query.mock.calls[0][1].replacements).toEqual({ lock: 'migrazione_menu_sito_web' });
    const [[, inserimento]] = chiamate('INSERT INTO menu_items');
    expect(inserimento.replacements).toMatchObject({ titolo: 'Sito web', pathname: '/sito-web', codice_permesso: PERMESSI.WEBPLIANT.CURA_SITO, ordinamento: 1 });
    const [[, registro]] = chiamate('INSERT INTO public.script_dati_eseguiti');
    expect(registro.replacements).toMatchObject({ nome: 'menu-sito-web', ripetibile: false });
  });
});
