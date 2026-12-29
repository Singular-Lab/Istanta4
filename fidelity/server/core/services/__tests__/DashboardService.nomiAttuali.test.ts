import { afterEach, describe, expect, it, vi } from 'vitest';
import { Area } from '../../models/aree';
import { Canale } from '../../models/canali';
import { FilesRuntime } from '../../models/files_runtime';
import { RuntimeKit } from '../../models/runtime_kit';
import { TipiDiExport } from '../../models/tipi_di_export';
import { DashboardService } from '../DashboardService';

vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

afterEach(() => {
  vi.restoreAllMocks();
});

// Il kit runtime copia i nomi di area e canale all'avvio della lavorazione: dopo una modifica valgono quelli attuali
describe('nomi di aree e canali nei volantini in lavorazione', () => {
  it('mostra i nomi attuali con una lettura per elenco, e la copia del kit se la voce non c\'e\' piu\'', async () => {
    vi.spyOn(TipiDiExport, 'findOne').mockResolvedValue({ id_tipiexport: 'vol' } as never);
    vi.spyOn(FilesRuntime, 'findAll').mockResolvedValue([{ id_runtime: 'k1' }, { id_runtime: 'k2' }] as never);
    vi.spyOn(RuntimeKit, 'findAll')
      .mockResolvedValueOnce([
        { id: 'k1', titolo: 'Uno', id_area: 'em', nome_area: 'Emilia', id_canale: 'ss', nome_canale: 'Superstore' },
        { id: 'k2', titolo: 'Due', id_area: 'xx', nome_area: 'Area tolta', id_canale: 'ss', nome_canale: 'Superstore' },
      ] as never)
      .mockResolvedValueOnce([]);
    const aree = vi.spyOn(Area, 'findAll').mockResolvedValue([{ id_aree: 'em', nome_aree: 'Emilia-Romagna' }] as never);
    const canali = vi.spyOn(Canale, 'findAll').mockResolvedValue([{ id_canali: 'ss', nome_canali: 'Conad Superstore' }] as never);
    const promoRepository = {
      findById: vi.fn(async () => null),
      findByStato: vi.fn(async () => [{ getDataValue: () => 'p1' }]),
    };
    const servizio = new DashboardService(promoRepository as never, { findIdsByTipoLavorazione: vi.fn(async () => ['f1']) } as never);

    const { kit } = await servizio.getVolantiniInLavorazione();

    expect(kit.map(k => [k.id, k.nome_area, k.nome_canale])).toEqual([
      ['k1', 'Emilia-Romagna', 'Conad Superstore'],
      ['k2', 'Area tolta', 'Conad Superstore'],
    ]);
    expect(aree).toHaveBeenCalledTimes(1);
    expect(canali).toHaveBeenCalledTimes(1);
  });
});
