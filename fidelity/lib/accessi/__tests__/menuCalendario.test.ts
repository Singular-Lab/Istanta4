import { describe, expect, it } from 'vitest';
import { PERMESSI } from '../catalogo';
import { aggiungiVoceCalendario, aggiungiVocePianificazione, aggiungiVoceSitoWeb } from '../menuCalendario';
import type { VoceMenuConvertibile } from '../menuMateriali';

type Voce = VoceMenuConvertibile & { id_parent: string | null; tipo_utente: string; area?: string | null };

const voce = (id: string, titolo: string, pathname: string | null, ordinamento: number, altro: Partial<Voce> = {}): Voce => ({
  id_menu_item: id,
  id_parent: null,
  tipo_utente: 'Category',
  tipo: pathname ? 'item' : 'separator',
  titolo,
  icona: pathname ? 'Circle' : null,
  pathname,
  codice_permesso: null,
  disabilitato: false,
  start_page: false,
  ordinamento,
  ...altro,
});

const riassunto = (voci: Voce[]) => voci.map(v => [v.id_parent ? `${v.id_parent} > ${v.titolo}` : v.titolo, v.ordinamento]);

describe('voce Calendario promo nei menu salvati', () => {
  it('entra subito dopo Storico volantini, con titolo, icona e permesso del catalogo; le voci seguenti scendono', () => {
    const menu = [
      voce('sep', 'VOLANTINI', null, 0),
      voce('attivi', 'Volantini attivi', '/volantini/attivi', 1),
      voce('storico', 'Il mio storico', '/storico-volantini', 2, { start_page: true, area: 'visualizzazione' }),
      voce('report', 'Report tracciati', '/report/tracciati', 3),
    ];

    const { voci, aggiornate, inserite } = aggiungiVoceCalendario(menu, () => 'nuova-voce');

    expect(riassunto(voci)).toEqual([
      ['VOLANTINI', 0],
      ['Volantini attivi', 1],
      ['Il mio storico', 2],
      ['Calendario promo', 3],
      ['Report tracciati', 4],
    ]);
    expect(inserite).toEqual([expect.objectContaining({
      id_menu_item: 'nuova-voce',
      tipo_utente: 'Category',
      tipo: 'item',
      area: 'visualizzazione',
      pathname: '/calendario-promo',
      icona: 'CalendarRange',
      codice_permesso: PERMESSI.VOLANTINI.VISUALIZZA,
      start_page: false,
      disabilitato: false,
    })]);
    expect(aggiornate.map(v => v.id_menu_item)).toEqual(['report']);
    // Il titolo personalizzato e la pagina iniziale restano dove erano
    expect(voci.find(v => v.id_menu_item === 'storico')).toMatchObject({ titolo: 'Il mio storico', start_page: true });
    // Il menu ricevuto non cambia
    expect(menu.map(v => v.ordinamento)).toEqual([0, 1, 2, 3]);
  });

  it('senza Storico volantini entra dopo Volantini storico, sotto lo stesso padre e con il suo stato', () => {
    const menu = [
      voce('gruppo', 'Volantini', null, 0, { tipo: 'item' }),
      voce('attivi', 'Attivi', '/volantini/attivi', 0, { id_parent: 'gruppo' }),
      voce('storico', 'Storico', '/volantini/storico/', 1, { id_parent: 'gruppo', disabilitato: true }),
      voce('pop', 'POP attivi', '/pop/attivi', 2, { id_parent: 'gruppo' }),
      voce('report', 'Report', '/report/tracciati', 1),
    ];

    const { voci, aggiornate, inserite } = aggiungiVoceCalendario(menu, () => 'nuova-voce');

    expect(riassunto(voci)).toEqual([
      ['Volantini', 0],
      ['gruppo > Attivi', 0],
      ['gruppo > Storico', 1],
      ['gruppo > Calendario promo', 2],
      ['gruppo > POP attivi', 3],
      ['Report', 1],
    ]);
    expect(inserite[0]).toMatchObject({ id_parent: 'gruppo', disabilitato: true });
    expect(aggiornate.map(v => v.id_menu_item)).toEqual(['pop']);
  });

  it('con entrambe le voci sceglie Storico volantini', () => {
    const menu = [
      voce('vol-storico', 'Volantini storico', '/volantini/storico', 0),
      voce('storico', 'Storico volantini', '/storico-volantini', 1),
    ];

    expect(riassunto(aggiungiVoceCalendario(menu, () => 'nuova-voce').voci)).toEqual([
      ['Volantini storico', 0],
      ['Storico volantini', 1],
      ['Calendario promo', 2],
    ]);
  });

  it('un menu senza le voci dello storico, o che ha già la voce, non cambia', () => {
    const senza = [voce('nuova', 'Nuova promozione', '/promozioni/nuova', 0)];
    const giaPresente = [
      voce('cal', 'Calendario', '/calendario-promo', 5),
      voce('storico', 'Storico volantini', '/storico-volantini', 0),
    ];

    for (const menu of [senza, giaPresente]) {
      const esito = aggiungiVoceCalendario(menu, () => 'nuova-voce');
      expect(esito.inserite).toEqual([]);
      expect(esito.aggiornate).toEqual([]);
      expect(riassunto(esito.voci)).toEqual(riassunto(menu));
    }
  });
});

