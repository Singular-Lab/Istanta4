import { describe, expect, it, vi } from 'vitest';
import { AreaService } from '../AreaService';

vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

describe('createArea su un\'area esistente', () => {
  const esistente = { id_aree: 'a1', nome_aree: 'Toscana', codice_aree: 'TO', id_gdo_aree: 'g1', membri_aree: [] };
  const servizio = () => {
    const update = vi.fn(async (_id: string, dati: Record<string, unknown>) => ({ ...esistente, ...dati }));
    return { update, areaService: new AreaService({ findById: vi.fn(async () => esistente), update } as never) };
  };

  it('senza GDO nella richiesta l\'area resta nella sua', async () => {
    const { update, areaService } = servizio();

    const salvata = await areaService.createArea({ id: 'a1', nome: 'Toscana nuova', codice: 'TO' });

    expect(update.mock.calls[0][1]).not.toHaveProperty('id_gdo_aree');
    expect(salvata).toMatchObject({ nome: 'Toscana nuova', id_gdo: 'g1' });
  });

  it('con la GDO nella richiesta la scrive', async () => {
    const { update, areaService } = servizio();

    await areaService.createArea({ id: 'a1', nome: 'Toscana', codice: 'TO', id_gdo: 'g1' });

    expect(update.mock.calls[0][1]).toMatchObject({ id_gdo_aree: 'g1' });
  });
});
