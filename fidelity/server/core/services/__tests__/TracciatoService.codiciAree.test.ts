import type { Request } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IAgenziaLib } from '../../agenzia_lib/types';
import { Area, Canale } from '../../models';
import type { ITracciatiMomentoRepository } from '../../repositories/TracciatiMomentoRepository';
import type { ITracciatiRepository } from '../../repositories/TracciatiRepository';
import { ServerUtils } from '../../utils/ServerUtils';
import type { OrdinamentoMerceologicoService } from '../OrdinamentoMerceologicoService';
import { TracciatoService } from '../TracciatoService';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

afterEach(() => {
  vi.restoreAllMocks();
});

/** Le regole del cliente che dipendono dall'area ricevono il suo codice, non solo il guid. */
describe('TracciatoService.calcolaRisultatoMomentoConfronto: codici delle aree', () => {
  it('passa alla libreria il codice di ogni area dei due momenti e dà il nome alle viste', async () => {
    const tracciato = (guidArea: string) => ({ guidCanale: 'ufi', guidArea, context: '[]', records: [] });
    const updateConfronto = vi.fn(async (_id: string, _valori: { report: unknown }) => null);
    const momentoRepository = {
      findConfrontoById: vi.fn(async () => ({ id: 'conf-1', primario: 'm1', secondario: 'm2', tipo: 'lineare' })),
      findById: vi.fn(async (id: string) => ({ id, nome: id, risultato: [tracciato(id === 'm1' ? 'guid-a' : 'guid-b1')] })),
      updateConfronto,
    };
    const elaboraDatoPerAgenzia = vi.fn(async (_dati: unknown, _codiciAree?: ReadonlyMap<string, string>) => ({
      viewsPerCanaleArea: [{ guidCanale: 'ufi', guidArea: 'guid-b1', widgets: [] }],
    }));

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(ServerUtils, 'sendToFICOApi').mockResolvedValue({
      data: { esito: true, primario: { tracciati: [] }, secondario: { tracciati: [] } },
      status: 200,
    } as unknown as Awaited<ReturnType<typeof ServerUtils.sendToFICOApi>>);
    vi.spyOn(Area, 'findAll').mockResolvedValue([
      { id_aree: 'guid-a', codice_aree: 'A', nome_aree: 'Area A' },
      { id_aree: 'guid-b1', codice_aree: 'B1', nome_aree: 'Area B1' },
    ] as never);
    vi.spyOn(Canale, 'findAll').mockResolvedValue([{ id_canali: 'ufi', nome_canali: 'UFI' }] as never);

    const service = new TracciatoService(
      {} as unknown as ITracciatiRepository,
      { elaboraDatoPerAgenzia } as unknown as IAgenziaLib,
      undefined,
      momentoRepository as unknown as ITracciatiMomentoRepository,
      undefined,
      { getOrdinamento: vi.fn(async () => []) } as unknown as OrdinamentoMerceologicoService,
    );
    await service.calcolaRisultatoMomentoConfronto('conf-1', {} as Request);

    expect([...elaboraDatoPerAgenzia.mock.calls[0][1]!]).toEqual([['guid-a', 'A'], ['guid-b1', 'B1']]);
    expect(updateConfronto.mock.calls[0][1].report).toMatchObject({ viewsPerCanaleArea: [{ label: 'UFI - Area B1' }] });
  });
});
