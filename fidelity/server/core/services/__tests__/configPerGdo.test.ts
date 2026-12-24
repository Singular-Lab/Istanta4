import { beforeEach, describe, expect, it, vi } from 'vitest';

// Righe della tabella config, gia' nell'ordine della piu' vecchia
type Riga = { id: string; id_gdo_config: string | null; funzionalita?: any; update?: any; webpliant?: unknown; color?: string };
type RigaGdo = { id_gdo: string; nome_gdo: string; codice_gdo?: string | null };
const stato = vi.hoisted(() => ({ righe: [] as Riga[], gdo: [] as RigaGdo[] }));

const modello = vi.hoisted(() => ({
  findOne: vi.fn(async (opzioni: any = {}) => {
    const where = opzioni.where ?? {};
    // id_gdo_config: un valore (o null), oppure { [Op.ne]: null } per le sole righe collegate a una GDO
    const richiesta = where.id_gdo_config;
    const soloCollegate = typeof richiesta === 'object' && richiesta !== null;
    const trovate = stato.righe.filter((r) =>
      !('id_gdo_config' in where) || (soloCollegate ? r.id_gdo_config !== null : r.id_gdo_config === richiesta));
    return trovate[0] ?? null;
  }),
  create: vi.fn(async (valori: any) => valori),
}));
vi.mock('../../models/config', () => ({ Config: modello }));

// Le GDO gia' nell'ordine della piu' vecchia
vi.mock('../../models/gdo', () => ({
  GDO: {
    findAll: vi.fn(async (opzioni: { limit?: number }) => stato.gdo.slice(0, opzioni.limit)),
    findOne: vi.fn(async (opzioni: any) => stato.gdo.find((g) => g.id_gdo === opzioni.where.id_gdo) ?? null),
  },
}));

vi.mock('../../config', () => ({ default: { CLIENT_ID: 'Coop Firenze' } }));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { ConfigService } from '../ConfigService';
import {
  dimenticaGdoCliente,
  funzionalitaDa,
  idGdoCliente,
  trovaConfigInstallazione,
  trovaConfigPerGdo,
  trovaConfigWebpliantDiGdo,
  trovaOCreaConfigWebpliantDiGdo,
} from '../configPerGdo';

beforeEach(() => {
  dimenticaGdoCliente();
  modello.create.mockClear();
  stato.gdo = [{ id_gdo: 'gdo-firenze', nome_gdo: 'Coop Firenze' }];
  stato.righe = [];
});

// Spec installazione-iniziale: la GDO del cliente e' quella gia' presente, senza guardare nome e codice.
describe('idGdoCliente', () => {
  it('con una sola GDO e\' quella del cliente, anche con nome e codice diversi da CLIENT_ID', async () => {
    stato.gdo = [{ id_gdo: 'gdo-unica', nome_gdo: 'Un altro nome', codice_gdo: 'altro-codice' }];

    expect(await idGdoCliente()).toBe('gdo-unica');
  });

  it('con piu\' GDO vale quella collegata alla configurazione piu\' vecchia, non quella con il codice di CLIENT_ID', async () => {
    stato.gdo = [
      { id_gdo: 'gdo-vecchia', nome_gdo: 'Vecchia' },
      { id_gdo: 'gdo-firenze', nome_gdo: 'Coop Firenze', codice_gdo: 'coop firenze' },
      { id_gdo: 'gdo-lazio', nome_gdo: 'Lazio' },
    ];
    stato.righe = [
      { id: 'senza-gdo', id_gdo_config: null },
      { id: 'lazio', id_gdo_config: 'gdo-lazio' },
      { id: 'firenze', id_gdo_config: 'gdo-firenze' },
    ];

    expect(await idGdoCliente()).toBe('gdo-lazio');
  });

  it('con piu\' GDO vale la piu\' vecchia se nessuna configurazione e\' collegata, o se la GDO collegata non esiste', async () => {
    stato.gdo = [{ id_gdo: 'gdo-vecchia', nome_gdo: 'Vecchia' }, { id_gdo: 'gdo-nuova', nome_gdo: 'Nuova' }];

    stato.righe = [{ id: 'senza-gdo', id_gdo_config: null }];
    expect(await idGdoCliente()).toBe('gdo-vecchia');

    dimenticaGdoCliente();
    stato.righe = [{ id: 'orfana', id_gdo_config: 'gdo-eliminata' }];
    expect(await idGdoCliente()).toBe('gdo-vecchia');
  });

  it('nessuna GDO: null, e la GDO creata dopo viene trovata', async () => {
    stato.gdo = [];
    expect(await idGdoCliente()).toBeNull();

    stato.gdo = [{ id_gdo: 'gdo-nata-dopo', nome_gdo: 'Coop Firenze' }];
    expect(await idGdoCliente()).toBe('gdo-nata-dopo');
  });

  it('CLIENT_ID vuoto o default: nessuna GDO del cliente', async () => {
    expect(await idGdoCliente('')).toBeNull();
    expect(await idGdoCliente('default')).toBeNull();
  });
});

