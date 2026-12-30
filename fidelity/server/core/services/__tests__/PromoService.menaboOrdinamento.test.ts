import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORDINAMENTO_MERCEOLOGICO_VUOTO, type OrdinamentoMerceologico } from '../../../../lib/ordinamentoMerceologico';
import type { MenaboLayoutDivisioneSalvata } from '../../../../lib/types';
import { Area } from '../../models/aree';
import { Canale } from '../../models/canali';
import { TracciatiMomento } from '../../models/tracciati_momento';
import { PromoService } from '../PromoService';

const ordinamento: OrdinamentoMerceologico = {
  universale: true,
  campi: { area: 'settore', settore: 'reparto', reparto: 'categoria', categoria: '' },
  voci: [
    { area: 'freschissimi', settore: 'ortofrutta', reparto: 'mele', categoria: '', orderIndex: 1 },
    { area: 'freschissimi', settore: 'macelleria', reparto: 'bovino', categoria: '', orderIndex: 10 },
  ],
};

const record = (codice: string, reparto: string, categoria: string) => ({
  'Referenza.Codice': codice,
  'Scatto.CodiceGruppo': codice,
  settore: 'freschissimi',
  reparto,
  categoria,
  tema: 'SPRINT',
});

function makeService(
  ordinamentoLetto: OrdinamentoMerceologico,
  campiIdentita?: readonly string[],
  pagineAMano?: { confermaDaPagineTolte: number },
  colonnaRidimensionabile?: boolean,
  etichette?: readonly string[],
  spostamentoOltreMassimo?: boolean,
) {
  vi.spyOn(TracciatiMomento, 'findAll').mockResolvedValue([
    { risultato: { tracciati: [{ guidCanale: '', guidArea: '', context: '[]', records: [record('B', 'macelleria', 'bovino'), record('A', 'ortofrutta', 'mele')] }] } },
  ] as any);
  const agenziaLib = {
    ...(campiIdentita ? { CAMPI_IDENTITA_MENABO: campiIdentita } : {}),
    ...(pagineAMano ? { MENABO_PAGINE_A_MANO: pagineAMano } : {}),
    ...(colonnaRidimensionabile ? { MENABO_COLONNA_GRUPPI_RIDIMENSIONABILE: true } : {}),
    ...(etichette ? { MENABO_ETICHETTE: etichette } : {}),
    ...(spostamentoOltreMassimo ? { MENABO_SPOSTAMENTO_OLTRE_MASSIMO: true } : {}),
    // Restituisce i codici nell'ordine in cui la libreria li riceve
    getDatoPerMenabo: vi.fn(async (risultati: any[]) => ({
      tipoDivisione: 'canale',
      risultati: [],
      codiciRicevuti: risultati.flatMap(t => t.records.map((r: any) => r['Referenza.Codice'])),
    })),
  };
  const ordinamentoService = { getOrdinamento: vi.fn().mockResolvedValue(ordinamentoLetto) };
  const service = new PromoService(
    {} as any,
    {} as any,
    { findById: vi.fn().mockResolvedValue({ id_promo: 'p1', nome_promo: 'Promo' }) } as any,
    agenziaLib as any,
    { getRegoleMenabo: vi.fn().mockResolvedValue({ tipoDivisione: 'canale' }) } as any,
    ordinamentoService as any,
  );
  return { service, ordinamentoService };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PromoService.getDatoPerMenabo: ordine merceologico', () => {
  it('passa al raggruppamento le referenze in ordine merceologico', async () => {
    const { service } = makeService(ordinamento);

    const dato = await service.getDatoPerMenabo('p1', undefined, {} as any);

    expect(dato.codiciRicevuti).toEqual(['A', 'B']);
  });

  it('senza ordinamento disponibile lascia l\'ordine del tracciato', async () => {
    const { service } = makeService(ORDINAMENTO_MERCEOLOGICO_VUOTO);

    const dato = await service.getDatoPerMenabo('p1', undefined, {} as any);

    expect(dato.codiciRicevuti).toEqual(['B', 'A']);
  });

  it('senza richiesta utente non chiede l\'ordinamento a Istanta', async () => {
    const { service, ordinamentoService } = makeService(ordinamento);

    const dato = await service.getDatoPerMenabo('p1');

    expect(dato.codiciRicevuti).toEqual(['B', 'A']);
    expect(ordinamentoService.getOrdinamento).not.toHaveBeenCalled();
  });
});

