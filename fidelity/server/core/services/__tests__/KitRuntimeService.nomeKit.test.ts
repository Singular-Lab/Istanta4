import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProxyNoti } from '../../../../lib/areeCanali/proxy';
import { Area } from '../../models/aree';
import { Canale } from '../../models/canali';
import { DesignKit } from '../../models/design_kit';
import { FilesRuntime } from '../../models/files_runtime';
import { Formati } from '../../models/formati';
import { Promo } from '../../models/promo';
import { Referenze } from '../../models/referenze';
import { RuntimeKit } from '../../models/runtime_kit';
import { TipiDiExport } from '../../models/tipi_di_export';
import { KitRuntimeService } from '../KitRuntimeService';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../areeCanaliProxy', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../areeCanaliProxy')>()),
  caricaProxy: vi.fn(async (): Promise<ProxyNoti> => ({ canali: new Map(), aree: new Map() })),
}));

// TASK-2a519749: il dettaglio chiede se il runtime e' figlio di un kit maschera; qui nessuno lo e'
vi.mock('../kitMaschera', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../kitMaschera')>()),
  ruoliNeiKitMaschera: vi.fn(async () => new Map()),
}));

// Spec interfaccia-operatore "Nome leggibile del kit di lavorazione": nella lavorazione della promo
// e nel dettaglio il kit si chiama con formato, insegna e area, non con il titolo tecnico, che resta

const TITOLO = 'VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY';
const service = (istantaService: Record<string, unknown> = {}) => new KitRuntimeService(istantaService as never, {} as never);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('nome leggibile nella lavorazione della promo', () => {
  beforeEach(() => {
    vi.spyOn(DesignKit, 'findAll').mockResolvedValue([
      { id: 'd-vol', titolo: TITOLO, id_canale: 'ss', id_area: 'em', id_formato: 'f-vol', tipi_di_export_in_kit: [] },
      { id: 'd-loc', titolo: 'LOC_SSEM_A3', id_canale: 'ss', id_area: 'em', id_formato: 'f-loc', tipi_di_export_in_kit: [] },
      { id: 'd-orfano', titolo: 'ORFANO_XX', id_canale: 'xx', id_area: 'yy', id_formato: 'f-xx', tipi_di_export_in_kit: [] },
    ] as never);
    // Il kit volantino e' stato avviato prima di questa modifica: il suo titolo resta quello tecnico
    vi.spyOn(RuntimeKit, 'findAll').mockResolvedValue([
      { id: 'rt-vol', id_design: 'd-vol', id_canale: 'ss', id_area: 'em', id_formato: 'f-vol', id_promo: 'p1', titolo: TITOLO, tipi_di_export_in_kit: [] },
    ] as never);
    vi.spyOn(TipiDiExport, 'findAll').mockResolvedValue([]);
    vi.spyOn(Canale, 'findAll').mockResolvedValue([{ id_canali: 'ss', nome_canali: 'Superstore' }] as never);
    vi.spyOn(Area, 'findAll').mockResolvedValue([{ id_aree: 'em', nome_aree: 'Emilia' }] as never);
    vi.spyOn(Formati, 'findAll').mockResolvedValue([
      { id_formati: 'f-vol', nome_formati: 'Volantino', codice_formati: 'VOL_SSCNCY', tipo_lavorazione_formati: 1 },
      { id_formati: 'f-loc', nome_formati: '', codice_formati: 'LOC_A3', tipo_lavorazione_formati: 2 },
    ] as never);
    vi.spyOn(Promo, 'findAll').mockResolvedValue([]);
    vi.spyOn(FilesRuntime, 'findAll').mockResolvedValue([]);
    vi.spyOn(Referenze, 'findAll').mockResolvedValue([]);
  });

  it('avviati e non avviati con formato, insegna e area; il titolo tecnico resta come codice', async () => {
    const istanta = { getCombinazioniDaIstanta: vi.fn(async () => ({ lista: [{ guidIdCanale: 'ss', guidIdArea: 'em' }] })) };

    const { lavorazioni } = await service(istanta).getAllKitPerGestioneLavorazione('p1', {} as Request);

    const perDesign = Object.fromEntries(lavorazioni.map((k: Record<string, unknown>) => [k.guidIdDesign ?? k.guidId, k]));
    expect(perDesign['d-vol']).toMatchObject({ guidId: 'rt-vol', lavorazioneStarted: true, nome: 'Volantino, Superstore Emilia', titolo: TITOLO });
    // Formato senza nome: il suo codice
    expect(perDesign['d-loc']).toMatchObject({ lavorazioneStarted: false, nome: 'LOC_A3, Superstore Emilia', titolo: 'LOC_SSEM_A3' });
    // Senza formato, insegna e area nessun nome: la pagina mostra il titolo tecnico
    expect(perDesign['d-orfano']).toMatchObject({ nome: null, titolo: 'ORFANO_XX' });
  });
});