describe('trovaConfigInstallazione', () => {
  it('con piu righe sceglie sempre quella della GDO del cliente', async () => {
    stato.righe = [
      { id: 'lazio', id_gdo_config: 'gdo-lazio' },
      { id: 'firenze', id_gdo_config: 'gdo-firenze' },
    ];

    expect((await trovaConfigInstallazione()).id).toBe('firenze');
  });

  it('senza riga del cliente usa la riga senza GDO', async () => {
    stato.righe = [
      { id: 'lazio', id_gdo_config: 'gdo-lazio' },
      { id: 'storica', id_gdo_config: null },
    ];

    expect((await trovaConfigInstallazione()).id).toBe('storica');
  });

  it('con CLIENT_ID senza GDO ripiega sulla riga piu vecchia', async () => {
    stato.gdo = [];
    stato.righe = [{ id: 'lazio', id_gdo_config: 'gdo-lazio' }];

    expect((await trovaConfigInstallazione()).id).toBe('lazio');
  });
});

describe('trovaConfigPerGdo', () => {
  it('una GDO con configurazione propria usa la sua', async () => {
    stato.righe = [
      { id: 'firenze', id_gdo_config: 'gdo-firenze' },
      { id: 'lazio', id_gdo_config: 'gdo-lazio' },
    ];

    expect((await trovaConfigPerGdo('gdo-lazio')).id).toBe('lazio');
  });

  it('una GDO senza configurazione eredita quella dell installazione', async () => {
    stato.righe = [{ id: 'firenze', id_gdo_config: 'gdo-firenze' }];

    expect((await trovaConfigPerGdo('gdo-lazio')).id).toBe('firenze');
  });
});

describe('funzionalitaDa', () => {
  it('una funzione mai attivata e spenta', () => {
    expect(funzionalitaDa(null)).toEqual({ momenti: false, menabo: false });
    expect(funzionalitaDa({ funzionalita: null })).toEqual({ momenti: false, menabo: false });
    expect(funzionalitaDa({ funzionalita: { menabo: true } })).toEqual({ momenti: false, menabo: true });
  });
});

describe('ConfigService funzionalita', () => {
  it('legge le funzionalita della GDO con ripiego sull installazione', async () => {
    stato.righe = [{ id: 'firenze', id_gdo_config: 'gdo-firenze', funzionalita: { momenti: true, menabo: false } }];

    expect(await new ConfigService().getFunzionalita('gdo-lazio')).toEqual({ momenti: true, menabo: false });
  });

  it('salva sulla riga della GDO se esiste', async () => {
    const update = vi.fn();
    stato.righe = [{ id: 'firenze', id_gdo_config: 'gdo-firenze', update }];

    await new ConfigService().saveFunzionalita('gdo-firenze', { momenti: true, menabo: true });

    expect(update).toHaveBeenCalledWith({ funzionalita: { momenti: true, menabo: true } });
    expect(modello.create).not.toHaveBeenCalled();
  });

  it('crea la configurazione della GDO che non ne ha una, senza toccare quella dell installazione', async () => {
    const update = vi.fn();
    stato.righe = [{ id: 'firenze', id_gdo_config: 'gdo-firenze', update }];

    await new ConfigService().saveFunzionalita('gdo-lazio', { momenti: false, menabo: true });

    expect(update).not.toHaveBeenCalled();
    expect(modello.create).toHaveBeenCalledWith(expect.objectContaining({
      id_gdo_config: 'gdo-lazio',
      funzionalita: { momenti: false, menabo: true },
      webpliant: {},
    }));
  });
});

describe('righe config delle Impostazioni GDO', () => {
  // WebPliant, l'import dei file e la consultazione leggono solo la riga dell'installazione: le
  // Impostazioni GDO devono leggere e scrivere quella, qualunque sia la GDO della sessione
  it('in lettura: sempre la riga dell\'installazione, anche per una GDO con una riga propria', async () => {
    stato.righe = [
      { id: 'storica', id_gdo_config: null, webpliant: { css_text: '.a{}' } },
      // come la riga che il salvataggio delle funzionalita' crea per una GDO, con webpliant vuoto
      { id: 'centrale', id_gdo_config: 'gdo-centrale', webpliant: {} },
    ];

    expect((await trovaConfigWebpliantDiGdo('gdo-centrale')).id).toBe('storica');
    expect((await trovaConfigWebpliantDiGdo(null)).id).toBe('storica');
    expect((await trovaConfigWebpliantDiGdo('gdo-senza-riga')).id).toBe('storica');
  });

  it('in scrittura: la stessa riga dell\'installazione, senza crearne una per la GDO', async () => {
    stato.righe = [
      { id: 'storica', id_gdo_config: null },
      { id: 'centrale', id_gdo_config: 'gdo-centrale' },
    ];

    expect((await trovaOCreaConfigWebpliantDiGdo('gdo-centrale')).id).toBe('storica');
    expect((await trovaOCreaConfigWebpliantDiGdo('gdo-nuova')).id).toBe('storica');
    expect(modello.create).not.toHaveBeenCalled();
  });
});