describe('PromoService.getDatoPerMenabo: campi che identificano le referenze', () => {
  const richiesta = {} as Parameters<PromoService['getDatoPerMenabo']>[2];

  it('restituisce i campi identificativi dichiarati dalla libreria agenzia', async () => {
    const { service } = makeService(ordinamento, ['Scatto.CodiceGruppo', 'Referenza.Codice']);

    const dato = await service.getDatoPerMenabo('p1', undefined, richiesta);

    expect(dato.campi_identita).toEqual(['Scatto.CodiceGruppo', 'Referenza.Codice']);
  });

  it('con una libreria che non li dichiara restituisce un elenco vuoto', async () => {
    const { service } = makeService(ordinamento);

    const dato = await service.getDatoPerMenabo('p1', undefined, richiesta);

    expect(dato.campi_identita).toEqual([]);
  });
});

describe('PromoService.getDatoPerMenabo: numero di pagine scritto a mano (I20-1256)', () => {
  const richiesta = {} as Parameters<PromoService['getDatoPerMenabo']>[2];

  it('passa al menabò la soglia della conferma quando la libreria agenzia lo dichiara', async () => {
    const { service } = makeService(ordinamento, undefined, { confermaDaPagineTolte: 5 });

    const dato = await service.getDatoPerMenabo('p1', undefined, richiesta);

    expect(dato.pagine_a_mano).toEqual({ conferma_da_pagine_tolte: 5 });
  });

  it('con una libreria che non lo dichiara non lo passa: restano solo le frecce', async () => {
    const { service } = makeService(ordinamento);

    const dato = await service.getDatoPerMenabo('p1', undefined, richiesta);

    expect(dato.pagine_a_mano).toBeUndefined();
  });
});

describe('PromoService.getDatoPerMenabo: colonna dei gruppi ridimensionabile (I20-1258)', () => {
  const richiesta = {} as Parameters<PromoService['getDatoPerMenabo']>[2];

  it('lo dice al menabò quando la libreria agenzia lo dichiara', async () => {
    const { service } = makeService(ordinamento, undefined, undefined, true);

    const dato = await service.getDatoPerMenabo('p1', undefined, richiesta);

    expect(dato.colonna_gruppi_ridimensionabile).toBe(true);
  });

  it('con una libreria che non lo dichiara la colonna resta fissa', async () => {
    const { service } = makeService(ordinamento);

    const dato = await service.getDatoPerMenabo('p1', undefined, richiesta);

    expect(dato.colonna_gruppi_ridimensionabile).toBeUndefined();
  });
});

describe('PromoService.getDatoPerMenabo: etichette della tendina (I20-1259)', () => {
  const richiesta = {} as Parameters<PromoService['getDatoPerMenabo']>[2];

  it('passa al menabò le etichette dichiarate dalla libreria agenzia, nel loro ordine', async () => {
    const { service } = makeService(ordinamento, undefined, undefined, undefined, ['RICETTA', 'COPERTINA']);

    const dato = await service.getDatoPerMenabo('p1', undefined, richiesta);

    expect(dato.etichette_menabo).toEqual(['RICETTA', 'COPERTINA']);
  });

  it('con una libreria che non le dichiara, o con un elenco vuoto, resta il solo testo libero', async () => {
    for (const etichette of [undefined, []]) {
      const { service } = makeService(ordinamento, undefined, undefined, undefined, etichette);

      const dato = await service.getDatoPerMenabo('p1', undefined, richiesta);

      expect(dato.etichette_menabo).toBeUndefined();
    }
  });
});