// Spec avanzamento-produzione, "Voce Pianificazione promo nei menu esistenti": subito dopo
// Avanzamento produzione, una volta sola.
describe('voce Pianificazione promo nei menu salvati', () => {
  it('entra subito dopo Avanzamento produzione, sotto lo stesso padre, con titolo, icona e permesso del catalogo', () => {
    const menu = [
      voce('prod', 'PRODUZIONE', null, 0),
      voce('avanzamento', 'Avanzamento', '/avanzamento-produzione', 0, { id_parent: 'prod', tipo_utente: 'Agenzia', disabilitato: true }),
      voce('nuova', 'Nuova promozione', '/promozioni/nuova', 1, { id_parent: 'prod', tipo_utente: 'Agenzia' }),
      voce('altro', 'Altro padre', '/promozioni/in-corso', 1),
    ];

    const { voci, aggiornate, inserite } = aggiungiVocePianificazione(menu, () => 'nuova-voce');

    expect(riassunto(voci)).toEqual([
      ['PRODUZIONE', 0],
      ['prod > Avanzamento', 0],
      ['prod > Pianificazione promo', 1],
      ['prod > Nuova promozione', 2],
      ['Altro padre', 1],
    ]);
    expect(inserite).toEqual([expect.objectContaining({
      id_menu_item: 'nuova-voce',
      id_parent: 'prod',
      tipo_utente: 'Agenzia',
      pathname: '/pianificazione-promo',
      icona: 'ChartGantt',
      codice_permesso: PERMESSI.KIT_RUNTIME.VISUALIZZA,
      disabilitato: true,
      start_page: false,
    })]);
    expect(aggiornate.map(v => v.id_menu_item)).toEqual(['nuova']);
  });

  it('un menu senza Avanzamento produzione, o che ha già la voce, non cambia', () => {
    const senza = [voce('storico', 'Storico volantini', '/storico-volantini', 0)];
    const giaPresente = [
      voce('avanzamento', 'Avanzamento produzione', '/avanzamento-produzione', 0),
      voce('pian', 'Pianificazione', '/pianificazione-promo', 4),
    ];

    for (const menu of [senza, giaPresente]) {
      const esito = aggiungiVocePianificazione(menu, () => 'nuova-voce');
      expect(esito.inserite).toEqual([]);
      expect(riassunto(esito.voci)).toEqual(riassunto(menu));
    }
  });
});

describe('voce Sito web nei menu salvati', () => {
  const inserite = (menu: Voce[]) => aggiungiVoceSitoWeb(menu, () => 'nuova-voce').inserite;

  it('entra dopo Aree e Canali, cosi\' in Gestione interna non finisce sotto il gruppo WEBPLIANT', () => {
    const menu = [
      voce('wp', 'WEBPLIANT', null, 0),
      voce('disponibili', 'Webpliant disponibili', '/webliant/webpliant-disponibili', 1),
      voce('gi', 'GESTIONE INTERNA', null, 2),
      voce('aree', 'Aree e Canali', '/gestione-interna/aree-e-canali', 3),
      voce('utenti', 'Gestione Utenti', '/gestione-interna/gestione-utenti', 4),
    ];

    expect(riassunto(aggiungiVoceSitoWeb(menu, () => 'nuova-voce').voci).slice(3)).toEqual([
      ['Aree e Canali', 3],
      ['Sito web', 4],
      ['Gestione Utenti', 5],
    ]);
    expect(inserite(menu)).toEqual([expect.objectContaining({
      pathname: '/sito-web', icona: 'MonitorSmartphone', codice_permesso: PERMESSI.WEBPLIANT.CURA_SITO, start_page: false,
    })]);
  });

  it('senza Aree e Canali entra dopo una voce WebPliant; senza nessuna delle due, o con la voce, il menu non cambia', () => {
    const disponibili = voce('disponibili', 'Webpliant disponibili', '/webliant/webpliant-disponibili', 0);
    const workspace = voce('workspace', 'Workspace WebPliant', '/webliant/workspace', 1);

    expect(inserite([workspace, disponibili])[0]).toMatchObject({ ordinamento: 1 });
    expect(inserite([workspace])[0]).toMatchObject({ ordinamento: 2 });
    expect(inserite([voce('promo', 'Nuova promozione', '/promozioni/nuova', 0)])).toEqual([]);
    expect(inserite([disponibili, voce('sito', 'Il sito', '/sito-web', 7)])).toEqual([]);
  });
});