describe('nome leggibile nel dettaglio del kit', () => {
  it('il dettaglio di un kit avviato porta il nome con formato, insegna e area', async () => {
    vi.spyOn(RuntimeKit, 'findOne').mockResolvedValue({
      id: 'rt-vol', id_design: 'd-vol', id_promo: 'p1', id_canale: 'ss', id_area: 'em', id_formato: 'f-vol',
      stato_lavorazione: 'IN_LAVORAZIONE', tipi_di_export_in_kit: [], titolo: TITOLO,
    } as never);
    vi.spyOn(DesignKit, 'findOne').mockResolvedValue({ id: 'd-vol', titolo: TITOLO, id_canale: 'ss', id_area: 'em', id_formato: 'f-vol' } as never);
    vi.spyOn(Canale, 'findByPk').mockResolvedValue({ nome_canali: 'Superstore' } as never);
    vi.spyOn(Area, 'findByPk').mockResolvedValue({ nome_aree: 'Emilia' } as never);
    const formato = vi.spyOn(Formati, 'findByPk').mockResolvedValue({ nome_formati: 'Volantino', codice_formati: 'VOL_SSCNCY' } as never);
    vi.spyOn(TipiDiExport, 'findAll').mockResolvedValue([]);
    vi.spyOn(Referenze, 'count').mockResolvedValue(0 as never);
    vi.spyOn(Promo, 'findOne').mockResolvedValue(null);

    const kit = await service().getKitPerGestioneLavorazione('p1', 'rt-vol', {} as Request);

    expect(formato).toHaveBeenCalledWith('f-vol');
    expect(kit).toMatchObject({ nome: 'Volantino, Superstore Emilia', titolo: TITOLO });
  });

  it('i codici di un kit avviato sono quelli attuali; la copia del kit vale solo se la voce non c\'e\' piu\'', async () => {
    vi.spyOn(RuntimeKit, 'findOne').mockResolvedValue({
      id: 'rt-vol', id_design: 'd-vol', id_promo: 'p1', id_canale: 'ss', id_area: 'em', id_formato: 'f-vol',
      codice_area: 'EM', codice_canale: 'SS',
      stato_lavorazione: 'IN_LAVORAZIONE', tipi_di_export_in_kit: [], titolo: TITOLO,
    } as never);
    vi.spyOn(DesignKit, 'findOne').mockResolvedValue({ id: 'd-vol', titolo: TITOLO, id_canale: 'ss', id_area: 'em', id_formato: 'f-vol' } as never);
    vi.spyOn(Canale, 'findByPk').mockResolvedValue(null);
    vi.spyOn(Area, 'findByPk').mockResolvedValue({ nome_aree: 'Emilia-Romagna', codice_aree: 'ER' } as never);
    vi.spyOn(Formati, 'findByPk').mockResolvedValue(null);
    vi.spyOn(TipiDiExport, 'findAll').mockResolvedValue([]);
    vi.spyOn(Referenze, 'count').mockResolvedValue(0 as never);
    vi.spyOn(Promo, 'findOne').mockResolvedValue(null);

    const kit = await service().getKitPerGestioneLavorazione('p1', 'rt-vol', {} as Request);

    expect(kit).toMatchObject({ nomeArea: 'Emilia-Romagna', codiceArea: 'ER', codiceCanale: 'SS' });
  });
});

describe('nome leggibile dei kit negli ordini di stampa', () => {
  it('i kit della promo portano insegna, area e nome; una sola lettura per canali e aree', async () => {
    vi.spyOn(RuntimeKit, 'findAll').mockResolvedValue([
      { id: 'rt-1', id_design: 'd1', id_promo: 'p1', id_canale: 'ss', id_area: 'em', id_formato: 'f-pop', titolo: 'LOC_SSEM_A3', tipi_di_export_in_kit: [] },
      { id: 'rt-2', id_design: 'd2', id_promo: 'p1', id_canale: 'ss', id_area: 'to', id_formato: 'f-pop', titolo: 'LOC_SSTO_A3', tipi_di_export_in_kit: [] },
    ] as never);
    const canali = vi.spyOn(Canale, 'findAll').mockResolvedValue([{ id_canali: 'ss', nome_canali: 'Superstore' }] as never);
    const aree = vi.spyOn(Area, 'findAll').mockResolvedValue([
      { id_aree: 'em', nome_aree: 'Emilia' }, { id_aree: 'to', nome_aree: 'Toscana' },
    ] as never);
    vi.spyOn(Promo, 'findOne').mockResolvedValue(null);
    vi.spyOn(Formati, 'findOne').mockResolvedValue({ nome_formati: 'Locandina A3', codice_formati: 'LOC', tipo_lavorazione_formati: 2 } as never);
    vi.spyOn(FilesRuntime, 'findAll').mockResolvedValue([]);

    const kit = await service().getAllKitRuntimeByIdPromo('p1');

    expect(kit.map(k => [k.titolo, k.nome, k.nomeCanale, k.nomeArea])).toEqual([
      ['LOC_SSEM_A3', 'Locandina A3, Superstore Emilia', 'Superstore', 'Emilia'],
      ['LOC_SSTO_A3', 'Locandina A3, Superstore Toscana', 'Superstore', 'Toscana'],
    ]);
    expect(canali).toHaveBeenCalledTimes(1);
    expect(aree).toHaveBeenCalledTimes(1);
  });

  it('nomeLeggibile compone il nome dai nomi attuali, e null senza formato, insegna e area', async () => {
    vi.spyOn(Formati, 'findByPk').mockResolvedValue({ nome_formati: '', codice_formati: 'VOL_SSCNCY' } as never);
    vi.spyOn(Canale, 'findByPk').mockResolvedValue({ nome_canali: 'Superstore' } as never);
    vi.spyOn(Area, 'findByPk').mockResolvedValue({ nome_aree: 'Emilia' } as never);

    expect(await service().nomeLeggibile({ guidFormato: 'f', guidCanale: 'c', guidArea: 'a' })).toBe('VOL_SSCNCY, Superstore Emilia');
    expect(await service().nomeLeggibile({ guidFormato: '', guidCanale: '', guidArea: '' })).toBeNull();
  });
});