describe('PromoService.getDatoPerMenabo: gruppo spostato su una pagina piena', () => {
  const richiesta = {} as Parameters<PromoService['getDatoPerMenabo']>[2];

  it('dice al menabò che il gruppo resta sulla pagina quando la libreria agenzia lo dichiara', async () => {
    const { service } = makeService(ordinamento, undefined, undefined, undefined, undefined, true);

    const dato = await service.getDatoPerMenabo('p1', undefined, richiesta);

    expect(dato.spostamento_oltre_massimo).toBe(true);
  });

  it('con una libreria che non lo dichiara non lo passa: le referenze proseguono sulle pagine successive', async () => {
    const { service } = makeService(ordinamento);

    const dato = await service.getDatoPerMenabo('p1', undefined, richiesta);

    expect(dato.spostamento_oltre_massimo).toBeUndefined();
  });
});

describe('PromoService: canale e area delle divisioni del menabò per la libreria agenzia', () => {
  const makeServiceDivisioni = (tipoDivisione: 'canale' | 'area' | 'area_e_canale') => {
    vi.spyOn(TracciatiMomento, 'findAll').mockResolvedValue([
      { risultato: { tracciati: [{ guidCanale: 'GUID-UFI', guidArea: 'GUID-A', context: '[]', records: [record('A', 'ortofrutta', 'mele')] }] } },
    ] as never);
    const canali = vi.spyOn(Canale, 'findAll').mockResolvedValue([{ id_canali: 'guid-ufi', codice_canali: 'UFI' }] as never);
    const aree = vi.spyOn(Area, 'findAll').mockResolvedValue([{ id_aree: 'guid-a', codice_aree: 'A' }] as never);
    const agenziaLib = {
      getDatoPerMenabo: vi.fn(async () => ({
        tipoDivisione,
        risultati: [{ id: 'guid-ufi:guid-a', label: '', campi_filtro: [], campi_anteprima: [], raggruppamento: [] }],
      })),
      buildIndesignPluginJson: vi.fn(() => ({ source: [] })),
    };
    const service = new PromoService(
      {} as never,
      {} as never,
      { findById: vi.fn().mockResolvedValue({ id_promo: 'p1', nome_promo: 'Promo' }) } as never,
      agenziaLib as never,
      { getRegoleMenabo: vi.fn().mockResolvedValue({ tipoDivisione }) } as never,
      { getOrdinamento: vi.fn() } as never,
    );
    return { service, agenziaLib, canali, aree };
  };
  const layout = (divisionId: string): MenaboLayoutDivisioneSalvata => ({
    divisionId, divisionLabel: 'UFI / A', pageCount: 1, pages: [], updatedAt: '',
  });

  it('passa alla libreria i codici di canali e aree per GUID in minuscolo, e li usa per le etichette', async () => {
    const { service, agenziaLib } = makeServiceDivisioni('area_e_canale');

    const dato = await service.getDatoPerMenabo('p1');

    expect(agenziaLib.getDatoPerMenabo).toHaveBeenCalledWith(expect.any(Array), {
      tipoDivisione: 'area_e_canale',
      dataDivisione: [],
      codici: { canali: { 'guid-ufi': 'UFI' }, aree: { 'guid-a': 'A' } },
    });
    expect(dato.risultati[0].label).toBe('UFI / A');
  });

  it('con la divisione per solo canale non legge le aree', async () => {
    const { service, aree } = makeServiceDivisioni('canale');

    await service.getDatoPerMenabo('p1');

    expect(aree).not.toHaveBeenCalled();
  });

  it('nell\'export dei filtri passa alla libreria il canale e l\'area della divisione', async () => {
    const { service, agenziaLib } = makeServiceDivisioni('area_e_canale');

    await service.generateIndesignPluginJson(layout('GUID-UFI:GUID-A'));

    expect(agenziaLib.buildIndesignPluginJson).toHaveBeenCalledWith(expect.objectContaining({ divisionId: 'GUID-UFI:GUID-A' }), { canale: 'UFI', area: 'A' });
  });

  it('nell\'export di una divisione per solo canale non c\'è l\'area', async () => {
    const { service, agenziaLib, aree } = makeServiceDivisioni('canale');

    await service.generateIndesignPluginJson(layout('guid-ufi'));

    expect(agenziaLib.buildIndesignPluginJson).toHaveBeenCalledWith(expect.anything(), { canale: 'UFI', area: undefined });
    expect(aree).not.toHaveBeenCalled();
  });
});
