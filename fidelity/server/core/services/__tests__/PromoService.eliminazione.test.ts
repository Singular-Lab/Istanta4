import { Op } from 'sequelize';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STATO_PROMO } from '../../../../lib/enums';
import { DatabaseError } from '../../../../lib/errors';
import { RuntimeKit } from '../../models/runtime_kit';
import { Tracciati } from '../../models/tracciati';
import { PromoService } from '../PromoService';

// I20-1052: Istanta rifiuta l'eliminazione definitiva di una promo con importazioni o tracciati
const promo = (id_promo: string) => ({
  id_promo,
  nome_promo: `PROMO ${id_promo}`,
  data_registrazione: new Date(2026, 9, 1),
  validita_dal: new Date(2026, 9, 8),
  validita_al: new Date(2026, 9, 18),
  data_scadenza: new Date(2026, 9, 7),
  offset_visibilita: 0,
  stato: STATO_PROMO.IN_LAVORAZIONE,
  context: [],
  gdo: 'g1',
});

/**
 * COUNT ... GROUP BY come lo restituisce Sequelize: una riga per ogni promo richiesta che ha almeno
 * una riga, nessuna per le altre.
 */
function contaPerPromo(righe: Record<string, number>, colonna: string) {
  return (async (opzioni: { where: Record<string, Record<symbol, string[]>> }) =>
    opzioni.where[colonna][Op.in]
      .filter((id) => (righe[id] ?? 0) > 0)
      .map((id) => ({ [colonna]: id, count: righe[id] }))) as never;
}

function makeService(kit: Record<string, number>, tracciati: Record<string, number>) {
  const promoRepository = { findAllWithOptions: vi.fn().mockResolvedValue([promo('vuota'), promo('con-liste'), promo('con-kit')]) };
  vi.spyOn(RuntimeKit, 'count').mockImplementation(contaPerPromo(kit, 'id_promo'));
  vi.spyOn(Tracciati, 'count').mockImplementation(contaPerPromo(tracciati, 'id_promo_tracciati'));
  return new PromoService({} as any, {} as any, promoRepository as any, {} as any, {} as any);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PromoService.getAllPromo: eliminazione definitiva', () => {
  it('e proposta solo per una promo senza kit e senza tracciati', async () => {
    const service = makeService({ 'con-kit': 2 }, { 'con-liste': 3 });

    const elenco = await service.getAllPromo();
    const eliminabile = Object.fromEntries(elenco.map((p) => [p.id, p.is_deletable]));

    expect(eliminabile).toEqual({ vuota: true, 'con-liste': false, 'con-kit': false });
    expect(Object.fromEntries(elenco.map((p) => [p.id, p.numero_kit_collegati]))).toEqual({ vuota: 0, 'con-liste': 0, 'con-kit': 2 });
  });

  it('conta kit e tracciati di tutte le promo con una query raggruppata ciascuno, non una per promo', async () => {
    const service = makeService({ 'con-kit': 2 }, { 'con-liste': 3 });
    const leggiKit = vi.spyOn(RuntimeKit, 'findAll');

    await service.getAllPromo();

    expect(RuntimeKit.count).toHaveBeenCalledTimes(1);
    expect(RuntimeKit.count).toHaveBeenCalledWith({ where: { id_promo: { [Op.in]: ['vuota', 'con-liste', 'con-kit'] } }, group: ['id_promo'] });
    expect(Tracciati.count).toHaveBeenCalledTimes(1);
    expect(Tracciati.count).toHaveBeenCalledWith({
      where: { id_promo_tracciati: { [Op.in]: ['vuota', 'con-liste', 'con-kit'] } },
      group: ['id_promo_tracciati'],
    });
    expect(leggiKit).not.toHaveBeenCalled();
  });
});

describe('PromoService.deletePromo', () => {
  const conDelete = (deleteRepository: ReturnType<typeof vi.fn>) =>
    new PromoService({} as any, {} as any, { delete: deleteRepository } as any, {} as any, {} as any);

  it('un errore del repository diventa un DatabaseError con il messaggio dell eliminazione', async () => {
    const service = conDelete(vi.fn().mockRejectedValue(new Error('violazione di chiave esterna')));

    const errore = await service.deletePromo('p1').catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(DatabaseError);
    expect((errore as DatabaseError).message).toBe("Errore durante l'eliminazione della promozione");
  });

  it.each([true, false])('restituisce invariato l esito del repository (%s)', async (esito) => {
    const service = conDelete(vi.fn().mockResolvedValue(esito));

    await expect(service.deletePromo('p1')).resolves.toBe(esito);
  });
});
