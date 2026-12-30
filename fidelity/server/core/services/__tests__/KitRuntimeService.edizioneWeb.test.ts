import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENTI_WEBHOOK, STATO_LAVORAZIONE_KIT_RUNTIME } from '../../../../lib/enums';
import { sequelize } from '../../db/SequelizeConnector';
import type { IEdizioneWebService } from '../../interfaces/IEdizioneWebService';
import { log } from '../../logger';
import { Area } from '../../models/aree';
import { Canale } from '../../models/canali';
import { FilesRuntime } from '../../models/files_runtime';
import { Promo } from '../../models/promo';
import { RuntimeKit } from '../../models/runtime_kit';
import { KitRuntimeService } from '../KitRuntimeService';

// Il sito web delle offerte parte dalla pubblicazione, ma chi riceve il kit non deve accorgersene: stesso
// valore restituito, stesso corpo del webhook e stesso ordine con il sito assente, veloce o fermo

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

type Parametri = ConstructorParameters<typeof KitRuntimeService>;
type DopoPubblicazione = IEdizioneWebService['dopoPubblicazione'];

const ID_KIT = 'kit-inventato';
const richiesta = { session: { id_utente: 'utente-inventato' } } as unknown as Parameters<KitRuntimeService['pubblicaKitRuntime']>[1];

/** Pubblica un kit su una transazione finta e racconta cosa succede, nell'ordine. */
async function pubblica(sito?: DopoPubblicazione, stato = STATO_LAVORAZIONE_KIT_RUNTIME.IN_REVISIONE) {
  const passi: string[] = [];
  const riga = { id: ID_KIT, titolo: 'VOLANTINO_PROVA', tipo: 'AUTOMATICO', quantita_copie: 3, id_promo: 'promo-inventata', stato_lavorazione: stato };
  vi.spyOn(sequelize, 'transaction').mockImplementation((async (lavoro: (t: unknown) => Promise<unknown>) => {
    const risultato = await lavoro({ LOCK: { UPDATE: 'UPDATE' } });
    passi.push('commit');
    return risultato;
  }) as unknown as typeof sequelize.transaction);
  vi.spyOn(RuntimeKit, 'findOne').mockResolvedValue(riga as never);
  vi.spyOn(RuntimeKit, 'update').mockResolvedValue([1]);
  vi.spyOn(Area, 'findOne').mockResolvedValue({ nome_aree: 'Area Prova', codice_aree: 'AP' } as never);
  vi.spyOn(Canale, 'findOne').mockResolvedValue({ nome_canali: 'Insegna Prova', codice_canali: 'IP' } as never);
  vi.spyOn(FilesRuntime, 'findAll').mockResolvedValue([{ id: 'file-1', nome: 'prova.pdf', url: '', tipo_export: 'VOL' }] as never);
  vi.spyOn(Promo, 'findOne').mockResolvedValue({ nome_promo: 'Promo Prova', id_promo: 'promo-inventata' } as never);
  vi.spyOn(KitRuntimeService.prototype as unknown as { creaLogPubblicazioneFiles: () => Promise<void> }, 'creaLogPubblicazioneFiles').mockResolvedValue(undefined);

  const scatenaEvento = vi.fn(async () => { passi.push('webhook'); });
  const dopoPubblicazione = vi.fn<DopoPubblicazione>((...chi) => {
    passi.push('sito');
    return sito ? sito(...chi) : Promise.resolve();
  });
  const servizio = new KitRuntimeService(
    {} as unknown as Parametri[0],
    { scatenaEvento } as unknown as Parametri[1],
    sito && ({ dopoPubblicazione } as unknown as IEdizioneWebService),
  );
  return { servizio, passi, scatenaEvento, dopoPubblicazione };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(log.error).mockClear();
});

describe('KitRuntimeService.pubblicaKitRuntime e il sito web', () => {
  const siti: Array<[string, DopoPubblicazione | undefined]> = [
    ['assente', undefined],
    ['veloce', async () => undefined],
    // Chi pubblica non aspetta: con un sito che non finisce mai la risposta arriva lo stesso
    ['che non finisce mai', () => new Promise(() => undefined)],
  ];

  it.each(siti)('sito %s: stesso valore restituito, stesso corpo del webhook, stesso ordine', async (_nome, sito) => {
    const { servizio, passi, scatenaEvento } = await pubblica(sito);

    const risultato = await servizio.pubblicaKitRuntime(ID_KIT, richiesta);

    expect(risultato).toEqual({
      id: ID_KIT, titolo: 'VOLANTINO_PROVA', tipo: 'AUTOMATICO', quantita_copie: 3, id_promo: 'promo-inventata',
      stato_lavorazione: STATO_LAVORAZIONE_KIT_RUNTIME.IN_REVISIONE,
    });
    expect(scatenaEvento).toHaveBeenCalledExactlyOnceWith({
      evento: EVENTI_WEBHOOK.KIT_PUBBLICATO,
      dati: {
        area: { nome: 'Area Prova', codice: 'AP' },
        canale: { nome: 'Insegna Prova', codice: 'IP' },
        tipo: 'AUTOMATICO',
        titolo: 'VOLANTINO_PROVA',
        quantita: 3,
        files: [{ id: 'file-1', nome: 'prova.pdf', url: '', tipo_export: 'VOL' }],
        filtri: [],
        filtriContesto: [],
        gdo: '',
        promo: { nome: 'Promo Prova', id: 'promo-inventata' },
      },
      meta: { source: 'Istanta 2 GDO Suite', request_id: ID_KIT },
    });
    expect(passi).toEqual(sito ? ['commit', 'webhook', 'sito'] : ['commit', 'webhook']);
  });

  it('avvisa il sito una volta, a nome di chi pubblica', async () => {
    const { servizio, dopoPubblicazione } = await pubblica(async () => undefined);

    await servizio.pubblicaKitRuntime(ID_KIT, richiesta);

    expect(dopoPubblicazione).toHaveBeenCalledExactlyOnceWith(ID_KIT, 'utente-inventato');
  });

  it('il webhook fallito non toglie il volantino dal sito', async () => {
    const { servizio, scatenaEvento, dopoPubblicazione } = await pubblica(async () => undefined);
    scatenaEvento.mockRejectedValue(new Error('webhook giu'));

    await servizio.pubblicaKitRuntime(ID_KIT, richiesta);

    expect(dopoPubblicazione).toHaveBeenCalledOnce();
  });

  it('un kit gia\' pubblicato non si ripubblica e non crea un\'edizione', async () => {
    const { servizio, dopoPubblicazione } = await pubblica(async () => undefined, STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO);

    await expect(servizio.pubblicaKitRuntime(ID_KIT, richiesta)).rejects.toThrow('Kit runtime già pubblicato');
    expect(dopoPubblicazione).not.toHaveBeenCalled();
  });

  it('un volantino recuperato dallo storico non va sul sito', async () => {
    const { servizio, dopoPubblicazione } = await pubblica(async () => undefined);

    await expect(servizio.pubblicaKitDaStorico(ID_KIT, 'utente-inventato')).resolves.toBe(true);
    expect(dopoPubblicazione).not.toHaveBeenCalled();
  });
});
