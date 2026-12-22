import customParseFormat from 'dayjs/plugin/customParseFormat';
import dayjs from 'dayjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError } from '../../../../lib/errors';
import { GDO } from '../../models/gdo';
import { ServerUtils } from '../../utils/ServerUtils';
import { PromoService } from '../PromoService';

// Come in server.ts: le date del form arrivano come DD/MM/YYYY
dayjs.extend(customParseFormat);

// TASK-2478891d: promo.gdo decide chi vede la promo. Con l'id dell'utente al posto della GDO
// (P2626_VOL_14-12-26, creata dal volantino-analyzer) la promo non compariva alla sua GDO.

const GDO_CLIENTE = '6a5d0fe6-4933-4f35-9c29-a4fb1e52c504';
const ID_UTENTE = 'd820567b-94f9-46c2-84d2-5e1633b66d26';

const richiesta = {
  titolo: 'P2626_VOL_14-12-26',
  dataDiScadenza: '13/12/2026',
  dataDiInizio: '14/12/2026',
  dataDiFine: '28/12/2026',
  offsetVisibilita: 0,
  context: [],
};

function makeService(gdoEsistenti: string[] = [GDO_CLIENTE]) {
  const promoRepository = {
    findAllWithOptions: vi.fn().mockResolvedValue([]),
    create: vi.fn(async (promo: unknown) => promo),
  };
  const service = new PromoService({} as never, {} as never, promoRepository as never, {} as never, {} as never);
  const istanta = vi.spyOn(ServerUtils, 'sendToFICOApi').mockResolvedValue({ data: { esito: true }, status: 200 } as never);
  const cercaGdo = vi.spyOn(GDO, 'findByPk').mockImplementation((async (id: unknown) =>
    gdoEsistenti.includes(String(id)) ? { id_gdo: id } : null) as never);
  return { service, promoRepository, istanta, cercaGdo };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PromoService.inizioNuovaLavorazione: GDO della promo', () => {
  it('salva la promo con la GDO indicata', async () => {
    const { service, promoRepository } = makeService();

    const risposta = await service.inizioNuovaLavorazione(richiesta, GDO_CLIENTE, {} as never);

    expect(promoRepository.create).toHaveBeenCalledWith(expect.objectContaining({ gdo: GDO_CLIENTE }));
    expect(risposta.gdo).toBe(GDO_CLIENTE);
  });

  it('rifiuta un id che non e\' una GDO, come quello di un utente, prima di Istanta', async () => {
    const { service, promoRepository, istanta } = makeService();

    const errore = await service.inizioNuovaLavorazione(richiesta, ID_UTENTE, {} as never).catch((e) => e);

    expect(errore).toBeInstanceOf(BadRequestError);
    expect(errore.message).toContain(ID_UTENTE);
    expect(istanta).not.toHaveBeenCalled();
    expect(promoRepository.create).not.toHaveBeenCalled();
  });

  it('rifiuta un testo che non e\' un uuid senza cercarlo nel database', async () => {
    const { service, promoRepository, istanta, cercaGdo } = makeService();

    const errore = await service.inizioNuovaLavorazione(richiesta, 'u-operatore', {} as never).catch((e) => e);

    expect(errore).toBeInstanceOf(BadRequestError);
    expect(cercaGdo).not.toHaveBeenCalled();
    expect(istanta).not.toHaveBeenCalled();
    expect(promoRepository.create).not.toHaveBeenCalled();
  });
});
