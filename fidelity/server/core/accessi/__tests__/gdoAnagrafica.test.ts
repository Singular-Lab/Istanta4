import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TIPO_UTENTI } from '../../../../lib/enums';

vi.mock('../../models', () => ({ UtentiGDO: { findOne: vi.fn(async () => null) } }));
vi.mock('../../services/configPerGdo', () => ({ idGdoCliente: vi.fn(async () => 'gdo-cliente') }));

import { UtentiGDO } from '../../models';
import { idGdoCliente } from '../../services/configPerGdo';
import { gdoAnagraficaPerRichiesta, gdoDelSito, gdoDelSitoObbligatoria, gdoPerSalvataggio } from '../gdoAnagrafica';

const richiestaDi = (tipo?: TIPO_UTENTI) =>
  ({ session: tipo ? { id_utente: 'u1', tipo_utente: tipo } : {} }) as unknown as Request;
const risposta = (locals: Record<string, unknown> = {}) => ({ locals }) as unknown as Response;
const associato = (idGdo: string) => vi.mocked(UtentiGDO.findOne).mockResolvedValue({ id_gdo_utentegdo: idGdo } as never);

beforeEach(() => {
  vi.mocked(UtentiGDO.findOne).mockResolvedValue(null);
  vi.mocked(idGdoCliente).mockResolvedValue('gdo-cliente');
});

describe('gdoAnagraficaPerRichiesta', () => {
  it('Superadmin e Agenzia: la GDO indicata, poi la propria, poi quella del cliente', async () => {
    expect(await gdoAnagraficaPerRichiesta(richiestaDi(TIPO_UTENTI.SUPERADMIN), risposta(), 'g1')).toBe('g1');
    expect(await gdoAnagraficaPerRichiesta(richiestaDi(TIPO_UTENTI.AGENZIA), risposta())).toBe('gdo-cliente');
    associato('propria');
    expect(await gdoAnagraficaPerRichiesta(richiestaDi(TIPO_UTENTI.AGENZIA), risposta())).toBe('propria');
  });

  it('un utente GDO ha solo la sua: senza associazione nessuna, mai quella del cliente', async () => {
    expect(await gdoAnagraficaPerRichiesta(richiestaDi(TIPO_UTENTI.GDO), risposta(), 'g1')).toBeNull();
    associato('g2');
    expect(await gdoAnagraficaPerRichiesta(richiestaDi(TIPO_UTENTI.GDO), risposta(), 'g1')).toBe('g2');
  });
});

describe('gdoDelSito', () => {
  const ruoli = [TIPO_UTENTI.SUPERADMIN, TIPO_UTENTI.AGENZIA, TIPO_UTENTI.GDO];

  it('con un cliente e\' sempre la sua, per tutti i ruoli e qualunque sia la GDO dell\'utente', async () => {
    associato('propria');
    for (const ruolo of ruoli) {
      expect(await gdoDelSito(richiestaDi(ruolo), risposta())).toBe('gdo-cliente');
      expect(await gdoDelSito(richiestaDi(ruolo), risposta(), 'GDO-Cliente')).toBe('gdo-cliente');
    }
  });

  it('con un cliente, chiedere un\'altra GDO e\' un 404 anche per il Superadmin', async () => {
    associato('propria');
    for (const ruolo of ruoli) {
      await expect(gdoDelSito(richiestaDi(ruolo), risposta(), 'propria')).rejects.toMatchObject({ httpStatus: 404 });
    }
  });

  it('senza cliente vale la regola delle anagrafiche', async () => {
    vi.mocked(idGdoCliente).mockResolvedValue(null);
    expect(await gdoDelSito(richiestaDi(TIPO_UTENTI.SUPERADMIN), risposta(), 'g1')).toBe('g1');
    expect(await gdoDelSito(richiestaDi(TIPO_UTENTI.SUPERADMIN), risposta())).toBeNull();
    expect(await gdoDelSito(richiestaDi(TIPO_UTENTI.GDO), risposta(), 'g1')).toBeNull();
    associato('propria');
    expect(await gdoDelSito(richiestaDi(TIPO_UTENTI.GDO), risposta(), 'g1')).toBe('propria');
  });

  it('gdoDelSitoObbligatoria: senza nessuna GDO la richiesta si rifiuta', async () => {
    expect(await gdoDelSitoObbligatoria(richiestaDi(TIPO_UTENTI.GDO), risposta())).toBe('gdo-cliente');
    vi.mocked(idGdoCliente).mockResolvedValue(null);
    await expect(gdoDelSitoObbligatoria(richiestaDi(TIPO_UTENTI.GDO), risposta())).rejects.toMatchObject({ httpStatus: 400 });
  });
});

describe('gdoPerSalvataggio', () => {
  it('una voce esistente conserva la sua GDO, qualunque cosa arrivi nella richiesta', async () => {
    expect(await gdoPerSalvataggio(richiestaDi(TIPO_UTENTI.SUPERADMIN), risposta(), { richiesta: 'g2', esistente: 'g1' })).toBe('g1');
    expect(await gdoPerSalvataggio(richiestaDi(), risposta({ authVia: 'bearer' }), { esistente: 'g1' })).toBe('g1');
  });

  it('un utente GDO modifica le voci della sua GDO e non quelle di un\'altra', async () => {
    associato('G1');
    expect(await gdoPerSalvataggio(richiestaDi(TIPO_UTENTI.GDO), risposta(), { esistente: 'g1' })).toBe('g1');
    await expect(gdoPerSalvataggio(richiestaDi(TIPO_UTENTI.GDO), risposta(), { esistente: 'g9' })).rejects.toMatchObject({ httpStatus: 403 });
  });

  it('una voce nuova senza nessuna GDO si rifiuta', async () => {
    await expect(gdoPerSalvataggio(richiestaDi(TIPO_UTENTI.GDO), risposta(), { richiesta: 'g1' })).rejects.toMatchObject({ httpStatus: 400 });
    vi.mocked(idGdoCliente).mockResolvedValue(null);
    await expect(gdoPerSalvataggio(richiestaDi(TIPO_UTENTI.SUPERADMIN), risposta(), {})).rejects.toMatchObject({ httpStatus: 400 });
  });

  it('una chiamata di servizio indica la GDO della voce nuova', async () => {
    expect(await gdoPerSalvataggio(richiestaDi(), risposta({ authVia: 'internal' }), { richiesta: 'g1' })).toBe('g1');
  });
});
